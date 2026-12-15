// Optimistische Orders: Eine neue Order steht sofort gedimmt als „wird übermittelt …“ in den Orderlisten (Ticket, Depot).
// Nach der Antwort zeigt sie kurz ihren Ausgang (offen, ausgeführt …) bzw. „abgelehnt“ und verschwindet dann –
// die echte Order kommt mit dem nächsten Depotstand vom Server.
import { changed } from './state.js';
import { esc, int, kurs } from './util.js';

/** @type {{cid: string, symbol: string, side: string, type: string, qty: number, price?: number, trigger?: number, account: string, state: 'sending'|'ok'|'err', id?: any, note?: string}[]} */
export const pendingOrders = [];

export function addPending(o) {
  pendingOrders.unshift({ ...o, account: o.account ?? 'main', state: 'sending' });
  if (pendingOrders.length > 10) pendingOrders.length = 10;
  changed('pending');
}

/** Ausgang eintragen; die Zeile verschwindet nach kurzer Zeit (Fehler etwas später) */
export function settlePending(cid, ok, { id = null, note = '' } = {}) {
  const p = pendingOrders.find((x) => x.cid === cid);
  if (!p) return;
  Object.assign(p, { state: ok ? 'ok' : 'err', id, note });
  changed('pending');
  setTimeout(() => {
    const i = pendingOrders.indexOf(p);
    if (i >= 0) { pendingOrders.splice(i, 1); changed('pending'); }
  }, ok ? 2500 : 4500);
}

/**
 * Optimistische Zeilen für ein Konto (optional nur ein Symbol). Bereits bestätigte Orders, die der Server schon in
 * der echten Liste führt, werden nicht doppelt gezeigt.
 * @param {string} account @param {object} [portfolio] @param {string} [symbol]
 */
export function pendingFor(account, portfolio, symbol) {
  const real = new Set([...(portfolio?.orders ?? []), ...(portfolio?.cond ?? [])].map((o) => String(o.id)));
  return pendingOrders.filter((p) => p.account === (account ?? 'main') && (!symbol || p.symbol === symbol) && !(p.state === 'ok' && p.id !== null && real.has(String(p.id))));
}

const TYPE = { limit: 'Limit', market: 'Market', stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };

/** Statusbadge einer optimistischen Order */
export function pendingBadge(p) {
  if (p.state === 'sending') return '<span class="badge-s sending">wird übermittelt …</span>';
  if (p.state === 'ok') return `<span class="badge-s done">✓ ${esc(p.note || 'angenommen')}</span>`;
  return `<span class="badge-s fail" title="${esc(p.note)}">✗ abgelehnt</span>${p.note ? `<small class="block down">${esc(p.note)}</small>` : ''}`;
}

/** Eintrag für die Depot-Liste „Offene Orders“ (gleicher Aufbau wie die echten Orders in depot.js) */
export function pendingRowDepot(p) {
  return `<li class="dp-or ord-pending ${p.state === 'sending' ? '' : p.state}" aria-live="polite">
    <span class="dp-or-t"><b>${esc(p.symbol)}</b> <span class="${p.side === 'buy' ? 'up' : 'down'}">${p.side === 'buy' ? '▲ Kauf' : '▼ Verkauf'}</span> <span class="dp-or-ty">${esc(TYPE[p.type] ?? p.type)}</span></span>
    <span class="dp-or-m"><span class="num">${p.price ? `Limit ${kurs(p.price)}` : p.trigger ? `Auslöser ${kurs(p.trigger)}` : 'Market'}</span> · <span class="num">${int(p.qty)} St.</span> ${pendingBadge(p)}</span></li>`;
}
