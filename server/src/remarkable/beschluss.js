// Beschlussbogen (Formular „BB-…“): Hebel der eigenen Spielerfirma zum Ankreuzen auf dem reMarkable. Vertraulich – nur
// für die Gründergruppe; Zeilen gibt es nur für Hebel, die der Spieler JETZT ändern darf (dieselben Bedingungen wie im
// Spiel: Vorstand = Gründer, Vorstandssitzung einmal je Quartal und nicht während der Zeichnungsfrist, Lohnniveau
// einmal je Quartal, Steuerung eingeschaltet; Dividende, Prognose und Kapitalmaßnahme erst nach dem Börsengang;
// Absicherung nur, solange sie in die Grenzen je Instrument und die höchstens sechs offenen passt; Umbau und
// Nachhaltigkeitsbericht je einmal im Quartal und nur mit eingeschaltetem Verantwortungs-Rating).
//
// - beschlussModel(g, p): Zeilen mit festen Stufen, dem jetzigen Wert und – aus den Tageszahlen („Wo gegensteuern?“,
//   firmdaily.js hints) – der empfohlenen Stufe mit grober Wirkung.
// - buildLevers(form, d): erkannte Kreuze → Vorschläge. Alle Hebel der Vorstandssitzung werden EIN Vorschlag (ein
//   Beschluss je Quartal, dazu die Kapitalmaßnahme), Lohn, Werbung, jede Absicherung und die Verantwortung (Umbau und
//   Bericht zusammen) je ein eigener. Das Kreuz beim jetzigen Wert heißt „bleibt“ (bei Kapital, Absicherung und
//   Verantwortung: „keine“).
// - liveLever / executeLever: Prüfung und Ausführung NUR nach Bestätigung im Spiel – über dieselben Funktionen wie die
//   Oberfläche (firm.decide wie die Aktion firmDecide – auch die Kapitalmaßnahme –, firm.staff wie firmStaff,
//   firm.brand wie firmBrand, firm.hedge wie firmHedge, firm.esg wie firmEsg). Deren Prüfungen gelten unverändert;
//   scheitert eine, bleibt der Vorschlag offen.
//
// Ohne schwere Abhängigkeiten (läuft auch im PDF-Worker mit, weil formulare.js das Modell hier holt): Stufen und Namen
// stehen hier, ihre Schlüssel sind dieselben wie in firmmodel.js (PRICE, INVEST, FOCUS, DEBT, PAYOUTS, GUIDE, CAPITAL),
// firmrules.js (WAGES, ADS, HEDGE, HEDGE_FEE) und firmesg.js (ESG.umbau) – ein Test hält das gleich. Bezugsgrößen,
// offene Absicherungen, Grenzen und Kosten des Umbaus kommen aus der Firmenansicht (firm.view), nicht aus den Regeln.
import { plain, clip } from './kurier.js';

/**
 * Hebel, Gruppe (board = Vorstandssitzung, staff = Personal, brand = Marke, hedge = Absicherung, esg = Verantwortung),
 * feste Stufen [Wert, Beschriftung]. „keine“ heißt bei Kapital, Absicherung und Verantwortung: nichts Neues.
 */
