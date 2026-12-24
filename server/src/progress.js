// Fortschritt: Ranglisten (Gesamt, Tag, Woche, Elo, Sharpe), eigener Rang, Ligen mit Auf-/Abstieg,
// Erfahrungspunkte & Stufen, Tages- und Wochenaufgaben (nach Machbarkeit), Neu-frei-Aufgaben, Saison-Rückblick und Ruhmeshalle.
// Tages- und Wochenaufgaben wechseln um 0 Uhr (Zeitzone der Börse) – Tagesaufgaben jeden Kalendertag, Wochenaufgaben am Montag.
import { SECTORS, SECTOR_OF } from './world.js';
import { tzParts, isTradingDate, zonedTs } from './calendar.js';
import { UNL_BY_ID, UNL_FINAL, UNL_MAX_LEVEL, unlXpFor, unlMissText } from '../public/js/unlocks.js';
import { riskScore, riskParams, riskParamsFor, seriesOf } from './riskscore.js';
import { realReturnPct, priceChangePct } from './kaufkraft.js';
import { shuffled } from './util.js';
import { CLAN_MIN_RANKED } from './clubs.js';

export const TIERS = ['Bronze', 'Silber', 'Gold', 'Platin', 'Diamant'];

/**
 * Tages- und Wochenaufgaben.
 * feat: Aufgabe braucht eine freischaltbare Funktion (unlocks.js) – gestufte Spieler bekommen sie erst, wenn sie frei ist.
 * alt:  Text für gestufte Spieler, solange die genannte Funktion noch gesperrt ist (die Aufgabe selbst bleibt machbar).
 * need: Machbarkeit (questOk) – nur Aufgaben, die heute wirklich gehen, werden vergeben:
 *   open      Börse heute offen (Handelstag, kein Wochenende oder Feiertag)
 *   trade     heute lässt sich noch handeln: fortlaufender Handel vor der Schlussauktion oder Abendhandel mit mindestens
 *             30 Minuten Rest (wer erst abends spielt, bekommt keine Aufgabe, die er nicht mehr schaffen kann)
 *   book      fortlaufender Handel heute noch mindestens 30 Minuten (Maker-Ausführung im Orderbuch)
 *   auction   die Schlussauktion heute steht noch bevor (Eröffnungs- oder Schlussauktion)
 *   evening   Abendhandel heute eingeschaltet und noch mindestens 30 Minuten offen
 *   weekend   heute kein Handelstag und der Wochenendhandel ist eingeschaltet
 *   afterAny  Abend- oder Wochenendhandel eingeschaltet
 *   held      der Spieler hält eine Aktie (für Stopp und Gewinnmitnahme)
 *   tips      Prognose-Tippspiel an und genug offene Fragen (bzw. heute Handelstag: neue Fragen nach Handelsschluss)
 *   agm       offene Hauptversammlung einer Aktie aus dem Depot, noch nicht abgestimmt
 *   bill      laufende Abstimmung im Parlament, noch nicht abgestimmt
 *   paper     Börsenzeitung eingeschaltet und mindestens eine Ausgabe da
 *   cfg:<k>   Admin-Schalter <k> ist an
 * click: reine Klickaufgabe (ohne Entscheidung am Markt) – höchstens CLICK_MAX davon je Tag (docs/BALANCING.md 68)
 * atClose: Zustandsaufgabe, die nur am letzten Handelsschluss der Woche gewertet wird.
 */
/** so viele reine Klickaufgaben höchstens je Tag */
export const CLICK_MAX = 1;
export const QUESTS = {
  daily: [
    { id: 'd_trade3',  kind: 'trade',     n: 3, xp: 30, text: 'Führe 3 Trades aus', need: ['open', 'trade'] },
    { id: 'd_stop',    kind: 'stop',      n: 1, xp: 30, text: 'Sichere eine Aktie aus deinem Depot mit Stop-Loss, Trailing-Stop oder OCO ab', alt: { feat: 'advorders', text: 'Sichere eine Aktie aus deinem Depot mit einem Stop-Loss ab' }, need: ['held'] },
    { id: 'd_vote',    kind: 'vote',      n: 1, xp: 25, text: 'Stimme im Parlament ab', need: ['bill'] },
    { id: 'd_maker',   kind: 'makerfill', n: 1, xp: 35, text: 'Lass eine Limit-Order im Buch ausführen (Maker)', need: ['open', 'book'] },
    { id: 'd_company', kind: 'company',   n: 2, xp: 20, click: true, text: 'Sieh dir 2 Unternehmensprofile an' },
    { id: 'd_profit',  kind: 'profit',    n: 1, xp: 40, text: 'Schließe einen Trade mit Gewinn', need: ['open', 'trade', 'held'] },
    { id: 'd_auction', kind: 'auction',   n: 1, xp: 35, text: 'Nimm an einer Eröffnungs- oder Schlussauktion teil', need: ['open', 'auction'] },
    { id: 'd_comment', kind: 'comment',   n: 1, xp: 15, click: true, text: 'Schreibe einen Kommentar zu einer Aktie oder Vorlage' },
    { id: 'd_agm',     kind: 'agm',       n: 1, xp: 30, text: 'Stimme auf einer Hauptversammlung ab', need: ['agm'] },
    { id: 'd_tip',     kind: 'tip',       n: 3, xp: 25, text: 'Gib 3 Tipps im Prognose-Tippspiel ab', need: ['tips'] },
    { id: 'd_paper',   kind: 'paper',     n: 1, xp: 15, click: true, text: 'Lies die aktuelle Börsenzeitung', need: ['paper'] },
    { id: 'd_alert',   kind: 'alert',     n: 1, xp: 15, click: true, text: 'Setze einen Kursalarm für den nächsten Handelstag' },
    { id: 'd_weekend', kind: 'evening',   n: 1, xp: 30, text: 'Handle einmal im Wochenendhandel', need: ['weekend'] },
    // passen abends und am Wochenende (Börse zu): Plan für den nächsten Handelstag, Abendhandel
    { id: 'd_plan',    kind: 'preorder',  n: 1, xp: 25, text: 'Merke eine Order für den nächsten Handelstag vor (bei geschlossener Börse)' },
    { id: 'd_evening', kind: 'evening',   n: 1, xp: 30, text: 'Handle einmal im Abendhandel', need: ['open', 'evening'] },
  ],
  weekly: [
    { id: 'w_trade25', kind: 'trade',        n: 25, xp: 120, text: 'Führe 25 Trades aus' },
    { id: 'w_sectors', kind: 'hold_sectors', n: 4,  xp: 100, text: 'Halte gleichzeitig Aktien aus 4 Sektoren', state: true },
    { id: 'w_battle',  kind: 'battle_play',  n: 2,  xp: 100, text: 'Spiele 2 Battles', feat: 'battlebot' },
    { id: 'w_win',     kind: 'battle_win',   n: 1,  xp: 120, text: 'Gewinne ein Battle', feat: 'battlebot' },
    { id: 'w_div',     kind: 'dividend',     n: 1,  xp: 80,  text: 'Kassiere eine Dividende' },
    { id: 'w_return',  kind: 'week_return',  n: 1,  xp: 150, text: 'Beende die Woche mit mindestens +1 % im Hauptdepot (gewertet zum letzten Handelsschluss der Woche)', state: true, atClose: true },
    { id: 'w_vote',    kind: 'vote',         n: 3,  xp: 90,  text: 'Stimme bei 3 Vorlagen ab' },
    { id: 'w_tiphit',  kind: 'tip_hit',      n: 5,  xp: 100, text: 'Liege 5-mal richtig im Prognose-Tippspiel', need: ['cfg:predictEnabled'] },
    { id: 'w_evening', kind: 'evening',      n: 2,  xp: 80,  text: 'Handle 2-mal im Abend- oder Wochenendhandel', need: ['afterAny'] },
  ],
};

