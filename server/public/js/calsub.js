// Kalender abonnieren (iCal) im Dialog „Profil & Einstellungen“: persönliche Adresse /cal/<schlüssel>.ics mit Filtern
// (nur Depot/Watchlist, Arten, Erinnerung), Kopieren, Öffnen per webcal://, Anleitungen für iPhone, Mac, Google, Outlook,
// Thunderbird; „Neuen Schlüssel erzeugen“ macht die alte Adresse ungültig. Server: src/calfeed.js, src/routes/calfeed.js.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, dateY, ago } from './util.js';
import { icon } from './icons.js';
import { copyText } from './invite.js';

const ALARM_LABEL = { 0: 'keine', 5: '5 Minuten vorher', 10: '10 Minuten vorher', 15: '15 Minuten vorher', 30: '30 Minuten vorher', 60: '1 Stunde vorher', 120: '2 Stunden vorher', 1440: '1 Tag vorher' };

/** Platzhalter im Profil-Dialog; der Inhalt wird nachgeladen (bindCalSub) */
export function calSubFieldsetHtml() {
  return `<fieldset class="agent-fs calsub-fs" id="calSubFs"><legend>${icon('calendar')} Kalender abonnieren</legend><div id="calSubBody"><p class="muted small">Lade …</p></div></fieldset>`;
}

/** Abfrage-Teil wie auf dem Server (calfeed.js filterQuery): gleiche Auswahl, gleiche Adresse */
export function calQuery({ nur = [], arten = [], alarm = 0, routine = false }, groups, defaults) {
  const parts = [];
  const n = ['depot', 'watchlist'].filter((x) => nur.includes(x));
  if (n.length) parts.push(`nur=${n.join(',')}`);
  const a = Object.keys(groups).filter((x) => arten.includes(x));
  if (a.join(',') !== defaults.join(',')) parts.push(`arten=${a.join(',')}`);
  if (alarm > 0) parts.push(`alarm=${alarm}`);
  if (alarm > 0 && routine) parts.push('routine=1');
  return parts.join('&');
}

