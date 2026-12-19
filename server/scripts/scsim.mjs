// Lieferkette Stufe 1 (Einkauf): Messlauf ohne Drift (docs/LIEFERKETTE.md 4.8, 11.2). Viele Firmen aller Branchen laufen
// mit dem echten Code aus src/firmsc.js (Einkaufsindizes aus src/scindex.js, fester Zufall) über viele Quartale – nur
// Firmentakt und Spielwelt sind schlanke Attrappen (kein Orderbuch, keine Kurse). Gemessen je Politik:
//   Gewinnwirkung = Mittel über Firmen und Quartale von (Änderung des Gewinnniveaus aus der Lieferkette + Kassenbuchungen
//                   des Quartals ÷ Quartalsgewinn), dazu die Krise „Lieferengpass“ mit dem Kostenfaktor der Absicherung
//   Streuung      = Standardabweichung der Quartalswirkung je Firma (Mittel über Firmen)
// Politiken:
//   auto     Autopilot (Ruhemodus): Standardverträge, Standardbestand, Empfehlungen – die Bezugspolitik
//   absich   alles absichern: Rahmenverträge (4 Quartale) bei allen Lieferanten, Zweitlieferant je Vorprodukt, Höchstbestand
//   ohne     nichts absichern: Spot, kein Zweitlieferant, kein Bestand
//   gierig   Zeitpunkt wählen: Rahmenvertrag nur, wenn der Terminpreis mehr als 2 % unter üblich liegt, sonst Spot; kein Bestand
//   rahmen   nur Verträge: Rahmenverträge (4 Quartale) bei allen Lieferanten, sonst wie Autopilot (misst den Wert des Rahmens)
//   spot     nur Verträge: alles Spot, sonst wie Autopilot
//   ratsche  Rahmen (4 Quartale) bei allen Lieferanten; fällt der Terminpreis der Restlaufzeit mehr als 2 % unter den
//            festen Preis, auf Spot wechseln und sofort neu festschreiben (prüft, dass vorzeitiger Ausstieg nichts schenkt)
// Aufruf (im Ordner server):
//   node scripts/scsim.mjs                       10 Welten × 30 Firmen × 24 Quartale (Echtzeit: 63 Handelstage je Quartal)
//   node scripts/scsim.mjs --worlds 20 --firms 40 --quarters 24 --qd 63 --seed 1 --json out.json
//   node scripts/scsim.mjs --plan                misst die Planquoten ℓ je Kreislauf (Autopilot) für scrules.PLAN_L
//   node scripts/scsim.mjs --set '{"firmScFrameFee":0.002}'
process.env.NODE_ENV ??= 'test';
const SR = await import('../src/scrules.js');
const R = await import('../src/firmrules.js');
const SC = await import('../src/firmsc.js');
const C = await import('../src/firmops.js');
const { ScIndex } = await import('../src/scindex.js');
const { SCHEMA } = await import('../src/settings.js');
const { hrand } = await import('../src/npcproducts.js');
const { SECTORS } = await import('../src/world.js');
import fs from 'node:fs';

const A = process.argv.slice(2);
const arg = (k, d) => { const i = A.indexOf(`--${k}`); return i >= 0 ? A[i + 1] : d; };
const WORLDS = Number(arg('worlds', 10)), FIRMS = Number(arg('firms', 30)), QN = Number(arg('quarters', 24)), QD = Number(arg('qd', 63)), SEED = Number(arg('seed', 1));
const PLAN = A.includes('--plan');
const SET = JSON.parse(arg('set', '{}'));
const POLICIES = PLAN ? ['auto'] : (arg('policies', 'auto,absich,ohne,gierig')).split(',');
const SECTOR_LIST = Object.keys(SECTORS);
const E0 = 1_000_000;