/**
 * Aufgaben zu frisch freigeschalteten Funktionen (gestufte Spieler): erscheinen mit der Freischaltung, bleiben bis
 * erledigt (ohne Frist). use_<id>: der Spieler hat einen Befehl ausgeführt, der diese Funktion braucht (unlocks.js).
 */
export const UNL_QUESTS = {
  etf:       { kind: 'use_etf',       xp: 40, text: 'Neu frei: Gib deine erste Order für einen ETF auf' },
  battlebot: { kind: 'battle_play',   xp: 40, text: 'Neu frei: Spiele dein erstes Schnell-Battle gegen den Index-Bot' },
  bond:      { kind: 'use_bond',      xp: 40, text: 'Neu frei: Gib deine erste Order für eine Anleihe auf' },
  advorders: { kind: 'use_advorders', xp: 40, text: 'Neu frei: Setze einen Trailing-Stop, eine OCO- oder eine Bracket-Order' },
  battles:   { kind: 'use_battles',   xp: 40, text: 'Neu frei: Fordere einen Spieler heraus oder melde dich zu einem Turnier an' },
  clans:     { kind: 'use_clans',     xp: 40, text: 'Neu frei: Gründe einen Clan oder tritt einem bei' },
  commodity: { kind: 'use_commodity', xp: 40, text: 'Neu frei: Handle einen Rohstoff, eine Devise oder WiboCoin' },
  politics:  { kind: 'use_politics',  xp: 40, text: 'Neu frei: Tritt einer Partei bei, zeichne eine Vorlage mit oder unterstütze eine Partei' },
  short:     { kind: 'use_short',     xp: 40, text: 'Neu frei: Gib deine erste Leerverkaufs-Order auf – und behalte die Margin im Blick' },
  derivs:    { kind: 'use_derivs',    xp: 40, text: 'Neu frei: Kaufe deinen ersten Optionsschein oder Turbo' },
  firm:      { kind: 'use_firm',      xp: 60, text: 'Neu frei: Gründe unter „Meine Firma“ deine eigene Aktiengesellschaft' },
  takeover:  { kind: 'company',       xp: 40, text: 'Neu frei: Sieh dir in einem Unternehmensprofil die Aktionärsstruktur an' },
};
const FRESH = Object.entries(UNL_QUESTS).map(([feat, q]) => ({ id: `u_${feat}`, n: 1, fresh: feat, ...q }));
const QUEST_BY_ID = Object.fromEntries([...QUESTS.daily, ...QUESTS.weekly, ...FRESH].map((q) => [q.id, q]));
export const questDef = (id) => QUEST_BY_ID[id] ?? null;

/**
 * Ist die Aufgabe unter diesen Umständen machbar? (rein, testbar)
 * env = { open, cfg, held, tipsOpen, agm, bill, paper }
 */
export function questOk(def, env) {
  const cfg = env.cfg ?? {};
  for (const k of def?.need ?? []) {
    if (k.startsWith('cfg:')) { if (!cfg[k.slice(4)]) return false; continue; }
    const ok = k === 'open' ? !!env.open
      : k === 'weekend' ? !env.open && !!cfg.weekendTrading
      : k === 'trade' ? env.left?.trade !== false
      : k === 'book' ? env.left?.book !== false
      : k === 'auction' ? env.left?.auction !== false
      : k === 'evening' ? !!cfg.eveningTrading && env.left?.evening !== false
      : k === 'afterAny' ? !!(cfg.eveningTrading || cfg.weekendTrading)
      : k === 'held' ? !!env.held
      : k === 'tips' ? cfg.predictEnabled !== false && ((env.tipsOpen ?? 0) >= (def.n ?? 1) || !!env.open)
      : k === 'agm' ? cfg.agmEnabled !== false && !!env.agm
      : k === 'bill' ? !!env.bill
      : k === 'paper' ? cfg.pressPaper !== false && !!env.paper
      : true;
    if (!ok) return false;
  }
  return true;
}

