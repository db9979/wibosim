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
/** Firmenbetrag mit Vorzeichen (+/−) */
export const sMio = (x) => (Number.isFinite(x) ? (x > 0 ? `+${mio(x)}` : x < 0 ? mio(x) : '±0 €') : '–');
/** Depot-Betrag (Spielerkonto) mit Kennzeichnung */
export const dep = (x, d = 0) => (Number.isFinite(x) ? `${x < 0 ? MINUS : ''}${num(Math.abs(x), d)} Depot-€` : '–');
/** Depot-Betrag mit Gegenwert im Firmenmaßstab als Hinweis (title) */
export const depHint = (x, scale) => (Number.isFinite(x) && scale ? `<span class="dep" title="${esc(`im Firmenmaßstab 1 : ${int(scale)} etwa ${mio(x * scale)}`)}">${dep(x)}</span>` : dep(x));
/** Firmenbetrag (€ im Maßstab) in Depot-€ */
export const toDep = (x, scale) => (Number.isFinite(x) && scale ? x / scale : null);
/** Prozent mit echtem Minuszeichen */
export const pct = (x, d = 1) => (Number.isFinite(x) ? `${x < 0 ? MINUS : ''}${num(Math.abs(x) * 100, d)} %` : '–');
export const sPct = (x, d = 1) => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${num(Math.abs(x) * 100, d)} %` : '–');
export const pct1 = (x) => frac(x, 1);
/** Zahl mit echtem Minuszeichen */
export const n = (x, d = 2) => (Number.isFinite(x) ? `${x < 0 ? MINUS : ''}${num(Math.abs(x), d)}` : '–');
/** Auswahlliste aus Katalog {id, label, short} */
export const opts = (list, cur) => (list ?? []).map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.label)}${x.short ? ` – ${esc(x.short)}` : ''}</option>`).join('');
/** Karte mit stabiler id (für den Abgleich beim Neuzeichnen) */
export const card = (id, title, body, { cls = '', extra = '' } = {}) => `<section class="card${cls ? ` ${cls}` : ''}" id="${esc(id)}"${extra}><h2 class="card-h">${title}</h2><div class="body">${body}</div></section>`;
/** Leerzustand: Bild, kurzer Satz, optional Knopf */
export const empty = (text, btn = '') => `<div class="firm-empty"><p class="muted">${esc(text)}</p>${btn}</div>`;
/** Hilfe hinter „?“ (aufklappbar, ohne Textwände) */
export const help = (text, label = 'So funktioniert es') => `<details class="firm-help"><summary><span class="firm-help-q" aria-hidden="true">?</span> ${esc(label)}</summary><p class="small">${text}</p></details>`;
