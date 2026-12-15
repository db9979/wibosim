// Sonderereignisse: (1) Sonderturniere am Wochenende – K.-o.-Turniere (tournaments.js) in einem Sondermodus der
// Battles: Wochenend-Modi „Krypto“, „Montags-Tipp“, „Wochenend-Portfolio“ (Standard – passen zur geschlossenen Börse)
// oder die Sondermodi „Nur Nebenwerte“, „Ohne Hebel“, „Branchen-Duell“ (battles.js). Der Server legt zum Wochenende
// eines an (Art im Wechsel oder fest, Einstellung evtWeekendSet/evtWeekendType), die Spielleitung kann weitere im
// Voraus planen (Ankündigung zu einem Zeitpunkt).
// (2) Saisonfinale-Woche: In den letzten Tagen einer Saison gibt es eine eigene Wertung (Rendite seit Beginn der
// Finalwoche, Mindest-Trades), mit Ankündigung an alle, Erfolgen und XP für das Podest am Saisonende.
// (3) Kleine Schnittstelle zur Börsenzeitung (press.js): pressSection() liefert einen Abschnitt aus Spieldaten.
//
// Uhren: Turniere und Battles rechnen mit der Wanduhr (Date.now), Wochen und Saison mit der Spieluhr (g.clock).
// Sparsam: Zustand im Meta-Stand (wenige Einträge), Wertung mit kurzem Zwischenspeicher, nichts im Takt, was teuer ist.
import { BATTLE_MODES, weekendKind } from './battles.js';
import { TOURNAMENT_SIZES, roundName, turboSignupMs } from './tournaments.js';
import { tzParts, zonedTs } from './calendar.js';
import { cleanText, uid } from './util.js';
import { offRender } from './offtext/index.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
export const SPECIAL_TYPES = {
  smallcaps:  { title: 'Nebenwerte-Pokal', short: 'Nur Nebenwerte', art: 'rocket', blurb: 'Gehandelt werden nur die kleinen Werte – hier zählt der Blick in die zweite Reihe.' },
  nolever:    { title: 'Ohne-Hebel-Cup',   short: 'Ohne Hebel',     art: 'briefcase', blurb: 'Keine Turbos, keine Optionsscheine, keine Leerverkäufe – nur echte Aktien.' },
  sectorduel: { title: 'Branchen-Duell',   short: 'Branchen-Duell', art: 'swords', blurb: 'Jede Seite bekommt eine Branche zugelost – Branche gegen Branche.' },
  crypto:     { title: 'Krypto-Nacht',     short: 'Krypto',         art: 'coins', blurb: 'Nur WiboCoin & Co. – die Battle-Uhr läuft rund um die Uhr, auch wenn die Börse zu hat.' },
  montip:     { title: 'Montags-Orakel',   short: 'Montags-Tipp',   art: 'calendar', blurb: 'Tippe bis Sonntagabend die Eröffnungskurse am Montag – wer näher dran liegt, kommt weiter.' },
  wkpf:       { title: 'Wochenend-Depot-Cup', short: 'Wochenend-Portfolio', art: 'weekend', blurb: 'Stell bis Sonntagabend ein Musterdepot zusammen – gewertet wird bis Montag 12 Uhr.' },
};
/** Arten im Wechsel: Wochenend-Modi (Standard) bzw. die Sondermodi mit Handel */
export const ROTATION = ['crypto', 'montip', 'wkpf'];
/** Anmeldeschluss der Wochenend-Modi (Samstag, Ortszeit der Börse) */
export const WEEKEND_SIGNUP_END = '18:00';
export const CLASSIC_ROTATION = ['smallcaps', 'nolever', 'sectorduel'];
export const isEvtType = (t) => typeof t === 'string' && Object.hasOwn(SPECIAL_TYPES, t);
/** Arten im Wechsel nach Einstellung evtWeekendSet */
export const rotationFor = (cfg) => (cfg?.evtWeekendSet === 'classic' ? CLASSIC_ROTATION : cfg?.evtWeekendSet === 'all' ? [...ROTATION, ...CLASSIC_ROTATION] : ROTATION);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const pctTxt = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const sizeFor = (n) => (Number(n) <= 5 ? 4 : Number(n) <= 11 ? 8 : 16);

