// Abschnitte des Diagnose-Exports (Register in diagnose.js). Jeder Abschnitt nennt in `covers` die gespeicherten
// Zustandsbereiche, die er abdeckt:
//   meta:<schlüssel>    Eintrag im Meta-Schnappschuss (game/persist.js metaSnapshot)
//   core:<schlüssel>    Feld in meta.core
//   table:<name>        Tabelle der Datenbank (CREATE TABLE in src/)
//   kv:<schlüssel>      eigener Meta-Eintrag (store.metaPut, KiSaver)
//   player:<feld>       Feld am Spieler
//   modul:<name>        Modul am Spiel (g.<name>)
//   settings:<abschnitt> Einstellungen
// Was bewusst fehlt, steht unten in excludeDiagnose(…) mit Begründung. Der Abdeckungs-Test (diagnose.test.js) schlägt
// fehl, wenn ein Bereich in keiner der beiden Listen steht. Personen nur über c.anon.pid(…), Freitexte von Spielern nie.
import fs from 'node:fs';
import { registerDiagnose, excludeDiagnose, setDiagSummary, dist, rd, thin } from './diagnose.js';
import { runLiveChecks } from './invchecks.js';
import { BALANCE_TARGETS, targetsTable } from './diagtargets.js';
import { causeGroup, HIST_DAYS } from './diaglog.js';
import { seasonBase, realizedVol, kpis, rateAt, loadDays, firstDay, seriesView, sinceDay, AKTIEN_FELDER, NEWS_GROUPS, SERIES_KEEP } from './diagseries.js';
import { checkReport } from './diagreport.js';
import { HEALTH_KEEP, HEALTH_LIMITS } from './markthealth.js';
import { SCHEMA, TIME_MIGRATION, DEV_CLOCK } from './settings.js';
import { VERSION, versionLabel } from './version.js';
import { feedInfo } from './feeds.js';
import { serverLogTail } from './bugreport.js';
import { ACHIEVEMENTS } from './achievements.js';
import { viewDiag } from './eink/livepages.js';
import { moreDiag } from './eink/morepages.js';
import { akkuDiag } from './eink/akku.js';
import { diag as legacyDiag } from './firmlegacy.js';
import { diag as diagNet } from './firmnet.js';
import { diag as diagSc } from './firmsc.js';
import { diag as diagAcc } from './firmacc.js';
import { hasStrategyModule } from './npchooks.js';
import { jeGebiet } from './offtext/index.js';

const DAY = 86_400_000;
const humansOf = (g) => [...g.players.values()].filter((p) => !p.rival);
const safe = (fn, fb = null) => { try { return fn(); } catch { return fb; } };
const sum = (arr) => arr.reduce((a, b) => a + (Number(b) || 0), 0);
const median = (arr) => { const a = arr.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
const host = (u) => safe(() => new URL(u).hostname, '?');

/** Schlüssel, deren Werte nie in den Export gehören (nur „gesetzt ja/nein“) */
const SENSITIVE_KEY = /url|key|pass|token|secret|mail|user|host|from|dir|subject|bugTo|baseUrl/i;

/** Zeiträume des Exports (Admin: „letzte 7 Tage / 30 Tage / ganze Saison“); Abschnitte mit Verlauf richten sich danach */
export const ZEITRAEUME = { 7: 'letzte 7 Handelstage', 30: 'letzte 30 Handelstage', saison: 'ganze Saison' };
/** erster Handelstag der Saison: erster Tagesbalken nach dem Saisonstart bzw. erster Tagesschnappschuss dieser Saison (was früher liegt) */
function seasonStart(c) {
  const n = c.g.season?.n, firstHist = (c.g.diag?.hist ?? []).find((h) => h.season === n)?.day;
  return Math.min(seasonBase(c).startDay, firstHist ?? Infinity);
}
/** gewählter Zeitraum → {wahl, label, vonTag, bisTag} (einmal je Export) */
export function period(c) {
  if (c._period) return c._period;
  const wahl = Object.hasOwn(ZEITRAEUME, String(c.zeitraum ?? '')) ? String(c.zeitraum) : 'saison';
  const vonTag = wahl === 'saison' ? seasonStart(c) : Math.max(0, c.g.day - Number(wahl) + 1);
  c._period = { wahl, label: ZEITRAEUME[wahl], vonTag, bisTag: c.g.day };
  return c._period;
}
const inPeriod = (c, day) => day >= period(c).vonTag;

// ================================================================ Meta und Einstellungen
registerDiagnose('meta', (c) => {
  const g = c.g, s = g.season, cfg = g.cfg;
  const total = s.endsAt - s.startedAt;
  return {
    version: VERSION, label: versionLabel(), node: process.version, startedAt: Date.now() - process.uptime() * 1000, uptimeSec: Math.round(process.uptime()),
    kalender: { mode: cfg.timeMode, daysPerYear: cfg.daysPerYear, quarterDays: cfg.quarterDays, seasonDays: cfg.seasonDays, timezone: cfg.timezone, devClock: DEV_CLOCK },
    saison: { n: s.n, startedAt: s.startedAt, endsAt: s.endsAt, tag: g.day, fortschritt: total > 0 ? rd(Math.min(1, Math.max(0, (c.now - s.startedAt) / total)), 3) : null, szenario: s.scenario?.id ?? null, startTag: seasonBase(c).startDay },
    migration: { settingsFrom: TIME_MIGRATION.from, welt: g.timeMigration ?? null },
    uhr: { now: c.now, phase: g.market.phase, after: g.market.after ?? null, date: g.market.date, lastCloseAt: g.market.lastCloseAt, clock: safe(() => g.clock.snapshot()) },
    wartung: g.maintenance ? true : false,
  };
}, { label: 'Version, Laufzeit, Kalender, Saison', covers: ['meta:core', 'core:day', 'core:timeMode', 'core:season', 'core:market', 'core:turboEpoch', 'core:clock', 'modul:clock', 'table:meta'] });

registerDiagnose('einstellungen', (c) => {
  const abw = {}, geheim = {};
  for (const [sec, entries] of Object.entries(SCHEMA)) {
    for (const [k, [def, m]] of Object.entries(entries)) {
      const v = c.settings?.[sec]?.[k];
      const isList = Array.isArray(def);
      if (m.secret || (!isList && SENSITIVE_KEY.test(k))) { geheim[`${sec}.${k}`] = v ? 'gesetzt' : 'leer'; continue; }
      // Zuordnungen (news.feedRegions: Adresse → Region): nur Anzahl, Rechner und Werte – keine vollständigen Adressen
      if (m.map) {
        const e = Object.entries(v ?? {});
        if (e.length) abw[`${sec}.${k}`] = { anzahl: e.length, eintraege: e.slice(0, 40).map(([u, r]) => ({ host: host(u), wert: r })) };
        continue;
      }
      if (isList) {
        const same = JSON.stringify(v) === JSON.stringify(def);
        if (!same) abw[`${sec}.${k}`] = { anzahl: (v ?? []).length, standard: def.length, hosts: [...new Set((v ?? []).map(host))].slice(0, 40) };
        continue;
      }
      if (v !== def) abw[`${sec}.${k}`] = { wert: v, standard: def };
    }
  }
  return { abweichungen: abw, geheimnisse: geheim, anzahlSchluessel: Object.values(SCHEMA).reduce((a, e) => a + Object.keys(e).length, 0) };
}, { label: 'Einstellungen mit Abweichungen vom Standard (ohne Geheimnisse)', covers: ['settings:game', 'settings:news', 'settings:smtp', 'settings:energy', 'settings:upkeep'] });

// ================================================================ Invarianten live
registerDiagnose('invarianten', (c) => runLiveChecks(c.g), { label: 'Invarianten (nur lesend auf den laufenden Zustand)', covers: [] });

// ================================================================ Märkte
registerDiagnose('maerkte', (c) => {
  const g = c.g, base = seasonBase(c), rv = realizedVol(c), D = g.diag?.st;
  const werte = [];
  for (const s of g.stocks.values()) {
    if (s.delisted) continue;
    const b0 = base.closes[s.symbol];
    const bb = safe(() => s.book.bestBid()), ba = safe(() => s.book.bestAsk());
    const mid = bb && ba ? (bb + ba) / 2 : null;
    const sy = D?.sym?.[s.symbol];
    werte.push({
      sym: s.symbol, art: s.kind, branche: s.sector ?? null, segment: g.indices?.st?.seg?.[s.symbol] ?? null, kurs: rd(s.last, 4),
      tagPct: s.prevClose > 0 ? rd((s.last / s.prevClose - 1) * 100) : null, saisonPct: b0 > 0 ? rd((s.last / b0 - 1) * 100) : null,
      volIst: rv[s.symbol] !== undefined ? rd(rv[s.symbol], 4) : null, volZiel: Number.isFinite(s.vol) ? s.vol : null,
      volVerh: rv[s.symbol] !== undefined && s.vol > 0 ? rd(rv[s.symbol] / s.vol, 3) : null,
      fehlbewertung: s.fv > 0 ? rd(s.last / s.fv - 1, 4) : null, mis: Number.isFinite(s.mis) ? rd(s.mis, 4) : null,
      spreadBp: mid ? rd(((ba - bb) / mid) * 1e4, 1) : null, umsatz: Math.round(s.turnover ?? 0), stueck: s.volume ?? 0, umsatzSchnitt: Math.round(s.turnoverAvg ?? 0),
      mmBestand: Math.round(s.mmInv ?? 0), impuls: rd(s.imp ?? 0, 4),
      // Quote-Basis (economy.stepQuotes): noch nicht in die Quote übernommene Modellbewegung, gleitender Übergang nach Neustart/Pause
      quoteRest: s.qd ? rd(s.qd, 5) : 0, gleitet: s.glideUntil > c.now ? true : false, rating: s.fund?.cr ? s.fund.cr.n : null, halt: s.volaEndsAt ? true : false, firma: s.firm ? true : false,
      anteil: sy?.tot ? { spieler: rd(sy.pl / sy.tot, 3), rivalen: rd(sy.rv / sy.tot, 3), marketMaker: rd(sy.mm / sy.tot, 3) } : null,
    });
  }
  const stocks = werte.filter((w) => w.art === 'stock');
  return {
    anzahl: { aktiv: werte.length, aktien: stocks.length, eingestellt: [...g.stocks.values()].filter((s) => s.delisted).length },
    volVerhMedian: median(stocks.map((w) => w.volVerh)),
    indizes: safe(() => g.indices.view().map((x) => ({ id: x.id, name: x.name, wert: rd(x.value), tagPct: rd(x.change) })), []),
    wibo10: safe(() => g.index()),
    rohstoffeEnergie: werte.filter((w) => ['commodity', 'fx'].includes(w.art)),
    krypto: werte.filter((w) => w.art === 'crypto'),
    anleihen: werte.filter((w) => w.art === 'bond'),
    etf: werte.filter((w) => w.art === 'etf'),
    werte: stocks,
    anleihenMarkt: safe(() => ({ stats: g.mktBonds.snapshot().stats, aktiv: g.mktBonds.active().length })),
  };
}, { label: 'Märkte: Kurse, Renditen, Vola, Spreads, Handelsanteile', covers: ['meta:stocks', 'meta:stockFund', 'meta:assets', 'meta:indices', 'meta:mktBonds', 'modul:assets', 'modul:indices', 'modul:mktBonds', 'modul:etfs', 'table:daily_bars'] });

// ================================================================ Konjunktur, Staat, Politik, Bevölkerung, Energie
registerDiagnose('konjunktur', (c) => {
  const g = c.g;
  const m = safe(() => g.econ.publicMacro(), {});
  return {
    leitzins: m.rate, inflation: m.inflation, bip: m.gdp, arbeitslosigkeit: m.unemployment, stimmung: m.sentiment, branchenStimmung: m.sectorMood,
    ausblick: (m.outlook ?? []).map((o) => ({ branche: o.sector, normal: rd(o.normal, 3), gesamt: rd(o.total, 3), eingepreist: rd(o.priced, 3) })),
    zentralbank: { erwartung: g.econ.cbExpect ?? null, letzteEntscheidung: g.econ.lastDecision ?? null }, kaskaden: (g.econ.cascades ?? []).length,
    makroRoh: safe(() => Object.fromEntries(Object.entries(g.macro).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, rd(v, 4)])), {}),
  };
}, { label: 'Konjunktur', covers: ['meta:macro', 'meta:econ', 'modul:econ'] });

registerDiagnose('staat', (c) => {
  const g = c.g, s = safe(() => g.gov.snapshot(), {});
  return {
    haushalt: s.budget ?? null, koalition: s.coalition ? { parteien: s.coalition.parties, fuehrung: s.coalition.leader, seit: s.coalition.formedAt } : null,
    sitze: s.seats ?? null, umfragen: safe(() => (s.polls ?? []).slice?.(-20) ?? s.polls), wahl: s.election ?? null, misstrauen: s.noConf ?? null,
    lobby: { eintraege: Array.isArray(s.lobby) ? s.lobby.length : s.lobby ? Object.keys(s.lobby).length : 0 },
    parteienSpieler: (s.parties ?? []).filter?.((p) => !p.npc).length ?? 0, verlauf: (s.history ?? []).slice?.(0, 20) ?? null,
  };
}, { label: 'Staatshaushalt und Regierung', covers: ['meta:gov', 'modul:gov'] });

