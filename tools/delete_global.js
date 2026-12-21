// 관리자: 비정상 전체 랭킹 문서 1건 삭제 (id 앞자리 + 레벨이 정확히 맞을 때만)
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
const PREFIX = 'vS7hon', LV = 6279, ST = 601;
(async () => {
  const gl = await db.collection('global').get();
  const hit = gl.docs.filter(d => d.id.startsWith(PREFIX) && d.data().lv === LV && d.data().st === ST);
  console.log('일치 문서 수', hit.length);
  if (hit.length !== 1) { console.log('정확히 1건이 아니라서 삭제 안 함'); process.exit(1); }
  await hit[0].ref.delete();
  const after = await db.collection('global').doc(hit[0].id).get();
  console.log('삭제 완료:', !after.exists, '| 남은 전체 랭킹 문서', (await db.collection('global').get()).size);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
