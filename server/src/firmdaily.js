// Spielerfirmen: Tageszahlen – Umsatz, Kosten und Ergebnis je Handelstag (Finanzen, Reiter „Ergebnis“, Zeile im Cockpit).
//
// Grundsatz: keine zweite Rechnung neben dem Quartal. Das Spiel bestimmt das Quartal so (fundamentals.dailyFundamentals,
// margins.deriveRevenue, firminfo.reportEnd):
//   – operatives Ergebnis = erwarteter Quartalsgewinn × (1 + Überraschung), festgeschrieben als q.op,
//   – Umsatz = erwarteter Quartalsgewinn / Marge des Quartals (Mio. €, gerundet),
//   – Sondereffekte = alle Buchungen der Steuerung zwischen zwei Berichten (q.sp).
// Die Tageszahlen zerlegen genau das: Jeder Handelstag bekommt seinen Anteil am erwarteten Quartalsgewinn, wie ihn der
// Vorstand an diesem Tag kennt (firminfo.knownE / Tage des Quartals), und den Umsatz dazu (dieselbe Marge ohne das
// Rauschen des Berichts); Buchungen landen an dem Tag, an dem sie gebucht werden. Bis zum Bericht sind die Werte
// vorläufig. Mit dem Bericht wird das Quartal festgestellt: Die Abweichung des berichteten Quartals von der Summe der
// Tage (Überraschung, Konjunktur, Rundung auf Mio. €) wird gleichmäßig auf die Tage des Quartals verteilt – danach ist
// die Summe der Tage auf den Euro das berichtete Quartal (Umsatz, operatives Ergebnis, Sondereffekte).
//
// Hier wird nichts gezogen und nichts gebucht: kein Zufall, keine Änderung an Gewinn, Kasse oder Kurs. Gespeichert wird
// nur ein Ringpuffer der letzten DAYS_KEEP Tage je Firma (kurze Zahlenlisten statt Objekten, pf.daily).
//
// Sichtbarkeit: nur die Gründergruppe (firm.js #detail, „Meine Firma“ und firmView). Öffentlich – Unternehmensansicht,
// Porträt, MCP – bleiben es die berichteten Quartale (firm.js publicInfo enthält pf.daily nicht).
import * as R from './firmrules.js';
import * as M from './firmmodel.js';
import * as C from './firmops.js';
import * as I from './firminfo.js';
import { ESG } from './firmesg.js';
import { VQ_REF } from './firmstrat.js';
import { quarterMargin, revenueKind, REVENUE_LABEL } from './margins.js';
import { nextQuarterLabel } from './fundamentals.js';
import { TAX } from './credit.js';
import { SECTORS } from './world.js';
import { clamp } from './util.js';

/** so viele Handelstage bleiben gespeichert (ein Quartal im Echtzeitbetrieb hat 63) */
export const DAYS_KEEP = 90;
/** so viele Tage zeigt der Verlauf */
export const DAYS_SHOW = 30;
/** Eintrag im Ringpuffer: [Handelstag, Quartal (pf.reports beim Anlegen), Umsatz €, operatives Ergebnis €, Buchungen €, {Ursache: €}?] */
const [iD, iR, iU, iO, iB, K_] = [0, 1, 2, 3, 4, 5];
let LBL = null;   // Bezeichnungen der Ursachen (firminfo.BRIDGE), erst beim ersten Aufruf – firmdaily und firminfo hängen im Kreis
const lbl = (k) => (LBL ??= Object.fromEntries(I.BRIDGE))[k];

function st(pf) {
  pf.daily ??= { log: [], cr: null };
  pf.daily.log ??= [];
  return pf.daily;
}
const sum = (list, i) => list.reduce((a, e) => a + (Number.isFinite(e[i]) ? e[i] : 0), 0);
/** Handelstage des laufenden Quartals (vom letzten Bericht bis zum nächsten) */
function periodOf(pf, s, day) {
  const start = Number.isFinite(pf.lastReportDay) ? pf.lastReportDay : Number.isFinite(pf.foundedDay) ? pf.foundedDay : day;
  return { start, per: Math.max(1, (s.fund.nextEarningsDay ?? start + 1) - start) };
}
/** Anteil eines Tages am erwarteten Quartal: operatives Ergebnis und Umsatz in € (wie margins.deriveRevenue ohne Rauschen) */
export function accrual(F, pf, s, per) {
  const f = s.fund;
  const E = I.knownE(pf, s);
  const m = quarterMargin(s, nextQuarterLabel(f.quarters), { noise: 0, macro: F.g.macro });
  return { o: Math.round(E / per), u: Math.round(Math.abs(E) / m / per), E };
}

