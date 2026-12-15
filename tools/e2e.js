// 끝까지 테스트 (실제 앱과 같은 형식): 익명 로그인 → submitLeague(옛 앱 형식, 새 앱 형식) → 앱처럼 Firestore REST로 읽기 → 테스트 데이터 삭제
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
const KEY = 'AIzaSyDK8BcfU8O7Tb6qss-KXtWwbInrCqufWQE', FN = 'https://asia-northeast3-fireflypath-eac6f.cloudfunctions.net/submitLeague';
const FS = 'https://firestore.googleapis.com/v1/projects/fireflypath-eac6f/databases/(default)/documents';
const EPOCH = Date.UTC(2024, 0, 1), season = Math.floor((Date.now() - EPOCH) / (7 * 864e5));
const K = t => { const x = new Date(t); return x.getUTCFullYear() * 10000 + (x.getUTCMonth() + 1) * 100 + x.getUTCDate(); }, today = K(Date.now()), yday = K(Date.now() - 864e5);
const uids = [];
async function anon() { const a = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) })).json(); uids.push(a.localId); return a; }
async function send(a, body) { const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.idToken, Origin: 'https://localhost' }, body: JSON.stringify(body) }); return r.status + ' ' + await r.text(); }
(async () => {
  const A = await anon(), B = await anon();
  console.log('옛 앱(1.0.17) 형식 →', await send(A, { season, tier: 0, day: today, dayLp: 144, lq: 60, n: 6, salt: 76152431, w: 13, d: 77, av: 58 }));
  console.log('새 앱(1.0.18) 형식 →', await send(B, { season, tier: 1, day: today, dayLp: 50, days: { [yday]: 94, [today]: 50 }, lq: 30, n: 2, salt: 1, w: 3, d: 42, av: 7 }));
  // 앱의 board()처럼 REST로 내 문서 → 그룹 읽기
  const r1 = await fetch(`${FS}/leaguePlayers/${A.localId}`, { headers: { Authorization: 'Bearer ' + A.idToken } }); const d1 = await r1.json();
  const F = d1.fields || {}; console.log('앱이 내 문서 읽기 HTTP', r1.status, 'season', F.season && F.season.integerValue, 'tier', F.tier && F.tier.integerValue, 'sync2', F.tierSync2 && F.tierSync2.booleanValue, 'lp', F.lp && F.lp.integerValue, 'av', F.av && F.av.integerValue);
  const gid = F.groupId && F.groupId.stringValue; const r2 = await fetch(`${FS}/groups/${gid}`, { headers: { Authorization: 'Bearer ' + A.idToken } }); const d2 = await r2.json();
  const mv = d2.fields && d2.fields.members && d2.fields.members.mapValue.fields || {}; console.log('앱이 그룹 읽기 HTTP', r2.status, gid, '그룹원', Object.keys(mv).length, '명, 점수', Object.values(mv).map(m => m.mapValue.fields.lp.integerValue));
  const r3 = await fetch(`${FS}/leaguePlayers/${B.localId}`, { headers: { Authorization: 'Bearer ' + A.idToken } }); console.log('남의 문서 읽기 차단 HTTP', r3.status);
  // 정리
  for (const uid of uids) { const p = (await db.collection('leaguePlayers').doc(uid).get()).data(); await db.collection('leaguePlayers').doc(uid).delete();
    if (p && p.groupId) { const gr = db.collection('groups').doc(p.groupId), g = (await gr.get()).data(); if (g) { if (Object.keys(g.members || {}).length <= 1) await gr.delete(); else await gr.update({ [`members.${uid}`]: admin.firestore.FieldValue.delete() }); }
      const cr = db.collection('groupCounters').doc(`${season}_${p.tier}`), c = (await cr.get()).data(); if (c) { if (c.count <= 1) await cr.delete(); else await cr.update({ count: c.count - 1 }); } }
    await admin.auth().deleteUser(uid); }
  console.log('테스트 데이터 삭제 완료');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
