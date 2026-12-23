// Weitere Seiten mit Aktionen per Taste (ab Firmware 1.5.0, eink/actions.js) und die Countdown-Seite
// (docs/INFOMONITOR.md „Battle-Einladungen, Tippspiel, Order freigeben, Countdown“).
//
//   einladung  Battle-Einladungen: annehmen (acc) / ablehnen (dec) – battles.js respond, wie im Spiel
//   tipps      Tippspiel: offene Fragen des Prognose-Tippspiels (predict.js) und der Montags-Tipp eines laufenden
//              Battles (battleweekend.js). „Weiter“ 1 s wechselt die Auswahl (nx), „Zurück“ 1 s gibt sie ab (ok),
//              „Zurück“ 3 s springt zur nächsten Frage (sk). Montags-Tipp am Gerät grob: tiefer / gleich / höher als der
//              Schluss (±1 %), genauer im Spiel.
//   freigabe   Order freigeben: eine im Spiel VORBEREITETE Order (Orderformular „Am Infomonitor freigeben“) mit doppeltem
//              Druck senden – „Weiter“ 1 s (fr), dann binnen 2 Minuten noch einmal (ok). Nie freie Eingabe am Gerät.
//              Beim Senden dieselben Prüfungen wie im Spiel (g.placeOrder), dazu ein Sicherheitsband: Hat sich der Kurs seit
//              der Vorbereitung oder gegenüber dem Limit zu weit bewegt, lehnt der Server ab. Protokoll im Audit-Log.
//   countdown  großer Countdown zur nächsten Eröffnung, Schlussauktion, zum Handelsschluss bzw. Battle-Ende. Ziffern in der
//              eingebauten 5×7-Schrift der Firmware; ab Firmware 1.9.0 zählt das Gerät sie ohne WLAN weiter (Feld „cg“),
//              ältere Firmware zeigt den Stand des letzten Abrufs.
// Die Seiten hängen über readPage (pages.js) wie die Lese- und Lageseiten am Seitenrahmen: {title, head, model, right, body}.
import { fit, wrap, textWidth } from './fontmetrics.js';
import { BATTLE_MODES, clockOf } from '../battles.js';
import { actState, actHints, hintsSvg } from './actions.js';
import { K, D, L, WH, PX, RX, CW, hm, wd, sameDay, when, num, eur, pct, T, R, Ln, lh, marketStatus } from './pages.js';

export const BATTLE_PAGE = 'einladung';
export const TIPP_PAGE = 'tipps';
export const PREP_PAGE = 'freigabe';
export const CD_PAGE = 'countdown';
/** Seiten dieses Moduls mit Aktionen */
export const ACT2_PAGES = Object.freeze([BATTLE_PAGE, TIPP_PAGE, PREP_PAGE]);
/** Aktions-IDs → Wahl (für „schon abgegeben“) und Text */
export const ACT2_CHOICE = Object.freeze({ acc: 'accept', dec: 'decline', nx: 'next', ok: 'confirm', sk: 'skip', fr: 'arm', ab: 'cancel', vw: 'discard' });
const ACT2_TEXT = { accept: 'angenommen', decline: 'abgelehnt', next: 'Auswahl', confirm: 'gesendet', skip: 'übersprungen', arm: 'freigegeben', cancel: 'abgebrochen', discard: 'verworfen' };
export const act2Text = (choice) => ACT2_TEXT[choice] ?? choice;
/** Blättern in der Seite (Auswahl ändern, nächste Frage, Freigabe vorbereiten/abbrechen): eigene, großzügigere Grenze */
export const NAV_ACTS = Object.freeze(new Set(['nx', 'sk', 'fr', 'ab']));
/** so lange gilt der erste Druck der Freigabe (danach zurück zum Ausgangszustand) */
export const ARM_MS = 2 * 60_000;
/** Freigabe-Fenster einer vorbereiteten Order (Minuten), Vorgabe */
export const PREP_TTL = Object.freeze([15, 60, 240, 1440]);
export const PREP_TTL_DEFAULT = 60;
/** Sicherheitsband (Prozent): Kursbewegung seit der Vorbereitung bzw. Abstand des Limits zum Kurs (g.cfg.einkPrepBandPct) */
export const PREP_BAND_PCT = 5;
/** Montags-Tipp am Gerät: Schritt gegenüber dem Schluss (Prozent) */
export const MON_STEP_PCT = 1;
const TIPS_MAX = 5;

const r2 = (x) => Math.round(x * 100) / 100;
const until = (ts, now, tz) => (Number.isFinite(ts) ? `bis ${sameDay(ts, now, tz) ? hm(ts, tz) : `${wd(ts, tz)} ${hm(ts, tz)}`}` : '');
/** Wanduhr (Battles) → Spieluhr (im Betrieb gleich, im Zeitraffer versetzt) */
const toGame = (g, wall) => wall - (Date.now() - (g.clock?.now?.() ?? Date.now()));
const bandPct = (g) => { const b = Number(g.cfg?.einkPrepBandPct); return b > 0 && b <= 20 ? b : PREP_BAND_PCT; };
/** Fehler, die das Spiel meldet, unverändert ans Gerät (nicht als „Frist abgelaufen“ deuten) */
const refuse = (msg) => Object.assign(new Error(msg), { einkRefuse: true });
function setEink(g, p, patch) {
  p.eink = { ...(p.eink ?? {}), ...patch };
  g.markDirty?.(p);
}

