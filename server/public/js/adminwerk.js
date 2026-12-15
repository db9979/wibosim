// Admin: Text-Werkstatt der Offline-Texte (offtext/werkstatt.js auf dem Server) – Zwecke mit Varianz, Vorschau mit den
// aktuellen Daten, eigene Varianten (Regel-Syntax mit Prüfung und Vorschau), gelernte Vorschläge freigeben oder
// verwerfen, Varianten abschalten, Bewertungen, Schattenpaare (Sprachmodell gegen Offline-Text) und die Auswertung der
// echten Texte der letzten Tage. Änderungen liegen im Spielstand, nicht im Repo; Export/Import als JSON.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, when, patch } from './util.js';
import { icon } from './icons.js';

let ov = null;        // GET /api/admin/werkstatt
let det = null;       // Einzelansicht des gewählten Zwecks
let sel = '';         // gewählter Zweck
let pv = null;        // letzte Vorschau
let rep = null;       // Auswertung
let filter = '';
let pollT = 0;
let active = () => false;

const pct = (x) => (x == null ? '–' : `${num(x * 100, 1)} %`);
const GEBIET = { a: 'A Presse', b: 'B Politik & Volk', c: 'C Spieler & Märkte', d: 'D Spielerfirma' };

/** Aufruf aus admin.js: isActive() sagt, ob der Bereich gerade sichtbar ist */
export function initWerk(isActive) { active = isActive; }

export function werkHtml() {
  return `<div class="werk">
    <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('wrench')} Text-Werkstatt</span><button type="button" class="btn ghost small" data-a="werkReload" aria-label="Werkstatt aktualisieren">${icon('refresh')}<span>Aktualisieren</span></button></h2>
      <div class="body" id="werkHead" aria-live="polite"><p class="muted">Lade …</p></div></div>
    <div class="werk-cols">
      <div class="card werk-list-card"><h2 class="card-h">Zwecke</h2><div class="body">
        <label class="sr" for="werkFilter">Zweck suchen</label><input id="werkFilter" type="search" placeholder="Zweck suchen, z. B. popWeek" value="${esc(filter)}" autocomplete="off">
        <div id="werkList" class="werk-list"></div></div></div>
      <div class="card werk-det-card"><h2 class="card-h" id="werkDetH">Zweck</h2><div class="body" id="werkDet"><p class="muted">Links einen Zweck wählen.</p></div></div>
    </div>
    <div class="card"><h2 class="card-h"><span class="ops-h-t">${icon('bars')} Auswertung der echten Texte</span><button type="button" class="btn ghost small" data-a="werkRep">${icon('refresh')}<span>Auswerten</span></button></h2>
      <div class="body" id="werkRepB"><p class="muted small">Varianz, Satzanfänge, Prüffehler und Ausfälle der Texte der letzten Tage – Sprachmodell und offline getrennt.</p></div></div>
  </div>`;
}

export async function loadWerk() {
  try { ov = await api('/api/admin/werkstatt'); } catch (e) { toast(e.message, 'err'); return; }
  draw();
  if (sel && !det) loadDet(sel);
}

function draw() {
  if (!ov || !$('#werkHead')) return;
  patch($('#werkHead'), headBody());
  patch($('#werkList'), listBody());
  if (rep) patch($('#werkRepB'), repBody());
  clearTimeout(pollT);
  if (ov.varianz.laeuft && active()) pollT = setTimeout(() => { if (active()) loadWerk(); }, 1500);
}

