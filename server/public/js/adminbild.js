// Admin-Bereich „Bildmodell“: Fotos zu Meldungen von einem Bildmodell (imagegen.js am Server, docs/BILDMODELL.md).
// Einstellungen (Endpunkt, Modell, Schlüssel, Größe, Budget, Arten, Prüfmodell), Status (Sicherung, Warteschlange, Budget,
// Zahlen, letzter Fehler), „Testbild erzeugen“ und die Galerie der letzten Bilder mit „Verwerfen“ und „Neu erzeugen“.
// Verworfene Bilder verschwinden sofort aus dem Spiel; Meldung, Zeitungsartikel bzw. Firmensitz zeigen wieder das gezeichnete
// Bild bzw. kein Ortsbild. Galerie mit Filter nach Art (Alle, Meldungen, Zeitung, Firmensitze, Orte, Personen, Szenen), Zählerzeilen
// „Firmensitze: n von m mit Foto“, „Orte: n von m mit Foto“, „Personen: n von m mit Foto“ und „Szenen: n von m mit Foto“,
// „Firmenbilder: n von m“ (Bildserie und Produkte je Spielerfirma, seltene Anlässe gemeinsam, imagefirm.js).
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, $$, int, num, when } from './util.js';
import { icon } from './icons.js';
import { A } from './adminbase.js';
import { refreshHead } from './adminhead.js';

const GROUP = 'Bildmodell';
let data = null;       // GET /api/admin/imagegen
let set = null;        // GET /api/admin/settings (nur die Gruppe Bildmodell wird gezeigt)
let testRes = null, testing = false;
let pollT = 0;
let active = () => false;
let galKind = '';      // Filter der Galerie: '' (alle), news, zeitung, firmen, firmszenen, orte, personen, szenen, motive
const GAL_KINDS = [['', 'Alle'], ['news', 'Meldungen'], ['zeitung', 'Zeitung'], ['firmen', 'Firmensitze'], ['firmszenen', 'Firmenbilder'], ['orte', 'Orte'], ['personen', 'Personen'], ['szenen', 'Szenen'], ['motive', 'Motive']];
const STATUS = { ok: ['sichtbar', 'up'], verworfen: ['verworfen', 'down'], fehler: ['Fehler', 'down'] };
const TOD = { dawn: 'Morgen', day: 'Tag', dusk: 'Abend', night: 'Nacht', overcast: 'bedeckt', storm: 'Gewitter', snow: 'Schnee', fog: 'Nebel', rain: 'Regen' };

export function initBild(isActive) { active = isActive; }

export function bildHtml() {
  set = null;   // Einstellungen bei jedem Öffnen frisch laden
  return `<div class="bild">
    <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('chip')} Bildmodell</span><button type="button" class="btn ghost small" data-a="bildReload">${icon('refresh')}<span>Aktualisieren</span></button></h2>
      <div class="body" id="bildStatus" aria-live="polite">${statusBody()}</div></div>
    <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('target')} Testbild</span></h2><div class="body" id="bildTest">${testBody()}</div></div>
    <details class="card ad-card-fold" data-fold="bildSet"${A.folds.bildSet ? ' open' : ''}><summary class="card-h"><span class="ops-h-t">${icon('gear')} Einstellungen</span><small class="muted">Endpunkt, Modell, Schlüssel</small></summary>
      <div class="body" id="bildSet">${setBody()}</div></details>
    <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('news')} Letzte Bilder</span></h2><div class="body" id="bildGallery">${galleryBody()}</div></div>
  </div>`;
}

