// Lieferkette der Spielerfirmen, Stufe 2: Lager und Logistik, Kapitalbindung (docs/LIEFERKETTE.md Abschnitt 5).
//
// Netz auf der Karte (Werk, Lager, Verteilzentren in den sechs Regionen), Transportwege je Strom (Eingang, Ausgang, Ausland),
// Spediteur oder eigener Fuhrpark, Fracht über den Index „fracht“, Lieferzeit und Lieferquote (pünktlich und vollständig),
// Störungen aus Wetter (offtext/kontext.js, fest je Tag und Region), Streiks im Transportgewerbe (population.strikes) und
// Spediteur, Emissionen, dazu das Umlaufvermögen in der Bilanz (credit.js: bs.wc, onWorkingCapital).
//
// Grundsätze (Abschnitt 1, 2.6) wie im Einkauf (firmsc.js):
//  – Wirkung nur über Kasse (C.book), Gewinnniveau (C.level) und Neubewertung (C.mut), nie auf den Kurs.
//  – Das Gewinnniveau trägt den Plan (Fracht zum Bezugsindex, erwartete Störungen unter dem Autopiloten, laufende Kosten),
//    die Kasse die Abweichung, gedeckelt. Strukturelle Entscheidungen (Weg, Lager, Fuhrpark, Spediteur) wirken dauerhaft.
//  – Erwartete Störungen und die Lieferquote des Standardnetzes werden gerechnet, nicht gewürfelt: ein Jahr Wetter je
//    Region (fest) und die Streikquote – so ist die Abweichung unter dem Autopiloten im Mittel 0.
//  – Umlaufvermögen: Nur der Unterschied zu den Branchengrundwerten (bei heutigem Umsatz) bewegt Geld; frei werdendes
//    Kapital senkt die Verschuldung für Note und Auflagen nicht (credit.metrics).
//  – Fester Zufall über scRand, kein Math.random. Migration ohne Sprung (Werkslager, Standardnetz, delta = 0).
import * as SR from './scrules.js';
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as P from './firmplay.js';
import * as SC from './firmsc.js';
import { registerStage, registerKind } from './scstages.js';   // nicht über SC: Importkreis (firm.js lädt dieses Modul)
import { scInside } from './firminside.js';
import { hash32 } from './npcproducts.js';
import { registerTodo } from './todo.js';
import { baseMargin } from './margins.js';
import { kalender, wetter } from './offtext/kontext.js';
import { clamp, r2 } from './util.js';
import * as ACC from './firmacc.js';   // Hauptbuch (Stufe 2): Fuhrpark und eigene Lager als Investition

export const LOG_V = 3;
const DAY = 86_400_000;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
/** Logistik aktiv (Stufe ≥ 2) */
export const logOn = (F) => SC.stage(F) >= 2;
const qdOf = (F) => Math.max(1, Number(F.cfg.quarterDays ?? 21));
/** Mittelstand und größer: eigene Lager, Verteilzentren, Fuhrpark (Abschnitt 9, Entscheidung 8) */
export const tierOk = (pf) => (pf?.growth?.tier ?? 0) >= 1;

