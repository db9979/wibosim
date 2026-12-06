// Einstellungen › Infomonitor: E-Ink-Lesegerät (Xteink X3) als Live-Anzeige für WiBoSim einrichten.
// Schritt 1 Firmware per Web Serial installieren (esptool-js vom eigenen Server, /vendor/esptool.js), Schritt 2 WLAN,
// Schritt 3 Kopplungscode eingeben; Meine Geräte (umbenennen, abmelden, Akku-Prognose), Seiten an/aus und Reihenfolge,
// Aktualisierung (auch „Akku schonen“), Nachtruhe, Anzeige (QR-Codes, Kursbilder, Großanzeige), Hinweise „So hält der Akku
// lange“, Live-Vorschau der Seiten und des Nachtbilds als PNG (so lässt sich alles auch ohne Gerät prüfen). Server: routes/eink.js.
import { api, getToken } from './net.js';
import { toast, ask, openModal, closeAllModals } from './ui.js';
import { openBook } from './help.js';
import { esc, $, int, ago } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { loggedIn, S, changed } from './state.js';
import { devOptsHtml, devDiagHtml, onDevOptChange, onDevDiagClick } from './infomonitordiag.js';   // Geräte-Einstellungen und Diagnose (ab Firmware 1.3.0)

let st = null;          // Antwort von /api/eink
let root = null;        // offener Dialog
let flashing = false;
let nightOwn = false;    // „Eigene Zeiten“ gewählt (auch wenn sie zufällig einer Vorgabe entsprechen)
const previews = new Map();   // Seite → data:-URL (CSP erlaubt img-src data:, keine blob:-Adressen)