registerDiagnose('politik', (c) => {
  const g = c.g, p = safe(() => g.pol.snapshot(), {});
  const laws = p.laws ?? [];
  return {
    inKraft: (p.inForce ?? []).length ?? 0, pipeline: (p.pipeline ?? []).length, antraege: (p.proposals ?? []).length,
    gesetze: laws.slice(-30).map((l) => ({ titel: l.title ?? l.bill?.title ?? null, art: l.kind ?? l.tpl ?? null, tag: l.day ?? null, ergebnis: l.result ?? l.status ?? null })),
    verlauf: (p.history ?? []).slice(0, 30).map((h) => ({ titel: h.title ?? h.bill?.title ?? null, ergebnis: h.result ?? h.passed ?? null, tag: h.day ?? null })),
    lobbyRegister: (p.lobbyReg ?? []).length, salienz: p.salience ?? null,
  };
}, { label: 'Politik: Gesetze und Abstimmungen', covers: ['meta:pol', 'modul:pol'] });

registerDiagnose('bevoelkerung', (c) => {
  const v = safe(() => c.g.pop.view(), {});
  return {
    gruppen: (v.groups ?? []).map((x) => ({ id: x.id, anteil: x.share, stimmung: x.mood, trend: x.trend })),
    konsumklima: v.climate ?? null, streiks: (v.strikes ?? []).length, ereignisse: (v.events ?? []).length,
  };
}, { label: 'Bevölkerung', covers: ['meta:pop', 'modul:pop'] });

registerDiagnose('energie', (c) => {
  const v = safe(() => c.g.energy.adminView(), {});
  // Gasspeicher: die eine Zahl des Spiels mit Quelle (Messwert, Angleichen, Spielmodell) – macro.gas: gap, adj, src, meas
  const gs = safe(() => c.g.assets.gasInfo(0), null), st = safe(() => c.g.assets.gasState(), null);
  const gasspeicher = gs ? { quelle: gs.source, fuellstand: rd(gs.storage, 4), ueblich: rd(gs.norm, 4), modellAbweichung: rd(st?.gap ?? 0, 4), modellVerschiebung: rd(st?.adj ?? 0, 4), messwert: st?.meas ?? null } : null;
  return { an: v.on, staerke: v.strength, aktiv: v.active, index: v.index, druck: v.pressure, z: v.z, gasPct: v.gasPct, abgerufen: v.fetchedAt, wirkungen: (v.effects ?? []).length, gasspeicher, feed: safe(() => c.g.energyFeed?.statusView?.()) };
}, { label: 'Energielage (Strom und Gas)', covers: ['meta:energy', 'modul:energy', 'modul:energyFeed', 'table:energy_cache'] });

// ================================================================ Ereignisse der Saison
registerDiagnose('ereignisse', (c) => {
  const g = c.g, D = g.diag?.st ?? {}, since = g.season.startedAt;
  const inSeason = (list, k = 'ts') => (list ?? []).filter((x) => (x?.[k] ?? x?.at ?? 0) >= since);
  const credit = safe(() => g.credit.snapshot(), {});
  const yearsRun = Math.max(1 / 365, (c.now - since) / (365 * DAY));
  const defaults = inSeason(credit.defaults).length;
  return {
    zaehler: D.cnt ?? {},
    ereignisArten: D.cnt?.ereignis ?? {},
    boersengaenge: { saison: inSeason(safe(() => g.ipo.snapshot().history, []) ?? []).length, offen: safe(() => g.ipo.snapshot().pending.length, 0), gelistetGesamt: safe(() => g.ipo.snapshot().listed.length, 0) },
    ausfaelle: { saison: defaults, gesamt: credit.stats?.defaults ?? null, jeJahr: rd(defaults / yearsRun, 2), ratingHoch: credit.stats?.up ?? null, ratingRunter: credit.stats?.down ?? null },
    rueckzuege: inSeason(safe(() => g.delist.snapshot().history, [])).length,
    splits: { saison: inSeason(safe(() => g.splits.snapshot().history, [])).length, angekuendigt: safe(() => g.splits.snapshot().pending.length, 0) },
    fusionen: { saison: inSeason(safe(() => g.merger.snapshot().history, [])).length, laufend: safe(() => (g.merger.deals ?? []).length, 0) },
    abspaltungen: inSeason(safe(() => g.spinoff.snapshot().history, [])).length,
    uebernahmen: { angebote: (g.corp.offers ?? []).length, studien: (g.corp.trials ?? []).length, verlauf: inSeason(safe(() => g.corp.snapshot().history, [])).length },
    hauptversammlungen: safe(() => ({ offen: g.agm.state.meetings.filter((m) => m.status === 'open').length, gesamt: g.agm.state.meetings.length, ...g.agm.diag() }), null),
    letzteEreignisse: (g.events ?? []).slice(0, 60).map((e) => ({ ts: e.ts, art: e.kind, text: e.kind === 'player' || e.kind === 'clan' || e.kind === 'battle' ? null : String(e.text ?? '').slice(0, 160) })),
    sonder: safe(() => ({ wochenende: !!c.g.evt.snapshot().weekend, finale: !!c.g.evt.finaleActive?.() }), null),
  };
}, {
  label: 'Ereignisse und Zählungen der Saison',
  covers: ['core:events', 'meta:ipo', 'meta:credit', 'meta:delist', 'meta:splits', 'meta:merger', 'meta:spinoff', 'meta:corp', 'meta:agm', 'meta:evt',
    'modul:ipo', 'modul:credit', 'modul:delist', 'modul:splits', 'modul:merger', 'modul:spinoff', 'modul:corp', 'modul:agm', 'modul:evt', 'modul:achievements'],
});

// ================================================================ Produkte & Forschung, Firmenmeldungen aus echten Nachrichten
registerDiagnose('produkte', (c) => {
  const g = c.g;
  const p = safe(() => g.npcProd.diag(), null), r = safe(() => g.npcRss.diag(), null);
  const log = safe(() => g.npcRss.snapshot().log, []) ?? [];
  return {
    an: { produkte: !!g.cfg.npcProducts, meldungen: !!g.cfg.npcRssEvents, strategiemodul: hasStrategyModule() },
    produkte: p,
    laufend: safe(() => g.npcProd.pending.map((x) => ({ symbol: x.symbol, art: x.kind, tag: x.day, chance: x.p, auf: x.up, ab: x.down, quelle: x.source })), []),
    meldungen: r,
    // Zuordnung ohne die Schlagzeile selbst (fremder Text): Art, Branche, Ziel oder Grund
    zuordnung: log.slice(0, 30).map((e) => ({ tag: e.day, art: e.kind, branche: e.sector ?? null, symbol: e.symbol ?? null, platziert: e.placed ?? null, grund: e.why ?? null, wirkung: e.scale ?? null,
      // zweistufige Erkennung (npcrss.js): Regel-Sicherheit und Band, Urteil des Sprachmodells, Entscheidung
      regel: e.rule ? { sicherheit: e.rule.score, band: e.rule.band, gruende: e.rule.flags } : null,
      modell: e.llm ? (e.llm.status === 'ok' ? { firma: e.llm.firmEvent, art: e.llm.kind, sicherheit: e.llm.confidence } : e.llm.status) : null, entscheidung: e.decision ?? null })),
    tage: safe(() => g.npcRss.adminView().days.slice(0, 7), []),
  };
}, { label: 'Produkte & Forschung der Computerfirmen, Firmenmeldungen aus echten Nachrichten', covers: ['meta:npcProd', 'modul:npcProd', 'meta:npcRss', 'modul:npcRss'] });

// ================================================================ Wiborien-Fassung echter Meldungen (wibonews.js)
registerDiagnose('wibomeldungen', (c) => {
  const g = c.g;
  const v = safe(() => g.wibo.adminView(60), null);
  return {
    an: { sprachmodell: g.cfg.wiboNewsLlm !== false, jeStunde: g.cfg.wiboNewsPerHour ?? null },
    zaehler: v?.stats ?? null, sichtbarProzent: v?.share ?? null,
    // ohne Originalschlagzeile (fremder Text): Behandlung, Grund, Region, Herkunft der Fassung
    letzte: (v?.items ?? []).map((x) => ({ zeit: x.ts, art: x.kind, grund: x.why, region: x.region, von: x.by, fassung: x.wibo })),
    verworfen: v?.reject ? { zeit: v.reject.ts, grund: v.reject.why } : null,
  };
}, { label: 'Echte Meldungen: Wiborien-Fassung (übertragen, Lagemeldung, unsichtbar)', covers: ['meta:wibo', 'modul:wibo'] });

// ================================================================ Analystenreaktion, Lesehilfe, Watchlist-Alarme (docs/BALANCING.md §47)
registerDiagnose('watchAlarme', (c) => {
  const g = c.g;
  let aid = { auto: 0, on: 0, off: 0 }, watchOff = 0, mail = 0;
  for (const p of g.players?.values?.() ?? []) {
    if (p.rival) continue;
    const pr = p.notifyPrefs;
    aid[pr?.aid === 'on' || pr?.aid === 'off' ? pr.aid : 'auto']++;
    if (pr?.c?.watch && Object.values(pr.c.watch).every((v) => v === false)) watchOff++;
    if (p.notify?.watch) mail++;
  }
  return {
    alarme: safe(() => g.watchAlerts?.diagView?.()),
    analysten: safe(() => g.firmPress?.diagView?.()?.analysten),
    lesehilfe: aid, alarmeAus: watchOff, mitEmail: mail,
  };
}, { label: 'Analystenreaktion, Lesehilfe und Watchlist-Alarme', covers: ['meta:watchAlerts', 'modul:watchAlerts'] });

// ================================================================ Strategie & Vorstand der NPC-Firmen (npcstrat.js; s.strat steht unter meta:stocks)
registerDiagnose('npcStrategie', (c) => safe(() => c.g.npcStrat.diag(), null), {
  label: 'Unternehmen: Strategie, Vorstand und Lebenszyklus der NPC-Firmen',
  covers: ['meta:npcStrat', 'modul:npcStrat'],
});

// ================================================================ Branchenwettbewerb, Jahresprognose, Investorentag (npcguide.js; Daten je Aktie in s.fund)
registerDiagnose('npcPrognose', (c) => safe(() => c.g.npcGuide.diag(), null), {
  label: 'Unternehmen: Branchenwettbewerb, Jahresprognosen, Glaubwürdigkeit des Vorstands, Investorentage',
  covers: ['meta:npcGuide', 'modul:npcGuide'],
});

// ================================================================ Aktivisten und Vorstandszeugnis (npcactivist.js, npcreview.js; Umbau-Fortschritt steht in s.strat.ub)
registerDiagnose('npcAktivisten', (c) => ({
  aktivisten: safe(() => c.g.npcAct.diag(), null),
  vorstandszeugnis: safe(() => c.g.npcRev.diag(), null),
}), {
  label: 'Unternehmen: aktivistische Großaktionäre, Vorstandszeugnis, Wette auf die Wende',
  covers: ['meta:npcAct', 'modul:npcAct', 'meta:npcRev', 'modul:npcRev', 'player:wende'],
});

// ================================================================ Aktionärskampagnen der Spieler und Bieterkampf (playeractivist.js, corporate.js; Abschnitt 50)
registerDiagnose('aktivismusBieterkampf', (c) => ({
  kampagnen: safe(() => c.g.pAct.diag(), null),
  bieterkampf: safe(() => c.g.corp.warDiag(), null),
}), {
  label: 'Unternehmen: Aktionärskampagnen der Spieler, Verkaufsprozesse, Bieterkämpfe bei Übernahmen',
  covers: ['meta:pAct', 'modul:pAct'],
});

// ================================================================ Telefonkonferenz, Directors' Dealings, Leerverkäufer (npccall.js, npcdeals.js, npcshort.js; §51)
// Je Aktie: s.fund.srLog (eingepreister Abschlag einer offenen Studie) und s.fund.tilt (verborgene Schieflage) stehen unter meta:stocks.
registerDiagnose('npcKonferenzInsider', (c) => ({
  telefonkonferenz: safe(() => c.g.npcCall.diag(), null),
  directorsDealings: safe(() => c.g.npcDeals.diag(), null),
  leerverkaeufer: safe(() => c.g.npcShort.diag(), null),
  zahlungsschwierigkeiten: safe(() => c.g.distress.diag(), null),
}), {
  label: "Unternehmen: Telefonkonferenz mit Spielerfragen, Directors' Dealings, Leerverkäufer-Studien",
  covers: ['meta:npcCall', 'modul:npcCall', 'meta:npcDeals', 'modul:npcDeals', 'meta:npcShort', 'modul:npcShort', 'meta:npcDistress', 'modul:distress'],
});

