// Werkzeuge rund um den Kurschart im Handel – verbindet trade.js mit Zeichnungen (charttools.js), Unterfenstern
// (chartosc.js), Chance-Risiko-Planer (chartplan.js), Rückblick (replayui.js) und Orderbuch-Schieflage (bookskew.js).
// trade.js ruft hubBars/hubOpts beim Setzen des Charts auf; gerechnet wird nur, wenn sich Daten oder Einstellungen ändern.
import { $, $$, esc, num, store, patch, setText } from './util.js';
import { ChartTools } from './charttools.js';
import { ChartPlan } from './chartplan.js';
import { ChartReplay } from './replayui.js';
import { cleanOsc, oscLabel, OSC_KEYS, OSC_HELP, OSC_NOTE } from './chartosc.js';
import { bookImbalance, skewWord, skewSeries, SKEW_HELP } from './bookskew.js';
import { barTime } from './chartdraw.js';
import { ask } from './ui.js';

let H = null;   // Zustand (nach initChartHub)
const osc = cleanOsc(store.get('chartOsc'));
const SKEW_PCTS = [0.5, 1, 2, 5];
const skew = { pct: SKEW_PCTS.includes(store.get('bookSkewPct')) ? store.get('bookSkewPct') : 1, chart: store.get('bookSkewChart', false) === true, hist: new Map(), last: null, pc: null, help: false };

/**
 * @param {import('./candlechart.js').CandleChart} chart
 * @param {{request, toast, loggedIn: () => boolean, redraw: () => void, planCtx: () => object, applyPlan: (p) => void,
 *   label: (b) => string, bars: () => object[]|null, warm?: () => object[], key: () => string}} env
 */
