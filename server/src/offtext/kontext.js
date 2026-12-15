// Kontext der Offline-Texte: Gedächtnis der Geschichte, Figuren mit eigener Stimme, Stimmung und Kalender, Wetter,
// Lokalkolorit und persönlicher Bezug. Die Textmaschine (index.js) mischt das Ergebnis als Variable `kx` in die Daten
// eines Zwecks, bevor gerendert wird; die Korpora fragen es nur optional ab ([?kx.serie:…]), Texte ohne Geschichte
// funktionieren unverändert.
//
//   Gedaechtnis   kompaktes Ereignisgedächtnis (persistiert in meta.offtext.kontext, Größengrenze GED.BYTES):
//                 Leitindex je Tag, Serien je Wert und Branche, Ereignisse aus g.events/g.news (nur beobachtet)
//   kalender()    Wochentag, Tageszeit, Jahreszeit, Börsenfeiertage (calendar.js), Monats-/Quartalsende
//   wetter()      erfundenes Wetter je Tag und Region, deterministisch und passend zur Jahreszeit (keine echten Daten)
//   stimmungAus() Marktstimmung aus Trend, Breite und Schwankung des Leitindex
//   autorFuer()   Figur je Ressort und Tag (Rotation), Stilmarken (@ironisch …) und Marotten mit Sperrzeit
//   kontextFuer() alles zusammen für einen Zweck (KONTEXT_ZWECKE), im Spiel aus g, in Beispielen aus beispielKontext()
//
// Determinismus: kein Math.random; Auswahl über FNV-Hash aus Zweck, Schlüssel und Tag.
import { fnv, rng } from './engine.js';
import { holidays, tzParts } from '../calendar.js';
import { COMPANIES, SECTORS } from '../world.js';
import { FIGUREN, figurenFuer } from './corpus/gemeinsam/stimmen.js';
import { REGIONEN, REGION_IDS, SPRUECHE, PASSANTEN, ZEITUNGEN } from './corpus/gemeinsam/lokal.js';

export const GED = { EV_MAX: 160, EV_TAGE: 45, IDX_TAGE: 30, SERIE_TAGE: 20, BYTES: 24_000 };
export const MAROTTE_PAUSE = 6;        // so viele Texte derselben Figur, bevor eine Marotte wiederkommen darf
const DAY = 86_400_000;

/**
 * Zwecke mit Kontext: ressort (Figur), feld (Art der Einstiege), thema (Ereignisart für Rückbezüge), lokal (Orte,
 * Sprüche, Stimmen, Zeitungen), ich (persönlicher Bezug für den lesenden Spieler).
 */
export const KONTEXT_ZWECKE = {
  'pressPaper.kommentar': { ressort: 'kommentar', feld: 'markt' },
  'pressPaper.wochenkommentar': { ressort: 'kommentar', feld: 'markt' },
  'pressPaper.markt': { ressort: 'markt', feld: 'markt' },
  pressNews: { feld: 'firma' },
  mktBericht: { feld: 'markt' },
  mktZentralbank: { ressort: 'notenbank', feld: 'zins', thema: ['zins'] },
  mktRohstoffe: { ressort: 'rohstoffe', feld: 'energie', thema: ['energie'] },
  popWeek: { ressort: 'lokal', feld: 'volk', lokal: true, thema: ['streik', 'haushalt', 'wahl', 'skandal'] },
  'popProtest.meldung': { ressort: 'lokal', feld: 'volk', lokal: true, thema: ['streik', 'haushalt', 'skandal'] },
  polBriefing: { ressort: 'politik', feld: 'politik', thema: ['wahl', 'gesetz', 'haushalt', 'skandal', 'misstrauen'] },
  'spKommentator.wechsel': { ressort: 'sport', feld: 'sport' },
  'spKommentator.schluss': { ressort: 'sport', feld: 'sport' },
  firmliga: { ressort: 'liga', feld: 'sport' },
  firmzeitung: { ressort: 'firmen', feld: 'firma', lokal: true },
  spWochenbrief: { feld: 'brief', ich: true },
  expAway: { feld: 'brief', ich: true },
  spUrkunde: { feld: 'brief', ich: true },
};

// ==================================================================== Kalender
const WT = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const QUARTAL = ['ersten', 'zweiten', 'dritten', 'vierten'];
/** Namen der börsenfreien Werktage (wie press.js holidayName, ohne die Abhängigkeit) */
const FEST = { '01-01': 'Neujahr', '05-01': 'Tag der Arbeit', '12-24': 'Heiligabend', '12-25': 'Erster Weihnachtstag', '12-26': 'Zweiter Weihnachtstag', '12-31': 'Silvester' };
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export function feiertagName(y, m, d) {
  const k = iso(y, m, d);
  if (!holidays(y).has(k)) return null;
  const f = FEST[k.slice(5)];
  if (f) return f;
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 5 ? 'Karfreitag' : wd === 1 ? 'Ostermontag' : null;
}
/** „am Karfreitag“ / „an Neujahr“ und „vor Neujahr“ / „vor dem Tag der Arbeit“ */
const FEST_AM = { Neujahr: 'an Neujahr', 'Tag der Arbeit': 'am Tag der Arbeit', Heiligabend: 'an Heiligabend', 'Erster Weihnachtstag': 'am Ersten Weihnachtstag', 'Zweiter Weihnachtstag': 'am Zweiten Weihnachtstag', Silvester: 'an Silvester', Karfreitag: 'am Karfreitag', Ostermontag: 'am Ostermontag' };
const FEST_VOR = { 'Tag der Arbeit': 'dem Tag der Arbeit', 'Erster Weihnachtstag': 'dem Ersten Weihnachtstag', 'Zweiter Weihnachtstag': 'dem Zweiten Weihnachtstag' };
export const jahreszeitVon = (m) => (m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'fruehling' : m <= 8 ? 'sommer' : 'herbst');
const JZ_WORT = { winter: 'Winter', fruehling: 'Frühling', sommer: 'Sommer', herbst: 'Herbst' };
const JZ_ADJ = { winter: 'winterlich', fruehling: 'frühlingshaft', sommer: 'sommerlich', herbst: 'herbstlich' };

