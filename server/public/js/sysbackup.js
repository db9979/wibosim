// Admin-Menü (Team Betrieb): Sicherung außer Haus (NAS/USB) und Warnungen zu Speicherplatz und Datenbankwachstum.
// Server: src/backupsync.js, Endpunkte /api/admin/backupsync[/run|/verify]; Warnungen kommen auch mit der Übersicht.
import { api } from './net.js';
import { toast } from './ui.js';
import { esc, $$, int, num, when } from './util.js';
import { icon } from './icons.js';

let st = null, err = '', busy = '', verified = null;
const mb = (b) => (!Number.isFinite(b) ? '–' : b < 1e9 ? `${int(Math.round(b / 1e6))} MB` : `${num(b / 1e9, 1)} GB`);
const freeTxt = (d) => (d ? `${mb(d.free)} frei` : 'nicht lesbar');
const freePct = (d) => (d?.total ? `${num((d.free / d.total) * 100, 0)} % von ${mb(d.total)}` : '');

/** Warnungen als Hinweiskasten (Übersicht und Sicherungsbereich); leer = nichts */
export function sysWarnHtml(list) {
  if (!list?.length) return '';
  return `<div class="sys-warn" role="status"><h2 class="sys-warn-h">${icon('warn')} Betrieb: ${list.length === 1 ? 'eine Warnung' : `${int(list.length)} Warnungen`}</h2>
    <ul>${list.map((w) => `<li class="sys-warn-${w.level === 'bad' ? 'bad' : 'warn'}">${esc(w.text)}</li>`).join('')}</ul></div>`;
}

export function sysBackupHtml() { return `<div class="sys-bk" aria-live="polite">${body()}</div>`; }

