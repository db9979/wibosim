// reMarkable koppeln (Dialog „Profil & Einstellungen“, Selten gebraucht): Anleitung, Einmalcode, Zustand, Morgenausgabe
// „Wiborischer Kurier“, Wochenplan und die weiteren Unterlagen an/aus (mit Uhrzeit), Gerät, Aufbewahren, Tagesgrenze,
// Testversand, Vorschau als PDF, Handbuch senden, Entkoppeln. Dazu der Knopf „Auf reMarkable senden“ (Analystenmappe) für
// die Wertpapier-Seite (rmSendBtn).
// Server: src/remarkable/service.js, src/routes/remarkable.js. Das Token der reMarkable-Cloud sieht der Browser nie.
import { S, changed } from './state.js';
import { api } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, ago } from './util.js';
import { icon } from './icons.js';
import './rmback.js';   // „Vom reMarkable“: Formulare zum Ankreuzen, Vorschläge bestätigen, Tagebuch (data-act="rmBack")

/** Platzhalter im Profil-Dialog; der Inhalt wird nachgeladen (bindRemarkable) */
export function remarkableFieldsetHtml() {
  return `<fieldset class="agent-fs rm-fs" id="rmFs"><legend>${icon('reader')} reMarkable koppeln</legend><div id="rmBody"><p class="muted small">Lade …</p></div></fieldset>`;
}

const KIND = {
  kurier: 'Morgenausgabe', woche: 'Wochenplan', abend: 'Abendbericht', wochenbericht: 'Wochenbericht', mappe: 'Analystenmappe',
  prospekt: 'Börsenprospekt', hv: 'HV-Einladung', vorstand: 'Vorstandsmappe', handbuch: 'Handbuch',
};
/** Vorschau-Auswahl (Handbuch: EPUB zum Herunterladen) */
const PREVIEW = ['kurier', 'woche', 'abend', 'wochenbericht', 'mappe', 'prospekt', 'hv', 'vorstand', 'handbuch'];
const previewHtml = () => `<div class="inline-form rm-preview"><label class="sr" for="rmPrevKind">Vorschau für</label>
  <select id="rmPrevKind">${PREVIEW.map((k) => `<option value="${k}">${esc(KIND[k])}</option>`).join('')}</select>
  <button type="button" class="btn ghost small" data-rm="preview">${icon('doc')} Vorschau öffnen</button></div>`;

/** Kopplung im Profil nachführen: Der Knopf „Auf reMarkable senden“ erscheint nur mit gekoppeltem Gerät */
function setPaired(on) { if (S.profile && !!S.profile.rmPaired !== on) { S.profile = { ...S.profile, rmPaired: on }; changed('profile'); } }
let sendBound = false;
/** Knopf „Auf reMarkable senden“ für die Wertpapier-Seite (Analystenmappe der Aktie; zählt zur Tagesgrenze) */
export function rmSendBtn(sym) {
  if (!sendBound && typeof document !== 'undefined') {
    sendBound = true;
    document.addEventListener('click', async (e) => {
      const b = e.target?.closest?.('[data-rmsend]');
      if (!b) return;
      b.disabled = true;
      try {
        const v = await api('/api/remarkable/send', { method: 'POST', body: { kind: 'mappe', symbol: b.dataset.rmsend }, feedback: false });
        toast(`Analystenmappe ${b.dataset.rmsend} wird übertragen (heute ${v.daily?.used ?? '?'} von ${v.daily?.max ?? '?'} Sendungen).`, 'ok');
      } catch (ex) { toast(ex.message, 'err'); }
      setTimeout(() => { b.disabled = false; }, 3000);
    });
  }
  return `<button type="button" class="btn ghost small rm-send" data-rmsend="${esc(sym)}" title="Analystenmappe mit Porträt, Bilanz, Kennzahlen, Chronik und Kursverlauf als PDF auf das gekoppelte reMarkable – mit Ankreuzseite für Merkliste, Kursalarm und Ordermappe">${icon('reader')}<span>Auf reMarkable senden</span></button>`;
}

