// Eigene Bilder: Profilbild (Avatar) und Firmenlogo (Gründer) hochladen.
// Ablauf: Datei wählen → quadratischen Ausschnitt wählen (verschieben, zoomen; Maus, Tastatur und Touch mit zwei
// Fingern) → im Browser neu zeichnen (Avatar 256×256, Logo 128×128) und als WebP speichern (sonst JPEG bzw. PNG).
// Dabei fallen Kameradaten (EXIF, GPS) weg. Der Server prüft die Datei noch einmal (images.js).
// Außerdem: Zuordnung der freigegebenen Bilder vom Server übernehmen (applyImgs), Bedienelemente für Einstellungen,
// Profil und Meine Firma, Melden-Knopf an Avataren.
import { S, changed, loggedIn } from './state.js';
import { esc, $ } from './util.js';
import { toast, openModal, ask } from './ui.js';
import { getToken } from './net.js';
import { icon } from './icons.js';
import { avatar, setAvatarImages, avatarImage } from './avatar.js';
import { setLogoImages, logoImage } from './logos.js';

export const IMG_PX = { avatar: 256, logo: 128 };
const MAX_BYTES = 100 * 1024;
const MAX_INPUT = 25 * 1024 * 1024;   // größere Dateien gar nicht erst einlesen
const ACCEPT = 'image/png,image/jpeg,image/webp,image/heic,image/heif';
/** Letzte Rückmeldung im Profilbild-Bereich (auch sichtbar, wenn ein Dialog darüber liegt). */
let avMsg = null;
let logoMsg = null;   // dasselbe für „Logo ändern“ auf der Firmenseite
export const IMG_HINT = 'Nur eigene Bilder oder solche, die du verwenden darfst: keine echten Marken, Logos oder erkennbaren Personen ohne deren Erlaubnis, nichts Anstößiges. Die Spielleitung kann Bilder entfernen.';

// ---------------------------------------------------------------- Zuordnung vom Server
/** {av: {Name: Datei}, logo: {Symbol: Datei}} übernehmen und betroffene Ansichten neu zeichnen */
export function applyImgs(m, { redraw = true } = {}) {
  if (!m) return;
  setAvatarImages(m.av);
  setLogoImages(m.logo);
  if (redraw) changed('profile', 'firm', 'friends', 'dms', 'battles', 'clan', 'leaderboard', 'market');
}

// ---------------------------------------------------------------- eigener Stand
let mineLoading = null;
async function call(path, { method = 'GET', body = null, raw = null } = {}) {
  const headers = { authorization: `Bearer ${getToken()}` };
  if (raw) headers['content-type'] = 'application/octet-stream';
  else if (body) headers['content-type'] = 'application/json';
  let r;
  try { r = await fetch(path, { method, headers, body: raw ?? (body ? JSON.stringify(body) : undefined) }); } catch { throw new Error('Server nicht erreichbar – bitte Verbindung prüfen'); }
  let j = null;
  try { j = await r.json(); } catch { /* kein JSON */ }
  if (!r.ok) throw new Error(j?.error || `Fehler ${r.status}`);
  return j;
}
/** Eigenen Stand laden (einmal, danach nur nach Änderungen) */
export function loadMine(force = false) {
  if (!loggedIn()) return Promise.resolve(null);
  const who = S.profile.name;
  if (S.imgMine && S.imgMineFor === who && !force) return Promise.resolve(S.imgMine);
  mineLoading ??= call('/api/img/me').then((r) => { S.imgMine = r; S.imgMineFor = who; refresh(); return r; }).catch(() => null).finally(() => { mineLoading = null; });
  return mineLoading;
}
function refresh() {
  const f = $('#sImg');
  if (f) f.innerHTML = avatarBodyHtml();
  changed('firm');
}

