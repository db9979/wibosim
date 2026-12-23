// Aktionärskampagnen von Spielern und Clans bei NPC-Firmen (BALANCING.md Abschnitt 50). Wer mindestens pActMinPct % der
// Aktien hält (oder ersatzweise pActMinValue € Kurswert; zugerechnet wie bei den Meldeschwellen: Hauptdepot, eigene
// Battle-Depots, selbst verwalteter Clan-Fonds), startet eine öffentliche Kampagne mit genau einer Forderung:
// Umbau, mehr Dividende, Vorstandswechsel oder Verkauf der Firma. Ein Clan startet über seine Leitung bzw. die
// Fondsmanager; dann zählt der Bestand aller Mitglieder zusammen.
//
// Kosten und Bindung: Kampagnenkosten pActFee € (Senke, Buchungsart 'campaign') und eine Sperre: Fällt der Bestand des
// Initiators (bzw. des Clans) unter die Schwelle vom Start, endet die Kampagne sofort (abgebrochen, Kosten verloren).
//
// Unterstützung: Andere Aktionäre schließen sich öffentlich an (Zusage mit ihren Aktien) oder stellen sich dagegen.
// Gezählt wird nur, was tatsächlich gehalten wird – auf der Hauptversammlung der Bestand zum Stichtag (agm.castInternal),
// beim Vorstand der Bestand am Entscheidungstag, jeweils höchstens die Zusage. Konten vom selben Anschluss wie der
// Initiator können sich nicht anschließen (Börsenaufsicht).
//
// Entscheidung:
//  – Umbau, Dividende, Vorstandswechsel: Steht die Hauptversammlung der Saison noch aus, stellt die Kampagne mit der
//    Einladung einen Gegenantrag (agmsocial.fileCampaignCounter: „Strategiewechsel“ bzw. „Entlastung verweigern“). Alle
//    Unterstützer stimmen zum Stichtag automatisch mit (wer selbst abstimmt, dessen Stimme gilt). Angenommen → Wechsel
//    der Strategie bzw. des Vorstands.
//  – Sonst (und immer beim Verkauf) antwortet der Vorstand nach pActBoardDays Handelstagen: Chance aus Unterstützung
//    (Anteil bis pActFullPct %), Passung der Forderung (npcstrat.fitOf) und Schwäche der Firma (npcstrat.isTarget).
//  – Verkauf: Der Vorstand leitet einen Verkaufsprozess ein – corporate.js sucht ein Quartal lang gezielt Bieter
//    (bescheidener Aufschlag 10–20 %, Gegenbieter doppelt so wahrscheinlich).
//
// Missbrauchsschutz: eine laufende Kampagne je Spieler (auch je Clan), Wartezeit pActCooldownDays nach dem Ende, eine
// Kampagne je Firma (nicht neben einem Aktivistenfonds), keine Spielerfirmen (dort gelten die Aktionärsanträge der
// Hauptversammlung, firmactivist.js), keine Kampagne mit Leerverkauf in der Aktie, keine Kursreaktion beim Start.
// Zufall nur aus Hashes – die Folge von Math.random bleibt unverändert.
import { hashUnit } from './margins.js';
import { clamp, cleanText, fmt, r2, plural } from './util.js';
import { KINDS, fitOf, isTarget, pressCeo } from './npcstrat.js';
import { fileCampaignCounter, dropCampaignCounter } from './agmsocial.js';
import { LINK_RE } from './messages.js';