/** Einstellungen: Vorgaben aus dem Schema (Lieferkette Stufe 1 an), dazu --set */
function cfgOf() {
  const c = {};
  for (const [k, v] of Object.entries(SCHEMA.game)) c[k] = Array.isArray(v) ? v[0] : v;
  return { ...c, quarterDays: QD, firmCtlEnabled: true, firmScStage: 1, firmScPrices: true, ...SET };
}
/** schlanke Spielwelt: nur was firmsc.js im Einkauf braucht */
function makeWorld(w) {
  const cfg = cfgOf();
  const g = { day: 0, cfg, season: { n: 1 }, stocks: new Map(), players: new Map(), econ: { revalue: (fn) => fn() }, credit: { onPayout() {}, onCapitalIncrease() {} } };
  g.scIndex = new ScIndex(g, { seed: 7919 * (SEED * 1000 + w) + 13 });
  const F = { cfg, g, list: [], touch() {}, tell() {}, logDecision() {}, adminNote() {}, bySymbol: () => null, active() { return this.list; }, founderFirm(p) { return this.list.find((pf) => pf.owner === p.id); }, view: () => null };
  F.sc = SC.init(F, { seed: 104729 * (SEED * 1000 + w) + 7 });
  F.stockOf = (pf) => pf._s;
  return F;
}
function makeFirm(F, k, sector) {
  const pf = { id: `f${k}`, owner: `p${k}`, name: `Firma ${k}`, sector, status: 'startup', reports: 0, scale: 1, levers: { price: 'masse' }, products: [], sites: [], hedges: [], growth: { tier: 1 } };
  pf._s = { symbol: `F${k}`, shares: 1, fund: { consensus: E0, bs: { eq: 10 * E0, cash: E0 } } };
  F.list.push(pf);
  SC.ensure(F, pf);
  SC.ensureSup(F, pf, pf._s);
  pf.sc.auto.einkauf = 'ruhe';   // Autopilot entscheidet sofort
  return pf;
}
/** Politik täglich anwenden (vor dem Einkaufstakt) */
function policyDay(F, pf, pol) {
  const x = pf.sc, s = pf._s;
  if (pol === 'auto') return;
  if (pol === 'ratsche') {
    for (const sup of x.sup) {
      const ins = Object.keys(sup.ins).filter((i) => !SR.INDICES[i]?.via);
      if (!ins.length) continue;
      const frame = sup.con?.kind === 'rahmen' && (sup.con.end ?? 0) > pf.reports;
      if (!frame) { SC.lockFrame(F, pf, s, x, sup, 4); continue; }
      const left = Math.max(1, (sup.con.end - pf.reports) * QD - (F.g.day % QD));
      const gap = ins.reduce((a, i) => a + ((sup.con.lock?.[i] ?? 1) - F.g.scIndex.avgForward(i, left)), 0) / ins.length;
      if (gap > 0.02) { SC.supplier(F, { id: pf.owner }, { op: 'contract', sup: sup.id, kind: 'spot' }); SC.lockFrame(F, pf, s, x, sup, 4); }
    }
    return;
  }
  if (pol === 'rahmen' || pol === 'spot') {
    for (const sup of x.sup) {
      if (!Object.keys(sup.ins).some((i) => !SR.INDICES[i]?.via)) continue;
      const frame = sup.con?.kind === 'rahmen' && (sup.con.end ?? 0) > pf.reports;
      if (pol === 'rahmen' && !frame) SC.lockFrame(F, pf, s, x, sup, 4);
      if (pol === 'spot' && sup.con?.kind === 'rahmen') sup.con = { kind: 'spot', lock: null, end: null, fee: 0, q: 0 };
    }
    return;
  }
  const store = SC.buyStore(pf);
  for (const [i, st] of Object.entries(x.stock)) {
    const t = pol === 'absich' ? SR.stockMax(i, store) : 0;
    if (st.tgt !== t) { st.tgt = t; st.days = Math.min(st.days, t); }
  }
  if (pol === 'absich') {
    for (const i of Object.keys(x.plan.need)) if (!x.sup.some((y) => (y.ins[i] ?? 0) > 0 && (y.ins[i] ?? 0) < 0.5)) {
      C.book(F, pf, s, -SR.SETUP_E * C.qE(s));
      SC.setSecond(F, pf, s, i, true, { pay: false });
    }
  } else {
    for (const i of Object.keys(x.plan.need)) if (x.sup.some((y) => (y.ins[i] ?? 0) > 0 && (y.ins[i] ?? 0) < 0.5)) SC.setSecond(F, pf, s, i, false);
  }
  for (const sup of x.sup) {
    const priced = Object.keys(sup.ins).some((i) => !SR.INDICES[i]?.via);
    if (!priced) continue;
    const frame = sup.con?.kind === 'rahmen' && (sup.con.end ?? 0) > pf.reports;
    if (pol === 'absich' && !frame) SC.lockFrame(F, pf, s, x, sup, 4);
    if (pol === 'ohne' && sup.con?.kind === 'rahmen') sup.con = { kind: 'spot', lock: null, end: null, fee: 0, q: 0 };
    if (pol === 'gierig') {
      const fw = Object.keys(sup.ins).filter((i) => !SR.INDICES[i]?.via).map((i) => F.g.scIndex.avgForward(i, 2 * QD));
      const cheap = fw.length && fw.reduce((a, v) => a + v, 0) / fw.length < 0.98;
      if (!frame && cheap) SC.lockFrame(F, pf, s, x, sup, 2);
      if (!frame && !cheap && sup.con?.kind === 'rahmen') sup.con = { kind: 'spot', lock: null, end: null, fee: 0, q: 0 };
    }
  }
  // offene Entscheidungen (Ruhemodus entscheidet sofort) – Vertragsende: Politik statt Empfehlung
}
/** Krise „Lieferengpass“: Wahrscheinlichkeit je Quartal wie im Spiel (firmCrisisRate × Anteil der Art), Kosten der besten Option */
function crisisP(sector) {
  const w = R.crisisWeights({ sector });
  const sum = Object.values(w).reduce((a, v) => a + v, 0);
  return 0.5 * (w.lieferengpass ?? 0) / sum;
}
const BEST_COST = Math.min(...R.CRISES.lieferengpass.options.map((o) => (o.cost ?? 0) + (o.later?.p ?? 0) * (o.later?.cost ?? 0)));

