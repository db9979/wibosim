// Handelsansicht „Heatmap“: Treemap nach Branche (squarified, viz/treemap.js). Fläche nach Börsenwert, Umsatz oder
// eigener Position; Farbe nach Veränderung heute, über eine Woche, einen Monat oder die Saison (Bezugskurse aus der
// Aktion „mstats“). Rot/Grün oder – für Rot-Grün-Schwäche – Blau/Orange; die Prozentzahl steht immer in der Kachel,
// die Schrift wählt ihre Farbe nach Kontrast (beide Farbschemata). Klick: Details zum Wert, Doppelklick: Ticket mit
// „Kaufen“. Neu angeordnet wird nur bei anderer Größe, anderer Auswahl oder alle 30 s; jeder Takt färbt nur um.
import { S, activePortfolio } from './state.js';
import { esc, kurs, int, num, pct, eur } from './util.js';
import { setHeatCb } from './heatpref.js';   // eine Farbwahl für alle Karten
import { groupedTreemap } from './viz/treemap.js';
import { PERIODS, PERIOD_MAX, periodChange, heatFill, textColor, turnoverOf, KIND_NAME } from './tvcore.js';

const NS = 'http://www.w3.org/2000/svg';
const SIZES = [['mcap', 'Börsenwert'], ['turnover', 'Umsatz'], ['pos', 'meine Position']];
const theme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
const mk = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
const sectorName = (k) => S.info?.sectors?.[k]?.name ?? KIND_NAME[k] ?? k;
const fit = (s, px, cw) => { const n = Math.floor(px / cw); return s.length <= n ? s : n > 3 ? `${s.slice(0, n - 1)}…` : ''; };

