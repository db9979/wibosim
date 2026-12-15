// Diagnose-Mitschrift (g.diag): kleine Zähler, die der Diagnose-Export (diagnose.js) braucht und die es sonst nirgends
// gibt – Geldströme je Buchungsart, Handelsanteile und Slippage, Order-Ergebnisse mit Ablehnungsgrund, Nachrichten und
// ihre Wirkung (Stichprobe der letzten 200), Feed-Statistik, Kursursachen über die Saison, Client-Fehler,
// Antwortzeiten je Endpunkt, Spieltakt – und je Handelstag ein kleiner Schnappschuss (Verlauf der letzten 180 Tage)
// sowie eine Tageszeile in der Tabelle diag_days (diagseries.js: je Aktie Schluss, innerer Wert, Market-Maker-Bestand,
// Unterbrechungen, Schwankung, Umsatz; Nachrichtenbilanz nach Gruppen; Konjunktur; Kennzahlen). Beim Laden merkt
// sich die Mitschrift Version und Commit des Servers („diagVersions“), damit sich Brüche einer Version zuordnen lassen.
//
// Speichern sparsam (SD-Karte): Zähler gebündelt höchstens alle 5 Minuten (Meta-Eintrag „diag“), Stichprobe der
// Meldungen alle 15 Minuten („diagNews“), Tagesverlauf und Tageszeile nur beim Handelsschluss („diagHist“, diag_days). Nichts davon ist
// personenbezogen: Spieler erscheinen nur als Summen (Spieler/Rivale/Bot), Fehlermeldungen ohne Namen (der Export
// anonymisiert zusätzlich alles, was trotzdem durchrutscht).
import { KiSaver } from './kisave.js';
import { MONEY } from './invchecks.js';
import { VERSION } from './version.js';
import { buildDayRow, saveDay, kpis, newsGroup, causeBucket } from './diagseries.js';

export const HIST_DAYS = 180;
/** Versionsverlauf: so viele Versionswechsel und Starts bleiben */
export const VERSIONS_KEEP = 40;
export const STARTS_KEEP = 20;
export const NEWS_SAMPLE = 200;
const KEEP_SEASONS = 4;
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** Ursache einer Kursbewegung (causes.js) einer Gruppe zuordnen */
export function causeGroup(label) {
  const l = String(label ?? '');
  if (/^Nachricht/.test(l)) return 'nachrichten';
  if (/Quartalszahlen|Rating|Insolvenz|Ad-hoc|Kapitalerhöhung|Aktienrückkauf|Studienergebnis|Ausschüttung|Hauptversammlung|Beschlüsse|Aktiensplit|Zusammenlegung|Fusion|Abspaltung|Übernahme|Börsenrückzug|Squeeze|Lobby/.test(l)) return 'unternehmen';
  if (/Zentralbank|Zinssignal|Zinsentscheid|Konjunktur|Branchenausblick|Lieferkette|Konsumklima|Streik|Szenario|Abstimmung|Gesetz/.test(l)) return 'konjunktur';
  if (/Energielage|Rohstoffe|Erdgas|Weizen|Krypto/.test(l)) return 'rohstoffe';
  return 'sonstige';
}

/** Fehlertext ohne Zahlen, Kürzel und Namen in Anführungszeichen – damit gleiche Gründe zusammen zählen */
export const reasonKey = (msg) => String(msg ?? '').replace(/„[^“]*“|"[^"]*"/g, '…').replace(/\b[A-ZÄÖÜ0-9-]{2,}\b/g, 'X').replace(/[\d.,]+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 80);

