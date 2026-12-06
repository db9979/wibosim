// Einstellungen › Infomonitor › Gerät: Geräte-Einstellungen und Diagnose (ab Firmware 1.3.0).
// Einstellungen je Gerät (PATCH /api/eink/devices/:id {opt}): Teilaktualisierung (Test), volles Bild alle N Bilder, Diashow am
// Netzteil, Akku-Warnung, Graustufen erlauben. Diagnose: letzte Selbsttest-Berichte, Kennwerte bei jedem Abruf, Tastendrücke
// mit Spannungen (zum Einmessen der Tasten), Update-Verlauf mit „Update erneut versuchen“. Server: eink/devices.js.
// Ab Firmware 1.3.1: Tasten einmessen (Anforderung, Zuordnung je Taste, Zurücksetzen), Tabelle „Tastendrücke (roh)“ mit
// Rohwerten und Ruhewerten, Tastengrenzen von Hand (Fern-Schwellen). Server: eink/keys.js.
import { api } from './net.js';
import { toast } from './ui.js';
import { esc, int, ago } from './util.js';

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

/** Geräte-Einstellungen (unter der Ausrichtung) */
export function devOptsHtml(d) {
  const o = d.opt;
  if (!o) return '';
  const id = esc(d.id);
  return `<details class="eink-dev-opt small"><summary>Geräte-Einstellungen</summary>
    <label class="check"><input type="checkbox" data-ek-opt="partial" data-id="${id}" ${o.partial ? 'checked' : ''}> Teilaktualisierung (Test)</label>
    <label class="small">volles Bild alle <select data-ek-opt="fullEvery" data-id="${id}" aria-label="Volles Bild alle">${opts(FULL, o.fullEvery, (v) => `${v} Bilder`)}</select></label>
    <small class="muted block">Zeichnet nur die geänderten Bereiche neu (weniger Flackern). Am X3 noch nicht eingemessen – sieht das Bild danach fleckig oder unvollständig aus, wieder ausschalten. Nach der Nachtruhe und nach einem Hinweisbild zeichnet das Gerät immer voll. Ab Firmware 1.3.0.</small>
    <label class="check"><input type="checkbox" data-ek-opt="slide" data-id="${id}" ${o.slide ? 'checked' : ''}> Diashow am Netzteil</label>
    <label class="small">alle <select data-ek-opt="slideMin" data-id="${id}" aria-label="Diashow alle">${opts(SLIDE, o.slideMin, (v) => `${v} ${v === 1 ? 'Minute' : 'Minuten'}`)}</select></label>
    <small class="muted block">Solange das Gerät lädt (am USB), blättert es von selbst durch die Seiten – aus dem Speicher des Geräts. Auf Akku und in der Nachtruhe nie.</small>
    <label class="small">Akku-Warnung <select data-ek-opt="lowBatt" data-id="${id}" aria-label="Akku-Warnung">${opts(LOWBATT, o.lowBatt, (v) => (v ? `ab ${v} %` : 'aus'))}</select></label>
    <small class="muted block">Benachrichtigung (Thema „Infomonitor-Gerät“ unter Benachrichtigungen). Bei 5 % zeigt das Gerät „Bitte laden“ und schaltet sich ab.</small>
    <label class="check"><input type="checkbox" data-ek-opt="gray" data-id="${id}" ${o.gray ? 'checked' : ''}> Graustufen erlauben</label>
    <small class="muted block">Graustufen wählt man am Gerät (Selbsttest, „Weiter“ lang: Testbilder vergleichen). Ausgeschaltet zeigt das Gerät immer schwarzweiß – ab dem nächsten Start.</small>
  </details>${devKeysHtml(d)}`;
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
  return `<details class="eink-dev-opt small"${k.calRequested ? ' open' : ''}><summary>Tasten${k.calRequested ? ' <span class="badge-s">einmessen</span>' : ''}</summary>
    <p class="muted small">Reagieren die Seitentasten nicht oder falsch, misst das Gerät sie selbst ein (ab Firmware 1.3.1): „Tasten einmessen“ wählen, dann am Gerät den <b>Einschaltknopf</b> drücken. Das Gerät holt die Bitte mit dem nächsten Bild und zeigt „Drücke jetzt Taste 1 von 6 …“: jede Seitentaste einmal etwa eine halbe Sekunde drücken, nach jedem Druck warten, bis sich die Anzeige erneuert. Einschaltknopf = fertig.</p>
    <p class="small">${state}</p>
    ${k.calRequested ? `<p class="small">Einmessen angefordert ${esc(ago(k.calRequested))} – jetzt am Gerät den Einschaltknopf drücken. <button type="button" class="btn ghost small" data-ek="keycalstop" data-id="${id}">Anforderung zurücknehmen</button></p>`
      : `<p><button type="button" class="btn small" data-ek="keycal" data-id="${id}">Tasten einmessen</button>${keys.length || (t?.free ?? []).some(Boolean) ? ` <button type="button" class="btn ghost small" data-ek="keyreset" data-id="${id}">Einmessung zurücksetzen</button>` : ''}</p>`}
    ${keys.length ? `<div class="scroll-x"><table class="small"><thead><tr><th>Taste</th><th>Leiter</th><th class="num">Zentrum</th><th>Wirkung</th></tr></thead><tbody>
      ${keys.map((x, i) => `<tr><td>${int(i + 1)}</td><td>${int(x.l)}</td><td class="num">${n0(x.mv)} mV${x.raw >= 0 ? ` <span class="muted">(roh ${n0(x.raw)})</span>` : ''}</td>
        <td><select data-ek-keyact="${i}" data-id="${id}" aria-label="Wirkung Taste ${int(i + 1)}">${Object.entries(ACTS).map(([v, l]) => `<option value="${v}" ${v === x.act ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`).join('')}
    </tbody></table></div>
    <small class="muted block">Frei ab ${n0(t.free?.[0])} / ${n0(t.free?.[1])} mV (Leiter 1 / 2). Die Nummern folgen den Leitern und der Spannung, nicht der Lage am Gerät – wer welche ist, zeigt die Diagnose („Tastendrücke (roh)“, Spalte „Taste“). Mindestens eine Taste muss „Weiter“ und eine „Zurück“ sein.</small>` : ''}
  </details>`;
}

function reportHtml(r) {
  const b = r.bat ?? {}, a = r.adc ?? {}, m = r.mem ?? {}, t = r.t ?? {};
  return `<li><b>${esc(ago(r.at))}</b> · Firmware ${esc(r.fw ?? '?')} · Weckgrund ${esc(r.wake || '–')}
    <span class="block">Tasten in Ruhe: Leiter 1 ${n0(a.i1 ?? a.l1)} mV, Leiter 2 ${n0(a.i2 ?? a.l2)} mV (Grenzen: frei ab ${n0(a.idle)}, Leiter 1 ${(a.b1 ?? []).map(n0).join(' / ')}, Leiter 2 ${n0(a.b2)})</span>
    <span class="block">Akku ${b.ok ? `${n0(b.soc)} % · ${volt(b.mv)} · ${n0(b.ma)} mA · ${temp(b.tc)}${b.chg ? ' · lädt' : ''}` : 'Ladestandsmesser antwortet nicht'}</span>
    <span class="block">WLAN ${esc(r.wifi?.ssidHint || '–')} · ${n0(r.wifi?.rssi)} dBm · Speicher frei ${kb(m.heap)} (min. ${kb(m.heapMin)}) · App frei ${kb(m.appFree)}</span>
    <span class="block">Zeiten: WLAN ${n0(t.wifi)} ms · Abruf ${n0(t.fetch)} ms · Zeichnen ${n0(t.draw)} ms · wach ${n0(t.awake)} ms</span>
    ${r.keys?.length ? `<span class="block">Gemessene Tasten: ${r.keys.map((k) => `${esc(KEY[k.k] ?? k.k)} ${n0(k.l1)}/${n0(k.l2)} mV`).join(' · ')}</span>` : ''}</li>`;
}

/** Tabelle „Tastendrücke (roh)“: ab 1.3.1 jede Abweichung einer Leiter, auch ohne erkannte Taste; ältere Firmware nur mV */
function rawKeysHtml(keys) {
  if (!keys.length) return '';
  const raw = (v) => (Number.isFinite(v) && v >= 0 ? n0(v) : '–');
  const rows = keys.slice().reverse().map((k) => `<tr><td>${esc(ago(k.t))}</td><td>${esc(KEY[k.k] ?? k.k)}${Number.isFinite(k.ix) && k.ix >= 0 ? ` (Taste ${int(k.ix + 1)})` : ''}</td>
    <td class="num">${n0(k.l1)}</td><td class="num">${raw(k.r1)}</td><td class="num">${n0(k.l2)}</td><td class="num">${raw(k.r2)}</td>
    <td>${k.r1 === undefined ? '–' : `${k.usb ? 'USB' : 'Akku'}${k.light ? ', nach Light-Sleep' : ''}`}</td><td>${k.w ? esc(k.w) : '–'}</td></tr>`).join('');
  return `<p class="small"><b>Tastendrücke (roh)</b>, neueste zuerst</p>
    <div class="scroll-x"><table class="small"><thead><tr><th>Wann</th><th>Taste</th><th class="num">L1 mV</th><th class="num">L1 roh</th><th class="num">L2 mV</th><th class="num">L2 roh</th><th>Strom</th><th>Wirkung</th></tr></thead><tbody>${rows}</tbody></table></div>
    <small class="muted block">„keine“ = die Leiter wich deutlich vom Ruhewert ab, aber keine Taste wurde erkannt (Grenzen passen nicht). Rohwerte ab Firmware 1.3.1. „Wirkung“ ab Firmware 1.3.2: wie der Druck übernommen wurde, woher das Bild kam und wie lange es bis zum fertigen Bild dauerte; „–“ = ohne Wirkung gemeldet.</small>`;
}

/** Liste „Wirkung der Tastendrücke“ (ab Firmware 1.3.2), neueste zuerst – auch Wecken per Einschaltknopf und verworfene Drücke */
function actsHtml(acts) {
  if (!acts.length) return '';
  return `<p class="small"><b>Wirkung der Tastendrücke</b>, neueste zuerst</p>
    <ul class="small">${acts.map((a) => `<li>${esc(ago(a.t))}: ${esc(a.text)}</li>`).join('')}</ul>`;
}

/** Fern-Schwellen: Zentren je Leiter von Hand (aus den Rohdaten), „frei ab“ leer = automatisch */
function fernHtml(d) {
  if (!d.keys) return '';
  const id = esc(d.id), keys = d.keys.tab?.keys ?? [];
  const list = (l) => keys.filter((k) => k.l === l).map((k) => k.mv).join(', ');
  const fr = d.keys.tab?.free ?? [0, 0];
  return `<details class="small eink-key-fern" data-id="${id}"><summary>Tastengrenzen von Hand setzen</summary>
    <p class="muted small">Zentren in mV aus der Tabelle oben, durch Komma getrennt (Leiter 1 höchstens vier, insgesamt höchstens sechs). Die Grenzen liegen in der Mitte zwischen benachbarten Zentren; „frei ab“ leer = Mitte zwischen oberstem Zentrum und Ruhewert. Zuordnung danach abwechselnd Weiter/Zurück, änderbar unter „Tasten“.</p>
    <label class="small">Leiter 1 <input type="text" inputmode="numeric" data-fern="l1" value="${esc(list(1))}" placeholder="z. B. 5, 1110, 1980, 2560" aria-label="Zentren Leiter 1"></label>
    <label class="small">Leiter 2 <input type="text" inputmode="numeric" data-fern="l2" value="${esc(list(2))}" placeholder="z. B. 5, 1660" aria-label="Zentren Leiter 2"></label>
    <label class="small">frei ab (Leiter 1 / 2) <input type="text" inputmode="numeric" data-fern="f1" value="${fr[0] ? int(fr[0]) : ''}" size="5" aria-label="Frei ab Leiter 1"> / <input type="text" inputmode="numeric" data-fern="f2" value="${fr[1] ? int(fr[1]) : ''}" size="5" aria-label="Frei ab Leiter 2"></label>
    <button type="button" class="btn ghost small" data-ek="keyfern" data-id="${id}">Übernehmen</button>
  </details>`;
}

/** Diagnose (Selbsttest-Berichte, Kennwerte, Tastendrücke, Update-Verlauf) */
export function devDiagHtml(d) {
  const g = d.diag;
  if (!g) return '';
  const kv = g.kv;
  const ota = g.ota;
  return `<details class="eink-dev-opt small"><summary>Diagnose${ota?.blocked ? ' <span class="badge-s">Update</span>' : ''}</summary>
    <p class="muted small">Selbsttest am Gerät: „Zurück“ 5 Sekunden halten (das Gerät ist dafür wach – erst den Einschaltknopf drücken). Das Gerät zeigt Tasten-Spannungen, Akku, WLAN und Speicher und schickt einen Bericht hierher. Jeder Tastendruck im Selbsttest wird mit seinen Spannungen gemessen – so lassen sich die Tasten aus der Ferne einmessen.</p>
    ${ota ? `<p class="small">${ota.rollback ? `Firmware ${esc(ota.v)} lief nicht stabil – das Gerät ist von selbst auf die vorige Version zurückgefallen.` : ota.blocked ? `Update auf ${esc(ota.v)} ist ${int(ota.fails)}-mal fehlgeschlagen.` : `Update ${esc(ota.v)} ausgeliefert, wartet auf die Rückmeldung des Geräts.`}
      ${ota.blocked ? `<button type="button" class="btn ghost small" data-ek="otaretry" data-id="${esc(d.id)}">Update erneut versuchen</button>` : ''}</p>` : ''}
    ${kv ? `<p class="small">Letzter Abruf (${esc(ago(kv.at))}): Akku ${volt(kv.mv)}, ${n0(kv.ma)} mA, ${temp(kv.tc)}${kv.ch ? ', lädt' : ''} · Tasten in Ruhe ${n0(kv.i1)} / ${n0(kv.i2)} mV · WLAN ${n0(kv.wm)} ms, Abruf ${n0(kv.fm)} ms, Zeichnen ${n0(kv.dm)} ms · ${n0(kv.hk)} KB frei${kv.pb ? ' · Teilaktualisierung gestört' : ''}${kv.gl ? ` · Graustufen-Kandidat ${int(kv.gl)}` : ''}</p>` : '<p class="muted small">Noch keine Kennwerte – kommen ab Firmware 1.3.0 mit jedem Abruf.</p>'}
    ${kv && Number.isFinite(kv.r1) ? `<p class="small">Ruhewerte: Leiter 1 ${n0(kv.i1)} mV (roh ${n0(kv.r1)}), Leiter 2 ${n0(kv.i2)} mV (roh ${n0(kv.r2)}) · frei ab ${n0(kv.f1)} / ${n0(kv.f2)} mV · Light-Sleep beim Warten ${kv.ls ? 'an' : 'aus'}${kv.us ? ' · am USB' : ''}</p>` : ''}
    ${rawKeysHtml(g.keys ?? [])}
    ${actsHtml(g.acts ?? [])}
    ${fernHtml(d)}
    ${g.reports?.length ? `<ul class="eink-diag-list">${g.reports.map(reportHtml).join('')}</ul>` : '<p class="muted small">Noch kein Selbsttest-Bericht.</p>'}
    ${g.events?.length ? `<p class="small">Ereignisse: ${g.events.map((e) => `${esc(EVENT[e.kind] ?? e.kind)}${e.v ? ` ${esc(e.v)}` : ''}${Number.isFinite(e.pct) ? ` (${int(e.pct)} %)` : ''} ${esc(ago(e.t))}`).join(' · ')}</p>` : ''}
  </details>`;
}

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

/** Klick „Update erneut versuchen“; true = behandelt */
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
