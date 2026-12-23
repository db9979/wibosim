// Karte von Wiborien und Firmensitz-Illustration in den Seiten: lädt die Kartendaten (Aktion „geo“, kurz
// zwischengespeichert), liefert Karten als HTML-Text (mapHtml: Politik, Dialog „Karte von Wiborien“ aus „Mein Tag“),
// den kleinen Lageplan (locatorHtml) und das Bild des Firmensitzes samt Lageplan (hqFigHtml: Firmenporträt,
// öffentliche Firmenansicht, Meine Firma). Ortsbilder vom Bildmodell (imagegen.js, Art „Orte“): oben in der Detailtafel einer
// Region (drei Ansichten zum Umschalten) und neben dem Lageplan das Bild der Stadt des Firmensitzes. Alle Bausteine sind reine Texte mit Zustand in diesem Modul, damit das
// Neuzeichnen der Seiten (patch/morph) sie nicht zurücksetzt; nach dem Laden der Daten werden Platzhalter ersetzt.
import { hqTod } from './daytime.js';
import { S } from './state.js';
import { request, on } from './net.js';
import { openModal } from './ui.js';
import { markSvg, markColor } from './logos.js';
import { wiboMapHtml, wiboMapSvg, regionView } from './art/map.js';
import { setMapView } from './mapzoom.js';   // Zoom und Verschieben (Element wibo-karte)
import { hq, hqStage, tierIdx, weatherOf } from './art/hq.js';
import { illHtml, genUsable, genImgHtml } from './art/ill.js';   // Bilder der Stufe 3 (gerastert, mit Wetter- und Bewegtbild-Ebene); Fotos vom Bildmodell
import { calmHtml, photosOn } from './firmscene.js';   // ruhige Fläche in Firmenfarbe statt der Zeichnung
import { firmPlan, firmKindLabel } from './art/v3/firma.js';   // Firmensitz als Szene der Stufe 3
import { rasterOk } from './art/v3/raster.js';
import { REGIONS, regionOfHq, regionOfLabel } from './art/geodata.js';
import { store } from './util.js';

let geo = null, at = 0, pending = null;
const MAX_AGE = 60_000;
const frags = new Map();   // Kennung → () => HTML (Platzhalter, die nach dem Laden neu gezeichnet werden)
const st = new Map();      // Karten-Kennung → {layer, sel, opts}

export const geoCached = () => geo;
/** Kartendaten laden (höchstens jede Minute neu); danach Platzhalter neu zeichnen */
export function loadGeo(force = false) {
  if (pending) return pending;
  if (!force && geo && Date.now() - at < MAX_AGE) return Promise.resolve(geo);
  pending = request('geo', {})
    .then((r) => { geo = r.geo ?? null; at = Date.now(); refresh(); return geo; })
    .catch(() => geo)
    .finally(() => { pending = null; });
  return pending;
}
function refresh(prefix = '') {
  for (const el of document.querySelectorAll('[data-geo-frag]')) {
    if (prefix && !el.dataset.geoFrag.startsWith(prefix)) continue;
    const key = el.dataset.geoFrag, fn = frags.get(key);
    if (!fn) continue;
    el.outerHTML = fn();
    if (key.startsWith('hq:')) heroSync(key);
  }
}
/** Großansicht des Firmensitzes im Porträt (portrait.js heroHtml, data-hq-hero) mit dem neuen Bild des Lageplans abgleichen */
function heroSync(key) {
  const sym = key.split(':')[1] ?? '';
  const pic = document.querySelector(`[data-geo-frag="${CSS.escape(key)}"] .hq-pic`);
  if (!pic || !sym) return;
  for (const h of document.querySelectorAll(`[data-hq-hero="${CSS.escape(sym)}"]`)) h.innerHTML = pic.innerHTML.replace('<svg ', '<svg preserveAspectRatio="xMidYMid slice" ');
}
const frag = (key, fn) => { frags.set(key, fn); if (!geo || Date.now() - at > MAX_AGE) loadGeo(); return fn(); };

