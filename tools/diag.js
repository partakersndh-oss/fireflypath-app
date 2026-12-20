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
  const ccs = {}; gl.docs.forEach(d => { const c = d.data().cc || '-'; ccs[c] = (ccs[c] || 0) + 1; }); console.log('global 나라별', JSON.stringify(ccs));
  gl.docs.filter(d => (d.data().lv || 0) >= 10).sort((a, b) => (b.data().lv || 0) - (a.data().lv || 0)).forEach(d => { const x = d.data(); console.log('LV10+', x.cc || '-', 'lv', x.lv, 'st', x.st, 'w', x.w, 'd', x.d, 'upd', d.updateTime.toDate().toISOString(), 'created', d.createTime.toDate().toISOString()); });
  { const T = [1, 5, 10, 15, 30], R = {}; gl.docs.forEach(d => { const x = d.data(), c = x.cc || '-'; R[c] = R[c] || { n: 0 }; R[c].n++; T.forEach(t => { if ((x.lv || 0) >= t) R[c]['lv' + t] = (R[c]['lv' + t] || 0) + 1; }); }); console.log('LVSUM', JSON.stringify(R)); }
  const lvs = gl.docs.map(d => d.data().lv || 0).sort((a, b) => a - b); console.log('global 레벨 분포', JSON.stringify(lvs));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
