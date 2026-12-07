// Gemeinsamer Anschluss (Profil & Einstellungen): dezenter Hinweis „Ein anderes Konto spielt von deinem Anschluss“ –
// nie mit Namen, ohne Anzahl – und Antrag auf Freigabe (Grund + kurzer Text). Server: src/multiacct.js
// (playerStatus/request/withdraw), Aktionen ipShare, ipShareRequest, ipShareWithdraw.
import { request } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, when } from './util.js';
import { icon } from './icons.js';

let st = null;

/** Platzhalter im Einstellungsdialog; bindIpShare() füllt ihn, wenn es etwas zu zeigen gibt */
export function ipShareHtml() { return '<div id="sIpShare" class="ips-box" hidden aria-live="polite"></div>'; }

const LIMITS = 'Solange er nicht freigegeben ist, gibt es zwischen euch keinen Einladungs-Bonus, keine Firmenverträge und keine gemeinsamen Aktionärsanträge, und die Börsenaufsicht achtet auf Handel miteinander.';

function body() {
  const s = st;
  const r = s.request;
  const reason = r ? ` <span class="muted">(${esc(r.reasonLabel)}${r.text ? `: „${esc(r.text)}“` : ''})</span>` : '';
  let text, btn = '';
  if (s.state === 'frei') {
    text = `<b>Gemeinsamer Anschluss freigegeben</b><small class="muted">Die Spielleitung hat deinen Anschluss ${s.until ? `bis ${esc(when(s.until))}` : 'ohne Frist'} freigegeben. Faire Regeln gelten weiter: Werte zwischen Konten zu verschieben ist verboten und beendet die Freigabe.</small>`;
  } else if (s.state === 'liegtvor') {
    text = `<b>Antrag liegt der Spielleitung vor</b><small class="muted">Du hast eine Freigabe beantragt${reason}. Die Spielleitung prüft ihn und meldet sich im Posteingang.</small>`;
    btn = '<button type="button" class="btn ghost small" data-ips="withdraw">Antrag zurückziehen</button>';
  } else if (s.state === 'wartet') {
    text = `<b>Antrag gestellt</b><small class="muted">Du hast eine Freigabe beantragt${reason}. Er geht an die Spielleitung, sobald auch das andere Konto an deinem Anschluss beantragt hat – sag gern Bescheid.</small>`;
    btn = '<button type="button" class="btn ghost small" data-ips="withdraw">Antrag zurückziehen</button>';
  } else {
    text = `<b>Ein anderes Konto spielt von deinem Anschluss</b><small class="muted">Das ist oft harmlos – Familie, WG, Schule. ${LIMITS}${s.rejectedAt ? ` Ein früherer Antrag wurde am ${esc(when(s.rejectedAt))} nicht freigegeben.` : ''}</small>`;
    btn = '<button type="button" class="btn ghost small" data-ips="apply">Freigabe beantragen</button>';
  }
  return `<p class="np-link ips-hint">${icon('users', { size: 28 })}<span>${text}</span>${btn}</p>`;
}

function paint(el) {
  const box = el.querySelector('#sIpShare');
  if (!box) return;
  box.hidden = !st?.on || !st?.shared;
  box.innerHTML = box.hidden ? '' : body();
}

function openApply(el) {
  const reasons = Object.entries(st?.reasons ?? {});
  const { el: dlg, close } = openModal(`
    <h2>Freigabe beantragen</h2>
    <p class="small">Von deinem Anschluss (Internetverbindung) spielt mindestens ein anderes Konto. Wer es ist, siehst du hier nicht – die Spielleitung schon.</p>
    <form id="ipsForm" novalidate>
      <fieldset><legend>Wer spielt mit dir über denselben Anschluss?</legend>
        ${reasons.map(([k, v], i) => `<label class="check"><input type="radio" name="ipsReason" value="${esc(k)}" ${i === 0 ? 'checked' : ''}> ${esc(v)}</label>`).join('')}
      </fieldset>
      <div class="field"><label for="ipsText">Kurz erklärt <span class="muted">(optional, bei „Sonstiges“ nötig; höchstens 160 Zeichen)</span></label>
        <input id="ipsText" maxlength="160" autocomplete="off" placeholder="z. B. Geschwister im selben Haushalt"></div>
      <ul class="small muted ips-rules">
        <li>Beantragen müssen <b>alle Konten</b> am Anschluss – erst dann geht der Antrag an die Spielleitung.</li>
        <li>Eine Freigabe hebt nur die Einschränkungen wegen des gleichen Anschlusses auf. Werte zwischen Konten zu verschieben bleibt verboten.</li>
        <li>Gespeichert werden nur ein Hash deines Anschlusses, der Grund und dein Text (siehe Datenschutzhinweis).</li>
      </ul>
      <p class="err-line" id="ipsErr" role="alert"></p>
      <div class="dlg-actions"><button type="button" class="btn ghost" data-r="no">Abbrechen</button><button type="submit" class="btn">Antrag stellen</button></div>
    </form>`, { label: 'Freigabe beantragen' });
  dlg.querySelector('[data-r="no"]').addEventListener('click', () => close());
  dlg.querySelector('#ipsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const reason = dlg.querySelector('input[name="ipsReason"]:checked')?.value ?? '';
    try {
      const r = await request('ipShareRequest', { reason, text: dlg.querySelector('#ipsText').value.trim() });
      st = r.ipShare;
      paint(el);
      close();
      toast(st.state === 'liegtvor' ? 'Antrag gestellt – er liegt jetzt der Spielleitung vor.' : 'Antrag gestellt. Er geht an die Spielleitung, sobald auch das andere Konto beantragt hat.', 'ok');
    } catch (ex) { dlg.querySelector('#ipsErr').textContent = ex.message; }
  });
}

/** Status laden und Knöpfe verdrahten (el = Einstellungsdialog) */
export function bindIpShare(el) {
  request('ipShare', {}, { feedback: false }).then((r) => { st = r.ipShare; paint(el); }).catch(() => { /* ohne Verbindung kein Hinweis */ });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ips]');
    if (!b) return;
    if (b.dataset.ips === 'apply') { openApply(el); return; }
    try {
      const r = await request('ipShareWithdraw', {});
      st = r.ipShare; paint(el);
      toast('Antrag zurückgezogen.', 'ok');
    } catch (ex) { toast(ex.message, 'err'); }
  });
}
