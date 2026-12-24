// Ablauf des Handelstags und der Saison: Phasen (Vorbörse → Eröffnungsauktion → fortlaufender Handel →
// Schlussauktion → geschlossen, dazu Abend-/Wochenendhandel), Tagesbeginn (newDay), Tagesabschluss (closeDay),
// Saisonende und Zurücksetzen der Depots. Neue Tages- oder Saisonhaken der Module gehören hierher.
import { applyScenario, pickScenario } from '../scenarios.js';
import { checkAchievements } from '../achievements.js';
import * as reports from '../reports.js';
import { rnd, fmt, pctDe } from '../util.js';
import { OPEN_CALL_MS, seasonMs } from './consts.js';
import { freshAccount } from './players.js';
import { rankWords } from '../../public/js/rankwords.js';
import { onOpenGap } from '../opengap.js';
import { advanceCpi, trackCash } from '../kaufkraft.js';

/** alle zehn Takte: Erfolge prüfen, Höchststand des Depots merken, Fortschritt */
export function periodic(g) {
  for (const p of g.players.values()) {
    if (p.banned) continue;
    const eq = g.equity(p);
    for (const id of checkAchievements(p, eq, g.cfg.startCash)) g.unlock(p, id);
    try { g.achievements.periodic(p); } catch (e) { console.warn('[erfolge]', e.message); }
    if (eq > (p.peakEquity ?? 0)) p.peakEquity = eq;
  }
  g.prog.periodic();
}

function setPhase(g, phase) {
  if (g.market.phase === phase) return;
  g.market.phase = phase;
  g.metaDirty = true;
  if (phase === 'closing') for (const s of g.stocks.values()) if (!s.allDay) s.volaEndsAt = 0;  // Volatilitätsauktion geht in der Schlussauktion auf
  g.broadcast({ type: 'phase', phase: g.phaseView() });
}

/** in jedem Takt: Phase nach Uhr und Kalender weiterschalten, Auktionen auslösen, Tag beginnen/abschließen */
export function phaseMachine(g, now) {
  const st = g.clock.state(now);
  g.phaseInfo = st;
  const m = g.market;
  const active = ['preopen', 'opening', 'continuous', 'closing'].includes(m.phase);
  // Handelstag ist vorbei (oder Server war während des Schlusses aus) → Schlussauktion nachholen
  if (active && m.date && (st.date !== m.date || st.phase === 'closed')) {
    if (m.phase === 'preopen' || m.phase === 'opening') openMarket(g);
    closeDay(g);
  }
  if (st.phase === 'closed') {
    setPhase(g, 'closed');
    const after = g.afterHours();
    if ((m.after ?? null) !== after) {
      const was = m.after;
      m.after = after;
      g.metaDirty = true;
      if (after) {
        for (const s of g.stocks.values()) s.eveImp = 0;
        g.log('market', after === 'weekend' ? 'Wochenendhandel geöffnet – der Market Maker stellt Kurse (breitere Spannen, begrenzte Stückzahl)' : 'Abendhandel geöffnet – bis zum Ende handelst du direkt mit dem Market Maker');
      } else if (was) g.log('market', was === 'weekend' ? 'Wochenendhandel beendet' : 'Abendhandel beendet – Orders werden für die Eröffnungsauktion gesammelt');
      g.broadcast({ type: 'phase', phase: g.phaseView() });
    }
    return;
  }
  if (g.market.after) { g.market.after = null; }
  if (m.date !== st.date) newDay(g, st);
  if (st.phase === 'preopen') {
    setPhase(g, g.clock.turbo || now >= st.openAt - OPEN_CALL_MS ? 'opening' : 'preopen');
  } else if (st.phase === 'continuous') {
    if (m.phase === 'preopen') setPhase(g, 'opening');
    if (m.phase === 'opening' && now >= m.openUncrossAt) openMarket(g);
  } else if (st.phase === 'closing') {
    if (m.phase === 'preopen' || m.phase === 'opening') openMarket(g);
    if (m.phase === 'continuous') {
      const dur = st.phaseEndsAt - st.closeAt;
      m.closeUncrossAt = st.phaseEndsAt - rnd(0, Math.min(30_000, dur * 0.25));  // zufälliges Auktionsende
      setPhase(g, 'closing');
    }
    if (m.phase === 'closing' && now >= m.closeUncrossAt) closeDay(g);
  }
}