// ---------------------------------------------------------------- Bild wählen, zuschneiden, kodieren
function pickFile() {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = ACCEPT; i.hidden = true;
    i.addEventListener('change', () => { resolve(i.files?.[0] ?? null); i.remove(); }, { once: true });
    i.addEventListener('cancel', () => { resolve(null); i.remove(); }, { once: true });
    document.body.append(i);
    i.click();
  });
}
/** Datei → zeichenbares Bild (Ausrichtung aus EXIF wird dabei angewandt). Ohne blob:-Adressen (CSP). */
async function decode(file) {
  const heic = /^image\/hei[cf]$/.test(file.type) || /\.hei[cf]$/i.test(file.name ?? '');
  if (!heic && !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Dieses Dateiformat geht nicht. Bitte ein PNG-, JPEG- oder WebP-Bild wählen (kein SVG oder GIF).');
  if (file.size > MAX_INPUT) throw new Error('Die Datei ist zu groß (höchstens 25 MB).');
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch { /* weiter mit dem Fallback */ }
  }
  if (heic) throw new Error('Dein Browser kann HEIC-Fotos (iPhone/Mac) nicht öffnen. Bitte das Foto als JPEG speichern oder ein Bildschirmfoto davon hochladen.');
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error('Datei nicht lesbar')); fr.readAsDataURL(file); });
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Das Bild lässt sich nicht öffnen.')); im.src = url; });
}
const dims = (im) => ({ w: im.naturalWidth ?? im.width, h: im.naturalHeight ?? im.height });

/**
 * Ausschnitt wählen. Liefert {sx, sy, size} im Quellbild oder null (abgebrochen).
 * @param {CanvasImageSource} im
 * @param {'avatar'|'logo'} kind
 */
function cropDialog(im, kind) {
  const { w, h } = dims(im);
  return new Promise((resolve) => {
    const title = kind === 'logo' ? 'Logo zuschneiden' : 'Profilbild zuschneiden';
    let onResize = null;
    const { el, close } = openModal(`<h2>${title}</h2>
      <p class="muted small">Ziehen zum Verschieben, mit zwei Fingern, dem Mausrad oder dem Regler zoomen. Pfeiltasten verschieben, Plus und Minus zoomen.</p>
      <div class="ic-stage ${kind === 'avatar' ? 'ic-round' : 'ic-square'}" tabindex="0" role="application" aria-label="Bildausschnitt – mit Pfeiltasten verschieben, Plus und Minus zoomen"><canvas class="ic-canvas"></canvas><span class="ic-mask" aria-hidden="true"></span></div>
      <div class="field ic-zoom"><label for="icZoom">Zoom</label><input id="icZoom" type="range" min="1" max="6" step="0.01" value="1"></div>
      <div class="dlg-actions"><button type="button" class="btn ghost" data-ic="no">Abbrechen</button><button type="button" class="btn" data-ic="ok">Übernehmen</button></div>`,
    { label: title, cls: 'ic-modal', onClose: (v) => { if (onResize) window.removeEventListener('resize', onResize); resolve(v ?? null); } });
    const stage = el.querySelector('.ic-stage');
    const cv = el.querySelector('canvas');
    const zoomIn = el.querySelector('#icZoom');
    const ctx = cv.getContext('2d');
    // Zoom 1 = die kürzere Bildseite füllt das Quadrat; (cx, cy) = Mittelpunkt des Ausschnitts in Bildanteilen
    let z = 1, cx = 0.5, cy = 0.5;
    const view = () => Math.min(w, h) / z;   // Kantenlänge des Ausschnitts in Quellpixeln
    const clamp = () => {
      const s = view();
      cx = Math.min(1 - s / w / 2, Math.max(s / w / 2, cx));
      cy = Math.min(1 - s / h / 2, Math.max(s / h / 2, cy));
    };
    const draw = () => {
      const px = Math.round(stage.clientWidth * (window.devicePixelRatio || 1));
      if (cv.width !== px) { cv.width = px; cv.height = px; }
      clamp();
      const s = view();
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, px, px);
      ctx.drawImage(im, cx * w - s / 2, cy * h - s / 2, s, s, 0, 0, px, px);
      zoomIn.value = String(z);
    };
    const zoomTo = (nz, fx = 0.5, fy = 0.5) => {
      // Punkt unter (fx, fy) der Ansicht bleibt stehen
      const s0 = view();
      const px0 = cx * w - s0 / 2 + fx * s0, py0 = cy * h - s0 / 2 + fy * s0;
      z = Math.min(6, Math.max(1, nz));
      const s1 = view();
      cx = (px0 - fx * s1 + s1 / 2) / w; cy = (py0 - fy * s1 + s1 / 2) / h;
      draw();
    };
    const pan = (dxView, dyView) => { const s = view(); cx -= (dxView * s) / w; cy -= (dyView * s) / h; draw(); };
    // Zeiger: ein Finger/Maus verschiebt, zwei Finger zoomen
    const pts = new Map();
    let pinch = null;
    const rel = (e) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
    stage.addEventListener('pointerdown', (e) => {
      stage.setPointerCapture?.(e.pointerId);
      pts.set(e.pointerId, rel(e));
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z }; }
      e.preventDefault();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = rel(e), prev = pts.get(e.pointerId);
      pts.set(e.pointerId, p);
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.d > 0.01) zoomTo(pinch.z * (d / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
      } else if (pts.size === 1) pan(p.x - prev.x, p.y - prev.y);
      e.preventDefault();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); const p = rel(e); zoomTo(z * Math.exp(-e.deltaY * 0.0015), p.x, p.y); }, { passive: false });
    stage.addEventListener('keydown', (e) => {
      const step = 0.04;
      const k = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (k) { pan(k[0], k[1]); e.preventDefault(); } else if (e.key === '+' || e.key === '=') { zoomTo(z * 1.1); e.preventDefault(); } else if (e.key === '-') { zoomTo(z / 1.1); e.preventDefault(); }
    });
    zoomIn.addEventListener('input', () => zoomTo(Number(zoomIn.value)));
    el.querySelector('[data-ic="no"]').addEventListener('click', () => close(null));
    el.querySelector('[data-ic="ok"]').addEventListener('click', () => { clamp(); const s = view(); close({ sx: cx * w - s / 2, sy: cy * h - s / 2, size: s }); });
    requestAnimationFrame(draw);
    onResize = draw;
    window.addEventListener('resize', draw, { passive: true });
  });
}

