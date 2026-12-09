// Branchenwettbewerb, Gewinnprognosen des Vorstands und Investorentag der Computerfirmen (nicht der Spielerfirmen).
// BALANCING.md Abschnitt 46.
//
// 1. Branchenwettbewerb (peers): Ein Produkterfolg, Großauftrag oder Absatzerfolg einer Firma kostet die direkten
//    Wettbewerber derselben Branche etwas Gewinn, ein Rückruf, Fehlschlag oder Kundenverlust hilft ihnen. Die Wirkung ist
//    das Gegenstück eines Anteils (npcPeerShare) der Wirkung bei der Firma selbst, verteilt nach Börsenwert: Summe der
//    Wertänderungen der Wettbewerber = −Anteil × Wertänderung der Firma. Dauerhaft im Gewinnniveau wie das Ereignis selbst
//    (fundamentals.addPolicyEffect, Kennung „wettbewerb:…“), eigene Ursache „Konkurrenz: …“ und Meldung.
// 2. Jahresprognose (guidance): Zu Beginn jedes Geschäftsjahrs (nach den Zahlen zum vierten Quartal) nennt der Vorstand
//    eine Spanne für den Gewinn je Aktie; zu jedem Quartal bestätigt, hebt oder senkt er sie. Grundlage ist die Erwartung
//    der Analysten (berichtete Quartale + Konsens mit Wachstum und noch nicht eingepreisten Gewinnwirkungen); der Stil des
//    Vorstands färbt sie (Macher zuversichtlich, Kostenwächter und Sanierer vorsichtig), umso weniger, je weniger vom Jahr
//    übrig ist. Die Prognose ist eine Aussage: sie ändert weder Gewinn noch Konsens. Der Markt reagiert nur auf die
//    Änderung (vorübergehender Bewertungsanteil f.gdLog, klingt ab) – bei geringer Glaubwürdigkeit stärker.
//    Glaubwürdigkeit je Vorstand (f.cred): Jahresprognose erreicht oder verfehlt, Senkungen und Anhebungen unterm Jahr,
//    Ziele vom Investorentag. Ein neuer Vorstand beginnt bei 50.
// 3. Investorentag: einmal je Spieljahr und Firma (gestaffelt, im Kalender) stellt der Vorstand Mittelfristziele vor
//    (Gewinnwachstum je Jahr, Ausschüttungsquote, Verschuldung), abgeleitet aus Strategie und Lage, gefärbt durch den
//    Stil. Am nächsten Investorentag werden sie geprüft; das Ergebnis geht in die Glaubwürdigkeit. Keine Kurswirkung.
//
// Zufall: nur Hash (Salz, Kürzel, Vorstand) – Math.random wird nicht verbraucht.
// Speicherung: je Aktie in s.fund (gd, cred, inv, gdLog; je Aktie split-fest in Einheiten × s.splitF), Modulzustand
// (Salz, Protokoll, Zähler) unter meta.npcGuide.
import { addPolicyEffect, nextQuarterLabel, payoutNow, G_STAR } from './fundamentals.js';
import { hashUnit } from './margins.js';
import { clamp, r2 } from './util.js';

export const VERSION = 1;
const LOG_MAX = 200, HIST = 6;
/** Färbung der Jahresprognose je Vorstandsstil (Anteil des erwarteten Jahresgewinns, bei vollem Jahr) */
export const STYLE_BIAS = { macher: 0.05, stratege: 0.015, bewahrer: 0, sanierer: -0.03, controller: -0.04 };
/** Färbung der Mittelfristziele je Stil: Wachstum (Pp.), Verschuldung (× EBITDA) */
const STYLE_INV = { macher: [0.02, 0.2], stratege: [0.01, 0.1], bewahrer: [0, -0.2], sanierer: [0, -0.3], controller: [-0.01, -0.3] };
const STRAT_INV = { wachstum: 0.01, zukauf: 0.005, umbau: 0.005, sparen: 0, dividende: -0.005 };
/** Anfangswert der Glaubwürdigkeit nach Stil (Spielstart; ein neuer Vorstand beginnt bei 50) */
const STYLE_CRED0 = { macher: -6, stratege: 0, bewahrer: 4, sanierer: 2, controller: 6 };

