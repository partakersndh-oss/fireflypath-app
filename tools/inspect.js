// 점검용: 레벨 3 / 5 도달 비율 (읽기 전용)
const admin = require('firebase-admin'); admin.initializeApp({ projectId: 'fireflypath-eac6f' }); const db = admin.firestore();
(async () => {
  const gl = await db.collection('global').get(); const since = Date.parse('2026-12-17T15:00:00Z');
  const R = {}; gl.docs.forEach(d => { const x = d.data(), t = d.createTime.toMillis(); const k = t >= since ? 'new' : 'old'; const c = (x.cc || '-') + '_' + k; R[c] = R[c] || { n: 0, lv1: 0, lv3: 0, lv5: 0, lv10: 0 }; R[c].n++; [1, 3, 5, 10].forEach(v => { if ((x.lv || 0) >= v) R[c]['lv' + v]++; }); });
  console.log('LV35', JSON.stringify(R));
  const days = {}; gl.docs.forEach(d => { const t = d.createTime.toMillis(); if (t < since) return; const day = new Date(t + 9 * 3600e3).toISOString().slice(5, 10); days[day] = days[day] || { n: 0, lv3: 0, lv5: 0 }; days[day].n++; if ((d.data().lv || 0) >= 3) days[day].lv3++; if ((d.data().lv || 0) >= 5) days[day].lv5++; });
  console.log('DAYS', JSON.stringify(days));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
