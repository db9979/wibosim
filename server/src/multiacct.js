// Mehrfachkonten erkennen (Team Wache): Hinweise für die Spielleitung, wenn zwei Konten auffällig zusammenhängen.
// Es wird nie automatisch gesperrt – der Admin sieht je Kontenpaar einen Punktwert mit Begründung und markiert das
// Paar als „gesehen“ oder „okay“ (z. B. Geschwister im selben Haushalt).
//
// Signale je Paar (Vorbild: Bot-Erkennung und Börsenaufsicht):
//  – gleiche Geräte-Kennung (zufällige Kennung im Browser, nur als Hash gespeichert)
//  – gleicher Anschluss (IP, nur als Hash gespeichert)
//  – Werte-Verschiebung im Orderbuch: gegenseitige Geschäfte abseits des Mittelkurses, Nettobetrag in eine Richtung
//  – Clan-Fonds: Einzahlungen in den Fonds des anderen, Verluste beim Auszahlen
//  – Battle-Absprachen: häufig gegeneinander, fast immer derselbe Sieger, Aufgaben
//  – zeitlich gekoppelte Anmeldungen (beide melden sich mehrfach innerhalb weniger Minuten an)
//
// Datenschutz: gespeichert werden nur Hashes (mit geheimem Salz je Installation) und Zeitpunkte, höchstens
// guardKeepDays Tage und je Konto höchstens 60 Einträge. Keine IP-Adressen, keine User-Agents. Rivalen sind ausgenommen.
//
// Anschluss-Freigabe (Familien, WGs, Schulen hinter einer IP):
//  – Meldung: taucht ein neues Kontenpaar mit gleichem Anschluss auf, bekommt die Spielleitung einmal je Paar eine
//    Nachricht (gebündelt höchstens alle 10 Minuten, abschaltbar mit guardMultiNotify).
//  – Antrag: Spieler sehen nur „Ein anderes Konto spielt von deinem Anschluss“ (nie Namen, keine Anzahl) und können eine
//    Freigabe beantragen (Grund + kurzer Text). Der Antrag hängt am Anschluss-Hash; erst wenn beide Konten eines Paars
//    beantragt haben, liegt das Paar der Spielleitung vor.
//  – Freigabe: je Paar oder für einen ganzen Anschluss (Gruppe ab guardGroupMin Konten), befristet oder unbefristet.
//    Sie gilt NUR für das Signal „gleicher Anschluss“: game.sharedIp() fragt ipCleared() und liefert dann false.
//    Werte-Verschiebung, Fonds, Battles, Geräte und gekoppelte Anmeldungen zählen weiter: steigt der Punktwert ohne den
//    Anschluss um 20 oder kommt trade/fund/battle neu dazu, fällt die Freigabe weg (check()).
import crypto from 'node:crypto';
import { moderate } from './survey.js';
import { cleanText } from './util.js';

const META_KEY = 'guardMulti';
const DAY = 86_400_000, MIN = 60_000;
const MAX_EVENTS = 60, MAX_TRADES = 100, DEDUP_MS = 30 * MIN;
const DEV_RE = /^[A-Za-z0-9_-]{8,64}$/;

export const MULTI_SIGNALS = {
  device: { pts: 50, label: 'Gleiche Geräte-Kennung' },
  ip:     { pts: 40, label: 'Gleicher Anschluss (IP-Adresse)' },
  trade:  { pts: 45, label: 'Werte-Verschiebung über gegenseitige Orders' },
  pairing: { pts: 10, label: 'Auffällig häufiger Handel miteinander' },
  fund:   { pts: 30, label: 'Einzahlungen in den Clan-Fonds des anderen' },
  battle: { pts: 35, label: 'Battle-Absprachen (immer derselbe Sieger, Aufgaben)' },
  login:  { pts: 25, label: 'Zeitlich gekoppelte Anmeldungen' },
};
export const MULTI_MARKS = { gesehen: 'gesehen', okay: 'okay' };
/** Gründe für einen Freigabe-Antrag (Spieler) */
export const IP_REASONS = { familie: 'Familie oder Haushalt', wg: 'Wohngemeinschaft', schule: 'Schule oder Uni', arbeit: 'Arbeitsplatz', sonst: 'Sonstiges' };
/** Fristen einer Freigabe */
export const ALLOW_UNTIL = { saison: 'bis Saisonende', '30d': '30 Tage', immer: 'unbefristet' };
/** Kommen diese Signale bei einem freigegebenen Paar neu dazu, fällt die Freigabe weg */
const WATCH = ['trade', 'fund', 'battle'];
const LOST_PTS = 20, CHECK_GAP = 10 * MIN, HASH_RE = /^[0-9a-f]{16}$/;

export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const eur = (v) => `${Math.round(v).toLocaleString('de-DE')} €`;

