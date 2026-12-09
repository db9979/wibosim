// Saisonziele zum Auswählen: Zu Saisonbeginn (bis Tag X der Saison) wählt jeder Spieler bis zu zwei persönliche
// Ziele aus einer festen Liste. Der Fortschritt steht in „Mein Tag“ und im Dialog „Saisonziele“, ausgewertet wird am
// Saisonende (vor dem Zurücksetzen der Depots). Belohnung: Erfahrungspunkte und Abzeichen – kein Spielgeld.
// Das Ergebnis steht im Saisonrückblick (seasonreview.js holt es über reviewPart).
//
// Sparsam: Nur Spieler mit gewählten Zielen werden verfolgt. Beim Wählen wird der Stand einmal aus dem Journal der
// Saison nachgerechnet, danach zählt noteFill (aus game.recordFill) mit – ein paar Vergleiche je Ausführung.
// Depotwert und Rückgang kommen aus p.seasonTrack (Tagesschlüsse, seasonreview.js) und dem aktuellen Depotwert.
import { settings } from './settings.js';
import { maxDrawdown } from './seasonreview.js';
import { registerTodo } from './todo.js';

const DAY = 86_400_000;
const r1 = (x) => Math.round((Number(x) || 0) * 10) / 10;
const TRADE_KINDS = new Set(['trade', 'auction', 'evening']);
const isDeriv = (k) => String(k ?? '').startsWith('deriv');
/** so viele Trades braucht es mindestens, damit „Halte durch“-Ziele (Index, Rückgang, ohne Hebel) zählen */
export const GOAL_MIN_TRADES = 5;

/**
 * Die Ziele. check(k) → {state: 'ok'|'open'|'failed', value: Text, pct: 0..1}
 * k: {returnPct, indexPct, dd, sectors, lever, short, closed, wins, trades, final}
 */
export const GOALS = {
  index: {
    title: 'Schlage den WIBO-10', icon: 'trophy', desc: 'Beende die Saison mit mehr Rendite als der Leitindex WIBO-10 (mindestens 5 Trades).',
    check: (k) => {
      const a = k.returnPct - k.indexPct;
      const enough = k.trades >= GOAL_MIN_TRADES;
      return { state: a > 0 && enough ? 'ok' : 'open', value: `${a >= 0 ? '+' : '−'}${r1(Math.abs(a)).toLocaleString('de-DE')} Prozentpunkte zum Index${enough ? '' : ` · ${k.trades} von ${GOAL_MIN_TRADES} Trades`}`, pct: !enough ? 0.5 * k.trades / GOAL_MIN_TRADES : a > 0 ? 1 : Math.max(0.05, Math.min(0.9, 0.9 + a / 20)) };
    },
  },
  drawdown: {
    title: 'Höchstens 15 % Rückgang', icon: 'shield-check', desc: 'Dein Depot fällt nie mehr als 15 % unter seinen bisherigen Höchststand (maximaler Rückgang, mindestens 5 Trades).',
    check: (k) => {
      const failed = k.dd > 15;
      const enough = k.trades >= GOAL_MIN_TRADES;
      return { state: failed ? 'failed' : enough && k.final ? 'ok' : 'open', value: `größter Rückgang bisher ${r1(k.dd).toLocaleString('de-DE')} %${enough ? '' : ` · ${k.trades} von ${GOAL_MIN_TRADES} Trades`}`, pct: failed ? 0 : Math.max(0, 1 - k.dd / 15) };
    },
  },
  sectors: {
    title: 'Breit gestreut', icon: 'pie', desc: 'Kaufe in dieser Saison Aktien aus mindestens 4 verschiedenen Branchen.',
    check: (k) => ({ state: k.sectors >= 4 ? 'ok' : 'open', value: `${Math.min(k.sectors, 4)} von 4 Branchen`, pct: Math.min(1, k.sectors / 4) }),
  },
  nolever: {
    title: 'Ohne Hebel und Leerverkauf', icon: 'scales', desc: 'Die ganze Saison ohne Optionsscheine, Turbos und Leerverkäufe handeln (mindestens 5 Trades).',
    check: (k) => {
      const failed = k.lever || k.short;
      const enough = k.trades >= GOAL_MIN_TRADES;
      return { state: failed ? 'failed' : enough && k.final ? 'ok' : 'open', value: failed ? (k.lever ? 'Hebelprodukt gekauft' : 'Leerverkauf eröffnet') : `bisher sauber · ${Math.min(k.trades, GOAL_MIN_TRADES)} von ${GOAL_MIN_TRADES} Trades`, pct: failed ? 0 : Math.min(1, k.trades / GOAL_MIN_TRADES) };
    },
  },
  wende: {
    title: 'Wette auf die Wende', icon: 'refresh', desc: 'Kaufe eine Firma im Niedergang und halte sie, bis sie in dieser Saison in die Erneuerung kommt (Lebenszyklus unter „Strategie & Vorstand“).',
    check: (k) => ({ state: k.wende >= 1 ? 'ok' : 'open', value: k.wende >= 1 ? `Wende erwischt${k.wende > 1 ? ` (${k.wende}×)` : ''}` : k.nbHeld ? `${k.nbHeld} im Niedergang gekaufte Firma${k.nbHeld > 1 ? 'n' : ''} im Depot – noch keine Wende` : 'noch keine Firma im Niedergang gekauft', pct: k.wende >= 1 ? 1 : k.nbHeld ? 0.5 : 0 }),
  },
  hitrate: {
    title: 'Treffsicher', icon: 'target', desc: 'Mindestens 20 abgeschlossene Trades mit einer Trefferquote über 50 %.',
    check: (k) => {
      const rate = k.closed ? k.wins / k.closed : 0;
      return { state: k.closed >= 20 && rate > 0.5 ? 'ok' : 'open', value: `${k.closed} von 20 Trades · Trefferquote ${Math.round(rate * 100)} %`, pct: Math.min(1, k.closed / 20) * (rate > 0.5 ? 1 : 0.8) };
    },
  },
};
export const GOAL_IDS = Object.keys(GOALS);

