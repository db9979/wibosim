// Beschlussbogen (Formular „BB-…“): Hebel der eigenen Spielerfirma zum Ankreuzen auf dem reMarkable. Vertraulich – nur
// für die Gründergruppe; Zeilen gibt es nur für Hebel, die der Spieler JETZT ändern darf (dieselben Bedingungen wie im
// Spiel: Vorstand = Gründer, Vorstandssitzung einmal je Quartal und nicht während der Zeichnungsfrist, Lohnniveau
// einmal je Quartal, Steuerung eingeschaltet; Dividende und Prognose erst nach dem Börsengang).
//
// - beschlussModel(g, p): Zeilen mit festen Stufen, dem jetzigen Wert und – aus den Tageszahlen („Wo gegensteuern?“,
//   firmdaily.js hints) – der empfohlenen Stufe mit grober Wirkung.
// - buildLevers(form, d): erkannte Kreuze → Vorschläge. Alle Hebel der Vorstandssitzung werden EIN Vorschlag (ein
//   Beschluss je Quartal), Lohn und Werbung je ein eigener. Das Kreuz beim jetzigen Wert heißt „bleibt“.
// - liveLever / executeLever: Prüfung und Ausführung NUR nach Bestätigung im Spiel – über dieselben Funktionen wie die
//   Oberfläche (firm.decide wie die Aktion firmDecide, firm.staff wie firmStaff, firm.brand wie firmBrand). Deren
//   Prüfungen gelten unverändert; scheitert eine, bleibt der Vorschlag offen.
//
// Ohne schwere Abhängigkeiten (läuft auch im PDF-Worker mit, weil formulare.js das Modell hier holt): Stufen und Namen
// stehen hier, ihre Schlüssel sind dieselben wie in firmmodel.js (PRICE, INVEST, FOCUS, DEBT, PAYOUTS, GUIDE) und
// firmrules.js (WAGES, ADS) – ein Test hält beides gleich.
import { plain, clip } from './kurier.js';

/** Hebel, Gruppe (board = Vorstandssitzung, staff = Personal, brand = Marke), feste Stufen [Wert, Beschriftung] */
export const LEVERS = Object.freeze([
  { id: 'price', group: 'board', title: 'Preisstrategie', opts: [['masse', 'Masse'], ['premium', 'Premium']] },
  { id: 'invest', group: 'board', title: 'Forschung und Investitionen', opts: [['gewinn', 'wenig'], ['normal', 'normal'], ['offensiv', 'offensiv']] },
  { id: 'focus', group: 'board', title: 'Ausrichtung', opts: [['ausgewogen', 'ausgewogen'], ['wachstum', 'Wachstum'], ['effizienz', 'Sparen']] },
  { id: 'debt', group: 'board', title: 'Verschuldungsziel (Kredit)', opts: [['netcash', 'keiner'], ['niedrig', 'wenig'], ['mittel', 'mittel'], ['hoch', 'viel']] },
  { id: 'payout', group: 'board', listed: true, title: 'Dividendenquote', opts: [['0', '0 %'], ['0.25', '25 %'], ['0.5', '50 %'], ['0.75', '75 %']] },
  { id: 'guidance', group: 'board', listed: true, title: 'Prognose für die Analysten', opts: [['vorsichtig', 'vorsichtig'], ['realistisch', 'realistisch'], ['optimistisch', 'optimistisch']] },
  { id: 'wage', group: 'staff', title: 'Lohnniveau', opts: [['niedrig', 'unter Tarif'], ['markt', 'Tarif'], ['hoch', 'über Tarif']] },
  { id: 'ads', group: 'brand', title: 'Werbebudget', opts: [['keins', 'keine'], ['wenig', 'wenig'], ['viel', 'viel']] },
]);
const BY_ID = Object.fromEntries(LEVERS.map((l) => [l.id, l]));
export const GROUP_TEXT = Object.freeze({
  board: 'Vorstandssitzung',
  staff: 'Lohnniveau',
  brand: 'Werbebudget',
});
const HEAD = {
  board: 'Vorstandssitzung · ein Beschluss je Quartal',
  ctl: 'Laufender Betrieb · wirkt sofort',
};
/**
 * „Wo gegensteuern?“ (firmdaily.js hints) → Hebel und empfohlene Stufe (aus der jetzigen). Hinweise ohne Hebel auf dem
 * Bogen (Energie, Umsatz) stehen nur in der Vorstandsmappe.
 */
