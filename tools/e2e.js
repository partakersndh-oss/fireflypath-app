// 끝까지 테스트: 익명 로그인 → submitLeague 호출 → 저장 확인 → 테스트 데이터 삭제
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
const KEY = 'AIzaSyDK8BcfU8O7Tb6qss-KXtWwbInrCqufWQE', FN = 'https://asia-northeast3-fireflypath-eac6f.cloudfunctions.net/submitLeague';
const EPOCH = Date.UTC(2024, 0, 1), season = Math.floor((Date.now() - EPOCH) / (7 * 864e5)), day = new Date().toISOString().slice(0, 10);
(async () => {
  const a = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) })).json();
  const uid = a.localId; console.log('익명 로그인', uid ? 'OK' : 'FAIL');
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.idToken, Origin: 'https://localhost' },
    body: JSON.stringify({ season, tier: 3, day, dayLp: 144, lq: 60, n: 2, salt: 1, w: 3, d: 42, av: 2 }) });
  console.log('submitLeague HTTP', r.status, await r.text(), 'CORS', r.headers.get('access-control-allow-origin'));
  const p = (await db.collection('leaguePlayers').doc(uid).get()).data(); console.log('저장된 문서', JSON.stringify(p));
  const g = p && p.groupId ? (await db.collection('groups').doc(p.groupId).get()).data() : null; console.log('그룹', p && p.groupId, '인원', g ? Object.keys(g.members).length : 0);
  // 정리
  await db.collection('leaguePlayers').doc(uid).delete();
  if (g) { if (Object.keys(g.members).length <= 1) await db.collection('groups').doc(p.groupId).delete(); else await db.collection('groups').doc(p.groupId).update({ [`members.${uid}`]: admin.firestore.FieldValue.delete() }); }
  if (p) { const cr = db.collection('groupCounters').doc(`${season}_${p.tier}`); const c = (await cr.get()).data(); if (c && c.count <= 1 && !g?.members) await cr.delete(); else if (c && c.count === 1) await cr.delete(); else if (c) await cr.update({ count: c.count - 1 }); }
  await admin.auth().deleteUser(uid); console.log('테스트 데이터 삭제 완료');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
