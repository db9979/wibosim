// Zeichenwerkzeuge im Kurschart: Trendlinie, waagerechte Linie, Zone (Rechteck) und Fibonacci-Retracement – setzen,
// auswählen, verschieben, löschen; mit Maus, Finger und Tastatur (Entf löscht, Esc bricht ab). Gespeichert je Spieler und
// Wert auf dem Server (chartdrawings.js), ohne Anmeldung nur im Browser. Waagerechte Linien und Trendlinien können einen
// Linienalarm tragen (Kreuzen nach oben/unten, einmalig). Weitere greifbare Elemente (Chance-Risiko-Planer) melden sich
// über extras an. Gezeichnet wird über den Overlay-Haken des Kurscharts (candlechart.js opt.overlay), nur bei Bedarf.
import { $, esc, num, store, time, date } from './util.js';
import { icon } from './icons.js';
import {
  DRAW_LABEL, DRAW_COLORS, MAX_DRAW_PER_SYMBOL, alertable, cleanDrawing, cleanDrawings, fibLevels,
  xOfTime, timeOfX, hitDrawing, moveDrawing, drawId, gridOf, gridFor, trendPath, pathAt, anchorView,
} from './chartdraw.js';

const LOCAL = 'chartDrawLocal';
const HINT = {
  trend: 'Trendlinie: vom ersten zum zweiten Punkt ziehen oder zwei Punkte antippen. Die Linie läuft nach rechts weiter.',
  hline: 'Waagerechte Linie: auf die gewünschte Kurshöhe tippen.',
  rect: 'Zone: zwei gegenüberliegende Ecken ziehen oder antippen.',
  fib: 'Fibonacci: vom Beginn zum Ende einer Bewegung ziehen (z. B. vom Tief zum Hoch).',
};

export class ChartTools {
  /**
   * @param {import('./candlechart.js').CandleChart} chart
   * @param {{request: Function, toast: Function, loggedIn: () => boolean, onChange?: Function}} env
   */
  constructor(chart, env) {
    this.chart = chart; this.env = env;
    this.cv = chart.c; this.wrap = chart.c.parentElement;
    this.sym = null; this.list = [];
    this.tool = null; this.pend = null; this.sel = null; this.drag = null; this.pid = null;
    this.extras = [];
    this.saveT = 0; this.ver = 0;
    this.overlay = (ctx, G, layer) => this.paintAll(ctx, G, layer);
    const w = this.wrap;
    w.insertAdjacentHTML('beforeend', `<div class="cc-hint" id="ccHint" hidden><span id="ccHintT"></span><button type="button" class="btn ghost small" data-dt="cancel">Abbrechen</button></div>
      <div class="cc-sel" id="ccSel" role="group" aria-label="Ausgewählte Zeichnung" hidden></div>`);
    w.addEventListener('pointerdown', (e) => this.down(e), true);
    w.addEventListener('pointermove', (e) => this.move(e), true);
    w.addEventListener('pointerup', (e) => this.up(e, false), true);
    w.addEventListener('pointercancel', (e) => this.up(e, true), true);
    w.addEventListener('click', (e) => this.click(e));
    w.addEventListener('change', (e) => this.changeSel(e));
    this.cv.addEventListener('keydown', (e) => this.key(e));
  }

  // ---------------------------------------------------------------- Daten
  setSymbol(sym) {
    if (sym === this.sym) return;
    this.sym = sym; this.list = []; this.sel = null; this.pend = null; this.drag = null;
    this.syncUi();
    this.load();
  }

  async load() {
    const sym = this.sym, v = ++this.ver;
    if (!sym) return;
    if (!this.env.loggedIn()) { this.list = cleanDrawings(store.get(LOCAL, {})?.[sym] ?? []).map(({ al, ...d }) => d); this.update(false); return; }
    try {
      const r = await this.env.request('drawings', { symbol: sym });
      if (sym === this.sym && v === this.ver && !this.drag) { this.list = r.drawings ?? []; this.update(false); }
    } catch { /* ohne Zeichnungen weiter */ }
  }