export const LEVERS = Object.freeze([
  { id: 'price', group: 'board', title: 'Preisstrategie', opts: [['masse', 'Masse'], ['premium', 'Premium']] },
  { id: 'invest', group: 'board', title: 'Forschung und Investitionen', opts: [['gewinn', 'wenig'], ['normal', 'normal'], ['offensiv', 'offensiv']] },
  { id: 'focus', group: 'board', title: 'Ausrichtung', opts: [['ausgewogen', 'ausgewogen'], ['wachstum', 'Wachstum'], ['effizienz', 'Sparen']] },
  { id: 'debt', group: 'board', title: 'Verschuldungsziel (Kredit)', opts: [['netcash', 'keiner'], ['niedrig', 'wenig'], ['mittel', 'mittel'], ['hoch', 'viel']] },
  { id: 'payout', group: 'board', listed: true, title: 'Dividendenquote', opts: [['0', '0 %'], ['0.25', '25 %'], ['0.5', '50 %'], ['0.75', '75 %']] },
  { id: 'guidance', group: 'board', listed: true, title: 'Prognose für die Analysten', opts: [['vorsichtig', 'vorsichtig'], ['realistisch', 'realistisch'], ['optimistisch', 'optimistisch']] },
  { id: 'capital', group: 'board', listed: true, none: 'keine', title: 'Kapitalmaßnahme', opts: [['keine', 'keine'], ['rueckkauf', 'Aktienrückkauf'], ['kapitalerhoehung', 'Kapitalerhöhung']],
    sub: 'Rückkauf kostet Firmenkasse · Erhöhung verwässert, stärkt die Bilanz' },
  { id: 'wage', group: 'staff', title: 'Lohnniveau', opts: [['niedrig', 'unter Tarif'], ['markt', 'Tarif'], ['hoch', 'über Tarif']] },
  { id: 'ads', group: 'brand', title: 'Werbebudget', opts: [['keins', 'keine'], ['wenig', 'wenig'], ['viel', 'viel']] },
  // je Instrument eine Zeile (Titel aus HEDGE_LABEL); Umfang als Anteil der Bezugsgröße, gegen steigende Preise
  { id: 'hedge', group: 'hedge', none: 'keine', title: 'Absicherung', opts: [['keine', 'keine'], ['0.25', '25 %'], ['0.5', '50 %'], ['1', '100 %']] },
  { id: 'umbau', group: 'esg', none: 'keine', title: 'Nachhaltiger Umbau', opts: [['keine', 'keiner'], ['klein', 'kleiner'], ['gross', 'großer']] },
  { id: 'bericht', group: 'esg', none: 'keine', title: 'Nachhaltigkeitsbericht', opts: [['keine', 'keiner'], ['sachlich', 'sachlich'], ['offensiv', 'offensiv']],
    sub: 'sachlich: glaubwürdiger · offensiv: besseres Bild, kann auffliegen' },
]);
/** Instrumente der Absicherung (Schlüssel wie firmrules.js HEDGE) und Laufzeit auf dem Bogen */
export const HEDGE_LABEL = Object.freeze({ strom: 'Strom', gas: 'Erdgas', oel: 'Rohöl', usd: 'US-Dollar' });
export const HEDGE_QUARTERS = 2;
/** Bankgebühr je Quartal Laufzeit (Anteil am Nennwert) – wie firmrules.js HEDGE_FEE */
export const HEDGE_FEE = 0.012;
/** höchstens so viele Absicherungen auf einem Bogen (die mit der größten Bezugsgröße) und offen je Firma (firmops) */
export const HEDGE_ROWS = 2, HEDGE_OPEN_MAX = 6;
const BY_ID = Object.fromEntries(LEVERS.map((l) => [l.id, l]));
export const GROUP_TEXT = Object.freeze({
  board: 'Vorstandssitzung',
  staff: 'Lohnniveau',
  brand: 'Werbebudget',
  hedge: 'Absicherung',
  esg: 'Verantwortung',
});
const HEAD = {
  board: 'Vorstandssitzung · alle Kreuze zusammen ein Beschluss je Quartal',
  ctl: 'Laufender Betrieb · wirkt sofort',
  hedge: `Energie und Rohstoffe absichern · gegen steigende Preise, ${HEDGE_QUARTERS} Quartale`,
  esg: 'Verantwortung · Umbau und Bericht je einmal im Quartal',
};
/**
 * „Wo gegensteuern?“ (firmdaily.js hints) → Hebel und empfohlene Stufe (aus der jetzigen). Energie: Absicherung des
 * Instruments mit dem größten Energieanteil (50 % bzw. die größte Stufe, die noch passt) und – in HINT_MORE – der
 * kleine Umbau mit der Wirkung aus dem Hinweis. Hinweise ohne Hebel auf dem Bogen (Umsatz) stehen nur in der
 * Vorstandsmappe.
 */
