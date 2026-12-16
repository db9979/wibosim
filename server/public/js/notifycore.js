// Benachrichtigungs-Einstellungen: gemeinsamer Kern für Server (src/notifyprefs.js) und Client (js/notifyprefs.js).
// Hier steht die eine Prüfung, ob ein Hinweis einer Kategorie auf einem Weg (In der App, Posteingang, Push, Taby,
// Infomonitor) zugestellt wird – mit Vorgaben, Ruhezeiten und dem Sonderfall „Interviews nur bei Bezug zum Rivalen“.
// Pflichtmeldungen (Orders, Margin, Börsenaufsicht, Spielleitung, Hebelprodukte) haben keine Kategorie und kommen immer;
// für den Infomonitor lassen sie sich trotzdem einzeln wählen (EINK_SYS_CATS).

/** Wege, auf denen ein Hinweis ankommen kann */
export const NOTIF_CHANNELS = [
  { k: 'toast', label: 'In der App', short: 'App', hint: 'Kurzer Hinweis am Bildschirmrand, solange WiBoSim offen ist' },
  { k: 'inbox', label: 'Posteingang', short: 'Post', hint: 'Meldung bleibt im Posteingang, auch wenn du nicht da bist' },
  { k: 'push', label: 'Push', short: 'Push', hint: 'Benachrichtigung des Geräts, wenn WiBoSim im Hintergrund ist' },
  { k: 'taby', label: 'Taby', short: 'Taby', hint: 'Erinnerung in der Taby-App, falls verbunden' },
  { k: 'eink', label: 'Infomonitor', short: 'E-Ink', hint: 'Seite „Benachrichtigungen“ auf deinem E-Ink-Infomonitor – erscheint beim nächsten Abruf des Geräts' },
];
const CH_KEYS = NOTIF_CHANNELS.map((c) => c.k);

/**
 * Kategorien. kinds = Meldungsarten des Posteingangs (social.notify) bzw. Live-Hinweise, die dazugehören;
 * ch = angebotene Wege; def = Vorgabe. Reihenfolge = Reihenfolge auf der Einstellungsseite.
 */