/** Kalendermerkmale eines Zeitpunkts in der Zeitzone des Spiels (null ohne gültige Zeit) */
export function kalender(now, tz = 'Europe/Berlin') {
  if (!Number.isFinite(now) || now <= 0) return null;
  let p;
  try { p = tzParts(now, tz); } catch { p = tzParts(now, 'Europe/Berlin'); }
  const { y, m, d, hh } = p;
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const morgen = new Date(Date.UTC(y, m - 1, d) + DAY);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const jz = jahreszeitVon(m);
  const feiertag = feiertagName(y, m, d);
  const vorFeiertag = !feiertag ? feiertagName(morgen.getUTCFullYear(), morgen.getUTCMonth() + 1, morgen.getUTCDate()) : null;
  const tageszeit = hh < 5 ? 'nachts' : hh < 11 ? 'morgens' : hh < 14 ? 'mittags' : hh < 18 ? 'nachmittags' : hh < 23 ? 'abends' : 'nachts';
  const monatsende = d >= last - 2;
  return {
    iso: iso(y, m, d), y, m, d, stunde: hh, tageszeit, [tageszeit]: true, wtag: wd, wochentag: WT[wd], monat: MONATE[m - 1],
    jahreszeit: jz, jzWort: JZ_WORT[jz], jzAdj: JZ_ADJ[jz], [jz]: true, feiertag, vorFeiertag, am: feiertag ? FEST_AM[feiertag] ?? `am ${feiertag}` : null,
    vor: vorFeiertag ? FEST_VOR[vorFeiertag] ?? vorFeiertag : null, wochenende: wd === 0 || wd === 6, montag: wd === 1, freitag: wd === 5,
    monatsende, quartalsende: monatsende && m % 3 === 0, jahresende: m === 12 && d >= 27, monatsanfang: d <= 3,
    quartal: QUARTAL[Math.floor((m - 1) / 3)], spaet: tageszeit === 'abends' || tageszeit === 'nachts',
  };
}

// ==================================================================== Wetter (erfunden, deterministisch)
/** Wetterarten: wort im Dativ („bei Regen“, „bei grauem Himmel“); adj = Stamm für „ein verregneter Freitag“ (-er) / „an einem verregneten Freitag“ (-en) */
export const WETTER = {
  sonnig: { adj: 'sonnig', wort: 'Sonnenschein' }, heiter: { adj: 'heiter', wort: 'heiterem Himmel' }, wolkig: { adj: 'wolkig', wort: 'dichten Wolken' },
  grau: { adj: 'grau', wort: 'grauem Himmel' }, neblig: { adj: 'neblig', wort: 'Nebel', nebel: true }, regnerisch: { adj: 'verregnet', wort: 'Regen', nass: true },
  stuermisch: { adj: 'stürmisch', wort: 'Sturm', sturm: true }, windig: { adj: 'windig', wort: 'frischem Wind' }, gewittrig: { adj: 'gewittrig', wort: 'Gewitter', nass: true },
  schwuel: { adj: 'schwül', wort: 'Schwüle', warm: true }, heiss: { adj: 'heiß', wort: 'Hitze', warm: true }, mild: { adj: 'mild', wort: 'milder Luft' },
  frostig: { adj: 'frostig', wort: 'Frost', kalt: true }, verschneit: { adj: 'verschneit', wort: 'Schnee', kalt: true, schnee: true },
};
// Gewichte je Jahreszeit; Anpassung je Klima (Küste windiger, Bergland schneereicher, Ebene nebliger)
const WG = {
  winter: { grau: 4, neblig: 3, frostig: 3, verschneit: 2, regnerisch: 2, stuermisch: 1, sonnig: 1, mild: 1, windig: 1 },
  fruehling: { sonnig: 3, heiter: 3, wolkig: 3, regnerisch: 3, windig: 2, mild: 3, frostig: 0.4, gewittrig: 0.4 },
  sommer: { sonnig: 4, heiter: 3, heiss: 2, schwuel: 2, gewittrig: 2, wolkig: 2, regnerisch: 1, windig: 1 },
  herbst: { wolkig: 3, regnerisch: 3, neblig: 3, stuermisch: 2, grau: 2, sonnig: 1.5, mild: 1.5, windig: 2, frostig: 0.4 },
};
const KLIMA = {
  kueste: { stuermisch: 2, windig: 1.8, neblig: 1.3, verschneit: 0.4, heiss: 0.6, schwuel: 0.6 },
  berg: { verschneit: 2.5, frostig: 1.6, heiss: 0.4, schwuel: 0.4, gewittrig: 1.4 },
  ebene: { neblig: 1.8, heiss: 1.2, verschneit: 0.7 },
  mitte: {},
};
const TEMP = [1, 2, 5, 10, 14, 18, 20, 19, 15, 10, 5, 2];
const TEMP_KLIMA = { kueste: [1, -2], berg: [-4, -4], ebene: [0, 1], mitte: [0, 0] };   // [Winter, Sommer]

function wetterRoh(y, m, d, region) {
  const jz = jahreszeitVon(m);
  const kl = KLIMA[REGIONEN[region]?.klima ?? 'mitte'];
  const w = { ...WG[jz] };
  // Schnee und Frost nur in den kalten Monaten (im Bergland bis in den März und ab November)
  if (jz === 'fruehling') { if (m !== 3) { delete w.frostig; } else if (REGIONEN[region]?.klima === 'berg') w.verschneit = 0.6; if (m !== 5) delete w.gewittrig; }
  if (jz === 'herbst') { if (m !== 11) delete w.frostig; else if (REGIONEN[region]?.klima === 'berg') w.verschneit = 0.6; }
  for (const [k, f] of Object.entries(kl)) if (w[k]) w[k] *= f;
  const r = rng(fnv(`wetter|${iso(y, m, d)}|${region}`));
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  let x = r() * sum, art = Object.keys(w)[0];
  for (const [k, v] of Object.entries(w)) { x -= v; if (x < 0) { art = k; break; } }
  return { art, r };
}
/** Wetter eines Tages in einer Region: {art, adj, wort, temp, region, regionDat, nass, kalt, warm, …} */
export function wetter(y, m, d, region = 'wiborg') {
  if (!REGIONEN[region]) region = 'wiborg';
  // Wetterlagen halten oft mehrere Tage: mit 40 % gilt das Wetter des Vortags
  const prev = new Date(Date.UTC(y, m - 1, d) - DAY);
  const keep = rng(fnv(`wetter-bleibt|${iso(y, m, d)}|${region}`))() < 0.4;
  const roh = keep ? wetterRoh(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), region) : wetterRoh(y, m, d, region);
  const jzW = jahreszeitVon(m) === 'winter' ? 0 : jahreszeitVon(m) === 'sommer' ? 1 : null;
  const kl = TEMP_KLIMA[REGIONEN[region].klima];
  let temp = TEMP[m - 1] + Math.round(jzW == null ? (kl[0] + kl[1]) / 2 : kl[jzW]) + Math.round((roh.r() - 0.5) * 8);
  const a = roh.art;
  if (a === 'frostig') temp = Math.min(temp, -1 - Math.floor(roh.r() * 6));
  if (a === 'verschneit') temp = Math.min(temp, 0 - Math.floor(roh.r() * 5));
  if (a === 'heiss') temp = Math.max(temp, 28 + Math.floor(roh.r() * 6));
  if (a === 'schwuel') temp = Math.max(temp, 24 + Math.floor(roh.r() * 5));
  if (a === 'mild' && jahreszeitVon(m) === 'winter') temp = Math.max(temp, 7);
  const R = REGIONEN[region];
  return { art: a, ...WETTER[a], temp, region, regionName: R.name, regionDat: R.dat };
}

