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
//
// Stufe 2 (Lager und Logistik, Kapitalbindung; docs/LIEFERKETTE.md 5.11): --stage 2 mit echtem src/firmlog.js, Wetter
// fest je Tag und Region (offtext/kontext.js), Streiks im Transportgewerbe fest gewürfelt (STRIKE.p je Quartal), Kredit-
// Attrappe mit onWorkingCapital wie credit.js. Gemessen je Politik: Gewinnwirkung (Niveau + Kasse inkl. Kapitalkosten und
// Anschaffungen, Krise „Lieferengpass“ wie in Stufe 1), Lieferquote und deren Wirkung auf die Zufriedenheit (Punkte; „netto“
// rechnet sie mit scrules.SAT_E in Geld um, gemessen mit scripts/satvalue.mjs), Umweltwert Transport, Kapitalbindungsdauer.
// Politiken Stufe 2:
//   auto      Autopilot (Ruhemodus): Standardwege, Standardbestand, Empfehlungen
//   schlank   kein Sicherheitsbestand
//   vorrat    Höchstbestand (mit zusätzlichem Lager für 30 bzw. 40 Tage)
//   eigenlag  eigenes Lager am Standort        fremdlag  Kontraktlager in einer anderen Region
//   schnell   Luft, wo möglich (Luft ist nicht mehr im Angebot: wie auto)   billig    Schiene bzw. Schiff, wo möglich
//   fuhrpark  eigener Fuhrpark                  verteil   Verteilzentrum in der größten Kundenregion
//   ziel90    Zahlungsziel 90 Tage bei allen Lieferanten
//   gierig    billig + schlank + ziel90
//   strasse   Straße auf allen Wegen (Gegenprobe zu Luft und Schiene als Branchenstandard)
//   --bysector  Wirkung je Branche ausgeben
//   spam      Wege täglich hin und her, Bestand vor dem Stichtag hoch und danach runter (Ausnutzversuch)
//   node scripts/scsim.mjs --stage 2 --worlds 4 --firms 30 --quarters 16 --policies auto,billig,schnell
//
// Stufe 3 (Vertrieb; docs/LIEFERKETTE.md 6, 11.2): --stage 3 mit echtem src/firmsales.js (dazu Einkauf und Logistik im
// Ruhemodus), Branchenstimmung als fester Zufallspfad, Neukunden-Zug je Quartal wie firmclients (newP). Gemessen je
// Politik: Gewinnwirkung (Niveau inkl. neuer Großkunden und Wege/Absicherung + Kasse), Streuung der Kasse,
// Abschlussquote, neue Großkunden je Firma und Jahr, Zufriedenheit der Großkunden (Punkte; netto mit scrules.SAT_E).
// Politiken Stufe 3:
//   auto      Autopilot (Ruhemodus): Empfehlung je Anfrage und Gegenangebot
//   rabatt    immer „Entgegenkommend“ (8 %, 90 Tage), Gegenangebote annehmen (aggressive Rabatte)
//   hart      immer „Hart“ (2 %, 30 Tage), Gegenangebote ablehnen
//   express   immer mit Expresslieferung, wenn möglich, sonst Empfehlung
//   annehmen  Empfehlung, aber jedes Gegenangebot annehmen
//   gierig    das Angebot mit dem höchsten angezeigten Wert (ohne den Wert eines möglichen Großkunden)
//   premium   alle Produkte hochwertig (Autopilot)   guenstig  alle Produkte günstig (Autopilot)
//   online    Wege: online und Händler „viel“, wo erlaubt   wege  Wege jeden Tag umstellen (Ausnutzversuch)
//   versich   Kreditversicherung                    factoring Factoring
//   stichtag  Factoring nur über den Stichtag (vor dem Bericht an, danach wieder aus; Ausnutzversuch)
//   node scripts/scsim.mjs --stage 3 --worlds 3 --firms 30 --quarters 12 --qd 21 --policies auto,rabatt,hart
//
// Stufe 4 (Handel zwischen Spielerfirmen; docs/LIEFERKETTE.md 7, 11.2): --stage 4 mit echtem src/firmb2b.js (Einkauf,
// Logistik und Vertrieb im Ruhemodus wie Stufe 3). Je Politik schließen die Firmen einer Welt Lieferverträge nach festen
// Regeln (jede Firma höchstens zwei, Laufzeit 4 Quartale, danach neu); gemessen wird je Firma die Gewinnwirkung der
// Lieferkette (Änderung des Gewinnniveaus + Kassenbuchungen aller Bereiche je Quartal ÷ Quartalsgewinn) gegen dieselbe
// Firma unter dem Autopiloten (gleicher Seed, gepaart), getrennt nach Lieferanten und Abnehmern, dazu die Summe je Paar.
// Politiken Stufe 4:
//   auto      kein Handel (Bezug)
//   fair      Indexpreis (±0 %), 30 % des Bedarfs
//   rand      Preis am oberen Bandrand (+2 %, Lieferant gewinnt, Abnehmer zahlt)
//   abschlag  Preis am unteren Bandrand (−2 %)
//   spediteur Logistikfirmen fahren als Spediteur (Indexpreis)
//   kreis     Ausnutzversuch: Gegenrichtung und Ringe über dieselbe Ware (muss gesperrt sein)
//   freunde   Ausnutzversuch: alle Gründer befreundet, Vertrag mit +2 % (gesperrt; danach Indexpreis)
//   node scripts/scsim.mjs --stage 4 --worlds 3 --firms 30 --quarters 12 --qd 21 --seed 1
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