export const NOTIF_CATS = [
  { k: 'alert', label: 'Kursalarme', desc: 'Deine Kursalarme lösen aus oder werden angepasst.', ic: 'bell', art: 'bell',
    kinds: ['alert'], ch: ['toast', 'inbox', 'push', 'taby', 'eink'], def: { toast: true, inbox: true, push: true, taby: true, eink: true } },
  { k: 'corporate', label: 'Firmenmeldungen zu deinem Depot', desc: 'Splits, Übernahmen, Hauptversammlungen, Ratings, Abspaltungen und Börsengänge deiner Werte, dazu deine eigene Firma.', ic: 'handshake', art: 'briefcase',
    kinds: ['corporate', 'agm', 'ipo', 'firm', 'firmact'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: true, eink: false } },
  // Watchlist-Alarme (src/watchalerts.js): welche Ereignisse und für welche Werte, steht in prefs.watch (WATCH_KINDS)
  { k: 'watch', label: 'Watchlist & Depot: Firmenereignisse', desc: 'Strategie-, Vorstands- und Phasenwechsel, Produkttermine am nächsten Handelstag, Aktivisten, neuer Ausblick, Mitteilungen, Telefonkonferenzen, Directors’ Dealings und Leerverkäufer-Studien der Firmen auf deiner Watchlist und in deinem Depot – höchstens einige am Tag, der Rest gesammelt zum Handelsschluss.', ic: 'eye', art: 'bell',
    kinds: ['watch'], ch: ['toast', 'inbox', 'push', 'taby', 'eink'], def: { toast: true, inbox: true, push: false, taby: false, eink: false } },
  { k: 'firmdue', label: 'Fristen deiner Firma', desc: 'Krisenfrist morgen, Frist der Tarifrunde, verletzte Förderauflage, fällige Absicherung – einmal je Ereignis, für die Gründergruppe.', ic: 'alarm', art: 'calendar',
    kinds: ['firmdue'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: true, eink: true } },
  { k: 'interview', label: 'Interviews', desc: 'Ein Rivale gibt einem Wirtschaftsmedium ein Interview.', ic: 'chat', art: 'chat',
    kinds: ['interview'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: false, push: false, eink: false }, scope: true },
  { k: 'paper', label: 'Zeitung', desc: 'Eine neue Ausgabe der „Schlussglocke“ ist erschienen – welche Ausgaben du bekommst, wählst du darunter.', ic: 'news', art: 'news',
    kinds: ['paper'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: false, push: false, eink: false } },
  { k: 'battle', label: 'Battles & Turniere', desc: 'Herausforderungen, Start und Ergebnis deiner Battles, Turnierrunden.', ic: 'swords', art: 'swords',
    kinds: ['battle', 'tournament'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: true, eink: false } },
  { k: 'clan', label: 'Clan & Fonds', desc: 'Einladungen, Wochenziele und Bewegungen im Clan-Fonds.', ic: 'clan', art: 'clan',
    kinds: ['clan', 'fund'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: true, eink: false } },
  { k: 'politics', label: 'Politik', desc: 'Abstimmungen, Wahlergebnisse und deine Gesetzesvorlagen.', ic: 'parliament', art: 'parliament',
    kinds: ['politics'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: true, eink: false } },
  { k: 'weekletter', label: 'Dein Depot diese Woche', desc: 'Persönlicher Wochenbrief zum Wochenschluss: was lief gut oder schlecht, Gebühren und Risiko in deinem Depot.', ic: 'news', art: 'news',
    kinds: ['weekletter'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: false, eink: false } },
  { k: 'coach', label: 'Coach-Notiz', desc: 'Dein Coach hat zum Handelsschluss eine neue Tagesnotiz geschrieben.', ic: 'cap', art: 'cap',
    kinds: ['coach'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: false, inbox: false, push: false, eink: false } },
  { k: 'achievement', label: 'Erfolge & Fortschritt', desc: 'Neue Erfolge, Stufenaufstiege, Freischaltungen, erledigte Aufgaben und Analysen.', ic: 'medal', art: 'medal',
    // Push aus (Vorgabe): Fortschritt ist keine Frist – im Posteingang und in der App bleibt alles; gespeicherte Wahl bleibt
    kinds: ['achievement', 'level', 'quest', 'analysis', 'unlock'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: true, inbox: true, push: false, eink: false } },
  { k: 'social', label: 'Freunde & Einladungen', desc: 'Jemand folgt dir oder ist deiner Einladung gefolgt.', ic: 'users', art: 'users',
    kinds: ['social'], ch: ['toast', 'inbox', 'push', 'eink'], def: { toast: false, inbox: true, push: true, eink: false } },
  // Infomonitor (ab Firmware 1.3.0): Akku-Warnung und misslungene Updates des eigenen Geräts – nicht auf dem Gerät selbst
  { k: 'einkdev', label: 'Infomonitor-Gerät', desc: 'Der Akku deines Infomonitors wird schwach (Schwelle unter Einstellungen › Infomonitor) oder ein Firmware-Update ist misslungen.', ic: 'chip', art: 'bell',
    kinds: ['einkbatt', 'einkfw'], ch: ['toast', 'inbox', 'push'], def: { toast: true, inbox: true, push: true } },
  // reMarkable (remarkable/hinweis.js): neue Vorschläge aus ausgefüllten Formularen – je Abholen eine Meldung, also höchstens
  // ein Push je Stapel. Im Spiel zeigen sie unabhängig davon das Symbol im Kopf, die Einblendung und „Mein Tag“.
  { k: 'remarkable', label: 'reMarkable-Vorschläge', desc: 'Aus deinen ausgefüllten Formularen sind neue Vorschläge zum Bestätigen da. Im Spiel zeigt sie immer das Symbol im Kopf.', ic: 'reader', art: 'bell',
    kinds: ['remarkable'], ch: ['inbox', 'push', 'eink'], def: { inbox: true, push: true, eink: true } },
  // Team App: private Nachrichten nur als Push (In der App und im Posteingang → Nachrichten kommen sie ohnehin an)
  { k: 'dm', label: 'Private Nachrichten', desc: 'Ein Spieler schreibt dir. In der App und unter Posteingang → Nachrichten kommen sie immer an.', ic: 'chat', art: 'chat',
    kinds: ['dm'], ch: ['push'], def: { push: true }, preview: true },
];