// ==================================================================== Stimmung
const std = (a) => { if (a.length < 2) return 0; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
/**
 * Marktstimmung aus der Indexreihe (ältester zuerst, {c: Tagesveränderung %, br: Anteil steigender Werte}) und dem
 * heutigen Stand {c, br}: euphorie | optimismus | unsicherheit | panik | flaute (null ohne Daten).
 */
export function stimmungAus(reihe = [], heute = null) {
  const cs = reihe.map((x) => Number(x.c)).filter(Number.isFinite).slice(-9);
  if (heute && Number.isFinite(heute.c)) cs.push(heute.c);
  if (!cs.length) return null;
  const last = cs.at(-1), trend = cs.slice(-5).reduce((a, b) => a + b, 0), vol = std(cs.slice(-10));
  const br = Number.isFinite(heute?.br) ? heute.br : reihe.at(-1)?.br ?? 0.5;
  if (last <= -2.5 || (trend <= -5 && vol >= 1.4)) return 'panik';
  if ((last >= 1.8 && trend >= 3.5) || trend >= 6) return 'euphorie';
  if (vol >= 1.6 || trend <= -2 || last <= -1.2) return 'unsicherheit';
  if (Math.abs(trend) < 1.2 && vol < 0.7 && Math.abs(last) < 0.5) return 'flaute';
  if (trend > 0 || br > 0.55 || last > 0) return 'optimismus';
  return 'unsicherheit';
}

// ==================================================================== Ereignisse erkennen (nur Beobachtung)
// Reihenfolge zählt: erster Treffer gewinnt. x: start | ende | '' (einmalig). sub: Feinheit (hoch/runter/pause …)
const ARTEN = [
  ['zins', /^Zentralbank (erhöht|senkt|belässt)/u, (t) => ({ sub: /erhöht/.test(t) ? 'hoch' : /senkt/.test(t) ? 'runter' : 'pause' })],
  ['uebernahme', /Fusion vollzogen|Fusion .*abgesagt|Fusion gescheitert|Squeeze-out|Übernahme (?:abgeschlossen|gescheitert)/u, () => ({ x: 'ende' })],
  ['uebernahme', /Pflichtangebot|Übernahmeangebot|Fusion angekündigt|stimmt der Fusion|Übernahmeschlacht|Gegenangebot/u, () => ({ x: 'start' })],
  ['insolvenz', /Insolvenz/u],
  ['streik', /Streik (?:beendet|vorbei)|Tarifeinigung/u, () => ({ x: 'ende' })],
  ['streik', /Streik|Warnstreik/u, () => ({ x: 'start' })],
  ['skandal', /Skandal|Boykott|Bußgeld|Razzia|Enthüllung/u],
  ['ipo', /Erstnotiz|Börsengang einer|Börsengang von .* startet/u],
  ['haushalt', /Haushaltskrise überwunden/u, () => ({ x: 'ende' })],
  ['haushalt', /Haushaltskrise/u, () => ({ x: 'start' })],
  ['misstrauen', /Misstrauensvotum/u],
  ['wahl', /Parlamentswahl|TV-Duell vor der Wahl|Neue Regierung/u],
  ['gesetz', /^Gesetz verkündet|^In Kraft getreten/u],
  ['energie', /Gasl|Gasv|Gasspeicher|Erdgas|Flüssiggas|Ölpreis|Ölembargo|Kältewelle|Nordmeer-Leitung|Energiepreis|Strompreis/u],
  ['konjunktur', /^Konjunkturdaten/u],
];
export function erkenne(text) {
  const t = String(text ?? '');
  for (const [a, re, f] of ARTEN) if (re.test(t)) return { a, x: '', sub: '', ...(f ? f(t) : {}) };
  return null;
}

/** Ereignis als Nomen (Dativ nach „nach“, Nominativ), je Art und Firma */
function ereignisNomen(e) {
  const n = e.n;
  switch (e.a) {
    case 'zins': return e.sub === 'hoch' ? ['der Zinserhöhung', 'die Zinserhöhung'] : e.sub === 'runter' ? ['der Zinssenkung', 'die Zinssenkung'] : ['der Zinsentscheidung', 'die Zinsentscheidung'];
    case 'uebernahme': return n ? [`dem Übernahmeangebot für ${n}`, `das Übernahmeangebot für ${n}`] : ['dem Übernahmeangebot', 'das Übernahmeangebot'];
    case 'insolvenz': return n ? [`der Insolvenz von ${n}`, `die Insolvenz von ${n}`] : ['der Insolvenz', 'die Insolvenz'];
    case 'streik': return n ? [`dem Streik bei ${n}`, `der Streik bei ${n}`] : ['dem Streik', 'der Streik'];
    case 'skandal': return n ? [`dem Skandal um ${n}`, `der Skandal um ${n}`] : ['dem jüngsten Skandal', 'der jüngste Skandal'];
    case 'ipo': return n ? [`dem Börsengang von ${n}`, `der Börsengang von ${n}`] : ['dem jüngsten Börsengang', 'der jüngste Börsengang'];
    case 'haushalt': return ['der Haushaltskrise', 'die Haushaltskrise'];
    case 'misstrauen': return ['dem Misstrauensvotum', 'das Misstrauensvotum'];
    case 'wahl': return ['der Wahl', 'die Wahl'];
    case 'gesetz': return ['dem jüngsten Gesetzesbeschluss', 'der jüngste Gesetzesbeschluss'];
    case 'energie': return ['den Nachrichten zur Energieversorgung', 'die Nachrichten zur Energieversorgung'];
    case 'konjunktur': return ['den Konjunkturdaten', 'die Konjunkturdaten'];
    default: return null;
  }
}
const ORD = ['', 'ersten', 'zweiten', 'dritten', 'vierten', 'fünften', 'sechsten', 'siebten', 'achten', 'neunten', 'zehnten', 'elften', 'zwölften'];
const ORD_N = ['', 'erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte', 'elfte', 'zwölfte'];
const ORD_F = ['', 'erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte'];

// ==================================================================== Gedächtnis
/**
 * Ereignisgedächtnis: ev [{d Tag, t Zeit, a Art, k Schlüssel (Symbol/Branche/''), n Name, x start|ende|'', s Feinheit}],
 * idx [{d, v, c, br}] Leitindex je Handelstag, serie {schlüssel: [tag, schluss, serie]} (serie > 0 steigt seit n Tagen),
 * seen {ev, news} zuletzt gelesene Zeit, an {figur: Texte}, maro {figur: {Index: Textzahl}} (Sperrzeit der Marotten).
 */
export class Gedaechtnis {
  constructor(sv = null) {
    this.ev = Array.isArray(sv?.ev) ? sv.ev.filter((e) => e && e.a) : [];
    this.idx = Array.isArray(sv?.idx) ? sv.idx : [];
    this.serie = { ...(sv?.serie ?? {}) };
    this.seen = { ev: sv?.seen?.ev ?? 0, news: sv?.seen?.news ?? 0 };
    this.an = { ...(sv?.an ?? {}) };
    this.maro = { ...(sv?.maro ?? {}) };
  }
  /** Ereignis merken (doppelte Meldungen desselben Tages – Ereignisprotokoll und Nachricht – zählen einmal) */
  note(e) {
    if (!e?.a) return false;
    const x = { d: Number.isFinite(e.d) ? e.d : 0, t: Number.isFinite(e.t) ? e.t : 0, a: e.a, k: String(e.k ?? '').slice(0, 16), n: String(e.n ?? '').slice(0, 60), x: e.x ?? '', s: e.s ?? '' };
    if (this.ev.some((y) => y.a === x.a && y.k === x.k && y.d === x.d && y.x === x.x && y.s === x.s)) return false;
    this.ev.push(x);
    this.#trim();
    return true;
  }
  #trim() {
    const maxD = this.ev.reduce((a, e) => Math.max(a, e.d), 0);
    this.ev = this.ev.filter((e) => maxD - e.d <= GED.EV_TAGE);
    while (this.ev.length > GED.EV_MAX) this.ev.shift();
  }
  /** neue Einträge aus Ereignisprotokoll und Nachrichten lesen (ändert nichts am Spiel) */
  scan(g) {
    if (!g) return;
    const day = Number.isFinite(g.day) ? g.day : 0;
    const name = (sym) => (sym ? g.stocks?.get?.(sym)?.name ?? '' : '');
    let maxE = this.seen.ev, maxN = this.seen.news;
    for (const e of g.events ?? []) {
      if (!(e?.ts > this.seen.ev)) continue;
      maxE = Math.max(maxE, e.ts);
      const c = erkenne(e.text);
      if (c) this.note({ d: day, t: e.ts, a: c.a, x: c.x, s: c.sub, k: e.symbol ?? '', n: name(e.symbol) });
    }
    for (const n of g.news ?? []) {
      if (!(n?.ts > this.seen.news) || n.real) continue;
      maxN = Math.max(maxN, n.ts);
      const c = erkenne(n.title);
      const sym = n.symbol ?? n.affected?.[0] ?? '';
      if (c) this.note({ d: day, t: n.ts, a: c.a, x: c.x, s: c.sub, k: sym, n: name(sym) });
    }
    this.seen = { ev: maxE, news: maxN };
  }
  /** Tagesabschluss (game/day.js closeDay): Leitindex, Breite, Serien je Wert und Branche */
  tagesschluss(g) {
    if (!g) return;
    this.scan(g);
    const day = Number.isFinite(g.day) ? g.day : 0;
    const kurs = (s) => (s.ah && !s.allDay && s.close > 0 ? s.close : s.last);
    let up = 0, down = 0;
    const sek = {};
    for (const s of g.stocks?.values?.() ?? []) {
      if (s.kind !== 'stock' || !(s.prevClose > 0) || !(kurs(s) > 0)) continue;
      const c = (kurs(s) / s.prevClose - 1) * 100;
      if (c > 0.05) up++; else if (c < -0.05) down++;
      this.#serie(`s:${s.symbol}`, day, kurs(s), c);
      if (s.sector) (sek[s.sector] ??= []).push(c);
    }
    for (const [k, a] of Object.entries(sek)) { const c = a.reduce((x, y) => x + y, 0) / a.length; this.#serie(`b:${k}`, day, null, c); }
    let ix = null;
    try { ix = g.index?.(); } catch { ix = null; }
    if (ix && Number.isFinite(ix.value)) {
      const c = Number.isFinite(ix.change) ? ix.change : 0;
      this.#serie('i', day, ix.value, c);
      this.idx = this.idx.filter((x) => x.d !== day);
      this.idx.push({ d: day, v: Math.round(ix.value * 100) / 100, c: Math.round(c * 100) / 100, br: up + down ? Math.round((up / (up + down)) * 100) / 100 : 0.5 });
      while (this.idx.length > GED.IDX_TAGE) this.idx.shift();
    }
  }
  #serie(key, day, v, c) {
    const old = this.serie[key];
    const dir = c > 0.05 ? 1 : c < -0.05 ? -1 : 0;
    if (old && old[0] === day) return;
    const prev = old && day - old[0] <= 3 ? old[2] : 0;
    const s = dir === 0 ? 0 : Math.sign(prev) === dir ? prev + dir : dir;
    this.serie[key] = [day, v == null ? null : Math.round(v * 100) / 100, s];
  }
  /**
   * Serie eines Schlüssels heute: Zahl der Tage in Folge (mit Vorzeichen), einschließlich heute, wenn die heutige
   * Richtung (live, aus den Daten) zur Serie passt. 0 = keine Serie.
   */
  streak(key, day, liveDir = 0) {
    const r = this.serie[key];
    if (!r) return 0;
    if (r[0] === day) return liveDir && Math.sign(r[2]) !== liveDir ? 0 : r[2];
    if (!Number.isFinite(day) || day - r[0] > 3) return 0;
    if (liveDir && Math.sign(r[2]) === liveDir) return r[2] + liveDir;
    return 0;
  }
  /** Indexveränderung an einem Tag (für „wie schon nach …“) */
  idxAm(d) { return this.idx.find((x) => x.d === d)?.c ?? null; }
  /** offene Fäden: Ereignisse mit Start ohne Ende (je Art und Schlüssel), mit Zahl der Meldungen */
  faeden() {
    const m = new Map();
    for (const e of this.ev) {
      if (!e.x) continue;
      const k = `${e.a}|${e.k}`;
      if (e.x === 'ende') { m.delete(k); continue; }
      const f = m.get(k);
      if (f) f.n++; else m.set(k, { a: e.a, k: e.k, name: e.n, seit: e.d, t: e.t, n: 1 });
    }
    return [...m.values()];
  }
  /** Marotte einer Figur: Index einer frei gewordenen Wendung oder -1 */
  marotteFrei(fig, seed) {
    const used = this.maro[fig.id] ?? {};
    const n = this.an[fig.id] ?? 0;
    const k = fig.marotten?.length ?? 0;
    for (let j = 0; j < k; j++) {
      const i = (seed + j) % k;
      if (!(i in used) || n - used[i] >= MAROTTE_PAUSE) return i;
    }
    return -1;
  }
  /** Text einer Figur angenommen: Zähler und (falls benutzt) Marotte merken */
  figurText(id, marotteIdx = -1) {
    const n = this.an[id] ?? 0;
    if (marotteIdx >= 0) (this.maro[id] ??= {})[marotteIdx] = n;
    this.an[id] = n + 1;
  }
  snapshot() {
    this.#trim();
    const maxD = Math.max(0, ...this.ev.map((e) => e.d), ...this.idx.map((x) => x.d));
    for (const [k, r] of Object.entries(this.serie)) if (maxD - r[0] > GED.SERIE_TAGE) delete this.serie[k];
    let out = { v: 1, ev: this.ev, idx: this.idx, serie: this.serie, seen: this.seen, an: this.an, maro: this.maro };
    // Größengrenze: älteste Ereignisse zuerst, dann Serien der Einzelwerte
    while (JSON.stringify(out).length > GED.BYTES && this.ev.length > 10) { this.ev.splice(0, Math.ceil(this.ev.length / 10)); out = { ...out, ev: this.ev }; }
    if (JSON.stringify(out).length > GED.BYTES) {
      for (const k of Object.keys(this.serie)) if (k.startsWith('s:')) delete this.serie[k];
      out = { ...out, serie: this.serie };
    }
    return out;
  }
}