/** Leerer Zähler für eine Saison */
const freshTrack = () => ({ sec: [], lever: false, short: false, closed: 0, wins: 0, lk: null, lt: 0 });

/** Eine Ausführung in den Zähler einrechnen (rein, testbar). pos: Bestand nach der Ausführung, sector: Branche */
export function trackFill(t, f, { pos = 0, sector = null } = {}) {
  if (isDeriv(f.kind)) { if (f.side === 'buy') t.lever = true; return t; }
  if (!TRADE_KINDS.has(f.kind)) return t;
  if (f.side === 'buy' && sector && !t.sec.includes(sector)) t.sec.push(sector);
  if (f.side === 'sell' && pos < 0) t.short = true;
  const pnl = Number(f.realized) || 0;
  if (pnl) {
    // Teilausführungen derselben Order zählen als ein Trade
    const key = `${f.symbol}|${f.side}`;
    if (!(t.lk === key && f.ts - t.lt <= 120_000)) { t.closed++; if (pnl > 0) t.wins++; }
    t.lk = key; t.lt = f.ts;
  }
  return t;
}

export class SeasonGoals {
  constructor(g) {
    this.g = g;
  }

  get cfg() { return settings.game; }
  get maxPick() { return Math.max(1, Math.min(3, Number(this.cfg.expGoalsMax) || 2)); }
  get pickDays() { return Math.max(1, Number(this.cfg.expGoalsPickDays) || 7); }
  get on() { return this.cfg.expGoals !== false; }

  /** Tag der laufenden Saison (1 = erster Tag; Saisons laufen nach der Wanduhr) */
  seasonDay(now = Date.now()) { return Math.max(1, Math.floor((now - (this.g.season?.startedAt ?? now)) / DAY) + 1); }
  canPick(now = Date.now()) { return this.on && this.seasonDay(now) <= this.pickDays; }

  #mine(p) { const s = p.seasonGoals; return s && s.n === this.g.season.n ? s : null; }