const fresh = (season) => ({
  v: 1, season, since: Date.now(),
  cnt: {},            // Gruppe → Schlüssel → Anzahl (Saison)
  flows: {},          // Buchungsart → {n, plus, minus, fee} (Spieler) – Geldquellen und -senken
  flowsR: {},         // dasselbe für Rivalen
  trade: { vol: {}, auction: 0, evening: 0, weekend: 0, cont: 0, slip: { n: 0, sumBp: 0, maxBp: 0 }, pairs: {} },
  sym: {},            // Symbol → {tot, pl, rv, mm} Umsatz (Saison)
  causes: {},         // Symbol → Gruppe → Σ|log| (Saison)
  causeTot: {},       // Gruppe → Σ|log|
  news: { n: 0, real: 0, by: {}, src: {}, sent: {}, str: {}, sectors: {}, topics: {}, region: {}, moved: 0, damped: 0, capped: 0, followUp: 0, irrelevant: 0, impSum: 0, impMax: 0 },
  actions: {},        // Aktion → {ok, err, reasons: {grund: n}}
  orders: {},         // Ergebnis (filled/partial/open/rejected/verfallen) → n
  http: {},           // Route → {n, ms, max, e4, e5}
  clientErr: {},      // Signatur → {n, at, where}
  tick: { n: 0, sum: 0, max: 0 },
  lastHistDay: 0, idxStart: null,
  cur: freshCur(),    // Zähler des laufenden Handelstags für die Tageszeile (diag_days), übersteht einen Neustart
});
/** Tageszähler: halts Symbol → n, nb Gruppe → [Σ positive, Σ negative Log-Verschiebung], nn Gruppe → [Meldungen, negativ] */
const freshCur = () => ({ halts: {}, nb: {}, nn: {}, since: 0 });

export class DiagLog {
  constructor(g) {
    this.g = g;
    const store = g.store;
    this.saver = new KiSaver({ store, key: 'diag', snapshot: () => this.st, delayMs: 5 * 60_000, alive: () => g.diag === this });
    this.newsSaver = new KiSaver({ store, key: 'diagNews', snapshot: () => this.sample, delayMs: 15 * 60_000, alive: () => g.diag === this });
    const saved = this.saver.load();
    this.st = saved?.v === 1 ? { ...fresh(g.season?.n ?? 1), ...saved } : fresh(g.season?.n ?? 1);
    this.sample = this.newsSaver.load() ?? [];
    let h = null;
    try { h = store?.metaGet?.('diagHist'); } catch { h = null; }
    this.hist = Array.isArray(h?.days) ? h.days : [];
    this.seasons = Array.isArray(h?.seasons) ? h.seasons : [];
    this.feedStats = saved?.feeds ?? {};   // url → Statistik (NewsFeed meldet über feedStat)
    this.st.feeds = this.feedStats;
    this.day = { cnt: {}, flows: {}, tick: { n: 0, sum: 0, max: 0 }, vol: {}, news: 0, newsMoved: 0 };
    this.st.cur ??= freshCur();
    this.pend = [0, 0];   // Verschiebungen „Nachricht: …“ bis onNews die Meldung einer Gruppe zuordnet
    this.noteStart();
  }

  /** Versionsverlauf: Version und Commit dieses Prozesses mit Zeitpunkt und Spieltag (einmal je Prozessstart) */
  noteStart() {
    const store = this.g.store;
    if (!store?.metaGet || store.closed) return;
    let v = null;
    try { v = store.metaGet('diagVersions'); } catch { v = null; }
    const list = Array.isArray(v?.list) ? v.list : [], starts = Array.isArray(v?.starts) ? v.starts : [];
    if (starts.at(-1)?.p === VERSION.startedAt) return;   // dasselbe Spiel neu geladen (Wiederherstellung): kein neuer Start
    const now = Date.now(), day = this.g.day ?? null, season = this.g.season?.n ?? null;
    const last = list.at(-1);
    if (last && last.version === VERSION.version && last.build === VERSION.build) { last.starts = (last.starts ?? 1) + 1; last.lastTs = now; } else list.push({ version: VERSION.version, build: VERSION.build, ts: now, day, season, starts: 1, lastTs: now });
    starts.push({ p: VERSION.startedAt, ts: now, day, version: VERSION.version, build: VERSION.build });
    try { store.metaPut('diagVersions', { list: list.slice(-VERSIONS_KEEP), starts: starts.slice(-STARTS_KEEP) }); } catch (e) { console.warn('[diagnose] versionen', e.message); }
  }

  /** Versionsverlauf lesen (Export) */
  versions() {
    try { return this.g.store?.metaGet?.('diagVersions') ?? null; } catch { return null; }
  }

  /** jede Verschiebung des inneren Werts mit Ursache (causes.js record): Nachrichtenbilanz des Tags */
  onCause(s, label, lr) {
    if (!s || s.kind !== 'stock' || !Number.isFinite(lr) || lr === 0) return;
    if (/^Nachricht/.test(label)) { this.pend[lr > 0 ? 0 : 1] += lr; return; }
    const b = (this.st.cur.nb[causeBucket(causeGroup(label))] ??= [0, 0]);
    b[lr > 0 ? 0 : 1] += lr;
  }

