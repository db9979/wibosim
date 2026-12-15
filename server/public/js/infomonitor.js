// Einstellungen › Infomonitor: E-Ink-Lesegerät (Xteink X3) als Live-Anzeige für WiBoSim einrichten.
// Schritt 1 Firmware per Web Serial installieren (esptool-js vom eigenen Server, /vendor/esptool.js), Schritt 2 WLAN,
// Schritt 3 Kopplungscode eingeben; Meine Geräte (umbenennen, abmelden, Akku-Prognose), Seiten an/aus und Reihenfolge,
// Aktualisierung (auch „Akku schonen“), Nachtruhe, Anzeige (QR-Codes, Kursbilder, Großanzeige), Hinweise „So hält der Akku
// lange“, Live-Vorschau der Seiten und des Nachtbilds als PNG (so lässt sich alles auch ohne Gerät prüfen). Ab Firmware 1.4.0: Unterseiten, Schnellwahl, Tageszeit-Profile,
// Ereignis-Sprung (Reiter „Seiten“), Update-Fenster und WLANs (Reiter „Gerät“). Server: routes/eink.js.
import { api, getToken } from './net.js';
import { toast, ask, openModal, closeAllModals } from './ui.js';
import { openBook } from './help.js';
import { esc, $, int, ago } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { openEinkFullscreen } from './einkfs.js';   // Vorschau im Vollbild
import { loggedIn, S, changed } from './state.js';
import { devSetupHtml, devDiagHtml, devFlags, why, onDevOptChange, onDevDiagClick, onDevSubmit, updWindowHtml, wifiHtml, wakeHtml } from './infomonitordiag.js';   // Reiter „Gerät“ und „Diagnose“ (ab Firmware 1.3.0)

let st = null;          // Antwort von /api/eink
let root = null;        // offener Dialog
let flashing = false;
let nightOwn = false;    // „Eigene Zeiten“ gewählt (auch wenn sie zufällig einer Vorgabe entsprechen)
const previews = new Map();   // Seite → data:-URL (CSP erlaubt img-src data:, keine blob:-Adressen)