/**
 * Infomonitor: Pflichtmeldungen und Ad-hoc-Meldungen deiner Werte. Sie kommen auf den anderen Wegen wie bisher (immer
 * bzw. als Nachricht im Spiel); hier wählt der Spieler nur, ob sie zusätzlich auf dem E-Ink-Gerät erscheinen.
 * urgent: wartet so eine Meldung, holt das Gerät während der Handelszeit höchstens alle 5 Minuten (eink/devices.js).
 */
export const EINK_SYS_CATS = [
  // Orders (ausgeführt, gelöscht, angepasst) erscheinen seit 0.150.2 nicht mehr auf dem Infomonitor: zu wenig Nutzen
  // für eine ganze Seite. Offene Orders zeigt weiterhin die zuschaltbare Seite „Orders & Risiko“.
  { k: 'margin', label: 'Margin & Depotsperre', desc: 'Margin-Warnung, Margin Call, Depot gesperrt oder wieder frei.', ic: 'warn', art: 'bell',
    kinds: ['margin'], ch: ['eink'], def: { eink: true }, sys: true, urgent: true },
  { k: 'adhoc', label: 'Ad-hoc-Meldungen deiner Werte', desc: 'Pflichtmitteilungen von Firmen, deren Aktie du hältst, und deiner eigenen Firma.', ic: 'megaphone', art: 'news',
    kinds: ['adhoc'], ch: ['eink'], def: { eink: true }, sys: true },
  { k: 'deriv', label: 'Hebelprodukte', desc: 'Knock-out, Fälligkeit und Anpassung deiner Scheine.', ic: 'bolt', art: 'chart',
    kinds: ['deriv'], ch: ['eink'], def: { eink: true }, sys: true },
  { k: 'regulator', label: 'Börsenaufsicht', desc: 'Verwarnungen und Bußgelder.', ic: 'scales', art: 'parliament',
    kinds: ['regulator'], ch: ['eink'], def: { eink: true }, sys: true },
  { k: 'admin', label: 'Nachrichten der Spielleitung', desc: 'Gutschriften, Korrekturen, Freigaben und Hinweise der Spielleitung.', ic: 'shield', art: 'bell',
    kinds: ['admin', 'info'], ch: ['eink'], def: { eink: true }, sys: true },
  { k: 'season', label: 'Saison & Karriere', desc: 'Saisonende, Saisonziele, Finalwoche und Karriereränge.', ic: 'trophy', art: 'medal',
    kinds: ['season'], ch: ['eink'], def: { eink: false }, sys: true },
];
/** Infomonitor-Kategorien, deren Meldungen eilig sind (Kursalarme zählen mit) */
export const EINK_URGENT = new Set(['alert', ...EINK_SYS_CATS.filter((c) => c.urgent).map((c) => c.k)]);
const ALL_CATS = [...NOTIF_CATS, ...EINK_SYS_CATS];
const CAT = Object.fromEntries(ALL_CATS.map((c) => [c.k, c]));
const KIND_CAT = Object.fromEntries(NOTIF_CATS.flatMap((c) => c.kinds.map((k) => [k, c.k])));
const SYS_KIND = Object.fromEntries(EINK_SYS_CATS.flatMap((c) => c.kinds.map((k) => [k, c.k])));
/** Kategorie (auch Infomonitor-Pflichtkategorie) nach Schlüssel */
export const catOf = (k) => CAT[k] ?? null;

/** Bereiche für Interviews: nur bei Bezug zum Rivalen (Vorgabe) oder alle */
export const INTERVIEW_SCOPES = { related: 'Nur bei Bezug zum Rivalen', all: 'Alle Interviews' };
/** Was als Bezug gilt – steht so auf der Einstellungsseite */
export const RELATED_HINT = 'Bezug heißt: Du folgst dem Rivalen, hattest ein Battle gegen ihn oder hältst die Aktie, um die es im Interview geht.';
/** Team App: Was ein Push zu einer privaten Nachricht zeigt */
export const DM_PREVIEWS = { sender: 'Nur den Absender', text: 'Absender und Textanfang' };