// ---------------------------------------------------------------- große Karte
/** Karte mit Ebenen (Kennung id eindeutig je Seite); opts: {layers, focus, sites} */
export function mapHtml(id, opts = {}) {
  if (!st.has(id)) st.set(id, { layer: opts.layers?.[0] ?? 'firmen', sel: null });
  st.get(id).opts = opts;
  return frag(`map:${id}`, () => {
    const s = st.get(id);
    const body = geo ? wiboMapHtml(geo, { ...s.opts, id }, { ...s, wx: mapWxOn(), photo: (k) => regionPhotoHtml(id, k) }) : '<p class="muted small map-load">Karte wird geladen …</p>';
    return `<div class="map-host" data-geo-frag="map:${id}">${body}</div>`;
  });
}
// ---------------------------------------------------------------- Ortsbilder
/** Ansichten einer Region (imageprompt.js ORT_VIEWS) mit Namen und Bildbeschreibung */
const VIEWS = [['landschaft', 'Landschaft', 'typische Landschaft'], ['ort', 'Ort', 'typisches Ortsbild'], ['wirtschaft', 'Wirtschaft', 'typische Wirtschaft']];
/**
 * Foto oben in der Detailtafel einer Region (geo.places.regions): eine der drei Ansichten, ohne eigene Wahl die des Spieltags
 * (wechselt täglich), mit kleinen Knöpfen zum Umschalten. Kein Foto, Fotos am Gerät aus oder Foto lädt nicht: nichts.
 */
function regionPhotoHtml(id, k) {
  const ph = geo?.places?.regions?.[k], R = REGIONS[k];
  const avail = VIEWS.filter(([v]) => genUsable(ph?.[v]));
  if (!avail.length || !R) return '';
  const want = st.get(id)?.pv?.[k], def = VIEWS[(Number(geo?.day) || 0) % VIEWS.length][0];
  const cur = avail.find(([v]) => v === want) ?? avail.find(([v]) => v === def) ?? avail[0];
  const btns = avail.length > 1 ? `<span class="map-pv" role="group" aria-label="Ansicht des Fotos">${avail.map(([v, l]) => `<button type="button" class="map-pvb" data-act="mapPhoto" data-map="${esc(id)}" data-reg="${esc(k)}" data-view="${v}" aria-pressed="${v === cur[0]}">${esc(l)}</button>`).join('')}</span>` : '';
  return `<figure class="map-photo" data-gen-box="">${genImgHtml(ph[cur[0]], { cls: 'map-photo-img', label: `Foto: ${cur[2]} der Region ${R.label}` })}<figcaption class="small"><span class="muted">${esc(cur[1])} · KI-Bild</span>${btns}</figcaption></figure>`;
}
/** Bild der Stadt des Firmensitzes (geo.places.towns) neben dem Lageplan; sonst '' */
function townPhotoHtml(town) {
  const file = town ? geo?.places?.towns?.[town] : null;
  if (!genUsable(file)) return '';
  return `<figure class="hq-town" data-gen-box="">${genImgHtml(file, { cls: 'hq-town-img', label: `Ortsbild von ${town}` })}<figcaption class="small muted">${esc(town)} · KI-Bild</figcaption></figure>`;
}

