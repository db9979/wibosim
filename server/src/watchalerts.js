// Watchlist-Alarme: Hinweise zu Firmenereignissen bei Werten, die ein Spieler im Depot hält oder auf der Watchlist hat
// (p.watch, afterhours.js). Arten: Strategie-, Vorstands- und Phasenwechsel, Produkttermin am nächsten Handelstag,
// Aktivist steigt ein, neuer Ausblick (Guidance), neue Ad-hoc- oder Pressemitteilung.
//
// - Quellen: Mitteilungen der Computerfirmen (firmpress.js ruft onRelease), Produkttermine (npcproducts.js, beim
//   Tageswechsel einen Handelstag vorher), optional ein Aktivisten-Modul (g.npcActivist, nur wenn vorhanden) und jedes
//   Modul über signal(symbol, kind, {title, text, key}).
// - Zustellung über den Posteingang (social.notify, Kategorie „watch“ in notifycore.js: In der App, Posteingang, Push,
//   Infomonitor nach Wahl). Welche Arten und für welche Werte (Depot, Watchlist) steht in prefs.watch.
// - Keine Flut: jedes Ereignis einmal je Spieler und Handelstag; höchstens watchAlertsPerDay Einzelhinweise je Spieler
//   und Handelstag, der Rest kommt als Sammelmeldung zum Handelsschluss (oder alles gesammelt, wenn der Spieler
//   „nur gesammelt“ wählt). Die E-Mail (p.notify.watch) kommt höchstens einmal am Tag als Zusammenfassung.
// - Strategie- und Vorstandswechsel melden die NPC-Firmen ihren Aktionären schon selbst (npcstrat.js, Firmenmeldung);
//   hier bekommen sie dazu nur, wer den Wert (auch) auf der Watchlist hat.
// - Ändert nichts am Spiel. Zustand (Tag, je Spieler gesendete Schlüssel und Liste) im Meta-Stand unter watchAlerts.
import { settings } from './settings.js';
import { prefsOf } from './notifyprefs.js';
import { route, anyChannel, watchWants, WATCH_KINDS } from '../public/js/notifycore.js';
import { notify as mailNotify } from './mailer.js';
import { cleanText } from './llmhub.js';
import { LEVELS } from './firmpress.js';
import { offRender } from './offtext/index.js';

const LIST_MAX = 40;    // Ereignisse je Spieler und Tag (für Sammelmeldung und E-Mail)
const KEYS_MAX = 120;
export const WATCH_LABEL = Object.fromEntries(WATCH_KINDS.map((x) => [x.k, x.label]));
/** Art der Mitteilung (firmpress.js) → Art des Alarms */
const FROM_PRESS = { strategy: 'strategy', ceo: 'ceo', phase: 'phase', guidance: 'guidance', activist: 'activist' };
const OWN_NOTICE = new Set(['strategy', 'ceo']);   // Halter bekommen das schon als Firmenmeldung (npcstrat.js)

export class WatchAlerts {
  constructor(g, sv = {}) {
    this.g = g;
    this.day = Number.isFinite(sv?.day) ? sv.day : null;
    /** pid → {n (Einzelhinweise), keys[], list[{sym, kind, title, live}], done} */
    this.per = new Map();
    for (const [pid, st] of Object.entries(sv?.per ?? {})) {
      if (!st || typeof st !== 'object') continue;
      this.per.set(pid, { n: Number(st.n) || 0, keys: Array.isArray(st.keys) ? st.keys.slice(-KEYS_MAX) : [], list: Array.isArray(st.list) ? st.list.slice(-LIST_MAX) : [], done: !!st.done });
    }
    /** schon gemeldete Einstiege von Aktivisten (über Tagesgrenzen hinweg) */
    this.seenAct = Array.isArray(sv?.seenAct) ? sv.seenAct.slice(-200) : [];
    this.stats = { signals: 0, sent: 0, bundled: 0, digests: 0, mails: 0, ...(sv?.stats ?? {}) };
  }

  get cfg() { return settings.game; }
  snapshot() { return { day: this.day, per: Object.fromEntries(this.per), seenAct: this.seenAct, stats: this.stats }; }

