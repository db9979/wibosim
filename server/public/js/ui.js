// UI-Bausteine: Toasts (aria-live), Dialoge mit Fokusführung, Bestätigungen, Glossar-Tooltips.
import { esc, $ } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { art } from './art.js';
import { badge, logoBadge } from './badges.js';
import { logError } from './net.js';
import { holdToast } from './uicore.js';
import { armedButton, rearm } from './feedback.js';
import { GLOSSARY } from './glossary.js';   // Glossar-Kurztexte (reine Daten, auch für den Server)

// ---------------------------------------------------------------- Toasts
const MAX_TOASTS = 3;
/**
 * @param {string} text @param {'info'|'ok'|'err'|'gold'|'warn'} [kind] @param {{title?: string, ms?: number, html?: boolean}} [opt]
 */
const TOAST_ICON = { ok: 'check-circle', info: 'info', warn: 'warn', err: 'urgent', gold: 'star' };
// Hinweise, die von selbst kommen (Freischaltung, „Neu für dich“, Börsenuhr …), sind nicht dringend: Solange ein Dialog offen
// ist, warten sie – am Handy läge die Meldung sonst mitten auf dem Dialog. Fehler, Warnungen, Bestätigungen (ok) und Antworten
// auf eine eigene Eingabe (ohne Titel) kommen sofort. Nach dem Schließen folgen die wartenden der Reihe nach.
const HOLD_MAX = 3, HOLD_MS = 180_000;
const held = [];
let heldTimer = null;
function releaseHeld() {
  heldTimer = null;
  if (stack.length) return;
  while (held.length && Date.now() - held[0].at > HOLD_MS) held.shift();
  const h = held.shift();
  if (!h) return;
  toast(h.text, h.kind, h.opt);
  if (held.length) heldTimer = setTimeout(releaseHeld, matchMedia('(max-width: 760px)').matches ? (h.opt.ms ?? 5000) : 400);
}
/** Meldung unten (Handy: oben). opt: {title, html, ms, now: auch über einem offenen Dialog, icon: Icon-Name, art: Bild-Icon, logo: Symbol, badge: Art (js/badges.js), cls};
 *  liefert das Element, false wenn die Meldung auf das Schließen des Dialogs wartet */