// ================================================================ Geldströme
registerDiagnose('geldstroeme', (c) => {
  const g = c.g, D = g.diag?.st ?? {};
  const fmt = (m) => Object.fromEntries(Object.entries(m ?? {}).map(([k, v]) => [k, { n: v.n, quelle: Math.round(v.plus), senke: Math.round(v.minus), netto: Math.round(v.plus + v.minus), gebuehren: Math.round(v.fee) }]));
  const spieler = fmt(D.flows), rivalen = fmt(D.flowsR);
  const humans = humansOf(g).filter((p) => !p.banned);
  const cash = sum(humans.map((p) => p.cash));
  const eq = sum(humans.map((p) => safe(() => g.equity(p), 0)));
  return {
    seit: D.since ?? null, spieler, rivalen,
    nettoSpieler: Math.round(sum(Object.values(spieler).map((x) => x.netto))),
    vermoegen: { spieler: humans.length, startkapital: g.cfg.startCash, summeCash: Math.round(cash), summeDepot: Math.round(eq), jeSpielerDepot: humans.length ? Math.round(eq / humans.length) : null },
    jeTag: (g.diag?.hist ?? []).filter((d) => inPeriod(c, d.day)).map((d) => ({ tag: d.day, flows: d.flows })),
  };
}, { label: 'Geldquellen und -senken je Buchungsart', covers: ['table:fills'] });

// ================================================================ Kurs-Wächter (pricewatch.js)
registerDiagnose('kurswaechter', (c) => {
  const g = c.g;
  const v = g.pw?.view?.() ?? { armed: 0, hits: [] };
  return {
    hinweis: 'Kursänderungen ohne Handel bei geschlossener Börse (nur im Speicher seit dem letzten Start; Zählung je Code-Stelle in der Diagnose-Zählung „kurswaechter“).',
    aktiv: v.armed, funde: v.hits.map((h) => ({ zeit: new Date(h.ts).toISOString(), wert: h.symbol, von: h.from, nach: h.to, stelle: h.where, abendhandel: h.after })),
    jeStelle: g.diag?.st?.cnt?.kurswaechter ?? {},
  };
}, { label: 'Kurs-Wächter: Kursänderungen ohne Handel', covers: ['modul:pw'] });

// ================================================================ Handel und Ausführung
registerDiagnose('handel', (c) => {
  const g = c.g, D = g.diag?.st ?? {}, T = D.trade ?? { vol: {}, slip: {} };
  const total = sum(Object.values(T.vol ?? {}));
  const share = Object.fromEntries(Object.entries(T.vol ?? {}).map(([k, v]) => [k, total ? rd(v / total, 4) : null]));
  const cont = T.cont ?? 0, all = cont + (T.auction ?? 0) + (T.evening ?? 0) + (T.weekend ?? 0);
  const aktionen = Object.fromEntries(Object.entries(D.actions ?? {}).sort((a, b) => b[1].ok + b[1].err - a[1].ok - a[1].err).slice(0, 60).map(([k, v]) => [k, { ok: v.ok, abgelehnt: v.err, gruende: v.reasons }]));
  const mm = [...g.stocks.values()].filter((s) => !s.delisted && s.mmInv).map((s) => ({ sym: s.symbol, bestand: Math.round(s.mmInv), wert: Math.round(s.mmInv * s.last) }));
  const books = [...g.stocks.values()].reduce((a, s) => a + (s.book?.orders?.size ?? 0), 0);
  return {
    orders: { ...D.orders, ...(D.cnt?.orders ?? {}) }, aktionen,
    umsatzAnteil: share, umsatz: Object.fromEntries(Object.entries(T.vol ?? {}).map(([k, v]) => [k, Math.round(v)])),
    segmente: { fortlaufend: all ? rd(cont / all, 4) : null, auktion: all ? rd(T.auction / all, 4) : null, abend: all ? rd(T.evening / all, 4) : null, wochenende: all ? rd(T.weekend / all, 4) : null },
    slippageSpielerBp: T.slip?.n ? { n: T.slip.n, mittel: rd(T.slip.sumBp / T.slip.n, 1), max: rd(T.slip.maxBp, 1) } : null,
    volaUnterbrechungen: D.cnt?.handel ?? {}, marketHaltLevel: g.ex.marketHaltLevel ?? 0,
    offeneOrders: { buch: books, bedingt: g.ex.condOrders?.length ?? 0 },
    marketMaker: { werte: mm.length, bestandWert: Math.round(sum(mm.map((x) => x.wert))), groesste: mm.sort((a, b) => Math.abs(b.wert) - Math.abs(a.wert)).slice(0, 10) },
  };
}, { label: 'Handel und Ausführung', covers: ['meta:ex', 'modul:ex', 'table:orders', 'modul:holdings', 'modul:tax'] });

// ================================================================ Hebel und Risiko
registerDiagnose('hebel', (c) => {
  const g = c.g, D = g.diag?.st ?? {};
  const humans = humansOf(g).filter((p) => !p.banned);
  let shortN = 0, marginN = 0, derivN = 0, shortVal = 0, borrow = 0, intPlus = 0, intMinus = 0;
  const lev = [];
  for (const p of humans) {
    const eq = safe(() => g.equity(p), 0);
    let gross = 0, sh = 0;
    for (const [sym, pos] of Object.entries(p.positions ?? {})) { const v = pos.qty * (g.stocks.get(sym)?.last ?? 0); gross += Math.abs(v); if (pos.qty < 0) sh += -v; }
    if (sh > 0) { shortN++; shortVal += sh; }
    if (p.cash < 0) marginN++;
    if (Object.keys(p.derivs ?? {}).length) derivN++;
    borrow += p.borrowAccrued ?? 0;
    intPlus += p.intEarned ?? 0; intMinus += p.intPaid ?? 0;
    if (eq > 0 && gross > 0) lev.push(gross / eq);
  }
  const prods = [...(g.derivs?.products?.values?.() ?? [])];
  const deriv = Object.entries(D.flows ?? {}).filter(([k]) => k.startsWith('deriv'));
  return {
    spieler: humans.length, mitShort: shortN, mitMarginKredit: marginN, mitHebelprodukten: derivN,
    anteilMitHebel: humans.length ? rd(lev.filter((x) => x > 1.05).length / humans.length, 3) : null,
    hebelVerteilung: dist(lev), shortVolumen: Math.round(shortVal), aufgelaufeneLeihgebuehr: Math.round(borrow),
    zinsenSaison: { gutgeschrieben: Math.round(intPlus), sollzinsen: Math.round(intMinus), saetze: safe(() => g.interest.rates(), null) },   // interest.js
    produkte: { aktiv: prods.filter((x) => x.status === 'active').length, beendet: prods.filter((x) => x.status !== 'active').length, nachStatus: prods.reduce((a, x) => { a[x.status] = (a[x.status] ?? 0) + 1; return a; }, {}) },
    // Emittent: Spieler-Geldströme der Hebelprodukte mit umgekehrtem Vorzeichen = Ergebnis des Emittenten
    emittentErgebnis: Math.round(-sum(deriv.map(([, v]) => v.plus + v.minus))),
    risiko: D.cnt?.risiko ?? {},
  };
}, { label: 'Hebel und Risiko', covers: ['meta:derivs', 'modul:derivs', 'modul:interest'] });

// ================================================================ Kursursachen
registerDiagnose('kursursachen', (c) => {
  const g = c.g, D = g.diag?.st ?? {};
  const tot = D.causeTot ?? {};
  const all = sum(Object.values(tot));
  const anteil = Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, all ? rd(v / all, 4) : null]));
  const jeWert = Object.entries(D.causes ?? {}).map(([sym, a]) => {
    const t = sum(Object.entries(a).filter(([k]) => k !== 'move').map(([, v]) => v));
    return { sym, bewegung: rd(a.move ?? 0, 4), ...Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'move').map(([k, v]) => [k, t ? rd(v / t, 3) : null])) };
  }).sort((x, y) => (y.bewegung ?? 0) - (x.bewegung ?? 0));
  const byBranch = {};
  for (const w of jeWert) {
    const sec = g.stocks.get(w.sym)?.sector ?? '?';
    const b = (byBranch[sec] ??= { n: 0, nachrichten: 0, handel: 0 });
    b.n++; b.nachrichten += w.nachrichten ?? 0; b.handel += w.handel ?? 0;
  }
  return {
    methode: 'Summe |log| je Tag aus causes.js (innerer Wert); Rest der Tagesbewegung = Handel & Rauschen (Orderfluss, Spieler, Market Maker)',
    gruppen: ['nachrichten', 'unternehmen', 'konjunktur', 'rohstoffe', 'sonstige', 'handel'], anteil, jeWert: jeWert.slice(0, 80),
    jeBranche: Object.fromEntries(Object.entries(byBranch).map(([k, b]) => [k, { nachrichten: rd(b.nachrichten / b.n, 3), handel: rd(b.handel / b.n, 3) }])),
    // letzte Eröffnung: WIBO-10-Lücke gegen den Vortagesschluss nach Ursachen, Nachrichtendeckel, stärkste Meldungen (opengap.js)
    eroeffnungsluecke: g.market?.lastGap ?? null,
    heute: safe(() => Object.fromEntries(Object.entries(g.causes.state.bySym).slice(0, 80).map(([sym, list]) => [sym, Object.entries(list[list.length - 1]?.items ?? {}).map(([l, x]) => ({ gruppe: causeGroup(l), pct: rd((Math.exp(x.lr) - 1) * 100) })).slice(0, 5)])), {}),
  };
}, { label: 'Kursursachen je Wert (Zerlegung über die Saison)', covers: ['meta:causes', 'modul:causes'] });

// Marktanalyse „Warum bewegt sich der Markt?“ (marketwhy.js): Zerlegung des Leitindex, Ampel nach Erklärbarkeit, Handel je
// Teilnehmerart, Konzentration (Spieler als Kürzel), Empfehlungen, Marker der Zeitleiste und Prüffälle der Spielleitung
registerDiagnose('marktanalyse', (c) => c.g.mwhy?.diag(c.anon) ?? null,
  { label: 'Marktanalyse: Zerlegung, Ampel, Handel je Teilnehmer, Konzentration, Empfehlungen, Prüffälle', covers: ['modul:mwhy', 'kv:marketWhy'] });

