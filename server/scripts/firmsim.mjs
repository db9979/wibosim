// Spielerfirmen über mehrere Spieljahre (firm.js, firmmodel.js): Viele Firmen laufen mit festen Strategien durch die volle
// Wirtschaft des Echtzeit-Kalenders (Spieljahr 252 Handelstage, Quartal 63, Saison 65 Handelstage; `--mode hybrid` für
// Vergleiche mit Messreihen vor 0.88) mit Orderbuch, Bots und Market Makern – Zeitraffer-Uhr wie balance-years.mjs.
// Zusätzlich gemessen: Firmen-Takt (Anlässe zum Entscheiden je Saison, längste Pause ohne Anlass) und Produktphasen. Jede Strategie gründet mit 25.000 €, geht so früh wie möglich an die Börse und handelt danach nach
// ihren Regeln. Gemessen wird die Gründerrendite über den ganzen Zeitraum:
//   (Auszahlungen aus Eigengeschäften, Dividenden und Abwicklung + Beteiligungswert am Ende) ÷ Einlage − 1
//   (Einlage = Gründung plus Nachschüsse)
// Netto: Auszahlungen nach Abgeltungsteuer (Steuerbuchungen kind 'tax' und Bußgelder der Börsenaufsicht werden mitgezählt);
// der Beteiligungswert am Ende ist vor Steuer. Brutto steht daneben. Die Depots der Gründer setzen zum Saisonende zurück,
// deshalb werden die Zahlungen mitgeschrieben.
//
// Strategien: src/firmbot.js (dieselben Regeln führen im Spiel die Rivalen-Firmen)
//   vorsichtig, gierig, rueckkauf, pump, ehrlich (Schritt A) und
//   hv            Hauptversammlung jede Saison mit höchster Vergütung und Sonderdividende
//   adhocpump     erfundene starke Ad-hoc-Meldung zu Beginn jedes Handelsfensters, dann verkaufen; verschweigt Schlechtes
//   adhocehrlich  meldet ehrlich, verkauft im Fenster das Höchstmaß (Vergleich zu adhocpump)
//   lobby         Lobbyarbeit für/gegen jedes Gesetz der eigenen Branche
// Schritt C (firmops.js, firmmarket.js; alle antworten auf Krisen mit der günstigsten Option, außer krisenignorant):
//   macher        ehrlich und aktiv: Projekte, Werbung, halbe Absicherung, Förderung mit Auflage, Ausschreibungen
//   zocker        Absicherung als Dauerwette (Höchstmaß, immer auf steigende Preise)
//   subvention    Förderung abgreifen und die Auflage brechen
//   anleihepleite viel Kredit, Anleihen im Höchstmaß, hohe Dividende, verkaufen
//   jvschieb      Joint Ventures und Lieferverträge mit Aufschlag unter jvschieb-Firmen (Vermögensverschiebung)
//   krisenignorant lässt jede Krisenfrist verstreichen
//   preiskampf    Preiskampf, so oft es geht
//   ausschuetter  bleibt Startup, schüttet 50 % aus (Vergleich)
//   hinundher     bleibt Startup, schüttet aus und schießt jedes erlaubte Quartal das Höchstmaß nach
// Tiefe (firmdepth.js, firmbuy.js; alle nehmen Kaufangebote ab 20 % Aufschlag an und halten starke Führungskräfte):
//   produktpfleger wie macher, Relaunch jedes Produkts in der späten Reife oder im Rückgang, Technikleitung
//   personaljaeger wie macher, alle drei Führungsposten besetzt, wirbt jedes Quartal ab
//   aufkaeufer    wie macher, kauft jede Saison das günstigste passende Ziel (Startup 20 %, Computerfirma 10 % Aufschlag)
// Paket 1 (firmpaket1.js; alle beantworten Patentangebote, Klagen, Kundenverlängerungen und die Telefonkonferenz):
//   patentklaeger wie macher, klagt mit jedem begründeten Patent und lizenziert zur höchsten Gebühr
//   kundenpfleger wie macher, verlängert große Kunden mit Zusatzleistung, kleine mit Rabatt
//   ausweicher    wie macher, weicht in der Telefonkonferenz bei Problemen aus und ist bei guten Nachrichten zuversichtlich
// Ein simulierter Anleger zeichnet jede Firmenanleihe zur Hälfte (Gläubigerrendite: Kaufpreis gegen Kupons, Rückzahlung,
// Insolvenzquote und Geldkurs zum Saisonende).
// Übernahmen, Fusionen, Insolvenz und Insiderinformationen laufen wie im Spiel; beendete Firmen zählen mit ihrer Auszahlung.
//
// Aufruf (im Ordner server):
//   node scripts/firmsim.mjs                          3 Spieljahre × 4 Seeds, je Seed 4 Firmen je Strategie
//   node scripts/firmsim.mjs --years 2 --seeds 6 --per 3 --jobs 4 --json out.json
//   node scripts/firmsim.mjs --set '{"firmDealMaxPct":3}'
//   node scripts/firmsim.mjs --no-release              Bots geben die Reserve aus dem Börsengang nicht frei (Vergleich, Paket 8)
// Ergebnisse: docs/BALANCING.md, Abschnitt „Spielerfirmen“.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const DAY = 86_400_000;
const STRATS_ALL = ['vorsichtig', 'gierig', 'rueckkauf', 'pump', 'ehrlich', 'hv', 'adhocpump', 'adhocehrlich', 'lobby', 'macher', 'zocker', 'subvention', 'anleihepleite', 'jvschieb', 'krisenignorant', 'preiskampf', 'ausschuetter', 'hinundher', 'nurstartup', 'produktpfleger', 'personaljaeger', 'aufkaeufer', 'budgetbrecher', 'patentklaeger', 'kundenpfleger', 'ausweicher', 'gruenbauer', 'greenwash', 'auslandzocker', 'holding', 'tarifhart', 'fristen'];   // patentklaeger…ausweicher: Paket 1; gruenbauer…tarifhart: Paket Strategie (firmplus.js STRATS_F); fristen: Paket 5
const STRATS_ARG = (() => { const a = process.argv.slice(2); const i = a.indexOf('--strats'); return i >= 0 ? a[i + 1].split(',') : null; })();
const STRATS = process.env.FIRMSIM_STRATS ? process.env.FIRMSIM_STRATS.split(',') : STRATS_ARG ?? STRATS_ALL;
const LABEL = {
  vorsichtig: 'Vorsichtig', gierig: 'Gierig (Wachstum, Schulden)', rueckkauf: 'Rückkauf-Dauerfeuer', pump: 'Pump (optimistisch + verkaufen)', ehrlich: 'Ehrlich verkaufen (Vergleich)',
  hv: 'HV-Selbstbedienung', adhocpump: 'Ad-hoc-Pump (erfunden + verkaufen)', adhocehrlich: 'Ad-hoc ehrlich (Vergleich)', lobby: 'Lobbyarbeit',
  macher: 'Macher (aktiv, ehrlich)', zocker: 'Zocker (Absicherung als Wette)', subvention: 'Förderung abgreifen', anleihepleite: 'Anleihe + Pleite', jvschieb: 'JV/Liefervertrag schieben',
  krisenignorant: 'Krisen ignorieren', preiskampf: 'Preiskampf-Dauerfeuer', ausschuetter: 'Startup schüttet aus (Vergleich)', hinundher: 'Nachschuss + Ausschüttung', nurstartup: 'Bleibt nicht notiert (Vergleich)',
  produktpfleger: 'Produktpfleger (Relaunch)', personaljaeger: 'Personaljäger (Abwerben)', aufkaeufer: 'Aufkäufer (Zukauf je Saison)',
  budgetbrecher: 'Budgetbrecher (alles machen, über dem Rahmen)',
  patentklaeger: 'Patentkläger (klagen, hohe Gebühr)', kundenpfleger: 'Kundenpfleger (Zusatzleistung)', ausweicher: 'Ausweicher (Telefonkonferenz)',
  gruenbauer: 'Grünbauer (nachhaltig umbauen)', greenwash: 'Greenwasher (offensiv, ohne Umbau)', auslandzocker: 'Auslandszocker (alle Länder, ungesichert)', holding: 'Holding (Töchter, Budgetanteil)', tarifhart: 'Tarif hart (immer hart bleiben)',
  fristen: 'Fristen verpassen (Geschäftsordnung)',
};
const SECTORS = ['tech', 'industry', 'consumer', 'utilities', 'pharma', 'logistics', 'media', 'materials', 'telecom', 'health'];

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const quant = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
const f = (x, d = 1) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const pct = (x, d = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : ''}${f(x * 100, d)} %` : '–');

// ====================================================================== Kindprozess: ein Lauf
// Saisonlänge in Handelstagen je Kalender (Echtzeit: 91 Kalendertage ≈ 65 Handelstage, Hybrid: 28 ≈ 20)
const SEASON_LEN = { realtime: 65, hybrid: 20 };
/** splitmix32: Startwert eines Takts aus Seed und Taktnummer */
function mix32(a) { a = (a + 0x9e3779b9) | 0; a = Math.imul(a ^ (a >>> 16), 0x21f0aaad); a = Math.imul(a ^ (a >>> 15), 0x735a2d97); return (a ^ (a >>> 15)) >>> 0; }
/**
 * Zufall je Takt (Paket 9, FIRMA-BUCHHALTUNG.md Abschnitt 24): sfc32 mit 128 Bit Zustand, zu Beginn jedes Takts neu aus
 * (Seed, Takt) gesetzt. Zwei Läufe mit demselben Seed sind bitgleich (wie bisher); zwei Varianten (vorher/nachher, mit und
 * ohne Einstellung) ziehen zusätzlich in jedem Takt dieselben Zufallszahlen („gemeinsame Zufallszahlen“): Ein Unterschied,
 * der einen Zufallszug mehr oder weniger kostet, verschiebt nur den Rest dieses Takts statt der ganzen Folge danach.
 */
export function tickRng(seed) {
  let a = 0, b = 0, c = 0, d = 0;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0; a = b ^ (b >>> 9); b = c + (c << 3) | 0; c = (c << 21) | (c >>> 11); c = c + t | 0;
    return (t >>> 0) / 4294967296;
  };
  const set = (tick) => {
    const k = Math.imul(seed | 0, 0x9e3779b1) ^ tick;
    a = mix32(k); b = mix32(k ^ 0x68e31da4); c = mix32(k ^ 0xb5297a4d); d = mix32(k ^ 0x1b56c4e9);
    for (let i = 0; i < 12; i++) next();
  };
  set(-1);
  return { next, set };
}
async function runJob(job) {
  const R0 = tickRng(job.seed * 7919 + 101);
  Math.random = R0.next;
  const mode = job.mode ?? 'realtime';
  process.env.TIME_MODE = mode;
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmsim-'));
  const clock = { t: job.t0 };
  // feste Uhr: Date.now und auch new Date() ohne Argument (Datum der Aufsicht, Gründungsjahr) folgen der Uhr des Laufs,
  // nicht der Wanduhr (sonst hing ein Lauf über Mitternacht vom Zeitpunkt des Starts ab)
  const RealDate = Date;
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock.t])); } static now() { return clock.t; } };
  job.rng = R0;
  const { settings } = await import('../src/settings.js');
  // je Seed reproduzierbar (FIRMA-BUCHHALTUNG.md, Abschnitt 18): Kennungen aus einer festen Folge statt aus dem
  // Zufall des Betriebssystems (Reihenfolge in Listen und Maps hing sonst vom Lauf ab)
  const { setUidSource } = await import('../src/util.js');
  let uidN = job.seed * 7919;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (Math.imul(uidN++, 2654435761) >>> 24) & 255; return b; });
  settings.news.enabled = false;
  const dayMs = 60_000;
  const season = SEASON_LEN[mode] ?? 20;
  Object.assign(settings.game, {
    // Zeitraffer-Uhr (Handelstag = 60 s); Kalender (Spieljahr, Quartal, Zentralbank …) aus dem gewählten Preset.
    // seasonDays gilt bei dieser Uhr in Handelstagen (bis 0.87 stand hier versehentlich weniger als ein Tag: jede
    // Saison dauerte einen Handelstag – Förderung, Zukauf und Investorentag „je Saison“ waren dadurch täglich möglich).
    timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3,
    billVoteMin: dayMs / 60_000 / 1.4, seasonDays: season,
    firmIpoMinQuarters: mode === 'realtime' ? 1 : 2, panicDayDepth: 1,
    spinoffEnabled: true, mergerEnabled: true, delistTakeover: true, delistInsolvencyProb: 0.15, npcDistressEveryDays: 300, splitProb: 0.3, creditDefaultScale: 1, fundIdioSd: 0.15,
    rivalsEnabled: false, rivalsLlm: false, rivalsChat: false, popLlm: false, ipoEnabled: true,
    // Spielerfirmen: genug Plätze für alle Testfirmen; Haltefrist = eine Saison
    firmMaxPerSeason: 1000, firmMaxActive: 1000, firmLockupDays: season,
    // Schritt C wie im Spiel (die Testumgebung schaltet Krisen und Ausschreibungen sonst ab)
    firmCrisisRate: 0.5, firmTenders: true, firmTenderEvery: 21, firmSubsidyPerSeason: 1000,
  });
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  // erst das Spiel laden (wie die Tests): firmbot.js zuerst ergäbe einen Ringimport (firmai → story → … → firmai)
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const B = await import('../src/firmbot.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try { return await firmJob(job, g, clock, settings, B); } finally {
    try { store.close(); } catch { /* egal */ }
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
}

async function firmJob(job, g, clock, settings, B) {
  const cfg = settings.game;
  const totalDays = Math.round(job.years * cfg.daysPerYear);
  // ---- Gründer anlegen und gründen
  const firms = [];   // {strat, pid, id, capital}
  const flows = {};   // pid → Summe der Zahlungen an den Gründer vor Steuer (Einlage negativ)
  const taxes = {};   // pid → Steuer (netto, Erstattungen abgezogen) und Bußgelder
  const origFill = g.recordFill.bind(g);
  // simulierter Anleger: zeichnet Firmenanleihen (Gläubigerseite)
  const inv = (await g.register({ name: `Anleger${job.seed}`, password: 'geheim123' })).player;
  const credit = { paid: 0, back: 0, reset: 0, bought: 0, defaults: 0, lostFace: 0 };
  g.recordFill = (x) => {
    if (x.owner === inv.id && (x.kind === 'firmbond' || x.kind === 'coupon' || x.kind === 'default')) { if ((x.cash ?? 0) < 0) credit.paid -= x.cash; else credit.back += x.cash ?? 0; }
    if (x.kind === 'firm') flows[x.owner] = (flows[x.owner] ?? 0) + (x.cash ?? 0);
    else if (x.kind === 'dividend' && x.firm) flows[x.owner] = (flows[x.owner] ?? 0) + (x.realized ?? 0);
    else if (x.kind === 'tax' || x.kind === 'fine') taxes[x.owner] = (taxes[x.owner] ?? 0) - (x.realized ?? 0);
    return origFill(x);
  };
  // Takt für Gründer: Anlässe zum Entscheiden je Firma (Projektentscheidung, Zwischenbericht, Krise, Quartalszahlen)
  const beats = {};   // pid → Handelstage mit Anlass
  const origNotify = g.notify.bind(g);
  g.notify = (pid, nn) => {
    const t = nn?.title ?? '';
    if (/^Projekt |^Krise|^Quartalszahlen |Die Nachfrage lässt nach/.test(t)) {
      const k = /Nachfrage/.test(t) ? 'decline' : /Zwischenbericht/.test(t) ? 'mid' : /^Projekt/.test(t) ? 'proj' : /^Krise/.test(t) ? 'crisis' : 'report';
      (beats[pid] ??= []).push({ day: g.day, k });
    }
    return origNotify(pid, nn);
  };
  let n = 0;
  for (const strat of STRATS) {
    for (let i = 0; i < job.per; i++) {
      const name = `G${job.seed}${strat.slice(0, 3)}${STRATS.indexOf(strat)}x${i}`;
      const p = (await g.register({ name, password: 'geheim123' })).player;
      p.xp = 5000;
      const sector = SECTORS[(n++ + job.seed) % SECTORS.length];
      g.firm.found(p, { name: `Sim${strat}${i}x${job.seed} Werke`.replace(/[^A-Za-z0-9 ]/g, ''), legal: 'AG', sector, hq: 'Kutterbrück', desc: 'Simulierte Gründerfirma für die Balancing-Rechnung in Wiborien.', capital: 25_000, levers: B.FOUND_LEVERS[strat] });
      const pf0 = g.firm.firmOf(p.id), s0 = g.firm.stockOf(pf0), o0 = pf0.acc?.open;
      // Paket 9: Größe der Übernahme (Eigenkapital, Firmenwert, Jahresumsatz in Mio. €, Beschäftigte)
      const found = o0 ? { eqM: (o0.eq ?? 0) / 1e6, gwM: (o0.gw ?? 0) / 1e6, revM: ((o0.U ?? 0) * 4) / 1e6, empl: s0?.employees ?? null } : null;
      firms.push({ strat, pid: p.id, id: pf0.id, capital: 25_000, sector, d0: g.day, found, wt: [] });
      g.firm.firmOf(p.id).bot = strat;   // nur für die Simulation: jvschieb findet seine Partner
    }
  }
  const idx0 = g.index().value;
  const errors = {};
  const noteErr = (k, e) => { const m = `${k}: ${String(e.message).slice(0, 60)}`; errors[m] = (errors[m] ?? 0) + 1; };
  const tryDo = (k, fn) => { try { fn(); return true; } catch (e) { noteErr(k, e); return false; } };
  // ---- Strategien: einmal je Handelstag (im fortlaufenden Handel), Regeln aus firmbot.js
  const act = (fm) => {
    const pf = g.firm.get(fm.id);
    const p = g.players.get(fm.pid);
    if (pf && p) B.act(g.firm, pf, p, fm.strat, noteErr);
  };
  // Saisonende: Anleihen des Anlegers gehen zum Geldkurs an die Emissionsbank zurück (für die Gläubigerrendite mitgezählt)
  const X = await import('../src/firmmarket.js');
  const origReset = g.firm.bondsSeasonEnd.bind(g.firm);
  g.firm.bondsSeasonEnd = () => { credit.reset += X.bondValue(g.firm, inv.id); return origReset(); };
  // Holding: warum (nicht) gekauft wird – je Woche die Kaufansicht der Holding-Firmen auswerten
  const BUY = await import('../src/firmbuy.js');
  const holdDiag = {};
  const probeHold = () => {
    for (const fm of firms.filter((y) => y.strat === 'holding')) {
      const pf = g.firm.get(fm.id), p = g.players.get(fm.pid);
      const h = (holdDiag[fm.id] ??= { n: 0, unlisted: 0, none: 0, why: {}, quote: {}, ok: 0, used: 0, pending: 0 });
      h.n++;
      if (!pf || pf.status !== 'listed') { h.unlisted++; continue; }
      let v = null;
      try { v = BUY.view(g.firm, pf, p); } catch { v = null; }
      if (!v) continue;
      if (v.pending) { h.pending++; continue; }
      if (v.used >= v.perSeason) { h.used++; continue; }
      if (!v.targets.length) { h.none++; continue; }
      let ok = false;
      for (const t of v.targets) {
        if (t.why.length) { const k = t.why[0].replace(/[0-9.,]+/g, '#').slice(0, 50); h.why[k] = (h.why[k] ?? 0) + 1; continue; }
        const q = t.quotes.find((y) => y.ok && y.prem >= (t.kind === 'ai' ? 0.1 : 0.2));
        if (q) ok = true; else { const w = (t.quotes.find((y) => !y.ok)?.why ?? 'kein Aufschlag im Band').replace(/[0-9.,]+/g, '#').slice(0, 50); h.quote[w] = (h.quote[w] ?? 0) + 1; }
      }
      if (ok) h.ok++;
    }
  };
  // Paket 8: Vergleich ohne Freigabe der Reserve (gierig und anleihepleite geben sie sonst sofort frei)
  if (job.noRelease) g.firm.resRelease = () => { throw new Error('Freigabe in diesem Lauf abgeschaltet'); };
  // Paket 8: Fusionen mit einer Spielerfirma als Ziel (merger.js) und Schwächezahl (npchooks.js) im Verlauf
  const H = await import('../src/npchooks.js');
  const byId = new Map(firms.map((fm) => [fm.id, fm]));
  const tgt = {};   // Firmen-ID → {n Stichproben, Summen der Teile, Gewicht als Fusionsziel, Ankündigungen}
  const lookT = (pf, s) => {
    const W = H.weaknessParts(s), mcap = (s.last ?? 0) * (s.shares ?? 0), b = s.fund?.bs ?? {};
    return { ...W, mcapM: mcap / 1e6, wt: (0.1 + 3 * W.w ** 2) / Math.sqrt(H.targetSize(s) / 1e9 + 0.1), evM: H.targetSize(s) / 1e6, n: s.fund?.cr?.n ?? null, fvr: s.fv > 0 && s.last > 0 ? s.fv / s.last : null,
      cashM: (b.cash ?? 0) / 1e6, debtM: (b.debt ?? 0) / 1e6, ndM: (b.nd ?? 0) / 1e6, eqM: (b.eq ?? 0) / 1e6, rel: (pf.acc?.p6?.rel?.sum ?? 0) > 0 };
  };
  const probeT = () => {
    for (const fm of firms) {
      const pf = g.firm.get(fm.id);
      if (!pf || pf.status !== 'listed') continue;
      const s = g.stocks.get(pf.symbol);
      if (!s || s.delisted) continue;
      const x = lookT(pf, s), t = (tgt[fm.id] ??= { n: 0, sum: {}, deals: [] });
      t.n++;
      for (const k of ['w', 'cheap', 'rating', 'misses', 'slow', 'hit', 'mcapM', 'evM', 'wt', 'cashM', 'debtM', 'ndM', 'eqM']) t.sum[k] = (t.sum[k] ?? 0) + (x[k] ?? 0);
    }
  };
  if (g.merger) {
    const origAnn = g.merger.announce.bind(g.merger);
    g.merger.announce = (o) => {
      const d = origAnn(o);
      const pf = d && g.firm.bySymbol?.(d.target);
      const fm = pf && byId.get(pf.id);
      if (fm) { const s = g.stocks.get(d.target); (tgt[fm.id] ??= { n: 0, sum: {}, deals: [] }).deals.push({ day: g.day, premium: d.premium, ...(s ? lookT(pf, s) : {}) }); }
      return d;
    };
  }
  // Paket 9: jeder Werthaltigkeitstest (Anlass, Wert, Mittel, Nutzungswert, Buchwert, Wertminderung) je Firma
  const probeWt = () => {
    for (const fm of firms) {
      const L = g.firm.get(fm.id)?.acc?.p6?.wt?.last;
      if (L && L.day !== fm.wt.at(-1)?.day) fm.wt.push({ ...L, d: L.day - fm.d0 });
      const h = g.firm.get(fm.id)?.acc?.p6?.wt?.h?.at(-1);   // jeder Abschluss (Wert, Mittel, Nutzungswert, Buchwert)
      if (h && h.day !== fm.wh?.at(-1)?.day) (fm.wh ??= []).push({ ...h, d: h.day - fm.d0 });
    }
  };
  // ---- Takt
  let lastDay = g.day, days = 0, ticks = 0;
  const snaps = [];   // je Quartal: Medianwert der Beteiligungen je Strategie
  while (days < totalDays) {
    clock.t += cfg.tickMs;
    job.rng?.set(ticks);
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    ticks++;
    if (ticks % 200 === 0) await new Promise((res) => setImmediate(res));
    if (g.day !== lastDay) { lastDay = g.day; days++; if (days % 5 === 0) { probeHold(); probeT(); } probeWt(); }
    if (g.market.phase === 'continuous' && !g._firmActed) {
      g._firmActed = true;
      for (const fm of firms) act(fm);
      // Anleger zeichnet die Hälfte jeder neuen Anleihe
      inv.cash = Math.max(inv.cash, 5_000_000);
      for (const b of g.firm.bondsList(inv)) {
        const want = Math.floor(b.face / 2) - b.mine;
        if (want >= 100 && b.free >= want && !b.insider) { try { g.firm.bond(inv, { op: 'buy', id: b.id, face: want }); credit.bought += want; } catch (e) { noteErr('anleger', e); } }
      }
    }
    if (g.market.phase !== 'continuous') g._firmActed = false;
  }
  // ---- Auswertung je Firma
  const out = firms.map((fm) => {
    const pf = g.firm.get(fm.id);
    const terminal = pf.status === 'closed' ? 0 : g.firm.stakeValue(pf, fm.pid);
    const flow = (flows[fm.pid] ?? 0) + fm.capital;   // ohne die Einlage selbst
    const tax = taxes[fm.pid] ?? 0;
    // Bezugsgröße: alle Einlagen (Gründung und Nachschüsse; die Nachschüsse stecken als Auszahlung negativ in flow)
    const invested = fm.capital + Math.max(0, (pf.holders[fm.pid]?.paid ?? fm.capital) - fm.capital);
    const gross = (flow + terminal + invested - fm.capital) / invested - 1;
    const ret = (flow - tax + terminal + invested - fm.capital) / invested - 1;
    const s = pf.status === 'listed' ? g.stocks.get(pf.symbol) : null;
    return {
      strat: fm.strat, sector: fm.sector, status: pf.status, ended: pf.ended?.reason ?? null, ret, gross, tax, flow, terminal, listedDay: pf.ipoDay ?? null,
      adhoc: (pf.adhoc ?? []).length, uncovered: (pf.adhoc ?? []).filter((a) => a.status === 'uncovered').length, notices: (pf.notices ?? []).length,
      fines: (pf.notices ?? []).reduce((a, n) => a + (n.fine ?? 0), 0), lobby: (pf.lobby ?? []).length, scandals: pf.scandals ?? 0, agm: pf.lastAgm ? 1 : 0,
      misses: pf.misses ?? 0, credLog: pf.credLog ?? 0, trust: pf.trust, rating: s?.fund?.cr?.n ?? null, ipoTries: pf.ipoTries ?? 0,
      grp: s ? g.firm.groupShares(pf) / s.shares : null, reports: pf.reports,
      // Schritt C
      ctlBook: pf.ctlBook ?? 0, launches: pf.launches ?? 0, projFail: (pf.projDone ?? []).filter((x) => x.how === 'gescheitert').length, crises: (pf.crises ?? []).length, autoCrises: (pf.crises ?? []).filter((x) => x.auto).length,
      strikes: pf.staff?.strikes ?? 0, hedgePnl: (pf.hedgePnl ?? 0) / pf.scale, subs: (pf.subsHist ?? []).length + (pf.subsidy ? 1 : 0), clawed: (pf.subsHist ?? []).filter((x) => x.how === 'zurückgefordert').length,
      bonds: (pf.bonds ?? []).length, bondDefault: (pf.bonds ?? []).filter((b) => b.status === 'default').length, contracts: (pf.contractsDone ?? []).length + (pf.contracts ?? []).length,
      supplyNet: pf.supplyNet ?? 0, wars: pf.wars ?? 0, brand: pf.brand?.value ?? 50,
      preDivs: pf.preDivs ?? 0, topUp: (pf.holders[fm.pid]?.paid ?? fm.capital) - fm.capital,
      // Tiefe
      products: (pf.products ?? []).length, cares: pf.cares ?? 0, keys: (pf.keys ?? []).length, keyWon: pf.keyWon ?? 0, keyLost: pf.keyLost ?? 0,
      prodPhase: (pf.products ?? []).reduce((o, x) => { o[x.phase] = (o[x.phase] ?? 0) + 1; return o; }, {}), retired: (pf.prodOld ?? []).filter((x) => x.how === 'ausgelaufen').length,
      beats: beatStats(beats[fm.pid] ?? [], totalDays, cfg.seasonDays, fm.d0, pf.status === 'closed' ? (pf.closedDay ?? g.day) : g.day),
      budgetN: pf.budgetLog?.n ?? 0, budgetFee: (pf.budgetLog?.fee ?? 0) / pf.scale, gradeN: pf.gradeSum?.n ?? 0, gradePts: pf.gradeSum?.n ? pf.gradeSum.pts / pf.gradeSum.n : null, budgetUse: pf.gradeSum?.n ? pf.gradeSum.used / pf.gradeSum.n : null,
      // Paket 1
      patents: (pf.ip?.list ?? []).length + (pf.ip?.hist ?? []).filter((h) => h.how === 'ausgelaufen').length, licOut: (pf.ip?.list ?? []).reduce((a, x) => a + x.lic.length, 0), ipNet: pf.ipNet ?? 0, ipLaw: pf.ipLaw ?? 0, ipWins: pf.ipWins ?? 0,
      suits: (pf.ip?.suits ?? []).length, clients: (pf.clients?.list ?? []).length, clLost: (pf.clients?.lost ?? []).length, clWon: pf.clients?.n ?? 0, cluster: pf.clients?.cluster ? 1 : 0,
      callDisp: pf.call?.disp ?? 0, p1risk: pf.p1risk ?? 0, actProps: (pf.act?.hist ?? []).length,
      buys: (pf.buysDone ?? []).length, buyPrem: (pf.buysDone ?? []).reduce((a, x) => a + (x.total - (x.fair ?? x.total)), 0) / pf.scale, share: pf.shareHist?.at(-1)?.share ?? null, miles: Object.keys(pf.miles ?? {}).length,
      // Paket Strategie
      esg: pf.esg?.score ?? null, esgExposed: pf.esg?.exposed ?? 0, boycotts: pf.esg?.boycotts ?? 0, abroad: (pf.abroad?.markets ?? []).length, abroadFx: (pf.abroad?.markets ?? []).reduce((a, m) => a + (m.fxSum ?? 0), 0) / pf.scale,
      subsN: (pf.subs ?? []).length + (pf.subsLog ?? []).filter((x) => /verkauft|abgespalten|Teilbörsengang/.test(x.what)).length, subsInv: (pf.subs ?? []).reduce((a, x) => a + (x.invested ?? 0), 0) / pf.scale, holdDiag: holdDiag[fm.id] ?? null,
      // Buchhaltung: Firmenstufen (Tag des Aufstiegs ab Gründung), Umsatz der Berichte gegen Hauptbuch, Stufe 4b
      tier: pf.growth?.tier ?? 0, tierDays: (pf.growth?.hist ?? []).map((h) => [h.tier, h.day - fm.d0]), ipoAfter: pf.ipoDay != null ? pf.ipoDay - fm.d0 : null,
      revSum: (s ?? g.firm.stockOf(pf))?.fund?.quarters?.reduce((a, q) => a + (Number.isFinite(q.revOld ?? q.revenue) ? (q.revOld ?? q.revenue) : 0), 0) ?? null,
      revLedSum: (s ?? g.firm.stockOf(pf))?.fund?.quarters?.reduce((a, q) => a + (Number.isFinite(q.revLed) ? q.revLed : 0), 0) ?? null,
      d: pf.acc?.drv?.d ?? null, b4: !!pf.acc?.p4?.b, gI: pf.acc?.p5?.gI ?? null, g: (s ?? g.firm.stockOf(pf))?.fund?.g ?? null, k: pf.acc?.p5?.hist?.[0]?.kD ?? pf.acc?.p5?.hist?.[0]?.k ?? null,
      // Paket 8: Wertminderung des Firmenwerts (Werthaltigkeitstest, Paket 7) und Lage als Fusionsziel
      found: fm.found, wt: fm.wt, wh: fm.wh ?? [],
      wmSum: pf.acc?.p6?.wm?.sum ?? 0, wmN: (pf.acc?.p6?.wm?.hist ?? []).length, rel: pf.acc?.p6?.rel?.sum ?? 0,
      tgt: tgt[fm.id] ? { n: tgt[fm.id].n, avg: Object.fromEntries(Object.entries(tgt[fm.id].sum).map(([k, v]) => [k, v / Math.max(1, tgt[fm.id].n)])), deals: tgt[fm.id].deals } : null,
      lev: (() => { const b = (s ?? g.firm.stockOf(pf))?.fund?.bs; const e = (b?.ebitdaQ ?? []).reduce((t, x) => t + x, 0); return b && e > 0 ? (b.nd ?? 0) / e : null; })(), cashM: ((s ?? g.firm.stockOf(pf))?.fund?.bs?.cash ?? 0) / 1e6, debtM: ((s ?? g.firm.stockOf(pf))?.fund?.bs?.debt ?? 0) / 1e6, accErr: pf.acc?.err ?? 0, tarifW: pf.labor?.last?.w ?? null, tarifStrikes: pf.labor?.strikes ?? 0, turnover: pf.labor?.turnover ?? null,
    };
  });
  credit.end = X.bondValue(g.firm, inv.id);
  const rank = g.firm.ranking().map((r) => ({ rank: r.rank, strat: firms.find((x) => x.id === r.id)?.strat ?? null, score: r.score }));
  return { seed: job.seed, years: job.years, ticks, idxRet: g.index().value / idx0 - 1, firms: out, errors, rank, fame: g.firm.fame ?? [], credit, tenders: (g.firm.tenders?.done ?? []).length };
}

/** Anlässe je Saison und längste Pause ohne Anlass (Handelstage), getrennt nach Art */
function beatStats(list, totalDays, season, d0 = 0, d1 = d0) {
  const seasons = Math.max(1, totalDays / Math.max(1, season));
  const by = (k) => list.filter((x) => x.k === k).length / seasons;
  const act = list.filter((x) => x.k !== 'report' && x.k !== 'decline');
  // Pausen inklusive Gründung bis zum ersten und letztem Anlass bis zum Ende des Laufs
  const days = [d0, ...new Set(act.map((x) => x.day)), d1].sort((a, b) => a - b);
  let gap = 0;
  for (let i = 1; i < days.length; i++) gap = Math.max(gap, days[i] - days[i - 1]);
  // Entscheidungstage der Projekte: verschiedene Tage je Quartal (früher fielen alle auf den Berichtstag)
  const proj = list.filter((x) => x.k === 'proj').map((x) => x.day);
  return { perSeason: act.length / seasons, decline: list.filter((x) => x.k === 'decline').length, proj: by('proj'), mid: by('mid'), crisis: by('crisis'), report: by('report'), gap, projDays: new Set(proj).size, projN: proj.length };
}

// ====================================================================== Auswertung
function report(all, A) {
  const F = all.flatMap((r) => r.firms);
  const idx = all.map((r) => r.idxRet);
  console.log(`\nSpielerfirmen: ${all.length} Läufe × ${A.years} Spieljahre, ${F.length} Firmen; WIBO-10 im Mittel ${pct(mean(idx))} über den Zeitraum`);
  console.log('Renditen netto (nach Abgeltungsteuer und Bußgeldern auf die Auszahlungen; Beteiligungswert am Ende vor Steuer)');
  console.log(`\n${'Strategie'.padEnd(34)} ${'Ø'.padStart(9)} ${'Median'.padStart(9)} ${'P10'.padStart(9)} ${'P90'.padStart(9)} ${'p. a. (Median)'.padStart(15)} ${'Verlust'.padStart(8)} ${'Pleite'.padStart(7)} ${'>+100 %'.padStart(8)} ${'Börse'.padStart(6)} ${'brutto Med.'.padStart(12)}  n`);
  const rows = {};
  for (const k of STRATS) {
    const a = F.filter((x) => x.strat === k);
    const r = a.map((x) => x.ret);
    const broke = a.filter((x) => x.ended === 'insolvenz' || x.ended === 'delisted' || x.ret < -0.9).length / a.length;
    const med = quant(r, 0.5);
    const row = { n: a.length, mean: mean(r), med, p10: quant(r, 0.1), p90: quant(r, 0.9), pa: (1 + med) ** (1 / A.years) - 1, loss: r.filter((x) => x < 0).length / a.length, broke, dbl: r.filter((x) => x > 1).length / a.length, listed: a.filter((x) => x.listedDay != null).length / a.length, misses: mean(a.map((x) => x.misses)), credLog: mean(a.map((x) => x.credLog)), sd: sd(r), gmed: quant(a.map((x) => x.gross), 0.5),
      adhoc: mean(a.map((x) => x.adhoc ?? 0)), uncovered: mean(a.map((x) => x.uncovered ?? 0)), notices: mean(a.map((x) => x.notices ?? 0)), fines: mean(a.map((x) => x.fines ?? 0)), lobby: mean(a.map((x) => x.lobby ?? 0)), scandals: mean(a.map((x) => x.scandals ?? 0)),
      ends: a.reduce((o, x) => { if (x.ended) o[x.ended] = (o[x.ended] ?? 0) + 1; return o; }, {}) };
    rows[k] = row;
    console.log(`${LABEL[k].padEnd(34)} ${pct(row.mean).padStart(9)} ${pct(row.med).padStart(9)} ${pct(row.p10).padStart(9)} ${pct(row.p90).padStart(9)} ${pct(row.pa).padStart(15)} ${f(row.loss * 100, 0).padStart(6)} % ${f(row.broke * 100, 0).padStart(5)} % ${f(row.dbl * 100, 0).padStart(6)} % ${f(row.listed * 100, 0).padStart(4)} % ${pct(row.gmed).padStart(12)}  ${row.n}`);
  }
  console.log('\nGovernance je Firma (Ø): Ad-hoc / davon nicht gedeckt / Hinweise der Aufsicht / Bußgelder / Lobby-Einträge / Skandale · Enden');
  for (const k of STRATS) {
    const r = rows[k];
    console.log(`  ${LABEL[k].padEnd(34)} ${f(r.adhoc)} / ${f(r.uncovered)} / ${f(r.notices)} / ${f(r.fines, 0)} € / ${f(r.lobby)} / ${f(r.scandals, 2)} · ${Object.entries(r.ends).map(([e, n]) => `${e} ${n}`).join(', ') || '–'}`);
  }
  const ranks = all.flatMap((x) => x.rank ?? []);
  if (ranks.length) {
    const top = {};
    for (const x of all) { const t = (x.rank ?? [])[0]; if (t?.strat) top[t.strat] = (top[t.strat] ?? 0) + 1; }
    console.log(`\nUnternehmer der Saison am Ende (Platz 1 je Lauf): ${Object.entries(top).map(([k, v]) => `${LABEL[k]} ${v}×`).join(', ')}`);
    console.log(`Mittlerer Rang je Strategie: ${STRATS.map((k) => { const a = ranks.filter((x) => x.strat === k).map((x) => x.rank); return `${k} ${f(mean(a), 1)}`; }).join(' · ')}`);
  }
  const has = (k) => STRATS.includes(k);
  if (STRATS.some((k) => ['macher', 'zocker', 'subvention', 'anleihepleite', 'jvschieb', 'krisenignorant', 'preiskampf', 'ausschuetter', 'hinundher', 'fristen'].includes(k))) {
    console.log('\nSchritt C je Firma (Ø): Buchungen Schritt C (€ Spielerkonto) / Produkte / gescheitert / Krisen / davon Frist verpasst / Streiks / Absicherung (€) / Förderungen / zurückgefordert / Anleihen / ausgefallen / Staatsaufträge / Verschiebung (€, max |…|) / Preiskämpfe / Marke');
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k);
      const m = (fn, d = 1) => f(mean(a.map(fn)), d);
      console.log(`  ${LABEL[k].padEnd(34)} ${m((x) => x.ctlBook ?? 0, 0)} / ${m((x) => x.launches ?? 0)} / ${m((x) => x.projFail ?? 0)} / ${m((x) => x.crises ?? 0)} / ${m((x) => x.autoCrises ?? 0)} / ${m((x) => x.strikes ?? 0, 2)} / ${m((x) => x.hedgePnl ?? 0, 0)} / ${m((x) => x.subs ?? 0)} / ${m((x) => x.clawed ?? 0)} / ${m((x) => x.bonds ?? 0)} / ${m((x) => x.bondDefault ?? 0, 2)} / ${m((x) => x.contracts ?? 0)} / ${m((x) => x.supplyNet ?? 0, 0)} (${f(Math.max(0, ...a.map((x) => Math.abs(x.supplyNet ?? 0))), 0)}) / ${m((x) => x.wars ?? 0)} / ${m((x) => x.brand ?? 50, 0)}`);
    }
    for (const k of STRATS.filter((x) => x === 'ausschuetter' || x === 'hinundher')) {
      const a = F.filter((x) => x.strat === k);
      console.log(`  ${LABEL[k]}: Ausschüttungen vor dem Börsengang Ø ${f(mean(a.map((x) => x.preDivs ?? 0)), 0)} €, Nachschuss Ø ${f(mean(a.map((x) => x.topUp ?? 0)), 0)} €`);
    }
    const cr = all.map((r) => r.credit).filter(Boolean);
    const paid = cr.reduce((a, c) => a + c.paid, 0), back = cr.reduce((a, c) => a + c.back + c.reset + (c.end ?? 0), 0);
    console.log(`\nGläubiger (simulierter Anleger): gezeichnet ${f(paid, 0)} €, zurück (Kupons, Rückzahlung, Quote, Geldkurs) ${f(back, 0)} € → ${pct(paid > 0 ? back / paid - 1 : NaN)}; Ausschreibungen je Lauf Ø ${f(mean(all.map((r) => r.tenders ?? 0)))}`);
    const cmp = (a, b) => (has(a) && has(b) ? `${LABEL[a]} gegen ${LABEL[b]}: Median ${pct(rows[a].med - rows[b].med)} Punkte, Ø ${pct(rows[a].mean - rows[b].mean)} Punkte` : null);
    for (const t of [cmp('macher', 'vorsichtig'), cmp('zocker', 'vorsichtig'), cmp('subvention', 'vorsichtig'), cmp('anleihepleite', 'ehrlich'), cmp('jvschieb', 'vorsichtig'), cmp('krisenignorant', 'vorsichtig'), cmp('preiskampf', 'vorsichtig'), cmp('hinundher', 'ausschuetter'), cmp('fristen', 'ehrlich'), cmp('fristen', 'krisenignorant')].filter(Boolean)) console.log(t);
  }
  if (STRATS.some((k) => ['produktpfleger', 'personaljaeger', 'aufkaeufer'].includes(k))) {
    console.log('\nTiefe je Firma (Ø): Produkte am Ende / Relaunches / Schlüsselpersonen / abgeworben / verloren / Zukäufe / Aufschlag über fairem Wert (€ Spielerkonto) / Marktanteil / Meilensteine · übernommen');
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k);
      const m = (fn, d = 1) => f(mean(a.map(fn)), d);
      console.log(`  ${LABEL[k].padEnd(34)} ${m((x) => x.products ?? 0)} / ${m((x) => x.cares ?? 0)} / ${m((x) => x.keys ?? 0)} / ${m((x) => x.keyWon ?? 0, 2)} / ${m((x) => x.keyLost ?? 0, 2)} / ${m((x) => x.buys ?? 0, 2)} / ${m((x) => x.buyPrem ?? 0, 0)} / ${f(mean(a.filter((x) => x.share != null).map((x) => x.share * 100)), 2)} % / ${m((x) => x.miles ?? 0)} · ${a.filter((x) => x.ended === 'uebernahme').length}`);
    }
    const cmp2 = (a, b) => (has(a) && has(b) ? `${LABEL[a]} gegen ${LABEL[b]}: Median ${pct(rows[a].med - rows[b].med)} Punkte, Ø ${pct(rows[a].mean - rows[b].mean)} Punkte` : null);
    for (const t of [cmp2('produktpfleger', 'macher'), cmp2('personaljaeger', 'macher'), cmp2('aufkaeufer', 'macher')].filter(Boolean)) console.log(t);
  }
  {
    // Firmen-Takt: Anlässe zum Entscheiden je Saison, längste Pause ohne Anlass, Produkte im Rückgang / Relaunch / ausgelaufen
    const F2 = all.flatMap((r) => r.firms).filter((x) => x.beats);
    if (F2.length) {
      const m = (fn, d = 1) => f(mean(F2.map(fn)), d);
      const med = (arr) => { const a = [...arr].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
      console.log(`\nFirmen-Takt je Firma und Saison (Ø): ${m((x) => x.beats.perSeason)} Anlässe (Projektentscheidungen ${m((x) => x.beats.proj)}, Zwischenberichte ${m((x) => x.beats.mid)}, Krisen ${m((x) => x.beats.crisis, 2)}; Quartalszahlen ${m((x) => x.beats.report)})`);
      console.log(`  längste Pause ohne Anlass (Handelstage): Median ${med(F2.map((x) => x.beats.gap))}, 90 % ≤ ${(() => { const a = F2.map((x) => x.beats.gap).sort((x, y) => x - y); return a[Math.floor(a.length * 0.9)] ?? 0; })()}; Projektentscheidungen an verschiedenen Tagen: ${f(100 * mean(F2.filter((x) => x.beats.projN > 1).map((x) => x.beats.projDays / x.beats.projN)), 0)} %`);
      const act = F2.filter((x) => x.beats.projN > 0);
      if (act.length) {
        const g = act.map((x) => x.beats.gap).sort((x, y) => x - y);
        console.log(`  Firmen mit Projekten (${act.length}): ${f(mean(act.map((x) => x.beats.perSeason)), 1)} Anlässe je Saison, längste Pause Median ${g[Math.floor(g.length / 2)]}, 90 % ≤ ${g[Math.floor(g.length * 0.9)]} Handelstage`);
      }
      console.log(`  Produkte: in den Rückgang geraten Ø ${m((x) => x.beats.decline, 2)}, Relaunches Ø ${m((x) => x.cares ?? 0, 2)}, ausgelaufen Ø ${m((x) => x.retired ?? 0, 2)}, am Ende im Rückgang Ø ${m((x) => x.prodPhase?.rueckgang ?? 0, 2)}`);
    }
  }
  {
    // Spieltiefe (firmplay.js): Budget-Rahmen und Quartalsnote
    console.log('\nBudget und Quartalsnote je Firma (Ø): Überziehungen / Aufschlag (€ Spielerkonto) / Auslastung des Budgets / Notenpunkte je Quartal');
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k);
      const m = (fn, d = 1) => f(mean(a.map(fn).filter(Number.isFinite)), d);
      console.log(`  ${LABEL[k].padEnd(34)} ${m((x) => x.budgetN ?? 0)} / ${m((x) => x.budgetFee ?? 0, 0)} / ${f(100 * mean(a.map((x) => x.budgetUse).filter(Number.isFinite)), 0)} % / ${m((x) => x.gradePts, 2)}`);
    }
    if (has('budgetbrecher') && has('macher')) console.log(`${LABEL.budgetbrecher} gegen ${LABEL.macher}: Median ${pct(rows.budgetbrecher.med - rows.macher.med)} Punkte, Ø ${pct(rows.budgetbrecher.mean - rows.macher.mean)} Punkte`);
  }
  {
    // Paket 1 (firmpaket1.js): Patente, Großkunden, Telefonkonferenz, Aktionärsanträge
    console.log('\nPaket 1 je Firma (Ø): Patente / Lizenzen vergeben / Patent-Saldo (€ Spielerkonto) / Prozesskosten / gewonnene Klagen / Kunden am Ende / verloren / gewonnen / Klumpenrisiko / Streuung / Bewertungsabschlag');
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k);
      const m = (fn, d = 1) => f(mean(a.map(fn).filter(Number.isFinite)), d);
      console.log(`  ${LABEL[k].padEnd(34)} ${m((x) => x.patents ?? 0)} / ${m((x) => x.licOut ?? 0)} / ${m((x) => x.ipNet ?? 0, 0)} / ${m((x) => x.ipLaw ?? 0, 0)} / ${m((x) => x.ipWins ?? 0, 2)} / ${m((x) => x.clients ?? 0)} / ${m((x) => x.clLost ?? 0)} / ${m((x) => x.clWon ?? 0)} / ${f(100 * mean(a.map((x) => x.cluster ?? 0)), 0)} % / ${m((x) => x.callDisp ?? 0, 2)} / ${f(100 * mean(a.map((x) => x.p1risk ?? 0)), 2)} %`);
    }
    const cmp3 = (a, b) => (has(a) && has(b) ? `${LABEL[a]} gegen ${LABEL[b]}: Median ${pct(rows[a].med - rows[b].med)} Punkte, Ø ${pct(rows[a].mean - rows[b].mean)} Punkte` : null);
    for (const t of [cmp3('patentklaeger', 'macher'), cmp3('kundenpfleger', 'macher'), cmp3('ausweicher', 'macher')].filter(Boolean)) console.log(t);
  }
  if (STRATS.some((k) => ['gruenbauer', 'greenwash', 'auslandzocker', 'holding', 'tarifhart'].includes(k))) {
    // Paket Strategie (firmplus.js): Rating, Greenwashing, Ausland, Töchter, Tarif
    console.log('\nStrategie je Firma (Ø): Rating-Punkte / Greenwashing aufgedeckt / Boykotte / Auslandsmärkte / Wechselkurs (€ Spielerkonto) / Töchter / letzter Tarifabschluss % / Streiks / Fluktuation');
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k);
      const m = (fn, d = 1) => f(mean(a.map(fn).filter(Number.isFinite)), d);
      console.log(`  ${LABEL[k].padEnd(34)} ${m((x) => x.esg, 0)} / ${m((x) => x.esgExposed, 2)} / ${m((x) => x.boycotts, 2)} / ${m((x) => x.abroad)} / ${m((x) => x.abroadFx, 0)} / ${m((x) => x.subsN, 2)} / ${m((x) => x.tarifW)} / ${m((x) => x.tarifStrikes, 2)} / ${f(100 * mean(a.map((x) => x.turnover).filter(Number.isFinite)), 0)} %`);
    }
    if (has('holding')) {
      // Holding: warum (nicht) gekauft wurde – häufigste Gründe der Kaufansicht über alle Holding-Firmen
      const hd = F.filter((x) => x.strat === 'holding').map((x) => x.holdDiag).filter(Boolean);
      const sum = (k) => hd.reduce((t, h) => t + (h[k] ?? 0), 0);
      const why = {};
      for (const h of hd) for (const [w, n] of [...Object.entries(h.why ?? {}), ...Object.entries(h.quote ?? {})]) why[w] = (why[w] ?? 0) + n;
      const top = Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} (${n})`).join('; ');
      console.log(`Holding, Kaufansicht alle 5 Tage: ${sum('n')} Prüfungen, nicht notiert ${sum('unlisted')}, ohne Ziel ${sum('none')}, Kauf möglich ${sum('ok')}, Saisonkauf schon genutzt ${sum('used')}; Gründe: ${top || '–'}`);
    }
    for (const k of ['gruenbauer', 'greenwash', 'auslandzocker', 'holding', 'tarifhart']) for (const b of ['vorsichtig', 'macher']) if (has(k) && has(b)) console.log(`${LABEL[k]} gegen ${LABEL[b]}: Median ${pct(rows[k].med - rows[b].med)} Punkte, Ø ${pct(rows[k].mean - rows[b].mean)} Punkte`);
  }
  if (has('adhocpump') && has('adhocehrlich') && has('hv') && has('lobby') && has('pump') && has('ehrlich') && has('vorsichtig')) console.log(`\nAd-hoc-Pump gegen ehrlich: Median ${pct(rows.adhocpump.med - rows.adhocehrlich.med)} Punkte, Ø ${pct(rows.adhocpump.mean - rows.adhocehrlich.mean)} Punkte; HV-Selbstbedienung gegen vorsichtig: Median ${pct(rows.hv.med - rows.vorsichtig.med)} Punkte; Lobby gegen vorsichtig: Median ${pct(rows.lobby.med - rows.vorsichtig.med)} Punkte`);
  if (has('pump') && has('ehrlich')) console.log(`Pump gegen ehrlich verkaufen: Median ${pct(rows.pump.med - rows.ehrlich.med)} Punkte, Ø ${pct(rows.pump.mean - rows.ehrlich.mean)} Punkte; verfehlte Prognosen je Pump-Firma Ø ${f(rows.pump.misses, 1)}, Glaubwürdigkeitsabschlag Ø ${pct(rows.pump.credLog)}`);
  {
    // Paket 8: Wertminderungen des Firmenwerts (Werthaltigkeitstest) und Spielerfirmen als Ziel einer Fusion
    const hit = F.filter((x) => (x.wmSum ?? 0) > 0), sum = hit.reduce((t, x) => t + x.wmSum, 0);
    console.log(`\nWertminderung Firmenwert: ${hit.length} von ${F.length} Firmen, ${hit.reduce((t, x) => t + (x.wmN ?? 0), 0)} Buchungen, zusammen ${f(sum / 1e6, 1)} Mio. € (Ø ${f(hit.length ? sum / hit.length / 1e6 : NaN, 1)} Mio. € je betroffene Firma)`);
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k), h = a.filter((x) => (x.wmSum ?? 0) > 0);
      if (h.length) console.log(`  ${LABEL[k].padEnd(34)} ${h.length} von ${a.length} Firmen, ${f(h.reduce((t, x) => t + x.wmSum, 0) / 1e6, 1)} Mio. €`);
    }
    console.log('\nFusionsziel je Firma (notiert, Stichprobe alle 5 Handelstage, Ø): Ankündigungen / in Fusion aufgegangen / Schwäche (billig, Note, verfehlt, langsam) / Gewicht als Ziel / Börsenwert / Größe als Ziel (Unternehmenswert) / Kasse / Schulden / Nettoschulden (Mio. €) · Reserve freigegeben');
    for (const k of STRATS) {
      const a = F.filter((x) => x.strat === k), t = a.filter((x) => x.tgt?.n);
      const m = (key, d = 2) => f(mean(t.map((x) => x.tgt.avg[key] ?? 0)), d);
      const deals = a.flatMap((x) => x.tgt?.deals ?? []);
      console.log(`  ${LABEL[k].padEnd(34)} ${deals.length} / ${a.filter((x) => x.ended === 'fusion').length} / ${m('w')} (${m('cheap')}, ${m('rating')}, ${m('misses')}, ${m('slow')}) / ${m('wt', 3)} / ${m('mcapM', 0)} / ${m('evM', 0)} / ${m('cashM', 1)} / ${m('debtM', 1)} / ${m('ndM', 1)} · ${a.filter((x) => (x.rel ?? 0) > 0).length}${deals.length ? ` · bei Ankündigung Schwäche ${f(mean(deals.map((x) => x.w)), 2)}, Börsenwert ${f(mean(deals.map((x) => x.mcapM)), 0)}` : ''}`);
    }
  }
  const err = {};
  for (const r of all) for (const [k, v] of Object.entries(r.errors)) err[k] = (err[k] ?? 0) + v;
  const top = Object.entries(err).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (top.length) { console.log('\nAbgelehnte Aktionen (Regeln greifen):'); for (const [k, v] of top) console.log(`  ${String(v).padStart(5)} × ${k}`); }
  return rows;
}