/** Tagestakt (firm.js newDay, nach den Quartalszahlen des Tages): Eintrag für heute anlegen */
export function day(F, pf) {
  if (pf.status === 'closed') return;
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  const g = F.g, D = st(pf);
  const last = D.log.at(-1);
  if (last && last[iD] === g.day && last[iR] === pf.reports) return;
  const { start, per } = periodOf(pf, s, g.day);
  const a = accrual(F, pf, s, per);
  const e = [g.day, pf.reports, a.u, a.o, 0];
  if (D.pend) {
    e[iB] = D.pend.b;
    if (D.pend.k && Object.keys(D.pend.k).length) e[K_] = D.pend.k;
    D.pend = null;
  }
  if (!D.log.some((x) => x[iR] === pf.reports)) D.plan = { r: pf.reports, s0: start, d: g.day, per, u: a.u * per, o: a.o * per };
  D.log.push(e);
  if (D.log.length > DAYS_KEEP) D.log.splice(0, D.log.length - DAYS_KEEP);
}

// Buchungen schreibt firminfo.noteBridge (dayBook) dem heutigen Eintrag zu bzw. merkt sie in D.pend vor.

/**
 * Buchhaltung Stufe 4 (firm.js newDay, nach der Tagesbuchung firmacc.daily4): Umsatz und operatives Ergebnis des heutigen
 * Eintrags sind die im Hauptbuch gebuchten Euro-Treiber (Umsatz je Linie, Plan-Ergebnis des Tages); der Plan des
 * Quartals (erster Tag) ebenso. Der Abschluss gleicht wie bisher auf die berichteten Zahlen ab.
 */
export function fromLedger(F, pf) {
  const t = pf.acc?.p4?.today, D = pf.daily;
  if (!t || !D?.log?.length) return false;
  const e = D.log.at(-1);
  if (e[iD] !== t.day || e[iR] !== pf.reports) return false;
  e[iU] = t.U; e[iO] = t.ni;
  if (D.plan?.r === pf.reports && D.plan.d === t.day) { D.plan.u = t.U * D.plan.per; D.plan.o = t.ni * D.plan.per; D.plan.led = true; }
  return true;
}
/** Kostenarten der Euro-Treiber (Stufe 4) für die Tageszahlen */
const LED_COST = [
  ['MAT', 'material', 'Material (Stückliste)'], ['PERS', 'personal', 'Personal (Lohn je Einheit, Führungskräfte)'], ['ENER', 'energie', 'Energie (Grundbedarf je Einheit)'],
  ['LOG', 'fracht', 'Fracht und Lager'], ['FUE', 'forschung', 'Forschung und Entwicklung'], ['MKT', 'werbung', 'Werbung und Vertrieb'], ['STO', 'standorte', 'Standorte'],
  ['SBA', 'betrieb', 'Verwaltung und sonstige Kosten'], ['KAL', 'leer', 'Leerkosten (Auslastung unter Plan)'],
];
function ledgerCosts(t, u, o) {
  const lines = LED_COST.map(([acc, k, label]) => ({ k, label, v: Math.round(t.cost?.[acc] ?? 0) })).filter((x) => x.v);
  if (!lines.some((x) => x.k === 'betrieb')) lines.push({ k: 'betrieb', label: 'Verwaltung und sonstige Kosten', v: 0 });
  const ebitda = u - lines.reduce((a, x) => a + x.v, 0);
  lines.push({ k: 'abschreibung', label: 'Abschreibungen', v: t.afa }, { k: 'zinsen', label: 'Zinsen', v: t.zins }, { k: 'steuern', label: 'Steuern', v: t.tax });
  const diff = (u - o) - lines.reduce((a, x) => a + x.v, 0);
  lines.find((x) => x.k === 'betrieb').v += diff;
  return { bank: false, ledger: true, total: u - o, opex: Math.round(u - ebitda - diff), ebitda: Math.round(ebitda + diff), lines };
}

/** ganzzahlige Differenz gleichmäßig auf die Einträge verteilen (Rest auf den letzten) – Summe danach exakt */
function spread(list, i, diff) {
  if (!list.length || !Number.isFinite(diff) || !diff) return;
  const n = list.length;
  const base = Math.trunc(diff / n);
  for (const e of list) e[i] = (e[i] ?? 0) + base;
  list.at(-1)[i] += diff - base * n;
}

/**
 * Quartal feststellen (firm.js #afterReport, direkt nach firminfo.reportEnd: q.op und q.sp stehen fest). Die Tage des
 * Quartals werden an die berichteten Zahlen angepasst. Unvollständig aufgezeichnete Quartale (Aufzeichnung begann mitten
 * im Quartal) bleiben unangepasst und sind so gekennzeichnet.
 */
