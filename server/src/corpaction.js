// Gemeinsame Bausteine für Kapitalmaßnahmen, bei denen Aktien umgebucht statt gehandelt werden (spinoff.js, merger.js):
// Unternehmenszahlen skalieren und zusammenführen, Bestände steuerneutral einbuchen, Bruchteile bar ausgleichen,
// Orders und Kursalarme anpassen oder streichen.
import { applyFill } from './accounts.js';
import { balanceSnap } from './credit.js';
import { fmt, r2 } from './util.js';

// Beträge der Bilanz (alles in €) – werden bei Abspaltung/Fusion geteilt bzw. addiert; Quoten (kd, levT, cashK, …) nicht
const BS_SUMS = ['eq', 'nd', 'cash', 'debt', 'assets', 'acqEbitda', 'paid12'];
const BS_ARRAYS = ['ebitdaQ', 'niQ'];

/**
 * Unternehmenszahlen skaliert kopieren. perShare: Faktor für Werte je Aktie (Gewinn, Konsens, Dividende),
 * total: Faktor für Summen (Umsatz, Bilanz). Liefert eine tiefe Kopie (Analysten werden danach neu bestimmt).
 */
export function scaleFund(f, perShare, total) {
  const x = structuredClone(f);
  for (const q of x.quarters ?? []) { q.eps *= perShare; q.est *= perShare; if (Number.isFinite(q.dps)) q.dps *= perShare; if (Number.isFinite(q.epsRep)) q.epsRep *= perShare; if (Number.isFinite(q.ni)) q.ni = Math.round(q.ni * total); if (Number.isFinite(q.wm)) q.wm = Math.round(q.wm * total); if (Number.isFinite(q.revenue)) q.revenue = Math.round(q.revenue * total); }
  x.consensus *= perShare;
  x.lastDividend = (x.lastDividend ?? 0) * perShare;
  const b = x.bs;
  if (b) {
    for (const k of BS_SUMS) if (Number.isFinite(b[k])) b[k] *= total;
    for (const k of BS_ARRAYS) if (Array.isArray(b[k])) b[k] = b[k].map((v) => v * total);
  }
  return x;
}

/** Unternehmenszahlen in place skalieren (Mutterkonzern nach der Abspaltung); angekündigte Dividende bleibt */
export function scaleFundInPlace(f, perShare, total) {
  const pend = f.pendingDividend, ex = f.exDivDay, analysts = f.analysts;
  const x = scaleFund({ ...f, analysts: null }, perShare, total);
  Object.assign(f, x, { pendingDividend: pend, exDivDay: ex, analysts });
}

/**
 * Zahlen des Ziels in die des Käufers übernehmen (Fusion). bSh/tSh: Aktienzahl vorher; newSh: Aktien des Käufers danach.
 * Gewinn je Aktie wird gewichtet zusammengeführt (pro forma), Umsatz und Bilanz addiert.
 */
export function mergeFunds(fb, bSh, ft, tSh, newSh) {
  const per = (a, b) => (a * bSh + b * tSh) / newSh;
  const qb = fb.quarters ?? [], qt = ft.quarters ?? [];
  for (let i = 1; i <= qb.length; i++) {
    const a = qb[qb.length - i], b = qt[qt.length - i];
    a.eps = per(a.eps, b?.eps ?? 0); a.est = per(a.est, b?.est ?? 0);
    if (Number.isFinite(a.revenue)) a.revenue = Math.round(a.revenue + (b?.revenue ?? 0));
    // Dividende je Aktie pro forma wie der Gewinn; fehlt sie beim Ziel (älterer Spielstand), bleibt sie geschätzt
    if (Number.isFinite(a.dps)) { const bd = b ? b.dps : 0; if (Number.isFinite(bd)) a.dps = per(a.dps, bd); else delete a.dps; }
  }
  fb.consensus = per(fb.consensus, ft.consensus);
  fb.lastDividend = per(fb.lastDividend ?? 0, ft.lastDividend ?? 0);
  const b = fb.bs, t = ft.bs;
  if (b && t && !!b.bank === !!t.bank) {
    // übliches KBV: so, dass „Buchwert × KBV“ der Summe beider Unternehmen entspricht (kein Sprung im Buchwert-Anker)
    const anch = (x) => (x.pbRef > 0 ? x.eq * x.pbRef : null);
    const ab = anch(b), at = anch(t);
    for (const k of BS_SUMS) if (Number.isFinite(b[k]) || Number.isFinite(t[k])) b[k] = (b[k] ?? 0) + (t[k] ?? 0);
    for (const k of BS_ARRAYS) if (Array.isArray(b[k])) b[k] = b[k].map((v, i) => v + (t[k]?.[i] ?? 0));
    if (ab !== null && b.eq > 0) b.pbRef = (ab + (at ?? (t.eq * (b.pbRef ?? 1)))) / b.eq;
  }
}

/** Startbilanz der Historie für eine neue Gesellschaft (Abspaltung) */
export function freshBsHist(s, day) {
  const f = s.fund;
  if (!f?.bs) return;
  if (f.cr) f.cr.hist = [];
  f.bsHist = [balanceSnap(s, f, { day, label: 'Abspaltung' })];
}

