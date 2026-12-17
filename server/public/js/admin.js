// Admin-Bereich: lädt die Bereichsmodule und verdrahtet sie – Navigation, Neuzeichnen des gewählten Bereichs,
// Klick-/Eingabe-Ereignisse und Start. Die Bereiche: adminoverview (Übersicht), adminsettings (Einstellungen),
// adminplayers (Spieler, Bot-Erkennung), admincontrol (Spielsteuerung), adminmod (Moderation, Protokoll, Käfer),
// adminops (KI-Leitstand), adminwerk (Text-Werkstatt der Offline-Texte), admindata (Daten); gemeinsamer Zustand in adminbase (A),
// Statuskopf je Bereich, gekürzte Listen, Faltbereiche und Gefahrenzone in adminhead.
import { api, getToken, setToken } from './net.js';
import { toast, ask } from './ui.js';
import { initTheme, setTheme } from './theme.js';
import { initVersion } from './version.js';
import { esc, $, $$, num } from './util.js';
import { initOps, opsHtml, loadOps, opsClick, opsSubmit, opsInput } from './adminops.js';
import { initWerk, werkHtml, loadWerk, werkClick, werkSubmit, werkInput, werkChange } from './adminwerk.js';
import { initBild, bildHtml, loadBild, bildClick, bildInput } from './adminbild.js';   // Bildmodell: Fotos zu Meldungen
import { initEvtAdmin, loadEvtAdmin } from './adminevt.js';
import { initLettersAdmin } from './adminexp.js';
import { initImagesAdmin } from './adminimg.js';
import { initEinkAdmin } from './admineink.js';
import { loadSysBackup, sysBackupAction } from './sysbackup.js';
import { loadSysAlerts, sysAlertsAction, loadMulti, multiAction } from './syswatch.js';
import { initDataAdmin, dataHtml, loadData } from './admindata.js';
import { loadUpd, updAction } from './adminupd.js';
import { diagAction } from './admindiag.js';
import { A, action, render, setRender } from './adminbase.js';
import { areaHead, loadAttention, refreshHead } from './adminhead.js';
import { loadOverview, overviewHtml } from './adminoverview.js';
import { MAIL_PRESETS, applySetView, diffSettings, energyFetch, feedAdd, feedCheck, feedRecommended, feedRemove, npcRssLog, loadEnergyStatus, loadLlmModels, loadSettings, loadUpkeep, saveSettings, settingsHtml, updateCatCounts, updatePresetHint, upkeepRun } from './adminsettings.js';
import { botAction, botsHtml, invitesAdminHtml, keyRevoke, loadBots, loadInvites, playerAction, playersHtml } from './adminplayers.js';
import { controlAction, controlHtml, firmClose, firmCtlAction, firmPressAction, loadFirmsAdmin, loadMarks, loadPrehistory, loadTours, markPick, phAction, setMarkFilter, setSubtab, tourAction } from './admincontrol.js';
import { bugsHtml, downloadBackup, loadBugs, loadDmReports, logHtml, moderationHtml, restoreBackup, sendTestMail, showBug } from './adminmod.js';

