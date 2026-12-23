// Echte Entscheidungen für ruhige Stunden (Auftrag Takt, docs/BALANCING.md „Takt und Einstieg“):
//
//  1. Entscheidungskarte „Halten, nachkaufen oder absichern?“ – zu Ad-hoc-Meldungen, Quartalszahlen und Ex-Tagen eigener
//     Werte. Sie hat eine Frist (nächster Handelstag), nennt Ursache und Kursziel der Analysten und öffnet bei „Nachkaufen“
//     bzw. „Absichern“ ein vorausgefülltes Orderticket. Am folgenden Handelstag kommt eine Rückmeldung, wie die Wahl lief.
//  2. „Plan für Montag“: an handelsfreien Tagen (Wochenende, Feiertag) eine Karte, die vorgemerkte Orders zählt und zu
//     Werten der Watchlist und des Depots kurze Notizen nimmt (kaufen, verkaufen, halten, beobachten). Am nächsten
//     Handelstag nach der Eröffnung zeigt „Mein Tag“, wie die Werte eröffnet haben und was aus dem Depot geworden ist.
//
// Die Einträge werden wie alle „Mein Tag“-Einträge bei jeder Abfrage aus dem Spielstand berechnet (todo.js meldet sie an).
// Gespeichert wird nur die Wahl (p.decide) bzw. der Plan (p.plan) – beide klein und begrenzt.
import { fmt, fmtEps } from './util.js';
import { tzParts } from './calendar.js';

export const DECIDE_CHOICES = { hold: 'Halten', buy: 'Nachkaufen', hedge: 'Absichern' };
export const PLAN_ACTS = { buy: 'kaufen', sell: 'verkaufen', hold: 'halten', watch: 'beobachten' };
const MAX_CARDS = 3;          // höchstens so viele Entscheidungskarten gleichzeitig
const MAX_LOG = 20;           // gespeicherte Entscheidungen je Spieler
const MAX_NOTES = 8;          // Notizen im Plan
const NOTE_LEN = 80;
const ADHOC_SRC = new Set(['Ad-hoc-Meldung', 'Unternehmensmeldung', 'Ad-hoc']);
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

