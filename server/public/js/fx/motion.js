// Bewegung auf Zahlen: Kurse, Depotwert und Kennzahlen blitzen bei einer Änderung kurz grün bzw. rot auf und zählen
// weich zum neuen Wert, statt zu springen. Arbeitet als Beobachter (MutationObserver) neben patch()/setText()/morph():
// Die Oberfläche zeichnet wie bisher; dieses Modul merkt sich je Zahlenplatz den letzten Wert und spielt nur die
// Animation darüber. Eigene Zwischenstände werden nach jedem Schritt aus der Beobachtung genommen (takeRecords), der
// Endtext ist immer genau der Text, den die Oberfläche gesetzt hat.
// Außerdem: Einstellung „Animationen reduzieren“ (Standard: folgt prefers-reduced-motion) und der kleine Fortschrittsring
// an der Börsenuhr.
import { store } from '../util.js';

// ---------------------------------------------------------------- Einstellung „Animationen reduzieren“
const KEY = 'reduceMotion';   // true | false | null (= wie das Gerät)
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** gespeicherte Wahl: true, false oder null (folgt dem Gerät) */
export const motionPref = () => { const v = store.get(KEY, null); return v === true || v === false ? v : null; };
/** Sollen Animationen unterbleiben? */
export const reducedMotion = () => motionPref() ?? !!mq?.matches;

function applyMotion() {
  if (typeof document === 'undefined') return;
  const r = reducedMotion();
  if (r) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion;
  if (r) stopAll();
}
/** Einstellung setzen (true/false; null = wieder dem Gerät folgen) */
export function setReducedMotion(v) {
  if (v === null) store.del(KEY); else store.set(KEY, !!v);
  applyMotion();
  document.dispatchEvent(new CustomEvent('wibo:motion', { detail: { reduce: reducedMotion() } }));
}

/** Schalter für die Einstellungen (Abschnitt „Darstellung“) */
export const motionPrefHtml = () => `<label class="check fx-motion-pref"><input type="checkbox" id="sMotion" ${reducedMotion() ? 'checked' : ''}> Animationen reduzieren
  <small class="muted block">Keine aufblitzenden oder hochzählenden Zahlen, Feiern ohne Konfetti. ${motionPref() === null ? 'Folgt gerade der Einstellung deines Geräts.' : 'Eigene Wahl auf diesem Gerät.'}</small></label>`;
/** Schalter in den Einstellungen anbinden */
export function bindMotionPref(root) {
  const c = root.querySelector('#sMotion');
  if (!c) return;
  c.addEventListener('change', () => {
    // entspricht die Wahl dem Gerät, wieder dem Gerät folgen (so wirkt eine spätere Änderung am Gerät weiter)
    setReducedMotion(c.checked === !!mq?.matches ? null : c.checked);
    const s = c.closest('label')?.querySelector('small');
    if (s) s.textContent = `Keine aufblitzenden oder hochzählenden Zahlen, Feiern ohne Konfetti. ${motionPref() === null ? 'Folgt gerade der Einstellung deines Geräts.' : 'Eigene Wahl auf diesem Gerät.'}`;
  });
}