// ==================================================================== Figuren
/** Figur eines Ressorts für einen Tag (Rotation; Tag aus dem Spieltag oder dem Datum) */
export function autorFuer(ressort, tag) {
  const list = figurenFuer(ressort);
  if (!list.length || !Number.isFinite(tag)) return null;
  const f = list[(Math.floor(tag) + (fnv(ressort) % list.length)) % list.length];
  return { id: f.id, name: f.name, w: f.w, rolle: f.rolle, byline: f.byline, haltung: f.haltung, satz: f.satz, bild: f.bild, [f.haltung]: true };
}
export const figurById = (id) => FIGUREN.find((f) => f.id === id) ?? null;

/**
 * Stilmarken an Alternativen: '@ironisch Text' oder {t, stil: 'ironisch'}. Passt die Marke zur Haltung oder Satzlänge
 * der Figur, zählt die Alternative vierfach; eine fremde Haltung zählt nur ein Fünftel; ohne Figur gilt Gewicht 1.
 * Die Marke wird entfernt; die Positionen bleiben (Auswahlstellen im Gedächtnis ändern sich nicht).
 */
const TAG_RE = /^@([a-zäöü]+)\s+/u;
const STIL_TAGS = new Set(['skeptisch', 'begeistert', 'trocken', 'ironisch', 'kurz', 'lang']);
const stilCache = new WeakMap();
export function stilAlts(alts, stil = '') {
  if (!Array.isArray(alts)) return alts;
  let per = stilCache.get(alts);
  if (!per) { per = new Map(); stilCache.set(alts, per); }
  if (per.has(stil)) return per.get(stil);
  const [haltung, satz] = String(stil).split('|');
  const faktor = (tags) => {
    if (!tags.length || !haltung) return 1;
    let f = 1;
    for (const t of tags) {
      if (t === haltung || t === satz) f *= 4;
      else if (t === 'kurz' || t === 'lang') f *= 0.5;
      else f *= 0.2;
    }
    return f;
  };
  let changed = false;
  const out = alts.map((a) => {
    if (typeof a === 'string') {
      const tags = [];
      let t = a, m;
      while ((m = TAG_RE.exec(t)) && STIL_TAGS.has(m[1])) { tags.push(m[1]); t = t.slice(m[0].length); }
      if (!tags.length) return a;
      changed = true;
      return { t, w: faktor(tags) };
    }
    if (a && typeof a === 'object') {
      const tags = [].concat(a.stil ?? []);
      let t = a.t;
      if (typeof t === 'string') { let m; while ((m = TAG_RE.exec(t)) && STIL_TAGS.has(m[1])) { tags.push(m[1]); t = t.slice(m[0].length); } }
      const sub = Array.isArray(t) ? stilAlts(t, stil) : t;
      if (!tags.length && sub === a.t) return a;
      changed = true;
      return { ...a, t: sub, w: (a.w ?? 1) * faktor(tags) };
    }
    return a;
  });
  const res = changed ? out : alts;
  per.set(stil, res);
  return res;
}

