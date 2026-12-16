// Admin-Menü: Karte „reMarkable“ unter Betrieb – Kopplungen je Zustand und Gerät, Versand, Wiederholungen und Fehler je
// Art seit dem Start, Voraussetzungen (Schlüssel WIBOSIM_SECRET_KEY, Programm rmapi). Keine Spieler, keine Zugangsdaten.
// Server: src/remarkable/service.js adminView, GET /api/admin/remarkable. Eigenständig wie adminpush.js (data-rma).
import { api } from './net.js';
import { esc, int } from './util.js';

let st = null, err = '';

const KIND = { abgelaufen: 'Kopplung abgelaufen', netz: 'Cloud nicht erreichbar', zeit: 'Zeitüberschreitung', fehlt: 'Programm fehlt', code: 'Einmalcode ungültig', fehler: 'sonstige' };

export function remarkableAdminHtml() {
  setTimeout(load, 0);
  return `<div class="rm-adm" aria-live="polite">${body()}</div>`;
}

function body() {
  const head = '<div class="admin-actions"><button type="button" class="btn ghost small" data-rma="reload">Status neu laden</button></div>';
  if (err) return `${head}<p class="err-line">${esc(err)}</p>`;
  if (!st) return `${head}<p class="muted small">Status wird geladen …</p>`;
  const s = st.seitStart;
  const kinds = Object.entries(s.fehlerArten ?? {}).filter(([, n]) => n).map(([k, n]) => `${esc(KIND[k] ?? k)}: ${int(n)}`).join(' · ');
  const ok = (b, yes, no) => (b ? `<span class="up">${yes}</span>` : `<span class="down">${no}</span>`);
  return `${head}
    <div class="kpis" style="margin-top:10px">
      <div><small>Kopplungen</small><b>${int(st.kopplungen)}</b><small>${int(st.aktiv)} aktiv · ${int(st.abgelaufen)} abgelaufen</small></div>
      <div><small>Übertragen</small><b>${int(s.versendet)}</b><small>seit Start · ${int(s.vorschau)} Vorschauen</small></div>
      <div><small>Fehler</small><b class="${s.fehler ? 'down' : ''}">${int(s.fehler)}</b><small>${int(s.wiederholt)} wiederholt · ${int(s.aufgegeben)} aufgegeben</small></div>
      <div><small>Warteschlange</small><b>${int(st.warteschlange)}</b><small>${st.laeuft ? 'überträgt gerade' : 'ruht'}</small></div>
    </div>
    <dl class="kv">
      <dt>Zustand</dt><dd>${ok(st.enabled, 'eingeschaltet', 'abgeschaltet')} · Schlüssel ${ok(st.secretReady, 'eingerichtet', 'fehlt (WIBOSIM_SECRET_KEY in .env)')} · Programm ${ok(st.program, 'vorhanden', 'fehlt (rmapi)')}</dd>
      <dt>Ausgaben</dt><dd>Morgenausgabe ${int(st.morgenausgabe)} · Wochenplan ${int(st.wochenplan)} · Geräte: ${Object.entries(st.geraete ?? {}).map(([k, n]) => `${esc(k)} ${int(n)}`).join(', ')}</dd>
      ${st.eingeschaltet ? `<dt>Weitere Unterlagen</dt><dd>Abendbericht ${int(st.eingeschaltet.abend)} · Wochenbericht ${int(st.eingeschaltet.wochenbericht)} · Prospekt ${int(st.eingeschaltet.prospekt)} · HV ${int(st.eingeschaltet.hv)} · Vorstand ${int(st.eingeschaltet.vorstand)} · Mappe automatisch ${int(st.eingeschaltet.mappeAuto)}</dd>
      <dt>Tagesgrenze</dt><dd>${int(st.tagesgrenze)} Sendungen je Spieler · ${int(s.gedrosselt)} gedrosselt seit Start · PDF-Satz max. ${int(s.satzMaxMs)} ms</dd>` : ''}
      ${st.kopplungen && st.keyMatches < st.kopplungen ? `<dt>Schlüssel gewechselt</dt><dd class="down">${int(st.kopplungen - st.keyMatches)} Kopplungen passen nicht zum aktuellen Schlüssel – diese Spieler müssen neu koppeln.</dd>` : ''}
      ${st.formulare ? `<dt>Rückkanal</dt><dd>Formulare: ${Object.entries(st.formulare).map(([k, n]) => `${esc(k)} ${int(n)}`).join(', ') || 'keine'} · offene Vorschläge ${int(st.vorschlaegeOffen ?? 0)} · abgeholt ${int(s.abgeholt ?? 0)} (heruntergeladen ${int(s.heruntergeladen ?? 0)}, unverändert ${int(s.unveraendert ?? 0)}) · bestätigt ${int(s.bestaetigt ?? 0)} · verfallen ${int(s.verfallen ?? 0)} · Tagebuchseiten ${int(s.tagebuchSeiten ?? 0)} · nicht lesbar ${int(s.dokFehler ?? 0)}<br>Formulare des Tages eingeschaltet ${int(st.formulareTaeglich ?? 0)} · Abholen zu festen Zeiten ${int(s.abholTermine ?? 0)} · Unterordner: umgestellt ${int(st.ordnerUmgestellt ?? 0)}, verschoben ${int(s.verschoben ?? 0)}, nach Erledigt ${int(s.erledigtVerschoben ?? 0)}</dd>` : ''}
      ${kinds ? `<dt>Fehler nach Art</dt><dd class="small">${kinds}</dd>` : ''}
    </dl>
    <p class="muted small">Inoffizielle Schnittstelle der reMarkable-Cloud über rmapi. Der Pi braucht Zugang zu den Servern von reMarkable (docs/REMARKABLE.md). Fehler dort stören das Spiel nicht.</p>`;
}

function paint() { for (const el of document.querySelectorAll('.rm-adm')) el.innerHTML = body(); }

async function load() {
  try { st = await api('/api/admin/remarkable'); err = ''; } catch (e) { err = e.message; }
  paint();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rma]');
  if (!b) return;
  e.preventDefault();
  load();
});