/**
 * Ausgaben der Börsenzeitung „Die Schlussglocke“, je Spieler einzeln abonnierbar (Hinweise und E-Mail). Gelesen werden
 * können alle Ausgaben im Archiv; das Abo steuert nur die Zustellung. def = Vorgabe.
 */
export const PAPER_KINDS = [
  { k: 'abend', label: 'Abendausgabe', when: 'nach jedem Handelsschluss', def: true },
  { k: 'wochenende', label: 'Wochenendausgabe', when: 'samstags: Wochenrückblick', def: true },
  { k: 'sonntag', label: 'Sonntagsausgabe', when: 'sonntags: Vorschau auf die Woche', def: true },
  { k: 'feiertag', label: 'Feiertagsausgabe', when: 'an börsenfreien Werktagen', def: true },
  { k: 'morgen', label: 'Morgenausgabe', when: 'vor der Eröffnung an Handelstagen', def: false },
  { k: 'firmen', label: 'Firmen der Woche', when: 'sonntags: die Geschichten aus den Unternehmen, mit Fortsetzungen', def: true },
];
const PAPER_KEYS = PAPER_KINDS.map((x) => x.k);
/** Art einer Ausgabe → Abo-Schlüssel (die Vorabausgabe zählt zur Abendausgabe) */
export const paperSubKey = (kind) => (PAPER_KEYS.includes(kind) ? kind : 'abend');
/** Watchlist-Alarme: Arten von Ereignissen (je einzeln abwählbar), def = Vorgabe */
export const WATCH_KINDS = [
  { k: 'strategy', label: 'Strategiewechsel', def: true },
  { k: 'ceo', label: 'Vorstandswechsel', def: true },
  { k: 'phase', label: 'Neue Unternehmensphase', def: true },
  { k: 'product', label: 'Produkttermin am nächsten Handelstag', def: true },
  { k: 'activist', label: 'Aktivist steigt ein', def: true },
  { k: 'guidance', label: 'Neuer Ausblick des Vorstands', def: true },
  { k: 'press', label: 'Neue Ad-hoc- oder Pressemitteilung', def: true },
  { k: 'call', label: 'Telefonkonferenz zu den Quartalszahlen', def: true },
  { k: 'dealings', label: "Directors' Dealings (Insiderkäufe und -verkäufe)", def: true },
  { k: 'shortreport', label: 'Leerverkäufer-Studie und ihre Auflösung', def: true },
];
const WATCH_KEYS = WATCH_KINDS.map((x) => x.k);
/** Für welche Werte: Depot und Watchlist (Vorgabe beide) */
export const WATCH_SCOPES = [{ k: 'held', label: 'Werte in deinem Depot' }, { k: 'list', label: 'Werte auf deiner Watchlist' }];
/** Zustellung: einzeln (bis zur Tagesgrenze, Rest gesammelt) oder nur eine Sammelmeldung zum Handelsschluss */
export const WATCH_MODES = { live: 'Einzeln (Rest gesammelt)', daily: 'Nur gesammelt zum Schluss' };
/** Ein Alarm dieser Art für diese Beziehung zum Wert (held: im Depot, list: auf der Watchlist) erwünscht? */
export function watchWants(prefs, kind, { held = false, list = false } = {}) {
  const w = prefs?.watch;
  if (!w || w.k?.[kind] === false) return false;
  return (held && w.held !== false) || (list && w.list !== false);
}

/** Lesehilfe „Zwischen den Zeilen“ unter Mitteilungen der Firmen: automatisch (Einsteiger), immer oder nie */
export const AID_MODES = { auto: 'Automatisch (Stufe 1–3, Einsteiger-Modus)', on: 'Immer zeigen', off: 'Nie zeigen' };
export const AID_MAX_LEVEL = 3;
/** Lesehilfe zeigen? prefs normalisiert; level = Stufe des Spielers; simple = Einsteiger-Modus */
export function aidOn(prefs, level, simple = false) {
  const m = prefs?.aid ?? 'auto';
  if (m === 'on') return true;
  if (m === 'off') return false;
  return !!simple || !(Number(level) > AID_MAX_LEVEL);
}