/**
 * Aufgaben an Freischaltungen und Machbarkeit anpassen (rein, testbar).
 * - pool: für eine neue Auswahl nur Aufgaben ohne gesperrte Funktion, die heute machbar sind (ok)
 * - fair(): bereits vergebene Aufgaben ohne Fortschritt, die gesperrt oder nicht (mehr) machbar sind, durch freie,
 *   machbare ersetzen (gleiche Liste, nicht doppelt, deterministisch); begonnene oder erledigte Aufgaben bleiben gültig.
 * @param {(feat: string) => boolean} locked @param {(def: any) => boolean} [ok]
 */
export function questPool(list, locked, ok = () => true) { return list.filter((q) => (!q.feat || !locked(q.feat)) && ok(q)); }
export function questFair(entries, list, locked, seed = '', ok = () => true) {
  let changed = false;
  const have = new Set(entries.map((e) => e.id));
  const clicks = (x) => entries.filter((e) => e !== x && QUEST_BY_ID[e.id]?.click).length;
  const free = pick(questPool(list, locked, ok).filter((q) => !have.has(q.id)), list.length, `${seed}|fair`);
  for (const e of entries) {
    const def = QUEST_BY_ID[e.id];
    if (e.done || e.progress > 0) continue;
    if (def && !(def.feat && locked(def.feat)) && ok(def)) continue;
    const i = free.findIndex((q) => !q.click || clicks(e) < CLICK_MAX);
    if (i < 0) break;
    const nx = free.splice(i, 1)[0];
    e.id = nx.id; e.progress = 0; e.done = false;
    changed = true;
  }
  return changed;
}
/** Tagesauswahl (rein, testbar): n Aufgaben, davon höchstens CLICK_MAX reine Klickaufgaben; bei zu wenig Auswahl lieber eine Aufgabe weniger */
export function pickDaily(list, n, seed) {
  const out = [];
  for (const q of pick(list, list.length, seed)) {
    if (out.length >= n) break;
    if (q.click && out.filter((x) => x.click).length >= CLICK_MAX) continue;
    out.push(q);
  }
  return out;
}
/** Anzeigetext einer Aufgabe (gestufte Spieler: ohne noch gesperrte Orderarten) */
export const questText = (def, locked) => (def.alt && locked(def.alt.feat) ? def.alt.text : def.text);

/**
 * Stufen aus Erfahrungspunkten: Stufe N braucht 50 · (N−1) · N XP – Abstand wächst je Stufe um 100 XP
 * (2: 100, 3: 300, 4: 600, 5: 1.000, 6: 1.500, 7: 2.100, 8: 2.800, 9: 3.600, 10: 4.500). Herleitung: docs/BALANCING.md.
 */
export const xpForLevel = unlXpFor;
/** „Noch 115 XP bis Stufe 5.“ – für Meldungen im Posteingang */
export function toNext(xp) {
  const x = Math.max(0, Number(xp) || 0), l = levelOf(x);
  return `Noch ${Math.round(xpForLevel(l + 1) - x).toLocaleString('de-DE')} XP bis Stufe ${l + 1}.`;
}
export function levelOf(xp) {
  const x = Math.max(0, Number(xp) || 0);
  let l = Math.max(1, Math.floor((1 + Math.sqrt(1 + (8 * x) / 100)) / 2));
  while (xpForLevel(l + 1) <= x) l++;
  while (l > 1 && xpForLevel(l) > x) l--;
  return l;
}

function pick(list, n, seed) {
  // deterministisch je Tag/Woche und Spieler, damit Neustarts nichts verändern
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = h % (i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr.slice(0, n);
}

/** Mindestschwankung der Sharpe-Rechnung (p. a.): Wer fast nur Bargeld hält, teilt sonst durch fast null */
export const SHARPE_VOL_MIN = 0.02;
/** Sharpe aus täglichen Überrenditen (rein, testbar); null bei weniger als min Werten */
export function sharpeOf(ex, { min = 20, perYear = 252 } = {}) {
  const r = ex.filter(Number.isFinite);
  if (r.length < Math.max(2, min)) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1));
  return (mean * Math.sqrt(perYear)) / Math.max(sd, SHARPE_VOL_MIN / Math.sqrt(perYear));
}

export class Progress {
  constructor(g, saved) {
    this.g = g;
    this.hallOfFame = saved?.hallOfFame ?? [];
    this.board = null;
    this.ranks = new Map();
    this.scores = new Map();   // pid → Aufschlüsselung der Wertungsrendite (riskscore.js)
    // Ab welcher Saison die Wertungsrendite Rang, Liga und Karriere bestimmt. Bestehende Spielstände stellen erst zur
    // nächsten Saison um (eine laufende Saison wechselt nicht mittendrin die Regeln); neue Spielwelten sofort.
    this.riskFrom = Number.isFinite(saved?.riskFrom) ? saved.riskFrom : null;
    this.legacySave = !!saved && !Number.isFinite(saved?.riskFrom);
    // Ebenso: neue Sharpe-Rechnung (gegen den Guthabenzins) und Clan-Rangliste nach Wertungsrendite ab drei Mitgliedern
    this.rules2From = Number.isFinite(saved?.rules2From) ? saved.rules2From : null;
    this.legacySave2 = !!saved && !Number.isFinite(saved?.rules2From);
    // Ebenso: schärferer Schwankungsabzug (Faktor 3 statt 2, frei 1,25 statt 2 % je Tag; docs/BALANCING.md 68)
    this.risk2From = Number.isFinite(saved?.risk2From) ? saved.risk2From : null;
    this.legacySave3 = !!saved && !Number.isFinite(saved?.risk2From);
  }
  snapshot() { return { hallOfFame: this.hallOfFame.slice(0, 30), ...(Number.isFinite(this.riskFrom) ? { riskFrom: this.riskFrom } : {}), ...(Number.isFinite(this.rules2From) ? { rules2From: this.rules2From } : {}), ...(Number.isFinite(this.risk2From) ? { risk2From: this.risk2From } : {}) }; }

