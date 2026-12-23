// Spielerfirmen, Tiefe: Kauf kleiner Firmen. Eine notierte Spielerfirma übernimmt ein Startup (Spieler oder Rivale) oder
// eine kleine Computerfirma (Small Cap unter einer Schwelle) derselben oder einer benachbarten Branche.
//
// Ablauf
//  – Startup: Angebot (Aufschlag auf den fairen Wert, wie beim Börsengang bewertet) → der Gründer nimmt an oder lehnt ab
//    (Rivalen: ab ihrem Mindestaufschlag, firmbot.askPremium) → Prüfung durch die Börsenaufsicht (Spielleitung kann stoppen) → Vollzug: die Inhaber
//    erhalten Bargeld, das Startup endet als „übernommen“.
//  – Computerfirma: Übernahmeangebot über corporate.js (o.firmBuy): Andienen wie bei jedem Angebot, Annahme durch die
//    Aktionäre (Chance nach Aufschlag), danach nimmt die Börse die Aktie zum Angebotspreis vom Markt – alle Aktionäre
//    erhalten Bargeld.
//  – Aufsicht: Preisband gegen den fairen Wert, zwischen Freunden/Clan höchstens 10 % Aufschlag, vom selben Anschluss
//    verboten (Befund für die Spielleitung, wie bei Partnerverträgen). Höchstens ein Kauf je Saison.
//  – Finanzierung aus Firmenkasse und Kredit: Bonität mindestens BB−, Verschuldung danach gedeckelt, Kaufpreis gedeckelt.
//  – Zusammenlegung: Gewinn, Bilanz, Mitarbeiter, Standorte, Produkte und freie Schlüsselstellen gehen über. Der Wert der
//    Käuferin ändert sich um fairen Wert minus Kaufpreis minus Integrationskosten; Synergien (Zufall) wirken über zwei
//    Quartale. So ist ein Kauf kein Geldautomat und zwischen Mitspielern keine Vermögensverschiebung.
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as D from './firmdepth.js';
import * as M from './firmmodel.js';
import { SECTORS } from './world.js';
import { RATINGS } from './ratings.js';
import { metrics } from './credit.js';
import { clamp, fmt, r2, rnd, uid } from './util.js';
import * as A from './firmai.js';   // Börsenzeitung: Artikel zum Zukauf
import * as EXT from './firmplus.js';   // [Paket Strategie] Zukauf als Tochter (firmsubs.js)
import * as ACC from './firmacc.js';   // Hauptbuch (Stufe 2): Zusammenlegung bucht Kasse und Schulden der Zielfirma

const PAPER = 'Börsenzeitung';
const N_MIN = RATINGS.indexOf('BB-');
const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export function on(F) { return C.on(F) && F.cfg.firmBuy !== false; }
function lim(F) {
  const c = F.cfg;
  return { maxMcap: (c.firmBuyMaxMcap ?? 800) * 1e6, maxPct: (c.firmBuyMaxPct ?? 100) / 100, maxLev: c.firmBuyMaxLev ?? 3.5, perSeason: c.firmBuyPerSeason ?? 1, review: Math.max(0, Math.round(c.firmBuyReviewDays ?? 2)) };
}
function ensure(pf) { pf.buysDone ??= []; return pf; }
function usedSeason(F, pf) { const n = F.g.season?.n ?? 1; return (pf.buysDone ?? []).filter((x) => x.season === n).length; }
function sectorOk(pf, sector) { return sector === pf.sector || M.neighbors(pf.sector).includes(sector); }
function busy(F, sym) {
  const g = F.g;
  const s = g.stocks.get(sym);
  return (g.corp?.offers ?? []).some((o) => o.target === sym || o.bidder === sym) || !!g.merger?.dealOf?.(sym) || !!g.spinoff?.badge?.(sym) || !!(s?.control && g.day <= s.control.untilDay);
}

