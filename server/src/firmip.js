// Spielerfirmen: Patente und Lizenzen (Paket 1). Aus einem erfolgreich eingeführten Produkt (firmdepth.launch) kann ein
// Patent entstehen – Name per Vorlage (KI über firmai.js), Branche, Laufzeit in Quartalen, Stärke 0,2–1.
//
// Nutzen (immer nur über Unternehmenszahlen, nie über den Kurs):
//  – selbst nutzen: Margenbonus als Gewinnniveau (IP.own × Stärke), solange das Patent läuft und der Firma gehört;
//  – lizenzieren (Angebot → Annahme wie Lieferverträge): der Lizenznehmer zahlt je Quartal eine Gebühr in Prozent seines
//    Quartalsgewinns (gedeckelt: höchstens firmIpFeeMax und höchstens 80 % seines Nutzens), bekommt dafür IP.licGain ×
//    Stärke aufs Gewinnniveau; der Inhaber bucht die Gebühr als Ertrag;
//  – verkaufen (Angebot → Annahme): Preis 75/100/125 % des fairen Werts (Restlaufzeit × Bonus × kleinerer
//    Quartalsgewinn), der Bonus wandert mit; nach einem Kauf zwei Quartale kein Weiterverkauf.
// Patentstreit: Wer ein laufendes Patent hält, kann eine Firma derselben Branche verklagen, die nach der Erteilung ein
// Produkt eingeführt hat und keine Lizenz hält (begründet). Die Beklagte wählt binnen IP.suit.offerDays Vergleich
// (Zahlung sofort) oder Gericht (Dauer 1–2 Quartale, Kosten für beide, Ausgang nach Patentstärke). Ein verlorener
// Prozess kann das Patent kosten. Wesentliche Urteile (Schadensersatz ab 25 % eines Quartalsgewinns) sind bei notierten
// Firmen Insiderinformation (firmgov) bis zur Ad-hoc-Meldung; die Einmalbelastung läuft über das Quartalsergebnis und wird
// nach dem Bericht wieder herausgerechnet (kein dauerhafter Niveausprung).
// Missbrauch: keine Lizenz, kein Verkauf und keine Klage zwischen Firmen mit gemeinsamen Inhabern (Gründergruppe), vom
// selben Anschluss (Befund multiaccount) oder zwischen Freunden/Clan; keine Unterlizenzen (nur der Inhaber lizenziert),
// Gebühr gedeckelt, Weiterverkauf gesperrt.
import * as C from './firmops.js';
import * as R from './firmrules.js';
import * as A from './firmai.js';
import { SECTORS } from './world.js';
import { clamp, cleanText, r2, uid } from './util.js';
import { offRender } from './offtext/index.js';   // Wortlaut ohne Modell (Gebiet D)

A.extend('patent', 'firmpatentname', 'firmAiPatent', 'Spielerfirmen: Patentnamen');

export const IP = {
  chance: { std: 0.45, tech: 0.6, pharma: 0.85 },   // Chance je eingeführtem Produkt (× firmIpChance)
  life: { std: 8, pharma: 12 },                    // Laufzeit in Quartalen
  own: 0.012,                                      // Margenbonus bei Eigennutzung (Gewinnniveau × Stärke)
  licGain: 0.03,                                   // Nutzen beim Lizenznehmer (Gewinnniveau × Stärke)
  fees: { niedrig: 0.3, mittel: 0.55, hoch: 0.8 }, // Gebühr je Quartal als Anteil am Nutzen des Lizenznehmers (höchstens feeShare)
  feeShare: 0.8,                                   // Gebühr höchstens 80 % des Nutzens beim Lizenznehmer
  licQ: [2, 4, 6],                                 // Laufzeit einer Lizenz in Quartalen
  priceK: [0.75, 1, 1.25],                         // Kaufpreis × fairer Wert
  fairK: 0.7,                                      // Abschlag im fairen Wert (Risiko, Zinsen)
  resaleQ: 2, maxLic: 3, maxPat: 6, offerDays: 3,
  suit: { dmg: 0.4, dmgCap: 0.6, cost: 0.06, settle: 0.8, invalid: 0.3, material: 0.25, days: 3 },
};
const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export const on = (F) => C.on(F) && F.cfg.firmIp !== false;

/** Zustand an der Firma (alte Spielstände ziehen nach, ohne Wirkung) */
export function ensure(pf) {
  pf.ip ??= { list: [], inLic: [], offers: [], suits: [], seen: [], hist: [], restore: [], n: 0 };
  const x = pf.ip;
  for (const k of ['list', 'inLic', 'offers', 'suits', 'seen', 'hist', 'restore']) if (!Array.isArray(x[k])) x[k] = [];
  // bestehende Produkte gelten als „gesehen“ (alte Stände bekommen nachträglich keine Patente)
  if (!x.init) { x.init = true; for (const p of pf.products ?? []) if (!x.seen.includes(p.id)) x.seen.push(p.id); }
  return x;
}