export const HINT_LEVER = Object.freeze({
  forschung: ['invest', () => 'normal'],
  wachstum: ['focus', () => 'ausgewogen'],
  sparen: ['focus', () => 'effizienz'],
  werbung: ['ads', (c) => (c === 'viel' ? 'wenig' : 'keins')],
  lohn: ['wage', () => 'markt'],
  streik: ['wage', (c) => (c === 'niedrig' ? 'markt' : 'hoch')],
  zinsen: ['debt', (c) => ({ hoch: 'mittel', mittel: 'niedrig', niedrig: 'netcash' })[c] ?? null],
  energie: ['hedge', () => '0.5'],
});
/** weitere Hebel zu einem Hinweis (nach HINT_LEVER) */
export const HINT_MORE = Object.freeze({
  energie: [['umbau', () => 'klein']],
});
/** Hebel ohne eigene Wirkung im Hinweis (die Wirkung des Hinweises gehört zu einem anderen Hebel) */
const REC_EFFECT = { hedge: `Terminpreis für ${HEDGE_QUARTERS} Quartale fest` };

const de = (x, d = 0) => Number(x).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
/** Betrag wie in den Tageszahlen: Mio. € ab 50 Tsd., sonst Tsd. € */
export function eurShort(x) {
  const a = Math.abs(x), s = x < 0 ? '−' : '+';
  if (a >= 50_000) return `${s}${de(a / 1e6, a >= 1e8 ? 0 : 1)} Mio. €`;
  if (a >= 1000) return `${s}${de(a / 1000)} Tsd. €`;
  return `${s}${de(a)} €`;
}
/** Betrag ohne Vorzeichen */
const money = (x) => eurShort(Math.abs(x)).slice(1);
const pct = (x) => `${de(x * 100)} %`;
const err404 = (t) => Object.assign(new Error(t), { status: 404 });
const bad = (t) => Object.assign(new Error(t), { status: 400 });
const optLabel = (lev, v) => BY_ID[lev]?.opts.find(([k]) => k === String(v))?.[1] ?? String(v);
/** ganze Euro mit Tausenderpunkt („12.345 €“) – für Beträge, die genau so gebucht werden */
const euro = (x) => `${de(Math.round(x))} €`;

/**
 * Bankgebühr einer Absicherung aus der Firmenansicht (ctl: exposure, hedgeFeeK) – dieselbe Rechnung wie
 * firmops.js hedgeQuote, also genau der Betrag, der beim Abschluss gebucht wird (ein Test hält das gleich).
 */
export function hedgeFee(ctl, inst, frac, quarters = HEDGE_QUARTERS) {
  const expo = Number(ctl?.exposure?.[inst]) || 0;
  const k = Number.isFinite(ctl?.hedgeFeeK) ? ctl.hedgeFeeK : 1;
  const rate = Number.isFinite(ctl?.hedgeFee) ? ctl.hedgeFee : HEDGE_FEE;
  return Math.round(rate * quarters * Number(frac) * expo * k);
}
/** Grenze je Instrument (Anteil der Bezugsgröße) aus der Firmenansicht */
const maxKOf = (ctl) => (Number.isFinite(ctl?.hedgeMaxK) ? ctl.hedgeMaxK : 1.5);

/** jetziger Wert eines Hebels (als Text wie die Stufen) */
function current(pf, id) {
  if (BY_ID[id]?.none) return BY_ID[id].none;   // Kapital, Absicherung, Verantwortung: „keine“ = nichts Neues
  if (id === 'wage') return pf.staff?.wage ?? 'markt';
  if (id === 'ads') return pf.brand?.ads ?? 'keins';
  const v = pf.levers?.[id];
  return v === undefined || v === null ? null : String(v);
}

/**
 * Was darf dieser Spieler gerade ändern? Dieselben Bedingungen wie firm.decide (Gründer, nicht in der Zeichnungsfrist,
 * Vorstandssitzung offen) und firmops founderOnly/staff/brand/hedge (Steuerung eingeschaltet, Lohn einmal je Quartal),
 * firmesg act (Verantwortungs-Rating eingeschaltet). Grenzen je Zeile (Absicherung, Umbau, Bericht) prüft das Modell.
 * @returns {{pf: any, member: boolean, founder: boolean, board: string, staff: string, brand: string, hedge: string, esg: string}} Leerer Text = erlaubt, sonst der Grund
 */
