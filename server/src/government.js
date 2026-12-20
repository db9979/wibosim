// Republik Wiborien (fiktiv): Parteien, Umfragen, Wahlen, Koalitionsbildung, Ministerien mit
// Handelsbeschränkungen, Lobbyregister, Staatshaushalt mit Risikoaufschlag und Misstrauensvotum.
// Eine Legislatur dauert zwei Saisons (TERM_SEASONS); gewählt wird zur Mitte jeder zweiten Saison (Wahlsaison). In der
// Saison dazwischen läuft die Politik weiter (Gesetze, Umfragen, Misstrauensvoten), zu ihrem Beginn zieht der
// Koalitionsausschuss Halbzeitbilanz (docs/BALANCING.md, Abschnitt 61).
import { NPC_PARTIES, OTHERS_SHARE, SEATS, THRESHOLD, PARTY_COLORS, MINISTRIES, NPC_FIRST, NPC_LAST, SECTORS, BILLS, TREND_GDP, nudgeMood } from './world.js';
import { rnd, gauss, clamp, fmt, uid, cleanText, normCdf } from './util.js';
import { hhOf, noteLawCost, noteLawPending, notePlayerTax, afterStep, budgetView, stepShare, cyclicalTargets, LAW_PHASE_IN_RATE, CONSOLIDATION_RATE, CONSOLIDATION_TARGET, CYC_ADJUST_RATE } from './budget.js';
import { ELECTION_K, ELECTION_PERM } from './economy.js';
import { tzParts, zonedTs } from './calendar.js';
import { seasonMs } from './game/consts.js';

