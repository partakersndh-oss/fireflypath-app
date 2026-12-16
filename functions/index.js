/* FIREFLY PATH — 주간 리그 서버 (Cloud Functions, 2nd gen)
 * - submitLeague: 클라이언트가 보낸 오늘 점수를 검증 후 저장 + 그룹(최대 25명) 배정
 * - weeklySettle: 매주 월요일 00:05 UTC, 지난 시즌 그룹별 승급/강등 반영
 *
 * 설계 근거: FIREFLY_LEAGUE_최종기획안_v93.md, FIREFLY_v127_서버비용_광고수익.md
 */
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore();

const REGION = 'asia-northeast3';
const TIERS = 5;                      // 0=브론즈 .. 4=다이아몬드
const GROUP_SIZE = t => (t === 4 ? 20 : 25);
const UP = [5, 5, 5, 3, 0];
const DOWN = [0, 5, 5, 5, 5];
const EPOCH = Date.UTC(2024, 0, 1);
const SEASON_MS = 7 * 864e5;
const TOPDAYS = 5;
const currentSeason = () => Math.floor((Date.now() - EPOCH) / SEASON_MS);

/* v170 연습 상대(AI) — 앱과 서버가 똑같이 계산하는 공용 코드 (같은 그룹 ID → 같은 AI · 같은 점수)
   그룹 정원(다이아 20 · 그 외 25)에서 실제 참가자 수를 뺀 만큼만 AI가 채움. 사람이 들어오면 뒤쪽 AI부터 빠짐 */
const AI_MEAN = [375, 550, 725, 900, 1075];
function aiHash(str) { let h = 2166136261 >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
function aiRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function aiBots(groupId, tier, nReal) {
  const size = tier === 4 ? 20 : 25, nb = Math.max(0, size - Math.max(1, nReal | 0)), R = aiRng(aiHash('ai:' + groupId)), out = [];
  const mean = AI_MEAN[Math.max(0, Math.min(4, tier | 0))];
  for (let i = 0; i < nb; i++) {
    const q = (i * 0.6180339887 + 0.31) % 1;
    const T = Math.round(mean * (0.1 + 1.45 * Math.pow(q, 1.1) * (0.9 + R() * 0.2)));
    const w = []; let sum = 0;
    for (let k = 0; k < 28; k++) { const act = (k % 4 === 1 || k % 4 === 2) ? 1 : 0.35, x = (R() < 0.16 ? 0 : 1) * act * (0.4 + R() * 1.2); w.push(x); sum += x; }
    if (sum <= 0) { w[6] = 1; sum = 1; }
    const C = [0]; for (let k = 0; k < 28; k++) C.push(C[k] + w[k] / sum);
    out.push({ k: i, T, C });
  }
  return out;
}
function aiLp(b, f) { if (f >= 1) return b.T; f = Math.max(0, f); const x = f * 28, k = Math.min(27, Math.floor(x)), fr = x - k; return Math.floor(b.T * (b.C[k] + fr * (b.C[k + 1] - b.C[k]))); }

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
/* 앱의 날짜 키는 UTC 기준 8자리 숫자 yyyymmdd (utcKey). 문자열 '20261215'도 허용 */
const isDayKey = s => /^\d{8}$/.test(String(s));
const inSeason = (k, season) => { if (!isDayKey(k)) return false; const n = +k, t = Date.UTC((n / 10000) | 0, ((n / 100) | 0) % 100 - 1, n % 100), st = EPOCH + season * SEASON_MS; return t >= st && t < st + SEASON_MS; };

function cors(res) {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
}

async function requireAuth(req) {
  const h = req.get('Authorization') || '';
  const m = /^Bearer (.+)$/.exec(h);
  if (!m) return null;
  try { return await admin.auth().verifyIdToken(m[1]); } catch (e) { return null; }
}

/* 그룹 배정: 카운터 문서를 트랜잭션으로 증가시켜 25명(다이아 20명) 단위로 버킷 생성 */
async function assignGroup(season, tier) {
  const ctrRef = db.collection('groupCounters').doc(`${season}_${tier}`);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ctrRef);
    let bucket = 0, count = 0;
    if (snap.exists) { bucket = snap.data().bucket || 0; count = snap.data().count || 0; }
    if (count >= GROUP_SIZE(tier)) { bucket += 1; count = 0; }
    count += 1;
    tx.set(ctrRef, { bucket, count }, { merge: true });
    return `${season}_${tier}_${bucket}`;
  });
}