export function close(F, pf, s, q) {
  if (!q || !pf.daily) return null;
  const D = st(pf);
  const r = pf.reports - 1;
  const list = D.log.filter((e) => e[iR] === r);
  const plan = D.plan?.r === r ? D.plan : null;
  const days = plan ? Math.max(1, (q.day ?? F.g.day) - plan.s0) : null;
  // vollständig: ein Eintrag je Handelstag des Quartals (der Gründungstag darf fehlen – gegründet wird während des Handels)
  const full = !!plan && list.length >= days - 1 && list[0]?.[iD] <= plan.s0 + 1;
  const su = sum(list, iU), so = sum(list, iO);
  // Stufe 4: Umsatz des Quartals aus dem Hauptbuch (Erlöse der Euro-Treiber), auch wenn der Bericht noch den alten Umsatz zeigt
  const rep = pf.acc?.hist?.at(-1);
  const led = rep?.s4 && rep.label === q.label && Number.isFinite(rep.guv?.ERL);
  const U = led ? Math.round(rep.guv.ERL) : Number.isFinite(q.revenue) ? Math.round(q.revenue * 1e6) : null;
  const O = Number.isFinite(q.op) ? Math.round(q.op) : null;
  const SP = Number.isFinite(q.sp) ? Math.round(q.sp) : null;
  const out = { r, label: q.label, day: q.day ?? F.g.day, n: list.length, days, full, u: U, o: O, sp: SP, du: null, dop: null, ...(led ? { led: true } : {}) };
  if (full && list.length) {
    if (U != null) { out.du = U - su; spread(list, iU, U - su); }
    if (O != null) { out.dop = O - so; spread(list, iO, O - so); }
    // Buchungen: auf ganze € (Rundung auf den letzten Tag), damit die Summe genau die Sondereffekte des Berichts ist
    for (const e of list) {
      e[iB] = Math.round(e[iB] ?? 0);
      if (e[K_]) { for (const k of Object.keys(e[K_])) { e[K_][k] = Math.round(e[K_][k]); if (!e[K_][k]) delete e[K_][k]; } if (!Object.keys(e[K_]).length) e.length = K_; }
    }
    if (SP != null) list.at(-1)[iB] += SP - sum(list, iB);
  }
  D.cr = r;
  D.pend = null;   // Vorgemerktes gehört zu diesem (nur teilweise aufgezeichneten) Quartal
  D.qs = [out, ...(D.qs ?? [])].slice(0, 4);
  return out;
}

/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  const D = pf.daily;
  if (!D) return;
  for (const e of D.log ?? []) if (Number.isFinite(e[iD])) e[iD] += d;
  if (D.plan) { D.plan.s0 += d; D.plan.d += d; }
  for (const x of D.qs ?? []) if (Number.isFinite(x.day)) x.day += d;
}

// ====================================================================== Kosten eines Tages
/**
 * Gewinn- und Verlustrechnung eines Tages aus dem Bilanzmodell (credit.js onEarnings): operatives Ergebnis + Steuern +
 * Zinsen + Abschreibungen = EBITDA; Umsatz − EBITDA = Betriebskosten. Darin, soweit das Spiel sie kennt: Energie
 * (Grundbedarf, firmrules.ENERGY), Forschung und Investitionen, Wachstumskurs bzw. Sparprogramm, Werbung, Standorte,
 * Führungskräfte und Lohn gegenüber Tarif. Der Rest (Material, Belegschaft, Verwaltung) ist im Spiel nicht weiter aufgeteilt.
 */
