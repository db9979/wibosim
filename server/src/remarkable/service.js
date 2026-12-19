// reMarkable-Dienst: Kopplung, Einstellungen, Zeitplan und Versand von Morgenausgabe („Wiborischer Kurier“), Wochenplan und
// den weiteren Unterlagen (Abendbericht, Wochenbericht, Analystenmappe, Börsenprospekt, HV-Einladung, Vorstandsmappe als PDF,
// Handbuch als EPUB) über die reMarkable-Cloud (rmapi.js). Inoffizielle Schnittstelle: Jeder Fehler bleibt hier – das Spiel
// läuft weiter.
//
// Speicher: eigene Tabelle remarkable (je Spieler eine Zeile, JSON). Das Geräte-Token steht NUR verschlüsselt darin (box,
// secretbox.js, Zweck 'remarkable', Besitzer = Spieler-ID). Klartext gibt es nur im Arbeitsspeicher während eines Aufrufs
// und kurz als Datei im privaten Arbeitsordner von rmapi (0700, danach gelöscht). view(), adminView() und diag() geben nie
// box, Token oder Fehlertexte von rmapi heraus – nur Zustände und Zähler.
//
// Warteschlange: global höchstens ein rmapi-Auftrag zugleich; je Spieler und Art höchstens ein Auftrag; nach einem Fehler
// neuer Versuch nach 2, 10, 30 Minuten (BACKOFF_MS), danach aufgegeben. „Kopplung abgelaufen“ beendet alle Aufträge des
// Spielers sofort, setzt den Zustand und schreibt einmal in den Posteingang.
//
// Zeitplan (tick, jede Minute): Morgenausgabe an Handelstagen zur gewählten Uhrzeit (Spielzeit = Echtzeit in der Zeitzone
// der Börse; Vorgabe 30 Minuten vor der Eröffnung), Wochenplan montags, Abendbericht an Handelstagen (Vorgabe 30 Minuten
// nach Handelsschluss, aus), Wochenbericht samstags. Ein verpasster Termin (Server aus) wird bis zu CATCHUP_MS später
// nachgeholt, sonst ausgelassen. Nach Handelsschluss merkt sich der Dienst die Kursursachen des Tages (whySnapshot) für die
// Ausgabe am nächsten Morgen.
// Ereignisse (ebenfalls im Takt, je Ereignis einmal, rec.seen): Börsenprospekt bei neuem Börsengang (eingeschaltet oder
// Aktie auf der Merkliste), HV-Einladung an Aktionäre, Analystenmappe für Depotwerte am Vortag der Quartalszahlen (aus),
// Vorstandsmappe nach dem Bericht der eigenen Firma (aus). Analystenmappe und Handbuch zusätzlich auf Knopfdruck (send).
//
// Formulare des Tages (Einstellung „Formulare täglich mit der Morgenausgabe“): an Handelstagen zur Uhrzeit der
// Morgenausgabe alle Formulare, die an dem Tag Inhalt haben (Ordermappe, Tipp-Bogen, Zeichnungsschein nur bei laufendem
// Börsengang, Stimmzettel nur bei offener Hauptversammlung) – jedes ein eigenes Dokument, zusammen EIN Auftrag
// („formulare“), der als eine Sendung zählt (mit der Morgenausgabe zusammen eine). Vorher wird abgeholt; offene Formulare
// derselben Arten von früheren Tagen gelten danach als erledigt und wandern nach WiBoSim/Formulare/Erledigt (ihre
// Vorschläge bleiben bis zum Verfall bestätigbar). Abholen zusätzlich zu festen Zeiten an Handelstagen (kurz vor der
// Eröffnung, mittags, 30 Minuten vor Schluss).
//
// Tipp-Bogen am Abend (Einstellung „Tipp-Bogen abends“, prefs.tippabend.on, Vorgabe an; wirkt nur mit „Formulare
// täglich“): an Handelstagen zur Uhrzeit des Abendberichts (auch wenn der Abendbericht aus ist; Vorgabe Schluss + 30 =
// 18:00), wenn die Abendrunde des Tippspiels offene Fragen hat – eigener Auftrag „tippabend“, mit dem Abendbericht
// zusammen eine Sendung. Kein doppelter Versand: Ein Tipp-Bogen des Tages enthält nur Fragen, die noch auf keinem
// offenen Tipp-Bogen stehen (formModel skipQids), und nur Fragen mit mindestens 20 Minuten bis zum Tippschluss. Ein
// Tipp-Bogen gilt bis zum spätesten Tippschluss seiner Fragen; je Frage steht ihre Frist auf dem Bogen.
//
// Tipp-Bogen nach Börsenstart (Einstellung „Tipp-Bogen nach Börsenstart“, prefs.tippstart.on, Vorgabe an; nur mit
// „Formulare täglich“): an Handelstagen 15 Minuten nach der Eröffnung (dann steht die Tagesrunde des Tippspiels: „Schließt
// der WIBO-10 höher?“ bis Handelsschluss, Zahlen und Zinsentscheid bis zur nächsten Vorbörse), nur mit neuen Fragen –
// eigener Auftrag „tippstart“, eigene Sendung.
//
// Vor einer Frist abholen: Solange ein Tipp-Bogen offen ist, zusätzlich FETCH_BEFORE_LOCK_MS vor dem nächsten
// Tippschluss einer Frage darauf (z. B. 07:45 vor der Vorbörse um 08:00, 17:15 vor Schluss). Kreuze zu einer Frage,
// die beim Abholen schon geschlossen ist, werden ein verfallener Vorschlag mit Grund („Frage schloss um …“).
//
// Abgelaufene Formulare (Einstellung „Abgelaufene Formulare“, prefs.abgelaufen.mode): „entfernen“ (Vorgabe) löscht
// verfallene, erledigte und abgelöste Formulare mit `rmapi rm` aus WiBoSim/Formulare, „verschieben“ legt sie nach
// WiBoSim/Formulare/Erledigt. Beim Verfall reiht der Takt dafür sofort einen eigenen Auftrag „aufraeumen“ ein (zählt
// nicht zur Tagesgrenze; Warteschlange, Abstand und Wiederholungen wie jeder Auftrag). Die Vorschläge im Spiel bleiben.
// Mappen (Analystenmappe usw.) sind Lesestoff und werden dabei nie gelöscht.
//
// Beschlussbogen (Hebel der eigenen Firma, beschluss.js): kommt mit jeder Vorstandsmappe in WiBoSim/Formulare (im selben
// Auftrag, keine eigene Sendung) und auf Wunsch täglich mit den Formularen des Tages (Einstellung beschluss.on, Vorgabe
// aus; wirkt auch ohne „Formulare täglich“). Nur für den Vorstand, nur wenn es gerade Hebel gibt.
//
// Ordner auf dem Gerät (SUB): WiBoSim/Zeitung (Morgenausgabe, Wochenplan, Abend- und Wochenbericht), WiBoSim/Mappen
// (Analystenmappe, Prospekt, HV-Einladung, Vorstandsmappe), WiBoSim/Formulare (nur offene), WiBoSim/Formulare/Erledigt,
// WiBoSim/Tagebuch (Vorlage und eigene Notizbücher), WiBoSim/Handbuch. Ordner legt der Versand bei Bedarf an (mkdir).
// Einmalig je Kopplung (rec.dirs) verschiebt der erste Auftrag die Dokumente der früheren flachen Ablage in /WiBoSim mit
// `rmapi mv` in ihren Ordner – fehlertolerant (was nicht klappt, bleibt liegen und wird am alten Ort weiter abgeholt).
//
// Drosselung: höchstens N Sendungen je Spieler und Tag (Spielleitung remarkableDailyMax, Vorgabe 6; der Spieler kann
// weniger wählen). Es zählt jeder eingereihte Auftrag außer dem Testversand – auch die Mappe auf Knopfdruck.
// PDF-Satz im Worker-Thread (pdfjob.js): Der Hauptthread baut nur das Modell (wenige Millisekunden).
import { seal, open, secretReady, keyId } from '../secretbox.js';
import { tzParts, isTradingDate } from '../calendar.js';
import { exchangeCode, runRmapi, withRmapiDir, cleanStale, rmapiBin, configText, parseConfig, RmError, kindText, CONNECT_URL, CALL_TIMEOUT_MS } from './rmapi.js';
import { kurierModel, wochenplanModel, whySnapshot, isoWeek } from './kurier.js';
import { DEVICES, DEVICE_IDS, kurierImages, pdfReady, einkPhoto } from './pdf.js';
import { abendModel, wochenberichtModel, mappeModel, prospektModel, hvModel, vorstandModel } from './docs.js';
import { renderPdf } from './pdfjob.js';
import { handbuchEpub } from './epub.js';
import { VERSION } from '../version.js';
import { sceneJpeg } from '../eink/sceneart.js';
import { FORM_KINDS, CHECK_KINDS, FORM_ID_RE, formModel, formLayout, formDocName, newFormId, diaryGuides } from './formulare.js';
import { readDoc, evaluate, pageSvg, diaryMapping } from './rueck.js';
import { build as buildProps, merge as mergeProps, live as liveProp, execute as execProp, summary as propSummary, OPEN_STATES } from './vorschlaege.js';
import { mappeFormModel, shiftLayout, checkPages, tradingDeadline } from './formulare.js';
import { weekRange, dayLabel, WEEK_PAGES_MAX } from './wochennotizen.js';
import fs from 'node:fs';
import path from 'node:path';

export const FOLDER = 'WiBoSim';
/** Unterordner im Ordner WiBoSim */
export const SUB = Object.freeze({ zeitung: 'Zeitung', mappen: 'Mappen', formulare: 'Formulare', erledigt: 'Formulare/Erledigt', tagebuch: 'Tagebuch', handbuch: 'Handbuch' });
/** Ordner je Art */
export const DIR_OF = Object.freeze({
  kurier: SUB.zeitung, woche: SUB.zeitung, abend: SUB.zeitung, wochenbericht: SUB.zeitung,
  mappe: SUB.mappen, prospekt: SUB.mappen, hv: SUB.mappen, vorstand: SUB.mappen, handbuch: SUB.handbuch,
  ordermappe: SUB.formulare, zeichnung: SUB.formulare, tippbogen: SUB.formulare, stimmzettel: SUB.formulare, tagebuch: SUB.tagebuch,
  beschluss: SUB.formulare,
  // Analystenmappe mit Ankreuzseite: bleibt als Mappe in WiBoSim/Mappen (dort wird sie auch abgeholt)
  analyse: SUB.mappen,
});
/** Pfad auf dem Gerät ('' = Ordner WiBoSim selbst, frühere flache Ablage) */
export const dirPath = (sub) => (sub ? `/${FOLDER}/${sub}` : `/${FOLDER}`);
export const KINDS = ['kurier', 'woche', 'abend', 'wochenbericht', 'mappe', 'prospekt', 'hv', 'vorstand', 'handbuch'];
/** Formulare zum Ankreuzen und die Tagebuch-Vorlage (Schritt 3, Rückkanal) – eigene Aufträge, zählen zur Tagesgrenze */
export const FORMS = ['ordermappe', 'zeichnung', 'tippbogen', 'stimmzettel', 'tagebuch', 'beschluss'];
export const KIND_NAME = {
  kurier: 'Morgenausgabe', woche: 'Wochenplan', abend: 'Abendbericht', wochenbericht: 'Wochenbericht', mappe: 'Analystenmappe',
  prospekt: 'Börsenprospekt', hv: 'HV-Einladung', vorstand: 'Vorstandsmappe', handbuch: 'Handbuch',
  ordermappe: 'Ordermappe', zeichnung: 'Zeichnungsschein', tippbogen: 'Tipp-Bogen', stimmzettel: 'Stimmzettel', tagebuch: 'Tagebuch-Vorlage',
  abholen: 'Formulare abholen', formulare: 'Formulare des Tages',
  beschluss: 'Beschlussbogen',
  analyse: 'Analystenmappe',
  tippabend: 'Tipp-Bogen am Abend', tippstart: 'Tipp-Bogen nach Börsenstart', ersatz: 'Neues Formular nach dem Bestätigen', aufraeumen: 'Abgelaufene Formulare wegräumen',
};
/** Einstellung „Abgelaufene Formulare“ */
export const EXPIRED_MODES = ['entfernen', 'verschieben'];
/** Format des Handbuchs auf dem Gerät: PDF (Seiten je Gerät, Vorgabe) oder EPUB (E-Book) */
export const HANDBUCH_FORMATS = ['pdf', 'epub'];
/** Abholen vor dem Tippschluss einer Frage auf einem offenen Tipp-Bogen */
export const FETCH_BEFORE_LOCK_MS = 15 * 60_000;
/** Formulare des Tages: Arten in dieser Reihenfolge (nur wenn es Inhalt gibt) */
export const DAILY_FORMS = ['ordermappe', 'tippbogen', 'zeichnung', 'stimmzettel'];
/** Abholen zu festen Zeiten an Handelstagen: Minuten vor der Eröffnung bzw. vor Schluss, dazu mittags */
export const FETCH_BEFORE_OPEN = 10, FETCH_BEFORE_CLOSE = 30, FETCH_NOON = 12 * 60;
const FETCH_SLOT_SKIP_MS = 10 * 60_000;   // gerade erst abgeholt: Termin entfällt
/** Rückkanal: Abholen höchstens alle FETCH_MIN_MS (zyklisch), nach Leerlauf bis FETCH_MAX_MS; Knopf gedrosselt */
export const FETCH_MIN_MS = 15 * 60_000;
export const FETCH_MAX_MS = 2 * 3_600_000;
const FETCH_BTN_MAX = 6, FETCH_BTN_WINDOW = 3_600_000, FETCH_BTN_GAP = 60_000;
/** Größe eines heruntergeladenen Dokuments höchstens (Byte) */
export const DOC_MAX_BYTES = 20 * 1024 * 1024;
const FORMS_KEEP = 40;            // je Spieler höchstens so viele Formulare (älteste abgeschlossene zuerst weg)
const DIARY_KEEP = 120;           // Tagebuchseiten je Spieler
const DIARY_FOLDER = SUB.tagebuch;
const OM_INCLUDE_MAX = 5, OM_INCLUDE_DAYS = 5;   // „morgen in die Ordermappe“: höchstens so viele, so viele Handelstage   // Unterordner für die Vorlage und eigene Notizbücher
export const ERLEDIGT_KEEP = 30;     // erledigte Formulare im Ordner Formulare/Erledigt höchstens
const ARCHIVE_PER_JOB = 10;          // je Auftrag höchstens so viele Formulare nach Erledigt verschieben
/** Arten mit festem Termin (Uhrzeit) bzw. mit Bezug (Aktie, Börsengang, Versammlung) */
/** Tipp-Bogen als eigener Auftrag (abends mit dem Abendbericht, nach Börsenstart allein) */
const TIP_JOBS = new Set(['tippabend', 'tippstart']);
/** Tipp-Bogen nach Börsenstart: so viele Minuten nach der Eröffnung (dann steht die Tagesrunde des Tippspiels) */
const TIPSTART_AFTER_OPEN_MIN = 15;
/** Arten, die nach dem Bestätigen (alle Vorschläge entschieden) durch ein leeres Formular ersetzt werden */
const RENEW_KINDS = new Set(['ordermappe', 'zeichnung', 'tippbogen', 'stimmzettel', 'beschluss']);
export const TIMED = ['kurier', 'woche', 'abend', 'wochenbericht'];
const WITH_REF = new Set(['mappe', 'prospekt', 'hv', 'vorstand']);
/** auf Knopfdruck erlaubt (zählen zur Tagesgrenze) */
export const ON_DEMAND = ['mappe', 'handbuch'];
export const DAILY_DEFAULT = 6;
const SEEN_MAX = 60;
export const BACKOFF_MS = [2 * 60_000, 10 * 60_000, 30 * 60_000];
export const CATCHUP_MS = 3 * 3_600_000;
export const KEEP_DEFAULT = 7;
export const KEEP_MAX = 30;
const PAIR_MAX = 5, PAIR_WINDOW = 3_600_000;           // Kopplungsversuche je Spieler und Stunde
const TEST_MAX = 3, TEST_WINDOW = 3_600_000;           // Testversand je Spieler und Stunde
const TEST_GAP = 60_000;                               // … und mindestens so viel Abstand
const PREVIEW_MAX = 10, PREVIEW_WINDOW = 600_000;      // Vorschau-PDFs je Spieler in zehn Minuten
const PREVIEW_CACHE_MS = 5 * 60_000;
const HB_CACHE_MAX = 4;   // gesetzte Handbücher (je Gerät und Tag) im Speicher
const PUT_BIG_MS = 4 * 60_000;   // Zeitlimit beim Hochladen großer Dateien (Handbuch)
const DAY = 86_400_000;
const VALID_DAYS_TEXT = 'zum dritten Handelstag';   // ältere gespeicherte Formulare ohne validText

