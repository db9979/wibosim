// Parlament von Wiborien (fiktiv): Gesetzgebungsverfahren mit Erster Lesung, Ausschuss (ggf. Kompromissfassung),
// Abstimmung (Spielerstimmen gewichtet, Quorum, verdeckte Schlussphase, Interessenregister), Länderkammer und
// Normenkontrolle durch das Verfassungsgericht. Mehrere Vorlagen sind gleichzeitig in verschiedenen Stufen.
// Der Markt preist für jede Vorlage die Wahrscheinlichkeit ein, dass sie am Ende in Kraft tritt.
// Vorlagen kommen aus dem Koalitionsvertrag, von Spielern (Bausteine + Mitzeichner) oder aus dem Katalog –
// gewichtet nach Lobbyinteressen und Themen aus den echten Nachrichten.
import { tokenize } from './newsanalysis.js';
import { BILLS, SECTORS, BILL_TEMPLATES, SECTOR_PHRASE, POLICY_HALF_LIFE_YEARS } from './world.js';
import { addPolicyEffect } from './fundamentals.js';
import { rnd, gauss, clamp, normCdf, uid, fmt, pctDe } from './util.js';
import { areaOf } from '../public/js/budgetcore.js';
import { PolAi } from './polai.js';
import { deNum, deInt, fitText } from './inboxtext.js';

/** Markterwartung lesbar: unter 1 % bzw. über 99 % nicht als glatte 0 % oder 100 % zeigen */
const expectPct = (p) => (!Number.isFinite(p) ? '–' : p < 0.005 ? 'unter 1 %' : p > 0.995 ? 'über 99 %' : `${Math.round(p * 100)} %`);

/**
 * Streuung des Ja-Anteils der Fraktionen um die Grundhaltung (Standardabweichung). Früher 0,04: Der Ausgang war fast sicher,
 * und schon wenige Spielerstimmen kippten die Erwartung von 50 % auf nahezu 100 %. Mit 0,10 bleiben Abweichler und
 * Überraschungen plausibel, und eine einzelne Stimme verschiebt die Erwartung nur stetig.
 */
export const NPC_SD = 0.1;
const SOURCE = 'Parlament von Wiborien';
const CHAMBER = 'Länderkammer';
const COURT = 'Verfassungsgericht von Wiborien';
const COMPLAINT_P = 0.7;          // Wahrscheinlichkeit einer Normenkontrollklage bei rechtlich umstrittenen Gesetzen
const STAGES = {
  lesung:        { label: 'Erste Lesung', f: 0.15 },
  ausschuss:     { label: 'Ausschussberatung', f: 0.25 },
  abstimmung:    { label: 'Abstimmung im Parlament', f: 1 },
  laenderkammer: { label: 'Länderkammer', f: 0.25 },
  gericht:       { label: 'Verfassungsgericht', f: 0.35 },
};
export const STAGE_LABELS = Object.fromEntries(Object.entries(STAGES).map(([k, v]) => [k, v.label]));
const DAY = 86_400_000;

// ---------------------------------------------------------------- Texte für den Posteingang
const pc0 = (x) => `${deInt(Number(x ?? 0) * 100)} %`;
/** Gewinnwirkung je Branche: „+6 %“, „−2,5 %“ */
const effPct = (x) => `${x > 0 ? '+' : '−'}${deNum(Math.abs(x * 100), 0, 1)} %`;
/** „Medien +6 %, Werbung +3 %“ – die stärksten Wirkungen zuerst */
export function effectsTxt(effects, max = 4) {
  const list = Object.entries(effects ?? {}).filter(([, v]) => Math.abs(v) >= 0.001).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const txt = list.slice(0, max).map(([k, v]) => `${SECTORS[k]?.name ?? k} ${effPct(v)}`).join(', ');
  return list.length > max ? `${txt} und ${list.length - max} weitere` : txt;
}

/**
 * Gewinnwirkung beschlossener Gesetze (und Studienergebnisse) je Aktie: Name statt interner ID (politics.js billTitle),
 * startDay = Inkrafttreten (ab dann wirkt es auf den Gewinn), passedDay = Beschluss (Datum wie auf der Politik-Seite).
 */
export function policyView(g, f) {
  return (f?.policy ?? []).map((x) => {
    const law = !/^(?:studie-|strat:|wettbewerb:)/.test(String(x.bill ?? ''));   // Studien, Strategie der Firma (npcstrat.js), Wettbewerb (npcguide.js)
    return {
      bill: g.pol?.billTitle?.(x.bill) ?? x.bill, pct: (Math.exp(x.log) - 1) * 100, startDay: x.startDay,
      passedDay: law ? x.startDay - (g.cfg.inForceDays ?? 0) : null,
    };
  });
}

export class Politics {
  constructor(g, saved) {
    this.g = g;
    const sv = saved ?? {};
    // Altstand (eine Vorlage) übernehmen
    // (der Altstand kannte keine Länderkammer – ohne chamberP würde die Wahrscheinlichkeit NaN und die Vorlage immer scheitern)
    this.pipeline = sv.pipeline ?? (sv.cur ? [{ chamberP: 1, ...sv.cur, bill: { ...sv.cur.bill, effects: { ...sv.cur.bill?.effects } }, stage: 'abstimmung', stageEndsAt: sv.cur.endsAt, pParl: sv.cur.p, source: 'catalog' }] : []);
    this.laws = sv.laws ?? [];
    this.history = sv.history ?? [];
    this.proposals = sv.proposals ?? [];
    this.salience = sv.salience ?? {};
    // Geltende Gesetze je Schlüssel (Katalog: Vorlagen-ID, Spieler: Baustein + Branche). Ein geltendes Gesetz wird nicht
    // erneut vorgelegt; stattdessen kann eine Aufhebung kommen, die genau die damalige Wirkung zurücknimmt.
    // Ältere Spielstände kannten das nicht: dort aus der Chronik ableiten (jede beschlossene Vorlage gilt einmal).
    this.inForce = sv.inForce ?? Politics.#fromHistory(this.history);
    /** Lobbyregister (öffentlich): Spielerfirmen, die für oder gegen eine Vorlage geworben haben (neueste zuerst) */
    this.lobbyReg = Array.isArray(sv.lobbyReg) ? sv.lobbyReg : [];
    this.frontrun = new Set();
    /** KI-Texte rund um Parlament und Regierung (polai.js) */
    this.ai = new PolAi(this, sv.ai);
  }

