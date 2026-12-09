// Aktivistische Großaktionäre bei NPC-Firmen (BALANCING.md Abschnitt 45). Erfundene Beteiligungsfonds steigen selten
// (Erwartungswert npcActPerYear je Spieljahr im ganzen Markt, höchstens npcActMax gleichzeitig) bei schwachen oder
// günstig bewerteten Firmen ein (Übernahmeneigung, schwache Quartale, Abschlag zum inneren Wert, Lebenszyklus aus
// npcstrat.js), melden einen Anteil von npcActStakeMin bis npcActStakeMax % und verlangen einen Umbau oder mehr
// Dividende – nur, wenn die verlangte Strategie nach npcstrat.fitOf zur Lage passt (Passung mindestens 0,3 und höchstens
// 0,1 schlechter als die laufende; ob sie besser passt, entscheiden die Fonds auf der Hauptversammlung).
//
// Ablauf:
//  1. Einstieg: Meldung, Ad-hoc-Mitteilung der Firma, Chronik, Hinweis an die Aktionäre unter den Spielern; einmalige
//     Kursreaktion über den inneren Wert (econ.shiftFair, eigene Ursache „Aktivist steigt ein“, npcActPriceReact %).
//     Im Orderbuch ändert sich nichts: der Anteil ist eine Angabe, keine Order.
//  2. Weg über die Hauptversammlung (diese Saison noch keine): Mit der Einladung stellt der Fonds den Gegenantrag
//     „Strategiewechsel“ (agmsocial.fileFundCounter); sein Anteil stimmt mit Ja (npcActVoteK × Anteil als Anteil der
//     Fondsstimmen), Spieler schließen sich mit ihren Stimmen an oder stimmen dagegen. Angenommen → der Vorstand wechselt
//     (npcstrat.onAgmStrategy).
//  3. Weg über Druck (Hauptversammlung schon gelaufen oder kein Antrag möglich): nach npcActPressureQ Quartalen gibt der
//     Vorstand mit npcActPressureChance % nach (npcstrat.request, mit Sperrfrist) – seltener als auf der Versammlung.
//  4. Erfolg: einmalig innerer Wert × (1 + npcActWinReact %). Ausstieg: npcActExitDays Handelstage nach Erfolg oder
//     Scheitern verkauft der Fonds (Meldung); nach einem Scheitern
//     ein kleiner Abschlag (halbe Einstiegsreaktion), nach einem Erfolg keiner.
//
// Zufall nur aus einem Hash (Salz, Tag, Kürzel) – die Folge von Math.random bleibt unverändert.
import { hashUnit } from './margins.js';
import { clamp, r2 } from './util.js';
import { KINDS, fitOf, isTarget, pressCeo } from './npcstrat.js';
import { fileFundCounter } from './agmsocial.js';

