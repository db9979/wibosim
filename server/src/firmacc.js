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
function newQ(bal, day) { return { from: day, bal0: { ...bal }, rows: {}, cash: { lfd: 0, inv: 0, fin: 0 }, ni: 0, afa: 0, lv: {}, n: 0 }; }

// ====================================================================== Buchen (Abschnitt 3.3)
/**
 * Buchung prüfen und schreiben. e = { why, kind, cf, text, lines: [[konto, € Soll positiv], …], at, day }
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
  for (const [k, a] of lines) {
    acc.bal[k] = (acc.bal[k] ?? 0) + a;
    if (Math.abs(acc.bal[k]) < 1e-9) delete acc.bal[k];
    acc.sum += a;
    const key = `${k}|${why}|${kind}`;
    q.rows[key] = (q.rows[key] ?? 0) + a;
    if (R.isPL(k) && kind !== 'abschluss') q.ni -= a;
    if (k === 'AFA' && kind !== 'abschluss') q.afa += a;
  }
  if (cashAmt && cf && kind !== 'eroeffnung') q.cash[cf] += cashAmt;
  q.n++;
  acc.seq++;
  const rec = { id: acc.seq, day: e?.day ?? null, at: e?.at ?? null, why, kind, ...(cf ? { cf } : {}), text: String(e?.text ?? '').slice(0, 120), cash: r2(cashAmt), amt: r2(abs / 2) };
  if (kind !== 'abschluss') { acc.recent.unshift(rec); if (acc.recent.length > RECENT_MAX) acc.recent.length = RECENT_MAX; }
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
export function capex(acc, { what = 'Anlage', cost, life = 40, why = 'investition', konto = 'AV_SACH', fin = 'KASSE', ref = null, pool = null, day = null, at, text } = {}) {
  if (!(cost > 0)) return null;
  const L = Math.max(1, Math.round(life));
  if (fin === 'FK_INV') post(acc, { why, kind: 'fin', cf: 'fin', text: `Investitionskredit: ${what}`, day, at, lines: [['KASSE', cost], ['FK_INV', -cost]] });
  post(acc, { why, kind: 'op', cf: 'inv', text: text ?? `Investition: ${what}`, day, at, lines: [[konto, cost], ['KASSE', -cost]] });
  const hit = pool ? acc.anl.find((x) => x.pool === pool && x.life === L && x.konto === konto) : null;
  if (hit) { hit.cost += cost; hit.book += cost; hit.rate = hit.book / Math.max(1, hit.left ?? L); return hit; }
  const a = { id: `a${acc.seq}`, what, ref, konto, cost, book: cost, life: L, left: L, rate: cost / L, start: day, why, ...(pool ? { pool } : {}) };
  acc.anl.push(a);
  compactAnl(acc);
  return a;
}
/** Anlagenspiegel klein halten: älteste gleichartige Anlagen zusammenlegen (Restbuchwert und Restdauer gemittelt) */
function compactAnl(acc) {
  while (acc.anl.length > ANL_MAX) {
    let best = null;
    for (let i = 0; i < acc.anl.length && !best; i++) for (let j = i + 1; j < acc.anl.length; j++) if (acc.anl[i].konto === acc.anl[j].konto) { best = [i, j]; break; }
    if (!best) break;
    const [a, b] = [acc.anl[best[0]], acc.anl[best[1]]];
    const book = a.book + b.book;
    const left = book > 0 ? Math.max(1, Math.round((a.book * (a.left ?? a.life) + b.book * (b.left ?? b.life)) / book)) : 1;
    Object.assign(a, { what: 'Anlagen (zusammengefasst)', cost: a.cost + b.cost, book, left, life: Math.max(a.life, b.life), rate: book / left, pool: a.pool ?? b.pool ?? 'sammel' });
    acc.anl.splice(best[1], 1);
  }
}
/** Abschreibungen des Quartals (linear über die Restdauer); gibt den Betrag zurück */
export function depreciate(acc, { day = null, at } = {}) {
  let tot = { AV_SACH: 0, AV_IMM: 0 };
  for (const a of acc.anl) {
    if (!(a.book > 0)) continue;
    const x = Math.min(a.book, a.rate ?? a.cost / a.life);
    a.book -= x;
    a.left = Math.max(0, (a.left ?? a.life) - 1);
    if (a.left <= 0 && a.book > 0) { tot[a.konto] += a.book; a.book = 0; }
    if (a.book < 1e-6) a.book = 0;
    tot[a.konto] += x;
  }
  acc.anl = acc.anl.filter((a) => a.book > 0);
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
  const ebitda = ertr - opex, ebit = ebitda - v('AFA'), ebt = ebit + v('FIN_E') - v('FIN_A');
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
  const ebt = g0.ebt;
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
  return x > 0 ? post(acc, { why: 'dividende', kind: 'kapital', cf: 'fin', text: 'Dividende gezahlt', ...opts, lines: [['VB_DIV', x], ['KASSE', -x]] }) : null;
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
  if (eqRef !== null && Number.isFinite(eqRef) && Math.abs(bal.eq - eqRef) > Math.max(tol, 1e-6 * Math.max(1, Math.abs(eqRef)))) out.push(`Eigenkapital ${r2(bal.eq)} ≠ Bilanz ${r2(eqRef)}`);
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
let CUR = { why: null, src: null, konto: null };
/** Ursache für die Dauer von fn (Gewinnbrücke, firminfo.track) */
export function withWhy(why, fn) { const p = CUR; CUR = { ...CUR, why }; try { return fn(); } finally { CUR = p; } }
/** Buchung der Steuerung (firmops.book): Kosten und Erträge statt Ausschüttung und Einlage; o: { why, konto } */
export function asBook(fn, o = {}) { const p = CUR; CUR = { ...CUR, src: 'book', ...o }; try { return fn(); } finally { CUR = p; } }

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
  return R.sectorParams(pf.sector, { region: regionOf(pf), persK: Number(c.firmAccPersK) || 1, wageK: Number(c.firmAccWageK) || 1 });
}
const kalMinOf = (F) => (Number.isFinite(Number(F.cfg?.firmAccKalMin)) ? Number(F.cfg.firmAccKalMin) : R.KAL_MIN);
/** Quartalsgewinn für die Kalibrierung: wahre Erwartung, mindestens 0,4 % des Eigenkapitals (wie firmops.qE) */
const calE = (E, s) => (E > 0 ? E : Math.max(1, 0.004 * Math.max(0, s?.fund?.bs?.eq ?? 0)));
const minCashOf = (a) => 0.15 * Math.max(0, a.plan?.U ?? 0);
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
  const op = R.openingPlan({ E, m: baseMargin(s), sector: pf.sector, region: regionOf(pf), persK: Number(F.cfg?.firmAccPersK) || 1, wageK: Number(F.cfg?.firmAccWageK) || 1, kalMin: kalMinOf(F), shares: s.shares, paidIn, bonds, bs: b });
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
export function ensure(F, pf, { setup = true } = {}) {
  if (stage(F) < 1 || !pf || pf.status === 'closed' || live(pf)) return false;
  try {
    if (setup) F.setupNow?.(pf);
    return !!open(F, pf);
  } catch (e) { console.warn('[buchhaltung/eroeffnung]', pf.id, e.message); return false; }
}
/** alle aktiven Firmen eröffnen (Laden, Tageslauf); gibt die Zahl der neu eröffneten zurück */
export function ensureAll(F, opts = {}) {
  if (stage(F) < 1) return 0;
  let n = 0;
  for (const pf of F.active?.() ?? []) if (ensure(F, pf, opts)) n++;
  return n;
}