// ==================================================================== Kontext zusammensetzen
const pctT = (c) => `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(c).toFixed(1).replace('.', ',')} %`;
const gate = (seed, what, p) => rng(fnv(`${seed}|${what}`))() < p;
const pickH = (seed, what, list) => list[fnv(`${seed}|${what}`) % list.length];

/** Firmen, die in den Daten vorkommen ({sym, name, c?}); c = Tagesveränderung, wenn die Daten sie nennen */
function subjekte(data, firmen) {
  const s = JSON.stringify(data ?? {});
  const out = [];
  for (const f of firmen) {
    if (!f.name || !s.includes(f.name)) continue;
    let c = null;
    for (const o of [data?.up, data?.down, data?.beste, data?.schlechteste, data?.firma, data]) {
      if (o && o.name === f.name) { const v = Number(o.change ?? o.chg); if (Number.isFinite(v)) c = v; }
    }
    out.push({ ...f, c });
    if (out.length >= 4) break;
  }
  return out;
}
/** heutige Indexveränderung aus den Daten (Zeitungen, Marktbericht) */
function heuteAusDaten(d) {
  for (const v of [d?.change, d?.wibo?.change, d?.index?.chg]) { const n = Number(v); if (v != null && Number.isFinite(n)) return n; }
  return null;
}
function wannWort(dd, wtag) {
  if (dd === 1) return { wann: 'vom Vortag', seit: 'seit gestern' };
  if (dd === 2) return { wann: 'von vorgestern', seit: 'seit vorgestern' };
  if (dd <= 5) return wtag ? { wann: `vom ${wtag}`, seit: `seit ${wtag}` } : { wann: 'von vor ein paar Handelstagen', seit: 'seit ein paar Handelstagen' };
  if (dd <= 10) return { wann: 'aus der Vorwoche', seit: 'seit der Vorwoche' };
  return { wann: 'von vor einigen Wochen', seit: 'seit einigen Wochen' };
}

