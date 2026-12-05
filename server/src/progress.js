// Fortschritt: Ranglisten (Gesamt, Tag, Woche, Elo, Sharpe), eigener Rang, Ligen mit Auf-/Abstieg,
// Erfahrungspunkte & Level, Tages- und Wochenaufgaben, Saison-Rückblick und Ruhmeshalle.
import { SECTORS, SECTOR_OF } from './world.js';

export const TIERS = ['Bronze', 'Silber', 'Gold', 'Platin', 'Diamant'];

export const QUESTS = {
  daily: [
    { id: 'd_trade3',  kind: 'trade',     n: 3, xp: 30, text: 'Führe 3 Trades aus' },
    { id: 'd_stop',    kind: 'stop',      n: 1, xp: 30, text: 'Sichere eine Position mit Stop-Loss, Trailing-Stop oder OCO ab', alt: { feat: 'advorders', text: 'Sichere eine Position mit einem Stop-Loss ab' } },
    { id: 'd_vote',    kind: 'vote',      n: 1, xp: 25, text: 'Stimme im Parlament ab' },
    { id: 'd_maker',   kind: 'makerfill', n: 1, xp: 35, text: 'Lass eine Limit-Order im Buch ausführen (Maker)' },
    { id: 'd_company', kind: 'company',   n: 2, xp: 20, text: 'Sieh dir 2 Unternehmensprofile an' },
    { id: 'd_profit',  kind: 'profit',    n: 1, xp: 40, text: 'Schließe einen Trade mit Gewinn' },
    { id: 'd_auction', kind: 'auction',   n: 1, xp: 35, text: 'Nimm an einer Eröffnungs- oder Schlussauktion teil' },
    { id: 'd_comment', kind: 'comment',   n: 1, xp: 15, text: 'Schreibe einen Kommentar zu einer Aktie oder Vorlage' },
    { id: 'd_agm',     kind: 'agm',       n: 1, xp: 30, text: 'Stimme auf einer Hauptversammlung ab' },
    { id: 'd_tip',     kind: 'tip',       n: 3, xp: 25, text: 'Gib 3 Tipps im Prognose-Tippspiel ab' },
  ],
  weekly: [
    { id: 'w_trade25', kind: 'trade',        n: 25, xp: 120, text: 'Führe 25 Trades aus' },
    { id: 'w_sectors', kind: 'hold_sectors', n: 4,  xp: 100, text: 'Halte gleichzeitig Aktien aus 4 Sektoren', state: true },
    { id: 'w_battle',  kind: 'battle_play',  n: 2,  xp: 100, text: 'Spiele 2 Battles', feat: 'battles' },
    { id: 'w_win',     kind: 'battle_win',   n: 1,  xp: 120, text: 'Gewinne ein Battle', feat: 'battles' },
    { id: 'w_div',     kind: 'dividend',     n: 1,  xp: 80,  text: 'Kassiere eine Dividende' },
    { id: 'w_return',  kind: 'week_return',  n: 1,  xp: 150, text: 'Erziele +1 % Wochenrendite im Hauptdepot', state: true },
    { id: 'w_vote',    kind: 'vote',         n: 3,  xp: 90,  text: 'Stimme bei 3 Vorlagen ab' },
    { id: 'w_tiphit',  kind: 'tip_hit',      n: 5,  xp: 100, text: 'Liege 5-mal richtig im Prognose-Tippspiel' },
    { id: 'w_evening', kind: 'evening',      n: 2,  xp: 80,  text: 'Handle 2-mal im Abend- oder Wochenendhandel' },
  ],
};
const QUEST_BY_ID = Object.fromEntries([...QUESTS.daily, ...QUESTS.weekly].map((q) => [q.id, q]));
// feat: Aufgabe braucht eine freischaltbare Funktion (unlocks.js) – gestufte Spieler bekommen sie erst, wenn sie frei ist.
// alt: Text für gestufte Spieler, solange die genannte Funktion noch gesperrt ist (die Aufgabe selbst bleibt machbar).

