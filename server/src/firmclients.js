// Spielerfirmen: Großkunden (Paket 1). Jede Firma hat 3–5 erfundene Großkunden (Name aus Vorlagen, passende Abnehmer-
// branche) mit Umsatzanteil, Zufriedenheit 0–100 und Vertragslaufzeit in Quartalen.
//
//  – Zufriedenheit folgt je Quartal einem Ziel aus Marke, Stimmung der Belegschaft, Preisstrategie, Krisen des Quartals,
//    eigenen Preissenkungen (Preiskampf) und neuen Produkten (Qualität).
//  – Läuft ein Vertrag aus, entscheidet der Gründer über die Verlängerung (halten / Rabatt / Zusatzleistung) binnen
//    firmClientDays Handelstagen, sonst gilt „halten“. Chance auf Verlängerung aus der Zufriedenheit; Rabatt kostet Marge
//    für die neue Laufzeit, Zusatzleistung kostet einmalig aus dem Quartalsbudget.
//  – Kundenverlust senkt das Gewinnniveau um Anteil × firmClientLossK; bei notierten Firmen ist das bis zur Ad-hoc-Meldung
//    Insiderinformation (wie ein Auftragsverlust in firmgov.js). Neukunden (Ausschreibung gewonnen, Marke, Vertrieb) heben
//    es um denselben Satz – im Mittel gleicht sich das aus (Test „ohne Drift“).
//  – Klumpenrisiko: Liegt der größte Kunde über firmClientClusterPct (30 %) des Umsatzes, nennen die Analysten das in der
//    Einschätzung und rechnen einen maßvollen Bewertungsabschlag (wie der Glaubwürdigkeitsabschlag, firmpaket1.risk).
import * as C from './firmops.js';
import * as P from './firmplay.js';
import { SECTORS } from './world.js';
import { clamp, r2, uid } from './util.js';
import { loyalty } from './firmlegacy.js';   // [Vermächtnis] Kundentreue nach Firmentradition
import { insideShift } from './firminside.js';
import * as SR from './scrules.js';   // Lieferkette: Qualität der Produkte   // gemeinsame Insider-Hilfe (auch Lieferkette)

P.BUDGET_KINDS.kunden ??= 'Großkunden (Zusatzleistungen)';

export const CL = {
  n: [3, 5], total: [0.25, 0.55], sat0: [60, 75], term: [2, 6], newShare: [0.05, 0.12],
  pNew: 0.2, nTarget: 6, max: 6,                 // Chance je Quartal auf einen Neukunden: pNew × (nTarget − Kunden) × Faktoren
  keep: { base: 0.35, k: 0.6, min: 0.3, max: 0.95 },
  rabatt: { p: 0.2, margin: 0.1 },                // Rabatt: +20 Prozentpunkte Verlängerung, kostet 10 % des Kundenanteils als Marge
  service: { p: 0.15, cost: 0.15, sat: 8 },       // Zusatzleistung: +15 Prozentpunkte, einmalig 15 % des Kundenanteils × Quartalsgewinn
  churn: { sat: 30, p: 0.1 },                     // sehr unzufrieden: kündigt auch während der Laufzeit
  riskK: [0.015, 0.03],                           // Bewertungsabschlag (log.) bei Klumpenrisiko, je nach Höhe
};
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;
export const on = (F) => C.on(F) && F.cfg.firmClients !== false;
const lossK = (F) => clamp(Number(F.cfg.firmClientLossK ?? 0.5), 0, 1);
export const clusterPct = (F) => clamp(Number(F.cfg.firmClientClusterPct ?? 30), 10, 90) / 100;