// ================================================================ Battle-Einladungen
function inviteState(g, p, now) {
  const tz = g.cfg.timezone, wall = Date.now();
  const list = [...(g.bat?.invites?.values?.() ?? [])].filter((i) => i && i.to === p.id && i.expiresAt > wall).sort((a, b) => a.expiresAt - b.expiresAt);
  let busy = '';
  try { if (g.bat?.active?.(p.id)) busy = 'Du spielst gerade ein Battle – erst danach annehmen'; } catch { busy = ''; }
  try { const t = g.tour?.engaged?.(p.id); if (t && !busy) busy = `Du spielst im Turnier „${String(t.name ?? '').slice(0, 30)}“`; } catch { /* ohne Turniere */ }
  const inv = list[0] ?? null;
  const row = (i) => ({ from: String(i.fromName ?? g.players.get(i.from)?.name ?? 'Unbekannt').slice(0, 24), mode: String(i.modeName ?? BATTLE_MODES[i.mode]?.name ?? i.mode).slice(0, 30), until: until(toGame(g, i.expiresAt), now, tz) });
  const view = { n: list.length, cur: null, busy, more: list.slice(1, 4).map(row), rest: Math.max(0, list.length - 4) };
  if (!inv) return { kind: 'battle', page2: true, ref: null, key: null, slots: {}, view };
  const opp = g.players.get(inv.from);
  const dur = inv.durationMin ? `${inv.durationMin} Min. Battle-Zeit${clockOf(inv.mode) === 'market' ? ' (Uhr ruht ohne Handel)' : ''}` : 'Wertung am nächsten Handelstag';
  view.cur = { ...row(inv), desc: String(BATTLE_MODES[inv.mode]?.desc ?? '').slice(0, 160), dur, elo: Number.isFinite(opp?.elo) ? Math.round(opp.elo) : null, myElo: Number.isFinite(p.elo) ? Math.round(p.elo) : null };
  const slots = busy ? { p: { id: 'dec', label: 'ablehnen' } } : { n: { id: 'acc', label: 'annehmen' }, p: { id: 'dec', label: 'ablehnen' } };
  return { kind: 'battle', page2: true, item: inv, ref: inv.id, key: `b:${inv.id}:${busy ? 1 : 0}`, until: toGame(g, inv.expiresAt), mine: null, slots, view };
}
function inviteApply(g, p, st, act) {
  const inv = st.item, from = String(inv.fromName ?? 'Gegner').slice(0, 24);
  try {
    g.bat.respond(p, inv.id, act === 'acc');
  } catch (e) { throw refuse(String(e?.message ?? 'Abgelehnt')); }
  return act === 'acc' ? `Battle gegen ${from} angenommen – viel Erfolg` : `Einladung von ${from} abgelehnt`;
}

// ================================================================ Tippspiel (Prognose-Tippspiel, Montags-Tipp)
/** Tipp-Punkte: eine Nachkommastelle nur, wenn nötig */
const tipPts = (x) => num(x, Math.round(x * 10) % 10 ? 1 : 0);
/** offene Tipps des Spielers: Fragen des Prognose-Tippspiels und Werte des Montags-Tipps, nach Tippschluss */
export function openTips(g, p, now) {
  const out = [];
  for (const q of g.predict?.qs ?? []) {
    if (!q || q.status !== 'open' || !(q.lockAt > now) || !Array.isArray(q.options) || q.options.length < 2) continue;
    let pq = null;
    try { pq = g.predict.publicQ(q, p); } catch { pq = null; }
    const opts = q.options.map(([k, l], i) => {
      const pay = pq?.options?.[i]?.pay?.find((x) => x.lvl === 2);
      return { k, label: String(l).slice(0, 30), pay: pay ? `+${tipPts(pay.win)} / ${tipPts(pay.lose)}` : '' };
    });
    out.push({ kind: 'prog', ref: `p:${q.id}`, id: q.id, head: 'Prognose-Tippspiel', title: String(pq?.text ?? q.text ?? '').slice(0, 220), opts, lockAt: q.lockAt,
      mine: q.answers?.[p.id] ? (opts.find((o) => o.k === q.answers[p.id])?.label ?? q.answers[p.id]) : null });
  }
  let bt = null;
  try { bt = g.bat?.active?.(p.id) ?? null; } catch { bt = null; }
  const slot = bt?.wkKind === 'tip' ? g.bat.wk?.slots?.[bt.wkSlot] : null;
  if (slot && !slot.locked && slot.lockAt > now) {
    const mine = slot.entries?.[p.id]?.tip ?? {};
    for (const sym of slot.tip ?? []) {
      const ref = slot.ref?.[sym];
      if (!(ref > 0)) continue;
      const step = MON_STEP_PCT / 100;
      const opts = [['down', 'tiefer', r2(ref * (1 - step))], ['flat', 'gleich', r2(ref)], ['up', 'höher', r2(ref * (1 + step))]]
        .map(([k, l, v]) => ({ k, label: `${l} (${num(v)} €)`, v, pay: '' }));
      const m = Number(mine[sym]);
      const name = String(g.stocks.get(sym)?.name ?? sym).slice(0, 40);
      out.push({ kind: 'mon', ref: `m:${slot.key}:${sym}`, sym, head: 'Montags-Tipp', title: `Eröffnungskurs ${name} (${sym}) am nächsten Handelstag? Schluss ${num(ref)} €`, opts, lockAt: slot.lockAt,
        mine: m > 0 ? `${m > ref ? 'höher' : m < ref ? 'tiefer' : 'gleich'} (${num(m)} €)` : null });
    }
  }
  return out.sort((a, b) => a.lockAt - b.lockAt || (a.kind === 'mon' ? 0 : 1) - (b.kind === 'mon' ? 0 : 1));
}
function tipState(g, p, now) {
  const tz = g.cfg.timezone;
  const items = openTips(g, p, now);
  const todo = items.filter((x) => !x.mine);
  let skip = Array.isArray(p.eink?.tskip) ? p.eink.tskip : [];
  if (todo.length && todo.every((x) => skip.includes(x.ref))) skip = [];   // alle übersprungen: von vorn
  const cur = todo.find((x) => !skip.includes(x.ref)) ?? null;
  const sel = cur && p.eink?.tsel?.ref === cur.ref ? Math.min(cur.opts.length - 1, Math.max(0, p.eink.tsel.i | 0)) : 0;
  const view = {
    n: items.length, open: todo.length,
    cur: cur ? { head: cur.head, title: cur.title, until: until(cur.lockAt, now, tz), pos: todo.indexOf(cur) + 1, of: todo.length,
      opts: cur.opts.map((o, i) => ({ label: o.label, pay: o.pay, sel: i === sel })), mon: cur.kind === 'mon' } : null,
    list: items.slice(0, TIPS_MAX).map((x) => ({ head: x.kind === 'mon' ? 'Montags-Tipp' : 'Tipp', title: x.kind === 'mon' ? `${x.sym} Eröffnung` : x.title, mine: x.mine, cur: x === cur })),
    more: Math.max(0, items.length - TIPS_MAX),
  };
  if (!cur) return { kind: 'tipp2', page2: true, ref: null, key: null, slots: {}, view };
  const next = cur.opts[(sel + 1) % cur.opts.length];
  const slots = { n: { id: 'nx', label: `Wahl: ${fit(next.label.replace(/ \(.*$/, ''), 14, 140)}` }, p: { id: 'ok', label: `${fit(cur.opts[sel].label.replace(/ \(.*$/, ''), 14, 140)} abgeben` } };
  if (todo.length > 1) slots.e = { id: 'sk', label: 'nächste Frage' };
  return { kind: 'tipp2', page2: true, item: cur, sel, ref: cur.ref, key: `t2:${cur.ref}:${sel}:${todo.length}`, until: cur.lockAt, mine: null, slots, view };
}
function tipApply(g, p, st, act) {
  const it = st.item;
  if (act === 'nx') {
    const i = (st.sel + 1) % it.opts.length;
    setEink(g, p, { tsel: { ref: it.ref, i } });
    return `Auswahl: ${it.opts[i].label}`;
  }
  if (act === 'sk') {
    const skip = (Array.isArray(p.eink?.tskip) ? p.eink.tskip : []).filter((x) => x !== it.ref);
    skip.push(it.ref);
    setEink(g, p, { tskip: skip.slice(-20), tsel: null });
    return 'Frage übersprungen';
  }
  const o = it.opts[st.sel];
  if (it.kind === 'prog') g.predict.tip(p, it.id, o.k, 2);
  else {
    const bt = g.bat.active(p.id);
    const slot = bt?.wkSlot ? g.bat.wk.slots[bt.wkSlot] : null;
    const prev = slot?.entries?.[p.id]?.tip ?? {};
    try { g.bat.wkEntry(p, { tip: { ...prev, [it.sym]: o.v } }); } catch (e) {
      const msg = String(e?.message ?? 'Abgelehnt');
      if (/Abgabeschluss/.test(msg)) throw new Error('Frist abgelaufen');
      throw refuse(msg);
    }
  }
  setEink(g, p, { tsel: null });
  return `Tipp${it.kind === 'mon' ? ` ${it.sym}` : ''}: ${o.label} – gespeichert`;
}

