// Nutzungsstatistik (Team Daten): zusammengefasst und anonym. Gezählt wird nur je Tag und Schlüssel – nie, wer etwas
// getan hat. Spieler-Kennungen leben ausschließlich im Speicher (Doppelzählung vermeiden: aktiv, Gerät, Sitzung) und
// werden beim Tageswechsel verworfen. In die Datenbank (Tabelle usage_daily) gehen nur Tageszähler: einmal je Tag,
// beim Herunterfahren und zur Sicherheit alle paar Stunden als Zuwachs (n = n + Δ).
//
// Schlüssel:
//   act            aktive Spieler (eindeutig je Tag)
//   v:<ansicht>    geöffnete Ansicht (Client meldet gebündelt)      t:<ansicht>.<reiter>  geöffneter Reiter
//   f:<aktion>     genutzte Funktion (Server zählt erfolgreiche Aktionen)
//   o:<ordertyp>   Ordertyp                                          pk:<art>   Produktart (Aktie, Anleihe, …, Hebel)
//   d:m / d:d      Gerätetyp grob (Handy / Desktop), je Spieler und Tag einmal
//   s:<klasse>     Sitzungsdauer in Klassen (lt1, 1-5, 5-15, 15-60, gt60 Minuten)
//   e:<schritt>    Einstiegs-Trichter – gebucht auf den Tag der REGISTRIERUNG (Kohorte):
//                  reg → order (erste Order) → d2 (aktiv 24–48 h nach Registrierung) → w1 (aktiv 6–14 Tage danach) → onb (Einstieg abgeschlossen)
// Damit jeder Trichterschritt je Spieler nur einmal zählt, trägt das Spielerkonto ein kleines Bitfeld (p.datF) – keine
// Zeitpunkte, kein Verlauf; es verschwindet mit dem Konto.
import { tzParts } from './calendar.js';

const DAY = 86_400_000;
export const F_REG = 1, F_ORDER = 2, F_D2 = 4, F_W1 = 8, F_ONB = 16, F_OLD = 32;
export const FUNNEL = [['reg', 'Registriert'], ['order', 'Erste Order'], ['d2', 'Tag 2 aktiv'], ['w1', 'Woche 1 aktiv'], ['onb', 'Einstieg abgeschlossen']];
export const SESSION_CLASSES = [['lt1', 'unter 1 Min.', 1], ['1-5', '1–5 Min.', 5], ['5-15', '5–15 Min.', 15], ['15-60', '15–60 Min.', 60], ['gt60', 'über 1 Std.', Infinity]];
const SESSION_GAP = 5 * 60_000;     // so lange ohne Verbindung, dann gilt die Sitzung als beendet
const KEY_RE = /^[a-z0-9_-]{1,24}(\.[a-z0-9_-]{1,24})?$/i;
const MAX_KEYS_PER_DAY = 600;       // Schutz gegen Müll: mehr unterschiedliche Schlüssel je Tag werden verworfen
const REPORT_MIN_MS = 20_000;       // Client-Meldungen je Spieler höchstens so oft

/** Aktionen, die nur Ablauf/Technik sind – nicht als „Funktion“ zählen */
const SKIP = new Set(['clientEnv', 'humanCheck', 'portfolio', 'me', 'dayDates', 'read', 'todo', 'subscribe', 'usage', 'surveyView',
  // lädt die App von selbst (Chart, Sparklines, Kacheln, Steckbriefe, Freischaltungen, Rückkehr): keine bewusst genutzte Funktion
  'candles', 'sparks', 'mstats', 'todayWidget', 'factCards', 'unlView', 'lookView', 'away', 'awayAck', 'popAskLast', 'ipShare']);
/** auch in der Auswertung ausblenden (ältere Tageszähler aus der Zeit, bevor sie übersprungen wurden) */
export const isSkipped = (name) => SKIP.has(name);

