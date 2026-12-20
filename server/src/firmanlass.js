/**
 * Vorstandsanlässe (docs/BALANCING.md, Abschnitt 36): Mindestens einmal je Woche (fünf Handelstage) legt der Alltag der
 * Firma dem Vorstand ein kleines Dilemma vor – Zulieferer in Not, Großkunde will Rabatt, Schlüsselkraft will gehen,
 * günstige Gelegenheit, Eilauftrag. Frist bis zum Abend (firmops dueEvening, 20 Uhr), sonst gilt die angegebene
 * Standardantwort. Keine Antwort ist immer die beste: Wer mehr erwarten darf, trägt mehr Streuung (Test in
 * firmanlass.test.js). Krisen (firmops openCrisis) bleiben die großen Anlässe; solange eine offen ist, ruht dieser Takt.
 * Nur menschliche Gründer – KI-Rivalen haben ihre eigene Taktik (firmbot.js).
 *
 * Wirkung in Quartalsgewinnen E: cost (Barbuchung sofort), later (Auslosung beim nächsten Quartalsbericht), level
 * (dauerhafte Änderung des Gewinnniveaus), mood (Stimmung der Belegschaft). Für den Vergleich zählt ein Prozent
 * Gewinnniveau wie LV Quartalsgewinne, ein Punkt Stimmung wie MOOD_E.
 */
import * as C from './firmops.js';
import * as P from './firmplay.js';
import * as R from './firmrules.js';
import { mio, pctS } from './firmstrat.js';
import { clamp, uid } from './util.js';
import { offRender } from './offtext/index.js';   // Wortlaut ohne Modell (Gebiet D)

export const LV = 8;          // Wert einer dauerhaften Änderung des Gewinnniveaus um 1 (in Quartalsgewinnen) für den Vergleich
export const MOOD_E = 0.004;  // Wert eines Punkts Stimmung (in Quartalsgewinnen)
export const GAP = { min: 3, p: 0.35, max: 5 };   // ab 3 Handelstagen mit p je Tag, spätestens nach 5 (einer Woche)
/**
 * Einsatz je Anlass: Die Beträge oben sind für ein Quartal von 21 Handelstagen gedacht (etwa vier Anlässe je Bericht).
 * Im Echtzeit-Kalender (63 Handelstage je Quartal) kommen dreimal so viele – deshalb schrumpft der Einsatz mit, damit die
 * Anlässe zusammen nicht mehr bewegen als die großen Hebel des Vorstands.
 */
export function stakeK(F) { return Math.min(1, 21 / Math.max(1, Number(F?.cfg?.quarterDays) || 21)); }

const CUSTOMERS = ['Nordhafen Handelshaus', 'Brenner & Lahm Logistik', 'Kessler Baumärkte', 'Auenthal Versand', 'Valmora Kliniken', 'Rheinstein Automobilzulieferer', 'Feldberg Lebensmittel'];
const SUPPLIERS = ['Gerlach Präzisionsteile', 'Morhaus Chemie', 'Steinbach Gießerei', 'Lindqvist Elektronik', 'Hollmann Verpackungen', 'Ostwind Metallbau'];