export const HINT_LEVER = Object.freeze({
  forschung: ['invest', () => 'normal'],
  wachstum: ['focus', () => 'ausgewogen'],
  sparen: ['focus', () => 'effizienz'],
  werbung: ['ads', (c) => (c === 'viel' ? 'wenig' : 'keins')],
  lohn: ['wage', () => 'markt'],
  streik: ['wage', (c) => (c === 'niedrig' ? 'markt' : 'hoch')],
  zinsen: ['debt', (c) => ({ hoch: 'mittel', mittel: 'niedrig', niedrig: 'netcash' })[c] ?? null],
});

const de = (x, d = 0) => Number(x).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
/** Betrag wie in den Tageszahlen: Mio. € ab 50 Tsd., sonst Tsd. € */
export function eurShort(x) {
  const a = Math.abs(x), s = x < 0 ? '−' : '+';
  if (a >= 50_000) return `${s}${de(a / 1e6, a >= 1e8 ? 0 : 1)} Mio. €`;
  if (a >= 1000) return `${s}${de(a / 1000)} Tsd. €`;
  return `${s}${de(a)} €`;
}
const err404 = (t) => Object.assign(new Error(t), { status: 404 });
const bad = (t) => Object.assign(new Error(t), { status: 400 });
const optLabel = (lev, v) => BY_ID[lev]?.opts.find(([k]) => k === String(v))?.[1] ?? String(v);

/** jetziger Wert eines Hebels (als Text wie die Stufen) */
function current(pf, id) {
  if (id === 'wage') return pf.staff?.wage ?? 'markt';
  if (id === 'ads') return pf.brand?.ads ?? 'keins';
  const v = pf.levers?.[id];
  return v === undefined || v === null ? null : String(v);
}

/**
 * Was darf dieser Spieler gerade ändern? Dieselben Bedingungen wie firm.decide (Gründer, nicht in der Zeichnungsfrist,
 * Vorstandssitzung offen) und firmops founderOnly/staff/brand (Steuerung eingeschaltet, Lohn einmal je Quartal).
 * @returns {{pf: any, member: boolean, founder: boolean, board: string, staff: string, brand: string}} Leerer Text = erlaubt, sonst der Grund
 */
export function leverChecks(g, p) {
  const F = g.firm;
  const pf = F?.firmOf?.(p?.id) ?? null;
  const out = { pf, member: !!pf, founder: !!pf && pf.owner === p.id, board: '', staff: '', brand: '' };
  if (!pf || pf.status === 'closed') { const t = 'Du gehörst zu keiner Gründergruppe.'; return { ...out, member: false, board: t, staff: t, brand: t }; }
  const s = F.stockOf?.(pf);
  const notFounder = out.founder ? '' : 'Das darf nur der Gründer (Vorstand).';
  const ipo = pf.status === 'ipo' ? 'Während der Zeichnungsfrist tagt der Vorstand nicht.' : '';
  out.board = notFounder || ipo || (!s ? 'Firma nicht gefunden.' : '') || (F.boardOpen?.(pf) ? '' : 'Der Vorstand hat in diesem Quartal schon entschieden – nach den nächsten Quartalszahlen wieder.');
  const ctl = notFounder || ipo || (F.cfg?.firmCtlEnabled === false ? 'Diese Steuerung ist derzeit abgeschaltet.' : '') || (!s?.fund ? 'Firma nicht gefunden.' : '');
  out.staff = ctl || (pf.staff && pf.staff.changed === pf.reports ? 'Das Lohnniveau ändert sich höchstens einmal je Quartal.' : '');
  out.brand = ctl;
  return out;
}

/** Empfehlungen je Hebel aus den Tageszahlen (erste passende je Hebel) */
function recommendations(daily, pf) {
  const out = {};
  for (const h of daily?.hints ?? []) {
    const m = HINT_LEVER[h.k];
    if (!m) continue;
    const [lev, to] = m;
    if (out[lev]) continue;
    const v = to(current(pf, lev));
    if (!v || v === current(pf, lev) || !BY_ID[lev].opts.some(([k]) => k === v)) continue;
    const gain = Number.isFinite(h.gain) && h.gain > 0 ? h.gain : null;
    out[lev] = { v, l: optLabel(lev, v), gain, effect: gain ? `etwa ${eurShort(gain)} je Quartal` : '', title: clip(h.title ?? '', 70), lvl: h.lvl ?? 'hint' };
  }
  return out;
}