/** Funktionsgruppen für die Auswertung im Admin (Aktionsname → Gruppe) */
export const FEATURE_GROUPS = [
  ['Meine Firma', ['firmView', 'firmCatalog', 'firmInfo', 'firmFound', 'firmInvite', 'firmJoin', 'firmDecline', 'firmDecide', 'firmIpo', 'firmDeal', 'firmDesc', 'firmDissolve',
    'firmRanking', 'firmLeague', 'firmAdhoc', 'firmAgm', 'firmOffer', 'firmWithdraw', 'firmLobby', 'firmProject', 'firmCrisis', 'firmStaff', 'firmSite', 'firmHedge', 'firmBrand',
    'firmIday', 'firmQuestion', 'firmAnswer', 'firmSubsidy', 'firmBid', 'firmBond', 'firmPartner', 'firmPreDiv', 'firmTopUp', 'firmBonds', 'firmTenders', 'firmProduct', 'firmScDecide', 'firmScAuto', 'firmScSupplier', 'firmScLogistics', 'firmScSales', 'firmRole', 'firmScB2b', 'scIndexView', 'firmKey',
    'firmBuy', 'firmPress', 'firmPressDraft', 'firmPressReport', 'firmPatent', 'firmClient', 'firmActivist', 'firmActStatement', 'firmCallAnswer', 'firmEsg', 'firmAbroad', 'firmSubs',
    'firmLabor', 'firmGrowth', 'firmLegacy', 'firmNet', 'firmCouncilPropose', 'firmMentor', 'firmBank', 'firmLiq', 'firmRes', 'firmAnlass', 'firmPersonal', 'firmGo']],
  ['Handel', ['order', 'cancel', 'cancelAll', 'tender', 'squeezeOut', 'ipoSubscribe', 'watch', 'alertAdd', 'alertEdit', 'alertDel', 'plan']],
  ['Hebelprodukte', ['derivs', 'derivQuote', 'derivOrder']],
  ['Information', ['company', 'chart', 'candles', 'calendar', 'briefing', 'indexDetail', 'curve', 'chronicle', 'formerList', 'population', 'regulator', 'ipoList',
    'marketWhy', 'mktDoc', 'mktDocs', 'npcPress', 'npcPressList', 'npcCall', 'npcCallAsk', 'npcDesk', 'myTrades', 'drawings', 'drawingsSave', 'geo', 'portrait', 'termExample']],
  ['Zeitung', ['paper']],
  ['Politik', ['parliament', 'vote', 'propose', 'cosign', 'withdrawBill', 'government', 'partyFound', 'partyJoin', 'partyLeave', 'electionVote', 'noConfidenceVote', 'lobby', 'agmList', 'agmVote', 'agmProxy', 'agmCounter', 'agmPact',
    'campaignLaunch', 'campaignPledge', 'popAsk', 'partyProgram', 'citizenAnswer']],
  ['Battles & Turniere', ['battles', 'challenge', 'respond', 'rematch', 'queue', 'queueLeave', 'wkEntry', 'liveBattles', 'tournaments', 'tourJoin', 'tourLeave', 'evtView']],
  ['Clans & Fonds', ['clans', 'clan', 'clanCreate', 'clanJoin', 'clanDecline', 'clanLeave', 'clanKick', 'clanInvite', 'clanSettings', 'clanEmblem', 'clanMarks', 'fundOpen', 'fundInvest', 'fundRedeem', 'fundMandate', 'fundAccess', 'fundVoteStart', 'fundVote']],
  ['Coach & KI', ['coach', 'coachAsk', 'coachHelp', 'coachResult', 'tradeJournal', 'rivalInterviews', 'seasonReview']],
  ['Gemeinschaft', ['inbox', 'inboxAct', 'dmList', 'dmThread', 'dmSend', 'dmAct', 'dmBlock', 'dmUnblock', 'dmPolicy', 'dmReport', 'profile', 'friends', 'follow', 'unfollow', 'comments', 'comment', 'analyses', 'analysisPost', 'analysisLike', 'predictList', 'predictTip', 'letterSend', 'letterMine', 'setLook']],
  ['Fortschritt', ['quests', 'league', 'leaderboard', 'todoHide', 'todoUnhide', 'todoClaim', 'todoDecide', 'todoPlan', 'onbSkip', 'journal', 'thesisFile', 'myCerts', 'career', 'careerBoard', 'careerStyle',
    'goals', 'goalsPick', 'unlOptOut']],
  ['Konto', ['claimAdmin', 'ipShareRequest', 'ipShareWithdraw', 'surveyAnswer']],
];
const GROUP_OF = new Map(FEATURE_GROUPS.flatMap(([g, list]) => list.map((a) => [a, g])));
export const groupOf = (name) => GROUP_OF.get(name) ?? 'Sonstiges';