/** Hat der Spieler diese Ausgabe abonniert? (prefs normalisiert oder roh; fehlt die Angabe: Vorgabe) */
export function paperSub(prefs, kind) {
  const k = paperSubKey(kind);
  const v = prefs?.paper?.[k];
  return typeof v === 'boolean' ? v : !!PAPER_KINDS.find((x) => x.k === k).def;
}

/** Meldungsart → Kategorie (null = Pflichtmeldung) */
export const kindCat = (kind) => KIND_CAT[kind] ?? null;
/** Meldungsart → Kategorie für den Infomonitor (auch Pflichtmeldungen; null = dort nicht vorgesehen) */
export const einkCat = (kind) => KIND_CAT[kind] ?? SYS_KIND[kind] ?? null;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const tzOk = new Map();
function validTz(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  if (!tzOk.has(tz)) {
    if (tzOk.size > 200) tzOk.clear();
    try { tzOk.set(tz, new Intl.DateTimeFormat('de-DE', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })); } catch { tzOk.set(tz, null); }
  }
  return !!tzOk.get(tz);
}

/** Fassung der gespeicherten Einstellungen: 2 = mit Infomonitor-Weg */
export const PREFS_V = 2;

/** Vorgaben (frisches Objekt) */
export function defaultPrefs() {
  return {
    v: PREFS_V,
    c: Object.fromEntries(ALL_CATS.map((c) => [c.k, Object.fromEntries(c.ch.map((k) => [k, !!c.def[k]]))])),
    scope: { interview: 'related', dm: 'sender' },   // dm: Team App (Vorschau im Push; Sperrbildschirm: Vorgabe nur Absender)
    quiet: { on: false, from: '22:00', to: '07:00', tz: null, toast: false },
    paper: Object.fromEntries(PAPER_KINDS.map((x) => [x.k, x.def])),   // Zeitungsausgaben im Abo
    watch: { held: true, list: true, mode: 'live', k: Object.fromEntries(WATCH_KINDS.map((x) => [x.k, x.def])) },   // Watchlist-Alarme
    aid: 'auto',   // Lesehilfe unter Mitteilungen der Firmen
  };
}

/** Beliebige Eingabe (gespeichert oder vom Client) → vollständige, geprüfte Einstellungen. Unbekanntes fällt weg. */
export function normPrefs(raw) {
  const out = defaultPrefs();
  if (!raw || typeof raw !== 'object') return out;
  const c = raw.c && typeof raw.c === 'object' ? raw.c : {};
  const old = raw.v !== PREFS_V;   // gespeichert vor dem Infomonitor-Weg
  for (const cat of ALL_CATS) {
    const v = c[cat.k];
    if (!v || typeof v !== 'object') continue;
    for (const k of cat.ch) if (typeof v[k] === 'boolean') out.c[cat.k][k] = v[k];
    // Übernahme alter Einstellungen: ein Thema, das auf allen bisherigen Wegen aus war, bleibt auch auf dem Infomonitor aus
    if (old && cat.ch.includes('eink') && typeof v.eink !== 'boolean') {
      const prev = cat.ch.filter((k) => k !== 'eink' && k !== 'taby');
      if (prev.length && prev.every((k) => v[k] === false)) out.c[cat.k].eink = false;
    }
  }
  if (Object.hasOwn(INTERVIEW_SCOPES, raw.scope?.interview)) out.scope.interview = raw.scope.interview;
  if (Object.hasOwn(DM_PREVIEWS, raw.scope?.dm)) out.scope.dm = raw.scope.dm;   // Team App
  if (raw.paper && typeof raw.paper === 'object') for (const k of PAPER_KEYS) if (typeof raw.paper[k] === 'boolean') out.paper[k] = raw.paper[k];
  const w = raw.watch;
  if (w && typeof w === 'object') {
    if (typeof w.held === 'boolean') out.watch.held = w.held;
    if (typeof w.list === 'boolean') out.watch.list = w.list;
    if (Object.hasOwn(WATCH_MODES, w.mode)) out.watch.mode = w.mode;
    if (w.k && typeof w.k === 'object') for (const k of WATCH_KEYS) if (typeof w.k[k] === 'boolean') out.watch.k[k] = w.k[k];
  }
  if (Object.hasOwn(AID_MODES, raw.aid)) out.aid = raw.aid;
  const q = raw.quiet;
  if (q && typeof q === 'object') {
    out.quiet.on = q.on === true;
    out.quiet.toast = q.toast === true;
    if (TIME_RE.test(q.from)) out.quiet.from = q.from;
    if (TIME_RE.test(q.to)) out.quiet.to = q.to;
    if (validTz(q.tz)) out.quiet.tz = q.tz;
  }
  return out;
}