/** Ausschnitt in N×N zeichnen (in Halbschritten verkleinert – schärfer als ein einziger großer Sprung) */
function render(im, { sx, sy, size }, n, { opaque = false } = {}) {
  let src = im, x = sx, y = sy, s = size;
  while (s > n * 2) {
    const m = Math.ceil(s / 2);
    const t = document.createElement('canvas');
    t.width = m; t.height = m;
    const c = t.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, x, y, s, s, 0, 0, m, m);
    src = t; x = 0; y = 0; s = m;
  }
  const out = document.createElement('canvas');
  out.width = n; out.height = n;
  const c = out.getContext('2d');
  c.imageSmoothingQuality = 'high';
  if (opaque) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, n, n); }
  c.drawImage(src, x, y, s, s, 0, 0, n, n);
  return out;
}
const toBlob = (cv, type, q) => new Promise((res) => cv.toBlob((b) => res(b), type, q));
/** WebP (falls der Browser es kann), sonst JPEG (Avatar) bzw. PNG/JPEG (Logo) – unter 100 KB */
async function encode(im, crop, kind) {
  const n = IMG_PX[kind];
  const cv = render(im, crop, n);
  for (const q of [0.9, 0.8, 0.7, 0.55]) {
    const b = await toBlob(cv, 'image/webp', q);
    if (!b || b.type !== 'image/webp') break;
    if (b.size <= MAX_BYTES) return b;
  }
  if (kind === 'logo') { const b = await toBlob(cv, 'image/png'); if (b && b.type === 'image/png' && b.size <= MAX_BYTES) return b; }
  const flat = render(im, crop, n, { opaque: true });
  for (const q of [0.9, 0.8, 0.7, 0.55, 0.4]) {
    const b = await toBlob(flat, 'image/jpeg', q);
    if (b && b.size <= MAX_BYTES) return b;
  }
  throw new Error('Das Bild ließ sich nicht klein genug speichern – bitte ein anderes wählen.');
}

/** Datei wählen, zuschneiden, kodieren → Blob (oder null bei Abbruch) */
export async function chooseImage(kind) {
  const file = await pickFile();
  if (!file) return null;
  const im = await decode(file);
  const crop = await cropDialog(im, kind);
  if (!crop) { im.close?.(); return null; }
  const blob = await encode(im, crop, kind);
  im.close?.();
  return blob;
}

async function upload(kind, blob) {
  const r = await call(`/api/img/${kind}`, { method: 'POST', raw: blob });
  S.imgMine = r; S.imgMineFor = S.profile?.name;
  refresh();
  return r;
}