// ====================================================================== Namen (erfunden, keine echten Firmen oder Orte)
const SYL_A = ['Vel', 'Kor', 'Tam', 'Ser', 'Lun', 'Bra', 'Osk', 'Mir', 'Fal', 'Ter', 'Qua', 'Zen', 'Ril', 'Dov', 'Hel', 'Nar'];
const SYL_B = ['ventis', 'dana', 'tor', 'mex', 'orin', 'vala', 'trix', 'nova', 'lith', 'quent', 'ardis', 'umo'];
const LEGAL = ['AG', 'GmbH', 'SE', 'KG', 'Gruppe'];
const BUYERS = {
  tech: ['Handelsgruppe', 'Versicherung', 'Logistik', 'Klinikverbund', 'Maschinenbau'],
  energy: ['Stahlwerke', 'Chemie', 'Stadtwerke', 'Papierfabrik', 'Glashütte'],
  utilities: ['Wohnungsbau', 'Kommunalverbund', 'Gewerbepark', 'Klinikverbund'],
  auto: ['Autovermietung', 'Flottenservice', 'Händlergruppe', 'Kurierdienst'],
  consumer: ['Warenhaus', 'Discounter', 'Versandhandel', 'Drogeriekette', 'Großhandel'],
  industry: ['Fahrzeugbau', 'Werft', 'Anlagenbau', 'Bahntechnik', 'Bergbau'],
  materials: ['Bauunternehmung', 'Fahrzeugbau', 'Verpackung', 'Elektrotechnik'],
  logistics: ['Versandhandel', 'Großhandel', 'Lebensmittelhandel', 'Ersatzteilhandel'],
  telecom: ['Bankengruppe', 'Versicherung', 'Mediengruppe', 'Behördenverbund'],
  media: ['Konsumgüter', 'Autohandel', 'Reisekonzern', 'Versandhandel'],
  pharma: ['Klinikverbund', 'Apothekengroßhandel', 'Krankenkasse', 'Laborverbund'],
  health: ['Klinikverbund', 'Pflegegruppe', 'Praxisverbund', 'Krankenkasse'],
  defense: ['Beschaffungsamt', 'Luftfahrttechnik', 'Werft', 'Sicherheitsdienst'],
  realestate: ['Fondsgesellschaft', 'Einzelhandel', 'Hotelgruppe', 'Pflegegruppe'],
  banks: ['Mittelstandsverbund', 'Wohnungsbau', 'Handelsgruppe', 'Leasinggesellschaft'],
};
/** deterministischer Zufall je Firma (Migration und Neugründung ergeben dieselben Kunden) */
export function seeded(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
export function clientName(sector, rnd = Math.random, taken = []) {
  const list = BUYERS[sector] ?? BUYERS.industry;
  for (let i = 0; i < 12; i++) {
    const kind = list[Math.floor(rnd() * list.length)];
    const legal = LEGAL[Math.floor(rnd() * LEGAL.length)];
    const n = `${SYL_A[Math.floor(rnd() * SYL_A.length)]}${SYL_B[Math.floor(rnd() * SYL_B.length)]} ${kind}${/(gruppe|verbund)$/i.test(kind) && legal === 'Gruppe' ? '' : ` ${legal}`}`;   // nicht „Handelsgruppe Gruppe“
    if (!taken.includes(n)) return n;
  }
  return `${SYL_A[0]}${SYL_B[0]} ${list[0]} ${uid(2).toUpperCase()}`;
}

// ====================================================================== Regeln (rein, getestet)
/** Chance auf Verlängerung (0–1) aus Zufriedenheit und Angebot */
export function keepP(sat, choice = 'halten', premium = false) {
  const b = clamp(CL.keep.base + CL.keep.k * clamp(sat, 0, 100) / 100 + (premium ? 0.05 : 0), CL.keep.min, CL.keep.max);
  return clamp(b + (choice === 'rabatt' ? CL.rabatt.p : choice === 'service' ? CL.service.p : 0), 0, CL.keep.max);   // nie sicher
}
/** Ziel der Zufriedenheit aus den Unternehmenszahlen */
export function satTarget({ brand = 50, mood = 60, price = 'masse', crises = 0, war = false, launch = false, quality = 0, otif = 0 } = {}) {
  // quality: Produktqualität (Lieferkette Stufe 0, scrules.qualityInput) – im Mittel 0, gekappt ±6
  // otif: Lieferquote gegen den Branchenbezug (Lieferkette Stufe 2, scrules.otifInput) – im Mittel 0, gekappt ±8
  return clamp(62 + 0.35 * (brand - 50) + 0.25 * (mood - 60) + (price === 'premium' ? -3 : 2) - 12 * crises + (war ? 5 : 0) + (launch ? 6 : 0) + (Number(quality) || 0) + (Number(otif) || 0), 5, 95);
}
/** Chance auf einen Neukunden im Quartal */
export function newP(n, { brand = 50, tender = false, sales = false } = {}) {
  if (n >= CL.max) return 0;
  return clamp(CL.pNew * (CL.nTarget - n) * (1 + 0.6 * (brand - 50) / 50) + (tender ? 0.15 : 0) + (sales ? 0.08 : 0), 0, 0.9);
}
/** Bewertungsabschlag (log.) bei Klumpenrisiko */
export function riskOf(top, limit = 0.3) {
  if (!(top > limit)) return 0;
  return r2(clamp(CL.riskK[0] + 0.05 * (top - limit), CL.riskK[0], CL.riskK[1]) * 1e4) / 1e4;
}

// ====================================================================== Zustand
export function ensure(pf, F = null) {
  if (pf.clients && Array.isArray(pf.clients.list)) return pf.clients;
  const rnd = seeded(`kunden|${pf.id}`);
  const n = CL.n[0] + Math.floor(rnd() * (CL.n[1] - CL.n[0] + 1));
  const total = CL.total[0] + rnd() * (CL.total[1] - CL.total[0]);
  const w = Array.from({ length: n }, () => 0.4 + rnd());
  const sw = w.reduce((a, b) => a + b, 0);
  // etwa jede achte Firma hängt von Anfang an stark an einem Kunden (Klumpenrisiko)
  const big = rnd() < 0.12 ? 0.3 + rnd() * 0.08 : 0;
  const list = [];
  for (let i = 0; i < n; i++) {
    const share = Math.round((i === 0 && big ? big : Math.min(0.3, (w[i] / sw) * total * (big ? 0.6 : 1))) * 1000) / 1000;
    list.push({ id: uid(3), name: clientName(pf.sector, rnd, list.map((c) => c.name)), share, sat: Math.round(CL.sat0[0] + rnd() * (CL.sat0[1] - CL.sat0[0])), end: (pf.reports ?? 0) + CL.term[0] + (i % (CL.term[1] - CL.term[0] + 1)), since: F?.g?.day ?? 0, disc: 0, renew: null });
  }
  pf.clients = { list, lost: [], won: [], cluster: false, n: 0 };
  return pf.clients;
}
const totalOf = (x) => x.list.reduce((a, c) => a + c.share, 0);
export const topOf = (x) => x.list.reduce((a, c) => Math.max(a, c.share), 0);

/** Wirkung auf das Gewinnniveau als Insiderinformation bzw. direkt – zieht nach firminside.js um, hier weitergeleitet */
export { insideShift };

// ====================================================================== Takt
/** täglich: Verlängerungsfristen (ohne Entscheidung gilt „halten“) */
export function day(F, pf) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return;
  const x = ensure(pf, F);
  for (const c of x.list) if (c.renew && F.g.day > c.renew.due) decide(F, pf, c, 'halten', true);
}
/** beim Quartalsbericht: Zufriedenheit, auslaufende Verträge, Kündigungen, Neukunden, Klumpenrisiko */
export function quarter(F, pf, s) {
  if (!on(F) || !s?.fund) return;
  const x = ensure(pf, F);
  const g = F.g, qd = Math.max(3, F.cfg.quarterDays ?? 21);
  // Zufriedenheit
  const crises = (pf.crises ?? []).filter((c) => g.day - c.day <= qd).length + (pf.crisis ? 1 : 0);
  const war = pf.lastWar === pf.reports - 1;
  const launch = (pf.products ?? []).some((p) => g.day - p.day <= qd && !p.jv);
  const quality = SR.qualityInput(pf.products ?? [], Number(F.cfg.firmScQualityK ?? 0.15));   // Lieferkette: Produktqualität
  // Lieferkette Stufe 2: Lieferquote gegen Branchenbezug (nur mit angelegter Logistik)
  const otif = Number(F.cfg.firmScStage ?? 0) >= 2 && pf.sc?.otif ? SR.otifInput(pf.sc.otif.q, pf.sc.otif.ref, Number(F.cfg.firmScOtifK ?? 0.4)) : 0;
  const tgt = satTarget({ brand: pf.brand?.value ?? 50, mood: pf.staff?.mood ?? 60, price: pf.levers?.price, crises, war, launch, quality, otif });
  for (const c of x.list) c.sat = Math.round(clamp(c.sat + 0.5 * (tgt - c.sat) + (Math.random() - 0.5) * 10, 0, 100));
  // sehr unzufrieden: Kündigung auch während der Laufzeit
  for (const c of [...x.list]) if (!c.renew && c.sat < CL.churn.sat && Math.random() < CL.churn.p) lose(F, pf, s, c, 'kündigt vorzeitig (sehr unzufrieden)');
  // Verträge laufen aus: Entscheidung des Gründers
  const days = Math.max(1, Math.round(Number(F.cfg.firmClientDays ?? 5)));
  for (const c of x.list) {
    if (c.renew || c.end > pf.reports) continue;
    c.renew = { due: g.day + days, p: Math.min(CL.keep.max, keepP(c.sat, 'halten', pf.levers?.price === 'premium') + loyalty(F, pf)) };
    F.tell(pf, `Vertrag läuft aus: ${c.name}`, `Großkunde ${c.name} (${pctS(c.share)} des Umsatzes, Zufriedenheit ${c.sat}) – verlängern mit „halten“, „Rabatt“ oder „Zusatzleistung“ bis Handelstag ${c.renew.due} (sonst „halten“). Unter „Geschäft → Großkunden“.`);
  }
  // Neukunden
  const tender = (F.tenders?.done ?? []).some((t) => t.winner?.firm === pf.id && g.day - (t.awarded ?? 0) <= qd);
  const sales = (pf.keys ?? []).some((k) => k.role === 'vertrieb');
  const p = newP(x.list.length, { brand: pf.brand?.value ?? 50, tender, sales }) * clamp(Number(F.cfg.firmClientNewK ?? 1), 0, 2);
  // Lieferkette Stufe 3 (firmsales.js): Neukunden kommen als Anfrage „möglicher Großkunde“ über die Pipeline; der Zug
  // bleibt (gleiche Zufallsfolge), die Pipeline rechnet die Chance auf die Abschlussquote um
  const u = Math.random();
  if (PIPE && Number(F.cfg.firmScStage ?? 0) >= 3 && PIPE(F, pf, s, { p, u })) { /* über die Pipeline */ }
  else if (u < p) win(F, pf, s, tender ? 'Ausschreibung gewonnen' : sales ? 'Vertriebsvorstand' : (pf.brand?.value ?? 50) >= 60 ? 'bekannte Marke' : 'Empfehlung');
  cluster(F, pf);
  F.touch();
}
function cluster(F, pf) {
  const x = pf.clients;
  const top = topOf(x), lim = clusterPct(F);
  const was = x.cluster;
  x.cluster = top > lim;
  x.risk = riskOf(top, lim);
  if (x.cluster && !was) {
    const c = x.list.find((y) => y.share === top);
    F.tell(pf, 'Analysten: Klumpenrisiko', `${c?.name ?? 'Ein Großkunde'} steht für ${pctS(top)} des Umsatzes – mehr als ${pctS(lim)}. Analysten rechnen einen Abschlag ein, bis die Abhängigkeit sinkt (Neukunden gewinnen).`);
  }
}
/** Stufe 3: Neukunden über die Pipeline (firmsales.js meldet sich hier an) */
// var: firmsales.js kann sich über den Importkreis melden, bevor dieses Modul ausgewertet ist (let wäre noch gesperrt)
var PIPE;   // eslint-disable-line no-var
export function setPipe(fn) { PIPE = typeof fn === 'function' ? fn : null; }
/** Stufe 3: gewonnene Anfrage eines möglichen Großkunden wird Großkunde (fester Zufall rnd) – null, wenn kein Platz */
export function addClient(F, pf, s, why, rnd) {
  if (!on(F)) return null;
  const x = ensure(pf, F);
  if (x.list.length >= CL.max) return null;
  return win(F, pf, s, why, rnd);
}
function win(F, pf, s, why, rnd = Math.random) {
  const x = pf.clients;
  const share = Math.round((CL.newShare[0] + rnd() * (CL.newShare[1] - CL.newShare[0])) * 1000) / 1000;
  const c = { id: rnd === Math.random ? uid(3) : `k${Math.floor(rnd() * 2 ** 31).toString(36)}`, name: clientName(pf.sector, rnd, x.list.map((y) => y.name)), share, sat: 65, end: pf.reports + CL.term[0] + Math.floor(rnd() * 3), since: F.g.day, disc: 0, renew: null };
  x.list.push(c);
  x.won = [{ name: c.name, share, day: F.g.day, why }, ...x.won].slice(0, 6);
  x.n++;
  const k = share * lossK(F);
  const ins = insideShift(F, pf, s, k, 'grossauftrag', `Neuer Großkunde ${c.name} (${pctS(share)} des Umsatzes)`, 'kunden');
  F.logDecision(pf, { kind: 'kunden', text: `Neuer Großkunde: ${c.name} (${pctS(share)} des Umsatzes, ${why})` });
  F.tell(pf, `Neuer Großkunde: ${c.name}`, `${why}: ${c.name} bringt etwa ${pctS(share)} Umsatz.${ins ? ' Das ist Insiderinformation – bis zur Ad-hoc-Meldung sind Eigengeschäfte gesperrt.' : ''}`);
  return c;
}
function lose(F, pf, s, c, how) {
  const x = pf.clients;
  x.list = x.list.filter((y) => y !== c);
  if (c.disc) C.mut(F, pf, s, () => C.level(s, 1 / (1 - c.disc) - 1), 'kunden');
  x.lost = [{ name: c.name, share: c.share, day: F.g.day, how }, ...x.lost].slice(0, 6);
  const k = -c.share * lossK(F);
  const ins = insideShift(F, pf, s, k, 'auftragsverlust', `Großkunde ${c.name} ${how} (${pctS(c.share)} des Umsatzes)`, 'kunden');
  F.logDecision(pf, { kind: 'kunden', text: `Großkunde verloren: ${c.name} ${how} (${pctS(c.share)} des Umsatzes)` });
  F.tell(pf, `Großkunde verloren: ${c.name}`, `${c.name} ${how}. Gewinnniveau etwa ${pctS(k, 1)}.${ins ? ' Das ist Insiderinformation: bis zur Ad-hoc-Meldung (z. B. „Gewinnwarnung“) sind Eigengeschäfte gesperrt; bei deutlicher Auswirkung besteht Meldepflicht.' : ''}`);
  cluster(F, pf);
}
/** Verlängerung entscheiden (choice: halten | rabatt | service) */
function decide(F, pf, c, choice, auto = false, o = {}) {
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  const E = C.qE(s);
  if (choice === 'service') {
    const cost = Math.round(CL.service.cost * c.share * Math.max(0, E));
    const over = P.gate(F, pf, s, cost, o);
    C.mut(F, pf, s, () => C.book(F, pf, s, -cost), 'kunden');
    P.spend(F, pf, s, cost, 'kunden');
    P.charge(F, pf, s, over, `Zusatzleistung ${c.name}`);
    c.sat = Math.min(100, c.sat + CL.service.sat);
  }
  const p = Math.min(CL.keep.max, keepP(c.sat, choice, pf.levers?.price === 'premium') + loyalty(F, pf));   // [Vermächtnis] Tradition
  c.renew = null;
  // alter Rabatt läuft mit dem Vertrag aus
  if (c.disc) { const d = c.disc; C.mut(F, pf, s, () => C.level(s, 1 / (1 - d) - 1), 'kunden'); c.disc = 0; }
  if (Math.random() < p) {
    if (choice === 'rabatt') { const d = r2(CL.rabatt.margin * c.share * 1e4) / 1e4; C.mut(F, pf, s, () => C.level(s, -d), 'kunden'); c.disc = d; c.sat = Math.min(100, c.sat + 5); }
    c.end = pf.reports + CL.term[0] + Math.floor(Math.random() * (CL.term[1] - CL.term[0] + 1));
    F.logDecision(pf, { kind: 'kunden', text: `Vertrag mit ${c.name} verlängert (${choice === 'rabatt' ? 'mit Rabatt' : choice === 'service' ? 'mit Zusatzleistung' : 'zu gleichen Bedingungen'}${auto ? ', ohne Entscheidung' : ''}) bis Quartal ${c.end}` });
    F.tell(pf, `Vertrag verlängert: ${c.name}`, `Laufzeit bis Quartal ${c.end}.`);
  } else lose(F, pf, s, c, `verlängert nicht${choice !== 'halten' ? ` (trotz ${choice === 'rabatt' ? 'Rabatt' : 'Zusatzleistung'})` : ''}`);
  F.touch();
}

