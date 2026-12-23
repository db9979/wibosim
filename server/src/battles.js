// Battles: Herausforderungen, Schnell-Battle per Elo-Warteschlange (mit Index-Bot als Ersatz),
// Revanche, Live-Verlauf, Zuschauen. Modi: Hauptdepot, Arena, Nur Long, 3 Aktien, Krypto; Wochenend-Modi ohne Handel
// (Montags-Tipp, Wochenend-Portfolio, battleweekend.js); Sondermodi nur in Sonderturnieren.
// Battle-Uhr (battleclock.js): Aktien-Battles zählen nur Zeit, in der gehandelt werden kann – endsAt ist der Zähler
// (verschiebt sich während einer Pause), die Ansicht zeigt das voraussichtliche Ende samt künftiger Pausen.
// Krypto-Battles laufen durchgehend, Wochenend-Modi enden mit ihrer Wertung (fester Termin).
import { uid, pctDe } from './util.js';
import { pickThree } from './indices.js';
import { SECTORS } from './world.js';
import { activeBetween, projectEnd, resumeAt } from './battleclock.js';
import { WeekendSlots } from './battleweekend.js';
import { battleEndMsg } from './inboxtext.js';

export const BATTLE_MODES = {
  classic:  { name: 'Klassisch', desc: 'Prozentuale Entwicklung des Hauptdepots' },
  arena:    { name: 'Arena',     desc: 'Eigenes Battle-Depot mit gleichem Startkapital, alles erlaubt' },
  longonly: { name: 'Nur Long',  desc: 'Eigenes Battle-Depot, keine Leerverkäufe' },
  picks:    { name: '3 Aktien',  desc: 'Eigenes Battle-Depot, nur drei zufällig gezogene Aktien handelbar (je eine aus Leitindex, Mid und Small Caps)' },
  crypto:   { name: 'Krypto',    desc: 'Eigenes Battle-Depot, nur WiboCoin und andere rund um die Uhr gehandelte Werte – die Battle-Uhr läuft durchgehend, auch nachts und am Wochenende', clock: 'always' },
  // Wochenend-Modi (ohne Handel): nur zwischen Handelsschluss vor einem freien Tag und dem Abgabeschluss am Vorabend
  montip:   { name: 'Montags-Tipp', desc: 'Kein Handel: Beide tippen bis zum Vorabend die Eröffnungskurse ausgewählter Aktien am nächsten Handelstag – gewinnt, wer nach der Eröffnungsauktion im Schnitt näher dran liegt', weekend: 'tip' },
  wkpf:     { name: 'Wochenend-Portfolio', desc: 'Kein Handel: Bis zum Vorabend ein Musterdepot mit Zielgewichten zusammenstellen – gewertet wird die Entwicklung bis 12 Uhr am nächsten Handelstag', weekend: 'pf' },
  // Sondermodi (nur in Sonderturnieren, specialevents.js) – nicht für Einladungen und Schnell-Battles
  smallcaps:  { name: 'Nur Nebenwerte', desc: 'Eigenes Battle-Depot, nur Aktien aus dem Segment der Nebenwerte (Small Caps) handelbar', special: true },
  nolever:    { name: 'Ohne Hebel',     desc: 'Eigenes Battle-Depot, keine Hebelprodukte und keine Leerverkäufe – nur echte Aktien', special: true },
  sectorduel: { name: 'Branchen-Duell', desc: 'Eigenes Battle-Depot, jede Seite handelt nur die Aktien einer zugelosten Branche – Branche gegen Branche', special: true },
};
const BOT_ID = 'bot:index';
/** feste Spielstärke des Index-Bots: Mit der Elo des Gegners als Maß brachte jeder Sieg +8, gleich wie stark man ist */
export const BOT_ELO = 1000;
const BOT_NAME = 'Indexfonds-Bot';
const eloExpected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));
/** gültiger Modus (nur eigene Schlüssel – kein 'constructor'/'__proto__') */
export const isBattleMode = (mode) => typeof mode === 'string' && Object.hasOwn(BATTLE_MODES, mode);
/** Sondermodus (nur in Sonderturnieren) */
export const isSpecialMode = (mode) => isBattleMode(mode) && !!BATTLE_MODES[mode].special;
/** Wochenend-Modus ohne Handel ('tip' | 'pf') oder null */
export const weekendKind = (mode) => (isBattleMode(mode) ? BATTLE_MODES[mode].weekend ?? null : null);
/** Uhr eines Modus: 'market' (ruht ohne Handel), 'always' (Krypto), 'fixed' (Wochenend-Modi: Termin der Wertung) */
export const clockOf = (mode) => (weekendKind(mode) ? 'fixed' : BATTLE_MODES[mode]?.clock ?? 'market');
/** Ein Satz Erklärung zum Start eines Battles (Nachricht an beide Seiten) */
export function battleIntro(bt, cash) {
  if (bt.mode === 'classic') return 'Es zählt die Entwicklung deines Hauptdepots – handle wie gewohnt.';
  if (bt.wkKind === 'tip') return 'Tippe bis zum Abgabeschluss die Eröffnungskurse der ausgewählten Aktien. Gewertet wird nach der Eröffnungsauktion.';
  if (bt.wkKind === 'pf') return 'Stelle bis zum Abgabeschluss dein Wochenend-Portfolio mit Zielgewichten zusammen. Handeln musst du nicht.';
  const clock = bt.clock === 'always' ? 'Die Battle-Uhr läuft rund um die Uhr.' : 'Die Battle-Uhr läuft nur, solange gehandelt werden kann.';
  return `Du startest mit ${Number(cash).toLocaleString('de-DE')} € Bargeld im Battle-Depot. Kaufe dort Werte – im Battle zählt nur dieses Depot. ${clock}`;
}

