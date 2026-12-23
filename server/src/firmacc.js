// Buchhaltung der Spielerfirmen: Hauptbuch mit doppelter Buchführung, Buchungsfunktion mit Prüfungen, Hilfen für
// Zahlung, Abgrenzung, Investition, Anlagenabgang und Rückstellungen, Quartalsabschluss (Steuern mit Verlustvortrag,
// Ergebnisverwendung, Berichte GuV, Bilanz und Kapitalfluss direkt und indirekt) und Invariantenprüfung.
// Bauplan: docs/FIRMA-BUCHHALTUNG.md, Abschnitt 3. Regeln und Kontenrahmen: accrules.js.
//
// Das Journal wächst nicht unbegrenzt: Je Quartal werden die Buchungen je Konto, Ursache und Art verdichtet (q.rows),
// dazu die letzten Buchungen (recent) und die Berichte der letzten Quartale (hist). Die Buchungsfunktion ändert nie
// Konsens, Kurs oder Bilanz der Aktie – sie kennt nur das Hauptbuch.
//
// Zweiter Teil (unten): Anbindung an die Spielerfirmen ab Stufe 1 (Schattenbuchhaltung, Einstellung firmAcc) –
// Eröffnung, Haken aus credit.js, firmops.js, firminfo.js, firmmarket.js und firm.js, Abschluss im Schatten, Diagnose.
import * as R from './accrules.js';
import { baseMargin } from './margins.js';   // Nettomarge je Firma (Kalibrierung wie der Umsatz der Quartalsberichte)
import { scoreNotch } from './credit.js';   // stetige Note für die Sprungprüfung der Umstellung (Stufe 2)
import { growthPrem } from './fundamentals.js';   // Paket 9: übliches KGV der Branche für den Nutzungswert
import { SECTORS } from './world.js';
import { INDICES, RT_QD } from './scrules.js';   // Bezeichnungen der Vorprodukte (Stückliste), Bezugstage der Bestände
import * as M from './firmmodel.js';   // Hebel (Anteile am Gewinnniveau) für die Euro-Treiber der Stufe 4

export const RECENT_MAX = 40, HIST_MAX = 12, ANL_MAX = 24;
const TOL = 1e-6;
const r2 = (x) => Math.round(x * 100) / 100;

/** leeres Hauptbuch */
export function newAcc({ day = 0, at = 0 } = {}) {
  return {
    v: R.ACC_V, opened: day, openedAt: at, bal: {}, sum: 0, seq: 0, anl: [], drv: null, plan: null, nfpRef: 0,
    tax: { lossCf: 0 }, q: newQ({}, day), recent: [], hist: [], open: null,
  };
}
function newQ(bal, day) { return { from: day, bal0: { ...bal }, rows: {}, cash: { lfd: 0, inv: 0, fin: 0 }, ni: 0, afa: 0, lv: {}, n: 0, inEps: 0, old: 0 }; }
/** Konten der Nettofinanzposition (Kasse minus Finanzschulden) */
const NFP_ACC = new Set(['KASSE', 'FK_BANK', 'FK_RCF', 'FK_ANL', 'FK_INV']);

// ====================================================================== Buchen (Abschnitt 3.3)
/**
 * Buchung prüfen und schreiben. e = { why, kind, cf, text, lines: [[konto, € Soll positiv], …], at, day, valNfp, inEps, old }
 * Wertbrücke (Abschnitt 4): Jede Buchung verschiebt den Bezugswert nfpRef um ihre Wirkung auf die Nettofinanzposition,
 * außer dem Teil valNfp (wertrelevant, z. B. Aufschlag eines Kupons über dem Kreditzins) – so ändert nur dieser Teil den
 * Wert der Aktie. inEps: Teil der Ergebniswirkung, der schon im Quartalsgewinn steckt (Abschluss im Schatten rechnet ihn
 * nicht zusätzlich); old: Kassenwirkung, die die bisherige Rechnung nicht kennt (Pfad des Verschuldungsziels).
 * Prüft: endliche Beträge, Summe 0, bekannte Konten und Ursache, Art; Buchungen mit Kasse brauchen eine
 * Kapitalflussklasse, und ihre übrigen Zeilen müssen zu dieser Klasse gehören (sonst wichen direkte und indirekte
 * Kapitalflussrechnung voneinander ab); Buchungen ohne Kasse müssen je Klasse ausgeglichen sein (Abschluss ausgenommen).
 * Gibt die geschriebene Buchung (verdichtet) zurück; wirft bei Verstößen, ohne etwas zu ändern.
 */
export function post(acc, e) {
  if (!acc || typeof acc !== 'object' || !acc.bal) throw new Error('Kein Hauptbuch');
  const why = e?.why ?? 'sonst', kind = e?.kind ?? 'op';
  if (!R.WHY.has(why)) throw new Error(`Unbekannte Ursache: ${why}`);
  if (!R.KINDS.includes(kind)) throw new Error(`Unbekannte Buchungsart: ${kind}`);
  const raw = Array.isArray(e?.lines) ? e.lines : [];
  const lines = [];
  let tot = 0, abs = 0, cashAmt = 0;
  for (const ln of raw) {
    const [k, a] = Array.isArray(ln) ? ln : [];
    if (!R.isAccount(k)) throw new Error(`Unbekanntes Konto: ${k}`);
    if (!Number.isFinite(a)) throw new Error(`Betrag nicht endlich: ${k} ${a}`);
    if (a === 0) continue;
    lines.push([k, a]);
    tot += a; abs += Math.abs(a);
    if (k === 'KASSE') cashAmt += a;
  }
  if (!lines.length) return null;
  if (Math.abs(tot) > Math.max(TOL, 1e-12 * abs)) throw new Error(`Buchung nicht ausgeglichen (Summe ${tot})`);
  const cf = e?.cf ?? null;
  if (kind === 'abschluss') {
    for (const [k] of lines) if (!R.isPL(k) && !R.isEK(k)) throw new Error(`Abschlussbuchung nur zwischen GuV und Eigenkapital: ${k}`);
  } else if (kind === 'eroeffnung') {
    // Eröffnungsbilanz: einmal, vor allen anderen Buchungen, kein Zahlungsfluss
    if (acc.seq > 0) throw new Error('Eröffnung nur in einem leeren Hauptbuch');
    for (const [k] of lines) if (R.isPL(k)) throw new Error(`Eröffnung ohne GuV-Konten: ${k}`);
  } else {
    if (cashAmt && !R.CF.includes(cf)) throw new Error('Buchung mit Kasse braucht eine Kapitalflussklasse');
    const per = { lfd: 0, inv: 0, fin: 0 };
    for (const [k, a] of lines) if (k !== 'KASSE') per[R.account(k).cf] += a;
    if (cashAmt) per[cf] += cashAmt;
    for (const c of R.CF) if (Math.abs(per[c]) > Math.max(TOL, 1e-12 * abs)) throw new Error(`Buchung mischt Kapitalflussklassen (${c} ${per[c]})`);
  }
  // Rundungsrest der Summe in die betragsgrößte Zeile, damit das Journal exakt bei 0 bleibt
  if (tot) { let i = 0; for (let j = 1; j < lines.length; j++) if (Math.abs(lines[j][1]) > Math.abs(lines[i][1])) i = j; lines[i][1] -= tot; }
  const q = acc.q;
  let dNfp = 0;
  for (const [k, a] of lines) {
    if (NFP_ACC.has(k)) dNfp += a;
    acc.bal[k] = (acc.bal[k] ?? 0) + a;
    if (Math.abs(acc.bal[k]) < 1e-9) delete acc.bal[k];
    acc.sum += a;
    const key = `${k}|${why}|${kind}`;
    q.rows[key] = (q.rows[key] ?? 0) + a;
    if (R.isPL(k) && kind !== 'abschluss') q.ni -= a;
    // Abschreibungen und Wertminderung (Paket 7) kosten kein Geld: indirekte Kapitalflussrechnung rechnet sie zurück
    if ((k === 'AFA' || k === 'WM') && kind !== 'abschluss') q.afa += a;
  }
  if (cashAmt && cf && kind !== 'eroeffnung') q.cash[cf] += cashAmt;
  const valNfp = Number.isFinite(e?.valNfp) ? e.valNfp : 0;
  acc.nfpRef = (acc.nfpRef ?? 0) + dNfp - valNfp;
  if (Number.isFinite(e?.inEps) && e.inEps) q.inEps = (q.inEps ?? 0) + e.inEps;
  if (Number.isFinite(e?.old) && e.old) q.old = (q.old ?? 0) + e.old;
  q.n++;
  acc.seq++;
  const rec = { id: acc.seq, day: e?.day ?? null, at: e?.at ?? null, why, kind, ...(cf ? { cf } : {}), text: String(e?.text ?? '').slice(0, 120), cash: r2(cashAmt), amt: r2(abs / 2) };
  if (kind !== 'abschluss' && !e?.quiet) { acc.recent.unshift(rec); if (acc.recent.length > RECENT_MAX) acc.recent.length = RECENT_MAX; }
  return rec;
}

// ---------------------------------------------------------------------- Hilfen
/** Zahlung: amount = Wirkung auf die Kasse (> 0 Einnahme, < 0 Ausgabe) gegen das Konto */
export function cash(acc, konto, amount, { why = 'sonst', kind = 'op', cf = 'lfd', text = '', day, at } = {}) {
  if (!Number.isFinite(amount) || !amount) return null;
  return post(acc, { why, kind, cf, text, day, at, lines: [['KASSE', amount], [konto, -amount]] });
}
/** Abgrenzung ohne Zahlung: Soll konto, Haben gegen */
export function accrue(acc, konto, gegen, amount, { why = 'sonst', kind = 'op', text = '', day, at } = {}) {
  if (!Number.isFinite(amount) || !amount) return null;
  return post(acc, { why, kind, text, day, at, lines: [[konto, amount], [gegen, -amount]] });
}
/**
 * Investition: Anlage mit Anschaffungskosten und Nutzungsdauer (Quartale) in den Anlagenspiegel; bezahlt aus der
 * Kasse oder über einen Investitionskredit (fin 'FK_INV': erst Kredit, dann Zahlung). konto: AV_SACH | AV_IMM.
 */
export function capex(acc, { what = 'Anlage', cost, life = 40, why = 'investition', konto = 'AV_SACH', fin = 'KASSE', ref = null, pool = null, day = null, at, text, keep = false } = {}) {
  if (!(cost > 0)) return null;
  const L = Math.max(1, Math.round(life));
  if (fin === 'FK_INV') post(acc, { why, kind: 'fin', cf: 'fin', text: `Investitionskredit: ${what}`, day, at, lines: [['KASSE', cost], ['FK_INV', -cost]] });
  post(acc, { why, kind: 'op', cf: 'inv', text: text ?? `Investition: ${what}`, day, at, lines: [[konto, cost], ['KASSE', -cost]] });
  if (konto === 'AV_SACH') acc.q.capS = (acc.q.capS ?? 0) + cost;
  const hit = pool ? acc.anl.find((x) => x.pool === pool && x.life === L && x.konto === konto && !x.keep === !keep) : null;
  if (hit) { hit.cost += cost; hit.book += cost; hit.rate = hit.keep ? 0 : hit.book / Math.max(1, hit.left ?? L); return hit; }
  // keep: nicht planmäßig abgeschrieben (Geschäfts- oder Firmenwert der Gründung, Paket 6)
  const a = { id: `a${acc.seq}`, what, ref, konto, cost, book: cost, life: L, left: L, rate: keep ? 0 : cost / L, start: day, why, ...(pool ? { pool } : {}), ...(keep ? { keep: true } : {}) };
  acc.anl.push(a);
  compactAnl(acc);
  return a;
}
/** Anlagenspiegel klein halten: älteste gleichartige Anlagen zusammenlegen (Restbuchwert und Restdauer gemittelt) */
function compactAnl(acc) {
  while (acc.anl.length > ANL_MAX) {
    let best = null;
    for (let i = 0; i < acc.anl.length && !best; i++) for (let j = i + 1; j < acc.anl.length; j++) if (acc.anl[i].konto === acc.anl[j].konto && !acc.anl[i].keep === !acc.anl[j].keep) { best = [i, j]; break; }
    if (!best) break;
    const [a, b] = [acc.anl[best[0]], acc.anl[best[1]]];
    const book = a.book + b.book;
    const left = book > 0 ? Math.max(1, Math.round((a.book * (a.left ?? a.life) + b.book * (b.left ?? b.life)) / book)) : 1;
    Object.assign(a, { what: 'Anlagen (zusammengefasst)', cost: a.cost + b.cost, book, left, life: Math.max(a.life, b.life), rate: a.keep ? 0 : book / left, pool: a.pool ?? b.pool ?? 'sammel' });
    acc.anl.splice(best[1], 1);
  }
}
/** Abschreibungen des Quartals (linear über die Restdauer); gibt den Betrag zurück */
export function depreciate(acc, { day = null, at } = {}) {
  let tot = { AV_SACH: 0, AV_IMM: 0 };
  for (const a of acc.anl) {
    if (!(a.book > 0) || a.keep) continue;
    const x = Math.min(a.book, a.rate ?? a.cost / a.life);
    a.book -= x;
    a.left = Math.max(0, (a.left ?? a.life) - 1);
    if (a.left <= 0 && a.book > 0) { tot[a.konto] += a.book; a.book = 0; }
    if (a.book < 1e-6) a.book = 0;
    tot[a.konto] += x;
  }
  acc.anl = acc.anl.filter((a) => a.book > 0);
  // Paket 6: Abschreibungen auf Sachanlagen getrennt (Branchenvergleich, Kennzahlen)
  if (tot.AV_SACH > 0) acc.q.afaS = (acc.q.afaS ?? 0) + tot.AV_SACH;
  for (const k of ['AV_SACH', 'AV_IMM']) if (tot[k] > 0) accrue(acc, 'AFA', k, tot[k], { why: 'abschreibung', kind: 'op', text: k === 'AV_IMM' ? 'Abschreibung Geschäftswert und Patente' : 'Abschreibung Sachanlagen', day, at });
  return tot.AV_SACH + tot.AV_IMM;
}
/** geplante Abschreibung des nächsten Quartals (ohne zu buchen) */
export function afaPlan(acc) { return acc.anl.reduce((s, a) => s + (a.book > 0 ? Math.min(a.book, a.rate ?? a.cost / a.life) : 0), 0); }
/** Anlagenabgang: Erlös in die Kasse, Restbuchwert minus Erlös als Abgangsergebnis in die Abschreibungen */
export function dispose(acc, id, proceeds = 0, { why = 'investition', day = null, at } = {}) {
  const i = acc.anl.findIndex((a) => a.id === id);
  if (i < 0) return null;
  const a = acc.anl[i];
  const p = Math.max(0, proceeds || 0);
  if (p) post(acc, { why, kind: 'einmal', cf: 'inv', text: `Abgang: ${a.what}`, day, at, lines: [['KASSE', p], [a.konto, -p]] });
  const loss = a.book - p;
  if (loss) accrue(acc, 'AFA', a.konto, loss, { why, kind: 'einmal', text: `Abgangsergebnis: ${a.what}`, day, at });
  acc.anl.splice(i, 1);
  return { book: a.book, proceeds: p, loss };
}
/**
 * Sachanlagen gegen Kasse verkaufen (amount > 0) bzw. kaufen (amount < 0) ohne Ergebnis, z. B. Umgliederung zwischen
 * Anlagen und Umlaufvermögen über zwei Zahlungen. Verkauf mindert die Buchwerte im Anlagenspiegel anteilig.
 */
export function sellAv(acc, amount, { why = 'investition', day = null, at, text = 'Umgliederung Sachanlagen' } = {}) {
  if (!Number.isFinite(amount) || !amount) return 0;
  if (amount < 0) { capex(acc, { what: text, cost: -amount, life: 40, why, pool: 'umgliederung', day, at, text }); return amount; }
  const list = acc.anl.filter((a) => a.konto === 'AV_SACH' && a.book > 0);
  const books = list.reduce((s, a) => s + a.book, 0);
  const x = Math.min(amount, books);
  if (!(x > 0)) return 0;
  post(acc, { why, kind: 'op', cf: 'inv', text, day, at, lines: [['KASSE', x], ['AV_SACH', -x]] });
  for (const a of list) { const k = 1 - x / books; a.book *= k; a.cost *= k; a.rate = a.book / Math.max(1, a.left ?? a.life); }
  acc.anl = acc.anl.filter((a) => a.book > 1e-6 || a.konto !== 'AV_SACH');
  return x;
}
/** Rückstellung bilden (Aufwand an Rückstellungen) bzw. auflösen (Rückstellungen an sonstige Erträge) */
export function provision(acc, konto, amount, opts = {}) { return amount > 0 ? accrue(acc, konto, 'RST', amount, { kind: 'einmal', ...opts }) : null; }
export function release(acc, amount, opts = {}) {
  const x = Math.min(Math.max(0, amount || 0), Math.max(0, -(acc.bal.RST ?? 0)));
  return x > 0 ? accrue(acc, 'RST', 'SBE', x, { kind: 'einmal', ...opts }) : null;
}

// ====================================================================== Abfragen
const val = (acc, k) => R.val(k, acc.bal[k] ?? 0);
/** laufendes Ergebnis (Erträge minus Aufwand, noch nicht abgeschlossen) */
export function result(acc) { let x = 0; for (const [k, b] of Object.entries(acc.bal)) if (R.isPL(k)) x -= b; return x; }
/** Eigenkapital: EK-Konten plus laufendes Ergebnis */
export function equity(acc) { let x = 0; for (const [k, b] of Object.entries(acc.bal)) if (R.isEK(k) || R.isPL(k)) x -= b; return x; }
/** Stufe 4: Ergebnis der Tagesbuchungen des laufenden Quartals (Forderungen minus Verbindlichkeiten des Quartals) */
export function clearNet(acc) {
  const base = (acc?.bal?.UV_ABR ?? 0) + (acc?.bal?.VB_ABR ?? 0);
  // Stufe 5: Tagesgeschäft an echte Forderungen und Verbindlichkeiten – das offene Ergebnis führt p5.open
  return acc?.p5 ? base + (acc.p5.open ?? 0) : base + (acc?.p4?.b?.mv ?? 0);
}
/** Wertbrücke: Nettofinanzposition minus Bezugswert (nur wertrelevante Buchungen, Abschnitt 4) */
export function nfpBridge(acc) { return (acc.bal.KASSE ?? 0) - finDebt(acc) - (acc.nfpRef ?? 0); }
/** Finanzschulden (Bank, Linie, Anleihen, Investitionskredite) */
export function finDebt(acc) { return ['FK_BANK', 'FK_RCF', 'FK_ANL', 'FK_INV'].reduce((s, k) => s + val(acc, k), 0); }
/** Bilanz in üblicher Darstellung */
export function balance(acc) {
  const groups = { AV: 0, UV: 0, KASSE: 0, EK: 0, RST: 0, FK: 0, VB: 0 };
  const items = {};
  for (const [k, b] of Object.entries(acc.bal)) {
    const a = R.account(k);
    if (!a || a.sub === 'GUV') continue;
    items[k] = R.val(k, b);
    groups[a.sub] += items[k];
  }
  const res = result(acc);
  groups.EK += res;
  const aktiva = groups.AV + groups.UV + groups.KASSE, passiva = groups.EK + groups.RST + groups.FK + groups.VB;
  return { items, result: res, groups, aktiva, passiva, eq: groups.EK, debt: finDebt(acc), cash: groups.KASSE };
}
/** GuV aus verdichteten Zeilen (je Konto; Abschlussbuchungen ausgenommen) */
export function guvOf(rows) {
  const by = {};
  for (const [key, a] of Object.entries(rows ?? {})) {
    const [k, , kind] = key.split('|');
    if (kind === 'abschluss' || !R.isPL(k)) continue;
    const g = k.startsWith('ERL.') ? 'ERL' : k;
    by[g] = (by[g] ?? 0) + R.val(k, a);
  }
  const v = (k) => by[k] ?? 0;
  const erl = v('ERL'), ertr = erl + v('SBE');
  const opex = ['MAT', 'PERS', 'ENER', 'LOG', 'FUE', 'MKT', 'STO', 'SBA', 'KAL'].reduce((s, k) => s + v(k), 0);
  const ebitda = ertr - opex, ebit = ebitda - v('AFA') - v('WM'), ebt = ebit + v('FIN_E') - v('FIN_A');
  return { ...by, ERL: erl, opex, ebitda, ebit, ebt, ni: ebt - v('STEU') };
}
/** Brücke je Ursache (Ergebnis- und Kassenwirkung) aus den verdichteten Zeilen */
export function bridgeOf(rows) {
  const gv = {}, kasse = {};
  for (const [key, a] of Object.entries(rows ?? {})) {
    const [k, why, kind] = key.split('|');
    if (kind === 'abschluss') continue;
    if (R.isPL(k)) gv[why] = (gv[why] ?? 0) - a;
    if (k === 'KASSE') kasse[why] = (kasse[why] ?? 0) + a;
  }
  return { gv, kasse };
}

/**
 * Kapitalfluss des laufenden Quartals: direkt (Zahlungen je Klasse) und indirekt (aus Ergebnis, Abschreibungen und
 * Bestandsänderungen seit Quartalsbeginn). Alle drei Summen ergeben die Änderung der Kasse.
 */
export function cashFlow(acc) {
  const q = acc.q, d = {};
  for (const k of new Set([...Object.keys(acc.bal), ...Object.keys(q.bal0)])) d[k] = (acc.bal[k] ?? 0) - (q.bal0[k] ?? 0);
  const ind = { lfd: q.ni + q.afa, inv: -q.afa, fin: -q.ni };
  for (const [k, x] of Object.entries(d)) {
    if (k === 'KASSE' || !x) continue;
    const a = R.account(k);
    if (!a) continue;
    if (a.sub === 'GUV') { ind.fin -= x; continue; }   // laufendes Ergebnis steckt im Eigenkapital (vor dem Abschluss)
    ind[a.cf] -= x;
  }
  const dKasse = d.KASSE ?? 0;
  return { direct: { ...q.cash }, indirect: ind, dKasse, sumDirect: q.cash.lfd + q.cash.inv + q.cash.fin, sumIndirect: ind.lfd + ind.inv + ind.fin };
}

// ====================================================================== Abschluss (Abschnitt 3.4)
/**
 * Quartalsabschluss: Steuern (mit Verlustvortrag) auf das Ergebnis vor Steuern, Berichte (GuV, Bilanz, Kapitalfluss,
 * Brücken), Ergebnisverwendung (GuV → Ergebnis des Quartals → Gewinnrücklagen), neues Quartal.
 * o = { day, at, label, extra } (extra: zusätzliche Angaben im Bericht, z. B. Abgleich mit der heutigen Bilanz)
 */
export function closeQuarter(acc, { day = null, at, label = null, extra = null } = {}) {
  // Steuern
  const g0 = guvOf(acc.q.rows);
  // Paket 7: die Wertminderung des Firmenwerts mindert die Steuer nicht (kein Steuervorteil aus einer Buchung ohne Zahlung)
  const ebt = g0.ebt + (g0.WM ?? 0);
  const t = R.taxOf(ebt, acc.tax.lossCf);
  if (t.tax > 0) accrue(acc, 'STEU', 'VB_SONST', t.tax, { why: 'steuern', kind: 'op', text: 'Ertragsteuern des Quartals', day, at });
  acc.tax.lossCf = t.lossCf;
  const guv = guvOf(acc.q.rows);
  const cf = cashFlow(acc);
  const bal = balance(acc);
  const br = bridgeOf(acc.q.rows);
  const rep = {
    day, label, from: acc.q.from, n: acc.q.n,
    guv: roundObj(guv), bilanz: { ...roundObj(bal.groups), aktiva: r2(bal.aktiva), passiva: r2(bal.passiva), items: roundObj(bal.items) },
    kf: { direct: roundObj(cf.direct), indirect: roundObj(cf.indirect), dKasse: r2(cf.dKasse) },
    bridge: { gv: roundObj(br.gv), kasse: roundObj(br.kasse) }, lossCf: r2(acc.tax.lossCf), lv: roundObj(acc.q.lv),
    kasse: { from: r2(acc.q.bal0.KASSE ?? 0), to: r2(acc.bal.KASSE ?? 0) }, nfpBr: r2(nfpBridge(acc)),
    // Paket 6: Abschreibungen und Investitionen auf Sachanlagen (ohne Firmenwert und aktivierte Erweiterungen)
    afaS: r2(acc.q.afaS ?? 0), capS: r2(acc.q.capS ?? 0),
    ...(extra ? { extra } : {}),
  };
  // Ergebnisverwendung: GuV-Konten auf „Ergebnis des Quartals“, dann in die Gewinnrücklagen
  const lines = [];
  let res = 0;
  for (const [k, b] of Object.entries(acc.bal)) if (R.isPL(k) && b) { lines.push([k, -b]); res -= b; }
  if (lines.length) {
    lines.push(['EK_ERG', -res]);
    post(acc, { why: 'abschluss', kind: 'abschluss', text: 'GuV auf Ergebnis des Quartals', day, at, lines });
    post(acc, { why: 'abschluss', kind: 'abschluss', text: 'Ergebnis in die Gewinnrücklagen', day, at, lines: [['EK_ERG', res], ['EK_GRL', -res]] });
  }
  acc.hist.push(rep);
  if (acc.hist.length > HIST_MAX) acc.hist.splice(0, acc.hist.length - HIST_MAX);
  acc.q = newQ(acc.bal, day);
  return rep;
}
function roundObj(o) { const out = {}; for (const [k, v] of Object.entries(o ?? {})) if (Number.isFinite(v)) out[k] = r2(v); return out; }

/** Dividende erklären (Gewinnrücklagen an erklärte Dividende) und zahlen (aus der Kasse) */
export function declareDividend(acc, amount, opts = {}) { return amount > 0 ? accrue(acc, 'EK_GRL', 'VB_DIV', amount, { why: 'dividende', kind: 'kapital', text: 'Dividende erklärt', ...opts }) : null; }
export function payDividend(acc, amount = Infinity, opts = {}) {
  const due = Math.max(0, -(acc.bal.VB_DIV ?? 0));
  const x = Math.min(due, Math.max(0, amount));
  return x > 0 ? post(acc, { why: 'dividende', kind: 'kapital', cf: 'fin', text: 'Dividende gezahlt', old: -x, ...opts, lines: [['VB_DIV', x], ['KASSE', -x]] }) : null;
}

/**
 * Treasury: Kasse unter minCash → Kreditlinie ziehen (über rcfMax hinaus ein Bankkredit); Überschuss über minCash
 * zahlt zuerst die Linie zurück. Gibt die Änderung der Kasse zurück.
 */
export function treasury(acc, { minCash = 0, rcfMax = Infinity, repay = true, day = null, at } = {}) {
  const k0 = acc.bal.KASSE ?? 0;
  const need = Math.max(0, minCash) - k0;
  if (need > 1e-6) {
    const room = Math.max(0, rcfMax - Math.max(0, -(acc.bal.FK_RCF ?? 0)));
    const rcf = Math.min(need, room), bank = need - rcf;
    if (rcf > 0) post(acc, { why: 'treasury', kind: 'fin', cf: 'fin', text: 'Kreditlinie gezogen', day, at, lines: [['KASSE', rcf], ['FK_RCF', -rcf]] });
    if (bank > 0) post(acc, { why: 'treasury', kind: 'fin', cf: 'fin', text: 'Bankkredit aufgenommen (Kreditlinie ausgeschöpft)', day, at, lines: [['KASSE', bank], ['FK_BANK', -bank]] });
  } else if (repay && -need > 1e-6) {
    const x = Math.min(-need, Math.max(0, -(acc.bal.FK_RCF ?? 0)));
    if (x > 0) post(acc, { why: 'treasury', kind: 'fin', cf: 'fin', text: 'Kreditlinie zurückgezahlt', day, at, lines: [['FK_RCF', x], ['KASSE', -x]] });
  }
  return (acc.bal.KASSE ?? 0) - k0;
}

// ====================================================================== Invarianten (Abschnitt 3.5)
/**
 * Prüft das Hauptbuch; gibt eine Liste der Befunde zurück (leer = in Ordnung).
 * o.rcfMax: Höchstbetrag der Kreditlinie; o.eqRef: Eigenkapital, das das Hauptbuch zeigen muss (Schatten: bs.eq).
 */
