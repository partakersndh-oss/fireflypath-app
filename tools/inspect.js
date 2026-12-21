// 점검용: 비정상 전체 랭킹 문서 찾기 (읽기 전용)
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
(async () => {
  const gl = await db.collection('global').get();
  const rows = gl.docs.map(d => ({ d, x: d.data() })).sort((a, b) => (b.x.sc || 0) - (a.x.sc || 0));
  console.log('상위 12 (점수순): 순위 id앞6 lv st 비율 sc cc upd');
  rows.slice(0, 12).forEach((r, i) => console.log(i + 1, r.d.id.slice(0, 6), 'lv', r.x.lv, 'st', r.x.st, 'ratio', ((r.x.st || 0) / Math.max(1, r.x.lv || 0)).toFixed(2), 'sc', r.x.sc, 'cc', r.x.cc || '-', 'upd', r.d.updateTime.toDate().toISOString()));
  const sus = rows.filter(r => (r.x.lv || 0) > 1000 || ((r.x.lv || 0) > 30 && (r.x.st || 0) < (r.x.lv || 0)));
  console.log('의심 문서 수', sus.length);
  for (const r of sus) {
    const x = r.x, id = r.d.id;
    console.log('SUS', id.slice(0, 6), JSON.stringify({ lv: x.lv, st: x.st, sc: x.sc, w: x.w, d: x.d, av: x.av, cc: x.cc || '-' }), 'created', r.d.createTime.toDate().toISOString(), 'updated', r.d.updateTime.toDate().toISOString());
    try { const u = await admin.auth().getUser(id); console.log('  auth 생성', u.metadata.creationTime, '| 마지막 로그인', u.metadata.lastSignInTime, '| 마지막 활동', u.metadata.lastRefreshTime || '-'); } catch (e) { console.log('  auth 조회 실패', e.code || e.message); }
    const lp = await db.collection('leaguePlayers').doc(id).get();
    console.log('  리그', lp.exists ? JSON.stringify({ season: lp.data().season, tier: lp.data().tier, lp: lp.data().lp, upd: lp.data().updatedAt ? new Date(lp.data().updatedAt).toISOString() : null }) : '없음');
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
