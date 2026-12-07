// Eröffnungslücke des Leitindex (docs/BALANCING.md, Nachtrag 0.114.1): Zur Eröffnungsauktion (game/day.js openMarket) wird
// die Lücke des WIBO-10 gegen den Vortagesschluss gemessen und nach Ursachen zerlegt. Grundlage ist der Merkzettel aus
// causes.js (state.gap): jede Verschiebung des fairen Werts eines WIBO-10-Werts zwischen Handelsschluss und Eröffnung mit
// ihrer Ursache. Gewichtet wird wie im Index (Vortagesschluss × Ausgangszahl der Aktien). Was keiner Ursache zugeordnet ist
// (Auktion, Orderfluss, Abend-/Wochenendhandel, Rauschen), steht als Rest da.
// Liegt die Lücke über `openGapWarnPct`, bekommt die Spielleitung eine Meldung (Posteingang, Protokoll) und die Spieler ein
// Marktereignis. Der Bericht der letzten Eröffnung steht in g.market.lastGap (Diagnose: Abschnitt kursursachen).
import { INDEX_SYMBOLS } from './world.js';
import { causeGroup } from './diaglog.js';
import { pctDe } from './util.js';

/** Ursachengruppen der Zerlegung (Reihenfolge = Anzeige) */
export const GAP_GROUPS = {
  nachrichten: 'Nachrichten',
  lieferketten: 'Lieferketten',
  rohstoffe: 'Rohstoffe',
  fundamentaldaten: 'Quartalszahlen & Fundamentaldaten',
  konjunktur: 'Konjunktur & Zentralbank',
  rest: 'Rest (Auktion, Orderfluss, Abendhandel, Rauschen)',
};

/** Ursache (Bezeichnung aus causes.js) → Gruppe der Zerlegung */
export function gapGroup(label) {
  const l = String(label ?? '');
  if (/^Nachricht/.test(l)) return 'nachrichten';
  if (/^Lieferkette/.test(l)) return 'lieferketten';
  const c = causeGroup(l);
  if (c === 'rohstoffe') return 'rohstoffe';
  if (c === 'unternehmen' || /Gewinnserie|Gewinnwarnung|Dividende/.test(l)) return 'fundamentaldaten';
  return 'konjunktur';
}

const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Eröffnungslücke des WIBO-10 messen und zerlegen (Werte in Prozent des Index). Aufruf nach der Eröffnungsauktion.
 * @returns {{day: number, at: number, gap: number, parts: Record<string, number>, cap: {pct: number, limit: number, maxUse: number}, top: {title: string, pct: number}[], news: number}}
 */
export function openGapReport(g) {
  const members = [...INDEX_SYMBOLS].map((sym) => g.stocks.get(sym)).filter((s) => s && s.kind === 'stock' && s.prevClose > 0);
  const tot = members.reduce((a, s) => a + s.prevClose * s.baseShares, 0);
  const w = new Map(members.map((s) => [s.symbol, tot ? (s.prevClose * s.baseShares) / tot : 0]));
  const gap = g.index().change;
  // Beitrag einer Ursache zum Index: Σ Gewicht × Kursänderung des Werts durch diese Ursache
  const contrib = (bySym) => Object.entries(bySym).reduce((a, [sym, lr]) => a + (w.get(sym) ?? 0) * Math.expm1(lr), 0) * 100;
  const ledger = g.causes?.gapLedger?.() ?? {};
  const parts = Object.fromEntries(Object.keys(GAP_GROUPS).map((k) => [k, 0]));
  const news = [];
  for (const [label, bySym] of Object.entries(ledger)) {
    const c = contrib(bySym);
    parts[gapGroup(label)] += c;
    if (/^Nachricht: /.test(label)) news.push({ title: label.slice(11), pct: c });
  }
  parts.rest = gap - Object.entries(parts).reduce((a, [k, v]) => a + (k === 'rest' ? 0 : v), 0);
  // Nachrichtendeckel (economy.#closedNews): Meldungen und Lieferketten der Schließzeit je Wert, gewichtet wie im Index
  const key = g.market.lastCloseAt || 0;
  const limit = g.cfg.openGapNewsCap ?? 0;
  let capLr = 0, maxUse = 0;
  for (const s of members) {
    const b = s.closedNews?.key === key ? s.closedNews.sum : 0;
    capLr += (w.get(s.symbol) ?? 0) * Math.expm1(b);
    if (limit > 0) maxUse = Math.max(maxUse, Math.abs(b) / limit);
  }
  const top = news.filter((x) => Math.abs(x.pct) >= 0.005).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 5).map((x) => ({ title: x.title, pct: r2(x.pct) }));
  return {
    day: g.day, at: g.clock.now(), gap: r2(gap),
    parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, r2(v)])),
    cap: { pct: r2(capLr * 100), limit: r2(limit * 100), maxUse: r2(maxUse) },
    top, news: news.length,
  };
}