/** Arten: Text (mit {name}), Optionen, Standardantwort, Kategorie der Gewinnbrücke */
export const KINDS = {
  lieferant: {
    title: 'Zulieferer in Zahlungsnot', why: 'partner', names: SUPPLIERS, def: 'abwarten',
    text: '{name}, ein wichtiger Zulieferer, steckt in Zahlungsnot und bittet um Vorkasse für die nächsten Lieferungen. Fällt er aus, stockt die Fertigung.',
    options: [
      { id: 'vorkasse', label: 'Vorkasse leisten', short: 'Zahlt er die Vorkasse mit Aufschlag zurück, ist es ein gutes Geschäft – geht er pleite, ist das Geld weg', cost: 0.15, later: [[0.85, 0.18], [0.15, 0]] },
      { id: 'wechseln', label: 'Lieferanten wechseln', short: 'Sicher, aber der neue Lieferant ist teurer und die Umstellung kostet', cost: 0.04 },
      { id: 'abwarten', label: 'Abwarten', short: 'Kostet nichts, solange er durchhält – fällt er aus, fehlen Teile', later: [[0.3, -0.12], [0.7, 0]] },
    ],
  },
  rabatt: {
    title: 'Großkunde verlangt Rabatt', why: 'kunden', names: CUSTOMERS, def: 'nachgeben',
    text: '{name} droht, zur Konkurrenz zu gehen, wenn {firm} die Preise nicht senkt.',
    options: [
      { id: 'nachgeben', label: 'Rabatt gewähren', short: 'Der Kunde bleibt, die Marge sinkt dauerhaft ein wenig', level: -0.004 },
      { id: 'hart', label: 'Hart bleiben', short: 'Meist blufft der Kunde – geht er doch, fehlt ein spürbarer Teil des Umsatzes', later: [[0.25, 0, -0.012], [0.75, 0]] },
    ],
  },
  kraft: {
    title: 'Schlüsselkraft will gehen', why: 'personal', person: true, def: 'ziehen',
    text: '{name}, die erfahrenste Kraft in der Entwicklung, hat ein Angebot der Konkurrenz und will kündigen.',
    options: [
      { id: 'halten', label: 'Gehalt erhöhen', short: 'Teuer, aber sicher – und die Belegschaft sieht, dass Leistung zählt', cost: 0.06, mood: 2 },
      { id: 'befoerdern', label: 'Befördern und Verantwortung geben', short: 'Billiger als mehr Gehalt und kann die Abläufe verbessern – oder die Kraft geht trotzdem', cost: 0.03, level: 0.002, later: [[0.45, -0.08], [0.55, 0]] },
      { id: 'ziehen', label: 'Ziehen lassen', short: 'Kostet nichts – fehlt das Wissen, verzögert sich die Arbeit', later: [[0.45, -0.1], [0.55, 0]] },
    ],
  },
  gelegenheit: {
    title: 'Günstige Gelegenheit', why: 'projekte', names: SUPPLIERS, budget: true, def: 'nein',
    text: '{name} gibt eine Fertigungslinie samt Restbeständen ab – schnell und unter Preis, aber ohne Gewähr.',
    options: [
      { id: 'klein', label: 'Nur die Restbestände', short: 'Wenig Einsatz, kleiner, ziemlich sicherer Ertrag', cost: 0.05, later: [[0.7, 0.09], [0.3, 0]] },
      { id: 'gross', label: 'Die ganze Linie', short: 'Großer Einsatz aus dem Quartalsbudget – läuft sie, lohnt es sich deutlich, sonst ist das meiste verloren', cost: 0.2, later: [[0.6, 0.45], [0.4, 0]] },
      { id: 'nein', label: 'Verzichten', short: 'Kein Risiko, kein Ertrag' },
    ],
  },
  eilauftrag: {
    title: 'Eilauftrag mit Vertragsstrafe', why: 'kunden', names: CUSTOMERS, def: 'ablehnen',
    text: '{name} bietet einen lukrativen Eilauftrag – mit Vertragsstrafe, wenn {firm} nicht rechtzeitig liefert.',
    options: [
      { id: 'annehmen', label: 'Annehmen, mit Überstunden', short: 'Volle Marge, aber die Belegschaft murrt – wird es knapp, wird die Strafe fällig', mood: -2, later: [[0.7, 0.12], [0.3, -0.1]] },
      { id: 'leih', label: 'Annehmen, mit Leiharbeit', short: 'Kostet vorab, dafür klappt es fast immer', cost: 0.06, later: [[0.9, 0.12], [0.1, -0.1]] },
      { id: 'ablehnen', label: 'Ablehnen', short: 'Kein Risiko, kein Ertrag' },
    ],
  },
};

/** Erwartungswert und Streuung einer Option in Quartalsgewinnen (für Ansicht und Test) */
export function optionEV(o) {
  const ev = -(o.cost ?? 0) + (o.level ?? 0) * LV + (o.mood ?? 0) * MOOD_E;
  let m = 0, m2 = 0;
  for (const [p, b, k = 0] of o.later ?? []) { const v = b + k * LV; m += p * v; m2 += p * v * v; }
  return { ev: Math.round((ev + m) * 1e4) / 1e4, sd: Math.round(Math.sqrt(Math.max(0, m2 - m * m)) * 1e4) / 1e4 };
}

const human = (F, pf) => !F.g.players.get(pf.owner)?.rival;
function state(pf) {
  pf.anlass ??= { cur: null, last: null, later: [], log: [], n: 0 };
  pf.anlass.later ??= [];
  return pf.anlass;
}
const now = (F) => F.g.clock?.now?.() ?? Date.now();

