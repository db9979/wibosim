// Zustand von Aktions-Buttons während einer Serveranfrage: busy → ✓ (grün) bzw. ✗ (rot) → alter Zustand.
// Ohne DOM-Abhängigkeit (Elemente brauchen nur disabled, isConnected, setAttribute/removeAttribute, classList),
// damit die Logik auch in Node getestet werden kann. Die Verdrahtung mit Klicks und Anfragen steckt in feedback.js.

export const OK_MS = 900;
export const ERR_MS = 1300;
const RANK = { ok: 0, timeout: 1, err: 2 };

/**
 * @param {{setTimer?: Function, clearTimer?: Function, find?: (el: any) => any, now?: () => number, window?: number}} [opt]
 *  find: Ersatz für ein inzwischen neu gerendertes Element suchen (gleiche id bzw. data-Attribute) – sonst null.
 *  window: so lange (ms) nach dem Klick binden sich Anfragen noch an den Button.
 */
export function createButtonState(opt = {}) {
  const setTimer = opt.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opt.clearTimer ?? ((t) => clearTimeout(t));
  const find = opt.find ?? (() => null);
  const now = opt.now ?? (() => Date.now());
  const WINDOW = opt.window ?? 50;
  /** Zustand je Button; wird beim Neu-Rendern auf den Ersatz übertragen */
  const st = new WeakMap();
  /** Zustände mit laufender Anfrage oder sichtbarer Bestätigung */
  const active = new Set();
  let armed = null;   // {el, at}

  const setBusy = (el, on) => {
    if (on) { el.disabled = true; el.setAttribute('aria-busy', 'true'); el.classList.add('is-busy'); }
    else { el.removeAttribute('aria-busy'); el.classList.remove('is-busy'); }
  };
  const clearFlash = (s) => {
    if (s.timer) { clearTimer(s.timer); s.timer = null; }
    if (s.flash) { try { s.flash.classList.remove('is-ok', 'is-err'); } catch { /* weg */ } s.flash = null; s.cls = null; }
    if (!s.n) active.delete(s);
  };
  const stateOf = (el) => {
    let s = st.get(el);
    if (!s) { s = { el, n: 0, result: 'ok', wasDisabled: false, timer: null, flash: null, cls: null }; st.set(el, s); }
    return s;
  };

  /** Klick bzw. Absenden merken: Anfragen der nächsten WINDOW ms gehören zu diesem Button */
  function arm(el) { armed = el ? { el, at: now() } : null; }
  /** Button, an den sich eine jetzt startende Anfrage bindet (oder null) */
  function claim() {
    if (!armed) return null;
    if (now() - armed.at > WINDOW) { armed = null; return null; }
    return armed.el;
  }

  /** Anfrage beginnt: Button sperren und Spinner zeigen (Referenzzählung bei mehreren Anfragen) */
  function begin(el) {
    if (!el) return null;
    const s = stateOf(el);
    clearFlash(s);
    if (s.n === 0) { s.result = 'ok'; s.wasDisabled = !!el.disabled; setBusy(el, true); }
    s.n++;
    active.add(s);
    let done = false;
    return {
      get el() { return s.el; },
      /** @param {'ok'|'err'|'timeout'} result */
      end(result = 'ok') { if (!done) { done = true; finish(s, result); } },
    };
  }

  function finish(s, result) {
    if ((RANK[result] ?? 0) > (RANK[s.result] ?? 0)) s.result = result;
    s.n = Math.max(0, s.n - 1);
    if (s.n > 0) return;
    let el = s.el;
    try { el.disabled = s.wasDisabled; setBusy(el, false); } catch { /* Element nicht mehr nutzbar */ }
    active.delete(s);
    if (s.result === 'timeout') return;          // keine Bestätigung: Ausgang unklar, Hinweis kommt als Meldung
    if (el.isConnected === false) { el = find(el); if (!el) return; if (el !== s.el) { st.set(el, s); s.el = el; } }
    s.cls = s.result === 'err' ? 'is-err' : 'is-ok';
    try { el.classList.add(s.cls); } catch { return; }
    s.flash = el;
    active.add(s);
    s.timer = setTimer(() => { s.timer = null; clearFlash(s); }, s.cls === 'is-ok' ? OK_MS : ERR_MS);
  }

  /**
   * Nach einem Neu-Rendern: Zustand (Spinner bzw. ✓/✗) auf den Ersatz-Button übertragen, damit die Rückmeldung
   * sichtbar bleibt, auch wenn die Liste mit dem Button gerade neu gezeichnet wurde.
   */
  function refresh() {
    for (const s of [...active]) {
      const cur = s.n > 0 ? s.el : s.flash;
      if (!cur || cur.isConnected !== false) continue;
      const r = find(cur);
      if (!r || r === cur) continue;
      st.set(r, s);
      if (s.n > 0) { s.el = r; setBusy(r, true); }
      else if (s.cls) { s.flash = r; s.el = r; try { r.classList.add(s.cls); } catch { /* egal */ } }
    }
  }

  return { arm, claim, armedEl: claim, begin, refresh, hasActive: () => active.size > 0, busyCount: (el) => st.get(el)?.n ?? 0 };
}