  #bump(obj, key, n = 1) { obj[key] = (obj[key] ?? 0) + n; }
  #mark() { this.saver.mark(); }

  /** freie Zählung: Gruppe/Schlüssel (Saison und Tag) */
  count(group, key, n = 1) {
    if (!(n > 0)) return;
    this.#bump((this.st.cnt[group] ??= {}), key, n);
    this.#bump((this.day.cnt[group] ??= {}), key, n);
    this.#mark();
  }

  #who(acc) {
    if (!acc) return 'bot';
    const p = this.g.players.get(this.g.ownerOf?.(acc) ?? acc.id);
    return p?.rival ? 'rivale' : 'spieler';
  }

  /** jede Buchung (game.recordFill): Geldwirkung je Art, getrennt nach Spielern und Rivalen */
  onFill(f) {
    const kind = f.kind ?? 'trade';
    const p = this.g.players.get(f.owner);
    const tgt = p?.rival ? this.st.flowsR : this.st.flows;
    const rule = MONEY[kind];
    let v = 0;
    try { v = rule ? Number(rule(f)) || 0 : 0; } catch { v = 0; }
    const e = (tgt[kind] ??= { n: 0, plus: 0, minus: 0, fee: 0 });
    e.n++; if (v > 0) e.plus += v; else e.minus += v; e.fee += Number(f.fee) || 0;
    if (!p?.rival) { const d = (this.day.flows[kind] ??= { n: 0, net: 0 }); d.n++; d.net += v; }
    this.#mark();
  }

  /** jede Ausführung im Orderbuch (exchange.js #settle) */
  onTrade(s, t, buyer, seller) {
    const notional = t.qty * t.price;
    const T = this.st.trade;
    const side = (acc, id) => (acc ? this.#who(acc) : String(id).startsWith('bot:mm') ? 'mm' : 'bot');
    const b = side(buyer, t.buyerId), sl = side(seller, t.sellerId);
    this.#bump(T.vol, b, notional); this.#bump(T.vol, sl, notional);
    this.#bump(this.day.vol, b, notional); this.#bump(this.day.vol, sl, notional);
    if (t.auction) T.auction += notional; else if (t.evening) { if (this.g.market?.after === 'weekend') T.weekend += notional; else T.evening += notional; } else T.cont += notional;
    const sy = (this.st.sym[s.symbol] ??= { tot: 0, pl: 0, rv: 0, mm: 0 });
    sy.tot += 2 * notional;
    for (const w of [b, sl]) { if (w === 'spieler') sy.pl += notional; else if (w === 'rivale') sy.rv += notional; else if (w === 'mm') sy.mm += notional; }
    // Slippage der Spieler-Aggressoren gegen die Mitte vor dem Geschäft (nur fortlaufender Handel)
    const aggr = t.aggressor === 'buy' ? b : sl;
    const mid = s.midBefore ?? null;
    if (!t.auction && !t.evening && aggr === 'spieler' && mid > 0) {
      const bp = Math.abs(t.price / mid - 1) * 1e4;
      T.slip.n++; T.slip.sumBp += bp; T.slip.maxBp = Math.max(T.slip.maxBp, bp);
    }
    // Handel zwischen denselben Spielerpaaren (anonym gezählt, Paare nur als Zahl)
    if (b === 'spieler' && sl === 'spieler') {
      const x = this.g.ownerOf(buyer), y = this.g.ownerOf(seller);
      if (x !== y) { const k = x < y ? `${x}|${y}` : `${y}|${x}`; this.#bump(T.pairs, k, 1); }
    }
    this.#mark();
  }

  /** Ergebnis einer Spieler-Aktion (server/actions.js runAction) */
  onAction(name, err, result) {
    const a = (this.st.actions[name] ??= { ok: 0, err: 0, reasons: {} });
    if (err) {
      a.err++;
      const k = reasonKey(err.message ?? err);
      if (a.reasons[k] !== undefined || Object.keys(a.reasons).length < 15) this.#bump(a.reasons, k);
      if (name === 'order') this.#bump(this.st.orders, 'abgelehnt');
    } else {
      a.ok++;
      if (name === 'order') {
        const o = result?.order ?? {};
        const st = o.status === 'filled' ? 'ausgefuehrt' : o.filled > 0 ? 'teilweise' : o.status === 'cancelled' || o.status === 'expired' ? 'verworfen' : o.status === 'pending' || o.cond ? 'bedingt' : 'offen';
        this.#bump(this.st.orders, st);
        this.#bump(this.st.orders, `typ:${String(o.type ?? 'limit').slice(0, 12)}`);
      }
    }
    this.#mark();
  }

  /** jede Meldung (game.addNews), nach der Wirkung */
  onNews(n) {
    const N = this.st.news, a = n.analysis ?? {};
    N.n++; this.day.news++;
    // Tageszeile: Meldungen und Kurswirkung je Gruppe, Volatilitätsunterbrechungen je Wert
    const C = this.st.cur, grp = newsGroup(n);
    const nn = (C.nn[grp] ??= [0, 0]);
    nn[0]++; if ((Number(n.sentiment) || 0) < -0.1) nn[1]++;
    if (this.pend[0] || this.pend[1]) { const b = (C.nb[grp] ??= [0, 0]); b[0] += this.pend[0]; b[1] += this.pend[1]; this.pend = [0, 0]; }
    if (String(n.id ?? '').startsWith('halt-') && n.symbol) C.halts[n.symbol] = (C.halts[n.symbol] ?? 0) + 1;
    if (n.real) N.real++;
    const id = String(n.id ?? '');
    const by = n.real ? (a.by ?? 'regeln') : id.startsWith('pm-') || id.startsWith('firmz-') ? 'presse' : id.startsWith('halt-') ? 'boerse' : 'simuliert';
    this.#bump(N.by, by);
    if (n.real) this.#bump(N.src, String(n.source ?? '?').slice(0, 60));
    const sent = Number(n.sentiment) || 0;
    this.#bump(N.sent, sent > 0.5 ? 'stark+' : sent > 0.1 ? 'positiv' : sent < -0.5 ? 'stark-' : sent < -0.1 ? 'negativ' : 'neutral');
    const str = Number(a.strength ?? 0.6);
    this.#bump(N.str, str >= 0.8 ? 'hoch' : str >= 0.5 ? 'mittel' : 'niedrig');
    for (const s of n.sectors ?? []) this.#bump(N.sectors, s);
    for (const t of Object.keys(a.topics ?? {})) this.#bump(N.topics, t);
    if (n.real && a.region) this.#bump((N.region ??= {}), `${a.region}${(a.home ?? 1) < 1 ? '-abgeschwaecht' : ''}`);
    if (n.real && a.regionBy) this.#bump((N.regionBy ??= {}), String(a.regionBy).slice(0, 12));
    if (a.relevant === false) N.irrelevant++;
    if (a.followUp) N.followUp++;
    if (a.damp && a.damp.min < 1) N.damped++;
    if (a.damp && a.damp.min <= 0.35) N.capped++;
    // angewandte Wirkung: Verschiebung des inneren Werts je betroffenem Wert (causes.js, Ursache „Nachricht: …“)
    const aff = [].concat(n.affected ?? []);
    let sum = 0, max = 0;
    const label = `Nachricht: ${n.title}`.slice(0, 140);
    for (const sym of aff) {
      const list = this.g.causes?.state?.bySym?.[sym] ?? [];
      const it = list[list.length - 1]?.items?.[label];
      const pct = it ? Math.abs(Math.exp(it.lr) - 1) * 100 : 0;
      sum += pct; max = Math.max(max, pct);
    }
    if (aff.length) { N.moved++; this.day.newsMoved++; N.impSum += sum / aff.length; N.impMax = Math.max(N.impMax, max); }
    const own = by === 'presse';   // Pressemitteilungen/Börsenzeitung der Spielerfirmen: Spielertext nicht übernehmen
    this.sample.unshift({
      ts: n.ts ?? Date.now(), day: this.g.day, by, real: !!n.real, src: n.real ? String(n.source ?? '').slice(0, 60) : null,
      title: own ? null : String(n.title ?? '').slice(0, 200), sent: r2(sent), str: r2(str), sectors: (n.sectors ?? []).slice(0, 6),
      topics: Object.fromEntries(Object.entries(a.topics ?? {}).map(([k, v]) => [k, r2(v)])), reasons: own ? [] : (a.reasons ?? []).slice(0, 3).map((x) => String(x).slice(0, 120)),
      relevant: a.relevant !== false, region: a.region ?? null, regionBy: a.regionBy ?? null, home: a.home ?? null, followUp: !!a.followUp, damp: a.damp?.min ?? null, affected: aff.length, impAvgPct: aff.length ? r2(sum / aff.length) : 0, impMaxPct: r2(max),
    });
    if (this.sample.length > NEWS_SAMPLE) this.sample.length = NEWS_SAMPLE;
    this.newsSaver.mark();
    this.#mark();
  }

  /** Feed-Abruf (news.js NewsFeed): Erfolg/Fehler, Einträge, Dubletten, Verzögerung */
  feedStat(url, r) {
    const f = (this.feedStats[url] ??= { polls: 0, ok: 0, fail: 0, errKinds: {}, items: 0, fresh: 0, dup: 0, overflow: 0, delaySum: 0, delayN: 0, lastAt: 0, lastOkAt: 0, lastFreshAt: 0, lastErr: null, failStreak: 0 });
    f.polls++; f.lastAt = Date.now();
    if (r.ok) {
      f.ok++; f.failStreak = 0; f.lastOkAt = f.lastAt;
      f.items += r.items ?? 0; f.fresh += r.fresh ?? 0; f.dup += r.dup ?? 0; f.overflow += r.overflow ?? 0;
      if (r.fresh) f.lastFreshAt = f.lastAt;
      if (r.delayN) { f.delaySum += r.delaySum; f.delayN += r.delayN; }
    } else {
      f.fail++; f.failStreak++; f.lastErr = String(r.error ?? '').slice(0, 120);
      this.#bump(f.errKinds, String(r.kind ?? 'error').slice(0, 20));
    }
    this.#mark();
  }

  /** Spieltakt-Dauer */
  onTick(dt) {
    for (const t of [this.st.tick, this.day.tick]) { t.n++; t.sum += dt; if (dt > t.max) t.max = dt; }
  }

  /** Antwortzeit einer HTTP-Anfrage (Route-Muster, nicht die Adresse mit IDs) */
  onHttp(route, ms, status) {
    if (!this.st.http[route] && Object.keys(this.st.http).length >= 300) return;
    const h = (this.st.http[route] ??= { n: 0, ms: 0, max: 0, e4: 0, e5: 0 });
    h.n++; h.ms += ms; if (ms > h.max) h.max = ms;
    if (status >= 500) h.e5++; else if (status >= 400) h.e4++;
  }

  /** Browser-Fehler (window.onerror/unhandledrejection, gedrosselt) */
  clientError(msg, where) {
    const sig = reasonKey(msg).slice(0, 100) || '?';
    const e = this.st.clientErr[sig] ?? (Object.keys(this.st.clientErr).length < 60 ? (this.st.clientErr[sig] = { n: 0, at: 0, where: null }) : null);
    if (!e) { this.count('client', 'verworfen'); return; }
    e.n++; e.at = Date.now(); e.where = String(where ?? '').replace(/https?:\/\/[^/\s]+/g, '').slice(0, 80) || null;
    this.#mark();
  }

  /** Kursursachen des Tages (causes.js) in die Saison-Zerlegung übernehmen; Rest = Handel & Rauschen */
  #causesOfDay() {
    const g = this.g, day = g.day;
    for (const s of g.stocks.values()) {
      if (s.delisted || s.kind !== 'stock' || !(s.prevClose > 0) || !(s.close > 0)) continue;
      const move = Math.abs(Math.log(s.close / s.prevClose));
      const d = (g.causes?.state?.bySym?.[s.symbol] ?? []).find((x) => x.day === day);
      const acc = (this.st.causes[s.symbol] ??= {});
      let expl = 0;
      for (const [label, it] of Object.entries(d?.items ?? {})) {
        const grp = causeGroup(label), v = Math.abs(it.lr);
        acc[grp] = (acc[grp] ?? 0) + v; this.#bump(this.st.causeTot, grp, v); expl += v;
      }
      const rest = Math.max(0, move - expl);
      acc.handel = (acc.handel ?? 0) + rest; this.#bump(this.st.causeTot, 'handel', rest);
      acc.move = (acc.move ?? 0) + move;
    }
  }

  /** Handelsschluss: Kursursachen, Tagesschnappschuss (rollierend), Speichern */
  dayClose(extra = {}) {
    const g = this.g;
    if (this.st.lastHistDay === g.day) return null;
    try { this.#causesOfDay(); } catch (e) { console.warn('[diagnose] kursursachen', e.message); }
    const idx = g.index?.()?.value ?? null;
    if (this.st.idxStart === null && idx) this.st.idxStart = idx;
    const m = g.econ?.publicMacro?.() ?? {};
    const humans = [...g.players.values()].filter((p) => !p.rival && !p.banned);
    const now = Date.now();
    const rets = humans.filter((p) => (p.trades ?? 0) > 0).map((p) => g.equity(p) / (g.cfg.startCash || 1) - 1).sort((a, b) => a - b);
    const q = (arr, x) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(x * arr.length))] : null);
    const snap = {
      day: g.day, ts: now, season: g.season?.n ?? null, idx: idx ? r2(idx) : null,
      macro: { gdp: m.gdp ?? m.gdpGrowth ?? null, inf: m.inflation ?? null, rate: m.rate ?? m.policyRate ?? null, unemp: m.unemployment ?? null },
      players: humans.length, active1: humans.filter((p) => now - (p.lastSeen ?? 0) < 86_400_000).length, traders: rets.length,
      ret: { p10: rets.length ? r4(q(rets, 0.1)) : null, p50: rets.length ? r4(q(rets, 0.5)) : null, p90: rets.length ? r4(q(rets, 0.9)) : null },
      vol: Object.fromEntries(Object.entries(this.day.vol).map(([k, v]) => [k, Math.round(v)])),
      flows: Object.fromEntries(Object.entries(this.day.flows).map(([k, v]) => [k, { n: v.n, net: Math.round(v.net) }])),
      cnt: this.day.cnt, news: this.day.news, newsMoved: this.day.newsMoved,
      tick: this.day.tick.n ? { mean: r2(this.day.tick.sum / this.day.tick.n), max: r2(this.day.tick.max) } : null,
      ...extra,
    };
    this.hist.push(snap);
    if (this.hist.length > HIST_DAYS) this.hist.splice(0, this.hist.length - HIST_DAYS);
    try { this.#seriesRow(); } catch (e) { console.warn('[diagnose] tagesreihe', e.message); }
    this.day = { cnt: {}, flows: {}, tick: { n: 0, sum: 0, max: 0 }, vol: {}, news: 0, newsMoved: 0 };
    this.st.lastHistDay = g.day;
    this.saveHist();
    this.saver.mark(); this.saver.saveNow(); this.newsSaver.saveNow();
    return snap;
  }

  /** Tageszeile (diagseries.js) in diag_days schreiben, Tageszähler neu */
  #seriesRow() {
    const g = this.g, C = this.st.cur;
    const now = g.clock?.now?.() ?? Date.now();
    if (this.pend[0] || this.pend[1]) { const b = (C.nb.sonstige ??= [0, 0]); b[0] += this.pend[0]; b[1] += this.pend[1]; this.pend = [0, 0]; }
    let kpi = null;
    try { const r = kpis({ g, now }); kpi = { v: r.k, sf: Math.round(r.seasonFrac * 1000) / 1000 }; } catch (e) { console.warn('[diagnose] kennzahlen', e.message); }
    saveDay(g, buildDayRow(g, C, { now, since: g.market?.openedAt || C.since || 0, kpi }));
    this.st.cur = { ...freshCur(), since: now };
  }

  saveHist() {
    try { if (!this.g.store?.closed) this.g.store?.metaPut?.('diagHist', { days: this.hist, seasons: this.seasons }); } catch (e) { console.warn('[diagnose] verlauf', e.message); }
  }

  /** Saisonwechsel: Kurzfassung der alten Saison merken, Saisonzähler neu */
  onSeason(summary = {}) {
    const old = this.st;
    this.seasons.unshift({ season: old.season, since: old.since, until: Date.now(), idxStart: old.idxStart, idxEnd: this.g.index?.()?.value ?? null, cnt: old.cnt, flows: old.flows, orders: old.orders, news: { n: old.news.n, moved: old.news.moved }, ...summary });
    this.seasons.length = Math.min(this.seasons.length, KEEP_SEASONS);
    this.st = { ...fresh(this.g.season?.n ?? old.season + 1), feeds: this.feedStats, http: old.http, clientErr: old.clientErr, tick: old.tick, cur: old.cur ?? freshCur() };
    this.st.idxStart = this.g.index?.()?.value ?? null;
    this.saveHist();
    this.saver.mark();
  }

  saveNow() { this.saver.saveNow(); this.newsSaver.saveNow(); }
}
