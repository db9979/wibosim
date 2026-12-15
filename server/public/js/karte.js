// Karte von Wiborien und Firmensitz-Illustration in den Seiten: lädt die Kartendaten (Aktion „geo“, kurz
// zwischengespeichert), liefert Karten als HTML-Text (mapHtml: Politik, Dialog „Karte von Wiborien“ aus „Mein Tag“),
// den kleinen Lageplan (locatorHtml) und das Bild des Firmensitzes samt Lageplan (hqFigHtml: Firmenporträt,
// öffentliche Firmenansicht, Meine Firma). Alle Bausteine sind reine Texte mit Zustand in diesem Modul, damit das
// Neuzeichnen der Seiten (patch/morph) sie nicht zurücksetzt; nach dem Laden der Daten werden Platzhalter ersetzt.
import { hqTod } from './daytime.js';
import { S } from './state.js';
import { request } from './net.js';
import { openModal } from './ui.js';
import { markSvg, markColor } from './logos.js';
import { wiboMapHtml, wiboMapSvg, regionView } from './art/map.js';
import { setMapView } from './mapzoom.js';   // Zoom und Verschieben (Element wibo-karte)
import { hq, todOf, hqStage, tierIdx } from './art/hq.js';
import { illHtml } from './art/ill.js';   // Stufe 3: Firmensitz als gerastertes Foto-Bild (wie Nachrichtenbilder)
import { rasterOk } from './art/v3/raster.js';
import { planScene } from './art/scene.js';
import { MOTIFS } from './art/motifs/index.js';
import { sitzPlan } from './art/v3/sitz.js';
import { REGIONS, regionOfHq, regionOfLabel } from './art/geodata.js';
import { onRelief } from './art/relief.js';   // Gelände der Karte: sobald gerechnet, Karten neu zeichnen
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
function refresh() {
  for (const el of document.querySelectorAll('[data-geo-frag]')) {
    const fn = frags.get(el.dataset.geoFrag);
    if (fn) el.outerHTML = fn();
  }
}
onRelief(() => refresh());
const frag = (key, fn) => { frags.set(key, fn); if (!geo || Date.now() - at > MAX_AGE) loadGeo(); return fn(); };

// ---------------------------------------------------------------- große Karte
/** Karte mit Ebenen (Kennung id eindeutig je Seite); opts: {layers, focus, sites} */
export function mapHtml(id, opts = {}) {
  if (!st.has(id)) st.set(id, { layer: opts.layers?.[0] ?? 'firmen', sel: null });
  st.get(id).opts = opts;
  return frag(`map:${id}`, () => {
    const s = st.get(id);
    const body = geo ? wiboMapHtml(geo, { ...s.opts, id }, { ...s, wx: mapWxOn() }) : '<p class="muted small map-load">Karte wird geladen …</p>';
    return `<div class="map-host" data-geo-frag="map:${id}">${body}</div>`;
  });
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
  return wiboMapSvg(geo ?? { firms: f ? [f] : [] }, { id: `loc${String(sym).replace(/\W/g, '')}`, compact: true, focus: f ? sym : null, sites: regs });
}
/**
 * Firmensitz mit Lageplan. o: {sym, name, sector, hq (Sitz), mark, tier (Stufenname oder Zahl), status, employees,
 * mcap, w10, crisis, build, sites (Regionen oder Bezeichnungen), player, cls, title}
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
    const crisis = o.crisis ?? f?.crisis ?? false, build = o.build ?? f?.build ?? false, weather = geo?.weather?.[region]?.art ?? null, phase = hqTod();
    const svg = rasterOk
      ? sitzIll({ sym: o.sym, name: o.name, seed: o.seed ?? o.sym, stage, sector: o.sector, region, crisis, build, weather, phase, mark: o.mark })
      : hq({ seed: o.seed ?? o.sym, stage, sector: o.sector, crisis, build, phase, after: null, weather, brand, logo, label: o.sym, name: o.name });
    const R = REGIONS[region];
    const sites = (f?.sites ?? []).length > 1 ? f.sites.filter((x) => !x.main).map((x) => REGIONS[x.region]?.short).filter(Boolean) : (o.sites ?? []).slice(1);
    return `<figure class="hq-fig ${o.cls ?? ''}" data-geo-frag="${key}"><div class="hq-pic">${svg}</div>
      <div class="hq-side"><div class="hq-loc" data-act="wiboMapOpen" data-reg="${esc(region ?? '')}" data-sym="${esc(o.sym ?? '')}" title="Karte groß öffnen">${locatorHtml({ sym: o.sym, region, sites: o.sites ?? [] })}</div>
      <div class="hq-info"><figcaption class="small"><b>${esc(['Garage', 'Kleines Büro', 'Bürohaus', 'Hochhaus', 'Campus'][stage])}</b>${R ? ` ${esc(R.dat)}` : ''}${sites.length ? `<span class="muted"> · weitere Standorte: ${esc(sites.join(', '))}</span>` : ''}${(o.crisis ?? f?.crisis) ? '<span class="down"> · in der Krise</span>' : ''}${(o.build ?? f?.build) ? '<span class="muted"> · Baustelle</span>' : ''}</figcaption>${factsHtml(o, f, sites)}
      <button type="button" class="btn ghost small hq-mapbtn" data-act="wiboMapOpen" data-reg="${esc(region ?? '')}" data-sym="${esc(o.sym ?? '')}" aria-label="Karte von Wiborien groß öffnen">Karte groß</button></div></div></figure>`;
  });
}
const STAGE_TXT = ['Garage', 'kleines Bürohaus', 'Bürohaus', 'Hochhaus', 'Campus'];
/**
 * Firmensitz in der 3D-Illustration (art/v3/sitz.js, gerastert und wie ein Foto entwickelt, siehe ill.js): Stufe,
 * Branche, Kulisse der Region, echte Tageszeit, Wetter der Region, Baukran bei laufenden Projekten, Logo und Kürzel
 */
function sitzIll(o) {
  let logo = null;
  try { logo = o.sym ? markSvg(o.sym, o.name ?? '', o.mark !== undefined || o.sector ? { noImg: true, mark: o.mark ?? null, sector: o.sector } : { noImg: true }) : null; } catch { /* ohne Logo */ }
  const p = sitzPlan(planScene, MOTIFS, { seed: o.seed, stage: o.stage, sector: o.sector, region: o.region, phase: o.phase, weather: o.weather, crisis: o.crisis, build: o.build, logo, ticker: o.sym || null });
  const R = REGIONS[o.region];
  const label = `Firmensitz von ${o.name ?? o.sym}: ${STAGE_TXT[p.sitz.stage]}${R ? ` ${R.dat}` : ''}${o.build ? ', mit Baukran' : ''}`;
  return illHtml(p, { cls: 'hq-ill', label });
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
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-act="mapLayer"], [data-act="mapReg"], [data-act="wiboMapOpen"], [data-act="mapWx"]');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.act === 'mapWx') { toggleMapWx(); return; }
    if (a.dataset.act === 'wiboMapOpen') { openMap(a.dataset.layer || 'firmen', { sel: a.dataset.reg, focus: a.dataset.sym }); return; }
    const s = st.get(a.dataset.map);
    if (!s) return;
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
