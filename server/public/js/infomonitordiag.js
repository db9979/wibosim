// Einstellungen › Infomonitor › Gerät: Geräte-Einstellungen und Diagnose (ab Firmware 1.3.0).
// Einstellungen je Gerät (PATCH /api/eink/devices/:id {opt}): Teilaktualisierung (Test), volles Bild alle N Bilder, Diashow am
// Netzteil, Akku-Warnung, Graustufen erlauben. Diagnose: letzte Selbsttest-Berichte, Kennwerte bei jedem Abruf, Tastendrücke
// mit Spannungen (zum Einmessen der Tasten), Update-Verlauf mit „Update erneut versuchen“. Server: eink/devices.js.
import { api } from './net.js';
import { toast } from './ui.js';
import { esc, int, ago } from './util.js';

const SLIDE = [1, 2, 5, 10, 15, 30];
const LOWBATT = [0, 10, 15, 20, 25, 30];
const FULL = [2, 5, 10, 20, 50];
const KEY = { N: 'Weiter', P: 'Zurück', E: 'Einschaltknopf', '-': 'keine' };
const EVENT = { akku: 'Akku-Warnung', update: 'Update installiert', 'update-fehlgeschlagen': 'Update fehlgeschlagen', rueckfall: 'Rückfall auf die vorige Firmware', 'update-erneut': 'Update erneut freigegeben' };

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
    ${g.keys?.length ? `<p class="small">Tastendrücke (neueste zuletzt): ${g.keys.map((k) => `${esc(KEY[k.k] ?? k.k)} ${n0(k.l1)}/${n0(k.l2)}`).join(' · ')} mV</p>` : ''}
    ${g.reports?.length ? `<ul class="eink-diag-list">${g.reports.map(reportHtml).join('')}</ul>` : '<p class="muted small">Noch kein Selbsttest-Bericht.</p>'}
    ${g.events?.length ? `<p class="small">Ereignisse: ${g.events.map((e) => `${esc(EVENT[e.kind] ?? e.kind)}${e.v ? ` ${esc(e.v)}` : ''}${Number.isFinite(e.pct) ? ` (${int(e.pct)} %)` : ''} ${esc(ago(e.t))}`).join(' · ')}</p>` : ''}
  </details>`;
}

/** Änderung an einer Geräte-Einstellung speichern; true = behandelt */
export function onDevOptChange(e, reload) {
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
  if (b.dataset.ek !== 'otaretry') return false;
  try {
    await api(`/api/eink/devices/${encodeURIComponent(b.dataset.id)}`, { method: 'PATCH', body: { otaRetry: true } });
    toast('Das Gerät versucht das Update beim nächsten Abruf erneut.', 'ok');
    await reload();
  } catch (ex) { toast(ex.message, 'err'); }
  return true;
}
