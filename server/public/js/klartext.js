// Klartext im Orderticket (reine Rechnung, ohne DOM): Was passiert mit dieser Order – als feste Zeilen (Ausführung,
// Kosten/Erlös, Danach), damit die Box bei Kursänderungen nicht umbricht und springt. Würde die Order abgelehnt
// (Limit außerhalb der Spanne, Krypto-Grenze, Höchststückzahl des Market Makers …) oder im Abend-/Wochenendhandel
// nicht ausgeführt, zeigt die Box das statt Kosten und Bestand danach. Dazu die Klartexte leerer Listen der
// Aktienseite (Orderfluss Vortag, Umsätze).
import { esc, num, int, eur, kurs } from './util.js';

/**
 * Krypto-Grenze: wie viele Stück dürfen noch gekauft werden? null, wenn keine Grenze gilt.
 * @param {any} t Ticker @param {any} p aktives Depot (p.crypto vom Server) @param {number} px erwarteter Preis
 */
export function cryptoRoom(t, p, px) {
  const c = p?.crypto;
  if (t?.kind !== 'crypto' || !c?.on) return null;
  const price = px > 0 ? px : (t.ask ?? t.last);
  return price > 0 ? Math.max(0, Math.floor(c.room / price + 1e-9)) : 0;
}

/**
 * Zeilen des Klartexts.
 * @param {object} a
 * @param {any} a.t Ticker  @param {string} a.sym Kürzel  @param {'buy'|'sell'} a.side  @param {string} a.type Ordertyp
 * @param {number} a.qty  @param {number|null} a.px erwarteter Preis  @param {number|null} a.notional  @param {number|null} a.fee
 * @param {number} a.pos Bestand  @param {any} a.p aktives Depot  @param {boolean} a.cond bedingte Order
 * @param {{fills: boolean, price: number|null, quote: number|null}|null} a.eve Abend-/Wochenendhandel: eveFill(); sonst null
 * @param {string|null} [a.reject] Grund, aus dem die Order abgelehnt würde (kurz), sonst null
 * @param {{trig?: number|null, trail?: number|null, lim?: number|null}} [a.vals] Eingaben Auslöser/Abstand/Limit
 * @param {string} [a.amt] Menge in Klartext („10 MWh Gas“)  @param {{amount: number, gain: number}|null} [a.tax] Steuerschätzung
 * @returns {{rows: [string, string, boolean?][], state: 'ok'|'reject'|'nofill'}} rows: [Bezeichnung, HTML, umbrechen]
 */