// ================================================================ Spieler (anonym)
registerDiagnose('spieler', (c) => {
  const g = c.g, A = c.anon, now = c.now;
  const humans = humansOf(g);
  const start = g.cfg.startCash || 1;
  const rows = humans.map((p) => {
    const eq = safe(() => g.equity(p), null);
    let gross = 0;
    for (const [sym, pos] of Object.entries(p.positions ?? {})) gross += Math.abs(pos.qty * (g.stocks.get(sym)?.last ?? 0));
    return {
      id: A.pid(p), aktiv7: now - (p.lastSeen ?? 0) < 7 * DAY, aktiv1: now - (p.lastSeen ?? 0) < DAY, gesperrt: !!p.banned, admin: !!p.isAdmin,
      seitTagen: p.joined ? Math.round((now - p.joined) / DAY) : null, saisons: p.seasonsPlayed ?? 1,
      rendite: eq !== null ? rd(eq / start - 1, 4) : null, depot: eq !== null ? Math.round(eq) : null, hebel: eq > 0 ? rd(gross / eq, 3) : null,
      // Wertungsrendite (riskscore.js): Prozent bzw. Prozentpunkte Abzug
      wertung: safe(() => { const w = g.prog.scoreOf(p.id); return w ? { pct: rd(w.scorePct, 2), abzug: rd(w.penaltyPct, 2), schwankung: rd(w.volPct, 2), tage: w.days } : null; }),
      trades: p.trades ?? 0, orders: p.seasonOrders ?? 0, gebuehren: Math.round(p.fees ?? 0), realisiert: Math.round(p.realized ?? 0),
      liga: p.league ? { stufe: p.league.tier, gruppe: p.league.group } : null, xp: p.xp ?? 0,
      karriere: p.career ? { punkte: p.career.points ?? 0, bestes: p.career.best ?? null, saisons: (p.career.seasons ?? []).length } : null,
      erfolge: (p.achievements ?? []).length, battles: p.battleStats ?? null, elo: p.elo ?? null,
      aufsicht: p.compliance ? { faelle: p.compliance.cases, bussgelder: p.compliance.fines } : null, partei: p.party ? true : false, neu: !!p.novice,
      agent: safe(() => !!g.agentOf?.(p.id), false), bestRendite: p.bestReturn ?? null,
    };
  });
  const act = rows.filter((r) => r.aktiv7 && !r.gesperrt);
  const traders = rows.filter((r) => r.trades > 0);
  const tiers = {};
  for (const r of rows) if (r.liga) tiers[r.liga.stufe] = (tiers[r.liga.stufe] ?? 0) + 1;
  const achCount = {};
  for (const p of humans) for (const a of p.achievements ?? []) achCount[a] = (achCount[a] ?? 0) + 1;
  const careerPts = rows.filter((r) => r.aktiv7 && r.karriere).map((r) => r.karriere.punkte / Math.max(1, r.karriere.saisons));
  return {
    anzahl: { gesamt: rows.length, aktiv7: act.length, aktiv1: rows.filter((r) => r.aktiv1).length, inaktiv: rows.length - act.length, gesperrt: rows.filter((r) => r.gesperrt).length, mitTrades: traders.length, rivalen: g.players.size - rows.length },
    verteilung: {
      rendite: dist(traders.map((r) => r.rendite)), depot: dist(traders.map((r) => r.depot)), hebel: dist(traders.map((r) => r.hebel).filter((x) => x !== null)),
      trades: dist(traders.map((r) => r.trades)), gebuehren: dist(traders.map((r) => r.gebuehren)), karrierepunkteJeSaison: dist(careerPts),
      wertung: dist(traders.map((r) => r.wertung?.pct).filter((x) => x !== null && x !== undefined)),
      schwankungsabzug: dist(traders.map((r) => r.wertung?.abzug).filter((x) => x !== null && x !== undefined)),
    },
    // Wertungsrendite: ab welcher Saison sie Rang, Liga und Karriere bestimmt (progress.js riskFrom) und Parameter
    wertungsregel: safe(() => ({ abSaison: g.prog.riskFrom ?? null, aktiv: g.prog.riskOn(), faktor: g.prog.riskNow().k, freiProTag: g.prog.riskNow().freeDaily * 100, neuerAbzugAb: g.prog.risk2From ?? null }), null),
    ligen: tiers,
    erfolge: { quote: Object.fromEntries(Object.keys(ACHIEVEMENTS).map((k) => [k, rows.length ? rd((achCount[k] ?? 0) / rows.length, 3) : 0])) },
    battles: safe(() => ({ laufend: g.bat.list.filter((b) => b.status === 'running').length, gesamt: g.bat.list.length }), null),
    turniere: safe(() => ({ gesamt: g.tour.snapshot().list.length, ruhmeshalle: g.tour.snapshot().hall.length }), null),
    clans: safe(() => {
      const list = [...g.clubs.clubs.values()];
      const mandat = {};
      for (const c of list) if (c.fundId) mandat[c.mandate?.kind ?? 'frei'] = (mandat[c.mandate?.kind ?? 'frei'] ?? 0) + 1;
      return {
        anzahl: g.clubs.clubs.size, fonds: list.filter((x) => x.fundId).length, mitglieder: dist(list.map((x) => (x.members ?? []).length)),
        // Mandat, Zugriff und Vorlaufhandel (clubs.js): Zählwerte ohne Namen
        mandat, mitManagern: list.filter((x) => (x.fundManagers ?? []).length).length, vorlaufMeldungen: list.reduce((a, x) => a + (x.fundFlags ?? []).length, 0),
      };
    }, null),
    // Saisonthesen (thesis.js): abgegebene Thesen der laufenden Saison, Richtung und Überzeugung, Trefferquote der letzten Saison
    saisonthesen: safe(() => {
      const n = g.season.n, richtung = {}, ueberzeugung = {};
      let abgegeben = 0, gewertet = 0, treffer = 0;
      for (const p of g.players.values()) {
        if (p.rival) continue;
        if (p.thesis?.n === n) { abgegeben++; richtung[p.thesis.dir] = (richtung[p.thesis.dir] ?? 0) + 1; ueberzeugung[p.thesis.conv] = (ueberzeugung[p.thesis.conv] ?? 0) + 1; }
        const last = (p.career?.theses ?? []).find((e) => e.n === n - 1);
        if (last) { gewertet++; if (last.hit) treffer++; }
      }
      return { abgegeben, richtung, ueberzeugung, vorsaison: { gewertet, treffer } };
    }, null),
    karriere: safe(() => ({ ruhmeshalle: g.career.snapshot().hall.length, gewerteteSaisons: g.career.snapshot().scored ?? null }), null),
    // Entscheidungskarten und „Plan für Montag“ (decide.js): Wahl je Art, Pläne mit Notizen
    entscheidungen: safe(() => {
      const wahl = {}; let plaene = 0, notizen = 0;
      for (const p of g.players.values()) {
        for (const d of p.decide ?? []) wahl[d.k] = (wahl[d.k] ?? 0) + 1;
        if (p.plan) { plaene++; notizen += p.plan.notes?.length ?? 0; }
      }
      return { wahl, plaene, notizen };
    }, null),
    liste: rows,
  };
}, {
  label: 'Spieler (anonym): Verteilungen, Ligen, Battles, Karriere, Erfolge',
  covers: ['table:players', 'table:accounts', 'meta:bat', 'meta:prog', 'meta:clubs', 'meta:tour', 'meta:career',
    'modul:bat', 'modul:prog', 'modul:clubs', 'modul:tour', 'modul:career', 'modul:tradeJournal',
    ...['isAdmin', 'banned', 'joined', 'lastSeen', 'elo', 'battleStats', 'achievements', 'seasonsPlayed', 'bestReturn', 'cash', 'positions', 'realized', 'fees', 'trades', 'peakEquity',
      'wasDown20', 'locked', 'recalls', 'borrowAccrued', 'intAcc', 'intDebAcc', 'intEarned', 'intPaid', 'derivs', 'dayStartEquity', 'weekStartEquity', 'eqHist', 'exHist', 'exPrev', 'marginWarned', 'dayStats', 'tax', 'stakes', 'seasonOrders', 'seasonTrack', 'cpiStart', 'cashDays',
      'seasonAch', 'achNew', 'compliance', 'dividendCount', 'votes', 'novice', 'party', 'xp', 'league', 'quests', 'onb', 'unl', 'career', 'recap', 'weekRecap', 'alerts', 'watch', 'rival', 'bot', 'botOk', 'decide', 'plan', 'thesis'].map((f) => `player:${f}`)],
});

// ================================================================ Spielerfirmen (anonymer Gründer)
registerDiagnose('firmen', (c) => {
  const g = c.g, A = c.anon, D = g.diag?.st ?? {};
  const av = safe(() => g.firm.adminView(), { firms: [] });
  const list = g.firm?.list ?? [];
  const firms = av.firms.map((f, i) => {
    const pf = list[i];
    return {
      sym: f.symbol, branche: f.sector, status: f.status, gruender: pf ? A.pid(pf.owner) : null, rivale: f.rival, inhaber: f.holders, eingezahlt: Math.round(f.paid ?? 0),
      wert: Math.round(f.stake ?? 0), marktwert: f.mcap ? Math.round(f.mcap) : null, eigenkapital: f.book, rating: f.rating, berichte: f.reports, vertrauen: f.trust, glaubw: rd(f.credLog, 3),
      verfehlt: f.misses, adhoc: f.adhoc, skandale: f.scandals, gegruendet: f.foundedDay, boersengang: f.ipoDay, ende: f.ended ? { grund: f.ended.reason ?? f.ended.why ?? null, tag: f.ended.day ?? null } : null,
      betrieb: f.ctl ? { projekte: f.ctl.projects, einfuehrungen: f.ctl.launches, krise: f.ctl.crisis, stimmung: f.ctl.mood, standorte: f.ctl.sites, absicherungen: f.ctl.hedges, marke: f.ctl.brand ?? null } : null,
      kasse: pf?.book !== undefined ? Math.round(pf.book) : null,
    };
  });
  const players = firms.filter((f) => !f.rivale && f.status !== 'closed');
  const seasonFrac = Math.max(0.05, Math.min(1, (c.now - g.season.startedAt) / Math.max(1, g.season.endsAt - g.season.startedAt)));
  const cnt = D.cnt?.firma ?? {};
  const per = (k) => (players.length ? rd(((cnt[`${k}:spieler`] ?? 0) / players.length) / seasonFrac, 2) : null);
  return {
    an: av.enabled, anzahl: { aktiv: firms.filter((f) => f.status !== 'closed').length, spieler: players.length, rivalen: firms.filter((f) => f.rivale && f.status !== 'closed').length, beendet: firms.filter((f) => f.status === 'closed').length },
    takt: { zaehler: cnt, entscheidungenJeSaison: per('entscheidung'), zwischenberichteJeSaison: per('zwischenbericht'), krisenJeSaison: per('krise'),
      anlaesseJeSaison: players.length ? rd((((cnt['entscheidung:spieler'] ?? 0) + (cnt['zwischenbericht:spieler'] ?? 0) + (cnt['krise:spieler'] ?? 0)) / players.length) / seasonFrac, 2) : null, hochgerechnetAufSaison: seasonFrac < 1 },
    ausschreibungen: { offen: (av.tenders?.open ?? []).length, erledigt: (av.tenders?.done ?? []).length }, kaeufe: (av.buys ?? []).length, presse: { meldungen: (av.press?.list ?? []).length, gesperrt: (av.press?.locked ?? []).length },
    firmen: firms,
  };
}, { label: 'Spielerfirmen (Gründer anonym)', covers: ['meta:firm', 'modul:firm', 'player:firm'] });

// Paket 1 (firmpaket1.js): Patente, Großkunden, Aktionärsanträge, Telefonkonferenz – Felder an der Firma (pf.ip,
// pf.clients, pf.act, pf.call), gespeichert in meta:firm (oben abgedeckt); hier die Kennzahlen zum Ausbalancieren
registerDiagnose('firmenPaket1', (c) => {
  const list = (c.g.firm?.list ?? []).filter((pf) => pf.status !== 'closed');
  const sum = (fn) => list.reduce((a, pf) => a + (fn(pf) || 0), 0);
  const tones = {};
  for (const pf of list) for (const h of pf.call?.hist ?? []) for (const t of h.tones ?? []) tones[t] = (tones[t] ?? 0) + 1;
  return {
    patente: { aktiv: sum((pf) => pf.ip?.list?.length), lizenzen: sum((pf) => pf.ip?.inLic?.length), klagenOffen: sum((pf) => (pf.ip?.suits ?? []).filter((x) => x.role === 'beklagt' && x.status !== 'erledigt').length), nettoErtrag: rd(sum((pf) => pf.ipNet), 0), prozesskosten: rd(sum((pf) => pf.ipLaw), 0) },
    kunden: { firmen: list.filter((pf) => pf.clients).length, klumpenrisiko: list.filter((pf) => pf.clients?.cluster).length, verloren: sum((pf) => pf.clients?.lost?.length), gewonnen: sum((pf) => pf.clients?.n) },
    antraege: { offen: sum((pf) => (pf.act?.props ?? []).filter((x) => x.status === 'offen' || x.status === 'hv').length), entschieden: sum((pf) => pf.act?.hist?.length), misstrauen: list.filter((pf) => pf.act?.restrict).length },
    telefonkonferenz: { antworten: tones, streuung: rd(list.length ? sum((pf) => pf.call?.disp) / list.length : 0, 3), abschlag: rd(list.length ? sum((pf) => pf.p1risk) / list.length : 0, 4) },
  };
}, { label: 'Spielerfirmen: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz', covers: [] });

// Unternehmer-Liga und Vorkaufsvorsprung (firmleague.js): gespeichert in meta:firm (league) und am Spieler unter
// player:career (entWins, beide oben abgedeckt); hier nur Zählwerte ohne Namen
registerDiagnose('firmenLiga', (c) => safe(() => c.g.firm.league.stats(), null), { label: 'Spielerfirmen: Unternehmer-Liga und Vorkaufsvorsprung', covers: [] });

