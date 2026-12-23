// Spielerfirmen, Schritt B: Vorstand und Aufsicht nach dem Börsengang (Regeln und Zahlen in firmmodel.js, Zustand in firm.js).
//  – Ad-hoc-Meldungen nur aus Bausteinen. Sie verschieben nur den Konsens (wie die Prognose); die nächsten Zahlen zeigen, ob
//    sie gedeckt waren. Nicht gedeckt → Glaubwürdigkeit sinkt, Hinweis der Aufsicht, Bußgeld auf Eigengeschäfte, die von der
//    falschen Meldung profitiert hätten. Insiderinformationen (Großauftrag, Kundenverlust …) kennt nur der Vorstand: bis zur
//    Meldung sind Eigengeschäfte gesperrt; wer ein deutlich schlechteres Quartal kennt und nicht warnt, bekommt einen Hinweis.
//  – Hauptversammlung: Anträge des Vorstands (Sonderdividende, Kapitalerhöhung, Aktiensplit, Vergütung, Entlastung). Die
//    Gründergruppe stimmt mit ihren Anteilen, bei Vergütung und Entlastung nur die Mitgründer (Interessenkonflikt).
//  – Lobbyarbeit: kostet Firmenkasse und Ansehen, steht im Lobbyregister, kann einen Skandal auslösen; die Wirkung kommt nur
//    über die Gesetzeswirkung für die eigene Firma (politics.js → lobbyEffect, addPolicyEffect) und ist gedeckelt.
//  – Übernahme (corporate.js), Fusion (merger.js), Rückzug von der Börse (delist.js), Insolvenz bei Note C (credit.js):
//    Ende immer über Firms.end (→ #close: Auszahlung, Rangliste, Meldung).
//  – Analysten (Börsenzeitung, Rivalen) mit Kursziel; Unternehmer-Rangliste und Ruhmeshalle.
import * as M from './firmmodel.js';
import * as SC from './firmsc.js';   // Lieferkette: Lieferant im Text der Insiderinformation „Lieferproblem“
import { milePoints } from './firmrules.js';
import { SECTORS } from './world.js';
import { RATINGS } from './ratings.js';
import { clamp, fmt, gauss, r2, rnd, uid } from './util.js';
import * as ACC from './firmacc.js';   // Schattenbuchhaltung: Vergütung und Lobby als Aufwand
import { effNd } from './fundamentals.js';   // Nettoschulden mit Überleitung (Hauptbuch, Stufe 2)
import * as FR from './firmrules.js';   // Paket 5: Aufsichtsrat ab Gründung, Geschäftsordnung
import * as C from './firmops.js';
import * as Z from './firmzahl.js';

