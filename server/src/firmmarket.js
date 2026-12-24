// Spielerfirmen, Schritt C (Markt und Staat): Förderprogramme aus dem Staatshaushalt, Staatsaufträge per Ausschreibung,
// Firmenanleihen für Mitspieler, Joint Ventures, Lieferverträge, Preiskampf und Aufsichtsrat. Regeln in firmrules.js,
// Buchungen über firmops.js (book/mut), Zustand an der Firma (pf) bzw. in Firms (tenders).
//
// Missbrauchsschutz:
//  – Förderung nur mit Auflage; wird sie verletzt, fordert das Ministerium 110 % zurück. Nach Lobbyarbeit gilt eine Karenzzeit.
//  – Ausschreibungen sind öffentlich (alle Gebote mit Wertung). Wer zur Branche lobbyiert hat, prüft die Vergabekammer.
//  – Anleihen: Kupon nach Note und Laufzeit (wie die Unternehmensanleihen mit Fälligkeit), die Gründergruppe kauft nicht
//    mit, Kurs = Barwert. Bei Insolvenz erhalten die Gläubiger die Erlösquote, der Gründer nichts.
//  – Joint Venture: Kosten- und Ertragsanteil sind immer gleich; Lieferverträge nur mit kleinem Auf-/Abschlag, zwischen
//    Freunden, Clan-Mitgliedern und Konten vom selben Anschluss gar keiner bzw. gar nicht (Börsenaufsicht).
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as P from './firmplay.js';   // Budget-Rahmen je Quartal
import * as D from './firmdepth.js';
import { SECTORS } from './world.js';
import { RATINGS, spreadPp } from './ratings.js';
import { fixedDirty } from './mktbonds.js';
/** Einmalbetrag (W$) an den Staatshaushalt, in Mrd. W$ (government.applyOneOff) */
function govOneOff(g, real) { g.gov?.applyOneOff?.(real / 1e9, 'subs'); }
import { clamp, fmt, gauss, r2, rnd, shuffled, uid, plural } from './util.js';
import { finiteOr } from './faults.js';
import * as EXT from './firmplus.js';   // [Paket Strategie] Verantwortungs-Rating → Förderung
import * as ACC from './firmacc.js';   // Schattenbuchhaltung: Anleihen mit Erlös und Rückzahlung
import * as MV from './firmvalue.js';
import { effCash } from './fundamentals.js';

const AMT = 'Ministerium für Wirtschaft Wiboriens';
const BUY = 'Beschaffungsamt Wiborien';
const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export function ensure(pf) {
  pf.subsidy ??= null; pf.subsHist ??= []; pf.contracts ??= []; pf.bonds ??= []; pf.jvIn ??= []; pf.supply ??= [];
  return pf;
}
function founderOnly(F, p) {
  const pf = F.founderFirm(p);
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error(pf.status === 'ipo' ? 'Während der Zeichnungsfrist nicht möglich' : 'Die Firma ist beendet');
  if (!C.on(F)) throw new Error('Diese Steuerung ist derzeit abgeschaltet');
  C.ensure(pf); ensure(pf);
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  return { pf, s };
}
function news(F, title, sentiment, pf = null, source = 'Unternehmensmeldung') {
  F.g.addNews({ id: `firmm-${uid(4)}`, title, source, real: false, sentiment, sectors: pf ? [pf.sector] : [], ...(pf?.status === 'listed' ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now() }, false);
}
const lobbiedRecently = (F, pf, sector = null) => (pf.lobby ?? []).some((l) => F.g.day - l.day <= R.SUB_LOBBY_DAYS_Q * (F.cfg.quarterDays ?? 21) && (!sector || l.sector === sector));

// ====================================================================== 5a. Förderprogramme
export function condOk(pf, id) {
  switch (id) {
    case 'forschung': return pf.levers?.invest !== 'gewinn' && pf.projects.length > 0;
    case 'struktur': return pf.sites.some((x) => R.REGIONS[x.region]?.sub);
    case 'ausbildung': return pf.staff.wage !== 'niedrig' && pf.levers?.focus !== 'effizienz';
    case 'effizienz': return pf.levers?.invest !== 'gewinn' && Object.keys(R.HEDGE).every((k) => pf.hedges.filter((h) => h.inst === k).reduce((a, h) => a + h.frac, 0) <= 1 + 1e-9);
    default: return false;
  }
}
/** Förderprogramm beantragen */
export function subsidy(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p);
  const g = F.g;
  const id = String(o.id ?? '');
  const P = R.SUBSIDIES[id];
  if (!P) throw new Error('Bitte ein Förderprogramm wählen');
  if (F.cfg.firmSubsidies === false) throw new Error('Förderprogramme sind derzeit geschlossen');
  if (pf.subsidy) throw new Error('Es läuft schon eine Förderung – erst nach dem Ende der Auflage wieder');
  if (pf.subsHist.some((x) => x.id === id)) throw new Error('Dieses Programm hat die Firma schon erhalten');
  if (lobbiedRecently(F, pf)) throw new Error(`Karenzzeit: Nach Lobbyarbeit gibt es ${R.SUB_LOBBY_DAYS_Q} Quartale lang keine Förderung`);
  if (!condOk(pf, id)) throw new Error(`Auflage nicht erfüllt: ${P.cond}`);
  const used = (F.subsSeason?.season === g.season.n ? F.subsSeason.n : 0);
  if (used >= (F.cfg.firmSubsidyPerSeason ?? 6)) throw new Error('Der Fördertopf dieser Saison ist ausgeschöpft');
  // [Paket Strategie] Verantwortungs-Rating: A +15 %, B +5 %, D −15 %, E kein Zugang (firmesg.js)
  const esgK = EXT.subsidyK(F, pf);
  if (!(esgK > 0)) throw new Error('Verantwortungs-Rating E: Das Ministerium fördert die Firma derzeit nicht');
  const real = Math.min(P.amount * C.qE(s), (F.cfg.firmSubsidyMax ?? 2000) * pf.scale) * esgK;
  C.mut(F, pf, s, () => C.book(F, pf, s, real), 'foerderung');
  // Staatshaushalt: einmalige Ausgabe, wirkt sofort und wird danach gegenfinanziert (government.applyOneOff)
  try { govOneOff(g, real); } catch (e) { console.warn('[firma/förderung]', e.message); }
  F.subsSeason = { season: g.season.n, n: used + 1 };
  pf.subsidy = { id, day: g.day, season: g.season.n, until: pf.reports + P.quarters, amount: Math.round(real) };
  F.logDecision(pf, { kind: 'subsidy', text: `${P.label}: ${mio(real)} vom ${AMT} – Auflage für ${P.quarters} Quartale: ${P.cond}` });
  news(F, `${AMT}: ${pf.name} erhält ${mio(real)} aus dem Programm „${P.label}“`, 0.05, pf, AMT);
  F.touch();
  return F.view(p);
}
function quarterSubsidy(F, pf, s) {
  const x = pf.subsidy;
  if (!x) return;
  const P = R.SUBSIDIES[x.id];
  if (!condOk(pf, x.id)) {
    const back = x.amount * R.SUB_CLAWBACK;
    C.mut(F, pf, s, () => C.book(F, pf, s, -back), 'foerderung');
    pf.rep = clamp((pf.rep ?? 60) - 10, 0, 100);
    pf.subsHist.unshift({ id: x.id, day: F.g.day, how: 'zurückgefordert', amount: x.amount });
    pf.subsidy = null;
    news(F, `${AMT} fordert ${mio(back)} von ${pf.name} zurück – Auflage des Programms „${P.label}“ verletzt`, -0.3, pf, AMT);
    F.tell(pf, `Förderung zurückgefordert`, `Auflage verletzt (${P.cond}). Das Ministerium fordert ${mio(back)} zurück (110 %).`);
    F.logDecision(pf, { kind: 'subsidy', text: `${P.label}: Rückforderung ${mio(back)} – Auflage verletzt` });
  } else if (pf.reports >= x.until) {
    pf.subsHist.unshift({ id: x.id, day: F.g.day, how: 'erfüllt', amount: x.amount });
    pf.subsidy = null;
    F.tell(pf, `Förderung abgeschlossen`, `Die Auflage des Programms „${P.label}“ ist erfüllt.`);
  }
}