/** neuen Anlass eröffnen (kind optional, sonst zufällig ohne Wiederholung des letzten) */
export function open(F, pf, kind = null) {
  const a = state(pf);
  if (a.cur) return null;
  const keys = Object.keys(KINDS).filter((k) => k !== a.lastKind);
  const k = kind && KINDS[kind] ? kind : keys[Math.floor(Math.random() * keys.length)];
  const K = KINDS[k];
  const name = K.person ? R.keyName().name : K.names[Math.floor(Math.random() * K.names.length)];
  // Lage in Worten aus der Offline-Textmaschine (nennt den Namen); feste Vorlage als Notweg
  const off = offRender(F.g, 'firmanlass', { kind: k, name, firma: pf.name, branche: pf.sector }, { key: `anlass|${pf.id}|${a.n ?? 0}` })?.text;
  const text = off?.includes(name) ? off : K.text.replaceAll('{name}', name).replaceAll('{firm}', pf.name);
  a.cur = { id: uid(3), kind: k, name, text, day: F.g.day, dueAt: C.dueEvening(F) };
  a.last = F.g.day; a.lastKind = k; a.n = (a.n ?? 0) + 1;
  const def = K.options.find((o) => o.id === K.def);
  F.tell(pf, `Vorstandsanlass: ${K.title}`, `${text} Entscheidet bis heute Abend (20 Uhr) – sonst gilt „${def.label}“.`);
  F.touch();
  return a.cur;
}

/** Optionen eines Anlasses mit Beträgen in € */
export function optionsView(F, pf, s, k) {
  const K = KINDS[k], sk = stakeK(F), E = C.qE(s) * sk;
  return K.options.map((o) => {
    const x = optionEV(o);
    return { id: o.id, label: o.label, short: o.short, def: o.id === K.def, cost: Math.round((o.cost ?? 0) * E), ev: Math.round(x.ev * E), sd: Math.round(x.sd * E), level: (o.level ?? 0) * sk, mood: Math.round((o.mood ?? 0) * sk * 10) / 10,
      later: (o.later ?? []).map(([p, b, lv = 0]) => ({ p, v: Math.round(b * E), level: lv * sk })) };
  });
}

/** Antwort des Vorstands (Spieleraktion firmAnlass) */
export function respond(F, p, o = {}) {
  const pf = F.founderFirm(p);
  const s = F.stockOf(pf);
  const a = state(pf);
  if (!a.cur) throw new Error('Gerade steht kein Vorstandsanlass an');
  if (now(F) > a.cur.dueAt) { settle(F, pf, s, null, true); throw new Error('Die Frist ist abgelaufen – es gilt die Standardantwort'); }
  settle(F, pf, s, String(o.option ?? ''), false, o);
  return F.view(p);
}
function settle(F, pf, s, optId, auto, o = {}) {
  const a = state(pf);
  const K = KINDS[a.cur.kind];
  // Paket 5: Geschäftsordnung – bei verpasster Frist gilt die Vorgabe statt der Standardantwort (Vertretung: etwas günstiger)
  const goSt = auto && F.cfg.firmGo !== false ? R.goStyle(pf.go, 'anlass') : null;
  const goId = goSt ? R.goAnlassOpt(a.cur.kind, goSt) : null;
  const rep = goId ? R.goRep(pf, a.cur.kind) : null;
  const repK = rep ? R.goRepK(R.keyPow(rep)) : 1;
  const opt = K.options.find((x) => x.id === (goId ?? (auto ? K.def : optId)));
  if (!opt) throw new Error('Bitte eine Antwort wählen');
  const sk = stakeK(F), E = C.qE(s) * sk;
  if (opt.cost) {
    const real = opt.cost * E * repK;
    const over = K.budget && !auto ? P.gate(F, pf, s, real, o) : 0;
    if (K.budget) P.spend(F, pf, s, real, 'projekte');
    C.mut(F, pf, s, () => C.book(F, pf, s, -real), K.why);
    P.charge(F, pf, s, over, K.title);
  }
  if (opt.level) C.mut(F, pf, s, () => C.level(s, opt.level * sk), K.why);
  if (opt.mood && pf.staff) pf.staff.mood = clamp((pf.staff.mood ?? 60) + opt.mood * sk, 0, 100);
  if (opt.later?.length) a.later.push({ due: (pf.reports ?? 0) + 1, kind: a.cur.kind, label: opt.label, later: opt.later, E: Math.round(E), k: sk, why: K.why });
  a.log = [{ day: F.g.day, kind: a.cur.kind, title: K.title, name: a.cur.name, choice: opt.label, auto, ...(goId ? { go: true } : {}) }, ...a.log].slice(0, 8);
  if (goId) pf.goLog = [{ day: F.g.day, cat: 'anlass', title: K.title, choice: opt.label, by: rep?.name ?? null }, ...(pf.goLog ?? [])].slice(0, 8);
  F.logDecision(pf, { kind: 'anlass', text: `${K.title} (${a.cur.name}): ${goId ? `Frist verstrichen – nach Geschäftsordnung${rep ? ` (vertreten durch ${rep.name})` : ''} ` : auto ? 'Frist verpasst – ' : ''}„${opt.label}“` });
  a.cur = null;
  F.touch();
}