// Wachstum über Saisons (firmgrowth.js): pf.growth an der Firma und F.plus.growth (Saisonthema, Indexüberprüfungen),
// beides in meta:firm (oben abgedeckt); hier die Kennzahlen zum Ausbalancieren
registerDiagnose('firmenWachstum', (c) => {
  const F = c.g.firm;
  const list = (F?.list ?? []).filter((pf) => pf.status !== 'closed');
  const st = F?.plus?.growth ?? {};
  const stufen = {};
  for (const pf of list) { const t = pf.growth?.tier ?? 0; stufen[t] = (stufen[t] ?? 0) + 1; }
  const long = list.flatMap((pf) => pf.growth?.long ?? []);
  const done = list.flatMap((pf) => pf.growth?.done ?? []);
  return {
    stufen, langzeit: { laufend: long.filter((y) => y.status === 'laeuft').length, fertig: long.filter((y) => y.status === 'fertig').length, inBetrieb: done.filter((y) => y.status === 'aktiv').length, abgebrochen: done.filter((y) => y.status === 'abgebrochen').length, verzoegerungen: long.concat(done).reduce((a, y) => a + (y.delays ?? 0), 0) },
    gewinnniveau: rd(list.length ? list.reduce((a, pf) => a + (pf.growth?.k ?? 0), 0) / list.length : 0, 4),
    thema: st.theme ? { saison: st.theme.season, id: st.theme.id } : null, naechstes: st.next ? { saison: st.next.season, id: st.next.id } : null,
    wibo10: list.filter((pf) => pf.status === 'listed' && c.g.indices?.segOf?.(pf.symbol) === 'large').length,
    ueberpruefungen: (st.reviews ?? []).slice(0, 4).map((r) => ({ saison: r.season, kandidaten: r.cands?.length ?? 0, erfuellt: (r.cands ?? []).filter((x) => x.ok).length, aufnahme: !!r.in, herausnahme: r.out?.length ?? 0 })),
  };
}, { label: 'Spielerfirmen: Wachstum über Saisons (Stufen, Langzeitprojekte, Saisonthema, WIBO-10)', covers: [] });
// Risiko und Vorstandsanlässe (firmrisk.js, firmanlass.js, BALANCING 36): pf.bank (Bankgespräch, Verzichte, Kündigung,
// Zinsaufschläge), pf.risk (offenes Preisrisiko, letzter Schock), pf.anlass (offener Anlass, Folgen), pf.run (laufende
// Kosten im Gewinnniveau), Stufenwahl der Projekte (x.pick, x.signal, x.mode) und Teilwert der Langzeitprojekte (y.kPre) –
// alles an der Firma in meta:firm (oben abgedeckt); hier Kennzahlen ohne Namen
registerDiagnose('firmenRisiko', (c) => {
  const list = (c.g.firm?.list ?? []).filter((pf) => pf.status !== 'closed');
  const sum = (fn) => list.reduce((a, pf) => a + (fn(pf) || 0), 0);
  const ended = (c.g.firm?.list ?? []).filter((pf) => pf.ended?.reason === 'insolvenz').length;
  const anl = {};
  for (const pf of list) for (const x of pf.anlass?.log ?? []) anl[x.kind] = (anl[x.kind] ?? 0) + 1;
  return {
    bank: { gespraecheOffen: list.filter((pf) => pf.bank?.talk).length, brueche: sum((pf) => pf.bank?.breaches), verzichte: sum((pf) => pf.bank?.waivers), gekuendigt: list.filter((pf) => pf.bank?.called != null).length, zinsaufschlag: rd(sum((pf) => (pf.bank?.interest ?? 0) / (pf.scale || 1)), 0), insolvenzen: ended },
    preisrisiko: { offenMittel: rd(list.length ? sum((pf) => pf.risk?.u) / list.length : 0, 3), notenaufschlag: rd(list.length ? sum((pf) => pf.risk?.adj) / list.length : 0, 3), bewertungsabschlag: rd(list.length ? sum((pf) => pf.risk?.log) / list.length : 0, 4) },
    anlaesse: { offen: list.filter((pf) => pf.anlass?.cur).length, gesamt: sum((pf) => pf.anlass?.n), fristVerpasst: sum((pf) => (pf.anlass?.log ?? []).filter((x) => x.auto).length), arten: anl, folgenOffen: sum((pf) => pf.anlass?.later?.length) },
    stufenwahl: { offen: sum((pf) => (pf.projects ?? []).filter((x) => x.pick).length), zuegig: sum((pf) => (pf.projects ?? []).filter((x) => x.mode === 'zuegig').length), gruendlich: sum((pf) => (pf.projects ?? []).filter((x) => x.mode === 'gruendlich').length) },
  };
}, { label: 'Spielerfirmen: Kreditauflagen, Preisrisiko, Vorstandsanlässe, Stufenwahl', covers: [] });
// [Vermächtnis] (firmlegacy.js): Tradition, Saisonchronik, Gründerdividende, Nachfolge – Felder an der Firma (pf.legacy)
// und offene Raten (F.legacy) in meta:firm, Verkäufe des Spielers in player:career (beides oben abgedeckt)
registerDiagnose('firmenVermaechtnis', (c) => safe(() => legacyDiag(c.g.firm), null), { label: 'Spielerfirmen: Tradition, Chronik, Gründerdividende, Nachfolge', covers: [] });
// Einfluss statt Geld (firmnet.js): Wirtschaftsrat, Mentoring, Liefernetz – Zustand in meta:firm (Firms.net, pf.netChain,
// pf.netHit), oben abgedeckt; hier Kennzahlen ohne Namen
registerDiagnose('firmenNetz', (c) => (c.g.firm ? diagNet(c.g.firm) : null), { label: 'Spielerfirmen: Wirtschaftsrat, Mentoring, Liefernetz', covers: [] });
// Lieferkette (firmsc.js, docs/LIEFERKETTE.md 3.10): pf.sc und die Stückrechnung an den Produkten in meta:firm (oben
// abgedeckt); Einkaufsindizes (scindex.js) in meta:scIndex. Kennzahlen ohne Namen
registerDiagnose('firmenLieferkette', (c) => (c.g.firm ? safe(() => diagSc(c.g.firm), null) : null), { label: 'Spielerfirmen: Lieferkette (Produkte nach Preisklasse und Lagerart, Qualität, Nachfolger, Entscheidungen; Einkauf: Lieferanten, Störungen, Abweichung, Planquote; Logistik: Lieferquote, Wege, Lager, Fuhrpark, Kapitalbindung; Vertrieb: Anfragen, Abschlussquote, Wege, Absicherung, Abweichung; Rollen: Zuständigkeiten, Fristen; Handel: Lieferverträge zwischen Spielerfirmen)', covers: [] });
// Buchhaltung der Spielerfirmen (firmacc.js, docs/FIRMA-BUCHHALTUNG.md): pf.acc in meta:firm (oben abgedeckt). Je Firma
// Bilanz des Hauptbuchs, Abgleich mit der heutigen Bilanz (Kasse, Schulden, Eigenkapital), Befunde der Invarianten
registerDiagnose('firmenBuchhaltung', (c) => (c.g.firm ? safe(() => diagAcc(c.g.firm), null) : null), { label: 'Spielerfirmen: Buchhaltung (Hauptbuch je Firma, Abgleich Schatten gegen heutige Bilanz bei Kasse, Schulden und Eigenkapital, Invarianten)', covers: [] });
registerDiagnose('scIndex', (c) => safe(() => c.g.scIndex?.view() ?? null, null), { label: 'Einkaufsindizes der Lieferkette', covers: ['meta:scIndex', 'modul:scIndex'] });

// ================================================================ Rivalen und Bots
registerDiagnose('rivalen', (c) => {
  const g = c.g, D = g.diag?.st ?? {}, start = g.cfg.startCash || 1;
  const v = safe(() => g.rivals.view(), {});
  const tot = sum(Object.values(D.trade?.vol ?? {}));
  return {
    gewuenscht: v.desired, aktiv: safe(() => g.rivals.active().length, 0), ki: v.mind ? { an: v.mind.on, genutzt: v.mind.used, grenze: v.mind.limit, stats: v.mind.stats } : null,
    handelsanteil: { rivalen: tot ? rd((D.trade.vol.rivale ?? 0) / tot, 4) : null, bots: tot ? rd((D.trade.vol.bot ?? 0) / tot, 4) : null, marketMaker: tot ? rd((D.trade.vol.mm ?? 0) / tot, 4) : null },
    liste: safe(() => g.rivals.all().map((p) => ({ name: p.name, aktiv: !!p.rival?.active, strategie: p.rival?.style ?? p.rival?.strategy ?? p.rival?.kind ?? null, rendite: rd(g.equity(p) / start - 1, 4), trades: p.trades ?? 0, gebuehren: Math.round(p.fees ?? 0) })), []),
  };
}, { label: 'Rivalen und Bots', covers: ['meta:rivals', 'modul:rivals'] });

// ================================================================ Nachrichten und RSS-Feeds
// core:news: an jeder echten Meldung analysis.region (inland|europa|usa|asien|welt), analysis.regionBy (Herkunft der Region:
// wort = Schlagwort, llm = Sprachmodell, quelle = Standardregion des Feeds, standard = keine Angabe → inland) und
// analysis.home (Übertragungsfaktor der Stimmung auf Wiborien, newsanalysis.js toHome) – hier als Zählung `regionen`
// („usa-abgeschwaecht“ = Wirkung abgeschwächt), `regionHerkunft` und je Stichprobe region/regionBy/home. Je Feed die
// Standardregion (feeds.js, eigene Feeds aus settings.news.feedRegions).
registerDiagnose('nachrichten', (c) => {
  const g = c.g, D = g.diag, N = D?.st?.news ?? {};
  const active = new Set(c.settings?.news?.feeds ?? []);
  const regs = c.settings?.news?.feedRegions ?? null;
  const feeds = Object.entries(D?.feedStats ?? {}).map(([url, f]) => {
    const info = feedInfo(url, regs);
    return {
      name: info.name, kategorie: info.cat ?? null, host: host(url), eigener: !!info.custom, aktiv: active.has(url), gewicht: info.weight, standardRegion: info.region ?? null,
      abrufe: f.polls, ok: f.ok, fehler: f.fail, fehlerArten: f.errKinds, fehlerInFolge: f.failStreak, letzterFehler: f.lastErr,
      eintraege: f.items, neu: f.fresh, dubletten: f.dup, ueberzaehlig: f.overflow, verzoegerungMin: f.delayN ? rd(f.delaySum / f.delayN / 60_000, 1) : null,
      letzterAbruf: f.lastAt || null, letzterErfolg: f.lastOkAt || null, letzteNeue: f.lastFreshAt || null,
    };
  });
  for (const url of active) if (!D?.feedStats?.[url]) { const info = feedInfo(url, regs); feeds.push({ name: info.name, kategorie: info.cat ?? null, host: host(url), aktiv: true, standardRegion: info.region ?? null, abrufe: 0 }); }
  const by = N.by ?? {};
  const real = (by.llm ?? 0) + (by.regeln ?? 0);
  const ns = g.news ?? [];
  return {
    an: !!c.settings?.news?.enabled, abrufMin: c.settings?.news?.intervalMin ?? null, simuliertAlleMin: c.settings?.news?.simulatedEveryMin ?? null,
    feeds,
    auswertung: {
      gesamt: N.n ?? 0, echt: N.real ?? 0, nachArt: by, anteilKi: real ? rd((by.llm ?? 0) / real, 3) : null, nachQuelle: N.src ?? {}, stimmung: N.sent ?? {}, staerke: N.str ?? {},
      branchen: N.sectors ?? {}, themen: N.topics ?? {}, regionen: N.region ?? {}, regionHerkunft: N.regionBy ?? {}, mitKurswirkung: N.moved ?? 0, anteilMitWirkung: N.n ? rd((N.moved ?? 0) / N.n, 3) : null,
      folgemeldungen: N.followUp ?? 0, nichtRelevant: N.irrelevant ?? 0, gedaempft: N.damped ?? 0, deckelErreicht: N.capped ?? 0,
      wirkungMittelPct: N.moved ? rd(N.impSum / N.moved, 3) : null, wirkungMaxPct: rd(N.impMax ?? 0, 3),
    },
    budget: safe(() => g.newsBudget.view(Date.now())), sprachmodell: safe(() => c.ctx?.news?.status?.()),
    aktuell: ns.length, stichprobe: D?.sample ?? [],
    zeitung: safe(() => g.press?.diagView?.()),   // Börsenzeitung: Ausgaben je Art, Erscheinen nach Kalender, Wochenbasis (press.js)
    firmenMitteilungen: safe(() => g.firmPress?.diagView?.()),   // Ad-hoc- und Pressemitteilungen der Computerfirmen (firmpress.js), ohne Texte
  };
}, { label: 'RSS-Feeds und Nachrichtenwirkung (mit Region und Übertragung auf Wiborien)', covers: ['core:news', 'meta:press', 'modul:press', 'meta:firmPress', 'modul:firmPress', 'modul:newsBudget', 'kv:diagNews'] });

// ================================================================ Kalender-Abo (iCal, calfeed.js)
// Nur Zählungen: aktive Schlüssel, Nutzung, Abrufe seit dem Start – nie Schlüssel, Kennungen oder Spieler.
registerDiagnose('kalenderAbo', (c) => safe(() => c.ctx?.calFeed?.diag() ?? {
  eingeschaltet: c.settings?.game?.calFeed !== false, aktiveSchluessel: [...c.g.players.values()].filter((p) => p.calFeed && !p.banned).length,
}, null), { label: 'Kalender-Abo (iCal): eingeschaltet, Anzahl aktiver Schlüssel, davon in 24 h und 7 Tagen abgerufen, Abrufe seit Start (zwischengespeichert, gebremst, nicht gefunden) – keine Schlüssel, keine Spieler', covers: ['player:calFeed'] });

// ================================================================ reMarkable
registerDiagnose('remarkable', (c) => safe(() => c.ctx?.remarkable?.diag() ?? { eingeschaltet: c.settings?.game?.remarkable !== false }, null),
  { label: 'reMarkable (PDF über die reMarkable-Cloud): eingeschaltet, Schlüssel und Programm vorhanden, Zahl der Kopplungen je Zustand und Gerät, Morgenausgabe/Wochenplan und Formulare des Tages eingeschaltet, auf Unterordner umgestellte Kopplungen, Warteschlange, Abholen zu festen Zeiten, nach Erledigt verschobene Formulare, Versand, Wiederholungen und Fehler je Art seit Start – keine Spieler, keine Token, keine Fehlertexte', covers: ['table:remarkable'] });

// ================================================================ E-Ink-Infomonitor
registerDiagnose('infomonitor', (c) => safe(() => c.g.eink?.diag() ?? null, null),
  { label: 'E-Ink-Infomonitore (nur Kennzahlen: Geräte, Abrufe, 304 auch bei unwesentlicher Änderung, Nachtbilder, Renderzeit, Firmwarestände, Taktung und Nachtruhe je Einstellung, Akku-Prognosen als Median aus dem Akku-Verlauf je Gerät – keine Schlüssel, keine Spieler, kein Verlauf einzelner Geräte; Spieler-Einstellungen p.eink nur als Zählung je Modus und Nachtruhe, ab Firmware 1.4.0 auch Tageszeit-Profile, Ereignis-Sprung, Lieblingsseite und Unterseiten je Seite als Zählung; Update-Fenster je Gerät, erzwungene Updates, Unterseiten-Abrufe, Sprünge, WLAN-Aufträge als Zähler – nie SSIDs oder Passwörter; Anzeige-Einstellungen p.eink.view in infomonitorAnsicht)', covers: ['table:eink_devices', 'player:eink'] });