const rssiText = (r) => (!Number.isFinite(r) ? '' : r >= -60 ? 'WLAN gut' : r >= -72 ? 'WLAN mittel' : 'WLAN schwach');
const serialOk = () => typeof navigator !== 'undefined' && 'serial' in navigator;
/** Pfeil nach oben/unten für die Reihenfolge (eigenes SVG im Stil der Strich-Icons) */
const chev = (up) => `<svg class="ico" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const mb = (n) => `${(n / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;

function flashHtml() {
  const fw = st?.firmware;
  const full = fw?.full;
  const hint = !serialOk()
    ? `<p class="eink-note" role="note">${icon('info', { size: 16 })} Dein Browser kann keine Geräte über USB ansprechen. Die Installation klappt am Rechner mit <b>Chrome</b> oder <b>Edge</b> – nicht auf dem Handy oder Tablet. Schritt 3 (Koppeln) geht trotzdem überall.</p>`
    : !full ? `<p class="eink-note" role="note">${icon('warn', { size: 16 })} Auf diesem Server liegt noch keine Firmware. Die Spielleitung kann sie aus dem Bau-Ergebnis der Firmware einspielen (Anleitung: docs/INFOMONITOR.md).</p>` : '';
  return `<h3>${'1 · Firmware installieren'}</h3>
    <p class="muted small">Gerät per USB-C an den Rechner anschließen, dann auf den Knopf. Der Browser fragt nach dem Anschluss („USB JTAG/serial“ bzw. „ESP32-C3“). Klappt die Verbindung nicht: USB abziehen, die Taste für den Startmodus gedrückt halten und wieder einstecken (<button type="button" class="link-btn" data-ek="help">Anleitung in der Hilfe</button>).</p>
    <div class="eink-row">
      <button type="button" class="btn" data-ek="flash" ${serialOk() && full && !flashing ? '' : 'disabled'}>${icon('bolt', { size: 16 })} Firmware installieren</button>
      <span class="muted small">${full ? `Version ${esc(fw.version)} · ${mb(full.size)} · von diesem Server` : 'Firmware nicht verfügbar'}</span>
      <button type="button" class="btn ghost small" data-ek="log" ${serialOk() && !flashing ? '' : 'disabled'} title="Liest die Startmeldungen des Geräts über USB mit – hilfreich, wenn das Display nichts zeigt">${icon('doc', { size: 14 })} Gerätemeldungen anzeigen</button>
    </div>
    <label class="check small"><input type="checkbox" id="ekErase"> Alles löschen (auch gespeicherte WLANs und Kopplung)</label>
    <div id="ekFlashOut" class="eink-flash" aria-live="polite"></div>
    ${hint}`;
}

const updText = (u) => (!u ? '' : u.state === 'aktuell' ? ' (aktuell)' : u.state === 'verfügbar' ? ` · <b>Update ${esc(u.target)} wird beim nächsten Abruf über WLAN installiert</b>` : u.state === 'wartet' ? ` · Update ${esc(u.target)} wartet, bis der Akku mindestens 30 % hat` : u.state === 'fehlgeschlagen' ? ` · Update ${esc(u.target)} fehlgeschlagen (siehe Diagnose)` : u.state === 'zurückgefallen' ? ` · Update ${esc(u.target)} lief nicht stabil – Gerät ist auf die vorige Firmware zurückgefallen (siehe Diagnose)` : '');
const ORIENT = [['turn', 'Um 180° drehen'], ['mirror', 'Spiegeln'], ['invert', 'Farben umkehren']];

function devicesHtml() {
  if (!st.devices.length) return '<p class="muted small">Noch kein Gerät gekoppelt.</p>';
  return `<ul class="eink-devs">${st.devices.map((d) => `<li>
      <span class="eink-dev-main"><b>${esc(d.name)}</b>${d.blocked ? ' <span class="badge-s">gesperrt</span>' : ''}
        ${d.power?.text ? `<small class="block eink-pow eink-pow-${esc(d.power.state)}">${esc(d.power.text)}</small>` : ''}<small class="muted block">${d.lastSeen ? `zuletzt ${esc(ago(d.lastSeen))}` : d.ready ? 'noch kein Bild abgerufen' : 'wartet auf das Gerät'}${Number.isFinite(d.battery) ? ` · Akku ${int(d.battery)} %${d.forecast?.text ? ` · ${esc(d.forecast.text)}` : ''}` : ''}${d.rssi ? ` · ${rssiText(d.rssi)}` : ''}${d.fw ? ` · Firmware ${esc(d.fw)}` : ''}${updText(d.update)}</small></span>
      <span class="eink-dev-act"><button type="button" class="btn ghost small" data-ek="rename" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Umbenennen</button>
      <button type="button" class="btn ghost small" data-ek="revoke" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Abmelden</button></span>
      ${d.orient ? `<span class="eink-dev-orient small">${ORIENT.map(([k, l]) => `<label class="check"><input type="checkbox" data-ek-orient="${k}" data-id="${esc(d.id)}" ${d.orient[k] ? 'checked' : ''}> ${l}</label>`).join('')}
        <small class="muted block">Steht das Bild falsch herum, gespiegelt oder mit hellem Text auf dunklem Grund, hier umstellen – das Gerät übernimmt es beim nächsten Abruf (lang drücken = sofort). Ab Firmware 1.1.0.</small></span>` : ''}
      ${devOptsHtml(d)}${devDiagHtml(d)}</li>`).join('')}</ul>`;
}

function pagesHtml() {
  const on = st.prefs.pages;
  const order = [...on, ...st.pages.map((p) => p.id).filter((id) => !on.includes(id))];
  const title = (id) => st.pages.find((p) => p.id === id)?.title ?? id;
  return `<ol class="eink-pages">${order.map((id, i) => `<li>
      <label class="check"><input type="checkbox" data-ek-page="${esc(id)}" ${on.includes(id) ? 'checked' : ''}> ${esc(title(id))}</label>
      <span class="eink-ord"><button type="button" class="btn ghost small icon-only" data-ek="up" data-id="${esc(id)}" aria-label="${esc(title(id))} nach oben" ${i === 0 || !on.includes(id) ? 'disabled' : ''}>${chev(true)}</button>
      <button type="button" class="btn ghost small icon-only" data-ek="down" data-id="${esc(id)}" aria-label="${esc(title(id))} nach unten" ${!on.includes(id) || i >= on.length - 1 ? 'disabled' : ''}>${chev(false)}</button></span></li>`).join('')}</ol>`;
}

const SHOTS_EXTRA = [{ id: 'nacht', title: 'Nachtbild (Nachtruhe)' }, { id: 'setup', title: 'Einrichtung (Beispiel)' }];
const extraTitle = (id) => SHOTS_EXTRA.find((x) => x.id === id)?.title;
function previewHtml() {
  const shots = [...st.pages.map((p) => ({ id: p.id, title: p.title })), ...SHOTS_EXTRA];
  return `<div class="eink-prev">${shots.map((s) => `<figure>
      <button type="button" class="eink-shot" data-ek="zoom" data-id="${esc(s.id)}" aria-label="Vorschau ${esc(s.title)} vergrößern">
        ${previews.get(s.id) ? `<img src="${previews.get(s.id)}" width="528" height="792" alt="Vorschau: ${esc(s.title)}">` : '<span class="eink-load">Lade …</span>'}</button>
      <figcaption>${esc(s.title)}${!extraTitle(s.id) && !st.prefs.pages.includes(s.id) ? ' <span class="muted">(aus)</span>' : ''}</figcaption></figure>`).join('')}</div>`;
}

const MODE_HELP = {
  boerse: 'Handelszeit alle 5 Minuten, abends alle 30 Minuten, nachts, am Wochenende und an Feiertagen stündlich – pünktlich zur Vorbörse. Hat sich nichts Wesentliches geändert, bleibt das Bild stehen (spart Strom); „Stand“ ist dann die Zeit der letzten Änderung.',
  akku: 'Handelszeit alle 15 Minuten, abends stündlich, nachts gar nicht (bis zur Vorbörse), am Wochenende und an Feiertagen um 8, 13 und 18 Uhr. Eilige Meldungen (Order, Margin, Kursalarm) holt es im Handel trotzdem nach spätestens 5 Minuten.',
  m15: 'Fest alle 15 Minuten, rund um die Uhr (außer in der Nachtruhe). Das Bild wird jedes Mal neu gezeichnet und zeigt die Uhrzeit des Abrufs.',
  h1: 'Fest einmal pro Stunde (außer in der Nachtruhe). Das Bild wird jedes Mal neu gezeichnet und zeigt die Uhrzeit des Abrufs.',
};
const hours = (sel) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h}:00</option>`).join('');

function nightHtml() {
  const k = nightOwn && st.prefs.night ? 'eigene' : st.prefs.nightKey ?? '22-7';
  const n = st.prefs.night ?? { from: 22, to: 7 };
  return `<section class="eink-card soft"><h3><label for="ekNight">Nachtruhe</label></h3>
    <select id="ekNight">${Object.entries(st.nights).map(([v, l]) => `<option value="${esc(v)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    ${k === 'eigene' ? `<div class="eink-row eink-night-own"><label class="small">von <select id="ekNightFrom" aria-label="Nachtruhe ab">${hours(n.from)}</select></label>
      <label class="small">bis <select id="ekNightTo" aria-label="Nachtruhe bis">${hours(n.to)}</select></label></div>` : ''}
    <p class="muted small">In der Nachtruhe holt das Gerät kein Bild. Vorher zeigt es das <b>Nachtbild</b> (Morgen-Briefing mit „Nachtruhe bis …“) und schläft bis zum Ende – höchstens bis zur Vorbörse. Der Einschaltknopf weckt es trotzdem jederzeit und zeigt deine Seite.</p></section>`;
}

/** Anzeige: QR-Codes, Großanzeige, Kursbilder (PUT /api/eink/view) */
function viewHtml() {
  if (!st.view) return '';
  const v = st.view;
  const big = [`<option value="depot" ${v.big === 'depot' ? 'selected' : ''}>Depotwert</option>`,
    ...(st.viewChoices ?? []).map((c) => `<option value="${esc(c.sym)}" ${v.big === c.sym ? 'selected' : ''}>${esc(c.sym)} – ${esc(c.name)}${c.held ? ' (Depot)' : ''}</option>`)];
  return `<section class="eink-card soft"><h3>Anzeige</h3>
    <label class="check"><input type="checkbox" id="ekQr" ${v.qr ? 'checked' : ''}> QR-Codes anzeigen</label>
    <p class="muted small">Kleiner QR-Code unten rechts auf jeder Seite: Mit dem Handy scannen öffnet den passenden Bereich im Spiel (etwa Depot, Handel, Meine Firma oder Battles).</p>
    <p><label class="small" for="ekBig">Großanzeige zeigt</label><br><select id="ekBig">${big.join('')}</select></p>
    <p class="muted small">Ein Wert riesig, gut lesbar aus der Entfernung: dein Depotwert oder ein Wert aus Depot und Merkliste. Die Seite „Großanzeige“ in der Seitenliste zuschalten.</p>
    <p><label class="small" for="ekRange">Kursbilder (Seite „Kurse“)</label><br><select id="ekRange">${Object.entries(st.ranges ?? {}).map(([k, l]) => `<option value="${esc(k)}" ${v.range === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></p>
    <label class="check"><input type="checkbox" id="ekFill" ${v.fill ? 'checked' : ''}> Fläche unter der Kurve gerastert füllen</label>
    <p class="muted small">„Battle live“ erscheint auf dem Gerät nur während eines laufenden Battles, „Abend- &amp; Wochenendhandel“ nur außerhalb der Börsenzeit – beide in der Seitenliste zuschalten.</p></section>`;
}

function batteryTipsHtml() {
  return `<section class="eink-card soft"><h3>So hält der Akku lange</h3>
    <ul class="muted small eink-tips">
      <li><b>„Akku schonen“</b> und die <b>Nachtruhe</b> wählen – jedes Aufwachen mit WLAN kostet am meisten Strom.</li>
      <li>Unveränderte oder kaum veränderte Seiten (Kurse unter 0,1 %) werden nicht neu gezeichnet, höchstens alle 30 Minuten im Handel.</li>
      <li>Nach einem automatischen Bild bleibt das Gerät nur 3 Sekunden wach, nach einem Tastendruck 30 Sekunden; das WLAN ist schon beim Zeichnen aus.</li>
      <li>Blättern kostet kaum Strom: Das Gerät holt bei jeder Aktualisierung alle eingeschalteten Seiten auf Vorrat (unveränderte nur als kurze Rückfrage) und zeichnet beim Tastendruck ohne WLAN. Wenige Seiten sparen trotzdem etwas.</li>
      <li>Starkes WLAN in der Nähe hilft: Bei schwachem Signal dauert jede Verbindung länger.</li>
      <li><b>Grobe Schätzung</b> mit vollem Akku (ab Firmware 1.2.0, mit Nachtruhe): „Nach Börsenzeit“ etwa 4–6 Wochen, „Akku schonen“ etwa 2–4 Monate – je nach Akku, WLAN und wie oft du blätterst. Die Prognose bei deinem Gerät misst den echten Verbrauch und steht nach ein paar Tagen da.</li>
    </ul></section>`;
}

function bodyHtml() {
  if (!st) return '<p class="muted">Lade …</p>';
  return `<div class="eink-grid">
    <div class="eink-main">
      <section class="eink-card" id="ekFlash">${flashHtml()}</section>
      <section class="eink-card"><h3>2 · WLAN einrichten</h3>
        <p class="muted small">Nach dem Neustart öffnet das Gerät das WLAN <b>„WiBoSim-Monitor“</b>. Mit dem Handy verbinden – die Einrichtungsseite erscheint von selbst (sonst <b>http://192.168.4.1</b> öffnen). Dort dein WLAN (nur 2,4 GHz) wählen und – falls nicht vorbelegt – die Adresse des Spiels eintragen: <b>${esc(location.origin)}</b>. Du kannst bis zu fünf WLANs speichern (z. B. Zuhause und Büro); das Gerät nimmt automatisch ein verfügbares. Ist an einem neuen Ort keines erreichbar, öffnet es das Einrichtungs-WLAN für einige Minuten von selbst (Passwort steht auf dem Display); von Hand: beim Start „Zurück“ 3 Sekunden halten.</p></section>
      <section class="eink-card"><h3>3 · Gerät koppeln</h3>
        <p class="muted small">Das Display zeigt einen sechsstelligen Code. Er gilt 10 Minuten.</p>
        <form class="eink-row" id="ekPair"><label class="sr" for="ekCode">Code vom Display</label>
          <input id="ekCode" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000 000" pattern="[0-9 ]{6,7}">
          <button type="submit" class="btn">${icon('link', { size: 16 })} Koppeln</button></form>
        <p class="err-line" id="ekErr" role="alert"></p></section>
    </div>
    <div class="eink-side">
      <section class="eink-card soft"><h3>Meine Geräte <small class="muted">${int(st.devices.length)} von ${int(st.max)}</small></h3>${devicesHtml()}</section>
      <section class="eink-card soft"><h3>Seiten</h3><p class="muted small">Mit den Tasten blätterst du am Gerät vor und zurück (ab Firmware 1.2.0 sofort aus dem Speicher des Geräts); lang drücken lädt alle Seiten neu (ab Firmware 1.3.0: „Weiter“ 3 s halten = Meldung erledigt, „Zurück“ 5 s = Selbsttest).</p>${pagesHtml()}</section>
      <section class="eink-card soft"><h3><label for="ekMode">Aktualisierung</label></h3>
        <select id="ekMode">${Object.entries(st.modes).map(([k, v]) => `<option value="${esc(k)}" ${st.prefs.mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <p class="muted small" id="ekModeHelp">${esc(MODE_HELP[st.prefs.mode] ?? '')}</p></section>
      ${viewHtml()}
      ${st.nights ? nightHtml() : ''}
      ${batteryTipsHtml()}
      ${st.homes ? `<section class="eink-card soft"><h3><label for="ekHome">Seite halten</label></h3>
        <select id="ekHome">${Object.entries(st.homes).map(([k, v]) => `<option value="${esc(k)}" ${st.prefs.home === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <p class="muted small">Das Gerät blättert nie von selbst. Ohne Tastendruck springt es nach der eingestellten Zeit zurück zu Seite 1 – oder bleibt auf der gewählten Seite. Ab Firmware 1.1.2.</p></section>` : ''}
      <section class="eink-card soft"><h3>Benachrichtigungen</h3>
        <p class="muted small">Ausgeführte Orders, Margin, Kursalarme und andere wichtige Meldungen erscheinen als Band oben auf jeder Seite – beim nächsten Abruf des Geräts. Die Seite „Benachrichtigungen“ listet die letzten 24 Stunden. Welche Themen auf das Gerät kommen, stellst du in der Spalte „Infomonitor“ ein.</p>
        <button type="button" class="btn ghost small" data-act="notifPrefs">${icon('bell', { size: 14 })} Benachrichtigungen einstellen</button></section>
    </div>
  </div>
  <section class="eink-card soft eink-prev-card"><h3>Vorschau <small class="muted">so sieht es auf dem Gerät aus (4 Graustufen)</small></h3>${previewHtml()}</section>`;
}

function render() { const b = root && $('#ekBody', root); if (b) b.innerHTML = bodyHtml(); }

async function toDataUrl(res) {
  const blob = await res.blob();
  return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
}
async function loadPreviews(ids = [...st.pages.map((p) => p.id), ...SHOTS_EXTRA.map((x) => x.id)]) {
  await Promise.all(ids.map(async (id) => {
    try {
      const r = await fetch(id === 'setup' ? '/api/eink/preview-setup' : `/api/eink/preview/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${getToken()}` } });
      if (!r.ok) throw new Error();
      previews.set(id, await toDataUrl(r));
    } catch { previews.delete(id); }
  }));
  const box = root && root.querySelector('.eink-prev');
  if (box) box.outerHTML = previewHtml();
}

async function load() {
  try { st = await api('/api/eink', { feedback: false }); } catch (e) { const b = root && $('#ekBody', root); if (b) b.innerHTML = `<p class="err-line">${esc(e.message)}</p>`; return; }
  if (S.profile && S.profile.einkDevices !== st.devices.length) { S.profile = { ...S.profile, einkDevices: st.devices.length }; changed('profile'); }   // Spalte „Infomonitor“ in den Benachrichtigungen
  render();
  loadPreviews();
}

async function saveView(body) {
  try {
    Object.assign(st, await api('/api/eink/view', { method: 'PUT', body }));
    render();
    loadPreviews();
  } catch (e) { toast(e.message, 'err'); render(); }
}

async function savePrefs(pages, mode, home, night) {
  try {
    st.prefs = await api('/api/eink/prefs', { method: 'PUT', body: { pages, mode, home, night } });
    render();
    loadPreviews();
  } catch (e) { toast(e.message, 'err'); render(); }
}

// ---------------------------------------------------------------- Firmware per Web Serial (esptool-js)
async function flash() {
  const out = $('#ekFlashOut', root);
  const fw = st.firmware;
  const say = (html) => { if (out) out.innerHTML = html; };
  let transport = null;
  flashing = true;
  try {
    const port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x303a }] }).catch(() => navigator.serial.requestPort());
    say(`<p class="small">${icon('refresh', { size: 14 })} Verbinde mit dem Gerät …</p>`);
    const res = await fetch(`/firmware/xteink-x3/${encodeURIComponent(fw.full.file)}`);
    if (!res.ok) throw new Error('Firmware konnte nicht geladen werden');
    const data = new Uint8Array(await res.arrayBuffer());
    const { ESPLoader, Transport } = await import('/vendor/esptool.js');
    transport = new Transport(port, false);
    const log = [];
    const loader = new ESPLoader({ transport, baudrate: 460800, romBaudrate: 115200, terminal: { clean() {}, writeLine(l) { log.push(l); }, write(l) { log.push(l); } } });
    const chip = await loader.main();
    if (!/ESP32-C3/i.test(chip)) throw new Error(`Unerwarteter Chip (${chip}) – ist das ein Xteink X3?`);
    say(`<p class="small">Gefunden: ${esc(chip)}. Schreibe Firmware ${esc(fw.version)} …</p><progress id="ekProg" max="100" value="0" aria-label="Fortschritt"></progress>`);
    await loader.writeFlash({
      fileArray: [{ data, address: fw.full.offset ?? 0 }], flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep',
      eraseAll: !!$('#ekErase', root)?.checked, compress: true,
      reportProgress: (_i, written, total) => { const p = $('#ekProg', root); if (p) p.value = Math.round((written / total) * 100); },
    });
    await loader.after('hard_reset');
    say(`<p class="small up">${icon('check-circle', { size: 16 })} Fertig. Das Gerät startet neu, zeigt nach einigen Sekunden „Einrichtung“ und öffnet das WLAN „WiBoSim-Monitor“ – weiter mit Schritt 2.</p>
      <p class="muted small">Bleibt das alte Bild stehen: USB-Kabel abziehen und den Einschaltknopf kurz drücken. Hilft das nicht, Kabel wieder einstecken und „Gerätemeldungen anzeigen“ – die Meldungen helfen bei der Fehlersuche.</p>`);
  } catch (e) {
    const msg = /No port selected|NotFoundError/i.test(String(e?.message ?? e)) ? 'Kein Anschluss gewählt.' : String(e?.message ?? e);
    say(`<p class="err-line">${icon('warn', { size: 14 })} ${esc(msg)} Tipp: USB-Kabel mit Datenleitung verwenden, andere Programme mit seriellem Zugriff schließen, Startmodus-Taste beim Einstecken halten.</p>`);
  } finally {
    flashing = false;
    try { await transport?.disconnect(); } catch { /* schon getrennt */ }
  }
}

// ---------------------------------------------------------------- Gerätemeldungen (serielle Ausgabe über USB)
let logPort = null;
async function deviceLog() {
  const out = $('#ekFlashOut', root);
  if (logPort) { try { await logPort.close(); } catch { /* schon zu */ } logPort = null; return; }
  const lines = [];
  const show = (state) => {
    if (!out) return;
    out.innerHTML = `<p class="small">${esc(state)}</p><pre class="eink-log" tabindex="0" aria-label="Gerätemeldungen">${esc(lines.join('\n') || '(noch keine Meldung)')}</pre>
      <div class="btn-row"><button type="button" class="btn ghost small" data-ek="logcopy">${icon('doc', { size: 14 })} Kopieren</button><button type="button" class="btn ghost small" data-ek="log">Beenden</button></div>`;
    const pre = out.querySelector('.eink-log');
    if (pre) pre.scrollTop = pre.scrollHeight;
  };
  try {
    const port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x303a }] }).catch(() => navigator.serial.requestPort());
    await port.open({ baudRate: 115200 });
    logPort = port;
    // kurzer Neustart des Geräts über die USB-Steuerleitungen, damit die Startmeldungen mitkommen
    try { await port.setSignals({ dataTerminalReady: false, requestToSend: true }); await new Promise((r) => setTimeout(r, 120)); await port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch { /* nicht unterstützt */ }
    show('Lese Meldungen … (Gerät startet neu; falls nichts kommt: Einschaltknopf drücken)');
    const reader = port.readable.getReader();
    const dec = new TextDecoder();
    let part = '';
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ done: true }));
      if (done) break;
      part += dec.decode(value, { stream: true });
      const parts = part.split(/\r?\n/);
      part = parts.pop();
      if (parts.length) { lines.push(...parts); if (lines.length > 400) lines.splice(0, lines.length - 400); show('Lese Meldungen …'); }
    }
    reader.releaseLock();
  } catch (e) {
    const msg = /No port selected|NotFoundError/i.test(String(e?.message ?? e)) ? 'Kein Anschluss gewählt.' : String(e?.message ?? e);
    if (!lines.length && out) { out.innerHTML = `<p class="err-line">${icon('warn', { size: 14 })} ${esc(msg)}</p>`; return; }
  } finally {
    try { await logPort?.close(); } catch { /* schon zu */ }
    logPort = null;
  }
  show('Beendet.');
}

function zoom(id) {
  const src = previews.get(id);
  if (!src) return;
  const t = extraTitle(id) ?? st.pages.find((p) => p.id === id)?.title ?? id;
  openModal(`<h2>${esc(t)}</h2><div class="eink-zoom"><img src="${src}" width="528" height="792" alt="Vorschau: ${esc(t)}"></div>
    <p class="muted small">Originalgröße des Displays: 528 × 792 Pixel, 4 Graustufen.</p>`, { label: `Vorschau ${t}`, cls: 'modal-eink-zoom' });
}

async function onClick(e) {
  const b = e.target.closest('[data-ek]');
  if (!b || !root?.contains(b)) return;
  const k = b.dataset.ek, id = b.dataset.id;
  if (k === 'flash') { b.disabled = true; await flash(); b.disabled = false; return; }
  if (k === 'log') { await deviceLog(); return; }
  if (k === 'logcopy') { const t = $('.eink-log', root)?.textContent ?? ''; try { await navigator.clipboard.writeText(t); toast('Gerätemeldungen kopiert', 'ok'); } catch { toast('Kopieren nicht möglich – Text markieren und kopieren', 'err'); } return; }
  if (k === 'zoom') { zoom(id); return; }
  if (k === 'help') { closeAllModals(); openBook('infomonitor'); return; }
  if (await onDevDiagClick(b, load)) return;
  if (k === 'up' || k === 'down') {
    const on = [...st.prefs.pages];
    const i = on.indexOf(id), j = k === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= on.length) return;
    [on[i], on[j]] = [on[j], on[i]];
    await savePrefs(on);
    root.querySelector(`[data-ek="${k}"][data-id="${CSS.escape(id)}"]:not([disabled])`)?.focus();
    return;
  }
  try {
    if (k === 'rename') {
      const name = await ask({ title: 'Gerät umbenennen', input: { label: 'Name (z. B. „Schreibtisch“)', value: b.dataset.name }, ok: 'Speichern' });
      if (name === null) return;
      await api(`/api/eink/devices/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name } });
    } else if (k === 'revoke') {
      if (!await ask({ title: `„${b.dataset.name}“ abmelden?`, text: 'Das Gerät verliert sofort den Zugriff und zeigt beim nächsten Abruf „neu koppeln“.', ok: 'Abmelden', danger: true })) return;
      await api(`/api/eink/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast('Gerät abgemeldet.', 'ok');
    }
    await load();
  } catch (err) { toast(err.message, 'err'); }
}

export function openInfomonitor(code = '') {
  if (!loggedIn()) return;
  const m = openModal(`<div class="eink-head">${art('eink', { cls: 'eink-art' })}<div>
      <p class="muted small eink-crumb">Einstellungen › Infomonitor</p>
      <h2>E-Ink-Infomonitor</h2>
      <p class="muted">Dein Xteink X3 zeigt Markt, Meldungen, Firma, Aufgaben, Merkliste, Morgen-Briefing, Abendbilanz, Kursbilder, eine Großanzeige, dein laufendes Battle und den Abend- und Wochenendhandel – ohne dass das Spiel offen ist. Das Gerät kann nur lesen, nie handeln.</p></div></div>
    <div id="ekBody"><p class="muted">Lade …</p></div>`, { label: 'Infomonitor', cls: 'modal-eink', wide: true, onClose: () => { root = null; } });
  root = m.el;
  root.addEventListener('click', onClick);
  root.addEventListener('change', (e) => {
    if (e.target.id === 'ekMode') { savePrefs(undefined, e.target.value); return; }
    if (e.target.id === 'ekNight') {
      const v = e.target.value;
      nightOwn = v === 'eigene';
      savePrefs(undefined, undefined, undefined, v === 'eigene' ? { from: st.prefs.night?.from ?? 22, to: st.prefs.night?.to ?? 7 } : v);
      return;
    }
    if (e.target.id === 'ekNightFrom' || e.target.id === 'ekNightTo') {
      const from = Number($('#ekNightFrom', root)?.value), to = Number($('#ekNightTo', root)?.value);
      if (from === to) { toast('Beginn und Ende der Nachtruhe müssen verschieden sein.', 'warn'); render(); return; }
      savePrefs(undefined, undefined, undefined, { from, to });
      return;
    }
    if (e.target.id === 'ekHome') { savePrefs(undefined, undefined, e.target.value); return; }
    if (onDevOptChange(e, load)) return;
    if (e.target.id === 'ekQr') { saveView({ qr: e.target.checked }); return; }
    if (e.target.id === 'ekFill') { saveView({ fill: e.target.checked }); return; }
    if (e.target.id === 'ekBig') { saveView({ big: e.target.value }); return; }
    if (e.target.id === 'ekRange') { saveView({ range: e.target.value }); return; }
    const or = e.target.closest('[data-ek-orient]');
    if (or) {
      api(`/api/eink/devices/${encodeURIComponent(or.dataset.id)}`, { method: 'PATCH', body: { orient: { [or.dataset.ekOrient]: or.checked } } })
        .then(() => toast('Ausrichtung gespeichert – gilt beim nächsten Abruf des Geräts.', 'ok'), (ex) => { or.checked = !or.checked; toast(ex.message, 'err'); });
      return;
    }
    const pg = e.target.closest('[data-ek-page]');
    if (!pg) return;
    const id = pg.dataset.ekPage;
    const on = st.prefs.pages.filter((x) => x !== id);
    if (pg.checked) on.push(id);
    if (!on.length) { pg.checked = true; toast('Mindestens eine Seite muss eingeschaltet bleiben.', 'warn'); return; }
    savePrefs(on);
  });
  root.addEventListener('submit', async (e) => {
    if (e.target.id !== 'ekPair') return;
    e.preventDefault();
    const inp = $('#ekCode', root), err = $('#ekErr', root);
    err.textContent = '';
    try {
      const d = await api('/api/eink/pair', { method: 'POST', body: { code: inp.value.replace(/\D/g, '') } });
      toast(`Gekoppelt: ${d.name}. Das Gerät lädt gleich die erste Seite.`, 'ok', { title: 'Infomonitor' });
      inp.value = '';
      await load();
    } catch (ex) { err.textContent = ex.message; inp.focus(); }
  });
  load().then(() => { if (code) { const i = $('#ekCode', root); if (i) { i.value = code; i.focus(); } } });
}

/** Einstieg aus Einstellungen/Kontomenü (data-act="infomonitor") und per Link /?infomonitor=CODE (QR-Code am Gerät) */
export function initInfomonitor() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="infomonitor"]');
    if (!a) return;
    e.preventDefault();
    openInfomonitor();
  });
  const code = new URLSearchParams(location.search).get('infomonitor');
  if (code && /^\d{6}$/.test(code)) {
    history.replaceState(null, '', location.pathname + location.hash);
    const tryOpen = (n = 0) => { if (loggedIn()) openInfomonitor(code); else if (n < 40) setTimeout(() => tryOpen(n + 1), 500); };
    tryOpen();
  }
}
