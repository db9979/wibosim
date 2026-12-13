// Turniere im K.-o.-System: Ein Admin legt ein Turnier an (Name, Größe 4/8/16, Battle-Modus, Rundendauer,
// Anmeldeschluss) – optional legt der Server jede Woche automatisch eines an. Spieler melden sich bis zum
// Anmeldeschluss an oder ab. Beim Start wird nach Elo gesetzt (1 gegen 16, 8 gegen 9 …), freie Plätze sind Freilose.
// Jede Paarung startet direkt als laufendes Battle (Battles.start). Endet ein Battle, meldet Battles das über einen
// Hook; das Turnier rückt im nächsten Takt in die nächste Runde vor. Gleichstand: höhere Rendite auf 4 Nachkommastellen,
// sonst der besser Gesetzte. Wer beim Rundenstart noch in einem anderen Battle steckt, auf den wartet die Paarung bis
// zu einer Rundendauer; erst dann geht sie kampflos aus (beide verhindert: der besser Gesetzte kommt weiter). Solange
// ein Spieler im Turnier ist, kann er keine anderen Battles beginnen (engaged, battles.js).
import { BATTLE_MODES, isBattleMode, isSpecialMode } from './battles.js';
import { cleanText, uid } from './util.js';
import { tourMsg, placeOut, deInt } from './inboxtext.js';

export const TOURNAMENT_SIZES = [4, 8, 16];
const DAY = 86_400_000;
const r4 = (x) => Math.round((Number(x) || 0) * 1e4) / 1e4;

/** Anmeldefrist im Zeitraffer (Wanduhr): eingestellte Stunden, höchstens 4 Handelstage (eine Spielwoche hat 5) */
export function turboSignupMs(cfg, hours, def) {
  return Math.min(Math.max(0.1, Number(hours) || def) * 3_600_000, 4 * (Number(cfg.dayMs) || 15 * 60_000));
}

/** Setzliste für eine Bracket-Größe (Zweierpotenz): [1, 8, 4, 5, 2, 7, 3, 6] → Paarungen (1,8) (4,5) (2,7) (3,6) */
export function seedOrder(n) {
  let arr = [1, 2];
  while (arr.length < n) { const len = arr.length * 2; arr = arr.flatMap((s) => [s, len + 1 - s]); }
  return arr.slice(0, n);
}

export function roundName(r, total) {
  const left = total - r;
  return left === 1 ? 'Finale' : left === 2 ? 'Halbfinale' : left === 3 ? 'Viertelfinale' : left === 4 ? 'Achtelfinale' : `Runde ${r + 1}`;
}

/** Anzeigename des Wochenturniers aus dem Wochenschlüssel: „KW 49 · 30.11.–6.12.2026“ (Turbo: „Woche 4“) */
export function weeklyName(wk) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(wk ?? ''));
  if (!m) { const t = /^W(\d+)$/.exec(String(wk ?? '')); return `Wochenturnier${t ? ` Woche ${Number(t[1]) + 1}` : ''}`; }
  const mon = Date.UTC(+m[1], +m[2] - 1, +m[3]), sun = new Date(mon + 6 * 86_400_000);
  const thu = new Date(mon + 3 * 86_400_000), jan1 = Date.UTC(thu.getUTCFullYear(), 0, 1);
  const kw = 1 + Math.floor((thu - jan1) / (7 * 86_400_000));
  const d = (x) => `${x.getUTCDate()}.${x.getUTCMonth() + 1}.`;
  return `Wochenturnier KW ${kw} · ${d(new Date(mon))}–${d(sun)}${sun.getUTCFullYear()}`;
}