function headBody() {
  const e = ov.einstellungen, s = ov.summen, v = ov.varianz;
  const chip = (on, label) => `<span class="badge-s ${on ? 'ok' : ''}">${esc(label)}: ${on ? 'an' : 'aus'}</span>`;
  return `<p class="small">${chip(e.nurOffline, 'Nur Offline-Texte')} ${chip(e.schatten, 'Offline-Schattenmodus')} ${chip(e.lernen, 'Lernen aus Modelltexten')} ${chip(e.spieler, 'Bewertung durch Spieler')}
      <button type="button" class="link-btn small" data-goto="settings" data-gocat="news">Schalter unter Einstellungen → KI-Auswertung</button></p>
    <p class="small muted">${int(s.eigene)} eigene bzw. freigegebene Bausteine · ${int(s.kandidaten)} offene Vorschläge · ${int(s.aus)} abgeschaltete Varianten · ${int(s.bewertet)} bewertete Varianten.
      Alles hier liegt im Spielstand, nicht im Repo – per Export als JSON sichern und gute Varianten später in den Korpus übernehmen.</p>
    <div class="admin-actions">
      <button type="button" class="btn small" data-a="werkVar" ${v.laeuft ? 'disabled' : ''}>${icon('target')}<span>${v.laeuft ? `Messung läuft (${int(v.fortschritt?.fertig ?? 0)} / ${int(v.fortschritt?.gesamt ?? 0)})` : 'Varianz aller Zwecke messen'}</span></button>
      <label class="small">Beispiele <select id="werkVarN"><option>50</option><option selected>200</option><option>500</option></select></label>
      <button type="button" class="btn ghost small" data-a="werkExport">${icon('archive')}<span>Export (JSON)</span></button>
      <label class="btn ghost small werk-file">${icon('inbox')}<span>Import …</span><input type="file" id="werkImport" accept="application/json,.json" hidden></label>
      ${v.at ? `<span class="muted small">Letzte Messung ${when(v.at)} mit ${int(v.beispiele)} Beispielen je Zweck (Worker, das Spiel läuft weiter).</span>` : ''}
    </div>`;
}

function listBody() {
  const q = filter.trim().toLowerCase();
  const rows = ov.zwecke.filter((z) => !q || z.id.toLowerCase().includes(q) || String(z.label).toLowerCase().includes(q));
  if (!rows.length) return '<p class="muted small">Kein Zweck gefunden.</p>';
  return `<div class="scroll-x"><table class="small werk-t"><thead><tr><th>Zweck</th><th>Gebiet</th><th class="num" title="Anteil verschiedener Sätze (Ziel ≥ 90 %)">Varianz</th><th class="num" title="Wiederholte Satzanfänge">Anfänge</th><th class="num" title="Eigene bzw. freigegebene Bausteine">Eigene</th><th class="num" title="Offene Lern-Vorschläge">Vorschl.</th><th class="num" title="Bewertete Varianten">Bew.</th><th class="num" title="Abgeschaltete Varianten">Aus</th></tr></thead><tbody>
    ${rows.map((z) => `<tr class="${z.id === sel ? 'is-sel' : ''}"><td><button type="button" class="link-btn" data-a="werkSel" data-id="${esc(z.id)}" title="${esc(z.label)}">${esc(z.id)}</button></td><td title="${esc(GEBIET[z.gebiet] ?? z.gebiet)}">${esc(String(z.gebiet).toUpperCase())}</td>
      <td class="num ${z.varianz && z.varianz.distinct < 0.9 ? 'down' : ''}">${z.varianz ? pct(z.varianz.distinct) : '–'}</td><td class="num">${z.varianz ? pct(z.varianz.eroeffnungWdh) : '–'}</td>
      <td class="num">${int(z.eigene)}</td><td class="num ${z.kandidaten ? 'gold-t' : ''}">${int(z.kandidaten)}</td><td class="num">${int(z.bewertet)}</td><td class="num">${int(z.aus)}</td></tr>`).join('')}</tbody></table></div>`;
}

async function loadDet(id) {
  sel = id;
  try { det = await api(`/api/admin/werkstatt/zweck/${encodeURIComponent(id)}`); } catch (e) { toast(e.message, 'err'); return; }
  drawDet();
}

const thumbs = (i) => `<span class="werk-vote"><button type="button" class="icon-btn" data-a="werkVote" data-i="${i}" data-gut="1" aria-label="Gut">${icon('thumb', { size: 15 })}</button><button type="button" class="icon-btn werk-down" data-a="werkVote" data-i="${i}" data-gut="0" aria-label="Schlecht">${icon('thumb', { size: 15 })}</button></span>`;