function body() {
  const dis = busy ? 'disabled aria-busy="true"' : '';
  const head = `<div class="admin-actions" style="margin-top:12px">
    <button type="button" class="btn ghost" data-a="sysBkRun" ${dis}>${icon('refresh')} ${busy === 'run' ? 'Kopiere …' : 'Jetzt kopieren'}</button>
    <button type="button" class="btn ghost small" data-a="sysBkVerify" ${dis}>${busy === 'verify' ? 'Prüfe …' : 'Kopien prüfen'}</button>
    <button type="button" class="btn ghost small" data-a="sysBkProbe" ${dis}>${busy === 'probe' ? 'Probe läuft …' : 'Jetzt prüfen'}</button>
    <button type="button" class="btn ghost small" data-a="sysBkStatus">Status neu laden</button></div>`;
  if (err) return `${head}<p class="err-line">${esc(err)}</p>`;
  if (!st) return `${head}<p class="muted small">Status wird geladen …</p>`;
  const l = st.last, ok = st.lastOk;
  const ver = new Map((verified ?? []).map((v) => [v.name, v.ok]));
  const verTxt = (n) => (!ver.has(n) ? '' : ver.get(n) === true ? '<span class="up">Prüfsumme stimmt</span>' : ver.get(n) === false ? '<span class="down">beschädigt</span>' : '<span class="muted">ohne Prüfsumme</span>');
  const g = st.db.growthPerDay;
  return `${head}
    ${sysWarnHtml(st.warnings)}
    <div class="kpis" style="margin-top:10px">
      <div><small>Zielordner</small><b class="small sys-path">${st.dir ? esc(st.dir) : 'nicht eingestellt'}</b><small>${st.dir ? (st.problem ? '<span class="down">nicht bereit</span>' : 'bereit') : 'Einstellungen → Datenpflege'}</small></div>
      <div><small>Letzte Kopie</small><b>${ok ? when(ok.ts) : '–'}</b><small>${ok ? `${esc(ok.file)} · ${mb(ok.size)} · ${int(ok.ms)} ms` : 'noch keine'}</small></div>
      <div><small>SD-Karte (Daten)</small><b>${freeTxt(st.disk.data)}</b><small>${freePct(st.disk.data)}</small></div>
      <div><small>Ziel</small><b>${st.disk.target ? freeTxt(st.disk.target) : '–'}</b><small>${freePct(st.disk.target)}${st.disk.sameDisk ? ' · gleicher Datenträger wie die Daten' : ''}</small></div>
      <div><small>Datenbank</small><b>${mb(st.db.size)}</b><small>${g == null ? 'Wachstum: noch zu wenig Daten' : `≈ ${num(g / 1e6, 1)} MB je Tag`}</small></div>
    </div>
    ${st.hint ? `<p class="muted small">${esc(st.hint)}. Die tägliche Sicherung liegt nur im Datenverzeichnis auf dem Pi. Zum Einrichten einen Zielordner (NAS oder USB-Stick) unter Einstellungen → Datenpflege → Sicherung außer Haus eintragen, Anleitung in docs/BETRIEB.md.</p>` : ''}
    ${st.dir && l && !l.ok ? `<p class="muted small">Letzter Versuch ${when(l.ts)} ohne Erfolg (Grund siehe Warnung oben).</p>` : ''}
    ${st.copies.length ? `<div class="scroll-x"><table class="small"><caption class="sr">Kopien im Zielordner</caption><thead><tr><th>Kopie</th><th class="num">Größe</th><th class="num">Zeit</th><th>SHA-256</th><th><span class="sr">Prüfung</span></th></tr></thead><tbody>
      ${st.copies.map((c) => `<tr><td class="num">${esc(c.name)}</td><td class="num">${mb(c.size)}</td><td class="num">${when(c.ts)}</td><td><code class="sys-sha" title="${esc(c.sha256 ?? '')}">${c.sha256 ? esc(c.sha256.slice(0, 12)) : '–'}</code></td><td>${verTxt(c.name)}</td></tr>`).join('')}</tbody></table></div>` : st.dir ? '<p class="muted small">Noch keine Kopien im Zielordner.</p>' : ''}
    ${probeHtml(st.probe)}
    <p class="muted small">Nach jeder täglichen Sicherung wird die neueste Datei in den Zielordner kopiert, vom Ziel zurückgelesen und mit SHA-256 geprüft (Datei „….sha256“ daneben, prüfbar mit <code>sha256sum -c</code>). Es bleiben die letzten ${int(st.keep)} Kopien. Einbinden eines NAS im Docker-Container: siehe docs/BETRIEB.md.</p>`;
}

