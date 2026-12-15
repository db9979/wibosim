// Einstellungen › Infomonitor, Reiter „Gerät“ und „Diagnose“ (je Gerät, ab Firmware 1.3.0).
// Gerät: Geräte-Einstellungen (PATCH /api/eink/devices/:id {opt}: Teilaktualisierung (Test), volles Bild alle N Bilder,
// Diashow am Netzteil, Akku-Warnung, Graustufen erlauben), Tasten einmessen (ab 1.3.1: Anforderung, Zuordnung je Taste,
// Zurücksetzen), Tastengrenzen von Hand (Fern-Schwellen). Diagnose: Kennwerte bei jedem Abruf, Update-Verlauf mit
// „Update erneut versuchen“, Tabelle „Tastendrücke (roh)“, Wirkung der Tastendrücke (ab 1.3.2), Selbsttest-Berichte,
// Ereignisse. Ab 1.4.0: Testmuster der Teilaktualisierung, volles Bild nach Minuten, Update-Fenster, WLANs aus dem Spiel
// (Passwort nur im Formular und in der einen Anfrage), Teilbilder in den Kennwerten. Server: eink/devices.js, eink/keys.js. Tabellen werden auf dem Handy zu Karten (Klasse ek-tbl, data-l).
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, int, ago } from './util.js';
import { akkuHtml } from './infomonitorakku.js';

const SLIDE = [1, 2, 5, 10, 15, 30];
const LOWBATT = [0, 10, 15, 20, 25, 30];
const FULL = [2, 5, 10, 20, 50];
const FULL_MIN = [10, 30, 60, 120];
const FAST_EVERY = [3, 6, 10, 15];   // wie FAST_STEPS in eink/devices.js
const SPI = { auto: 'automatisch (20 MHz, Rückfall auf 10 MHz)', sicher: 'sicher (immer 10 MHz)' };
const WIFI_STATE = { wartet: 'wartet auf das Gerät', abgeholt: 'beim Gerät – wird beim nächsten Aufwachen geprüft', 'übernommen': 'übernommen', fehler: 'nicht übernommen', abgelaufen: 'abgelaufen', 'zurückgenommen': 'zurückgenommen', ersetzt: 'ersetzt', verworfen: 'verworfen' };
const WIFI_OP = { add: 'Hinzufügen', del: 'Entfernen', prio: 'Priorität' };
const KEY = { N: 'Weiter', P: 'Zurück', R: 'Neu laden', E: 'Einschaltknopf', '-': 'keine' };
const EVENT = { testmuster: 'Testmuster gezeichnet', 'update-erzwungen': 'Update von der Spielleitung erzwungen', 'update-normal': 'Update-Fenster gilt wieder', 'wlan-fehler': 'Neues WLAN nicht übernommen', akku: 'Akku-Warnung', update: 'Update installiert', 'update-fehlgeschlagen': 'Update fehlgeschlagen', rueckfall: 'Rückfall auf die vorige Firmware', 'update-erneut': 'Update erneut freigegeben', tasten: 'Tasten eingemessen', 'tasten-abbruch': 'Einmessen ohne Ergebnis', 'tasten-angefordert': 'Einmessen angefordert', 'tasten-zurueck': 'Einmessung zurückgesetzt', 'tasten-fern': 'Tastengrenzen von Hand gesetzt',
  spi: 'SPI-Takt auf 10 MHz zurückgefallen', 'update-fehler': 'Update fehlgeschlagen', 'update-verschoben': 'Update verschoben', 'weckt-nicht': 'Wacht am Akku nicht von selbst auf' };