  /** Zählt in dieser Saison die Wertungsrendite (sonst noch die Rendite)? */
  riskOn() {
    const n = this.g.season?.n ?? 1;
    if (!Number.isFinite(this.riskFrom)) {
      const traded = this.legacySave && [...this.g.players.values()].some((p) => !p.rival && (p.trades ?? 0) > 0);
      this.riskFrom = traded ? n + 1 : n;
      this.g.metaDirty = true;
    }
    return n >= this.riskFrom;
  }
  /** Gelten Sharpe gegen den Guthabenzins und die neue Clan-Rangliste schon? (laufende Spielstände: ab der nächsten Saison) */
  rules2On() {
    const n = this.g.season?.n ?? 1;
    if (!Number.isFinite(this.rules2From)) {
      const traded = this.legacySave2 && [...this.g.players.values()].some((p) => !p.rival && (p.trades ?? 0) > 0);
      this.rules2From = traded ? n + 1 : n;
      this.g.metaDirty = true;
    }
    return n >= this.rules2From;
  }
  /** Gilt der schärfere Schwankungsabzug schon? (laufende Spielstände: ab der nächsten Saison) */
  risk2On() {
    const n = this.g.season?.n ?? 1;
    if (!Number.isFinite(this.risk2From)) {
      const traded = this.legacySave3 && [...this.g.players.values()].some((p) => !p.rival && (p.trades ?? 0) > 0);
      this.risk2From = traded ? n + 1 : n;
      this.g.metaDirty = true;
    }
    return n >= this.risk2From;
  }
  /** Schwankungsabzug der laufenden Saison: { k, freeDaily } */
  riskNow() { return riskParamsFor(this.g.cfg, this.risk2On()); }
  /** Mindestzahl an Tageswerten für die Sharpe-Rangliste (Echtzeit: 20 Handelstage, ein Drittel des Quartals) */
  sharpeMin() { return this.rules2On() ? Math.max(5, Math.min(20, Math.round((this.g.cfg.quarterDays ?? 63) / 3))) : 5; }
  /** Aufschlüsselung der Wertungsrendite eines Spielers (aus der letzten Ranglisten-Berechnung) */
  scoreOf(pid) { if (!this.rows) this.refresh(); return this.scores.get(pid) ?? null; }
  /**
   * Wertungsrendite eines Spielers jetzt (rein aus Depotwerten). Schwankungsabzug aus der Reihe der Tagesschlüsse (Depotwert, vor latenter Steuer – sonst sähe der
   * Abzug der latenten Steuer am letzten Punkt wie ein Kurssturz aus); die Rendite selbst nach latenter Steuer (net).
   */
  #score(p, eq, net = eq) {
    const r = riskScore(seriesOf(p, eq), { startCash: this.g.cfg.startCash, ...this.riskNow() });
    const r2 = (x) => Math.round(x * 100) / 100;
    const ret = net === eq ? r.returnPct : (net / this.g.cfg.startCash - 1) * 100;
    return { returnPct: r2(ret), scorePct: r2(ret - r.penaltyPct), penaltyPct: r2(r.penaltyPct), volPct: r2(r.volPct), freePct: r2(r.freePct), days: r.days };
  }
  /** Sortierschlüssel der Saisonwertung */
  #key(r) { return this.riskOn() ? r.scorePct : r.returnPct; }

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

  /** Heute ein Handelstag? (Kalendertag der Börse; Turbo: immer) */
  #openToday() {
    const c = this.g.clock;
    if (c.turbo) return true;
    const t = tzParts(c.now(), this.g.cfg.timezone);
    return isTradingDate(t.y, t.m, t.d);
  }

  /**
   * Was geht heute noch (Echtzeit-Kalender)? {trade, book, auction, evening} – im Zeitraffer und an handelsfreien Tagen
   * alles true (dort entscheidet „open“/„weekend“). slot: Abschnitt des Tages für die Neuprüfung der Tagesaufgaben
   * ('a' bis zur Schlussauktion, 'b' Abendhandel, 'c' danach, 'w' handelsfreier Tag).
   */
  dayLeft(now = this.g.clock.now()) {
    const g = this.g, c = g.clock, cfg = g.cfg;
    const all = { trade: true, book: true, auction: true, evening: true, slot: 'a' };
    if (c.turbo) return all;
    const t = tzParts(now, cfg.timezone);
    if (!isTradingDate(t.y, t.m, t.d)) return { ...all, slot: 'w' };
    const at = (hm) => { const [h, m] = String(hm ?? '00:00').split(':').map(Number); return zonedTs(t.y, t.m, t.d, h || 0, m || 0, cfg.timezone); };
    const close = at(cfg.closeTime ?? '17:30'), eveEnd = at(cfg.eveningEnd ?? '22:00');
    const M30 = 30 * 60_000;
    const evening = !!cfg.eveningTrading && now < eveEnd - M30;
    return {
      trade: now < close - M30 || evening, book: now < close - M30, auction: now < close, evening,
      slot: now < close ? 'a' : cfg.eveningTrading && now < eveEnd ? 'b' : 'c',
    };
  }

  /** Umstände für die Machbarkeit (questOk) – je Spieler, nur beim Auswählen und Prüfen berechnet */
  questEnv(p) {
    const g = this.g, now = g.clock.now();
    let tipsOpen = 0, agm = false, bill = false;
    try { tipsOpen = (g.predict?.qs ?? []).filter((x) => x.status === 'open' && now < x.lockAt && !x.answers?.[p.id]).length; } catch { /* egal */ }
    try { agm = (g.agm?.open ?? []).some((m) => now < m.endsAt - 2 * 3_600_000 && (p.positions?.[m.symbol]?.qty ?? 0) > 0 && !m.votes?.[p.id]); } catch { /* egal */ }
    try { const e = g.pol?.cur; bill = !!e && now < e.endsAt - 3_600_000 && !(p.id in (e.votes ?? {})); } catch { /* egal */ }
    return {
      open: this.#openToday(), left: this.dayLeft(now), cfg: g.cfg, tipsOpen, agm, bill,
      held: Object.values(p.positions ?? {}).some((x) => x?.qty > 0), paper: !!g.press?.issues?.length,
    };
  }

  #rotate(p) {
    const { day, week } = this.g.clock.localDay();
    const q = (p.quests ??= { day: null, week: null, daily: [], weekly: [] });
    q.fresh ??= [];
    const gated = !!p.unl && !p.unl.all;
    const locked = gated ? this.#locker(p) : () => false;
    let env = null;
    const ok = (def) => questOk(def, (env ??= this.questEnv(p)));
    // Abschnitt des Tages: nach der Schlussauktion und nach dem Abendhandel werden unbegonnene Aufgaben neu geprüft
    const chk = `${day}|${this.dayLeft().slot}`;
    if (q.day !== day) {
      q.day = day;
      q.chk = chk;   // frisch ausgewählt: schon geprüft
      const pool = questPool(QUESTS.daily, locked, ok);
      const list = pickDaily(pool, 3, `${day}|${p.id}`);
      // Sicherheitsnetz: zu wenig Machbares (sollte nicht vorkommen) – mit immer machbaren Aufgaben auffüllen (Klickaufgaben bleiben begrenzt)
      for (const x of QUESTS.daily) if (list.length < 3 && !x.need && !list.includes(x) && !(x.click && list.some((y) => y.click))) list.push(x);
      q.daily = list.map((x) => ({ id: x.id, progress: 0, done: false }));
      q.fresh = q.fresh.filter((e) => !(e.done && e.claimed));   // abgehakte Neu-frei-Aufgaben räumen
    }
    if (q.week !== week) {
      q.week = week;
      q.weekly = pick(questPool(QUESTS.weekly, locked, ok), 3, `${week}|${p.id}`).map((x) => ({ id: x.id, progress: 0, done: false }));
      p.weekStartEquity = this.g.equity(p);
    }
    // einmal je Abschnitt des Tages (vor/nach Handelsschluss, nach dem Abendhandel; Spielstände von vor der
    // Machbarkeitsprüfung: beim ersten Aufruf): vergebene, noch unbegonnene Aufgaben, die gesperrt oder heute nicht mehr
    // machbar sind, fair ersetzen – Erledigtes und Begonnenes bleibt
    if (q.chk !== chk) {
      q.chk = chk;
      delete q.fair;
      if (questFair(q.daily, QUESTS.daily, locked, `${q.day}|${p.id}`, ok) | questFair(q.weekly, QUESTS.weekly, locked, `${q.week}|${p.id}`, ok)) this.g.markDirty(p);
    }
  }

  /** Funktionen frisch freigeschaltet (unlocks.js): passende Neu-frei-Aufgaben anlegen */
  addFresh(p, feats) {
    if (!p || p.rival) return;
    this.#rotate(p);
    const have = new Set(p.quests.fresh.map((e) => e.id));
    for (const f of feats ?? []) {
      const id = `u_${f}`;
      if (!QUEST_BY_ID[id] || have.has(id)) continue;
      p.quests.fresh.push({ id, progress: 0, done: false, at: Date.now() });
    }
    if (p.quests.fresh.length > 8) p.quests.fresh = p.quests.fresh.slice(-8);
    this.g.markDirty(p);
  }

  /** Befehle mit freischaltbaren Funktionen (unlocks.js → Gateway): zählt für die Neu-frei-Aufgaben */
  used(p, feats) { for (const f of new Set(feats ?? [])) this.event(p, `use_${f}`); }

  addXp(p, n) {
    if (!p || !n) return;
    const before = levelOf(p.xp ?? 0);
    p.xp = (p.xp ?? 0) + n;
    const after = levelOf(p.xp);
    this.g.markDirty(p);
    if (after > before) {
      // erst freischalten (Stand im Profil), dann die Feier mit dem, was neu frei ist
      let fresh = [];
      try { fresh = this.g.unl?.refresh(p, { withLevel: true }) ?? []; } catch { /* egal */ }
      const names = fresh.map((id) => UNL_BY_ID[id]?.short ?? UNL_BY_ID[id]?.title).filter(Boolean);
      const next = (() => { try { return this.g.unl?.gated(p) ? this.g.unl.view(p).features.find((x) => !x.open) : null; } catch { return null; } })();
      // Stufe schon erreicht, aber Trades oder Handelstage fehlen noch: das Fehlende nennen, nicht die erreichte Stufe
      const nextName = next ? UNL_BY_ID[next.id].short ?? UNL_BY_ID[next.id].title : '';
      const nextMiss = next && next.req.level <= after ? unlMissText(next.miss ?? {}) : '';
      const nextTxt = !next ? '' : nextMiss ? `Als Nächstes: ${nextName} – ${nextMiss}.` : next.req.level <= after ? `Als Nächstes: ${nextName}.` : `Als Nächstes: ${nextName} ab Stufe ${next.req.level}.`;
      this.g.sendTo(p.id, { type: 'levelUp', level: after, unlocked: fresh, names, next: next ? { id: next.id, level: next.req.level, miss: nextMiss || null } : null, final: after >= UNL_MAX_LEVEL && before < UNL_MAX_LEVEL });
      this.g.notify(p.id, { kind: 'level', title: `Stufe ${after} erreicht!`,
        text: names.length ? `Neu frei: ${names.join(', ')}.${nextTxt ? ` ${nextTxt}` : ''}` : nextTxt || toNext(p.xp), action: { view: 'fortschritt' } });
    }
    // Stufe 10: Abschluss der Freischaltungen – Abzeichen und Profiltitel (auch für Bestandsspieler mit viel XP)
    if (after >= UNL_MAX_LEVEL && !p.rival && !p.achievements?.includes(UNL_FINAL.achievement)) {
      try { this.g.career?.grantProfi?.(p); } catch { /* egal */ }
      this.g.unlock?.(p, UNL_FINAL.achievement);
    }
  }

  #complete(p, entry) {
    const def = QUEST_BY_ID[entry.id];
    entry.done = true;
    this.addXp(p, def.xp);
    const text = questText(def, this.#locker(p));
    this.g.sendTo(p.id, { type: 'quest', quest: { ...def, alt: undefined, text, ...entry } });
    // Titel mit XP (der Posteingang bündelt gleichartige Meldungen und summiert „+N XP“), Text: Aufgabe und Weg zur nächsten Stufe
    this.g.notify(p.id, { kind: 'quest', title: `Aufgabe geschafft: +${def.xp} XP`, text: `„${text}“ – erledigt. ${toNext(p.xp)}`, action: { tab: 'quests' } });
  }

  /** Ereignis zählt für passende Aufgaben */
  event(p, kind, n = 1) {
    if (!p || this.g.players.get(p.id) !== p) return;
    this.g.onb?.event(p, kind);   // geführter Einstieg (onboarding.js)
    if (kind === 'tip' || kind === 'agm' || kind === 'evening') this.g.after?.clanEvent(p, kind);
    this.#rotate(p);
    for (const list of [p.quests.daily, p.quests.weekly, p.quests.fresh]) {
      for (const e of list) {
        const def = QUEST_BY_ID[e.id];
        if (!def || e.done || def.kind !== kind || def.state) continue;
        e.progress = Math.min(def.n, e.progress + n);
        if (e.progress >= def.n) this.#complete(p, e);
      }
    }
    this.g.markDirty(p);
  }

  /** Wochenrendite des Hauptdepots seit Wochenbeginn (Montag 0 Uhr) */
  weekReturn(p) { return this.g.equity(p) / Math.max(1, p.weekStartEquity ?? this.g.cfg.startCash) - 1; }

  /** zustandsabhängige Aufgaben (gehaltene Sektoren); atClose-Aufgaben nur zum Wochenschluss (weekClose) */
  #stateQuests(p, atClose = false) {
    const sectors = new Set(Object.entries(p.positions).filter(([, x]) => x.qty > 0).map(([s]) => SECTOR_OF[s])).size;
    for (const e of p.quests.weekly) {
      const def = QUEST_BY_ID[e.id];
      if (!def || e.done || !def.state || !!def.atClose !== atClose) continue;
      const v = def.kind === 'hold_sectors' ? sectors : this.weekReturn(p) >= 0.01 ? 1 : 0;
      if (v !== e.progress) { e.progress = Math.min(def.n, v); this.g.markDirty(p); }
      if (e.progress >= def.n) this.#complete(p, e);
    }
  }

  /** Letzter Handelsschluss der Woche? (gleiche Regel wie der Wochenrückblick in afterhours.js) */
  #weekEnds() {
    const g = this.g, c = g.clock;
    if (c.turbo) return g.day % 5 === 4;
    const st = g.phaseInfo ?? c.state();
    return c.localDay(c.now() - 60_000).week !== c.localDay(st.nextPreOpen + 60_000).week;
  }

  quests(p) {
    this.#rotate(p);
    const locked = p.unl && !p.unl.all ? this.#locker(p) : () => false;
    const map = (list) => list.filter((e) => QUEST_BY_ID[e.id]).map((e) => { const def = QUEST_BY_ID[e.id]; const { alt, need, ...rest } = def; return { ...rest, text: questText(def, locked), ...e }; });
    const lvl = levelOf(p.xp ?? 0);
    return {
      daily: map(p.quests.daily), weekly: map(p.quests.weekly), fresh: map(p.quests.fresh ?? []), day: p.quests.day, week: p.quests.week,
      xp: p.xp ?? 0, level: lvl, levelFrom: xpForLevel(lvl), levelTo: xpForLevel(lvl + 1), maxLevel: UNL_MAX_LEVEL,
      tradingDay: this.#openToday(), weekPct: Math.round(this.weekReturn(p) * 10_000) / 100,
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

  /**
   * Bezugswert für „heute“ (Depot, Mein Tag, Rangliste „Tag“): der Depotwert zum Tagesbeginn (newDay). Liegt der letzte
   * Handelsschluss an einem früheren Kalendertag (Wochenende, Feiertag, früher Morgen vor der Vorbörse), zählt der
   * Depotwert zu diesem Schluss – sonst stünde am Sonntag der ganze Freitag samt Vortagen da, bei Spielern ohne
   * Tagesbeginn seit dem Einstieg sogar die ganze Saisonrendite.
   * @returns {{v: number, since: 'open'|'close'}}
   */
  dayBase(p) {
    const h = p.eqHist;
    if (this.sinceClose() && h?.length && h.at(-1) > 0) return { v: h.at(-1), since: 'close' };
    return { v: p.dayStartEquity ?? this.g.cfg.startCash, since: 'open' };
  }
  /** Börse zu und der letzte Handelsschluss liegt an einem früheren Kalendertag? */
  sinceClose() {
    const g = this.g, last = g.market?.lastCloseAt;
    return g.market?.phase === 'closed' && !!last && g.clock.localDay(last).day !== g.clock.localDay().day;
  }

  /** Beginnt die laufende Saison in der laufenden Kalenderwoche? (Wochenwerte zählen dann ab Saisonstart) */
  seasonStartedThisWeek() {
    const g = this.g, at = g.season?.startedAt;
    return !!at && g.clock.localDay(at).week === g.clock.localDay().week;
  }

  newDay() {
    for (const p of this.g.players.values()) {
      p.dayStartEquity = this.g.equity(p);
      this.#rotate(p);
      this.g.markDirty(p);
    }
  }

  dayClose() {
    const weekEnd = this.#weekEnds();
    for (const p of this.g.players.values()) {
      if (p.banned) continue;
      if (weekEnd && !p.rival) { this.#rotate(p); this.#stateQuests(p, true); }   // Wochenrendite: zum letzten Schluss der Woche
      p.eqHist ??= [];
      p.eqHist.push(Math.round(this.g.equity(p) * 100) / 100);
      if (p.eqHist.length > 400) p.eqHist.shift();
      this.#excess(p);
      this.g.markDirty(p);
    }
    this.refresh();
  }

  // ================================================================ Ranglisten
  /**
   * Tägliche Überrendite gegen den Guthabenzins (p.exHist): Depotwert samt abgegrenzter, noch nicht gebuchter Zinsen –
   * gebucht wird nur alle paar Tage, die Sprünge sähen sonst wie Schwankung aus – minus Zins für dieselbe Kalenderzeit.
   */
  #excess(p) {
    const g = this.g, now = g.clock.now();
    const v = g.equity(p) + (p.intAcc ?? 0) - (p.intDebAcc ?? 0);
    const a = p.exPrev;
    if (a?.v > 0 && now > a.t) {
      const rf = g.interest?.on() ? g.interest.rates().credit * g.clock.calendarYears(now - a.t) : 0;
      (p.exHist ??= []).push(Math.round((v / a.v - 1 - rf) * 1e8) / 1e8);
      if (p.exHist.length > 400) p.exHist.shift();
    }
    p.exPrev = { v: Math.round(v * 100) / 100, t: now };
  }
  /** Sharpe: mittlere Überrendite je Tag ÷ Schwankung (mindestens SHARPE_VOL_MIN p. a.), auf das Jahr gerechnet */
  #sharpe(p) {
    if (this.rules2On()) return sharpeOf(p.exHist ?? [], { min: this.sharpeMin(), perYear: this.g.cfg.daysPerYear });
    // laufende Saison bei der Umstellung: noch die frühere Rechnung (Rendite ÷ Schwankung, ab fünf Schlüssen)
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
    this.scores = new Map();
    const cpi = g.macro?.cpi > 0 ? g.macro.cpi : 1;   // Preisindex (kaufkraft.js): reale Rendite seit Start des Depots
    const rows = active.map((p) => {
      // Saisonwertung nach latenter Steuer (game.rankEquity, tax.latent); Tag und Woche wie das Depot vor latenter Steuer
      const gross = g.equity(p);
      const latent = g.tax?.latent(p) ?? 0;
      const eq = gross - latent;
      const sc = this.#score(p, gross, eq);
      this.scores.set(p.id, sc);
      return {
        id: p.id, name: p.name, equity: eq, returnPct: (eq / cfg.startCash - 1) * 100, realPct: realReturnPct((eq / cfg.startCash - 1) * 100, p.cpiStart, cpi), scorePct: sc.scorePct, penaltyPct: sc.penaltyPct, trades: p.trades ?? 0,
        ...(latent ? { grossEquity: gross, latentTax: Math.round(latent * 100) / 100 } : {}),
        dayPct: (gross / Math.max(1, this.dayBase(p).v) - 1) * 100,
        weekPct: (gross / Math.max(1, p.weekStartEquity ?? cfg.startCash) - 1) * 100,
        sharpe: this.#sharpe(p), level: levelOf(p.xp ?? 0), tier: TIERS[p.league?.tier ?? 0], league: p.league,
        ranked: (p.trades ?? 0) >= cfg.minTradesRanked, achievements: p.achievements.length,
        ...(p.rival ? { bot: true, outside: !cfg.rivalsInLeagues } : {}),
        ...(this.#agent(p) ? { agent: true } : {}),
      };
    });
    // Saisonwertung: Wertungsrendite (Rendite minus Schwankungsabzug, riskscore.js), bei Gleichstand die Rendite
    const on = this.riskOn();
    const ranked = rows.filter((r) => r.ranked).sort((a, b) => (on ? b.scorePct - a.scorePct : 0) || b.equity - a.equity);
    // „außer Konkurrenz“: Rivalen stehen in der Liste, nehmen aber keinen Rang weg
    const competing = ranked.filter((r) => !r.outside);
    this.ranks = new Map(competing.map((r, i) => [r.id, { rank: i + 1, of: competing.length }]));
    let n = 0;
    for (const r of ranked) r.rank = r.outside ? null : ++n;
    const strip = ({ id, league, ranked: _r, grossEquity: _g, latentTax: _l, ...r }) => r;   // latente Steuer anderer bleibt privat
    const top = (list, key) => [...list].sort((a, b) => b[key] - a[key]).slice(0, 50).map(strip);
    this.rows = rows;
    this.board = {
      season: { ...g.season },
      // Bezug der Ranglisten „Tag“ und „Woche“ (Client: Hinweis unter den Reitern)
      basis: { day: this.sinceClose() ? 'close' : 'open', lastCloseAt: g.market?.lastCloseAt || null, week: this.seasonStartedThisWeek() ? 'season' : 'week' },
      minTrades: cfg.minTradesRanked, sharpeMin: this.sharpeMin(),
      clanRule: { on: this.rules2On(), from: this.rules2From, min: CLAN_MIN_RANKED },
      risk: { on, from: this.riskFrom, k: this.riskNow().k, free: this.riskNow().freeDaily * 100, ...(this.risk2On() ? {} : { next: { from: this.risk2From, k: riskParams(cfg).k, free: riskParams(cfg).freeDaily * 100 } }) },
      equity: ranked.slice(0, 50).map(strip),
      unranked: rows.filter((r) => !r.ranked).length,
      day: top(ranked, 'dayPct'),
      week: top(ranked, 'weekPct'),
      sharpe: top(ranked.filter((r) => r.sharpe !== null), 'sharpe'),
      // eigene Ansicht „Real“: nach realer Rendite (nach latenter Steuer, abzüglich Preisanstieg seit Start des Depots);
      // Saisonplatz, Liga und Karriere bleiben bei der nominalen Wertung
      real: top(ranked, 'realPct'),
      prices: { seasonPct: Math.round(priceChangePct(g.season?.cpiStart > 0 ? g.season.cpiStart : cpi, cpi) * 1e4) / 1e4, cpi: Math.round(cpi * 1e6) / 1e6 },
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

  /** Auf- und Abstiegszone nach der Zahl der gewerteten Spieler in der Gruppe */
  #leagueZone(n) { return n >= 10 ? 5 : n >= 6 ? 2 : 0; }

  /**
   * eigene Liga: Gruppe mit Tabelle, Auf-/Abstiegszonen. Platz und Zonen gibt es nur für gewertete Spieler (ab
   * minTradesRanked Trades); die übrigen stehen darunter ohne Platz (pos null, idle) und behalten ihre Stufe.
   */
  league(p) {
    if (!this.rows) this.refresh();
    const lg = p.league ?? { tier: 0, group: 1 };
    const members = this.rows.filter((r) => r.league?.tier === lg.tier && r.league?.group === lg.group && !r.outside).sort((a, b) => this.#key(b) - this.#key(a) || b.returnPct - a.returnPct);
    const rated = members.filter((r) => r.ranked), idle = members.filter((r) => !r.ranked);
    const zone = this.#leagueZone(rated.length);
    return {
      tier: TIERS[lg.tier], tierIndex: lg.tier, group: lg.group, tiers: TIERS, size: this.g.cfg.leagueSize,
      promote: lg.tier < TIERS.length - 1 ? zone : 0, relegate: lg.tier > 0 ? zone : 0, risk: this.riskOn(), rated: rated.length, minTrades: this.g.cfg.minTradesRanked,
      table: [...rated, ...idle].map((r, i) => ({ pos: r.ranked ? i + 1 : null, ...(r.ranked ? {} : { idle: true }), name: r.name, bot: !!r.bot, agent: !!r.agent, returnPct: r.returnPct, scorePct: r.scorePct, trades: r.trades, me: r.id === p.id, level: r.level })),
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
      const gross = g.equity(p);
      const latent = g.tax?.latent(p) ?? 0;
      const eq = gross - latent;   // Saisonwertung nach latenter Steuer (wie refresh)
      const r = this.ranks.get(p.id);
      let stats = null;
      try { stats = g.tradeJournal?.stats(p) ?? g.store.journalStats(p.id, g.season.n); } catch { /* egal */ }
      const sc = this.scores.get(p.id) ?? this.#score(p, gross, eq);
      recaps.set(p.id, {
        season: g.season.n, returnPct: (eq / cfg.startCash - 1) * 100, scorePct: sc.scorePct, penaltyPct: sc.penaltyPct, riskOn: this.riskOn(), equity: eq, rank: r?.rank ?? null, of: n,
        grossEquity: gross, latentTax: Math.round(latent * 100) / 100,
        percentile: r ? Math.round((1 - (r.rank - 1) / Math.max(1, n)) * 100) : null,
        trades: p.trades ?? 0, bestTrade: stats?.best ?? 0, worstTrade: stats?.worst ?? 0, winRate: stats?.winRate ?? 0,
        sharpe: this.#sharpe(p), tier: TIERS[p.league?.tier ?? 0], xp: p.xp ?? 0, level: levelOf(p.xp ?? 0),
      });
    }
    this.hallOfFame.unshift({
      season: g.season.n, endedAt: Date.now(),
      top: ranked.slice(0, 10).map((x, i) => ({ rank: i + 1, name: x.name, returnPct: x.returnPct, scorePct: x.scorePct, equity: x.equity })),
    });
    if (this.hallOfFame.length > 50) this.hallOfFame.pop();
    try { g.pai?.laudSeason(this.hallOfFame[0], ranked.length); } catch (e) { console.warn('[laudatio]', e.message); }   // Laudatio (playerai.js)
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
      const key = (p) => { const rc = recaps.get(p.id); return (this.riskOn() ? rc?.scorePct : rc?.returnPct) ?? 0; };
      list.sort((a, b) => key(b) - key(a) || (recaps.get(b.id)?.returnPct ?? 0) - (recaps.get(a.id)?.returnPct ?? 0));
      // nur gewertete Spieler (Mindestzahl an Trades wie in der Rangliste) steigen auf oder ab; die übrigen behalten ihre Stufe
      const isRated = (p) => (p.trades ?? 0) >= this.g.cfg.minTradesRanked;
      const rated = list.filter(isRated), n = rated.length;
      const zone = this.#leagueZone(n);
      [...rated, ...list.filter((p) => !isRated(p))].forEach((p, i) => {
        const t = p.league?.tier ?? 0;
        const inTable = i < n;
        let nt = t;
        if (inTable && i < zone && t < TIERS.length - 1) nt = t + 1;
        else if (inTable && i >= n - zone && t > 0) nt = t - 1;
        newTier.set(p.id, nt);
        const rc = recaps.get(p.id);
        if (rc) rc.leagueChange = nt > t ? 'Aufstieg' : nt < t ? 'Abstieg' : 'Klassenerhalt';
        if (rc) Object.assign(rc, { newTier: TIERS[nt], tierIndex: t, leaguePos: inTable ? i + 1 : null, leagueN: n });   // Platz in der Gruppe (career.js)
      });
    }
    // neu gruppieren: zufällig innerhalb der Stufe
    const byTier = new Map();
    for (const [pid, t] of newTier) { if (!byTier.has(t)) byTier.set(t, []); byTier.get(t).push(pid); }
    for (const [t, ids] of byTier) {
      shuffled(ids).forEach((pid, i) => {
        const p = this.g.players.get(pid);
        p.league = { tier: t, group: Math.floor(i / this.g.cfg.leagueSize) + 1 };
        this.g.markDirty(p);
      });
    }
  }
}

export { SECTORS };