async function renderSection() {
  if (!$(`#sec-${A.sec}`)) A.sec = 'overview';
  for (const s of $$('.asec')) s.hidden = s.id !== `sec-${A.sec}`;
  for (const b of $$('#aNav [data-sec]')) { if (b.dataset.sec === A.sec) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  const el = $(`#sec-${A.sec}`);
  if (!A.ov) return;
  const head = areaHead(A.sec);   // Statuskopf je Bereich (adminhead.js)
  if (A.sec === 'overview') el.innerHTML = overviewHtml();
  else if (A.sec === 'settings') { if (!A.set) { el.innerHTML = '<p class="muted">Lade …</p>'; loadSettings(); return; } el.innerHTML = head + settingsHtml(); applySetView(); updateCatCounts(); updatePresetHint(); loadEnergyStatus(); loadUpkeep(); loadSysBackup(); loadSysAlerts(); loadUpd(); if (A.set.values.news?.llmUrl) loadLlmModels(true); }
  else if (A.sec === 'players') { const had = document.activeElement?.id === 'pFilter'; el.innerHTML = head + playersHtml() + invitesAdminHtml(); if (had) { const i = $('#pFilter'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } if (!A.inv) loadInvites(); }
  else if (A.sec === 'control') { el.innerHTML = controlHtml(); loadTours(); loadEvtAdmin(); loadPrehistory(); loadMarks(); loadFirmsAdmin(); }
  else if (A.sec === 'moderation') el.innerHTML = head + moderationHtml();
  else if (A.sec === 'log') { const h = await logHtml(); el.innerHTML = areaHead('log') + h; loadUpkeep(); loadSysBackup(); loadSysAlerts(); loadUpd(); }
  else if (A.sec === 'bugs') { el.innerHTML = bugsHtml(); loadBugs(); }
  else if (A.sec === 'bots') { el.innerHTML = botsHtml(); loadBots(); loadMulti().then(() => { if (A.sec === 'bots') refreshHead(); }); }
  else if (A.sec === 'ki') { el.innerHTML = head + opsHtml(); loadOps(); }
  else if (A.sec === 'werkstatt') { el.innerHTML = head + werkHtml(); loadWerk(); }
  else if (A.sec === 'bild') { el.innerHTML = head + bildHtml(); loadBild(); }
  else if (A.sec === 'data') { el.innerHTML = dataHtml(); loadData(); }
}

document.addEventListener('click', async (e) => {
  const th = e.target.closest('[data-act="theme"]');
  if (th) { setTheme(th.dataset.mode); return; }
  const n = e.target.closest('#aNav [data-sec]');
  if (n) { A.sec = n.dataset.sec; if (A.sec === 'settings') A.set = null; render(); n.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); loadAttention().then(refreshHead); return; }
  const go = e.target.closest('[data-goto]');   // Querverweis, z. B. „Einstellungen → Rivalen“, auch aus den Statusköpfen
  if (go) {
    const same = A.sec === go.dataset.goto;
    A.sec = go.dataset.goto;
    if (go.dataset.gocat) { A.setCat = go.dataset.gocat; A.setQuery = ''; }
    if (go.dataset.gosub) setSubtab(A.sec, go.dataset.gosub);
    if (A.sec === 'settings' && !(same && go.dataset.gocat)) A.set = null;
    if (A.sec === 'settings' && same && go.dataset.gocat) { applySetView(); window.scrollTo(0, 0); return; }
    await render();
    const anchor = go.dataset.goanchor;
    // Sprungziel kann erst nach dem Nachladen erscheinen (z. B. Meldungen, Geräte)
    if (anchor) { for (let i = 0; i < 20 && !$(`#${anchor}`); i++) await new Promise((r) => setTimeout(r, 100)); $(`#${anchor}`)?.scrollIntoView({ block: 'start' }); }
    else window.scrollTo(0, 0);
    return;
  }
  const sc = e.target.closest('[data-setcat]');
  if (sc) { A.setCat = sc.dataset.setcat; A.setQuery = ''; const q = $('#setSearch'); if (q) q.value = ''; localStorage.setItem('wibo.admin.setCat', A.setCat); applySetView(); if ($('.set-layout').getBoundingClientRect().top < 0) window.scrollTo(0, 0); return; }
  const st = e.target.closest('[data-subtab]');
  if (st) { setSubtab(st.dataset.group, st.dataset.subtab); return; }
  const p = e.target.closest('[data-p]');
  if (p) { playerAction(p); return; }
  const a = e.target.closest('[data-a]');
  if (!a) return;
  const act = a.dataset.a;
  if (act.startsWith('ops')) { opsClick(act, a); return; }
  if (act.startsWith('werk')) { werkClick(act, a); return; }
  if (act.startsWith('bild')) { bildClick(a); return; }
  if (act === 'adMore') { A.more[a.dataset.k] = !A.more[a.dataset.k]; render(); return; }   // gekürzte Liste auf- oder zuklappen
  if (act === 'plView') { A.pView = a.dataset.v; render(); return; }
  if (act === 'saveSettings') saveSettings();
  else if (act === 'resetSettings') render();
  else if (act === 'bugReload') loadBugs();
  else if (act === 'dmrReload') { A.dmReports = null; loadDmReports(); }
  else if (act === 'dmr') {
    try { await api(`/api/admin/dmreports/${encodeURIComponent(a.dataset.id)}`, { method: 'POST', body: { action: a.dataset.op } }); toast({ dismiss: 'Als unbedenklich erledigt.', delete: 'Nachricht gelöscht.', mute: 'Nachricht gelöscht, Absender 24 h stummgeschaltet.' }[a.dataset.op], 'ok'); loadDmReports(); } catch (err) { toast(err.message, 'err'); }
  }
  else if (act === 'botReload') loadBots();
  else if (['botOk', 'botWatch', 'botReset'].includes(act)) botAction(a);
  else if (act === 'keyRevoke') keyRevoke(a);
  else if (act === 'bugShow') showBug(a.dataset.id);
  else if (act === 'goPlayers') { A.sec = 'players'; render(); }
  else if (act === 'invRevoke') {
    if (!(await ask({ title: 'Code widerrufen?', text: `Mit ${a.dataset.code} kann sich danach niemand mehr registrieren. Bereits angelegte Konten bleiben.`, ok: 'Widerrufen', danger: true }))) return;
    try { A.inv = await api('/api/admin/invites', { method: 'POST', body: { op: 'revoke', code: a.dataset.code } }); toast('Code widerrufen.', 'ok'); $('#invAdmin').outerHTML = invitesAdminHtml(); } catch (err) { toast(err.message, 'err'); }
  }
  else if (act === 'mailPreset') {
    const p = MAIL_PRESETS[a.dataset.k];
    for (const [k, v] of Object.entries(p)) { const el = $(`#s-smtp-${k}`); if (el) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); } }
    toast(`Vorlage ${a.dataset.k} eingetragen – Benutzer und Passwort ergänzen, dann speichern.`, 'info');
  }
  else if (act === 'llmModels') loadLlmModels();
  else if (act === 'feedCheck') feedCheck(a.dataset.scope === 'all');
  else if (act === 'npcRssLog') npcRssLog();   // Firmenmeldungen aus echten Nachrichten: Zuordnung (npcrss.js)
  else if (act === 'feedAdd') feedAdd();
  else if (act === 'feedRemove') feedRemove(a.dataset.url);
  else if (act === 'feedRecommended') feedRecommended();
  else if (act === 'testmail') sendTestMail($('#testTo'), a.dataset.kind);
  else if (act === 'energyFetch') energyFetch();
  else if (act === 'energyStatus') loadEnergyStatus();
  else if (act === 'upkeepRun') upkeepRun();
  else if (act === 'upkeepStatus') loadUpkeep();
  else if (act.startsWith('sysBk')) sysBackupAction(act);
  else if (act.startsWith('sysAl')) sysAlertsAction(act);
  else if (act === 'diagDownload' || act === 'diagShort') diagAction(act);
  else if (/^upd(Now|Rollback|Cancel|Status)$/.test(act)) updAction(act);
  else if (act.startsWith('guard')) multiAction(act, a);
  else if (act === 'testmail2') sendTestMail($('#testTo2'));
  else if (act === 'tourStart' || act === 'tourCancel') tourAction(act, a);
  else if (act === 'markPick') markPick(a.dataset.sym);
  else if (act === 'mkFilter') setMarkFilter(a.dataset.f);
  else if (act === 'firmClose' || act === 'firmCloseListed') firmClose(a);
  else if (act === 'firmCrisis' || act === 'firmTender' || act === 'firmUndo' || act === 'firmBuyStop') firmCtlAction(act);
  else if (act === 'firmPressAdm') firmPressAction(a);
  else if (['phStart', 'phReroll', 'phApply', 'phDiscard'].includes(act)) phAction(act);
  else if (act === 'bkDownload') downloadBackup(a.dataset.name);
  else if (act === 'bkRestore') restoreBackup(a.dataset.name);
  else if (act === 'deleteComment') { if (await ask({ title: 'Kommentar löschen?', text: `Kommentar von ${a.dataset.name} wird für alle entfernt.`, ok: 'Löschen', danger: true })) action('deleteComment', { value: Number(a.dataset.id) }, 'Kommentar gelöscht.'); }
  else controlAction(act);
});
// Faltbereiche (data-fold) merken sich ihren Zustand über das Neuzeichnen hinweg; „toggle“ steigt nicht auf, daher Capture
document.addEventListener('toggle', (e) => { const d = e.target; if (d?.dataset?.fold) A.folds[d.dataset.fold] = d.open; }, true);
document.addEventListener('submit', async (e) => {
  if (opsSubmit(e)) return;
  if (werkSubmit(e)) return;
  if (e.target.id === 'invCodeForm') {
    e.preventDefault();
    try {
      A.inv = await api('/api/admin/invites', { method: 'POST', body: { op: 'create', uses: Number($('#invUses').value), note: $('#invNote').value.trim() } });
      toast(`Code ${A.inv.codes[0]?.code ?? ''} erzeugt.`, 'ok');
      $('#invAdmin').outerHTML = invitesAdminHtml();
    } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (e.target.id !== 'tourForm') return;
  e.preventDefault();
  const end = new Date($('#tEnd').value).getTime();
  if (!Number.isFinite(end)) { toast('Bitte einen Anmeldeschluss wählen', 'err'); return; }
  action('tournament', { value: { op: 'create', name: $('#tName').value.trim(), size: Number($('#tSize').value), mode: $('#tMode').value, durationMin: Number($('#tDur').value), signupEndsAt: end } }, 'Turnier angelegt.');
});
document.addEventListener('input', (e) => {
  if (opsInput(e)) return;
  if (werkInput(e)) return;
  if (bildInput(e)) return;
  if (e.target.id === 'pFilter') { A.filter = e.target.value; render(); }
  else if (e.target.id === 'nSent') $('#nSentV').textContent = num(Number(e.target.value), 1);
  else if (e.target.id === 'oilSize') { const v = Number(e.target.value); $('#oilSizeV').textContent = `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), 2)}`; }
  else if (e.target.id === 'scSel') $('#scDesc').textContent = A.ov.scenarios?.[e.target.value]?.desc ?? '';
  else if (e.target.id === 'setSearch') { A.setQuery = e.target.value; applySetView(); }
  else if (e.target.closest('#sec-settings [data-key]')) {
    const { changed } = diffSettings();
    const lbl = $('#setChanged');
    lbl.textContent = changed.length ? `${changed.length} ${changed.length === 1 ? 'Änderung' : 'Änderungen'} – noch nicht gespeichert` : 'Keine Änderungen.';
    lbl.title = changed.join('\n');
    lbl.classList.toggle('gold-t', changed.length > 0);
    updateCatCounts();
  }
});
document.addEventListener('change', (e) => {
  if (werkChange(e)) return;
  if (e.target.id === 'llmModelSel' && e.target.value) { const inp = $('#s-news-llmModel'); inp.value = e.target.value; inp.dispatchEvent(new Event('input', { bubbles: true })); return; }
  if (e.target.closest('#sec-settings [data-key]')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });

setRender(renderSection);
initTheme();
initVersion();
initOps(() => A.sec === 'ki');
initWerk(() => A.sec === 'werkstatt');
initBild(() => A.sec === 'bild');
initDataAdmin();
initEvtAdmin();
initLettersAdmin();
initImagesAdmin();
initEinkAdmin();
// Abmelden direkt aus dem Admin-Bereich: Sitzung beenden, zurück zur Startseite
$('#aLogout')?.addEventListener('click', async () => {
  try { await api('/api/logout', { method: 'POST', feedback: false }); } catch { /* egal */ }
  setToken(null);
  location.href = '/';
});
async function main() {
  const gate = (html) => { $('#aGate').hidden = false; $('#aGateBody').innerHTML = html; for (const s of $$('.asec')) s.hidden = true; };
  if (!getToken()) { gate('<p>Bitte zuerst <a href="/">im Spiel anmelden</a>. Danach ist dieser Bereich für Admins erreichbar.</p>'); return; }
  try {
    await loadOverview();
    loadBugs();
    loadBots();
    loadMulti();
    loadAttention().then(refreshHead);
    try { const me = await api('/api/action/me', { method: 'POST', body: {} }); $('#aWho').textContent = `Angemeldet als ${me.profile?.name ?? 'Admin'}`; } catch { $('#aWho').textContent = 'Angemeldet als Admin'; }
  } catch (e) {
    gate(`<p>${esc(e.message)}.</p><p>Nur Admins haben Zugriff. Gibt es noch keinen Admin, kannst du im Spiel unter <b>Profil → Admin einrichten</b> den Einrichtungscode aus dem Server-Log eingeben.</p><p><a class="btn" href="/">Zum Spiel</a></p>`);
    return;
  }
  setInterval(() => { if (A.sec === 'overview') loadOverview().catch(() => {}); }, 15_000);
  setInterval(() => { if (!document.hidden) loadAttention().then(refreshHead).catch(() => {}); }, 60_000);
}
main();
