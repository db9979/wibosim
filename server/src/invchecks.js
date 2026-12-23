// Invarianten des Spielstands (Geldmenge, Stückzahlen, Orderbuch, Steuer, Hebelprodukte, Logo-Pool …) als Liste benannter
// Prüfungen. Genutzt von der Prüf-Simulation (test/simkit.js: mit unabhängigem Hauptbuch L) und vom Diagnose-Export
// (diagnose.js: nur lesend auf den laufenden Zustand, ohne Hauptbuch – Prüfungen mit `ledger: true` brauchen L und
// entfallen dort). Die Geldregeln je Buchungsart (MONEY) erklärt der Kopf von test/simkit.js.
import assert from 'node:assert/strict';
import { taxState } from '../public/js/taxcalc.js';
import { checkFirm as accCheckFirm } from './firmacc.js';

const sgnOf = (f) => (f.side === 'buy' ? 1 : f.side === 'sell' ? -1 : 0);
const xfer = (f) => -sgnOf(f) * f.qty * f.price - (f.fee ?? 0);
/** Geldwirkung je Buchungsart (siehe Kopfkommentar) */
export const MONEY = {
  trade: xfer, auction: xfer, evening: xfer, ipo: xfer, tender: xfer, fundclose: xfer, delist: xfer, default: (f) => f.cash ?? xfer(f), maturity: xfer,
  deriv: xfer, derivExpiry: xfer, derivKO: xfer, derivSeason: xfer, derivClose: xfer, derivDelist: xfer,
  dividend: (f) => f.realized, coupon: (f) => f.realized, tax: (f) => f.realized,
  cancel: (f) => -f.fee, borrow: (f) => -f.fee, fine: (f) => -f.fee, party: (f) => -f.fee, lobby: (f) => -f.fee,
  interest: (f) => f.realized, debitInterest: (f) => f.realized,   // Zinsen auf dem Verrechnungskonto (interest.js): Quelle bzw. Senke
  campaign: (f) => -f.fee,   // Kampagnenkosten einer Aktionärskampagne (playeractivist.js), Senke
  fund: () => 0, fundfee: () => 0,
  admin: (f) => (f.side === 'deposit' ? 1 : -1) * (f.price ?? 0),
  split: (f) => f.cash ?? 0,
  spinoff: () => 0, merger: () => 0, spinoffCash: (f) => f.cash, mergerCash: (f) => f.cash,
  firm: (f) => f.cash ?? 0, firmbond: (f) => f.cash ?? 0,   // Spielerfirma, Firmenanleihe (Kauf −, Verkauf +)
  pact: (f) => f.cash ?? 0,   // Stimmpakt (agmsocial.js): verfallene Kaution (−) bzw. Anteil der Treuen (+), Rest Senke
};
/** Buchungen, die Aktien-/Anleihebestände (acc.positions) bewegen */
export const POS_KINDS = new Set(['trade', 'auction', 'evening', 'ipo', 'tender', 'fundclose', 'delist', 'default', 'maturity', 'spinoff', 'merger']);
/** davon ohne Orderbuch (Gegenbuchung außerhalb: Unternehmen, Market Maker, Abfindung) */
export const EXT_KINDS = new Set(['evening', 'ipo', 'tender', 'fundclose', 'delist', 'default', 'maturity', 'spinoff', 'merger']);
/** Buchungen, die Hebelprodukt-Bestände (acc.derivs) bewegen */
export const DERIV_KINDS = new Set(['deriv', 'derivExpiry', 'derivKO', 'derivSeason', 'derivClose', 'derivDelist']);
/** Buchungen, deren Gebühr in acc.fees landet */
export const FEE_KINDS = new Set(['trade', 'auction', 'evening', 'ipo', 'cancel', 'borrow', 'fundfee', 'deriv']);

const isBotId = (id) => String(id).startsWith('bot:');
const fin = (x, what) => assert.ok(Number.isFinite(x), `${what} ist nicht endlich: ${x}`);

/** alle Zahlen eines (kleinen) Objekts auf NaN/Infinity prüfen */
export function finiteDeep(obj, what, depth = 0, seen = new Set()) {
  if (obj === null || obj === undefined || depth > 6) return;
  if (typeof obj === 'number') { fin(obj, what); return; }
  if (typeof obj !== 'object' || seen.has(obj)) return;
  seen.add(obj);
  if (Array.isArray(obj)) { for (let i = 0; i < obj.length; i++) finiteDeep(obj[i], `${what}[${i}]`, depth + 1, seen); return; }
  for (const [k, v] of Object.entries(obj)) finiteDeep(v, `${what}.${k}`, depth + 1, seen);
}