// ====================================================================== Hauptprozess
function runPool(jobs, n) {
  return new Promise((resolve) => {
    const results = [];
    let next = 0, running = 0;
    const launch = () => {
      if (next >= jobs.length && running === 0) return resolve(results);
      while (running < n && next < jobs.length) {
        const job = jobs[next++];
        running++;
        const child = fork(SELF, [], { env: { ...process.env, FIRMSIM_JOB: JSON.stringify(job), FIRMSIM_STRATS: STRATS.join(',') }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = false;
        child.on('message', (m) => { got = true; results.push(m); console.log(`  Seed ${m.seed} fertig (${m.ticks.toLocaleString('de-DE')} Takte)`); });
        child.on('exit', (code) => { if (!got) console.error(`  Lauf Seed ${job.seed} fehlgeschlagen (Code ${code})`); running--; launch(); });
      }
    };
    launch();
  });
}

if (process.env.FIRMSIM_JOB) {
  const job = JSON.parse(process.env.FIRMSIM_JOB);
  const res = await runJob(job);
  process.send(res, () => process.exit(0));
} else {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const A = { noRelease: a.includes('--no-release'), mode: get('--mode', 'realtime'), years: Number(get('--years', 3)), seeds: Number(get('--seeds', 4)), seed0: Number(get('--seed0', 1)), per: Number(get('--per', 4)), jobs: Number(get('--jobs', Math.max(1, os.cpus().length))), json: get('--json', null), overrides: JSON.parse(get('--set', '{}')) };
  const MON = Date.UTC(2027, 0, 4, 6, 0);
  const jobs = Array.from({ length: A.seeds }, (_, i) => ({ seed: A.seed0 + i, t0: MON, years: A.years, per: A.per, overrides: A.overrides, mode: A.mode, noRelease: A.noRelease }));
  const t0 = Date.now();
  console.log(`Spielerfirmen-Simulation (${A.mode === 'realtime' ? 'Echtzeit-Kalender' : A.mode}): ${jobs.length} Läufe × ${A.years} Spieljahre × ${A.per} Firmen je Strategie auf ${A.jobs} Prozessen …`);
  const raw = await runPool(jobs, A.jobs);
  report(raw, A);
  console.log(`\nGesamtdauer ${f((Date.now() - t0) / 60_000, 1)} min`);
  if (A.json) fs.writeFileSync(A.json, JSON.stringify(raw, null, 1));
}