/** Text der Zerlegung für die Spielleitung */
export function gapText(rep, thr) {
  const parts = Object.entries(GAP_GROUPS).map(([k, name]) => `${name} ${pctDe(rep.parts[k] ?? 0)}`).join(' · ');
  const cap = rep.cap.limit > 0
    ? ` Nachrichtendeckel (${pctDe(rep.cap.limit).replace(/^\+/, '±')} je Wert): im Index ${pctDe(rep.cap.pct)}, stärkster Wert zu ${Math.round(rep.cap.maxUse * 100)} % ausgeschöpft.`
    : ' Nachrichtendeckel abgeschaltet (openGapNewsCap 0).';
  const top = rep.top.length ? ` Stärkste Meldungen der Schließzeit: ${rep.top.map((x, i) => `${i + 1}. „${x.title}“ ${pctDe(x.pct)}`).join('; ')}.` : '';
  return `Der WIBO-10 eröffnet ${pctDe(rep.gap)} gegenüber dem Vortagesschluss (Schwelle ±${String(thr).replace('.', ',')} %). Ursachen (Beitrag zum Index): ${parts}.${cap}${top}`;
}

/** größte Ursachengruppe in Richtung der Lücke (für das Marktereignis) */
function mainCause(rep) {
  const sign = Math.sign(rep.gap);
  const [k, v] = Object.entries(rep.parts).filter(([key]) => key !== 'rest').sort((a, b) => b[1] * sign - a[1] * sign)[0] ?? [];
  return k && v * sign > Math.abs(rep.gap) * 0.25 ? GAP_GROUPS[k] : null;
}

/** Zur Eröffnung: Bericht ablegen, bei großer Lücke Spielleitung und Spieler informieren */
export function onOpenGap(g) {
  const rep = openGapReport(g);
  g.market.lastGap = rep;
  g.metaDirty = true;
  if (g.causes?.state) g.causes.state.gap = null;   // Merkzettel der Schließzeit ist ausgewertet
  const thr = Number(g.cfg.openGapWarnPct) || 0;
  if (!(thr > 0) || !(Math.abs(rep.gap) >= thr)) return rep;
  rep.warned = true;
  const title = `Eröffnungslücke WIBO-10: ${pctDe(rep.gap)}`;
  const text = gapText(rep, thr);
  for (const a of g.players.values()) if (a.isAdmin && !a.rival && !a.banned) g.notify(a.id, { kind: 'admin', title, text: `${text} Details im Admin-Menü unter „Protokoll“ und im Diagnose-Export (kursursachen).` });
  try { g.store.audit('Marktwache', 'openGap', { gap: rep.gap, parts: rep.parts, cap: rep.cap, top: rep.top }); } catch (e) { console.warn('[eröffnungslücke]', e.message); }
  const why = mainCause(rep);
  g.log('market', `Eröffnung deutlich ${rep.gap < 0 ? 'schwächer' : 'stärker'}: WIBO-10 ${pctDe(rep.gap)} gegenüber dem Vortagesschluss${why ? ` – vor allem ${why}` : ''}`);
  return rep;
}
