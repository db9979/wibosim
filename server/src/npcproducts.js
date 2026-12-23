// Produkte & Forschung der Computerfirmen (nicht der Spielerfirmen s.firm): Markteinführungen, Forschungsmeilensteine,
// Genehmigungen und Zulassungen, Pannen und Rückrufe, Großaufträge und verlorene Kunden – passend zur Branche, mit frei
// erfundenen Produktnamen (Marken aus der Firmengeschichte, story.js/storydata.js). Die Studienergebnisse der Pharmafirmen
// bleiben in corporate.js.
//
// Ablauf
//  – Angekündigte Termine (Markteinführung, Entscheidung einer Behörde, Erprobung): Ankündigung mit Erfolgschance p und
//    Wirkung bei Erfolg (+up) bzw. Misserfolg (−down) auf das Gewinnniveau. Der innere Wert preist den Erwartungswert ein
//    (adjust, wie die Studien in corporate.js); am Termin bewegt sich der Kurs nur um die Überraschung. Die Termine stehen
//    im Kalender, auf der Wertpapierseite und im Firmenporträt – wer sie kennt, kann sich vorher positionieren.
//  – Überraschungen ohne Ankündigung (Großauftrag, Kundenverlust, Panne/Rückruf, Absatzrekord) wirken sofort.
//  – Wirkung: dauerhafte Änderung des Gewinnniveaus (fundamentals.addPolicyEffect: sofort im Wert, schrittweise im Konsens)
//    und ein kleiner Wachstumsschock (npchooks.addOutlookShock). Beide sind so gewählt, dass der Erwartungswert (log.) null
//    ist: Produkte machen einzelne Firmen zu Gewinnern oder Verlierern, schieben den Markt aber nicht an.
//  – Häufigkeit: cfg.npcProductsPerYear je Firma und Spieljahr, mal Strategie (Wachstum/Umbau mehr, Sparen weniger) und
//    Lebensphase (jung mehr) aus npcstrat.js (über npchooks.js; ohne Modul neutral).
//  – Zufall: eigener, deterministischer Zufall aus einem Hash (Startwert, Handelstag, Kürzel). Math.random wird nicht
//    angefasst – die übrigen Zufallsfolgen (Kurse, Zahlen, Ereignisse) bleiben gleich, solange keine Produktwirkung eintritt.
import { SECTORS } from './world.js';
import { addPolicyEffect } from './fundamentals.js';
import { BRANDS } from './storydata.js';
import { stratOf, phaseOf, addOutlookShock } from './npchooks.js';
import { clamp, r2 } from './util.js';

export const VERSION = 1;
/** Name in Anführungszeichen; Namen, die selbst welche tragen (Serie „Mühlrad“), bleiben, wie sie sind */
export const quote = (name) => (/[„“]/.test(name) ? String(name) : `„${name}“`);
/** Anteil als Prozent mit höchstens einer Stelle und Komma: 0.025 → „2,5“ */
const pct1 = (x) => (Math.round(x * 1000) / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 });
const HIST_MAX = 80;
const RANK = (x) => Math.round(x * 1e4) / 1e4;