function runPolicy(pol) {
  const res = { pol, q: 0, sum: 0, sumSq: 0, perFirm: [], crisis: 0, cash: 0, level: 0, posten: {}, byLoop: {} };
  for (let w = 0; w < WORLDS; w++) {
    const F = makeWorld(w);
    const firms = [];
    for (let k = 0; k < FIRMS; k++) firms.push(makeFirm(F, w * 1000 + k, SECTOR_LIST[(k + w) % SECTOR_LIST.length]));
    const track = firms.map((pf) => ({ pf, c0: pf._s.fund.consensus, b0: 0, vals: [] }));
    for (let q = 0; q < QN; q++) {
      for (let d = 0; d < QD; d++) {
        F.g.day++;
        F.g.scIndex.day(F.g.day);
        for (const t of track) { policyDay(F, t.pf, pol); SC.day(F, t.pf); }
      }
      for (const t of track) {
        const pf = t.pf, s = pf._s;
        pf.reports++;
        SC.quarter(F, pf, s);
        // Krise Lieferengpass (fester Zufall je Firma und Quartal)
        // gezählt wird nur, was die Lieferkette an der Krise ändert: (Faktor − 1) × Kosten (Standardfirma: 0)
        let cr = 0, crFull = 0;
        if (hrand(SEED, w, pf.id, q, 'krise') < crisisP(pf.sector)) {
          const info = SC.crisisInfo(F, pf);
          cr = BEST_COST * ((info?.factor ?? 1) - 1);
          crFull = BEST_COST * (info?.factor ?? 1);
        }
        const E = C.qE(s);
        const cash = (pf.ctlBook ?? 0) - t.b0;
        t.b0 = pf.ctlBook ?? 0;
        const lvl = s.fund.consensus / t.c0 - 1;
        const v = lvl + cash / E - cr;
        t.vals.push(v);
        t.sc = [...(t.sc ?? []), cash / E];
        t.full = [...(t.full ?? []), lvl + cash / E - crFull];
        res.crisis += cr; res.cash += cash / E; res.level += lvl;
        const h = pf.sc.hist.at(-1);
        for (const p of h?.posten ?? []) res.posten[p.k] = (res.posten[p.k] ?? 0) + p.ab / E;
        const lp = SR.scOf(pf.sector).loop;
        const L = (res.byLoop[lp] ??= { n: 0, lost: 0, db: 0 });
        const a = h?.posten?.find((y) => y.k === 'ausfall');
        if (a && q >= SR.FIRST_EVENT_R + 1) { L.n++; L.lost += a.ist; L.db += (pf.sc.plan.items ?? []).reduce((z, it) => z + Math.max(0, it.db), 0); }
      }
    }
    for (const t of track) {
      const m = t.vals.reduce((a, v) => a + v, 0) / t.vals.length;
      const sd = Math.sqrt(t.vals.reduce((a, v) => a + (v - m) ** 2, 0) / Math.max(1, t.vals.length - 1));
      const ms = t.sc.reduce((a, v) => a + v, 0) / t.sc.length;
      const sdSc = Math.sqrt(t.sc.reduce((a, v) => a + (v - ms) ** 2, 0) / Math.max(1, t.sc.length - 1));
      const mf = t.full.reduce((a, v) => a + v, 0) / t.full.length;
      const sdFull = Math.sqrt(t.full.reduce((a, v) => a + (v - mf) ** 2, 0) / Math.max(1, t.full.length - 1));
      const ch = t.sc.slice(1).map((v, i) => v - t.sc[i]);
      const sdCh = Math.sqrt(ch.reduce((a, v) => a + v * v, 0) / Math.max(1, ch.length));
      res.perFirm.push({ m, sd, sdSc, sdFull, sdCh, sector: t.pf.sector });
      res.sum += t.vals.reduce((a, v) => a + v, 0); res.q += t.vals.length;
    }
  }
  const n = res.perFirm.length;
  const mean = res.sum / res.q;
  const se = Math.sqrt(res.perFirm.reduce((a, f) => a + (f.m - mean) ** 2, 0) / Math.max(1, n - 1) / n);
  return {
    pol, firms: n, quarters: res.q, mean, se, sd: res.perFirm.reduce((a, f) => a + f.sd, 0) / n, sdSc: Math.sqrt(res.perFirm.reduce((a, f) => a + f.sdSc ** 2, 0) / n),
    sdFull: Math.sqrt(res.perFirm.reduce((a, f) => a + f.sdFull ** 2, 0) / n), sdCh: Math.sqrt(res.perFirm.reduce((a, f) => a + f.sdCh ** 2, 0) / n),
    crisis: res.crisis / res.q, cash: res.cash / res.q, level: res.level / res.q,
    posten: Object.fromEntries(Object.entries(res.posten).map(([k, v]) => [k, v / res.q])),
    planL: Object.fromEntries(Object.entries(res.byLoop).map(([k, v]) => [k, v.db > 0 ? v.lost / v.db : null])),
  };
}