export class Tournaments {
  constructor(g, saved) {
    this.g = g;
    this.list = saved?.list ?? [];
    this.hall = saved?.hall ?? [];
    this.lastWeekly = saved?.lastWeekly ?? null;
    // ältere Wochenturniere hießen „Wochenturnier 2026-11-30“ (Montag als ISO-Datum) – lesbar umbenennen
    for (const t of [...this.list, ...this.hall]) {
      const m = /^Wochenturnier (\d{4}-\d{2}-\d{2}|W\d+)$/.exec(t?.name ?? '');
      if (m) t.name = weeklyName(m[1]);
    }
    g.bat.onEnd((bt) => this.#onBattleEnd(bt));
  }
  snapshot() { return { list: this.list.slice(0, 60), hall: this.hall.slice(0, 30), lastWeekly: this.lastWeekly }; }
  #dirty() { this.g.metaDirty = true; }
  get(id) { return this.list.find((t) => t.id === String(id ?? '')) ?? null; }

  // ================================================================ Anlegen, Anmelden
  /** @param {{name, size, mode, durationMin, signupEndsAt?, signupMin?}} o */
  create(actor, o = {}, auto = false) {
    const g = this.g;
    const name = cleanText(o.name, 40);
    if (name.length < 3) throw new Error('Name: mindestens 3 Zeichen');
    const size = Number(o.size);
    if (!TOURNAMENT_SIZES.includes(size)) throw new Error('Größe: 4, 8 oder 16 Spieler');
    if (!isBattleMode(o.mode)) throw new Error('Ungültiger Battle-Modus');
    const durationMin = Math.round(Number(o.durationMin));
    if (!g.bat.durations().includes(durationMin)) throw new Error('Ungültige Rundendauer');
    const now = Date.now();
    const signupEndsAt = o.signupMin !== undefined ? now + Number(o.signupMin) * 60_000 : Number(o.signupEndsAt);
    if (!(signupEndsAt > now && signupEndsAt < now + 30 * DAY)) throw new Error('Anmeldeschluss muss in der Zukunft liegen (max. 30 Tage)');
    const t = {
      id: uid(4), name, size, mode: o.mode, modeName: BATTLE_MODES[o.mode].name, durationMin, signupEndsAt, auto,
      createdAt: now, createdBy: actor?.name ?? 'Spielleitung', status: 'signup', players: [], seeds: [], rounds: [], round: -1,
      totalRounds: 0, winner: null, winnerName: null, runnerUpName: null, startedAt: null, endedAt: null, reason: null,
    };
    if (isSpecialMode(o.mode)) t.special = true;   // Sonderturnier (specialevents.js: Zeitung, Erfolge)
    this.list.unshift(t);
    // alte, beendete Turniere kappen
    while (this.list.length > 60) { const i = this.list.map((x) => ['done', 'cancelled'].includes(x.status)).lastIndexOf(true); if (i < 0) break; this.list.splice(i, 1); }
    this.#dirty();
    g.log('tournament', `Turnier „${name}“ angelegt: ${size} Plätze, ${t.modeName}, Anmeldung bis ${new Date(signupEndsAt).toLocaleString('de-DE', { timeZone: g.cfg.timezone })}`);
    g.broadcast({ type: 'tournament', tournament: { id: t.id, name, status: t.status } });
    return t;
  }

  join(p, id) {
    const t = this.get(id);
    if (!t) throw new Error('Turnier nicht gefunden');
    if (t.status !== 'signup' || Date.now() >= t.signupEndsAt) throw new Error('Die Anmeldung ist geschlossen');
    if (t.players.some((x) => x.id === p.id)) throw new Error('Du bist bereits angemeldet');
    if (t.players.length >= t.size) throw new Error('Das Turnier ist voll');
    t.players.push({ id: p.id, name: p.name, ts: Date.now() });
    this.#dirty();
    return t;
  }

  leave(p, id) {
    const t = this.get(id);
    if (!t) throw new Error('Turnier nicht gefunden');
    if (t.status !== 'signup' || Date.now() >= t.signupEndsAt) throw new Error('Abmelden ist nur bis zum Anmeldeschluss möglich');
    if (!t.players.some((x) => x.id === p.id)) throw new Error('Du bist nicht angemeldet');
    t.players = t.players.filter((x) => x.id !== p.id);
    this.#dirty();
    return t;
  }

  /** Laufendes Turnier, in dem der Spieler noch dabei ist (nicht ausgeschieden) – sperrt andere Battles */
  engaged(pid) {
    if (!pid) return null;
    for (const t of this.list) {
      if (t.status !== 'running' || !t.seeds.some((x) => x.id === pid)) continue;
      const out = t.rounds.some((ms) => ms.some((m) => m.status === 'done' && (m.a === pid || m.b === pid) && m.winner !== pid));
      if (!out) return t;
    }
    return null;
  }

  // ================================================================ Ablauf
  /** Start nach Anmeldeschluss: Setzliste nach Elo, Bracket mit Freilosen, erste Runde */
  begin(t) {
    const g = this.g;
    const ps = t.players.map((x) => ({ x, p: g.players.get(x.id) })).filter(({ p }) => p && !p.banned)
      .sort((a, b) => b.p.elo - a.p.elo || a.x.ts - b.x.ts);
    if (ps.length < 2) { this.cancel(t, 'Zu wenige Anmeldungen (mindestens 2)'); return; }
    t.seeds = ps.map(({ p }, i) => ({ id: p.id, name: p.name, elo: Math.round(p.elo), seed: i + 1 }));
    let B = 2;
    while (B < t.seeds.length) B *= 2;
    const order = seedOrder(B);
    const slot = (s) => t.seeds[s - 1] ?? null;
    const matches = [];
    for (let i = 0; i < B; i += 2) matches.push(this.#match(slot(order[i]), slot(order[i + 1])));
    t.rounds = [matches];
    t.round = 0;
    t.totalRounds = Math.log2(B);
    t.status = 'running';
    t.startedAt = Date.now();
    this.#dirty();
    g.log('tournament', `Turnier „${t.name}“ startet mit ${t.seeds.length} Spielern`);
    this.#startRound(t);
    this.#progress(t);
  }

  #match(a, b) {
    return { a: a?.id ?? null, b: b?.id ?? null, aName: a?.name ?? null, bName: b?.name ?? null, aSeed: a?.seed ?? null, bSeed: b?.seed ?? null, status: 'pending', winner: null, winnerName: null, battleId: null, aReturn: null, bReturn: null, note: '' };
  }

  #startRound(t) {
    const g = this.g;
    const r = t.round;
    const rn = roundName(r, t.totalRounds);
    const now = Date.now();
    t.rounds[r].forEach((m, i) => {
      if (m.status !== 'pending') return;
      const pa = m.a ? g.players.get(m.a) : null, pb = m.b ? g.players.get(m.b) : null;
      const okA = !!pa && !pa.banned, okB = !!pb && !pb.banned;
      const busyA = okA && !!g.bat.active(pa.id), busyB = okB && !!g.bat.active(pb.id);
      // noch in einem anderen Battle: Paarung wartet (höchstens eine Rundendauer), statt sofort kampflos auszugehen
      if (okA && okB && (busyA || busyB) && now - (m.waitSince ??= now) < t.durationMin * 60_000) {
        if (!m.waitNoted) {
          m.waitNoted = true;
          const who = busyA ? m.aName : m.bName, other = busyA ? m.b : m.a;
          m.note = `Wartet: ${who} spielt noch ein anderes Battle`;
          g.notify(other, { kind: 'tournament', title: `${rn} verschoben · ${t.name}`, text: `${who} spielt noch ein anderes Battle. Euer Spiel beginnt, sobald es vorbei ist (spätestens nach ${t.durationMin} Min., sonst kampflos).`, action: { tab: 'battles' } });
          this.#dirty();
        }
        return;
      }
      if (okA && okB && !busyA && !busyB) {
        try {
          const bt = g.bat.start(pa, pb, t.mode, t.durationMin, { tournament: { id: t.id, name: t.name, round: r, match: i, roundName: rn } });
          m.battleId = bt.id;
          m.status = 'running';
          m.note = '';
          for (const [me, opp] of [[pa, pb], [pb, pa]]) {
            g.notify(me.id, { kind: 'tournament', title: `${rn} gegen ${opp.name} · ${t.name}`, text: `Dein Battle läuft: ${t.modeName}${t.durationMin > 0 ? `, ${t.durationMin} Min.` : ', Wertung am nächsten Handelstag'}`, action: { tab: 'battles' } });
          }
          return;
        } catch { /* fällt unten auf kampflos zurück */ }
      }
      let side = null, note, how = { kind: 'bye' };
      if (!m.a || !m.b) { side = m.a && okA ? 'a' : m.b && okB ? 'b' : null; note = 'Freilos'; }
      else {
        const wy = (ok, busy) => (!ok ? 'banned' : busy ? 'busy' : '');
        how = { kind: 'walkover', a: wy(okA, busyA), b: wy(okB, busyB) };
        const canA = okA && !busyA, canB = okB && !busyB;
        side = canA && !canB ? 'a' : canB && !canA ? 'b' : null;
        const why = (pl, ok, busy) => (!ok ? `${pl} ist gesperrt oder gelöscht` : busy ? `${pl} war bereits in einem anderen Battle` : '');
        note = `Kampflos – ${[why(m.aName, okA, busyA), why(m.bName, okB, busyB)].filter(Boolean).join(', ')}`;
        // beide verhindert, aber beide noch spielberechtigt: der besser Gesetzte kommt weiter (nie ein Spiel ohne Sieger)
        if (!side && okA && okB) { side = (m.aSeed ?? 99) <= (m.bSeed ?? 99) ? 'a' : 'b'; note += ' – der besser Gesetzte kommt weiter'; }
      }
      this.#decide(t, m, side, note, how);
    });
    this.#dirty();
  }

