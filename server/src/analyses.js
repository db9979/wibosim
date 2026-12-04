// Analysen der Spieler: kurze Einschätzung zu einer Aktie mit Richtung (steigt/fällt), optionalem Kursziel und
// Zeithorizont. Andere markieren sie als hilfreich. Nach Ablauf wird geprüft, ob die Analyse richtig lag → Ruf als
// Analyst (Trefferquote, Punkte, Rangliste). Ideal für den Abend: in Ruhe recherchieren und schreiben.
import { uid, fmt, cleanText } from './util.js';

const MAX_LIST = 400;

export class Analyses {
  constructor(g, saved) {
    this.g = g;
    this.state = { list: [], rep: {}, ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return this.state; }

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
    let tgt = null;
    if (target !== undefined && target !== null && target !== '') {
      tgt = Math.round(Number(target) * 100) / 100;
      if (!(tgt > 0)) throw new Error('Ungültiges Kursziel');
      if (dir === 'up' ? tgt <= s.last : tgt >= s.last) throw new Error(`Das Kursziel muss ${dir === 'up' ? 'über' : 'unter'} dem aktuellen Kurs (${fmt(s.last)} €) liegen`);
      if (Math.abs(tgt / s.last - 1) > 0.5) throw new Error('Kursziel höchstens 50 % vom aktuellen Kurs entfernt');
    }
    const open = this.state.list.filter((a) => a.author === p.id && a.status === 'open');
    if (open.some((a) => a.symbol === s.symbol)) throw new Error(`Du hast bereits eine offene Analyse zu ${s.symbol}`);
    const today = g.clock.localDay().day;
    if (this.state.list.filter((a) => a.author === p.id && a.localDay === today).length >= 3) throw new Error('Höchstens 3 Analysen pro Tag');
    const a = {
      id: uid(4), author: p.id, name: p.name, symbol: s.symbol, dir, target: tgt, text: t, start: s.last, startDay: g.day,
      endDay: g.day + cfg.analysisDays, localDay: today, ts: g.clock.now(), likes: [], status: 'open',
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

  /** nach Handelsschluss: fällige Analysen auswerten */
  onClose() {
    const g = this.g;
    for (const a of this.state.list) {
      if (a.status !== 'open' || g.day < a.endDay) continue;
      const s = g.stocks.get(a.symbol);
      if (!s) { a.status = 'void'; continue; }
      const end = s.close ?? s.last;
      const ret = end / a.start - 1;
      const hit = a.dir === 'up' ? ret > 0 : ret < 0;
      const targetHit = a.target !== null && (a.dir === 'up' ? end >= a.target : end <= a.target);
      const pts = (hit ? 10 : 0) + (targetHit ? 10 : 0) + Math.min(10, a.likes.length);
      Object.assign(a, { status: 'done', end, ret, hit, targetHit, pts });
      const r = (this.state.rep[a.author] ??= { n: 0, hits: 0, pts: 0, targets: 0 });
      r.n++; if (hit) r.hits++; if (targetHit) r.targets++; r.pts += pts;
      const p = g.players.get(a.author);
      if (p) {
        if (pts) g.prog.addXp(p, pts);
        g.notify(p.id, { kind: 'analysis', title: `Deine Analyse zu ${a.symbol}: ${hit ? 'richtig' : 'daneben'}`, text: `${a.dir === 'up' ? 'Steigt' : 'Fällt'}-Einschätzung bei ${fmt(a.start)} € – jetzt ${fmt(end)} € (${ret >= 0 ? '+' : ''}${fmt(ret * 100)} %).${targetHit ? ' Kursziel erreicht!' : ''} +${pts} Punkte.` });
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
      rep: this.repOf(a.author),
    };
  }
  view(symbol, viewer) {
    const list = this.state.list.filter((a) => (!symbol || a.symbol === symbol) && a.status !== 'void').slice(0, symbol ? 20 : 30);
    return { list: list.map((a) => this.publicView(a, viewer)), board: this.board(), days: this.cfg.analysisDays };
  }
  board() {
    return Object.entries(this.state.rep).map(([pid, r]) => ({ name: this.g.players.get(pid)?.name, ...this.repOf(pid) }))
      .filter((x) => x.name && x.n >= 1).sort((a, b) => b.pts - a.pts || b.rate - a.rate).slice(0, 15);
  }
}