  /** Ziele wählen (bis Tag X auch ändern). ids: Liste aus GOAL_IDS */
  pick(p, ids, now = Date.now()) {
    if (!this.on) throw new Error('Saisonziele sind zurzeit abgeschaltet.');
    if (!this.canPick(now)) throw new Error(`Saisonziele lassen sich nur bis Tag ${this.pickDays} der Saison wählen.`);
    const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter((x) => GOALS[x]);
    if (!list.length) throw new Error('Bitte mindestens ein Ziel wählen.');
    if (list.length > this.maxPick) throw new Error(`Höchstens ${this.maxPick} Ziele.`);
    const cur = this.#mine(p);
    p.seasonGoals = { n: this.g.season.n, ids: list, at: now, track: cur?.track ?? this.#rebuild(p), result: null };
    this.g.markDirty(p);
    this.g.todo?.touch(p.id);
    return this.view(p, now);
  }

  /** Zähler einmalig aus den Ausführungen der Saison nachrechnen (Bestand je Wert wird mitgeführt) */
  #rebuild(p) {
    const g = this.g, n = g.season.n;
    const t = freshTrack();
    let fills = [];
    try { fills = g.store.seasonFills(p.id, n); } catch { /* keine Datenbank */ }
    fills = [...fills, ...(g.pendingFills ?? []).filter((f) => f.owner === p.id && f.season === n)];
    const pos = new Map();
    for (const f of fills) {
      if (f.account !== p.id) continue;   // nur das Hauptdepot
      if (TRADE_KINDS.has(f.kind)) pos.set(f.symbol, (pos.get(f.symbol) ?? 0) + (f.side === 'buy' ? f.qty : -f.qty));
      const s = g.stocks.get(f.symbol);
      trackFill(t, f, { pos: pos.get(f.symbol) ?? 0, sector: s?.kind === 'stock' ? s.sector : null });
    }
    if (Object.values(p.positions ?? {}).some((x) => x?.qty < 0)) t.short = true;
    if (Object.keys(p.derivs ?? {}).length) t.lever = true;
    return t;
  }

  /** Aus game.recordFill: Zähler der Spieler mit gewählten Zielen fortschreiben (nur Hauptdepot) */
  noteFill(f) {
    if (!f || f.account !== f.owner) return;
    const p = this.g.players.get(f.owner);
    const s = p && this.#mine(p);
    if (!s || s.result) return;
    const st = this.g.stocks.get(f.symbol);
    trackFill(s.track, f, { pos: p.positions?.[f.symbol]?.qty ?? 0, sector: st?.kind === 'stock' ? st.sector : null });
  }