function newDay(g, st) {
  const m = g.market;
  if (m.date) {
    g.day++;
    try { advanceCpi(g.macro, g.day, g.cfg.daysPerYear); } catch (e) { console.warn('[preisindex]', e.message); }   // Preisindex je Handelstag (kaufkraft.js)
  }
  m.date = st.date;
  m.openUncrossAt = st.openAt + rnd(0, g.clock.turbo ? 3000 : 30_000);
  m.session = { openAt: st.openAt, closeAt: st.closeAt };   // regulärer Handel des Tages (barVolume)
  for (const s of g.stocks.values()) {
    s.prevClose = s.close ?? s.last;
    s.open = s.high = s.low = s.last;
    s.volume = 0; s.turnover = 0; s.playerFlow = 0;
    for (const k of Object.keys(s.flow)) s.flow[k] = 0;
  }
  // fällige Aktiensplits zum Handelsbeginn (vor Orders, Fundamentaldaten und Hebelprodukten des Tages)
  try { g.splits.newDay(); } catch (e) { console.warn('[split]', e.message); }
  g.ex.onNewDay();
  g.econ.newDay();
  try { g.derivs.onNewDay(); } catch (e) { console.warn('[hebel]', e.message); }
  g.faults.run('regierung', () => g.gov.newDay());
  g.faults.run('politik', () => g.pol.newDay());
  try { g.pop.newDay(); } catch (e) { console.warn('[bevoelkerung]', e.message); }
  g.faults.run('fortschritt', () => g.prog.newDay());
  try { g.ipo.newDay(); } catch (e) { console.warn('[ipo]', e.message); }
  try { g.scIndex?.day(); } catch (e) { console.warn('[einkaufsindex]', e.message); }   // Einkaufsindizes vor dem Firmentakt (scindex.js)
  try { g.firm.newDay(); } catch (e) { console.warn('[firma]', e.message); }   // Spielerfirmen: Startup-Zahlen, Splits, Ende
  try { g.spinoff.newDay(); } catch (e) { console.warn('[abspaltung]', e.message); }
  try { g.distress?.newDay(); } catch (e) { console.warn('[insolvenz]', e.message); }   // Vorwarnung und Entscheidung der Gläubiger (npcdistress.js), vor neuen Fusionen
  try { g.merger.newDay(); } catch (e) { console.warn('[fusion]', e.message); }
  try { g.npcProd?.newDay(); } catch (e) { console.warn('[produkte]', e.message); }   // Produkte & Forschung (npcproducts.js)
  try { g.watchAlerts?.newDay(); } catch (e) { console.warn('[watchlist-alarm]', e.message); }   // Produkttermine morgen, Aktivisten (watchalerts.js)
  try { g.npcGuide?.newDay(); } catch (e) { console.warn('[prognose]', e.message); }   // Investorentage, Abklingen der Prognose-Reaktion (npcguide.js)
  try { g.npcDeals?.newDay(); } catch (e) { console.warn('[directors-dealings]', e.message); }   // Insidergeschäfte der Vorstände (npcdeals.js)
  try { g.npcShort?.newDay(); } catch (e) { console.warn('[leerverkaeufer]', e.message); }   // Leerverkäufer-Studien (npcshort.js)
  try { g.agm.newDay(); } catch (e) { console.warn('[hv]', e.message); }
  try { g.mktai?.newDay(); } catch (e) { console.warn('[märkte/ki]', e.message); }   // Protokoll, Rohstoffbericht, Bescheide (mktai.js)
  try { g.after.onNewDay(); } catch (e) { console.warn('[feierabend]', e.message); }
  try { g.pai?.newDay(); } catch (e) { console.warn('[spieler/ki]', e.message); }   // Quartalsbrief der Clan-Fonds (playerai.js)
  g.metaDirty = true;
  setPhase(g, 'preopen');
  g.log('market', `Handelstag ${g.day} beginnt – Vorbörse, Eröffnungsauktion um ${new Date(st.openAt).toLocaleTimeString('de-DE', { timeZone: g.cfg.timezone, hour: '2-digit', minute: '2-digit' })}`);
  try { reports.morning(g); } catch (e) { console.warn('[report]', e.message); }
}