// ====================================================================== 5b. Staatsaufträge
function tenderState(F) { return (F.tenders ??= { open: [], done: [], next: 0 }); }
/** neue Ausschreibung (Spielleitung oder regelmäßig) */
export function openTender(F, sector = null) {
  const g = F.g, T = tenderState(F);
  const mine = F.active().filter((pf) => pf.status !== 'ipo');
  const secs = [...new Set(mine.map((x) => x.sector))];
  const sec = sector && SECTORS[sector] ? sector : (secs.length && Math.random() < 0.75 ? secs[Math.floor(Math.random() * secs.length)] : Object.keys(R.TENDERS)[Math.floor(Math.random() * Object.keys(R.TENDERS).length)]);
  const peers = mine.filter((x) => x.sector === sec).map((x) => C.qE(F.stockOf(x))).filter((x) => x > 1);
  const E = peers.length ? peers.reduce((a, x) => a + x, 0) / peers.length : 1e6;
  const volume = Math.round(E * rnd(8, 16));
  // KI-Bieter: bis zu drei Firmen der Branche an der Börse (keine Spielerfirmen)
  const ai = shuffled([...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.firm && s.sector === sec)).slice(0, 3)
    .map((s) => { const m = r2(rnd(0.04, 0.1) * 100) / 100; return { firm: null, name: s.name, symbol: s.symbol, m, score: R.bidScore(m, { brand: rnd(35, 70), notch: s.fund?.cr?.n ?? 9, mood: rnd(45, 75) }) }; });
  const t = { id: uid(3), sector, title: R.TENDERS[sec] ?? 'Öffentlicher Auftrag', sector: sec, volume, day: g.day, due: g.day + Math.max(1, Math.round(F.cfg.firmCrisisDays ?? 3)), bids: ai, status: 'open' };
  T.open.push(t);
  news(F, `${BUY} schreibt aus: „${t.title}“ (${SECTORS[sec]?.name ?? sec}, ${mio(volume)} über ${R.TENDER_Q} Quartale) – Angebote bis Handelstag ${t.due}`, 0.05, null, BUY);
  for (const pf of mine.filter((x) => x.sector === sec)) F.tell(pf, `Ausschreibung: ${t.title}`, `${mio(volume)} über ${R.TENDER_Q} Quartale. Angebote bis Handelstag ${t.due} unter „Meine Firma“ → Lage & Krisen.`);
  F.touch();
  return t;
}
/** Angebot abgeben: bid = knapp | mittel | hoch */
export function bid(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p);
  const t = tenderState(F).open.find((x) => x.id === String(o.id ?? ''));
  if (!t) throw new Error('Diese Ausschreibung ist nicht mehr offen');
  if (t.sector !== pf.sector) throw new Error('Nur Firmen der Branche dürfen bieten');
  const B = R.BIDS[String(o.bid ?? '')];
  if (!B) throw new Error('Bitte eine Kalkulation wählen');
  if (t.bids.some((b) => b.firm === pf.id)) throw new Error('Die Firma hat schon geboten');
  if (pf.contracts.length) throw new Error('Die Firma führt schon einen Staatsauftrag aus');
  const score = R.bidScore(B.m, { brand: pf.brand.value, notch: s.fund.cr?.n ?? 9, mood: pf.staff.mood });
  t.bids.push({ firm: pf.id, name: pf.name, symbol: pf.symbol, m: B.m, score, lobby: lobbiedRecently(F, pf, pf.sector) });
  F.logDecision(pf, { kind: 'tender', text: `Angebot für „${t.title}“: ${B.label} (Marge ${pctS(B.m)})` });
  F.touch();
  return F.view(p);
}
function award(F, t) {
  const g = F.g, T = tenderState(F);
  T.open = T.open.filter((x) => x !== t);
  for (const b of t.bids) {
    // Vergabekammer: wer kurz zuvor zur eigenen Branche lobbyiert hat, wird mit 30 % ausgeschlossen
    if (b.lobby && Math.random() < 0.3) { b.out = 'Vergabekammer: Ausschluss wegen Lobbyarbeit zur Branche'; const q = F.get(b.firm); if (q) F.tell(q, 'Ausschreibung: Ausschluss', `${b.out}.`); }
  }
  const valid = t.bids.filter((b) => !b.out).sort((a, b) => a.score - b.score);
  const win = valid[0] ?? null;
  t.status = 'done'; t.winner = win ? { name: win.name, firm: win.firm, m: win.m } : null; t.awarded = g.day;
  T.done = [t, ...T.done].slice(0, 12);
  const list = [...t.bids].sort((a, b) => a.score - b.score).map((b) => `${b.name} ${pctS(b.m)} (${String(b.score).replace('.', ',')})${b.out ? ' ausgeschlossen' : ''}`).join(', ');
  news(F, `${BUY}: „${t.title}“ geht an ${win?.name ?? 'niemanden'} – alle Angebote (Marge, Wertung): ${list || 'keine'}`, 0, win?.firm ? F.get(win.firm) : null, BUY);
  if (win?.firm) {
    const pf = F.get(win.firm);
    if (pf && pf.status !== 'closed') {
      ensure(pf);
      pf.contracts.push({ id: t.id, title: t.title, volume: t.volume, m: win.m, left: R.TENDER_Q, day: g.day, result: 0 });
      F.tell(pf, `Zuschlag: ${t.title}`, `${mio(t.volume)} über ${R.TENDER_Q} Quartale, kalkulierte Marge ${pctS(win.m)}. ${scoreText(win, valid)} Kostenabweichungen gehen zulasten der Firma.`);
      F.logDecision(pf, { kind: 'tender', text: `Zuschlag für „${t.title}“ (${mio(t.volume)})` });
    }
  }
  for (const b of t.bids.filter((x) => x.firm && x !== win && !x.out)) {
    const q = F.get(b.firm);
    if (!q) continue;
    F.tell(q, `Kein Zuschlag: ${t.title}`, `Der Auftrag ging an ${win?.name ?? 'niemanden'}${win ? ` (Wertung ${scoreNum(win.score)}, Marge ${pctS(win.m)})` : ''}. ${scoreText(b, valid)}`);
    F.logDecision(q, { kind: 'tender', text: `Kein Zuschlag für „${t.title}“: Wertung ${scoreNum(b.score)}, Platz ${valid.indexOf(b) + 1} von ${valid.length}` });
  }
}
const scoreNum = (x) => (Math.round(x * 1000) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 3 });
/** Wertung erklären: Die Vergabestelle vergleicht den Preis (1 + Marge), gemindert um Qualität (Marke, Bonität, Stimmung) – die niedrigste Wertung gewinnt */
export function scoreText(b, valid) {
  const i = valid.indexOf(b);
  const pre = `Eure Wertung ${scoreNum(b.score)} (Platz ${i + 1} von ${valid.length}; die niedrigste Wertung gewinnt – sie ist der Angebotspreis 1 + Marge, gemindert um Qualität aus Marke, Bonität und Stimmung).`;
  if (i === 0) return valid[1] ? `${pre} Abstand zum Zweiten ${scoreNum(valid[1].score - b.score)}.` : pre;
  return `${pre} Abstand zum Gewinner ${scoreNum(b.score - valid[0].score)}.`;
}
function quarterContracts(F, pf, s) {
  for (const c of [...pf.contracts]) {
    const x = c.m + R.TENDER_OVERRUN.mean + gauss() * R.TENDER_OVERRUN.sd;
    const real = (c.volume / R.TENDER_Q) * x;
    C.mut(F, pf, s, () => C.book(F, pf, s, real), 'staat');
    c.result = Math.round(c.result + real);
    c.left--;
    if (c.left <= 0) {
      pf.contracts = pf.contracts.filter((y) => y !== c);
      pf.contractsDone = [{ title: c.title, result: c.result, day: F.g.day }, ...(pf.contractsDone ?? [])].slice(0, 6);
      F.tell(pf, `Staatsauftrag abgeschlossen: ${c.title}`, `Ergebnis ${c.result >= 0 ? 'Gewinn' : 'Verlust'} ${mio(Math.abs(c.result))}.`);
    }
  }
}