const rssiText = (r) => (!Number.isFinite(r) ? '' : r >= -60 ? 'WLAN gut' : r >= -72 ? 'WLAN mittel' : 'WLAN schwach');
const serialOk = () => typeof navigator !== 'undefined' && 'serial' in navigator;
/** Pfeil nach oben/unten für die Reihenfolge (aus dem Symbolsatz) */
const chev = (up) => icon(up ? 'chev-up' : 'chev-down', { size: 14 });
const mb = (n) => `${(n / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;

function flashHtml() {
  const fw = st?.firmware;
  const full = fw?.full;
  const hint = !serialOk()
    ? `<p class="eink-note" role="note">${icon('info', { size: 16 })} Dein Browser kann keine Geräte über USB ansprechen. Die Installation klappt am Rechner mit <b>Chrome</b> oder <b>Edge</b> – nicht auf dem Handy oder Tablet. Schritt 3 (Koppeln) geht trotzdem überall.</p>`
    : !full ? `<p class="eink-note" role="note">${icon('warn', { size: 16 })} Auf diesem Server liegt noch keine Firmware. Die Spielleitung kann sie aus dem Bau-Ergebnis der Firmware einspielen (Anleitung: docs/INFOMONITOR.md).</p>` : '';
  return `<h3><span class="ek-step">1</span> Firmware installieren</h3>
    <p class="muted small">Gerät per USB-C an den Rechner anschließen, dann auf den Knopf.</p>
    <div class="eink-row">
      <button type="button" class="btn" data-ek="flash" ${serialOk() && full && !flashing ? '' : 'disabled'}>${icon('bolt', { size: 16 })} Firmware installieren</button>
      <button type="button" class="btn ghost small" data-ek="log" ${serialOk() && !flashing ? '' : 'disabled'} title="Liest die Startmeldungen des Geräts über USB mit – hilfreich, wenn das Display nichts zeigt">${icon('doc', { size: 14 })} Gerätemeldungen</button>
    </div>
    <p class="muted small">${full ? `Version ${esc(fw.version)} · ${mb(full.size)} · von diesem Server` : 'Firmware nicht verfügbar'}</p>
    <label class="check small"><input type="checkbox" id="ekErase"> Alles löschen (auch gespeicherte WLANs und Kopplung)</label>
    <div id="ekFlashOut" class="eink-flash" aria-live="polite"></div>
    ${hint}
    ${why('Der Browser fragt nach dem Anschluss („USB JTAG/serial“ bzw. „ESP32-C3“). Klappt die Verbindung nicht: USB abziehen, die Taste für den Startmodus gedrückt halten und wieder einstecken (<button type="button" class="link-btn" data-ek="help">Anleitung in der Hilfe</button>).', 'Verbindung klappt nicht?')}`;
}

// ---------------------------------------------------------------- Reiter
const TABS = [['uebersicht', 'Übersicht'], ['seiten', 'Seiten'], ['anzeige', 'Anzeige & Takt'], ['geraet', 'Gerät'], ['diagnose', 'Diagnose'], ['einrichtung', 'Einrichtung']];
let tab = null;          // offener Reiter (null = automatisch: ohne Gerät „Einrichtung“, sonst „Übersicht“)
let devSel = null;       // gewähltes Gerät in „Gerät“ und „Diagnose“
const curTab = () => tab ?? (st?.devices.length ? 'uebersicht' : 'einrichtung');
const curDev = () => st.devices.find((d) => d.id === devSel) ?? st.devices[0];

function tabsHtml() {
  const t = curTab();
  const flag = (id) => (id === 'geraet' ? st.devices.some((d) => devFlags(d).keys) : id === 'diagnose' ? st.devices.some((d) => devFlags(d).ota) : false);
  return `<div class="seg ek-tabs" role="tablist" aria-label="Bereiche des Infomonitors">${TABS.map(([id, l]) => `<button type="button" role="tab" id="ekTab-${id}" data-ek-tab="${id}" aria-controls="ekPanel" aria-selected="${t === id}" tabindex="${t === id ? 0 : -1}">${esc(l)}${flag(id) ? ' <span class="ek-dot" aria-label="(Hinweis)"></span>' : ''}</button>`).join('')}</div>`;
}

/** Geräteauswahl für „Gerät“ und „Diagnose“ (nur bei mehreren Geräten) */
function devPickHtml() {
  if (st.devices.length < 2) return '';
  const cur = curDev();
  return `<div class="seg w-auto ek-devpick" role="group" aria-label="Gerät wählen">${st.devices.map((d) => `<button type="button" data-ek="dev" data-id="${esc(d.id)}" aria-pressed="${d.id === cur.id}">${esc(d.name)}</button>`).join('')}</div>`;
}
const noDevHtml = () => `<section class="eink-card soft ek-empty"><p>Noch kein Gerät gekoppelt.</p><div class="eink-row"><button type="button" class="btn small" data-ek-tab="einrichtung">Gerät einrichten</button></div></section>`;

// ---------------------------------------------------------------- Übersicht
const UPD = { aktuell: ['ok', () => 'aktuell'], verfügbar: ['info', (u) => `Update ${esc(u.target)} wird beim nächsten Abruf über WLAN installiert`],
  wartet: ['info', (u) => `Update ${esc(u.target)} wartet, bis der Akku mindestens 30 % hat`], fehlgeschlagen: ['warn', (u) => `Update ${esc(u.target)} fehlgeschlagen (siehe Diagnose)`],
  zurückgefallen: ['warn', (u) => `Update ${esc(u.target)} lief nicht stabil – Gerät ist auf die vorige Firmware zurückgefallen (siehe Diagnose)`] };
const ORIENT = [['turn', 'Um 180° drehen'], ['mirror', 'Spiegeln'], ['invert', 'Farben umkehren']];

function devCardHtml(d) {
  const u = d.update && UPD[d.update.state];
  const seen = d.lastSeen ? esc(ago(d.lastSeen)) : d.ready ? 'noch kein Bild' : 'wartet auf das Gerät';
  return `<li class="eink-card soft ek-dev">
    <div class="ek-dev-h"><h3>${esc(d.name)}${d.blocked ? ' <span class="badge-s">gesperrt</span>' : ''}</h3>
      ${d.power?.text ? `<span class="small eink-pow eink-pow-${esc(d.power.state)}">${esc(d.power.text)}</span>` : ''}</div>
    <dl class="kv-row ek-kv">
      <div><dt>Akku</dt><dd>${Number.isFinite(d.battery) ? `<span class="num">${int(d.battery)} %</span>` : '–'}</dd></div>
      <div><dt>Letzter Abruf</dt><dd>${seen}</dd></div>
      <div><dt>WLAN</dt><dd>${d.rssi ? `${esc(rssiText(d.rssi))} <span class="muted num">${int(d.rssi)} dBm</span>` : '–'}</dd></div>
      <div><dt>Firmware</dt><dd>${d.fw ? `<span class="num">${esc(d.fw)}</span>${u?.[0] === 'ok' ? ' <span class="muted">aktuell</span>' : ''}` : '–'}</dd></div>
    </dl>
    ${d.forecast?.text ? `<p class="small muted">${esc(d.forecast.text)}${d.akku?.costs?.hint ? ` · ${esc(d.akku.costs.hint)}` : ''}</p>` : ''}
    ${d.stretch > 1 ? `<p class="eink-note small" role="note">${icon('info', { size: 14 })} <span>Akku schwach: Takt gestreckt (${int(d.stretch)}× so lange zwischen den Abrufen, bis das Gerät lädt).</span></p>` : ''}
    ${d.cold?.text ? `<p class="small muted">${esc(d.cold.text)} (<span class="num">${esc(String(d.cold.c).replace('.', ','))} °C</span>)</p>` : ''}
    ${u && u[0] !== 'ok' ? `<p class="eink-note small" role="note">${icon(u[0] === 'warn' ? 'warn' : 'info', { size: 14 })} <span>${u[1](d.update)}</span></p>` : ''}
    ${wakeHtml(d)}
    <div class="eink-row ek-dev-act">
      <span><button type="button" class="btn ghost small" data-ek="goto" data-tab="geraet" data-id="${esc(d.id)}">Einstellungen</button>
      ${d.diag || d.akku ? `<button type="button" class="btn ghost small" data-ek="goto" data-tab="diagnose" data-id="${esc(d.id)}">Diagnose</button>` : ''}</span>
      <span><button type="button" class="btn ghost small" data-ek="rename" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Umbenennen</button>
      <button type="button" class="btn ghost small" data-ek="revoke" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Abmelden</button></span>
    </div></li>`;
}

function overviewHtml() {
  const on = st.prefs.pages.length;
  const night = st.nights && (st.prefs.night && (nightOwn || !st.prefs.nightKey) ? `${int(st.prefs.night.from)}–${int(st.prefs.night.to)} Uhr` : st.nights[st.prefs.nightKey]);
  return `<div class="ek-cols">
    <section class="ek-span2"><h3 class="ek-sec-h">Meine Geräte <small class="muted">${int(st.devices.length)} von ${int(st.max)}</small></h3>
      ${st.devices.length ? `<ul class="ek-devs">${st.devices.map(devCardHtml).join('')}</ul>` : noDevHtml()}</section>
    <div class="ek-stack"><section class="eink-card soft"><h3>Auf einen Blick</h3>
      <dl class="kv ek-glance">
        <dt>Seiten</dt><dd>${int(on)} von ${int(st.pages.length)} an · <button type="button" class="link-btn" data-ek-tab="seiten">ändern</button></dd>
        <dt>Aktualisierung</dt><dd>${esc(st.modes[st.prefs.mode] ?? st.prefs.mode)} · <button type="button" class="link-btn" data-ek-tab="anzeige">ändern</button></dd>
        ${night ? `<dt>Nachtruhe</dt><dd>${esc(night)}</dd>` : ''}
        ${st.homes ? `<dt>Seite halten</dt><dd>${esc(st.homes[st.prefs.home] ?? '–')}</dd>` : ''}
      </dl></section>
    ${notifHtml()}</div>
  </div>`;
}

function notifHtml() {
  return `<section class="eink-card soft"><h3>Benachrichtigungen</h3>
    <p class="muted small">Die Seite „Benachrichtigungen“ listet die Meldungen der letzten 24 Stunden – ein Band über den anderen Seiten gibt es nicht.</p>
    ${st.prefs ? `<div class="ek-opt"><label class="check"><input type="checkbox" id="ekNoteAuto" ${st.prefs.noteAuto !== false ? 'checked' : ''}> Eilige Meldungen einmal als eigene Seite zeigen</label>
      ${why('Kommt eine eilige Meldung (Margin Call, Kursalarm, ausgeführte Order), zeigt das Gerät beim nächsten Abruf einmal die Seite „Benachrichtigungen“ statt der nächsten Seite – auch wenn du sie nicht eingeschaltet hast. Danach geht es normal weiter. Das Gerät fragt dafür nicht öfter nach, und in der Nachtruhe bleibt es still. Ist die Seite eingeschaltet, steht sie ohnehin in der Reihe.', 'Eilige Meldungen')}</div>` : ''}
    <div class="eink-row"><button type="button" class="btn ghost small" data-act="notifPrefs">${icon('bell', { size: 14 })} Benachrichtigungen einstellen</button></div>
    ${why('Die Meldungen kommen beim nächsten Abruf des Geräts. Welche Themen auf das Gerät kommen, stellst du in der Spalte „Infomonitor“ ein.')}</section>`;
}

// ---------------------------------------------------------------- Seiten
function pagesHtml() {
  const on = st.prefs.pages;
  const order = [...on, ...st.pages.map((p) => p.id).filter((id) => !on.includes(id))];
  const title = (id) => st.pages.find((p) => p.id === id)?.title ?? id;
  return `<ol class="eink-pages">${order.map((id, i) => `<li${on.includes(id) ? '' : ' class="off"'}>
      <span class="ek-pnr num" aria-hidden="true">${on.includes(id) ? int(i + 1) : ''}</span>
      <label class="check"><input type="checkbox" data-ek-page="${esc(id)}" ${on.includes(id) ? 'checked' : ''}> ${esc(title(id))}</label>
      <span class="eink-ord"><button type="button" class="btn ghost small icon-only" data-ek="up" data-id="${esc(id)}" aria-label="${esc(title(id))} nach oben" ${i === 0 || !on.includes(id) ? 'disabled' : ''}>${chev(true)}</button>
      <button type="button" class="btn ghost small icon-only" data-ek="down" data-id="${esc(id)}" aria-label="${esc(title(id))} nach unten" ${!on.includes(id) || i >= on.length - 1 ? 'disabled' : ''}>${chev(false)}</button></span></li>`).join('')}</ol>
    ${st.maxOn ? `<p class="muted small">Höchstens ${int(st.maxOn)} Seiten gleichzeitig. Die ersten ${int(st.cachePages ?? 12)} speichert das Gerät zwischen (Blättern ohne WLAN), nur dort gibt es Unterseiten – Seiten mit Unterseiten (Zeitung, Steckbrief, Kurse) deshalb nach vorn.</p>` : ''}`;
}

const SHOTS_EXTRA = [{ id: 'nacht', title: 'Nachtbild (Nachtruhe)' }, { id: 'urkunde', title: 'Urkunde (Beispiel)' }, { id: 'setup', title: 'Einrichtung (Beispiel)' }];
const extraTitle = (id) => SHOTS_EXTRA.find((x) => x.id === id)?.title;
/** eingeschaltete Seiten in Gerätereihenfolge, dann die übrigen, dann Nachtbild und Einrichtung */
function shotList() {
  const on = st.prefs.pages;
  const ids = [...on, ...st.pages.map((p) => p.id).filter((id) => !on.includes(id))];
  return [...ids.map((id) => ({ id, title: st.pages.find((p) => p.id === id)?.title ?? id })), ...SHOTS_EXTRA];
}
/** Vollbild-Knopf (Fullscreen-API mit Rückfall, js/einkfs.js) */
const fsBtn = (id = '') => `<button type="button" class="btn ghost small ek-fs-btn" data-ek="fs"${id ? ` data-id="${esc(id)}"` : ''} title="Vorschau im Vollbild zeigen, Seite für Seite">${icon('fullscreen', { size: 16 })} Vollbild</button>`;
function openFs(id) {
  const shots = shotList().filter((s) => previews.get(s.id)).map((s) => ({ ...s, src: previews.get(s.id) }));
  if (!shots.length) { toast('Die Vorschau lädt noch – gleich noch einmal versuchen.', 'info'); return; }
  openEinkFullscreen(shots, Math.max(0, shots.findIndex((s) => s.id === id)));
}
function previewHtml() {
  const on = st.prefs.pages;
  const shots = shotList();
  return `<div class="eink-prev">${shots.map((s) => {
    const off = !extraTitle(s.id) && !on.includes(s.id);
    return `<figure${off ? ' class="off"' : ''}>
      <button type="button" class="eink-shot" data-ek="zoom" data-id="${esc(s.id)}" aria-label="Vorschau ${esc(s.title)} vergrößern">
        ${previews.get(s.id) ? `<img src="${previews.get(s.id)}" width="528" height="792" alt="Vorschau: ${esc(s.title)}">` : '<span class="eink-load" role="status">Lade …</span>'}</button>
      <figcaption>${esc(s.title)}${off ? ' <span class="muted">(aus)</span>' : ''}</figcaption></figure>`;
  }).join('')}</div>`;
}

function pagesTabHtml() {
  return `<div class="ek-pagesplit">
    <div class="ek-stack"><section class="eink-card soft"><h3>Seiten und Reihenfolge</h3>
      <p class="muted small">Haken = auf dem Gerät. Mit den Pfeilen die Reihenfolge ändern.</p>
      ${pagesHtml()}
      ${why('Mit den Tasten blätterst du am Gerät vor und zurück (ab Firmware 1.2.0 sofort aus dem Speicher des Geräts); lang drücken lädt alle Seiten neu (ab Firmware 1.3.0: „Weiter“ 3 s halten = Meldung erledigt, „Zurück“ 5 s = Selbsttest). Ab Firmware 1.4.0 blättert ein kurzer Druck auf Seiten mit Unterseiten Eintrag für Eintrag, ein langer wechselt die Seite. „Battle live“ erscheint nur während eines laufenden Battles, „Abend- &amp; Wochenendhandel“ nur außerhalb der Börsenzeit.', 'Tasten am Gerät')}</section>
    ${subsHtml()}${jumpHtml()}${riskHtml()}${prepHtml()}</div>
    <section class="eink-card soft eink-prev-card"><div class="ek-prev-h"><h3>Vorschau <small class="muted">so sieht es auf dem Gerät aus (4 Graustufen)</small></h3>${fsBtn()}</div>${previewHtml()}</section>
  </div>`;
}

// ab Firmware 1.4.0: Unterseiten, Schnellwahl, Tageszeit-Profile, Ereignis-Sprung (PUT /api/eink/prefs {subs, fav, prof, ev})
const pageTitle = (id) => st.pages.find((p) => p.id === id)?.title ?? id;
const pageOpts = (cur, extra = []) => [...extra, ...st.pages.map((p) => [p.id, p.title])].map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
const fwNote = () => `<p class="muted small">Ab Firmware ${esc(st.fw14 ?? '1.4.0')} – das Gerät installiert Updates von selbst über WLAN.</p>`;

function subsHtml() {
  if (!st.subPages || !st.prefs.subs) return '';
  return `<section class="eink-card soft"><h3>Unterseiten</h3>
    <div class="ek-checks">${Object.entries(st.subPages).map(([k, l]) => `<label class="check${st.prefs.pages.includes(k) ? '' : ' muted'}"><input type="checkbox" data-ek-sub="${esc(k)}" ${st.prefs.subs[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
    ${why('Auf diesen Seiten blätterst du mit einem kurzen Druck auf „Weiter“ oder „Zurück“ durch die Einträge – je Wert die Großanzeige, je Meldung eine ganze Seite (höchstens fünf). Nach dem letzten Eintrag geht es zur nächsten Seite; ein langer Druck wechselt gleich die Seite. Die Unterseiten liegen wie die Seiten im Speicher des Geräts und gehen auch ohne WLAN, solange Platz ist. Ab Firmware 1.4.0.', 'So blätterst du')}</section>`;
}

function jumpHtml() {
  const pr = st.prefs;
  if (!pr.prof || !st.profWindows) return '';
  const p = pr.prof;
  const now = st.profWindow ? st.profWindows[st.profWindow] : null;
  return `<section class="eink-card soft"><h3>Schnellwahl und Sprünge</h3>
    <div class="ek-opt"><label class="ek-field">Lieblingsseite <select id="ekFav">${pageOpts(pr.fav, [['auto', 'Seite 1']])}</select></label>
      ${why('Einschaltknopf zweimal kurz hintereinander drücken (binnen 0,6 Sekunden) – auch aus dem Tiefschlaf – springt auf diese Seite. Der einfache Druck wartet deshalb 0,6 Sekunden, ob ein zweiter kommt.', 'Schnellwahl')}</div>
    <div class="ek-opt"><label class="check"><input type="checkbox" id="ekProfOn" ${p.on ? 'checked' : ''}> Tageszeit-Profile</label>
      ${p.on ? `<div class="ek-form ek-prof">${Object.entries(st.profWindows).map(([k, l]) => `<label class="ek-field">${esc(l)} <select data-ek-prof="${esc(k)}">${pageOpts(p[k], k === 'weekend' ? [['auto', 'Wochenend- bzw. Abendhandel']] : [])}</select></label>`).join('')}
        <span class="ek-field">nur zwischen <span class="ek-pair"><select data-ek-prof="from" aria-label="Profile ab">${Array.from({ length: 13 }, (_, h) => `<option value="${h}" ${h === p.from ? 'selected' : ''}>${h}:00</option>`).join('')}</select> und
          <select data-ek-prof="to" aria-label="Profile bis">${Array.from({ length: 11 }, (_, i) => i + 14).map((h) => `<option value="${h}" ${h === p.to ? 'selected' : ''}>${h}:00</option>`).join('')}</select></span></span></div>
        ${now ? `<p class="small muted">Jetzt: ${esc(now)} – ${esc(pageTitle(p[st.profWindow] === 'auto' ? 'abendhandel' : p[st.profWindow]))}</p>` : ''}` : ''}
      ${why('Das Gerät wechselt von selbst auf die Seite des Zeitfensters, sobald ein neues Fenster beginnt – einmal je Fenster, nur beim planmäßigen Abruf und nur, wenn du 5 Minuten keine Taste gedrückt hast. Ohne Tastendruck kehrt es danach auch dorthin zurück statt zu Seite 1 („Seite halten“ im Reiter „Anzeige &amp; Takt“).', 'Tageszeit-Profile')}</div>
    <div class="ek-opt"><label class="check"><input type="checkbox" id="ekEv" ${pr.ev ? 'checked' : ''}> Bei wichtigen Ereignissen springen</label>
      ${why('Bei einem laufenden Battle, einem eiligen Kursalarm, einer ausgeführten Order oder einer neuen wichtigen Meldung springt das Gerät beim nächsten planmäßigen Abruf einmal auf die passende Seite – nicht, wenn du gerade blätterst (2 Minuten ohne Taste).', 'Ereignis-Sprung')}</div>
    ${fwNote()}</section>`;
}

/** Seite „Orders & Risiko“: Schwellen für den Ereignis-Sprung (PUT /api/eink/risk) */
function riskHtml() {
  if (!st.risk || !st.riskChoices) return '';
  const r = st.risk, c = st.riskChoices;
  const opts = (list, cur, unit) => list.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(`${String(v).replace('.', ',')} ${unit}`)}</option>`).join('');
  return `<section class="eink-card soft"><h3>Orders &amp; Risiko</h3>
    <div class="ek-opt"><label class="ek-field">Turbo nahe am Knock-out unter <select id="ekRiskKo">${opts(c.ko, r.ko, '%')}</select></label>
      <label class="ek-field">Margin-Auslastung ab <select id="ekRiskMargin">${opts(c.margin, r.margin, '%')}</select></label>
      ${why('Ist die Seite „Orders &amp; Risiko“ eingeschaltet, springt das Gerät beim nächsten planmäßigen Abruf einmal dorthin, wenn ein Turbo näher als diese Schwelle an seiner Knock-out-Schwelle steht oder deine Margin so weit ausgelastet ist – je Turbo bzw. Margin höchstens einmal am Tag, nur mit eingeschaltetem Ereignis-Sprung. „Berichtssaison“ erscheint nur in der Woche der Quartalszahlen, „Kampagne &amp; HV live“ nur, solange deine Kampagne oder ein Bieterkampf um einen deiner Werte läuft.', 'Risiko-Sprung')}</div></section>`;
}

/** Seite „Order freigeben“: vorbereitete Order und wie lange sie gilt (PUT/DELETE /api/eink/prep) */
function prepHtml() {
  if (!st.prepTtls) return '';
  const x = st.prep;
  const ttl = (m) => (m >= 60 ? `${m / 60} Std.` : `${m} Min.`);
  const desc = x ? `${x.side === 'buy' ? 'Kauf' : 'Verkauf'} ${int(x.qty)} × ${esc(x.sym)} · ${x.type === 'limit' ? `Limit ${esc(String(x.price).replace('.', ','))} €` : 'Market'} · gilt bis ${new Date(x.until).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr` : '';
  return `<section class="eink-card soft"><h3>Order freigeben</h3>
    ${x ? `<p class="small">Vorbereitet: <b>${desc}</b></p><div class="eink-row"><button type="button" class="btn ghost small" data-ek="prepDrop">Verwerfen</button></div>` : '<p class="muted small">Keine vorbereitete Order. Im Orderformular „Am Infomonitor freigeben …“ wählen.</p>'}
    <div class="ek-opt"><label class="ek-field">Vorbereitete Order gilt <select id="ekPrepTtl">${st.prepTtls.map((m) => `<option value="${m}" ${m === st.prepTtl ? 'selected' : ''}>${ttl(m)}</option>`).join('')}</select></label>
      ${why(`Am Gerät lässt sich nur eine im Spiel vorbereitete Order senden: auf der Seite „Order freigeben“ zweimal „Weiter“ 1 s (der zweite Druck binnen 2 Minuten). Neue Orders lassen sich am Gerät nicht eingeben. Beim Senden prüft die Börse wie bei jeder Order; hat sich der Kurs seit der Vorbereitung um mehr als ${int(st.prepBand ?? 5)} % bewegt oder liegt das Limit weiter vom Kurs weg, lehnt der Server ab. Jede Freigabe steht im Protokoll und kommt als Benachrichtigung.`, 'Wie funktioniert das?')}</div></section>`;
}
async function savePrep(method, body) {
  try {
    Object.assign(st, await api('/api/eink/prep', { method, body }));
    render();
    loadPreviews();
  } catch (e) { toast(e.message, 'err'); render(); }
}

async function saveRisk(body) {
  try {
    Object.assign(st, await api('/api/eink/risk', { method: 'PUT', body }));
    render();
    queuePreviews();
  } catch (e) { toast(e.message, 'err'); render(); }
}

// ---------------------------------------------------------------- Anzeige & Takt
const MODE_HELP = {
  boerse: 'Handelszeit alle 5 Minuten, abends alle 30 Minuten, nachts, am Wochenende und an Feiertagen stündlich – pünktlich zur Vorbörse. Hat sich nichts Wesentliches geändert, bleibt das Bild stehen (spart Strom); „Stand“ ist dann die Zeit der letzten Änderung.',
  akku: 'Handelszeit alle 15 Minuten, abends stündlich, nachts gar nicht (bis zur Vorbörse), am Wochenende und an Feiertagen um 8, 13 und 18 Uhr. Eilige Meldungen (Order, Margin, Kursalarm) holt es im Handel trotzdem nach spätestens 5 Minuten.',
  m15: 'Fest alle 15 Minuten, rund um die Uhr (außer in der Nachtruhe). Das Bild wird jedes Mal neu gezeichnet und zeigt die Uhrzeit des Abrufs.',
  h1: 'Fest einmal pro Stunde (außer in der Nachtruhe). Das Bild wird jedes Mal neu gezeichnet und zeigt die Uhrzeit des Abrufs.',
};
const hours = (sel) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h}:00</option>`).join('');

function modeHtml() {
  return `<section class="eink-card soft"><h3><label for="ekMode">Aktualisierung</label></h3>
    <select id="ekMode">${Object.entries(st.modes).map(([k, v]) => `<option value="${esc(k)}" ${st.prefs.mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
    <p class="muted small" id="ekModeHelp">${esc(MODE_HELP[st.prefs.mode] ?? '')}</p></section>`;
}

function nightHtml() {
  const k = nightOwn && st.prefs.night ? 'eigene' : st.prefs.nightKey ?? '22-7';
  const n = st.prefs.night ?? { from: 22, to: 7 };
  return `<section class="eink-card soft"><h3><label for="ekNight">Nachtruhe</label></h3>
    <select id="ekNight">${Object.entries(st.nights).map(([v, l]) => `<option value="${esc(v)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    ${k === 'eigene' ? `<div class="eink-row eink-night-own"><label class="small">von <select id="ekNightFrom" aria-label="Nachtruhe ab">${hours(n.from)}</select></label>
      <label class="small">bis <select id="ekNightTo" aria-label="Nachtruhe bis">${hours(n.to)}</select></label></div>` : ''}
    <p class="muted small">In der Nachtruhe holt das Gerät kein Bild und zeigt das <b>Nachtbild</b>.</p>
    ${why('Vor der Nachtruhe zeigt das Gerät das Nachtbild (Tagesfazit oder Morgen-Briefing mit „Nachtruhe bis …“, Auswahl unter „Anzeige“) und schläft bis zum Ende – höchstens bis zur Vorbörse. Der Einschaltknopf weckt es trotzdem jederzeit und zeigt deine Seite.')}</section>`;
}

function homeHtml() {
  if (!st.homes) return '';
  return `<section class="eink-card soft"><h3><label for="ekHome">Seite halten</label></h3>
    <select id="ekHome">${Object.entries(st.homes).map(([k, v]) => `<option value="${esc(k)}" ${st.prefs.home === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
    <p class="muted small">Ohne Tastendruck springt das Gerät nach dieser Zeit zurück zu Seite 1 – oder bleibt auf der gewählten Seite.</p>
    ${why('Das Gerät blättert nie von selbst (außer in der Diashow am Netzteil). Ab Firmware 1.1.2.')}</section>`;
}

/** Anzeige: QR-Codes, Großanzeige, Kursbilder, Nachtbild, Urkunde (PUT /api/eink/view) */
function viewHtml() {
  if (!st.view) return '';
  const v = st.view;
  const big = [`<option value="depot" ${v.big === 'depot' ? 'selected' : ''}>Depotwert</option>`,
    ...(st.viewChoices ?? []).map((c) => `<option value="${esc(c.sym)}" ${v.big === c.sym ? 'selected' : ''}>${esc(c.sym)} – ${esc(c.name)}${c.held ? ' (Depot)' : ''}</option>`)];
  const card = [`<option value="auto" ${(v.card ?? 'auto') === 'auto' ? 'selected' : ''}>Reihum Depot und Merkliste</option>`,
    ...(st.viewChoices ?? []).map((c) => `<option value="${esc(c.sym)}" ${v.card === c.sym ? 'selected' : ''}>${esc(c.sym)} – ${esc(c.name)}${c.held ? ' (Depot)' : ''}</option>`)];
  const opts = (o, cur) => Object.entries(o ?? {}).map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<section class="eink-card soft"><h3>Anzeige</h3>
    ${st.fonts ? `<div class="ek-opt"><label class="ek-field">Schriftgröße <select id="ekFont">${opts(st.fonts, v.font ?? 'normal')}</select></label>
      ${why('Normal: kleinste Schrift 17 Pixel. Groß und Sehr groß zeigen größere Zahlen und weniger Zeilen je Seite und lassen Nebenspalten weg (Einstand, Anteil, Firmennamen). Was nicht mehr passt, steht auf Folgeseiten (Weiter-Taste).')}</div>` : ''}
    ${st.lands ? `<div class="ek-opt"><label class="ek-field">Querformat <select id="ekLand">${opts(st.lands, v.land ?? 'aus')}</select></label>
      ${why('Für ein quer aufgestelltes Gerät: Depot im Detail, Kurse, Termine und Merkliste werden quer gezeichnet, mit mehr Spalten nebeneinander. „Tasten links“ heißt: Die Tasten des Geräts liegen links. Alle anderen Seiten bleiben im Hochformat.')}</div>` : ''}
    <div class="ek-opt"><label class="check"><input type="checkbox" id="ekSkip" ${v.skip !== false ? 'checked' : ''}> Leere Seiten überspringen</label>
      ${why('Seiten ohne Inhalt (etwa Merkliste ohne Werte, Orders ohne offene Aufträge, keine laufende Abstimmung) werden ausgelassen, bis wieder etwas darauf steht.')}</div>
    <div class="ek-opt"><label class="check"><input type="checkbox" id="ekQr" ${v.qr ? 'checked' : ''}> QR-Codes anzeigen</label>
      ${why('Kleiner QR-Code unten rechts auf jeder Seite: Mit dem Handy scannen öffnet den passenden Bereich im Spiel (etwa Depot, Handel, Meine Firma oder Battles).')}</div>
    <div class="ek-opt"><label class="ek-field">Großanzeige zeigt <select id="ekBig">${big.join('')}</select></label>
      ${why('Ein Wert riesig, gut lesbar aus der Entfernung: dein Depotwert oder ein Wert aus Depot und Merkliste. Die Seite „Großanzeige“ im Reiter „Seiten“ zuschalten.')}</div>
    <div class="ek-opt"><label class="ek-field">Firmen-Steckbrief zeigt <select id="ekCard">${card.join('')}</select></label>
      ${why('Phase, Strategie, Vorstand mit Note und Glaubwürdigkeit, Umbau, Aktivist, Prognose und Termine einer Computerfirma. „Reihum“ zeigt Depot und Merkliste nacheinander (Taste kurz drücken). Die Seite „Firmen-Steckbrief“ im Reiter „Seiten“ zuschalten.')}</div>
    <div class="ek-opt"><label class="ek-field">Kursbilder (Seite „Kurse“) <select id="ekRange">${Object.entries(st.ranges ?? {}).map(([k, l]) => `<option value="${esc(k)}" ${v.range === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="ekFill" ${v.fill ? 'checked' : ''}> Flächen in Kursbildern und Depotlinien hinterlegen (Raster, bei Graustufen hellgrau)</label></div>
    ${st.nightImages ? `<div class="ek-opt"><label class="ek-field">Nachtbild <select id="ekNightImg">${Object.entries(st.nightImages).map(([k, l]) => `<option value="${esc(k)}" ${(v.night ?? 'fazit') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${why('Steht die ganze Nacht auf dem Gerät und wird nur einmal zu Beginn der Nachtruhe gezeichnet. Tagesfazit: Depotwert, Tagesergebnis, ein Satz zum Tag und die Depotlinie der Woche. Morgen-Briefing: Termine und Lage für den nächsten Handelstag.')}</div>` : ''}
    <div class="ek-opt"><label class="check"><input type="checkbox" id="ekAward" ${v.award !== false ? 'checked' : ''}> Urkunde bei Stufenaufstieg und Saisonende</label>
      ${why('Einmal beim nächsten Abruf statt der Seite: Rahmen, dein Name, die neue Stufe oder dein Saisonplatz und das Datum. Danach geht es normal weiter.')}</div>
  </section>`;
}

function batteryTipsHtml() {
  return `<section class="eink-card soft"><h3>So hält der Akku lange</h3>
    <p class="small"><b>„Akku schonen“</b> und die <b>Nachtruhe</b> wählen – jedes Aufwachen mit WLAN kostet am meisten Strom.</p>
    <details class="ek-why"><summary><span class="ek-q" aria-hidden="true">?</span> Mehr Tipps und Laufzeiten</summary>
    <ul class="muted small eink-tips">
      <li>Unveränderte oder kaum veränderte Seiten (Kurse unter 0,1 %) werden nicht neu gezeichnet, höchstens alle 30 Minuten im Handel.</li>
      <li>Nach einem automatischen Bild bleibt das Gerät nur 3 Sekunden wach, nach einem Tastendruck 30 Sekunden; das WLAN ist schon beim Zeichnen aus.</li>
      <li>Blättern kostet kaum Strom: Das Gerät holt bei jeder Aktualisierung alle eingeschalteten Seiten auf Vorrat (unveränderte nur als kurze Rückfrage) und zeichnet beim Tastendruck ohne WLAN. Wenige Seiten sparen trotzdem etwas.</li>
      <li>Starkes WLAN in der Nähe hilft: Bei schwachem Signal dauert jede Verbindung länger.</li>
      <li><b>Grobe Schätzung</b> mit vollem Akku (ab Firmware 1.2.0, mit Nachtruhe): „Nach Börsenzeit“ etwa 4–6 Wochen, „Akku schonen“ etwa 2–4 Monate – je nach Akku, WLAN und wie oft du blätterst. Die Prognose bei deinem Gerät misst den echten Verbrauch und steht nach ein paar Tagen da.</li>
    </ul></details></section>`;
}

function displayTabHtml() {
  return `<div class="ek-cols">${modeHtml()}${st.nights ? nightHtml() : ''}${homeHtml()}${viewHtml()}${batteryTipsHtml()}</div>`;
}

// ---------------------------------------------------------------- Gerät, Diagnose
function deviceTabHtml() {
  if (!st.devices.length) return noDevHtml();
  const d = curDev();
  const u = d.update && UPD[d.update.state];
  const s = devSetupHtml(d);
  return `${devPickHtml()}<div class="ek-cols">
    <div class="ek-stack ek-span2">${s.main}</div>
    <div class="ek-stack">${d.orient ? `<section class="eink-card soft"><h3>Ausrichtung</h3>
      <div class="ek-checks">${ORIENT.map(([k, l]) => `<label class="check"><input type="checkbox" data-ek-orient="${k}" data-id="${esc(d.id)}" ${d.orient[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      ${why('Steht das Bild falsch herum, gespiegelt oder mit hellem Text auf dunklem Grund, hier umstellen – das Gerät übernimmt es beim nächsten Abruf (lang drücken = sofort). Ab Firmware 1.1.0.')}</section>` : ''}
    <section class="eink-card soft"><h3>Firmware</h3>
      <p class="small">${d.fw ? `Version <span class="num">${esc(d.fw)}</span>${u ? ` – ${u[1](d.update)}` : ''}` : 'Version noch nicht gemeldet.'}</p>
      <p class="muted small">Updates kommen von selbst über WLAN. Neu aufspielen per USB im Reiter <button type="button" class="link-btn" data-ek-tab="einrichtung">Einrichtung</button>.</p>
      ${updWindowHtml(d, st.updModes)}</section>
    ${wifiHtml(d)}${s.side}</div>
  </div>`;
}

function diagTabHtml() {
  if (!st.devices.length) return noDevHtml();
  return `${devPickHtml()}<div class="ek-cols">${devDiagHtml(curDev())}</div>`;
}

// ---------------------------------------------------------------- Einrichtung
function setupTabHtml() {
  return `<div class="ek-cols ek-setup">
    <section class="eink-card" id="ekFlash">${flashHtml()}</section>
    <section class="eink-card"><h3><span class="ek-step">2</span> WLAN einrichten</h3>
      <p class="muted small">Nach dem Neustart öffnet das Gerät das WLAN <b>„WiBoSim-Monitor“</b>. Mit dem Handy verbinden, dein WLAN (nur 2,4 GHz) wählen und – falls nicht vorbelegt – diese Adresse eintragen:</p>
      <p class="ek-addr"><code>${esc(location.origin)}</code></p>
      ${why('Die Einrichtungsseite erscheint von selbst (sonst <b>http://192.168.4.1</b> öffnen). Du kannst bis zu fünf WLANs speichern (z. B. Zuhause und Büro); das Gerät nimmt automatisch ein verfügbares. Ist an einem neuen Ort keines erreichbar, öffnet es das Einrichtungs-WLAN für einige Minuten von selbst (Passwort steht auf dem Display); von Hand: beim Start „Zurück“ 3 Sekunden halten.', 'Mehrere WLANs, neuer Ort')}</section>
    <section class="eink-card"><h3><span class="ek-step">3</span> Gerät koppeln</h3>
      <p class="muted small">Das Display zeigt einen sechsstelligen Code. Er gilt 10 Minuten.</p>
      <form class="eink-row" id="ekPair"><label class="sr" for="ekCode">Code vom Display</label>
        <input id="ekCode" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000 000" pattern="[0-9 ]{6,7}">
        <button type="submit" class="btn">${icon('link', { size: 16 })} Koppeln</button></form>
      <p class="err-line" id="ekErr" role="alert"></p>
      <p class="muted small">${int(st.devices.length)} von ${int(st.max)} Geräten gekoppelt.${st.devices.length ? ' Abmelden in der <button type="button" class="link-btn" data-ek-tab="uebersicht">Übersicht</button>.' : ''}</p></section>
    <section class="eink-card soft ek-wide ek-help"><div><h3>Hilfe</h3>
      <p class="muted small">Schritt für Schritt mit Bildern, Tasten am Gerät und Fehlersuche.</p></div>
      <div class="eink-row"><button type="button" class="btn ghost small" data-ek="help">${icon('doc', { size: 14 })} Handbuch: Infomonitor</button></div></section>
  </div>`;
}

const PANELS = { uebersicht: overviewHtml, seiten: pagesTabHtml, anzeige: displayTabHtml, geraet: deviceTabHtml, diagnose: diagTabHtml, einrichtung: setupTabHtml };
function bodyHtml() {
  if (!st) return '<p class="muted">Lade …</p>';
  const t = curTab();
  return `${tabsHtml()}<div class="ek-panel" id="ekPanel" role="tabpanel" aria-labelledby="ekTab-${t}" tabindex="-1">${PANELS[t]()}</div>`;
}

function render() { const b = root && $('#ekBody', root); if (b) b.innerHTML = bodyHtml(); }

async function toDataUrl(res) {
  const blob = await res.blob();
  return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
}
/** Vorschauen gebündelt nachladen: schnelle Klickfolgen (Haken, Reihenfolge) lösen nur einen Abruf aus.
 *  onlyMissing: nur Seiten ohne Vorschau holen (Auswahl/Reihenfolge ändert das Seitenbild nicht). */
let prevTimer = null, prevAll = false;
function queuePreviews(onlyMissing = false) {
  if (!onlyMissing) prevAll = true;
  clearTimeout(prevTimer);
  prevTimer = setTimeout(() => {
    const all = [...st.pages.map((p) => p.id), ...SHOTS_EXTRA.map((x) => x.id)];
    const ids = prevAll ? all : all.filter((id) => !previews.has(id));
    prevAll = false;
    if (ids.length) loadPreviews(ids);
  }, 700);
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
    queuePreviews();
  } catch (e) { toast(e.message, 'err'); render(); }
}

async function savePrefs(pages, mode, home, night, more = {}) {
  try {
    st.prefs = await api('/api/eink/prefs', { method: 'PUT', body: { pages, mode, home, night, ...more } });
    render();
    queuePreviews(true);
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
  const m = openModal(`<h2>${esc(t)}</h2><div class="eink-zoom"><img src="${src}" width="528" height="792" alt="Vorschau: ${esc(t)}"></div>
    <div class="ek-zoom-f"><p class="muted small">Originalgröße des Displays: 528 × 792 Pixel, 4 Graustufen.</p>${fsBtn(id)}</div>`, { label: `Vorschau ${t}`, cls: 'modal-eink-zoom' });
  m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-ek="fs"]'); if (b) openFs(b.dataset.id); });
}

/** Reiter wechseln; focus = Fokus auf den Reiter (Tastatur) bzw. an den Anfang des Inhalts */
function showTab(t, { focusTab = false } = {}) {
  if (!PANELS[t]) return;
  tab = t;
  render();
  if (focusTab) $(`#ekTab-${t}`, root)?.focus();
  else $('.ek-tabs', root)?.scrollIntoView({ block: 'nearest' });
}

function onTabKey(e) {
  const b = e.target.closest('[role="tab"][data-ek-tab]');
  if (!b || !root?.contains(b)) return;
  const ids = TABS.map(([id]) => id);
  const i = ids.indexOf(b.dataset.ekTab);
  const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : null;
  if (j === null) return;
  e.preventDefault();
  showTab(ids[(j + ids.length) % ids.length], { focusTab: true });
}

async function onClick(e) {
  const tb = e.target.closest('[data-ek-tab]');
  if (tb && root?.contains(tb)) { showTab(tb.dataset.ekTab, { focusTab: tb.getAttribute('role') === 'tab' }); return; }
  const b = e.target.closest('[data-ek]');
  if (!b || !root?.contains(b)) return;
  const k = b.dataset.ek, id = b.dataset.id;
  if (k === 'dev') { devSel = id; render(); $(`[data-ek="dev"][data-id="${CSS.escape(id)}"]`, root)?.focus(); return; }
  if (k === 'goto') { devSel = id; showTab(b.dataset.tab); return; }
  if (k === 'flash') { b.disabled = true; await flash(); b.disabled = false; return; }
  if (k === 'log') { await deviceLog(); return; }
  if (k === 'logcopy') { const t = $('.eink-log', root)?.textContent ?? ''; try { await navigator.clipboard.writeText(t); toast('Gerätemeldungen kopiert', 'ok'); } catch { toast('Kopieren nicht möglich – Text markieren und kopieren', 'err'); } return; }
  if (k === 'zoom') { zoom(id); return; }
  if (k === 'fs') { openFs(id); return; }
  if (k === 'help') { closeAllModals(); openBook('infomonitor'); return; }
  if (k === 'prepDrop') { await savePrep('DELETE'); return; }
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
  tab = code ? 'einrichtung' : null;
  devSel = null;
  const m = openModal(`<div class="eink-head">${art('eink', { cls: 'eink-art' })}<div>
      <p class="muted small eink-crumb">Einstellungen › Infomonitor</p>
      <h2>E-Ink-Infomonitor</h2>
      <p class="muted small">Dein Xteink X3 zeigt Markt, Meldungen, Firma, Merkliste, Briefings, Kursbilder und mehr – ohne dass das Spiel offen ist. Das Gerät kann nur lesen, nie handeln.</p></div></div>
    <div id="ekBody"><p class="muted">Lade …</p></div>`, { label: 'Infomonitor', cls: 'modal-eink', wide: true, onClose: () => { root = null; } });
  root = m.el;
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onTabKey);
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
    // ab Firmware 1.4.0: Unterseiten, Lieblingsseite, Tageszeit-Profile, Ereignis-Sprung
    const sb = e.target.closest('[data-ek-sub]');
    if (sb) { savePrefs(undefined, undefined, undefined, undefined, { subs: { [sb.dataset.ekSub]: sb.checked } }); return; }
    if (e.target.id === 'ekFav') { savePrefs(undefined, undefined, undefined, undefined, { fav: e.target.value }); return; }
    if (e.target.id === 'ekNoteAuto') { savePrefs(undefined, undefined, undefined, undefined, { noteAuto: e.target.checked }); return; }
    if (e.target.id === 'ekEv') { savePrefs(undefined, undefined, undefined, undefined, { ev: e.target.checked }); return; }
    if (e.target.id === 'ekPrepTtl') { savePrep('PUT', { ttl: Number(e.target.value) }); return; }
    if (e.target.id === 'ekRiskKo' || e.target.id === 'ekRiskMargin') { saveRisk({ [e.target.id === 'ekRiskKo' ? 'ko' : 'margin']: Number(e.target.value) }); return; }
    if (e.target.id === 'ekProfOn') { savePrefs(undefined, undefined, undefined, undefined, { prof: { on: e.target.checked } }); return; }
    const pf = e.target.closest('[data-ek-prof]');
    if (pf) {
      const k = pf.dataset.ekProf;
      savePrefs(undefined, undefined, undefined, undefined, { prof: { [k]: k === 'from' || k === 'to' ? Number(pf.value) : pf.value } });
      return;
    }
    if (onDevOptChange(e, load)) return;
    if (e.target.id === 'ekQr') { saveView({ qr: e.target.checked }); return; }
    if (e.target.id === 'ekFill') { saveView({ fill: e.target.checked }); return; }
    if (e.target.id === 'ekBig') { saveView({ big: e.target.value }); return; }
    if (e.target.id === 'ekCard') { saveView({ card: e.target.value }); return; }
    if (e.target.id === 'ekRange') { saveView({ range: e.target.value }); return; }
    if (e.target.id === 'ekNightImg') { saveView({ night: e.target.value }); return; }
    if (e.target.id === 'ekAward') { saveView({ award: e.target.checked }); return; }
    if (e.target.id === 'ekFont') { saveView({ font: e.target.value }); return; }
    if (e.target.id === 'ekLand') { saveView({ land: e.target.value }); return; }
    if (e.target.id === 'ekSkip') { saveView({ skip: e.target.checked }); return; }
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
    if (pg.checked && st.maxOn && on.length >= st.maxOn) { pg.checked = false; toast(`Höchstens ${st.maxOn} Seiten gleichzeitig – erst eine andere Seite ausschalten.`, 'warn'); return; }
    if (pg.checked) on.push(id);
    if (!on.length) { pg.checked = true; toast('Mindestens eine Seite muss eingeschaltet bleiben.', 'warn'); return; }
    savePrefs(on);
  });
  root.addEventListener('submit', async (e) => {
    if (e.target.closest('.ek-wifi-add')) { onDevSubmit(e, load); return; }   // ruft preventDefault sofort auf
    if (e.target.id !== 'ekPair') return;
    e.preventDefault();
    const inp = $('#ekCode', root), err = $('#ekErr', root);
    err.textContent = '';
    try {
      const d = await api('/api/eink/pair', { method: 'POST', body: { code: inp.value.replace(/\D/g, '') } });
      toast(`Gekoppelt: ${d.name}. Das Gerät lädt gleich die erste Seite.`, 'ok', { title: 'Infomonitor' });
      inp.value = '';
      tab = 'uebersicht';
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
