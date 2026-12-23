// Feier-Effekte: Konfetti, Funken und Münzen (Canvas) sowie große Feier-Karten für echte Meilensteine.
// Bei „Bewegung reduzieren“ gibt es keine Partikel, die Karte erscheint ohne Animation.
import { esc } from './util.js';
import { art } from './art.js';
import { icon } from './icons.js';
import { reducedMotion } from './fx/motion.js';

const reduce = () => reducedMotion();   // Gerät oder eigene Wahl „Animationen reduzieren“
const COLORS = ['#ff5a6e', '#ffd166', '#3ddc97', '#4cc9f0', '#8b6cff', '#ff8a4c', '#ffffff'];

let cv = null;
let ctx = null;
let parts = [];
let raf = 0;
let last = 0;

function canvas() {
  if (cv) return;
  cv = document.createElement('canvas');
  cv.className = 'fx-canvas';
  cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  ctx = cv.getContext('2d');
  resize();
  addEventListener('resize', resize);
}
function resize() {
  if (!cv) return;
  const r = Math.min(devicePixelRatio || 1, 2);
  cv.width = innerWidth * r; cv.height = innerHeight * r;
  ctx.setTransform(r, 0, 0, r, 0, 0);
}

/**
 * Partikel-Explosion. kind: confetti | sparks | coins. x/y: Ursprung in Fensterkoordinaten (Standard: Mitte oben).
 * @param {'confetti'|'sparks'|'coins'} kind
 */
export function burst(kind = 'confetti', { x = innerWidth / 2, y = innerHeight * 0.35, n, spread = 1 } = {}) {
  if (reduce() || document.hidden) return;
  canvas();
  const count = n ?? (kind === 'confetti' ? 140 : kind === 'coins' ? 22 : 60);
  for (let i = 0; i < count; i++) {
    const a = kind === 'sparks' ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9 * spread;
    const v = kind === 'sparks' ? 2 + Math.random() * 5 : kind === 'coins' ? 5 + Math.random() * 6 : 6 + Math.random() * 9;
    parts.push({
      kind, x, y,
      vx: Math.cos(a) * v * (kind === 'confetti' ? 1.2 : 1),
      vy: Math.sin(a) * v,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
      s: kind === 'coins' ? 7 + Math.random() * 4 : kind === 'sparks' ? 1.5 + Math.random() * 2.5 : 4 + Math.random() * 5,
      c: kind === 'sparks' ? (Math.random() < 0.7 ? '#ffd166' : '#ffffff') : COLORS[(Math.random() * COLORS.length) | 0],
      life: 0, max: kind === 'sparks' ? 50 + Math.random() * 30 : 120 + Math.random() * 60,
    });
  }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

function tick(now) {
  const dt = Math.min(2.5, (now - last) / 16.7);
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => (p.life += dt) < p.max && p.y < innerHeight + 40);
  for (const p of parts) {
    const g = p.kind === 'sparks' ? 0.05 : p.kind === 'coins' ? 0.32 : 0.22;
    const drag = p.kind === 'confetti' ? 0.985 : p.kind === 'sparks' ? 0.94 : 0.995;
    p.vx *= drag ** dt; p.vy = p.vy * drag ** dt + g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    const fade = Math.min(1, (p.max - p.life) / 25);
    ctx.globalAlpha = Math.max(0, fade);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.kind === 'confetti') {
      ctx.rotate(p.r);
      ctx.scale(1, Math.cos(p.life * 0.25));
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    } else if (p.kind === 'coins') {
      ctx.scale(Math.abs(Math.cos(p.life * 0.18)) * 0.85 + 0.15, 1);
      ctx.beginPath(); ctx.arc(0, 0, p.s, 0, Math.PI * 2);
      ctx.fillStyle = '#f5b43c'; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = '#c9861a'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, p.s * 0.6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffe9a0'; ctx.stroke();
    } else {
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.beginPath();
      const s = p.s * 2.2;
      ctx.moveTo(0, -s); ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s); ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (parts.length) raf = requestAnimationFrame(tick);
  else { raf = 0; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}

/** Partikel aus einem Element heraus (z. B. aus einer Meldung) */
export function burstFrom(el, kind = 'sparks', opt = {}) {
  if (el === false) return;   // Meldung wartet auf einen offenen Dialog (ui.js toast)
  if (!el?.getBoundingClientRect) return burst(kind, opt);
  const r = el.getBoundingClientRect();
  burst(kind, { x: r.left + r.width / 2, y: r.top + r.height / 2, ...opt });
}

// ---------------------------------------------------------------- Feier-Karte
const queue = [];
let showing = false;

/**
 * Große Feier-Karte (schließt sich selbst). Mehrere Feiern kommen nacheinander.
 * @param {{art?: string, artHtml?: string, kicker?: string, title: string, text?: string, tone?: 'win'|'gold'|'calm',
 *   burst?: 'confetti'|'sparks'|'coins'|null, action?: {label: string, run: Function}, ms?: number}} c
 */
export function celebrate(c) {
  queue.push(c);
  if (!showing) next();
}

function next() {
  if (document.hidden) { document.addEventListener('visibilitychange', next, { once: true }); return; }
  const c = queue.shift();
  if (!c) { showing = false; return; }
  showing = true;
  const el = document.createElement('div');
  el.className = `cel cel-${c.tone ?? 'gold'}`;
  el.innerHTML = `<div class="cel-card" role="dialog" aria-live="polite" aria-label="${esc(c.title)}">
    <div class="cel-pic"><span class="cel-rays" aria-hidden="true"></span>${c.artHtml ?? art(c.art ?? 'sparkles', { cls: 'cel-art' })}</div>
    ${c.kicker ? `<p class="cel-kicker">${esc(c.kicker)}</p>` : ''}
    <h2 class="cel-title">${esc(c.title)}</h2>
    ${c.text ? `<p class="cel-text">${esc(c.text)}</p>` : ''}${c.extraHtml ?? ''}
    <div class="cel-btns">${c.action ? `<button type="button" class="btn" data-cel="go">${esc(c.action.label)}</button>` : ''}<button type="button" class="btn ${c.action ? 'ghost' : ''}" data-cel="ok">Weiter</button></div>
    <button type="button" class="cel-x" data-cel="ok" aria-label="Schließen">${icon('close', { size: 18 })}</button>
  </div>`;
  document.body.append(el);
  const prevFocus = document.activeElement;
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    document.removeEventListener('keydown', onKey, true);
    el.classList.add('out');
    setTimeout(() => { el.remove(); if (prevFocus?.focus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true }); next(); }, reduce() ? 0 : 220);
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cel]');
    if (b?.dataset.cel === 'go') { close(); c.action?.run(); } else if (b || e.target === el) close();
  });
  const card = el.querySelector('.cel-card');
  card.addEventListener('pointerenter', () => clearTimeout(timer));
  let timer = setTimeout(close, c.ms ?? 7000);
  requestAnimationFrame(() => {
    el.classList.add('in');
    el.querySelector('[data-cel="ok"]')?.focus({ preventScroll: true });
    if (c.burst) setTimeout(() => burstFrom(el.querySelector('.cel-pic'), c.burst, c.burst === 'confetti' ? { spread: 1.3 } : {}), 140);
  });
}

