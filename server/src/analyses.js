// Analysen der Spieler: kurze Einschätzung zu einer Aktie mit Richtung (steigt/fällt), optionalem Kursziel und
// Zeithorizont. Andere markieren sie als hilfreich. Nach Ablauf wird geprüft, ob die Analyse richtig lag → Ruf als
// Analyst (Trefferquote, Punkte, Rangliste). Ideal für den Abend: in Ruhe recherchieren und schreiben.
//
// Punkte nach Größe und Treffsicherheit (analysisPoints), nicht nach Fleiß:
//  – Richtung: Aktien zählen gegen den WIBO-10 (sonst brächte „steigt“ schon wegen des Marktanstiegs Treffer), übrige
//    Werte absolut. Treffer +4 bis +10, Fehltreffer −4 bis −10 – je größer die Bewegung im Verhältnis zur erwarteten
//    Bewegung des Werts im Zeithorizont, desto mehr. Raten bringt so im Mittel nichts.
//  – Kursziel: mindestens analysisMinTargetPct vom Kurs entfernt (bei unruhigen Werten die halbe erwartete Bewegung).
//    Erreicht: +5 bis +15 nach Abstand, verfehlt: −3.
//  – „Hilfreich“ zählt nur von Spielern, die weder befreundet (folgen) noch im selben Clan sind, höchstens +5.
//  – Erfahrung nur aus Plus-Punkten und höchstens analysisXpWeek je Woche.
import { uid, fmt, cleanText } from './util.js';

const MAX_LIST = 400;
const LIKE_MAX = 5;
const TARGET_MISS = 3;

/** Erwartete Bewegung (eine Standardabweichung) im Zeithorizont, als Anteil */
export function expectedMove(sigmaAnnual, days, daysPerYear = 252) {
  const s = Number.isFinite(sigmaAnnual) && sigmaAnnual > 0 ? sigmaAnnual : 0.3;
  return Math.max(0.01, s * Math.sqrt(Math.max(1, days) / Math.max(1, daysPerYear)));
}
/** Mindestabstand eines Kursziels vom Kurs (Anteil) */
export const minTarget = (minPct, move) => Math.max((Number(minPct) || 0) / 100, 0.5 * move);

/**
 * Punkte einer ausgewerteten Analyse (rein, testbar).
 * @param {{dir: 'up'|'down', rel: number, start: number, end: number, target?: number|null, move: number, likes?: number}} x
 *   rel: Bewegung, an der die Richtung gemessen wird (Aktien: Rendite minus Indexrendite), move: erwartete Bewegung
 */
export function analysisPoints({ dir, rel, start, end, target = null, move, likes = 0 }) {
  const mv = Math.max(0.01, move || 0.01);
  const hit = dir === 'up' ? rel > 0 : rel < 0;
  const m = Math.min(1.5, Math.abs(rel) / mv);
  const dirPts = Math.round((hit ? 1 : -1) * (4 + 4 * m));
  let tgtPts = 0, targetHit = false;
  if (target) {
    targetHit = dir === 'up' ? end >= target : end <= target;
    const d = Math.abs(target / start - 1);
    tgtPts = targetHit ? Math.round(5 + 5 * Math.min(2, d / mv)) : -TARGET_MISS;
  }
  const likePts = Math.min(LIKE_MAX, Math.max(0, likes | 0));
  return { hit, targetHit, dirPts, tgtPts, likePts, pts: dirPts + tgtPts + likePts };
}