function openMarket(g) {
  let vol = 0;
  for (const s of g.stocks.values()) {
    if (s.allDay || s.delisted) continue;   // Krypto handelt durchgehend, keine Auktion; eingestellte Werte gar nicht
    const r = g.ex.uncross(s, 'open');
    vol += r.volume ?? 0;
    s.open = s.high = s.low = s.last;
  }
  g.market.openedAt = g.clock.now();   // Ende des außerbörslichen Bereichs im Tageschart (offex.js)
  setPhase(g, 'continuous');
  // Eröffnungslücke (offex.js): Stops, Margin, Knock-outs und Kursalarme greifen erst jetzt – mit dem Eröffnungskurs
  try { g.ex.onOpen(); } catch (e) { console.warn('[eröffnung]', e.message); }
  try { g.derivs.onOpen(); } catch (e) { console.warn('[hebel]', e.message); }
  try { g.after.onOpen(); } catch (e) { console.warn('[alarme]', e.message); }
  try { g.draw?.onOpen(); } catch (e) { console.warn('[linienalarm]', e.message); }
  try { g.predict.onOpen(); } catch (e) { console.warn('[tipps]', e.message); }
  try { g.bat.wk.onOpen(); } catch (e) { console.warn('[montags-tipp]', e.message); }   // Eröffnungskurse für den Montags-Tipp
  // Eröffnungslücke des WIBO-10 zerlegen (nach ex.onOpen: außerbörsliche Kurse sind erledigt); über openGapWarnPct Meldung an die Spielleitung und Marktereignis (opengap.js)
  try { onOpenGap(g); } catch (e) { console.warn('[eröffnungslücke]', e.message); }
  g.log('market', `Eröffnungsauktion beendet – fortlaufender Handel (${vol.toLocaleString('de-DE')} Stück in der Auktion)`);
}

/**
 * Anteil des regulären Handels, den der Tag tatsächlich hatte (1 = voll). Begann der Handel erst spät – Server-Neustart
 * oder Ausfall am Vormittag, Neuaufsetzen der Börse mitten am Tag (prehistory.js: die Vorgeschichte endet gestern, der
 * laufende Tag beginnt mit dem Übernehmen) –, ist es weniger. Nur Echtzeit; im Zeitraffer immer 1.
 */
export function sessionShare(g, now) {
  const m = g.market, ses = m.session;
  if (g.clock.turbo || !ses?.openAt || !(ses.closeAt > ses.openAt) || !m.openedAt) return 1;
  const full = ses.closeAt - ses.openAt;
  const had = Math.min(now, ses.closeAt) - Math.max(m.openedAt, ses.openAt);
  return Math.min(1, Math.max(0, had / full));
}

/**
 * Umsatz für den Tagesbalken: Ein Tag mit nur wenigen Minuten Handel hatte im Tageschart einen Umsatzbalken nahe null
 * (Live-Befund 04.12.: Neuaufsetzen am späten Nachmittag). Wie bei den groben Tagen der Vorgeschichte wird der Umsatz auf
 * einen vollen Handelstag hochgerechnet – höchstens 20-fach; ab 90 % Handelszeit bleibt er, wie er ist. s.volume selbst
 * (Anzeige „heute“, Kennzahlen) bleibt unverändert.
 */
export function barVolume(g, volume, now) {
  const share = sessionShare(g, now);
  if (!(volume > 0) || share >= 0.9) return volume;
  return Math.round(volume / Math.max(0.05, share));
}

function closeDay(g) {
  const now = g.clock.now();
  if (g.market.phase !== 'closing') setPhase(g, 'closing');
  for (const s of g.stocks.values()) {
    if (s.delisted) continue;
    if (!s.allDay) g.ex.uncross(s, 'close');
    s.close = s.last;
    s.ah = null;   // außerbörslicher Kurs (offex.js) gilt nur bis zum nächsten Schluss bzw. zur Eröffnung
    s.turnoverAvg = 0.8 * (s.turnoverAvg ?? s.turnover) + 0.2 * s.turnover;
    s.flowPrev = { ...s.flow, players: s.playerFlow, day: g.day };
    try { g.store.recordBar({ symbol: s.symbol, day: g.day, ts: now, o: s.open, h: s.high, l: s.low, c: s.close, v: barVolume(g, s.volume, now) }); } catch (e) { console.warn('[store]', e.message); }
  }
  g.ex.onDayClose();
  try { g.indices.onClose(); } catch (e) { console.warn('[indizes]', e.message); }
  try { g.splits.onClose(); } catch (e) { console.warn('[split]', e.message); }
  try { g.derivs.onClose(); } catch (e) { console.warn('[hebel]', e.message); }
  g.market.lastCloseAt = now;
  setPhase(g, 'closed');
  // Tagesabschluss (Erfolge, Depotverlauf, Ranglisten, Saisonende) mit dem offiziellen Schlusskurs bewerten, nicht schon
  // mit der Mitte des Abendhandels (offex.js markPrice)
  g.markClose = true;
  try { closeDayRest(g, now); } finally { g.markClose = false; }
}