export class SpecialEvents {
  constructor(g, sv = {}) {
    this.g = g;
    /** geplante Sonderturniere der Spielleitung: {id, type, name, size, durationMin, announceAt, signupEndsAt, status, tourId, by} */
    this.plan = Array.isArray(sv?.plan) ? sv.plan : [];
    this.weekendKey = sv?.weekendKey ?? null;   // Woche, für die das Wochenend-Turnier schon angelegt ist
    this.weekendN = Number(sv?.weekendN) || 0;  // Zähler für den Wechsel der Arten
    /** Saisonfinale-Woche: {season, startedAt, endsAt, start: {pid: [Depotwert, Trades]}, final?: [...], manual?} */
    this.finale = sv?.finale ?? null;
    this.hall = Array.isArray(sv?.hall) ? sv.hall.filter((h) => h?.winner) : [];   // Sieger der Sonderturniere (neueste zuerst; ohne Sieger: nicht aufgenommen)
    this.finaleHall = Array.isArray(sv?.finaleHall) ? sv.finaleHall : [];   // Podest der Finalwochen
    this.cache = null;                           // Wertung (nur im Speicher)
  }

  get cfg() { return this.g.cfg; }
  /** Ein „Tag“ der Saison: Turbo ein Handelstag (dayMs), sonst ein Kalendertag – wie die Saisonlänge */
  get dayLen() { return this.g.clock.turbo ? Math.max(60_000, this.cfg.dayMs) : DAY; }
  snapshot() {
    return { plan: this.plan.slice(0, 40), weekendKey: this.weekendKey, weekendN: this.weekendN, finale: this.finale, hall: this.hall.slice(0, 30), finaleHall: this.finaleHall.slice(0, 10) };
  }
  #dirty() { this.g.metaDirty = true; }

  // ================================================================ Wochenende
  /** Art des nächsten automatischen Sonderturniers */
  nextType() {
    const t = this.cfg.evtWeekendType;
    const rot = rotationFor(this.cfg);
    return isEvtType(t) ? t : rot[this.weekendN % rot.length];
  }