export function check(acc, { rcfMax = Infinity, eqRef = null, tol = 1 } = {}) {
  const out = [];
  if (!acc?.bal) return ['kein Hauptbuch'];
  let tot = 0;
  for (const [k, b] of Object.entries(acc.bal)) {
    if (!R.isAccount(k)) out.push(`unbekanntes Konto ${k}`);
    if (!Number.isFinite(b)) out.push(`Saldo ${k} nicht endlich`);
    tot += b;
  }
  const bal = balance(acc);
  const scale = Math.max(1, Math.abs(bal.aktiva), Math.abs(bal.passiva));
  const t = Math.max(tol, 1e-9 * scale);
  if (Math.abs(bal.aktiva - bal.passiva) > t) out.push(`Aktiva ${r2(bal.aktiva)} ≠ Passiva ${r2(bal.passiva)}`);
  if (Math.abs(tot) > t || Math.abs(acc.sum) > t) out.push(`Summe der Salden ${tot} / Journal ${acc.sum} ≠ 0`);
  if (Math.abs(bal.eq - equity(acc)) > t) out.push('Eigenkapital ≠ Summe der EK-Konten');
  if ((acc.bal.KASSE ?? 0) < -t) out.push(`Kasse negativ: ${r2(acc.bal.KASSE)}`);
  if (-(acc.bal.FK_RCF ?? 0) > rcfMax + t) out.push(`Kreditlinie ${r2(-(acc.bal.FK_RCF ?? 0))} über ${r2(rcfMax)}`);
  for (const a of acc.anl) if (!(a.book >= 0) || !Number.isFinite(a.book)) out.push(`Anlage ${a.id}: Buchwert ${a.book}`);
  for (const k of ['AV_SACH', 'AV_IMM']) {
    const books = acc.anl.filter((a) => a.konto === k).reduce((s, a) => s + a.book, 0);
    if (Math.abs(books - (acc.bal[k] ?? 0)) > t) out.push(`Anlagenspiegel ${k}: ${r2(books)} ≠ Saldo ${r2(acc.bal[k] ?? 0)}`);
  }
  const cf = cashFlow(acc);
  for (const c of R.CF) if (Math.abs(cf.direct[c] - cf.indirect[c]) > t) out.push(`Kapitalfluss ${c}: direkt ${r2(cf.direct[c])} ≠ indirekt ${r2(cf.indirect[c])}`);
  if (Math.abs(cf.sumDirect - cf.dKasse) > t) out.push(`Kapitalfluss ${r2(cf.sumDirect)} ≠ Änderung der Kasse ${r2(cf.dKasse)}`);
  // Stufe 4: das Ergebnis der Tagesbuchungen steht bis zum Abschluss nur im Hauptbuch (Bilanz der Aktie: zuletzt berichtet)
  if (eqRef !== null && Number.isFinite(eqRef) && Math.abs(bal.eq - clearNet(acc) - eqRef) > Math.max(tol, 1e-6 * Math.max(1, Math.abs(eqRef)))) out.push(`Eigenkapital ${r2(bal.eq - clearNet(acc))} ≠ Bilanz ${r2(eqRef)}`);
  return out;
}

/** Eröffnung aus Salden (accrules.openingBalance): eine Buchung „Eröffnung“, Anlagenspiegel mit dem Bestand */
export function openFrom(acc, bal, { life = 40, day = null, at, text = 'Eröffnungsbilanz' } = {}) {
  const lines = Object.entries(bal).filter(([, v]) => v);
  if (lines.length) post(acc, { why: 'eroeffnung', kind: 'eroeffnung', text, day, at, lines });
  // Eröffnung ist kein Zahlungsfluss: Quartal beginnt mit den Eröffnungssalden
  acc.q = newQ(acc.bal, day);
  acc.recent = acc.recent.filter((r) => r.kind === 'eroeffnung');
  for (const k of ['AV_SACH', 'AV_IMM']) {
    const v = acc.bal[k] ?? 0;
    if (v > 0) acc.anl.push({ id: `a0${k === 'AV_IMM' ? 'i' : 's'}`, what: k === 'AV_IMM' ? 'Geschäftswert (Bestand)' : 'Sachanlagen (Bestand)', ref: null, konto: k, cost: v, book: v, life: Math.max(1, Math.round(life)), left: Math.max(1, Math.round(life)), rate: v / Math.max(1, Math.round(life)), start: day, why: 'eroeffnung', pool: 'bestand' });
  }
  return acc;
}

// ====================================================================== Schattenbuchhaltung (Stufe 1, Abschnitte 8 und 9)
// Ab firmAcc ≥ 1 bekommt jede aktive Spielerfirma ein Hauptbuch (pf.acc), eröffnet aus den heutigen Bilanzwerten. Alle
// Geldbewegungen der heutigen Rechnung werden über Haken in credit.js, firmops.js, firminfo.js, firmmarket.js und
// firm.js parallel gebucht. Die heutige Rechnung bleibt maßgeblich: Die Haken lesen nur, ziehen keinen Zufall und
// ändern nichts an Konsens, Kurs, Kasse oder Bilanz (f.bs); das Eigenkapital des Hauptbuchs folgt bs.eq genau, Kasse,
// Schulden und Anlagen zeigen, wie die Firma mit echter Buchführung dastünde (Messung Schatten gegenüber heute).

/** Zusammenhang der laufenden Buchung (gesetzt von firminfo.track und firmops.book, synchron) */
let CUR = { why: null, src: null, konto: null, run: false, lev: null };
/** Ursache für die Dauer von fn (Gewinnbrücke, firminfo.track) */
export function withWhy(why, fn) { const p = CUR; CUR = { ...CUR, why }; try { return fn(); } finally { CUR = p; } }
/** Buchung der Steuerung (firmops.book): Kosten und Erträge statt Ausschüttung und Einlage; o: { why, konto } */
export function asBook(fn, o = {}) { const p = CUR; CUR = { ...CUR, src: 'book', ...o }; try { return fn(); } finally { CUR = p; } }
/** Stufe 4: laufender Posten (Quartals- bzw. Tagesabrechnung) – Buchung der Steuerung als Abweichung in ihrer Kostenart */
export function asRun(fn, o = {}) { const p = CUR; CUR = { ...CUR, run: true, ...o }; try { return fn(); } finally { CUR = p; } }
/** Stufe 4: Änderung des Gewinnniveaus einer bestimmten Kostenart der Hebel zuordnen (z. B. Werbung statt Marke) */
export function withLev(lev, fn) { const p = CUR; CUR = { ...CUR, lev }; try { return fn(); } finally { CUR = p; } }

/** eingestellte Stufe (0 aus, 1 Schatten …) */
export function stage(F) { const v = Math.floor(Number(F?.cfg?.firmAcc) || 0); return Math.max(0, Math.min(5, v)); }
/** Hauptbuch dieser Firma wird geführt */
export const live = (pf) => pf?.acc?.v === R.ACC_V && pf.status !== 'closed';
const whyOk = (w) => (R.WHY.has(w) ? w : 'sonst');
/** erwarteter Quartalsgewinn in € ohne Prognose-Aufschlag (wie firminfo.expE) */
const expE = (s) => { const f = s?.fund; return f ? (f.consensus / (1 + (f.gbias ?? 0))) * (s.shares ?? 0) : 0; };
function regionOf(pf) { return (pf.sites ?? []).find((x) => x.main)?.region ?? pf.region ?? null; }
function paramsOf(F, pf) {
  const c = F.cfg ?? {};
  // ohne Paket 6 die bisherige Kalibrierung (Personal und Energie als Anteil der Kosten)
  return R.sectorParams(pf.sector, { region: regionOf(pf), persK: Number(c.firmAccPersK) || 1, wageK: Number(c.firmAccWageK) || 1, p6: on6(F) });
}
const kalMinOf = (F) => (Number.isFinite(Number(F.cfg?.firmAccKalMin)) ? Number(F.cfg.firmAccKalMin) : R.KAL_MIN);
/** Quartalsgewinn für die Kalibrierung: wahre Erwartung, mindestens 0,4 % des Eigenkapitals (wie firmops.qE) */
const calE = (E, s) => (E > 0 ? E : Math.max(1, 0.004 * Math.max(0, s?.fund?.bs?.eq ?? 0)));
/**
 * Mindestkasse: bis Paket 6 15 % des Quartalsumsatzes; mit Paket 6 (acc.p6) Tage der laufenden Kosten der Branche
 * (accrules.BRANCH cashMin), dazu die Reserve aus dem Börsengang (bleibt Kasse, bezahlt keine Erweiterungen)
 */
const minCashOf = (a) => (a.p6 ? R.cashMinOf(a.p6.sector, Math.max(0, (a.plan?.U ?? 0) - (a.plan?.ebitda ?? 0))) : 0.15 * Math.max(0, a.plan?.U ?? 0));
const resOf = (a) => Math.max(0, a.p6?.res ?? 0);
/** Paket 6 (Größenordnungen der Bilanz, Gründung als Übernahme): ab Stufe 5, Schalter firmAcc6 */
export const on6 = (F) => stage(F) >= 5 && F?.cfg?.firmAcc6 !== false && F?.cfg?.firmAcc6 !== 0;
/** Bezeichnung des Firmenwerts aus der Übernahme bei der Gründung (Anlagenspiegel) */
export const GW_FOUND = 'Geschäfts- oder Firmenwert (Übernahme)';
/** Bezeichnung des aktivierten Teils einer Erweiterung über der Anlagenintensität der Branche */
export const ERW_IMM = 'Erweiterungen: Markterschließung und Entwicklung';
const rcfMaxOf = (a) => Math.max(a.plan?.U ?? 0, 0.25 * Math.abs(equity(a)), 1);

/**
 * Hauptbuch eröffnen (Abschnitt 8): Kasse, Finanzschulden (laufende Anleihen umgegliedert), Umlaufvermögen und
 * Eigenkapital wie heute, Sachanlagen als Saldo; Treiber kalibriert auf den erwarteten Quartalsgewinn. Ändert nichts
 * außer pf.acc.
 */
export function open(F, pf, s = F.stockOf(pf), { force = false } = {}) {
  if (!pf || pf.status === 'closed' || !s?.fund?.bs) return null;
  if (live(pf) && !force) return pf.acc;
  const g = F.g, f = s.fund, b = f.bs, day = g.day ?? 0;
  const scale = pf.scale ?? 1;
  const bonds = (pf.bonds ?? []).filter((x) => x.status === 'live').reduce((t, x) => t + (x.face ?? 0) * scale, 0);
  const paidIn = Object.values(pf.holders ?? {}).reduce((t, h) => t + (h.paid ?? 0), 0) * scale + (pf.proceeds ?? 0);
  const sp = paramsOf(F, pf);
  const E = calE(expE(s), s);
  const op = R.openingPlan({ E, m: baseMargin(s), sector: pf.sector, region: regionOf(pf), persK: Number(F.cfg?.firmAccPersK) || 1, wageK: Number(F.cfg?.firmAccWageK) || 1, kalMin: kalMinOf(F), shares: s.shares, paidIn, bonds, bs: b, p6: on6(F) });
  const acc = newAcc({ day, at: null });
  openFrom(acc, op.bal, { life: op.life, day, at: acc.openedAt });
  acc.drv = op.cal.drv;
  acc.plan = { ...roundObj(op.cal.plan), at: day };
  acc.nfpRef = b.bank ? 0 : (b.cash ?? 0) - (b.debt ?? 0);
  acc.wcMode = b.bank ? 'bank' : b.wc ? 'sc' : 'tage';
  acc.life = op.life;
  acc.open = {
    day, eq: Math.round(b.eq), cash: b.bank ? null : Math.round(b.cash ?? 0), debt: b.bank ? null : Math.round(b.debt ?? 0), bonds: Math.round(bonds),
    E: Math.round(E), U: Math.round(op.cal.U), N: Math.round(op.cal.N * 10) / 10, life: Math.round(op.life * 10) / 10,
    lifeRaw: op.info.lifeRaw === null ? null : Math.round(op.info.lifeRaw * 10) / 10, avGap: Math.round(op.info.avGap ?? 0), unit: sp.unit,
  };
  acc.err = 0;
  pf.acc = acc;
  return acc;
}

/** Firma eröffnen, falls noch nicht geschehen (setup: vorher firm.setupNow, damit Produkte und Lieferkette stehen) */
export function ensure(F, pf, { setup = true, founding = false } = {}) {
  if (stage(F) < 1 || !pf || pf.status === 'closed') return false;
  if (live(pf)) { switchStage(F, pf); return false; }
  try {
    if (setup) F.setupNow?.(pf);
    const s = F.stockOf(pf);
    const ok = founding && stage(F) >= 2 && !s?.fund?.bs?.bank ? !!openFounding(F, pf, s) : !!open(F, pf);
    if (ok) switchStage(F, pf);
    return ok;
  } catch (e) { console.warn('[buchhaltung/eroeffnung]', pf.id, e.message); return false; }
}
/** alle aktiven Firmen eröffnen (Laden, Tageslauf); gibt die Zahl der neu eröffneten zurück. Stufe 2: umstellen */
export function ensureAll(F, opts = {}) {
  if (stage(F) < 1) {
    for (const pf of F.active?.() ?? []) if (F.stockOf(pf)?.fund?.bs?.accV) deactivate(F, pf, F.stockOf(pf));
    return 0;
  }
  let n = 0;
  for (const pf of F.active?.() ?? []) if (ensure(F, pf, opts)) n++;
  return n;
}

/** nach einer Zahlung: Kasse nie unter 0 (Kreditlinie) */
// Stufe 5: über den Rahmen hinaus wird die Linie überzogen (Liquiditätslücke mit Frist) statt still ein Bankkredit
/**
 * Erklärte Dividende zahlen, danach Kasse wiederherstellen (Kreditlinie). Paket 6: Was davon die Kreditlinie trägt
 * (Kasse über der Mindestkasse reichte nicht), steht als Warnung „Dividende aus Kreditlinie“ in der Karte Liquidität.
 */
function divPay(a, day) {
  const due = Math.max(0, -(a.bal.VB_DIV ?? 0)), free = Math.max(0, (a.bal.KASSE ?? 0) - minCashOf(a));
  payDividend(a, Infinity, { day });
  keepCash(a, day);
  if (a.p6 && due > 0) a.p6.divRcf = due > free + 1 ? { day, div: Math.round(due), rcf: Math.round(due - free) } : null;
}
function keepCash(a, day) { if ((a.bal.KASSE ?? 0) < 0) treasury(a, { minCash: 0, rcfMax: a.p5 ? Infinity : rcfMaxOf(a), repay: false, day }); }

/**
 * Haken aus credit.js (nur Spielerfirmen): kind 'payout' | 'capital' | 'buyback' | 'wc' | 'acq' | 'earnings' | 'sanierung'.
 * Fehler zählen nur (pf.acc.err) und gehen ins Protokoll – die heutige Rechnung läuft unberührt weiter.
 */
export function onCredit(F, kind, s, amount, extra = {}) {
  if (stage(F) < 1) return;
  const pf = F.get?.(s?.firm);
  if (!live(pf)) return;
  const a = pf.acc, day = F.g.day ?? null;
  try {
    switch (kind) {
      case 'payout': {
        if (!(amount > 0)) return;
        if (CUR.src === 'book' && CUR.capex && ledgerOf(F, pf, s)) {
          // Stufe 2: Standorte, Lager, Fuhrpark und Langzeitprojekte als Investition (Anlagenspiegel, Abschreibung).
          // Stufe 3: Wirkung auf den Konsens nur über die Abschreibung (bei Investitionskredit auch die Zinsen) in der Plan-GuV
          const c = CUR.capex, kd = R.ANL_KINDS[c.kind] ?? R.ANL_KINDS.erweiterung, fin = c.fin === 'FK_INV' ? 'FK_INV' : 'KASSE';
          const af0 = afaPlan(a);
          capex(a, { what: c.what ?? kd.label, cost: amount, life: c.life ?? kd.life, why: whyOk(CUR.why), fin, pool: c.pool ?? null, day });
          if (planOf(F, pf, s)) planEvent(F, pf, s, { afa: afaPlan(a) - af0, zins: fin === 'FK_INV' ? (Math.max(0, s.fund.bs.kd ?? 0.04) * amount) / 4 : 0, what: c.what ?? kd.label, cost: amount });
        } else if (CUR.src === 'book' && CUR.run && plan4Of(F, pf, s)) {
          // Stufe 4: laufender Posten als Abweichung in seiner Kostenart (wertwirksam wie ein Einmalposten)
          const k = runAcc(CUR.why, -1, CUR.konto);
          const valNfp = pf.status === 'listed' ? -amount : 0;
          post(a, { why: whyOk(CUR.why), kind: 'abw', cf: 'lfd', day, text: `${R.account(k).label} (Abweichung vom Plan)`, lines: [['KASSE', -amount], [k, amount]], valNfp, quiet: !!CUR.quiet });
        } else if (CUR.src === 'book') {
          // Stufe 3: Einmalaufwand wirkt über die Wertbrücke (Kasse 1 : 1, notierte Firmen) statt über den Konsens
          const k = CUR.konto ?? R.costAccount(CUR.why);
          const valNfp = planOf(F, pf, s) && pf.status === 'listed' ? -amount : 0;
          post(a, { why: whyOk(CUR.why), kind: 'einmal', cf: 'lfd', day, text: R.account(k).label, lines: [['KASSE', -amount], [k, amount]], valNfp });
        } else cash(a, 'EK_GRL', -amount, { why: 'ausschuettung', kind: 'kapital', cf: 'fin', day, text: 'Ausschüttung an die Inhaber' });
        break;
      }
      case 'capital': {
        if (!(amount > 0)) return;
        if (CUR.src === 'book' && CUR.run && plan4Of(F, pf, s)) {
          const k = runAcc(CUR.why, 1, CUR.konto);
          const valNfp = pf.status === 'listed' ? amount : 0;
          post(a, { why: whyOk(CUR.why), kind: 'abw', cf: 'lfd', day, text: `${R.account(k).label} (Abweichung vom Plan)`, lines: [['KASSE', amount], [k, -amount]], valNfp, quiet: !!CUR.quiet });
        } else if (CUR.src === 'book') {
          const k = CUR.konto ?? R.incomeAccount(CUR.why);
          const valNfp = planOf(F, pf, s) && pf.status === 'listed' ? amount : 0;
          post(a, { why: whyOk(CUR.why), kind: 'einmal', cf: 'lfd', day, text: R.account(k).label, lines: [['KASSE', amount], [k, -amount]], valNfp });
        } else {
          const gez = Math.max(0, Math.round((s.shares ?? 0) * R.PAR) + (a.bal.EK_GEZ ?? 0));
          const x = Math.min(gez, amount);
          post(a, { why: whyOk(extra.why ?? 'kapital'), kind: 'kapital', cf: 'fin', day, text: 'Einlage bzw. Kapitalerhöhung', lines: [['KASSE', amount], ['EK_GEZ', -x], ['EK_KRL', -(amount - x)]] });
        }
        break;
      }
      case 'buyback':
        if (amount > 0) post(a, { why: 'rueckkauf', kind: 'kapital', cf: 'fin', day, text: 'Aktienrückkauf', lines: [['EK_EIG', amount], ['KASSE', -amount]] });
        break;
      case 'acq': {
        if (!(amount > 0)) return;
        post(a, { why: 'zukauf', kind: 'fin', cf: 'fin', day, text: 'Kaufpreisfinanzierung', lines: [['KASSE', amount], ['FK_BANK', -amount]] });
        capex(a, { what: extra.name ? `Zukauf ${String(extra.name).slice(0, 40)}` : 'Zukauf', konto: 'AV_IMM', cost: amount, life: 40, why: 'zukauf', day, text: 'Geschäftswert aus Zukauf' });
        break;
      }
      case 'wc': wcSync(a, amount, extra.parts, day, ledgerOf(F, pf, s), pf); break;
      case 'earnings': closeShadow(F, pf, s, amount, extra); break;
      case 'sanierung': {
        let rest = Math.max(0, amount);
        const lines = [];
        for (const k of ['FK_BANK', 'FK_RCF', 'FK_INV', 'FK_ANL']) { const x = Math.min(rest, Math.max(0, -(a.bal[k] ?? 0))); if (x > 0) { lines.push([k, x]); rest -= x; } }
        const tot = lines.reduce((t, l) => t + l[1], 0);
        if (tot > 0) post(a, { why: 'sanierung', kind: 'kapital', day, text: 'Schuldenschnitt', lines: [...lines, ['EK_GRL', -tot]] });
        break;
      }
      default: return;
    }
    keepCash(a, day);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung]', pf.id, kind, e.message); }
}

/**
 * Umlaufvermögen der Lieferkette (credit.onWorkingCapital): Bestände wie in der Bilanz; der Geldteil (dNWC) geht über die
 * Kasse, der Rest (Basis, die die heutige Rechnung nicht bezahlt) wird gegen Sachanlagen umgegliedert.
 */
function wcSync(a, dNWC, parts, day, full = false, pf = null) {
  if (!parts) return;
  const tgt = { UV_VOR: parts.inv, UV_FORD: parts.ar, VB_LUL: Number.isFinite(parts.ap) ? -parts.ap : undefined };
  // Stufe 4b: Vorräte entstehen aus Einkauf und Verbrauch (Tagesbuchung); die Lieferkette setzt nur den Zielbestand
  if (a.p4?.b && full) {
    if (Number.isFinite(parts.inv)) { a.p4.b.invT = Math.max(0, parts.inv); a.p4.b.sv0 = safetyVal(pf); }
    delete tgt.UV_VOR;
  }
  // Stufe 5: Forderungen und Verbindlichkeiten entstehen aus Rechnungen und Zahlungen – die Lieferkette setzt nur das Ziel
  if (a.p5 && full) {
    if (Number.isFinite(tgt.UV_FORD)) a.p5.T.ford = Math.max(0, tgt.UV_FORD);
    if (Number.isFinite(tgt.VB_LUL)) a.p5.T.lul = Math.max(0, -tgt.VB_LUL);
    delete tgt.UV_FORD; delete tgt.VB_LUL;
  }
  const lines = [];
  let tot = 0;
  for (const [k, v] of Object.entries(tgt)) {
    if (!Number.isFinite(v)) continue;
    const d = v - (a.bal[k] ?? 0);
    if (Math.abs(d) < 1e-6) continue;
    lines.push([k, d]); tot += d;
  }
  a.wcMode = 'sc';
  if (!lines.length) return;
  post(a, { why: 'umlauf', kind: 'op', cf: 'lfd', day, text: 'Umlaufvermögen (Lieferkette)', lines: [...lines, ['KASSE', -tot]] });
  // Stufe 2: Bestände werden voll aus der Kasse bezahlt (keine Umgliederung gegen Sachanlagen mehr)
  if (full) return;
  const cashPart = Number.isFinite(dNWC) ? dNWC : 0;
  const rest = tot - cashPart;
  if (Math.abs(rest) > 1e-6) sellAv(a, rest, { why: 'umlauf', day, text: 'Umgliederung Anlagen und Umlaufvermögen (Basis)' });
}

/** Quartalsgewinn je Aktie ohne Überraschung (wahre Erwartung des Quartals) */
function expectedNi(q, ni) {
  const x = Number.isFinite(q?.under) ? q.under : Number.isFinite(q?.surprise) ? q.surprise : 0;
  return 1 + x > 0.2 ? ni / (1 + x) : ni;
}

/**
 * Quartalsabschluss im Schatten (aus credit.onEarnings, nach der heutigen Fortschreibung): Das Ergebnis des Quartals
 * trifft genau den heutigen Quartalsgewinn plus die schon gebuchten Kosten und Erträge (so folgt das Eigenkapital
 * bs.eq). Zusammensetzung aus der Plan-GuV (kalibriert auf die wahre Erwartung, mit echten Abschreibungen und Zinsen);
 * die Überraschung als Mengenabweichung im Stammgeschäft. Dazu Ersatzinvestitionen, Umlaufvermögen, Steuern,
 * Ergebnisverwendung, Dividende, Treasury und der Abgleich mit der heutigen Bilanz.
 */
function closeShadow(F, pf, s, ni, extra) {
  if (plan4Of(F, pf, s)) return close4(F, pf, s, ni, extra);
  if (planOf(F, pf, s)) return close3(F, pf, s, ni, extra);
  const a = pf.acc, g = F.g, day = g.day ?? null, f = s.fund, b = f.bs, q = extra?.ev?.quarter ?? f.quarters?.at(-1);
  const bank = !!b.bank;
  const led = ledgerOf(F, pf, s);
  // Pfad des Verschuldungsziels (Stufe 2): Nettoschulden zu Beginn, wie die bisherige Rechnung sie sähe
  const nd0 = led ? effNdOf(a, b) + (a.q.old ?? 0) : 0;
  // offene Verpflichtungen des Vorquartals: Steuern und nicht gezahlte Dividende
  const vb = -(a.bal.VB_SONST ?? 0);
  if (vb > 0) cash(a, 'VB_SONST', -vb, { why: 'steuern', kind: 'op', day, text: 'Steuern des Vorquartals gezahlt' });
  payDividend(a, Infinity, { day });
  keepCash(a, day);
  // Ziel: Ergebnis des Quartals = schon gebucht + heutiger Quartalsgewinn (ohne den Teil, der schon im Gewinn steckt)
  const pre = a.q.ni;
  const target = pre - (a.q.inEps ?? 0) + ni;
  const ebtTot = R.ebtFor(target, a.tax.lossCf);
  const opEbt = ebtTot - pre;
  // echte Abschreibungen und Zinsen auf die Finanzschulden des Hauptbuchs (Schuldzins der Bilanz)
  const afa = depreciate(a, { day });
  const kd = bank ? 0 : Math.max(0, b.kd ?? 0.04);
  // Stufe 2: Kupons der Anleihen sind am Kupontag gebucht (onCoupon) – hier nur Bank, Linie und Investitionskredite
  const zins = (kd * (finDebt(a) - (led ? val(a, 'FK_ANL') : 0))) / 4;
  if (zins > 0) cash(a, 'FIN_A', -zins, { why: 'zinsen', kind: 'op', day, text: 'Zinsen auf Finanzschulden' });
  // Plan-GuV des Quartals (wahre Erwartung), Zusammensetzung des operativen Ergebnisses
  const sp = paramsOf(F, pf);
  const Eexp = calE(expectedNi(q, ni), s);
  const cal = R.calibrate({ E: Eexp, m: baseMargin(s), afa, zins, kalMin: kalMinOf(F), ...sp });
  const p = cal.plan;
  const need = opEbt + afa + zins;   // EBITDA, das die Zusammensetzung liefern muss
  let U = p.U, MAT = p.MAT, ENER = p.ENER, LOG = p.LOG;
  const cm = Math.max(0.05, (p.U - p.MAT - p.ENER - p.LOG) / Math.max(1, p.U));
  let r = need - p.ebitda, dKal = 0;
  let dU = r / cm;
  if (dU < -0.8 * p.U) { dU = -0.8 * p.U; dKal = -(r - dU * cm); }
  const k = dU / Math.max(1, p.U);
  U += dU; MAT += p.MAT * k; ENER += p.ENER * k; LOG += p.LOG * k;
  const lines = [['ERL.base', -U], ['MAT', MAT], ['ENER', ENER], ['LOG', LOG], ['PERS', p.PERS], ['KAL', p.KAL + dKal]];
  for (const kk of ['STO', 'SBA', 'MKT', 'FUE']) if (p[kk]) lines.push([kk, p[kk]]);
  const net = lines.reduce((t, l) => t + l[1], 0);
  post(a, { why: 'markt', kind: 'op', cf: 'lfd', day, text: `Geschäft des Quartals ${q?.label ?? ''}`.trim(), lines: [...lines, ['KASSE', -net]] });
  // Ersatzinvestitionen (Abschreibungen plus Wachstum)
  const capexAmt = afa * (1 + Math.max(0, f.g ?? 0) / 4);
  if (capexAmt > 0) capex(a, { what: 'Ersatz- und Erweiterungsinvestitionen', cost: capexAmt, life: led ? R.ANL_KINDS.ausstattung.life : a.life ?? 40, why: 'investition', pool: 'ersatz', day });
  // Umlaufvermögen aus Tagen (ohne Lieferkette)
  if (a.wcMode === 'tage') {
    const d = sp.days;
    const tgt = { UV_VOR: (MAT * d.dio) / 91, UV_FORD: (U * d.dso) / 91, VB_LUL: -((MAT + ENER + LOG) * d.dpo) / 91 };
    const wl = [];
    let tot = 0;
    for (const [kk, v] of Object.entries(tgt)) { const dd = v - (a.bal[kk] ?? 0); if (Math.abs(dd) > 1e-6) { wl.push([kk, dd]); tot += dd; } }
    if (wl.length) post(a, { why: 'umlauf', kind: 'op', cf: 'lfd', day, text: 'Umlaufvermögen (Tage)', lines: [...wl, ['KASSE', -tot]] });
  }
  if (bank) bankSync(a, b, day);
  keepCash(a, day);
  a.drv = cal.drv;
  a.plan = { ...roundObj(p), at: day };
  const div = Number(extra?.div) || 0;
  // Stufe 2: Treasury vor dem Abschluss (Investition und Kredite gehören in den Kapitalfluss dieses Quartals)
  if (led) treasuryPath(F, pf, s, { nd0, ni, div, da: extra?.da ?? 0, e: extra?.e ?? 0, day });
  const rep = closeQuarter(a, { day, at: null, label: q?.label ?? null });
  // Dividende erklären (bs.eq hat sie schon abgezogen), Zahlung am Ex-Tag
  if (div > 0) declareDividend(a, div, { day });
  if (!led) treasury(a, { minCash: bank ? 0 : minCashOf(a), rcfMax: rcfMaxOf(a), repay: true, day });
  a.rcfMax = rcfMaxOf(a);
  rep.cmp = compare(a, b);
  rep.ni = Math.round(ni); rep.target = Math.round(target);
  return rep;
}

