// Meine Firma: gemeinsame Zahlenformate. Eine Skala für alle Firmenbeträge (Firmenmaßstab, Mio. €/Tsd. €) und klar
// gekennzeichnete Depot-Beträge (Einlage, Beteiligungswert, Vergütung, Nachschuss, Zeichnung) mit Umrechnungshinweis.
import { num, frac, esc, int } from './util.js';

const MINUS = '−';
/** Firmenbetrag in €: ab 50 Tsd. in Mio. €, darunter in Tsd. €, unter 1 Tsd. in € */
export function mio(x) {
  if (!Number.isFinite(x)) return '–';
  const a = Math.abs(x), s = x < 0 ? MINUS : '';
  if (a >= 50_000) return `${s}${num(a / 1e6, a >= 1e8 ? 0 : 1)} Mio. €`;
  if (a >= 1000) return `${s}${num(a / 1000, 0)} Tsd. €`;
  return `${s}${num(a, 0)} €`;
}
/** Gewinnniveau der angezeigten Firma in € je Quartal (erwarteter Quartalsgewinn, Server: firm.js levelE) */
let LEVEL_E = 0;
export const setLevelE = (x) => { LEVEL_E = Number.isFinite(x) && x > 0 ? x : 0; };
export const levelE = () => LEVEL_E;
/**
 * Wirkung „k (Anteil) des Gewinnniveaus“ als Euro-Betrag je Quartal: k × E, Prozent klein dahinter.
 * sign: mit Vorzeichen; per: Zusatz („je Quartal“); plain: ohne HTML (Rückfragen, title); E: andere Bezugsgröße.
 */
export function kEur(k, { sign = true, per = 'je Quartal', plain = false, pct: showPct = true, d = 1, E = LEVEL_E } = {}) {
  if (!Number.isFinite(k)) return '–';
  const p = `${sign ? (k > 0 ? '+' : k < 0 ? MINUS : '±') : k < 0 ? MINUS : ''}${num(Math.abs(k) * 100, d)} %`;
  if (!(E > 0)) return p;
  const x = k * E;
  const eur = sign ? (x > 0 ? `+${mio(x)}` : x < 0 ? mio(x) : '±0 €') : mio(Math.abs(x));
  const tail = showPct ? (plain ? ` (${p})` : ` <small class="muted">(${p})</small>`) : '';
  return `${eur}${per ? ` ${per}` : ''}${tail}`;
}
/** Betrag im Verhältnis zum Quartalsumsatz („0,4 % vom Quartalsumsatz“) als kleiner Zusatz, leer ohne Umsatz */
export function ofRev(v, rev) {
  if (!Number.isFinite(v) || !(rev > 0)) return '';
  const r = Math.abs(v) / rev;
  return ` <span class="muted">(${r < 0.001 ? 'unter 0,1' : num(r * 100, r < 0.1 ? 1 : 0)} % vom Quartalsumsatz)</span>`;
}
/** Firmenbetrag mit Vorzeichen (+/−) */
export const sMio = (x) => (Number.isFinite(x) ? (Math.abs(x) < 0.5 ? '±0 €' : x > 0 ? `+${mio(x)}` : mio(x)) : '–');
/** Depot-Betrag (Spielerkonto) mit Kennzeichnung */
export const dep = (x, d = 0) => (Number.isFinite(x) ? `${x < 0 ? MINUS : ''}${num(Math.abs(x), d)} Depot-€` : '–');
/** Depot-Betrag mit Gegenwert im Firmenmaßstab als Hinweis (title) */
export const depHint = (x, scale) => (Number.isFinite(x) && scale ? `<span class="dep" title="${esc(`im Firmenmaßstab 1 : ${int(scale)} etwa ${mio(x * scale)}`)}">${dep(x)}</span>` : dep(x));
/** Firmenbetrag (€ im Maßstab) in Depot-€ */
export const toDep = (x, scale) => (Number.isFinite(x) && scale ? x / scale : null);
/** Wert ≠ 0, der auf d Stellen zu 0 gerundet würde: „< 0,1 %“ statt „−0,0 %“ */
const tiny = (x, d) => x !== 0 && Math.round(Math.abs(x) * 100 * 10 ** d) === 0;
/** Prozent mit echtem Minuszeichen */
export const pct = (x, d = 1) => (Number.isFinite(x) ? (tiny(x, d) ? `< ${num(10 ** -d, d)} %` : `${x < 0 ? MINUS : ''}${num(Math.abs(x) * 100, d)} %`) : '–');
export const sPct = (x, d = 1) => (Number.isFinite(x) ? (tiny(x, d) ? `< ${num(10 ** -d, d)} %` : `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${num(Math.abs(x) * 100, d)} %`) : '–');
/**
 * Begriffe der Firmenzahlen, überall gleich (Server: src/firmzahl.js). Quartalsergebnis berichtet = GuV nach Steuern
 * (ohne Hauptbuch: bereinigt plus Buchungen); bereinigt = Basis für Konsens und Bewertung; Sondereffekte = berichtet
 * minus bereinigt; Buchungen der Steuerung = Geld aus Entscheidungen (Kasse). Umsatz laut Bericht (veröffentlicht)
 * und Umsatzerlöse gebucht (Hauptbuch) stehen bis zur Umstellung nebeneinander.
 */