export function klartextRows({ t, sym, side, type, qty, px, notional, fee, pos, p, cond, eve = null, reject = null, vals = {}, amt = '', tax = null }) {
  const buy = side === 'buy';
  const n = (x) => `<b class="num">${x}</b>`;
  const rows = [[buy ? 'Du kaufst' : 'Du verkaufst', `${n(int(qty))} × ${esc(sym)}${amt ? ` <span class="muted">(= ${esc(amt)})</span>` : ''}`]];
  if (reject) {
    rows.push(['Ausführung', `<span class="warn">keine – die Order würde abgelehnt</span>`, true], ['Grund', esc(reject), true]);
    return { rows, state: 'reject' };
  }
  if (eve && !eve.fills) {
    rows.push(['Ausführung', `<span class="warn">keine – ${buy ? 'Brief' : 'Geld'} ${n(`${kurs(eve.quote)} €`)} ${buy ? 'über' : 'unter'} deinem Limit</span>`, true],
      ['Ergebnis', 'Der Market Maker nimmt die Order nicht an – Depot und Kaufkraft bleiben unverändert.', true]);
    return { rows, state: 'nofill' };
  }
  let how;
  if (eve) how = `sofort, ca. ${n(`${kurs(eve.price)} €`)}`;
  else if (cond) {
    const trig = type === 'trailing' ? `${num(vals.trail ?? 5)} % Abstand` : `Auslöser ${kurs(vals.trig)} €`;
    how = `ab ${trig}, dann ${type === 'stoplimit' ? `Limit ${kurs(vals.lim)} €` : 'bestens'}`;
  } else if (t.status !== 'continuous') how = type === 'market' ? 'in der nächsten Auktion' : `nächste Auktion, Limit ${n(`${kurs(px)} €`)}`;
  else if (type === 'market') how = `sofort, ca. ${n(`${kurs(px)} €`)}`;
  else {
    const now = buy ? t.ask > 0 && px >= t.ask : t.bid > 0 && px <= t.bid;
    how = now ? `sofort, ${buy ? 'max.' : 'min.'} ${n(`${kurs(px)} €`)}` : `wartet im Buch, Limit ${n(`${kurs(px)} €`)}`;
  }
  rows.push(['Ausführung', how]);
  const shortQty = buy ? 0 : Math.max(0, qty - Math.max(0, pos));
  const cover = buy && pos < 0 ? Math.min(qty, -pos) : 0;
  rows.push([buy ? 'Kosten' : 'Erlös', notional && fee !== null ? `${n(eur(buy ? notional + fee : notional - fee))} <span class="muted">inkl. Gebühr</span>` : '–']);
  if (cover) rows.push(['Danach', `${n(`${int(cover)} St.`)} Short eingedeckt`]);
  else if (shortQty > 0 && !t.noShort && px) {
    const sn = shortQty * px;
    rows.push(['Leerverkauf', `${n(`${int(shortQty)} St.`)} geliehen`], ['Leihzins', `ca. ${n(eur((sn * (t.borrowRate ?? 0.01)) / 365))} pro Tag`], ['Sicherheit', n(eur(sn * 0.5))]);
  } else if (buy) {
    rows.push(['Danach', `${n(`${int(Math.max(0, pos) + qty)} St.`)} im Depot`]);
    const rest = p && notional ? p.available - notional - (fee ?? 0) : null;
    rows.push(['Kaufkraft', rest == null ? '–' : rest >= 0 ? `${n(eur(rest))} <span class="muted">danach</span>` : `<span class="warn">es fehlen ${n(eur(-rest))}</span>`]);
  } else rows.push(['Danach', pos > 0 && qty <= pos ? (qty === pos ? 'Position geschlossen' : `${n(`${int(pos - qty)} St.`)} im Depot`) : '–']);
  if (tax) rows.push(['Steuer', tax.amount > 0.005 ? `${buy ? 'Eindeckung' : 'Verkauf'} löst ca. ${n(eur(tax.amount))} Steuer aus`
    : tax.amount < -0.005 ? `ca. ${n(eur(-tax.amount))} Erstattung <span class="muted">(Verlust)</span>`
      : tax.gain < 0 ? 'keine <span class="muted">(Verlust in den Topf)</span>' : 'keine <span class="muted">(Freibetrag/Verlusttopf)</span>']);
  return { rows, state: 'ok' };
}

/** HTML der Klartext-Box aus klartextRows() */
export function klartextHtml({ rows }) {
  return `<span class="klar-h">Klartext</span><dl class="klar-rows">${rows.map(([k, v, wrap]) => `<div><dt>${k}</dt><dd${wrap ? ' class="klar-wrap"' : ''}>${v}</dd></div>`).join('')}</dl>`;
}

// ---------------------------------------------------------------- Leere Listen ehrlich benennen (Aktienseite)
/** „Orderfluss Vortag“ ohne Daten: vor dem ersten Schluss – oder nicht erfasst (z. B. nach dem Neuaufsetzen der Börse) */
export const flowEmptyText = (day) => (Number.isFinite(day) && day > 1
  ? 'Für den letzten Handelstag ist kein Orderfluss erfasst (etwa nach einem Neuaufsetzen der Börse). Nach dem nächsten Handelsschluss steht er wieder hier.'
  : 'Noch kein abgeschlossener Handelstag.');

/** „Umsätze“ ohne Einträge: Gibt es heute schon Volumen, wurden die Einzelumsätze nur nicht erfasst (Neustart) */
export const tapeEmptyText = (volume) => (volume > 0
  ? `Seit dem letzten Neustart keine Einzelumsätze erfasst – Volumen heute ${int(volume)} St. (siehe Chart).`
  : 'Noch keine Umsätze');