export class Analyses {
  constructor(g, saved) {
    this.g = g;
    this.state = { list: [], rep: {}, ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return this.state; }

  /** Erwartete Bewegung eines Werts im Zeithorizont der Analysen */
  move(s) {
    const g = this.g;
    let vol = null;
    try { vol = g.econ?.volNow?.(s); } catch { vol = null; }
    return expectedMove(vol ?? s?.vol, this.cfg.analysisDays ?? 5, this.cfg.daysPerYear ?? 252);
  }
  minTargetPct(s) { return Math.round(minTarget(this.cfg.analysisMinTargetPct ?? 3, this.move(s)) * 1000) / 10; }

  post(p, { symbol, dir, target, text } = {}) {
    const g = this.g, cfg = this.cfg;
    if (!cfg.analysesEnabled) throw new Error('Analysen sind derzeit deaktiviert');
    if (p.mutedUntil && p.mutedUntil > Date.now()) throw new Error('Du bist vorübergehend stummgeschaltet');
    const s = g.stocks.get(String(symbol ?? ''));
    if (!s || s.kind === 'bond') throw new Error('Analysen gibt es für Aktien, Rohstoffe, Devisen und WiboCoin');
    if (s.delisted) throw new Error(g.delist.error(s));
    if (!['up', 'down'].includes(dir)) throw new Error('Bitte eine Richtung wählen');
    const t = cleanText(text, 600).replace(/\s+/g, ' ');
    if (t.length < 30) throw new Error('Bitte begründe deine Einschätzung (mindestens 30 Zeichen)');
    const move = this.move(s);
    let tgt = null;
    if (target !== undefined && target !== null && target !== '') {
      tgt = Math.round(Number(target) * 100) / 100;
      if (!(tgt > 0)) throw new Error('Ungültiges Kursziel');
      if (dir === 'up' ? tgt <= s.last : tgt >= s.last) throw new Error(`Das Kursziel muss ${dir === 'up' ? 'über' : 'unter'} dem aktuellen Kurs (${fmt(s.last)} €) liegen`);
      if (Math.abs(tgt / s.last - 1) > 0.5) throw new Error('Kursziel höchstens 50 % vom aktuellen Kurs entfernt');
      const min = minTarget(cfg.analysisMinTargetPct ?? 3, move);
      if (Math.abs(tgt / s.last - 1) < min - 1e-9) {
        const edge = Math.round(s.last * (dir === 'up' ? 1 + min : 1 - min) * 100) / 100;
        throw new Error(`Kursziel mindestens ${fmt(min * 100)} % vom Kurs entfernt (${dir === 'up' ? 'ab' : 'bis'} ${fmt(edge)} €) – sonst ist es nur die Richtung noch einmal`);
      }
    }
    const open = this.state.list.filter((a) => a.author === p.id && a.status === 'open');
    if (open.some((a) => a.symbol === s.symbol)) throw new Error(`Du hast bereits eine offene Analyse zu ${s.symbol}`);
    const today = g.clock.localDay().day;
    if (this.state.list.filter((a) => a.author === p.id && a.localDay === today).length >= 3) throw new Error('Höchstens 3 Analysen pro Tag');
    const bench = s.kind === 'stock' ? g.index().value : null;   // Aktien: Richtung gegen den WIBO-10
    const a = {
      id: uid(4), author: p.id, name: p.name, symbol: s.symbol, dir, target: tgt, text: t, start: s.last, startDay: g.day,
      endDay: g.day + cfg.analysisDays, localDay: today, ts: g.clock.now(), likes: [], status: 'open',
      move: Math.round(move * 10_000) / 10_000, ...(bench ? { idx0: bench } : {}),
    };
    this.state.list.unshift(a);
    if (this.state.list.length > MAX_LIST) this.state.list.length = MAX_LIST;
    g.metaDirty = true;
    g.prog.event(p, 'comment');
    g.broadcast({ type: 'analysis', symbol: s.symbol, id: a.id, name: p.name });
    return this.publicView(a, p);
  }

  like(p, id) {
    const a = this.state.list.find((x) => x.id === String(id ?? ''));
    if (!a) throw new Error('Unbekannte Analyse');
    if (a.author === p.id) throw new Error('Eigene Analysen kannst du nicht bewerten');
    if (a.likes.includes(p.id)) a.likes = a.likes.filter((x) => x !== p.id);
    else a.likes.push(p.id);
    this.g.metaDirty = true;
    return this.publicView(a, p);
  }

  remove(id) {
    this.state.list = this.state.list.filter((x) => x.id !== String(id ?? ''));
    this.g.metaDirty = true;
  }

  /** Zählt „hilfreich“ von liker für die Analyse von author? Nicht von Freunden (folgen, in beide Richtungen) und Clan */
  #likeCounts(author, likerId) {
    const g = this.g, liker = g.players.get(likerId);
    if (!liker || liker.banned) return false;
    if ((author?.follows ?? []).includes(likerId) || (liker.follows ?? []).includes(author?.id)) return false;
    let ca = null, cl = null;
    try { ca = g.clubs?.clubOf?.(author?.id); cl = g.clubs?.clubOf?.(likerId); } catch { ca = cl = null; }
    return !(ca && cl && ca.id === cl.id);
  }

