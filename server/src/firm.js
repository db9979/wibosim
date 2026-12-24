// Spielerfirmen: Gründung, Startup-Phase mit Geschäftsmodell-Hebeln, Börsengang über ipo.js, Vorstandssitzung je Quartal
// und die Fairness-Regeln (Schritt A). Schritt B – Hauptversammlung, Ad-hoc-Meldungen, Insiderinformationen, Lobby,
// Übernahme/Fusion/Rückzug/Insolvenz, Analysten, Unternehmer-Rangliste – steht in firmgov.js, die Rivalen als Gründer in
// firmbot.js; diese Klasse hält den Zustand und stellt dafür Brücken bereit (end, tell, logDecision, shiftBias …).
//
// Maßstab: Eine Firma braucht für Börse, Bilanz und Porträt eine reale Größe (Umsatz in Mio. €). Die Einlage der Gründer
// wird deshalb im festen Verhältnis cfg.firmScale (z. B. 1 : 2.000) durch Förderkredite und stille Beteiligungen der
// Wiborischen Gründerbank ergänzt. Der Beteiligungswert eines Gründers folgt dem Wert seiner Anteile im selben Verhältnis:
//   Beteiligungswert = Anteile × Kurs (vor dem Börsengang: Anteilswert je Aktie, firmvalue.js) ÷ firmScale.
// So bleibt die normale Rangliste fair: Wer 25.000 € einlegt, hat am Anfang 25.000 € Beteiligungswert – nicht mehr.
//
// Lebenslauf: startup → ipo (Zeichnung läuft) → listed; Ende: closed (aufgelöst, insolvent, von der Börse genommen).
//  – Startup: eigene „Schattenaktie“ (gleiche Struktur wie eine notierte Aktie, aber nicht in g.stocks): Quartalszahlen,
//    Bilanz und Note laufen wie bei jeder Aktie (fundamentals.js, credit.js), ohne Kurs und ohne Meldungen am Markt.
//  – Börsengang: ipo.announceFirm übernimmt Preisspanne, Zeichnung, Zuteilung und Erstnotiz; der Erlös fließt in die
//    Firmenkasse, die Gründer behalten ihre Anteile im Gründerregister (nicht im Depot).
//  – Notiert: Vorstandssitzung einmal je Quartal (firmmodel.js). Alles wirkt über Unternehmenszahlen (econ.revalue).
//
// Fairness (Punkt 4 des Konzepts):
//  – Gründer und Mitgründer handeln die eigene Aktie NICHT über das Orderbuch (checkOrder) und zeichnen nicht beim eigenen
//    Börsengang. Eigengeschäfte laufen nur über das Gründerregister: nach der Haltefrist (Lock-up), im Handelsfenster nach
//    den Quartalszahlen und nur VOR der Vorstandssitzung des Quartals; gedeckelt je Fenster; öffentlich gemeldet
//    (Directors' Dealings mit Name, Rolle, Stückzahl, Preis).
//  – Kein Kurshebel: Entscheidungen ändern nur Zahlen; Prognosen verschieben nur den Konsens, verfehlte optimistische
//    Prognosen kosten dauerhaft Glaubwürdigkeit (Bewertungsabschlag). Der Ranglistenwert rechnet den Prognose-Aufschlag
//    heraus, damit eine Prognose kurz vor Saisonende die Wertung nicht hebt.
//  – Rückkauf gedeckelt (Bilanz, 3 % je Quartal), Firmenkasse getrennt vom Depot, Gründergruppe höchstens 75 %.
//  – Grenzen: eine Firma je Spieler, Höchstzahl neuer Firmen je Saison und aktiver Firmen insgesamt (Admin-Einstellungen).
import { SECTORS, COMPANIES } from './world.js';
import { initFundamentals, dailyFundamentals, updateAnalysts, epsTTM, payoutNow, streakText } from './fundamentals.js';
import { initBalance, keepSizeCap, sizeRatchet, scoreNotch, balanceSnap, metrics, quarterHistory } from './credit.js';
import { RATINGS, N_CCC, N_C, defaultProbQ } from './ratings.js';
import { startInstitutional } from './bots.js';
import { LINK_RE } from './messages.js';
import { STORY_BRANDS, STORY_REAL } from './story.js';
import { levelOf as levelOfXp } from './progress.js';
import { UNL_BY_ID, unlReq, unlReqText, unlMissText } from '../public/js/unlocks.js';
import { PROFILE } from './ipo.js';
import * as M from './firmmodel.js';
import * as G from './firmgov.js';
import * as B from './firmbot.js';
import * as C from './firmops.js';
import * as X from './firmmarket.js';
import * as D from './firmdepth.js';
import * as BUY from './firmbuy.js';
import { REGIONS, MILESTONES as R_MILES, START_PROD as R_START } from './firmrules.js';
import * as I from './firminfo.js';   // Überblick & Kommunikation: Termine, Gewinnbrücke, Zwischenstand, Coach, Pressemitteilungen
import * as AI from './firmai.js';   // KI-Texte (Börsenzeitung zum Börsengang)
import * as P from './firmplay.js';  // Spieltiefe: Spielschleife, Budget, erste Schritte, Quartalsnote, Glaubwürdigkeit
import * as P1 from './firmpaket1.js';   // Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz
import * as EXT from './firmplus.js';   // [Paket Strategie] Verantwortungs-Rating, Töchter, Ausland, Tarifrunde
import { FirmLeague } from './firmleague.js';   // Unternehmer-Liga über vier Saisons, Vorkaufsvorsprung über die Saisongrenze
import * as GR from './firmgrowth.js';   // Wachstum über Saisons: Langzeitprojekte, Firmenstufen, WIBO-10, Saisonthemen
import * as LEG from './firmlegacy.js';   // [Vermächtnis] Tradition, Chronik, Gründerdividende, Nachfolge
import * as NET from './firmnet.js';   // Einfluss statt Geld: Wirtschaftsrat, Mentor, Lieferketten der Lieferverträge
import * as RK from './firmrisk.js';   // Risiko: Zinsaufschlag, Kreditauflagen und Bankgespräch, Preisschocks (BALANCING 36)
import * as AN from './firmanlass.js';   // Vorstandsanlässe: wöchentliche Dilemmata mit Frist bis zum Abend (BALANCING 36)
import * as DL from './firmdaily.js';   // Tageszahlen: Umsatz, Kosten und Ergebnis je Handelstag (nur Gründergruppe)
import * as SC from './firmsc.js';
import * as SCL from './firmlog.js';   // Lieferkette Stufe 2: Lager & Logistik, Kapitalbindung (registriert sich bei firmsc.js)   // Lieferkette (docs/LIEFERKETTE.md): Stufe 0 Produkte mit Stückrechnung, Entscheidungen, Abweichungsrechnung
import * as SLS from './firmsales.js';   // Lieferkette Stufe 3: Vertrieb (Anfragen, Angebote, Wege, Forderungen; registriert sich bei firmsc.js)
import * as ROL from './firmroles.js';   // Lieferkette Stufe 4: Zuständigkeiten im Gründerteam (registriert sich bei firmsc.js)
import * as B2B from './firmb2b.js';
import * as ACC from './firmacc.js';
import * as MV from './firmvalue.js';
import * as TXT from './firmtexte.js';   // Paket 4: Firmentexte (Brief, Ausblick, Personal, Krisen, Produktstart, Telefonkonferenz, Rede; ohne Spielwirkung)
import * as Z from './firmzahl.js';   // eine Zahl je Größe (Anzeige): berichtet, bereinigt, Sondereffekte, Mitarbeitende   // Buchhaltung (docs/FIRMA-BUCHHALTUNG.md): Stufe 1 Schattenbuchhaltung ohne Wirkung   // Lieferkette Stufe 4: Handel zwischen Spielerfirmen, Logistikfirmen als Spediteur
import { clamp, cleanText, fmt, fmtEps, r2, r4, rnd, uid } from './util.js';
import { finiteOr } from './faults.js';
import { markPrice } from './offex.js';   // Bewertungskurs der Beteiligung (abends Mitte des Market Makers)
import { SITZ_LISTE } from '../public/js/art/places.js';   // Firmensitze in Wiborien (Gründung, Bots)
import { seasonTradingDays } from './game/consts.js';

const RUDE_RE = /(arschl[oö]ch|vollidiot|idiot|wichser|wixer|hurens[oö]hn|\bhuren?\b|fotze|schlampe|spast|missgeburt|penner|trottel|bastard|drecks|mistkerl|pisser|nazi|kanake|schwuchtel|scheiß|scheiss|\bfick)/i;
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} &.'-]{1,26}[\p{L}\p{N}.]$/u;
export const LEGAL_FORMS = ['AG', 'SE', 'Holding AG', 'Gruppe AG'];
/** Rechtsformen bei der Gründung: ein frisches Startup ist keine Holding und keine Gruppe */
export const FOUND_FORMS = ['AG', 'SE'];
/** Sitze zur Auswahl beim Gründen: alle Firmensitze aus places.js (dort stehen auch die Sitze der Computerfirmen) */
export const HQS = [...new Set([...COMPANIES.map((c) => c.hq).filter(Boolean), ...SITZ_LISTE])].sort((a, b) => a.localeCompare(b, 'de'));
const NOMINAL = 10;                 // Ausgabepreis je Aktie bei der Gründung (Buchwert)
export const START_CASH = 0.6;             // Anteil des Gründungskapitals in der Kasse (der Rest steckt in Anlagen und Vorräten)
const DEAL_DISC = 0.02;             // Platzierungsabschlag bzw. Aufschlag bei Eigengeschäften
const DISSOLVE_COST = 0.05;         // Abwicklungskosten beim Auflösen vor dem Börsengang
const MAX_DD = 40, MAX_DEC = 16, MAX_HIST = 60;
const mio = (x) => Z.mioTxt(x);   // wie die Anzeige: Mio. € ab 50 Tsd. €, sonst Tsd. € (firmzahl.js)
const pctTxt = (x, d = 1) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const nowYear = () => new Date().getFullYear();
const ROLE = { founder: 'Gründer', cofounder: 'Mitgründer' };
/** Geschäftsjahr einer Spielerfirma (Paket 5: Hauptversammlung einmal je Geschäftsjahr = vier Quartalsberichte) */
const fyOf = (pf) => Math.floor((pf.reports ?? 0) / 4);
/** Ende einer Firma: Grund → Text */
export const END_TEXT = {
  aufgeloest: 'aufgelöst', insolvenz: 'insolvent', delisted: 'von der Börse genommen', admin: 'von der Spielleitung beendet',
  uebernahme: 'übernommen', fusion: 'in einer Fusion aufgegangen', rueckzug: 'von der Börse zurückgezogen', neustart: 'beim Neuaufsetzen der Börse aufgelöst',
};
const DELIST_END = { insolvency: 'insolvenz', takeover: 'uebernahme', squeeze: 'uebernahme', merger: 'fusion', withdrawal: 'rueckzug', admin: 'admin' };
/** Tagesfelder einer Firma (beim Neuaufsetzen der Börse auf den neuen Handelstag verschoben) */
const DAY_KEYS = ['foundedDay', 'lastReportDay', 'ipoDay', 'lockUntil', 'boardDay', 'ipoCooldown', 'adhocDay', 'preDay', 'midDone'];

/** Freitext der Gründer prüfen (Name, Beschreibung): keine Links, Beleidigungen, echten Marken oder Orte */
export function checkFirmText(t, what = 'Text') {
  const s = String(t ?? '');
  if (LINK_RE.test(s)) throw new Error(`${what}: Links und Webadressen sind nicht erlaubt`);
  if (RUDE_RE.test(s)) throw new Error(`${what}: Bitte ohne Beleidigungen oder Schimpfwörter`);
  if (STORY_BRANDS.test(s)) throw new Error(`${what}: Bitte keine echten Firmen oder Marken – alles in Wiborien ist erfunden`);
  if (STORY_REAL.test(s)) throw new Error(`${what}: Bitte keine echten Länder, Städte oder Institutionen – nur Wiborien`);
  return s;
}

/** Kennzahlen im Freitext („500 Mitarbeiter“, „3 Mio. Umsatz“) – die setzt das Spiel selbst, sonst widerspricht die Beschreibung den Zahlen */
export const DESC_FIGURE_RE = /\d[\d.,]*\s*(?:mitarbeit|beschäftigt|angestellt|personen|leute|köpfe|mio|mrd|million|milliard|tsd|tausend|€|euro|%|prozent|standort|filiale|werke\b|kunden|länder|niederlass)/i;
export function checkFirmDesc(t) {
  const desc = cleanText(String(t ?? '').replace(/\s+/g, ' '), 240).trim();
  if (desc.length < 20) throw new Error('Kurzbeschreibung: mindestens 20 Zeichen');
  checkFirmText(desc, 'Beschreibung');
  if (DESC_FIGURE_RE.test(desc)) throw new Error('Beschreibung: bitte ohne Kennzahlen wie Mitarbeiterzahl, Umsatz oder Standorte – die ergeben sich im Spiel aus den Unternehmenszahlen');
  return desc;
}

