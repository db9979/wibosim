// Spielerfirmen, Tiefe: Produktportfolio mit Lebenszyklus, Marktanteil in der Branche, Schlüsselpersonen (mit Abwerbung)
// und Meilensteine. Regeln und Zahlen in firmrules.js (Abschnitt 9), Zustand an der Firma (pf), Firmenkauf in firmbuy.js.
//
// Wie firmops.js nehmen alle Funktionen die Firms-Instanz F als erstes Argument. Kosten und Wirkungen laufen über die
// Firmenkasse (C.book) und das Gewinnniveau (C.level), bei notierten Firmen mit Neubewertung (C.mut) – nie direkt auf den
// Kurs. Die Wirkung eines Produkts folgt seiner Kurve (Anlauf → Wachstum → Reife → Rückgang) und wird mit jedem
// Quartalsbericht nachgeführt; Gehälter der Schlüsselpersonen sind ein laufender Abschlag aufs Gewinnniveau.
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as P from './firmplay.js';   // Budget-Rahmen je Quartal
import * as A from './firmai.js';   // KI-Texte: Lebensläufe, Produktname, Börsenzeitung
import { baseMargin } from './margins.js';
import { clamp, r2, uid } from './util.js';
import * as EXT from './firmplus.js';   // [Paket Strategie] Bewerberqualität nach Verantwortungs-Rating
import { adjustCands as legacyCands } from './firmlegacy.js';   // [Vermächtnis] Bewerber nach Firmentradition
import * as NET from './firmnet.js';   // Mentor: etwas besserer Bewerberpool für den Mentee
import * as SC from './firmsc.js';
import * as Z from './firmzahl.js';   // Personal laut Hauptbuch (eine Kopfzahl)
import * as SR from './scrules.js';   // Lieferkette Stufe 0: Stückliste, Preisklasse, Absatz, Lagerart, Qualität, Nachfolger

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r6 = (x) => Math.round(x * 1e6) / 1e6;
/** Betrag: ab 1 Mio. € in Mio., darunter auf volle Euro (sonst stünde ein Gehalt als „0,0 Mio. €“ da) */
const mio = (x) => (Math.abs(x) >= 1e6 ? `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €` : `${Math.round(x).toLocaleString('de-DE')} €`);
const pctS = (x, d = 1) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
/** fester Zufall aus einem Text (Bewerberliste bleibt im Quartal gleich) */
function seeded(str) {
  let a = 0;
  for (const ch of String(str)) a = (Math.imul(a, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ====================================================================== Grundlagen
/** Schlüsselpersonen an? (Produkte, Marktanteil und Meilensteine laufen immer mit Schritt C) */
export function keysOn(F) { return C.on(F) && F.cfg.firmKeyPeople !== false; }

/** Zustand an der Firma anlegen; Firmen aus älteren Versionen übernehmen ihre eingeführten Produkte */
export function ensure(pf, F = null) {
  if (!Array.isArray(pf.products)) pf.products = migrate(pf, F);
  // Lieferkette Stufe 0: Stückrechnung an jedem Produkt (bucht nichts, ändert kein Gewinnniveau – docs/LIEFERKETTE.md 3.8)
  if (F?.sc && pf.products.some((x) => !x.u)) {
    let s = null;
    try { s = F.stockOf?.(pf) ?? null; } catch { s = null; }
    if (s?.fund) for (const x of pf.products) SC.ensureProduct(F, pf, s, x);
  }
  pf.prodOld ??= [];
  pf.shareHist ??= [];
  pf.keys ??= [];
  // Gehälter: erst ab jetzt erfasst, wenn die Person schon vorher da war (nichts nachrechnen)
  for (const k of pf.keys) { k.paidSal ??= 0; k.paidSince ??= F?.g?.day ?? k.day; }
  if (pf.keys.some((k) => !Number.isFinite(k.salEur))) migrateSal(pf, F);
  pf.keyLog ??= [];
  pf.miles ??= {};
  return pf;
}
/**
 * Paket 5: Gehälter in Euro. Ältere Spielstände führten das Gehalt als Anteil am Gewinnniveau (k.sal). Die Person erhält
 * das Jahresgehalt ihres Bandes (Umsatzklasse, Stärke, Schwerpunkt); das verbuchte Gewinnniveau (k.applied) bleibt
 * unverändert – kein Sprung im Kurs oder in der Kasse. Die höhere Gehaltszeile ist in der bisherigen Wirkung enthalten
 * (Wirkung brutto = netto + Gehalt), k.sal wird auf den Euro-Betrag umgestellt.
 */
function migrateSal(pf, F) {
  let s = null;
  try { s = F?.stockOf?.(pf) ?? null; } catch { s = null; }
  const rev = s?.fund ? C.revenueOf(s).year : 0;
  const E = s?.fund ? C.qE(s) : 0;
  for (const k of pf.keys) {
    if (Number.isFinite(k.salEur)) continue;
    k.salEur = R.keyCandSal(k, rev) * (1 + (k.raises ?? 0) * R.KEY_POACH.raise);
    k.salEur = Math.round(k.salEur);
    if (E > 0) k.sal = r6(R.eurToLevel(k.salEur, E));
    k.migr = 5;
  }
}
/** frühere Markteinführungen: Wirkung steckt schon im Gewinnniveau (einmaliger Sprung), sie folgt ab jetzt der Kurve */
function migrate(pf, F) {
  const qd = Math.max(1, F?.cfg?.quarterDays ?? 21);
  const day = F?.g?.day ?? 0;
  return (pf.projDone ?? []).filter((x) => x.how === 'erfolgreich eingeführt').slice(0, R.PROD_MAX).map((x) => {
    const kind = x.kind ?? R.kindOf(pf.sector);
    const ageQ = Math.max(0, Math.round((day - (x.day ?? day)) / qd));
    return { id: uid(3), name: x.name, kind, size: 'mittel', peak: R.PROD_PEAK[kind] ?? 0.05, r0: (pf.reports ?? 0) - ageQ, day: x.day ?? day, care: 0, cur: R.PROJ_GAIN[kind] ?? 0.03, phase: R.prodCurve(ageQ).phase, migrated: true };
  });
}
function founder(F, p, what = 'Diese Steuerung') {
  const pf = F.founderFirm(p);
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error(pf.status === 'ipo' ? 'Während der Zeichnungsfrist ruht der Betrieb der Vorstandsentscheidungen' : 'Die Firma ist beendet');
  if (!C.on(F)) throw new Error(`${what} ist derzeit abgeschaltet`);
  C.ensure(pf); ensure(pf, F);
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  return { pf, s };
}
function decide(F, pf, text) { F.logDecision(pf, { kind: 'depth', text }); }
function news(F, pf, title, sentiment = 0, chron = null) {
  const g = F.g;
  const listed = pf.status === 'listed';
  g.addNews({ id: `firmd-${pf.id}-${uid(3)}`, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [pf.sector], ...(listed ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now() }, false);
  if (listed && chron) g.chronicle?.add?.(pf.symbol, { kind: chron.kind ?? 'board', title: chron.title });
}

// ====================================================================== 5. Produkte
/** relative Wirkung eines Produkts auf den Zielanteil w der Höchstwirkung nachführen */
function step(F, pf, s, x, w, { end = false } = {}) {
  // Lieferkette Stufe 0: t = Absatz × Stückbeitrag ÷ E0 = peak · w (plus auslaufende Kundenübernahme eines Nachfolgers)
  const t = SC.productT(x, w, (pf.reports ?? 0) - (x.r0 ?? pf.reports ?? 0));
  if (x.plan) return stepPlan(F, pf, s, x, t, end);
  const k = (1 + t) / (1 + (x.cur ?? 0)) - 1;
  if (Math.abs(k) > 1e-7 && s?.fund) C.mut(F, pf, s, () => C.level(s, k), 'produkte');
  x.cur = r6(t);
  SC.afterStep(x);
}
/**
 * Startprodukt (x.plan = {w0, r0}): Der ungepflegte Lebenszyklus ist im Gewinnniveau eingeplant. off = Plan-Änderung seit
 * der Gründung (peak · (w_Plan − w0)); wirksam ist 1 + cur − off. Ohne Entscheidung folgt cur genau dem Plan, das
 * Gewinnniveau bleibt (das Stammgeschäft fängt den Rückgang auf); Relaunch und Preisklasse wirken gegenüber dem Plan.
 * end: Das Produkt wird ausgemustert (Nachfolger, Höchstzahl) – der Plan springt auf sein Ende, kein Verlust, keine
 * Kundenübernahme für den Nachfolger.
 */
function stepPlan(F, pf, s, x, t, end) {
  const tr = r6(t);
  const off = planOff(pf, x, end);
  const k = (1 + tr - off) / (1 + (x.cur ?? 0) - (x.off ?? 0)) - 1;
  if (Math.abs(k) > 1e-7 && s?.fund) C.mut(F, pf, s, () => C.level(s, k), 'produkte');
  x.cur = tr;
  x.off = off;
  SC.afterStep(x);
}
/** Plan-Änderung eines Startprodukts seit der Gründung (Anteil am Gewinnniveau); 0 für alle anderen Produkte */
export function planOff(pf, x, end = false) {
  if (!x?.plan) return 0;
  const w = end ? R.PROD_RESIDUAL : R.prodCurve((pf.reports ?? 0) - (x.plan.r0 ?? x.r0 ?? 0)).w;
  return r6(x.peak * w) - r6(x.peak * x.plan.w0);
}
/**
 * Startprodukte bei der Gründung (firm.js found): 2–3 Produkte aus dem Stammgeschäft in verschiedenen Phasen, je eine
 * Preisklasse, Qualität wie bei einer üblichen Projektführung. Ihre Wirkung steckt schon im Gewinnniveau (bucht nichts,
 * ändert weder Gewinnniveau noch Konsens). Fester Zufall aus der Firmen-ID. Liefert die angelegten Produkte.
 */
export function starters(F, pf, s, { capital = 0, fill = false } = {}) {
  if (!C.on(F)) return [];
  // fill: bestehende Firma (vor 0.227) auf 2–3 Produkte auffüllen; ihre eigenen Produkte bleiben unverändert
  if (!fill && pf.products?.length) return [];
  const max = clamp(Math.floor(Number(F.cfg.firmStartProducts ?? 3)), 0, 3);
  if (max < 2) { ensure(pf, F); return []; }
  const rnd = seeded(`${pf.id}:start`);
  const kind = R.kindOf(pf.sector);
  const big = kind !== 'pharma' && capital >= R.START_PROD.cap3 * (F.cfg.firmMinCapital ?? 25_000);
  // Auffüllen: eigene Produkte (aus Projekten) zählen nicht als Startprodukte – die Firma bekommt dieselbe Zahl wie
  // eine Neugründung (2 bzw. 3), nur durch die Höchstzahl aktiver Produkte begrenzt (bis 0.232: eigene Produkte zählten
  // mit, eine Altfirma mit Mindestkapital und einem Projektprodukt bekam nur ein Startprodukt)
  const list = fill ? ensure(pf, F).products ?? [] : [];
  const haveStart = list.filter((x) => x.plan).length;
  const n = Math.max(0, Math.min(Math.min(max, big ? 3 : 2) - haveStart, R.PROD_MAX - list.length));
  if (!n) return [];
  const phases = ['reife', 'wachstum', 'anlauf'].slice(0, n);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  // Preisklassen: die zur Preispolitik passende zuerst, die übrigen gemischt – je Produkt eine andere
  const def = SR.defaultCls(pf.levers?.price);
  const cls = [def, ...shuffled(Object.keys(SR.CLASSES).filter((c) => c !== def), rnd)];
  const qd = Math.max(1, F.cfg.quarterDays ?? 21);
  const size = R.START_PROD.size;
  const peak = r4((R.PROD_PEAK[kind] ?? 0.05) * (R.PROJ_SIZE[size]?.gain ?? 1));
  if (!fill) pf.products = [];
  const out = [];
  phases.forEach((ph, i) => {
    const age = pick(R.START_PROD.ages[ph]);
    const w0 = R.prodCurve(age).w;
    let name = R.projectName(pf.sector, rnd);
    for (let j = 0; j < 12 && A.nameTaken(pf, name); j++) name = R.projectName(pf.sector, rnd);
    if (A.nameTaken(pf, name)) name = `${name} ${['II', 'III', 'IV'][i]}`;
    if (A.nameTaken(pf, name)) name = `${name} ${uid(1).toUpperCase()}`;
    // Qualität: zwei Befunde und Rauschen wie bei einem Standardprojekt (im Mittel ohne Wirkung auf die Zufriedenheit),
    // auf 40 bis 80 begrenzt – Startprodukte liegen um die Mitte, kein Ausreißer nach unten oder oben
    const sigs = [R.drawSignal(rnd), R.drawSignal(rnd)];
    const z = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    // Einführung vor der Gründung (Tag): ein Quartal mehr zurück, damit kein Startprodukt als frische Markteinführung zählt
    const p = { id: uid(3), name, code: name, kind, size, peak, r0: (pf.reports ?? 0) - age, day: (F.g?.day ?? 0) - (age + 1) * qd - 1, care: 0, careR: null,
      cur: r6(peak * w0), off: 0, phase: R.prodCurve(age).phase, jv: false, desc: null, cls: cls[i % cls.length], q: clamp(SR.qualityOf({ sigs, z }), 40, 80), plan: { w0, r0: (pf.reports ?? 0) - age } };
    pf.products.push(p);
    out.push(p);
  });
  ensure(pf, F);
  for (const p of out) {
    try { A.product(F, pf, p); } catch (e) { console.warn('[firma/ki]', e.message); }
    if (F.sc && s?.fund) SC.ensureProduct(F, pf, s, p, { cls: p.cls });
  }
  return out;
}
/**
 * Bestehende Firmen (gegründet vor den Startprodukten): einmalig 2–3 Startprodukte dazu, wie bei einer Neugründung
 * (eigene Produkte bleiben und zählen nicht mit; höchstens bis zur Höchstzahl aktiver Produkte).
 * Neutral wie dort: die Startprodukte folgen ihrer Plankurve, das Gewinnniveau ändert sich dadurch nicht.
 */
export function fillStarters(F, pf, s) {
  if (pf.startFill || !C.on(F) || !['startup', 'listed'].includes(pf.status)) return [];
  pf.startFill = 1;
  const capital = Object.values(pf.holders ?? {}).reduce((a, h) => a + (Number(h?.paid) || 0), 0);
  const out = starters(F, pf, s, { capital, fill: true });
  if (out.length) F.tell?.(pf, `${out.length === 1 ? 'Ein Startprodukt' : `${out.length} Startprodukte`} für ${pf.name}`, `Wie neue Firmen hat ${pf.name} jetzt ${out.map((x) => x.name).join(' und ')} am Markt. Sie bilden das Stammgeschäft ab, das im Gewinnniveau schon steckt: ohne eigenes Zutun bleibt es gleich; Relaunch, Preisklasse und Nachfolger sind sofort möglich (Reiter „Produkte & Projekte“).`);
  return out;
}
/**
 * Markteinführung (aus firmops.launch): aus dem Projekt wird ein Produkt. rel = Höchstwirkung relativ zum Gewinnniveau
 * dieser Firma (Umfang, Wettbewerb und Joint-Venture-Anteil schon eingerechnet). Der Anlauf wirkt sofort.
 */
export function launch(F, pf, s, x, rel, { succOf = null } = {}) {
  ensure(pf, F);
  const p = { id: uid(3), name: x.name, code: x.name, kind: x.kind, size: x.size, peak: r4(clamp(rel, 0, 0.4)), r0: pf.reports, day: F.g.day, care: 0, careR: null, cur: 0, phase: 'anlauf', jv: !!x.jv, desc: null };
  pf.products.push(p);
  // Name und Kurzbeschreibung: Vorlage sofort, das Sprachmodell schlägt einen Marktnamen vor (Gründer kann umbenennen)
  try { A.product(F, pf, p); } catch (e) { console.warn('[firma/ki]', e.message); }
  F.txLaunch?.(pf, p, x);   // Paket 4: Pressetext zur Markteinführung (firmtexte.js, ohne Spielwirkung)
  // Lieferkette Stufe 0: Preisklasse (Wahl bei der Markteinführung), Stückliste, Lagerart, Qualität aus der Projektführung
  if (F.sc) SC.ensureProduct(F, pf, s, p, { launch: true, cls: x.cls, project: x });
  // Nachfolger: der Vorgänger fällt sofort auf seinen Rest und wird mit „abgelöst durch …“ ausgemustert
  const pred = succOf && F.sc ? pf.products.find((y) => y.id === succOf && y !== p) : null;
  if (pred && SC.linkSucc(F, pf, s, p, pred)) {
    // Startprodukt als Vorgänger: sein Rückgang ist eingeplant (kein Verlust), also auch keine Kundenübernahme
    if (pred.plan) delete p.carry;
    step(F, pf, s, pred, R.PROD_RESIDUAL, { end: true });
    retire(F, pf, pred, `abgelöst durch ${p.name}`);
  }
  step(F, pf, s, p, R.prodCurve(0).w);
  // Höchstzahl: das älteste Produkt läuft aus und fällt wie jedes auslaufende Produkt auf seine Restwirkung
  // (vorher blieb seine volle Wirkung für immer stehen: häufige Neueinführungen stapelten so Gewinnniveau)
  while (pf.products.length > R.PROD_MAX) {
    const old = pf.products.reduce((a, y) => (y.r0 < a.r0 ? y : a), pf.products[0]);
    if (old.plan || old.cur > R.PROD_RESIDUAL * old.peak) step(F, pf, s, old, R.PROD_RESIDUAL, { end: true });
    retire(F, pf, old, 'vom Markt genommen (Platz für neue Produkte)');
  }
  return p;
}
function retire(F, pf, x, how) {
  pf.products = pf.products.filter((y) => y !== x);
  pf.prodOld = [{ ...(x.id ? { id: x.id } : {}), name: x.name, day: F.g.day, launched: x.day, how, cur: x.cur, ...(x.cls ? { cls: x.cls } : {}) }, ...pf.prodOld].slice(0, 8);
}
/** Relaunch/Pflege: kostet, verlängert die Reife (im Rückgang: zurück in die Reife), höchstens PROD_CARE.max je Produkt */
export function product(F, p, o = {}) {
  const { pf, s } = founder(F, p, 'Die Produktpflege');
  const op = String(o.op ?? '');
  const x = pf.products.find((y) => y.id === String(o.id ?? ''));
  if (!x) throw new Error('Unbekanntes Produkt');
  if (op === 'rename') {
    // Umbenennen: Prüfung wie Firmentexte (keine Links, Marken, Orte, Beleidigungen), ohne Zahlen
    const name = A.checkProdName(F, o.name);
    const own = [x.name, x.code].map((v) => String(v ?? '').toLowerCase());
    if (!own.includes(name.toLowerCase()) && A.nameTaken(pf, name, x)) throw new Error('So heißt schon ein anderes Produkt oder Projekt der Firma');
    const old = x.name;
    x.name = name;
    x.named = true;
    decide(F, pf, `Produkt umbenannt: ${old} → ${name}`);
    F.touch();
    return F.view(p);
  }
  if (op !== 'care') throw new Error('Unbekannte Aktion');
  const age = pf.reports - x.r0;
  const c = R.prodCurve(age, x.care);
  if (c.phase !== 'reife' && c.phase !== 'rueckgang') throw new Error('Ein Relaunch lohnt sich erst in der Reife oder im Rückgang');
  if (x.care >= R.PROD_CARE.max) throw new Error(`Höchstens ${R.PROD_CARE.max} Relaunches je Produkt`);
  if (x.careR === pf.reports) throw new Error('In diesem Quartal wurde das Produkt schon gepflegt');
  // Lieferkette: Preisklasse nur mit einem Relaunch wechseln (Menge und Marge neu, Beitrag gleich)
  const cls = o.cls != null && o.cls !== '' ? String(o.cls) : null;
  if (cls && !SR.isCls(cls)) throw new Error('Unbekannte Preisklasse');
  const cost = careCost(pf, s, x);
  const over = P.gate(F, pf, s, cost, o);
  C.mut(F, pf, s, () => C.book(F, pf, s, -cost), 'produkte');
  P.spend(F, pf, s, cost, 'produkte');
  P.charge(F, pf, s, over, `Relaunch ${x.name}`);
  x.care++;
  x.careR = pf.reports;
  pf.cares = (pf.cares ?? 0) + 1;
  // im Rückgang: zurück an den Anfang der verlängerten Reife (Wirkung mit dem nächsten Quartalsbericht)
  const end = R.PROD_MATURE + R.PROD_CARE.ext * x.care;
  if (c.phase === 'rueckgang') x.r0 = pf.reports - (end - R.PROD_CARE.ext);
  x.spent = r2((x.spent ?? 0) + cost);
  const clsTxt = cls && SC.setClass(F, pf, s, x, cls) ? `, neue Preisklasse ${SR.CLASSES[cls].label}` : '';
  decide(F, pf, `Relaunch von ${x.name} (${mio(cost)}) – die Reife verlängert sich um ${R.PROD_CARE.ext} Quartale${clsTxt}`);
  if (pf.status === 'listed') news(F, pf, `${pf.name} bringt eine überarbeitete Fassung von ${x.name} auf den Markt`, 0.05, { title: `Relaunch ${x.name}` });
  F.touch();
  return F.view(p);
}
function careCost(pf, s, x) { return R.PROD_CARE.cost * (R.PROJ_SIZE[x.size]?.k ?? 1) * C.qE(s); }
/** Quartal: Kurve nachführen, ausgelaufene Produkte in die Liste der früheren Produkte (exportiert für Tests der Lieferkette) */
export function quarterProducts(F, pf, s) {
  for (const x of [...pf.products]) {
    const age = pf.reports - x.r0;
    const c = R.prodCurve(age, x.care);
    const was = x.phase;
    step(F, pf, s, x, c.w);
    x.phase = c.phase;
    if (c.phase !== was) {
      if (c.phase === 'rueckgang') F.tell(pf, `${x.name}: Die Nachfrage lässt nach`, x.plan
        ? `Das Startprodukt ist im Rückgang. Das war von der Gründung an eingeplant – das Stammgeschäft fängt es auf. Ein Relaunch (${R.PROD_CARE.max - x.care} möglich) bringt es zurück in die Reife und damit Gewinn über dem Plan; ein Nachfolgeprojekt löst es ab.`
        : `Das Produkt ist im Rückgang. Ein Relaunch (${R.PROD_CARE.max - x.care} möglich) bringt es zurück in die Reife; sonst sinkt seine Wirkung Quartal für Quartal.`);
      else if (c.phase === 'reife') F.tell(pf, `${x.name} hat die Reife erreicht`, 'Das Produkt bringt jetzt seine volle Wirkung.');
    }
    if (R.prodOver(age, x.care)) retire(F, pf, x, 'ausgelaufen');
  }
}

// ====================================================================== 6. Marktanteil
/** Umsatz je Jahr (€) wie in den Quartalszahlen: erwarteter Gewinn ÷ Marge der Firma */
function revenue(s) {
  const f = s?.fund;
  if (!f) return 0;
  let m = 0.08;
  try { m = baseMargin(s); } catch { /* Standard */ }
  return (Math.max(0, f.consensus) * s.shares * 4) / Math.max(0.01, m);
}
/** alle Anbieter einer Branche: Computerfirmen an der Börse, notierte Spielerfirmen, Startups (Schattenaktien) */
export function shareRows(F, sector) {
  const g = F.g;
  const rows = [];
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock' || s.delisted || s.sector !== sector || !s.fund) continue;
    const pf = s.firm ? F.get(s.firm) : null;
    rows.push({ s, pf: pf && pf.status !== 'closed' ? pf : null });
  }
  for (const pf of F.active()) if (pf.sector === sector && pf.status !== 'listed') { const s = F.stockOf(pf); if (s?.fund) rows.push({ s, pf }); }
  let tot = 0;
  for (const r of rows) {
    const pf = r.pf;
    const w = pf ? R.salesWeight({ price: pf.levers?.price, brand: pf.brand?.value ?? 50, sales: R.keySales(pf), war: pf.lastWar != null && pf.reports - pf.lastWar <= 1 }) : 1;
    r.rev = revenue(r.s) * w;
    tot += r.rev;
  }
  const out = rows.map((r) => ({ name: r.pf?.name ?? r.s.name, symbol: r.s.symbol, id: r.pf?.id ?? null, player: !!r.pf, brand: r.pf?.brand?.value ?? null, rev: Math.round(r.rev), share: tot > 0 ? r6(r.rev / tot) : 0 }));
  out.sort((a, b) => b.share - a.share);
  out.forEach((r, i) => { r.rank = i + 1; });
  return { rows: out, total: Math.round(tot) };
}
/** Anteil einer Firma jetzt */
export function shareNow(F, pf) {
  const { rows, total } = shareRows(F, pf.sector);
  const me = rows.find((r) => r.id === pf.id);
  return { share: me?.share ?? 0, rank: me?.rank ?? null, n: rows.length, rev: me?.rev ?? 0, total, rows };
}
/** Wettbewerb (Reiter „Partner“, firmmarket.competition): Spielerfirmen der Branche einzeln, übrige Anbieter zusammen */
export function competition(F, pf) {
  const { rows } = shareRows(F, pf.sector);
  const mine = rows.filter((r) => r.player);
  return { rows: mine.map((r) => ({ name: r.name, me: r.id === pf.id, share: r4(r.share), brand: r.brand ?? 50 })), others: r4(rows.filter((r) => !r.player).reduce((a, r) => a + r.share, 0)) };
}
function quarterShare(F, pf) {
  const x = shareNow(F, pf);
  pf.shareHist = [...pf.shareHist, { r: pf.reports, day: F.g.day, share: x.share, rank: x.rank, n: x.n }].slice(-R.SHARE_HIST);
}

// ====================================================================== 7. Schlüsselpersonen
/** Firmenmonat (firmrules.monthKey): Bewerberliste und Abwerben gelten je Monat, ohne Spiel je Quartal */
const monthOf = (F, pf) => (F?.g ? R.monthKey(pf, F.g.day, F.cfg.quarterDays ?? 21) : String(pf.reports ?? 0));
/** Stand der Bewerberliste: 2 = mehrere Bewerber je Rolle mit Schwerpunkt, Gehaltsforderung und Wechselbereitschaft */
const CANDS_V = 2;
/** Stärken der ersten drei Bewerber einer Rolle: meist 1, 2 und 3, manchmal zwei gleich starke (gemischt) */
const STR_SETS = [[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 2], [2, 2, 3], [1, 1, 3]];
function shuffled(a, rnd) {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}
/**
 * Bewerberliste eines Firmenmonats: je Rolle n Personen, fest je Firma und Monat. Erzeugt werden immer KEY_CANDS_MAX je
 * Rolle (gleiche Zufallsfolge), davon gelten die ersten n – ändert die Spielleitung n, bleiben die Personen dieselben.
 * Je Rolle unterscheiden sich Stärke, Schwerpunkt (KEY_TRAITS: Vor- und Nachteil), Gehaltsforderung (±8 %) und die
 * verdeckte Wechselbereitschaft.
 */
export function makeCands(pfId, key, n = R.KEY_CANDS) {
  const rnd = seeded(`${pfId}:${key}:wahl`);
  const traits = Object.keys(R.KEY_TRAITS);
  const wbs = Object.keys(R.KEY_WB);
  const names = new Set();
  const list = [];
  for (const role of Object.keys(R.KEY_ROLES)) {
    const strs = shuffled(STR_SETS[Math.floor(rnd() * STR_SETS.length)], rnd);
    const tr = shuffled(traits, rnd);
    for (let i = 0; i < R.KEY_CANDS_MAX; i++) {
      const str = i < strs.length ? strs[i] : 1 + Math.floor(rnd() * 3);
      let nm = R.keyName(rnd);
      for (let t = 0; t < 12 && names.has(nm.name); t++) nm = R.keyName(rnd);
      names.add(nm.name);
      const salK = Math.round((0.92 + 0.16 * rnd()) * 100) / 100;
      const wb = wbs[Math.floor(rnd() * wbs.length)];
      list.push({ id: `${key}-${role}-${i}`, role, name: nm.name, past: nm.past, str, trait: tr[i % tr.length], salK, wb, i });
    }
  }
  return list.filter((c) => c.i < n).map(({ i, ...c }) => c);
}
/**
 * Spielstände vor CANDS_V 2 (eine Person je Rolle, ohne Schwerpunkt): Wer diesen Monat schon auf der Liste stand, bleibt
 * mit Name, Stärke und Lebenslauf darauf – er übernimmt den Platz eines neuen Bewerbers gleicher Rolle (möglichst gleicher
 * Stärke) samt dessen Schwerpunkt, Gehaltsforderung und Wechselbereitschaft.
 */
function keepOld(list, old) {
  for (const o of old ?? []) {
    if (!o?.role || o.trait) continue;
    const same = list.filter((c) => c.role === o.role && !c.old);
    const slot = same.find((c) => c.str === o.str) ?? same[0];
    if (!slot) continue;
    Object.assign(slot, { id: String(o.id), name: o.name, past: o.past ?? slot.past, str: o.str ?? slot.str, old: true, ...(o.cv ? { cv: o.cv } : {}) });
  }
  return list;
}
/** Bewerberliste des Firmenmonats (je Rolle mehrere Personen; fest für den Monat); F: Lebensläufe (KI-Texte) */
function cands(pf, F = null) {
  const key = monthOf(F, pf);
  const n = R.keyCandsN(F?.cfg);
  const cur = pf.cands;
  const same = cur?.r === key && Array.isArray(cur.list);
  if (same && cur.v === CANDS_V && cur.n === n) { if (F) A.cvs(F, pf, cur.list); return cur.list; }
  let list = makeCands(pf.id, key, n);
  if (same && cur.v !== CANDS_V) list = keepOld(list, cur.list);
  else if (same) {
    // andere Anzahl (Einstellung geändert): gleiche Personen, Gespräche, Einstellungen und Lebensläufe bleiben
    const was = new Map(cur.list.map((c) => [c.id, c]));
    for (const c of list) { const o = was.get(c.id); if (o) for (const f of ['hired', 'talked', 'cv']) if (o[f] != null) c[f] = o[f]; }
  }
  if (F && !same) list = EXT.adjustCands(F, pf, list);   // [Paket Strategie] Verantwortungs-Rating: Qualität der Bewerber
  if (F && !same) list = legacyCands(F, pf, list);   // [Vermächtnis] Tradition: etwas günstigere, als Institution stärkere Bewerber
  if (F && !same) list = NET.adjustCands(F, pf, list);   // Mentor (firmnet.js)
  pf.cands = { r: key, v: CANDS_V, n, list };
  // Werdegang in ein bis zwei Sätzen: Vorlage sofort, das Sprachmodell formuliert alle auf einmal nach
  if (F) A.cvs(F, pf, list);
  return list;
}
/** Jahresumsatz für das Gehaltsband (Summe der letzten vier Quartale, sonst hochgerechnet) */
const revOf = (s) => (s?.fund ? C.revenueOf(s).year : 0);
/**
 * Bewerbung in Zahlen: Jahresgehalt, Antrittsgeld und Personalberater in €, Wirkung und Gehalt als Anteil am
 * Gewinnniveau E (so wird verbucht). Wirkung und Gehalt sind Euro-Beträge; beim Einstellen werden sie zum heutigen
 * Gewinnniveau in einen Anteil umgerechnet.
 */
function candNums(c, s, salEur = null) {
  const rev = revOf(s);
  const E = C.qE(s);
  const sal = Number.isFinite(salEur) ? salEur : R.keyCandSal(c, rev);
  const fee = Number.isFinite(salEur) ? 0 : R.keyCandFee(c, rev);
  const hunter = Number.isFinite(salEur) ? 0 : R.keyCandHunter(c, rev);
  const effEur = R.keyEffEur(c.role, R.keyPow(c), rev);
  const effK = R.keyLevel(c.role, R.keyPow(c), rev, E);
  const salK = R.eurToLevel(sal, E);
  return { rev, E, salEur: sal, fee, hunter, upfront: fee + hunter, effEur, effK, salK, net: R.keyNet(effK, salK) };
}
/** Person in die Firma aufnehmen: Wirkung minus Gehalt aufs Gewinnniveau, Antrittsgeld und Personalberater aus der Kasse */
function addKey(F, pf, s, c, { salEur = null, from = null } = {}) {
  const n = candNums(c, s, salEur);
  const fee = n.fee, net = n.net;
  C.mut(F, pf, s, () => { if (n.upfront > 0) C.book(F, pf, s, -n.upfront); C.level(s, net); }, 'fuehrung');
  const loyB = R.keyLoyB(c);
  const k = { id: uid(3), role: c.role, name: c.name, past: c.past ?? '', str: c.str, trait: c.trait ?? null, wb: c.wb ?? null, loyB, sal: r6(n.salK), salEur: Math.round(n.salEur), applied: r6(net), fee: Math.round(fee), hunter: Math.round(n.hunter), loyal: clamp(55 + (pf.staff?.mood >= 60 ? 5 : 0) + loyB, 0, 100), day: F.g.day, raises: 0, raiseDay: null, paidSal: 0, paidSince: F.g.day, from, poach: null, cv: c.cv?.text ?? c.cvText ?? null };
  pf.keys.push(k);
  if (pf.status === 'listed') news(F, pf, `${k.name} wird ${R.KEY_ROLES[k.role].title} der ${pf.name}${from ? ` (bisher ${from})` : ''}`, 0.03, { title: `${R.KEY_ROLES[k.role].title}: ${k.name}` });
  return k;
}
/** Person verlässt die Firma: Wirkung und Gehalt fallen weg */
function dropKey(F, pf, s, k) {
  pf.keys = pf.keys.filter((y) => y !== k);
  if (s?.fund && pf.status !== 'closed') C.mut(F, pf, s, () => C.level(s, 1 / (1 + (k.applied ?? 0)) - 1), 'fuehrung');
}
function logKey(pf, day, text) { pf.keyLog = [{ day, text }, ...pf.keyLog].slice(0, 10); }
/** Partnerfirma (Kürzel oder Name) für die Abwerbung */
function firmBy(F, to) {
  const t = String(to ?? '').trim().toLowerCase();
  return F.active().find((x) => x.symbol.toLowerCase() === t || x.name.toLowerCase() === t) ?? null;
}
/** Schlüsselpersonen: op hire | fire | counter | release | poach */
export function key(F, p, o = {}) {
  const { pf, s } = founder(F, p, 'Die Personalsuche');
  if (!keysOn(F)) throw new Error('Schlüsselpersonen sind derzeit abgeschaltet');
  const g = F.g;
  const op = String(o.op ?? '');
  const E = C.qE(s);
  if (op === 'hire' || op === 'talk') {
    const c = cands(pf, F).find((x) => x.id === String(o.id ?? ''));
    if (!c || c.hired) throw new Error('Diese Bewerbung liegt nicht mehr vor');
    if (R.keyOf(pf, c.role)) throw new Error(`Die Stelle ${R.KEY_ROLES[c.role].title} ist schon besetzt – neue Bewerbungen gibt es im nächsten Firmenmonat`);
    if (op === 'talk') {
      // Gespräch führen: kostet nichts außer Zeit (eines je Firmenmonat), deckt die Wechselbereitschaft auf
      if (c.talked) throw new Error(`Mit ${c.name} gab es schon ein Gespräch`);
      const mk = monthOf(F, pf);
      if (pf.talkR?.m === mk && pf.talkR.n >= R.KEY_TALKS) throw new Error(`Höchstens ${R.KEY_TALKS === 1 ? 'ein Gespräch' : `${R.KEY_TALKS} Gespräche`} je Firmenmonat – das nächste im neuen Monat`);
      pf.talkR = { m: mk, n: (pf.talkR?.m === mk ? pf.talkR.n : 0) + 1 };
      c.talked = true;
      decide(F, pf, `Gespräch mit ${c.name} (${R.KEY_ROLES[c.role].title}): Wechselbereitschaft ${R.KEY_WB[c.wb]?.label ?? 'unklar'}`);
      F.touch();
      return F.view(p);
    }
    if (pf.keys.length >= R.KEY_MAX) throw new Error(`Höchstens ${R.KEY_MAX} Schlüsselpersonen`);
    const up = candNums(c, s).upfront;
    const over = P.gate(F, pf, s, up, o);   // Antrittsgeld und Personalberater ziehen aus dem Quartalsbudget
    const k = addKey(F, pf, s, c);
    const fee = k.fee;
    P.spend(F, pf, s, up, 'personal');
    P.charge(F, pf, s, over, `Antrittsgeld ${k.name}`);
    // die übrigen Bewerbungen der Rolle bleiben bis zum nächsten Firmenmonat sichtbar, die Stelle ist aber besetzt
    c.hired = true;
    const tr = R.KEY_TRAITS[c.trait]?.label;
    decide(F, pf, `${k.name} eingestellt als ${R.KEY_ROLES[k.role].title} (Stärke ${k.str}${tr ? `, ${tr}` : ''}, Jahresgehalt ${mio(k.salEur)}, Antrittsgeld ${mio(fee)}, Personalberater ${mio(k.hunter)})`);
    logKey(pf, g.day, `${k.name} eingestellt (${R.KEY_ROLES[k.role].label})`);
  } else if (op === 'fire') {
    const k = pf.keys.find((y) => y.id === String(o.id ?? ''));
    if (!k) throw new Error('Unbekannte Person');
    // Abfindung: ein halbes Jahresgehalt (Paket 5; vorher die Hälfte des Antrittsgelds)
    const pay = Math.round(0.5 * (k.salEur ?? 0) * (k.chair ? 1 + R.KEY_CHAIR : 1));
    if (pay > 0) C.mut(F, pf, s, () => C.book(F, pf, s, -pay), 'fuehrung');
    if (k.poach) clearPoach(F, k);
    dropKey(F, pf, s, k);
    decide(F, pf, `${k.name} (${R.KEY_ROLES[k.role].title}) verlässt die Firma – Abfindung ${mio(pay)}`);
    logKey(pf, g.day, `${k.name} entlassen`);
  } else if (op === 'counter' || op === 'release') {
    const k = pf.keys.find((y) => y.id === String(o.id ?? ''));
    if (!k?.poach) throw new Error('Für diese Person liegt kein Abwerbeangebot vor');
    if (op === 'release') { settlePoach(F, pf, s, k, true); F.touch(); return F.view(p); }
    // Gegenangebot: Gehalt +25 %, Loyalität steigt – die Person bleibt
    const addEur = Math.round((k.salEur ?? 0) * R.KEY_POACH.raise);
    const extra = R.eurToLevel(addEur, E);
    C.mut(F, pf, s, () => C.level(s, -extra), 'fuehrung');
    k.sal = r6(k.sal + extra);
    k.salEur = Math.round((k.salEur ?? 0) + addEur);
    k.applied = r6((1 + k.applied) * (1 - extra) - 1);
    k.loyal = clamp(k.loyal + 20, 0, 100);
    k.raises = (k.raises ?? 0) + 1;
    k.raiseDay = g.day;
    const from = k.poach.from ? F.get(k.poach.from) : null;
    if (from) { F.tell(from, `${k.name} bleibt bei ${pf.name}`, 'Die Firma hat ein Gegenangebot gemacht.'); from.poachOut = null; }
    decide(F, pf, `Gegenangebot an ${k.name}: Gehalt +${Math.round(R.KEY_POACH.raise * 100)} % – bleibt`);
    logKey(pf, g.day, `${k.name}: Gegenangebot, bleibt`);
    k.poach = null;
  } else if (op === 'chair') {
    // Sprecherin bzw. Sprecher des Vorstands: +KEY_CHAIR aufs Gehalt, vertritt in der Geschäftsordnung, wo keine Rolle zuständig ist
    const k = pf.keys.find((y) => y.id === String(o.id ?? ''));
    if (!k) throw new Error('Unbekannte Person');
    const old = pf.keys.find((y) => y.chair);
    if (old) setChair(F, pf, s, old, false);
    if (old !== k) setChair(F, pf, s, k, true);
    decide(F, pf, old === k ? `${k.name} gibt den Vorstandsvorsitz ab` : `${k.name} wird Sprecher/in des Vorstands (Gehalt +${Math.round(R.KEY_CHAIR * 100)} %)`);
    logKey(pf, g.day, old === k ? `${k.name}: Vorsitz abgegeben` : `${k.name}: Vorsitz übernommen`);
  } else if (op === 'poach') {
    if (F.cfg.firmKeyPoach === false) throw new Error('Abwerbung ist derzeit abgeschaltet');
    const q = firmBy(F, o.to);
    if (!q || q === pf || q.status === 'ipo') throw new Error('Unbekannte Spielerfirma');
    if (q.owner === pf.owner) throw new Error('Mit der eigenen Firma geht das nicht');
    ensure(q, F);
    const role = String(o.role ?? '');
    const k = R.keyOf(q, role);
    if (!k) throw new Error('Diese Stelle ist bei der anderen Firma nicht besetzt');
    if (R.keyOf(pf, role)) throw new Error(`Eure Stelle ${R.KEY_ROLES[role].title} ist schon besetzt`);
    if (pf.keys.length >= R.KEY_MAX) throw new Error(`Höchstens ${R.KEY_MAX} Schlüsselpersonen`);
    if (pf.poachR === monthOf(F, pf)) throw new Error('Höchstens ein Abwerbeversuch je Firmenmonat (ein Drittel des Quartals)');
    if (k.poach) throw new Error('Um diese Person wirbt gerade schon jemand');
    const near = closeTo(F, pf, q);
    if (near.ip) {
      g.findings?.([{ owner: pf.owner, kind: 'multiaccount', detail: `Abwerbung ${pf.name} → ${q.name} vom selben Anschluss` }]);
      throw new Error('Börsenaufsicht: Zwischen Konten vom selben Anschluss ist keine Abwerbung erlaubt');
    }
    // Ablöse für die abgebende Firma: höchstens das, was sie selbst gezahlt hat, und gedeckelt nach der kleineren Firma
    const qs = F.stockOf(q);
    const abl = Math.round(Math.min(k.fee ?? 0, R.KEY_POACH.capE * k.str * Math.min(E, C.qE(qs))));
    k.poach = { from: pf.id, fromName: pf.name, abl, day: g.day, due: g.day + R.KEY_POACH.days };
    pf.poachR = monthOf(F, pf);
    pf.poachOut = { to: q.id, toName: q.name, role, name: k.name, due: k.poach.due, abl };
    F.tell(q, `${pf.name} wirbt um ${k.name}`, `${k.name} (${R.KEY_ROLES[role].title}) hat ein Angebot von ${pf.name}. Ohne Gegenangebot bis Handelstag ${k.poach.due} geht die Person wahrscheinlich (Loyalität ${Math.round(k.loyal)}). Ablöse für eure Firma: ${mio(abl)}.`);
    decide(F, pf, `Abwerbeangebot an ${k.name} (${R.KEY_ROLES[role].title} der ${q.name}), Ablöse ${mio(abl)}`);
  } else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
/** Vorsitz setzen oder abgeben: der Aufschlag aufs Gehalt geht ins Gewinnniveau und in k.applied (Weggang nimmt ihn mit) */
function setChair(F, pf, s, k, on) {
  if (!!k.chair === on) return;
  if (on) {
    const x = r6(R.eurToLevel(R.KEY_CHAIR * (k.salEur ?? 0), C.qE(s)));   // gerundet: Abgeben stellt genau wieder her
    C.mut(F, pf, s, () => C.level(s, -x), 'fuehrung');
    k.applied = r6((1 + (k.applied ?? 0)) * (1 - x) - 1);
    k.chair = { x };
  } else {
    const x = k.chair?.x ?? 0;
    if (x > 0 && x < 1) {
      C.mut(F, pf, s, () => C.level(s, 1 / (1 - x) - 1), 'fuehrung');
      k.applied = r6((1 + (k.applied ?? 0)) / (1 - x) - 1);
    }
    k.chair = null;
  }
}
/** Nähe der Gründer wie bei Partnerverträgen (firmmarket.js): gleicher Anschluss, Freunde, Clan */
export function closeTo(F, a, b) {
  const g = F.g, pa = g.players.get(a.owner), pb = g.players.get(b.owner);
  const ip = !!g.sharedIp?.(a.owner, b.owner);
  const friends = !!pa && !!pb && ((pa.follows ?? []).includes(pb.id) || (pb.follows ?? []).includes(pa.id));
  const c = g.clubs?.clubOf?.(a.owner);
  return { ip, near: friends || (!!c && !!g.clubs?.isMember?.(b.owner, c.id)) };
}
function clearPoach(F, k) {
  const from = k.poach?.from ? F.get(k.poach.from) : null;
  if (from) from.poachOut = null;
  k.poach = null;
}
/** Frist abgelaufen (oder „ziehen lassen“): die Person entscheidet nach ihrer Loyalität */
function settlePoach(F, pf, s, k, release = false) {
  const g = F.g;
  const po = k.poach;
  const to = po.from ? F.get(po.from) : null;
  const toOk = !po.from || (to && to.status !== 'closed' && to.status !== 'ipo' && !R.keyOf(to, k.role) && (to.keys?.length ?? 0) < R.KEY_MAX);
  const leaves = toOk && (release || Math.random() < R.leaveP(k.loyal));
  clearPoach(F, k);
  if (!leaves) {
    k.loyal = clamp(k.loyal + 3, 0, 100);
    if (to) F.tell(to, `${k.name} bleibt bei ${pf.name}`, 'Die Person hat euer Angebot abgelehnt.');
    F.tell(pf, `${k.name} bleibt`, `${k.name} hat das Angebot von ${po.fromName} abgelehnt.`);
    logKey(pf, g.day, `${k.name}: Angebot von ${po.fromName} abgelehnt`);
    return false;
  }
  dropKey(F, pf, s, k);
  if (po.abl > 0) C.mut(F, pf, s, () => C.book(F, pf, s, po.abl), 'fuehrung');
  if (to) {
    const ts = F.stockOf(to);
    if (po.abl > 0) C.mut(F, to, ts, () => C.book(F, to, ts, -po.abl), 'fuehrung');
    const nk = addKey(F, to, ts, { role: k.role, name: k.name, past: `zuvor bei ${pf.name}`, str: k.str, trait: k.trait ?? null, wb: k.wb ?? null, cvText: k.cv ?? null }, { salEur: Math.round((k.salEur ?? 0) * (1 + R.KEY_POACH.raise)), from: pf.name });
    nk.fee = po.abl;
    to.keyWon = (to.keyWon ?? 0) + 1;
    F.tell(to, `${k.name} wechselt zu euch`, `Neue Stelle: ${R.KEY_ROLES[k.role].title}. Ablöse an ${pf.name}: ${mio(po.abl)}.`);
    logKey(to, g.day, `${k.name} von ${pf.name} abgeworben`);
  }
  pf.keyLost = (pf.keyLost ?? 0) + 1;
  F.tell(pf, `${k.name} verlässt ${pf.name}`, `${k.name} wechselt zu ${po.fromName}. Die Ablöse (${mio(po.abl)}) geht in die Firmenkasse; die Stelle ist wieder frei.`);
  logKey(pf, g.day, `${k.name} zu ${po.fromName} gewechselt`);
  if (pf.status === 'listed') news(F, pf, `${k.name} verlässt die ${pf.name} und wechselt zu ${po.fromName}`, -0.05, { kind: 'warning', title: `${R.KEY_ROLES[k.role].title} geht` });
  // Börsenzeitung (nur öffentliche Fakten, ohne Kurswirkung)
  try { A.paper(F, pf, 'abwerbung', { headline: `${k.name} wechselt von ${pf.name} zu ${po.fromName}`, person: k.name, role: R.KEY_ROLES[k.role]?.title ?? k.role, from: pf.name, to: po.fromName }); } catch (e) { console.warn('[firma/ki]', e.message); }
  return true;
}
/** Quartal: Loyalität, Abwerbeversuche der Computerfirmen */
function quarterKeys(F, pf, s) {
  if (!pf.keys.length) return;
  const f = s.fund;
  const q = f?.quarters ?? [];
  const growing = q.length >= 2 && q.at(-1).eps > q.at(-2).eps;
  // gezahlte Gehälter mitschreiben (Jahresgehalt ÷ 4, mit Vorsitz-Aufschlag; wie in der Ansicht)
  for (const k of pf.keys) k.paidSal = Math.round((k.paidSal ?? 0) + salQ(k));
  for (const k of pf.keys) {
    // Schwerpunkt und Wechselbereitschaft verschieben das Ziel dauerhaft (loyB)
    const t = clamp(R.loyalTarget({ mood: pf.staff?.mood ?? 60, raises: k.raises ?? 0, growing }) + (k.loyB ?? 0), 5, 95);
    k.loyal = Math.round(clamp(k.loyal + 0.35 * (t - k.loyal), 0, 100));
  }
  if (!keysOn(F) || F.cfg.firmKeyPoach === false) return;
  // Computerfirmen der Branche werben gelegentlich ab (Ablöse höchstens das Antrittsgeld: kein Gewinn für die Firma)
  for (const k of pf.keys) {
    if (k.poach || Math.random() >= R.KEY_POACH.aiP * (100 - k.loyal) / 50) continue;
    const rivals = [...F.g.stocks.values()].filter((x) => x.kind === 'stock' && !x.delisted && !x.firm && x.sector === pf.sector);
    const by = rivals.length ? rivals[Math.floor(Math.random() * rivals.length)].name : 'Ein Wettbewerber';
    const abl = Math.round(Math.min(k.fee ?? 0, R.KEY_POACH.capE * k.str * C.qE(s)));
    k.poach = { from: null, fromName: by, abl, day: F.g.day, due: F.g.day + R.KEY_POACH.days };
    F.tell(pf, `${by} wirbt um ${k.name}`, `${k.name} (${R.KEY_ROLES[k.role].title}) hat ein Angebot. Ohne Gegenangebot bis Handelstag ${k.poach.due} geht die Person wahrscheinlich (Loyalität ${Math.round(k.loyal)}).`);
  }
}

// ====================================================================== 9. Meilensteine
function mileOk(F, pf, id) {
  const s = F.stockOf(pf);
  const f = s?.fund;
  switch (id) {
    // Startprodukte der Gründung zählen nicht als „eigene“ Produkte (sonst gäbe es die Punkte geschenkt)
    case 'produkt': return (pf.launches ?? 0) > 0 || pf.products.some((x) => !x.plan);
    case 'dividende': return (pf.dividends ?? 0) > 0 || (pf.preDivs ?? 0) > 0;
    case 'staat': return (pf.contracts?.length ?? 0) + (pf.contractsDone?.length ?? 0) > 0;
    case 'boerse': return pf.status === 'listed';
    case 'wert100': return pf.status === 'listed' && !!s && !s.delisted && s.last * s.shares >= 1e8;
    case 'serie4': { const q = (f?.quarters ?? []).slice(-5); return q.length === 5 && q.every((x, i) => i === 0 || x.eps > q[i - 1].eps); }
    case 'marke70': return (pf.brand?.value ?? 0) > 70;
    // Paket 5: nur selbst entschiedene Krisen (nicht nach Geschäftsordnung)
    case 'krisenfest': { const c = (pf.crises ?? []).filter((x) => !x.go); return c.length >= 3 && !c.some((x) => x.auto); }
    case 'portfolio': return pf.products.filter((x) => !x.plan).length >= 3;
    case 'team': return pf.keys.length >= R.KEY_MAX;
    case 'zukauf': return (pf.buysDone?.length ?? 0) > 0;
    default: return false;
  }
}
/** Meilensteine prüfen (täglich und nach den Quartalszahlen); neue melden */
export function checkMiles(F, pf) {
  ensure(pf, F);
  const g = F.g;
  const out = [];
  for (const m of R.MILESTONES) {
    if (pf.miles[m.id] || !mileOk(F, pf, m.id)) continue;
    pf.miles[m.id] = { day: g.day, season: g.season?.n ?? 1 };
    out.push(m);
    F.tell(pf, `Meilenstein: ${m.label}`, `${m.text} Abzeichen im Firmenporträt, +${m.pts} Punkte in der Unternehmer-Rangliste (höchstens ${R.MILE_RANK_CAP} aus Meilensteinen).`);
    if (pf.status === 'listed') g.chronicle?.add?.(pf.symbol, { kind: 'founder', title: `Meilenstein: ${m.label}`, text: m.text });
    decide(F, pf, `Meilenstein erreicht: ${m.label}`);
    // Börsenzeitung: kurzer Artikel (der Börsengang hat seinen eigenen, firm.js onListed)
    if (m.id !== 'boerse') { try { A.paper(F, pf, 'meilenstein', { headline: `${pf.name}: ${m.label}`, label: m.label, text: m.text }); } catch (e) { console.warn('[firma/ki]', e.message); } }
  }
  if (out.length) F.touch();
  return out;
}

// ====================================================================== Takt
/** nach jedem Quartalsbericht (firm.js #afterReport) */
export function quarter(F, pf, s) {
  if (!C.on(F)) return;
  ensure(pf, F);
  quarterProducts(F, pf, s);
  quarterKeys(F, pf, s);
  try { quarterShare(F, pf); } catch (e) { console.warn('[firma/anteil]', e.message); }
  checkMiles(F, pf);
}
/** täglich für alle aktiven Firmen (firm.js newDay): Abwerbefristen, Meilensteine */
export function dayAll(F) {
  if (!C.on(F)) return;
  const g = F.g;
  for (const pf of F.active()) {
    if (pf.status === 'ipo') continue;
    ensure(pf, F);
    for (const k of [...pf.keys]) {
      if (!k.poach || g.day < k.poach.due) continue;
      const s = F.stockOf(pf);
      try { settlePoach(F, pf, s, k); } catch (e) { console.warn('[firma/abwerbung]', e.message); k.poach = null; }
      F.touch();
    }
    if (pf.poachOut && g.day > pf.poachOut.due + 1) pf.poachOut = null;
    checkMiles(F, pf);
  }
}
/** Firma endet: offene Abwerbungen anderer Firmen um ihre Leute bzw. durch sie lösen */
export function onClose(F, pf) {
  for (const q of F.list) for (const k of q.keys ?? []) if (k.poach?.from === pf.id) k.poach = null;
  for (const k of pf.keys ?? []) if (k.poach) clearPoach(F, k);
}
/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  for (const x of [...(pf.products ?? []), ...(pf.prodOld ?? []), ...(pf.keys ?? []), ...(pf.keyLog ?? []), ...(pf.shareHist ?? [])]) if (Number.isFinite(x.day)) x.day += d;
  for (const x of pf.prodOld ?? []) if (Number.isFinite(x.launched)) x.launched += d;
  for (const k of pf.keys ?? []) if (k.poach) { k.poach.day += d; k.poach.due += d; }
  for (const k of pf.keys ?? []) { if (Number.isFinite(k.paidSince)) k.paidSince += d; if (Number.isFinite(k.raiseDay)) k.raiseDay += d; }
  if (pf.poachOut && Number.isFinite(pf.poachOut.due)) pf.poachOut.due += d;
  for (const m of Object.values(pf.miles ?? {})) if (Number.isFinite(m.day)) m.day += d;
}

// ====================================================================== Ansichten
/** Gehalt je Quartal in € (Vorsitz mit Aufschlag) */
const salQ = (k) => Math.round((k.salEur ?? 0) * (k.chair ? 1 + R.KEY_CHAIR : 1) / 4);
const loyalText = (l) => (l >= 75 ? 'sehr treu' : l >= 55 ? 'zufrieden' : l >= 35 ? 'unruhig' : 'auf dem Sprung');
const dec = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('de-DE', { maximumFractionDigits: d });
/** Wirkung in Worten; pow = wirksame Stärke (Stärke × Schwerpunkt, firmrules.keyPow) */
const eurQ = (x) => (Math.abs(x) >= 50_000 ? `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio. €` : `${Math.round(x / 1000).toLocaleString('de-DE')} Tsd. €`);
/** Gewinnwirkung in Worten: Betrag je Quartal beim heutigen Gewinnniveau E, Prozent dahinter */
const lvlTxt = (k, E) => (E > 0 ? `Gewinn +${eurQ(k * E)} je Quartal (+${pctS(k, 2)})` : `Gewinn +${pctS(k, 2)}`);
function keyEffect(role, pow, E = 0, rev = 0) {
  const lv = R.keyLevel(role, pow, rev, E);
  if (role === 'technik') return `${lvlTxt(lv, E)}, Projektstufen +${dec(R.keyStageBonus(pow) * 100)} Prozentpunkte Erfolgschance`;
  if (role === 'finanzen') return `${lvlTxt(lv, E)}, Anleihekupon −${dec(R.keyCouponCut(pow), 2)} Punkte, Absicherungsgebühr −${dec((1 - R.keyHedgeK(pow)) * 100, 0)} %`;
  return `${lvlTxt(lv, E)}, Marke +${dec(R.keyBrandLift(pow))}, Absatz +${dec(3 * pow)} %`;
}
const traitView = (id) => { const t = R.KEY_TRAITS[id]; return t ? { id, label: t.label, pro: t.pro, con: t.con } : null; };
function milesView(pf) {
  return R.MILESTONES.map((m) => ({ id: m.id, label: m.label, text: m.text, pts: m.pts, art: m.art, done: !!pf.miles[m.id], day: pf.miles[m.id]?.day ?? null }));
}
function shareView(F, pf) {
  const x = shareNow(F, pf);
  const rv = C.revenueOf(F.stockOf(pf));
  const last = pf.shareHist.at(-1);
  return {
    now: x.share, rank: x.rank, n: x.n, rev: x.rev, total: x.total,
    // Jahresumsatz wie überall (Summe der letzten vier Quartale, sonst hochgerechnet bzw. erwartet)
    year: rv.year, yearN: rv.n, yearEst: rv.est,
    hist: pf.shareHist.map((h) => ({ r: h.r, day: h.day, share: h.share, rank: h.rank })),
    delta: last ? r6(x.share - last.share) : null,
    top: x.rows.slice(0, 6).map((r) => ({ name: r.name, symbol: r.symbol, share: r.share, me: r.id === pf.id, player: r.player })),
  };
}
/**
 * Bewerber in € je Quartal: Wirkung aufs Gewinnniveau (brutto), Gehalt, Netto (wie beim Einstellen verbucht) und
 * nach wie vielen Quartalen das Antrittsgeld wieder herein ist. Wirkungen ohne €-Wert (Projektchancen, Kupon, Marke) nur als Text.
 */
function candMoney(c, s) {
  const n = candNums(c, s);
  const gross = n.effK * n.E;
  const net = n.net * n.E;
  const fee = n.upfront;
  return {
    gross: Math.round(gross), net: Math.round(net), effYear: Math.round(n.effEur), salYear: Math.round(n.salEur), hunter: Math.round(n.hunter), upfront: Math.round(n.upfront),
    // Antrittsgeld zurück nach … Quartalen; über 40 Quartale (zehn Jahre) rechnet es sich nicht
    payback: net > 0 && fee / net <= 40 ? r2(fee / net) : null, noPay: !(net > 0 && fee / net <= 40),
    extra: c.role === 'technik' ? 'bessere Projektchancen' : c.role === 'finanzen' ? 'günstigere Anleihen und Absicherung' : 'Marke und Absatz',
  };
}
/** übliche Personalkosten je Beschäftigtem und Quartal in € (Schätzwert für die Anzeige der Lohnsumme, 60 Tsd. € im Jahr) */
const LOHN_KOPF_Q = 15_000;
/** Personalkosten je Quartal: Führungsgehälter, Anteil am Gewinnniveau bzw. am letzten Quartalsgewinn, Lohnniveau der Belegschaft gegenüber Tarif */
function payView(F, pf, s, E, keys) {
  const sum = keys.reduce((a, k) => a + k.salary, 0);
  const lastQ = s?.fund?.quarters?.at(-1);
  const lastE = lastQ && Number.isFinite(lastQ.eps) ? Math.round(lastQ.eps * s.shares) : null;
  const w = R.WAGES[pf.staff?.wage] ?? R.WAGES.markt;
  // Das Lohnniveau wirkt als Faktor (1 + margin) aufs Gewinnniveau: über Tarif kostet, unter Tarif spart
  const wageExtra = Math.round(-w.margin * E);
  return {
    keys: sum, E: Math.round(E), shareE: E > 0 ? Math.round(sum / E * 1e4) / 1e4 : null, lastE, lastLabel: lastQ?.label ?? null, shareLast: lastE > 0 ? Math.round(sum / lastE * 1e4) / 1e4 : null,
    paid: keys.reduce((a, k) => a + k.paid, 0),
    // Lohnsumme: ab Stufe 4 aus dem Hauptbuch (Zeile Personal der GuV, Beschäftigte der Euro-Treiber; firmzahl.js);
    // vorher eine Schätzung aus Mitarbeitenden × üblichen Personalkosten je Kopf, dazu die Abweichung des Lohnniveaus
    staff: (() => {
      const led = Z.staffCost(F, pf, s);
      const base = { wage: pf.staff?.wage ?? 'markt', label: w.label, extra: wageExtra, mood: pf.staff?.mood ?? null };
      if (led) return { ...base, employees: led.N, lohnQ: led.lohnQ, persQ: led.persQ, yearWage: led.wage, last: led.last, lastLabel: led.lastLabel, lohnEst: false };
      return { ...base, employees: s?.employees ?? null, lohnQ: s?.employees ? Math.round(s.employees * LOHN_KOPF_Q + Math.max(0, wageExtra)) : null, lohnKopf: LOHN_KOPF_Q, lohnEst: true };
    })(),
    total: sum + wageExtra,
  };
}
/** vertrauliche Ansicht für die Gründergruppe */
export function view(F, pf, p) {
  ensure(pf, F);
  const g = F.g;
  const s = F.stockOf(pf);
  const E = C.qE(s);
  const founderP = pf.owner === p?.id;
  const products = pf.products.map((x) => {
    const age = pf.reports - x.r0;
    const c = R.prodCurve(age, x.care);
    return { id: x.id, name: x.name, kind: x.kind, size: x.size, start: !!x.plan, phase: x.phase ?? c.phase, phaseLabel: R.PHASES[x.phase ?? c.phase], w: c.w, age, care: x.care, left: c.left ?? null, cur: x.cur, peak: x.peak, day: x.day, jv: !!x.jv, desc: x.desc ?? null, code: x.code && x.code !== x.name ? x.code : null, named: !!x.named, descBy: x.descBy ?? null,
      // Beitrag in € je Quartal (Stückrechnung: Absatz × Stückbeitrag = Anteil × E0; ohne Stückrechnung Anteil × Gewinnniveau)
      eur: Math.round((x.cur ?? 0) * (x.u?.E0 ?? E)), eurPeak: Math.round((x.peak ?? 0) * (x.u?.E0 ?? E)),
      careCost: Math.round(careCost(pf, s, x)), canCare: (c.phase === 'reife' || c.phase === 'rueckgang') && x.care < R.PROD_CARE.max && x.careR !== pf.reports,
      ...SC.productView(pf, x, pf.products) };
  });
  const rev = revOf(s);
  const band = R.keyBand(rev);
  const keys = pf.keys.map((k) => ({ id: k.id, role: k.role, title: R.KEY_ROLES[k.role]?.title ?? k.role, name: k.name, past: k.past, str: k.str, trait: traitView(k.trait), salary: salQ(k), salYear: Math.round((k.salEur ?? 0) * (k.chair ? 1 + R.KEY_CHAIR : 1)), chair: !!k.chair, hunter: k.hunter ?? 0, loyal: k.loyal, loyalText: loyalText(k.loyal), fee: k.fee, day: k.day, effect: keyEffect(k.role, R.keyPow(k), E, rev), from: k.from ?? null, cv: k.cv ?? null, migr: k.migr ?? null, sever: Math.round(0.5 * (k.salEur ?? 0) * (k.chair ? 1 + R.KEY_CHAIR : 1)),
    paid: Math.round((k.fee ?? 0) + (k.hunter ?? 0) + (k.paidSal ?? 0)), paidSal: Math.round(k.paidSal ?? 0), paidSince: k.paidSince ?? k.day, raises: k.raises ?? 0, raiseDay: k.raiseDay ?? null, net: Math.round((k.applied ?? 0) * E),
    poach: k.poach ? { fromName: k.poach.fromName, due: k.poach.due, left: k.poach.due - g.day, abl: k.poach.abl, leaveP: r2(R.leaveP(k.loyal)), counter: Math.round((k.salEur ?? 0) * R.KEY_POACH.raise / 4) } : null }));
  const free = (role) => !R.keyOf(pf, role);
  return {
    E: Math.round(E),
    products, prodOld: pf.prodOld.slice(0, 6), prodMax: R.PROD_MAX,
    // Lieferkette Stufe 0: Produkte, die ein neues Projekt als Nachfolger ablösen kann; Entscheidungen und Protokoll
    succCands: SC.succCands(pf).map((x) => ({ id: x.id, name: x.name, phase: R.PHASES[x.phase] ?? x.phase })), sc: SC.view(F, pf, p),
    share: shareView(F, pf),
    keysOn: keysOn(F), poachOn: F.cfg.firmKeyPoach !== false, keys,
    // Wechselbereitschaft bleibt verdeckt, bis ein Gespräch geführt ist (nicht in der Antwort)
    cands: keysOn(F) ? cands(pf, F).map((x) => { const { wb, salK, old, ...c } = x; return { ...c, title: R.KEY_ROLES[c.role].title, trait: traitView(c.trait), wb: c.talked ? wb : null, wbLabel: c.talked ? R.KEY_WB[wb]?.label ?? null : null, hired: !!c.hired, talked: !!c.talked,
      fee: R.keyCandFee(x, rev), salary: Math.round(R.keyCandSal(x, rev) / 4), pow: r2(R.keyPow(x)), effect: keyEffect(c.role, R.keyPow(x), E, rev), free: free(c.role), ...candMoney(x, s) }; }) : [],
    candsN: R.keyCandsN(F.cfg), talkCost: 0, talksLeft: Math.max(0, R.KEY_TALKS - (pf.talkR?.m === monthOf(F, pf) ? pf.talkR.n : 0)),
    band: { label: band.label, lo: band.lo, hi: band.hi, rev: Math.round(rev), chairK: R.KEY_CHAIR, hunterK: R.KEY_HUNTER },
    pay: payView(F, pf, s, E, keys),
    poachTargets: keysOn(F) && founderP ? F.active().filter((q) => q !== pf && q.owner !== pf.owner && q.status !== 'ipo' && (q.keys ?? []).length).map((q) => ({ symbol: q.symbol, name: q.name, keys: q.keys.map((k) => ({ role: k.role, title: R.KEY_ROLES[k.role]?.title, name: k.name, str: k.str, busy: !!k.poach, free: free(k.role) })) })) : [],
    poachOut: pf.poachOut ?? null, poachUsed: pf.poachR === monthOf(F, pf), keyLog: pf.keyLog.slice(0, 6),
    miles: milesView(pf), milePts: R.milePoints(pf.miles),
  };
}
/** öffentliche Angaben (Unternehmensansicht, Firmenporträt, MCP) */
export function publicView(F, pf) {
  ensure(pf, F);
  let share = null;
  try { const x = shareNow(F, pf); share = { now: x.share, rank: x.rank, n: x.n, hist: pf.shareHist.map((h) => ({ day: h.day, share: h.share })) }; } catch { share = null; }
  return {
    products: pf.products.map((x) => ({ name: x.name, phase: R.PHASES[x.phase] ?? x.phase, ...SC.productPublic(x) })), ...(SC.supPublic(F, pf) ? { suppliers: SC.supPublic(F, pf) } : {}), prodOld: pf.prodOld.slice(0, 4).map((x) => ({ name: x.name, how: x.how })),
    share, keys: pf.keys.map((k) => ({ title: R.KEY_ROLES[k.role]?.title ?? k.role, name: k.name, str: k.str })),
    miles: R.MILESTONES.filter((m) => pf.miles[m.id]).map((m) => ({ id: m.id, label: m.label, art: m.art, pts: m.pts, day: pf.miles[m.id].day })), milePts: R.milePoints(pf.miles),
  };
}
/** Spielleitung: Kennzahlen je Firma */
export function adminRow(F, pf) {
  ensure(pf, F);
  return { products: pf.products.length, keys: pf.keys.length, miles: Object.keys(pf.miles).length, share: pf.shareHist.at(-1)?.share ?? null, sc: SC.adminRow(F, pf) };
}
/** Fehlerkorrektur der Spielleitung: eingestellte Schlüsselpersonen (Antrittsgeld zurück, Wirkung heraus) */
export function undoItems(pf) {
  return (pf.keys ?? []).map((k) => ({ kind: 'key', id: k.id, label: `Schlüsselperson ${k.name} (${R.KEY_ROLES[k.role]?.title ?? k.role}, Tag ${k.day})`, amount: (k.fee ?? 0) + (k.hunter ?? 0) }));
}
export function adminUndo(F, pf, kind, id) {
  ensure(pf, F);
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  if (kind !== 'key') throw new Error('Unbekannte Art');
  const k = pf.keys.find((y) => y.id === String(id));
  if (!k) throw new Error('Diese Person ist nicht mehr in der Firma');
  if (k.poach) clearPoach(F, k);
  dropKey(F, pf, s, k);
  const back = Math.round((k.fee ?? 0) + (k.hunter ?? 0));   // Antrittsgeld und Personalberater
  if (back > 0) C.mut(F, pf, s, () => C.book(F, pf, s, back), 'fuehrung');
  const what = `Schlüsselperson ${k.name} (${R.KEY_ROLES[k.role]?.title ?? k.role})`;
  F.logDecision(pf, { kind: 'depth', text: `Spielleitung: ${what} zurückgenommen (Fehlerkorrektur), ${mio(back)} erstattet` });
  F.tell(pf, 'Einstellung zurückgenommen', `Die Spielleitung hat die Einstellung von ${k.name} wegen eines Fehlers zurückgenommen und Antrittsgeld und Personalberater (${mio(back)}) der Firmenkasse erstattet.`);
  F.touch();
  return { kind, label: what, refund: back };
}
export function catalog() { return R.depthCatalog(); }