const mins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Minuten seit Mitternacht in einer Zeitzone */
export function minuteOfDay(now, tz) {
  if (validTz(tz)) {
    const parts = tzOk.get(tz).formatToParts(new Date(now));
    const h = Number(parts.find((x) => x.type === 'hour')?.value ?? 0), m = Number(parts.find((x) => x.type === 'minute')?.value ?? 0);
    return (h % 24) * 60 + m;
  }
  const d = new Date(now);
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * Liegt `now` in der Ruhezeit? Von–bis darf über Mitternacht gehen (22:00–07:00). Gleiche Zeiten = keine Ruhezeit.
 * @param {{on:boolean, from:string, to:string, tz?:string|null}} q @param {number} now @param {string} [fallbackTz]
 */
export function inQuiet(q, now, fallbackTz) {
  if (!q?.on) return false;
  const a = mins(q.from), b = mins(q.to);
  if (a === b) return false;
  const t = minuteOfDay(now, q.tz || fallbackTz);
  return a < b ? t >= a && t < b : t >= a || t < b;
}

const SYSTEM = Object.freeze({ toast: false, inbox: true, push: true, taby: false, eink: false, cat: null });

/**
 * Die zentrale Prüfung: auf welchen Wegen kommt ein Hinweis dieser Kategorie an?
 * Pflichtmeldungen (cat null/unbekannt): Posteingang und Push wie bisher, keine Ruhezeit.
 * In der Ruhezeit schweigen Push und Taby (und In-App-Hinweise, falls gewählt); der Posteingang sammelt weiter, der
 * Infomonitor auch (er zeigt lautlos an und holt nachts ohnehin nur stündlich).
 * Infomonitor-Kategorien der Pflichtmeldungen (EINK_SYS_CATS): alle anderen Wege wie Pflichtmeldungen, eink nach Wahl.
 * @param {object} prefs normalisierte Einstellungen (normPrefs)
 * @param {string|null} cat
 * @param {{now?: number, tz?: string, related?: boolean, paper?: string|null}} [o] related: nur für Interviews; paper: Art
 *   der Zeitungsausgabe (Abo, PAPER_KINDS)
 * @returns {{toast:boolean, inbox:boolean, push:boolean, taby:boolean, eink:boolean, cat:string|null, quiet?:boolean}}
 */
export function route(prefs, cat, { now = Date.now(), tz, related = true, paper = null } = {}) {
  const c = CAT[cat];
  if (!c) return { ...SYSTEM };
  const v = prefs?.c?.[cat] ?? {};
  if (c.sys) return { ...SYSTEM, eink: v.eink === true };
  const out = { cat, toast: false, inbox: false, push: false, taby: false, eink: false };
  if (cat === 'paper' && paper && !paperSub(prefs, paper)) return out;   // diese Ausgabe nicht abonniert
  for (const k of CH_KEYS) out[k] = c.ch.includes(k) && v[k] === true;
  if (c.scope && prefs?.scope?.interview !== 'all' && !related) for (const k of CH_KEYS) out[k] = false;
  if (inQuiet(prefs?.quiet, now, tz)) {
    out.quiet = true;
    out.push = false;
    out.taby = false;
    if (prefs.quiet.toast) out.toast = false;
  }
  return out;
}

/** Kommt irgendetwas an? */
export const anyChannel = (r) => !!(r && (r.toast || r.inbox || r.push || r.taby || r.eink));