// ====================================================================== 6. Firmenanleihen
const Y = (F) => F.cfg.daysPerYear ?? 84;
/** Kurs je 100 € Nennwert (Barwert zur aktuellen Rendite: Staatsrendite + Aufschlag der Note) */
export function bondPrice(F, pf, b) {
  const g = F.g;
  const s = F.stockOf(pf);
  const T = Math.max(0, (b.matDay - g.day) / Y(F));
  const y = (g.assets?.yieldAtT?.(Math.max(0.25, T)) ?? 3) + spreadPp(s?.fund?.cr?.n ?? 8);
  const qY = (F.cfg.quarterDays ?? 21) / Y(F);
  return { px: r2(fixedDirty(b.coupon, T, y, qY)), y: r2(y), T: r2(T) };
}
function bondHeld(b) { return Object.values(b.holders).reduce((a, h) => a + h.face, 0); }
/** Anleihe ausgeben (Gründer, nur notierte Firmen): face in € (Spielerkonto), term in Spieljahren */
export function bond(F, p, o = {}) {
  const op = String(o.op ?? 'issue');
  if (op === 'buy' || op === 'sell') return trade(F, p, o);
  const { pf, s } = founderOnly(F, p);
  const g = F.g;
  if (F.cfg.firmBonds === false) throw new Error('Firmenanleihen sind derzeit abgeschaltet');
  if (pf.status !== 'listed') throw new Error('Anleihen gibt erst eine notierte Firma aus');
  const face = Math.floor(Number(o.face));
  const term = Number(o.term);
  if (!R.BOND_TERMS.includes(term)) throw new Error('Laufzeit: 2 bis 5 Spieljahre');
  const live = pf.bonds.filter((b) => b.status === 'live');
  if (live.length >= R.BOND_MAX_LIVE) throw new Error(`Höchstens ${R.BOND_MAX_LIVE} laufende Anleihen`);
  const max = Math.floor((Math.max(0, s.fund.bs.eq) / pf.scale) * (F.cfg.firmBondMaxPct ?? 20) / 100) - live.reduce((a, b) => a + b.face, 0);
  // Nennwert in Depot-€ (Mitspieler zeichnen aus dem Depot); Meldungen nennen zuerst den Betrag im Firmenmaßstab
  if (!(face >= R.BOND_MIN)) throw new Error(`Mindestens ${mio(R.BOND_MIN * pf.scale)} (${fmt(R.BOND_MIN)} Depot-€)`);
  if (face > max) throw new Error(`Höchstens ${mio(Math.max(0, max) * pf.scale)} (${fmt(Math.max(0, max))} Depot-€) – alle Anleihen zusammen höchstens ${F.cfg.firmBondMaxPct ?? 20} % des Eigenkapitals`);
  if (s.fund.cr.n >= 16) throw new Error('Mit dieser Bonität findet sich keine Emissionsbank');
  if (!o.approved && F.boardGate(pf, 'bond', { face, term }, p)) return F.view(p);
  issueBond(F, pf, s, face, term);
  return F.view(p);
}
export function issueBond(F, pf, s, face, term) {
  const g = F.g;
  const y = (g.assets?.yieldAtT?.(term) ?? 3) + spreadPp(s.fund.cr.n) - R.keyCoupon(pf);   // Finanzvorstand: günstigerer Kupon
  const coupon = R.bondCoupon(y, 0);
  const n = pf.bonds.length + 1;
  const b = { id: uid(3), name: `${pf.name.replace(/\s+(AG|SE|Holding AG|Gruppe AG)$/, '')} ${String(coupon).replace('.', ',')} %-Anleihe ${n}`, face, coupon, term, issueDay: g.day, matDay: g.day + Math.round(term * Y(F)), lastCoupon: g.day, holders: {}, status: 'live', rating: RATINGS[s.fund.cr.n] };
  pf.bonds.push(b);
  ACC.onBond(F, pf, 'issue', face * pf.scale);   // Hauptbuch: Erlös in die Kasse (bisheriges Modell ohne Erlös; Stufe 2 gespiegelt)
  F.logDecision(pf, { kind: 'bond', text: `Anleihe ausgegeben: ${fmt(face)} € (im Maßstab ${mio(face * pf.scale)}), Kupon ${String(coupon).replace('.', ',')} %, ${term} Jahre` });
  news(F, `${pf.name} begibt eine Anleihe: ${mio(face * pf.scale)}, Kupon ${String(coupon).replace('.', ',')} %, Laufzeit ${term} Jahre (Note ${b.rating}) – Mitspieler können über die Emissionsbank zeichnen`, 0, pf);
  F.touch();
  return b;
}
/** Kauf und Verkauf über die Emissionsbank (Geld/Brief um den Barwert) */
function trade(F, p, o) {
  const g = F.g;
  const pf = F.list.find((x) => (x.bonds ?? []).some((b) => b.id === String(o.id ?? '')));
  const b = pf?.bonds.find((x) => x.id === String(o.id ?? ''));
  if (!b || b.status !== 'live' || pf.status !== 'listed') throw new Error('Diese Anleihe wird nicht gehandelt');
  if (pf.holders[p.id]) throw new Error('Insiderregel: Die Gründergruppe kauft keine eigenen Anleihen');
  if (p.rival) throw new Error('Nicht für Rivalen');
  const face = Math.floor(Number(o.face));
  if (!(face >= 100)) throw new Error('Mindestens 100 € Nennwert');
  const { px } = bondPrice(F, pf, b);
  const h = (b.holders[p.id] ??= { face: 0, cost: 0, name: p.name });
  if (o.op === 'buy') {
    const ask = px * (1 + R.BOND_SPREAD_BA);
    if (face > b.face - bondHeld(b)) throw new Error(`Bei der Emissionsbank sind nur noch ${fmt(b.face - bondHeld(b))} € Nennwert frei`);
    const cost = r2((face * ask) / 100);
    if (cost > g.freeCash(p) + 1e-6) throw new Error('Nicht genug frei verfügbares Geld');
    p.cash -= cost;
    h.face += face; h.cost = r2(h.cost + cost);
    g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: `${pf.symbol}-ANL`, side: 'buy', qty: 0, price: r2(ask), fee: 0, realized: 0, kind: 'firmbond', cash: -cost });
  } else {
    if (face > h.face) { if (!h.face) delete b.holders[p.id]; throw new Error(`Du hältst nur ${fmt(h.face)} € Nennwert`); }
    const bidPx = px * (1 - R.BOND_SPREAD_BA);
    const proceeds = r2((face * bidPx) / 100);
    const basis = h.cost * (face / h.face);
    h.face -= face; h.cost = r2(h.cost - basis);
    p.cash += proceeds;
    g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: `${pf.symbol}-ANL`, side: 'sell', qty: 0, price: r2(bidPx), fee: 0, realized: r2(proceeds - basis), kind: 'firmbond', cash: proceeds });
    if (h.face <= 0) delete b.holders[p.id];
  }
  g.markDirty(p);
  F.reindexBonds?.();
  F.touch();
  return { firmBonds: bondsView(F, p) };
}
/** Kupons und Fälligkeit (täglich) */
function bondDay(F, pf) {
  const g = F.g, qd = F.cfg.quarterDays ?? 21;
  const s = F.stockOf(pf);
  for (const b of pf.bonds.filter((x) => x.status === 'live')) {
    if (g.day - b.lastCoupon >= qd || g.day >= b.matDay) {
      const frac = Math.min(1, (g.day - b.lastCoupon) / qd);
      b.lastCoupon = g.day;
      for (const [pid, h] of Object.entries(b.holders)) pay(F, pid, pf, (h.face * b.coupon * frac) / 400, 'coupon', `Kupon ${b.name}`);
      // Firma: Kupon statt Bankzins – nur der Unterschied zum laufenden Kreditzins kostet bzw. spart. Mit Hauptbuch
      // (Stufe 2): Kupon voll als Zinsaufwand aus der Kasse; der Aufschlag über dem Kreditzins wirkt über die Wertbrücke
      const kd = s?.fund?.bs?.kd ?? 0.04;
      if (s?.fund && ACC.ledgerOf(F, pf, s)) C.mut(F, pf, s, () => ACC.onCoupon(F, pf, ((b.face * pf.scale) * (b.coupon / 100) * frac) / 4, ((b.face * pf.scale) * kd * frac) / 4), 'zinsen');
      else if (s?.fund) C.mut(F, pf, s, () => C.book(F, pf, s, -((b.face * pf.scale) * (b.coupon / 100 - kd) * frac) / 4), 'zinsen');
    }
    if (g.day >= b.matDay) {
      for (const [pid, h] of Object.entries(b.holders)) pay(F, pid, pf, h.face, 'firmbond', `Rückzahlung ${b.name}`, h.face - h.cost);
      b.status = 'repaid';
      ACC.onBond(F, pf, 'repay', b.face * pf.scale);   // Schattenbuchhaltung: Rückzahlung aus der Kasse
      b.holders = {};
      F.reindexBonds?.();
      F.logDecision(pf, { kind: 'bond', text: `${b.name} zurückgezahlt` });
    }
  }
}
function pay(F, pid, pf, amount, kind, text, realized = null) {
  const g = F.g, p = g.players.get(pid);
  if (!p || !(amount > 0)) return;
  const a = r2(amount);
  p.cash += a;
  g.recordFill({ ts: g.clock.now(), owner: pid, account: pid, symbol: `${pf.symbol}-ANL`, side: kind === 'coupon' ? 'coupon' : 'sell', qty: 0, price: 0, fee: 0, realized: r2(realized ?? a), kind, cash: a });
  g.markDirty(p);
  if (kind === 'coupon') return;
  const res = realized ?? a, sign = res >= 0 ? '+' : '−';
  g.notify(pid, {
    kind: 'firm', title: text,
    text: `Für deine Anleihe der ${pf.name} wurden ${fmt(a)} € gutgeschrieben – dein Ergebnis gegenüber dem Kaufpreis: ${sign}${fmt(Math.abs(res))} €. Die Anleihe ist damit aus deinem Depot ausgebucht.`,
    facts: [['Gutschrift', `${fmt(a)} €`, 'pos'], ['Dein Ergebnis', `${sign}${fmt(Math.abs(res))} €`, res > 0 ? 'pos' : res < 0 ? 'neg' : null]],
    action: { view: 'gruender' },
  });
}
/** Wert der Anleihen eines Spielers (Depotwert, Geldkurs) */
export function bondValue(F, pid) {
  let v = 0;
  for (const pf of F.list) for (const b of pf.bonds ?? []) {
    const h = b.status === 'live' ? b.holders[pid] : null;
    if (h) v += (h.face * bondPrice(F, pf, b).px * (1 - R.BOND_SPREAD_BA)) / 100;
  }
  return v;
}
/** Saisonende: alle Depots werden zurückgesetzt – die Anleihen gehen an die Emissionsbank zurück */
export function seasonReset(F) {
  for (const pf of F.list) for (const b of pf.bonds ?? []) if (b.status === 'live') b.holders = {};
  F.reindexBonds?.();
  F.touch();
}
/** Ende der Firma: Insolvenz → Erlösquote für die Gläubiger, sonst Rückzahlung zu 100 % */
export function onClose(F, pf, reason) {
  ensure(pf);
  const g = F.g, s = F.stockOf(pf);
  const creditors = [];
  for (const b of pf.bonds.filter((x) => x.status === 'live')) {
    const R0 = reason === 'insolvenz' ? R.bondRecovery(s?.fund?.bs?.eq ?? 0, s?.fund?.bs?.debt ?? 1) : 1;
    for (const [pid, h] of Object.entries(b.holders)) {
      const amt = h.face * R0;
      pay(F, pid, pf, amt, reason === 'insolvenz' ? 'default' : 'firmbond', reason === 'insolvenz' ? `Insolvenzverfahren ${pf.name}: Quote ${pctS(R0)} auf ${b.name}` : `Vorzeitige Rückzahlung ${b.name}`, amt - h.cost);
      creditors.push({ name: h.name, face: h.face, paid: r2(amt) });
    }
    b.status = reason === 'insolvenz' ? 'default' : 'repaid';
    b.recovery = R0;
    b.holders = {};
  }
  if (creditors.length && pf.ended) pf.ended.creditors = creditors;
  else if (creditors.length) pf.creditors = creditors;
  if (reason === 'insolvenz' && creditors.length) news(F, `Insolvenzverfahren ${pf.name}: Anleihegläubiger erhalten ${pctS(pf.bonds.find((b) => b.status === 'default')?.recovery ?? 0)} ihres Nennwerts`, -0.3, null, 'Amtsgericht Wiborg');
  // Partner: Verträge enden, offene Joint Ventures laufen beim Partner allein weiter
  for (const c of pf.supply ?? []) endSupply(F, pf, c, 'Firma beendet');
  for (const q of F.active()) if (q !== pf) for (const y of q.projects ?? []) if (y.jv?.partner === pf.id) { y.jv = null; F.tell(q, `Joint Venture: Partner ausgeschieden`, `${pf.name} ist beendet – ${y.name} läuft allein weiter.`); }
  pf.contracts = []; pf.boardReq = null; pf.jvIn = [];
  F.reindexBonds?.();
}
export function bondsView(F, p = null) {
  const out = [];
  for (const pf of F.list) for (const b of pf.bonds ?? []) {
    if (b.status !== 'live' || pf.status !== 'listed') continue;
    const s = F.stockOf(pf);
    const { px, y, T } = bondPrice(F, pf, b);
    const held = bondHeld(b);
    out.push({ id: b.id, name: b.name, firm: pf.name, symbol: pf.symbol, coupon: b.coupon, matDay: b.matDay, T, px, bid: r2(px * (1 - R.BOND_SPREAD_BA)), ask: r2(px * (1 + R.BOND_SPREAD_BA)), y, rating: s?.fund?.cr ? RATINGS[s.fund.cr.n] : null, face: b.face, free: b.face - held, holders: Object.keys(b.holders).length, mine: p ? b.holders[p.id]?.face ?? 0 : 0, insider: p ? !!pf.holders[p.id] : false });
  }
  return out;
}

