// Stufe 3: Köpfe der Figuren in den Szenen (Passanten, Protest, Publikum, Händler, Rednerinnen). Eigenständig (nur
// Farbrechnung), damit kit.js und figur.js denselben Kopf zeichnen, ohne sich gegenseitig zu laden. Frisur, Haarfarbe,
// Bart und Hautton kommen deterministisch aus einem Schlüssel (Lage und Farben der Figur), ohne die Zufallsfolge der
// Szene zu verschieben.
// Kopfform wie beim Menschen: Schädel ein Oval (Breite 0,8 der Höhe), Wangenknochen, Kieferwinkel und Kinn; der Kopf
// ist 1/7,5 der Körpergröße. Von vorn ab etwa 3,5 px Kopfradius Augen; ab 6 px ein schattiertes Gesicht wie im Foto:
// Augenhöhlen, Brauen, Nasenrücken mit Schattenseite und Glanz auf der Spitze, Lippen, Kinn, Schattenseite des
// Gesichts; ab 11 px Augenweiß mit Iris und Lid, Wangen, Nasenflügel. Haar mit Volumen (Schatten unten, Glanzband) und
// Strähnenlicht.
// Wiederverwendung: Gesicht, Haar und Bart sind Vorlagen in den defs (Maß: Kopfradius 10, Mitte 0 0), farblos
// gezeichnet – die Haut- bzw. Haarfarbe erbt die Vorlage vom <use> (fill), Schatten und Licht sind Schwarz/Weiß mit
// Deckkraft. Jeder Kopf kostet so nur zwei bis drei <use>; eine Vorlage entsteht einmal je Bild und Ansicht
// (Lichtseite, Drehung, Detailstufe, Frisur). Ohne o.def (alte Aufrufer) steht dieselbe Vorlage in einer Gruppe.
// Die Gesichter sind erfunden und neutral (keine echten Personen).
import { mix, darken } from '../color.js';
import { relPath } from './pfad.js';