/**
 * Bestand steuerneutral einbuchen (keine Zahlung): dq Stück (± = long/short) mit Einstand `cost` je Stück. Trifft die
 * Einbuchung auf eine Gegenposition im selben Wert (z. B. Umtausch long in einen Wert, den das Konto leer verkauft hat),
 * wird verrechnet – das realisiert Gewinn/Verlust gegen den übertragenen Einstand. Liefert die realisierte G/V.
 */
export function bookIn(acc, symbol, dq, cost) {
  if (!dq) return 0;
  const realized = applyFill(acc, symbol, dq, cost, 0);
  acc.cash += dq * cost;          // applyFill bucht Geld – hier fließt keins
  acc.trades -= 1;                // Einbuchung zählt nicht als Trade
  return realized;
}

/** Bruchteil bar ausgleichen: frac (± wie die Position) zum Kurs px, Einstand cost je Stück → realisierte G/V */
export function cashFraction(acc, frac, px, cost) {
  if (!(Math.abs(frac) > 1e-9)) return { cash: 0, realized: 0 };
  const cash = frac * px;                 // long: Gutschrift, short: Belastung
  const realized = frac * (px - cost);    // long: Erlös − Einstand; short: Einstand (Verkaufserlös) − Rückkauf
  acc.cash += cash;
  acc.realized = (acc.realized ?? 0) + realized;
  return { cash, realized };
}

/** „im Battle-Depot“ / „im Clan-Fonds“ für Texte */
export const whereTxt = (acc) => (acc.kind === 'fund' ? ' im Clan-Fonds' : acc.owner ? ' im Battle-Depot' : '');

/**
 * Ruhende Spielerorders (und Bot-Orders) im Buch einer Aktie löschen und die Inhaber benachrichtigen.
 * Liefert die Zahl gelöschter Spielerorders.
 */
export function cancelBook(g, s, title, text) {
  let n = 0;
  const told = new Set();
  const removed = s.book.removeWhere(() => true, 'cancelled');
  g.ex.dropChildrenOf?.(removed);   // wartende Bracket-Beine (Stopp/Ziel) der gelöschten Orders mit entfernen
  for (const o of removed) {
    if (String(o.ownerId).startsWith('bot:')) continue;
    n++;
    const acc = g.account(o.ownerId); if (acc) g.markDirty(acc);
    const who = o.group ?? o.ownerId;
    if (told.has(who)) continue;
    told.add(who);
    g.notify(who, { kind: 'order', title, text, action: { symbol: s.symbol } });
  }
  return n;
}

/** Bedingte Orders einer Aktie: anpassen (Faktor f) oder löschen (f = null) – mit Benachrichtigung */
export function adjustConds(g, s, f, title, text) {
  const told = new Set();
  g.ex.condOrders = g.ex.condOrders.filter((c) => {
    if (c.symbol !== s.symbol) return true;
    const acc = g.account(c.accountId); if (acc) g.markDirty(acc);
    if (f) {
      if (c.trigger) c.trigger = r2(Math.max(0.01, c.trigger * f));
      if (c.limit) c.limit = r2(Math.max(0.01, c.limit * f));
      if (c.ref) c.ref = Math.max(0.01, c.ref * f);
      if (c.peak) c.peak = Math.max(0.01, c.peak * f);
    }
    const who = c.owner ?? (acc ? g.ownerOf(acc) : null);
    if (who && !told.has(who)) { told.add(who); g.notify(who, { kind: 'order', title, text, action: { symbol: s.symbol } }); }
    return !!f;
  });
}

/** Kursalarme anpassen (Faktor f) bzw. auf einen anderen Wert umstellen (to, Faktor f) */
export function adjustAlerts(g, sym, f, text, to = null) {
  try { g.draw?.scale(sym, (x) => x * f); } catch (e) { console.warn('[zeichnungen]', e.message); }   // Zeichnungen im Kurschart (chartdrawings.js)
  for (const p of g.players.values()) {
    if (!p.alerts?.some((a) => a.symbol === sym)) continue;
    for (const a of p.alerts) if (a.symbol === sym) { if (a.price) a.price = r2(a.price * f); if (to) a.symbol = to; }   // Prozent-Alarme ohne €-Marke
    g.markDirty(p);
    if (!p.rival) g.notify(p.id, { kind: 'alert', title: 'Kursalarm angepasst', text });
  }
}

/**
 * Battle-Modus „3 Aktien“: erlaubte Werte anpassen (Fusion: Ziel → Käufer; Abspaltung: Tochter dazu). change(list)
 * liefert die neue Liste oder null (unverändert). Betrifft laufende Battles und ihre Depots (nach einem Neustart sind
 * das getrennte Objekte).
 */
export function battleSymbols(g, change) {
  const upd = (rules) => {
    if (!Array.isArray(rules?.symbols)) return false;
    const next = change(rules.symbols);
    if (!next) return false;
    rules.symbols = next;
    return true;
  };
  for (const acc of g.battleAccounts?.values?.() ?? []) if (upd(acc.rules)) g.markDirty(acc);
  for (const bt of g.bat?.list ?? []) if (bt.status === 'running' && upd(bt.rules)) g.metaDirty = true;
}

export const eur = (x) => `${fmt(x)} €`;
/** Verhältnis „1 : 4“ / „0,8“ deutsch */
export const num = (x, d = 3) => Number(x).toLocaleString('de-DE', { maximumFractionDigits: d });