/** vereinfachte Bankbilanz: Kundenkredite folgen der Bilanzsumme, Einlagen gleichen aus */
function bankSync(a, b, day) {
  const assets = Math.max(0, b.assets ?? 0);
  const cashT = 0.04 * assets;
  const av = a.bal.AV_SACH ?? 0;
  const kred = Math.max(0, assets - cashT - av) - (a.bal.BK_KRED ?? 0);
  if (Math.abs(kred) > 1e-6) cash(a, 'BK_KRED', -kred, { why: 'bank', kind: 'op', day, text: 'Kundenkredite' });
  const dk = cashT - (a.bal.KASSE ?? 0);
  if (Math.abs(dk) > 1e-6) cash(a, 'BK_EINL', dk, { why: 'bank', kind: 'op', day, text: 'Einlagen und Refinanzierung' });
}

/** Abgleich Hauptbuch gegen heutige Bilanz (Messung) */
export function compare(a, b) {
  const bl = balance(a);
  const uv = (bl.items.UV_VOR ?? 0) + (bl.items.UV_FORD ?? 0) + (bl.items.UV_SONST ?? 0) - (bl.items.VB_LUL ?? 0);
  const out = { eq: [Math.round(bl.eq), Math.round(b?.eq ?? 0)], av: Math.round(bl.groups.AV), nwc: Math.round(uv) };
  if (!b?.bank) { out.cash = [Math.round(bl.cash), Math.round(b?.cash ?? 0)]; out.debt = [Math.round(bl.debt), Math.round(b?.debt ?? 0)]; }
  else out.assets = [Math.round(bl.aktiva), Math.round(b.assets ?? 0)];
  return out;
}

/** Ex-Tag der Dividende (firm.onDividend): erklärte Dividende aus der Kasse zahlen */
export function onExDiv(F, pf) {
  if (stage(F) < 1 || !live(pf)) return;
  try { divPay(pf.acc, F.g.day); sync(F, pf); } catch (e) { pf.acc.err = (pf.acc.err ?? 0) + 1; console.warn('[buchhaltung/dividende]', pf.id, e.message); }
}
/** Firmenanleihe ausgegeben (Erlös in die Kasse) bzw. zurückgezahlt (aus der Kasse); amount in Firmen-€ */
export function onBond(F, pf, op, amount) {
  if (stage(F) < 1 || !live(pf) || !(amount > 0)) return;
  const a = pf.acc, day = F.g.day;
  try {
    if (op === 'issue') post(a, { why: 'anleihe', kind: 'fin', cf: 'fin', day, text: 'Anleihe ausgegeben', lines: [['KASSE', amount], ['FK_ANL', -amount]] });
    else {
      const x = Math.min(amount, Math.max(0, -(a.bal.FK_ANL ?? 0)));
      if (x > 0) post(a, { why: 'anleihe', kind: 'fin', cf: 'fin', day, text: 'Anleihe zurückgezahlt', lines: [['FK_ANL', x], ['KASSE', -x]] });
      keepCash(a, day);
    }
    sync(F, pf);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/anleihe]', pf.id, e.message); }
}
/** Änderung des Gewinnniveaus (firminfo.track): nur gemerkt, keine Buchung (Plan, nicht Ist) */
export function onLevel(pf, why, lv) {
  if (!live(pf) || !Number.isFinite(lv)) return;
  const k = whyOk(why), p3 = pf.acc.p3;
  if (p3 && pf.acc.p4) {
    // Stufe 4: Kostenart der Hebel (Werbung, Standorte, Lohn …) statt „Übrige Betriebskosten“
    const x = lv - (p3.inTrack ?? 0);
    p3.inTrack = 0;
    // Stufe 4b: Segmente (Ausland, Töchter, Zukäufe, Staat, Großkunden) und Patente behalten ihre Ursache
    const key = CUR.lev ?? (pf.acc.p4.b && (R.SEG[k] || k === 'patente') ? k : levKey(k));
    if (Math.abs(x) > 1e-9) pf.acc.p4.lv[key] = (pf.acc.p4.lv[key] ?? 0) + x;
  } else if (p3) {
    // Stufe 3: Änderung des Gewinnniveaus aus einer Entscheidung (ohne den Teil, den die Plan-GuV schon kennt, z. B.
    // Abschreibung einer Investition) – der Absorber ordnet sie den „Übrigen Betriebskosten“ zu
    const x = lv - (p3.inTrack ?? 0);
    p3.inTrack = 0;
    if (Math.abs(x) > 1e-9) p3.lv[k] = (p3.lv[k] ?? 0) + x;
  }
  if (!lv) return;
  pf.acc.q.lv[k] = (pf.acc.q.lv[k] ?? 0) + lv;
}

// ====================================================================== Stufe 2: Bilanz echt, Kasse aus Zahlungen (Abschnitt 13 E2)
// Ab firmAcc ≥ 2 ist das Hauptbuch maßgeblich für die Bilanz der Aktie: f.bs (eq, cash, debt, nd) wird nach jeder Buchung
// gespiegelt (credit.syncFromLedger), die Ziel-Verschuldungs- und Kassenformel in credit.onEarnings entfällt. Gewinn und
// Konsens bleiben bis Stufe 3 wie bisher. Beim Umschalten springen Kasse und Schulden (Schattenkasse ≈ +63 % des EK);
// damit Wert und Note nicht springen, hält die Überleitung b.br = { cash, debt } (alt − Hauptbuch zum Umschaltzeitpunkt)
// die Bewertungs- und Notengrößen (Nettoschulden, Schulden für die Zinsdeckung) fest: Nur spätere Änderungen wirken.
// Neue Firmen starten ohne Überleitung. Computerfirmen und Spielerbanken (vereinfachte Bankbilanz) bleiben unberührt.

/** Hauptbuch ist für diese Firma maßgeblich (Stufe 2, umgestellt) */
export function ledgerOf(F, pf, s = F?.stockOf?.(pf)) { return stage(F) >= 2 && live(pf) && !!s?.fund?.bs?.accV && !s.fund.bs.bank; }
/** Nettoschulden für Bewertung, Note und Verschuldungsziel: Hauptbuch plus Überleitung aus der Umstellung */
function effNdOf(a, b) { const br = b?.br; return finDebt(a) - (a.bal.KASSE ?? 0) + (br ? (br.debt ?? 0) - (br.cash ?? 0) : 0); }

/** Bilanz der Aktie aus dem Hauptbuch spiegeln (Eigenkapital, Kasse, Schulden, Nettoschulden, Wertbrücke) */
export function mirror(pf, s) {
  const a = pf?.acc, b = s?.fund?.bs;
  if (!a || !b || b.bank) return false;
  const bl = balance(a);
  // Stufe 4: Eigenkapital wie zuletzt berichtet plus Zahlungen – das Tagesergebnis kommt mit dem Abschluss dazu
  b.eq = bl.eq - clearNet(a); b.cash = bl.cash; b.debt = bl.debt; b.nd = bl.debt - bl.cash;
  b.nfpBr = nfpBridge(a);
  if (Math.abs(b.nfpBr) < 1e-6) b.nfpBr = 0;
  return true;
}
/** nach einer Buchung außerhalb von credit.js: spiegeln, wenn die Firma umgestellt ist */
function sync(F, pf, s = F.stockOf?.(pf)) { if (ledgerOf(F, pf, s)) mirror(pf, s); }
/** Spiegel für credit.syncFromLedger (gibt true zurück, wenn gespiegelt wurde) */
export function syncStock(F, s) {
  const pf = F.get?.(s?.firm);
  return ledgerOf(F, pf, s) ? mirror(pf, s) : false;
}

/** Stufe der Firma an die Einstellung anpassen (umstellen bzw. zurück) */
function switchStage(F, pf) {
  const s = F.stockOf(pf);
  if (!s?.fund?.bs || s.fund.bs.bank) return;
  // Stufe 5 zuerst zurücknehmen, wenn die Einstellung tiefer steht (vor Stufe 4b und 4)
  if (pf.acc?.p5 && !on5(F)) deactivate5(F, pf);
  if (stage(F) >= 2 && !s.fund.bs.accV && !pf.acc?.e2fail) activate(F, pf, s);
  else if (stage(F) < 2 && s.fund.bs.accV) deactivate(F, pf, s);
  // Stufe 3: Konsens aus der Plan-GuV (umgestellte Firmen ohne Rückfall)
  if (stage(F) < 4 && pf.acc?.p4) deactivate4(F, pf);
  if (stage(F) >= 3 && ledgerOf(F, pf, s) && !pf.acc.p3 && !pf.acc.e3fail) activate3(F, pf, s);
  else if (stage(F) < 3 && pf.acc?.p3) deactivate3(F, pf);
  // Stufe 4: Euro-Treiber mit täglicher Buchung (Firmen auf Stufe 3 ohne Rückfall)
  if (stage(F) >= 4 && planOf(F, pf, s) && !pf.acc.p4 && !pf.acc.e4fail) activate4(F, pf, s);
  // Stufe 4b (Schalter firmAcc4b): Bestände aus Bewegungen, Preis und Menge, Segmente, Anlaufkurve
  if (pf.acc?.p4?.b && !on4b(F)) deactivate4b(F, pf);
  else if (on4b(F) && plan4Of(F, pf, s) && !pf.acc.p4.b && !pf.acc.e4bfail) activate4b(F, pf, s);
  // Stufe 5: Zahlungsziele, Liquidität, Investition nach Kapazität, Wachstum aus Investitionen
  if (on5(F) && plan4bOf(F, pf, s) && !pf.acc.p5 && !pf.acc.e5fail) activate5(F, pf, s);
  // Paket 6: Größenordnungen der Bilanz (Mindestkasse der Branche, Reserve aus dem Börsengang, Firmenwert)
  if (pf.acc?.p6 && !on6(F)) deactivate6(F, pf);
  else if (on6(F) && plan5Of(F, pf, s) && !pf.acc.p6 && !pf.acc.e6fail) activate6(F, pf, s);
}

/** Sachanlagen des Bestands (Eröffnung als Saldo) auf Anlagenarten mit eigener Nutzungsdauer verteilen */
function resplit(a, sector, day) {
  const best = a.anl.filter((x) => x.pool === 'bestand' && x.konto === 'AV_SACH' && x.book > 0);
  if (!best.length) return;
  const book = best.reduce((t, x) => t + x.book, 0);
  a.anl = a.anl.filter((x) => !best.includes(x));
  for (const [k, sh] of Object.entries(R.anlSplit(sector))) {
    const kd = R.ANL_KINDS[k], v = book * sh;
    if (v > 0) a.anl.push({ id: `a0${k}`, what: `${kd.label} (Bestand)`, ref: null, konto: 'AV_SACH', cost: v, book: v, life: kd.life, left: kd.life, rate: v / kd.life, start: day, why: 'eroeffnung', pool: k });
  }
}

/**
 * Umstellen auf Stufe 2 (laufende Firma, Hauptbuch schon eröffnet): Überleitung festhalten, spiegeln, Sprungprüfung
 * (innerer Wert ±1e-6, Konsens gleich, Buchwert je Aktie, stetige Note). Schlägt sie fehl, bleibt die Firma im alten
 * Modell (Hauptbuch weiter im Schatten) und die Spielleitung bekommt eine Meldung.
 */
export function activate(F, pf, s = F.stockOf(pf)) {
  const b = s?.fund?.bs, a = pf?.acc;
  if (!b || b.bank || b.accV || !live(pf)) return false;
  const g = F.g, day = g.day ?? 0;
  const snap = JSON.stringify(b);
  const pre = jumpProbe(g, s);
  resplit(a, pf.sector, day);
  const bl = balance(a);
  b.br = { cash: (b.cash ?? 0) - bl.cash, debt: (b.debt ?? 0) - bl.debt };
  b.accV = R.ACC_V;
  a.nfpRef = bl.cash - bl.debt;
  mirror(pf, s);
  const post_ = jumpProbe(g, s);
  const why = jumpWhy(pre, post_);
  if (why) {
    for (const k of Object.keys(b)) delete b[k];
    Object.assign(b, JSON.parse(snap));
    a.e2fail = { day, why };
    F.adminNote?.(`Buchhaltung Stufe 2: ${pf.name} bleibt im alten Modell (${why})`, pf.id);
    return false;
  }
  a.e2 = { day, from: 'umstellung', br: { cash: Math.round(b.br.cash), debt: Math.round(b.br.debt) }, cash: [Math.round(pre.cash), Math.round(b.cash)], debt: [Math.round(pre.debt), Math.round(b.debt)] };
  F.adminNote?.(`Buchhaltung Stufe 2: ${pf.name} umgestellt – Kasse ${Math.round(pre.cash / 1e6)} auf ${Math.round(b.cash / 1e6)} Mio. €, Schulden ${Math.round(pre.debt / 1e6)} auf ${Math.round(b.debt / 1e6)} Mio. €; Wert und Note unverändert (Überleitung)`, pf.id);
  return true;
}
/** Messpunkte der Sprungprüfung */
function jumpProbe(g, s) {
  const f = s.fund;
  let v = null;
  try { v = g.econ?.fv ? g.econ.fv(s) : null; } catch { v = null; }
  let n = null;
  try { n = scoreNotch(s, f); } catch { n = null; }
  return { v, cons: f.consensus, bv: s.shares > 0 ? f.bs.eq / s.shares : 0, n, cash: f.bs.cash ?? 0, debt: f.bs.debt ?? 0 };
}
function jumpWhy(a, b) {
  const rel = (x, y, t) => !(Math.abs(x - y) <= t * Math.max(1, Math.abs(x)));
  if (a.v !== null && (b.v === null || rel(a.v, b.v, 1e-6))) return `innerer Wert ${a.v} auf ${b.v}`;
  if (a.cons !== b.cons) return 'Konsens geändert';
  if (rel(a.bv, b.bv, 1e-6)) return `Buchwert je Aktie ${a.bv} auf ${b.bv}`;
  if (a.n !== null && (b.n === null || Math.abs(a.n - b.n) > 1e-9)) return `Note ${a.n} auf ${b.n}`;
  return null;
}

/** Zurück auf das alte Modell (Stufe < 2): Überleitung in die Bilanz zurückrechnen, Hauptbuch läuft im Schatten weiter */
export function deactivate(F, pf, s = F.stockOf(pf)) {
  const b = s?.fund?.bs;
  if (!b?.accV) return false;
  const br = b.br ?? { cash: 0, debt: 0 };
  b.cash = Math.max(0, (b.cash ?? 0) + (br.cash ?? 0));
  b.debt = Math.max(0, (b.debt ?? 0) + (br.debt ?? 0));
  b.nd = b.debt - b.cash;
  delete b.br; delete b.accV; delete b.nfpBr;
  if (pf?.acc) pf.acc.e2 = { ...(pf.acc.e2 ?? {}), back: F.g.day };
  return true;
}

/**
 * Gründung auf Stufe 2: Einlage in die Kasse, Bestände der Lieferkette aus der Kasse bezahlt, Gründungsinvestition als
 * echte Investition je Anlagenart (Werk 80, Lager 40, Ausstattung 24 Quartale …) statt Saldo; Kasse ist, was übrig bleibt.
 * Paket 6: Die Gründung ist die Übernahme eines Mittelständlers. Sachanlagen in der Größe der Branche (accrules.BRANCH avK),
 * Mindestkasse in Tagen der Kosten, der Rest des Kaufpreises ist Geschäfts- oder Firmenwert (nicht planmäßig
 * abgeschrieben). Danach Spiegel in die Bilanz und Startnote neu (es gibt noch keinen Kurs, der springen könnte).
 */
export function openFounding(F, pf, s = F.stockOf(pf)) {
  const g = F.g, f = s.fund, b = f.bs, day = g.day ?? 0;
  const eq = Math.max(0, b.eq ?? 0);
  const gez = Math.min(eq, Math.max(0, Math.round((s.shares ?? 0) * R.PAR)));
  const acc = newAcc({ day, at: null });
  openFrom(acc, { KASSE: eq, EK_GEZ: -gez, EK_KRL: -(eq - gez) }, { day, text: 'Eröffnungsbilanz (Gründung)' });
  const wc = b.wc ?? null;
  const inv = Math.max(0, wc?.inv ?? 0), ar = Math.max(0, wc?.ar ?? 0), ap = Math.max(0, wc?.ap ?? 0);
  const nwc = inv + ar - ap;
  if (inv || ar || ap) post(acc, { why: 'gruendung', kind: 'op', cf: 'lfd', day, text: 'Anfangsbestände (Lieferkette)', lines: [['UV_VOR', inv], ['UV_FORD', ar], ['VB_LUL', -ap], ['KASSE', -nwc]] });
  const sp = paramsOf(F, pf);
  const E = calE(expE(s), s);
  const base = { E, m: baseMargin(s), zins: 0, kalMin: kalMinOf(F), ...sp };
  const p6 = on6(F);
  // Paket 6: Größen aus dem Plan ohne Abschreibungen (Umsatz hängt nicht an ihnen, die Kosten nur wenig)
  const cal0 = p6 ? R.calibrate({ ...base, afa: 0 }) : null;
  const fi = p6 ? R.foundingInvest({ eq, nwc, U: cal0.U * 4, C: cal0.C * 4, sector: pf.sector }) : R.foundingInvest(eq, nwc);
  for (const [k, sh] of Object.entries(R.anlSplit(pf.sector))) {
    const kd = R.ANL_KINDS[k];
    if (fi.av * sh > 0) capex(acc, { what: kd.label, cost: fi.av * sh, life: kd.life, why: 'gruendung', pool: k, day, text: `Gründungsinvestition: ${kd.label}` });
  }
  if (fi.gw > 0) capex(acc, { what: GW_FOUND, konto: 'AV_IMM', cost: fi.gw, life: R.ANL_KINDS.werk.life, why: 'gruendung', pool: 'firmenwert', keep: true, day, text: 'Übernahme: Kaufpreis über dem Buchwert (Geschäfts- oder Firmenwert)' });
  if ((acc.bal.KASSE ?? 0) < 0) treasury(acc, { minCash: 0, rcfMax: Infinity, repay: false, day });
  const cal = R.calibrate({ ...base, afa: afaPlan(acc) });
  acc.drv = cal.drv;
  acc.plan = { ...roundObj(cal.plan), at: day };
  acc.nfpRef = (acc.bal.KASSE ?? 0) - finDebt(acc);
  acc.wcMode = wc ? 'sc' : 'tage';
  acc.life = R.ANL_KINDS.werk.life;
  acc.open = { day, eq: Math.round(eq), cash: Math.round(acc.bal.KASSE ?? 0), debt: 0, bonds: 0, E: Math.round(E), U: Math.round(cal.U), N: Math.round(cal.N * 10) / 10, life: acc.life, lifeRaw: null, avGap: 0, unit: sp.unit, founding: true, av: Math.round(fi.av), nwc: Math.round(nwc), ...(p6 ? { gw: Math.round(fi.gw), takeover: true } : {}) };
  if (p6) acc.p6 = { day, sector: pf.sector, from: 'gruendung', res: 0 };
  acc.err = 0;
  pf.acc = acc;
  // Bilanz der Aktie aus dem Hauptbuch, Startnote neu (Gründung: kein Sprung, weil es noch keinen Kurs gibt)
  b.br = { cash: 0, debt: 0 };
  b.accV = R.ACC_V;
  mirror(pf, s);
  acc.e2 = { day, from: 'gruendung', br: { cash: 0, debt: 0 } };
  try {
    const v = scoreNotch(s, f);
    if (Number.isFinite(v) && f.cr) { const n = Math.min(19, Math.round(v)); Object.assign(f.cr, { n, ref: n, val: v }); }
  } catch { /* Note bleibt */ }
  if (Array.isArray(f.bsHist) && f.bsHist.length === 1) Object.assign(f.bsHist[0], { cash: Math.round(b.cash), debt: Math.round(b.debt), nd: Math.round(b.nd) });
  return acc;
}

/**
 * Treasury mit Verschuldungsziel (Stufe 2, im Abschluss): Die Nettoschulden folgen dem Pfad der bisherigen Rechnung –
 * unter dem Ziel halber Weg je Bericht, darüber Tilgung aus dem freien Cashflow, Verluste verbrennen Kasse – aber mit
 * Gegenwert: Liegen die Nettoschulden unter dem Pfad, investiert der Autopilot die Differenz (Sachanlagen mit
 * Abschreibung), bezahlt aus der Kasse und, wo sie nicht reicht, über einen Laufzeitkredit (Kasse an Bankkredit). Liegen
 * sie darüber, verkauft er Anlagen zum Buchwert (höchstens ein Viertel je Quartal) und tilgt. Überschüssige Kasse über
 * der Mindestkasse tilgt zuerst die Kreditlinie, dann Bankkredite. Kein Abfluss ohne Gegenbuchung.
 * o = { nd0 (Nettoschulden vor dem Quartal, wie die alte Rechnung sie sähe), ni, div, da, e (EBITDA der letzten 4 Quartale) }
 */
export function pathNd(b, { nd0, ni = 0, div = 0, da = 0, e = 0 }) {
  const target = (b.levT ?? 0) * Math.max(0, e);
  const wd = b.wc && Number.isFinite(b.wc.delta) ? b.wc.delta : 0;
  let nd = nd0 - wd;
  if (nd > target) {
    const fcf = Math.max(0, ni - div) + 0.2 * Math.max(0, da);
    nd -= Math.min(nd - target, Math.max((nd - target) * 0.14, 0.8 * fcf));
  } else nd += (target - nd) * 0.5;
  if (ni < 0) nd += -ni * 0.5;
  return nd + wd;
}
function treasuryPath(F, pf, s, o) {
  const a = pf.acc, b = s.fund.bs, day = o.day;
  const want = pathNd(b, o);
  steer(a, b, want, { day, sector: pf.sector, why: 'treasury' });
}
/** Nettoschulden (mit Überleitung) auf want bringen: investieren bzw. Anlagen verkaufen, dann Kasse und Kredite ordnen */
function steer(a, b, want, { day, why = 'treasury', apply = true, tag = 'Verschuldungsziel' } = {}) {
  const now = effNdOf(a, b);
  const minCash = minCashOf(a) + resOf(a);   // Paket 6: Reserve aus dem Börsengang tilgt nichts
  const out = { invest: 0, sell: 0, borrow: 0, repay: 0 };
  let k = a.bal.KASSE ?? 0;
  const debt0 = finDebt(a);
  if (want - now > 1) {
    out.invest = want - now;
    out.borrow = Math.max(0, out.invest + minCash - k);
  } else if (now - want > 1) {
    const av = Math.max(0, a.bal.AV_SACH ?? 0);
    out.sell = Math.min(now - want, 0.25 * av);
  }
  // Kasse nach Investition bzw. Verkauf, Überschuss tilgt Linie und Bankkredite
  k += out.borrow - out.invest + out.sell;
  const repayable = Math.max(0, -(a.bal.FK_RCF ?? 0)) + Math.max(0, -(a.bal.FK_BANK ?? 0));
  out.repay = out.borrow > 0 ? 0 : Math.min(Math.max(0, k - minCash), repayable);
  out.debtAfter = debt0 + out.borrow - out.repay;
  out.ndAfter = out.debtAfter - (k - out.repay);
  if (!apply) return out;
  if (out.borrow > 0) post(a, { why, kind: 'fin', cf: 'fin', day, text: `Laufzeitkredit aufgenommen (${tag})`, lines: [['KASSE', out.borrow], ['FK_BANK', -out.borrow]] });
  if (out.invest > 0) capex(a, { what: R.ANL_KINDS.erweiterung.label, cost: out.invest, life: R.ANL_KINDS.erweiterung.life, why: 'investition', pool: 'erweiterung', day, text: `Erweiterungsinvestition (${tag})` });
  if (out.sell > 0) sellAv(a, out.sell, { why: 'investition', day, text: `Anlagenverkauf (${tag})` });
  let rest = out.repay;
  for (const kk of ['FK_RCF', 'FK_BANK']) {
    const x = Math.min(rest, Math.max(0, -(a.bal[kk] ?? 0)));
    if (x > 0) { post(a, { why, kind: 'fin', cf: 'fin', day, text: kk === 'FK_RCF' ? 'Kreditlinie zurückgezahlt' : 'Bankkredit getilgt', lines: [[kk, x], ['KASSE', -x]] }); rest -= x; }
  }
  keepCash(a, day);
  return out;
}

/** Hebel „Verschuldung“ geändert (firm.js): halber Weg sofort, wie bisher – mit echter Kreditaufnahme bzw. Tilgung */
export function onLever(F, pf, s, levT, { apply = true } = {}) {
  if (!ledgerOf(F, pf, s)) return null;
  const a = pf.acc, b = s.fund.bs;
  const e = Math.max(0, (b.ebitdaQ ?? []).reduce((t, x) => t + x, 0));
  const now = effNdOf(a, b);
  // Stufe 5: das Verschuldungsziel ist Ziel und Rahmen der Erweiterungen (gebaut im Abschluss, treasury5) – nicht sofort investieren; liegt die Firma über dem
  // neuen Rahmen, tilgt sie wie bisher den halben Weg (Anlagenverkauf, wenn die Kasse nicht reicht)
  const want = plan5Of(F, pf, s) ? (now > levT * e ? now + (levT * e - now) * 0.5 : now) : now + (levT * e - now) * 0.5;
  try {
    const out = steer(a, b, want, { day: F.g.day, apply });
    if (apply) mirror(pf, s);
    return out;
  } catch (err) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/verschuldung]', pf.id, err.message); return null; }
}

/** Kupon einer Firmenanleihe (Stufe 2): voller Zinsaufwand aus der Kasse; Aufschlag über dem Kreditzins ändert den Wert */
export function onCoupon(F, pf, full, kdPart) {
  const s = F.stockOf(pf);
  if (!ledgerOf(F, pf, s) || !(full > 0)) return false;
  const a = pf.acc, day = F.g.day;
  const base = Math.max(0, Math.min(full, kdPart));
  try {
    post(a, { why: 'zinsen', kind: 'op', cf: 'lfd', day, text: 'Kupon der Firmenanleihen', lines: [['FIN_A', full], ['KASSE', -full]], valNfp: -(full - base), inEps: -base, old: -base });
    keepCash(a, day);
    mirror(pf, s);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/kupon]', pf.id, e.message); }
  return true;
}

/** Anlage abgehen lassen (Stufe 2, z. B. geschlossener Standort): Restbuchwert als Abgangsergebnis in die Abschreibungen */
export function disposeAsset(F, pf, s, what) {
  if (!ledgerOf(F, pf, s)) return false;
  const a = pf.acc, x = a.anl.find((y) => y.what === what && y.book > 0);
  if (!x) return false;
  try {
    const af0 = afaPlan(a);
    dispose(a, x.id, 0, { why: 'standorte', day: F.g.day });
    if (planOf(F, pf, s)) planEvent(F, pf, s, { afa: afaPlan(a) - af0, zins: 0, what: `Abgang ${what}`, cost: 0 });
    mirror(pf, s);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/abgang]', pf.id, e.message); }
  return true;
}
/** Buchungen der Steuerung als Investition (Stufe 2): o = { kind (R.ANL_KINDS), what, life, fin: 'KASSE' | 'FK_INV' } */
export function asCapex(fn, o = {}) { const p = CUR; CUR = { ...CUR, capex: o }; try { return fn(); } finally { CUR = p; } }

/**
 * Zusammenlegung mit einer Startup-Firma (firmbuy.js, Stufe 2): Kasse und Schulden der Zielfirma kommen dazu; was netto
 * an Kasse mitkommt, mindert den Geschäftswert, netto übernommene Schulden stehen als Sachanlagen der Zielfirma da.
 */
export function onIntegrate(F, pf, s, cashIn, ndIn) {
  if (!ledgerOf(F, pf, s)) return false;
  const a = pf.acc, day = F.g.day;
  try {
    const c = Math.max(0, cashIn || 0), d = Math.max(0, (ndIn || 0) + c);
    if (d > 0) post(a, { why: 'zukauf', kind: 'fin', cf: 'fin', day, text: 'Übernommene Schulden der Zielfirma', lines: [['KASSE', d], ['FK_BANK', -d]] });
    const net = c - d;   // > 0: netto Kasse mitgebracht, < 0: Schulden ohne Kasse
    if (net < 0) capex(a, { what: 'Sachanlagen der Zielfirma', cost: -net, life: R.ANL_KINDS.werk.life, why: 'zukauf', day, text: 'Übernommene Anlagen der Zielfirma' });
    else if (net > 0) {
      const gw = a.anl.filter((x) => x.konto === 'AV_IMM' && x.book > 0 && !x.keep).at(-1);
      const x = Math.min(net, gw?.book ?? 0);
      if (x > 0) {
        post(a, { why: 'zukauf', kind: 'op', cf: 'inv', day, text: 'Mitgebrachte Kasse der Zielfirma', lines: [['KASSE', x], ['AV_IMM', -x]] });
        gw.book -= x; gw.cost -= x; gw.rate = gw.book / Math.max(1, gw.left ?? gw.life);
        if (gw.book <= 1e-6) a.anl = a.anl.filter((y) => y !== gw);
      }
      if (net - x > 1e-6) sellAv(a, net - x, { why: 'zukauf', day, text: 'Mitgebrachte Kasse der Zielfirma' });
    }
    keepCash(a, day);
    mirror(pf, s);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/zukauf]', pf.id, e.message); }
  return true;
}
/** Beteiligungspaket gekauft (amount > 0, auf Kredit) bzw. verkauft (amount < 0, Erlös), firmleague.js – Stufe 2 */
export function onStake(F, pf, s, amount) {
  if (!ledgerOf(F, pf, s) || !Number.isFinite(amount) || !amount) return false;
  const a = pf.acc, day = F.g.day;
  try {
    if (amount > 0) {
      post(a, { why: 'beteiligung', kind: 'fin', cf: 'fin', day, text: 'Kredit für Beteiligung', lines: [['KASSE', amount], ['FK_BANK', -amount]] });
      post(a, { why: 'beteiligung', kind: 'op', cf: 'inv', day, text: 'Beteiligung gekauft', lines: [['AV_FIN', amount], ['KASSE', -amount]] });
    } else {
      const p = -amount, book = Math.max(0, a.bal.AV_FIN ?? 0), x = Math.min(p, book);
      if (x > 0) post(a, { why: 'beteiligung', kind: 'op', cf: 'inv', day, text: 'Beteiligung verkauft', lines: [['KASSE', x], ['AV_FIN', -x]] });
      // Erlös über dem Buchwert: zuerst die Kreditlinie und Bankkredite tilgen wie bisher (Nettoschulden sinken)
      if (p - x > 1e-6) post(a, { why: 'beteiligung', kind: 'fin', cf: 'fin', day, text: 'Erlös aus Beteiligung (Kreditrahmen)', lines: [['KASSE', p - x], ['FK_RCF', -(p - x)]] });
    }
    keepCash(a, day);
    mirror(pf, s);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/beteiligung]', pf.id, e.message); }
  return true;
}

