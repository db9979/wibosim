// Hauptversammlungen: Jede Aktie hält einmal pro Saison eine Hauptversammlung ab – abends oder am Wochenende; abgestimmt
// wird bis zur Vorbörse des nächsten Handelstags.
//  – Tagesordnung je nach Unternehmen: Sonderdividende, Ermächtigung zum Aktienrückkauf, Kapitalerhöhung,
//    neues Vergütungssystem für den Vorstand.
//  – Ein (fiktiver) Stimmrechtsberater gibt vorab Empfehlungen; der Markt preist das erwartete Ergebnis ein.
//  – Abstimmen dürfen alle, die die Aktie im Hauptdepot halten: Stimmen = Stückzahl, gezählt wird das Minimum aus
//    Bestand bei der Stimmabgabe und Bestand bei Versammlungsende (kein Stimmenkauf in letzter Sekunde, kein Leihen).
//  – Dazu stimmen Rivalen nach ihrem Charakter und institutionelle Anleger (Fonds) ab. Sind sich die Spieler einig,
//    können sie die Fonds überstimmen.
//  – Ergebnis zum Versammlungsende; Überraschungen gegenüber der Empfehlung bewegen den Kurs.
//  – Spielerfirmen (firmgov.js): Anträge des Vorstands; die Gründergruppe stimmt mit ihren Anteilen am Grundkapital
//    (bei Vergütung und Entlastung nur die Mitgründer), Spieler und Fonds teilen sich den Streubesitz.
//  – Spieltiefe Runde 2, Teil B (agmsocial.js, BALANCING.md Abschn. 41): Stimmrechtsvollmachten, Aktionärsvereinigung
//    Wiborien mit vorab veröffentlichter Leitlinie, Gegenanträge als eigene Punkte, Stimmpakte mit Kaution. Antragsfrist
//    und Stichtag (m.cutAt) mit Beginn des Abendhandels; Vollmachten zählen mit dem Bestand zum Stichtag.
import { rnd, clamp, uid, fmt, r2, plural } from './util.js';
import * as S from './agmsocial.js';
import { hashUnit } from './margins.js';
import { deNum, deInt, TITLE_MAX, fitText } from './inboxtext.js';
import { seasonMs } from './game/consts.js';
import { accruedDividend } from './fundamentals.js';

const ITEMS = {
  dividend: { title: 'Sonderdividende', icon: 'euro' },
  buyback: { title: 'Ermächtigung zum Aktienrückkauf', icon: 'repeat' },
  capital: { title: 'Kapitalerhöhung', icon: 'plus' },
  pay: { title: 'Neues Vergütungssystem für den Vorstand', icon: 'briefcase' },
  auditor: { title: 'Wahl des Abschlussprüfers', icon: 'check' },   // Routinepunkt, ohne Kurswirkung
};
const ADVISOR = 'Stimmrechtsberatung Brennecke & Oltrup';   // fiktiv
const AUDITOR = 'Hollweg & Sanders Wirtschaftsprüfung';     // fiktiv
const CHOICE = { yes: 'Ja', no: 'Nein', abstain: 'Enthaltung' };

/**
 * Meldung „Ergebnis der Hauptversammlung“ an einen Aktionär: was beschlossen wurde (mit Zustimmung), wie die eigene
 * Stimme ausging, gebuchte Sonderdividende für die eigenen Aktien. Reine Funktion (Tests: agm.test.js).
 * @param {{name:string, symbol:string, results:object[], choices:object, qty:number, divPer?:number}} o
 */