function drawDet() {
  const el = $('#werkDet');
  if (!el || !det) return;
  $('#werkDetH').textContent = `${det.label} (${det.id})`;
  const d = det;
  const vr = d.varianz;
  const regelOpts = [...new Set(['text', 'lernbar', ...d.regeln.map((r) => r.name)])].map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  const preview = pv && pv.id === d.id ? `<div class="werk-pv">
      ${pv.baustein ? `<h4>Baustein allein (Regel ${esc(pv.baustein.regel)})</h4><ul class="plain">${pv.baustein.proben.map((p) => `<li class="small">${esc(p.text)} ${p.pruefung ? `<span class="down">– ${esc(p.pruefung)}</span>` : `<span class="up">– Prüfung bestanden</span>`}</li>`).join('')}</ul>` : ''}
      <h4>Ganze Texte (${pv.quelle === 'aktuell' ? 'aktuelle Daten' : 'Beispieldaten'})</h4>
      <ol class="werk-texts">${pv.texte.map((t, i) => `<li>${t.text ? `${t.titel ? `<b>${esc(t.titel)}</b> ` : ''}${esc(t.text)} ${pv.baustein ? '' : thumbs(i)}` : `<span class="down">${esc(t.fehler)}</span>`}</li>`).join('')}</ol></div>` : '';
  const kand = d.kandidaten.length ? `<ul class="plain werk-kand">${d.kandidaten.map((k) => `<li class="${k.st === 'neu' ? '' : 'muted'}">
      <code>${esc(k.t)}</code> <span class="muted small">· Regel ${esc(k.r)} · ${int(k.n)}× gesehen · ${when(k.at)}</span>
      <details class="small"><summary>Herkunft</summary>${esc(k.b)}</details>
      ${k.st === 'neu' ? `<button type="button" class="btn small" data-a="werkKand" data-kid="${esc(k.id)}" data-op="frei">${icon('check')}<span>Freigeben</span></button>
        <button type="button" class="btn ghost small" data-a="werkKandEdit" data-kid="${esc(k.id)}">Bearbeiten</button>
        <button type="button" class="btn ghost small" data-a="werkKand" data-kid="${esc(k.id)}" data-op="weg">Verwerfen</button>` : `<span class="badge-s">${k.st === 'frei' ? 'freigegeben' : 'verworfen'}</span>`}</li>`).join('')}</ul>`
    : '<p class="muted small">Noch keine Vorschläge. Sie entstehen aus geprüften Modelltexten, wenn „Lernen“ an ist.</p>';
  const eigene = d.eigene.length ? `<ul class="plain">${d.eigene.map((e) => `<li class="small"><code>${esc(e.t)}</code> <span class="muted">· Regel ${esc(e.r)} · ${e.quelle === 'gelernt' ? 'gelernt' : 'eigene'} · Gewicht ${num(e.w, 2)} · ${esc(e.von ?? '')}</span>
      <button type="button" class="btn ghost small" data-a="werkDel" data-vid="${esc(e.id)}">Entfernen</button></li>`).join('')}</ul>` : '<p class="muted small">Keine.</p>';
  const varRow = (v) => `<li class="small ${v.aus ? 'muted' : ''}"><code>${esc(v.text ?? v.key)}</code>${v.eigen ? ` <span class="badge-s">${v.eigen.quelle === 'gelernt' ? 'gelernt' : 'eigene'}</span>` : ''}
      <span class="muted">· ${icon('thumb', { size: 12 })} ${int(v.hoch)} / ${int(v.runter)} · Faktor ${num(v.faktor, 2)}</span>
      <button type="button" class="btn ghost small" data-a="werkAus" data-key="${esc(v.key)}" data-aus="${v.aus ? '0' : '1'}">${v.aus ? 'Einschalten' : 'Abschalten'}</button></li>`;
  const regeln = d.regeln.map((r) => `<details class="werk-regel"><summary><b>${esc(r.name)}</b> <span class="muted small">${int(r.varianten.length)} Varianten${r.varianten.some((v) => v.aus) ? `, ${int(r.varianten.filter((v) => v.aus).length)} aus` : ''}</span></summary>
      <ul class="plain">${r.varianten.map(varRow).join('')}</ul></details>`).join('');
  const weitere = d.weitere.length ? `<details class="werk-regel"><summary><b>Alternativen im Satz</b> <span class="muted small">${int(d.weitere.length)} bewertet oder abgeschaltet</span></summary><ul class="plain">${d.weitere.map(varRow).join('')}</ul></details>` : '';
  const proben = d.proben.length ? `<ul class="plain werk-proben">${d.proben.map((p) => `<li><div class="werk-pair"><section><h5>Sprachmodell</h5><p class="small">${esc(p.ki)}</p></section>
      <section><h5>Offline${p.zweck ? ` (${esc(p.zweck)})` : ''}</h5>${p.off ? `<p class="small">${esc(p.off)}</p>` : `<p class="small down">${esc(p.grund ?? 'kein Text')}</p>`}</section></div><span class="muted small">${when(p.at)}</span></li>`).join('')}</ul>`
    : '<p class="muted small">Keine Paare. Mit „Offline-Schattenmodus“ entsteht zu jedem Modelltext ein Offline-Text mit denselben Daten.</p>';
  el.innerHTML = `<p class="small muted">Gebiet ${esc(GEBIET[d.gebiet] ?? d.gebiet)} · Funktion des Sprachmodells: ${esc(d.ki)}${d.len ? ` · Länge ${int(d.len[0])}–${int(d.len[1])} Zeichen` : ''}
      ${vr ? ` · Varianz ${pct(vr.distinct)}, Satzanfänge wiederholt ${pct(vr.eroeffnungWdh)}, Ausfälle ${int(vr.ausfall)}` : ''}${d.lernen ? ` · gelernt ${int(d.lernen.uebernommen)} Sätze, ${int(d.lernen.verworfen)} verworfen` : ''}</p>
    <h3 class="werk-h">Vorschau</h3>
    <div class="admin-actions"><button type="button" class="btn small" data-a="werkPv">${icon('eye')}<span>5 Beispieltexte erzeugen</span></button>
      <span class="muted small">Mit ${d.daten === 'aktuell' ? 'den aktuellen Daten aus dem Spiel' : 'Beispieldaten (der Zweck kam noch nicht vor)'}; Daumen bewerten die gewählten Varianten.</span></div>
    <div id="werkPvBox">${preview}</div>
    <h3 class="werk-h">Eigene Variante</h3>
    <form id="werkForm" class="werk-form">
      <div class="field"><label for="werkRegel">Regel</label><select id="werkRegel">${regelOpts}</select>
        <small class="muted">„text“ = ganzer Text · „lernbar“ = Schlusssatz${d.lernbarStelle ? ' (eigene Stelle im Korpus)' : ' (wird manchmal angehängt)'} · sonst eine Regel des Zwecks</small></div>
      <div class="field"><label for="werkT">Regeltext <span class="muted small num" id="werkTC">0 / 600</span></label>
        <textarea id="werkT" rows="3" maxlength="600" placeholder="[Insgesamt|Alles in allem] bleibt {best.g} vorn." spellcheck="true"></textarea>
        <small class="muted">Syntax wie im Korpus: [a|b] Alternativen, [?text] optional, {pfad|filter} Daten, &lt;regel&gt; Regel. Wird geprüft, nie als Code ausgeführt.</small></div>
      <div class="field"><label for="werkW">Gewicht</label><input id="werkW" type="number" min="0.1" max="5" step="0.1" value="1"></div>
      <div class="admin-actions"><button type="button" class="btn ghost small" data-a="werkPvT">${icon('eye')}<span>Vorschau</span></button><button type="submit" class="btn small">${icon('check')}<span>Speichern</span></button></div>
    </form>
    <h3 class="werk-h">Gelernte Vorschläge</h3>${kand}
    <h3 class="werk-h">Eigene und freigegebene Bausteine</h3>${eigene}
    <h3 class="werk-h">Varianten</h3><p class="small muted">Schlecht bewertete Varianten kommen seltener (nie ganz weg), gut bewertete etwas öfter. Ganz aus nur von Hand.</p>${regeln}${weitere}
    <h3 class="werk-h">Schattenpaare</h3>${proben}`;
}