// ---------------------------------------------------------------------------------------------------------------
// Invarianten: Liste benannter Prüfungen; neue Ereignisarten (Split, Abspaltung, Fusion) ergänzen hier eigene Einträge
// ---------------------------------------------------------------------------------------------------------------
export const CHECKS = [
  {
    name: 'Konten endlich, Bestände ganzzahlig',
    run(g, L, where) {
      for (const a of g.allAccounts()) {
        fin(a.cash, `${where}: Cash ${a.id}`); fin(a.fees ?? 0, `${where}: Gebühren ${a.id}`); fin(a.realized ?? 0, `${where}: realisiert ${a.id}`);
        fin(a.borrowAccrued ?? 0, `${where}: Leihgebühr ${a.id}`);
        for (const [sym, p] of Object.entries(a.positions)) {
          assert.ok(Number.isInteger(p.qty) && p.qty !== 0, `${where}: Bestand ${a.id} ${sym} = ${p.qty}`);
          fin(p.avgCost, `${where}: Einstand ${a.id} ${sym}`);
          if (a.rules?.noShort) assert.ok(p.qty > 0, `${where}: Short im Long-only-Konto ${a.id} ${sym} ${p.qty}`);
          assert.ok(g.stocks.has(sym), `${where}: unbekanntes Symbol ${sym}`);
          assert.ok(!g.stocks.get(sym).delisted, `${where}: ${a.id} hält eingestellte Aktie ${sym}`);
        }
        for (const [id, p] of Object.entries(a.derivs ?? {})) {
          assert.ok(Number.isInteger(p.qty) && p.qty > 0, `${where}: Hebelprodukt ${a.id} ${id} = ${p.qty}`);
          fin(p.avgCost, `${where}: Einstand Hebel ${a.id} ${id}`);
          const pr = g.derivs.products.get(id);
          assert.ok(pr, `${where}: ${a.id} hält unbekanntes Hebelprodukt ${id}`);
          assert.equal(pr.status, 'active', `${where}: ${a.id} hält beendetes Hebelprodukt ${id} (${pr.status})`);
        }
        if (a.kind === 'fund') {
          fin(a.totalUnits, `${where}: Fondsanteile`);
          const sum = Object.values(a.units).reduce((x, u) => x + u, 0);
          assert.ok(Math.abs(sum - a.totalUnits) < 1e-3, `${where}: Anteile ${sum} ≠ ${a.totalUnits}`);
          for (const u of Object.values(a.units)) assert.ok(u > 0 && Number.isFinite(u), `${where}: Anteil ${u}`);
          for (const pid of Object.keys(a.units)) assert.ok(g.players.has(pid), `${where}: Fonds ${a.id}: Anteile eines gelöschten Kontos ${pid}`);
        }
      }
    },
  },
  {
    name: 'Bestände und Gebühren = Summe der Buchungen',
    ledger: true,
    run(g, L, where) {
      for (const a of g.allAccounts()) {
        const led = L.pos.get(a.id) ?? {};
        for (const sym of new Set([...Object.keys(led), ...Object.keys(a.positions)])) {
          assert.equal(a.positions[sym]?.qty ?? 0, led[sym] ?? 0, `${where}: Bestand ${a.id} ${sym} passt nicht zu den Buchungen`);
        }
        const dled = L.dpos.get(a.id) ?? {};
        for (const id of new Set([...Object.keys(dled), ...Object.keys(a.derivs ?? {})])) {
          assert.equal(a.derivs?.[id]?.qty ?? 0, dled[id] ?? 0, `${where}: Hebelbestand ${a.id} ${id} passt nicht zu den Buchungen`);
        }
        const fees = L.fees.get(a.id) ?? 0;
        assert.ok(Math.abs((a.fees ?? 0) - fees) < 1e-6 * Math.max(1, fees), `${where}: Gebühren ${a.id} ${a.fees} ≠ ${fees}`);
      }
    },
  },
  {
    name: 'Geldmenge',
    ledger: true,
    run(g, L, where) {
      assert.deepEqual(L.unknown, [], `${where}: Buchungsarten ohne Geldregel: ${[...new Set(L.unknown)].join(', ')}`);
      const money = g.allAccounts().reduce((a, x) => a + x.cash, 0);
      assert.ok(Math.abs(money - L.money) < 1e-6 * Math.max(1, Math.abs(L.money)) + 0.01, `${where}: Geldmenge ${money} ≠ ${L.money} (Differenz ${money - L.money})`);
    },
  },
  {
    name: 'Stückzahlen je Wertpapier',
    ledger: true,
    run(g, L, where) {
      const held = {}, long = {};
      for (const a of g.allAccounts()) for (const [sym, p] of Object.entries(a.positions)) { held[sym] = (held[sym] ?? 0) + p.qty; if (p.qty > 0) long[sym] = (long[sym] ?? 0) + p.qty; }
      for (const s of g.stocks.values()) {
        const sum = (held[s.symbol] ?? 0) + (L.botNet[s.symbol] ?? 0) + (L.sink[s.symbol] ?? 0);
        if (sum !== 0 && L.debug) {
          console.log('STUECK', where, s.symbol, held[s.symbol], L.botNet[s.symbol], L.sink[s.symbol]);
          for (const t of L.trades.filter((t) => t.symbol === s.symbol).slice(-8)) console.log('  T', t);
          for (const f of L.fills.filter((f) => f.symbol === s.symbol).slice(-8)) console.log('  F', f.account, f.side, f.qty, f.price, f.kind);
        }
        assert.equal(sum, 0, `${where}: Stückzahl ${s.symbol} nicht erhalten (Konten ${held[s.symbol] ?? 0}, Bots ${L.botNet[s.symbol] ?? 0}, außerhalb ${L.sink[s.symbol] ?? 0})`);
        if (s.kind === 'stock') {
          assert.ok(Number.isInteger(s.shares) && s.shares > 0, `${where}: ausgegebene Aktien ${s.symbol} = ${s.shares}`);
          assert.ok((long[s.symbol] ?? 0) <= s.shares, `${where}: Spieler halten mehr ${s.symbol} (${long[s.symbol]}) als ausgegeben (${s.shares})`);
        }
      }
    },
  },
  {
    name: 'Orderbuch und bedingte Orders',
    run(g, L, where) {
      for (const s of g.stocks.values()) {
        const b = s.book;
        const listed = [...b.bids, ...b.asks];
        assert.equal(listed.length, b.orders.size, `${where}: ${s.symbol} Buch/Index`);
        let owned = 0;
        for (const set of b.byOwner.values()) owned += set.size;
        assert.equal(owned, b.orders.size, `${where}: ${s.symbol} Besitzerindex`);
        if (s.delisted) assert.equal(b.orders.size, 0, `${where}: Orders im Buch der eingestellten Aktie ${s.symbol}`);
        for (const o of listed) {
          assert.equal(b.orders.get(o.id), o, `${where}: Order ${o.id} fehlt im Index`);
          assert.ok(['open', 'partial'].includes(o.status), `${where}: Order ${o.id} im Buch mit Status ${o.status}`);
          assert.ok(Number.isInteger(o.qty) && o.qty > 0 && Number.isFinite(o.filled) && o.filled >= 0 && o.filled < o.qty, `${where}: Order ${o.id} Menge ${o.qty}/${o.filled}`);
          if (o.type === 'limit') assert.ok(Number.isFinite(o.price) && o.price > 0, `${where}: Order ${o.id} Limit ${o.price}`);
          if (!isBotId(o.ownerId)) assert.ok(g.account(o.ownerId), `${where}: Order ${o.id} ohne Konto`);
        }
        for (let i = 1; i < b.bids.length; i++) if (b.bids[i].type === 'limit' && b.bids[i - 1].type === 'limit') assert.ok(b.bids[i - 1].price >= b.bids[i].price, `${where}: Bids unsortiert`);
        for (let i = 1; i < b.asks.length; i++) if (b.asks[i].type === 'limit' && b.asks[i - 1].type === 'limit') assert.ok(b.asks[i - 1].price <= b.asks[i].price, `${where}: Asks unsortiert`);
        if (!s.delisted && g.ex.isContinuous(s)) {
          const bb = b.bestBid(), ba = b.bestAsk();
          if (bb && ba) assert.ok(bb < ba, `${where}: ${s.symbol} Buch gekreuzt ${bb} ≥ ${ba}`);
        }
      }
      for (const c of g.ex.condOrders) {
        assert.ok(g.account(c.accountId), `${where}: bedingte Order ${c.id} ohne Konto`);
        const s = g.stocks.get(c.symbol);
        assert.ok(s && !s.delisted, `${where}: bedingte Order ${c.id} auf ${s ? 'eingestellte' : 'unbekannte'} Aktie ${c.symbol}`);
        // Bracket-Beine warten mit der bisher ausgeführten Menge (anfangs 0) auf ihre Mutter-Order
        if (c.status === 'pending') {
          assert.ok(Number.isInteger(c.qty) && c.qty >= 0, `${where}: wartende bedingte Order ${c.id} Menge ${c.qty}`);
          assert.ok(s?.book.orders.has(c.parent), `${where}: wartende bedingte Order ${c.id} ohne Mutter-Order ${c.parent}`);
        } else assert.ok(Number.isInteger(c.qty) && c.qty > 0, `${where}: bedingte Order ${c.id} (${c.status}) Menge ${c.qty}`);
      }
    },
  },
  {
    name: 'Kurse, Fundamentaldaten, Indizes endlich',
    run(g, L, where) {
      for (const s of g.stocks.values()) {
        for (const k of ['last', 'fair', 'prevClose', 'open', 'high', 'low']) if (s[k] !== undefined && s[k] !== null) fin(s[k], `${where}: ${s.symbol}.${k}`);
        if (s.delisted) assert.ok(s.last >= 0, `${where}: Kurs ${s.symbol} < 0`);
        else assert.ok(s.last > 0, `${where}: Kurs ${s.symbol} ≤ 0`);
        if (s.kind === 'stock' && !s.delisted) { fin(s.fv, `${where}: ${s.symbol}.fv`); finiteDeep(s.fund, `${where}: ${s.symbol}.fund`); }
      }
      for (const id of Object.keys(g.indices.st.idx).concat('WIBO10')) { const v = g.indices.value(id); fin(v, `${where}: Index ${id}`); assert.ok(v > 0, `${where}: Index ${id} ≤ 0`); }
      for (const e of g.etfs.list()) fin(g.etfs.nav(e), `${where}: NAV ${e.symbol}`);
      finiteDeep(g.macro, `${where}: macro`);
    },
  },
  {
    name: 'Keine Verweise auf eingestellte Aktien',
    run(g, L, where) {
      const dead = new Set([...g.stocks.values()].filter((s) => s.delisted).map((s) => s.symbol));
      if (!dead.size) return;
      for (const p of g.players.values()) {
        for (const a of p.alerts ?? []) assert.ok(!dead.has(a.symbol), `${where}: Kursalarm von ${p.name} auf eingestellte Aktie ${a.symbol}`);
        for (const w of p.watch ?? []) assert.ok(!dead.has(w), `${where}: Merkliste von ${p.name} enthält eingestellte Aktie ${w}`);
      }
      for (const pr of g.derivs.products.values()) if (pr.status === 'active') assert.ok(!dead.has(pr.u), `${where}: aktives Hebelprodukt ${pr.id} auf eingestellte Aktie ${pr.u}`);
      for (const o of g.corp.offers) assert.ok(!dead.has(o.target) && !dead.has(o.bidder), `${where}: Angebot ${o.target}/${o.bidder} mit eingestellter Aktie`);
      for (const t of g.corp.trials) assert.ok(!dead.has(t.symbol), `${where}: Studie auf eingestellte Aktie ${t.symbol}`);
      for (const m of g.agm.state.meetings) if (m.status === 'open') assert.ok(!dead.has(m.symbol), `${where}: Hauptversammlung ${m.symbol} offen`);
      for (const [id, d] of Object.entries(g.indices.st.idx)) for (const sym of Object.keys(d.units ?? {})) assert.ok(!dead.has(sym), `${where}: Index ${id} enthält eingestellte Aktie ${sym}`);
      for (const e of g.etfs.list()) for (const sym of Object.keys(e.asset?.basket ?? {})) assert.ok(!dead.has(sym), `${where}: ETF ${e.symbol} enthält eingestellte Aktie ${sym}`);
      for (const sym of dead) assert.ok(!g.indices.st.seg[sym], `${where}: Segment für eingestellte Aktie ${sym}`);
      for (const pr of g.predict?.qs ?? []) if (pr.symbol && dead.has(pr.symbol)) assert.ok(pr.status === 'done', `${where}: offene Tippfrage auf ${pr.symbol}`);
    },
  },
  {
    // Abgeltungsteuer: einbehalten ist immer genau die geschuldete Steuer aus den Töpfen (Rundung < 1 Cent), und die
    // Summe der Steuerbuchungen des Kontos ergibt den Stand „gezahlt“. Steuer zahlen nur Hauptdepots.
    name: 'Steuer-Töpfe',
    run(g, L, where) {
      const on = g.tax.active();
      for (const a of g.allAccounts()) {
        const t = a.tax;
        const main = !a.owner && g.players.get(a.id) === a;
        if (!main) { assert.ok(!(t?.paid), `${where}: steuerfreies Konto ${a.id} hat Steuer gezahlt (${t?.paid})`); continue; }
        if (!t) continue;
        for (const k of ['stock', 'other', 'paid', 'withheld', 'refunded']) fin(t[k] ?? 0, `${where}: Steuer ${a.id}.${k}`);
        assert.ok(Math.abs((t.withheld ?? 0) - (t.refunded ?? 0) - t.paid) < 0.011, `${where}: Steuer ${a.id}: einbehalten ${t.withheld} − erstattet ${t.refunded} ≠ gezahlt ${t.paid}`);
        if (L) assert.ok(Math.abs((L.tax.get(a.id) ?? 0) - t.paid) < 0.011, `${where}: Steuer ${a.id}: Buchungen ${L.tax.get(a.id)} ≠ gezahlt ${t.paid}`);
        if (on) {
          const due = taxState(t, g.tax.allowance, g.tax.rate).due;
          assert.ok(t.paid >= -1e-9 && Math.abs(due - t.paid) < 0.011, `${where}: Steuer ${a.id}: geschuldet ${due} ≠ gezahlt ${t.paid}`);
        }
      }
    },
  },
  {
    // Margin und Leerverkauf: Short nur, wo erlaubt; Leihgebühren und Fondsgeld nie negativ; Hebelprodukte haben einen
    // endlichen, nicht negativen Wert (Geld ≥ 0, Brief ≥ Geld) und belasten das Konto nie über den Einsatz hinaus.
    name: 'Margin, Leihe, Hebelprodukte',
    run(g, L, where) {
      for (const a of g.allAccounts()) {
        assert.ok((a.borrowAccrued ?? 0) >= -1e-9, `${where}: aufgelaufene Leihgebühr ${a.id} negativ (${a.borrowAccrued})`);
        if (a.kind === 'fund') assert.ok(a.cash >= -0.01, `${where}: Fonds ${a.id} überzogen (${a.cash})`);
        for (const [sym, p] of Object.entries(a.positions)) if (p.qty < 0) assert.ok(!g.stocks.get(sym)?.noShort, `${where}: Leerverkauf in ${sym} (nicht leihbar) bei ${a.id}`);
        let v = 0;
        for (const [id, pos] of Object.entries(a.derivs ?? {})) {
          const pr = g.derivs.products.get(id);
          if (!pr) continue;
          const q = g.derivs.quote(pr);
          fin(q.bid, `${where}: Geldkurs ${id}`); fin(q.ask, `${where}: Briefkurs ${id}`);
          assert.ok(q.bid >= 0, `${where}: Geldkurs ${id} negativ (${q.bid})`);
          if (q.bid > 0) assert.ok(q.ask >= q.bid, `${where}: ${id} Brief ${q.ask} < Geld ${q.bid}`);
          assert.ok(pos.avgCost >= 0, `${where}: Einstand ${a.id} ${id} negativ`);
          v += pos.qty * q.bid;
        }
        const dv = g.derivs.value(a);
        fin(dv, `${where}: Wert der Hebelprodukte ${a.id}`);
        assert.ok(dv >= 0 && Math.abs(dv - v) < 1e-6 * Math.max(1, v), `${where}: Wert der Hebelprodukte ${a.id} ${dv} ≠ ${v}`);
      }
      for (const pr of g.derivs.products.values()) {
        if (pr.status === 'active') { fin(pr.strike, `${where}: Basispreis ${pr.id}`); assert.ok(pr.strike > 0 && pr.ratio > 0, `${where}: ${pr.id} Basispreis/Bezugsverhältnis ${pr.strike}/${pr.ratio}`); }
        else assert.ok(Number.isFinite(pr.endDay), `${where}: beendetes Hebelprodukt ${pr.id} (${pr.status}) ohne Endtag – wird nie aufgeräumt`);
      }
    },
  },
  {
    name: 'Logo-Pool',
    run(g, L, where) {
      const seen = new Map();
      const pendingSyms = new Set([...(g.ipo.pending ?? []).filter((x) => x.status === 'signup').map((x) => x.symbol), ...(g.spinoff?.reservedSymbols?.() ?? [])]);
      // Startups der Spielerfirmen (Schattenaktien, noch nicht an der Börse)
      const shadow = new Map((g.firm?.shadows?.() ?? []).map((x) => [x.symbol, x]));
      for (const [sym, key] of Object.entries(g.marks.bySym)) {
        const s = g.stocks.get(sym) ?? shadow.get(sym);
        assert.ok((s && !s.delisted) || pendingSyms.has(sym), `${where}: Marke ${key} hängt an ${s ? 'eingestellter' : 'unbekannter'} Firma ${sym}`);
        assert.ok(!seen.has(key), `${where}: Marke ${key} doppelt vergeben (${seen.get(key)}, ${sym})`);
        seen.set(key, sym);
      }
    },
  },
  {
    // Lieferkette (firmsc.js, docs/LIEFERKETTE.md 11.7): Zahlen endlich, Stückrechnung plausibel, keine verpassten Fristen,
    // Einkaufsindizes im Rahmen
    name: 'Lieferkette',
    run(g, L, where) {
      for (const pf of g.firm?.list ?? []) {
        if (pf.status === 'closed') continue;
        if (pf.sc) finiteDeep(pf.sc, `${where}: Lieferkette ${pf.id}`);
        for (const p of pf.products ?? []) {
          if (!p.u) continue;
          finiteDeep(p.u, `${where}: Stückrechnung ${pf.id}/${p.id}`);
          assert.ok(p.u.P > p.u.k && p.u.k > 0 && p.u.Vpk >= 0, `${where}: Stückrechnung ${pf.id}/${p.id} unplausibel (P ${p.u.P}, k ${p.u.k}, Vpk ${p.u.Vpk})`);
          const sh = (p.bill ?? []).reduce((a, b) => a + b.share, 0);
          assert.ok(Math.abs(sh - 1) < 1e-6, `${where}: Stückliste ${pf.id}/${p.id} summiert sich zu ${sh}`);
          assert.ok(p.q >= 0 && p.q <= 100, `${where}: Qualität ${pf.id}/${p.id} = ${p.q}`);
        }
        // Stufe 1 (Einkauf): Anteile je Vorprodukt summieren sich zu 1, Bestände im Rahmen, keine Verweise auf eingestellte
        // Aktien ohne laufende Störung
        if (pf.sc?.sup && pf.sc.plan) {
          for (const [i, n] of Object.entries(pf.sc.plan.need ?? {})) {
            if (!(n > 0)) continue;
            const sh = pf.sc.sup.reduce((a, y) => a + (y.ins?.[i] ?? 0), 0);
            assert.ok(Math.abs(sh - 1) < 1e-6, `${where}: Lieferantenanteile ${pf.id}/${i} summieren sich zu ${sh}`);
          }
          for (const [i, v] of Object.entries(pf.sc.stock ?? {})) assert.ok(v.days >= 0 && v.days <= v.tgt * 1.0001 + 1e-6, `${where}: Bestand ${pf.id}/${i} = ${v.days} Tage (Ziel ${v.tgt})`);
          for (const y of pf.sc.sup) if (y.npc && g.stocks.get(y.npc)?.delisted) assert.ok(y.out, `${where}: Lieferant ${y.npc} (${pf.id}) eingestellt ohne Störung`);
        }
        for (const d of pf.sc?.dec ?? []) assert.ok(d.due >= g.day - 1, `${where}: Entscheidung ${d.id} (${pf.id}) mit Frist ${d.due} nicht umgesetzt (Tag ${g.day})`);
        // Stufe 2 (Lager und Logistik): Werkslager vorhanden, Lieferquote 0–100, Kapitalbindung endlich und nicht negativ;
        // die Kapitalbindung gegenüber der Branche steckt in den Nettoschulden (delta endlich), Kasse und Schulden ≥ 0
        if (pf.sc?.lplan) {
          assert.ok(pf.sc.wh?.some((h) => h.kind === 'werk'), `${where}: Werkslager fehlt (${pf.id})`);
          assert.ok(pf.sc.otif?.q >= 0 && pf.sc.otif.q <= 100, `${where}: Lieferquote ${pf.id} = ${pf.sc.otif?.q}`);
          const b = g.firm.stockOf?.(pf)?.fund?.bs;
          if (b?.wc) {
            finiteDeep(b.wc, `${where}: Kapitalbindung ${pf.id}`);
            for (const k of ['inv', 'ar', 'ap']) assert.ok(b.wc[k] >= 0, `${where}: ${k} ${pf.id} = ${b.wc[k]}`);
            assert.ok(Number.isFinite(b.nd) && b.cash >= 0 && b.debt >= 0, `${where}: Bilanz ${pf.id} (nd ${b.nd}, Kasse ${b.cash}, Schulden ${b.debt})`);
          }
        }
        // Stufe 3 (Vertrieb): Anfragen mit Plan und gültigem Stand, keine verwaisten Anfragen über die Frist, Forderungen ≥ 0,
        // Absicherung bekannt, Wege 0–3 mit mindestens einem Weg
        if (pf.sc?.sales) {
          const x = pf.sc;
          assert.ok(['keine', 'versicherung', 'factoring'].includes(x.ar?.mode), `${where}: Absicherung ${pf.id} = ${x.ar?.mode}`);
          assert.ok(Object.values(x.chan?.mix ?? {}).every((v) => v >= 0 && v <= 3) && Object.values(x.chan?.mix ?? {}).some((v) => v > 0), `${where}: Vertriebswege ${pf.id}`);
          for (const it of x.ar?.items ?? []) assert.ok(it.amt >= 0 && it.pd >= 0, `${where}: Forderung ${pf.id}/${it.id}`);
          for (const L of x.pipe ?? []) {
            assert.ok(['anfrage', 'angebot', 'verhandlung'].includes(L.stage), `${where}: Anfrage ${pf.id}/${L.id} im Stand ${L.stage}`);
            assert.ok(L.R >= 0 && L.plan && L.plan.p >= 0 && L.plan.p <= 1, `${where}: Anfrage ${pf.id}/${L.id} ohne gültigen Plan`);
            assert.ok(L.stage !== 'anfrage' || L.due >= g.day - 2, `${where}: Anfrage ${pf.id}/${L.id} über der Frist (${L.due}, Tag ${g.day})`);
          }
        }
      }
      // Stufe 4 (Rollen und Handel): zuständig ist nur, wer beteiligt ist, höchstens zwei Bereiche je Person;
      // Lieferverträge zwischen aktiven Firmen verschiedener Eigentümer, Anteil und Aufschlag im Rahmen, keine Gegenrichtung
      for (const pf of g.firm?.list ?? []) {
        if (pf.status === 'closed' || !pf.roles) continue;
        const n = {};
        for (const [area, r] of Object.entries(pf.roles)) {
          if (!r?.pid) continue;
          n[r.pid] = (n[r.pid] ?? 0) + 1;
          assert.ok(n[r.pid] <= 2, `${where}: ${r.pid} ist für mehr als zwei Bereiche zuständig (${pf.id})`);
          // ein Mitgründer, der eben Gründer wurde, wird am nächsten Tag freigegeben (entscheidet bis dahin nicht, areaPid)
          assert.ok(pf.holders?.[r.pid], `${where}: Zuständigkeit ${area} (${pf.id}) bei ${r.pid}, nicht mehr beteiligt`);
        }
      }
      const b2b = g.firm?.sc?.b2b ?? [];
      const pairs = new Set();
      for (const c of b2b) {
        finiteDeep(c, `${where}: Liefervertrag ${c.id}`);
        const a = g.firm.get?.(c.sup), b = g.firm.get?.(c.buy);
        assert.ok(a && b && a.status !== 'closed' && b.status !== 'closed', `${where}: Liefervertrag ${c.id} mit geschlossener Firma`);
        assert.ok(c.share > 0 && c.share <= Number(g.firm.cfg?.firmScB2bShare ?? 0.3) + 1e-9, `${where}: Liefervertrag ${c.id} Anteil ${c.share}`);
        assert.ok(Math.abs(c.price) <= 0.02 + 1e-9, `${where}: Liefervertrag ${c.id} Aufschlag ${c.price} außerhalb des Bands`);
        assert.ok(!pairs.has(`${c.buy}>${c.sup}`), `${where}: Lieferverträge ${c.sup}/${c.buy} in beide Richtungen`);
        pairs.add(`${c.sup}>${c.buy}`);
      }
      const ix = g.scIndex;
      if (ix) {
        finiteDeep(ix.st, `${where}: Einkaufsindizes`);
        for (const x of ix.view().list) if (x.x != null) assert.ok(x.x >= -0.5 - 1e-9 && x.x <= 0.8 + 1e-9, `${where}: Einkaufsindex ${x.id} = ${x.x} außerhalb [−0,5; 0,8]`);
      }
    },
  },
  {
    // Buchhaltung der Spielerfirmen (firmacc.js, ab firmAcc 1): Aktiva = Passiva, Summe 0, Kapitalfluss direkt =
    // indirekt = Änderung der Kasse, Kasse ≥ 0, Kreditlinie im Rahmen, Anlagenspiegel, Eigenkapital = Bilanz der Aktie.
    // Ab firmAcc 2 hart: jede aktive Firma (außer Banken) hat ein Hauptbuch und ist umgestellt (oder mit Grund im alten
    // Modell geblieben), die Bilanz der Aktie ist der Spiegel des Hauptbuchs; ab firmAcc 3 trifft die Plan-GuV nach dem
    // täglichen Abgleich den erwarteten Quartalsgewinn; ab firmAcc 4 sind die Firmen auf Euro-Treiber umgestellt
    name: 'Buchhaltung der Spielerfirmen',
    run(g, L, where) {
      const st = Number(g.cfg?.firmAcc) || 0;
      if (!(st >= 1) || !g.firm?.active) return;
      for (const pf of g.firm.active()) {
        const s = g.firm.stockOf(pf);
        if (st >= 2 && s?.fund?.bs && !s.fund.bs.bank && pf.status !== 'ipo') {
          assert.ok(pf.acc, `${where}: ${pf.symbol} ohne Hauptbuch (Stufe 2)`);
          assert.ok(s.fund.bs.accV || pf.acc.e2fail, `${where}: ${pf.symbol} nicht umgestellt (Stufe 2)`);
          // Stufe 3: Konsens aus der Plan-GuV (oder mit Grund auf Stufe 2 geblieben); Plan-GuV prüft accCheckFirm
          if (st >= 3 && s.fund.bs.accV) assert.ok(pf.acc.p3 || pf.acc.e3fail, `${where}: ${pf.symbol} nicht auf Stufe 3 umgestellt`);
          // Stufe 4: Euro-Treiber mit täglicher Buchung (oder mit Grund auf Stufe 3 geblieben)
          if (st >= 4 && pf.acc.p3) assert.ok(pf.acc.p4 || pf.acc.e4fail, `${where}: ${pf.symbol} nicht auf Stufe 4 umgestellt`);
          // Stufe 4b (Schalter firmAcc4b): Vorräte aus Bewegungen, Preis und Menge, Segmente (oder mit Grund auf Stufe 4)
          if (st >= 4 && (st >= 5 || g.cfg?.firmAcc4b === true) && pf.acc.p4) assert.ok(pf.acc.p4.b || pf.acc.e4bfail, `${where}: ${pf.symbol} nicht auf Stufe 4b umgestellt`);
          // Stufe 5: Zahlungsziele, Liquidität mit Frist, Investition nach Kapazität (oder mit Grund auf Stufe 4b)
          if (st >= 5 && pf.acc.p4?.b) assert.ok(pf.acc.p5 || pf.acc.e5fail, `${where}: ${pf.symbol} nicht auf Stufe 5 umgestellt`);
        }
        if (!pf.acc) continue;
        const iss = accCheckFirm(pf, s);
        assert.deepEqual(iss, [], `${where}: Hauptbuch ${pf.symbol}: ${iss.join('; ')}`);
        assert.equal(pf.acc.err ?? 0, 0, `${where}: Hauptbuch ${pf.symbol}: ${pf.acc.err} Fehler in Haken`);
      }
    },
  },
];