  /**
   * Fenster für das Wochenend-Turnier: Echtzeit ab Freitag (Ankündigungsstunde) bis Sonntag, Anmeldeschluss Samstag
   * 18 Uhr (Wochenend-Modi) bzw. zum Beginn des Wochenendhandels (Sondermodi; ohne Wochenendhandel: Montag zur Eröffnung). Zeitraffer: am letzten Tag jeder
   * Spielwoche (5 Handelstage), Anmeldefrist aus den Einstellungen. Liefert {key, signupEndsAt} oder null.
   */
  weekendWindow(now = this.g.clock.now(), type = this.nextType()) {
    const g = this.g, cfg = this.cfg, clock = g.clock;
    const ld = clock.localDay(now);
    if (clock.turbo) {
      const idx = Number(String(ld.day).slice(1));
      if (!Number.isFinite(idx) || idx % 5 !== 4) return null;
      // Turniere rechnen mit der Wanduhr. Die Frist endet spätestens nach 4 Handelstagen – sonst stapelten sich bei
      // kurzen Turbo-Tagen (15 min) mehrere Sonderturniere in der Anmeldung (6 h Frist, alle 75 min ein neues)
      return { key: ld.week, signupEndsAt: Date.now() + turboSignupMs(cfg, cfg.evtWeekendSignupHours, 6) };
    }
    const tz = cfg.timezone;
    const p = tzParts(now, tz);
    const wd = (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7;   // Montag = 0
    if (wd < 4 || (wd === 4 && p.hh < (Number(cfg.evtWeekendAnnounceHour) || 0))) return null;
    const sat = new Date(Date.UTC(p.y, p.m - 1, p.d) + (5 - wd) * DAY);
    // Wochenend-Modi brauchen keinen Wochenendhandel: Anmeldeschluss Samstag 18 Uhr (Tipp/Portfolio vor dem Abgabeschluss
    // am Sonntagabend) – wer erst am Samstagnachmittag vorbeischaut, kommt noch mit. Sondermodi mit Handel starten mit
    // dem Wochenendhandel (sonst ruht die Battle-Uhr bis Montag).
    const wkType = ROTATION.includes(type);
    const [hm, plus] = wkType ? [WEEKEND_SIGNUP_END, 0] : cfg.weekendTrading ? [cfg.weekendStart ?? '10:00', 0] : [cfg.openTime ?? '09:00', 2];
    const [h, m] = String(hm).split(':').map(Number);
    const at = new Date(sat.getTime() + plus * DAY);
    let signupEndsAt = zonedTs(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate(), h || 0, m || 0, tz);
    if (signupEndsAt < now + HOUR) signupEndsAt = now + 2 * HOUR;   // spät am Wochenende: kurze Anmeldung
    return { key: ld.week, signupEndsAt };
  }

  /** Nächster Zeitpunkt, an dem das Wochenend-Turnier angelegt wird (für die Anzeige) */
  nextWeekendAt(now = this.g.clock.now()) {
    const g = this.g, clock = g.clock;
    if (clock.turbo) {
      const dayMs = this.cfg.dayMs;
      const idx = Math.floor((now - clock.turboEpoch) / dayMs);
      let k = idx;
      while (k % 5 !== 4 || clock.localDay(clock.turboEpoch + k * dayMs).week === this.weekendKey) k++;
      return Math.max(now, clock.turboEpoch + k * dayMs);
    }
    for (let h = 0; h < 24 * 14; h++) {
      const t = now + h * HOUR;
      const w = this.weekendWindow(t);
      if (w && w.key !== this.weekendKey) return h ? t - (t % HOUR) : now;
    }
    return null;
  }

  /** Sonderturnier anlegen (Wochenende, Plan oder Spielleitung) */
  createSpecial(type, { name, size, durationMin, signupEndsAt, actor = null, kind = 'weekend', auto = true } = {}) {
    const g = this.g, cfg = this.cfg;
    if (!isEvtType(type)) throw new Error('Unbekannte Art von Sonderturnier');
    const info = SPECIAL_TYPES[type];
    const durs = g.bat.durations();
    const want = Number(durationMin) || Number(cfg.evtWeekendRoundMin) || 240;
    const dur = durs.includes(want) ? want : durs.reduce((best, d) => (Math.abs(d - want) < Math.abs(best - want) ? d : best), durs[0]);
    const sz = TOURNAMENT_SIZES.includes(Number(size)) ? Number(size) : sizeFor(cfg.evtWeekendSize);
    const t = g.tour.create(actor, { name: cleanText(name, 40) || info.title, size: sz, mode: type, durationMin: dur, signupEndsAt }, auto);
    t.special = true;
    t.evt = { type, kind, title: info.title };
    this.#dirty();
    g.log('event', `Sonderturnier „${t.name}“ (${info.short}) angekündigt – Anmeldung bis ${new Date(t.signupEndsAt).toLocaleString('de-DE', { timeZone: cfg.timezone })}`);
    g.broadcast({ type: 'evt', what: 'special', id: t.id, name: t.name, kind: type, title: info.title, signupEndsAt: t.signupEndsAt });
    this.cache = null;
    return t;
  }

  #weekendTick(now) {
    if (!this.cfg.evtWeekendTour) return;
    const w = this.weekendWindow(now);
    if (!w || w.key === this.weekendKey) return;
    this.weekendKey = w.key;
    this.#dirty();
    // Hat die Spielleitung für dieses Wochenende schon ein Sonderturnier geplant, entfällt das automatische
    const planned = this.plan.some((x) => x.status !== 'cancelled' && x.weekendKey === w.key);
    if (planned) return;
    // Ein automatisches Sonderturnier der Vorwoche, das noch auf Anmeldungen wartet, wird ersetzt (nie zwei zugleich)
    for (const t of this.g.tour.list) {
      if (t.status === 'signup' && t.special && t.auto && t.evt?.kind === 'weekend') {
        try { this.g.tour.cancel(t, 'Ersetzt durch das Sonderturnier der neuen Spielwoche'); } catch { /* schon beendet */ }
      }
    }
    let type = this.nextType();
    this.weekendN++;
    // Tipp/Portfolio: Anmeldung muss deutlich vor dem Abgabeschluss enden – sonst (spät am Wochenende) Krypto
    if (weekendKind(type) && !this.g.clock.turbo) {
      const win = this.g.bat.wk.window(now);
      if (!win || win.lockAt - this.g.clock.now() - (w.signupEndsAt - Date.now()) < 2 * HOUR) type = 'crypto';
    }
    try {
      this.createSpecial(type, { name: `${SPECIAL_TYPES[type].title} ${this.#weekLabel(w.key)}`, signupEndsAt: w.signupEndsAt, kind: 'weekend' });
    } catch (e) { console.warn('[sonderturnier]', e.message); }
  }