export class MultiGuard {
  /**
   * @param {{store: any, cfg: () => any, players: () => Map<string, any>, battles?: () => any[], fundFlows?: (since: number) => any[], fundManager?: (accId: string) => string|null, now?: () => number}} o
   *   cfg: Einstellungen (guardMulti, guardKeepDays, guardMinScore, guardLoginGapMin)
   */
  constructor({ store, cfg, players, battles = () => [], fundFlows = () => [], fundManager = () => null, now = () => Date.now(),
    notifyAdmins = () => {}, notifyPlayer = () => {}, season = () => null }) {
    Object.assign(this, { store, cfg, players, battles, fundFlows, fundManager, now, notifyAdmins, notifyPlayer, season });
    this.lastCheck = 0;
    this.dirty = false;
    this.cache = null;
    this.state = this.#load();
  }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.(META_KEY) ?? null; } catch { /* egal */ }
    // reqs: Anträge je Konto; allows: Freigaben je Paar; groups: Freigaben je Anschluss-Hash; notified/reqSent/groupSent:
    // schon gemeldet (je Paar bzw. Anschluss einmal); rejected: abgelehnte Anträge je Paar
    const s = { salt: null, ev: {}, trades: {}, marks: {}, reqs: {}, allows: {}, groups: {}, notified: {}, reqSent: {}, groupSent: {}, rejected: {}, ...(st ?? {}) };
    if (!s.salt) { s.salt = crypto.randomBytes(16).toString('hex'); this.dirty = true; }
    return s;
  }
  reload() { this.state = this.#load(); this.cache = null; }
  /** gesammelt speichern (vom Server etwa jede Minute) */
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    try { this.store.metaPut?.(META_KEY, this.state); } catch (e) { console.warn('[mehrfachkonten]', e.message); }
  }

  hash(kind, v) { return crypto.createHash('sha256').update(`${this.state.salt}|${kind}|${v}`).digest('hex').slice(0, 16); }

  #exempt(p) { return !p || p.rival || !this.cfg().guardMulti; }

  #event(p, field, value) {
    const now = this.now();
    const list = (this.state.ev[p.id] ??= []);
    const last = list.findLast((e) => e[field] === value);
    if (last && now - last.ts < DEDUP_MS) return;   // gleiche Kennung kurz hintereinander (Tabs, Neuverbindung) nur einmal
    list.push({ ts: now, [field]: value });
    if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
    this.dirty = true;
    this.cache = null;
  }

  /** Anmeldung bzw. Verbindung mit Adresse (aus game.noteIp) */
  noteIp(p, ip) { if (!this.#exempt(p) && ip) this.#event(p, 'ip', this.hash('ip', ip)); }

  /** zufällige Geräte-Kennung des Browsers (aus clientEnv) */
  noteDevice(p, dev) { if (!this.#exempt(p) && typeof dev === 'string' && DEV_RE.test(dev)) this.#event(p, 'dev', this.hash('dev', dev)); }

  /** Geschäft zwischen zwei Spielern im Orderbuch (aus exchange.js) */
  noteTrade({ buyerOwner, sellerOwner, price, qty, mid }) {
    if (!buyerOwner || !sellerOwner || buyerOwner === sellerOwner || !this.cfg().guardMulti) return;
    const ps = this.players();
    const b = ps.get(buyerOwner), s = ps.get(sellerOwner);
    if (!b || !s || b.rival || s.rival) return;
    const ref = mid > 0 ? mid : price;
    const k = pairKey(buyerOwner, sellerOwner);
    const list = (this.state.trades[k] ??= []);
    // v: Vorteil des Käufers gegenüber dem Mittelkurs (positiv = Käufer bekommt Wert vom Verkäufer)
    list.push({ ts: this.now(), b: buyerOwner, v: Math.round((ref - price) * qty * 100) / 100, n: Math.round(price * qty) });
    if (list.length > MAX_TRADES) list.splice(0, list.length - MAX_TRADES);
    this.dirty = true;
    this.cache = null;
  }

  /** Alte Einträge und gelöschte Konten entfernen */
  prune(now = this.now()) {
    const keep = Math.max(1, this.cfg().guardKeepDays ?? 30) * DAY;
    const ps = this.players();
    for (const [pid, list] of Object.entries(this.state.ev)) {
      const l = ps.has(pid) ? list.filter((e) => now - e.ts < keep) : [];
      if (!l.length) delete this.state.ev[pid]; else this.state.ev[pid] = l;
      if (l.length !== list.length) this.dirty = true;
    }
    for (const [k, list] of Object.entries(this.state.trades)) {
      const [a, b] = k.split('|');
      const l = ps.has(a) && ps.has(b) ? list.filter((t) => now - t.ts < keep) : [];
      if (!l.length) delete this.state.trades[k]; else this.state.trades[k] = l;
      if (l.length !== list.length) this.dirty = true;
    }
    for (const k of Object.keys(this.state.marks)) {
      const [a, b] = k.split('|');
      if (!ps.has(a) || !ps.has(b)) { delete this.state.marks[k]; this.dirty = true; }
    }
    // Anschluss-Freigabe: Freigaben bis Fristende (gelöschte Konten sofort), Meldungen und Ablehnungen guardKeepDays,
    // Anträge, solange der beantragte Anschluss noch gespeichert ist
    const st = this.state, gone = (k) => { const [a, b] = k.split('|'); return !ps.has(a) || !ps.has(b); };
    const drop = (obj, k) => { delete obj[k]; this.dirty = true; };
    for (const [k, x] of Object.entries(st.allows)) if (gone(k) || (x.until && now >= x.until)) drop(st.allows, k);
    for (const [h, x] of Object.entries(st.groups)) if (x.until && now >= x.until) drop(st.groups, h);
    for (const o of [st.notified, st.reqSent, st.groupSent]) for (const [k, ts] of Object.entries(o)) if (now - ts >= keep || (k.includes('|') && gone(k))) drop(o, k);
    for (const [k, x] of Object.entries(st.rejected)) if (now - x.ts >= keep || gone(k)) drop(st.rejected, k);
    for (const [pid, r] of Object.entries(st.reqs)) {
      const mine = this.#ipsOf(pid, now - keep);
      if (!ps.has(pid) || !r.hs?.some((h) => mine.has(h))) drop(st.reqs, pid);
    }
    this.cache = null;
  }

  /**
   * Alle auffälligen Paare mit Punktwert und Begründung, höchste zuerst.
   * @returns {{key: string, a: string, b: string, score: number, signals: {k: string, label: string, pts: number, detail: string}[]}[]}
   */
  analyze(now = this.now()) {
    const c = this.cfg();
    const keep = Math.max(1, c.guardKeepDays ?? 30) * DAY;
    const since = now - keep;
    const ps = this.players();
    const human = (id) => { const p = ps.get(id); return !!p && !p.rival; };
    const pairs = new Map();
    const sig = (a, b, k, pts, detail) => {
      if (!human(a) || !human(b) || a === b) return;
      const key = pairKey(a, b);
      const e = pairs.get(key) ?? { key, a: key.split('|')[0], b: key.split('|')[1], signals: [] };
      e.signals.push({ k, label: MULTI_SIGNALS[k].label, pts: Math.round(Math.min(MULTI_SIGNALS[k].pts, pts)), detail });
      pairs.set(key, e);
    };

    // gleiche Kennungen (Gerät, Anschluss): Hash → Konten
    for (const [field, k, base, step] of [['dev', 'device', 50, 0], ['ip', 'ip', 25, 5]]) {
      const by = new Map();
      for (const [pid, list] of Object.entries(this.state.ev)) {
        for (const e of list) if (e[field] && e.ts >= since) {
          const m = by.get(e[field]) ?? new Map();
          m.set(pid, Math.max(m.get(pid) ?? 0, e.ts));
          by.set(e[field], m);
        }
      }
      const shared = new Map();   // Paar → Anzahl gemeinsamer Kennungen
      for (const m of by.values()) {
        const ids = [...m.keys()];
        if (ids.length < 2 || ids.length > 8) continue;   // sehr viele Konten an einem Anschluss: Schule, Firma, Mobilfunk-NAT
        for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
          const key = pairKey(ids[i], ids[j]);
          shared.set(key, (shared.get(key) ?? 0) + 1);
        }
      }
      for (const [key, n] of shared) {
        const [a, b] = key.split('|');
        sig(a, b, k, base + step * (n - 1), field === 'dev' ? (n > 1 ? `${n} gemeinsame Geräte` : 'derselbe Browser') : (n > 1 ? `${n} gemeinsame Anschlüsse` : 'ein gemeinsamer Anschluss'));
      }
    }

    // Werte-Verschiebung im Orderbuch
    for (const [key, list] of Object.entries(this.state.trades)) {
      const l = list.filter((t) => t.ts >= since);
      if (!l.length) continue;
      const [a, b] = key.split('|');
      let toA = 0;   // Wert, der netto bei a ankommt
      for (const t of l) toA += t.b === a ? t.v : -t.v;
      const net = Math.abs(toA);
      if (net >= 1000) sig(a, b, 'trade', 15 + (net / 1000) * 3, `${l.length} Geschäfte, netto etwa ${eur(net)} an ${ps.get(toA > 0 ? a : b)?.name ?? '?'}`);
      const days = new Set(l.map((t) => Math.floor(t.ts / DAY))).size;
      if (l.length >= 6 && days >= 2) sig(a, b, 'pairing', 10, `${l.length} Geschäfte an ${days} Tagen`);
    }

    // Clan-Fonds: Einzahlungen in den Fonds eines anderen
    let flows = [];
    try { flows = this.fundFlows(since) ?? []; } catch { flows = []; }
    const fund = new Map();
    for (const f of flows) {
      const mgr = this.fundManager(f.symbol);
      if (!mgr || mgr === f.owner) continue;
      const key = `${f.owner}>${mgr}`;
      const e = fund.get(key) ?? { inv: f.owner, mgr, inAmt: 0, outAmt: 0, realized: 0, n: 0 };
      const amt = Math.abs(f.qty * f.price);
      if (f.side === 'invest') e.inAmt += amt; else { e.outAmt += amt; e.realized += f.realized ?? 0; }
      e.n++;
      fund.set(key, e);
    }
    for (const e of fund.values()) {
      if (e.inAmt < 5000 && e.realized > -500) continue;
      const loss = e.realized < -500 ? -e.realized : 0;
      sig(e.inv, e.mgr, 'fund', 10 + Math.min(20, loss / 500 * 4) + (e.inAmt >= 50_000 ? 5 : 0),
        `${ps.get(e.inv)?.name ?? '?'} zahlt ${eur(e.inAmt)} in den Fonds von ${ps.get(e.mgr)?.name ?? '?'}${loss ? `, Verlust beim Auszahlen ${eur(loss)}` : ''}`);
    }

    // Battle-Absprachen
    const bp = new Map();
    for (const bt of this.battles() ?? []) {
      if (bt.bot || bt.status !== 'done' && bt.status !== 'annulled') continue;
      if ((bt.endsAt ?? bt.startedAt ?? 0) < since) continue;
      const key = pairKey(bt.a, bt.b);
      const e = bp.get(key) ?? { n: 0, wins: new Map(), forfeits: 0 };
      if (bt.status === 'done') e.n++;   // annullierte Battles zählen nur als Abbruch
      const w = bt.winner === bt.aName ? bt.a : bt.winner === bt.bName ? bt.b : null;
      if (w) e.wins.set(w, (e.wins.get(w) ?? 0) + 1);
      if (bt.forfeit) e.forfeits++;
      bp.set(key, e);
    }
    for (const [key, e] of bp) {
      const [a, b] = key.split('|');
      const [top, topN] = [...e.wins.entries()].sort((x, y) => y[1] - x[1])[0] ?? [null, 0];
      let pts = 0;
      const why = [];
      if (e.n >= 3 && topN / e.n >= 0.8) { pts += 20 + Math.min(10, (e.n - 3) * 2); why.push(`${e.n} Battles, ${topN}-mal gewinnt ${ps.get(top)?.name ?? '?'}`); }
      if (e.forfeits >= 2) { pts += 10; why.push(`${e.forfeits} abgebrochene Battles`); }
      if (pts) sig(a, b, 'battle', pts, why.join(', '));
    }

    // zeitlich gekoppelte Anmeldungen: Anmeldungen beider Konten innerhalb weniger Minuten, an mehreren Tagen
    const gap = Math.max(1, c.guardLoginGapMin ?? 3) * MIN;
    const times = Object.entries(this.state.ev).filter(([pid]) => human(pid)).map(([pid, l]) => [pid, [...new Set(l.filter((e) => e.ts >= since).map((e) => e.ts))].sort((x, y) => x - y)]).filter(([, l]) => l.length >= 3);
    for (let i = 0; i < times.length; i++) for (let j = i + 1; j < times.length; j++) {
      const [a, la] = times[i], [b, lb] = times[j];
      const slots = new Set();
      let y = 0;
      for (const t of la) {
        while (y < lb.length && lb[y] < t - gap) y++;
        if (y < lb.length && Math.abs(lb[y] - t) <= gap) slots.add(Math.floor(t / 3_600_000));
      }
      if (slots.size >= 3) sig(a, b, 'login', 10 + (slots.size - 3) * 3, `${slots.size}-mal innerhalb von ${Math.round(gap / MIN)} Minuten angemeldet`);
    }

    const out = [];
    for (const e of pairs.values()) {
      e.score = Math.min(100, e.signals.reduce((s, x) => s + x.pts, 0));
      e.signals.sort((x, y) => y.pts - x.pts);
      out.push(e);
    }
    return out.sort((x, y) => y.score - x.score);
  }

  /** Paar markieren: 'gesehen' | 'okay' | null (zurücksetzen; das Paar darf danach wieder gemeldet werden) */
  mark(key, mark, by) {
    const [a, b] = this.#pair(key);
    const ps = this.players();
    if (mark !== null && !MULTI_MARKS[mark]) throw new Error('Ungültige Markierung');
    const score = this.#entry(key)?.score ?? 0;
    if (mark) this.state.marks[key] = { mark, by: String(by ?? '').slice(0, 40), ts: this.now(), score };
    else { delete this.state.marks[key]; delete this.state.notified[key]; }
    this.#save();
    try { this.store.audit?.(by ?? 'Admin', 'multiMark', { a: ps.get(a).name, b: ps.get(b).name, mark: mark ?? 'zurückgesetzt', score }); } catch { /* egal */ }
    return this.state.marks[key] ?? null;
  }

  // ================================================================ Anschluss-Freigabe: Hilfen
  #save() { this.dirty = true; this.cache = null; this.flush(); }
  #audit(by, action, data) { try { this.store.audit?.(by ?? 'Admin', action, data); } catch { /* egal */ } }
  #since(now) { return now - Math.max(1, this.cfg().guardKeepDays ?? 30) * DAY; }
  #human(pid) { const p = this.players().get(pid); return !!p && !p.rival; }
  #name(pid) { return this.players().get(pid)?.name ?? '?'; }
  /** Schlüssel prüfen: beide Konten vorhanden, Reihenfolge wie pairKey */
  #pair(key) {
    const [a, b] = String(key ?? '').split('|');
    const ps = this.players();
    if (!a || !b || !ps.has(a) || !ps.has(b) || pairKey(a, b) !== key) throw new Error('Kontenpaar nicht gefunden');
    return [a, b];
  }
  /** Anschluss-Hashes eines Kontos (seit since) */
  #ipsOf(pid, since) { return new Set((this.state.ev[pid] ?? []).filter((e) => e.ip && e.ts >= since).map((e) => e.ip)); }
  /** Anschluss-Hash → Konten (Menschen), seit since */
  #hashMembers(since) {
    const m = new Map();
    for (const [pid, list] of Object.entries(this.state.ev)) {
      if (!this.#human(pid)) continue;
      for (const e of list) if (e.ip && e.ts >= since) { const s = m.get(e.ip) ?? new Set(); s.add(pid); m.set(e.ip, s); }
    }
    return m;
  }
  /** gemeinsame Anschlüsse zweier Konten */
  #sharedHashes(a, b, since) { const ia = this.#ipsOf(a, since); return [...this.#ipsOf(b, since)].filter((h) => ia.has(h)); }
  /** seit wann zwei Konten denselben Anschluss nutzen (frühester gemeinsamer Zeitpunkt) */
  #sharedSince(a, b, since) {
    let best = null;
    for (const h of this.#sharedHashes(a, b, since)) {
      const first = (pid) => Math.min(...(this.state.ev[pid] ?? []).filter((e) => e.ip === h && e.ts >= since).map((e) => e.ts));
      const t = Math.max(first(a), first(b));
      if (best === null || t < best) best = t;
    }
    return best;
  }
  #active(x, now = this.now()) { return !!x && (!x.until || now < x.until); }
  #until(kind, now) {
    if (kind === '30d') return now + 30 * DAY;
    if (kind === 'immer') return null;
    if (kind === 'saison') { const s = this.season?.(); return s?.endsAt > now ? s.endsAt : now + 30 * DAY; }
    throw new Error('Ungültige Frist');
  }
  /** Analyse (60 s zwischengespeichert) */
  #list(now = this.now()) {
    if (!this.cache || now - this.cache.at > 60_000 || now < this.cache.at) this.cache = { at: now, list: this.analyze(now) };
    return this.cache.list;
  }
  #entry(key) { return this.#list().find((x) => x.key === key) ?? null; }
  /** Ausgangslage einer Freigabe: Punktwert ohne Anschluss und vorhandene Signale */
  static base(e) { return { s: e ? e.signals.filter((x) => x.k !== 'ip').reduce((t, x) => t + x.pts, 0) : 0, sig: e ? e.signals.map((x) => x.k) : [] }; }
  /** Grund, warum eine Freigabe wegfällt (oder null) */
  #lost(base, e) {
    const b = base ?? { s: 0, sig: [] }, cur = MultiGuard.base(e);
    const neu = WATCH.filter((k) => cur.sig.includes(k) && !b.sig.includes(k));
    if (neu.length) return `neu: ${neu.map((k) => MULTI_SIGNALS[k].label).join(', ')}`;
    if (cur.s >= b.s + LOST_PTS) return `Punktwert ohne Anschluss von ${Math.round(b.s)} auf ${Math.round(cur.s)} gestiegen`;
    return null;
  }
  /** weitere Signale eines Paars als Text (für Meldungen an die Spielleitung) */
  #otherSignals(e) {
    const o = (e?.signals ?? []).filter((s) => s.k !== 'ip');
    return o.length ? o.map((s) => `${s.label}${s.detail ? ` (${s.detail})` : ''}`).join('; ') : 'keine';
  }
  #date(ts) { return ts ? new Date(ts).toLocaleString('de-DE', { timeZone: this.cfg().timezone || 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '?'; }

  /**
   * Ist der gemeinsame Anschluss zweier Konten freigegeben? (Paar-Freigabe oder alle gemeinsamen Anschlüsse als Gruppe
   * freigegeben und das Paar dort nicht herausgefallen). Aufgerufen von game.sharedIp() – dort für alle Sperren wegen
   * gleichen Anschlusses (Einladungen, Börsenaufsicht, Firmenverträge, Aktionärsanträge, Abwerben).
   */
  ipCleared(a, b) {
    if (!a || !b || a === b) return false;
    const now = this.now(), key = pairKey(a, b);
    if (this.#active(this.state.allows[key], now)) return true;
    if (!Object.keys(this.state.groups).length) return false;
    const shared = this.#sharedHashes(a, b, this.#since(now));
    return shared.length > 0 && shared.every((h) => { const g = this.state.groups[h]; return this.#active(g, now) && !g.out?.[key]; });
  }
  /** Freigabe eines Paars (Paar oder Gruppe) für Anzeigen: {via, until, label, by, ts} */
  #allowOf(a, b, now, since) {
    const key = pairKey(a, b), x = this.state.allows[key];
    if (this.#active(x, now)) return { via: 'paar', until: x.until ?? null, kind: x.kind, by: x.by, ts: x.ts, label: null };
    const shared = this.#sharedHashes(a, b, since);
    if (!shared.length) return null;
    const gs = shared.map((h) => this.state.groups[h]);
    if (!gs.every((g) => this.#active(g, now) && !g.out?.[key])) return null;
    const ends = gs.map((g) => g.until).filter(Boolean);
    return { via: 'gruppe', until: ends.length === gs.length ? Math.min(...ends) : null, kind: gs[0].kind, by: gs[0].by, ts: gs[0].ts, label: gs.map((g) => g.label).join(', ') };
  }
  /** Haben beide Konten eines Paars für einen gemeinsamen Anschluss beantragt? */
  #complete(a, b, since) {
    const ra = this.state.reqs[a], rb = this.state.reqs[b];
    if (!ra || !rb) return false;
    const shared = new Set(this.#sharedHashes(a, b, since));
    return ra.hs.some((h) => shared.has(h)) && rb.hs.some((h) => shared.has(h));
  }
  /** Andere Konten am selben Anschluss wie pid: { hs: eigene geteilte Hashes, others: Set<pid> } */
  #neighbours(pid, since) {
    const mine = this.#ipsOf(pid, since), hs = new Set(), others = new Set();
    if (!mine.size) return { hs, others };
    for (const [opid, list] of Object.entries(this.state.ev)) {
      if (opid === pid || !this.#human(opid)) continue;
      for (const e of list) if (e.ip && e.ts >= since && mine.has(e.ip)) { hs.add(e.ip); others.add(opid); }
    }
    return { hs, others };
  }

  // ================================================================ Anschluss-Freigabe: Spieler
  /** Sind Hinweis und Antrag für Spieler eingeschaltet? */
  requestsOn() { const c = this.cfg(); return !!c.guardMulti && c.guardIpRequests !== false; }

  /**
   * Hinweis für den Spieler selbst. Nie Namen anderer Konten, keine Anzahl (nur „mindestens ein anderes Konto“).
   * state: 'offen' (kein Antrag) | 'wartet' (Antrag gestellt, andere Konten noch nicht) | 'liegtvor' (bei der Spielleitung) | 'frei'
   */
  playerStatus(p) {
    const on = this.requestsOn();
    if (!p || p.rival || !on) return { on: false, shared: false };
    const now = this.now(), since = this.#since(now);
    const { others } = this.#neighbours(p.id, since);
    if (!others.size) return { on, shared: false };
    const allows = [...others].map((o) => this.#allowOf(p.id, o, now, since));
    const r = this.state.reqs[p.id] ?? null;
    let state = 'offen', until = null;
    if (allows.every(Boolean)) {
      state = 'frei';
      const ends = allows.map((x) => x.until);
      until = ends.every(Boolean) ? Math.min(...ends) : null;
    } else if (r) state = [...others].some((o) => !this.#allowOf(p.id, o, now, since) && this.#complete(p.id, o, since)) ? 'liegtvor' : 'wartet';
    const rej = [...others].map((o) => this.state.rejected[pairKey(p.id, o)]?.ts ?? 0).reduce((m, t) => Math.max(m, t), 0);
    return {
      on, shared: true, state, until,
      request: r ? { reason: r.reason, reasonLabel: IP_REASONS[r.reason] ?? r.reason, text: r.text, ts: r.ts } : null,
      rejectedAt: !r && rej ? rej : null,
      reasons: IP_REASONS,
    };
  }

  /** Freigabe beantragen (Grund aus IP_REASONS, kurzer Text) – gebunden an die geteilten Anschluss-Hashes */
  request(p, { reason, text } = {}) {
    if (!p || p.rival) throw new Error('Bitte anmelden');
    if (!this.requestsOn()) throw new Error('Freigabe-Anträge sind derzeit abgeschaltet');
    reason = String(reason ?? '');
    if (!Object.hasOwn(IP_REASONS, reason)) throw new Error('Bitte einen Grund wählen');
    const m = moderate(cleanText(text, 160));
    if (m.flagged) throw new Error('Bitte ohne Beleidigungen oder Schimpfwörter');
    if (reason === 'sonst' && m.text.length < 3) throw new Error('Bei „Sonstiges“ bitte kurz beschreiben, wer von deinem Anschluss spielt');
    const now = this.now(), since = this.#since(now);
    const { hs, others } = this.#neighbours(p.id, since);
    if (!others.size) throw new Error('Von deinem Anschluss spielt derzeit kein anderes Konto – eine Freigabe ist nicht nötig');
    this.state.reqs[p.id] = { ts: now, reason, text: m.text, hs: [...hs] };
    this.#audit(p.name, 'multiRequest', { reason: IP_REASONS[reason] });
    // vollständige Paare (beide haben beantragt) einmal an die Spielleitung
    const done = [];
    for (const o of others) {
      const key = pairKey(p.id, o);
      if (this.state.reqSent[key] || this.#allowOf(p.id, o, now, since) || !this.#complete(p.id, o, since)) continue;
      this.state.reqSent[key] = now;
      done.push(o);
    }
    this.#save();
    if (done.length) {
      const lines = done.map((o) => {
        const ro = this.state.reqs[o], e = this.#entry(pairKey(p.id, o));
        return `${p.name} und ${this.#name(o)} (gleicher Anschluss seit ${this.#date(this.#sharedSince(p.id, o, since))}; Gründe: ${IP_REASONS[reason]}${m.text ? ` – „${m.text}“` : ''} / ${IP_REASONS[ro.reason]}${ro.text ? ` – „${ro.text}“` : ''}; weitere Hinweise: ${this.#otherSignals(e)})`;
      });
      this.#tellAdmins(done.length === 1 ? `Antrag auf Freigabe: ${p.name} und ${this.#name(done[0])}` : `${done.length} Anträge auf Freigabe des Anschlusses`,
        `Beide Konten beantragen eine Freigabe des gemeinsamen Anschlusses: ${lines.join(' · ')}.`);
    }
    return this.playerStatus(p);
  }

  /** Antrag zurückziehen */
  withdraw(p) {
    if (!p || !this.state.reqs[p.id]) throw new Error('Kein Antrag gestellt');
    delete this.state.reqs[p.id];
    for (const k of Object.keys(this.state.reqSent)) if (k.split('|').includes(p.id)) delete this.state.reqSent[k];
    this.#audit(p.name, 'multiRequestWithdraw', {});
    this.#save();
    return this.playerStatus(p);
  }

  /** eigene Daten für den Datenexport (ohne Namen oder Hashes anderer Konten) */
  exportFor(pid) {
    const r = this.state.reqs[pid];
    return { antrag: r ? { ts: r.ts, grund: IP_REASONS[r.reason] ?? r.reason, text: r.text } : null };
  }

  #tellAdmins(title, text) { try { this.notifyAdmins(title, `${text} Details im Admin-Menü unter „Bot-Erkennung & Agenten → Mehrfachkonten“.`); } catch (e) { console.warn('[mehrfachkonten]', e.message); } }
  #tellPlayers(pids, n) { for (const pid of pids) { try { this.notifyPlayer(pid, { kind: 'admin', ...n }); } catch (e) { console.warn('[mehrfachkonten]', e.message); } } }

  // ================================================================ Anschluss-Freigabe: Spielleitung
  /** Paar freigeben (nur Signal „gleicher Anschluss“); until: 'saison' | '30d' | 'immer' */
  allow(key, until, by) {
    const [a, b] = this.#pair(key);
    if (!Object.hasOwn(ALLOW_UNTIL, String(until))) throw new Error('Ungültige Frist');
    const now = this.now(), e = this.#entry(key);
    this.state.allows[key] = { by: String(by ?? '').slice(0, 40), ts: now, kind: until, until: this.#until(until, now), base: MultiGuard.base(e) };
    delete this.state.rejected[key];
    delete this.state.reqSent[key];
    delete this.state.reqs[a]; delete this.state.reqs[b];
    this.#save();
    this.#audit(by, 'multiAllow', { a: this.#name(a), b: this.#name(b), frist: ALLOW_UNTIL[until], score: e?.score ?? 0 });
    const x = this.state.allows[key];
    this.#tellPlayers([a, b], { title: 'Gemeinsamer Anschluss freigegeben', text: `Die Spielleitung hat deinen Anschluss freigegeben${x.until ? ` (bis ${this.#date(x.until)})` : ''}. Einladungs-Bonus, Firmenverträge und Aktionärsanträge sind wieder möglich. Faire Regeln gelten weiter: Wer Werte zwischen Konten verschiebt, verliert die Freigabe.` });
    return x;
  }

  /** Antrag ablehnen bzw. Freigabe beenden (mit kurzer Begründung für das Protokoll; Spieler bekommen eine neutrale Nachricht) */
  reject(key, why, by) {
    const [a, b] = this.#pair(key);
    why = cleanText(why, 200);
    if (why.length < 3) throw new Error('Bitte kurz begründen (für das Protokoll)');
    delete this.state.allows[key];
    delete this.state.reqSent[key];
    delete this.state.reqs[a]; delete this.state.reqs[b];
    this.state.rejected[key] = { by: String(by ?? '').slice(0, 40), ts: this.now(), why };
    this.#save();
    this.#audit(by, 'multiReject', { a: this.#name(a), b: this.#name(b), why });
    this.#tellPlayers([a, b], { title: 'Antrag zum gemeinsamen Anschluss geprüft', text: 'Die Spielleitung hat den Antrag geprüft und keine Freigabe erteilt. Für Konten vom selben Anschluss gelten weiter die üblichen Einschränkungen (z. B. kein Einladungs-Bonus). Fragen? Schreib der Spielleitung über „Feedback“.' });
    return this.state.rejected[key];
  }

  /** Freigabe eines Paars aufheben (ohne Nachricht an die Spieler) */
  unallow(key, by) {
    const [a, b] = this.#pair(key);
    if (!this.state.allows[key]) throw new Error('Dieses Paar ist nicht freigegeben');
    delete this.state.allows[key];
    this.#save();
    this.#audit(by, 'multiAllowEnd', { a: this.#name(a), b: this.#name(b), grund: 'von der Spielleitung aufgehoben' });
    return null;
  }

  /** ganzen Anschluss (Gruppe) freigeben: Bezeichnung (z. B. „Schule“) und Frist; gilt für alle Paare an diesem Hash */
  allowGroup(h, { label, until } = {}, by) {
    h = String(h ?? '');
    const now = this.now(), since = this.#since(now);
    const mem = this.#hashMembers(since).get(h);
    if (!HASH_RE.test(h) || !mem || mem.size < 2) throw new Error('Anschluss nicht gefunden');
    if (!Object.hasOwn(ALLOW_UNTIL, String(until))) throw new Error('Ungültige Frist');
    const lb = moderate(cleanText(label, 40));
    if (lb.flagged || lb.text.length < 2) throw new Error('Bitte eine kurze Bezeichnung angeben (z. B. „Schule“)');
    const ids = [...mem], base = {};
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const key = pairKey(ids[i], ids[j]), e = this.#entry(key);
      if (e) base[key] = MultiGuard.base(e);
    }
    this.state.groups[h] = { label: lb.text, by: String(by ?? '').slice(0, 40), ts: now, kind: until, until: this.#until(until, now), base, out: {} };
    for (const pid of ids) delete this.state.reqs[pid];
    for (const k of Object.keys(this.state.reqSent)) { const [a, b] = k.split('|'); if (mem.has(a) && mem.has(b)) delete this.state.reqSent[k]; }
    this.#save();
    this.#audit(by, 'multiGroupAllow', { bezeichnung: lb.text, konten: ids.length, frist: ALLOW_UNTIL[until] });
    const g = this.state.groups[h];
    this.#tellPlayers(ids, { title: 'Gemeinsamer Anschluss freigegeben', text: `Die Spielleitung hat deinen Anschluss als „${lb.text}“ freigegeben${g.until ? ` (bis ${this.#date(g.until)})` : ''}. Faire Regeln gelten weiter: Wer Werte zwischen Konten verschiebt, verliert die Freigabe.` });
    return g;
  }

  /** Gruppen-Freigabe aufheben */
  unallowGroup(h, by) {
    const g = this.state.groups[String(h ?? '')];
    if (!g) throw new Error('Dieser Anschluss ist nicht freigegeben');
    delete this.state.groups[String(h)];
    this.#save();
    this.#audit(by, 'multiGroupEnd', { bezeichnung: g.label, grund: 'von der Spielleitung aufgehoben' });
    return null;
  }

  /**
   * Regelmäßig (vom Server jede Minute, wirksam höchstens alle 10 Minuten): abgelaufene Freigaben entfernen, Freigaben
   * mit neuen Auffälligkeiten aufheben, neue Kontenpaare am gleichen Anschluss gebündelt an die Spielleitung melden.
   * @returns {{neu: string[], gruppen: string[], verloren: {key: string, why: string}[], abgelaufen: number}|null}
   */
  check({ force = false } = {}) {
    const now = this.now();
    if (!force && now - this.lastCheck < CHECK_GAP) return null;
    this.lastCheck = now;
    const c = this.cfg(), st = this.state;
    const out = { neu: [], gruppen: [], verloren: [], abgelaufen: 0 };
    let changed = false;
    for (const [k, x] of Object.entries(st.allows)) {
      if (!x.until || now < x.until) continue;
      delete st.allows[k]; out.abgelaufen++; changed = true;
      const [a, b] = k.split('|');
      this.#audit('Mehrfachkonten', 'multiAllowEnd', { a: this.#name(a), b: this.#name(b), grund: 'Frist abgelaufen' });
    }
    for (const [h, g] of Object.entries(st.groups)) {
      if (!g.until || now < g.until) continue;
      delete st.groups[h]; out.abgelaufen++; changed = true;
      this.#audit('Mehrfachkonten', 'multiGroupEnd', { bezeichnung: g.label, grund: 'Frist abgelaufen' });
    }
    if (!c.guardMulti) { if (changed) this.#save(); return out; }
    const since = this.#since(now);
    const list = this.#list(now), byKey = new Map(list.map((e) => [e.key, e]));
    const lostMsg = [];
    const lose = (key, why) => {
      const [a, b] = key.split('|');
      delete st.marks[key];   // wieder offen
      out.verloren.push({ key, why });
      lostMsg.push(`${this.#name(a)} und ${this.#name(b)} (${why})`);
      this.#audit('Mehrfachkonten', 'multiAllowLost', { a: this.#name(a), b: this.#name(b), grund: why });
      changed = true;
    };
    // Freigaben mit neuen Auffälligkeiten (Werte-Verschiebung, Fonds, Battles, deutlich höherer Punktwert)
    for (const [k, x] of Object.entries(st.allows)) {
      const why = this.#lost(x.base, byKey.get(k));
      if (why) { delete st.allows[k]; lose(k, why); }
    }
    const hm = this.#hashMembers(since);
    for (const [h, g] of Object.entries(st.groups)) {
      const ids = [...(hm.get(h) ?? [])];
      g.out ??= {};
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const key = pairKey(ids[i], ids[j]);
        if (g.out[key]) continue;
        const why = this.#lost(g.base?.[key], byKey.get(key));
        if (why) { g.out[key] = now; lose(key, `${why}; Anschluss „${g.label}“`); }
      }
    }
    // neue Paare und große Gruppen am gleichen Anschluss: je Paar bzw. Anschluss einmal melden
    if (c.guardMultiNotify !== false) {
      const gmin = Math.max(2, c.guardGroupMin ?? 5);
      const big = new Set([...hm].filter(([, s]) => s.size >= gmin).map(([h]) => h));
      const pairsMsg = [];
      for (const e of list) {
        if (!e.signals.some((s) => s.k === 'ip') || st.notified[e.key] || st.marks[e.key]?.mark === 'okay' || this.ipCleared(e.a, e.b)) continue;
        const sh = this.#sharedHashes(e.a, e.b, since);
        if (sh.length && sh.every((h) => big.has(h))) continue;   // gehört zu einer Gruppe – die wird als Ganzes gemeldet
        st.notified[e.key] = now; changed = true;
        out.neu.push(e.key);
        pairsMsg.push(`${this.#name(e.a)} und ${this.#name(e.b)} (seit ${this.#date(this.#sharedSince(e.a, e.b, since))}; weitere Hinweise: ${this.#otherSignals(e)})`);
      }
      const groupMsg = [];
      for (const h of big) {
        if (st.groupSent[h] || this.#active(st.groups[h], now)) continue;
        st.groupSent[h] = now; changed = true;
        out.gruppen.push(h);
        const names = [...hm.get(h)].map((pid) => this.#name(pid)).sort((x, y) => x.localeCompare(y, 'de'));
        groupMsg.push(`${names.length} Konten an einem Anschluss (${names.slice(0, 8).join(', ')}${names.length > 8 ? ' …' : ''})`);
      }
      const n = pairsMsg.length + groupMsg.length;
      if (n) {
        const MAX = 5, all = [...pairsMsg, ...groupMsg];
        const title = n === 1 ? (pairsMsg.length ? `Neues Kontenpaar am gleichen Anschluss: ${pairsMsg[0].split(' (')[0]}` : 'Viele Konten an einem Anschluss')
          : `${n} neue Hinweise auf gemeinsame Anschlüsse`;
        this.#tellAdmins(title, `${all.slice(0, MAX).join(' · ')}${all.length > MAX ? ` · und ${all.length - MAX} weitere` : ''}. Familie, WG oder Schule? Dann den Anschluss freigeben – Werte-Verschiebung und Absprachen zählen weiter.`);
      }
    }
    if (lostMsg.length) this.#tellAdmins(lostMsg.length === 1 ? `Freigabe aufgehoben: ${lostMsg[0].split(' (')[0]}` : `${lostMsg.length} Freigaben aufgehoben`,
      `Neue Auffälligkeiten bei freigegebenen Konten: ${lostMsg.slice(0, 5).join(' · ')}${lostMsg.length > 5 ? ` · und ${lostMsg.length - 5} weitere` : ''}. Das Paar ist wieder offen; Sperren wegen gleichen Anschlusses gelten wieder.`);
    if (changed) this.#save();
    return out;
  }

  /**
   * Liste für das Admin-Menü (60 s zwischengespeichert). Ein als „okay“ markiertes Paar erscheint wieder als neu,
   * wenn sein Punktwert seitdem um mindestens 20 gestiegen ist. Paare mit Antrag, Freigabe, Ablehnung oder schon
   * gemeldetem gleichem Anschluss erscheinen auch unter dem Mindest-Punktwert. Hängen an einem Anschluss guardGroupMin
   * Konten oder mehr, steht er als Gruppe da; Paare, die nur über diesen Anschluss verbunden sind, sind darin zusammengefasst.
   */
  view() {
    const c = this.cfg(), now = this.now(), since = this.#since(now);
    const list = this.#list(now);
    const ps = this.players(), st = this.state;
    const min = c.guardMinScore ?? 30, gmin = Math.max(2, c.guardGroupMin ?? 5);
    const hm = this.#hashMembers(since);
    const bigs = [...hm].filter(([h, s]) => s.size >= gmin || (st.groups[h] && s.size >= 2));
    const bigSet = new Set(bigs.map(([h]) => h));
    const folded = new Map();   // Hash → Anzahl zusammengefasster Paare
    const acc = (id) => ({ id, name: ps.get(id)?.name ?? '?', banned: !!ps.get(id)?.banned });
    const reqOf = (a, b) => (this.#complete(a, b, since) ? { ts: Math.max(st.reqs[a].ts, st.reqs[b].ts), reasons: [a, b].map((id) => ({ name: ps.get(id)?.name ?? '?', reason: IP_REASONS[st.reqs[id].reason] ?? st.reqs[id].reason, text: st.reqs[id].text })) } : null);
    const pairs = [];
    for (const p of list) {
      const allow = this.#allowOf(p.a, p.b, now, since);
      const request = allow ? null : reqOf(p.a, p.b);
      const rejected = st.rejected[p.key] ?? null;
      const sh = this.#sharedHashes(p.a, p.b, since);
      if (!request && p.signals.every((s) => s.k === 'ip') && sh.length && sh.every((h) => bigSet.has(h))) { for (const h of sh) folded.set(h, (folded.get(h) ?? 0) + 1); continue; }
      if (p.score < min && !allow && !request && !rejected && !st.notified[p.key]) continue;
      const m = st.marks[p.key] ?? null;
      const stale = m && p.score >= (m.score ?? 0) + 20;
      pairs.push({
        key: p.key, score: p.score, signals: p.signals, a: acc(p.a), b: acc(p.b),
        mark: m && !stale ? m : null, wasMarked: stale ? m : null,
        ip: sh.length > 0, allow, request, rejected,
      });
    }
    // Anträge von Paaren, die die Analyse nicht zeigt (z. B. an Anschlüssen mit sehr vielen Konten)
    const seen = new Set(pairs.map((p) => p.key)), ids = Object.keys(st.reqs);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const key = pairKey(ids[i], ids[j]), [a, b] = key.split('|');
      if (seen.has(key) || !this.#human(a) || !this.#human(b) || this.#allowOf(a, b, now, since)) continue;
      const request = reqOf(a, b);
      if (!request) continue;
      const e = list.find((x) => x.key === key);
      pairs.push({ key, score: e?.score ?? 0, signals: e?.signals ?? [], a: acc(a), b: acc(b), mark: null, wasMarked: null, ip: true, allow: null, request, rejected: st.rejected[key] ?? null });
    }
    const rank = (p) => (p.request ? 0 : p.allow ? 3 : p.mark?.mark === 'okay' ? 2 : 1);
    pairs.sort((x, y) => rank(x) - rank(y) || y.score - x.score);
    const groups = bigs.map(([h, s]) => {
      const g = st.groups[h];
      return {
        id: h, n: s.size, names: [...s].map((pid) => ps.get(pid)?.name ?? '?').sort((x, y) => x.localeCompare(y, 'de')).slice(0, 60),
        folded: folded.get(h) ?? 0,
        allow: this.#active(g, now) ? { label: g.label, by: g.by, ts: g.ts, until: g.until ?? null, kind: g.kind, out: Object.keys(g.out ?? {}).length } : null,
      };
    }).sort((x, y) => (!!x.allow - !!y.allow) || y.n - x.n);
    return {
      enabled: !!c.guardMulti, minScore: min, keepDays: c.guardKeepDays, loginGapMin: c.guardLoginGapMin, groupMin: gmin,
      notify: c.guardMultiNotify !== false, requestsOn: this.requestsOn(),
      pairs: pairs.slice(0, 100), groups: groups.slice(0, 30),
      open: pairs.filter((p) => !p.mark && !p.allow).length + groups.filter((g) => !g.allow).length,
      requests: pairs.filter((p) => p.request).length,
      stored: {
        accounts: Object.keys(st.ev).length, events: Object.values(st.ev).reduce((s, l) => s + l.length, 0), tradePairs: Object.keys(st.trades).length,
        requests: Object.keys(st.reqs).length, allows: Object.keys(st.allows).length, groupAllows: Object.keys(st.groups).length, rejected: Object.keys(st.rejected).length,
      },
      signals: Object.fromEntries(Object.entries(MULTI_SIGNALS).map(([k, v]) => [k, v.label])),
      reasons: IP_REASONS, until: ALLOW_UNTIL,
    };
  }
}