// ---------------------------------------------------------------- deterministischer Zufall
/** FNV-1a mit Nachmischen → ganze Zahl */
export function hash32(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
/** gleichverteilte Zahl in [0, 1) aus beliebigen Teilen */
export const hrand = (...parts) => hash32(parts.join('|')) / 4294967296;
/** Würfel für einen Schlüssel: u(slot) ∈ [0,1), range(slot, a, b), pick(slot, liste) */
export function dice(key) {
  const u = (slot) => hrand(key, slot);
  return { u, range: (slot, a, b) => a + (b - a) * u(slot), pick: (slot, list) => list[Math.floor(u(slot) * list.length) % Math.max(1, list.length)] };
}

// ---------------------------------------------------------------- Branchen
// start: Wort für den Marktstart · art: was startet (Genitiv) · np: Muster für Produktnamen ({b} Marke, {n} Zahl, {c} Kürzel) ·
// ok/fail: Nachsatz zum Ergebnis · dec: Entscheidung einer Behörde [Gegenstand (Akk.), Gegenstand (Gen.), Stelle] oder null ·
// rnd: Erprobung (Bezeichnung) · win/loss: Großauftrag/Kundenverlust · recall: Panne mit {p}
export const SECTOR_PRODUCTS = {
  tech: { start: 'Marktstart', art: 'der neuen Softwareversion', np: ['{b} {n}.0', '{b} Cloud {n}', '{b}OS {n}'], ok: 'Kunden steigen schneller um als erwartet', fail: 'Kunden zögern mit dem Umstieg',
    dec: ['den Zuschlag', 'des Zuschlags', 'Vergabestelle des Landes'], rnd: 'Rechenchip', win: 'einen Großauftrag einer Landesverwaltung', loss: 'Großkunde kündigt den Rahmenvertrag', recall: 'Sicherheitslücke in „{p}“ – Kunden müssen nachrüsten' },
  energy: { start: 'Inbetriebnahme', art: 'des Projekts', np: ['Windpark {b}', 'Solarpark {b}', 'Speicher {b}'], ok: 'die Anlage liefert mehr als geplant', fail: 'Verzögerungen und Mehrkosten beim Anschluss',
    dec: ['die Genehmigung', 'der Genehmigung', 'Netzagentur Wiborien'], rnd: 'Speichertechnik', win: 'einen langfristigen Liefervertrag mit Stadtwerken', loss: 'Industriekunde kündigt den Stromliefervertrag', recall: 'Ausfall im Projekt „{p}“ – Anlage steht wochenlang still' },
  auto: { start: 'Marktstart', art: 'des neuen Modells', np: ['{b} {n}', '{b} E{n}', '{c} {n}'], ok: 'Bestellungen über den Erwartungen', fail: 'Bestellungen bleiben hinter den Erwartungen zurück',
    dec: ['die Typgenehmigung', 'der Typgenehmigung', 'Fahrzeugamt Wiborien'], rnd: 'Batteriesystem', win: 'einen Großauftrag für Flottenfahrzeuge', loss: 'Mietwagenflotte storniert Großbestellung', recall: 'Rückruf beim Modell „{p}“' },
  banks: { start: 'Start', art: 'des neuen Angebots', np: ['{b}-Konto', '{b} Depot', 'App {b}'], ok: 'mehr Neukunden als erwartet', fail: 'Neukunden bleiben aus',
    dec: ['die Erlaubnis', 'der Erlaubnis', 'Finanzaufsicht WiBaFin'], rnd: 'Zahlungsplattform', win: 'das Kontomandat eines großen Mittelständlers', loss: 'Großkunde wechselt die Hausbank', recall: 'IT-Störung bei „{p}“ – Kunden kommen tagelang nicht an ihr Konto' },
  pharma: { start: 'Markteinführung', art: 'des neuen Medikaments', np: ['{c}-{n}{n}{n}', '{b} forte'], ok: 'Ärzte verschreiben es häufiger als erwartet', fail: 'Kassen erstatten nur zögerlich',
    dec: ['die Zulassung', 'der Zulassung', 'Arzneimittelamt Wiborien'], rnd: 'Wirkstoff', win: 'einen Rabattvertrag mit den großen Krankenkassen', loss: 'Krankenkassen kündigen den Rabattvertrag', recall: 'Rückruf einer Charge von „{p}“' },
  consumer: { start: 'Start', art: 'des neuen Ladenkonzepts', np: ['{b}', '{b} Frisch', '{b} Markt'], ok: 'Kundschaft strömt in die neuen Filialen', fail: 'die Filialen bleiben leerer als geplant',
    dec: null, rnd: 'Eigenmarke', win: 'einen Liefervertrag mit einer großen Handelskette', loss: 'Handelskette listet die Marke aus', recall: 'Produktrückruf bei „{p}“' },
  industry: { start: 'Auslieferung', art: 'der neuen Maschinengeneration', np: ['{b} {n}00', '{c}-{n}', '{b} Pro'], ok: 'Auftragsbücher füllen sich schneller als geplant', fail: 'Kunden verschieben Bestellungen',
    dec: ['den Zuschlag', 'des Zuschlags', 'Bahnamt Wiborien'], rnd: 'Fertigungsverfahren', win: 'einen Großauftrag aus dem Ausland', loss: 'Großkunde storniert einen Auftrag', recall: 'Serienfehler bei „{p}“ – Nachbesserung auf eigene Kosten' },
  defense: { start: 'Auslieferung', art: 'des neuen Systems', np: ['{b}', '{c}-{n}', '{b} Schild'], ok: 'Abnahme ohne Beanstandung', fail: 'Abnahme mit Mängeln',
    dec: ['den Zuschlag', 'des Zuschlags', 'Beschaffungsamt Wiborien'], rnd: 'Radarsystem', win: 'einen Rahmenvertrag des Beschaffungsamts', loss: 'Beschaffungsamt kürzt einen Großauftrag', recall: 'technische Mängel bei „{p}“ – Auslieferung gestoppt' },
  realestate: { start: 'Fertigstellung', art: 'des neuen Quartiers', np: ['Quartier {b}', '{b}-Höfe', 'Campus {b}'], ok: 'fast alle Wohnungen schon vermietet', fail: 'Vermietung kommt nur schleppend voran',
    dec: ['die Baugenehmigung', 'der Baugenehmigung', 'Bauamt der Stadt'], rnd: 'Bauverfahren', win: 'einen Großmieter für ein Bürohaus', loss: 'Großmieter kündigt Büroflächen', recall: 'Baumängel im „{p}“ – Sanierung nötig' },
  utilities: { start: 'Inbetriebnahme', art: 'des neuen Netzes', np: ['Wärmenetz {b}', 'Wasserwerk {b}', 'Netz {b}'], ok: 'mehr Anschlüsse als geplant', fail: 'weniger Anschlüsse als geplant',
    dec: ['die Genehmigung', 'der Genehmigung', 'Netzagentur Wiborien'], rnd: 'Netzsteuerung', win: 'die Konzession einer Großstadt', loss: 'Gemeinde vergibt die Konzession neu', recall: 'Störung im „{p}“ – Tausende Haushalte betroffen' },
  telecom: { start: 'Start', art: 'des neuen Netzes', np: ['{b} Glasfaser', '{b} 6', 'Tarif {b}'], ok: 'Kunden buchen mehr als erwartet', fail: 'Kunden bleiben bei der Konkurrenz',
    dec: ['den Zuschlag für Funkfrequenzen', 'des Zuschlags für Funkfrequenzen', 'Netzagentur Wiborien'], rnd: 'Funktechnik', win: 'einen Großauftrag zur Vernetzung von Schulen', loss: 'Großkunde wechselt den Netzanbieter', recall: 'Netzausfall bei „{p}“ – Entschädigung für Kunden' },
  logistics: { start: 'Start', art: 'des neuen Dienstes', np: ['{b} Express', '{b} Fracht', 'Drehkreuz {b}'], ok: 'Sendungsmengen über Plan', fail: 'Sendungsmengen unter Plan',
    dec: ['die Betriebsgenehmigung', 'der Betriebsgenehmigung', 'Eisenbahnamt Wiborien'], rnd: 'Lagerroboter', win: 'einen Logistikvertrag mit einem großen Versandhändler', loss: 'Versandhändler holt die Logistik ins eigene Haus', recall: 'IT-Panne im „{p}“ – Pakete stecken fest' },
  media: { start: 'Start', art: 'des neuen Formats', np: ['{b}', '{b} Plus', 'Serie „{b}“'], ok: 'Quoten und Abos über den Erwartungen', fail: 'Quoten enttäuschen',
    dec: ['die Sendelizenz', 'der Sendelizenz', 'Medienanstalt Wiborien'], rnd: 'Streamingplattform', win: 'die Übertragungsrechte einer großen Sportliga', loss: 'Werbekunde kündigt den Jahresvertrag', recall: 'Format „{p}“ abgesetzt – Abschreibung auf die Produktion' },
  materials: { start: 'Anlauf', art: 'der neuen Anlage', np: ['Anlage {b}', '{c}-Polymer {n}', '{b}-Werkstoff'], ok: 'Anlage läuft schneller voll als geplant', fail: 'Anlaufprobleme kosten Monate',
    dec: ['die Genehmigung', 'der Genehmigung', 'Umweltamt Wiborien'], rnd: 'Werkstoff', win: 'einen Liefervertrag mit der Bauindustrie', loss: 'Großkunde wechselt den Lieferanten', recall: 'Qualitätsmängel bei „{p}“ – Lieferungen zurückgerufen' },
  health: { start: 'Eröffnung', art: 'des neuen Angebots', np: ['Klinik {b}', 'Labor {b}', 'Praxisnetz {b}'], ok: 'Patientenzahlen über Plan', fail: 'Patientenzahlen unter Plan',
    dec: ['die Zulassung', 'der Zulassung', 'Prüfstelle für Medizinprodukte Wiborien'], rnd: 'Diagnosegerät', win: 'einen Versorgungsvertrag mit den Krankenkassen', loss: 'Krankenkassen kündigen einen Versorgungsvertrag', recall: 'Rückruf beim Gerät „{p}“' },
};
const secOf = (s) => SECTOR_PRODUCTS[s.sector] ?? SECTOR_PRODUCTS.industry;

/** Arten mit deutscher Bezeichnung (Kalender, Porträt, Hilfe) */
export const KIND_LABEL = {
  launch: 'Markteinführung', decision: 'Entscheidung einer Behörde', rnd: 'Erprobung', win: 'Großauftrag', loss: 'Kundenverlust', recall: 'Panne/Rückruf', hit: 'Absatzerfolg',
};
/** angekündigte Arten (mit Termin) */
export const SCHEDULED = new Set(['launch', 'decision', 'rnd']);

// Strategie und Lebensphase (npcstrat.js) → Häufigkeit
export const STRAT_RATE = { wachstum: 1.5, umbau: 1.4, zukauf: 1, dividende: 0.8, sparen: 0.6 };
export const PHASE_RATE = { jung: 1.6, wachstum: 1.25, reif: 0.9, niedergang: 0.7, erneuerung: 1.3 };
export const rateFactor = (s) => (STRAT_RATE[stratOf(s)] ?? 1) * (PHASE_RATE[phaseOf(s)] ?? 1);

/**
 * Wirkung bei Misserfolg so, dass der Erwartungswert (log.) null ist: p·ln(1+up) + (1−p)·ln(1−down) = 0.
 * Begrenzt auf höchstens 15 %.
 */
export function zeroDown(p, up) {
  if (!(p > 0 && p < 1) || !(up > 0)) return 0;
  return clamp(1 - Math.exp((-p * Math.log(1 + up)) / (1 - p)), 0, 0.15);
}

/** Produktname aus Marke der Firmengeschichte (falls vorhanden) und Muster der Branche */
export function productName(g, s, key) {
  const d = dice(key);
  const sp = secOf(s);
  const story = g?.story?.get?.(s.symbol);
  const own = (story?.products ?? []).map((x) => String(x).split(/\s+[–-]\s+/)[0].trim()).filter((x) => x && x.length <= 20 && /^[\p{L}\d ]+$/u.test(x));
  const b = own.length && d.u('own') < 0.6 ? d.pick('ob', own) : d.pick('b', BRANDS);
  const c = String(s.symbol ?? 'X').slice(0, 2).toUpperCase();
  let k = 0;
  return d.pick('np', sp.np).replace(/\{b\}/g, b).replace(/\{c\}/g, c).replace(/\{n\}/g, () => String(2 + Math.floor(d.u(`n${k++}`) * 8))).trim();
}

// ---------------------------------------------------------------- Modul
export class NpcProducts {
  constructor(g, saved) {
    this.g = g;
    const st = saved && typeof saved === 'object' ? saved : {};
    this.state = {
      v: VERSION, seed: st.seed ?? hash32(`npcp|${g?.clock?.now?.() ?? 0}|${g?.season?.n ?? 0}`),
      pending: Array.isArray(st.pending) ? st.pending : [], history: Array.isArray(st.history) ? st.history : [],
      last: st.last && typeof st.last === 'object' ? st.last : {}, stats: { announced: 0, resolved: 0, ok: 0, surprise: 0, rss: 0, ...(st.stats ?? {}) },
    };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { ...this.state, history: this.state.history.slice(0, HIST_MAX) }; }
  get pending() { return this.state.pending; }

  /** Computerfirma, die gerade ein Produktereignis bekommen darf */
  eligible(s, { ignoreCooldown = false } = {}) {
    const g = this.g;
    if (!s || s.kind !== 'stock' || s.firm || s.delisted || s.allDay || !(s.last > 0) || !s.fund) return false;
    if (this.pending.some((x) => x.symbol === s.symbol)) return false;
    if (g.merger?.dealOf?.(s.symbol)?.target === s.symbol) return false;            // geht in einer Fusion auf
    if (g.corp?.offers?.some?.((o) => o.target === s.symbol)) return false;           // Übernahmeangebot läuft
    if (s.control && g.day <= s.control.untilDay) return false;
    if (!ignoreCooldown) {
      const last = this.state.last[s.symbol];
      if (Number.isFinite(last) && g.day - last < Math.max(2, Math.round((this.cfg.quarterDays ?? 63) * 0.3))) return false;
    }
    return true;
  }

  /** Innerer Wert: Erwartungswert angekündigter Termine (wie Studien in corporate.js) */
  adjust(s, v) {
    for (const x of this.state.pending) if (x.symbol === s.symbol) v *= x.p * (1 + x.up) + (1 - x.p) * (1 - x.down);
    return v;
  }

  /** Größenfaktor: kleinere Firmen spüren ein Produkt stärker (0,75 … 1,3) */
  #size(s) {
    const caps = [...this.g.stocks.values()].filter((x) => x.kind === 'stock' && !x.delisted && x.last > 0).map((x) => x.last * x.shares).sort((a, b) => a - b);
    const med = caps[Math.floor(caps.length / 2)] ?? s.last * s.shares;
    return clamp((med / Math.max(1, s.last * s.shares)) ** 0.2, 0.75, 1.3);
  }

  /** Vorbörse: fällige Termine entscheiden, neue Ereignisse ziehen */
  newDay() {
    const g = this.g, cfg = this.cfg;
    for (const x of [...this.pending]) {
      const s = g.stocks.get(x.symbol);
      if (!s || s.delisted) { this.state.pending = this.pending.filter((y) => y !== x); g.metaDirty = true; continue; }
      if (g.day >= x.day) { try { this.resolve(x); } catch (e) { console.warn('[produkte]', e.message); } }
    }
    if (!cfg.npcProducts) return;
    const perYear = Number(cfg.npcProductsPerYear ?? 1.5);
    if (!(perYear > 0)) return;
    const base = perYear / Math.max(8, cfg.daysPerYear ?? 252);
    for (const s of g.stocks.values()) {
      if (!this.eligible(s)) continue;
      const key = `${this.state.seed}|${g.day}|${s.symbol}`;
      if (hrand(key, 'go') >= base * rateFactor(s)) continue;
      try { this.spawn(s, { key }); } catch (e) { console.warn('[produkte]', e.message); }
    }
  }

  /**
   * Neues Ereignis für eine Firma. opts: {kind, key, source: 'auto'|'rss'|'admin', sign (+1/−1, nur Überraschungen),
   * lead (Handelstage bis zum Termin), scale (Wirkung ×, z. B. Wirkungsbudget echter Meldungen)}. Liefert den Eintrag.
   */
  spawn(s, opts = {}) {
    const g = this.g;
    const key = opts.key ?? `${this.state.seed}|${g.day}|${s.symbol}|${opts.source ?? 'auto'}|${this.state.stats.announced + this.state.stats.surprise}`;
    const d = dice(key);
    const sp = secOf(s);
    let kind = opts.kind;
    if (!kind) {
      const r = d.u('kind');
      kind = r < 0.32 ? 'launch' : r < 0.47 ? (sp.dec ? 'decision' : 'launch') : r < 0.6 ? 'rnd' : r < 0.72 ? 'win' : r < 0.8 ? 'hit' : r < 0.9 ? 'loss' : 'recall';
    }
    if (kind === 'decision' && !sp.dec) kind = 'launch';
    const size = this.#size(s) * clamp(Number(opts.scale ?? 1), 0, 1.5);
    const name = productName(g, s, `${key}|name`);
    this.state.last[s.symbol] = g.day;
    if (SCHEDULED.has(kind)) return this.#announce(s, kind, name, d, size, opts);
    return this.#surprise(s, kind, name, d, size, opts);
  }

  #announce(s, kind, name, d, size, opts) {
    const g = this.g, cfg = this.cfg, sp = secOf(s);
    const q = Math.max(2, cfg.quarterDays ?? 63);
    const lead = Math.max(2, Math.round(Number(opts.lead) || q * d.range('lead', 0.15, 0.4)));
    const [p0, p1, u0, u1, dg] = kind === 'launch' ? [0.55, 0.8, 0.025, 0.05, 0.012] : kind === 'decision' ? [0.6, 0.85, 0.02, 0.045, 0.008] : [0.4, 0.65, 0.015, 0.035, 0.015];
    const p = r2(d.range('p', p0, p1));
    const up = RANK(size * d.range('up', u0, u1));
    const down = RANK(zeroDown(p, up));
    const x = { id: `${g.day}-${s.symbol}-${hash32(`${d.u('id')}`).toString(36).slice(0, 4)}`, symbol: s.symbol, kind, name, p, up, down, dg, announcedDay: g.day, day: g.day + lead, source: opts.source ?? 'auto' };
    g.causes?.set(`${KIND_LABEL[kind]}: ${name}`);
    g.econ.revalue(() => this.state.pending.push(x));
    g.econ.bumpVol(s, 1.2);
    this.state.stats.announced++;
    const pct = Math.round(p * 100);
    const title = kind === 'launch' ? `${s.name}: ${sp.start} ${sp.art} ${quote(name)} in ${lead} Handelstagen – Analysten rechnen mit ${pct} % Chance auf einen erfolgreichen Start`
      : kind === 'decision' ? `${s.name}: Entscheidung über ${sp.dec[1]} für ${quote(name)} in ${lead} Handelstagen erwartet (${sp.dec[2]}, Chance laut Analysten ${pct} %)`
        : `${s.name}: Ergebnisse der Erprobung ${quote(name)} (${sp.rnd}) in ${lead} Handelstagen erwartet (Erfolgschance ${pct} %)`;
    const short = `${KIND_LABEL[kind]} ${quote(name)} angekündigt (Termin in ${lead} Handelstagen)`;
    this.#news(s, x, title, 0.1, short, opts);
    return x;
  }

  #surprise(s, kind, name, d, size, opts) {
    const g = this.g, sp = secOf(s);
    const sign = kind === 'win' || kind === 'hit' ? 1 : -1;
    const m = RANK(size * d.range('m', kind === 'recall' ? 0.015 : 0.01, kind === 'recall' ? 0.035 : 0.03));
    const eff = sign * m;
    const why = `${KIND_LABEL[kind]}: ${name}`;
    g.causes?.set(why);
    g.econ.revalue(() => addPolicyEffect(s, eff, g.day, Math.max(1, this.cfg.quarterDays ?? 63), `produkt-${name}`));
    g.econ.bumpVol(s, 1.6);
    addOutlookShock(g, s, { dg: sign * 0.004, quarters: 2, reason: why });
    // Branchenwettbewerb (npcguide.js): Gegenwirkung bei den Wettbewerbern derselben Branche
    g.npcGuide?.peers(s, eff, { label: kind === 'win' ? 'Großauftrag' : kind === 'hit' ? `Verkaufserfolg ${quote(name)}` : kind === 'loss' ? 'Kundenverlust' : `Panne bei ${quote(name)}`, name });
    this.state.stats.surprise++;
    const title = kind === 'win' ? `${s.name} gewinnt ${sp.win}`
      : kind === 'hit' ? `${s.name}: ${quote(name)} wird zum Verkaufserfolg – ${sp.ok}`
        : kind === 'loss' ? `${s.name}: ${sp.loss}`
          : `${s.name}: ${sp.recall.replace('{p}', name)}`;
    const rec = { id: `${g.day}-${s.symbol}-${kind}`, symbol: s.symbol, kind, name, eff, day: g.day, source: opts.source ?? 'auto' };
    this.#hist({ ...rec, ok: sign > 0, title });
    this.#news(s, rec, title, sign * 0.5, kind === 'win' ? `Großauftrag gewonnen` : kind === 'hit' ? `${quote(name)} wird zum Verkaufserfolg` : kind === 'loss' ? 'Wichtiger Kunde verloren' : `Panne: ${quote(name)}`, opts);
    return rec;
  }

  /** Termin entscheiden. force: true/false (Tests, Admin) */
  resolve(x, force = null) {
    const g = this.g, s = g.stocks.get(x.symbol), sp = secOf(s);
    const ok = force ?? hrand(this.state.seed, 'res', x.id) < x.p;
    const why = `${KIND_LABEL[x.kind]} ${quote(x.name)} ${ok ? 'erfolgreich' : 'gescheitert'}`;
    g.causes?.set(why);
    g.econ.revalue(() => {
      this.state.pending = this.pending.filter((y) => y !== x);
      addPolicyEffect(s, ok ? x.up : -x.down, g.day, Math.max(1, this.cfg.quarterDays ?? 63), `produkt-${x.name}`);
    });
    // Wachstum: Überraschung gegen die Erwartung (Erwartungswert null)
    addOutlookShock(g, s, { dg: ok ? x.dg * (1 - x.p) : -x.dg * x.p, quarters: 4, reason: why });
    g.npcGuide?.peers(s, ok ? x.up : -x.down, { label: `${ok ? 'Erfolg' : 'Rückschlag'} mit ${quote(x.name)}`, name: x.name });   // Branchenwettbewerb (npcguide.js)
    g.econ.bumpVol(s, 2);
    this.state.stats.resolved++;
    if (ok) this.state.stats.ok++;
    const pct = Math.round(x.p * 100);
    const title = x.kind === 'launch' ? `${s.name}: ${ok ? 'Gelungener' : 'Holpriger'} Start für ${quote(x.name)} – ${ok ? sp.ok : sp.fail} (erwartet: ${pct} % Erfolgschance)`
      : x.kind === 'decision' ? (ok ? `${s.name} erhält ${sp.dec[0]} für ${quote(x.name)} (${sp.dec[2]})` : `${s.name}: ${sp.dec[2]} verweigert ${sp.dec[0]} für ${quote(x.name)}`)
        : ok ? `${s.name}: Erprobung ${quote(x.name)} (${sp.rnd}) übertrifft die Ziele` : `${s.name}: Rückschlag bei der Erprobung ${quote(x.name)} (${sp.rnd}) – die Entwicklung verzögert sich`;
    this.#hist({ id: x.id, symbol: x.symbol, kind: x.kind, name: x.name, ok, p: x.p, eff: ok ? x.up : -x.down, day: g.day, source: x.source, title });
    this.#news(s, { ...x, id: `${x.id}-r` }, title, ok ? 0.55 : -0.55, `${KIND_LABEL[x.kind]} ${quote(x.name)}: ${ok ? 'Erfolg' : 'Fehlschlag'}`);
    g.metaDirty = true;
    return ok;
  }

  #hist(e) {
    this.state.history.unshift({ ...e, ts: Date.now() });
    if (this.state.history.length > HIST_MAX) this.state.history.length = HIST_MAX;
  }

  #news(s, x, title, sentiment, short, opts = {}) {
    const g = this.g;
    const n = { id: `npcp-${x.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() };
    g.addNews(n, false);
    g.log('corporate', title, { symbol: s.symbol });
    g.corp?.note?.(s, title);
    g.chronicle?.add?.(s.symbol, { kind: 'product', title: short, text: title, data: { kind: x.kind, name: x.name, ...(opts.source === 'rss' ? { rss: true } : {}) } });
    // Mitteilung der Firma (firmpress.js): Ankündigung und Ergebnis ausführlich, Fehlschläge und Pannen ad hoc
    const pc = (v) => Math.round(v * 1000) / 10;
    const pr = x.id.endsWith('-r') ? (x.kind === 'launch' || x.kind === 'decision' || x.kind === 'rnd') && (sentiment > 0
      ? { kind: 'product_ok', level: 'pm', facts: { product: x.name, expChangePct: pc(x.up ?? 0) } }
      : { kind: 'product_fail', level: 'adhoc', facts: { product: x.name, expChangePct: -pc(x.down ?? 0) } })
      : x.announcedDay === g.day && x.day > g.day ? { kind: 'product_announce', level: 'pm', facts: { product: x.name, launchDays: x.day - g.day } }
        : x.kind === 'recall' ? { kind: 'recall', level: 'adhoc', facts: { product: x.name, expChangePct: pc(x.eff ?? 0) } }
          : x.kind === 'hit' ? { kind: 'product_ok', level: 'pm', facts: { product: x.name, expChangePct: pc(x.eff ?? 0) } }
            : x.kind === 'win' || x.kind === 'loss' ? { kind: 'other', level: x.kind === 'win' ? 'pm' : 'adhoc', facts: { headline: short, summary: title.replace(`${s.name}: `, ''), expChangePct: pc(x.eff ?? 0) } } : null;
    if (pr) g.firmPress?.release(s, { ...pr, newsId: n.id });
    g.metaDirty = true;
  }

  /** Für die Wertpapierseite: angekündigte Termine und letzte Ereignisse */
  view(symbol) {
    const g = this.g;
    const pend = this.pending.filter((x) => x.symbol === symbol).map((x) => ({ kind: x.kind, label: KIND_LABEL[x.kind], name: x.name, day: x.day, daysLeft: x.day - g.day, probability: x.p, up: x.up, down: x.down }));
    const recent = this.state.history.filter((h) => h.symbol === symbol).slice(0, 6).map((h) => ({ kind: h.kind, label: KIND_LABEL[h.kind], name: h.name, ok: !!h.ok, day: h.day, title: h.title, eff: h.eff }));
    return pend.length || recent.length ? { pending: pend, recent } : null;
  }

  /** Für das Firmenporträt: Produkte und Marken (Firmengeschichte), Termine, letzte Ereignisse */
  portraitView(symbol) {
    const st = this.g.story?.get?.(symbol);
    const v = this.view(symbol) ?? { pending: [], recent: [] };
    return { products: (st?.products ?? []).slice(0, 4), ...v };
  }

  /** Kalendereinträge (Termine sind öffentlich) */
  calendarItems(at) {
    const g = this.g;
    return this.pending.map((x) => {
      const s = g.stocks.get(x.symbol);
      return { ts: at(Math.max(0, x.day - g.day)), dayIn: x.day - g.day, kind: 'corporate', symbol: x.symbol,
        title: `${KIND_LABEL[x.kind]}: ${quote(x.name)} (${s?.name ?? x.symbol})`, detail: `Erfolgschance ${Math.round(x.p * 100)} % · bei Erfolg +${pct1(x.up)} %, sonst −${pct1(x.down)} % auf das Gewinnniveau` };
    });
  }

  adminView() { return { pending: this.pending, history: this.state.history.slice(0, 20), stats: this.state.stats }; }
  /** Diagnose: Zähler und laufende Termine */
  diag() { return { stats: this.state.stats, laufend: this.pending.length, arten: this.state.history.reduce((a, h) => ((a[h.kind] = (a[h.kind] ?? 0) + 1), a), {}) }; }
  sectorName(s) { return SECTORS[s.sector]?.name ?? s.sector; }
}

/** für Tests und die Hilfe: Branchen ohne Behördenentscheidung */
export const NO_DECISION = Object.keys(SECTOR_PRODUCTS).filter((k) => !SECTOR_PRODUCTS[k].dec);
