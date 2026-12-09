// Rückmeldung für Aktions-Buttons: Ein Klick (bzw. das Absenden eines Formulars) wird kurz gemerkt. Startet direkt
// danach eine verändernde Anfrage (REST ≠ GET oder WebSocket-Aktion), bindet sie sich an diesen Button:
// sofort gesperrt mit Spinner, danach kurz ✓ bzw. ✗. Bleibt die Antwort aus, kommt nach 8 s ein Hinweis.
// Ist die WebSocket-Verbindung getrennt, werden Klicks auf WebSocket-Aktionen abgefangen.
// Abschalten je Button/Bereich mit data-nofeedback.
import { createButtonState } from './btnstate.js';
import { toast } from './ui.js';

export const NO_REPLY_MS = 8000;
export const OFFLINE_TEXT = 'Verbindung getrennt – wird wiederhergestellt …';
const NO_REPLY = 'Keine Antwort vom Server – der Befehl ist möglicherweise nicht angekommen.';

// Navigation und reine Bedienelemente binden sich nie (auch wenn sie nebenbei etwas laden)
const NAV = 'nav, .bnav, .mainnav, [role="tab"], .modal-x, .toast-x, [data-nofeedback]';
// Aktionen, die über den WebSocket senden (für das Abfangen bei getrennter Verbindung)
const WS_ACTS = ['cancel', 'cancelAll', 'vote', 'cosign', 'withdrawBill', 'elVote', 'ncVote', 'partyJoin', 'partyLeave', 'tip', 'alertDel', 'ipoCancel',
  'tender', 'watch', 'alert', 'anaLike', 'respond', 'queueLeave', 'queueBot', 'rematch', 'clanJoin', 'clanDecline', 'clanLeave', 'clanKick', 'clanOpen',
  'fundOpen', 'fundRedeemAll', 'tourJoin', 'tourLeave', 'unfollow', 'readAll', 'readOne', 'todoClaim', 'todoHide', 'todoUnhide', 'todoDecide', 'todoPlan'];
const WS_FORMS = ['#ticket', '#propForm', '#foundForm', '#donateForm', '#clanCreateForm', '#clanInviteForm', '#fundInvestForm', '#fundRedeemForm',
  '#challengeForm', '#queueForm', '#followForm', '.agm-form', '.ipo-form', '.c-form', '.ana-form', '#derivTicket'];
export const WS_SEL = [...WS_ACTS.map((a) => `[data-act="${a}"]`), ...WS_FORMS.map((f) => `${f} [type="submit"]`), '[data-pf="follow"]', '[data-pf="unfollow"]', '[data-ws]'].join(',');

/** Gleichen Button nach einem Neu-Rendern wiederfinden (id, sonst alle data-Attribute) */
function findReplacement(el) {
  try {
    if (el.id) return document.getElementById(el.id);
    const attrs = [...el.attributes].filter((a) => a.name.startsWith('data-') && !a.name.startsWith('data-ws'));
    if (!attrs.length) return null;
    const sel = `${el.tagName.toLowerCase()}${attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('')}`;
    const list = document.querySelectorAll(sel);
    return list.length === 1 ? list[0] : null;
  } catch { return null; }
}

const bs = createButtonState({ find: findReplacement });

/** Button, an den sich eine jetzt startende Anfrage binden würde */
export const armedButton = () => bs.armedEl();
/** Nach einem Bestätigungsdialog: Anfragen wieder dem ursprünglichen Button zuordnen */
export function rearm(el) { if (el) bs.arm(el); }

let wsActive = false;     // nur im Spiel (Admin-Bereich arbeitet ohne WebSocket)
let online = true;
let lastOfflineToast = 0;

function offlineToast() {
  if (Date.now() - lastOfflineToast < 2500) return;
  lastOfflineToast = Date.now();
  toast(OFFLINE_TEXT, 'warn', { title: 'Keine Verbindung', ms: 4000 });
}
const blocked = (el) => wsActive && !online && el.matches?.(WS_SEL);

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const el = e.target?.closest?.('button, input[type="submit"], input[type="button"]');
    if (!el || el.disabled) return;
    if (el.closest(NAV)) { bs.arm(null); return; }
    if (blocked(el)) { e.preventDefault(); e.stopImmediatePropagation(); offlineToast(); return; }
    bs.arm(el);
  }, true);
  document.addEventListener('submit', (e) => {
    const f = e.target;
    const sub = e.submitter ?? f.querySelector?.('[type="submit"]');
    if (!sub || sub.closest(NAV)) return;
    if (blocked(sub)) { e.preventDefault(); e.stopImmediatePropagation(); offlineToast(); return; }
    bs.arm(sub);
  }, true);
  // iOS Safari zeigt :active nur, wenn es irgendwo einen Touch-Listener gibt
  document.addEventListener('touchstart', () => {}, { passive: true });
  // Listen werden oft komplett neu gezeichnet: Spinner bzw. ✓/✗ auf den neuen Button übertragen
  const watch = () => new MutationObserver(() => { if (bs.hasActive()) bs.refresh(); }).observe(document.body, { childList: true, subtree: true });
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
}

/**
 * Anfrage beginnt (aus net.js). Liefert {done(ok)}; nach NO_REPLY_MS ohne Antwort: Hinweis und Button zurücksetzen.
 * @param {{ws?: boolean, order?: boolean, important?: boolean}} [o] important: Hinweis auch ohne gebundenen Button
 */
export function track(o = {}) {
  let el = bs.claim();
  if (el && el.isConnected === false) el = findReplacement(el);
  const hadFocus = !!el && document.activeElement === el;
  const h = el ? bs.begin(el) : null;
  if (el && o.ws) el.dataset.ws = '1';
  let state = 'open';
  const restoreFocus = () => {
    if (!hadFocus || !el?.isConnected) return;
    const a = document.activeElement;
    if (!a || a === document.body) el.focus({ preventScroll: true });
  };
  const timer = el || o.important ? setTimeout(() => {
    if (state !== 'open') return;
    state = 'timeout';
    h?.end('timeout');
    restoreFocus();
    toast(`${NO_REPLY} ${o.order ? 'Bitte Orderliste prüfen.' : 'Bitte prüfe gleich, ob die Aktion übernommen wurde.'}`, 'warn', { title: 'Keine Antwort', ms: 10_000 });
  }, NO_REPLY_MS) : null;
  return {
    el,
    get timedOut() { return state === 'timeout'; },
    done(ok) {
      if (state !== 'open') return;
      state = 'done';
      clearTimeout(timer);
      h?.end(ok ? 'ok' : 'err');
      restoreFocus();
    },
  };
}

// ---------------------------------------------------------------- Verbindungsstatus
let mo = null;
function markOffline(root) {
  for (const el of root.querySelectorAll?.(WS_SEL) ?? []) if (!el.hasAttribute('data-wsoff')) { el.setAttribute('data-wsoff', ''); el.setAttribute('aria-disabled', 'true'); }
}
/** Vom Netzmodul: WebSocket wird benutzt / Verbindung offen oder getrennt */
export function setWsState(open) {
  wsActive = true;
  if (open === online) return;
  online = open;
  const root = document.documentElement;
  root.classList.toggle('ws-offline', !open);
  if (!open) {
    markOffline(document);
    mo ??= new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches(WS_SEL)) markOffline(n.parentNode ?? n); else markOffline(n); } });
    mo.observe(document.body, { childList: true, subtree: true });
  } else {
    mo?.disconnect();
    for (const el of document.querySelectorAll('[data-wsoff]')) { el.removeAttribute('data-wsoff'); el.removeAttribute('aria-disabled'); }
  }
}
