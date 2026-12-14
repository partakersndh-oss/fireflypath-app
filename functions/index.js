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

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
const isDayKey = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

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

exports.submitLeague = onRequest({ region: REGION, cors: true, memory: '128MiB' }, async (req, res) => {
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
  const tierReq = clampInt(b.tier, 0, TIERS - 1);
  const dayLp = clampInt(b.dayLp, 0, 60);          // LG.DAILY_CAP
  const lq = clampInt(b.lq, 0, 30);                // 레벨 최고점 3개 합 보조지표, 느슨한 상한
  const w = clampInt(b.w, 0, 49);
  const d = clampInt(b.d, 10, 99);
  const av = clampInt(b.av, 0, 11);

  const playerRef = db.collection('leaguePlayers').doc(uid);

  const result = await db.runTransaction(async tx => {
    const pSnap = await tx.get(playerRef);
    const p = pSnap.exists ? pSnap.data() : null;
    const sameSeason = !!(p && p.season === season);
    /* v2: 서버가 단계를 확정하기 전(첫 등록, 또는 v1에서 브론즈로 잘못 등록된 뒤 정산 전)에는
       앱에 있던 리그 단계를 한 번만 이어받고, 그 뒤로는 서버 단계(주간 정산 결과)가 항상 우선 */
    const synced = !!(p && (p.tierSync || p.lastTier !== undefined));
    const tier = synced && typeof p.tier === 'number' ? p.tier : tierReq;
    const oldGroupId = sameSeason ? (p.groupId || null) : null;
    const regroup = !!(oldGroupId && p.tier !== tier);          // 단계가 바뀌면 그 단계의 그룹으로 다시 배정
    const existingGroupId = regroup ? null : oldGroupId;
    const days = (sameSeason && p.days) ? { ...p.days } : {};
    days[b.day] = dayLp;
    const top5 = Object.values(days).sort((x, y) => y - x).slice(0, TOPDAYS);
    const lp = top5.reduce((x, y) => x + y, 0);
    const patch = { season, tier, tierSync: true, days, lp, lq, w, d, av, updatedAt: Date.now() };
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
    members: { [uid]: { w, d, av, lp: result.lp } }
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
    rows.sort((a, b) => b.lp - a.lp);
    const total = rows.length;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], rank = i + 1;
      let nextTier = tier;
      if (r.lp > 0 && rank <= UP[tier]) nextTier = Math.min(TIERS - 1, tier + 1);
      else if (r.lp > 0 && DOWN[tier] && rank > total - DOWN[tier]) nextTier = Math.max(0, tier - 1);
      batch.set(db.collection('leaguePlayers').doc(r.uid), { tier: nextTier, tierSync: true, lastRank: rank, lastTier: tier }, { merge: true });
      n++;
      if (n >= 400) await flush();
    }
  }
  await flush();
  console.log(`weeklySettle: season ${endedSeason} 처리 완료, 그룹 ${groups.size}개`);
});