// Gerätemeldungen der Infomonitore (Firmware ab 1.3.0): Kennwerte bei jedem Abruf (X-Diag), Tastendrücke mit Spannungen der
// Tastenleitern (X-Keys), Selbsttest-Berichte, Update-Fehlschläge und Rückfälle, Geräte-Einstellungen. Je Gerät nur eine
// laufende Nummer – keine Geräte-ID, kein Spieler, kein Gerätename, die WLAN-Kennung (SSID) nur als gesalzener Hash.
// Gespeichert in eink_devices (Felder kv, keys, reports, events, ota, opt, ab 1.3.2 acts – Wirkung je Tastendruck); dient dem Einmessen der geschätzten
// Tastenspannungen und der Fehlersuche bei Teilaktualisierung, Graustufen und Updates. Ab 1.4.0 stehen in kennwerte auch
// ui (Sekunden seit dem letzten Tastendruck), pq/pd/fd (Anzahl und Dauer der Teil- und Vollbilder), pt (Testmuster) und cs
// (Unterseiten im Flash); opt mit Update-Fenster und Vollbild-Abstand. Die WLAN-Felder (wifi, nets, wpub) sind ausgenommen (unten).
// Ab Firmware 1.3.1 bzw. 1.4.4 dazu wk (Weckgründe je Wachphase in Stundenfächern über 7 Tage, letzter Weckgrund, Strecke am
// Akku ohne Zeitgeber) → wecken, und otaErr (Grund des letzten misslungenen Updates, X-Diag of/oh/oe/ov) → updateFehler.
registerDiagnose('infomonitorGeraete', (c) => safe(() => c.g.eink?.diagDevices?.() ?? null, null),
  { label: 'Infomonitor-Gerätemeldungen (je Gerät anonym nummeriert: Firmware, Kennwerte wie Akku-Spannung/-Strom/-Temperatur, Zeiten, freier Speicher, Tastendrücke mit Spannungen und Rohwerten der Tastenleitern (auch ohne erkannte Taste, mit USB/Light-Sleep) samt Spannweite je Taste, Ruhewerte und eingemessene Tastenzentren, Selbsttest-Berichte, Update-Fehlschläge und Rückfälle samt gemeldetem Grund, Weckgründe (Zeitgeber, Knopf, Kaltstart, Neustart je 24 h/7 Tage, Warnung „wacht am Akku nicht von selbst auf“), Geräte-Einstellungen – keine Geräte-ID, kein Spieler, SSID nur als Hash)', covers: ['table:eink_devices'] });
// Anzeige-Einstellungen je Spieler (p.eink.view: QR-Codes, Kursbilder, Großanzeige) und zugeschaltete neue Seiten – nur Zählungen,
// ohne Spieler und ohne gewählte Kürzel; gespeichert in player:eink (oben abgedeckt)
registerDiagnose('infomonitorAnsicht', (c) => safe(() => viewDiag(c.g), null),
  { label: 'E-Ink-Infomonitor: Anzeige-Einstellungen (QR-Codes aus, Zeitraum und Füllung der Kursbilder, Großanzeige Depot oder Wert) und zugeschaltete Seiten Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel – nur Zählungen' });
// Akku-Verlauf (eink_devices bh: bis 30 Tage, ein Punkt je Stunde, Ladekennung) und Zählwerk je Gerät (eink_devices use:
// Weckabrufe je Seite mit Takt, Tastendrücke, gemeldete WLAN-/Zeichen-/Wachzeiten) – hier nur als Mediane über alle Geräte.
// Dazu die neuen Seiten (Termine, Rangliste & Liga, Depot im Detail, Wochenrückblick), Nachtbild und Urkunde (player:eink).
registerDiagnose('infomonitorAkku', (c) => safe(() => ({ akku: akkuDiag([...(c.g.eink?.byId?.values?.() ?? [])]), seiten: moreDiag(c.g) }), null),
  { label: 'E-Ink-Infomonitor: gemessener Akkuverbrauch (%/Tag und mAh/Tag ohne Ladezeiten, Messtage, Ladevorgänge) und geschätzte Verbrauchsanteile (WLAN, Zeichnen, Wachzeit, Tiefschlaf, größter Posten) als Mediane über alle Geräte; zugeschaltete Seiten Termine, Rangliste & Liga, Depot im Detail, Wochenrückblick, gewähltes Nachtbild und Urkunden – nur Zählungen, keine Geräte, keine Spieler', covers: ['table:eink_devices', 'player:eink'] });

// ================================================================ Bildmodell (imagegen.js)
// Nur Zahlen: eingeschaltet, Arten, Warteschlange, Budget, Sicherung, Ergebnisse seit Start, Bilder je Art und Zustand, Speicher –
// kein Endpunkt, kein Modell- oder Prüfmodellname, kein Schlüssel, keine Bildbeschreibungen, keine Fehlertexte.
registerDiagnose('bildmodell', (c) => safe(() => c.g.imagegen?.diag() ?? { eingeschaltet: !!c.settings?.news?.bildOn }, null),
  { label: 'Bildmodell: eingeschaltet, Arten, Warteschlange, Stundenbudget, Sicherung, Ergebnisse seit Start (ok, Fehler, verworfen), Bilder je Art und Zustand, Speicher – ohne Endpunkt, Schlüssel und Beschreibungen', covers: ['table:genimages', 'modul:imagegen'] });

// ================================================================ KI (Sprachmodell)
registerDiagnose('ki', (c) => {
  const st = safe(() => c.g.llm.status(), {});
  const purposes = (st.purposes ?? []).map((p) => {
    const tries = (p.ok ?? 0) + (p.failed ?? 0) + (p.fallback ?? 0);
    return { zweck: p.name, grenzeStd: p.perHour, genutzt: p.used, ok: p.ok, fehler: p.failed, rueckfall: p.fallback, rueckfallQuote: tries ? rd((p.fallback + p.failed) / tries, 3) : null, repariert: p.repaired ?? 0, zweiterVersuch: p.retried ?? 0, letzteMs: p.lastMs, ablehnungen: (p.rejects ?? []).map((r) => ({ art: r.kind, grund: r.reason, n: r.n })),
      offline: p.off ? { texte: p.off.n, wiederholt: p.off.wiederholt, quote: p.off.quote, fehlschlag: p.off.fehlschlag } : null };
  });
  const tot = purposes.reduce((a, p) => ({ ok: a.ok + (p.ok ?? 0), f: a.f + (p.fehler ?? 0) + (p.rueckfall ?? 0) }), { ok: 0, f: 0 });
  return {
    eingerichtet: !!st.configured, erreichbar: !!st.available, sicherung: st.breaker ? { offen: st.breaker.open, fehlschlaege: st.breaker.fails, ausgeloest: st.breaker.opened, letzterFehler: st.breaker.lastError } : null,
    warteschlange: st.queue, summen: st.totals, rueckfallQuote: tot.ok + tot.f ? rd(tot.f / (tot.ok + tot.f), 3) : null, zwecke: purposes,
    // Offline-Texte (offtext/): je Offline-Zweck Zahl, Wiederholungsquote, Prüfgründe; nurOffline = Admin-Schalter llmOffline
    nurOffline: !!st.offline, offlineTexte: safe(() => c.g.offtext?.diag() ?? [], []),
    // Ersatztexte je Bereich (Gebiet A–D der Offline-Texte): Rückfälle und Fehler des Modells gegen Modelltexte seit dem Start
    ersatzJeBereich: safe(() => jeGebiet(purposes.map((p) => ({ zweck: p.zweck, ersatz: (p.rueckfall ?? 0) + (p.fehler ?? 0), modell: p.ok ?? 0 }))), []),
  };
}, { label: 'Sprachmodell: Zwecke, Aufrufe, Fehler, Rückfälle', covers: ['modul:llm', 'meta:offtext', 'modul:offtext', 'kv:kiOps', 'kv:kiCoach', 'kv:story', 'kv:prtFazit', 'kv:portrait', 'modul:coach', 'modul:story', 'modul:portrait', 'modul:stage'] });

// Text-Werkstatt der Offline-Texte (offtext/werkstatt.js): Bausteine, Vorschläge, Bewertungen, Schattenpaare und die
// Auswertung der echten Texte der letzten Tage (Varianz, Satzanfänge, Prüffehler, Ausfälle, Funktionen ohne Offline-Text)
registerDiagnose('offlineWerkstatt', (c) => safe(() => c.g.offwerk?.diag() ?? null, null),
  { label: 'Offline-Texte: Text-Werkstatt (eigene und gelernte Bausteine, Bewertungen, Schattenmodus) und Auswertung der echten Texte je Zweck', covers: ['meta:offwerk', 'modul:offwerk'] });