export const AUTHORITY = 'Börsenaufsicht Wiborien';
const PAPER = 'Börsenzeitung';
const WITHDRAW_PREM = 0.1;       // Aufschlag für den Streubesitz beim Rückzug von der Börse
const WITHDRAW_COST = 0.05;      // Kosten des Verfahrens (wie das Auflösen vor dem Börsengang)
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const pct = (x, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const sizeWord = (size) => (M.ADHOC_SIZE[size]?.label ?? '').split(' (')[0];

// ====================================================================== Ad-hoc-Meldungen
/** Meldungen im laufenden Quartal */
export function adhocCount(pf) { return (pf.adhoc ?? []).filter((a) => a.report === pf.reports).length; }
/** offene Insiderinformation (noch nicht gemeldet) */
export function insidePending(pf) { return (pf.inside ?? []).filter((i) => i.report === pf.reports && !i.published); }

/** Ad-hoc-Meldung veröffentlichen. o: {kind, size} – nur Bausteine aus M.ADHOC und M.ADHOC_SIZE */
export function adhoc(F, p, { kind, size } = {}) {
  const g = F.g;
  const pf = F.founderFirm(p);
  if (pf.status !== 'listed') throw new Error('Ad-hoc-Meldungen gibt es erst nach dem Börsengang');
  const pick = (t, k) => (typeof k === 'string' && Object.hasOwn(t, k) ? t[k] : null);
  const A = pick(M.ADHOC, kind);
  if (!A) throw new Error('Bitte einen Baustein für die Meldung wählen');
  const Z = pick(M.ADHOC_SIZE, size);
  if (!Z) throw new Error('Bitte die Größe der Auswirkung wählen');
  if (adhocCount(pf) >= M.ADHOC_MAX) throw new Error(`Höchstens ${M.ADHOC_MAX} Ad-hoc-Meldungen je Quartal`);
  const s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) throw new Error('Die Aktie wird nicht gehandelt');
  const f = s.fund;
  const claim = A.sign * Z.k;
  // Der Markt glaubt der Meldung so weit, wie er dem Vorstand vertraut
  const eff = r4(claim * clamp(pf.trust ?? 0.8, 0.2, 1));
  const base = f.consensus;
  g.causes?.set(`Ad-hoc-Meldung ${pf.symbol}: ${A.label}`);
  g.econ.revalue(() => F.shiftBias(pf, f, 1 + eff));
  pf.qAdj = r4((pf.qAdj ?? 1) * (1 + eff));
  g.econ.bumpVol(s, 1.5);
  const x = { id: uid(3), day: g.day, report: pf.reports, kind, size, claim, eff, base, status: 'open' };
  pf.adhoc = [x, ...(pf.adhoc ?? [])].slice(0, 16);
  pf.adhocDay = g.day;
  // Insiderinformationen in derselben Richtung gelten damit als veröffentlicht
  for (const i of pf.inside ?? []) if (!i.published && Math.sign(i.x) === A.sign) i.published = g.day;
  const title = `Ad-hoc-Meldung: ${pf.name} ${A.head} – Auswirkung auf das Quartalsergebnis ${sizeWord(size)}`;
  g.addNews({ id: `corp-adhoc-${pf.id}-${x.id}`, title, source: 'Ad-hoc-Meldung', real: false, sentiment: A.sign * (0.2 + Z.k), sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
  g.chronicle?.add?.(pf.symbol, { kind: 'adhoc', title: `Ad-hoc: ${A.label} (${sizeWord(size)})`, text: A.short });
  g.log('corporate', title, { symbol: pf.symbol });
  F.logDecision(pf, { kind: 'adhoc', text: `Ad-hoc-Meldung: ${A.label}, Auswirkung ${sizeWord(size)}` });
  F.touch();
  return F.view(p);
}

/** Abstand des Ergebnisses zur Erwartung ohne Aussagen des Vorstands (Prognose, Ad-hoc) */
export function relToNeutral(pf, surprise) { return (1 + (surprise ?? 0)) * (1 + (pf.guideB ?? 0)) * (pf.qAdj ?? 1) - 1; }

/**
 * Quartalszahlen einer notierten Spielerfirma (vor dem übrigen Quartalsabschluss in firm.js): Ad-hoc-Meldungen prüfen,
 * verspätete Gewinnwarnung erkennen, Quartalszustand zurücksetzen.
 */
export function onReport(F, pf, s, q) {
  const g = F.g;
  const rel = relToNeutral(pf, q.surprise);
  for (const a of (pf.adhoc ?? []).filter((x) => x.status === 'open' && x.report === pf.reports)) {
    const ok = M.adhocCovered(a.claim, 1, 1 + rel);
    a.status = ok ? 'covered' : 'uncovered';
    a.rel = r4(rel);
    if (!ok) uncovered(F, pf, s, a);
  }
  const warned = (pf.adhoc ?? []).some((a) => a.report === pf.reports && a.claim < 0);
  const knewNeg = (pf.inside ?? []).some((i) => i.report === pf.reports && i.x <= -0.06 && !i.published);
  const knewPre = pf.preDay != null && pf.preDay < g.day && (pf.proj ?? 0) <= M.LATE_WARN;
  if (!warned && rel <= M.LATE_WARN && (knewNeg || knewPre)) {
    supervise(F, pf, 'late', `Quartalsergebnis ${pct(rel)} unter der Erwartung, ohne rechtzeitige Gewinnwarnung (Ad-hoc-Pflicht)`, { k: 1 });
  }
  pf.qAdj = 1; pf.inside = []; pf.preDay = null; pf.proj = null;
}

/** Meldung nicht gedeckt: Glaubwürdigkeit, Hinweis der Aufsicht, Bußgeld auf passende Eigengeschäfte */
function uncovered(F, pf, s, a) {
  const g = F.g;
  pf.adhocMisses = (pf.adhocMisses ?? 0) + 1;
  // Eigengeschäfte seit der Meldung, die von ihr profitiert hätten: doppelter Vorteil als Bußgeld
  const fines = {};
  for (const d of pf.dd ?? []) {
    if (!d.pid || d.day < a.day || (a.claim > 0 ? d.side !== 'sell' : d.side !== 'buy')) continue;
    const fine = Math.round((2 * Math.abs(a.eff) * (d.volume ?? d.qty * d.price)) / pf.scale);
    if (fine > 0) fines[d.pid] = (fines[d.pid] ?? 0) + fine;
  }
  const A = M.ADHOC[a.kind];
  supervise(F, pf, 'adhoc', `Ad-hoc-Meldung „${A?.label ?? a.kind}“ vom Handelstag ${a.day} wurde von den Zahlen nicht gedeckt (${pct(a.rel)} statt ${pct(a.claim, 0)})`, { k: Math.abs(a.claim) >= 0.1 ? 1 : 0.5, fines });
}

/**
 * Hinweis der Börsenaufsicht: öffentlich, kostet Glaubwürdigkeit (k = Schwere), optional Bußgelder je Spieler (€).
 */
export function supervise(F, pf, kind, text, { k = 1, fines = {} } = {}) {
  const g = F.g;
  const s = g.stocks.get(pf.symbol);
  const c = M.credPenalty(pf, k);
  const apply = () => { pf.trust = c.trust; pf.credLog = c.credLog; if (s?.fund) s.fund.credLog = c.credLog; };
  if (s && !s.delisted) g.econ.revalue(apply); else apply();
  let total = 0;
  for (const [pid, fine] of Object.entries(fines)) {
    const p = g.players.get(pid);
    if (!p || !(fine > 0)) continue;
    p.cash -= fine; p.realized = (p.realized ?? 0) - fine;
    p.compliance ??= { cases: 0, warnings: 0, fines: 0, finedTotal: 0 };
    p.compliance.cases++; p.compliance.fines++; p.compliance.finedTotal += fine;
    g.recordFill({ ts: g.clock.now(), owner: pid, account: pid, symbol: pf.symbol, side: 'fee', qty: 0, price: 0, fee: fine, realized: -fine, kind: 'fine' });
    g.markDirty(p);
    g.cases?.unshift?.({ id: uid(4), ts: Date.now(), owner: pid, name: p.name, kind: 'firm', text: 'Irreführende Ad-hoc-Meldung mit Eigengeschäft', detail: `${pf.name}: ${text}`, fine });
    if (g.cases?.length > 300) g.cases.pop();
    g.notify(pid, { kind: 'regulator', title: `Bußgeld ${fmt(fine)} €`, text: `${AUTHORITY}: ${text}. Dein Eigengeschäft hätte von der Meldung profitiert – das Bußgeld beträgt den doppelten Vorteil.` });
    total += fine;
  }
  pf.notices = [{ day: g.day, kind, text, fine: total }, ...(pf.notices ?? [])].slice(0, 12);
  const title = `${AUTHORITY}: Hinweis an ${pf.name} – ${text}${total ? ` (Bußgeld ${fmt(total)} €)` : ''}`;
  g.addNews({ id: `corp-auf-${pf.id}-${g.day}-${uid(2)}`, title, source: AUTHORITY, real: false, sentiment: -0.3, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
  g.chronicle?.add?.(pf.symbol, { kind: 'notice', title: 'Hinweis der Börsenaufsicht', text });
  g.log('regulator', title, { symbol: pf.symbol });
  F.tell(pf, `Hinweis der Börsenaufsicht: ${pf.name}`, `${text}. Die Glaubwürdigkeit des Vorstands sinkt – Analysten rechnen einen Abschlag ein.`);
  F.adminNote(`Aufsicht: ${pf.name} – ${text}`, pf.id);
  F.touch();
}

/**
 * Täglich für notierte Spielerfirmen (firm.js #listedDay): Hochrechnung des Quartals (der Vorstand kennt das Ergebnis vor
 * dem Markt) und Insiderinformationen.
 */
export function insiderDay(F, pf, s) {
  const g = F.g, f = s.fund, cfg = F.cfg;
  if (!f) return;
  // Hochrechnung: das Quartal steht im Unternehmen fest (fundamentals.js f.pre, drei Tage vor den Zahlen)
  if (f.pre && pf.preDay == null) {
    pf.preDay = g.day;
    const k = (1 + f.pre.surprise) / (1 + (f.gbias ?? 0)) / (f.pre.cutF ?? 1);
    pf.proj = r4(k * (1 + (pf.guideB ?? 0)) * (pf.qAdj ?? 1) - 1);
    const duty = pf.proj <= M.LATE_WARN;
    F.tell(pf, `Vertraulich: Hochrechnung ${pf.name}`, `Das Quartal steht fest: Ergebnis etwa ${pct(pf.proj)} gegenüber der Erwartung ohne eure Prognose und Meldungen.${duty ? ' Das ist deutlich darunter – Pflicht zur Gewinnwarnung (Ad-hoc) vor den Zahlen, sonst meldet sich die Börsenaufsicht.' : ''}`);
    F.touch();
  }
  // Insiderinformation (im Mittel ohne Wirkung auf das Ergebnis: gute und schlechte Nachrichten heben sich auf)
  const qd = Math.max(1, cfg.quarterDays ?? 21);
  if (cfg.firmInsideEvents !== false && f.nextEarningsDay - g.day > 3 && Math.random() < M.INSIDE_P_DAY * (21 / qd)) {
    const e = M.drawInside();
    // nur Ereignisse, die zur Firma passen: „Produkt früher marktreif“ braucht ein laufendes Projekt (sonst ein
    // Großauftrag – gleiches Vorzeichen, gleiche Größe, das Mittel bleibt null)
    if (e.kind === 'produkt' && !(pf.projects ?? []).some((x) => !x.jv || x.jv.lead)) e.kind = 'grossauftrag';
    f.gbias = (1 + (f.gbias ?? 0)) / (1 + e.x) - 1;      // nur die Wahrheit ändert sich, der Konsens nicht
    // Lieferkette Stufe 1: „Lieferproblem“ nennt einen echten Lieferanten der Firma (gleicher Betrag, kein Zusatzereignis)
    const txt = e.kind === 'lieferproblem' ? SC.insideText(F, pf) : null;
    pf.inside = [...(pf.inside ?? []), { id: uid(3), day: g.day, report: pf.reports, kind: e.kind, x: e.x, published: false, ...(txt ? { text: txt } : {}) }].slice(-6);
    const I = M.INSIDE[e.kind];
    F.tell(pf, `Vertraulich: Insiderinformation ${pf.name}`, `${txt ?? I.text} – Auswirkung etwa ${pct(e.x, 0)} auf das Quartalsergebnis. Eigengeschäfte sind gesperrt, bis ihr das per Ad-hoc-Meldung veröffentlicht (Vorschlag: „${M.ADHOC[I.adhoc].label}“, ${sizeWord(M.sizeFor(e.x))}).`);
    F.touch();
  }
}

// ====================================================================== Hauptversammlung
/** Höchstvergütung je Hauptversammlung (€ Spielerkonto): Einstellung, höchstens 1 % des Eigenkapitals im Maßstab */
export function payCap(F, pf, s) {
  const eq = Math.max(0, s?.fund?.bs?.eq ?? 0) / pf.scale;
  return Math.max(0, Math.floor(Math.min(F.cfg.firmPayMax ?? 1000, 0.01 * eq)));
}

/** Anträge für die nächste Hauptversammlung festlegen (optional sofort einberufen) */
export function agmPlan(F, p, o = {}) {
  const g = F.g;
  const pf = F.founderFirm(p);
  if (pf.status !== 'listed') throw new Error('Eine Hauptversammlung gibt es erst nach dem Börsengang');
  const s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) throw new Error('Die Aktie wird nicht gehandelt');
  const pick = (v, list, what) => { const x = Number(v ?? 0); if (!x) return 0; if (!list.includes(x)) throw new Error(`Ungültige Auswahl: ${what}`); return x; };
  const plan = { dividend: pick(o.dividend, M.AGM_DIV, 'Sonderdividende'), capital: pick(o.capital, M.AGM_CAP, 'Kapitalerhöhung'), split: pick(o.split, M.AGM_SPLITS, 'Aktiensplit'), pay: Math.floor(Number(o.pay ?? 0)) };
  const cap = payCap(F, pf, s);
  if (!(plan.pay >= 0)) throw new Error('Ungültige Vergütung');
  if (plan.pay > cap) throw new Error(`Vergütung höchstens ${fmt(cap)} Depot-€ je Hauptversammlung – das sind ${((cap * pf.scale) / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. € aus der Firmenkasse (1 % des Eigenkapitals, Obergrenze ${fmt(F.cfg.firmPayMax ?? 1000)} Depot-€)`);
  const open = g.agm.open.find((m) => m.symbol === pf.symbol);
  if (open) throw new Error('Die Hauptversammlung läuft bereits – die Tagesordnung steht fest');
  pf.agmPlan = plan;
  F.logDecision(pf, { kind: 'agm', text: `Tagesordnung der Hauptversammlung: ${agendaText(plan)}` });
  if (o.convene) {
    if (!g.cfg.agmEnabled) throw new Error('Hauptversammlungen sind derzeit abgeschaltet');
    if (g.agm.state.held[pf.symbol] === g.season.n) throw new Error('In dieser Saison hat die Hauptversammlung schon getagt – die Anträge gelten für die nächste');
    if (F.cfg.firmAgmYearly !== false && pf.agmFy === Math.floor((pf.reports ?? 0) / 4)) throw new Error('In diesem Geschäftsjahr hat die Hauptversammlung schon getagt – die Anträge gelten für die nächste (einmal je Geschäftsjahr, also alle vier Quartalsberichte)');
    g.agm.announce(s);
  }
  F.touch();
  return F.view(p);
}
function agendaText(plan) {
  const parts = [];
  if (plan.dividend) parts.push(`Sonderdividende ${Math.round(plan.dividend * 100)} % des Kurses`);
  if (plan.capital) parts.push(`Kapitalerhöhung ${Math.round(plan.capital * 100)} %`);
  if (plan.split) parts.push(`Aktiensplit ${plan.split}:1`);
  if (plan.pay) parts.push(`Vergütung ${fmt(plan.pay)} €`);
  parts.push('Entlastung des Vorstands');
  return parts.join(', ');
}

/**
 * Kurs für Wertungen: ohne Prognose-Aufschlag und ohne Ad-hoc-Meldungen des laufenden Quartals (erst die Zahlen zählen).
 * Depotwert (firm.js stakeValue) und Unternehmer-Rangliste (tsrOf) rechnen gleich – sonst ließe sich die Rangliste mit
 * einer optimistischen Prognose oder einer Ad-hoc-Meldung kurz vor dem Saisonende aufpumpen.
 */
export function cleanPrice(pf, s, px = s?.last) {
  if (!s) return 0;
  if (s.delisted) return s.delisted.price ?? 0;
  return px / ((1 + (pf.guideB ?? s.fund?.gbias ?? 0)) * (pf.qAdj ?? 1));
}
/** bereinigter Kurs mit Splits auf Ausgabeaktien umgerechnet, dazu die Dividenden je Ausgabeaktie seit dem Börsengang */
function tsrPoint(pf, s) {
  const k = (s.splitF ?? 1) / (pf.splitF0 ?? 1);
  return { px: cleanPrice(pf, s) * k, dps: pf.dpsCum ?? 0 };
}
/** Saisonstand der Wertung merken (firm.rebase): bereinigter Kurs und Dividenden bis hierher */
export function tsrMark(pf, s, season) {
  if (pf.status !== 'listed' || !s || s.delisted || !(pf.ipoPrice > 0)) { delete pf.tsrBase; return; }
  const t = tsrPoint(pf, s);
  pf.tsrBase = t.px > 0 ? { season, px: r4(t.px), dps: r4(t.dps) } : undefined;
  if (!pf.tsrBase) delete pf.tsrBase;
}
/**
 * Gesamtrendite je Aktie in der laufenden Saison (bereinigter Kurs mit Splits, dazu Dividenden) – seit dem Saisonstand
 * (rebase) bzw. seit dem Börsengang, wenn die Firma erst in dieser Saison an die Börse ging. Wie die Depots zählt die
 * Rangliste damit nur die Veränderung in der Saison (BALANCING.md).
 */
export function tsrOf(pf, s) {
  if (!s || !(pf.ipoPrice > 0)) return 0;
  const t = tsrPoint(pf, s);
  const b = pf.tsrBase;
  if (b && b.px > 0) return (t.px + t.dps - (b.dps ?? 0)) / b.px - 1;
  return (t.px + t.dps) / pf.ipoPrice - 1;
}

/** Tagesordnung einer Spielerfirma (agm.js #agenda): Anträge des Vorstands, Empfehlung des Stimmrechtsberaters */
export function agmItems(F, s) {
  const g = F.g;
  const pf = F.bySymbol(s.symbol);
  if (!pf) return null;
  const plan = pf.agmPlan ?? {};
  const f = s.fund;
  const growth = f?.g ?? 0.05;
  const items = [];
  const add = (key, extra, good) => {
    const it = { key, ...M.AGM_ITEMS[key], ...extra, impact: 0, firm: true };
    it.advice = good ? 'yes' : 'no';
    it.inst = clamp((good ? 0.66 : 0.36) + rnd(-0.12, 0.12), 0.1, 0.9);
    it.p = r2(clamp(0.5 + (it.inst - 0.5) * 2.2, 0.08, 0.92));
    items.push(it);
  };
  const capPay = g.credit?.payoutCapacity(s) ?? 0;
  if (plan.dividend > 0) {
    const k = Math.min(plan.dividend, Math.max(0.005, capPay));
    const amount = r2(Math.max(0.01, s.last * k));
    add('dividend', { amount, desc: `Einmalige Ausschüttung von ${fmt(amount)} € je Aktie aus den Rücklagen (Antrag des Vorstands).` }, capPay >= plan.dividend * 0.8 && growth < 0.15);
  }
  if (plan.capital > 0) {
    const lev = f?.bs && !f.bs.bank ? effNd(f.bs) / Math.max(1, (f.bs.ebitdaQ ?? []).reduce((a, x) => a + x, 0)) : 0;
    add('capital', { k: plan.capital, desc: `Ausgabe von ${Math.round(plan.capital * 100)} % neuen Aktien mit ${Math.round(M.CI_DISC * 100)} % Abschlag – stärkt die Bilanz, verwässert die Anteile.` }, growth > 0.15 || lev > 3);
  }
  if (plan.split > 0) {
    add('split', { ratio: plan.split, desc: `Aktiensplit ${plan.split}:1 – aus jeder Aktie werden ${plan.split}. Der Wert ändert sich nicht.` }, s.last >= 40 && s.last / plan.split >= 5);
  }
  if (plan.pay > 0) {
    const cap = payCap(F, pf, s);
    const profit = (f?.quarters?.at(-1)?.eps ?? 0) > 0;
    add('pay', { pay: plan.pay, desc: `Vergütung von ${fmt(plan.pay)} € aus der Firmenkasse an den Vorstand ${pf.ownerName} (Obergrenze ${fmt(cap)} €). Der Vorstand stimmt nicht mit.` }, profit && plan.pay <= cap * 0.5);
  }
  const score = M.dischargeScore({ credLog: pf.credLog ?? 0, misses: (pf.misses ?? 0) + (pf.adhocMisses ?? 0), notices: (pf.notices ?? []).filter((n) => g.day - n.day <= 4 * (F.cfg.quarterDays ?? 21)).length, scandals: pf.scandals ?? 0, tsr: tsrOf(pf, s) });
  add('discharge', { score: r2(score), desc: `Billigung der Arbeit des Vorstands (${pf.ownerName}) seit der letzten Hauptversammlung. Der Vorstand stimmt nicht mit. Wird die Entlastung verweigert, sinkt die Glaubwürdigkeit.` }, score >= 0);
  F.tell(pf, `Hauptversammlung ${pf.name} einberufen`, `Tagesordnung: ${items.map((i) => i.title).join(', ')}. Die Gründergruppe stimmt mit ihren Anteilen (bei Vergütung und Entlastung nur die Mitgründer); Mitspieler mit Aktien im Depot stimmen mit.`);
  return items;
}

/** Stimmgewichte (Anteile am Grundkapital) für agm.js: Gründergruppe, davon Mitgründer */
export function agmWeights(F, s) {
  const pf = F.bySymbol(s.symbol);
  if (!pf || !(s.shares > 0)) return null;
  let group = 0, cof = 0;
  for (const h of Object.values(pf.holders)) { group += h.shares; if (h.role !== 'founder') cof += h.shares; }
  return { group: clamp(group / s.shares, 0, 1), cof: clamp(cof / s.shares, 0, 1) };
}

/** Beschlüsse umsetzen (agm.js #close, statt der allgemeinen Wirkungen) */
export function agmApply(F, m, s, results) {
  const g = F.g;
  const pf = F.bySymbol(s.symbol);
  if (!pf) return;
  const ok = (k) => results.find((r) => r.key === k)?.ok;
  const it = (k) => m.items.find((x) => x.key === k);
  if (ok('dividend')) {
    const a = it('dividend').amount;
    g.ex.exDividend(s, a, 'Sonderdividende');
    g.econ.revalue(() => g.credit?.onPayout(s, a * s.shares));
    F.cashNote?.(pf, 'ausschuettung', -a * s.shares);
    F.onDividend(s, a, { special: true });
  }
  if (ok('capital')) {
    g.econ.revalue(() => F.capIncrease(pf, s, it('capital').k));
    g.credit?.review(s, 'Kapitalerhöhung');
  }
  if (ok('split')) {
    try { g.splits.announce(s, { num: it('split').ratio, den: 1, by: 'Hauptversammlung', quiet: true }); } catch (e) { F.adminNote(`Split ${pf.name} nicht möglich: ${e.message}`, pf.id); }
  }
  if (ok('pay')) {
    const pay = it('pay').pay;
    const founder = g.players.get(pf.owner);
    if (founder && pay > 0) {
      g.econ.revalue(() => ACC.asBook(() => g.credit?.onPayout(s, pay * pf.scale), { why: 'verguetung', konto: 'PERS' }));   // Schattenbuchhaltung: Personalaufwand
      F.cashNote?.(pf, 'verguetung', -pay * pf.scale);
      founder.cash += pay;
      g.recordFill({ ts: g.clock.now(), owner: founder.id, account: founder.id, symbol: pf.symbol, side: 'pay', qty: 0, price: 0, fee: 0, realized: pay, kind: 'firm', cash: pay });
      g.markDirty(founder);
      pf.payTotal = r2((pf.payTotal ?? 0) + pay);
      const title = `Vorstandsvergütung ${pf.name}: ${pf.ownerName} erhält ${fmt(pay)} € aus der Firmenkasse (Beschluss der Hauptversammlung)`;
      g.addNews({ id: `corp-pay-${pf.id}-${m.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: -0.05, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
    }
  }
  const dis = results.find((r) => r.key === 'discharge');
  if (dis && !dis.ok) {
    const c = M.credPenalty(pf, 0.5);
    g.econ.revalue(() => { pf.trust = c.trust; pf.credLog = c.credLog; s.fund.credLog = c.credLog; });
    pf.refused = (pf.refused ?? 0) + 1;
    const title = `${pf.name}: Hauptversammlung verweigert dem Vorstand ${pf.ownerName} die Entlastung – die Glaubwürdigkeit sinkt`;
    g.addNews({ id: `corp-ent-${pf.id}-${m.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: -0.4, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'agm', title: 'Entlastung des Vorstands verweigert', text: 'Die Aktionäre haben die Arbeit des Vorstands nicht gebilligt.' });
  }
  pf.agmPlan = null;
  pf.agmFy = Math.floor((pf.reports ?? 0) / 4);   // Paket 5: Hauptversammlung dieses Geschäftsjahres gehalten
  pf.lastAgm = { day: g.day, results: results.map((r) => ({ key: r.key, title: r.title, ok: r.ok, share: r.share })) };
  F.logDecision(pf, { kind: 'agm', text: `Hauptversammlung: ${results.map((r) => `${r.title} ${r.ok ? 'angenommen' : 'abgelehnt'} (${String(r.share).replace('.', ',')} %)`).join(' · ')}` });
  F.tell(pf, `Ergebnis der Hauptversammlung ${pf.name}`, results.map((r) => `${r.title}: ${r.ok ? 'angenommen' : 'abgelehnt'}`).join(' · '));
  F.touch();
}

// ====================================================================== Paket 5: Aufsichtsrat ab der Gründung
/**
 * Jede Spielerfirma hat ab der Gründung einen Aufsichtsrat aus drei erfundenen Mitgliedern (Vertreter der Anteilseigner,
 * eines im Vorsitz). Nach dem Börsengang übernehmen die größten menschlichen Aktionäre (firmmarket.boardMembers) deren
 * Sitze und stimmen über Großprojekte, Anleihen, Joint Ventures und Standorte ab; ohne sie genehmigen die Mitglieder der
 * Firma wie bisher sofort. Ab 500 Beschäftigten wählt die Belegschaft ein Drittel, ab 2.000 die Hälfte der Sitze.
 * Vergütung je Jahr nach Umsatzklasse (firmrules.AR_PAY); menschliche Aktionäre im Aufsichtsrat bekommen nichts. Die
 * Vergütung ist ein laufender Abschlag aufs Gewinnniveau (Personal, wie die Gehälter): bei neuen Firmen ab der Gründung,
 * bei älteren Spielständen gilt der heutige Betrag als schon enthalten (kein Sprung), Änderungen wirken ab dann.
 */
export const arOn = (F) => C.on(F) && F.cfg.firmBoardNpc !== false;
export const goOn = (F) => C.on(F) && F.cfg.firmGo !== false;
function hashRnd(key) {
  let h = 2166136261;
  for (const ch of String(key)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
}
const AR_PAST = ['früher Finanzvorstand eines Versorgers', 'Professorin für Unternehmensführung', 'Wirtschaftsprüfer im Ruhestand', 'Gründer einer Maschinenbaufirma', 'ehemalige Bankvorständin', 'Anwalt für Gesellschaftsrecht'];
const AR_EMP = ['Betriebsratsvorsitz', 'Gewerkschaftssekretärin', 'Meister in der Fertigung', 'Ingenieurin, Vertrauensfrau'];
/** feste Mitglieder je Firma (gleiche Namen bei jedem Aufruf): drei für die Anteilseigner, drei für die Belegschaft */
function arPeople(pf) {
  const rnd = hashRnd(`${pf.id}:aufsichtsrat`);
  const names = new Set();
  const used = new Set();
  const one = (side, i) => {
    let nm = FR.keyName(rnd);
    for (let t = 0; t < 12 && names.has(nm.name); t++) nm = FR.keyName(rnd);
    names.add(nm.name);
    // Werdegang: je Mitglied ein anderer (fester Zufall)
    const list = side === 'anteil' ? AR_PAST : AR_EMP;
    let j = Math.floor(rnd() * list.length) % list.length;
    for (let t = 0; t < list.length && used.has(list[j]); t++) j = (j + 1) % list.length;
    used.add(list[j]);
    return { id: `${side}${i}`, name: nm.name, past: list[j], side };
  };
  return [0, 1, 2].map((i) => one('anteil', i)).concat([0, 1, 2].map((i) => one('arbeit', i)));
}
/** Jahresumsatz für die Vergütungsklasse */
const revOf = (s) => { try { return s?.fund ? C.revenueOf(s).year : 0; } catch { return 0; } };
/** Beschäftigte (Hauptbuch, sonst Schätzung) für die Mitbestimmung */
function staffN(F, pf, s) { try { return Math.max(0, Math.round(Z.staffOf(F, pf, s) ?? s?.employees ?? 0)); } catch { return 0; } }
/** Besetzung heute: Sitze der Anteilseigner (menschliche Aktionäre zuerst, sonst Mitglieder der Firma), Sitze der Belegschaft */
export function arSeats(F, pf, s = F.stockOf(pf)) {
  const people = arPeople(pf);
  const mb = FR.mbOf(staffN(F, pf, s));
  const own = mb.seats - mb.emp;
  let humans = [];
  try { humans = F.boardMembers?.(pf) ?? []; } catch { humans = []; }
  humans = humans.slice(0, own);
  const npc = people.filter((x) => x.side === 'anteil').slice(0, Math.max(0, own - humans.length));
  const emp = people.filter((x) => x.side === 'arbeit').slice(0, mb.emp);
  const rev = revOf(s);
  // Vorsitz: das erste Mitglied der Firma auf Anteilseignerseite, sonst der größte Aktionär
  const rows = [
    ...humans.map((h, i) => ({ name: h.name, side: 'anteil', human: true, pct: h.pct, elected: !!h.elected, chair: !npc.length && i === 0, pay: 0 })),
    ...npc.map((x, i) => ({ name: x.name, past: x.past, side: 'anteil', human: false, chair: i === 0 })),
    ...emp.map((x) => ({ name: x.name, past: x.past, side: 'arbeit', human: false, chair: false })),
  ];
  for (const r of rows) if (!r.human) r.pay = FR.arPay(rev, r.chair);
  return { rows, mb, eur: rows.reduce((a, r) => a + (r.pay ?? 0), 0), rev, band: FR.keyBand(rev).label };
}
export function arEnsure(F, pf) {
  if (!arOn(F) || pf.status === 'ipo' || pf.status === 'closed') return pf.ar ?? null;
  const s = F.stockOf(pf);
  if (!s?.fund) return pf.ar ?? null;
  if (!pf.ar) {
    const cur = arSeats(F, pf, s);
    const fresh = (pf.reports ?? 0) === 0;
    // neue Firma: Vergütung ab der Gründung als Abschlag; ältere Spielstände: schon enthalten (kein Sprung)
    if (fresh && cur.eur > 0) C.mut(F, pf, s, () => C.level(s, -FR.eurToLevel(cur.eur, C.qE(s))), 'fuehrung');
    pf.ar = { eur: cur.eur, paid: 0, since: F.g.day, migr: !fresh, mb: cur.mb.kind };
  }
  return pf.ar;
}
/** Quartal: Vergütung mitschreiben, Änderungen (Umsatzklasse, Mitbestimmung, Aktionäre statt Mitglieder) nachführen */
export function arQuarter(F, pf, s) {
  const ar = arEnsure(F, pf);
  if (!ar || !s?.fund) return;
  ar.paid = Math.round((ar.paid ?? 0) + ar.eur / 4);
  const cur = arSeats(F, pf, s);
  const d = cur.eur - ar.eur;
  if (Math.abs(d) >= 1000) {
    const k = FR.eurToLevel(Math.abs(d), C.qE(s));
    C.mut(F, pf, s, () => C.level(s, d > 0 ? -k : k / Math.max(0.5, 1 - k)), 'fuehrung');
    ar.eur = cur.eur;
  }
  ar.mb = cur.mb.kind;
}
/** Ansicht (Reiter „Aufsicht & Kapitalmarkt“): Mitglieder, Vergütung, Mitbestimmung */
export function arView(F, pf) {
  if (!arOn(F)) return null;
  const ar = arEnsure(F, pf);
  const s = F.stockOf(pf);
  if (!ar || !s?.fund) return null;
  const cur = arSeats(F, pf, s);
  return { rows: cur.rows, mb: cur.mb, eurYear: cur.eur, booked: ar.eur, paid: ar.paid ?? 0, band: cur.band, migr: !!ar.migr, since: ar.since, listed: pf.status === 'listed', npcLog: (pf.boardLog ?? []).filter((x) => x.npc).slice(0, 4) };
}

// ====================================================================== Paket 5: Geschäftsordnung
/** Geschäftsordnung setzen (Aktion firmGo): je Art von Anlass eine Vorgabe oder keine */
export function goSet(F, p, o = {}) {
  const pf = F.founderFirm(p);
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error('Gerade nicht möglich');
  if (!goOn(F)) throw new Error('Die Geschäftsordnung ist derzeit abgeschaltet');
  const cat = String(o.cat ?? '');
  if (!FR.GO_CATS[cat]) throw new Error('Unbekannte Art von Anlass');
  const style = o.style == null || o.style === '' ? null : String(o.style);
  if (style && !FR.GO_STYLES[style]) throw new Error('Unbekannte Vorgabe');
  pf.go ??= {};
  if ((pf.go[cat] ?? null) === style) return F.view(p);
  pf.go[cat] = style;
  pf.go.since ??= F.g.day;
  F.logDecision(pf, { kind: 'go', text: `Geschäftsordnung, ${FR.GO_CATS[cat].label}: ${style ? `Vorgabe „${FR.GO_STYLES[style].label}“` : 'keine Vorgabe (Frist verpasst zählt wieder)'}` });
  F.touch();
  return F.view(p);
}
export function goView(F, pf) {
  if (!goOn(F)) return null;
  const keyFor = (cat) => {
    const kinds = Object.entries(FR.GO_ROLE).filter(([k]) => (cat === 'krise' ? FR.CRISES[k] && k !== 'tarif' : cat === 'anlass' ? FR.GO_ANLASS[k] : k === cat)).map(([, r]) => r);
    const roles = [...new Set(kinds)];
    return roles.map((r) => ({ role: r, title: FR.KEY_ROLES[r]?.title ?? r, name: FR.keyOf(pf, r)?.name ?? null }));
  };
  const chair = (pf.keys ?? []).find((k) => k.chair);
  return {
    cats: Object.entries(FR.GO_CATS).map(([id, x]) => ({ id, label: x.label, short: x.short, style: FR.goStyle(pf.go, id), reps: keyFor(id) })),
    styles: Object.entries(FR.GO_STYLES).map(([id, x]) => ({ id, label: x.label, short: x.short })),
    chair: chair ? chair.name : null, repK: FR.GO_REP_K, log: (pf.goLog ?? []).slice(0, 6),
  };
}

// ====================================================================== Lobby
/**
 * Lobbyarbeit bezahlen (aus politics.js lobby): Firmenkasse, Ansehen, Eintrag, ggf. Skandal. Liefert den Registereintrag.
 */
export function lobbyPay(F, pf, { title, dir, sector }) {
  const g = F.g;
  const s = F.stockOf(pf);
  if (!s?.fund?.bs) throw new Error('Firma nicht gefunden');
  const cost = Math.max(0, M.lobbyCostOf(s.fund.bs));
  const pay = () => { ACC.asBook(() => g.credit?.onPayout(s, cost), { why: 'lobby', konto: 'SBA' }); F.cashNote?.(pf, 'lobby', -cost); };
  if (pf.status === 'listed') g.econ.revalue(pay); else pay();
  pf.rep = clamp((pf.rep ?? 60) - 5, 0, 100);
  const entry = { day: g.day, ts: Date.now(), firm: pf.id, name: pf.name, symbol: pf.symbol, founder: pf.ownerName, title, dir, sector, cost: Math.round(cost), costPlayer: r2(cost / pf.scale) };
  pf.lobby = [entry, ...(pf.lobby ?? [])].slice(0, 12);
  F.logDecision(pf, { kind: 'lobby', text: `Lobbyarbeit ${dir > 0 ? 'für' : 'gegen'} „${title}“ (${(cost / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. € aus der Firmenkasse)` });
  if (pf.status === 'listed') g.chronicle?.add?.(pf.symbol, { kind: 'lobby', title: `Lobbyarbeit ${dir > 0 ? 'für' : 'gegen'} „${title}“`, text: 'Eintrag im Lobbyregister des Parlaments' });
  if (Math.random() < M.LOBBY_SCANDAL_P * (F.cfg.firmLobbyScandal ?? 1)) scandal(F, pf, title);
  F.touch();
  return entry;
}

function scandal(F, pf, title) {
  const g = F.g;
  const s = F.stockOf(pf);
  pf.scandals = (pf.scandals ?? 0) + 1;
  pf.rep = clamp((pf.rep ?? 60) - 15, 0, 100);
  const hit = () => { pf.credLog = Math.min(0.15, (pf.credLog ?? 0) + M.LOBBY_SCANDAL_HIT); if (s?.fund) s.fund.credLog = pf.credLog; };
  if (pf.status === 'listed' && s && !s.delisted) { g.causes?.set(`Lobby-Skandal ${pf.symbol}`); g.econ.revalue(hit); } else hit();
  const head = `Lobby-Skandal: ${pf.name} soll Abgeordnete zu „${title}“ massiv bedrängt haben – Empörung in der Bevölkerung`;
  g.addNews({ id: `corp-lob-${pf.id}-${g.day}-${uid(2)}`, title: head, source: 'Wiborien Aktuell', real: false, sentiment: -0.5, sectors: [pf.sector], ...(pf.status === 'listed' ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now() }, false);
  try { g.pop?.scandal?.({ title: head, groups: { arbeit: -0.04, jung: -0.05, rente: -0.02 }, sector: pf.sector }); } catch (e) { console.warn('[firma/skandal]', e.message); }
  try { g.pol?.ai?.scandalStory?.({ firm: pf.name, founder: pf.ownerName, sector: pf.sector, bill: title, symbol: pf.status === 'listed' ? pf.symbol : null }); } catch (e) { console.warn('[firma/skandal]', e.message); }   // Enthüllung der Börsenzeitung (polai.js), nur Text
  if (pf.status === 'listed') g.chronicle?.add?.(pf.symbol, { kind: 'notice', title: 'Lobby-Skandal', text: head });
  F.tell(pf, `Skandal um ${pf.name}`, `${head}. Ansehen und Glaubwürdigkeit leiden – die Analysten rechnen einen Abschlag ein.`);
  F.adminNote(head, pf.id);
}

// ====================================================================== Übernahme, Fusion, Rückzug
/** laufendes Übernahmeangebot (corporate.js) bzw. Fusion (merger.js), in der die Firma Ziel ist */
export function dealFor(F, pf) {
  const g = F.g;
  const o = g.corp?.offers?.find((x) => x.target === pf.symbol && !x.mandatory && !x.partial) ?? null;
  const d = g.merger?.deals?.find((x) => x.target === pf.symbol) ?? null;
  return { o, d };
}

/** Erfolgswahrscheinlichkeit eines Übernahmeangebots für eine Spielerfirma (Annahme ≥ 50 % × Behörde) */
export function offerP(F, pf, o) {
  const g = F.g;
  const s = g.stocks.get(o.target);
  if (!s || !(s.shares > 0)) return 0;
  const grp = F.groupShares(pf) / s.shares;
  const tendered = Object.entries(pf.holders).reduce((a, [pid, h]) => a + (pf.offerTender?.[pid] ? h.shares : 0), 0) / s.shares;
  const rec = pf.offerRec?.id === o.id ? pf.offerRec.rec : null;
  const accept = clamp((o.accept ?? 0.8) + (rec === 'annehmen' ? 0.08 : rec === 'ablehnen' ? -0.25 : 0), 0, 0.99);
  const stake = tendered + (1 - grp) * accept;
  const auth = o.sameSector ? 0.75 : 0.95;
  return { p: r2(stake >= 0.5 ? auth : 0), stake: r4(stake), auth, accept };
}

/** neues Angebot für eine Spielerfirma: Gründer informieren, Wahrscheinlichkeit nach Gründergruppe */
export function onOffer(F, o) {
  const pf = F.bySymbol(o.target);
  if (!pf) return;
  o.firm = pf.id;
  pf.offerRec = null; pf.offerTender = {};
  o.p = offerP(F, pf, o).p;
  F.tell(pf, `Übernahmeangebot für ${pf.name}`, `${o.bidderName ?? F.g.stocks.get(o.bidder)?.name ?? o.bidder} bietet ${fmt(o.price)} € je Aktie. Der Vorstand gibt eine Empfehlung ab; jeder Inhaber entscheidet, ob er seine Anteile andient. Ohne Andienung der Gründergruppe kommt das Angebot nur zustande, wenn ihr weniger als die Hälfte haltet.`);
  F.touch();
}

/** Empfehlung des Vorstands bzw. Andienung der eigenen Anteile. o: {rec: 'annehmen'|'ablehnen', tender: true|false} */
export function respond(F, p, o = {}) {
  const g = F.g;
  const pf = F.firmOf(p.id);
  if (!pf || pf.status !== 'listed') throw new Error('Du hast keine notierte Firma');
  const { o: off, d } = dealFor(F, pf);
  if (!off && !d) throw new Error('Für deine Firma läuft kein Übernahmeangebot und keine Fusion');
  const id = off?.id ?? d.id;
  const texts = [];
  if (o.rec !== undefined && o.rec !== null && o.rec !== '') {
    if (pf.owner !== p.id) throw new Error('Die Empfehlung gibt der Vorstand (Gründer) ab');
    if (!['annehmen', 'ablehnen'].includes(o.rec)) throw new Error('Empfehlung: annehmen oder ablehnen');
    if (pf.offerRec?.id === id) throw new Error('Der Vorstand hat seine Empfehlung schon abgegeben');
    pf.offerRec = { id, rec: o.rec, day: g.day };
    const what = off ? `das Übernahmeangebot von ${g.stocks.get(off.bidder)?.name ?? off.bidder}` : `die Fusion mit ${d.buyerName}`;
    const title = `${pf.name}: Vorstand empfiehlt, ${what} ${o.rec === 'annehmen' ? 'anzunehmen' : 'abzulehnen'}`;
    g.addNews({ id: `corp-rec-${pf.id}-${id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'takeover', title: `Vorstand empfiehlt: ${o.rec === 'annehmen' ? 'annehmen' : 'ablehnen'}`, text: title });
    texts.push(`Empfehlung: ${o.rec}`);
  }
  if (o.tender !== undefined && o.tender !== null) {
    if (!off) throw new Error('Andienen geht nur bei einem Übernahmeangebot – über eine Fusion stimmt die Hauptversammlung ab');
    (pf.offerTender ??= {})[p.id] = !!o.tender;
    texts.push(o.tender ? 'Anteile angedient' : 'Andienung zurückgezogen');
  }
  if (!texts.length) throw new Error('Bitte eine Empfehlung oder die Andienung wählen');
  if (off) g.econ.revalue(() => { off.p = offerP(F, pf, off).p; });
  F.logDecision(pf, { kind: 'offer', text: `${p.name}: ${texts.join(', ')}` });
  F.touch();
  return F.view(p);
}

/** Abwicklung eines Übernahmeangebots für eine Spielerfirma (corporate.js #settleOffer): {ok, reason} */
export function settleOffer(F, o) {
  const pf = F.get(o.firm) ?? F.bySymbol(o.target);
  if (!pf) return null;
  const r = offerP(F, pf, o);
  o.stake = r.stake;
  if (r.stake < 0.5) return { ok: false, reason: `Mindestannahme von 50 % verfehlt (${Math.round(r.stake * 100)} % angedient)` };
  if (Math.random() >= r.auth) return { ok: false, reason: 'Das Wettbewerbsamt Wiborien untersagt den Zusammenschluss' };
  return { ok: true, reason: '' };
}

/** Übernahme vollzogen: Gründer erhalten Angebotspreis (angedient) bzw. Abfindung; die Aktie wird eine normale Aktie */
export function onTakeover(F, o) {
  const g = F.g;
  const pf = F.get(o.firm) ?? F.bySymbol(o.target);
  if (!pf || pf.status !== 'listed') return 0;
  const s = g.stocks.get(o.target);
  const pay = {};
  let grp = 0;
  for (const [pid, h] of Object.entries(pf.holders)) {
    const px = pf.offerTender?.[pid] ? o.price : r2(o.price * 0.97);
    pay[pid] = r2((h.shares * px) / pf.scale);
    grp += h.shares;
  }
  const bidder = g.stocks.get(o.bidder)?.name ?? o.bidder;
  F.end(pf, 'uebernahme', { pay, why: `Übernommen von ${bidder} zu ${fmt(o.price)} € je Aktie` });
  return s && s.shares > 0 ? clamp(grp / s.shares, 0, 1) : 0;   // Anteil der Gründergruppe (für den Squeeze-out)
}

/** Hauptversammlung des Fusionsziels (merger.js #vote): Gründergruppe nach Empfehlung, Streubesitz nach Aufschlag */
export function mergerVote(F, d) {
  const g = F.g;
  const pf = F.bySymbol(d.target);
  const s = g.stocks.get(d.target);
  if (!pf || !s) return Math.random() < d.pHv;
  const grp = F.groupShares(pf) / s.shares;
  const rec = pf.offerRec?.id === d.id ? pf.offerRec.rec : null;
  // Streubesitz: bei üblichem Aufschlag (um 20 %) rund vier Fünftel dafür, darunter wird es knapp
  const floatYes = clamp((d.maj > 0 ? 0.8 : 0.55) + ((d.premium ?? 0.2) - 0.2) + rnd(-0.15, 0.15), 0, 1);
  const yes = (rec === 'annehmen' ? grp : 0) + (1 - grp) * floatYes;
  const total = (rec ? grp : 0) + (1 - grp);
  // Fusionen, die vor der Regel angekündigt wurden (ohne d.maj), entscheidet noch die einfache Mehrheit
  const share = yes / Math.max(1e-9, total);
  return d.maj > 0 ? share >= d.maj : share > 0.5;
}

/** Fusion angekündigt (merger.js): Gründer informieren */
export function onDeal(F, d) {
  const pf = F.bySymbol(d.target);
  if (!pf) return;
  pf.offerRec = null;
  F.tell(pf, `Fusion angekündigt: ${d.buyerName} will ${pf.name} übernehmen`, `Umtausch ${d.ratio} ${d.buyer}-Aktien je Aktie (Aufschlag ${Math.round((d.premium ?? 0) * 100)} %). Der Vorstand gibt eine Empfehlung ab; die Gründergruppe stimmt in der Hauptversammlung am Handelstag ${d.voteDay} entsprechend ab. Nötig ${d.maj > 0 ? `sind ${Math.round(d.maj * 100)} % der abgegebenen Stimmen` : 'ist die einfache Mehrheit'}. Bei Vollzug wird eure Beteiligung zum Umtauschwert ausgezahlt.`);
  F.touch();
}

/**
 * Freiwilliger Rückzug von der Börse (delist.js, Grund 'withdrawal'): Der Streubesitz wird mit 10 % Aufschlag abgefunden;
 * den Aufschlag und 5 % Verfahrenskosten trägt die Gründergruppe. Nur im Handelsfenster (keine offenen Insiderinformationen)
 * und ohne offene Ad-hoc-Meldungen (sonst ließe sich mit einer geschönten Meldung zum überhöhten Kurs aussteigen).
 */
export function withdrawQuote(F, pf) {
  const g = F.g;
  const s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) return null;
  const px = r2(s.last * (1 + WITHDRAW_PREM));
  const grp = F.groupShares(pf);
  const unit = F.unitPrice(pf);
  const prem = ((s.shares - grp) * (px - s.last)) / pf.scale;
  const gross = (grp * unit * (1 - WITHDRAW_COST)) / pf.scale;
  const net = Math.max(0, gross - prem);
  return { px, prem: r2(prem), gross: r2(gross), net: r2(net), grp };
}
export function withdraw(F, p, { confirm = false } = {}) {
  const g = F.g;
  const pf = F.founderFirm(p);
  if (pf.status !== 'listed') throw new Error('Nur eine notierte Firma kann sich von der Börse zurückziehen');
  const why = F.windowWhy(pf);
  if (why) throw new Error(`Rückzug nur im Handelsfenster: ${why}`);
  if ((pf.adhoc ?? []).some((a) => a.status === 'open')) throw new Error('Erst müssen die Quartalszahlen die laufenden Ad-hoc-Meldungen bestätigen');
  const { o, d } = dealFor(F, pf);
  if (o || d) throw new Error('Während eines Übernahmeangebots oder einer Fusion nicht möglich');
  if (g.agm?.open?.some((m) => m.symbol === pf.symbol)) throw new Error('Während der Hauptversammlung nicht möglich');
  const q = withdrawQuote(F, pf);
  if (!q) throw new Error('Die Aktie wird nicht gehandelt');
  if (!confirm) throw new Error(`Bitte bestätigen: Der Streubesitz wird mit ${fmt(q.px)} € je Aktie abgefunden; euch bleiben nach Aufschlag und Kosten etwa ${fmt(q.net)} €`);
  const s = g.stocks.get(pf.symbol);
  const pay = {};
  for (const [pid, h] of Object.entries(pf.holders)) pay[pid] = r2(q.net * (h.shares / Math.max(1, q.grp)));
  g.delist.delist(s, { reason: 'withdrawal', price: q.px, why: `Rückzug auf Antrag des Vorstands von ${pf.name}` });
  F.end(pf, 'rueckzug', { pay, why: `Abfindung des Streubesitzes zu ${fmt(q.px)} € je Aktie` });
  return F.view(p);
}

// ====================================================================== Analysten
/** Kursziele für eine notierte Spielerfirma: Börsenzeitung und bis zu drei Rivalen (nach den Quartalszahlen) */
export function coverage(F, pf, s) {
  const g = F.g;
  if (!s || s.delisted) return;
  let fv = s.fv;
  if (!(fv > 0)) { try { fv = g.econ.valueOf(s, g.econ.ctx()); } catch { fv = s.last; } }
  const why = [];
  if ((pf.credLog ?? 0) > 0.01) why.push('Glaubwürdigkeit des Vorstands angekratzt');
  if ((s.fund?.g ?? 0) > 0.12) why.push('starkes Wachstum');
  if ((s.fund?.quarters?.at(-1)?.surprise ?? 0) > 0.03) why.push('Zahlen über der Erwartung');
  if ((s.fund?.quarters?.at(-1)?.surprise ?? 0) < -0.03) why.push('Zahlen unter der Erwartung');
  if (s.fund?.cr) why.push(`Bonität ${RATINGS[s.fund.cr.n]}`);
  const list = [{ by: PAPER, kind: 'zeitung', ...M.analystView(fv, s.last, 0, gauss() * 0.05) }];
  const STYLE = { value: -0.06, income: (s.payout ?? 0) > 0 ? 0.03 : -0.04, momentum: 0.06, contra: -0.03, news: 0.01, index: 0 };
  for (const p of (g.rivals?.active?.() ?? []).slice(0, 3)) {
    const st = g.rivals.character(p)?.style ?? 'index';
    list.push({ by: p.name, kind: 'rivale', ...M.analystView(fv, s.last, STYLE[st] ?? 0, gauss() * 0.07) });
  }
  pf.coverage = { day: g.day, report: pf.reports, why, list };
  const z = list[0];
  const title = `${PAPER} zu ${pf.name}: „${z.rating}“, Kursziel ${fmt(z.target)} € (${pct(z.up, 0)})${why.length ? ` – ${why.slice(0, 2).join(', ')}` : ''}`;
  g.addNews({ id: `corp-ana-${pf.id}-${g.day}`, title, source: PAPER, real: false, sentiment: z.rating === 'Kaufen' ? 0.2 : z.rating === 'Verkaufen' ? -0.2 : 0, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
}

// ====================================================================== Unternehmer-Rangliste
/** Rangliste „Unternehmer der Saison“: notierte Spielerfirmen nach Wertsteigerung in der Saison (mit Dividenden), Rating, Meilensteinen */
export function ranking(F) {
  const g = F.g;
  const rows = [];
  for (const pf of F.list) {
    if (pf.status !== 'listed') continue;
    const s = g.stocks.get(pf.symbol);
    if (!s || s.delisted || !(pf.ipoPrice > 0)) continue;
    const tsr = tsrOf(pf, s);
    const sc = M.rankScore({ tsr, dividends: pf.dividends ?? 0, notch: s.fund?.cr?.n ?? 9, miles: milePoints(pf.miles) });
    rows.push({
      id: pf.id, name: pf.name, symbol: pf.symbol, founder: pf.ownerName, rival: !!g.players.get(pf.owner)?.rival, sector: SECTORS[pf.sector]?.name ?? pf.sector,
      tsr: r4(tsr), dividends: pf.dividends ?? 0, rating: s.fund?.cr ? RATINGS[s.fund.cr.n] : null, score: sc.total, parts: sc, ipoDay: pf.ipoDay ?? null,
      seg: g.indices?.segOf?.(pf.symbol) ?? 'small',
    });
  }
  rows.sort((a, b) => b.score - a.score || b.tsr - a.tsr);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

/** Saisonende: die besten drei in die Ruhmeshalle; Erfolg für den ersten Platz */
export function seasonFame(F, season) {
  const g = F.g;
  const top = ranking(F).slice(0, 3);
  if (!top.length) return null;
  const entry = { season, ts: Date.now(), top: top.map((r) => ({ rank: r.rank, name: r.name, symbol: r.symbol, founder: r.founder, score: r.score, tsr: r.tsr, rating: r.rating })) };
  F.fame = [entry, ...(F.fame ?? []).filter((x) => x.season !== season)].slice(0, 30);
  const best = F.get(top[0].id);
  if (best) for (const pid of Object.keys(best.holders)) { const p = g.players.get(pid); if (p && !p.rival) g.achievements?.onEvent?.(p, 'firmTop', { symbol: best.symbol, season }); }
  const title = `Unternehmer der Saison ${season}: ${top[0].founder} mit der ${top[0].name} (${top[0].score} Punkte)`;
  g.addNews({ id: `firm-fame-${season}`, title, source: 'Börse Wiborien', real: false, sentiment: 0.2, sectors: [], ts: Date.now() }, false);
  return entry;
}