// ====================================================================== Stufe 3: GuV echt, Konsens aus der Plan-GuV (Abschnitt 15)
// Ab firmAcc ≥ 3 ist die Plan-GuV (Treiber acc.drv) Quelle des Konsens: erwarteter Quartalsgewinn (ohne Prognose-Aufschlag)
// = Plan-Ergebnis. Der Konsens-Absorber übernimmt fremde Konsensänderungen (Tagesrauschen, Gesetze, Rezession, neuer
// Konsens nach den Zahlen) täglich in die Nachfrage d, Entscheidungen über das Gewinnniveau in „Übrige Betriebskosten“
// (Übergangsposten bis E4). Abschreibungen und Zinsen des Plans folgen Anlagenspiegel, Krediten und Kupons; eine Wirkung
// auf den Konsens haben davon nur Investitionen der Steuerung (Standorte, Lager, Fuhrpark, Langzeitprojekte: Abschreibung,
// beim Investitionskredit auch Zinsen) und ihr Abgang. Investitionen und Kredite des Autopiloten (Ersatz, Erweiterung,
// Verschuldungsziel, Abschmelzen der Überleitung) und Anleihen gleicht die Kapazität aus (Menge des Stammgeschäfts) – sie
// verdienen ihre Kosten. Einmalaufwand und -ertrag der Steuerung wirken über die Wertbrücke (Kasse 1 : 1) statt über den
// Konsens. Im Abschluss trifft das bereinigte Ergebnis genau den Quartalsgewinn q.eps (Markt-Residuum als Mengenabweichung);
// berichtet wird q.ni (mit Einmaleffekten und Steuern mit Verlustvortrag). Die Treasury rechnet frei mit den echten
// Zahlungen (Mindestkasse, Kreditlinie, Laufzeitkredit halbwegs zum Verschuldungsziel); die Überleitung b.br schmilzt über
// BR_Q Quartale ab, ohne dass Nettoschulden, Schulden und Kasse der Note springen.

/** Quartale, über die die Überleitung der Note (b.br) abgeschmolzen wird */
export const BR_Q = 4;

/** Plan-GuV ist für diese Firma Quelle des Konsens (Stufe 3, umgestellt) */
export function planOf(F, pf, s = F?.stockOf?.(pf)) { return stage(F) >= 3 && !!pf?.acc?.p3 && ledgerOf(F, pf, s); }

/** Zinsen des Plans je Quartal: Bank, Kreditlinie, Investitionskredite zum Schuldzins, Kupons der laufenden Anleihen */
export function zinsPlan(pf, s, a = pf.acc) {
  const kd = Math.max(0, s?.fund?.bs?.kd ?? 0.04);
  const bank = ['FK_BANK', 'FK_RCF', 'FK_INV'].reduce((t, k) => t + val(a, k), 0);
  const sc = pf.scale ?? 1;
  const cp = (pf.bonds ?? []).filter((x) => x.status === 'live').reduce((t, x) => t + (x.face ?? 0) * sc * ((x.coupon ?? 0) / 100), 0);
  return (kd * Math.max(0, bank) + cp) / 4;
}
/** Plan-GuV aus den Treibern rechnen und (gerundet, für Anzeige und Diagnose) merken */
function replan(a, day) {
  const p = R.planGuv(a.drv);
  a.plan = { ...roundObj(p), d: Math.round((a.drv.d ?? 1) * 1e4) / 1e4, at: day };
  return p;
}

/**
 * Umstellen auf Stufe 3 (Hauptbuch maßgeblich, Stufe 2): Treiber kalibriert auf die wahre Erwartung mit den echten
 * Abschreibungen und Zinsen, Absorber auf den Konsens. Sprungprüfung wie bei Stufe 2 (innerer Wert, Konsens, Buchwert je
 * Aktie, Note) und Plan-Ergebnis = Konsens; sonst bleibt die Firma auf Stufe 2 (acc.e3fail) mit Meldung an die Spielleitung.
 */
export function activate3(F, pf, s = F.stockOf(pf)) {
  if (!ledgerOf(F, pf, s) || pf.acc.p3) return false;
  const a = pf.acc, g = F.g, day = g.day ?? 0;
  const pre = jumpProbe(g, s);
  const snap = JSON.stringify({ drv: a.drv, plan: a.plan });
  try {
    const E = expE(s);
    const cal = R.calibrate({ E: calE(E, s), m: baseMargin(s), afa: afaPlan(a), zins: zinsPlan(pf, s, a), kalMin: kalMinOf(F), ...paramsOf(F, pf) });
    a.drv = cal.drv;
    a.p3 = { day, lv: {}, inTrack: 0, brN: 0, ev: [], gap: 0 };
    R.solveD(a.drv, E);
    const p = replan(a, day);
    a.p3.gap = p.ni - E;
    const why = jumpWhy(pre, jumpProbe(g, s)) ?? (Math.abs(a.p3.gap) > 1e-6 * Math.max(1, Math.abs(E)) ? `Plan-Ergebnis ${Math.round(p.ni)} ≠ Konsens ${Math.round(E)}` : null);
    if (why) throw new Error(why);
  } catch (e) {
    const o = JSON.parse(snap);
    a.drv = o.drv; a.plan = o.plan;
    delete a.p3;
    a.e3fail = { day, why: e.message };
    F.adminNote?.(`Buchhaltung Stufe 3: ${pf.name} bleibt auf Stufe 2 (${e.message})`, pf.id);
    return false;
  }
  a.e3 = { day, E: Math.round(expE(s)), U: Math.round(a.plan.U), br: s.fund.bs.br ? { cash: Math.round(s.fund.bs.br.cash ?? 0), debt: Math.round(s.fund.bs.br.debt ?? 0) } : null };
  F.adminNote?.(`Buchhaltung Stufe 3: ${pf.name} umgestellt – Konsens aus der Plan-GuV (Quartalsumsatz ${(a.plan.U / 1e6).toFixed(1)} Mio. €, Abschreibungen ${(a.plan.afa / 1e6).toFixed(1)} Mio. €, Zinsen ${(a.plan.zins / 1e6).toFixed(1)} Mio. €)${s.fund.bs.br ? `; Überleitung der Note schmilzt über ${BR_Q} Quartale ab` : ''}; Wert und Note unverändert`, pf.id);
  return true;
}
/** Zurück auf Stufe 2: Plan-GuV nur noch Anzeige (der Abschluss kalibriert wieder je Quartal); nichts springt */
export function deactivate3(F, pf) {
  const a = pf?.acc;
  if (!a?.p3) return false;
  a.e3 = { ...(a.e3 ?? {}), back: F.g.day };
  delete a.p3;
  return true;
}

/**
 * Abgleich der Plan-GuV (täglich und nach dem Abschluss): 1. Abschreibungen und Zinsen des Plans auf Anlagenspiegel,
 * Kredite und Kupons – was keine Entscheidung der Steuerung ist, gleicht die Kapazität aus (Plan-Ergebnis bleibt);
 * 2. Konsens-Absorber: Entscheidungen über das Gewinnniveau seit dem letzten Abgleich in „Übrige Betriebskosten“, der Rest
 * der Konsensänderung in die Nachfrage d. Danach gilt Plan-Ergebnis = erwarteter Quartalsgewinn (p3.gap ≈ 0).
 */
export function sync3(F, pf, s = F.stockOf(pf)) {
  if (!planOf(F, pf, s)) return null;
  const a = pf.acc, p3 = a.p3, drv = a.drv;
  try {
    const afa = afaPlan(a), zins = zinsPlan(pf, s, a);
    const dCost = (afa - (drv.afa ?? 0)) + (zins - (drv.zins ?? 0));
    drv.afa = afa; drv.zins = zins;
    if (Math.abs(dCost) > 1e-9) R.shiftCapacity(drv, dCost);
    const target = expE(s);
    const ni0 = R.planGuv(drv).ni;
    const dec = Object.values(p3.lv ?? {}).reduce((t, x) => t + (Number.isFinite(x) ? x : 0), 0);
    if (dec) { drv.fix ??= {}; drv.fix.KAL = (drv.fix.KAL ?? 0) - (R.planEbt(ni0 + dec) - R.planEbt(ni0)); }
    p3.lv = {};
    p3.inTrack = 0;
    R.solveD(drv, target);
    const p = replan(a, F.g.day ?? null);
    p3.gap = p.ni - target;
    p3.at = F.g.day ?? null;
    return p;
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/plan]', pf.id, e.message); return null; }
}

/**
 * Entscheidung mit Wirkung auf die Plan-GuV (Stufe 3): Abschreibung bzw. Zinsen ändern sich um afa bzw. zins, der Konsens
 * folgt dem Plan-Ergebnis (notierte Firmen innerhalb der Neubewertung von firmops.mut). Gibt die Änderung des
 * Plan-Ergebnisses zurück.
 */
function planEvent(F, pf, s, { afa = 0, zins = 0, what = '', cost = 0 }) {
  const a = pf.acc, drv = a.drv, f = s.fund;
  const ni0 = R.planGuv(drv).ni;
  drv.afa = (drv.afa ?? 0) + afa;
  drv.zins = (drv.zins ?? 0) + zins;
  const p = replan(a, F.g.day ?? null);
  const dNi = p.ni - ni0;
  if (!dNi) return 0;
  f.consensus = Math.max(0.01, f.consensus + (dNi / Math.max(1, s.shares ?? 1)) * (1 + (f.gbias ?? 0)));
  a.p3.inTrack = (a.p3.inTrack ?? 0) + dNi;
  a.p3.ev.unshift({ day: F.g.day ?? null, what: String(what).slice(0, 60), cost: Math.round(cost), afa: Math.round(afa), zins: Math.round(zins), dNi: Math.round(dNi) });
  if (a.p3.ev.length > 8) a.p3.ev.length = 8;
  return dNi;
}

/** Tageslauf (firm.newDay, nach den Fundamentaldaten des Tages): Plan-GuV abgleichen */
export function daily3(F, pf) {
  const s = F.stockOf(pf);
  if (plan4Of(F, pf, s)) {
    // Stufe 4: Treiber abgleichen, Anteil des Tages buchen
    if (sync4(F, pf, s)) { try { daily4(F, pf, s); } catch (e) { pf.acc.err = (pf.acc.err ?? 0) + 1; console.warn('[buchhaltung/tag]', pf.id, e.message); } }
    // Stufe 5: Liquidität des Tages (Warnung, Überziehung mit Frist, Zahlungsunfähigkeit)
    if (pf.acc?.p5) liq5(F, pf, s);
  } else if (planOf(F, pf, s)) sync3(F, pf, s);
}

/**
 * Quartalsabschluss auf Stufe 3 (credit.onEarnings): Steuern und Dividende des Vorquartals zahlen, echte Abschreibungen
 * und Zinsen, laufendes Geschäft aus der Plan-GuV mit dem Markt-Residuum als Mengenabweichung im Stammgeschäft (das
 * bereinigte Ergebnis trifft genau den Quartalsgewinn ni = q.eps × Aktien; schon gebuchte laufende Posten wie Kupons zählen
 * dazu, Einmaleffekte nicht), Ersatzinvestitionen, Umlaufvermögen, freie Treasury, Abschluss mit Steuern (Verlustvortrag).
 * Schreibt das berichtete Ergebnis an den Quartalseintrag (q.ni, q.epsRep) und gleicht danach den Plan ab.
 */
function close3(F, pf, s, ni, extra) {
  const a = pf.acc, g = F.g, day = g.day ?? null, f = s.fund, b = f.bs, q = extra?.ev?.quarter ?? f.quarters?.at(-1);
  const vb = -(a.bal.VB_SONST ?? 0);
  if (vb > 0) cash(a, 'VB_SONST', -vb, { why: 'steuern', kind: 'op', day, text: 'Steuern des Vorquartals gezahlt' });
  payDividend(a, Infinity, { day });
  keepCash(a, day);
  // schon gebuchte Posten des Quartals: laufende (Kupons) gehören zum bereinigten Ergebnis, Einmaleffekte nicht
  let rec = 0, once = 0;
  for (const [key, x] of Object.entries(a.q.rows)) {
    const [k, , kind] = key.split('|');
    if (!R.isPL(k) || kind === 'abschluss') continue;
    if (kind === 'einmal' || kind === 'abw') once -= x; else rec -= x;
  }
  const afa = depreciate(a, { day });
  const kd = Math.max(0, b.kd ?? 0.04);
  const zins = (kd * (finDebt(a) - val(a, 'FK_ANL'))) / 4;
  if (zins > 0) cash(a, 'FIN_A', -zins, { why: 'zinsen', kind: 'op', day, text: 'Zinsen auf Finanzschulden' });
  // Plan-GuV des Quartals; Markt-Residuum als Mengenabweichung (Deckungsbeitrag, höchstens −80 % Umsatz, Rest KAL)
  const p = R.planGuv(a.drv);
  const need = R.planEbt(ni) + afa + zins - rec;
  let U = p.U, MAT = p.MAT, ENER = p.ENER, LOG = p.LOG;
  const cm = Math.max(0.05, (p.U - p.MAT - p.ENER - p.LOG) / Math.max(1, p.U));
  const r = need - p.ebitda;
  let dU = r / cm, dKal = 0;
  if (dU < -0.8 * p.U) { dU = -0.8 * p.U; dKal = -(r - dU * cm); }
  const k = dU / Math.max(1, p.U);
  U += dU; MAT += p.MAT * k; ENER += p.ENER * k; LOG += p.LOG * k;
  const lines = [['ERL.base', -U], ['MAT', MAT], ['ENER', ENER], ['LOG', LOG], ['PERS', p.PERS], ['KAL', p.KAL + dKal]];
  for (const kk of ['STO', 'SBA', 'MKT', 'FUE']) if (p[kk]) lines.push([kk, p[kk]]);
  const net = lines.reduce((t, l) => t + l[1], 0);
  post(a, { why: 'markt', kind: 'op', cf: 'lfd', day, text: `Geschäft des Quartals ${q?.label ?? ''}`.trim(), lines: [...lines, ['KASSE', -net]] });
  // Ersatzinvestitionen (Abschreibungen plus Wachstum)
  const capexAmt = afa * (1 + Math.max(0, f.g ?? 0) / 4);
  if (capexAmt > 0) capex(a, { what: 'Ersatz- und Erweiterungsinvestitionen', cost: capexAmt, life: a.p6 ? R.lifeOfSplit(pf.sector) : R.ANL_KINDS.ausstattung.life, why: 'investition', pool: 'ersatz', day });
  if (a.wcMode === 'tage') {
    const d = paramsOf(F, pf).days;
    const tgt = { UV_VOR: (MAT * d.dio) / 91, UV_FORD: (U * d.dso) / 91, VB_LUL: -((MAT + ENER + LOG) * d.dpo) / 91 };
    const wl = [];
    let tot = 0;
    for (const [kk, v] of Object.entries(tgt)) { const dd = v - (a.bal[kk] ?? 0); if (Math.abs(dd) > 1e-6) { wl.push([kk, dd]); tot += dd; } }
    if (wl.length) post(a, { why: 'umlauf', kind: 'op', cf: 'lfd', day, text: 'Umlaufvermögen (Tage)', lines: [...wl, ['KASSE', -tot]] });
  }
  keepCash(a, day);
  treasury3(F, pf, s, { e: extra?.e ?? 0, day });
  const rep = closeQuarter(a, { day, at: null, label: q?.label ?? null });
  const shares = Math.max(1, s.shares ?? 1);
  rep.adj = r2(ni); rep.once = r2(once); rep.dev = r2(dU / Math.max(1, p.U)); rep.plan = roundObj(p);
  if (q) { q.ni = Math.round(rep.guv.ni); q.epsRep = Math.round((rep.guv.ni / shares) * 1e4) / 1e4; }
  const div = Number(extra?.div) || 0;
  if (div > 0) declareDividend(a, div, { day });
  a.rcfMax = rcfMaxOf(a);
  rep.cmp = compare(a, b);
  rep.ni = Math.round(ni); rep.target = Math.round(ni);
  sync3(F, pf, s);
  return rep;
}

/**
 * Freie Treasury (Stufe 3, im Abschluss): Nettoschulden aus den echten Zahlungen des Quartals; unter dem Verschuldungsziel
 * levT × EBITDA nimmt die Firma halbwegs Kredit auf und investiert (Erweiterung, wie bei Computerfirmen halber Weg je
 * Bericht; ohne Kapitalbindung der Lieferkette), darüber sinken die Nettoschulden nur mit dem echten Mittelzufluss. Kasse
 * über der Mindestkasse tilgt Kreditlinie und Bankkredite. Vorher ein Schritt des Abschmelzens der Überleitung.
 */
function treasury3(F, pf, s, { e = 0, day }) {
  const a = pf.acc, b = s.fund.bs;
  phaseBr(F, pf, s, day);
  const target = (b.levT ?? 0) * Math.max(0, e);
  const wd = b.wc && Number.isFinite(b.wc.delta) ? b.wc.delta : 0;
  const now = effNdOf(a, b);
  const want = now - wd < target ? now + (target - (now - wd)) * 0.5 : now;
  return steer(a, b, want, { day, why: 'treasury' });
}

/**
 * Überleitung der Note abschmelzen (je Abschluss ein Teil, nach BR_Q Quartalen ganz): Das Hauptbuch übernimmt den Teil
 * echt – Schulden der Überleitung als Bankkredit bzw. Tilgung, Kasse der Überleitung als Erweiterungsinvestition bzw.
 * Anlagenverkauf –, die Überleitung sinkt um genau das. Nettoschulden, Schulden und Kasse der Note bleiben gleich.
 */
export function phaseBr(F, pf, s, day) {
  const a = pf.acc, b = s.fund.bs, br = b.br, p3 = a.p3;
  if (!br) return null;
  if (Math.abs(br.cash ?? 0) < 1 && Math.abs(br.debt ?? 0) < 1) { delete b.br; return null; }
  p3.brN = (p3.brN ?? 0) + 1;
  const k = 1 / Math.max(1, BR_Q - p3.brN + 1);
  const dD = k * (br.debt ?? 0), dC = k * (br.cash ?? 0);
  let rD = 0, rC = 0;
  const why = 'treasury';
  if (dD > 1e-6) {
    post(a, { why, kind: 'fin', cf: 'fin', day, text: 'Bankkredit (Abschmelzen der Überleitung)', lines: [['KASSE', dD], ['FK_BANK', -dD]] });
    rD += dD; rC += dD;
  } else if (dD < -1e-6) {
    let rest = Math.min(-dD, Math.max(0, a.bal.KASSE ?? 0));
    for (const kk of ['FK_RCF', 'FK_BANK', 'FK_INV']) {
      const x = Math.min(rest, Math.max(0, -(a.bal[kk] ?? 0)));
      if (!(x > 0)) continue;
      post(a, { why, kind: 'fin', cf: 'fin', day, text: 'Tilgung (Abschmelzen der Überleitung)', lines: [[kk, x], ['KASSE', -x]] });
      rest -= x; rD -= x; rC -= x;
    }
  }
  const need = dC - rC;
  if (need < -1e-6) {
    const x = Math.min(-need, Math.max(0, a.bal.KASSE ?? 0));
    if (x > 0) { capex(a, { what: R.ANL_KINDS.erweiterung.label, cost: x, life: R.ANL_KINDS.erweiterung.life, why: 'investition', pool: 'erweiterung', day, text: 'Erweiterungsinvestition (Abschmelzen der Überleitung)' }); rC -= x; }
  } else if (need > 1e-6) {
    rC += sellAv(a, Math.min(need, 0.25 * Math.max(0, a.bal.AV_SACH ?? 0)), { why: 'investition', day, text: 'Anlagenverkauf (Abschmelzen der Überleitung)' });
  }
  br.debt = (br.debt ?? 0) - rD;
  br.cash = (br.cash ?? 0) - rC;
  const out = { n: p3.brN, debt: Math.round(rD), cash: Math.round(rC) };
  if (Math.abs(br.cash) < 1 && Math.abs(br.debt) < 1) { delete b.br; p3.brDone = day; }
  else if (p3.brN >= BR_Q + 4) {
    p3.brDrop = { day, cash: Math.round(br.cash), debt: Math.round(br.debt) };
    delete b.br; p3.brDone = day;
    F.adminNote?.(`Buchhaltung Stufe 3: Rest der Überleitung bei ${pf.name} gestrichen (Kasse ${Math.round(p3.brDrop.cash / 1e6)} Mio. €, Schulden ${Math.round(p3.brDrop.debt / 1e6)} Mio. €)`, pf.id);
  }
  p3.brLast = out;
  return out;
}

// ====================================================================== Stufe 4: Euro-Treiber, täglich gebucht (Abschnitt 16 E4a)
// Ab firmAcc ≥ 4 sind Umsatz und Kosten Treiber in Euro: Linien mit Absatz × Stückpreis (Stammgeschäft und Produkte aus
// der Stückrechnung der Lieferkette), Material, Energie, Fracht und Lohn je Einheit, Führungskräfte, Kostenarten der Hebel
// (Forschung, Ausrichtung, Werbung, Standorte …) und Verwaltung in Euro mit Kostenindex. Jeder Handelstag bucht seinen
// Anteil der Plan-GuV ins Hauptbuch (Umsatz an Forderungen, Kosten an Verbindlichkeiten des Quartals); der Abschluss
// rechnet sie über die Kasse ab (Zahlungen wie auf Stufe 3) und bucht das Markt-Residuum als Mengenabweichung. Die Bilanz
// der Aktie zeigt das Eigenkapital wie zuletzt berichtet (ohne das noch nicht abgeschlossene Tagesergebnis), damit Wert
// und Note genau dem Pfad der Stufe 3 folgen. Laufende Posten der Steuerung (Abweichungsrechnung der Lieferkette, Tarif,
// Projekte, Spreads, Wechselkurse, Energie zum Tagespreis) sind Abweichungen vom Plan in ihrer Kostenart (Buchungsart
// 'abw'), wirken über die Wertbrücke wie auf Stufe 3 und zählen nicht zum bereinigten Ergebnis.

/** Plan-GuV in Euro-Treibern mit täglicher Buchung (Stufe 4, umgestellt) */
export function plan4Of(F, pf, s = F?.stockOf?.(pf)) { return stage(F) >= 4 && !!pf?.acc?.p4 && planOf(F, pf, s); }
/** Handelstage des laufenden Quartals (vom letzten Bericht bis zum nächsten), wie die Tageszahlen */
export function perOf(F, pf, s = F?.stockOf?.(pf)) {
  const day = F?.g?.day ?? 0;
  const start = Number.isFinite(pf?.lastReportDay) ? pf.lastReportDay : Number.isFinite(pf?.foundedDay) ? pf.foundedDay : day;
  return Math.max(1, (s?.fund?.nextEarningsDay ?? start + 1) - start);
}
function startOf(F, pf) {
  const day = F?.g?.day ?? 0;
  return Number.isFinite(pf?.lastReportDay) ? pf.lastReportDay : Number.isFinite(pf?.foundedDay) ? pf.foundedDay : day;
}

/** Kostenart eines laufenden Postens (Kosten bzw. Ertrag) */
const RUN_COST = { energie: 'ENER', einkauf: 'MAT', logistik: 'LOG', tarif: 'PERS', personal: 'PERS', projekte: 'FUE', zinsen: 'FIN_A', ausland: 'FIN_A', partner: 'MAT', vertrieb: 'MKT', absicherung: 'FIN_A' };
const RUN_INC = { energie: 'ENER', einkauf: 'MAT', logistik: 'LOG', tarif: 'PERS', personal: 'PERS', projekte: 'FUE', zinsen: 'FIN_E', ausland: 'FIN_E', partner: 'ERL.b2b', vertrieb: 'ERL.base', absicherung: 'FIN_E' };
function runAcc(why, sign, konto) {
  if (konto && R.isAccount(konto)) return konto;
  return (sign < 0 ? RUN_COST : RUN_INC)[why] ?? (sign < 0 ? R.costAccount(why) : R.incomeAccount(why));
}
/** Schlüssel der Treiber für eine Änderung des Gewinnniveaus je Ursache (Stufe 4) */
const LEV_KEY = { personal: 'lohn', tarif: 'lohn', verguetung: 'lohn', energie: 'energie', fuehrung: 'fuehrung', standorte: 'standorte', marke: 'q', produkte: 'produkte' };
function levKey(why) { return LEV_KEY[why] ?? (R.LEV_TO_Q.has(why) ? 'q' : why); }
/** Bezeichnung eines Schlüssels der Treiber (Anzeige) */
const LEV_LABEL = { q: 'Menge im Stammgeschäft', lohn: 'Lohn je Einheit', energie: 'Energie je Einheit', produkte: 'Produkte' };

/**
 * Entscheidung des Vorstands (firm.js, Vorstandssitzung) mit Wirkung aufs Gewinnniveau, die nicht über firminfo.track
 * läuft: Änderung des erwarteten Quartalsgewinns (nach Steuern) je Kostenart (forschung, ausrichtung, umbau). Nur Stufe 4.
 */
export function onBoard(F, pf, s, parts) {
  if (!plan4Of(F, pf, s)) return;
  const p4 = pf.acc.p4;
  for (const [k, v] of Object.entries(parts ?? {})) if (Number.isFinite(v) && Math.abs(v) > 1e-9) p4.lv[k] = (p4.lv[k] ?? 0) + v;
}
/** Kurzhilfe: erwarteter Quartalsgewinn in € (wie im Abgleich) */
export function expEOf(s) { return expE(s); }

/** Produkte als Linien: Absatz, Stückpreis, Deckungsbeitrag (scrules.calcUnit; Faktor k aus dem Umbau) */
function prodsOf(pf, k = 1) {
  const out = [];
  for (const p of pf?.products ?? []) {
    if (!p?.u || !(p.V > 0) || !(p.DB > 0) || !(p.u.P > 0)) continue;
    out.push({ id: p.id ?? p.name, name: p.name ?? 'Produkt', V: p.V * k, P: p.u.P, DB: p.DB * k });
  }
  return out;
}
/** laufende Kosten der Hebel beim Umstellen (€ je Quartal vor Steuern, aus den Anteilen am Gewinnniveau) */
function lev0Of(pf, s) {
  const E = Math.max(0, expE(s)), pre = 1 / (1 - R.TAX);
  const share = (c) => (Number.isFinite(c) && c < 1 ? c / (1 - c) : 0);
  const l = pf.levers ?? {};
  const out = {
    forschung: share(M.INVEST[l.invest]?.cost ?? 0) * E * pre,
    ausrichtung: share(M.alignCost(l)) * E * pre,
    werbung: share(pf.run?.ads ?? 0) * E * pre,
    standorte: share(pf.run?.sites ?? 0) * E * pre,
  };
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  return out;
}
/** Führungskräfte (€ je Quartal vor Steuern): Gehälter als Anteil am Quartalsgewinn (firmrules.KEYS) */
function keysOf(pf, s) {
  const f = s?.fund;
  const qE = f ? Math.max(Math.max(0, f.consensus) * s.shares, 0.004 * Math.max(0, f.bs?.eq ?? 0), 1) : 0;
  return (pf.keys ?? []).reduce((t, k) => t + (Number(k.sal) || 0), 0) * qE / (1 - R.TAX);
}
/** Änderung des Plan-Ergebnisses vor Steuern (dE > 0 besser) einer Kostenart zuordnen */
function applyLv(drv, key, dE, b4 = false) {
  if (!Number.isFinite(dE) || !dE) return;
  if (key === 'q' || key === 'produkte') { R.shiftCapacity(drv, dE); return; }
  // Stufe 4b: Segmentlinie statt Menge im Stammgeschäft (ohne 4b wie Stufe 4: Menge)
  if (R.SEG[key]) { if (b4) R.segShift(drv, key, dE); else R.shiftCapacity(drv, dE); return; }
  // Stufe 4b: Patente senken das Material je Einheit (Kosten einer Lizenz bleiben Kostenart)
  if (key === 'lohn' || key === 'energie' || (key === 'patente' && b4 && dE > 0)) {
    const fld = key === 'lohn' ? 'kpers' : key === 'energie' ? 'ken' : 'kmat', d = Number.isFinite(drv.d) ? drv.d : 1;
    let tot = 0;
    for (const [id, l] of Object.entries(drv.lines ?? {})) tot += (l.Q ?? 0) * (id === 'base' ? d : 1) * (l[fld] ?? 0);
    if (tot > 1e-9) {
      const k = Math.max(0, 1 - dE / tot);
      for (const l of Object.values(drv.lines)) if (l[fld]) l[fld] *= k;
      const rest = dE - tot * (1 - k);
      if (Math.abs(rest) > 1e-9) R.shiftCapacity(drv, rest);
    } else R.shiftCapacity(drv, dE);
    return;
  }
  drv.lev ??= {};
  let nx = (drv.lev[key] ?? 0) - dE;
  if (nx < 0 && !R.levNeg(key)) { R.shiftCapacity(drv, -nx); nx = 0; }
  if (Math.abs(nx) > 1e-9) drv.lev[key] = nx; else delete drv.lev[key];
}

