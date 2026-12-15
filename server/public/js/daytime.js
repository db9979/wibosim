// Tageszeit und Gruß nach der Uhr in Wiborg (nicht nach der Börsenphase): Kopfbild, Firmenbild, Begrüßung.

// Zeitzone des Spiels; Sonnenauf- und -untergang grob für 52 Grad Nord nach Jahreszeit
const TZ = 'Europe/Berlin';
function wallClock(now = Date.now()) {
  const f = new Intl.DateTimeFormat('de-DE', { timeZone: TZ, hour: 'numeric', minute: 'numeric', hourCycle: 'h23', month: 'numeric', day: 'numeric' });
  const v = Object.fromEntries(f.formatToParts(new Date(now)).map((x) => [x.type, Number(x.value)]));
  const doy = Math.round((Date.UTC(2001, v.month - 1, v.day) - Date.UTC(2001, 0, 1)) / 86_400_000);
  return { min: v.hour * 60 + v.minute, doy };
}
/** Sonnenauf- und -untergang in Minuten nach Mitternacht (Ortszeit, ohne Sommerzeitkorrektur genau genug fürs Bild) */
function sunTimes(doy) {
  const decl = -23.44 * Math.cos((2 * Math.PI * (doy + 10)) / 365) * Math.PI / 180;
  const lat = 52 * Math.PI / 180;
  const h = Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(decl)))) * 180 / Math.PI;   // halber Tagbogen in Grad
  const noon = doy > 88 && doy < 300 ? 13 * 60 + 5 : 12 * 60 + 5;   // Sommerzeit grob
  return { rise: noon - h * 4, set: noon + h * 4 };
}
export function realTod(now = Date.now()) {
  const { min, doy } = wallClock(now);
  const { rise, set } = sunTimes(doy);
  if (min >= rise - 40 && min < rise + 50) return 'dawn';
  if (min >= rise + 50 && min < set - 50) return 'day';
  if (min >= set - 50 && min < set + 40) return 'dusk';
  return 'night';
}
export function greetOf(now = Date.now()) {
  const h = Math.floor(wallClock(now).min / 60);
  return h >= 5 && h < 11 ? 'Guten Morgen' : h >= 11 && h < 18 ? 'Guten Tag' : h >= 18 && h < 24 ? 'Guten Abend' : 'Hallo';
}
/** Tageszeit in den Namen des Firmenbilds (art/hq.js) */
export const hqTod = (now = Date.now()) => ({ dawn: 'morgen', day: 'tag', dusk: 'abend', night: 'nacht' })[realTod(now)];
