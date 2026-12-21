// Rückblick-Modus im Kurschart: Die Kerzen des gewählten Zeitraums werden eingefroren und Schritt für Schritt
// aufgedeckt (Abspielen, Pause, Schritt vor/zurück, Tempo, Schieberegler). Im Übungsmodus markiert man gedachte Einstiege
// (Kauf oder Leerverkauf zum Schlusskurs der aktuellen Kerze) und sieht beim Weiterspielen das Ergebnis. Alles bleibt
// im Browser – kein Auftrag, kein Einfluss auf Depot oder Rangliste. Rechnung in chartreplay.js.
import { esc, num, patch } from './util.js';
import { REPLAY_SPEEDS, replayStart, replayCut, replayStep, practiceResult } from './chartreplay.js';

export class ChartReplay {
  /**
   * @param {HTMLElement} box Platz für die Bedienung (unter dem Chart)
   * @param {{redraw: () => void, label: (b) => string}} env redraw: Chart mit den sichtbaren Kerzen neu setzen
   */
  constructor(box, env) {
    this.box = box; this.env = env;
    this.on = false; this.src = []; this.warm = []; this.k = 0; this.key = '';
    this.playing = false; this.speed = 2; this.timer = 0;
    this.trades = [];
    box.addEventListener('click', (e) => this.click(e));
    box.addEventListener('input', (e) => { if (e.target.dataset.rp === 'pos') { this.pause(); this.k = Math.round(Number(e.target.value)); this.update(false); } });
    box.addEventListener('change', (e) => { if (e.target.dataset.rp === 'speed') { this.speed = REPLAY_SPEEDS.includes(Number(e.target.value)) ? Number(e.target.value) : 2; if (this.playing) this.play(); } });
  }

  /** Rückblick starten: Kerzen einfrieren (key = Wert|Zeitraum; wechselt er, endet der Rückblick), warm = Vorlauf der Unterfenster */
  start(bars, key, warm = []) {
    if (!bars?.length || bars.length < 3) return false;
    this.src = bars.map((b) => ({ ...b, live: false }));
    this.warm = Array.isArray(warm) ? warm : [];
    this.key = key; this.k = replayStart(this.src.length); this.trades = []; this.on = true;
    this.box.hidden = false;
    this.renderPanel(true);
    return true;
  }

  stop() {
    if (!this.on) return;
    this.pause();
    this.on = false; this.src = []; this.warm = []; this.trades = []; this.key = '';
    this.box.hidden = true;
    this.box.innerHTML = '';
  }

  /** sichtbare Kerzen */
  bars() { return replayCut(this.src, this.k); }

  play() {
    clearInterval(this.timer);
    this.playing = true;
    this.timer = setInterval(() => {
      if (this.k >= this.src.length) { this.pause(); return; }
      this.k = replayStep(this.k, 1, this.src.length);
      this.update(false);
    }, 1000 / this.speed);
    this.renderPanel(false);
  }

  pause() { clearInterval(this.timer); this.timer = 0; if (this.playing) { this.playing = false; this.renderPanel(false); } }

  click(e) {
    const b = e.target.closest('[data-rp]');
    if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    const n = this.src.length;
    const last = this.src[this.k - 1];
    switch (b.dataset.rp) {
      case 'play': if (this.playing) this.pause(); else { if (this.k >= n) this.k = replayStart(n); this.play(); } return;
      case 'back': this.pause(); this.k = replayStep(this.k, -1, n); break;
      case 'fwd': this.pause(); this.k = replayStep(this.k, 1, n); break;
      case 'buy': case 'sell':
        if (!last) return;
        this.trades.push({ side: b.dataset.rp, i: this.k - 1, px: last.c });
        break;
      case 'flat': {
        const open = this.trades.filter((t) => !Number.isFinite(t.exitI) && t.i < this.k);
        for (const t of open) { t.exitI = this.k - 1; t.exitPx = last.c; }
        break;
      }
      case 'clear': this.trades = []; break;
      case 'end': this.env.end(); return;
      default: return;
    }
    this.update(true);
  }

  update(full) {
    // zurückgespult: Übungstrades nach der aktuellen Kerze verwerfen, Ausstiege danach wieder öffnen
    this.trades = this.trades.filter((t) => t.i < this.k);
    for (const t of this.trades) if (t.exitI >= this.k) { delete t.exitI; delete t.exitPx; }
    this.renderPanel(full);
    this.env.redraw();
  }