export const DEMANDS = {
  umbau: { label: 'Umbau', text: 'einen Umbau des Unternehmens', strat: 'umbau', hv: 'strategie' },
  dividende: { label: 'Mehr Dividende', text: 'mehr Ausschüttung an die Aktionäre', strat: 'dividende', hv: 'strategie' },
  vorstand: { label: 'Vorstandswechsel', text: 'einen Wechsel an der Spitze des Vorstands', strat: null, hv: 'entlastung' },
  verkauf: { label: 'Verkauf der Firma', text: 'den Verkauf des Unternehmens', strat: null, hv: null },
};
const DONE_MAX = 40, PLEDGES_MAX = 60, REASON = 160;
const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund && !!s.strat?.kind;
const human = (p) => !!p && !p.rival && !p.banned;
const pc = (x, d = 1) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export class PlayerActivism {
  constructor(g, saved) {
    this.g = g;
    const sv = saved && typeof saved === 'object' ? saved : {};
    this.salt = Number.isFinite(sv.salt) ? sv.salt : Math.floor(hashUnit(`pact|${g?.season?.startedAt ?? 0}|${g?.day ?? 0}`) * 1e9);
    this.list = Array.isArray(sv.list) ? sv.list.filter((c) => c && typeof c.sym === 'string' && typeof c.pid === 'string') : [];
    this.done = Array.isArray(sv.done) ? sv.done.slice(0, DONE_MAX) : [];
    this.last = sv.last && typeof sv.last === 'object' ? sv.last : {};   // Spieler bzw. clan:ID → Tag des letzten Kampagnenendes
    this.sales = Array.isArray(sv.sales) ? sv.sales : [];                // Verkaufsprozesse {sym, from, until, id}
    this.counts = { start: 0, erfolg: 0, gescheitert: 0, abgebrochen: 0, hv: 0, vorstand: 0, verkauf: 0, kosten: 0, ...(sv.counts ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { salt: this.salt, list: this.list, done: this.done.slice(0, DONE_MAX), last: this.last, sales: this.sales, counts: this.counts }; }
  on() { return this.cfg.pAct !== false && this.cfg.npcStrat !== false && !!this.g.npcStrat; }
  qDays() { return Math.max(2, Number(this.cfg.quarterDays) || 63); }
  #num(k, d, lo, hi) { const v = Number(this.cfg[k]); return clamp(Number.isFinite(v) ? v : d, lo, hi); }
  active(sym) { return this.list.find((c) => c.sym === sym && c.status === 'aktiv') ?? null; }
  byId(id) { return this.list.find((c) => c.id === id) ?? null; }

  // ---------------------------------------------------------------- Bestände
  /** zugerechneter Bestand eines Spielers (Meldeschwellen-Zurechnung) */
  #stake(pid, sym) {
    const g = this.g;
    if (g.holdings?.stake) return g.holdings.stake(pid, sym).qty;
    return Math.max(0, g.players.get(pid)?.positions?.[sym]?.qty ?? 0);
  }
  /** Mitglieder, deren Bestand zählt: der Initiator bzw. alle Clan-Mitglieder */
  #members(c) {
    if (!c.clan) return [c.pid];
    const club = this.g.clubs?.get?.(c.clan.id);
    return club ? club.members.map((m) => m.id) : [c.pid];
  }
  /** Bestand der Initiatoren (Spieler oder Clan) */
  baseQty(c) { return this.#members(c).reduce((a, pid) => a + this.#stake(pid, c.sym), 0); }
  /** Stückzahl, die die Schwelle erreicht (Prozent oder ersatzweise Kurswert) */
  lockQty(s) {
    const pctQ = Math.ceil(this.#num('pActMinPct', 3, 0.1, 50) / 100 * Math.max(1, s.shares));
    const v = this.#num('pActMinValue', 1_000_000, 0, 1e12);
    return v > 0 && s.last > 0 ? Math.min(pctQ, Math.ceil(v / s.last)) : pctQ;
  }
  /** wirksamer Anteil einer Stückzahl: Prozent der Aktien, ersatzweise Kurswert im Verhältnis zur Schwelle */
  #eff(s, qty) {
    const minPct = this.#num('pActMinPct', 3, 0.1, 50) / 100, v = this.#num('pActMinValue', 1_000_000, 0, 1e12);
    const byPct = qty / Math.max(1, s.shares);
    return v > 0 ? Math.max(byPct, minPct * (qty * s.last) / v) : byPct;
  }
  /** Unterstützung: {pro, contra, net (wirksame Anteile), score 0..1, n} – Zusagen höchstens mit dem gehaltenen Bestand */
  support(c, s = this.g.stocks.get(c.sym)) {
    if (!s) return { pro: 0, contra: 0, net: 0, score: 0, n: 0, proQty: 0, contraQty: 0 };
    let proQty = this.baseQty(c), contraQty = 0, n = 0;
    for (const [pid, x] of Object.entries(c.pledges ?? {})) {
      const p = this.g.players.get(pid);
      if (!human(p)) continue;
      const q = Math.min(x.qty, Math.max(0, p.positions?.[c.sym]?.qty ?? 0));
      if (q <= 0) continue;
      n++;
      if (x.side === 'pro') proQty += q; else contraQty += q;
    }
    const pro = this.#eff(s, proQty), contra = this.#eff(s, contraQty);
    const net = Math.max(0, pro - contra);
    const full = this.#num('pActFullPct', 10, 1, 100) / 100;
    return { pro: r2(pro * 1e4) / 1e4, contra: r2(contra * 1e4) / 1e4, net: r2(net * 1e4) / 1e4, score: r2(clamp(net / full, 0, 1)), n, proQty, contraQty };
  }
  /** Passung der Forderung −1..1: Strategie nach fitOf, Vorstand nach Schwäche und Amtszeit, Verkauf nach Übernahmeneigung */
  fit(c, s) {
    const g = this.g, st = s.strat;
    const cheap = s.fv > 0 ? clamp(1 - s.last / s.fv, -0.3, 0.3) : 0;
    if (DEMANDS[c.demand]?.strat) return r2(clamp(fitOf(g, s, c.demand) - fitOf(g, s, st.kind), -1, 1));
    if (c.demand === 'vorstand') {
      const yrs = (g.day - (st.ceo?.since ?? g.day)) / Math.max(8, Number(this.cfg.daysPerYear) || 252);
      return r2(clamp(-0.1 + ((st.rv?.weak ?? 0) >= 2 ? 0.25 : 0) + (yrs >= 5 ? 0.1 : 0) + cheap + ((s.fund?.cr?.n ?? 8) >= 10 ? 0.1 : 0), -1, 1));
    }
    return r2(clamp(isTarget(s) - 0.3 + cheap, -1, 1));
  }
  /** Chance, dass der Vorstand nachgibt (ohne Hauptversammlung) */
  chance(c, s) {
    const sup = this.support(c, s);
    const base = this.#num('pActBaseChance', 10, 0, 100) / 100;
    return r2(clamp(base + 0.35 * sup.score + 0.6 * this.fit(c, s) + 0.25 * isTarget(s), 0.03, 0.85));
  }

  // ---------------------------------------------------------------- Start
  /** Warum p (allein oder für seinen Clan) keine Kampagne zu s starten kann ('' = möglich) */
  whyNot(p, s, { clan = false } = {}) {
    const g = this.g;
    if (!this.on()) return 'Aktionärskampagnen sind derzeit abgeschaltet';
    if (!human(p)) return 'Nur Mitspieler starten Kampagnen';
    if (!s || s.kind !== 'stock') return 'Unbekannte Aktie';
    if (s.firm) return 'Bei Spielerfirmen gelten die Aktionärsanträge der Hauptversammlung – dort keine Kampagnen';
    if (!isNpc(s)) return 'Kampagnen nur bei Computerfirmen mit Strategie';
    if ((p.positions?.[s.symbol]?.qty ?? 0) < 0) return 'Börsenaufsicht: Mit einem Leerverkauf in der Aktie ist keine Kampagne möglich';
    if (this.list.some((c) => c.status === 'aktiv' && c.pid === p.id)) return 'Du führst schon eine Kampagne – je Spieler eine gleichzeitig';
    const club = clan ? g.clubs?.clubOf?.(p.id) : null;
    if (clan && !club) return 'Du bist in keinem Clan';
    if (clan && !g.clubs.canManage?.(club, p.id)) return 'Für den Clan starten nur die Clanleitung und die Fondsmanager';
    if (club && this.list.some((c) => c.status === 'aktiv' && c.clan?.id === club.id)) return 'Dein Clan führt schon eine Kampagne';
    if (this.active(s.symbol)) return 'Zu dieser Firma läuft schon eine Aktionärskampagne – du kannst dich anschließen';
    if (g.npcAct?.active?.(s.symbol)?.status === 'aktiv') return 'Ein Aktivistenfonds führt dort bereits eine Kampagne – stimme auf der Hauptversammlung mit';
    const cd = Math.round(this.#num('pActCooldownDays', 63, 0, 1000));
    const lastP = this.last[p.id], lastC = club ? this.last[`clan:${club.id}`] : undefined;
    for (const l of [lastP, lastC]) if (Number.isFinite(l) && g.day - l < cd) return `Wartezeit nach der letzten Kampagne: noch ${cd - (g.day - l)} ${plural(cd - (g.day - l), 'Handelstag', 'Handelstage')}`;
    if (this.done.some((c) => c.sym === s.symbol && g.day - (c.endDay ?? c.day) < this.qDays())) return 'Zu dieser Firma gab es gerade erst eine Kampagne – frühestens ein Quartal danach wieder';
    const have = clan ? club.members.reduce((a, m) => a + this.#stake(m.id, s.symbol), 0) : this.#stake(p.id, s.symbol);
    const need = this.lockQty(s);
    if (have < need) {
      const v = this.#num('pActMinValue', 1_000_000, 0, 1e12);
      return `Kampagnen ab ${pc(this.#num('pActMinPct', 3, 0.1, 50) / 100)} der Aktien${v > 0 ? ` oder ${fmt(v)} € Kurswert` : ''} (${clan ? 'Clan zusammen' : 'du'}: ${have.toLocaleString('de-DE')} von ${need.toLocaleString('de-DE')} Stück)`;
    }
    const fee = this.#num('pActFee', 25_000, 0, 1e9);
    if (fee > 0 && (g.freeCash?.(p) ?? p.cash) < fee) return `Kampagnenkosten ${fmt(fee)} €: nicht genug freies Guthaben im Hauptdepot`;
    return '';
  }

  /** Kampagne starten. o: {symbol, demand, clan, reason} */
  launch(p, o = {}) {
    const g = this.g;
    const s = g.stocks.get(String(o.symbol ?? '').toUpperCase());
    const demand = String(o.demand ?? '');
    if (!DEMANDS[demand]) throw new Error('Bitte eine Forderung wählen: Umbau, mehr Dividende, Vorstandswechsel oder Verkauf');
    const clan = o.clan === true;
    const why = this.whyNot(p, s, { clan });
    if (why) throw new Error(why);
    if (DEMANDS[demand].strat && s.strat.kind === demand) throw new Error(`Die Firma verfolgt bereits die Strategie „${KINDS[demand].label}“`);
    let reason = null;
    if (o.reason) {
      const t = cleanText(String(o.reason).replace(/\s+/g, ' '), REASON);
      if (LINK_RE.test(t)) throw new Error('Links und Webadressen sind in der Begründung nicht erlaubt');
      if (t.length >= 5) reason = t;
    }
    const club = clan ? g.clubs.clubOf(p.id) : null;
    const fee = r2(this.#num('pActFee', 25_000, 0, 1e9));
    if (fee > 0) {
      p.cash -= fee; p.realized = (p.realized ?? 0) - fee;
      g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: s.symbol, side: 'fee', qty: 0, price: 0, fee, realized: -fee, kind: 'campaign' });
      g.markDirty(p);
      this.counts.kosten = r2((this.counts.kosten ?? 0) + fee);
    }
    const agm = g.agm;
    const held = agm?.state?.held?.[s.symbol] === g.season?.n && !(agm?.open ?? []).some((m) => m.symbol === s.symbol && !m.cut);
    const hvOk = !!DEMANDS[demand].hv && this.cfg.agmEnabled !== false && this.cfg.agmCounter !== false && !held;
    const who = club ? `Clan [${club.tag}] ${club.name}` : p.name;
    const c = {
      id: `pact-${s.symbol}-${g.day}-${String(p.id).slice(0, 6)}`, sym: s.symbol, name: s.name, pid: p.id, pname: p.name, who,
      clan: club ? { id: club.id, tag: club.tag, name: club.name } : null, demand, from: s.strat.kind, reason, day: g.day,
      status: 'aktiv', route: hvOk ? 'hv' : 'vorstand', routeDay: g.day, agm: null, cm: null, cmKey: null, fee,
      lockQty: this.lockQty(s), startQty: this.baseQty({ pid: p.id, sym: s.symbol, clan: club ? { id: club.id } : null }), pledges: {}, endDay: null, result: null,
    };
    c.startPct = r2(c.startQty / Math.max(1, s.shares) * 1e4) / 100;
    this.list.push(c);
    this.counts.start++;
    const fitNow = this.fit(c, s);
    const title = `${s.name}: Aktionärskampagne von ${who} (${pc(c.startPct / 100, 2)} der Aktien) verlangt ${DEMANDS[demand].text}`;
    const nid = `pact-${g.day}-${s.symbol}`;
    g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: `Aktionärskampagne: ${DEMANDS[demand].label}`, text: `${who} verlangt ${DEMANDS[demand].text}${reason ? ` („${reason}“)` : ''}. ${c.route === 'hv' ? 'Entscheidung auf der nächsten Hauptversammlung (Gegenantrag).' : `Der Vorstand antwortet in etwa ${Math.round(this.#num('pActBoardDays', 20, 1, 250))} Handelstagen.`}` });
    // erste Antwort des Vorstands: prüft oder weist zurück (nach Passung der Forderung)
    g.firmPress?.release(s, { kind: 'activist', level: 'adhoc', newsId: nid, ceo: pressCeo(s), phase: s.strat.phase, strategy: KINDS[s.strat.kind]?.label,
      facts: fitNow > 0.05
        ? { headline: 'Vorstand prüft die Vorschläge der Aktionäre', summary: `Eine Gruppe von Aktionären um ${who} verlangt ${DEMANDS[demand].text}. Der Vorstand prüft die Vorschläge und wird zeitnah Stellung nehmen.`, partner: who }
        : { headline: 'Vorstand weist Forderungen zurück', summary: `Eine Gruppe von Aktionären um ${who} verlangt ${DEMANDS[demand].text}. Der Vorstand hält an seiner Strategie „${KINDS[s.strat.kind]?.label ?? s.strat.kind}“ fest und weist die Forderungen zurück.`, partner: who } });
    this.#tellHolders(s, c, `${s.symbol}: Aktionärskampagne gestartet`, `${who} verlangt ${DEMANDS[demand].text}. Du kannst dich auf der Aktienseite anschließen (mit deinen Aktien) oder dagegenstellen.`);
    g.notify?.(p.id, { kind: 'corporate', title: `Kampagne gestartet: ${s.name}`, text: `${fee > 0 ? `Kampagnenkosten ${fmt(fee)} € gebucht. ` : ''}Halte mindestens ${c.lockQty.toLocaleString('de-DE')} Aktien${club ? ' (Clan zusammen)' : ''} – fällt der Bestand darunter, endet die Kampagne.`, action: { symbol: s.symbol } });
    const m = (agm?.open ?? []).find((x) => x.symbol === s.symbol);
    if (m && c.route === 'hv') this.onAgmAnnounced(m, s);
    g.metaDirty = true;
    return this.stockView(s.symbol, p.id);
  }

  /** öffentlich anschließen ('pro'), dagegenstellen ('contra') oder Zusage zurückziehen ('none') */
  pledge(p, o = {}) {
    const g = this.g;
    if (!this.on()) throw new Error('Aktionärskampagnen sind derzeit abgeschaltet');
    if (!human(p)) throw new Error('Nur Mitspieler');
    const c = o.id ? this.byId(String(o.id)) : this.active(String(o.symbol ?? '').toUpperCase());
    if (!c || c.status !== 'aktiv') throw new Error('Keine laufende Kampagne');
    const side = String(o.side ?? '');
    if (!['pro', 'contra', 'none'].includes(side)) throw new Error('Bitte anschließen oder dagegenstellen');
    if (this.#members(c).includes(p.id)) throw new Error(c.clan ? 'Dein Bestand zählt schon über den Clan zur Kampagne' : 'Du führst diese Kampagne selbst');
    c.pledges ??= {};
    if (side === 'none') { delete c.pledges[p.id]; g.metaDirty = true; return this.stockView(c.sym, p.id); }
    if (g.sharedIp?.(p.id, c.pid)) throw new Error('Börsenaufsicht: Konten vom selben Anschluss wie der Initiator können sich nicht anschließen oder dagegenstellen');
    const qty = Math.max(0, p.positions?.[c.sym]?.qty ?? 0);
    if (!(qty > 0)) throw new Error(`Zusagen nur mit Aktien von ${c.sym} im Hauptdepot`);
    if (!c.pledges[p.id] && Object.keys(c.pledges).length >= PLEDGES_MAX) throw new Error('Diese Kampagne hat schon sehr viele Zusagen');
    const first = !c.pledges[p.id];
    c.pledges[p.id] = { name: p.name, side, qty, day: g.day };
    if (first && side === 'pro' && !this.g.players.get(c.pid)?.rival) g.notify?.(c.pid, { kind: 'corporate', title: `Unterstützung für deine Kampagne ${c.name}`, text: `${p.name} schließt sich mit ${qty.toLocaleString('de-DE')} Aktien an.`, action: { symbol: c.sym } });
    g.metaDirty = true;
    return this.stockView(c.sym, p.id);
  }

  // ---------------------------------------------------------------- Hauptversammlung
  /** Einladung (agm.announce): Gegenantrag der Kampagne stellen */
  onAgmAnnounced(m, s) {
    const c = this.active(m?.symbol);
    if (!c || c.route !== 'hv' || c.cm || !this.on() || !this.g.agm) return null;
    const d = DEMANDS[c.demand];
    const cm = fileCampaignCounter(this.g.agm, m, { kind: d.hv, target: d.strat, pid: c.pid, name: c.who, campaign: c.id,
      reason: c.reason ?? `Die Aktionäre verlangen ${d.text}` });
    if (!cm) { c.route = 'vorstand'; c.routeDay = this.g.day; this.g.metaDirty = true; return null; }   // Tagesordnung voll o. Ä.: der Vorstand antwortet
    c.agm = m.id; c.cm = cm.id; c.cmKey = cm.key; c.agmDay = this.g.day;
    this.#tellHolders(s ?? this.g.stocks.get(c.sym), c, `${c.sym}: Gegenantrag der Kampagne auf der Hauptversammlung`, `Die Kampagne von ${c.who} steht als eigener Punkt auf der Tagesordnung. Wer sich angeschlossen hat, stimmt zum Stichtag automatisch mit dem Bestand dafür (wer dagegen ist: dagegen) – eine eigene Stimme geht vor.`);
    this.g.metaDirty = true;
    return cm;
  }
  /** Stichtag (agm.#cut): Sperre prüfen, Zusagen als Stimmen eintragen (Bestand zum Stichtag) */
  onAgmCut(m) {
    const g = this.g;
    for (const c of this.list.filter((x) => x.status === 'aktiv' && x.agm === m.id && x.cmKey)) {
      if (this.#lockBroken(c)) continue;
      if (!m.items.some((it) => it.key === c.cmKey)) continue;
      const cast = { yes: 0, no: 0 };
      const vote = (pid, choice) => {
        const p = g.players.get(pid);
        const q = Math.max(0, p?.positions?.[m.symbol]?.qty ?? 0);
        if (!human(p) || q <= 0 || m.votes[pid]?.choices?.[c.cmKey]) return;
        g.agm.castInternal(p, m, { [c.cmKey]: choice });
        cast[choice] += q;
      };
      for (const pid of this.#members(c)) vote(pid, 'yes');
      for (const [pid, x] of Object.entries(c.pledges ?? {})) vote(pid, x.side === 'pro' ? 'yes' : 'no');
      c.cast = cast;
    }
  }

  // ---------------------------------------------------------------- Takt
  /** Vorbörse (aus npcstrat.newDay): Kampagnen fortschreiben, Verkaufsprozesse aufräumen */
  newDay() {
    for (const c of this.list.filter((x) => x.status === 'aktiv')) {
      try { this.#step(c); } catch (e) { console.warn('[kampagne]', e.message); }
    }
    const day = this.g.day;
    const n0 = this.sales.length;
    this.sales = this.sales.filter((x) => day <= x.until && !x.offer);
    if (this.sales.length !== n0) this.g.metaDirty = true;
  }
  /** Ausführung (game.recordFill): Verkauf eines Initiators unter die Schwelle beendet die Kampagne sofort */
  noteFill(f) {
    if (!f || f.side !== 'sell' || !this.list.length) return;
    for (const c of this.list) {
      if (c.status !== 'aktiv' || c.sym !== f.symbol) continue;
      const owner = this.g.battleAccounts?.get?.(f.account)?.owner ?? f.owner;
      if (this.#members(c).includes(owner)) this.#lockBroken(c);
    }
  }
  #lockBroken(c) {
    const have = this.baseQty(c);
    if (have >= c.lockQty) return false;
    this.#end(c, `Bestand ${c.clan ? 'des Clans' : 'des Initiators'} unter die Schwelle gefallen (${have.toLocaleString('de-DE')} von ${c.lockQty.toLocaleString('de-DE')} Aktien)`);
    return true;
  }

  #step(c) {
    const g = this.g, day = g.day, q = this.qDays();
    const s = g.stocks.get(c.sym);
    if (!isNpc(s) || !this.on()) { this.#end(c, isNpc(s) ? 'Kampagnen abgeschaltet' : 'Aktie nicht mehr notiert'); return; }
    if (this.#lockBroken(c)) return;
    const d = DEMANDS[c.demand];
    if (d.strat && s.strat.kind === c.demand) { this.#finish(c, s, true, c.agm ? 'Hauptversammlung folgt dem Gegenantrag' : 'Vorstand lenkt ein'); return; }
    if (c.route === 'hv') {
      if (c.agm) {
        if ((g.agm?.open ?? []).some((m) => m.id === c.agm)) return;   // Abstimmung läuft
        const h = (g.agm?.state?.history ?? []).find((x) => x.id === c.agm);
        const r = h?.results?.find((x) => x.key === c.cmKey);
        if (r) {
          this.counts.hv++;
          const share = String(r.share).replace('.', ',');
          if (r.ok && c.demand === 'vorstand') {
            const ceoNew = (s.strat.ceo?.since ?? -1) >= (c.agmDay ?? c.day) || g.npcStrat.ceoChange(s, `Hauptversammlung verweigert die Entlastung (Kampagne von ${c.who})`, { force: true });
            this.#finish(c, s, !!ceoNew, ceoNew ? `Hauptversammlung verweigert die Entlastung (${share} % Zustimmung) – Vorstandswechsel` : 'Hauptversammlung verweigert die Entlastung, der Aufsichtsrat hält am Vorstand fest');
          } else if (r.ok) this.#finish(c, s, s.strat.kind === c.demand, `Hauptversammlung folgt dem Gegenantrag (${share} % Zustimmung)`);
          else this.#finish(c, s, false, `Hauptversammlung lehnt den Gegenantrag ab (${share} % Zustimmung)`);
          return;
        }
        c.route = 'vorstand'; c.routeDay = day;   // Versammlung abgesagt: der Vorstand antwortet
        return;
      }
      const held = g.agm?.state?.held?.[c.sym] === g.season?.n && !(g.agm?.open ?? []).some((m) => m.symbol === c.sym);
      if ((held && day > c.day) || day - c.day > 2 * q || this.cfg.agmEnabled === false || this.cfg.agmCounter === false) { c.route = 'vorstand'; c.routeDay = day; g.metaDirty = true; }
      return;
    }
    if (day - (c.routeDay ?? c.day) < Math.round(this.#num('pActBoardDays', 20, 1, 250))) return;
    this.counts.vorstand++;
    const p = this.chance(c, s);
    c.chance = p;
    const ok = hashUnit(`${this.salt}|${c.id}|vorstand`) < p && this.#apply(c, s);
    this.#finish(c, s, ok, ok ? (c.demand === 'verkauf' ? 'Vorstand leitet einen Verkaufsprozess ein' : 'Vorstand gibt den Forderungen nach') : 'Vorstand weist die Forderungen zurück');
  }
  /** Forderung umsetzen (Antwort des Vorstands) */
  #apply(c, s) {
    const g = this.g, why = `Forderung der Aktionärskampagne von ${c.who}`;
    if (DEMANDS[c.demand].strat) return g.npcStrat.change(s, c.demand, why, { force: true, by: 'kampagne' });
    if (c.demand === 'vorstand') return g.npcStrat.ceoChange(s, why, { force: true });
    // Verkauf: ein Quartal lang werden gezielt Bieter gesucht (corporate.newDay)
    this.sales = [...this.sales.filter((x) => x.sym !== s.symbol), { sym: s.symbol, from: g.day, until: g.day + this.qDays(), id: c.id }];
    this.counts.verkauf++;
    return true;
  }
  /** Verkaufsprozesse mit offener Suche (corporate.newDay) */
  saleTargets() { return this.sales.filter((x) => !x.offer && this.g.day <= x.until).map((x) => x.sym); }
  onSaleOffer(sym) { for (const x of this.sales) if (x.sym === sym) x.offer = this.g.day; this.g.metaDirty = true; }

  #finish(c, s, ok, why) {
    const g = this.g;
    c.status = ok ? 'erfolg' : 'gescheitert';
    c.endDay = g.day;
    c.result = why;
    c.support = this.support(c, s);
    this.counts[c.status] = (this.counts[c.status] ?? 0) + 1;
    const title = ok ? `${s.name}: Aktionärskampagne von ${c.who} setzt sich durch – ${why}` : `${s.name}: Aktionärskampagne von ${c.who} scheitert – ${why}`;
    const nid = `pact-e-${g.day}-${c.sym}`;
    g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: ok ? `Aktionärskampagne erfolgreich: ${DEMANDS[c.demand].label}` : `Aktionärskampagne gescheitert: ${DEMANDS[c.demand].label}`, text: `${c.who}: ${why}.` });
    g.firmPress?.release(s, { kind: 'activist', level: 'adhoc', newsId: nid, ceo: pressCeo(s), phase: s.strat?.phase,
      facts: ok ? { headline: c.demand === 'verkauf' ? 'Vorstand leitet Verkaufsprozess ein' : 'Vorstand kommt den Aktionären entgegen', summary: `Nach Gesprächen mit der Aktionärsgruppe um ${c.who}: ${why}.`, partner: c.who }
        : { headline: 'Vorstand weist Forderungen zurück', summary: `Die Forderung der Aktionärsgruppe um ${c.who} nach ${DEMANDS[c.demand].text} ist vom Tisch: ${why}.`, partner: c.who } });
    this.#tellHolders(s, c, `${s.symbol}: Kampagne ${ok ? 'erfolgreich' : 'gescheitert'}`, `${title}.`);
    if (ok) for (const pid of [c.pid]) { try { g.achievements?.onEvent?.(pid, 'campaignWin', { symbol: s.symbol, demand: c.demand }); } catch { /* egal */ } }
    this.#archive(c);
  }
  /** abgebrochen (Sperre verletzt, Aktie weg, abgeschaltet): Gegenantrag wenn möglich zurückziehen, Kosten verloren */
  #end(c, why) {
    const g = this.g;
    if (c.agm && c.cm) { const m = (g.agm?.open ?? []).find((x) => x.id === c.agm); if (m) dropCampaignCounter(g.agm, m, c.cm, 'zurückgezogen'); }
    c.status = 'abgebrochen';
    c.endDay = g.day;
    c.result = why;
    this.counts.abgebrochen++;
    const s = g.stocks.get(c.sym);
    const title = `${c.name}: Aktionärskampagne von ${c.who} beendet – ${why}`;
    g.addNews?.({ id: `pact-x-${g.day}-${c.sym}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: s ? [s.sector] : [], symbol: c.sym, affected: [c.sym], ts: Date.now() }, false);
    g.chronicle?.add?.(c.sym, { kind: 'strategy', title: 'Aktionärskampagne abgebrochen', text: `${why}.` });
    if (s) this.#tellHolders(s, c, `${c.sym}: Kampagne abgebrochen`, `${title}.`);
    this.#archive(c);
  }
  #archive(c) {
    const g = this.g;
    this.last[c.pid] = g.day;
    if (c.clan) this.last[`clan:${c.clan.id}`] = g.day;
    this.list = this.list.filter((x) => x !== c);
    this.done = [c, ...this.done].slice(0, DONE_MAX);
    g.metaDirty = true;
  }
  /** Initiatoren, Unterstützer und alle Aktionäre unter den Spielern */
  #tellHolders(s, c, title, text) {
    const g = this.g;
    const to = new Set([...this.#members(c), ...Object.keys(c.pledges ?? {})]);
    for (const p of g.players?.values?.() ?? []) {
      if (!human(p)) continue;
      if (!to.has(p.id) && !((p.positions?.[s.symbol]?.qty ?? 0) > 0)) continue;
      try { g.notify?.(p.id, { kind: 'corporate', title, text, action: { symbol: s.symbol } }); } catch { /* egal */ }
    }
  }

  // ---------------------------------------------------------------- Ansichten
  #row(c, s) {
    const sup = s ? this.support(c, s) : c.support ?? null;
    const statusText = c.status === 'aktiv'
      ? (c.route === 'hv' ? (c.cm ? 'Gegenantrag auf der Hauptversammlung – Unterstützer stimmen zum Stichtag mit' : 'stellt mit der Einladung zur Hauptversammlung einen Gegenantrag') : `der Vorstand antwortet ${c.demand === 'verkauf' ? 'auf die Forderung nach einem Verkauf' : 'direkt'} – in etwa ${Math.max(0, Math.round(this.#num('pActBoardDays', 20, 1, 250)) - (this.g.day - (c.routeDay ?? c.day)))} Handelstagen`)
      : c.status === 'erfolg' ? `erfolgreich: ${c.result}` : c.status === 'gescheitert' ? `gescheitert: ${c.result}` : `abgebrochen: ${c.result}`;
    return {
      id: c.id, by: c.who, clan: c.clan ? `[${c.clan.tag}] ${c.clan.name}` : null, demand: c.demand, demandLabel: DEMANDS[c.demand]?.label ?? c.demand, demandText: DEMANDS[c.demand]?.text ?? '',
      reason: c.reason ?? null, since: c.day, status: c.status, statusText, route: c.route, agmFiled: !!c.cm, endDay: c.endDay ?? null, startPct: c.startPct ?? null,
      support: sup ? { proPct: r2(sup.pro * 1e4) / 100, contraPct: r2(sup.contra * 1e4) / 100, score: sup.score, n: sup.n } : null,
      pledges: Object.values(c.pledges ?? {}).slice(0, 12).map((x) => ({ name: x.name, side: x.side })),
    };
  }
  /** öffentliche Sicht (Porträt, Strategie-Kasten): laufende oder gerade beendete Kampagne */
  view(sym) {
    const c = this.active(sym) ?? this.done.find((x) => x.sym === sym && this.g.day - (x.endDay ?? x.day) <= this.qDays());
    if (!c) return null;
    return this.#row(c, c.status === 'aktiv' ? this.g.stocks.get(sym) : null);
  }
  /** Aktienseite: Kampagne mit eigener Zusage und Startmöglichkeit */
  stockView(sym, pid) {
    const g = this.g, s = g.stocks.get(sym);
    if (!s || s.kind !== 'stock' || s.firm || !s.strat?.kind) return null;
    const p = pid ? g.players.get(pid) : null;
    const cur = this.view(sym);
    const c = this.active(sym);
    const out = { on: this.on(), campaign: cur, sale: this.sales.some((x) => x.sym === sym && !x.offer && g.day <= x.until) };
    if (c && p) {
      out.mine = this.#members(c).includes(p.id);
      out.myPledge = c.pledges?.[p.id]?.side ?? null;
      out.canPledge = !out.mine && (p.positions?.[sym]?.qty ?? 0) > 0;
      out.chance = c.route === 'vorstand' ? this.chance(c, s) : null;
      out.lockQty = out.mine ? c.lockQty : null;
    }
    if (p && !c && this.on()) {
      const why = this.whyNot(p, s), whyClan = g.clubs?.clubOf?.(p.id) ? this.whyNot(p, s, { clan: true }) : 'kein Clan';
      out.launch = {
        ok: !why, why, clanOk: !whyClan, clanWhy: whyClan, fee: this.#num('pActFee', 25_000, 0, 1e9), minPct: this.#num('pActMinPct', 3, 0.1, 50), minValue: this.#num('pActMinValue', 1_000_000, 0, 1e12),
        lockQty: this.lockQty(s), demands: Object.entries(DEMANDS).filter(([k, d]) => !d.strat || s.strat.kind !== k).map(([k, d]) => ({ k, label: d.label, text: d.text })),
      };
    }
    return out;
  }
  /** Kalender: Antwort des Vorstands auf laufende Kampagnen (Weg Vorstand) */
  calendarItems(at) {
    const g = this.g, bd = Math.round(this.#num('pActBoardDays', 20, 1, 250));
    return this.list.filter((c) => c.status === 'aktiv' && c.route === 'vorstand').map((c) => {
      const k = Math.max(0, (c.routeDay ?? c.day) + bd - g.day);
      return { ts: at(k), dayIn: k, kind: 'corporate', symbol: c.sym, title: `Aktionärskampagne ${c.name}: Antwort des Vorstands`, detail: `${c.who} verlangt ${DEMANDS[c.demand]?.text ?? c.demand}` };
    });
  }
  diag() {
    const row = (c) => ({ wert: c.sym, von: c.who, forderung: c.demand, tag: c.day, weg: c.route, gegenantrag: !!c.cm, status: c.status, ende: c.endDay ?? null, ergebnis: c.result ?? null, sperre: c.lockQty, kosten: c.fee, zusagen: Object.keys(c.pledges ?? {}).length, chance: c.chance ?? null });
    return {
      an: this.on(), schwellePct: this.#num('pActMinPct', 3, 0.1, 50), schwelleWert: this.#num('pActMinValue', 1_000_000, 0, 1e12), kosten: this.#num('pActFee', 25_000, 0, 1e9),
      laufend: this.list.map(row), beendet: this.done.slice(0, 12).map(row), zaehler: this.counts, verkauf: this.sales,
    };
  }
}