const AXES = ['markt', 'staat', 'oeko'];
const INSTITUTES = ['Meinungsinstitut Nordlicht', 'Demoskop Wiborien', 'Institut Wahlpuls'];
const PARTY_NAME_RE = /^[\p{L}\p{N} .,'&-]{3,32}$/u;
const SHORT_RE = /^[A-ZÄÖÜ0-9]{2,5}$/u;
export const LOBBY_MIN = 5000;
export const FOUND_COST = 5000;
export const MIN_MEMBERS_BALLOT = 3;
/** Saisons je Legislatur: gewählt wird zur Mitte jeder zweiten Saison (vorher in jeder Saison – 16- bis 20-fach verdichtet) */
export const TERM_SEASONS = 2;

const RATINGS = [[0.05, 'AAA'], [0.3, 'AA'], [0.8, 'A'], [1.6, 'BBB'], [3, 'BB'], [Infinity, 'B']];
const ratingOf = (rp) => (RATINGS.find(([lim]) => rp < lim) ?? RATINGS.at(-1))[1];

/** Zustimmung einer Partei zu einer Vorlage (0…1) */
export function supportOf(party, bill, { gov = false, agenda = false } = {}) {
  // axisSign −1: Aufhebung – wer das Gesetz wollte, ist gegen die Aufhebung
  let s = 0.5 + 0.45 * (bill.axisSign ?? 1) * (party.pos?.[bill.axis] ?? 0);
  // Kostspielige Vorlagen stoßen bei Haushaltsdisziplin (markt) auf Widerstand, Einnahmen bei Staatsnähe auf Zustimmung
  s -= 0.08 * (bill.cost ?? 0) * (party.pos?.markt ?? 0);
  if (gov && agenda) s = Math.max(s, 0.92);           // Koalitionsdisziplin bei Vorhaben aus dem Koalitionsvertrag
  else if (gov && bill.byOpposition) s -= 0.15;       // Regierung blockt Oppositionsanträge eher
  return clamp(s, 0.03, 0.97);
}

export class Government {
  constructor(g, saved) {
    this.g = g;
    const sv = saved ?? {};
    this.npc = sv.npc ?? Object.fromEntries(NPC_PARTIES.map((p) => [p.id, { latent: Math.log(p.base) }]));
    this.parties = sv.parties ?? [];                 // Spielerparteien
    this.seats = sv.seats ?? null;                   // {partyId: Sitze}
    this.lastResult = sv.lastResult ?? null;
    this.prevResult = sv.prevResult ?? null;        // Wahl davor (Gewinne und Verluste am Wahlabend)
    this.coalition = sv.coalition ?? null;           // {parties[], leader, head, agenda[], formedAt, approval}
    this.ministers = sv.ministers ?? [];             // [{ministry, partyId, pid?, name}]
    this.polls = sv.polls ?? [];                     // veröffentlichte Umfragen
    this.election = sv.election ?? null;             // {at, votes{pid: partyId}, done}
    this.lobby = sv.lobby ?? [];                     // Lobbyregister
    this.interest = sv.interest ?? {};               // {sector: Betrag mit Vorzeichen} – abklingend
    this.budget = sv.budget ?? { debt: 62, deficit: 1.8, structural: 0.6, pending: 0, rating: 'AA', crisis: false, history: [] };
    this.chamber = sv.chamber ?? null;               // Länderkammer: gewichtete Haltung
    this.noConf = sv.noConf ?? null;                 // laufendes Misstrauensvotum
    this.history = sv.history ?? [];                 // Wahlen & Regierungswechsel
    this.termAnchor = Number.isFinite(sv.termAnchor) ? sv.termAnchor : null;   // eine Wahlsaison; Wahlsaisons im Abstand TERM_SEASONS
    this.midterm = sv.midterm ?? null;               // Saison der letzten Halbzeitbilanz
    if (!this.seats) this.#initialParliament();
  }
  get cfg() { return this.g.cfg; }
  snapshot() {
    return {
      npc: this.npc, parties: this.parties, seats: this.seats, lastResult: this.lastResult, prevResult: this.prevResult, coalition: this.coalition,
      ministers: this.ministers, polls: this.polls.slice(0, 30), election: this.election, lobby: this.lobby.slice(0, 300),
      interest: this.interest, budget: this.budget, chamber: this.chamber, noConf: this.noConf, history: this.history.slice(0, 30),
      termAnchor: this.termAnchor, midterm: this.midterm,
    };
  }

  #push() { const v = this.view(); this.g.broadcast({ type: 'government', government: this.g.offwerk?.markiereFuer(v) ?? v }); }   // Daumen: werkstatt.js

  // ================================================================ Parteien
  allParties() {
    return [
      ...NPC_PARTIES.map((p) => ({ ...p, npc: true })),
      ...this.parties.map((p) => ({ ...p, npc: false })),
    ];
  }
  party(id) { return this.allParties().find((p) => p.id === id) ?? null; }
  partyOf(p) { return p?.party ? this.parties.find((x) => x.id === p.party) ?? NPC_PARTIES.find((x) => x.id === p.party) ?? null : null; }

  /** Umfragewerte der NPC-Parteien (Anteile inkl. Sonstige), ohne Spielerparteien */
  npcShares() {
    const raw = NPC_PARTIES.map((p) => [p.id, Math.exp(this.npc[p.id].latent)]);
    const sum = raw.reduce((a, [, v]) => a + v, 0);
    return Object.fromEntries(raw.map(([k, v]) => [k, (v / sum) * (1 - OTHERS_SHARE)]));
  }

  /** Spielerstimmen: Anteil je Partei unter den abgegebenen Stimmen */
  #playerVoteShares() {
    const votes = Object.values(this.election?.votes ?? {});
    const n = votes.length;
    const out = {};
    for (const v of votes) out[v] = (out[v] ?? 0) + 1 / n;
    return { shares: out, n };
  }

  #playerWeight(n) {
    if (n < this.cfg.quorum) return 0;
    const active = [...this.g.players.values()].filter((p) => !p.banned && (p.lastSeen ?? 0) > this.g.clock.now() - 7 * 86_400_000).length;
    return this.cfg.playerWeight * Math.min(1, Math.sqrt(n) / Math.sqrt(Math.max(10, active * 0.3)));
  }

  /** Erwartete Stimmenanteile (Umfrage + Spielerstimmen), Spielerparteien nur mit genug Mitgliedern */
  projected() {
    const npc = this.npcShares();
    const { shares, n } = this.#playerVoteShares();
    const w = this.#playerWeight(n);
    const out = {};
    for (const p of this.allParties()) {
      if (!p.npc && p.members.length < MIN_MEMBERS_BALLOT) continue;
      out[p.id] = (1 - w) * (npc[p.id] ?? 0) + w * (shares[p.id] ?? 0);
    }
    return { shares: out, weight: w, voters: n };
  }

  found(p, { name, short, pos } = {}) {
    if (this.partyOf(p)) throw new Error('Du bist bereits Mitglied einer Partei – erst austreten');
    name = cleanText(name, 32);
    short = cleanText(short, 5).toUpperCase();
    if (!PARTY_NAME_RE.test(name)) throw new Error('Parteiname: 3–32 Zeichen');
    if (!SHORT_RE.test(short)) throw new Error('Kürzel: 2–5 Großbuchstaben oder Ziffern');
    const taken = this.allParties().some((x) => x.name.toLowerCase() === name.toLowerCase() || x.short === short);
    if (taken) throw new Error('Name oder Kürzel ist bereits vergeben');
    if (this.parties.length >= 20) throw new Error('Es gibt bereits zu viele Parteien');
    if (this.g.freeCash(p) < FOUND_COST) throw new Error(`Gründung kostet ${fmt(FOUND_COST)} € (Registrierung, Satzung, Notar)`);
    const position = Object.fromEntries(AXES.map((a) => [a, clamp(Number(pos?.[a]) || 0, -1, 1)]));
    p.cash -= FOUND_COST; p.realized -= FOUND_COST;
    this.g.recordFill({ ts: this.g.clock.now(), owner: p.id, account: p.id, symbol: '-', side: 'fee', qty: 0, price: 0, fee: FOUND_COST, realized: -FOUND_COST, kind: 'party' });
    const used = new Set(this.parties.map((x) => x.color));
    const party = {
      id: `pp:${uid(3)}`, name, short, color: PARTY_COLORS.find((c) => !used.has(c)) ?? PARTY_COLORS[0], pos: position,
      founder: p.id, members: [p.id], funds: 0, createdAt: this.g.clock.now(),
    };
    this.parties.push(party);
    p.party = party.id;
    this.g.markDirty(p); this.g.metaDirty = true;
    this.g.log('politics', `${p.name} gründet die Partei „${name}“ (${short})`);
    return this.view(p);
  }

  join(p, partyId) {
    if (this.partyOf(p)) throw new Error('Du bist bereits Mitglied einer Partei');
    const npc = NPC_PARTIES.find((x) => x.id === partyId);
    const pp = this.parties.find((x) => x.id === partyId);
    if (!npc && !pp) throw new Error('Unbekannte Partei');
    if (pp) pp.members.push(p.id);
    p.party = partyId;
    this.g.markDirty(p); this.g.metaDirty = true;
    return this.view(p);
  }

  leave(p) {
    const id = p.party;
    if (!id) throw new Error('Du bist in keiner Partei');
    const pp = this.parties.find((x) => x.id === id);
    if (pp) {
      pp.members = pp.members.filter((m) => m !== p.id);
      if (pp.founder === p.id) pp.founder = pp.members[0] ?? null;
      if (!pp.members.length) this.#dissolve(pp);
    }
    p.party = null;
    // Ämter gehen verloren – auch das der Regierungschefin/des Regierungschefs (an die neue Parteispitze oder kommissarisch)
    for (const m of this.ministers) if (m.pid === p.id) { m.pid = null; m.name = this.#npcName(); }
    const c = this.coalition;
    if (c?.headPid === p.id) {
      const lp = this.parties.find((x) => x.id === c.leader);
      const next = lp?.founder ? this.g.players.get(lp.founder) : null;
      c.headPid = next?.id ?? null;
      c.head = next?.name ?? this.#npcName();
    }
    this.g.markDirty(p); this.g.metaDirty = true;
    return this.view(p);
  }

  #dissolve(pp) {
    this.parties = this.parties.filter((x) => x !== pp);
    this.g.log('politics', `Die Partei „${pp.name}“ hat sich aufgelöst`);
    if (this.seats?.[pp.id]) {
      // Mandate fallen an die größte Partei (vereinfacht: Nachrücker anderer Listen)
      const top = Object.entries(this.seats).filter(([k]) => k !== pp.id).sort((a, b) => b[1] - a[1])[0];
      if (top) this.seats[top[0]] += this.seats[pp.id];
      delete this.seats[pp.id];
    }
    if (this.coalition?.parties.includes(pp.id)) this.#formGovernment('Koalition nach Parteiauflösung neu gebildet');
    for (const v of Object.keys(this.election?.votes ?? {})) if (this.election.votes[v] === pp.id) delete this.election.votes[v];
  }

  dropPlayer(pid) {
    const p = this.g.players.get(pid);
    if (p?.party) try { this.leave(p); } catch { /* egal */ }
    if (this.election?.votes) delete this.election.votes[pid];
  }

  // ================================================================ Umfragen & Wahl
  /** Tägliche Drift der Wählergunst: Regierung wird für Arbeitslosigkeit, Inflation und Haushaltskrise abgestraft */
  #driftPolls(dtYears) {
    const m = this.g.macro;
    const pub = m.published ?? m;
    const econ = 0.03 * (pub.gdp - TREND_GDP) - 0.04 * (pub.unemployment - 5.8) - 0.03 * Math.max(0, pub.inflation - 2.5) - (this.budget.crisis ? 0.06 : 0);
    const gov = new Set(this.coalition?.parties ?? []);
    for (const p of NPC_PARTIES) {
      const st = this.npc[p.id];
      const mean = Math.log(p.base);
      const k = 0.8;   // Rückkehr zum Stammwähleranteil (Spieljahre⁻¹)
      st.latent += (k * (mean - st.latent) + (gov.has(p.id) ? econ : -econ * 0.3) + (this.g.pop?.pollDrift(p.id) ?? 0)) * dtYears + 0.12 * Math.sqrt(dtYears) * gauss();
      st.latent = clamp(st.latent, Math.log(0.02), Math.log(0.5));
    }
  }

  #publishPoll() {
    const proj = this.projected().shares;
    const inst = INSTITUTES[Math.floor(Math.random() * INSTITUTES.length)];
    const noisy = Object.entries(proj).map(([k, v]) => [k, clamp(v + gauss() * 0.012, 0, 1)]);
    // Streuung verschiebt nur zwischen den Parteien: zusammen bleibt es bei der Projektion (Rest = Sonstige, nie über 100 %)
    const want = Math.min(1, Object.values(proj).reduce((a, b) => a + b, 0));
    const got = noisy.reduce((a, [, v]) => a + v, 0);
    const shares = Object.fromEntries(noisy.map(([k, v]) => [k, got > 0 ? v * want / got : v]));
    const poll = { ts: this.g.clock.now(), day: this.g.day, institute: inst, shares };
    this.polls.unshift(poll);
    if (this.polls.length > 40) this.polls.pop();
    this.g.metaDirty = true;
    this.#push();
    return poll;
  }

  /** Wahltermin: Mitte der Saison; in Echtzeit auf 18:00 Uhr Ortszeit an diesem Tag gelegt (Wahllokale schließen), sonst krumme Uhrzeiten wie 04:40 */
  #electionAt(s) {
    const mid = s.startedAt + (s.endsAt - s.startedAt) * 0.5;
    if (this.g.clock?.turbo) return mid;
    const tz = this.g.cfg?.timezone || 'Europe/Berlin';
    const p = tzParts(mid, tz);
    const at = zonedTs(p.y, p.m, p.d, 18, 0, tz);
    return Number.isFinite(at) && at > s.startedAt && at < s.endsAt ? at : mid;
  }

  /** Saison der nächsten regulären Wahl ab Saison n (n selbst, wenn n eine Wahlsaison ist) */
  electionSeasonFrom(n) {
    const a = Number.isFinite(this.termAnchor) ? this.termAnchor : n;
    return n + ((((a - n) % TERM_SEASONS) + TERM_SEASONS) % TERM_SEASONS);
  }
  /** Ist Saison n eine Wahlsaison? */
  isElectionSeason(n = this.g.season?.n) { return Number.isFinite(n) && this.electionSeasonFrom(n) === n; }
  /** Stimmabgabe möglich: Wahlsaison, Wahl noch nicht ausgezählt */
  electionOpen() { const e = this.election; return !!e && !e.done && e.season === this.g.season?.n; }

  /** Beginn und Ende der Saison n (laufende Saison oder vorausberechnet mit der eingestellten Saisonlänge) */
  #seasonSpan(n) {
    const s = this.g.season;
    if (n <= s.n) return s;
    const len = seasonMs(this.g.cfg);
    const startedAt = s.endsAt + (n - s.n - 1) * len;
    return { startedAt, endsAt: startedAt + len };
  }

  /**
   * Wahlobjekt pflegen: in der Wahlsaison die Wahl dieser Saison (nach der Auszählung bis zum Saisonende „vorbei“), in der
   * Saison dazwischen schon die nächste Wahl mit vorausberechnetem Termin (Stimmabgabe erst ab Beginn der Wahlsaison).
   * Übergang bestehender Welten: Die Wahl der laufenden bzw. letzten Saison legt den Rhythmus fest, die Legislatur läuft
   * also ohne Bruch weiter – nach einer Wahl in dieser Saison kommt die nächste in zwei Saisons.
   */
  #ensureElection() {
    const s = this.g.season;
    if (!s) return;
    const now = this.g.clock.now();
    if (!Number.isFinite(this.termAnchor)) { this.termAnchor = Number.isFinite(this.election?.season) ? this.election.season : s.n; this.g.metaDirty = true; }
    const e = this.election;
    if (e && !e.done && e.season < s.n && now >= e.at) return;   // verpasste Wahl (Server war aus): tick zählt sie gleich aus
    const target = this.electionSeasonFrom(s.n);
    const at = this.#electionAt(this.#seasonSpan(target));
    if (e && e.season === target) {
      // Termin nachführen (Wahlzeit 18:00, tatsächlicher Beginn der Wahlsaison), solange beide Termine noch bevorstehen
      if (!e.done && e.at !== at && now < Math.min(at, e.at)) { e.at = at; this.g.metaDirty = true; }
      return;
    }
    this.election = { season: target, at, votes: {}, done: target === s.n && now > at };
    this.g.metaDirty = true;
  }

  /** Nächste reguläre Wahl (Saison, Zeitpunkt) – nach der Auszählung die übernächste Wahlsaison */
  nextElection() {
    this.#ensureElection();
    const e = this.election, s = this.g.season;
    if (!e.done) return { season: e.season, at: e.at };
    const n = this.electionSeasonFrom(s.n + 1);
    return { season: n, at: this.#electionAt(this.#seasonSpan(n)) };
  }

  vote(p, partyId) {
    this.#ensureElection();
    const e = this.election;
    if (e.done) throw new Error('Die Wahl dieser Legislatur ist bereits vorbei');
    if (e.season !== this.g.season.n) throw new Error(`Die nächste Parlamentswahl ist in Saison ${e.season} – abstimmen kannst du ab Beginn der Wahlsaison`);
    const party = this.party(partyId);
    if (!party) throw new Error('Unbekannte Partei');
    if (!party.npc && party.members.length < MIN_MEMBERS_BALLOT) throw new Error(`Die Partei steht nicht auf dem Wahlzettel (mindestens ${MIN_MEMBERS_BALLOT} Mitglieder nötig)`);
    if (!(p.id in e.votes)) this.g.prog.event(p, 'vote');
    e.votes[p.id] = partyId;
    this.g.metaDirty = true;
    return this.view(p);
  }

  /** Sitzverteilung nach Sainte-Laguë mit 5-%-Hürde */
  static allocate(shares) {
    const eligible = Object.entries(shares).filter(([, v]) => v >= THRESHOLD);
    const seats = Object.fromEntries(eligible.map(([k]) => [k, 0]));
    if (!eligible.length) return seats;
    for (let i = 0; i < SEATS; i++) {
      let best = null, bq = -1;
      for (const [k, v] of eligible) { const q = v / (2 * seats[k] + 1); if (q > bq) { bq = q; best = k; } }
      seats[best]++;
    }
    return seats;
  }

  #initialParliament() {
    const shares = this.npcShares();
    this.seats = Government.allocate(shares);
    this.lastResult = { ts: this.g.clock.now(), shares, seats: this.seats, turnout: 0, initial: true };
    this.chamber = this.#chamberFrom(shares);
    this.#formGovernment(null, true);
  }

  #chamberFrom(shares) {
    // Länderkammer: Landesregierungen spiegeln die Stimmung mit Verzögerung und Streuung
    const pos = Object.fromEntries(AXES.map((a) => [a, 0]));
    let tot = 0;
    for (const [id, v] of Object.entries(shares)) {
      const party = this.party(id);
      if (!party) continue;
      const w = v * rnd(0.7, 1.3);
      tot += w;
      for (const a of AXES) pos[a] += w * (party.pos[a] ?? 0);
    }
    for (const a of AXES) pos[a] = tot ? pos[a] / tot : 0;
    return { pos, formedAt: this.g.clock.now() };
  }

  #hold() {
    const e = this.election;
    const proj = this.projected();
    const before = this.coalition ? { ...this.coalition } : null;
    const expectedMarkt = this.#marketFriendliness(this.#bestCoalition(Government.allocate(this.#pollAverage())));
    const shares = {};
    for (const [k, v] of Object.entries(proj.shares)) shares[k] = clamp(v + gauss() * 0.015, 0, 1);
    this.seats = Government.allocate(shares);
    this.prevResult = this.lastResult ? { ts: this.lastResult.ts, shares: this.lastResult.shares, seats: this.lastResult.seats, initial: !!this.lastResult.initial } : null;
    this.lastResult = { ts: this.g.clock.now(), shares, seats: this.seats, turnout: proj.voters, weight: proj.weight, season: e.season };
    e.done = true;
    this.chamber = this.#chamberFrom(shares);
    this.noConf = null;   // ein laufendes Misstrauensvotum bezog sich auf das alte Parlament
    const txt = this.#formGovernment('Neue Regierung nach der Parlamentswahl');
    const top = Object.entries(this.seats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${this.party(k)?.short ?? k} ${v}`).join(' · ');
    this.g.addNews({ id: `wahl-${this.g.clock.now()}`, title: `Wahl in Wiborien: ${top} Sitze. ${txt}`, source: 'Wahlleitung Wiborien', real: false, sentiment: 0, sectors: [], ts: this.g.clock.now() }, false);
    // Markt bewertet die Überraschung: wirtschaftsfreundlicher als erwartet → Stimmung hoch
    const surprise = this.#marketFriendliness(this.coalition) - expectedMarkt;
    this.g.macro.sentiment = nudgeMood(this.g.macro.sentiment, surprise * 0.5);
    for (const s of this.g.stocks.values()) this.g.econ.bumpVol(s, 1.5);
    this.#electionShift(surprise);
    this.history.unshift({ ts: this.g.clock.now(), kind: 'election', text: txt, seats: this.seats, before: before?.parties ?? [] });
    for (const [pid, partyId] of Object.entries(e.votes)) this.g.notify(pid, this.#electionMsg(partyId, { top, surprise, shares }));
    this.g.metaDirty = true;
    this.#push();
  }

  /**
   * Kurswirkung der Wahlüberraschung: wirtschaftsfreundlicher als nach den Umfragen erwartet → Aktien steigen um
   * ELECTION_K je Einheit (Zykliker etwas stärker), zur Hälfte dauerhaft im inneren Wert (economy.eventShift). Vorher wirkte
   * die Wahl nur über die Stimmung (Halbwertszeit 2 Tage) – eine Überraschung von 0,5 bewegte den Index um ≈ 0,2 %
   * (docs/BALANCING.md, Abschnitt 59).
   */
  #electionShift(surprise) {
    const econ = this.g.econ;
    if (!econ?.eventShift || !Number.isFinite(surprise) || Math.abs(surprise) < 0.02) return;
    const run = () => {
      for (const s of this.g.stocks.values()) {
        if (s.kind !== 'stock' || s.delisted) continue;
        const beta = 0.7 + 0.3 * (SECTORS[s.sector]?.gdpSens ?? 1);
        econ.eventShift(s, clamp(ELECTION_K * surprise * beta, -0.05, 0.05), ELECTION_PERM, { closed: false });
      }
    };
    const label = `Wahlergebnis: Regierung ${surprise > 0 ? 'wirtschaftsfreundlicher' : 'weniger wirtschaftsfreundlich'} als erwartet`;
    if (this.g.causes) this.g.causes.with(label, run); else run();
  }

  #pollAverage() {
    const recent = this.polls.slice(0, 3);
    if (!recent.length) return this.projected().shares;
    const out = {};
    for (const p of recent) for (const [k, v] of Object.entries(p.shares)) out[k] = (out[k] ?? 0) + v / recent.length;
    return out;
  }

  #marketFriendliness(coal) {
    if (!coal) return 0;
    const seats = coal.parties.map((id) => [this.party(id), this.seats?.[id] ?? 1]);
    const tot = seats.reduce((a, [, s]) => a + s, 0) || 1;
    return seats.reduce((a, [p, s]) => a + (p?.pos.markt ?? 0) * s, 0) / tot;
  }

  /** Mehrheitskoalition mit möglichst geringer inhaltlicher Spannweite und wenigen Partnern */
  #bestCoalition(seats, exclude = null) {
    // nur Parteien, die es noch gibt (Umfragen können aufgelöste Spielerparteien enthalten)
    const ids = Object.keys(seats).filter((k) => seats[k] > 0 && k !== exclude && this.party(k));
    let best = null, bestScore = Infinity;
    for (let mask = 1; mask < 1 << ids.length; mask++) {
      const set = ids.filter((_, i) => mask & (1 << i));
      if (set.length > 3) continue;
      const total = set.reduce((a, k) => a + seats[k], 0);
      if (total <= SEATS / 2) continue;
      // minimal: ohne einen Partner keine Mehrheit mehr
      if (set.some((k) => total - seats[k] > SEATS / 2)) continue;
      let spread = 0;
      for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) {
        const a = this.party(set[i]).pos, b = this.party(set[j]).pos;
        spread += Math.hypot(...AXES.map((x) => (a[x] ?? 0) - (b[x] ?? 0)));
      }
      const score = spread + 0.25 * (set.length - 1) - total / 1000;
      if (score < bestScore) { bestScore = score; best = set; }
    }
    if (!best) return null;
    const leader = best.reduce((a, k) => (seats[k] > seats[a] ? k : a), best[0]);
    return { parties: best, leader };
  }

  #npcName() { return `${NPC_FIRST[Math.floor(Math.random() * NPC_FIRST.length)]} ${NPC_LAST[Math.floor(Math.random() * NPC_LAST.length)]}`; }

  #formGovernment(reason, silent = false, exclude = null) {
    const c = this.#bestCoalition(this.seats, exclude);
    if (!c) { this.coalition = null; this.ministers = []; return 'Keine Mehrheit – geschäftsführende Regierung'; }
    // Koalitionsvertrag: die drei Vorlagen, die am besten zum Programm passen
    const avg = Object.fromEntries(AXES.map((a) => [a, c.parties.reduce((x, id) => x + (this.party(id).pos[a] ?? 0) * this.seats[id], 0) / c.parties.reduce((x, id) => x + this.seats[id], 0)]));
    const agenda = [...BILLS].map((b) => ({ b, s: (avg[b.axis] ?? 0) + rnd(-0.2, 0.2) - 0.05 * Math.max(0, b.cost) * Math.max(0, avg.markt) })).sort((x, y) => y.s - x.s).slice(0, 3).map((x) => x.b.id);
    const leaderParty = this.party(c.leader);
    const headPlayer = !leaderParty.npc ? this.g.players.get(leaderParty.founder) : null;
    this.coalition = { parties: c.parties, leader: c.leader, head: headPlayer ? headPlayer.name : this.#npcName(), headPid: headPlayer?.id ?? null, agenda, done: [], formedAt: this.g.clock.now(), pos: avg };
    // Ressorts nach Sitzen (D'Hondt), Spielerparteien besetzen mit Mitgliedern
    const quota = c.parties.map((id) => ({ id, s: this.seats[id], n: 0 }));
    const old = this.ministers;
    const assigned = new Set();
    this.ministers = MINISTRIES.map((m) => {
      quota.sort((a, b) => b.s / (b.n + 1) - a.s / (a.n + 1));
      const q = quota[0]; q.n++;
      const party = this.party(q.id);
      let pid = null;
      if (!party.npc) {
        pid = party.members.find((x) => !assigned.has(x)) ?? null;
        if (pid) assigned.add(pid);
      }
      return { ministry: m.id, partyId: q.id, pid, name: pid ? this.g.players.get(pid)?.name : this.#npcName() };
    });
    const names = c.parties.map((id) => this.party(id).short).join('/');
    const txt = `${reason ? `${reason}: ` : ''}Koalition aus ${names}, Regierungschef/in ${this.coalition.head}. Koalitionsvertrag: ${agenda.map((id) => BILLS.find((b) => b.id === id).title).join('; ')}`;
    if (!silent) {
      this.g.log('politics', txt);
      // Koalitionsverhandlungen als Chronik und Koalitionsvertrag als Text (polai.js) – nur Text, die Koalition steht schon
      try { this.g.pol?.ai?.coalition(this.coalition, reason); } catch (e) { console.warn('[politik/ki]', e.message); }
      for (const m of this.ministers) {
        if (m.pid && !old.some((o) => o.pid === m.pid && o.ministry === m.ministry)) {
          const mi = MINISTRIES.find((x) => x.id === m.ministry);
          this.g.notify(m.pid, { kind: 'politics', title: `Du leitest das ${mi.name}`, text: `Interessenkonflikt: Aktien aus ${mi.sectors.map((s) => SECTORS[s].name).join(', ')} darfst du nur noch verkaufen bzw. eindecken, solange du im Amt bist.` });
        }
      }
    }
    this.g.metaDirty = true;
    return txt;
  }

  /** Ist der Handel für einen Spieler wegen eines Amtes gesperrt? (nur Positionsaufbau) */
  checkTrade(p, s, side, acc, qty = 0) {
    if (!p || s.kind !== 'stock') return;
    const m = this.ministers.find((x) => x.pid === p.id);
    if (!m) return;
    const mi = MINISTRIES.find((x) => x.id === m.ministry);
    if (!mi.sectors.includes(s.sector)) return;
    const pos = acc.positions[s.symbol]?.qty ?? 0;
    // abbauen heißt: höchstens bis null – offene Orders in dieselbe Richtung zählen mit
    const open = s.book?.openOrdersOf(acc.id).filter((o) => o.side === side).reduce((a, o) => a + o.qty - o.filled, 0) ?? 0;
    const room = side === 'sell' ? pos : -pos;
    const reduces = room > 0 && open + qty <= room;
    if (!reduces) throw new Error(`Als Leitung des ${mi.name}s darfst du ${SECTORS[s.sector].name}-Aktien nur abbauen (Interessenkonflikt)`);
  }

  officeOf(pid) {
    const m = this.ministers.find((x) => x.pid === pid);
    if (m) return { ministry: MINISTRIES.find((x) => x.id === m.ministry).name, sectors: MINISTRIES.find((x) => x.id === m.ministry).sectors };
    if (this.coalition?.headPid === pid) return { ministry: 'Regierungschef/in', sectors: [] };
    return null;
  }

  /** Abgeordnete aus Spielerparteien: Listenplätze nach Eintritt */
  mps() {
    const out = [];
    for (const pp of this.parties) {
      const n = this.seats?.[pp.id] ?? 0;
      for (const pid of pp.members.slice(0, n)) out.push({ pid, partyId: pp.id });
    }
    return out;
  }

  // ================================================================ Lobbyregister
  lobbyDonate(p, { partyId, amount, sector, direction } = {}) {
    const party = this.party(partyId);
    if (!party) throw new Error('Unbekannte Partei');
    amount = Math.round(Number(amount));
    if (!(amount >= LOBBY_MIN && amount <= 10_000_000)) throw new Error(`Spenden ab ${fmt(LOBBY_MIN)} € (Eintrag ins öffentliche Lobbyregister)`);
    if (!Object.hasOwn(SECTORS, String(sector))) throw new Error('Bitte das Interessengebiet (Sektor) angeben');
    if (this.g.freeCash(p) < amount) throw new Error('Nicht genug freies Guthaben im Hauptdepot (Leerverkaufserlöse und offene Kauforders sind gebunden)');
    const dir = direction === 'minus' ? -1 : 1;
    p.cash -= amount; p.realized -= amount;
    this.g.recordFill({ ts: this.g.clock.now(), owner: p.id, account: p.id, symbol: '-', side: 'fee', qty: 0, price: 0, fee: amount, realized: -amount, kind: 'lobby' });
    if (party.npc) this.npc[party.id].latent += Math.min(0.03, (amount / 1e6) * 0.15);
    else { const pp = this.parties.find((x) => x.id === party.id); pp.funds += amount; }
    this.interest[sector] = (this.interest[sector] ?? 0) + dir * amount;
    const e = { id: uid(3), ts: this.g.clock.now(), name: p.name, pid: p.id, partyId: party.id, party: party.short, amount, sector, direction: dir > 0 ? 'Förderung' : 'Belastung' };
    this.lobby.unshift(e);
    if (this.lobby.length > 300) this.lobby.pop();
    this.g.markDirty(p); this.g.metaDirty = true;
    this.g.log('politics', `Lobbyregister: ${p.name} spendet ${fmt(amount)} € an ${party.short} (Interesse: ${SECTORS[sector].name})`);
    this.g.prog.event(p, 'lobby');
    try { this.g.pol?.ai?.donation(p, party, e); } catch (err) { console.warn('[politik/ki]', err.message); }   // auffällige Spende: Börsenzeitung (polai.js)
    return { entry: e, government: this.view(p) };
  }

  /** Gewicht einer Vorlage aus Lobbyinteressen (für die Auswahl der nächsten Vorlage) */
  lobbyWeight(bill) {
    let w = 0;
    for (const [sec, eff] of Object.entries(bill.effects ?? {})) w += Math.sign(eff) * (this.interest[sec] ?? 0) / 100_000;
    return clamp(w, -0.5, 1.5);
  }

  // ================================================================ Haushalt
  riskPremium() {
    const b = this.budget;
    return Math.max(0, (b.debt - 80) * 0.025) + Math.max(0, (b.deficit - 3) * 0.15) + (b.crisis ? 0.3 : 0);
  }

  /**
   * Gesetz tritt in Kraft: Haushaltswirkung (in % des BIP p. a.); area: Haushaltsbereich (budgetcore.js) nur für die
   * Aufschlüsselung. Die Kosten kommen in den Aufbau (budget.pending) und erreichen das strukturelle Defizit über einige
   * Wochen (LAW_PHASE_IN_RATE) – vorher sprang das Defizit am Tag des Inkrafttretens um die vollen Kosten.
   */
  applyCost(cost, area = null) {
    if (Number.isFinite(cost)) { this.budget.pending = (Number.isFinite(this.budget.pending) ? this.budget.pending : 0) + cost; noteLawPending(this.budget, cost, area); }
    this.g.metaDirty = true;
  }

  /**
   * Einmalige Ausgabe (z. B. Firmenförderung, firmmarket.js): betrag in Mrd. W$ (negativ = Einnahme). Wirkt sofort im
   * strukturellen Defizit und wird mit CONSOLIDATION_RATE gegenfinanziert; der Anstoß ist so bemessen, dass die Summe
   * über die Zeit genau dem Betrag entspricht (Fläche = Anstoß / Rate). Kein Aufbau wie bei Gesetzen.
   */
  applyOneOff(bn, area = null) {
    const gdp = hhOf(this.budget, this.g).gdpNom;
    if (!Number.isFinite(bn) || !bn || !(gdp > 0)) return;
    const cost = (bn / gdp) * 100 * CONSOLIDATION_RATE;
    this.budget.structural = (Number.isFinite(this.budget.structural) ? this.budget.structural : 0.6) + cost;
    noteLawCost(this.budget, cost, area);
    this.g.metaDirty = true;
  }

  /** Abgeltungsteuer der Spieler (tax.js) für die Haushaltsübersicht mitzählen – ändert nichts an Defizit oder Schulden */
  notePlayerTax(delta) { notePlayerTax(this.budget, delta, this.g); }

  /** Aufgeschlüsselter Haushalt (budget.js) */
  budgetView() { return budgetView(this); }

  #stepBudget(dtYears) {
    const b = this.budget, m = this.g.macro;
    const pub = m.published ?? m;
    // Ein ungültiger Wert (NaN) würde Rating, Risikoaufschlag und alle Anleihen dauerhaft verderben
    const fin = (x, d) => (Number.isFinite(x) ? x : d);
    b.debt = fin(b.debt, 62); b.structural = fin(b.structural, 0.6); b.deficit = fin(b.deficit, 1.8);
    b.history ??= [];
    const y10 = fin(this.g.assets?.curve().y10, 3);
    const interest = b.debt * (0.7 * 2.4 + 0.3 * y10) / 100;      // Altschulden mit Altzins, Neuschulden zu Marktzins
    // Gesetze im Aufbau: Anteil LAW_PHASE_IN_RATE · dt geht ins strukturelle Defizit über
    b.pending = fin(b.pending, 0);
    const flow = b.pending * stepShare(LAW_PHASE_IN_RATE, dtYears);
    b.pending -= flow; b.structural += flow;
    if (Math.abs(b.pending) < 1e-4) b.pending = 0;
    // Konjunktur- und Arbeitsmarktkomponente laufen den veröffentlichten Daten verzögert nach (Steuern, Arbeitslosengeld):
    // vorher sprang das Defizit mit jeder Veröffentlichung um bis zu 0,5 Pp.
    const tgt = cyclicalTargets(pub);
    b.cycS ??= { ...tgt };
    const ka = stepShare(CYC_ADJUST_RATE, dtYears);
    b.cycS.cyc = fin(b.cycS.cyc + (tgt.cyc - b.cycS.cyc) * ka, tgt.cyc);
    b.cycS.un = fin(b.cycS.un + (tgt.un - b.cycS.un) * ka, tgt.un);
    const s0 = b.structural, cyc = b.cycS.cyc, un = b.cycS.un;
    b.deficit = fin(s0 + cyc + un + interest, b.deficit);
    const nominal = fin((pub.gdp + pub.inflation) / 100, 0.03);
    b.debt = clamp(fin(b.debt + (b.deficit - b.debt * nominal) * dtYears, b.debt), 10, 250);
    // Konsolidierung Richtung Primärüberschuss: neue Lasten sind nach einer Legislatur (zwei Saisons) zur Hälfte gegenfinanziert
    // (vorher Rate 6 je Jahr: nach 29 Handelstagen halbiert – das Defizit schwankte binnen 120 Tagen zwischen 0,7 und 4,8 %)
    b.structural += (CONSOLIDATION_TARGET - b.structural) * stepShare(CONSOLIDATION_RATE, dtYears);
    const before = b.rating;
    const rp = this.riskPremium();
    b.rating = ratingOf(rp);
    const crisis = rp > 1.2;
    if (crisis !== b.crisis) {
      b.crisis = crisis;
      const txt = crisis ? `Haushaltskrise: Risikoaufschlag für Wiborien-Anleihen steigt auf ${rp.toFixed(2).replace('.', ',')} Prozentpunkte` : 'Haushaltskrise überwunden – Risikoaufschläge sinken';
      this.g.addNews({ id: `budget-${this.g.clock.now()}`, title: txt, source: 'Finanzministerium', real: false, sentiment: crisis ? -0.6 : 0.4, sectors: ['banks'], ts: this.g.clock.now() }, true);
    }
    if (before && before !== b.rating) {
      const up = RATINGS.findIndex(([, r]) => r === b.rating) < RATINGS.findIndex(([, r]) => r === before);
      const txt = `Ratingagentur Meridian ${up ? 'hebt' : 'senkt'} die Bonität Wiboriens von ${before} auf ${b.rating} (Schulden ${b.debt.toFixed(1).replace('.', ',')} % des BIP, Defizit ${b.deficit.toFixed(1).replace('.', ',')} %)`;
      this.g.addNews({ id: `rating-${this.g.clock.now()}`, title: txt, source: 'Ratingagentur Meridian', real: false, sentiment: up ? 0.3 : -0.4, sectors: ['banks'], ts: this.g.clock.now() }, false);
      for (const s of this.g.stocks.values()) if (s.kind === 'bond') this.g.econ.bumpVol(s, 2);
    }
    b.history.push({ day: this.g.day, debt: +b.debt.toFixed(2), deficit: +b.deficit.toFixed(2), rp: +rp.toFixed(3), i: Number.isFinite(interest) ? +interest.toFixed(3) : null });
    if (b.history.length > 120) b.history.shift();
    // Aufschlüsselung (budget.js): nur mitschreiben, nichts von oben wird verändert
    try { afterStep(this, { s: s0, cyc, un, i: interest, dt: dtYears, nominal }); } catch (e) { console.warn('[haushalt]', e.message); }
  }

  /** Meldung „Wahlergebnis“ an einen Wähler: Sitze, Abschneiden der eigenen Partei, neue Regierung, Marktreaktion */
  #electionMsg(partyId, { top, surprise, shares }) {
    const c = this.coalition;
    const my = this.party(partyId);
    const seats = this.seats?.[partyId] ?? 0;
    const share = `${(Number(shares?.[partyId] ?? 0) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
    const role = !my ? null : !seats ? `nicht im Parlament (${share}, unter der Hürde)` : c?.parties.includes(partyId) ? `${seats} Sitze (${share}) – in der Regierung` : `${seats} Sitze (${share}) – in der Opposition`;
    const names = c ? c.parties.map((id) => this.party(id)?.short ?? id).join('/') : null;
    const mood = Math.abs(surprise) < 0.05 ? 'wie erwartet' : surprise > 0 ? 'wirtschaftsfreundlicher als erwartet – Rückenwind für die Kurse' : 'weniger wirtschaftsfreundlich als erwartet – Gegenwind für die Kurse';
    const head = c ? `Neue Regierung: ${names}, Regierungschef/in ${c.head}.` : 'Keine Mehrheit – die Regierung bleibt geschäftsführend im Amt.';
    const text = `${head}${my ? ` Deine Wahl ${my.short}: ${role}.` : ''} Für den Markt fällt das Ergebnis ${mood} aus. Sitze: ${top}.`;
    const facts = [
      ['Sitze', top],
      my && ['Deine Partei', `${my.short}: ${role}`, seats && c?.parties.includes(partyId) ? 'pos' : null],
      ['Regierung', c ? `${names}, Regierungschef/in ${c.head}` : 'keine Mehrheit, geschäftsführend'],
      c?.agenda?.length && ['Koalitionsvertrag', c.agenda.map((id) => BILLS.find((b) => b.id === id)?.title ?? id).join('; ')],
      ['Marktreaktion', mood.replace(/ –.*$/, '')],
    ];
    return { kind: 'politics', title: c ? `Wahlergebnis: Regierung ${names}`.slice(0, 45) : 'Wahlergebnis: keine Mehrheit', text, facts, action: { polTab: 'parteien', label: 'Parteien & Wahl' } };
  }

  // ================================================================ Misstrauensvotum
  #maybeNoConfidence() {
    if (this.noConf || !this.coalition) return;
    const proj = this.npcShares();
    const approval = this.coalition.parties.reduce((a, id) => a + (proj[id] ?? 0), 0);
    if (approval > 0.38 || Math.random() > 0.25) return;
    const alt = this.#bestCoalition(this.seats, this.coalition.leader);
    if (!alt) return;
    const dur = this.cfg.billVoteMin * 60_000 * 0.5;
    const altSeats = alt.parties.reduce((a, id) => a + this.seats[id], 0);
    this.noConf = { id: uid(3), alt, endsAt: this.g.clock.now() + dur, votes: {}, baseline: clamp(altSeats / SEATS - 0.03, 0, 1), approval };
    try { this.g.pol?.ai?.noConf(this.noConf); } catch (e) { console.warn('[politik/ki]', e.message); }   // Begründung und Erwiderung (polai.js)
    const txt = `Konstruktives Misstrauensvotum beantragt: ${alt.parties.map((id) => this.party(id).short).join('/')} wollen die Regierung ablösen (Zustimmung zur Regierung ${Math.round(approval * 100)} %)`;
    this.g.addNews({ id: `mv-${this.g.clock.now()}`, title: txt, source: 'Parlament von Wiborien', real: false, sentiment: -0.2, sectors: [], ts: this.g.clock.now() }, true);
    this.g.log('politics', txt);
    this.g.metaDirty = true;
    this.#push();
  }

  voteNoConfidence(p, yes) {
    const nc = this.noConf;
    if (!nc) throw new Error('Kein laufendes Misstrauensvotum');
    nc.votes[p.id] = !!yes;
    this.g.metaDirty = true;
    return this.view(p);
  }

  #closeNoConfidence() {
    const nc = this.noConf;
    const votes = Object.values(nc.votes);
    const w = this.#playerWeight(votes.length);
    const share = (1 - w) * clamp(nc.baseline + gauss() * 0.04, 0, 1) + w * (votes.length ? votes.filter(Boolean).length / votes.length : 0);
    this.noConf = null;
    let txt;
    if (share > 0.5) {
      txt = this.#formGovernment('Misstrauensvotum erfolgreich', false, this.coalition?.leader);
      for (const s of this.g.stocks.values()) this.g.econ.bumpVol(s, 1.4);
      this.history.unshift({ ts: this.g.clock.now(), kind: 'noConfidence', text: txt, seats: this.seats });
    } else txt = `Misstrauensvotum gescheitert (${Math.round(share * 100)} % Ja) – die Regierung bleibt im Amt`;
    this.g.addNews({ id: `mv-end-${this.g.clock.now()}`, title: txt, source: 'Parlament von Wiborien', real: false, sentiment: 0, sectors: [], ts: this.g.clock.now() }, false);
    const ok = share > 0.5, pct = Math.round(share * 100);
    const alt = nc.alt.parties.map((id) => this.party(id)?.short ?? id).join('/');
    const n = votes.length, yes = votes.filter(Boolean).length;
    for (const [pid, mine] of Object.entries(nc.votes)) {
      const right = mine === ok;
      this.g.notify(pid, {
        kind: 'politics', title: `Misstrauensvotum ${ok ? 'erfolgreich' : 'gescheitert'}: ${pct} % Ja`,
        text: `${ok ? `${alt} lösen die Regierung ab. ${txt}.` : `${txt}.`} Du hast mit ${mine ? 'Ja' : 'Nein'} gestimmt und ${right ? 'richtig gelegen' : 'wurdest überstimmt'}.${ok ? ' Ein Regierungswechsel macht die Kurse vorübergehend schwankungsfreudiger.' : ''}`,
        facts: [
          ['Ergebnis', `Ja ${pct} % · Nein ${100 - pct} %`, ok ? 'pos' : 'neg'],
          ['Spielerstimmen', `${yes} Ja · ${n - yes} Nein`],
          ['Deine Stimme', `${mine ? 'Ja' : 'Nein'} – ${right ? 'richtig' : 'überstimmt'}`, right ? 'pos' : 'neg'],
          ['Regierung', ok && this.coalition ? `${this.coalition.parties.map((id) => this.party(id)?.short ?? id).join('/')}, Regierungschef/in ${this.coalition.head}` : 'bleibt im Amt'],
        ],
        action: { polTab: 'parteien', label: 'Parteien & Wahl' },
      });
    }
    this.g.metaDirty = true;
    this.#push();
  }

  /** Admin: Wahl sofort abhalten (Neuwahl: beginnt eine neue Legislatur, die nächste reguläre Wahl ist in TERM_SEASONS Saisons) */
  holdNow() {
    this.#ensureElection();
    const n = this.g.season.n;
    if (this.election.done || this.election.season !== n) this.election = { season: n, at: this.g.clock.now(), votes: {}, done: false };
    this.termAnchor = n;
    this.#hold();
  }

  /**
   * Halbzeit der Legislatur (Beginn der Saison ohne Wahl): Der Koalitionsausschuss zieht Bilanz und ersetzt erledigte
   * Vorhaben des Koalitionsvertrags durch neue. Ohne ein umgesetztes Vorhaben gibt es Streit (die Regierungsparteien
   * verlieren in den Umfragen), bei guter Bilanz Rückenwind. So bleibt die Politik auch in der Saison ohne Wahl in Bewegung.
   */
  #midterm() {
    const c = this.coalition;
    if (!c) return;
    const agenda = c.agenda ?? [];
    const done = agenda.filter((id) => c.done?.includes(id));
    const open = agenda.filter((id) => !c.done?.includes(id));
    const avg = c.pos ?? {};
    const inForce = (id) => !!this.g.pol?.inForceKey?.(id);
    const fresh = [...BILLS].filter((b) => !agenda.includes(b.id) && !inForce(b.id))
      .map((b) => ({ b, s: (avg[b.axis] ?? 0) + rnd(-0.2, 0.2) - 0.05 * Math.max(0, b.cost) * Math.max(0, avg.markt ?? 0) }))
      .sort((x, y) => y.s - x.s).slice(0, Math.max(0, 3 - open.length)).map((x) => x.b.id);
    c.agenda = [...open, ...fresh];
    c.done = [];
    const names = c.parties.map((id) => this.party(id)?.short ?? id).join('/');
    const neu = fresh.map((id) => BILLS.find((b) => b.id === id)?.title).filter(Boolean);
    const tone = done.length === 0 ? 'streit' : done.length >= 2 ? 'gut' : 'mittel';
    const d = tone === 'streit' ? -0.03 : tone === 'gut' ? 0.02 : 0;
    if (d) for (const id of c.parties) if (this.npc[id]) this.npc[id].latent += d;
    c.midterm = { season: this.g.season.n, done: done.length, total: agenda.length, tone, ts: this.g.clock.now() };
    const head = tone === 'streit'
      ? `Halbzeit der Legislatur: Streit im Koalitionsausschuss – ${names} haben noch kein Vorhaben umgesetzt`
      : `Halbzeitbilanz der Koalition ${names}: ${done.length} von ${agenda.length} Vorhaben umgesetzt`;
    const txt = `${head}${neu.length ? `. Neu im Arbeitsprogramm: ${neu.join('; ')}` : ''}. Nächste Parlamentswahl in Saison ${this.electionSeasonFrom(this.g.season.n)}.`;
    this.g.addNews({ id: `halbzeit-${this.g.clock.now()}`, title: txt, source: 'Parlament von Wiborien', real: false, sentiment: tone === 'streit' ? -0.2 : 0.1, sectors: [], ts: this.g.clock.now() }, false);
    this.g.log('politics', txt);
    this.history.unshift({ ts: this.g.clock.now(), kind: 'midterm', text: txt });
    this.g.metaDirty = true;
  }

  // ================================================================ Takt
  newDay() {
    const dt = 1 / this.cfg.daysPerYear;
    this.#ensureElection();
    // Halbzeitbilanz einmal zu Beginn jeder Saison ohne Wahl (nicht direkt nach einem Regierungswechsel in dieser Saison)
    const sn = this.g.season.n;
    if (this.coalition && this.midterm !== sn && !this.isElectionSeason(sn)) {
      this.midterm = sn;
      if (!(this.coalition.formedAt >= this.g.season.startedAt)) this.#midterm();
    }
    this.#driftPolls(dt);
    this.#stepBudget(dt);
    for (const k of Object.keys(this.interest)) { this.interest[k] *= 0.97; if (Math.abs(this.interest[k]) < 100) delete this.interest[k]; }
    const e = this.election;
    const campaign = !e.done && e.at - this.g.clock.now() < (this.g.season.endsAt - this.g.season.startedAt) * 0.25;
    if (campaign && !e.duel && e.at - this.g.clock.now() < (this.g.season.endsAt - this.g.season.startedAt) * 0.12) this.#tvDuel();
    if (campaign || this.g.day % 3 === 0) this.#publishPoll();
    if (this.g.day % 5 === 0) this.#maybeNoConfidence();
    // Spielerparteien ohne Mitglieder entfernen, Gründer nachbesetzen
    for (const pp of [...this.parties]) { pp.members = pp.members.filter((m) => this.g.players.has(m)); if (!pp.members.length) this.#dissolve(pp); else if (!pp.members.includes(pp.founder)) pp.founder = pp.members[0]; }
  }

  /** Wahlkampf-Endspurt: TV-Duell der beiden stärksten Parteien kurz vor der Wahl */
  #tvDuel() {
    const e = this.election;
    e.duel = true;
    const top = NPC_PARTIES.map((p) => ({ p, s: this.npc[p.id].latent })).sort((a, b) => b.s - a.s).slice(0, 2);
    if (top.length < 2) return;
    const w = Math.random() < 0.5 ? 0 : 1;
    this.npc[top[w].p.id].latent += 0.06;
    this.npc[top[1 - w].p.id].latent -= 0.05;
    const txt = `TV-Duell vor der Wahl: ${top[w].p.short} überzeugt gegen ${top[1 - w].p.short} – Wahlkampf-Endspurt in Wiborien`;
    const n = { id: `duell-${this.g.clock.now()}`, title: txt, source: 'Wahlkampf', real: false, sentiment: 0, sectors: [], ts: this.g.clock.now() };
    this.g.addNews(n, false);
    try { this.g.pol?.ai?.duel({ winner: top[w].p, loser: top[1 - w].p, news: n }); } catch (e) { console.warn('[politik/ki]', e.message); }   // Protokoll (polai.js)
    this.g.log('politics', txt);
    this.g.metaDirty = true;
  }

  /** läuft gerade der Wahlkampf (letztes Viertel vor der Wahl)? */
  inCampaign() {
    const e = this.election;
    return !!e && !e.done && e.at - this.g.clock.now() < (this.g.season.endsAt - this.g.season.startedAt) * 0.25;
  }

  /** Wahlkampf am Wochenende: Kundgebungen, Interviews, Umfragen – kleine Stimmungsverschiebungen */
  weekendCampaign() {
    if (!this.inCampaign()) return null;
    const p = NPC_PARTIES[Math.floor(Math.random() * NPC_PARTIES.length)];
    const good = Math.random() < 0.55;
    this.npc[p.id].latent += good ? 0.03 : -0.03;
    const txt = good
      ? `Wahlkampf am Wochenende: Volle Plätze bei Kundgebung der ${p.short} – Umfrageinstitute sehen Rückenwind`
      : `Wahlkampf am Wochenende: Patzer im Sonntagsinterview – ${p.short} in der Defensive`;
    const n = { id: `wk-${this.g.clock.now()}`, title: txt, source: 'Wahlkampf', real: false, sentiment: 0, sectors: [], ts: this.g.clock.now() };
    this.g.addNews(n, false);
    try { this.g.pol?.ai?.rally({ party: p, good, news: n }); } catch (e) { console.warn('[politik/ki]', e.message); }   // Szene (polai.js)
    this.#publishPoll();
    return txt;
  }

  tick() {
    this.#ensureElection();
    const now = this.g.clock.now();
    if (!this.election.done && now >= this.election.at) this.#hold();
    if (this.noConf && now >= this.noConf.endsAt) this.#closeNoConfidence();
  }

  /** Erwartung des Marktes, dass die Länderkammer zustimmt */
  chamberApproval(bill) {
    const pos = this.chamber?.pos ?? { markt: 0, staat: 0, oeko: 0 };
    const s = supportOf({ pos }, bill);
    return normCdf((s - 0.45) / 0.12);
  }

  /** Erwarteter Ja-Anteil im Parlament (Fraktionen nach Sitzen) */
  baseline(bill) {
    let yes = 0, tot = 0;
    for (const [id, x] of Object.entries(this.partyStance(bill))) { yes += x.seats * x.yes; tot += x.seats; }
    return tot ? yes / tot : 0.5;
  }

  /** Erwarteter Ja-Anteil je Fraktion (Grundlage von baseline; Halbrund der Abstimmung, viz/hemicycle.js) */
  partyStance(bill) {
    const gov = new Set(this.coalition?.parties ?? []);
    const agenda = this.coalition?.agenda?.includes(bill.id);
    const out = {};
    for (const [id, n] of Object.entries(this.seats ?? {})) {
      const party = this.party(id);
      if (!party) continue;
      const lobby = gov.has(id) ? clamp(this.lobbyWeight(bill) * 0.05, -0.05, 0.08) : 0;
      out[id] = { seats: n, yes: clamp(supportOf(party, bill, { gov: gov.has(id), agenda }) + lobby, 0, 1) };
    }
    return out;
  }

  #budgetViewSafe() { try { return budgetView(this); } catch (e) { console.warn('[haushalt]', e.message); return null; } }

  view(p) {
    this.#ensureElection();
    const proj = this.projected();
    const parties = this.allParties().map((x) => ({
      id: x.id, name: x.name, short: x.short, color: x.color, pos: x.pos, npc: x.npc,
      members: x.npc ? undefined : x.members.length, founder: x.npc ? undefined : this.g.players.get(x.founder)?.name ?? null,
      memberNames: x.npc ? undefined : x.members.map((m) => this.g.players.get(m)?.name).filter(Boolean),
      funds: x.npc ? undefined : x.funds, onBallot: x.npc || x.members.length >= MIN_MEMBERS_BALLOT,
      seats: this.seats?.[x.id] ?? 0, projected: proj.shares[x.id] ?? 0, poll: this.polls[0]?.shares[x.id] ?? null,
      program: this.g.pol?.ai?.programOf(x.id) ?? null,   // Wahlprogramm (polai.js)
    }));
    const e = this.election;
    const nc = this.noConf;
    return {
      parties, seatsTotal: SEATS, threshold: THRESHOLD, minMembers: MIN_MEMBERS_BALLOT, foundCost: FOUND_COST, lobbyMin: LOBBY_MIN,
      coalition: this.coalition ? {
        parties: this.coalition.parties, leader: this.coalition.leader, head: this.coalition.head, formedAt: this.coalition.formedAt,
        agenda: this.coalition.agenda.map((id) => ({ id, title: BILLS.find((b) => b.id === id)?.title, done: this.coalition.done?.includes(id) })),
        seats: this.coalition.parties.reduce((a, id) => a + (this.seats?.[id] ?? 0), 0),
        declaration: this.coalition.declaration ?? null,
        talks: this.coalition.talks ?? null,   // Koalitionsverhandlungen und -vertrag (polai.js)
        midterm: this.coalition.midterm ?? null,   // Halbzeitbilanz der Legislatur
      } : null,
      ministers: this.ministers.map((m) => ({ ...MINISTRIES.find((x) => x.id === m.ministry), party: this.party(m.partyId)?.short, name: m.name, player: !!m.pid })),
      polls: this.polls.slice(0, 10).map((x) => ({ ts: x.ts, day: x.day, institute: x.institute, shares: x.shares })),
      election: { at: e.at, done: e.done, season: e.season, open: this.electionOpen(), termSeasons: TERM_SEASONS, next: this.nextElection(), voters: Object.keys(e.votes).length, myVote: p ? e.votes[p.id] ?? null : undefined, weight: proj.weight, pledges: e.done ? null : e.pledges ?? null },
      lastResult: this.lastResult,
      prevResult: this.prevResult,
      chamber: this.chamber,
      budget: { ...this.budget, hh: undefined, history: this.budget.history.slice(-60), riskPremium: this.riskPremium(), breakdown: this.#budgetViewSafe() },
      lobby: this.lobby.slice(0, 50).map(({ pid, ...x }) => x),
      noConfidence: nc ? { id: nc.id, endsAt: nc.endsAt, alt: nc.alt.parties.map((id) => this.party(id)?.short), voters: Object.keys(nc.votes).length, myVote: p ? nc.votes[p.id] : undefined, motion: nc.motion ?? null, reply: nc.reply ?? null } : null,
      history: this.history.slice(0, 10),
      me: p ? { party: p.party ?? null, office: this.officeOf(p.id), mp: this.mps().some((x) => x.pid === p.id), civic: p.civic?.season === this.g.season?.n ? p.civic.pts : 0, founder: !!this.parties.find((x) => x.id === p.party && x.founder === p.id) } : null,
    };
  }
}