exports.submitLeague = onRequest({ region: REGION, cors: true, memory: '256MiB' }, async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const decoded = await requireAuth(req);
  if (!decoded) return res.status(401).json({ error: 'auth' });
  const uid = decoded.uid;
  const b = req.body || {};
  const season = currentSeason();                 // 서버 기준 '지금' 시즌만 인정 (조작 방지)
  if (clampInt(b.season, 0, 1e6) !== season) return res.status(400).json({ error: 'season' });
  if (!isDayKey(b.day)) return res.status(400).json({ error: 'day' });
  const dayLp = clampInt(b.dayLp, 0, 600);         // 하루 최대 ≈ 10판 × 판당 최대 54점 + 오늘의 밤 8점 ≈ 550 → 여유 600
  const lq = clampInt(b.lq, 0, 200);               // 레벨 최고점 3개 합(≤ 162)
  const w = clampInt(b.w, 0, 39);                  // 이름 단어 RK_N = 40
  const d = clampInt(b.d, 10, 99);
  const av = clampInt(b.av, 0, 99);                // 아바타 AV_N = 100
  const cc = /^[A-Z]{2}$/.test(String(b.cc || '')) ? String(b.cc) : '';   // v6: 나라 코드(국기 표시용)

  const playerRef = db.collection('leaguePlayers').doc(uid);

  const result = await db.runTransaction(async tx => {
    const pSnap = await tx.get(playerRef);
    const p = pSnap.exists ? pSnap.data() : null;
    const sameSeason = !!(p && p.season === season);
    /* v3: 출시 시즌 — 모든 플레이어는 브론즈에서 시작. 앱이 보낸 단계는 믿지 않고,
       서버 주간 정산(tierSync2)으로 정해진 단계만 사용. v2에서 앱 단계를 이어받은 기록도 브론즈로 되돌림 */
    const synced = !!(p && p.tierSync2);
    const tier = synced && typeof p.tier === 'number' ? p.tier : 0;
    const oldGroupId = sameSeason ? (p.groupId || null) : null;
    const regroup = !!(oldGroupId && p.tier !== tier);          // 단계가 바뀌면 그 단계의 그룹으로 다시 배정
    const existingGroupId = regroup ? null : oldGroupId;
    const days = (sameSeason && p.days) ? { ...p.days } : {};
    /* v4: 앱이 이번 시즌 날짜별 점수를 통째로 보내면(전송 실패로 빠진 날 복구) 날짜마다 큰 값을 남김 */
    const sent = Object.assign({}, b.days && typeof b.days === 'object' ? b.days : {}, { [String(b.day)]: b.dayLp });
    for (const k of Object.keys(sent).slice(0, 20)) { if (!inSeason(k, season)) continue; const v = clampInt(sent[k], 0, 600); if (!(days[k] >= v)) days[k] = v; }
    const top5 = Object.values(days).sort((x, y) => y - x).slice(0, TOPDAYS);
    const lp = top5.reduce((x, y) => x + y, 0);
    const patch = { season, tier, tierSync2: true, days, lp, lq, w, d, av, updatedAt: Date.now() };
    if (cc) patch.cc = cc;
    if (existingGroupId) patch.groupId = existingGroupId;
    tx.set(playerRef, patch, { merge: true });
    return { tier, groupId: existingGroupId, lp, oldGroupId: regroup ? oldGroupId : null };
  });

  if (result.oldGroupId) {
    await db.collection('groups').doc(result.oldGroupId)
      .update({ [`members.${uid}`]: admin.firestore.FieldValue.delete() }).catch(() => {});
  }

  let groupId = result.groupId;
  if (!groupId) {
    groupId = await assignGroup(season, result.tier);
    await playerRef.set({ groupId }, { merge: true });
  }

  await db.collection('groups').doc(groupId).set({
    season, tier: result.tier,
    members: { [uid]: Object.assign({ w, d, av, lp: result.lp }, cc ? { cc } : {}) }
  }, { merge: true });

  return res.json({ ok: true, season, tier: result.tier, groupId, lp: result.lp });
});

/* 매주 월요일 00:05 UTC(한국 09:05) — 지난 시즌 그룹별 승급·강등 정산 */
exports.weeklySettle = onSchedule({ schedule: '5 0 * * 1', timeZone: 'UTC', region: REGION }, async () => {
  const endedSeason = currentSeason() - 1; // 방금 끝난 시즌
  const groups = await db.collection('groups').where('season', '==', endedSeason).get();
  let batch = db.batch(), n = 0;
  const flush = async () => { if (n) { await batch.commit(); batch = db.batch(); n = 0; } };
  for (const g of groups.docs) {
    const data = g.data();
    const tier = data.tier, members = data.members || {};
    const rows = Object.entries(members).map(([uid, m]) => ({ uid, lp: m.lp || 0 }));
    /* v5: 빈자리는 연습 상대(AI)로 채워서 순위 계산 — 앱 화면과 같은 공식(aiBots, 시즌 끝 점수) */
    for (const b of aiBots(g.id, tier, rows.length)) rows.push({ uid: null, ai: true, lp: aiLp(b, 1) });
    rows.sort((a, b) => b.lp - a.lp || (a.ai ? 1 : 0) - (b.ai ? 1 : 0));
    const total = rows.length;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], rank = i + 1;
      if (r.ai) continue;
      let nextTier = tier;
      if (r.lp > 0 && rank <= UP[tier]) nextTier = Math.min(TIERS - 1, tier + 1);
      else if (r.lp > 0 && DOWN[tier] && rank > total - DOWN[tier]) nextTier = Math.max(0, tier - 1);
      batch.set(db.collection('leaguePlayers').doc(r.uid), { tier: nextTier, tierSync2: true, lastRank: rank, lastTier: tier }, { merge: true });
      n++;
      if (n >= 400) await flush();
    }
  }
  await flush();
  console.log(`weeklySettle: season ${endedSeason} 처리 완료, 그룹 ${groups.size}개`);
});
