// Clan-Wappen im Client: gemeinsame Definitionen (Schildformen, Zeichen als <symbol>) einmal ins Dokument, jedes
// Wappen verweist nur noch darauf (<use>) – leicht auch in langen Listen. Dazu die Zuordnung Spieler → Clan
// (Aktion clanMarks), damit Battles, Turnierbaum und Community das Wappen neben dem Namen zeigen können.
import { emblemSvg, shapeDef, symbolDef, glossDef, safeEmblem, defaultEmblem, knownIds, colorHex, detailColor } from './art/emblem.js';
import { request } from './net.js';
import { changed } from './state.js';
import { esc } from './util.js';

const have = new Set();
let defs = null;
function ensure(e) {
  if (typeof document === 'undefined') return;
  if (!defs) {
    const d = document.createElement('div');
    d.innerHTML = `<svg id="emb-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>${glossDef()}</defs></svg>`;
    document.body.appendChild(d.firstChild);
    defs = document.querySelector('#emb-defs defs');
  }
  let add = '';
  if (!have.has(`s:${e.s}`)) { have.add(`s:${e.s}`); add += shapeDef(e.s); }
  if (!have.has(`m:${e.m}`)) { have.add(`m:${e.m}`); add += symbolDef(e.m); }
  if (add) defs.insertAdjacentHTML('beforeend', add);
}

/** Wappen-SVG (verweist auf die gemeinsamen Definitionen); loose: Vorschau auch ohne Kontrastregel */
export function emblem(e, { size = 32, tag = '', label = '', cls = '', seed = 'wibo', loose = false } = {}) {
  const em = safeEmblem(e) ?? (loose && knownIds(e) ? { b: 'ohne', ...e } : defaultEmblem(seed));
  ensure(em);
  return emblemSvg(em, { size, tag, label, cls, inline: false, seed, loose });
}
/** einzelnes Zeichen als kleines Bild (Baukasten) */
export function symbolIcon(m, mc, { size = 28 } = {}) {
  ensure({ s: 'heater', m });
  const f = colorHex(mc), d = detailColor(mc);
  return `<svg class="emb-sym" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="#emb-m-${esc(m)}" fill="${f}" stroke="${d}" stroke-width="1" color="${d}" style="--m:${f}"/></svg>`;
}

// ---------------------------------------------------------------- Spieler → Clan
let marks = { c: {}, p: {} }, ts = 0, loading = null;
const TTL = 120_000;
/** Zuordnung laden (höchstens alle zwei Minuten, force = sofort) */
export function loadClanMarks({ force = false } = {}) {
  if (loading || (!force && Date.now() - ts < TTL)) return loading;
  loading = request('clanMarks').then((r) => {
    const before = JSON.stringify(marks);
    marks = r.marks ?? { c: {}, p: {} };
    ts = Date.now();
    if (JSON.stringify(marks) !== before) changed('clanmarks');
  }).catch(() => { ts = Date.now(); }).finally(() => { loading = null; });
  return loading;
}
/** Clan eines Spielers: {id, tag, name, e} oder null */
export function clanOf(name) {
  if (Date.now() - ts > TTL) loadClanMarks();
  const id = marks.p[name];
  const c = id ? marks.c[id] : null;
  return c ? { id, tag: c.t, name: c.n, e: c.e } : null;
}
/** kleines Wappen mit Kürzel als Hinweis neben einem Spielernamen ('' ohne Clan) */
export function clanBadge(name, { size = 16, cls = '' } = {}) {
  const c = clanOf(name);
  if (!c) return '';
  return `<span class="emb-badge${cls ? ` ${cls}` : ''}" title="Clan [${esc(c.tag)}] ${esc(c.name)}">${emblem(c.e, { size, seed: c.id })}<span class="sr">Clan ${esc(c.tag)}</span></span>`;
}
