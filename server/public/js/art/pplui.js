// Menschen in der Oberfläche: kleine Bausteine, die Porträts und Szenen (art/people.js, art/crowd.js) in die Seiten
// bringen – Organigramm der Spielerfirma (Vorstand, Schlüsselpersonen, Aufsichtsrat), Porträt-Plaketten für benannte
// Figuren, Stimmungsbarometer, Gesichterreihe je Gruppe und die Szene unter „Proteste, Streiks & Zugeständnisse“.
// Spieler behalten ihren selbst gewählten Avatar (avatar.js); Porträts gibt es nur für erfundene Figuren.
import { esc } from '../util.js';
import { avatar } from '../avatar.js';
import { portrait } from './people.js';
import { moodGauge, moodFaces, crowd, streetScene, moodWordDe } from './crowd.js';
import { personPhotoImg, personAttrs } from './personphoto.js';   // Porträtfotos vom Bildmodell (Server: imageperson.js)
import { activeProtest, protestScene, alltagScene } from './scenespec.js';   // Kennung der Szene fürs Foto
import { sceneFigHtml } from './scenephoto.js';   // Foto vom Bildmodell statt der Zeichnung, wenn vorhanden

/**
 * Porträt in runder Plakette; name dient als Startwert und Beschriftung. Gibt es zur Figur ein Foto vom Bildmodell
 * (art/personphoto.js) und sind Fotos an, liegt es über der Zeichnung – Ausdruck nach der Stimmung; lädt es nicht, bleibt
 * die Zeichnung. plain (Seiten der eigenen Firma): Initialen statt der Zeichnung.
 */
export function pplPic(name, { size = 36, role, mood, seed, cls = '', label, plain = false } = {}) {
  if (!name && !seed) return '';
  const s = seed ?? name;
  return `<span class="ppl-av${cls ? ` ${cls}` : ''}" style="width:${size}px;height:${size}px"${personAttrs(s, mood, size)}>${plain ? avatar(name ?? '', { size, letters: true, badge: null, frame: '', label: label ?? name }) : portrait({ seed: s, name, role, mood, size, label: label ?? (name ? `Porträt von ${name}` : undefined) })}${personPhotoImg(s, mood, size)}</span>`;
}

// ---------------------------------------------------------------- Organigramm der Spielerfirma
const KEY_ORDER = [['technik', 'Technik'], ['finanzen', 'Finanzen'], ['vertrieb', 'Vertrieb']];
const keyMood = (k) => (k.poach ? 'worried' : k.loyal >= 65 ? 'smile' : k.loyal < 35 ? 'serious' : 'neutral');
const node = (pic, name, role, trait, cls = '') => `<div class="ppl-node${cls}" role="listitem">${pic}<b class="ppl-nm">${esc(name)}</b><small class="ppl-rl">${esc(role)}</small>${trait ? `<span class="ppl-tr">${trait}</span>` : ''}</div>`;
/** Organigramm: Vorstandsvorsitz (Gründer/in) oben, Schlüsselpersonen darunter, Aufsichtsrat daneben */
export function orgChartHtml(f) {
  const d = f?.depth;
  if (!d) return '';
  const ceo = node(`<span class="ppl-av ppl-pl">${avatar(f.founder ?? '', { size: 52, noLook: true })}</span>`, f.founder ?? 'Gründer/in', 'Vorstandsvorsitz', 'Gründer/in', ' ppl-ceo');
  const keys = KEY_ORDER.map(([role, lbl]) => {
    const k = (d.keys ?? []).find((x) => x.role === role);
    if (!k) return node('<span class="ppl-av ppl-empty" aria-hidden="true"></span>', 'offen', `${lbl}vorstand`, '', ' ppl-open');
    return node(pplPic(k.name, { size: 48, role, mood: keyMood(k), plain: true }), k.name, k.title ?? `${lbl}vorstand`, esc(k.trait?.label ?? `Stärke ${k.str ?? ''}`));
  }).join('');
  const board = f.mkt?.board ?? [];
  const side = board.length ? board.map((x) => node(`<span class="ppl-av ppl-pl">${avatar(x.name, { size: 36, noLook: true })}</span>`, x.name, 'Aufsichtsrat', `${String(Math.round((x.pct ?? 0) * 1000) / 10).replace('.', ',')} %`, ' ppl-sm')).join('')
    : `<p class="small muted">${f.status === 'listed' ? 'Noch kein Sitz vergeben.' : 'Erst nach dem Börsengang.'}</p>`;
  return `<div class="ppl-org" aria-label="Organigramm: Vorstand und Aufsichtsrat">
    <div class="ppl-org-main"><div class="ppl-org-top" role="list">${ceo}</div><div class="ppl-org-row" role="list">${keys}</div></div>
    <div class="ppl-org-side"><small class="ppl-org-h">Aufsichtsrat</small><div class="ppl-org-sl" role="list">${side}</div></div></div>`;
}

// ---------------------------------------------------------------- Bevölkerung
/** gewichtete Gesamtstimmung und Tendenz aus den Gruppen */
export function popAverage(pop) {
  const gs = pop?.groups ?? [];
  const tot = gs.reduce((s, g) => s + (g.share ?? 0), 0) || 1;
  return { v: gs.reduce((s, g) => s + g.mood * (g.share ?? 0), 0) / tot, trend: gs.reduce((s, g) => s + (g.trend ?? 0) * (g.share ?? 0), 0) / tot };
}
/** Barometer-Kasten oben in „Stimmung im Land“ */
export function moodPanelHtml(pop) {
  const { v, trend } = popAverage(pop);
  return `<div class="mood-panel">${moodGauge(v, trend, { size: 190 })}<p class="small mood-cap"><b>Gesamtstimmung ${Math.round(v)} von 100 – ${esc(moodWordDe(v))}.</b> <span class="muted">Gewichtet nach Anteil der Gruppen; Pfeil = Veränderung seit dem letzten Handelstag.</span></p></div>`;
}
/** drei Gesichter einer Gruppe (Ausdruck folgt der Stimmung) */
export const groupFacesHtml = (g, size = 32) => moodFaces({ group: g.id, mood: g.mood, n: 3, size });

/** laufender Protest (höchstens zwei Handelstage alt) oder null */
export { activeProtest };
/**
 * Szene: Protest, wenn einer läuft, sonst ruhiger Alltag nach Jahreszeit und Tageszeit. Gibt es zur Szene ein Foto vom
 * Bildmodell (Kennung aus Ort, Thema, Gruppe, Größe und Jahreszeit, art/scenespec.js), steht es statt der Zeichnung da
 * (art/scenephoto.js; immer bei Tag, die Zeichnung behält ihre Tageszeit).
 */
export function volkSceneHtml(pop, { day, ts } = {}) {
  const e = activeProtest(pop, day);
  const when = new Date(Number.isFinite(ts) ? ts : Date.now());
  if (e) {
    const sc = protestScene(e, pop.groups, when.getMonth());
    return sceneFigHtml(sc.ref, { svg: crowd({ seed: e.id, topic: e.title, group: e.group, n: sc.n, hour: when.getHours() }), cap: `Illustration: ${e.title}`, capPhoto: e.title });
  }
  const sc = alltagScene(day, when.getMonth());
  return sceneFigHtml(sc.ref, { svg: streetScene({ seed: sc.seed, season: sc.season, hour: when.getHours() }), cap: 'Ruhiger Alltag in Wiborien', cls: 'calm' });
}