/**
 * Kontext eines Zwecks aus einer Lage. lage: {mem, now, tz, turbo, day, firmen [{sym, name, sector}], saison {start,
 * ende, finale}, wahlwoche, heute {c, br}, ich (persönliche Fakten, schon gefiltert), seed}. Ergebnis: Objekt kx.
 */
export function bauen(lage, id, data = {}) {
  const cfg = KONTEXT_ZWECKE[id] ?? {};
  const seed = lage.seed ?? `${id}|${lage.day ?? ''}`;
  const kal = kalender(lage.now, lage.tz);
  const tag = Number.isFinite(lage.day) ? lage.day : kal ? Math.floor(Date.UTC(kal.y, kal.m - 1, kal.d) / DAY) : null;
  const kx = { feld: cfg.feld ?? 'markt', [`f_${cfg.feld ?? 'markt'}`]: true };
  // Figur
  if (cfg.ressort) {
    const a = autorFuer(cfg.ressort, tag);
    if (a) { kx.autor = a; kx.haltung = a.haltung; kx[a.haltung] = true; kx[`satz_${a.satz}`] = true; }
  }
  // Kalender, Wetter, Anlässe
  const mem = lage.mem ?? null;
  if (kal) {
    kx.kal = kal;
    const reg = cfg.lokal ? pickH(seed, 'reg', REGION_IDS) : pickH(`${kal.iso}|${cfg.ressort ?? ''}`, 'reg', REGION_IDS);
    const ort = pickH(seed, 'ort', REGIONEN[reg].orte);
    kx.wetter = { ...wetter(kal.y, kal.m, kal.d, reg), ort };
    kx.saisonstart = !!lage.saison?.start; kx.saisonende = !!lage.saison?.ende; kx.finale = !!lage.saison?.finale;
    kx.wahlwoche = !!lage.wahlwoche;
    kx.anlass = !!(kal.feiertag || kal.vorFeiertag || kal.quartalsende || kal.monatsende || kal.jahresende || kx.wahlwoche || kx.saisonstart || kx.saisonende || kx.finale);
    kx.auftakt = gate(seed, 'auftakt', kx.anlass ? 0.5 : 0.35);
  }
  // Stimmung
  const heuteC = heuteAusDaten(data) ?? lage.heute?.c ?? null;
  const st = stimmungAus(mem?.idx ?? [], heuteC == null ? null : { c: heuteC, br: lage.heute?.br });
  if (st) {
    kx.stimmung = st; kx[`st_${st}`] = true;
    // Ton der Bilder: der heutige Markt, wenn die Daten ihn nennen, sonst die Stimmung
    kx.ton = heuteC != null ? (heuteC >= 0.5 ? 'gut' : heuteC <= -0.5 ? 'schlecht' : 'ruhig') : st === 'panik' || st === 'unsicherheit' ? 'schlecht' : st === 'flaute' ? 'ruhig' : 'gut';
    kx[`ton_${kx.ton}`] = true;
  }
  // Serie: Firma aus den Daten, sonst Leitindex, sonst Branche
  const subs = subjekte(data, lage.firmen ?? []);
  if (mem && Number.isFinite(lage.day)) {
    const cand = [];
    for (const f of subs) { const live = f.c == null ? 0 : Math.sign(f.c); const n = mem.streak(`s:${f.sym}`, lage.day, live); if (Math.abs(n) >= 3 && (f.c == null || Math.sign(f.c) === Math.sign(n))) cand.push({ name: f.name, n, art: 'firma' }); }
    if (cfg.feld === 'markt') {
      const n = mem.streak('i', lage.day, heuteC == null ? 0 : Math.sign(heuteC));
      if (Math.abs(n) >= 3 && (heuteC == null || Math.sign(heuteC) === Math.sign(n))) cand.push({ name: 'der WIBO-10', dat: 'dem WIBO-10', akk: 'den WIBO-10', n, art: 'index' });
    }
    const s = cand[0];
    if (s && Math.abs(s.n) < ORD.length && gate(seed, 'serie', 0.8)) kx.serie = { name: s.name, dat: s.dat ?? s.name, akk: s.akk ?? s.name, art: s.art, auf: s.n > 0, ab: s.n < 0, tage: Math.abs(s.n), ord: ORD[Math.abs(s.n)], ordN: ORD_N[Math.abs(s.n)], [s.art]: true };
  }
  // Rückbezug und laufende Fäden
  if (mem && Number.isFinite(lage.day)) {
    const syms = new Set(subs.map((f) => f.sym));
    // Firmentexte beziehen sich nur auf die eigene Firma; Markttexte auf die großen Themen
    const themen = new Set(cfg.thema ?? (cfg.feld === 'markt' ? ['zins', 'energie', 'insolvenz', 'uebernahme', 'wahl', 'konjunktur', 'ipo'] : []));
    const rel = mem.ev.filter((e) => lage.day - e.d >= 1 && lage.day - e.d <= 25 && ((e.k && syms.has(e.k)) || themen.has(e.a)) && e.x !== 'ende')
      .sort((a, b) => (syms.has(b.k) - syms.has(a.k)) || b.d - a.d || b.t - a.t);
    const e = rel[0];
    const nomen = e ? ereignisNomen(e) : null;
    if (e && nomen && gate(seed, 'bezug', 0.6)) {
      const dd = lage.day - e.d;
      const wt = !lage.turbo && e.t > 0 ? kalender(e.t, lage.tz)?.wochentag : null;
      const c = mem.idxAm(e.d);
      const gleich = cfg.feld === 'markt' && c != null && heuteC != null && Math.sign(c) === Math.sign(heuteC) && Math.abs(c) >= 0.3 && Math.abs(heuteC) >= 0.3;
      kx.bezug = { dat: nomen[0], nom: nomen[1], pl: e.a === 'energie' || e.a === 'konjunktur', art: e.a, tage: dd, ...wannWort(dd, wt), gleich, auf: gleich && heuteC > 0, ab: gleich && heuteC < 0, [e.a]: true };
    }
    const fs = mem.faeden().filter((f) => (f.k && syms.has(f.k)) || themen.has(f.a) || cfg.feld === 'markt')
      .filter((f) => lage.day - f.seit >= 1 && lage.day - f.seit <= 40).sort((a, b) => (syms.has(b.k) - syms.has(a.k)) || b.n - a.n);
    const f = fs[0];
    if (f && gate(seed, 'faden', 0.75)) {
      const dd = lage.day - f.seit;
      const woche = Math.floor(dd / 5) + 1;
      const wt = !lage.turbo && f.t > 0 ? kalender(f.t, lage.tz)?.wochentag : null;
      const nomF = f.a === 'uebernahme' ? (f.n >= 2 ? `die Übernahmeschlacht um ${f.name || 'den Konzern'}` : `das Übernahmeringen um ${f.name || 'den Konzern'}`)
        : f.a === 'streik' ? `der Streik bei ${f.name || 'den Betrieben'}` : f.a === 'haushalt' ? 'die Haushaltskrise' : null;
      if (nomF) kx.faden = { nom: nomF, art: f.a, tage: dd, woche: woche >= 2 && woche < ORD_F.length ? ORD_F[woche] : null, kurz: woche < 2, ...wannWort(dd, wt), [f.a]: true };
    }
  }
  // Lokales
  if (cfg.lokal && kx.wetter) {
    const reg = kx.wetter.region;
    const p = pickH(seed, 'passant', PASSANTEN);
    kx.lokal = {
      ort: kx.wetter.ort, region: reg, regionName: REGIONEN[reg].name, regionDat: REGIONEN[reg].dat,
      spruch: gate(seed, 'spruch', 0.3) ? pickH(seed, 'spruchT', SPRUECHE[reg]) : null,
      stimme: gate(seed, 'stimme', 0.45) ? { wer: p.wer, w: p.w, art: p.art, [`a_${p.art}`]: true } : null,
      zeitung: gate(seed, 'zeitung', 0.35) ? { ...pickH(seed, 'blatt', ZEITUNGEN) } : null,
    };
    if (kx.lokal.zeitung) kx.lokal.zeitung[`t_${kx.lokal.zeitung.id}`] = true;
    kx.lokal.eins = !!(kx.lokal.spruch || kx.lokal.stimme || kx.lokal.zeitung);
    kx.laune = st === 'panik' || st === 'unsicherheit' ? 'sorge' : st === 'flaute' ? 'ruhig' : 'gut';
  }
  // Persönliches (schon gefiltert: nur eigene Daten, höchstens zwei Fakten)
  if (cfg.ich && lage.ich && Object.keys(lage.ich).length) kx.ich = lage.ich;
  return kx;
}