export class Firms {
  constructor(g, saved) {
    this.g = g;
    const st = saved ?? {};
    /** @type {any[]} */
    this.list = Array.isArray(st.list) ? st.list : [];
    this.seasonCount = st.seasonCount ?? { season: g.season?.n ?? 1, n: 0 };
    this.log = Array.isArray(st.log) ? st.log : [];         // Admin-Verlauf (neueste zuerst)
    this.fame = Array.isArray(st.fame) ? st.fame : [];      // Ruhmeshalle „Unternehmer der Saison“ (neueste zuerst)
    /** Schattenaktien der Startups (nur im Speicher): Firmen-ID → Aktienobjekt */
    this.sh = new Map();
    /** Staatsaufträge (Schritt C, firmmarket.js) */
    this.tenders = st.tenders && typeof st.tenders === 'object' ? st.tenders : { open: [], done: [], next: 0 };
    this.subsSeason = st.subsSeason ?? null;
    /** [Paket Strategie] Wechselkurse der Nachbarländer, Zölle, Grünfonds (firmplus.js) */
    this.plus = st.plus && typeof st.plus === 'object' ? st.plus : {};
    /** [Vermächtnis] offene Raten der Gründerdividende (firmlegacy.js) */
    this.legacy = LEG.init(this, st.legacy);
    /** Wirtschaftsrat, Mentoring, Liefernetz (firmnet.js) */
    this.net = NET.init(this, st.net);
    /** Lieferkette: Salz des festen Zufalls, Wochenzähler (firmsc.js) */
    this.sc = SC.init(this, st.sc);
    /** Symbol der Firma, deren Quartalszahlen gerade laufen (die Neubewertung übernimmt dann economy.js) */
    this.inRep = null;
    try { C.registerLlm(g); } catch { /* ohne Sprachmodell */ }
    this.league = new FirmLeague(this, st.league);   // Unternehmer-Liga und Vorkaufsvorsprung (firmleague.js)
    // Neuaufsetzen der Börse (prehistory.js): Handelstage der übernommenen Firmen auf den neuen Kalender verschieben
    if (Number.isFinite(st.dayShift) && st.dayShift) this.#shiftDays(st.dayShift);
    for (const pf of this.list) {
      if (!Number.isFinite(pf.foundedAt)) pf.foundedAt = this.#foundedAtOf(pf);   // ältere Stände: Zeitpunkt der Gründung nachtragen
      if (pf.status === 'startup' || pf.status === 'ipo') this.#makeShadow(pf);
      else if (pf.status === 'listed') this.#applyListed(pf);
    }
    this.#reindex();
    for (const pf of this.list) {
      if (pf.status !== 'startup' && pf.status !== 'listed') continue;
      try { I.ensureCashStart(pf, this.stockOf(pf)); } catch (e) { console.warn('[firma/kasse]', e.message); }
    }
    this.#fixLocks();
    // Tageszahlen: fehlt der Eintrag für den laufenden Handelstag (z. B. nach einem Update mitten am Tag), gleich anlegen
    if (!st.dayShift) for (const pf of this.list) {
      if (pf.status !== 'startup' && pf.status !== 'listed') continue;
      try { DL.day(this, pf); } catch (e) { console.warn('[firma/tageszahlen]', pf.id, e.message); }
    }
    // Buchhaltung ab Stufe 1: Hauptbuch der aktiven Firmen eröffnen (ohne Einrichten, das übernimmt der Tageslauf)
    ACC.ensureAll(this, { setup: false });
  }
  /**
   * Zeitpunkt der Gründung für ältere Stände: Buchung „found“ im Journal, sonst Eintrag im Admin-Verlauf. foundedDay ist
   * der Handelstag – am Wochenende der vorige Freitag –, der Steckbrief zeigt deshalb das Datum aus foundedAt
   */
  #foundedAtOf(pf) {
    try {
      const r = this.g.store?.db?.prepare("SELECT MIN(ts) AS ts FROM fills WHERE owner = ? AND symbol = ? AND kind = 'firm' AND side = 'found'").get(pf.owner, pf.symbol);
      if (Number.isFinite(r?.ts)) return r.ts;
    } catch { /* ohne Datenbank */ }
    const e = this.log.filter((x) => x.firm === pf.id && / gründet /.test(x.text ?? '')).at(-1);
    return Number.isFinite(e?.ts) ? e.ts : null;
  }
  get cfg() { return this.g.cfg; }
  get on() { return this.cfg.firmEnabled !== false; }
  snapshot() {
    for (const pf of this.list) {
      const s = this.sh.get(pf.id);
      if (s) pf.shadow = { ...pf.shadow, fund: s.fund, shares: s.shares, last: s.last, vol: s.vol };
    }
    return { list: this.list, seasonCount: this.seasonCount, log: this.log.slice(0, MAX_HIST), fame: this.fame, tenders: this.tenders, subsSeason: this.subsSeason, plus: this.plus, legacy: this.legacy, net: this.net, sc: this.sc, league: this.league.snapshot() };
  }
  /**
   * Haltefristen aus älteren Ständen: Sie zählten Kalendertage als Handelstage (91 statt 63). Zu lange Fristen enden jetzt
   * eine Saison nach dem Börsengang; verlängert wird nie. Die Gruppe erfährt es am nächsten Handelstag.
   */
  #fixLocks() {
    if (Number(this.cfg.firmLockupDays) > 0) return;
    for (const pf of this.list) {
      if (pf.status !== 'listed' || !Number.isFinite(pf.ipoDay) || !Number.isFinite(pf.lockUntil)) continue;
      const end = pf.ipoDay + this.lockDays();
      if (pf.lockUntil <= end) continue;
      if (pf.lockUntil > this.g.day) pf.lockFix = true;
      pf.lockUntil = end;
    }
  }
  #shiftDays(d) {
    for (const pf of this.list) {
      for (const k of DAY_KEYS) if (Number.isFinite(pf[k])) pf[k] += d;
      for (const h of Object.values(pf.holders ?? {})) if (Number.isFinite(h.day)) h.day += d;
      for (const x of [...(pf.adhoc ?? []), ...(pf.inside ?? []), ...(pf.dd ?? []), ...(pf.decisions ?? []), ...(pf.notices ?? []), ...(pf.invites ?? []), ...(pf.lobby ?? [])]) if (Number.isFinite(x.day)) x.day += d;
      if (pf.ended && Number.isFinite(pf.ended.day)) pf.ended.day += d;
      if (pf.coverage && Number.isFinite(pf.coverage.day)) pf.coverage.day += d;
      if (pf.lastAgm && Number.isFinite(pf.lastAgm.day)) pf.lastAgm.day += d;
      const f = pf.shadow?.fund;
      if (f) {
        for (const k of ['nextEarningsDay', 'divAccStart', 'exDivDay']) if (Number.isFinite(f[k])) f[k] += d;
        for (const q of f.quarters ?? []) if (Number.isFinite(q.day)) q.day += d;
      }
      C.shiftDays(pf, d);
      D.shiftDays(pf, d); BUY.shiftDays(pf, d);
      I.shiftDays(pf, d);
      DL.shiftDays(pf, d);
      P.shiftDays(pf, d);
      P1.shiftDays(pf, d);   // Paket 1
      EXT.shiftDays(pf, d);   // [Paket Strategie]
      GR.shiftDays(pf, d);   // Wachstum über Saisons
      RK.shiftDays(pf, d); AN.shiftDays(pf, d);   // Bankgespräch, Vorstandsanlässe
      SC.shiftDays(pf, d);   // Lieferkette: Fristen, Protokoll
      // Paket 5: Aufsichtsrat seit, Protokolle der Geschäftsordnung und der Personalplanung
      if (Number.isFinite(pf.ar?.since)) pf.ar.since += d;
      for (const x of [...(pf.goLog ?? []), ...(pf.hr?.log ?? [])]) if (Number.isFinite(x.day)) x.day += d;
    }
    X.shiftDays(this, d);
    EXT.shiftAll(this, d);
    this.league?.shiftDays(d);
    LEG.shiftAll(this, d);   // [Vermächtnis]
    NET.shiftDays(this, d);   // Mentoring: Anfragen und Beginn
    B2B.shiftAll(this, d);   // Lieferkette Stufe 4: Verträge zwischen Spielerfirmen
  }
  #dirty() { this.g.metaDirty = true; }
  #note(text, firm = null) { this.log.unshift({ ts: Date.now(), day: this.g.day, firm, text }); if (this.log.length > MAX_HIST) this.log.length = MAX_HIST; }
  // ---- Brücken für firmgov.js / firmbot.js (Schritt B)
  touch() { this.#dirty(); }
  adminNote(text, firm = null) { this.#note(text, firm); }
  logDecision(pf, d) { this.#decision(pf, d); }
  /** Paket 7: Reserve aus dem Börsengang freigeben (Beschluss des Vorstands; firmbot.js für Simulation und Rivalen) */
  resRelease(p, o) { return ACC.resRelease(this, p, o); }
  reindex() { this.#reindex(); }
  legacySale(p) { return LEG.saleFor(this, p); }   // [Vermächtnis] Baustein „Firmenverkauf“ (career.js)
  tell(pf, title, text) { this.#notifyHolders(pf, title, text); }
  /** Buchhaltung Stufe 5: Zahlungsunfähigkeit (Frist verstrichen) – Insolvenz wie bei den Kreditauflagen (firmrisk.js) */
  liqInsolvent(pf, why) { RK.insolventLater(this, pf, why); }
  /** Buchhaltung Stufe 5: Kreditrahmen für Zukäufe (firmbuy.js) */
  accCreditRoom(pf, s = this.stockOf(pf)) { try { return ACC.creditRoom(this, pf, s); } catch { return 0; } }
  /** Geldfluss der Firmenkasse merken (Quartalsbericht „Kasse“) und Quartalszahlen vor Änderungen der Aktienzahl festschreiben */
  cashNote(pf, key, amount) { I.cashNote(pf, key, amount); }
  freezeQuarters(s) { I.freezeQuarters(s); }
  /** Haken der Schattenbuchhaltung aus credit.js (nur Spielerfirmen; ändert nichts außer pf.acc) */
  accHook(kind, s, amount, extra) { ACC.onCredit(this, kind, s, amount, extra); }
  /** Stufe 2: Hauptbuch maßgeblich für diese Aktie (credit.js); unter Stufe 2 wird eine umgestellte Firma zurückgestellt */
  accLedger(s) {
    const pf = this.get(s?.firm);
    if (!pf) return false;
    if (ACC.stage(this) < 2 && s.fund?.bs?.accV) { ACC.deactivate(this, pf, s); return false; }
    return ACC.ledgerOf(this, pf, s);
  }
  /** Stufe 2: Bilanz der Aktie aus dem Hauptbuch spiegeln (credit.syncFromLedger) */
  accSync(s) { return ACC.syncStock(this, s); }
  founderFirm(p) { return this.#mine(p, { founder: true }); }
  unitPrice(pf) { return this.#unitPrice(pf); }
  // [Paket Strategie] Brücken für spinoff.js (Abspaltung einer Tochter) und ipo.js (Teilbörsengang einer Tochter)
  onSpinoff(rec, child, x) { try { EXT.onSpinoff(this, rec, child, x); } catch (e) { console.warn('[firma/abspaltung]', e.message); } }
  carveFund(x) { return EXT.carveFund(this, x); }
  onCarveListed(x, s) { try { EXT.onCarveListed(this, x, s); } catch (e) { console.warn('[firma/teilbörsengang]', e.message); } }
  onCarveCancelled(x) { try { EXT.onCarveCancelled(this, x); } catch (e) { console.warn('[firma/teilbörsengang]', e.message); } }
  /** Firma beenden (Übernahme, Fusion, Rückzug, Insolvenz, Spielleitung). opts.pay: Spieler → € (sonst nach Grund) */
  end(pf, reason, opts = {}) { this.#close(pf, reason, opts); }
  /** Konsens um mult verschieben (Ad-hoc-Meldung): Abstand zur wahren Erwartung wächst mit */
  shiftBias(pf, f, mult) {
    f.consensus = Math.max(0.01, f.consensus * mult);
    f.gbias = (1 + (f.gbias ?? 0)) * mult - 1;
  }
  /** Kapitalerhöhung um k (Hauptversammlung; Abschlag wie in der Vorstandssitzung) */
  capIncrease(pf, s, k) { this.#capitalIncrease(pf, s, k); }
  /** Verschuldungsziel von außen setzen (Bankgespräch, firmrisk.js): Hebel, halber Weg sofort, Wachstum neu */
  setDebtLever(pf, s, debt) {
    if (!M.DEBT[debt] || !s?.fund || pf.levers?.debt === debt) return;
    const run = () => { pf.levers = { ...pf.levers, debt }; this.#setDebt(s, M.DEBT[debt].levT); s.fund.g = this.#growth(pf, pf.levers); };
    if (pf.status === 'listed' && !s.delisted && this.inRep !== pf.symbol) this.g.econ.revalue(run); else run();
    if (pf.status === 'listed') this.g.credit.review?.(s, 'Verschuldungsziel'); else this.#rateShadow(s);
  }
  // ---- Brücken für firmops.js / firmmarket.js (Schritt C)
  /** Wachstum neu rechnen: Grundpfad, Hebel, Produkte (Schritt C) und weitere Standorte */
  regrow(pf) { const s = this.stockOf(pf); if (s?.fund) s.fund.g = this.#growth(pf, pf.levers); }
  checkText(t, what) { return checkFirmText(t, what); }
  /** Saisonthema (Kopfzeile, Termine) und Termine dazu (game/views.js) */
  growthTheme() { return GR.themeView(this); }
  growthCalendar() { return GR.calendarItems(this); }
  /** Saisonende (game/day.js): Firmenanleihen der Spieler gehen mit dem Depot an die Emissionsbank zurück */
  bondsSeasonEnd() { X.seasonReset(this); }
  boardGate(pf, kind, params, p) { return X.boardGate(this, pf, kind, params, p); }
  /** menschliche Mitglieder des Aufsichtsrats (notiert: die größten Aktionäre außerhalb der Gründergruppe) */
  boardMembers(pf) { return X.boardMembers(this, pf); }
  /** genehmigte Maßnahme des Aufsichtsrats ausführen */
  boardExec(pf, r) {
    const p = this.g.players.get(pf.owner);
    if (!p || pf.status === 'closed') return;
    const o = { ...r.params, approved: true };
    if (r.kind === 'project') C.project(this, p, { op: 'start', ...o });
    else if (r.kind === 'site') C.site(this, p, o);
    else if (r.kind === 'bond') X.bond(this, p, { op: 'issue', ...o });
    else if (r.kind === 'jv') X.partner(this, p, { ...o, op: 'propose', kind: 'jv' });
  }
  #growth(pf, levers) {
    // Buchhaltung Stufe 5: Wachstum aus Erweiterungsinvestitionen statt Aufschlag des Hebels „Verschuldung“ (firmacc.gAdj)
    // Vorsprung aus dem Geschäft läuft aus (M.syncLb, M.fadeLb), Finanzierung nicht (FIRMA-BUCHHALTUNG.md, Abschnitt 20)
    const op = M.syncLb(pf, M.opBoostOf(levers, { rd: pf.rd, expanded: !!pf.expanded }));
    return clamp(pf.gBase + op + M.finBoostOf(levers) + (pf.cg ?? 0) + C.siteG(pf) + GR.gAdd(pf) + ACC.gAdj(this, pf, levers), -0.05, 0.4);
  }

  // ================================================================ Abfragen
  get(id) { return this.list.find((x) => x.id === String(id ?? '')) ?? null; }
  bySymbol(sym) { return this.list.find((x) => x.symbol === sym && x.status !== 'closed') ?? null; }
  active() { return this.list.filter((x) => x.status !== 'closed'); }
  /** aktive Firma eines Spielers (als Gründer oder Mitgründer) */
  firmOf(pid) { return this.active().find((x) => x.holders[pid]) ?? null; }
  isInsider(pid, sym) { const pf = this.bySymbol(sym); return !!pf && !!pf.holders[pid]; }
  /** Schattenaktien der Startups (Gesetze treffen sie wie alle Firmen der Branche, politics.js) */
  shadows() { return [...this.sh.values()]; }
  reservedNames() { return this.active().filter((x) => x.status !== 'listed').map((x) => x.name); }
  reservedSymbols() { return this.active().filter((x) => x.status !== 'listed').map((x) => x.symbol); }
  stockOf(pf) { return pf.status === 'listed' ? this.g.stocks.get(pf.symbol) ?? null : this.sh.get(pf.id) ?? null; }
  lockDays() { return Math.max(0, Math.round(Number(this.cfg.firmLockupDays) || seasonTradingDays(this.cfg))); }

  #reindex() {
    /** Spieler → [Firma] (nur aktive) für die schnelle Depotwert-Rechnung */
    this.byHolder = new Map();
    for (const pf of this.active()) for (const pid of Object.keys(pf.holders)) this.byHolder.set(pid, [...(this.byHolder.get(pid) ?? []), pf]);
    this.reindexBonds();
  }
  /** Spieler mit Firmenanleihen (Depotwert) */
  reindexBonds() {
    this.bondHolders = new Set();
    for (const pf of this.list) for (const b of pf.bonds ?? []) if (b.status === 'live') for (const pid of Object.keys(b.holders)) this.bondHolders.add(pid);
  }

  /** Preis je Aktie für den Beteiligungswert: notiert = Kurs ohne Prognose-Aufschlag, sonst marktnaher Anteilswert (firmvalue.js) */
  #unitPrice(pf) {
    const s = this.stockOf(pf);
    if (!s) return 0;
    // Prognose-Aufschlag und Ad-hoc-Meldungen des laufenden Quartals herausrechnen (erst die Zahlen zählen) – wie die Rangliste (firmgov.cleanPrice)
    if (pf.status === 'listed') return s.delisted ? 0 : G.cleanPrice(pf, s, markPrice(this.g, s));   // abends: Mitte des Market Makers (offex.js markPrice)
    // Paket 10: eine Wertminderung des Firmenwerts geht über acht Quartalsabschlüsse in den Anteilswert ein (firmacc.softStake)
    // Paket D: marktnaher Wert statt reinem Buchwert (firmvalue.js)
    return s.shares > 0 ? MV.stakeTotal(this, pf, s) / s.shares : 0;
  }
  /** Paket 10: Anteilswert einer nicht notierten Firma mit verteilter Wertminderung (Anzeige), sonst null */
  softStake(pf) {
    const s = this.stockOf(pf), x = ACC.softStake(this, pf, s);
    if (!x) return null;
    const m = MV.parts(this, pf, s);   // Paket D: Der Buchwert (mit dem verteilten Teil) zählt mit seinem Gewicht im marktnahen Wert
    return { ...ACC.softPub(x, s), ...(m ? { ps: r2(m.total / s.shares), total: Math.round(m.total), w: m.bookW } : { w: 1 }) };
  }
  /** Paket D: alle Zahlen sind geladen – ältere Spielstände auf den marktnahen Anteilswert umstellen, ohne Sprung (persist.js) */
  valueReady() {
    this.mvReady = true;
    let n = 0;
    for (const pf of this.active()) { const had = pf.mv?.d > 0; try { if (MV.ensure(this, pf, this.sh.get(pf.id)) && !had) n++; } catch (e) { console.warn('[firma/wert]', pf.id, e.message); } }
    if (n) this.#dirty();
    return n;
  }
  /** Paket 10: Hinweis für Depot und Ranglisten – eigener Anteil am noch verteilten Teil in Depot-€ (null ohne) */
  softOf(pid) {
    const pf = this.firmOf(pid), h = pf?.holders[pid];
    if (!pf || !h || pf.status === 'listed') return null;
    const x = this.softStake(pf), s = this.stockOf(pf);
    if (!x || !(s?.shares > 0)) return null;
    return { ...x, name: pf.name, symbol: pf.symbol, mine: r2((x.w * x.add * h.shares) / s.shares / pf.scale) };
  }
  /** Beteiligungswert eines Inhabers in € (Spielerkonto) */
  stakeValue(pf, pid) { const h = pf.holders[pid]; return h ? (h.shares * this.#unitPrice(pf)) / pf.scale : 0; }
  /** Beitrag zum Depotwert (Rangliste): Wert minus Stand zum Saisonbeginn (Saisons, in denen nicht eingezahlt wurde) */
  equityOf(pid) {
    const n = this.g.season.n;
    const list = this.byHolder?.get(pid);
    let v = 0;
    if (list) for (const pf of list) { const h = pf.holders[pid]; if (h) v += this.stakeValue(pf, pid) - (h.baseSeason === n ? h.base ?? 0 : 0); }
    // beendete Beteiligung: ihr Stand zum Saisonbeginn bleibt bis Saisonende abgezogen (die Auszahlung liegt im Depot)
    const fb = this.g.players.get(pid)?.firmBase;
    if (fb?.season === n) v -= fb.v;
    // Firmenanleihen anderer Spielerfirmen (Geldkurs der Emissionsbank)
    if (this.bondHolders?.has(pid)) v += X.bondValue(this, pid);
    return v;
  }
  /** Gründeranteil am Grundkapital (Gruppe: Gründer + Mitgründer) */
  groupShares(pf) { return Object.values(pf.holders).reduce((a, h) => a + h.shares, 0); }

  // ================================================================ Gründung
  /** Warum (noch) keine Gründung möglich ist – leere Liste = möglich */
  canFound(p) {
    const cfg = this.cfg, why = [];
    if (!this.on) why.push('Gründungen sind derzeit abgeschaltet');
    const lvl = levelOfXp(p?.xp ?? 0);
    // [Vermächtnis] wer zum Saisonende eine Firma übernimmt, ist als Käufer vorgemerkt – eine Firma je Spieler
    if (p && LEG.reservedFor(this, p.id)) why.push('Du übernimmst zum Saisonende schon eine Firma (Nachfolge) – eine Firma je Spieler');
    if (p?.rival) {
      // Rivalen gründen nur über firmbot.js (Admin-Grenze firmRivalMax), ohne Stufe und ohne Saisonkontingent
      if (this.active().filter((x) => this.g.players.get(x.owner)?.rival).length >= (cfg.firmRivalMax ?? 1)) why.push('Höchstzahl der Rivalen-Firmen erreicht');
    } else if (p) {
      // Stufen (unlocks.js, Funktion „firm“): gestufte Spieler ab Stufe 8; Bestandsspieler, Opt-out und p.firmEarly frei
      const lk = this.g.unl?.lockOf(p, 'firm');
      if (lk) why.push(lk.miss?.wait ? 'Gründen geht ab dem nächsten Handelstag (höchstens eine neue Funktion je Tag)' : lk.miss?.level ? `Gründen ab Stufe ${lk.req.level} (du bist auf Stufe ${lvl})` : `Gründen ${unlReqText(lk.req)} – ${unlMissText(lk.miss)}`);
    }
    if (p && this.firmOf(p.id)) why.push('Du bist bereits an einer Firma beteiligt – eine Firma je Spieler');
    if (!p?.rival && !LEG.quotaFree(this, p) && this.#seasonUsed() >= (cfg.firmMaxPerSeason ?? 3)) why.push(`In dieser Saison wurden schon ${cfg.firmMaxPerSeason ?? 3} Firmen gegründet – nächste Saison wieder`);
    if (this.active().length >= (cfg.firmMaxActive ?? 12)) why.push(`Es gibt schon ${cfg.firmMaxActive ?? 12} aktive Spielerfirmen`);
    if (p && this.#maxCapital(p) < (cfg.firmMinCapital ?? 25_000)) why.push(`Mindestkapital ${fmt(cfg.firmMinCapital ?? 25_000)} € (frei verfügbar und höchstens ${cfg.firmMaxCapitalPct ?? 50} % deines Depotwerts)`);
    return why;
  }
  /** für firmbot.js: Branchen mit Profil, Sitze, höchstes Gründungskapital */
  foundSectors() { return Object.keys(SECTORS).filter((k) => PROFILE[k]); }
  get hqs() { return HQS; }
  capitalMax(p) { return this.#maxCapital(p); }
  #seasonUsed() { return this.seasonCount.season === this.g.season.n ? this.seasonCount.n : 0; }
  #maxCapital(p) { return Math.max(0, Math.min(this.g.freeCash(p), (this.g.equity(p) * (this.cfg.firmMaxCapitalPct ?? 50)) / 100)); }

  /** Name prüfen (Namensfilter) und vergeben? Liefert den vollen Namen mit Rechtsform */
  checkName(base, legal) {
    base = cleanText(base, 40).replace(/\s+/g, ' ').trim();
    if (!NAME_RE.test(base)) throw new Error('Name: 3–28 Zeichen (Buchstaben, Ziffern, Leerzeichen, & . \' -)');
    if (!LEGAL_FORMS.includes(legal)) throw new Error('Bitte eine Rechtsform wählen');
    if (/\b(ag|se|gmbh|kg|holding|gruppe)$/i.test(base)) throw new Error('Die Rechtsform bitte nur in der Auswahl angeben');
    checkFirmText(base, 'Name');
    const name = `${base} ${legal}`;
    if (this.g.ipo.nameTaken(name) || this.active().some((x) => x.name.toLowerCase() === name.toLowerCase())
      || [...this.g.stocks.values()].some((s) => s.name?.toLowerCase().startsWith(base.toLowerCase() + ' '))) throw new Error('Diesen Namen gibt es schon an der Börse');
    return name;
  }

  /** Freie Logos der Branche (Logo-Pool) */
  freeMarks(sector) { return SECTORS[sector] ? this.g.marks.free(sector) : []; }

  /**
   * Firma gründen. o: {name, legal, sector, hq, desc, mark, capital, levers: {price, invest, focus, debt}}
   */
  found(p, o = {}) {
    const g = this.g, cfg = this.cfg;
    const why = this.canFound(p);
    if (why.length) throw new Error(why[0]);
    const sector = String(o.sector ?? '');
    if (!SECTORS[sector] || !PROFILE[sector]) throw new Error('Bitte eine Branche wählen');
    LEG.checkFound(this, p, sector);   // [Vermächtnis] Wettbewerbsverbot nach einem Verkauf
    const legal = String(o.legal ?? 'AG');
    if (!FOUND_FORMS.includes(legal)) throw new Error('Bei der Gründung bitte AG oder SE wählen');
    const name = this.checkName(o.name, legal);
    const hq = String(o.hq ?? '');
    if (!HQS.includes(hq)) throw new Error('Bitte einen Sitz in Wiborien wählen');
    const desc = checkFirmDesc(o.desc);
    const capital = Math.floor(Number(o.capital));
    const max = this.#maxCapital(p);
    if (!(capital >= (cfg.firmMinCapital ?? 25_000))) throw new Error(`Mindestkapital ${fmt(cfg.firmMinCapital ?? 25_000)} €`);
    if (capital > max + 1e-6) throw new Error(`Höchstens ${fmt(Math.floor(max))} € (frei verfügbar und höchstens ${cfg.firmMaxCapitalPct ?? 50} % deines Depotwerts)`);
    const levers = M.cleanLevers({ ...(o.levers ?? {}), payout: 0, guidance: 'realistisch' });
    const symbol = g.ipo.symbolFor(name);
    let mark = o.mark ? String(o.mark) : null;
    if (mark && !this.freeMarks(sector).includes(mark)) throw new Error('Dieses Logo ist nicht mehr frei – bitte ein anderes wählen');
    const id = `f${uid(3)}`;
    const scale = Math.max(1, Math.round(Number(cfg.firmScale) || 2000));
    const pf = {
      id, symbol, name, sector, hq, desc, owner: p.id, ownerName: p.name, status: 'startup', scale,
      founded: nowYear(), foundedDay: g.day, foundedAt: g.clock.now(), foundedSeason: g.season.n, mark: null,
      holders: { [p.id]: { name: p.name, role: 'founder', shares: 0, paid: capital, base: 0, baseSeason: g.season.n, day: g.day } },
      invites: [], levers, reports: 0, boardReport: 0, lastReportDay: g.day, rd: 1, pipe: [], expanded: null, expandDue: null, expandX: 0,
      tmpF: 1, trust: 0.8, credLog: 0, misses: 0, decisions: [], dd: [], ipoTries: 0, ipoCooldown: 0,
      firstProj: true,   // Startbonus: das erste Projekt läuft schneller (firmops.startProject)
    };
    // Schattenaktie mit realer Größe: Kapital × Maßstab, Aktien zum Nennwert
    const real = capital * scale;
    const shares = Math.round(real / NOMINAL);
    pf.holders[p.id].shares = shares;
    const [baseVol, growth] = PROFILE[sector];
    pf.gBase = clamp(0.04 + 0.4 * (growth - 0.05), 0.02, 0.12);
    const sens = M.sensOf(sector, levers);
    pf.shadow = {
      def: { kind: 'stock', symbol, name, sector, price: NOMINAL, shares, vol: M.volOf(baseVol, levers), baseVol, growth: pf.gBase, payout: 0, desc, hq, founded: pf.founded, employees: 0, gasSens: sens.gas, firm: id },
      fund: null,
    };
    // Hauptstandort (Region) wahlweise bei der Gründung; sonst wählt die Steuerung ihn aus dem Sitz
    if (o.region != null && o.region !== '') {
      if (!REGIONS[o.region]) throw new Error('Bitte einen Hauptstandort aus der Liste wählen');
      pf.region = String(o.region);
    }
    const s = this.#makeShadow(pf, { fresh: true, real });
    pf.shadow.def.employees = s.employees;
    I.cashStart(pf, s);
    // Geld: Einlage verlässt das Depot (gebunden bis zum Börsengang)
    p.cash -= capital;
    g.recordFill({ ts: pf.foundedAt ?? g.clock.now(), owner: p.id, account: p.id, symbol, side: 'found', qty: 0, price: 0, fee: 0, realized: 0, kind: 'firm', cash: -capital });
    g.markDirty(p);
    // Logo aus dem Pool reservieren (gewählt oder automatisch); Kürzel und Name sind damit vergeben
    pf.mark = mark ? g.marks.claim(symbol, mark) : g.marks.assign(symbol, sector);
    this.list.push(pf);
    if (this.seasonCount.season !== g.season.n) this.seasonCount = { season: g.season.n, n: 0 };
    if (!p.rival) this.seasonCount.n++;
    if (p.rival) pf.bot = o.bot ?? 'ehrlich';
    this.#reindex();
    // Startprodukte: das Stammgeschäft als 2–3 Produkte am Markt (im Gewinnniveau schon enthalten, bucht nichts)
    try { D.starters(this, pf, s, { capital }); } catch (e) { console.warn('[firma/start]', e.message); }
    pf.startFill = 1;   // Neugründung: nichts nachzufüllen
    ACC.ensure(this, pf, { founding: true });   // Buchhaltung ab Stufe 1: Eröffnung nach dem Einrichten (Stufe 2: Gründungsinvestition)
    // Firmengeschichte: Vorlage sofort, KI-Fassung im Hintergrund (story.js)
    try { g.story?.onFirm?.(pf); } catch (e) { console.warn('[firma]', e.message); }
    this.#decision(pf, { kind: 'found', text: `Gründung mit ${fmt(capital)} € Einlage: ${this.#leverText(levers)}` });
    const txt = `Übernahme in ${hq}: ${p.name} übernimmt einen Mittelständler und führt ihn als ${name} (${SECTORS[sector].name}) – Börsengang frühestens nach ${(cfg.firmIpoMinQuarters ?? 2) === 1 ? 'einem Quartal' : `${cfg.firmIpoMinQuarters ?? 2} Quartalen`}`;
    g.addNews({ id: `firm-${id}`, title: txt, source: 'Handelsregister', real: false, sentiment: 0, sectors: [sector], ts: Date.now() }, false);
    g.log('player', txt);
    this.#note(`${p.name} gründet ${name} (${symbol}) mit ${fmt(capital)} €`, id);
    this.#dirty();
    this.view(p);                          // richtet Vergütung und laufende Kosten ein (Gewinnniveau)
    delete pf.mv; MV.ensure(this, pf, s);  // Paket D: danach beginnt der Anteilswert genau bei der Einlage
    return this.view(p);
  }

  /** Schattenaktie aus dem gespeicherten Stand (oder neu) anlegen */
  #makeShadow(pf, { fresh = false, real = 0 } = {}) {
    const g = this.g;
    const def = pf.shadow.def;
    const s = g.makeStock({ ...def });
    s.shares = pf.shadow.shares ?? def.shares;
    s.vol = pf.shadow.vol ?? def.vol;
    s.firm = pf.id;
    s.sens = M.sensOf(pf.sector, pf.levers, pf.expanded);
    s.gasSens = s.sens.gas;
    s.payout = 0;
    if (fresh || !pf.shadow.fund) {
      const f = initFundamentals(s, 0, g.day);
      f.quarters = [];                      // ein Startup hat noch keine Quartalszahlen
      f.nextEarningsDay = g.day + this.cfg.quarterDays;
      f.lastDividend = 0;
      initBalance(s, f);
      const b = f.bs;
      if (!b.bank) {
        b.eq = real; b.cash = real * START_CASH; b.debt = 0; b.nd = -b.cash; b.levT = M.DEBT[pf.levers.debt].levT; b.kdAdj = 0;
      } else { b.eq = real; b.assets = real / b.eqT; }
      const n = Math.min(N_CCC - 1, Math.round(scoreNotch(s, f)));
      f.cr = { n, ref: n, val: scoreNotch(s, f), outlook: 'stabil', since: 0, hist: [] };
      f.consensus = r4(f.consensus * M.levelOf(pf.levers));
      f.g = this.#growth(pf, pf.levers);
      s.fund = f;
      s.employees = this.#employees(s);
      f.bsHist = [balanceSnap(s, f, { day: g.day, label: 'Gründung' })];
    } else s.fund = pf.shadow.fund;
    s.fund.cr.hist ??= [];
    keepSizeCap(s);
    s.last = s.prevClose = s.close = s.shares > 0 ? Math.max(0.01, finiteOr(s.fund.bs.eq / s.shares, NOMINAL)) : NOMINAL;
    this.sh.set(pf.id, s);
    return s;
  }
  #employees(s) { const rev = (s.fund.consensus * s.shares * 4) / 0.08; return Math.max(20, Math.round(rev / 250_000 / 10) * 10); }
  /** Mitarbeitende beim Bericht: auf Stufe 4 die Beschäftigten des Hauptbuchs (eine Zahl wie in der Anzeige), sonst die Schätzung */
  #staffNow(pf, s) { return ACC.plan4Of(this, pf, s) ? Z.staffOf(this, pf, s) ?? this.#employees(s) : this.#employees(s); }

  /** notierte Spielerfirma nach dem Laden: Kennzeichen, Empfindlichkeiten, Ausschüttung an der Aktie setzen */
  #applyListed(pf) {
    const s = this.g.stocks.get(pf.symbol);
    if (!s) return;
    s.firm = pf.id;
    s.sens = M.sensOf(pf.sector, pf.levers, pf.expanded);
    s.gasSens = s.sens.gas;
    s.payout = pf.levers.payout;
    pf.splitF ??= s.splitF ?? 1;
    keepSizeCap(s);
  }

  // ================================================================ Mitgründer
  /** Mitgründer einladen (Freunde oder Clan, nur vor dem Börsengang) */
  invite(p, name) {
    const pf = this.#mine(p, { founder: true });
    if (pf.status !== 'startup') throw new Error('Mitgründer steigen nur vor dem Börsengang ein');
    const o = this.g.byName(String(name ?? ''));
    if (!o || o.id === p.id || o.rival || o.banned) throw new Error('Unbekannter Spieler');
    const friend = (p.follows ?? []).includes(o.id) || (o.follows ?? []).includes(p.id);
    const c = this.g.clubs?.clubOf(p.id);
    const clan = !!c && this.g.clubs.isMember(o.id, c.id);
    if (!friend && !clan) throw new Error('Mitgründer können nur Freunde oder Mitglieder deines Clans werden');
    if (this.firmOf(o.id)) throw new Error(`${o.name} ist bereits an einer Firma beteiligt`);
    if (Object.keys(pf.holders).length + pf.invites.length > (this.cfg.firmCofounderMax ?? 4)) throw new Error(`Höchstens ${this.cfg.firmCofounderMax ?? 4} Mitgründer`);
    if (pf.invites.some((x) => x.pid === o.id)) throw new Error('Bereits eingeladen');
    pf.invites.push({ pid: o.id, name: o.name, day: this.g.day });
    this.g.notify(o.id, { kind: 'firm', title: `Einladung: Mitgründer der ${pf.name}`, text: `${p.name} lädt dich ein, mit Kapital bei der ${pf.name} (${SECTORS[pf.sector].name}) einzusteigen. Annehmen unter „Meine Firma“.`, action: { view: 'gruender' } });
    this.#dirty();
    return this.view(p);
  }

  /** Einladung annehmen: Kapital zum Anteilswert je Aktie einlegen */
  join(p, firmId, amount) {
    const g = this.g, cfg = this.cfg;
    const pf = this.get(firmId);
    if (!pf || pf.status !== 'startup') throw new Error('Diese Firma nimmt keine Mitgründer (mehr) auf');
    const inv = pf.invites.find((x) => x.pid === p.id);
    if (!inv) throw new Error('Keine Einladung');
    if (this.firmOf(p.id)) throw new Error('Du bist bereits an einer Firma beteiligt – eine Firma je Spieler');
    amount = Math.floor(Number(amount));
    const min = cfg.firmMinJoin ?? 5000;
    const max = Math.min(this.#maxCapital(p), pf.holders[pf.owner]?.paid ?? Infinity);
    if (!(amount >= min)) throw new Error(`Mindestens ${fmt(min)} €`);
    if (amount > max + 1e-6) throw new Error(`Höchstens ${fmt(Math.floor(max))} € (frei verfügbar, höchstens ${cfg.firmMaxCapitalPct ?? 50} % deines Depotwerts und nicht mehr als die Gründereinlage)`);
    const s = this.sh.get(pf.id);
    // zum Anteilswert je Aktie (firmvalue.js, frisch gerechnet) – sonst gewänne der Einsteiger auf Kosten der übrigen Inhaber
    const before = MV.stakeTotal(this, pf, s, true);
    const bps = Math.max(0.01, before / s.shares);
    const real = amount * pf.scale;
    const n = Math.round(real / bps);
    // neue Aktien zum Anteilswert: Eigenkapital und Kasse wachsen, Gewinnkraft wächst mit dem Kapital
    const k = MV.gainK(this, s, real);
    s.fund.consensus = r4(s.fund.consensus * (1 + k) * (s.shares / (s.shares + n)));
    I.freezeQuarters(s);
    s.shares += n;
    this.g.credit.onCapitalIncrease(s, real);
    I.cashNote(pf, 'kapital', real);
    MV.settle(this, pf, s, before, real);
    p.cash -= amount;
    g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: pf.symbol, side: 'join', qty: 0, price: 0, fee: 0, realized: 0, kind: 'firm', cash: -amount });
    g.markDirty(p);
    pf.invites = pf.invites.filter((x) => x.pid !== p.id);
    pf.holders[p.id] = { name: p.name, role: 'cofounder', shares: n, paid: amount, base: 0, baseSeason: g.season.n, day: g.day };
    this.#reindex();
    this.#decision(pf, { kind: 'join', text: `${p.name} steigt als Mitgründer mit ${fmt(amount)} € ein` });
    g.notify(pf.owner, { kind: 'firm', title: `${p.name} ist Mitgründer`, text: `${p.name} legt ${fmt(amount)} € in die ${pf.name} ein.`, action: { view: 'gruender' } });
    this.#note(`${p.name} steigt bei ${pf.name} mit ${fmt(amount)} € ein`, pf.id);
    this.#dirty();
    return this.view(p);
  }
  decline(p, firmId) {
    const pf = this.get(firmId);
    if (pf) { pf.invites = pf.invites.filter((x) => x.pid !== p.id); this.#dirty(); }
    return this.view(p);
  }

  #mine(p, { founder = false } = {}) {
    const pf = this.firmOf(p.id);
    if (!pf) throw new Error('Du hast keine Firma');
    if (founder && pf.owner !== p.id) throw new Error('Das darf nur der Gründer (Vorstand)');
    return pf;
  }

  // ================================================================ Vorstandssitzung
  /** Darf der Vorstand in diesem Quartal noch entscheiden? */
  boardOpen(pf) { return pf.status !== 'ipo' && pf.status !== 'closed' && pf.boardReport !== pf.reports; }

  /**
   * Entscheidungen der Vorstandssitzung (einmal je Quartal). d: {price, invest, focus, debt, payout, guidance, capital, expand}
   * Alles wird sofort öffentlich und über die Unternehmenszahlen bewertet (econ.revalue) – kein direkter Kurshebel.
   */
  decide(p, d = {}) {
    const g = this.g;
    const pf = this.#mine(p, { founder: true });
    if (pf.status === 'ipo') throw new Error('Während der Zeichnungsfrist tagt der Vorstand nicht');
    if (!this.boardOpen(pf)) throw new Error('Der Vorstand hat in diesem Quartal schon entschieden – nach den nächsten Quartalszahlen wieder');
    const listed = pf.status === 'listed';
    const s = this.stockOf(pf);
    if (!s) throw new Error('Firma nicht gefunden');
    const prev = pf.levers;
    const raw = { ...d };
    if (!listed) { delete raw.payout; delete raw.guidance; }
    const next = M.cleanLevers(raw, prev);
    const capital = listed && d.capital && d.capital !== 'keine' ? String(d.capital) : null;
    if (capital && !M.CAPITAL[capital]) throw new Error('Ungültige Kapitalmaßnahme');
    const expand = d.expand ? String(d.expand) : null;
    if (expand && (pf.expanded || !M.neighbors(pf.sector).includes(expand))) throw new Error(pf.expanded ? 'Die Firma ist schon in eine Nachbarbranche expandiert' : 'Keine passende Nachbarbranche');
    const changes = [];
    for (const k of ['price', 'invest', 'focus', 'debt', 'payout', 'guidance']) if (next[k] !== prev[k]) changes.push(k);
    if (!changes.length && !capital && !expand) throw new Error('Keine Änderung gewählt – die bisherige Strategie läuft einfach weiter');
    // Prüfungen vor der Ausführung (Rückkauf: Bilanz und 75-%-Grenze)
    let bbK = 0;
    if (capital === 'rueckkauf') bbK = this.#buybackK(pf, s);
    const notes = [];
    const apply = () => {
      const f = s.fund;
      // Gewinnniveau (laufende Kosten der Hebel) und vorübergehende Umbaukosten
      const lvl = M.levelOf(next) / M.levelOf(prev);
      let tmp = 1;
      if (next.price !== prev.price || next.focus !== prev.focus) tmp *= 1 - M.SWITCH_COST;
      if (next.focus === 'effizienz' && prev.focus !== 'effizienz' && Math.random() < M.STRIKE_P) { tmp *= 1 - M.STRIKE_COST; notes.push('Streik gegen das Sparprogramm verursacht einmalige Kosten'); }
      if (expand) { tmp *= 1 - M.EXPAND_COST; pf.expanded = expand; pf.expandDue = pf.reports + 2; pf.expandX = r2(0.04 * (Math.random() * 2 - 1) + 0.04 * (Math.random() - 0.5)); }
      const E0 = ACC.expEOf(s), li = (1 - (M.INVEST[next.invest]?.cost ?? 0)) / (1 - (M.INVEST[prev.invest]?.cost ?? 0));
      f.consensus = Math.max(0.01, f.consensus * lvl * tmp);
      pf.tmpF = (pf.tmpF ?? 1) * tmp;
      // Buchhaltung Stufe 4: Hebel als Kostenarten (Forschung, Ausrichtung, Umbau bis zum nächsten Bericht)
      ACC.onBoard(this, pf, s, { forschung: E0 * (li - 1), ausrichtung: E0 * li * (lvl / li - 1), umbau: E0 * lvl * (tmp - 1) });
      // Prognose: Abstand des Konsens zur wahren Erwartung (nur nach dem Börsengang)
      if (listed && next.guidance !== prev.guidance) this.#setBias(pf, f, M.biasOf(next.guidance, pf.trust));
      // Wachstum, Empfindlichkeiten, Volatilität, Ausschüttung, Verschuldungsziel
      pf.levers = next;
      f.g = this.#growth(pf, next);
      s.sens = M.sensOf(pf.sector, next, pf.expanded);
      s.gasSens = s.sens.gas;
      s.vol = M.volOf(pf.shadow?.def?.baseVol ?? s.vol, next);
      if (listed) s.payout = next.payout;
      if (next.debt !== prev.debt) this.#setDebt(s, M.DEBT[next.debt].levT);
      if (capital === 'rueckkauf') this.#buyback(pf, s, bbK);
      if (capital === 'kapitalerhoehung') this.#capitalIncrease(pf, s);
    };
    if (listed) g.econ.revalue(apply); else apply();
    try { P.rebudget(this, pf, s); } catch (e) { console.warn('[firma/budget]', e.message); }   // Investitionsbudget des Quartals nach dem Hebel
    if (!listed) this.#rateShadow(s);
    else if (next.debt !== prev.debt || capital) g.credit.review(s, capital === 'rueckkauf' ? 'Aktienrückkauf' : capital === 'kapitalerhoehung' ? 'Kapitalerhöhung' : 'Verschuldungsziel');
    if (capital === 'kapitalerhoehung') startInstitutional(s, 'sell', 0.8);
    pf.boardReport = pf.reports;
    pf.boardDay = g.day;
    const parts = changes.map((k) => this.#changeText(k, prev[k], next[k]));
    if (expand) parts.push(`Expansion in die Branche ${SECTORS[expand].name}`);
    if (capital === 'rueckkauf') parts.push(`Aktienrückkauf über ${pctTxt(bbK)} des Grundkapitals`);
    if (capital === 'kapitalerhoehung') parts.push(`Kapitalerhöhung um ${pctTxt(M.CI_K, 0)} mit ${pctTxt(M.CI_DISC, 0)} Abschlag`);
    const text = parts.join(' · ') + (notes.length ? ` · ${notes.join(' · ')}` : '');
    this.#decision(pf, { kind: 'board', text });
    // Öffentlich: Unternehmensmeldung (notiert) bzw. Firmenverlauf (Startup)
    if (listed) {
      const title = `${pf.name}: Vorstand beschließt ${text}`;
      g.addNews({ id: `firmd-${pf.id}-${g.day}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
      g.chronicle?.add?.(pf.symbol, { kind: 'board', title: 'Vorstandssitzung', text });
      g.log('corporate', title, { symbol: pf.symbol });
    }
    this.#dirty();
    return this.view(p);
  }

  /**
   * Erwartete Wirkung jeder Wahl der Vorstandssitzung in € (nur Anzeige, gleiche Formeln wie board()): Gewinnniveau je
   * Quartal (lvl), einmalige Umbaukosten (once), Wachstum je Jahr (g, Anteil), beim Verschuldungsziel Kreditaufnahme bzw.
   * Tilgung (credit) und Zinsen je Quartal (int), bei der Prognose das angekündigte operative Ergebnis und je Aktie.
   */
  boardFx(pf, s = this.stockOf(pf)) {
    const f = s?.fund;
    if (!f || !pf.levers) return null;
    const E = C.qE(s), l = pf.levers, out = {};
    const shares = Math.max(1, s.shares ?? 1);
    const g0 = M.boostOf(l, { rd: pf.rd ?? 1, expanded: !!pf.expanded });
    const one = (k, id) => {
      const nx = { ...l, [k]: id };
      const o = { lvl: Math.round(E * (M.levelOf(nx) / M.levelOf(l) - 1)), g: Math.round((M.boostOf(nx, { rd: pf.rd ?? 1, expanded: !!pf.expanded }) - g0) * 10000) / 10000, once: 0 };
      if ((k === 'price' || k === 'focus') && id !== l[k]) o.once = -Math.round(E * M.SWITCH_COST * (M.levelOf(nx) / M.levelOf(l)));
      if (k === 'focus' && id === 'effizienz' && l.focus !== 'effizienz') o.strike = Math.round(E * M.STRIKE_COST);
      return o;
    };
    for (const [k, t] of [['price', M.PRICE], ['invest', M.INVEST], ['focus', M.FOCUS]]) for (const id of Object.keys(t)) out[`${k}:${id}`] = one(k, id);
    const b = f.bs;
    for (const id of M.DEBT_ORDER) {
      // Stufe 5: der Hebel ist nur Kreditrahmen – Wachstum kommt aus den Investitionen, nicht aus der Wahl
      const o = { lvl: 0, g: ACC.plan5Of(this, pf, s) ? 0 : Math.round(((M.DEBT[id]?.boost ?? 0) - (M.DEBT[l.debt]?.boost ?? 0)) * 10000) / 10000, once: 0 };
      const pv = b && !b.bank && id !== l.debt && this.accLedger(s) ? ACC.onLever(this, pf, s, M.DEBT[id].levT, { apply: false }) : null;
      if (pv) Object.assign(o, { credit: Math.round(pv.borrow - pv.repay), int: Math.round(((pv.borrow - pv.repay) * (b.kd ?? 0.035)) / 4), debtAfter: Math.round(pv.debtAfter), ndAfter: Math.round(pv.ndAfter), invest: Math.round(pv.invest - pv.sell) });
      else if (b && !b.bank && id !== l.debt) {
        const e = Math.max(0, (b.ebitdaQ ?? []).reduce((a, x) => a + x, 0));
        const nd = b.nd + (M.DEBT[id].levT * e - b.nd) * 0.5;
        const cash = Math.max(b.cashK * e, -nd + 0.05 * e, 0);
        const debt = Math.max(0, nd + cash);
        o.credit = Math.round(debt - b.debt);
        o.int = Math.round(((debt - b.debt) * (b.kd ?? 0.035)) / 4);
        o.debtAfter = Math.round(debt);
        o.ndAfter = Math.round(nd);
      }
      out[`debt:${id}`] = o;
    }
    if (!pf.expanded) for (const n of M.neighbors(pf.sector)) out[`expand:${n}`] = { lvl: 0, g: M.EXPAND_BOOST, once: -Math.round(E * M.EXPAND_COST) };
    // Prognose: der Konsens (E) enthält die bisherige Prognose (pf.guideB); angekündigt wird wahre Erwartung × (1 + neue Prognose)
    const trueE = E / (1 + (pf.guideB ?? 0));
    for (const id of Object.keys(M.GUIDE)) { const op = trueE * (1 + M.biasOf(id, pf.trust)); out[`guidance:${id}`] = { op: Math.round(op), eps: r4(op / shares) }; }
    if (pf.status === 'listed') {
      for (const p of M.PAYOUTS) out[`payout:${p}`] = { div: Math.round(E * p), g: Math.round(M.PAYOUT_BOOST * ((l.payout ?? 0) - p) * 10000) / 10000 };
      let bbK = 0;
      try { bbK = this.#buybackK(pf, s); } catch { bbK = 0; }
      out['capital:rueckkauf'] = { k: bbK, cost: Math.round(s.shares * bbK * s.last * 1.02) };
      { const x = M.capIncreaseFx(M.CI_K, { shares: s.shares, price: s.last }); out['capital:kapitalerhoehung'] = { k: x.k, proceeds: x.proceeds, dil: x.dil, plain: x.plain }; }
    }
    return { E: Math.round(E), trueE: Math.round(trueE), shares, fx: out };
  }

  /** Prognose-Anteil des Abstands Konsens zur wahren Erwartung setzen (pf.guideB); Ad-hoc und Insider bleiben erhalten */
  #setBias(pf, f, nb) {
    const ob = pf.guideB ?? f.gbias ?? 0;
    f.consensus = Math.max(0.01, (f.consensus * (1 + nb)) / (1 + ob));
    f.gbias = ((1 + (f.gbias ?? 0)) * (1 + nb)) / (1 + ob) - 1;
    if (Math.abs(f.gbias) < 1e-9) f.gbias = 0;
    pf.guideB = nb;
  }

  /** Verschuldungsziel setzen; die Hälfte des Wegs geht die Firma sofort (Kredit aufnehmen bzw. tilgen) */
  #setDebt(s, levT) {
    const b = s.fund?.bs;
    if (!b || b.bank) return;
    // Hauptbuch (Stufe 2): echte Kreditaufnahme mit Investition bzw. Anlagenverkauf und Tilgung (firmacc.js)
    if (this.accLedger(s)) { b.levT = levT; ACC.onLever(this, this.get(s.firm), s, levT); return; }
    b.levT = levT;
    const e = Math.max(0, (b.ebitdaQ ?? []).reduce((a, x) => a + x, 0));
    b.nd += (levT * e - b.nd) * 0.5;
    b.cash = Math.max(b.cashK * e, -b.nd + 0.05 * e, 0);
    b.debt = Math.max(0, b.nd + b.cash);
  }

  /** Rückkauf-Umfang: höchstens 3 % je Quartal und was die Bilanz trägt; Gründergruppe danach höchstens 75 % */
  #buybackK(pf, s) {
    let k = Math.min(M.BUYBACK_MAX, this.g.credit.payoutCapacity(s));
    if (!(k >= 0.005)) throw new Error('Die Bilanz gibt derzeit keinen Rückkauf her (zu wenig Gewinn oder zu viele Schulden)');
    const cap = (this.cfg.firmMaxStakePct ?? 75) / 100;
    const grp = this.groupShares(pf);
    const kMax = 1 - grp / (cap * s.shares);
    k = Math.min(k, kMax);
    if (!(k >= 0.005)) throw new Error(`Nach dem Rückkauf hielte die Gründergruppe mehr als ${Math.round(cap * 100)} % – zuerst Anteile abgeben`);
    return r2(k * 1000) / 1000;
  }
  #buyback(pf, s, k) {
    const prem = 1.02;
    const acc = (1 - k * prem) / (1 - k);
    const cost = s.shares * k * s.last * prem;
    I.freezeQuarters(s);
    s.shares = Math.round(s.shares * (1 - k));
    s.fund.consensus = r4(s.fund.consensus * acc);
    this.g.credit.onBuyback(s, cost);
    I.cashNote(pf, 'rueckkauf', -cost);
  }
  #capitalIncrease(pf, s, k = M.CI_K) {
    const d = 1 - M.CI_DISC;
    const dil = M.capIncreaseFx(k).factor;   // dieselbe Formel wie die Anzeige
    const proceeds = s.shares * k * s.last * d;
    I.freezeQuarters(s);
    s.shares = Math.round(s.shares * (1 + k));
    s.fund.consensus = r4(s.fund.consensus * dil);
    this.g.credit.onCapitalIncrease(s, proceeds);
    I.cashNote(pf, 'kapital', proceeds);
  }

  /** Note einer Schattenaktie still neu bestimmen (keine Meldung, kein Markt) */
  #rateShadow(s) {
    const c = s.fund.cr;
    const v = 0.5 * scoreNotch(s, s.fund) + 0.5 * (c.val ?? c.n);
    c.val = v;
    const n = clamp(Math.round(v), c.n - 2, c.n + 2);
    if (n !== c.n) { c.hist = [{ day: this.g.day, from: RATINGS[c.n], to: RATINGS[n], reason: 'Quartalszahlen' }, ...(c.hist ?? [])].slice(0, 20); c.n = Math.min(N_C, n); }
    sizeRatchet(s);
    c.outlook = v < c.n - 0.25 ? 'positiv' : v > c.n + 0.25 ? 'negativ' : 'stabil';
  }

  // ================================================================ Quartalszahlen
  /** Gemeinsamer Teil nach jedem Quartalsbericht (Startup und notiert): Wachstum, Forschung, Prognose, Glaubwürdigkeit */
  #afterReport(pf, s, q) {
    const f = s.fund;
    I.reportStart(pf, s, q);   // Gewinnbrücke: Gewinnniveau bis hierher gehört zu diesem Quartal
    if (ACC.plan4Of(this, pf, s)) s.employees = Z.staffOf(this, pf, s) ?? s.employees;   // eine Kopfzahl (Porträt, Karte, Ansicht)
    pf.reports++;
    pf.lastReportDay = this.g.day;
    // vorübergehende Kosten des Quartals laufen aus
    if (pf.tmpF && pf.tmpF !== 1) { const E0 = ACC.expEOf(s); f.consensus = Math.max(0.01, f.consensus / pf.tmpF); ACC.onBoard(this, pf, s, { umbau: E0 * (1 / pf.tmpF - 1) }); pf.tmpF = 1; }
    // Forschung: fällige Ergebnisse bestimmen den Forschungserfolg, neue Projekte starten
    const due = pf.pipe.filter((x) => x.due <= pf.reports);
    pf.pipe = pf.pipe.filter((x) => x.due > pf.reports);
    for (const x of due) pf.rd = Math.round((0.6 * pf.rd + 0.4 * x.s) * 1000) / 1000;
    if (pf.levers.invest !== 'gewinn') { const r = M.drawResearch(); pf.pipe.push({ due: pf.reports + r.due, s: Math.round(r.s * 1000) / 1000 }); }
    // Wachstum: Grundpfad läuft wie bei allen Firmen zurück, dazu der Aufschlag der Hebel
    pf.gBase = pf.gBase - 0.1 * (pf.gBase - M.G_STAR);
    M.fadeLb(pf);
    f.g = this.#growth(pf, pf.levers);
    // Glaubwürdigkeit und Prognose (nur nach dem Börsengang)
    let cred = null;
    if (pf.status === 'listed') {
      cred = M.updateCredibility({ trust: pf.trust, credLog: pf.credLog }, pf.levers.guidance, q);
      pf.trust = cred.trust; pf.credLog = cred.credLog; f.credLog = cred.credLog;
      if (cred.missed) pf.misses = (pf.misses ?? 0) + 1;
      f.gbias = 0; pf.guideB = 0; pf.qAdj = 1;
      this.#setBias(pf, f, M.biasOf(pf.levers.guidance, pf.trust));
      pf.rep = clamp((pf.rep ?? 60) + 3, 0, 100);      // Ansehen erholt sich langsam
    }
    // Expansion: Ergebnis zeigt sich zwei Quartale später als Überraschung in den Zahlen (nur die wahre Erwartung ändert sich)
    if (pf.expandDue && pf.reports >= pf.expandDue) {
      const x = pf.expandX ?? 0;
      f.gbias = (1 + (f.gbias ?? 0)) / (1 + x) - 1;
      pf.expandDue = null;
    }
    // Schritt C: Projekte, Krisenfolgen, Personal, Energie, Marke, Förderung, Staatsaufträge, Lieferverträge
    try { C.quarter(this, pf, s); } catch (e) { console.warn('[firma/betrieb]', pf.id, e.message); }
    try { NET.quarter(this, pf, s, q); } catch (e) { console.warn('[firma/netz]', pf.id, e.message); }   // Umsatz aus Lieferungen (vor dem Ablauf der Verträge)
    try { X.quarter(this, pf, s); } catch (e) { console.warn('[firma/markt]', pf.id, e.message); }
    // Tiefe: Produkte, Schlüsselpersonen, Marktanteil, Meilensteine, Synergien aus Zukäufen (firmdepth.js, firmbuy.js)
    try { D.quarter(this, pf, s); BUY.quarter(this, pf, s); } catch (e) { console.warn('[firma/tiefe]', pf.id, e.message); }
    try { SC.quarter(this, pf, s); } catch (e) { console.warn('[firma/lieferkette]', pf.id, e.message); }   // Abweichungsrechnung, Einmalanteile
    EXT.quarter(this, pf, s);   // [Paket Strategie] Tarifrunde, Ausland, Töchter, Verantwortungs-Rating (fängt Fehler selbst)
    try { G.arQuarter(this, pf, s); } catch (e) { console.warn('[firma/aufsichtsrat]', pf.id, e.message); }   // Paket 5: Vergütung des Aufsichtsrats
    GR.quarter(this, pf, s);   // Langzeitprojekte und Firmenstufe (fängt Fehler selbst)
    try { I.reportEnd(this, pf, s, q); } catch (e) { console.warn('[firma/info]', pf.id, e.message); }
    try { DL.close(this, pf, s, q); } catch (e) { console.warn('[firma/tageszahlen]', pf.id, e.message); }   // Tage des Quartals an die berichteten Zahlen anpassen
    try { P.reportEnd(this, pf, s, q, cred); } catch (e) { console.warn('[firma/note]', pf.id, e.message); }   // Quartalsnote, Glaubwürdigkeit
    try { AN.quarter(this, pf, s); RK.quarter(this, pf, s); } catch (e) { console.warn('[firma/risiko]', pf.id, e.message); }   // Folgen der Anlässe, Zinsen, Kreditauflagen
    P1.quarter(this, pf, s, q);   // Paket 1: Patente, Großkunden, Telefonkonferenz, Bewertungsabschlag
    try { TXT.quarter(this, pf, s, q); } catch (e) { console.warn('[firma/texte]', pf.id, e.message); }   // Paket 4: Firmentexte (ohne Spielwirkung)
    return cred;
  }

  /** notierte Spielerfirma: aus economy.#runFundamentals nach den Quartalszahlen (innerhalb der Neubewertung) */
  onEarnings(s, ev) {
    const pf = this.bySymbol(s.symbol);
    if (!pf || pf.status !== 'listed') return;
    const q = ev.quarter;
    try { G.onReport(this, pf, s, q); } catch (e) { console.warn('[firma/adhoc]', e.message); }
    this.inRep = pf.symbol;
    let cred;
    try { cred = this.#afterReport(pf, s, q); } finally { this.inRep = null; }
    try { G.coverage(this, pf, s); } catch (e) { console.warn('[firma/analysten]', e.message); }
    try { P1.coverage(this, pf, s); } catch (e) { console.warn('[firma/paket1]', e.message); }   // Paket 1: Klumpenrisiko, Streuung
    if (cred?.missed) {
      const title = `${pf.name} verfehlt die eigene optimistische Prognose – Analysten senken das Vertrauen in den Vorstand`;
      this.g.addNews({ id: `firmc-${pf.id}-${this.g.day}`, title, source: 'Börsenzeitung', real: false, sentiment: -0.3, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
      this.g.chronicle?.add?.(pf.symbol, { kind: 'warning', title: 'Prognose verfehlt: Glaubwürdigkeit sinkt' });
    }
    this.#notifyHolders(pf, `Quartalszahlen ${q.label}: ${pf.name}`, `Gewinn je Aktie bereinigt ${fmtEps(q.eps)} € (Konsens ${fmtEps(q.est)} €)${Number.isFinite(q.epsRep) ? `, berichtet ${fmtEps(q.epsRep)} €` : ''}.${this.#gradeTxt(pf)} Die Vorstandssitzung für das neue Quartal ist offen${this.g.day >= (pf.lockUntil ?? Infinity) ? `; das Handelsfenster für Eigengeschäfte öffnet am nächsten Handelstag (${this.cfg.firmWindowDays ?? 5} Tage, bis zur Vorstandssitzung)` : ''}.`);
    this.#dirty();
  }

  /** Dividende an die Gründerbeteiligungen (im Maßstab der Beteiligung, mit Abgeltungsteuer wie im Depot) */
  onDividend(s, amount, { special = false } = {}) {
    const g = this.g;
    const pf = this.bySymbol(s.symbol);
    if (!pf || !(amount > 0)) return;
    ACC.onExDiv(this, pf);   // Schattenbuchhaltung: erklärte Dividende aus der Kasse zahlen
    // Rangliste: Ausschüttung je Ausgabeaktie (Splits herausgerechnet)
    pf.dpsCum = r2((pf.dpsCum ?? 0) + amount * ((s.splitF ?? 1) / (pf.splitF0 ?? s.splitF ?? 1)));
    if (!pf.dividends) for (const pid of Object.keys(pf.holders)) { const p = g.players.get(pid); if (p && !p.rival) g.achievements?.onEvent?.(p, 'firmDividend', { symbol: pf.symbol, special }); }
    for (const [pid, h] of Object.entries(pf.holders)) {
      const p = g.players.get(pid);
      if (!p || !(h.shares > 0)) continue;
      const pay = Math.round(((h.shares * amount) / pf.scale) * 100) / 100;
      if (!(pay > 0)) continue;
      p.cash += pay;
      g.recordFill({ ts: g.clock.now(), owner: pid, account: pid, symbol: s.symbol, side: 'div', qty: 0, price: amount, fee: 0, realized: pay, kind: 'dividend', firm: true });
      g.markDirty(p);
      h.divs = r2((h.divs ?? 0) + pay);
      g.notify(pid, { kind: 'firm', title: `${special ? 'Sonderdividende' : 'Dividende'} ${pf.name}: ${fmt(pay)} €`, text: `Deine Gründerbeteiligung erhält ${fmt(pay)} € (${fmt(amount)} € je Aktie im Maßstab 1 : ${pf.scale.toLocaleString('de-DE')}).`, action: { view: 'gruender' } });
    }
    pf.dividends = (pf.dividends ?? 0) + 1;
    this.#dirty();
  }

  // ================================================================ Takt
  /** Startprodukte und Lieferkette sofort einrichten, nicht erst zur nächsten Vorbörse (sonst bleiben Produkte und
   *  Einkauf übers Wochenende leer): beim Öffnen der Firma. Bucht nichts, legt nur an, was der Tageslauf auch anlegt. */
  setupNow(pf) {
    if (!pf || pf.status === 'closed' || pf.status === 'ipo' || !C.on(this)) return;
    try {
      if (!pf.startFill && D.fillStarters(this, pf, this.stockOf(pf)).length) this.#dirty();
      const st = SC.stage(this), s = this.stockOf(pf);
      if (st < 1 || !s?.fund) return;
      const had = !!pf.sc?.sup, hadLog = !!pf.sc?.lplan, hadSales = !!pf.sc?.sales;
      SC.ensureSup(this, pf, s);
      if (st >= 2) SCL.ensureLog(this, pf, s);
      if (st >= 3) SLS.ensureSales(this, pf, s);
      if (had !== !!pf.sc?.sup || hadLog !== !!pf.sc?.lplan || hadSales !== !!pf.sc?.sales) this.#dirty();
    } catch (e) { console.warn('[firma/einrichten]', pf.id, e.message); }
  }

  /** Vorbörse eines neuen Handelstags (nach economy.newDay): Startups rechnen, notierte Firmen prüfen */
  newDay() {
    const g = this.g;
    if (this.seasonCount.season !== g.season.n) this.seasonCount = { season: g.season.n, n: 0 };
    ACC.ensureAll(this);   // Buchhaltung ab Stufe 1: noch nicht eröffnete Firmen einrichten und eröffnen
    try { MV.dayNoise(this); } catch (e) { console.warn('[firma/wert]', e.message); }   // Paket D: Schwankung nicht notierter Firmen
    for (const pf of this.active()) {
      if (pf.lockFix) {
        delete pf.lockFix;
        this.#notifyHolders(pf, `Haltefrist verkürzt: ${pf.name}`, `Die Haltefrist dauert jetzt wie zugesagt eine Saison (${this.lockDays()} Handelstage ab dem Börsengang). ${g.day < pf.lockUntil ? `Sie endet an Handelstag ${pf.lockUntil}` : 'Sie ist damit abgelaufen'}; Eigengeschäfte sind danach im Handelsfenster nach den Quartalszahlen möglich.`);
      }
      try {
        if (pf.status === 'startup' || pf.status === 'ipo') this.#startupDay(pf);
        else if (pf.status === 'listed') this.#listedDay(pf);
        if (pf.status !== 'closed') DL.day(this, pf);   // Tageszahlen: Eintrag für heute (nach den Quartalszahlen, vor den Buchungen des Tages)
        if (pf.status !== 'closed') C.day(this, pf);
        if (pf.status !== 'closed') I.day(this, pf);   // Fristen melden, Zwischenstand
        if (pf.status !== 'closed') EXT.day(this, pf);   // [Paket Strategie]
        if (pf.status !== 'closed') AN.day(this, pf);   // Vorstandsanlass: Frist, neuer Anlass
        if (!pf.startFill) { try { D.fillStarters(this, pf, this.stockOf(pf)); } catch (e) { console.warn('[firma/start]', e.message); } }   // ältere Firmen: einmalig Startprodukte
        if (pf.status !== 'closed') SC.day(this, pf);   // Lieferkette: fällige Entscheidungen (Autopilot)
      } catch (e) { console.warn('[firma]', pf.id, e.message); }
      // Einladungen verfallen nach einem Quartal
      const before = pf.invites.length;
      pf.invites = pf.invites.filter((x) => g.day - x.day <= this.cfg.quarterDays);
      if (pf.invites.length !== before) this.#dirty();
    }
    // Rivalen als Gründer (firmbot.js): gelegentlich gründen, täglich nach ihrer Strategie führen
    try { B.rivalDay(this); } catch (e) { console.warn('[firma/rivale]', e.message); }
    // Schritt C: Anleihen, Aufsichtsrat, Ausschreibungen
    try { X.dayAll(this); } catch (e) { console.warn('[firma/markt]', e.message); }
    try { D.dayAll(this); BUY.dayAll(this); } catch (e) { console.warn('[firma/tiefe]', e.message); }
    try { SC.dayAll(this); } catch (e) { console.warn('[firma/lieferkette]', e.message); }   // Wochenzusammenfassung
    P1.dayAll(this);   // Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz
    for (const pf of this.list) { try { TXT.day(this, pf); } catch (e) { console.warn('[firma/texte]', pf.id, e.message); } }   // Paket 4: Personal, Tarif, Liquidität
    EXT.dayAll(this);   // [Paket Strategie] Wechselkurse, Zölle, Grünfonds
    try { this.league.newDay(); } catch (e) { console.warn('[firma/liga]', e.message); }   // Vorkaufsvorsprung: Fristen (firmleague.js)
    GR.dayAll(this);   // Saisonthema: Ankündigung, Branchenstimmung (fängt Fehler selbst)
    try { LEG.dayAll(this); } catch (e) { console.warn('[firma/vermaechtnis]', e.message); }   // [Vermächtnis] Raten, Zinsvorteil
    try { NET.dayAll(this); } catch (e) { console.warn('[firma/netz]', e.message); }   // Lieferketten-Aufschlag, Mentoring
    try { RK.dayAll(this); } catch (e) { console.warn('[firma/risiko]', e.message); }   // Preisschocks, Frist des Bankgesprächs
    for (const pf of this.active()) {
      ACC.daily3(this, pf);   // Buchhaltung Stufe 3: Plan-GuV auf den Konsens des Tages abgleichen (fängt Fehler selbst); Stufe 4: Tag buchen
      if (pf.acc?.p4?.today) { try { DL.fromLedger(this, pf); } catch (e) { console.warn('[firma/tageszahlen]', pf.id, e.message); } }
    }
    this.pushRev();
  }
  /** Gründergruppen benachrichtigen: „Meine Firma“ hat sich geändert (die Oberfläche lädt dann neu statt im Takt zu fragen) */
  pushRev() {
    const g = this.g;
    if (typeof g.sendTo !== 'function') return;
    for (const pf of this.active()) for (const pid of Object.keys(pf.holders)) { try { g.sendTo(pid, { type: 'firmRev', day: g.day }); } catch { /* offline */ } }
  }
  /**
   * Hauptversammlung einer Spielerfirma mit Vorlauf (agm.js fragt vor der Einladung): Beim ersten Mal in der Saison wird
   * ein Termin angesetzt – frühestens ein Quartal nach der Erstnotiz und mit einem Drittel Quartal Vorlauf. Bis dahin
   * kann der Vorstand Anträge stellen oder früher einberufen. Andere Aktien: immer bereit.
   */
  agmReady(s) {
    const pf = s?.firm ? this.bySymbol(s.symbol) : null;
    if (!pf || pf.status !== 'listed') return true;
    // Paket 5: einmal je Geschäftsjahr (vier Quartalsberichte), nicht mehr in jeder Saison
    if (this.cfg.firmAgmYearly !== false && pf.agmFy === fyOf(pf)) return false;
    const g = this.g, qd = Math.max(3, this.cfg.quarterDays ?? 21);
    // Angekündigter Termin über das Saisonende hinaus (oder noch offen): Er gilt weiter, solange die Versammlung nicht getagt hat
    const held = g.agm?.state?.held;
    if (held && Number.isFinite(pf.agmDue) && pf.agmDueSeason === g.season.n - 1 && held[pf.symbol] !== pf.agmDueSeason) pf.agmDueSeason = g.season.n;
    if (pf.agmDueSeason !== g.season.n || !Number.isFinite(pf.agmDue)) {
      pf.agmDue = Math.max(g.day + Math.max(3, Math.round(qd / 3)), (pf.ipoDay ?? 0) + qd);
      pf.agmDueSeason = g.season.n;
      this.#notifyHolders(pf, `Hauptversammlung ${pf.name} angesetzt`, `Termin: Handelstag ${pf.agmDue}. Bis dahin kann der Vorstand unter „Vorstand & Aufsicht“, Reiter „Sitzung & Hauptversammlung“, Anträge stellen (Sonderdividende, Kapitalerhöhung, Split, Vergütung) oder die Versammlung früher einberufen.`);
      this.#dirty();
    }
    return g.day >= pf.agmDue;
  }
  /** Hat eine börsennotierte Spielerfirma ihren angekündigten Termin erreicht? (nach agmReady; agm.js beruft sie dann ohne Auslosung ein) */
  agmIsDue(s) {
    const pf = s?.firm ? this.bySymbol(s.symbol) : null;
    return !!pf && pf.status === 'listed' && Number.isFinite(pf.agmDue) && this.g.day >= pf.agmDue;
  }

  #startupDay(pf) {
    const g = this.g;
    const s = this.sh.get(pf.id) ?? this.#makeShadow(pf);
    for (const ev of dailyFundamentals(s, g.day, g.macro, this.cfg.quarterDays, this.cfg.fundIdioSd)) {
      if (ev.kind !== 'earnings') continue;
      const q = ev.quarter;
      g.credit.onEarnings(s, ev, g.econ.ctx());
      this.#afterReport(pf, s, q);
      this.#rateShadow(s);
      g.credit.recordQuarter(s, q);
      s.employees = this.#staffNow(pf, s);
      s.last = s.prevClose = s.close = Math.max(0.01, finiteOr(s.fund.bs.eq / s.shares, s.last));
      this.#notifyHolders(pf, `Quartalszahlen ${q.label}: ${pf.name}`, `Umsatz laut Bericht ${q.revenue ?? '–'} Mio. €, ${Number.isFinite(q.ni) ? `Quartalsergebnis ${mio(q.ni)} (bereinigt ${mio(q.eps * s.shares)})` : `bereinigtes Ergebnis ${mio(q.eps * s.shares)}`}. Bonität ${RATINGS[s.fund.cr.n]}.${this.#gradeTxt(pf)} Die Vorstandssitzung für das neue Quartal ist offen.`);
      // Insolvenz vor dem Börsengang: akute Not (CCC und schlechter) mit der Ausfallwahrscheinlichkeit der Note
      if (s.fund.cr.n >= N_CCC && Math.random() < defaultProbQ(s.fund.cr.n) * (this.cfg.creditDefaultScale ?? 1)) { this.#close(pf, 'insolvenz'); return; }
      if (s.fund.bs.eq <= 0) { this.#close(pf, 'insolvenz'); return; }
      this.#dirty();
    }
  }

  #listedDay(pf) {
    const g = this.g;
    const s = g.stocks.get(pf.symbol);
    if (!s) return;
    if (s.delisted) { this.#close(pf, DELIST_END[s.delisted.reason] ?? 'delisted'); return; }
    // Insolvenz bei Note C: Abwicklung über credit.js (Anleihen, Börsenrückzug, Friedhof)
    if ((s.fund?.cr?.n ?? 0) >= N_C && this.cfg.firmInsolvency !== false) {
      g.credit?.default(s, null, { liquidate: true, why: `Note ${RATINGS[N_C]}: Die ${pf.name} kann ihre Schulden nicht mehr bedienen` });
      if (s.delisted) { this.#close(pf, 'insolvenz'); return; }
    }
    G.insiderDay(this, pf, s);
    // Erfolg „Aufstieg in den WIBO-Mid“ (oder höher)
    if (!pf.midDone && ['mid', 'large'].includes(g.indices?.segOf?.(pf.symbol))) {
      pf.midDone = g.day;
      for (const pid of Object.keys(pf.holders)) { const p = g.players.get(pid); if (p && !p.rival) g.achievements?.onEvent?.(p, 'firmMid', { symbol: pf.symbol }); }
      g.chronicle?.add?.(pf.symbol, { kind: 'founder', title: 'Aufstieg in den WIBO-Mid', text: `Die Gründerfirma von ${pf.ownerName} gehört jetzt zu den mittelgroßen Werten.` });
      this.#dirty();
    }
    // Aktiensplit (splits.js): Anteile im Gründerregister im selben Verhältnis anpassen
    const F = s.splitF ?? 1;
    if (pf.splitF && Math.abs(F / pf.splitF - 1) > 1e-9) {
      const r = F / pf.splitF;
      for (const h of Object.values(pf.holders)) h.shares = Math.round(h.shares * r);
      pf.splitF = F;
      this.#dirty();
    }
  }

  /** Saisonwechsel: Beteiligungswert zum Saisonstart merken (die Rangliste zählt danach nur die Veränderung) */
  onSeason() {
    // Ruhmeshalle: Rangliste der abgelaufenen Saison (endSeason hat die Nummer schon weitergezählt)
    try { G.seasonFame(this, this.g.season.n - 1); } catch (e) { console.warn('[firma/ruhm]', e.message); }
    // Unternehmer-Liga: Punkte der abgelaufenen Saison (Rangliste und Gründer vor der Übergabe und vor rebase; firmleague.js)
    try { this.league.seasonEnd(this.g.season.n - 1); } catch (e) { console.warn('[firma/liga]', e.message); }
    GR.onSeason(this);   // Saisonthema, Langzeitprojekte in Betrieb, Stufen, WIBO-10-Überprüfung – vor dem Neusetzen der Basis
    try { LEG.onSeason(this, this.g.season.n - 1); } catch (e) { console.warn('[firma/vermaechtnis]', e.message); }   // [Vermächtnis] Chronik, Übergabe, Gründerdividende
    try { NET.onSeason(this, this.g.season.n - 1); } catch (e) { console.warn('[firma/netz]', e.message); }   // Wirtschaftsrat aus derselben Rangliste
    // Vorkaufsvorsprünge freischalten – nach einer Übergabe (Vermächtnis) geht die Warnung an den neuen Vorstand
    try { this.league.activate(); } catch (e) { console.warn('[firma/liga]', e.message); }
    this.rebase();
  }
  /** Saisonstand neu setzen (Saisonwechsel, Neuaufsetzen der Börse): die Rangliste zählt ab jetzt nur die Veränderung */
  rebase() {
    const n = this.g.season.n;
    for (const pf of this.active()) for (const pid of Object.keys(pf.holders)) {
      const h = pf.holders[pid];
      h.base = Math.round(this.stakeValue(pf, pid) * 100) / 100;
      h.baseSeason = n;
    }
    // beendete Beteiligungen der alten Saison zählen nicht mehr (die Depots starten neu)
    for (const p of this.g.players.values()) if (p.firmBase) { delete p.firmBase; this.g.markDirty(p); }
    // Unternehmer-Rangliste: Gesamtrendite ab jetzt (Saisonwertung wie die Depots, firmgov.tsrOf)
    for (const pf of this.active()) G.tsrMark(pf, this.stockOf(pf), n);
    if (this.seasonCount.season !== n) this.seasonCount = { season: n, n: 0 };
    this.#dirty();
  }

  // ================================================================ Börsengang
  /** Voraussetzungen für den Börsengang (leere Liste = erfüllt) */
  ipoCheck(pf) {
    const cfg = this.cfg, g = this.g, why = [];
    const s = this.sh.get(pf.id);
    if (pf.status !== 'startup' || !s) return ['Nur eine nicht notierte Firma kann an die Börse gehen'];
    const minQ = cfg.firmIpoMinQuarters ?? 2;
    if (pf.reports < minQ) why.push(`Mindestens ${minQ === 1 ? 'ein Quartal' : `${minQ} Quartale`} mit Zahlen (bisher ${pf.reports})`);
    const lastRev = s.fund.quarters.at(-1)?.revenue ?? 0;
    const minRev = cfg.firmIpoMinRevenue ?? 2;
    if (lastRev < minRev) why.push(`Mindestumsatz ${minRev} Mio. € im letzten Quartal (bisher ${lastRev} Mio. €)`);
    if ((s.fund.quarters.at(-1)?.eps ?? 0) <= 0) why.push('Das letzte Quartal muss mit Gewinn abschließen');
    if (s.fund.cr.n >= N_CCC) why.push('Bonität zu schwach (CCC oder schlechter)');
    if (g.day < (pf.ipoCooldown ?? 0)) why.push(`Nach einem abgesagten Börsengang frühestens ab Handelstag ${pf.ipoCooldown}`);
    if (!cfg.ipoEnabled) why.push('Börsengänge sind derzeit abgeschaltet');
    if (pf.legacy?.sale?.status === 'vereinbart') why.push('Für die Firma ist eine Übergabe zum Saisonende vereinbart – Börsengang erst danach (oder die Übergabe zurückziehen)');
    return why;
  }

  /** Bewertung vor dem Börsengang: innerer Wert je Aktie (wie ihn der Markt sähe) und Buchwert */
  valuation(pf) {
    const s = this.sh.get(pf.id);
    if (!s) return null;
    const fv = this.g.econ.valueOf(s, this.g.econ.ctx());
    const bps = s.fund.bs.eq / s.shares;
    return { fv: r2(fv), bps: r2(bps), shares: s.shares, value: fv * s.shares, book: s.fund.bs.eq };
  }

  /** Börsengang beantragen: float = Streubesitz (25–50 %), payout = Dividendenquote danach */
  applyIpo(p, { float, payout } = {}) {
    const g = this.g;
    const pf = this.#mine(p, { founder: true });
    const why = this.ipoCheck(pf);
    if (why.length) throw new Error(why[0]);
    const fl = Number(float);
    if (!(fl >= 0.25 && fl <= 0.5)) throw new Error('Streubesitz: 25 bis 50 %');
    const po = Number(payout ?? 0);
    if (!M.PAYOUTS.includes(po)) throw new Error('Ungültige Dividendenquote');
    const s = this.sh.get(pf.id);
    const v = this.valuation(pf);
    const offered = Math.round((s.shares * fl) / (1 - fl));
    const mid = v.fv * rnd(0.88, 0.95);        // Abschlag für Neulinge, damit die Zeichnung gelingt
    const terms = {
      lo: r2(mid * 0.92), hi: r2(mid * 1.08), offered, preShares: s.shares, totalShares: s.shares + offered, fvPre: v.fv,
      fair: r2(v.fv * Math.exp(0.03 * (Math.random() * 2 - 1))), payout: po, float: fl,
    };
    pf.levers = { ...pf.levers, payout: po };
    const x = g.ipo.announceFirm(pf, s, terms);
    pf.status = 'ipo';
    pf.ipo = { id: x.id, day: g.day, float: fl, lo: x.lo, hi: x.hi, offered };
    pf.ipoTries = (pf.ipoTries ?? 0) + 1;
    this.#decision(pf, { kind: 'ipo', text: `Börsengang beantragt: ${pctTxt(fl, 0)} Streubesitz, Preisspanne ${fmt(x.lo)}–${fmt(x.hi)} €` });
    this.#notifyHolders(pf, `Börsengang der ${pf.name} angekündigt`, `Zeichnung bis Handelstag ${x.closeDay}, Preisspanne ${fmt(x.lo)}–${fmt(x.hi)} €. Gründer und Mitgründer dürfen nicht selbst zeichnen.`);
    this.#note(`${pf.name} beantragt den Börsengang (${pctTxt(fl, 0)} Streubesitz)`, pf.id);
    this.#dirty();
    return this.view(p);
  }

  /** Porträt einer Spielerfirma (story.js view): Produkte, Meilensteine und Beschäftigte nur aus dem Spielstand */
  storyFacts(sym) {
    const pf = this.list.find((x) => x.symbol === sym && x.status !== 'closed');
    if (!pf) return null;
    const s = this.stockOf(pf);
    const yr = pf.founded;
    const ms = [{ day: pf.foundedDay, text: `Gründung in ${pf.hq} durch ${pf.ownerName}` }];
    for (const x of pf.projDone ?? []) if (/erfolgreich/.test(x.how ?? '')) ms.push({ day: x.day, text: `Markteinführung: ${x.name}` });
    for (const m of R_MILES) if (pf.miles?.[m.id]) ms.push({ day: pf.miles[m.id].day, text: m.label });
    if (pf.ipoDay != null) ms.push({ day: pf.ipoDay, text: `Börsengang zu ${fmt(pf.ipoPrice ?? 0)} € je Aktie` });
    const seen = new Set();
    const milestones = ms.filter((m) => Number.isFinite(m.day) && !seen.has(m.text) && seen.add(m.text)).sort((a, b) => a.day - b.day).slice(-8).map((m) => ({ year: yr, day: m.day, text: m.text }));
    const products = (pf.products ?? []).map((x) => (x.desc ? `${x.name} – ${x.desc}` : x.name)).slice(0, 6);
    return { products, milestones, employees: Z.staffOf(this, pf, s) ?? 0 };
  }

  /** Prospekt-Zahlen (nur aus dem Spiel) für ipo.js / story.js */
  prospectusFacts(pf) {
    const s = this.sh.get(pf.id);
    if (!s) return null;
    const q = s.fund.quarters.slice(-4);
    return {
      quarters: q.map((x) => ({ label: x.label, revenue: x.revenue ?? null, profit: Math.round(this.quarterOp(pf, s, x) / 1e5) / 10 })),
      rating: RATINGS[s.fund.cr.n], equity: Math.round(s.fund.bs.eq / 1e6), cash: Math.round((s.fund.bs.cash ?? 0) / 1e6), debt: Math.round((s.fund.bs.debt ?? 0) / 1e6),
      founder: pf.ownerName, cofounders: Object.values(pf.holders).filter((h) => h.role === 'cofounder').map((h) => h.name),
      strategy: this.#leverText(pf.levers),
    };
  }

  /** Zeichnung: Gründer und Mitgründer zeichnen nicht beim eigenen Börsengang */
  checkSubscribe(p, x) {
    const pf = this.get(x.firm);
    if (pf?.holders[p.id]) throw new Error('Als Gründer oder Mitgründer zeichnest du nicht beim eigenen Börsengang');
  }

  /** Erlös des Börsengangs in die Firmenkasse; liefert die fertigen Unternehmenszahlen für die Erstnotiz */
  fundForListing(x) {
    const pf = this.get(x.firm);
    const s = pf && this.sh.get(pf.id);
    if (!s) return null;
    const proceeds = x.offered * x.price;
    const vpre = (x.fvPre ?? x.price) * s.shares;
    s.fund.consensus = r4(s.fund.consensus * ((vpre + proceeds) / vpre) * (s.shares / (s.shares + x.offered)));
    I.freezeQuarters(s);
    s.shares += x.offered;
    this.g.credit.onCapitalIncrease(s, proceeds);
    ACC.onIpo(this, pf, proceeds);   // Paket 6: Erlös bleibt Kasse (Reserve)
    I.cashNote(pf, 'ipo', proceeds);
    s.fund.divAccStart = this.g.day;
    pf.proceeds = proceeds;
    return s.fund;
  }

  /** Erstnotiz (ipo.js #list): die Schattenaktie wird zur notierten Aktie */
  onListed(x, s) {
    const g = this.g;
    const pf = this.get(x.firm);
    if (!pf) return;
    this.sh.delete(pf.id);
    pf.shadow = { def: pf.shadow.def };
    pf.status = 'listed';
    pf.ipoDay = g.day;
    pf.ipoPrice = x.price;
    pf.lockUntil = g.day + this.lockDays();
    pf.splitF = s.splitF ?? 1;
    pf.splitF0 = pf.splitF;
    pf.dpsCum = 0;
    pf.guideB = s.fund?.gbias ?? 0;
    pf.qAdj = 1;
    this.#applyListed(pf);
    s.vol = M.volOf(pf.shadow.def.baseVol ?? s.vol, pf.levers);
    s.fair = s.fv;              // fairer Wert = innerer Wert (kein verborgener Zufallsaufschlag)
    pf.boardReport = pf.reports;  // erste Vorstandssitzung als AG nach den nächsten Zahlen
    const grp = this.groupShares(pf) / s.shares;
    this.#decision(pf, { kind: 'listed', text: `Erstnotiz zu ${fmt(x.price)} € (${x.ratio.toFixed(1).replace('.', ',')}-fach gezeichnet), Erlös ${mio(pf.proceeds ?? 0)} für die Firmenkasse, Gründergruppe ${pctTxt(grp)}` });
    g.chronicle?.add?.(pf.symbol, { kind: 'founder', title: `Gründerfirma von ${pf.ownerName}`, text: `Gegründet an Handelstag ${pf.foundedDay}, Gründergruppe hält ${pctTxt(grp)}, Haltefrist bis Handelstag ${pf.lockUntil}` });
    this.#notifyHolders(pf, `${pf.name} ist an der Börse`, `Erstnotiz heute. Haltefrist für eure Anteile bis Handelstag ${pf.lockUntil}; danach Eigengeschäfte nur im Handelsfenster nach den Quartalszahlen.`);
    for (const pid of Object.keys(pf.holders)) { const p = g.players.get(pid); if (p && !p.rival) g.achievements?.onEvent?.(p, 'firmListed', { symbol: pf.symbol }); }   // Erfolg „Glockenläuten“
    this.#note(`${pf.name} notiert seit heute (Ausgabepreis ${fmt(x.price)} €)`, pf.id);
    try { NET.onListed(this, pf); } catch (e) { console.warn('[firma/netz]', e.message); }   // Börsengang eines Mentees
    try { AI.paper(this, pf, 'boersengang', { headline: `${pf.name} läutet die Glocke`, ausgabepreis: `${fmt(x.price)} €`, gruender: pf.ownerName }); } catch (e) { console.warn('[firma/ki]', e.message); }
    this.#dirty();
  }

  /** Börsengang abgesagt (zu wenig Nachfrage): zurück ins Startup, neuer Versuch nach einem Quartal */
  onIpoCancelled(x) {
    const pf = this.get(x.firm);
    if (!pf) return;
    pf.status = 'startup';
    pf.ipoCooldown = this.g.day + this.cfg.quarterDays;
    pf.ipo = null;
    this.#decision(pf, { kind: 'ipo', text: `Börsengang abgesagt – zu wenig Nachfrage (${Math.round((x.ratio ?? 0) * 100)} % gezeichnet)` });
    this.#notifyHolders(pf, `Börsengang der ${pf.name} abgesagt`, `Zu wenig Nachfrage. Ein neuer Versuch ist ab Handelstag ${pf.ipoCooldown} möglich.`);
    this.#dirty();
  }

  // ================================================================ Eigengeschäfte (Directors' Dealings)
  #windowOpen(pf) { return !this.windowWhy(pf); }
  /** Warum gerade kein Eigengeschäft möglich ist (null = möglich) */
  windowWhy(pf) {
    const g = this.g;
    if (pf.status !== 'listed') return 'Eigengeschäfte erst nach dem Börsengang';
    if (g.day < (pf.lockUntil ?? Infinity)) return `Haltefrist (Lock-up) bis Handelstag ${pf.lockUntil}`;
    if (pf.lastReportDay <= (pf.ipoDay ?? 0) || pf.reports === 0) return 'Erst nach den ersten Quartalszahlen als AG';
    if (pf.boardReport === pf.reports) return 'Der Vorstand hat in diesem Quartal schon entschieden – Handelssperre bis nach den nächsten Zahlen';
    // erst wenn der Markt die Zahlen einen Handelstag lang verarbeitet hat (kein Handel zum Kurs von vor den Zahlen)
    if (g.day <= pf.lastReportDay) return 'Das Handelsfenster öffnet am Handelstag nach den Quartalszahlen';
    if (g.day - pf.lastReportDay > (this.cfg.firmWindowDays ?? 5)) return `Handelsfenster geschlossen (nur ${this.cfg.firmWindowDays ?? 5} Handelstage nach den Quartalszahlen)`;
    // Schritt B: Insiderinformationen sperren, bis sie gemeldet sind; am Tag einer Ad-hoc-Meldung kein Eigengeschäft
    if (G.insidePending(pf).length) return 'Unveröffentlichte Insiderinformation – erst per Ad-hoc-Meldung veröffentlichen';
    if (pf.adhocDay === g.day) return 'Heute wurde eine Ad-hoc-Meldung veröffentlicht – Eigengeschäfte frühestens am nächsten Handelstag';
    if (pf.preDay != null) return 'Das Quartal steht fest (Hochrechnung liegt dem Vorstand vor) – Handelssperre bis zu den Zahlen';
    return null;
  }

  /** Eigengeschäft: Anteile aus dem Gründerregister verkaufen (side 'sell') oder zukaufen ('buy') */
  deal(p, { side, qty } = {}) {
    const g = this.g, cfg = this.cfg;
    const pf = this.firmOf(p.id);
    if (!pf) throw new Error('Du hast keine Firma');
    const why = this.windowWhy(pf);
    if (why) throw new Error(why);
    if (!['buy', 'sell'].includes(side)) throw new Error('Ungültige Seite');
    const s = g.stocks.get(pf.symbol);
    const h = pf.holders[p.id];
    qty = Math.floor(Number(qty));
    if (!(qty >= 1)) throw new Error('Ungültige Stückzahl');
    const used = (pf.dealt?.report === pf.reports ? pf.dealt.by?.[p.id] ?? 0 : 0);
    const maxQ = Math.floor(((cfg.firmDealMaxPct ?? 2) / 100) * s.shares) - used;
    if (qty > maxQ) throw new Error(`Höchstens ${Math.max(0, maxQ).toLocaleString('de-DE')} Stück in diesem Handelsfenster (${cfg.firmDealMaxPct ?? 2} % des Grundkapitals)`);
    const px = r2(s.last * (side === 'sell' ? 1 - DEAL_DISC : 1 + DEAL_DISC));
    const value = Math.round(((qty * px) / pf.scale) * 100) / 100;
    const fee = Math.round(value * (cfg.feeRate ?? 0) * 100) / 100;
    let realized = 0;
    if (side === 'sell') {
      if (qty > h.shares) throw new Error(`Du hältst nur ${h.shares.toLocaleString('de-DE')} Aktien`);
      const costPart = (h.paid ?? 0) * (qty / h.shares);
      realized = value - costPart - fee;
      h.paid = Math.max(0, (h.paid ?? 0) - costPart);
      h.shares -= qty;
      p.cash += value - fee;
    } else {
      if (value + fee > g.freeCash(p) + 1e-6) throw new Error('Nicht genug frei verfügbares Geld');
      const cap = (cfg.firmMaxStakePct ?? 75) / 100;
      if ((this.groupShares(pf) + qty) / s.shares > cap + 1e-9) throw new Error(`Die Gründergruppe darf höchstens ${Math.round(cap * 100)} % halten`);
      h.shares += qty;
      h.paid = (h.paid ?? 0) + value + fee;
      p.cash -= value + fee;
    }
    p.fees = (p.fees ?? 0) + fee;
    g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: pf.symbol, side: side === 'sell' ? 'stakeSell' : 'stakeBuy', qty: 0, price: px, fee, realized: side === 'sell' ? realized : -fee, kind: 'firm', cash: side === 'sell' ? value - fee : -(value + fee) });
    g.markDirty(p);
    pf.dealt = pf.dealt?.report === pf.reports ? pf.dealt : { report: pf.reports, by: {} };
    pf.dealt.by[p.id] = used + qty;
    const role = ROLE[h.role] ?? 'Insider';
    const dd = { day: g.day, ts: Date.now(), pid: p.id, name: p.name, role, side, qty, price: px, volume: Math.round(qty * px) };
    pf.dd.unshift(dd);
    if (pf.dd.length > MAX_DD) pf.dd.length = MAX_DD;
    const title = `Eigengeschäft (Directors' Dealings): ${p.name} (${role}) ${side === 'sell' ? 'verkauft' : 'kauft'} ${qty.toLocaleString('de-DE')} Aktien der ${pf.name} zu ${fmt(px)} € (${mio(qty * px)})`;
    g.addNews({ id: `dd-${pf.id}-${Date.now()}`, title, source: 'Eigengeschäfte', real: false, sentiment: side === 'sell' ? -0.1 : 0.1, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'dealing', title: `${p.name} (${role}) ${side === 'sell' ? 'verkauft' : 'kauft'} ${qty.toLocaleString('de-DE')} Aktien`, text: `zu ${fmt(px)} €` });
    g.log('corporate', title, { symbol: pf.symbol });
    this.#reindex();
    this.#dirty();
    return this.view(p);
  }

  // ================================================================ Insiderregeln im Orderbuch
  /** exchange.place: Gründer und Mitgründer handeln die eigene Aktie nicht über das Orderbuch */
  checkOrder(p, s) {
    if (!p || !s?.firm) return;
    const pf = this.get(s.firm);
    if (pf && pf.status !== 'closed' && pf.holders[p.id]) {
      throw new Error('Insiderregel: Als Gründer oder Mitgründer handelst du die eigene Aktie nicht über das Orderbuch – Eigengeschäfte laufen über „Meine Firma“ im Handelsfenster nach den Quartalszahlen');
    }
  }

  // ================================================================ Ende
  /** Firma vor dem Börsengang auflösen: Buchwert abzüglich Abwicklungskosten an alle Inhaber */
  /** Kurzbeschreibung ändern (nur der Gründer; höchstens alle firmDescDays Handelstage, öffentlich im Beschlussverlauf) */
  editDesc(p, text) {
    const g = this.g;
    const pf = this.firmOf(p.id);
    if (!pf || pf.status === 'closed') throw new Error('Du führst keine Firma');
    if (pf.owner !== p.id) throw new Error('Die Beschreibung ändert der Gründer (Vorstand)');
    if (pf.status === 'ipo') throw new Error('Während der Zeichnung des Börsengangs bleibt die Beschreibung wie im Prospekt');
    const desc = checkFirmDesc(text);
    if (desc === pf.desc) throw new Error('Die Beschreibung ist unverändert');
    const every = Math.max(0, this.cfg.firmDescDays ?? 5);
    if (pf.descDay != null && g.day - pf.descDay < every) throw new Error(`Die Beschreibung lässt sich alle ${every} Handelstage ändern – wieder ab Handelstag ${pf.descDay + every}`);
    pf.desc = desc;
    pf.descDay = g.day;
    const s = this.stockOf(pf);
    if (s) s.desc = desc;
    // Firmengeschichte zur neuen Beschreibung: neue Vorlage sofort, KI-Fassung im Hintergrund (story.js)
    try { g.story?.rewrite?.(pf.symbol); } catch (e) {
      const st = g.story?.by?.[pf.symbol];
      if (st) { st.short = desc; g.story.saver?.mark?.(); }
      console.warn('[firma]', e.message);
    }
    this.#decision(pf, { kind: 'desc', text: `Neue Kurzbeschreibung: ${desc}` });
    g.metaDirty = true;
    return this.view(p);
  }

  dissolve(p, { confirm = false } = {}) {
    const pf = this.#mine(p, { founder: true });
    if (pf.status !== 'startup') throw new Error(pf.status === 'ipo' ? 'Während der Zeichnung nicht möglich' : 'Nach dem Börsengang geht das nur über den Rückzug von der Börse');
    if (!confirm) throw new Error('Bitte bestätigen: Die Firma wird aufgelöst, alle Inhaber erhalten den Auflösungswert (den kleineren aus Buchwert und Anteilswert) abzüglich 5 % Abwicklungskosten');
    this.#close(pf, 'aufgeloest');
    return this.view(p);
  }

  /**
   * Firma beenden. reason: aufgeloest | insolvenz | delisted | admin | uebernahme | fusion | rueckzug | neustart.
   * opts.pay: Auszahlung je Spieler (€) – sonst: vor dem Börsengang Auflösungswert (aufgelöst/Spielleitung abzüglich Kosten),
   * nach dem Börsengang Abfindungspreis der Börse (s.delisted.price) bzw. nichts bei Insolvenz.
   */
  #close(pf, reason, opts = {}) {
    const g = this.g;
    const s = this.stockOf(pf);
    P1.onClose(this, pf);   // Paket 1: Lizenzen anderer enden, Patentstreit erledigt
    LEG.onClose(this, pf, reason);   // [Vermächtnis] Chronik abschließen, Raten entfallen
    delete pf.daily;   // Tageszahlen: nur für laufende Firmen (hält den Spielstand klein)
    const listed = pf.status === 'listed';
    const payK = reason === 'aufgeloest' || (reason === 'admin' && !listed) ? 1 - DISSOLVE_COST : reason === 'insolvenz' ? 0 : 1;
    const what = END_TEXT[reason] ?? reason;
    let total = 0;
    for (const [pid, h] of Object.entries(pf.holders)) {
      const p = g.players.get(pid);
      let pay;
      if (opts.pay) pay = opts.pay[pid] ?? 0;
      else {
        const val = listed
          ? (h.shares * (s?.delisted?.price ?? s?.last ?? 0)) / pf.scale
          : (h.shares * (MV.closeTotal(this, pf, s) / Math.max(1, s?.shares ?? 1))) / pf.scale;
        pay = val * payK;
      }
      pay = Math.round(Math.max(0, pay) * 100) / 100;
      total += pay;
      if (p && pay > 0) {
        p.cash += pay;
        g.recordFill({ ts: g.clock.now(), owner: pid, account: pid, symbol: pf.symbol, side: 'payout', qty: 0, price: 0, fee: 0, realized: pay - (h.paid ?? 0), kind: 'firm', cash: pay });
        g.markDirty(p);
      }
      // Rangliste: die ausgezahlte bzw. verlorene Beteiligung fällt aus dem Depotwert (Saisonstand mitnehmen).
      // Neuaufsetzen: die Rückzahlung selbst zählt nicht als Gewinn (opts.neutral).
      if (p) {
        const base = (h.baseSeason === g.season.n ? h.base ?? 0 : 0) + (opts.neutral ? pay : 0);
        if (base) p.firmBase = { season: g.season.n, v: r2((p.firmBase?.season === g.season.n ? p.firmBase.v : 0) + base) };
      }
      if (p) g.notify(pid, { kind: 'firm', title: `${pf.name}: ${what}`, text: `${opts.why ? `${opts.why}. ` : ''}${pay > 0 ? `Dir wurden ${fmt(pay)} € gutgeschrieben.` : 'Die Beteiligung ist verloren.'}`, action: { view: 'gruender' } });
    }
    pf.status = 'closed';
    pf.ended = { day: g.day, reason, season: g.season.n, paid: r2(total), ...(opts.why ? { why: String(opts.why) } : {}) };
    pf.invites = [];
    pf.agmPlan = null;
    try { NET.onClose(this, pf, reason); } catch (e) { console.warn('[firma/netz]', e.message); }   // Lieferausfall begrenzt, Mentoring endet
    // Schritt C: Anleihegläubiger (Insolvenzverfahren), Partnerverträge, offene Krise und Absicherungen
    try { X.onClose(this, pf, reason); } catch (e) { console.warn('[firma/ende]', e.message); }
    try { D.onClose(this, pf); BUY.onClose(this, pf); SC.onClose(this, pf); } catch (e) { console.warn('[firma/ende]', e.message); }
    EXT.onClose(this, pf);   // [Paket Strategie] Grünfonds-Bestand verfällt
    pf.crisis = null; pf.hedges = []; pf.projects = [];
    if (this.sh.has(pf.id)) {
      // Startup: Kürzel, Logo und Geschichte werden frei
      this.sh.delete(pf.id);
      pf.shadow = { def: pf.shadow.def };
      g.marks?.release(pf.symbol, { immediate: true });
      g.story?.drop?.(pf.symbol);
    }
    if (listed && s) {
      // Übernahme: die Aktie bleibt als gewöhnliche Aktie im Handel (ohne Gründerregister)
      if (!s.delisted) delete s.firm;
      g.chronicle?.add?.(pf.symbol, { kind: 'founder', title: `Ende der Gründerfirma: ${what}`, text: `${pf.ownerName} und die Gründergruppe scheiden aus${total > 0 ? ` (Auszahlung ${fmt(total)} €)` : ''}.${opts.why ? ` ${opts.why}.` : ''}` });
    }
    const title = `${pf.name} ${what}`;
    g.addNews({ id: `firmx-${pf.id}`, title, source: 'Handelsregister', real: false, sentiment: reason === 'insolvenz' ? -0.3 : 0, sectors: [pf.sector], ts: Date.now() }, false);
    g.log('player', title);
    this.#note(`${title}${total > 0 ? ` – Auszahlung ${fmt(total)} €` : ''}`, pf.id);
    this.#reindex();
    this.#dirty();
  }

  /** Spieler gelöscht/gesperrt: Gründer vor dem Börsengang → Firma auflösen; sonst Anteile in den Streubesitz */
  dropPlayer(pid) {
    try { NET.dropPlayer(this, pid); } catch (e) { console.warn('[firma/netz]', e.message); }
    for (const pf of this.active()) {
      pf.invites = pf.invites.filter((x) => x.pid !== pid);
      if (!pf.holders[pid]) continue;
      if (pf.status !== 'listed' && pf.owner === pid) { this.#close(pf, 'admin'); continue; }
      delete pf.holders[pid];
      if (pf.owner === pid) { const next = Object.keys(pf.holders)[0]; pf.owner = next ?? null; pf.ownerName = next ? pf.holders[next].name : '–'; if (next) pf.holders[next].role = 'founder'; }
      ROL.prune(this, pf);
    }
    this.#reindex();
    this.#dirty();
  }

  // ================================================================ Schritt B (Regeln in firmgov.js)
  adhoc(p, o) { return G.adhoc(this, p, o); }
  // Paket 1: Aktionärsanträge stehen mit auf der Tagesordnung, Stichtagsbestände, gekürzte Vergütung (firmactivist.js)
  agmPlan(p, o) { P1.agmPlanCheck(this, p, o); return G.agmPlan(this, p, o); }
  agmItems(s) {
    const it0 = G.agmItems(this, s);
    const it = it0 ? P1.agmItems(this, s, it0) : it0;
    if (it?.length) { try { TXT.hvSpeech(this, s, it); } catch (e) { console.warn('[firma/texte]', e.message); } }   // Paket 4: Rede zur Hauptversammlung
    return it;
  }
  /** Paket 4: Erklärung des Vorstands zur neuen Krise (firmops.openCrisis), Pressetext zur Markteinführung (firmdepth.launch) */
  txCrisis(pf) { try { return TXT.crisis(this, pf); } catch (e) { console.warn('[firma/texte]', pf.id, e.message); return null; } }
  txLaunch(pf, p, x) { try { return TXT.launch(this, pf, p, x); } catch (e) { console.warn('[firma/texte]', pf.id, e.message); return null; } }
  agmWeights(s) {
    const w = G.agmWeights(this, s);
    if (!w) return w;
    // Beteiligung einer anderen Spielerfirma (Teilangebot, firmleague.js): ihr Vorstand stimmt mit dem Paket
    const pf = this.bySymbol(s.symbol);
    const blocks = pf ? this.league.holdersIn(pf.id).map((x) => ({ pid: x.pid, w: x.pct })) : [];
    return { ...w, ...P1.agmWeights(this, s), ...(blocks.length ? { blocks } : {}) };
  }
  /** Darf p auf der Hauptversammlung der Spielerfirma mit dem Paket seiner Firma abstimmen? (agm.js vote) */
  agmBlock(sym, pid) { return this.league.agmBlock(sym, pid); }
  agmApply(m, s, results) { P1.agmApply(this, m, s, results); return G.agmApply(this, m, s, results); }
  /** Paket 1 (Aktionärsbeschlüsse): Dividendenquote, Rückkauf, Abspaltung der Nachbarsparte – wie der Vorstandsbeschluss */
  actLever(pf, s, kind, arg) {
    const f = s.fund;
    if (kind === 'payout') { this.g.econ.revalue(() => { pf.levers = { ...pf.levers, payout: arg }; s.payout = arg; }); return arg; }
    if (kind === 'buyback') { const k = this.#buybackK(pf, s); this.g.econ.revalue(() => this.#buyback(pf, s, k)); this.g.credit.review(s, 'Aktienrückkauf'); return k; }
    if (kind === 'spin') { this.g.econ.revalue(() => { pf.expanded = null; pf.expandDue = null; f.g = this.#growth(pf, pf.levers); s.sens = M.sensOf(pf.sector, pf.levers, null); s.gasSens = s.sens.gas; }); return 0; }
    throw new Error('Unbekannte Maßnahme');
  }
  offerP(o) { const pf = this.bySymbol(o.target); return pf ? G.offerP(this, pf, o).p : o.p; }
  onOffer(o) { G.onOffer(this, o); }
  respond(p, o) { return G.respond(this, p, o); }
  settleOffer(o) { return G.settleOffer(this, o); }
  onTakeover(o) { return G.onTakeover(this, o); }
  // Tiefe (firmdepth.js, firmbuy.js)
  buySettle(o) { return BUY.settle(this, o); }
  shareRows(sector) { return D.shareRows(this, sector); }
  buyDone(o) { return BUY.done(this, o); }
  product(p, o) { return D.product(this, p, o); }
  scDecide(p, o) { return SC.decide(this, p, o); }   // Lieferkette: Entscheidung (firmsc.js)
  scAuto(p, o) { return SC.setAuto(this, p, o); }
  scSupplier(p, o) { return SC.supplier(this, p, o); }   // Lieferkette Stufe 1: Einkauf (Vertrag, Zweitlieferant, Bestand, Wechsel)
  scLogistics(p, o) { return SCL.logistics(this, p, o); }
  scSales(p, o) { return SLS.sales(this, p, o); }   // Lieferkette Stufe 3: Vertriebswege, Absicherung der Forderungen
  /** Lieferkette Stufe 4: Berechtigung für einen Bereich (Gründer oder zuständiger Mitgründer) */
  areaFirm(p, area) { return SC.areaFirm(this, p, area); }
  scRole(p, o) { return ROL.role(this, p, o); }   // Zuständigkeit zuweisen oder abgeben
  scB2b(p, o) { return B2B.trade(this, p, o); }   // Handel zwischen Spielerfirmen (Vorschlag, Annahme, Kündigung)
  /** Spielleitung: Liefervertrag zwischen Spielerfirmen beenden (ohne Ablöse) */
  adminScB2bEnd(id) { const r = B2B.adminEnd(this, id); this.#note(`Spielleitung: Liefervertrag ${r.sup} → ${r.buy} beendet`); return r; }
  /** Spielleitung: Störung eines Lieferanten auslösen (Lieferkette Stufe 1, Testbetrieb) */
  adminScEvent(id, sup, kind) {
    const pf = this.get(id);
    if (!pf || pf.status === 'closed' || pf.status === 'ipo') throw new Error('Unbekannte oder nicht aktive Firma');
    const r = SC.adminEvent(this, pf, sup, String(kind ?? ''));
    this.#note(`Spielleitung: ${r.kind === 'mangel' ? 'Qualitätsmangel' : r.kind === 'teil' ? 'Teilausfall' : r.kind === 'total' ? 'Totalausfall' : 'Insolvenz'} bei ${r.name} (Lieferant von ${pf.name}) ausgelöst`, pf.id);
    return r;
  }
  /** Spielleitung: Logistikstörung auslösen (streik, spedinsolvenz, brand; firmlog.js) */
  adminScLogEvent(id, kind) {
    const pf = this.get(id);
    if (!pf || pf.status === 'closed' || pf.status === 'ipo') throw new Error('Unbekannte oder nicht aktive Firma');
    const r = SCL.adminEvent(this, pf, String(kind ?? ''));
    this.#note(`Spielleitung: ${r.kind === 'streik' ? 'Streik bei den Spediteuren' : r.kind === 'brand' ? 'Lagerbrand' : 'Spediteur-Insolvenz'} bei ${pf.name} ausgelöst`, pf.id);
    return r;
  }
  /** Spielleitung: Vertriebsereignis auslösen (anfrage, grosskunde, ausfall; firmsales.js) */
  adminScSalesEvent(id, kind) {
    const pf = this.get(id);
    if (!pf || pf.status === 'closed' || pf.status === 'ipo') throw new Error('Unbekannte oder nicht aktive Firma');
    const r = SLS.adminEvent(this, pf, String(kind ?? ''));
    this.#note(`Spielleitung: ${r.kind === 'anfrage' ? 'Anfrage' : r.kind === 'grosskunde' ? 'Anfrage eines möglichen Großkunden' : 'Forderungsausfall'} bei ${pf.name} ausgelöst`, pf.id);
    return r;
  }
  keyPerson(p, o) { return D.key(this, p, o); }
  buyFirm(p, o) { return BUY.buy(this, p, o); }
  adminBuyStop(id) { const r = BUY.adminStop(this, id); this.#note(`Spielleitung: ${r.label} gestoppt`, id); return r; }
  mergerVote(d) { return G.mergerVote(this, d); }
  onDeal(d) { G.onDeal(this, d); }
  withdraw(p, o) { return G.withdraw(this, p, o); }
  lobbyPay(pf, o) { return G.lobbyPay(this, pf, o); }
  lobbyEffect(eff, dir) { return M.lobbyEffect(eff, dir); }
  ranking() { return G.ranking(this); }

  // ================================================================ Schritt C (Regeln in firmrules.js, Logik in firmops.js/firmmarket.js)
  project(p, o) { return C.project(this, p, o); }
  crisis(p, o) { return C.respondCrisis(this, p, o); }
  /** Paket 5: Geschäftsordnung (firmgov.goSet) */
  goSet(p, o) { return G.goSet(this, p, o); }
  staff(p, o) { return C.staff(this, p, o); }
  site(p, o) { return C.site(this, p, o); }
  /** Verantwortung (firmesg act: Umbau, Nachhaltigkeitsbericht) – Aktion firmEsg und Beschlussbogen */
  esg(p, o) { return EXT.esgAct(this, p, o); }
  hedge(p, o) { const r = C.hedge(this, p, o); const pf = this.founderFirm(p); try { RK.apply(this, pf, this.stockOf(pf)); } catch (e) { console.warn('[firma/risiko]', e.message); } return r; }
  brand(p, o) { return C.brand(this, p, o); }
  investorDay(p, o) { return C.investorDay(this, p, o); }
  question(p, o) { return C.question(this, p, o); }
  answer(p, o) { return C.answer(this, p, o); }
  subsidy(p, o) { return X.subsidy(this, p, o); }
  bid(p, o) { return X.bid(this, p, o); }
  bond(p, o) { return X.bond(this, p, o); }
  partner(p, o) { return X.partner(this, p, o); }
  bondsList(p) { return X.bondsView(this, p); }
  tendersList() { return X.tendersView(this); }
  preDividend(p, o) { return X.preDividend(this, p, o); }
  topUp(p, o) { return X.topUp(this, p, o); }
  /** Spielleitung: Krise auslösen bzw. Ausschreibung starten */
  adminCrisis(id, kind = null) {
    const pf = this.get(id);
    if (!pf || pf.status === 'closed' || pf.status === 'ipo') throw new Error('Unbekannte oder nicht aktive Firma');
    if (pf.crisis) throw new Error('Die Firma steckt schon in einer Krise');
    const c = C.openCrisis(this, pf, kind);
    this.#note(`Spielleitung: Krise bei ${pf.name} ausgelöst`, pf.id);
    return { ok: !!c };
  }
  /** Spielleitung: fehlerhafte Absicherung oder Projekt zurücknehmen, Kosten erstatten (Fehlerkorrektur) */
  adminUndo(id, kind, item) {
    const pf = this.get(id);
    if (!pf || pf.status === 'closed') throw new Error('Unbekannte oder beendete Firma');
    const k = String(kind ?? '');
    const r = k === 'subsidy' || k === 'clawback' ? X.adminUndo(this, pf, k, item) : k === 'key' ? D.adminUndo(this, pf, k, item) : C.adminUndo(this, pf, k, item);
    this.#note(`Spielleitung: ${r.label} bei ${pf.name} zurückgenommen (Fehlerkorrektur)`, pf.id);
    return r;
  }
  /** Spielleitung: Pressemitteilungen moderieren (firminfo.js) */
  adminPress(o) { return I.pressAdmin(this, o); }
  adminTender(sector = null) {
    const t = X.openTender(this, sector);
    this.#note(`Spielleitung: Ausschreibung „${t.title}“ gestartet`);
    return { ok: true, id: t.id };
  }
  /** Rangliste und Ruhmeshalle (öffentlich) */
  /** Kurzliste aller aktiven Spielerfirmen (Meine Firma, Aufgaben & Ligen → Unternehmer) */
  firmsBrief() { return this.list.filter((x) => x.status !== 'closed').map((x) => ({ id: x.id, name: x.name, symbol: x.symbol, sector: x.sector, sectorName: SECTORS[x.sector]?.name, status: x.status, founder: x.ownerName, mark: x.mark, foundedDay: x.foundedDay })); }
  rankingView(p = null) { return { day: this.g.day, season: this.g.season.n, rows: this.ranking(), fame: this.fame.slice(0, 12), firms: this.firmsBrief(), council: NET.councilView(this), league: this.league.view(p) }; }
  /** Abzeichen am Profil: Wirtschaftsrat, Mentor (firmnet.js) */
  netBadges(pid) { return NET.badges(this, pid); }

  // ================================================================ Texte
  #leverText(l) {
    return [`Preis: ${M.PRICE[l.price].label}`, M.INVEST[l.invest].label, `Ausrichtung: ${M.FOCUS[l.focus].label}`, `Verschuldung: ${M.DEBT[l.debt].label}`].join(', ');
  }
  #changeText(k, a, b) {
    switch (k) {
      case 'price': return `Preisstrategie ${M.PRICE[b].label}`;
      case 'invest': return M.INVEST[b].label;
      case 'focus': return `Ausrichtung ${M.FOCUS[b].label}`;
      case 'debt': return `Verschuldungsziel ${M.DEBT[b].label} (${M.DEBT_ORDER.indexOf(b) > M.DEBT_ORDER.indexOf(a) ? 'Kredit aufnehmen' : 'tilgen'})`;
      case 'payout': return `Dividendenquote ${Math.round(b * 100)} %`;
      case 'guidance': return `Prognose ${M.GUIDE[b].label.toLowerCase()}`;
      default: return k;
    }
  }
  /** Quartalsnote des Vorstands als Satz für die Meldung zu den Zahlen */
  #gradeTxt(pf) {
    const x = pf.grades?.[0];
    return x && x.report === pf.reports ? ` Quartalsnote ${P.gradeLine(x)}.` : '';
  }
  #decision(pf, d) {
    pf.decisions.unshift({ day: this.g.day, report: pf.reports, ...d });
    if (pf.decisions.length > MAX_DEC) pf.decisions.length = MAX_DEC;
  }
  #notifyHolders(pf, title, text) {
    const r = I.noteRecent(this, pf, title, text);
    const action = { view: 'gruender', ...(r?.area ? { area: r.area } : {}) };
    for (const pid of Object.keys(pf.holders)) this.g.notify(pid, { kind: 'firm', title, text, action });
  }
  /** operatives Quartalsergebnis in € (festgeschrieben; ältere Stände mit den Aktien vor dem Börsengang) */
  quarterOp(pf, s, q) {
    if (Number.isFinite(q.op)) return q.op;
    let n = s?.shares ?? 0;
    if (pf.ipoDay != null && Number.isFinite(q.day) && q.day < pf.ipoDay) n -= pf.ipo?.offered ?? pf.ipoOffered ?? 0;
    return Math.round(q.eps * Math.max(0, n));
  }

  // ================================================================ Ansichten
  /** Gründer-Kennzeichen für Ticker, Unternehmensansicht und Porträt (öffentlich) */
  badge(sym) {
    const pf = this.bySymbol(sym);
    if (!pf || pf.status !== 'listed') return null;
    return { founder: pf.ownerName, id: pf.id };
  }

  /** Öffentliche Angaben einer notierten Spielerfirma (Unternehmensansicht, Porträt, MCP) */
  publicInfo(sym, p = null) {
    const pf = this.bySymbol(sym) ?? this.list.find((x) => x.symbol === sym && x.status === 'closed');
    if (!pf) return null;
    const s = this.stockOf(pf);
    const grp = s ? this.groupShares(pf) / Math.max(1, s.shares) : null;
    return {
      id: pf.id, name: pf.name, founder: pf.ownerName, status: pf.status, foundedDay: pf.foundedDay, foundedAt: pf.foundedAt ?? null, ipoDay: pf.ipoDay ?? null, ipoPrice: pf.ipoPrice ?? null,
      lockUntil: pf.lockUntil ?? null, groupPct: grp, holders: Object.values(pf.holders).map((h) => ({ name: h.name, role: ROLE[h.role], pct: s ? h.shares / s.shares : null })),
      levers: this.#publicLevers(pf.levers, pf.status === 'listed'), expanded: pf.expanded ? SECTORS[pf.expanded]?.name ?? pf.expanded : null,
      credibility: { trust: pf.trust, penalty: pf.credLog ?? 0, misses: pf.misses ?? 0, text: this.#credText(pf) },
      dd: pf.dd.slice(0, 12).map(({ pid, ...d }) => d), decisions: pf.decisions.filter((d) => d.kind !== 'join').slice(0, 8).map((d) => ({ day: d.day, kind: d.kind, text: d.text })),
      window: pf.status === 'listed' ? { open: this.#windowOpen(pf), why: this.windowWhy(pf) } : null,
      ended: pf.ended ?? null,
      ...this.#govPublic(pf, s),
      ctl: C.on(this) ? { ...C.publicView(this, pf), ...X.publicView(this, pf, p) } : null,
      depth: C.on(this) && pf.status !== 'ipo' && pf.status !== 'closed' ? { ...D.publicView(this, pf), buy: BUY.publicView(this, pf) } : null,
      info: I.publicView(this, pf, p),
      p1: C.on(this) ? P1.publicView(this, pf, p) : null,   // Paket 1
      texte: TXT.publicView(this, pf),   // Paket 4: nur freigegebene Texte (notiert)
      head: this.#publicHead(pf, s),
      play: P.publicView(this, pf),
      plus: EXT.publicView(this, pf),   // [Paket Strategie]
      growth: GR.publicView(this, pf),   // Wachstum über Saisons
      legacy: LEG.publicView(this, pf),   // [Vermächtnis]
      net: NET.publicView(this, pf),   // Liefernetz, Mentor, Ratssitz
    };
  }
  /**
   * Öffentlicher Kopf der Spielerfirma (Unternehmensansicht, Firmenporträt): Stammdaten und nur öffentliche Zahlen. Notiert:
   * Kurs, Börsenwert und die berichteten Quartale; Startup: Größe (Umsatz, Beschäftigte, Eigenkapital laut Handelsregister)
   * und Bonität – kein Gewinn, keine Hochrechnung, keine Kasse.
   */
  #publicHead(pf, s) {
    const f = s?.fund, listed = pf.status === 'listed' && s && !s.delisted;
    const qs = (f?.quarters ?? []).slice(-6);
    const rev = qs.at(-1)?.revenue ?? null;
    return {
      symbol: pf.symbol, sector: pf.sector, sectorName: SECTORS[pf.sector]?.name ?? pf.sector, mark: pf.mark ?? null, hq: pf.hq, desc: pf.desc,
      founded: pf.founded ?? null, employees: Z.staffOf(this, pf, s), reports: pf.reports ?? 0, listed: !!listed,
      rating: f?.cr ? RATINGS[f.cr.n] : null, outlook: f?.cr?.outlook ?? null, revenue: rev,
      equity: !listed && f?.bs ? Math.round(f.bs.eq) : null,
      last: listed ? s.last : null, change: listed && s.prevClose ? s.last / s.prevClose - 1 : null, mcap: listed ? s.last * s.shares : null,
      quarters: listed ? qs.map((q) => ({ label: q.label, revenue: q.revenue ?? null, op: this.quarterOp(pf, s, q), eps: q.eps, surprise: q.surprise })) : qs.map((q) => ({ label: q.label, revenue: q.revenue ?? null })),
      nextReportIn: f ? f.nextEarningsDay - this.g.day : null,
      ipo: pf.status === 'ipo' ? { lo: pf.ipo?.lo ?? null, hi: pf.ipo?.hi ?? null, float: pf.ipo?.float ?? null } : null,
    };
  }
  /** öffentlicher Teil von Schritt B: Ad-hoc-Meldungen, Hinweise der Aufsicht, Lobbyregister, Hauptversammlung, Analysten, Rang */
  #govPublic(pf, s) {
    const listed = pf.status === 'listed' && s && !s.delisted;
    const rows = listed ? this.ranking() : [];
    const rank = rows.find((r) => r.id === pf.id) ?? null;
    const ahead = rank && rank.rank > 1 ? rows[rank.rank - 2] : null;
    return {
      adhoc: (pf.adhoc ?? []).slice(0, 8).map((a) => ({ day: a.day, kind: a.kind, label: M.ADHOC[a.kind]?.label ?? a.kind, size: a.size, sizeLabel: M.ADHOC_SIZE[a.size]?.label ?? a.size, status: a.status, rel: a.rel ?? null })),
      notices: (pf.notices ?? []).slice(0, 6).map((n) => ({ day: n.day, kind: n.kind, text: n.text, fine: n.fine ?? 0 })),
      lobby: (pf.lobby ?? []).slice(0, 6).map((l) => ({ day: l.day, title: l.title, dir: l.dir, cost: l.cost })),
      scandals: pf.scandals ?? 0, reputation: Math.round(pf.rep ?? 60), refused: pf.refused ?? 0, payTotal: pf.payTotal ?? 0,
      lastAgm: pf.lastAgm ?? null, coverage: pf.coverage ? { ...pf.coverage, why: [...(pf.coverage.why ?? []).filter((w) => !/^Bonität /.test(w)), ...(s?.fund?.cr ? [`Bonität ${RATINGS[s.fund.cr.n]}`] : [])] } : null, rank: rank ? { rank: rank.rank, score: rank.score, tsr: rank.tsr, of: rows.length, gap: ahead ? Math.max(1, ahead.score - rank.score) : null, ahead: ahead ? { name: ahead.name, founder: ahead.founder } : null } : null,
      tsr: listed ? G.tsrOf(pf, s) : null, rival: !!this.g.players.get(pf.owner)?.rival,
    };
  }
  #publicLevers(l, listed) {
    return {
      price: M.PRICE[l.price].label, invest: M.INVEST[l.invest].label, focus: M.FOCUS[l.focus].label, debt: M.DEBT[l.debt].label,
      ...(listed ? { payout: Math.round(l.payout * 100), guidance: M.GUIDE[l.guidance].label } : {}),
    };
  }
  #credText(pf) {
    if ((pf.credLog ?? 0) > 0.03) return 'Gering – Prognosen wurden verfehlt, die Analysten rechnen einen Abschlag ein';
    if ((pf.credLog ?? 0) > 0.005) return 'Angekratzt – der Abschlag für verfehlte Prognosen klingt langsam ab';
    if ((pf.trust ?? 1) < 0.5) return 'Analysten nehmen die Prognosen des Vorstands nur noch teilweise ernst';
    return 'Gut';
  }

  /** Infomonitor (eink/bizpages.js, Seite Chefbüro): offene Punkte, Termine, Kasse und Warnungen des Coachs – ohne KI-Texte */
  chefInfo(pf, p) {
    const s = this.stockOf(pf);
    const todo = I.todo(this, pf, s, p);
    return { todo, cal: I.calendar(this, pf, s), cash: I.cashView(pf, s), coach: I.coach(this, pf, s, todo) };
  }

  /**
   * Infomonitor: die Teile von firmView.firm, aus denen public/js/firmchoice.js die offenen Entscheidungen bildet – ohne den
   * Rest der Ansicht, ohne Einrichtung und ohne Aufträge an das Sprachmodell
   */
  decideView(pf, p) {
    const s = this.stockOf(pf), run = !!s?.fund && pf.status !== 'ipo' && pf.status !== 'closed', on = run && C.on(this);
    return {
      isFounder: pf.owner === p.id, info: { day: this.g.day, todo: run ? I.todo(this, pf, s, p) : [] },
      acc: pf.holders[p.id] && s ? ACC.view(this, pf, s) : null, ctl: on ? C.view(this, pf) : null, risk: on ? RK.view(this, pf, s) : null,
      anlass: on ? AN.view(this, pf, s) : null, depth: on ? D.view(this, pf, p) : null, p1: on ? P1.view(this, pf, p) : null,
    };
  }

  /** Startseite „Meine Firma“ für einen Spieler */
  view(p) {
    const g = this.g, cfg = this.cfg;
    const pf = p ? this.firmOf(p.id) : null;
    if (pf) this.setupNow(pf);
    if (pf) try { if (AI.productDescFix(this, pf)) this.#dirty(); } catch (e) { console.warn('[firma/produkttext]', e.message); }   // Produktart im Text passend zum Namen
    const invites = p ? this.active().filter((x) => x.invites.some((i) => i.pid === p.id)).map((x) => ({ id: x.id, name: x.name, sector: x.sector, sectorName: SECTORS[x.sector]?.name, founder: x.ownerName, founderPaid: x.holders[x.owner]?.paid ?? null })) : [];
    const rules = {
      minLevel: unlReq(UNL_BY_ID.firm, cfg).level, minCapital: cfg.firmMinCapital ?? 25_000, startProducts: Math.max(0, Math.min(3, Math.floor(Number(cfg.firmStartProducts ?? 3)) || 0)), startCap3: R_START.cap3 * (cfg.firmMinCapital ?? 25_000), maxCapitalPct: cfg.firmMaxCapitalPct ?? 50, scale: Math.round(Number(cfg.firmScale) || 2000),
      maxPerSeason: cfg.firmMaxPerSeason ?? 3, seasonUsed: this.#seasonUsed(), maxActive: cfg.firmMaxActive ?? 12, active: this.active().length,
      ipoMinQuarters: cfg.firmIpoMinQuarters ?? 2, ipoMinRevenue: cfg.firmIpoMinRevenue ?? 2, lockDays: this.lockDays(), windowDays: cfg.firmWindowDays ?? 5,
      dealMaxPct: cfg.firmDealMaxPct ?? 2, maxStakePct: cfg.firmMaxStakePct ?? 75, minJoin: cfg.firmMinJoin ?? 5000, quarterDays: cfg.quarterDays,
    };
    const out = {
      day: g.day, enabled: this.on, rules, catalog: M.leverCatalog(), ctlCatalog: C.on(this) ? { ...C.catalog(), qd: cfg.quarterDays } : null,
      canFound: p ? this.canFound(p) : ['Bitte anmelden'], early: !!p?.firmEarly, firmFree: !!p && !p.rival && !this.g.unl?.lockOf(p, 'firm'), maxCapital: p ? Math.floor(this.#maxCapital(p)) : 0,
      level: p ? levelOfXp(p.xp ?? 0) : 1,
      sectors: Object.entries(SECTORS).filter(([k]) => PROFILE[k]).map(([k, v]) => ({ id: k, name: v.name, freeMarks: this.freeMarks(k), neighbors: M.neighbors(k) })),
      hqs: HQS, legalForms: FOUND_FORMS, invites,
      firms: this.firmsBrief(),
      firm: pf ? this.#detail(pf, p) : null,
      legacy: p ? LEG.playerView(this, p) : null,   // [Vermächtnis] Firmen zum Verkauf, eigene Verkäufe
    };
    return out;
  }

  /** feste Kataloge für „Meine Firma“ (Hebel, Steuerung, Sitze, Rechtsformen, Branchen) – ändern sich selten */
  catalogView() {
    const out = { catalog: M.leverCatalog(), ctlCatalog: C.on(this) ? C.catalog() : null, hqs: HQS, legalForms: FOUND_FORMS };
    out.rev = viewRev(out);
    return out;
  }

  /** Paket D: Anteilswert einer nicht notierten Firma für die Anzeige (€ der Firma; close: eigene Auszahlung beim Auflösen in Depot-€) */
  #sharePub(pf, s, h) {
    const m = s?.fund ? MV.parts(this, pf, s) : null;
    const close = s?.fund && h ? r2(((h.shares * MV.closeTotal(this, pf, s)) / s.shares / pf.scale) * (1 - DISSOLVE_COST)) : null;
    return { ps: r2(this.#unitPrice(pf)), close, ...(m ? { book: Math.round(m.book), market: Math.round(m.market), total: Math.round(m.total), w: m.bookW } : {}) };
  }

  #detail(pf, p) {
    const g = this.g;
    const s = this.stockOf(pf);
    const listed = pf.status === 'listed';
    const f = s?.fund;
    const me = pf.holders[p.id];
    const val = !listed ? this.valuation(pf) : null;
    const m = f?.bs ? metrics(s, f) : null;
    // Ergebnis je Quartal: festgeschrieben beim Bericht (q.op operativ, q.sp Sondereffekte). Ältere Stände ohne q.op
    // rechnen mit den Aktien vor dem Börsengang – sonst „wachsen“ alte Gewinne mit den neuen Aktien (Gewinn je Aktie bleibt)
    const quarters = (f?.quarters ?? []).slice(-8).map((q) => {
      const op = this.quarterOp(pf, s, q);
      const sp = Number.isFinite(q.sp) ? q.sp : null;
      // Begriffe wie GuV und Gewinnbrücke (firmzahl.js): profit = Quartalsergebnis (berichtet), op = bereinigt,
      // spx = Sondereffekte (berichtet − bereinigt), sp = Buchungen der Steuerung (Kasse)
      const z = Z.quarterFig(q, op, sp);
      return { label: q.label, eps: q.eps, est: q.est, surprise: q.surprise, revenue: q.revenue ?? null, revLed: z.revLed, op, sp, spx: z.sp, profit: z.rep, ledger: z.ledger, day: q.day, dps: q.dps ?? 0 };
    });
    const window = listed ? this.windowWhy(pf) : 'Eigengeschäfte erst nach dem Börsengang';
    const used = pf.dealt?.report === pf.reports ? pf.dealt.by?.[p.id] ?? 0 : 0;
    return {
      id: pf.id, symbol: pf.symbol, name: pf.name, sector: pf.sector, sectorName: SECTORS[pf.sector]?.name, hq: pf.hq, desc: pf.desc, mark: pf.mark,
      status: pf.status, isFounder: pf.owner === p.id, founder: pf.ownerName, scale: pf.scale, foundedDay: pf.foundedDay, foundedAt: pf.foundedAt ?? null, founded: pf.founded,
      holders: Object.entries(pf.holders).map(([pid, h]) => ({ name: h.name, role: ROLE[h.role], shares: h.shares, pct: s ? h.shares / s.shares : 0, paid: h.paid ?? 0, value: this.stakeValue(pf, pid), me: pid === p.id })),
      invites: pf.invites.map((x) => ({ name: x.name, day: x.day })),
      mine: me ? { shares: me.shares, paid: me.paid ?? 0, value: this.stakeValue(pf, p.id), base: me.baseSeason === g.season.n ? me.base ?? 0 : 0, divs: me.divs ?? 0, role: ROLE[me.role], soft: listed ? null : this.softStake(pf), ...(listed ? {} : { share: this.#sharePub(pf, s, me) }) } : null,
      levers: pf.levers, expanded: pf.expanded, neighbors: M.neighbors(pf.sector),
      // Anzeigenamen der Nachbarbranchen (Auswahl „Expansion“) – Branchen ohne Gründungsprofil fehlen im Katalog
      sectorNames: Object.fromEntries([...M.neighbors(pf.sector), pf.expanded].filter(Boolean).map((k) => [k, SECTORS[k]?.name ?? k])),
      board: { open: this.boardOpen(pf), lastDay: pf.boardDay ?? null, reports: pf.reports, fx: pf.owner === p.id ? this.boardFx(pf, s) : null },
      nextReportIn: f ? f.nextEarningsDay - g.day : null, reports: pf.reports,
      quarters, balance: m ? { equity: m.eq, cash: m.cash ?? null, debt: m.debt, netDebt: m.nd ?? null, lev: Number.isFinite(m.lev) ? m.lev : null, ebitda: m.ebitda ?? null, ledger: !!f.bs.accV } : null,
      // Buchhaltung (firmacc.js): Bilanz mit Vorquartal und Kapitalfluss aus dem Hauptbuch (nur Gründergruppe)
      acc: me && s ? (() => { try { const v = ACC.view(this, pf, s); for (const r of v?.kf?.last?.rows ?? []) r.label = I.ledgerLabel(r.k); for (const l of v?.drivers?.lev ?? []) l.label ??= I.ledgerLabel(l.k); for (const l of v?.guv?.s4?.lines ?? []) l.label = Z.lineLabel(pf, l.id, l.label); return v; } catch (e) { console.warn('[buchhaltung/ansicht]', e.message); return null; } })() : null,
      rating: f?.cr ? RATINGS[f.cr.n] : null, outlook: f?.cr?.outlook ?? null, growth: f?.g ?? null, rd: pf.rd, shares: s?.shares ?? 0,
      employees: Z.staffOf(this, pf, s), consensus: f?.consensus ?? null, streak: f ? streakText(f) : '',
      // Gewinnniveau in € je Quartal (erwarteter Quartalsgewinn): Bezugsgröße, um Wirkungen „in % des Gewinnniveaus“ als € zu zeigen
      levelE: f ? Math.round(C.qE(s)) : null,
      lobbyCost: f ? Math.round(M.lobbyCostOf(f.bs)) : null,
      valuation: val, ipoCheck: !listed && pf.status === 'startup' ? this.ipoCheck(pf) : null, ipo: pf.ipo ?? null,
      listedInfo: listed && s ? { last: s.last, mcap: s.last * s.shares, ipoPrice: pf.ipoPrice, ipoDay: pf.ipoDay, lockUntil: pf.lockUntil, payoutNow: payoutNow(s), eps: epsTTM(f), groupPct: this.groupShares(pf) / s.shares, analysts: f.analysts ? { target: f.analysts.target, buy: f.analysts.buy, hold: f.analysts.hold, sell: f.analysts.sell } : null } : null,
      window: { open: !window, why: window, used, max: listed && s ? Math.floor(((this.cfg.firmDealMaxPct ?? 2) / 100) * s.shares) : 0, sellPx: listed && s ? r2(s.last * (1 - DEAL_DISC)) : null, buyPx: listed && s ? r2(s.last * (1 + DEAL_DISC)) : null },
      credibility: { trust: pf.trust, penalty: pf.credLog ?? 0, misses: pf.misses ?? 0, text: this.#credText(pf) },
      decisions: pf.decisions.slice(0, 10), dd: pf.dd.slice(0, 10).map(({ pid, ...d }) => d), history: s?.fund ? quarterHistory(s).slice(0, 8) : [],
      ended: pf.ended ?? null,
      ...this.#govPublic(pf, s),
      gov: listed ? this.#govPrivate(pf, s, p) : null,
      ctlOn: C.on(this) && pf.status !== 'ipo' && pf.status !== 'closed',
      ctl: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? C.view(this, pf) : null,
      mkt: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? X.view(this, pf, p) : null,
      fin: pf.status === 'startup' && s?.fund ? X.financeView(this, pf, p) : null,
      depth: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? D.view(this, pf, p) : null,
      buy: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? BUY.view(this, pf, p) : null,
      info: I.view(this, pf, p),
      daily: (() => { try { return DL.view(this, pf); } catch (e) { console.warn('[firma/tageszahlen]', pf.id, e.message); return null; } })(),   // Tageszahlen (vertraulich)
      p1: C.on(this) && s?.fund ? P1.view(this, pf, p) : null,   // Paket 1
      texte: TXT.view(this, pf),   // Paket 4: Firmentexte (Gründergruppe)
      play: C.on(this) ? P.view(this, pf, s) : null,
      plus: EXT.view(this, pf, p),   // [Paket Strategie]
      growth: GR.view(this, pf, p),   // Wachstum über Saisons
      risk: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? RK.view(this, pf, s) : null,   // Bank, Preisrisiko (BALANCING 36)
      anlass: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? AN.view(this, pf, s) : null,   // Vorstandsanlass
      ar: C.on(this) && s?.fund && pf.status !== 'ipo' && pf.status !== 'closed' ? G.arView(this, pf) : null,   // Paket 5: Aufsichtsrat ab der Gründung
      go: C.on(this) && pf.status !== 'ipo' && pf.status !== 'closed' ? G.goView(this, pf) : null,   // Paket 5: Geschäftsordnung
      agmYear: listed && this.cfg.firmAgmYearly !== false ? { fy: fyOf(pf), held: pf.agmFy === fyOf(pf) } : null,
      legacy: LEG.view(this, pf, p),   // [Vermächtnis]
      net: NET.view(this, pf, p),   // Wirtschaftsrat, Mentor, Liefernetz
      lobbyBills: pf.owner === p.id && (pf.status === 'startup' || listed) ? this.#lobbyBills(pf) : [],
    };
  }
  /** Vorlagen im Parlament, die die Branche der Firma betreffen (Lobbyarbeit möglich) */
  #lobbyBills(pf) {
    if (this.cfg.firmLobbyEnabled === false) return [];
    return (this.g.pol?.pipeline ?? []).filter((e) => !e.bill?.repeals && (e.bill?.effects?.[pf.sector] ?? 0) !== 0 && ['lesung', 'ausschuss', 'abstimmung'].includes(e.stage))
      .map((e) => ({ id: e.id, title: e.bill.title, eff: e.bill.effects[pf.sector], stage: e.stage, mine: e.lobby?.[pf.id] ?? 0, lobbies: Object.keys(e.lobby ?? {}).length }));
  }
  /** vertraulicher Teil für die Gründergruppe: Insiderinformationen, Hochrechnung, Hauptversammlung, Angebote, Rückzug */
  #govPrivate(pf, s, p) {
    const g = this.g;
    const { o, d } = G.dealFor(this, pf);
    const agm = g.agm?.open?.find((m) => m.symbol === pf.symbol) ?? null;
    let wq = null;
    try { wq = G.withdrawQuote(this, pf); } catch { wq = null; }
    const wWhy = this.windowWhy(pf);
    return {
      adhocLeft: Math.max(0, M.ADHOC_MAX - G.adhocCount(pf)), adhocOpen: (pf.adhoc ?? []).filter((a) => a.status === 'open').length,
      inside: G.insidePending(pf).map((i) => ({ day: i.day, kind: i.kind, text: i.text ?? M.INSIDE[i.kind]?.text ?? i.kind, x: i.x, adhoc: M.INSIDE[i.kind]?.adhoc, size: M.sizeFor(i.x) })),
      proj: pf.preDay != null ? { day: pf.preDay, rel: pf.proj, duty: (pf.proj ?? 0) <= M.LATE_WARN } : null,
      agmPlan: pf.agmPlan ?? null, payCap: G.payCap(this, pf, s), capFx: M.AGM_CAP.map((k) => M.capIncreaseFx(k, { shares: s.shares, price: s.last })), agmOpen: agm ? { id: agm.id, endsAt: agm.endsAt, items: agm.items.map((i) => ({ key: i.key, title: i.title, advice: i.advice })) } : null,
      agmHeld: g.agm?.state?.held?.[pf.symbol] === g.season.n, agmEnabled: !!this.cfg.agmEnabled,
      offer: o ? { id: o.id, kind: 'angebot', bidder: g.stocks.get(o.bidder)?.name ?? o.bidder, price: o.price, premium: o.premium ?? null, endDay: o.endDay ?? null, p: o.p, rec: pf.offerRec?.id === o.id ? pf.offerRec.rec : null, tendered: !!pf.offerTender?.[p.id] }
        : d ? { id: d.id, kind: 'fusion', bidder: d.buyerName, ratio: d.ratio, premium: d.premium ?? null, voteDay: d.voteDay ?? null, rec: pf.offerRec?.id === d.id ? pf.offerRec.rec : null } : null,
      withdraw: wq ? { ...wq, why: wWhy } : null,
      lobbyCost: Math.round(M.lobbyCostOf(s?.fund?.bs)),
    };
  }

  /** Admin-Übersicht */
  adminView() {
    const g = this.g;
    return {
      enabled: this.on, seasonUsed: this.#seasonUsed(), maxPerSeason: this.cfg.firmMaxPerSeason ?? 3, maxActive: this.cfg.firmMaxActive ?? 12,
      firms: this.list.map((pf) => {
        const s = this.stockOf(pf);
        return {
          id: pf.id, name: pf.name, symbol: pf.symbol, sector: SECTORS[pf.sector]?.name ?? pf.sector, status: pf.status, founder: pf.ownerName,
          holders: Object.keys(pf.holders).length, paid: Object.values(pf.holders).reduce((a, h) => a + (h.paid ?? 0), 0),
          stake: Object.keys(pf.holders).reduce((a, pid) => a + this.stakeValue(pf, pid), 0),
          mcap: s && pf.status === 'listed' ? s.last * s.shares : null, book: s?.fund?.bs?.eq ?? null, rating: s?.fund?.cr ? RATINGS[s.fund.cr.n] : null,
          reports: pf.reports, trust: pf.trust, credLog: pf.credLog ?? 0, misses: pf.misses ?? 0, dd: pf.dd.length, foundedDay: pf.foundedDay, ipoDay: pf.ipoDay ?? null,
          ended: pf.ended ?? null, levers: this.#publicLevers(pf.levers, pf.status === 'listed'),
          rival: !!g.players.get(pf.owner)?.rival, bot: pf.bot ?? null, notices: (pf.notices ?? []).length, adhoc: (pf.adhoc ?? []).length, scandals: pf.scandals ?? 0,
          acc: pf.status !== 'closed' ? ACC.adminRow(this, pf, s) : null,
          ctl: pf.status !== 'closed' ? (() => { const a = C.adminRow(pf); return { ...a, ...X.adminRow(pf), ...EXT.adminRow(pf), ...GR.adminRow(pf), depth: D.adminRow(this, pf), undo: [...a.undo, ...X.undoItems(pf), ...D.undoItems(pf)] }; })() : null,
        };
      }),
      rivalMax: this.cfg.firmRivalMax ?? 1, fame: this.fame.slice(0, 5),
      ctlOn: C.on(this), tenders: X.tendersView(this), crisisKinds: C.crisisKinds(), buys: BUY.adminList(this),
      log: this.log.slice(0, 30), day: g.day, press: I.adminPress(this), accStage: ACC.stage(this),
    };
  }

  /** Admin: Firma beenden (vor dem Börsengang: Auszahlung zum Buchwert abzüglich Abwicklungskosten) */
  adminClose(id) {
    const pf = this.get(id);
    if (!pf || pf.status === 'closed') throw new Error('Unbekannte oder bereits beendete Firma');
    if (pf.status === 'ipo') throw new Error('Während der Zeichnung nicht möglich');
    if (pf.status === 'listed') {
      // notiert: die Börse nimmt die Aktie zum letzten Kurs vom Markt; die Gründer erhalten ihren Beteiligungswert
      const s = this.g.stocks.get(pf.symbol);
      const pay = {};
      for (const pid of Object.keys(pf.holders)) pay[pid] = this.stakeValue(pf, pid);
      if (s && !s.delisted) this.g.delist.delist(s, { reason: 'admin', price: s.last, why: `Spielerfirma ${pf.name} von der Spielleitung beendet` });
      this.#close(pf, 'admin', { pay, why: 'Die Spielleitung hat die Firma beendet; ausgezahlt wird der Beteiligungswert' });
      return { ok: true };
    }
    this.#close(pf, 'admin');
    return { ok: true };
  }

  // ================================================================ Neuaufsetzen der Börse (prehistory.js)
  /** Alle Spielerfirmen auflösen: Einlagen zurück (ranglistenneutral). Liefert die Zahl der Firmen. */
  dissolveAll() {
    const list = this.active();
    for (const pf of list) {
      const pay = {};
      for (const [pid, h] of Object.entries(pf.holders)) pay[pid] = h.paid ?? 0;
      if (pf.status === 'listed') { const s = this.g.stocks.get(pf.symbol); if (s) delete s.firm; }
      this.#close(pf, 'neustart', { pay, neutral: true, why: 'Die Börse wurde neu aufgesetzt; deine Einlage wurde zurückgezahlt' });
    }
    return list.length;
  }
  /**
   * Nach dem Neuaufsetzen mit übernommenen Firmen: notierte Spielerfirmen neu bewerten (innerer Wert in der neuen
   * Wirtschaft), Ausgabepreis und Ausschüttungen im selben Verhältnis anpassen (Wertung seit dem Börsengang bleibt gleich).
   */
  afterRestart() {
    const g = this.g;
    let n = 0;
    for (const pf of this.active()) {
      if (pf.status !== 'listed') continue;
      const s = g.stocks.get(pf.symbol);
      if (!s?.fund || s.delisted) {
        // Aktie nicht übernommen (Kürzel in der neuen Welt vergeben): Einlagen zurück, ranglistenneutral
        const pay = {};
        for (const [pid, h] of Object.entries(pf.holders)) pay[pid] = h.paid ?? 0;
        this.#close(pf, 'neustart', { pay, neutral: true, why: 'Die Aktie konnte nicht in die neue Börse übernommen werden; deine Einlage wurde zurückgezahlt' });
        continue;
      }
      let fv;
      try { fv = g.econ.valueOf(s, g.econ.ctx()); } catch { fv = s.last; }
      if (!(fv > 0)) continue;
      const k = fv / Math.max(0.01, s.last);
      s.last = s.prevClose = s.close = s.open = s.fair = s.fv = r2(fv);
      s.high = s.low = s.last;
      pf.ipoPrice = r2((pf.ipoPrice ?? fv) * k);
      pf.dpsCum = r2((pf.dpsCum ?? 0) * k);
      pf.qAdj = 1; pf.inside = []; pf.preDay = null; pf.proj = null; pf.agmPlan = null;
      for (const a of pf.adhoc ?? []) if (a.status === 'open') a.status = 'void';
      n++;
    }
    this.rebase();
    return n;
  }
}

/** Spieler-Aktionen (server/actions.js) */
export const FIRM_READ = ['firmView', 'firmCatalog', 'firmInfo', 'firmRanking', 'firmBonds', 'firmTenders', 'scIndexView', ...NET.NET_READ];
export function firmActions(game, need) {
  const acts = {
    firmView: (p) => ({ firm: game.firm.view(p ?? null) }),
    firmCatalog: (p) => ({ firmCatalog: game.firm.catalogView(p ?? null) }),
    firmInfo: (p, m) => ({ firmInfo: game.firm.publicInfo(String(m.symbol ?? ''), p ?? null) }),
    firmFound: (p, m) => ({ firm: game.firm.found(need(p), { name: m.name, legal: m.legal, sector: m.sector, hq: m.hq, region: m.region, desc: m.desc, mark: m.mark, capital: m.capital, levers: m.levers }) }),
    firmInvite: (p, m) => ({ firm: game.firm.invite(need(p), m.name) }),
    firmJoin: (p, m) => ({ firm: game.firm.join(need(p), m.id, m.amount) }),
    firmDecline: (p, m) => ({ firm: game.firm.decline(need(p), m.id) }),
    firmDecide: (p, m) => ({ firm: game.firm.decide(need(p), { price: m.price, invest: m.invest, focus: m.focus, debt: m.debt, payout: m.payout, guidance: m.guidance, capital: m.capital, expand: m.expand }) }),
    firmIpo: (p, m) => ({ firm: game.firm.applyIpo(need(p), { float: m.float, payout: m.payout }) }),
    firmDeal: (p, m) => ({ firm: game.firm.deal(need(p), { side: m.side, qty: m.qty }) }),
    firmDesc: (p, m) => ({ firm: game.firm.editDesc(need(p), m.desc) }),
    firmDissolve: (p, m) => ({ firm: game.firm.dissolve(need(p), { confirm: m.confirm === true }) }),
    firmRanking: (p) => ({ firmRanking: game.firm.rankingView(p ?? null) }),
    // Unternehmer-Liga (firmleague.js): Teilangebot, Vorkaufsrecht und Paketverkauf bzw. Abwehr des Gründers
    firmLeague: (p, m) => {
      const pl = need(p);
      if (m.op === 'bid') game.firm.league.bid(pl, { prem: m.prem });
      else if (m.op === 'defend') game.firm.league.defend(pl, { kind: m.kind });
      else if (m.op === 'preempt') game.firm.league.preempt(pl);
      else if (m.op === 'stakeSell') game.firm.league.sellStake(pl, { id: m.id });
      else throw new Error('Unbekannte Aktion');
      return { firmRanking: game.firm.rankingView(pl) };
    },
    firmAdhoc: (p, m) => ({ firm: game.firm.adhoc(need(p), { kind: m.kind, size: m.size }) }),
    firmAgm: (p, m) => ({ firm: game.firm.agmPlan(need(p), { dividend: m.dividend, capital: m.capital, split: m.split, pay: m.pay, convene: m.convene === true }) }),
    firmOffer: (p, m) => ({ firm: game.firm.respond(need(p), { rec: m.rec, tender: m.tender }) }),
    firmWithdraw: (p, m) => ({ firm: game.firm.withdraw(need(p), { confirm: m.confirm === true }) }),
    firmLobby: (p, m) => ({ firm: (game.pol.lobby(need(p), m.id, Number(m.dir)), game.firm.view(p)) }),
    // Schritt C
    firmProject: (p, m) => ({ firm: game.firm.project(need(p), { op: m.op, size: m.size, budget: m.budget, id: m.id, choice: m.choice, cls: m.cls, succOf: m.succOf, over: m.over === true }) }),
    firmCrisis: (p, m) => ({ firm: game.firm.crisis(need(p), { option: m.option }) }),
    firmStaff: (p, m) => ({ firm: game.firm.staff(need(p), { wage: m.wage }) }),
    firmSite: (p, m) => ({ firm: game.firm.site(need(p), { open: m.open, close: m.close, over: m.over === true }) }),
    firmHedge: (p, m) => ({ firm: game.firm.hedge(need(p), { inst: m.inst, side: m.side, frac: m.frac, quarters: m.quarters }) }),
    firmBrand: (p, m) => ({ firm: game.firm.brand(need(p), { ads: m.ads }) }),
    firmIday: (p, m) => ({ firm: game.firm.investorDay(need(p), { tone: m.tone }) }),
    firmQuestion: (p, m) => (game.firm.question(need(p), { symbol: m.symbol, text: m.text }), { firmInfo: game.firm.publicInfo(String(m.symbol ?? ''), p) }),
    firmAnswer: (p, m) => ({ firm: game.firm.answer(need(p), { id: m.id, text: m.text }) }),
    firmSubsidy: (p, m) => ({ firm: game.firm.subsidy(need(p), { id: m.id }) }),
    firmBid: (p, m) => ({ firm: game.firm.bid(need(p), { id: m.id, bid: m.bid }) }),
    firmBond: (p, m) => {
      const r = game.firm.bond(need(p), { op: m.op, face: m.face, term: m.term, id: m.id });
      return r?.firmBonds ? r : { firm: r };
    },
    firmPartner: (p, m) => {
      const r = game.firm.partner(need(p), { op: m.op, kind: m.kind, to: m.to, share: m.share, size: m.size, role: m.role, price: m.price, quarters: m.quarters, vol: m.vol, id: m.id, symbol: m.symbol, yes: m.yes, over: m.over === true });
      return r?.firmInfo ? r : { firm: r };
    },
    firmPreDiv: (p, m) => ({ firm: game.firm.preDividend(need(p), { rate: m.rate }) }),
    firmTopUp: (p, m) => ({ firm: game.firm.topUp(need(p), { amount: m.amount }) }),
    firmBonds: (p) => ({ firmBonds: game.firm.bondsList(p ?? null) }),
    firmTenders: () => ({ firmTenders: game.firm.tendersList() }),
    // Tiefe: Produktpflege, Schlüsselpersonen, Zukäufe
    firmProduct: (p, m) => ({ firm: game.firm.product(need(p), { op: m.op, id: m.id, name: m.name, cls: m.cls, over: m.over === true }) }),
    // Lieferkette (firmsc.js): Entscheidungen, Autopilot je Bereich, Einkaufsindizes (lesend)
    firmScDecide: (p, m) => ({ firm: game.firm.scDecide(need(p), { id: m.id, opt: m.opt }) }),
    firmScAuto: (p, m) => ({ firm: game.firm.scAuto(need(p), { area: m.area, mode: m.mode }) }),
    firmRole: (p, m) => ({ firm: game.firm.scRole(need(p), { op: m.op, role: m.role, pid: m.pid }) }),
    firmScB2b: (p, m) => ({ firm: game.firm.scB2b(need(p), { op: m.op, id: m.id, to: m.to, role: m.role, in: m.in, share: m.share, price: m.price, quarters: m.quarters }) }),
    firmScSales: (p, m) => ({ firm: game.firm.scSales(need(p), { op: m.op, mix: m.mix && typeof m.mix === 'object' ? { direkt: m.mix.direkt, haendler: m.mix.haendler, online: m.mix.online, export: m.mix.export } : null, mode: m.mode }) }),
    firmScLogistics: (p, m) => ({ firm: game.firm.scLogistics(need(p), { op: m.op, leg: m.leg, mode: m.mode, offer: m.offer, on: m.on, kind: m.kind, region: m.region, id: m.id, sup: m.sup, days: m.days, over: m.over === true }) }),
    firmScSupplier: (p, m) => ({ firm: game.firm.scSupplier(need(p), { op: m.op, sup: m.sup, kind: m.kind, q: m.q, in: m.in, on: m.on, days: m.days, offer: m.offer, over: m.over === true }) }),
    scIndexView: () => ({ scIndex: game.scIndex?.view() ?? null }),
    firmKey: (p, m) => ({ firm: game.firm.keyPerson(need(p), { op: m.op, id: m.id, to: m.to, role: m.role, over: m.over === true }) }),
    firmBuy: (p, m) => ({ firm: game.firm.buyFirm(need(p), { op: m.op, target: m.target, prem: m.prem, asSub: m.asSub === true }) }),
    ...I.actions(game, need),   // Pressemitteilungen (firminfo.js)
    ...P1.actions(game, need),  // Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz
    ...EXT.actions(game, need),   // [Paket Strategie] firmEsg, firmAbroad, firmSubs, firmLabor
    ...GR.actions(game, need),   // Wachstum über Saisons: firmGrowth
    ...LEG.actions(game, need),   // [Vermächtnis] firmLegacy
    ...NET.actions(game, need),   // Wirtschaftsrat, Mentor (firmnet.js)
    ...RK.actions(game, need),   // firmBank: Antwort auf das Bankgespräch (firmrisk.js)
    firmLiq: (p, m) => ({ firm: ACC.liqRespond(game.firm, need(p), { option: m.option }) }),   // Buchhaltung Stufe 5: Antwort auf eine Liquiditätslücke
    firmRes: (p, m) => ({ firm: ACC.resRelease(game.firm, need(p), { share: Number(m.share) }) }),   // Paket 7: Reserve aus dem Börsengang freigeben
    ...AN.actions(game, need),   // firmAnlass: Vorstandsanlass (firmanlass.js)
    firmGo: (p, m) => ({ firm: G.goSet(game.firm, need(p), { cat: m.cat, style: m.style }) }),   // Paket 5: Geschäftsordnung
  };
  // Schlanke Antworten: Mit {lite: true} lässt die Antwort die festen Kataloge weg (eigene Aktion firmCatalog, wird im
  // Browser zwischengespeichert); mit {rev} und unveränderter Ansicht kommt nur {same: true, rev} zurück.
  for (const [k, fn] of Object.entries(acts)) {
    acts[k] = (p, m) => {
      const r = fn(p, m);
      if (m?.lite && r?.firm && typeof r.firm === 'object') r.firm = liteView(r.firm, m.rev);
      return r;
    };
  }
  return acts;
}
/** Kataloge, die sich im Spiel nicht ändern (firmCatalog) */
const CATALOG_KEYS = ['catalog', 'ctlCatalog', 'hqs', 'legalForms'];
/** Prüfsumme einer Ansicht (FNV-1a über das JSON) – erkennt „nichts geändert“ */
export function viewRev(o) {
  const t = JSON.stringify(o);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(36)}${t.length.toString(36)}`;
}
export function liteView(v, rev = null) {
  const out = { ...v };
  for (const k of CATALOG_KEYS) delete out[k];
  if (out.firm) delete out.sectors;           // Branchenliste und freie Logos nur für die Gründung
  delete out.day;                             // der Tag allein zählt nicht als Änderung
  const r = viewRev(out);
  if (rev && rev === r) return { same: true, rev: r };
  out.rev = r;
  out.day = v.day;
  return out;
}