export async function loadBild() {
  try {
    [data, set] = await Promise.all([api(`/api/admin/imagegen${galKind ? `?kind=${encodeURIComponent(galKind)}` : ''}`), set ? Promise.resolve(set) : api('/api/admin/settings')]);
    A.bild = data;
  } catch (e) { toast(e.message, 'err'); return; }
  draw();
  if (active()) refreshHead();
}
function draw() {
  const s = $('#bildStatus'); if (s) s.innerHTML = statusBody();
  const g = $('#bildGallery'); if (g) g.innerHTML = galleryBody();
  const f = $('#bildSet'); if (f && !f.querySelector('.set-row.changed')) f.innerHTML = setBody();
  clearTimeout(pollT);
  pollT = setTimeout(() => { if (active()) loadBild(); }, data?.status?.queue || data?.status?.running ? 4000 : 20_000);
}

// ---------------------------------------------------------------- Status
function statusBody() {
  if (!data) return '<p class="muted">Lade …</p>';
  const s = data.status, st = s.stats;
  const state = !s.configured ? 'nicht eingerichtet' : !s.on ? 'aus' : s.breaker.open ? 'Sicherung ausgelöst' : 'an';
  const kinds = [['news', 'Meldungen'], ['zeitung', 'Zeitung'], ['firmen', 'Firmensitze'], ['firmszenen', 'Firmenbilder'], ['orte', 'Orte'], ['personen', 'Personen'], ['szenen', 'Szenen'], ['motive', 'Motive']];
  return `<div class="kpis">
      <div><small>Zustand</small><b class="${s.breaker.open || !s.configured ? 'down' : s.on ? 'up' : ''}">${esc(state)}</b><small>${s.model ? esc(s.model) : 'kein Modell'}</small></div>
      <div><small>Warteschlange</small><b>${int(s.queue)}</b><small>${s.running ? 'ein Bild entsteht gerade' : 'nichts in Arbeit'}</small></div>
      <div><small>Diese Stunde</small><b>${int(s.usedHour)} / ${int(s.perHour)}</b><small>Anfragen</small></div>
      <div><small>Seit Serverstart</small><b>${int(st.ok)} ok</b><small>${int(st.failed)} Fehler · ${int(st.rejected)} verworfen</small></div>
      <div><small>Dauer im Mittel</small><b>${st.avgMs == null ? '–' : `${num(st.avgMs / 1000, 1)} s`}</b><small>${st.lastOkAt ? `zuletzt ${esc(when(st.lastOkAt))}` : 'noch kein Bild'}</small></div>
      <div><small>Prüfung</small><b class="small">${s.check ? 'Prüfmodell' : 'nur von Hand'}</b><small>${s.check ? esc(s.checkModel) : 'Galerie unten'}</small></div>
    </div>
    ${!s.configured ? '<p class="small">Noch nicht eingerichtet: unter <b>Einstellungen</b> (unten aufklappen) Endpunkt und Modell eintragen, speichern, dann ein Testbild erzeugen.</p>' : ''}
    ${s.breaker.open ? `<p class="err-line">Sicherung ausgelöst bis ${esc(when(s.breaker.until))} – bis dahin bleiben die gezeichneten Bilder.</p>` : ''}
    ${st.lastError ? `<p class="small muted">Letzter Fehler${st.lastErrorAt ? ` (${esc(when(st.lastErrorAt))})` : ''}: ${esc(st.lastError)}</p>` : ''}
    ${st.budget || st.breaker || st.dropped ? `<p class="small muted">Ausgelassen: ${int(st.budget)} wegen Stundenbudget, ${int(st.breaker)} wegen Sicherung, ${int(st.dropped)} verfallen.</p>` : ''}
    ${backfillLine(s)}
    ${nightLine(s.night)}
    ${overviewHtml(data.overview, s)}
    ${firmSceneLine(s)}
    <p class="small muted">Bilder für: ${kinds.map(([k, l]) => `${esc(l)} ${s.kinds[k] ? '<b>an</b>' : 'aus'}`).join(' · ')}. Ohne Bildmodell, bei Fehlern und nach dem Verwerfen zeigt das Spiel die gezeichneten Bilder.</p>`;
}

