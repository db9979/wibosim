// Positionsgrenze für Krypto (Team Märkte): Höchstens mktCryptoMaxPct Prozent des Depotwerts dürfen als Long-Bestand in
// Kryptowährungen stecken (0 = keine Grenze). Geprüft wird beim Kauf – offene Kauforders in Krypto zählen mit – und noch
// einmal bei jeder Ausführung (ruhende Kauf-Limits, ausgelöste Stopps). Steigen die Kurse über die Grenze, muss niemand
// verkaufen; es geht nur nichts mehr dazu. Gilt für Hauptdepot, Battle-Depots und Clan-Fonds, also auch für Rivalen –
// nicht aber im Krypto-Battle, dessen Depot ohnehin nur Krypto handeln darf.
import { fmt } from './util.js';

/** Grenze als Anteil (0 = aus) */
export function cryptoCap(cfg) {
  const p = Number(cfg?.mktCryptoMaxPct ?? 25);
  return Number.isFinite(p) && p > 0 ? Math.min(1, p / 100) : 0;
}
const isCrypto = (s) => s?.kind === 'crypto';
/** Krypto-Battle-Depot (nur rund um die Uhr gehandelte Werte): dort ist Krypto der Sinn des Duells – keine Grenze */
export function cryptoBattleAcc(acc) {
  const kinds = acc?.battleId ? acc.rules?.kinds : null;
  return Array.isArray(kinds) && kinds.length > 0 && kinds.every((x) => x === 'crypto');
}

/** Long-Wert aller Krypto-Bestände eines Kontos (€) */
export function cryptoHeld(g, acc) {
  let v = 0;
  for (const [sym, pos] of Object.entries(acc.positions ?? {})) {
    if (!(pos?.qty > 0)) continue;
    const s = g.stocks.get(sym);
    if (isCrypto(s) && !s.delisted) v += pos.qty * s.last;
  }
  return v;
}

/** Offene Kauforders in Krypto (€, zum Limit bzw. zum Kurs) */
export function cryptoPending(g, acc) {
  let v = 0;
  for (const s of g.stocks.values()) {
    if (!isCrypto(s) || s.delisted) continue;
    for (const o of s.book.openOrdersOf(acc.id)) if (o.side === 'buy') v += (o.qty - o.filled) * (o.price ?? s.last);
  }
  return v;
}

/**
 * Spielraum eines Kontos: {on, pct, equity, held, pending, cap, room} (Beträge in €). room: was noch gekauft werden darf.
 */
export function cryptoRoom(g, acc) {
  const k = cryptoCap(g.cfg);
  if (!k || !acc || cryptoBattleAcc(acc)) return { on: false, pct: 0, equity: 0, held: 0, pending: 0, cap: 0, room: Infinity };
  const equity = Math.max(0, g.equity(acc));
  const held = cryptoHeld(g, acc), pending = cryptoPending(g, acc);
  const cap = k * equity;
  return { on: true, pct: k * 100, equity, held, pending, cap, room: Math.max(0, cap - held - pending) };
}

/** Höchststückzahl, die beim Preis px noch gekauft werden darf (Infinity = keine Grenze) */
export function cryptoMaxQty(g, acc, s, px) {
  if (!isCrypto(s)) return Infinity;
  const r = cryptoRoom(g, acc);
  if (!r.on) return Infinity;
  return px > 0 ? Math.max(0, Math.floor(r.room / px + 1e-9)) : 0;
}

/** Ansicht für Depot und Orderticket (Beträge gerundet) */
export function cryptoView(g, acc) {
  const r = cryptoRoom(g, acc);
  if (!r.on) return { on: false };
  const rd = (x) => Math.round(x * 100) / 100;
  return { on: true, pct: r.pct, equity: rd(r.equity), held: rd(r.held), pending: rd(r.pending), cap: rd(r.cap), room: rd(r.room) };
}

const pctTxt = (k) => `${String(Math.round(k * 10) / 10).replace('.', ',')} %`;
/** Deutsche Meldung für eine abgelehnte Order */
export function cryptoRefusal(g, acc, s, px) {
  const r = cryptoRoom(g, acc);
  const n = cryptoMaxQty(g, acc, s, px);
  const pend = r.pending > 0 ? ` und offene Kauforders über ${fmt(r.pending)} €` : '';
  const head = `Krypto-Grenze: Höchstens ${pctTxt(r.pct)} deines Depotwerts (${fmt(r.cap)} €) dürfen in Krypto stecken – du hältst schon ${fmt(r.held)} €${pend}.`;
  return n > 0 ? `${head} Erlaubt sind noch bis ${n} Stück ${s.symbol} (zu ${fmt(px)} €).` : `${head} Weitere Käufe sind erst möglich, wenn der Anteil sinkt (Verkauf oder steigender Depotwert).`;
}

/**
 * Prüfung beim Platzieren (Exchange.#checkRisk): qty = neue Long-Stückzahl (ohne Eindecken), px = erwarteter Preis.
 * Wirft eine verständliche Fehlermeldung mit der noch erlaubten Stückzahl.
 */
export function checkCryptoBuy(g, acc, s, qty, px) {
  if (!isCrypto(s) || !(qty > 0) || !cryptoCap(g.cfg) || cryptoBattleAcc(acc)) return;
  if (qty > cryptoMaxQty(g, acc, s, px)) throw new Error(cryptoRefusal(g, acc, s, px));
}

/**
 * Prüfung bei der Ausführung (Exchange.#canFill): bisher in diesem Abgleich gekaufte Stückzahl (ledQty) eingerechnet.
 * 2 % Toleranz für Kursbewegungen zwischen Annahme und Ausführung (eine Market-Order läuft durch mehrere Preisstufen).
 */
export function cryptoFillOk(g, acc, s, newLong, px, ledQty = 0) {
  if (!isCrypto(s) || !(newLong > 0) || cryptoBattleAcc(acc)) return true;
  const k = cryptoCap(g.cfg);
  if (!k) return true;
  const equity = Math.max(0, g.equity(acc));
  return cryptoHeld(g, acc) + Math.max(0, ledQty) * px + newLong * px <= k * equity * 1.02 + 1e-6;
}