function closeDayRest(g, now) {
  // Renditeerfolge mit dem Depotwert zum Schluss (achievements.js)
  for (const p of g.players.values()) {
    if (p.banned) continue;
    try { for (const id of checkAchievements(p, g.equity(p), g.cfg.startCash, { atClose: true })) g.unlock(p, id); } catch (e) { console.warn('[erfolge]', e.message); }
  }
  try { trackCash(g); } catch (e) { console.warn('[kaufkraft]', e.message); }   // Schlüsse in Folge mit viel Bargeld (Coach-Hinweis)
  try { g.offtext?.kontext?.tagesschluss(g); } catch (e) { console.warn('[offtext/kontext]', e.message); }   // nur beobachten: Index, Serien, Ereignisse (offtext/kontext.js)
  g.faults.run('fortschritt', () => g.prog.dayClose());
  try { g.review.dayClose(); } catch (e) { console.warn('[saisonrückblick]', e.message); }
  try { g.career?.dayClose(); } catch (e) { console.warn('[karriere]', e.message); }   // Hinweis vor Saisonende (career.js)
  try { g.coach.dayClose(); } catch (e) { console.warn('[coach]', e.message); }
  try { g.predict.onClose(); } catch (e) { console.warn('[tipps]', e.message); }
  try { g.analyses.onClose(); } catch (e) { console.warn('[analysen]', e.message); }
  try { g.after.onClose(); } catch (e) { console.warn('[wochenrückblick]', e.message); }
  try { g.press.onClose(); } catch (e) { console.warn('[presse]', e.message); }
  try { g.watchAlerts?.onClose(); } catch (e) { console.warn('[watchlist-alarm]', e.message); }   // Sammelmeldung und E-Mail (watchalerts.js)
  const idx = g.index();
  g.log('market', `Handelsschluss Tag ${g.day}: WIBO-10 ${fmt(idx.value)} (${pctDe(idx.change)})`);
  try { reports.daily(g); } catch (e) { console.warn('[report]', e.message); }
  try { g.diag?.dayClose(); } catch (e) { console.warn('[diagnose]', e.message); }   // Tagesschnappschuss (diaglog.js)
  try { g.health?.dayClose(now); } catch (e) { console.warn('[marktgesundheit]', e.message); }   // Tageskennzahlen (markthealth.js)
  g.flush(true);
  // Tägliche Sicherung im eigenen Thread (blockiert den Takt nicht), höchstens stündlich neu (Turbo: viele Tage je Datum)
  try { g.store.dailyBackup?.(); } catch (e) { console.warn('[backup]', e.message); }
  if (now >= g.season.endsAt) g.endSeason();
}

export function endSeason(g) {
  try { g.npcRev?.seasonEnd(); } catch (e) { console.warn('[vorstandszeugnis]', e.message); }   // Vorstandszeugnis je NPC-Firma (npcreview.js), vor dem Saisonwechsel
  closeSeasonAccounts(g, true);
  const now = Date.now();
  g.season = { n: g.season.n + 1, startedAt: now, endsAt: now + seasonMs(g.cfg), cpiStart: g.macro?.cpi ?? 1 };   // Preisindex zum Saisonstart (kaufkraft.js)
  g.agm.onSeason();
  try { g.firm.onSeason(); } catch (e) { console.warn('[firma]', e.message); }   // Beteiligungswert zum Saisonstart (Rangliste)
  g.analyses.onSeason();
  try { g.diag?.onSeason(); } catch (e) { console.warn('[diagnose]', e.message); }   // vor causes.onSeason: Saisonzähler abschließen
  g.causes.onSeason();
  g.review.onSeasonStart();
  g.metaDirty = true;
  g.log('season', `Saison ${g.season.n} gestartet – alle Depots zurückgesetzt`);
  try { applyScenario(g, pickScenario(g.cfg.scenario)); } catch (e) { console.warn('[szenario]', e.message); }
  g.prog.refresh();
  g.broadcast({ type: 'season', season: g.season });
}

/**
 * Neuaufsetzen der Börse (prehistory.js): alle Depots wie zu einem Saisonstart zurücksetzen – Hebelprodukte und
 * Clan-Fonds ausbuchen, Orders und Battles beenden –, aber ohne Rückblick und Ligawertung der abgebrochenen Saison.
 */
export function resetAccountsForRestart(g) {
  closeSeasonAccounts(g, false, 'Neuaufsetzen der Börse');
  if (g.season) g.season.cpiStart = g.macro?.cpi ?? 1;   // Depots starten neu: Preisbezug der Saison ebenso (kaufkraft.js)
  try { g.firm?.rebase(); } catch (e) { console.warn('[firma]', e.message); }
}