  #weekLabel(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
    if (m) { const sat = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + 5 * DAY); return `${sat.getUTCDate()}.${sat.getUTCMonth() + 1}.`; }
    const n = /W(\d+)/.exec(String(key));
    return n ? `Woche ${Number(n[1]) + 1}` : '';
  }

  // ================================================================ Plan der Spielleitung
  #planTick(now) {
    for (const x of this.plan) {
      if (x.status !== 'planned' || now < x.announceAt) continue;
      try {
        const t = this.createSpecial(x.type, { name: x.name, size: x.size, durationMin: x.durationMin, signupEndsAt: Math.max(x.signupEndsAt, Date.now() + 60_000), kind: 'plan', auto: false, actor: { name: x.by } });
        x.status = 'created';
        x.tourId = t.id;
      } catch (e) {
        x.status = 'cancelled';
        x.reason = String(e.message).slice(0, 120);
        console.warn('[sonderturnier]', e.message);
      }
      this.#dirty();
    }
    // alte Einträge kappen
    if (this.plan.length > 40) this.plan = this.plan.filter((x, i) => x.status === 'planned' || i < 30);
  }

  /** Spielleitung: Sonderturnier planen. announceAt (Ankündigung, Standard jetzt), signupEndsAt (Anmeldeschluss) */
  planSpecial(actor, v = {}) {
    const g = this.g;
    const now = g.clock.now();
    const type = String(v.type ?? '');
    if (!isEvtType(type)) throw new Error('Unbekannte Art von Sonderturnier');
    const announceAt = v.announceAt ? Number(v.announceAt) : now;
    const signupEndsAt = Number(v.signupEndsAt);
    if (!Number.isFinite(announceAt) || announceAt < now - 60_000 || announceAt > now + 60 * DAY) throw new Error('Ankündigung: höchstens 60 Tage im Voraus');
    const minGap = g.clock.turbo ? 30_000 : 5 * 60_000;
    if (!(signupEndsAt >= announceAt + minGap && signupEndsAt < announceAt + 30 * DAY)) throw new Error(`Anmeldeschluss muss nach der Ankündigung liegen (mindestens ${g.clock.turbo ? '30 Sekunden' : '5 Minuten'}, höchstens 30 Tage)`);
    const size = Number(v.size);
    if (!TOURNAMENT_SIZES.includes(size)) throw new Error('Größe: 4, 8 oder 16 Spieler');
    const durationMin = Math.round(Number(v.durationMin));
    if (!g.bat.durations().includes(durationMin)) throw new Error('Ungültige Rundendauer');
    const name = cleanText(v.name, 40) || SPECIAL_TYPES[type].title;
    if (name.length < 3) throw new Error('Name: mindestens 3 Zeichen');
    const x = {
      id: uid(4), type, name, size, durationMin, announceAt, signupEndsAt, status: 'planned', tourId: null, by: actor?.name ?? 'Spielleitung', createdAt: now,
      weekendKey: v.replaceWeekend ? g.clock.localDay(signupEndsAt).week : null,   // ersetzt das automatische Turnier dieser Woche
    };
    this.plan.unshift(x);
    this.#dirty();
    g.log('event', `Sonderturnier „${name}“ geplant: Ankündigung ${new Date(announceAt).toLocaleString('de-DE', { timeZone: this.cfg.timezone })}`);
    this.#planTick(now);
    return x;
  }

  // ================================================================ Saisonfinale-Woche
  /** Beginn der Finalwoche dieser Saison (höchstens ein Drittel der Saison) oder null (aus) */
  finaleStartAt() {
    const days = Number(this.cfg.evtFinaleDays) || 0;
    const s = this.g.season;
    if (days <= 0 || !s?.endsAt) return null;
    const len = Math.max(0, s.endsAt - (s.startedAt ?? s.endsAt));
    return s.endsAt - Math.min(days * this.dayLen, len / 3);
  }

  finaleActive() { return !!this.finale && this.finale.season === this.g.season.n && !this.finale.final; }

  /** Finalwoche beginnen: Ausgangswerte aller Spieler festhalten, Ankündigung an alle */
  startFinale({ manual = false } = {}) {
    const g = this.g;
    if (this.finaleActive()) throw new Error('Die Saisonfinale-Woche läuft bereits');
    const now = g.clock.now();
    const start = {};
    for (const p of this.#humans()) start[p.id] = [r2(g.equity(p)), p.trades ?? 0];
    this.finale = { season: g.season.n, startedAt: now, endsAt: g.season.endsAt, start, manual };
    this.cache = null;
    this.#dirty();
    const days = Math.max(1, Math.round((g.season.endsAt - now) / this.dayLen));
    const text = `Die letzten ${days} Tag${days === 1 ? '' : 'e'} der Saison ${g.season.n} haben eine eigene Wertung: Es zählt die Rendite des Hauptdepots ab jetzt${this.cfg.evtFinaleMinTrades ? ` (mindestens ${this.cfg.evtFinaleMinTrades} Trades in der Finalwoche)` : ''}. Die besten drei bekommen XP und Erfolge.`;
    for (const p of this.#humans()) g.notify(p.id, { kind: 'season', title: 'Saisonfinale-Woche beginnt', text, action: { tab: 'battles' } });
    g.log('event', `Saisonfinale-Woche der Saison ${g.season.n} beginnt${manual ? ' (Spielleitung)' : ''}`);
    g.broadcast({ type: 'evt', what: 'finale', season: g.season.n, endsAt: g.season.endsAt });
    return this.finale;
  }

  /** Ausgangswert der Finalwoche anpassen: Nachschuss/Belastung (delta €) oder Depot zurückgesetzt (null → neu erfassen) */
  adjust(pid, delta) {
    const st = this.finaleActive() ? this.finale.start[pid] : null;
    if (!st) return;
    if (delta === null) delete this.finale.start[pid];
    else st[0] = r2(st[0] + Number(delta || 0));
    this.cache = null;
    this.#dirty();
  }

  #humans() { return [...this.g.players.values()].filter((p) => !p.rival && !p.banned && !p.deleted); }

  /** Wertung der Finalwoche (Zwischenspeicher je Takt): [{id, name, ret, trades, ok}] sortiert, gewertete zuerst */
  ranking() {
    const g = this.g, f = this.finale;
    if (!f) return [];
    if (f.final) return f.final;
    const at = g.tickCount ?? 0;   // höchstens einmal je Takt rechnen
    if (this.cache && this.cache.at === at) return this.cache.rows;
    const min = Number(this.cfg.evtFinaleMinTrades) || 0;
    const rows = [];
    for (const p of this.#humans()) {
      let st = f.start[p.id];
      if (!st) { st = f.start[p.id] = [r2(g.equity(p)), p.trades ?? 0]; this.#dirty(); }   // später dazugekommen
      const eq = g.equity(p);
      const trades = Math.max(0, (p.trades ?? 0) - st[1]);
      rows.push({ id: p.id, name: p.name, ret: st[0] > 0 ? r2((eq / st[0] - 1) * 100) : 0, trades, ok: trades >= min });
    }
    rows.sort((a, b) => (b.ok - a.ok) || (b.ret - a.ret) || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.rank = r.ok ? i + 1 : null; });
    this.cache = { at, rows };
    return rows;
  }

  /** Saisonende (game.endSeason, vor dem Zurücksetzen): Finalwertung abschließen, Podest belohnen */
  seasonEnd() {
    const g = this.g, f = this.finale;
    if (!f || f.season !== g.season.n || f.final) return null;
    this.cache = null;
    const rows = this.ranking().map(({ id, name, ret, trades, ok, rank }) => ({ id, name, ret, trades, ok, rank }));
    f.final = rows.slice(0, 20);
    f.endedAt = g.clock.now();
    const podium = rows.filter((r) => r.ok).slice(0, 3);
    const xp = Number(this.cfg.evtFinaleXp) || 0;
    podium.forEach((r, i) => {
      const p = g.players.get(r.id);
      if (!p) return;
      g.prog.addXp(p, Math.round(xp * [1, 0.6, 0.3][i]));
      g.unlock(p, 'evt_final_podium');
      if (i === 0) g.unlock(p, 'evt_final_win');
      g.markDirty(p);
    });
    for (const r of rows) {
      const pi = podium.findIndex((x) => x.id === r.id);
      const gotXp = pi >= 0 ? Math.round(xp * [1, 0.6, 0.3][pi]) : 0;
      const ranked = rows.filter((x) => x.ok).length;
      const win = podium[0];
      g.notify(r.id, {
        kind: 'season', title: `Saisonfinale-Woche: ${r.rank ? `Platz ${r.rank}` : 'nicht gewertet'}`,
        text: r.rank ? `Deine Rendite in der Finalwoche: ${pctTxt(r.ret)} – Platz ${r.rank} von ${ranked}.${r.rank <= 3 ? ` Du stehst auf dem Podest!${gotXp ? ` +${gotXp} XP.` : ''}` : ''}${win && win.id !== r.id ? ` Gewonnen hat ${win.name} mit ${pctTxt(win.ret)}.` : ''}`
          : `Für die Wertung fehlten Trades (${r.trades} von ${this.cfg.evtFinaleMinTrades}).${win ? ` Gewonnen hat ${win.name} mit ${pctTxt(win.ret)}.` : ''}`,
        facts: [
          r.rank && ['Dein Platz', `${r.rank} von ${ranked}`, r.rank <= 3 ? 'pos' : null],
          ['Deine Rendite', pctTxt(r.ret), r.ret > 0 ? 'pos' : r.ret < 0 ? 'neg' : null],
          ['Deine Trades', `${r.trades}${r.ok ? '' : ` (mindestens ${this.cfg.evtFinaleMinTrades} für die Wertung)`}`],
          gotXp && ['Belohnung', `+${gotXp} XP`, 'pos'],
          win && ['Sieger', `${win.name} (${pctTxt(win.ret)})`],
        ],
        action: { tab: 'battles' },
      });
    }
    if (podium.length) {
      this.finaleHall.unshift({ season: f.season, endedAt: f.endedAt, podium: podium.map((r) => ({ name: r.name, ret: r.ret })) });
      if (this.finaleHall.length > 10) this.finaleHall.length = 10;
    }
    this.#dirty();
    g.log('event', `Saisonfinale-Woche beendet – ${podium.length ? podium.map((r, i) => `${i + 1}. ${r.name} (${pctTxt(r.ret)})`).join(', ') : 'niemand gewertet'}`);
    return podium;
  }

  #finaleTick(now) {
    const at = this.finaleStartAt();
    if (at === null || now < at || now >= this.g.season.endsAt) return;
    if (this.finale?.season === this.g.season.n) return;   // läuft oder schon gewertet (auch manuell gestartet)
    try { this.startFinale(); } catch (e) { console.warn('[saisonfinale]', e.message); }
  }

  // ================================================================ Turnier-Ende (tournaments.js)
  onTournamentEnd(t) {
    if (!isEvtType(t?.mode)) return;
    const g = this.g;
    for (const s of t.seeds ?? []) { const p = g.players.get(s.id); if (p && !p.rival) g.unlock(p, 'evt_special_play'); }
    const w = t.winner && g.players.get(t.winner);
    if (w) {
      const xp = Number(this.cfg.evtSpecialWinXp) || 0;
      if (xp) g.prog.addXp(w, xp);
      g.unlock(w, 'evt_special_win');
      w.evtWins = { ...(w.evtWins ?? {}), [t.mode]: (w.evtWins?.[t.mode] ?? 0) + 1 };
      if ([ROTATION, CLASSIC_ROTATION].some((set) => set.every((k) => w.evtWins[k] > 0))) g.unlock(w, 'evt_special_all');   // alle Arten einer Reihe gewonnen
      g.markDirty(w);
    }
    // Ruhmeshalle nur mit Sieger (ein Turnier ohne Sieger gehört nicht hinein)
    if (t.winnerName) {
      this.hall.unshift({ id: t.id, name: t.name, type: t.mode, winner: t.winnerName, runnerUp: t.runnerUpName ?? null, players: t.seeds?.length ?? 0, endedAt: t.endedAt ?? g.clock.now(), season: g.season.n });
      if (this.hall.length > 30) this.hall.length = 30;
    }
    this.cache = null;
    this.#dirty();
  }

  tick() {
    const now = this.g.clock.now();
    this.#planTick(now);
    this.#weekendTick(now);
    this.#finaleTick(now);
  }

  // ================================================================ Zeitung (press.js)
  /**
   * Abschnitt „Sonderereignisse“ für die Börsenzeitung: laufende/angekündigte Sonderturniere, Sieger der letzten
   * 36 Stunden, Stand der Finalwoche. Nur Spieldaten. Liefert {title, text, by, facts} oder null (nichts zu berichten).
   */
  pressSection(now = this.g.clock.now()) {
    if (this.cfg.evtPress === false) return null;
    const g = this.g;
    const parts = [];
    const facts = {};
    // Daten des Offline-Texts (offtext corpus/a-presse/rubriken.js pressPaper.turniere); parts bleibt der Notfall-Satzbau
    const off = { sieger: [], laufend: null, angekuendigt: null, finale: null, finalSieger: null };
    const specials = g.tour.list.filter((t) => t.special);
    const done = specials.filter((t) => t.status === 'done' && t.winnerName && Date.now() - (t.endedAt ?? 0) < 36 * HOUR).slice(0, 2);
    for (const t of done) {
      const modus = BATTLE_MODES[t.mode]?.name ?? t.modeName;
      parts.push(`Das Sonderturnier „${t.name}“ (${modus}) ist entschieden: ${t.winnerName} setzte sich${t.runnerUpName ? ` im Finale gegen ${t.runnerUpName}` : ''} durch.`);
      (facts.sieger ??= []).push(`${t.name}: ${t.winnerName}${t.runnerUpName ? ` vor ${t.runnerUpName}` : ''}`);
      off.sieger.push({ turnier: t.name, modus, name: t.winnerName, ...(t.runnerUpName ? { zweiter: t.runnerUpName } : {}) });
    }
    const running = specials.find((t) => t.status === 'running');
    if (running) {
      const left = (running.rounds[running.round] ?? []).filter((m) => m.status !== 'done').length;
      const rn = roundName(Math.max(0, running.round), running.totalRounds);
      parts.push(`Im Sonderturnier „${running.name}“ läuft ${rn.startsWith('Runde') ? 'die' : 'das'} ${rn}${left ? ` mit ${left} offenen Paarung${left === 1 ? '' : 'en'}` : ''}. ${SPECIAL_TYPES[running.mode]?.blurb ?? ''}`.trim());
      facts.laufend = `${running.name} (${running.modeName}), ${running.seeds.length} Teilnehmer`;
      off.laufend = { turnier: running.name, modus: running.modeName, runde: rn, offen: left, teilnehmer: running.seeds.length, ...(SPECIAL_TYPES[running.mode]?.blurb ? { blurb: SPECIAL_TYPES[running.mode].blurb } : {}) };
    }
    const signup = specials.find((t) => t.status === 'signup');
    if (signup) {
      parts.push(`Angekündigt: „${signup.name}“ (${signup.modeName}) – ${signup.players.length} von ${signup.size} Plätzen sind vergeben, die Anmeldung läuft unter „Battles“.`);
      facts.angekuendigt = `${signup.name} (${signup.modeName}), ${signup.players.length} von ${signup.size} Plätzen`;
      off.angekuendigt = { turnier: signup.name, modus: signup.modeName, belegt: signup.players.length, plaetze: signup.size };
    }
    if (this.finaleActive()) {
      const rows = this.ranking().filter((r) => r.ok);
      const daysLeft = Math.max(0, Math.ceil((g.season.endsAt - now) / this.dayLen));
      parts.push(rows.length
        ? `Saisonfinale-Woche: Vorne liegt ${rows[0].name} mit ${pctTxt(rows[0].ret)}${rows[1] ? `, dahinter ${rows[1].name} (${pctTxt(rows[1].ret)})` : ''}. Noch ${daysLeft} Tag${daysLeft === 1 ? '' : 'e'} bis zum Saisonende.`
        : `Die Saisonfinale-Woche läuft – noch hat niemand genug Trades für die Wertung. Noch ${daysLeft} Tag${daysLeft === 1 ? '' : 'e'} bis zum Saisonende.`);
      facts.finale = rows.slice(0, 3).map((r) => `${r.name} ${pctTxt(r.ret)}`);
      facts.restTage = daysLeft;
      off.finale = { ...(rows[0] ? { erster: { name: rows[0].name, pct: r2(rows[0].ret) } } : {}), ...(rows[1] ? { zweiter: { name: rows[1].name, pct: r2(rows[1].ret) } } : {}), restTage: daysLeft };
    } else if (this.finale?.final && this.finale.season === g.season.n - 1 && now - (this.finale.endedAt ?? 0) < 36 * HOUR) {
      const pod = this.finale.final.filter((r) => r.ok).slice(0, 3);
      if (pod.length) {
        parts.push(`Die Finalwoche der Saison ${this.finale.season} gewann ${pod[0].name} mit ${pctTxt(pod[0].ret)}${pod.length > 1 ? `; aufs Podest kamen außerdem ${pod.slice(1).map((r) => r.name).join(' und ')}` : ''}.`);
        facts.finalSieger = pod.map((r) => `${r.name} ${pctTxt(r.ret)}`);
        off.finalSieger = { saison: this.finale.season, erster: { name: pod[0].name, pct: r2(pod[0].ret) }, weitere: pod.slice(1).map((r) => r.name) };
      }
    }
    if (!parts.length) return null;
    const text = offRender(g, 'pressPaper.turniere', off, { key: `${g.season?.n ?? 1}-${g.day}|turniere` })?.text;
    const out = { title: 'Turniere und Sonderereignisse', text: text ?? parts.join(' '), by: 'vorlage', facts };
    if (text) Object.defineProperty(out, 'off', { value: { id: 'pressPaper.turniere', data: off }, enumerable: false });
    return out;
  }

  // ================================================================ Ansichten
  /** Öffentliche Sicht (Battles-Ansicht): Finalwoche mit Wertung, nächstes Wochenend-Turnier, Plan, Ruhmeshalle */
  view(p) {
    const g = this.g, now = g.clock.now();
    const f = this.finale;
    let finale = null;
    if (f && (this.finaleActive() || (f.final && now - (f.endedAt ?? 0) < 7 * DAY))) {
      const rows = this.ranking();
      const me = p ? rows.find((r) => r.id === p.id) : null;
      finale = {
        season: f.season, active: this.finaleActive(), cancelled: !!f.cancelled, startedAt: f.startedAt, endsAt: this.finaleActive() ? g.season.endsAt : f.endsAt, endedAt: f.endedAt ?? null,
        minTrades: Number(this.cfg.evtFinaleMinTrades) || 0, count: rows.length,
        rows: rows.slice(0, 15).map(({ id, ...r }) => ({ ...r, me: !!p && id === p.id })),
        me: me ? { rank: me.rank, ret: me.ret, trades: me.trades, ok: me.ok } : null,
      };
    }
    const startAt = this.finaleStartAt();
    const type = this.nextType();
    return {
      finale,
      finaleNext: !finale && startAt && startAt > now ? { at: startAt, season: g.season.n, days: Number(this.cfg.evtFinaleDays) || 0 } : null,
      weekend: this.cfg.evtWeekendTour ? { type, ...SPECIAL_TYPES[type], modeName: BATTLE_MODES[type].name, desc: BATTLE_MODES[type].desc, at: this.nextWeekendAt(now) } : null,
      planned: this.plan.filter((x) => x.status === 'planned').slice(0, 5).map((x) => ({ id: x.id, type: x.type, name: x.name, announceAt: x.announceAt, signupEndsAt: x.signupEndsAt, modeName: BATTLE_MODES[x.type].name })),
      hall: this.hall.slice(0, 8).map((h) => ({ ...h, modeName: BATTLE_MODES[h.type]?.name ?? h.type })),
      finaleHall: this.finaleHall.slice(0, 3),
      types: Object.fromEntries(Object.keys(SPECIAL_TYPES).map((k) => [k, { ...SPECIAL_TYPES[k], modeName: BATTLE_MODES[k].name, desc: BATTLE_MODES[k].desc }])),
    };
  }

  /** Admin-Sicht: Plan (alle Einträge), Zustand des Wochenend-Turniers und der Finalwoche */
  adminView() {
    return {
      ...this.view(null),
      plan: this.plan.slice(0, 30),
      weekendKey: this.weekendKey,
      finaleStartAt: this.finaleStartAt(),
      finaleActive: this.finaleActive(),
      sizes: TOURNAMENT_SIZES, durations: this.g.bat.durations(),
    };
  }

  /** Admin: {op: 'plan'|'unplan'|'weekendNow'|'finaleStart'|'finaleStop', …} */
  admin(actor, v = {}) {
    const g = this.g;
    if (v.op === 'plan') { const x = this.planSpecial(actor, v); return { planned: x.name, id: x.id, status: x.status }; }
    if (v.op === 'unplan') {
      const x = this.plan.find((e) => e.id === String(v.id ?? ''));
      if (!x || x.status !== 'planned') throw new Error('Geplantes Sonderturnier nicht gefunden');
      x.status = 'cancelled';
      x.reason = 'Von der Spielleitung gestrichen';
      this.#dirty();
      return { unplanned: x.name };
    }
    if (v.op === 'weekendNow') {
      const type = isEvtType(v.type) ? v.type : this.nextType();
      if (!isEvtType(v.type)) this.weekendN++;
      const w = this.weekendWindow();
      if (w) { this.weekendKey = w.key; this.#dirty(); }
      const t = this.createSpecial(type, { actor, kind: 'weekend', signupEndsAt: w?.signupEndsAt ?? Date.now() + Math.max(0.1, Number(this.cfg.evtWeekendSignupHours) || 6) * HOUR });
      return { tournament: t.name, id: t.id };
    }
    if (v.op === 'finaleStart') { const f = this.startFinale({ manual: true }); return { finale: f.season }; }
    if (v.op === 'finaleStop') {
      if (!this.finaleActive()) throw new Error('Die Saisonfinale-Woche läuft nicht');
      // abbrechen ohne Wertung; für diese Saison startet sie nicht automatisch neu
      this.finale.final = [];
      this.finale.endedAt = g.clock.now();
      this.finale.cancelled = true;
      this.cache = null;
      this.#dirty();
      g.log('event', 'Saisonfinale-Woche von der Spielleitung beendet (ohne Wertung)');
      return { finale: 'gestoppt' };
    }
    throw new Error('Unbekannte Aktion für Sonderereignisse');
  }
}

/** Aktionen für das Gateway (WebSocket & REST) */
export function evtActions(g) {
  return { evtView: (p) => ({ evt: g.evt.view(p) }) };
}