// ====================================================================== Ziele und Preise
/** Ziel nach Kürzel: Startup einer anderen Spielerfirma oder kleine Computerfirma */
function targetOf(F, pf, sym) {
  const g = F.g;
  const t = String(sym ?? '').trim().toUpperCase();
  const q = F.active().find((x) => x.symbol === t && x.status === 'startup');
  if (q) {
    if (q === pf || q.owner === pf.owner) throw new Error('Die eigene Firma lässt sich nicht kaufen');
    const qs = F.stockOf(q);
    const v = F.valuation(q);
    if (!qs?.fund || !v) throw new Error('Firma nicht gefunden');
    return { kind: 'startup', q, stock: qs, symbol: q.symbol, name: q.name, sector: q.sector, shares: qs.shares, base: Math.max(0.01, v.fv), fairPs: Math.max(0.01, v.fv), fair: v.value };
  }
  const s = g.stocks.get(t);
  if (!s || s.kind !== 'stock') throw new Error('Unbekannte Firma');
  if (s.firm) throw new Error('Notierte Spielerfirmen lassen sich so nicht kaufen (Übernahme und Fusion laufen über die Börse)');
  if (s.delisted || s.allDay) throw new Error('Diese Aktie wird nicht mehr gehandelt');
  return { kind: 'ai', stock: s, symbol: s.symbol, name: s.name, sector: s.sector, shares: s.shares, base: s.last, fairPs: s.fv > 0 ? s.fv : s.last, fair: (s.fv > 0 ? s.fv : s.last) * s.shares };
}
/** Prüfungen der Zielfirma (Branche, Größe, laufende Vorgänge) – leere Liste = in Ordnung */
function targetWhy(F, pf, x) {
  const why = [];
  const L = lim(F);
  if (!sectorOk(pf, x.sector)) why.push(`Nur dieselbe oder eine benachbarte Branche (${SECTORS[x.sector]?.name ?? x.sector} passt nicht)`);
  if (x.kind === 'ai') {
    const mcap = x.stock.last * x.shares;
    if (mcap > L.maxMcap) why.push(`Börsenwert über ${mio(L.maxMcap)} – zu groß für einen Zukauf`);
    if (busy(F, x.symbol)) why.push('Steckt bereits in einer Übernahme, Fusion oder Abspaltung');
    if (x.stock.ipo && F.g.day - (x.stock.ipo.day ?? 0) < F.cfg.quarterDays) why.push('Frisch an der Börse – erst nach einem Quartal');
  } else if (x.q.buyIn) why.push('Für diese Firma liegt schon ein Angebot vor');
  return why;
}
/** Finanzierung: Bonität, Kaufpreis gegen den eigenen Wert, Verschuldung danach */
function financeWhy(F, pf, s, total, x) {
  const L = lim(F);
  const why = [];
  const f = s.fund;
  if ((f?.cr?.n ?? 99) > N_MIN) why.push(`Bonität zu schwach (Note ${RATINGS[f?.cr?.n] ?? '–'}, nötig mindestens BB−)`);
  const V = C.valueOf(pf, s);
  // Buchhaltung Stufe 5: Kaufpreis gegen eigenen Wert plus Kreditrahmen (Verschuldungsziel, mindestens „mittel“, abzüglich
  // heutiger Nettoschulden) – die Verschuldung danach prüft die nächste Regel
  const room = Math.max(0, Number(F.accCreditRoom?.(pf, s)) || 0);
  if (total > L.maxPct * V + room) why.push(`Kaufpreis ${mio(total)} – höchstens ${pctS(L.maxPct)} des eigenen Werts (${mio(L.maxPct * V)})${room > 0 ? ` plus Kreditrahmen (${mio(room)})` : ''}`);
  if (f?.bs && !f.bs.bank) {
    const m = metrics(s);
    const tb = x.stock.fund?.bs;
    let te = 0;
    try { te = tb && !tb.bank ? metrics(x.stock).ebitda : 0; } catch { te = 0; }
    const lev = (m.nd + total + (tb?.nd ?? 0)) / Math.max(1, m.ebitda + Math.max(0, te));
    if (lev > L.maxLev) why.push(`Verschuldung danach ${lev.toLocaleString('de-DE', { maximumFractionDigits: 1 })}-faches EBITDA – höchstens ${String(L.maxLev).replace('.', ',')}`);
  }
  return why;
}
/** Preis je Aktie und Prüfung des Preisbands (Aufsicht) */
function priceOf(F, pf, x, prem) {
  if (!R.BUY.prems.includes(prem)) throw new Error('Aufschlag: 0 bis 50 % in Zehnerschritten');
  if (x.kind === 'ai' && prem < R.BUY.aiMin) throw new Error(`Für eine Computerfirma mindestens ${pctS(R.BUY.aiMin)} Aufschlag auf den Kurs – sonst dient niemand an`);
  const price = r2(x.base * (1 + prem));
  // Preisband gegen den fairen Wert: höchstens größter Aufschlag über dem fairen Wert
  if (price > x.fairPs * (1 + R.BUY.prems.at(-1)) + 1e-9) throw new Error('Börsenaufsicht: Der Preis liegt zu weit über dem fairen Wert');
  return price;
}