export function agmResultMsg({ name, symbol, results, choices, qty, divPer = 0 }) {
  const voted = results.filter((r) => choices[r.key] === 'yes' || choices[r.key] === 'no');
  const won = voted.filter((r) => (choices[r.key] === 'yes') === r.ok).length;
  const okT = results.filter((r) => r.ok).map((r) => r.title), noT = results.filter((r) => !r.ok).map((r) => r.title);
  const swung = results.filter((r) => r.advice && (r.ok ? 'yes' : 'no') !== r.advice).map((r) => r.title);
  const pay = qty > 0 && divPer > 0 ? qty * divPer : 0;
  const head = [okT.length ? `Beschlossen: ${okT.join(', ')}.` : 'Alle Vorschläge wurden abgelehnt.', okT.length && noT.length ? `Abgelehnt: ${noT.join(', ')}.` : ''].filter(Boolean).join(' ');
  const mine = voted.length ? `${won} von ${voted.length} Punkten, über die du abgestimmt hast, gingen so aus, wie du gestimmt hast.` : 'Du hast dich bei allen Punkten enthalten.';
  const text = fitText(head, mine, pay ? `Für deine ${deInt(qty)} Aktien wurden ${fmt(pay)} € Sonderdividende gutgeschrieben.` : '', swung.length ? `Gegen die Empfehlung der Stimmrechtsberatung: ${swung.join(', ')}.` : '');
  const fits = (t) => t.length <= TITLE_MAX;
  const title = [`Hauptversammlung ${name}: Ergebnis`, `HV ${name}: ${okT.length} von ${results.length} angenommen`, `HV ${name}: Ergebnis`].find(fits) ?? `HV ${symbol}: Ergebnis`;
  const facts = results.slice(0, 6).map((r) => {
    const c = choices[r.key];
    const you = c === 'yes' || c === 'no' ? ` – du: ${CHOICE[c]}, ${(c === 'yes') === r.ok ? 'wie gewünscht' : 'überstimmt'}` : c === 'abstain' ? ' – du: Enthaltung' : '';
    return [r.title, `${r.ok ? 'angenommen' : 'abgelehnt'} (${deNum(r.share ?? 0, 0, 1)} % Ja)${you}`, r.ok ? 'pos' : 'neg'];
  });
  if (pay) facts.push(['Deine Sonderdividende', `${fmt(pay)} € (${deInt(qty)} × ${fmt(divPer)} €)`, 'pos']);
  return { kind: 'agm', title, text, facts, action: { view: 'termine', label: 'Zu den Terminen', symbol } };
}
const stamp = (A, t) => new Date(t).toLocaleString('de-DE', { timeZone: A.cfg.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit' });

export class Agm {
  constructor(g, saved) {
    this.g = g;
    this.state = { meetings: [], history: [], held: {}, proxies: [], pacts: [], ...(saved ?? {}) };
    S.ensure(this);
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return this.state; }
  get open() { return this.state.meetings.filter((m) => m.status === 'open'); }

  // ================================================================ Planen
  /**
   * Abstimmungsende: Vorbörse nach dem nächsten Abend-/Wochenendfenster, das frühestens nach minMs beginnt. Früher
   * endete die Versammlung mit dem Abendhandel um 22 Uhr – wer erst spät spielt, verpasste sie. Jetzt bleibt sie über
   * Nacht offen; das Ergebnis fließt in die Eröffnungsauktion ein.
   */
  #windowEnd(minMs) {
    const c = this.g.clock, now = c.now();
    const step = c.turbo ? Math.max(1000, this.cfg.dayMs / 40) : 30 * 60_000;
    for (let t = now + minMs; t < now + minMs + (c.turbo ? 3 * this.cfg.dayMs : 6 * 86_400_000); t += step) {
      const st = c.state(t);
      if (st.after && st.afterEndsAt > t) return Math.max(st.afterEndsAt, c.state(st.afterEndsAt).nextPreOpen ?? st.afterEndsAt);
    }
    return now + minMs + (c.turbo ? this.cfg.dayMs : 86_400_000);
  }

  /** Vorbörse: fällige Versammlungen planen */
  newDay() {
    const g = this.g, cfg = this.cfg;
    if (!cfg.agmEnabled) return;
    const n = g.season.n;
    // Spielerfirmen mit angekündigtem Termin (firm.js agmReady): erst ab dem Tag, den die Gründergruppe kennt
    const todo = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && this.state.held[s.symbol] !== n && !this.open.some((m) => m.symbol === s.symbol) && (!s.firm || g.firm?.agmReady?.(s) !== false));
    if (!todo.length) return;
    // Spielerfirmen am angekündigten Tag: vor der Auslosung und ohne Platzbegrenzung – der Termin steht in der Einladung
    for (let i = todo.length - 1; i >= 0; i--) {
      const s = todo[i];
      if (!s.firm || !g.firm?.agmIsDue?.(s)) continue;
      todo.splice(i, 1);
      try { this.announce(s); } catch (e) { console.warn('[hv]', e.message); }
    }
    const perDay = Math.max(1, Math.ceil([...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted).length / Math.max(1, cfg.seasonDays * 0.7)));
    const slots = Math.max(0, cfg.agmMaxOpen - this.open.filter((m) => !g.stocks.get(m.symbol)?.firm).length);
    for (let i = 0; i < Math.min(perDay, slots) && todo.length; i++) {
      const s = todo.splice(Math.floor(Math.random() * todo.length), 1)[0];
      try { this.announce(s); } catch (e) { console.warn('[hv]', e.message); }
    }
  }

  /** Hauptversammlung einberufen (Admin oder Planung) */
  announce(s) {
    const g = this.g;
    if (!s || s.kind !== 'stock') throw new Error('Unbekannte Aktie');
    if (s.delisted) throw new Error(g.delist.error(s));
    if (this.open.some((m) => m.symbol === s.symbol)) throw new Error('Für diese Aktie läuft bereits eine Hauptversammlung');
    const items = this.#agenda(s);
    const minMs = g.clock.turbo ? this.cfg.dayMs * 0.5 : 8 * 3_600_000;
    const m = {
      id: uid(4), symbol: s.symbol, name: s.name, items, announcedAt: g.clock.now(), announcedDay: g.day,
      endsAt: this.#windowEnd(minMs), status: 'open', votes: {}, season: g.season.n, counter: [], record: null, cut: false, avw: {},
    };
    // Antragsfrist und Stichtag (Gegenanträge, Stimmpakte, Bestand für Vollmachten): Beginn des Abendhandels
    m.cutAt = S.cutoffAt(this, m.announcedAt, m.endsAt);
    // Leitlinie der Aktionärsvereinigung: mit der Einladung veröffentlicht
    for (const it of items) m.avw[it.key] = S.avwGuide(this, s, it);
    this.state.meetings.push(m);
    this.state.held[s.symbol] = g.season.n;
    // Der Markt preist die erwarteten Beschlüsse sofort ein
    let pre = 1;
    for (const it of items) pre *= Math.exp(it.impact * it.p);
    g.causes?.set('Hauptversammlung angekündigt (Erwartung eingepreist)');
    g.econ.shiftFair(s, pre);
    const when = stamp(this, m.endsAt);
    const txt = `${s.name} lädt zur Hauptversammlung (Abstimmung bis ${g.clock.turbo ? 'zum Beginn des nächsten Handelstags' : when}): ${items.map((i) => i.title).join(', ')}`;
    g.chronicle?.add?.(s.symbol, { kind: 'agm', title: 'Einladung zur Hauptversammlung', text: `Tagesordnung: ${items.map((i) => i.title).join(', ')}. Leitlinie der ${S.AVW}: ${items.map((i) => `${i.title} ${CHOICE[m.avw[i.key].choice]}`).join(', ')}` });
    g.addNews({ id: `hv-${m.id}`, title: txt, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, ts: Date.now() }, false);
    g.log('corporate', txt, { symbol: s.symbol });
    const cut = g.clock.turbo ? 'zum Abendhandel' : stamp(this, m.cutAt);
    for (const p of g.players.values()) {
      if (p.rival || (p.positions[s.symbol]?.qty ?? 0) <= 0) continue;
      g.notify(p.id, { kind: 'agm', title: `Einladung: Hauptversammlung ${s.name}`, text: `Als Aktionär stimmst du mit ${p.positions[s.symbol].qty} ${plural(p.positions[s.symbol].qty, 'Stimme', 'Stimmen')} über ${items.length} ${plural(items.length, 'Punkt', 'Punkte')} ab. Gegenanträge, Stimmpakte und Stichtag bis ${cut}; Vollmachten bis zum Ende der Abstimmung.`, action: { view: 'termine' } });
    }
    try { g.npcAct?.onAgmAnnounced?.(m, s); } catch (e) { console.warn('[aktivisten]', e.message); }   // Gegenantrag eines Aktivisten (npcactivist.js)
    try { g.pAct?.onAgmAnnounced?.(m, s); } catch (e) { console.warn('[kampagne]', e.message); }   // Gegenantrag einer Aktionärskampagne (playeractivist.js)
    g.metaDirty = true;
    g.broadcast({ type: 'agm', agm: this.publicView(m) });
    return m;
  }

  /**
   * Wahrscheinlichkeit einer Sonderdividende auf der Tagesordnung: agmSpecialDivPerYear × Saisonlänge in Spieljahren
   * (Echtzeit: 91 Kalendertage ≈ 0,25 Jahre). Die Hauptversammlung bleibt je Saison – sonst sähe ein Spieler die HV einer
   * Aktie nur jede vierte Saison –, ihre Ausschüttung ist aber auf ein Spieljahr gerechnet realistisch.
   */
  specialDivChance() {
    const c = this.g.clock;
    const yrs = c?.calendarYears ? c.calendarYears(seasonMs(this.cfg)) : 0.25;
    return clamp((this.cfg.agmSpecialDivPerYear ?? 1) * yrs, 0, 1);
  }

  /**
   * Sonderdividende buchen: Kurs, Stopps und fairer Kurs fallen am Ex-Tag um den Betrag (exchange.exDividend), die Kasse
   * der Firma sinkt (credit.onPayout). Damit der Kurs nicht anschließend zum alten inneren Wert zurückgezogen wird (eine
   * Gratisrendite in Höhe der Dividende), sinkt auch der innere Wert um den Betrag: Den Teil, den der Buchwert-Anker nicht
   * schon abbildet, trägt der Abschlag f.payLog (fundamentals.fundamentalValue).
   */
  #payExtra(s, amount, label) {
    const g = this.g;
    let fv0 = null;
    try { fv0 = g.econ.fv(s); } catch { fv0 = null; }
    g.ex.exDividend(s, amount, label);
    g.credit?.onPayout(s, amount * s.shares);
    if (!(fv0 > 0) || !s.fund) return;
    try {
      const fv1 = g.econ.fv(s);
      const target = Math.max(0.5, fv0 - amount);
      if (fv1 > target) {
        // der Abschlag wirkt auf den Ertragswert; die aufgelaufene reguläre Dividende bleibt unberührt
        const core = Math.max(1e-6, fv1 - (s.fund.consensus !== undefined ? accruedDividend(s, g.day, this.cfg.quarterDays) : 0));
        s.fund.payLog = (s.fund.payLog ?? 0) + Math.log(clamp((core - (fv1 - target)) / core, 0.5, 1));
      }
      s.fv = g.econ.fv(s);
    } catch (e) { console.warn('[hv] innerer Wert', e.message); }
  }

  #agenda(s) {
    if (s.firm && this.g.firm?.bySymbol?.(s.symbol)) { const fi = this.g.firm.agmItems(s); if (fi?.length) return fi; }
    const f = s.fund, items = [];
    const payout = f?.payout ?? s.payout ?? 0.3;
    const growth = f?.g ?? s.growth ?? 0.1;
    const add = (key, extra) => {
      const it = { key, ...ITEMS[key], ...extra };
      // Empfehlung des Stimmrechtsberaters → erwarteter Zustimmungsanteil der Fonds
      it.advice = it.good >= 0 ? 'yes' : 'no';
      it.inst = clamp((it.advice === 'yes' ? 0.66 : 0.36) + rnd(-0.12, 0.12), 0.1, 0.9);
      it.p = r2(clamp(0.5 + (it.inst - 0.5) * 2.2, 0.08, 0.92));   // Wahrscheinlichkeit der Annahme (Markterwartung)
      items.push(it);
    };
    // Ausschüttungen und Rückkäufe nur, soweit die Bilanz sie trägt (credit.js: Gewinn, überschüssige Kasse bzw. Eigenkapital)
    const cap = this.g.credit?.payoutCapacity(s) ?? 0.05;
    // Sonderdividende selten und klein (BALANCING.md, Abschnitt „Geld und Kosten“): Die reguläre Dividende läuft quartalsweise
    // über den inneren Wert (fundamentals.accruedDividend). Früher stand auf jeder Hauptversammlung – einmal je Saison, also
    // viermal im Spieljahr – eine Sonderdividende von 1–3 % des Kurses; die Ausschüttungsrendite lag damit bei 6–8 % p. a.
    // Jetzt im Mittel agmSpecialDivPerYear Vorschläge je Aktie und Spieljahr (auf die Saisonlänge umgerechnet), 0,5–1,5 %.
    if (payout > 0 && cap >= 0.01 && Math.random() < this.specialDivChance()) {
      const amount = r2(Math.max(0.05, s.last * Math.min(cap, rnd(0.005, 0.015))));
      add('dividend', { amount, desc: `Einmalige Ausschüttung von ${fmt(amount)} € je Aktie aus den Rücklagen (zahlbar bei Annahme sofort).`, good: growth < 0.15 ? 1 : -0.2, impact: 0.004 });
    }
    if (Math.random() < 0.3 && cap >= 0.015) {   // seltener als früher (0,55): sonst ≈ 50 Rückkäufe je Spieljahr (BALANCING.md Abschn. 14)
      const k = r2(Math.min(cap, rnd(0.02, 0.05)));
      add('buyback', { k, desc: `Der Vorstand darf bis zu ${Math.round(k * 100)} % der Aktien zurückkaufen.`, good: growth < 0.2 ? 1 : 0.2, impact: 0.005 });
    }
    if (growth > 0.15 || Math.random() < 0.15) {
      const k = r2(rnd(0.05, 0.12));
      add('capital', { k, desc: `Ausgabe von bis zu ${Math.round(k * 100)} % neuen Aktien, um Wachstum zu finanzieren.`, good: growth > 0.2 ? 0.3 : -1, impact: -0.005 });
    }
    if (Math.random() < 0.5 || items.length < 2) {
      const rich = Math.random() < 0.5;
      add('pay', { rich, desc: rich ? 'Höhere Boni, die sich am Aktienkurs orientieren – Kritiker sprechen von Selbstbedienung.' : 'Vergütung stärker an langfristige Ziele (Gewinn, Klimaziele) gekoppelt.', good: rich ? -1 : 1, impact: rich ? -0.004 : 0.003 });
    }
    // Routinepunkt, damit jede Versammlung mindestens zwei Punkte hat (früher sorgte die fast immer vorgeschlagene
    // Sonderdividende dafür): Wahl des Abschlussprüfers, ohne Kurswirkung
    if (items.length < 2) add('auditor', { desc: `Der Aufsichtsrat schlägt die Prüfungsgesellschaft ${AUDITOR} für das laufende Geschäftsjahr vor.`, good: 1, impact: 0 });
    return items;
  }

  // ================================================================ Abstimmen
  vote(p, id, choices, { ack = false } = {}) {
    const m = this.open.find((x) => x.id === String(id ?? ''));
    if (!m) throw new Error('Diese Hauptversammlung ist beendet oder unbekannt');
    if (this.g.clock.now() >= m.endsAt) throw new Error('Die Abstimmung ist bereits geschlossen');
    const qty = Math.max(0, p.positions[m.symbol]?.qty ?? 0);
    // Spielerfirma: Der Vorstand einer beteiligten Firma stimmt mit deren Paket (firmleague.js)
    const block = qty <= 0 && this.g.stocks.get(m.symbol)?.firm ? this.g.firm?.agmBlock?.(m.symbol, p.id) : null;
    // Vertreter mit Stimmrechtsvollmacht (agmsocial.js) stimmen auch ohne eigene Aktien ab
    if (qty <= 0 && !block && !S.proxiesHeld(this, m, p).length) throw new Error(`Abstimmen dürfen nur Aktionäre von ${m.symbol} (Bestand im Hauptdepot) und Vertreter mit Vollmacht`);
    const v = {};
    for (const it of m.items) {
      const c = choices?.[it.key];
      if (c === undefined || c === null || c === '') continue;
      if (!['yes', 'no', 'abstain'].includes(c)) throw new Error('Ungültige Stimme');
      v[it.key] = c;
    }
    if (!Object.keys(v).length) throw new Error('Bitte mindestens einen Punkt abstimmen');
    // Stimmpakt: eine andere Stimme zum Paktpunkt bricht den Pakt – nur nach ausdrücklicher Bestätigung
    const pact = S.pactFor(this, m, p.id);
    const me = pact?.members.find((y) => y.pid === p.id && y.status === 'aktiv');
    if (me && v[pact.item] && v[pact.item] !== pact.choice && !ack) throw new Error(`Stimmpakt: Du hast zu „${pact.itemTitle}“ ${CHOICE[pact.choice]} zugesagt. Eine andere Stimme bricht den Pakt und kostet deine Kaution von ${fmt(me.kaution)} €. Bitte bestätigen.`);
    const first = !m.votes[p.id];
    m.votes[p.id] = { qty, choices: { ...(m.votes[p.id]?.choices ?? {}), ...v }, ts: this.g.clock.now() };
    this.g.metaDirty = true;
    if (first && !p.rival) { this.g.prog.event(p, 'agm'); this.g.prog.addXp(p, 10); }
    return this.publicView(m, p);
  }
  /** Stimme ohne Prüfungen eintragen (Stimmpakt: Zusage beim Beitritt und vor der Auszählung) */
  castInternal(p, m, choices) {
    m.votes[p.id] = { qty: Math.max(0, p.positions[m.symbol]?.qty ?? 0), choices: { ...(m.votes[p.id]?.choices ?? {}), ...choices }, ts: this.g.clock.now() };
    this.g.metaDirty = true;
  }

  // ================================================================ Vollmachten, Gegenanträge, Stimmpakte (agmsocial.js)
  proxy(p, o) { S.proxyOp(this, p, o); return this.view(p); }
  counter(p, o) { S.counterOp(this, p, o); return this.view(p); }
  pact(p, o) { S.pactOp(this, p, o); return this.view(p); }
  /** reservierte Kautionen eines Kontos (exchange.reserved) */
  hold(acc) { return S.hold(this, acc); }

  /** Rivalen stimmen nach Charakter ab (aus rivals.js, gelegentlich) */
  rivalVotes() {
    const g = this.g;
    for (const m of this.open) {
      // Gegenanträge großer Rivalen: Einkommensjäger wollen mehr Dividende, Querdenker verweigern bei Unterbewertung die Entlastung
      if (this.cfg.agmCounter !== false && !m.cut && g.clock.now() < (m.cutAt ?? 0)) {
        const s = g.stocks.get(m.symbol);
        for (const p of g.rivals?.active() ?? []) {
          if (hashUnit(`cm|${m.id}|${p.id}|${Math.floor(g.clock.now() / 3.6e6)}`) > 0.04 || (p.positions[m.symbol]?.qty ?? 0) <= 0) continue; // ohne Math.random: der Kursverlauf bleibt gleich
          const style = g.rivals.character(p).style;
          try {
            const r = S.divRange(this, m);
            if (style === 'income' && r && r.hi >= r.base * 1.06) S.counterOp(this, p, { op: 'file', id: m.id, kind: 'dividende', amount: r2(Math.min(r.hi, r.base * 1.3)), _rival: true });
            else if (style === 'contra' && s?.fv > 0 && s.last < s.fv * 0.92) S.counterOp(this, p, { op: 'file', id: m.id, kind: 'entlastung', _rival: true });
          } catch { /* nicht berechtigt */ }
        }
      }
      for (const p of g.rivals?.active() ?? []) {
        if (m.items.every((it) => m.votes[p.id]?.choices?.[it.key]) || (p.positions[m.symbol]?.qty ?? 0) <= 0) continue;
        const style = g.rivals.character(p).style;
        const ch = {};
        for (const it of m.items) {
          let yes = it.advice === 'yes';
          if (style === 'income' && (it.key === 'dividend' || (it.cmKind === 'dividende' && it.amount > it.base))) yes = true;
          if (style === 'value' && (it.key === 'buyback' || it.key === 'dividend')) yes = true;
          if (style === 'value' && it.key === 'capital') yes = false;
          if (style === 'contra') yes = !yes;
          if (style === 'momentum' && it.key === 'pay') yes = true;
          if (style === 'index') { ch[it.key] = it.advice; continue; }
          ch[it.key] = yes ? 'yes' : 'no';
        }
        try { this.vote(p, m.id, ch); } catch { /* egal */ }
      }
    }
  }

  // ================================================================ Takt
  tick() {
    const now = this.g.clock.now();
    for (const m of this.open) {
      if (!m.cut && now >= (m.cutAt ?? 0) && now < m.endsAt) { try { this.#cut(m); } catch (e) { console.warn('[hv/frist]', e.message); m.cut = true; } }
      if (now >= m.endsAt) { try { this.#close(m); } catch (e) { console.warn('[hv]', e.message); m.status = 'done'; S.release(this, m, 'Auszählung nicht möglich'); } }
    }
    if ((this.state.pacts.length || this.state.proxies.length) && S.sweep(this)) this.g.metaDirty = true;
  }

  /** Antragsfrist und Stichtag: Bestände festhalten, Gegenanträge prüfen, Stimmpakte binden */
  #cut(m) {
    const g = this.g;
    m.cut = true;
    const rec = {};
    for (const p of g.players.values()) {
      if (p.rival) continue;
      const q = Math.max(0, p.positions[m.symbol]?.qty ?? 0);
      if (q > 0) rec[p.id] = q;
    }
    m.record = rec;
    S.countersAtCut(this, m);
    try { g.pAct?.onAgmCut?.(m); } catch (e) { console.warn('[kampagne]', e.message); }   // Unterstützer einer Aktionärskampagne stimmen mit (playeractivist.js)
    S.pactsAtCut(this, m);
    g.metaDirty = true;
  }

  /**
   * Stimmen zählen: eigene Stimmen (Minimum aus Bestand bei Abgabe und jetzt), Vollmachten (Bestand zum Stichtag, höchstens
   * jetzt; die eigene Stimme geht vor), Fonds und Aktionärsvereinigung. noise = Streuung der Fonds (nur echte Auszählung).
   */
  #count(m, fw, noise) {
    const g = this.g;
    const tally = Object.fromEntries(m.items.map((it) => [it.key, { yes: 0, no: 0, abstain: 0, players: { yes: 0, no: 0 }, proxy: { yes: 0, no: 0 }, avw: 0 }]));
    const weight = (pid, cap) => {
      const p = g.players.get(pid);
      let w = Math.min(cap, Math.max(0, p?.positions[m.symbol]?.qty ?? 0));
      if (fw?.record) w = Math.min(w, fw.record[pid] ?? 0);   // Paket 1: nach dem Stichtag gekaufte Aktien stimmen nicht mit
      return w;
    };
    let playerVotes = 0;
    for (const [pid, v] of Object.entries(m.votes)) {
      const w = weight(pid, v.qty);
      if (w <= 0) continue;
      playerVotes += w;
      for (const [k, c] of Object.entries(v.choices)) {
        if (!tally[k]) continue;
        tally[k][c] += w;
        if (c !== 'abstain') tally[k].players[c] += w;
      }
    }
    const uses = [], idle = [];
    if (this.cfg.agmProxies !== false) {
      const from = new Set(this.state.proxies.filter((x) => x.status === 'aktiv').map((x) => x.from));
      for (const pid of from) {
        const x = S.proxyFor(this, m, pid);
        if (!x || g.players.get(pid)?.rival) continue;
        const w = weight(pid, m.record ? (m.record[pid] ?? 0) : Infinity);
        if (!(w > 0)) continue;
        const own = m.votes[pid]?.choices ?? {};
        const used = {};
        for (const it of m.items) {
          if (own[it.key]) continue;   // eigene Stimme geht der Vollmacht vor
          const c = S.proxyChoice(this, m, x, it.key);
          if (c !== 'yes' && c !== 'no' && c !== 'abstain') continue;
          const t = tally[it.key];
          t[c] += w;
          if (c !== 'abstain') { t.players[c] += w; t.proxy[c] += w; }
          used[it.key] = c;
        }
        if (Object.keys(used).length) { playerVotes += w; uses.push({ x, w, used }); } else idle.push({ x, w });
      }
    }
    // Fonds: Präsenz etwa anderthalbmal so groß wie die Spielerstimmen (mindestens 2.000 Stimmen); dazu die Kleinaktionäre der
    // Aktionärsvereinigung nach ihrer Leitlinie
    const inst = Math.max(2000, Math.round(playerVotes * this.cfg.agmFundWeight));
    const avw = S.avwBase(this, inst);
    // echte Auszählung: Fonds und Vereinigung erst in #close je Punkt (Zufallsfolge wie vor den Gegenanträgen)
    if (!noise) for (const it of m.items) this.#inst(m, tally[it.key], it, inst, avw, false);
    return { tally, playerVotes, inst, avw, uses, idle };
  }
  /** Fonds- und Vereinigungsstimmen zu einem Punkt */
  #inst(m, t, it, inst, avw, noise) {
    const instYes = noise ? clamp(it.inst + rnd(-0.08, 0.08), 0.02, 0.98) : it.inst;
    t.yes += Math.round(inst * instYes);
    t.no += Math.round(inst * (1 - instYes));
    if (it.fundShare > 0) t.yes += Math.round(inst * it.fundShare);   // Anteil eines aktivistischen Großaktionärs (npcactivist.js)
    const c = m.avw?.[it.key]?.choice;
    if (avw > 0 && (c === 'yes' || c === 'no' || c === 'abstain')) { t[c] += avw; t.avw = avw; }
  }

  #close(m) {
    const g = this.g, s = g.stocks.get(m.symbol);
    if (!m.cut) this.#cut(m);
    m.status = 'done';
    S.pactsBeforeTally(this, m);   // Bruch feststellen, Zusagen treuer Mitglieder als Stimme eintragen
    // Spielerfirma: Gewichte der Gründergruppe; mit Aktionärsanträgen auch die Stichtagsbestände (firmactivist.js, Paket 1)
    const fw = s?.firm && m.items.some((it) => it.firm) ? g.firm?.agmWeights?.(s) : null;
    const { tally, playerVotes, inst, avw, uses, idle } = this.#count(m, fw, true);
    // Beschlüsse umsetzen. Ohne Gegenanträge sofort je Punkt (wie bisher, gleiche Zufallsfolge); mit Gegenanträgen erst,
    // wenn alle Ergebnisse feststehen (ein angenommener Dividenden-Gegenantrag ersetzt die Dividende der Verwaltung)
    const defer = m.items.some((it) => it.counter);
    let factor = 1;
    const apply = (it, r) => {
      // Überraschung gegenüber der Erwartung
      factor *= Math.exp(it.impact * ((r.ok ? 1 : 0) - it.p));
      if (!s || it.firm || it.counter) return;
      if (r.ok && it.key === 'dividend' && !r.replaced) this.#payExtra(s, it.amount, 'Sonderdividende');
      if (r.ok && it.key === 'buyback') g.corp.buyback(s, it.k);
      if (r.ok && it.key === 'capital') g.corp.capitalIncrease(s, it.k);
    };
    // Spielerfirma: Spieler und Fonds vertreten den Streubesitz
    const results = [];
    for (const it of m.items) {
      const t = tally[it.key];
      this.#inst(m, t, it, inst, avw, true);
      let share = t.yes / Math.max(1, t.yes + t.no);
      let group = null;
      if (fw) {
        // Gründergruppe stimmt für die Anträge ihres Vorstands; bei Interessenkonflikt nur die Mitgründer
        const grp = it.conflict ? fw.cof : fw.group;
        // Pakete beteiligter Spielerfirmen (firmleague.js): ihr Vorstand stimmt mit dem ganzen Paket, sonst Enthaltung
        let bAll = 0, bYes = 0, bVote = 0;
        for (const b of fw.blocks ?? []) {
          bAll += b.w;
          const c = m.votes[b.pid]?.choices?.[it.key];
          if (c === 'yes' || c === 'no') { bVote += b.w; if (c === 'yes') bYes += b.w; }
        }
        const flt = Math.max(0, 1 - fw.group - bAll);
        share = ((it.against ? 0 : grp) + bYes + flt * share) / Math.max(1e-9, grp + bVote + flt);   // Paket 1: gegen Aktionärsanträge stimmt die Gruppe mit Nein
        group = r2(grp * 100);
      }
      const ok = share > 0.5;
      results.push({ key: it.key, title: it.title, ok, share: r2(share * 100), yes: t.yes, no: t.no, abstain: t.abstain, players: t.players, advice: it.advice, ...(group !== null ? { group } : {}),
        ...(t.proxy.yes || t.proxy.no ? { proxy: t.proxy } : {}), ...(t.avw ? { avw: m.avw?.[it.key]?.choice ?? null } : {}), ...(it.counter ? { counter: true } : {}) });
      if (!defer) apply(it, results.at(-1));
    }
    // Gegenanträge: angenommene ersetzen bzw. ergänzen die Beschlüsse (Wirkungen begrenzt)
    const fx = this.#counterEffects(m, s, results, fw);
    factor *= fx.factor;
    if (defer) for (const it of m.items) apply(it, results.find((x) => x.key === it.key));
    if (s && !fw && fx.div > 0) this.#payExtra(s, fx.div, 'Sonderdividende (Gegenantrag)');
    g.causes?.set('Beschlüsse der Hauptversammlung');
    if (s) g.econ.shiftFair(s, factor);
    if (s && fw) { try { g.firm.agmApply(m, s, results); } catch (e) { console.warn('[hv/firma]', e.message); } }
    m.results = results;
    m.playerVotes = playerVotes;
    m.instVotes = inst;
    S.pactsSettle(this, m);   // Kautionen: verfallen an die Treuen bzw. frei
    this.#proxyReport(m, results, uses, idle);
    const swung = results.filter((r) => (r.ok ? 'yes' : 'no') !== r.advice);
    const txt = `Hauptversammlung ${m.name}: ${results.map((r) => `${r.title} ${r.ok ? 'angenommen' : 'abgelehnt'} (${String(r.share).replace('.', ',')} %)`).join(' · ')}`;
    { const ok = results.filter((r) => r.ok).map((r) => r.title); g.chronicle?.add?.(m.symbol, { kind: 'agm', title: ok.length ? `Hauptversammlung: ${ok.join(', ')} beschlossen` : 'Hauptversammlung: alle Vorschläge abgelehnt', text: txt.replace(/^Hauptversammlung [^:]*: /, ''), data: { swung: swung.length } }); }
    const hvNews = { id: `hv-r-${m.id}`, title: txt, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: s ? [s.sector] : [], symbol: m.symbol, ts: Date.now() };
    try { g.mktai?.agm(m, s, results, hvNews); } catch (e) { console.warn('[märkte/ki] hv', e.message); }   // Rede, Fragen, Antworten (mktai.js), nur Text
    g.addNews(hvNews, false);
    g.log('corporate', txt, { symbol: m.symbol });
    // Sonderdividende je Aktie, die jetzt gebucht wurde (Vorschlag des Vorstands bzw. angenommener Gegenantrag); Spielerfirma: firm.agmApply
    const divIt = m.items.find((x) => x.key === 'dividend'), divRes = results.find((x) => x.key === 'dividend');
    const divPer = s && !fw ? (divRes?.ok && !divRes.replaced ? divIt?.amount ?? 0 : 0) + fx.div : 0;
    for (const pid of Object.keys(m.votes)) {
      const p = g.players.get(pid);
      if (!p || p.rival) continue;
      g.notify(pid, agmResultMsg({ name: m.name, symbol: m.symbol, results, choices: m.votes[pid].choices ?? {}, qty: p.positions?.[m.symbol]?.qty ?? 0, divPer }));
    }
    const proxyVotes = uses.reduce((a, u) => a + u.w, 0);
    this.state.history.unshift({ id: m.id, symbol: m.symbol, name: m.name, endsAt: m.endsAt, results, playerVotes, instVotes: inst, voters: Object.keys(m.votes).length, ...(proxyVotes ? { proxyVotes } : {}), ...(m.counter?.length ? { counter: m.counter.filter((c) => ['angenommen', 'abgelehnt'].includes(c.status)).length } : {}) });
    this.state.history = this.state.history.slice(0, 30);
    this.state.meetings = this.state.meetings.filter((x) => x.status === 'open');
    S.release(this, m, 'Versammlung beendet');
    S.prune(this);
    g.metaDirty = true;
    g.broadcast({ type: 'agm', agm: { id: m.id, symbol: m.symbol, status: 'done', results } });
  }

  /**
   * Angenommene Gegenanträge umsetzen. Dividende: der Gegenbetrag ersetzt den Vorschlag (höchstens die Ausschüttungsfähigkeit);
   * Entlastung verweigert: Spielerfirma über firmgov (Glaubwürdigkeit), sonst kleiner Abschlag auf den inneren Wert;
   * Aufsichtsrat: Sitz für diese und die nächste Saison (firmmarket.boardMembers).
   */
  #counterEffects(m, s, results, fw) {
    const g = this.g;
    const out = { factor: 1, div: 0 };
    for (const cm of (m.counter ?? []).filter((c) => c.status === 'offen')) {
      const r = results.find((x) => x.key === cm.key);
      cm.status = r?.ok ? 'angenommen' : 'abgelehnt';
      cm.share = r?.share ?? null;
      if (!r?.ok || !s) continue;
      if (cm.kind === 'dividende') {
        const b = results.find((x) => x.key === 'dividend'), it = m.items.find((x) => x.key === 'dividend');
        if (!b || !it) continue;
        const cap = (g.credit?.payoutCapacity?.(s) ?? 0) * s.last;
        const amt = r2(Math.max(0.01, Math.min(cm.amount, Math.max(it.amount, cap))));
        b.replaced = true;
        r.amount = amt;
        if (fw) { b.ok = true; it.amount = amt; } else out.div = amt;
      } else if (cm.kind === 'entlastung') {
        const b = results.find((x) => x.key === 'discharge');
        if (b) { b.ok = false; b.denied = true; } else {
          out.factor *= 1 - clamp(Number(this.cfg.agmCmDischargeHit ?? 1), 0, 5) / 100;
          const title = `${m.name}: Hauptversammlung verweigert dem Vorstand die Entlastung (Gegenantrag von ${cm.name})`;
          g.addNews({ id: `hv-e-${m.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: -0.3, sectors: [s.sector], symbol: m.symbol, ts: Date.now() }, false);
          g.chronicle?.add?.(m.symbol, { kind: 'agm', title: 'Entlastung des Vorstands verweigert', text: title });
          // NPC-Firma: mit großem Stimmenblock Strategieprüfung, sonst höhere Wechselgefahr für den Vorstand (npcstrat.js)
          try { g.npcStrat?.onDischargeDenied?.(s, m, r, cm); } catch (e) { console.warn('[hv/strategie]', e.message); }
        }
      } else if (cm.kind === 'strategie' && !fw) {
        // Strategiewechsel beschlossen: der Vorstand muss umsteuern, ohne Sperrfrist (npcstrat.js)
        try { g.npcStrat?.onAgmStrategy?.(s, cm); } catch (e) { console.warn('[hv/strategie]', e.message); }
      } else if (cm.kind === 'aufsichtsrat' && fw && cm.cand) {
        const pf = g.firm?.bySymbol?.(m.symbol);
        if (!pf) continue;
        pf.agmSeat = { pid: cm.cand.pid, name: cm.cand.name, season: g.season.n, until: g.season.n + 1, day: g.day };
        const title = `${pf.name}: Hauptversammlung wählt ${cm.cand.name} in den Aufsichtsrat (Gegenantrag)`;
        g.addNews({ id: `hv-a-${m.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: m.symbol, ts: Date.now() }, false);
        g.chronicle?.add?.(m.symbol, { kind: 'agm', title: 'Gegenkandidat in den Aufsichtsrat gewählt', text: title });
        if (!g.players.get(cm.cand.pid)?.rival) g.notify(cm.cand.pid, { kind: 'agm', title: `Gewählt: Aufsichtsrat ${pf.name}`, text: 'Du hast für diese und die nächste Saison einen Sitz im Aufsichtsrat und stimmst über Großprojekte, Anleihen, Joint Ventures und Standorte mit.', action: { view: 'termine' } });
      }
    }
    return out;
  }

  /** Vollmachtgeber erfahren, wie ihre Stimmen genutzt wurden */
  #proxyReport(m, results, uses, idle) {
    const g = this.g;
    const title = (k) => m.items.find((i) => i.key === k)?.title ?? k;
    for (const u of uses) {
      const items = Object.entries(u.used).map(([k, c]) => ({ title: title(k), c, ok: results.find((r) => r.key === k)?.ok ?? null, instr: !!u.x.instr?.[k] }));
      u.x.uses = [{ agm: m.id, name: m.name, symbol: m.symbol, day: g.day, w: u.w, by: u.x.to.name, items }, ...(u.x.uses ?? [])].slice(0, 5);
      g.notify(u.x.from, { kind: 'agm', title: `Deine Vollmacht: Hauptversammlung ${m.name}`, text: `${u.x.to.name} hat mit deinen ${u.w} Stimmen abgestimmt: ${items.map((i) => `${i.title} ${CHOICE[i.c]}${i.instr ? ' (Weisung)' : ''}`).join(' · ')}.`, action: { view: 'termine' } });
    }
    for (const u of idle) {
      u.x.uses = [{ agm: m.id, name: m.name, symbol: m.symbol, day: g.day, w: 0, by: u.x.to.name, items: [] }, ...(u.x.uses ?? [])].slice(0, 5);
      g.notify(u.x.from, { kind: 'agm', title: `Deine Vollmacht: Hauptversammlung ${m.name}`, text: `${u.x.to.name} hat nicht abgestimmt – deine ${u.w} Stimmen blieben ungenutzt.`, action: { view: 'termine' } });
    }
  }

  /**
   * Offene Hauptversammlung einer Aktie absagen (z. B. Insolvenz mit Schuldenschnitt: Ausschüttungen, Rückkauf und
   * Kapitalerhöhung wären auf die alte Aktienzahl berechnet). Abstimmende Spieler werden benachrichtigt.
   */
  cancel(sym, why) {
    const g = this.g;
    const hit = this.open.filter((m) => m.symbol === sym);
    for (const m of hit) {
      m.status = 'cancelled';
      for (const pid of Object.keys(m.votes ?? {})) { const p = g.players.get(pid); if (p && !p.rival) g.notify(pid, { kind: 'agm', title: `Hauptversammlung ${m.name} abgesagt`, text: `${why}.` }); }
      g.chronicle?.add?.(sym, { kind: 'agm', title: 'Hauptversammlung abgesagt', text: why });
      S.release(this, m, `Hauptversammlung abgesagt: ${why}`);
    }
    if (hit.length) { this.state.meetings = this.state.meetings.filter((x) => x.status === 'open'); g.metaDirty = true; }
    return hit.length;
  }

  /** neue Saison: Zählung beginnt neu (Pakte ohne Geldwirkung aufgelöst – die Depots starten ohnehin neu) */
  onSeason() { S.release(this, null, 'Saisonwechsel'); this.state.meetings = []; }

  // ================================================================ Ansichten
  publicView(m, viewer = null) {
    const g = this.g;
    const myQty = viewer ? Math.max(0, viewer.positions?.[m.symbol]?.qty ?? 0) : 0;
    // Gewicht der Stimmpakte für die Veröffentlichung: Anteil an allen Stimmen des Punkts (Probezählung ohne Streuung)
    let totals = null;
    if (this.state.pacts.some((x) => x.agm === m.id && ['offen', 'gebunden'].includes(x.status))) {
      const s = g.stocks.get(m.symbol);
      const fw = s?.firm && m.items.some((it) => it.firm) ? g.firm?.agmWeights?.(s) : null;
      const c = this.#count(m, fw, false);
      totals = Object.fromEntries(Object.entries(c.tally).map(([k, t]) => [k, t.yes + t.no + t.abstain]));
    }
    const soc = S.meetingView(this, m, viewer, totals);
    const block = viewer && myQty <= 0 && g.stocks.get(m.symbol)?.firm ? g.firm?.agmBlock?.(m.symbol, viewer.id) : null;
    return {
      id: m.id, symbol: m.symbol, name: m.name, endsAt: m.endsAt, status: m.status, advisor: ADVISOR,
      live: !!g.afterHours(),
      items: m.items.map((it) => ({ key: it.key, title: it.title, icon: it.icon, desc: it.desc, advice: it.advice, p: it.p, counter: !!it.counter, cmKind: it.cmKind ?? null, avw: m.avw?.[it.key]?.choice ?? null, avwWhy: m.avw?.[it.key]?.why ?? null })),
      voters: Object.keys(m.votes).length, votes: Object.values(m.votes).reduce((a, v) => a + v.qty, 0),
      mine: viewer ? m.votes[viewer.id]?.choices ?? null : null, myQty, results: m.results ?? null,
      canVote: !!viewer && (myQty > 0 || !!block || !!soc.held),
      ...soc,
    };
  }
  view(viewer) {
    return {
      open: this.open.map((m) => this.publicView(m, viewer)).sort((a, b) => b.myQty - a.myQty || a.endsAt - b.endsAt),
      history: this.state.history.slice(0, 10), advisor: ADVISOR, avw: S.AVW, me: S.mineView(this, viewer),
    };
  }
  calendarItems() {
    const now = this.g.clock.now();
    return this.open.flatMap((m) => [
      ...(!m.cut && (m.cutAt ?? 0) > now ? [{ ts: m.cutAt, kind: 'agm', symbol: m.symbol, title: `Antragsfrist Hauptversammlung ${m.name}`, detail: 'Gegenanträge, Stimmpakte, Stichtag für Vollmachten' }] : []),
      { ts: m.endsAt, kind: 'agm', symbol: m.symbol, title: `Hauptversammlung ${m.name}`, detail: m.items.map((i) => i.title).join(', ') },
    ]);
  }
  diag() { return S.diag(this); }
}