// ====================================================================== Namen
const HEAD = ['Verfahren', 'Vorrichtung', 'System', 'Anordnung'];
const CORE = {
  tech: ['zur verlustarmen Datenübertragung', 'für selbstlernende Sensornetze', 'zur Verschlüsselung kleiner Funkmodule', 'zur Kühlung dichter Rechenzentren', 'für fehlertolerante Speicherchips'],
  pharma: ['zur stabilen Lagerung eines Wirkstoffs', 'zur schonenden Herstellung von Impfstoffen', 'für eine verzögerte Wirkstofffreisetzung', 'zum Nachweis seltener Erreger'],
  health: ['zur Messung von Vitalwerten am Handgelenk', 'für sterile Einwegsysteme', 'zur Auswertung von Bildaufnahmen'],
  energy: ['zur Speicherung von Wärme im Erdreich', 'für verlustarme Hochspannungsleitungen', 'zur Steuerung kleiner Windanlagen'],
  utilities: ['zur Ortung von Leckagen im Netz', 'für intelligente Stromzähler', 'zur Aufbereitung von Grauwasser'],
  auto: ['für leichte Batteriegehäuse', 'zur Rückgewinnung von Bremsenergie', 'für vorausschauende Fahrwerke'],
  consumer: ['für wiederverschließbare Verpackungen', 'zur Frischhaltung von Lebensmitteln', 'für langlebige Haushaltsgeräte'],
  industry: ['zur Senkung des Energiebedarfs in der Fertigung', 'für verschleißarme Getriebe', 'zur Prüfung von Schweißnähten'],
  materials: ['für langlebige Verbundwerkstoffe', 'zur Rückgewinnung seltener Metalle', 'für lösemittelfreie Beschichtungen'],
  logistics: ['zur Steuerung von Lieferketten', 'für automatische Lagerregale', 'zur Bündelung kleiner Sendungen'],
  telecom: ['für störungsarme Funkzellen', 'zur Bündelung von Glasfaserleitungen', 'für sparsame Sendemasten'],
  media: ['zur Kompression bewegter Bilder', 'für lernende Programmvorschläge', 'zur Echtzeit-Untertitelung'],
  defense: ['für robuste Funkgeräte', 'zur Ortung kleiner Flugkörper'],
  realestate: ['für vorgefertigte Holzbauteile', 'zur Dämmung alter Fassaden'],
  banks: ['zur Prüfung von Zahlungsströmen', 'für sichere Anmeldeverfahren'],
};
/** Vorlage für einen Patentnamen (Branche, Zufall); nie echte Marken, Orte oder Personen */
export function patentName(sector, rnd = Math.random) {
  const list = CORE[sector] ?? CORE.industry;
  return `${HEAD[Math.floor(rnd() * HEAD.length)]} ${list[Math.floor(rnd() * list.length)]}`;
}
const nameTaken = (pf, n) => ensure(pf).list.some((x) => x.name.toLowerCase() === n.toLowerCase());

// ====================================================================== Regeln (rein, getestet)
/** Wert eines Patents für einen Erwerber (€): Restlaufzeit × Margenbonus × Quartalsgewinn × Abschlag */
export function fairValue(str, left, E) { return Math.max(0, IP.own * str * Math.max(0, left) * Math.max(0, E) * IP.fairK); }
/** höchste erlaubte Gebühr (Anteil am Quartalsgewinn des Lizenznehmers) */
export function feeCap(str, cfgMax = 3) { return Math.min(Math.max(0, cfgMax) / 100, IP.feeShare * IP.licGain * str); }
/** Gebühr einer Stufe (Anteil am Quartalsgewinn des Lizenznehmers), immer unter dem Deckel */
export function feeOf(str, lvl, cfgMax = 3) { return Math.round(Math.min(feeCap(str, cfgMax), (IP.fees[lvl] ?? 0) * IP.licGain * str) * 1e5) / 1e5; }
/** Chance der Klägerin vor Gericht (Patentstärke gegen eigene Patente der Beklagten in der Branche) */
export function winP(str, defStr = 0) { return clamp(0.2 + 0.6 * str - 0.25 * defStr, 0.15, 0.8); }
/** Schadensersatz bei gewonnenem Prozess (Anteil am Quartalsgewinn der Beklagten) */
export function damagesK(str) { return Math.min(IP.suit.dmgCap, IP.suit.dmg * str); }
/** Vergleichsbetrag (Anteil am Quartalsgewinn der Beklagten): erwarteter Schaden mit Abschlag für die Sicherheit */
export function settleK(str, defStr = 0) { return r2(winP(str, defStr) * damagesK(str) * IP.suit.settle * 1000) / 1000; }

// ====================================================================== Nähe zweier Firmen (Missbrauchsschutz, auch firmactivist.js)
/** gemeinsame Inhaber (Gründergruppe), gleicher Anschluss, Freunde/Clan der Gründer */
export function related(F, a, b) {
  const g = F.g;
  const ha = Object.keys(a?.holders ?? {}), hb = new Set(Object.keys(b?.holders ?? {}));
  const group = ha.some((x) => hb.has(x));
  let ip = false, near = false;
  for (const x of ha) for (const y of hb) {
    if (x === y) continue;
    if (g.sharedIp?.(x, y)) ip = true;
    const px = g.players.get(x), py = g.players.get(y);
    if (px && py && ((px.follows ?? []).includes(y) || (py.follows ?? []).includes(x))) near = true;
    const c = g.clubs?.clubOf?.(x);
    if (c && g.clubs.isMember(y, c.id)) near = true;
  }
  return { group, ip, near, any: group || ip || near };
}
function guard(F, pf, q, what) {
  const r = related(F, pf, q);
  if (r.ip) {
    F.g.findings?.([{ owner: pf.owner, kind: 'multiaccount', detail: `${what} ${pf.name} → ${q.name} vom selben Anschluss` }]);
    throw new Error(`Börsenaufsicht: ${what} zwischen Konten vom selben Anschluss ist nicht erlaubt`);
  }
  if (r.group) throw new Error(`${what} zwischen Firmen mit gemeinsamen Inhabern ist nicht erlaubt (keine Gewinnverschiebung)`);
  if (r.near) throw new Error(`Börsenaufsicht: ${what} zwischen Freunden und Clan-Mitgliedern ist nicht erlaubt (keine Vermögensverschiebung)`);
}