/**
 * Abgleich der Treiber (täglich und nach dem Abschluss): Abschreibungen und Zinsen wie Stufe 3; Produktlinien aus der
 * Stückrechnung (Änderungen, die keine Entscheidung erklärt, gleicht die Menge aus); Entscheidungen seit dem letzten
 * Abgleich in ihre Kostenart (Lohn je Einheit, Energie, Werbung, Standorte, Forschung …, Marke und Projekte in die
 * Menge); der Rest der Konsensänderung in die Nachfrage d (darunter Leerkosten). Danach Plan-Ergebnis = Konsens.
 */
export function sync4(F, pf, s = F.stockOf(pf)) {
  if (!plan4Of(F, pf, s)) return null;
  const a = pf.acc, p3 = a.p3, p4 = a.p4, drv = a.drv;
  const b4 = plan4bOf(F, pf, s);
  try {
    const afa = afaPlan(a), zins = zinsPlan(pf, s, a);
    const dCost = (afa - (drv.afa ?? 0)) + (zins - (drv.zins ?? 0));
    drv.afa = afa; drv.zins = zins;
    // Stufe 4b: neue Kapazität aus Erweiterungen läuft über die Anlaufkurve (bis dahin trägt der Absorber die Lücke)
    if (Math.abs(dCost) > 1e-9) { if (b4 && dCost > 0) rampAdd(p4.b, dCost, p4.qn ?? 0); else R.shiftCapacity(drv, dCost); }
    const target = expE(s);
    const ni0 = R.planGuv(drv).ni;
    const lv = p4.lv ?? {};
    p4.lv = {}; p3.lv = {}; p3.inTrack = 0;
    const dProd = R.setProdLines(drv, prodsOf(pf, p4.prodK ?? 1), { keepSeg: b4 });
    const lvP = lv.produkte ?? 0;
    delete lv.produkte;
    const dEp = lvP ? R.planEbt(ni0 + lvP) - R.planEbt(ni0) : 0;
    if (Math.abs(dEp - dProd) > 1e-9) R.shiftCapacity(drv, dEp - dProd);
    for (const [key, x] of Object.entries(lv)) {
      if (!Number.isFinite(x) || Math.abs(x) < 1e-9) continue;
      const n1 = R.planGuv(drv).ni;
      applyLv(drv, key, R.planEbt(n1 + x) - R.planEbt(n1), b4);
      if (key !== 'q') p4.seen = { ...(p4.seen ?? {}), [key]: F.g.day ?? null };
    }
    // Stufe 4b: Lieferungen an Partner als eigene Linie; Absorber mit Preis- und Mengenwirkung
    if (b4) { R.setCarve(drv, 'b2b', b2bVolOf(F, pf)); R.solveDP(drv, target); } else R.solveD(drv, target);
    const p = replan(a, F.g.day ?? null);
    p3.gap = p.ni - target;
    p3.at = F.g.day ?? null;
    return p;
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/treiber]', pf.id, e.message); return null; }
}

/** Buchungszeilen der Plan-GuV (Anteil k eines Quartals): Umsatz je Linie, Kosten je Konto (ohne Abschreibungen) */
function planLines(drv, p, k) {
  const d = Number.isFinite(drv.d) ? drv.d : 1;
  const rev = [], cost = [];
  for (const [id, l] of Object.entries(drv.lines ?? {})) {
    const u = (l.Q ?? 0) * (id === 'base' ? d : 1) * (l.P ?? 0) * k;
    if (u) rev.push([`ERL.${id}`, -u]);
  }
  for (const kk of ['MAT', 'ENER', 'LOG', 'PERS', 'FUE', 'MKT', 'STO', 'SBA', 'KAL']) if (p[kk]) cost.push([kk, p[kk] * k]);
  const zl = (p.zins ?? 0) - (drv.zins ?? 0);
  if (zl) cost.push(['FIN_A', zl * k]);
  return { rev, cost };
}
/** Tagesbuchung bzw. anteilige Nachbuchung: Umsatz an Forderungen, Kosten an Verbindlichkeiten des Quartals */
function postPlan(a, k, day, text) {
  const p = R.planGuv(a.drv);
  const { rev, cost } = planLines(a.drv, p, k);
  const U = -rev.reduce((t, l) => t + l[1], 0), C = cost.reduce((t, l) => t + l[1], 0);
  post(a, { why: 'markt', kind: 'op', day, text, lines: [...rev, ...cost, ['UV_ABR', U], ['VB_ABR', -C]], quiet: true });
  return { p, U, C };
}

/** Tageslauf (nach dem Abgleich): Anteil des Tages an der Plan-GuV buchen, für die Tageszahlen merken */
function daily4(F, pf, s) {
  const a = pf.acc, p4 = a.p4, day = F.g.day ?? 0;
  if (p4.lastDay === day) return;
  const per = perOf(F, pf, s);
  const b = plan4bOf(F, pf, s) ? p4.b : null;
  const { p, U, inv, cash: pay } = b && a.p5 ? postPlan5(F, pf, a, b, 1 / per, day) : b ? postPlan4b(F, pf, a, b, 1 / per, day) : postPlan(a, 1 / per, day, 'Tagesgeschäft');
  const d = Number.isFinite(a.drv.d) ? a.drv.d : 1;
  const lines = {};
  for (const [id, l] of Object.entries(a.drv.lines ?? {})) lines[id] = Math.round(((l.Q ?? 0) * (id === 'base' ? d : 1) * (l.P ?? 0)) / per);
  const cost = {};
  for (const kk of ['MAT', 'PERS', 'ENER', 'LOG', 'FUE', 'MKT', 'STO', 'SBA', 'KAL']) if (p[kk]) cost[kk] = Math.round(p[kk] / per);
  p4.today = { day, per, U: Math.round(U), lines, cost, afa: Math.round(p.afa / per), zins: Math.round(p.zins / per), tax: Math.round(p.tax / per), ni: Math.round(p.ni / per), ebitda: Math.round(p.ebitda / per), ...(inv ? { inv } : {}), ...(pay ? { pay } : {}) };
  p4.lastDay = day;
  p4.days = (p4.days ?? 0) + 1;
}

/**
 * Umstellen auf Stufe 4 (Stufe 3 aktiv): Treiber in Euro umbauen (accrules.restructure4, Plan-Ergebnis bleibt genau),
 * Produkte als Linien, laufende Kosten der Hebel als eigene Kostenarten. Gebucht wird beim Umstellen nichts; die Tage des
 * Quartals vor der Umstellung bucht der Abschluss anteilig nach. Sprungprüfung wie Stufe 3; sonst bleibt die Firma auf
 * Stufe 3 (acc.e4fail) mit Meldung an die Spielleitung.
 */
export function activate4(F, pf, s = F.stockOf(pf)) {
  if (!planOf(F, pf, s) || pf.acc.p4) return false;
  const a = pf.acc, g = F.g, day = g.day ?? 0;
  const pre = jumpProbe(g, s);
  const snap = JSON.stringify({ drv: a.drv, plan: a.plan, p3: a.p3 });
  try {
    if (Math.abs(clearNet(a)) > 1e-6) throw new Error('offene Tagesbuchungen');
    sync3(F, pf, s);
    const E = expE(s);
    const r = R.restructure4(a.drv, { keys: keysOf(pf, s), prods: prodsOf(pf, 1), lev: lev0Of(pf, s) });
    if (Math.abs(r.ebt - r.ebt0) > 1e-6 * Math.max(1, Math.abs(r.ebt0))) throw new Error(`Umbau verfehlt das Ergebnis um ${Math.round(r.ebt - r.ebt0)} €`);
    a.drv = r.drv;
    const per = perOf(F, pf, s);
    a.p4 = { day, lv: {}, prodK: r.scaled, part: Math.min(1, Math.max(0, (day - startOf(F, pf)) / per)), lastDay: null, today: null, en: { cost: 0, usd: 0 }, days: 0, qn: 0 };
    R.solveD(a.drv, E);
    const p = replan(a, day);
    a.p3.gap = p.ni - E;
    const why = jumpWhy(pre, jumpProbe(g, s)) ?? (Math.abs(a.p3.gap) > 1e-6 * Math.max(1, Math.abs(E)) ? `Plan-Ergebnis ${Math.round(p.ni)} ≠ Konsens ${Math.round(E)}` : null);
    if (why) throw new Error(why);
  } catch (e) {
    const o = JSON.parse(snap);
    a.drv = o.drv; a.plan = o.plan; a.p3 = o.p3;
    delete a.p4;
    a.e4fail = { day, why: e.message };
    F.adminNote?.(`Buchhaltung Stufe 4: ${pf.name} bleibt auf Stufe 3 (${e.message})`, pf.id);
    return false;
  }
  const nl = Object.keys(a.drv.lines ?? {}).length;
  a.e4 = { day, E: Math.round(expE(s)), U: Math.round(a.plan.U), lines: nl, prodK: Math.round(a.p4.prodK * 1000) / 1000, part: Math.round(a.p4.part * 1000) / 1000 };
  F.adminNote?.(`Buchhaltung Stufe 4: ${pf.name} umgestellt – Umsatz und Kosten als Euro-Treiber, täglich gebucht (${nl} Umsatzlinie${nl === 1 ? '' : 'n'}, Quartalsumsatz ${(a.plan.U / 1e6).toFixed(1)} Mio. €); Wert und Note unverändert`, pf.id);
  return true;
}
/** Zurück auf Stufe 3: Tagesbuchungen des laufenden Quartals zurücknehmen (der Abschluss bucht wieder das Quartal) */
export function deactivate4(F, pf) {
  const a = pf?.acc;
  if (!a?.p4) return false;
  const day = F.g.day ?? null;
  if (a.p4.b) deactivate4b(F, pf, { resync: false });
  try {
    const lines = [];
    for (const [key, x] of Object.entries(a.q.rows)) {
      const [k, why, kind] = key.split('|');
      if (why === 'markt' && kind === 'op' && R.isPL(k) && Math.abs(x) > 1e-9) lines.push([k, -x]);
    }
    for (const k of ['UV_ABR', 'VB_ABR']) if (a.bal[k]) lines.push([k, -a.bal[k]]);
    if (lines.length) post(a, { why: 'markt', kind: 'op', day, text: 'Rücknahme der Tagesbuchungen (zurück auf Stufe 3)', lines, quiet: true });
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/stufe4]', pf.id, e.message); }
  a.e4 = { ...(a.e4 ?? {}), back: day };
  delete a.p4;
  if (planOf(F, pf)) sync3(F, pf);
  return true;
}

// ====================================================================== Stufe 4b: Lieferkette und Pakete (Abschnitt 17)
// Schalter firmAcc4b (nur mit Stufe 4): Vorräte entstehen aus Einkauf und Verbrauch (Tagesbuchung zu Plan-Stückkosten,
// Zielbestand aus der Lieferkette bzw. aus Tagen), der Absorber trennt Preis- und Mengenwirkung mit Auslastungsgrenze,
// Erweiterungen wirken über eine Anlaufkurve, Stückpreise folgen dem Kostenindex, Ausland, Töchter, Zukäufe,
// Staatsaufträge, Großkunden und Lieferungen an Partner sind eigene Linien, Patente senken das Material je Einheit.
// Nichts davon ändert Konsens, Kasse zum Abschluss oder Wertbrücke: Umstellen und Zurückschalten sind sprungfrei.

/** Stufe 4b eingeschaltet (Einstellung firmAcc4b, nur mit Stufe 4) */
export const on4b = (F) => stage(F) >= 5 || (stage(F) >= 4 && F?.cfg?.firmAcc4b === true);   // Stufe 5 schließt 4b ein
/** Firma ist auf Stufe 4b umgestellt */
export function plan4bOf(F, pf, s = F?.stockOf?.(pf)) { return on4b(F) && !!pf?.acc?.p4?.b && plan4Of(F, pf, s); }
/** Wert des Sicherheitsbestands der Lieferkette (€): Bedarf je Vorprodukt × Bestandstage (wie firmsc.stockValue) */
function safetyVal(pf) {
  const x = pf?.sc;
  if (!x?.plan?.need || !x.stock) return 0;
  // Stufe 5: Bedarf je Vorprodukt = Materialverbrauch des Hauptbuchs (eine Größe für Einkauf und Bilanz)
  const need = (pf.acc?.p5 ? useOf(pf) : null) ?? x.plan.need;
  let v = 0;
  for (const [i, n] of Object.entries(need)) v += (n * Math.max(0, x.stock[i]?.days ?? 0)) / RT_QD;
  return Number.isFinite(v) ? v : 0;
}
/** Zielbestand der Vorräte heute (€): Stichtag der Lieferkette plus Änderung des Sicherheitsbestands seither */
function invTarget(pf, b) {
  const t = pf.acc.wcMode === 'sc' ? (b.invT ?? 0) + safetyVal(pf) - (b.sv0 ?? 0) : b.invT ?? 0;
  return Math.max(0, Number.isFinite(t) ? t : 0);
}
/** Liefervolumen an andere Spielerfirmen je Quartal (€): Verträge, in denen die Firma Lieferant ist (firmb2b.js) */
function b2bVolOf(F, pf) {
  return (F?.sc?.b2b ?? []).filter((c) => c.sup === pf.id).reduce((t, c) => t + Math.max(0, Number(c.V) || 0), 0);
}
/** neue Kapazität (Ergebnis vor Steuern je Quartal) in die Anlaufkurve; je Quartal ein Eintrag */
function rampAdd(b, e, qn) {
  b.ramp ??= [];
  const last = b.ramp.at(-1);
  if (last && last.qn === qn) last.e += e;
  else b.ramp.push({ qn, e, n: R.RAMP_Q });
  if (b.ramp.length > 2 * R.RAMP_Q) { const x = b.ramp.shift(); b.ramp[0].e += x.e; }
}
/** je Abschluss: ein Teil jeder Erweiterung geht in die Kapazität (Menge des Stammgeschäfts) */
function rampStep(drv, b) {
  let got = 0;
  for (const r of b.ramp ?? []) {
    const part = r.e / Math.max(1, r.n);
    R.shiftCapacity(drv, part);
    r.e -= part; r.n -= 1; got += part;
  }
  b.ramp = (b.ramp ?? []).filter((r) => r.n > 0 && Math.abs(r.e) > 1e-6);
  return got;
}
/**
 * Tagesbuchung auf Stufe 4b: wie Stufe 4, aber Material wird aus dem Lager verbraucht und eingekauft – Einkauf (Zugang
 * an Vorräte, Verbindlichkeit des Quartals) so, dass der Bestand den Zielbestand in etwa INV_TAU Handelstagen erreicht.
 * Bewertung zu Plan-Stückkosten (Preisabweichungen bucht die Abweichungsrechnung des Einkaufs).
 */
function postPlan4b(F, pf, a, b, k, day) {
  const p = R.planGuv(a.drv);
  const { rev, cost } = planLines(a.drv, p, k);
  const U = -rev.reduce((t, l) => t + l[1], 0), C = cost.reduce((t, l) => t + l[1], 0);
  const use = Math.max(0, cost.find((l) => l[0] === 'MAT')?.[1] ?? 0);
  const S0 = Math.max(0, a.bal.UV_VOR ?? 0), T = invTarget(pf, b);
  const buy = Math.max(0, use + (T - S0) / R.INV_TAU);
  post(a, { why: 'markt', kind: 'op', day, text: 'Tagesgeschäft (Einkauf an Vorräte, Verbrauch aus dem Lager)', lines: [...rev, ...cost, ['UV_ABR', U], ['VB_ABR', -(C - use) - buy], ['UV_VOR', buy - use]], quiet: true });
  b.mv = (b.mv ?? 0) + buy - use;
  b.q ??= { in: 0, out: 0 };
  b.q.in += buy; b.q.out += use;
  return { p, U, inv: { in: Math.round(buy), out: Math.round(use), stock: Math.round(a.bal.UV_VOR ?? 0), T: Math.round(T) } };
}

/**
 * Umstellen auf Stufe 4b (Stufe 4 aktiv): nichts wird gebucht; Zielbestand = heutiger Bestand, Bezugspreis = heutiger
 * Stückpreis, danach Abgleich mit Preis- und Mengenwirkung und Lieferungen an Partner. Sprungprüfung wie Stufe 4 (innerer
 * Wert, Konsens, Buchwert je Aktie, Note) und Plan = Konsens; sonst bleibt die Firma auf Stufe 4 (acc.e4bfail).
 */
export function activate4b(F, pf, s = F.stockOf(pf)) {
  if (!on4b(F) || !plan4Of(F, pf, s) || pf.acc.p4.b) return false;
  const a = pf.acc, g = F.g, day = g.day ?? 0;
  const pre = jumpProbe(g, s);
  const snap = JSON.stringify({ drv: a.drv, plan: a.plan, p3: a.p3, p4: a.p4 });
  try {
    if (!sync4(F, pf, s)) throw new Error('Abgleich Stufe 4 fehlgeschlagen');
    const base = a.drv.lines?.base;
    if (base) base.Pref = base.P;
    a.p4.b = { day, mv: 0, invT: Math.max(0, a.bal.UV_VOR ?? 0), sv0: safetyVal(pf), ramp: [], q: { in: 0, out: 0 }, hist: [] };
    const E = expE(s);
    const p = sync4(F, pf, s);
    if (!p) throw new Error('Abgleich Stufe 4b fehlgeschlagen');
    const why = jumpWhy(pre, jumpProbe(g, s)) ?? (Math.abs(p.ni - E) > 1e-6 * Math.max(1, Math.abs(E)) ? `Plan-Ergebnis ${Math.round(p.ni)} ≠ Konsens ${Math.round(E)}` : null);
    if (why) throw new Error(why);
  } catch (e) {
    const o = JSON.parse(snap);
    a.drv = o.drv; a.plan = o.plan; a.p3 = o.p3; a.p4 = o.p4;
    a.e4bfail = { day, why: e.message };
    F.adminNote?.(`Buchhaltung Stufe 4b: ${pf.name} bleibt auf Stufe 4 (${e.message})`, pf.id);
    return false;
  }
  const segs = Object.keys(a.drv.lines ?? {}).filter((id) => R.SEG[id]);
  a.e4b = { day, inv: Math.round(a.p4.b.invT), segs };
  F.adminNote?.(`Buchhaltung Stufe 4b: ${pf.name} umgestellt – Vorräte aus Einkauf und Verbrauch (Bestand ${(a.p4.b.invT / 1e6).toFixed(1)} Mio. €), Preis- und Mengenwirkung getrennt${segs.length ? `, Linien ${segs.map((x) => R.SEG[x]).join(', ')}` : ''}; Wert und Note unverändert`, pf.id);
  return true;
}
/**
 * Zurück auf Stufe 4: Vorratsbewegungen des laufenden Quartals in die Forderungen des Quartals (der Abschluss rechnet
 * sie ab wie auf Stufe 4), Segmentlinien und offene Anlaufkurve in die Menge des Stammgeschäfts – Ergebnis, Konsens,
 * Kasse und Eigenkapital der Aktie bleiben gleich.
 */
export function deactivate4b(F, pf, { resync = true } = {}) {
  const a = pf?.acc, b = a?.p4?.b;
  if (!b) return false;
  if (a.p5) deactivate5(F, pf);
  const day = F.g.day ?? null;
  try {
    const mv = b.mv ?? 0;
    if (Math.abs(mv) > 1e-9) post(a, { why: 'markt', kind: 'op', day, text: 'Vorratsbewegungen des Quartals zurückgenommen (zurück auf Stufe 4)', lines: [['UV_VOR', -mv], ['UV_ABR', mv]], quiet: true });
    b.mv = 0;
    const drv = a.drv, d = Number.isFinite(drv.d) ? drv.d : 1;
    for (const [id, l] of Object.entries(drv.lines ?? {})) {
      if (!R.SEG[id]) continue;
      const cm = (l.Q ?? 0) * R.unitCm(l);
      if (id === 'b2b' && drv.lines.base) { drv.lines.base.Q += (l.Q ?? 0) / d; delete drv.lines[id]; continue; }
      delete drv.lines[id];
      R.shiftCapacity(drv, cm);
    }
    for (const r of b.ramp ?? []) R.shiftCapacity(drv, r.e);
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/stufe4b]', pf.id, e.message); }
  a.e4b = { ...(a.e4b ?? {}), back: day };
  delete a.p4.b;
  if (resync && plan4Of(F, pf)) sync4(F, pf);
  return true;
}

/**
 * Quartalsabschluss auf Stufe 4 (credit.onEarnings): wie Stufe 3, aber das laufende Geschäft ist schon täglich gebucht.
 * Tage vor der Umstellung anteilig nachbuchen, Forderungen und Verbindlichkeiten des Quartals über die Kasse abrechnen,
 * das Markt-Residuum (Überraschung, Planänderungen im Quartal) als Mengenabweichung im Stammgeschäft; laufende
 * Abweichungen ('abw') und Einmalposten zählen nicht zum bereinigten Ergebnis. Danach Kostenindex und Abgleich.
 */
function close4(F, pf, s, ni, extra) {
  const a = pf.acc, p4 = a.p4, g = F.g, day = g.day ?? null, f = s.fund, b = f.bs, q = extra?.ev?.quarter ?? f.quarters?.at(-1);
  const b4 = plan4bOf(F, pf, s) ? p4.b : null;
  const p5 = b4 && a.p5 ? a.p5 : null;
  const vb = -(a.bal.VB_SONST ?? 0);
  if (vb > 0) cash(a, 'VB_SONST', -vb, { why: 'steuern', kind: 'op', day, text: 'Steuern des Vorquartals gezahlt' });
  divPay(a, day);
  if (p4.part > 0) { postPlan(a, p4.part, day, 'Geschäft des Quartals vor der Umstellung (anteilig)'); p4.part = 0; }
  // Tagesbuchungen über die Kasse abrechnen (Stufe 4b: Einkäufe statt Verbrauch – die Vorräte bleiben stehen)
  const ua = a.bal.UV_ABR ?? 0, va = a.bal.VB_ABR ?? 0;
  if (ua || va) post(a, { why: 'markt', kind: 'op', cf: 'lfd', day, text: 'Umsatz und Kosten des Quartals abgerechnet', lines: [['UV_ABR', -ua], ['VB_ABR', -va], ['KASSE', ua + va]] });
  if (b4) b4.mv = 0;
  // schon gebuchte Posten: Tagesgeschäft, laufende (Kupons), Abweichungen und Einmaleffekte
  let rec = 0, once = 0, abw = 0, dly = 0, Ub = 0;
  for (const [key, x] of Object.entries(a.q.rows)) {
    const [k, why, kind] = key.split('|');
    if (!R.isPL(k) || kind === 'abschluss') continue;
    if (why === 'markt' && kind === 'op') { dly -= x; if (k === 'ERL.base') Ub -= x; } else if (kind === 'abw') { abw -= x; once -= x; } else if (kind === 'einmal') once -= x; else rec -= x;
  }
  const afa = depreciate(a, { day });
  const kd = Math.max(0, b.kd ?? 0.04);
  const zins = (kd * (finDebt(a) - val(a, 'FK_ANL'))) / 4;
  if (zins > 0) cash(a, 'FIN_A', -zins, { why: 'zinsen', kind: 'op', day, text: 'Zinsen auf Finanzschulden' });
  // Markt-Residuum als Mengenabweichung im Stammgeschäft (höchstens −80 % seines Umsatzes, Rest Leerkosten)
  const p = R.planGuv(a.drv);
  const r = R.planEbt(ni) + afa + zins - rec - dly;
  const l = a.drv.lines?.base ?? { P: 1 };
  const uc = Math.max(0.05 * (l.P || 1), R.unitCm(l));
  let dQ = r / uc;
  if (dQ * (l.P || 1) < -0.8 * Math.max(0, Ub)) dQ = -0.8 * Math.max(0, Ub) / (l.P || 1);
  const dl = [['ERL.base', -dQ * (l.P ?? 0)], ['MAT', dQ * (l.kmat ?? 0)], ['ENER', dQ * (l.ken ?? 0)], ['LOG', dQ * (l.klog ?? 0)], ['PERS', dQ * (l.kpers ?? 0)]];
  const kal = dQ * R.unitCm(l) - r;   // Rest (Deckel, sehr kleiner Deckungsbeitrag) in die Leerkosten
  if (Math.abs(kal) > 1e-6) dl.push(['KAL', kal]);
  const net = dl.reduce((t, x) => t + x[1], 0);
  post(a, { why: 'markt', kind: 'op', cf: 'lfd', day, text: `Abweichung vom Plan ${q?.label ?? ''} (Menge im Stammgeschäft)`.trim(), lines: [...dl, ['KASSE', -net]] });
  const g0 = guvOf(a.q.rows);
  // Ersatzinvestitionen (Abschreibungen plus Wachstum); Paket 6: nur die Abschreibungen auf Sachanlagen – Firmenwert und
  // aktivierte Erweiterungen werden nicht durch Maschinen ersetzt (Erweiterungen baut treasury5 nach Plan nach)
  const capexAmt = (a.p6 ? a.q.afaS ?? 0 : afa) * (1 + Math.max(0, f.g ?? 0) / 4);
  if (capexAmt > 0) capex(a, { what: 'Ersatz- und Erweiterungsinvestitionen', cost: capexAmt, life: a.p6 ? R.lifeOfSplit(pf.sector) : R.ANL_KINDS.ausstattung.life, why: 'investition', pool: 'ersatz', day });
  if (a.wcMode === 'tage') {
    const d = paramsOf(F, pf).days;
    const MAT = g0.MAT ?? 0, ENER = g0.ENER ?? 0, LOG = g0.LOG ?? 0, U = g0.ERL ?? 0;
    const tgt = { UV_VOR: (MAT * d.dio) / 91, UV_FORD: (U * d.dso) / 91, VB_LUL: -((MAT + ENER + LOG) * d.dpo) / 91 };
    // Stufe 4b: Vorräte aus Bewegungen – die Tage setzen nur den Zielbestand des Einkaufs
    if (b4) { b4.invT = Math.max(0, tgt.UV_VOR); delete tgt.UV_VOR; }
    // Stufe 5: Forderungen und Verbindlichkeiten aus Rechnungen und Zahlungen – die Tage setzen nur das Ziel
    if (p5) { p5.T.ford = Math.max(0, tgt.UV_FORD); p5.T.lul = Math.max(0, -tgt.VB_LUL); delete tgt.UV_FORD; delete tgt.VB_LUL; }
    const wl = [];
    let tot = 0;
    for (const [kk, v] of Object.entries(tgt)) { const dd = v - (a.bal[kk] ?? 0); if (Math.abs(dd) > 1e-6) { wl.push([kk, dd]); tot += dd; } }
    if (wl.length) post(a, { why: 'umlauf', kind: 'op', cf: 'lfd', day, text: 'Umlaufvermögen (Tage)', lines: [...wl, ['KASSE', -tot]] });
  }
  keepCash(a, day);
  if (p5) treasury5(F, pf, s, { e: extra?.e ?? 0, day }); else treasury3(F, pf, s, { e: extra?.e ?? 0, day });
  // Paket 7: Werthaltigkeitstest des Firmenwerts (Einmaleffekt ohne Zahlung, nur Spielerfirmen mit Paket 6)
  let wm = 0;
  // Paket 10: Anteilswert nicht notierter Firmen – frühere Wertminderungen um einen Abschluss weiter durchreichen
  if (a.p6?.soft) ageSoft(a.p6);
  if (p5 && a.p6) { try { wm = impair6(F, pf, s, q, day); } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/wertminderung]', pf.id, e.message); } }
  once -= wm;
  // Umsatz je Linie (für Bericht und Anzeige)
  const erl = {};
  for (const [key, x] of Object.entries(a.q.rows)) { const [k, , kind] = key.split('|'); if (k.startsWith('ERL.') && kind !== 'abschluss') erl[k.slice(4)] = (erl[k.slice(4)] ?? 0) - x; }
  const rep = closeQuarter(a, { day, at: null, label: q?.label ?? null });
  if (p5) close5(F, pf, s, rep, q);
  const shares = Math.max(1, s.shares ?? 1);
  rep.adj = r2(ni); rep.once = r2(once); if (wm > 0) rep.wm = r2(wm); rep.abw = r2(abw); rep.dev = r2((dQ * (l.P ?? 0)) / Math.max(1, Ub)); rep.plan = roundObj(p); rep.erl = roundObj(erl); rep.s4 = true;
  if (q) {
    q.ni = Math.round(rep.guv.ni); q.epsRep = Math.round((rep.guv.ni / shares) * 1e4) / 1e4;
    if (wm > 0) q.wm = Math.round(wm);   // Paket 7: Wertminderung Firmenwert (eigene Zeile der Gewinnbrücke)
    // Umsatz des Berichts aus dem Hauptbuch (Mio. €, 0,1); der Wert nach dem alten Modell bleibt zum Vergleich
    const led = Math.round((rep.guv.ERL ?? 0) / 1e5) / 10;
    q.revLed = led;
    if (Number.isFinite(led) && led > 0) {
      const want = F.cfg?.firmAccRevLedger === true ? led : R.revBand(q.revenue, led);
      if (want !== q.revenue) { if (Number.isFinite(q.revenue)) q.revOld = q.revenue; q.revenue = want; }
    }
  }
  const div = Number(extra?.div) || 0;
  if (div > 0) declareDividend(a, div, { day });
  if (wm > 0) pbRefWm(pf, s, wm);
  a.rcfMax = rcfMaxOf(a);
  rep.cmp = compare(a, b);
  rep.ni = Math.round(ni); rep.target = Math.round(ni);
  // Kostenindex: Fixkosten, Kostenarten der Hebel und Führungskräfte steigen mit der Inflation (d gleicht im Abgleich aus)
  const st = R.costIdxStep(g.macro?.inflation ?? 2);
  const drv = a.drv;
  drv.idx = (drv.idx ?? 1) * st;
  for (const kk of ['STO', 'SBA', 'MKT', 'FUE']) if (drv.fix?.[kk]) drv.fix[kk] *= st;
  for (const kk of Object.keys(drv.lev ?? {})) drv.lev[kk] *= st;
  if (drv.staff?.keys) drv.staff.keys *= st;
  if (b4) {
    // Stufe 4b: Stückpreise und Stückkosten folgen dem Kostenindex; Anlaufkurve der Erweiterungen; Auslastung zum Plan
    R.indexUnits(drv, st);
    const ramp = rampStep(drv, b4);
    const dRev = R.revertD(drv);
    const stock = Math.round(a.bal.UV_VOR ?? 0);
    b4.hist = [{ label: q?.label ?? null, in: Math.round(b4.q?.in ?? 0), out: Math.round(b4.q?.out ?? 0), stock, T: Math.round(invTarget(pf, b4)) }, ...(b4.hist ?? [])].slice(0, 4);
    b4.q = { in: 0, out: 0 };
    rep.inv = b4.hist[0]; rep.ramp = Math.round(ramp); rep.dRev = Math.round(dRev * 1e4) / 1e4;
  }
  p4.qn = (p4.qn ?? 0) + 1;
  p4.days = 0;
  sync4(F, pf, s);
  return rep;
}