// ---------------------------------------------------------------- Wiederherstellungsprobe (Team Wache, src/restoreprobe.js)
const SRC = { extern: 'Kopie außer Haus', lokal: 'lokale Sicherung' };
const CNT = [['orders', 'Orders'], ['fills', 'Journal'], ['daily_bars', 'Tagesbalken']];
function probeHtml(p) {
  if (!p) return '';
  const l = p.last, ok = p.lastOk;
  const state = !p.enabled ? '<span class="badge-s">aus</span>' : p.running ? '<span class="badge-s halt">läuft</span>'
    : !l ? '<span class="badge-s">noch nie</span>' : l.ok ? '<span class="badge-s earn">bestanden</span>' : '<span class="badge-s short">fehlgeschlagen</span>';
  const r = l?.ok ? l : ok;
  const next = !p.enabled ? 'ausgeschaltet' : typeof p.next === 'number' ? `nächste ${when(p.next)}` : (p.next ?? '');
  return `<section class="sys-probe" aria-label="Wiederherstellungsprobe">
    <h3 class="sys-probe-h">${icon('shield-check')} Wiederherstellungsprobe ${state}</h3>
    ${st.hint ? `<p class="muted small">${esc(st.hint)}. Die tägliche Sicherung liegt nur im Datenverzeichnis auf dem Pi. Zum Einrichten einen Zielordner (NAS oder USB-Stick) unter Einstellungen → Datenpflege → Sicherung außer Haus eintragen, Anleitung in docs/BETRIEB.md.</p>` : ''}
    ${st.dir && l && !l.ok ? `<p class="err-line small">${when(l.ts)}: ${esc(l.error ?? 'Fehler')}</p>` : ''}
    ${r ? `<div class="kpis sys-probe-kpis">
      <div><small>Geprüft</small><b>${when(r.ts)}</b><small>${esc(SRC[r.source] ?? r.source ?? '')} · ${esc(r.file ?? '')}</small></div>
      <div><small>Integrität</small><b class="${r.integrity === 'ok' ? 'up' : 'down'}">${r.integrity === 'ok' ? 'in Ordnung' : esc(r.integrity ?? '–')}</b><small>Prüfsumme ${r.steps?.checksum ? 'stimmt' : '–'} · ${int(r.ms)} ms</small></div>
      <div><small>Spielstand</small><b>${r.game?.day ? `Tag ${int(r.game.day)}` : '–'}</b><small>${r.game?.season ? `Saison ${int(r.game.season)} · ` : ''}${int(r.game?.humans ?? 0)} Spieler, ${int(r.game?.stocks ?? 0)} Werte</small></div>
      <div><small>Tabellen</small><b>${int(r.counts?.players ?? 0)} Konten</b><small>${CNT.map(([k, n]) => `${int(r.counts?.[k] ?? 0)} ${n}`).join(' · ')}</small></div>
    </div>` : '<p class="muted small">Noch keine Probe gelaufen.</p>'}
    <p class="muted small">Alle ${int(p.everyDays)} Tage bei geschlossener Börse (${esc(next)}): ${p.source ? `${esc(SRC[p.source.kind])} ${esc(p.source.name)}` : 'neueste Sicherung'} in einen temporären Ordner kopieren, Prüfsumme vergleichen, mit SQLite öffnen, Integrität prüfen, Tabellen zählen und den Spielstand probeweise laden – der laufende Server bleibt unberührt.</p>
  </section>`;
}

function paint() { for (const el of $$('.sys-bk')) el.innerHTML = body(); }

export async function loadSysBackup() {
  try { st = await api('/api/admin/backupsync'); err = ''; } catch (e) { err = e.message; }
  paint();
}

/** Klick-Aktionen (data-a="sysBk…") */
export async function sysBackupAction(act) {
  if (act === 'sysBkStatus') return loadSysBackup();
  if (busy) return;
  busy = act === 'sysBkRun' ? 'run' : act === 'sysBkProbe' ? 'probe' : 'verify';
  paint();
  try {
    if (act === 'sysBkProbe') {
      const r = await api('/api/admin/restoreprobe/run', { method: 'POST' });
      st = r.view;
      if (r.run.ok) toast(`${r.run.file}: Integrität in Ordnung, ${int(r.run.counts?.players ?? 0)} Konten, Tag ${int(r.run.game?.day ?? 0)} (${int(r.run.ms)} ms).`, 'ok', { title: 'Wiederherstellungsprobe bestanden' });
      else toast(r.run.error, 'err', { title: 'Wiederherstellungsprobe fehlgeschlagen' });
    } else if (act === 'sysBkRun') {
      const r = await api('/api/admin/backupsync/run', { method: 'POST' });
      st = r.view;
      if (r.run.ok) toast(`${r.run.file} kopiert und geprüft (${mb(r.run.size)}).`, 'ok', { title: 'Sicherung außer Haus' });
      else if (r.run.notSetUp) toast(r.run.error, 'info', { title: 'Sicherung außer Haus' });
      else toast(r.run.error, 'err', { title: 'Kopie fehlgeschlagen' });
    } else {
      const r = await api('/api/admin/backupsync/verify', { method: 'POST' });
      st = r.view; verified = r.verify;
      const bad = r.verify.filter((v) => v.ok === false).length;
      toast(bad ? `${int(bad)} Kopien beschädigt.` : `${int(r.verify.length)} Kopien geprüft.`, bad ? 'err' : 'ok');
    }
    err = '';
  } catch (e) { toast(e.message, 'err'); }
  busy = '';
  paint();
}