// ====================================================================== 6b. Finanzierung vor dem Börsengang
// Gewinnausschüttung (Quote des Quartalsgewinns, nur bei Gewinn) und Nachschuss der Inhaber (neue Aktien zum Anteilswert, firmvalue.js).
// Gegen das schnelle Hin und Her: nach einem Nachschuss ruht die Ausschüttung zwei Quartalsberichte lang, und im
// Quartal einer Ausschüttung gibt es keinen Nachschuss. Beides ist depotneutral: Geld wandert zwischen Depot und
// Beteiligung, die Ausschüttung kostet zusätzlich Abgeltungsteuer und Wachstum.
export const PRE_RATES = [0, 0.25, 0.5];
const preHold = (F) => Math.max(0, Math.round(F.cfg.firmPreDivHoldQ ?? 2));
/** Ausschüttungsquote vor dem Börsengang festlegen (Gründer) */
export function preDividend(F, p, o = {}) {
  const pf = F.founderFirm(p);
  if (pf.status !== 'startup') throw new Error(pf.status === 'listed' ? 'Nach dem Börsengang beschließt der Vorstand die Dividende in der Vorstandssitzung' : 'Gerade nicht möglich');
  if (F.cfg.firmPreFinance === false) throw new Error('Finanzierung vor dem Börsengang ist derzeit abgeschaltet');
  const rate = Number(o.rate);
  const max = F.cfg.firmPreDivMax ?? 0.5;
  if (!PRE_RATES.includes(rate) || rate > max + 1e-9) throw new Error(`Ausschüttungsquote: ${PRE_RATES.filter((x) => x <= max + 1e-9).map((x) => `${x * 100} %`).join(', ')}`);
  if ((pf.levers.payout ?? 0) === rate) throw new Error('Diese Quote gilt schon');
  if (pf.preDivSet === pf.reports) throw new Error('Die Quote ändert sich höchstens einmal je Quartal');
  pf.levers = { ...pf.levers, payout: rate };
  pf.preDivSet = pf.reports;
  F.regrow(pf);   // einbehaltener Gewinn finanziert Wachstum (firmmodel.js boostOf)
  F.logDecision(pf, { kind: 'finance', text: `Ausschüttungsquote vor dem Börsengang: ${rate * 100} % des Quartalsgewinns` });
  F.touch();
  return F.view(p);
}
/** Grund, warum in diesem Quartal nicht ausgeschüttet wird (null = Ausschüttung möglich) */
export function preDivWhy(F, pf, s) {
  if (!((pf.levers.payout ?? 0) > 0)) return 'Quote 0 %';
  const last = pf.lastTopUp;
  if (last != null && pf.reports - last <= preHold(F)) return `Haltefrist nach dem Nachschuss (${preHold(F)} Quartalsberichte)`;
  if ((s.fund.cr?.n ?? 0) >= 12) return 'Bonität zu schwach (schlechter als BB)';
  return null;
}
/** Quartalsbericht eines Startups: Gewinn anteilig ausschütten (nach Abgeltungsteuer ins Depot) */
function quarterPreDiv(F, pf, s) {
  const g = F.g, f = s.fund, q = f.quarters?.at(-1);
  if (pf.status !== 'startup' || F.cfg.firmPreFinance === false || !q || !(q.eps > 0)) return;
  const why = preDivWhy(F, pf, s);
  if (why) { if ((pf.levers.payout ?? 0) > 0) pf.preDivSkip = { report: pf.reports, why }; return; }
  // Deckel: Eigenkapital bleibt mindestens bei 90 % der Einlagen, die Kasse wird nicht leer
  const paid = Object.values(pf.holders).reduce((a, h) => a + (h.paid ?? 0), 0) * pf.scale;
  const room = Math.max(0, Math.min(f.bs.eq - 0.9 * paid, f.bs.bank ? Infinity : effCash(f.bs) * 0.5));   // Hauptbuch (Stufe 2): Kasse mit Überleitung
  const amount = Math.min(pf.levers.payout * q.eps * s.shares, room);
  if (!(amount > 1)) { pf.preDivSkip = { report: pf.reports, why: 'Eigenkapital oder Kasse zu knapp' }; return; }
  const before = MV.stakeTotal(F, pf, s, true), k = MV.lossK(F, s, amount);
  g.credit.onPayout(s, amount);
  F.cashNote?.(pf, 'ausschuettung', -amount);
  f.consensus = Math.max(0.01, f.consensus * (1 - k));   // weniger Kapital, weniger Gewinnkraft
  MV.settle(F, pf, s, before, -amount);
  let total = 0;
  for (const [pid, h] of Object.entries(pf.holders)) {
    const p = g.players.get(pid);
    const pay = Math.round(((h.shares / s.shares) * amount / pf.scale) * 100) / 100;
    if (!p || !(pay > 0)) continue;
    p.cash += pay;
    total += pay;
    g.recordFill({ ts: g.clock.now(), owner: pid, account: pid, symbol: pf.symbol, side: 'div', qty: 0, price: 0, fee: 0, realized: pay, kind: 'dividend', firm: true });
    g.markDirty(p);
    h.divs = r2((h.divs ?? 0) + pay);
    g.notify(pid, { kind: 'firm', title: `Gewinnausschüttung ${pf.name}: ${fmt(pay)} €`, text: `Die ${pf.name} schüttet ${pctS(pf.levers.payout)} des Quartalsgewinns aus (vor Abgeltungsteuer).`, action: { view: 'gruender' } });
  }
  pf.lastPreDiv = pf.reports;
  pf.preDivs = r2((pf.preDivs ?? 0) + total);
  pf.preDivSkip = null;
  F.logDecision(pf, { kind: 'finance', text: `Gewinnausschüttung vor dem Börsengang: ${fmt(total)} € an die Inhaber` });
}
/** Einlage nachschießen (Gründer und Mitgründer, nur vor dem Börsengang): neue Aktien zum Anteilswert je Aktie */
export function topUp(F, p, o = {}) {
  const g = F.g, cfg = F.cfg;
  const pf = F.firmOf(p.id);
  if (!pf) throw new Error('Du hast keine Firma');
  if (pf.status !== 'startup') throw new Error(pf.status === 'listed' ? 'Nach dem Börsengang nur über eine Kapitalerhöhung' : 'Gerade nicht möglich');
  if (cfg.firmPreFinance === false) throw new Error('Finanzierung vor dem Börsengang ist derzeit abgeschaltet');
  const h = pf.holders[p.id];
  const amount = Math.floor(Number(o.amount));
  const min = cfg.firmTopUpMin ?? 1000;
  if (!(amount >= min)) throw new Error(`Mindestens ${fmt(min)} €`);
  pf.topUps ??= {};
  if (pf.topUps[p.id] === pf.reports) throw new Error('Nachschießen höchstens einmal je Quartal');
  if (pf.lastPreDiv === pf.reports) throw new Error('Im Quartal einer Ausschüttung gibt es keinen Nachschuss');
  if (amount > g.freeCash(p) + 1e-6) throw new Error('Nicht genug frei verfügbares Geld');
  const cap = (g.equity(p) * (cfg.firmMaxCapitalPct ?? 50)) / 100;
  if ((h.paid ?? 0) + amount > cap + 1e-6) throw new Error(`Alle Einlagen zusammen höchstens ${cfg.firmMaxCapitalPct ?? 50} % deines Depotwerts (noch ${fmt(Math.max(0, Math.floor(cap - (h.paid ?? 0))))} €)`);
  const s = F.stockOf(pf);
  const before = MV.stakeTotal(F, pf, s, true);
  const bps = Math.max(0.01, before / s.shares);   // Anteilswert je Aktie (firmvalue.js)
  const real = amount * pf.scale;
  const n = Math.round(real / bps);
  // wie beim Einstieg eines Mitgründers: Kapital und Gewinnkraft wachsen, die anderen werden nicht verwässert
  const k = MV.gainK(F, s, real);
  s.fund.consensus = r4(s.fund.consensus * (1 + k) * (s.shares / (s.shares + n)));
  F.freezeQuarters?.(s);
  s.shares += n;
  g.credit.onCapitalIncrease(s, real);
  F.cashNote?.(pf, 'kapital', real);
  MV.settle(F, pf, s, before, real);
  s.last = s.prevClose = s.close = Math.max(0.01, finiteOr(s.fund.bs.eq / s.shares, s.last));
  p.cash -= amount;
  g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: pf.symbol, side: 'join', qty: 0, price: 0, fee: 0, realized: 0, kind: 'firm', cash: -amount });
  g.markDirty(p);
  h.shares += n;
  h.paid = (h.paid ?? 0) + amount;
  pf.topUps[p.id] = pf.reports;
  pf.lastTopUp = pf.reports;
  F.logDecision(pf, { kind: 'finance', text: `${p.name} schießt ${fmt(amount)} € nach (neue Aktien zum Anteilswert)` });
  F.tell(pf, `Nachschuss: ${pf.name}`, `${p.name} zahlt ${fmt(amount)} € in die Firmenkasse ein. Ausschüttungen ruhen jetzt ${preHold(F)} Quartalsberichte.`);
  F.touch();
  return F.view(p);
}
export function financeView(F, pf, p) {
  if (pf.status !== 'startup') return null;
  const g = F.g, s = F.stockOf(pf), h = pf.holders[p.id];
  const cap = (g.equity(p) * (F.cfg.firmMaxCapitalPct ?? 50)) / 100;
  return {
    on: F.cfg.firmPreFinance !== false, rate: pf.levers.payout ?? 0, rates: PRE_RATES.filter((x) => x <= (F.cfg.firmPreDivMax ?? 0.5) + 1e-9), rateSet: pf.preDivSet === pf.reports,
    why: s?.fund ? preDivWhy(F, pf, s) : null, skip: pf.preDivSkip ?? null, paidOut: pf.preDivs ?? 0,
    topUpMin: F.cfg.firmTopUpMin ?? 1000, topUpMax: Math.max(0, Math.floor(Math.min(g.freeCash(p), cap - (h?.paid ?? 0)))), topUpDone: pf.topUps?.[p.id] === pf.reports,
    topUpBlocked: pf.lastPreDiv === pf.reports, hold: preHold(F), lastTopUp: pf.lastTopUp ?? null, reports: pf.reports,
    bps: s?.fund ? s.fund.bs.eq / s.shares : null, ps: s?.fund ? F.unitPrice(pf) : null,
    divRcf: s?.fund ? ACC.divRcfOf(pf, (pf.levers.payout ?? 0) * Math.max(0, C.qE(s))) : 0,   // Paket 6
  };
}

