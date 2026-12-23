// Käfer-Knopf: Fehler melden. Sammelt Fehlermeldungen und die letzten Aktionen (aus net.js), nimmt einen
// Screenshot der aktuellen Ansicht auf und schickt alles an den Server – von dort geht es per E-Mail an den Admin.
import { art } from './art.js';
import { S, loggedIn } from './state.js';
import { api, trail, errorLog, logError, conn } from './net.js';
import { toast, openModal, coarse } from './ui.js';
import { esc, $, plural } from './util.js';

// ---------------------------------------------------------------- Fehler mitschneiden
function markBug() { const d = $('#bugDot'); if (d) d.hidden = false; }
// Schlanke Meldung an den Server für den Diagnose-Export: nur Fehlertext und Fundstelle, keine Spielerdaten;
// höchstens fünf je Seitenaufruf, gleiche Meldung nur einmal, mindestens 20 s Abstand
const sentErr = new Set();
let lastErrAt = 0;
function reportClientErr(msg, where) {
  try {
    const m = String(msg ?? '').slice(0, 200), now = Date.now();
    if (!m || sentErr.has(m) || sentErr.size >= 5 || now - lastErrAt < 20_000) return;
    sentErr.add(m); lastErrAt = now;
    fetch('/api/clienterr', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ msg: m, where: String(where ?? '').replace(location.origin, '').split('?')[0].slice(0, 120) }) }).catch(() => {});
  } catch { /* nur Statistik */ }
}
// harmlose Browser-Meldungen ohne Folgen (ResizeObserver meldet nur verschobene Messungen) – kein roter Punkt, kein Eintrag
const BENIGN = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/;
addEventListener('error', (e) => { if (BENIGN.test(e.message ?? '')) { e.stopImmediatePropagation(); return; } const where = e.filename ? `${e.filename.replace(location.origin, '')}:${e.lineno}:${e.colno}` : ''; logError(e.message || 'Fehler', where); markBug(); reportClientErr(e.message || 'Fehler', where); });
addEventListener('unhandledrejection', (e) => { const msg = `Unbehandelt: ${e.reason?.message ?? String(e.reason)}`, where = e.reason?.stack?.split('\n')[1]?.trim() ?? ''; logError(msg, where); markBug(); reportClientErr(msg, where); });
const origErr = console.error.bind(console);
console.error = (...a) => {
  try { logError(a.map((x) => (x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' '), 'console'); } catch { /* egal */ }
  origErr(...a);
};

// ---------------------------------------------------------------- Screenshot (ohne Fremdbibliothek)
// Die Seite wird als SVG mit eingebettetem HTML und allen Styles nachgezeichnet und auf ein Canvas gemalt.
async function screenshot() {
  const w = innerWidth, h = innerHeight, sy = scrollY;
  const css = [...document.styleSheets].map((ss) => { try { return [...ss.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
  const live = document.documentElement;
  const clone = live.cloneNode(true);
  for (const s of clone.querySelectorAll('script, .modal-bg, #toasts, #glTip')) s.remove();
  // Formularwerte übernehmen (Passwörter nie)
  const li = live.querySelectorAll('input, textarea, select'), ci = clone.querySelectorAll('input, textarea, select');
  li.forEach((el, i) => {
    const c = ci[i];
    if (!c) return;
    if (el.type === 'password') { c.setAttribute('value', ''); return; }
    if (el.tagName === 'TEXTAREA') c.textContent = el.value;
    else if (el.tagName === 'SELECT') { for (const [j, o] of [...c.options].entries()) { if (j === el.selectedIndex) o.setAttribute('selected', ''); else o.removeAttribute('selected'); } }
    else if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) c.setAttribute('checked', ''); else c.removeAttribute('checked'); }
    else c.setAttribute('value', el.value);
  });
  // Charts (Canvas) als Bild übernehmen
  const lc = live.querySelectorAll('canvas'), cc = clone.querySelectorAll('canvas');
  lc.forEach((el, i) => {
    try {
      const img = document.createElement('img');
      img.src = el.toDataURL('image/png');
      img.setAttribute('style', `width:${el.clientWidth}px;height:${el.clientHeight}px;display:block`);
      cc[i]?.replaceWith(img);
    } catch { /* egal */ }
  });
  const style = document.createElement('style');
  // Animationen aus: Im nachgezeichneten Bild beginnen sie von vorn – eingeblendete Bereiche wären noch unsichtbar
  style.textContent = `${css}\n*, *::before, *::after { animation: none !important; transition: none !important; }`;
  clone.querySelector('head')?.append(style);
  // Nur den sichtbaren Ausschnitt nachzeichnen: Das SVG ist so groß wie der Bildschirm, der Inhalt wird um die
  // Scrollhöhe nach oben verschoben. Ein SVG über die ganze Seitenhöhe zeichnet iOS-Safari leer (Größengrenze für Bilder).
  clone.setAttribute('style', `${clone.getAttribute('style') ?? ''};width:${w}px;height:${h}px;overflow:hidden`);
  const cb = clone.querySelector('body');
  if (cb && sy) cb.setAttribute('style', `${cb.getAttribute('style') ?? ''};position:relative;top:${-sy}px`);
  // Verschachtelte Scrollbereiche (Listen, Tabellen) auf ihren sichtbaren Stand bringen
  const ls = live.querySelectorAll('*'), cs = clone.querySelectorAll('*');
  if (ls.length === cs.length) ls.forEach((el, i) => { if (el.scrollTop > 0 && el !== live && el !== document.body) cs[i].setAttribute('style', `${cs[i].getAttribute('style') ?? ''};transform:translateY(${-el.scrollTop}px)`); });
  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const scale = Math.min(1.5, devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
  const ctx = cv.getContext('2d');
  const bg = getComputedStyle(document.body).backgroundColor || '#fff';
  // WebKit malt eingebettetes HTML beim ersten Zeichnen oft noch leer: bis zu dreimal mit kurzer Pause zeichnen, bis das
  // Bild nicht mehr einfarbig ist
  for (let k = 0; k < 3; k++) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, w, h, 0, 0, cv.width, cv.height);
    if (!flat(ctx, cv)) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  return cv.toDataURL('image/jpeg', 0.82);
}
// Ist der obere Bildteil (ohne Navigationsleiste unten) praktisch einfarbig?
function flat(ctx, cv) {
  try {
    const hh = Math.max(1, Math.round(cv.height * 0.7));
    const d = ctx.getImageData(0, 0, cv.width, hh).data;
    const step = Math.max(4, Math.floor(d.length / 4 / 2000)) * 4;
    let n = 0;
    for (let i = step; i < d.length; i += step) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 30) n++;
    return n < 10;
  } catch { return false; }
}

// ---------------------------------------------------------------- Kontext
function context() {
  const m = S.market;
  return {
    Ansicht: S.view, Wertpapier: S.symbol ?? '–', Angemeldet: loggedIn() ? 'ja' : 'nein',
    Handelsphase: m?.phase ? `${m.phase}${m.after ? ` (${m.after})` : ''}` : '–', Handelstag: m?.day ?? '–', Zeitmodus: m?.timeMode ?? '–',
    Version: S.info?.version?.label ?? S.info?.version?.version ?? '–', Verbindung: conn.state, Bildschirm: `${innerWidth}×${innerHeight} @${devicePixelRatio}`,
    Browser: navigator.userAgent, Sprache: navigator.language, Farbschema: document.documentElement.dataset.theme ?? 'System',
    Uhrzeit: new Date().toLocaleString('de-DE'),
  };
}

const KINDS = [['bug', 'Fehler', 'Etwas funktioniert nicht'], ['ui', 'Darstellung', 'Etwas sieht falsch aus'], ['balance', 'Spielregel', 'Etwas ist unfair oder unlogisch'], ['idea', 'Idee', 'Vorschlag für das Spiel']];

export async function openBugReport() {
  let shot = null;
  const anon = !loggedIn();   // ohne Anmeldung nimmt der Server keinen Screenshot an
  if (!anon) { try { shot = await screenshot(); } catch (e) { origErr('[käfer] Screenshot fehlgeschlagen', e); } }
  const errs = errorLog.slice(-40), acts = trail.slice(-40), ctx = context();
  const { el, close } = openModal(`
    <div class="dlg-head">${art('bug', { cls: 'dlg-head-art' })}<h2>Fehler melden</h2></div>
    <p class="muted small">Dein Bericht geht per E-Mail an den Admin. Danke, dass du hilfst, WiBoSim besser zu machen!</p>
    <form id="bugForm" class="bug-form">
      <fieldset class="seg" role="radiogroup" aria-label="Art der Meldung"><legend class="sr">Art</legend>
        ${KINDS.map(([k, l, d], i) => `<label class="seg-radio" title="${esc(d)}"><input type="radio" name="kind" value="${k}" ${i === 0 ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</fieldset>
      <div class="field"><label for="bugText">Was ist passiert? <span class="muted small">(Pflicht)</span></label>
        <textarea id="bugText" name="text" rows="4" maxlength="4000" required minlength="10" placeholder="z. B. Ich habe eine Abendorder für NVLT gesendet, dann kam „Zeitüberschreitung“ und die Order war doppelt im Depot."></textarea></div>
      <div class="field"><label for="bugExp">Was hast du erwartet? <span class="muted small">(optional)</span></label>
        <textarea id="bugExp" name="expected" rows="2" maxlength="2000"></textarea></div>
      <fieldset class="bug-incl"><legend>Mitschicken</legend>
        <label><input type="checkbox" name="shot" ${shot ? 'checked' : 'disabled'}> Screenshot der aktuellen Ansicht${shot ? '' : ` <span class="muted small">(${anon ? 'nur nach der Anmeldung' : 'in diesem Browser nicht möglich'})</span>`}</label>
        ${shot ? `<img class="bug-shot" src="${shot}" alt="Vorschau des Screenshots">` : ''}
        <label><input type="checkbox" name="logs" checked> Technische Protokolle: ${errs.length} ${plural(errs.length, 'Fehlermeldung', 'Fehlermeldungen')}, ${acts.length} ${plural(acts.length, 'letzte Aktion', 'letzte Aktionen')}</label>
        <label><input type="checkbox" name="ctx" checked> Spielstand &amp; Technik (Ansicht, Wertpapier, Phase, Version, Browser)</label>
        <details><summary>Was genau wird gesendet?</summary>
          <pre class="bug-pre">${esc(JSON.stringify({ kontext: ctx, fehler: errs, aktionen: acts }, null, 2))}</pre>
          <p class="muted small">Passwörter, Tokens und E-Mail-Adressen werden vor dem Senden entfernt. Der Server ergänzt seine eigenen Warnungen der letzten 30 Minuten.</p>
        </details>
      </fieldset>
      <div class="dlg-actions"><button type="button" class="btn ghost" data-r="no">Abbrechen</button><button type="submit" class="btn">Bericht senden</button></div>
    </form>`, { label: 'Fehler melden', wide: true });
  el.querySelector('[data-r="no"]').addEventListener('click', () => close());
  el.querySelector('#bugForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, fd = new FormData(f);
    try {
      const r = await api('/api/bugreport', {
        method: 'POST', body: {
          kind: fd.get('kind'), text: fd.get('text'), expected: fd.get('expected'),
          screenshot: fd.get('shot') ? shot : null,
          errors: fd.get('logs') ? errs : [], actions: fd.get('logs') ? acts : [], context: fd.get('ctx') ? ctx : {},
        },
      });
      close();
      const d = $('#bugDot'); if (d) d.hidden = true;
      toast(r.mailed ? 'Danke! Dein Bericht ist beim Admin angekommen.' : 'Danke! Dein Bericht ist gespeichert – der Admin sieht ihn im Admin-Menü.', 'ok', { title: 'Fehlerbericht', ms: 6000 });
    } catch (err) {
      toast(err.message, 'err');
    }
  });
  if (!coarse()) setTimeout(() => el.querySelector('#bugText')?.focus(), 30);
}

export function initBug() {
  document.addEventListener('click', (e) => { if (e.target.closest('[data-act="bug"]')) openBugReport(); });
}