/** @param {HTMLElement} root Dialog */
export function bindCalSub(root) {
  const box = $('#calSubBody', root);
  if (!box) return;
  let st = null;   // Antwort von /api/calfeed
  let sel = null;  // gewählte Filter
  const url = (scheme = location.protocol.replace(':', '')) => {
    if (!st?.token) return '';
    const q = calQuery(sel, st.groups, st.defaults);
    return `${scheme}://${location.host}/cal/${st.token}.ics${q ? `?${q}` : ''}`;
  };
  const render = () => {
    if (!st) return;
    if (!st.enabled) { box.innerHTML = `<p class="muted small">${icon('lock')} Die Spielleitung hat das Kalender-Abo auf diesem Server abgeschaltet.</p>`; return; }
    const intro = `<p class="muted small">Die Termine aus WiBoSim – Quartalszahlen, Hauptversammlungen, Zinsentscheid, Abstimmungen und Wahlen, die Wertung deiner Battles, Saisonende – erscheinen in deiner Kalender-App (iPhone, Mac, Google, Outlook, Thunderbird) und aktualisieren sich von selbst. Nur lesbar: Im Abo stehen öffentliche Termine, keine Kontostände und keine Stückzahlen. Die Adresse ist persönlich – wer sie kennt, sieht deine gewählten Termine.</p>`;
    if (!st.active) {
      box.innerHTML = `${intro}<button type="button" class="btn small" data-cs="create">${icon('calendar')} Kalender-Adresse erzeugen</button>`;
      return;
    }
    const chk = (name, val, on, label) => `<label class="check"><input type="checkbox" data-csf="${name}" value="${esc(val)}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
    box.innerHTML = `${intro}
      <div class="calsub-filter">
        <p class="small"><b>Welche Termine?</b></p>
        ${Object.entries(st.groups).map(([k, l]) => chk('arten', k, sel.arten.includes(k), l)).join('')}
        <p class="small"><b>Termine zu einzelnen Werten</b> <span class="muted">(ohne Häkchen: alle Werte; Zinsentscheid, Politik und Saison gelten immer)</span></p>
        ${chk('nur', 'depot', sel.nur.includes('depot'), 'nur Werte in meinem Depot')}
        ${chk('nur', 'watchlist', sel.nur.includes('watchlist'), 'nur Werte auf meiner Watchlist')}
        <div class="field"><label for="csAlarm">Erinnerung</label><select id="csAlarm" data-csf="alarm">${st.alarms.map((m) => `<option value="${m}" ${sel.alarm === m ? 'selected' : ''}>${esc(ALARM_LABEL[m] ?? `${m} Minuten vorher`)}</option>`).join('')}</select></div>
        ${chk('routine', '1', sel.routine, 'Erinnerung auch bei Routineterminen (Auktionen, Konjunkturdaten, Ex-Tage)')}
      </div>
      <p class="small"><b>Deine Kalender-Adresse</b></p>
      <div class="copy-row"><code class="copy-code" id="csUrl">${esc(url())}</code>
        <button type="button" class="btn small" data-cs="copy">${icon('link')} Adresse kopieren</button>
        <a class="btn ghost small" id="csOpen" href="${esc(url('webcal'))}">${icon('calendar')} In Kalender-App öffnen</a></div>
      <p class="muted small">Erzeugt ${dateY(st.created)} · ${st.used ? `zuletzt abgerufen ${ago(st.used)}` : 'noch nicht abgerufen'}. Änderst du die Auswahl, ändert sich die Adresse – im Kalender dann neu abonnieren.</p>
      <details class="agent-setup"><summary>So abonnierst du den Kalender</summary>
        <ul class="small calsub-howto">
          <li><b>iPhone/iPad:</b> „In Kalender-App öffnen“ tippen und „Abonnieren“ bestätigen. Oder Adresse kopieren, dann in der Kalender-App unten „Kalender“ › „Kalender hinzufügen“ › „Kalenderabonnement hinzufügen“ – bzw. Einstellungen › Apps › Kalender › Accounts › Account hinzufügen › Andere › „Kalenderabo hinzufügen“.</li>
          <li><b>Mac (Kalender):</b> Ablage › „Neues Kalenderabonnement …“, Adresse einfügen, Aktualisierung z. B. „Jede Stunde“ wählen.</li>
          <li><b>Google Kalender (im Browser):</b> links bei „Weitere Kalender“ auf „+“ › „Per URL“, Adresse einfügen. Google aktualisiert Abos nur alle paar Stunden bis einmal am Tag – kurzfristige Änderungen kommen dort spät an.</li>
          <li><b>Outlook:</b> Kalender › „Kalender hinzufügen“ › „Aus dem Internet abonnieren“ (Outlook im Web) bzw. „Internetkalender hinzufügen“, Adresse einfügen.</li>
          <li><b>Thunderbird:</b> Kalender › „Neuer Kalender …“ › „Im Netzwerk“, Adresse einfügen, Format iCalendar (ICS).</li>
        </ul>
      </details>
      <div class="calsub-actions">
        <button type="button" class="btn ghost small" data-cs="renew">${icon('refresh')} Neuen Schlüssel erzeugen</button>
        <button type="button" class="btn sell small" data-cs="revoke">Abo beenden</button>
      </div>`;
  };
  const refreshUrl = () => {
    const u = $('#csUrl', box), o = $('#csOpen', box);
    if (u) u.textContent = url();
    if (o) o.setAttribute('href', url('webcal'));
  };
  const load = async () => {
    try {
      st = await api('/api/calfeed', { feedback: false });
      sel ??= { nur: [], arten: [...st.defaults], alarm: 0, routine: false };
      render();
    } catch (e) { box.innerHTML = `<p class="err-line">${esc(e.message)}</p>`; }
  };
  box.addEventListener('change', (e) => {
    const f = e.target.closest('[data-csf]');
    if (!f || !sel) return;
    const k = f.dataset.csf;
    if (k === 'alarm') sel.alarm = Number(f.value) || 0;
    else if (k === 'routine') sel.routine = f.checked;
    else sel[k] = f.checked ? [...new Set([...sel[k], f.value])] : sel[k].filter((x) => x !== f.value);
    refreshUrl();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cs]');
    if (!b) return;
    const a = b.dataset.cs;
    if (a === 'copy') {
      const ok = await copyText(url());
      toast(ok ? 'Kalender-Adresse kopiert.' : 'Kopieren nicht möglich – bitte markieren und von Hand kopieren.', ok ? 'ok' : 'warn');
    } else if (a === 'create' || a === 'renew') {
      if (a === 'renew' && !(await ask({ title: 'Neuen Schlüssel erzeugen?', text: 'Die bisherige Kalender-Adresse wird sofort ungültig. Abos mit der alten Adresse zeigen keine neuen Termine mehr – dort bitte mit der neuen Adresse neu abonnieren.', ok: 'Neuen Schlüssel erzeugen', danger: true }))) return;
      b.disabled = true;
      try {
        st = await api('/api/calfeed', { method: 'POST' });
        render();
        toast(a === 'renew' ? 'Neuer Schlüssel erzeugt – die alte Adresse gilt nicht mehr.' : 'Kalender-Adresse erzeugt.', 'ok');
      } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'revoke') {
      if (!(await ask({ title: 'Kalender-Abo beenden?', text: 'Die Kalender-Adresse wird sofort ungültig. In deiner Kalender-App bleibt das Abo stehen, bekommt aber keine Termine mehr – dort am besten auch entfernen.', ok: 'Abo beenden', danger: true }))) return;
      try { st = await api('/api/calfeed', { method: 'DELETE' }); render(); toast('Kalender-Abo beendet.', 'ok'); } catch (ex) { toast(ex.message, 'err'); }
    }
  });
  load();
}