  /** Kennzahlen für die Prüfung */
  #figures(p, final = false) {
    const g = this.g, s = this.#mine(p);
    const t = s?.track ?? freshTrack();
    const start = g.cfg.startCash;
    const eq = g.equity(p);
    const st = g.review?.state;
    let idx = null;
    try { idx = g.index().value; } catch { idx = null; }
    const indexPct = st?.i0 > 0 && idx > 0 ? (idx / st.i0 - 1) * 100 : 0;
    const pts = p.seasonTrack?.n === g.season.n ? p.seasonTrack.pts.map((x) => x.e) : [];
    return {
      returnPct: (eq / start - 1) * 100, indexPct, dd: maxDrawdown([start, ...pts, eq]), sectors: t.sec.length,
      lever: t.lever, short: t.short, closed: t.closed, wins: t.wins, trades: p.trades ?? 0, final,
      // Wette auf die Wende (npcstrat.js): erwischte Wenden und noch gehaltene Käufe im Niedergang
      wende: p.wende?.n === g.season.n ? p.wende.hits ?? 0 : 0,
      nbHeld: Object.entries(p.positions ?? {}).filter(([sym, x]) => x?.qty > 0 && g.stocks.get(sym)?.strat?.nb?.[p.id]?.n === g.season.n).length,
    };
  }

  /** Fortschritt je gewähltem Ziel */
  progress(p, final = false) {
    const s = this.#mine(p);
    if (!s) return [];
    if (s.result) return s.result;
    const k = this.#figures(p, final);
    return s.ids.filter((id) => GOALS[id]).map((id) => ({ id, title: GOALS[id].title, icon: GOALS[id].icon, desc: GOALS[id].desc, ...GOALS[id].check(k) }));
  }

  /** Ansicht für den Dialog */
  view(p, now = Date.now()) {
    const s = this.#mine(p);
    return {
      enabled: this.on, season: this.g.season.n, seasonDay: this.seasonDay(now), pickDays: this.pickDays, canPick: this.canPick(now), max: this.maxPick,
      xp: this.cfg.expGoalXp ?? 150, minTrades: GOAL_MIN_TRADES,
      list: GOAL_IDS.map((id) => ({ id, title: GOALS[id].title, desc: GOALS[id].desc, icon: GOALS[id].icon })),
      picked: s?.ids ?? [], progress: this.progress(p), done: !!s?.result,
    };
  }

  /** Saisonende (nach der Wertung, vor dem Zurücksetzen): auswerten, belohnen, Ergebnis am Spieler ablegen */
  seasonEnd() {
    const g = this.g;
    const xp = Math.max(0, Number(this.cfg.expGoalXp ?? 150) || 0);
    for (const p of g.players.values()) {
      const s = this.#mine(p);
      if (!s || s.result || p.banned || p.rival) continue;
      const res = this.progress(p, true).map((x) => ({ ...x, state: x.state === 'ok' ? 'ok' : 'failed' }));
      s.result = res;
      const hits = res.filter((x) => x.state === 'ok').length;
      if (hits) {
        p.goalsDone = (p.goalsDone ?? 0) + hits;
        if (xp) g.prog?.addXp?.(p, xp * hits);
        g.unlock?.(p, 'goal_first');
        if (hits >= 2) g.unlock?.(p, 'goal_double');
        if (p.goalsDone >= 5) g.unlock?.(p, 'goal_five');
      }
      g.social?.notify?.(p.id, {
        kind: 'season', title: hits ? `Saisonziele: ${hits} von ${res.length} erreicht` : 'Saisonziele diesmal verfehlt',
        text: res.map((x) => `${x.title}: ${x.state === 'ok' ? 'erreicht' : 'verfehlt'}`).join(' · ') + (hits && xp ? ` – +${xp * hits} XP.` : '.'),
        action: { recap: true },
      });
      g.markDirty(p);
    }
  }

  /** Für den Saisonrückblick: gewählte Ziele mit Fortschritt (laufend) bzw. Ergebnis (Saisonende) */
  reviewPart(p, n = this.g.season.n) {
    const s = p.seasonGoals;
    if (!s || s.n !== n) return null;
    const list = s.result ?? this.progress(p);
    return { final: !!s.result, list: list.map(({ id, title, icon, state, value }) => ({ id, title, icon, state, value })), hits: list.filter((x) => x.state === 'ok').length };
  }
}

// „Mein Tag“: Ziele wählen (bis Tag X) bzw. Fortschritt der gewählten Ziele
registerTodo('seasongoals', (g, p) => {
  const sg = g.exp?.goals;
  if (!sg?.on || p.rival) return [];
  const s = p.seasonGoals?.n === g.season.n ? p.seasonGoals : null;
  if (!s) {
    if (!sg.canPick()) return [];
    const left = sg.pickDays - sg.seasonDay();
    return [{ id: `goals-pick-${g.season.n}`, group: 'today', icon: 'flag', title: 'Saisonziele wählen',
      detail: `Bis zu ${sg.maxPick} persönliche Ziele für diese Saison – Belohnung: Abzeichen und Erfahrung. ${left <= 0 ? 'Heute ist der letzte Tag.' : `Noch ${left + 1} Tag${left ? 'e' : ''} Zeit.`}`,
      target: { act: 'seasonGoals' }, btn: 'Ziele wählen' }];
  }
  if (s.result) return [];
  return sg.progress(p).map((x) => ({ id: `goal-${x.id}`, group: 'watch', icon: x.icon, title: `Saisonziel: ${x.title}`,
    // ohne laufende Prozentwerte: sonst würde „Mein Tag“ bei jeder Kursbewegung neu verschickt
    detail: `${x.state === 'ok' ? 'Zurzeit erreicht' : x.state === 'failed' ? 'Leider verfehlt' : 'Auf dem Weg'}${['sectors', 'hitrate'].includes(x.id) ? ` – ${x.value}` : ''}. Wertung am Saisonende.`, target: { act: 'seasonGoals' }, btn: 'Ansehen' }));
});
