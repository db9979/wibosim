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
import crypto from 'node:crypto';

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

export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const eur = (v) => `${Math.round(v).toLocaleString('de-DE')} €`;

export class MultiGuard {
  /**
   * @param {{store: any, cfg: () => any, players: () => Map<string, any>, battles?: () => any[], fundFlows?: (since: number) => any[], fundManager?: (accId: string) => string|null, now?: () => number}} o
   *   cfg: Einstellungen (guardMulti, guardKeepDays, guardMinScore, guardLoginGapMin)
   */
  constructor({ store, cfg, players, battles = () => [], fundFlows = () => [], fundManager = () => null, now = () => Date.now() }) {
    Object.assign(this, { store, cfg, players, battles, fundFlows, fundManager, now });
    this.dirty = false;
    this.cache = null;
    this.state = this.#load();
  }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.(META_KEY) ?? null; } catch { /* egal */ }
    const s = { salt: null, ev: {}, trades: {}, marks: {}, ...(st ?? {}) };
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

  /** Paar markieren: 'gesehen' | 'okay' | null (zurücksetzen) */
  mark(key, mark, by) {
    const [a, b] = String(key ?? '').split('|');
    const ps = this.players();
    if (!a || !b || !ps.has(a) || !ps.has(b) || pairKey(a, b) !== key) throw new Error('Kontenpaar nicht gefunden');
    if (mark !== null && !MULTI_MARKS[mark]) throw new Error('Ungültige Markierung');
    const score = this.analyze().find((x) => x.key === key)?.score ?? 0;
    if (mark) this.state.marks[key] = { mark, by: String(by ?? '').slice(0, 40), ts: this.now(), score };
    else delete this.state.marks[key];
    this.dirty = true;
    this.cache = null;
    this.flush();
    try { this.store.audit?.(by ?? 'Admin', 'multiMark', { a: ps.get(a).name, b: ps.get(b).name, mark: mark ?? 'zurückgesetzt', score }); } catch { /* egal */ }
    return this.state.marks[key] ?? null;
  }

  /**
   * Liste für das Admin-Menü (60 s zwischengespeichert). Ein als „okay“ markiertes Paar erscheint wieder als neu,
   * wenn sein Punktwert seitdem um mindestens 20 gestiegen ist.
   */
  view() {
    const c = this.cfg(), now = this.now();
    if (!this.cache || now - this.cache.at > 60_000) this.cache = { at: now, list: this.analyze(now) };
    const ps = this.players();
    const min = c.guardMinScore ?? 30;
    const pairs = this.cache.list.filter((p) => p.score >= min).map((p) => {
      const m = this.state.marks[p.key] ?? null;
      const stale = m && p.score >= (m.score ?? 0) + 20;
      const pa = ps.get(p.a), pb = ps.get(p.b);
      return {
        key: p.key, score: p.score, signals: p.signals,
        a: { id: p.a, name: pa?.name ?? '?', banned: !!pa?.banned }, b: { id: p.b, name: pb?.name ?? '?', banned: !!pb?.banned },
        mark: m && !stale ? m : null, wasMarked: stale ? m : null,
      };
    }).sort((x, y) => (x.mark?.mark === 'okay') - (y.mark?.mark === 'okay') || y.score - x.score);
    return {
      enabled: !!c.guardMulti, minScore: min, keepDays: c.guardKeepDays, loginGapMin: c.guardLoginGapMin,
      pairs: pairs.slice(0, 100), open: pairs.filter((p) => !p.mark).length,
      stored: { accounts: Object.keys(this.state.ev).length, events: Object.values(this.state.ev).reduce((s, l) => s + l.length, 0), tradePairs: Object.keys(this.state.trades).length },
      signals: Object.fromEntries(Object.entries(MULTI_SIGNALS).map(([k, v]) => [k, v.label])),
    };
  }
}