  renderPanel(full) {
    if (!this.on) return;
    const n = this.src.length, cur = this.src[this.k - 1];
    if (full || !this.box.firstChild) {
      this.box.innerHTML = `<div class="cc-rp-h"><b>Rückblick</b> <span class="muted small">Übung ohne echtes Geld – folgende Kerzen sind ausgeblendet</span><button type="button" class="help-q" data-help="rueckblick" aria-label="Hilfe: Rückblick" title="Hilfe">?</button><button type="button" class="cc-x" data-rp="end" aria-label="Rückblick beenden">×</button></div>
        <div class="cc-rp-ctl" role="group" aria-label="Abspielen">
          <button type="button" class="btn ghost small" data-rp="back" aria-label="Eine Kerze zurück" title="Eine Kerze zurück">&#8722;1</button>
          <button type="button" class="btn small" data-rp="play"></button>
          <button type="button" class="btn ghost small" data-rp="fwd" aria-label="Eine Kerze weiter" title="Eine Kerze weiter">+1</button>
          <label class="cc-rp-speed"><span class="sr">Tempo</span><select data-rp="speed">${REPLAY_SPEEDS.map((s) => `<option value="${s}"${s === this.speed ? ' selected' : ''}>${s} Kerze${s === 1 ? '' : 'n'}/s</option>`).join('')}</select></label>
          <input type="range" data-rp="pos" min="1" max="${n}" step="1" aria-label="Position im Rückblick">
          <span class="cc-rp-pos small muted" aria-live="off"></span>
        </div>
        <div class="cc-rp-ctl cc-rp-pr" role="group" aria-label="Übung">
          <button type="button" class="btn small buy" data-rp="buy">Kauf hier</button>
          <button type="button" class="btn small sell" data-rp="sell">Leerverkauf hier</button>
          <button type="button" class="btn ghost small" data-rp="flat">Glattstellen</button>
          <button type="button" class="btn ghost small" data-rp="clear">Übung leeren</button>
        </div>
        <div class="cc-rp-res small" aria-live="polite"></div>`;
    }
    const play = this.box.querySelector('[data-rp="play"]');
    play.textContent = this.playing ? 'Pause' : this.k >= n ? 'Nochmal' : 'Abspielen';
    const pos = this.box.querySelector('[data-rp="pos"]');
    if (document.activeElement !== pos) pos.value = String(this.k);
    this.box.querySelector('.cc-rp-pos').textContent = `Kerze ${this.k} von ${n}${cur ? ` · ${this.env.label(cur)} · Schluss ${num(cur.c, 2)}` : ''}`;
    const r = practiceResult(this.trades, this.src, this.k);
    const res = this.box.querySelector('.cc-rp-res');
    if (!r.n) { patch(res, '<p class="muted">Markiere mit „Kauf hier“ oder „Leerverkauf hier“ einen gedachten Einstieg zum Schlusskurs der aktuellen Kerze und spiele weiter.</p>'); return; }
    const sg = (x) => `${x > 0 ? '+' : x < 0 ? '\u2212' : '±'}${num(Math.abs(x), 2)} %`;
    patch(res, `<p><b>${r.n} Übungstrade${r.n === 1 ? '' : 's'}</b> · davon ${r.wins} im Plus · zusammen <b class="${r.sum >= 0 ? 'up' : 'down'}">${sg(r.sum)}</b></p>
      <ul class="cc-rp-list">${r.rows.slice(-6).map((t) => `<li><span class="${t.side === 'buy' ? 'up' : 'down'}">${t.side === 'buy' ? 'Kauf' : 'Leerverkauf'}</span> ${esc(this.env.label(this.src[t.i]))} zu ${num(t.px, 2)} · ${t.open ? 'jetzt' : 'raus zu'} ${num(t.exitPx, 2)} · <b class="${t.pct >= 0 ? 'up' : 'down'}">${sg(t.pct)}</b>${t.open ? ' <small class="muted">(offen)</small>' : ''}</li>`).join('')}</ul>`);
  }

  /** Übungstrades im Chart: Dreieck am Einstieg, gestrichelte Linie bis zum Ausstieg bzw. zur aktuellen Kerze */
  overlay(ctx, G, layer) {
    if (!this.on || layer !== 'plot') return;
    const col = G.col;
    const r = practiceResult(this.trades, this.src, this.k);
    ctx.save();
    for (const t of r.rows) {
      const x0 = G.X(t.i), y0 = G.y(t.px), x1 = G.X(t.exitI), y1 = G.y(t.exitPx);
      const c = t.pct >= 0 ? col.up : col.down;
      ctx.strokeStyle = c; ctx.lineWidth = 1.25; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      const d = t.side === 'buy' ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(x0, y0 + 2 * d); ctx.lineTo(x0 - 6, y0 + 12 * d); ctx.lineTo(x0 + 6, y0 + 12 * d); ctx.closePath();
      ctx.fillStyle = t.side === 'buy' ? col.up : col.down; ctx.strokeStyle = col.bg; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke();
      if (!t.open) { ctx.fillStyle = c; ctx.fillRect(x1 - 3, y1 - 3, 6, 6); }
    }
    // Hinweis unten rechts im Kursbereich: Rückblick läuft (oben steht die Kerzen-Info)
    ctx.font = `600 ${G.font}`;
    const lbl = `Rückblick ${this.k}/${this.src.length}`;
    const tw = ctx.measureText(lbl).width + 12;
    const by = G.plotH - 26;
    G.roundRect(G.plotW - tw - 6, by, tw, 18, 4); ctx.fillStyle = G.alpha(col.bg, 0.92); ctx.fill();
    ctx.fillStyle = G.alpha(col.gold, 0.18); ctx.fill();
    ctx.strokeStyle = col.gold; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = col.gold; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(lbl, G.plotW - tw, by + 9.5);
    ctx.restore();
  }
}