  #roll() {
    const d = this.g.day;
    if (this.day === d) return;
    this.day = d;
    this.per.clear();
    this.g.metaDirty = true;
  }
  #of(pid) {
    let st = this.per.get(pid);
    if (!st) { st = { n: 0, keys: [], list: [], done: false }; this.per.set(pid, st); }
    return st;
  }

  /**
   * Ereignis melden: alle Spieler, die den Wert halten oder beobachten und diese Art gewählt haben.
   * @param {string} sym @param {string} kind Schlüssel aus WATCH_KINDS @param {{title: string, text?: string, key?: string}} o
   * @returns {number} Zahl der Spieler, bei denen das Ereignis ankam (einzeln oder für die Sammelmeldung)
   */
  signal(sym, kind, o = {}) {
    try { return this.#signal(sym, kind, o); } catch (e) { console.warn('[watchlist-alarm]', e.message); return 0; }
  }

  #signal(sym, kind, o) {
    const g = this.g;
    if (this.cfg.watchAlerts === false || !WATCH_LABEL[kind]) return 0;
    const s = g.stocks?.get?.(sym);
    if (!s || !o.title) return 0;
    this.#roll();
    this.stats.signals++;
    const title = cleanText(o.title, 120);
    const text = cleanText(o.text ?? '', 380);
    const key = String(o.key ?? `${kind}|${sym}|${title}`).slice(0, 160);
    const cap = Math.max(1, Number(this.cfg.watchAlertsPerDay ?? 5) || 5);
    let hit = 0;
    for (const p of g.players?.values?.() ?? []) {
      if (p.rival || p.banned) continue;
      const held = (p.positions?.[sym]?.qty ?? 0) !== 0;
      const list = (p.watch ?? []).includes(sym);
      if (!held && !list) continue;
      if (OWN_NOTICE.has(kind) && !list && s.strat && !s.firm) continue;
      const pr = prefsOf(p);
      if (!watchWants(pr, kind, { held, list })) continue;
      const ch = route(pr, 'watch', { now: g.clock?.now?.() ?? Date.now(), tz: g.cfg?.timezone });
      if (!anyChannel(ch) && !(p.email && p.notify?.watch)) continue;
      const st = this.#of(p.id);
      if (st.keys.includes(key)) continue;
      st.keys.push(key);
      if (st.keys.length > KEYS_MAX) st.keys.splice(0, st.keys.length - KEYS_MAX);
      const item = { sym, kind, title };
      const rel = held ? 'in deinem Depot' : 'auf deiner Watchlist';
      if (pr.watch.mode !== 'daily' && st.n < cap && anyChannel(ch) && !st.done) {
        g.notify?.(p.id, { kind: 'watch', title, text: `${text ? `${text} ` : ''}(${sym} ${rel})`, action: { symbol: sym } });
        st.n++; item.live = true; this.stats.sent++;
      } else this.stats.bundled++;
      st.list.push(item);
      if (st.list.length > LIST_MAX) st.list.splice(0, st.list.length - LIST_MAX);
      hit++;
    }
    if (hit) g.metaDirty = true;
    return hit;
  }

  /** neue Mitteilung einer Computerfirma (firmpress.js): rec = gespeicherte Mitteilung, s = Aktie */
  onRelease(rec, s) {
    if (!rec || !s) return 0;
    if (rec.kind === 'shortreply') return 0;   // Stellungnahme zur Leerverkäufer-Studie: npcshort.js meldet die Studie selbst (Art shortreport)
    const kind = FROM_PRESS[rec.kind] ?? 'press';
    const head = kind === 'press' ? `${LEVELS[rec.lvl] ?? 'Mitteilung'}: ${rec.title}` : rec.title;
    const first = String(rec.paras?.[0] ?? '');
    const lead = first.length > 220 ? `${first.slice(0, 217).replace(/\s+\S*$/, '')} …` : first;
    const ar = rec.ar ? ` Analysten: ${rec.ar.house} – „${rec.ar.rating}“.` : '';
    return this.signal(s.symbol, kind, { title: head, text: `${lead}${ar}`, key: `fp|${rec.id}` });
  }

  /** Tageswechsel: Produkttermine am nächsten Handelstag, Aktivisten (falls ein Modul sie liefert) */
  newDay() {
    const g = this.g;
    this.#roll();
    if (this.cfg.watchAlerts === false) return;
    for (const x of g.npcProd?.pending ?? []) {
      if (!x?.symbol || x.day - g.day !== 1) continue;
      const s = g.stocks.get(x.symbol);
      if (!s || s.delisted) continue;
      const lbl = g.npcProd.view?.(x.symbol)?.pending?.find((y) => y.name === x.name && y.day === x.day)?.label ?? 'Produkttermin';
      const p = Number.isFinite(x.p) ? ` Erfolgschance ${Math.round(x.p * 100)} %.` : '';
      const key = `product|${x.symbol}|${x.day}|${x.name}`;
      // Hinweistext als Offline-Text (offtext watch.produkt), der feste Satz bleibt Rückfall
      const off = offRender(g, 'watch.produkt', { firma: s.name, label: lbl, produkt: x.name, chance: Number.isFinite(x.p) ? `${Math.round(x.p * 100)} %` : null }, { key })?.text;
      this.signal(x.symbol, 'product', { title: `${s.name}: ${lbl} „${x.name}“ am nächsten Handelstag`, text: off ?? `Der Termin steht im Kalender und auf der Wertpapierseite.${p}`, key });
    }
    this.#activists();
  }

  /** Aktivisten-Modul (optional): Einträge {symbol, day, investor|name, stakePct|pct}; gemeldet am Tag des Einstiegs */
  #activists() {
    const g = this.g;
    let list = [];
    try { list = g.npcActivist?.list?.() ?? g.npcActivist?.stakes ?? []; } catch { list = []; }
    if (!Array.isArray(list)) return;
    for (const a of list.slice(0, 200)) {
      const sym = a?.symbol ?? a?.sym;
      const day = a?.day ?? a?.since;
      if (!sym || !(day >= g.day - 1)) continue;
      const s = g.stocks.get(sym);
      if (!s) continue;
      const who = cleanText(a.investor ?? a.name ?? 'Ein aktivistischer Investor', 60);
      const pct = Number(a.stakePct ?? a.pct);
      const key = `activist|${sym}|${day}|${who}`;
      if (this.seenAct.includes(key)) continue;
      this.seenAct.push(key);
      if (this.seenAct.length > 200) this.seenAct.splice(0, this.seenAct.length - 200);
      const anteil = Number.isFinite(pct) ? `${pct.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %` : null;
      const off = offRender(g, 'watch.aktivist', { firma: s.name, investor: who, anteil }, { key })?.text;
      this.signal(sym, 'activist', { title: `${s.name}: ${who} steigt als Aktivist ein`, text: off ?? (anteil ? `Anteil ${anteil}.` : ''), key });
    }
  }

  /** Handelsschluss: Sammelmeldung für alles, was nicht einzeln kam, und höchstens eine E-Mail je Spieler */
  onClose() {
    const g = this.g;
    if (this.day !== g.day) return 0;
    try { this.#activists(); } catch { /* optional */ }
    let n = 0;
    for (const [pid, st] of this.per) {
      if (st.done || !st.list.length) continue;
      st.done = true;
      const p = g.players.get(pid);
      if (!p || p.banned || p.rival) continue;
      const rest = st.list.filter((x) => !x.live);
      const line = (arr) => arr.slice(0, 8).map((x) => `${x.sym}: ${x.title}`).join(' · ') + (arr.length > 8 ? ` · und ${arr.length - 8} weitere` : '');
      if (rest.length) {
        g.notify?.(pid, { kind: 'watch', title: `Watchlist & Depot: ${rest.length === 1 ? 'ein weiteres Ereignis' : `${rest.length} weitere Ereignisse`} heute`, text: line(rest), action: { view: 'termine' } });
        this.stats.digests++; n++;
      }
      if (p.email && p.notify?.watch) {
        try { mailNotify(p, 'watch', `Watchlist & Depot: ${st.list.length === 1 ? 'ein Firmenereignis' : `${st.list.length} Firmenereignisse`} heute`, line(st.list)); this.stats.mails++; } catch (e) { console.warn('[watchlist-alarm]', e.message); }
      }
    }
    g.metaDirty = true;
    return n;
  }

  /** Diagnose: Zähler, ohne Spieler und Texte */
  diagView() {
    let live = 0, rest = 0;
    for (const st of this.per.values()) for (const x of st.list) { if (x.live) live++; else rest++; }
    return { an: this.cfg.watchAlerts !== false, jeTag: Math.max(1, Number(this.cfg.watchAlertsPerDay ?? 5) || 5), tag: this.day, spielerHeute: this.per.size, heuteEinzeln: live, heuteGesammelt: rest, aktivistenModul: !!this.g.npcActivist, ...this.stats };
  }
}