// ====================================================================== Stufe 5: Investition, Kapazität, Liquidität (Abschnitt 18)
// Ab firmAcc = 5 (mit Stufe 4b, die Stufe 5 immer einschließt): Umsatz und Kosten des Tages laufen an echte Forderungen
// und Verbindlichkeiten (UV_FORD, VB_LUL); Kundschaft zahlt und Lieferanten werden bezahlt, sobald das Zahlungsziel
// erreicht ist (Bestände laufen in PAY_TAU Handelstagen auf ihren Zielbestand aus Tagen bzw. Lieferkette) – die Kasse
// bewegt sich täglich. Reicht die Kreditlinie nicht, wird sie überzogen: Das ist die Liquiditätslücke (Zahlungsunfähigkeit
// droht) mit Warnung, Überziehungszins, Frist und Antworten (umschulden, Anlagen verkaufen, Kapitalerhöhung); ohne Abhilfe
// bis zur Frist ist die Firma zahlungsunfähig und insolvent. Erweiterungsinvestitionen folgen dem Kapazitätsbedarf
// (geplantes Wachstum und Auslastung) statt dem Pfad des Verschuldungsziels; das Verschuldungsziel ist nur noch der
// Kreditrahmen. Wachstum kommt aus diesen Investitionen statt pauschal aus dem Hebel „Verschuldung“.

/** Stufe 5 eingeschaltet (Einstellung firmAcc = 5) */
export const on5 = (F) => stage(F) >= 5;
/** Firma ist auf Stufe 5 umgestellt */
export function plan5Of(F, pf, s = F?.stockOf?.(pf)) { return on5(F) && !!pf?.acc?.p5 && plan4bOf(F, pf, s); }
/** Kosten eines Quartals mit Zahlung (Plan, ohne Abschreibungen) */
const costQOf = (p) => Math.max(0, (p.U ?? 0) - (p.ebitda ?? 0)) + Math.max(0, p.zins ?? 0);
/** Liquidität heute: Kasse, Kreditlinie (Rahmen, gezogen), Lücke (Überziehung), Reserve, Reichweite in Handelstagen */
export function liqOf(a, per = 63) {
  const max = rcfMaxOf(a), rcf = Math.max(0, -(a.bal.FK_RCF ?? 0)), cash = Math.max(0, a.bal.KASSE ?? 0);
  const gap = Math.max(0, rcf - max), reserve = cash + Math.max(0, max - rcf);
  const costQ = a.drv ? costQOf(R.planGuv(a.drv)) : 0;
  return { cash, rcf, max, gap, reserve, costQ, days: costQ > 0 ? (reserve / costQ) * per : null };
}
/** Überziehung der Kreditlinie aus der Kasse zurückführen (Kontokorrent: Eingänge tilgen zuerst die Überziehung) */
function cureGap(a, day) {
  const x = Math.min(liqOf(a).gap, Math.max(0, a.bal.KASSE ?? 0));
  if (x > 1e-6) post(a, { why: 'treasury', kind: 'fin', cf: 'fin', day, text: 'Überziehung der Kreditlinie zurückgeführt', lines: [['FK_RCF', x], ['KASSE', -x]], quiet: true });
  return x;
}
/** Materialverbrauch des Hauptbuchs je Vorprodukt (€ je Quartal; Anteile aus dem Bedarf der Lieferkette) */
export function useOf(pf) {
  const need = pf?.sc?.plan?.need, a = pf?.acc;
  if (!need || !a?.drv) return null;
  const tot = Object.values(need).reduce((t, n) => t + Math.max(0, n), 0);
  if (!(tot > 0)) return null;
  const mat = Math.max(0, R.planGuv(a.drv).MAT);
  return Object.fromEntries(Object.entries(need).map(([i, n]) => [i, (mat * Math.max(0, n)) / tot]));
}

/**
 * Tagesbuchung auf Stufe 5: wie Stufe 4b (Verbrauch aus dem Lager, Einkauf zum Zielbestand), aber an echte Forderungen
 * und Verbindlichkeiten; danach zahlen Kundschaft und Firma so, dass beide Bestände in PAY_TAU Handelstagen ihr Ziel
 * erreichen. Das offene Tagesergebnis führt p5.open (für die Bilanz der Aktie wie auf Stufe 4).
 */
function postPlan5(F, pf, a, b, k, day) {
  const p5 = a.p5, p = R.planGuv(a.drv);
  const { rev, cost } = planLines(a.drv, p, k);
  const U = -rev.reduce((t, l) => t + l[1], 0), C = cost.reduce((t, l) => t + l[1], 0);
  const use = Math.max(0, cost.find((l) => l[0] === 'MAT')?.[1] ?? 0);
  const S0 = Math.max(0, a.bal.UV_VOR ?? 0), T = invTarget(pf, b);
  const buy = Math.max(0, use + (T - S0) / R.INV_TAU);
  const ford0 = a.bal.UV_FORD ?? 0, lul0 = -(a.bal.VB_LUL ?? 0), inflow = C - use + buy;
  post(a, { why: 'markt', kind: 'op', day, text: 'Tagesgeschäft (Rechnungen an Kundschaft, Rechnungen der Lieferanten)', lines: [...rev, ...cost, ['UV_FORD', U], ['VB_LUL', -inflow], ['UV_VOR', buy - use]], quiet: true });
  p5.open = (p5.open ?? 0) + U - C;
  b.q ??= { in: 0, out: 0 };
  b.q.in += buy; b.q.out += use;
  // Zahlungen: Eingang und Ausgang so, dass die Bestände in PAY_TAU Tagen ihr Ziel erreichen
  const Tf = Math.max(0, p5.T?.ford ?? ford0), Tl = Math.max(0, p5.T?.lul ?? lul0);
  const coll = Math.max(0, Math.min(ford0 + U, U + (ford0 - Tf) / R.PAY_TAU));
  const pay = Math.max(0, Math.min(lul0 + inflow, inflow + (lul0 - Tl) / R.PAY_TAU));
  if (coll || pay) post(a, { why: 'markt', kind: 'op', cf: 'lfd', day, text: 'Zahlungseingang der Kundschaft, Zahlung an Lieferanten', lines: [['KASSE', coll - pay], ['UV_FORD', -coll], ['VB_LUL', pay]], quiet: true });
  keepCash(a, day);
  cureGap(a, day);
  p5.q ??= { coll: 0, pay: 0 };
  p5.q.coll += coll; p5.q.pay += pay;
  return { p, U, inv: { in: Math.round(buy), out: Math.round(use), stock: Math.round(a.bal.UV_VOR ?? 0), T: Math.round(T) }, cash: { in: Math.round(coll), out: Math.round(pay) } };
}

/**
 * Umstellen auf Stufe 5 (Stufe 4b aktiv): Forderungen und Verbindlichkeiten des laufenden Quartals werden echte
 * Forderungen bzw. Verbindlichkeiten (ohne Zahlung), Zielbestände = heutige Bestände vor dem Quartal, Wachstum aus
 * Investitionen startet beim heutigen Aufschlag des Hebels „Verschuldung“ (Erweiterungskapital = Verschuldungsziel ×
 * Jahres-EBITDA, wie es der bisherige Pfad investiert hat), Sicherheitsbestand nach Materialverbrauch des
 * Hauptbuchs. Sprungprüfung wie Stufe 4b; sonst bleibt die Firma auf Stufe 4b (acc.e5fail) mit Meldung.
 */
export function activate5(F, pf, s = F.stockOf(pf)) {
  if (!on5(F) || !plan4bOf(F, pf, s) || pf.acc.p5) return false;
  const a = pf.acc, g = F.g, day = g.day ?? 0, b = a.p4.b;
  const pre = jumpProbe(g, s);
  const g0 = s.fund.g, mv0 = b.mv ?? 0, sv00 = b.sv0 ?? 0;
  let done = null;
  try {
    const open = clearNet(a);
    const ua = a.bal.UV_ABR ?? 0, va = a.bal.VB_ABR ?? 0;
    const T = { ford: Math.max(0, a.bal.UV_FORD ?? 0), lul: Math.max(0, -(a.bal.VB_LUL ?? 0)) };
    const sv = safetyVal(pf);
    a.p5 = { day, open: 0, T, gI: M.DEBT[pf.levers?.debt]?.boost ?? 0, xs: Math.max(0, s.fund.bs.levT ?? 0) * Math.max(0, ebitdaYr(s.fund.bs)), liq: { state: 'ok', case: null, warnQ: null, n: 0, log: [] }, q: { coll: 0, pay: 0 }, hist: [] };
    if (ua || va) { post(a, { why: 'markt', kind: 'op', day, text: 'Umstellung: Forderungen und Verbindlichkeiten des Quartals mit Zahlungsziel', lines: [['UV_FORD', ua], ['UV_ABR', -ua], ['VB_LUL', va], ['VB_ABR', -va]], quiet: true }); done = { ua, va }; }
    a.p5.open = open;
    b.mv = 0;
    // Sicherheitsbestand nach Materialverbrauch des Hauptbuchs: Zielbestand der Vorräte bleibt heute gleich
    b.sv0 = sv00 + safetyVal(pf) - sv;
    if (Math.abs(clearNet(a) - open) > 1e-6 * Math.max(1, Math.abs(open))) throw new Error('offenes Tagesergebnis geändert');
    const why = jumpWhy(pre, jumpProbe(g, s)) ?? (Math.abs(gAdj(F, pf, pf.levers)) > 1e-12 ? 'Wachstum geändert' : null);
    if (why) throw new Error(why);
  } catch (e) {
    if (done) post(a, { why: 'markt', kind: 'op', day, text: 'Umstellung zurückgenommen', lines: [['UV_FORD', -done.ua], ['UV_ABR', done.ua], ['VB_LUL', -done.va], ['VB_ABR', done.va]], quiet: true });
    b.mv = mv0; b.sv0 = sv00;
    delete a.p5;
    s.fund.g = g0;
    a.e5fail = { day, why: e.message };
    F.adminNote?.(`Buchhaltung Stufe 5: ${pf.name} bleibt auf Stufe 4b (${e.message})`, pf.id);
    return false;
  }
  a.e5 = { day, open: Math.round(a.p5.open), T: { ford: Math.round(a.p5.T.ford), lul: Math.round(a.p5.T.lul) }, gI: a.p5.gI };
  F.adminNote?.(`Buchhaltung Stufe 5: ${pf.name} umgestellt – Forderungen und Verbindlichkeiten mit Zahlungsziel (Forderungen ${(Math.max(0, a.bal.UV_FORD ?? 0) / 1e6).toFixed(1)} Mio. €, Lieferanten ${(Math.max(0, -(a.bal.VB_LUL ?? 0)) / 1e6).toFixed(1)} Mio. €), Liquidität mit Frist, Wachstum aus Investitionen; Wert, Note und Wachstum unverändert`, pf.id);
  return true;
}
/**
 * Paket 6 für bestehende Firmen (Abschnitt 21): Mindestkasse nach Tagen der Kosten der Branche, Reserve aus dem Börsengang
 * für künftige Börsengänge, und Sachanlagen über dem oberen Rand des Bandes der Branche (accrules.BRANCH avK) werden als
 * Geschäftswert umgegliedert. Die Umgliederung behält Restbuchwert, Restdauer und Abschreibung jeder Anlage: Abschreibungen,
 * Plan-GuV, Kasse, Schulden und Eigenkapital bleiben genau gleich, also auch Wert, Konsens, Buchwert je Aktie und Note
 * (Sprungprüfung wie bei den Stufen; sonst zurück und e6fail). Der umgegliederte Firmenwert wird weiter planmäßig
 * abgeschrieben, bis er aufgebraucht ist (Übergang); nur der Firmenwert einer Gründung nach Paket 6 bleibt stehen.
 */
export function activate6(F, pf, s = F.stockOf(pf)) {
  if (!on6(F) || !plan5Of(F, pf, s) || pf.acc.p6) return false;
  const a = pf.acc, g = F.g, day = g.day ?? 0;
  const pre = jumpProbe(g, s);
  const snap = JSON.stringify({ bal: a.bal, anl: a.anl, sum: a.sum, seq: a.seq, q: a.q, recent: a.recent });
  const U = Math.max(0, (a.plan?.U ?? 0) * 4);
  const hi = (R.BRANCH[pf.sector]?.avK ?? R.BRANCH.industry.avK)[1];
  const av = Math.max(0, a.bal.AV_SACH ?? 0);
  const X = U > 0 ? Math.max(0, av - hi * U) : 0;
  try {
    a.p6 = { day, sector: pf.sector, from: 'umstellung', res: 0, gw: Math.round(X) };
    if (X > 1) {
      const k = X / av;
      const moved = [];
      for (const x of a.anl) {
        if (x.konto !== 'AV_SACH' || !(x.book > 0)) continue;
        const part = { book: x.book * k, cost: x.cost * k, rate: (x.rate ?? x.cost / x.life) * k };
        x.book -= part.book; x.cost -= part.cost; x.rate = (x.rate ?? x.cost / x.life) * (1 - k);
        moved.push({ id: `${x.id}g`, what: `Geschäftswert (Umgliederung: ${x.what})`, ref: null, konto: 'AV_IMM', cost: part.cost, book: part.book, life: x.life, left: x.left ?? x.life, rate: part.rate, start: day, why: 'investition', pool: `gw-${x.pool ?? 'bestand'}` });
      }
      a.anl.push(...moved);
      post(a, { why: 'investition', kind: 'op', cf: 'inv', day, text: 'Umgliederung: Sachanlagen über dem Band der Branche als Geschäftswert (planmäßig abgeschrieben wie bisher)', lines: [['AV_IMM', X], ['AV_SACH', -X]] });
    }
    mirror(pf, s);
    const why = jumpWhy(pre, jumpProbe(g, s)) ?? (Math.abs(afaPlan(a) - JSON.parse(snap).anl.reduce((t, y) => t + (y.book > 0 ? Math.min(y.book, y.rate ?? y.cost / y.life) : 0), 0)) > 1e-6 * Math.max(1, afaPlan(a)) ? 'Abschreibung geändert' : null);
    if (why) throw new Error(why);
  } catch (e) {
    Object.assign(a, JSON.parse(snap));
    delete a.p6;
    mirror(pf, s);
    a.e6fail = { day, why: e.message };
    F.adminNote?.(`Buchhaltung Paket 6: ${pf.name} bleibt bei den bisherigen Größen (${e.message})`, pf.id);
    return false;
  }
  a.e6 = { day, gw: Math.round(X) };
  F.adminNote?.(`Buchhaltung Paket 6: ${pf.name} umgestellt – Mindestkasse nach Tagen der Kosten der Branche${X > 1 ? `, ${(X / 1e6).toFixed(1)} Mio. € Sachanlagen als Geschäftswert umgegliedert` : ''}; Wert, Konsens, Buchwert und Note unverändert`, pf.id);
  return true;
}
/** Paket 6 zurücknehmen (Einstellung aus oder Stufe unter 5): Mindestkasse wie bisher, keine Reserve; Umgliederung bleibt */
export function deactivate6(F, pf) {
  const a = pf?.acc;
  if (!a?.p6) return false;
  a.e6 = { ...(a.e6 ?? {}), back: F.g?.day ?? null };
  delete a.p6;
  return true;
}

/**
 * Zurück auf Stufe 4b (Notbremse): offenes Tagesergebnis wieder als Forderung des Quartals (der Abschluss rechnet es
 * über die Kasse ab), Liquiditätsfall geschlossen. Das Wachstum springt auf den Aufschlag des Hebels zurück (dokumentiert).
 */
export function deactivate5(F, pf) {
  const a = pf?.acc, p5 = a?.p5;
  if (!p5) return false;
  const day = F.g.day ?? null;
  try {
    const x = p5.open ?? 0;
    if (Math.abs(x) > 1e-9) post(a, { why: 'markt', kind: 'op', day, text: 'Offenes Tagesergebnis zurück in die Quartalsabrechnung (zurück auf Stufe 4b)', lines: [['UV_ABR', x], ['UV_FORD', -x]], quiet: true });
    if (a.p4?.b) a.p4.b.mv = 0;
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/stufe5]', pf.id, e.message); }
  a.e5 = { ...(a.e5 ?? {}), back: day };
  delete a.p5;
  return true;
}

/** Stufe 5: Wachstum aus Investitionen statt Aufschlag des Hebels „Verschuldung“ (firm.js #growth) */
export function gAdj(F, pf, levers) {
  const p5 = pf?.acc?.p5;
  if (!p5 || !plan5Of(F, pf)) return 0;
  return (Number.isFinite(p5.gI) ? p5.gI : 0) - (M.DEBT[levers?.debt]?.boost ?? 0);
}

/** Jahres-EBITDA der Aktie (Summe der letzten Quartale; Kreditrahmen, Erweiterungskapital) */
const ebitdaYr = (b) => (b?.ebitdaQ ?? []).reduce((t, x) => t + x, 0);
/**
 * Treasury auf Stufe 5 (im Abschluss): Investition nach Kapazität. Zwei Teile:
 *  - Bedarf: Sachanlagen wachsen mit dem Wachstum, das ohnehin im Plan steht (Grundpfad, Produkte, Standorte – ohne den
 *    Beitrag der Erweiterungen); Auslastung deutlich über Plan (d > 1 + R.CAP_D) verlangt zusätzliche Anlagen.
 *  - Erweiterung (Abschnitt 19): der Hebel „Verschuldung“ setzt das Ziel der Nettoschulden (levT × Jahres-EBITDA, höchstens
 *    R.XS_BANK.lev × EBITDA); gebaut wird nach Plan (Lücke im Erweiterungskapital über R.XS_TAU Quartale), mindestens die
 *    halbe Lücke der Nettoschulden zum Ziel wie beim Pfad des Verschuldungsziels, höchstens bis zum Ziel und nur, solange
 *    die Note danach nicht schlechter als BB− ist (bankCap). Nur Gebautes zählt (close5).
 * Den Bedarf bezahlt die Kasse (darüber Laufzeitkredit). Die Erweiterung bezahlt zuerst die freie Kasse, der Rest läuft als
 * Investitionskredit (Zinsen im Plan); freie Kasse tilgt Investitionskredite. So liegt kein Geld brach, während die Firma
 * für dieselbe Erweiterung Zinsen zahlt, und die Nettoschulden – Grundlage von Note, Zinsaufschlag und Kreditauflagen –
 * zeigen die Erweiterung. Während einer Liquiditätslücke wird nicht investiert.
 */
function treasury5(F, pf, s, { e = 0, day }) {
  const a = pf.acc, b = s.fund.bs, p5 = a.p5, drv = a.drv;
  phaseBr(F, pf, s, day);
  const av = Math.max(0, a.bal.AV_SACH ?? 0);
  const g0 = Math.max(0, (Number.isFinite(s.fund.g) ? s.fund.g : M.G_STAR) - (p5.gI ?? 0));
  const d = Number.isFinite(drv?.d) ? drv.d : 1;
  const need = av * (g0 / 4 + R.CAP_K * Math.max(0, d - 1 - R.CAP_D));
  // Rahmen: Nettoschulden laut Hebel „Verschuldung“ (Verschuldungsziel × Jahres-EBITDA), höchstens R.XS_BANK.lev × EBITDA;
  // die Bank finanziert nur, solange die Note danach nicht schlechter als BB− ist (bankCap)
  const target = Math.min(Math.max(0, b.levT ?? 0), R.XS_BANK.lev) * Math.max(0, e);
  const exp = Math.max(0, target - (p5.xs ?? 0) * (1 - 1 / R.XS_LIFE)) / R.XS_TAU;
  // Paket 6: die Reserve aus dem Börsengang bleibt Kasse. Für den Rahmen der Erweiterung gilt sie als ausgegeben (keine
  // Kredite neben ungenutzter Kasse); Wachstum trägt sie nicht (close5: Nettoschulden mit der Kasse), die Note sieht sie
  const res = resOf(a);
  const now = effNdOf(a, b) + res;
  const free = Math.max(0, (a.bal.KASSE ?? 0) - minCashOf(a) - res);
  const room = Math.max(free, target - now);
  const gap = liqOf(a).gap > 1;
  // Bedarf aus der Kasse (darüber Laufzeitkredit bis zum Rahmen); überschüssige Kasse tilgt Linie und Bankkredite
  const invN = gap ? 0 : Math.max(0, Math.min(need, room));
  steer(a, b, now - res + invN, { day, why: 'treasury', tag: 'Kapazität' });
  // Erweiterung (Abschnitt 19): Aufbau nach Plan, mindestens die halbe Lücke der Nettoschulden zum Rahmen (wie der Pfad
  // des Verschuldungsziels), höchstens bis zum Rahmen. Bezahlt zuerst aus freier Kasse, der Rest als Investitionskredit –
  // kein Kredit mit Zinsen, solange Geld ungenutzt in der Kasse liegt
  const nd1 = effNdOf(a, b) + res;
  const want = gap ? 0 : Math.max(0, Math.min(Math.max(exp, 0.5 * (target - nd1)), target - nd1));
  const free1 = Math.max(0, (a.bal.KASSE ?? 0) - minCashOf(a) - res);
  const loanOf = (y) => Math.max(0, y - free1);
  const { x, weak } = bankCap(s, a, want, loanOf);
  let loan = 0;
  if (x > 1) {
    loan = loanOf(x);
    if (loan > 1) post(a, { why: 'investition', kind: 'fin', cf: 'fin', day, text: `Investitionskredit: ${R.ANL_KINDS.erweiterung.label}`, lines: [['KASSE', loan], ['FK_INV', -loan]] });
    const how = loan > 1 ? 'Kasse und Investitionskredit' : 'aus der Kasse';
    // Paket 6: Sachanlagen nur bis zur Mitte der Anlagenintensität der Branche; was eine Erweiterung darüber hinaus
    // kostet, ist Markterschließung und Entwicklung (aktiviert, gleiche Nutzungsdauer und Abschreibung)
    const xs = a.p6 ? Math.min(x, Math.max(0, R.mid(R.BRANCH[a.p6.sector]?.avK ?? R.BRANCH.industry.avK) * Math.max(0, a.plan?.U ?? 0) * 4 - Math.max(0, a.bal.AV_SACH ?? 0))) : x;
    if (xs > 0) capex(a, { what: R.ANL_KINDS.erweiterung.label, cost: xs, life: R.ANL_KINDS.erweiterung.life, why: 'investition', pool: 'erweiterung', day, text: `Erweiterungsinvestition (Kapazität, ${how})` });
    if (x - xs > 0) capex(a, { what: ERW_IMM, konto: 'AV_IMM', cost: x - xs, life: R.ANL_KINDS.erweiterung.life, why: 'investition', pool: 'erw-imm', day, text: `Erweiterung: Markterschließung und Entwicklung (${how})` });
  }
  // freie Kasse tilgt Investitionskredite (Zinsen sparen; die Nettoschulden bleiben gleich)
  const cash = Math.max(0, (a.bal.KASSE ?? 0) - minCashOf(a) - res);
  const rep = Math.min(cash, Math.max(0, -(a.bal.FK_INV ?? 0)));
  if (rep > 1) post(a, { why: 'treasury', kind: 'fin', cf: 'fin', day, text: 'Investitionskredit getilgt (freie Kasse)', lines: [['FK_INV', rep], ['KASSE', -rep]] });
  keepCash(a, day);
  p5.qInv = { need: Math.round(need), exp: Math.round(exp), weak, inv: Math.round(invN + (x > 1 ? x : 0)), x: Math.round(x > 1 ? x : 0), free: Math.round(free1), loan: Math.round(loan > 1 ? loan : 0), room: Math.round(Math.max(0, target - effNdOf(a, b) - res)), xsT: Math.round(target) };
  // Reserve aus dem Börsengang: höchstens, was über der Mindestkasse noch in der Kasse liegt (Dividende, Rückkauf, Verluste,
  // Zukäufe und Projekte verbrauchen sie)
  if (a.p6?.res) a.p6.res = Math.max(0, Math.min(a.p6.res, (a.bal.KASSE ?? 0) - minCashOf(a)));
  return null;
}

/**
 * Kreditrahmen der Bank für die Erweiterung (R.XS_BANK): Note nach der Erweiterung (stetige Note mit den Nettoschulden
 * und Schulden danach) nicht schlechter als BB−. Gibt die erlaubte Erweiterung x (≤ want) zurück; weak: schon heute keine.
 */
function bankCap(s, a, want, loanOf) {
  if (!(want > 1)) return { x: 0, weak: false };
  const f = s.fund, b = f.bs;
  const nd0 = finDebt(a) - (a.bal.KASSE ?? 0), debt0 = finDebt(a);
  const score = (y) => { try { const l = loanOf(y); return scoreNotch(s, { ...f, bs: { ...b, nd: nd0 + y, debt: debt0 + l, cash: (a.bal.KASSE ?? 0) - (y - l) } }); } catch { return Infinity; } };
  if (!(score(0) < R.XS_BANK.n)) return { x: 0, weak: true };
  if (score(want) < R.XS_BANK.n) return { x: want, weak: false };
  let lo = 0, hi = want;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (score(mid) < R.XS_BANK.n) lo = mid; else hi = mid; }
  return { x: lo, weak: false };
}

/**
 * Börsengang (firm.fundForListing, Paket 6): Der Erlös bleibt als Reserve in der Kasse. Er bezahlt keine Erweiterungen und
 * tilgt keine Kredite; Bedarf aus Auslastung, Dividende, Rückkauf, Zukäufe und Projekte dürfen ihn nutzen.
 */
export function onIpo(F, pf, proceeds) {
  const a = pf?.acc;
  if (!a?.p6 || !(proceeds > 0) || !on6(F)) return;
  a.p6.res = Math.max(0, (a.p6.res ?? 0) + proceeds);
  a.p6.ipo = { day: F.g?.day ?? null, proceeds: Math.round(proceeds) };
}

/** Paket 7: freigebbare Anteile der Reserve aus dem Börsengang (Beschluss des Vorstands) */
export const RES_SHARES = [0.25, 0.5, 0.75, 1];
/**
 * Beschluss „Reserve freigeben“ (Spieleraktion firmRes, Paket 7): Der Vorstand gibt einen Teil (share) der Reserve aus dem
 * Börsengang frei. Der freigegebene Betrag ist danach gewöhnliche Kasse: Über der Mindestkasse bezahlt er im nächsten
 * Abschluss zuerst Erweiterungen (statt eines Investitionskredits) und tilgt Investitionskredite, Linie und Bankkredite
 * (treasury5, steer). Für den Rahmen der Erweiterung zählt die Reserve weiter als ausgegeben, solange sie nicht freigegeben
 * ist (Paket 6, Regel 4); Wachstum und Note sehen die Kasse wie bisher. Nicht umkehrbar. Gibt die Ansicht zurück.
 */