/**
 * Übersicht je Bildart: mit Foto / gesamt, fehlend, Fotos insgesamt, neu in 24 Stunden, Ablehnungen und Fehler der letzten
 * 7 Tage (häufigster Grund im Hinweis), von Hand verworfen, Zustand in Worten. Klick auf die Art filtert die Galerie.
 */
function overviewHtml(rows, s) {
  if (!Array.isArray(rows) || !rows.length) return '';
  const pct = (r) => (r.total ? Math.round((100 * r.withPhoto) / r.total) : null);
  const bar = (r) => {
    const p = pct(r);
    if (p == null) return '<span class="muted">–</span>';
    return `<span class="bo-bar" title="${p} %"><span style="width:${p}%"></span></span> ${int(r.withPhoto)} / ${int(r.total)}`;
  };
  const why = (x, n) => (x ? ` title="${esc(`Häufigster Grund (${int(x.n)}×): ${x.text}`)}"` : '') + (n ? ' class="down"' : '');
  const extra = (r) => (r.kind === 'personen' && s.personen && s.personen.edits === false ? ' Für die Stimmungen freundlich und besorgt kann ein eigenes Bildmodell für Bearbeitung eingetragen werden.' : '');
  const body = rows.map((r) => `<tr${r.on ? '' : ' class="muted"'}>
      <th scope="row"><button type="button" class="linkish" data-a="bildKind" data-kind="${esc(r.kind)}" title="In der Galerie zeigen">${esc(r.label)}</button></th>
      <td>${r.on ? bar(r) : 'aus'}</td>
      <td>${r.missing == null ? '–' : int(r.missing)}</td>
      <td>${int(r.photos)}</td>
      <td>${int(r.made24)}</td>
      <td${why(r.topReject, r.note === 'Prüfmodell lehnt viel ab')}>${int(r.rejected7)}</td>
      <td${why(r.topError, r.note === 'viele Fehler' || (r.kind === 'personen' && r.failed7 > 0))}>${int(r.failed7)}</td>
      <td>${int(r.discarded)}</td>
      <td class="small">${esc(r.note)}${extra(r) ? `.<span class="muted">${esc(extra(r))}</span>` : ''}</td>
    </tr>`).join('');
  const reasons = rows.flatMap((r) => [r.topReject && r.rejected7 >= 3 ? `${r.label}, abgelehnt: ${r.topReject.text}` : null, r.topError && r.failed7 >= 3 ? `${r.label}, Fehler: ${r.topError.text}` : null]).filter(Boolean);
  return `<h4 class="bo-h">Übersicht je Bildart</h4>
    <div class="scroll-x"><table class="small bo-t">
      <thead><tr><th scope="col">Art</th><th scope="col">Mit Foto</th><th scope="col">Fehlt</th><th scope="col">Fotos gesamt</th><th scope="col">Neu (24 h)</th><th scope="col">Abgelehnt (7 T.)</th><th scope="col">Fehler (7 T.)</th><th scope="col">Verworfen</th><th scope="col">Stand</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
    ${reasons.length ? `<p class="small muted">Häufigste Gründe: ${reasons.map((x) => esc(x)).join(' · ')}</p>` : ''}
    <p class="small muted">„Mit Foto“ zählt, was das Spiel gerade zeigt bzw. zeigen will; „Fotos gesamt“ alle gespeicherten. Klick auf eine Art zeigt sie in der Galerie.</p>`;
}

