// Chance-Risiko-Planer im Kurschart: Einstieg, Stop und Ziel als Zonen rechts im Chart (rot = Risiko, grün = Chance),
// mit der Maus oder dem Finger verschiebbar oder per Eingabe; darunter R-Vielfaches, Stückzahl aus dem Risikobudget
// (% des Depots) und „Als Order vorbereiten“ – das füllt das Orderticket mit einer Limit-Order samt Bracket (Stop und
// Take-Profit), gesendet wird erst durch den Spieler. Rechnung in riskplan.js.
import { $, esc, num, int, eur, store, patch } from './util.js';
import { riskPlan, rText, planDefaults } from './riskplan.js';

const parse = (x) => { const raw = String(x ?? '').trim().replace(/\s/g, '').replace(',', '.'); const n = Number(raw); return raw !== '' && Number.isFinite(n) ? n : null; };
const dec = (x) => (Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
const PARTS = ['target', 'entry', 'stop'];
const NAMES = { entry: 'Einstieg', stop: 'Stop', target: 'Ziel' };

export class ChartPlan {
  /**
   * @param {HTMLElement} box Platz für die Eingaben (unter dem Chart)
   * @param {{ctx: () => object, apply: (plan: object) => void, redraw: () => void}} env ctx liefert
   *   {last, equity, available, shortCapacity, pos, noShort, fees, maxQty, loggedIn}
   */
  constructor(box, env) {
    this.box = box; this.env = env;
    this.on = false;
    this.v = { entry: NaN, stop: NaN, target: NaN };
    const saved = store.get('chartPlanRisk', 1);
    this.riskPct = saved > 0 && saved <= 20 ? saved : 1;
    this.res = null;
    box.addEventListener('input', (e) => this.input(e));
    box.addEventListener('click', (e) => this.click(e));
  }

  toggle(on = !this.on) {
    this.on = on;
    this.box.hidden = !on;
    if (on && !Number.isFinite(this.v.entry)) this.reset();
    if (on) this.renderPanel(true);
    this.env.redraw();
  }

  /** zurück auf Vorschläge um den letzten Kurs (Stop −3 %, Ziel +6 %) */
  reset() {
    const d = planDefaults(this.env.ctx().last);
    if (d) this.v = d;
  }

  input(e) {
    const t = e.target;
    if (t.dataset.pl === 'risk') { const r = parse(t.value); if (r > 0 && r <= 20) { this.riskPct = r; store.set('chartPlanRisk', r); } }
    else if (PARTS.includes(t.dataset.pl)) { const x = parse(t.value); if (x > 0) this.v[t.dataset.pl] = x; }
    this.renderPanel(false);
    this.env.redraw();
  }

  click(e) {
    const b = e.target.closest('[data-pla]');
    if (!b) return;
    if (b.dataset.pla === 'reset') { this.reset(); this.renderPanel(true); this.env.redraw(); }
    else if (b.dataset.pla === 'apply' && this.res?.ok) this.env.apply({ ...this.v, ...this.res });
    else if (b.dataset.pla === 'close') this.toggle(false);
  }

  /** Rechnung und Anzeige; fields: Eingabefelder neu befüllen (nicht während der Eingabe) */
  renderPanel(fields) {
    if (!this.on) return;
    const c = this.env.ctx();
    if (!this.box.firstChild) {
      this.box.innerHTML = `<div class="cc-plan-h"><b>Chance-Risiko-Planer</b><button type="button" class="help-q" data-help="crv" aria-label="Hilfe: Chance-Risiko-Planer" title="Hilfe">?</button><button type="button" class="cc-x" data-pla="close" aria-label="Planer schließen">×</button></div>
        <div class="cc-plan-in">
          ${PARTS.map((k) => `<label class="field cc-pl-${k}"><span>${NAMES[k]} (€)</span><input type="text" inputmode="decimal" autocomplete="off" data-pl="${k}"></label>`).join('')}
          <label class="field"><span>Risiko (% Depot)</span><input type="text" inputmode="decimal" autocomplete="off" data-pl="risk"></label>
        </div>
        <div class="cc-plan-out" aria-live="polite"></div>
        <div class="cc-plan-act"><button type="button" class="btn ghost small" data-pla="reset">Um aktuellen Kurs</button><button type="button" class="btn small" data-pla="apply">Als Order vorbereiten</button></div>
        <p class="small muted cc-plan-note">Linien im Chart lassen sich ziehen. Vorbereitet wird eine Limit-Order mit Bracket (Stop und Take-Profit) im Orderticket – senden musst du selbst. Rechenhilfe, keine Anlageberatung.</p>`;
      fields = true;
    }
    if (fields) {
      for (const k of PARTS) { const el = this.box.querySelector(`[data-pl="${k}"]`); if (document.activeElement !== el) el.value = dec(this.v[k]); }
      const r = this.box.querySelector('[data-pl="risk"]'); if (document.activeElement !== r) r.value = dec(this.riskPct);
    }
    const res = riskPlan({ ...this.v, riskPct: this.riskPct, equity: c.equity, available: c.available, shortCapacity: c.shortCapacity, pos: c.pos, noShort: c.noShort, fees: c.fees, maxQty: c.maxQty });
    this.res = res;
    const out = this.box.querySelector('.cc-plan-out');
    const ap = this.box.querySelector('[data-pla="apply"]');
    ap.disabled = !res.ok || !c.loggedIn;
    ap.textContent = res.side === 'sell' ? 'Als Leerverkauf vorbereiten' : 'Als Kauf vorbereiten';
    if (!c.loggedIn) ap.title = 'Zum Handeln bitte anmelden';
    const crv = Number.isFinite(res.r) ? `<span class="cc-crv ${res.r >= 2 ? 'up' : res.r < 1 ? 'down' : ''}">Chance-Risiko ${esc(rText(res.r))}</span>` : '';
    if (!res.ok && res.side === null) { patch(out, `<p class="small warn">${esc(res.why)}</p>`); return; }
    const rows = [
      crv,
      res.ok ? `<span><b class="num">${int(res.qty)}</b> Stück</span>` : '',
      res.ok ? `<span>Risiko <b class="num down">${eur(res.riskEur)}</b></span>` : '',
      res.ok && res.rewardEur ? `<span>Chance <b class="num up">${eur(res.rewardEur)}</b></span>` : '',
      Number.isFinite(res.needWin) ? `<span title="Ab dieser Trefferquote trägt sich der Plan auf Dauer (ohne Gebühren)">Trefferquote ab <b class="num">${num(res.needWin * 100, 0)} %</b></span>` : '',
    ].filter(Boolean);
    patch(out, `<p class="cc-plan-r">${rows.join('<i aria-hidden="true">·</i>')}</p>${res.ok ? '' : `<p class="small warn">${esc(res.why)}</p>`}${res.capped ? '<p class="small muted">Stückzahl durch Kaufkraft oder Grenzen gekappt.</p>' : ''}`);
  }

  // ---------------------------------------------------------------- im Chart (charttools.js extras)
  zone(G) { return Math.round(G.plotW * 0.6); }

  hit(x, y, G, tol) {
    if (!this.on || x < this.zone(G) - 6) return null;
    for (const k of ['stop', 'target', 'entry']) if (Number.isFinite(this.v[k]) && Math.abs(G.y(this.v[k]) - y) <= tol) return k;
    return null;
  }

  drag(part, x, y, G) {
    const p = G.pAt(Math.max(G.padT, Math.min(G.priceBot, y)));
    this.v[part] = Math.max(0.01, Math.round(p * 100) / 100);
    this.renderPanel(true);
  }

  overlay(ctx, G, layer) {
    if (!this.on) return;
    const { entry, stop, target } = this.v;
    if (!Number.isFinite(entry)) return;
    const x0 = this.zone(G), col = G.col;
    const items = [['target', target, col.up], ['entry', entry, col.fg], ['stop', stop, col.down]].filter(([, p]) => Number.isFinite(p));
    if (layer === 'axis') {
      ctx.font = `600 ${G.font}`;
      for (const [, p, c] of items) {
        const yy = G.y(p);
        if (yy < G.padT - 2 || yy > G.priceBot + 2) continue;
        G.roundRect(G.plotW + 1, yy - 8, G.axisW - 2, 16, 3); ctx.fillStyle = c; ctx.fill();
        ctx.fillStyle = col.bg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(num(p, 2), G.plotW + 6, yy + 0.5);
      }
      return;
    }
    const ye = G.y(entry);
    ctx.save();
    if (Number.isFinite(stop)) { ctx.fillStyle = G.alpha(col.down, 0.14); ctx.fillRect(x0, Math.min(ye, G.y(stop)), G.plotW - x0, Math.abs(G.y(stop) - ye)); }
    if (Number.isFinite(target)) { ctx.fillStyle = G.alpha(col.up, 0.14); ctx.fillRect(x0, Math.min(ye, G.y(target)), G.plotW - x0, Math.abs(G.y(target) - ye)); }
    ctx.font = `600 10.5px ${G.font.replace(/^11px /, '')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const boxes = [];   // Beschriftungen [y, rechter Rand], damit das CRV-Kästchen nicht darüber liegt
    for (const [k, p, c] of items) {
      const yy = G.snap(G.y(p));
      ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.setLineDash(k === 'entry' ? [] : [6, 3]);
      ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(G.plotW, yy); ctx.stroke();
      // Griff: kleiner Balken am linken Rand der Zone
      ctx.setLineDash([]); ctx.fillStyle = c; ctx.fillRect(x0 - 3, yy - 5, 6, 10);
      const pct = k === 'entry' ? '' : ` (${p >= entry ? '+' : '\u2212'}${num(Math.abs(p / entry - 1) * 100, 1)} %)`;
      const t = `${NAMES[k]} ${num(p, 2)}${pct}`;
      const ty = yy + (k === 'target' ? (target > entry ? -9 : 9) : k === 'stop' ? (stop < entry ? 9 : -9) : -9);
      boxes.push([ty, x0 + 14 + ctx.measureText(t).width]);
      ctx.fillStyle = G.alpha(col.bg, 0.85); ctx.fillRect(x0 + 6, ty - 7, ctx.measureText(t).width + 8, 14);
      ctx.fillStyle = c; ctx.fillText(t, x0 + 10, ty + 0.5);
    }
    if (Number.isFinite(this.res?.r)) {
      const t = `CRV ${rText(this.res.r)}`;
      const tw = ctx.measureText(t).width + 12;
      const left = G.plotW - tw - 6;
      const free = (y) => y > G.padT + 9 && y < G.priceBot - 9 && !boxes.some(([by, br]) => Math.abs(by - y) < 17 && br > left);
      const cand = [Number.isFinite(target) ? (ye + G.y(target)) / 2 : NaN, Number.isFinite(stop) ? (ye + G.y(stop)) / 2 : NaN,
        ...boxes.flatMap(([by]) => [by - 18, by + 18])].filter(Number.isFinite);
      const yy = cand.find(free) ?? cand[0] ?? ye - 20;
      G.roundRect(G.plotW - tw - 6, yy - 9, tw, 18, 4); ctx.fillStyle = G.alpha(col.bg, 0.92); ctx.fill();
      ctx.strokeStyle = col.line; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = col.fg; ctx.fillText(t, G.plotW - tw, yy + 0.5);
    }
    ctx.restore();
  }

  /** Text für Screenreader */
  text() {
    if (!this.on || !this.res) return '';
    return `Chance-Risiko-Planer: Einstieg ${num(this.v.entry, 2)}, Stop ${num(this.v.stop, 2)}, Ziel ${num(this.v.target, 2)} Euro${Number.isFinite(this.res.r) ? `, Verhältnis ${rText(this.res.r)}` : ''}.`;
  }
}