/** Detailtafel unter der Karte (schmale Ansicht) ins Bild holen, falls sie fast unter dem Bildschirmrand liegt */
function showPanel(id) {
  const p = document.querySelector(`[data-geo-frag="map:${CSS.escape(id)}"] .map-panel`);
  if (!p) return;
  const r = p.getBoundingClientRect(), H = window.innerHeight;
  if (r.top > H - 120) p.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function redraw(id, focusSel = null) {
  const el = document.querySelector(`[data-geo-frag="map:${CSS.escape(id)}"]`);
  const fn = frags.get(`map:${id}`);
  if (!el || !fn) return;
  el.outerHTML = fn();
  if (focusSel) document.querySelector(`[data-geo-frag="map:${CSS.escape(id)}"] ${focusSel}`)?.focus({ preventScroll: true });
}
/**
 * Dialog „Karte von Wiborien“ mit allen Ebenen, groß und zoombar. o: {sel (Region: gewählt und herangezoomt),
 * focus (Kürzel der Firma, Nadel)}
 */
export function openMap(layer = 'firmen', o = {}) {
  const id = 'mapDlg';
  const sel = REGIONS[o.sel] ? o.sel : null;
  st.set(id, { layer, sel });
  setMapView(id, sel ? regionView(sel, 2) : null);
  openModal(`<h2 class="map-dlg-h">Karte von Wiborien</h2>${mapHtml(id, { layers: ['firmen', 'stimmung', 'wahl', 'energie'], focus: o.focus || null })}`, { wide: true, cls: 'map-modal' });
}

// ---------------------------------------------------------------- Lageplan und Firmensitz
/** Firma in den Kartendaten (falls geladen) */
const geoFirm = (sym) => geo?.firms?.find((f) => f.sym === sym) ?? null;
/** kleiner Lageplan: Sitz der Firma (Nadel) und Regionen ihrer Standorte */
export function locatorHtml({ sym = '', region = null, sites = [] } = {}) {
  const f = sym ? geoFirm(sym) : null;
  const regs = [...new Set([...(f?.sites ?? []).map((x) => x.region), ...sites.map(regionOfLabel).filter(Boolean), f?.region ?? region].filter((x) => REGIONS[x]))];
  return wiboMapSvg(geo ?? { firms: f ? [f] : [] }, { id: `loc${String(sym).replace(/\W/g, '')}`, compact: true, focus: f ? sym : null, sites: regs, wh: f?.wh ?? [] });
}
/**
 * Foto des Firmensitzes vom Bildmodell (imagegen.js, Art „Firmensitze“): f.himg {day} gehört zum Zustand der Firma in den
 * Kartendaten. Nur, wenn die Zeichnung denselben Zustand zeigt (Stufe, Krise, Baustelle); immer das Tagfoto, zu jeder
 * Uhrzeit (Nachtfotos gibt es seit 0.219 nicht mehr). → Dateiname oder null
 */
function hqPhoto(f, stage, crisis, build) {
  const h = f?.himg;
  if (!h || f.stage !== stage || !!f.crisis !== !!crisis || (!crisis && !!f.build !== !!build)) return null;
  return genUsable(h.day) ? { file: h.day, w: h.w } : null;
}
/**
 * Firmensitz mit Lageplan. o: {sym, name, sector, hq (Sitz), mark, tier (Stufenname oder Zahl), status, employees,
 * mcap, w10, crisis, build, sites (Regionen oder Bezeichnungen), player, cls, title, hero (Kopfbild im Cockpit statt Bild mit Seitenteil)}
 */
export function hqFigHtml(o) {
  const key = `hq:${o.sym}:${o.cls ?? ''}`;
  return frag(key, () => {
    const f = geoFirm(o.sym);
    const region = f?.region ?? regionOfLabel(o.sites?.[0]) ?? regionOfHq(o.hq, o.sector);
    const tier = typeof o.tier === 'string' ? tierIdx(o.tier) : o.tier;
    const stage = f?.stage ?? hqStage({ tier, status: o.status, employees: o.employees ?? 0, mcap: o.mcap ?? 0, w10: o.w10, player: o.player });
    const logo = o.sym ? markSvg(o.sym, o.name ?? '', o.mark !== undefined || o.sector ? { mark: o.mark ?? null, sector: o.sector } : {}) : null;
    let brand = null;
    try { brand = markColor(o.sym, o.name ?? '', o.mark !== undefined || o.sector ? { mark: o.mark ?? null, sector: o.sector } : {}); } catch { /* egal */ }
    const crisis = o.crisis ?? f?.crisis ?? false, build = o.build ?? f?.build ?? false, art = geo?.weather?.[region]?.art ?? null;
    const tod = hqTod(), photo = hqPhoto(f, stage, crisis, build);
    const kindLbl = firmKindLabel({ stage, sector: o.sector });   // wie das Bild: Industrie ab Stufe 2 ein Werk
    const label = `Firmensitz ${o.name ?? o.sym ?? ''}: ${kindLbl}${crisis ? ', eingerüstet' : ''}${build ? ', mit Baustelle' : ''}`;
    const plan = () => firmPlan({ seed: o.seed ?? o.sym, stage, sector: o.sector, crisis, build, tod, weather: weatherOf(art), brand, logo, label: o.sym });
    // Foto vom Bildmodell (ohne Wetterebene; lädt es nicht, zeichnet ill.js den Plan); sonst Stufe 3 (Szene wie die
    // Nachrichtenbilder: Perspektive, Licht nach Tageszeit und Wetter, bewegtes Wetter und Bewegtbild im großen Bild);
    // ohne Canvas bzw. Blob-URLs die einfache Zeichnung (art/hq.js)
    // Spielerfirma mit eingeschaltetem Bildmodell: Foto über einer ruhigen Fläche in Firmenfarbe, nie die Zeichnung
    const sizes = o.hero ? '(max-width: 760px) 100vw, 1240px' : '(max-width: 760px) 100vw, 640px';
    const svg = o.player && (photo || photosOn('hq'))
      ? `${calmHtml({ sym: o.sym, name: o.name, mark: o.mark, sector: o.sector }, { logo: o.hero ? 0 : 64 })}${photo ? genImgHtml(photo.file, { cls: 'hq-svg', label, w: photo.w, sizes }) : ''}`
      : photo
      ? illHtml({ ...plan(), gimg: photo.file, gw: photo.w, gtod: 'day' }, { cls: 'hq-svg', big: true, label, sizes })
      : rasterOk
        ? illHtml(plan(), { cls: 'hq-svg', big: true, label })
        : hq({ seed: o.seed ?? o.sym, stage, sector: o.sector, crisis, build, phase: tod, after: null, weather: art, brand, logo, label: o.sym, name: o.name });
    const R = REGIONS[region];
    // Kopfbild im Cockpit von „Meine Firma“: Bild über die volle Breite, Lageplan klein in der Ecke
    if (o.hero) return `<figure class="hq-hero" data-geo-frag="${key}"><div class="hq-hero-pic">${svg}</div>
      <button type="button" class="hq-hero-map" data-act="wiboMapOpen" data-reg="${esc(region ?? '')}" data-sym="${esc(o.sym ?? '')}" aria-label="${esc(`Lage ${R ? R.dat : 'der Firma'}: Karte von Wiborien groß öffnen`)}">${locatorHtml({ sym: o.sym, region, sites: o.sites ?? [] })}</button>${photo ? '<figcaption>KI-Bild</figcaption>' : ''}</figure>`;
    const sites = (f?.sites ?? []).length > 1 ? f.sites.filter((x) => !x.main).map((x) => REGIONS[x.region]?.short).filter(Boolean) : (o.sites ?? []).slice(1);
    return `<figure class="hq-fig ${o.cls ?? ''}" data-geo-frag="${key}"><div class="hq-pic">${svg}</div>
      <div class="hq-side"><div class="hq-loc" data-act="wiboMapOpen" data-reg="${esc(region ?? '')}" data-sym="${esc(o.sym ?? '')}" title="Karte groß öffnen">${locatorHtml({ sym: o.sym, region, sites: o.sites ?? [] })}</div>
      <div class="hq-info"><figcaption class="small"><b>${esc(kindLbl)}</b>${R ? ` ${esc(R.dat)}` : ''}${sites.length ? `<span class="muted"> · weitere Standorte: ${esc(sites.join(', '))}</span>` : ''}${(o.crisis ?? f?.crisis) ? '<span class="down"> · in der Krise</span>' : ''}${(o.build ?? f?.build) ? '<span class="muted"> · Baustelle</span>' : ''}${photo ? '<span class="muted hq-ki"> · KI-Bild</span>' : ''}</figcaption>${factsHtml(o, f, sites)}${townPhotoHtml(f?.hq ?? o.hq ?? null)}
      <button type="button" class="btn ghost small hq-mapbtn" data-act="wiboMapOpen" data-reg="${esc(region ?? '')}" data-sym="${esc(o.sym ?? '')}" aria-label="Karte von Wiborien groß öffnen">Karte groß</button></div></div></figure>`;
  });
}
/** kurze Eckdaten neben dem Bild (nur breit sichtbar) */
function factsHtml(o, f, sites) {
  const rows = [];
  if (o.employees > 0) rows.push(['Mitarbeitende', Number(o.employees).toLocaleString('de-DE')]);
  const n = Math.max((f?.sites ?? []).length, (o.sites ?? []).length, 1);
  rows.push(['Standorte', n === 1 ? '1 (nur Firmensitz)' : String(n)]);
  return `<dl class="hq-facts small">${rows.map(([k, v]) => `<dt class="muted">${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- Wetterebene (Wahl je Gerät)
const mapWxOn = () => store.get('mapWx', true) !== false;
/** Wetterebene aller Karten ein- oder ausblenden, ohne neu zu zeichnen (Ausschnitt und Fokus bleiben) */
function toggleMapWx() {
  const on = !mapWxOn();
  store.set('mapWx', on);
  for (const k of document.querySelectorAll('wibo-karte')) k.classList.toggle('wx-off', !on);
  for (const b of document.querySelectorAll('.map-wxb')) b.setAttribute('aria-pressed', String(on));
  for (const l of document.querySelectorAll('[data-zoom-live]')) l.textContent = on ? 'Wetterebene eingeblendet' : 'Wetterebene ausgeblendet';
}

// ---------------------------------------------------------------- Bedienung
let inited = false;
export function initKarte() {
  if (inited) return;
  inited = true;
  // Foto des Firmensitzes fertig, verworfen oder Zustand gewechselt (imagegen.js): Kartendaten und Bild ohne Neuladen
  on('hqImg', (m) => {
    const f = geoFirm(String(m?.sym ?? ''));
    if (!f) return;
    if (typeof m.himg?.day === 'string') f.himg = { day: m.himg.day, ...(m.himg.w ? { w: m.himg.w } : {}) }; else delete f.himg;
    refresh(`hq:${f.sym}:`);
  });
  // Ortsbild fertig oder verworfen (imagegen.js): Kartendaten, offene Detailtafel der Region bzw. Firmensitze ohne Neuladen
  on('placeImg', (m) => {
    if (!geo) return;
    const p = (geo.places ??= { regions: {}, towns: {} });
    const file = typeof m?.file === 'string' ? m.file : null;
    if (REGIONS[m?.region] && VIEWS.some(([v]) => v === m.view)) {
      const e = (p.regions[m.region] ??= {});
      if (file) e[m.view] = file; else delete e[m.view];
      for (const [id, s] of st) if (s.sel === m.region) redraw(id);
    } else if (typeof m?.town === 'string' && m.town) {
      if (file) p.towns[m.town] = file; else delete p.towns[m.town];
      refresh('hq:');
    }
  });
  // Fotos am Gerät an- oder abgeschaltet: Firmensitze und offene Detailtafeln neu
  document.addEventListener('wibo:genphoto', () => { refresh('hq:'); for (const [id, s] of st) if (s.sel) redraw(id); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-act="mapLayer"], [data-act="mapReg"], [data-act="wiboMapOpen"], [data-act="mapWx"], [data-act="mapPhoto"]');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.act === 'mapWx') { toggleMapWx(); return; }
    if (a.dataset.act === 'wiboMapOpen') { openMap(a.dataset.layer || 'firmen', { sel: a.dataset.reg, focus: a.dataset.sym }); return; }
    const s = st.get(a.dataset.map);
    if (!s) return;
    if (a.dataset.act === 'mapPhoto') { s.pv = { ...s.pv, [a.dataset.reg]: a.dataset.view }; redraw(a.dataset.map, `.map-pvb[data-view="${a.dataset.view}"]`); return; }
    if (a.dataset.act === 'mapLayer') { s.layer = a.dataset.layer; redraw(a.dataset.map, `[data-act="mapLayer"][data-layer="${a.dataset.layer}"]`); }
    else {
      const r = a.dataset.reg || null, fromList = !!a.closest('.map-rank'), prev = s.sel;
      s.sel = s.sel === r ? null : r;
      // Fokus: nach Wahl aus der Übersicht auf die Tafel, nach Schließen der Tafel auf die Zeile der Übersicht
      redraw(a.dataset.map, s.sel ? (fromList ? '.map-panel .map-x' : `.map-reg[data-reg="${r}"]`) : (r ? `.map-reg[data-reg="${r}"]` : `.map-rk[data-reg="${prev}"]`));
      if (s.sel) showPanel(a.dataset.map);
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.map-reg[data-act="mapReg"]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    if (e.key === 'Escape' && e.target.closest?.('.map-wrap')) {
      const w = e.target.closest('.map-wrap'), s = st.get(w.id);
      if (s?.sel) { e.preventDefault(); e.stopPropagation(); s.sel = null; redraw(w.id); }
    }
  });
}
