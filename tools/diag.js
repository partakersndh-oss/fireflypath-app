// 점검용: Firestore 리그 데이터 요약 (읽기 전용)
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
const EPOCH = Date.UTC(2024, 0, 1), season = Math.floor((Date.now() - EPOCH) / (7 * 864e5));
(async () => {
  console.log('현재 시즌', season, '지금(UTC)', new Date().toISOString());
  const lp = await db.collection('leaguePlayers').get(); console.log('leaguePlayers 문서 수', lp.size);
  lp.docs.sort((a, b) => (b.data().updatedAt || 0) - (a.data().updatedAt || 0)).slice(0, 15).forEach(d => { const x = d.data();
    console.log(' -', d.id.slice(0, 6) + '…', 'season', x.season, 'tier', x.tier, 'sync2', !!x.tierSync2, 'group', x.groupId, 'lp', x.lp, 'name', x.w + '/' + x.d, 'upd', x.updatedAt ? new Date(x.updatedAt).toISOString() : null); });
  const gs = await db.collection('groups').get(); console.log('groups 문서 수', gs.size);
  gs.docs.forEach(g => { const x = g.data(); console.log(' -', g.id, 'season', x.season, 'tier', x.tier, 'members', Object.keys(x.members || {}).length); });
  const gl = await db.collection('global').get(); console.log('global(전체 랭킹) 문서 수', gl.size);
  const byDay = {}; gl.docs.forEach(d => { const t = d.createTime ? d.createTime.toDate().toISOString().slice(0, 13) : '?'; byDay[t] = (byDay[t] || 0) + 1; });
  console.log('global 최근 생성 시각별(UTC 시)', JSON.stringify(byDay));
  const lvs = gl.docs.map(d => d.data().lv || 0).sort((a, b) => a - b); console.log('global 레벨 분포', JSON.stringify(lvs));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