export function leverChecks(g, p) {
  const F = g.firm;
  const pf = F?.firmOf?.(p?.id) ?? null;
  const out = { pf, member: !!pf, founder: !!pf && pf.owner === p.id, board: '', staff: '', brand: '', hedge: '', esg: '' };
  if (!pf || pf.status === 'closed') { const t = 'Du gehörst zu keiner Gründergruppe.'; return { ...out, member: false, board: t, staff: t, brand: t, hedge: t, esg: t }; }
  const s = F.stockOf?.(pf);
  const notFounder = out.founder ? '' : 'Das darf nur der Gründer (Vorstand).';
  const ipo = pf.status === 'ipo' ? 'Während der Zeichnungsfrist tagt der Vorstand nicht.' : '';
  out.board = notFounder || ipo || (!s ? 'Firma nicht gefunden.' : '') || (F.boardOpen?.(pf) ? '' : 'Der Vorstand hat in diesem Quartal schon entschieden – nach den nächsten Quartalszahlen wieder.');
  const ctl = notFounder || ipo || (F.cfg?.firmCtlEnabled === false ? 'Diese Steuerung ist derzeit abgeschaltet.' : '') || (!s?.fund ? 'Firma nicht gefunden.' : '');
  out.staff = ctl || (pf.staff && pf.staff.changed === pf.reports ? 'Das Lohnniveau ändert sich höchstens einmal je Quartal.' : '');
  out.brand = ctl;
  out.hedge = ctl;
  out.esg = ctl || (F.cfg?.firmEsg === false ? 'Das Verantwortungs-Rating ist derzeit abgeschaltet.' : '');
  return out;
}

/** Empfehlungen je Hebel aus den Tageszahlen (erste passende je Hebel) */
function recommendations(daily, pf) {
  const out = {};
  for (const h of daily?.hints ?? []) {
    for (const [lev, to] of [HINT_LEVER[h.k], ...(HINT_MORE[h.k] ?? [])].filter(Boolean)) {
      if (out[lev]) continue;
      const v = to(current(pf, lev));
      if (!v || v === current(pf, lev) || !BY_ID[lev].opts.some(([k]) => k === v)) continue;
      const gain = !REC_EFFECT[lev] && Number.isFinite(h.gain) && h.gain > 0 ? h.gain : null;
      out[lev] = { v, l: optLabel(lev, v), gain, effect: REC_EFFECT[lev] ?? (gain ? `etwa ${eurShort(gain)} je Quartal` : ''), title: clip(h.title ?? '', 70), lvl: h.lvl ?? 'hint' };
    }
  }
  return out;
}

/**
 * Zeilen der Absicherung: Instrumente mit eigenem Bedarf (nicht nur Mindestgröße), größte Bezugsgröße zuerst, höchstens
 * HEDGE_ROWS. Nur Stufen, die neben den offenen Absicherungen noch in die Grenze je Instrument passen; keine Zeile ohne
 * passende Stufe oder bei sechs offenen Absicherungen. ctl: Firmenansicht (firmops view).
 */
function hedgeRows(ctl) {
  if (!ctl?.exposure) return [];
  const open = ctl.hedges ?? [];
  // nur so viele Zeilen, wie neben den offenen noch Absicherungen erlaubt sind – zwei Kreuze auf einem Bogen können
  // die Grenze von sechs offenen so nicht gemeinsam überschreiten
  const left = HEDGE_OPEN_MAX - open.length;
  if (left <= 0) return [];
  const maxK = maxKOf(ctl);
  const min = new Set(ctl.exposureMin ?? []);
  return Object.keys(HEDGE_LABEL)
    .filter((k) => !min.has(k) && ctl.exposure[k] > 0)
    .sort((a, b) => ctl.exposure[b] - ctl.exposure[a])
    .map((inst) => {
      const used = open.filter((h) => h.inst === inst).reduce((a, h) => a + h.frac, 0);
      const opts = BY_ID.hedge.opts.filter(([v]) => v === 'keine' || used + Number(v) <= maxK + 1e-9);
      return { inst, used, opts, expo: ctl.exposure[inst] };
    })
    .filter((x) => x.opts.length > 1)
    .slice(0, Math.min(HEDGE_ROWS, left));
}