// ---------------------------------------------------------------- Bedienung
const fmtAt = (t) => new Date(t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const waitLine = (x) => (x?.nextAt && x.nextAt > Date.now() ? `<p class="muted small">Nächster Wechsel ab ${esc(fmtAt(x.nextAt))} möglich.</p>` : '');
const thumb = (file, px, cls) => `<img class="${cls}" src="/img/${esc(file)}" width="${px}" height="${px}" alt="" loading="lazy" decoding="async">`;

function avatarBodyHtml() {
  const p = S.profile;
  if (!p) return '';
  const m = S.imgMineFor === p.name ? S.imgMine : null;
  if (!m) return `<div class="img-row">${avatar(p.name, { size: 64 })}<p class="muted small">Lade …</p></div>`;
  if (!m.enabled) return `<div class="img-row">${avatar(p.name, { size: 64 })}<p class="muted small">Eigene Bilder sind derzeit abgeschaltet.</p></div>`;
  const a = m.avatar ?? {};
  const st = a.pending ? `<p class="small">${thumb(a.pending.file, 32, 'img-mini')} Neues Bild <b>wartet auf Freigabe</b> durch die Spielleitung.</p>`
    : a.rejected ? `<p class="small down">Dein letztes Bild wurde nicht freigegeben: ${esc(a.rejected.reason)}</p>` : '';
  return `<div class="img-row">${avatar(p.name, { size: 64, label: `Profilbild von ${p.name}` })}
      <div class="img-ctl">
        ${m.banned ? '<p class="small down">Die Spielleitung hat das Hochladen von Bildern für dein Konto gesperrt.</p>' : `<div class="row-actions">
          <button type="button" class="btn ghost small" data-img="avUp">${icon('image')} ${a.ok || a.pending ? 'Neues Bild hochladen' : 'Bild hochladen'}</button>
          ${a.ok || a.pending ? `<button type="button" class="btn ghost small" data-img="avDel">${icon('trash')} Entfernen</button>` : ''}</div>`}
        ${st}${waitLine(a)}${avMsg ? `<p class="small img-msg ${avMsg.ok ? 'up' : 'down'}" role="status">${esc(avMsg.text)}</p>` : ''}
      </div></div>
    <p class="muted small">Quadratischer Ausschnitt, ${IMG_PX.avatar}×${IMG_PX.avatar} Pixel, höchstens 100 KB (PNG, JPEG oder WebP). ${m.avatarReview ? 'Neue Bilder sind erst nach Freigabe sichtbar.' : 'Sofort für alle sichtbar.'} Wechsel ${m.changeHours > 0 ? `höchstens alle ${m.changeHours} Stunden` : 'jederzeit'}. ${IMG_HINT}</p>`;
}
/** Abschnitt „Profilbild“ für Profil & Einstellungen */
export function avatarFieldsetHtml() {
  avMsg = null;
  setTimeout(() => loadMine(), 0);
  return `<fieldset id="sImg" class="img-set"><legend>Profilbild</legend>${avatarBodyHtml()}</fieldset>`;
}

/** Knöpfe im Profil: eigenes Bild ändern bzw. fremdes melden */
export function profileImgHtml(p) {
  if (!loggedIn() || p.rival) return '';
  if (p.me) return `<button type="button" class="btn ghost small" data-img="avUp">${icon('image')} Profilbild ändern</button>`;
  return avatarImage(p.name) ? `<button type="button" class="btn ghost small img-report" data-img="report" data-name="${esc(p.name)}">${icon('flag')} Bild melden</button>` : '';
}

/** Firmenkopf (Gründer): Stand des eigenen Logos und „Logo ändern“ */
export function firmLogoCtlHtml(f) {
  if (!f?.isFounder || f.ended || f.status === 'closed') return '';
  if (!S.imgMine || S.imgMineFor !== S.profile?.name) { setTimeout(() => loadMine(), 0); return ''; }
  const m = S.imgMine, l = m.logo ?? {};
  if (!m.enabled) return '';
  if (m.banned) return '<p class="small muted img-logo-ctl">Bilder-Upload gesperrt.</p>';
  const st = l.pending ? `<span class="small img-wait">${thumb(l.pending.file, 24, 'img-mini sq')} Eigenes Logo <b>wartet auf Freigabe</b> – bis dahin gilt das bisherige.</span>`
    : l.rejected ? `<span class="small down">Logo nicht freigegeben: ${esc(l.rejected.reason)}</span>` : '';
  return `<div class="img-logo-ctl"><button type="button" class="btn ghost small" data-img="logoUp">${icon('image')} Logo ändern</button>${l.ok || l.pending ? ` <button type="button" class="btn ghost small" data-img="logoDel">Eigenes Logo entfernen</button>` : ''} ${st}${l.nextAt && l.nextAt > Date.now() ? ` <span class="muted small">Nächster Wechsel ab ${esc(fmtAt(l.nextAt))}.</span>` : ''}${logoMsg ? ` <span class="small img-msg ${logoMsg.ok ? 'up' : 'down'}" role="status">${esc(logoMsg.text)}</span>` : ''}</div>`;
}

// Gründungsformular: optionales eigenes Logo, wird nach der Gründung hochgeladen
let found = null;   // {blob, url}
/** Feld „Eigenes Logo (optional)“ im Gründungsformular */
export function foundLogoHtml() {
  return `<fieldset class="field img-found"><legend>Eigenes Logo <span class="muted small">(optional)</span></legend>
    <div class="img-row">${found ? `<img class="img-found-prev" src="${esc(found.url)}" width="56" height="56" alt="Vorschau des eigenen Logos">` : ''}
      <div class="img-ctl"><div class="row-actions"><button type="button" class="btn ghost small" data-img="foundPick">${icon('image')} ${found ? 'Anderes Bild wählen' : 'Bild wählen'}</button>${found ? '<button type="button" class="btn ghost small" data-img="foundClear">Entfernen</button>' : ''}</div>
      <p class="muted small">Wird nach der Gründung zur Freigabe geschickt; bis dahin zeigt das Spiel das Pool-Logo. ${IMG_PX.logo}×${IMG_PX.logo} Pixel, höchstens 100 KB. ${IMG_HINT}</p></div></div></fieldset>`;
}
/** Nach erfolgreicher Gründung: gewähltes Logo hochladen */
export async function uploadFoundLogo() {
  if (!found) return;
  const b = found.blob;
  found = null;
  try { await upload('logo', b); toast('Dein Logo wartet jetzt auf die Freigabe durch die Spielleitung.', 'info'); } catch (e) { toast(`Logo nicht hochgeladen: ${e.message}`, 'err'); }
}

async function act(a) {
  const op = a.dataset.img;
  try {
    if (op === 'avUp' || op === 'logoUp') {
      const kind = op === 'avUp' ? 'avatar' : 'logo';
      const blob = await chooseImage(kind);
      if (!blob) return;
      const r = await upload(kind, blob).catch((e) => { throw new Error(`Bild nicht hochgeladen: ${e.message}`); });
      const msg = r[kind].pending ? 'Hochgeladen – das Bild wartet auf die Freigabe durch die Spielleitung.' : (kind === 'logo' ? 'Logo gespeichert.' : 'Profilbild gespeichert.');
      if (kind === 'avatar') note(true, msg); else { logoMsg = { ok: true, text: r.logo.pending ? 'Hochgeladen – sichtbar, sobald die Spielleitung es freigibt.' : msg }; changed('firm'); }
      toast(msg, 'ok');
    } else if (op === 'avDel' || op === 'logoDel') {
      const kind = op === 'avDel' ? 'avatar' : 'logo';
      if (!(await ask({ title: kind === 'logo' ? 'Eigenes Logo entfernen?' : 'Profilbild entfernen?', text: kind === 'logo' ? 'Die Firma zeigt wieder ihr Pool-Logo.' : 'Du bekommst wieder das erzeugte Bild mit deinen Initialen.', ok: 'Entfernen', danger: true }))) return;
      S.imgMine = await call(`/api/img/${kind}`, { method: 'DELETE' });
      avMsg = null;
      refresh();
      toast('Entfernt.', 'ok');
    } else if (op === 'report') {
      const reason = await ask({ title: `Bild von ${a.dataset.name} melden?`, text: 'Die Spielleitung prüft das Bild. Missbrauch der Meldefunktion kann Folgen haben.', input: { label: 'Grund (z. B. anstößig, echte Person, fremde Marke)' }, ok: 'Melden' });
      if (reason === null) return;
      await call('/api/img/report', { method: 'POST', body: { name: a.dataset.name, reason } });
      toast('Danke – die Spielleitung sieht sich das Bild an.', 'ok');
    } else if (op === 'foundPick') {
      const blob = await chooseImage('logo');
      if (!blob) return;
      const url = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      found = { blob, url };
      changed('firm');
    } else if (op === 'foundClear') { found = null; changed('firm'); }
  } catch (e) {
    if (op === 'avUp' || op === 'avDel') note(false, e.message);
    else if (op === 'logoUp' || op === 'logoDel') { logoMsg = { ok: false, text: e.message }; changed('firm'); }
    toast(e.message, 'err');
  }
}
function note(ok, text) { avMsg = { ok, text }; refresh(); }

/** Einmal beim Start: Klicks auf [data-img] überall im Spiel */
export function initImgUpload() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-img]');
    if (!a) return;
    e.preventDefault();
    act(a);
  });
}
export { logoImage };
