// Directors' Dealings der Computerfirmen (NPC-Aktien, nicht Spielerfirmen). BALANCING.md Abschnitt 51.
//
// Der Vorstand (Vorstandsvorsitz aus npcstrat.js, dazu ein erfundener Finanzvorstand) und ein Mitglied des Aufsichtsrats
// kaufen oder verkaufen gelegentlich Aktien der eigenen Firma. Jedes Geschäft wird veröffentlicht: Meldung (Stimmung 0,
// ohne Nachrichtenwirkung), Tabelle auf der Aktienseite und im Firmenporträt, Watchlist-Alarm „dealings“.
//
// - Handelssperre vor den Zahlen: in den letzten npcDealsBlackout Handelstagen vor dem Berichtstag (höchstens ein halbes
//   Quartal) gibt es keine Geschäfte.
// - Signal: Ein Kauf ist mäßig informativ. Der Vorstand kennt den inneren Wert (s.fv) und eine verborgene Schieflage der
//   nächsten Quartale (s.fund.tilt, npcshort.js). Mit npcDealsAcc % (Vorgabe 62) liegt seine Richtung richtig.
//   Verkäufe sind überwiegend Rauschen (Streuung des Vermögens, Steuern, Hauskauf) – ein Teil ist informiert.
//   Nach einem Kauf folgt manchmal ein zweites Vorstandsmitglied (Häufung, „Cluster“): nach einem richtigen Kauf mit 50 %,
//   nach einem falschen mit 15 % – eine Häufung ist damit deutlich verlässlicher (rund 85 %).
// - Kein Handel im Orderbuch: Die Geschäfte werden nur veröffentlicht. Der Markt reagiert mit einem kleinen Stoß auf den
//   fairen Kurs (econ.shiftFair, eigene Ursache „Directors' Dealings“): Kauf +npcDealsNudge %, Häufung das 1,5-Fache,
//   Verkauf ein Drittel davon nach unten; je Firma und Quartal höchstens npcDealsNudgeCap % in Summe. Der Stoß ist
//   vorübergehend – der Kurs kehrt wie immer zum inneren Wert zurück.
//
// Zufall: nur Hash (Salz, Kürzel, Tag) – die Folge von Math.random bleibt unverändert.
// Speicherung: meta.npcDeals {salt, list[] (neueste zuerst), pend[] (Folgekäufe), nudge {sym: {q, sum}}, stats}.
import { hashUnit } from './margins.js';
import { clamp, r2 } from './util.js';