const SCHEMA = `CREATE TABLE IF NOT EXISTS remarkable (
  player TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
)`;
// Formulare (mit Lage der Kästchen, Erkennung und Vorschlägen) und Tagebuchseiten (SVG der Striche) – keine Geheimnisse
const SCHEMA_FORMS = `CREATE TABLE IF NOT EXISTS rm_forms (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
)`;
const SCHEMA_DIARY = `CREATE TABLE IF NOT EXISTS rm_diary (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  date TEXT,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
)`;

const hhmm = (s) => { const m = /^(\d{2}):(\d{2})$/.exec(String(s ?? '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const fmtMin = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const wdOf = (p) => new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
const ymd = (p) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;

/** Vorgaben je Spieler (Uhrzeiten in der Zeitzone der Börse) */
export function defaultPrefs(cfg = {}) {
  const open = hhmm(cfg.openTime) ?? 9 * 60;
  const close = hhmm(cfg.closeTime) ?? 17 * 60 + 30;
  return {
    kurier: { on: true, time: fmtMin(Math.max(0, open - 30)) },
    woche: { on: true, time: '07:00' },
    abend: { on: false, time: fmtMin(Math.min(23 * 60 + 59, close + 30)) },
    wochenbericht: { on: true, time: '09:00' },
    mappe: { auto: false },
    prospekt: { on: false },
    hv: { on: true },
    vorstand: { on: false, monthly: false },
    // Formulare täglich mit der Morgenausgabe: für bestehende Kopplungen aus (niemand wird überrascht), neue Kopplungen
    // bekommen es eingeschaltet (pair)
    formulare: { on: false },
    // Beschlussbogen täglich mit der Morgenausgabe (nur Vorstand einer eigenen Firma): aus
    beschluss: { on: false },
    // Tipp-Bogen am Abend (nur zusammen mit „Formulare täglich“): an
    tippabend: { on: true },
    // kurzer Tipp-Bogen nach Börsenstart (Tagesrunde des Tippspiels, nur zusammen mit „Formulare täglich“): an
    tippstart: { on: true },
    // abgelaufene, erledigte und abgelöste Formulare vom Gerät entfernen (oder nach Formulare/Erledigt verschieben)
    abgelaufen: { mode: 'entfernen' },
    // Handbuch als PDF (feste Seiten im Format des Geräts, Inhaltsverzeichnis mit Seitenzahlen) oder EPUB
    handbuch: { format: 'pdf' },
    dev: 'move', keep: KEEP_DEFAULT, limit: null,
  };
}

/** gespeicherte Einstellungen mit den Vorgaben ergänzen (ältere Einträge kennen nur Kurier und Wochenplan) */
export function mergePrefs(stored, cfg = {}) {
  const d = defaultPrefs(cfg);
  const s = stored && typeof stored === 'object' ? stored : {};
  const out = { ...d, ...s };
  for (const k of Object.keys(d)) if (d[k] && typeof d[k] === 'object') out[k] = { ...d[k], ...(s[k] && typeof s[k] === 'object' ? s[k] : {}) };
  return out;
}

/** Einstellungen aus der Anfrage prüfen (unbekanntes bleibt wie es war) */
export function cleanPrefs(body, cur) {
  const out = structuredClone(cur);
  const b = body && typeof body === 'object' ? body : {};
  if (b.formulare && typeof b.formulare === 'object' && typeof b.formulare.on === 'boolean') out.formulare = { ...(out.formulare ?? {}), on: b.formulare.on };
  if (b.beschluss && typeof b.beschluss === 'object' && typeof b.beschluss.on === 'boolean') out.beschluss = { ...(out.beschluss ?? {}), on: b.beschluss.on };
  if (b.tippabend && typeof b.tippabend === 'object' && typeof b.tippabend.on === 'boolean') out.tippabend = { ...(out.tippabend ?? {}), on: b.tippabend.on };
  if (b.tippstart && typeof b.tippstart === 'object' && typeof b.tippstart.on === 'boolean') out.tippstart = { ...(out.tippstart ?? {}), on: b.tippstart.on };
  if (b.abgelaufen && typeof b.abgelaufen === 'object' && b.abgelaufen.mode !== undefined) {
    if (!EXPIRED_MODES.includes(b.abgelaufen.mode)) throw Object.assign(new Error('Abgelaufene Formulare: entfernen oder verschieben'), { status: 400 });
    out.abgelaufen = { ...(out.abgelaufen ?? {}), mode: b.abgelaufen.mode };
  }
  if (b.handbuch && typeof b.handbuch === 'object' && b.handbuch.format !== undefined) {
    if (!HANDBUCH_FORMATS.includes(b.handbuch.format)) throw Object.assign(new Error('Handbuch: PDF oder EPUB'), { status: 400 });
    out.handbuch = { ...(out.handbuch ?? {}), format: b.handbuch.format };
  }
  for (const k of KINDS) {
    const x = b[k];
    if (!x || typeof x !== 'object' || !out[k]) continue;
    for (const f of ['on', 'auto', 'monthly']) if (f in out[k] && typeof x[f] === 'boolean') out[k][f] = x[f];
    if (x.time !== undefined && 'time' in out[k]) {
      if (hhmm(x.time) === null) throw Object.assign(new Error('Uhrzeit bitte als HH:MM'), { status: 400 });
      out[k].time = String(x.time);
    }
  }
  if (b.dev !== undefined) {
    if (!DEVICE_IDS.includes(b.dev)) throw Object.assign(new Error('Unbekanntes Gerät'), { status: 400 });
    out.dev = b.dev;
  }
  if (b.keep !== undefined) {
    const n = Number(b.keep);
    if (!Number.isInteger(n) || n < 1 || n > KEEP_MAX) throw Object.assign(new Error(`Aufbewahren: 1 bis ${KEEP_MAX} Ausgaben`), { status: 400 });
    out.keep = n;
  }
  if (b.limit !== undefined) {
    if (b.limit === null || b.limit === '') out.limit = null;
    else {
      const n = Number(b.limit);
      if (!Number.isInteger(n) || n < 1 || n > 50) throw Object.assign(new Error('Tagesgrenze: 1 bis 50 Sendungen'), { status: 400 });
      out.limit = n;
    }
  }
  return out;
}

/** Dateiname auf dem Gerät (ohne .pdf) – zugleich Erkennung der eigenen Ausgaben beim Aufräumen */
export const docName = {
  kurier: (key) => `Wiborischer Kurier ${key}`,
  woche: (key) => `Wochenplan ${key}`,
  abend: (key) => `Abendbericht ${key}`,
  wochenbericht: (key) => `Wochenbericht ${key}`,
  mappe: (key) => `Analystenmappe ${key}`,          // key: "SYM JJJJ-MM-TT"
  prospekt: (key) => `Börsenprospekt ${key}`,
  hv: (key) => `HV-Einladung ${key}`,
  vorstand: (key) => `Vorstandsmappe ${key}`,
  handbuch: () => 'WiBoSim Handbuch',
  // Formulare: der Schlüssel ist schon der ganze Name (formulare.js formDocName)
  ordermappe: (key) => key, zeichnung: (key) => key, tippbogen: (key) => key, stimmzettel: (key) => key, tagebuch: (key) => key,
  beschluss: (key) => key,
};
const D = '\\d{4}-\\d{2}-\\d{2}', SYM = '[A-Z0-9.]{1,16}';
export const OWN_RE = {
  kurier: new RegExp(`^Wiborischer Kurier ${D}$`), woche: /^Wochenplan \d{4}-KW\d{2}$/,
  abend: new RegExp(`^Abendbericht ${D}$`), wochenbericht: /^Wochenbericht \d{4}-KW\d{2}$/,
  // Analystenmappe: ab der Ankreuzseite mit Formular-ID am Ende („Analystenmappe SYM JJJJ-MM-TT AM-7K3QX“)
  mappe: new RegExp(`^Analystenmappe ${SYM} ${D}( AM-[A-HJ-NP-Z2-9]{5})?$`), prospekt: new RegExp(`^Börsenprospekt ${SYM} ${D}$`),
  hv: new RegExp(`^HV-Einladung ${SYM} ${D}$`), vorstand: new RegExp(`^Vorstandsmappe ${SYM} ${D}$`),
  handbuch: /^WiBoSim Handbuch$/,
  // Formulare und Tagebuch räumt der Versand nie weg – darin stehen die Eintragungen des Spielers (nur erledigte Formulare
  // im Ordner Formulare/Erledigt über ERLEDIGT_KEEP hinaus)
};
/** Namen der Formulare zum Ankreuzen und der Tagebuch-Vorlage (formulare.js formDocName) */
export const FORM_NAME_RE = new RegExp(`^(Ordermappe|Zeichnungsschein|Tipp-Bogen|Stimmzettel|Beschlussbogen) ${D} (OM|ZS|TB|SZ|BB)-[A-HJ-NP-Z2-9]{5}$`);
export const DIARY_NAME_RE = new RegExp(`^WiBoSim Tagebuch ${D}$`);
/** Datumsstempel am Ende des Namens (zum Sortieren beim Aufräumen; Aktienkürzel zählen nicht) */
const stampOf = (name) => /(\d{4}-(?:\d{2}-\d{2}|KW\d{2}))(?: [A-Z]{2}-[A-HJ-NP-Z2-9]{5})?$/.exec(name)?.[1] ?? '';
const byStamp = (a, b) => (stampOf(a) < stampOf(b) ? -1 : stampOf(a) > stampOf(b) ? 1 : a < b ? -1 : a > b ? 1 : 0);
export { byStamp };

export class Remarkable {
  /**
   * @param {any} g Spiel
   * @param {{store: any, env?: any, enabled?: () => boolean, cfg?: () => any, fetch?: any, tmpBase?: string,
   *          timeoutMs?: number, render?: (p: any, kind: string, dev: string) => Promise<{pdf: Buffer, name: string}>}} o
   */
  constructor(g, { store, env = process.env, enabled = () => true, cfg = () => g.cfg ?? {}, fetch, tmpBase, timeoutMs = CALL_TIMEOUT_MS, render, playerGapMs = 30_000, inlinePdf = false } = {}) {
    this.g = g;
    this.env = env;
    this.enabled = enabled;
    this.cfg = cfg;
    this.fetch = fetch;
    this.tmpBase = tmpBase;
    this.timeoutMs = timeoutMs;
    this.hbCache = new Map();
    this.renderFn = render ?? null;
    this.playerGapMs = playerGapMs;   // Drosselung: Abstand zwischen zwei Aufträgen desselben Spielers
    this.inlinePdf = inlinePdf;       // true: Satz im Hauptthread (Tests); sonst Worker-Thread
    this.db = store.db;
    this.db.exec(SCHEMA);
    this.db.exec(SCHEMA_FORMS);
    this.db.exec(SCHEMA_DIARY);
    this.db.exec('CREATE INDEX IF NOT EXISTS rm_diary_player ON rm_diary (player, date)');
    this.q = {
      all: this.db.prepare('SELECT player, data FROM remarkable'),
      put: this.db.prepare('INSERT INTO remarkable (player, data, updated) VALUES (?, ?, ?) ON CONFLICT(player) DO UPDATE SET data = excluded.data, updated = excluded.updated'),
      del: this.db.prepare('DELETE FROM remarkable WHERE player = ?'),
      fAll: this.db.prepare('SELECT id, data FROM rm_forms'),
      fPut: this.db.prepare('INSERT INTO rm_forms (id, player, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated'),
      fDel: this.db.prepare('DELETE FROM rm_forms WHERE id = ?'),
      fDelP: this.db.prepare('DELETE FROM rm_forms WHERE player = ?'),
      dPut: this.db.prepare('INSERT INTO rm_diary (id, player, date, data, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET date = excluded.date, data = excluded.data, updated = excluded.updated'),
      dList: this.db.prepare('SELECT id, date, data, updated FROM rm_diary WHERE player = ? AND (? = \'\' OR date LIKE ? || \'%\') ORDER BY date DESC, updated DESC LIMIT ?'),
      dCount: this.db.prepare('SELECT COUNT(*) AS n FROM rm_diary WHERE player = ?'),
      dTrim: this.db.prepare('DELETE FROM rm_diary WHERE player = ? AND id NOT IN (SELECT id FROM rm_diary WHERE player = ? ORDER BY updated DESC LIMIT ?)'),
      dDelP: this.db.prepare('DELETE FROM rm_diary WHERE player = ?'),
      dGet: this.db.prepare('SELECT data FROM rm_diary WHERE id = ? AND player = ?'),
    };
    /** @type {Map<string, any>} Formulare (id → Datensatz) */
    this.forms = new Map();
    for (const r of this.q.fAll.all()) { try { const f = JSON.parse(r.data); if (f?.id) this.forms.set(f.id, f); } catch { /* beschädigt */ } }
    /** @type {Map<string, any>} */
    this.recs = new Map();
    for (const r of this.q.all.all()) { try { this.recs.set(r.player, JSON.parse(r.data)); } catch { /* beschädigt: Spieler koppelt neu */ } }
    /** @type {any[]} */
    this.queue = [];
    this.busy = null;              // laufender Auftrag {pid, kind}
    this.running = null;           // sein Versprechen
    this.hits = new Map();         // Drosselung: `${art}:${pid}` → [ts]
    this.lastJob = new Map();      // pid → Ende des letzten Auftrags
    this.previews = new Map();     // `${pid}:${kind}:${dev}` → {at, pdf, name}
    this.snap = null;              // Kursursachen vom letzten Handelsschluss
    this.stats = { kopplungen: 0, entkoppelt: 0, versendet: 0, fehler: 0, abgelaufen: 0, wiederholt: 0, aufgegeben: 0, vorschau: 0, aufrufe: 0, aufraeumen: 0, gedrosselt: 0, fehlerArten: {}, jeArt: {}, satzMs: 0, satzMaxMs: 0,
      abgeholt: 0, heruntergeladen: 0, unveraendert: 0, vorschlaege: 0, bestaetigt: 0, verworfen: 0, verfallen: 0, tagebuchSeiten: 0, dokFehler: 0, verschoben: 0, erledigtVerschoben: 0, abholTermine: 0,
      abholFristen: 0, entfernt: 0, tippZuSpaet: 0, ersetzt: 0 };
    this.binOk = null;             // Programm vorhanden? (zwischengespeichert)
    cleanStale(tmpBase);           // Arbeitsordner eines abgestürzten Laufs
    this.autoPump = false;         // routes/remarkable.js schaltet es ein
  }

  now() { return this.g.clock?.now?.() ?? Date.now(); }
  #save(pid) {
    const r = this.recs.get(pid);
    if (r) this.q.put.run(pid, JSON.stringify(r), Date.now());
    else this.q.del.run(pid);
  }
  #limit(kind, pid, max, windowMs) {
    const key = `${kind}:${pid}`, t = Date.now();
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (list.length >= max) { this.hits.set(key, list); return false; }
    list.push(t);
    this.hits.set(key, list);
    return true;
  }
  binReady() {
    if (this.binOk === null || Date.now() - (this.binOk.at ?? 0) > 600_000) {
      let ok = false;
      try { fs.accessSync(rmapiBin(this.env), fs.constants.X_OK); ok = true; } catch { ok = false; }
      this.binOk = { ok, at: Date.now() };
    }
    return this.binOk.ok;
  }
  /** Warum der Dienst nicht nutzbar ist ('' = nutzbar) – ohne Einzelheiten des Servers */
  unavailable() {
    if (!this.enabled()) return 'Die Spielleitung hat die reMarkable-Anbindung ausgeschaltet.';
    if (!secretReady(this.env)) return 'Auf dem Server ist noch kein Schlüssel für Zugangsdaten eingerichtet (Spielleitung: WIBOSIM_SECRET_KEY).';
    if (!this.binReady()) return 'Das Programm für die reMarkable-Cloud fehlt auf dem Server.';
    return '';
  }

  /** Einstellungen eines Eintrags (mit Vorgaben ergänzt) */
  prefsOf(rec) { return mergePrefs(rec?.prefs, this.cfg()); }
  /** Uhrzeit (Minuten) des Tipp-Bogens nach Börsenstart: Eröffnung + TIPSTART_AFTER_OPEN_MIN */
  tipStartMin() { return Math.min(23 * 60 + 59, (hhmm(this.cfg().openTime) ?? 9 * 60) + TIPSTART_AFTER_OPEN_MIN); }
  /** Tagesgrenze für einen Spieler: Wahl des Spielers, höchstens der Wert der Spielleitung */
  dailyMax(rec) {
    const adm = Number(this.cfg().remarkableDailyMax);
    const max = Number.isInteger(adm) && adm >= 1 ? adm : DAILY_DEFAULT;
    const own = rec?.prefs?.limit;
    return Number.isInteger(own) && own >= 1 ? Math.min(own, max) : max;
  }
  /** heute (Zeitzone der Börse) bereits eingereihte Sendungen */
  dailyUsed(rec, ts = this.now()) {
    const day = ymd(tzParts(ts, this.cfg().timezone ?? 'Europe/Berlin'));
    return rec?.daily?.day === day ? rec.daily.n : 0;
  }

  // ---------------------------------------------------------------- Ansicht
  /** Sicht für den Spieler: nie Token, nie Fehlertexte von rmapi */
  view(p) {
    const r = this.recs.get(p.id);
    const cfg = this.cfg();
    const prefs = this.prefsOf(r);
    const pending = this.queue.filter((j) => j.pid === p.id).map((j) => ({ kind: j.kind, name: KIND_NAME[j.kind], test: !!j.test, tries: j.tries, at: j.notBefore }));
    if (this.busy?.pid === p.id) pending.unshift({ kind: this.busy.kind, name: KIND_NAME[this.busy.kind], test: !!this.busy.test, tries: this.busy.tries, at: 0, running: true });
    return {
      available: !this.unavailable(), reason: this.unavailable(),
      paired: !!r?.box, pairedAt: r?.pairedAt ?? null,
      state: r?.box ? (r.state ?? 'ok') : 'frei',
      stateText: r?.box ? stateText(r) : '',
      prefs, folder: FOLDER, subfolders: SUB, keepMax: KEEP_MAX, sorted: (r?.dirs?.v ?? 0) >= 1,
      devices: DEVICE_IDS.map((id) => ({ id, label: DEVICES[id].label })),
      last: r?.last ?? {}, sent: r?.sent ?? null, lastError: r?.err ? { kind: r.err.kind, at: r.err.at, text: kindText(r.err.kind) } : null,
      pending, connectUrl: CONNECT_URL, openTime: cfg.openTime ?? '09:00', closeTime: cfg.closeTime ?? '17:30', tz: cfg.timezone ?? 'Europe/Berlin',
      kinds: KINDS.map((k) => ({ id: k, label: KIND_NAME[k] })),
      founder: this.g.firm?.firmOf?.(p.id)?.owner === p.id,   // Beschlussbogen (nur Vorstand einer eigenen Firma)
      daily: { used: this.dailyUsed(r), max: this.dailyMax(r), adminMax: this.dailyMax(null) },
    };
  }

  // ---------------------------------------------------------------- Kopplung
  /** Einmalcode gegen Geräte-Token tauschen und verschlüsselt ablegen */
  async pair(p, code) {
    const why = this.unavailable();
    if (why) throw Object.assign(new Error(why), { status: 503 });
    if (!this.#limit('pair', p.id, PAIR_MAX, PAIR_WINDOW)) throw Object.assign(new Error('Zu viele Kopplungsversuche – bitte in einer Stunde erneut.'), { status: 429 });
    let token;
    try {
      token = await exchangeCode(code, { fetch: this.fetch, env: this.env });
    } catch (e) {
      const kind = e instanceof RmError ? e.kind : 'fehler';
      this.#count(kind);
      throw Object.assign(new Error(e instanceof RmError ? e.message : kindText('fehler')), { status: kind === 'code' ? 400 : 502 });
    }
    const old = this.recs.get(p.id);
    const rec = {
      box: seal('remarkable', p.id, configText({ devicetoken: token }), this.env), key: keyId(this.env),
      pairedAt: this.now(), state: 'ok', prefs: old?.prefs ?? { ...defaultPrefs(this.cfg()), formulare: { on: true } }, last: old?.last ?? {}, sent: null, err: null, n: 0,
    };
    token = null;
    this.recs.set(p.id, rec);
    this.#save(p.id);
    this.stats.kopplungen++;
    return this.view(p);
  }

  /** Kopplung lösen: Token, Einstellungen und Aufträge löschen (private Arbeitsordner gibt es nur während eines Aufrufs) */
  unpair(p) {
    const had = this.recs.has(p.id);
    this.recs.delete(p.id);
    this.queue = this.queue.filter((j) => j.pid !== p.id);
    for (const k of [...this.previews.keys()]) if (k.startsWith(`${p.id}:`)) this.previews.delete(k);
    this.#save(p.id);
    this.#dropPlayerData(p.id);
    if (had) this.stats.entkoppelt++;
    return had;
  }

  setPrefs(p, body) {
    const r = this.recs.get(p.id);
    if (!r) throw Object.assign(new Error('Erst koppeln'), { status: 409 });
    r.prefs = cleanPrefs(body, this.prefsOf(r));
    this.#save(p.id);
    return this.view(p);
  }

  // ---------------------------------------------------------------- Ausgaben erzeugen
  /** Schlüssel der Ausgabe (Tag bzw. Kalenderwoche) für einen Zeitpunkt */
  editionKey(kind, ts = this.now()) {
    const t = tzParts(ts, this.cfg().timezone ?? 'Europe/Berlin');
    if (kind === 'woche') {
      // Montag dieser Woche bestimmt Jahr und Woche
      const mon = tzParts(ts - ((wdOf(t) + 6) % 7) * DAY, this.cfg().timezone ?? 'Europe/Berlin');
      const w = isoWeek(mon);
      const y = mon.m === 1 && w > 50 ? mon.y - 1 : mon.m === 12 && w === 1 ? mon.y + 1 : mon.y;
      return `${y}-KW${String(w).padStart(2, '0')}`;
    }
    return ymd(t);
  }

  /**
   * Unterlage für einen Spieler bauen: Modell im Hauptthread, Satz im Worker (pdfjob.js); Handbuch als EPUB.
   * @returns {Promise<{pdf: Buffer, name: string, ext: 'pdf'|'epub', pages: number}>}
   */
  async render(p, kind, dev, key = this.editionKey(kind), ref = null, form = null, { format } = {}) {
    const hbFormat = kind === 'handbuch' ? this.handbuchFormat(p, format) : null;
    if (this.renderFn) return { ext: hbFormat === 'epub' ? 'epub' : 'pdf', ...(await this.renderFn(p, kind, dev, key, ref)) };
    if (FORMS.includes(kind)) {
      // Formular: Inhalt und Lage der Kästchen stehen fest (beim Anlegen gespeichert) – ein neuer Versuch ergibt dasselbe PDF
      const f = this.forms.get(ref);
      if (!f) throw Object.assign(new Error('Formular nicht mehr vorhanden'), { status: 404 });
      if (!(await pdfReady())) throw new RmError('fehler', 'PDF-Erzeugung auf dem Server nicht verfügbar.');
      const r = await renderPdf(kind, { ...f.model, layout: f.layout }, { dev: f.dev, inline: this.inlinePdf });
      return { pdf: r.pdf, name: f.name, ext: 'pdf', pages: r.pages };
    }
    const now = this.now();
    if (kind === 'handbuch' && hbFormat === 'epub') {
      const r = handbuchEpub({ version: VERSION.version, now });
      return { pdf: r.epub, name: docName.handbuch(key), ext: 'epub', pages: r.chapters };
    }
    if (!(await pdfReady())) throw new RmError('fehler', 'PDF-Erzeugung auf dem Server nicht verfügbar.');
    const g = this.g;
    let m;
    const imgs = {};
    switch (kind) {
      case 'kurier':
        m = kurierModel(g, p, { now, snap: this.snap });
        for (const x of kurierImages(m, dev)) {
          // Foto vom Bildmodell zum Aufmacher (imagegen.js): in Graustufen für E-Ink; geht das nicht, das gezeichnete Bild
          if (x.photo) {
            try { const raw = g.imagegen?.file?.(x.photo); if (raw) { imgs[x.key] = einkPhoto(raw, x.w, x.h); continue; } } catch { /* gezeichnetes Bild */ }
            delete m.lead.photo;
          }
          try { imgs[x.key] = x.plan ? await sceneJpeg(x.plan, x.w, x.h) : null; } catch { imgs[x.key] = null; }
        }
        break;
      case 'woche': m = wochenplanModel(g, p, { now }); break;
      case 'abend': m = abendModel(g, p, { now }); break;
      case 'wochenbericht':
        m = wochenberichtModel(g, p, { now });
        m.diary = this.diaryWeek(p, { key: this.editionKey('kurier', now), limit: WEEK_PAGES_MAX });   // „Deine Woche in Notizen“
        break;
      case 'mappe':
        if (form) return this.#renderMappeForm(form, key);
        m = mappeModel(g, ref, p, { now });
        m.form = { model: mappeFormModel(g, p, m, { now }), layout: null };   // Vorschau: Ankreuzseite mit Beispiel-ID
        m.form.layout = formLayout(m.form.model, dev);
        break;
      case 'prospekt': m = prospektModel(g, ref, p, { now }); break;
      case 'hv': m = hvModel(g, ref, p, { now }); break;
      case 'vorstand': m = vorstandModel(g, p, { now }); break;
      case 'handbuch': { const t = tzParts(now, this.cfg().timezone ?? 'Europe/Berlin'); m = { version: VERSION.version, date: `${String(t.d).padStart(2, '0')}.${String(t.m).padStart(2, '0')}.${t.y}` }; break; }
      default: throw Object.assign(new Error('Unbekannte Unterlage'), { status: 400 });
    }
    // Handbuch: für alle Spieler gleich (Version, Gerät, Datum) – einmal setzen, danach aus dem Zwischenspeicher
    const hbKey = kind === 'handbuch' ? `${m.version}|${dev}|${m.date}` : null;
    const hit = hbKey ? this.hbCache.get(hbKey) : null;
    if (hit) { this.stats.handbuchCache = (this.stats.handbuchCache ?? 0) + 1; return { pdf: hit.pdf, name: docName[kind](key), ext: 'pdf', pages: hit.pages }; }
    const t = performance.now();
    const r = await renderPdf(kind, m, { dev, imgs, inline: this.inlinePdf });
    if (hbKey) {
      this.hbCache.set(hbKey, { pdf: r.pdf, pages: r.pages });
      while (this.hbCache.size > HB_CACHE_MAX) this.hbCache.delete(this.hbCache.keys().next().value);
    }
    const ms = Math.round(performance.now() - t);
    this.stats.satzMs += ms; this.stats.satzMaxMs = Math.max(this.stats.satzMaxMs, ms);
    return { pdf: r.pdf, name: docName[kind](key), ext: 'pdf', pages: r.pages };
  }

  /** Bezug für die Vorschau, wenn keiner angegeben ist (eigene Werte zuerst) */
  #previewRef(p, kind, ref) {
    const g = this.g;
    if (kind === 'mappe') {
      const sym = String(ref ?? '').trim().toUpperCase();
      if (sym) return sym;
      const held = Object.entries(p.positions ?? {}).find(([sy, x]) => x?.qty > 0 && g.stocks?.get(sy)?.kind === 'stock')?.[0];
      return held ?? (p.watch ?? []).find((sy) => g.stocks?.get(sy)?.kind === 'stock') ?? [...(g.stocks?.values?.() ?? [])].find((x) => x.kind === 'stock' && !x.delisted)?.symbol ?? '';
    }
    if (kind === 'prospekt') return ref ?? g.ipo?.pending?.[0]?.id ?? null;
    if (kind === 'hv') {
      if (ref) return ref;
      const open = g.agm?.open ?? [];
      return (open.find((m) => p.positions?.[m.symbol]?.qty > 0) ?? open[0])?.id ?? null;
    }
    return ref;
  }

  /** Schlüssel (Teil des Dateinamens) einer Unterlage mit Bezug: "SYM JJJJ-MM-TT" */
  refKey(symbol, ts = this.now()) { return `${String(symbol ?? '').toUpperCase().replace(/[^A-Z0-9.]/g, '').slice(0, 16) || 'X'} ${this.editionKey('kurier', ts)}`; }

  /** Format des Handbuchs: das gewünschte (pdf/epub) oder das aus den Einstellungen des Spielers */
  handbuchFormat(p, format) { return HANDBUCH_FORMATS.includes(format) ? format : this.prefsOf(this.recs.get(p.id)).handbuch?.format ?? 'pdf'; }

  /** Vorschau (gedrosselt, kurz zwischengespeichert). Handbuch: PDF oder EPUB (format, sonst die Einstellung). */
  async preview(p, kind = 'kurier', dev, ref = null, { format } = {}) {
    if (!KINDS.includes(kind)) throw Object.assign(new Error('Unbekannte Ausgabe'), { status: 400 });
    const d = DEVICE_IDS.includes(dev) ? dev : (this.recs.get(p.id)?.prefs?.dev ?? 'move');
    const rf = this.#previewRef(p, kind, ref);
    if (WITH_REF.has(kind) && kind !== 'vorstand' && !rf) {
      throw Object.assign(new Error(kind === 'prospekt' ? 'Gerade läuft kein Börsengang.' : kind === 'hv' ? 'Gerade ist keine Hauptversammlung offen.' : 'Keine Aktie gewählt.'), { status: 404 });
    }
    const fmt = kind === 'handbuch' ? this.handbuchFormat(p, format) : '';
    const key = `${p.id}:${kind}:${d}:${rf ?? ''}:${fmt}`;
    const hit = this.previews.get(key);
    if (hit && Date.now() - hit.at < PREVIEW_CACHE_MS) return hit;
    if (!this.#limit('preview', p.id, PREVIEW_MAX, PREVIEW_WINDOW)) throw Object.assign(new Error('Zu viele Vorschauen – bitte kurz warten.'), { status: 429 });
    const sym = kind === 'mappe' ? rf : kind === 'prospekt' ? this.g.ipo?.pending?.find((x) => x.id === rf)?.symbol : kind === 'hv' ? this.g.agm?.open?.find((x) => x.id === rf)?.symbol : kind === 'vorstand' ? this.g.firm?.firmOf?.(p.id)?.symbol : null;
    const r = await this.render(p, kind, d, WITH_REF.has(kind) ? this.refKey(sym) : this.editionKey(kind), rf, null, { format: fmt || undefined });
    const out = { at: Date.now(), pdf: r.pdf, name: r.name, ext: r.ext ?? 'pdf' };
    for (const [k, x] of this.previews) if (Date.now() - x.at >= PREVIEW_CACHE_MS) this.previews.delete(k);
    this.previews.set(key, out);
    this.stats.vorschau++;
    return out;
  }

  // ---------------------------------------------------------------- Warteschlange
  /**
   * Auftrag einreihen (je Spieler, Art und Bezug höchstens einer). Zählt zur Tagesgrenze (außer Testversand).
   * @returns {true|false|'limit'} false = schon unterwegs bzw. nicht gekoppelt, 'limit' = Tagesgrenze erreicht
   */
  enqueue(pid, kind, { test = false, free = false, key = kind === 'abholen' ? '' : this.editionKey(kind), ref = null, manual = false } = {}) {
    const rec = this.recs.get(pid);
    if (!rec?.box) return false;
    const same = (j) => j.pid === pid && j.kind === kind && (j.ref ?? null) === (ref ?? null);
    if (this.queue.some(same) || (this.busy && same(this.busy))) return false;
    if (!test && !free) {
      const day = ymd(tzParts(this.now(), this.cfg().timezone ?? 'Europe/Berlin'));
      if (rec.daily?.day !== day) rec.daily = { day, n: 0 };
      if (rec.daily.n >= this.dailyMax(rec)) { this.stats.gedrosselt++; return 'limit'; }
      rec.daily.n++;
      this.#save(pid);
    }
    this.queue.push({ pid, kind, key, ref, test, free, manual, tries: 0, notBefore: 0, at: Date.now() });
    return true;
  }

  /** Versand auf Knopfdruck: Analystenmappe einer Aktie oder Handbuch (zählt zur Tagesgrenze) */
  send(p, { kind, symbol } = {}) {
    const why = this.unavailable();
    if (why) throw Object.assign(new Error(why), { status: 503 });
    const r = this.recs.get(p.id);
    if (!r?.box) throw Object.assign(new Error('Erst unter Einstellungen das reMarkable koppeln.'), { status: 409 });
    if (r.state === 'abgelaufen') throw Object.assign(new Error('Die Kopplung ist abgelaufen – bitte neu koppeln.'), { status: 409 });
    if (!ON_DEMAND.includes(kind)) throw Object.assign(new Error('Diese Unterlage gibt es nicht auf Knopfdruck.'), { status: 400 });
    let key, ref = null;
    if (kind === 'mappe') {
      const sym = String(symbol ?? '').trim().toUpperCase().slice(0, 16);
      const s = this.g.stocks?.get(sym);
      if (!s || s.kind !== 'stock' || s.delisted) throw Object.assign(new Error('Analystenmappen gibt es nur für notierte Aktien.'), { status: 400 });
      ref = sym;
      key = this.refKey(sym);
    } else key = VERSION.version;
    const ok = this.enqueue(p.id, kind, { key, ref });
    if (ok === 'limit') throw Object.assign(new Error(`Heute sind schon ${this.dailyMax(r)} Sendungen unterwegs gewesen – morgen geht es weiter.`), { status: 429 });
    if (!ok) throw Object.assign(new Error('Diese Unterlage ist schon unterwegs.'), { status: 409 });
    return this.view(p);
  }

  /** Testversand: aktuelle Morgenausgabe sofort (gedrosselt) */
  test(p) {
    const r = this.recs.get(p.id);
    if (!r?.box) throw Object.assign(new Error('Erst koppeln'), { status: 409 });
    if (r.state === 'abgelaufen') throw Object.assign(new Error('Die Kopplung ist abgelaufen – bitte neu koppeln.'), { status: 409 });
    const last = this.lastTest?.get(p.id) ?? 0;
    if (Date.now() - last < TEST_GAP) throw Object.assign(new Error('Bitte eine Minute warten.'), { status: 429 });
    if (!this.#limit('test', p.id, TEST_MAX, TEST_WINDOW)) throw Object.assign(new Error('Höchstens drei Testsendungen je Stunde.'), { status: 429 });
    (this.lastTest ??= new Map()).set(p.id, Date.now());
    this.enqueue(p.id, 'kurier', { test: true });
    return this.view(p);
  }

  /** nächsten fälligen Auftrag ausführen (höchstens einer zugleich). Gibt das Versprechen des Auftrags zurück. */
  pump() {
    if (this.busy) return null;
    const t = Date.now();
    const i = this.queue.findIndex((j) => j.notBefore <= t && t - (this.lastJob.get(j.pid) ?? 0) >= this.playerGapMs);
    if (i < 0) return null;
    const job = this.queue.splice(i, 1)[0];
    this.busy = job;
    const run = this.running = this.#run(job).catch((e) => this.#failed(job, e)).finally(() => {
      this.busy = null;
      this.lastJob.set(job.pid, Date.now());
      // im Betrieb gleich den nächsten Auftrag (sonst erst mit dem nächsten Takt); Tests rufen drain()
      if (this.autoPump && this.queue.length) setTimeout(() => { try { this.pump(); } catch { /* nächster Takt */ } }, 1000).unref?.();
    });
    return run;
  }

  /** alle fälligen Aufträge nacheinander abarbeiten (Tests, Betrieb über tick) */
  async drain() {
    for (let k = 0; k < 100; k++) {
      if (this.busy) { await this.running; continue; }
      const r = this.pump();
      if (!r) return;
      await r;
    }
  }

  async #call(conf, args, files, timeoutMs = this.timeoutMs) {
    this.stats.aufrufe++;
    try {
      const r = await runRmapi({ bin: rmapiBin(this.env), config: conf.text, args, files, env: this.env, timeoutMs, dir: conf.dir });
      if (r.config !== null && r.config !== conf.text && parseConfig(r.config).devicetoken) conf.text = r.config;   // Nutzer-Token erneuert
      return r.out;
    } catch (e) {
      if (e?.config && e.config !== conf.text && parseConfig(e.config).devicetoken) conf.text = e.config;
      throw e;
    }
  }

  async #run(job) {
    const p = this.g.players.get(job.pid);
    const rec = this.recs.get(job.pid);
    if (!p || p.banned || !rec?.box) return;
    const text = open('remarkable', job.pid, rec.box, this.env);
    if (!text || !parseConfig(text).devicetoken) {
      // Schlüssel gewechselt oder Eintrag beschädigt: wie abgelaufen behandeln
      throw new RmError('abgelaufen', kindText('abgelaufen'));
    }
    const conf = { text, dir: '', made: new Set() };
    const before = text;
    try {
      if (job.kind === 'aufraeumen') { await this.#cleanupJob(job, conf, before); return; }
      if (job.kind === 'abholen' || job.kind === 'formulare' || job.kind === 'tippabend' || job.kind === 'tippstart' || job.kind === 'ersatz') {
        // Rückkanal: ausgefüllte Formulare und Tagebuch herunterladen und auswerten (nichts wird gehandelt); Formulare des
        // Tages (bzw. Tipp-Bogen am Abend): erst abholen, dann die neuen aufs Gerät, dann die abgelösten weg
        const daily = job.kind === 'formulare' || TIP_JOBS.has(job.kind) || job.kind === 'ersatz';
        const fresh = daily ? this.#dailyForms(job, p, rec) : null;
        // Ersatz ohne neuen Inhalt: das erledigte Formular trotzdem wegräumen (#archive)
        if (fresh && !fresh.length && job.kind !== 'ersatz') { rec.last = { ...(rec.last ?? {}), [job.kind]: job.key }; this.#save(job.pid); return; }
        let sent = 0;
        await withRmapiDir(async (dir) => {
          conf.dir = dir;
          await this.#prepare(conf, job.pid);
          await this.#fetch(job, p, conf, dir);
          if (fresh) sent = await this.#putDaily(job, p, conf, fresh);
          await this.#archive(conf, job.pid);
        }, this.tmpBase);
        const cur = this.recs.get(job.pid);
        if (!cur) return;
        if (conf.text !== before) cur.box = seal('remarkable', job.pid, conf.text, this.env);
        cur.state = 'ok';
        cur.err = null;
        if (fresh) {
          cur.last = { ...(cur.last ?? {}), [job.kind]: job.key };
          cur.sent = { kind: job.kind, at: this.now(), name: TIP_JOBS.has(job.kind) || job.kind === 'ersatz' ? KIND_NAME[job.kind] : `${sent} Formular${sent === 1 ? '' : 'e'} des Tages`, test: false };
          cur.n = (cur.n ?? 0) + 1;
          cur.back = { ...(cur.back ?? {}), gap: FETCH_MIN_MS, at: this.now() };
          this.stats.versendet++;
          this.stats.jeArt[job.kind] = (this.stats.jeArt[job.kind] ?? 0) + 1;
        }
        this.#save(job.pid);
        return;
      }
      const form = FORMS.includes(job.kind) ? this.forms.get(job.ref) : null;
      if (FORMS.includes(job.kind) && !form) return;   // Formular inzwischen gelöscht (entkoppelt)
      const mform = job.kind === 'mappe' && !job.test ? this.#mappeForm(job, p, rec) : null;   // Analystenmappe mit Ankreuzseite
      const r = await this.render(p, job.kind, rec.prefs?.dev ?? 'move', job.key, job.ref ?? null, mform);
      const sub = DIR_OF[job.kind];
      await withRmapiDir(async (dir) => {
        conf.dir = dir;
        const file = `${r.name}.${r.ext === 'epub' ? 'epub' : 'pdf'}`;
        await this.#prepare(conf, job.pid);
        await this.#ensureDir(conf, sub);
        if (job.kind === 'tagebuch') {
          // Tagebuch nie überschreiben: Liegt der Band schon auf dem Gerät, stehen darin die Einträge des Spielers
          const have = listOf(await this.#call(conf, ['-json', 'ls', dirPath(sub)])).some((x) => x.type !== 'CollectionType' && x.name === r.name);
          if (!have) await this.#call(conf, ['put', `@${file}`, dirPath(sub)], { [file]: r.pdf });
          return;
        }
        // Handbuch: die vorige Fassung erst entfernen – wechselt das Format (PDF/EPUB), ersetzt „put --force“ sie nicht
        if (job.kind === 'handbuch') {
          try {
            const old = listOf(await this.#call(conf, ['-json', 'ls', dirPath(sub)])).filter((x) => x.type !== 'CollectionType' && OWN_RE.handbuch.test(String(x.name ?? '')));
            for (const x of old) await this.#call(conf, ['rm', `${dirPath(sub)}/${x.name}`]);
          } catch (e) { if (e instanceof RmError && e.kind === 'abgelaufen') throw e; }
        }
        await this.#call(conf, ['put', '--force', `@${file}`, dirPath(sub)], { [file]: r.pdf }, job.kind === 'handbuch' ? Math.max(this.timeoutMs, PUT_BIG_MS) : this.timeoutMs);
        if (form) { await this.#archive(conf, job.pid); return; }   // Formulare räumt der Versand nie weg
        if (job.kind === 'vorstand' && !job.test) await this.#beschlussWithMappe(job, p, conf);
        // alte eigene Ausgaben dieser Art im Ordner der Art aufräumen (nur Dokumente mit unserem Namensmuster, nie fremde)
        try {
          const list = listOf(await this.#call(conf, ['-json', 'ls', dirPath(sub)]));
          // je Art nach Datumsstempel (bei Mappen über alle Aktien hinweg), das Handbuch gibt es nur einmal (put --force)
          const busy = new Set(this.#formsOf(job.pid).filter((f) => f.state === 'offen' || f.state === 'wartet').map((f) => f.name));   // offene Mappen bleiben
          const own = list.filter((x) => x.type !== 'CollectionType' && OWN_RE[job.kind].test(String(x.name ?? '')) && !busy.has(String(x.name)))
            .map((x) => String(x.name)).sort(byStamp);
          const keep = rec.prefs?.keep ?? KEEP_DEFAULT;
          for (const name of own.slice(0, Math.max(0, own.length - keep))) {
            await this.#call(conf, ['rm', `${dirPath(sub)}/${name}`]);
            this.stats.aufraeumen++;
          }
        } catch (e) {
          if (e instanceof RmError && e.kind === 'abgelaufen') throw e;
          // Aufräumen ist Nebensache: Ausgabe ist angekommen
        }
        await this.#archive(conf, job.pid);
      }, this.tmpBase);
      const cur = this.recs.get(job.pid);
      if (!cur) return;   // inzwischen entkoppelt
      if (conf.text !== before) cur.box = seal('remarkable', job.pid, conf.text, this.env);
      cur.state = 'ok';
      cur.err = null;
      if (!job.test) cur.last = { ...(cur.last ?? {}), [job.kind]: job.key };
      cur.sent = { kind: job.kind, at: this.now(), name: r.name, test: !!job.test };
      cur.n = (cur.n ?? 0) + 1;
      if (form) {
        form.state = 'offen';
        form.sentAt = this.now();
        form.dir = sub;
        this.#saveForm(form);
        // neues Formular: Abholen wieder im kürzesten Abstand
        cur.back = { ...(cur.back ?? {}), gap: FETCH_MIN_MS, at: this.now() };
      }
      if (mform) {
        Object.assign(mform, { state: 'offen', sentAt: this.now(), dir: sub });
        this.#saveForm(mform);
        cur.back = { ...(cur.back ?? {}), gap: FETCH_MIN_MS, at: this.now() };
      }
      this.#save(job.pid);
      this.stats.versendet++;
      this.stats.jeArt[job.kind] = (this.stats.jeArt[job.kind] ?? 0) + 1;
    } catch (e) {
      const cur = this.recs.get(job.pid);
      if (cur && conf.text !== before && parseConfig(conf.text).devicetoken) { cur.box = seal('remarkable', job.pid, conf.text, this.env); this.#save(job.pid); }
      throw e;
    } finally {
      conf.text = '';
    }
  }

  // ---------------------------------------------------------------- Formulare des Tages
  /**
   * Arten mit Inhalt für heute (ohne die, von denen heute schon ein Formular unterwegs bzw. offen ist). evening: nur der
   * Tipp-Bogen am Abend (ein offener Tipp-Bogen vom Morgen sperrt ihn nicht – doppelte Fragen fallen über skipQids weg).
   */
  #dailyKinds(p, key, prefs = null, evening = false) {
    const out = [];
    const kinds = evening ? ['tippbogen'] : [...(!prefs || prefs.formulare?.on ? DAILY_FORMS : []), ...(prefs?.beschluss?.on ? ['beschluss'] : [])];
    for (const kind of kinds) {
      if (!evening && this.#formsOf(p.id).some((f) => f.kind === kind && f.model?.createdKey === key && (f.state === 'offen' || f.state === 'wartet'))) continue;
      try { if (formModel(this.g, p, kind, { now: this.now(), include: kind === 'ordermappe' ? this.#omInclude(p.id) : [], skipQids: this.#tipQidsOpen(p.id) }).rows.length) out.push(kind); } catch { /* kein Inhalt (404) */ }
    }
    return out;
  }

  /**
   * Nach dem Bestätigen: Sind alle Vorschläge eines abgeholten Formulars entschieden (bestätigt oder verworfen), gilt es
   * als erledigt – es verschwindet vom Gerät (bzw. nach Erledigt, Einstellung „Abgelaufene Formulare“) und ein leeres
   * Formular derselben Art kommt an seine Stelle (Auftrag „ersatz“, zählt nicht zur Tagesgrenze; ohne Inhalt nur das
   * Wegräumen). Verfallene oder unklare Vorschläge halten es offen, bis sie entschieden sind oder das Formular abläuft.
   */
  #maybeRenew(f) {
    if (!RENEW_KINDS.has(f.kind) || f.state !== 'offen' || f.dir !== SUB.formulare) return false;
    const props = f.proposals ?? [];
    if (!props.length || props.some((x) => OPEN_STATES.has(x.status))) return false;
    f.state = 'erledigt';
    f.doneAt = this.now();
    f.renew = true;
    this.#saveForm(f);
    this.stats.ersetzt = (this.stats.ersetzt ?? 0) + 1;
    if (this.unavailable()) return false;
    return this.enqueue(f.pid, 'ersatz', { free: true, ref: f.id, key: this.editionKey('kurier', this.now()) }) === true;
  }

  /** Ersatz für ein erledigtes Formular: dieselbe Art, wenn es gerade Inhalt gibt (sonst nichts) */
  #renewKinds(p, job) {
    const old = this.forms.get(job.ref);
    if (!old || old.pid !== p.id || !RENEW_KINDS.has(old.kind)) return [];
    if (this.#formsOf(p.id).some((f) => f.kind === old.kind && f.id !== old.id && (f.state === 'offen' || f.state === 'wartet') && f.created > old.created)) return [];   // schon ein neueres da
    try { return formModel(this.g, p, old.kind, { now: this.now(), include: old.kind === 'ordermappe' ? this.#omInclude(p.id) : [], skipQids: this.#tipQidsOpen(p.id) }).rows.length ? [old.kind] : []; } catch { return []; }
  }

  /** Fragen, die schon auf einem offenen (bzw. gerade übertragenen) Tipp-Bogen stehen und noch nicht geschlossen sind */
  #tipQidsOpen(pid, now = this.now()) {
    const out = new Set();
    for (const f of this.#formsOf(pid)) {
      if (f.kind !== 'tippbogen' || !(f.state === 'offen' || f.state === 'wartet')) continue;
      for (const r of f.model?.rows ?? []) if (r.qid && !(this.#lockOf(r) <= now)) out.add(r.qid);
    }
    return out;
  }

  /** Tippschluss einer Zeile (gespeichert; ältere Bögen: aus dem Tippspiel) */
  #lockOf(row) {
    if (Number.isFinite(row?.lockAt)) return row.lockAt;
    const q = (this.g.predict?.qs ?? []).find((x) => x.id === row?.qid);
    return Number.isFinite(q?.lockAt) ? q.lockAt : Infinity;
  }

  /** Formulare des Tages anlegen (bei einem neuen Versuch dieselben); Inhalt und Lage stehen ab jetzt fest */
  #dailyForms(job, p, rec) {
    if (job.refs) return job.refs.map((id) => this.forms.get(id)).filter((f) => f && f.state === 'wartet');
    const now = this.now(), dev = this.prefsOf(rec).dev;
    const out = [];
    const evening = job.kind === 'tippabend', tipOnly = TIP_JOBS.has(job.kind);
    const kinds = job.kind === 'ersatz' ? this.#renewKinds(p, job) : this.#dailyKinds(p, job.key, this.prefsOf(rec), tipOnly);
    for (const kind of kinds) {
      let model;
      try { model = formModel(this.g, p, kind, { id: newFormId(kind), now, include: kind === 'ordermappe' ? this.#omInclude(p.id) : [], skipQids: this.#tipQidsOpen(p.id, now) }); } catch { continue; }
      if (kind === 'ordermappe') this.#omTaken(p.id, model);
      const f = { id: model.id, pid: p.id, kind, name: formDocName(model), dev, created: now, expires: model.expires, state: 'wartet', auto: true, ...(evening ? { evening: true } : {}), ...(job.kind === 'tippstart' ? { slot: 'start' } : {}), model, layout: formLayout(model, dev), proposals: [] };
      this.forms.set(f.id, f);
      this.#saveForm(f);
      out.push(f);
      this.stats.jeArt[`form_${kind}`] = (this.stats.jeArt[`form_${kind}`] ?? 0) + 1;
    }
    job.refs = out.map((f) => f.id);
    this.#trimForms(p.id);
    return out;
  }

  /** Formulare des Tages hochladen; offene Formulare derselben Arten von früheren Tagen gelten danach als erledigt */
  async #putDaily(job, p, conf, fresh) {
    const now = this.now();
    await this.#ensureDir(conf, SUB.formulare);
    let n = 0;
    for (const f of fresh) {
      const r = await this.render(p, f.kind, f.dev, f.name, f.id);
      const file = `${r.name}.pdf`;
      await this.#call(conf, ['put', '--force', `@${file}`, dirPath(SUB.formulare)], { [file]: r.pdf });
      Object.assign(f, { state: 'offen', sentAt: now, dir: SUB.formulare });
      this.#saveForm(f);
      n++;
    }
    // Tipp-Bögen löst kein neuer Bogen ab: Sie laufen mit dem Tippschluss ihrer letzten Frage ab, und ein neuer Bogen
    // enthält nur Fragen, die auf keinem offenen Bogen stehen (skipQids)
    const kinds = new Set(fresh.map((f) => f.kind).filter((k) => k !== 'tippbogen'));
    const ids = new Set(fresh.map((f) => f.id));
    for (const f of this.#formsOf(p.id)) {
      if (f.state !== 'offen' || ids.has(f.id) || !kinds.has(f.kind) || !((f.model?.createdKey ?? '') < job.key)) continue;
      f.state = 'erledigt';   // Vorschläge bleiben bis zum Verfall bestätigbar; auf dem Gerät nach Erledigt (#archive)
      f.doneAt = now;
      this.#saveForm(f);
    }
    return n;
  }

  /**
   * Beschlussbogen mit der Vorstandsmappe (im selben Auftrag, keine eigene Sendung): nur wenn der Spieler gerade Hebel
   * ändern darf. Ältere offene Beschlussbögen gelten danach als erledigt. Fehler hier lassen die Mappe gelten.
   */
  async #beschlussWithMappe(job, p, conf) {
    const now = this.now(), rec = this.recs.get(p.id);
    let model;
    try { model = formModel(this.g, p, 'beschluss', { id: newFormId('beschluss'), now }); } catch { return; }   // nichts zu ändern
    const dev = this.prefsOf(rec).dev;
    const f = { id: model.id, pid: p.id, kind: 'beschluss', name: formDocName(model), dev, created: now, expires: model.expires, state: 'wartet', withMappe: true, model, layout: formLayout(model, dev), proposals: [] };
    this.forms.set(f.id, f);
    this.#saveForm(f);
    try {
      await this.#ensureDir(conf, SUB.formulare);
      const r = await this.render(p, 'beschluss', dev, f.name, f.id);
      await this.#call(conf, ['put', '--force', `@${r.name}.pdf`, dirPath(SUB.formulare)], { [`${r.name}.pdf`]: r.pdf });
      Object.assign(f, { state: 'offen', sentAt: now, dir: SUB.formulare });
      for (const o of this.#formsOf(p.id)) if (o.kind === 'beschluss' && o.state === 'offen' && o.id !== f.id) { o.state = 'erledigt'; o.doneAt = now; this.#saveForm(o); }
      if (rec) rec.back = { ...(rec.back ?? {}), gap: FETCH_MIN_MS, at: now };
      this.stats.jeArt.form_beschluss = (this.stats.jeArt.form_beschluss ?? 0) + 1;
    } catch (e) {
      f.state = 'fehler';
      if (e instanceof RmError && e.kind === 'abgelaufen') { this.#saveForm(f); throw e; }
    }
    this.#saveForm(f);
    this.#trimForms(p.id);
  }

  /** höchstens FORMS_KEEP Formulare je Spieler: älteste abgeschlossene zuerst */
  #trimForms(pid) {
    const mine = this.#formsOf(pid).sort((a, b) => a.created - b.created);
    let extra = mine.length - FORMS_KEEP;
    for (const old of mine) {
      if (extra <= 0) break;
      if (old.state === 'offen' || old.state === 'wartet' || (old.state === 'erledigt' && (old.proposals ?? []).some((x) => OPEN_STATES.has(x.status)))) continue;
      this.forms.delete(old.id);
      this.q.fDel.run(old.id);
      extra--;
    }
  }

  // ---------------------------------------------------------------- Ordner auf dem Gerät
  /** Ordner anlegen (mit allen Eltern; je Auftrag nur einmal versucht – mkdir meldet „entry already exists“ ohne Fehler) */
  async #ensureDir(conf, sub) {
    const parts = sub ? sub.split('/') : [];
    for (let i = 0; i <= parts.length; i++) {
      const p = dirPath(parts.slice(0, i).join('/'));
      if (conf.made?.has(p)) continue;
      await this.#call(conf, ['mkdir', p]);
      conf.made?.add(p);
    }
  }

  /** Inhalt eines Ordners ([] wenn es ihn nicht gibt); top: Liste von /WiBoSim */
  async #lsDir(conf, sub, top) {
    if (!sub) return top;
    if (!top.some((x) => x.type === 'CollectionType' && x.name === sub.split('/')[0])) return [];
    try { return listOf(await this.#call(conf, ['-json', 'ls', dirPath(sub)])); } catch (e) {
      if (e instanceof RmError && e.kind === 'abgelaufen') throw e;
      return [];
    }
  }

  /**
   * Vor jedem Auftrag: einmalig je Kopplung die frühere flache Ablage in /WiBoSim in die Unterordner verschieben
   * (rmapi mv). Fehlertolerant: Was nicht verschoben werden kann, bleibt liegen (Abholen sucht dort weiter); der Merker
   * rec.dirs wird trotzdem gesetzt, damit nicht jeder Auftrag es erneut versucht. Fremde Dokumente bleiben unberührt.
   */
  async #prepare(conf, pid) {
    const rec = this.recs.get(pid);
    if (!rec || rec.dirs?.v >= 1) return;
    await this.#ensureDir(conf, '');
    const top = listOf(await this.#call(conf, ['-json', 'ls', `/${FOLDER}`]));
    const byName = new Map(this.#formsOf(pid).map((f) => [f.name, f]));
    const there = new Map();   // Ordner → Namen darin (nur Ordner, die es schon gab)
    let moved = 0, failed = 0;
    for (const e of top) {
      if (e.type === 'CollectionType') continue;
      const name = String(e.name ?? '');
      const f = byName.get(name);
      let sub = null;
      for (const [k, re] of Object.entries(OWN_RE)) if (re.test(name)) { sub = DIR_OF[k]; break; }
      if (!sub && FORM_NAME_RE.test(name)) sub = !f || f.state === 'offen' || f.state === 'wartet' ? SUB.formulare : SUB.erledigt;
      if (!sub && DIARY_NAME_RE.test(name)) sub = SUB.tagebuch;
      if (!sub) continue;
      try {
        await this.#ensureDir(conf, sub);
        if (!there.has(sub)) there.set(sub, new Set((await this.#lsDir(conf, sub, top)).map((x) => String(x.name ?? ''))));
        if (there.get(sub).has(name)) continue;   // gleichnamiges Dokument schon im Ordner: liegen lassen
        await this.#call(conf, ['mv', `/${FOLDER}/${name}`, dirPath(sub)]);
        there.get(sub).add(name);
        moved++;
        if (f) { f.dir = sub; this.#saveForm(f); }
      } catch (err) {
        if (err instanceof RmError && err.kind === 'abgelaufen') throw err;
        failed++;
      }
    }
    for (const f of this.#formsOf(pid)) if (f.dir === undefined && f.state !== 'wartet' && f.state !== 'fehler') { f.dir = ''; this.#saveForm(f); }
    rec.dirs = { v: 1, at: this.now(), moved, failed };
    this.stats.verschoben += moved;
    this.#save(pid);
  }

  /**
   * Nicht mehr offene Formulare (erledigt, verfallen) aus WiBoSim/Formulare wegräumen – je nach Einstellung „Abgelaufene
   * Formulare“ löschen (rm, Vorgabe) oder nach WiBoSim/Formulare/Erledigt verschieben; dort höchstens ERLEDIGT_KEEP
   * (älteste zuerst weg, nur Formularnamen). Je Auftrag höchstens ARCHIVE_PER_JOB. Liegt ein Formular nicht mehr im
   * Ordner (vom Spieler gelöscht oder verschoben), gilt es als weggeräumt.
   */
  async #archive(conf, pid) {
    const todo = this.#formsOf(pid).filter((f) => f.dir === SUB.formulare && f.kind !== 'tagebuch' && !(f.state === 'offen' || f.state === 'wartet')).slice(0, ARCHIVE_PER_JOB);
    if (!todo.length) return;
    const remove = this.prefsOf(this.recs.get(pid)).abgelaufen?.mode !== 'verschieben';
    let here = null;   // Namen im Ordner Formulare (null = Liste nicht lesbar: dann einfach versuchen)
    try { here = new Set(listOf(await this.#call(conf, ['-json', 'ls', dirPath(SUB.formulare)])).filter((x) => x.type !== 'CollectionType').map((x) => String(x.name ?? ''))); } catch (e) {
      if (e instanceof RmError && e.kind === 'abgelaufen') throw e;
    }
    let moved = 0;
    for (const f of todo) {
      if (here && !here.has(f.name)) { f.dir = null; f.goneAt = this.now(); this.#saveForm(f); continue; }
      try {
        if (remove) {
          await this.#call(conf, ['rm', `${dirPath(SUB.formulare)}/${f.name}`]);
          f.dir = null;
          f.removedAt = this.now();
          this.stats.entfernt++;
          this.#saveForm(f);
          continue;
        }
        await this.#ensureDir(conf, SUB.erledigt);
        await this.#call(conf, ['mv', `${dirPath(SUB.formulare)}/${f.name}`, dirPath(SUB.erledigt)]);
        f.dir = SUB.erledigt;
        moved++;
      } catch (e) {
        if (e instanceof RmError && e.kind === 'abgelaufen') throw e;
        // nicht mehr da (vom Spieler gelöscht oder verschoben) oder Cloud gestört: nach drei Versuchen nicht mehr verfolgt
        f.archiveTries = (f.archiveTries ?? 0) + 1;
        if (f.archiveTries >= 3) f.dir = null;
      }
      this.#saveForm(f);
    }
    if (!moved) return;
    this.stats.erledigtVerschoben += moved;
    try {
      const list = listOf(await this.#call(conf, ['-json', 'ls', dirPath(SUB.erledigt)]));
      const day = (n) => /\d{4}-\d{2}-\d{2}/.exec(n)?.[0] ?? '';
      const own = list.filter((x) => x.type !== 'CollectionType' && FORM_NAME_RE.test(String(x.name ?? ''))).map((x) => String(x.name))
        .sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : a < b ? -1 : a > b ? 1 : 0));
      for (const name of own.slice(0, Math.max(0, own.length - ERLEDIGT_KEEP))) {
        await this.#call(conf, ['rm', `${dirPath(SUB.erledigt)}/${name}`]);
        this.stats.aufraeumen++;
      }
    } catch (e) {
      if (e instanceof RmError && e.kind === 'abgelaufen') throw e;
    }
  }

  /** Auftrag „aufraeumen“: nur abgelaufene bzw. abgelöste Formulare wegräumen (#archive), sofort nach dem Verfall */
  async #cleanupJob(job, conf, before) {
    await withRmapiDir(async (dir) => {
      conf.dir = dir;
      await this.#prepare(conf, job.pid);
      await this.#archive(conf, job.pid);
    }, this.tmpBase);
    const cur = this.recs.get(job.pid);
    if (!cur) return;
    if (conf.text !== before) cur.box = seal('remarkable', job.pid, conf.text, this.env);
    cur.state = 'ok';
    cur.err = null;
    this.#save(job.pid);
  }

  /** Aufräumen gleich einreihen (Verfall im Takt), wenn das Formular noch in WiBoSim/Formulare liegt */
  #queueCleanup(f) {
    const rec = this.recs.get(f.pid);
    if (f.dir !== SUB.formulare || f.kind === 'tagebuch' || !rec?.box || rec.state === 'abgelaufen' || this.unavailable()) return false;
    return this.enqueue(f.pid, 'aufraeumen', { free: true, key: '' }) === true;
  }

  #count(kind) { this.stats.fehlerArten[kind] = (this.stats.fehlerArten[kind] ?? 0) + 1; }

  #failed(job, e) {
    const kind = e instanceof RmError ? e.kind : 'fehler';
    this.stats.fehler++;
    this.#count(kind);
    const rec = this.recs.get(job.pid);
    if (!rec) return;
    rec.err = { kind, at: this.now() };
    if (kind === 'abgelaufen') {
      this.stats.abgelaufen++;
      const first = rec.state !== 'abgelaufen';
      rec.state = 'abgelaufen';
      this.queue = this.queue.filter((j) => j.pid !== job.pid);
      this.#save(job.pid);
      if (first) {
        try {
          this.g.notify(job.pid, {
            kind: 'info', title: 'reMarkable: Kopplung abgelaufen',
            text: `Die ${KIND_NAME[job.kind]} konnte nicht auf dein reMarkable übertragen werden, weil die Kopplung nicht mehr gilt. Bitte unter Einstellungen → „reMarkable koppeln“ einen neuen Einmalcode eingeben.`,
          });
        } catch { /* Posteingang nicht erreichbar: Zustand steht trotzdem in den Einstellungen */ }
      }
      console.warn(`[remarkable] Kopplung abgelaufen (${KIND_NAME[job.kind]})`);
      return;
    }
    // Daten fehlen (Börsengang vorbei, Versammlung geschlossen, Firma aufgelöst): kein neuer Versuch
    if (kind !== 'fehlt' && !e?.status && job.tries < BACKOFF_MS.length) {
      job.notBefore = Date.now() + BACKOFF_MS[job.tries];
      job.tries++;
      this.queue.push(job);
      this.stats.wiederholt++;
    } else {
      this.stats.aufgegeben++;
      // Termin gilt als erledigt, sonst versucht der Zeitplan es sofort erneut
      if (!job.test && job.kind !== 'abholen' && job.kind !== 'aufraeumen') rec.last = { ...(rec.last ?? {}), [job.kind]: job.key };
      if (job.kind === 'abholen') rec.back = { ...(rec.back ?? {}), at: this.now() };
      const f = FORMS.includes(job.kind) ? this.forms.get(job.ref) : null;
      if (f && f.state === 'wartet') { f.state = 'fehler'; this.#saveForm(f); }
      for (const id of job.refs ?? []) { const x = this.forms.get(id); if (x?.state === 'wartet') { x.state = 'fehler'; this.#saveForm(x); } }
      const mf = job.formId ? this.forms.get(job.formId) : null;
      if (mf?.state === 'wartet') { mf.state = 'fehler'; this.#saveForm(mf); }
      rec.state = 'fehler';
      // Versand auf Knopfdruck (Handbuch, Analystenmappe): nicht still scheitern, sondern Bescheid geben
      if (ON_DEMAND.includes(job.kind) && !job.test) {
        try {
          this.g.notify(job.pid, {
            kind: 'info', title: `reMarkable: ${KIND_NAME[job.kind]} nicht angekommen`,
            text: `${job.kind === 'handbuch' ? 'Das Handbuch' : 'Die Analystenmappe'} konnte nach mehreren Versuchen nicht auf dein reMarkable übertragen werden. ${e instanceof RmError ? kindText(kind) : 'Das Dokument ließ sich auf dem Server nicht erstellen.'} Du kannst es unter Einstellungen → reMarkable erneut senden.`,
          });
        } catch { /* Posteingang nicht erreichbar */ }
      }
    }
    this.#save(job.pid);
    console.warn(`[remarkable] ${KIND_NAME[job.kind]} nicht übertragen (${kind})${job.notBefore > Date.now() ? ', neuer Versuch später' : ''}`);
  }

  // ---------------------------------------------------------------- Zeitplan
  /** jede Minute: fällige Ausgaben einreihen, Kursursachen merken, Warteschlange anstoßen. Wirft nie. */
  tick(now = this.now()) {
    // Verfall der Formulare läuft auch, wenn die Anbindung gerade aus ist
    try { this.#expire(now); } catch (e) { console.warn('[remarkable] Verfall:', e?.message); }
    try {
      if (!this.recs.size || this.unavailable()) return;   // aus, kein Schlüssel oder kein Programm: nichts versuchen
      this.#snapshot();
      const tz = this.cfg().timezone ?? 'Europe/Berlin';
      const t = tzParts(now, tz);
      const min = t.hh * 60 + t.mm;
      const trading = isTradingDate(t.y, t.m, t.d);
      const wd = wdOf(t);
      for (const [pid, rec] of this.recs) {
        if (!this.g.players.has(pid)) { this.recs.delete(pid); this.#save(pid); this.#dropPlayerData(pid); continue; }   // Konto gelöscht
        if (!rec.box || rec.state === 'abgelaufen') continue;
        const prefs = this.prefsOf(rec);
        let morning = false;   // Morgenausgabe in diesem Durchgang eingereiht
        let evening = false;   // Abendbericht in diesem Durchgang eingereiht
        for (const kind of TIMED) {
          const pr = prefs[kind];
          if (!pr?.on) continue;
          if ((kind === 'kurier' || kind === 'abend') && !trading) continue;
          if (kind === 'woche' && wd !== 1) continue;
          if (kind === 'wochenbericht' && wd !== 6) continue;
          const at = hhmm(pr.time);
          if (at === null || min < at || (min - at) * 60_000 > CATCHUP_MS) continue;
          const key = this.editionKey(kind, now);
          if (rec.last?.[kind] === key) continue;
          const r = this.enqueue(pid, kind, { key });
          if (kind === 'kurier' && r === true) morning = true;
          if (kind === 'abend' && r === true) evening = true;
          // Tagesgrenze erreicht: Termin gilt als erledigt (sonst jede Minute ein neuer Versuch)
          if (r === 'limit') { rec.last = { ...(rec.last ?? {}), [kind]: key }; this.#save(pid); }
        }
        try { this.#dailyTick(pid, rec, prefs, now, { min, trading, morning }); } catch (e) { console.warn('[remarkable] Formulare des Tages:', e?.message); }
        try { this.#eveningTick(pid, rec, prefs, now, { min, trading, evening }); } catch (e) { console.warn('[remarkable] Tipp-Bogen am Abend:', e?.message); }
        try { this.#startTick(pid, rec, prefs, now, { min, trading }); } catch (e) { console.warn('[remarkable] Tipp-Bogen nach Börsenstart:', e?.message); }
        try { this.#events(pid, rec, prefs, now); } catch (e) { console.warn('[remarkable] Ereignisse:', e?.message); }
        try { this.#backTick(pid, rec, now, { min, trading }); } catch (e) { console.warn('[remarkable] Rückkanal:', e?.message); }
      }
    } catch (e) {
      console.warn('[remarkable] Zeitplan:', e?.message);
    }
    try { this.pump(); } catch (e) { console.warn('[remarkable] Warteschlange:', e?.message); }
  }

  /**
   * Formulare des Tages: an Handelstagen zur Uhrzeit der Morgenausgabe (auch wenn die Morgenausgabe selbst aus ist), wenn
   * eingeschaltet und es Inhalt gibt. Mit der Morgenausgabe zusammen zählt der Durchgang als eine Sendung.
   */
  #dailyTick(pid, rec, prefs, now, { min, trading, morning }) {
    if ((!prefs.formulare?.on && !prefs.beschluss?.on) || !trading) return;
    const at = hhmm(prefs.kurier?.time);
    if (at === null || min < at || (min - at) * 60_000 > CATCHUP_MS) return;
    const key = this.editionKey('kurier', now);
    if (rec.last?.formulare === key) return;
    const p = this.g.players.get(pid);
    const done = () => { rec.last = { ...(rec.last ?? {}), formulare: key }; this.#save(pid); };
    if (!p || !this.#dailyKinds(p, key, prefs).length) { done(); return; }   // heute ohne Inhalt: nichts senden
    const withMorning = morning || this.queue.some((j) => j.pid === pid && j.kind === 'kurier' && j.key === key) || (this.busy?.pid === pid && this.busy.kind === 'kurier');
    if (this.enqueue(pid, 'formulare', { key, free: withMorning }) === 'limit') done();
  }

  /**
   * Tipp-Bogen am Abend: an Handelstagen zur Uhrzeit des Abendberichts (auch wenn dieser aus ist), wenn „Formulare
   * täglich“ und „Tipp-Bogen abends“ an sind und es Tippfragen gibt, die auf keinem offenen Bogen stehen. Mit dem
   * Abendbericht zusammen eine Sendung.
   */
  #eveningTick(pid, rec, prefs, now, { min, trading, evening }) {
    if (!prefs.formulare?.on || !prefs.tippabend?.on || !trading) return;
    const at = hhmm(prefs.abend?.time);
    if (at === null || min < at || (min - at) * 60_000 > CATCHUP_MS) return;
    const key = this.editionKey('kurier', now);
    if (rec.last?.tippabend === key) return;
    const p = this.g.players.get(pid);
    const done = () => { rec.last = { ...(rec.last ?? {}), tippabend: key }; this.#save(pid); };
    if (!p || !this.#dailyKinds(p, key, prefs, true).length) { done(); return; }   // keine neuen Fragen: nichts senden
    const withEvening = evening || this.queue.some((j) => j.pid === pid && j.kind === 'abend' && j.key === key) || (this.busy?.pid === pid && this.busy.kind === 'abend');
    if (this.enqueue(pid, 'tippabend', { key, free: withEvening }) === 'limit') done();
  }

  /**
   * Kurzer Tipp-Bogen nach Börsenstart: an Handelstagen zur Uhrzeit prefs.tippstart.time (Vorgabe Eröffnung + 15 Min),
   * wenn „Formulare täglich“ und „Tipp-Bogen nach Börsenstart“ an sind und die Tagesrunde des Tippspiels Fragen hat, die
   * auf keinem offenen Bogen stehen. Eigene Sendung (zählt zur Tagesgrenze).
   */
  #startTick(pid, rec, prefs, now, { min, trading }) {
    if (!prefs.formulare?.on || !prefs.tippstart?.on || !trading) return;
    const at = this.tipStartMin();
    if (at === null || min < at || (min - at) * 60_000 > CATCHUP_MS) return;
    const key = this.editionKey('kurier', now);
    if (rec.last?.tippstart === key) return;
    if (this.queue.some((j) => j.pid === pid && j.kind === 'tippstart' && j.key === key)) return;
    const p = this.g.players.get(pid);
    const done = () => { rec.last = { ...(rec.last ?? {}), tippstart: key }; this.#save(pid); };
    if (!p || !this.#dailyKinds(p, key, prefs, true).length) { done(); return; }   // keine neuen Fragen: nichts senden
    if (this.enqueue(pid, 'tippstart', { key }) === 'limit') done();
  }

  /** Ereignis-Unterlagen eines Spielers einreihen (je Ereignis einmal; rec.seen merkt sich die letzten SEEN_MAX je Art) */
  #events(pid, rec, prefs, now) {
    const g = this.g, p = g.players.get(pid);
    if (!p) return;
    let dirty = false;
    const seen = (rec.seen ??= {});
    const fresh = (kind, id) => {
      const a = (seen[kind] ??= []);
      if (a.includes(id)) return false;
      a.push(id);
      if (a.length > SEEN_MAX) a.splice(0, a.length - SEEN_MAX);
      dirty = true;
      return true;
    };
    const watch = new Set(p.watch ?? []);
    // Börsenprospekt: neuer Börsengang in der Zeichnungsfrist – eingeschaltet oder Aktie auf der Merkliste
    for (const x of g.ipo?.pending ?? []) {
      if (!x?.id || (x.status && x.status !== 'signup') || x.closeDay < g.day) continue;
      if (!prefs.prospekt.on && !watch.has(x.symbol)) continue;
      if (fresh('prospekt', x.id)) this.enqueue(pid, 'prospekt', { key: this.refKey(x.symbol, now), ref: x.id });
    }
    // HV-Einladung: offene Versammlung, Spieler hält Aktien
    if (prefs.hv.on) {
      for (const m of g.agm?.open ?? []) {
        if (!m?.id || (m.endsAt && m.endsAt <= this.now()) || !(p.positions?.[m.symbol]?.qty > 0)) continue;
        if (fresh('hv', m.id)) this.enqueue(pid, 'hv', { key: this.refKey(m.symbol, now), ref: m.id });
      }
    }
    // Analystenmappe: Depotwerte am Vortag der Quartalszahlen
    if (prefs.mappe.auto) {
      for (const [sym, pos] of Object.entries(p.positions ?? {})) {
        const s = g.stocks?.get(sym);
        const day = s?.fund?.nextEarningsDay;
        if (!(pos?.qty > 0) || s?.kind !== 'stock' || s.delisted || !Number.isFinite(day) || day - g.day !== 1) continue;
        if (fresh('mappe', `${sym}:${day}`)) this.enqueue(pid, 'mappe', { key: this.refKey(sym, now), ref: sym });
      }
    }
    // Vorstandsmappe: neuer Quartalsbericht (wahlweise auch Monatszwischenstand) der eigenen Firma
    if (prefs.vorstand.on) {
      const pf = g.firm?.firmOf?.(pid);
      const last = pf && pf.status !== 'closed' ? (pf.monthly ?? []).at(-1) : null;
      if (last && (last.kind === 'q' || prefs.vorstand.monthly) && Number.isFinite(last.day) && last.day >= g.day - 3) {
        if (fresh('vorstand', `${pf.symbol}:${last.report}:${last.kind}:${last.day}`)) this.enqueue(pid, 'vorstand', { key: this.refKey(pf.symbol, now), ref: pf.symbol });
      }
    }
    if (dirty) this.#save(pid);
  }

  /** nach Handelsschluss die Kursursachen des Tages für die Morgenausgabe merken (einmal je Handelstag) */
  #snapshot() {
    const mk = this.g.market;
    if (!mk || mk.phase !== 'closed' || !((mk.lastCloseAt ?? 0) > (mk.openedAt ?? Infinity))) return;
    if (this.snap?.day === this.g.day) return;
    const syms = new Set();
    for (const pid of this.recs.keys()) {
      const p = this.g.players.get(pid);
      if (!p) continue;
      for (const [s, x] of Object.entries(p.positions ?? {})) if (x?.qty) syms.add(s);
      for (const s of p.watch ?? []) syms.add(s);
    }
    try { this.snap = whySnapshot(this.g, [...syms].slice(0, 200)); } catch { this.snap = null; }
    if (this.snap) this.snap.day = this.g.day;
  }

  // ---------------------------------------------------------------- Rückkanal (Schritt 3): Formulare, Vorschläge, Tagebuch
  #saveForm(f) { this.q.fPut.run(f.id, f.pid, JSON.stringify(f), Date.now()); }
  #formsOf(pid) { return [...this.forms.values()].filter((f) => f.pid === pid); }
  /** Formulare, Vorschläge und Tagebuchseiten eines Spielers löschen (Entkoppeln, Konto gelöscht) */
  #dropPlayerData(pid) {
    for (const f of this.#formsOf(pid)) this.forms.delete(f.id);
    try { this.q.fDelP.run(pid); this.q.dDelP.run(pid); } catch { /* Datenbank zu */ }
  }

  /**
   * Formular zum Ankreuzen (oder die Tagebuch-Vorlage) anlegen und senden. Zählt zur Tagesgrenze.
   * Inhalt und Lage der Kästchen werden jetzt festgelegt und gespeichert.
   */
  sendForm(p, kind) {
    const why = this.unavailable();
    if (why) throw Object.assign(new Error(why), { status: 503 });
    const r = this.recs.get(p.id);
    if (!r?.box) throw Object.assign(new Error('Erst unter Einstellungen das reMarkable koppeln.'), { status: 409 });
    if (r.state === 'abgelaufen') throw Object.assign(new Error('Die Kopplung ist abgelaufen – bitte neu koppeln.'), { status: 409 });
    if (!FORMS.includes(kind)) throw Object.assign(new Error('Unbekanntes Formular'), { status: 400 });
    const now = this.now();
    const dev = this.prefsOf(r).dev;
    const model = formModel(this.g, p, kind, { id: newFormId(kind), now, include: kind === 'ordermappe' ? this.#omInclude(p.id) : [] });
    const name = formDocName(model);
    if (kind === 'tagebuch' && this.#formsOf(p.id).some((f) => f.kind === 'tagebuch' && f.name === name && f.state !== 'fehler')) {
      throw Object.assign(new Error('Die Tagebuch-Vorlage von heute ist schon unterwegs bzw. auf dem Gerät.'), { status: 409 });
    }
    const f = { id: model.id, pid: p.id, kind, name, dev, created: now, expires: model.expires, state: 'wartet', model, layout: kind === 'tagebuch' ? null : formLayout(model, dev), proposals: [] };
    this.forms.set(f.id, f);
    const ok = this.enqueue(p.id, kind, { key: name, ref: f.id });
    if (ok !== true) {
      this.forms.delete(f.id);
      if (ok === 'limit') throw Object.assign(new Error(`Heute sind schon ${this.dailyMax(r)} Sendungen unterwegs gewesen – morgen geht es weiter.`), { status: 429 });
      throw Object.assign(new Error('Dieses Formular ist schon unterwegs.'), { status: 409 });
    }
    this.#saveForm(f);
    this.#trimForms(p.id);
    if (kind === 'ordermappe') this.#omTaken(p.id, model);
    this.stats.jeArt[`form_${kind}`] = (this.stats.jeArt[`form_${kind}`] ?? 0) + 1;
    return this.backView(p);
  }

  /** Knopf „Formulare abholen“ (gedrosselt): Auftrag einreihen, nichts zählt zur Tagesgrenze */
  fetchNow(p) {
    const why = this.unavailable();
    if (why) throw Object.assign(new Error(why), { status: 503 });
    const r = this.recs.get(p.id);
    if (!r?.box) throw Object.assign(new Error('Erst unter Einstellungen das reMarkable koppeln.'), { status: 409 });
    if (r.state === 'abgelaufen') throw Object.assign(new Error('Die Kopplung ist abgelaufen – bitte neu koppeln.'), { status: 409 });
    const last = (this.lastFetchBtn ??= new Map()).get(p.id) ?? 0;
    if (Date.now() - last < FETCH_BTN_GAP) throw Object.assign(new Error('Bitte eine Minute warten – gerade erst abgeholt.'), { status: 429 });
    if (!this.#limit('fetch', p.id, FETCH_BTN_MAX, FETCH_BTN_WINDOW)) throw Object.assign(new Error('Höchstens sechsmal je Stunde abholen.'), { status: 429 });
    this.lastFetchBtn.set(p.id, Date.now());
    this.enqueue(p.id, 'abholen', { free: true, manual: true });
    return this.backView(p);
  }

  /** Uhrzeiten (Minuten des Tages, Zeitzone der Börse) für das Abholen zu festen Zeiten an Handelstagen */
  fetchSlots() {
    const cfg = this.cfg();
    const open = hhmm(cfg.openTime) ?? 9 * 60, close = hhmm(cfg.closeTime) ?? 17 * 60 + 30;
    const noon = FETCH_NOON > open + 30 && FETCH_NOON < close - 60 ? FETCH_NOON : Math.round((open + close) / 2);
    return [Math.max(0, open - FETCH_BEFORE_OPEN), noon, Math.max(open, close - FETCH_BEFORE_CLOSE)];
  }

  /**
   * Abholen, solange ein Formular offen ist: zyklisch höchstens alle 15 Minuten, ohne Änderung seltener (bis 2 Stunden);
   * dazu an Handelstagen zu festen Zeiten (fetchSlots) – nicht, wenn gerade (in den 10 Minuten davor) abgeholt wurde.
   */
  #backTick(pid, rec, now, { min = null, trading = false } = {}) {
    const open = this.#formsOf(pid).some((f) => f.state === 'offen');
    if (!open) return;
    const back = rec.back ?? {};
    // vor dem Tippschluss einer Frage auf einem offenen Tipp-Bogen (auch außerhalb der festen Termine)
    const due = this.#lockSlot(pid, now);
    if (due !== null && (back.at ?? 0) < due) {
      if (this.enqueue(pid, 'abholen', { free: true }) === true) this.stats.abholFristen++;
      return;
    }
    if (trading && min !== null) {
      for (const at of this.fetchSlots()) {
        if (min < at || min - at > 60) continue;
        const slotTs = now - (min - at) * 60_000;
        if ((back.at ?? 0) >= slotTs - FETCH_SLOT_SKIP_MS) continue;   // gerade erst (bzw. seit dem Termin schon) abgeholt
        if (this.enqueue(pid, 'abholen', { free: true }) === true) this.stats.abholTermine++;
        return;
      }
    }
    const gap = Math.max(FETCH_MIN_MS, Math.min(FETCH_MAX_MS, back.gap ?? FETCH_MIN_MS));
    if (now - (back.at ?? 0) < gap) return;
    this.enqueue(pid, 'abholen', { free: true });
  }

  /**
   * Abholtermin vor einer Frist: frühester Zeitpunkt lockAt − FETCH_BEFORE_LOCK_MS, der jetzt läuft (now zwischen diesem
   * Zeitpunkt und dem Tippschluss) – für Fragen auf offenen Tipp-Bögen. null = keiner.
   */
  #lockSlot(pid, now) {
    let best = null;
    for (const f of this.#formsOf(pid)) {
      if (f.state !== 'offen' || f.kind !== 'tippbogen') continue;
      for (const r of f.model?.rows ?? []) {
        const lock = this.#lockOf(r);
        if (!Number.isFinite(lock)) continue;
        const at = lock - FETCH_BEFORE_LOCK_MS;
        if (now >= at && now < lock && (best === null || at < best)) best = at;
      }
    }
    return best;
  }

  /** „um 08:00 Uhr“ bzw. „am Do 17.12. um 08:00 Uhr“ (anderer Tag als ref) */
  #atText(ts, ref = this.now()) {
    const tz = this.cfg().timezone ?? 'Europe/Berlin';
    const a = tzParts(ts, tz), r = tzParts(ref, tz);
    const t = `um ${String(a.hh).padStart(2, '0')}:${String(a.mm).padStart(2, '0')} Uhr`;
    if (a.y === r.y && a.m === r.m && a.d === r.d) return t;
    return `am ${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][wdOf(a)]} ${String(a.d).padStart(2, '0')}.${String(a.m).padStart(2, '0')}. ${t}`;
  }

  /**
   * Tipp-Bogen: offene Vorschläge zu Fragen, die schon geschlossen sind, verfallen mit Grund („Frage schloss um …“).
   * why: Zusatz zum Grund. Liefert die betroffenen Zeilen [{row, lock}].
   */
  #lapseTips(f, now, why) {
    if (f.kind !== 'tippbogen') return [];
    const rows = new Map((f.model?.rows ?? []).map((r) => [r.key, r]));
    const out = [];
    for (const pr of f.proposals ?? []) {
      if (!OPEN_STATES.has(pr.status) || pr.type !== 'tip') continue;
      const row = rows.get(pr.row);
      const lock = this.#lockOf(row ?? { qid: pr.values?.qid });
      if (!(now >= lock)) continue;
      pr.status = 'verfallen';
      pr.updated = now;
      pr.note = `Frage schloss ${this.#atText(lock, now)}${why ? ` – ${why}` : ''}. Ausgeführt wurde nichts.`;
      out.push({ row, lock });
    }
    return out;
  }

  /** Fragetexte für den Posteingang: „Frage …“ (08:00), höchstens vier */
  #tipList(items, now) {
    const t = items.slice(0, 4).map((x) => `„${String(x.row?.text ?? 'Frage').slice(0, 70)}${String(x.row?.text ?? '').length > 70 ? ' …' : ''}“ (${this.#atText(x.lock, now).replace(/^um /, '')})`);
    return `${t.join(', ')}${items.length > 4 ? ` und ${items.length - 4} weitere` : ''}`;
  }

  /**
   * Formulare nach 3 Handelstagen verfallen lassen (mit Hinweis), Tagebuchbände still schließen. Erledigte Formulare
   * (vom Formular des nächsten Tages abgelöst) behalten ihren Zustand; ihre offenen Vorschläge verfallen ebenso.
   */
  #expire(now) {
    for (const f of this.forms.values()) {
      // Tipp-Bogen: einzelne Fragen schließen vor dem Bogen – ihre offenen Vorschläge verfallen mit Grund
      if (f.kind === 'tippbogen' && (f.state === 'offen' || f.state === 'erledigt') && now <= f.expires) {
        const late = this.#lapseTips(f, now, 'nicht rechtzeitig bestätigt');
        if (late.length) {
          this.#saveForm(f);
          this.#note(f.pid, `reMarkable: Tippfrage geschlossen (${f.model?.id ?? ''})`, `Auf dem Tipp-Bogen „${f.name}“ ${late.length === 1 ? 'ist eine Frage' : `sind ${late.length} Fragen`} geschlossen, bevor du bestätigt hast: ${this.#tipList(late, now)}. ${late.length === 1 ? 'Der Vorschlag ist' : 'Die Vorschläge sind'} damit hinfällig – ausgeführt wurde nichts.`);
        }
      }
      if (!(now > f.expires)) continue;
      const done = f.state === 'erledigt';
      if (!(f.state === 'offen' || f.state === 'wartet' || (done && (f.proposals ?? []).some((x) => OPEN_STATES.has(x.status))))) continue;
      if (!done) f.state = 'verfallen';
      const late = this.#lapseTips(f, now, 'der Tipp-Bogen ist abgelaufen');
      let n = late.length;
      for (const pr of f.proposals ?? []) if (OPEN_STATES.has(pr.status)) { pr.status = 'verfallen'; pr.updated = now; n++; }
      this.#saveForm(f);
      if (!done) this.#queueCleanup(f);   // sofort vom Gerät (bzw. nach Erledigt), nicht erst beim nächsten Versand
      if (f.kind === 'tagebuch' || (done && !n) || (f.kind === 'analyse' && !n)) continue;   // Mappe ohne offene Vorschläge: still
      this.stats.verfallen++;
      const mode = this.prefsOf(this.recs.get(f.pid)).abgelaufen?.mode;
      const away = done || f.dir !== SUB.formulare ? '' : mode === 'verschieben' ? ' Auf dem reMarkable wandert es nach „Formulare/Erledigt“.' : ' Es wird vom reMarkable entfernt.';
      const hin = n ? ` ${n} nicht bestätigte${n === 1 ? 'r Vorschlag ist' : ' Vorschläge sind'} damit hinfällig – ausgeführt wurde nichts.` : '';
      let text;
      if (f.kind === 'tippbogen') {
        const rows = (f.model?.rows ?? []).map((r) => ({ row: r, lock: this.#lockOf(r) })).filter((x) => Number.isFinite(x.lock));
        text = `Der Tipp-Bogen „${f.name}“ ist abgelaufen: Alle Fragen darauf sind geschlossen – ${this.#tipList(rows, now)}.${hin}${away} Neue Fragen kommen mit dem nächsten Tipp-Bogen.`;
      } else {
        text = `Das Formular „${f.name}“ galt bis ${f.model?.validText ?? `${VALID_DAYS_TEXT}`} und ist jetzt verfallen.${hin}${away} Für neue Aufträge ein neues Formular senden.`;
      }
      this.#note(f.pid, `reMarkable: ${KIND_NAME[f.kind]} ${f.model?.id ?? ''} verfallen`, text);
    }
  }

  /** Hinweis im Posteingang (Rückkanal) */
  #note(pid, title, text) {
    try { this.g.notify(pid, { kind: 'info', title, text, action: { rmBack: true } }); } catch { /* Posteingang nicht erreichbar */ }
  }

  /** Datei von rmapi get im Arbeitsordner lesen (Größenlimit, nur reguläre Datei) und löschen */
  async #download(conf, dir, remote, name) {
    await this.#call(conf, ['get', remote]);
    for (const ext of ['rmdoc', 'zip']) {
      const fp = path.join(dir, `${name}.${ext}`);
      let st;
      try { st = fs.lstatSync(fp); } catch { continue; }
      try {
        if (!st.isFile()) throw Object.assign(new Error('Kein Dokument'), { kind: 'doc' });
        if (st.size > DOC_MAX_BYTES) throw Object.assign(new Error('Dokument zu groß (über 20 MB)'), { kind: 'doc' });
        return fs.readFileSync(fp);
      } finally { try { fs.rmSync(fp, { force: true }); } catch { /* Ordner wird ohnehin gelöscht */ } }
    }
    throw Object.assign(new Error('Download nicht gefunden'), { kind: 'doc' });
  }

  /** Abholen: Liste lesen, geänderte Formulare herunterladen, auswerten; Tagebuch übernehmen */
  async #fetch(job, p, conf, dir) {
    const pid = job.pid, now = this.now();
    const rec = this.recs.get(pid);
    if (!rec) return;
    const back = (rec.back ??= { gap: FETCH_MIN_MS, at: 0 });
    back.docs ??= {};
    this.stats.abgeholt++;
    const top = listOf(await this.#call(conf, ['-json', 'ls', `/${FOLDER}`]));
    const lists = new Map([['', top]]);
    const listIn = async (sub) => { if (!lists.has(sub)) lists.set(sub, await this.#lsDir(conf, sub, top)); return lists.get(sub); };
    let added = 0, changed = 0, pages = 0;
    const touched = [], late = [];
    for (const f of this.#formsOf(pid).filter((x) => x.state === 'offen')) {
      // im eigenen Ordner, sonst (noch nicht verschoben) am alten flachen Ort
      const doc = (l) => l.find((x) => x.type !== 'CollectionType' && x.name === f.name);
      const sub = f.dir ?? DIR_OF[f.kind] ?? '';
      let where = sub, e = doc(await listIn(sub));
      if (!e && sub) { e = doc(top); where = ''; }
      f.missing = !e;
      if (!e) { this.#saveForm(f); continue; }
      if (where !== f.dir) f.dir = where;
      const sig = `${e.version ?? ''}|${e.modifiedClient ?? ''}`;
      if (sig === f.sig && !f.err) { this.stats.unveraendert++; continue; }
      let buf;
      try { buf = await this.#download(conf, dir, `${dirPath(where)}/${f.name}`, f.name); } catch (err) {
        if (err instanceof RmError) throw err;
        f.err = { at: now, text: String(err.message).slice(0, 120) }; this.stats.dokFehler++; this.#saveForm(f); continue;
      }
      this.stats.heruntergeladen++;
      try {
        const doc = readDoc(buf, { maxPages: f.kind === 'tagebuch' ? 200 : 40 });
        if (f.kind === 'tagebuch') pages += this.#diaryFromDoc(pid, { id: f.id, name: f.name, dev: f.dev, rows: f.model.rows }, doc, now);
        else {
          const ev = evaluate(doc, f.layout, { dev: f.dev });
          const r = mergeProps(f, buildProps({ rows: f.model.rows }, ev.decisions), now);
          f.cal = ev.cal;
          f.decisions = ev.decisions;
          // Kreuze zu Fragen, die beim Abholen schon geschlossen sind: verfallen mit Grund (nicht unter „zu bestätigen“)
          const tooLate = this.#lapseTips(f, now, `beim Abholen ${this.#atText(now, now)} war es zu spät`);
          if (tooLate.length) { late.push({ f, items: tooLate }); this.stats.tippZuSpaet += tooLate.length; }
          const fresh = Math.max(0, r.added + r.changed - tooLate.length);
          added += Math.min(r.added, fresh); changed += fresh - Math.min(r.added, fresh);
          if (fresh) touched.push(f);
          this.stats.vorschlaege += r.added;
        }
        f.sig = sig; f.err = null; f.fetchedAt = now;
      } catch (err) {
        f.err = { at: now, text: `Dokument nicht lesbar: ${String(err?.message ?? '').slice(0, 100)}` };
        this.stats.dokFehler++;
      }
      this.#saveForm(f);
    }
    // eigene Notizbücher im Unterordner WiBoSim/Tagebuch (höchstens zehn je Abholung; die Vorlagen sind Formulare)
    if (top.some((x) => x.type === 'CollectionType' && x.name === DIARY_FOLDER)) {
      const sub = (await listIn(DIARY_FOLDER)).filter((x) => x.type !== 'CollectionType' && SAFE_DOC.test(String(x.name ?? '')) && !String(x.name).includes('..') && !DIARY_NAME_RE.test(String(x.name)));
      let n = 0;
      for (const e of sub) {
        const key = String(e.id ?? e.name).slice(0, 80);
        const sig = `${e.version ?? ''}|${e.modifiedClient ?? ''}`;
        if (back.docs[key] === sig) continue;
        if (++n > 10) break;
        try {
          const buf = await this.#download(conf, dir, `/${FOLDER}/${DIARY_FOLDER}/${e.name}`, e.name);
          const doc = readDoc(buf, { maxPages: 200 });
          pages += this.#diaryFromDoc(pid, { id: key, name: String(e.name), dev: this.prefsOf(rec).dev, rows: null }, doc, now);
          back.docs[key] = sig;
          this.stats.heruntergeladen++;
        } catch (err) {
          if (err instanceof RmError) throw err;
          this.stats.dokFehler++;
          back.docs[key] = sig;   // nicht lesbar: nicht bei jedem Abholen erneut
        }
      }
      const keys = Object.keys(back.docs);
      if (keys.length > 60) for (const k of keys.slice(0, keys.length - 60)) delete back.docs[k];
    }
    back.at = now;
    back.gap = added || changed || pages ? FETCH_MIN_MS : Math.min(FETCH_MAX_MS, Math.max(FETCH_MIN_MS, (back.gap ?? FETCH_MIN_MS) * 2));
    back.last = { at: now, added, changed, pages };
    this.stats.tagebuchSeiten += pages;
    if (added || changed) {
      const n = added + changed;
      try {
        this.g.notify(pid, {
          kind: 'remarkable', title: `Vom reMarkable: ${n} ${n === 1 ? 'Vorschlag' : 'Vorschläge'} zum Bestätigen`,   // Kategorie „reMarkable-Vorschläge“ (Push abschaltbar)
          text: `Aus ${touched.map((f) => `„${KIND_NAME[f.kind]} ${f.model.id}“`).join(', ')}: ${touched.flatMap((f) => (f.proposals ?? []).filter((x) => OPEN_STATES.has(x.status))).slice(0, 4).map((x) => propSummary(x)).join(' · ')}. Ausgeführt wird erst, wenn du im Spiel bestätigst.`,
          action: { rmBack: true, n },
        });
      } catch { /* Posteingang nicht erreichbar */ }
    }
    for (const x of late) {
      this.#note(pid, `Vom reMarkable: ${x.items.length === 1 ? 'Tipp kam zu spät' : `${x.items.length} Tipps kamen zu spät`}`,
        `Auf dem Tipp-Bogen „${x.f.name}“ ${x.items.length === 1 ? 'war die Frage' : 'waren die Fragen'} beim Abholen schon geschlossen: ${this.#tipList(x.items, now)}. Ausgeführt wurde nichts – der Vorschlag steht unter „Erledigt und verfallen“.`);
    }
  }

  /** Seiten eines Tagebuchs (Vorlage oder eigenes Notizbuch) als SVG übernehmen; neue bzw. geänderte Seiten zählen */
  #diaryFromDoc(pid, src, doc, now) {
    const tz = this.cfg().timezone ?? 'Europe/Berlin';
    const today = ymd(tzParts(now, tz));
    let n = 0;
    for (const pg of doc.pages) {
      if (!pg.hash || !pg.lines.some((l) => l.n > 0)) continue;
      const id = `${pid}:${src.id}:${pg.id}`.slice(0, 200);
      let old = null;
      try { const r = this.q.dGet.get(id, pid); old = r ? JSON.parse(r.data) : null; } catch { old = null; }
      if (old?.hash === pg.hash) continue;
      const row = src.rows && pg.pdf !== null ? src.rows[pg.pdf] : null;
      let svg, w, h;
      if (src.rows) {
        const gd = diaryGuides(src.dev);
        const c = diaryMapping(pg, { pdfW: gd.W, dev: src.dev });
        svg = pageSvg(pg.lines, { w: gd.W, h: gd.H, c, guides: gd, title: row?.label ?? 'Eingefügte Seite' });
        w = gd.W; h = gd.H;
      } else {
        const c = diaryMapping(pg, { dev: src.dev });
        svg = pageSvg(pg.lines, { w: c.w, h: c.h, c });
        w = c.w; h = c.h;
      }
      const date = row?.date ?? old?.date ?? today;
      const data = { doc: src.name, page: pg.i + 1, label: row?.label ?? '', hash: pg.hash, svg, w: Math.round(w), h: Math.round(h), first: old?.first ?? now, changed: now };
      this.q.dPut.run(id, pid, date, JSON.stringify(data), now);
      n++;
    }
    if (n) try { this.q.dTrim.run(pid, pid, DIARY_KEEP); } catch { /* bleibt */ }
    return n;
  }

  /** Ansicht „Vom reMarkable“: Formulare, Vorschläge mit Kurs, Kosten und Warnungen, Abholen */
  backView(p) {
    const r = this.recs.get(p.id);
    const now = this.now();
    const forms = this.#formsOf(p.id).sort((a, b) => b.created - a.created);
    const isOpen = (f, pr) => OPEN_STATES.has(pr.status) && (f.state === 'offen' || f.state === 'erledigt') && now <= f.expires;
    // Absicherungen aus Beschlussbögen: frühere offene Vorschläge zählen bei den Grenzen mit (ältester zuerst)
    const ahead = new Map(), seen = [];
    const byAge = [...forms].sort((a, b) => a.created - b.created || String(a.id).localeCompare(String(b.id)));
    for (const f of byAge) {
      for (const pr of f.proposals ?? []) {
        if (pr.type !== 'beschluss' || pr.values?.group !== 'hedge' || !isOpen(f, pr)) continue;
        ahead.set(pr.id, [...seen]);
        seen.push(pr.values);
      }
    }
    const props = [];
    for (const f of forms) {
      for (const pr of f.proposals ?? []) {
        const open = isOpen(f, pr);
        props.push({
          id: pr.id, form: f.model?.id ?? f.id, formKind: f.kind, row: pr.row, rev: pr.rev, type: pr.type, status: pr.status, note: pr.note ?? '',
          text: propSummary(pr), values: pr.values, open: pr.open ?? [], result: pr.result ?? '', created: pr.created, updated: pr.updated, decided: pr.decided ?? null,
          live: open ? liveProp(this.g, p, pr, { ahead: ahead.get(pr.id) ?? [] }) : null,
        });
      }
    }
    props.sort((a, b) => (OPEN_STATES.has(b.status) - OPEN_STATES.has(a.status)) || (b.updated - a.updated));
    const queued = this.queue.some((j) => j.pid === p.id && j.kind === 'abholen') || (this.busy?.pid === p.id && this.busy.kind === 'abholen');
    const back = r?.back ?? {};
    const hasOpen = forms.some((f) => f.state === 'offen');
    let diary = 0;
    try { diary = this.q.dCount.get(p.id)?.n ?? 0; } catch { diary = 0; }
    return {
      available: !this.unavailable(), reason: this.unavailable(), paired: !!r?.box, state: r?.box ? (r.state ?? 'ok') : 'frei',
      forms: forms.slice(0, 20).map((f) => ({
        id: f.model?.id ?? f.id, kind: f.kind, title: KIND_NAME[f.kind], name: f.name, created: f.created, expires: f.expires, state: f.state,
        sentAt: f.sentAt ?? null, fetchedAt: f.fetchedAt ?? null, missing: !!f.missing, dir: f.dir ?? null, auto: !!f.auto, err: f.err?.text ?? '', grid: f.cal?.grid ?? null, alt: f.cal?.alt ?? null,
        open: (f.proposals ?? []).filter((x) => OPEN_STATES.has(x.status)).length,
      })),
      proposals: props.slice(0, 80),
      openCount: props.filter((x) => OPEN_STATES.has(x.status) && x.live).length,
      fetch: { at: back.at ?? null, queued, next: hasOpen ? (back.at ?? 0) + Math.max(FETCH_MIN_MS, back.gap ?? FETCH_MIN_MS) : null, last: back.last ?? null },
      diary, kinds: FORMS.filter((k) => k !== 'beschluss' || this.g.firm?.firmOf?.(p.id)?.owner === p.id).map((k) => ({ id: k, label: KIND_NAME[k] })), daily: { used: this.dailyUsed(r), max: this.dailyMax(r) }, now,
      auto: { on: !!this.prefsOf(r).formulare?.on, time: this.prefsOf(r).kurier?.time ?? null, slots: this.fetchSlots().map(fmtMin),
        evening: this.prefsOf(r).formulare?.on && this.prefsOf(r).tippabend?.on ? (this.prefsOf(r).abend?.time ?? null) : null,
        start: this.prefsOf(r).formulare?.on && this.prefsOf(r).tippstart?.on ? fmtMin(this.tipStartMin()) : null,
        expired: this.prefsOf(r).abgelaufen?.mode ?? 'entfernen', beforeLock: FETCH_BEFORE_LOCK_MS / 60_000 },
      folders: { formulare: `${FOLDER}/${SUB.formulare}`, erledigt: `${FOLDER}/${SUB.erledigt}`, tagebuch: `${FOLDER}/${SUB.tagebuch}` },
    };
  }

  #prop(p, id) {
    const fid = String(id ?? '').split('.')[0];
    const f = this.forms.get(fid);
    const pr = f?.pid === p.id ? (f.proposals ?? []).find((x) => x.id === id) : null;
    if (!pr) throw Object.assign(new Error('Vorschlag nicht gefunden'), { status: 404 });
    return { f, pr };
  }

  /** Vorschlag bestätigen – erst jetzt wird gehandelt. input: Angaben für unklare Teile. */
  confirm(p, id, input = {}) {
    const { f, pr } = this.#prop(p, id);
    if (!OPEN_STATES.has(pr.status)) throw Object.assign(new Error('Über diesen Vorschlag ist schon entschieden.'), { status: 409 });
    if (!(f.state === 'offen' || f.state === 'erledigt') || this.now() > f.expires) throw Object.assign(new Error('Das Formular ist verfallen – bitte ein neues senden.'), { status: 409 });
    let r;
    try { r = execProp(this.g, p, pr, input, { includeOrder: (sym) => this.#includeOrder(p.id, sym) }); } catch (e) {
      // wirft bei Fehlern: Vorschlag bleibt offen; beim Beschlussbogen steht der Grund am Vorschlag
      if (pr.type === 'beschluss') { pr.fail = { at: this.now(), text: String(e?.message ?? 'Fehler').slice(0, 200) }; pr.note = `Nicht ausgeführt: ${pr.fail.text}`; this.#saveForm(f); }
      throw e;
    }
    Object.assign(pr, { status: 'bestaetigt', values: r.values, open: [], result: r.text, decided: this.now(), updated: this.now() });
    this.#saveForm(f);
    this.stats.bestaetigt++;
    this.#maybeRenew(f);
    return { ok: true, text: r.text };
  }

  /** alle klaren Vorschläge bestätigen (unklare bleiben stehen); Ergebnis je Vorschlag */
  confirmAll(p) {
    const out = [];
    for (const f of this.#formsOf(p.id)) {
      if (!(f.state === 'offen' || f.state === 'erledigt') || this.now() > f.expires) continue;
      for (const pr of f.proposals ?? []) {
        if (pr.status !== 'offen') continue;
        try { out.push({ id: pr.id, ok: true, text: this.confirm(p, pr.id).text }); } catch (e) { out.push({ id: pr.id, ok: false, text: String(e?.message ?? 'Fehler').slice(0, 200) }); }
      }
    }
    return { results: out, view: this.backView(p) };
  }

  /** Vorschlag verwerfen */
  reject(p, id) {
    const { f, pr } = this.#prop(p, id);
    if (!OPEN_STATES.has(pr.status)) throw Object.assign(new Error('Über diesen Vorschlag ist schon entschieden.'), { status: 409 });
    Object.assign(pr, { status: 'verworfen', decided: this.now(), updated: this.now() });
    this.#saveForm(f);
    this.stats.verworfen++;
    this.#maybeRenew(f);
    return this.backView(p);
  }

  /** Tagebuchseiten (neueste zuerst), Suche nach Datum „JJJJ“, „JJJJ-MM“ oder „JJJJ-MM-TT“ */
  diary(p, { q = '', limit = 24, week = '' } = {}) {
    if (week) return this.diaryWeek(p, { key: week, limit: 60 });
    const qq = /^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(q ?? '')) ? String(q) : '';
    const n = Math.max(1, Math.min(60, Number(limit) || 24));
    let rows = [];
    try { rows = this.q.dList.all(p.id, qq, qq, n); } catch { rows = []; }
    return {
      q: qq,
      pages: rows.map((r) => { let d = {}; try { d = JSON.parse(r.data); } catch { d = {}; } return { id: r.id.split(':').slice(1).join(':'), date: r.date, doc: d.doc ?? '', page: d.page ?? null, label: d.label ?? '', svg: d.svg ?? '', w: d.w, h: d.h, changed: d.changed ?? r.updated }; }),
    };
  }

  // ---------------------------------------------------------------- Analystenmappe mit Ankreuzseite
  /**
   * Formular zur Analystenmappe anlegen (bei einem neuen Versuch dasselbe): Modell der Mappe, Inhalt und Lage der
   * Ankreuzseite stehen ab jetzt fest und werden gespeichert (rm_forms) – ausgewertet wird gegen diese Lage. Mit dem
   * Ersatz-Satz der Tests (render-Option) gibt es keine Ankreuzseite und damit kein Formular.
   */
  #mappeForm(job, p, rec) {
    if (this.renderFn) return null;
    const have = job.formId ? this.forms.get(job.formId) : null;
    if (have) return have;
    const now = this.now(), dev = this.prefsOf(rec).dev;
    const mappe = mappeModel(this.g, job.ref, p, { now });
    if (mappe.price) delete mappe.price.raw;   // nur für Berechnungen, nicht für den Satz
    const model = mappeFormModel(this.g, p, mappe, { id: newFormId('analyse'), now });
    const f = { id: model.id, pid: p.id, kind: 'analyse', name: `${docName.mappe(job.key)} ${model.id}`, symbol: model.symbol, dev, created: now, expires: model.expires, state: 'wartet', model, mappe, layout: formLayout(model, dev), proposals: [] };
    this.forms.set(f.id, f);
    this.#saveForm(f);
    this.#trimForms(p.id);
    job.formId = f.id;
    this.stats.jeArt.form_analyse = (this.stats.jeArt.form_analyse ?? 0) + 1;
    return f;
  }

  /** Satz der Analystenmappe aus dem gespeicherten Modell; danach liegt die Ankreuzseite auf den letzten Seiten (p0) */
  async #renderMappeForm(f, key) {
    if (!(await pdfReady())) throw new RmError('fehler', 'PDF-Erzeugung auf dem Server nicht verfügbar.');
    const t = performance.now();
    const r = await renderPdf('mappe', { ...f.mappe, form: { model: f.model, layout: f.layout } }, { dev: f.dev, inline: this.inlinePdf });
    const ms = Math.round(performance.now() - t);
    this.stats.satzMs += ms; this.stats.satzMaxMs = Math.max(this.stats.satzMaxMs, ms);
    const off = r.pages - checkPages(f.layout);
    if (off !== f.layout.p0) { f.layout = shiftLayout(f.layout, off); this.#saveForm(f); }
    return { pdf: r.pdf, name: f.name ?? `${docName.mappe(key)} ${f.id}`, ext: 'pdf', pages: r.pages };
  }

  /** vorgemerkte Aktien für die nächste Ordermappe („morgen in die Ordermappe“, rec.omInclude), abgelaufene fallen weg */
  #omInclude(pid) {
    const rec = this.recs.get(pid);
    const list = (rec?.omInclude ?? []).filter((x) => x && typeof x.s === 'string' && x.until > this.now());
    if (rec && list.length !== (rec.omInclude ?? []).length) { rec.omInclude = list; this.#save(pid); }
    return list.map((x) => x.s);
  }
  /** vormerken (höchstens OM_INCLUDE_MAX, gilt OM_INCLUDE_DAYS Handelstage oder bis zur nächsten Ordermappe) */
  #includeOrder(pid, sym) {
    const rec = this.recs.get(pid);
    if (!rec) throw Object.assign(new Error('Erst unter Einstellungen das reMarkable koppeln.'), { status: 409 });
    const until = tradingDeadline(this.now(), this.cfg().timezone ?? 'Europe/Berlin', OM_INCLUDE_DAYS);
    const list = (rec.omInclude ?? []).filter((x) => x?.s !== sym && x?.until > this.now());
    if (list.length >= OM_INCLUDE_MAX) throw Object.assign(new Error(`Höchstens ${OM_INCLUDE_MAX} Aktien vormerken – die nächste Ordermappe nimmt sie auf.`), { status: 409 });
    list.push({ s: sym, until, at: this.now() });
    rec.omInclude = list;
    this.#save(pid);
  }
  /** in eine Ordermappe aufgenommene Vormerkungen sind erledigt */
  #omTaken(pid, model) {
    const rec = this.recs.get(pid);
    if (!rec?.omInclude?.length) return;
    const took = new Set((model.rows ?? []).filter((r) => r.pick).map((r) => r.symbol));
    if (!took.size) return;
    rec.omInclude = rec.omInclude.filter((x) => !took.has(x.s));
    this.#save(pid);
  }

  // ---------------------------------------------------------------- Tagebuch je Woche
  /**
   * Tagebuchseiten einer Woche (Montag bis Sonntag um den Tag key), nach Datum aufsteigend, dazu die Wochen mit Seiten
   * (für das Blättern im Spiel). Liest nur die gespeicherten SVG-Seiten (rm_diary, höchstens DIARY_KEEP je Spieler).
   */
  diaryWeek(p, { key = '', limit = 60 } = {}) {
    const tz = this.cfg().timezone ?? 'Europe/Berlin';
    const today = ymd(tzParts(this.now(), tz));
    const wk = weekRange(key) ?? weekRange(today);
    this.qw ??= {
      range: this.db.prepare('SELECT id, date, data, updated FROM rm_diary WHERE player = ? AND date >= ? AND date <= ? ORDER BY date ASC, updated ASC LIMIT ?'),
      days: this.db.prepare('SELECT date, COUNT(*) AS n FROM rm_diary WHERE player = ? GROUP BY date'),
    };
    let rows = [], days = [];
    try { rows = this.qw.range.all(p.id, wk.from, wk.to, Math.max(1, Math.min(60, Number(limit) || 60))); days = this.qw.days.all(p.id); } catch { rows = []; days = []; }
    const pages = rows.map((r) => { let d = {}; try { d = JSON.parse(r.data); } catch { d = {}; } return { id: r.id.split(':').slice(1).join(':'), date: r.date, day: dayLabel(r.date), doc: d.doc ?? '', page: d.page ?? null, label: d.label ?? '', svg: d.svg ?? '', w: d.w, h: d.h, changed: d.changed ?? r.updated }; })
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.doc < b.doc ? -1 : a.doc > b.doc ? 1 : (a.page ?? 0) - (b.page ?? 0)));
    const weeks = new Map();
    for (const d of days) { const w = weekRange(d.date); if (!w) continue; const x = weeks.get(w.from) ?? { from: w.from, kw: w.kw, year: w.year, n: 0 }; x.n += d.n; weeks.set(w.from, x); }
    return { week: wk, today, pages, weeks: [...weeks.values()].sort((a, b) => (a.from < b.from ? -1 : 1)) };
  }

  // ---------------------------------------------------------------- Spielleitung und Diagnose
  /** Übersicht für die Spielleitung: Zahlen, keine Spieler, keine Geheimnisse */
  adminView() {
    const recs = [...this.recs.values()];
    const by = (f) => recs.filter(f).length;
    return {
      enabled: this.enabled(), secretReady: secretReady(this.env), program: this.binReady(), keyMatches: by((r) => r.key === keyId(this.env)),
      kopplungen: by((r) => r.box), aktiv: by((r) => r.box && (r.state ?? 'ok') === 'ok'), abgelaufen: by((r) => r.state === 'abgelaufen'), mitFehler: by((r) => r.state === 'fehler'),
      morgenausgabe: by((r) => r.box && r.prefs?.kurier?.on), wochenplan: by((r) => r.box && r.prefs?.woche?.on),
      formulareTaeglich: by((r) => r.box && this.prefsOf(r).formulare?.on), ordnerUmgestellt: by((r) => r.box && (r.dirs?.v ?? 0) >= 1),
      eingeschaltet: Object.fromEntries(['abend', 'wochenbericht', 'prospekt', 'hv', 'vorstand'].map((k) => [k, by((r) => r.box && this.prefsOf(r)[k].on)]).concat([['mappeAuto', by((r) => r.box && this.prefsOf(r).mappe.auto)]])),
      tagesgrenze: this.dailyMax(null),
      geraete: Object.fromEntries(DEVICE_IDS.map((d) => [d, by((r) => r.box && (r.prefs?.dev ?? 'move') === d)])),
      warteschlange: this.queue.length, laeuft: !!this.busy,
      // Rückkanal: nur Zahlen (keine Namen, keine Inhalte)
      formulare: [...this.forms.values()].reduce((a, f) => { a[f.state] = (a[f.state] ?? 0) + 1; return a; }, {}),
      vorschlaegeOffen: [...this.forms.values()].reduce((a, f) => a + (f.state === 'offen' || f.state === 'erledigt' ? (f.proposals ?? []).filter((x) => OPEN_STATES.has(x.status)).length : 0), 0),
      seitStart: { ...this.stats, fehlerArten: { ...this.stats.fehlerArten }, jeArt: { ...this.stats.jeArt } },
    };
  }
  diag() { return this.adminView(); }
}

/** Ausgabe von `rmapi -json ls` → Liste (leer, wenn nicht lesbar) */
function listOf(out) {
  try { const a = JSON.parse(String(out).slice(String(out).indexOf('['))); return Array.isArray(a) ? a.filter((x) => x && typeof x === 'object') : []; } catch { return []; }
}
/** Namen eigener Notizbücher, die abgeholt werden (keine Pfadzeichen – rmapi schreibt die Datei unter diesem Namen) */
const SAFE_DOC = /^[\w äöüÄÖÜß.,()+&-]{1,80}$/;

function stateText(r) {
  if (r.state === 'abgelaufen') return 'Kopplung abgelaufen – bitte neu koppeln.';
  if (r.state === 'fehler') return `Letzte Übertragung fehlgeschlagen: ${kindText(r.err?.kind)}`;
  return 'Gekoppelt';
}
