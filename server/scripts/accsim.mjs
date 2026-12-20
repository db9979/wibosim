// Schattenbuchhaltung der Spielerfirmen messen (docs/FIRMA-BUCHHALTUNG.md, Abschnitt „Umsetzung E0/E1“): mehrere
// Firmen über mehrere Quartale, Abweichungen Hauptbuch gegenüber heutiger Bilanz bei Kasse, Schulden und Eigenkapital,
// dazu das „unsichtbare“ Anlage- und Umlaufvermögen, Invarianten, Größe des Hauptbuchs und Tagestakt-Zeit.
// Feste Zufallszahlen (Seed), damit Läufe vergleichbar sind.
//
// Aufruf (im Ordner server):  node scripts/accsim.mjs [--quartale 8] [--seed 7] [--sc 2] [--listed 2] [--acc 1]
// (--acc 0: gleicher Lauf ohne Hauptbuch, nur zum Vergleich der Tagestakt-Zeit; --acc 2: Bilanz und Kasse aus dem
// Hauptbuch – „Schatten“ und „heute“ sind dann gleich, die Tabelle am Ende vergleicht Note, Kreditauflagen, Insolvenz
// und Gründerwert mit einem Lauf --acc 1)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const QUARTERS = arg('--quartale', 8), SEED = arg('--seed', 7), SC = arg('--sc', 2), LISTED = arg('--listed', 2), STAGE = arg('--acc', 1);
// --wechsel Q: mit Stufe --von (Vorgabe 2) gründen und nach Quartal Q auf --acc umstellen (Umstellung im laufenden Spiel);
// --auto 1: ohne die Entscheidungen der Messung (Projekt, Anleihe) – reiner Autopilot (Konsenspfad Stufe 2 gegen 3);
// --acc 4: Euro-Treiber mit täglicher Buchung (Tabelle „Stufe 4“: Linien, Umsatz Hauptbuch gegen altes Modell, Abweichungen)
const SWITCH = arg('--wechsel', 0), FROM = arg('--von', 2), AUTO = arg('--auto', 0);
// --b4 1: Stufe 4b (Vorräte aus Bewegungen, Preis und Menge, Segmente, Anlaufkurve; Tabelle „Stufe 4b“);
// --b4wechsel Q: Stufe 4b erst nach Quartal Q einschalten (Umstellung im laufenden Spiel)
const B4 = arg('--b4', 0), B4SWITCH = arg('--b4wechsel', 0);
// --p6 1: Paket 6 (Größenordnungen der Bilanz, Gründung als Übernahme; mit --acc 5); --p6wechsel Q: erst nach Quartal Q
const P6 = arg('--p6', 0), P6SWITCH = arg('--p6wechsel', 0);
// --acc 5: Forderungen und Verbindlichkeiten mit Zahlungsziel, Liquidität mit Frist, Investition nach Kapazität (Tabelle
// „Stufe 5“; schließt 4b ein). Mit --wechsel Q --von 4 --b4 1 Umstellung von 4b auf 5 im laufenden Spiel.

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(SEED * 7919 + 17);
// feste Uhr (rückt je Handelstag vor), damit Zeitstempel und damit der ganze Lauf wiederholbar sind
const clock = { t: Date.UTC(2026, 0, 5, 6, 0, 0) };
const realNow = Date.now;
Date.now = () => clock.t;
process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-accsim-'));
const { settings } = await import('../src/settings.js');
const { setUidSource } = await import('../src/util.js');
let uidN = 0;
setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (uidN++ * 37 + 11) & 255; return b; });
const { Store } = await import('../src/store.js');
const { Game } = await import('../src/game.js');
const ACC = await import('../src/firmacc.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmAcc: SWITCH ? FROM : STAGE, firmAcc4b: !!B4 && !B4SWITCH, firmAcc6: !!P6 && !P6SWITCH, firmScStage: SC, firmMaxPerSeason: 20, firmMaxActive: 20 });
settings.news.enabled = false;

const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-accsim-db-')));
store.backup = () => null;
const g = new Game({ store });
const qd = settings.game.quarterDays;
let dayMs = 0, days = 0;
const day = (n = 1) => { for (let i = 0; i < n; i++) { const t0 = performance.now(); clock.t += 60_000; g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); dayMs += performance.now() - t0; days++; } };