/** Unterzeile einer Absicherung (zwei Zeilen): Bezugsgröße, darunter die genaue Bankgebühr je Stufe (Stand Bogen, ganze Euro) */
function hedgeSub(ctl, x) {
  const fees = x.opts.filter(([v]) => v !== 'keine').map(([v, l]) => `${l} ${euro(hedgeFee(ctl, x.inst, Number(v)))}`);
  return `Bezugsgröße (100 %): ${money(x.expo)}\nGebühr für ${HEDGE_QUARTERS} Quartale: ${fees.join(' · ')}`;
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
  let fv = null;
  try { fv = g.firm.view(p)?.firm ?? null; } catch { fv = null; }
  const rec = recommendations(fv?.daily ?? null, pf);
  const listed = pf.status === 'listed';
  const rows = [];
  const add = (l, head, x = {}) => {
    const cur = current(pf, l.id);
    const opts = x.opts ?? l.opts;
    const r = x.rec !== undefined ? x.rec : rec[l.id] ?? null;
    rows.push({
      key: `r${rows.length}`, type: 'lever', lever: l.id, group: l.group, title: x.title ?? l.title, firmId: pf.id, symbol: pf.symbol,
      cur, curLabel: x.curLabel ?? (cur === null ? '–' : optLabel(l.id, cur)), options: opts.map(([v, lb]) => ({ v, l: lb })),
      rec: r && opts.some(([v]) => v === r.v) ? r : null, ...(x.sub || l.sub ? { sub: x.sub ?? l.sub } : {}), ...(x.inst ? { inst: x.inst } : {}), ...(head ? { head } : {}),
    });
  };
  if (!ck.board) LEVERS.filter((l) => l.group === 'board' && (!l.listed || listed)).forEach((l, i) => add(l, i === 0 ? HEAD.board : null));
  let first = true;
  if (!ck.staff) { add(BY_ID.wage, HEAD.ctl); first = false; }
  if (!ck.brand) add(BY_ID.ads, first ? HEAD.ctl : null);
  // Absicherung (firmops hedge): Bezugsgröße, offene Absicherungen und Grenze aus der Firmenansicht
  if (!ck.hedge) {
    const hr = hedgeRows(fv?.ctl);
    // Empfehlung „Energie“ nur beim Energie-Instrument mit der größten Bezugsgröße: 50 % bzw. die größte passende Stufe
    const recInst = rec.hedge ? hr.find((x) => x.inst !== 'usd')?.inst : null;
    hr.forEach((x, i) => {
      let r = null;
      if (x.inst === recInst) {
        const fit = x.opts.filter(([v]) => v !== 'keine' && Number(v) <= Number(rec.hedge.v));
        const v = (fit.at(-1) ?? x.opts.at(-1))[0];
        r = { ...rec.hedge, v, l: optLabel('hedge', v) };
      }
      add(BY_ID.hedge, i === 0 ? HEAD.hedge : null, {
        title: `${HEDGE_LABEL[x.inst]} absichern`, inst: x.inst, opts: x.opts, rec: r,
        curLabel: x.used > 0 ? `${pct(x.used)} abgesichert` : 'nicht abgesichert',
        sub: hedgeSub(fv.ctl, x),
      });
    });
  }
  // Verantwortung (firmesg act): Umbau und Bericht je einmal im Quartal
  const esg = fv?.plus?.esg;
  if (!ck.esg && esg?.on) {
    let head = HEAD.esg;
    if (!esg.umbauDone) {
      const cost = Object.fromEntries((esg.umbau ?? []).map((u) => [u.id, u.cost]));
      add(BY_ID.umbau, head, { sub: `einmalig aus dem Quartalsbudget: kleiner etwa ${money(cost.klein ?? 0)}, großer etwa ${money(cost.gross ?? 0)}` });
      head = null;
    }
    if (!esg.reportDone) add(BY_ID.bericht, head, { curLabel: `Rating ${esg.letter ?? '–'}` });
  }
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
    // ein Vorschlag je Vorstandssitzung (mit Kapitalmaßnahme) und je Verantwortung (Umbau und Bericht), sonst je Zeile
    const key = row.group === 'board' || row.group === 'esg' ? row.group : row.key;
    const e = by.get(key) ?? { row: key, type: 'beschluss', values: { group: row.group, firmId: row.firmId, symbol: row.symbol, ...(row.inst ? { inst: row.inst } : {}), changes: {}, keep: [], cur: {}, labels: {}, titles: {} }, open: [], korr: false, any: false };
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

/**
 * Absicherung zum Zeitpunkt der Ansicht: genaue Gebühr und die Grenzen (je Instrument höchstens hedgeMaxK der
 * Bezugsgröße, höchstens sechs offene) – gezählt werden die offenen Absicherungen UND frühere, noch offene Vorschläge
 * (ahead: deren values, ältester zuerst). So können mehrere Vorschläge zusammen die Grenze nicht überschreiten: der
 * spätere wird mit Grund abgelehnt; wird der frühere verworfen, passt er wieder.
 * @returns {{fee: number|null, err: string, warn: string[]}}
 */
export function hedgeCheck(ctl, v, ahead = []) {
  const inst = v.inst, frac = Number(v.changes?.hedge);
  if (!ctl || !HEDGE_LABEL[inst] || !(frac > 0)) return { fee: null, err: '', warn: [] };
  const open = ctl.hedges ?? [];
  const maxK = maxKOf(ctl);
  const max = Number.isFinite(ctl.hedgeOpenMax) ? ctl.hedgeOpenMax : HEDGE_OPEN_MAX;
  const fee = hedgeFee(ctl, inst, frac);
  const name = HEDGE_LABEL[inst];
  const used = open.filter((h) => h.inst === inst).reduce((a, h) => a + h.frac, 0);
  const prev = ahead.filter((a) => Number(a?.changes?.hedge) > 0);
  const prevSame = prev.filter((a) => a.inst === inst).reduce((a, x) => a + Number(x.changes.hedge), 0);
  const fits = (base) => BY_ID.hedge.opts.filter(([o]) => o !== 'keine' && base + Number(o) <= maxK + 1e-9).map(([, l]) => l);
  let err = '';
  if (open.length >= max) err = `Es sind schon ${max} Absicherungen offen (höchstens ${max}) – eine neue geht erst, wenn eine fällig ist.`;
  else if (open.length + prev.length >= max) err = `Zusammen mit ${prev.length === 1 ? 'einem früheren, noch offenen Vorschlag' : `${prev.length} früheren, noch offenen Vorschlägen`} wären es mehr als ${max} offene Absicherungen. Bitte erst über ${prev.length === 1 ? 'diesen' : 'diese'} entscheiden oder diesen Vorschlag verwerfen.`;
  else if (used + frac > maxK + 1e-9) {
    const f = fits(used);
    err = `${name}: höchstens ${pct(maxK)} der Bezugsgröße – offen sind schon ${pct(used)}, mit ${pct(frac)} wären es ${pct(used + frac)}.${f.length ? ` Passen würden noch ${f.join(' oder ')} – bitte verwerfen und neu ankreuzen.` : ''}`;
  } else if (used + prevSame + frac > maxK + 1e-9) {
    const f = fits(used + prevSame);
    err = `${name}: zusammen mit ${pct(prevSame)} aus einem früheren, noch offenen Vorschlag${used > 0 ? ` und ${pct(used)} offen` : ''} wären es ${pct(used + prevSame + frac)} – höchstens ${pct(maxK)} der Bezugsgröße.${f.length ? ` Passen würden noch ${f.join(' oder ')}.` : ''} Bitte einen der Vorschläge verwerfen.`;
  }
  const disc = Number.isFinite(ctl.hedgeFeeK) && ctl.hedgeFeeK < 1 - 1e-9 ? `, mit Finanzvorstand ${Number(((1 - ctl.hedgeFeeK) * 100).toFixed(1)).toLocaleString('de-DE')} % günstiger` : '';
  const warn = err ? [] : [`Bankgebühr ${euro(fee)} (${de(HEDGE_FEE * 100, 1)} % des Nennwerts ${euro(frac * (ctl.exposure?.[inst] ?? 0))} je Quartal, ${HEDGE_QUARTERS} Quartale${disc}) wird sofort gebucht; abgerechnet wird bei Fälligkeit.`];
  return { fee, err, warn };
}

/** Prüfung zum Zeitpunkt der Ansicht: wer, was, ob es gerade geht (dieselben Bedingungen wie beim Ausführen) */
export function liveLever(g, p, prop, ctx = {}) {
  const v = prop.values ?? {};
  const warn = [];
  let err = '', cost = null;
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
      if (v.group === 'hedge' && !err) {
        let ctl = null;
        try { ctl = g.firm.view(p)?.firm?.ctl ?? null; } catch { ctl = null; }
        const h = hedgeCheck(ctl, v, ctx.ahead ?? []);
        if (h.err) err = h.err;
        else if (h.fee !== null) { cost = h.fee; warn.push(...h.warn); }
        else warn.push(`Die Bankgebühr (${de(HEDGE_FEE * 100, 1)} % des Nennwerts je Quartal, ${HEDGE_QUARTERS} Quartale) wird sofort gebucht; abgerechnet wird bei Fälligkeit.`);
      }
      if (v.group === 'esg' && !err && v.changes?.umbau) warn.push('Der Umbau wird aus dem Quartalsbudget bezahlt; reicht es nicht, wird nicht überzogen – dann bitte im Spiel entscheiden.');
    }
  } catch (e) { err = String(e?.message ?? 'Nicht prüfbar').slice(0, 160); }
  return { text: summaryLever(prop), price: null, limit: null, cost, ...(cost !== null ? { costLabel: 'Bankgebühr', exact: true } : {}), warn, err };
}