export function costLines(F, pf, s, e, per) {
  const b = s.fund.bs;
  const u = e[iU], o = e[iO];
  // Stufe 4: Kostenarten aus der Tagesbuchung des Hauptbuchs
  const t = pf.acc?.p4?.today;
  if (t && t.day === e[iD] && t.U === u && t.ni === o) return ledgerCosts(t, u, o);
  if (!b || b.bank) return { bank: true, total: u - o, lines: [{ k: 'aufwand', label: 'Aufwand (Zinsen, Provisionen, Verwaltung, Risikovorsorge)', v: u - o }] };
  const tax = o > 0 ? (o * TAX) / (1 - TAX) : 0;
  const zins = (b.debt * b.kd) / 4 / per;
  const da = ((b.daRate ?? 0) * (b.eq + Math.max(0, b.nd))) / 4 / per;
  const ebitda = o + tax + zins + da;
  const opex = u - ebitda;
  // Kostenposten der Hebel: Anteil am Gewinnniveau (Faktor 1 − c) → so viel Gewinn kostet der Posten, vor Steuern
  const Eq = Math.max(0, I.knownE(pf, s)) / per, pre = 1 / (1 - TAX);
  const share = (c) => (Number.isFinite(c) && c < 1 ? c / (1 - c) : 0);
  const l = pf.levers ?? {};
  const inv = share(M.INVEST[l.invest]?.cost ?? 0) * Eq * pre;
  const foc = share(M.FOCUS[l.focus]?.cost ?? 0) * Eq * pre;
  const ads = share(pf.run?.ads ?? 0) * Eq * pre;
  const sm = R.siteMargin(pf.sites ?? []);
  const sites = (share(pf.run?.sites ?? 0) + (sm.margin > 0 ? 1 / sm.margin - 1 : 0)) * Eq * pre;
  const qE = C.qE(s) / per;
  const w = R.WAGES[pf.staff?.wage] ?? R.WAGES.markt;
  const keys = (pf.keys ?? []).reduce((a, k) => a + (Number(k.sal) || 0), 0) * qE;
  const staff = (keys - w.margin * qE) * pre;
  const en = R.ENERGY[pf.sector] ?? R.ENERGY.industry;
  const energy = en.need * R.COST_BASE * (sm.energy ?? 1) * Eq * pre;
  const known = [
    ['energie', 'Energie (Grundbedarf zu üblichen Preisen)', energy],
    ['forschung', 'Forschung und Investitionen', inv],
    ['wachstum', (l.focus === 'effizienz' ? 'Sparprogramm (Einsparung)' : 'Wachstumskurs (Vertrieb, Marktanteile)'), foc],
    ['werbung', 'Werbung', ads],
    ['standorte', 'Standorte (Fixkosten, Lohn- und Mietniveau)', sites],
    ['personal', 'Führungskräfte und Lohn gegenüber Tarif', staff],
  ].filter(([, , v]) => Math.abs(v) >= 0.5);
  const rest = opex - known.reduce((a, [, , v]) => a + v, 0);
  const lines = [
    ...known.map(([k, label, v]) => ({ k, label, v: Math.round(v) })),
    { k: 'betrieb', label: 'Material, Belegschaft und Verwaltung', v: Math.round(rest) },
    { k: 'abschreibung', label: 'Abschreibungen', v: Math.round(da) },
    { k: 'zinsen', label: 'Zinsen', v: Math.round(zins) },
    { k: 'steuern', label: 'Steuern', v: Math.round(tax) },
  ];
  // Rundung: die Posten ergeben genau Umsatz − operatives Ergebnis
  const diff = (u - o) - lines.reduce((a, x) => a + x.v, 0);
  lines.find((x) => x.k === 'betrieb').v += diff;
  return { bank: false, total: u - o, opex: Math.round(opex), ebitda: Math.round(ebitda), lines };
}

/** Umsatz eines Tages nach Herkunft: Auslandsmärkte und neue Produkte wirken im Spiel als Aufschlag aufs Geschäft */
export function revenueLines(pf, u) {
  // Stufe 4: Umsatz je Linie aus der Tagesbuchung (Stammgeschäft, Produkte mit Absatz × Stückpreis)
  const t = pf.acc?.p4?.today;
  if (t?.lines && t.U === u) {
    const names = pf.acc.drv?.lines ?? {};
    const rows = Object.entries(t.lines).filter(([, v]) => v).map(([id, v]) => ({ k: id === 'base' ? 'kern' : 'produkte', label: id === 'base' ? 'Stammgeschäft' : `Produkt ${names[id]?.name || id}`, v }));
    rows.sort((x, y) => (x.k === 'kern' ? -1 : y.k === 'kern' ? 1 : y.v - x.v));
    const diff = u - rows.reduce((a, x) => a + x.v, 0);
    if (rows.length) rows[0].v += diff;
    return { rows, of: [], ledger: true };
  }
  const prod = (list, f) => list.reduce((a, x) => a * (1 + Math.max(0, Number(f(x)) || 0)), 1);
  const A = prod(pf.abroad?.markets ?? [], (m) => m.applied);
  const P = prod(pf.products ?? [], (x) => x.cur);
  const abroad = Math.round(u * (1 - 1 / A));
  const products = Math.round((u / A) * (1 - 1 / P));
  const rows = [{ k: 'kern', label: 'Kerngeschäft', v: u - abroad - products }];
  if (products) rows.push({ k: 'produkte', label: 'Neue Produkte', v: products });
  if (abroad) rows.push({ k: 'ausland', label: `Auslandsmärkte (${(pf.abroad?.markets ?? []).length})`, v: abroad });
  // „davon“-Angaben (überschneiden sich mit den Zeilen oben)
  const cl = (pf.clients?.list ?? []).reduce((a, c) => a + (Number(c.share) || 0), 0);
  const subs = (pf.subs ?? []).reduce((a, x) => a + (Number(x.share) || 0), 0);
  const of = [];
  if (cl > 0) of.push({ k: 'kunden', label: `mit Großkunden (${(pf.clients.list ?? []).length})`, v: Math.round(u * clamp(cl, 0, 1)) });
  if (subs > 0) of.push({ k: 'toechter', label: `in Tochterfirmen (${pf.subs.length})`, v: Math.round(u * clamp(subs, 0, 1)) });
  return { rows, of };
}