// ================================================================ Betrieb
/** Lauf einer Sicherung für den Export (ohne Pfade): Zeitpunkt, Ergebnis, Dauer, Fehler */
const runOf = (r) => (r ? { ts: r.ts ?? null, ok: r.ok ?? null, ms: r.ms ?? null, datei: r.name ?? r.file ?? null, fehler: noPath(r.error) } : null);
/** Pfade aus Meldungen entfernen (Zielordner können Namen enthalten) */
const noPath = (t) => (t ? String(t).replace(/(^|[\s„"'(])\/[^\s“"')]*/g, '$1[Pfad]').slice(0, 200) : null);
/**
 * Sicherungsstatus je Art: täglich (store.dailyBackup, Ordner backups im Datenverzeichnis) und außer Haus (backupsync.js).
 * Ist eine Art nie gelaufen, steht in grund, warum (nicht eingerichtet, abgeschaltet, noch kein Handelsschluss …).
 */
export function backupStatus(store, sync, settings) {
  const list = safe(() => store.backupList(), []) ?? [];
  const daily = list.filter((b) => /^wibosim-\d{4}-\d{2}-\d{2}\.db$/.test(b.name)).sort((a, b) => b.ts - a.ts);
  const mem = store?.lastDaily ?? null;
  const saved = mem ? null : safe(() => store.metaGet('sysDailyBackup'));
  const last = mem ?? saved;
  const off = store && store.backup !== Object.getPrototypeOf(store).backup;   // Simulationen: store.backup = () => null
  const taeglich = {
    ziel: 'lokal (Ordner backups im Datenverzeichnis)', letzter: runOf(last), quelle: mem ? 'dieser Serverlauf' : saved ? 'gespeichert (früherer Serverlauf)' : daily[0] ? 'Datei' : null,
    neuesteDatei: daily[0] ? { datei: daily[0].name, ts: Math.round(daily[0].ts), mb: rd(daily[0].size / 1e6, 1) } : null, anzahlDateien: daily.length,
    uebersprungen: store?.lastDailySkip ?? null,
    grund: last || daily[0] ? null : off ? 'abgeschaltet (Simulation/Messskript)' : 'noch nie gelaufen: die Sicherung entsteht nach dem ersten Handelsschluss',
  };
  if (last && last.ok === false) taeglich.grund = `letzter Lauf fehlgeschlagen: ${noPath(last.error) ?? '?'}`;
  let ausserHaus;
  if (!sync) ausserHaus = { eingerichtet: false, grund: 'nicht eingerichtet (kein Modul in diesem Prozess)' };
  else {
    const dir = String(settings?.upkeep?.sysBackupDir ?? safe(() => sync.cfg().sysBackupDir, '') ?? '').trim();
    const problem = dir ? safe(() => sync.problem(), null) : null;
    const st = sync.state ?? {};
    ausserHaus = {
      eingerichtet: !!dir, ziel: dir ? { gesetzt: true, erreichbar: !problem, gleicherDatentraeger: safe(() => sync.sameDisk(sync.target), null) } : { gesetzt: false },
      letzter: runOf(st.last), letzterErfolg: st.lastOk ? { ts: st.lastOk.ts, datei: st.lastOk.file ?? null } : null, laeuft: !!sync.running,
      verlauf: (st.history ?? []).slice(0, 5).map(runOf),
      grund: !dir ? 'nicht eingerichtet: kein Zielordner (Einstellung „Sicherung außer Haus“ → Zielordner bzw. BACKUP_DIR; leer = aus)' : problem ? `kein Lauf möglich: ${noPath(problem)}` : !st.last ? 'noch nie gelaufen: wartet auf die erste tägliche Sicherung' : st.last.ok === false ? `letzter Lauf fehlgeschlagen: ${noPath(st.last.error) ?? '?'}` : null,
    };
  }
  return { taeglich, ausserHaus, anzahl: list.length, wiederherstellungsprobe: safe(() => sync?.probe?.state?.last ?? null) };
}

registerDiagnose('betrieb', (c) => {
  const g = c.g, X = c.ctx ?? {}, D = g.diag?.st ?? {}, store = g.store;
  const mem = process.memoryUsage();
  let dbBytes = null;
  try { dbBytes = fs.statSync(store.file).size + (fs.existsSync(`${store.file}-wal`) ? fs.statSync(`${store.file}-wal`).size : 0); } catch { dbBytes = null; }
  const audit = safe(() => store.db.prepare('SELECT action, COUNT(*) AS n, MAX(ts) AS last FROM audit WHERE ts >= ? GROUP BY action ORDER BY n DESC').all(g.season.startedAt), []);
  const http = Object.entries(D.http ?? {}).map(([r, h]) => ({ route: r, n: h.n, mittelMs: rd(h.ms / h.n, 1), maxMs: rd(h.max, 1), fehler4: h.e4, fehler5: h.e5 })).sort((a, b) => b.n - a.n).slice(0, 80);
  const bugs = safe(() => X.bugs?.list?.() ?? [], []);
  const bugKinds = {};
  for (const b of bugs) bugKinds[b.kind ?? '?'] = (bugKinds[b.kind ?? '?'] ?? 0) + 1;
  const log = serverLogTail(200).map((l) => ({ ts: l.ts, stufe: l.level, text: String(l.text ?? '').split('\n')[0].slice(0, 300) }));
  const logKinds = {};
  for (const l of log) { const k = (l.text.match(/^\[[^\]]+\]/)?.[0] ?? l.text.slice(0, 30)); logKinds[k] = (logKinds[k] ?? 0) + 1; }
  return {
    takt: { mittelMs: D.tick?.n ? rd(D.tick.sum / D.tick.n, 2) : null, spitzeMs: rd(D.tick?.max ?? 0, 1), emaMs: rd(X.hub?.metrics?.tickMs ?? 0, 2), takte: X.hub?.metrics?.ticks ?? null, fehler: X.hub?.metrics?.tickErrors ?? null, ziel: c.settings?.game?.tickMs ?? null },
    speicher: { rssMb: Math.round(mem.rss / 1e6), heapMb: Math.round(mem.heapUsed / 1e6) }, datenbankMb: dbBytes !== null ? rd(dbBytes / 1e6, 1) : null,
    sicherung: safe(() => backupStatus(store, X.backupSync, c.settings), null),
    datenpflege: safe(() => X.upkeep?.state ?? null), warnungen: safe(() => (X.backupSync?.warnings?.() ?? []).map((w) => w.text)),
    ausfallMeldungen: safe(() => { const v = X.watch?.alerts?.view?.(); return v ? { aktiv: (v.active ?? []).map((a) => ({ titel: a.title, seit: a.since })), protokoll: (v.log ?? []).slice(0, 30).map((e) => ({ art: e.kind, text: e.text, ts: e.ts ?? e.at ?? null })) } : null; }),
    wiederherstellungsprobe: safe(() => X.watch?.probe?.state?.last ?? null),
    update: safe(() => ({ zustand: X.updateCheck?.state?.status ?? null, fenster: X.upd?.state?.phase ?? null })),
    stoerungen: safe(() => c.g.faults.view()),   // abgesicherte Nebenmodule, nicht endliche Zahlen, ausgesonderte Buchungen (faults.js)
    protokoll: { anzahl: log.length, nachArt: logKinds, letzte: log.slice(-80) },
    audit: (audit ?? []).map((a) => ({ art: a.action, n: a.n, zuletzt: a.last })),
    http, websocket: { verbunden: X.hub?.clients?.size ?? null, nachrichten: X.hub?.metrics?.wsMessages ?? null, abgewiesen: X.hub?.metrics?.wsRejected ?? null, httpAnfragen: X.hub?.metrics?.httpRequests ?? null },
    clientFehler: D.clientErr ?? {}, clientVerworfen: D.cnt?.client?.verworfen ?? 0,
    fehlerberichte: { anzahl: bugs.length, offen: bugs.filter((b) => !b.done).length, nachArt: bugKinds, letzte: bugs.slice(0, 20).map((b) => ({ ts: b.ts, art: b.kind, fehler: b.errors, erledigt: b.done })) },
    agentenSchluessel: safe(() => store.db.prepare('SELECT COUNT(*) AS n FROM api_keys').get().n, null),
    bilder: safe(() => store.db.prepare('SELECT kind, status, COUNT(*) AS n FROM images GROUP BY kind, status').all(), null),
    meldungenNachrichten: safe(() => store.db.prepare('SELECT COUNT(*) AS n FROM dm_reports').get().n, null), meldungenBilder: safe(() => store.db.prepare('SELECT COUNT(*) AS n FROM image_reports').get().n, null),
  };
}, {
  label: 'Betrieb: Takt, Speicher, Sicherung, Protokoll, Audit, Antwortzeiten, Client-Fehler',
  covers: ['modul:faults', 'table:audit', 'table:api_keys', 'table:images', 'table:image_reports', 'table:dm_reports', 'kv:upkeep', 'kv:sysBackupSync', 'kv:sysDailyBackup', 'kv:sysRestoreProbe', 'kv:sysAlerts', 'kv:updGate', 'kv:diag', 'modul:diag', 'modul:llm'],
});

// ================================================================ Missbrauch / Ausnutzung (anonym)
registerDiagnose('missbrauch', (c) => {
  const g = c.g, A = c.anon, D = g.diag?.st ?? {}, start = g.cfg.startCash || 1;
  const mv = safe(() => c.ctx?.watch?.multi?.view?.() ?? g.multi?.view?.());
  const pairs = Object.values(D.trade?.pairs ?? {}).sort((a, b) => b - a);
  const cases = (g.cases ?? []).filter((x) => (x.ts ?? 0) >= g.season.startedAt);
  const byKind = {};
  for (const x of cases) byKind[x.kind] = (byKind[x.kind] ?? 0) + 1;
  const humans = humansOf(g).filter((p) => !p.banned && (p.trades ?? 0) > 0);
  const rets = humans.map((p) => ({ p, r: safe(() => g.equity(p) / start - 1, 0) })).sort((a, b) => b.r - a.r);
  const top = rets.slice(0, 5).map(({ p, r }) => {
    const firm = safe(() => g.firm.firmOf(p.id));
    return { id: A.pid(p), rendite: rd(r, 4), trades: p.trades ?? 0, gebuehren: Math.round(p.fees ?? 0), aufsichtFaelle: p.compliance?.cases ?? 0, gruender: !!firm, shorts: Object.values(p.positions ?? {}).filter((x) => x.qty < 0).length, hebelprodukte: Object.keys(p.derivs ?? {}).length, abendAnteil: null };
  });
  return {
    // Signale nur als Art und Punkte (die Begründungstexte können Spielernamen enthalten); Anschluss-Freigaben nur gezählt, nie Hashes
    mehrfachkonten: mv ? { an: mv.enabled, verdachtsfaelle: (mv.pairs ?? []).length, offen: mv.open, punkte: dist((mv.pairs ?? []).map((p) => p.score)), signale: (mv.pairs ?? []).slice(0, 20).map((p) => ({ a: A.pid(p.a?.id), b: A.pid(p.b?.id), punkte: p.score, signale: (p.signals ?? []).map((s) => ({ k: s.k, punkte: s.pts })), markiert: p.mark?.mark ?? null, freigegeben: p.allow?.via ?? null })), gespeichert: mv.stored,
      freigabe: { antraegeBeiSpielleitung: mv.requests ?? 0, paareFreigegeben: (mv.pairs ?? []).filter((p) => p.allow).length, gruppen: (mv.groups ?? []).length, gruppenFreigegeben: (mv.groups ?? []).filter((g) => g.allow).length, kontenInGruppen: dist((mv.groups ?? []).map((g) => g.n)), meldungAn: !!mv.notify, antraegeAn: !!mv.requestsOn } } : null,
    spielerpaare: { anzahl: pairs.length, haeufigste: pairs.slice(0, 10), mehrAls20: pairs.filter((n) => n > 20).length },
    aufsicht: { faelleSaison: cases.length, nachArt: byKind },
    hoechsteRenditen: top,
    insider: safe(() => g.firm.list.reduce((a, pf) => a + (pf.dd?.length ?? 0), 0), null),
    abendWochenendeAnteil: safe(() => { const T = D.trade; const all = T.cont + T.auction + T.evening + T.weekend; return all ? rd((T.evening + T.weekend) / all, 4) : null; }),
  };
}, { label: 'Missbrauch und Ausnutzung (Signale, anonym)', covers: ['core:cases', 'modul:reg', 'modul:multi', 'kv:guardMulti'] });

// ================================================================ Spielerlebnis und Bindung
registerDiagnose('spielerlebnis', (c) => {
  const g = c.g, now = c.now;
  const u = safe(() => g.datUsage?.view?.({}));
  const humans = humansOf(g);
  const joined = humans.filter((p) => p.joined);
  const back = (d) => { const old = joined.filter((p) => now - p.joined > d * DAY); return old.length ? rd(old.filter((p) => (p.lastSeen ?? 0) - p.joined >= d * DAY).length / old.length, 3) : null; };
  const onb = humans.map((p) => p.onb).filter(Boolean);
  const onbDone = onb.filter((o) => o.done || o.finished || o.completed).length;
  const quests = humans.flatMap((p) => Object.values(p.quests?.list ?? p.quests?.items ?? {}));
  return {
    nutzung: u ? { aktivJeTag: u.active, aktiv7: rd(u.activeAvg7, 1), aktiv30: rd(u.activeAvg30, 1), sitzungen: u.sessions, geraete: u.devices?.sum, funktionen: (u.groups ?? []), ansichten: (u.views ?? []).map((v) => ({ ansicht: v.name, d7: v.d7, d30: v.d30 })), wenigGenutzt: (u.low ?? []).map((x) => x.name), trichter: u.funnel, ordertypen: u.orderTypes } : null,
    rueckkehr: { nach1Tag: back(1), nach7Tagen: back(7) },
    einstieg: { mitDaten: onb.length, abgeschlossen: onbDone, abbruchQuote: onb.length ? rd(1 - onbDone / onb.length, 3) : null, ohneTrade: humans.filter((p) => !(p.trades > 0)).length },
    aufgaben: { gesamt: quests.length, erledigt: quests.filter((q) => q?.done || q?.claimed).length },
    tippspiel: safe(() => {
      // Fragen mit Antworten, Sicherheit (1–3) und Punkten je Tipp (predict.js); Analysen: Punkte nach Größe und Treffsicherheit
      const s = g.predict.snapshot(); const qs = s.questions ?? [];
      const conf = { 1: 0, 2: 0, 3: 0 }, got = [];
      for (const q of qs) { for (const pid of Object.keys(q.answers ?? {})) conf[q.conf?.[pid] ?? 2] = (conf[q.conf?.[pid] ?? 2] ?? 0) + 1; for (const v of Object.values(q.got ?? {})) got.push(v); }
      const runde = {}; for (const q of qs) runde[q.round ?? 'evening'] = (runde[q.round ?? 'evening'] ?? 0) + 1;
      return { fragen: qs.length, runde, tipps: qs.reduce((a, q) => a + Object.keys(q.answers ?? {}).length, 0), sicherheit: conf, punkteJeTipp: dist(got), saisonpunkte: dist(Object.values(s.scores ?? {}).map((x) => x.pts)) };
    }),
    analysen: safe(() => { const st = g.analyses.snapshot(); const done = (st.list ?? []).filter((a) => a.status === 'done' && Number.isFinite(a.pts)); return { ausgewertet: done.length, punkte: dist(done.map((a) => a.pts)), trefferquote: done.length ? rd(done.filter((a) => a.hit).length / done.length, 3) : null, mitKursziel: done.filter((a) => a.target).length, zielErreicht: done.filter((a) => a.targetHit).length }; }),
    einladungen: safe(() => g.invites.stats()),
    umfrage: safe(() => ({ an: !!c.ctx?.dat?.survey })),
  };
}, {
  label: 'Spielerlebnis und Bindung',
  covers: ['meta:predict', 'modul:predict', 'meta:analyses', 'modul:analyses', 'modul:datUsage', 'modul:onb', 'modul:unl', 'modul:invites', 'modul:todo', 'modul:social', 'table:usage_daily', 'table:invites', 'table:invite_codes', 'table:survey_done', 'table:survey_answers', 'kv:datSurveySecret'],
});

// ================================================================ Eingriffe der Spielleitung
registerDiagnose('eingriffe', (c) => {
  const g = c.g, db = g.store?.db, D = g.diag?.st ?? {};
  const rows = safe(() => db.prepare("SELECT ts, action, detail FROM audit WHERE ts >= ? AND actor NOT IN ('Bot-Erkennung') ORDER BY id DESC LIMIT 400").all(g.season.startedAt - 30 * DAY), []) ?? [];
  const settingsChanges = [], counts = {};
  for (const r of rows) {
    counts[r.action] = (counts[r.action] ?? 0) + 1;
    if (r.action === 'settings') { const d = safe(() => JSON.parse(r.detail), {}); settingsChanges.push({ ts: r.ts, geaendert: (d.changed ?? []).filter((k) => !SENSITIVE_KEY.test(k.split('.').pop())), geheim: (d.changed ?? []).filter((k) => SENSITIVE_KEY.test(k.split('.').pop())).length }); }
  }
  const admin = D.flows?.admin ?? null;
  return {
    hinweis: 'alt → neu steht nicht im Audit-Log (nur geänderte Schlüssel); aktuelle Werte unter einstellungen.abweichungen',
    einstellungen: settingsChanges.slice(0, 60), nachArt: counts,
    nachschuesse: admin ? { n: admin.n, gutgeschrieben: Math.round(admin.plus), belastet: Math.round(admin.minus) } : null,
    sperren: humansOf(g).filter((p) => p.banned).length, szenario: g.season.scenario?.id ?? null,
  };
}, { label: 'Eingriffe der Spielleitung', covers: [] });

// ================================================================ Verlauf und Zeitreihen (Zeitraum wählbar: period)
registerDiagnose('verlauf', (c) => {
  const d = c.g.diag;
  const all = d?.hist ?? [];
  const tage = all.filter((h) => inPeriod(c, h.day));
  return {
    zeitraum: period(c), tage, saisons: d?.seasons ?? [], haltDauerTage: HIST_DAYS,
    // weniger Tage als gewählt: Aufzeichnung jünger als der Zeitraum (z. B. erst seit einem Update) – nicht gekürzt
    aufzeichnungAb: all[0]?.day ?? null,
  };
}, { label: `Tagesschnappschüsse (gewählter Zeitraum, aufbewahrt ${HIST_DAYS} Handelstage) und frühere Saisons`, covers: ['kv:diagHist'] });

registerDiagnose('zeitreihen', (c) => {
  const g = c.g, von = period(c).vonTag;
  const idx = safe(() => Object.fromEntries(Object.entries(g.indices.st.hist).map(([id, h]) => [id, thin(h.filter(([d]) => d >= von), 150)])), {});
  const hist = (g.diag?.hist ?? []).filter((h) => h.day >= von);
  return {
    indizes: idx,
    konjunktur: thin(hist.map((h) => ({ tag: h.day, ...h.macro })), 150),
    spieler: thin(hist.map((h) => ({ tag: h.day, gesamt: h.players, aktiv: h.active1, mitTrades: h.traders })), 150),
    renditeMedian: thin(hist.map((h) => ({ tag: h.day, p50: h.ret?.p50 ?? null })), 150),
  };
}, { label: 'Zeitreihen je Tag im gewählten Zeitraum (ausgedünnt)', covers: [] });

/** Zeilen der Tagesreihe im gewählten Zeitraum (einmal je Export) */
function seriesRows(c) {
  if (!c._rows) c._rows = loadDays(c.g, period(c).vonTag);
  return c._rows;
}

// Tagesreihen (diagseries.js, Tabelle diag_days): je Aktie Schluss, innerer Wert, Abstand, Market-Maker-Bestand,
// Unterbrechungen, Rendite, Schwankung im Tagesverlauf und Umsatz; Nachrichtenbilanz je Gruppe; Konjunktur und Stimmung
registerDiagnose('tagesreihen', (c) => {
  const rows = seriesRows(c);
  const v = seriesView(rows);
  return {
    zeitraum: period(c), aufbewahrt: SERIES_KEEP, aufzeichnungAb: firstDay(c.g),
    felder: {
      aktien: AKTIEN_FELDER, schluss: 'Schlusskurs', fv: 'innerer Wert', abstandFv: 'Schluss ÷ innerer Wert − 1', mmBestand: 'Bestand des Market Makers (Stück)',
      halts: 'Volatilitätsunterbrechungen am Tag', rendite: 'Schluss ÷ Vortagesschluss − 1', tagesVolaPct: 'realisierte Schwankung im Tagesverlauf (Wurzel der quadrierten Kerzenrenditen, %)', umsatz: 'Umsatz in €',
      nachrichten: 'plus/minus: Summe der Verschiebungen des inneren Werts in Prozentpunkten über alle Aktien (causes.js), meldungen und anteilNegativ: Zahl der Meldungen, Stimmung < −0,1',
      gruppen: NEWS_GROUPS, konjunktur: 'bip, inf, zins, al (Arbeitslosigkeit) in %, st = Börsenstimmung, br = Branchenstimmung, volX = Marktvola-Faktor (log)',
    },
    ...v,
  };
}, { label: 'Tagesreihen je Aktie, Nachrichtenbilanz, Konjunktur und Kennzahlen (gewählter Zeitraum)', covers: ['table:diag_days'] });

// Marktgesundheit (markthealth.js): je Handelstag Handelsstopps je Klasse, Lager des Market Makers, Abstand zum inneren Wert,
// große Kurssprünge, Sprünge des Preisabschlags, Ersatztexte statt Sprachmodell – mit Ampel wie in der Admin-Karte
registerDiagnose('marktgesundheit', (c) => {
  const h = c.g.health;
  if (!h) return null;
  const v = h.view({ days: HEALTH_KEEP, now: c.now ?? Date.now() });
  const von = period(c).vonTag;
  return { ...v, zeitraum: period(c), tage: v.tage.filter((r) => r.tag >= von), grenzenAmpel: HEALTH_LIMITS };
}, { label: `Marktgesundheit je Handelstag (aufbewahrt ${HEALTH_KEEP} Handelstage): Handelsstopps je Klasse, Market-Maker-Lager, Abstand zum inneren Wert, Kurssprünge, Ersatztexte`, covers: ['kv:mktHealth', 'modul:health'] });

// Versionsverlauf (diaglog.js noteStart): Versionswechsel mit Zeitpunkt und Spieltag, letzte Starts
registerDiagnose('versionen', (c) => {
  const v = c.g.diag?.versions?.() ?? null;
  return { wechsel: v?.list ?? [], starts: v?.starts?.map((x) => ({ ts: x.ts, tag: x.day, version: x.version, build: x.build })) ?? [] };
}, { label: 'Versionsverlauf: Version und Commit je Serverstart mit Zeitpunkt und Spieltag', covers: ['kv:diagVersions'] });

// ================================================================ Ziele und Kennzahlen (eine Quelle: diagtargets.js, Rechnung: diagseries.js)
registerDiagnose('ziele', (c) => {
  const { k, seasonFrac } = kpis(c);
  return {
    ziele: targetsTable(),
    // Kennzahlen je Saison/Jahr sind in den ersten Wochen nur hochgerechnet: Wert zeigen, aber nicht bewerten
    kennzahlen: Object.fromEntries(Object.entries(k).map(([key, v]) => [key, { wert: v, ampel: rateAt(key, v, seasonFrac), label: BALANCE_TARGETS[key]?.label }])),
    saisonAnteil: rd(seasonFrac, 3), hinweis: seasonFrac < 0.25 ? 'Saison erst zu einem kleinen Teil gelaufen – Kennzahlen je Saison sind hochgerechnet und unsicher' : null,
  };
}, { label: 'Soll-Werte (docs/BALANCING.md) und Kennzahlen mit Ampel', covers: [] });

// ================================================================ Kurzbefund (oben im Export): rote und gelbe Punkte, „seit wann“
setDiagSummary((out, c) => {
  out.zeitraum = period(c);
  const K = out.ziele?.kennzahlen ?? {};
  // „seit“ aus der ganzen Aufzeichnung der laufenden Saison, nicht nur aus dem gewählten Zeitraum
  const start = seasonStart(c);
  const rows = loadDays(c.g, start);
  const rot = [], gelb = [];
  for (const [key, x] of Object.entries(K)) {
    if (x.ampel !== 'rot' && x.ampel !== 'gelb') continue;
    const t = BALANCE_TARGETS[key];
    const seit = sinceDay(rows, key, x.ampel, start);
    (x.ampel === 'rot' ? rot : gelb).push({ bereich: 'Kennzahl', kennzahl: key, text: `${t?.label ?? key}: ${x.wert} ${t?.unit ?? ''} (Ziel ${t?.ok?.join('–') ?? '?'})`.trim(), wert: x.wert, seitTag: seit?.tag ?? null, seitTagen: seit?.tage ?? null, seitMindestens: seit?.mindestens ?? null });
  }
  let rep = null;
  try { rep = checkReport(out); } catch { rep = null; }
  for (const p of rep?.punkte ?? []) {
    if (p.bereich === 'Balancing' || (p.ampel !== 'rot' && p.ampel !== 'gelb')) continue;
    (p.ampel === 'rot' ? rot : gelb).push({ bereich: p.bereich, text: p.text, seitTag: null });
  }
  out.kurzbefund = { ampel: rot.length ? 'rot' : gelb.length ? 'gelb' : 'gruen', rot, gelb, hinweis: 'seitTag: erster Handelstag der laufenden Strecke mit dieser Ampel (Tagesreihe diag_days); seitMindestens: Strecke beginnt vor der Aufzeichnung' };
});

// ================================================================ ausdrücklich NICHT im Export (mit Begründung)
const P = 'personenbezogen: ';
for (const [area, why] of Object.entries({
  'player:id': `${P}interne Kennung, im Export ersetzt durch S01 …`,
  'player:name': `${P}Klarname/Spielname`,
  'player:pw': `${P}Passwort-Hash`,
  'player:email': `${P}E-Mail-Adresse`,
  'player:ips': `${P}gehashte IP-Adressen (Mehrfachkonten nur als Verdachtszahl in missbrauch)`,
  'player:inviteCode': `${P}persönlicher Einladungscode`,
  'player:notify': `${P}Benachrichtigungswünsche, für das Balancing ohne Bedeutung`,
  'player:dm': `${P}Merker zu privaten Nachrichten`,
  'player:dmPolicy': `${P}wer private Nachrichten schicken darf`,
  'player:blocks': `${P}blockierte Spieler`,
  'player:inbox': `${P}Posteingang mit Nachrichtentexten`,
  'player:einkNotes': `${P}Benachrichtigungen für den Infomonitor (Meldungstexte, Kopie aus Posteingang und Orders); Geräte-Kennzahlen in infomonitor`,
  // ab Firmware 1.4.0: WLANs aus dem Spiel (eink/devices.js). Die Abschnitte infomonitor/infomonitorGeraete lesen diese Felder nie
  'table:eink_devices.wifi': `${P}WLAN-Aufträge aus dem Spiel: SSID und (verschlüsselt, höchstens 24 h, bis das Gerät den Empfang bestätigt) Passwort – nie im Export; nur Zähler in infomonitor`,
  'table:eink_devices.nets': `${P}SSIDs der am Gerät gespeicherten WLANs (nur für den Besitzer sichtbar)`,
  'table:eink_devices.wpub': 'öffentlicher Schlüssel des Geräts zum Verschlüsseln von WLAN-Passwörtern, ohne Diagnose-Wert',
  'player:follows': `${P}soziale Beziehungen (wer folgt wem)`,
  'player:push': `${P}Push-Abos der Geräte`,
  'player:avatar': `${P}eigenes Profilbild`,
  'table:sessions': `${P}Anmeldesitzungen (Token-Hashes)`,
  'table:dms': `${P}private Nachrichten zwischen Spielern`,
  'table:comments': `${P}Kommentartexte der Spieler`,
  'table:invite_optout': `${P}E-Mail-Adressen, die keine Einladung wollen`,
  'table:season_reviews': `${P}Saisonrückblick je Spieler; die Verteilungen stehen in spieler`,
  'meta:review': `${P}Rückblick-Schnappschüsse je Spieler; Verteilungen in spieler`,
  'modul:review': `${P}Saisonrückblick je Spieler; Verteilungen in spieler`,
  'meta:exp': `${P}Leserbriefe (Spielertexte); Anzahl über ereignisse/Audit`,
  'modul:exp': `${P}Leserbriefe und Rückkehr-Zusammenfassungen (Spielertexte)`,
  'modul:msgs': `${P}private Nachrichten zwischen Spielern`,
  'modul:sessions': `${P}Anmeldesitzungen`,
  'modul:fine': 'feine 5-Sekunden-Kerzen nur im Speicher für die Chart-Anzeige, zu groß und ohne Balancing-Wert',
  'modul:store': 'die Datenbank selbst; ihre Tabellen und Meta-Einträge sind einzeln eingeordnet (table:…, kv:…)',
  'table:candles': 'zu groß (Intraday-Kerzen); Tagesreihen stehen in zeitreihen und maerkte (Vola aus Tagesbalken)',
  'table:sqlite_sequence': 'technische Tabelle von SQLite ohne Spielinhalt',
  'meta:chronicle': 'Firmenchronik: Erzähltexte; die Ereignisse selbst sind in ereignisse gezählt',
  'modul:chronicle': 'Firmenchronik: Erzähltexte; Ereignisse in ereignisse gezählt',
  'meta:marks': 'Logo-Zuordnung (Kosmetik); die Logo-Pool-Invariante läuft in invarianten',
  'modul:marks': 'Logo-Pool (Kosmetik); Invariante in invarianten',
  'meta:after': 'Wochen- und Feierabendrückblick: Texte für Spieler, keine Balancing-Werte',
  'modul:after': 'Wochen- und Feierabendrückblick: Texte für Spieler',
  'meta:mktai': 'Markttexte (Zentralbank, Telefonkonferenzen, Analysten, HV, Aufsicht): Erzähltexte; Aufrufe und Rückfälle zählt ki, Kennzahlen stehen in maerkte',
  'modul:mktai': 'Markttexte (Erzähltexte); Aufrufe in ki',
  'meta:pai': `${P}KI-Texte je Spieler (Wochenbrief, Spielbericht, Chronik, Laudatio, Urkunden); Aufrufe und Rückfälle zählt ki`,
  'modul:pai': `${P}KI-Texte je Spieler; Aufrufzahlen stehen in ki`,
  'modul:bundle': 'Sammelmeldungen (bundle.js): Puffer für wenige Minuten nur im Speicher, nicht gespeichert – die Meldungen selbst stehen im Posteingang',
  'table:rm_forms': `${P}ausgefüllte reMarkable-Formulare je Spieler (Kreuze, Vorschläge); Zahlen in der reMarkable-Karte der Verwaltung`,
  'table:rm_diary': `${P}handschriftliche Tagebuchseiten der Spieler (Striche als Bild)`,
  'table:chart_drawings': `${P}Chart-Zeichnungen und Linienalarme je Spieler und Wert (Hilfslinien, ohne Balancing-Wert)`,
  'modul:draw': `${P}scharfe Linienalarme der Chart-Zeichnungen nur im Speicher (aus table:chart_drawings geladen)`,
  'core:repairs': 'nur Zeitstempel erledigter einmaliger Reparaturen (game/persist.js), ohne Spiel- oder Balancing-Wert',
})) excludeDiagnose(area, why);