/** @param {HTMLElement} root Dialog */
export function bindRemarkable(root) {
  const box = $('#rmBody', root);
  if (!box) return;
  let st = null;
  const pendingText = () => (st.pending ?? []).map((j) => `${j.test ? 'Testversand' : KIND[j.kind]}${j.running ? ' wird gerade übertragen' : j.tries ? ` – neuer Versuch ${j.at ? `in ${Math.max(1, Math.round((j.at - Date.now()) / 60_000))} Min.` : 'gleich'}` : ' wartet'}`).join(' · ');
  const render = () => {
    if (!st) return;
    const intro = `<p class="muted small">Jeden Handelstag liegt morgens der <b>Wiborische Kurier</b> auf deinem reMarkable – deine persönliche Zeitung mit Depot, Merkliste, Top-Meldungen, Kursursachen, Terminen und Coach-Tipp. Montags kommt der <b>Wochenplan</b> mit Platz für Notizen dazu, auf Wunsch abends der <b>Abendbericht</b>, samstags der <b>Wochenbericht</b>, zu Börsengängen und Hauptversammlungen die Unterlagen und auf Knopfdruck die <b>Analystenmappe</b> einer Aktie oder das <b>Handbuch</b>. Gemacht für den Paper Pro Move (Farbe), lesbar auch auf reMarkable 2 und Paper Pro.</p>`;
    const preview = previewHtml();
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
    const flagRow = (k, f, label, hint) => `<div class="rm-kind"><label class="check"><input type="checkbox" data-rmp="${k}.${f}" ${p[k]?.[f] ? 'checked' : ''}> ${esc(label)}</label><span class="muted small">${esc(hint)}</span></div>`;
    const lim = st.daily ?? { used: 0, max: 6, adminMax: 6 };
    const limOpts = [...new Set([1, 2, 3, 4, 6, 8, 10, 15, 20, lim.adminMax])].filter((n) => n <= lim.adminMax).sort((a, b) => a - b);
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
        ${flagRow('formulare', 'on', 'Formulare täglich mit der Morgenausgabe', 'an Handelstagen zur Uhrzeit der Morgenausgabe: Ordermappe, Tipp-Bogen, Zeichnungsschein (nur bei laufendem Börsengang) und Stimmzettel (nur bei anstehender HV) – nur was Inhalt hat, je Formular ein Dokument, zusammen eine Sendung. Das Formular vom Vortag verschwindet danach aus „Formulare“ (siehe „Abgelaufene Formulare“).')}
        ${p.formulare?.on ? flagRow('tippabend', 'on', 'Tipp-Bogen abends', `an Handelstagen zur Uhrzeit des Abendberichts (${p.abend?.time ?? '18:00'}, auch wenn der Abendbericht aus ist): ein Tipp-Bogen mit den Fragen der Abendrunde, die bis zur Vorbörse am nächsten Morgen laufen – nur wenn es neue Fragen gibt; mit dem Abendbericht zusammen eine Sendung. Je Frage steht ihr Tippschluss auf dem Bogen.`) : ''}
        ${p.formulare?.on ? flagRow('tippstart', 'on', 'Tipp-Bogen nach Börsenstart', `an Handelstagen 15 Minuten nach der Eröffnung (${st.openTime} + 15 Min): ein kurzer Tipp-Bogen mit den Fragen der Tagesrunde („Schließt der WIBO-10 höher?“ bis Handelsschluss, Zahlen und Zinsentscheid bis zur nächsten Vorbörse) – nur wenn es neue Fragen gibt; eine eigene Sendung.`) : ''}
        ${kindRow('woche', 'montags')}
        ${kindRow('abend', `an Handelstagen – Schluss ${st.closeTime ?? '17:30'}: Tagesbilanz, Branchen, Kursursachen, Termine morgen`)}
        ${kindRow('wochenbericht', 'samstags: Woche gegen den Index, Rangliste, Entscheidungen, Lernimpuls, deine Tagebuchseiten der Woche')}
        <p class="small"><b>Zu Ereignissen</b></p>
        ${flagRow('prospekt', 'on', 'Börsenprospekt zu jedem Börsengang', 'sonst nur für Börsengänge auf deiner Merkliste')}
        ${flagRow('hv', 'on', 'HV-Einladung', 'für Aktien in deinem Depot: Tagesordnung und Stimmzettel')}
        ${flagRow('mappe', 'auto', 'Analystenmappe vor Quartalszahlen', 'für Depotwerte am Vortag der Zahlen')}
        ${flagRow('vorstand', 'on', 'Vorstandsmappe deiner Firma', 'nach jedem Quartalsbericht')}
        ${p.vorstand?.on ? flagRow('vorstand', 'monthly', 'auch den Monats-Zwischenstand', '') : ''}
        ${st.founder ? flagRow('beschluss', 'on', 'Beschlussbogen täglich mit der Morgenausgabe', 'Hebel deiner Firma zum Ankreuzen, an Handelstagen mit den Formularen – sonst nur zusammen mit der Vorstandsmappe. Vertraulich, gilt erst nach Bestätigung im Spiel.') : ''}
        <div class="field"><label for="rmDev">Gerät</label><select id="rmDev" data-rmp="dev">${st.devices.map((d) => `<option value="${esc(d.id)}" ${p.dev === d.id ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="rmExpired">Abgelaufene Formulare</label><select id="rmExpired" data-rmp="abgelaufen.mode" aria-describedby="rmExpiredHint">${[['entfernen', 'sofort vom reMarkable entfernen'], ['verschieben', 'nach „Formulare/Erledigt“ verschieben']].map(([v, l]) => `<option value="${v}" ${(p.abgelaufen?.mode ?? 'entfernen') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <p class="muted small" id="rmExpiredHint">Gilt für verfallene und vom nächsten Formular abgelöste Formulare: Sie verschwinden gleich nach dem Verfall aus „Formulare“. Erkannte Kreuze bleiben im Spiel unter „Vom reMarkable“ sichtbar. Mappen bleiben immer liegen.</p>
        <div class="field"><label for="rmHbFormat">Handbuch als</label><select id="rmHbFormat" data-rmp="handbuch.format">${[['pdf', 'PDF – Seiten für dein Gerät, mit Seitenzahlen'], ['epub', 'EPUB – E-Book, Schrift am Gerät einstellbar']].map(([v, l]) => `<option value="${v}" ${(p.handbuch?.format ?? 'pdf') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="rmKeep">Aufbewahren</label><select id="rmKeep" data-rmp="keep">${[3, 5, 7, 10, 14, 30].map((n) => `<option value="${n}" ${p.keep === n ? 'selected' : ''}>die letzten ${n} je Art</option>`).join('')}</select></div>
        <div class="field"><label for="rmLimit">Höchstens je Tag</label><select id="rmLimit" data-rmp="limit">${limOpts.map((n) => `<option value="${n}" ${(p.limit ?? lim.adminMax) === n ? 'selected' : ''}>${n} Sendungen</option>`).join('')}</select></div>
        <p class="muted small">Heute: ${lim.used} von ${lim.max} Sendungen (Testversand zählt nicht). Ordner auf dem Gerät: „${esc(st.folder)}“ mit den Unterordnern ${esc(Object.values(st.subfolders ?? {}).filter((x) => !x.includes('/')).join(', '))} (Formulare zusätzlich mit „Erledigt“). Ältere Ausgaben räumt WiBoSim je Ordner und Art selbst weg – nur eigene, andere Dokumente bleiben unberührt.</p>
      </div>
      <div class="calsub-actions">
        <button type="button" class="btn small" data-act="rmBack">${icon('reader')} Vom reMarkable</button>
        <button type="button" class="btn ghost small" data-rm="test" ${st.state === 'abgelaufen' ? 'disabled' : ''}>${icon('go')} Jetzt testweise senden</button>
        <button type="button" class="btn ghost small" data-rm="handbuch" ${st.state === 'abgelaufen' ? 'disabled' : ''}>${icon('book')} Handbuch senden</button>
        <button type="button" class="btn sell small" data-rm="unpair">Entkoppeln</button>
      </div>
      ${preview}
      <p class="muted small">„Vom reMarkable“: Ordermappe, Zeichnungsschein, Tipp-Bogen, Stimmzettel und – für Gründer – den Beschlussbogen mit den Hebeln der eigenen Firma zum Ankreuzen aufs Gerät schicken, ausgefüllt abholen und hier bestätigen – ohne Bestätigung wird nichts gehandelt. Dazu das Handelstagebuch als Bilder.</p>
      <p class="muted small">Die Analystenmappe einer Aktie schickst du auf der Wertpapier-Seite mit „Auf reMarkable senden“; auf der letzten Seite kreuzt du Merkliste, Kursalarm oder „morgen in die Ordermappe“ an und bestätigst es nach dem Abholen hier. Das Handbuch kommt als PDF im Format deines Geräts (Teile, nummerierte Kapitel, Inhaltsverzeichnis mit Seitenzahlen, Lesezeichen, Glossar von A bis Z) – oder unter „Handbuch als“ als E-Book (EPUB).</p>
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
    else if (k === 'limit') save({ limit: Number(f.value) });
    else if (k === 'abgelaufen' && sub === 'mode') save({ abgelaufen: { mode: f.value } });
    else if (k === 'handbuch' && sub === 'format') save({ handbuch: { format: f.value } });
    else if (sub === 'on' || sub === 'auto' || sub === 'monthly') save({ [k]: { [sub]: f.checked } });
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
      try { st = await api('/api/remarkable/pair', { method: 'POST', body: { code } }); setPaired(true); render(); toast('reMarkable gekoppelt.', 'ok'); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'test') {
      b.disabled = true;
      try { st = await api('/api/remarkable/test', { method: 'POST' }); render(); toast('Wird übertragen – das dauert meist unter einer Minute.', 'ok'); follow(); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'handbuch') {
      b.disabled = true;
      try { st = await api('/api/remarkable/send', { method: 'POST', body: { kind: 'handbuch' } }); render(); toast('Das Handbuch wird übertragen.', 'ok'); follow(); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'preview') {
      const kind = $('#rmPrevKind', box)?.value ?? 'kurier';
      // Fenster sofort öffnen (sonst blockt der Browser es nach dem await), dann zur einmaligen Adresse; das Handbuch
      // als EPUB wird nur heruntergeladen, dafür kein leeres Fenster
      const epub = kind === 'handbuch' && st?.prefs?.handbuch?.format === 'epub';
      const w = epub ? null : window.open('about:blank', '_blank');
      try {
        const r = await api('/api/remarkable/preview', { method: 'POST', body: { kind, dev: st?.prefs?.dev }, feedback: false });
        if (w) w.location.href = r.url; else location.assign(r.url);
      } catch (ex) { w?.close(); toast(ex.message, 'err'); }
    } else if (a === 'unpair') {
      if (!(await ask({ title: 'reMarkable entkoppeln?', text: 'WiBoSim löscht den Zugang zur reMarkable-Cloud und schickt keine Ausgaben mehr. Bereits übertragene Ausgaben bleiben auf dem Gerät. Auf my.remarkable.com kannst du die Verbindung („desktop-linux“) zusätzlich entfernen.', ok: 'Entkoppeln', danger: true }))) return;
      try { st = await api('/api/remarkable', { method: 'DELETE' }); setPaired(false); render(); toast('reMarkable entkoppelt.', 'ok'); } catch (ex) { toast(ex.message, 'err'); }
    }
  });
  load();
}
