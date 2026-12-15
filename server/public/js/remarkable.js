// reMarkable koppeln (Dialog „Profil & Einstellungen“, Selten gebraucht): Anleitung, Einmalcode, Zustand, Morgenausgabe
// „Wiborischer Kurier“ und Wochenplan an/aus mit Uhrzeit, Gerät, Aufbewahren, Testversand, Vorschau als PDF, Entkoppeln.
// Server: src/remarkable/service.js, src/routes/remarkable.js. Das Token der reMarkable-Cloud sieht der Browser nie.
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, ago } from './util.js';
import { icon } from './icons.js';

/** Platzhalter im Profil-Dialog; der Inhalt wird nachgeladen (bindRemarkable) */
export function remarkableFieldsetHtml() {
  return `<fieldset class="agent-fs rm-fs" id="rmFs"><legend>${icon('reader')} reMarkable koppeln</legend><div id="rmBody"><p class="muted small">Lade …</p></div></fieldset>`;
}

const KIND = { kurier: 'Morgenausgabe', woche: 'Wochenplan' };

/** @param {HTMLElement} root Dialog */
export function bindRemarkable(root) {
  const box = $('#rmBody', root);
  if (!box) return;
  let st = null;
  const pendingText = () => (st.pending ?? []).map((j) => `${j.test ? 'Testversand' : KIND[j.kind]}${j.running ? ' wird gerade übertragen' : j.tries ? ` – neuer Versuch ${j.at ? `in ${Math.max(1, Math.round((j.at - Date.now()) / 60_000))} Min.` : 'gleich'}` : ' wartet'}`).join(' · ');
  const render = () => {
    if (!st) return;
    const intro = `<p class="muted small">Jeden Handelstag liegt morgens der <b>Wiborische Kurier</b> auf deinem reMarkable – deine persönliche Zeitung mit Depot, Merkliste, Top-Meldungen, Kursursachen, Terminen und Coach-Tipp. Montags kommt der <b>Wochenplan</b> mit Platz für Notizen dazu. Gemacht für den Paper Pro Move (Farbe), lesbar auch auf reMarkable 2 und Paper Pro.</p>`;
    const preview = `<div class="calsub-actions"><button type="button" class="btn ghost small" data-rm="preview" data-kind="kurier">${icon('doc')} Vorschau Morgenausgabe</button>
      <button type="button" class="btn ghost small" data-rm="preview" data-kind="woche">${icon('calendar')} Vorschau Wochenplan</button></div>`;
    if (!st.available && !st.paired) {
      box.innerHTML = `${intro}<p class="muted small">${icon('lock')} ${esc(st.reason)}</p>${preview}`;
      return;
    }
    if (!st.paired) {
      box.innerHTML = `${intro}
        <ol class="small rm-steps">
          <li>Auf <a href="${esc(st.connectUrl)}" target="_blank" rel="noopener noreferrer">my.remarkable.com › Gerät verbinden › Browser</a> anmelden und einen <b>Einmalcode</b> holen (8 Zeichen, gilt nur kurz).</li>
          <li>Code hier eingeben und „Koppeln“ drücken. Fertig – die Ausgaben landen im Ordner „${esc(st.folder)}“.</li>
        </ol>
        <div class="inline-form"><label class="sr" for="rmCode">Einmalcode</label><input id="rmCode" autocomplete="one-time-code" inputmode="text" maxlength="8" placeholder="z. B. abcd1234" spellcheck="false" autocapitalize="off">
          <button type="button" class="btn small" data-rm="pair">${icon('link')} Koppeln</button></div>
        <p class="muted small">Die Verbindung läuft über die reMarkable-Cloud. Dafür nutzt WiBoSim eine inoffizielle Schnittstelle – sie kann sich ändern; je nach Konto ist ein Connect-Abo nötig. Der Zugang wird verschlüsselt gespeichert und nie angezeigt.</p>
        ${preview}`;
      return;
    }
    const p = st.prefs;
    const kindRow = (k, hint) => `<div class="rm-kind"><label class="check"><input type="checkbox" data-rmp="${k}.on" ${p[k].on ? 'checked' : ''}> ${esc(KIND[k])}</label>
      <label class="rm-time">um <input type="time" data-rmp="${k}.time" value="${esc(p[k].time)}" step="300" aria-label="${esc(KIND[k])}: Uhrzeit"></label><span class="muted small">${esc(hint)}</span></div>`;
    const tone = st.state === 'ok' ? 'up' : 'down';
    box.innerHTML = `${intro}
      <p class="small"><b>Zustand:</b> <span class="${tone}">${esc(st.stateText)}</span>${st.pairedAt ? ` <span class="muted">· gekoppelt ${esc(ago(st.pairedAt))}</span>` : ''}</p>
      ${st.sent ? `<p class="muted small">Zuletzt übertragen: „${esc(st.sent.name)}“ ${esc(ago(st.sent.at))}${st.sent.test ? ' (Test)' : ''}.</p>` : ''}
      ${st.pending?.length ? `<p class="muted small">${esc(pendingText())}</p>` : ''}
      ${st.state === 'abgelaufen' ? `<p class="small">Hole auf <a href="${esc(st.connectUrl)}" target="_blank" rel="noopener noreferrer">my.remarkable.com</a> einen neuen Einmalcode:</p>
        <div class="inline-form"><label class="sr" for="rmCode">Einmalcode</label><input id="rmCode" autocomplete="one-time-code" maxlength="8" placeholder="Einmalcode" spellcheck="false" autocapitalize="off"><button type="button" class="btn small" data-rm="pair">${icon('link')} Neu koppeln</button></div>` : ''}
      <div class="rm-prefs">
        <p class="small"><b>Was kommt wann?</b> <span class="muted">(Uhrzeit der Börse, ${esc(st.tz)})</span></p>
        ${kindRow('kurier', `an Handelstagen – Eröffnung ${st.openTime}`)}
        ${kindRow('woche', 'montags')}
        <div class="field"><label for="rmDev">Gerät</label><select id="rmDev" data-rmp="dev">${st.devices.map((d) => `<option value="${esc(d.id)}" ${p.dev === d.id ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="rmKeep">Aufbewahren</label><select id="rmKeep" data-rmp="keep">${[3, 5, 7, 10, 14, 30].map((n) => `<option value="${n}" ${p.keep === n ? 'selected' : ''}>die letzten ${n} Ausgaben</option>`).join('')}</select></div>
        <p class="muted small">Ordner auf dem Gerät: „${esc(st.folder)}“. Ältere Ausgaben räumt WiBoSim selbst weg – nur eigene, andere Dokumente im Ordner bleiben unberührt.</p>
      </div>
      <div class="calsub-actions">
        <button type="button" class="btn small" data-rm="test" ${st.state === 'abgelaufen' ? 'disabled' : ''}>${icon('go')} Jetzt testweise senden</button>
        <button type="button" class="btn ghost small" data-rm="preview" data-kind="kurier">${icon('doc')} Vorschau Morgenausgabe</button>
        <button type="button" class="btn ghost small" data-rm="preview" data-kind="woche">${icon('calendar')} Vorschau Wochenplan</button>
        <button type="button" class="btn sell small" data-rm="unpair">Entkoppeln</button>
      </div>
      <p class="muted small">Termine im Kalender des Handys: unter „Kalender abonnieren“ (der Paper Pro Move kann über die reMarkable-Cloud keine Kalender abonnieren – dafür gibt es den Wochenplan).</p>`;
  };
  const load = async () => {
    try { st = await api('/api/remarkable', { feedback: false }); render(); } catch (e) { box.innerHTML = `<p class="err-line">${esc(e.message)}</p>`; }
  };
  let poll = null;
  const follow = () => {
    clearTimeout(poll);
    let n = 0;
    const step = async () => {
      if (!box.isConnected || ++n > 40) return;
      await load();
      if (st?.pending?.length) poll = setTimeout(step, 3000);
    };
    poll = setTimeout(step, 2000);
  };
  const save = async (patch) => {
    try { st = await api('/api/remarkable/prefs', { method: 'PUT', body: patch }); render(); toast('Gespeichert.', 'ok', { ms: 1500 }); } catch (e) { toast(e.message, 'err'); load(); }
  };
  box.addEventListener('change', (e) => {
    const f = e.target.closest('[data-rmp]');
    if (!f || !st?.paired) return;
    const [k, sub] = f.dataset.rmp.split('.');
    if (k === 'dev') save({ dev: f.value });
    else if (k === 'keep') save({ keep: Number(f.value) });
    else if (sub === 'on') save({ [k]: { on: f.checked } });
    else if (sub === 'time' && /^\d{2}:\d{2}$/.test(f.value)) save({ [k]: { time: f.value } });
  });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'rmCode') { e.preventDefault(); $('[data-rm="pair"]', box)?.click(); } });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    const a = b.dataset.rm;
    if (a === 'pair') {
      const code = String($('#rmCode', box)?.value ?? '').trim().toLowerCase();
      if (!/^[a-z0-9]{8}$/.test(code)) { toast('Der Einmalcode hat 8 Zeichen (Buchstaben und Ziffern).', 'warn'); return; }
      b.disabled = true;
      try { st = await api('/api/remarkable/pair', { method: 'POST', body: { code } }); render(); toast('reMarkable gekoppelt.', 'ok'); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'test') {
      b.disabled = true;
      try { st = await api('/api/remarkable/test', { method: 'POST' }); render(); toast('Wird übertragen – das dauert meist unter einer Minute.', 'ok'); follow(); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'preview') {
      // Fenster sofort öffnen (sonst blockt der Browser es nach dem await), dann zur einmaligen Adresse
      const w = window.open('about:blank', '_blank');
      try {
        const r = await api('/api/remarkable/preview', { method: 'POST', body: { kind: b.dataset.kind, dev: st?.prefs?.dev }, feedback: false });
        if (w) w.location.href = r.url; else location.assign(r.url);
      } catch (ex) { w?.close(); toast(ex.message, 'err'); }
    } else if (a === 'unpair') {
      if (!(await ask({ title: 'reMarkable entkoppeln?', text: 'WiBoSim löscht den Zugang zur reMarkable-Cloud und schickt keine Ausgaben mehr. Bereits übertragene Ausgaben bleiben auf dem Gerät. Auf my.remarkable.com kannst du die Verbindung („desktop-linux“) zusätzlich entfernen.', ok: 'Entkoppeln', danger: true }))) return;
      try { st = await api('/api/remarkable', { method: 'DELETE' }); render(); toast('reMarkable entkoppelt.', 'ok'); } catch (ex) { toast(ex.message, 'err'); }
    }
  });
  load();
}