/**
 * Vorschlag ausführen – NUR aus der Bestätigung im Spiel. Ruft dieselben Funktionen wie die Aktionen der Oberfläche
 * (firmDecide → firm.decide, firmStaff → firm.staff, firmBrand → firm.brand, firmHedge → firm.hedge, firmEsg → firm.esg);
 * deren Prüfungen gelten. Wirft bei Fehlern. Das Quartalsbudget wird vom Bogen aus nie überzogen (over: false).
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
    g.firm.decide(p, d);   // capital wie die Aktion firmDecide („keine“ = keine Kapitalmaßnahme)
  } else if (v.group === 'staff') {
    g.firm.staff(p, { wage: ch.wage });
  } else if (v.group === 'brand') {
    g.firm.brand(p, { ads: ch.ads });
  } else if (v.group === 'hedge') {
    if (!HEDGE_LABEL[v.inst] || !BY_ID.hedge.opts.some(([x]) => x !== 'keine' && x === ch.hedge)) throw bad('Ungültige Absicherung');
    g.firm.hedge(p, { inst: v.inst, side: 'long', frac: Number(ch.hedge), quarters: HEDGE_QUARTERS });
  } else if (v.group === 'esg') {
    for (const k of keys) if (!['umbau', 'bericht'].includes(k) || ch[k] === 'keine') throw bad('Ungültiger Hebel');
    // beide Teile: den Bericht vorher prüfen, damit nicht nur der Umbau gebucht wird (gleicher Wortlaut wie firmesg)
    if (ch.umbau && ch.bericht && pf.esg?.reportQ === pf.reports) throw new Error('Höchstens ein Nachhaltigkeitsbericht je Quartal');
    if (ch.umbau) g.firm.esg(p, { op: 'umbau', size: ch.umbau, over: false });
    if (ch.bericht) g.firm.esg(p, { op: 'bericht', tone: ch.bericht });
  } else throw bad('Unbekannter Hebel');
  return { text: `Beschlossen: ${keys.map((k) => `${v.titles?.[k] ?? k} „${v.labels?.[k]?.[ch[k]] ?? ch[k]}“`).join(', ')}.`, values: v };
}
