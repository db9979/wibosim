// Admin: Karte „Diagnose-Export“ (Protokoll & Sicherungen → Betrieb). Lädt eine anonymisierte Datei für die Prüfung von
// Balancing und Fehlern herunter bzw. kopiert die Kurzfassung (Prüfbericht, ≤ 15 KB) für den Chat.
// Server: src/routes/diag.js, src/diagnose.js, src/diagsections.js.
import { getToken } from './net.js';
import { toast, openModal } from './ui.js';
import { esc, $ } from './util.js';
import { icon } from './icons.js';

let busy = null;   // 'datei' | 'kurz'
/** Zeitraum der Abschnitte mit Verlauf (Tagesreihen, Tagesschnappschüsse, Zeitreihen): '7' | '30' | 'saison' */
let zeitraum = 'saison';
const ZEITRAEUME = [['7', 'letzte 7 Handelstage'], ['30', 'letzte 30 Handelstage'], ['saison', 'ganze Saison']];

export function diagHtml() {
  return `<div class="diag-card" id="diagCard">${diagBody()}</div>`;
}

function diagBody() {
  const b = (act, ic, label, what) => `<button type="button" class="btn ${act === 'diagDownload' ? '' : 'ghost'} small" data-a="${act}" ${busy ? 'disabled' : ''} ${busy === what ? 'aria-busy="true"' : ''}>${icon(ic)} ${busy === what ? 'Wird erstellt …' : label}</button>`;
  return `<p class="small">Eine Datei für die Entwicklung: Sie zeigt, ob die laufende Saison im Gleichgewicht ist und ob Fehler auftreten. Erstellt in wenigen Sekunden, typisch unter 1 MB.</p>
    <div class="admin-actions"><label class="small" for="diagZeitraum">Zeitraum</label> <select id="diagZeitraum" ${busy ? 'disabled' : ''}>${ZEITRAEUME.map(([v, l]) => `<option value="${v}" ${v === zeitraum ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      ${b('diagDownload', 'archive', 'Herunterladen', 'datei')}${b('diagShort', 'doc', 'Kurzfassung kopieren', 'kurz')}</div>
    <details class="diag-more"><summary>Was ist enthalten – und was nicht?</summary>
      <div class="diag-cols">
        <div><b class="up-t">${icon('check')} Enthalten</b><ul class="small">
          <li>Version, Kalender, Saison, Einstellungen mit Abweichungen vom Standard</li>
          <li>Invarianten (Geld, Bestände, Orderbuch) live geprüft</li>
          <li>Märkte, Konjunktur, Staat, Politik, Bevölkerung, Energie</li>
          <li>Geldströme, Handel, Hebel, Kursursachen, Ereignisse der Saison</li>
          <li>Spieler als Verteilungen und Kürzel (S01 …), Firmen, Rivalen</li>
          <li>RSS-Feeds, Nachrichtenwirkung, Stichprobe der letzten 200 Meldungen</li>
          <li>Kurzbefund oben: rote und gelbe Kennzahlen mit „seit Tag …“</li>
          <li>Tagesreihen im gewählten Zeitraum: je Aktie Schluss, innerer Wert, Market-Maker-Bestand, Unterbrechungen, Schwankung, Umsatz; Nachrichtenbilanz; Konjunktur</li>
          <li>Betrieb: Spieltakt, Speicher, Sicherungen, Versionsverlauf, Fehlerprotokoll, Antwortzeiten</li>
        </ul></div>
        <div><b class="down-t">${icon('lock')} Nicht enthalten</b><ul class="small">
          <li>Namen, E-Mail-Adressen, Passwörter, Anmeldungen, IP-Adressen</li>
          <li>Private Nachrichten, Kommentare, Leserbriefe, Texte von Fehlerberichten</li>
          <li>Push-Abos, Profilbilder, Einladungscodes</li>
          <li>Schlüssel und Zugangsdaten (KI, E-Mail, Energiedaten) – nur „gesetzt“ oder „leer“</li>
        </ul></div>
      </div>
      <p class="muted small">Auswertung: <code>node scripts/diagnose.mjs &lt;datei&gt;</code> im Ordner <code>server</code> (Prüfbericht mit Ampel; zwei Dateien = Vergleich). Jeder Export steht im Audit-Log.</p>
    </details>`;
}
function paint() { const el = $('#diagCard'); if (el) el.innerHTML = diagBody(); }

async function fetchDiag(kurz) {
  const q = new URLSearchParams({ zeitraum, ...(kurz ? { format: 'kurz' } : {}) });
  const res = await fetch(`/api/admin/diagnose?${q}`, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Export fehlgeschlagen');
  return res;
}

export async function diagAction(act) {
  if (busy) return;
  const sel = $('#diagZeitraum')?.value;
  if (ZEITRAEUME.some(([v]) => v === sel)) zeitraum = sel;
  if (act === 'diagDownload') {
    busy = 'datei'; paint();
    try {
      const res = await fetchDiag(false);
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'wibosim-diagnose.json.gz';
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast(`${name} (${Math.max(1, Math.round(blob.size / 1024))} KB) heruntergeladen.`, 'ok', { title: 'Diagnose-Export' });
    } catch (e) { toast(e.message, 'err'); }
    busy = null; paint();
  } else if (act === 'diagShort') {
    busy = 'kurz'; paint();
    try {
      const txt = await (await fetchDiag(true)).text();
      let copied = false;
      try { await navigator.clipboard.writeText(txt); copied = true; } catch { copied = false; }
      if (copied) toast('Kurzfassung in die Zwischenablage kopiert.', 'ok', { title: 'Diagnose-Export' });
      else {
        const m = openModal(`<h2>Kurzfassung</h2><p class="small muted">Kopieren war nicht möglich – bitte den Text markieren und kopieren.</p>
          <label class="sr" for="diagShortTxt">Kurzfassung</label><textarea id="diagShortTxt" class="diag-short" readonly rows="14">${esc(txt)}</textarea>
          <div class="diag-actions"><button type="button" class="btn" data-close>Schließen</button></div>`);
        const ta = m.el.querySelector('#diagShortTxt');
        ta?.focus(); ta?.select();
        m.el.querySelector('[data-close]')?.addEventListener('click', () => m.close());
      }
    } catch (e) { toast(e.message, 'err'); }
    busy = null; paint();
  }
}
