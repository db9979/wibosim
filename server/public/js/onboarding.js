// Geführter Einstieg (Server: onboarding.js): kleine Aufgaben in der ersten Woche mit Fortschritt und Erfahrungspunkten.
// Der Stand kommt als Eintrag „onboarding“ mit „Mein Tag“ (S.todo); daraus entstehen die Karte in „Mein Tag“ und ein
// schmaler Hinweis im Depot. Erledigte Aufgaben meldet der Server als Nachricht „onb“ (Toast mit Funken).
import { art } from './art.js';
import { S, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, ask } from './ui.js';
import { esc, int, meter } from './util.js';
import { icon } from './icons.js';
import { burst } from './celebrate.js';

let openTarget = () => {};

/** Eintrag des Einstiegs aus „Mein Tag“ (oder null) */
export const onbItem = () => (loggedIn() ? S.todo?.items?.find((x) => x.area === 'onboarding') ?? null : null);

/** Restfrist in Handelstagen (Server); ältere Stände ohne daysLeft: aus dem Ende geschätzt */
const daysLeft = (v) => (Number.isFinite(v.daysLeft) ? v.daysLeft : Math.max(0, Math.ceil(((v.endsAt ?? 0) - Date.now()) / 86_400_000)));
const leftText = (v) => {
  const d = daysLeft(v);
  return d ? `noch ${int(d)} Handelstag${d === 1 ? '' : 'e'} nach heute` : 'heute ist der letzte Handelstag';
};

/** Hinweis, wenn die Börse gerade zu ist: der Einstieg geht trotzdem weiter (Abend-/Wochenendhandel, vormerken) */
export function onbMarketNote(m = S.market) {
  if (!m || m.phase !== 'closed') return '';
  const how = m.after === 'weekend' ? 'Der Wochenendhandel läuft: Kaufen und Verkaufen geht sofort beim Market Maker.'
    : m.after === 'evening' ? 'Der Abendhandel läuft: Kaufen und Verkaufen geht sofort beim Market Maker.'
      : 'Orders kannst du mit „Für Eröffnung vormerken“ für die Eröffnungsauktion aufgeben.';
  return `<p class="onb-closed small" role="note">${icon('moon', { size: 16 })}<span><b>Die Börse ist gerade geschlossen.</b> ${how} Limit-Order, Stopp, Zeitung, Tipps und Coach zählen auch jetzt.</span></p>`;
}

function taskHtml(t, i, next) {
  const cur = t === next;
  // gestaffelt: Aufgaben späterer Tage sind schon zu sehen, zählen aber erst an ihrem Tag (früher Erledigtes wird vorgemerkt)
  if (t.later && !t.done) {
    return `<li class="onb-task is-later">
    <span class="onb-mark" aria-hidden="true">${int(i + 1)}</span>
    <div class="onb-tb"><b>${esc(t.title)}</b><small class="muted">${t.early ? `Schon erledigt – zählt an Tag ${int(t.day)}` : `ab Tag ${int(t.day)}`}</small></div>
    <span class="onb-xp" title="Erfahrungspunkte">+${int(t.xp)} XP</span><span class="sr">${t.early ? 'vorgemerkt' : 'noch nicht dran'}</span>
  </li>`;
  }
  const prog = t.n && !t.done ?` <span class="onb-prog">${int(t.progress ?? 0)}/${int(t.n)}</span>` : '';
  return `<li class="onb-task${t.done ? ' is-done' : ''}${cur ? ' is-next' : ''}">
    <span class="onb-mark" aria-hidden="true">${t.done ? icon('check', { size: 16 }) : int(i + 1)}</span>
    <div class="onb-tb">
      <b>${esc(t.title)}${prog}</b>
      ${cur ? `<p class="onb-text">${esc(t.text)}</p>` : t.done ? '<small class="muted">Erledigt</small>' : `<details class="onb-more" data-k="onb-${esc(t.id)}"><summary>Worum geht es?</summary><p class="onb-text">${esc(t.text)}</p></details>`}
    </div>
    <span class="onb-xp${t.done ? ' got' : ''}" title="Erfahrungspunkte">+${int(t.xp)} XP</span>
    ${t.done ? `<span class="sr">erledigt</span>` : `<button type="button" class="btn small${cur ? '' : ' ghost'}" data-act="onbGo" data-task="${esc(t.id)}" aria-label="${esc(`${t.btn ?? 'Los'}: ${t.title}`)}">${esc(cur ? t.btn ?? 'Los' : 'Los')}</button>`}
  </li>`;
}