function repBody() {
  const r = rep;
  const rows = r.zwecke.map((z) => `<tr><td>${esc(z.art === 'offline' ? 'offline' : 'Sprachmodell')}</td><td>${esc(z.zweck)}</td><td class="num">${int(z.texte)}</td><td class="num ${z.neueSaetze != null && z.neueSaetze < 0.6 ? 'down' : ''}">${pct(z.neueSaetze)}</td>
    <td class="num ${z.eroeffnungWdh > 0.3 ? 'down' : ''}">${pct(z.eroeffnungWdh)}</td><td class="num ${z.pruefFehler ? 'down' : ''}">${int(z.pruefFehler)}</td><td class="num ${z.ausfall ? 'down' : ''}">${int(z.ausfall)}</td></tr>`).join('');
  return `<p class="small">Letzte ${int(r.tage)} Tage bis Tag ${int(r.bisTag)} · Modus: ${r.modus === 'nur-offline' ? 'nur Offline-Texte' : 'mit Sprachmodell'} · Offline-Texte ${int(r.summen.offlineTexte)}, Modelltexte ${int(r.summen.modellTexte)},
      feste Vorlage als Notfall ${int(r.summen.vorlageNotfall)}×, Prüffehler in Modelltexten ${int(r.summen.pruefFehlerModell)}.</p>
    ${(r.gebiete ?? []).length ? `<div class="scroll-x"><table class="small werk-t"><thead><tr><th>Bereich</th><th class="num">Ersatztexte</th><th class="num">Modelltexte</th><th class="num" title="Anteil der Offline-Texte an allen Texten des Bereichs">Anteil Ersatz</th></tr></thead><tbody>${r.gebiete.map((x) => `<tr><td>${esc(x.gebiet === 'ohne' ? x.name : `${x.gebiet.toUpperCase()} · ${x.name}`)}</td><td class="num">${int(x.ersatz)}</td><td class="num">${int(x.modell)}</td><td class="num">${pct(x.anteilErsatz)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${rows ? `<div class="scroll-x"><table class="small werk-t"><thead><tr><th>Art</th><th>Zweck</th><th class="num">Texte</th><th class="num" title="Anteil neuer Sätze">Neue Sätze</th><th class="num">Gleiche Anfänge</th><th class="num">Prüffehler</th><th class="num" title="Offline-Text abgelehnt – feste Vorlage">Ausfälle</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">Noch keine Texte in diesem Zeitraum.</p>'}
    ${r.ohneOffline.length ? `<p class="small"><b>Funktionen ohne Offline-Text:</b> ${r.ohneOffline.map((x) => `${esc(x.label)} (${int(x.rueckfall)} Rückfälle)`).join(', ')}</p>` : ''}
    <p class="small muted">Der vollständige Bericht steht auch im Diagnose-Export (Abschnitt „offlineWerkstatt“).</p>`;
}

async function preview(withT) {
  if (!det) return;
  const body = { n: 5 };
  if (withT) { body.t = $('#werkT').value; body.regel = $('#werkRegel').value; if (!body.t.trim()) { toast('Bitte einen Regeltext eingeben.', 'err'); return; } }
  try { pv = await api(`/api/admin/werkstatt/zweck/${encodeURIComponent(det.id)}/vorschau`, { method: 'POST', body, feedback: false }); } catch (e) { toast(e.message, 'err'); return; }
  const keep = { t: $('#werkT')?.value, r: $('#werkRegel')?.value, w: $('#werkW')?.value };
  drawDet();
  if (keep.t != null) { $('#werkT').value = keep.t; $('#werkRegel').value = keep.r; $('#werkW').value = keep.w; $('#werkTC').textContent = `${int(keep.t.length)} / 600`; }
}

async function download() {
  try {
    const x = await api('/api/admin/werkstatt/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `wibosim-werkstatt-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) { toast(e.message, 'err'); }
}

async function importFile(file) {
  if (!file) return;
  if (file.size > 900_000) { toast('Datei zu groß (höchstens etwa 900 KB).', 'err'); return; }
  let daten;
  try { daten = JSON.parse(await file.text()); } catch { toast('Keine gültige JSON-Datei.', 'err'); return; }
  const ersetzen = await ask({ title: 'Werkstatt-Datei einlesen', text: 'Vorhandene Bausteine, Abschaltungen und Bewertungen ersetzen? „Abbrechen“ ergänzt nur.', ok: 'Ersetzen', danger: true });
  try {
    const r = await api('/api/admin/werkstatt/import', { method: 'POST', body: { daten, ersetzen } });
    ov = r.uebersicht;
    toast(`${int(r.neu)} Bausteine übernommen, ${int(r.uebersprungen)} übersprungen${r.fehler?.length ? ` (${r.fehler[0]})` : ''}.`, r.uebersprungen ? 'info' : 'ok');
    det = null; draw(); if (sel) loadDet(sel);
  } catch (e) { toast(e.message, 'err'); }
}

/** Klicks auf data-a="werk…" aus admin.js */
export async function werkClick(act, a) {
  try {
    if (act === 'werkReload') { det = null; await loadWerk(); }
    else if (act === 'werkSel') { pv = null; await loadDet(a.dataset.id); draw(); $('#werkDet')?.scrollIntoView({ block: 'nearest' }); }
    else if (act === 'werkPv') await preview(false);
    else if (act === 'werkPvT') await preview(true);
    else if (act === 'werkVar') { await api('/api/admin/werkstatt/varianz', { method: 'POST', body: { beispiele: Number($('#werkVarN')?.value) || 200 } }); toast('Messung gestartet – läuft im Hintergrund.', 'ok'); await loadWerk(); }
    else if (act === 'werkRep') { rep = await api('/api/admin/werkstatt/auswertung?tage=7'); patch($('#werkRepB'), repBody()); }
    else if (act === 'werkExport') await download();
    else if (act === 'werkVote') {
      const t = pv?.texte?.[Number(a.dataset.i)]?.text;
      if (!t) return;
      await api('/api/admin/werkstatt/bewertung', { method: 'POST', body: { text: t, gut: a.dataset.gut === '1' }, feedback: false });
      toast('Bewertung gespeichert.', 'ok');
      a.closest('.werk-vote')?.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      await loadDet(sel);
    } else if (act === 'werkAus') {
      await api('/api/admin/werkstatt/aus', { method: 'POST', body: { key: a.dataset.key, aus: a.dataset.aus === '1' } });
      await loadDet(sel); loadWerk();
    } else if (act === 'werkKand') {
      const r = await api(`/api/admin/werkstatt/kandidat/${encodeURIComponent(a.dataset.kid)}`, { method: 'POST', body: { aktion: a.dataset.op } });
      det = r.detail; drawDet(); loadWerk();
      toast(a.dataset.op === 'frei' ? 'Baustein freigegeben – gilt ab dem nächsten Text.' : 'Vorschlag verworfen.', 'ok');
    } else if (act === 'werkKandEdit') {
      const k = det?.kandidaten.find((x) => x.id === a.dataset.kid);
      if (!k) return;
      $('#werkT').value = k.t; $('#werkRegel').value = k.r; $('#werkTC').textContent = `${int(k.t.length)} / 600`;
      $('#werkT').focus();
      toast('Vorschlag ins Formular übernommen – nach dem Speichern den Vorschlag verwerfen.', 'info');
    } else if (act === 'werkDel') {
      if (!(await ask({ title: 'Baustein entfernen?', text: 'Er wird ab dem nächsten Text nicht mehr verwendet.', ok: 'Entfernen', danger: true }))) return;
      const r = await api(`/api/admin/werkstatt/variante/${encodeURIComponent(a.dataset.vid)}`, { method: 'DELETE' });
      det = r.detail; drawDet(); loadWerk();
    }
  } catch (e) { toast(e.message, 'err'); }
}

/** Formular „Eigene Variante“; synchron true/false wie opsSubmit */
export function werkSubmit(e) {
  if (e.target.id !== 'werkForm') return false;
  e.preventDefault();
  const body = { zweck: det?.id, regel: $('#werkRegel').value, t: $('#werkT').value, w: Number($('#werkW').value) || 1 };
  api('/api/admin/werkstatt/variante', { method: 'POST', body })
    .then((r) => { det = r.detail; pv = null; drawDet(); loadWerk(); toast('Variante gespeichert – gilt ab dem nächsten Text.', 'ok'); })
    .catch((err) => toast(err.message, 'err'));
  return true;
}

/** Eingaben (Suche, Zeichenzähler); true, wenn erledigt */
export function werkInput(e) {
  if (e.target.id === 'werkFilter') { filter = e.target.value; if (ov) patch($('#werkList'), listBody()); return true; }
  if (e.target.id === 'werkT') { const c = $('#werkTC'); if (c) c.textContent = `${int(e.target.value.length)} / 600`; return true; }
  return false;
}

/** Dateiauswahl für den Import */
export function werkChange(e) {
  if (e.target.id !== 'werkImport') return false;
  importFile(e.target.files?.[0]);
  e.target.value = '';
  return true;
}
