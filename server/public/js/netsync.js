// Delta-Takt im Client (Team Netz): beim Verbindungsaufbau die Fähigkeit aushandeln, Schlüsselbilder („market“) und
// Deltas („mkd“) zum vollständigen Marktzustand zusammensetzen, bei einer Lücke ein Schlüsselbild anfordern und dem
// Server melden, ob der Tab im Hintergrund liegt (dann schickt er seltener Daten).
import { on, request } from './net.js';
import { MarketSync, MK_PROTO } from './mkdelta.js';

const sync = new MarketSync();
const books = new MarketSync(null);   // Orderbuch des gerade abonnierten Werts
let asking = 0, askingBook = 0;
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
// Der Zustand wird mit den nächsten Deltas weitergeschrieben: die Ansichten bekommen eine eigene Kopie
const copy = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const tell = (data) => request('net', data, { feedback: false }).catch(() => { /* älterer Server: volle Liste wie bisher */ });

function askKey() {
  if (Date.now() - asking < 5000) return;
  asking = Date.now();
  tell({ key: true });
}

/**
 * @param {(market: object) => void} apply Marktzustand übernehmen (app.js: applyMarket)
 * @param {(book: object) => void} [onBook] Orderbuch übernehmen (wie eine „book“-Nachricht; app.js: tradeHooks.onBook)
 */
export function initNetSync(apply, onBook) {
  on('_open', () => { sync.reset(); books.reset(); asking = 0; askingBook = 0; tell({ v: MK_PROTO, hidden: hidden() }); });
  // „book“ selbst übernimmt app.js wie bisher; hier nur den Stand für die folgenden Deltas merken
  on('book', (m) => { askingBook = 0; books.key(copy(m)); });
  on('bkd', (m) => {
    const st = books.delta(m);
    if (st) { onBook?.({ type: 'book', symbol: m.symbol, ...copy(st) }); return; }
    if (Date.now() - askingBook < 5000) return;
    askingBook = Date.now();
    tell({ bookKey: true });
  });
  on('market', (m) => { asking = 0; apply(copy(sync.key(m))); });
  on('mkd', (m) => {
    const st = sync.delta(m);
    if (st) apply(copy(st)); else askKey();
  });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => tell({ hidden: hidden() }));
}
