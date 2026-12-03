// Parlament von Wiborien (fiktiv): Gesetzesvorlagen mit Abstimmung, Quorum, gewichteten Spielerstimmen,
// verdeckter Schlussphase, öffentlichem Interessenregister und Einpreisung der Annahmewahrscheinlichkeit.
// Beschlossene Gesetze wirken dauerhaft auf Gewinne (gestaffelt ab Inkrafttreten) und Makro-Gleichgewichte.
import { BILLS, SECTORS } from './world.js';
import { addPolicyEffect } from './fundamentals.js';
import { rnd, gauss, clamp, normCdf, uid } from './util.js';

const NPC_SD = 0.04;  // Unsicherheit über das Abstimmungsverhalten der Fraktionen (Abweichler)
const SOURCE = 'Parlament von Wiborien';

export class Politics {
  constructor(g, saved) {
    this.g = g;
    this.cur = saved?.cur ?? null;          // laufende Abstimmung
    this.laws = saved?.laws ?? [];          // beschlossene Gesetze (Inkrafttreten ausstehend/erfolgt)
    this.history = saved?.history ?? [];
    this.frontrun = new Set();
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { cur: this.cur, laws: this.laws.slice(-50), history: this.history.slice(0, 50) }; }

  /** aktive Spieler der letzten 7 Tage – Maßstab für das Gewicht der Spielerstimmen */
  #activePlayers() {
    const since = Date.now() - 7 * 86_400_000;
    let n = 0;
    for (const p of this.g.players.values()) if (!p.banned && (p.lastSeen ?? 0) > since) n++;
    return n;
  }

  #weight(n) {
    if (n < this.cfg.quorum) return 0;
    const ref = Math.max(10, this.#activePlayers() * 0.3);
    return this.cfg.playerWeight * Math.min(1, Math.sqrt(n) / Math.sqrt(ref));
  }

  /** Annahmewahrscheinlichkeit aus Sicht des Marktes (nur sichtbare Information) */
  #probability(votes = Object.values(this.cur.votes)) {
    const pa = this.cur;
    const n = votes.length;
    const w = this.#weight(n);
    const yes = n ? votes.filter((v) => v.yes).length / n : 0.5;
    const mean = (1 - w) * pa.baseline + w * yes;
    return normCdf((mean - 0.5) / NPC_SD);
  }

  isSecret(now = Date.now()) { return !!this.cur && now >= this.cur.secretFrom; }

  /** Faktoren je Sektor für die Bewertung: eingepreister Erwartungswert der laufenden Vorlage */
  expectFactors() {
    const pa = this.cur;
    if (!pa) return {};
    const out = {};
    for (const [sec, eff] of Object.entries(pa.bill.effects)) out[sec] = 1 + pa.p * eff;
    return out;
  }

  #setProbability(p) {
    const econ = this.g.econ;
    econ.revalue(() => { this.cur.p = p; });
  }

  newBill() {
    const recent = this.history.slice(0, 8).map((h) => h.billId);
    const axisCount = {};
    for (const h of this.history.slice(0, 6)) axisCount[h.axis] = (axisCount[h.axis] ?? 0) + 1;
    // ausgewogen: bevorzugt die politische Richtung, die zuletzt am seltensten dran war
    const pool = BILLS.filter((b) => !recent.includes(b.id)).sort((a, b) => (axisCount[a.axis] ?? 0) - (axisCount[b.axis] ?? 0) + (Math.random() - 0.5));
    const bill = pool[0] ?? BILLS[Math.floor(Math.random() * BILLS.length)];
    const now = Date.now();
    const dur = this.cfg.billVoteMin * 60_000;
    this.g.econ.revalue(() => {
      this.cur = {
        id: uid(4), bill, votes: {}, baseline: rnd(0.4, 0.6), startedAt: now, endsAt: now + dur,
        secretFrom: now + dur * (1 - this.cfg.secretPhasePct), p: 0.5,
      };
      this.cur.p = this.#probability([]);
    });
    this.g.broadcast({ type: 'parliament', parliament: this.view() });
  }

  /** Abstimmen. Wer stark in betroffenen Sektoren investiert ist, wird im Interessenregister geführt. */
  vote(p, billId, yes) {
    const pa = this.cur;
    if (!pa || pa.id !== billId) throw new Error('Keine laufende Abstimmung zu dieser Vorlage');
    if (!(p.id in pa.votes)) { p.votes = (p.votes ?? 0) + 1; this.g.prog.event(p, 'vote'); }
    const conflict = this.#conflict(p, pa.bill);
    pa.votes[p.id] = { yes: !!yes, ts: Date.now(), name: p.name, conflict };
    this.g.markDirty(p);
    if (!this.isSecret()) this.#setProbability(this.#probability());
    this.g.broadcast({ type: 'parliament', parliament: this.view() });
    return this.view(p.id);
  }

  /** Anteil des Depots in Sektoren, die von der Vorlage spürbar betroffen sind */
  #conflict(p, bill) {
    const eq = Math.max(1, this.g.equity(p));
    let exposure = 0;
    for (const [sym, pos] of Object.entries(p.positions)) {
      const s = this.g.stocks.get(sym);
      const eff = bill.effects[s.sector] ?? 0;
      if (Math.abs(eff) >= 0.02) exposure += Math.abs(pos.qty * s.last);
    }
    const share = exposure / eq;
    return share >= 0.2 ? Math.round(share * 100) : 0;
  }

  /** Aufsicht: Handel in betroffenen Werten nach eigener Stimmabgabe in der verdeckten Schlussphase */
  checkTrade(p, s, side) {
    const pa = this.cur;
    if (!pa || !this.isSecret() || !this.g.cfg.regulatorEnabled) return;
    const v = pa.votes[p.id];
    const eff = pa.bill.effects[s.sector] ?? 0;
    if (!v || Math.abs(eff) < 0.02) return;
    const benefits = (v.yes ? eff : -eff) > 0 ? side === 'buy' : side === 'sell';
    const key = `${pa.id}|${p.id}`;
    if (!benefits || this.frontrun.has(key)) return;
    this.frontrun.add(key);
    this.g.findings([{ owner: p.id, kind: 'politics', detail: `${side === 'buy' ? 'Kauf' : 'Verkauf'} ${s.symbol} nach Stimmabgabe zu „${pa.bill.title}“ in der Schlussphase` }]);
  }

  close() {
    const g = this.g, pa = this.cur;
    if (!pa) return;
    const votes = Object.values(pa.votes);
    const n = votes.length;
    const w = this.#weight(n);
    const yesShare = n ? votes.filter((v) => v.yes).length / n : 0;
    const npc = clamp(pa.baseline + gauss() * NPC_SD, 0, 1);
    const share = (1 - w) * npc + w * yesShare;
    const passed = share > 0.5;
    const inForceDay = g.day + this.cfg.inForceDays;
    g.econ.revalue(() => {
      if (passed) {
        for (const s of g.stocks.values()) {
          const eff = (pa.bill.effects[s.sector] ?? 0) * rnd(0.7, 1.2);
          addPolicyEffect(s, eff, inForceDay, this.cfg.quarterDays, pa.bill.id);
        }
      }
      this.cur = null; // Erwartung entfällt – beim Beschluss wirkt nur die Überraschung
    });
    if (passed) this.laws.push({ billId: pa.bill.id, title: pa.bill.title, passedAt: Date.now(), inForceDay, applied: false, macro: pa.bill.macro });
    const conflicts = votes.filter((v) => v.conflict).length;
    const rec = {
      id: pa.id, billId: pa.bill.id, axis: pa.bill.axis, title: pa.bill.title, passed, share, ts: Date.now(),
      playerVotes: n, playerYes: Math.round(yesShare * n), weight: w, expected: pa.p, conflicts,
    };
    this.history.unshift(rec);
    if (this.history.length > 100) this.history.pop();
    const surprise = Math.abs((passed ? 1 : 0) - pa.p) > 0.5 ? ' – Überraschung!' : '';
    const txt = `${SOURCE} ${passed ? 'beschließt' : 'lehnt ab'}: ${pa.bill.title} (${Math.round(share * 100)} % Ja, Markt erwartete ${Math.round(pa.p * 100)} %)${passed ? `, Inkrafttreten in ${this.cfg.inForceDays} Handelstagen` : ''}${surprise}`;
    g.addNews({ id: `bill-${Date.now()}`, title: txt, source: SOURCE, real: false, sentiment: 0, sectors: Object.keys(pa.bill.effects), ts: Date.now() }, false);
    g.log('policy', txt, { billId: pa.bill.id, passed });
    for (const pid of Object.keys(pa.votes)) {
      const p = g.players.get(pid);
      if (p) g.notify(pid, { kind: 'politics', title: `Abstimmung beendet: ${passed ? 'angenommen' : 'abgelehnt'}`, text: pa.bill.title });
    }
    this.frontrun.clear();
    this.newBill();
  }

  /** Inkrafttreten beschlossener Gesetze (Makroeffekte) */
  newDay() {
    for (const law of this.laws) {
      if (law.applied || this.g.day < law.inForceDay) continue;
      law.applied = true;
      for (const [k, d] of Object.entries(law.macro ?? {})) if (k in this.g.macro.eqShift) this.g.macro.eqShift[k] += d * 2;
      this.g.log('policy', `In Kraft getreten: ${law.title}`);
    }
    this.laws = this.laws.filter((l) => !l.applied || this.g.day - l.inForceDay < 30);
  }

  tick() {
    if (!this.cur) return this.newBill();
    const now = Date.now();
    if (now >= this.cur.endsAt) this.close();
    else if (!this.cur.secretAnnounced && this.isSecret(now)) {
      this.cur.secretAnnounced = true;
      this.g.broadcast({ type: 'parliament', parliament: this.view() });
    }
  }

  view(pid) {
    const pa = this.cur;
    if (!pa) return null;
    const secret = this.isSecret();
    const votes = Object.values(pa.votes);
    const mine = pid ? pa.votes[pid] : undefined;
    return {
      id: pa.id, bill: { id: pa.bill.id, title: pa.bill.title, effects: pa.bill.effects, macro: pa.bill.macro, axis: pa.bill.axis },
      endsAt: pa.endsAt, secretFrom: pa.secretFrom, secret,
      yes: secret ? null : votes.filter((v) => v.yes).length, no: secret ? null : votes.filter((v) => !v.yes).length,
      voters: votes.length, quorum: this.cfg.quorum, weight: this.#weight(votes.length),
      baseline: Math.round(pa.baseline * 100), probability: pa.p,
      register: votes.filter((v) => v.conflict).map((v) => ({ name: v.name, pct: v.conflict, yes: secret ? null : v.yes })),
      myVote: mine ? mine.yes : undefined, myConflict: mine?.conflict ?? 0,
      sectors: Object.fromEntries(Object.keys(pa.bill.effects).map((k) => [k, SECTORS[k].name])),
      source: SOURCE, inForceDays: this.cfg.inForceDays,
      laws: this.laws.filter((l) => !l.applied).map((l) => ({ title: l.title, inForceDay: l.inForceDay })),
      history: this.history.slice(0, 10),
    };
  }
}