/** Spieltag-Angaben aus dem Spiel (Saison, Wahlwoche, heutiger Markt, Firmenliste) */
function lageAusSpiel(g, mem, id, data, ctx) {
  const now = Number.isFinite(ctx.now) ? ctx.now : g.clock?.now?.();
  const turbo = g.cfg?.timeMode === 'turbo';
  const dayMs = turbo ? Math.max(60_000, Number(g.cfg?.dayMs) || DAY) : DAY;
  const s = g.season ?? null;
  const len = s ? s.endsAt - s.startedAt : 0;
  const saison = s && len > 0 ? { start: now - s.startedAt < Math.max(dayMs * 2, len * 0.06), ende: s.endsAt - now < Math.max(dayMs * 3, len * 0.08), finale: (() => { try { return !!g.evt?.finaleActive?.(); } catch { return false; } })() } : null;
  const el = g.gov?.election;
  const wahlwoche = !!(el && !el.done && el.at > now && el.at - now <= dayMs * 5);
  const firmen = [];
  for (const st of g.stocks?.values?.() ?? []) if (st.kind === 'stock' && st.name) firmen.push({ sym: st.symbol, name: st.name, sector: st.sector });
  let heute = null;
  try {
    const ix = g.index?.();
    let up = 0, down = 0;
    for (const st of g.stocks?.values?.() ?? []) { if (st.kind !== 'stock' || !(st.prevClose > 0)) continue; const c = st.last / st.prevClose - 1; if (c > 0.0005) up++; else if (c < -0.0005) down++; }
    if (ix && Number.isFinite(ix.change)) heute = { c: ix.change, br: up + down ? up / (up + down) : 0.5 };
  } catch { heute = null; }
  const cfg = KONTEXT_ZWECKE[id] ?? {};
  return { mem, now, tz: g.cfg?.timezone ?? ctx.tz, turbo, day: g.day, saison, wahlwoche, firmen, heute,
    ich: cfg.ich && (ctx.spieler ?? ctx.player) ? ichFakten(g, ctx.spieler ?? ctx.player, data) : null, seed: `${id}|${ctx.key ?? ''}|${g.day ?? ''}` };
}

/**
 * Persönliche Fakten für den lesenden Spieler: nur eigene Positionen und Watchlist, eigener Clan, der Name des
 * Spielers direkt vor ihm in der öffentlichen Rangliste. Nie Depotdaten anderer. Höchstens zwei Fakten.
 */
export function ichFakten(g, pid, data = {}) {
  const p = g.players?.get?.(pid);
  if (!p || p.rival) return null;
  const s = JSON.stringify(data ?? {});
  const chg = (sym) => { const st = g.stocks?.get?.(sym); if (!st || !(st.prevClose > 0) || !(st.last > 0)) return null; return Math.round((st.last / st.prevClose - 1) * 1000) / 10; };
  const out = {};
  // eigene Position: erst eine, die im Text vorkommt, sonst die größte Long-Position
  const pos = Object.entries(p.positions ?? {}).filter(([, x]) => (x?.qty ?? 0) > 0).map(([sym, x]) => ({ sym, name: g.stocks?.get?.(sym)?.name, wert: (x.qty ?? 0) * (g.stocks?.get?.(sym)?.last ?? 0), c: chg(sym) }))
    .filter((x) => x.name && x.c != null).sort((a, b) => (s.includes(b.name) - s.includes(a.name)) || b.wert - a.wert);
  if (pos[0]) out.pos = { name: pos[0].name, pct: pctT(pos[0].c), auf: pos[0].c > 0.05, ab: pos[0].c < -0.05, flach: Math.abs(pos[0].c) <= 0.05, imText: s.includes(pos[0].name) };
  // Watchlist: der Wert mit der größten Bewegung
  const w = (p.watch ?? []).map((sym) => ({ name: g.stocks?.get?.(sym)?.name, c: chg(sym) })).filter((x) => x.name && x.c != null && x.name !== out.pos?.name).sort((a, b) => Math.abs(b.c) - Math.abs(a.c))[0];
  if (w && Math.abs(w.c) >= 0.5) out.watch = { name: w.name, pct: pctT(w.c), auf: w.c > 0, ab: w.c < 0 };
  // Clan
  try { const c = g.clubs?.clubOf?.(pid); if (c?.name) out.clan = { name: c.name, tag: c.tag ?? '' }; } catch { /* ohne Clan */ }
  // öffentliche Rangliste: wer liegt direkt davor (nur Name)
  try {
    const rows = [...(g.players?.values?.() ?? [])].filter((x) => !x.banned && !x.guest).map((x) => ({ id: x.id, name: x.name, eq: g.equity?.(x) ?? 0 })).sort((a, b) => b.eq - a.eq || String(a.id).localeCompare(String(b.id)));
    const i = rows.findIndex((x) => x.id === pid);
    if (i > 0) out.vorMir = { name: rows[i - 1].name };
  } catch { /* ohne Rangliste */ }
  // höchstens zwei Fakten: Position, dann Watchlist, Rivale, Clan
  const keep = ['pos', 'watch', 'vorMir', 'clan'].filter((k) => out[k]).slice(0, 2);
  return keep.length ? Object.fromEntries(keep.map((k) => [k, out[k]])) : null;
}