/** Zählerzeile der Firmenbilder (Serie und Produkte je Spielerfirma; Anteil am Stundenbudget) und Ausweichgröße */
function firmSceneLine(s) {
  if (!s.kinds?.firmszenen) return '<p class="small muted">Firmenbilder: aus.</p>';
  const fs = s.firmszenen ?? { total: 0, withPhoto: 0 };
  return `<p class="small muted">Firmenbilder: <b>${int(fs.withPhoto)} von ${int(fs.total)}</b> mit Foto (je Spielerfirma Halle, Team, Vorstand, Lager und jedes Produkt, dazu gemeinsame Anlässe; höchstens ${int(s.firmShare ?? 25)} % des Stundenbudgets, im Nachtlauf ohne Grenze).</p>${s.bigOffUntil ? `<p class="small down">Das Modell hat die Größe ${esc(s.firmSize ?? '')} abgelehnt oder war damit zu langsam. Bis ${esc(when(s.bigOffUntil))} fragt das Spiel Firmenbilder in ${esc(s.size ?? '')} an.</p>` : ''}`;
}

/** Nachtlauf: Fenster ohne Stundengrenze (bildNachtVon bis bildNachtBis), ob er gerade läuft, Ergebnis des letzten */
function nightLine(n) {
  if (!n) return '';
  const hh = (h) => `${String(h).padStart(2, '0')}:00`;
  if (!n.on) return '<p class="small muted">Nachtlauf aus (Beginn und Ende gleich).</p>';
  const head = n.active ? `<b>Nachtlauf aktiv bis ${hh(n.to)}</b> (ohne Stundengrenze)` : `Nachtlauf ${hh(n.from)}–${hh(n.to)} (fehlende Bilder ohne Stundengrenze)`;
  const last = n.lastStart ? ` · ${n.active ? 'bisher' : 'zuletzt'} ${int(n.lastMade)} ${n.lastMade === 1 ? 'Foto' : 'Fotos'} (${esc(when(n.lastStart))})` : '';
  return `<p class="small muted">${head}${last}.</p>`;
}

/** Nachholen: wie viele Meldungen, Zeitungsartikel, Firmensitze und Orte noch das gezeichnete Bild zeigen, Knopf „Jetzt nachholen“ */
function backfillLine(s) {
  const b = s.backfill ?? {};
  if (!s.configured) return '';
  const open = b.open == null ? 'noch nicht gezählt' : b.open ? `${int(b.open)} noch mit gezeichnetem Bild` : 'alle haben ein Foto';
  const last = b.at ? ` · zuletzt ${esc(when(b.at))}${b.queued ? `, ${int(b.queued)} bestellt` : ''}` : '';
  return `<div class="btn-row"><span class="small muted">Nachholen ${b.on ? '<b>an</b>' : 'aus'}: ${open}${last}. Läuft alle 5 Minuten aus dem Rest des Stundenbudgets.</span>
    <button type="button" class="btn ghost small" data-a="bildBackfill" ${!s.on || s.breaker.open ? 'disabled' : ''}>Jetzt nachholen</button></div>`;
}
async function runBackfill() {
  try {
    const r = await api('/api/admin/imagegen/backfill', { method: 'POST', body: {}, feedback: false });
    toast(r.queued ? `${r.queued} Bilder bestellt, ${r.open} noch ohne Foto.` : r.open ? `Gerade nichts bestellt (Stundenbudget oder Pause nach Fehlern); ${r.open} noch ohne Foto.` : 'Alle Meldungen, Zeitungsartikel, Firmensitze und Orte haben ein Foto.', 'info');
  } catch (e) { toast(e.message, 'err'); }
  loadBild();
}