const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund && Array.isArray(s.fund.quarters);
const sfOf = (s) => (Number.isFinite(s?.splitF) && s.splitF > 0 ? s.splitF : 1);
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const pc = (x, d = 1) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const eur = (x) => `${x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
/** bereinigter Gewinn je Aktie eines Quartals (ohne angekündigten Sonderaufwand) */
export const adjEps = (q) => (q?.charge < 0 && q.charge > -0.95 ? q.eps / (1 + q.charge) : q?.eps ?? 0);
const credLabel = (x) => (x >= 70 ? 'hoch' : x >= 45 ? 'mittel' : 'gering');
/** Stärke der Kursreaktion auf eine Prognoseänderung nach Glaubwürdigkeit (0..100): geringe Glaubwürdigkeit → stärker */
export const reactMult = (score) => clamp(1 + (55 - (Number.isFinite(score) ? score : 50)) / 60, 0.6, 1.8);

export class NpcGuide {
  constructor(g, saved) {
    this.g = g;
    const sv = saved && typeof saved === 'object' ? saved : {};
    this.salt = Number.isFinite(sv.salt) ? sv.salt : Math.floor(hashUnit(`npcguide|${g?.season?.startedAt ?? 0}|${g?.day ?? 0}`) * 1e9);
    this.log = Array.isArray(sv.log) ? sv.log.slice(0, LOG_MAX) : [];
    this.pend = Array.isArray(sv.pend) ? sv.pend.filter((x) => x && typeof x.sym === 'string') : [];   // abgeschlossene Jahre, Bewertung nach der Berichtssaison
    this.mkt = sv.mkt ?? null;   // letzte Marktbereinigung der Jahresprognosen {y, m, n, day}
    // Gewinnindex des Markts (verkettet, Summe der Jahresgewinne aller Computerfirmen): Bezug für die Wachstumsziele
    this.mk = sv.mk && Array.isArray(sv.mk.idx) ? { idx: sv.mk.idx, last: sv.mk.last ?? {} } : { idx: [], last: {} };
    this.stats = { peer: 0, neu: 0, bestaetigt: 0, angehoben: 0, gesenkt: 0, jahrOk: 0, jahrVerfehlt: 0, invday: 0, invOk: 0, invVerfehlt: 0, ...(sv.stats ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { v: VERSION, salt: this.salt, log: this.log.slice(0, LOG_MAX), stats: this.stats, pend: this.pend, mkt: this.mkt, mk: this.mk }; }
  qDays() { return Math.max(2, Number(this.cfg.quarterDays) || 63); }
  yearDays() { return Math.max(8, Number(this.cfg.daysPerYear) || 252); }
  guideOn() { return this.cfg.npcGuide !== false; }
  invOn() { return this.cfg.npcInvDay !== false; }
  peersOn() { return this.cfg.npcPeers !== false; }
  stocks() { return [...this.g.stocks.values()].filter(isNpc); }

  #note(sym, type, data = {}) {
    this.log.unshift({ day: this.g.day, sym, type, ...data });
    if (this.log.length > LOG_MAX) this.log.length = LOG_MAX;
    this.g.metaDirty = true;
  }
  #ceo(s) { const c = s.strat?.ceo; return c?.name ? { name: c.name, style: c.style ?? null } : { name: 'Vorstand', style: null }; }
  #styleBias(s) { return (STYLE_BIAS[this.#ceo(s).style] ?? 0) * clamp(Number(this.cfg.npcGuideBias ?? 1), 0, 2); }
  /** Neubewertung einer Aktie: nur die Differenz des inneren Werts wirkt (eigene Ursache) */
  #apply(s, label, fn) {
    const e = this.g.econ;
    if (!e?.valueOf) { fn(); return; }
    const v0 = e.valueOf(s, e.ctx());
    fn();
    const v1 = e.valueOf(s, e.ctx());
    if (v0 > 0 && v1 > 0 && Math.abs(v1 / v0 - 1) > 1e-7) {
      const c = this.g.causes;
      if (c?.with) c.with(label, () => e.shiftFair(s, v1 / v0)); else e.shiftFair(s, v1 / v0);
    }
    s.fv = v1;
  }
  #news(s, id, title, sentiment, extra = {}) {
    const g = this.g;
    const nid = `${id}-${g.day}-${s.symbol}`;
    g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now(), ...extra }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    return nid;
  }

  // ====================================================================== 1. Branchenwettbewerb
  /** direkte Wettbewerber: Computerfirmen derselben Branche */
  peersOf(s) { return this.stocks().filter((x) => x !== s && x.sector === s.sector && x.last > 0 && x.shares > 0); }

  /**
   * Gegenwirkung bei den Wettbewerbern zu einer Gewinnwirkung eff (Anteil, z. B. +0,03) bei s. info: {label, name}.
   * Liefert die Liste [{symbol, eff}] oder null.
   */
  peers(s, eff, info = {}) {
    if (!this.peersOn() || !isNpc(s) || !Number.isFinite(eff) || Math.abs(eff) < 1e-4) return null;
    const share = clamp(Number(this.cfg.npcPeerShare ?? 0.3), 0, 1);
    if (!(share > 0)) return null;
    const L = this.peersOf(s);
    if (!L.length) return null;
    const capS = s.last * s.shares;
    const capP = L.reduce((a, x) => a + x.last * x.shares, 0);
    if (!(capS > 0 && capP > 0)) return null;
    // gleicher Anteil für alle Wettbewerber, so dass Σ Börsenwert × Wirkung = −Anteil × Börsenwert × eff; begrenzt
    const lim = Math.min(0.6 * Math.abs(eff), 0.012);
    const e = r4(clamp((-share * eff * capS) / capP, -lim, lim));
    if (Math.abs(e) < 2e-4) return null;
    const g = this.g, q = this.qDays();
    const lbl = String(info.label ?? 'Ereignis').slice(0, 60);
    const cause = `Konkurrenz: ${lbl} bei ${s.name}`.slice(0, 140);
    const out = [];
    for (const x of L) {
      this.#apply(x, cause, () => addPolicyEffect(x, e, g.day, q, `wettbewerb:${s.name}`));
      g.econ?.bumpVol?.(x, 1 + Math.min(0.4, Math.abs(e) * 40));
      out.push({ symbol: x.symbol, eff: e });
    }
    this.stats.peer++;
    this.#note(s.symbol, 'peer', { eff: r4(eff), peerEff: e, n: out.length });
    const names = L.sort((a, b) => b.last * b.shares - a.last * a.shares).slice(0, 3).map((x) => x.name);
    const more = L.length > 3 ? ` und ${L.length - 3} weitere` : '';
    const title = e < 0
      ? `Konkurrenz unter Druck: ${lbl} bei ${s.name} belastet ${names.join(', ')}${more} (Gewinnerwartung −${pc(-e, 1)})`
      : `Rückenwind für die Konkurrenz: ${lbl} bei ${s.name} hilft ${names.join(', ')}${more} (Gewinnerwartung +${pc(e, 1)})`;
    if (Math.abs(e) >= 0.001) {
      g.addNews?.({ id: `peer-${g.day}-${s.symbol}-${this.stats.peer}`, title, source: 'Wirtschaftsredaktion', real: false, sentiment: clamp(e * 40, -0.4, 0.4), sectors: [s.sector], affected: L.map((x) => x.symbol), ts: Date.now() }, false);
      g.log?.('corporate', title, { symbol: s.symbol });
    }
    g.metaDirty = true;
    return out;
  }

  // ====================================================================== 2. Jahresprognose
  /** erwarteter Jahresgewinn je Aktie des laufenden Geschäftsjahrs (aus Sicht der Analysten) */
  expYear(s) {
    const f = s.fund;
    const m = /^Q([1-4])\/(\d+)$/.exec(nextQuarterLabel(f.quarters));
    const k = m ? Number(m[1]) : 1, y = m ? Number(m[2]) : 1;
    const done = f.quarters.filter((q) => new RegExp(`^Q[1-4]/${y}$`).test(q.label ?? ''));
    const rep = done.reduce((a, q) => a + adjEps(q), 0);
    const rem = 5 - k;
    const pol = Math.exp((f.policy ?? []).reduce((a, p) => a + (p.log ?? 0), 0));
    let c = (Number(f.consensus) || 0) * pol, sum = 0;
    const gq = (Number.isFinite(f.g) ? f.g : 0.03) / 4;
    for (let i = 0; i < rem; i++) { sum += c; c *= 1 + gq; }
    return { y, k, rem, rep, nRep: done.length, exp: rep + sum };
  }
  /** Spanne der Prognose: Mitte mit Färbung durch den Stil (weniger, je weniger vom Jahr übrig ist), Breite nach Restzeit */
  #range(s, E) {
    const base = Math.max(Math.abs(E.exp), 0.01);
    const c = this.#ceo(s);
    const noise = (hashUnit(`${this.salt}|${s.symbol}|${c.name}|gb`) - 0.5) * 0.02;
    const mid = E.exp + base * (this.#styleBias(s) + noise) * (E.rem / 4);
    const w = base * (0.015 + 0.01 * E.rem);
    return [mid - w, mid + w];
  }
  /** Glaubwürdigkeit des amtierenden Vorstands (legt sie bei einem neuen Vorstand an) */
  credOf(s) {
    const f = s.fund, c = this.#ceo(s);
    if (f.cred?.ceo === c.name) return f.cred;
    const fresh = !!f.cred;   // es gab schon einen Vorstand: der neue beginnt unbeschrieben bei 50
    const start = fresh ? 50 : Math.round(clamp(55 + (STYLE_CRED0[c.style] ?? 0) + (hashUnit(`${this.salt}|${s.symbol}|cred0`) - 0.5) * 16, 25, 80));
    const prev = f.cred ? { ceo: f.cred.ceo, score: f.cred.score, hits: f.cred.hits ?? 0, misses: f.cred.misses ?? 0 } : null;
    f.cred = { ceo: c.name, score: start, hits: 0, misses: 0, raises: 0, cuts: 0, invOk: 0, invMiss: 0, last: [], ...(prev ? { prev } : {}) };
    return f.cred;
  }
  #credStep(s, kind, ok, text, up) {
    const cr = this.credOf(s);
    const x = cr.score;
    cr.score = Math.round(clamp(up >= 0 ? x + (100 - x) * up : x + x * up, 0, 100));
    cr.last = [{ day: this.g.day, kind, ok, text: String(text).slice(0, 120) }, ...(cr.last ?? [])].slice(0, HIST);
    return cr;
  }
  /** Prognose (je Aktie, wie gerade gehandelt) */
  #gdNow(s) {
    const gd = s.fund.gd, sf = sfOf(s);
    return gd ? { lo: gd.lo / sf, hi: gd.hi / sf, lo0: gd.lo0 / sf, hi0: gd.hi0 / sf } : null;
  }
  #setGd(s, E, lo, hi, st, fresh) {
    const f = s.fund, sf = sfOf(s), g = this.g;
    const prev = f.gd;
    const gd = fresh ? { y: E.y, lo0: r4(lo * sf), hi0: r4(hi * sf), e0: r4(E.exp * sf), day0: g.day, rem0: E.rem, hist: [] } : { ...prev };
    gd.lo = r4(lo * sf); gd.hi = r4(hi * sf); gd.st = st; gd.day = g.day; gd.ceo = this.#ceo(s).name;
    gd.hist = [{ day: g.day, lo: gd.lo, hi: gd.hi, st }, ...(fresh ? [] : prev?.hist ?? [])].slice(0, HIST);
    f.gd = gd;
    return gd;
  }

  /** still anlegen (Laden, Spielstart, Börsengang): Prognose für das laufende Jahr, Investorentag planen */
  ensure(s) {
    if (!isNpc(s) || (!this.guideOn() && !this.invOn())) return;
    this.credOf(s);
    if (this.guideOn() && !s.fund.gd) {
      const E = this.expYear(s);
      const [lo, hi] = this.#range(s, E);
      this.#setGd(s, E, lo, hi, 'neu', true);
    }
    if (this.invOn() && !Number.isFinite(s.fund.inv?.next)) this.#schedule(s);
  }
  ensureAll() { for (const s of this.stocks()) { try { this.ensure(s); } catch (e) { console.warn('[prognose]', e.message); } } }

  /** nach den Quartalszahlen (economy.#runFundamentals, nach npcstrat.onEarnings) */
  onEarnings(s, ev) {
    if (!this.guideOn() || !isNpc(s)) return;
    const f = s.fund, g = this.g;
    const cr = this.credOf(s);
    const E = this.expYear(s);
    const q = ev?.quarter ?? f.quarters.at(-1);
    // Geschäftsjahr abgeschlossen: Ergebnis vormerken, bewertet wird nach der Berichtssaison im Vergleich zum Markt (#settle)
    if (f.gd && f.gd.y === E.y - 1 && new RegExp(`^Q4/${E.y - 1}$`).test(q?.label ?? '')) this.#closeYear(s, f.gd);
    if (!f.gd || f.gd.y !== E.y) {
      const [lo, hi] = this.#range(s, E);
      this.#setGd(s, E, lo, hi, 'neu', true);
      this.stats.neu++;
      this.#note(s.symbol, 'neu', { y: E.y });
      const t = `${s.name}: Jahresprognose für das Geschäftsjahr ${E.y} – Gewinn je Aktie ${eur(lo)} bis ${eur(hi)}`;
      const nid = this.#news(s, 'guide-n', t, 0);
      // als kurze Mitteilung: in der Berichtssaison soll die neue Prognose nicht die Pressemitteilungen des Tages verdrängen
      g.firmPress?.release(s, { kind: 'guidance', level: 'adhoc', newsId: nid, facts: { change: 'neu', fiscalYear: E.y, guideLo: r2(lo), guideHi: r2(hi) } });
      return;
    }
    const cur = this.#gdNow(s);
    const [lo, hi] = this.#range(s, E);
    const mid = (lo + hi) / 2, oldMid = (cur.lo + cur.hi) / 2;
    const newCeo = f.gd.ceo !== cr.ceo;
    // ein neuer Vorstand übernimmt die Prognose als eigene (an ihr wird er am Jahresende gemessen)
    const adopt = () => { if (newCeo) Object.assign(f.gd, { lo0: f.gd.lo, hi0: f.gd.hi, e0: r4(E.exp * sfOf(s)), day0: g.day }); };
    if (mid >= cur.lo && mid <= cur.hi) {
      this.#setGd(s, E, cur.lo, cur.hi, 'bestätigt', false);
      adopt();
      this.stats.bestaetigt++;
      return;
    }
    const up = mid > oldMid;
    const st = up ? 'angehoben' : 'gesenkt';
    this.#setGd(s, E, lo, hi, st, false);
    adopt();
    this.stats[up ? 'angehoben' : 'gesenkt']++;
    const chg = oldMid !== 0 ? mid / oldMid - 1 : 0;
    // Glaubwürdigkeit: Senkung kostet, Anhebung bringt etwas (nicht beim neuen Vorstand, der die alte Prognose übernimmt)
    if (!newCeo) {
      if (up) { cr.raises = (cr.raises ?? 0) + 1; this.#credStep(s, 'anhebung', true, `Prognose angehoben (${eur(lo)} bis ${eur(hi)})`, 0.04); }
      else { cr.cuts = (cr.cuts ?? 0) + 1; this.#credStep(s, 'senkung', false, `Prognose gesenkt (${eur(lo)} bis ${eur(hi)})`, -0.08); }
    }
    // Kurs: vorübergehende Zusatzreaktion auf die Änderung, stärker bei geringer Glaubwürdigkeit
    const react = clamp(Number(this.cfg.npcGuideReact ?? 0.2), 0, 1);
    const x = oldMid > 0 && mid > 0 ? clamp(react * Math.log(mid / oldMid) * reactMult(cr.score), -0.03, 0.03) : 0;
    if (Math.abs(x) > 1e-5) {
      this.#apply(s, `Jahresprognose ${st}${newCeo ? ' (neuer Vorstand)' : ''}`, () => { f.gdLog = r4(clamp((f.gdLog ?? 0) + x, -0.05, 0.05)); });
      g.econ?.bumpVol?.(s, 1.3);
    }
    this.#note(s.symbol, st, { y: E.y, chg: r4(chg), react: r4(x), neuerVorstand: newCeo || undefined });
    const pct = Math.round(chg * 1000) / 10;
    const t = `${s.name} ${up ? 'hebt' : 'senkt'} die Jahresprognose${newCeo ? ' (neuer Vorstand)' : ''}: Gewinn je Aktie ${eur(lo)} bis ${eur(hi)} statt ${eur(cur.lo)} bis ${eur(cur.hi)} (${pct >= 0 ? '+' : '−'}${Math.abs(pct).toLocaleString('de-DE')} %) · Glaubwürdigkeit ${credLabel(cr.score)}`;
    const nid = this.#news(s, up ? 'guide-u' : 'guide-d', t, up ? 0.3 : -0.4);
    g.firmPress?.release(s, { kind: 'guidance', level: up ? 'pm' : 'adhoc', newsId: nid,
      facts: { change: up ? 'angehoben' : 'gesenkt', fiscalYear: E.y, guideLo: r2(lo), guideHi: r2(hi), oldLo: r2(cur.lo), oldHi: r2(cur.hi), expChangePct: pct } });
    if (!up) g.chronicle?.add?.(s.symbol, { kind: 'guidance', title: `Jahresprognose gesenkt: ${eur(lo)} bis ${eur(hi)} je Aktie`, text: `Bisher ${eur(cur.lo)} bis ${eur(cur.hi)}.` });
  }

  /** Geschäftsjahr y abgeschlossen: tatsächlichen (bereinigten) Jahresgewinn vormerken */
  #closeYear(s, gd) {
    const f = s.fund, sf = sfOf(s);
    const qs = f.quarters.filter((q) => new RegExp(`^Q[1-4]/${gd.y}$`).test(q.label ?? ''));
    if (qs.length < 4) return;
    const act = qs.reduce((a, q) => a + adjEps(q), 0);
    f.gdClose = { y: gd.y, act: r4(act * sf), lo0: gd.lo0, hi0: gd.hi0, e0: gd.e0 ?? r4(((gd.lo0 + gd.hi0) / 2)), ceo: gd.ceo, day: this.g.day };
    this.pend.push({ sym: s.symbol, y: gd.y, day: this.g.day });
  }
  /**
   * Nach der Berichtssaison (alle Firmen gemeldet oder 6 Handelstage nach der ersten): Jahresergebnisse gegen die erste
   * Prognose bewerten – bereinigt um die Abweichung des ganzen Markts (Median von Ergebnis / Erwartung bei der Prognose).
   * Eine Rezession trifft alle Firmen; die Glaubwürdigkeit misst, was der Vorstand im Vergleich zu den anderen versprochen hat.
   */
  #settle(force = false) {
    if (!this.pend.length) return;
    const g = this.g;
    const y = Math.min(...this.pend.map((x) => x.y));
    const P = this.pend.filter((x) => x.y === y);
    const first = Math.min(...P.map((x) => x.day));
    const open = this.stocks().some((s) => s.fund.gd && s.fund.gd.y <= y && !P.some((x) => x.sym === s.symbol));
    if (!force && open && g.day - first < 6) return;
    this.pend = this.pend.filter((x) => x.y !== y);
    const rows = P.map((x) => g.stocks.get(x.sym)).filter((s) => isNpc(s) && s.fund.gdClose?.y === y);
    const ratios = rows.map((s) => s.fund.gdClose).filter((c) => c.e0 > 0 && c.act > 0).map((c) => c.act / c.e0).sort((a, b) => a - b);
    const m = ratios.length >= 5 ? clamp(ratios[Math.floor(ratios.length / 2)], 0.85, 1.15) : 1;
    this.mkt = { y, m: r4(m), n: ratios.length, day: g.day };
    for (const s of rows) {
      const c = s.fund.gdClose, sf = sfOf(s), f = s.fund;
      delete f.gdClose;
      const cr = this.credOf(s);
      const act = c.act / sf, lo0 = c.lo0 / sf, hi0 = c.hi0 / sf;
      const adj = act / m;
      const own = c.ceo === cr.ceo;
      const ok = adj >= lo0, over = adj > hi0;
      const mTxt = Math.abs(m - 1) >= 0.005 ? ` (Markt ${m > 1 ? '+' : '−'}${pc(Math.abs(m - 1))} gegenüber den Erwartungen, bereinigt ${eur(adj)})` : '';
      const txt = `Jahr ${y}: ${eur(act)} je Aktie, Prognose ${eur(lo0)} bis ${eur(hi0)}${mTxt} – ${over ? 'übertroffen' : ok ? 'erreicht' : 'verfehlt'}`;
      f.gdLast = { y, act: c.act, lo0: c.lo0, hi0: c.hi0, ok, over, m: r4(m), own, ceo: c.ceo };
      if (!own) continue;   // Prognose des früheren Vorstands: zählt nicht für den neuen
      if (ok) { cr.hits = (cr.hits ?? 0) + 1; this.stats.jahrOk++; this.#credStep(s, 'jahr', true, txt, over ? 0.15 : 0.2); }
      else { cr.misses = (cr.misses ?? 0) + 1; this.stats.jahrVerfehlt++; this.#credStep(s, 'jahr', false, txt, -0.32); }
      this.#note(s.symbol, ok ? 'jahrOk' : 'jahrVerfehlt', { y });
      if (!ok) g.chronicle?.add?.(s.symbol, { kind: 'guidance', title: `Jahresprognose ${y} verfehlt`, text: txt });
    }
    g.metaDirty = true;
  }

  // ====================================================================== 3. Investorentag
  #schedule(s, from = this.g.day) {
    const Y = this.yearDays();
    const off = Math.floor(hashUnit(`${this.salt}|${s.symbol}|inv`) * Y);
    let d = from + (((off - from) % Y) + Y) % Y;
    if (d <= this.g.day) d += Y;
    const ne = s.fund.nextEarningsDay;
    if (Number.isFinite(ne) && Math.abs(((d - ne) % this.qDays() + this.qDays()) % this.qDays()) < 2) d += 3;   // nicht am Zahlentag
    s.fund.inv = { ...(s.fund.inv ?? {}), next: d };
  }
  #ttm(s) {
    const q = s.fund.quarters.slice(-4);
    return q.length === 4 ? q.reduce((a, x) => a + adjEps(x), 0) : null;
  }
  #payoutAct(s) {
    const q = s.fund.quarters.slice(-4);
    const e = q.reduce((a, x) => a + Math.max(0, x.eps), 0), d = q.reduce((a, x) => a + (Number.isFinite(x.dps) ? x.dps : 0), 0);
    return e > 0 ? d / e : null;
  }
  #levAct(s) {
    const b = s.fund.bs;
    if (!b || b.bank) return null;
    const e = (b.ebitdaQ ?? []).reduce((a, x) => a + x, 0) + (b.acqEbitda ?? 0);
    return e > 0 ? b.nd / e : (b.nd > 0 ? 9 : 0);
  }
  /** Mittelfristziele aus Strategie, Lage und Stil */
  targets(s) {
    const f = s.fund, c = this.#ceo(s);
    const k = clamp(Number(this.cfg.npcGuideBias ?? 1), 0, 2);
    const [sg, sl] = STYLE_INV[c.style] ?? [0, 0];
    const gr = 0.5 * (Number.isFinite(f.g) ? f.g : 0.03) + 0.5 * (Number.isFinite(f.gT) ? f.gT : 0.03) + k * sg + (STRAT_INV[s.strat?.kind] ?? 0);
    const growth = Math.round(clamp(gr, -0.05, 0.25) * 200) / 200;
    const payout = Math.round(clamp(payoutNow(s), 0, 0.95) * 20) / 20;
    const b = f.bs;
    const lev = b && !b.bank && Number.isFinite(b.levT) ? Math.round(clamp(b.levT + k * sl, 0, 6) * 10) / 10 : null;
    return { growth, payout, lev };
  }
  /** Gewinnindex des Markts fortschreiben (etwa viermal je Quartal; verkettet über die Firmen, die in beiden Ständen da sind) */
  #mktStep() {
    const day = this.g.day, ix = this.mk.idx;
    if (ix.length && day - ix.at(-1).day < Math.max(1, Math.round(this.qDays() / 4))) return;
    const cur = {};
    for (const s of this.stocks()) { const t = this.#ttm(s); if (t !== null && t > 0) cur[s.symbol] = Math.round(t * s.shares); }
    let a = 0, b = 0;
    for (const [k, v] of Object.entries(cur)) if (this.mk.last[k] > 0) { a += v; b += this.mk.last[k]; }
    const prev = ix.at(-1)?.v ?? 1;
    ix.push({ day, v: r4(b > 0 ? (prev * a) / b : prev) });
    this.mk.idx = ix.filter((x) => day - x.day <= 3 * this.yearDays());
    this.mk.last = cur;
  }
  /** Gewinnwachstum des Markts je Jahr seit fromDay (oder null) */
  mktGrowth(fromDay) {
    const ix = this.mk.idx;
    const a = [...ix].reverse().find((x) => x.day <= fromDay), b = ix.at(-1);
    if (!a || !b || b.day - a.day < this.qDays() || !(a.v > 0)) return null;
    return (b.v / a.v) ** (this.yearDays() / (b.day - a.day)) - 1;
  }
  /**
   * Ziele des letzten Investorentags prüfen → [{k, label, target, actual, ok, w}]. Das Gewinnwachstum zählt doppelt und wird
   * um die Entwicklung des Markts bereinigt (Wachstum der Firma − Wachstum aller Firmen + übliches Wachstum).
   */
  #check(s, inv) {
    const t = inv.t, sf = sfOf(s), items = [];
    const ttm = this.#ttm(s), base = Number.isFinite(inv.base) ? inv.base / sf : null;
    const yrs = Math.max(0.25, (this.g.day - inv.day) / this.yearDays());
    if (ttm !== null && base > 0) {
      const raw = ttm > 0 ? (ttm / base) ** (1 / yrs) - 1 : -1;
      const mg = this.mktGrowth(inv.day);
      const act = mg === null ? raw : raw - mg + G_STAR;
      items.push({ k: 'growth', label: 'Gewinnwachstum je Jahr', target: t.growth, actual: r4(clamp(act, -1, 5)), ...(mg !== null ? { raw: r4(clamp(raw, -1, 5)), market: r4(mg) } : {}), ok: act >= t.growth - 0.02, w: 2 });
    }
    if (t.payout >= 0.05) {
      const act = this.#payoutAct(s);
      if (act !== null) items.push({ k: 'payout', label: 'Ausschüttungsquote', target: t.payout, actual: r4(act), ok: act >= t.payout - 0.05, w: 1 });
    }
    if (Number.isFinite(t.lev)) {
      const act = this.#levAct(s);
      if (act !== null) items.push({ k: 'lev', label: 'Nettoverschuldung / EBITDA höchstens', target: t.lev, actual: r2(act), ok: act <= t.lev + 0.3, w: 1 });
    }
    return items;
  }
  /** Investorentag einer Firma abhalten (newDay, Tests) */
  investorDay(s) {
    if (!isNpc(s)) return null;
    const g = this.g, f = s.fund, c = this.#ceo(s);
    const cr = this.credOf(s);
    const prev = f.inv?.t ? f.inv : null;
    let res = null;
    if (prev) {
      const items = this.#check(s, prev);
      const hit = items.filter((x) => x.ok).length;
      const own = prev.ceo === cr.ceo;
      res = { day: g.day, from: prev.day, items, hit, n: items.length, own };
      if (own && items.length) {
        for (const it of items) {
          if (it.ok) cr.invOk = (cr.invOk ?? 0) + 1; else cr.invMiss = (cr.invMiss ?? 0) + 1;
        }
        // gewichtet (Wachstum doppelt): erreicht ab drei Vierteln
        const share = items.reduce((a, x) => a + (x.ok ? x.w ?? 1 : 0), 0) / items.reduce((a, x) => a + (x.w ?? 1), 0);
        const good = share >= 0.75;
        res.ok = good;
        this.#credStep(s, 'invday', good, `Ziele vom Investorentag: ${hit} von ${items.length} erreicht`, good ? 0.12 : -0.15 * (1 - share) - 0.04);
        this.stats[good ? 'invOk' : 'invVerfehlt']++;
      }
    }
    const t = this.targets(s);
    const ttm = this.#ttm(s);
    f.inv = { day: g.day, ceo: c.name, t, base: ttm !== null && ttm > 0 ? r4(ttm * sfOf(s)) : null, ...(res ? { res } : f.inv?.res ? { res: f.inv.res } : {}) };
    this.#schedule(s, g.day + 1);
    this.stats.invday++;
    this.#note(s.symbol, 'invday', { hit: res?.hit, n: res?.n });
    const parts = [`Gewinnwachstum ${pc(t.growth)} je Jahr`, t.payout >= 0.05 ? `Ausschüttung ${pc(t.payout, 0)} des Gewinns` : 'keine Dividende', ...(Number.isFinite(t.lev) ? [t.lev >= 0.3 ? `Verschuldung höchstens ${t.lev.toLocaleString('de-DE')}× EBITDA` : 'ohne Nettoverschuldung'] : [])];
    const prevTxt = res && res.n ? ` · Ziele des Vorjahres: ${res.hit} von ${res.n} erreicht${res.own ? '' : ' (früherer Vorstand)'}` : '';
    const title = `${s.name}: Investorentag – Ziele ${parts.join(', ')}${prevTxt}`;
    const nid = this.#news(s, 'invday', title, res && res.n && res.own ? clamp((res.hit / res.n - 0.5) * 0.4, -0.2, 0.2) : 0);
    g.firmPress?.release(s, { kind: 'investorday', level: 'pm', newsId: nid,
      facts: { growthTargetPct: Math.round(t.growth * 1000) / 10, ...(t.payout >= 0.05 ? { payoutTargetPct: Math.round(t.payout * 100) } : {}), ...(Number.isFinite(t.lev) && t.lev >= 0.3 ? { levTarget: t.lev } : {}),
        ...(res && res.n ? { prevResult: `${res.hit} von ${res.n} erreicht` } : {}) } });
    g.chronicle?.add?.(s.symbol, { kind: 'investorday', title: 'Investorentag: neue Mittelfristziele', text: `${parts.join(', ')}.${prevTxt ? ` ${prevTxt.replace(' · ', '')}.` : ''}` });
    g.metaDirty = true;
    return f.inv;
  }

  // ====================================================================== Takt
  /** Vorbörse: neue Aktien, Investorentage, Abklingen der Prognose-Reaktion */
  newDay() {
    const g = this.g, day = g.day;
    const half = this.qDays() / 3;
    const decay = Math.exp(-Math.LN2 / Math.max(1, half));
    const on = this.guideOn() || this.invOn();
    if (on) {
      try { this.#settle(); } catch (e) { console.warn('[prognose]', e.message); }
      try { this.#mktStep(); } catch (e) { console.warn('[prognose]', e.message); }
    }
    for (const s of this.stocks()) {
      try {
        if (on && (!s.fund.cred || (this.guideOn() && !s.fund.gd) || (this.invOn() && !Number.isFinite(s.fund.inv?.next)))) this.ensure(s);
        if (s.fund.gdLog) {
          this.#apply(s, 'Prognose: Reaktion klingt ab', () => {
            const v = s.fund.gdLog * decay;
            if (Math.abs(v) < 2e-4) delete s.fund.gdLog; else s.fund.gdLog = r4(v);
          });
        }
        if (this.invOn() && day >= s.fund.inv.next) this.investorDay(s);
      } catch (e) { console.warn('[prognose]', e.message); }
    }
  }

  // ====================================================================== Ansichten
  /** öffentliche Sicht (Aktienseite, Porträt) */
  view(s) {
    if (!isNpc(s) || (!s.fund.gd && !s.fund.cred && !s.fund.inv)) return null;
    const f = s.fund, sf = sfOf(s), g = this.g;
    const gd = f.gd ? { year: f.gd.y, lo: r2(f.gd.lo / sf), hi: r2(f.gd.hi / sf), lo0: r2(f.gd.lo0 / sf), hi0: r2(f.gd.hi0 / sf), status: f.gd.st, day: f.gd.day,
      hist: (f.gd.hist ?? []).map((h) => ({ day: h.day, lo: r2(h.lo / sf), hi: r2(h.hi / sf), status: h.st })) } : null;
    const cr = f.cred ? { ceo: f.cred.ceo, score: f.cred.score, label: credLabel(f.cred.score), hits: f.cred.hits ?? 0, misses: f.cred.misses ?? 0, raises: f.cred.raises ?? 0, cuts: f.cred.cuts ?? 0,
      invOk: f.cred.invOk ?? 0, invMiss: f.cred.invMiss ?? 0, react: r2(reactMult(f.cred.score)), last: (f.cred.last ?? []).slice(0, 5), prev: f.cred.prev ?? null } : null;
    const inv = f.inv ? {
      next: Number.isFinite(f.inv.next) ? f.inv.next : null, daysLeft: Number.isFinite(f.inv.next) ? f.inv.next - g.day : null,
      held: Number.isFinite(f.inv.day) ? f.inv.day : null, targets: f.inv.t ?? null, ceo: f.inv.ceo ?? null,
      result: f.inv.res ? { day: f.inv.res.day, from: f.inv.res.from ?? null, hit: f.inv.res.hit, n: f.inv.res.n, own: f.inv.res.own, ok: f.inv.res.ok ?? null, items: f.inv.res.items } : null,
    } : null;
    const last = f.gdLast ? { year: f.gdLast.y, act: r2(f.gdLast.act / sf), lo0: r2(f.gdLast.lo0 / sf), hi0: r2(f.gdLast.hi0 / sf), ok: f.gdLast.ok, over: !!f.gdLast.over, market: f.gdLast.m ?? 1, own: f.gdLast.own !== false } : null;
    return { guidance: gd, cred: cr, investorDay: inv, lastYear: last, react: f.gdLog ? r4(f.gdLog) : 0 };
  }
  /** Kalender: Investorentage im nächsten Quartal */
  calendarItems(at) {
    if (!this.invOn()) return [];
    const g = this.g, q = this.qDays();
    return this.stocks().filter((s) => Number.isFinite(s.fund.inv?.next) && s.fund.inv.next - g.day <= q && s.fund.inv.next >= g.day).map((s) => {
      const dIn = s.fund.inv.next - g.day;
      return { ts: at(Math.max(0, dIn)), dayIn: dIn, kind: 'corporate', symbol: s.symbol, title: `Investorentag: ${s.name}`,
        detail: s.fund.inv.t ? 'Neue Mittelfristziele; die Ziele des Vorjahres werden geprüft' : 'Der Vorstand stellt Mittelfristziele vor' };
    });
  }
  /** Diagnose */
  diag() {
    const L = this.stocks(), day = this.g.day, yd = this.yearDays();
    const recent = this.log.filter((x) => day - x.day <= yd);
    const by = (t) => recent.filter((x) => x.type === t).length;
    const sc = L.map((s) => s.fund.cred?.score).filter(Number.isFinite);
    const st = L.reduce((o, s) => { const k = s.fund.gd?.st ?? '–'; o[k] = (o[k] ?? 0) + 1; return o; }, {});
    return {
      an: { wettbewerb: this.peersOn(), prognose: this.guideOn(), investorentag: this.invOn() },
      aktien: L.length, prognoseStatus: st,
      glaubwuerdigkeit: sc.length ? { min: Math.min(...sc), max: Math.max(...sc), mittel: r2(sc.reduce((a, x) => a + x, 0) / sc.length), gering: sc.filter((x) => x < 45).length, hoch: sc.filter((x) => x >= 70).length } : null,
      reaktionOffen: L.filter((s) => s.fund.gdLog).length, offeneJahre: this.pend.length, marktbereinigung: this.mkt,
      gewinnindex: this.mk.idx.at(-1) ?? null,
      investorentageNaechstesQuartal: L.filter((s) => Number.isFinite(s.fund.inv?.next) && s.fund.inv.next - day <= this.qDays()).length,
      letztesJahr: { wettbewerb: by('peer'), angehoben: by('angehoben'), gesenkt: by('gesenkt'), neu: by('neu'), jahrOk: by('jahrOk'), jahrVerfehlt: by('jahrVerfehlt'), investorentage: by('invday') },
      gesamt: this.stats,
      log: this.log.slice(0, 20).map((x) => ({ tag: x.day, wert: x.sym, art: x.type })),
    };
  }
}