/** Kontext für einen Zweck im Spiel (g) oder ohne Spiel (nur Kalender, Wetter, Figur aus ctx.now) */
export function kontextFuer(g, mem, id, data, ctx = {}) {
  if (!KONTEXT_ZWECKE[id]) return null;
  if (g) {
    try { mem?.scan(g); } catch { /* Beobachtung darf nie stören */ }
    return bauen(lageAusSpiel(g, mem, id, data, ctx), id, data);
  }
  return bauen({ mem: null, now: ctx.now, tz: ctx.tz, day: ctx.day, seed: `${id}|${ctx.key ?? ''}|${ctx.day ?? ''}` }, id, data);
}

// ==================================================================== Beispiele (Prüfwerkzeug, Tests)
const B_CLANS = [['Nordlichter', 'NL'], ['Kursfalken', 'KF'], ['Die Tüftler', 'TÜF'], ['Moorhühner', 'MOOR'], ['Hafenkante', 'HK']];
const B_SPIELER = ['Kurskapitänin', 'Margenmeister', 'Depotdrossel', 'Zinsfuchs', 'Orderbuchwurm', 'Kerzenleserin', 'Spreadspecht'];
/**
 * Kontext für Beispiel i eines Zwecks: synthetisches Gedächtnis (Index, Serien, Ereignisse) und Datum über das ganze
 * Jahr verteilt; läuft durch dieselbe Auswahl wie im Spiel (bauen).
 */
export function beispielKontext(i, id, data = {}) {
  const r = rng(fnv(`kxbsp|${id}|${i}`));
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const one = (a) => a[Math.floor(r() * a.length)];
  const day = 40 + i;
  const now = Date.UTC(2026, (i * 5) % 12, 1 + ((i * 11) % 28), 5 + (i % 17), (i * 13) % 60);
  const mem = new Gedaechtnis();
  // Leitindex der letzten Tage
  const drift = (r() - 0.5) * 3.4, vol = 0.2 + r() * 2;
  for (let d = day - 12; d < day; d++) mem.idx.push({ d, v: 10000, c: Math.round((drift + (r() - 0.5) * 2 * vol) * 100) / 100, br: Math.round(r() * 100) / 100 });
  const firmen = COMPANIES.map((c) => ({ sym: c.symbol, name: c.name, sector: c.sector }));
  // Serien: für die Firmen der Daten und den Index passend zur heutigen Richtung
  const subs = subjekte(data, firmen);
  const hc = heuteAusDaten(data);
  for (const f of subs) if (r() < 0.6) { const dir = f.c != null ? Math.sign(f.c) || 1 : r() < 0.5 ? 1 : -1; mem.serie[`s:${f.sym}`] = [day - 1, 10, dir * int(2, 7)]; }
  if (r() < 0.5) { const dir = hc != null ? Math.sign(hc) || 1 : r() < 0.5 ? 1 : -1; mem.serie.i = [day - 1, 10000, dir * int(2, 6)]; }
  // Ereignisse
  const ev = ['zins', 'uebernahme', 'insolvenz', 'streik', 'skandal', 'ipo', 'haushalt', 'wahl', 'energie', 'konjunktur', 'gesetz', 'misstrauen'];
  const nEv = int(0, 6);
  for (let k = 0; k < nEv; k++) {
    const a = one(ev);
    const f = subs.length && r() < 0.5 ? one(subs) : one(firmen);
    const firmBez = ['uebernahme', 'insolvenz', 'streik', 'skandal', 'ipo'].includes(a);
    const d = day - int(1, 22);
    mem.note({ d, t: now - (day - d) * DAY, a, k: firmBez ? f.sym : '', n: firmBez ? f.name : '', x: ['uebernahme', 'streik', 'haushalt'].includes(a) ? (r() < 0.85 ? 'start' : 'ende') : '', s: a === 'zins' ? one(['hoch', 'runter', 'pause']) : '' });
    if (a === 'uebernahme' && r() < 0.5) mem.note({ d: d + 1, t: now, a, k: f.sym, n: f.name, x: 'start', s: 'gegen' });
  }
  const cfg = KONTEXT_ZWECKE[id] ?? {};
  let ich = null;
  if (cfg.ich) {
    const all = {};
    const c1 = Math.round((r() - 0.5) * 80) / 10, c2 = Math.round((r() - 0.5) * 120) / 10;
    const f1 = subs[0] ?? one(firmen), f2 = one(firmen.filter((x) => x.name !== f1.name));
    if (r() < 0.75) all.pos = { name: f1.name, pct: pctT(c1), auf: c1 > 0.05, ab: c1 < -0.05, flach: Math.abs(c1) <= 0.05, imText: !!subs[0] };
    if (r() < 0.5 && Math.abs(c2) >= 0.5) all.watch = { name: f2.name, pct: pctT(c2), auf: c2 > 0, ab: c2 < 0 };
    if (r() < 0.45) all.vorMir = { name: one(B_SPIELER) };
    if (r() < 0.45) { const [n, t] = one(B_CLANS); all.clan = { name: n, tag: t }; }
    const keep = ['pos', 'watch', 'vorMir', 'clan'].filter((k) => all[k]).slice(0, 2);
    ich = keep.length ? Object.fromEntries(keep.map((k) => [k, all[k]])) : null;
  }
  const lage = { mem, now, tz: 'Europe/Berlin', turbo: false, day, firmen, seed: `${id}|bsp|${i}`,
    saison: { start: r() < 0.08, ende: r() < 0.08, finale: r() < 0.04 }, wahlwoche: r() < 0.1, heute: { c: hc ?? mem.idx.at(-1).c, br: r() }, ich };
  return bauen(lage, id, data);
}
/** Beispielfunktion eines Zwecks um Kontext ergänzen: beispiel: mitKontext('zweck', (i) => daten) */
export const mitKontext = (id, fn) => (i) => { const d = fn(i); return { ...d, kx: beispielKontext(i, id, d) }; };