const t0 = Date.now();
const out = [];
for (const pol of POLICIES) out.push(runPolicy(pol));
const pc = (x, d = 2) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)} %`;
console.log(`Lieferkette Stufe 1 – ${WORLDS} Welten × ${FIRMS} Firmen × ${QN} Quartale (qd ${QD}), Seed ${SEED}${Object.keys(SET).length ? `, ${JSON.stringify(SET)}` : ''}`);
const ref = out.find((r) => r.pol === 'auto');
for (const r of out) {
  console.log(`${r.pol.padEnd(7)} Gewinnwirkung ${pc(r.mean, 3)} ± ${(r.se * 100).toFixed(3)} je Quartal${ref && r !== ref ? ` (gegen Autopilot ${pc(r.mean - ref.mean, 3)})` : ''} · Streuung mit Krise ${(r.sdFull * 100).toFixed(2)} % E, Kasse ${(r.sdSc * 100).toFixed(2)} %, Quartal zu Quartal ${(r.sdCh * 100).toFixed(2)} % · Kasse ${pc(r.cash, 3)}, Niveau ${pc(r.level, 3)}, Krise ggü. Standard ${pc(-r.crisis, 3)}`);
  console.log(`        Posten je E: ${Object.entries(r.posten).map(([k, v]) => `${k} ${pc(v, 3)}`).join(' · ')}`);
  if (PLAN || r.pol === 'auto') console.log(`        gemessener Ausfallschaden je Plan-DB (ℓ): ${Object.entries(r.planL).map(([k, v]) => `${k} ${v != null ? (v * 100).toFixed(3) : '–'} %`).join(' · ')}  (scrules.PLAN_L: ${Object.entries(SR.PLAN_L).map(([k, v]) => `${k} ${(v * 100).toFixed(3)} %`).join(' · ')})`);
}
console.log(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const j = arg('json', null);
if (j) fs.writeFileSync(j, JSON.stringify(out, null, 2));