/** Ansichten des Clients (Hauptnavigation) – für „wenig genutzt“ auch mit 0 */
export const VIEW_NAMES = { gruender: 'Meine Firma', heute: 'Mein Tag', markt: 'Handel', handeln: 'Handeln (Handy)', depot: 'Depot', termine: 'Termine & Briefing', parlament: 'Politik', battles: 'Battles', clans: 'Clans & Fonds', fortschritt: 'Aufgaben & Ligen', community: 'Community', post: 'Posteingang', news: 'Nachrichten', hilfe: 'Hilfe', mehr: 'Mehr (Handy)' };

/** Leisten, die bis 0.223 alle Reiter unter einer Kennung zählten (data-act statt data-tab) */
const OLD_BAR = { firmtab: 'Meine Firma', newstab: 'Nachrichten', progtab: 'Aufgaben', polsub: 'Politik', lbtab: 'Ranglisten', embtab: 'Wappen' };
/** Reiter in Klartext: „Ansicht › Reiter“; Kennung des Reiters lesbar gemacht (Bindestriche, Präfixe nt-/pt-/lb-) */
export function tabLabel(name) {
  const [v, id = ''] = String(name).split('.');
  const view = VIEW_NAMES[v] ?? v;
  if (OLD_BAR[id]) return `${view} › alle Reiter (${OLD_BAR[id]}, bis 0.223 zusammen gezählt)`;
  const parts = id.replace(/^(nt|pt|lb)-/, '').split(/[-_]+/).filter(Boolean).map((x) => (x.charAt(0).toUpperCase() + x.slice(1)).replace(/^Ue/, 'Ü').replace(/^Oe/, 'Ö').replace(/^Ae/, 'Ä'));
  return `${view} › ${parts.length ? parts.join(' › ') : '?'}`;
}

export function sessionClass(ms) {
  const min = ms / 60_000;
  return SESSION_CLASSES.find(([, , lim]) => min < lim)[0];
}

export class UsageStats {
  /**
   * @param {{db?: any, cfg: () => any, now?: () => number, markDirty?: (p: any) => void}} o
   */
  constructor({ db = null, cfg, now = Date.now, markDirty = () => {} }) {
    // db: Datenbank oder Funktion, die sie liefert (nach dem Wiederherstellen einer Sicherung ist es eine neue)
    this.dbf = typeof db === 'function' ? db : () => db;
    this.cfg = cfg;
    this.now = now;
    this.markDirty = markDirty;
    this.#reset(this.dayKey());
    /** offene Sitzungen: pid → {start, last} (nur im Speicher) */
    this.sess = new Map();
    /** letzte Client-Meldung je Spieler (nur im Speicher, Drosselung) */
    this.lastReport = new Map();
    void this.q;   // Tabelle gleich anlegen
  }

  get on() { return this.cfg().datStats !== false; }

  /** vorbereitete Abfragen zur aktuellen Datenbank (Tabelle bei Bedarf anlegen) */
  get q() {
    const db = this.dbf();
    if (!db) return null;
    if (db !== this._db) {
      db.exec('CREATE TABLE IF NOT EXISTS usage_daily (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, key))');
      this._db = db;
      this._q = {
        add: db.prepare('INSERT INTO usage_daily (day, key, n) VALUES (?, ?, ?) ON CONFLICT(day, key) DO UPDATE SET n = n + excluded.n'),
        purge: db.prepare('DELETE FROM usage_daily WHERE day < ?'),
        range: db.prepare('SELECT day, key, n FROM usage_daily WHERE day >= ? ORDER BY day'),
      };
    }
    return this._q;
  }