/**
 * Inhalt des Beschlussbogens (Zeilen nur für Hebel, die der Spieler gerade ändern darf). Wirft 404 mit Grund.
 * @returns {{head: any, rows: any[]}}
 */
export function beschlussModel(g, p) {
  const ck = leverChecks(g, p);
  if (!ck.member) throw err404('Den Beschlussbogen gibt es nur für die Gründergruppe einer eigenen Firma.');
  const pf = ck.pf;
  if (!ck.founder) throw err404('Hebel der Firma ändert nur der Gründer (Vorstand) – für dich gibt es gerade nichts anzukreuzen.');
  let daily = null;
  try { daily = g.firm.view(p)?.firm?.daily ?? null; } catch { daily = null; }
  const rec = recommendations(daily, pf);
  const listed = pf.status === 'listed';
  const rows = [];
  const add = (l, head) => {
    const cur = current(pf, l.id);
    rows.push({
      key: `r${rows.length}`, type: 'lever', lever: l.id, group: l.group, title: l.title, firmId: pf.id, symbol: pf.symbol,
      cur, curLabel: cur === null ? '–' : optLabel(l.id, cur), options: l.opts.map(([v, lb]) => ({ v, l: lb })),
      rec: rec[l.id] ?? null, ...(head ? { head } : {}),
    });
  };
  if (!ck.board) LEVERS.filter((l) => l.group === 'board' && (!l.listed || listed)).forEach((l, i) => add(l, i === 0 ? HEAD.board : null));
  let first = true;
  if (!ck.staff) { add(BY_ID.wage, HEAD.ctl); first = false; }
  if (!ck.brand) add(BY_ID.ads, first ? HEAD.ctl : null);
  if (!rows.length) throw err404(`Gerade kannst du keinen Hebel ändern: ${ck.board}`);
  return {
    head: { firm: plain(pf.name).slice(0, 60), symbol: pf.symbol, confidential: true, kicker: 'Vertraulich' },
    rows,
  };
}

// ================================================================ Vorschläge
/**
 * Vorschläge aus den Entscheidungen je Gruppe (Gruppe `<Zeile>.v`). Vorstandssitzung = ein Vorschlag (Zeile „board“).
 * @returns {Array<{row: string, type: string, values: any, open: any[], note: string}>}
 */
export function buildLevers(form, d) {
  const by = new Map();
  for (const row of form.rows ?? []) {
    if (row.type !== 'lever') continue;
    const x = d[`${row.key}.v`] ?? { state: 'leer' };
    const key = row.group === 'board' ? 'board' : row.key;
    const e = by.get(key) ?? { row: key, type: 'beschluss', values: { group: row.group, firmId: row.firmId, symbol: row.symbol, changes: {}, keep: [], cur: {}, labels: {}, titles: {} }, open: [], korr: false, any: false };
    const v = e.values;
    v.cur[row.lever] = row.cur;
    v.labels[row.lever] = Object.fromEntries(row.options.map((o) => [o.v, o.l]));
    v.titles[row.lever] = row.title;
    if (x.korr?.length) e.korr = true;
    if (x.state === 'ok') {
      e.any = true;
      if (x.value === row.cur) v.keep.push(row.lever); else v.changes[row.lever] = x.value;
    } else if (x.state === 'unklar') {
      e.any = true;
      e.open.push({ field: `lever.${row.lever}`, label: row.title, cands: (x.cands ?? []).filter((c) => v.labels[row.lever][c] !== undefined), why: x.why });
    }
    by.set(key, e);
  }
  const out = [];
  for (const e of by.values()) {
    // nichts angekreuzt oder nur „bleibt“ (Kreuz beim jetzigen Wert): kein Vorschlag
    if (!e.any || (!Object.keys(e.values.changes).length && !e.open.length)) continue;
    out.push({ row: e.row, type: e.type, values: e.values, open: e.open, note: e.korr ? 'Ausgemalte Kästchen wurden als Korrektur nicht gezählt.' : '' });
  }
  return out;
}