const CASES = [
  ['industry', 'niedrig', 25_000], ['tech', 'netcash', 60_000], ['consumer', 'mittel', 40_000], ['logistics', 'hoch', 30_000],
  ['energy', 'mittel', 80_000], ['pharma', 'niedrig', 50_000], ['materials', 'hoch', 35_000], ['health', 'niedrig', 25_000],
];
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental'];
const firms = [];
for (const [i, [sector, debt, capital]] of CASES.entries()) {
  const p = (await g.register({ name: `Gruender${i}`, password: 'geheim123' })).player;
  p.xp = 5000; p.cash = 1_000_000;
  g.firm.found(p, { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir fertigen solide Waren für Kunden in ganz Wiborien.', capital, levers: { price: i % 2 ? 'premium' : 'masse', invest: 'normal', focus: 'ausgewogen', debt }, name: `${NAMES[i]} Werke`, sector });
  firms.push({ p, pf: g.firm.firmOf(p.id), sector, debt });
}
// einige Firmen an die Börse bringen (wie firmctl.test.js), damit Dividende, Rückkauf und Anleihen vorkommen
day(2 * qd + 1);
if (LISTED > 0) {
  settings.game.firmIpoMinRevenue = 0;
  const inv = (await g.register({ name: 'Zeichner', password: 'geheim123' })).player; inv.cash = 5_000_000;
  for (const x of firms.slice(0, LISTED)) {
    const sh = g.firm.stockOf(x.pf);
    if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
    if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
    try {
      g.firm.applyIpo(x.p, { float: 0.3, payout: 0.25 });
      const ipo = g.ipo.pending.find((y) => y.firm === x.pf.id);
      g.ipo.subscribe(inv, ipo.id, 50);
      ipo.fair = ipo.hi * 2; g.macro.sentiment = 1;
    } catch (e) { console.log('Börsengang', x.pf.symbol, e.message); }
  }
  const close = Math.max(0, ...g.ipo.pending.map((y) => y.closeDay));
  if (close > g.day) day(close - g.day);
}

const rows = [];
const issues = [];
const M = (x) => (x == null ? '–' : (x / 1e6).toFixed(1).padStart(7));
for (let qn = 1; qn <= QUARTERS; qn++) {
  for (let d = 0; d < qd; d++) {
    day(1);
    for (const x of firms) {
      if (x.pf.status === 'closed') continue;
      const iss = ACC.checkFirm(x.pf, g.firm.stockOf(x.pf));
      if (iss.length) issues.push(`${x.pf.symbol} Tag ${g.day}: ${iss.join('; ')}`);
    }
  }
  if (SWITCH && qn === SWITCH) { settings.game.firmAcc = STAGE; ACC.ensureAll(g.firm); }
  if (P6SWITCH && qn === P6SWITCH) {
    const pr = firms.map((x) => { const s = g.firm.stockOf(x.pf); return s && x.pf.status !== 'closed' ? { v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: s.fund.cr.val } : null; });
    settings.game.firmAcc6 = true; ACC.ensureAll(g.firm);
    let dv = 0, dc = 0, db = 0, dn = 0;
    firms.forEach((x, i) => { const s = g.firm.stockOf(x.pf); if (!pr[i] || !s) return; dv = Math.max(dv, Math.abs(g.econ.fv(s) / pr[i].v - 1)); dc = Math.max(dc, Math.abs(s.fund.consensus - pr[i].c)); db = Math.max(db, Math.abs(s.fund.bs.eq / s.shares - pr[i].bv)); dn = Math.max(dn, Math.abs(s.fund.cr.val - pr[i].n)); });
    console.log(`Umstellung auf Paket 6 nach Quartal ${qn}: ${firms.filter((x) => x.pf.acc?.p6).length} Firmen umgestellt (${firms.filter((x) => x.pf.acc?.e6fail).length} Rückfälle), größte Änderung Wert ${dv.toExponential(2)}, Konsens ${dc}, Buchwert je Aktie ${db}, Note ${dn}; Geschäftswert umgegliedert ${firms.map((x) => ((x.pf.acc?.p6?.gw ?? 0) / 1e6).toFixed(1)).join(' / ')} Mio. €`);
  }
  if (B4SWITCH && qn === B4SWITCH) {
    const fv0 = firms.map((x) => { const s = g.firm.stockOf(x.pf); return s && x.pf.status !== 'closed' ? g.econ.fv(s) : null; });
    settings.game.firmAcc4b = true; ACC.ensureAll(g.firm);
    const fv1 = firms.map((x) => { const s = g.firm.stockOf(x.pf); return s && x.pf.status !== 'closed' ? g.econ.fv(s) : null; });
    console.log(`Umstellung auf Stufe 4b nach Quartal ${qn}: ${firms.filter((x) => x.pf.acc?.p4?.b).length} Firmen umgestellt, größte Wertänderung ${Math.max(0, ...fv0.map((v, i) => (v && fv1[i] ? Math.abs(fv1[i] / v - 1) : 0))).toExponential(2)}`);
  }
  // Entscheidungen, damit Haken feuern: Projekt, Anleihe (notiert), Rückkauf
  if (!AUTO) for (const x of firms) {
    if (x.pf.status === 'closed') continue;
    try { if (qn === 2) g.firm.project(x.p, { op: 'start', size: 'klein' }); } catch { /* nicht möglich */ }
    try { if (qn === 3 && x.pf.status === 'listed') g.firm.bond?.(x.p, { op: 'issue', face: 2000, term: 2 }); } catch { /* nicht möglich */ }
  }
  for (const x of firms) {
    const s = g.firm.stockOf(x.pf);
    if (!x.pf.acc || !s) continue;
    const c = ACC.compare(x.pf.acc, s.fund.bs);
    rows.push({ q: qn, sym: x.pf.symbol, sector: x.sector, debt: x.debt, status: x.pf.status, ...c });
  }
}

console.log(`Schattenbuchhaltung: ${firms.length} Firmen, ${QUARTERS} Quartale à ${qd} Tage, Seed ${SEED}, Lieferkette Stufe ${SC}, ${firms.filter((x) => x.pf.status === 'listed').length} notiert`);
console.log('');
console.log('Quartal  Firma  Branche     Kasse Schatten / heute   Schulden Schatten / heute   EK Schatten / heute   Sachanlagen  Umlauf netto (Mio. €)');
for (const r of rows.filter((x) => x.q === QUARTERS || x.q === 1)) {
  console.log(`${String(r.q).padStart(3)}      ${r.sym.padEnd(6)} ${r.sector.padEnd(10)} ${M(r.cash?.[0])} / ${M(r.cash?.[1])}         ${M(r.debt?.[0])} / ${M(r.debt?.[1])}          ${M(r.eq[0])} / ${M(r.eq[1])}   ${M(r.av)}     ${M(r.nwc)}`);
}
const last = rows.filter((x) => x.q === QUARTERS && x.cash);
const avg = (f) => last.reduce((a, r) => a + f(r), 0) / Math.max(1, last.length);
const eqMax = Math.max(0, ...rows.map((r) => Math.abs(r.eq[0] - r.eq[1])));
console.log('');
console.log('Zusammenfassung (letztes Quartal, Anteil am Eigenkapital):');
console.log(`  Kasse:       Schatten − heute im Mittel ${(avg((r) => (r.cash[0] - r.cash[1]) / Math.max(1, r.eq[1])) * 100).toFixed(1)} % des EK (Spanne ${(Math.min(...last.map((r) => (r.cash[0] - r.cash[1]) / Math.max(1, r.eq[1]))) * 100).toFixed(1)} … ${(Math.max(...last.map((r) => (r.cash[0] - r.cash[1]) / Math.max(1, r.eq[1]))) * 100).toFixed(1)} %)`);
console.log(`  Schulden:    Schatten − heute im Mittel ${(avg((r) => (r.debt[0] - r.debt[1]) / Math.max(1, r.eq[1])) * 100).toFixed(1)} % des EK`);
console.log(`  Sachanlagen („unsichtbar“ heute): im Mittel ${(avg((r) => r.av / Math.max(1, r.eq[1])) * 100).toFixed(1)} % des EK; Umlauf netto ${(avg((r) => r.nwc / Math.max(1, r.eq[1])) * 100).toFixed(1)} %`);
console.log(`  Nettofinanzposition (Kasse − Schulden): Schatten ${(avg((r) => (r.cash[0] - r.debt[0]) / Math.max(1, r.eq[1])) * 100).toFixed(1)} % des EK, heute ${(avg((r) => (r.cash[1] - r.debt[1]) / Math.max(1, r.eq[1])) * 100).toFixed(1)} %`);
console.log(`  Übriges Vermögen (EK − Kasse + Schulden): heute ${(avg((r) => (r.eq[1] - r.cash[1] + r.debt[1]) / Math.max(1, r.eq[1])) * 100).toFixed(1)} % des EK ohne Gegenstand; im Hauptbuch Sachanlagen + Umlauf ${(avg((r) => (r.av + r.nwc) / Math.max(1, r.eq[1])) * 100).toFixed(1)} %`);
console.log(`  Eigenkapital: größte Abweichung Schatten − heute ${eqMax.toFixed(2)} €`);
const kb = firms.filter((x) => x.pf.acc).map((x) => JSON.stringify(x.pf.acc).length / 1024);
console.log(`  Hauptbuch je Firma: Ø ${(kb.reduce((a, x) => a + x, 0) / Math.max(1, kb.length)).toFixed(1)} KB, höchstens ${Math.max(0, ...kb).toFixed(1)} KB`);
console.log(`  Eröffnung: Nutzungsdauer roh ${firms.filter((x) => x.pf.acc).map((x) => x.pf.acc.open.lifeRaw ?? '–').join(', ')} Quartale (begrenzt 12–80)`);
const ended = firms.filter((x) => x.pf.status === 'closed');
if (ended.length) console.log(`  Beendet: ${ended.map((x) => { const r = rows.filter((y) => y.sym === x.pf.symbol).at(-1); return `${x.pf.symbol} (${x.pf.ended?.reason ?? '?'}, Tag ${x.pf.ended?.day ?? '?'}; zuletzt Kasse Schatten ${M(r?.cash?.[0]).trim()} / heute ${M(r?.cash?.[1]).trim()} Mio. €, Schulden heute ${M(r?.debt?.[1]).trim()} Mio. €)`; }).join(', ')}`);
// Bankgespräche und Ende je Firma (Kreditauflagen, Abschnitt 19)
for (const x of firms) if (x.pf.bank?.log?.length || x.pf.status === 'closed') console.log(`  Bank ${x.pf.symbol}: ${(x.pf.bank?.log ?? []).map((l) => `Tag ${l.day} ${l.what}`).join(' | ') || '–'} · Ende ${x.pf.ended?.reason ?? '–'}`);
console.log(`  Fehler in Haken: ${firms.reduce((a, x) => a + (x.pf.acc?.err ?? 0), 0)} · Befunde der Invarianten: ${issues.length}`);
for (const i of issues.slice(0, 10)) console.log(`    ${i}`);
console.log(`  Tagestakt: Ø ${(dayMs / Math.max(1, days)).toFixed(2)} ms je Handelstag (${days} Tage, ${firms.length} Firmen)`);
// Note, Kreditauflagen, Insolvenz und Gründerwert je Firma (Vergleich Stufe 1 gegen Stufe 2, Abschnitt „Umsetzung E2“)
const { RATINGS } = await import('../src/ratings.js');
const per = firms.map((x) => {
  const s = g.firm.stockOf(x.pf);
  const paid = Object.values(x.pf.holders ?? {}).reduce((a, h) => a + (h.paid ?? 0), 0);
  const val = x.pf.status === 'closed' ? 0 : g.firm.stakeValue(x.pf, x.p.id);
  return { sym: x.pf.symbol, sector: x.sector, debt: x.debt, status: x.pf.status, reason: x.pf.ended?.reason ?? null, notch: s?.fund?.cr?.n ?? null, breaches: x.pf.bank?.breaches ?? 0,
    stakeX: paid > 0 ? val / paid : null, accV: !!s?.fund?.bs?.accV, p3: !!x.pf.acc?.p3, e3fail: x.pf.acc?.e3fail?.why ?? null, cons: s?.fund?.consensus ?? null,
    epsSum: (s?.fund?.quarters ?? []).slice(-QUARTERS).reduce((a, q) => a + (q.eps ?? 0), 0) * (s?.shares ?? 0), niSum: (s?.fund?.quarters ?? []).slice(-QUARTERS).reduce((a, q) => a + (Number.isFinite(q.ni) ? q.ni : 0), 0),
    once: (x.pf.acc?.hist ?? []).reduce((a, r) => a + (r.once ?? 0), 0), onceWhy: Object.entries((x.pf.acc?.hist ?? []).reduce((o, r) => { for (const [k, v] of Object.entries(r.bridge?.gv ?? {})) if (!['markt', 'abschreibung', 'zinsen', 'steuern', 'investition'].includes(k)) o[k] = (o[k] ?? 0) + v; return o; }, {})).sort((p, q) => Math.abs(q[1]) - Math.abs(p[1])).slice(0, 3).map(([k, v]) => `${k} ${(v / 1e6).toFixed(1)}`).join(', '),
    b4: x.pf.acc?.p4?.b ? { px: x.pf.acc.drv.lines.base.P / (x.pf.acc.drv.lines.base.Pref || 1), inv: x.pf.acc.bal.UV_VOR ?? 0, invT: x.pf.acc.p4.b.invT, hist: x.pf.acc.p4.b.hist, ramp: (x.pf.acc.p4.b.ramp ?? []).reduce((t, r) => t + r.e, 0), segs: Object.entries(x.pf.acc.drv.lines).filter(([id]) => ['ausland', 'toechter', 'zukauf', 'staat', 'kunden', 'b2b'].includes(id)).map(([id, l]) => `${id} ${((l.Q * l.P) / 1e6).toFixed(1)}`).join(', ') } : null, e4bfail: x.pf.acc?.e4bfail?.why ?? null,
    revLedSum: (s?.fund?.quarters ?? []).filter((q) => Number.isFinite(q.revLed)).reduce((a, q) => a + q.revLed, 0), revOldSum: (s?.fund?.quarters ?? []).filter((q) => Number.isFinite(q.revLed)).reduce((a, q) => a + (q.revOld ?? q.revenue), 0),
    p5: x.pf.acc?.p5 ? { gI: x.pf.acc.p5.gI, liq: x.pf.acc.p5.liq?.state ?? null, cases: x.pf.acc.p5.liq?.n ?? 0, dead: x.pf.acc.p5.liq?.case?.dead ?? null, hist: x.pf.acc.p5.hist ?? [], ford: x.pf.acc.bal.UV_FORD ?? 0, lul: -(x.pf.acc.bal.VB_LUL ?? 0), g: s?.fund?.g ?? null } : null, e5fail: x.pf.acc?.e5fail?.why ?? null,
    p4: !!x.pf.acc?.p4, e4fail: x.pf.acc?.e4fail?.why ?? null, lines: x.pf.acc?.p4 ? Object.keys(x.pf.acc.drv?.lines ?? {}).length : null,
    revRatio: (() => { const qs = (s?.fund?.quarters ?? []).filter((q) => Number.isFinite(q.revLed) && (q.revOld ?? q.revenue) > 0); return qs.length ? qs.reduce((a, q) => a + q.revLed / (q.revOld ?? q.revenue), 0) / qs.length : null; })(),
    revSeries: (s?.fund?.quarters ?? []).filter((q) => Number.isFinite(q.revLed) && (q.revOld ?? q.revenue) > 0).map((q) => Math.round((q.revLed / (q.revOld ?? q.revenue)) * 100) / 100),
    vq: x.pf.status === 'listed' && s?.fund?.consensus > 0 ? g.econ.fv(s) / s.fund.consensus : null,
    devMax: Math.max(0, ...(x.pf.acc?.hist ?? []).filter((r) => r.s4).map((r) => Math.abs(r.dev ?? 0))), abwSum: (x.pf.acc?.hist ?? []).reduce((a, r) => a + (r.abw ?? 0), 0),
    lev: x.pf.acc?.drv?.lev ? Object.values(x.pf.acc.drv.lev).reduce((a, v) => a + v, 0) : null,
    d: x.pf.acc?.drv?.d ?? null, br: s?.fund?.bs?.br ?? null, brN: x.pf.acc?.p3?.brN ?? null, brDrop: x.pf.acc?.p3?.brDrop ?? null, nfpBr: s?.fund?.bs?.nfpBr ?? 0, afa: x.pf.acc?.plan?.afa ?? null, zins: x.pf.acc?.plan?.zins ?? null, U: x.pf.acc?.plan?.U ?? null, kal: x.pf.acc?.plan?.KAL ?? null, cash: s?.fund?.bs?.cash ?? null, debtNow: s?.fund?.bs?.debt ?? null, eq: s?.fund?.bs?.eq ?? null, av: x.pf.acc ? (x.pf.acc.bal.AV_SACH ?? 0) : null };
});
console.log('');
console.log('Firma  Verschuldung  Note   Auflagenbrüche  Status       Gründerwert/Einlage  Kasse / Schulden / Sachanlagen (Mio. €)');
for (const r of per) console.log(`${r.sym.padEnd(6)} ${r.debt.padEnd(12)}  ${String(r.notch == null ? '–' : RATINGS[r.notch]).padEnd(5)}  ${String(r.breaches).padStart(6)}          ${(r.status + (r.reason ? ` (${r.reason})` : '')).padEnd(12)} ${r.stakeX == null ? '–' : r.stakeX.toFixed(2).padStart(8)}             ${M(r.cash)} / ${M(r.debtNow)} / ${M(r.av)}`);
if (STAGE >= 3) {
  console.log('');
  console.log('Stufe 3: Firma  Plan-GuV  Nachfrage d  Plan: Umsatz / Abschreibung / Zinsen / Übrige (Mio. €)  bereinigt / berichtet (Mio. €, Summe)  Überleitung');
  for (const r of per) console.log(`         ${r.sym.padEnd(6)} ${r.p3 ? 'ja  ' : r.e3fail ? 'Rückfall' : 'nein'}   ${r.d == null ? '–' : r.d.toFixed(3).padStart(6)}      ${M(r.U)} / ${M(r.afa)} / ${M(r.zins)} / ${M(r.kal)}      ${M(r.epsSum)} / ${M(r.niSum)} (Einmal ${M(r.once)}: ${r.onceWhy || '–'})     ${r.br ? `offen (${r.brN})` : r.brN ? `abgeschmolzen (${r.brN}${r.brDrop ? `, Rest gestrichen ${M(r.brDrop.cash)} / ${M(r.brDrop.debt)}` : ''})` : '–'}`);
}
if (STAGE >= 4) {
  console.log('');
  console.log('Stufe 4: Firma  Treiber  Linien  Nachfrage d  Plan: Umsatz / Hebel / Leerkosten (Mio. €)  Umsatz Hauptbuch / alt  größte Mengenabweichung  laufende Abweichungen (Mio. €)');
  for (const r of per) console.log(`         ${r.sym.padEnd(6)} ${r.p4 ? 'ja     ' : r.e4fail ? 'Rückfall' : 'nein   '} ${String(r.lines ?? '–').padStart(4)}    ${r.d == null ? '–' : r.d.toFixed(3).padStart(6)}      ${M(r.U)} / ${M(r.lev)} / ${M(r.kal)}          ${r.revRatio == null ? '–' : r.revRatio.toFixed(3)}                  ${(r.devMax * 100).toFixed(1).padStart(5)} %               ${M(r.abwSum)}`);
}
if (B4) {
  console.log('');
  console.log('Stufe 4b: Firma  umgestellt  Nachfrage d  Preis/Bezug  Umsatz Hauptbuch / alt (Mittel; Reihe)          Vorräte / Ziel (Mio. €)  Anlauf offen  Segmente (Mio. €/Q)');
  for (const r of per) console.log(`          ${r.sym.padEnd(6)} ${r.b4 ? 'ja        ' : r.e4bfail ? 'Rückfall  ' : 'nein      '} ${r.d == null ? '–' : r.d.toFixed(3).padStart(6)}      ${r.b4 ? r.b4.px.toFixed(3) : '–'}        ${r.revRatio == null ? '–' : r.revRatio.toFixed(3)} (${r.revSeries.join(' ')})   ${r.b4 ? `${M(r.b4.inv)} / ${M(r.b4.invT)}` : '–'}   ${r.b4 ? M(r.b4.ramp) : '–'}   ${r.b4?.segs || '–'}`);
}
if (STAGE >= 5) {
  console.log('');
  console.log('Stufe 5: Firma  umgestellt  Wachstum g / aus Investitionen  Liquidität (Fälle)  Forderungen / Lieferanten (Mio. €)  letzte Quartale: Bedarf / Investition (Mio. €), Zahlungsziel Kunden / Lieferanten (Tage)');
  for (const r of per) console.log(`         ${r.sym.padEnd(6)} ${r.p5 ? 'ja        ' : r.e5fail ? 'Rückfall  ' : 'nein      '} ${r.p5 ? `${((r.p5.g ?? 0) * 100).toFixed(2).padStart(6)} % / ${(r.p5.gI * 100).toFixed(2).padStart(5)} %` : '–'}       ${r.p5 ? `${r.p5.liq} (${r.p5.cases})` : '–'}            ${r.p5 ? `${M(r.p5.ford)} / ${M(r.p5.lul)}` : '–'}        ${r.p5 ? r.p5.hist.map((h) => `${(h.need / 1e6).toFixed(1)}/${(h.inv / 1e6).toFixed(1)} ${h.dso}/${h.dpo}`).join(' · ') : '–'}`);
}
// Größenordnungen je Branche (Paket 6): Quoten der letzten vier Quartale aus dem Hauptbuch, Bänder aus accrules.BRANCH
const R6 = await import('../src/accrules.js');
const Z6 = await import('../src/firmzahl.js');
const ratiosOf = (x) => {
  const a = x.pf.acc, s = g.firm.stockOf(x.pf);
  if (!a || !s || x.pf.status === 'closed') return null;
  const hs = (a.hist ?? []).slice(-4);
  if (!hs.length) return null;
  const k = 4 / hs.length, sum = (f) => hs.reduce((t, h) => t + (f(h) || 0), 0) * k;
  const U = sum((h) => h.guv?.ERL);
  if (!(U > 0)) return null;
  const opex = sum((h) => h.guv?.opex);
  const last = hs.at(-1).bilanz ?? {};
  const aktiva = last.aktiva || 1;
  const staff = Z6.staffOf(g.firm, x.pf, s);
  return {
    sym: x.pf.symbol, sector: x.sector, debt: x.debt,
    avK: (last.items?.AV_SACH ?? 0) / U, afaK: sum((h) => h.guv?.AFA) / U, afaS: sum((h) => h.afaS) / U, capexK: sum((h) => -(h.kf?.direct?.inv ?? 0)) / U, capS: sum((h) => h.capS) / U,
    eqK: (last.EK ?? 0) / aktiva, cashK: (last.KASSE ?? 0) / U, cashD: (last.KASSE ?? 0) / Math.max(1, opex / 365),
    ebitdaK: sum((h) => h.guv?.ebitda) / U, persK: sum((h) => h.guv?.PERS) / U, energyK: sum((h) => h.guv?.ENER) / U,
    uMa: staff > 0 ? U / staff : null, gwK: ((last.items?.AV_IMM ?? 0) + (last.items?.AV_FIN ?? 0)) / U, U,
  };
};
const rat = firms.map(ratiosOf).filter(Boolean);
const pc6 = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}`.padStart(6) : '     –');
const band6 = (sec, k) => { const b = R6.BRANCH[sec]?.[k]; return Array.isArray(b) ? `${Math.round(b[0] * 100)}–${Math.round(b[1] * 100)}` : '–'; };
console.log('');
console.log('Größenordnungen (letzte vier Quartale, % vom Jahresumsatz; EK-Quote % der Bilanzsumme; in Klammern Band der Branche)');
console.log('Firma  Branche     Sachanl.        AfA ges./Sach.  Invest. ges./Sach.   EK-Quote        Kasse   (Tage)  EBITDA     Personal        Energie        Umsatz/MA (Tsd. €)  Immat.+Fin.');
for (const r of rat) {
  const br = R6.BRANCH[r.sector] ?? {};
  console.log(`${r.sym.padEnd(6)} ${r.sector.padEnd(10)} ${pc6(r.avK)} (${band6(r.sector, 'avK').padEnd(5)}) ${pc6(r.afaK)} ${pc6(r.afaS)}  ${pc6(r.capexK)} ${pc6(r.capS)} (${band6(r.sector, 'capexK').padEnd(4)}) ${pc6(r.eqK)} (${band6(r.sector, 'eqK').padEnd(5)}) ${pc6(r.cashK)} ${String(Math.round(r.cashD)).padStart(5)} (${br.cashMin ?? '–'})  ${pc6(r.ebitdaK)}   ${pc6(r.persK)} (${band6(r.sector, 'persK').padEnd(5)}) ${pc6(r.energyK)} (${band6(r.sector, 'energyK').padEnd(5)})   ${r.uMa == null ? '–' : String(Math.round(r.uMa / 1000)).padStart(5)}               ${pc6(r.gwK)}`);
}
Date.now = realNow;
console.log(JSON.stringify({ ratios: rat, firms: firms.length, quarters: QUARTERS, issues: issues.length, eqMax, kbAvg: kb.reduce((a, x) => a + x, 0) / Math.max(1, kb.length), msDay: dayMs / Math.max(1, days), per }));