/** täglich je Firma (firm.js newDay): Frist, neuer Anlass */
export function day(F, pf) {
  if (F.cfg.firmAnlass === false || !C.on(F) || pf.status === 'closed' || pf.status === 'ipo') return;
  const a = state(pf);
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  if (a.cur) { if (now(F) >= a.cur.dueAt || F.g.day > a.cur.day) settle(F, pf, s, null, true); return; }   // spätestens am nächsten Handelstag
  if (!human(F, pf) || pf.crisis) return;
  const gap = F.g.day - (a.last ?? pf.foundedDay ?? 0);
  if (gap >= GAP.max || (gap >= GAP.min && Math.random() < GAP.p)) open(F, pf);
}
/** nach jedem Quartalsbericht: fällige Folgen auslosen */
export function quarter(F, pf, s) {
  const a = pf.anlass;
  if (!a?.later?.length || !s?.fund) return;
  const due = a.later.filter((x) => x.due <= (pf.reports ?? 0));
  a.later = a.later.filter((x) => x.due > (pf.reports ?? 0));
  for (const x of due) {
    const sk = x.k ?? stakeK(F), E = C.qE(s) * sk;
    let r = Math.random(), hit = x.later[x.later.length - 1];
    for (const o of x.later) { if (r < o[0]) { hit = o; break; } r -= o[0]; }
    const [, b, lv0 = 0] = hit;
    const lv = lv0 * sk;
    if (b) C.mut(F, pf, s, () => C.book(F, pf, s, b * E), x.why);
    if (lv) C.mut(F, pf, s, () => C.level(s, lv), x.why);
    if (!b && !lv) continue;
    const tpl = b > 0 ? `Es hat sich gelohnt: ${mio(b * E)} für die Firmenkasse.` : b < 0 ? `Es ist schiefgegangen: ${mio(-b * E)} Kosten.` : `Das Gewinnniveau ändert sich um ${pctS(lv)}.`;
    const off = offRender(F.g, 'firmanlass.folge', { label: x.label, betrag: b ? mio(Math.abs(b * E)) : '', gut: b > 0, schlecht: b < 0, level: b ? '' : pctS(lv) }, { key: `folge|${pf.id}|${x.label}|${pf.reports ?? 0}` })?.text;
    F.tell(pf, `Folge der Entscheidung „${x.label}“`, off ?? tpl);
  }
}

export function view(F, pf, s) {
  if (F.cfg.firmAnlass === false || !s?.fund) return null;
  const a = state(pf);
  const cur = a.cur ? (() => { const K = KINDS[a.cur.kind]; return { id: a.cur.id, kind: a.cur.kind, title: K.title, text: a.cur.text, name: a.cur.name, dueAt: a.cur.dueAt, budget: !!K.budget, options: optionsView(F, pf, s, a.cur.kind) }; })() : null;
  return { cur, log: a.log, pending: a.later.length, n: a.n ?? 0 };
}
export function shiftDays(pf, d) {
  const a = pf.anlass;
  if (!a) return;
  if (a.cur) a.cur.day += d;
  if (Number.isFinite(a.last)) a.last += d;
  for (const x of a.log ?? []) if (Number.isFinite(x.day)) x.day += d;
}
export function actions(game, need) {
  return { firmAnlass: (p, m) => ({ firm: respond(game.firm, need(p), { option: m.option, over: m.over === true }) }) };
}