// ---------------------------------------------------------------- Testbild
function testBody() {
  const r = testRes;
  const res = !r ? '' : r.ok
    ? `<figure class="bild-test"><img src="/img/gen/${esc(r.file)}" width="480" height="270" alt="Testbild des Bildmodells" decoding="async"><figcaption class="small muted">Fertig nach ${num((r.ms ?? 0) / 1000, 1)} s${r.variant ? ` (Versuch ${int(r.variant + 1)})` : ''}.</figcaption></figure>`
    : `<p class="err-line">${esc(r.error ?? 'fehlgeschlagen')}${r.ms ? ` (nach ${num(r.ms / 1000, 1)} s)` : ''}</p>`;
  return `<p class="small muted">Erzeugt ein Bild aus einer neutralen Beschreibung (Stadtplatz mit Brunnen) – auch wenn das Bildmodell für das Spiel noch aus ist. Zählt aufs Stundenbudget; das Testbild verschwindet nach einem Tag.</p>
    <div class="btn-row"><button type="button" class="btn" data-a="bildTest" ${testing ? 'disabled' : ''}>${testing ? 'Bild entsteht …' : 'Testbild erzeugen'}</button></div>${res}`;
}
async function runTest() {
  testing = true; testRes = null;
  const el = $('#bildTest'); if (el) el.innerHTML = testBody();
  try { testRes = await api('/api/admin/imagegen/test', { method: 'POST', body: {}, feedback: false }); } catch (e) { testRes = { ok: false, error: e.message }; }
  testing = false;
  const el2 = $('#bildTest'); if (el2) el2.innerHTML = testBody();
  loadBild();
}