export function createHeatView(api) {
  const el = document.createElement('div');
  el.className = 'tvh';
  el.innerHTML = `<div class="tvh-top" role="group" aria-label="Heatmap einstellen">
      <div class="tvh-chips" role="group" aria-label="Farbe nach Zeitraum"></div>
      <span class="tv-tl">Größe:</span><div class="tvh-chips tvh-size" role="group" aria-label="Kachelgröße"></div>
      <button type="button" class="chip tvh-cb" data-tvcb aria-pressed="false" title="Blau für Plus, Orange für Minus – bei Rot-Grün-Schwäche besser zu unterscheiden; gilt für alle Kurskarten">Blau/Orange</button>
      <span class="tvh-legend" aria-hidden="true"></span>
    </div>
    <div class="tvh-map" tabindex="-1"><p class="muted tvh-none" hidden></p></div>
    <div class="tvh-tip" role="tooltip" hidden></div>`;
  const map = el.querySelector('.tvh-map');
  const tip = el.querySelector('.tvh-tip');
  const st = { key: '', at: 0, tiles: new Map(), heads: [], svg: null, theme: '' };
  const P = () => api.prefs().heat;

  function posMap() {
    const m = new Map();
    for (const x of activePortfolio()?.positions ?? []) if (x.qty) m.set(x.symbol, x);
    return m;
  }
  function items() {
    const p = P();
    const pos = posMap();
    const all = S.tickers;
    if (p.size === 'mcap') return all.filter((t) => (t.kind ?? 'stock') === 'stock' && t.mcap > 0).map((t) => ({ key: t.symbol, group: t.sector, v: t.mcap }));
    if (p.size === 'turnover') return all.map((t) => ({ key: t.symbol, group: (t.kind ?? 'stock') === 'stock' ? t.sector : t.kind, v: turnoverOf(t) })).filter((x) => x.v > 0);
    return all.filter((t) => pos.has(t.symbol)).map((t) => ({ key: t.symbol, group: (t.kind ?? 'stock') === 'stock' ? t.sector : t.kind, v: Math.abs(pos.get(t.symbol).value ?? 0) })).filter((x) => x.v > 0);
  }

  function dims() {
    const w = Math.floor(map.clientWidth);
    const top = map.getBoundingClientRect().top;
    const h = api.phone() ? Math.round(Math.min(900, Math.max(420, w * 1.55))) : Math.max(320, Math.floor(innerHeight - Math.max(0, top) - 14 - (document.body.classList.contains('has-ticker') ? 36 : 0)));
    return [w, h];
  }

  function layout(force = false) {
    const [w, h] = dims();
    if (w < 100) return false;
    const list = items();
    const p = P();
    const key = `${w}x${h}|${p.size}|${list.map((x) => x.key).join(',')}`;
    if (!force && key === st.key && st.svg?.isConnected && Date.now() - st.at < 30_000) return true;
    st.key = key; st.at = Date.now();
    map.style.height = `${h}px`;
    const none = map.querySelector('.tvh-none');
    if (!list.length) {
      st.svg?.remove(); st.svg = null; st.tiles.clear(); st.heads = [];
      none.hidden = false;
      none.textContent = p.size === 'pos' ? 'In diesem Depot liegen noch keine Positionen – die Größe „meine Position“ zeigt nur gehaltene Werte.' : 'Noch keine Kurse.';
      return false;
    }
    none.hidden = true;
    const head = api.phone() ? 16 : 19;
    const L = groupedTreemap(list, { w, h, gap: 2, head, minHeadH: api.phone() ? 44 : 52 });
    const svg = mk('svg', { class: 'tvh-svg', viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'group', 'aria-label': `Heatmap: ${list.length} Werte nach Branche` });
    st.tiles.clear(); st.heads = [];
    for (const g of L.groups) {
      const gg = mk('g', { class: 'tvh-g', role: 'group', 'aria-label': sectorName(g.key) });
      gg.append(mk('rect', { class: 'tvh-gbg', x: g.x + 0.5, y: g.y + 0.5, width: Math.max(0, g.w - 1), height: Math.max(0, g.h - 1) }));
      if (g.head) {
        const t = mk('text', { class: 'tvh-gh', x: g.x + 6, y: g.y + head - 5 });
        gg.append(t);
        st.heads.push({ t, g, syms: g.tiles.map((x) => x.key) });
      }
      for (const tl of g.tiles) {
        const a = mk('g', { class: 'tvh-tile', tabindex: 0, role: 'button', 'data-sym': tl.key });
        const r = mk('rect', { x: tl.x, y: tl.y, width: tl.w, height: tl.h, rx: 2 });
        a.append(r);
        const fs = Math.max(10, Math.min(api.phone() ? 18 : 24, Math.min(tl.w / 4.6, tl.h / 3)));
        let t1 = null, t2 = null, t3 = null;
        if (tl.w >= 30 && tl.h >= 16) {
          const big = tl.h >= fs * 2.4 && tl.w >= 44;
          const huge = tl.h >= fs * 4 && tl.w >= 120;
          const cy = tl.y + tl.h / 2;
          t1 = mk('text', { class: 'tvh-t1', x: tl.x + tl.w / 2, y: big ? cy - fs * 0.1 : cy + fs * 0.36, 'font-size': fs.toFixed(1) });
          t1.textContent = fit(tl.key, tl.w - 6, fs * 0.64);
          a.append(t1);
          if (big) { t2 = mk('text', { class: 'tvh-t2', x: tl.x + tl.w / 2, y: cy + fs * 0.85, 'font-size': Math.max(9.5, fs * 0.6).toFixed(1) }); a.append(t2); }
          if (huge) { t3 = mk('text', { class: 'tvh-t3', x: tl.x + tl.w / 2, y: cy + fs * 1.7, 'font-size': Math.max(9.5, fs * 0.45).toFixed(1) }); a.append(t3); }
        }
        gg.append(a);
        st.tiles.set(tl.key, { r, t1, t2, t3, a, w: tl.w, last: null });
      }
      svg.append(gg);
    }
    st.svg?.remove();
    map.append(svg);
    st.svg = svg;
    st.theme = '';
    return true;
  }

  function label(t, c, p) {
    const pos = posMap().get(t.symbol);
    const per = PERIODS.find(([k]) => k === p.period)?.[1] ?? 'Heute';
    return `${t.symbol} ${t.name}: ${kurs(t.last)} €, ${per} ${c === null ? 'keine Daten' : pct(c)}${pos ? `, Position ${int(pos.qty)} Stück, ${pos.pnl >= 0 ? '+' : ''}${num(pos.pnl, 0)} €` : ''}`;
  }

  function paint() {
    const th = theme(), p = P();
    const force = th !== st.theme || st.pkey !== `${p.period}|${p.cb}`;
    st.theme = th; st.pkey = `${p.period}|${p.cb}`;
    const stats = api.stats();
    const max = PERIOD_MAX[p.period] ?? 3;
    for (const [sym, x] of st.tiles) {
      const t = S.tickerMap.get(sym);
      if (!t) continue;
      const c = periodChange(t, p.period, stats);
      const sig = `${c}|${t.last}`;
      if (!force && sig === x.last) continue;
      x.last = sig;
      const bg = heatFill(c, { theme: th, cb: p.cb, max });
      const fg = textColor(bg);
      x.r.setAttribute('fill', bg);
      for (const n of [x.t1, x.t2, x.t3]) if (n) n.setAttribute('fill', fg);
      if (x.t2) x.t2.textContent = c === null ? '–' : pct(c);
      if (x.t3) x.t3.textContent = fit(`${t.name} · ${kurs(t.last)} €`, x.w - 10, Number(x.t3.getAttribute('font-size')) * 0.55);
      x.a.setAttribute('aria-label', `${label(t, c, p)}. Enter: Details, K: Kaufen`);
    }
    for (const h of st.heads) {
      const list = h.syms.map((s) => S.tickerMap.get(s)).filter(Boolean);
      const cs = list.map((t) => periodChange(t, p.period, stats)).filter(Number.isFinite);
      const avg = cs.length ? cs.reduce((a, b) => a + b, 0) / cs.length : null;
      // Wert vor Namen: passt beides nicht, wird der Branchenname gekürzt, nie die Zahl
      const v = avg === null ? '' : `  ${pct(avg)}`, room = h.g.w - 12 - v.length * 7.9;
      const nm = fit(sectorName(h.g.key).toUpperCase(), room, 7.9);
      h.t.textContent = nm ? nm + v : fit(sectorName(h.g.key).toUpperCase(), h.g.w - 12, 7.9);
    }
    paintLegend();
  }

  function paintLegend() {
    const p = P(), th = theme(), max = PERIOD_MAX[p.period] ?? 3;
    const stops = [-1, -0.5, -0.15, 0, 0.15, 0.5, 1].map((f, i, a) => `${heatFill(f * max, { theme: th, cb: p.cb, max })} ${Math.round((i / (a.length - 1)) * 100)}%`).join(', ');
    const from = api.stats()?.from;
    const fromDay = p.period === 'week' ? from?.w : p.period === 'month' ? from?.m : p.period === 'season' ? from?.s : null;
    const since = p.period !== 'day' && Number.isFinite(fromDay) ? ` · seit Handelstag ${int(fromDay)}` : p.period !== 'day' && !api.stats() ? ' · lädt …' : '';
    const html = `<span class="tvh-lg-v">−${max}&nbsp;%</span><span class="tvh-lg-bar" style="background:linear-gradient(90deg, ${stops})"></span><span class="tvh-lg-v">+${max}&nbsp;%</span><small class="muted">${esc(SIZES.find(([k]) => k === p.size)?.[1] ?? '')} · ${esc(PERIODS.find(([k]) => k === p.period)?.[1] ?? '')}${esc(since)}</small>`;
    const lg = el.querySelector('.tvh-legend');
    if (lg._h !== html) { lg.innerHTML = html; lg._h = html; }
  }

  function controls() {
    const p = P();
    el.querySelector('.tvh-chips').innerHTML = PERIODS.map(([k, l]) => `<button type="button" class="chip" data-tvper="${k}" aria-pressed="${p.period === k}">${esc(l)}</button>`).join('');
    el.querySelector('.tvh-size').innerHTML = SIZES.map(([k, l]) => `<button type="button" class="chip" data-tvsize="${k}" aria-pressed="${p.size === k}">${esc(l)}</button>`).join('');
    el.querySelector('[data-tvcb]').setAttribute('aria-pressed', String(p.cb));
  }

  function update(force = false) {
    if (el.hidden || !S.tickers.length) return;
    if (layout(force)) paint();
    else paintLegend();
  }

  // ---------------------------------------------------------------- Tooltip
  function showTip(sym, x, y) {
    const t = S.tickerMap.get(sym);
    if (!t) { tip.hidden = true; return; }
    const p = P();
    const c = periodChange(t, p.period, api.stats());
    const pos = posMap().get(sym);
    const per = PERIODS.find(([k]) => k === p.period)?.[1];
    tip.innerHTML = `<b>${esc(t.symbol)}</b> <span>${esc(t.name)}</span><div class="num">${kurs(t.last)} € · <span class="${c > 0 ? 'up' : c < 0 ? 'down' : ''}">${per} ${c === null ? '–' : pct(c)}</span>${p.period !== 'day' ? ` · heute ${pct(t.change)}` : ''}</div>
      <div class="muted small">${t.mcap ? `Börsenwert ${eur(t.mcap / 1e9, 1).replace('€', 'Mrd. €')} · ` : ''}Umsatz ${eur(turnoverOf(t) / 1e3, 0).replace('€', 'Tsd. €')}</div>
      ${pos ? `<div class="small">Position ${int(pos.qty)} St. · Wert ${eur(pos.value, 0)} · G/V <span class="${pos.pnl >= 0 ? 'up' : 'down'}">${pos.pnl >= 0 ? '+' : ''}${eur(pos.pnl, 0)}</span></div>` : ''}
      <div class="muted small">Klick: Details · Doppelklick: Kaufen</div>`;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, tht = tip.offsetHeight;
    let lx = x - r.left + 14, ly = y - r.top + 14;
    if (lx + tw > r.width - 4) lx = x - r.left - tw - 14;
    if (ly + tht > r.height - 4) ly = y - r.top - tht - 14;
    tip.style.transform = `translate(${Math.max(4, lx)}px, ${Math.max(4, ly)}px)`;
  }
  map.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const a = e.target.closest?.('.tvh-tile');
    if (!a) { tip.hidden = true; return; }
    showTip(a.dataset.sym, e.clientX, e.clientY);
  });
  map.addEventListener('pointerleave', () => { tip.hidden = true; });
  map.addEventListener('focusin', (e) => {
    const a = e.target.closest?.('.tvh-tile');
    if (!a) return;
    const b = a.getBoundingClientRect();
    showTip(a.dataset.sym, b.left + Math.min(b.width, 160) / 2, b.top + Math.min(b.height, 60) / 2);
  });
  map.addEventListener('focusout', () => { tip.hidden = true; });

  // Klick = Details, Doppelklick = Kaufen (der einfache Klick wartet kurz, ob ein zweiter folgt)
  let clickT = 0;
  map.addEventListener('click', (e) => {
    const a = e.target.closest?.('.tvh-tile');
    if (!a) return;
    const sym = a.dataset.sym;
    clearTimeout(clickT);
    if (e.detail >= 2) return;
    clickT = setTimeout(() => api.details(sym), 260);
  });
  map.addEventListener('dblclick', (e) => {
    const a = e.target.closest?.('.tvh-tile');
    if (!a) return;
    clearTimeout(clickT);
    tip.hidden = true;
    api.openTicket('buy', a.dataset.sym);
  });
  el.addEventListener('click', (e) => {
    const p = P();
    const per = e.target.closest('[data-tvper]');
    const sz = e.target.closest('[data-tvsize]');
    if (per) api.save({ heat: { ...p, period: per.dataset.tvper } });
    else if (sz) api.save({ heat: { ...p, size: sz.dataset.tvsize } });
    else if (e.target.closest('[data-tvcb]')) setHeatCb(!p.cb);
    else return;
    controls();
    update(!!sz);
  });

  function onKey(e) {
    const a = e.target.closest?.('.tvh-tile');
    const sym = a?.dataset.sym ?? S.symbol;
    if (e.key === 'Enter' || e.key === ' ') { if (!a) return; e.preventDefault(); api.details(sym); }
    else if (e.key === 'k' || e.key === 'K') { e.preventDefault(); api.openTicket('buy', sym); }
    else if (e.key === 'v' || e.key === 'V') { e.preventDefault(); api.openTicket('sell', sym); }
  }

  if (typeof ResizeObserver !== 'undefined') {
    let raf = 0;
    new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => update()); }).observe(map);
  }
  addEventListener('resize', () => { if (!el.hidden) update(); });
  document.addEventListener('wibo:theme', () => { if (!el.hidden) { st.theme = ''; update(); } });
  document.addEventListener('wibo:heat', () => { controls(); update(); });

  return {
    el,
    toolsHtml: () => '<span class="muted small tv-hint">Klick = Wert öffnen · Doppelklick = Kaufen</span>',
    onKey,
    onShow() { controls(); requestAnimationFrame(() => update(true)); },
    onHide() { tip.hidden = true; },
    onMarket() { update(); },
    onPortfolio() { if (P().size === 'pos') update(true); },
    onStats() { st.theme = ''; update(); },
    onSymbol() {},
  };
}
