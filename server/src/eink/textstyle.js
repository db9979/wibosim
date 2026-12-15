// Schriftgrößen des Infomonitors: Mindestgröße je Einstellung „Schriftgröße“ (Anzeige-Einstellung font, livepages.js) und die
// Regeln für kleine Schrift. Gilt für alle Seiten, weil alle Texte über T() (pages.js) und textWidth() (fontmetrics.js) laufen:
//   - kein Text unter der Mindestgröße (Normal 17 px ≈ 1,7 mm Schriftgrad auf dem X3 mit 255 ppi, Groß 20 px, Sehr groß 24 px);
//     kleiner angelegte Texte werden auf die Mindestgröße gehoben – gemessen (Kürzen, Umbruch) wie gezeichnet;
//   - Texte, die kleiner als SMALL angelegt sind, erscheinen halbfett und schwarz statt grau;
//   - Texte bis SMALL px (nach dem Anheben) ohne Kantenglättung (rein schwarz-weiß, text-rendering="optimizeSpeed"), auf
//     ganze Pixel gesetzt – graue Kanten machen kleine Schrift auf E-Ink unscharf.
// Die Seiten werden synchron gezeichnet; withFont setzt die Mindestgröße für die Dauer eines Aufrufs.
export const FONT_SIZES = Object.freeze({
  normal: Object.freeze({ label: 'Normal', min: 17 }),
  gross: Object.freeze({ label: 'Groß', min: 20 }),
  sehrgross: Object.freeze({ label: 'Sehr groß', min: 24 }),
});
export const FONT_DEFAULT = 'normal';
/** darunter angelegte Texte: halbfett und schwarz; bis hierhin (gezeichnet) ohne Kantenglättung */
export const SMALL = 20;

let floor = FONT_SIZES.normal.min;
export const fontKey = (k) => (Object.hasOwn(FONT_SIZES, k) ? k : FONT_DEFAULT);
export const fontMin = (k) => FONT_SIZES[fontKey(k)].min;
/** aktuelle Mindestgröße */
export const minFont = () => floor;
/** fn mit der Mindestgröße der Einstellung k ausführen */
export function withFont(k, fn) {
  const prev = floor;
  floor = fontMin(k);
  try { return fn(); } finally { floor = prev; }
}
/** gezeichnete Größe */
export const effSize = (size) => Math.max(Number(size) || 0, floor);
/** gezeichnetes Gewicht (kleine Texte halbfett) */
export const effWeight = (size, weight = 400) => (size < SMALL && weight < 600 ? 600 : weight);
/** ohne Kantenglättung zeichnen? */
export const crispText = (eff) => eff <= SMALL;