// ---------------------------------------------------------------- Einstellungen (Gruppe „Bildmodell“)
function fieldRow(k, m, v) {
  const id = `bs-${k}`, data = `data-bk="${esc(k)}" data-type="${esc(m.type)}"`;
  let input;
  if (m.type === 'boolean') input = `<label class="toggle"><input type="checkbox" id="${id}" ${data} ${v ? 'checked' : ''}><span></span><span class="sr">${esc(m.label)}</span></label>`;
  else if (m.enum) input = `<select id="${id}" ${data}>${Object.entries(m.enum).map(([x, l]) => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else if (m.type === 'number') input = `<input id="${id}" type="number" step="1" ${data} value="${esc(v)}" ${m.min !== null ? `min="${m.min}"` : ''} ${m.max !== null ? `max="${m.max}"` : ''}>`;
  else input = `<input id="${id}" type="${m.secret ? 'password' : 'text'}" ${data} value="${esc(v ?? '')}" autocomplete="off">`;
  const kind = m.type === 'boolean' ? 'set-bool' : m.type === 'number' ? 'set-num' : 'set-stack';
  const hint = m.unit ? `<small>Einheit: ${esc(m.unit)}</small>` : '';
  return `<div class="set-row ${kind}"><label for="${id}">${esc(m.label)}${hint}</label>${input}</div>`;
}
function setBody() {
  if (!set) return '<p class="muted">Lade …</p>';
  const rows = Object.entries(set.schema.news).filter(([, m]) => m.group === GROUP);
  return `${rows.map(([k, m]) => fieldRow(k, m, set.values.news[k])).join('')}
    <p class="small muted">Der Schlüssel wird nie angezeigt (••••••). Leer lassen, wenn der Endpunkt keinen braucht. Für das Prüfmodell eignet sich ein Sprachmodell mit Bildverständnis am selben oder einem eigenen Endpunkt.</p>
    <div class="btn-row"><button type="button" class="btn" data-a="bildSave">Speichern</button><span class="muted small" id="bildSetMsg"></span></div>`;
}
function readRow(el) {
  if (el.dataset.type === 'boolean') return el.checked;
  if (el.dataset.type === 'number') return Number(el.value);
  return el.value;
}
function setDiff() {
  const patch = {};
  for (const el of $$('#bildSet [data-bk]')) {
    const k = el.dataset.bk, v = readRow(el);
    const same = JSON.stringify(v) === JSON.stringify(set.values.news[k]);
    el.closest('.set-row').classList.toggle('changed', !same);
    if (!same) patch[k] = v;
  }
  return patch;
}
async function save() {
  const patch = setDiff();
  if (!Object.keys(patch).length) { toast('Keine Änderungen.', 'info'); return; }
  try {
    set = await api('/api/admin/settings', { method: 'PUT', body: { news: patch } });
    toast('Einstellungen des Bildmodells gespeichert.', 'ok');
    const f = $('#bildSet'); if (f) f.innerHTML = setBody();
    loadBild();
  } catch (e) { const m = $('#bildSetMsg'); if (m) m.textContent = e.message; toast(e.message, 'err', { title: 'Nicht gespeichert' }); }
}

// ---------------------------------------------------------------- Galerie
function tile(x) {
  const [stl, stc] = STATUS[x.status] ?? [x.status, ''];
  const pic = x.file
    ? `<img class="bild-pic" src="/img/gen/${esc(x.file)}?g=klein" width="320" height="180" alt="Bild zu: ${esc(x.title ?? x.kindLabel)}" loading="lazy" decoding="async">`
    : `<span class="bild-pic bild-gone" aria-hidden="true">${esc(stl)}</span>`;
  const check = x.checkedBy === 'auto' ? (x.status === 'ok' ? 'vom Prüfmodell freigegeben' : 'vom Prüfmodell verworfen') : x.checkedBy === 'admin' ? 'von der Spielleitung verworfen' : 'ungeprüft';
  const btns = [
    x.status === 'ok' ? `<button type="button" class="btn sell small" data-a="bildReject" data-id="${Math.trunc(Number(x.id)) || 0}">Verwerfen</button>` : '',
    (x.kind === 'news' || x.kind === 'zeitung' || x.kind === 'firmen' || x.kind === 'firmszenen' || x.kind === 'orte' || x.kind === 'personen' || x.kind === 'szenen' || x.kind === 'motive') && x.inList ? `<button type="button" class="btn ghost small" data-a="bildRegen" data-id="${Math.trunc(Number(x.id)) || 0}">Neu erzeugen</button>` : '',
  ].join('');
  return `<div class="adm-tile bild-tile">${pic}
    <p class="small"><b>${esc(x.kindLabel)}</b> · <span class="${stc}">${esc(stl)}</span>${x.current ? ' · <span class="badge-s">im Spiel</span>' : ''}</p>
    ${x.title ? `<p class="small bild-t">${esc(x.title)}</p>` : x.kind === 'news' ? '<p class="small muted">Meldung nicht mehr in der Liste</p>' : x.kind === 'zeitung' ? '<p class="small muted">Artikel nicht mehr in der Zeitung</p>' : x.kind === 'firmen' ? '<p class="small muted">Firma nicht mehr da</p>' : x.kind === 'orte' ? '<p class="small muted">keine Firma mehr in dieser Stadt</p>' : x.kind === 'personen' ? '<p class="small muted">Person nicht mehr im Spiel</p>' : x.kind === 'szenen' ? '<p class="small muted">Szene unbekannt</p>' : x.kind === 'motive' ? '<p class="small muted">Motiv unbekannt</p>' : x.kind === 'firmszenen' ? '<p class="small muted">Firmenszene unbekannt</p>' : ''}
    <p class="small muted">${esc(when(x.created))}${x.ms != null ? ` · ${num(x.ms / 1000, 1)} s` : ''}${x.tod ? ` · ${esc(TOD[x.tod] ?? x.tod)}` : ''}${x.variant ? ` · Versuch ${int(x.variant + 1)}` : ''} · ${esc(check)}</p>
    ${x.reason ? `<p class="small">Grund: ${esc(x.reason)}</p>` : ''}
    <details class="bild-prompt"><summary class="small">Beschreibung</summary><p class="small muted">${esc(x.prompt)}</p></details>
    ${btns ? `<div class="btn-row">${btns}</div>` : ''}
  </div>`;
}
/** Filter der Galerie nach Art */
function galFilter() {
  return `<div class="btn-row" role="group" aria-label="Galerie filtern">${GAL_KINDS.map(([k, l]) => `<button type="button" class="btn ghost small" data-a="bildKind" data-kind="${esc(k)}" aria-pressed="${galKind === k}">${esc(l)}</button>`).join('')}</div>`;
}
function galleryBody() {
  if (!data) return '<p class="muted">Lade …</p>';
  const c = data.counts ?? {};
  if (!data.gallery.length) return `${galFilter()}<p class="muted">${galKind ? 'Keine Bilder dieser Art.' : 'Noch keine Bilder. Sobald das Bildmodell an ist, entsteht zu jeder neuen Meldung, zur Titelseite jeder Zeitungsausgabe zu jedem Firmensitz und zu den Orten ein Bild.'}</p>`;
  const list = data.gallery.slice(0, shown);
  const more = data.gallery.length - list.length;
  return `${galFilter()}<p class="small muted">${int(c.ok ?? 0)} sichtbar · ${int(c.verworfen ?? 0)} verworfen · ${int(c.fehler ?? 0)} Fehler. Bilder zu Meldungen und zur Zeitung werden nach 30 Tagen gelöscht, Firmensitze erst, wenn die Firma von der Börse geht oder schließt, Ortsbilder einer Stadt, wenn dort keine Firma mehr ihren Sitz hat (Regionen bleiben).</p>
    <div class="adm-tiles bild-grid">${list.map(tile).join('')}</div>
    ${more > 0 || shown > GALLERY_STEP ? `<div class="btn-row">${more > 0 ? `<button type="button" class="btn ghost small" data-a="bildMore">${int(Math.min(more, GALLERY_STEP))} weitere zeigen</button>` : ''}${shown > GALLERY_STEP ? '<button type="button" class="btn ghost small" data-a="bildLess">Weniger zeigen</button>' : ''}</div>` : ''}`;
}
/** Galerie: zuerst nur die neuesten GALLERY_STEP Bilder, damit die Seite nicht überläuft */
const GALLERY_STEP = 12;
let shown = GALLERY_STEP;
function galleryRedraw() { const g = $('#bildGallery'); if (g) g.innerHTML = galleryBody(); }
async function act(op, id) {
  try {
    if (op === 'reject') {
      const reason = await ask({ title: 'Bild verwerfen', text: 'Meldung, Zeitungsartikel bzw. Firmensitz zeigen danach wieder das gezeichnete Bild; ein Ortsbild fällt weg.', input: { label: 'Grund (z. B. Schrift im Bild, Logo, Flagge, echte Person)' }, ok: 'Verwerfen', danger: true });
      if (reason === null) return;
      await api(`/api/admin/imagegen/${encodeURIComponent(id)}`, { method: 'POST', body: { op: 'reject', reason } });
      toast('Bild verworfen.', 'ok');
    } else {
      await api(`/api/admin/imagegen/${encodeURIComponent(id)}`, { method: 'POST', body: { op: 'regen' } });
      toast('Neues Bild bestellt.', 'info');
    }
  } catch (e) { toast(e.message, 'err'); }
  loadBild();
}

/** Klicks im Bereich (admin.js reicht alle data-a mit Präfix „bild“ weiter) */
export function bildClick(a) {
  const k = a.dataset.a;
  if (k === 'bildReload') loadBild();
  else if (k === 'bildTest') runTest();
  else if (k === 'bildBackfill') runBackfill();
  else if (k === 'bildMore') { shown += GALLERY_STEP; galleryRedraw(); }
  else if (k === 'bildLess') { shown = GALLERY_STEP; galleryRedraw(); $('#bildGallery')?.scrollIntoView({ block: 'nearest' }); }
  else if (k === 'bildSave') save();
  else if (k === 'bildKind') { galKind = GAL_KINDS.some(([x]) => x === a.dataset.kind) ? a.dataset.kind : ''; shown = GALLERY_STEP; loadBild(); }
  else if (k === 'bildReject') act('reject', a.dataset.id);
  else if (k === 'bildRegen') act('regen', a.dataset.id);
}
/** Eingaben im Einstellungsformular: geänderte Zeilen markieren */
export function bildInput(e) {
  if (!e.target.closest('#bildSet [data-bk]')) return false;
  setDiff();
  return true;
}