  #decide(t, m, side, note, how = { kind: 'lost' }) {
    const g = this.g;
    m.status = 'done';
    m.winner = side ? m[side] : null;
    m.winnerName = side ? m[`${side}Name`] : null;
    m.note = note ?? '';
    this.#dirty();
    const rn = roundName(t.round, t.totalRounds);
    const final = t.round === t.totalRounds - 1;
    const next = final ? null : roundName(t.round + 1, t.totalRounds);
    for (const k of ['a', 'b']) {
      if (!m[k]) continue;
      const o = k === 'a' ? 'b' : 'a';
      const won = m.winner === m[k];
      const ret = (x) => (Number.isFinite(x) ? x : null);
      // Du-Form mit Gegner, Abstand und Platz (inboxtext.js); Notizen wie „Kampflos – …“ bleiben fürs Bracket
      const msg = tourMsg({
        tour: t.name, rn, next, final, won, opp: m[`${o}Name`], mine: ret(m[`${k}Return`]), theirs: ret(m[`${o}Return`]), tip: m.wkKind === 'tip',
        place: placeOut(t.round, t.totalRounds, t.seeds.length), field: t.seeds.length, note: m.note,
        how: { ...how, meWhy: how[k] ?? '', oppWhy: how[o] ?? '' },
      });
      g.notify(m[k], { kind: 'tournament', action: { tab: 'battles' }, title: msg.title, text: msg.text });
    }
  }

  #onBattleEnd(bt) {
    const ref = bt.tournament;
    if (!ref) return;
    const t = this.get(ref.id);
    const m = t?.rounds[ref.round]?.[ref.match];
    if (!t || t.status !== 'running' || !m || m.battleId !== bt.id || m.status !== 'running') return;
    m.aReturn = bt.aReturn ?? 0;
    m.bReturn = bt.bReturn ?? 0;
    if (bt.wkKind) m.wkKind = bt.wkKind;   // Montags-Tipp: Wert ist die negative mittlere Abweichung, keine Rendite
    let side, note = '', how = { kind: 'battle' };
    if (bt.status === 'annulled') {
      side = bt.forfeit ? (bt.forfeit === m.a ? 'b' : 'a') : null;
      note = `Battle annulliert${bt.reason ? `: ${bt.reason}` : ''}`;
      how = { kind: 'annulled' };
    } else {
      const ra = r4(m.aReturn), rb = r4(m.bReturn);
      if (ra !== rb) side = ra > rb ? 'a' : 'b';
      else { side = m.aSeed < m.bSeed ? 'a' : 'b'; note = 'Gleichstand – der besser Gesetzte kommt weiter'; how = { kind: 'tie' }; }
      if (bt.status === 'cancelled') { note = `Abgebrochen (Saisonende) – gewertet nach Stand${note ? `; ${note}` : ''}`; how.cancelled = true; }
    }
    this.#decide(t, m, side, note, how);
    t.pending = true;   // Fortschritt im nächsten Takt (nicht mitten in der Battle-Schleife)
  }

  #progress(t) {
    const g = this.g;
    for (let guard = 0; guard < 8 && t.status === 'running'; guard++) {
      const ms = t.rounds[t.round];
      if (ms.some((m) => m.status !== 'done')) return;
      if (t.round >= t.totalRounds - 1) { this.#finish(t); return; }
      const next = [];
      for (let i = 0; i < ms.length; i += 2) {
        const w = (m) => (m.winner ? t.seeds.find((s) => s.id === m.winner) ?? { id: m.winner, name: m.winnerName, seed: 99 } : null);
        next.push(this.#match(w(ms[i]), w(ms[i + 1])));
      }
      t.rounds.push(next);
      t.round++;
      this.#dirty();
      g.log('tournament', `${t.name}: ${roundName(t.round, t.totalRounds)} beginnt`);
      this.#startRound(t);
    }
  }

  #finish(t) {
    const g = this.g;
    const fin = t.rounds[t.rounds.length - 1][0];
    t.status = 'done';
    t.endedAt = Date.now();
    t.winner = fin.winner;
    t.winnerName = fin.winnerName;
    const ru = fin.winner ? (fin.winner === fin.a ? fin.b : fin.a) : null;
    t.runnerUpName = ru ? (ru === fin.a ? fin.aName : fin.bName) : null;
    this.#dirty();
    const w = t.winner && g.players.get(t.winner);
    if (w) {
      g.prog.addXp(w, g.cfg.tournamentWinXp);
      g.unlock(w, 'tournament_win');
      this.hall.unshift({ id: t.id, name: t.name, winner: t.winnerName, runnerUp: t.runnerUpName, players: t.seeds.length, modeName: t.modeName, endedAt: t.endedAt, season: g.season.n });
      if (this.hall.length > 50) this.hall.pop();
    }
    const r = ru && g.players.get(ru);
    if (r) g.prog.addXp(r, Math.round(g.cfg.tournamentWinXp / 2));
    const xpWin = g.cfg.tournamentWinXp, xpRu = Math.round(xpWin / 2);
    for (const s of t.seeds) {
      // Sieger und Finalist in Du-Form, alle anderen erfahren, wer gewonnen hat
      const n = s.id === t.winner && w
        ? { title: `Turniersieg! · ${t.name}`, text: `Du hast das Turnier gewonnen${t.runnerUpName ? ` – im Finale gegen ${t.runnerUpName}` : ''}. +${deInt(xpWin)} XP und der Erfolg „Turniersieger“.` }
        : s.id === ru && r
          ? { title: `Platz 2 · ${t.name}`, text: `Turniersieg für ${t.winnerName}. Für den zweiten Platz bekommst du +${deInt(xpRu)} XP.` }
          : { title: `Turnier beendet · ${t.name}`, text: t.winnerName ? `Turniersieg für ${t.winnerName}${t.runnerUpName ? ` im Finale gegen ${t.runnerUpName}` : ''}.` : 'Kein Sieger – das Finale wurde nicht ausgetragen.' };
      g.notify(s.id, { kind: 'tournament', ...n, action: { tab: 'battles' } });
    }
    try { g.pai?.tourReport(t); } catch (e) { console.warn('[turnierbericht]', e.message); }   // Spielbericht (playerai.js)
    try { g.evt?.onTournamentEnd(t); } catch (e) { console.warn('[sonderereignis]', e.message); }
    g.log('tournament', `Turnier „${t.name}“ beendet – ${t.winnerName ? `Sieger: ${t.winnerName}` : 'ohne Sieger'}`);
    g.broadcast({ type: 'tournament', tournament: { id: t.id, name: t.name, status: t.status, winnerName: t.winnerName } });
  }

  cancel(t, reason) {
    const g = this.g;
    if (!t || ['done', 'cancelled'].includes(t.status)) throw new Error('Turnier läuft nicht');
    t.status = 'cancelled';
    t.reason = reason;
    t.endedAt = Date.now();
    this.#dirty();
    for (const m of t.rounds[t.round] ?? []) {
      const bt = m.status === 'running' && g.bat.list.find((b) => b.id === m.battleId && b.status === 'running');
      if (bt) g.bat.annul(bt, 'Turnier abgebrochen');
    }
    for (const x of t.seeds.length ? t.seeds : t.players) g.notify(x.id, { kind: 'tournament', title: `${t.name} abgesagt`, text: reason, action: { tab: 'battles' } });
    g.log('tournament', `Turnier „${t.name}“ abgesagt: ${reason}`);
  }

  /** Battle verschwunden oder bereits beendet, ohne dass der Hook ankam (z. B. Neustart) → nachholen */
  #reconcile(t) {
    for (const m of t.rounds[t.round] ?? []) {
      if (m.status !== 'running') continue;
      const bt = this.g.bat.list.find((b) => b.id === m.battleId);
      if (bt?.status === 'running') continue;
      if (bt) this.#onBattleEnd(bt);
      else this.#decide(t, m, m.aSeed <= m.bSeed ? 'a' : 'b', 'Battle nicht mehr auffindbar – der besser Gesetzte kommt weiter');
    }
  }

  tick() {
    const g = this.g, cfg = g.cfg;
    const now = Date.now();
    if (cfg.tournamentWeekly) {
      const wk = g.clock.localDay().week;
      if (wk !== this.lastWeekly) {
        this.lastWeekly = wk;
        this.#dirty();
        const s = Number(cfg.tournamentWeeklySize);
        const size = s <= 5 ? 4 : s <= 11 ? 8 : 16;
        const durs = g.bat.durations();
        const durationMin = durs.reduce((best, d) => (Math.abs(d - cfg.tournamentWeeklyRoundMin) < Math.abs(best - cfg.tournamentWeeklyRoundMin) ? d : best), durs[0]);
        try {
          // Zeitraffer: Frist höchstens 4 Handelstage, sonst stapeln sich Wochenturniere in der Anmeldung
          const signupMin = g.clock.turbo ? turboSignupMs(cfg, cfg.tournamentSignupHours, 24) / 60_000 : cfg.tournamentSignupHours * 60;
          this.create(null, { name: weeklyName(wk), size, mode: cfg.tournamentWeeklyMode, durationMin, signupMin }, true);
        } catch (e) { console.warn('[turnier]', e.message); }
      }
    }
    for (const t of this.list) {
      if (t.status === 'signup' && now >= t.signupEndsAt) this.begin(t);
      else if (t.status === 'running') {
        if (t.rounds[t.round]?.some((m) => m.status === 'pending')) this.#startRound(t);   // wartende Paarungen
        if (g.tickCount % 10 === 0) this.#reconcile(t);
        if (t.pending || g.tickCount % 10 === 0) { delete t.pending; this.#progress(t); }
      }
    }
  }

  // ================================================================ Ansichten
  #pub(t, p) {
    const g = this.g;
    const live = (m) => {
      if (m.status !== 'running') return {};
      const bt = g.bat.list.find((b) => b.id === m.battleId && b.status === 'running');
      if (!bt) return {};
      const v = g.bat.view(bt);
      return { aReturn: v.aReturn, bReturn: v.bReturn, endsAt: v.endsAt, paused: !!bt.paused, resumeAt: bt.resumeAt ?? null, wkKind: bt.wkKind ?? null };
    };
    return {
      id: t.id, name: t.name, size: t.size, mode: t.mode, modeName: t.modeName, durationMin: t.durationMin, auto: !!t.auto, special: !!t.special, evt: t.evt ?? null,
      signupEndsAt: t.signupEndsAt, status: t.status, createdAt: t.createdAt, createdBy: t.createdBy, reason: t.reason,
      players: (t.seeds.length ? t.seeds : t.players).map((x) => ({ name: x.name, seed: x.seed ?? null, elo: x.elo ?? Math.round(g.players.get(x.id)?.elo ?? 1000) })),
      count: t.players.length, joined: !!p && t.players.some((x) => x.id === p.id),
      round: t.round, totalRounds: t.totalRounds, startedAt: t.startedAt, endedAt: t.endedAt, winnerName: t.winnerName, runnerUpName: t.runnerUpName,
      report: t.report ?? null,   // Spielbericht nach dem Ende (playerai.js)
      rounds: t.rounds.map((ms, r) => ({
        name: roundName(r, t.totalRounds),
        matches: ms.map(({ a, b, winner, ...m }) => ({ ...m, me: !!p && (a === p.id || b === p.id), ...live(m) })),
      })),
    };
  }

  view(p) {
    return {
      list: this.list.slice(0, 20).map((t) => this.#pub(t, p)),
      hall: this.hall.slice(0, 10), sizes: TOURNAMENT_SIZES, modes: BATTLE_MODES, durations: this.g.bat.durations(),
    };
  }

  /** Admin: {op: 'create'|'start'|'cancel', id?, name?, size?, mode?, durationMin?, signupEndsAt?, signupMin?} */
  admin(actor, v = {}) {
    if (v.op === 'create') { const t = this.create(actor, v); return { tournament: t.name, id: t.id }; }
    const t = this.get(v.id);
    if (!t) throw new Error('Turnier nicht gefunden');
    if (v.op === 'start') {
      if (t.status !== 'signup') throw new Error('Turnier ist nicht in der Anmeldung');
      this.begin(t);
      return { tournament: t.name, started: t.status === 'running' };
    }
    if (v.op === 'cancel') { this.cancel(t, cleanText(v.reason, 200) || 'Von der Spielleitung abgesagt'); return { tournament: t.name, cancelled: true }; }
    throw new Error('Unbekannte Turnier-Aktion');
  }
}

/** Aktionen für das Gateway (WebSocket & REST) */
export function tournamentActions(g, need) {
  return {
    tournaments: (p) => ({ tournaments: g.tour.view(p) }),
    tourJoin: (p, m) => { g.tour.join(need(p), m.tournamentId); return { tournaments: g.tour.view(p) }; },
    tourLeave: (p, m) => { g.tour.leave(need(p), m.tournamentId); return { tournaments: g.tour.view(p) }; },
  };
}