// ---------------------------------------------------------------- Zahlen lesen und schreiben (deutsches Format)
const NUM_RE = /([−-]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?/;
/**
 * Erste Zahl in einem Text: {v, dec, group, minus, pre, post} oder null
 * @param {string} s
 */
export function parseNum(s) {
  const m = NUM_RE.exec(s ?? '');
  if (!m) return null;
  const int = m[2].replace(/\./g, '');
  const v = Number(`${int}${m[3] ? `.${m[3]}` : ''}`) * (m[1] ? -1 : 1);
  if (!Number.isFinite(v)) return null;
  return { v, dec: m[3]?.length ?? 0, group: m[2].includes('.'), minus: m[1] || '−', pre: s.slice(0, m.index), post: s.slice(m.index + m[0].length) };
}
/** Zahl im Format der Vorlage p (Nachkommastellen, Tausenderpunkte, Minuszeichen) */
export function fmtLike(v, p) {
  const a = Math.abs(v);
  let [i, f] = a.toFixed(p.dec).split('.');
  if (p.group || a >= 10000) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sgn = v < 0 && Number(a.toFixed(p.dec)) !== 0 ? p.minus : '';
  return `${p.pre}${sgn}${i}${f ? `,${f}` : ''}${p.post}`;
}

// ---------------------------------------------------------------- Beobachter
/** Zahlenplätze: Kopfzeile, Kennzahl-Kacheln, Indexleiste, Marktliste, Depot-Positionen */
export const NUM_SEL = '#hEquity, #hIndex, .td-kpi > b, .idx-chip > b.num, #mlist td.num, .dp-ptable td.num, .dp-pc-val > b.num';
const CAP = 24;          // höchstens so viele Zahlen je Schub animieren (lange Listen: der Rest springt)
const SCAN_CAP = 160;    // höchstens so viele Kandidaten je Schub prüfen
const DUR = 560;         // Dauer des Hochzählens (ms)
const FLASH = 650;       // Dauer des Aufblitzens (ms)

const last = new Map();  // Platz → letzter Wert
const anims = new Map(); // Platz → laufende Zählung {node, from, to, p, t0, target}
let obs = null;
let raf = 0;
let colors = null;

/** Text des ersten Textknotens mit einer Ziffer (eigene Kinder zuerst, sonst in der Tiefe) */
function numNode(el) {
  for (const n of el.childNodes) if (n.nodeType === 3 && /\d/.test(n.data)) return n;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (/\d/.test(n.data)) return n;
  return null;
}
/** stabiler Schlüssel eines Zahlenplatzes: Anker (id, data-sym, data-k) plus Weg dorthin */
function slotKey(el) {
  const path = [];
  let n = el;
  for (let depth = 0; n && n !== document.body && depth < 12; depth++) {
    if (n.id) return `#${n.id}/${path.join('/')}`;
    if (n.dataset?.sym) return `s:${n.dataset.sym}/${path.join('/')}`;
    if (n.dataset?.k) return `k:${n.dataset.k}/${path.join('/')}`;
    if (n.nodeName === 'TR' || n.nodeName === 'LI') {
      const s = n.querySelector('[data-sym]');
      if (s) { const v = n.closest('[id]'); return `${v ? v.id : ''}|s:${s.dataset.sym}|${n.nodeName}/${path.join('/')}`; }
    }
    const p = n.parentElement;
    if (!p) break;
    path.unshift(`${n.nodeName}${Array.prototype.indexOf.call(p.children, n)}`);
    n = p;
  }
  return null;
}

function readColors() {
  const cs = getComputedStyle(document.documentElement);
  const up = cs.getPropertyValue('--up').trim() || '#2bd36b', down = cs.getPropertyValue('--down').trim() || '#ff5c5c';
  colors = { up: `color-mix(in srgb, ${up} 30%, transparent)`, down: `color-mix(in srgb, ${down} 30%, transparent)` };
}

function collect(records) {
  const set = new Set();
  const add = (el) => { if (set.size < SCAN_CAP) set.add(el); };
  for (const r of records) {
    let t = r.target.nodeType === 3 ? r.target.parentElement : r.target;
    if (!t) continue;
    const hit = t.closest?.(NUM_SEL);
    if (hit) add(hit);
    for (const a of r.addedNodes) {
      if (a.nodeType !== 1) continue;
      if (a.matches(NUM_SEL)) add(a);
      else if (a.firstElementChild) for (const x of a.querySelectorAll(NUM_SEL)) add(x);
    }
  }
  return set;
}

function onMutations(records) {
  if (!records.length) return;
  const els = collect(records);
  if (!els.size) return;
  const reduce = reducedMotion();
  const vh = innerHeight, vw = innerWidth;
  const todo = [];
  // erst lesen (Schlüssel, Werte, Sichtbarkeit), dann schreiben – kein Wechsel von Lesen und Schreiben
  for (const el of els) {
    if (!el.isConnected) continue;
    const key = slotKey(el);
    if (!key) continue;
    const node = numNode(el);
    const p = node && parseNum(node.data);
    if (!p) continue;
    const prev = last.get(key);
    const run = anims.get(key);
    last.set(key, p.v);
    if (run && run.node === node && node.data === run.target) continue;   // eigener Zwischenstand
    if (run) anims.delete(key);
    if (prev === undefined || prev === p.v || reduce || document.hidden || todo.length >= CAP) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    const from = run ? run.cur : prev;
    todo.push({ el, key, node, p, from, to: p.v, up: p.v > prev });
  }
  if (!todo.length) return;
  if (!colors) readColors();
  const t0 = performance.now();
  for (const x of todo) {
    // Aufblitzen über die Web Animations API: keine Klassen und Attribute, die patch()/morph() stören könnten
    x.el.animate?.([{ backgroundColor: x.up ? colors.up : colors.down }, { backgroundColor: 'transparent' }], { duration: FLASH, easing: 'ease-out' });
    // Zahlen mit sehr großen Sprüngen (z. B. Neuaufbau) nicht zählen, nur blitzen
    if (Math.abs(x.to - x.from) > Math.max(1, Math.abs(x.to)) * 2) continue;
    const target = x.node.data;
    anims.set(x.key, { node: x.node, from: x.from, to: x.to, p: x.p, t0, target, cur: x.from });
    x.node.data = fmtLike(x.from, x.p);
  }
  obs.takeRecords();
  if (!raf && anims.size) raf = requestAnimationFrame(step);
}

const ease = (t) => 1 - (1 - t) ** 3;
function step(now) {
  raf = 0;
  for (const [k, a] of anims) {
    const t = Math.min(1, (now - a.t0) / DUR);
    if (!a.node.isConnected) { anims.delete(k); continue; }
    if (t >= 1) { a.node.data = a.target; anims.delete(k); continue; }
    a.cur = a.from + (a.to - a.from) * ease(t);
    const s = fmtLike(a.cur, a.p);
    if (a.node.data !== s) a.node.data = s;
  }
  obs?.takeRecords();
  if (anims.size) raf = requestAnimationFrame(step);
}

/** alle laufenden Zählungen sofort auf den Endwert setzen */
function stopAll() {
  for (const a of anims.values()) if (a.node.isConnected) a.node.data = a.target;
  anims.clear();
  obs?.takeRecords();
}

// ---------------------------------------------------------------- Fortschrittsring an der Börsenuhr
/**
 * Ring um den Phasenpunkt: Anteil des fortlaufenden Handels, der schon vorbei ist (bis zur Schlussauktion).
 * Außerhalb des fortlaufenden Handels verschwindet der Ring.
 * @param {{phase?: string, after?: string|null, openAt?: number, closeAt?: number}|null} m @param {number} t jetzt (Serverzeit)
 */
export function paintRing(m, t) {
  const ph = document.getElementById('phase');
  if (!ph) return;
  let ring = ph.querySelector('.fx-ring');
  const on = m && m.phase === 'continuous' && !m.after && m.closeAt > m.openAt && t >= m.openAt - 60_000;
  if (!on) { if (ring && !ring.hidden) { ring.hidden = true; ph.classList.remove('fx-has-ring'); } return; }
  if (!ring) {
    ring = document.createElement('span');
    ring.className = 'fx-ring';
    ring.setAttribute('aria-hidden', 'true');
    ring.innerHTML = '<svg viewBox="0 0 20 20" width="20" height="20" focusable="false"><circle class="fx-ring-bg" cx="10" cy="10" r="8"/><circle class="fx-ring-fg" cx="10" cy="10" r="8" pathLength="100" transform="rotate(-90 10 10)"/></svg>';
    ph.querySelector('.phase-dot')?.after(ring);
  }
  if (ring.hidden) { ring.hidden = false; }
  ph.classList.add('fx-has-ring');
  const f = Math.max(0, Math.min(1, (t - m.openAt) / (m.closeAt - m.openAt)));
  const off = String(Math.round((1 - f) * 1000) / 10);
  const fg = ring.firstChild.lastChild;
  if (fg.getAttribute('stroke-dashoffset') !== off) fg.setAttribute('stroke-dashoffset', off);
  ring.classList.toggle('fx-ring-late', f > 0.9);
}

// ---------------------------------------------------------------- Start
let inited = false;
export function initMotion() {
  if (inited || typeof MutationObserver === 'undefined') return;
  inited = true;
  applyMotion();
  mq?.addEventListener?.('change', () => { if (motionPref() === null) applyMotion(); });
  addEventListener('storage', (e) => { if (e.key === null || e.key === `wibo.${KEY}`) applyMotion(); });
  document.addEventListener('wibo:theme', () => { colors = null; });
  obs = new MutationObserver(onMutations);
  obs.observe(document.body, { subtree: true, childList: true, characterData: true });
}