export function initChartHub(chart, env) {
  const tools = new ChartTools(chart, { request: env.request, toast: env.toast, loggedIn: env.loggedIn, onChange: () => syncHub() });
  const plan = new ChartPlan($('#ccPlan'), { ctx: env.planCtx, apply: env.applyPlan, redraw: () => chart.redraw() });
  const replay = new ChartReplay($('#ccReplay'), { redraw: env.redraw, label: env.label, end: () => { replay.stop(); syncHub(); env.redraw(); } });
  tools.extras.push(plan, replay);
  H = { chart, env, tools, plan, replay, li: !!env.loggedIn() };
  oscBody();
  syncHub();
  // Menüs schließen: außerhalb der Werkzeugleiste tippen, Escape
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#ccDrawPop, #ccDrawBtn')) drawMenu(false); }, { capture: true, passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#ccDrawBtn')?.getAttribute('aria-expanded') === 'true') { e.preventDefault(); drawMenu(false); $('#ccDrawBtn').focus(); } }, true);
  $('#ccOscBody')?.addEventListener('input', (e) => {
    const k = e.target.dataset.oscp;
    if (!k) return;
    const [key, field] = k.split('.');
    const n = Number(String(e.target.value).replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const next = cleanOsc({ ...osc, [key]: { ...osc[key], [field]: n } });
    Object.assign(osc, next);
    store.set('chartOsc', osc);
    syncHub();
    env.redraw();
  });
  $('#ccOscBody')?.addEventListener('change', () => oscBody(true));   // bereinigte Werte zurück ins Feld
  $('#bookSkew')?.addEventListener('change', (e) => {
    if (e.target.dataset.sk === 'pct') { skew.pct = SKEW_PCTS.includes(Number(e.target.value)) ? Number(e.target.value) : 1; store.set('bookSkewPct', skew.pct); skew.hist.clear(); skew.pc = null; renderSkew(); env.redraw(); }
    if (e.target.dataset.sk === 'chart') { skew.chart = e.target.checked; store.set('bookSkewChart', skew.chart); skew.pc = null; env.redraw(); }
  });
  $('#bookSkew')?.addEventListener('click', (e) => { if (e.target.closest('[data-sk="help"]')) { skew.help = !skew.help; renderSkew(); } });
  return H;
}

/** Einstellungen und Erklärungen der Unterfenster (im Menü „Indikatoren“) */
function oscBody(valuesOnly = false) {
  const box = $('#ccOscBody');
  if (!box) return;
  const F = { rsi: [['p', 'Periode']], macd: [['f', 'Schnell'], ['s', 'Langsam'], ['sig', 'Signal']], stoch: [['k', '%K'], ['d', '%D']], atr: [['p', 'Periode']] };
  if (valuesOnly) { for (const el of $$('[data-oscp]', box)) { const [k, f] = el.dataset.oscp.split('.'); if (document.activeElement !== el) el.value = String(osc[k][f]); } return; }
  box.innerHTML = `${OSC_KEYS.map((k) => `<div class="cc-osc-row"><p><b>${esc(OSC_HELP[k].name)}</b></p>
    <div class="cc-osc-in">${F[k].map(([f, l]) => `<label><span>${esc(l)}</span><input type="number" inputmode="numeric" min="1" max="100" step="1" data-oscp="${k}.${f}" value="${osc[k][f]}"></label>`).join('')}</div>
    <p class="small muted">${esc(OSC_HELP[k].what)} ${esc(OSC_HELP[k].read)}</p></div>`).join('')}<p class="small muted">${esc(OSC_NOTE)}</p>`;
}

function drawMenu(open) {
  const b = $('#ccDrawBtn'), pop = $('#ccDrawPop');
  if (!b || !pop || (b.getAttribute('aria-expanded') === 'true') === open) return;
  b.setAttribute('aria-expanded', String(open));
  pop.hidden = !open;
  if (open) pop.querySelector('button')?.focus();
}

/** Knöpfe und Zähler zum Zustand passend */
export function syncHub() {
  if (!H) return;
  for (const b of $$('[data-act="chartOsc"]')) b.setAttribute('aria-pressed', String(!!osc[b.dataset.osc]?.on));
  for (const el of $$('[data-oscl]')) setText(el, oscLabel(el.dataset.oscl, osc));
  setText($('#ccDrawN'), H.tools.count() ? String(H.tools.count()) : '');
  for (const b of $$('#ccDrawPop [data-tool]')) b.setAttribute('aria-pressed', String(H.tools.tool === b.dataset.tool));
  $('#ccPlanBtn')?.setAttribute('aria-pressed', String(H.plan.on));
  $('#ccReplayBtn')?.setAttribute('aria-pressed', String(H.replay.on));
}

/** Zahl der eingeschalteten Unterfenster (für den Zähler am Menü „Indikatoren“) */
export const oscCount = () => OSC_KEYS.filter((k) => osc[k].on).length;

/**
 * Klicks auf data-act der Werkzeugleiste. Liefert true, wenn bearbeitet.
 * @param {string} act @param {HTMLElement} a
 */
export function hubAct(act, a) {
  if (!H) return false;
  const { tools, plan, replay, env } = H;
  switch (act) {
    case 'chartOsc': {
      const k = a.dataset.osc;
      if (!osc[k]) return true;
      osc[k].on = !osc[k].on;
      store.set('chartOsc', osc);
      syncHub(); env.redraw();
      return true;
    }
    case 'chartDrawMenu': drawMenu(a.getAttribute('aria-expanded') !== 'true'); return true;
    case 'chartDraw': drawMenu(false); tools.setTool(tools.tool === a.dataset.tool ? null : a.dataset.tool); syncHub(); return true;
    case 'chartDrawClear':
      drawMenu(false);
      if (tools.count()) {
        const n = tools.count();
        ask({ title: 'Alle Zeichnungen löschen?', text: `${n} ${n === 1 ? 'Zeichnung' : 'Zeichnungen'} dieses Werts samt Linienalarmen werden gelöscht. Das lässt sich nicht rückgängig machen.`, ok: 'Löschen', danger: true })
          .then((yes) => { if (yes) { tools.clearAll(); env.toast('Alle Zeichnungen dieses Werts gelöscht.', 'ok'); } });
      }
      return true;
    case 'chartPlan': plan.toggle(); syncHub(); return true;
    case 'chartReplay':
      if (replay.on) replay.stop();
      else if (!replay.start(env.bars(), env.key(), env.warm?.())) env.toast('Für den Rückblick braucht der Zeitraum mindestens drei Kerzen.', 'info');
      else tools.setTool(null);
      syncHub(); env.redraw();
      return true;
    default: return false;
  }
}

/** Neuer Wert: Zeichnungen laden; Rückblick endet beim Wechsel von Wert oder Zeitraum */
export function hubSymbol(sym, key) {
  if (!H) return;
  H.tools.setSymbol(sym);
  if (H.replay.on && H.replay.key !== key) { H.replay.stop(); syncHub(); }
}

/** Kerzen für den Chart: im Rückblick die bis zur aktuellen Kerze */
export function hubBars(bars) { return H?.replay.on ? H.replay.bars() : bars; }
export const replayOn = () => !!H?.replay.on;

/**
 * Zusätze für chart.set(): Unterfenster, Overlay, Orderbuch-Schieflage als Unterfenster (nur 1T, wenn eingeschaltet).
 * warm: Kerzen vor den gezeigten (Vorlauf der Unterfenster und gleitenden Durchschnitte); im Rückblick der beim Start
 * gemerkte Vorlauf. grids: Kerzenraster der Trendlinien ({c, d}, chartdraw.js unpackGrid), damit eine Linie in jeder
 * Ansicht dort liegt, wo der Server den Linienalarm prüft; unit: Minutenkerzen je Balken (1W, gebündelter 1T).
 * @param {object[]} bars gezeigte Kerzen @param {{range: string, symbol: string, ms: number, warm?: object[], grids?: object, unit?: number}} o
 */
export function hubOpts(bars, { range, symbol, ms, warm = [], grids = null, unit = 1 }) {
  if (!H) return {};
  H.tools.grids = grids;   // Kerzenraster der Trendlinien (chartdraw.js trendPath)
  H.tools.unit = unit;     // Minutenkerzen je Balken (gebündelt) – Raster neuer Trendlinien
  const panes = [];
  if (skew.chart && range === '1T' && !H.replay.on) {
    const hist = skew.hist.get(symbol) ?? [];
    const f = bars[0], l = bars[bars.length - 1];
    const key = `${symbol}|${bars.length}|${f?.t}|${l?.t}|${hist.length}|${hist[hist.length - 1]?.t ?? 0}|${ms}`;
    if (skew.pc?.key !== key) skew.pc = { key, pane: { key: 'skew', title: `Schieflage ±${num(skew.pct, skew.pct < 1 ? 1 : 0)} %`, lo: -1, hi: 1, guides: [-0.5, 0, 0.5], band: [-0.2, 0.2], marks: [-0.5, 0.5], dec: 2, series: [{ vals: skewSeries(bars, hist, ms), color: 'gold', kind: 'line', label: 'Schieflage' }] } };
    panes.push(skew.pc.pane);
  }
  H.tools.cut = H.replay.on ? (barTime(bars[bars.length - 1]) ?? null) : null;   // Rückblick: keine Zeichnungen aus der verborgenen Zukunft
  const n = oscCount() + panes.length;
  H.chart.c.parentElement?.style.setProperty('--cc-panes', String(n));
  return { osc, warm: H.replay.on ? H.replay.warm : warm, panes, overlay: H.tools.overlay };
}

/** Texte für Screenreader (Zeichnungen, Planer) */
export const hubText = () => (H ? [H.tools.text(), H.plan.text()].filter(Boolean).join(' ') : '');

/** Planer neu rechnen (neuer Kurs, Depot) */
export function hubTick() { if (H?.plan.on) H.plan.renderPanel(false); }

/** Ausgelöster Linienalarm: neuer Stand der Zeichnungen vom Server */
export function hubRemote(m) { H?.tools.remote(m); }

/** Anmeldung geändert: Zeichnungen beim nächsten Zeichnen aus der richtigen Quelle laden (Server bzw. Browser) */
export function hubReload() {
  if (!H) return;
  const li = !!H.env.loggedIn();
  if (H.li !== undefined && H.li !== li) H.tools.sym = null;
  H.li = li;
}

// ---------------------------------------------------------------- Orderbuch-Schieflage
/** Messwert aus dem Orderbuch merken (höchstens einer je Sekunde, 1800 je Wert) */
export function noteBook(symbol, depth, t = Date.now()) {
  const r = bookImbalance(depth, { pct: skew.pct });
  skew.last = { symbol, r };
  if (!r.ok || !symbol) return;
  let h = skew.hist.get(symbol);
  if (!h) { h = []; skew.hist.set(symbol, h); if (skew.hist.size > 8) skew.hist.delete(skew.hist.keys().next().value); }
  if (h.length && t - h[h.length - 1].t < 1000) h[h.length - 1] = { t: h[h.length - 1].t, imb: r.imb };
  else { h.push({ t, imb: r.imb }); if (h.length > 1800) h.shift(); }
}

/** Anzeige über dem Orderbuch: Balken von Verkauf (links) bis Kauf (rechts) mit Marke, Worte, Bandbreite, „im Chart“ */
export function renderSkew(depth = undefined, symbol = undefined, { closed = false } = {}) {
  const box = $('#bookSkew');
  if (!box) return;
  if (depth !== undefined) skew.view = { depth, symbol, closed };
  const v = skew.view;
  const r = v ? bookImbalance(v.depth, { pct: skew.pct }) : { ok: false };
  box.hidden = !v || v.closed;
  if (box.hidden) return;
  const pos = r.ok ? ((r.imb + 1) / 2) * 100 : 50;
  const sg = (x) => `${x > 0.005 ? '+' : x < -0.005 ? '\u2212' : '±'}${num(Math.abs(x), 2)}`;
  const word = r.ok ? skewWord(r.imb) : 'keine Orders auf beiden Seiten';
  if (!box.firstChild) {
    box.innerHTML = `<div class="skew-h"><span class="skew-t">Schieflage <button type="button" class="gl-i" data-sk="help" aria-expanded="false" aria-label="Erklärung Orderbuch-Schieflage">?</button></span>
      <label class="skew-sel"><span class="sr">Spanne um die Mitte</span><select data-sk="pct">${SKEW_PCTS.map((p) => `<option value="${p}">±${num(p, p < 1 ? 1 : 0)} %</option>`).join('')}</select></label>
      <label class="skew-chk" title="Verlauf der Schieflage im Tageschart (1T) als Unterfenster"><input type="checkbox" data-sk="chart"><span>im Chart</span></label></div>
      <div class="skew-bar" role="meter" aria-valuemin="-1" aria-valuemax="1"><i class="skew-mid" aria-hidden="true"></i><b class="skew-mk" aria-hidden="true"></b></div>
      <div class="skew-l small"><span class="down">Verkauf</span><span class="skew-w"></span><span class="up">Kauf</span></div>
      <p class="small muted skew-help" hidden></p>`;
  }
  box.querySelector('[data-sk="pct"]').value = String(skew.pct);
  box.querySelector('[data-sk="chart"]').checked = skew.chart;
  const bar = box.querySelector('.skew-bar');
  bar.setAttribute('aria-valuenow', r.ok ? String(Math.round(r.imb * 100) / 100) : '0');
  bar.setAttribute('aria-label', `Orderbuch-Schieflage ±${num(skew.pct, 1)} % um die Mitte: ${word}${r.ok ? ` (${sg(r.imb)})` : ''}`);
  bar.dataset.side = !r.ok || Math.abs(r.imb) < 0.2 ? 'mid' : r.imb > 0 ? 'buy' : 'sell';
  box.querySelector('.skew-mk').style.left = `${pos.toFixed(1)}%`;
  patch(box.querySelector('.skew-w'), r.ok ? `<b>${esc(word)}</b> <span class="num">${sg(r.imb)}</span> <span class="muted num">(${num(r.bid, 0)} : ${num(r.ask, 0)} St.)</span>` : `<span class="muted">${esc(word)}</span>`);
  const hp = box.querySelector('.skew-help');
  hp.hidden = !skew.help;
  hp.textContent = SKEW_HELP;
  box.querySelector('[data-sk="help"]').setAttribute('aria-expanded', String(skew.help));
}