if (Number(arg('stage', 1)) >= 4) { await stage4(); process.exit(0); }
if (Number(arg('stage', 1)) >= 3) { await stage3(); process.exit(0); }
if (Number(arg('stage', 1)) >= 2) { await stage2(); process.exit(0); }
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

// ====================================================================== Stufe 2
async function stage2() {
  const L = await import('../src/firmlog.js');
  const POL = arg('policies', 'auto,schlank,vorrat,eigenlag,fremdlag,schnell,billig,fuhrpark,verteil,ziel90,gierig,spam').split(',');
  const QD2 = Number(arg('qd', 63));
  const fakeCredit = {
    onPayout() {}, onCapitalIncrease() {},
    onWorkingCapital(s, d, parts) {   // wie credit.js (ohne Kassenpolster)
      const b = s.fund.bs;
      b.wc ??= { inv: 0, ar: 0, ap: 0, base: 0, delta: 0 };
      if (parts) for (const k of ['inv', 'ar', 'ap', 'base']) if (Number.isFinite(parts[k])) b.wc[k] = Math.round(parts[k]);
      if (!d) return 0;
      const c0 = b.cash;
      b.nd += d; b.wc.delta += d;
      if (d > 0) b.cash -= Math.min(d, Math.max(0, b.cash));
      b.cash = Math.max(b.cash, -b.nd, 0);
      b.debt = Math.max(0, b.nd + b.cash);
      return b.cash - c0;
    },
  };
  function world(w) {
    const F = makeWorld(w);
    Object.assign(F.cfg, { firmScStage: SET.firmScStage ?? 2, firmBudgetEnabled: false, quarterDays: QD2 });
    F.g.credit = fakeCredit;
    F.g.pop = { strikes: [] };
    return F;
  }
  function firm(F, k, sector) {
    const pf = makeFirm(F, k, sector);
    pf.sites = [{ region: SR.LOG_REG[(k * 7 + 3) % SR.LOG_REG.length], main: true }];   // Hauptstandort (eigenes Lager dort ohne Kontraktaufschlag)
    pf._s.fund.bs = { eq: 10 * E0, cash: E0, nd: 2 * E0, debt: 3 * E0, kd: 0.05, cashK: 0, ebitdaQ: [] };
    pf.sc.auto.logistik = 'ruhe';
    return pf;
  }
  const act = (F, pf, o) => { try { L.logistics(F, { id: pf.owner }, { ...o, over: true }); return true; } catch { return false; } };
  const setStock = (F, pf, days) => {
    for (const [i, st] of Object.entries(pf.sc.stock ?? {})) {
      for (const t of SR.STOCK_OPTS2.filter((v) => v <= days).reverse()) {
        if (st.tgt === t) break;
        try { SC.supplier(F, { id: pf.owner }, { op: 'stock', in: i, days: t }); break; } catch { /* nicht möglich: kleiner */ }
      }
    }
  };
  const bigRegion = (pf) => { const w = SR.demandOf(pf.sector); return Object.entries(w).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  function setup(F, pf, pol) {
    const x = pf.sc;
    const home = x.wh?.[0]?.region;
    if (pol === 'schlank' || pol === 'gierig') setStock(F, pf, 0);
    if (pol === 'vorrat') { act(F, pf, { op: 'wh', kind: 'lager', region: home }) || act(F, pf, { op: 'wh', kind: 'kuehl', region: home }); setStock(F, pf, 40); }
    if (pol === 'eigenlag') act(F, pf, { op: 'wh', kind: 'lager', region: home }) || act(F, pf, { op: 'wh', kind: 'kuehl', region: home });
    if (pol === 'fremdlag') { const r = SR.LOG_REG.find((y) => y !== home); act(F, pf, { op: 'wh', kind: 'lager', region: r }) || act(F, pf, { op: 'wh', kind: 'kuehl', region: r }); }
    if (pol === 'verteil') act(F, pf, { op: 'wh', kind: 'verteil', region: bigRegion(pf) });
    if (pol === 'fuhrpark') act(F, pf, { op: 'fleet', on: true });
    if (pol === 'ziel90' || pol === 'gierig') for (const sup of x.sup ?? []) act(F, pf, { op: 'pay', sup: sup.id, days: 90 });
    const pick = (pref) => { for (const leg of Object.keys(SR.LEGS)) for (const m of pref) if (act(F, pf, { op: 'mode', leg, mode: m })) break; };
    if (pol === 'schnell') pick(['luft']);
    if (pol === 'billig' || pol === 'gierig') pick(['schiff', 'schiene']);
    if (pol === 'strasse') pick(['strasse']);
  }
  function daily(F, pf, pol, d) {
    if (pol !== 'spam') return;
    const leg = 'out', m = pf.sc.net?.mode?.[leg];
    act(F, pf, { op: 'mode', leg, mode: m === 'strasse' ? 'schiene' : 'strasse' });
    setStock(F, pf, d >= QD2 - 3 ? 0 : 20);   // vor dem Stichtag wenig Bestand (Kapitalbindung schönen)
  }
  const t0 = Date.now();
  const rows = [];
  for (const pol of POL) {
    const acc = { n: 0, v: 0, sd: 0, perFirm: [], crisis: 0, otif: 0, sat: 0, esg: 0, ccc: 0, cccRef: 0, wcE: 0, posten: {}, setup: 0 };
    for (let w = 0; w < WORLDS; w++) {
      const F = world(w);
      const firms = [];
      for (let k = 0; k < FIRMS; k++) firms.push(firm(F, w * 1000 + k, SECTOR_LIST[(k + w) % SECTOR_LIST.length]));
      // Stufe 2 anlegen (erster Tag), dann Politik
      F.g.day++; F.g.scIndex.day(F.g.day);
      for (const pf of firms) SC.day(F, pf);
      const tr = firms.map((pf) => ({ pf, c0: pf._s.fund.consensus, b0: pf.ctlBook ?? 0, vals: [] }));
      for (const t of tr) { setup(F, t.pf, pol); if (A.includes('--debug') && w === 0) console.log(pol, t.pf.sector, 'Niveau', ((t.pf._s.fund.consensus / t.c0 - 1) * 100).toFixed(3), '% Kasse', (((t.pf.ctlBook ?? 0) - t.b0) / C.qE(t.pf._s) * 100).toFixed(2), '% fr/E', ((t.pf.sc.lplan?.fr ?? 0) / C.qE(t.pf._s) * 100).toFixed(2), 'wh', t.pf.sc.wh.map((h) => `${h.kind}@${h.region}${h.own ? '' : '*'}`).join(','), 'lrun', JSON.stringify(t.pf.sc.lrun)); }
      for (let q = 0; q < QN; q++) {
        // Streik im Transportgewerbe: fest gewürfelt je Welt und Quartal
        if (hrand(SEED, w, q, 'streik') < SR.STRIKE.p) { const st = F.g.day + 1 + Math.floor(hrand(SEED, w, q, 'tag') * (QD2 - 3)); F.g.pop.strikes = [{ sector: 'logistics', start: st, until: st + SR.STRIKE.d - 1, size: 1, silent: false, _from: st }]; }
        for (let d = 0; d < QD2; d++) {
          F.g.day++;
          F.g.scIndex.day(F.g.day);
          const sk = F.g.pop.strikes[0];
          const keep = F.g.pop.strikes;
          if (sk && F.g.day < sk._from) F.g.pop.strikes = [];
          for (const t of tr) { daily(F, t.pf, pol, d); SC.day(F, t.pf); }
          F.g.pop.strikes = keep;
        }
        for (const t of tr) {
          const pf = t.pf, s = pf._s;
          pf.reports++;
          SC.quarter(F, pf, s);
          const E = C.qE(s);
          const cash = (pf.ctlBook ?? 0) - t.b0;
          t.b0 = pf.ctlBook ?? 0;
          const lvl = s.fund.consensus / t.c0 - 1;
          // Krise „Lieferengpass“ wie in Stufe 1: nur was die Lieferkette an ihr ändert ((Faktor − 1) × Kosten; Standard 0)
          let cr = 0;
          if (hrand(SEED, w, pf.id, q, 'krise') < crisisP(pf.sector)) cr = BEST_COST * ((SC.crisisInfo(F, pf)?.factor ?? 1) - 1);
          acc.crisis += cr;
          t.vals.push(lvl + cash / E - cr);
          (t.cash ??= []).push(q > 0 ? cash / E : 0);
          const x = pf.sc;
          acc.otif += x.otif?.q ?? 0;
          acc.sat += SR.otifInput(x.otif?.q, x.otif?.ref, Number(F.cfg.firmScOtifK ?? 0.4));
          acc.esg += (x.lplan?.w?.out ?? 0) > 0 ? SR.esgTransport(x.lplan?.co2Ratio ?? 1, Number(F.cfg.firmScEsgK ?? 6)) : 0;
          const wc = s.fund.bs.wc;
          acc.ccc += wc?.ccc ?? 0; acc.cccRef += wc?.ref?.ccc ?? 0; acc.wcE += (wc?.delta ?? 0) / E;
          for (const p of x.hist.at(-1)?.posten ?? []) acc.posten[p.k] = (acc.posten[p.k] ?? 0) + p.ab / E;
          acc.n++;
        }
      }
      for (const t of tr) {
        // Quartalswirkung: Niveauänderung (kumuliert) wird je Quartal gemittelt, Kasse je Quartal
        const m = t.vals.reduce((a, v) => a + v, 0) / t.vals.length;
        acc.perFirm.push(m); acc.v += m;
        const bs = (acc.bySec ??= {})[t.pf.sector] ??= { n: 0, v: 0, otif: 0 };
        bs.n++; bs.v += m; bs.otif += t.pf.sc.otif?.q ?? 0;
        // Streuung: Kassenwirkung je Quartal (Niveauänderungen sind dauerhaft, die Schwankung steckt in der Kasse)
        const cq = t.cash;
        const mc = cq.reduce((a, v) => a + v, 0) / cq.length;
        acc.sd += Math.sqrt(cq.reduce((a, v) => a + (v - mc) ** 2, 0) / Math.max(1, cq.length - 1)) ** 2;
      }
    }
    const n = acc.perFirm.length, mean = acc.v / n;
    const se = Math.sqrt(acc.perFirm.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, n - 1) / n);
    rows.push({ pol, mean, se, sd: Math.sqrt(acc.sd / n), crisis: acc.crisis / acc.n, otif: acc.otif / acc.n, sat: acc.sat / acc.n, esg: acc.esg / acc.n, ccc: acc.ccc / acc.n, cccRef: acc.cccRef / acc.n, wcE: acc.wcE / acc.n, bySec: Object.fromEntries(Object.entries(acc.bySec ?? {}).map(([k, v]) => [k, { v: v.v / v.n, otif: v.otif / v.n }])), posten: Object.fromEntries(Object.entries(acc.posten).map(([k, v]) => [k, v / acc.n])) });
  }
  const pc = (x, d = 2) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)} %`;
  console.log(`Lieferkette Stufe 2 – ${WORLDS} Welten × ${FIRMS} Firmen × ${QN} Quartale (qd ${QD2}), Seed ${SEED}${Object.keys(SET).length ? `, ${JSON.stringify(SET)}` : ''}`);
  const ref = rows.find((r) => r.pol === 'auto');
  for (const r of rows) {
    console.log(`${r.pol.padEnd(8)} Gewinn ${pc(r.mean, 3)} ± ${(r.se * 100).toFixed(3)}${ref && r !== ref ? ` (ggü. Autopilot ${pc(r.mean - ref.mean, 3)}, netto mit Zufriedenheit ${pc(r.mean - ref.mean + SR.SAT_E * (r.sat - ref.sat), 3)})` : ''} · Streuung ${(r.sd * 100).toFixed(2)} % · Lieferquote ${r.otif.toFixed(2)} % (Zufriedenheit ${r.sat >= 0 ? '+' : '−'}${Math.abs(r.sat).toFixed(2)} P.) · Umwelt ${r.esg >= 0 ? '+' : '−'}${Math.abs(r.esg).toFixed(2)} P. · KBD ${r.ccc.toFixed(1)} T. (Bezug ${r.cccRef.toFixed(1)}) · Kapitalbindung ${pc(r.wcE, 1)} E · Krise ggü. Standard ${pc(-r.crisis, 3)}`);
    if (A.includes('--bysector')) console.log(`         je Branche${ref && r !== ref ? ' ggü. Autopilot' : ''}: ${Object.entries(r.bySec).map(([k, v]) => `${k} ${pc(v.v - (ref && r !== ref ? ref.bySec[k]?.v ?? 0 : 0), 2)} (LQ ${v.otif.toFixed(1)})`).join(' · ')}`);
    console.log(`         Posten je E: ${Object.entries(r.posten).filter(([, v]) => Math.abs(v) > 1e-6).map(([k, v]) => `${k} ${pc(v, 3)}`).join(' · ')}`);
  }
  console.log(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const j = arg('json', null);
  if (j) fs.writeFileSync(j, JSON.stringify(rows, null, 2));
}

// ====================================================================== Stufe 3
async function stage3() {
  await import('../src/firmlog.js');
  const S = await import('../src/firmsales.js');
  const SL = await import('../src/salesrules.js');
  const CL = await import('../src/firmclients.js');
  const POL = arg('policies', 'auto,rabatt,hart,express,annehmen,gierig,premium,guenstig,online,wege,versich,factoring,stichtag').split(',');
  const QD3 = Number(arg('qd', 21));
  const fakeCredit = {
    onPayout() {}, onCapitalIncrease() {},
    onWorkingCapital(s, d, parts) {
      const b = s.fund.bs;
      b.wc ??= { inv: 0, ar: 0, ap: 0, base: 0, delta: 0 };
      if (parts) for (const k of ['inv', 'ar', 'ap', 'base']) if (Number.isFinite(parts[k])) b.wc[k] = Math.round(parts[k]);
      if (!d) return 0;
      b.nd += d; b.wc.delta += d;
      return 0;
    },
  };
  const ROUTE = { rabatt: 'entgegen', hart: 'hart' };
  function choose(pf, d, pol) {
    const ids = d.opts.map((o) => o.id);
    if (d.kind === 'gegenangebot') {
      if (pol === 'rabatt' || pol === 'annehmen') return 'annehmen';
      if (pol === 'hart') return 'ablehnen';
      return d.rec;
    }
    if (ROUTE[pol]) return ids.includes(ROUTE[pol]) ? ROUTE[pol] : d.rec;
    if (pol === 'express') { const x = d.rec.endsWith('_x') ? d.rec : `${d.rec}_x`; return ids.includes(x) ? x : d.rec; }
    if (pol === 'gierig') return [...d.opts].sort((a, b) => b.ev - a.ev)[0].id;
    return d.rec;
  }
  const QUIET = ['auto', 'premium', 'guenstig', 'online', 'wege', 'versich', 'factoring', 'stichtag'];
  const t0 = Date.now();
  const rows = [];
  for (const pol of POL) {
    const acc = { n: 0, perFirm: [], sd: 0, posten: {}, wins: 0, deals: 0, gk: 0, sat: 0, lvl: 0, cash: 0 };
    for (let w = 0; w < WORLDS; w++) {
      const F = makeWorld(w);
      Object.assign(F.cfg, { firmScStage: 3, firmBudgetEnabled: false, quarterDays: QD3, firmScDealMax: 6, firmScTodoMax: 99, firmScWeekMax: 999, firmInsideEvents: false, ...SET });
      F.g.credit = fakeCredit;
      F.g.pop = { strikes: [] };
      F.g.macro = { sectorMood: {} };
      const firms = [];
      for (let k = 0; k < FIRMS; k++) {
        const pf = makeFirm(F, w * 1000 + k, SECTOR_LIST[(k + w) % SECTOR_LIST.length]);
        pf.sites = [{ region: SR.LOG_REG[(k * 7 + 3) % SR.LOG_REG.length], main: true }];
        pf._s.fund.bs = { eq: 10 * E0, cash: E0, nd: 2 * E0, debt: 3 * E0, kd: 0.05, cashK: 0, ebitdaQ: [] };
        pf.brand = { value: 40 + Math.floor(hrand(SEED, w, k, 'marke') * 40) };
        pf.sc.auto.logistik = 'ruhe';
        pf.sc.auto.vertrieb = QUIET.includes(pol) ? 'ruhe' : 'vorschlag';
        const cls = pol === 'premium' ? 'hochwertig' : pol === 'guenstig' ? 'guenstig' : null;
        for (const [i, cur] of [[1, 0.06], [2, 0.03]]) {
          const p = { id: `${pf.id}p${i}`, name: `Produkt ${i}`, cur, peak: cur, r0: 0, day: 0 };
          pf.products.push(p);
          SC.ensureProduct(F, pf, pf._s, p, { cls: cls ?? (i === 1 ? 'mittel' : hrand(SEED, w, k, 'cls') < 0.5 ? 'guenstig' : 'hochwertig') });
        }
        CL.ensure(pf, F);
        firms.push(pf);
      }
      const mood = (sec, day) => Math.max(-1, Math.min(1, Math.sin((day / (QD3 * 6)) * Math.PI * 2 + hrand(SEED, w, sec, 'ph') * 6.28) * 0.6));
      const setMood = () => { for (const sec of SECTOR_LIST) F.g.macro.sectorMood[sec] = mood(sec, F.g.day); };
      setMood();
      F.g.day++; F.g.scIndex.day(F.g.day);
      for (const pf of firms) SC.day(F, pf);
      const tr = firms.map((pf) => ({ pf, vals: [], cash: [], sat0: pf.clients.list.reduce((a, c) => a + c.sat, 0) / Math.max(1, pf.clients.list.length) }));
      const act = (pf, o) => { try { S.sales(F, { id: pf.owner }, o); return true; } catch { return false; } };
      for (const t of tr) {
        if (pol === 'online') act(t.pf, { op: 'chan', mix: { direkt: 1, haendler: 3, online: 3, export: 0 } }) || act(t.pf, { op: 'chan', mix: { direkt: 1, haendler: 3, online: 0, export: 0 } }) || act(t.pf, { op: 'chan', mix: { direkt: 1, haendler: 0, online: 3, export: 0 } });
        if (pol === 'versich') act(t.pf, { op: 'ar', mode: 'versicherung' });
        if (pol === 'factoring') act(t.pf, { op: 'ar', mode: 'factoring' });
      }
      for (let q = 0; q < QN; q++) {
        for (let d = 0; d < QD3; d++) {
          F.g.day++;
          F.g.scIndex.day(F.g.day);
          setMood();
          for (const t of tr) {
            const pf = t.pf;
            if (pol === 'wege') act(pf, { op: 'chan', mix: d % 2 ? { direkt: 3, haendler: 0, online: 0, export: 0 } : { direkt: 1, haendler: 3, online: 3, export: 0 } }) || act(pf, { op: 'chan', mix: d % 2 ? { direkt: 3, haendler: 0, online: 0, export: 0 } : { direkt: 1, haendler: 3, online: 0, export: 0 } });
            if (pol === 'stichtag') act(pf, { op: 'ar', mode: d >= QD3 - 2 ? 'factoring' : 'keine' });
            SC.day(F, pf);
            for (const dec of [...(pf.sc.dec ?? [])].filter((y) => y.area === 'vertrieb')) { try { SC.decide(F, { id: pf.owner }, { id: dec.id, opt: choose(pf, dec, pol) }); } catch (e) { if (A.includes('--debug')) console.log(e.message); } }
          }
        }
        for (const t of tr) {
          const pf = t.pf, s = pf._s;
          // Neukunden-Zug wie firmclients.quarter (fester Zufall)
          const p = CL.newP(pf.clients.list.length, { brand: pf.brand.value });
          const n0 = t.n0 ??= pf.clients.list.length;   // seit dem letzten Bericht (Gegenangebote enden auch erst im Quartal danach)
          S.gkLead(F, pf, s, { p, u: hrand(SEED, w, pf.id, q, 'gk') });
          for (const dec of [...(pf.sc.dec ?? [])].filter((y) => y.area === 'vertrieb')) { try { SC.decide(F, { id: pf.owner }, { id: dec.id, opt: choose(pf, dec, pol) }); } catch { /* */ } }
          pf.reports++;
          SC.quarter(F, pf, s);
          acc.gk += Math.max(0, pf.clients.list.length - n0);
          t.n0 = pf.clients.list.length;
          // nur der Vertrieb: Kasse (Abweichung Vertrieb), dauerhafte Wirkung von Wegen und Absicherung, neue Großkunden
          // (Anteil × firmClientLossK über GK_H Quartale, wie der Wert in der Empfehlung)
          const E = C.qE(s);
          const h = pf.sc.hist.at(-1);
          const cash = (h?.ab?.vertrieb ?? 0) / E;
          const won = pf.clients.list.slice(n0).reduce((a, c) => a + c.share, 0) * Number(F.cfg.firmClientLossK ?? 0.5) * SL.GK_H;
          const lvl = (pf.sc.chan?.lvl ?? 0) + (pf.sc.ar?.lvl ?? 0) + won;
          t.vals.push(lvl + cash);
          t.cash.push(cash);
          acc.lvl += lvl; acc.cash += cash;
          for (const pp of h?.posten ?? []) if (pp.area === 'vertrieb') acc.posten[pp.k] = (acc.posten[pp.k] ?? 0) + pp.ab / E;
          if (h?.funnel) { acc.wins += h.funnel.abschluesse; acc.deals += h.funnel.abschluesse + h.funnel.verloren; }
          acc.n++;
        }
      }
      for (const t of tr) {
        const m = t.vals.reduce((a, v) => a + v, 0) / t.vals.length;
        acc.perFirm.push(m);
        const mc = t.cash.reduce((a, v) => a + v, 0) / t.cash.length;
        acc.sd += t.cash.reduce((a, v) => a + (v - mc) ** 2, 0) / Math.max(1, t.cash.length - 1);
        acc.sat += t.pf.clients.list.reduce((a, c) => a + c.sat, 0) / Math.max(1, t.pf.clients.list.length) - t.sat0;
      }
    }
    const n = acc.perFirm.length, mean = acc.perFirm.reduce((a, v) => a + v, 0) / n;
    const se = Math.sqrt(acc.perFirm.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, n - 1) / n);
    rows.push({ pol, mean, se, sd: Math.sqrt(acc.sd / n), quote: acc.deals ? acc.wins / acc.deals : 0, gk: (acc.gk / n) * (4 / QN), sat: acc.sat / n, lvl: acc.lvl / acc.n, cash: acc.cash / acc.n, posten: Object.fromEntries(Object.entries(acc.posten).map(([k, v]) => [k, v / acc.n])) });
  }
  const pc = (x, d = 2) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)} %`;
  console.log(`Lieferkette Stufe 3 – ${WORLDS} Welten × ${FIRMS} Firmen × ${QN} Quartale (qd ${QD3}), Seed ${SEED}${Object.keys(SET).length ? `, ${JSON.stringify(SET)}` : ''}`);
  const ref = rows.find((r) => r.pol === 'auto');
  for (const r of rows) {
    const vs = ref && r !== ref ? ` (ggü. Autopilot ${pc(r.mean - ref.mean, 3)}, netto mit Zufriedenheit ${pc(r.mean - ref.mean + SR.SAT_E * (r.sat - ref.sat), 3)})` : '';
    console.log(`${r.pol.padEnd(9)} Gewinn ${pc(r.mean, 3)} ± ${(r.se * 100).toFixed(3)}${vs} · dauerhaft ${pc(r.lvl, 3)} · Kasse ${pc(r.cash, 3)} · Streuung ${(r.sd * 100).toFixed(2)} % · Abschlussquote ${(r.quote * 100).toFixed(1)} % · Neukunden ${r.gk.toFixed(2)} je Jahr · Zufriedenheit ${r.sat >= 0 ? '+' : '−'}${Math.abs(r.sat).toFixed(2)} P.`);
    console.log(`          Posten je E: ${Object.entries(r.posten).map(([k, v]) => `${k} ${pc(v, 3)}`).join(' · ')}`);
  }
  console.log(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const j = arg('json', null);
  if (j) fs.writeFileSync(j, JSON.stringify(rows, null, 2));
}