// ================================================================ Order freigeben (vorbereitete Order)
const SIDE = { buy: 'Kauf', sell: 'Verkauf' };
const TIF_TEXT = { day: 'bis Handelsschluss', gtc: 'bis auf Widerruf (90 Tage)' };
/** vorbereitete Order (gültig) oder null */
export function prepOf(p, now) {
  const x = p?.eink?.prep;
  return x && typeof x === 'object' && x.until > now ? x : null;
}
/** Freigabe-Fenster des Spielers (Minuten) */
export const prepTtl = (p) => (PREP_TTL.includes(p?.eink?.prepTtl) ? p.eink.prepTtl : PREP_TTL_DEFAULT);
/**
 * Order zur Freigabe am Infomonitor vormerken (PUT /api/eink/prep). Nur Hauptdepot, Market- oder Limit-Order, gültig bis
 * Handelsschluss oder auf Widerruf. Grobe Prüfung hier; beim Senden prüft die Börse alles wie bei jeder Order.
 */
export function setPrep(g, p, o = {}, now = g.clock.now()) {
  if (o === null) { setEink(g, p, { prep: null }); return null; }
  if (o.ttl !== undefined && !o.symbol) {
    const t = Number(o.ttl);
    if (!PREP_TTL.includes(t)) throw new Error('Unbekannte Freigabe-Dauer');
    setEink(g, p, { prepTtl: t });
    return prepView(g, p, now);
  }
  const s = g.stocks.get(String(o.symbol ?? '').toUpperCase());
  if (!s) throw new Error('Unbekanntes Wertpapier');
  if (s.delisted) throw new Error('Dieser Wert ist nicht mehr handelbar');
  if (o.account && o.account !== 'main') throw new Error('Am Infomonitor nur Orders fürs Hauptdepot');
  if (o.venue && o.venue !== 'exchange') throw new Error('Am Infomonitor nur Orders an der Börse (kein Abendhandel)');
  const side = o.side === 'buy' || o.side === 'sell' ? o.side : null;
  if (!side) throw new Error('Ungültige Seite');
  const type = o.type ?? o.orderType ?? 'limit';
  if (type !== 'limit' && type !== 'market') throw new Error('Am Infomonitor nur Limit- oder Market-Orders');
  const qty = Math.floor(Number(o.qty));
  if (!(qty >= 1 && qty <= 1_000_000)) throw new Error('Ungültige Stückzahl');
  let price = null;
  if (type === 'limit') {
    price = Number(o.price);
    if (!(price > 0) || !Number.isFinite(price)) throw new Error('Ungültiges Limit');
    if (s.last > 0 && Math.abs(price / s.last - 1) > 0.2) throw new Error('Limit weicht mehr als 20 % vom Kurs ab');
  }
  const tif = o.tif === 'gtc' ? 'gtc' : 'day';
  if (o.tif && !TIF_TEXT[o.tif]) throw new Error('Am Infomonitor nur „bis Handelsschluss“ oder „bis auf Widerruf“');
  if (o.bracket || o.oco || o.peak || o.trigger) throw new Error('Am Infomonitor nur einfache Orders (ohne Bracket, OCO, Iceberg, Auslöser)');
  const ttl = prepTtl(p);
  const id = `ek${Math.floor(now).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  setEink(g, p, { prep: { id, sym: s.symbol, side, qty, type, price, tif, ref: r2(s.last), at: now, until: now + ttl * 60_000, arm: null } });
  g.store?.audit?.(p.name, 'einkPrep', { sym: s.symbol, side, qty, type, price, tif, ttl });
  return prepView(g, p, now);
}
/** Ansicht fürs Spiel (Infomonitor-Einstellungen, Orderformular) */
export function prepView(g, p, now = g.clock.now()) {
  const x = prepOf(p, now);
  return { prep: x ? { sym: x.sym, side: x.side, qty: x.qty, type: x.type, price: x.price, tif: x.tif, at: x.at, until: x.until } : null, prepTtl: prepTtl(p), prepTtls: PREP_TTL, prepBand: bandPct(g) };
}
/** Abweichungen gegenüber dem Sicherheitsband; '' = alles im Rahmen */
function bandIssue(g, x, s) {
  const band = bandPct(g), last = s?.last;
  if (!(last > 0)) return 'Kein aktueller Kurs';
  const drift = (last / x.ref - 1) * 100;
  if (Math.abs(drift) > band) return `Kurs hat sich seit der Vorbereitung um ${pct(drift, 1)} bewegt (erlaubt ±${num(band, 0)} %)`;
  if (x.type === 'limit') {
    const gap = (x.price / last - 1) * 100;
    if (Math.abs(gap) > band) return `Limit liegt ${num(Math.abs(gap), 1)} % ${gap > 0 ? 'über' : 'unter'} dem Kurs (erlaubt ±${num(band, 0)} %)`;
  }
  return '';
}
function prepState(g, p, now) {
  const tz = g.cfg.timezone;
  const x = prepOf(p, now);
  if (!x) return { kind: 'prep', page2: true, ref: null, key: null, slots: {}, view: { has: false, ttl: prepTtl(p) } };
  const s = g.stocks.get(x.sym);
  const issue = s && !s.delisted ? bandIssue(g, x, s) : 'Wert nicht mehr handelbar';
  const armed = !!x.arm && now - x.arm < ARM_MS;
  let cont = false;
  try { cont = !!s && g.ex.isContinuous(s); } catch { cont = false; }
  const px = x.type === 'limit' ? x.price : s?.last ?? x.ref;
  const view = {
    has: true, sym: x.sym, name: String(s?.name ?? '').slice(0, 50), side: SIDE[x.side], buy: x.side === 'buy', qty: x.qty,
    type: x.type === 'limit' ? `Limit ${num(x.price)} €` : x.side === 'buy' ? 'Market (billigst)' : 'Market (bestens)',
    tif: TIF_TEXT[x.tif], last: s?.last > 0 ? num(s.last) : '–', drift: s?.last > 0 ? pct((s.last / x.ref - 1) * 100, 1) : '', value: eur(x.qty * px),
    market: `${marketStatus(g, now)} – ${cont ? 'geht sofort ins Orderbuch' : 'wird für die nächste Auktion vorgemerkt'}`,
    until: until(x.until, now, tz), issue, armed, armUntil: armed ? hm(x.arm + ARM_MS, tz) : '',
  };
  const slots = armed ? { n: { id: 'ok', label: 'jetzt senden' }, p: { id: 'ab', label: 'abbrechen' } }
    : { n: { id: 'fr', label: 'freigeben' }, p: { id: 'vw', label: 'verwerfen' } };
  // Kurs und Sicherheitsband gehören nicht in den Schlüssel: Bewegt sich der Kurs zwischen Bild und Druck, kommt keine
  // „veraltete Anzeige“, sondern die klare Ablehnung mit Grund (prepApply prüft das Band bei „freigeben“ und „senden“)
  return { kind: 'prep', page2: true, item: x, ref: x.id, key: `o:${x.id}:${armed ? 'a' : '-'}`, until: armed ? x.arm + ARM_MS : x.until, mine: null, slots, view };
}
function prepApply(g, p, st, act, ctx = {}) {
  const x = st.item;
  const now = g.clock.now();
  if (act === 'vw') { setEink(g, p, { prep: null }); g.store?.audit?.(p.name, 'einkPrepDrop', { sym: x.sym, device: ctx.device ?? null }); return 'Vorbereitete Order verworfen'; }
  if (act === 'ab') { setEink(g, p, { prep: { ...x, arm: null } }); return 'Abgebrochen – nichts gesendet'; }
  const s = g.stocks.get(x.sym);
  const issue = s && !s.delisted ? bandIssue(g, x, s) : 'Wert nicht mehr handelbar';
  if (act === 'fr') {
    if (issue) throw refuse(`${issue} – im Spiel neu vorbereiten`);
    setEink(g, p, { prep: { ...x, arm: now } });
    return 'Zum Senden „Weiter“ 1 s noch einmal (2 Min.)';
  }
  // ok: senden – Sicherheitsband, dann dieselben Prüfungen wie im Spiel; clientId verhindert doppelte Orders
  const desc = `${SIDE[x.side]} ${x.qty} × ${x.sym}${x.type === 'limit' ? ` Limit ${num(x.price)} €` : ' Market'}`;
  if (issue) {
    setEink(g, p, { prep: { ...x, arm: null } });
    g.store?.audit?.(p.name, 'einkOrderRefused', { sym: x.sym, side: x.side, qty: x.qty, why: issue, device: ctx.device ?? null });
    throw refuse(`${issue} – nicht gesendet`);
  }
  let ord;
  try {
    ord = g.placeOrder(p, { symbol: x.sym, side: x.side, qty: x.qty, type: x.type, price: x.price ?? undefined, tif: x.tif, clientId: x.id });
  } catch (e) {
    const msg = String(e?.message ?? 'Abgelehnt');
    setEink(g, p, { prep: { ...x, arm: null } });
    g.store?.audit?.(p.name, 'einkOrderRefused', { sym: x.sym, side: x.side, qty: x.qty, why: msg.slice(0, 120), device: ctx.device ?? null });
    throw refuse(msg);
  }
  setEink(g, p, { prep: null });
  g.store?.audit?.(p.name, 'einkOrder', { id: ord?.id ?? null, sym: x.sym, side: x.side, qty: x.qty, type: x.type, price: x.price, tif: x.tif, ref: x.ref, last: s.last, device: ctx.device ?? null });
  try { g.notify?.(p.id, { kind: 'orders', title: 'Order am Infomonitor freigegeben', text: `${desc} – vorbereitet im Spiel, gesendet vom Infomonitor.`, action: { tab: 'depot' } }); } catch { /* Meldung ist Beiwerk */ }
  return `Order gesendet: ${desc}`;
}

// ================================================================ Aktionen dieses Moduls (actions.js)
export function act2State(g, p, id, now) {
  if (id === BATTLE_PAGE) return inviteState(g, p, now);
  if (id === TIPP_PAGE) return tipState(g, p, now);
  if (id === PREP_PAGE) return prepState(g, p, now);
  return null;
}
export function act2Apply(g, p, st, act, ctx) {
  if (st.kind === 'battle') return inviteApply(g, p, st, act);
  if (st.kind === 'tipp2') return tipApply(g, p, st, act);
  return prepApply(g, p, st, act, ctx);
}
/** Seite gerade ohne Inhalt? (für „Leere Seiten überspringen“) */
export function act2Empty(g, p, id, now) {
  if (id === BATTLE_PAGE) return ![...(g.bat?.invites?.values?.() ?? [])].some((i) => i?.to === p.id && i.expiresAt > Date.now());
  if (id === TIPP_PAGE) return !openTips(g, p, now).length;
  if (id === PREP_PAGE) return !prepOf(p, now);
  return false;
}

// ================================================================ Countdown
/** eingebaute Schrift der Firmware (Adafruit GFX, 5×7 in 6×8): Spalten von links, Bit 0 = oberste Zeile */
const GLYPH = {
  0: [0x3e, 0x51, 0x49, 0x45, 0x3e], 1: [0x00, 0x42, 0x7f, 0x40, 0x00], 2: [0x72, 0x49, 0x49, 0x49, 0x46], 3: [0x21, 0x41, 0x49, 0x4d, 0x33],
  4: [0x18, 0x14, 0x12, 0x7f, 0x10], 5: [0x27, 0x45, 0x45, 0x45, 0x39], 6: [0x3c, 0x4a, 0x49, 0x49, 0x31], 7: [0x41, 0x21, 0x11, 0x09, 0x07],
  8: [0x36, 0x49, 0x49, 0x49, 0x36], 9: [0x46, 0x49, 0x49, 0x29, 0x1e], ':': [0x00, 0x00, 0x14, 0x00, 0x00], ' ': [0, 0, 0, 0, 0],
};
/** Lage der großen Ziffern (Hochformat) und Schriftgröße – gleich für Bild und Feld „cg“ (Firmware ab 1.9.0) */
// Zahlen statt PX/CW: pages.js ist beim Laden dieses Moduls noch nicht fertig (Kreisimport); Rand 26, Breite 476
export const CG_BOX = Object.freeze({ x: 26, y: 150, w: 476, h: 124, s: 14 });
/** Größe wie in der Firmware (screens.cpp stampText): kleiner, bis der Text passt */
export function cgSize(text, w = CG_BOX.w, h = CG_BOX.h, s = CG_BOX.s) {
  let sz = Math.max(1, Math.min(16, s));
  while (sz > 1 && (text.length * 6 * sz > w - 4 || 8 * sz > h)) sz--;
  return sz;
}
/** Text in der 5×7-Schrift als Rechtecke, waagrecht mittig wie die Firmware (Flag 4) */
export function pixelText(text, box = CG_BOX, c = K) {
  const sz = cgSize(text, box.w, box.h, box.s);
  const tw = text.length * 6 * sz - sz;
  let x = box.x + Math.trunc((box.w - tw) / 2);
  const y = box.y + Math.trunc((box.h - 8 * sz) / 2);
  const o = [];
  for (const ch of text) {
    const cols = GLYPH[ch] ?? GLYPH[' '];
    cols.forEach((bits, i) => {
      // senkrechte Läufe zusammenfassen (weniger Rechtecke)
      for (let j = 0; j < 8;) {
        if (!((bits >> j) & 1)) { j++; continue; }
        let e = j;
        while (e < 8 && (bits >> e) & 1) e++;
        o.push(`<rect x="${x + i * sz}" y="${y + j * sz}" width="${sz}" height="${(e - j) * sz}" fill="${c}"/>`);
        j = e;
      }
    });
    x += 6 * sz;
  }
  return o.join('');
}
/** „H:MM“ bis zum Ziel wie die Firmware (Minuten aufgerundet); null ab 100 Stunden */
export function cgText(at, now) {
  const rem = Math.floor(at / 1000) - Math.floor(now / 1000);
  if (rem <= 0) return '0:00';
  const mins = Math.floor((rem + 59) / 60);
  if (mins > 99 * 60 + 59) return null;
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
}
/** kurzer Abstand („in 2 Std. 20 Min.“, „in 3 Tagen“) */
function rel(ms) {
  if (!(ms > 0)) return 'jetzt';
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `in ${min} Min.`;
  if (min >= 48 * 60) return `in ${Math.round(min / 1440)} Tagen`;
  const h = Math.floor(min / 60), m = min % 60;
  return `in ${h} Std.${m ? ` ${m} Min.` : ''}`;
}
/** anstehende Zeitpunkte (Spieluhr): Börse und laufendes Battle, frühester zuerst */
export function cdEvents(g, p, now) {
  const out = [];
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  const ph = g.market?.phase;
  const add = (label, at, sub = '') => { if (Number.isFinite(at) && at > now) out.push({ label, at, sub }); };
  if (pv.after) add(pv.after === 'weekend' ? 'Wochenendhandel endet' : 'Abendhandel endet', pv.afterEndsAt);
  if (ph === 'closed') { add('Vorbörse', pv.nextPreOpen, 'Orders sammeln für die Eröffnung'); add('Eröffnung', pv.openAt, 'Eröffnungsauktion, dann fortlaufender Handel'); }
  else if (ph === 'preopen' || ph === 'opening') add('Eröffnung', pv.openAt, 'Ende der Eröffnungsauktion leicht zufällig');
  else if (ph === 'continuous') add('Schlussauktion', pv.closeAt, 'danach Handelsschluss');
  else if (ph === 'closing') add('Handelsschluss', pv.endsAt, 'ungefähr: Ende der Schlussauktion ist zufällig');
  let bt = null;
  try { bt = g.bat?.active?.(p.id) ?? null; } catch { bt = null; }
  if (bt) {
    const opp = String((bt.a === p.id ? bt.bName : bt.aName) ?? 'Gegner').slice(0, 24);
    let v = null;
    try { v = g.bat.view(bt, p.id); } catch { v = null; }
    const end = Number.isFinite(v?.endsAt) ? toGame(g, v.endsAt) : null;
    if (bt.wkKind) {
      const w = g.bat.wk?.slots?.[bt.wkSlot];
      if (w && !w.locked) add(`Abgabeschluss ${bt.modeName ?? 'Battle'}`, w.lockAt, `Battle gegen ${opp}`);
      add('Battle-Wertung', end, `${bt.modeName ?? 'Battle'} gegen ${opp}`);
    } else if (!bt.paused) add('Battle-Ende', end, `${bt.modeName ?? 'Battle'} gegen ${opp}`);
  }
  // nächste Parlamentswahl (nur alle zwei Saisons; nur lesen, government.js pflegt den Termin), wenn sie binnen einer Woche ist
  const el = g.gov?.election;
  if (el && !el.done && el.at - now < 7 * 86_400_000) add('Parlamentswahl', el.at, el.season === g.season?.n ? 'Stimme im Spiel abgeben' : 'Stimmabgabe ab der Wahlsaison');
  return out.sort((a, b) => a.at - b.at);
}
function cdModel(g, p, now) {
  const tz = g.cfg.timezone;
  const ev = cdEvents(g, p, now);
  const big = ev[0] ?? null;
  let paused = '';
  try { const bt = g.bat?.active?.(p.id); if (bt?.paused && !bt.wkKind) paused = Number.isFinite(bt.resumeAt) ? `Battle-Uhr ruht bis ${when(toGame(g, bt.resumeAt), now, tz)}` : 'Battle-Uhr ruht'; } catch { paused = ''; }
  const status = marketStatus(g, now);
  if (!big) return { big: null, status, paused, list: [] };
  const txt = cgText(big.at, now);
  const min = Math.ceil((big.at - now) / 60_000);
  return {
    big: { label: big.label, sub: big.sub, when: `${sameDay(big.at, now, tz) ? 'heute' : wd(big.at, tz)} ${hm(big.at, tz)}`, at: big.at, digits: !!txt,
      // laufender Text (Uhr-Feld, ändert kein Bild); step = grobe Stufe, damit ältere Firmware ab und zu ein frisches Bild bekommt
      countdown: txt ?? `${Math.round(min / 1440)} Tage`, step: Math.floor(min / (min < 120 ? 5 : min < 1440 ? 30 : 360)) },
    status, paused,
    list: ev.slice(1, 5).map((x) => ({ label: x.label, sub: x.sub, when: `${sameDay(x.at, now, tz) ? 'heute' : wd(x.at, tz)} ${hm(x.at, tz)}`, countdown: rel(x.at - now) })),
  };
}
/** Uhr-Feld der Countdown-Seite: „cg“ (ab Firmware 1.9.0; ältere Firmware übergeht die Kennung) */
function cdFields(m, now) {
  const b = m.data?.big;
  if (!b?.digits || !(b.at > now)) return [];
  return [{ k: 'cg', x: CG_BOX.x, y: CG_BOX.y, w: CG_BOX.w, h: CG_BOX.h, s: CG_BOX.s, f: 4, t: Math.floor(b.at / 1000) }];
}

// ================================================================ Zeichnen
const head = (o, y, left, right) => {
  o.push(T(PX, y + 18, fit(String(left).toUpperCase(), 15, CW - (right ? textWidth(right, 16, { weight: 600 }) + 16 : 0), { weight: 700 }), { size: 15, w: 700, c: D, ls: 0.8 }));
  if (right) o.push(T(RX, y + 18, right, { size: 16, w: 600, c: D, a: 'end' }));
};
const emptyCard = (o, y, title, text) => {
  o.push(R(PX + 1, y + 1, CW - 2, 190, { stroke: D, sw: 2, r: 14 }));
  o.push(T(PX + 20, y + 48, fit(title, 26, CW - 40, { weight: 700, family: 'Inter Display' }), { size: 26, w: 700, fam: 'Inter Display' }));
  wrap(text, 18, CW - 40, 5).forEach((l, i) => o.push(T(PX + 20, y + 84 + i * lh(18, 24), l, { size: 18, c: D })));
};
const OLD_FW = (verb) => `${verb} im Spiel oder ab Firmware 1.5.0 per Taste`;
/** Zeile „Begriff ……… Wert“ */
function kv(o, y, k, v, { bold = false } = {}) {
  o.push(T(PX, y, k, { size: 18, c: D }));
  o.push(T(RX, y, fit(v, 19, CW - textWidth(k, 18) - 20, { weight: bold ? 700 : 600 }), { size: 19, w: bold ? 700 : 600, a: 'end' }));
  return y + 30;
}

function inviteBody(d, B) {
  const o = [];
  let y = 70;
  if (!d.n) { emptyCard(o, y, 'Keine offenen Einladungen', 'Fordert dich jemand zum Battle heraus, steht die Einladung hier – mit Modus, Dauer und Frist. Annehmen oder ablehnen geht dann per Taste.'); return o.join(''); }
  const c = d.cur;
  head(o, y, `Einladung zum Battle${d.n > 1 ? ` · 1 von ${d.n}` : ''}`, c.until);
  y += 30;
  o.push(T(PX, y + 34, fit(c.from, 34, CW, { weight: 700, family: 'Inter Display' }), { size: 34, w: 700, fam: 'Inter Display' }));
  o.push(T(PX, y + 62, 'fordert dich heraus', { size: 19, c: D }));
  y += 92;
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 30;
  y = kv(o, y, 'Modus', c.mode, { bold: true });
  if (c.desc) { const ls = wrap(c.desc, 16, CW, 2); ls.forEach((l, i) => o.push(T(PX, y - 4 + i * lh(16, 21), l, { size: 16, c: D }))); y += ls.length * lh(16, 21) + 6; }
  y = kv(o, y, 'Dauer', c.dur);
  if (c.elo) y = kv(o, y, 'Elo', `${c.elo}${c.myElo ? ` (du: ${c.myElo})` : ''}`);
  y += 4;
  if (d.busy) { o.push(R(PX, y, CW, 34, { fill: L, r: 6 })); o.push(T(PX + 12, y + 23, fit(d.busy, 17, CW - 24, { weight: 600 }), { size: 17, w: 600 })); y += 46; }
  if (d.hints) y += hintsSvg(o, d.hints, PX, y, CW, { size: 18 }) + 14;
  else { o.push(T(PX, y + 18, OLD_FW('Annehmen'), { size: 16, c: D })); y += 30; }
  if (d.more.length && y + 60 < B) {
    o.push(Ln(PX, y, RX, y, D, 1));
    y += 26;
    o.push(T(PX, y, 'Weitere Einladungen', { size: 16, w: 700, c: D }));
    for (const m of d.more) {
      if (y + 30 > B) break;
      y += 28;
      o.push(T(PX, y, fit(`${m.from} · ${m.mode}`, 18, CW - 120, { weight: 600 }), { size: 18, w: 600 }));
      o.push(T(RX, y, m.until, { size: 16, c: D, a: 'end' }));
    }
    if (d.rest && y + 28 <= B) o.push(T(PX, y + 26, `+${d.rest} weitere im Spiel`, { size: 16, c: D }));
  }
  return o.join('');
}

function tipBody(d, B) {
  const o = [];
  let y = 70;
  if (!d.n) { emptyCard(o, y, 'Keine offenen Tipps', 'Hier erscheinen die offenen Fragen des Prognose-Tippspiels und – in einem Montags-Tipp-Battle – die Eröffnungskurse zum Tippen. Wählen und abgeben per Taste.'); return o.join(''); }
  const c = d.cur;
  if (c) {
    head(o, y, `${c.head}${c.of > 1 ? ` · ${c.pos} von ${c.of}` : ''}`, `Tippschluss ${c.until.replace(/^bis /, '')}`);
    y += 30;
    const ls = wrap(c.title, 22, CW, 3, { weight: 700 });
    ls.forEach((l, i) => o.push(T(PX, y + 22 + i * 29, l, { size: 22, w: 700 })));
    y += 22 + ls.length * 29 + 4;
    const rowH = c.opts.length > 6 ? 30 : 40;
    const shown = c.opts.length > 8 ? c.opts.slice(Math.max(0, Math.min(c.opts.findIndex((x) => x.sel) - 3, c.opts.length - 8)), undefined).slice(0, 8) : c.opts;
    for (const op of shown) {
      if (op.sel) o.push(R(PX, y, CW, rowH - 4, { fill: K, r: 6 }));
      else o.push(R(PX + 1, y + 1, CW - 2, rowH - 6, { stroke: D, sw: 1.5, r: 6 }));
      const ty = y + (rowH - 4) / 2 + 7;
      o.push(T(PX + 14, ty, fit(op.label, 19, CW - 150, { weight: 700 }), { size: 19, w: 700, c: op.sel ? WH : K }));
      if (op.pay) o.push(T(RX - 12, ty, `${op.pay} Pkt.`, { size: 16, w: 600, c: op.sel ? WH : D, a: 'end' }));
      y += rowH;
    }
    if (c.opts.length > shown.length) { o.push(T(PX, y + 14, `${c.opts.length} Antworten – „Weiter“ blättert weiter`, { size: 15, c: D })); y += 20; }
    y += 8;
    if (d.hints) y += hintsSvg(o, d.hints, PX, y, CW, { size: 18 }) + 12;
    else { o.push(T(PX, y + 18, OLD_FW('Tippen'), { size: 16, c: D })); y += 30; }
    if (c.mon) { o.push(T(PX, y + 6, `Am Gerät: ±${MON_STEP_PCT} % zum Schluss – genauer im Spiel`, { size: 15, c: D })); y += 18; }
  } else {
    o.push(R(PX, y, CW, 56, { fill: K, r: 10 }));
    o.push(T(PX + 16, y + 37, 'Alles getippt', { size: 24, w: 700, c: WH, fam: 'Inter Display' }));
    y += 72;
  }
  o.push(Ln(PX, y + 4, RX, y + 4, K, 2));
  y += 8;
  for (const it of d.list) {
    if (y + 34 > B) break;
    const mine = it.mine ?? (it.cur ? 'jetzt' : 'offen');
    const mw = Math.min(200, textWidth(mine, 16, { weight: 700 }) + 14);
    if (it.cur) o.push(R(PX, y + 4, CW, 30, { fill: L, r: 4 }));
    o.push(T(PX + 6, y + 25, fit(`${it.head} · ${it.title}`, 17, CW - mw - 20, { weight: it.mine ? 400 : 700 }), { size: 17, w: it.mine ? 400 : 700, c: it.mine ? D : K }));
    o.push(R(RX - mw, y + 8, mw, 22, { fill: it.mine ? WH : K, stroke: K, sw: it.mine ? 1.5 : 0, r: 4 }));
    o.push(T(RX - mw / 2, y + 24, fit(mine, 16, mw - 8, { weight: 700 }), { size: 16, w: 700, c: it.mine ? K : WH, a: 'middle' }));
    y += 36;
  }
  if (d.more > 0 && y + 24 <= B) o.push(T(PX, y + 22, `+${d.more} weitere im Spiel`, { size: 16, c: D }));
  return o.join('');
}

function prepBody(d, B) {
  const o = [];
  let y = 70;
  if (!d.has) {
    emptyCard(o, y, 'Keine vorbereitete Order', `Im Spiel im Orderformular „Am Infomonitor freigeben“ wählen: Die Order wartet dann hier ${d.ttl === 60 ? 'eine Stunde' : d.ttl > 60 ? `${d.ttl / 60} Stunden` : `${d.ttl} Minuten`} und geht erst mit doppeltem Tastendruck an die Börse. Neue Orders lassen sich am Gerät nicht eingeben.`);
    return o.join('');
  }
  head(o, y, 'Vorbereitete Order', `verfällt ${d.until.replace(/^bis /, '')}`);
  y += 30;
  const big = `${d.side} ${num(d.qty, 0)} × ${d.sym}`;
  const bw = Math.min(CW, textWidth(big, 34, { weight: 700, family: 'Inter Display' }) + 28);
  o.push(R(PX, y, bw, 52, { fill: d.buy ? K : WH, stroke: K, sw: d.buy ? 0 : 3, r: 8 }));
  o.push(T(PX + 14, y + 38, fit(big, 34, CW - 28, { weight: 700, family: 'Inter Display' }), { size: 34, w: 700, fam: 'Inter Display', c: d.buy ? WH : K }));
  y += 76;
  if (d.name) { o.push(T(PX, y, fit(d.name, 18, CW), { size: 18, c: D })); y += 30; }
  y = kv(o, y, 'Ordertyp', d.type, { bold: true });
  y = kv(o, y, 'Gültig', d.tif);
  y = kv(o, y, 'Kurs jetzt', `${d.last} €${d.drift ? ` (${d.drift} seit Vorbereitung)` : ''}`);
  y = kv(o, y, 'Gegenwert ca.', d.value, { bold: true });
  wrap(d.market, 16, CW, 2).forEach((l) => { o.push(T(PX, y, l, { size: 16, c: D })); y += 21; });
  y += 8;
  if (d.issue) {
    const ls = wrap(`${d.issue} – Freigabe wird abgelehnt. Im Spiel neu vorbereiten oder verwerfen.`, 18, CW - 24, 3, { weight: 600 });
    o.push(R(PX + 1, y + 1, CW - 2, ls.length * 24 + 18, { stroke: K, sw: 3, r: 8 }));
    ls.forEach((l, i) => o.push(T(PX + 12, y + 28 + i * 24, l, { size: 18, w: 600 })));
    y += ls.length * 24 + 30;
  }
  if (d.armed && !d.issue) {
    o.push(R(PX, y, CW, 64, { fill: K, r: 10 }));
    o.push(T(PX + 16, y + 28, 'Wirklich senden?', { size: 22, w: 700, c: WH, fam: 'Inter Display' }));
    o.push(T(PX + 16, y + 52, fit(`„Weiter“ 1 s noch einmal – gilt bis ${d.armUntil}`, 17, CW - 32, { weight: 600 }), { size: 17, w: 600, c: WH }));
    y += 78;
  }
  if (d.hints) y += hintsSvg(o, d.hints, PX, y, CW, { size: 18 }) + 22;
  else { o.push(T(PX, y + 18, 'Freigeben ab Firmware 1.5.0 per Taste, sonst im Spiel ordern', { size: 16, c: D })); y += 30; }
  if (y + 40 < B && !d.armed && !d.issue) wrap('Erst „freigeben“, dann binnen 2 Minuten noch einmal – beim Senden prüft die Börse wie bei jeder Order.', 15, CW, 2).forEach((l) => { o.push(T(PX, y + 6, l, { size: 15, c: D })); y += 20; });
  return o.join('');
}

function cdBody(d, B) {
  const o = [];
  let y = 70;
  const b = d.big;
  if (!b) {
    emptyCard(o, y, 'Kein Termin in Sicht', `${d.status}. Hier erscheint der nächste Börsentermin (Eröffnung, Schlussauktion) oder das Ende deines Battles groß zum Ablesen.`);
    return o.join('');
  }
  o.push(T(PX, y + 30, fit(b.label, 30, CW - 160, { weight: 700, family: 'Inter Display' }), { size: 30, w: 700, fam: 'Inter Display' }));
  o.push(T(RX, y + 30, b.when, { size: 24, w: 700, a: 'end' }));
  o.push(T(PX, y + 58, fit(b.sub, 17, CW), { size: 17, c: D }));
  // große Ziffern: gleiche Lage und Schrift wie das Feld „cg“, das die Firmware ab 1.9.0 jede Minute neu zeichnet
  if (b.digits) {
    o.push(pixelText(b.countdown));
    o.push(T(W2, CG_BOX.y + CG_BOX.h + 22, 'Stunden : Minuten', { size: 18, w: 600, c: D, a: 'middle' }));
  } else o.push(T(W2, CG_BOX.y + 92, b.countdown, { size: 72, w: 700, fam: 'Inter Display', a: 'middle' }));
  y = CG_BOX.y + CG_BOX.h + 40;
  if (d.paused) { o.push(T(W2, y + 22, d.paused, { size: 17, c: D, a: 'middle' })); y += 28; }
  if (d.list.length) {
    y += 10;
    o.push(Ln(PX, y, RX, y, K, 2));
    y += 28;
    o.push(T(PX, y, 'Danach', { size: 16, w: 700, c: D }));
    for (const x of d.list) {
      if (y + 56 > B) break;
      y += 34;
      o.push(T(PX, y, fit(x.label, 20, CW - 150, { weight: 700 }), { size: 20, w: 700 }));
      o.push(T(RX, y, x.when, { size: 20, w: 600, a: 'end' }));
      o.push(T(PX, y + 22, fit(x.sub, 15, CW - 170), { size: 15, c: D }));
      o.push(T(RX, y + 22, x.countdown, { size: 15, c: D, a: 'end' }));
      y += 24;
    }
  }
  return o.join('');
}
const W2 = 264;   // Bildmitte (528 / 2)

/** Aktionen der Seite fürs Modell (Tastenhinweise nur für fähige Geräte) */
function actModel2(g, p, id, ctx) {
  const st = actState(g, p, id, g.clock?.now?.() ?? ctx.now ?? Date.now());
  return { ...(st?.view ?? {}), hints: ctx.act ? actHints(st) : null };
}

/** Seiten für readPage (pages.js): {title, head, model, right, body[, fields]} */
export const AKT_PAGES = {
  [BATTLE_PAGE]: {
    title: 'Battle-Einladungen', head: 'Battle-Einladungen',
    model: (g, p, now, ctx) => actModel2(g, p, BATTLE_PAGE, ctx),
    right: (d) => (d.n ? `${d.n} offen` : 'keine'),
    body: inviteBody,
  },
  [TIPP_PAGE]: {
    title: 'Tippspiel', head: 'Tippspiel',
    model: (g, p, now, ctx) => actModel2(g, p, TIPP_PAGE, ctx),
    right: (d) => (d.n ? `${d.open} offen` : 'keine'),
    body: tipBody,
  },
  [PREP_PAGE]: {
    title: 'Order freigeben', head: 'Order freigeben',
    model: (g, p, now, ctx) => actModel2(g, p, PREP_PAGE, ctx),
    right: (d) => (d.has ? (d.armed ? 'bestätigen' : 'wartet') : 'keine'),
    body: prepBody,
  },
  [CD_PAGE]: {
    title: 'Countdown', head: 'Countdown',
    model: (g, p) => cdModel(g, p, g.clock?.now?.() ?? Date.now()),
    right: (d) => d.status,
    body: cdBody,
    fields: cdFields,
  },
};