export class Battles {
  constructor(g, saved) {
    this.g = g;
    this.list = saved?.list ?? [];
    this.invites = new Map(Object.entries(saved?.invites ?? {}));
    this.queue = new Map(); // pid -> { ts, mode, durationMin, elo }
    this.spectators = new Map(); // battleId -> Set<pid>
    this.endHooks = [];          // (bt) => void – nach Ende, Annullierung oder Abbruch (z. B. Turniere)
    this.wk = new WeekendSlots(g, saved?.wk);
    this.projCache = null;       // voraussichtliches Ende je Dauer (Formular), kurz zwischengespeichert
    // Battle-Uhr: laufende Battles übernehmen – bisher gelaufene Zeit zählt, Pausen gelten ab jetzt
    for (const bt of this.list) {
      if (bt.status !== 'running' || bt.clock) continue;
      Object.assign(bt, { clock: clockOf(bt.mode), lastTick: Date.now(), pausedMs: 0, paused: false });
    }
    // Reparatur: Bis 0.16.0 galt jeder von der Bot-Erkennung erfasste Mensch (p.bot = deren Zustand) als Index-Bot.
    // Solche laufenden Battles haben kein Depot für Spieler B und falsche Startwerte → annullieren.
    for (const bt of this.list) {
      if (!bt.bot || bt.b === BOT_ID) continue;
      bt.bot = false;
      if (bt.status === 'running') Object.assign(bt, { status: 'annulled', winner: null, aReturn: 0, bReturn: 0, reason: 'Technischer Fehler beim Start – Battle annulliert, bitte neu starten' });
    }
    // Battle-Depots ohne laufendes Battle (z. B. Absturz zwischen Depot- und Metadaten-Speicherung) entfernen,
    // bevor die Orders wiederhergestellt werden – sonst lägen herrenlose Orders im Buch
    const live = new Set(this.list.filter((b) => b.status === 'running').flatMap((b) => [b.aAcc, b.bAcc]).filter(Boolean));
    for (const acc of [...g.battleAccounts.values()]) {
      if (acc.battleId && !live.has(acc.id)) { g.battleAccounts.delete(acc.id); g.deletedAccounts.add(acc.id); }
    }
  }
  /** Hook registrieren, der bei jedem Battle-Ende aufgerufen wird */
  onEnd(fn) { this.endHooks.push(fn); }
  #emitEnd(bt) {
    for (const fn of this.endHooks) { try { fn(bt); } catch (e) { console.warn('[battle-hook]', e.message); } }
  }
  snapshot() {
    const keep = new Set(this.list.filter((b) => b.status === 'running' && b.wkSlot).map((b) => b.wkSlot));
    return { list: this.list.slice(0, 300), invites: Object.fromEntries(this.invites), wk: this.wk.snapshot(keep) };
  }

  durations() { return this.g.clock.turbo ? [5, 15, 30, 60, 240, 1440] : [60, 240, 1440, 2880, 7200, 10080]; }
  active(pid) { return this.list.find((x) => x.status === 'running' && (x.a === pid || x.b === pid)); }

  /** Wer noch in einem laufenden Turnier ist, beginnt keine anderen Battles (sonst verlöre er dort kampflos) */
  #notInTournament(p, self = true) {
    const t = this.g.tour?.engaged(p?.id);
    if (!t) return;
    throw new Error(self ? `Du spielst gerade im Turnier „${t.name}“ – andere Battles erst nach deinem Ausscheiden oder dem Turnierende`
      : `${p.name} spielt gerade im Turnier „${t.name}“ und kann erst danach wieder herausgefordert werden`);
  }

  #validate(durationMin, mode) {
    if (!isBattleMode(mode)) throw new Error('Ungültiger Battle-Modus');
    if (isSpecialMode(mode)) throw new Error('Diesen Modus gibt es nur in Sonderturnieren');
    if (weekendKind(mode)) {   // feste Dauer bis zur Wertung am nächsten Handelstag
      if (!this.wk.window()) throw new Error(this.#wkClosedMsg(mode));
      return 0;
    }
    durationMin = Math.round(Number(durationMin));
    if (!this.durations().includes(durationMin)) throw new Error('Ungültige Dauer');
    return durationMin;
  }

  #wkClosedMsg(mode) {
    return `„${BATTLE_MODES[mode].name}“ gibt es nur vom Handelsschluss vor einem freien Tag (z. B. Freitag) bis zum Abgabeschluss am Vorabend des nächsten Handelstags (${this.g.cfg.battleWkLock ?? '20:00'} Uhr)`;
  }

  /** Battle-Zeit kann laufen (Börse offen, Auktionen, Abend- oder Wochenendhandel)? */
  #tradable() {
    const ph = this.g.market?.phase;
    return ph === 'opening' || ph === 'continuous' || ph === 'closing' || !!this.g.afterHours?.();
  }
  get #pauseOn() { return this.g.cfg.battlePauseClosed !== false; }

  challenge(p, opponentName, durationMin, mode = 'classic') {
    const g = this.g;
    const o = g.byName(opponentName);
    if (!o || o.banned) throw new Error('Gegner nicht gefunden');
    if (o.id === p.id) throw new Error('Du kannst dich nicht selbst herausfordern');
    durationMin = this.#validate(durationMin, mode);
    if (this.active(p.id) || this.active(o.id)) throw new Error('Einer der Spieler ist bereits in einem Battle');
    this.#notInTournament(p); this.#notInTournament(o, false);
    const recent = [...this.invites.values()].filter((i) => i.from === p.id && Date.now() - i.ts < 60_000).length;
    if (recent >= 5) throw new Error('Zu viele Einladungen – bitte kurz warten');
    const inv = { id: uid(5), from: p.id, to: o.id, fromName: p.name, toName: o.name, durationMin, mode, modeName: BATTLE_MODES[mode].name, ts: Date.now(), expiresAt: Date.now() + g.cfg.battleInviteMin * 60_000 };
    this.invites.set(inv.id, inv);
    g.sendTo(o.id, { type: 'battleInvite', invite: inv });
    g.notify(o.id, { kind: 'battle', title: `${p.name} fordert dich heraus!`, text: `${BATTLE_MODES[mode].name}, ${durationMin ? `${durationMin} Minuten Battle-Zeit` : 'bis zur Wertung am nächsten Handelstag'}. Annehmen unter „Battles“.`, email: 'battle', action: { tab: 'battles' } });
    return inv;
  }

  respond(p, inviteId, accept) {
    const inv = this.invites.get(inviteId);
    if (!inv || inv.to !== p.id) throw new Error('Einladung nicht gefunden');
    this.invites.delete(inviteId);
    if (Date.now() > inv.expiresAt) throw new Error('Einladung ist abgelaufen');
    if (!accept) { this.g.sendTo(inv.from, { type: 'battleDeclined', by: p.name }); return null; }
    if (this.active(inv.from) || this.active(inv.to)) throw new Error('Ein Spieler ist bereits in einem Battle');
    this.#notInTournament(p); this.#notInTournament(this.g.players.get(inv.from), false);
    return this.start(this.g.players.get(inv.from), p, inv.mode, inv.durationMin);
  }

  /** Revanche: gleiche Bedingungen, neue Einladung an den letzten Gegner */
  rematch(p, battleId) {
    const bt = this.list.find((b) => b.id === battleId && (b.a === p.id || b.b === p.id));
    if (!bt || bt.status === 'running') throw new Error('Battle nicht gefunden');
    const opp = bt.a === p.id ? bt.b : bt.a;
    if (opp === BOT_ID) return this.queueJoin(p, bt.mode, bt.durationMin, true);
    return this.challenge(p, this.g.players.get(opp)?.name, bt.durationMin, bt.mode);
  }

  queueJoin(p, mode = 'arena', durationMin, botNow = false) {
    durationMin = this.#validate(durationMin ?? this.durations()[1], mode);
    if (this.active(p.id)) throw new Error('Du bist bereits in einem Battle');
    this.#notInTournament(p);
    this.queue.set(p.id, { ts: Date.now(), mode, durationMin, elo: p.elo });
    if (botNow) this.#matchBot(p.id);
    return { queued: !botNow, waitingSince: Date.now() };
  }
  queueLeave(p) { this.queue.delete(p.id); }

  #matchmake() {
    const now = Date.now();
    const entries = [...this.queue.entries()].sort((a, b) => a[1].ts - b[1].ts);
    const used = new Set();
    for (const [pid, q] of entries) {
      if (used.has(pid)) continue;
      if (this.active(pid) || this.g.tour?.engaged(pid)) { this.queue.delete(pid); continue; }   // inzwischen anderweitig im Battle bzw. im Turnier
      const tol = 100 + ((now - q.ts) / 1000) * 5;
      const match = entries.find(([oid, o]) => oid !== pid && !used.has(oid) && !this.active(oid) && !this.g.tour?.engaged(oid) && o.mode === q.mode && o.durationMin === q.durationMin && Math.abs(o.elo - q.elo) <= tol);
      if (match) {
        used.add(pid); used.add(match[0]);
        this.queue.delete(pid); this.queue.delete(match[0]);
        this.start(this.g.players.get(pid), this.g.players.get(match[0]), q.mode, q.durationMin);
      } else if (now - q.ts > (this.g.clock.turbo ? 60_000 : 300_000)) {
        this.#matchBot(pid);
      }
    }
  }

  #matchBot(pid) {
    const q = this.queue.get(pid);
    const p = this.g.players.get(pid);
    this.queue.delete(pid);
    if (!p || !q) return;
    // lieber ein Rivale mit Charakter als der Indexfonds-Bot
    const r = this.g.rivals?.opponentFor(q);
    if (r && r.id !== pid && !this.g.tour?.engaged(r.id)) { try { this.start(p, r, q.mode, q.durationMin); return; } catch { /* dann eben der Index-Bot */ } }
    this.start(p, { id: BOT_ID, name: BOT_NAME, elo: BOT_ELO, bot: true }, q.mode, q.durationMin);
  }

  /**
   * Startet ein laufendes Battle direkt (ohne Einladung) – genutzt von Einladung, Warteschlange und Turnieren.
   * @param {any} a Spieler A @param {any} b Spieler B (oder Index-Bot) @param {string} mode @param {number} durationMin
   * @param {object} [meta] zusätzliche Felder am Battle, z. B. {tournament: {id, name, round, match}}
   */
  start(a, b, mode, durationMin, meta = {}) {
    const g = this.g;
    if (!isBattleMode(mode)) throw new Error('Ungültiger Battle-Modus');
    if (!a || !b) throw new Error('Spieler nicht gefunden');
    const vsBot = b.id === BOT_ID;   // nicht p.bot – das ist der Zustand der Bot-Erkennung
    if (this.active(a.id) || (!vsBot && this.active(b.id))) throw new Error('Ein Spieler ist bereits in einem Battle');
    const now = Date.now();
    const wkKind = weekendKind(mode);
    let slot = null;
    if (wkKind) {
      // Turnierrunden nach der ersten nutzen dasselbe Fenster (Abgabe gilt weiter, Wertung sofort)
      const sib = meta.tournament ? this.list.find((x) => x.tournament?.id === meta.tournament.id && x.wkSlot)?.wkSlot : null;
      slot = this.wk.forStart(sib);
      if (!slot) throw new Error(this.#wkClosedMsg(mode));
      durationMin = Math.max(1, Math.round((this.wk.wall(this.wk.evalAt(slot, wkKind)) - now) / 60_000));
    }
    const clock = clockOf(mode);
    const bt = {
      id: uid(5), a: a.id, b: b.id, aName: a.name, bName: b.name, mode, modeName: BATTLE_MODES[mode].name,
      startedAt: now, endsAt: now + durationMin * 60_000, durationMin, status: 'running', bot: vsBot, series: [],
      clock, lastTick: now, pausedMs: 0, paused: false, ...meta,
    };
    if (slot) Object.assign(bt, { wkSlot: slot.key, wkKind, endsAt: this.wk.wall(this.wk.evalAt(slot, wkKind)), aStart: 1, bStart: 1, rules: {} });
    if (vsBot) { bt.botElo = BOT_ELO; bt.botIndex = g.index().value; bt.botBeta = +(0.9 + Math.random() * 0.2).toFixed(2); }
    if (slot) { /* kein Depot: Abgabe statt Handel */ } else if (mode === 'classic') {
      // Hauptdepot: Wertung nach latenter Steuer wie in der Saisonrangliste (game.rankEquity) – Realisieren im Duell
      // kostet dann nicht mehr als Liegenlassen
      bt.aStart = g.rankEquity(a);
      bt.bStart = vsBot ? 1 : g.rankEquity(b);
    } else {
      const rules = {};
      const side = {};   // abweichende Regeln je Seite (Branchen-Duell)
      if (mode === 'longonly') rules.noShort = true;
      // je eine Aktie aus Leitindex, Mid und Small Caps (indices.js)
      if (mode === 'picks') rules.symbols = pickThree([...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted), (sym) => g.indices?.segOf(sym) ?? 'large');
      if (mode === 'smallcaps') { rules.symbols = smallCapSymbols(g); rules.label = 'Nebenwerte (Small Caps)'; }
      if (mode === 'nolever') { rules.noShort = true; rules.noLever = true; }
      if (mode === 'crypto') {
        rules.symbols = [...g.stocks.values()].filter((s) => s.allDay && !s.delisted).map((s) => s.symbol).sort();
        if (!rules.symbols.length) throw new Error('Gerade gibt es keinen rund um die Uhr gehandelten Wert');
        Object.assign(rules, { label: 'Krypto (rund um die Uhr)', kinds: ['crypto'], allDay: true });
        if (vsBot) { bt.botSym = rules.symbols.includes('WIBC') ? 'WIBC' : rules.symbols[0]; bt.botIndex = g.stocks.get(bt.botSym).last; }
      }
      if (mode === 'sectorduel') {
        const [x, y] = duelSectors(g, meta.sectors);
        rules.duel = { a: { key: x.key, name: x.name }, b: { key: y.key, name: y.name } };
        side.aAcc = { symbols: x.symbols, label: `Branche ${x.name}` };
        side.bAcc = { symbols: y.symbols, label: `Branche ${y.name}` };
      }
      for (const [pl, key] of [[a, 'aAcc'], [b, 'bAcc']]) {
        if (pl.id === BOT_ID) continue;
        const acc = {
          id: `b:${bt.id}:${pl.id}`, owner: pl.id, battleId: bt.id, name: `${pl.name} (Battle)`,
          cash: g.cfg.battleCash, startCash: g.cfg.battleCash, positions: {}, realized: 0, fees: 0, trades: 0, rules: side[key] ? { ...rules, ...side[key] } : rules,
        };
        g.battleAccounts.set(acc.id, acc);
        g.markDirty(acc);
        bt[key] = acc.id;
      }
      bt.aStart = g.cfg.battleCash;
      bt.bStart = vsBot ? 1 : g.cfg.battleCash;   // Index-Bot rechnet relativ (Start = 1)
      bt.rules = rules;
    }
    this.list.unshift(bt);
    if (this.list.length > 500) this.list.pop();
    g.metaDirty = true;   // Battle-Liste im selben Takt wie die neuen Battle-Depots speichern
    this.queue.delete(a.id); this.queue.delete(b.id);
    if (clock === 'market' && this.#pauseOn && !this.#tradable()) this.#setPaused(bt, true, false);
    if (slot) for (const pl of [a, b]) if (pl.rival) this.wk.autoEntry(pl, bt);
    g.log('battle', `Battle gestartet: ${a.name} vs. ${b.name} (${bt.modeName}, ${slot ? `Wertung ${new Date(bt.endsAt).toLocaleString('de-DE', { timeZone: g.cfg.timezone })}` : `${durationMin} Min.`})${bt.tournament ? ` – ${bt.tournament.name}` : ''}`);
    const intro = battleIntro(bt, g.cfg.battleCash);
    for (const id of [a.id, b.id]) g.sendTo(id, { type: 'battle', battle: this.view(bt, id), intro });
    if (Date.now() >= (g.season?.endsAt ?? 0) - this.#seasonLead()) this.#warnSeasonCut(bt);   // kurz vor Saisonende gestartet
    g.prog.event(a, 'battle_play');
    if (!vsBot) g.prog.event(b, 'battle_play');
    return bt;
  }

  #equity(bt, side) {
    const g = this.g;
    if (bt[side] === BOT_ID) return 1 + (((bt.botSym ? g.stocks.get(bt.botSym)?.last ?? bt.botIndex : g.index().value) / bt.botIndex) - 1) * bt.botBeta;
    const acc = bt.mode === 'classic' ? g.players.get(bt[side]) : g.battleAccounts.get(bt[`${side}Acc`]);
    if (!acc) return bt[`${side}Start`];
    return bt.mode === 'classic' ? g.rankEquity(acc) : g.equity(acc);   // Battle-Depots sind steuerfrei
  }

  /** Rendite (bzw. Wertung der Wochenend-Modi) beider Seiten */
  #returns(bt) {
    if (bt.wkKind) return { aReturn: this.wk.score(bt, bt.a), bReturn: this.wk.score(bt, bt.b, bt.b === BOT_ID) };
    return { aReturn: (this.#equity(bt, 'a') / bt.aStart - 1) * 100, bReturn: (this.#equity(bt, 'b') / bt.bStart - 1) * 100 };
  }

  /**
   * Ansicht eines laufenden Battles. endsAt = voraussichtliches Ende (mit künftigen Pausen der Battle-Uhr), remainMs =
   * restliche Battle-Zeit, paused/resumeAt = Uhr ruht bis …; wk = Wochenend-Modus (eigene Abgabe nur für pid).
   */
  view(bt, pid = null) {
    if (bt.status !== 'running') return bt;
    const { proj, ...rest } = bt;
    const v = { ...rest, ...this.#returns(bt), endsAt: this.projEnd(bt), remainMs: Math.max(0, bt.endsAt - Date.now()) };
    if (bt.wkSlot) v.wk = this.wk.view(bt, pid);
    if (this.seasonCut(bt)) v.seasonCut = this.g.season.endsAt;
    return v;
  }

  /** Voraussichtliches Ende (Wanduhr): Restzeit über den Börsenkalender verteilt; kurz zwischengespeichert */
  projEnd(bt) {
    if (bt.clock !== 'market' || !this.#pauseOn) return bt.endsAt;
    const now = Date.now();
    const ttl = this.g.clock.turbo ? Math.max(1000, Math.min(60_000, (Number(this.g.cfg.dayMs) || 60_000) / 30)) : 60_000;
    const c = bt.proj;
    if (c && c.at <= now && now - c.at < ttl && c.base === bt.endsAt) return c.end;
    const off = now - this.g.clock.now();
    let end;
    try { end = Math.round(projectEnd(this.g.clock, now - off, Math.max(0, bt.endsAt - now)) + off); } catch { end = bt.endsAt; }
    bt.proj = { at: now, base: bt.endsAt, end: Math.max(end, bt.endsAt) };
    return bt.proj.end;
  }

  /** Voraussichtliches Ende eines jetzt gestarteten Battles je Dauer (für das Formular) */
  projByDuration() {
    const now = Date.now();
    if (this.projCache && now - this.projCache.at < 60_000) return this.projCache.map;
    const off = now - this.g.clock.now();
    const map = {};
    for (const d of this.durations()) {
      try { map[d] = this.#pauseOn ? Math.round(projectEnd(this.g.clock, now - off, d * 60_000) + off) : now + d * 60_000; } catch { map[d] = now + d * 60_000; }
    }
    this.projCache = { at: now, map };
    return map;
  }

  /** Läuft das Battle über das Saisonende hinaus? Dann wird es beim Saisonwechsel ohne Wertung abgebrochen */
  seasonCut(bt) { const end = this.g.season?.endsAt; return bt.status === 'running' && end > 0 && this.projEnd(bt) > end; }

  /** Battle-Uhr anhalten bzw. weiterlaufen lassen (mit Nachricht an Spieler und Zuschauer) */
  #setPaused(bt, paused, notify = true) {
    const g = this.g;
    bt.paused = paused;
    bt.proj = null;
    if (paused) {
      const off = Date.now() - g.clock.now();
      let at = null;
      try { at = resumeAt(g.clock, g.clock.now()); } catch { /* Kalender nicht lesbar */ }
      bt.resumeAt = at === null ? null : Math.round(at + off);
    } else bt.resumeAt = null;
    g.metaDirty = true;
    if (!notify) return;
    for (const id of [bt.a, bt.b]) if (id !== BOT_ID) g.sendTo(id, { type: 'battle', battle: this.view(bt, id), update: true });
    const specs = this.spectators.get(bt.id);
    if (specs?.size) { const { aAcc, bAcc, wk, ...pub } = this.view(bt); for (const pid of specs) g.sendTo(pid, { type: 'spectate', battle: pub }); }
  }

  /** Abgabe im Wochenend-Modus (Montags-Tipp: {tip}, Wochenend-Portfolio: {pf}) */
  wkEntry(p, data = {}) {
    const bt = this.active(p.id);
    if (!bt?.wkSlot) throw new Error('Du spielst gerade kein Montags-Tipp- oder Wochenend-Portfolio-Battle');
    this.wk.submit(p, bt, data);
    return this.view(bt, p.id);
  }

  /** Vorlauf für den Hinweis aufs Saisonende: ein Tag, bei sehr kurzen Saisons höchstens ein Viertel davon */
  #seasonLead() {
    const s = this.g.season ?? {};
    return Math.min(86_400_000, Math.max(60_000, ((s.endsAt ?? 0) - (s.startedAt ?? 0)) / 4));
  }

  /** Hinweis an beide Seiten: das Battle wird beim Saisonwechsel ohne Wertung abgebrochen (einmal je Battle) */
  #warnSeasonCut(bt) {
    if (bt.seasonWarned || !this.seasonCut(bt)) return;
    bt.seasonWarned = true;
    this.g.metaDirty = true;
    const end = new Date(this.g.season.endsAt).toLocaleString('de-DE', { timeZone: this.g.cfg.timezone, dateStyle: 'short', timeStyle: 'short' });
    for (const id of [bt.a, bt.b]) {
      if (id === BOT_ID) continue;
      this.g.notify(id, { kind: 'battle', title: 'Battle endet nach dem Saisonende', text: `Die Saison endet ${end}. Dein Battle läuft länger${bt.clock === 'market' && this.#pauseOn ? ' (die Battle-Uhr ruht, solange nicht gehandelt werden kann)' : ''} und wird beim Saisonwechsel ohne Wertung abgebrochen (keine Elo, keine XP)${bt.tournament ? '; im Turnier zählt der Stand beim Abbruch' : ''}.`, action: { tab: 'battles' } });
    }
  }

  mine(pid) {
    const g = this.g;
    const active = this.active(pid);
    const accId = active && active.mode !== 'classic' ? (active.a === pid ? active.aAcc : active.bAcc) : null;
    const q = this.queue.get(pid);
    const win = this.wk.window();
    return {
      active: active ? this.view(active, pid) : null,
      account: accId && g.battleAccounts.get(accId) ? g.portfolio(g.battleAccounts.get(accId)) : null,
      invites: [...this.invites.values()].filter((i) => i.to === pid || i.from === pid),
      // Verlauf ohne Kursreihe; nur das jüngste Battle bekommt eine verkürzte Reihe für den Ergebnis-Bildschirm
      history: this.list.filter((x) => x.status !== 'running' && (x.a === pid || x.b === pid)).slice(0, 20).map(({ series, ...b }, i) => (i === 0 && series?.length > 1 ? { ...b, spark: sparkOf(series) } : b)),
      queue: q ? { ...q, waitingSec: Math.round((Date.now() - q.ts) / 1000) } : null,
      modes: BATTLE_MODES, durations: this.durations(), seasonEndsAt: g.season?.endsAt ?? null,
      clockPause: this.#pauseOn, projEnds: this.projByDuration(),
      wkWindow: win ? { key: win.key, lockAt: this.wk.wall(win.lockAt), tipAt: this.wk.wall(win.tipAt), pfEvalAt: this.wk.wall(win.pfEvalAt) } : null,
    };
  }

  /** Laufende Battles zum Zuschauen */
  live() {
    return this.list.filter((b) => b.status === 'running').slice(0, 30).map((b) => {
      const v = this.view(b);
      return { id: b.id, aName: b.aName, bName: b.bName, modeName: b.modeName, endsAt: v.endsAt, paused: !!b.paused, resumeAt: b.resumeAt ?? null, wkKind: b.wkKind ?? null, aReturn: v.aReturn, bReturn: v.bReturn, spectators: this.spectators.get(b.id)?.size ?? 0, tournament: b.tournament?.name ?? null };
    });
  }

  spectate(pid, battleId) {
    for (const set of this.spectators.values()) set.delete(pid);
    if (!battleId) return null;
    const bt = this.list.find((b) => b.id === battleId && b.status === 'running');
    if (!bt) throw new Error('Battle läuft nicht');
    if (!this.spectators.has(bt.id)) this.spectators.set(bt.id, new Set());
    this.spectators.get(bt.id).add(pid);
    const { aAcc, bAcc, ...pub } = this.view(bt);
    return pub;
  }

  /**
   * Eine Aktie wurde von der Börse genommen (delist.js: Insolvenz, Squeeze-out, Spielleitung, Fusion). Laufende Battles
   * „3 Aktien“ mit dieser Aktie bekommen einen Nachrücker: gelistet, noch nicht in der Auswahl, aus demselben Segment
   * (Leitindex/Mid/Small) und möglichst derselben Branche, am nächsten am Börsenwert der eingestellten Aktie – für beide
   * Seiten derselbe (Regeln des Battles und beider Battle-Depots). Die Positionen in der eingestellten Aktie hat delist.js
   * schon zum Rückzugspreis abgerechnet. Nach einer Fusion steht dort schon der Käufer; ist die Auswahl dadurch auf zwei
   * Werte geschrumpft (Käufer war schon dabei), wird ebenfalls aufgefüllt. Liefert die Zahl betroffener Battles.
   */
  onDelist(sym, { seg = null, sector = null, mcap = 0, reason = '' } = {}) {
    const g = this.g;
    let n = 0;
    for (const bt of this.list) {
      if (bt.status !== 'running' || !Array.isArray(bt.rules?.symbols) || bt.rules.allDay) continue;
      const list = bt.rules.symbols;
      const want = bt.picksN ?? 3;
      if (!list.includes(sym) && list.length >= want) continue;
      const repl = this.#replacement(list.filter((x) => x !== sym), seg, sector, mcap);
      const next = repl ? [...new Set(list.map((x) => (x === sym ? repl : x)))] : list.filter((x) => x !== sym);
      if (repl && !next.includes(repl)) next.push(repl);
      if (next.length === list.length && next.every((x, i) => x === list[i])) continue;
      bt.rules = { ...bt.rules, symbols: next };
      for (const k of ['aAcc', 'bAcc']) {
        const acc = bt[k] ? g.battleAccounts.get(bt[k]) : null;
        if (acc) { acc.rules = { ...(acc.rules ?? {}), symbols: [...next] }; g.markDirty(acc); }
      }
      const name = (x) => g.stocks.get(x)?.name ?? x;
      const sw = { ts: Date.now(), from: list.includes(sym) ? sym : null, fromName: list.includes(sym) ? name(sym) : null, to: repl, toName: repl ? name(repl) : null, reason: String(reason || 'Rückzug von der Börse') };
      (bt.swaps ??= []).push(sw);
      if (bt.swaps.length > 10) bt.swaps.shift();
      g.metaDirty = true;
      n++;
      const what = sw.from ? `${sw.fromName} (${sw.from}) wurde von der Börse genommen (${sw.reason})` : `Nach der Fusion war ein Wert doppelt (${sw.reason})`;
      const text = `${what}. ${repl ? `Nachrücker für beide Seiten: ${sw.toName} (${repl}).` : 'Es gibt keinen passenden Nachrücker – ihr handelt mit den übrigen Werten weiter.'}${sw.from ? ' Deine Position wurde zum Rückzugspreis abgerechnet.' : ''}`;
      for (const id of [bt.a, bt.b]) {
        if (id === BOT_ID) continue;
        const pl = g.players.get(id);
        if (pl && !pl.rival) g.notify(id, { kind: 'battle', title: repl ? `Battle: ${repl} rückt nach` : 'Battle: Auswahl geändert', text, action: { tab: 'battles' } });
        g.sendTo(id, { type: 'battle', battle: this.view(bt, id), update: true });
      }
      g.log('battle', `Battle ${bt.aName} vs. ${bt.bName}: ${sw.from ?? '–'} → ${repl ?? '–'} (${sw.reason})`);
    }
    return n;
  }

  /** Nachrücker: gleiches Segment + gleiche Branche, sonst gleiches Segment, sonst gleiche Branche, sonst irgendeine; nächster Börsenwert */
  #replacement(keep, seg, sector, mcap) {
    const g = this.g;
    const busy = (s) => !!g.merger?.dealOf?.(s.symbol) || !!g.spinoff?.badge?.(s.symbol) || !!g.corp?.offers?.some((o) => o.target === s.symbol);
    const pool = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.allDay && s.last > 0 && !keep.includes(s.symbol));
    const segOf = (s) => g.indices?.segOf?.(s.symbol) ?? null;
    const dist = (s) => Math.abs(Math.log(Math.max(1, s.last * s.shares) / Math.max(1, mcap || s.last * s.shares)));
    const tiers = [
      (s) => segOf(s) === seg && s.sector === sector,
      (s) => segOf(s) === seg,
      (s) => s.sector === sector,
      () => true,
    ];
    for (const free of [true, false]) {
      for (const f of tiers) {
        const c = pool.filter((s) => f(s) && (!free || !busy(s)));
        if (c.length) return c.sort((a, b) => dist(a) - dist(b) || a.symbol.localeCompare(b.symbol))[0].symbol;
      }
    }
    return null;
  }

  #closeAccounts(bt) {
    this.g.metaDirty = true;   // Status im selben Takt wie das Löschen der Depots speichern
    for (const k of ['aAcc', 'bAcc']) {
      if (!bt[k]) continue;
      this.g.ex.cancelAll(bt[k]);
      this.g.battleAccounts.delete(bt[k]);
      this.g.deletedAccounts.add(bt[k]);
    }
  }

  annul(bt, reason) {
    if (!bt || bt.status !== 'running') return;
    const v = this.view(bt);
    Object.assign(bt, { aReturn: v.aReturn, bReturn: v.bReturn, status: 'annulled', winner: null, reason });
    this.#closeAccounts(bt);
    this.g.log('battle', `Battle annulliert: ${bt.aName} vs. ${bt.bName} – ${reason}`);
    for (const id of [bt.a, bt.b]) this.g.sendTo(id, { type: 'battleEnd', battle: bt });
    this.#emitEnd(bt);
  }

  /** Alle Battles eines Spielers beenden (Sperre/Löschen) – der Spieler gilt als Verursacher (forfeit) */
  cancelFor(pid, reason) {
    for (const bt of this.list) if (bt.status === 'running' && (bt.a === pid || bt.b === pid)) { bt.forfeit = pid; this.annul(bt, reason); }
    this.queue.delete(pid);
    for (const [id, inv] of this.invites) if (inv.from === pid || inv.to === pid) this.invites.delete(id);
  }

  cancelAllRunning() {
    const ended = [];
    for (const bt of this.list) {
      if (bt.status !== 'running') continue;
      const v = this.view(bt);   // Stand beim Abbruch festhalten (Turniere entscheiden danach)
      Object.assign(bt, { aReturn: v.aReturn, bReturn: v.bReturn, status: 'cancelled' });
      this.#closeAccounts(bt);
      ended.push(bt);
    }
    this.queue.clear();
    for (const bt of ended) this.#emitEnd(bt);
  }

  tick() {
    const g = this.g;
    const now = Date.now();
    this.#matchmake();
    const every = g.clock.turbo ? 10_000 : 300_000;
    const warn = now >= (g.season?.endsAt ?? Infinity) - this.#seasonLead();
    try { this.wk.tick(); } catch (e) { console.warn('[wochenende]', e.message); }
    const open = this.#tradable(), pauseOn = this.#pauseOn;
    for (const bt of this.list) {
      if (bt.status !== 'running') continue;
      this.#clockTick(bt, now, open, pauseOn);
      if (warn) this.#warnSeasonCut(bt);
      if (!bt.series) bt.series = [];
      const last = bt.series[bt.series.length - 1];
      const span = bt.clock === 'fixed' ? bt.endsAt - bt.startedAt : (bt.durationMin || 1) * 60_000;
      if (!last || (!bt.paused && now - last.t >= Math.max(every, span / 150))) {
        const v = this.view(bt);
        bt.series.push({ t: now, a: +v.aReturn.toFixed(3), b: +v.bReturn.toFixed(3) });
        if (bt.series.length > 200) bt.series.shift();
        try { g.pai?.battleTick(bt, v, now); } catch (e) { console.warn('[kommentator]', e.message); }   // Kommentator-Zeilen (playerai.js)
        const specs = this.spectators.get(bt.id);
        if (specs?.size) {
          const { aAcc, bAcc, ...pub } = v;
          for (const pid of specs) g.sendTo(pid, { type: 'spectate', battle: pub });
        }
      }
      if (bt.clock === 'fixed') {
        if (this.wk.ready(bt)) this.#finish(bt);
        else if (now > bt.endsAt + 3 * 86_400_000) this.annul(bt, 'Die Wertung am Handelstag kam nicht zustande');
      } else if (now >= bt.endsAt) this.#finish(bt);
    }
    for (const [id, inv] of this.invites) if (now > inv.expiresAt) this.invites.delete(id);
  }

  /**
   * Battle-Uhr eines Aktien-Battles: Ohne Handel verschiebt sich das Ende um die vergangene Zeit. Längere Lücken
   * (Server aus) nach Kalender aufteilen. Wechsel zwischen laufend und pausiert wird den Spielern gemeldet.
   */
  #clockTick(bt, now, open, pauseOn) {
    const dt = Math.max(0, now - (bt.lastTick ?? now));
    bt.lastTick = now;
    if (bt.clock !== 'market' || !pauseOn) { if (bt.paused) this.#setPaused(bt, false); return; }
    let pausedDt = 0;
    if (dt > 120_000) {
      const off = now - this.g.clock.now();
      try { pausedDt = Math.max(0, dt - activeBetween(this.g.clock, now - dt - off, now - off)); } catch { pausedDt = open ? 0 : dt; }
    } else if (!open) pausedDt = dt;
    if (pausedDt > 0) { bt.endsAt += pausedDt; bt.pausedMs = (bt.pausedMs ?? 0) + pausedDt; }
    if (!open !== !!bt.paused) this.#setPaused(bt, !open);
  }

  #finish(bt) {
    const g = this.g;
    const v = this.view(bt);
    bt.aReturn = v.aReturn; bt.bReturn = v.bReturn; bt.status = 'done';
    bt.endedAt = Date.now();
    delete bt.proj;
    if (bt.wkSlot) bt.wkResult = this.wk.view(bt);   // Abgaben und Kurse für den Verlauf
    this.#closeAccounts(bt);
    this.spectators.delete(bt.id);
    const a = g.players.get(bt.a);
    const b = bt.b === BOT_ID ? null : g.players.get(bt.b);
    const diff = bt.aReturn - bt.bReturn;
    const score = Math.abs(diff) < 0.01 ? 0.5 : diff > 0 ? 1 : 0;
    bt.winner = score === 0.5 ? null : score === 1 ? bt.aName : bt.bName;
    try { g.rivals?.onBattleEnd(bt); } catch { /* egal */ }
    const k = bt.bot ? 16 : 32;
    const elo0 = new Map([[a?.id, a?.elo], [b?.id, b?.elo]]);
    if (a) {
      const ea = eloExpected(a.elo, b ? b.elo : bt.botElo ?? a.elo);   // laufende Bot-Battles aus der Zeit davor: wie zugesagt
      a.elo += k * (score - ea);
      if (b) b.elo += k * ((1 - score) - (1 - ea));
      bt.aElo = +(a.elo - elo0.get(a.id)).toFixed(1);                 // Elo-Änderung für den Ergebnis-Bildschirm
      if (b) bt.bElo = +(b.elo - elo0.get(b.id)).toFixed(1);
      for (const [pl, s] of [[a, score], [b, 1 - score]]) {
        if (!pl) continue;
        if (s === 0.5) pl.battleStats.d++;
        else if (s === 1) {
          pl.battleStats.w++;
          g.prog.event(pl, 'battle_win');
          g.prog.addXp(pl, bt.bot ? 15 : 30);
          if (!bt.bot) {
            g.unlock(pl, 'battle_win');
            if (pl.battleStats.w >= 10) g.unlock(pl, 'battle_10');
          }
        } else pl.battleStats.l++;
        if (pl.elo >= 1200) g.unlock(pl, 'elo_1200');
        g.markDirty(pl);
        g.sendTo(pl.id, { type: 'battleEnd', battle: bt });
        // Du-Form, Ergebnis zuerst, deutsches Zahlenformat (inboxtext.js); Revanche gleich aus dem Posteingang
        const meA = pl === a, tip = bt.wkKind === 'tip';
        const mine = meA ? bt.aReturn : bt.bReturn, theirs = meA ? bt.bReturn : bt.aReturn;
        const msg = battleEndMsg({ mine, theirs, opp: meA ? bt.bName : bt.aName, tip,
          elo: pl.elo - (elo0.get(pl.id) ?? pl.elo), eloNow: pl.elo, xp: s === 1 ? (bt.bot ? 15 : 30) : 0 });
        g.notify(pl.id, { kind: 'battle', title: msg.title, text: msg.text, email: 'battle', action: { tab: 'battles', ...(bt.tournament ? {} : { rematch: bt.id }) } });
      }
    }
    g.log('battle', `Battle beendet (${bt.modeName}): ${bt.aName} (${pctDe(bt.aReturn)}) vs. ${bt.bName} (${pctDe(bt.bReturn)}) – ${bt.winner ? `Sieger: ${bt.winner}` : 'Unentschieden'}`);
    this.#emitEnd(bt);
  }
}

