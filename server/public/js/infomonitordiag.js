// Einstellungen › Infomonitor, Reiter „Gerät“ und „Diagnose“ (je Gerät, ab Firmware 1.3.0).
// Gerät: Geräte-Einstellungen (PATCH /api/eink/devices/:id {opt}: Teilaktualisierung (Test), volles Bild alle N Bilder,
// Diashow am Netzteil, Akku-Warnung, Graustufen erlauben), Tasten einmessen (ab 1.3.1: Anforderung, Zuordnung je Taste,
// Zurücksetzen), Tastengrenzen von Hand (Fern-Schwellen). Diagnose: Kennwerte bei jedem Abruf, Update-Verlauf mit
// „Update erneut versuchen“, Tabelle „Tastendrücke (roh)“, Wirkung der Tastendrücke (ab 1.3.2), Selbsttest-Berichte,
// Ereignisse. Server: eink/devices.js, eink/keys.js. Tabellen werden auf dem Handy zu Karten (Klasse ek-tbl, data-l).
import { api } from './net.js';
import { toast } from './ui.js';
import { esc, int, ago } from './util.js';
import { akkuHtml } from './infomonitorakku.js';

const SLIDE = [1, 2, 5, 10, 15, 30];
const LOWBATT = [0, 10, 15, 20, 25, 30];
const FULL = [2, 5, 10, 20, 50];
const KEY = { N: 'Weiter', P: 'Zurück', R: 'Neu laden', E: 'Einschaltknopf', '-': 'keine' };
const EVENT = { akku: 'Akku-Warnung', update: 'Update installiert', 'update-fehlgeschlagen': 'Update fehlgeschlagen', rueckfall: 'Rückfall auf die vorige Firmware', 'update-erneut': 'Update erneut freigegeben', tasten: 'Tasten eingemessen', 'tasten-abbruch': 'Einmessen ohne Ergebnis', 'tasten-angefordert': 'Einmessen angefordert', 'tasten-zurueck': 'Einmessung zurückgesetzt', 'tasten-fern': 'Tastengrenzen von Hand gesetzt' };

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