export function resRelease(F, p, o = {}) {
  const pf = F.founderFirm(p);
  const s = F.stockOf(pf);
  const a = pf?.acc;
  if (!plan5Of(F, pf, s) || !a?.p6 || !on6(F)) throw new Error('Die Reserve aus dem Börsengang gibt es erst mit der echten Buchhaltung (Stufe 5)');
  if (pf.status !== 'listed') throw new Error('Eine Reserve aus dem Börsengang gibt es erst nach dem Börsengang');
  const res = resOf(a);
  if (!(res >= 1)) throw new Error('Es liegt keine Reserve aus dem Börsengang in der Kasse');
  const share = Number(o.share);
  if (!RES_SHARES.includes(share)) throw new Error('Bitte einen Anteil der Reserve wählen (25, 50, 75 oder 100 %)');
  const x = share === 1 ? res : Math.round(res * share);
  const day = F.g.day ?? 0;
  a.p6.res = Math.max(0, res - x);
  if (a.p6.res < 1) a.p6.res = 0;
  a.p6.rel = { sum: Math.round((a.p6.rel?.sum ?? 0) + x), log: [{ day, x: Math.round(x), left: Math.round(a.p6.res) }, ...(a.p6.rel?.log ?? [])].slice(0, 6) };
  F.logDecision?.(pf, { kind: 'board', text: `Reserve aus dem Börsengang freigegeben: ${mioT(x)} (${Math.round(share * 100)} %)` });
  F.touch?.();
  return F.view(p);
}

// ====================================================================== Paket 7: Werthaltigkeitstest des Firmenwerts
/** Firmenwert ohne planmäßige Abschreibung (Übernahme bei der Gründung): Buchwert im Anlagenspiegel */
export const gwOf = (a) => (a?.anl ?? []).filter((x) => x.keep && x.konto === 'AV_IMM' && x.book > 0).reduce((t, x) => t + x.book, 0);
/** beizulegender Wert der Firma (Wert der Aktie mal Aktien, wie ihn der Markt sähe); null, wenn nicht berechenbar */
function fairOf(F, s) {
  try {
    const e = F.g?.econ;
    const v = e?.valueOf?.(s, e.ctx());
    return Number.isFinite(v) && v > 0 ? v * Math.max(0, s.shares ?? 0) : null;
  } catch { return null; }
}
/**
 * Paket 9: Nutzungswert der Firma (IAS 36, vereinfacht; docs/FIRMA-BUCHHALTUNG.md Abschnitt 24). Planung: der erwartete
 * bereinigte Jahresgewinn ohne den Aufschlag der eigenen Prognose (expE: Konsens geteilt durch 1 + Prognose-Abweichung),
 * gekürzt, wenn die letzten Berichte (ab zwei) die Erwartung um mehr als VIU_RULE.real verfehlt haben (Planung höchstens
 * 25 % über dem, was die Firma zuletzt im Verhältnis geliefert hat), fünf Planjahre mit dem Wachstum der Firma (begrenzt),
 * Endwert und Abzinsung zum üblichen KGV der Branche beim neutralen Zins (ohne Stimmung, Zinsausschläge und
 * Kursrauschen). Geplant wird der Gewinn nach Zinsen (Wert des Eigenkapitals wie die Bewertung des Spiels): Der Erlös des Börsengangs steckt schon im Konsens (firm.fundForListing hebt
 * ihn im Verhältnis des Erlöses), Kasse und Schulden zusätzlich zum Nennwert zu zählen, rechnete sie doppelt.
 * Liefert { v, E, Ecap } in €; v ist der Nutzungswert des Eigenkapitals (0 ohne positiven Gewinn).
 */
export function viuFirm(s) {
  const f = s?.fund, sh = Math.max(0, s?.shares ?? 0);
  if (!f || !(sh > 0) || !SECTORS[s.sector]) return { v: 0, E: 0, Ecap: null };
  let E = 4 * expE(s);
  // Trefferquote der letzten Berichte: berichteter Gewinn je Aktie gegen die Erwartung zum Bericht (je Aktie, daher vor und
  // nach dem Börsengang vergleichbar). Liegt sie unter 1 / (1 + real), sinkt die Planung im selben Verhältnis; bei
  // Verlusten wird sie 0 oder negativ (kein Nutzungswert).
  const qs = (f.quarters ?? []).slice(-4).filter((q) => Number.isFinite(q.eps) && Number.isFinite(q.est) && q.est > 0);
  const hit = qs.length >= 2 ? qs.reduce((t, q) => t + q.eps, 0) / qs.reduce((t, q) => t + q.est, 0) : null;
  const Ecap = hit === null ? null : E * hit * (1 + R.VIU_RULE.real);
  if (Ecap !== null) E = Math.min(E, Ecap);
  const g = Number.isFinite(f.g) ? f.g : 0;
  const gl = Math.min(0.045, Math.max(0, 0.3 * g + 0.021));   // langfristiges Wachstum wie fundamentals.valuationPe
  const v = R.viuOf({ E, g, pe: SECTORS[s.sector].pe * growthPrem(g), gl });
  return { v: Number.isFinite(v) ? v : 0, E, Ecap };
}
/**
 * Werthaltigkeitstest (im Abschluss, vor der Ergebnisverwendung; nur Spielerfirmen mit Paket 6 und einem Firmenwert aus
 * der Übernahme). Einmal je Geschäftsjahr zum Abschluss des vierten Quartals, außer der Reihe bei einem Anlass (R.WM_RULE:
 * zwei Verlustquartale in Folge oder der Wert der Firma 30 % unter dem Wert beim letzten Test). Verglichen wird der
 * Buchwert des Eigenkapitals (mit dem Firmenwert) mit dem erzielbaren Betrag: dem höheren aus dem Wert der Firma heute und
 * dem Mittel der Werte zu den letzten vier Abschlüssen (ein Geschäftsjahr; der erste Wert ist der Kaufpreis der
 * Übernahme). Liegt der erzielbare Betrag wesentlich darunter, wird der Firmenwert um die Lücke außerplanmäßig
 * abgeschrieben (höchstens auf null): Aufwand „Wertminderung Firmenwert“ ohne Zahlung, ohne Steuerwirkung, im berichteten
 * Ergebnis, nicht im bereinigten. Eine Zuschreibung gibt es nicht. Wert der Aktie, Konsens und Note ändern sich dadurch
 * nicht: Das übliche KBV (Buchwert als Anker der Bewertung) wird so nachgeführt, dass Buchwert mal KBV gleich bleibt.
 * Das Eigenkapital bleibt mindestens beim erzielbaren Betrag (> 0), die Abschreibung löst also nie selbst eine Insolvenz aus.
 * Gibt den Betrag der Wertminderung zurück (0 ohne Test oder ohne Befund).
 */
function impair6(F, pf, s, q, day) {
  const a = pf.acc, p6 = a.p6;
  if (!p6 || !on6(F) || F.cfg?.firmAccWm === false) return 0;
  const gw = gwOf(a);
  const wt = (p6.wt ??= { v: [Math.round(a.open?.takeover ? a.open.eq ?? equity(a) : equity(a))], loss: 0, last: null });
  const fv = fairOf(F, s);
  const ebt = guvOf(a.q.rows).ebt;
  wt.loss = ebt < 0 ? (wt.loss ?? 0) + 1 : 0;
  if (!(fv > 0)) return 0;
  const ref = wt.last?.fv ?? wt.v[0];
  const annual = /^Q4\b/.test(String(q?.label ?? ''));
  const why = annual ? 'jahr' : wt.loss >= R.WM_RULE.lossQ ? 'verluste' : ref > 0 && fv < (1 - R.WM_RULE.drop) * ref ? 'wert' : wt.hold ? 'folge' : null;
  wt.v = [...(wt.v ?? []), Math.round(fv)].slice(-R.WM_RULE.n);
  if (!(gw > 0)) { wt.hold = false; return 0; }
  const book = equity(a);
  const avg = wt.v.reduce((t, x) => t + x, 0) / wt.v.length;
  // Paket 9: erzielbarer Betrag = höherer Wert aus beizulegendem Wert (heute bzw. Mittel eines Jahres) und Nutzungswert
  // (höchstens VIU_RULE.mkt × Wert heute). Zu jedem Abschluss gerechnet: „dauernd“ ist eine Lücke erst, wenn sie schon zum
  // vorigen Abschluss bestand (WM_RULE.keep Abschlüsse in Folge) – außer nach Verlustquartalen oder einem Einbruch des Werts
  const vi = F.cfg?.firmAccViu === false ? null : viuFirm(s), viu = Math.min(vi?.v ?? 0, R.VIU_RULE.mkt * fv);
  const rec = Math.max(fv, avg, viu);
  const low = R.impairOf({ book, rec, gw }) > 0;
  wt.low = low ? (wt.low ?? 0) + 1 : 0;
  wt.h = [...(wt.h ?? []), { day, fv: Math.round(fv), avg: Math.round(avg), viu: Math.round(viu), book: Math.round(book) }].slice(-R.WM_RULE.n);
  if (!why) return 0;
  // zum Jahresabschluss erst nach WM_RULE.keep Abschlüssen in Folge; eine neue Lücke wird zum nächsten Abschluss nachgeprüft
  const hold = low && (why === 'jahr' || why === 'folge') && wt.low < R.WM_RULE.keep;
  wt.hold = hold;
  const x = hold ? 0 : R.impairOf({ book, rec, gw });
  wt.last = { day, label: q?.label ?? null, why, fv: Math.round(fv), avg: Math.round(avg), viu: Math.round(viu), book: Math.round(book), wm: Math.round(x), ...(hold ? { hold: true } : {}),
    ...(vi ? { viu0: Math.round(vi.v), E: Math.round(vi.E), cap: vi.Ecap === null ? null : Math.round(vi.Ecap) } : {}) };
  if (wt.loss >= R.WM_RULE.lossQ) wt.loss = 0;   // ein Anlass, ein Test
  if (!(x > 1)) return 0;
  // Firmenwert anteilig je Posten mindern (Anschaffungskosten bleiben stehen, die Wertminderung wird je Posten vermerkt)
  let left = x;
  const list = a.anl.filter((y) => y.keep && y.konto === 'AV_IMM' && y.book > 0);
  list.forEach((y, i) => { const part = i === list.length - 1 ? left : (x * y.book) / gw; const d = Math.min(y.book, part); y.book -= d; y.wm = (y.wm ?? 0) + d; left -= d; });
  a.anl = a.anl.filter((y) => y.book > 1e-6 || y.konto !== 'AV_IMM' || !y.keep);
  post(a, { why: 'wertminderung', kind: 'einmal', day, text: `Wertminderung Firmenwert (Werthaltigkeitstest ${q?.label ?? ''})`.trim(), lines: [['WM', x], ['AV_IMM', -x]] });
  a.q.wm = (a.q.wm ?? 0) + x;
  // Ertragskraft für die Note (credit.js) wie vor der Wertminderung; das KBV führt close4 nach (pbRefWm)
  const b = s.fund?.bs;
  if (b) b.wmAdd = (b.wmAdd ?? 0) + x;
  // Paket 10: im Anteilswert einer nicht notierten Firma über WM_SOFT.q Abschlüsse verteilt (softStake)
  if (pf.status !== 'listed' && F.cfg?.firmAccWmSoft !== false) p6.soft = [...(p6.soft ?? []), { x: Math.round(x), n: 0, day }];
  const WMT = TXT_WM[why];
  p6.wm = { sum: Math.round((p6.wm?.sum ?? 0) + x), hist: [{ day, label: q?.label ?? null, why, x: Math.round(x), book: Math.round(book), rec: Math.round(rec), gw: Math.round(gw) }, ...(p6.wm?.hist ?? [])].slice(0, 6) };
  const mioX = mioT(x);
  F.tell?.(pf, `Wertminderung Firmenwert: ${pf.name}`, `Werthaltigkeitstest ${WMT}: Der erzielbare Betrag (${mioT(rec)}) liegt unter dem Buchwert des Eigenkapitals (${mioT(book)}). Der Geschäfts- oder Firmenwert aus der Übernahme wird außerplanmäßig um ${mioX} abgeschrieben. Die Buchung kostet kein Geld und mindert keine Steuern; sie steht im berichteten Ergebnis, nicht im bereinigten. Eine spätere Zuschreibung gibt es nicht.`);
  if (pf.status === 'listed') F.g?.chronicle?.add?.(pf.symbol, { kind: 'corporate', title: `Wertminderung des Firmenwerts um ${mioX}`, text: `${pf.name} schreibt den Geschäfts- oder Firmenwert aus der Übernahme außerplanmäßig ab (Werthaltigkeitstest ${WMT}). Die Buchung kostet kein Geld.` });
  return x;
}
/**
 * Wert der Aktie unverändert lassen (am Ende des Abschlusses, nach der Dividende): Der Buchwert ist mit begrenztem Gewicht
 * Anker der Bewertung (fundamentals.bookAnchor, Buchwert mal übliches KBV) – das KBV steigt im Verhältnis der Wertminderung.
 */
function pbRefWm(pf, s, x) {
  const b = s.fund?.bs, eq1 = equity(pf.acc) - clearNet(pf.acc);
  if (b && b.pbRef > 0 && eq1 > 0) b.pbRef *= (eq1 + x) / eq1;
}
/** Paket 10: ein Abschluss weiter; ganz durchgereichte Wertminderungen fallen aus der Liste */
function ageSoft(p6) {
  const list = (p6.soft ?? []).map((y) => ({ ...y, n: (y.n ?? 0) + 1 })).filter((y) => y.n < R.WM_SOFT.q);
  if (list.length) p6.soft = list; else delete p6.soft;
}
/**
 * Paket 10 (Abschnitt 25): Anteilswert einer nicht notierten Spielerfirma. Der Beteiligungswert ist der Buchwert je Aktie;
 * eine Wertminderung des Firmenwerts (ohne Zahlung) senkt ihn nicht auf einen Schlag, sondern je Quartalsabschluss um
 * ein Achtel (R.WM_SOFT), höchstens bis zum Buchwert vor der Wertminderung (bs.wmAdd). Notierte Firmen (Kurs) und
 * Firmen ohne Wertminderung: add 0. Liefert { book, add, value, left, q, list } in € (Firmenmaßstab) oder null.
 */
export function softStake(F, pf, s = F?.stockOf?.(pf)) {
  const p6 = pf?.acc?.p6;
  if (!p6?.soft?.length || pf.status === 'listed' || pf.status === 'closed' || F?.cfg?.firmAccWmSoft === false) return null;
  const b = s?.fund?.bs;
  if (!b) return null;
  const book = Math.max(0, b.eq ?? 0);
  const add = Math.max(0, Math.min(R.softOf(p6.soft), Math.max(0, b.wmAdd ?? 0)));
  if (!(add > 0) || !(book > 0)) return null;
  const left = Math.max(...p6.soft.map((y) => R.WM_SOFT.q - (y.n ?? 0)));
  return { book, add, value: book + add, left, q: R.WM_SOFT.q, list: p6.soft.map((y) => ({ x: y.x, n: y.n, day: y.day ?? null, rest: Math.round(y.x * Math.max(0, 1 - y.n / R.WM_SOFT.q)) })) };
}
/** Anlass des Werthaltigkeitstests in Worten */
const TXT_WM = { jahr: 'zum Jahresabschluss', verluste: 'nach Verlustquartalen in Folge', wert: 'nach einem starken Rückgang des Werts', folge: 'zum Folgeabschluss (die Lücke bestand schon zum Jahresabschluss)' };

/** Abschluss auf Stufe 5 (aus close4, nach dem Quartalsbericht): offenes Ergebnis zurücksetzen, Wachstum aus Investitionen */
function close5(F, pf, s, rep, q) {
  const a = pf.acc, p5 = a.p5;
  p5.open = 0;
  const inv = p5.qInv?.inv ?? 0, x = p5.qInv?.x ?? 0;
  // Erweiterungskapital: verliert 1/XS_LIFE je Quartal, wächst um die gebaute Erweiterung
  p5.xs = Math.max(0, (p5.xs ?? 0) * (1 - 1 / R.XS_LIFE) + x);
  const e = ebitdaYr(s.fund.bs);
  // Wachstum aus dem Teil der gebauten Erweiterungen, den Nettoschulden tragen (Abschnitt 19): was einbehaltener Gewinn
  // bezahlt, wirkt schon über den Hebel Dividende (PAYOUT_BOOST)
  // Paket 6: die Reserve aus dem Börsengang zählt wie jede Kasse (Nettoschulden): ungenutzte Kasse trägt kein Wachstum
  // (zählte sie als Schuld, sähe die Note die Kasse und das Wachstum zugleich den Hebel – firmsim: Vorteil für hohen Hebel)
  const nd = Math.max(0, effNdOf(a, s.fund.bs));
  p5.xsD = Math.min(p5.xs, nd);
  const gT = e > 0 ? R.giOf(p5.xsD / e) : (p5.gI ?? 0);
  p5.gI = (p5.gI ?? 0) + (gT - (p5.gI ?? 0)) * R.GI_STEP;
  const L = liqOf(a, perOf(F, pf, s));
  const ford = Math.max(0, a.bal.UV_FORD ?? 0), lul = Math.max(0, -(a.bal.VB_LUL ?? 0));
  const U = Math.max(1, rep.guv?.ERL ?? 0), Cm = Math.max(1, (rep.guv?.MAT ?? 0) + (rep.guv?.ENER ?? 0) + (rep.guv?.LOG ?? 0));
  const h = { label: q?.label ?? null, need: p5.qInv?.need ?? 0, exp: p5.qInv?.exp ?? 0, inv: Math.round(inv), x: Math.round(x), loan: p5.qInv?.loan ?? 0, free: p5.qInv?.free ?? 0, weak: !!p5.qInv?.weak, nd: Math.round(nd), xs: Math.round(p5.xs), k: e > 0 ? Math.round((p5.xs / e) * 100) / 100 : null, kD: e > 0 ? Math.round((p5.xsD / e) * 100) / 100 : null, gT: Math.round(gT * 1e4) / 1e4, gI: Math.round(p5.gI * 1e4) / 1e4, dso: Math.round((ford / U) * 910) / 10, dpo: Math.round((lul / Cm) * 910) / 10, coll: Math.round(p5.q?.coll ?? 0), pay: Math.round(p5.q?.pay ?? 0), reserve: Math.round(L.reserve), gap: Math.round(L.gap) };
  p5.hist = [h, ...(p5.hist ?? [])].slice(0, 4);
  p5.q = { coll: 0, pay: 0 };
  rep.s5 = h;
}

/** Antworten auf eine Liquiditätslücke (mit Kosten und Sperrgrund) */
export function liqOptions(F, pf, s = F.stockOf(pf)) {
  const a = pf.acc, b = s?.fund?.bs, L = liqOf(a);
  const e = Math.max(0, (b?.ebitdaQ ?? []).reduce((t, x) => t + x, 0));
  const lev = e > 0 ? effNdOf(a, b) / e : Infinity, n = s?.fund?.cr?.n ?? 8;
  const av = Math.max(0, a.bal.AV_SACH ?? 0), sell = R.LIQ.sellK * av;
  const fmt = (x) => (Number.isFinite(x) ? (Math.round(x * 10) / 10).toLocaleString('de-DE') : 'ohne EBITDA');
  const o = [
    { id: 'umschulden', label: 'Umschulden', cost: Math.round(R.LIQ.fee * L.gap), text: 'Die Bank wandelt die Überziehung in einen Laufzeitkredit – nur wenn Verschuldung und Note es zulassen', off: !(L.gap > 1) ? 'Keine Überziehung' : lev > R.LIQ.levMax ? `Verschuldung ${fmt(lev)}-faches EBITDA (höchstens ${R.LIQ.levMax})` : n >= R.LIQ.nMax ? 'Note zu schwach' : null },
    { id: 'anlagen', label: 'Anlagen verkaufen', cost: Math.round(R.LIQ.sellDisc * Math.min(sell, L.gap / (1 - R.LIQ.sellDisc))), text: `Notverkauf von Sachanlagen (höchstens ${Math.round(R.LIQ.sellK * 100)} %, ${Math.round(R.LIQ.sellDisc * 100)} % Abschlag) – weniger Kapazität`, off: !(sell > 1) ? 'Keine Sachanlagen' : null },
  ];
  if (pf.status === 'listed') o.push({ id: 'kapital', label: 'Kapitalerhöhung', cost: 0, text: 'Neue Aktien mit Abschlag – verwässert die Gründer, bringt Geld in die Kasse', off: null });
  return o;
}
/** Antwort ausführen (Spieleraktion firmLiq bzw. Autopilot zur Frist) */
function liqDo(F, pf, s, id) {
  const a = pf.acc, day = F.g.day ?? null, L = liqOf(a);
  const opt = liqOptions(F, pf, s).find((x) => x.id === id);
  if (!opt) throw new Error('Bitte eine Antwort wählen');
  if (opt.off) throw new Error(opt.off);
  const listed = pf.status === 'listed';
  if (id === 'umschulden') {
    // Laufzeitkredit über Überziehung und Gebühr: erst die Gebühr (zieht die Linie), dann die ganze Überziehung umwandeln
    const fee = R.LIQ.fee * L.gap;
    if (fee > 0) { post(a, { why: 'zinsen', kind: 'einmal', cf: 'lfd', day, text: 'Gebühr der Umschuldung', lines: [['SBA', fee], ['KASSE', -fee]], valNfp: listed ? -fee : 0 }); keepCash(a, day); }
    const x = liqOf(a).gap;
    post(a, { why: 'treasury', kind: 'fin', cf: 'fin', day, text: 'Umschuldung: Überziehung der Kreditlinie in einen Laufzeitkredit', lines: [['FK_RCF', x], ['FK_BANK', -x]] });
  } else if (id === 'anlagen') {
    const av = Math.max(0, a.bal.AV_SACH ?? 0);
    const amt = Math.min(R.LIQ.sellK * av, L.gap / (1 - R.LIQ.sellDisc));
    const got = sellAv(a, amt, { why: 'investition', day, text: 'Notverkauf von Sachanlagen (Liquidität)' });
    const disc = R.LIQ.sellDisc * got;
    if (disc > 0) post(a, { why: 'investition', kind: 'einmal', cf: 'inv', day, text: 'Abschlag beim Notverkauf', lines: [['AFA', disc], ['KASSE', -disc]], valNfp: listed ? -disc : 0 });
    // weniger Anlagen: Abschreibungen sinken, die Kapazität mit ihnen (Abgleich gleicht über die Menge aus)
  } else if (id === 'kapital') {
    F.g.econ.revalue(() => F.capIncrease(pf, s));
    F.g.credit?.review?.(s, 'Kapitalerhöhung');
  }
  keepCash(a, day);
  cureGap(a, day);
  const lq = a.p5.liq;
  lq.log = [{ day, what: `${opt.label}${opt.cost ? ` (${Math.round(opt.cost / 1e5) / 10} Mio. €)` : ''}` }, ...(lq.log ?? [])].slice(0, 6);
  F.logDecision?.(pf, { kind: 'bank', text: `Liquidität: ${opt.label}` });
  mirror(pf, s);
  return opt;
}
/** Spieleraktion firmLiq: Antwort auf eine Liquiditätslücke */
export function liqRespond(F, p, o = {}) {
  const pf = F.founderFirm(p);
  const s = F.stockOf(pf);
  if (!plan5Of(F, pf, s)) throw new Error('Liquidität mit Frist gibt es erst mit der echten Buchhaltung (Stufe 5)');
  if (!pf.acc.p5.liq?.case) throw new Error('Gerade droht keine Zahlungsunfähigkeit');
  liqDo(F, pf, s, String(o.option ?? ''));
  liq5(F, pf, s, { quiet: true });
  F.touch?.();
  return F.view(p);
}
const mioT = (x) => `${(Math.round(x / 1e5) / 10).toLocaleString('de-DE')} Mio. €`;
/**
 * Liquidität prüfen (täglich nach der Tagesbuchung): Lage ok, knapp (Warnung einmal je Quartal) oder Lücke
 * (Überziehung der Kreditlinie). Bei einer Lücke: Überziehungszins, Fall mit Frist und Nachricht; zur Frist einmal
 * Verlängerung, wenn die Lücke mindestens halbiert ist, sonst prüft die Bank die Umschuldung – lehnt sie ab und reicht
 * auch kein Notverkauf, ist die Firma zahlungsunfähig (Insolvenz über firmrisk.js im nächsten Tagestakt).
 */
export function liq5(F, pf, s = F.stockOf(pf), { quiet = false } = {}) {
  if (!plan5Of(F, pf, s)) return null;
  const a = pf.acc, p5 = a.p5, day = F.g.day ?? 0, per = perOf(F, pf, s);
  const lq = (p5.liq ??= { state: 'ok', case: null, warnQ: null, n: 0, log: [] });
  try {
    let L = liqOf(a, per);
    if (L.gap > 1 && !quiet && lq.at !== day) {
      const fee = (L.gap * R.LIQ.pen) / 4 / per;
      post(a, { why: 'zinsen', kind: 'abw', cf: 'lfd', day, text: 'Überziehungszins (Kreditlinie überzogen)', lines: [['FIN_A', fee], ['KASSE', -fee]], valNfp: pf.status === 'listed' ? -fee : 0, quiet: true });
      keepCash(a, day);
      L = liqOf(a, per);
    }
    const st = L.gap > 1 ? 'luecke' : L.reserve < R.LIQ.warnK * L.costQ ? 'knapp' : 'ok';
    if (st === 'luecke') {
      if (!lq.case) {
        lq.case = { day, due: day + R.LIQ.grace, gap0: Math.round(L.gap), ext: false };
        lq.n = (lq.n ?? 0) + 1;
        lq.log = [{ day, what: `Kreditlinie um ${mioT(L.gap)} überzogen – Frist bis Handelstag ${lq.case.due}` }, ...(lq.log ?? [])].slice(0, 6);
        F.logDecision?.(pf, { kind: 'bank', text: `Zahlungsunfähigkeit droht: Kreditlinie um ${mioT(L.gap)} überzogen, Frist bis Handelstag ${lq.case.due}` });
        F.tell?.(pf, `Zahlungsunfähigkeit droht: ${pf.name} hat die Kreditlinie überzogen`, `Die Kasse reicht nicht mehr: Die Kreditlinie (${mioT(L.max)}) ist um ${mioT(L.gap)} überzogen. Die Bank duldet das bis Handelstag ${lq.case.due} gegen ${Math.round(R.LIQ.pen * 100)} % Überziehungszins. Bis dahin: umschulden (Laufzeitkredit, wenn Verschuldung und Note es zulassen), Anlagen verkaufen${pf.status === 'listed' ? ', Kapitalerhöhung' : ' oder Geld nachschießen'} – Finanzen, Reiter „Kasse & Finanzierung“, Abschnitt „Liquidität“. Ist die Lücke zur Frist nicht geschlossen und lehnt die Bank die Umschuldung ab, ist die Firma zahlungsunfähig.`);
      } else if (day >= lq.case.due) {
        if (!lq.case.ext && L.gap <= 0.5 * lq.case.gap0) {
          lq.case.due = day + R.LIQ.ext; lq.case.ext = true;
          lq.log = [{ day, what: `Frist bis Handelstag ${lq.case.due} verlängert (Lücke mehr als halbiert)` }, ...(lq.log ?? [])].slice(0, 6);
          F.tell?.(pf, `Bank verlängert die Frist für ${pf.name}`, `Die Lücke ist auf ${mioT(L.gap)} geschrumpft. Die Bank wartet einmal bis Handelstag ${lq.case.due}.`);
        } else {
          // Frist abgelaufen: die Bank prüft die Umschuldung, sonst Notverkauf; bleibt eine Lücke, ist die Firma zahlungsunfähig
          const opts = liqOptions(F, pf, s);
          for (const id of ['umschulden', 'anlagen']) {
            if (liqOf(a, per).gap <= 1) break;
            if (!opts.find((x) => x.id === id && !x.off)) continue;
            try { liqDo(F, pf, s, id); } catch { /* Sperre greift */ }
          }
          const left = liqOf(a, per).gap;
          if (left > 1) {
            lq.case.dead = day;
            const why = `Zahlungsunfähig: Kreditlinie um ${mioT(left)} überzogen, Frist verstrichen, Umschuldung abgelehnt`;
            lq.log = [{ day, what: why }, ...(lq.log ?? [])].slice(0, 6);
            F.liqInsolvent?.(pf, why);
          } else {
            F.tell?.(pf, `Frist verstrichen: Die Bank hat für ${pf.name} gehandelt`, `Die Überziehung ist geschlossen (${(lq.log ?? []).slice(0, 2).map((x) => x.what).join('; ')}). Die Kosten stehen als Einmaleffekte im Quartal.`);
            lq.case = null;
            L = liqOf(a, per);
          }
        }
      }
    } else if (lq.case && !lq.case.dead) {
      lq.log = [{ day, what: 'Überziehung zurückgeführt – Liquidität gesichert' }, ...(lq.log ?? [])].slice(0, 6);
      if (!quiet) F.tell?.(pf, `Liquidität gesichert: ${pf.name}`, 'Die Überziehung der Kreditlinie ist zurückgeführt; die Frist entfällt.');
      lq.case = null;
    }
    if (st === 'knapp' && lq.warnQ !== (pf.reports ?? 0) && !quiet) {
      lq.warnQ = pf.reports ?? 0;
      F.tell?.(pf, `Liquidität knapp: ${pf.name}`, `Kasse und freie Kreditlinie (${mioT(L.reserve)}) reichen nur noch für etwa ${Math.max(0, Math.round(L.days ?? 0))} Handelstage Kosten. Wird die Kreditlinie überzogen, droht nach einer Frist die Zahlungsunfähigkeit. Gegensteuern: weniger investieren (Verschuldungsziel), Dividende senken, Geld nachschießen bzw. Kapitalerhöhung.`);
    }
    lq.state = L.gap > 1 ? 'luecke' : st === 'luecke' ? 'ok' : st; lq.at = day;
    lq.now = { reserve: Math.round(L.reserve), gap: Math.round(L.gap), days: L.days === null ? null : Math.round(L.days), max: Math.round(L.max), rcf: Math.round(L.rcf) };
    mirror(pf, s);
    return lq;
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/liquiditaet]', pf.id, e.message); return null; }
}