// ====================================================================== Stufe 4
async function stage4() {
  await import('../src/firmlog.js');
  await import('../src/firmsales.js');
  await import('../src/firmroles.js');
  const B = await import('../src/firmb2b.js');
  const CL = await import('../src/firmclients.js');
  const POL = arg('policies', 'auto,fair,rand,abschlag,spediteur,kreis,freunde').split(',');
  const QD4 = Number(arg('qd', 21));
  const fakeCredit = {
    onPayout() {}, onCapitalIncrease() {},
    onWorkingCapital(s, d, parts) {
      const b = s.fund.bs;
      b.wc ??= { inv: 0, ar: 0, ap: 0, base: 0, delta: 0 };
      if (parts) for (const k of ['inv', 'ar', 'ap', 'base']) if (Number.isFinite(parts[k])) b.wc[k] = Math.round(parts[k]);
      if (!d) return 0;
      b.nd += d; b.wc.delta += d;
      return 0;
    },
  };
  const PRICE = { fair: 0, rand: 0.02, abschlag: -0.02, spediteur: 0, kreis: 0, freunde: 0.02 };
  const t0 = Date.now();
  const base = new Map();   // Firma → mittlere Wirkung unter dem Autopiloten
  const baseQ = new Map();   // Firma → mittlere Lieferquote unter dem Autopiloten
  const rows = [];
  for (const pol of POL) {
    const acc = { all: [], sup: [], buy: [], lq: [], tries: 0, blocked: 0, why: {}, contracts: 0, cq: 0, flow: 0 };
    for (let w = 0; w < WORLDS; w++) {
      const F = makeWorld(w);
      Object.assign(F.cfg, { firmScStage: 4, firmBudgetEnabled: false, quarterDays: QD4, firmScTodoMax: 99, firmScWeekMax: 999, firmInsideEvents: false, firmScB2bMinTier: 0, ...SET });
      F.g.credit = fakeCredit;
      F.g.pop = { strikes: [] };
      F.g.macro = { sectorMood: {} };
      F.get = (id) => F.list.find((y) => y.id === id) ?? null;
      const firms = [];
      for (let k = 0; k < FIRMS; k++) {
        const pf = makeFirm(F, w * 1000 + k, SECTOR_LIST[(k + w) % SECTOR_LIST.length]);
        pf.symbol = pf._s.symbol;
        pf.sites = [{ region: SR.LOG_REG[(k * 7 + 3) % SR.LOG_REG.length], main: true }];
        pf._s.fund.bs = { eq: 10 * E0, cash: E0, nd: 2 * E0, debt: 3 * E0, kd: 0.05, cashK: 0, ebitdaQ: [] };
        pf.brand = { value: 40 + Math.floor(hrand(SEED, w, k, 'marke') * 40) };
        pf.sc.auto.logistik = 'ruhe';
        pf.sc.auto.vertrieb = 'ruhe';
        for (const [i, cur] of [[1, 0.06], [2, 0.03]]) {
          const p = { id: `${pf.id}p${i}`, name: `Produkt ${i}`, cur, peak: cur, r0: 0, day: 0 };
          pf.products.push(p);
          SC.ensureProduct(F, pf, pf._s, p, { cls: i === 1 ? 'mittel' : hrand(SEED, w, k, 'cls') < 0.5 ? 'guenstig' : 'hochwertig' });
        }
        CL.ensure(pf, F);
        firms.push(pf);
      }
      // Freunde: alle Gründer folgen einander (Nähe → nur Indexpreis)
      if (pol === 'freunde') for (const pf of firms) F.g.players.set(pf.owner, { id: pf.owner, follows: firms.map((q) => q.owner).filter((o) => o !== pf.owner) });
      const mood = (sec, day) => Math.max(-1, Math.min(1, Math.sin((day / (QD4 * 6)) * Math.PI * 2 + hrand(SEED, w, sec, 'ph') * 6.28) * 0.6));
      const setMood = () => { for (const sec of SECTOR_LIST) F.g.macro.sectorMood[sec] = mood(sec, F.g.day); };
      setMood();
      F.g.day++; F.g.scIndex.day(F.g.day);
      for (const pf of firms) SC.day(F, pf);
      const tryC = (sup, buy, o) => {
        acc.tries++;
        try { B.startDirect(F, sup, buy, { quarters: 4, share: 0.3, ...o }); return true; } catch (e) { acc.blocked++; const k = e.message.split(':')[0].slice(0, 40); acc.why[k] = (acc.why[k] ?? 0) + 1; return false; }
      };
      const sign = () => {
        if (pol === 'auto') return;
        for (const buy of firms) {
          const need = Object.entries(buy.sc.plan?.need ?? {}).filter(([i, v]) => v > 0 && !SR.INDICES[i]?.via).sort((a, b) => b[1] - a[1]).map(([i]) => i);
          const wants = pol === 'spediteur' ? (buy.sc.lplan?.fr > 0 ? ['fracht'] : []) : need;
          for (const i of wants) {
            for (const sup of firms) {
              if (sup === buy || sup.sector === buy.sector || !(B.SELL[sup.sector] ?? []).includes(i)) continue;
              if (pol === 'kreis') {
                // erst regulär, dann Gegenrichtung und Ring (müssen scheitern)
                if (tryC(sup, buy, { in: i, price: 0 })) {
                  if ((B.SELL[buy.sector] ?? []).includes(i) && (sup.sc.plan?.need?.[i] ?? 0) > 0) tryC(buy, sup, { in: i, price: 0 });
                  for (const c of firms) if (c !== sup && c !== buy && (B.SELL[c.sector] ?? []).includes(i) && B.contracts(F).some((y) => y.sup === buy.id && y.buy === c.id && y.in === i)) tryC(c, sup, { in: i, price: 0 });
                }
                continue;
              }
              if (pol === 'freunde') { if (!tryC(sup, buy, { in: i, price: 0.02 })) tryC(sup, buy, { in: i, price: 0 }); continue; }
              tryC(sup, buy, { in: i, price: PRICE[pol] ?? 0 });
            }
          }
        }
      };
      const tr = firms.map((pf) => ({ pf, vals: [], otif: [], role: { sup: 0, buy: 0 } }));
      for (let q = 0; q < QN; q++) {
        sign();
        for (const c of B.contracts(F)) { const a = tr.find((t) => t.pf.id === c.sup), b = tr.find((t) => t.pf.id === c.buy); a.role.sup++; b.role.buy++; }
        acc.contracts += B.contracts(F).length; acc.cq++;
        const c0 = new Map(firms.map((pf) => [pf.id, pf._s.fund.consensus]));
        for (let d = 0; d < QD4; d++) {
          F.g.day++;
          F.g.scIndex.day(F.g.day);
          setMood();
          for (const pf of firms) SC.day(F, pf);
        }
        for (const t of tr) {
          const pf = t.pf, s = pf._s;
          pf.reports++;
          const E = C.qE(s);
          SC.quarter(F, pf, s);
          const h = pf.sc.hist.at(-1);
          const cash = Object.values(h?.ab ?? {}).reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0) / E;
          const lvl = s.fund.consensus / c0.get(pf.id) - 1;
          t.vals.push(lvl + cash);
          if (Number.isFinite(pf.sc.otif?.q)) t.otif.push(pf.sc.otif.q);
          for (const pp of h?.posten ?? []) if (pp.k === 'b2b') acc.flow += Math.abs(pp.fee ?? 0) / E;
        }
      }
      for (const t of tr) {
        const m = t.vals.reduce((a, v) => a + v, 0) / t.vals.length;
        const mq = t.otif.length ? t.otif.reduce((a, v) => a + v, 0) / t.otif.length : null;
        if (pol === 'auto') { base.set(t.pf.id, m); baseQ.set(t.pf.id, mq); continue; }
        if (t.role.buy > 0 && mq != null && baseQ.get(t.pf.id) != null) acc.lq.push(mq - baseQ.get(t.pf.id));
        const d = m - (base.get(t.pf.id) ?? 0);
        if (A.includes('--debug') && Math.abs(d) > 5e-4) console.log(pol, t.pf.id, t.pf.sector, (d * 100).toFixed(3), JSON.stringify(t.role), JSON.stringify(t.pf.sc.hist.at(-1)?.ab));
        acc.all.push(d);
        if (t.role.sup > t.role.buy) acc.sup.push(d);
        else if (t.role.buy > 0) acc.buy.push(d);
      }
    }
    const mean = (v) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0);
    const se = (v) => { const m = mean(v); return v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1) / v.length) : 0; };
    const max = (v) => (v.length ? Math.max(...v) : 0);
    rows.push({ pol, all: mean(acc.all), seAll: se(acc.all), sup: mean(acc.sup), nSup: acc.sup.length, buy: mean(acc.buy), nBuy: acc.buy.length, best: max(acc.all), lq: mean(acc.lq), sum: acc.all.reduce((a, x) => a + x, 0) / Math.max(1, WORLDS), contracts: acc.cq ? acc.contracts / acc.cq / WORLDS : 0, tries: acc.tries, blocked: acc.blocked, why: acc.why, flow: acc.flow / Math.max(1, WORLDS * FIRMS * QN) });
  }
  const pc = (x, d = 3) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)} %`;
  console.log(`Lieferkette Stufe 4 – ${WORLDS} Welten × ${FIRMS} Firmen × ${QN} Quartale (qd ${QD4}), Seed ${SEED}${Object.keys(SET).length ? `, ${JSON.stringify(SET)}` : ''} – Wirkung je Quartal gegen dieselbe Firma unter dem Autopiloten`);
  for (const r of rows) {
    if (r.pol === 'auto') { console.log('auto      Bezug (kein Handel)'); continue; }
    console.log(`${r.pol.padEnd(9)} alle ${pc(r.all)} ± ${(r.seAll * 100).toFixed(3)} · Lieferanten ${pc(r.sup)} (${r.nSup}) · Abnehmer ${pc(r.buy)} (${r.nBuy}) · beste Firma ${pc(r.best)} · Summe aller Firmen je Welt ${pc(r.sum)} E · Lieferquote Abnehmer ${r.lq >= 0 ? '+' : '−'}${Math.abs(r.lq).toFixed(2)} P. · Verträge ${r.contracts.toFixed(1)} je Welt · Aufschlag ${pc(r.flow)} E je Firma · Versuche ${r.tries}, gesperrt ${r.blocked}`);
    const why = Object.entries(r.why).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(' · ');
    if (why) console.log(`          gesperrt: ${why}`);
  }
  console.log(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const j = arg('json', null);
  if (j) fs.writeFileSync(j, JSON.stringify(rows, null, 2));
}