/** erfundene Fonds (keine echten Firmen oder Personen) */
export const FUNDS = ['Hafenkontor Beteiligungen', 'Kieselgrund Kapital', 'Dünenwind Wertpartner', 'Leuchtfeuer Aktionärsfonds', 'Moorlicht Beteiligungen', 'Graufels Value', 'Brackwasser Kapitalpartner', 'Ankerplatz Investoren'];
/** Forderungen: Strategie aus npcstrat.KINDS */
export const DEMANDS = { umbau: 'einen Umbau des Unternehmens', dividende: 'mehr Ausschüttung an die Aktionäre' };
const DONE_MAX = 40;
const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund && !!s.strat?.kind;
const pc = (x, d = 1) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export class NpcActivists {
  constructor(g, saved) {
    this.g = g;
    const sv = saved && typeof saved === 'object' ? saved : {};
    this.salt = Number.isFinite(sv.salt) ? sv.salt : Math.floor(hashUnit(`npcact|${g?.season?.startedAt ?? 0}|${g?.day ?? 0}`) * 1e9);
    this.list = Array.isArray(sv.list) ? sv.list.filter((c) => c && typeof c.sym === 'string') : [];
    this.done = Array.isArray(sv.done) ? sv.done.slice(0, DONE_MAX) : [];
    this.counts = { start: 0, erfolg: 0, gescheitert: 0, hv: 0, druck: 0, ...(sv.counts ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { salt: this.salt, list: this.list, done: this.done.slice(0, DONE_MAX), counts: this.counts }; }
  on() { return this.cfg.npcStrat !== false && this.cfg.npcActivists !== false && !!this.g.npcStrat; }
  qDays() { return Math.max(2, Number(this.cfg.quarterDays) || 63); }
  yearDays() { return Math.max(8, Number(this.cfg.daysPerYear) || 252); }
  #num(k, d, lo, hi) { const v = Number(this.cfg[k]); return clamp(Number.isFinite(v) ? v : d, lo, hi); }
  #rnd(tag) { return hashUnit(`${this.salt}|${this.g.day}|${tag}`); }
  active(sym) { return this.list.find((c) => c.sym === sym) ?? null; }

  // ---------------------------------------------------------------- Takt
  /** Vorbörse (aus npcstrat.newDay): laufende Kampagnen fortschreiben, selten eine neue beginnen */
  newDay() {
    const g = this.g;
    for (const c of [...this.list]) {
      try { this.#step(c); } catch (e) { console.warn('[aktivisten]', e.message); }
    }
    if (!this.on()) return;
    const live = this.list.filter((c) => c.status === 'aktiv').length;
    if (live >= Math.round(this.#num('npcActMax', 2, 0, 10))) return;
    const p = this.#num('npcActPerYear', 3, 0, 50) / this.yearDays();
    if (!(p > 0) || this.#rnd('start') >= p) return;
    const pick = this.#pick();
    if (pick) this.start(pick.s, pick.demand);
    g.metaDirty = true;
  }

  /** Kandidaten: schwach oder günstig, verlangte Strategie passt besser als die laufende */
  candidates() {
    const g = this.g, day = g.day, yd = this.yearDays();
    const out = [];
    for (const s of g.stocks.values()) {
      if (!isNpc(s) || this.active(s.symbol)) continue;
      if (this.done.some((c) => c.sym === s.symbol && day - (c.endDay ?? c.day) < yd)) continue;   // höchstens eine Kampagne je Firma und Spieljahr
      const st = s.strat;
      const fC = fitOf(g, s, st.kind);
      const opts = Object.keys(DEMANDS).filter((k) => k !== st.kind).map((k) => [k, fitOf(g, s, k)]).sort((a, b) => b[1] - a[1]);
      const [demand, fD] = opts[0] ?? [];
      if (!demand || fD < Math.max(0.3, fC - 0.1)) continue;   // die Forderung muss zur Lage passen – über sie entscheiden die Fonds
      const cheap = s.fv > 0 ? clamp(1 - s.last / s.fv, -0.5, 0.5) : 0;
      const w = isTarget(s) + ((st.rv?.weak ?? 0) >= 2 ? 0.2 : 0) + Math.max(0, cheap) * 1.5 + ((s.fund?.cr?.n ?? 8) >= 10 ? 0.1 : 0) + (fD - fC) * 0.5;
      if (w >= 0.3) out.push({ s, demand, w: r2(w) });
    }
    return out;
  }
  #pick() {
    const L = this.candidates();
    const sum = L.reduce((a, x) => a + x.w, 0);
    if (!(sum > 0)) return null;
    let u = this.#rnd('pick') * sum;
    for (const x of L) { u -= x.w; if (u <= 0) return x; }
    return L.at(-1);
  }

  /** Einstieg (auch für Tests und Admin): Anteil, Forderung, Meldung, Kursreaktion, Weg festlegen */
  start(s, demand, { fund = null, stake = null } = {}) {
    const g = this.g;
    if (!this.on() || !isNpc(s) || !DEMANDS[demand] || this.active(s.symbol) || s.strat.kind === demand) return null;
    const lo = this.#num('npcActStakeMin', 3, 0.5, 20), hi = Math.max(lo, this.#num('npcActStakeMax', 8, 0.5, 25));
    const st = stake ?? Math.round((lo + (hi - lo) * hashUnit(`${this.salt}|${s.symbol}|${g.day}|stake`)) * 10) / 1000;
    const used = new Set(this.list.map((c) => c.fund));
    const free = FUNDS.filter((f) => !used.has(f));
    const name = fund ?? free[Math.floor(hashUnit(`${this.salt}|${s.symbol}|${g.day}|fund`) * free.length)] ?? FUNDS[0];
    const held = g.agm?.state?.held?.[s.symbol] === g.season?.n && !(g.agm?.open ?? []).some((m) => m.symbol === s.symbol);
    const c = { id: `act-${s.symbol}-${g.day}`, sym: s.symbol, name: s.name, fund: name, stake: st, demand, from: s.strat.kind, day: g.day, status: 'aktiv', route: held ? 'druck' : 'hv', routeDay: g.day, agm: null, cm: null, endDay: null, result: null };
    this.list.push(c);
    this.counts.start++;
    // einmalige Kursreaktion über den inneren Wert (eigene Ursache)
    const react = this.#num('npcActPriceReact', 2, 0, 10) / 100;
    if (react > 0) this.#shift(s, 1 + react, `Aktivist steigt ein: ${name}`);
    const demandTxt = DEMANDS[demand];
    const title = `${s.name}: ${name} meldet einen Anteil von ${pc(st)} und verlangt ${demandTxt}`;
    const nid = `act-${g.day}-${s.symbol}`;
    g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: `Aktivist steigt ein: ${name}`, text: `${name} hält etwa ${pc(st)} der Aktien und verlangt ${demandTxt} (Strategie „${KINDS[demand].label}“ statt „${KINDS[c.from]?.label ?? c.from}“). ${c.route === 'hv' ? 'Der Fonds will auf der nächsten Hauptversammlung einen Gegenantrag stellen.' : 'Die Hauptversammlung dieser Saison ist vorbei – der Fonds setzt den Vorstand direkt unter Druck.'}` });
    g.firmPress?.release(s, { kind: 'activist', level: 'adhoc', newsId: nid, ceo: pressCeo(s), phase: s.strat.phase, strategy: KINDS[s.strat.kind]?.label,
      facts: { headline: `Stellungnahme zum Einstieg von ${name}`, summary: `Der Fonds ${name} hält nach eigenen Angaben ${pc(st)} der Aktien und verlangt ${demandTxt}. Der Vorstand prüft die Vorschläge.`, partner: name, stakePct: r2(st * 1000) / 10 } });
    this.#tell(s, `${s.symbol}: Aktivist ${name} steigt ein`, `${name} hält etwa ${pc(st)} und verlangt ${demandTxt}. ${c.route === 'hv' ? 'Auf der nächsten Hauptversammlung kannst du dich dem Gegenantrag anschließen oder dagegen stimmen.' : 'Die Hauptversammlung ist vorbei – der Fonds setzt den Vorstand direkt unter Druck.'}`);
    // läuft schon eine Versammlung mit offener Antragsfrist: gleich Gegenantrag stellen
    const m = (g.agm?.open ?? []).find((x) => x.symbol === s.symbol);
    if (m && c.route === 'hv') this.onAgmAnnounced(m, s);
    g.metaDirty = true;
    return c;
  }

  /** Einladung zur Hauptversammlung (agm.announce): Gegenantrag „Strategiewechsel“ des Fonds */
  onAgmAnnounced(m, s) {
    const c = this.active(m?.symbol);
    if (!c || c.status !== 'aktiv' || c.route !== 'hv' || c.cm || !this.on() || !this.g.agm) return null;
    const cm = fileFundCounter(this.g.agm, m, { name: c.fund, target: c.demand, stake: c.stake, voteK: this.#num('npcActVoteK', 4, 0, 10),
      reason: `${c.fund} hält ${pc(c.stake)} und verlangt ${DEMANDS[c.demand]}` });
    if (!cm) return null;
    c.agm = m.id; c.cm = cm.id; c.cmKey = cm.key; c.agmDay = this.g.day;
    this.g.metaDirty = true;
    return cm;
  }

  #step(c) {
    const g = this.g, day = g.day, q = this.qDays();
    const s = g.stocks.get(c.sym);
    if (c.status !== 'aktiv') {
      // Ausstieg nach Erfolg oder Scheitern
      if (day - (c.endDay ?? day) >= Math.round(this.#num('npcActExitDays', 10, 0, 120))) this.#exit(c, s);
      return;
    }
    if (!isNpc(s)) { c.status = 'abgebrochen'; c.endDay = day; c.result = 'Aktie nicht mehr notiert'; this.#archive(c); return; }
    // der Vorstand hat schon umgesteuert (Hauptversammlung, Druck, eigener Entschluss)
    if (s.strat.kind === c.demand) { this.#finish(c, s, true, c.agm ? 'Hauptversammlung folgt dem Gegenantrag' : 'Vorstand lenkt ein'); return; }
    if (c.route === 'hv') {
      if (c.agm) {
        if ((g.agm?.open ?? []).some((m) => m.id === c.agm)) return;   // Abstimmung läuft
        const h = (g.agm?.state?.history ?? []).find((x) => x.id === c.agm);
        const r = h?.results?.find((x) => x.key === c.cmKey);
        if (r) { this.counts.hv++; this.#finish(c, s, !!r.ok && s.strat.kind === c.demand, r.ok ? 'Hauptversammlung folgt dem Gegenantrag' : `Hauptversammlung lehnt den Gegenantrag ab (${String(r.share).replace('.', ',')} % Zustimmung)`); return; }
        c.route = 'druck'; c.routeDay = day;   // Versammlung abgesagt
        return;
      }
      // kein Antrag möglich (Versammlung schon gelaufen, Tagesordnung voll, Gegenanträge aus) oder zu lange gewartet
      const held = g.agm?.state?.held?.[c.sym] === g.season?.n && !(g.agm?.open ?? []).some((m) => m.symbol === c.sym);
      if ((held && day > c.day) || day - c.day > 2 * q || this.cfg.agmEnabled === false || this.cfg.agmCounter === false) { c.route = 'druck'; c.routeDay = day; }
      return;
    }
    // Druck auf den Vorstand: nach einer Frist eine Entscheidung mit geringerer Erfolgschance
    if (day - (c.routeDay ?? c.day) < Math.round(this.#num('npcActPressureQ', 1, 0.25, 4) * q)) return;
    this.counts.druck++;
    const p = this.#num('npcActPressureChance', 35, 0, 100) / 100;
    const ok = hashUnit(`${this.salt}|${c.sym}|${c.day}|druck`) < p && g.npcStrat.request(s, c.demand, `Druck des Großaktionärs ${c.fund}`);
    this.#finish(c, s, ok, ok ? 'Vorstand gibt dem Druck nach' : 'Vorstand bleibt bei seiner Strategie');
  }

  #finish(c, s, ok, why) {
    const g = this.g;
    c.status = ok ? 'erfolg' : 'gescheitert';
    c.endDay = g.day;
    c.result = why;
    this.counts[c.status] = (this.counts[c.status] ?? 0) + 1;
    // Erfolg: der Markt honoriert die durchgesetzte Forderung (einmalig, eigene Ursache). Ohne diese Reaktion lohnte das
    // Mitmachen nicht – Einstieg schon im Kurs, Scheitern −1 %, Erfolg ±0 (BALANCING.md Abschnitt 49).
    if (ok) {
      const win = this.#num('npcActWinReact', 1.5, 0, 10) / 100;
      if (win > 0) this.#shift(s, 1 + win, `Aktivist setzt sich durch: ${c.fund}`);
    }
    const title = ok ? `${s.name}: ${c.fund} setzt sich durch – ${why}` : `${s.name}: ${c.fund} scheitert mit der Forderung nach ${DEMANDS[c.demand]} – ${why}`;
    const nid = `act-e-${g.day}-${c.sym}`;
    g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: ok ? `Aktivist ${c.fund} setzt sich durch` : `Aktivist ${c.fund} scheitert`, text: `${why}.` });
    this.#tell(s, `${s.symbol}: Aktivist ${ok ? 'setzt sich durch' : 'scheitert'}`, `${title}.`);
    g.metaDirty = true;
  }

  #exit(c, s) {
    const g = this.g;
    if (isNpc(s)) {
      if (c.status === 'gescheitert') {
        const react = this.#num('npcActPriceReact', 2, 0, 10) / 100;
        if (react > 0) this.#shift(s, 1 - react / 2, `Aktivist steigt aus: ${c.fund}`);
      }
      const title = `${s.name}: ${c.fund} verkauft den Anteil von ${pc(c.stake)}`;
      const nid = `act-x-${g.day}-${c.sym}`;
      g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
      g.log?.('corporate', title, { symbol: s.symbol });
      g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: `Aktivist steigt aus: ${c.fund}`, text: `${c.status === 'erfolg' ? 'Nach dem Erfolg' : 'Nach der gescheiterten Kampagne'} verkauft der Fonds seinen Anteil.` });
      g.firmPress?.release(s, { kind: 'activist_exit', level: 'adhoc', newsId: nid, ceo: pressCeo(s), phase: s.strat.phase,
        facts: { headline: `${c.fund} nicht mehr beteiligt`, summary: `Der Fonds ${c.fund} hat mitgeteilt, dass er seinen Anteil an der Gesellschaft verkauft hat.`, partner: c.fund } });
    }
    c.exitDay = g.day;
    this.#archive(c);
  }
  #archive(c) {
    this.list = this.list.filter((x) => x !== c);
    this.done = [c, ...this.done].slice(0, DONE_MAX);
    this.g.metaDirty = true;
  }

  #shift(s, f, label) {
    const e = this.g.econ;
    if (!e?.shiftFair) return;
    const c = this.g.causes;
    if (c?.with) c.with(label, () => e.shiftFair(s, f)); else e.shiftFair(s, f);
  }
  #tell(s, title, text) {
    const g = this.g;
    for (const p of g.players?.values?.() ?? []) {
      if (p.rival || p.banned || !((p.positions?.[s.symbol]?.qty ?? 0) > 0)) continue;
      try { g.notify?.(p.id, { kind: 'corporate', title, text, action: { symbol: s.symbol } }); } catch { /* egal */ }
    }
  }

  // ---------------------------------------------------------------- Ansichten
  /** Kasten im Porträt und auf der Aktienseite: laufende oder gerade beendete Kampagne */
  view(sym) {
    const c = this.active(sym) ?? this.done.find((x) => x.sym === sym && this.g.day - (x.exitDay ?? x.endDay ?? x.day) <= this.qDays());
    if (!c) return null;
    const statusText = c.status === 'aktiv'
      ? (c.route === 'hv' ? (c.cm ? 'Der Gegenantrag „Strategiewechsel“ steht auf der Tagesordnung der Hauptversammlung' : 'Der Fonds will auf der nächsten Hauptversammlung einen Gegenantrag stellen') : 'Der Fonds setzt den Vorstand direkt unter Druck (keine Hauptversammlung in Sicht)')
      : c.status === 'erfolg' ? `Der Fonds hat sich durchgesetzt: ${c.result}` : c.status === 'gescheitert' ? `Der Fonds ist gescheitert: ${c.result}` : c.result ?? 'Kampagne beendet';
    return {
      fund: c.fund, stakePct: r2(c.stake * 1000) / 10, demand: c.demand, demandLabel: KINDS[c.demand]?.label ?? c.demand, demandText: DEMANDS[c.demand] ?? '',
      since: c.day, status: c.status, statusText, route: c.route, agmFiled: !!c.cm, endDay: c.endDay ?? null, exited: !!c.exitDay,
    };
  }
  diag() {
    const row = (c) => ({ wert: c.sym, fonds: c.fund, anteilPct: r2(c.stake * 1000) / 10, forderung: c.demand, von: c.from, tag: c.day, weg: c.route, gegenantrag: !!c.cm, status: c.status, ende: c.endDay ?? null, ausstieg: c.exitDay ?? null, ergebnis: c.result ?? null });
    return {
      an: this.on(), jeJahr: this.#num('npcActPerYear', 3, 0, 50), hoechstens: this.#num('npcActMax', 2, 0, 10),
      laufend: this.list.map(row), beendet: this.done.slice(0, 12).map(row), zaehler: this.counts, kandidaten: this.on() ? this.candidates().length : 0,
    };
  }
}