/** Depots aller Spieler auf Startkapital; ranked = Saisonwertung (Rückblick, Ligen, Ruhmeshalle) */
function closeSeasonAccounts(g, ranked, reason = null) {
  // Saisonfinale-Woche werten (vor dem Ausbuchen; Depotwerte sind gleich) bzw. beim Neuaufsetzen verwerfen
  try { if (ranked) g.evt.seasonEnd(); else if (g.evt.finaleActive()) g.evt.finale = null; } catch (e) { console.warn('[saisonfinale]', e.message); }
  try { g.interest?.book(true); } catch (e) { console.warn('[zinsen]', e.message); }   // abgegrenzte Zinsen vor Wertung und Fondsauflösung buchen
  g.derivs.liquidateAll('season');   // Hebelprodukte zum Geldkurs ausbuchen, bevor Depotwerte gewertet werden
  g.clubs.seasonEnd(reason);   // Fonds auflösen und auszahlen, bevor Rückblicke erstellt und Depots zurückgesetzt werden
  g.ipo.dropOrders(reason ?? 'Saisonende');   // Zeichnungen reservieren Kaufkraft des alten Depots
  const recaps = ranked ? g.prog.seasonEnd() : new Map();
  if (ranked) { try { g.exp.goals.seasonEnd(); } catch (e) { console.warn('[saisonziele]', e.message); } }   // vor dem Rückblick: Ergebnis steht darin
  const reviewRows = ranked ? g.review.seasonEnd(recaps) : [];   // Saisonrückblick-Snapshots: nach der Wertung, vor dem Zurücksetzen
  if (ranked) { try { g.career?.seasonEnd(recaps, reviewRows); } catch (e) { console.warn('[karriere]', e.message); } }   // Karrierepunkte (career.js): vor dem Zurücksetzen und vor firm.onSeason
  if (ranked) { try { g.firm?.league?.capture(); } catch (e) { console.warn('[firma/liga]', e.message); } }   // Vorkaufsvorsprung (firmleague.js): Depots werden gleich ausgebucht, nur Quote und Ziel bleiben
  try { g.firm?.bondsSeasonEnd?.(); } catch (e) { console.warn('[firma/anleihen]', e.message); }   // Firmenanleihen gehen an die Emissionsbank zurück
  g.bat.cancelAllRunning();
  for (const p of g.players.values()) {
    g.ex.cancelAll(p.id);
    const rc = recaps.get(p.id);
    if (rc) p.bestReturn = Math.max(p.bestReturn ?? 0, rc.returnPct);
    Object.assign(p, freshAccount(g));
    p.seasonsPlayed = (p.seasonsPlayed ?? 1) + 1;
    if (ranked) p.recap = rc ?? null;
    p.alerts = []; p.weekRecap = null;
    g.markDirty(p);
    if (rc) {
      g.sendTo(p.id, { type: 'seasonRecap', recap: rc });
      let hasFirm = false;
      try { hasFirm = !!g.firm?.firmOf(p.id); } catch { hasFirm = false; }
      const car = rc.career ? ` · +${rc.career.pts} Karrierepunkte (gesamt ${rc.career.total}, ${rc.career.title})` : '';
      g.social.notify(p.id, {
        kind: 'season', title: `Saison ${rc.season} beendet: ${pctDe(rc.returnPct)}`,
        text: `${rc.rank ? `Rang ${rc.rank} von ${rc.of} (${rankWords(rc.rank, rc.of)})` : 'Nicht in der Wertung'} · Liga: ${rc.leagueChange ?? '–'} (${rc.newTier ?? rc.tier})${car}. Neue Saison: alle starten mit ${fmt(g.cfg.startCash)} €.${hasFirm ? ' Deine Firma und deine Gründerbeteiligung bleiben.' : ''}`,
        facts: [
          ['Rendite der Saison', pctDe(rc.returnPct), rc.returnPct > 0 ? 'pos' : rc.returnPct < 0 ? 'neg' : null],
          ['Rang', rc.rank ? `${rc.rank} von ${rc.of} (${rankWords(rc.rank, rc.of)})` : 'nicht in der Wertung'],
          ['Liga', `${rc.leagueChange ?? '–'} (${rc.newTier ?? rc.tier})`],
          rc.career && ['Karriere', `+${rc.career.pts} Punkte, gesamt ${rc.career.total} (${rc.career.title})`, 'pos'],
          ['Neue Saison', `Start mit ${fmt(g.cfg.startCash)} €${hasFirm ? ', Firma bleibt' : ''}`],
        ],
        email: 'season', action: { recap: true },
      });
    }
  }
  return recaps;
}