// ====================================================================== Entstehen und Auslaufen
const kindKey = (sector) => (sector === 'pharma' ? 'pharma' : sector === 'tech' ? 'tech' : 'std');
/** täglich je Firma: neue Produkte prüfen, Fristen (Angebote, Klagen) */
export function day(F, pf) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return;
  const x = ensure(pf);
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  for (const p of pf.products ?? []) {
    if (x.seen.includes(p.id)) continue;
    x.seen.push(p.id);
    if (x.seen.length > 30) x.seen.splice(0, x.seen.length - 30);
    if (p.jv || p.plan) continue;   // Joint Venture: geteiltes Produkt, kein eigenes Patent; Startprodukt: kein neues Produkt
    const ch = (IP.chance[kindKey(pf.sector)] ?? IP.chance.std) * clamp(Number(F.cfg.firmIpChance ?? 1), 0, 2);
    if (Math.random() < ch && x.list.length < IP.maxPat) grant(F, pf, s, p);
  }
  const g = F.g;
  // Angebote verfallen
  const before = x.offers.length;
  x.offers = x.offers.filter((o) => g.day - o.day <= IP.offerDays);
  if (x.offers.length !== before) F.touch();
  // Klagen: Frist der Beklagten (sonst Gericht), Urteile
  for (const c of [...x.suits]) {
    if (c.role !== 'beklagt') continue;
    if (c.status === 'frist' && g.day > c.due) court(F, pf, c, true);
    else if (c.status === 'gericht' && g.day >= c.verdict) verdict(F, pf, c);
  }
}
function grant(F, pf, s, prod) {
  const x = ensure(pf);
  const k = R.PROJ_SIZE[prod.size]?.k ?? 1;
  const str = r2(clamp(0.3 + Math.random() * 0.5 + 0.15 * (k - 1) + 2 * R.keyBonus(pf), 0.2, 1));
  // Titel aus der Offline-Textmaschine (je Versuch ein anderer Schlüssel), sonst Baustein; in der Firma eindeutig
  let name = null;
  for (let i = 0; i < 5 && (!name || nameTaken(pf, name)); i++) name = offRender(F.g, 'firmpatentname', { branche: pf.sector, produkt: prod.name }, { key: `pat|${pf.id}|${x.n + 1}|${i}` })?.text?.replace(/[.]+$/, '') ?? null;
  if (!name || nameTaken(pf, name)) name = patentName(pf.sector);
  for (let i = 0; i < 5 && nameTaken(pf, name); i++) name = patentName(pf.sector);
  const life = IP.life[R.kindOf(pf.sector)] ?? IP.life.std;
  const pat = { id: uid(3), no: ++x.n, name, by: 'vorlage', sector: pf.sector, prod: prod.id, prodName: prod.name, str, q0: pf.reports, end: pf.reports + life, life, day: F.g.day, use: 'eigen', applied: 0, lic: [], bought: null, sued: [] };
  x.list.push(pat);
  setOwn(F, pf, s, pat, true);
  F.logDecision(pf, { kind: 'ip', text: `Patent erteilt: ${name} (Stärke ${pctS(str)}, ${life} Quartale)` });
  F.tell(pf, `Patent erteilt: ${name}`, `Aus dem Produkt ${prod.name} entsteht ein Patent (Stärke ${pctS(str)}, Laufzeit ${life} Quartale). Selbst genutzt hebt es die Marge um etwa ${pctS(IP.own * str, 1)} des Gewinnniveaus. Unter „Geschäft → Produkte“, Abschnitt „Patente & Lizenzen“ kannst du es lizenzieren, verkaufen oder Nachahmer verklagen.`);
  if (pf.status === 'listed') F.g.chronicle?.add?.(pf.symbol, { kind: 'board', title: `Patent erteilt: ${name}` });
  askName(F, pf, pat);
  F.touch();
  return pat;
}
function askName(F, pf, pat) {
  const sec = SECTORS[pf.sector]?.name ?? pf.sector;
  A.ask(F, {
    key: 'patent', id: `pat|${pf.id}|${pat.id}`, noDigits: true, minLen: 12, maxLen: 90, maxTokens: 80, template: pat.name,
    off: { id: 'firmpatentname', data: { branche: pf.sector, produkt: pat.prodName } },   // Werkstatt: Titel ohne Schlusspunkt findet die Vorlage nicht
    system: 'Du formulierst den Titel eines Patents einer fiktiven Firma: sachlich, wie ein Patentamt, fünf bis zwölf Wörter, beginnend mit „Verfahren“, „Vorrichtung“, „System“ oder „Anordnung“. Keine Marken, keine Orte, keine Personen, keine Zahlen.',
    user: `Branche: ${sec}\nProdukt: ${pat.prodName}\nVorlage: ${pat.name}`,
    validate: (t, why) => (/^(Verfahren|Vorrichtung|System|Anordnung)\b/.test(t.trim()) ? t : why('Titel beginnt nicht wie ein Patent')),
  }, (t) => {
    const n = cleanText(t.replace(/\s+/g, ' ').replace(/[„"“”.]+$/g, '').trim(), 90);
    if (n.length >= 12 && !nameTaken(pf, n)) { pat.name = n; pat.by = 'ki'; }
  });
}
/** Margenbonus der Eigennutzung an- bzw. abschalten (Gewinnniveau) */
function setOwn(F, pf, s, pat, onOff) {
  if (!s?.fund) return;
  if (onOff && !pat.applied) {
    const k = r2(IP.own * pat.str * 1e4) / 1e4;
    C.mut(F, pf, s, () => C.level(s, k), 'patente');
    pat.applied = k;
  } else if (!onOff && pat.applied) {
    const k = pat.applied;
    C.mut(F, pf, s, () => C.level(s, 1 / (1 + k) - 1), 'patente');
    pat.applied = 0;
  }
}
const live = (pf, pat) => pat.end > pf.reports;

/** beim Quartalsbericht: Gebühren abrechnen, Lizenzen und Patente laufen aus, Urteilsbelastung herausrechnen */
export function quarter(F, pf, s) {
  if (!on(F)) return;
  const x = ensure(pf);
  // Einmalbelastung bzw. -ertrag eines Urteils steckte im Quartalsergebnis (Insider) – das Niveau nicht dauerhaft verschieben
  for (const r of x.restore.filter((y) => y.report < pf.reports)) C.mut(F, pf, s, () => C.level(s, 1 / (1 + r.x) - 1), 'patente');
  x.restore = x.restore.filter((y) => y.report >= pf.reports);
  // Lizenzen, die diese Firma nimmt: Gebühr zahlen
  for (const l of [...x.inLic]) {
    const own = F.get(l.from);
    const pat = own ? ensure(own).list.find((y) => y.id === l.pat) : null;
    const E = C.qE(s);
    const fee = Math.round(l.fee * E);
    if (fee > 0 && own && own.status !== 'closed') {
      C.mut(F, pf, s, () => C.book(F, pf, s, -fee), 'patente');
      const os = F.stockOf(own);
      if (os?.fund) C.mut(F, own, os, () => C.book(F, own, os, fee), 'patente');
      l.paid = (l.paid ?? 0) + fee;
      if (pat) { const ll = pat.lic.find((y) => y.id === l.id); if (ll) ll.paid = (ll.paid ?? 0) + fee; }
      pf.ipNet = r2((pf.ipNet ?? 0) - fee / pf.scale);
      own.ipNet = r2((own.ipNet ?? 0) + fee / own.scale);
    }
    l.left--;
    if (l.left <= 0 || !pat || !own || own.status === 'closed' || !live(own, pat)) endLicense(F, pf, l, !pat || !own ? 'Patent nicht mehr vorhanden' : !live(own, pat) ? 'Patent ausgelaufen' : 'Laufzeit erfüllt');
  }
  // eigene Patente laufen aus
  for (const pat of [...x.list]) {
    if (live(pf, pat)) continue;
    setOwn(F, pf, s, pat, false);
    x.list = x.list.filter((y) => y !== pat);
    x.hist = [{ name: pat.name, day: F.g.day, how: 'ausgelaufen' }, ...x.hist].slice(0, 10);
    F.tell(pf, `Patent ausgelaufen: ${pat.name}`, 'Der Schutz ist abgelaufen; der Margenbonus entfällt. Wettbewerber dürfen die Technik jetzt frei nutzen.');
  }
}
function endLicense(F, pf, l, why) {
  const x = ensure(pf);
  x.inLic = x.inLic.filter((y) => y !== l);
  const s = F.stockOf(pf);
  if (s?.fund && l.applied && pf.status !== 'closed') C.mut(F, pf, s, () => C.level(s, 1 / (1 + l.applied) - 1), 'patente');
  const own = F.get(l.from);
  const pat = own ? ensure(own).list.find((y) => y.id === l.pat) : null;
  if (pat) pat.lic = pat.lic.filter((y) => y.id !== l.id);
  F.tell(pf, `Lizenz beendet: ${l.name}`, `${why}. Der Lizenznutzen entfällt.`);
  if (own && own.status !== 'closed') F.tell(own, `Lizenz an ${pf.name} beendet`, `${l.name}: ${why}.`);
}

// ====================================================================== Aktionen des Gründers
function founderOnly(F, p) {
  const pf = F.founderFirm(p);
  if (!on(F)) throw new Error('Patente sind derzeit abgeschaltet');
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error(pf.status === 'ipo' ? 'Während der Zeichnungsfrist ruht der Betrieb' : 'Die Firma ist beendet');
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  ensure(pf);
  return { pf, s };
}
function firmTo(F, pf, to) {
  const t = String(to ?? '').trim().toLowerCase();
  const q = F.active().find((x) => x.symbol.toLowerCase() === t || x.id === to || x.name.toLowerCase() === t);
  if (!q || q === pf || q.status === 'ipo' || q.status === 'closed') throw new Error('Unbekannte Spielerfirma');
  ensure(q);
  return q;
}
/**
 * o.op: license (Angebot: id, to, fee, quarters) | sell (Angebot: id, to, k) | accept | decline (Angebot: offer) |
 *       sue (id, to) | settle | court (Klage: suit) | lic-end (Lizenz kündigen: lic)
 */
export function act(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p);
  const g = F.g, x = pf.ip, op = String(o.op ?? '');
  if (op === 'license' || op === 'sell') {
    const pat = x.list.find((y) => y.id === String(o.id ?? ''));
    if (!pat) throw new Error('Unbekanntes Patent');
    if (!live(pf, pat)) throw new Error('Das Patent ist ausgelaufen');
    const q = firmTo(F, pf, o.to);
    guard(F, pf, q, op === 'license' ? 'Lizenz' : 'Patentverkauf');
    if (q.ip.offers.some((y) => y.pat === pat.id)) throw new Error('Dieser Firma liegt schon ein Angebot zu dem Patent vor');
    if (op === 'license') {
      if (pat.lic.length >= IP.maxLic) throw new Error(`Höchstens ${IP.maxLic} Lizenzen je Patent`);
      if (pat.lic.some((y) => y.to === q.id) || q.ip.inLic.some((y) => y.pat === pat.id)) throw new Error('Die Firma hat schon eine Lizenz');
      const lvl = String(o.fee ?? '');
      if (!IP.fees[lvl]) throw new Error('Gebühr wählen: niedrig, mittel oder hoch (Anteil am Nutzen des Lizenznehmers)');
      const fee = feeOf(pat.str, lvl, F.cfg.firmIpFeeMax ?? 3);
      if (!(fee > 0)) throw new Error(`Lizenzgebühren sind derzeit auf ${int(F.cfg.firmIpFeeMax ?? 3)} % gedeckelt – keine Lizenz möglich`);
      const quarters = Number(o.quarters ?? 4);
      if (!IP.licQ.includes(quarters)) throw new Error('Laufzeit 2, 4 oder 6 Quartale');
      if (quarters > pat.end - pf.reports) throw new Error('Die Lizenz darf nicht länger laufen als das Patent');
      q.ip.offers.push({ id: uid(3), kind: 'license', from: pf.id, fromName: pf.name, pat: pat.id, name: pat.name, str: pat.str, fee, lvl, quarters, day: g.day });
      F.tell(q, `Lizenzangebot von ${pf.name}`, `Patent „${pat.name}“ (Stärke ${pctS(pat.str)}): ${pctS(fee)} eures Quartalsgewinns je Quartal für ${quarters} Quartale. Nutzen etwa ${pctS(IP.licGain * pat.str, 1)} Gewinnniveau. Annehmen unter „Geschäft → Produkte“, Abschnitt „Patente & Lizenzen“ (${IP.offerDays} Handelstage).`);
      F.logDecision(pf, { kind: 'ip', text: `Lizenz für ${pat.name} an ${q.name} angeboten (${pctS(fee)} je Quartal, ${quarters} Quartale)` });
    } else {
      if (pat.lic.length) throw new Error('Ein lizenziertes Patent lässt sich erst nach Ende der Lizenzen verkaufen');
      if (pat.bought != null && pf.reports - pat.bought < IP.resaleQ) throw new Error(`Ein gekauftes Patent erst nach ${IP.resaleQ} Quartalen weiterverkaufen`);
      if (pat.suit) throw new Error('Während eines Patentstreits ist kein Verkauf möglich');
      const k = Number(o.k ?? 1);
      if (!IP.priceK.includes(k)) throw new Error('Preis 75, 100 oder 125 % des fairen Werts');
      const qs = F.stockOf(q);
      const price = Math.round(k * fairValue(pat.str, pat.end - pf.reports, Math.min(C.qE(s), C.qE(qs))));
      if (!(price > 0)) throw new Error('Das Patent hat keinen Wert mehr');
      q.ip.offers.push({ id: uid(3), kind: 'sell', from: pf.id, fromName: pf.name, pat: pat.id, name: pat.name, str: pat.str, left: pat.end - pf.reports, price, k, day: g.day });
      F.tell(q, `Patent zu kaufen: ${pat.name}`, `${pf.name} bietet das Patent für ${mio(price)} an (Stärke ${pctS(pat.str)}, noch ${pat.end - pf.reports} Quartale). Annehmen unter „Geschäft → Produkte“, Abschnitt „Patente & Lizenzen“ (${IP.offerDays} Handelstage).`);
      F.logDecision(pf, { kind: 'ip', text: `Patent ${pat.name} an ${q.name} angeboten (${mio(price)})` });
    }
  } else if (op === 'accept' || op === 'decline') {
    const off = x.offers.find((y) => y.id === String(o.offer ?? o.id ?? ''));
    if (!off) throw new Error('Unbekanntes Angebot');
    x.offers = x.offers.filter((y) => y !== off);
    const own = F.get(off.from);
    const pat = own ? ensure(own).list.find((y) => y.id === off.pat) : null;
    if (op === 'decline' || !own || own.status === 'closed' || !pat || !live(own, pat)) {
      if (own && own.status !== 'closed') F.tell(own, 'Patentangebot abgelehnt', `${pf.name} hat „${off.name}“ abgelehnt.`);
      F.touch();
      return F.view(p);
    }
    guard(F, own, pf, off.kind === 'license' ? 'Lizenz' : 'Patentverkauf');
    const os = F.stockOf(own);
    if (off.kind === 'license') {
      if (pat.lic.length >= IP.maxLic) throw new Error('Das Patent hat keine freie Lizenz mehr');
      const gain = r2(IP.licGain * pat.str * 1e4) / 1e4;
      const lid = uid(3);
      C.mut(F, pf, s, () => C.level(s, gain), 'patente');
      x.inLic.push({ id: lid, from: own.id, fromName: own.name, pat: pat.id, name: pat.name, fee: off.fee, left: off.quarters, applied: gain, day: g.day, paid: 0 });
      pat.lic.push({ id: lid, to: pf.id, toName: pf.name, fee: off.fee, left: off.quarters, day: g.day, paid: 0 });
      news(F, own, `${own.name} lizenziert das Patent „${pat.name}“ an ${pf.name}`);
      F.tell(own, `Lizenz angenommen: ${pf.name}`, `${pf.name} zahlt ${pctS(off.fee)} ihres Quartalsgewinns je Quartal für ${off.quarters} Quartale.`);
      F.logDecision(pf, { kind: 'ip', text: `Lizenz für ${pat.name} von ${own.name} genommen (${pctS(off.fee)} je Quartal)` });
    } else {
      const price = off.price;
      if (pat.lic.length || pat.suit) throw new Error('Das Patent ist nicht mehr frei verkäuflich');
      if (x.list.length >= IP.maxPat) throw new Error(`Höchstens ${IP.maxPat} Patente je Firma`);
      C.mut(F, pf, s, () => C.book(F, pf, s, -price), 'patente');
      if (os?.fund) C.mut(F, own, os, () => C.book(F, own, os, price), 'patente');
      setOwn(F, own, os, pat, false);
      own.ip.list = own.ip.list.filter((y) => y !== pat);
      own.ip.hist = [{ name: pat.name, day: g.day, how: `verkauft an ${pf.name}` }, ...own.ip.hist].slice(0, 10);
      const np = { ...pat, id: uid(3), no: ++x.n, end: pf.reports + (pat.end - own.reports), q0: pf.reports, applied: 0, lic: [], bought: pf.reports, sued: [], from: own.name };
      x.list.push(np);
      setOwn(F, pf, s, np, true);
      const fair = fairValue(pat.str, pat.end - own.reports, Math.min(C.qE(s), C.qE(os)));
      pf.ipNet = r2((pf.ipNet ?? 0) - price / pf.scale); own.ipNet = r2((own.ipNet ?? 0) + price / own.scale);
      pf.ipPrem = r2((pf.ipPrem ?? 0) + (price - fair) / pf.scale);
      news(F, own, `${own.name} verkauft das Patent „${pat.name}“ an ${pf.name} (${mio(price)})`);
      F.tell(own, `Patent verkauft: ${pat.name}`, `${pf.name} zahlt ${mio(price)}.`);
      F.logDecision(pf, { kind: 'ip', text: `Patent ${pat.name} von ${own.name} gekauft (${mio(price)})` });
    }
  } else if (op === 'sue') {
    const pat = x.list.find((y) => y.id === String(o.id ?? ''));
    if (!pat || !live(pf, pat)) throw new Error('Unbekanntes oder ausgelaufenes Patent');
    if (F.cfg.firmIpSuits === false) throw new Error('Patentklagen sind derzeit abgeschaltet');
    if (pat.suit) throw new Error('Mit diesem Patent läuft schon ein Streit');
    const q = firmTo(F, pf, o.to);
    const why = suitWhy(F, pf, pat, q);
    if (why) throw new Error(why);
    guard(F, pf, q, 'Patentklage');
    fileSuit(F, pf, s, pat, q);
  } else if (op === 'settle' || op === 'court') {
    const c = x.suits.find((y) => y.id === String(o.suit ?? o.id ?? '') && y.role === 'beklagt');
    if (!c || c.status !== 'frist') throw new Error('Keine offene Klage');
    if (op === 'settle') settle(F, pf, c); else court(F, pf, c, false);
  } else if (op === 'lic-end') {
    const l = x.inLic.find((y) => y.id === String(o.lic ?? o.id ?? ''));
    if (!l) throw new Error('Unbekannte Lizenz');
    endLicense(F, pf, l, 'vom Lizenznehmer gekündigt');
  } else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
const int = (x) => Math.round(Number(x) || 0).toLocaleString('de-DE');
function news(F, pf, title, sentiment = 0) {
  const g = F.g, listed = pf.status === 'listed';
  g.addNews({ id: `firmip-${pf.id}-${uid(3)}`, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [pf.sector], ...(listed ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now() }, false);
}

// ====================================================================== Patentstreit
/** Warum eine Klage nicht begründet ist (leer = begründet) */
export function suitWhy(F, pf, pat, q) {
  if (q.sector !== pat.sector) return 'Klagen nur gegen Firmen derselben Branche (das Patent schützt eine Technik dieser Branche)';
  if (q.ip?.inLic?.some((l) => l.pat === pat.id)) return 'Die Firma hat eine Lizenz für dieses Patent';
  if (pat.sued?.includes(q.id)) return 'Wegen dieses Patents wurde die Firma schon verklagt';
  if ((q.ip?.suits ?? []).some((c) => c.role === 'beklagt' && c.status !== 'erledigt')) return 'Gegen die Firma läuft schon ein Patentstreit';
  const copy = (q.products ?? []).some((y) => Number.isFinite(y.day) && y.day >= pat.day && !y.jv);
  if (!copy) return 'Unbegründet: Die Firma hat seit der Erteilung kein ähnliches Produkt eingeführt';
  return '';
}
const defStrOf = (q, sector) => Math.max(0, ...ensure(q).list.filter((y) => y.sector === sector && live(q, y)).map((y) => y.str));
function fileSuit(F, pf, s, pat, q) {
  const g = F.g;
  const qs = F.stockOf(q);
  const E = C.qE(qs);
  const dStr = defStrOf(q, pat.sector);
  const c = { id: uid(3), pat: pat.id, name: pat.name, str: pat.str, from: pf.id, fromName: pf.name, to: q.id, toName: q.name, day: g.day, due: g.day + IP.suit.days, status: 'frist', p: winP(pat.str, dStr), dmgK: damagesK(pat.str), setK: settleK(pat.str, dStr), E0: Math.round(E) };
  pat.suit = c.id;
  pat.sued.push(q.id);
  ensure(q).suits.push({ ...c, role: 'beklagt' });
  pf.ip.suits.push({ ...c, role: 'klaeger' });
  F.logDecision(pf, { kind: 'ip', text: `Patentklage gegen ${q.name} wegen „${pat.name}“` });
  F.tell(q, `Patentklage von ${pf.name}`, `${pf.name} wirft euch vor, das Patent „${pat.name}“ zu verletzen. Vergleich: ${mio(c.setK * E)} sofort. Gericht: 1–2 Quartale, Kosten je Quartal etwa ${mio(IP.suit.cost * E)}, Chance der Klägerin etwa ${pctS(c.p)}, Schadensersatz dann etwa ${mio(c.dmgK * E)}. Entscheiden bis Handelstag ${c.due} – sonst geht es vor Gericht.`);
  news(F, q, `Patentstreit: ${pf.name} verklagt ${q.name} wegen „${pat.name}“`, -0.05);
  F.adminNote(`Patentklage ${pf.name} → ${q.name} (${pat.name})`, pf.id);
}
const pair = (F, c) => {
  const a = F.get(c.from), b = F.get(c.to);
  return { a, b, ca: a ? ensure(a).suits.find((y) => y.id === c.id && y.role === 'klaeger') : null, cb: b ? ensure(b).suits.find((y) => y.id === c.id && y.role === 'beklagt') : null };
};
function closeSuit(F, c, how) {
  const { a, b, ca, cb } = pair(F, c);
  for (const [q, y] of [[a, ca], [b, cb]]) {
    if (!q || !y) continue;
    y.status = 'erledigt'; y.how = how; y.endDay = F.g.day;
    q.ip.suits = q.ip.suits.filter((z) => z.status !== 'erledigt' || F.g.day - (z.endDay ?? 0) < 40).slice(-6);
    q.ip.hist = [{ name: c.name, day: F.g.day, how: `Patentstreit ${a?.name ?? c.fromName} gegen ${b?.name ?? c.toName}: ${how}` }, ...q.ip.hist].slice(0, 10);
  }
  const pat = a ? ensure(a).list.find((y) => y.id === c.pat) : null;
  if (pat) pat.suit = null;
}
/** Vergleich: die Beklagte zahlt sofort */
function settle(F, pf, c) {
  const { a } = pair(F, c);
  const s = F.stockOf(pf), as = a ? F.stockOf(a) : null;
  const amt = Math.round(c.setK * C.qE(s));
  if (amt > 0) {
    C.mut(F, pf, s, () => C.book(F, pf, s, -amt), 'patente');
    if (as?.fund && a.status !== 'closed') C.mut(F, a, as, () => C.book(F, a, as, amt), 'patente');
    pf.ipNet = r2((pf.ipNet ?? 0) - amt / pf.scale);
    if (a) a.ipNet = r2((a.ipNet ?? 0) + amt / a.scale);
  }
  closeSuit(F, c, `Vergleich (${mio(amt)})`);
  news(F, pf, `Patentstreit beigelegt: ${pf.name} zahlt ${c.fromName} ${mio(amt)} im Vergleich`);
  if (a) F.tell(a, `Vergleich im Patentstreit mit ${pf.name}`, `${pf.name} zahlt ${mio(amt)}.`);
  F.logDecision(pf, { kind: 'ip', text: `Patentstreit mit ${c.fromName}: Vergleich über ${mio(amt)}` });
}
/** vor Gericht (auch nach verpasster Frist): Dauer 1–2 Quartale, Kosten je Quartal für beide Seiten sofort */
function court(F, pf, c, auto) {
  const g = F.g;
  const qd = Math.max(3, F.cfg.quarterDays ?? 21);
  const dur = Math.random() < 0.5 ? 1 : 2;
  const { a, ca } = pair(F, c);
  c.status = 'gericht'; c.verdict = g.day + dur * qd; c.dur = dur;
  if (ca) { ca.status = 'gericht'; ca.verdict = c.verdict; ca.dur = dur; }
  for (const q of [pf, a]) {
    if (!q || q.status === 'closed') continue;
    const qs = F.stockOf(q);
    if (!qs?.fund) continue;
    const cost = Math.round(IP.suit.cost * dur * C.qE(qs));
    C.mut(F, q, qs, () => C.book(F, q, qs, -cost), 'patente');
    q.ipLaw = r2((q.ipLaw ?? 0) + cost / q.scale);
  }
  news(F, pf, `Patentstreit ${c.fromName} gegen ${pf.name} geht vor Gericht – Urteil in etwa ${dur === 1 ? 'einem Quartal' : 'zwei Quartalen'}`, -0.05);
  if (a) F.tell(a, `Patentstreit mit ${pf.name} vor Gericht`, `${auto ? 'Die Frist ist verstrichen. ' : ''}Urteil um Handelstag ${c.verdict}. Prozesskosten sind gebucht.`);
  F.tell(pf, `Patentstreit vor Gericht`, `${auto ? 'Die Frist ist verstrichen – ' : ''}Urteil um Handelstag ${c.verdict}. Prozesskosten sind gebucht.`);
  F.logDecision(pf, { kind: 'ip', text: `Patentstreit mit ${c.fromName}: ${auto ? 'Frist verstrichen, ' : ''}vor Gericht (${dur} Quartal${dur === 1 ? '' : 'e'})` });
}
/** Urteil: Schadensersatz (wesentlich bei notierten Firmen als Insiderinformation), verlorenes Patent ggf. nichtig */
function verdict(F, pf, c) {
  const { a } = pair(F, c);
  const s = F.stockOf(pf), as = a ? F.stockOf(a) : null;
  const won = Math.random() < c.p;
  if (won) {
    const E = C.qE(s);
    const amt = Math.round(c.dmgK * E);
    shift(F, pf, s, -amt, `Patentstreit mit ${c.fromName} verloren: Schadensersatz ${mio(amt)}`, 'auftragsverlust');
    if (a && as?.fund && a.status !== 'closed') shift(F, a, as, amt, `Patentstreit gegen ${pf.name} gewonnen: Schadensersatz ${mio(amt)}`, 'grossauftrag');
    pf.ipNet = r2((pf.ipNet ?? 0) - amt / pf.scale);
    if (a) { a.ipNet = r2((a.ipNet ?? 0) + amt / a.scale); a.ipWins = (a.ipWins ?? 0) + 1; }
    closeSuit(F, c, `Klage gewonnen (${mio(amt)} Schadensersatz)`);
    if (a) F.tell(a, `Urteil: Patentstreit gewonnen`, `${pf.name} muss ${mio(amt)} Schadensersatz zahlen.`);
    F.tell(pf, `Urteil: Patentstreit verloren`, `Schadensersatz ${mio(amt)} an ${c.fromName}.${pf.status === 'listed' && amt >= IP.suit.material * E ? ' Das ist wesentlich: bis zur Ad-hoc-Meldung sind Eigengeschäfte gesperrt.' : ''}`);
  } else {
    let lost = false;
    const pat = a ? ensure(a).list.find((y) => y.id === c.pat) : null;
    if (pat && Math.random() < IP.suit.invalid) {
      lost = true;
      if (as?.fund) setOwn(F, a, as, pat, false);
      for (const l of [...pat.lic]) { const q = F.get(l.to); const ll = q ? ensure(q).inLic.find((y) => y.id === l.id) : null; if (ll) endLicense(F, q, ll, 'Patent für nichtig erklärt'); }
      a.ip.list = a.ip.list.filter((y) => y !== pat);
    } else if (pat) pat.str = r2(Math.max(0.2, pat.str * 0.8));
    closeSuit(F, c, lost ? 'Klage abgewiesen, Patent für nichtig erklärt' : 'Klage abgewiesen');
    if (a) F.tell(a, 'Urteil: Patentklage abgewiesen', lost ? 'Das Gericht erklärt das Patent für nichtig – der Margenbonus entfällt.' : 'Das Patent bleibt, gilt aber als schwächer.');
    F.tell(pf, 'Urteil: Patentklage abgewiesen', 'Kein Schadensersatz.');
  }
  news(F, pf, `Urteil im Patentstreit ${c.fromName} gegen ${pf.name}: ${won ? 'Klage erfolgreich' : 'Klage abgewiesen'}`, won ? -0.1 : 0.05);
}
/**
 * Einmalige Zahlung aus einem Urteil: Startup direkt in der Kasse; notiert über das Quartalsergebnis als
 * Insiderinformation (Ad-hoc-Pflicht ab IP.suit.material), nach dem Bericht wird das Niveau zurückgerechnet.
 */
function shift(F, pf, s, amt, text, kind) {
  const E = C.qE(s);
  if (pf.status !== 'listed' || F.cfg.firmInsideEvents === false || !(E > 0) || !(s.fund.nextEarningsDay - F.g.day > 3)) { C.mut(F, pf, s, () => C.book(F, pf, s, amt), 'patente'); return; }
  const x = clamp(amt / E, -0.6, 0.6);
  const f = s.fund;
  if (Math.abs(x) < IP.suit.material) { C.mut(F, pf, s, () => C.book(F, pf, s, amt), 'patente'); return; }
  f.gbias = (1 + (f.gbias ?? 0)) / (1 + x) - 1;          // nur die Wahrheit ändert sich, der Konsens erst mit der Meldung
  pf.inside = [...(pf.inside ?? []), { id: uid(3), day: F.g.day, report: pf.reports, kind, x: r2(x * 1000) / 1000, text, src: 'patent', published: false }].slice(-6);
  ensure(pf).restore.push({ report: pf.reports, x });
}

// ====================================================================== Ansichten
const patView = (pf, pat, own = true) => ({
  id: pat.id, no: pat.no, name: pat.name, by: pat.by, sector: pat.sector, prodName: pat.prodName, str: pat.str, left: Math.max(0, pat.end - pf.reports), life: pat.life, day: pat.day,
  bonus: pat.applied, suit: !!pat.suit, from: pat.from ?? null,
  ...(own ? { lic: pat.lic.map((l) => ({ toName: l.toName, fee: l.fee, left: l.left, paid: l.paid ?? 0 })), feeCap: null } : { lic: pat.lic.length }),
});
export function view(F, pf, p) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return null;
  const x = ensure(pf);
  const s = F.stockOf(pf);
  const E = C.qE(s);
  const feeMax = F.cfg.firmIpFeeMax ?? 3;
  // mögliche Partner (für Lizenz, Verkauf, Klage): andere aktive Spielerfirmen ohne Nähe
  const firms = F.active().filter((q) => q !== pf && q.status !== 'ipo').map((q) => ({ id: q.id, symbol: q.symbol, name: q.name, sector: q.sector, rel: related(F, pf, q).any }));
  return {
    on: true, E: Math.round(E), feeMax, fees: Object.keys(IP.fees), licQ: IP.licQ, priceK: IP.priceK, maxPat: IP.maxPat, own: IP.own, licGain: IP.licGain,
    list: x.list.map((pat) => ({
      ...patView(pf, pat), feeCap: feeCap(pat.str, feeMax), feeLv: Object.fromEntries(Object.keys(IP.fees).map((k) => [k, feeOf(pat.str, k, feeMax)])), fair: Math.round(fairValue(pat.str, pat.end - pf.reports, E)),
      sueTo: firms.filter((q) => !q.rel && !suitWhy(F, pf, pat, F.get(q.id))).map((q) => ({ symbol: q.symbol, name: q.name, p: winP(pat.str, defStrOf(F.get(q.id), pat.sector)) })),
    })),
    inLic: x.inLic.map((l) => ({ id: l.id, fromName: l.fromName, name: l.name, fee: l.fee, left: l.left, gain: l.applied, paid: l.paid ?? 0 })),
    offers: x.offers.map((o) => ({ id: o.id, kind: o.kind, fromName: o.fromName, name: o.name, str: o.str, fee: o.fee ?? null, quarters: o.quarters ?? null, price: o.price ?? null, left: o.left ?? null, gain: o.kind === 'license' ? IP.licGain * o.str : IP.own * o.str, until: o.day + IP.offerDays })),
    suits: x.suits.map((c) => ({ id: c.id, role: c.role, name: c.name, other: c.role === 'klaeger' ? c.toName : c.fromName, status: c.status, due: c.due, verdict: c.verdict ?? null, p: c.p, settle: Math.round(c.setK * E), dmg: Math.round(c.dmgK * (c.role === 'beklagt' ? E : c.E0)), cost: Math.round(IP.suit.cost * E), how: c.how ?? null })),
    hist: x.hist.slice(0, 6),
    partners: firms.filter((q) => !q.rel).map(({ rel, ...q }) => q),
  };
}
export function publicView(F, pf) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return null;
  const x = ensure(pf);
  if (!x.list.length && !x.suits.length && !x.inLic.length) return null;
  return {
    list: x.list.map((pat) => ({ name: pat.name, str: pat.str, left: Math.max(0, pat.end - pf.reports), lic: pat.lic.length, suit: !!pat.suit })),
    inLic: x.inLic.map((l) => ({ name: l.name, fromName: l.fromName })),
    suits: x.suits.filter((c) => c.status !== 'erledigt' || F.g.day - (c.endDay ?? 0) < 30).map((c) => ({ role: c.role, name: c.name, other: c.role === 'klaeger' ? c.toName : c.fromName, status: c.status, how: c.how ?? null })),
  };
}

// ====================================================================== Rivalen und Simulation
/** Rivalen/Strategien: Angebote prüfen, ggf. klagen, lizenzieren; Klagen beantworten */
export function bot(F, pf, p, strat, tryDo) {
  if (!on(F) || pf.status === 'ipo' || pf.status === 'closed') return;
  const x = ensure(pf);
  for (const o of [...x.offers]) {
    // Lizenz: lohnt, wenn Nutzen über der Gebühr; Kauf: bis zum fairen Wert
    const good = o.kind === 'license' ? o.lvl !== 'hoch' || Math.random() < 0.5 : o.k <= 1;
    tryDo('ip-offer', () => act(F, p, { op: good ? 'accept' : 'decline', offer: o.id }));
  }
  for (const c of x.suits.filter((y) => y.role === 'beklagt' && y.status === 'frist')) {
    // Vergleich, wenn die Klägerin gute Chancen hat (Erwartungswert vor Gericht plus Kosten höher)
    const courtCost = c.p * c.dmgK + IP.suit.cost * 1.5;
    tryDo('ip-suit', () => act(F, p, { op: courtCost > c.setK ? 'settle' : 'court', suit: c.id }));
  }
  const klaeger = strat === 'patentklaeger';
  const v = (() => { try { return view(F, pf, p); } catch { return null; } })();
  if (!v) return;
  for (const pat of v.list) {
    // klagen nur mit starken Patenten (patentklaeger: mit jedem, sobald begründet)
    const t = pat.sueTo.find((y) => (klaeger ? y.p >= 0.3 : y.p >= 0.6));
    if (t && !pat.suit && (klaeger || F.g.day % 7 === 0)) { tryDo('ip-sue', () => act(F, p, { op: 'sue', id: pat.id, to: t.symbol })); break; }
  }
  // Lizenzangebot an eine Firma derselben Branche (fair: halbe Höchstgebühr; patentklaeger: Höchstgebühr)
  if (F.g.day % 5 === 0) {
    for (const pat of v.list) {
      if (pat.lic.length >= IP.maxLic || pat.left < 3) continue;
      const q = v.partners.find((y) => y.sector === pat.sector && !ensure(F.get(y.id)).inLic.some((l) => l.pat === pat.id) && !ensure(F.get(y.id)).offers.some((o) => o.from === pf.id));
      if (!q) continue;
      const fee = klaeger ? 'hoch' : 'mittel';
      tryDo('ip-license', () => act(F, p, { op: 'license', id: pat.id, to: q.symbol, fee, quarters: Math.min(4, pat.left - 1 >= 4 ? 4 : 2) }));
      break;
    }
  }
}

// ====================================================================== Sonstiges
export function shiftDays(pf, d) {
  const x = pf.ip;
  if (!x) return;
  for (const p of x.list ?? []) if (Number.isFinite(p.day)) p.day += d;
  for (const o of x.offers ?? []) if (Number.isFinite(o.day)) o.day += d;
  for (const l of x.inLic ?? []) if (Number.isFinite(l.day)) l.day += d;
  for (const c of x.suits ?? []) for (const k of ['day', 'due', 'verdict', 'endDay']) if (Number.isFinite(c[k])) c[k] += d;
  for (const h of x.hist ?? []) if (Number.isFinite(h.day)) h.day += d;
}
/** Firma endet: Lizenzen anderer laufen aus, offene Klagen erledigen sich */
export function onClose(F, pf) {
  const x = pf.ip;
  if (!x) return;
  for (const pat of x.list) for (const l of [...pat.lic]) { const q = F.get(l.to); const ll = q ? ensure(q).inLic.find((y) => y.id === l.id) : null; if (ll && q.status !== 'closed') endLicense(F, q, ll, `${pf.name} besteht nicht mehr`); }
  for (const l of [...x.inLic]) endLicense(F, pf, l, `${pf.name} besteht nicht mehr`);   // Lizenz-Platz beim Inhaber frei
  for (const c of x.suits.filter((y) => y.status !== 'erledigt')) closeSuit(F, c, 'erledigt (Firma beendet)');
  for (const q of F.active()) if (q.ip) q.ip.offers = q.ip.offers.filter((o) => o.from !== pf.id);
  x.offers = [];
}
export function adminRow(pf) {
  const x = pf.ip;
  return x ? { patents: x.list.length, licOut: x.list.reduce((a, p) => a + p.lic.length, 0), licIn: x.inLic.length, suits: x.suits.filter((c) => c.status !== 'erledigt').length, net: pf.ipNet ?? 0 } : null;
}