// ---------------------------------------------------------------- Medaillen für Erfolge
const MEDAL_TONES = {
  gold: ['#ffe9a0', '#e39a1f'], silver: ['#ffffff', '#a9b4cc'], bronze: ['#ffcf9e', '#c06a2b'],
  green: ['#a7f3c9', '#16a06b'], blue: ['#bcd5ff', '#3b6fe0'], violet: ['#ddd0ff', '#7350e0'], red: ['#ffc2c9', '#d8344f'],
};
const ACH_TONE = {
  first_trade: 'green', trades_100: 'blue', trades_1000: 'violet', diversified: 'green', return_10: 'green', return_50: 'gold', millionaire: 'gold',
  drawdown: 'red', comeback: 'blue', voter: 'blue', short_profit: 'violet', margin_call: 'red', dividend_5: 'gold', risk_manager: 'blue',
  battle_win: 'bronze', battle_10: 'silver', elo_1200: 'gold', season_gold: 'gold', season_silver: 'silver', season_bronze: 'bronze',
  tournament_win: 'gold', networker: 'green', networker_3: 'blue', networker_10: 'violet', lever_first: 'violet', lever_double: 'gold', lever_ko: 'red',
  // Firmenleben
  ipo_first: 'green', ipo_5: 'blue', ipo_rocket: 'gold', split_held: 'green', spinoff_received: 'green', merger_converted: 'blue',
  delist_paid: 'silver', squeeze_profit: 'gold', squeeze_out: 'gold', delist_zero: 'red', sold_before_default: 'blue', short_default: 'violet', turnaround_bet: 'gold', activist_win: 'gold', corp_chronicler: 'bronze',
  // Sonderereignisse
  evt_special_play: 'blue', evt_special_win: 'gold', evt_special_all: 'violet', evt_final_podium: 'silver', evt_final_win: 'gold',
};
/** Erfolge, die eher Lehrgeld sind – ohne Konfetti */
export const SOBER_ACH = new Set(['drawdown', 'margin_call', 'lever_ko', 'delist_zero']);

/** Farbton einer Erfolgs-Medaille */
export const achTone = (id) => ACH_TONE[id] ?? 'gold';

/** Große Medaille (Bild) für einen Erfolg */
export function achMedal(a, cls = 'cel-art') {
  const [c1, c2] = MEDAL_TONES[achTone(a.id)];
  const inner = icon(a.icon ?? 'medal').replace('<svg ', '<svg x="20" y="26" width="24" height="24" ');
  return art('medal', { cls, c1, c2, inner });
}