  /** Server meldet neuen Stand (Linienalarm ausgelöst) */
  remote(m) {
    if (m?.symbol !== this.sym || this.drag) return;
    this.list = cleanDrawings(m.drawings);
    this.update(false);
  }

  /** Änderung übernehmen: neu zeichnen, Auswahlleiste, optional speichern (gebündelt) */
  update(save = true) {
    if (this.sel && !this.list.some((d) => d.id === this.sel)) this.sel = null;
    this.syncUi();
    this.chart.redraw();
    this.env.onChange?.();
    if (!save) return;
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => this.save(), 500);
  }

  async save() {
    const sym = this.sym;
    if (!sym) return;
    if (!this.env.loggedIn()) {
      const all = store.get(LOCAL, {}) ?? {};
      if (this.list.length) all[sym] = this.list.map(({ al, ...d }) => d); else delete all[sym];
      const keys = Object.keys(all);
      if (keys.length > 20) delete all[keys[0]];
      store.set(LOCAL, all);
      return;
    }
    const v = ++this.ver;
    try {
      const r = await this.env.request('drawingsSave', { symbol: sym, drawings: this.list });
      if (sym === this.sym && v === this.ver && !this.drag) { this.list = r.drawings ?? []; this.update(false); }
    } catch (e) { this.env.toast(e.message, 'err'); this.load(); }
  }

  count() { return this.list.length; }

  /** Sichtbare Zeichnungen: im Rückblick (cut = Zeit der letzten gezeigten Kerze) nur die, die vorher schon bestanden */
  shown() { return this.cut == null ? this.list : this.list.filter((d) => Math.max(d.a.t, d.b?.t ?? d.a.t) <= this.cut); }

  // ---------------------------------------------------------------- Werkzeug und Auswahl
  setTool(k) {
    this.tool = k && HINT[k] ? k : null;
    this.pend = null;
    if (this.tool) this.sel = null;
    this.syncUi();
    this.chart.redraw();
    if (this.tool) this.cv.focus({ preventScroll: true });
  }

  select(id) { this.sel = id; this.syncUi(); this.chart.redraw(); }

  clearAll() {
    if (!this.list.length) return;
    this.list = []; this.sel = null;
    this.update();
  }

  /** Hinweiszeile, Auswahlleiste und Gesten (touch-action) zum Zustand passend */
  syncUi() {
    const hint = $('#ccHint', this.wrap), sel = $('#ccSel', this.wrap);
    if (hint) {
      hint.hidden = !this.tool;
      if (this.tool) $('#ccHintT', this.wrap).textContent = this.pend?.stage === 2 ? 'Jetzt den zweiten Punkt antippen.' : HINT[this.tool];
    }
    // Werkzeug aktiv oder Zeichnung gewählt: Finger zeichnet/verschiebt statt die Seite zu rollen
    this.cv.style.touchAction = this.tool || this.sel ? 'none' : 'pan-y';
    const d = this.list.find((x) => x.id === this.sel);
    if (!sel) return;
    sel.hidden = !d;
    if (!d) { sel.innerHTML = ''; return; }
    const li = this.env.loggedIn();
    const al = d.al;
    // Am Handy schmale Leiste unten im Chart nur mit Symbolen (Texte bleiben für Screenreader und am Computer sichtbar)
    const btn = (dt, ico, label, short, cls = '') => `<button type="button" class="btn ghost small cc-sb${cls}" data-dt="${dt}" aria-label="${esc(label)}" title="${esc(label)}">${icon(ico)}<span class="cc-sel-t">${esc(short)}</span></button>`;
    let alHtml = '';
    if (alertable(d.k)) {
      const opt = (v, t) => `<option value="${v}"${(al?.dir ?? '') === v ? ' selected' : ''}>${t}</option>`;
      const st = al?.st === 'fired' ? 'fired' : al ? 'armed' : 'off';
      alHtml = `<label class="cc-al" data-st="${st}">${icon('bell')}<span class="sr">Linienalarm</span><select data-dt="al"${li ? '' : ' disabled title="Linienalarme nur angemeldet"'}>${opt('', 'Kein Alarm')}${opt('up', 'Alarm: steigt darüber')}${opt('down', 'Alarm: fällt darunter')}</select></label>`;
      if (al?.st === 'fired') alHtml += `<span class="cc-al-st fired">Ausgelöst${al.at ? ` ${date(al.at)} ${time(al.at)}` : ''}${al.px ? ` bei ${num(al.px, 2)} €` : ''}</span>${btn('rearm', 'refresh', 'Alarm neu scharf stellen', 'Neu scharf')}`;
      else if (al) alHtml += '<span class="cc-al-st">Alarm scharf</span>';
    }
    const sw = this.chart.geom?.col?.[DRAW_COLORS[d.c ?? 0]] ?? '';
    sel.innerHTML = `<b class="cc-sel-k">${esc(DRAW_LABEL[d.k])}</b>${alHtml}<button type="button" class="btn ghost small cc-sb" data-dt="color" aria-label="Farbe wechseln" title="Farbe wechseln"><i class="cc-sw" style="background:${esc(sw)}" aria-hidden="true"></i><span class="cc-sel-t">Farbe</span></button>${btn('del', 'trash', 'Zeichnung löschen', 'Löschen', ' cc-del')}<button type="button" class="cc-x" data-dt="close" aria-label="Auswahl aufheben" title="Auswahl aufheben">${icon('close')}</button>`;
  }

  click(e) {
    const b = e.target.closest('[data-dt]');
    if (!b || b.tagName === 'SELECT') return;
    const d = this.list.find((x) => x.id === this.sel);
    switch (b.dataset.dt) {
      case 'cancel': this.setTool(null); break;
      case 'close': this.select(null); break;
      case 'del': if (d) { this.list = this.list.filter((x) => x !== d); this.sel = null; this.update(); this.env.toast(`${DRAW_LABEL[d.k]} gelöscht.`, 'ok'); } break;
      case 'color': if (d) { this.replace({ ...d, c: ((d.c ?? 0) + 1) % DRAW_COLORS.length || undefined }); } break;
      case 'rearm': if (d?.al) { this.replace({ ...d, al: { dir: d.al.dir, arm: true } }); this.env.toast('Linienalarm ist wieder scharf.', 'ok'); } break;
      default:
    }
  }

  changeSel(e) {
    const s = e.target.closest('select[data-dt="al"]');
    const d = this.list.find((x) => x.id === this.sel);
    if (!s || !d) return;
    const { al, ...rest } = d;
    this.replace(s.value ? { ...rest, al: { dir: s.value, arm: true } } : rest);
    if (s.value) this.env.toast(`Linienalarm gesetzt: Meldung, wenn der Kurs die Linie ${s.value === 'up' ? 'nach oben' : 'nach unten'} kreuzt (einmalig).`, 'ok');
  }

  replace(d) {
    const c = cleanDrawing(d);
    if (!c) return;
    if (d.c === undefined) delete c.c;
    this.list = this.list.map((x) => (x.id === c.id ? c : x));
    this.update();
  }

  key(e) {
    if (e.key === 'Escape' && (this.tool || this.sel)) { e.preventDefault(); e.stopPropagation(); if (this.tool) this.setTool(null); else this.select(null); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel) {
      e.preventDefault();
      this.list = this.list.filter((x) => x.id !== this.sel); this.sel = null; this.update();
    }
  }

  // ---------------------------------------------------------------- Koordinaten
  /** Raster der aktuellen Ansicht für eine neue bzw. verschobene Trendlinie: x und bei gebündelten Minutenkerzen u */
  gridTag() {
    const x = gridOf(this.chart.geom?.bars);
    return x === 'c' && this.unit > 1 ? { x, u: this.unit } : { x };
  }

  /** Kerzen der Ansicht für die Lage der Zeichnungen (laufende Tageskerze am festen Zeitpunkt, chartdraw.js anchorView) */
  vb(G) {
    const d = this.grids?.d ?? null;
    if (this.vbc?.src !== G.bars || this.vbc.g !== d) this.vbc = { src: G.bars, g: d, bars: anchorView(G.bars, d) };
    return this.vbc.bars;
  }

  S(G) {
    const vb = this.vb(G);
    const X = (t) => G.xAt(xOfTime(vb, t));
    // Trendlinie auf ihrem Raster (Minuten- bzw. Tageskerzen), in diese Ansicht übertragen: Linienzug in Bildpunkten
    const path = (d) => {
      const f = this.trendF(d, G);
      return f ? f.map(([x, p]) => [G.xAt(x), G.y(p)]) : null;
    };
    return { X, Y: G.y, w: G.plotW, path };
  }

  /**
   * Punkte [f, p] einer Trendlinie in der Ansicht G (chartdraw.js trendPath) oder null (kein Raster: gerade auf der
   * Ansicht wie bisher). Gemerkt je Bild, solange sich Linie, Kerzen und Ausschnitt nicht ändern.
   */
  trendF(d, G) {
    if (d.k !== 'trend' || d.pend) return null;
    const g = gridFor(d, this.grids);
    if (!g) return null;
    const right = G.fAt(G.plotW) + 1;
    const key = `${d.a.t}|${d.a.p}|${d.b.t}|${d.b.p}|${d.x ?? ''}|${G.bars.length}|${G.from}|${G.to}|${Math.round(right)}|${g.bars.length}|${g.bars[g.bars.length - 1]?.t ?? g.bars[g.bars.length - 1]?.ts}|${g.live ?? 0}`;
    const c = (this.pc ??= new Map()).get(d.id);
    if (c?.key === key && c.bars === G.bars) return c.pts;
    const pts = trendPath(d, this.vb(G), g, { from: G.from, to: G.to, right });
    if (this.pc.size > 60) this.pc.clear();
    this.pc.set(d.id, { key, bars: G.bars, pts });
    return pts;
  }

  /** Punkt unter dem Zeiger; Magnet: in der Nähe von Hoch, Tief, Eröffnung oder Schluss der Kerze rastet der Kurs ein */
  ptAt(x, y, G, magnet = true) {
    const f = G.fAt(x);
    let p = G.pAt(y);
    const i = Math.floor(f);
    const b = G.bars[i];
    if (magnet && b) {
      let best = 9;
      for (const q of [b.h, b.l, b.o, b.c]) { const dy = Math.abs(G.y(q) - y); if (dy < best) { best = dy; p = q; } }
    }
    return { t: Math.round(timeOfX(this.vb(G), f)), p: Math.max(0.0001, Math.round(p * 1e4) / 1e4) };
  }

  pos(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  take(e) {
    e.stopPropagation(); e.preventDefault();
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* egal */ }
    this.pid = e.pointerId;
  }

  // ---------------------------------------------------------------- Zeiger
  down(e) {
    if (e.target !== this.cv || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const G = this.chart.geom;
    if (!G || !G.bars.length) return;
    const { x, y } = this.pos(e);
    if (x > G.plotW || y > G.plotH) { if (this.sel && !this.tool) this.select(null); return; }   // Achse, Unterfenster: Auswahl aufheben
    const touch = e.pointerType !== 'mouse', tol = touch ? 14 : 7;
    if (this.tool) {
      this.take(e);
      const q = this.ptAt(x, y, G);
      if (this.pend?.stage === 2) { this.pend.b = q; this.pend.stage = 3; return; }
      this.pend = { k: this.tool, a: q, b: q, x0: x, y0: y, stage: 1 };
      this.chart.redraw();
      return;
    }
    for (const ex of this.extras) {
      const part = ex.hit?.(x, y, G, tol);
      if (part) { this.take(e); this.drag = { ex, part, x0: x, y0: y, moved: false }; return; }
    }
    const S = this.S(G);
    const order = [...this.shown()].reverse().sort((a, b) => (b.id === this.sel) - (a.id === this.sel));
    for (const d of order) {
      const part = hitDrawing(d, x, y, S, tol);
      if (!part) continue;
      this.take(e);
      if (touch && this.sel !== d.id) { this.select(d.id); this.drag = { tap: true }; return; }
      this.select(d.id);
      this.drag = { id: d.id, part, x0: x, y0: y, orig: d, moved: false };
      return;
    }
    if (this.sel) this.select(null);
  }

  move(e) {
    const G = this.chart.geom;
    if (!G) return;
    const { x, y } = this.pos(e);
    if (this.pid !== e.pointerId) {
      // zweiter Punkt (Maus): Vorschau folgt dem Zeiger
      if (this.pend?.stage === 2 && e.pointerType === 'mouse' && e.target === this.cv) { this.pend.b = this.ptAt(x, y, G); this.chart.redraw(); }
      if (e.pointerType === 'mouse' && e.target === this.cv && !this.drag) this.cursor(x, y, G);
      return;
    }
    e.stopPropagation();
    const dr = this.drag;
    if (this.pend && this.pend.stage === 1) { this.pend.b = this.ptAt(x, y, G); this.chart.redraw(); return; }
    if (!dr || dr.tap) return;
    if (!dr.moved && Math.hypot(x - dr.x0, y - dr.y0) < 4) return;
    dr.moved = true;
    if (dr.ex) { dr.ex.drag(dr.part, x, y, G); this.chart.redraw(); return; }
    const dt = timeOfX(this.vb(G), G.fAt(x)) - timeOfX(this.vb(G), G.fAt(dr.x0));
    const dp = G.pAt(y) - G.pAt(dr.y0);
    const nd = moveDrawing(dr.orig, dr.part, dt, dp, dr.part === 'a' || dr.part === 'b' ? this.ptAt(x, y, G) : null);
    this.list = this.list.map((d) => (d.id === dr.id ? nd : d));
    this.chart.redraw();
  }

  up(e, cancel) {
    if (this.pid !== e.pointerId) return;
    e.stopPropagation();
    this.pid = null;
    try { this.cv.releasePointerCapture(e.pointerId); } catch { /* egal */ }
    const dr = this.drag;
    this.drag = null;
    if (this.pend) {
      if (cancel) { this.pend = null; this.chart.redraw(); return; }
      const G = this.chart.geom, { x, y } = this.pos(e);
      if (this.pend.stage === 1) {
        const moved = Math.hypot(x - this.pend.x0, y - this.pend.y0) > 10;
        if (this.pend.k !== 'hline' && !moved) { this.pend.stage = 2; this.syncUi(); return; }   // erster Punkt angetippt
        if (G) this.pend.b = this.ptAt(x, y, G);
      }
      this.finish();
      return;
    }
    if (!dr || dr.tap) return;
    if (dr.ex) { if (dr.moved) dr.ex.end?.(dr.part); return; }
    if (dr.moved) {
      const d = this.list.find((x) => x.id === dr.id);
      if (d?.k === 'trend') {   // Raster der Ansicht, in der die Linie zuletzt gesetzt wurde (für den Linienalarm)
        const { u, ...rest } = d;
        this.list = this.list.map((q) => (q === d ? { ...rest, ...(d.b.t < d.a.t ? { a: d.b, b: d.a } : {}), ...this.gridTag() } : q));
      }
      if (d?.al) this.list = this.list.map((x) => (x.id === dr.id ? { ...x, al: { dir: x.al.dir, arm: true } } : x));   // verschoben: Alarm neu scharf
      this.update();
    }
  }

  /** neue Zeichnung aus der Eingabe anlegen */
  finish() {
    const p = this.pend;
    this.pend = null;
    if (this.list.length >= MAX_DRAW_PER_SYMBOL) { this.env.toast(`Höchstens ${MAX_DRAW_PER_SYMBOL} Zeichnungen je Wert – lösche ältere.`, 'err'); this.setTool(null); return; }
    let a = p.a, b = p.b;
    if (p.k === 'trend') {
      if (b.t === a.t) b = { ...b, t: b.t + 1000 };
      if (b.t < a.t) [a, b] = [b, a];
    }
    const d = cleanDrawing(p.k === 'hline' ? { id: drawId(), k: 'hline', a: b } : { id: drawId(), k: p.k, a, b, ...(p.k === 'trend' ? this.gridTag() : {}) });
    this.tool = null;
    if (!d) { this.syncUi(); this.chart.redraw(); return; }
    this.list = [...this.list, d];
    this.sel = d.id;
    this.update();
  }

  cursor(x, y, G) {
    let c = this.tool ? 'crosshair' : '';
    if (!c && x <= G.plotW && y <= G.plotH) {
      if (this.extras.some((ex) => ex.hit?.(x, y, G, 7))) c = 'ns-resize';
      else { const S = this.S(G); const part = this.shown().map((d) => hitDrawing(d, x, y, S, 7)).find(Boolean); if (part) c = part === 'body' ? 'move' : 'pointer'; }
    }
    if (this.cv.style.cursor !== c) this.cv.style.cursor = c;
  }

  // ---------------------------------------------------------------- Zeichnen (Overlay des Kurscharts)
  paintAll(ctx, G, layer) {
    for (const ex of this.extras) ex.overlay?.(ctx, G, layer);
    const S = this.S(G);
    const all = this.pend ? [...this.shown(), { ...this.pend, id: '_neu', pend: true }] : this.shown();
    for (const d of all) {
      if (d.pend && d.k === 'hline') { this.one(ctx, G, S, { ...d, a: d.b }, layer); continue; }
      this.one(ctx, G, S, d, layer);
    }
  }

  one(ctx, G, S, d, layer) {
    const col = G.col[DRAW_COLORS[d.c ?? 0]] ?? G.col.accent;
    const on = d.id === this.sel;
    const fired = d.al?.st === 'fired';
    const ax = S.X(d.a.t), ay = S.Y(d.a.p);
    const bx = d.b ? S.X(d.b.t) : ax, by = d.b ? S.Y(d.b.p) : ay;
    if (layer === 'axis') {
      // Preisschilder an der Achse: Linien (und Trendlinien mit Alarm, am rechten Rand)
      let p = NaN;
      if (d.k === 'hline') p = d.a.p;
      else if (d.k === 'trend' && d.al) {
        const f = this.trendF(d, G);
        if (f) p = pathAt(f, G.fAt(G.plotW));
        else if (bx !== ax) p = G.pAt(ay + ((by - ay) * (G.plotW - ax)) / (bx - ax));
      }
      const yy = G.y(p);
      if (!Number.isFinite(p) || yy < G.padT - 2 || yy > G.priceBot + 2) return;
      ctx.font = `600 ${G.font}`;
      G.roundRect(G.plotW + 1, yy - 8, G.axisW - 2, 16, 3);
      ctx.fillStyle = G.col.bg; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(num(p, p < 10 ? 3 : 2), G.plotW + 6, yy + 0.5);
      return;
    }
    ctx.save();
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = on ? 2 : 1.5;
    ctx.globalAlpha = fired ? 0.55 : 1;
    if (d.pend) ctx.setLineDash([5, 4]);
    const handles = [];
    if (d.k === 'hline') {
      const yy = G.snap(ay);
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(G.plotW, yy); ctx.stroke();
      handles.push([28, ay]);
      if (d.al) this.alLabel(ctx, G, d, 36, ay, col);
    } else if (d.k === 'trend') {
      const path = S.path(d);
      let ly = by;
      if (path?.length > 1) {
        // auf dem Raster der Linie gerechnet (in anderer Ansicht: Knicke an Nächten, Stufen je Handelstag)
        ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]);
        for (let j = 1; j < path.length; j++) ctx.lineTo(path[j][0], path[j][1]);
        ctx.stroke();
        const f = this.trendF(d, G);
        const lp = pathAt(f, G.fAt(Math.max(0, Math.min(G.plotW - 1, bx))));
        if (Number.isFinite(lp)) ly = G.y(lp);
      } else {
        let ex = bx, ey = by;
        if (bx !== ax) { ex = Math.max(bx, G.plotW + 4); ey = ay + ((by - ay) * (ex - ax)) / (bx - ax); }
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ex, ey); ctx.stroke();
      }
      handles.push([ax, ay], [bx, by]);
      if (d.al) this.alLabel(ctx, G, d, Math.max(6, Math.min(G.plotW - 190, bx + 8)), ly, col);
    } else if (d.k === 'rect') {
      const x0 = Math.min(ax, bx), y0 = Math.min(ay, by);
      ctx.globalAlpha = (fired ? 0.55 : 1) * 0.13; ctx.fillRect(x0, y0, Math.abs(bx - ax), Math.abs(by - ay));
      ctx.globalAlpha = fired ? 0.55 : 1;
      ctx.strokeRect(x0, y0, Math.abs(bx - ax), Math.abs(by - ay));
      handles.push([ax, ay], [bx, by]);
    } else if (d.k === 'fib') {
      const x0 = Math.min(ax, bx);
      const lv = fibLevels(d);
      const y382 = G.y(lv[2].p), y618 = G.y(lv[4].p);
      ctx.globalAlpha = 0.08; ctx.fillRect(x0, Math.min(y382, y618), G.plotW - x0, Math.abs(y618 - y382)); ctx.globalAlpha = 1;
      ctx.font = `10.5px ${G.mono}`; ctx.textBaseline = 'bottom'; ctx.textAlign = 'left';
      let lastY = -1e9;
      for (const l of lv) {
        const yy = G.snap(G.y(l.p));
        ctx.globalAlpha = l.r === 0 || l.r === 1 ? 0.95 : 0.7;
        ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(G.plotW, yy); ctx.stroke();
        const t = `${num(l.r * 100, l.r * 1000 % 10 ? 1 : 0)} %  ${num(l.p, 2)}`;
        if (Math.abs(yy - lastY) < 12) continue;   // Stufen zu eng: nur die Linie, keine Beschriftung
        lastY = yy;
        ctx.fillText(t, Math.min(G.plotW - ctx.measureText(t).width - 4, x0 + 4), yy - 1);
      }
      ctx.globalAlpha = 0.5; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      handles.push([ax, ay], [bx, by]);
    }
    if (on || d.pend) {
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      for (const [hx, hy] of handles) { ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); ctx.fillStyle = G.col.bg; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke(); }
    }
    ctx.restore();
  }

  /** kleine Beschriftung eines Linienalarms */
  alLabel(ctx, G, d, x, y, col) {
    if (y < G.padT - 4 || y > G.priceBot + 4) return;   // Linie außerhalb des sichtbaren Bereichs
    const up = d.al.dir === 'up';
    const t = d.al.st === 'fired' ? 'Alarm ausgelöst' : `Alarm ${up ? 'beim Steigen darüber' : 'beim Fallen darunter'}`;
    ctx.font = `600 10.5px ${G.font.replace(/^11px /, '')}`;
    const tw = ctx.measureText(t).width + 10;
    const yy = Math.max(G.padT + 8, Math.min(G.priceBot - 8, y + (up ? -11 : 11)));
    G.roundRect(x, yy - 8, tw, 16, 3);
    ctx.fillStyle = G.alpha(G.col.bg, 0.9); ctx.fill();
    ctx.lineWidth = 1; ctx.setLineDash([]); ctx.strokeStyle = col; ctx.stroke();
    ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t, x + 5, yy + 0.5);
  }

  /** Text für Screenreader (Kurzfassung der Zeichnungen) */
  text() {
    if (!this.list.length) return '';
    const n = this.list.filter((d) => d.al?.st === 'armed').length;
    return `${this.list.length} Zeichnung${this.list.length === 1 ? '' : 'en'}${n ? `, ${n} Linienalarm${n === 1 ? '' : 'e'} aktiv` : ''}.`;
  }
}