const pctTxt = (x) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x)).replace(/,00$/, '')} %`;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Ursache für eine Entscheidung zu Wert s heute (oder null) – Ad-hoc vor Zahlen vor Ex-Tag */
function causeOf(g, s, ctx) {
  const f = s.fund;
  const since = ctx.wall - (g.clock.turbo ? (g.cfg.dayMs ?? 600_000) : 16 * 3_600_000);
  const n = (g.news ?? []).find((x) => x.symbol === s.symbol && !x.real && ADHOC_SRC.has(x.source) && (x.ts ?? 0) >= since && !String(x.id ?? '').startsWith('earn-'));
  if (n) return { kind: 'adhoc', icon: 'news', text: `Meldung: „${clip(n.title, 90)}“.` };
  const last = f.quarters?.at(-1);
  if (last && last.day === g.day) return { kind: 'earn', icon: 'bars', text: `Quartalszahlen heute: Gewinn je Aktie ${fmtEps(last.eps)} € (Konsens ${fmtEps(last.est)} €, ${pctTxt(last.surprise * 100)}).` };
  if (f.nextEarningsDay - g.day === 1) return { kind: 'earnNext', icon: 'bars', text: `Quartalszahlen zum nächsten Handelstag, Konsens ${fmtEps(f.consensus)} € je Aktie.` };
  if (f.exDivDay && f.exDivDay - g.day === 1 && f.pendingDividend > 0) return { kind: 'exdiv', icon: 'euro', text: `Ex-Tag zum nächsten Handelstag: ${fmt(f.pendingDividend)} € Dividende je Aktie, der Kurs fällt dann meist um diesen Betrag. Ruhende Orders in ${s.symbol} werden am Ex-Tag gelöscht.` };
  return null;
}

/** Entscheidungskarten (Heute fällig) und Rückmeldungen zu gestrigen Entscheidungen (Im Blick) */
export function decideItems(g, p, ctx) {
  if (p.rival || p.bot) return [];
  const out = [];
  const log = p.decide ?? [];
  const done = new Set(log.map((x) => x.id));
  const cards = [];
  for (const [sym, pos] of Object.entries(p.positions ?? {})) {
    if (!(pos.qty > 0)) continue;
    const s = g.stocks.get(sym);
    if (!s || s.kind !== 'stock' || !s.fund || s.delisted || !(s.last > 0)) continue;
    const id = `dec-${sym}-${g.day}`;
    if (done.has(id)) continue;
    const c = causeOf(g, s, ctx);
    if (!c) continue;
    cards.push({ s, pos, id, c, value: pos.qty * s.last });
  }
  cards.sort((a, b) => b.value - a.value);
  for (const { s, pos, id, c } of cards.slice(0, MAX_CARDS)) {
    const tgt = s.fund.analysts?.target;
    const ctxt = tgt > 0 ? ` Kursziel der Analysten ${fmt(tgt)} € (${pctTxt((tgt / s.last - 1) * 100)} zum Kurs von ${fmt(s.last)} €).` : '';
    const pnl = pos.avgCost > 0 ? ` Du hältst ${pos.qty} Stück, ${pctTxt((s.last / pos.avgCost - 1) * 100)} seit Kauf.` : ` Du hältst ${pos.qty} Stück.`;
    const add = Math.max(1, Math.round(pos.qty / 4));
    out.push({
      id, group: 'today', icon: c.icon, symbol: s.symbol, title: `${s.name}: halten, nachkaufen oder absichern?`,
      detail: `${c.text}${ctxt}${pnl}`, deadline: ctx.dayStart(1), cause: c.kind,
      target: { view: 'handeln', symbol: s.symbol, stab: 'company' },
      decide: [
        { k: 'hold', label: DECIDE_CHOICES.hold },
        { k: 'buy', label: DECIDE_CHOICES.buy, prefill: { symbol: s.symbol, side: 'buy', type: 'limit', qty: add, price: s.last } },
        { k: 'hedge', label: DECIDE_CHOICES.hedge, prefill: { symbol: s.symbol, side: 'sell', type: 'stop', qty: pos.qty } },
      ],
    });
  }
  // Rückmeldung: Entscheidungen des vorigen Handelstags
  for (const r of log) {
    if (r.day !== g.day - 1) continue;
    const s = g.stocks.get(r.sym);
    if (!s || !(r.px > 0)) continue;
    const ch = (s.last / r.px - 1) * 100;
    const qty = p.positions?.[r.sym]?.qty ?? 0;
    const eff = r.k === 'hold' ? (ch >= 0 ? 'Halten hat sich bisher gelohnt.' : 'Beim Halten ging es bisher abwärts.')
      : r.k === 'buy' ? (qty > r.qty ? `Nachgekauft: jetzt ${qty} Stück${ch >= 0 ? ', der Kurs gibt dir recht.' : ', der Kurs liegt noch darunter.'}` : 'Ein Nachkauf ist (noch) nicht ausgeführt.')
        : (g.ex?.condOrders?.some((x) => x.accountId === p.id && x.symbol === r.sym) ? 'Dein Stopp wacht über die Position.' : qty < r.qty ? 'Die Absicherung hat ausgelöst.' : 'Es steht kein Stopp – die Position ist nicht abgesichert.');
    out.push({ id: `decfb-${r.id}`, group: 'watch', icon: 'check', symbol: r.sym, title: `Deine Wahl zu ${s.name}: ${DECIDE_CHOICES[r.k]}`,
      detail: `Kurs seitdem ${pctTxt(ch)} (${fmt(r.px)} € → ${fmt(s.last)} €). ${eff}`, target: { view: 'handeln', symbol: r.sym } });
  }
  return out;
}

/** Wahl auf einer Entscheidungskarte speichern; liefert die Vorbelegung fürs Orderticket (oder null bei „Halten“) */
export function decide(g, p, item, k) {
  if (!DECIDE_CHOICES[k]) throw new Error('Unbekannte Auswahl');
  const opt = item.decide.find((x) => x.k === k);
  const sym = item.symbol;
  const s = g.stocks.get(sym);
  const rec = { id: item.id, sym, k, day: g.day, px: s?.last ?? 0, qty: p.positions?.[sym]?.qty ?? 0, cause: item.cause };
  p.decide = [...(p.decide ?? []).filter((x) => x.id !== item.id), rec].slice(-MAX_LOG);
  g.markDirty(p);
  try { g.diag?.count?.('takt', `entscheidung:${item.cause}:${k}`); } catch { /* egal */ }
  return opt?.prefill ?? null;
}

// ================================================================ Plan für den nächsten Handelstag
function openOrders(g, p) {
  let n = 0;
  for (const s of g.stocks.values()) n += s.book.openOrdersOf(p.id).length;
  return n + (g.ex?.condOrders ?? []).filter((c) => c.accountId === p.id).length;
}

/** Werte, zu denen eine Notiz möglich ist: Watchlist, dann Depot (ohne Duplikate) */
function planSymbols(g, p) {
  const out = [];
  for (const sym of [...(p.watch ?? []), ...Object.keys(p.positions ?? {}).filter((k) => p.positions[k]?.qty)]) {
    const s = g.stocks.get(sym);
    if (s && !s.delisted && !out.includes(sym)) out.push(sym);
  }
  return out.slice(0, MAX_NOTES);
}

export function planItems(g, p, ctx) {
  if (p.rival || p.bot) return [];
  const out = [];
  const plan = p.plan;
  // Rückmeldung am Handelstag, für den der Plan gemacht wurde – erst nach der Eröffnung
  if (plan && plan.for === g.day && !['preopen', 'opening'].includes(g.market.phase) && (plan.notes?.length || plan.orders)) {
    const lines = (plan.notes ?? []).map((x) => {
      const s = g.stocks.get(x.symbol);
      if (!s || !(x.px > 0)) return null;
      const q0 = x.qty ?? 0, q = p.positions?.[x.symbol]?.qty ?? 0;
      const moved = q !== q0 ? `, Bestand ${q0} → ${q}` : '';
      return `${x.symbol} (${PLAN_ACTS[x.act] ?? x.act}): ${pctTxt((s.last / x.px - 1) * 100)} seit dem Plan${moved}`;
    }).filter(Boolean);
    const now = openOrders(g, p);
    const ord = plan.orders ? `Von ${plan.orders} vorgemerkten Orders ${plan.orders - Math.min(plan.orders, now) === 1 ? 'ist 1' : `sind ${plan.orders - Math.min(plan.orders, now)}`} ausgeführt oder erledigt.` : '';
    out.push({ id: `planfb-${plan.for}`, group: 'watch', icon: 'check', title: 'Dein Plan für heute – so ist der Handel gestartet',
      detail: [ord, ...lines].filter(Boolean).join(' · ') || 'Keine Notizen.', target: { view: 'depot' }, btn: 'Zum Depot' });
  }
  if (!g.clock.offDay?.()) return out;
  // Wochenende/Feiertag: Plan für den nächsten Handelstag
  const st = g.phaseInfo ?? g.clock.state();
  const wd = WEEKDAYS[new Date(Date.UTC(...(() => { const x = tzParts(st.openAt, g.cfg.timezone); return [x.y, x.m - 1, x.d]; })())).getUTCDay()];
  const forDay = g.day + 1;
  const mine = plan?.for === forDay ? plan : null;
  const n = openOrders(g, p);
  const notes = mine?.notes ?? [];
  const syms = planSymbols(g, p);
  const rows = syms.map((sym) => { const s = g.stocks.get(sym); const x = notes.find((y) => y.symbol === sym); return { symbol: sym, name: s.name, last: s.last, act: x?.act ?? '', text: x?.text ?? '' }; });
  const has = notes.length > 0 || n > 0;
  out.push({
    id: `plan-${forDay}`, group: has ? 'watch' : 'today', icon: 'calendar', title: `Plan für ${wd}`,
    detail: `${n ? `${n} vorgemerkte ${n === 1 ? 'Order' : 'Orders'}` : 'Noch keine Order vorgemerkt'}${notes.length ? ` · ${notes.length} ${notes.length === 1 ? 'Notiz' : 'Notizen'}` : ''}. Notiere zu deinen Werten, was du ${wd === 'Montag' ? 'am Montag' : `am ${wd}`} tun willst – nach der Eröffnung siehst du hier, wie es lief.`,
    deadline: st.openAt, target: { view: 'markt' }, btn: 'Order vormerken',
    plan: { rows, orders: n, day: wd },
  });
  return out;
}

/** Plan speichern: notes [{symbol, act, text}] (nur Werte aus Watchlist und Depot) */
export function savePlan(g, p, notes) {
  if (!g.clock.offDay?.()) throw new Error('Den Plan gibt es an handelsfreien Tagen');
  if (!Array.isArray(notes)) throw new Error('Notizen fehlen');
  const ok = new Set(planSymbols(g, p));
  const list = [];
  for (const x of notes.slice(0, MAX_NOTES * 2)) {
    const sym = String(x?.symbol ?? '');
    const act = String(x?.act ?? '');
    const text = String(x?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_LEN);
    if (!ok.has(sym) || (!PLAN_ACTS[act] && !text) || list.some((y) => y.symbol === sym)) continue;
    const s = g.stocks.get(sym);
    list.push({ symbol: sym, act: PLAN_ACTS[act] ? act : 'watch', text, px: s.last, qty: p.positions?.[sym]?.qty ?? 0 });
  }
  p.plan = { for: g.day + 1, made: g.day, notes: list.slice(0, MAX_NOTES), orders: openOrders(g, p) };
  g.markDirty(p);
  try { g.diag?.count?.('takt', `plan:${list.length ? 'notiz' : 'leer'}`); } catch { /* egal */ }
  return p.plan;
}