/** Kursreihe eines Battles auf höchstens 40 Punkte verkürzt (erster und letzter Punkt bleiben) */
export function sparkOf(series, n = 40) {
  if (!Array.isArray(series) || series.length <= n) return series ?? [];
  const out = [];
  for (let i = 0; i < n; i++) out.push(series[Math.round((i * (series.length - 1)) / (n - 1))]);
  return out;
}

/** Handelbare Aktien des Segments „Nebenwerte“ (Small Caps); zu wenige → Mid Caps dazu */
export function smallCapSymbols(g) {
  const listed = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.allDay);
  const seg = (s) => g.indices?.segOf?.(s.symbol) ?? 'large';
  let out = listed.filter((s) => seg(s) === 'small');
  if (out.length < 3) out = listed.filter((s) => seg(s) !== 'large');
  if (out.length < 3) out = listed;
  return out.map((s) => s.symbol).sort();
}

/**
 * Zwei verschiedene Branchen für ein Branchen-Duell, je mit mindestens drei handelbaren Aktien. want = [Schlüssel A,
 * Schlüssel B] (optional, z. B. vom Turnier fest vorgegeben); sonst zufällig. Gibt es nur eine Branche, handeln beide sie.
 */
export function duelSectors(g, want = null, rand = Math.random) {
  const by = new Map();
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock' || s.delisted || s.allDay || !s.sector) continue;
    (by.get(s.sector) ?? by.set(s.sector, []).get(s.sector)).push(s.symbol);
  }
  const ok = [...by].filter(([, l]) => l.length >= 3).sort((x, y) => x[0].localeCompare(y[0]));
  const pool = ok.length ? ok : [...by].sort((x, y) => y[1].length - x[1].length);
  const mk = ([key, list]) => ({ key, name: SECTORS[key]?.name ?? key, symbols: [...list].sort() });
  if (!pool.length) return [0, 1].map(() => ({ key: '', name: 'alle Branchen', symbols: undefined }));   // keine Aktien: ohne Einschränkung
  const pickOne = (skip) => {
    const c = pool.filter(([k]) => k !== skip);
    return c.length ? c[Math.floor(rand() * c.length)] : pool[0];
  };
  const wa = Array.isArray(want) && pool.find(([k]) => k === want[0]);
  const wb = Array.isArray(want) && pool.find(([k]) => k === want[1] && k !== want[0]);
  const a = wa || pickOne(null);
  const b = wb && wb[0] !== a[0] ? wb : pickOne(a[0]);
  return [mk(a), mk(b)];
}