/** Kreditrahmen für Zukäufe (firmbuy.js): freie Kasse plus Kreditrahmen bis zum Verschuldungsziel (nur Stufe 5) */
export function creditRoom(F, pf, s = F.stockOf(pf)) {
  if (!plan5Of(F, pf, s)) return 0;
  const a = pf.acc, b = s.fund.bs;
  const e = Math.max(0, (b.ebitdaQ ?? []).reduce((t, x) => t + x, 0));
  const lev = Math.max(M.DEBT.mittel.levT, b.levT ?? 0);
  return Math.max(0, lev * e - effNdOf(a, b));
}

/** Liquidität für die Anzeige (Karte „Liquidität“, Reiter Geld) */
function liqView(F, pf, s) {
  if (!plan5Of(F, pf, s)) return null;
  const a = pf.acc, p5 = a.p5, lq = p5.liq ?? {}, per = perOf(F, pf, s), L = liqOf(a, per);
  const p = R.planGuv(a.drv);
  const ford = Math.max(0, a.bal.UV_FORD ?? 0), lul = Math.max(0, -(a.bal.VB_LUL ?? 0));
  const Cm = Math.max(1, p.MAT + p.ENER + p.LOG);
  return {
    state: L.gap > 1 ? 'luecke' : L.reserve < R.LIQ.warnK * L.costQ ? 'knapp' : 'ok',
    cash: Math.round(L.cash), rcf: Math.round(L.rcf), max: Math.round(L.max), gap: Math.round(L.gap), reserve: Math.round(L.reserve), days: L.days === null ? null : Math.round(L.days), warnDays: Math.round(R.LIQ.warnK * per),
    ford: Math.round(ford), lul: Math.round(lul), dso: Math.round((ford / Math.max(1, p.U)) * 91), dpo: Math.round((lul / Cm) * 91), T: { ford: Math.round(p5.T?.ford ?? 0), lul: Math.round(p5.T?.lul ?? 0) },
    coll: Math.round(p5.q?.coll ?? 0), pay: Math.round(p5.q?.pay ?? 0),
    case: lq.case ? { ...lq.case, left: lq.case.due - (F.g.day ?? 0), options: liqOptions(F, pf, s) } : null, log: lq.log ?? [], n: lq.n ?? 0,
    pen: R.LIQ.pen, grace: R.LIQ.grace, ext: R.LIQ.ext,
    gI: Math.round((p5.gI ?? 0) * 1e4) / 1e4, xs: Math.round(p5.xs ?? 0), k: ebitdaYr(s.fund.bs) > 0 ? Math.round(((p5.xs ?? 0) / ebitdaYr(s.fund.bs)) * 100) / 100 : null, xsD: Number.isFinite(p5.xsD) ? Math.round(p5.xsD) : null, kD: Number.isFinite(p5.xsD) && ebitdaYr(s.fund.bs) > 0 ? Math.round((p5.xsD / ebitdaYr(s.fund.bs)) * 100) / 100 : null, inv: p5.qInv ?? null, hist: p5.hist ?? [], debtBoost: R.giOf(Math.min(Math.max(0, M.DEBT[pf.levers?.debt]?.levT ?? 0), R.XS_BANK.lev)),
    p6: a.p6 ? p6View(F, a) : null,
  };
}
/**
 * Paket 6: Größenordnungen gegen die Bänder der Branche (accrules.BRANCH): Sachanlagen, Abschreibungen und Investitionen
 * auf Sachanlagen, Personal und Energie je Umsatz, Eigenkapitalquote, Kasse in Tagen der Kosten. Grundlage sind die
 * letzten bis zu vier Quartalsberichte (aufs Jahr gerechnet), vor dem ersten Bericht der Plan.
 */
export function magOf(a) {
  if (!a?.p6) return null;
  const br = R.BRANCH[a.p6.sector] ?? R.BRANCH.industry, hs = (a.hist ?? []).slice(-4), bl = balance(a);
  const k = hs.length ? 4 / hs.length : 4, sum = (f) => hs.reduce((t, h) => t + (Number(f(h)) || 0), 0) * k;
  const p = a.drv ? R.planGuv(a.drv) : null;
  const U = hs.length ? sum((h) => h.guv?.ERL) : (p?.U ?? 0) * 4;
  if (!(U > 0)) return null;
  const C = hs.length ? sum((h) => (h.guv?.ERL ?? 0) - (h.guv?.ebitda ?? 0)) : ((p?.U ?? 0) - (p?.ebitda ?? 0)) * 4;
  const pick = (f, g) => (hs.length ? sum(f) : g);
  const cash = Math.max(0, bl.items.KASSE ?? 0);
  const rows = [
    ['avK', 'Sachanlagen je Umsatz', Math.max(0, bl.items.AV_SACH ?? 0) / U, br.avK],
    ['capexK', 'Investitionen in Sachanlagen je Umsatz', pick((h) => h.capS, null) / U, br.capexK],
    ['persK', 'Personal je Umsatz', pick((h) => h.guv?.PERS, (p?.PERS ?? 0) * 4) / U, br.persK],
    ['energyK', 'Energie je Umsatz', pick((h) => h.guv?.ENER, (p?.ENER ?? 0) * 4) / U, br.energyK],
    ['eqK', 'Eigenkapitalquote', bl.aktiva > 0 ? bl.eq / bl.aktiva : null, br.eqK],
  ].map(([id, label, x, b]) => {
    const v = Number.isFinite(x) && (hs.length || id !== 'capexK') ? x : null;
    return { id, label, v: v === null ? null : Math.round(v * 1000) / 1000, lo: b?.[0] ?? null, hi: b?.[1] ?? null, band: v === null ? null : R.bandOf(a.p6.sector, id, v) };
  });
  return { rows, U: Math.round(U), cashDays: C > 0 ? Math.round((cash / C) * 365) : null, cashMin: br.cashMin, from: hs.length ? hs.length : 0 };
}
/** Paket 6: Teil einer Ausschüttung von amount €, den die Kreditlinie tragen müsste (Kasse über der Mindestkasse reicht nicht) */
export function divRcfOf(pf, amount) {
  const a = pf?.acc;
  if (!a?.p6 || !(amount > 0)) return 0;
  const due = Math.max(0, -(a.bal.VB_DIV ?? 0));
  return Math.max(0, Math.round(amount + due - Math.max(0, (a.bal.KASSE ?? 0) - minCashOf(a))));
}
/** Paket 6 für die Karte Liquidität: Mindestkasse der Branche, Reserve aus dem Börsengang, Dividende aus der Kreditlinie */
function p6View(F, a) {
  const p6 = a.p6, minCash = minCashOf(a), cash = Math.max(0, a.bal.KASSE ?? 0), res = resOf(a);
  const due = Math.max(0, -(a.bal.VB_DIV ?? 0)), free = Math.max(0, cash - minCash);
  const last = p6.divRcf && (F.g.day ?? 0) - (p6.divRcf.day ?? 0) <= 130 ? p6.divRcf : null;
  return {
    minCash: Math.round(minCash), minDays: R.BRANCH[p6.sector]?.cashMin ?? null, res: Math.round(res),
    over: Math.round(cash - minCash - res), ipo: p6.ipo ?? null,
    div: due > 0 ? { due: Math.round(due), rcf: Math.round(Math.max(0, due - free)) } : null, divRcf: last,
    gw: Math.round(a.open?.gw ?? 0), takeover: !!a.open?.takeover,
    rel: p6.rel ? { sum: Math.round(p6.rel.sum ?? 0), log: (p6.rel.log ?? []).map((x) => ({ day: x.day, x: Math.round(x.x), left: Math.round(x.left) })) } : null,
    relShares: RES_SHARES, canRel: on6(F) && res >= 1,
  };
}

/** Euro-Treiber für die Anzeige (Reiter Geld, Karte „Euro-Treiber“; nur Stufe 4) */
function drivers4(F, pf, s) {
  if (!plan4Of(F, pf, s)) return null;
  const a = pf.acc, drv = a.drv, p = R.planGuv(drv), d = Number.isFinite(drv.d) ? drv.d : 1;
  const rnd = (x) => Math.round(x * 100) / 100;
  const lines = Object.entries(drv.lines ?? {}).map(([id, l]) => {
    const Q = (l.Q ?? 0) * (id === 'base' ? d : 1);
    return { id, name: id === 'base' ? 'Stammgeschäft' : R.SEG[id] ?? (l.name || 'Produkt'), seg: !!R.SEG[id], Q: Math.round(Q), P: rnd(l.P ?? 0), kmat: rnd(l.kmat ?? 0), ken: rnd(l.ken ?? 0), klog: rnd(l.klog ?? 0), kpers: rnd(l.kpers ?? 0), U: Math.round(Q * (l.P ?? 0)), cm: Math.round(Q * R.unitCm(l)) };
  }).sort((x, y) => (x.id === 'base' ? -1 : y.id === 'base' ? 1 : y.U - x.U));
  const bill = {};
  for (const pr of pf.products ?? []) for (const b of pr.bill ?? []) bill[b.in] = (bill[b.in] ?? 0) + (b.share ?? 0) * (pr.DB ?? 0);
  const bt = Object.values(bill).reduce((t, x) => t + x, 0);
  const lev = Object.entries(drv.lev ?? {}).filter(([, v]) => Math.abs(v) >= 1).map(([k, v]) => ({ k, label: R.LEV[k]?.label ?? null, acc: R.levAcc(k, v), v: Math.round(v) })).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  const fix = {};
  for (const kk of ['STO', 'SBA', 'MKT', 'FUE', 'KAL']) if (drv.fix?.[kk]) fix[kk] = Math.round(drv.fix[kk]);
  const en = pf.acc.p4.en ?? { cost: 0, usd: 0 };
  return {
    d: Math.round(d * 1000) / 1000, idx: Math.round((drv.idx ?? 1) * 10000) / 10000, U: Math.round(p.U), ebitda: Math.round(p.ebitda),
    lines, bill: bt > 0 ? Object.entries(bill).map(([k, v]) => ({ k, label: INDICES[k]?.label ?? k, sh: Math.round((v / bt) * 1000) / 1000 })).sort((x, y) => y.sh - x.sh).slice(0, 6) : [],
    pers: { var: Math.round(p.PV ?? 0), keys: Math.round(drv.staff?.keys ?? 0), N: Math.round(((p.PV ?? 0) * 4) / Math.max(1, (drv.staff?.wage ?? 60_000) * (drv.staff?.regionK ?? 1))), wage: Math.round((drv.staff?.wage ?? 0) * (drv.staff?.regionK ?? 1)) },
    lev, fix, energy: { cost: Math.round(en.cost), usd: Math.round(en.usd) }, prodK: Math.round((a.p4.prodK ?? 1) * 1000) / 1000,
    seen: a.p4.seen ?? {}, labels: LEV_LABEL, b4: b4View(F, pf, s, p),
  };
}
/** Stufe 4b für die Anzeige: Vorräte (Bestand, Ziel, Zugang und Abgang), Preis und Auslastung, Anlaufkurve, Partner */
function b4View(F, pf, s, p) {
  if (!plan4bOf(F, pf, s)) return null;
  const a = pf.acc, b = a.p4.b, drv = a.drv, l = drv.lines?.base, d = Number.isFinite(drv.d) ? drv.d : 1;
  const per = perOf(F, pf, s);
  const use = Math.max(0, p.MAT) / Math.max(1, per);
  const stock = Math.max(0, a.bal.UV_VOR ?? 0);
  return {
    inv: { stock: Math.round(stock), T: Math.round(invTarget(pf, b)), in: Math.round(b.q?.in ?? 0), out: Math.round(b.q?.out ?? 0), mv: Math.round(b.mv ?? 0), days: use > 0 ? Math.round((stock / use) * 10) / 10 : null, mode: a.wcMode, hist: b.hist ?? [] },
    px: l?.Pref > 0 ? Math.round((l.P / l.Pref) * 1000) / 1000 : 1, util: Math.round((d / R.D_CAP) * 1000) / 1000, dMax: R.D_CAP, share: R.PQ_SHARE,
    ramp: { e: Math.round((b.ramp ?? []).reduce((t, r) => t + r.e, 0)), n: Math.max(0, ...(b.ramp ?? []).map((r) => r.n)) },
    b2b: Math.round(b2bVolOf(F, pf)),
  };
}

/** Karten „Bilanz“ und „Kapitalfluss“ im Reiter Geld (Gründergruppe): Aktiva und Passiva mit Vorquartal, Kapitalfluss */
export function view(F, pf, s = F.stockOf(pf)) {
  const a = pf?.acc;
  if (!a || !s?.fund?.bs || s.fund.bs.bank) return null;
  const led = ledgerOf(F, pf, s);
  const bl = balance(a);
  const prev = a.hist.at(-1) ?? null;
  const pv = prev?.bilanz?.items ?? null;
  const it = (k, items) => Math.round(items ? items[k] ?? 0 : 0);
  const AKT = [['AV_SACH', 'Sachanlagen'], ['AV_IMM', 'Geschäftswert und Patente'], ['AV_FIN', 'Beteiligungen'], ['UV_VOR', 'Vorräte'], ['UV_FORD', 'Forderungen'], ['UV_SONST', 'Sonstiges Umlaufvermögen'], ['KASSE', 'Bank und Kasse']];
  const PAS = [['EK', 'Eigenkapital'], ['RST', 'Rückstellungen'], ['FK_BANK', 'Bankkredite'], ['FK_RCF', 'Kreditlinie'], ['FK_ANL', 'Firmenanleihen'], ['FK_INV', 'Investitionskredite'], ['VB_LUL', 'Lieferanten'], ['VB_SONST', 'Steuern und Sonstiges'], ['VB_DIV', 'Erklärte Dividende']];
  const eqPrev = prev ? Math.round(prev.bilanz?.EK ?? 0) : null;
  const row = ([k, label]) => {
    const now = k === 'EK' ? Math.round(bl.eq) : it(k, bl.items);
    const was = prev ? (k === 'EK' ? eqPrev : it(k, pv)) : null;
    return { k, label, now, prev: was };
  };
  const keep = (r) => r.now || r.prev;
  const kf = cashFlow(a);
  const last = prev?.kf ?? null;
  return {
    stage: stage(F), ledger: led, day: F.g.day, label: prev?.label ?? null,
    aktiva: AKT.map(row).filter(keep), passiva: PAS.map(row).filter(keep),
    sum: { aktiva: Math.round(bl.aktiva), passiva: Math.round(bl.passiva), prevAktiva: prev ? Math.round(prev.bilanz.aktiva) : null, prevPassiva: prev ? Math.round(prev.bilanz.passiva) : null },
    anl: a.anl.filter((x) => x.book > 0).slice(0, 8).map((x) => ({ what: x.what, book: Math.round(x.book), left: x.left ?? x.life, life: x.life, ...(x.keep ? { keep: true } : {}), ...(x.wm > 0 ? { wm: Math.round(x.wm) } : {}) })),
    wm: wmView(F, a, pf, s),
    kf: {
      now: { lfd: Math.round(kf.direct.lfd), inv: Math.round(kf.direct.inv), fin: Math.round(kf.direct.fin), from: Math.round(a.q.bal0.KASSE ?? 0), to: Math.round(a.bal.KASSE ?? 0) },
      last: last ? { label: prev.label, lfd: Math.round(last.direct.lfd ?? 0), inv: Math.round(last.direct.inv ?? 0), fin: Math.round(last.direct.fin ?? 0), from: Math.round(prev.kasse?.from ?? 0), to: Math.round(prev.kasse?.to ?? 0), rows: cashRows(prev.bridge?.kasse) } : null,
    },
    br: led && s.fund.bs.br ? { cash: Math.round(s.fund.bs.br.cash ?? 0), debt: Math.round(s.fund.bs.br.debt ?? 0) } : null,
    nfpBr: led ? Math.round(s.fund.bs.nfpBr ?? 0) : 0,
    guv: guvView(F, pf, s),
    drivers: drivers4(F, pf, s),
    liq: liqView(F, pf, s),
    mag: magOf(a),
  };
}
/** Paket 7: Werthaltigkeitstest für die Karte „Bilanz“ (Firmenwert, letzter Test, Wertminderungen) */
function wmView(F, a, pf, s) {
  if (!a?.p6) return null;
  const soft = softStake(F, pf, s);
  const gw = gwOf(a), wt = a.p6.wt ?? null, wm = a.p6.wm ?? null;
  if (!(gw > 0) && !wm) return null;
  return { gw: Math.round(gw), last: wt?.last ?? null, sum: wm?.sum ?? 0, hist: wm?.hist ?? [], mat: R.WM_RULE.mat, lossQ: R.WM_RULE.lossQ, drop: R.WM_RULE.drop, n: R.WM_RULE.n, keep: R.WM_RULE.keep ?? 1,
    viu: F.cfg?.firmAccViu === false ? null : { years: R.VIU_RULE.years, real: R.VIU_RULE.real, mkt: R.VIU_RULE.mkt },
    soft: soft ? softPub(soft, s) : null, softQ: R.WM_SOFT.q, listed: pf?.status === 'listed' };
}
/** Paket 10: Anteilswert mit verteilter Wertminderung für die Anzeige (gerundet; je Aktie mit den Aktien der Firma) */
export function softPub(x, s) {
  const sh = Math.max(1, s?.shares ?? 1);
  return { book: Math.round(x.book), add: Math.round(x.add), value: Math.round(x.value), left: x.left, q: x.q, bps: r2(x.book / sh), ps: r2(x.value / sh), list: x.list };
}
/** Posten der GuV in einheitlicher Form (Bericht aus dem Journal bzw. Plan-GuV aus den Treibern), gerundet auf € */
const GUV_KEYS = ['ERL', 'MAT', 'PERS', 'ENER', 'LOG', 'FUE', 'MKT', 'STO', 'SBA', 'KAL', 'SBE', 'ebitda', 'AFA', 'WM', 'ebit', 'FIN_E', 'FIN_A', 'ebt', 'STEU', 'ni'];
function guvRows(g) {
  if (!g) return null;
  const out = {};
  for (const k of GUV_KEYS) out[k] = Math.round(Number(g[k]) || 0);
  return out;
}
const planAsGuv = (p) => ({ ERL: p.U, MAT: p.MAT, PERS: p.PERS, ENER: p.ENER, LOG: p.LOG, FUE: p.FUE, MKT: p.MKT, STO: p.STO, SBA: p.SBA, KAL: p.KAL, SBE: 0, ebitda: p.ebitda, AFA: p.afa, ebit: p.ebit, FIN_E: 0, FIN_A: p.zins, ebt: p.ebt, STEU: p.tax, ni: p.ni });
/**
 * Karte „Gewinn- und Verlustrechnung“ (Reiter Geld): Plan-GuV des laufenden Quartals (Stufe 3: Quelle des Konsens), die
 * beiden letzten abgeschlossenen Quartale aus dem Journal; bereinigtes Ergebnis (Quartalsgewinn, Basis für Konsens und
 * Bewertung), Einmaleffekte und berichtetes Ergebnis je Aktie.
 */
function guvView(F, pf, s) {
  const a = pf.acc, shares = Math.max(1, s.shares ?? 1);
  const col = (r) => (r ? { label: r.label ?? null, g: guvRows(r.guv), adj: Number.isFinite(r.adj) ? Math.round(r.adj) : null, once: Number.isFinite(r.once) ? Math.round(r.once) : null, abw: Number.isFinite(r.abw) ? Math.round(r.abw) : null, dev: Number.isFinite(r.dev) ? r.dev : null } : null);
  const last = col(a.hist.at(-1)), prev = col(a.hist.at(-2));
  const on = planOf(F, pf, s);
  const plan = on ? guvRows(planAsGuv(R.planGuv(a.drv))) : null;
  if (!last && !plan) return null;
  const q = s.fund.quarters?.at(-1);
  const on4 = plan4Of(F, pf, s);
  // Stufe 4: Umsatz je Linie (Plan, laufendes Quartal bis heute, letzter Abschluss) und laufende Abweichungen
  const s4 = on4 ? (() => {
    const g4 = guvOf(a.q.rows), names = a.drv.lines ?? {};
    const lineName = (id) => (id === 'base' ? 'Stammgeschäft' : R.SEG[id] ? R.SEG[id] : names[id]?.name ? `Produkt ${names[id].name}` : id);
    const pl = R.planGuv(a.drv).byLine;
    const erlNow = {};
    for (const [key, x] of Object.entries(a.q.rows)) { const [k, , kind] = key.split('|'); if (k.startsWith('ERL.') && kind !== 'abschluss') erlNow[k.slice(4)] = (erlNow[k.slice(4)] ?? 0) - x; }
    const lastErl = a.hist.at(-1)?.erl ?? {};
    const ids = [...new Set([...Object.keys(pl), ...Object.keys(erlNow), ...Object.keys(lastErl)])];
    const abw = Object.entries(a.q.rows).reduce((t, [key, x]) => { const [k, , kind] = key.split('|'); return kind === 'abw' && R.isPL(k) ? t - x : t; }, 0);
    return {
      lines: ids.map((id) => ({ id, label: lineName(id), plan: Math.round(pl[id] ?? 0), now: Math.round(erlNow[id] ?? 0), last: Math.round(lastErl[id] ?? 0) })).filter((x) => x.plan || x.now || x.last).sort((x, y) => (x.id === 'base' ? -1 : y.id === 'base' ? 1 : y.plan - x.plan)),
      now: guvRows(g4), days: a.p4.days ?? 0, per: perOf(F, pf, s), abw: Math.round(abw), lastAbw: Number.isFinite(a.hist.at(-1)?.abw) ? Math.round(a.hist.at(-1).abw) : null,
    };
  })() : null;
  return {
    stage3: on, stage4: on4, s4, plan, last, prev, d: on ? Math.round((a.drv.d ?? 1) * 1000) / 1000 : null,
    eps: q && Number.isFinite(q.ni) ? { label: q.label, adj: q.eps, rep: q.epsRep ?? Math.round((q.ni / shares) * 1e4) / 1e4 } : null,
    ev: on ? (a.p3.ev ?? []).slice(0, 4) : [],
    br: on && s.fund.bs.br ? { n: a.p3.brN ?? 0, of: BR_Q } : null,
  };
}
/** Kassenbewegungen je Ursache (größte zuerst) */
export function cashRows(kasse) {
  return Object.entries(kasse ?? {}).map(([k, v]) => ({ k, v: Math.round(v) })).filter((r) => r.v).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
}

/** Prüfung je Firma (Invarianten, Eigenkapital = Bilanz) */
export function checkFirm(pf, s) {
  if (!pf?.acc) return [];
  // Stufe 5: die Linie darf überzogen sein (Liquiditätslücke mit Frist) – geprüft wird, dass dann ein Fall läuft
  const out = check(pf.acc, { rcfMax: pf.acc.p5 ? Infinity : pf.acc.rcfMax ?? Infinity, eqRef: s?.fund?.bs ? s.fund.bs.eq : null });
  const p5 = pf.acc.p5;
  if (p5) {
    if (!Number.isFinite(p5.open)) out.push('Offenes Tagesergebnis nicht endlich');
    if ((p5.liq?.now?.gap ?? 0) > 1 && !p5.liq?.case) out.push(`Kreditlinie überzogen ohne Liquiditätsfall (${r2(liqOf(pf.acc).gap)} €)`);
    if (!(p5.gI >= 0 && p5.gI <= R.GI_MAX + 0.05)) out.push(`Wachstum aus Investitionen ${p5.gI} außerhalb des Rahmens`);
  }
  const b = s?.fund?.bs;
  if (b?.accV && !b.bank) {
    // Stufe 2: Bilanz der Aktie ist der Spiegel des Hauptbuchs
    const bl = balance(pf.acc), t = (x) => Math.max(1, 1e-6 * Math.abs(x));
    if (Math.abs(bl.cash - b.cash) > t(bl.cash)) out.push(`Spiegel Kasse ${r2(b.cash)} ≠ Hauptbuch ${r2(bl.cash)}`);
    if (Math.abs(bl.debt - b.debt) > t(bl.debt)) out.push(`Spiegel Schulden ${r2(b.debt)} ≠ Hauptbuch ${r2(bl.debt)}`);
    if (Math.abs(b.debt - b.cash - b.nd) > t(b.nd)) out.push('Spiegel Nettoschulden ≠ Schulden − Kasse');
    if (Math.abs((b.nfpBr ?? 0) - nfpBridge(pf.acc)) > t(b.nfpBr ?? 0)) out.push('Spiegel Wertbrücke ≠ Hauptbuch');
  }
  // Stufe 4: offene Tagesbuchungen nur mit Euro-Treibern
  if (!pf.acc.p4 && Math.abs(clearNet(pf.acc)) > 1e-6) out.push(`Tagesbuchungen ohne Stufe 4 (${r2(clearNet(pf.acc))} €)`);
  // Stufe 4b: Vorräte nie negativ, Bewegungen des Quartals endlich, Segmentlinien mit Menge ≥ 0
  const b4 = pf.acc.p4?.b;
  if (b4) {
    if ((pf.acc.bal.UV_VOR ?? 0) < -1) out.push(`Vorräte negativ (${r2(pf.acc.bal.UV_VOR)} €)`);
    if (!Number.isFinite(b4.mv)) out.push('Vorratsbewegung nicht endlich');
    for (const [id, l] of Object.entries(pf.acc.drv?.lines ?? {})) if (R.SEG[id] && !((l.Q ?? 0) >= -1e-9)) out.push(`Linie ${id} mit negativer Menge`);
  }
  const p3 = pf.acc.p3;
  if (p3) {
    // Stufe 3: nach dem letzten Abgleich trifft die Plan-GuV den erwarteten Quartalsgewinn; Nachfrage im Rahmen
    const ni = R.planGuv(pf.acc.drv).ni;
    if (!(Math.abs(p3.gap ?? 0) <= 1e-6 * Math.max(1, Math.abs(ni)))) out.push(`Plan-GuV verfehlt den Konsens um ${r2(p3.gap)} €`);
    if (!(pf.acc.drv?.d >= R.D_MIN - 1e-12)) out.push(`Nachfrage d ${pf.acc.drv?.d} unter ${R.D_MIN}`);
  }
  return out;
}

/** Zeile der Admin-Ansicht */
export function adminRow(F, pf, s = F.stockOf(pf)) {
  if (!pf?.acc) return null;
  const a = pf.acc, b = s?.fund?.bs;
  const last = a.hist.at(-1) ?? null;
  return {
    stage: stage(F), opened: a.opened, cmp: compare(a, b), issues: checkFirm(pf, s).slice(0, 3), err: a.err ?? 0,
    lossCf: Math.round(a.tax.lossCf), quarters: a.hist.length, N: a.drv?.staff ? Math.round(a.drv.staff.N) : null,
    last: last ? { label: last.label, ni: last.guv?.ni ?? null, erl: last.guv?.ERL ?? null, kasse: last.kf?.dKasse ?? null } : null,
  };
}

/** Diagnose (Abschnitt „Buchhaltung“) */
export function diag(F) {
  const firms = [];
  for (const pf of F.active?.() ?? []) {
    const s = F.stockOf(pf);
    if (!pf.acc) { firms.push({ id: pf.id, sym: pf.symbol, status: pf.status, offen: false }); continue; }
    const a = pf.acc, bl = balance(a);
    firms.push({
      id: pf.id, sym: pf.symbol, status: pf.status, branche: pf.sector, offen: true, eroeffnet: a.opened, eroeffnung: a.open, umlauf: a.wcMode,
      bilanz: { ...roundObj(bl.groups), aktiva: Math.round(bl.aktiva), passiva: Math.round(bl.passiva) }, abgleich: compare(a, s?.fund?.bs),
      befunde: checkFirm(pf, s), fehler: a.err ?? 0, verlustvortrag: Math.round(a.tax.lossCf), anlagen: a.anl.length, journal: { quartal: a.q.n, zeilen: Object.keys(a.q.rows).length, letzte: a.recent.length, berichte: a.hist.length },
      plan: a.plan, letzterBericht: a.hist.at(-1) ?? null, groesseKB: Math.round(JSON.stringify(a).length / 102.4) / 10,
    });
  }
  return { stufe: stage(F), firmen: firms };
}