/** Kurztext eines Vorschlags */
export function summaryLever(prop) {
  const v = prop.values ?? {};
  const parts = Object.entries(v.changes ?? {}).map(([k, x]) => `${v.titles?.[k] ?? k}: ${v.labels?.[k]?.[x] ?? x}`);
  const open = (prop.open ?? []).length;
  return `${GROUP_TEXT[v.group] ?? 'Beschluss'} ${v.symbol ?? ''}: ${parts.join(', ') || (open ? 'Auswahl offen' : 'keine Änderung')}${parts.length && open ? ' …' : ''}`.replace(/\s+:/, ':');
}

/** offene Teile mit den Angaben des Spielers füllen (nur Stufen des Bogens); die jetzige Stufe heißt „bleibt“ */
export function resolveLever(prop, input = {}) {
  const v = structuredClone(prop.values ?? {});
  const inp = input && typeof input === 'object' ? input : {};
  for (const o of prop.open ?? []) {
    const x = inp[o.field];
    if (x === undefined || x === null || x === '') throw bad(`Bitte „${o.label}“ wählen.`);
    const lev = o.field.slice('lever.'.length);
    if (!v.labels?.[lev] || v.labels[lev][String(x)] === undefined) throw bad(`Ungültige Angabe für „${o.label}“`);
    if (String(x) === v.cur?.[lev]) { delete v.changes[lev]; v.keep = [...(v.keep ?? []), lev]; } else v.changes = { ...(v.changes ?? {}), [lev]: String(x) };
  }
  return v;
}

/** Prüfung zum Zeitpunkt der Ansicht: wer, was, ob es gerade geht (dieselben Bedingungen wie beim Ausführen) */
export function liveLever(g, p, prop) {
  const v = prop.values ?? {};
  const warn = [];
  let err = '';
  try {
    const ck = leverChecks(g, p);
    if (!ck.member || ck.pf.id !== v.firmId) err = 'Nur für die Gründergruppe dieser Firma.';
    else {
      err = ck[v.group] ?? '';
      for (const [k, x] of Object.entries(v.changes ?? {})) {
        const now = current(ck.pf, k), was = v.cur?.[k];
        if (now === x) warn.push(`${v.titles?.[k] ?? k} steht schon auf „${v.labels?.[k]?.[x] ?? x}“.`);
        else if (now !== was) warn.push(`${v.titles?.[k] ?? k} wurde seit dem Formular geändert: jetzt „${optLabel(k, now)}“.`);
      }
      if (v.group === 'board' && !err) warn.push('Die Vorstandssitzung gibt es einmal je Quartal – danach bis zu den nächsten Zahlen keine weiteren Beschlüsse.');
    }
  } catch (e) { err = String(e?.message ?? 'Nicht prüfbar').slice(0, 160); }
  return { text: summaryLever(prop), price: null, limit: null, cost: null, warn, err };
}

/**
 * Vorschlag ausführen – NUR aus der Bestätigung im Spiel. Ruft dieselben Funktionen wie die Aktionen der Oberfläche
 * (firmDecide → firm.decide, firmStaff → firm.staff, firmBrand → firm.brand); deren Prüfungen gelten. Wirft bei Fehlern.
 */
export function executeLever(g, p, prop, input = {}) {
  const v = resolveLever(prop, input);
  const pf = g.firm?.firmOf?.(p.id);
  if (!pf || pf.id !== v.firmId) throw Object.assign(new Error('Nur für die Gründergruppe dieser Firma.'), { status: 403 });
  const ch = v.changes ?? {};
  const keys = Object.keys(ch);
  if (!keys.length) throw bad('Keine Änderung angekreuzt – alles bleibt, wie es ist.');
  if (v.group === 'board') {
    const d = {};
    for (const k of keys) {
      if (BY_ID[k]?.group !== 'board') throw bad('Ungültiger Hebel');
      d[k] = k === 'payout' ? Number(ch[k]) : ch[k];
    }
    g.firm.decide(p, d);
  } else if (v.group === 'staff') {
    g.firm.staff(p, { wage: ch.wage });
  } else if (v.group === 'brand') {
    g.firm.brand(p, { ads: ch.ads });
  } else throw bad('Unbekannter Hebel');
  return { text: `Beschlossen: ${keys.map((k) => `${v.titles?.[k] ?? k} „${v.labels?.[k]?.[ch[k]] ?? ch[k]}“`).join(', ')}.`, values: v };
}