// ====================================================================== Branchenvergleich
const med = (a) => { const v = a.filter(Number.isFinite).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
/** Kennzahlen je Umsatz-€ der Computerfirmen derselben Branche (letztes berichtetes Quartal, gleiches Bilanzmodell) */
export function sectorBench(F, sector) {
  const rows = [];
  for (const s of F.g.stocks?.values?.() ?? []) {
    if (s.kind !== 'stock' || s.firm || s.delisted || s.sector !== sector) continue;
    const f = s.fund, b = f?.bs, q = f?.quarters?.at(-1);
    if (!b || b.bank || !(q?.revenue > 0) || !Number.isFinite(q.eps)) continue;
    const U = q.revenue * 1e6;
    const ebitda = b.ebitdaQ?.at(-1);
    rows.push({
      net: (q.eps * s.shares) / U, ebitda: Number.isFinite(ebitda) ? ebitda / U : null,
      zins: (b.debt * b.kd) / 4 / U, da: ((b.daRate ?? 0) * (b.eq + Math.max(0, b.nd))) / 4 / U,
    });
  }
  if (!rows.length) return null;
  const m = (k) => med(rows.map((r) => r[k]));
  const e = m('ebitda');
  return { n: rows.length, net: m('net'), ebitda: e, opex: e != null ? 1 - e : null, zins: m('zins'), da: m('da') };
}

// ====================================================================== Wo gegensteuern?
/**
 * Hinweise zu auffälligen Posten, jeweils mit einem Hebel, den es im Spiel wirklich gibt, und seiner Wirkung nach den
 * Regeln (€ je Quartal). gain = Verbesserung des Quartalsergebnisses, wenn man den Hebel zieht (grob, ohne Nebenwirkungen).
 */
export function hints(F, pf, s, ctx) {
  const out = [];
  const E = C.qE(s);
  const l = pf.levers ?? {};
  const listedBoard = pf.status === 'listed' ? 'in der nächsten Vorstandssitzung' : 'in der Vorstandssitzung';
  const own = ctx.ratios, sec = ctx.bench;
  const lowMargin = own && sec?.net != null && own.net < sec.net * 0.85;
  // Forschung: offensiv investieren, Forschungserfolg zuletzt schwach
  if (l.invest === 'offensiv') {
    const k = (1 - M.INVEST.normal.cost) / (1 - M.INVEST.offensiv.cost) - 1;
    const weak = (pf.rd ?? 1) < 0.9;
    if (weak || lowMargin) out.push({ k: 'forschung', lvl: weak ? 'hint' : 'idea', area: 'vorstand', gain: Math.round(k * E),
      title: 'Forschung und Investitionen sind hoch',
      text: `„Offensiv investieren“ kostet etwa ${pctS(k)} des Gewinns. ${weak ? `Der Forschungserfolg lag zuletzt unter Plan (${Math.round((pf.rd ?? 1) * 100)} %). ` : ''}Mit „Normal investieren“ ${listedBoard} steigt das Quartalsergebnis um etwa ${eur(k * E)} – dafür wächst die Firma langsamer.` });
  }
  // Ausrichtung: Wachstumskurs bei schwacher Marge, sonst Sparprogramm als Möglichkeit
  if (l.focus === 'wachstum' && lowMargin) {
    const k = 1 / (1 - M.FOCUS.wachstum.cost) - 1;
    out.push({ k: 'wachstum', lvl: 'idea', area: 'vorstand', gain: Math.round(k * E), title: 'Wachstumskurs drückt die Marge',
      text: `Eure Marge liegt unter der Branche. Die Ausrichtung „Wachstum“ kostet etwa ${pctS(k)} des Gewinns; „Ausgewogen“ ${listedBoard} brächte etwa ${eur(k * E)} je Quartal – bei weniger Wachstum.` });
  } else if (l.focus === 'ausgewogen' && own && sec?.net != null && own.net < sec.net * 0.7) {
    const k = 1 / (1 - M.FOCUS.effizienz.cost) - 1;
    out.push({ k: 'sparen', lvl: 'idea', area: 'vorstand', gain: Math.round(k * E), title: 'Marge deutlich unter der Branche',
      text: `Ein Sparprogramm (Ausrichtung „Effizienz“) senkt die Kosten um etwa ${eur(k * E)} je Quartal. Es bremst das Wachstum und drückt die Stimmung der Belegschaft (Streikgefahr).` });
  }
  // Werbung: Kosten gegen die dauerhafte Wirkung der Marke in dieser Branche
  const ads = pf.brand?.ads;
  if (ads && ads !== 'keins' && R.ADS[ads]) {
    const t = R.ADS[ads].cost;
    const cost = (t / (1 - t)) * E;
    const gainK = R.brandMult(R.brandTarget(ads, 0), pf.sector) / R.brandMult(R.brandTarget('keins', 0), pf.sector) - 1;
    const lift = gainK * E;
    if (cost > lift * 1.1) out.push({ k: 'werbung', lvl: 'hint', area: 'geschaeft/marke', gain: Math.round(cost - lift),
      title: 'Werbung kostet mehr, als die Marke bringt',
      text: `„${R.ADS[ads].label}“ kostet etwa ${eur(cost)} je Quartal. Über die Marke bringt sie ${R.CONSUMER_FACING.has(pf.sector) ? '' : 'in eurer Branche (wenig Endkunden) '}auf Dauer nur etwa ${eur(lift)}. Weniger Werbung spart den Unterschied; die Marke sinkt dann langsam und wirkt etwas auf Stimmung und Großkunden.` });
  }
  // Lohn: über Tarif bei guter Stimmung, unter Tarif mit Streikgefahr
  const wage = pf.staff?.wage, mood = pf.staff?.mood ?? 60;
  if (wage === 'hoch' && mood >= 70) {
    const k = (1 + R.WAGES.markt.margin) / (1 + R.WAGES.hoch.margin) - 1;
    out.push({ k: 'lohn', lvl: 'idea', area: 'personal/belegschaft', gain: Math.round(k * E), title: 'Lohn über Tarif bei sehr guter Stimmung',
      text: `Die Stimmung liegt bei ${Math.round(mood)}. Lohn auf Tarif spart etwa ${eur(k * E)} je Quartal; die Stimmung sinkt dabei um etwa ${Math.round((R.WAGES.hoch.mood - R.WAGES.markt.mood) * 0.4)} Punkte.` });
  }
  const popWork = F.g.pop?.on ? F.g.pop.mood?.arbeit ?? 0 : 0;
  const ps = R.strikeP(mood, popWork);
  if (ps > 0) out.push({ k: 'streik', lvl: 'warn', area: 'personal/belegschaft', gain: Math.round(ps * R.STRIKE_HIT * E), title: 'Streikgefahr',
    text: `Bei der Stimmung ${Math.round(mood)} droht mit dem nächsten Bericht ein Streik (Chance etwa ${pctS(ps)}). Ein Streik kostet etwa ${eur(R.STRIKE_HIT * E)}. Ein höheres Lohnniveau hebt die Stimmung.` });
  // Energie: Preise über normal – Mehrkosten kommen mit dem Bericht
  const en = ctx.energy;
  if (en && (en.full ?? en.cost) > 0.03 * E) {
    const esgOn = C.on(F) && F.cfg.firmEsg !== false && !!ESG?.umbau?.klein;
    const U0 = esgOn ? ESG.umbau.klein : null;
    const sk = clamp(0.6 + 5 * (R.ENERGY[pf.sector]?.need ?? 0.06), 0.6, 1.4);
    const umbauGain = U0 ? (ESG.payK * U0.k * sk / VQ_REF) * E : 0;
    out.push({ k: 'energie', lvl: 'hint', area: esgOn ? 'vorstand/verantwortung' : 'finanzen/finanzierung', gain: Math.round(umbauGain),
      title: 'Energiepreise über normal',
      text: `${en.daily ? `Die Mehrkosten für Energie werden täglich zum Tagespreis gebucht, bis zum Bericht noch etwa ${eur(en.cost)}.` : `Mit dem nächsten Bericht werden voraussichtlich etwa ${eur(en.cost)} Mehrkosten für Energie gebucht.`} Eine Absicherung (Finanzen, Reiter „Finanzierung“) hält den Terminpreis für künftige Quartale fest.${U0 ? ` Ein ${U0.label} (einmalig etwa ${eur(U0.k * E)}) senkt die Energiekosten ab etwa ${ESG.payQ} Quartalen um rund ${eur(umbauGain)} je Quartal.` : ''}` });
  }
  // Zinsen: deutlich über der Branche bei hohem Verschuldungsziel
  if (own && sec?.zins != null && own.zins > Math.max(0.002, sec.zins * 1.5) && (l.debt === 'mittel' || l.debt === 'hoch')) {
    out.push({ k: 'zinsen', lvl: 'hint', area: 'vorstand', gain: null, title: 'Zinslast über der Branche',
      text: `Je 100 € Umsatz zahlt ihr ${num2(own.zins * 100)} € Zinsen, die Branche ${num2(sec.zins * 100)} €. Ein niedrigeres Verschuldungsziel ${listedBoard} baut die Schulden mit den nächsten Berichten ab – dafür bremst weniger Kredit das Wachstum.` });
  }
  // Umsatz hinter dem Plan: Ausschreibungen und Großkunden sind die Hebel für zusätzlichen Umsatz
  const q = ctx.quarter;
  if (q?.plan && q.n >= 2 && q.u < q.plan.uToDate * 0.97) {
    const open = (F.tenders?.open ?? []).filter((t) => !t.sector || t.sector === pf.sector).length;
    const due = (pf.clients?.list ?? []).filter((c) => c.renew && !c.renew.done).length;
    const parts = [open ? `${open} offene Staatsaufträge (Reiter „Geschäft“ → „Lage & Krisen“)` : '', due ? `${due} Großkunden mit auslaufendem Vertrag` : ''].filter(Boolean);
    out.push({ k: 'umsatz', lvl: 'hint', area: open ? 'geschaeft/lage' : due ? 'geschaeft/kunden' : 'geschaeft/projekte', gain: null, title: 'Umsatz hinter dem Plan',
      text: `Bisher ${eur(q.u)} statt geplant ${eur(q.plan.uToDate)} (${pctS(q.u / q.plan.uToDate - 1)}).${parts.length ? ` Mehr Umsatz bringen: ${parts.join(', ')}.` : ' Mehr Umsatz bringen neue Produkte (Projekte), Auslandsmärkte und Großkunden.'}` });
  }
  const rank = { warn: 0, hint: 1, idea: 2 };
  return out.sort((a, b) => rank[a.lvl] - rank[b.lvl] || (b.gain ?? 0) - (a.gain ?? 0)).slice(0, 6);
}
const de = (x, d = 0) => x.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
const num2 = (x) => de(x, 2);
const pctS = (x) => `${x < 0 ? '−' : ''}${de(Math.abs(x) * 100, Math.abs(x) < 0.1 ? 1 : 0)} %`;
/** Betrag in Worten wie in der Oberfläche (Mio. € ab 50 Tsd., sonst Tsd. €) */
function eur(x) {
  const a = Math.abs(x), s = x < 0 ? '−' : '';
  if (a >= 50_000) return `${s}${de(a / 1e6, a >= 1e8 ? 0 : 1)} Mio. €`;
  if (a >= 1000) return `${s}${de(a / 1000)} Tsd. €`;
  return `${s}${de(a)} €`;
}

// ====================================================================== Ansicht (nur Gründergruppe)
export function view(F, pf) {
  const s = F.stockOf(pf);
  const D = pf.daily;
  if (!s?.fund || !D?.log?.length || pf.status === 'closed') return null;
  const g = F.g, f = s.fund;
  const { per } = periodOf(pf, s, g.day);
  const r = pf.reports;
  const today = D.log.at(-1);
  const cur = D.log.filter((e) => e[iR] === r);
  const kind = revenueKind(s);
  // Heute
  const costs = costLines(F, pf, s, today, per);
  const rev = revenueLines(pf, today[iU]);
  const k = today[K_] ? Object.entries(today[K_]).map(([key, v]) => ({ k: key, label: lbl(key) ?? 'Sonstiges', v: Math.round(v) })).filter((x) => x.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)) : [];
  const b = Math.round(today[iB] ?? 0);
  const cash = f.bs && !f.bs.bank ? Math.round(f.bs.cash ?? 0) : null;
  // Quartal bis heute, Plan, Erwartung, Hochrechnung
  const n = cur.length;
  const qu = sum(cur, iU), qo = sum(cur, iO), qb = Math.round(sum(cur, iB));
  const plan = D.plan?.r === r ? D.plan : null;
  const left = Math.max(0, (f.nextEarningsDay ?? g.day) - 1 - today[iD]);
  const energy = C.on(F) && f.bs && !f.bs.bank ? C.energyOutlook(F, pf, s) : null;
  const led = !!pf.acc?.p4?.today;
  // Stufe 4: Energie und Dollar werden täglich gebucht – für die Hochrechnung zählen nur die restlichen Tage
  if (energy && led) { energy.full = energy.cost; energy.cost *= left / per; energy.usd *= left / per; energy.daily = true; }
  const pj = I.projection(pf, s);
  const projO0 = qo + today[iO] * left;
  const projO = Number.isFinite(pj) ? Math.round(projO0 * (1 + pj)) : Math.round(projO0);
  const projB = qb + (energy ? Math.round(energy.usd - energy.cost) : 0);
  const quarter = {
    label: nextQuarterLabel(f.quarters), n, per, left: left + (today[iD] === g.day ? 0 : 1),
    u: qu, o: qo, b: qb,
    plan: plan ? { u: Math.round(plan.u), o: Math.round(plan.o), uToDate: Math.round((plan.u * n) / plan.per), oToDate: Math.round((plan.o * n) / plan.per) } : null,
    cons: pf.status === 'listed' && Number.isFinite(f.consensus) ? Math.round(f.consensus * s.shares) : null,
    proj: { u: Math.round(qu + today[iU] * left), o: projO, b: projB, res: projO + projB, known: Number.isFinite(pj) ? pj : null, energy: energy ? Math.round(energy.usd - energy.cost) : null },
    partial: !plan || (cur[0]?.[iD] ?? 0) > plan.s0 + 1,
  };
  const lastQ = f.quarters.at(-1);
  const prev = lastQ ? (() => {
    const op = F.quarterOp(pf, s, lastQ), qx = (D.qs ?? []).find((x) => x.label === lastQ.label);
    const days = qx?.days ?? per;
    // Umsatz wie die Tage: mit Hauptbuch die gebuchten Erlöse (q.revLed), sonst der Umsatz laut Bericht; rep: berichtetes Ergebnis (firmzahl.js)
    const rv = led && Number.isFinite(lastQ.revLed) ? lastQ.revLed : lastQ.revenue;
    return { label: lastQ.label, u: Number.isFinite(rv) ? rv * 1e6 : null, uLed: led && Number.isFinite(lastQ.revLed), o: op, sp: Number.isFinite(lastQ.sp) ? lastQ.sp : null, rep: Number.isFinite(lastQ.ni) ? Math.round(lastQ.ni) : null, days, perDay: { u: Number.isFinite(rv) ? Math.round((rv * 1e6) / days) : null, o: Math.round(op / days) } };
  })() : null;
  // Kennzahlen je Umsatz-€ (heute) gegen die Branche
  const U = today[iU] || 1;
  const zins = costs.lines.find((x) => x.k === 'zinsen')?.v ?? 0, abs = costs.lines.find((x) => x.k === 'abschreibung')?.v ?? 0;
  const ratios = costs.bank ? null : { net: today[iO] / U, ebitda: costs.ebitda / U, opex: costs.opex / U, zins: zins / U, da: abs / U };
  const bench = costs.bank ? null : sectorBench(F, pf.sector);
  // Verlauf: letzte Tage (je Tag zusammengefasst), Beschlüsse als Marken
  const byDay = new Map();
  for (const e of D.log) {
    const x = byDay.get(e[iD]) ?? { d: e[iD], u: 0, o: 0, b: 0, fin: true, q: [] };
    x.u += e[iU]; x.o += e[iO]; x.b += Math.round(e[iB] ?? 0);
    x.fin &&= D.cr != null && e[iR] <= D.cr;
    x.q.push(e[iR]);
    byDay.set(e[iD], x);
  }
  const hist = [...byDay.values()].sort((a, c) => a.d - c.d).slice(-DAYS_SHOW);
  const from = hist[0]?.d ?? g.day;
  const dec = (pf.decisions ?? []).filter((x) => x.kind !== 'join' && x.day >= from).map((x) => ({ d: x.day, text: x.text }));
  const reportDays = new Set((D.qs ?? []).map((x) => x.day));
  for (const h of hist) { h.rep = reportDays.has(h.d) || (h.q.length > 1); delete h.q; }
  const ctx = { ratios, bench, energy, quarter };
  return {
    day: g.day, kind, kindLabel: REVENUE_LABEL[kind], sectorName: SECTORS[pf.sector]?.name ?? pf.sector,
    today: { d: today[iD], u: today[iU], o: today[iO], b, res: today[iO] + b, rev, costs, k, cash, fresh: today[iD] === g.day },
    quarter, prev, ratios, bench, hist, dec,
    closes: (D.qs ?? []).slice(0, 2),
    hints: hints(F, pf, s, ctx),
    insider: pf.status === 'listed',
    ledger: led ? { lines: Object.keys(pf.acc.drv?.lines ?? {}).length, d: Math.round((pf.acc.drv?.d ?? 1) * 1000) / 1000 } : null,
  };
}