export function toast(text, kind = 'info', opt = {}) {
  if (holdToast(kind, opt, stack.length > 0)) {
    held.push({ text, kind, opt, at: Date.now() });
    if (held.length > HOLD_MAX) held.shift();
    return false;
  }
  if (kind === 'err') logError(`Meldung: ${opt.html ? String(text).replace(/<[^>]*>/g, '') : text}`, 'toast');
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}${opt.cls ? ` ${opt.cls}` : ''}`;
  el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  const mark = opt.art ? art(opt.art, { cls: 't-ic t-art' }) : opt.badge && opt.logo ? logoBadge(opt.logo, opt.badge, { size: 26, cls: 't-ic t-bdg' })
    : opt.badge ? badge(opt.badge, { size: 26, cls: 't-ic t-bdg' }) : opt.logo ? logo(opt.logo, { size: 22, cls: 't-ic' }) : icon(opt.icon ?? TOAST_ICON[kind] ?? 'info', { size: 20, cls: 't-ic' });
  el.classList.add('has-ic');
  el.innerHTML = `${mark}${opt.title ? `<b>${esc(opt.title)}</b>` : ''}<span>${opt.html ? text : esc(text)}</span><button type="button" class="toast-x" aria-label="Meldung schließen">${icon('close', { size: 16 })}</button>`;
  el.querySelector('.toast-x').addEventListener('click', () => el.remove());
  box.append(el);
  const max = matchMedia('(max-width: 760px)').matches ? 1 : MAX_TOASTS;
  while (box.children.length > max) box.firstElementChild.remove();
  setTimeout(() => el.remove(), opt.ms ?? (kind === 'err' ? 7000 : 5000));
  return el;
}

// ---------------------------------------------------------------- Dialoge
const stack = [];
/** Touch-Gerät: dort öffnet ein fokussiertes Feld sofort die Bildschirmtastatur */
export const coarse = () => matchMedia('(pointer: coarse)').matches;

// Verlauf: Ein offener Dialog belegt einen Verlaufseintrag, damit „Zurück“ (Android-Geste, Browser) ihn schließt statt die Seite zu verlassen.
let histModal = false;   // Eintrag für die Dialog-Ebene liegt oben im Verlauf
let popSkip = 0;         // eigene history.back()-Aufrufe, deren popstate ignoriert wird
const afterPop = [];
/** fn erst ausführen, wenn ein laufendes history.back() verarbeitet ist (sonst würde pushState wieder zurückgenommen) */
export function afterHistory(fn) { if (popSkip) afterPop.push(fn); else fn(); }
function pushModalEntry() {
  if (histModal) return;
  try { history.pushState({ ...(history.state ?? {}), wbModal: true }, ''); histModal = true; } catch { /* egal */ }
}
function dropModalEntry() {
  if (!histModal) return;
  histModal = false;
  if (history.state?.wbModal) { popSkip++; history.back(); }
}
window.addEventListener('popstate', (e) => {
  if (popSkip) {
    popSkip--;
    e.stopImmediatePropagation();
    if (!popSkip) while (afterPop.length) afterPop.shift()();
    return;
  }
  if (!histModal) return;
  histModal = false;
  e.stopImmediatePropagation();
  const top = stack[stack.length - 1];
  top?.close(undefined, true);
  if (stack.length) pushModalEntry();   // darunter liegt noch ein Dialog
});
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modalen Dialog öffnen. Liefert {el, close}.
 * @param {string} html @param {{label?: string, wide?: boolean, onClose?: Function, cls?: string}} [opt]
 */
let dlgN = 0;
export function openModal(html, opt = {}) {
  const prev = document.activeElement;
  const bg = document.createElement('div');
  bg.className = 'modal-bg show';
  bg.innerHTML = `<div class="modal ${opt.wide ? 'wide' : ''} ${opt.cls ?? ''}" role="dialog" aria-modal="true" aria-label="${esc(opt.label ?? 'Dialog')}" tabindex="-1">
    <button type="button" class="modal-x" aria-label="Schließen">×</button>${html}</div>`;
  document.body.append(bg);
  const modal = bg.firstElementChild;
  // Ohne eigene Beschriftung: die erste Überschrift des Dialogs benennt ihn (statt nur „Dialog“)
  const head = opt.label ? null : modal.querySelector('h1, h2, h3');
  if (head) { head.id ||= `dlg-h-${++dlgN}`; modal.removeAttribute('aria-label'); modal.setAttribute('aria-labelledby', head.id); }
  let closed = false;
  const close = (val, fromPop = false) => {
    if (closed) return;
    closed = true;
    bg.remove();
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
    if (!stack.length) { document.documentElement.classList.remove('modal-open'); if (!fromPop) dropModalEntry(); if (held.length) { clearTimeout(heldTimer); heldTimer = setTimeout(releaseHeld, 500); } }
    opt.onClose?.(val);
    if (prev && document.contains(prev) && !coarse()) prev.focus?.();
  };
  const entry = { bg, close };
  stack.push(entry);
  document.documentElement.classList.add('modal-open');
  pushModalEntry();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  modal.querySelector('.modal-x').addEventListener('click', () => close());
  // Am Handy den Dialog selbst fokussieren: kein sofortiges Aufklappen der Tastatur, kein Zoom
  const first = coarse() ? modal : modal.querySelector('[autofocus]') ?? modal.querySelector(FOCUSABLE + ':not(.modal-x)') ?? modal;
  setTimeout(() => first.focus({ preventScroll: true }), 0);
  return { el: modal, close };
}

document.addEventListener('keydown', (e) => {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') { e.preventDefault(); top.close(); return; }
  if (e.key === 'Tab') {
    const list = [...top.bg.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1], a = document.activeElement;
    // Fokus auf dem Dialog selbst oder (z. B. nach Neuzeichnen) außerhalb: zurück in den Dialog holen
    if (!list.includes(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
});

// Reiterleisten (role="tablist"): Pfeiltasten, Pos1 und Ende wechseln den Reiter. Die Ansicht wird danach oft
// neu gezeichnet – der Fokus wandert dann auf den neuen Reiter an gleicher Stelle. #sTabs hat eine eigene Steuerung.
document.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
  const tab = e.target.closest?.('[role="tab"]');
  const list = tab?.closest('[role="tablist"]');
  if (!list || list.id === 'sTabs') return;
  const tabs = [...list.querySelectorAll('[role="tab"]')].filter((x) => !x.disabled && x.offsetParent !== null);
  const i = tabs.indexOf(tab);
  if (i < 0) return;
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
  e.preventDefault();
  const label = list.getAttribute('aria-label');
  tabs[j].click();
  tabs[j].focus();
  requestAnimationFrame(() => {
    if (tabs[j].isConnected || !label) return;
    const now = document.querySelector(`[role="tablist"][aria-label="${CSS.escape(label)}"]`);
    [...(now?.querySelectorAll('[role="tab"]') ?? [])].filter((x) => x.offsetParent !== null)[j]?.focus();
  });
});

export const closeAllModals = () => { for (const m of [...stack]) m.close(); };

/**
 * Bestätigungsdialog. Mit `typed` muss der Text exakt eingetippt werden (destruktive Aktionen).
 * Mit `input` wird ein Eingabewert abgefragt. Liefert false/null bei Abbruch, sonst true bzw. den Wert.
 * @param {{title: string, text?: string, html?: string, ok?: string, cancel?: string, danger?: boolean, typed?: string, input?: {label: string, type?: string, value?: any, min?: number, max?: number, step?: any}}} o
 */
export function ask(o) {
  // Button, der den Dialog geöffnet hat: Die Anfrage nach „OK“ zeigt ihre Rückmeldung wieder dort (nicht am Dialog-Button)
  const origin = armedButton();
  return new Promise((resolve) => {
    const inp = o.input;
    const { el, close } = openModal(`
      <h2>${esc(o.title)}</h2>
      ${o.html ?? (o.text ? `<p>${esc(o.text)}</p>` : '')}
      ${o.typed ? `<div class="field"><label for="askTyped">Zur Bestätigung <b>${esc(o.typed)}</b> eintippen</label><input id="askTyped" autocomplete="off" autofocus></div>` : ''}
      ${inp ? `<div class="field"><label for="askInput">${esc(inp.label)}</label><input id="askInput" type="${esc(inp.type ?? 'text')}" value="${esc(inp.value ?? '')}" ${inp.min !== undefined ? `min="${inp.min}"` : ''} ${inp.max !== undefined ? `max="${inp.max}"` : ''} ${inp.step !== undefined ? `step="${inp.step}"` : ''} autofocus></div>` : ''}
      <div class="dlg-actions"><button type="button" class="btn ghost" data-r="no">${esc(o.cancel ?? 'Abbrechen')}</button><button type="button" class="btn ${o.danger ? 'sell' : ''}" data-r="ok" ${o.typed ? 'disabled' : ''}>${esc(o.ok ?? 'Bestätigen')}</button></div>`,
    { label: o.title, onClose: (v) => resolve(v ?? (inp ? null : false)) });
    const okBtn = el.querySelector('[data-r="ok"]');
    const typed = el.querySelector('#askTyped');
    typed?.addEventListener('input', () => { okBtn.disabled = typed.value.trim() !== o.typed; });
    const submit = () => {
      if (okBtn.disabled) return;
      rearm(origin);
      close(inp ? el.querySelector('#askInput').value : true);
    };
    okBtn.addEventListener('click', submit);
    el.querySelector('[data-r="no"]').addEventListener('click', () => close(inp ? null : false));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } });
  });
}

// ---------------------------------------------------------------- Glossar
export { GLOSSARY };

/** Begriff mit Glossar-Tooltip */
export const gl = (term, label = term) => `<span class="gl" tabindex="0" data-gl="${esc(term)}">${esc(label)}</span>`;

let tipEl = null;
let tipFor = null;
function showTip(target) {
  const text = GLOSSARY[target.dataset.gl];
  if (!text) return;
  tipEl ??= Object.assign(document.createElement('div'), { id: 'glTip', className: 'gl-tip', role: 'tooltip' });
  if (!tipEl.isConnected) document.body.append(tipEl);
  tipEl.textContent = text;
  tipEl.hidden = false;
  tipFor = target;
  target.setAttribute('aria-describedby', 'glTip');
  const r = target.getBoundingClientRect();
  const w = Math.min(300, window.innerWidth - 16);
  tipEl.style.width = `${w}px`;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  tipEl.style.left = `${left}px`;
  const h = tipEl.offsetHeight;
  const top = r.bottom + 8 + h > window.innerHeight ? r.top - h - 8 : r.bottom + 8;
  tipEl.style.top = `${Math.max(8, top)}px`;
}
function hideTip() {
  if (tipEl) tipEl.hidden = true;
  tipFor?.removeAttribute('aria-describedby');
  tipFor = null;
}
document.addEventListener('mouseover', (e) => { const t = e.target.closest?.('[data-gl]'); if (t) showTip(t); });
document.addEventListener('mouseout', (e) => { if (e.target.closest?.('[data-gl]')) hideTip(); });
document.addEventListener('focusin', (e) => { const t = e.target.closest?.('[data-gl]'); if (t) showTip(t); else hideTip(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
document.addEventListener('click', (e) => { const t = e.target.closest?.('[data-gl]'); if (t) { if (tipFor === t) hideTip(); else showTip(t); } }, true);
window.addEventListener('scroll', hideTip, true);

// ---------------------------------------------------------------- Browser-Benachrichtigungen
export function browserNotify(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || document.documentElement.dataset.testInst) return;   // Test-Instanz: kein Push
    if (localStorage.getItem('wibo.browserNotify') !== 'true' || !document.hidden) return;
    if (localStorage.getItem('wibo.webpush') === 'true') return;   // Team App: Web Push aktiv – der Server pusht selbst (sonst doppelt)
    new Notification(title, { body, tag: 'wibosim', icon: '/favicon.svg' });
  } catch { /* egal */ }
}