  static #fromHistory(history) {
    const out = {};
    for (const h of [...history].reverse()) {
      if (!h.billId) continue;
      if (String(h.billId).startsWith('repeal:')) { if (h.passed) delete out[h.billId.slice(7)]; continue; }
      const tpl = BILLS.find((b) => b.id === h.billId);
      if (!h.passed || !tpl) continue;
      out[tpl.id] = { key: tpl.id, billId: tpl.id, title: tpl.title, axis: tpl.axis, since: h.ts, day: null, effects: { ...tpl.effects }, applied: {}, macro: { ...(tpl.macro ?? {}) }, cost: tpl.cost ?? 0 };
    }
    return out;
  }
  get cfg() { return this.g.cfg; }
  get gov() { return this.g.gov; }
  snapshot() { return { pipeline: this.pipeline, laws: this.laws.slice(-50), history: this.history.slice(0, 50), proposals: this.proposals, salience: this.salience, inForce: this.inForce, lobbyReg: this.lobbyReg.slice(0, 40), ai: this.ai.snapshot() }; }

  /** Schlüssel einer Vorlage: gleiche Schlüssel = gleiches Gesetz (Katalog: ID, Spielervorlage: Baustein + Branche) */
  static keyOf(bill) { return bill.repeals ?? bill.key ?? bill.id; }
  /**
   * Lesbarer Name zu einer Gesetzes-ID, wie sie an den Gewinnwirkungen der Aktien steht (fundamentals.js policy[].bill):
   * Beschlüsse und geltende Gesetze (mit Kompromissfassung), Katalog, Aufhebungen; Studienergebnisse (corporate.js
   * „studie-…“) als „Studie …“. Unbekannt: die ID selbst – nie ein leerer Text.
   */
  billTitle(id) {
    const k = String(id ?? '');
    if (k.startsWith('studie-')) return `Studie ${k.slice(7)}`;
    if (k.startsWith('strat:')) return `Strategie: ${k.slice(6)}`;   // Gewinnwirkung der Firmenstrategie (npcstrat.js)
    if (k.startsWith('wettbewerb:')) return `Wettbewerb: ${k.slice(11)}`;   // Erfolg oder Rückschlag eines Wettbewerbers (npcguide.js)
    const t = this.history.find((h) => h.billId === k && h.passed)?.title
      ?? Object.values(this.inForce).find((r) => r.billId === k)?.title
      ?? this.laws.find((l) => l.billId === k)?.title
      ?? BILLS.find((b) => b.id === k)?.title;
    if (t) return t;
    if (k.startsWith('repeal:')) return `Aufhebung: ${this.billTitle(k.slice(7))}`;
    return k;
  }
  /** gilt ein Gesetz mit diesem Schlüssel bereits? */
  inForceKey(key) { return Object.hasOwn(this.inForce, key); }

  /** Aufhebungsvorlage zu einem geltenden Gesetz: Wirkung, Kosten und (noch nicht abgeklungene) Makrowirkung mit umgekehrtem Vorzeichen */
  #repealOf(rec) {
    const effects = Object.fromEntries(Object.entries(rec.effects).map(([sec, v]) => [sec, +(1 / (1 + v) - 1).toFixed(4)]));
    // Makrowirkung klingt mit POLICY_HALF_LIFE_YEARS ab (world.js) – nur der Rest wird zurückgenommen
    const years = rec.day != null ? Math.max(0, this.g.day - rec.day) / this.cfg.daysPerYear : 1;
    const left = Math.pow(0.5, years / POLICY_HALF_LIFE_YEARS);
    const macro = Object.fromEntries(Object.entries(rec.macro ?? {}).map(([k, v]) => [k, +(-v * left).toFixed(3)]).filter(([, v]) => v));
    const base = rec.title.replace(/ \(Kompromissfassung\)$/, '');
    return { id: `repeal:${rec.key}`, repeals: rec.key, title: `Aufhebung: ${base}`, axis: rec.axis, axisSign: -1, effects, macro, cost: -(rec.cost ?? 0), legal: 0 };
  }

  /** laufende Abstimmung (Stufe „abstimmung“) */
  get cur() { return this.pipeline.find((e) => e.stage === 'abstimmung') ?? null; }

  // ================================================================ Wahrscheinlichkeiten
  #activePlayers() {
    const since = this.g.clock.now() - 7 * DAY;
    let n = 0;
    for (const p of this.g.players.values()) if (!p.banned && (p.lastSeen ?? 0) > since) n++;
    return n;
  }
  /**
   * Gewicht der Spielerstimmen im Parlament: stetig mit der Zahl n der zählenden Stimmen, ohne Quorum-Stufe –
   * playerWeight · n / (n + ref), ref = max(10, 30 % der aktiven Spieler). Früher galt w = 0 unter dem Quorum (3) und
   * danach sofort ≈ 0,22: Die dritte Stimme bewegte die Erwartung und damit eine ganze Branche um 2–3 % in einem Schritt.
   */
  #weight(n) {
    if (!(n > 0)) return 0;
    const ref = Math.max(10, this.#activePlayers() * 0.3);
    return this.cfg.playerWeight * (n / (n + ref));
  }
  /** Stimmen, die zählen: ohne ruhende Stimmen (Handel vor der eigenen Stimme, Aufsicht) */
  static #counted(e) { return Object.values(e.votes ?? {}).filter((v) => !v.void); }
  /** Für den Markt sichtbare Stimmen: zählende, vor der verdeckten Schlussphase abgegebene */
  static #visible(e) { return Politics.#counted(e).filter((v) => !(e.secretFrom > 0) || v.ts < e.secretFrom); }

  /** Wahrscheinlichkeit, dass das Parlament zustimmt (nur sichtbare Information) */
  #pParl(e, votes = Politics.#visible(e)) {
    if (['laenderkammer', 'gericht'].includes(e.stage)) return 1;
    const n = votes.length;
    const w = this.#weight(n);
    const yes = n ? votes.filter((v) => v.yes).length / n : 0.5;
    const mean = (1 - w) * e.baseline + w * yes;
    const sd = e.stage === 'abstimmung' ? NPC_SD : NPC_SD * 1.5;   // vor der Abstimmung ist mehr offen
    return normCdf((mean - 0.5) / sd);
  }
  #pChamber(e) { return e.stage === 'gericht' ? 1 : e.chamberP; }
  #pCourt(e) {
    const legal = e.bill.legal ?? 0;
    return e.stage === 'gericht' ? 1 - legal : 1 - legal * COMPLAINT_P;
  }
  #total(e) { return (e.pParl ?? 0.5) * this.#pChamber(e) * this.#pCourt(e); }

  isSecret(now = this.g.clock.now()) { const c = this.cur; return !!c && now >= c.secretFrom; }

  /** Eingepreiste Erwartung: je Sektor Π (1 + p × Effekt) über alle Vorlagen im Verfahren */
  expectFactors() {
    const out = {};
    for (const e of this.pipeline) {
      const p = e.p ?? 0;
      for (const [sec, eff] of Object.entries(e.bill.effects)) out[sec] = (out[sec] ?? 1) * (1 + p * eff);
    }
    return out;
  }

  #reprice(e, fn, label = `Abstimmung: ${e.bill.title}`) {
    this.g.causes?.set(label);
    this.g.econ.revalue(() => {
      fn?.();
      if (this.pipeline.includes(e)) { e.pParl = this.#pParl(e); e.p = this.#total(e); }
    });
  }

  // ================================================================ Neue Vorlagen
  #pick() {
    const coal = this.gov?.coalition;
    const busy = new Set(this.pipeline.map((e) => Politics.keyOf(e.bill)));
    const recent = new Set(this.history.slice(0, 8).map((h) => h.billId));
    // Spielervorlagen zu inzwischen geltenden Gesetzen verfallen
    for (const x of this.proposals.filter((y) => this.inForceKey(Politics.keyOf(y.bill)))) {
      this.g.notify(x.by, { kind: 'politics', title: 'Vorlage erledigt', text: `${x.bill.title}: ein gleichartiges Gesetz gilt bereits.` });
    }
    this.proposals = this.proposals.filter((y) => !this.inForceKey(Politics.keyOf(y.bill)) && !busy.has(Politics.keyOf(y.bill)));
    // 1) Spielervorlage mit genug Mitzeichnern (oder von Regierungsmitgliedern)
    const ready = this.proposals.filter((x) => x.cosigners.length + 1 >= this.cfg.billCosigners || x.byGov || x.council).sort((a, b) => (b.byGov - a.byGov) || (!!b.council - !!a.council) || a.ts - b.ts)[0];
    if (ready) {
      this.proposals = this.proposals.filter((x) => x !== ready);
      return { bill: ready.bill, source: 'player', proposer: ready.byName, proposerId: ready.by };
    }
    // 2) Koalitionsvertrag (jede zweite Vorlage)
    if (coal) for (const id of coal.agenda ?? []) if (this.inForceKey(id) && !coal.done?.includes(id)) (coal.done ??= []).push(id);   // gilt schon
    const open = (coal?.agenda ?? []).filter((id) => !coal.done?.includes(id) && !busy.has(id) && !recent.has(id) && !this.inForceKey(id));
    if (open.length && Math.random() < 0.5) return { bill: BILLS.find((b) => b.id === open[0]), source: 'agenda' };
    // 2b) Vorschlag aus den Nachrichten (polai.js): Wirkung nur aus festen Bausteinen, gedeckelt
    const draft = this.ai.nextDraft();
    if (draft && !busy.has(`pp:${draft.template}:${draft.sector}`) && Math.random() < 0.5) return { bill: this.ai.useDraft(draft), source: 'news' };
    // 3) Katalog: Lobby, Themen aus den Nachrichten, ausgewogene Richtung
    const axisCount = {};
    for (const h of this.history.slice(0, 6)) axisCount[h.axis] = (axisCount[h.axis] ?? 0) + 1;
    // Geltende Gesetze kommen nicht erneut, sondern höchstens als Aufhebung (seltener) – auch geltende Spielergesetze
    const cands = [
      ...BILLS.map((b) => (this.inForceKey(b.id) ? this.#repealOf(this.inForce[b.id]) : b)),
      ...Object.values(this.inForce).filter((r) => !BILLS.some((b) => b.id === r.key)).map((r) => this.#repealOf(r)),
    ];
    const pool = cands.filter((b) => !busy.has(Politics.keyOf(b)) && !recent.has(b.id));
    if (!pool.length) return { bill: null, source: 'catalog' };
    const sal = (b) => this.salience[b.repeals ?? b.id] ?? 0;
    const w = pool.map((b) => Math.max(0.05, 1 + (this.gov?.lobbyWeight(b) ?? 0) + sal(b) * 0.8 - 0.3 * (axisCount[b.axis] ?? 0)) * (b.repeals ? 0.5 : 1) * rnd(0.6, 1.4));
    let r = Math.random() * w.reduce((a, x) => a + x, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return { bill: pool[i], source: sal(pool[i]) > 0.5 ? 'news' : 'catalog' }; }
    return { bill: pool[0], source: 'catalog' };
  }

  newBill() {
    const { bill: tpl, source, proposer, proposerId } = this.#pick();
    if (!tpl) return;
    const now = this.g.clock.now();
    const V = this.cfg.billVoteMin * 60_000;
    const bill = { id: tpl.id, title: tpl.title, axis: tpl.axis, effects: { ...tpl.effects }, macro: { ...(tpl.macro ?? {}) }, cost: tpl.cost ?? 0, legal: tpl.legal ?? 0, byOpposition: !!tpl.byOpposition };
    if (tpl.key) bill.key = tpl.key;
    if (tpl.repeals) { bill.repeals = tpl.repeals; bill.axisSign = -1; }
    if (tpl.news && tpl.reason) { bill.reason = tpl.reason; if (tpl.ki) bill.ki = true; }   // Vorschlag aus den Nachrichten (polai.js; ki: Text vom Sprachmodell)
    const e = {
      id: uid(4), bill, stage: 'lesung', startedAt: now, stageEndsAt: now + V * STAGES.lesung.f, votes: {},
      baseline: this.gov ? this.gov.baseline(bill) : rnd(0.4, 0.6), chamberP: this.gov ? this.gov.chamberApproval(bill) : 0.85,
      source, proposer: proposer ?? null, proposerId: proposerId ?? null, p: 0, pParl: 0.5,
    };
    this.#reprice(e, () => this.pipeline.push(e));
    const src = { agenda: ' (aus dem Koalitionsvertrag)', player: ` (eingebracht von ${proposer})`, news: ' (aktuell in den Nachrichten)' }[source] ?? '';
    this.g.log('policy', `${SOURCE}: Erste Lesung „${bill.title}“${src}`);
    this.#broadcast();
  }

  // ================================================================ Spieler-Vorlagen
  /**
   * Spielervorlage aus Bausteinen. o.council: Vorlage eines Mitglieds des Wirtschaftsrats (firmnet.js) – ohne Parteibuch,
   * braucht keine Mitzeichner (kommt wie eine Regierungsvorlage als Nächstes in die Erste Lesung), verfällt nicht.
   */
  propose(p, { template, sector } = {}, o = {}) {
    const tpl = Object.hasOwn(BILL_TEMPLATES, String(template)) ? BILL_TEMPLATES[template] : null;
    if (!tpl) throw new Error('Unbekannter Baustein');
    if (!Object.hasOwn(SECTORS, String(sector))) throw new Error('Unbekannter Sektor');
    const council = !!o.council;
    if (!p.party && !council) throw new Error('Gesetzesvorlagen können nur Parteimitglieder einbringen');
    if (this.proposals.some((x) => x.by === p.id && !!x.council === council)) throw new Error('Du hast bereits eine Vorlage eingebracht');
    if (this.proposals.length >= 30) throw new Error('Die Antragsliste ist voll');
    const coal = this.gov?.coalition;
    const inGov = !!coal?.parties.includes(p.party);
    const office = this.gov?.officeOf(p.id);
    const key = `pp:${template}:${sector}`;
    if (this.inForceKey(key)) throw new Error('Ein gleichartiges Gesetz gilt bereits');
    if (this.pipeline.some((e) => Politics.keyOf(e.bill) === key) || this.proposals.some((x) => Politics.keyOf(x.bill) === key)) throw new Error('Eine gleichartige Vorlage liegt bereits vor');
    const bill = {
      id: `pp-${uid(3)}`, key, title: `${tpl.title} ${SECTOR_PHRASE[sector]}`, axis: tpl.axis, effects: { [sector]: tpl.eff },
      macro: tpl.macro, cost: tpl.cost, legal: tpl.legal, byOpposition: !inGov,
    };
    const x = { id: bill.id, by: p.id, byName: council ? `${p.name} (Wirtschaftsrat)` : p.name, party: p.party ?? null, bill, cosigners: [], ts: this.g.clock.now(), byGov: !!office, ...(council ? { council: true } : {}) };
    this.proposals.push(x);
    this.g.metaDirty = true;
    this.g.log('policy', `${p.name} bringt die Vorlage „${bill.title}“ ein${office ? ` (als ${office.ministry})` : ''}`);
    return this.view(p.id);
  }

  cosign(p, id) {
    const x = this.proposals.find((y) => y.id === id);
    if (!x) throw new Error('Vorlage nicht gefunden');
    if (x.by === p.id) throw new Error('Eigene Vorlage');
    if (x.cosigners.includes(p.id)) x.cosigners = x.cosigners.filter((c) => c !== p.id);
    else x.cosigners.push(p.id);
    this.g.metaDirty = true;
    return this.view(p.id);
  }

  withdraw(p, id) {
    const x = this.proposals.find((y) => y.id === id && y.by === p.id);
    if (!x) throw new Error('Vorlage nicht gefunden');
    this.proposals = this.proposals.filter((y) => y !== x);
    this.g.metaDirty = true;
    return this.view(p.id);
  }

  /** Echte Nachrichten bringen passende Vorlagen ins Gespräch */
  /** Echte Meldungen bringen passende Themen auf die Tagesordnung (ganze Wörter bzw. Wortanfänge, auch in Komposita am Wortende) */
  noteNews(title) {
    const toks = tokenize(title);
    const joined = ` ${toks.join(' ')} `;
    const hit = (k) => {
      const w = tokenize(k).join(' ');
      if (!w) return false;
      if (w.includes(' ')) return joined.includes(` ${w} `);
      return toks.some((t) => t.startsWith(w) || (w.length >= 5 && t.endsWith(w)));
    };
    let matched = false;
    for (const b of BILLS) if (b.keywords?.some(hit)) { this.salience[b.id] = Math.min(3, (this.salience[b.id] ?? 0) + 1); matched = true; }
    // passt keine Katalog-Vorlage: gelegentlich ein eigener Vorschlag des Sprachmodells (polai.js, gedeckelt)
    try { this.ai.noteNews(title, matched); } catch (e) { console.warn('[politik/ki]', e.message); }
  }

  // ================================================================ Abstimmung
  /**
   * Stimme abgeben. Die Neubewertung läuft gebündelt im Takt (tick, vor dem Handel der Market Maker), höchstens alle
   * polRepriceMin Handelsminuten – nicht mehr sofort je Stimme. Aufsicht: Wer in den polPreVoteMin Handelsminuten davor
   * Werte der betroffenen Branchen in Richtung seiner Stimme gehandelt hat, dessen Stimme ruht (zählt nicht) – dazu
   * Verwarnung bzw. Bußgeld (regulator.js checkPreVote).
   */
  vote(p, billId, yes) {
    const e = this.cur;
    if (!e || e.id !== billId) throw new Error('Keine laufende Abstimmung zu dieser Vorlage');
    if (!(p.id in e.votes)) { p.votes = (p.votes ?? 0) + 1; this.g.prog.event(p, 'vote'); }
    const conflict = this.#conflict(p, e.bill);
    const mp = this.gov?.mps().some((x) => x.pid === p.id) ?? false;
    const now = this.g.clock.now();
    const hit = this.#preVoteCheck(p, e, !!yes, now);
    const voided = !!e.voided?.[p.id] || !!hit;
    if (hit) (e.voided ??= {})[p.id] = true;
    e.votes[p.id] = { yes: !!yes, ts: now, name: p.name, conflict, mp, ...(voided ? { void: true } : {}) };
    this.g.markDirty(p);
    if (!this.isSecret() && !voided) e.repricePending = true;
    if (hit) {
      this.g.findings([{ owner: p.id, kind: 'prevote', detail: hit.detail }]);
      this.g.notify(p.id, { kind: 'politics', title: 'Deine Stimme ruht', text: `Die Börsenaufsicht hat Handel in betroffenen Werten kurz vor deiner Stimme zu „${e.bill.title}“ festgestellt (${hit.detail}). Deine Stimme ist registriert, zählt aber nicht – wer erst kauft und dann mit seiner Stimme den Kurs bewegt, soll daran nichts verdienen.`, action: { polTab: 'gesetz', label: 'Zur Gesetzgebung' } });
    }
    this.#broadcast();
    return this.view(p.id);
  }

  /** Abrechnungsfenster in ms für min Handelsminuten (8,5-h-Sitzung; Turbo: Anteil des Spieltags) */
  #minutesMs(min) {
    const perMs = this.g.clock.dayFraction(1);
    return min > 0 && perMs > 0 ? (min / 510) / perMs : 0;
  }
  /** Handel vor der eigenen Stimme (Aufsicht): Befund oder null */
  #preVoteCheck(p, e, yes, now) {
    if (!this.g.cfg.regulatorEnabled || !this.g.reg?.checkPreVote) return null;
    const W = this.#minutesMs(Number(this.cfg.polPreVoteMin ?? 30));
    if (!(W > 0)) return null;
    return this.g.reg.checkPreVote({ owner: p.id, effects: e.bill.effects, yes, since: now - W, minutes: Number(this.cfg.polPreVoteMin ?? 30) });
  }
  /** Eigener Handel, der vor einer Stimme jetzt auffiele (für den Hinweis im Abstimmungsdialog) */
  preVoteHint(pid) {
    const e = this.cur;
    if (!e || !pid || !this.g.cfg.regulatorEnabled || !this.g.reg?.preVoteTrades) return null;
    const min = Number(this.cfg.polPreVoteMin ?? 30);
    const W = this.#minutesMs(min);
    if (!(W > 0)) return null;
    const now = this.g.clock.now();
    const list = this.g.reg.preVoteTrades(pid, e.bill.effects, now - W);
    if (!list.length) return { minutes: min, trades: [] };
    const last = Math.max(...list.map((t) => t.ts));
    return { minutes: min, until: last + W, trades: [...new Set(list.map((t) => t.sym))].slice(0, 5), yesRisk: list.some((t) => t.yes), noRisk: list.some((t) => t.no) };
  }

  /** Interessenregister: Abstimmende mit Interessen/Mandat und Antragsteller – jede Person nur einmal */
  #register(e, secret) {
    const out = [];
    const byId = new Map();
    for (const [pid, v] of Object.entries(e.votes ?? {})) {
      if (!v.conflict && !v.mp) continue;
      const r = { name: v.name, pct: v.conflict, mp: !!v.mp, yes: secret ? null : v.yes };
      byId.set(pid, r); out.push(r);
    }
    if (e.proposer) {
      const known = e.proposerId && byId.get(e.proposerId);
      if (known) known.proposer = true;
      else out.push({ name: e.proposer, pct: this.#conflict(this.g.players.get(e.proposerId) ?? { positions: {}, cash: 1 }, e.bill), proposer: true, yes: true });
    }
    return out;
  }

  #conflict(p, bill) {
    const eq = Math.max(1, this.g.equity(p));
    let exposure = 0;
    for (const [sym, pos] of Object.entries(p.positions)) {
      const s = this.g.stocks.get(sym);
      const eff = s ? bill.effects[s.sector] ?? 0 : 0;
      if (Math.abs(eff) >= 0.02) exposure += Math.abs(pos.qty * s.last);
    }
    const share = exposure / eq;
    return share >= 0.2 ? Math.round(share * 100) : 0;
  }

  /**
   * Aufsicht: jede eigene Ausführung (Aktien, Hebelprodukte auf Aktien) merken – für die Regel „Handel vor der eigenen
   * Stimme“ (regulator.js) – und Handel in betroffenen Werten nach eigener Stimmabgabe in der verdeckten Schlussphase melden.
   * notional: Basiswert-Volumen in € (für die Bagatellgrenze).
   */
  checkTrade(p, s, side, notional = 0) {
    if (this.g.cfg.regulatorEnabled && s?.kind === 'stock' && s.sector) this.g.reg?.noteTrade?.({ owner: p.id, sym: s.symbol, sector: s.sector, side, notional, ts: this.g.clock.now() });
    const e = this.cur;
    if (!e || !this.isSecret() || !this.g.cfg.regulatorEnabled) return;
    const v = e.votes[p.id];
    const eff = e.bill.effects[s.sector] ?? 0;
    if (!v || Math.abs(eff) < 0.02) return;
    const benefits = (v.yes ? eff : -eff) > 0 ? side === 'buy' : side === 'sell';
    const key = `${e.id}|${p.id}`;
    if (!benefits || this.frontrun.has(key)) return;
    this.frontrun.add(key);
    this.g.findings([{ owner: p.id, kind: 'politics', detail: `${side === 'buy' ? 'Kauf' : 'Verkauf'} ${s.symbol} nach Stimmabgabe zu „${e.bill.title}“ in der Schlussphase` }]);
  }

  // ================================================================ Lobby (Spielerfirmen, firmgov.js)
  /**
   * Lobbyarbeit einer Spielerfirma für (dir = 1) oder gegen (dir = −1) eine Vorlage, die ihre Branche betrifft. Kostet
   * Firmenkasse und Ansehen, steht öffentlich im Lobbyregister und kann einen Skandal auslösen. Wirkung nur für die eigene
   * Firma, wenn das Gesetz kommt (firmmodel.lobbyEffect, gedeckelt) – an der Abstimmung ändert sie nichts.
   */
  lobby(p, id, dir) {
    const g = this.g;
    if (g.cfg.firmLobbyEnabled === false) throw new Error('Lobbyarbeit ist derzeit abgeschaltet');
    const pf = g.firm?.firmOf(p.id);
    if (!pf || pf.owner !== p.id) throw new Error('Lobbyarbeit betreibt nur der Vorstand (Gründer) einer Spielerfirma');
    if (pf.status !== 'startup' && pf.status !== 'listed') throw new Error('Während der Zeichnung nicht möglich');
    const e = this.pipeline.find((x) => x.id === String(id ?? ''));
    if (!e) throw new Error('Vorlage nicht gefunden');
    if (!['lesung', 'ausschuss', 'abstimmung'].includes(e.stage)) throw new Error('Lobbyarbeit nur bis zur Schlussabstimmung im Parlament');
    if (e.bill.repeals) throw new Error('Bei Aufhebungen gibt es keine Lobbyarbeit');
    if (dir !== 1 && dir !== -1) throw new Error('Bitte dafür oder dagegen wählen');
    const eff = e.bill.effects?.[pf.sector] ?? 0;
    if (!eff) throw new Error('Die Vorlage betrifft die Branche deiner Firma nicht');
    if (e.lobby?.[pf.id]) throw new Error('Deine Firma steht zu dieser Vorlage schon im Lobbyregister');
    const entry = g.firm.lobbyPay(pf, { title: e.bill.title, dir, sector: pf.sector });
    (e.lobby ??= {})[pf.id] = dir;
    this.lobbyReg.unshift({ ...entry, bill: e.bill.id, eff });
    if (this.lobbyReg.length > 40) this.lobbyReg.length = 40;
    g.log('policy', `Lobbyregister: ${pf.name} wirbt ${dir > 0 ? 'für' : 'gegen'} „${e.bill.title}“`);
    this.#broadcast();
    return this.view(p.id);
  }

  // ================================================================ Stufen
  #advance(e, stage) {
    const V = this.cfg.billVoteMin * 60_000;
    const now = this.g.clock.now();
    e.stage = stage;
    e.stageEndsAt = now + V * STAGES[stage].f;
    if (stage === 'abstimmung') {
      // Abstimmungen enden bevorzugt am Abend (20 Uhr) – der Markt preist das Ergebnis im Abendhandel bzw. zur Eröffnung ein
      // Toleranz 2 h: beginnt die Abstimmung um 20:00 (direkt nach der vorigen), endet sie nach 48 h wieder um 20:00 statt
      // erst einen Tag später – so folgt etwa alle 48 h eine Abstimmung
      if (this.cfg.polEveningVotes) e.stageEndsAt = this.g.clock.eveningSlot(this.g.clock.turbo ? e.stageEndsAt : e.stageEndsAt - 2 * 3_600_000);
      e.endsAt = e.stageEndsAt;
      e.secretFrom = e.endsAt - (e.endsAt - now) * this.cfg.secretPhasePct;
    }
  }

  #drop(e, passed, reason, share = null, opts = {}) {
    this.g.econ.revalue(() => { this.pipeline = this.pipeline.filter((x) => x !== e); });
    this.#record(e, passed, reason, share, opts);
  }

  /** Werte im Depot eines Spielers, deren Branche die Vorlage betrifft (größte Position zuerst) */
  #affected(p, bill) {
    const out = [];
    for (const [sym, pos] of Object.entries(p?.positions ?? {})) {
      const s = this.g.stocks.get(sym);
      const eff = s ? bill.effects?.[s.sector] ?? 0 : 0;
      if (!pos?.qty || Math.abs(eff) < 0.001) continue;
      out.push({ sym, eff, val: Math.abs(pos.qty * s.last), short: pos.qty < 0 });
    }
    return out.sort((a, b) => b.val - a.val);
  }
  /** „NVLT, SOLR und 2 weitere“ (Leerverkauf markiert) */
  static #symList(list, max = 3) {
    const t = list.slice(0, max).map((x) => `${x.sym}${x.short ? ' (short)' : ''}`).join(', ');
    return list.length > max ? `${t} und ${list.length - max} weitere` : t;
  }

  /**
   * Endgültiger Ausgang einer Vorlage (beschlossen, gescheitert, gegenstandslos) für den Antragsteller und alle, die im
   * Parlament abgestimmt haben – mit eigener Stimme, Wirkung und betroffenen Werten im eigenen Depot.
   */
  #outcomeMsg(e, pid, passed, reason, proposer) {
    const p = this.g.players.get(pid);
    const v = e.votes?.[pid];
    const effects = effectsTxt(e.bill.effects);
    const aff = this.#affected(p, e.bill);
    const inForce = passed && /Handelstag (\d+)/.exec(reason)?.[1];
    const title = proposer ? (passed ? 'Deine Vorlage ist beschlossen' : 'Deine Vorlage ist gescheitert')
      : passed ? (inForce ? `Gesetz beschlossen: gilt ab Tag ${inForce}` : 'Gesetz beschlossen') : 'Gesetz gescheitert';
    const right = v && v.yes === passed;
    const mine = v ? `Du hattest im Parlament mit ${v.yes ? 'Ja' : 'Nein'} gestimmt – ${right ? 'das Ergebnis gibt dir recht' : 'es kam anders'}.` : '';
    const what = passed
      ? (effects ? `Ab Inkrafttreten wirkt es auf die Gewinne: ${effects}.` : '')
      : (effects ? `Die vom Markt eingepreiste Wirkung (${effects}) fällt weg.` : '');
    const text = fitText(`„${e.bill.title}“ ist ${passed ? 'beschlossen' : 'gescheitert'}: ${reason}.`, mine, what, aff.length ? `Betrifft in deinem Depot: ${Politics.#symList(aff)}.` : '');
    const facts = [
      ['Ergebnis', passed ? `beschlossen, ${reason}` : reason, passed ? 'pos' : 'neg'],
      e.share != null && ['Parlament', `${pc0(e.share)} Ja`],
      v && ['Deine Stimme', `${v.yes ? 'Ja' : 'Nein'} – ${right ? 'richtig' : 'überstimmt'}`, right ? 'pos' : 'neg'],
      effects && [passed ? 'Wirkung auf Gewinne' : 'Entfallene Wirkung', effects],
      aff.length && ['Dein Depot', Politics.#symList(aff, 5)],
    ];
    return { kind: 'politics', title, text, facts, action: { polTab: 'gesetz', label: 'Zur Gesetzgebung', ...(aff[0] ? { symbol: aff[0].sym } : {}) } };
  }

  #record(e, passed, reason, share, { voters = true } = {}) {
    const votes = Object.values(e.votes ?? {});
    this.history.unshift({
      id: e.id, billId: e.bill.id, axis: e.bill.axis, title: e.bill.title, passed, share, ts: this.g.clock.now(), reason,
      playerVotes: votes.length, playerYes: votes.filter((v) => v.yes).length, expected: e.pAtVote ?? e.p, conflicts: votes.filter((v) => v.conflict).length,
      source: e.source, proposer: e.proposer,
    });
    if (this.history.length > 100) this.history.pop();
    if (e.proposerId) this.g.notify(e.proposerId, this.#outcomeMsg(e, e.proposerId, passed, reason, true));
    // Wer im Parlament abgestimmt hat, erfährt den endgültigen Ausgang (Länderkammer, Gericht); die Ablehnung im Parlament
    // selbst meldet close()
    if (voters && e.share != null) for (const pid of Object.keys(e.votes ?? {})) if (pid !== e.proposerId && this.g.players.get(pid)) this.g.notify(pid, this.#outcomeMsg(e, pid, passed, reason, false));
  }

  /** Meldung „Abstimmung im Parlament beendet“ an einen Abstimmenden: Ergebnis, eigene Stimme, Erwartung, Wirkung, nächster Schritt */
  #voteMsg(e, pid, { passed, share, pParl, n, yes, w }) {
    const v = e.votes[pid];
    const right = v.yes === passed;
    const pct = Math.round(share * 100);
    const effects = effectsTxt(e.bill.effects);
    const aff = this.#affected(this.g.players.get(pid), e.bill);
    const exp = e.pAtVote ?? 0;
    const surprise = Math.abs((passed ? 1 : 0) - exp) > 0.5;
    const players = w > 0 ? `zählten zu ${pc0(w)}` : 'keine zählende Spielerstimme';
    const mean = passed
      ? (effects ? `Kommt das Gesetz durch, wirkt es auf die Gewinne: ${effects}.` : '')
      : (effects ? `Die eingepreiste Wirkung (${effects}) fällt weg.` : '');
    const text = fitText(`„${e.bill.title}“: ${pct} % Ja im Parlament – ${passed ? `angenommen, weiter in die ${CHAMBER}` : 'abgelehnt, die Vorlage ist gescheitert'}. Du hast mit ${v.yes ? 'Ja' : 'Nein'} gestimmt und ${right ? 'richtig gelegen' : 'wurdest überstimmt'}.`,
      mean, aff.length ? `Betrifft in deinem Depot: ${Politics.#symList(aff)}.` : '', surprise ? 'Der Markt hatte anders gerechnet.' : '');
    const facts = [
      ['Ergebnis', `Ja ${pct} % · Nein ${100 - pct} %`, passed ? 'pos' : 'neg'],
      ['Spielerstimmen', `${deInt(yes)} Ja · ${deInt(n - yes)} Nein (${players})`],
      ['Deine Stimme', `${v.yes ? 'Ja' : 'Nein'} – ${right ? 'richtig' : 'überstimmt'}`, right ? 'pos' : 'neg'],
      ['Markterwartung', `Parlament ${pc0(pParl)}, ganzes Verfahren ${pc0(exp)}${surprise ? ' – Überraschung' : ''}`],
      effects && [passed ? 'Wirkung, falls in Kraft' : 'Entfallene Wirkung', effects],
      aff.length && ['Dein Depot', Politics.#symList(aff, 5)],
      ['Wie es weitergeht', passed
        ? `${CHAMBER} (Markt erwartet ${pc0(e.chamberP ?? 1)} Zustimmung)${(e.bill.legal ?? 0) > 0 ? ', ggf. Verfassungsgericht' : ''}; in Kraft ${deInt(this.cfg.inForceDays)} Handelstage nach Verkündung`
        : 'Vorlage erledigt'],
    ];
    const title = `Abstimmung: ${passed ? 'angenommen' : 'abgelehnt'} mit ${pct} % Ja`;
    return { kind: 'politics', title, text, facts, action: { polTab: 'gesetz', label: 'Zur Gesetzgebung', ...(aff[0] ? { symbol: aff[0].sym } : {}) } };
  }

  /** Abstimmung beenden (auch per Admin) */
  close() {
    const g = this.g, e = this.cur;
    if (!e) return;
    const votes = Politics.#counted(e);   // ruhende Stimmen (Aufsicht) zählen nicht
    const n = votes.length;
    const w = this.#weight(n);
    const yesShare = n ? votes.filter((v) => v.yes).length / n : 0;
    const npc = clamp(e.baseline + gauss() * NPC_SD, 0, 1);
    const share = (1 - w) * npc + w * yesShare;
    const passed = share > 0.5;
    e.pAtVote = e.p;
    const pParl = e.pParl ?? 0.5;
    const pct = Math.round(share * 100);
    if (!passed) {
      this.#drop(e, false, `im Parlament abgelehnt (${pct} % Ja)`, share, { voters: false });
    } else {
      e.share = share;
      this.#reprice(e, () => this.#advance(e, 'laenderkammer'));
    }
    const surprise = Math.abs((passed ? 1 : 0) - (e.pAtVote ?? 0.5)) > 0.5 ? ' – Überraschung!' : '';
    const txt = `${SOURCE} ${passed ? 'beschließt' : 'lehnt ab'}: ${e.bill.title} (${pct} % Ja, Markt erwartete ${Math.round((e.pAtVote ?? 0) * 100)} % für das gesamte Verfahren)${passed ? ` – weiter in die ${CHAMBER}` : ''}${surprise}`;
    g.addNews({ id: `bill-${this.g.clock.now()}`, title: txt, source: SOURCE, real: false, sentiment: 0, sectors: Object.keys(e.bill.effects), ts: this.g.clock.now() }, false);
    g.log('policy', txt, { billId: e.bill.id, passed });
    // Abgelehnt: der Antragsteller bekommt die Meldung „Deine Vorlage ist gescheitert“ (#record), nicht zweimal
    const yes = votes.filter((v) => v.yes).length;
    for (const pid of Object.keys(e.votes)) {
      if (!g.players.get(pid) || (!passed && pid === e.proposerId)) continue;
      if (e.votes[pid].void) continue;   // ruhende Stimme: Meldung „Deine Stimme ruht“ kam schon
      g.notify(pid, this.#voteMsg(e, pid, { passed, share, pParl, n, yes, w }));
    }
    this.frontrun.clear();
    if (!this.pipeline.some((x) => ['lesung', 'ausschuss', 'abstimmung'].includes(x.stage))) this.newBill();
    this.#broadcast();
  }

  #chamber(e) {
    const ok = Math.random() < e.chamberP;
    if (!ok) {
      this.#drop(e, false, `Einspruch der ${CHAMBER}`, e.share);
      this.#news(`${CHAMBER} legt Einspruch ein: „${e.bill.title}“ ist gescheitert (Markt erwartete ${Math.round(e.chamberP * 100)} % Zustimmung)`, e);
      return;
    }
    const legal = e.bill.legal ?? 0;
    if (legal > 0 && Math.random() < COMPLAINT_P) {
      this.#reprice(e, () => this.#advance(e, 'gericht'));
      this.#news(`${CHAMBER} stimmt zu – Opposition reicht Normenkontrollklage beim ${COURT} ein: „${e.bill.title}“`, e);
    } else {
      this.#news(`${CHAMBER} stimmt zu: „${e.bill.title}“ wird verkündet`, e);
      this.#enact(e);
    }
  }

  #court(e) {
    const struck = Math.random() < (e.bill.legal ?? 0);
    if (struck) {
      this.#drop(e, false, `vom ${COURT} für verfassungswidrig erklärt`, e.share);
      this.#news(`${COURT} kippt „${e.bill.title}“ – das Gesetz tritt nicht in Kraft`, e);
    } else {
      this.#news(`${COURT} weist die Klage ab: „${e.bill.title}“ ist verfassungsgemäß`, e);
      this.#enact(e);
    }
  }

  #enact(e) {
    const g = this.g;
    g.causes?.set(`Gesetz beschlossen: ${e.bill.title}`);
    const inForceDay = g.day + this.cfg.inForceDays;
    const applied = {};
    const key = Politics.keyOf(e.bill);
    const rec = e.bill.repeals ? this.inForce[key] : null;
    if (e.bill.repeals ? !rec : this.inForceKey(key)) {
      // Doppelbeschluss (gilt schon) bzw. Aufhebung eines Gesetzes, das nicht mehr gilt: keine Wirkung
      this.g.econ.revalue(() => { this.pipeline = this.pipeline.filter((x) => x !== e); });
      this.#record(e, false, e.bill.repeals ? 'gegenstandslos – das Gesetz gilt nicht mehr' : 'gegenstandslos – ein gleichartiges Gesetz gilt bereits', e.share);
      return;
    }
    g.econ.revalue(() => {
      this.pipeline = this.pipeline.filter((x) => x !== e);
      // Spielerfirmen vor dem Börsengang (firm.js) trifft ein Gesetz ihrer Branche genauso
      for (const s of [...g.stocks.values(), ...(g.firm?.shadows() ?? [])]) {
        if (s.kind !== 'stock') continue;
        // Aufhebung: genau die damals gebuchte Wirkung je Aktie zurücknehmen (neuere Aktien: Branchenwert)
        const old = rec?.applied?.[s.symbol];
        let eff = old !== undefined ? 1 / (1 + old) - 1 : (e.bill.effects[s.sector] ?? 0) * (rec ? 1 : rnd(0.7, 1.2));
        // Lobbyarbeit einer Spielerfirma: Ausnahme bzw. Zuschnitt nur für diese Firma (gedeckelt)
        if (!rec && s.firm && e.lobby?.[s.firm]) eff = g.firm?.lobbyEffect?.(eff, e.lobby[s.firm]) ?? eff;
        if (eff) { addPolicyEffect(s, eff, inForceDay, this.cfg.quarterDays, e.bill.id); applied[s.symbol] = eff; }
      }
    });
    if (rec) delete this.inForce[key];
    else this.inForce[key] = { key, billId: e.bill.id, title: e.bill.title, axis: e.bill.axis, since: this.g.clock.now(), day: inForceDay, effects: { ...e.bill.effects }, applied, macro: { ...(e.bill.macro ?? {}) }, cost: e.bill.cost ?? 0 };
    try { this.g.pop?.onLaw(e.bill); } catch (err) { console.warn('[bevoelkerung]', err.message); }
    this.laws.push({ billId: e.bill.id, key, title: e.bill.title, passedAt: this.g.clock.now(), inForceDay, applied: false, macro: e.bill.macro, cost: e.bill.cost ?? 0, effects: applied });
    const coal = this.gov?.coalition;
    if (coal?.agenda.includes(e.bill.id)) (coal.done ??= []).push(e.bill.id);
    this.#record(e, true, `in Kraft ab Handelstag ${inForceDay}`, e.share);
    this.g.log('policy', `Gesetz verkündet: ${e.bill.title} (Inkrafttreten in ${this.cfg.inForceDays} Handelstagen)`);
  }

  #news(title, e) {
    this.g.addNews({ id: `pol-${this.g.clock.now()}-${uid(2)}`, title, source: SOURCE, real: false, sentiment: 0, sectors: Object.keys(e.bill.effects), ts: this.g.clock.now() }, false);
    this.g.log('policy', title);
    this.#broadcast();
  }

  #committee(e) {
    if (Math.random() < 0.35) {
      this.#reprice(e, () => {
        for (const k of Object.keys(e.bill.effects)) e.bill.effects[k] *= 0.6;
        e.bill.cost = (e.bill.cost ?? 0) * 0.6;
        e.bill.title = `${e.bill.title} (Kompromissfassung)`;
        e.compromise = true;
        e.baseline = this.gov ? this.gov.baseline(e.bill) + 0.05 : e.baseline;
        this.#advance(e, 'abstimmung');
      });
      this.#news(`Ausschuss einigt sich auf eine Kompromissfassung: ${e.bill.title} (Wirkung und Kosten abgeschwächt)`, e);
    } else this.#reprice(e, () => this.#advance(e, 'abstimmung'));
    try { this.ai.committee(e); } catch (err) { console.warn('[politik/ki]', err.message); }   // Ausschussbericht (polai.js)
    this.g.log('policy', `Abstimmung eröffnet: ${e.bill.title}`);
  }

  /** Inkrafttreten beschlossener Gesetze (Makroeffekte, Haushalt) */
  newDay() {
    for (const law of this.laws) {
      if (law.applied || this.g.day < law.inForceDay) continue;
      law.applied = true;
      for (const [k, d] of Object.entries(law.macro ?? {})) if (k in this.g.macro.eqShift) this.g.macro.eqShift[k] += d * 0.6;
      this.gov?.applyCost(law.cost, areaOf(law.key ?? law.billId));
      this.g.log('policy', `In Kraft getreten: ${law.title}${law.cost ? ` (Haushalt ${pctDe(law.cost)} des BIP p. a.)` : ''}`);
    }
    this.laws = this.laws.filter((l) => !l.applied || this.g.day - l.inForceDay < 30);
    for (const k of Object.keys(this.salience)) { this.salience[k] *= 0.8; if (this.salience[k] < 0.05) delete this.salience[k]; }
    const exp = this.g.clock.now() - 7 * DAY;
    for (const x of this.proposals.filter((y) => y.ts < exp && !y.council)) this.g.notify(x.by, { kind: 'politics', title: 'Vorlage verfallen', text: `${x.bill.title}: nicht genug Mitzeichner innerhalb von 7 Tagen.` });
    this.proposals = this.proposals.filter((y) => (y.ts >= exp || y.council) && this.g.players.has(y.by));
    try { this.ai.newDay(); } catch (e) { console.warn('[politik/ki]', e.message); }
  }

  tick() {
    const now = this.g.clock.now();
    // gebündelte Neubewertung nach Spielerstimmen (höchstens alle polRepriceMin Handelsminuten; zum Beginn der verdeckten
    // Schlussphase noch einmal mit den bis dahin sichtbaren Stimmen)
    const c = this.cur;
    if (c?.repricePending && (this.isSecret(now) || now - (c.repricedAt ?? 0) >= this.#minutesMs(Number(this.cfg.polRepriceMin ?? 15)))) {
      c.repricePending = false;
      c.repricedAt = now;
      this.#reprice(c, null, `Abstimmung: ${c.bill.title} (Zwischenstand der Spielerstimmen)`);
      this.#broadcast();
    }
    for (const e of [...this.pipeline]) {
      if (now < e.stageEndsAt) {
        if (e.stage === 'abstimmung' && !e.secretAnnounced && now >= e.secretFrom) { e.secretAnnounced = true; this.#broadcast(); }
        continue;
      }
      if (e.stage === 'lesung') { this.#reprice(e, () => this.#advance(e, 'ausschuss')); this.#broadcast(); }
      else if (e.stage === 'ausschuss') {
        // läuft noch eine Abstimmung, wartet die nächste Vorlage im Ausschuss, bis sie endet (immer nur eine Abstimmung)
        const cur = this.cur;
        if (cur && cur !== e) { if (e.stageEndsAt < cur.endsAt) { e.stageEndsAt = cur.endsAt; this.#broadcast(); } continue; }
        this.#committee(e); this.#broadcast();
      }
      else if (e.stage === 'abstimmung') this.close();
      else if (e.stage === 'laenderkammer') this.#chamber(e);
      else if (e.stage === 'gericht') this.#court(e);
    }
    // Takt: Die nächste Vorlage geht schon in die Erste Lesung, während die laufende Abstimmung noch offen ist – so
    // folgt auf jede Abstimmung gleich die nächste (bei 48 h Abstimmungsdauer etwa alle 48 h eine), ohne Tage ohne Vorlage.
    // Gleichzeitig offen ist weiterhin höchstens eine Abstimmung und höchstens eine Vorlage davor.
    if (!this.pipeline.some((e) => e.stage === 'lesung' || e.stage === 'ausschuss')) {
      const cur = this.cur;
      const lead = this.cfg.billVoteMin * 60_000 * (STAGES.lesung.f + STAGES.ausschuss.f);
      if (!cur || cur.endsAt - now <= lead) this.newBill();
    }
  }

  #broadcast() { this.g.metaDirty = true; this.g.broadcast({ type: 'parliament', parliament: this.view() }); }

  dropPlayer(pid) {
    this.proposals = this.proposals.filter((x) => x.by !== pid);
    for (const x of this.proposals) x.cosigners = x.cosigners.filter((c) => c !== pid);
  }

  #entryView(e) {
    return {
      id: e.id, stage: e.stage, stageLabel: STAGES[e.stage].label, stageEndsAt: e.stageEndsAt,
      bill: { id: e.bill.id, title: e.bill.title, effects: e.bill.effects, macro: e.bill.macro, axis: e.bill.axis, cost: e.bill.cost, legal: e.bill.legal, area: areaOf(Politics.keyOf(e.bill)) },
      probability: e.p, pParl: e.pParl, pChamber: this.#pChamber(e), pCourt: this.#pCourt(e), baseline: Math.round(e.baseline * 100),
      source: e.source, proposer: e.proposer, compromise: !!e.compromise, debate: e.debate ?? null, lobby: Object.keys(e.lobby ?? {}).length,
      reason: e.bill.reason ?? null, ki: !!e.bill.ki, report: e.report ? { text: e.report.text, by: e.report.by } : null,
      sectors: Object.fromEntries(Object.keys(e.bill.effects).map((k) => [k, SECTORS[k]?.name ?? k])),
    };
  }

  view(pid) {
    const e = this.cur;
    const secret = this.isSecret();
    const votes = e ? Object.values(e.votes) : [];
    const mine = pid && e ? e.votes[pid] : undefined;
    const base = {
      pipeline: this.pipeline.map((x) => this.#entryView(x)),
      proposals: this.proposals.map((x) => ({
        id: x.id, title: x.bill.title, by: x.byName, party: this.gov?.party(x.party)?.short ?? null, cosigners: x.cosigners.length,
        needed: this.cfg.billCosigners, byGov: x.byGov, council: !!x.council, ts: x.ts, effects: x.bill.effects, cost: x.bill.cost, axis: x.bill.axis, area: areaOf(Politics.keyOf(x.bill)),
        mine: x.by === pid, signed: pid ? x.cosigners.includes(pid) : false,
      })),
      templates: Object.fromEntries(Object.entries(BILL_TEMPLATES).map(([k, v]) => [k, { label: v.label, title: v.title, axis: v.axis, eff: v.eff, cost: v.cost, legal: v.legal }])),
      stages: STAGE_LABELS, source: SOURCE, inForceDays: this.cfg.inForceDays, quorum: this.cfg.quorum,
      laws: this.laws.filter((l) => !l.applied).map((l) => ({ title: l.title, inForceDay: l.inForceDay, cost: l.cost, area: areaOf(l.key ?? l.billId) })),
      inForce: Object.values(this.inForce).map((r) => ({ title: r.title, since: r.since, effects: r.effects })),
      history: this.history.slice(0, 12),
      lobbyReg: this.lobbyReg.slice(0, 12).map((l) => ({ day: l.day, name: l.name, symbol: l.symbol, founder: l.founder, title: l.title, dir: l.dir, cost: l.cost, bill: l.bill })),
      ai: this.ai.view(pid),   // Wahlkampf-Szenen, Bürgerfragen, Vorschläge aus den Nachrichten (polai.js)
    };
    if (!e) return { ...base, id: null, bill: null };
    return {
      ...base, ...this.#entryView(e),
      endsAt: e.endsAt, secretFrom: e.secretFrom, secret,
      yes: secret ? null : votes.filter((v) => v.yes).length, no: secret ? null : votes.filter((v) => !v.yes).length,
      voters: votes.length, weight: this.#weight(Politics.#counted(e).length),
      preVote: pid ? this.preVoteHint(pid) : null, preVoteMin: Number(this.cfg.polPreVoteMin ?? 30), myVoid: !!mine?.void,
      register: this.#register(e, secret),
      myVote: mine ? mine.yes : undefined, myConflict: mine?.conflict ?? 0,
      stance: this.#stance(e),   // erwarteter Ja-Anteil je Fraktion (Halbrund)
    };
  }

  #stance(e) {
    try {
      const st = this.gov?.partyStance?.(e.bill);
      return st ? Object.fromEntries(Object.entries(st).map(([id, x]) => [id, Math.round(x.yes * 100) / 100])) : null;
    } catch { return null; }
  }

  /** Kalender: Stufenwechsel aller Vorlagen */
  calendarItems() {
    const out = [];
    for (const e of this.pipeline) {
      if (e.stage === 'abstimmung') {
        out.push({ ts: e.secretFrom, kind: 'bill', title: `Verdeckte Schlussphase: ${e.bill.title}`, detail: 'Stimmen werden nicht mehr angezeigt' });
        out.push({ ts: e.endsAt, kind: 'bill', title: `Abstimmungsende: ${e.bill.title}`, detail: `Markt erwartet ${expectPct(e.p)} für das Inkrafttreten` });
      } else out.push({ ts: e.stageEndsAt, kind: 'bill', title: `${STAGES[e.stage].label} endet: ${e.bill.title}`, detail: `Inkrafttreten zu ${expectPct(e.p)} erwartet` });
    }
    return out;
  }

  costText(c) { return c ? `${c > 0 ? '+' : ''}${fmt(c)} % BIP` : '±0'; }
}
