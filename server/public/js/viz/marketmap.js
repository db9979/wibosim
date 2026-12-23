// Marktkarte im Browser: Kacheln je Aktie nach Branche (Fläche = Börsenwert, Farbe = Tagesveränderung). Einmal
// aufbauen, danach bei jedem Kurs nur Farbe und Text der Kacheln ändern; neu angeordnet wird nur bei anderer Größe,
// anderen Werten im Markt oder einem neuen Handelstag. ETFs, Anleihen, Rohstoffe, Devisen und Krypto fehlen bewusst:
// Sie haben keinen Börsenwert, der mit Aktien vergleichbar wäre (Fläche), und stehen in der Liste.
// Eingebaut in „Handel“ (Umschalter „Liste | Karte“ in der Marktspalte) und als kompakte Karte „Markt heute“ in „Mein Tag“.
import { S, sub } from '../state.js';
import { store } from '../util.js';
import { heatLayout, MORE } from './treemap.js';
import { heatFill, textColor as textOn } from '../tvcore.js';
import { heatCb } from '../heatpref.js';

const HEAT_MAX = 3;   // ab ±3 % volle Farbe

const NS = 'http://www.w3.org/2000/svg';
const theme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
const heatColor = (v, th, cb) => heatFill(v, { theme: th, cb, max: HEAT_MAX });
const pctTxt = (x) => (Number.isFinite(x) ? `${x > 0.005 ? '+' : x < -0.005 ? '−' : '±'}${Math.abs(x).toFixed(Math.abs(x) >= 10 ? 1 : 2).replace('.', ',')} %` : '–');
const eurC = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(1).replace('.', ',')} Mrd. €` : x >= 1e6 ? `${(x / 1e6).toFixed(0)} Mio. €` : `${Math.round(x).toLocaleString('de-DE')} €`);
const secName = (k) => (k === MORE ? 'Weitere' : S.info?.sectors?.[k]?.name ?? k);
const el = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
const stocks = () => S.tickers.filter((t) => t.kind === 'stock' && t.mcap > 0);

/** mit Marktwert gewichtete Veränderung einer Gruppe */
function avgChg(list) {
  let a = 0, w = 0;
  for (const t of list) if (Number.isFinite(t.change)) { a += t.change * t.mcap; w += t.mcap; }
  return w ? a / w : 0;
}

/** Text auf Breite kürzen (grobe Zeichenbreite, kein Messen nötig) */
const fit = (s, px, cw) => { const n = Math.floor(px / cw); return s.length <= n ? s : n > 2 ? `${s.slice(0, n - 1)}…` : ''; };

/**
 * Marktkarte in ein Element setzen.
 * @param {HTMLElement} host @param {{compact?: boolean, moreAct?: Record<string, string>, height?: (w: number) => number}} opt
 */
export function createMarketMap(host, { compact = false, moreAct = { act: 'vzMapList' }, height = null } = {}) {
  const st = { key: '', tiles: new Map(), groups: [], svg: null, w: 0, h: 0, theme: '' };
  host.classList.add('vz-heat');
  if (compact) host.classList.add('vz-heat-c');
  const narrow = () => matchMedia('(max-width: 760px)').matches;
  const dims = () => {
    const w = Math.floor(host.clientWidth);
    // feste Höhe (nach Breite) oder die Höhe, die das Layout dem Element gibt (Marktspalte am Desktop)
    const fixed = height ? height(w) : 0;
    if (fixed && host.style.height !== `${fixed}px`) host.style.height = `${fixed}px`;
    if (!fixed && host.style.height) host.style.height = '';
    const hh = fixed || Math.floor(host.clientHeight) || Math.round(w * 0.9);
    return [w, Math.max(120, hh)];
  };

  function layout() {
    const [w, h] = dims();
    if (w < 80) return false;
    const list = stocks();
    const key = `${w}x${h}|${S.market?.day ?? ''}|${list.map((t) => t.symbol).sort().join(',')}`;
    if (key === st.key && st.svg?.isConnected) return true;
    st.key = key; st.w = w; st.h = h;
    // Handy: Kacheln groß genug zum Tippen; Desktop (Maus): kleinere Kacheln, damit weniger unter „Weitere“ landet
    const minW = compact ? 50 : narrow() ? 46 : 34, minH = compact ? 34 : narrow() ? 34 : 24;
    const L = heatLayout(list.map((t) => ({ sym: t.symbol, sector: t.sector, v: t.mcap })), { w, h, minW, minH, gap: 2, head: compact ? 15 : 17, hard: compact || narrow() ? 32 : 0 });
    const svg = el('svg', { class: 'vz-heat-svg', viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'group', 'aria-label': `Marktkarte: ${list.length} Aktien nach Branche, Fläche nach Börsenwert, Farbe nach Veränderung heute` });
    st.tiles.clear(); st.groups = [];
    for (const g of L.groups) {
      const gg = el('g', { class: 'vz-grp' });
      if (g.key === MORE) {
        const t = el('g', { class: 'vz-tile vz-more', tabindex: 0, role: 'button', 'data-k': 'vz-more' });
        for (const [k, v] of Object.entries(moreAct)) t.dataset[k] = v;
        const r = el('rect', { x: g.x + 1, y: g.y + 1, width: Math.max(0, g.w - 2), height: Math.max(0, g.h - 2), rx: 3 });
        const t1 = el('text', { class: 'vz-t1', x: g.x + 6, y: g.y + 15 }), t2 = el('text', { class: 'vz-t2', x: g.x + 6, y: g.y + 29 });
        const ti = el('title');
        t.append(r, t1, t2, ti);
        gg.append(t);
        st.groups.push({ key: MORE, syms: L.more, rect: r, t1, t2, ti, g, tile: t });
      } else {
        let hd = null;
        if (g.head) { hd = el('text', { class: 'vz-gh', x: g.x + 4, y: g.y + (compact ? 11 : 12.5) }); gg.append(hd); }
        st.groups.push({ key: g.key, syms: g.tiles.map((x) => x.sym), hd, g });
        for (const tl of g.tiles) {
          const t = el('g', { class: 'vz-tile', tabindex: 0, role: 'button', 'data-act': 'sym', 'data-sym': tl.sym, 'data-k': `vz-${tl.sym}` });
          const r = el('rect', { x: tl.x, y: tl.y, width: tl.w, height: tl.h, rx: 3 });
          t.append(r);
          const big = tl.h >= 34 && tl.w >= 40;
          const fs = Math.max(10, Math.min(compact ? 15 : 17, Math.min(tl.w / 4.2, tl.h / 2.6)));
          let t1 = null, t2 = null;
          if (tl.w >= 30 && tl.h >= 16) {
            const cy = tl.y + tl.h / 2;
            t1 = el('text', { class: 'vz-t1', x: tl.x + tl.w / 2, y: big ? cy - 1 : cy + fs * 0.35, 'font-size': fs.toFixed(1) });
            t1.textContent = fit(tl.sym, tl.w - 6, fs * 0.66);
            t.append(t1);
            if (big) { t2 = el('text', { class: 'vz-t2', x: tl.x + tl.w / 2, y: cy + fs * 0.85, 'font-size': Math.max(9.5, fs * 0.72).toFixed(1) }); t.append(t2); }
          }
          const ti = el('title');
          t.append(ti);
          gg.append(t);
          st.tiles.set(tl.sym, { rect: r, t1, t2, ti, tile: t, last: null });
        }
      }
      svg.append(gg);
    }
    host.replaceChildren(svg);
    st.svg = svg;
    st.theme = '';
    return true;
  }

  function paintTiles() {
    const th = theme();
    const cb = heatCb();
    const look = `${th}|${cb}`;
    const force = look !== st.theme;
    st.theme = look;
    const tm = S.tickerMap;
    for (const [sym, x] of st.tiles) {
      const t = tm.get(sym);
      if (!t) continue;
      const sig = `${t.change}|${t.last}`;
      if (!force && sig === x.last) continue;
      x.last = sig;
      const bg = heatColor(t.change, th, cb), fg = textOn(bg);
      x.rect.setAttribute('fill', bg);
      if (x.t1) x.t1.setAttribute('fill', fg);
      if (x.t2) { x.t2.setAttribute('fill', fg); x.t2.textContent = pctTxt(t.change); }
      const label = `${t.symbol} ${t.name}: ${pctTxt(t.change)} heute, Börsenwert ${eurC(t.mcap)}`;
      x.ti.textContent = label;
      x.tile.setAttribute('aria-label', `${label}. Öffnen`);
    }
    for (const g of st.groups) {
      const list = g.syms.map((s) => tm.get(s)).filter(Boolean);
      const a = avgChg(list);
      if (g.key === MORE) {
        const bg = heatColor(a, th, cb), fg = textOn(bg);
        g.rect.setAttribute('fill', bg);
        g.t1.setAttribute('fill', fg); g.t2.setAttribute('fill', fg);
        g.t1.textContent = fit(`Weitere ${list.length} · ${pctTxt(a)}`, g.g.w - 10, 7);
        g.t2.textContent = g.g.h >= 36 ? fit(list.map((t) => t.symbol).join(' · '), g.g.w - 10, 6.6) : '';
        const label = `Weitere ${list.length} kleinere Aktien (${list.slice(0, 6).map((t) => t.symbol).join(', ')}${list.length > 6 ? ' …' : ''}): im Schnitt ${pctTxt(a)}. In der Liste ansehen`;
        g.ti.textContent = label;
        g.tile.setAttribute('aria-label', label);
      } else if (g.hd) {
        g.hd.textContent = fit(`${secName(g.key)} ${pctTxt(a)}`, g.g.w - 8, compact ? 6.2 : 6.6);
      }
    }
  }

  function update() {
    if (!host.isConnected || !host.offsetParent) return;
    if (!S.tickers.length) return;
    if (layout()) paintTiles();
  }

  // Tastatur: Enter/Leertaste lösen den Klick der Kachel aus (die Aktionen hören auf „click“)
  host.addEventListener('keydown', (e) => {
    const t = e.target.closest?.('.vz-tile');
    if (!t || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    t.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  if (typeof ResizeObserver !== 'undefined') {
    let raf = 0;
    new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); }).observe(host);
  }
  const recolor = () => {
    const lg = host.parentElement?.querySelector('.vz-legend');
    if (lg) lg.outerHTML = legendHtml({ compact });
    update();
  };
  document.addEventListener('wibo:theme', recolor);
  document.addEventListener('wibo:heat', recolor);
  sub('market', update);
  return { update, state: st };
}

/** Farblegende (HTML): Verlauf von −3 % bis +3 % und was die Fläche bedeutet */
export function legendHtml({ compact = false } = {}) {
  const th = theme(), cb = heatCb();
  const stops = [-HEAT_MAX, -HEAT_MAX / 2, -0.5, 0, 0.5, HEAT_MAX / 2, HEAT_MAX].map((v, i, a) => `${heatColor(v, th, cb)} ${((i / (a.length - 1)) * 100).toFixed(0)}%`).join(', ');
  return `<div class="vz-legend${compact ? ' vz-legend-c' : ''}" aria-hidden="true"><span class="vz-lg-s"><span class="vz-lg-bar" style="background:linear-gradient(90deg, ${stops})"></span>
    <span class="vz-lg-t"><span>−${HEAT_MAX} %</span><span>0</span><span>+${HEAT_MAX} %</span></span></span>${compact ? '' : '<small class="muted">Fläche = Börsenwert · Farbe = heute</small>'}</div>`;
}

// ================================================================ Handel: Umschalter „Liste | Karte“
let mode = store.get('vzMktMode', 'list') === 'map' ? 'map' : 'list';
let tradeMap = null;

function applyMode(col) {
  col.classList.toggle('vz-map-on', mode === 'map');
  for (const b of col.querySelectorAll('[data-act="vzMode"]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  if (mode === 'map') requestAnimationFrame(() => { col.querySelector('.vz-legend-wrap').innerHTML = legendHtml(); tradeMap?.update(); });
}

/** einmal beim Start (trade.js): Umschalter und Kartenfläche in die Marktspalte setzen */
export function initMarketMap() {
  const col = document.getElementById('marketCol');
  if (!col || col.querySelector('.vz-mode')) return;
  const strip = document.getElementById('idxStrip');
  strip?.insertAdjacentHTML('afterend', `<div class="seg mini vz-mode" role="group" aria-label="Darstellung der Werte" data-nofeedback>
    <button type="button" data-act="vzMode" data-mode="list" aria-pressed="true">Liste</button><button type="button" data-act="vzMode" data-mode="map" aria-pressed="false">Karte</button></div>`);
  const body = col.querySelector('.body.scroll');
  body?.insertAdjacentHTML('afterend', '<div class="vz-heat-box"><div class="vz-heat-host" id="vzHeat"></div><div class="vz-legend-wrap"></div></div>');
  tradeMap = createMarketMap(document.getElementById('vzHeat'), {
    // Handy: Höhe nach Breite (die Spalte wächst mit dem Inhalt); Desktop: Platz der Spalte
    height: (w) => (matchMedia('(max-width: 760px)').matches ? Math.round(Math.min(640, Math.max(320, w * 1.45))) : 0),
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-act="vzMode"], [data-act="vzMapList"]');
    if (!a) return;
    mode = a.dataset.act === 'vzMapList' ? 'list' : a.dataset.mode === 'map' ? 'map' : 'list';
    store.set('vzMktMode', mode);
    applyMode(col);
    // „Weitere“ aus „Mein Tag“: zur Marktliste wechseln (über den sichtbaren Menüknopf – die Kachel ist kein HTML-Knopf)
    if (a.dataset.act === 'vzMapList' && !col.offsetParent) {
      const nav = [...document.querySelectorAll('[data-act="view"][data-view="markt"]')].filter((x) => x instanceof HTMLElement);
      (nav.find((x) => x.offsetParent !== null) ?? nav[0])?.click();
    }
  });
  applyMode(col);
}

// ================================================================ Mein Tag: Karte „Markt heute“
let todayMap = null;
/** Karte „Markt heute“ in today.js: Gerüst einmal anlegen, danach nur aktualisieren */
export function mountTodayMap(slot) {
  if (!slot) return;
  if (!slot.querySelector('.vz-heat-host')) {
    slot.innerHTML = `<section class="card vz-today" aria-label="Markt heute"><h2 class="card-h"><span class="ch-t">Markt heute</span>
      <span class="ch-acts"><button type="button" class="btn ghost small" data-act="view" data-view="markt">Alle Werte</button></span></h2>
      <div class="body"><div class="vz-heat-host" id="vzHeatToday"></div>${legendHtml({ compact: true })}</div></section>`;
    todayMap = createMarketMap(slot.querySelector('.vz-heat-host'), {
      compact: true, moreAct: { act: 'vzMapList' },
      height: (w) => Math.round(w < 500 ? Math.max(240, w * 0.78) : Math.min(300, Math.max(220, w * 0.3))),
    });
  }
  requestAnimationFrame(() => todayMap?.update());
}
