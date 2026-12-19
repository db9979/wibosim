// Geldwert eines Punkts Zufriedenheit der Großkunden (docs/LIEFERKETTE.md 5, Messung zur Lieferquote): echte Regeln aus
// src/firmclients.js (satTarget, keepP, newP, CL) – Zufriedenheit folgt dem Ziel, Verlängerung nach keepP, Kündigung bei
// sehr Unzufriedenen, Neukunden nach newP; Verlust bzw. Gewinn eines Kunden ändert das Gewinnniveau um Anteil × lossK.
// Gemessen: Unterschied im Gewinnniveau bei verschobenem Ziel (Eingang „otif“) gegenüber 0, gepaarter fester Zufall.
//   node scripts/satvalue.mjs [--runs 200000] [--quarters 40]
process.env.NODE_ENV ??= 'test';
const { CL, keepP, newP, satTarget } = await import('../src/firmclients.js');
const A = process.argv.slice(2);
const arg = (k, d) => { const i = A.indexOf(`--${k}`); return i >= 0 ? Number(A[i + 1]) : d; };
const N = arg('runs', 200000), Q = arg('quarters', 40), LOSS_K = 0.5;   // firmClientLossK (Vorgabe)
let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function run(off) {
  seed = 777;
  const byQ = new Array(Q).fill(0);
  for (let r = 0; r < N; r++) {
    const list = [];
    const k0 = CL.n[0] + Math.floor(rnd() * (CL.n[1] - CL.n[0] + 1)), tot = CL.total[0] + rnd() * (CL.total[1] - CL.total[0]);
    for (let i = 0; i < k0; i++) list.push({ share: tot / k0, sat: Math.round(CL.sat0[0] + rnd() * (CL.sat0[1] - CL.sat0[0])), end: CL.term[0] + (i % 5) });
    let lvl = 0;
    for (let q = 0, reports = 1; q < Q; q++, reports++) {
      const tgt = satTarget({ otif: off });
      for (const c of list) c.sat = Math.round(Math.max(0, Math.min(100, c.sat + 0.5 * (tgt - c.sat) + (rnd() - 0.5) * 10)));
      for (const c of [...list]) if (c.sat < CL.churn.sat && rnd() < CL.churn.p) { list.splice(list.indexOf(c), 1); lvl -= c.share * LOSS_K; }
      for (const c of [...list]) {
        if (c.end > reports) continue;
        if (rnd() < keepP(c.sat)) c.end = reports + CL.term[0] + Math.floor(rnd() * (CL.term[1] - CL.term[0] + 1));
        else { list.splice(list.indexOf(c), 1); lvl -= c.share * LOSS_K; }
      }
      if (rnd() < newP(list.length)) { const sh = Math.round((CL.newShare[0] + rnd() * (CL.newShare[1] - CL.newShare[0])) * 1000) / 1000; list.push({ share: sh, sat: 65, end: reports + CL.term[0] + Math.floor(rnd() * 3) }); lvl += sh * LOSS_K; }
      byQ[q] += lvl;
    }
  }
  return byQ.map((v) => v / N);
}
const base = run(0);
const pc = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(3)} %`;
for (const off of [-1.25, -4, 2]) {
  const d = run(off).map((v, i) => v - base[i]);
  const m16 = d.slice(0, 16).reduce((a, v) => a + v, 0) / 16, ss = d.slice(20).reduce((a, v) => a + v, 0) / Math.max(1, d.length - 20);
  console.log(`Ziel ${off >= 0 ? '+' : ''}${off} Punkte: Gewinnniveau nach 4/8/16 Quartalen ${pc(d[3])} / ${pc(d[7])} / ${pc(d[15])}, Mittel 16 Quartale ${pc(m16)}, eingeschwungen ${pc(ss)} – je Punkt ${pc(ss / off)}`);
}