// ====================================================================== Wetter (fest je Tag und Region)
const WX = new Map();
/** Kalenderdatum eines Handelstags (mit Uhr: heute + off Tage; ohne Uhr – Messlauf, Tests – fest aus dem Handelstag) */
function dateOf(F, off = 0) {
  const now = F.g?.clock?.now?.();
  if (Number.isFinite(now)) { try { const k = kalender(now + off * DAY, F.cfg?.tz ?? 'Europe/Berlin'); if (k) return { y: k.y, m: k.m, d: k.d }; } catch { /* Rückfall */ } }
  const t = new Date(Date.UTC(2027, 0, 1) + ((F.g?.day ?? 0) + off) * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
function artOn(dt, region) {
  const key = `${dt.y}-${dt.m}-${dt.d}|${region}`;
  let a = WX.get(key);
  if (a === undefined) {
    try { a = wetter(dt.y, dt.m, dt.d, region)?.art ?? null; } catch { a = null; }
    if (WX.size > 6000) WX.clear();
    WX.set(key, a);
  }
  return a;
}

// ====================================================================== Netz und Ströme
const mainRegion = (pf) => {
  const m = (pf.sites ?? []).find((x) => x.main)?.region ?? pf.sites?.[0]?.region;
  return SR.LOG_REG.includes(m) ? m : 'wiborg';
};
const siteRegions = (pf) => new Set((pf.sites ?? []).map((x) => x.region).filter((r) => SR.LOG_REG.includes(r)));
/** Lagerart der Firma (Branchenstückliste, wie im Einkauf) */
const storeOf = (pf) => SC.buyStore(pf);
/** Fracht im Plan zum Bezugsindex: Anteil × Logistikanteil × Kostenbasis × E (0 bei digital, Netz und Logistikfirmen) */
export function freightBase(pf, E) {
  const sc = SR.scOf(pf.sector);
  if (!(sc.logK > 0) || storeOf(pf) === 'digital') return 0;
  return SR.LOG_EXPO * sc.logK * R.COST_BASE * Math.max(0, E);
}
const exportOf = (pf) => SR.exportShare(R.ENERGY?.[pf.sector]?.usd ?? 0);
/** Ströme eines Netzes: Eingang (Lieferantenregionen nach Einkaufsanteil), Ausgang (Nachfrage), Ausland */
function flowsOf(pf, x) {
  const werk = mainRegion(pf);
  const out = [];
  const sups = (x.sup ?? []).filter((y) => (y.w ?? 0) > 0);
  const wsum = sups.reduce((a, y) => a + y.w, 0);
  if (wsum > 0) for (const y of sups) out.push({ leg: 'in', a: SR.LOG_REG.includes(y.region) ? y.region : werk, b: werk, w: (SR.VOL.in * y.w) / wsum });
  else out.push({ leg: 'in', a: werk, b: werk, w: SR.VOL.in });
  const ex = exportOf(pf);
  const dem = SR.demandOf(pf.sector);
  for (const r of SR.LOG_REG) if (dem[r] > 0) out.push({ leg: 'out', a: werk, b: r, w: SR.VOL.out * (1 - ex) * dem[r] });
  if (ex > 0) out.push({ leg: 'export', a: werk, b: null, w: SR.VOL.out * ex, abroad: true });
  return out;
}
/** Kennzahlen eines Netzes (modes, Lager, Fuhrpark, Spediteur): Frachteinheiten, CO₂, Lieferzeit je Strom, Zuverlässigkeit */
function netStats(pf, x, { modes, wh = [], fleet = false, carrierRel = 92 } = {}) {
  const store = storeOf(pf);
  const live = hasFlows(pf);
  const W = SR.WEIGHT[store] ?? 1;
  const hafen = wh.some((h) => h.kind === 'hafen');
  const dcs = new Set(wh.filter((h) => h.kind === 'verteil').map((h) => h.region));
  const dcNear = (r) => r && (dcs.has(r) || (SR.NEIGHBORS[r] ?? []).some((n) => dcs.has(n)));
  const relAdj = fleet ? SR.FLEET.rel : (fin(carrierRel, 92) - 92) * 0.25;
  const flows = (live ? flowsOf(pf, x) : []).map((f) => {
    const st = SR.flowOf(modes[f.leg] ?? 'strasse', { a: f.a, b: f.b, abroad: !!f.abroad, store, hafen });
    let cost = st.cost, lead = st.lead;
    if (f.leg === 'out' && dcNear(f.b)) { cost *= 1 - SR.DC_MILE; lead = Math.max(0.2, lead - SR.DC_DAYS); }
    return { ...f, mode: st.mode, cost: cost * W * (fleet ? 1 - SR.FLEET.save : 1), lead, co2: st.co2 * W * (fleet ? SR.FLEET.co2W : SR.CARRIER_CO2W), rel: SR.MODES[st.mode].rel + relAdj };
  });
  const sum = (k, leg) => flows.filter((f) => !leg || f.leg === leg).reduce((a, f) => a + f.w * f[k], 0);
  const wOf = (leg) => flows.filter((f) => f.leg === leg).reduce((a, f) => a + f.w, 0);
  const lead = {};
  for (const leg of Object.keys(SR.LEGS)) { const w = wOf(leg); lead[leg] = w > 0 ? sum('lead', leg) / w : 0; }
  return { flows, fi: sum('cost'), co2: sum('co2'), lead, w: Object.fromEntries(Object.keys(SR.LEGS).map((l) => [l, wOf(l)])) };
}
const stdNet = (pf) => ({ modes: SR.stdModes(pf.sector), wh: [], fleet: pf.sector === 'logistics', carrierRel: 92 });
// Stufe 4 (firmb2b.js): fährt eine Spielerfirma als Spediteur einen Anteil phi, zählt ihre Zuverlässigkeit anteilig
const carrierRelOf = (x) => { const r = x.net.carrier?.rel ?? 92, b = x.net.b2b; return b && b.phi > 0 && !x.fleet ? (1 - b.phi) * r + b.phi * fin(b.rel, r) : r; };
const curNet = (pf, x) => ({ modes: x.net.mode, wh: x.wh, fleet: !!x.fleet, carrierRel: carrierRelOf(x) });
/** Grundzuverlässigkeit ohne Ströme (Netzbranchen, digitale Leistung, Logistikfirmen) */
const baseRel = (pf, x) => (SR.scOf(pf.sector).loop === 'netz' ? 99 : pf.sector === 'logistics' ? 96 + (x?.fleet || !x ? SR.FLEET.rel : 0) : 99);
const hasFlows = (pf) => freightBase(pf, 1) > 0;

/**
 * Ein Tag Wetter für ein Netz: Verspätung je Strom (Tage), Anteil der Ausgangsmenge mit Verspätung, Netzausfall in einer
 * Standortregion (Netzbranchen). arts(region) liefert die Wetterlage.
 */
function wxDay(pf, st, arts) {
  const del = st.flows.map((f) => {
    const regs = f.abroad ? [f.a, 'nordhafen'] : [f.a, f.b];
    return Math.max(0, ...regs.filter(Boolean).map((r) => SR.wxDelay(arts(r), f.mode, r)));
  });
  let netOut = 0;
  if (SR.scOf(pf.sector).loop === 'netz') {
    const regs = [...siteRegions(pf)];
    netOut = regs.length ? regs.filter((r) => SR.NET_OUT.arts.includes(arts(r))).length / regs.length : 0;
  }
  return { del, netOut };
}
/**
 * Bewertung eines Tages unter einer Politik: Kosten (Aufschlag fürs Umleiten bzw. Verderb unterwegs), Lieferquote. opt:
 * 'umleiten' | 'abwarten' | null (Autopilot: umleiten, wenn der Verderb teurer wäre). k: {frDay, valDay, store, promise, rel0}
 */
function dayEval(st, d, k, { opt = null, strike = 0, strikeOpt = 'abwarten', complete = 1 } = {}) {
  let wAff = 0, wOut = 0;
  for (let j = 0; j < st.flows.length; j++) { const f = st.flows[j]; if (f.leg === 'in') continue; wOut += f.w; if (d.del[j] > 0) wAff += f.w; }
  const share = wOut > 0 ? wAff / wOut : 0;
  const spoilK = k.store === 'verderblich' ? SR.STORES.verderblich.spoil * 1.5 : 0;   // Kühlkette unterbrochen: so viel der verspäteten Ware je Tag
  const delAvg = wAff > 0 ? st.flows.reduce((a, f, j) => a + (f.leg !== 'in' && d.del[j] > 0 ? f.w * d.del[j] : 0), 0) / wAff : 0;
  const sur = SR.LOG_SUR.umleiten * k.frDay * share * SR.VOL.out / (SR.VOL.out + SR.VOL.in);
  const spoil = spoilK * k.valDay * share * delAvg;
  const o = opt ?? SR.recUnwetter({ spoil, surcharge: sur });
  // Streik im Transportgewerbe: Lieferzeit +2, Kapazität −20 % (abwarten) bzw. Ersatzspediteur +25 % (oder eigener Fuhrpark)
  const sAff = strike > 0 && strikeOpt === 'abwarten' && !k.fleet;
  const sSur = strike > 0 && strikeOpt === 'ersatz' && !k.fleet ? SR.LOG_SUR.ersatz * k.frDay : 0;
  const sSpoil = sAff ? spoilK * k.valDay * SR.STRIKE.days : 0;
  let q = 0;
  if (wOut > 0) {
    for (let j = 0; j < st.flows.length; j++) {
      const f = st.flows[j];
      if (f.leg === 'in') continue;
      const delay = (o === 'umleiten' ? 0 : d.del[j]) + (sAff ? SR.STRIKE.days : 0);
      q += f.w * SR.otifDay({ rel: f.rel, lead: f.lead, delay, promise: k.promise, complete: complete * (sAff ? 1 - SR.STRIKE.cap : 1) });
    }
    q /= wOut;
  } else q = SR.otifDay({ rel: k.rel0, lead: 0, delay: 0, promise: 1, complete: complete * (1 - SR.NET_OUT.otif * d.netOut) });
  const comp = d.netOut > 0 ? SR.NET_OUT.comp * k.E * d.netOut : 0;   // Mittel der Entschädigung (steckt im Plan)
  return { cost: (o === 'umleiten' ? sur : spoil) + sSur + sSpoil + comp, otif: q, opt: o, share, sur, spoil, comp };
}
/**
 * Erwartung eines Netzes unter dem Autopiloten (gerechnet, nicht gewürfelt): ein Jahr Wetter (fest) und die Streikquote.
 * k in Anteilen von E (frDay, valDay je Bezugstag, E = 1). Liefert erwartete Störungskosten je Bezugstag (Anteil von E)
 * und die erwartete Lieferquote. Zwischengespeichert.
 */
const EXP = new Map();
function expectOf(pf, st, k) {
  const key = `${pf.sector}|${mainRegion(pf)}|${[...siteRegions(pf)].join(',')}|${st.flows.map((f) => `${f.leg}${f.a}${f.b}${f.mode}${r4(f.w)}${r4(f.lead)}${r4(f.rel)}`).join(';')}|${r4(k.frDay / Math.max(1, k.E))}|${r4(k.valDay / Math.max(1, k.E))}|${k.store}|${k.fleet}`;
  let e = EXP.get(key);
  if (!e) {
    const N = 364;
    let cost = 0, q = 0, qS = 0, costS = 0;
    for (let i = 0; i < N; i++) {
      const t = new Date(Date.UTC(2027, 0, 1) + i * DAY);
      const dt = { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
      const d = wxDay(pf, st, (r) => artOn(dt, r));
      const a = dayEval(st, d, k);
      cost += a.cost; q += a.otif;
      const sOpt = SR.recStreik({ fleet: k.fleet, spoil: (k.store === 'verderblich' ? SR.STORES.verderblich.spoil * 1.5 : 0) * k.valDay * SR.STRIKE.days, surcharge: SR.LOG_SUR.ersatz * k.frDay });
      const b = dayEval(st, d, k, { strike: 1, strikeOpt: sOpt === 'fuhrpark' ? 'abwarten' : sOpt });
      qS += b.otif; costS += b.cost;
    }
    // Streiktage je Quartal (Bezug: Echtzeit-Quartal): p × Dauer ÷ 63
    const sh = clamp((SR.STRIKE.p * SR.STRIKE.d) / SR.RT_QD, 0, 1);
    const day = (1 - sh) * (cost / N) + sh * (costS / N);
    const ot = (1 - sh) * (q / N) + sh * (qS / N);
    e = { dayK: day, otif: ot };
    if (EXP.size > 4000) EXP.clear();
    EXP.set(key, e);
  }
  return e;
}

// ====================================================================== Zustand und Migration (Abschnitt 5.3)
/** Kennzahlen einer Firma für Plan und Bewertung: Fracht und Ware unterwegs je Tag, Zusage, Lagerart */
function kOf(F, pf, s, x) {
  const E = C.qE(s);
  const fr = freightBase(pf, E);
  const m = x.lplan?.margin ?? safeMargin(s, pf);
  const cost = Math.max(0, E / Math.max(0.01, m) - E);
  return { E, frQ: fr, frDay: fr / SR.RT_QD, valDay: (SR.LOG_EXPO * cost) / SR.RT_QD, store: storeOf(pf), promise: SR.promiseOf(pf.sector), fleet: !!x.fleet, rel0: baseRel(pf, x) };
}
function safeMargin(s, pf) {
  try { const m = baseMargin({ ...s, sector: s.sector ?? pf.sector }); return Number.isFinite(m) && m > 0 ? m : 0.08; } catch { return 0.08; }
}
/**
 * Stufe 2 anlegen (Migration v2 → 3 und Neugründung): Werkslager am Hauptstandort, Standardwege der Branche, erfundener
 * Spediteur (Logistikfirmen: eigener Fuhrpark), Lieferquote = Bezug, Umlaufvermögen mit delta 0. Kein C.level, keine
 * Buchung, keine Änderung der Nettoschulden.
 */
export function ensureLog(F, pf, s) {
  const x = SC.ensure(F, pf);
  if (x.lplan && x.net) {
    // Wege, die es nicht mehr gibt (Luft), fahren schon heute als Straße (scrules.flowOf): nur die Anzeige nachziehen
    for (const leg of Object.keys(SR.LEGS)) if (SR.MODES[x.net.mode?.[leg]]?.off) x.net.mode = { ...x.net.mode, [leg]: 'strasse' };
    return x;
  }
  if (!s?.fund || !x.sup || !x.plan) return x;   // braucht den Einkauf (Stufe 1)
  const werk = mainRegion(pf);
  x.wh = [{ id: 'w0', kind: 'werk', region: werk, cap: SR.WH.werk.cap, own: true, day: F.g?.day ?? 0 }];
  x.net = { mode: SR.stdModes(pf.sector), carrier: pf.sector === 'logistics' ? null : makeCarrier(F, pf, 'c0', new Set(), { npcOk: false }) };
  if (x.net.carrier) x.net.carrier.sur = 0;   // der Spediteur beim Umstellen ist genau „der Plan“
  x.fleet = pf.sector === 'logistics' ? { day: F.g?.day ?? 0, size: 1, std: true } : null;
  x.lrun = { wh: 0, fleet: 0 };   // laufende Kosten im Gewinnniveau (Fuhrpark der Logistikfirmen steckt in den Startzahlen)
  x.lacc = newAcc();
  x.lmode = { wx: null, streik: null, seen: -99, strikeKey: null };
  x.lev ??= {};
  const s0 = rateNow(F, pf, x);
  x.lplan = { margin: safeMargin(s, pf), sur: x.net.carrier?.sur ?? 0, r0: pf.reports ?? 0, hold0: s0 };
  syncLog(F, pf, s, x);
  x.otif = { q: x.lplan.otifRef, ref: x.lplan.otifRef, hist: [] };
  // Lagerkosten ohne Finanzierungspauschale (die trägt ab jetzt die Kapitalbindung): Plan und laufendes Quartal im selben Satz
  SC.refreshHold(F, pf, s0, rateNow(F, pf, x));
  // Umlaufvermögen: Grundwerte der Branche beim heutigen Umsatz, delta 0 (steckt in den Nettoschulden)
  const w = wcNow(F, pf, s, x);
  if (w) x.lplan.wc0 = { inv: r2(w.dInv), ap: r2(w.dAp) };
  if (w && s.fund.bs && !s.fund.bs.bank) s.fund.bs.wc = { inv: Math.round(w.inv), ar: Math.round(w.ar), ap: Math.round(w.ap), base: Math.round(w.nwc), delta: 0, ccc: r2(w.ccc), dio: r2(w.dio), dso: r2(w.dso), dpo: r2(w.dpo), ref: w.ref };
  x.v = Math.max(x.v ?? 1, LOG_V);
  SC.logEntry(F, pf, 'logistik', 'anlegen', `Lager und Logistik eingerichtet: Werkslager in ${R.REGIONS[werk]?.label ?? werk}, ${legTxt(x.net.mode)}${x.fleet ? ', eigener Fuhrpark' : x.net.carrier ? `, Spediteur ${x.net.carrier.name}` : ''}`);
  return x;
}
const legTxt = (m) => `Wege ${SR.MODES[m.in]?.label ?? m.in} / ${SR.MODES[m.out]?.label ?? m.out} / Ausland ${SR.MODES[m.export]?.label ?? m.export}`;
function newAcc() { return { n: 0, fr: 0, frPlan: 0, stoer: 0, stoerPlan: 0, verderb: 0, otif: 0, wcSum: 0, wcInv: 0, wcAp: 0, extra: 0 }; }
/** Lagerkostensatz heute (ab Stufe 2 ohne Finanzierungspauschale; Kühllager und Halle senken ihn) */
function rateNow(F, pf, x) { return SC.holdRateOf(F, pf); }
const hasKind = (x, k) => (x?.wh ?? []).some((h) => h.kind === k);

/** Plan nachführen (Anlegen, jeder Bericht, strukturelle Entscheidungen): Fracht, Störungen, Verderb, Bezug der Lieferquote */
function syncLog(F, pf, s, x) {
  const k = kOf(F, pf, s, x);
  const std = netStats(pf, x, stdNet(pf));
  const cur = netStats(pf, x, curNet(pf, x));
  const ratio = std.fi > 0 ? cur.fi / std.fi : 1;
  const pl = x.lplan;
  pl.ratio = r6(ratio);
  pl.fr = Math.round(k.frQ * ratio * (x.fleet ? 1 : 1 + (pl.sur ?? 0)));
  const En = Math.max(1, k.E);
  const kn = { ...k, frDay: k.frDay / En, valDay: k.valDay / En, E: 1 };
  const eCur = expectOf(pf, cur, { ...kn, frDay: kn.frDay * ratio, fleet: !!x.fleet });
  const eStd = expectOf(pf, std, { ...kn, fleet: pf.sector === 'logistics', rel0: baseRel(pf, null) });
  pl.stoer = Math.round(eCur.dayK * k.E * SR.RT_QD);
  pl.verderb = Math.round(SC.stockValue(F, pf, true) * SR.spoilRate(k.store, hasKind(x, 'kuehl')));
  pl.otifExp = r2(eCur.otif * 100);
  pl.otifRef = r2(eStd.otif * 100);
  pl.co2Ratio = std.co2 > 0 ? r4(cur.co2 / std.co2) : 1;
  pl.lead = Object.fromEntries(Object.entries(cur.lead).map(([l, v]) => [l, r2(v)]));
  pl.leadStd = Object.fromEntries(Object.entries(std.lead).map(([l, v]) => [l, r2(v)]));
  pl.w = cur.w;
  pl.E = Math.round(k.E);
  return pl;
}
/** Kosten des Plans als Anteil am Quartalsgewinn (für strukturelle Schritte): Fracht, Störungen, Verderb, Lagerkosten Standard */
function planK(F, pf, s, x) {
  const pl = syncLog(F, pf, s, x);
  const E = Math.max(1, C.qE(s));
  const hold = SC.stockValue(F, pf, true) * rateNow(F, pf, x);
  return (pl.fr + pl.stoer + pl.verderb + hold) / E;
}
/**
 * Nur Anzeige: Wirkung eines anderen Wegs auf den Gewinn in € je Quartal (wie restructure, ohne etwas zu ändern –
 * Plan und Wege werden danach exakt wiederhergestellt)
 */
function modeGainE(F, pf, s, x, leg, mode) {
  if (!s?.fund || !x.lplan || x.net.mode[leg] === mode) return 0;
  const snap = { ...x.lplan }, old = x.net.mode;
  try {
    const k0 = planK(F, pf, s, x);
    x.net.mode = { ...old, [leg]: mode };
    const k1 = planK(F, pf, s, x);
    return Math.round(-(k1 - k0) * Math.max(1, C.qE(s)));
  } catch { return null; } finally {
    x.net.mode = old;
    for (const k of Object.keys(x.lplan)) delete x.lplan[k];
    Object.assign(x.lplan, snap);
  }
}
/** laufende Kosten (Lager, Fuhrpark) als Anteil am Gewinnniveau – nachführen wie firmops.syncRun */
function runTarget(pf, x) {
  const sites = siteRegions(pf);
  const wh = (x.wh ?? []).reduce((a, h) => a + (SR.WH[h.kind]?.run ?? 0) * (h.kind !== 'werk' && !sites.has(h.region) ? 1 + SR.WH_CONTRACT : 1), 0);
  return { wh, fleet: x.fleet && !x.fleet.std ? SR.FLEET.run : 0 };
}
function syncRun(F, pf, s, x) {
  const t = runTarget(pf, x);
  x.lrun ??= { wh: 0, fleet: 0 };
  for (const k of ['wh', 'fleet']) {
    const cur = x.lrun[k] ?? 0;
    if (Math.abs(t[k] - cur) < 1e-9) continue;
    if (s?.fund) C.mut(F, pf, s, () => C.level(s, (1 - t[k]) / (1 - cur) - 1), 'logistik');
    x.lrun[k] = t[k];
  }
}
/**
 * Stufe 4: Spielerfirma als Spediteur (firmb2b.js) – Anteil phi mit ihrer Zuverlässigkeit rel, null = Ende. Wie ein
 * Spediteurwechsel strukturell: Unterschied der Plankosten (Störungen) dauerhaft ins Gewinnniveau. Gibt die Wirkung zurück.
 */
export function setB2bCarrier(F, pf, s, b2b) {
  const x = pf.sc;
  if (!x?.lplan || !x.net) return 0;
  const same = JSON.stringify(x.net.b2b ?? null) === JSON.stringify(b2b ?? null);
  if (same) return 0;
  return restructure(F, pf, s, x, () => { if (b2b) x.net.b2b = { phi: r4(b2b.phi), rel: r2(b2b.rel) }; else delete x.net.b2b; });
}
/**
 * Strukturelle Änderung (Weg, Lager, Fuhrpark, Spediteur): Plankosten vorher und nachher, Unterschied dauerhaft ins
 * Gewinnniveau; Lagerkosten des Einkaufs auf den neuen Satz; laufende Kosten nachführen.
 */
function restructure(F, pf, s, x, fn) {
  const r0 = rateNow(F, pf, x);
  const k0 = planK(F, pf, s, x);
  fn();
  const r1 = rateNow(F, pf, x);
  if (r1 !== r0) SC.refreshHold(F, pf, r0, r1);
  const k1 = planK(F, pf, s, x);
  const d = k1 - k0;
  if (Math.abs(d) > 1e-9 && s?.fund) C.mut(F, pf, s, () => C.level(s, -d), 'logistik');
  syncRun(F, pf, s, x);
  return -d;
}

// ====================================================================== Spediteur (Abschnitt 5.7)
function makeCarrier(F, pf, key, taken, { npcOk = true } = {}) {
  const u = (...k) => SC.scRand(F, pf, 'sped', key, ...k);
  const cands = npcOk ? SR.CARRIER_NPC.filter((sym) => { const st = F.g?.stocks?.get?.(sym); return st && !st.delisted && st.symbol !== pf.symbol && !F.bySymbol?.(sym) && !taken.has(sym); }) : [];
  let npc = null, name, rel;
  if (cands.length && u('npc') < 0.5) {
    npc = cands[Math.min(cands.length - 1, Math.floor(u('pick') * cands.length))];
    name = F.g.stocks.get(npc).name;
    rel = clamp(SC.npcRel(F, npc).rel ?? 90, 60, 98);
  } else {
    for (let t = 0; t < 6; t++) { name = SR.supName('fracht', (slot) => u('name', t, slot)); if (!taken.has(name)) break; }
    rel = Math.round(SR.CARRIER_REL[0] + u('rel') * (SR.CARRIER_REL[1] - SR.CARRIER_REL[0]));
  }
  taken.add(npc ?? name);
  return { id: `c${hash32(`${pf.id}|${key}`).toString(36).slice(0, 6)}`, name, npc, rel, sur: SR.carrierSur(rel, u('sur')), since: F.g?.day ?? 0, warn: false, out: null };
}
/** Angebote anderer Spediteure (fest je Bericht und Anlass) */
export function carrierOffers(F, pf, tag, n = 2) {
  const x = pf.sc;
  const taken = new Set([x?.net?.carrier?.name, x?.net?.carrier?.npc].filter(Boolean));
  const out = [];
  for (let k = 0; k < n; k++) {
    const o = makeCarrier(F, pf, `o${tag}${k}`, taken, { npcOk: true });
    out.push({ id: `o${k}`, name: o.name, npc: o.npc, rel: o.rel, sur: o.sur });
  }
  return out;
}
const carrierShort = (o) => `Zuverlässigkeit ${o.rel}, Preis ${o.sur >= 0 ? '+' : '−'}${Math.abs(Math.round(o.sur * 1000) / 10).toLocaleString('de-DE')} %${o.npc ? ` (${o.npc})` : ''}`;
function setCarrier(F, pf, s, x, o, why) {
  return restructure(F, pf, s, x, () => {
    x.net.carrier = { id: x.net.carrier?.id ?? `c${hash32(`${pf.id}|${o.name}`).toString(36).slice(0, 6)}`, name: o.name, npc: o.npc ?? null, rel: o.rel, sur: o.sur, since: F.g.day, warn: false, out: null };
    x.lplan.sur = o.sur;
    SC.logEntry(F, pf, 'logistik', 'spediteur', `${why}: neuer Spediteur ${o.name}`);
  });
}

// ====================================================================== Umlaufvermögen (Abschnitt 5.9)
/** Unterschied der Vorräte, Verbindlichkeiten zum Standard (€) und die Bilanzwerte bei heutigem Umsatz */
export function wcNow(F, pf, s, x = pf.sc) {
  if (!s?.fund || !x?.lplan) return null;
  const E = C.qE(s);
  const m = x.lplan.margin ?? 0.08;
  const cost = Math.max(0, E / Math.max(0.01, m) - E);
  const mat = SR.scOf(pf.sector).matK;
  // Vorräte: Sicherheitsbestand über dem üblichen (Einkauf) und Ware unterwegs (langsamere Wege binden Kapital)
  const stock = SC.stockValue(F, pf, false) - SC.stockValue(F, pf, true);
  const L = x.lplan.lead ?? {}, L0 = x.lplan.leadStd ?? {}, w = x.lplan.w ?? {};
  const wo = (w.out ?? 0) + (w.export ?? 0) || 1;
  const transit = hasFlows(pf) ? SR.LOG_EXPO * (((cost * mat) / 90) * ((L.in ?? 0) - (L0.in ?? 0)) + (cost / 90) * (((w.out ?? 0) / wo) * ((L.out ?? 0) - (L0.out ?? 0)) + ((w.export ?? 0) / wo) * ((L.export ?? 0) - (L0.export ?? 0)))) : 0;
  // Verbindlichkeiten: längere Zahlungsziele an Lieferanten
  let dAp = 0;
  for (const y of x.sup ?? []) {
    const pay = Number(y.pay ?? 30);
    if (!(pay > 30)) continue;
    // dieselbe Basis wie der Preisaufschlag (bepreiste Vorprodukte, nach Weitergabe π): Ziel und Aufschlag wiegen gleich
    const need = Object.entries(y.ins ?? {}).reduce((a, [i, sh]) => a + (SR.INDICES[i] && !SR.INDICES[i].via ? (x.plan?.need?.[i] ?? 0) * sh : 0), 0) * (1 - (x.plan?.pi ?? 0));
    dAp += (need * (pay - 30)) / 90;
  }
  // Entscheidungen von vor der Umstellung stecken schon in den Nettoschulden (Migration ohne Sprung): Bezug wc0
  const dInv = fin(stock) + fin(transit) - fin(x.lplan.wc0?.inv), dApN = dAp - fin(x.lplan.wc0?.ap);
  // Stufe 3 (firmsales.js): Forderungen über dem Grundwert (Wege, Zahlungsziele, Factoring) – 0 bei der Umstellung
  const dAr = fin(SC.stageHook?.('dAr', F, pf, s));
  const w0 = SR.wcOf({ E, margin: m, sector: pf.sector, dInv: fin(stock) + fin(transit), dAr, dAp });
  if (!w0) return null;
  return { ...w0, dInv, dAr, dAp: dApN, delta: dInv + dAr - dApN };
}
/** Kapitalkostensatz je Quartal: (Kreditzins + Aufschlag) ÷ 4 */
const kcOf = (F, s) => (fin(s?.fund?.bs?.kd, 0.04) + Number(F.cfg.firmScWcSpread ?? 0.02)) / 4;

// ====================================================================== Takt
/** ein Handelstag Logistik: Spediteur, Streik, Wetter (Entscheidungen für morgen), Kosten, Lieferquote, Kapitalbindung */
function logDay(F, pf, s) {
  if (!logOn(F)) return;
  const x = ensureLog(F, pf, s);
  if (!x.lplan) return;
  const g = F.g, day = g.day, qd = qdOf(F);
  const a = (x.lacc ??= newAcc());
  const k = kOf(F, pf, s, x);
  a.n++;
  const on = (pf.reports ?? 0) - (x.lplan.r0 ?? 0) >= SR.FIRST_EVENT_R;
  // 1) Spediteur: öffentliche Lage der Computerfirma, Insolvenz (erfundene: fester Zufall)
  const c = x.net.carrier;
  if (c && !x.fleet) {
    if (c.npc) {
      const r = SC.npcRel(F, c.npc);
      if (r.gone) { if (!c.out) carrierInsolvent(F, pf, s, x); }
      else {
        c.rel = clamp(r.rel ?? c.rel, 60, 98);
        if (r.warn && !c.warn) { c.warn = true; carrierWarn(F, pf, s, x); } else if (!r.warn) c.warn = false;
      }
    } else if (on && !c.out && SC.scRand(F, pf, 'sped', c.id, day, 'insolv') < Number(F.cfg.firmScInsolvP ?? 0.006) / qd) carrierInsolvent(F, pf, s, x);
  }
  // 2) Streik im Transportgewerbe (population.strikes, Branche Logistik) – eigene Logistikfirmen streiken über die Tarifrunde
  const sk = (g.pop?.strikes ?? []).find((y) => y.sector === 'logistics' && !y.silent && y.until >= day);
  const strike = sk && pf.sector !== 'logistics' && hasFlows(pf) ? 1 : 0;
  if (strike && x.lmode.strikeKey !== `${sk.until}`) strikeDecision(F, pf, s, x, sk, k);
  if (!strike) x.lmode.streik = null;
  // 3) Wetter heute (Verspätungen) und morgen (Vorhersage: Entscheidung „Unwetter“)
  const cur = netStats(pf, x, curNet(pf, x));
  const today = dateOf(F, 0), tom = dateOf(F, 1);
  const d = wxDay(pf, cur, (r) => artOn(today, r));
  const complete = Object.values(x.buy?.av ?? {}).reduce((m, v) => Math.min(m, fin(v, 1)), 1);
  const wxOpt = x.lmode.wx && x.lmode.wx.day === day ? x.lmode.wx.opt : null;
  const sOpt = x.fleet ? 'abwarten' : x.lmode.streik ?? 'abwarten';
  // je Handelstag: Fracht und Ware eines Handelstags (Zeitraffer: ein Handelstag steht für mehrere Bezugstage)
  const sc = SR.RT_QD / qd;
  const kd = { ...k, frDay: (k.frQ * (x.lplan.ratio ?? 1)) / qd, valDay: k.valDay * sc, E: k.E * sc };
  const ev = dayEval(cur, d, kd, { opt: wxOpt, strike, strikeOpt: sOpt, complete });
  if (on && hasFlows(pf)) forecast(F, pf, s, x, cur, tom, kd);
  // Netzausfall: Entschädigung fest gewürfelt um das Mittel (das Mittel steckt im Plan)
  let comp = ev.comp ?? 0;
  if (comp > 0) { comp *= 1 + SR.NET_OUT.spread * (2 * SC.scRand(F, pf, 'netz', day) - 1); count(x, 'netz'); }
  // 4) Fracht: Spediteur zum Index „fracht“ und seinem Aufschlag, Fuhrpark zum Ölpreis (über Energie), Notspediteur
  const xf = fin(g.scIndex?.x?.('fracht'));
  const oil = fin(g.assets?.ext?.()?.oil);
  const plan = (x.lplan.fr ?? 0) / qd;
  const price = x.fleet ? 1 + SR.FLEET.oil * oil : (1 + xf) * (1 + (c?.sur ?? 0)) / (1 + (x.lplan.sur ?? 0)) + (c?.out ? SR.LOG_SUR.not : 0);
  a.fr += plan * price; a.frPlan += plan;
  a.stoer += (ev.cost - (ev.comp ?? 0)) + comp;
  a.otif += ev.otif;
  // 5) Verderb des Sicherheitsbestands (verderbliche Ware; Kühllager senkt ihn)
  a.verderb += (SC.stockValue(F, pf, false) * SR.spoilRate(k.store, hasKind(x, 'kuehl'))) / qd;
  // 6) Kapitalbindung (Mittel über das Quartal – kein Vorteil durch leere Lager am Stichtag)
  const w = wcNow(F, pf, s, x);
  if (w) { a.wcSum += w.delta; a.wcInv += w.dInv; a.wcAp += w.dAp; }
  // 7) Brand im Lager (nur mit firmScWhFire): Totalausfall des einzigen Lagers
  if (on && F.cfg.firmScWhFire === true && x.wh.length === 1 && SC.scRand(F, pf, 'brand', day) < 0.005 / qd) warehouseFire(F, pf, s, x);
}
function count(x, k) { x.lev ??= {}; x.lev[k] = (x.lev[k] ?? 0) + 1; }
/** Vorhersage für morgen: Unwetter mit Verspätung → Entscheidung (Vorgabe gilt sofort), höchstens eine sichtbare je Woche */
function forecast(F, pf, s, x, cur, tom, k) {
  const g = F.g;
  if (x.lmode.wx?.day === g.day + 1) return;
  const d = wxDay(pf, cur, (r) => artOn(tom, r));
  const ev = dayEval(cur, d, k, {});
  if (!(ev.share > 0)) return;
  const late = cur.flows.some((f, j) => f.leg !== 'in' && d.del[j] > 0 && f.lead + d.del[j] > k.promise);
  x.lmode.wx = { day: g.day + 1, opt: ev.opt };
  const regs = [...new Set(cur.flows.filter((f, j) => f.leg !== 'in' && d.del[j] > 0).flatMap((f) => (f.abroad ? [f.a, 'nordhafen'] : [f.a, f.b])).filter((r) => r && SR.WX_DELAY[artOn(tom, r)]))];
  const where = regs.map((r) => R.REGIONS[r]?.label ?? r).join(', ') || 'auf den Wegen';
  const art = artOn(tom, regs[0] ?? mainRegion(pf));
  const label = { stuermisch: 'Sturm', verschneit: 'Schnee', frostig: 'Frost', gewittrig: 'Gewitter', neblig: 'Nebel' }[art] ?? 'Unwetter';
  count(x, 'unwetter');
  // sichtbar nur, wenn es zählt (Verspätung über die Zusage oder verderbliche Ware), höchstens alle 5 Handelstage
  if ((!late && k.store !== 'verderblich') || ev.share < 0.2 || g.day - (x.lmode.seen ?? -99) < 5) {
    // Protokoll ohne Wiederholung: dieselbe Lage an Folgetagen (z. B. Frost über Tage) steht nur einmal da
    const txt = `Morgen ${label} (${where}): ${Math.round(ev.share * 100)} % der Lieferungen betroffen – Autopilot: ${ev.opt === 'umleiten' ? 'umleiten' : 'abwarten'}`;
    const last = (x.log ?? []).find((l) => l.area === 'logistik');
    if (!(last?.kind === 'unwetter' && last.text === txt && g.day - last.day <= 1)) SC.logEntry(F, pf, 'logistik', 'unwetter', txt);
    else last.day = g.day;
    return;
  }
  x.lmode.seen = g.day;
  const surTxt = `${Math.round(SR.LOG_SUR.umleiten * 100)} % mehr Fracht für die betroffene Menge`;
  SC.addDecision(F, pf, s, { area: 'logistik', kind: 'unwetter', ref: `${g.day + 1}`, title: `Morgen ${label}: ${where}`, due: g.day + 1,
    text: `Die Vorhersage meldet ${label} (${where}). ${Math.round(ev.share * 100)} % der Lieferungen wären verspätet${late ? ' – über der Lieferzusage, die Lieferquote sinkt' : ''}${k.store === 'verderblich' ? '; verderbliche Ware leidet' : ''}.`,
    opts: [{ id: 'umleiten', label: 'Umleiten', short: surTxt }, { id: 'abwarten', label: 'Abwarten', short: 'kein Aufschlag, dafür Verspätung' }], rec: ev.opt });
}
function strikeDecision(F, pf, s, x, sk, k) {
  x.lmode.strikeKey = `${sk.until}`;
  const qd = qdOf(F);
  const spoil = (k.store === 'verderblich' ? SR.STORES.verderblich.spoil * 1.5 : 0) * k.valDay * SR.STRIKE.days;
  const rec = SR.recStreik({ fleet: !!x.fleet, spoil, surcharge: (SR.LOG_SUR.ersatz * k.frQ) / SR.RT_QD });
  x.lmode.streik = rec === 'fuhrpark' ? 'abwarten' : rec;
  count(x, 'streik');
  const opts = [
    ...(x.fleet ? [{ id: 'fuhrpark', label: 'Eigener Fuhrpark übernimmt', short: 'keine Verspätung, keine Mehrkosten' }] : []),
    { id: 'ersatz', label: 'Ersatzspediteur', short: `${Math.round(SR.LOG_SUR.ersatz * 100)} % mehr Fracht bis Streikende` },
    { id: 'abwarten', label: 'Abwarten', short: `Lieferungen ${SR.STRIKE.days} Tage später, ${Math.round(SR.STRIKE.cap * 100)} % weniger Menge` },
  ];
  if (x.fleet) { SC.logEntry(F, pf, 'logistik', 'streik', 'Streik im Transportgewerbe – der eigene Fuhrpark fährt weiter'); return; }
  SC.addDecision(F, pf, s, { area: 'logistik', kind: 'streik', ref: x.lmode.strikeKey, title: 'Streik im Transportgewerbe', due: Math.min(sk.until, F.g.day + Math.max(1, Math.round(Number(F.cfg.firmScEventDays ?? 2)))),
    text: `Die Spediteure streiken bis etwa Handelstag ${sk.until}. Ohne Ersatz kommen Lieferungen später und unvollständig an.`, opts, rec });
  void qd;
}
function carrierWarn(F, pf, s, x) {
  const c = x.net.carrier;
  const offer = carrierOffers(F, pf, `w${pf.reports}`, 1)[0];
  SC.logEntry(F, pf, 'logistik', 'spedwarn', `Warnhinweis: Spediteur ${c.name} ist in Schwierigkeiten`);
  SC.addDecision(F, pf, s, { area: 'logistik', kind: 'spedwarn', ref: c.id, title: `Spediteur in Schwierigkeiten: ${c.name}`, text: `${c.name} steckt in Schwierigkeiten (Bonität oder Übernahme). Fällt er aus, fährt bis zum Ersatz ein Notspediteur zu höheren Preisen.`,
    opts: [{ id: 'wechsel', label: `Wechseln zu ${offer.name}`, short: carrierShort(offer), offer }, { id: 'nichts', label: 'Abwarten', short: 'kein Wechsel, keine Kosten' }], rec: 'nichts' });
}
function carrierInsolvent(F, pf, s, x) {
  const c = x.net.carrier;
  c.out = { kind: 'insolvenz', day: F.g.day };
  count(x, 'spedinsolvenz');
  const offers = carrierOffers(F, pf, `i${F.g.day}`, 2);
  const k = kOf(F, pf, s, x);
  const est = (SR.LOG_SUR.not * k.frQ * (x.lplan.ratio ?? 1) * Number(F.cfg.firmScDays ?? 5)) / SR.RT_QD;
  if (k.E > 0 && est > 0) scInside(F, pf, s, -est / k.E, 'lieferproblem', `Spediteur ${c.name} ist insolvent – Lieferungen stocken`, 'logistik', { oneOff: true });
  SC.logEntry(F, pf, 'logistik', 'spedinsolvenz', `Spediteur ${c.name} insolvent – Notspediteur (+${Math.round(SR.LOG_SUR.not * 100)} %) bis zum Ersatz`);
  SC.addDecision(F, pf, s, { area: 'logistik', kind: 'spedersatz', ref: c.id, title: `Spediteur insolvent: ${c.name}`, text: `${c.name} fährt nicht mehr. Bis zum Wechsel fährt ein Notspediteur ${Math.round(SR.LOG_SUR.not * 100)} % teurer.`,
    opts: offers.map((o) => ({ id: o.id, label: `Wechsel zu ${o.name}`, short: carrierShort(o), offer: o })), rec: SR.recSpedErsatz(offers) });
}
function warehouseFire(F, pf, s, x) {
  const v = SC.stockValue(F, pf, false);
  for (const st of Object.values(pf.sc.stock ?? {})) st.days = 0;
  count(x, 'brand');
  const E = C.qE(s);
  const r = v > 0 && E > 0 ? scInside(F, pf, s, -v / E, 'lieferproblem', 'Brand im Lager – Vorräte verloren', 'logistik', { oneOff: true }) : { level: false };
  if (!r.level) x.lacc.extra += v;
  SC.logEntry(F, pf, 'logistik', 'brand', `Brand im Werkslager: Vorräte im Wert von ${Math.round(v).toLocaleString('de-DE')} € verloren`);
}

// ---------------------------------------------------------------------- Entscheidungsarten (Abschnitt 5.6)
registerKind('unwetter', { apply(F, pf, s, d, o) { const x = pf.sc; if (x?.lmode && o && x.lmode.wx?.day === Number(d.ref)) x.lmode.wx.opt = o.id; } });
registerKind('streik', { apply(F, pf, s, d, o) { const x = pf.sc; if (x?.lmode && o) x.lmode.streik = o.id === 'fuhrpark' ? 'abwarten' : o.id; } });
registerKind('spedersatz', { apply(F, pf, s, d, o) { const x = pf.sc; if (x?.net?.carrier && o?.offer && !x.fleet) setCarrier(F, pf, s, x, o.offer, 'Ersatz nach Insolvenz'); } });
registerKind('spedwarn', { apply(F, pf, s, d, o) {
  const x = pf.sc;
  if (!x?.net?.carrier || o?.id !== 'wechsel' || !o.offer || x.fleet) return;
  setCarrier(F, pf, s, x, o.offer, 'Wechsel nach Warnhinweis');
} });

/** Quartalsbericht: Abweichung Logistik und Kapitalkosten buchen, Lieferquote, Umlaufvermögen in die Bilanz, Plan */
function logQuarter(F, pf, s, entry) {
  if (!logOn(F)) return;
  const x = ensureLog(F, pf, s);
  if (!x.lplan) return;
  const r = logDeviation(F, pf, s, x);
  const E = C.qE(s);
  if (r) {
    book(F, pf, s, r.ab, 'logistik', true);
    if (r.apCost) book(F, pf, s, r.apCost, 'einkauf', true);
    entry.plan.logistik = Math.round(r.plan); entry.ist.logistik = Math.round(r.ist); entry.ab.logistik = Math.round(r.ab); entry.capped.logistik = Math.round(r.raw - r.ab);
    if (r.apCost) entry.ab.einkauf = Math.round((entry.ab.einkauf ?? 0) + r.apCost);
    entry.posten = [...(entry.posten ?? []), ...r.posten];
    if (Number.isFinite(r.otif)) {
      x.otif.q = r2(r.otif);
      x.otif.hist = [...(x.otif.hist ?? []), { r: pf.reports, q: x.otif.q, ref: x.otif.ref }].slice(-8);
    }
    entry.otif = x.otif.q;
  }
  // Mittel der Kapitalbindung über das Quartal (vor dem Zurücksetzen): Bezug gegen Schönen zum Stichtag
  const wcAvg = x.lacc?.n > 0 ? x.lacc.wcSum / x.lacc.n : null;
  x.lacc = newAcc();
  // Umlaufvermögen zum Stichtag in die Bilanz (nur die Änderung bewegt Geld)
  x.lplan.margin = safeMargin(s, pf);
  syncLog(F, pf, s, x);
  x.otif.ref = x.lplan.otifRef;
  const w = wcNow(F, pf, s, x);
  const b = s.fund.bs;
  if (w && b && !b.bank) {
    b.wc ??= { inv: 0, ar: 0, ap: 0, base: 0, delta: 0 };
    // Bilanzansatz: der höhere Wert aus Stichtag und Quartalsmittel – Bestand kurz vor dem Bericht abbauen senkt weder
    // Nettoschulden noch Verschuldung (Kreditauflagen); echter Abbau zeigt sich im nächsten Bericht ganz
    const post = Number.isFinite(wcAvg) ? Math.max(w.delta, wcAvg) : w.delta;
    const dN = post - (b.wc.delta ?? 0);
    const dc = F.g.credit?.onWorkingCapital ? F.g.credit.onWorkingCapital(s, dN, { inv: w.inv, ar: w.ar, ap: w.ap, base: w.nwc - w.delta }) : 0;
    b.wc.ccc = r2(w.ccc); b.wc.dio = r2(w.dio); b.wc.dso = r2(w.dso); b.wc.dpo = r2(w.dpo); b.wc.ref = w.ref;
    b.wc.hist = [...(b.wc.hist ?? []), { r: pf.reports, ccc: r2(w.ccc), inv: Math.round(w.inv), ar: Math.round(w.ar), ap: Math.round(w.ap) }].slice(-8);
    if (dc) F.cashNote?.(pf, 'logistik', dc);
  }
  // Schwankungsbudget (2.7): gemeinsam mit dem Einkauf – nicht zusätzlich
  const ab = (x.hist ?? []).map((h) => (h.E > 0 ? ((h.ab?.einkauf ?? 0) + (h.ab?.logistik ?? 0)) / h.E : 0)).slice(-8);
  if (ab.length >= 3) {
    const m = ab.reduce((a2, v) => a2 + v, 0) / ab.length;
    const v = ab.reduce((a2, y) => a2 + (y - m) ** 2, 0) / (ab.length - 1);
    s.fund.scVar = r4(clamp(v / (SR.Q_NOISE_SD ** 2), 0, Number(F.cfg.firmScVarShare ?? 0.35)));
  }
  void E;
}
function book(F, pf, s, v, why, run = false) {
  if (!s?.fund || !Number.isFinite(v) || Math.abs(v) < 1) return;
  C.mut(F, pf, s, () => (run ? C.bookRun(F, pf, s, v) : C.book(F, pf, s, v)), why);
  pf.sc.ledger[why] = Math.round((pf.sc.ledger[why] ?? 0) + v);
}
/**
 * Abweichung Logistik des laufenden Quartals (nur lesen): Fracht, Störungen, Verderb gegenüber Plan, Kapitalkosten der
 * Kapitalbindung (Mittel über das Quartal; Verbindlichkeiten gehen an den Einkauf). Positiv = besser als geplant.
 */
export function logDeviation(F, pf, s, x = pf.sc) {
  const a = x?.lacc;
  if (!a?.n || !x.lplan || !s?.fund) return null;
  const qd = qdOf(F), E = C.qE(s);
  const fq = Math.min(1.5, a.n / qd);
  const pl = x.lplan;
  const frAb = a.frPlan - a.fr;
  const stPlan = (pl.stoer ?? 0) * fq, stAb = stPlan - a.stoer - (a.extra ?? 0);
  const vPlan = (pl.verderb ?? 0) * fq, vAb = vPlan - a.verderb;
  const kc = kcOf(F, s) * fq;
  const invK = -kc * (a.wcInv / a.n), apK = kc * (a.wcAp / a.n);
  const posten = [
    { k: 'fracht', area: 'logistik', plan: Math.round(a.frPlan), ist: Math.round(a.fr), ab: Math.round(frAb) },
    { k: 'stoerung', area: 'logistik', plan: Math.round(stPlan), ist: Math.round(a.stoer + (a.extra ?? 0)), ab: Math.round(stAb) },
    { k: 'verderb', area: 'logistik', plan: Math.round(vPlan), ist: Math.round(a.verderb), ab: Math.round(vAb) },
    { k: 'kapital', area: 'logistik', plan: 0, ist: Math.round(-invK), ab: Math.round(invK) },
    ...(apK ? [{ k: 'zahlungsziel', area: 'einkauf', plan: 0, ist: Math.round(-apK), ab: Math.round(apK) }] : []),
  ];
  const raw = frAb + stAb + vAb + invK;
  const cap = C.scCap(F, pf, s, E);
  return { ab: clamp(raw, -cap, cap), raw, plan: a.frPlan + stPlan + vPlan, ist: a.fr + a.stoer + (a.extra ?? 0) + a.verderb - invK, apCost: clamp(apK, -cap, cap), posten, otif: (a.otif / a.n) * 100 };
}

// ====================================================================== Spieler-Aktion firmScLogistics
/**
 * {op: 'mode', leg: 'in'|'out'|'export', mode} · {op: 'carrier', offer} · {op: 'fleet', on} · {op: 'wh', kind, region} ·
 * {op: 'whClose', id} · {op: 'pay', sup, days: 30|60|90}. Einmalkosten ziehen aus dem Quartalsbudget „logistik“.
 */
export function logistics(F, p, o = {}) {
  const pf = SC.areaFirm(F, p, 'logistik');   // Stufe 4: auch der Zuständige für Lager und Logistik
  if (!logOn(F)) throw new Error('Lager und Logistik (Stufe 2) sind derzeit abgeschaltet');
  if (pf.status === 'ipo') throw new Error('Während der Zeichnung ruht die Logistik');
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  SC.ensureSup(F, pf, s);
  const x = ensureLog(F, pf, s);
  if (!x.lplan) throw new Error('Die Logistik ist noch nicht eingerichtet');
  const op = String(o.op ?? '');
  const E = C.qE(s);
  const pay = (cost, label, cap = null) => {
    const over = P.gate(F, pf, s, cost, { over: o.over === true });
    P.spend(F, pf, s, cost, 'logistik');
    // Hauptbuch (Stufe 2): Fuhrpark und Lager als Investition (Anlagenspiegel), sonst Aufwand
    if (cap) ACC.asCapex(() => book(F, pf, s, -cost, 'logistik'), cap); else book(F, pf, s, -cost, 'logistik');
    if (over) P.charge(F, pf, s, over, label);
  };
  if (op === 'mode') {
    const leg = String(o.leg ?? ''), mode = String(o.mode ?? '');
    if (!SR.isLeg(leg)) throw new Error('Strom: Eingang, Ausgang oder Ausland');
    if (!SR.isMode(mode) || SR.MODES[mode].off) throw new Error('Weg: Straße, Schiene oder Schiff');
    if (!hasFlows(pf)) throw new Error('Eure Branche liefert ohne eigene Transporte');
    if (x.net.mode[leg] === mode) throw new Error('Dieser Weg ist schon gewählt');
    if (!legModes(pf, x, leg).includes(mode)) throw new Error(`${SR.MODES[mode].label} ist für diesen Strom nicht möglich`);
    const gain = restructure(F, pf, s, x, () => { x.net.mode = { ...x.net.mode, [leg]: mode }; });
    SC.logEntry(F, pf, 'logistik', 'weg', `${SR.LEGS[leg]}: ${SR.MODES[mode].label} (Gewinnniveau ${gain >= 0 ? '+' : '−'}${Math.abs(gain * 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %)`);
  } else if (op === 'carrier') {
    if (x.fleet) throw new Error('Mit eigenem Fuhrpark gibt es keinen Spediteur');
    const offer = carrierOffers(F, pf, `w${pf.reports}`, 2).find((y) => y.id === String(o.offer ?? ''));
    if (!offer) throw new Error('Unbekanntes Angebot');
    pay(SR.SETUP_E * E, 'Spediteurwechsel');
    setCarrier(F, pf, s, x, offer, 'Wechsel');
    x.dec = x.dec.filter((d) => !(d.area === 'logistik' && (d.kind === 'spedwarn' || d.kind === 'spedersatz')));
  } else if (op === 'fleet') {
    const on = o.on !== false && o.on !== 'false';
    if (pf.sector === 'logistics') throw new Error('Logistikfirmen fahren immer mit eigenem Fuhrpark');
    if (!hasFlows(pf)) throw new Error('Eure Branche liefert ohne eigene Transporte');
    if (on) {
      if (!tierOk(pf)) throw new Error('Eigener Fuhrpark ab Mittelstand');
      if (x.fleet) throw new Error('Der Fuhrpark fährt schon');
      pay(Number(F.cfg.firmScFleetCost ?? 0.3) * E, 'Fuhrpark', { kind: 'fuhrpark', what: 'Eigener Fuhrpark' });
      restructure(F, pf, s, x, () => { x.fleet = { day: F.g.day, size: 1 }; });
      SC.logEntry(F, pf, 'logistik', 'fuhrpark', 'Eigener Fuhrpark angeschafft: Fracht −20 %, Diesel über Energie');
    } else {
      if (!x.fleet) throw new Error('Es gibt keinen eigenen Fuhrpark');
      restructure(F, pf, s, x, () => { x.fleet = null; if (!x.net.carrier || x.net.carrier.out) x.net.carrier = { ...makeCarrier(F, pf, `f${F.g.day}`, new Set(), { npcOk: false }), sur: x.lplan.sur ?? 0 }; });
      SC.logEntry(F, pf, 'logistik', 'fuhrpark', `Fuhrpark abgegeben, Kontraktlogistik mit ${x.net.carrier.name}`);
    }
  } else if (op === 'wh') {
    const kind = String(o.kind ?? ''), region = String(o.region ?? '');
    if (!SR.isWh(kind)) throw new Error('Art: Lager, Kühllager, Halle, Verteilzentrum oder Hafenlager');
    if (!SR.LOG_REG.includes(region)) throw new Error('Unbekannte Region');
    if (!tierOk(pf)) throw new Error('Eigene Lager und Verteilzentren ab Mittelstand');
    const W = SR.WH[kind];
    if (W.region && W.region !== region) throw new Error(`${W.label} nur in ${R.REGIONS[W.region]?.label ?? W.region}`);
    if (W.store && W.store !== storeOf(pf)) throw new Error(`${W.label} lohnt sich nur für ${SR.STORES[W.store].label}e Ware`);
    if (storeOf(pf) === 'digital') throw new Error('Digitale Leistungen brauchen kein Lager');
    if (!hasFlows(pf)) throw new Error('Eure Branche liefert ohne eigene Transporte – zusätzliche Lager bringen nichts');
    const extra = x.wh.filter((h) => h.kind !== 'werk').length;
    if (extra >= Number(F.cfg.firmScWhMax ?? 3)) throw new Error(`Höchstens ${Number(F.cfg.firmScWhMax ?? 3)} zusätzliche Lager`);
    if (x.wh.some((h) => h.kind === kind && h.region === region)) throw new Error('Dort gibt es schon ein solches Lager');
    const contract = !siteRegions(pf).has(region);
    pay(W.open * E * (contract ? 1 + SR.WH_CONTRACT : 1), W.label, contract ? null : { kind: 'lager', what: `${W.label} ${R.REGIONS[region]?.label ?? region}` });
    restructure(F, pf, s, x, () => { x.wh.push({ id: `w${hash32(`${pf.id}|${kind}|${region}|${F.g.day}`).toString(36).slice(0, 5)}`, kind, region, cap: W.cap, own: !contract, day: F.g.day }); });
    SC.logEntry(F, pf, 'logistik', 'lager', `${W.label} in ${R.REGIONS[region]?.label ?? region} eröffnet${contract ? ' (Kontraktlager, +20 %)' : ''}`);
  } else if (op === 'whClose') {
    const h = x.wh.find((y) => y.id === String(o.id ?? ''));
    if (!h) throw new Error('Unbekanntes Lager');
    if (h.kind === 'werk') throw new Error('Das Werkslager bleibt');
    restructure(F, pf, s, x, () => { x.wh = x.wh.filter((y) => y !== h); });
    book(F, pf, s, -SR.WH_CLOSE * E, 'logistik');
    // weniger Kapazität: Sicherheitsbestand auf das, was noch hineinpasst
    const cap = capOf(x);
    for (const st of Object.values(x.stock ?? {})) if (st.tgt > cap) { st.tgt = cap; st.days = Math.min(st.days, cap); }
    SC.logEntry(F, pf, 'logistik', 'lager', `${SR.WH[h.kind]?.label ?? h.kind} in ${R.REGIONS[h.region]?.label ?? h.region} geschlossen (Abschreibung)`);
  } else if (op === 'pay') {
    const sup = (x.sup ?? []).find((y) => y.id === String(o.sup ?? ''));
    if (!sup) throw new Error('Unbekannter Lieferant');
    const days = Math.round(Number(o.days));
    if (!SR.isPay(days)) throw new Error('Zahlungsziel 30, 60 oder 90 Tage');
    const old = Number(sup.pay ?? 30);
    if (old === days) throw new Error('Dieses Zahlungsziel gilt schon');
    const dSur = SR.PAY[days].sur - (SR.PAY[old]?.sur ?? 0);
    sup.pay = days;
    sup.payRel = SR.PAY[days].rel;
    if (!sup.npc) sup.rel = clamp((sup.rel0 ??= sup.rel) + SR.PAY[days].rel, 40, 98);
    sup.sur = r6(sup.sur + dSur);
    SC.structuralSur(F, pf, s, Object.fromEntries(Object.entries(sup.ins).map(([i, w]) => [i, w * dSur])));
    SC.logEntry(F, pf, 'einkauf', 'zahlungsziel', `${sup.name}: Zahlungsziel ${days} Tage (Preis ${dSur >= 0 ? '+' : '−'}${Math.abs(dSur * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Punkte)`);
  } else throw new Error('Unbekannte Aktion');
  F.logDecision?.(pf, { kind: 'depth', text: `Logistik: ${x.log[0]?.text ?? op}` });
  if (x.stat) x.stat.player++;
  F.touch?.();
  return F.view(p);
}
/** mögliche Wege eines Stroms (mindestens ein Strom erlaubt ihn) */
function legModes(pf, x, leg) {
  const store = storeOf(pf);
  const hafen = hasKind(x, 'hafen');
  const fl = flowsOf(pf, x).filter((f) => f.leg === leg);
  return Object.keys(SR.MODES).filter((m) => fl.some((f) => SR.modeOk(m, { a: f.a, b: f.b, abroad: !!f.abroad, store, hafen })));
}
/** Lagerkapazität für Sicherheitsbestand (Tage): Werkslager plus Lager */
const capOf = (x) => (x?.wh ?? []).reduce((a, h) => a + (h.cap ?? 0), 0);

/** Spielleitung: Störung der Logistik auslösen (streik, spedinsolvenz, brand) – Testbetrieb */
export function adminEvent(F, pf, kind) {
  if (!logOn(F)) throw new Error('Lager und Logistik (Stufe 2) sind nicht aktiv');
  const s = F.stockOf(pf);
  SC.ensureSup(F, pf, s);
  const x = ensureLog(F, pf, s);
  if (!x.lplan) throw new Error('Die Logistik ist noch nicht eingerichtet');
  if (kind === 'spedinsolvenz') { if (!x.net.carrier || x.fleet) throw new Error('Kein Spediteur'); if (x.net.carrier.out) throw new Error('Schon insolvent'); carrierInsolvent(F, pf, s, x); }
  else if (kind === 'streik') strikeDecision(F, pf, s, x, { until: F.g.day + 2 }, kOf(F, pf, s, x));
  else if (kind === 'brand') warehouseFire(F, pf, s, x);
  else throw new Error('Art: streik, spedinsolvenz oder brand');
  F.touch?.();
  return { kind };
}

// ====================================================================== Ansichten
function logView(F, pf) {
  const x = pf.sc;
  if (!logOn(F) || !x?.lplan) return null;
  const s = F.stockOf?.(pf);
  const g = F.g;
  const dev = s ? logDeviation(F, pf, s, x) : null;
  const E = s?.fund ? C.qE(s) : null;
  const cur = netStats(pf, x, curNet(pf, x));
  const flows = hasFlows(pf);
  const a = x.lacc;
  const tomorrow = dateOf(F, 1), today = dateOf(F, 0);
  const regs = [...new Set([mainRegion(pf), ...x.wh.map((h) => h.region)])];
  const wx = Object.fromEntries(SR.LOG_REG.map((r) => [r, { today: artOn(today, r), tomorrow: artOn(tomorrow, r) }]));
  const w = s ? wcNow(F, pf, s, x) : null;
  const c = x.net.carrier;
  const strike = (g.pop?.strikes ?? []).find((y) => y.sector === 'logistics' && !y.silent && y.until >= g.day);
  return {
    lg: {
      flows, werk: mainRegion(pf), store: storeOf(pf), storeLabel: SR.STORES[storeOf(pf)]?.label ?? '', promise: SR.promiseOf(pf.sector),
      otif: { q: x.otif.q, ref: x.otif.ref, now: a?.n ? r2((a.otif / a.n) * 100) : null, exp: x.lplan.otifExp, best: r2(x.otif.ref + SR.OTIF_BEST), hist: x.otif.hist ?? [], sat: r2(SR.otifInput(x.otif.q, x.otif.ref, Number(F.cfg.firmScOtifK ?? 0.4))) },
      dev: dev ? { ab: Math.round(dev.ab), posten: dev.posten } : null, E: E != null ? Math.round(E) : null, rev: s?.fund ? C.revenueOf(s).q : null,
      plan: { fr: x.lplan.fr, stoer: x.lplan.stoer, verderb: x.lplan.verderb, ratio: x.lplan.ratio, co2: x.lplan.co2Ratio, esg: r2(SR.esgTransport(x.lplan.co2Ratio, Number(F.cfg.firmScEsgK ?? 6))) },
      modes: Object.keys(SR.LEGS).map((leg) => ({ leg, label: SR.LEGS[leg], mode: x.net.mode[leg], std: SR.stdModes(pf.sector)[leg], lead: x.lplan.lead?.[leg] ?? 0, w: r4(x.lplan.w?.[leg] ?? 0), opts: flows ? legModes(pf, x, leg) : [], gain: flows ? Object.fromEntries(legModes(pf, x, leg).map((md) => [md, modeGainE(F, pf, s, x, leg, md)])) : {} })).filter((m) => m.w > 0),
      flowsMap: cur.flows.map((f) => ({ leg: f.leg, a: f.a, b: f.b, w: r4(f.w), mode: f.mode })),
      carrier: c && !x.fleet ? { id: c.id, name: c.name, npc: c.npc, rel: c.rel, sur: c.sur, warn: !!c.warn, out: !!c.out, offers: carrierOffers(F, pf, `w${pf.reports}`, 2).map((o) => ({ ...o, short: carrierShort(o) })) } : null,
      fleet: x.fleet ? { day: x.fleet.day, std: !!x.fleet.std } : null,
      wh: x.wh.map((h) => ({ id: h.id, kind: h.kind, label: SR.WH[h.kind]?.label ?? h.kind, region: h.region, regionLabel: R.REGIONS[h.region]?.label ?? h.region, cap: h.cap, own: h.own !== false })),
      cap: capOf(x), stockMax: Math.max(0, ...Object.values(x.stock ?? {}).map((v) => v.tgt ?? 0)),
      whOpts: Object.entries(SR.WH).filter(([k2, W]) => k2 !== 'werk' && (!W.store || W.store === storeOf(pf))).map(([k2, W]) => ({ kind: k2, label: W.label, note: W.note, open: E ? Math.round(W.open * E) : null, run: W.run, region: W.region ?? null })),
      tierOk: tierOk(pf), whMax: Number(F.cfg.firmScWhMax ?? 3), fleetCost: E ? Math.round(Number(F.cfg.firmScFleetCost ?? 0.3) * E) : null, setup: E ? Math.round(SR.SETUP_E * E) : null,
      sites: [...siteRegions(pf)], regions: regs, wx, strike: strike ? { until: strike.until } : null,
      wc: w ? { inv: Math.round(w.inv), ar: Math.round(w.ar), ap: Math.round(w.ap), nwc: Math.round(w.nwc), delta: Math.round(w.delta), dio: r2(w.dio), dso: r2(w.dso), dpo: r2(w.dpo), ccc: r2(w.ccc), ref: w.ref, kc: r4(kcOf(F, s) * 4), costQ: Math.round(kcOf(F, s) * w.delta), hist: s.fund.bs?.wc?.hist ?? [] } : null,
      pay: (x.sup ?? []).map((y) => ({ id: y.id, name: y.name, pay: Number(y.pay ?? 30) })), payOpts: Object.keys(SR.PAY).map(Number),
      ledger: x.ledger.logistik ?? 0,
    },
  };
}
/** öffentlich (Karte, Porträt): Werk und Lager mit Region und Art – keine Verträge, keine Bestände (Entscheidung 7) */
export function whPublic(F, pf) {
  const x = pf.sc;
  if (!logOn(F) || !x?.wh?.length) return null;
  return x.wh.map((h) => ({ kind: h.kind, label: SR.WH[h.kind]?.label ?? h.kind, region: h.region }));
}
function adminRowLog(F, pf) {
  const x = pf.sc;
  if (!x?.lplan) return null;
  return { log: { wege: x.net.mode, spediteur: x.net.carrier ? `${x.net.carrier.name}${x.net.carrier.npc ? ` (${x.net.carrier.npc})` : ''}${x.net.carrier.out ? ', insolvent' : ''}` : null, fuhrpark: !!x.fleet,
    lager: x.wh.map((h) => `${SR.WH[h.kind]?.label ?? h.kind} ${h.region}`), lieferquote: x.otif.q, bezug: x.otif.ref, fracht: x.lplan.fr, ledger: x.ledger.logistik ?? 0, wcDelta: F.stockOf?.(pf)?.fund?.bs?.wc?.delta ?? null, ereignisse: x.lev ?? {} } };
}
function diagLog(F, list) {
  if (!logOn(F)) return null;
  let firms = 0, n = 0, sumAb = 0, otif = 0, otifRef = 0, ccc = 0, cccN = 0, fleet = 0, wh = 0, delta = 0;
  const ev = {}, modes = {};
  for (const pf of list) {
    const x = pf.sc;
    if (!x?.lplan) continue;
    firms++;
    otif += x.otif.q ?? 0; otifRef += x.otif.ref ?? 0;
    if (x.fleet) fleet++;
    wh += x.wh.filter((h) => h.kind !== 'werk').length;
    for (const [k, v] of Object.entries(x.lev ?? {})) ev[k] = (ev[k] ?? 0) + v;
    for (const m of Object.values(x.net.mode ?? {})) modes[m] = (modes[m] ?? 0) + 1;
    const b = F.stockOf?.(pf)?.fund?.bs;
    if (b?.wc && Number.isFinite(b.wc.ccc)) { ccc += b.wc.ccc - (b.wc.ref?.ccc ?? b.wc.ccc); cccN++; delta += b.wc.delta ?? 0; }
    for (const h of x.hist ?? []) if (h.E > 0 && h.posten?.some((p) => p.area === 'logistik')) { n++; sumAb += (h.ab?.logistik ?? 0) / h.E; }
  }
  return { logistik: { firmen: firms, lieferquote: firms ? r2(otif / firms) : null, bezug: firms ? r2(otifRef / firms) : null, fuhrpark: fleet, zusatzlager: wh, wege: modes, ereignisse: ev,
    abweichungJeE: n ? r4(sumAb / n) : null, quartale: n, cccUeberGrundwert: cccN ? r2(ccc / cccN) : null, kapitalbindungDelta: Math.round(delta) } };
}

/** Eingang „Lieferquote“ der Zielzufriedenheit (firmclients) – 0 ohne Stufe 2 */
export function otifIn(F, pf) {
  if (!logOn(F) || !pf?.sc?.otif) return 0;
  return SR.otifInput(pf.sc.otif.q, pf.sc.otif.ref, Number(F.cfg.firmScOtifK ?? 0.4));
}
/** Teil „Transport“ des Verantwortungs-Ratings (firmesg) – null ohne Stufe 2 */
export function esgPart(F, pf) {
  if (!logOn(F) || !pf?.sc?.lplan || !hasFlows(pf)) return null;
  return SR.esgTransport(pf.sc.lplan.co2Ratio ?? 1, Number(F.cfg.firmScEsgK ?? 6));
}

// ====================================================================== Anmeldung bei firmsc.js
registerStage({
  day: (F, pf, s) => logDay(F, pf, s),
  quarter: (F, pf, s, entry) => logQuarter(F, pf, s, entry),
  shift(pf, d) {
    const x = pf.sc;
    if (!x) return;
    for (const h of x.wh ?? []) if (Number.isFinite(h.day)) h.day += d;
    if (x.fleet && Number.isFinite(x.fleet.day)) x.fleet.day += d;
    const c = x.net?.carrier;
    if (c) { if (Number.isFinite(c.since)) c.since += d; if (c.out && Number.isFinite(c.out.day)) c.out.day += d; }
    if (x.lmode) { if (x.lmode.wx && Number.isFinite(x.lmode.wx.day)) x.lmode.wx.day += d; if (Number.isFinite(x.lmode.seen)) x.lmode.seen += d; }
    for (const e of x.dec ?? []) if (e.kind === 'unwetter' && Number.isFinite(Number(e.ref))) e.ref = `${Number(e.ref) + d}`;
  },
  view: (F, pf) => logView(F, pf),
  adminRow: (F, pf) => adminRowLog(F, pf),
  diag: (F, list) => diagLog(F, list),
  /** ab Stufe 2: Lagerkosten nach Lagerart, Kühllager und Halle – ohne Finanzierungspauschale (die trägt die Kapitalbindung) */
  holdRate(F, pf, store) {
    const x = pf?.sc;
    if (!logOn(F) || !x?.lplan) return null;
    return SR.holdRateWh(store, { kuehl: hasKind(x, 'kuehl'), halle: hasKind(x, 'halle') });
  },
  stockCap(F, pf) { const x = pf?.sc; return logOn(F) && x?.lplan ? capOf(x) : null; },
});

// ====================================================================== „Mein Tag“: Lager voll (im Blick, zählt zum Deckel)
registerTodo('firmscLog', (g, p) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  const x = pf?.sc;
  if (!x?.lplan || pf.status === 'closed' || !SC.todoOwner(F, pf, p, 'logistik') || !logOn(F) || x.auto?.logistik === 'ruhe') return [];
  const max = Math.max(1, Math.round(Number(F.cfg.firmScTodoMax ?? 3)));
  const low = Object.values(x.stock ?? {}).some((v) => v.tgt >= 5 && v.days < SR.STOCK_LOW) ? 1 : 0;
  if ((x.dec?.length ?? 0) + low >= max) return [];
  const cap = capOf(x);
  const full = Object.values(x.stock ?? {}).some((v) => v.tgt >= cap && cap > 0 && v.tgt > 0);
  if (!full) return [];
  return [{ id: `firm-sc-lager-${pf.id}`, group: 'watch', icon: 'alarm', title: `${pf.name}: Lager voll`, detail: `Der Sicherheitsbestand füllt die Lagerkapazität (${cap} Tage). Mehr Bestand braucht ein weiteres Lager.`, target: { view: 'gruender', area: 'geschaeft/logistik' } }];
});