/** Ersatz für die Hauptbuch-Prüfungen im Live-Betrieb (ohne Hauptbuch prüfbar) */
export const LIVE_CHECKS = [
  {
    name: 'Ausgegebene Aktien (live)',
    run(g, L, where) {
      const long = {};
      for (const a of g.allAccounts()) for (const [sym, p] of Object.entries(a.positions)) if (p.qty > 0) long[sym] = (long[sym] ?? 0) + p.qty;
      for (const s of g.stocks.values()) {
        if (s.kind !== 'stock' || s.delisted) continue;
        assert.ok(Number.isInteger(s.shares) && s.shares > 0, `${where}: ausgegebene Aktien ${s.symbol} = ${s.shares}`);
        assert.ok((long[s.symbol] ?? 0) <= s.shares, `${where}: Spieler halten mehr ${s.symbol} (${long[s.symbol]}) als ausgegeben (${s.shares})`);
      }
    },
  },
  {
    name: 'Geldmenge plausibel (live)',
    run(g, L, where) {
      let money = 0;
      for (const a of g.allAccounts()) { fin(a.cash, `${where}: Cash ${a.id}`); money += a.cash; }
      fin(money, `${where}: Geldmenge`);
      const n = g.allAccounts().length;
      assert.ok(Math.abs(money) < Math.max(1, n) * (g.cfg.startCash || 1) * 1000, `${where}: Geldmenge ${money} unplausibel für ${n} Konten`);
    },
  },
];

/**
 * Prüfungen nur lesend auf den laufenden Zustand anwenden (Diagnose-Export). Ohne Hauptbuch entfallen die Prüfungen
 * mit `ledger: true`; jede Prüfung meldet ok oder den ersten Befund, ein Fehler bricht die übrigen nicht ab.
 * @returns {{ok: boolean, checks: {name: string, ok: boolean|null, ms: number, detail?: string, skipped?: string}[]}}
 */
export function runLiveChecks(g) {
  const out = [];
  for (const c of [...CHECKS, ...LIVE_CHECKS]) {
    if (c.ledger) { out.push({ name: c.name, ok: null, ms: 0, skipped: 'braucht das unabhängige Hauptbuch der Prüf-Simulation (scripts/soak.mjs)' }); continue; }
    const t0 = performance.now();
    try { c.run(g, null, 'live'); out.push({ name: c.name, ok: true, ms: Math.round(performance.now() - t0) }); }
    catch (e) { out.push({ name: c.name, ok: false, ms: Math.round(performance.now() - t0), detail: String(e?.message ?? e).split('\n')[0].slice(0, 300) }); }
  }
  return { ok: out.every((c) => c.ok !== false), checks: out };
}