// ====================================================================== Aktionen
/** Spieleraktion: op offer | accept | decline | cancel */
export function buy(F, p, o = {}) {
  const op = String(o.op ?? 'offer');
  if (op === 'accept' || op === 'decline') return respond(F, p, op);
  const pf = F.founderFirm(p);
  ensure(pf);
  if (!on(F)) throw new Error('Firmenkäufe sind derzeit abgeschaltet');
  if (op === 'cancel') return cancelOwn(F, p, pf);
  if (op !== 'offer') throw new Error('Unbekannte Aktion');
  if (pf.status !== 'listed') throw new Error('Zukaufen kann nur eine Firma an der Börse');
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  C.ensure(pf); D.ensure(pf, F);
  if (pf.buy) throw new Error('Es läuft schon ein Kaufangebot');
  const L = lim(F);
  if (usedSeason(F, pf) >= L.perSeason) throw new Error(`Höchstens ${L.perSeason} Kauf je Saison`);
  const g = F.g;
  const x = targetOf(F, pf, o.target);
  const tw = targetWhy(F, pf, x);
  if (tw.length) throw new Error(tw[0]);
  const prem = Number(o.prem);
  if (x.kind === 'startup') {
    const near = D.closeTo(F, pf, x.q);
    if (near.ip) {
      g.findings?.([{ owner: pf.owner, kind: 'multiaccount', detail: `Kaufangebot ${pf.name} → ${x.q.name} vom selben Anschluss` }]);
      throw new Error('Börsenaufsicht: Käufe zwischen Konten vom selben Anschluss sind nicht erlaubt');
    }
    if (near.near && prem > R.BUY.friendMax + 1e-9) throw new Error(`Börsenaufsicht: Zwischen Freunden und Clan-Mitgliedern höchstens ${pctS(R.BUY.friendMax)} Aufschlag (keine Fantasiepreise)`);
    x.near = near.near;
  }
  const price = priceOf(F, pf, x, prem);
  const total = price * x.shares;
  const fw = financeWhy(F, pf, s, total, x);
  if (fw.length) throw new Error(fw[0]);
  const base = { id: uid(3), kind: x.kind, target: x.symbol, targetId: x.q?.id ?? null, name: x.name, sector: x.sector, prem, price, total: Math.round(total), fair: Math.round(x.fair), day: g.day, near: !!x.near,
    asSub: o.asSub === true && EXT.SUBS.on(F) };   // [Paket Strategie] als Tochter weiterführen statt integrieren
  if (x.kind === 'startup') {
    pf.buy = { ...base, status: 'angebot', due: g.day + R.BUY.days };
    x.q.buyIn = { id: base.id, from: pf.id, fromName: pf.name, symbol: pf.symbol, prem, price, total: base.total, fair: base.fair, due: pf.buy.due, day: g.day };
    F.tell(x.q, `Kaufangebot von ${pf.name}`, `${pf.name} bietet ${mio(total)} für die ganze Firma (${fmt(price)} € je Aktie, ${pctS(prem)} über dem fairen Wert). Antwort bis Handelstag ${pf.buy.due} unter „Finanzen → Kasse & Finanzierung“, Abschnitt „Zukäufe“.`);
  } else {
    const days = Math.max(2, Math.round((F.cfg.quarterDays ?? 21) * 0.4));
    const t = x.stock;
    const off = { id: uid(3), target: t.symbol, bidder: pf.symbol, price, premium: r2(price / t.last - 1), p: R.buyAcceptP(prem), startDay: g.day, endDay: g.day + days, sameSector: t.sector === pf.sector, tenders: {}, announcedAt: Date.now(), accept: 0.5, firmBuy: pf.id };
    g.econ.revalue(() => { g.corp.offers.push(off); });
    pf.buy = { ...base, status: 'aktionaere', offerId: off.id, due: off.endDay, p: off.p };
    g.addNews({ id: `firmbuy-${off.id}`, title: `Übernahmeangebot: Die Spielerfirma ${pf.name} bietet ${fmt(price)} € je Aktie für ${t.name} (Aufschlag ${pctS(off.premium)}). Annahmefrist ${days} Handelstage, Prüfung durch die Börsenaufsicht.`, source: PAPER, real: false, sentiment: 0.5, sectors: [t.sector], symbol: t.symbol, affected: [t.symbol, pf.symbol], kind: 'takeover', ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'takeover', title: `Übernahmeangebot für ${t.name}: ${fmt(price)} € je Aktie` });
    for (const pl of g.players.values()) if ((pl.positions?.[t.symbol]?.qty ?? 0) > 0) g.notify(pl.id, { kind: 'corporate', title: `Übernahmeangebot für ${t.symbol}`, text: `${pf.name} bietet ${fmt(price)} € je Aktie. Du kannst deine Aktien in der Unternehmensansicht andienen; bei Erfolg nimmt die Börse die Aktie zum Angebotspreis vom Markt.`, action: { symbol: t.symbol } });
  }
  F.logDecision(pf, { kind: 'buy', text: `Kaufangebot für ${x.name}: ${mio(total)} (${pctS(prem)} Aufschlag)` });
  F.adminNote(`${pf.name} bietet ${mio(total)} für ${x.name} (${x.kind === 'ai' ? 'Computerfirma' : 'nicht notiert'}, ${pctS(prem)} Aufschlag${x.near ? ', Freunde/Clan' : ''})`, pf.id);
  F.touch();
  return F.view(p);
}
/** Gründer des Startups antwortet */
function respond(F, p, op) {
  const q = F.founderFirm(p);
  if (!q.buyIn) throw new Error('Es liegt kein Kaufangebot vor');
  answer(F, q, op === 'accept');
  return F.view(p);
}
/** Antwort auf ein Kaufangebot (auch Rivalen und Simulation) */
export function answer(F, q, yes) {
  const g = F.g;
  const inc = q.buyIn;
  const pf = F.get(inc.from);
  q.buyIn = null;
  if (!pf || pf.buy?.id !== inc.id) { F.touch(); return false; }
  if (!yes) {
    pf.buy = null;
    F.tell(pf, `${q.name} lehnt ab`, 'Das Kaufangebot wurde abgelehnt.');
    F.logDecision(q, { kind: 'buy', text: `Kaufangebot von ${pf.name} abgelehnt` });
    F.touch();
    return false;
  }
  const L = lim(F);
  pf.buy.status = 'pruefung';
  pf.buy.due = g.day + L.review;
  q.buyAgreed = { id: inc.id, from: pf.id };
  F.tell(pf, `${q.name} nimmt an`, `Die Börsenaufsicht prüft den Kauf bis Handelstag ${pf.buy.due}; danach wird er vollzogen.`);
  F.logDecision(q, { kind: 'buy', text: `Kaufangebot von ${pf.name} angenommen (${mio(inc.total)})` });
  g.addNews({ id: `firmbuy-${inc.id}`, title: `${pf.name} will die nicht notierte ${q.name} übernehmen (${mio(inc.total)}) – die Börsenaufsicht prüft`, source: PAPER, real: false, sentiment: 0.1, sectors: [q.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
  F.adminNote(`Firmenkauf zur Prüfung: ${pf.name} → ${q.name} (${mio(inc.total)})${pf.buy.near ? ' – Freunde/Clan' : ''}`, pf.id);
  F.touch();
  return true;
}
function cancelOwn(F, p, pf) {
  if (!pf.buy) throw new Error('Es läuft kein Kaufangebot');
  stop(F, pf, 'Der Käufer hat das Angebot zurückgezogen');
  return F.view(p);
}
/** Vorgang beenden (Rückzug, Aufsicht, Fristablauf, Firmenende) */
function stop(F, pf, why) {
  const g = F.g;
  const b = pf.buy;
  if (!b) return;
  pf.buy = null;
  if (b.kind === 'ai') {
    const o = (g.corp?.offers ?? []).find((x) => x.id === b.offerId);
    if (o) {
      g.econ.revalue(() => { g.corp.offers = g.corp.offers.filter((x) => x !== o); });
      for (const pid of Object.keys(o.tenders ?? {})) g.notify(pid, { kind: 'corporate', title: `Angebot für ${o.target} entfällt`, text: `${why}. Deine Aktien bleiben im Depot.`, action: { symbol: o.target } });
      g.addNews({ id: `firmbuy-stop-${o.id}`, title: `Übernahmeangebot der ${pf.name} für ${b.name} entfällt: ${why}`, source: PAPER, real: false, sentiment: -0.3, sectors: [b.sector], symbol: o.target, affected: [o.target, pf.symbol], kind: 'takeover', ts: Date.now() }, false);
    }
  }
  else {
    const q = F.get(b.targetId);
    if (q) { if (q.buyIn?.id === b.id) q.buyIn = null; if (q.buyAgreed?.id === b.id) q.buyAgreed = null; F.tell(q, `Kaufangebot von ${pf.name} entfällt`, `${why}.`); }
  }
  F.tell(pf, `Kauf von ${b.name} entfällt`, `${why}.`);
  F.logDecision(pf, { kind: 'buy', text: `Kauf von ${b.name} entfällt: ${why}` });
  F.touch();
}
/** Spielleitung: laufenden Kauf stoppen */
export function adminStop(F, id) {
  const pf = F.get(id);
  if (!pf?.buy) throw new Error('Für diese Firma läuft kein Kauf');
  const name = pf.buy.name;
  stop(F, pf, 'Die Börsenaufsicht hat den Kauf gestoppt');
  return { ok: true, label: `Kauf ${pf.name} → ${name}` };
}

// ====================================================================== Vollzug
/** corporate.js: Entscheidung über ein Übernahmeangebot einer Spielerfirma (vor der Auszahlung der Andienungen) */
export function settle(F, o) {
  const pf = F.get(o.firmBuy);
  if (!pf || pf.status !== 'listed' || pf.buy?.offerId !== o.id) return { ok: false, reason: 'Der Bieter ist nicht mehr handlungsfähig' };
  const s = F.stockOf(pf);
  const t = F.g.stocks.get(o.target);
  if (!s?.fund || !t || t.delisted) { pf.buy = null; return { ok: false, reason: 'Das Ziel wird nicht mehr gehandelt' }; }
  const fw = financeWhy(F, pf, s, o.price * t.shares, { stock: t });
  if (fw.length) { pf.buy = null; F.tell(pf, `Kauf von ${t.name} gescheitert`, `Finanzierung nicht mehr gesichert: ${fw[0]}.`); return { ok: false, reason: `Die Finanzierung des Bieters steht nicht mehr (${fw[0]})` }; }
  if (Math.random() >= o.p) { pf.buy = null; F.tell(pf, `Kauf von ${t.name} gescheitert`, 'Zu wenige Aktionäre haben das Angebot angenommen.'); return { ok: false, reason: 'Mindestannahmeschwelle verfehlt' }; }
  return { ok: true, reason: '' };
}
/** corporate.js: Angebot angenommen – Zusammenlegung, danach nimmt die Börse die Aktie zum Angebotspreis vom Markt */
export function done(F, o) {
  const g = F.g;
  const pf = F.get(o.firmBuy);
  const s = pf ? F.stockOf(pf) : null;
  const t = g.stocks.get(o.target);
  if (!pf || !s?.fund || !t) return;
  const tb = t.fund?.bs;
  integrate(F, pf, s, { name: t.name, stock: t, price: o.price, total: o.price * t.shares, fair: (t.fv > 0 ? t.fv : t.last) * t.shares, E: Math.max(0, t.fund?.consensus ?? 0) * t.shares, eq: tb?.eq ?? 0, nd: tb?.nd ?? 0, cash: tb?.cash ?? 0, employees: t.employees ?? 0, sector: t.sector, prem: pf.buy?.prem ?? o.premium, kind: 'ai' });
  try { g.delist.delist(t, { reason: 'takeover', price: o.price, by: pf.symbol, byName: pf.name, why: `Übernahme durch die Spielerfirma ${pf.name}` }); } catch (e) { console.warn('[firma/kauf]', e.message); }
}
/** Startup übernehmen (nach Annahme und Prüfung) */
function execStartup(F, pf) {
  const b = pf.buy;
  const q = F.get(b.targetId);
  if (!q || q.status !== 'startup' || q.buyAgreed?.id !== b.id) { stop(F, pf, 'Die Firma steht nicht mehr zum Verkauf'); return; }
  const s = F.stockOf(pf), qs = F.stockOf(q);
  if (!s?.fund || !qs?.fund || pf.status !== 'listed') { stop(F, pf, 'Der Käufer ist nicht mehr an der Börse'); return; }
  const total = b.price * qs.shares;
  const fw = financeWhy(F, pf, s, total, { stock: qs });
  if (fw.length) { stop(F, pf, `Finanzierung nicht mehr gesichert: ${fw[0]}`); return; }
  const v = F.valuation(q);
  const qb = qs.fund.bs;
  C.ensure(q); D.ensure(q, F);
  integrate(F, pf, s, { name: q.name, stock: qs, price: b.price, total, fair: v?.value ?? total, E: Math.max(0, qs.fund.consensus) * qs.shares, eq: qb.eq, nd: qb.nd, cash: qb.cash ?? 0, employees: qs.employees ?? 0, sector: q.sector, prem: b.prem, kind: 'startup', from: q });
  // Inhaber des Startups: Bargeld zum Kaufpreis (im Maßstab der Beteiligung)
  const pay = {};
  for (const [pid, h] of Object.entries(q.holders)) pay[pid] = (h.shares * b.price) / q.scale;
  q.buyAgreed = null;
  F.end(q, 'uebernahme', { pay, why: `Verkauf an die ${pf.name} (${pctS(b.prem)} über dem fairen Wert)` });
}
/**
 * Zusammenlegung: Kaufpreis über Kasse und Kredit, Bilanz und Gewinn der Zielfirma, Wert danach = vorher + fairer Wert −
 * Kaufpreis (Geschäftswert-Abschlag), Integrationskosten, Synergien über zwei Quartale, Mitarbeiter, Standorte, Produkte.
 */
function integrate(F, pf, s, x) {
  const g = F.g;
  const f = s.fund, b = f.bs;
  const V0 = C.valueOf(pf, s);
  C.mut(F, pf, s, () => {
    if (b && !b.bank) {
      g.credit.onAcquisition(s, x.stock, x.price);           // Kaufpreis: Nettoschulden steigen um den Kaufpreis
      if (!ACC.onIntegrate(F, pf, s, x.cash, x.nd)) {         // Hauptbuch (Stufe 2): Kasse und Schulden der Zielfirma gebucht
        b.cash += Math.max(0, x.cash);
        b.nd += x.nd;                                          // Nettoschulden (bzw. Kasse) der Zielfirma
        b.debt = Math.max(0, b.nd + b.cash);
      }
    } else if (b) b.assets += x.total;
    f.consensus = Math.max(0.01, f.consensus + x.E / Math.max(1, s.shares));
  }, 'zukauf');
  // Bewertung: nur fairer Wert minus Kaufpreis wirkt (kein Gewinn aus unterschiedlichen Bewertungen)
  const V1 = C.valueOf(pf, s);
  const want = Math.max(V0 * 0.3, V0 + x.fair - x.total);
  if (V1 > 0) C.mut(F, pf, s, () => C.level(s, clamp(want / V1 - 1, -0.6, 0.6)), 'zukauf');
  const Eb = C.qE(s);
  const asSub = !!pf.buy?.asSub;   // [Paket Strategie] Tochter: kaum Integrationskosten, keine Synergien, Produkte/Standorte bleiben dort
  const integ = R.BUY.integK * x.E * (asSub ? EXT.SUBS.SUB.integK : 1);
  if (integ > 0) C.mut(F, pf, s, () => C.book(F, pf, s, -integ), 'zukauf');
  const syn = asSub ? 0 : x.sector === pf.sector ? rnd(...R.BUY.synSame) : rnd(...R.BUY.synNear);
  pf.integ = { left: R.BUY.synQ, k: Math.round((syn * x.E / Math.max(1, Eb) / R.BUY.synQ) * 1e6) / 1e6, name: x.name, syn: Math.round(syn * 1000) / 1000 };
  s.employees = Math.round((s.employees ?? 0) + (x.employees ?? 0));
  if (pf.shadow?.def && pf.status !== 'listed') pf.shadow.def.employees = s.employees;
  // Startup: Standorte, Produkte und freie Schlüsselstellen gehen über
  const q = x.from;
  if (q && !asSub) {
    for (const st of q.sites ?? []) if (pf.sites.length < R.SITE_MAX && !pf.sites.some((y) => y.region === st.region)) pf.sites.push({ region: st.region, main: false, day: g.day, cost: 0, from: q.name });
    const k = x.E / Math.max(1, Eb);
    for (const pr of q.products ?? []) pf.products.push({ ...pr, id: uid(3), peak: Math.round(pr.peak * k * 1e4) / 1e4, cur: Math.round((pr.cur ?? 0) * k * 1e6) / 1e6, r0: pf.reports - (q.reports - pr.r0), from: q.name,
      // Startprodukt: Plan-Kurve mit umgerechnet (firmdepth.stepPlan)
      ...(pr.plan ? { off: Math.round((pr.off ?? 0) * k * 1e6) / 1e6, plan: { ...pr.plan, r0: pf.reports - (q.reports - (pr.plan.r0 ?? pr.r0)) } } : {}) });
    while (pf.products.length > R.PROD_MAX) { const old = pf.products.reduce((a, y) => (y.r0 < a.r0 ? y : a), pf.products[0]); pf.products = pf.products.filter((y) => y !== old); pf.prodOld = [{ name: old.name, day: g.day, launched: old.day, how: 'nach dem Zukauf vom Markt genommen', cur: old.cur }, ...(pf.prodOld ?? [])].slice(0, 8); }
    for (const kp of q.keys ?? []) {
      if (R.keyOf(pf, kp.role) || pf.keys.length >= R.KEY_MAX) continue;
      // Wirkung und Gehalt der Person stecken schon im übernommenen Gewinn – nur die Stelle wird besetzt
      pf.keys.push({ ...kp, id: uid(3), applied: 0, fee: 0, poach: null, from: q.name, day: g.day });
    }
    q.keys = [];
  }
  if (asSub) { pf.integ = null; EXT.adopt(F, pf, s, x); if (q) q.keys = []; }   // [Paket Strategie]
  pf.buysDone = [{ day: g.day, season: g.season?.n ?? 1, name: x.name, kind: x.kind, total: Math.round(x.total), prem: x.prem, fair: Math.round(x.fair), syn: asSub ? 0 : pf.integ.syn, ...(asSub ? { sub: true } : {}) }, ...(pf.buysDone ?? [])].slice(0, 8);
  pf.buy = null;
  F.regrow(pf);
  const t = `${pf.name} übernimmt ${x.name} für ${mio(x.total)}${x.prem ? ` (${pctS(x.prem)} Aufschlag)` : ''} – Umsatz, Mitarbeitende${q && !asSub ? ', Standorte und Produkte' : ''} gehen über${asSub ? ' – die Firma bleibt als Tochter eigenständig' : ''}, Integrationskosten ${mio(integ)}`;
  const bn = { id: `firmbuy-done-${pf.id}-${g.day}`, title: t, source: PAPER, real: false, sentiment: 0.1, sectors: [pf.sector], ...(pf.status === 'listed' ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now(), press: { text: `${t}. Die Synergien zeigen sich erst in den nächsten Quartalen; die Analysten rechnen den Aufschlag gegen den fairen Wert von ${mio(x.fair)}.`, by: 'vorlage' } };
  g.addNews(bn, false);
  // Börsenzeitung: das Sprachmodell formuliert den Artikel aus den veröffentlichten Fakten nach (Wirkung wie bisher)
  try { A.paper(F, pf, 'zukauf', { headline: t, ziel: x.name, preis: mio(x.total), fairerWert: mio(x.fair), integration: mio(integ) }, bn); } catch (e) { console.warn('[firma/ki]', e.message); }
  if (pf.status === 'listed') g.chronicle?.add?.(pf.symbol, { kind: 'takeover', title: `Zukauf: ${x.name}`, text: `Kaufpreis ${mio(x.total)}` });
  F.tell(pf, `Zukauf vollzogen: ${x.name}`, asSub ? `Kaufpreis ${mio(x.total)} aus Kasse und Kredit. ${x.name} bleibt als Tochter eigenständig (Wachstum & Berichte, Reiter „Wachstum & Ausland“); Einbindungskosten ${mio(integ)}.` : `Kaufpreis ${mio(x.total)} aus Kasse und Kredit. Integrationskosten ${mio(integ)}; die Synergien wirken über die nächsten ${R.BUY.synQ} Quartale.`);
  F.logDecision(pf, { kind: 'buy', text: `Zukauf vollzogen: ${x.name} (${mio(x.total)})` });
  F.adminNote(`Zukauf vollzogen: ${pf.name} → ${x.name} (${mio(x.total)})`, pf.id);
  try { g.credit?.review?.(s, `Übernahme von ${x.name}`); } catch { /* ohne Bewertung */ }
  D.checkMiles(F, pf);
  F.touch();
}

// ====================================================================== Takt
/** täglich (firm.js newDay): Fristen, Prüfung, Vollzug, Rivalen und verschwundene Angebote */
export function dayAll(F) {
  const g = F.g;
  for (const pf of F.active()) {
    const b = pf.buy;
    if (!b) continue;
    try {
      if (b.kind === 'startup') {
        const q = F.get(b.targetId);
        if (!q || q.status !== 'startup') stop(F, pf, 'Die Firma steht nicht mehr zum Verkauf');
        else if (b.status === 'angebot' && g.day > b.due) { if (q.buyIn?.id === b.id) q.buyIn = null; stop(F, pf, 'Der Gründer hat nicht rechtzeitig geantwortet'); }
        else if (b.status === 'pruefung' && g.day >= b.due) execStartup(F, pf);
      } else if (!(g.corp?.offers ?? []).some((o) => o.id === b.offerId)) { pf.buy = null; F.touch(); }
    } catch (e) { console.warn('[firma/kauf]', pf.id, e.message); }
  }
}
/** nach dem Quartalsbericht: Synergien der Zusammenlegung */
export function quarter(F, pf, s) {
  const x = pf.integ;
  if (!x || !(x.left > 0)) return;
  if (x.k) C.mut(F, pf, s, () => C.level(s, x.k), 'zukauf');
  x.left--;
  if (x.left <= 0) {
    F.tell(pf, `Integration von ${x.name} abgeschlossen`, `Synergien insgesamt etwa ${x.syn >= 0 ? '+' : ''}${pctS(x.syn, 0)} des übernommenen Gewinns.`);
    pf.integ = null;
  }
}
/** Firma endet: eigene und eingehende Vorgänge lösen */
export function onClose(F, pf) {
  if (pf.buy) stop(F, pf, `Die ${pf.name} besteht nicht mehr`);
  if (pf.buyIn) { const a = F.get(pf.buyIn.from); if (a?.buy?.id === pf.buyIn.id && pf.buyAgreed?.id !== pf.buyIn.id) stop(F, a, `Die ${pf.name} besteht nicht mehr`); pf.buyIn = null; }
}
export function shiftDays(pf, d) {
  for (const k of ['buy', 'buyIn']) if (pf[k]) { if (Number.isFinite(pf[k].day)) pf[k].day += d; if (Number.isFinite(pf[k].due)) pf[k].due += d; }
  for (const x of pf.buysDone ?? []) if (Number.isFinite(x.day)) x.day += d;
}

// ====================================================================== Ansichten
const STATUS = { angebot: 'wartet auf die Antwort des Gründers', pruefung: 'Prüfung durch die Börsenaufsicht', aktionaere: 'Annahmefrist der Aktionäre läuft' };
/** Kaufkandidaten: Startups und kleine Computerfirmen derselben bzw. benachbarter Branchen */
function targetsList(F, pf, s) {
  const g = F.g;
  const out = [];
  const add = (x) => {
    const why = targetWhy(F, pf, x);
    const near = x.kind === 'startup' ? D.closeTo(F, pf, x.q) : { ip: false, near: false };
    if (near.ip) why.push('Gleicher Anschluss – nicht erlaubt');
    const prems = R.BUY.prems.filter((pr) => (x.kind === 'ai' ? pr >= R.BUY.aiMin : true) && (!near.near || pr <= R.BUY.friendMax + 1e-9) && x.base * (1 + pr) <= x.fairPs * (1 + R.BUY.prems.at(-1)) + 1e-9);
    const quotes = prems.map((pr) => { const total = r2(x.base * (1 + pr)) * x.shares; const fw = financeWhy(F, pf, s, total, x); return { prem: pr, price: r2(x.base * (1 + pr)), total: Math.round(total), ok: !fw.length, why: fw[0] ?? null, p: x.kind === 'ai' ? R.buyAcceptP(pr) : null }; });
    out.push({ kind: x.kind, symbol: x.symbol, name: x.name, sector: x.sector, sectorName: SECTORS[x.sector]?.name ?? x.sector, owner: x.q ? x.q.ownerName : null, rival: x.q ? !!g.players.get(x.q.owner)?.rival : false,
      fair: Math.round(x.fair), fairPs: r2(x.fairPs), base: r2(x.base), shares: x.shares, near: near.near, why, quotes, mcap: x.kind === 'ai' ? Math.round(x.stock.last * x.shares) : null, E: Math.round(Math.max(0, x.stock.fund?.consensus ?? 0) * x.shares) });
  };
  for (const q of F.active()) if (q.status === 'startup' && q.owner !== pf.owner && sectorOk(pf, q.sector)) { try { add(targetOf(F, pf, q.symbol)); } catch { /* übergehen */ } }
  const L = lim(F);
  for (const t of g.stocks.values()) {
    if (t.kind !== 'stock' || t.firm || t.delisted || t.allDay || !sectorOk(pf, t.sector) || t.last * t.shares > L.maxMcap) continue;
    try { add(targetOf(F, pf, t.symbol)); } catch { /* übergehen */ }
  }
  return out.sort((a, b) => a.fair - b.fair).slice(0, 12);
}
export function view(F, pf, p) {
  ensure(pf);
  const g = F.g;
  const s = F.stockOf(pf);
  const L = lim(F);
  const listed = pf.status === 'listed';
  const founder = pf.owner === p?.id;
  const b = pf.buy;
  return {
    on: on(F), listed, perSeason: L.perSeason, used: usedSeason(F, pf), maxMcap: L.maxMcap, maxPct: L.maxPct, maxLev: L.maxLev, review: L.review, friendMax: R.BUY.friendMax,
    value: s ? Math.round(C.valueOf(pf, s)) : null, rating: s?.fund?.cr ? RATINGS[s.fund.cr.n] : null, ratingOk: (s?.fund?.cr?.n ?? 99) <= N_MIN,
    pending: b ? { ...b, statusText: STATUS[b.status] ?? b.status, left: b.due - g.day } : null,
    inbound: pf.buyIn ? { ...pf.buyIn, left: pf.buyIn.due - g.day } : null, agreed: !!pf.buyAgreed,
    done: pf.buysDone ?? [], integ: pf.integ ?? null,
    asSubOk: EXT.SUBS.on(F),   // [Paket Strategie] Angebot „als Tochter führen“ möglich
    targets: on(F) && listed && founder && !b && usedSeason(F, pf) < L.perSeason && s?.fund ? targetsList(F, pf, s) : [],
  };
}
/** öffentlich: laufender Kauf und frühere Zukäufe */
export function publicView(F, pf) {
  ensure(pf);
  const b = pf.buy && (pf.buy.status !== 'angebot') ? { name: pf.buy.name, total: pf.buy.total, status: STATUS[pf.buy.status] } : null;
  return { pending: b, done: (pf.buysDone ?? []).slice(0, 4).map((x) => ({ name: x.name, day: x.day, total: x.total })) };
}
/** Spielleitung: alle laufenden Käufe */
export function adminList(F) {
  const g = F.g;
  return F.active().filter((pf) => pf.buy).map((pf) => ({ id: pf.id, buyer: pf.name, symbol: pf.symbol, target: pf.buy.name, kind: pf.buy.kind, total: pf.buy.total, prem: pf.buy.prem, status: STATUS[pf.buy.status] ?? pf.buy.status, due: pf.buy.due, left: pf.buy.due - g.day, near: !!pf.buy.near }));
}