// Zahlen der Kopfzeichnung: ganzzahlig (Maß U ist groß genug), kleine Werte (Strichstärken) mit einer Nachkommastelle
const n = (v) => (Math.abs(v) < 2 ? Math.round(v * 10) / 10 : Math.round(v));
const n1 = (v) => Math.round(v * 10) / 10;
const fl = (f) => (f == null ? '' : ` fill="${f}"`);
const C = (x, y, r, f, x2 = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"${fl(f)}${x2}/>`;
const E = (x, y, rx, ry, f, x2 = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}"${fl(f)}${x2}/>`;
const P = (d, f, x2 = '') => `<path d="${d}"${fl(f)}${x2}/>`;
const S = (d, col, w, x2 = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${n(w)}" stroke-linecap="round"${x2}/>`;
const O = (a) => ` opacity="${String(a).replace(/^0\./, '.')}"`;
/** Kuppel über dem Kopf von (x−w, y0) nach (x+w, y0) mit Scheitel bei top (kubisch, ohne Bogenbefehl) */
const dome = (x, w, y0, top) => { const c = (top - 0.25 * y0) / 0.75; return `M${n(x - w)} ${n(y0)}C${n(x - w)} ${n(c)} ${n(x + w)} ${n(c)} ${n(x + w)} ${n(y0)}`; };

/** Hauttöne der Szenenfiguren: von sehr hell bis sehr dunkel */
export const SKIN3 = ['#f6dcc6', '#f0c8a8', '#e7b896', '#e0b090', '#d29e78', '#c99470', '#b27c58', '#a8745a', '#8e5c40', '#7a5040', '#62402e', '#4e3224'];
/** Haarfarben (mit Grau und Weiß für Ältere) */
export const HAIR3 = ['#2a2018', '#3a2a20', '#1a1614', '#5a4030', '#8a6a48', '#a5532c', '#c8b090', '#d9bd86', '#6a6a6a', '#9a968f', '#d8d4cc', '#3a2a20'];
/** Breite des Schädels im Verhältnis zur halben Kopfhöhe (Mensch: etwa 15 zu 23 cm) und des Haars */
export const HW = 0.8, HQ = 0.9;
/** Maß der Kopfzeichnung (Kopfradius in eigenen Einheiten): 100 ab dem schattierten Gesicht, sonst 25 (kürzere Zahlen) */
let U = 100;

function hashKey(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const STYLES = [['kurz', 5], ['lang', 2.6], ['dutt', 1.2], ['zopf', 1.2], ['glatze', 1], ['locken', 1.6], ['schulter', 1.6], ['seite', 1.6]];
const FEM = new Set(['lang', 'dutt', 'zopf', 'schulter']);
/**
 * Frisur und Kennzahlen aus einem Schlüssel: { style, grey, k, beard (null | 'stoppel' | 'voll' | 'schnurr'), fem
 * (schmalere Schultern, breitere Hüfte), tilt (Kopfneigung in Grad), stance (Standbein −1/0/1), var (0…99) }
 */
export function headStyle(key) {
  const h = hashKey(String(key));
  let x = (h % 1000) / 1000 * STYLES.reduce((a, [, w]) => a + w, 0), style = 'kurz';
  for (const [id, w] of STYLES) { x -= w; if (x < 0) { style = id; break; } }
  const grey = ((h >>> 10) % 100) < 14, b = (h >>> 17) % 100, fem = FEM.has(style) || (style === 'locken' && !!(h & 1));
  const beard = !fem && style !== 'locken' && b < 26 ? (b < 9 ? 'stoppel' : b < 19 ? 'voll' : 'schnurr') : null;
  const tl = (h >>> 21) % 9;
  return { style, grey, k: h, beard, fem, tilt: tl < 3 ? 0 : (tl - 5.5) * 2.2, stance: [0, 1, -1, 1, -1][(h >>> 24) % 5], var: (h >>> 7) % 100 };
}

/** gemeinsame Verläufe der Köpfe (objectBoundingBox, Schwarz/Weiß mit Deckkraft) */
const G = {
  // Licht von der Seite lit und etwas von oben: Schattenseite und Kinn dunkler, Lichtseite der Stirn heller
  side: (lit) => [`kS${lit > 0 ? 1 : 0}`, (id) => `<radialGradient id="${id}" cx="${lit > 0 ? 0.68 : 0.32}" cy=".3" r=".86"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".38" stop-opacity="0"/><stop offset=".78" stop-opacity=".2"/><stop offset="1" stop-opacity=".42"/></radialGradient>`],
  dark: () => ['kE', (id) => `<radialGradient id="${id}"><stop offset="0" stop-opacity=".34"/><stop offset=".55" stop-opacity=".16"/><stop offset="1" stop-opacity="0"/></radialGradient>`],
  light: () => ['kL', (id) => `<radialGradient id="${id}"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`],
  warm: () => ['kW', (id) => `<radialGradient id="${id}"><stop offset="0" stop-color="#c0402e" stop-opacity=".16"/><stop offset="1" stop-color="#c0402e" stop-opacity="0"/></radialGradient>`],
  hair: (lit) => [`kH${lit > 0 ? 1 : 0}`, (id) => `<radialGradient id="${id}" cx="${lit > 0 ? 0.62 : 0.38}" cy=".22" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".3" stop-color="#fff" stop-opacity=".06"/><stop offset=".62" stop-opacity="0"/><stop offset="1" stop-opacity=".38"/></radialGradient>`],
};
export const KG = G;

/** Verweis auf die Verläufe/Teile des laufenden Bildes (c.def) beim Zeichnen einer Vorlage */
let DEF = null;
/** Fläche zweimal: in der geerbten Farbe und mit Überzug (Verlauf); mit def als gemeinsamer Pfad (spart die Wiederholung) */
function twin(d, over) {
  if (!DEF) return `<path d="${d}"/><path d="${d}"${over}/>`;
  const id = DEF(`kp${d}`, (i) => `<g id="${i}"><path d="${d.replace(/ -/g, '-')}"/></g>`);
  return `<use href="#${id}"/><use href="#${id}"${over}/>`;
}
/** Haar-Teile: Haarfarbe aus color (currentColor), die Haut erbt fill */
const CC = ' fill="currentColor"';

/**
 * Kopf mit Mittelpunkt (x, cy) und Radius rad (px, halbe Kopfhöhe). o: { skin, hair, style, grey, beard, back, dir
 * (Blick), t3 (Drehung zur Blickseite, 0…0,4), lit (Lichtseite −1/1), face (Gesicht zeichnen), ears: false (Ohren
 * weglassen, sehr klein), def (c.def: Vorlagen und Verläufe in den defs; ohne def kein schattiertes Gesicht) }
 * Wiederverwendung: der Kopf ist eine farblose Vorlage in den defs (Mitte 0 0, Radius U) – Haut aus fill, Haar aus
 * color (currentColor), Schatten und Licht Schwarz/Weiß mit Deckkraft (passt zu jedem Hautton). Jeder Kopf kostet so ein
 * <use>; gleiche Köpfe (Frisur, Ansicht, Detailstufe) in Menge, Publikum und Spiegelung teilen sich die Vorlage. Ohne def
 * steht dieselbe Zeichnung in einer Gruppe. Immer von rechts beleuchtet; Licht von links spiegelt (mit gespiegelter
 * Drehung und Zopf- bzw. Scheitelseite).
 */
export function head3(x, cy, rad, o) {
  const hair = o.grey ? mix(o.hair, '#d8d4cc', 0.75) : o.hair, st = o.style ?? 'kurz', mi = (o.lit ?? 1) > 0 ? 1 : -1, d = (o.dir ?? 1) > 0 ? 1 : -1;
  const back = !!o.back, ears = o.ears !== false && rad >= 2.5, r = rad, gr = !!o.def;
  // Detailstufen: Gesicht 0 (keins) / 1 (Augen) / 2 (Brauen, Mund, Nase) / 3 (schattiert) / 4 (mit Augenweiß, Wangen)
  const ft = back || o.face === false || r < 3.5 ? 0 : r < 4.5 ? 1 : !gr || r < 6 ? 2 : r < 16 ? 3 : 4;
  const tq = ft >= 3 ? Math.round(Math.max(-0.4, Math.min(0.4, (o.t3 ?? 0) * d)) / 0.2) * mi : 0;   // Drehung in Stufen
  const ht = r > 4.5 ? (r >= 9 ? 2 : 1) : 0, hv = gr && r >= 7 && o.face !== false ? 1 : 0, big = r >= 6 ? 1 : 0;
  const hd = st === 'zopf' || st === 'dutt' || st === 'seite' ? d * mi : 1;
  const old = ft >= 3 && !!o.grey ? 1 : 0, bd = ft >= 3 ? o.beard ?? '' : '';
  const B = big ? 100 : 25;
  // Teile: Haar hinten, Gesicht (Haut), Bart, Haar – jedes eine eigene Vorlage, damit gleiche Gesichter mit
  // verschiedenen Frisuren (und umgekehrt) dieselbe Vorlage nutzen
  const parts = [];
  if (['lang', 'schulter', 'locken', 'zopf', 'dutt'].includes(st) && !(st === 'dutt' && back)) parts.push([`b${st}${back ? 1 : 0}${hd}${big}`, () => backHair(st, back, hd, big), back ? '' : ` color="${darken(hair, 0.25)}"`, CC]);
  parts.push([`f${back ? 1 : 0}${ft}${tq}${ears ? 1 : 0}${old}${big}`, () => faceT(o, back, ft, 1, tq * 0.2, ears, old)]);
  if (bd) parts.push([`r${bd}${tq}`, () => beardT(bd, tq * 0.2), '', bd === 'stoppel' ? ' fill="#000"' : CC]);
  parts.push([`h${st}${back ? 1 : 0}${hd}${ht}${hv}${big}`, () => hairT(o, st, back, hd, 1, ht, hv), '', CC]);
  const k = String(Math.round((rad / B) * 10000) / 10000).replace(/^0\./, '.');
  const at = ` transform="translate(${n1(x)} ${n1(cy)})${o.rot ? `rotate(${o.rot} 0 ${n1(rad)})` : ''}scale(${mi < 0 ? `-${k} ${k}` : k})" fill="${o.skin}" color="${hair}"`;
  const body = parts.map(([key, make, ex = '', ga = '']) => {
    U = B; DEF = o.def;
    // Zahlen ohne Leerzeichen vor dem Minuszeichen (gleichbedeutend, kürzer)
    const mk = () => make().replace(/ d="([^"]*)"/g, (m, d) => ` d="${relPath(d)}"`).replace(/ -/g, '-');
    return gr ? `<use href="#${o.def(`kv${key}`, (id) => `<g id="${id}"${ga}>${mk()}</g>`)}"${ex}/>` : ex || ga ? `<g${ex}${ga}>${mk()}</g>` : mk();
  }).join('');
  return `<g${at}>${body}</g>`;
}

/** Haar hinter dem Kopf (Maß U, Mitte 0 0); farblos */
function backHair(st, back, d, detail) {
  const r = U, q = r * HQ, x = 0, cy = 0;
  if (st === 'lang' && back) return P(`M${n(x - q * 1.08)} ${n(cy)}Q${n(x - q * 1.3)} ${n(cy + r * 2)} ${n(x - q * 1.12)} ${n(cy + r * 3)}Q${n(x)} ${n(cy + r * 3.25)} ${n(x + q * 1.12)} ${n(cy + r * 3)}Q${n(x + q * 1.3)} ${n(cy + r * 2)} ${n(x + q * 1.08)} ${n(cy)}Z`) + (detail ? S(`M${n(x - q * 0.45)} ${n(cy + r * 1.3)}q${n(-q * 0.1)} ${n(r * 1)} ${n(-q * 0.25)} ${n(r * 1.7)}M${n(x + q * 0.4)} ${n(cy + r * 1.3)}q${n(q * 0.12)} ${n(r * 1)} ${n(q * 0.28)} ${n(r * 1.75)}M${n(x)} ${n(cy + r * 1.4)}v${n(r * 1.7)}`, '#000', r * 0.09, O(0.18)) : '');
  // von vorn: Haar fällt hinter die Schultern, in der Mitte bleibt der Hals frei (kein Vorhang unter dem Kinn)
  const fall = (L) => `M${n(x - q * 1.06)} ${n(cy)}Q${n(x - q * 1.22)} ${n(cy + r * L * 0.8)} ${n(x - q * 0.98)} ${n(cy + r * L)}Q${n(x - q * 0.7)} ${n(cy + r * (L + 0.08))} ${n(x - q * 0.55)} ${n(cy + r * (L - 0.1))}Q${n(x - q * 0.5)} ${n(cy + r * 0.95)} ${n(x)} ${n(cy + r * 0.9)}Q${n(x + q * 0.5)} ${n(cy + r * 0.95)} ${n(x + q * 0.55)} ${n(cy + r * (L - 0.1))}Q${n(x + q * 0.7)} ${n(cy + r * (L + 0.08))} ${n(x + q * 0.98)} ${n(cy + r * L)}Q${n(x + q * 1.22)} ${n(cy + r * L * 0.8)} ${n(x + q * 1.06)} ${n(cy)}Z`;
  if (st === 'lang') return P(fall(2.2));
  if (st === 'schulter') return P(fall(1.45));
  // von hinten ein Lockenkopf in einer Farbe, kein dunkler Rahmen wie eine Kapuze
  if (st === 'locken') return E(x, cy - r * (back ? 0.05 : 0.15), q * 1.3, r * 1.2);
  if (st === 'zopf' && back) return P(`M${n(x - q * 0.22)} ${n(cy + r * 0.4)}h${n(q * 0.44)}l${n(-q * 0.06)} ${n(r * 1.8)}h${n(-q * 0.32)}z`);
  if (st === 'zopf') return P(`M${n(x + d * q * 0.6)} ${n(cy - r * 0.6)}q${n(d * q * 0.9)} ${n(r * 0.3)} ${n(d * q * 0.7)} ${n(r * 1.6)}l${n(-d * q * 0.3)} 0q${n(d * q * 0.05)} ${n(-r * 0.9)} ${n(-d * q * 0.5)} ${n(-r * 1.2)}z`);
  if (st === 'dutt') return C(x - d * q * 0.25, cy - r * 0.95, r * 0.46);
  return '';
}

/** Gesichtsform von vorn: Schläfe, Wangenknochen, Kieferwinkel, Kinn */
function faceOutline(x0, cy, r, w) {
  return `M${n(x0)} ${n(cy - r)}C${n(x0 + w * 0.56)} ${n(cy - r)} ${n(x0 + w)} ${n(cy - r * 0.62)} ${n(x0 + w)} ${n(cy - r * 0.12)}C${n(x0 + w)} ${n(cy + r * 0.3)} ${n(x0 + w * 0.88)} ${n(cy + r * 0.5)} ${n(x0 + w * 0.7)} ${n(cy + r * 0.7)}C${n(x0 + w * 0.5)} ${n(cy + r * 0.92)} ${n(x0 + w * 0.32)} ${n(cy + r)} ${n(x0)} ${n(cy + r)}C${n(x0 - w * 0.32)} ${n(cy + r)} ${n(x0 - w * 0.5)} ${n(cy + r * 0.92)} ${n(x0 - w * 0.7)} ${n(cy + r * 0.7)}C${n(x0 - w * 0.88)} ${n(cy + r * 0.5)} ${n(x0 - w)} ${n(cy + r * 0.3)} ${n(x0 - w)} ${n(cy - r * 0.12)}C${n(x0 - w)} ${n(cy - r * 0.62)} ${n(x0 - w * 0.56)} ${n(cy - r)} ${n(x0)} ${n(cy - r)}z`;
}

/** Vorlage Haut: Ohren, Gesicht bzw. Hinterkopf; Züge in Schwarz/Weiß mit Deckkraft (passt zu jedem Hautton) */
function faceT(o, back, ft, lit, t3, ears, old) {
  const r = U, w = r * HW, x = 0, cy = 0, sm = U < 100;
  let s = '';
  // Ohren; klein beide in einem Pfad ohne Schatten
  if (ears && sm) s += P(ell(-w * 0.97, r * 0.1, r * 0.17, r * 0.3) + ell(w * 0.97, r * 0.1, r * 0.17, r * 0.3));
  else if (ears) {
    // groß: Ohren mit Muschelschatten; mit def ein gemeinsames Teil aller Köpfe
    const ea = () => [-1, 1].map((sx) => E(x + sx * w * 0.97, cy + r * 0.1, r * 0.17, r * 0.3) + E(x + sx * w * 0.99, cy + r * 0.12, r * 0.1, r * 0.2, '#000', O(0.12))).join('');
    s += o.def ? `<use href="#${o.def(`kEar${U}`, (id) => `<g id="${id}">${ea()}</g>`)}"/>` : ea();
  }
  if (back || sm) s += `<ellipse rx="${n(w)}" ry="${n(r)}"/>`;
  if (back) return s;
  // Gesichtsform (mit def gemeinsam), darüber die Schattenseite als Verlauf
  const fo = o.def && !sm ? `#${o.def(`kFo${U}`, (id) => `<g id="${id}"><path d="${faceOutline(x, cy, r, w)}"/></g>`)}` : '';
  if (!sm) s += fo ? `<use href="${fo}"/>` : P(faceOutline(x, cy, r, w));
  const fx = x + t3 * w * 0.55;
  if (ft >= 3) s += `<use href="${fo}" fill="url(#${o.def(...G.side(lit))})"/>` + faceBig(o, fx, cy, r, w, lit, t3, ft >= 4, old);
  else s += P(`M${n(x)} ${n(cy - r)}A${n(w)} ${n(r)} 0 0 ${lit > 0 ? 0 : 1} ${n(x)} ${n(cy + r)}A${n(w * 0.6)} ${n(r)} 0 0 ${lit > 0 ? 1 : 0} ${n(x)} ${n(cy - r)}Z`, '#000', O(0.09));
  if (ft === 1 || ft === 2) s += faceSmall(fx, cy, r, w, ft);
  return s;
}

/** Ellipse als Pfadstück (mehrere in einem Pfad) */
const ell = (cx, cy, rx, ry) => `M${n(cx - rx)} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 0 ${2 * n(rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${-2 * n(rx)} 0`;

/** kleines Gesicht: Augen, ab 4,5 px Brauen, Mund und Nase als ein Linienzug */
function faceSmall(fx, cy, r, w, ft) {
  const ex = w * 0.42, ey = cy + r * 0.04;
  let s = P(ell(fx - ex, ey, r * 0.1, r * 0.12) + ell(fx + ex, ey, r * 0.1, r * 0.12), '#140a06', O(0.85));
  if (ft >= 2) s += S(`M${n(fx - ex - w * 0.2)} ${n(ey - r * 0.24)}h${n(w * 0.36)}M${n(fx + ex - w * 0.16)} ${n(ey - r * 0.24)}h${n(w * 0.36)}M${n(fx - w * 0.2)} ${n(cy + r * 0.6)}h${n(w * 0.4)}M${n(fx + r * 0.05)} ${n(ey + r * 0.08)}l${n(r * 0.08)} ${n(r * 0.26)}`, '#2a120a', r * 0.08, O(0.5));
  return s;
}

/**
 * schattiertes Gesicht: Augenhöhlen, Augen (groß mit Weiß, Iris und Lid), Brauen, Nasenrücken mit Schattenseite,
 * Nasenspitze mit Glanz, Lippen, Kinn; groß auch Wangen, Nasenflügel, Schatten unter der Unterlippe. Neutral.
 */
function faceBig(o, fx, cy, r, w, lit, t3, hi, old) {
  const ex = w * 0.42, ey = cy + r * 0.04, ink = '#140a06';
  const dk = `url(#${o.def(...G.dark())})`, lt = `url(#${o.def(...G.light())})`;
  // Augenhöhlen (ein Pfad), groß Wangen und Wangenlicht
  let s = P(ell(fx - ex, ey - r * 0.04, w * 0.33, r * 0.2) + ell(fx + ex, ey - r * 0.04, w * 0.33, r * 0.2), dk);
  if (hi) s += P(ell(fx - w * 0.56, cy + r * 0.36, w * 0.3, r * 0.2) + ell(fx + w * 0.56, cy + r * 0.36, w * 0.3, r * 0.2), `url(#${o.def(...G.warm())})`) + E(fx + lit * w * 0.58, cy + r * 0.2, w * 0.26, r * 0.14, lt);
  // Augen: Mandelform; groß mit Weiß, Iris, Glanzpunkt und Oberlid (je Art ein Pfad für beide Augen)
  const ew = w * 0.2, eh = r * 0.085;
  let al = '', ir = '', gl = '', ld = '';
  for (const sx of [-1, 1]) {
    const cx = fx + sx * ex + t3 * w * 0.06, oi = sx * t3 > 0 ? 0.85 : 1;   // abgewandtes Auge etwas schmaler
    al += `M${n(cx - ew * oi)} ${n(ey)}Q${n(cx)} ${n(ey - eh * 1.5)} ${n(cx + ew * oi)} ${n(ey)}Q${n(cx)} ${n(ey + eh * 1.1)} ${n(cx - ew * oi)} ${n(ey)}z`;
    ir += ell(cx + t3 * ew * 0.9, ey - eh * 0.15, eh * 0.85, eh * 0.85);
    gl += ell(cx + t3 * ew * 0.9 - eh * 0.25, ey - eh * 0.4, eh * 0.26, eh * 0.26);
    ld += `M${n(cx - ew * oi * 1.05)} ${n(ey + eh * 0.1)}Q${n(cx)} ${n(ey - eh * 1.75)} ${n(cx + ew * oi * 1.05)} ${n(ey - eh * 0.1)}`;
  }
  s += hi ? P(al, '#f4efe8', O(0.72)) + P(ir, '#2a1c14') + P(gl, '#fff', O(0.6)) + S(ld, ink, r * 0.04) : P(al, ink, O(0.88));
  // Brauen: leicht gebogen
  s += S(`M${n(fx - ex - ew * 1.1)} ${n(ey - r * 0.2)}Q${n(fx - ex - ew * 0.2)} ${n(ey - r * 0.31)} ${n(fx - ex + ew * 1.05)} ${n(ey - r * 0.24)}M${n(fx + ex + ew * 1.1)} ${n(ey - r * 0.2)}Q${n(fx + ex + ew * 0.2)} ${n(ey - r * 0.31)} ${n(fx + ex - ew * 1.05)} ${n(ey - r * 0.24)}`, '#1e120a', r * 0.06, O(0.62));
  // Nase: Schattenseite des Rückens bis unter die Spitze, Glanz auf der Spitze, groß auch Nasenflügel
  const nx = fx + t3 * w * 0.32, ny = cy + r * 0.4, sd = -lit;
  s += P(`M${n(fx + sd * w * 0.08)} ${n(ey - r * 0.08)}Q${n(nx + sd * w * 0.16)} ${n(cy + r * 0.2)} ${n(nx + sd * w * 0.2)} ${n(ny)}Q${n(nx)} ${n(ny + r * 0.12)} ${n(nx - sd * w * 0.18)} ${n(ny + r * 0.02)}Q${n(nx + sd * w * 0.04)} ${n(ny + r * 0.04)} ${n(nx + sd * w * 0.05)} ${n(ny - r * 0.04)}Q${n(nx + sd * w * 0.04)} ${n(cy + r * 0.18)} ${n(fx - sd * w * 0.02)} ${n(ey - r * 0.06)}z`, '#000', O(0.15));
  if (hi) s += S(`M${n(nx - w * 0.2)} ${n(ny + r * 0.01)}Q${n(nx - w * 0.16)} ${n(ny + r * 0.1)} ${n(nx - w * 0.05)} ${n(ny + r * 0.07)}M${n(nx + w * 0.2)} ${n(ny + r * 0.01)}Q${n(nx + w * 0.16)} ${n(ny + r * 0.1)} ${n(nx + w * 0.05)} ${n(ny + r * 0.07)}`, '#000', r * 0.04, O(0.35));
  s += E(nx - lit * w * 0.03, ny - r * 0.05, w * 0.07, r * 0.045, lt);
  // Mund: Lippen, Mundspalte; groß Schatten unter der Unterlippe
  const my = cy + r * 0.62, mw = w * 0.34;
  s += P(`M${n(fx - mw)} ${n(my)}Q${n(fx - mw * 0.4)} ${n(my - r * 0.09)} ${n(fx)} ${n(my - r * 0.06)}Q${n(fx + mw * 0.4)} ${n(my - r * 0.09)} ${n(fx + mw)} ${n(my)}Q${n(fx)} ${n(my + r * 0.15)} ${n(fx - mw)} ${n(my)}z`, '#8a2a24', O(0.3));
  s += S(`M${n(fx - mw)} ${n(my)}Q${n(fx)} ${n(my + r * 0.02)} ${n(fx + mw)} ${n(my)}`, '#2a0e08', r * 0.035, O(0.6));
  if (hi) s += E(fx, my + r * 0.2, w * 0.2, r * 0.05, '#000', O(0.12));
  // Ältere: Nasolabialfalten
  if (old) s += S(`M${n(nx - w * 0.26)} ${n(ny + r * 0.02)}Q${n(fx - mw * 1.25)} ${n(my - r * 0.06)} ${n(fx - mw * 1.12)} ${n(my + r * 0.08)}M${n(nx + w * 0.26)} ${n(ny + r * 0.02)}Q${n(fx + mw * 1.25)} ${n(my - r * 0.06)} ${n(fx + mw * 1.12)} ${n(my + r * 0.08)}`, '#000', r * 0.03, O(0.2));
  return s;
}

/** Vorlage Bart (Haarfarbe bzw. Schwarz für Stoppeln) */
function beardT(kind, t3) {
  const r = U, w = r * HW, x0 = 0, cy = 0, fx = t3 * w * 0.55, my = cy + r * 0.62;
  if (kind === 'schnurr') return P(`M${n(fx - w * 0.36)} ${n(my + r * 0.02)}Q${n(fx - w * 0.3)} ${n(my - r * 0.14)} ${n(fx)} ${n(my - r * 0.12)}Q${n(fx + w * 0.3)} ${n(my - r * 0.14)} ${n(fx + w * 0.36)} ${n(my + r * 0.02)}Q${n(fx)} ${n(my - r * 0.04)} ${n(fx - w * 0.36)} ${n(my + r * 0.02)}z`);
  const d = `M${n(x0 - w * 0.95)} ${n(cy + r * 0.15)}C${n(x0 - w * 0.9)} ${n(cy + r * 0.55)} ${n(x0 - w * 0.55)} ${n(cy + r * 1.04)} ${n(x0)} ${n(cy + r * 1.06)}C${n(x0 + w * 0.55)} ${n(cy + r * 1.04)} ${n(x0 + w * 0.9)} ${n(cy + r * 0.55)} ${n(x0 + w * 0.95)} ${n(cy + r * 0.15)}L${n(x0 + w * 0.75)} ${n(cy + r * 0.32)}Q${n(fx + w * 0.4)} ${n(my - r * 0.22)} ${n(fx)} ${n(my - r * 0.16)}Q${n(fx - w * 0.4)} ${n(my - r * 0.22)} ${n(x0 - w * 0.75)} ${n(cy + r * 0.32)}z`;
  if (kind === 'stoppel') return P(d, null, O(0.2));
  // Vollbart: Mund bleibt frei (Unterlippe heller darüber)
  return P(d) + P(`M${n(fx - w * 0.26)} ${n(my + r * 0.01)}Q${n(fx)} ${n(my + r * 0.13)} ${n(fx + w * 0.26)} ${n(my + r * 0.01)}z`, '#b06a5a', O(0.7));
}

/** Vorlage Haar (Haarfarbe): Kappe bzw. Hinterkopf, Volumen (Verlauf), Strähnenlicht */
function hairT(o, st, back, d, lit, ht, hv) {
  const r = U, w = r * HW, q = r * HQ, x = 0, cy = 0;
  let s = '', cap = '';
  if (back) {
    if (st === 'glatze') return P(`${dome(x, w, cy + r * 0.1, cy + r * 1.04)}L${n(x + w * 0.9)} ${n(cy - r * 0.1)}Q${n(x)} ${n(cy + r * 0.45)} ${n(x - w * 0.9)} ${n(cy - r * 0.1)}Z`, null, O(0.7)) + E(x - lit * w * 0.3, cy - r * 0.45, w * 0.32, r * 0.2, '#fff', O(0.18));
    // Haaransatz im Nacken tief (etwa Ohrläppchen): sonst wirkt die freie Haut wie ein Gesicht unter einem Pony
    const low = st === 'kurz' || st === 'seite' ? 0.98 : 1.05;
    cap = `${dome(x, q, cy + r * low * 0.6, cy - r * 1.07)}Q${n(x)} ${n(cy + r * (low > 1 ? 1.5 : low + 0.2))} ${n(x - q)} ${n(cy + r * low * 0.6)}Z`;
    s += P(cap);
    if (st === 'dutt') s += C(x, cy - r * 0.3, r * 0.5) + C(x, cy - r * 0.3, r * 0.5, '#000', O(0.25)) + C(x - r * 0.1, cy - r * 0.38, r * 0.3);
    if (st === 'locken') s += C(x - q * 0.5, cy - r * 0.55, r * 0.42) + C(x + q * 0.5, cy - r * 0.55, r * 0.42) + C(x, cy - r * 0.85, r * 0.45);
  } else {
    const capD = (lo, side = 0) => `${dome(x, q * 1.04, cy + r * lo, cy - r * 1.1)}Q${n(x + q * (0.55 + side * 0.3))} ${n(cy - r * 0.6)} ${n(x + side * q * 0.25)} ${n(cy - r * 0.48)}Q${n(x - q * (0.55 - side * 0.3))} ${n(cy - r * 0.6)} ${n(x - q * 1.04)} ${n(cy + r * lo)}Z`;
    if (st === 'glatze') return P(`M${n(x - w * 1.02)} ${n(cy + r * 0.25)}Q${n(x - w * 1.05)} ${n(cy - r * 0.35)} ${n(x - w * 0.75)} ${n(cy - r * 0.45)}L${n(x - w * 0.8)} ${n(cy + r * 0.1)}ZM${n(x + w * 1.02)} ${n(cy + r * 0.25)}Q${n(x + w * 1.05)} ${n(cy - r * 0.35)} ${n(x + w * 0.75)} ${n(cy - r * 0.45)}L${n(x + w * 0.8)} ${n(cy + r * 0.1)}Z`) + E(x - lit * w * 0.3, cy - r * 0.6, w * 0.3, r * 0.16, '#fff', O(0.22));
    if (st === 'seite') cap = capD(0.15, d) + `M${n(x - d * q * 0.2)} ${n(cy - r * 0.95)}Q${n(x + d * q * 0.9)} ${n(cy - r * 0.85)} ${n(x + d * q * 1.04)} ${n(cy + r * 0.1)}L${n(x + d * q * 0.7)} ${n(cy - r * 0.35)}Z`;
    else if (st === 'locken') { s += P(capD(0.05)) + C(x - q * 0.55, cy - r * 0.7, r * 0.42) + C(x + q * 0.55, cy - r * 0.7, r * 0.42) + C(x, cy - r * 0.95, r * 0.45); }
    else cap = capD(st === 'lang' || st === 'schulter' ? 0.6 : 0.1);
    if (cap && !hv) s += P(cap);
    if (st === 'lang' || st === 'schulter') {
      const L = st === 'lang' ? 1 : 0;
      const sd = `M${n(x - q * 1.04)} ${n(cy)}L${n(x - q * 1.1)} ${n(cy + r * (L ? 1.9 : 1.3))}L${n(x - q * 0.8)} ${n(cy + r * (L ? 1.8 : 1.2))}L${n(x - w * 0.95)} ${n(cy)}ZM${n(x + q * 1.04)} ${n(cy)}L${n(x + q * 1.1)} ${n(cy + r * (L ? 1.9 : 1.3))}L${n(x + q * 0.8)} ${n(cy + r * (L ? 1.8 : 1.2))}L${n(x + w * 0.95)} ${n(cy)}Z`;
      s += hv ? twin(sd, ` fill="url(#${o.def(...G.side(lit))})"`) : P(sd);
    }
  }
  if (cap && hv) s += twin(cap, ` fill="url(#${o.def(...G.hair(lit))})"`);
  if (ht) s += strands(x, cy, r, q, lit, back, ht);
  return s;
}

/** Strähnenlicht: heller Bogen auf der Lichtseite; ab 9 px zwei dunkle Strähnenlinien (keine Mittellinie, die wie eine Naht wirkt) */
function strands(x, cy, r, q, lit, back, ht) {
  const y0 = back ? cy - r * 0.55 : cy - r * 0.62;
  let t = S(`M${n(x - lit * q * 0.7)} ${n(y0)}Q${n(x - lit * q * 0.15)} ${n(cy - r * 1.0)} ${n(x + lit * q * 0.45)} ${n(cy - r * 0.86)}`, '#fff', r * 0.13, O(0.2));
  if (ht > 1) {
    let d = '';
    for (const k of [-0.6, 0.6]) d += `M${n(x + k * q * 0.5)} ${n(cy - r * 1.02)}Q${n(x + k * q * 1.05)} ${n(cy - r * 0.9)} ${n(x + k * q * 1.25)} ${n(cy - r * (back ? 0.05 : 0.45))}`;
    t += S(d, '#000', r * 0.035, O(0.2));
  }
  return t;
}

/**
 * Brustbild für Bildschirme, Leinwände und Plakate in der Szene (Porträt der neuen Führung, Nachrichtensprecherin):
 * Schultern mit Sakko oder Oberteil, Kragen, Hals mit Schatten, Kopf im selben Stil wie die Figuren der Szene (kein
 * Comic-Porträt). (x, y) = Mitte unten, h = Bildhöhe (Kopf etwa 0,4 h). key: Schlüssel für Hautton, Frisur und
 * Kleidung (erfunden, deterministisch). o: { def, lit, dir }
 */
export function bust3(x, y, h, key, o = {}) {
  const k = hashKey(`bust|${key}`), hk = headStyle(`b${key}`);
  const skin = SKIN3[k % SKIN3.length], hair = HAIR3[(k >>> 5) % HAIR3.length], lit = o.lit ?? 1, d = o.dir ?? ((k >>> 9) & 1 ? 1 : -1);
  const coat = ['#22293a', '#2f3440', '#3a3330', '#1f2633', '#4a3a48', '#2e3e52', '#6a5a4a'][(k >>> 12) % 7];
  const shirt = ['#f2f2ee', '#dfe8f2', '#e8e2da', '#c9d6e6'][(k >>> 15) % 4];
  const r = h * 0.2, cx = x + d * h * 0.02, cy = y - h * 0.62, sw = h * (hk.fem ? 0.4 : 0.46);
  let s = '';
  // Schultern und Oberarme bis zum unteren Rand
  const sh = `M${n(x - sw * 1.18)} ${n(y)}C${n(x - sw * 1.15)} ${n(y - h * 0.18)} ${n(x - sw * 1.02)} ${n(y - h * 0.3)} ${n(x - sw * 0.62)} ${n(y - h * 0.34)}L${n(x - h * 0.08)} ${n(y - h * 0.38)}L${n(x + h * 0.08)} ${n(y - h * 0.38)}L${n(x + sw * 0.62)} ${n(y - h * 0.34)}C${n(x + sw * 1.02)} ${n(y - h * 0.3)} ${n(x + sw * 1.15)} ${n(y - h * 0.18)} ${n(x + sw * 1.18)} ${n(y)}z`;
  s += P(sh, coat);
  if (o.def) s += P(sh, `url(#${o.def(...G.side(lit))})`);
  // Hals mit Schatten unter dem Kinn
  s += P(`M${n(cx - r * 0.42)} ${n(cy + r * 0.5)}L${n(cx - r * 0.46)} ${n(y - h * 0.33)}L${n(cx + r * 0.46)} ${n(y - h * 0.33)}L${n(cx + r * 0.42)} ${n(cy + r * 0.5)}z`, darken(skin, 0.12)) + E(cx, cy + r * 1.05, r * 0.42, r * 0.16, '#000', O(0.22));
  // Hemd im V, Revers, Krawatte (aus dem Schlüssel)
  const vb = y - h * 0.12;
  s += P(`M${n(x - h * 0.09)} ${n(y - h * 0.37)}L${n(x)} ${n(vb)}L${n(x + h * 0.09)} ${n(y - h * 0.37)}z`, shirt);
  if (!hk.fem && (k >>> 18) % 3) s += P(`M${n(x - h * 0.018)} ${n(y - h * 0.35)}h${n(h * 0.036)}l${n(h * 0.012)} ${n(h * 0.2)}l${n(-h * 0.03)} ${n(h * 0.03)}l${n(-h * 0.03)} ${n(-h * 0.03)}z`, ['#7a1f2a', '#1d2b5a', '#2f4a3a', '#5a4a1a'][(k >>> 20) % 4]);
  s += S(`M${n(x - h * 0.1)} ${n(y - h * 0.37)}L${n(x - h * 0.15)} ${n(y - h * 0.25)}L${n(x - h * 0.02)} ${n(vb + h * 0.02)}M${n(x + h * 0.1)} ${n(y - h * 0.37)}L${n(x + h * 0.15)} ${n(y - h * 0.25)}L${n(x + h * 0.02)} ${n(vb + h * 0.02)}`, darken(coat, 0.4), h * 0.008);
  s += head3(cx, cy, r, { skin, hair, style: hk.style, grey: hk.grey, beard: hk.beard, back: false, dir: d, t3: 0.2, lit, def: o.def });
  return s;
}