/**
 * Aufgaben an die Freischaltungen anpassen (rein, testbar).
 * - pool: für eine neue Auswahl nur Aufgaben ohne gesperrte Funktion
 * - fair(): bereits vergebene Aufgaben einer gesperrten Funktion ohne Fortschritt durch eine freie ersetzen
 *   (gleiche Liste, nicht doppelt, deterministisch); begonnene oder erledigte Aufgaben bleiben gültig.
 * @param {(feat: string) => boolean} locked
 */
export function questPool(list, locked) { return list.filter((q) => !q.feat || !locked(q.feat)); }
export function questFair(entries, list, locked, seed = '') {
  let changed = false;
  const have = new Set(entries.map((e) => e.id));
  const free = pick(questPool(list, locked).filter((q) => !have.has(q.id)), list.length, `${seed}|fair`);
  for (const e of entries) {
    const def = QUEST_BY_ID[e.id];
    if (!def?.feat || e.done || e.progress > 0 || !locked(def.feat)) continue;
    const nx = free.shift();
    if (!nx) break;
    e.id = nx.id; e.progress = 0; e.done = false;
    changed = true;
  }
  return changed;
}
/** Anzeigetext einer Aufgabe (gestufte Spieler: ohne noch gesperrte Orderarten) */
export const questText = (def, locked) => (def.alt && locked(def.alt.feat) ? def.alt.text : def.text);

export const levelOf = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
export const xpForLevel = (lvl) => (lvl - 1) ** 2 * 100;