// ====================================================================== 7. Partner
/** Partnerfirma finden (Kürzel oder Name), aktive Spielerfirma eines anderen Gründers */
function partnerOf(F, pf, to) {
  const t = String(to ?? '').trim().toLowerCase();
  const q = F.active().find((x) => x.symbol.toLowerCase() === t || x.name.toLowerCase() === t || x.name.toLowerCase().startsWith(`${t} `));
  if (!q || q === pf || q.status === 'ipo') throw new Error('Unbekannte Spielerfirma');
  if (q.owner === pf.owner) throw new Error('Mit der eigenen Firma geht das nicht');
  return q;
}
/** Nähe der beiden Gründer: gleicher Anschluss (verboten), Freunde/Clan (nur zu Marktpreisen) */
function closeness(F, a, b) {
  const g = F.g, pa = g.players.get(a.owner), pb = g.players.get(b.owner);
  const ip = !!g.sharedIp?.(a.owner, b.owner);
  const friends = !!pa && !!pb && ((pa.follows ?? []).includes(pb.id) || (pb.follows ?? []).includes(pa.id));
  const c = g.clubs?.clubOf?.(a.owner);
  const clan = !!c && g.clubs.isMember(b.owner, c.id);
  return { ip, near: friends || clan };
}
/** Vorschlag, Annahme, Ablehnung, Preiskampf, Vertragsende. o.op: propose | accept | decline | pricewar | end */
export function partner(F, p, o = {}) {
  const op = String(o.op ?? '');
  if (op === 'vote') return boardVote(F, p, o);
  const { pf, s } = founderOnly(F, p);
  const g = F.g;
  if (F.cfg.firmPartners === false) throw new Error('Partnerschaften sind derzeit abgeschaltet');
  if (op === 'propose') {
    const q = partnerOf(F, pf, o.to);
    ensure(q); C.ensure(q);
    if (closeness(F, pf, q).ip) {
      g.findings?.([{ owner: pf.owner, kind: 'multiaccount', detail: `Vertragsvorschlag ${pf.name} → ${q.name} vom selben Anschluss` }]);
      throw new Error('Börsenaufsicht: Verträge zwischen Konten vom selben Anschluss sind nicht erlaubt');
    }
    if (q.jvIn.some((x) => x.from === pf.id)) throw new Error('Es liegt schon ein Vorschlag bei dieser Firma');
    const kind = o.kind === 'supply' ? 'supply' : 'jv';
    let params;
    if (kind === 'jv') {
      const share = Number(o.share);
      if (!R.JV_SHARE.includes(share)) throw new Error('Anteil 30 bis 70 % – Kosten und Ertrag werden im selben Verhältnis geteilt');
      const size = String(o.size ?? 'mittel');
      if (!R.PROJ_SIZE[size]) throw new Error('Bitte einen Umfang wählen');
      if (q.sector !== pf.sector && !(R.kindOf(q.sector) === R.kindOf(pf.sector))) { /* auch branchenübergreifend erlaubt */ }
      if (pf.projects.length >= (F.cfg.firmProjMax ?? R.PROJ_MAX)) throw new Error('Zu viele laufende Projekte');
      if (!o.approved && F.boardGate(pf, 'jv', { ...o }, p)) return F.view(p);
      params = { share, size };
    } else {
      if (q.sector === pf.sector) throw new Error('Lieferverträge nur zwischen verschiedenen Branchen – in derselben Branche herrscht Wettbewerb');
      const role = o.role === 'bezieht' ? 'bezieht' : 'liefert';
      const price = Number(o.price ?? 0);
      if (!R.SUPPLY_PRICE.includes(price)) throw new Error('Preis: Marktpreis oder höchstens 2 % Auf- oder Abschlag');
      if (price !== 0 && closeness(F, pf, q).near) throw new Error('Börsenaufsicht: Zwischen Freunden und Clan-Mitgliedern gilt der Marktpreis (keine Vermögensverschiebung)');
      const quarters = Number(o.quarters ?? 4);
      if (!R.SUPPLY_Q.includes(quarters)) throw new Error('Laufzeit 2, 4 oder 6 Quartale');
      if (pf.supply.length >= R.PARTNER_MAX || q.supply.length >= R.PARTNER_MAX) throw new Error(`Höchstens ${R.PARTNER_MAX} Lieferverträge je Firma`);
      const vol = o.vol === 'gross' ? 1 : 0.5;
      params = { role, price, quarters, vol };
    }
    q.jvIn.push({ id: uid(3), kind, from: pf.id, fromName: pf.name, params, day: g.day });
    F.tell(q, `${kind === 'jv' ? 'Joint Venture' : 'Liefervertrag'}: Vorschlag von ${pf.name}`, kind === 'jv' ? `Gemeinsames Projekt (${R.PROJ_SIZE[params.size].label}), ${pf.name} trägt ${pctS(params.share)} der Kosten und erhält ${pctS(params.share)} des Ertrags.` : `${pf.name} ${params.role === 'liefert' ? 'liefert an euch' : 'bezieht von euch'} für ${params.quarters} Quartale, Preis ${params.price ? `${params.price > 0 ? '+' : '−'}${pctS(Math.abs(params.price))}` : 'zum Marktpreis'}.`);
    F.logDecision(pf, { kind: 'partner', text: `${kind === 'jv' ? 'Joint Venture' : 'Liefervertrag'} an ${q.name} vorgeschlagen` });
  } else if (op === 'accept' || op === 'decline') {
    const x = pf.jvIn.find((y) => y.id === String(o.id ?? ''));
    if (!x) throw new Error('Unbekannter Vorschlag');
    pf.jvIn = pf.jvIn.filter((y) => y !== x);
    const a = F.get(x.from);
    if (op === 'decline' || !a || a.status === 'closed') { if (a) F.tell(a, 'Vorschlag abgelehnt', `${pf.name} hat abgelehnt.`); F.touch(); return F.view(p); }
    C.ensure(a); ensure(a);
    const as = F.stockOf(a);
    if (x.kind === 'jv') {
      if (pf.projects.length >= (F.cfg.firmProjMax ?? R.PROJ_MAX) || a.projects.length >= (F.cfg.firmProjMax ?? R.PROJ_MAX)) throw new Error('Zu viele laufende Projekte');
      const E = 2 * Math.min(C.qE(s), C.qE(as));
      const id = uid(3);
      const name = C.projectNameFor(a, pf);   // in beiden Firmen eindeutig
      C.startProject(F, a, as, { size: x.params.size, budget: 'normal', id, name, jv: { partner: pf.id, share: x.params.share, lead: true, E } });
      C.startProject(F, pf, s, { size: x.params.size, budget: 'normal', id, name, jv: { partner: a.id, share: r2(1 - x.params.share), lead: false, E } });
      news(F, `Joint Venture: ${a.name} und ${pf.name} entwickeln gemeinsam ${name}`, 0.05, a);
    } else {
      if (pf.supply.length >= R.PARTNER_MAX || a.supply.length >= R.PARTNER_MAX) throw new Error(`Höchstens ${R.PARTNER_MAX} Lieferverträge je Firma`);
      const vol = Math.round(R.SUPPLY_VOL * x.params.vol * Math.min(C.qE(s), C.qE(as)) * R.COST_BASE);
      const id = uid(3);
      const sup = x.params.role === 'liefert' ? a : pf;
      const buy = sup === a ? pf : a;
      sup.supply.push({ id, partner: buy.id, partnerName: buy.name, role: 'liefert', vol, price: x.params.price, left: x.params.quarters, day: g.day });
      buy.supply.push({ id, partner: sup.id, partnerName: sup.name, role: 'bezieht', vol, price: x.params.price, left: x.params.quarters, day: g.day });
      for (const q of [sup, buy]) { const qs = F.stockOf(q); C.mut(F, q, qs, () => C.level(qs, R.SUPPLY_LEVEL), 'partner'); }
      news(F, `Liefervertrag: ${sup.name} beliefert ${buy.name} (${x.params.quarters} Quartale, ${mio(vol)} je Quartal${x.params.price ? `, Preis ${x.params.price > 0 ? '+' : '−'}${pctS(Math.abs(x.params.price))}` : ''})`, 0.05, sup);
    }
    F.tell(a, 'Vorschlag angenommen', `${pf.name} ist einverstanden.`);
  } else if (op === 'pricewar') {
    if (pf.lastWar != null && pf.reports - pf.lastWar < R.PRICEWAR.gapQ) throw new Error(`Preiskampf höchstens alle ${R.PRICEWAR.gapQ} Quartale`);
    const rivals = F.active().filter((q) => q !== pf && q.sector === pf.sector && q.status !== 'ipo');
    const E = C.qE(s);
    const over = P.gate(F, pf, s, R.PRICEWAR.cost * E, o);
    C.mut(F, pf, s, () => { C.book(F, pf, s, -R.PRICEWAR.cost * E); C.level(s, R.PRICEWAR.gain); }, 'preiskampf');
    P.spend(F, pf, s, R.PRICEWAR.cost * E, 'preiskampf');
    P.charge(F, pf, s, over, 'Preiskampf');
    for (const q of rivals) { const qs = F.stockOf(q); if (qs?.fund) { C.mut(F, q, qs, () => C.level(qs, -R.PRICEWAR.hit), 'preiskampf'); F.tell(q, `Preiskampf: ${pf.name} senkt die Preise`, 'Eure Marge leidet etwas – ihr könnt im nächsten Quartal reagieren.'); } }
    pf.lastWar = pf.reports;
    pf.wars = (pf.wars ?? 0) + 1;
    news(F, `Preiskampf in der Branche ${SECTORS[pf.sector]?.name ?? pf.sector}: ${pf.name} senkt die Preise`, -0.05, pf);
    F.logDecision(pf, { kind: 'partner', text: `Preiskampf (${mio(R.PRICEWAR.cost * E)}), ${rivals.length} ${plural(rivals.length, 'Spielerfirma', 'Spielerfirmen')} der Branche betroffen` });
  } else if (op === 'end') {
    const c = pf.supply.find((y) => y.id === String(o.id ?? ''));
    if (!c) throw new Error('Unbekannter Vertrag');
    // vorzeitige Kündigung: eine Quartalsrate Vertragsstrafe an den Partner
    const q = F.get(c.partner);
    const pen = c.vol * 0.05;
    C.mut(F, pf, s, () => C.book(F, pf, s, -pen), 'partner');
    if (q) { const qs = F.stockOf(q); if (qs?.fund) C.mut(F, q, qs, () => C.book(F, q, qs, pen), 'partner'); }
    endSupply(F, pf, c, 'gekündigt');
  } else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
function endSupply(F, pf, c, why) {
  for (const [a, x] of [[pf, c], [F.get(c.partner), F.get(c.partner)?.supply?.find((y) => y.id === c.id)]]) {
    if (!a || !x) continue;
    a.supply = a.supply.filter((y) => y !== x);
    const s = F.stockOf(a);
    if (s?.fund && a.status !== 'closed') C.mut(F, a, s, () => C.level(s, 1 / (1 + R.SUPPLY_LEVEL) - 1), 'partner');
    F.tell(a, `Liefervertrag beendet`, `Vertrag mit ${x.partnerName}: ${why}.`);
  }
}
/** Lieferungen eines Quartals: abgerechnet beim Quartalsbericht des Lieferanten */
function quarterSupply(F, pf, s) {
  for (const c of [...pf.supply.filter((x) => x.role === 'liefert')]) {
    const q = F.get(c.partner);
    if (c.price && q) {
      const t = c.vol * c.price;
      C.mut(F, pf, s, () => C.bookRun(F, pf, s, t), 'partner');
      const qs = F.stockOf(q);
      if (qs?.fund) C.mut(F, q, qs, () => C.bookRun(F, q, qs, -t), 'partner');
      // Auf-/Abschlag zwischen den Firmen (Spielerkonto): für Spielleitung und Simulation
      pf.supplyNet = r2((pf.supplyNet ?? 0) + t / pf.scale);
      q.supplyNet = r2((q.supplyNet ?? 0) - t / q.scale);
    }
    c.left--;
    const y = q?.supply?.find((z) => z.id === c.id);
    if (y) y.left = c.left;
    if (c.left <= 0) endSupply(F, pf, c, 'Laufzeit erfüllt');
  }
}
/** Marktanteile in der Branche: Spielerfirmen und übrige Anbieter (aus den Umsätzen, firmdepth.js) */
export function competition(F, pf) { return D.competition(F, pf); }
const r4 = (x) => Math.round(x * 1e4) / 1e4;

// ====================================================================== Aufsichtsrat
/** Sitze: die größten menschlichen Aktionäre ohne Gründergruppe, ab einem Mindestwert */
export function boardMembers(F, pf) {
  if (pf.status !== 'listed') return [];
  const g = F.g, s = g.stocks.get(pf.symbol);
  if (!s) return [];
  const min = F.cfg.firmBoardMinValue ?? 5000;
  const list = [];
  for (const p of g.players.values()) {
    if (p.rival || p.banned || pf.holders[p.id]) continue;
    const q = p.positions?.[pf.symbol]?.qty ?? 0;
    if (q > 0 && q * s.last >= min) list.push({ pid: p.id, name: p.name, qty: q, pct: q / s.shares });
  }
  // Beteiligung einer anderen Spielerfirma (Teilangebot, firmleague.js): ihr Vorstand bekommt einen Sitz für das Paket
  for (const x of F.league?.holdersIn?.(pf.id) ?? []) {
    if (x.rival || pf.holders[x.pid]) continue;
    const had = list.find((y) => y.pid === x.pid);
    if (had) { had.qty += x.qty; had.pct += x.pct; had.firm = x.firm; } else list.push({ pid: x.pid, name: x.name, qty: x.qty, pct: x.pct, firm: x.firm });
  }
  const out = list.sort((a, b) => b.qty - a.qty).slice(0, R.BOARD_SEATS);
  // Gegenkandidat, den die Hauptversammlung gewählt hat (agmsocial.js): fester Sitz für diese und die nächste Saison,
  // solange er Aktionär bleibt; er ersetzt den kleinsten Sitz
  const seat = pf.agmSeat;
  const sp = seat && seat.until >= (g.season?.n ?? 0) ? g.players.get(seat.pid) : null;
  if (sp && !sp.banned && !pf.holders[sp.id] && !out.some((y) => y.pid === sp.id)) {
    const q = sp.positions?.[pf.symbol]?.qty ?? 0;
    if (q > 0) { if (out.length >= R.BOARD_SEATS) out.pop(); out.push({ pid: sp.id, name: sp.name, qty: q, pct: q / s.shares, elected: true }); }
  }
  return out;
}
/** Muss der Aufsichtsrat zustimmen? Legt den Antrag an und liefert true (dann wartet die Maßnahme) */
export function boardGate(F, pf, kind, params, p) {
  const m = boardMembers(F, pf);
  if (!m.length) {
    // Paket 5: Aufsichtsrat aus Mitgliedern der Firma (firmgov.arSeats) – genehmigt wie bisher sofort, steht aber im Protokoll
    if (pf.ar && F.cfg.firmBoardNpc !== false && C.on(F)) {
      pf.boardLog = [{ day: F.g.day, kind, text: boardText(kind, params), ok: true, yes: R.AR_SEATS, no: 0, npc: true }, ...(pf.boardLog ?? [])].slice(0, 6);
      F.logDecision(pf, { kind: 'board', text: `Aufsichtsrat genehmigt: ${R.BOARD_ITEMS[kind]} (${boardText(kind, params)})` });
    }
    return false;
  }
  if (pf.boardReq) throw new Error('Dem Aufsichtsrat liegt schon ein Antrag vor – erst nach dessen Entscheidung');
  const g = F.g;
  pf.boardReq = { id: uid(3), kind, params, day: g.day, due: g.day + R.BOARD_DAYS, seats: m.map((x) => x.pid), votes: {} };
  for (const x of m) g.notify(x.pid, { kind: 'firm', title: `Aufsichtsrat ${pf.name}: ${R.BOARD_ITEMS[kind]}`, text: `Der Vorstand beantragt: ${boardText(kind, params)}. Zustimmen oder ablehnen bis Handelstag ${pf.boardReq.due} (ohne Mehrheit dagegen gilt es als genehmigt).`, action: { view: 'gruender' } });
  F.logDecision(pf, { kind: 'board', text: `Antrag an den Aufsichtsrat: ${R.BOARD_ITEMS[kind]} (${boardText(kind, params)})` });
  F.tell(pf, 'Antrag beim Aufsichtsrat', `${R.BOARD_ITEMS[kind]}: Der Aufsichtsrat (${m.map((x) => x.name).join(', ')}) entscheidet bis Handelstag ${pf.boardReq.due}.`);
  F.touch();
  return true;
}
function boardText(kind, x) {
  if (kind === 'project') return `Großprojekt, Budget ${R.PROJ_BUDGET[x.budget]?.label ?? x.budget}`;
  if (kind === 'bond') return `Anleihe über ${fmt(x.face)} €, ${x.term} Jahre`;
  if (kind === 'jv') return `Joint Venture mit ${x.to} (${pctS(Number(x.share))} Anteil)`;
  if (kind === 'site') return `Standort ${R.REGIONS[x.open]?.label ?? x.open}`;
  return kind;
}
function boardVote(F, p, o) {
  const pf = F.bySymbol(String(o.symbol ?? ''));
  const r = pf?.boardReq;
  if (!r) throw new Error('Kein offener Antrag');
  if (!r.seats.includes(p.id)) throw new Error('Nur Mitglieder des Aufsichtsrats stimmen ab');
  r.votes[p.id] = o.yes === true || o.yes === 'true' || o.yes === 1;
  boardCheck(F, pf, false);
  F.touch();
  return { ok: true, firmInfo: F.publicInfo(pf.symbol) };
}
function boardCheck(F, pf, due) {
  const r = pf.boardReq;
  if (!r) return;
  const yes = Object.values(r.votes).filter(Boolean).length, no = Object.values(r.votes).filter((v) => !v).length;
  const half = r.seats.length / 2;
  let ok = null;
  if (yes > half) ok = true; else if (no > half) ok = false; else if (due) ok = !(no > yes);
  if (ok === null) return;
  pf.boardReq = null;
  pf.boardLog = [{ day: F.g.day, kind: r.kind, text: boardText(r.kind, r.params), ok, yes, no }, ...(pf.boardLog ?? [])].slice(0, 6);
  F.logDecision(pf, { kind: 'board', text: `Aufsichtsrat ${ok ? 'genehmigt' : 'lehnt ab'}: ${R.BOARD_ITEMS[r.kind]} (${yes} dafür, ${no} dagegen)` });
  F.tell(pf, `Aufsichtsrat: ${ok ? 'genehmigt' : 'abgelehnt'}`, `${R.BOARD_ITEMS[r.kind]}: ${boardText(r.kind, r.params)}.`);
  if (ok) { try { F.boardExec(pf, r); } catch (e) { F.tell(pf, 'Maßnahme nicht möglich', e.message); } }
}

// ====================================================================== Takt und Ansichten
/** täglich (firm.js newDay, nach allen Firmen) */
export function dayAll(F) {
  const g = F.g;
  if (!C.on(F)) return;
  for (const pf of F.active()) {
    ensure(pf);
    try {
      if (pf.status === 'listed') bondDay(F, pf);
      if (pf.boardReq && g.day >= pf.boardReq.due) boardCheck(F, pf, true);
      pf.jvIn = pf.jvIn.filter((x) => g.day - x.day <= 5);
    } catch (e) { console.warn('[firma/markt]', pf.id, e.message); }
  }
  const T = tenderState(F);
  for (const t of T.open.filter((x) => g.day >= x.due)) award(F, t);
  if (F.cfg.firmTenders !== false && F.active().some((x) => x.status !== 'ipo')) {
    const every = Math.max(5, Math.round(F.cfg.firmTenderEvery ?? F.cfg.quarterDays ?? 21));
    if (!T.next) T.next = g.day + Math.round(every * rnd(0.3, 1));
    if (g.day >= T.next && T.open.length < 3) { openTender(F); T.next = g.day + Math.round(every * rnd(0.7, 1.3)); }
  }
}
/** nach jedem Quartalsbericht */
export function quarter(F, pf, s) {
  try { quarterPreDiv(F, pf, s); } catch (e) { console.warn('[firma/ausschüttung]', e.message); }
  if (!C.on(F)) return;
  ensure(pf);
  quarterSubsidy(F, pf, s);
  quarterContracts(F, pf, s);
  quarterSupply(F, pf, s);
}
export function shiftDays(F, d) {
  for (const pf of F.list) {
    ensure(pf);
    for (const x of [...pf.subsHist, ...pf.contracts, ...(pf.contractsDone ?? []), ...pf.jvIn, ...pf.supply, ...(pf.boardLog ?? [])]) if (Number.isFinite(x.day)) x.day += d;
    if (pf.subsidy) pf.subsidy.day += d;
    for (const b of pf.bonds) { b.issueDay += d; b.matDay += d; b.lastCoupon += d; }
    if (pf.boardReq) { pf.boardReq.day += d; pf.boardReq.due += d; }
  }
  const T = tenderState(F);
  for (const t of [...T.open, ...T.done]) { t.day += d; t.due += d; if (Number.isFinite(t.awarded)) t.awarded += d; }
  if (T.next) T.next += d;
}
/** öffentliche Ausschreibungen */
export function tendersView(F, pf = null) {
  const T = tenderState(F);
  const row = (t) => ({ id: t.id, title: t.title, sector: t.sector, sectorName: SECTORS[t.sector]?.name ?? t.sector, volume: t.volume, day: t.day, due: t.due, status: t.status, winner: t.winner ?? null,
    bids: t.status === 'done' ? t.bids.map((b) => ({ name: b.name, m: b.m, score: b.score, out: b.out ?? null, player: !!b.firm })) : t.bids.length, mine: pf ? t.bids.find((b) => b.firm === pf.id)?.m ?? null : null });
  return { open: T.open.map(row), done: T.done.slice(0, 6).map(row) };
}
export function view(F, pf, p) {
  ensure(pf);
  const g = F.g;
  const s = F.stockOf(pf);
  const E = C.qE(s);
  return {
    subsidy: pf.subsidy ? { ...pf.subsidy, label: R.SUBSIDIES[pf.subsidy.id]?.label, cond: R.SUBSIDIES[pf.subsidy.id]?.cond, ok: condOk(pf, pf.subsidy.id), left: pf.subsidy.until - pf.reports } : null,
    subsHist: pf.subsHist.slice(0, 6),
    programs: Object.entries(R.SUBSIDIES).map(([id, P]) => ({ id, label: P.label, cond: P.cond, quarters: P.quarters, amount: Math.round(Math.min(P.amount * E, (F.cfg.firmSubsidyMax ?? 2000) * pf.scale)), ok: condOk(pf, id), had: pf.subsHist.some((x) => x.id === id) })),
    lobbyBlock: lobbiedRecently(F, pf), subsOn: F.cfg.firmSubsidies !== false,
    tenders: tendersView(F, pf), contracts: pf.contracts, contractsDone: pf.contractsDone ?? [],
    bonds: pf.bonds.map((b) => ({ id: b.id, name: b.name, face: b.face, coupon: b.coupon, term: b.term, matDay: b.matDay, status: b.status, held: bondHeld(b), holders: Object.values(b.holders).map((h) => ({ name: h.name, face: h.face })), ...(b.status === 'live' ? bondPrice(F, pf, b) : {}) })),
    bondMax: Math.max(0, Math.floor((Math.max(0, s?.fund?.bs?.eq ?? 0) / pf.scale) * (F.cfg.firmBondMaxPct ?? 20) / 100) - pf.bonds.filter((b) => b.status === 'live').reduce((a, b) => a + b.face, 0)),
    bondQuote: pf.status === 'listed' && s?.fund ? Object.fromEntries(R.BOND_TERMS.map((t) => [t, R.bondCoupon((g.assets?.yieldAtT?.(t) ?? 3) + spreadPp(s.fund.cr.n) - R.keyCoupon(pf), 0)])) : null,
    bondsOn: F.cfg.firmBonds !== false,
    jvIn: pf.jvIn.map((x) => ({ id: x.id, kind: x.kind, fromName: x.fromName, params: x.params, day: x.day })),
    supply: pf.supply, partnersOn: F.cfg.firmPartners !== false,
    partners: F.active().filter((q) => q !== pf && q.owner !== pf.owner && q.status !== 'ipo').map((q) => ({ symbol: q.symbol, name: q.name, sector: q.sector, sectorName: SECTORS[q.sector]?.name ?? q.sector })),
    competition: competition(F, pf), warOk: pf.lastWar == null || pf.reports - pf.lastWar >= R.PRICEWAR.gapQ, warCost: Math.round(R.PRICEWAR.cost * E),
    board: boardMembers(F, pf).map((x) => ({ name: x.name, pct: x.pct })), boardReq: pf.boardReq ? { kind: pf.boardReq.kind, label: R.BOARD_ITEMS[pf.boardReq.kind], text: boardText(pf.boardReq.kind, pf.boardReq.params), due: pf.boardReq.due, votes: Object.keys(pf.boardReq.votes).length, seats: pf.boardReq.seats.length } : null,
    boardLog: pf.boardLog ?? [], boardMin: F.cfg.firmBoardMinValue ?? 5000,
  };
}
export function publicView(F, pf, p = null) {
  ensure(pf);
  const r = pf.boardReq;
  return {
    bonds: pf.bonds.map((b) => ({ id: b.id, name: b.name, coupon: b.coupon, face: b.face, matDay: b.matDay, status: b.status, recovery: b.recovery ?? null })),
    contracts: pf.contracts.map((c) => ({ title: c.title, volume: c.volume, left: c.left })), subsidy: pf.subsidy ? R.SUBSIDIES[pf.subsidy.id]?.label : null,
    supply: pf.supply.map((c) => ({ partner: c.partnerName, role: c.role, left: c.left })), board: boardMembers(F, pf).map((x) => ({ name: x.name, pct: x.pct })),
    boardReq: r ? { label: R.BOARD_ITEMS[r.kind], text: boardText(r.kind, r.params), due: r.due, mySeat: !!p && r.seats.includes(p.id), myVote: p ? r.votes[p.id] ?? null : null } : null,
    boardLog: (pf.boardLog ?? []).slice(0, 4), wars: pf.wars ?? 0,
  };
}
/** Fehlerkorrektur der Spielleitung: laufende Förderung (Geld geht zurück an den Staat) und Rückforderungen (Geld zurück an die Firma) */
export function undoItems(pf) {
  ensure(pf);
  const out = [];
  if (pf.subsidy) out.push({ kind: 'subsidy', id: pf.subsidy.id, label: `Förderung ${R.SUBSIDIES[pf.subsidy.id]?.label ?? pf.subsidy.id} (läuft, Tag ${pf.subsidy.day}) – Betrag geht zurück an den Staat`, amount: -pf.subsidy.amount });
  pf.subsHist.forEach((x, i) => { if (x.how === 'zurückgefordert') out.push({ kind: 'clawback', id: String(i), label: `Rückforderung ${R.SUBSIDIES[x.id]?.label ?? x.id} (Tag ${x.day})`, amount: Math.round(x.amount * R.SUB_CLAWBACK) }); });
  return out;
}
/** Spielleitung: Förderung bzw. Rückforderung zurücknehmen; die Firma kann das Programm danach neu beantragen */
export function adminUndo(F, pf, kind, id) {
  ensure(pf);
  const g = F.g;
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  const gov = (real) => { try { govOneOff(g, real); } catch (e) { console.warn('[firma/förderung]', e.message); } };
  if (kind === 'subsidy') {
    const x = pf.subsidy;
    if (!x || x.id !== String(id)) throw new Error('Diese Förderung läuft nicht (mehr)');
    const P = R.SUBSIDIES[x.id];
    C.mut(F, pf, s, () => C.book(F, pf, s, -x.amount), 'foerderung');
    gov(-x.amount);
    pf.subsidy = null;
    if (F.subsSeason?.season === g.season.n && (x.season ?? g.season.n) === g.season.n) F.subsSeason.n = Math.max(0, F.subsSeason.n - 1);
    F.logDecision(pf, { kind: 'subsidy', text: `Spielleitung: Förderung ${P?.label ?? x.id} zurückgenommen (Fehlerkorrektur), ${mio(x.amount)} zurück an den Staat` });
    F.tell(pf, 'Förderung zurückgenommen', `Die Spielleitung hat die Förderung „${P?.label ?? x.id}“ wegen eines Fehlers zurückgenommen; die ${mio(x.amount)} gehen zurück an das Ministerium. Du kannst das Programm neu beantragen.`);
    F.touch();
    return { kind, label: `Förderung ${P?.label ?? x.id}`, refund: -x.amount };
  }
  if (kind === 'clawback') {
    const i = Number(id);
    const x = pf.subsHist[i];
    if (!x || x.how !== 'zurückgefordert') throw new Error('Diese Rückforderung gibt es nicht (mehr)');
    const P = R.SUBSIDIES[x.id];
    const back = x.amount * R.SUB_CLAWBACK;
    C.mut(F, pf, s, () => C.book(F, pf, s, back), 'foerderung');
    pf.rep = clamp((pf.rep ?? 60) + 10, 0, 100);
    pf.subsHist.splice(i, 1);   // Programm wieder frei
    F.logDecision(pf, { kind: 'subsidy', text: `Spielleitung: Rückforderung ${P?.label ?? x.id} zurückgenommen (Fehlerkorrektur), ${mio(back)} erstattet` });
    F.tell(pf, 'Rückforderung zurückgenommen', `Die Spielleitung hat die Rückforderung zum Programm „${P?.label ?? x.id}“ wegen eines Fehlers zurückgenommen und ${mio(back)} erstattet. Das Programm kann neu beantragt werden.`);
    F.touch();
    return { kind, label: `Rückforderung ${P?.label ?? x.id}`, refund: Math.round(back) };
  }
  throw new Error('Unbekannte Art');
}
export function adminRow(pf) {
  ensure(pf);
  return { bonds: pf.bonds.filter((b) => b.status === 'live').reduce((a, b) => a + b.face, 0), subsidy: pf.subsidy ? (R.SUBSIDIES[pf.subsidy.id]?.label ?? pf.subsidy.id) : null, contracts: pf.contracts.length, supply: pf.supply.length, jv: pf.projects?.filter((x) => x.jv).length ?? 0 };
}