export const ROLES = { ceo: 'Vorstandsvorsitz', cfo: 'Finanzvorstand', board: 'Aufsichtsrat' };
/** Gründe für Verkäufe ohne Information (öffentlich in der Meldung) */
export const SELL_WHY = ['Streuung des privaten Vermögens', 'Steuerzahlung', 'Kauf einer Immobilie', 'Regelung eines Nachlasses', 'Ausübung von Aktienoptionen', 'ohne Angabe von Gründen'];
// erfundene Namen (keine echten Personen)
const FIRST = ['Annelie', 'Bertram', 'Cordula', 'Detlef', 'Eske', 'Frauke', 'Gernot', 'Hedda', 'Ingmar', 'Jutta', 'Kilian', 'Lorna', 'Magnus', 'Nele', 'Oswin', 'Petra', 'Quirin', 'Rieke', 'Silas', 'Thea'];
const LAST = ['Amelung', 'Bödeker', 'Christiansen-Hoop', 'Deppermann', 'Eilers-Kamp', 'Fockenbrock', 'Gerdemann', 'Hasselhorst', 'Iwersen', 'Janßen-Ulm', 'Kordewan', 'Lütjeharms', 'Meinertz', 'Nordhues', 'Ohlrogge', 'Pötschke', 'Rademaker', 'Stuckenbrok', 'Tönjes', 'Vierkötter'];
const LIST_MAX = 300, PER_SYM_VIEW = 12;   // früher 400 (Meta-Stand im Langlauf)
const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund && s.last > 0 && s.shares > 0;
const nf = (x, d = 2) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export class NpcDeals {
  constructor(g, saved) {
    this.g = g;
    const sv = saved && typeof saved === 'object' ? saved : {};
    this.salt = Number.isFinite(sv.salt) ? sv.salt : Math.floor(hashUnit(`npcdeals|${g?.season?.startedAt ?? 0}|${g?.day ?? 0}`) * 1e9);
    this.list = Array.isArray(sv.list) ? sv.list.filter((x) => x && typeof x.sym === 'string').slice(0, LIST_MAX) : [];
    this.pend = Array.isArray(sv.pend) ? sv.pend.filter((x) => x && typeof x.sym === 'string') : [];
    this.nudge = sv.nudge && typeof sv.nudge === 'object' ? sv.nudge : {};
    this.stats = { buy: 0, sell: 0, cluster: 0, informed: 0, right: 0, blocked: 0, ...(sv.stats ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { salt: this.salt, list: this.list.slice(0, LIST_MAX), pend: this.pend, nudge: this.nudge, stats: this.stats }; }
  on() { return this.cfg.npcDeals !== false; }
  qDays() { return Math.max(2, Number(this.cfg.quarterDays) || 63); }
  #num(k, d, lo, hi) { const v = Number(this.cfg[k]); return clamp(Number.isFinite(v) ? v : d, lo, hi); }
  #h(s, tag) { return hashUnit(`${this.salt}|${s.symbol}|${this.g.day}|${tag}`); }

  /** Handelssperre vor den Zahlen (Handelstage), höchstens ein halbes Quartal */
  blackoutDays() { return Math.min(Math.round(this.#num('npcDealsBlackout', 10, 0, 63)), Math.floor(this.qDays() / 2)); }
  /** liegt die Aktie heute in der Handelssperre? (auch am Berichtstag selbst) */
  inBlackout(s, day = this.g.day) {
    const ne = s?.fund?.nextEarningsDay;
    if (!Number.isFinite(ne)) return false;
    const left = ne - day;
    return left <= this.blackoutDays() || left >= this.qDays();
  }

  /** Vorstand und Aufsichtsrat einer Firma (fest je Firma; der Vorstandsvorsitz kommt aus npcstrat.js) */
  boardOf(s) {
    const nm = (k) => {
      const h = `${this.salt}|${s.symbol}|board|${k}`;
      return `${FIRST[Math.floor(hashUnit(`${h}|v`) * FIRST.length)]} ${LAST[Math.floor(hashUnit(`${h}|n`) * LAST.length)]}`;
    };
    const ceo = s.strat?.ceo?.name ?? nm('ceo');
    let cfo = nm('cfo'), board = nm('board');
    if (cfo === ceo) cfo = nm('cfo2');
    if (board === ceo || board === cfo) board = nm('board2');
    return [{ key: 'ceo', name: ceo, role: ROLES.ceo }, { key: 'cfo', name: cfo, role: ROLES.cfo }, { key: 'board', name: board, role: ROLES.board }];
  }

  /** was der Vorstand weiß (log.): Abstand des inneren Werts zum Kurs und verborgene Schieflage der nächsten Quartale */
  edge(s) {
    const gap = s.fv > 0 && s.last > 0 ? Math.log(s.fv / s.last) : 0;
    return gap + 2 * (Number.isFinite(s.fund?.tilt?.v) ? s.fund.tilt.v : 0);
  }

  // ---------------------------------------------------------------- Takt (Vorbörse, nach den Zahlen des Tages)
  newDay() {
    const g = this.g;
    if (!this.on()) { if (this.pend.length) { this.pend = []; g.metaDirty = true; } return; }
    // fällige Folgekäufe (Häufung)
    for (const x of [...this.pend]) {
      if (x.day > g.day) continue;
      this.pend = this.pend.filter((y) => y !== x);
      const s = g.stocks.get(x.sym);
      if (!isNpc(s) || this.inBlackout(s)) { this.stats.blocked++; continue; }
      this.#deal(s, { who: x.who, side: 'buy', follow: x.first, k: x.k });
    }
    const perQ = this.#num('npcDealsPerQ', 0.8, 0, 10);
    if (!(perQ > 0)) return;
    const p = perQ / Math.max(1, this.qDays() - this.blackoutDays());
    for (const s of g.stocks.values()) {
      if (!isNpc(s) || this.inBlackout(s)) continue;
      if (this.#h(s, 'ev') >= p) continue;
      try { this.#draw(s); } catch (e) { console.warn('[directors-dealings]', e.message); }
    }
  }

  /** ein Geschäft auswürfeln (Hash): Rauschverkauf oder informierte Richtung */
  #draw(s) {
    const acc = this.#num('npcDealsAcc', 62, 50, 100) / 100;
    const noise = this.#num('npcDealsNoiseSell', 45, 0, 100) / 100;
    const board = this.boardOf(s);
    const who = board[Math.floor(this.#h(s, 'who') * board.length)].key;
    if (this.#h(s, 'noise') < noise) return this.#deal(s, { who, side: 'sell', reason: SELL_WHY[Math.floor(this.#h(s, 'why') * SELL_WHY.length)], k: { inf: false } });
    const up = this.edge(s) > 0;
    const ok = this.#h(s, 'acc') < acc;
    const buy = ok ? up : !up;
    const rec = this.#deal(s, { who, side: buy ? 'buy' : 'sell', reason: buy ? null : SELL_WHY[Math.floor(this.#h(s, 'why2') * (SELL_WHY.length - 1))], k: { inf: true, ok } });
    // Häufung: ein zweites Mitglied kauft nach – nach einem richtigen Kauf öfter
    if (rec && buy && this.#h(s, 'cl') < (ok ? 0.5 : 0.15)) {
      const others = board.filter((b) => b.key !== who);
      const o = others[Math.floor(this.#h(s, 'clw') * others.length)];
      this.pend.push({ sym: s.symbol, day: this.g.day + 1 + Math.floor(this.#h(s, 'cld') * 4), who: o.key, first: rec.id, k: { inf: true, ok } });
    }
    return rec;
  }

  /** Geschäft veröffentlichen: Eintrag, Meldung, Alarm, kleiner Stoß auf den fairen Kurs */
  #deal(s, { who, side, reason = null, follow = null, k = {} }) {
    const g = this.g;
    const m = this.boardOf(s).find((b) => b.key === who) ?? this.boardOf(s)[0];
    const mcap = s.last * s.shares;
    const val = clamp(mcap * (0.00004 + 0.00016 * this.#h(s, `val|${who}`)), 20_000, 3_000_000) * (side === 'buy' && follow ? 1.2 : 1);
    const qty = Math.max(10, Math.round(val / s.last / 10) * 10);
    const first = follow ? this.list.find((x) => x.id === follow) : null;
    const rec = {
      id: `dd-${s.symbol}-${g.day}-${who}`, sym: s.symbol, name: s.name, day: g.day, ts: g.clock?.now?.() ?? Date.now(),
      who: m.name, role: m.role, side, qty, price: r2(s.last), value: Math.round(qty * s.last), ...(reason ? { reason } : {}),
      ...(first ? { cluster: true } : {}), k: { ...k, edge: r2(this.edge(s) * 1e4) / 1e4 },
    };
    if (this.list.some((x) => x.id === rec.id)) return null;
    if (first) first.cluster = true;
    this.list.unshift(rec);
    if (this.list.length > LIST_MAX) this.list.length = LIST_MAX;
    this.stats[side]++;
    if (first) this.stats.cluster++;
    if (k.inf) { this.stats.informed++; if (k.ok) this.stats.right++; }
    const verb = side === 'buy' ? 'kauft' : 'verkauft';
    const title = `Directors' Dealings: ${m.name} (${m.role}) ${verb} ${nf(qty, 0)} ${s.symbol}-Aktien zu ${nf(rec.price)} €${first ? ' – zweiter Insiderkauf binnen weniger Tage' : ''}`;
    const nid = `dd-${g.day}-${s.symbol}-${who}`;
    rec.news = nid;
    g.addNews?.({ id: nid, title, source: 'Meldung nach Marktmissbrauchsrecht', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: rec.ts, dd: rec.id }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    if (first) g.chronicle?.add?.(s.symbol, { kind: 'insider', title: 'Häufung von Insiderkäufen', text: `${first.who} und ${m.name} haben binnen weniger Tage Aktien gekauft.` });
    try { g.watchAlerts?.signal(s.symbol, 'dealings', { title, text: side === 'buy' ? 'Insiderkäufe sind ein schwaches Signal – Häufungen mehrerer Vorstände sind aussagekräftiger.' : `Grund: ${reason ?? 'ohne Angabe'}. Verkäufe von Insidern haben oft private Gründe.`, key: `dd|${rec.id}` }); } catch (e) { console.warn('[watchlist-alarm]', e.message); }
    this.#nudge(s, side, !!first);
    g.metaDirty = true;
    return rec;
  }

  /** kleiner Stoß auf den fairen Kurs (eigene Ursache), je Firma und Quartal gedeckelt */
  #nudge(s, side, cluster) {
    const e = this.g.econ;
    const base = this.#num('npcDealsNudge', 0.3, 0, 3) / 100;
    if (!(base > 0) || !e?.shiftFair) return;
    const capQ = this.#num('npcDealsNudgeCap', 1, 0, 5) / 100;
    const q = String(s.fund?.nextEarningsDay ?? 0);
    const st = this.nudge[s.symbol]?.q === q ? this.nudge[s.symbol] : (this.nudge[s.symbol] = { q, sum: 0 });
    let x = side === 'buy' ? base * (cluster ? 1.5 : 1) : -base / 3;
    x = clamp(x, -capQ - st.sum, capQ - st.sum);
    if (Math.abs(x) < 1e-5) return;
    st.sum = r2((st.sum + x) * 1e4) / 1e4;
    const label = `Directors' Dealings: ${side === 'buy' ? (cluster ? 'Häufung von Insiderkäufen' : 'Insiderkauf') : 'Insiderverkauf'}`;
    const c = this.g.causes;
    if (c?.with) c.with(label, () => e.shiftFair(s, 1 + x)); else e.shiftFair(s, 1 + x);
  }

  // ---------------------------------------------------------------- Ansichten
  /** öffentliche Form (ohne verborgene Felder) */
  pub(x) {
    return { id: x.id, symbol: x.sym, day: x.day, ts: x.ts, who: x.who, role: x.role, side: x.side, qty: x.qty, price: x.price, value: x.value, reason: x.reason ?? null, cluster: !!x.cluster, newsId: x.news ?? null };
  }
  /** Tabelle für Aktienseite und Porträt */
  view(sym, max = PER_SYM_VIEW) {
    const s = this.g.stocks.get(sym);
    if (!s || s.kind !== 'stock' || s.firm) return null;
    const rows = this.list.filter((x) => x.sym === sym).slice(0, max).map((x) => this.pub(x));
    const ne = s.fund?.nextEarningsDay;
    const blk = this.blackoutDays();
    return {
      on: this.on(), rows, blackoutDays: blk, inBlackout: this.on() && !s.delisted && this.inBlackout(s),
      blackoutFrom: Number.isFinite(ne) ? ne - blk : null, board: this.boardOf(s).map((b) => ({ name: b.name, role: b.role })),
    };
  }
  /** jüngste Geschäfte im ganzen Markt */
  recent(max = 20) { return this.list.slice(0, max).map((x) => this.pub(x)); }
  /** Diagnose: Zähler, Trefferquote der informierten Geschäfte, offene Folgekäufe (ohne Namen) */
  diag() {
    const inf = this.stats.informed || 0;
    return { an: this.on(), imArchiv: this.list.length, offeneFolgekaeufe: this.pend.length, sperreTage: this.blackoutDays(), ...this.stats, trefferquote: inf ? r2(this.stats.right / inf) : null };
  }
}
