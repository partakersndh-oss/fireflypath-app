// 점검용: 기간별 신규 사용자 레벨 도달 비율 (읽기 전용)
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
(async () => {
  const gl = await db.collection('global').get();
  const A = Date.parse('2026-12-17T15:00:00Z'), B = Date.parse('2026-12-22T15:00:00Z');
  const R = {}; gl.docs.forEach(d => { const x = d.data(), t = d.createTime.toMillis(); if (t < A) return; const per = t < B ? 'p1218_22' : 'p1223_'; const k = per + '_' + (x.cc || '-'); R[k] = R[k] || { n: 0, lv1: 0, lv3: 0, lv5: 0, lv10: 0 }; R[k].n++; [1, 3, 5, 10].forEach(v => { if ((x.lv || 0) >= v) R[k]['lv' + v]++; }); });
  console.log('PER', JSON.stringify(R));
  const days = {}; gl.docs.forEach(d => { const t = d.createTime.toMillis(); if (t < B) return; const day = new Date(t + 9 * 3600e3).toISOString().slice(5, 10); const k = day + '_' + (d.data().cc || '-'); days[k] = (days[k] || 0) + 1; });
  console.log('DAYS', JSON.stringify(days), 'TOTAL', gl.size);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
