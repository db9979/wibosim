// Lieferkette der Spielerfirmen, Stufe 3: Vertrieb (docs/LIEFERKETTE.md Abschnitt 6).
//
// Anfragen kommen über das Quartal herein (fester Zufall), die Firma macht ein Angebot (Standard, entgegenkommend, hart,
// mit Expresslieferung, wenn Bestand oder Verteilzentrum es tragen), der Kunde schließt ab, macht ein Gegenangebot oder
// sagt ab. Dazu Vertriebswege (direkt, Händler, online, Ausland), Forderungen mit Ausfallrisiko, Kreditversicherung und
// Factoring. Mögliche Großkunden kommen über die Pipeline (firmclients: Neukunden), bestehende Großkunden fragen mehr an.
//
// Grundsätze (Abschnitt 1, 2.6) wie Einkauf und Logistik:
//  – Wirkung nur über Kasse (C.book), Gewinnniveau (C.level) und Neubewertung (C.mut), nie auf den Kurs.
//  – Das Gewinnniveau trägt den Plan: Die Pipeline ist Teil des heutigen Geschäfts. Jede Anfrage hat bei ihrem Eingang
//    einen Plan (Erwartung unter dem Autopiloten, salesrules.leadEV); die Kasse bucht je Quartal Ist gegen Plan, gedeckelt.
//    Unter dem Autopiloten ist die Abweichung per Bauart im Mittel 0, keine feste Politik schlägt ihn im Mittel.
//  – Strukturelle Entscheidungen (Vertriebswege, Absicherung der Forderungen) wirken ab dem nächsten Bericht dauerhaft
//    über C.level und werden jedes Quartal nachgeführt (wie die laufenden Kosten der Logistik).
//  – Forderungen: Unterschied zum Branchengrundwert geht in bs.wc.ar (firmlog.wcNow über den Haken dAr), ohne Sprung.
//  – Fester Zufall über scRand (Anfrage, Runde), kein Math.random; eine Entscheidung ist endgültig.
import * as SL from './salesrules.js';
import * as SR from './scrules.js';
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as SC from './firmsc.js';
import * as SCL from './firmlog.js';
import * as CL from './firmclients.js';
import { scInside } from './firminside.js';
import { registerTodo } from './todo.js';
import { registerStage, registerKind } from './scstages.js';   // nicht über SC: Importkreis
import { clamp, r2 } from './util.js';

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const qdOf = (F) => Math.max(1, Number(F.cfg.quarterDays ?? 21));
/** Vertrieb aktiv (Stufe ≥ 3) */
export const salesOn = (F) => SC.stage(F) >= 3;
const DONE = 12;
const fmtE = (v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) >= 1e8 ? 0 : 1 })} Mio. €`
  : `${Math.round(v).toLocaleString('de-DE')} €`);
const pct = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

// ====================================================================== Kennzahlen
const marginOf = (pf) => pf.sc?.lplan?.margin ?? 0.08;
/** Umsatz je Quartal (Quartalsgewinn ÷ Marge) */
const revOf = (pf, E) => Math.max(0, E) / Math.max(0.01, marginOf(pf));
const kcOf = (F, s) => (fin(s?.fund?.bs?.kd, 0.04) + Number(F.cfg.firmScWcSpread ?? 0.02)) / 4;
const pd60Of = (F) => clamp(Number(F.cfg.firmScPd60 ?? 0.008), 0, 0.05);
const lossKOf = (F) => clamp(Number(F.cfg.firmClientLossK ?? 0.5), 0, 1);
const abroadOf = (pf) => pf.abroad?.markets?.length ?? 0;
/** Pipeline-Deckungsbeitrag je Quartal (Plan): K_PIPE · σ_Branche · E */
const pdbOf = (pf, E) => SL.K_PIPE * (SR.scOf(pf.sector).pipe ?? 0.2) * Math.max(0, E);
/** Pipeline-Umsatz je Quartal (für Wege und Forderungen der Wege) */
const pipeRevOf = (pf, E) => pdbOf(pf, E) / SL.CLS_SALES.mittel.m;
/** Fracht je Umsatz (Plan der Logistik) */
function frOf(pf, E) {
  const U = revOf(pf, E);
  return U > 0 ? clamp(fin(pf.sc?.lplan?.fr) / U, 0, 0.2) : 0;
}
/** Forderungen des Stammgeschäfts im Risiko (Anteil POOL_K der üblichen Forderungen, viele kleine Schuldner) */
function poolOf(pf, E) {
  const w = SR.wcOf({ E, margin: marginOf(pf), sector: pf.sector });
  return w ? SL.POOL_K * w.ar : 0;
}
/** Anteil des erwarteten Ausfalls, der bei der Firma bleibt (Versicherung 20 %, Factoring 0) */
const elKOf = (mode) => (mode === 'versicherung' ? 1 - SL.INSURE_COVER : mode === 'factoring' ? 0 : 1);
const insureFee = (F) => clamp(Number(F.cfg.firmScInsureFee ?? 0.0045), 0, 0.02);
/** Factoring-Gebühr je Quartal: Grundgebühr plus Zinsanteil über 5 % (der Factor finanziert die Forderungen) */
const factorFee = (F, s) => clamp(Number(F.cfg.firmScFactorFee ?? 0.02), 0, 0.05) + ((fin(s?.fund?.bs?.kd, 0.05) - 0.05) / 4) * SL.FACTOR_DSO;
const kOf = (F, pf, s, x) => {
  const E = C.qE(s);
  return { fr: frOf(pf, E), kc: kcOf(F, s), pd60: pd60Of(F), G: SL.GK_SHARE * lossKOf(F) * SL.GK_H * Math.max(0, E), elK: elKOf(x.ar?.mode) };
};
/** Expresslieferung möglich: Ware fließt und ein Verteilzentrum oder mindestens 5 Tage Sicherheitsbestand */
function fastOkOf(pf, x) {
  if (!(SCL.freightBase(pf, 1) > 0)) return false;
  if ((x.wh ?? []).some((h) => h.kind === 'verteil')) return true;
  return Object.values(x.stock ?? {}).some((v) => (v.days ?? 0) >= 5);
}
/** Konjunktur: Abweichung der Branchenstimmung von ihrem gleitenden Mittel */
const moodOf = (F, pf) => fin(F.g?.macro?.sectorMood?.[pf.sector], 0);
const cycDev = (F, pf, x) => clamp(moodOf(F, pf) - fin(x.sales?.ema, moodOf(F, pf)), -1, 1);
/** Preiskampf (2 Quartale): Angreifer braucht 2 Punkte weniger Rabatt, die übrigen Firmen der Branche 2 mehr */
function warShift(F, pf) {
  const recent = (y) => y.lastWar != null && (y.reports ?? 0) - y.lastWar < 2;
  if (recent(pf)) return -2;
  const rival = (F.active?.() ?? F.list ?? []).some((y) => y !== pf && y.sector === pf.sector && y.status !== 'closed' && recent(y));
  return rival ? 2 : 0;
}
const vpOf = (pf) => R.keyOf?.(pf, 'vertrieb') ?? null;

// ====================================================================== Zustand und Migration (Abschnitt 6.12)
/**
 * Stufe 3 anlegen (Migration v3 → 4 und Neugründung): leere Pipeline, Vertriebswege nach Branchenstandard, keine
 * Absicherung, Konjunkturmittel = heutige Stimmung. Kein C.level, keine Buchung, Forderungsunterschied 0.
 */
export function ensureSales(F, pf, s) {
  const x = SC.ensure(F, pf);
  if (x.sales && x.chan && x.ar && Array.isArray(x.pipe)) return x;
  if (!s?.fund) return x;
  const std = SL.stdMix(pf.sector, { abroad: abroadOf(pf) });
  x.pipe = [];
  x.chan = { mix: { ...std }, base: { ...std }, next: null, lvl: 0 };
  x.ar = { mode: 'keine', next: null, items: [], lvl: 0 };
  x.sales = { seq: 0, ema: moodOf(F, pf), acc: newAcc(), funnel: newFunnel(), prev: null, done: [], ev: {}, day: F.g?.day ?? 0 };
  x.v = Math.max(x.v ?? 1, SL.SALES_V);
  SC.logEntry(F, pf, 'vertrieb', 'anlegen', `Vertrieb eingerichtet: Wege ${chanTxt(x.chan.mix)}, Forderungen ohne Absicherung`);
  return x;
}
function newAcc() { return { n: 0, std: 0, planStd: 0, rab: 0, planRab: 0, cap: 0, planAr: 0, lossItems: 0, lossPool: 0, planPool: 0, ins: 0 }; }
function newFunnel() { return { anfragen: 0, angebote: 0, abschluesse: 0, verloren: 0, umsatz: 0, db: 0 }; }
const chanTxt = (mix) => Object.entries(SL.mixShares(mix)).filter(([, v]) => v > 0).map(([c, v]) => `${SL.CHANNELS[c].label} ${Math.round(v * 100)} %`).join(', ');
const evCount = (x, k) => { x.sales.ev[k] = (x.sales.ev[k] ?? 0) + 1; };

// ====================================================================== Anfragen (Abschnitt 6.3)
/** Produkte mit Stückrechnung, gewichtet nach laufendem Beitrag (Stammgeschäft mindestens 1 %) */
function prodsOf(pf) {
  return (pf.products ?? []).filter((p) => p.u && SL.CLS_SALES[p.cls]).map((p) => ({ p, w: Math.max(0.01, fin(p.cur)) }));
}
/** mittlere Mengenfaktoren der Preisklassen (gewichtet) */
function volOf(prods) {
  const sw = prods.reduce((a, y) => a + y.w, 0);
  return sw > 0 ? prods.reduce((a, y) => a + y.w * SL.clsSales(y.p.cls).vol, 0) / sw : 1;
}
const pickW = (list, u, w = (y) => y.w) => {
  const sw = list.reduce((a, y) => a + w(y), 0);
  let a = 0;
  for (const y of list) { a += w(y) / sw; if (u < a) return y; }
  return list.at(-1);
};
/** Anfragen je Quartal (Erwartung) */
export function leadsPerQ(F, pf) {
  const prods = prodsOf(pf);
  return SL.leadsQ(Number(F.cfg.firmScLeadsQ ?? 4), pf.brand?.value ?? 50, prods.length ? volOf(prods) : 1);
}
/**
 * Neue Anfrage: Herkunft, Kunde, Produkt, Weg, Größe, Bonität, Bedarf (verdeckt), Plan und Empfehlung. o.gk: möglicher
 * Großkunde (aus firmclients); o.src erzwingt die Herkunft (Spielleitung).
 */
function newLead(F, pf, s, x, o = {}) {
  const E = C.qE(s);
  if (!(E > 0)) return null;
  const prods = prodsOf(pf);
  if (!prods.length) return null;
  const id = `l${++x.sales.seq}`;
  const u = (...k) => SC.scRand(F, pf, 'lead', id, ...k);
  const shares = SL.mixShares(x.chan.mix);
  // Weg nach Mischung; Herkunft folgt dem Weg (Ausland, Händler), sonst Großkunde oder Neukunde
  let chan = o.gk ? 'direkt' : pickW(Object.entries(shares).map(([c, w]) => ({ c, w })), u('chan')).c;
  const clients = CL.on(F) ? CL.ensure(pf, F).list : [];
  let src = o.gk ? 'gk' : chan === 'export' ? 'ausland' : chan === 'haendler' ? 'haendler' : u('src') < SL.SRC.kunde / (SL.SRC.kunde + SL.SRC.neu) ? 'kunde' : 'neu';
  if (o.src && ['kunde', 'neu', 'ausland', 'haendler'].includes(o.src)) { src = o.src; chan = src === 'ausland' && SL.chanAllowed('export', pf.sector, { abroad: abroadOf(pf) }) ? 'export' : src === 'haendler' ? 'haendler' : 'direkt'; }
  if (src === 'kunde' && !clients.length) src = 'neu';
  if (src === 'ausland' && chan !== 'export') src = 'neu';
  const client = src === 'kunde' ? pickW(clients, u('client'), (c) => Math.max(0.001, c.share)) : null;
  const pr = pickW(prods, u('prod')).p;
  const cls = pr.cls;
  const cs = SL.clsSales(cls);
  const size = SL.sizeOf(u('size'), chan);
  // Größe: Pipeline-Deckungsbeitrag ÷ (Anfragen × Marge × übliche Abschlussquote) – die Klasse ändert Zahl und Größe
  const n = Math.max(0.5, leadsPerQ(F, pf));
  const R0 = (pdbOf(pf, E) / (n * cs.m * 0.7)) * size;
  const rating = src === 'kunde' ? 'B' : SL.ratingOf(u('rating'));
  const need = SL.needOf(u('nd'), u('nt'));
  const name = client?.name ?? CL.clientName(pf.sector, rnd(F, pf, id), clients.map((c) => c.name));
  const fastOk = fastOkOf(pf, x);
  const L = { R: R0, m: cs.m, chan, rating, gk: !!o.gk };
  const ctx = { cls, q: fin(pr.q, 60), sat: client ? client.sat : 65, brand: pf.brand?.value ?? 50, fit: SL.chanFit(chan, { sector: pf.sector, brand: pf.brand?.value ?? 50, abroad: abroadOf(pf) }), fastOk };
  const k = kOf(F, pf, s, x);
  const rec = SL.recOffer(L, ctx, k);
  const P = fin(pr.u?.P, 0);
  const lead = {
    id, src, client: client?.id ?? null, name, prod: pr.id, prodName: pr.name, cls, chan, R: Math.round(R0), m: cs.m, qty: P > 0 ? Math.max(1, Math.round(R0 / P)) : null,
    unit: P > 0 ? (Math.round(R0 / P) === 1 ? pr.u.unit : pr.u.units) : null, rating, need, ctx, gk: !!o.gk, fastOk,
    stage: 'anfrage', offer: null, round: 0, day: F.g.day, due: F.g.day + dealDays(F), rec: rec.o.id,
    plan: { ev: rec.e.ev, db: rec.e.db, ar: rec.e.ar, std: rec.e.std, rab: rec.e.rab, p: r4(rec.e.p), gk: rec.e.gk }, k: { fr: k.fr, kc: k.kc, pd60: k.pd60, elK: k.elK },
  };
  // Vertriebsvorstand: verrauschte Einschätzung des Bedarfs (nur Anzeige; je stärker, desto genauer)
  const vp = vpOf(pf);
  if (vp) {
    const sd = 4 / (1 + Math.max(0, R.keyPow(vp)));
    lead.vp = { d: clamp(Math.round(need.d + sd * SC.scNormal(F, pf, 'vp', id, 'd')), 0, 15), t: clamp(Math.round((need.t + 30 * sd * SC.scNormal(F, pf, 'vp', id, 't') / 4) / 30) * 30, 30, 90) };
  }
  x.pipe.push(lead);
  x.sales.funnel.anfragen++;
  evCount(x, lead.src);
  offerDecision(F, pf, s, x, lead);
  return lead;
}
/** fester Zufall als Funktion (Namen) */
function rnd(F, pf, id) { let i = 0; return () => SC.scRand(F, pf, 'name', id, i++); }
const dealDays = (F) => Math.max(1, Math.round(Number(F.cfg.firmScDealDays ?? 2)));
const dealMax = (F) => Math.max(1, Math.round(Number(F.cfg.firmScDealMax ?? 2)));
const openSales = (x) => (x.dec ?? []).filter((d) => d.area === 'vertrieb').length;
const qtyTxt = (L, f = 1) => (L.qty ? `${Math.max(1, Math.round(L.qty * f)).toLocaleString('de-DE')} ${L.unit ?? ''}`.trim() : fmtE(L.R * f));
const termsTxt = (o) => `${Math.round(o.d * 100)} % Rabatt, ${o.t} Tage Zahlungsziel${o.fast ? ', Expresslieferung' : ''}`;

/** Entscheidung „Angebot“: Möglichkeiten mit geschätzter Chance und Wert (Bedarf verdeckt: über alle Bedarfe gerechnet) */
function offerDecision(F, pf, s, x, L) {
  const opts = SL.offerOpts(L.fastOk).map((o) => {
    const e = SL.leadEV(L, o, L.ctx, { ...L.k, G: kOf(F, pf, s, x).G });
    const base = SL.OFFERS[o.id.replace(/_x$/, '')];
    return { id: o.id, label: `${base.label}${o.fast ? ' mit Express' : ''}`, short: `${termsTxt(o)} · Chance etwa ${pct(e.p)} · erwarteter Deckungsbeitrag ${fmtE(e.db - e.ar)}`, p: r4(e.p), ev: Math.round(e.db - e.ar) };
  });
  const who = L.src === 'kunde' ? `Großkunde ${L.name}` : L.gk ? `${L.name} (möglicher Großkunde)` : `${L.name} (${SL.SRC_LABEL[L.src]})`;
  const vp = L.vp ? ` Einschätzung des Vertriebsvorstands: braucht etwa ${L.vp.d} % Rabatt und ${L.vp.t} Tage Zahlungsziel.` : '';
  const text = `${who} fragt ${qtyTxt(L)} ${L.prodName} an (Listenwert ${fmtE(L.R)}, Weg ${SL.CHANNELS[L.chan].label}, Bonität ${L.src === 'kunde' ? L.rating : 'unbekannt'}).${vp}`;
  const d = SC.addDecision(F, pf, s, { area: 'vertrieb', kind: 'angebot', ref: L.id, title: `Anfrage: ${L.name}`, text, opts, rec: L.rec, due: L.due, auto: openSales(x) >= dealMax(F) });
  if (d && x.pipe.includes(L) && L.stage === 'anfrage') L.decId = d.id;
}

// ====================================================================== Abschluss (Abschnitt 6.4, 6.5)
const leadOf = (x, id) => (x?.pipe ?? []).find((y) => y.id === id) ?? null;
/** tatsächlicher Bedarf (Preiskampf verschiebt den Rabatt) */
const needNow = (F, pf, L) => ({ d: clamp(L.need.d + warShift(F, pf), 0, 20), t: L.need.t });

registerKind('angebot', {
  apply(F, pf, s, d, o, by) {
    const x = pf.sc;
    const L = leadOf(x, d.ref);
    if (!L || L.stage !== 'anfrage') return;
    if (!salesOn(F) || !s?.fund) { drop(x, L); return; }
    const off = SL.offerById(o?.id, L.fastOk) ?? SL.offerById(L.rec, L.fastOk);
    L.offer = { id: off.id, d: off.d, t: off.t, fast: off.fast };
    L.by = by === 'auto' ? 'auto' : 'spieler';
    L.stage = 'angebot';
    x.sales.funnel.angebote++;
    const need = needNow(F, pf, L);
    const p = SL.chance(L.offer, need, L.ctx);
    if (SC.scRand(F, pf, 'deal', L.id, 0) < p) return win(F, pf, s, x, L, L.offer, 'angebot');
    if (SL.counterOk(L.offer, need)) return counter(F, pf, s, x, L, need);
    lose(F, pf, s, x, L, false);
  },
});
registerKind('gegenangebot', {
  apply(F, pf, s, d, o) {
    const x = pf.sc;
    const L = leadOf(x, d.ref);
    if (!L || L.stage !== 'verhandlung') return;
    if (!salesOn(F) || !s?.fund) { drop(x, L); return; }
    const c = L.counter;
    if (o?.id === 'annehmen') return win(F, pf, s, x, L, { d: c.d / 100, t: c.t, fast: !!L.offer.fast }, 'gegenangebot');
    if (o?.id === 'mitte') {
      const mid = SL.midOf(L.offer, c);
      if (SC.scRand(F, pf, 'deal', L.id, 1) < SL.MID_P) return win(F, pf, s, x, L, mid, 'mitte');
      return lose(F, pf, s, x, L, false);
    }
    lose(F, pf, s, x, L, true);
  },
});
/** Gegenangebot des Kunden: genau sein Bedarf; Empfehlung nach dem höchsten erwarteten Wert */
function counter(F, pf, s, x, L, need) {
  L.stage = 'verhandlung';
  L.round = 1;
  L.counter = { d: need.d, t: need.t };
  const k = { ...L.k, G: kOf(F, pf, s, x).G };
  const Lv = { R: L.R, m: L.m, chan: L.chan, rating: L.rating, gk: L.gk };
  const ch = SL.counterChoice(Lv, L.offer, need, k);
  const acc = SL.dealVal(Lv, { d: need.d / 100, t: need.t, fast: L.offer.fast }, k);
  const mid = SL.midOf(L.offer, need);
  const mv = SL.dealVal(Lv, mid, k);
  const opts = [
    { id: 'annehmen', label: 'Annehmen', short: `${need.d} % Rabatt, ${need.t} Tage – sicherer Abschluss, Deckungsbeitrag ${fmtE(acc.db - acc.ar)}` },
    { id: 'mitte', label: 'In der Mitte treffen', short: `${termsTxt(mid)} – Chance ${pct(SL.MID_P)}, Deckungsbeitrag bei Abschluss ${fmtE(mv.db - mv.ar)}` },
    { id: 'ablehnen', label: 'Ablehnen', short: L.src === 'kunde' ? 'kein Abschluss, der Großkunde ist verstimmt' : 'kein Abschluss' },
  ];
  const text = `${L.name} schreibt: „Ihr Angebot (${termsTxt(L.offer)}) passt fast. Mit ${need.d} % Rabatt und ${need.t} Tagen Zahlungsziel kommen wir zusammen.“`;
  const d = SC.addDecision(F, pf, s, { area: 'vertrieb', kind: 'gegenangebot', ref: L.id, title: `Gegenangebot: ${L.name}`, text, opts, rec: ch.opt, due: F.g.day + dealDays(F), auto: openSales(x) >= dealMax(F) });
  if (d && L.stage === 'verhandlung') L.decId = d.id;
}
/** Plan der Anfrage ins Quartal (gewonnen oder verloren) */
function settlePlan(x, L) {
  const a = x.sales.acc;
  a.planStd += L.plan.std; a.planRab += L.plan.rab; a.planAr += L.plan.ar;
}
function finish(x, L, out) {
  x.pipe = x.pipe.filter((y) => y !== L);
  x.sales.done = [{ id: L.id, name: L.name, prod: L.prodName, src: L.src, chan: L.chan, out, day: L.day, end: null, R: L.R, offer: L.offer?.id ?? null, by: L.by ?? null, terms: L.terms ?? null, db: L.dbAct != null ? Math.round(L.dbAct) : null, plan: Math.round(L.plan.db - L.plan.ar) }, ...x.sales.done].slice(0, DONE);
}
function drop(x, L) { x.pipe = x.pipe.filter((y) => y !== L); }
/**
 * Abschluss zu Bedingungen o: Menge mit Konjunktur (Händler ruhiger), Retouren online (5–15 %), Rabatt, Express,
 * Kapitalkosten des Zahlungsziels; Forderung mit Ausfallrisiko (ohne Factoring); Großkunde zufriedener bzw. neu.
 */
function win(F, pf, s, x, L, o, how) {
  const g = F.g, qd = qdOf(F);
  const ch = SL.CHANNELS[L.chan] ?? SL.CHANNELS.direkt;
  const cyc = SL.cycFactor(L.cls, cycDev(F, pf, x) * (L.chan === 'haendler' ? ch.var : 1));
  const ret = ch.ret > 0 ? ch.ret * (0.5 + SC.scRand(F, pf, 'ret', L.id)) : 0;
  const R1 = L.R * cyc, fr = L.k.fr;
  const std = R1 * (L.m * ch.cf - ret * SL.RET_COST - (ch.fr - 1) * fr);
  const rab = R1 * (o.d - 0.05) + (o.fast ? SL.EXPRESS * fr * R1 : 0);
  const A = R1 * (1 - o.d);
  const cap = A * SL.capOf(o.t, kcOf(F, s));
  const a = x.sales.acc;
  a.std += std; a.rab += rab; a.cap += cap;
  settlePlan(x, L);
  L.terms = { d: r4(o.d), t: o.t, fast: !!o.fast };
  L.dbAct = std - rab - cap;
  const f = x.sales.funnel;
  f.abschluesse++; f.umsatz += A; f.db += std - rab;
  if (x.ar.mode !== 'factoring' && A > 0) {
    // Zahlungseingang zur Fälligkeit, schwache Bonität manchmal ein paar Tage später
    const due = g.day + Math.max(1, Math.round((o.t / 90) * qd));
    const late = Math.floor(SC.scRand(F, pf, 'pay', L.id) * (L.rating === 'C' ? 6 : L.rating === 'B' ? 3 : 1));
    x.ar.items.push({ id: L.id, name: L.name, client: L.client, amt: Math.round(A), t: o.t, rating: L.rating, pd: SL.pdOf(o.t, L.rating, pd60Of(F)), day: g.day, due, pay: due + late });
    if (x.ar.items.length > 60) x.ar.items = x.ar.items.slice(-60);
  }
  // Großkunden: bestehender zufriedener, neuer über die Pipeline
  if (L.client) satMove(F, pf, L.client, SL.satWin(L.plan.p));
  if (L.gk && CL.on(F)) {
    const c = CL.addClient(F, pf, s, 'Anfrage gewonnen', rnd(F, pf, `${L.id}gk`));
    if (c) evCount(x, 'grosskunde');
  }
  SC.logEntry(F, pf, 'vertrieb', 'abschluss', `Abschluss mit ${L.name}: ${qtyTxt(L, cyc)} ${L.prodName}, ${termsTxt(o)}${how === 'gegenangebot' ? ' (Gegenangebot angenommen)' : how === 'mitte' ? ' (in der Mitte getroffen)' : ''}`);
  finish(x, L, 'abschluss');
  F.touch?.();
}
function lose(F, pf, s, x, L, byUs) {
  settlePlan(x, L);
  L.dbAct = 0;
  x.sales.funnel.verloren++;
  if (L.client) satMove(F, pf, L.client, SL.satLoss(L.plan.p, byUs));
  SC.logEntry(F, pf, 'vertrieb', 'verloren', `${L.name}: ${byUs ? 'Gegenangebot abgelehnt' : 'kein Abschluss'} (${L.prodName})`);
  finish(x, L, byUs ? 'abgelehnt' : 'verloren');
  F.touch?.();
}
function satMove(F, pf, id, dv) {
  const c = pf.clients?.list?.find((y) => y.id === id);
  if (c && Number.isFinite(dv)) c.sat = Math.round(clamp(c.sat + dv, 0, 100));
}

// ====================================================================== Takt
/** ein Handelstag Vertrieb: neue Anfragen (fest je Tag), Forderungen (Ausfälle, Zahlungseingang) */
function salesDay(F, pf, s) {
  if (!salesOn(F)) { salesOff(F, pf, s); return; }
  if (!s?.fund) return;
  const x = ensureSales(F, pf, s);
  if (!x.sales) return;
  if (x.sales.off) delete x.sales.off;   // wieder eingeschaltet: Wege und Absicherung wirken ab dem nächsten Bericht
  const g = F.g, qd = qdOf(F), day = g.day;
  x.sales.acc.n++;
  // Anfragen: Erwartung je Tag, ganzzahliger Teil sicher, Rest mit festem Zufall
  if (C.qE(s) > 0 && pf.status !== 'ipo') {
    const lam = leadsPerQ(F, pf) / qd;
    const n = Math.floor(lam) + (SC.scRand(F, pf, 'leads', day) < lam - Math.floor(lam) ? 1 : 0);
    for (let i = 0; i < n; i++) newLead(F, pf, s, x, {});
  }
  // Forderungen der Abschlüsse: Ausfall je Tag (pd je Quartal ÷ Handelstage), sonst bei Fälligkeit bezahlt
  const elK = elKOf(x.ar.mode);
  const E = C.qE(s);
  for (const it of [...x.ar.items]) {
    if (SC.scRand(F, pf, 'ar', it.id, day) < it.pd / qd) {
      const loss = it.amt * SL.LGD * elK;
      x.sales.acc.lossItems += loss;
      x.ar.items = x.ar.items.filter((y) => y !== it);
      evCount(x, 'ausfall');
      SC.logEntry(F, pf, 'vertrieb', 'ausfall', `Forderungsausfall: ${it.name} zahlt nicht (${fmtE(it.amt)} offen, Verlust ${fmtE(loss)}${elK < 1 ? ', versichert' : ''})`);
      if (it.client && E > 0) scInside(F, pf, s, -loss / E, 'auftragsverlust', `Großkunde ${it.name} zahlt nicht (Forderung ${fmtE(it.amt)})`, 'vertrieb', { oneOff: true });
    } else if (day >= (it.pay ?? it.due)) x.ar.items = x.ar.items.filter((y) => y !== it);
  }
  // Forderungen des Stammgeschäfts: viele kleine Schuldner, im Mittel genau die Planquote
  if (elK > 0 && E > 0) {
    const pool = poolOf(pf, E);
    const lam = (SL.POOL_N * pd60Of(F)) / qd;
    if (pool > 0 && SC.scRand(F, pf, 'pool', day) < lam) {
      const loss = (pool / SL.POOL_N) * SL.LGD * elK;
      x.sales.acc.lossPool += loss;
      evCount(x, 'ausfall');
      SC.logEntry(F, pf, 'vertrieb', 'ausfall', `Forderungsausfall im Stammgeschäft: ein Kunde zahlt nicht (Verlust ${fmtE(loss)})`);
    }
    x.sales.acc.planPool += (pool * pd60Of(F) * SL.LGD * elK) / qd;
  }
  // abgelaufene Anfragen ohne Entscheidung (Schutz): Autopilot
  for (const L of [...x.pipe]) if (L.stage === 'anfrage' && !(x.dec ?? []).some((d) => d.ref === L.id && d.area === 'vertrieb') && day > L.due + 1) drop(x, L);
}

/**
 * Rückstufung unter Stufe 3: dauerhafte Wirkung von Wegen und Absicherung zurück auf neutral (C.level), offene Anfragen
 * und das laufende Quartal verfallen ohne Buchung, Forderungen der Abschlüsse gelten als bezahlt. Schaltet die Spielleitung
 * wieder hoch, beginnt der Vertrieb mit den alten Wegen (Wirkung ab dem nächsten Bericht wieder über syncLevel).
 */
export function salesOff(F, pf, s) {
  const x = pf.sc;
  if (!x?.sales || x.sales.off) return;
  if (s?.fund) {
    for (const obj of [x.chan, x.ar]) {
      const cur = fin(obj?.lvl);
      if (Math.abs(cur) > 1e-9) C.mut(F, pf, s, () => C.level(s, 1 / (1 + cur) - 1), 'vertrieb');
      if (obj) obj.lvl = 0;
    }
  }
  x.pipe = [];
  x.ar.items = [];
  x.ar.next = null; x.chan.next = null;
  x.sales.acc = newAcc();
  x.sales.funnel = newFunnel();
  x.sales.off = true;
  SC.logEntry(F, pf, 'vertrieb', 'aus', 'Vertrieb abgeschaltet: Wege und Absicherung ohne Wirkung, offene Anfragen verfallen');
}

/** Quartalsbericht: Abweichung Vertrieb buchen, Wege und Absicherung umstellen, Gewinnniveau nachführen, Trichter */
function salesQuarter(F, pf, s, entry) {
  if (!salesOn(F)) return;
  const x = ensureSales(F, pf, s);
  if (!x.sales) return;
  const r = salesDeviation(F, pf, s, x);
  if (r) {
    if (Math.abs(r.ab) >= 1) {
      C.mut(F, pf, s, () => C.book(F, pf, s, r.ab), 'vertrieb');
      x.ledger.vertrieb = Math.round((x.ledger.vertrieb ?? 0) + r.ab);
    }
    entry.plan.vertrieb = Math.round(r.plan); entry.ist.vertrieb = Math.round(r.ist); entry.ab.vertrieb = Math.round(r.ab); entry.capped.vertrieb = Math.round(r.raw - r.ab);
    entry.posten = [...(entry.posten ?? []), ...r.posten];
  }
  entry.funnel = { ...x.sales.funnel, umsatz: Math.round(x.sales.funnel.umsatz), db: Math.round(x.sales.funnel.db) };
  x.sales.prev = entry.funnel;
  x.sales.acc = newAcc();
  x.sales.funnel = newFunnel();
  // Konjunkturmittel (Halbwertszeit zwei Quartale)
  x.sales.ema = r4(fin(x.sales.ema, moodOf(F, pf)) + (1 - Math.SQRT1_2) * (moodOf(F, pf) - fin(x.sales.ema, moodOf(F, pf))));
  // vorgemerkte Umstellungen gelten ab diesem Bericht
  if (x.chan.next) {
    x.chan.mix = sanitizeMix(pf, x.chan.next) ?? x.chan.mix;
    x.chan.next = null;
    SC.logEntry(F, pf, 'vertrieb', 'wege', `Vertriebswege umgestellt: ${chanTxt(x.chan.mix)}`);
  }
  if (x.ar.next && SL.isArMode(x.ar.next)) {
    x.ar.mode = x.ar.next;
    x.ar.next = null;
    if (x.ar.mode === 'factoring') x.ar.items = [];   // verkauft
    SC.logEntry(F, pf, 'vertrieb', 'absicherung', `Forderungen: ${SL.AR_MODES[x.ar.mode]}`);
  }
  syncLevel(F, pf, s, x);
  // Schwankungsbudget (2.7): gemeinsam mit Einkauf und Logistik – nicht zusätzlich (ersetzt den Wert der Logistik)
  const ab = (x.hist ?? []).map((h) => (h.E > 0 ? ((h.ab?.einkauf ?? 0) + (h.ab?.logistik ?? 0) + (h.ab?.vertrieb ?? 0)) / h.E : 0)).slice(-8);
  if (ab.length >= 3) {
    const m = ab.reduce((a2, v) => a2 + v, 0) / ab.length;
    const v = ab.reduce((a2, y) => a2 + (y - m) ** 2, 0) / (ab.length - 1);
    s.fund.scVar = r4(clamp(v / (SR.Q_NOISE_SD ** 2), 0, Number(F.cfg.firmScVarShare ?? 0.35)));
  }
}
/**
 * Abweichung Vertrieb des laufenden Quartals (nur lesen): Menge (Abschlüsse, Konjunktur, Retouren), Rabatt und Express,
 * Forderungen (Kapitalkosten des Zahlungsziels, Ausfälle der Abschlüsse), Ausfälle im Stammgeschäft. Positiv = besser.
 */
export function salesDeviation(F, pf, s, x = pf.sc) {
  const a = x?.sales?.acc;
  if (!a || !s?.fund) return null;
  const E = C.qE(s);
  const menge = a.std - a.planStd, rabatt = -(a.rab - a.planRab), ford = a.planAr - a.cap - a.lossItems, ausfall = a.planPool - a.lossPool;
  if (!a.n && !a.planStd && !a.planPool) return null;
  const posten = [
    { k: 'menge', area: 'vertrieb', plan: Math.round(a.planStd), ist: Math.round(a.std), ab: Math.round(menge) },
    { k: 'rabatt', area: 'vertrieb', plan: Math.round(a.planRab), ist: Math.round(a.rab), ab: Math.round(rabatt) },
    { k: 'forderungen', area: 'vertrieb', plan: Math.round(a.planAr), ist: Math.round(a.cap + a.lossItems), ab: Math.round(ford) },
    { k: 'ausfall', area: 'vertrieb', plan: Math.round(a.planPool), ist: Math.round(a.lossPool), ab: Math.round(ausfall) },
  ];
  const raw = menge + rabatt + ford + ausfall;
  const cap = Number(F.cfg.firmScBuyCapE ?? 0.5) * Math.max(0, E);
  return { ab: clamp(raw, -cap, cap), raw, plan: a.planStd - a.planRab - a.planAr - a.planPool, ist: a.std - a.rab - a.cap - a.lossItems - a.lossPool, posten };
}

// ====================================================================== Strukturelle Wirkung (Wege, Absicherung)
const fitFn = (pf) => (c) => SL.chanFit(c, { sector: pf.sector, brand: pf.brand?.value ?? 50, abroad: abroadOf(pf) });
/** Wert der Wege gegenüber der Ausgangsmischung, als Anteil am Gewinnniveau */
function chanLvl(F, pf, s, x) {
  const E = C.qE(s);
  const ctx = { m: SL.CLS_SALES.mittel.m, fr: frOf(pf, E), kc: kcOf(F, s) };
  const share = SL.K_PIPE * (SR.scOf(pf.sector).pipe ?? 0.2);
  return share * (SL.mixVal(x.chan.mix, ctx, fitFn(pf)) - SL.mixVal(x.chan.base, ctx, fitFn(pf)));
}
/** Wert der Absicherung je Quartal als Anteil am Gewinnniveau (Versicherung, Factoring: leicht negativ, dafür ruhiger) */
function arLvl(F, pf, s, x) {
  const E = C.qE(s);
  if (!(E > 0)) return 0;
  const AR = poolOf(pf, E) + arItems(x);
  const el = pd60Of(F) * SL.LGD;
  if (x.ar.mode === 'versicherung') return (AR * (SL.INSURE_COVER * el - insureFee(F))) / E;
  if (x.ar.mode === 'factoring') return (AR * (SL.FACTOR_DSO * kcOf(F, s) + el - factorFee(F, s))) / E;
  return 0;
}
const arItems = (x) => (x.ar?.items ?? []).reduce((a, it) => a + it.amt, 0);
/** Gewinnniveau auf das Ziel nachführen (wie firmops.syncRun): Unterschied zum bisher angerechneten Anteil */
function syncLevel(F, pf, s, x) {
  if (!s?.fund || !(C.qE(s) > 0)) return;
  for (const [key, obj, fn] of [['chan', x.chan, chanLvl], ['ar', x.ar, arLvl]]) {
    const t = clamp(fn(F, pf, s, x), -0.03, 0.03);
    const cur = fin(obj.lvl);
    if (Math.abs(t - cur) < 1e-6) continue;
    C.mut(F, pf, s, () => C.level(s, (1 + t) / (1 + cur) - 1), 'vertrieb');
    obj.lvl = Math.round(t * 1e6) / 1e6;
    void key;
  }
}
/** Forderungen über dem Branchengrundwert (€): Wege (Pipeline-Umsatz × Laufzeitunterschied), lange Ziele, Factoring */
function dArOf(F, pf, s) {
  const x = pf.sc;
  if (!salesOn(F) || !x?.sales || !s?.fund) return null;
  const E = C.qE(s);
  if (!(E > 0)) return 0;
  const chan = (pipeRevOf(pf, E) * (SL.mixDso(x.chan.mix) - SL.mixDso(x.chan.base))) / 90;
  const items = (x.ar.items ?? []).reduce((a, it) => a + (it.amt * (it.t - 60)) / Math.max(30, it.t), 0);
  const fact = x.ar.mode === 'factoring' ? -SL.FACTOR_DSO * poolOf(pf, E) : 0;
  return chan + items + fact;
}

// ====================================================================== Mögliche Großkunden (firmclients, Abschnitt 6.9)
/**
 * firmclients.quarter ruft dies statt des Zufallszugs: u ist der (weiter ausgeführte) Zug, p die Chance auf einen
 * Neukunden. Eine Anfrage „möglicher Großkunde“ entsteht mit min(1, p / p̄), p̄ = Abschlusschance unter der Empfehlung –
 * so bleibt die erwartete Zahl neuer Großkunden newP.
 */
function gkPipe(F, pf, s, { p, u }) {
  if (!salesOn(F) || !s?.fund || pf.status === 'ipo') return false;
  const x = ensureSales(F, pf, s);
  if (!x.sales || !prodsOf(pf).length || !(C.qE(s) > 0)) return false;
  const pbar = clamp(fin(x.sales.gkP, 0.8), 0.3, 1);
  if (u < Math.min(1, p / pbar)) {
    const L = newLead(F, pf, s, x, { gk: true });
    if (L?.plan) x.sales.gkP = r4(0.8 * fin(x.sales.gkP, L.plan.p) + 0.2 * L.plan.p);
  }
  return true;
}
CL.setPipe?.(gkPipe);
/** Messlauf (scripts/scsim.mjs --stage 3) und Tests: Neukunden-Zug von außen */
export const gkLead = (F, pf, s, o) => gkPipe(F, pf, s, o);

// ====================================================================== Spieler-Aktion firmScSales
function sanitizeMix(pf, m) {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  for (const c of Object.keys(SL.CHANNELS)) {
    const v = Number(Object.hasOwn(m, c) ? m[c] : 0);
    if (!Number.isFinite(v)) return null;
    const lv = clamp(Math.round(v), 0, 3);
    if (lv > 0 && !SL.chanAllowed(c, pf.sector, { abroad: abroadOf(pf) })) return null;
    out[c] = lv;
  }
  if (!Object.values(out).some((v) => v > 0)) return null;
  return out;
}
/** {op: 'chan', mix: {direkt, haendler, online, export} je 0–3} · {op: 'ar', mode: 'keine'|'versicherung'|'factoring'} – gilt ab dem nächsten Bericht */
export function sales(F, p, o = {}) {
  const pf = SC.areaFirm(F, p, 'vertrieb');   // Stufe 4: auch der Zuständige für den Vertrieb
  if (!salesOn(F)) throw new Error('Der Vertrieb (Stufe 3) ist derzeit abgeschaltet');
  if (pf.status === 'ipo') throw new Error('Während der Zeichnung ruht der Vertrieb');
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  const x = ensureSales(F, pf, s);
  if (!x.sales) throw new Error('Der Vertrieb ist noch nicht eingerichtet');
  const op = String(o.op ?? '');
  if (op === 'chan') {
    const mix = sanitizeMix(pf, o.mix);
    if (!mix) throw new Error('Bitte je Weg eine Stufe 0–3 wählen (mindestens ein Weg, nur erschlossene Wege)');
    const same = Object.keys(SL.CHANNELS).every((c) => (x.chan.mix[c] ?? 0) === mix[c]);
    x.chan.next = same ? null : mix;
    SC.logEntry(F, pf, 'vertrieb', 'wege', same ? 'Vertriebswege bleiben unverändert' : `Vertriebswege ab dem nächsten Bericht: ${chanTxt(mix)}`);
    F.logDecision?.(pf, { kind: 'depth', text: `Vertrieb: Wege ${same ? 'unverändert' : chanTxt(mix)}` });
  } else if (op === 'ar') {
    const mode = String(o.mode ?? '');
    if (!SL.isArMode(mode)) throw new Error('Bitte keine, Kreditversicherung oder Factoring wählen');
    x.ar.next = mode === x.ar.mode ? null : mode;
    SC.logEntry(F, pf, 'vertrieb', 'absicherung', `Forderungen ab dem nächsten Bericht: ${SL.AR_MODES[mode]}`);
    F.logDecision?.(pf, { kind: 'depth', text: `Vertrieb: ${SL.AR_MODES[mode]}` });
  } else throw new Error('Unbekannte Vertriebsaktion');
  F.touch?.();
  return F.view(p);
}

/** Spielleitung: Anfrage, möglicher Großkunde oder Forderungsausfall auslösen – Testbetrieb */
export function adminEvent(F, pf, kind) {
  if (!salesOn(F)) throw new Error('Der Vertrieb (Stufe 3) ist nicht aktiv');
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  const x = ensureSales(F, pf, s);
  if (!x.sales) throw new Error('Der Vertrieb ist noch nicht eingerichtet');
  if (kind === 'anfrage' || kind === 'grosskunde') {
    if (!(C.qE(s) > 0)) throw new Error('Ohne Gewinn keine Anfragen');
    const L = newLead(F, pf, s, x, { gk: kind === 'grosskunde' });
    if (!L) throw new Error('Keine Produkte mit Stückrechnung');
  } else if (kind === 'ausfall') {
    const it = x.ar.items[0];
    if (!it) throw new Error('Keine offene Forderung');
    it.pd = qdOf(F) * 10;   // fällt am nächsten Handelstag aus
  } else throw new Error('Art: anfrage, grosskunde oder ausfall');
  F.touch?.();
  return { kind };
}

// ====================================================================== Ansichten
function salesView(F, pf) {
  const x = pf.sc;
  if (!salesOn(F) || !x?.sales) return null;
  const s = F.stockOf?.(pf);
  const E = s?.fund ? C.qE(s) : 0;
  const dev = s ? salesDeviation(F, pf, s, x) : null;
  const shares = SL.mixShares(x.chan.mix);
  const ctx = { m: SL.CLS_SALES.mittel.m, fr: frOf(pf, E), kc: s ? kcOf(F, s) : 0.0175 };
  const fit = fitFn(pf);
  const g = F.g;
  return {
    sl: {
      pipe: x.pipe.map((L) => ({ id: L.id, name: L.name, src: L.src, srcLabel: SL.SRC_LABEL[L.src] ?? L.src, prod: L.prodName, cls: L.cls, chan: L.chan, chanLabel: SL.CHANNELS[L.chan]?.label ?? L.chan,
        qty: L.qty, unit: L.unit, R: L.R, rating: L.src === 'kunde' ? L.rating : null, stage: L.stage, due: L.due, left: L.due - g.day, p: L.plan.p, plan: Math.round(L.plan.db - L.plan.ar), gk: L.gk,
        offer: L.offer ? { id: L.offer.id, d: L.offer.d, t: L.offer.t, fast: L.offer.fast } : null, counter: L.counter ?? null, vp: L.vp ?? null, decId: (x.dec ?? []).find((d) => d.ref === L.id && d.area === 'vertrieb')?.id ?? null })),
      done: x.sales.done.slice(0, 8),
      funnel: { ...x.sales.funnel, umsatz: Math.round(x.sales.funnel.umsatz), db: Math.round(x.sales.funnel.db) }, prev: x.sales.prev,
      leadsQ: r2(leadsPerQ(F, pf)), pdb: Math.round(pdbOf(pf, E)), E: Math.round(E), rev: s?.fund ? C.revenueOf(s).q : null,
      dev: dev ? { ab: Math.round(dev.ab), posten: dev.posten } : null,
      chan: Object.keys(SL.CHANNELS).map((c) => ({ id: c, label: SL.CHANNELS[c].label, note: SL.CHANNELS[c].note, lv: x.chan.mix[c] ?? 0, next: x.chan.next ? x.chan.next[c] ?? 0 : null, std: x.chan.base[c] ?? 0,
        share: r4(shares[c] ?? 0), dso: SL.CHANNELS[c].dso, ok: SL.chanAllowed(c, pf.sector, { abroad: abroadOf(pf) }), val: r4(SL.chanVal(c, { ...ctx, fit: fit(c) })), fit: r2(fit(c)) })),
      chanLvl: r4(x.chan.lvl ?? 0), dso: r2(SL.mixDso(x.chan.mix)),
      ar: { mode: x.ar.mode, label: SL.AR_MODES[x.ar.mode], next: x.ar.next, lvl: r4(x.ar.lvl ?? 0), open: Math.round(arItems(x)), n: x.ar.items.length,
        late: x.ar.items.filter((it) => g.day > it.due).length, pool: Math.round(poolOf(pf, E)), items: x.ar.items.slice(-6).reverse().map((it) => ({ name: it.name, amt: it.amt, t: it.t, rating: it.client ? it.rating : null, due: it.due })),
        fee: { versicherung: r4(insureFee(F)), factoring: s ? r4(factorFee(F, s)) : null }, pd60: pd60Of(F), modes: SL.AR_MODES },
      cyc: r4(cycDev(F, pf, x)), war: warShift(F, pf), fastOk: fastOkOf(pf, x), vp: !!vpOf(pf),
      dealMax: dealMax(F), dealDays: dealDays(F), ledger: x.ledger.vertrieb ?? 0, ev: x.sales.ev,
    },
  };
}
function adminRowSales(F, pf) {
  const x = pf.sc;
  if (!x?.sales) return null;
  return { sales: { pipe: x.pipe.length, wege: chanTxt(x.chan.mix), absicherung: x.ar.mode, forderungen: Math.round(arItems(x)), ledger: x.ledger.vertrieb ?? 0, ereignisse: x.sales.ev, zuletzt: x.sales.prev } };
}
function diagSales(F, list) {
  if (!salesOn(F)) return null;
  let firms = 0, n = 0, sumAb = 0, wins = 0, leads = 0, open = 0;
  const modes = {}, ev = {}, chan = {};
  for (const pf of list) {
    const x = pf.sc;
    if (!x?.sales) continue;
    firms++;
    open += x.pipe.length;
    modes[x.ar.mode] = (modes[x.ar.mode] ?? 0) + 1;
    for (const [k, v] of Object.entries(x.sales.ev ?? {})) ev[k] = (ev[k] ?? 0) + v;
    for (const [c, v] of Object.entries(SL.mixShares(x.chan.mix))) chan[c] = (chan[c] ?? 0) + v;
    for (const h of x.hist ?? []) {
      if (h.funnel) { wins += h.funnel.abschluesse ?? 0; leads += (h.funnel.abschluesse ?? 0) + (h.funnel.verloren ?? 0); }
      if (h.E > 0 && h.posten?.some((p) => p.area === 'vertrieb')) { n++; sumAb += (h.ab?.vertrieb ?? 0) / h.E; }
    }
  }
  return { vertrieb: { firmen: firms, offen: open, abschlussquote: leads ? r4(wins / leads) : null, absicherung: modes, ereignisse: ev,
    wege: Object.fromEntries(Object.entries(chan).map(([c, v]) => [c, firms ? r4(v / firms) : 0])), abweichungJeE: n ? r4(sumAb / n) : null, quartale: n } };
}

// ====================================================================== Anmeldung bei firmsc.js
registerStage({
  day: (F, pf, s) => salesDay(F, pf, s),
  quarter: (F, pf, s, entry) => salesQuarter(F, pf, s, entry),
  shift(pf, d) {
    const x = pf.sc;
    if (!x?.sales) return;
    for (const L of x.pipe ?? []) { if (Number.isFinite(L.day)) L.day += d; if (Number.isFinite(L.due)) L.due += d; }
    for (const it of x.ar?.items ?? []) { if (Number.isFinite(it.day)) it.day += d; if (Number.isFinite(it.due)) it.due += d; if (Number.isFinite(it.pay)) it.pay += d; }
    for (const y of x.sales.done ?? []) if (Number.isFinite(y.day)) y.day += d;
    if (Number.isFinite(x.sales.day)) x.sales.day += d;
  },
  view: (F, pf) => salesView(F, pf),
  adminRow: (F, pf) => adminRowSales(F, pf),
  diag: (F, list) => diagSales(F, list),
  close(F, pf) { const x = pf.sc; if (x?.sales) { x.pipe = []; x.ar.items = []; } },
  dAr: (F, pf, s) => dArOf(F, pf, s),
});

// ====================================================================== „Mein Tag“: Forderungen überfällig (im Blick, zählt zum Deckel)
registerTodo('firmscSales', (g, p) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  const x = pf?.sc;
  if (!x?.sales || pf.status === 'closed' || !SC.todoOwner(F, pf, p, 'vertrieb') || !salesOn(F) || x.auto?.vertrieb === 'ruhe') return [];
  const max = Math.max(1, Math.round(Number(F.cfg.firmScTodoMax ?? 3)));
  if ((x.dec?.length ?? 0) >= max) return [];
  const late = x.ar.items.filter((it) => g.day > it.due + 2);
  if (!late.length || x.ar.mode !== 'keine') return [];
  return [{ id: `firm-sc-ford-${pf.id}`, group: 'watch', icon: 'alarm', title: `${pf.name}: Forderungen überfällig`, detail: `${late.length} ${late.length === 1 ? 'Kunde zahlt' : 'Kunden zahlen'} verspätet (${fmtE(late.reduce((a, it) => a + it.amt, 0))}). Kreditversicherung oder Factoring nehmen das Risiko ab.`, target: { view: 'gruender', area: 'geschaeft/vertrieb' } }];
});