  /** Kalendertag in der Zeitzone der Börse (YYYY-MM-DD) */
  dayKey(ts = this.now()) {
    const p = tzParts(ts, this.cfg().timezone ?? 'Europe/Berlin');
    return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  }

  #reset(date) {
    /** Zuwächse seit dem letzten Schreiben: Map<"day|key", n> (Trichter kann auf frühere Tage buchen) */
    this.delta = new Map();
    this.date = date;
    this.active = new Set();
    this.devices = new Set();
    this.keysToday = 0;
  }

  #add(key, n = 1, day = this.date) {
    if (!(n > 0)) return;
    const k = `${day}|${key}`;
    if (!this.delta.has(k)) { if (this.keysToday >= MAX_KEYS_PER_DAY) return; this.keysToday++; }
    this.delta.set(k, (this.delta.get(k) ?? 0) + n);
  }

  /** Tageswechsel prüfen (vor jedem Zählen) */
  #roll() {
    const d = this.dayKey();
    if (d === this.date) return;
    this.flush();
    this.#reset(d);
  }

  /** Spieler war aktiv (Aktion oder Meldung): aktiv-Zähler und Trichter */
  seen(p) {
    if (!this.on || !p || p.rival || String(p.id).startsWith('bot:')) return;
    this.#roll();
    if (!this.active.has(p.id)) { this.active.add(p.id); this.#add('act'); }
    this.#funnel(p);
  }

  #funnel(p, orderNow = false) {
    const now = this.now();
    let f = p.datF ?? null;
    const age = now - (p.joined ?? now);
    if (f === null) {
      // Bestandskonten (vor Einführung der Statistik oder älter als ein Tag): nicht in den Trichter aufnehmen
      f = age < DAY ? F_REG : F_OLD;
      if (f === F_REG) this.#add('e:reg', 1, this.dayKey(p.joined ?? now));
    }
    if (f & F_REG) {
      const cohort = this.dayKey(p.joined ?? now);
      const step = (bit, key, cond) => { if (cond && !(f & bit)) { f |= bit; this.#add(key, 1, cohort); } };
      step(F_ORDER, 'e:order', orderNow || (p.trades ?? 0) > 0);
      step(F_D2, 'e:d2', age >= DAY && age < 2 * DAY);
      step(F_W1, 'e:w1', age >= 6 * DAY && age < 14 * DAY);
      step(F_ONB, 'e:onb', !!p.onb?.doneAt);
    }
    if (f !== p.datF) { p.datF = f; this.markDirty(p); }
  }

  /** Erfolgreiche Aktion (WebSocket, REST, MCP) – Gruppenzähler und Details für Orders */
  action(p, name, m = {}, game = null) {
    if (!this.on || !p || p.rival) return;
    this.seen(p);
    if (SKIP.has(name)) return;
    this.#add(`f:${name}`);
    if (name === 'order') {
      const type = String(m.orderType ?? m.type ?? 'limit').toLowerCase();
      if (/^[a-z]{2,16}$/.test(type)) this.#add(`o:${type}`);
      const kind = game?.stocks?.get(String(m.symbol ?? ''))?.kind ?? null;
      if (kind && /^[a-z]{2,16}$/.test(kind)) this.#add(`pk:${kind}`);
      this.#funnel(p, true);
    } else if (name === 'derivOrder') { this.#add('pk:hebel'); this.#funnel(p, true); }
  }

  /**
   * Gebündelte Meldung des Clients: {views: {ansicht: n}, tabs: {"ansicht.reiter": n}, dev: 'm'|'d'}.
   * Unbekannte Schlüssel und übergroße Zahlen werden verworfen. Gibt {ok, off} zurück.
   */
  report(p, body = {}) {
    if (!this.on) return { ok: false, off: true };
    if (!p || p.rival) return { ok: false };
    const now = this.now();
    if (now - (this.lastReport.get(p.id) ?? 0) < REPORT_MIN_MS) return { ok: false, later: true };
    this.lastReport.set(p.id, now);
    this.seen(p);
    const take = (obj, prefix, max) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
      for (const [k, v] of Object.entries(obj).slice(0, 40)) {
        const n = Math.min(max, Math.trunc(Number(v)));
        if (!KEY_RE.test(k) || !(n > 0)) continue;
        if (prefix === 'v' && !Object.hasOwn(VIEW_NAMES, k)) continue;
        this.#add(`${prefix}:${k.toLowerCase()}`, n);
      }
    };
    take(body.views, 'v', 30);
    take(body.tabs, 't', 30);
    const dev = body.dev === 'm' || body.dev === 'd' ? body.dev : null;
    if (dev && !this.devices.has(p.id)) { this.devices.add(p.id); this.#add(`d:${dev}`); }
    return { ok: true };
  }

  /** Sitzungen aus den offenen Verbindungen ableiten (jede Minute): beendete Sitzungen in Klassen zählen */
  sweep(onlineIds = []) {
    if (!this.on) { this.sess.clear(); return; }
    this.#roll();
    const now = this.now();
    const online = new Set(onlineIds.filter(Boolean));
    for (const id of online) {
      const s = this.sess.get(id);
      if (s) s.last = now; else this.sess.set(id, { start: now, last: now });
    }
    for (const [id, s] of this.sess) {
      if (online.has(id) || now - s.last < SESSION_GAP) continue;
      this.sess.delete(id);
      this.#add(`s:${sessionClass(s.last - s.start)}`);
    }
    for (const id of this.lastReport.keys()) if (now - this.lastReport.get(id) > DAY) this.lastReport.delete(id);
  }

  /** Zuwächse in die Datenbank schreiben und alte Tage entfernen */
  flush() {
    const q = this.q;
    if (!q || !this.delta.size) { this.purge(); return 0; }
    const rows = [...this.delta];
    this.delta = new Map();
    this._db.exec('BEGIN');
    try {
      for (const [k, n] of rows) { const i = k.indexOf('|'); q.add.run(k.slice(0, i), k.slice(i + 1), n); }
      this._db.exec('COMMIT');
    } catch (e) {
      this._db.exec('ROLLBACK');
      for (const [k, n] of rows) this.delta.set(k, (this.delta.get(k) ?? 0) + n);
      throw e;
    }
    this.purge();
    return rows.length;
  }

  /** Aufbewahrung: Tage älter als datStatsKeepDays löschen */
  purge() {
    const q = this.q;
    if (!q) return;
    const keep = Math.max(1, Number(this.cfg().datStatsKeepDays) || 180);
    q.purge.run(this.dayKey(this.now() - keep * DAY));
  }

  /** Alle Zähler der letzten `days` Tage: {day: {key: n}} – inklusive noch nicht geschriebener Zuwächse */
  rows(days = 30) {
    const from = this.dayKey(this.now() - (days - 1) * DAY);
    const out = {};
    const put = (day, key, n) => { if (day < from) return; (out[day] ??= {})[key] = (out[day][key] ?? 0) + n; };
    const q = this.q;
    if (q) for (const r of q.range.all(from)) put(r.day, r.key, r.n);
    for (const [k, n] of this.delta) { const i = k.indexOf('|'); put(k.slice(0, i), k.slice(i + 1), n); }
    return out;
  }

  /**
   * Auswertung für den Admin: Tagesreihen (aktiv, Sitzungen, Geräte), Funktionen/Ansichten/Reiter mit Summe über 7 und
   * 30 Tage, „wenig genutzt“ und der Trichter je Registrierungs-Kohorte (letzte 30 Tage).
   * @param {{actions?: string[]}} [o] bekannte Aktionsnamen (für „wenig genutzt“ auch mit 0)
   */
  view({ actions = [] } = {}) {
    const days = [];
    for (let i = 29; i >= 0; i--) days.push(this.dayKey(this.now() - i * DAY));
    const data = this.rows(30);
    const last7 = new Set(days.slice(-7));
    const sum = (prefix) => {
      const m = new Map();
      for (const d of days) for (const [k, n] of Object.entries(data[d] ?? {})) {
        if (!k.startsWith(prefix)) continue;
        const name = k.slice(prefix.length);
        const e = m.get(name) ?? { name, d7: 0, d30: 0 };
        e.d30 += n; if (last7.has(d)) e.d7 += n;
        m.set(name, e);
      }
      return m;
    };
    const series = (key) => days.map((d) => data[d]?.[key] ?? 0);
    const features = sum('f:');
    for (const k of [...features.keys()]) if (SKIP.has(k)) features.delete(k);
    for (const a of actions) if (!SKIP.has(a) && !features.has(a)) features.set(a, { name: a, d7: 0, d30: 0 });
    const views = sum('v:');
    for (const v of Object.keys(VIEW_NAMES)) if (!views.has(v)) views.set(v, { name: v, d7: 0, d30: 0 });
    const list = (m, label) => [...m.values()].map((e) => ({ ...e, label: label(e.name) })).sort((a, b) => b.d30 - a.d30 || a.name.localeCompare(b.name));
    const feat = list(features, (n) => n).map((e) => ({ ...e, group: groupOf(e.name) }));
    const groups = {};
    for (const e of feat) { const g = (groups[e.group] ??= { group: e.group, d7: 0, d30: 0 }); g.d7 += e.d7; g.d30 += e.d30; }
    const viewList = list(views, (n) => VIEW_NAMES[n] ?? n);
    const funnel = FUNNEL.map(([k, label]) => ({ key: k, label, n: days.reduce((a, d) => a + (data[d]?.[`e:${k}`] ?? 0), 0) }));
    const cohorts = days.filter((d) => data[d]?.['e:reg']).map((d) => ({ day: d, ...Object.fromEntries(FUNNEL.map(([k]) => [k, data[d]?.[`e:${k}`] ?? 0])) })).reverse();
    const sessions = SESSION_CLASSES.map(([k, label]) => ({ key: k, label, d7: days.filter((d) => last7.has(d)).reduce((a, d) => a + (data[d]?.[`s:${k}`] ?? 0), 0), d30: days.reduce((a, d) => a + (data[d]?.[`s:${k}`] ?? 0), 0) }));
    const dev = { m: series('d:m').reduce((a, b) => a + b, 0), d: series('d:d').reduce((a, b) => a + b, 0) };
    const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
    const act = series('act');
    return {
      enabled: this.on, keepDays: Number(this.cfg().datStatsKeepDays) || 180, days,
      active: act, activeAvg7: avg(act.slice(-7)), activeAvg30: avg(act),
      devices: { m: series('d:m'), d: series('d:d'), sum: dev },
      sessions,
      features: feat, groups: Object.values(groups).sort((a, b) => b.d30 - a.d30),
      views: viewList,
      tabs: list(sum('t:'), tabLabel).slice(0, 60),
      orderTypes: list(sum('o:'), (n) => n), products: list(sum('pk:'), (n) => n),
      // wenig genutzt: Funktionen und Ansichten mit den wenigsten Aufrufen in 30 Tagen (inklusive 0)
      low: [...feat.map((e) => ({ kind: 'Funktion', name: e.name, label: e.name, group: e.group, d30: e.d30 })), ...viewList.map((e) => ({ kind: 'Ansicht', name: e.name, label: e.label, group: 'Ansicht', d30: e.d30 }))]
        .sort((a, b) => a.d30 - b.d30 || a.label.localeCompare(b.label)).slice(0, 15),
      funnel, cohorts,
    };
  }
}