function pick(list, n, seed) {
  // deterministisch je Tag/Woche und Spieler, damit Neustarts nichts verändern
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = h % (i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr.slice(0, n);
}

export class Progress {
  constructor(g, saved) {
    this.g = g;
    this.hallOfFame = saved?.hallOfFame ?? [];
    this.board = null;
    this.ranks = new Map();
  }
  snapshot() { return { hallOfFame: this.hallOfFame.slice(0, 30) }; }

  // ================================================================ Spieler
  initPlayer(p) {
    p.xp ??= 0;
    p.league ??= this.#assignLeague(0);
    p.quests ??= null;
    p.dayStartEquity ??= this.g.cfg.startCash;
    p.weekStartEquity ??= this.g.cfg.startCash;
    p.eqHist ??= [];
    this.#rotate(p);
  }

  /** zählt für Ligen/Saisonwertung? Rivalen nur, wenn das Admin-Menü es erlaubt */
  #competes(p) { return !p.rival || (!!this.g.cfg.rivalsInLeagues && p.rival.active); }

  #assignLeague(tier) {
    const size = this.g.cfg.leagueSize;
    const counts = new Map();
    for (const q of this.g.players.values()) if (q.league?.tier === tier && this.#competes(q)) counts.set(q.league.group, (counts.get(q.league.group) ?? 0) + 1);
    let group = 1;
    while ((counts.get(group) ?? 0) >= size) group++;
    return { tier, group };
  }

  /** Funktion für gestufte Spieler noch gesperrt? (Bestandsspieler ohne p.unl: nie – hier wird kein Stand angelegt) */
  #locker(p) {
    const st = p.unl;
    if (!st || st.all || p.rival || !this.g.unl) return () => false;
    return (feat) => { try { return !!this.g.unl.lockOf(p, feat); } catch { return false; } };
  }

  #rotate(p) {
    const { day, week } = this.g.clock.localDay();
    const q = (p.quests ??= { day: null, week: null, daily: [], weekly: [] });
    const gated = !!p.unl && !p.unl.all;
    const locked = gated ? this.#locker(p) : null;
    if (q.day !== day) {
      q.day = day;
      q.daily = pick(locked ? questPool(QUESTS.daily, locked) : QUESTS.daily, 3, `${day}|${p.id}`).map((x) => ({ id: x.id, progress: 0, done: false }));
    }
    if (q.week !== week) {
      q.week = week;
      q.weekly = pick(locked ? questPool(QUESTS.weekly, locked) : QUESTS.weekly, 3, `${week}|${p.id}`).map((x) => ({ id: x.id, progress: 0, done: false }));
      p.weekStartEquity = this.g.equity(p);
    }
    // einmal je Tag (und direkt nach der Registrierung): vergebene Aufgaben gesperrter Funktionen fair ersetzen
    if (gated && q.fair !== q.day) {
      q.fair = q.day;
      if (questFair(q.daily, QUESTS.daily, locked, `${q.day}|${p.id}`) | questFair(q.weekly, QUESTS.weekly, locked, `${q.week}|${p.id}`)) this.g.markDirty(p);
    }
  }

  addXp(p, n) {
    if (!p || !n) return;
    const before = levelOf(p.xp ?? 0);
    p.xp = (p.xp ?? 0) + n;
    const after = levelOf(p.xp);
    this.g.markDirty(p);
    if (after > before) {
      this.g.sendTo(p.id, { type: 'levelUp', level: after });
      this.g.notify(p.id, { kind: 'level', title: `Level ${after} erreicht!`, text: 'Weiter so – neue Aufgaben warten.' });
    }
  }

  #complete(p, entry) {
    const def = QUEST_BY_ID[entry.id];
    entry.done = true;
    this.addXp(p, def.xp);
    const text = questText(def, this.#locker(p));
    this.g.sendTo(p.id, { type: 'quest', quest: { ...def, alt: undefined, text, ...entry } });
    this.g.notify(p.id, { kind: 'quest', title: 'Aufgabe erledigt', text: `${text} (+${def.xp} XP)`, action: { tab: 'quests' } });
  }

  /** Ereignis zählt für passende Aufgaben */
  event(p, kind, n = 1) {
    if (!p || this.g.players.get(p.id) !== p) return;
    this.g.onb?.event(p, kind);   // geführter Einstieg (onboarding.js)
    if (kind === 'tip' || kind === 'agm' || kind === 'evening') this.g.after?.clanEvent(p, kind);
    this.#rotate(p);
    for (const list of [p.quests.daily, p.quests.weekly]) {
      for (const e of list) {
        const def = QUEST_BY_ID[e.id];
        if (e.done || def.kind !== kind || def.state) continue;
        e.progress = Math.min(def.n, e.progress + n);
        if (e.progress >= def.n) this.#complete(p, e);
      }
    }
    this.g.markDirty(p);
  }

  /** zustandsabhängige Aufgaben (gehaltene Sektoren, Wochenrendite) */
  #stateQuests(p) {
    const sectors = new Set(Object.entries(p.positions).filter(([, x]) => x.qty > 0).map(([s]) => SECTOR_OF[s])).size;
    const weekRet = this.g.equity(p) / Math.max(1, p.weekStartEquity ?? this.g.cfg.startCash) - 1;
    for (const e of p.quests.weekly) {
      const def = QUEST_BY_ID[e.id];
      if (e.done || !def.state) continue;
      const v = def.kind === 'hold_sectors' ? sectors : weekRet >= 0.01 ? 1 : 0;
      if (v !== e.progress) { e.progress = Math.min(def.n, v); this.g.markDirty(p); }
      if (e.progress >= def.n) this.#complete(p, e);
    }
  }

  quests(p) {
    this.#rotate(p);
    const locked = p.unl && !p.unl.all ? this.#locker(p) : () => false;
    const map = (list) => list.map((e) => { const def = QUEST_BY_ID[e.id]; const { alt, ...rest } = def; return { ...rest, text: questText(def, locked), ...e }; });
    const lvl = levelOf(p.xp ?? 0);
    return {
      daily: map(p.quests.daily), weekly: map(p.quests.weekly), day: p.quests.day, week: p.quests.week,
      xp: p.xp ?? 0, level: lvl, levelFrom: xpForLevel(lvl), levelTo: xpForLevel(lvl + 1),
    };
  }

  // ================================================================ Takt
  periodic() {
    for (const p of this.g.players.values()) {
      if (p.banned) continue;
      this.#rotate(p);
      this.#stateQuests(p);
    }
  }

  newDay() {
    for (const p of this.g.players.values()) {
      p.dayStartEquity = this.g.equity(p);
      this.#rotate(p);
      this.g.markDirty(p);
    }
  }

  dayClose() {
    for (const p of this.g.players.values()) {
      if (p.banned) continue;
      p.eqHist ??= [];
      p.eqHist.push(Math.round(this.g.equity(p) * 100) / 100);
      if (p.eqHist.length > 400) p.eqHist.shift();
      this.g.markDirty(p);
    }
    this.refresh();
  }

  // ================================================================ Ranglisten
  #sharpe(p) {
    const h = p.eqHist ?? [];
    if (h.length < 5) return null;
    const r = [];
    for (let i = 1; i < h.length; i++) r.push(h[i] / h[i - 1] - 1);
    const mean = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, r.length - 1));
    return sd > 1e-9 ? (mean / sd) * Math.sqrt(this.g.cfg.daysPerYear) : null;
  }

  /** Kennzeichen „Agent“: in dieser Saison per MCP gehandelt oder aktiver, in dieser Saison benutzter Handelsschlüssel */
  #agent(p) { return !p.rival && (p.mcpSeason === this.g.season.n || !!this.g.agentOf?.(p.id)); }

  refresh() {
    const g = this.g, cfg = g.cfg;
    // pausierte Rivalen tauchen nicht auf; aktive stehen mit Kennzeichen in den Ranglisten
    const active = [...g.players.values()].filter((p) => !p.banned && (!p.rival || p.rival.active));
    const rows = active.map((p) => {
      const eq = g.equity(p);
      return {
        id: p.id, name: p.name, equity: eq, returnPct: (eq / cfg.startCash - 1) * 100, trades: p.trades ?? 0,
        dayPct: (eq / Math.max(1, p.dayStartEquity ?? cfg.startCash) - 1) * 100,
        weekPct: (eq / Math.max(1, p.weekStartEquity ?? cfg.startCash) - 1) * 100,
        sharpe: this.#sharpe(p), level: levelOf(p.xp ?? 0), tier: TIERS[p.league?.tier ?? 0], league: p.league,
        ranked: (p.trades ?? 0) >= cfg.minTradesRanked, achievements: p.achievements.length,
        ...(p.rival ? { bot: true, outside: !cfg.rivalsInLeagues } : {}),
        ...(this.#agent(p) ? { agent: true } : {}),
      };
    });
    const ranked = rows.filter((r) => r.ranked).sort((a, b) => b.equity - a.equity);
    // „außer Konkurrenz“: Rivalen stehen in der Liste, nehmen aber keinen Rang weg
    const competing = ranked.filter((r) => !r.outside);
    this.ranks = new Map(competing.map((r, i) => [r.id, { rank: i + 1, of: competing.length }]));
    let n = 0;
    for (const r of ranked) r.rank = r.outside ? null : ++n;
    const strip = ({ id, league, ranked: _r, ...r }) => r;
    const top = (list, key) => [...list].sort((a, b) => b[key] - a[key]).slice(0, 50).map(strip);
    this.rows = rows;
    this.board = {
      season: { ...g.season },
      minTrades: cfg.minTradesRanked,
      equity: ranked.slice(0, 50).map(strip),
      unranked: rows.filter((r) => !r.ranked).length,
      day: top(ranked, 'dayPct'),
      week: top(ranked, 'weekPct'),
      sharpe: top(ranked.filter((r) => r.sharpe !== null), 'sharpe'),
      elo: active.filter((p) => p.battleStats.w + p.battleStats.l + p.battleStats.d > 0)
        .map((p) => ({ name: p.name, elo: Math.round(p.elo), ...p.battleStats, ...(p.rival ? { bot: true } : {}) })).sort((a, b) => b.elo - a.elo).slice(0, 50),
      hallOfFame: this.hallOfFame.slice(0, 20),
      clans: g.clubs ? g.clubs.ranking(rows).filter((c) => c.rank).slice(0, 30) : [],
      tournamentHall: g.tour ? g.tour.hall.slice(0, 20) : [],
      yearHall: g.career ? g.career.hall.slice(0, 12) : [],   // Jahresmeister (career.js)
    };
    return this.board;
  }

  leaderboard() { return this.board ?? this.refresh(); }
  rankOf(pid) { return this.ranks.get(pid) ?? null; }

  /** eigene Liga: Gruppe mit Tabelle, Auf-/Abstiegszonen */
  league(p) {
    if (!this.rows) this.refresh();
    const lg = p.league ?? { tier: 0, group: 1 };
    const members = this.rows.filter((r) => r.league?.tier === lg.tier && r.league?.group === lg.group && !r.outside).sort((a, b) => b.returnPct - a.returnPct);
    const n = members.length;
    const zone = n >= 10 ? 5 : n >= 6 ? 2 : 0;
    return {
      tier: TIERS[lg.tier], tierIndex: lg.tier, group: lg.group, tiers: TIERS, size: this.g.cfg.leagueSize,
      promote: lg.tier < TIERS.length - 1 ? zone : 0, relegate: lg.tier > 0 ? zone : 0,
      table: members.map((r, i) => ({ pos: i + 1, name: r.name, bot: !!r.bot, agent: !!r.agent, returnPct: r.returnPct, trades: r.trades, me: r.id === p.id, level: r.level })),
    };
  }

  // ================================================================ Saison
  /** Am Saisonende: Rückblick je Spieler, Ruhmeshalle, Podium, Auf-/Abstieg. Liefert Map pid → Rückblick. */
  seasonEnd() {
    const g = this.g, cfg = g.cfg;
    this.refresh();
    const ranked = this.board.equity.filter((x) => !x.outside);
    const recaps = new Map();
    const n = this.ranks.size;
    for (const p of g.players.values()) {
      if (p.banned) continue;
      const eq = g.equity(p);
      const r = this.ranks.get(p.id);
      let stats = null;
      try { stats = g.store.journalStats(p.id, g.season.n); } catch { /* egal */ }
      recaps.set(p.id, {
        season: g.season.n, returnPct: (eq / cfg.startCash - 1) * 100, equity: eq, rank: r?.rank ?? null, of: n,
        percentile: r ? Math.round((1 - (r.rank - 1) / Math.max(1, n)) * 100) : null,
        trades: p.trades ?? 0, bestTrade: stats?.best ?? 0, worstTrade: stats?.worst ?? 0, winRate: stats?.winRate ?? 0,
        sharpe: this.#sharpe(p), tier: TIERS[p.league?.tier ?? 0], xp: p.xp ?? 0, level: levelOf(p.xp ?? 0),
      });
    }
    this.hallOfFame.unshift({
      season: g.season.n, endedAt: Date.now(),
      top: ranked.slice(0, 10).map((x, i) => ({ rank: i + 1, name: x.name, returnPct: x.returnPct, equity: x.equity })),
    });
    if (this.hallOfFame.length > 50) this.hallOfFame.pop();
    ranked.slice(0, 3).forEach((x, i) => { const p = g.byName(x.name); if (p) g.unlock(p, ['season_gold', 'season_silver', 'season_bronze'][i]); });
    this.#leagueRollover(recaps);
    return recaps;
  }

  #leagueRollover(recaps) {
    const groups = new Map();
    for (const p of this.g.players.values()) {
      if (p.banned || !this.#competes(p)) continue;
      const k = `${p.league?.tier ?? 0}|${p.league?.group ?? 1}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    }
    const newTier = new Map();
    for (const list of groups.values()) {
      list.sort((a, b) => (recaps.get(b.id)?.returnPct ?? 0) - (recaps.get(a.id)?.returnPct ?? 0));
      const zone = list.length >= 10 ? 5 : list.length >= 6 ? 2 : 0;
      list.forEach((p, i) => {
        const t = p.league?.tier ?? 0;
        let nt = t;
        if (i < zone && t < TIERS.length - 1) nt = t + 1;
        else if (i >= list.length - zone && t > 0) nt = t - 1;
        newTier.set(p.id, nt);
        const rc = recaps.get(p.id);
        if (rc) rc.leagueChange = nt > t ? 'Aufstieg' : nt < t ? 'Abstieg' : 'Klassenerhalt';
        if (rc) Object.assign(rc, { newTier: TIERS[nt], tierIndex: t, leaguePos: i + 1, leagueN: list.length });   // Platz in der Gruppe (career.js)
      });
    }
    // neu gruppieren: zufällig innerhalb der Stufe
    const byTier = new Map();
    for (const [pid, t] of newTier) { if (!byTier.has(t)) byTier.set(t, []); byTier.get(t).push(pid); }
    for (const [t, ids] of byTier) {
      ids.sort(() => Math.random() - 0.5);
      ids.forEach((pid, i) => {
        const p = this.g.players.get(pid);
        p.league = { tier: t, group: Math.floor(i / this.g.cfg.leagueSize) + 1 };
        this.g.markDirty(p);
      });
    }
  }
}

export { SECTORS };