export const LBL = {
  rep: 'Quartalsergebnis (berichtet)', adj: 'Bereinigtes Ergebnis', sp: 'Sondereffekte', book: 'Buchungen der Steuerung',
  rev: 'Umsatz laut Bericht', revLed: 'Umsatzerlöse gebucht', staff: 'Mitarbeitende',
};
export const pct1 = (x) => frac(x, 1);
/** Zahl mit echtem Minuszeichen */
export const n = (x, d = 2) => (Number.isFinite(x) ? `${x < 0 ? MINUS : ''}${num(Math.abs(x), d)}` : '–');
/** Auswahlliste aus Katalog {id, label, short} */
export const opts = (list, cur) => (list ?? []).map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.label)}${x.short ? ` – ${esc(x.short)}` : ''}</option>`).join('');
/** Erklärungen („So funktioniert es“, details.firm-help) ans Ende der Karte: zuerst Zahlen und Aktionen, dann das Warum */
const HELP_RE = /<details class="firm-help">[\s\S]*?<\/details>/g;
export function tidy(body) {
  const helps = [];
  const rest = String(body ?? '').replace(HELP_RE, (m) => { helps.push(m); return ''; });
  if (helps.length < 2) return helps.length ? `${rest}${helps[0]}` : rest;
  // mehrere Erklärungen mit derselben Überschrift: eine Klappe, die Absätze untereinander
  const by = new Map();
  for (const h of helps) {
    const sum = /^<details class="firm-help">(<summary>[\s\S]*?<\/summary>)/.exec(h)?.[1] ?? '';
    const inner = h.slice(`<details class="firm-help">${sum}`.length, -'</details>'.length);
    by.set(sum, `${by.get(sum) ?? ''}${inner}`);
  }
  return `${rest}${[...by].map(([sum, inner]) => `<details class="firm-help">${sum}${inner}</details>`).join('')}`;
}
/** Karte mit stabiler id (für den Abgleich beim Neuzeichnen) */
export const card = (id, title, body, { cls = '', extra = '' } = {}) => `<section class="card${cls ? ` ${cls}` : ''}" id="${esc(id)}"${extra}><h2 class="card-h">${title}</h2><div class="body">${tidy(body)}</div></section>`;
/** aufklappbarer Abschnitt wie in „Termine & Briefing“ (details.tm-fold); leer, wenn kein Inhalt */
export const fold = (summary, body, { open = false, cls = '', id = '' } = {}) => (body ? `<details class="tm-fold${cls ? ` ${cls}` : ''}"${id ? ` id="${esc(id)}"` : ''}${open ? ' open' : ''}><summary>${summary}</summary><div class="tm-fold-b">${body}</div></details>` : '');
/** Leerzustand: Bild, kurzer Satz, optional Knopf */
export const empty = (text, btn = '') => `<div class="firm-empty"><p class="muted">${esc(text)}</p>${btn}</div>`;
/** Hilfe hinter „?“ (aufklappbar, ohne Textwände) */
/**
 * Geldfluss der Kasse (firminfo.cashView: {since, now, rows, rest}) vollständig: Anfangsstand, jede gemerkte Ursache,
 * ein nicht zugeordneter Rest und der Stand heute – die Posten ergeben zusammen immer die Veränderung der Kasse.
 * reports: Zahl der bisherigen Quartalsberichte (0 → „Seit der Gründung“).
 */
export function cashRowsHtml(c, reports = 0) {
  const head = reports ? 'Seit dem letzten Bericht' : 'Seit der Gründung';
  const rows = c?.rows ?? [];
  const rest = Math.abs(c?.rest ?? 0) >= 1000 ? c.rest : 0;
  if (!rows.length && !rest) return `<p class="muted small">${head} keine Buchungen der Steuerung.</p>`;
  const row = (label, v) => `<div><dt>${esc(label)}</dt><dd class="num ${v >= 0 ? 'up' : 'down'}">${sMio(v)}</dd></div>`;
  const sum = (label, v) => (c.since != null ? `<div class="tot"><dt>${esc(label)}</dt><dd class="num">${mio(v)}</dd></div>` : '');
  return `<h3 class="small">${head}</h3><dl class="fi-cash">${sum(reports ? 'Kasse nach dem letzten Bericht' : 'Kasse bei der Gründung', c.since)}${rows.map((r) => row(r.label, r.v)).join('')}${rest ? (Number.isFinite(c.credit) && Math.abs(c.credit) >= 1000 ? `${row(c.credit >= 0 ? 'Kreditaufnahme (Verschuldungsziel)' : 'Tilgung von Krediten (Verschuldungsziel)', c.credit)}${Math.abs(rest - c.credit) >= 1000 ? row('Übrige Buchungen (keiner Ursache zugeordnet)', rest - c.credit) : ''}` : row('Übrige Buchungen (keiner Ursache zugeordnet)', rest)) : ''}${sum('Kasse heute', c.now)}</dl>`;
}

export const help = (text, label = 'So funktioniert es') => `<details class="firm-help"><summary><span class="firm-help-q" aria-hidden="true">?</span> ${esc(label)}</summary><p class="small">${text}</p></details>`;
/**
 * Paket 10: Hinweis zum Anteilswert einer nicht notierten Firma nach einer Wertminderung des Firmenwerts (Server:
 * firmacc.softStake/softPub). soft: { book, add, value, left, q }; leer, wenn nichts verteilt wird. short: ein Satz.
 */
export function softNote(soft, { short = false } = {}) {
  if (!soft || !(soft.add > 0)) return '';
  const q = int(soft.q ?? 8), left = int(soft.left ?? 0);
  if (short) return `Darin ${mio(soft.add)} Wertminderung des Firmenwerts, verteilt über ${q} Quartalsabschlüsse (noch ${left}).`;
  return `Für den Anteilswert zählt der Buchwert des Eigenkapitals ${mio(soft.book)} + noch nicht verteilte Wertminderung ${mio(soft.add)} = ${mio(soft.value)}${soft.w && soft.w < 1 ? ` (mit einem Gewicht von ${int(soft.w * 100)} %, der Rest folgt dem Marktwert)` : ''}. Bei einer nicht notierten Firma geht eine Wertminderung des Firmenwerts nicht auf einen Schlag in den Anteilswert ein, sondern je Quartalsabschluss zu einem ${q === '8' ? 'Achtel' : `${q}. Teil`} – ${left === '1' ? 'noch ein Abschluss' : `noch ${left} Abschlüsse`}, dann gilt wieder der Buchwert allein. Höchstens zählt der Buchwert vor der Wertminderung; wer einsteigt oder nachschießt, zahlt den Anteilswert je Aktie, beim Auflösen zählt der Buchwert ohne diesen Teil.`;
}