/** Karte „Dein Einstieg“ für „Mein Tag“ */
export function onbCardHtml(it = onbItem()) {
  const v = it?.onb;
  if (!v?.active) return '';
  const next = v.tasks.find((t) => !t.done && !t.later);
  const kicker = v.staged && v.dayNo ? `Tag ${int(v.dayNo)} von ${int(v.days ?? 5)} · jeden Handelstag kommt etwas dazu` : `Deine ersten ${int(v.days ?? 5)} Handelstage`;
  return `<section class="card onb-card" aria-labelledby="onbH">
    <div class="onb-head">
      ${art('rocket', { cls: 'onb-art' })}
      <div class="onb-hb">
        <small class="onb-kicker">${kicker}</small>
        <h2 class="onb-h" id="onbH">Dein Einstieg: ${int(v.n)} von ${int(v.total)} geschafft</h2>
        ${meter(v.n / v.total, { label: `Einstieg: ${v.n} von ${v.total} Aufgaben erledigt`, cls: 'onb-meter' })}
        <p class="onb-sub muted small">${int(v.xp)} von ${int(v.xpTotal)} XP · Abzeichen „Gut gestartet“ und +${int(v.bonusXp)} XP, wenn alles erledigt ist · ${leftText(v)}</p>
      </div>
    </div>
    ${onbMarketNote()}
    <ol class="onb-list">${v.tasks.map((t, i) => taskHtml(t, i, next)).join('')}</ol>
    <p class="onb-foot"><small class="muted">Belohnt werden nur Erfahrungspunkte und ein Abzeichen – kein Spielgeld.</small>
      <button type="button" class="linkish onb-skip" data-act="onbSkip">Einstieg überspringen</button></p>
  </section>`;
}

/** Schmaler Hinweis im Depot: Fortschritt und nächste Aufgabe */
export function onbBannerHtml() {
  const v = onbItem()?.onb;
  if (!v?.active) return '';
  const next = v.tasks.find((t) => !t.done && !t.later);
  if (!next) return '';
  const r = 15, c = 2 * Math.PI * r, f = v.n / v.total;
  return `<div class="onb-banner" role="group" aria-label="Geführter Einstieg">
    <svg class="onb-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="${r}" class="bg"/><circle cx="18" cy="18" r="${r}" class="fg" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 18 18)"/><text x="18" y="22" text-anchor="middle">${int(v.n)}/${int(v.total)}</text></svg>
    <span class="onb-bt"><small>Einstieg · als Nächstes</small><b>${esc(next.title)}</b></span>
    <span class="onb-xp">+${int(next.xp)} XP</span>
    <button type="button" class="btn small" data-act="onbGo" data-task="${esc(next.id)}">${esc(next.btn ?? 'Los')}</button>
    <button type="button" class="btn ghost small" data-act="view" data-view="heute" aria-label="Alle Aufgaben des Einstiegs in Mein Tag">Alle</button>
  </div>`;
}

/** @param {(it: any) => void} open Sprung an die richtige Stelle (aus today.js) */
export function initOnboarding(open) {
  openTarget = open;
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act="onbGo"], [data-act="onbSkip"]');
    if (!a) return;
    if (a.dataset.act === 'onbGo') {
      const t = onbItem()?.onb?.tasks.find((x) => x.id === a.dataset.task);
      if (t) openTarget({ target: t.target });
      return;
    }
    const ok = await ask({ title: 'Einstieg überspringen?', text: 'Die Aufgaben der ersten Woche verschwinden und lassen sich nicht zurückholen. Bereits erhaltene Erfahrungspunkte bleiben dir.', ok: 'Überspringen' });
    if (!ok) return;
    try {
      await request('onbSkip');
      const r = await request('todo', {}, { feedback: false });
      S.todo = r.todo; changed('todo');
      toast('Der geführte Einstieg ist ausgeblendet. Hilfe findest du jederzeit im Handbuch und beim Coach.', 'info');
    } catch (err) { toast(err.message, 'err'); }
  });
  on('onb', (m) => {
    if (!m.task || m.bundled) return;   // in einer Sammelmeldung (bundle.js) schon enthalten
    const el = toast(m.finished ? `Alle ${int(m.total)} Aufgaben geschafft – dazu +${int(m.bonusXp)} XP und das Abzeichen „Gut gestartet“.` : `${m.task.title} (+${int(m.task.xp)} XP) · ${int(m.n)} von ${int(m.total)} erledigt`,
      'gold', { title: m.finished ? 'Einstieg geschafft' : 'Einstieg: Aufgabe erledigt', art: m.finished ? 'trophy' : 'check', ms: 6000 });
    if (el) {   // burst() beachtet prefers-reduced-motion selbst
      const r = el.getBoundingClientRect();
      burst(m.finished ? 'confetti' : 'sparks', { x: r.left + 28, y: r.top + r.height / 2, n: m.finished ? 90 : 18, spread: m.finished ? 1 : 0.4 });
    }
  });
}