/** Geräte-Einstellungen (Reiter „Gerät“) */
function devOptsHtml(d) {
  const o = d.opt;
  if (!o) return '';
  const id = esc(d.id);
  return `<section class="eink-card soft"><h3>Geräte-Einstellungen</h3>
    <div class="ek-opt"><label class="check"><input type="checkbox" data-ek-opt="partial" data-id="${id}" ${o.partial ? 'checked' : ''}> Teilaktualisierung (Test)</label>
      <label class="ek-field">volles Bild alle <select data-ek-opt="fullEvery" data-id="${id}" aria-label="Volles Bild alle">${opts(FULL, o.fullEvery, (v) => `${v} Bilder`)}</select></label>
      ${why('Zeichnet nur die geänderten Bereiche neu (weniger Flackern). Am X3 noch nicht eingemessen – sieht das Bild danach fleckig oder unvollständig aus, wieder ausschalten. Nach der Nachtruhe und nach einem Hinweisbild zeichnet das Gerät immer voll. Ab Firmware 1.3.0.')}</div>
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
    ${keys.length ? `<div class="scroll-x ek-tscroll"><table class="ek-tbl ek-keytab"><thead><tr><th>Taste</th><th class="num">Leiter</th><th class="num">Zentrum</th><th>Wirkung</th></tr></thead><tbody>
      ${keys.map((x, i) => `<tr><td data-l="Taste"><span class="badge-s ek-key">T${int(i + 1)}</span></td><td class="num" data-l="Leiter">${int(x.l)}</td>
        <td class="num" data-l="Zentrum">${n0(x.mv)} mV${x.raw >= 0 ? ` <span class="muted ek-raw">roh ${n0(x.raw)}</span>` : ''}</td>
        <td data-l="Wirkung"><select data-ek-keyact="${i}" data-id="${id}" aria-label="Wirkung Taste ${int(i + 1)}">${Object.entries(ACTS).map(([v, l]) => `<option value="${v}" ${v === x.act ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">Frei ab <span class="num">${n0(t.free?.[0])} / ${n0(t.free?.[1])} mV</span> (Leiter 1 / 2). Mindestens eine Taste muss „Weiter“ und eine „Zurück“ sein.</p>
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

/** Reiter „Gerät“ für ein Gerät: main = breite Spalte (Tasten, Geräte-Einstellungen), side = schmale Spalte (Tastengrenzen);
 *  Ausrichtung und Firmware kommen aus infomonitor.js dazu */
export function devSetupHtml(d) {
  if (!d.opt && !d.keys) return { main: '<section class="eink-card soft"><h3>Geräte-Einstellungen</h3><p class="muted small">Geräte-Einstellungen und Tasten einmessen gibt es ab Firmware 1.3.0 – das Gerät installiert Updates von selbst über WLAN.</p></section>', side: '' };
  return { main: `${devKeysHtml(d)}${devOptsHtml(d)}`, side: fernHtml(d) };
}

// ---------------------------------------------------------------- Diagnose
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
    ['Temperatur', `<span class="num">${temp(kv.tc)}</span>`],
    ['WLAN', ms(kv.wm)], ['Laden', ms(kv.fm)], ['Zeichnen', ms(kv.dm)],
    ['Speicher frei', `<span class="num">${n0(kv.hk)} KB</span>`],
    ['Ruhe L1', `<span class="num">${n0(kv.i1)} mV</span>${Number.isFinite(kv.r1) ? ` <span class="muted">roh ${n0(kv.r1)}</span>` : ''}`],
    ['Ruhe L2', `<span class="num">${n0(kv.i2)} mV</span>${Number.isFinite(kv.r2) ? ` <span class="muted">roh ${n0(kv.r2)}</span>` : ''}`],
    Number.isFinite(kv.f1) && ['Frei ab', `<span class="num">${n0(kv.f1)} / ${n0(kv.f2)} mV</span>`],
    Number.isFinite(kv.r1) && ['Light-Sleep', kv.ls ? 'an' : 'aus'],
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
  if (!g) return `${akku}<p class="muted small">Diagnose gibt es ab Firmware 1.3.0 – das Gerät installiert Updates von selbst über WLAN.</p>`;
  return `${akku}<section class="eink-card soft ek-wide"><h3>Kennwerte <small class="muted">bei jedem Abruf</small></h3>${otaHtml(d, g.ota)}${kvHtml(g.kv)}</section>
    <section class="eink-card soft ek-wide"><h3>Tastendrücke (roh) <small class="muted">neueste zuerst</small></h3>${rawKeysHtml(g.keys ?? [])}</section>
    <section class="eink-card soft ek-span2"><h3>Wirkung der Tastendrücke <small class="muted">neueste zuerst</small></h3>${actsHtml(g.acts ?? [])}</section>
    <section class="eink-card soft"><h3>Ereignisse</h3>${g.events?.length ? `<ul class="ek-log">${g.events.map((e) => `<li><span class="ek-when">${esc(ago(e.t))}</span><span>${esc(EVENT[e.kind] ?? e.kind)}${e.v ? ` ${esc(e.v)}` : ''}${Number.isFinite(e.pct) ? ` (${int(e.pct)} %)` : ''}</span></li>`).join('')}</ul>` : '<p class="muted small">Keine Ereignisse.</p>'}</section>
    <section class="eink-card soft ek-wide"><h3>Selbsttest</h3>
      <p class="small">Am Gerät erst den Einschaltknopf drücken, dann „Zurück“ 5 Sekunden halten.</p>
      ${why('Das Gerät zeigt Tasten-Spannungen, Akku, WLAN und Speicher und schickt einen Bericht hierher. Jeder Tastendruck im Selbsttest wird mit seinen Spannungen gemessen – so lassen sich die Tasten aus der Ferne einmessen.')}
      ${g.reports?.length ? `<ul class="ek-reps">${g.reports.map(reportHtml).join('')}</ul>` : '<p class="muted small">Noch kein Selbsttest-Bericht.</p>'}</section>`;
}

/** Hinweis für den Reiter: Tasten einmessen angefordert bzw. Update blockiert */
export const devFlags = (d) => ({ keys: !!d.keys?.calRequested, ota: !!(d.diag?.ota?.blocked || d.diag?.ota?.rollback) });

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
  const el = e.target.closest('[data-ek-opt]');
  if (!el) return false;
  const k = el.dataset.ekOpt;
  const v = el.type === 'checkbox' ? el.checked : Number(el.value);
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
  if (k !== 'otaretry') return false;
  try {
    await api(`/api/eink/devices/${encodeURIComponent(b.dataset.id)}`, { method: 'PATCH', body: { otaRetry: true } });
    toast('Das Gerät versucht das Update beim nächsten Abruf erneut.', 'ok');
    await reload();
  } catch (ex) { toast(ex.message, 'err'); }
  return true;
}