const opts = (list, cur, fmt) => list.map((v) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(fmt(v))}</option>`).join('');
const n0 = (x) => (Number.isFinite(x) ? int(x) : '–');
const volt = (mv) => (Number.isFinite(mv) && mv > 0 ? `${(mv / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} V` : '–');
const temp = (tc) => (Number.isFinite(tc) && tc > -2730 ? `${(tc / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 })} °C` : '–');
const kb = (b) => (Number.isFinite(b) ? `${int(b / 1024)} KB` : '–');

/** Erklärtext zum Aufklappen („?“-Detail) statt langer Absätze */
export const why = (html, label = 'Erklärung') => `<details class="ek-why"><summary><span class="ek-q" aria-hidden="true">?</span> ${esc(label)}</summary><div class="muted small">${html}</div></details>`;
/** Kennwerte als dl.kv-row */
const kvRow = (pairs) => `<dl class="kv-row ek-kv">${pairs.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
/** kurzes Schild für eine Taste: „T5 Weiter“ */
const keyTag = (k) => {
  const nr = Number.isFinite(k.ix) && k.ix >= 0 ? `T${int(k.ix + 1)} ` : '';
  return `<span class="badge-s ek-key ek-key-${k.k === '-' ? 'none' : esc(k.k)}">${nr}${esc(KEY[k.k] ?? k.k)}</span>`;
};

/** ab Firmware 1.7.0: schnelles Blättern und SPI-Takt (Reiter „Gerät“) */
function fastHtml(d) {
  const o = d.opt;
  if (!d.fw17 || o.fast === undefined) return '';
  const id = esc(d.id);
  const spi = d.spi ? `${int(d.spi.mhz)} MHz${d.spi.text ? ` (${esc(d.spi.text)})` : ''}` : 'noch nicht gemeldet';
  return `<div class="ek-opt"><label class="check"><input type="checkbox" data-ek-opt="fast" data-id="${id}" ${o.fast ? 'checked' : ''}> Schnelles Blättern</label>
      <label class="ek-field">volles Bild nach <select data-ek-opt="fastEvery" data-id="${id}" aria-label="Volles Bild nach so vielen schnellen Seitenwechseln">${opts(FAST_EVERY, o.fastEvery, (v) => `${v} Seitenwechseln`)}</select></label>
      <label class="check"><input type="checkbox" data-ek-opt="fastSwap" data-id="${id}" ${o.fastSwap ? 'checked' : ''}> Schnelle Wellenform umgekehrt</label>
      ${why('Beim Blättern per Taste zeichnet das Gerät die neue Seite mit einer kurzen Wellenform ohne Schwarz-Weiß-Flackern (etwa ein Drittel der Zeit). Dabei bleibt ein leichter Schatten der vorigen Seite; nach der gewählten Zahl schneller Seitenwechsel, wenn sich zu viel geändert hat und vor Graustufen kommt deshalb ein volles Bild. Sind die Farben beim schnellen Blättern vertauscht (weiße Schrift auf Schwarz), „umgekehrt“ einschalten. Ab Firmware 1.7.0.')}</div>
    <div class="ek-opt"><label class="ek-field">SPI-Takt <select data-ek-opt="spi" data-str="1" data-id="${id}" aria-label="SPI-Takt des Displays">${Object.entries(SPI).map(([k, l]) => `<option value="${k}" ${o.spi === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <span class="muted small">Gerät meldet: ${spi}</span>
      ${why('Mit 20 MHz gehen die Bilddaten etwa doppelt so schnell zum Display. Meldet sich das Display nicht oder braucht es zu lange, fällt das Gerät von selbst auf 10 MHz zurück und bleibt dabei. „Sicher“ und danach wieder „automatisch“ wählen, um 20 MHz erneut zu versuchen. Ab Firmware 1.7.0.')}</div>`;
}

/** Geräte-Einstellungen (Reiter „Gerät“) */
function devOptsHtml(d) {
  const o = d.opt;
  if (!o) return '';
  const id = esc(d.id);
  return `<section class="eink-card soft"><h3>Geräte-Einstellungen</h3>
    <div class="ek-opt"><label class="check"><input type="checkbox" data-ek-opt="partial" data-id="${id}" ${o.partial ? 'checked' : ''}> Teilaktualisierung${d.fw16 ? '' : ' (Test)'}</label>
      <label class="ek-field">volles Bild alle <select data-ek-opt="fullEvery" data-id="${id}" aria-label="Volles Bild alle">${opts(FULL, o.fullEvery, (v) => `${v} Bilder`)}</select></label>
      ${d.fw14 && Number.isFinite(o.fullMin) ? `<label class="ek-field">oder spätestens nach <select data-ek-opt="fullMin" data-id="${id}" aria-label="Volles Bild spätestens nach">${opts(FULL_MIN, o.fullMin, (v) => (v < 60 ? `${v} Minuten` : `${v / 60} ${v === 60 ? 'Stunde' : 'Stunden'}`))}</select></label>` : ''}
      ${d.fw16 ? why('Ab Firmware 1.6.0 ab Werk an: Das Gerät zeichnet nur die geänderten Bereiche neu (weniger Flackern, weniger Strom) und hält Uhrzeit und Countdown ohne WLAN aktuell. Ein volles Bild kommt weiter nach der gewählten Zahl von Bildern bzw. Minuten, nach der Nachtruhe und bei Kälte (unter 10 °C nur volle Bilder). Sieht das Bild fleckig aus, hier ausschalten – das bleibt dann so.') : ''}
      ${d.fw16 ? '' : why('Zeichnet nur die geänderten Bereiche neu (weniger Flackern). Am X3 noch nicht erprobt – sieht das Bild danach fleckig oder unvollständig aus, wieder ausschalten. Nach der Nachtruhe und nach einem Hinweisbild zeichnet das Gerät immer voll; ab Firmware 1.4.0 auch nach der gewählten Zeit, damit sich kein Schatten festsetzt. Ab Firmware 1.3.0.')}
      ${ptestHtml(d)}</div>
    ${fastHtml(d)}
    ${d.fw16 ? `<div class="ek-opt"><label class="ek-field">Tastenschilder <select data-ek-opt="labels" data-str="1" data-id="${id}" aria-label="Tastenschilder">${Object.entries(LABELS).map(([k, l]) => `<option value="${k}" ${o.labels === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${why('Kleine schwarze Schilder am Bildrand direkt neben den Knöpfen: auf Seiten mit Aktionen (Tagestipp, Abstimmungen) was die Taste dort tut, auf Wunsch nach einem Druck auf den Einschaltknopf auch die normale Belegung (Weiter, Zurück, Neu laden). Dafür muss die Lage jeder Taste bekannt sein – ab Firmware 1.6.0 fragt die Einmessung danach, sonst unter „Tasten“ je Taste wählen. Ab Firmware 1.6.0.')}</div>` : ''}
    <div class="ek-opt"><label class="check"><input type="checkbox" data-ek-opt="slide" data-id="${id}" ${o.slide ? 'checked' : ''}> Diashow am Netzteil</label>
      <label class="ek-field">alle <select data-ek-opt="slideMin" data-id="${id}" aria-label="Diashow alle">${opts(SLIDE, o.slideMin, (v) => `${v} ${v === 1 ? 'Minute' : 'Minuten'}`)}</select></label>
      ${why('Solange das Gerät lädt (am USB), blättert es von selbst durch die Seiten – aus dem Speicher des Geräts. Auf Akku und in der Nachtruhe nie.')}</div>
    <div class="ek-opt"><label class="ek-field">Akku-Warnung <select data-ek-opt="lowBatt" data-id="${id}" aria-label="Akku-Warnung">${opts(LOWBATT, o.lowBatt, (v) => (v ? `ab ${v} %` : 'aus'))}</select></label>
      ${why('Benachrichtigung (Thema „Infomonitor-Gerät“ unter Benachrichtigungen). Bei 5 % zeigt das Gerät „Bitte laden“ und schaltet sich ab.')}</div>
    <div class="ek-opt"><label class="check"><input type="checkbox" data-ek-opt="gray" data-id="${id}" ${o.gray ? 'checked' : ''}> Graustufen erlauben</label>
      ${why('Graustufen wählt man am Gerät (Selbsttest, „Weiter“ lang: Testbilder vergleichen). Ausgeschaltet zeigt das Gerät immer schwarzweiß – ab dem nächsten Start.')}</div>
  </section>`;
}

const ACTS = { N: 'Weiter', P: 'Zurück', R: 'Neu laden', X: 'nichts' };
const LABELS = { aus: 'aus', aktionen: 'nur bei Aktionen', wach: 'auch nach dem Aufwecken' };
const SRC = { geraet: 'am Gerät eingemessen', fern: 'von Hand gesetzt', zurueck: 'zurückgesetzt' };

/** Tasten einmessen, Zuordnung je Taste, Zurücksetzen (ab Firmware 1.3.1) */
function devKeysHtml(d) {
  const k = d.keys;
  if (!k) return '';
  const id = esc(d.id), t = k.tab, keys = t?.keys ?? [];
  const synced = t && k.deviceRev === t.rev;
  const state = !t ? 'Das Gerät nutzt die Standardgrenzen.'
    : !keys.length ? `Einmessung zurückgesetzt – Standardgrenzen${synced ? '' : ' (wird beim nächsten Abruf übernommen)'}.`
      : `${int(keys.length)} Taste${keys.length === 1 ? '' : 'n'} ${esc(SRC[t.src] ?? '')} ${esc(ago(t.at))}${synced ? ' – vom Gerät übernommen' : ' – wird beim nächsten Abruf übernommen'}.`;
  return `<section class="eink-card soft"><h3>Tasten${k.calRequested ? ' <span class="badge-s halt">einmessen angefordert</span>' : ''}</h3>
    <p class="small">${state}</p>
    ${k.calRequested ? `<div class="eink-note small" role="note">Einmessen angefordert ${esc(ago(k.calRequested))} – jetzt am Gerät den <b>Einschaltknopf</b> drücken.</div>
      <div class="eink-row"><button type="button" class="btn ghost small" data-ek="keycalstop" data-id="${id}">Anforderung zurücknehmen</button></div>`
      : `<div class="eink-row"><button type="button" class="btn small" data-ek="keycal" data-id="${id}">Tasten einmessen</button>${keys.length || (t?.free ?? []).some(Boolean) ? `<button type="button" class="btn ghost small" data-ek="keyreset" data-id="${id}">Einmessung zurücksetzen</button>` : ''}</div>`}
    ${why('Reagieren die Seitentasten nicht oder falsch, misst das Gerät sie selbst ein (ab Firmware 1.3.1): „Tasten einmessen“ wählen, dann am Gerät den <b>Einschaltknopf</b> drücken. Das Gerät holt die Bitte mit dem nächsten Bild und zeigt „Drücke jetzt Taste 1 von 6 …“: jede Seitentaste einmal etwa eine halbe Sekunde drücken, nach jedem Druck warten, bis sich die Anzeige erneuert. Einschaltknopf = fertig.', 'So funktioniert das Einmessen')}
    ${keys.length ? `<div class="scroll-x ek-tscroll"><table class="ek-tbl ek-keytab"><thead><tr><th>Taste</th><th class="num">Leiter</th><th class="num">Zentrum</th><th>Wirkung</th>${k.positions ? '<th>Lage</th>' : ''}</tr></thead><tbody>
      ${keys.map((x, i) => `<tr><td data-l="Taste"><span class="badge-s ek-key">T${int(i + 1)}</span></td><td class="num" data-l="Leiter">${int(x.l)}</td>
        <td class="num" data-l="Zentrum">${n0(x.mv)} mV${x.raw >= 0 ? ` <span class="muted ek-raw">roh ${n0(x.raw)}</span>` : ''}</td>
        <td data-l="Wirkung"><select data-ek-keyact="${i}" data-id="${id}" aria-label="Wirkung Taste ${int(i + 1)}">${Object.entries(ACTS).map(([v, l]) => `<option value="${v}" ${v === x.act ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td>${k.positions ? `
        <td data-l="Lage"><select data-ek-keypos="${i}" data-id="${id}" aria-label="Lage Taste ${int(i + 1)}"><option value="">unbekannt</option>${k.positions.map((p) => `<option value="${esc(p.id)}" ${p.id === x.pos ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></td>` : ''}</tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">Frei ab <span class="num">${n0(t.free?.[0])} / ${n0(t.free?.[1])} mV</span> (Leiter 1 / 2). Mindestens eine Taste muss „Weiter“ und eine „Zurück“ sein.</p>
    ${k.positions ? why('Die Lage am Gehäuse braucht das Gerät für die Tastenschilder am Bildrand. Ab Firmware 1.6.0 fragt die Einmessung die Tasten der Reihe nach ab (links am Rand, rechts am Rand, unten von links nach rechts) und trägt die Lage selbst ein; bei älteren Einmessungen hier wählen. Ohne Lage bleibt es bei der Textzeile mit den Tasten.', 'Wozu die Lage?') : ''}
    ${why('Die Nummern folgen den Leitern und der Spannung, nicht der Lage am Gerät – welche Taste welche ist, zeigt der Reiter „Diagnose“ (Tastendrücke, Spalte „Taste“).', 'Welche Taste ist welche?')}` : ''}
  </section>`;
}

/** Fern-Schwellen: Zentren je Leiter von Hand (aus den Rohdaten), „frei ab“ leer = automatisch */
function fernHtml(d) {
  if (!d.keys) return '';
  const id = esc(d.id), keys = d.keys.tab?.keys ?? [];
  const list = (l) => keys.filter((k) => k.l === l).map((k) => k.mv).join(', ');
  const fr = d.keys.tab?.free ?? [0, 0];
  return `<section class="eink-card soft eink-key-fern" data-id="${id}"><h3>Tastengrenzen von Hand</h3>
    <p class="muted small">Für Fachleute: Zentren in mV, durch Komma getrennt.</p>
    <div class="ek-form">
      <label class="ek-field">Leiter 1 <input type="text" inputmode="numeric" data-fern="l1" value="${esc(list(1))}" placeholder="z. B. 5, 1110, 1980, 2560" aria-label="Zentren Leiter 1"></label>
      <label class="ek-field">Leiter 2 <input type="text" inputmode="numeric" data-fern="l2" value="${esc(list(2))}" placeholder="z. B. 5, 1660" aria-label="Zentren Leiter 2"></label>
      <span class="ek-field">frei ab (Leiter 1 / 2) <span class="ek-pair"><input type="text" inputmode="numeric" data-fern="f1" value="${fr[0] ? int(fr[0]) : ''}" size="5" aria-label="Frei ab Leiter 1"> / <input type="text" inputmode="numeric" data-fern="f2" value="${fr[1] ? int(fr[1]) : ''}" size="5" aria-label="Frei ab Leiter 2"></span></span>
    </div>
    <div class="eink-row"><button type="button" class="btn ghost small" data-ek="keyfern" data-id="${id}">Übernehmen</button></div>
    ${why('Zentren aus den Rohdaten (Reiter „Diagnose“), Leiter 1 höchstens vier, insgesamt höchstens sechs. Die Grenzen liegen in der Mitte zwischen benachbarten Zentren; „frei ab“ leer = Mitte zwischen oberstem Zentrum und Ruhewert. Zuordnung danach abwechselnd Weiter/Zurück, änderbar unter „Tasten“.')}
  </section>`;
}

/** Testmuster der Teilaktualisierung (ab Firmware 1.4.0): Bitte an das Gerät, Ergebnis des letzten Laufs */
function ptestHtml(d) {
  if (!d.fw14) return '';
  const p = d.ptest ?? {}, id = esc(d.id), last = p.last;
  return `<div class="eink-row ek-ptest">${p.requested
    ? `<span class="small"><span class="badge-s halt">Testmuster angefordert</span> ${esc(ago(p.requested))} – kommt mit dem nächsten Abruf (Einschaltknopf drücken = sofort).</span>`
    : `<button type="button" class="btn ghost small" data-ek="ptest" data-id="${id}">Testmuster zeichnen</button>`}
    ${last ? `<span class="small muted">Letzter Test ${esc(ago(last.at))}: volles Bild <span class="num">${n0(last.fd)} ms</span>, Teilbild <span class="num">${n0(last.pd)} ms</span></span>` : ''}</div>
    ${why('Das Gerät zeichnet ein volles Bild mit Raster und Kästchen und danach fünf Teilbilder, in denen sich je ein Kästchen ändert – auch wenn die Teilaktualisierung im Alltag aus ist. Bleiben Schatten, Streifen oder graue Flecken stehen, besser ausgeschaltet lassen. Die Zeiten stehen danach hier und im Reiter „Diagnose“. Ab Firmware 1.4.0; am Gerät noch nicht erprobt.', 'Was zeigt das Testmuster?')}`;
}

/** Update-Fenster (ab Firmware 1.4.0) – für die Karte „Firmware“ im Reiter „Gerät“ */
export function updWindowHtml(d, modes) {
  if (!d.opt || !modes) return '';
  const id = esc(d.id);
  return `<div class="ek-opt"><label class="ek-field">Updates installieren <select data-ek-opt="upd" data-str="1" data-id="${id}" aria-label="Updates installieren">${Object.entries(modes).map(([k, l]) => `<option value="${esc(k)}" ${d.opt.upd === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    ${d.otaForced ? '<p class="small"><span class="badge-s">von der Spielleitung freigegeben</span></p>' : ''}
    ${why(`Nie während du das Gerät bedienst: Ein Update kommt nur mit einem planmäßigen Abruf, und erst wenn 5 Minuten keine Taste gedrückt wurde. „Nachts“ heißt in deiner Nachtruhe (ohne Nachtruhe 1–5 Uhr), „Nur am Netzteil“ solange das Gerät lädt. Läuft eine neue Firmware nicht stabil, fällt das Gerät von selbst auf die vorige zurück. Gilt ab Firmware 1.4.0; ältere Geräte installieren wie bisher beim nächsten planmäßigen Abruf.${d.updWindow ? ` Jetzt: ${esc(d.updWindow)}.` : ''}`, 'Wann kommt ein Update?')}</div>`;
}

/** WLANs aus dem Spiel (ab Firmware 1.4.0): gespeicherte SSIDs, hinzufügen, entfernen, Priorität – nie Passwörter anzeigen */
export function wifiHtml(d) {
  const w = d.wifi;
  if (!w) return '';
  const id = esc(d.id);
  const nets = w.nets ?? [];
  const open = (w.ops ?? []).filter((o) => o.state === 'wartet' || o.state === 'abgeholt');
  const done = (w.ops ?? []).filter((o) => !open.includes(o)).slice(0, 5);
  const opLine = (o) => `<li><span class="ek-when">${esc(ago(o.at))}</span><span>${esc(WIFI_OP[o.op] ?? o.op)} „${esc(o.ssid)}“${o.op !== 'del' && o.prio ? ` (Priorität ${int(o.prio)})` : ''} – ${esc(WIFI_STATE[o.state] ?? o.state)}${o.why ? `: ${esc(o.why)}` : ''}
    ${o.state === 'wartet' ? ` <button type="button" class="link-btn" data-ek="wifi" data-op="cancel" data-op-id="${esc(o.id)}" data-id="${id}">zurücknehmen</button>` : ''}</span></li>`;
  const list = nets.length ? `<ol class="ek-nets">${nets.map((s, i) => `<li><span class="num ek-pnr">${int(i + 1)}</span> <span class="ek-ssid">${esc(s)}</span>
      ${w.ok ? `<span class="eink-ord"><button type="button" class="btn ghost small icon-only" data-ek="wifi" data-op="prio" data-ssid="${esc(s)}" data-prio="${int(i)}" data-id="${id}" aria-label="${esc(s)} nach oben" ${i === 0 ? 'disabled' : ''}>&#8593;</button>
      <button type="button" class="btn ghost small" data-ek="wifi" data-op="del" data-ssid="${esc(s)}" data-id="${id}" ${nets.length < 2 ? 'disabled' : ''}>Entfernen</button></span>` : ''}</li>`).join('')}</ol>`
    : `<p class="muted small">${w.nets ? 'Keine WLANs gemeldet.' : 'Das Gerät meldet seine WLANs ab Firmware 1.4.0 mit dem nächsten Abruf.'}</p>`;
  return `<section class="eink-card soft ek-wifi"><h3>WLANs am Gerät <small class="muted">${int(nets.length)} von ${int(w.max ?? 5)}</small></h3>
    ${list}
    ${w.ok ? `<form class="ek-form ek-wifi-add" data-id="${id}" autocomplete="off">
      <label class="ek-field">WLAN-Name (SSID) <input type="text" name="ssid" maxlength="32" required autocomplete="off" spellcheck="false"></label>
      <label class="ek-field">Passwort <input type="password" name="pass" maxlength="63" autocomplete="new-password" placeholder="leer = offenes WLAN"></label>
      <label class="ek-field">Priorität <select name="prio" aria-label="Priorität">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === Math.min(5, nets.length + 1) ? 'selected' : ''}>${n}${n === 1 ? ' (zuerst)' : ''}</option>`).join('')}</select></label>
      <div class="eink-row"><button type="submit" class="btn small">WLAN hinzufügen</button></div></form>`
    : `<p class="eink-note small" role="note">${esc(w.why ?? 'WLANs aus dem Spiel sind für dieses Gerät nicht verfügbar.')}</p>`}
    ${open.length ? `<h4 class="small">Offene Aufträge</h4><ul class="ek-log">${open.map(opLine).join('')}</ul>` : ''}
    ${done.length ? `<details class="ek-why"><summary>Letzte Aufträge</summary><ul class="ek-log">${done.map(opLine).join('')}</ul></details>` : ''}
    ${why(`Das Passwort wird sofort verschlüsselt – mit einem Schlüssel, der beim Koppeln des Geräts entsteht – und liegt nur so lange auf dem Server, bis das Gerät den Empfang bestätigt, höchstens ${int(w.ttlHours ?? 24)} Stunden. Es erscheint nie in Logs, in der Diagnose oder im Export und wird nur über HTTPS an dein Gerät übertragen. Ein neues WLAN prüft das Gerät beim nächsten Aufwachen: Klappt die Verbindung nicht, behält es die bisherigen und meldet das hier. Priorität 1 = zuerst versuchen (wenn das Signal reicht). Am Gerät geht es weiterhin über „WLANs verwalten“ (beim Start „Zurück“ 3 s halten).`, 'Sicherheit und Ablauf')}
  </section>`;
}

/** Reiter „Gerät“ für ein Gerät: main = breite Spalte (Tasten, Geräte-Einstellungen), side = schmale Spalte (Tastengrenzen);
 *  Ausrichtung und Firmware kommen aus infomonitor.js dazu */
export function devSetupHtml(d) {
  if (!d.opt && !d.keys) return { main: '<section class="eink-card soft"><h3>Geräte-Einstellungen</h3><p class="muted small">Geräte-Einstellungen und Tasten einmessen gibt es ab Firmware 1.3.0 – das Gerät installiert Updates von selbst über WLAN.</p></section>', side: '' };
  return { main: `${devKeysHtml(d)}${devOptsHtml(d)}`, side: fernHtml(d) };
}

// ---------------------------------------------------------------- Diagnose
/**
 * Weckgrund und Update-Hinweise (Übersicht und Diagnose, ab Firmware 1.3.1 bzw. 1.4.4): „Aufgewacht (24 h): …“, letzter
 * Weckgrund, Warnung „wacht am Akku nicht von selbst auf“, wartendes Update, Grund des letzten misslungenen Updates
 */
export function wakeHtml(d) {
  const w = d.wake, out = [];
  if (w) {
    const h = w.h24, l = w.last;
    const rr = l.rrText && (l.w === 'k' || l.w === 'r') ? ` (${esc(l.rrText)})` : '';
    out.push(`<p class="small muted ek-wake">Aufgewacht (24 h): <span class="num">${int(h.t)}× Zeitgeber, ${int(h.b)}× Knopf, ${int(h.k)}× Kaltstart${h.r ? `, ${int(h.r)}× Neustart` : ''}</span>${h.ac ? ` · davon ${int(h.ac)}× am Netzteil` : ''}
      · zuletzt ${esc(l.text)}${rr} ${esc(ago(l.t))} · ${w.charging ? 'am Netzteil' : 'am Akku'}</p>`);
    if (w.warn) out.push(`<p class="eink-note small" role="note"><span>${esc(w.warn.text)}</span></p>`);
    if (w.updHint) out.push(`<p class="eink-note small" role="note"><span>${esc(w.updHint)}</span></p>`);
  }
  const e = d.otaErr;
  if (e) out.push(`<p class="eink-note small" role="note"><span>Update${e.v ? ` ${esc(e.v)}` : ''} ${e.of === 8 ? 'verschoben' : 'fehlgeschlagen'}: ${esc(e.why)} <span class="muted">(${esc(ago(e.at))})</span></span></p>`);
  return out.join('');
}

/** Karte „Aufwachen“ im Reiter Diagnose: 24 Stunden und 7 Tage je Weckgrund */
function wakeCardHtml(d) {
  const w = d.wake;
  if (!w) return '';
  const row = (x) => `<span class="num">${int(x.t)} · ${int(x.b)} · ${int(x.k)} · ${int(x.r)}</span>${x.ac ? ` <span class="muted">(${int(x.ac)} am Netzteil)</span>` : ''}`;
  return `<section class="eink-card soft ek-wide"><h3>Aufwachen <small class="muted">Zeitgeber · Knopf · Kaltstart · Neustart</small></h3>
    ${kvRow([['24 Stunden', row(w.h24)], ['7 Tage', row(w.d7)], ['Zuletzt', `${esc(w.last.text)} ${esc(ago(w.last.t))}${w.last.rrText ? ` <span class="muted">(${esc(w.last.rrText)})</span>` : ''}`],
      ['Zeitgeber am Akku', w.timerBat ? esc(ago(w.timerBat)) : 'noch nie gemeldet']])}
    ${w.warn ? `<p class="eink-note small" role="note"><span>${esc(w.warn.text)}</span></p>` : ''}
    ${why('Jede Wachphase zählt einmal. Zeitgeber: das Gerät kam von selbst zum geplanten Abruf. Knopf: Taste oder Einschaltknopf. Kaltstart: Strom an, Unterspannung oder Reset. Neustart: Firmware-Neustart (etwa nach einem Update), Absturz oder Watchdog. Am Akku sollten fast alle Abrufe vom Zeitgeber kommen – sonst bleibt das Bild bis zum nächsten Tastendruck stehen.')}</section>`;
}

function otaHtml(d, ota) {
  if (!ota) return '';
  const text = ota.rollback ? `Firmware ${esc(ota.v)} lief nicht stabil – das Gerät ist von selbst auf die vorige Version zurückgefallen.`
    : ota.blocked ? `Update auf ${esc(ota.v)} ist ${int(ota.fails)}-mal fehlgeschlagen.` : `Update ${esc(ota.v)} ausgeliefert, wartet auf die Rückmeldung des Geräts.`;
  return `<div class="eink-note small" role="note"><span>${text}${ota.blocked ? ` <button type="button" class="btn ghost small" data-ek="otaretry" data-id="${esc(d.id)}">Update erneut versuchen</button>` : ''}</span></div>`;
}

function kvHtml(kv) {
  if (!kv) return '<p class="muted small">Noch keine Kennwerte – kommen ab Firmware 1.3.0 mit jedem Abruf.</p>';
  const ms = (x) => `<span class="num">${n0(x)} ms</span>`;
  const flags = [kv.ch && 'lädt', kv.us && 'am USB', kv.pb && 'Teilaktualisierung gestört', kv.gl && `Graustufen-Kandidat ${int(kv.gl)}`].filter(Boolean);
  return `${kvRow([
    ['Abruf', esc(ago(kv.at))],
    ['Akku', `<span class="num">${volt(kv.mv)}</span>`],
    ['Strom', `<span class="num">${n0(kv.ma)} mA</span>`],
    ['Temperatur', `<span class="num">${temp(kv.tc)}</span>${kv.cl >= 2 ? ' <span class="badge-s halt">Frost: nur volle Bilder</span>' : kv.cl === 1 ? ' <span class="badge-s">kalt: nur volle Bilder</span>' : ''}`],
    ['WLAN', ms(kv.wm)], ['Laden', ms(kv.fm)], ['Zeichnen', ms(kv.dm)],
    ['Speicher frei', `<span class="num">${n0(kv.hk)} KB</span>`],
    ['Ruhe L1', `<span class="num">${n0(kv.i1)} mV</span>${Number.isFinite(kv.r1) ? ` <span class="muted">roh ${n0(kv.r1)}</span>` : ''}`],
    ['Ruhe L2', `<span class="num">${n0(kv.i2)} mV</span>${Number.isFinite(kv.r2) ? ` <span class="muted">roh ${n0(kv.r2)}</span>` : ''}`],
    Number.isFinite(kv.f1) && ['Frei ab', `<span class="num">${n0(kv.f1)} / ${n0(kv.f2)} mV</span>`],
    Number.isFinite(kv.r1) && ['Light-Sleep', kv.ls ? 'an' : 'aus'],
    // ab 1.4.0: Teilbilder seit dem Start (Anzahl, Dauer des letzten), letztes volles Bild, Unterseiten im Flash
    Number.isFinite(kv.pq) && ['Teilbilder', `<span class="num">${n0(kv.pq)}</span>${kv.pq ? ` <span class="muted">zuletzt ${n0(kv.pd)} ms</span>` : ''}`],
    Number.isFinite(kv.fd) && ['Volles Bild', `<span class="num">${kv.fd ? `${n0(kv.fd)} ms` : '–'}</span>`],
    Number.isFinite(kv.cs) && ['Unterseiten im Speicher', `<span class="num">${n0(kv.cs)}</span>`],
    // ab 1.7.0: SPI-Takt, schnelle Bilder, Vorladen der nächsten Seite, WLAN-Zeit, kleinster freier Speicher, Übertragung/BUSY
    Number.isFinite(kv.sp) && ['SPI-Takt', `<span class="num">${n0(kv.sp)} MHz</span>`],
    Number.isFinite(kv.sq) && ['Schnelle Bilder', `<span class="num">${n0(kv.sq)}</span>${kv.sq ? ` <span class="muted">zuletzt ${n0(kv.sd)} ms</span>` : ''}`],
    Number.isFinite(kv.vh) && ['Vorab geladen', `<span class="num">${n0(kv.vh)}</span>${kv.vs ? ` <span class="muted">${n0(kv.vs)}× ausgelassen (Speicher)</span>` : ''}`],
    Number.isFinite(kv.wo) && ['WLAN an', `<span class="num">${n0(kv.wo)} ms</span>${kv.bu ? ' <span class="muted">ein Abruf</span>' : ''}`],
    Number.isFinite(kv.tx) && ['Letztes Bild', `<span class="num">${n0(kv.tx)} + ${n0(kv.bz)} ms</span> <span class="muted">Übertragung + Display${kv.wk ? `, ${n0(kv.wk)} Fenster` : ''}</span>`],
    Number.isFinite(kv.hm) && ['Speicher min.', `<span class="num">${n0(kv.hm)} KB</span>`],
    Number.isFinite(kv.ui) && ['Ohne Taste vor dem Abruf', `<span class="num">${kv.ui >= 3600 ? `${int(kv.ui / 3600)} h` : kv.ui >= 60 ? `${int(kv.ui / 60)} min` : `${int(kv.ui)} s`}</span>`],
  ])}${flags.length ? `<p class="small">${flags.map((f) => `<span class="badge-s">${esc(f)}</span>`).join(' ')}</p>` : ''}`;
}

/** Tabelle „Tastendrücke (roh)“: ab 1.3.1 jede Abweichung einer Leiter, auch ohne erkannte Taste; ältere Firmware nur mV */
function rawKeysHtml(keys) {
  if (!keys.length) return '<p class="muted small">Noch keine Tastendrücke gemeldet.</p>';
  const raw = (a, b) => (Number.isFinite(a) && a >= 0 ? `${n0(a)} / ${Number.isFinite(b) && b >= 0 ? n0(b) : '–'}` : '–');
  const rows = keys.slice().reverse().map((k) => `<tr><td class="ek-when" data-l="Wann">${esc(ago(k.t))}</td><td data-l="Taste">${keyTag(k)}</td>
    <td class="num" data-l="L1 mV">${n0(k.l1)}</td><td class="num" data-l="L2 mV">${n0(k.l2)}</td><td class="num muted" data-l="roh L1 / L2">${raw(k.r1, k.r2)}</td>
    <td data-l="Strom">${k.r1 === undefined ? '–' : `${k.usb ? 'USB' : 'Akku'}${k.light ? ' · Light-Sleep' : ''}`}</td><td class="ek-act" data-l="Wirkung">${k.w ? esc(k.w) : '<span class="muted">–</span>'}</td></tr>`).join('');
  return `<div class="scroll-x ek-tscroll"><table class="ek-tbl ek-rawtab"><thead><tr><th>Wann</th><th>Taste</th><th class="num">L1 mV</th><th class="num">L2 mV</th><th class="num">roh L1 / L2</th><th>Strom</th><th>Wirkung</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${why('„keine“ = die Leiter wich deutlich vom Ruhewert ab, aber keine Taste wurde erkannt (Grenzen passen nicht). „T5“ ist die Nummer der eingemessenen Taste. Rohwerte ab Firmware 1.3.1. „Wirkung“ ab Firmware 1.3.2: wie der Druck übernommen wurde, woher das Bild kam und wie lange es bis zum fertigen Bild dauerte; „–“ = ohne Wirkung gemeldet.', 'Was bedeuten die Spalten?')}`;
}

/** „Wirkung der Tastendrücke“ (ab Firmware 1.3.2), neueste zuerst – auch Wecken per Einschaltknopf und verworfene Drücke */
function actsHtml(acts) {
  if (!acts.length) return '<p class="muted small">Noch keine Meldung (ab Firmware 1.3.2).</p>';
  return `<ul class="ek-log">${acts.map((a) => `<li><span class="ek-when">${esc(ago(a.t))}</span><span>${esc(a.text)}</span></li>`).join('')}</ul>`;
}

function reportHtml(r) {
  const b = r.bat ?? {}, a = r.adc ?? {}, m = r.mem ?? {}, t = r.t ?? {};
  return `<li class="ek-rep"><p class="small"><b>${esc(ago(r.at))}</b> · Firmware ${esc(r.fw ?? '?')} · Weckgrund ${esc(r.wake || '–')}</p>
    ${kvRow([
    ['Akku', b.ok ? `<span class="num">${n0(b.soc)} % · ${volt(b.mv)}</span>` : 'Messer antwortet nicht'],
    b.ok && ['Strom', `<span class="num">${n0(b.ma)} mA · ${temp(b.tc)}</span>${b.chg ? ' · lädt' : ''}`],
    ['Ruhe L1 / L2', `<span class="num">${n0(a.i1 ?? a.l1)} / ${n0(a.i2 ?? a.l2)} mV</span>`],
    ['Grenzen', `<span class="num">frei ab ${n0(a.idle)}</span> · L1 ${(a.b1 ?? []).map(n0).join(' / ') || '–'} · L2 ${n0(a.b2)}`],
    ['WLAN', `${esc(r.wifi?.ssidHint || '–')} · <span class="num">${n0(r.wifi?.rssi)} dBm</span>`],
    ['Speicher frei', `<span class="num">${kb(m.heap)} (min. ${kb(m.heapMin)})</span>`],
    ['App frei', `<span class="num">${kb(m.appFree)}</span>`],
    ['Zeiten', `<span class="num">WLAN ${n0(t.wifi)} · Laden ${n0(t.fetch)} · Zeichnen ${n0(t.draw)} · wach ${n0(t.awake)} ms</span>`],
  ])}
    ${r.keys?.length ? `<p class="small">Gemessene Tasten: ${r.keys.map((k) => `${keyTag(k)} <span class="num">${n0(k.l1)}/${n0(k.l2)} mV</span>`).join(' ')}</p>` : ''}</li>`;
}

/** Reiter „Diagnose“ für ein Gerät */
export function devDiagHtml(d) {
  const g = d.diag;
  const akku = akkuHtml(d);   // Akku-Kurve und Verbrauch (infomonitorakku.js), auch ohne Firmware-Diagnose
  if (!g) return `${akku}${wakeCardHtml(d)}<p class="muted small">Diagnose gibt es ab Firmware 1.3.0 – das Gerät installiert Updates von selbst über WLAN.</p>`;
  return `${akku}${wakeCardHtml(d)}<section class="eink-card soft ek-wide"><h3>Kennwerte <small class="muted">bei jedem Abruf</small></h3>${otaHtml(d, g.ota)}${kvHtml(g.kv)}</section>
    <section class="eink-card soft ek-wide"><h3>Tastendrücke (roh) <small class="muted">neueste zuerst</small></h3>${rawKeysHtml(g.keys ?? [])}</section>
    <section class="eink-card soft ek-span2"><h3>Wirkung der Tastendrücke <small class="muted">neueste zuerst</small></h3>${actsHtml(g.acts ?? [])}</section>
    <section class="eink-card soft"><h3>Ereignisse</h3>${g.events?.length ? `<ul class="ek-log">${g.events.map((e) => `<li><span class="ek-when">${esc(ago(e.t))}</span><span>${esc(EVENT[e.kind] ?? e.kind)}${e.v ? ` ${esc(e.v)}` : ''}${e.why ? `: ${esc(e.kind === 'spi' ? (e.why === 'k' ? 'Display meldete sich nicht' : 'Display brauchte zu lange') : e.why)}` : ''}${Number.isFinite(e.miss) ? ` (${int(e.n)}× per Knopf, ${int(e.miss)}× Abruf ausgefallen)` : ''}${Number.isFinite(e.pct) ? ` (${int(e.pct)} %)` : ''}${Number.isFinite(e.pd) || Number.isFinite(e.fd) ? ` (Teilbild ${n0(e.pd)} ms, volles Bild ${n0(e.fd)} ms)` : ''}</span></li>`).join('')}</ul>` : '<p class="muted small">Keine Ereignisse.</p>'}</section>
    <section class="eink-card soft ek-wide"><h3>Selbsttest</h3>
      <p class="small">Am Gerät erst den Einschaltknopf drücken, dann „Zurück“ 5 Sekunden halten.</p>
      ${why('Das Gerät zeigt Tasten-Spannungen, Akku, WLAN und Speicher und schickt einen Bericht hierher. Jeder Tastendruck im Selbsttest wird mit seinen Spannungen gemessen – so lassen sich die Tasten aus der Ferne einmessen.')}
      ${g.reports?.length ? `<ul class="ek-reps">${g.reports.map(reportHtml).join('')}</ul>` : '<p class="muted small">Noch kein Selbsttest-Bericht.</p>'}</section>`;
}

/** Hinweis für den Reiter: Tasten einmessen angefordert bzw. Update blockiert */
export const devFlags = (d) => ({ keys: !!d.keys?.calRequested, ota: !!(d.diag?.ota?.blocked || d.diag?.ota?.rollback || d.wake?.warn) });

/** Änderung an einer Geräte-Einstellung speichern; true = behandelt */
export function onDevOptChange(e, reload) {
  const ka = e.target.closest('[data-ek-keyact]');
  if (ka) {
    // Zuordnung je Taste: alle Auswahlfelder dieses Geräts zusammen schicken
    const sel = [...document.querySelectorAll(`[data-ek-keyact][data-id="${CSS.escape(ka.dataset.id)}"]`)].sort((a, b) => a.dataset.ekKeyact - b.dataset.ekKeyact);
    api(`/api/eink/devices/${encodeURIComponent(ka.dataset.id)}`, { method: 'PATCH', body: { keys: { act: sel.map((s) => s.value) } } })
      .then(() => toast('Gespeichert – gilt beim nächsten Abruf des Geräts.', 'ok'), (ex) => { toast(ex.message, 'err'); reload(); });
    return true;
  }
  const kp = e.target.closest('[data-ek-keypos]');
  if (kp) {
    // Lage je Taste (ab 1.6.0): alle Auswahlfelder dieses Geräts zusammen schicken
    const sel = [...document.querySelectorAll(`[data-ek-keypos][data-id="${CSS.escape(kp.dataset.id)}"]`)].sort((a, b) => a.dataset.ekKeypos - b.dataset.ekKeypos);
    api(`/api/eink/devices/${encodeURIComponent(kp.dataset.id)}`, { method: 'PATCH', body: { keys: { pos: sel.map((s) => s.value || null) } } })
      .then(() => toast('Gespeichert – die Schilder erscheinen mit dem nächsten Bild.', 'ok'), (ex) => { toast(ex.message, 'err'); reload(); });
    return true;
  }
  const el = e.target.closest('[data-ek-opt]');
  if (!el) return false;
  const k = el.dataset.ekOpt;
  const v = el.type === 'checkbox' ? el.checked : el.dataset.str ? el.value : Number(el.value);
  api(`/api/eink/devices/${encodeURIComponent(el.dataset.id)}`, { method: 'PATCH', body: { opt: { [k]: v } } })
    .then(() => toast('Gespeichert – gilt beim nächsten Abruf des Geräts.', 'ok'), (ex) => { if (el.type === 'checkbox') el.checked = !el.checked; toast(ex.message, 'err'); reload(); });
  return true;
}

/** Klicks: Tasten einmessen/zurücknehmen/zurücksetzen, Fern-Schwellen, „Update erneut versuchen“; true = behandelt */
export async function onDevDiagClick(b, reload) {
  const k = b.dataset.ek;
  if (['keycal', 'keycalstop', 'keyreset', 'keyfern'].includes(k)) {
    let body;
    if (k === 'keycal') body = { cal: true };
    else if (k === 'keycalstop') body = { cal: false };
    else if (k === 'keyreset') body = { reset: true };
    else {
      const box = b.closest('.eink-key-fern');
      const val = (n) => box?.querySelector(`[data-fern="${n}"]`)?.value ?? '';
      const nums = (s) => s.split(/[,;\s]+/).filter(Boolean).map(Number);
      const table = [1, 2].flatMap((l) => nums(val(`l${l}`)).map((mv) => ({ l, mv })));
      if (table.some((x) => !Number.isInteger(x.mv))) { toast('Zentren als ganze Zahlen in mV, durch Komma getrennt', 'err'); return true; }
      body = { table, free: [val('f1'), val('f2')].map((v) => (v.trim() ? Number(v) : 0)) };
    }
    try {
      await api(`/api/eink/devices/${encodeURIComponent(b.dataset.id)}`, { method: 'PATCH', body: { keys: body } });
      toast(k === 'keycal' ? 'Angefordert – jetzt am Gerät den Einschaltknopf drücken.' : k === 'keycalstop' ? 'Anforderung zurückgenommen.' : 'Gespeichert – gilt beim nächsten Abruf des Geräts.', 'ok');
      await reload();
    } catch (ex) { toast(ex.message, 'err'); }
    return true;
  }
  if (k === 'ptest' || k === 'wifi') {
    const op = b.dataset.op;
    if (k === 'wifi' && op === 'del' && !await ask({ title: `WLAN „${b.dataset.ssid}“ entfernen?`, text: 'Das Gerät vergisst dieses WLAN beim nächsten Abruf. Das gerade genutzte und das letzte WLAN bleiben gespeichert.', ok: 'Entfernen', danger: true })) return true;
    const body = k === 'ptest' ? { ptest: true }
      : { wifi: op === 'cancel' ? { op, id: b.dataset.opId } : op === 'prio' ? { op, ssid: b.dataset.ssid, prio: Number(b.dataset.prio) } : { op, ssid: b.dataset.ssid } };
    try {
      await api(`/api/eink/devices/${encodeURIComponent(b.dataset.id)}`, { method: 'PATCH', body });
      toast(k === 'ptest' ? 'Testmuster angefordert – kommt mit dem nächsten Abruf (Einschaltknopf drücken = sofort).' : op === 'cancel' ? 'Auftrag zurückgenommen.' : 'Gespeichert – das Gerät übernimmt es beim nächsten Abruf.', 'ok');
      await reload();
    } catch (ex) { toast(ex.message, 'err'); }
    return true;
  }
  if (k !== 'otaretry') return false;
  try {
    await api(`/api/eink/devices/${encodeURIComponent(b.dataset.id)}`, { method: 'PATCH', body: { otaRetry: true } });
    toast('Das Gerät versucht das Update beim nächsten Abruf erneut.', 'ok');
    await reload();
  } catch (ex) { toast(ex.message, 'err'); }
  return true;
}

/** Formular „WLAN hinzufügen“: Passwort nur im Formularfeld und in der einen Anfrage, danach geleert; true = behandelt */
export async function onDevSubmit(e, reload) {
  const f = e.target.closest('.ek-wifi-add');
  if (!f) return false;
  e.preventDefault();
  const ssid = f.elements.ssid.value, pass = f.elements.pass.value, prio = Number(f.elements.prio.value);
  if (!ssid.trim()) { toast('Bitte den WLAN-Namen angeben.', 'warn'); return true; }
  if (pass && (pass.length < 8 || pass.length > 63)) { toast('Passwort: 8–63 Zeichen, leer für ein offenes WLAN.', 'warn'); return true; }
  const btn = f.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  try {
    await api(`/api/eink/devices/${encodeURIComponent(f.dataset.id)}`, { method: 'PATCH', body: { wifi: { op: 'add', ssid, pass, prio } } });
    f.elements.pass.value = '';
    toast(`„${ssid}“ wartet auf das Gerät – es holt das WLAN beim nächsten Abruf und prüft es beim nächsten Aufwachen.`, 'ok');
    await reload();
  } catch (ex) { toast(ex.message, 'err'); if (btn) btn.disabled = false; }
  return true;
}