/** nach einer Zahlung: Kasse nie unter 0 (Kreditlinie) */
function keepCash(a, day) { if ((a.bal.KASSE ?? 0) < 0) treasury(a, { minCash: 0, rcfMax: rcfMaxOf(a), repay: false, day }); }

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
        if (CUR.src === 'book') {
          const k = CUR.konto ?? R.costAccount(CUR.why);
          cash(a, k, -amount, { why: whyOk(CUR.why), kind: 'einmal', day, text: R.account(k).label });
        } else cash(a, 'EK_GRL', -amount, { why: 'ausschuettung', kind: 'kapital', cf: 'fin', day, text: 'Ausschüttung an die Inhaber' });
        break;
      }
      case 'capital': {
        if (!(amount > 0)) return;
        if (CUR.src === 'book') {
          const k = CUR.konto ?? R.incomeAccount(CUR.why);
          cash(a, k, amount, { why: whyOk(CUR.why), kind: 'einmal', day, text: R.account(k).label });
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
      case 'wc': wcSync(a, amount, extra.parts, day); break;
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
function wcSync(a, dNWC, parts, day) {
  if (!parts) return;
  const tgt = { UV_VOR: parts.inv, UV_FORD: parts.ar, VB_LUL: Number.isFinite(parts.ap) ? -parts.ap : undefined };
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
  const a = pf.acc, g = F.g, day = g.day ?? null, f = s.fund, b = f.bs, q = extra?.ev?.quarter ?? f.quarters?.at(-1);
  const bank = !!b.bank;
  // offene Verpflichtungen des Vorquartals: Steuern und nicht gezahlte Dividende
  const vb = -(a.bal.VB_SONST ?? 0);
  if (vb > 0) cash(a, 'VB_SONST', -vb, { why: 'steuern', kind: 'op', day, text: 'Steuern des Vorquartals gezahlt' });
  payDividend(a, Infinity, { day });
  keepCash(a, day);
  // Ziel: Ergebnis des Quartals = schon gebucht + heutiger Quartalsgewinn
  const pre = a.q.ni;
  const target = pre + ni;
  const ebtTot = R.ebtFor(target, a.tax.lossCf);
  const opEbt = ebtTot - pre;
  // echte Abschreibungen und Zinsen auf die Finanzschulden des Hauptbuchs (Schuldzins der Bilanz)
  const afa = depreciate(a, { day });
  const kd = bank ? 0 : Math.max(0, b.kd ?? 0.04);
  const zins = (kd * finDebt(a)) / 4;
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
  if (capexAmt > 0) capex(a, { what: 'Ersatz- und Erweiterungsinvestitionen', cost: capexAmt, life: a.life ?? 40, why: 'investition', pool: 'ersatz', day });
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
  const rep = closeQuarter(a, { day, at: null, label: q?.label ?? null });
  // Dividende erklären (bs.eq hat sie schon abgezogen), Zahlung am Ex-Tag
  const div = Number(extra?.div) || 0;
  if (div > 0) declareDividend(a, div, { day });
  treasury(a, { minCash: bank ? 0 : minCashOf(a), rcfMax: rcfMaxOf(a), repay: true, day });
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
  try { payDividend(pf.acc, Infinity, { day: F.g.day }); keepCash(pf.acc, F.g.day); } catch (e) { pf.acc.err = (pf.acc.err ?? 0) + 1; console.warn('[buchhaltung/dividende]', pf.id, e.message); }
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
  } catch (e) { a.err = (a.err ?? 0) + 1; console.warn('[buchhaltung/anleihe]', pf.id, e.message); }
}
/** Änderung des Gewinnniveaus (firminfo.track): nur gemerkt, keine Buchung (Plan, nicht Ist) */
export function onLevel(pf, why, lv) {
  if (!live(pf) || !Number.isFinite(lv) || !lv) return;
  const k = whyOk(why);
  pf.acc.q.lv[k] = (pf.acc.q.lv[k] ?? 0) + lv;
}

/** Prüfung je Firma (Invarianten, Eigenkapital = Bilanz) */
export function checkFirm(pf, s) {
  if (!pf?.acc) return [];
  return check(pf.acc, { rcfMax: pf.acc.rcfMax ?? Infinity, eqRef: s?.fund?.bs ? s.fund.bs.eq : null });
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