// ====================================================================== Aktionen
export function act(F, p, o = {}) {
  if (!on(F)) throw new Error('Großkunden sind derzeit abgeschaltet');
  const pf = F.founderFirm(p);
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error('Während der Zeichnungsfrist ruht der Betrieb');
  const x = ensure(pf, F);
  const c = x.list.find((y) => y.id === String(o.id ?? ''));
  if (!c) throw new Error('Unbekannter Großkunde');
  if (!c.renew) throw new Error('Der Vertrag steht nicht zur Verlängerung an');
  const choice = String(o.choice ?? '');
  if (!['halten', 'rabatt', 'service'].includes(choice)) throw new Error('Bitte halten, Rabatt oder Zusatzleistung wählen');
  decide(F, pf, c, choice, false, { over: o.over === true });
  return F.view(p);
}

// ====================================================================== Ansichten
export function view(F, pf) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return null;
  const x = ensure(pf, F);
  const s = F.stockOf(pf);
  const E = C.qE(s);
  const prem = pf.levers?.price === 'premium';
  const rv = C.revenueOf(s);
  return {
    revQ: rv.q, revEst: rv.n === 0,
    list: x.list.map((c) => ({
      id: c.id, name: c.name, share: c.share, sat: c.sat, left: Math.max(0, c.end - pf.reports), disc: c.disc,
      // in €: Umsatz je Quartal (Anteil × Quartalsumsatz), Gewinn, der beim Verlust fehlt, laufender Rabatt je Quartal
      rev: Math.round(c.share * rv.q), lossE: Math.round(lossK(F) * c.share * Math.max(0, E)), discE: Math.round((c.disc ?? 0) * Math.max(0, E)),
      renew: c.renew ? { due: c.renew.due, p: { halten: Math.min(CL.keep.max, keepP(c.sat, 'halten', prem) + loyalty(F, pf)), rabatt: Math.min(CL.keep.max, keepP(c.sat, 'rabatt', prem) + loyalty(F, pf)), service: Math.min(CL.keep.max, keepP(Math.min(100, c.sat + CL.service.sat), 'service', prem) + loyalty(F, pf)) }, rabatt: CL.rabatt.margin * c.share, rabattE: Math.round(CL.rabatt.margin * c.share * Math.max(0, E)), termQ: CL.term, service: Math.round(CL.service.cost * c.share * Math.max(0, E)) } : null,
    })).sort((a, b) => b.share - a.share),
    total: totalOf(x), top: topOf(x), limit: clusterPct(F), cluster: x.cluster, risk: x.risk ?? 0, lossK: lossK(F),
    lost: x.lost.slice(0, 4), won: x.won.slice(0, 4),
  };
}
export function publicView(F, pf) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return null;
  const x = ensure(pf, F);
  // öffentlich: Namen und Anteile (Geschäftsbericht), Zufriedenheit nur grob, Verluste erst nach Meldung bzw. Zahlen
  const pending = new Set((pf.inside ?? []).filter((i) => !i.published && i.src === 'kunden').map((i) => i.text));
  return {
    list: x.list.map((c) => ({ name: c.name, share: c.share, mood: c.sat >= 70 ? 'zufrieden' : c.sat >= 45 ? 'neutral' : 'unzufrieden' })).sort((a, b) => b.share - a.share),
    top: topOf(x), limit: clusterPct(F), cluster: x.cluster,
    lost: x.lost.filter((l) => ![...pending].some((t) => t.includes(l.name))).slice(0, 3),
  };
}
export function shiftDays(pf, d) {
  const x = pf.clients;
  if (!x) return;
  for (const c of x.list ?? []) { if (Number.isFinite(c.since)) c.since += d; if (c.renew && Number.isFinite(c.renew.due)) c.renew.due += d; }
  for (const y of [...(x.lost ?? []), ...(x.won ?? [])]) if (Number.isFinite(y.day)) y.day += d;
}
/** Rivalen/Strategien: Verlängerung nach Zufriedenheit (kundenpfleger: Zusatzleistung bei großen Kunden) */
export function bot(F, pf, p, strat, tryDo) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return;
  const x = ensure(pf, F);
  for (const c of x.list.filter((y) => y.renew)) {
    const choice = strat === 'kundenpfleger' ? (c.share >= 0.08 ? 'service' : 'rabatt') : c.sat < 50 && c.share >= 0.1 ? 'rabatt' : 'halten';
    tryDo('kunden', () => act(F, p, { id: c.id, choice }));
  }
}
export function adminRow(pf) {
  const x = pf.clients;
  return x ? { n: x.list.length, top: topOf(x), cluster: !!x.cluster, lost: x.lost.length, won: x.n ?? 0 } : null;
}
export const sectorName = (sec) => SECTORS[sec]?.name ?? sec;
export { mio };