  /** nach Handelsschluss: fällige Analysen auswerten */
  onClose() {
    const g = this.g;
    const week = g.clock.localDay().week;
    for (const a of this.state.list) {
      if (a.status !== 'open' || g.day < a.endDay) continue;
      const s = g.stocks.get(a.symbol);
      if (!s) { a.status = 'void'; continue; }
      const end = s.close ?? s.last;
      const ret = end / a.start - 1;
      const idxRet = a.idx0 ? g.index().value / a.idx0 - 1 : null;
      const rel = idxRet === null ? ret : ret - idxRet;
      const author = g.players.get(a.author);
      const likes = a.likes.filter((id) => this.#likeCounts(author, id)).length;
      const move = a.move ?? this.move(s);
      const r0 = analysisPoints({ dir: a.dir, rel, start: a.start, end, target: a.target, move, likes });
      Object.assign(a, { status: 'done', end, ret, rel, idxRet, hit: r0.hit, targetHit: r0.targetHit, pts: r0.pts, dirPts: r0.dirPts, tgtPts: r0.tgtPts, likePts: r0.likePts });
      const r = (this.state.rep[a.author] ??= { n: 0, hits: 0, pts: 0, targets: 0 });
      r.n++; if (r0.hit) r.hits++; if (r0.targetHit) r.targets++; r.pts += r0.pts;
      if (author) {
        // Erfahrung: nur Plus-Punkte, höchstens analysisXpWeek je Woche (gegen das Sammeln mit vielen Kurzanalysen)
        if (r.xpWeek !== week) { r.xpWeek = week; r.xpWk = 0; }
        const xp = Math.max(0, Math.min(r0.pts, (this.cfg.analysisXpWeek ?? 60) - (r.xpWk ?? 0)));
        if (xp > 0) { g.prog.addXp(author, xp); r.xpWk = (r.xpWk ?? 0) + xp; }
        const sgn = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x)}`;
        const vs = idxRet === null ? '' : ` Gegen den WIBO-10: ${rel >= 0 ? '+' : ''}${fmt(rel * 100)} Pp.`;
        g.notify(author.id, { kind: 'analysis', title: `Deine Analyse zu ${a.symbol}: ${r0.hit ? 'richtig' : 'daneben'}`, text: `${a.dir === 'up' ? 'Steigt' : 'Fällt'}-Einschätzung bei ${fmt(a.start)} € – jetzt ${fmt(end)} € (${ret >= 0 ? '+' : ''}${fmt(ret * 100)} %).${vs} Richtung ${sgn(r0.dirPts)}${a.target ? `, Kursziel ${r0.targetHit ? 'erreicht' : 'verfehlt'} ${sgn(r0.tgtPts)}` : ''}${r0.likePts ? `, hilfreich ${sgn(r0.likePts)}` : ''} – zusammen ${sgn(r0.pts)} Punkte${xp > 0 ? ` (+${xp} XP)` : ''}.` });
      }
    }
    this.g.metaDirty = true;
  }

  /** neue Saison: Ruf bleibt (Analysten-Karriere), offene Analysen verfallen */
  onSeason() { for (const a of this.state.list) if (a.status === 'open') a.status = 'void'; }

  repOf(pid) {
    const r = this.state.rep[pid];
    return r ? { n: r.n, hits: r.hits, rate: r.n ? r.hits / r.n : 0, pts: r.pts, targets: r.targets } : null;
  }
  publicView(a, viewer = null) {
    const s = this.g.stocks.get(a.symbol);
    return {
      id: a.id, name: a.name, symbol: a.symbol, dir: a.dir, target: a.target, text: a.text, start: a.start, ts: a.ts,
      endDay: a.endDay, daysLeft: Math.max(0, a.endDay - this.g.day), status: a.status, end: a.end ?? null, hit: a.hit ?? null, targetHit: a.targetHit ?? null,
      now: s?.last ?? null, likes: a.likes.length, liked: viewer ? a.likes.includes(viewer.id) : false, mine: viewer ? a.author === viewer.id : false,
      bench: a.idx0 ? 'WIBO-10' : null, rel: Number.isFinite(a.rel) ? a.rel : null,
      pts: Number.isFinite(a.pts) ? a.pts : null, parts: Number.isFinite(a.dirPts) ? { dir: a.dirPts, target: a.tgtPts ?? 0, likes: a.likePts ?? 0 } : null,
      rep: this.repOf(a.author),
    };
  }
  view(symbol, viewer) {
    const list = this.state.list.filter((a) => (!symbol || a.symbol === symbol) && a.status !== 'void').slice(0, symbol ? 20 : 30);
    const s = symbol ? this.g.stocks.get(symbol) : null;
    return {
      list: list.map((a) => this.publicView(a, viewer)), board: this.board(), days: this.cfg.analysisDays,
      ...(s ? { minTargetPct: this.minTargetPct(s), movePct: Math.round(this.move(s) * 1000) / 10, bench: s.kind === 'stock' ? 'WIBO-10' : null } : {}),
      xpWeek: this.cfg.analysisXpWeek ?? 60,
    };
  }
  board() {
    return Object.entries(this.state.rep).map(([pid, r]) => ({ name: this.g.players.get(pid)?.name, ...this.repOf(pid) }))
      .filter((x) => x.name && x.n >= 1).sort((a, b) => b.pts - a.pts || b.rate - a.rate).slice(0, 15);
  }
}
