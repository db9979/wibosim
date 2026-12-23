// Soziales: Kommentare (Aktien & Vorlagen), Posteingang, Freunde, öffentliche Profile, Community-Ansicht.
import { profileHeadHtml, vitrineHtml, lookEditBtn } from './lookui.js';   // Banner, Liga-Rahmen, Vitrine
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, openModal } from './ui.js';
import { esc, $, int, pct, chg, ago, dateY, patch, player, meter, kiBadge, setText, plural } from './util.js';
import { icon } from './icons.js';
import { ppAttrs, fieldError, forgetPlayers } from './playerpick.js';
import { itemBadge } from './badges.js';
import { inviteCardHtml, loadInvites } from './invite.js';
import { openDmWith } from './inbox.js';
import { interviewsCardHtml, profileInterviewsHtml, loadInterviews } from './stage.js';
import { showNotice } from './notifyprefs.js';
import { profileImgHtml } from './imgupload.js';
import { careerProfileHtml } from './career.js';
import { netBadgeHtml } from './firmnet.js';   // Abzeichen Wirtschaftsrat und Mentor
import { clanBadge } from './clanmark.js';
import { emptyArt } from './art.js';
import { skelHtml } from './skel.js';   // Platzhalter beim Laden

let navigate = () => {};
const threads = new Map(); // target -> comments[]

// ================================================================ Kommentare
/** Kommentar-Thread in einen Container rendern (lädt beim ersten Mal) */
export async function renderComments(el, target) {
  if (el._commentsTarget !== target) {
    el._commentsTarget = target;
    el._html = null;
    el.innerHTML = `<div class="comments" data-target="${esc(target)}">
      ${loggedIn() ? `<form class="c-form" data-target="${esc(target)}">
        <label class="sr" for="cText-${esc(target)}">Kommentar schreiben</label>
        <textarea id="cText-${esc(target)}" maxlength="280" rows="2" placeholder="Deine Einschätzung (max. 280 Zeichen) – keine Anlageberatung, sei fair."></textarea>
        <div class="c-foot"><span class="muted small" data-count>0 / 280</span><button type="submit" class="btn small">Senden</button></div></form>`
      : '<p class="muted">Zum Kommentieren bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>'}
      <ul class="c-list" aria-live="polite"><li>${skelHtml('list', { n: 2, label: 'Kommentare werden geladen …' })}</li></ul></div>`;
    try {
      const r = await request('comments', { target });
      threads.set(target, r.comments ?? []);
    } catch (e) { threads.set(target, []); toast(e.message, 'err'); }
  }
  const list = el.querySelector('.c-list');
  if (!list) return;
  const items = threads.get(target);
  if (!items) return;
  patch(list, items.length ? items.map((c) => `<li><div class="meta">${player(c.name, { av: 20 })}${clanBadge(c.name, { size: 14 })}<span>${ago(c.ts)}</span></div><p>${esc(c.text)}</p></li>`).join('') : `<li>${emptyArt('chat', 'Noch keine Kommentare – schreib den ersten.', { size: 'sm' })}</li>`);
}

function rerenderThreads(target) {
  for (const el of document.querySelectorAll('.comments')) if (el.dataset.target === target) renderComments(el.parentElement, target);
}

document.addEventListener('input', (e) => {
  if (e.target.matches('.c-form textarea')) e.target.closest('form').querySelector('[data-count]').textContent = `${e.target.value.length} / 280`;
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('.c-form');
  if (!f) return;
  e.preventDefault();
  const ta = f.querySelector('textarea');
  const text = ta.value.trim();
  if (text.length < 2) { toast('Kommentar ist zu kurz', 'err'); return; }
  try {
    await request('comment', { target: f.dataset.target, text });
    ta.value = '';
    f.querySelector('[data-count]').textContent = '0 / 280';
    toast('Kommentar veröffentlicht.', 'ok');
  } catch (err) { toast(err.message, 'err'); }
});

export function onComment(c) {
  const list = threads.get(c.target);
  if (!list) return;
  if (!list.some((x) => x.id === c.id)) list.unshift(c);
  rerenderThreads(c.target);
}
export function onCommentDeleted(id) {
  for (const [target, list] of threads) {
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) { list.splice(i, 1); rerenderThreads(target); }
  }
}

// ================================================================ Posteingang

/** Kurzvorschau für die Community-Seite: die neuesten Meldungen, alles Weitere im Posteingang */
function inboxHtml() {
  const items = (S.inbox.items ?? []).filter((i) => !i.arch);
  const n = (S.inbox.unread ?? 0) + (S.dms?.unread ?? 0);
  if (!items.length) return emptyArt('inbox', 'Keine Benachrichtigungen – neue Meldungen zu Orders, Battles und Erfolgen erscheinen hier.', { size: 'sm' });
  return `<p class="small">${n ? `<b>${int(n)} ungelesen</b>` : 'Alles gelesen.'}</p><ul class="inbox inbox-mini">${items.slice(0, 3).map((i) => `<li class="${i.read ? '' : 'unread'}"><span class="ic">${itemBadge(i, 26)}</span>
    <div><div class="meta"><b>${esc(i.title)}</b><span>${ago(i.ts)}</span></div>${i.text ? `<p class="small">${esc(i.text)}</p>` : ''}</div></li>`).join('')}</ul>
    <div class="btn-row"><button type="button" class="btn small" data-act="view" data-view="post">${icon('inbox', { size: 16 })} Zum Posteingang</button></div>`;
}

/** Posteingang öffnen – eigene Seite wie ein Mailprogramm (js/inbox.js) */
export function openInbox() { navigate('post'); }

export async function markRead(ids, { confirm = false } = {}) {
  try {
    const r = await request('read', ids ? { ids } : {}, { feedback: confirm });
    S.inbox = r.inbox;
    changed('inbox');
    if (confirm && !ids) toast('Alle Meldungen als gelesen markiert.', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

export function onInboxItem(m) {
  S.inbox.items = [m.item, ...(S.inbox.items ?? []).filter((x) => x.id !== m.item.id)].slice(0, 200);
  S.inbox.unread = m.unread;
  changed('inbox');
  showNotice(m.item, m.ch);   // Toast/Push je nach Benachrichtigungs-Einstellung (notifyprefs.js)
}

function renderBell() {
  const n = (S.inbox.unread ?? 0) + (S.dms?.unread ?? 0);
  const c = $('#bellCount');
  c.hidden = !n;
  setText(c, n > 99 ? '99+' : String(n));
  $('#bellBtn').setAttribute('aria-label', `Posteingang${n ? `, ${n} ungelesen` : ''}`);
  if (S.view === 'community') renderCommunity();
}

// ================================================================ Profile
export async function openProfile(name) {
  try {
    const r = await request('profile', { name });
    const p = r.profile;
    const mix = Object.entries(p.sectorMix ?? {}).sort((a, b) => b[1] - a[1]);
    const bs = p.battleStats ?? { w: 0, l: 0, d: 0 };
    const { el, close } = openModal(`
      ${profileHeadHtml(p)}
      <h2 class="prof-h lk-prof-h"><span>${esc(p.name)}</span>${p.career ? ` <span class="car-ptitle" title="Titel aus der Karriere">${esc(p.career.title)}</span>` : ''} ${p.rival ? kiBadge : ''} ${p.rival ? '' : p.online ? '<span class="online" title="online">● online</span>' : '<span class="muted small">offline</span>'}</h2>
      <div class="kpis">
        <div><small>Rendite (Saison)</small><b>${chg(p.returnPct)}</b></div>
        <div><small>Rang</small><b>${p.rank ? `${int(p.rank.rank)} / ${int(p.rank.of)}` : p.rival ? 'außer Konkurrenz' : 'nicht gewertet'}</b></div>
        <div><small>Stufe</small><b>${int(p.level)}</b></div>
        <div><small>Liga</small><b>${esc(p.tier)}</b></div>
        <div><small>Battle-Elo</small><b>${int(p.elo)}</b></div>
        <div><small>Battles S/N/U</small><b>${int(bs.w)}/${int(bs.l)}/${int(bs.d)}</b></div>
        <div><small>Trades</small><b>${int(p.trades)}</b></div>
        <div><small>Follower</small><b>${int(p.followers)}</b></div>
      </div>
      ${p.rival ? `<div class="rival-card"><b>${esc(p.rival.title)}</b> · computergesteuerter Rivale${p.rival.active ? '' : ' (pausiert)'}<p>${esc(p.rival.desc)}</p>${p.rival.view?.note ? `<p><span class="muted small">Aktuelles Lagebild:</span> ${icon('chat')} „${esc(p.rival.view.note)}“</p>` : ''}${profileInterviewsHtml(p.rival.interviews)}<p class="muted small">Rivalen sehen nur, was du auch siehst, und handeln nach denselben Regeln (Gebühren, Margin, Börsenaufsicht).</p></div>` : ''}
      ${profileImgHtml(p) || (p.me && !p.rival) ? `<p class="prof-img">${p.me && !p.rival ? lookEditBtn() : ''}${profileImgHtml(p)}</p>` : ''}
      <p class="muted small">Dabei seit ${dateY(p.joined)} · ${int(p.seasonsPlayed)} ${plural(p.seasonsPlayed, 'Saison', 'Saisons')} · beste Saisonrendite ${pct(p.bestReturn)}</p>
      ${careerProfileHtml(p.career)}
      ${netBadgeHtml(p.net)}
      <h3 class="h4">Sektor-Mix <span class="muted small">(grob, ohne Positionen)</span></h3>
      ${mix.length ? mix.map(([k, v]) => `<div class="flow-row"><span>${esc(S.info?.sectors?.[k]?.name ?? k)}</span>${meter(v / 100)}<span class="num">${int(v)} %</span></div>`).join('') : '<p class="muted">Keine Aktien im Depot.</p>'}
      ${p.rival ? '' : vitrineHtml(p.achievements, p.showcase ?? [], { me: !!p.me })}
      <details class="lk-allach"><summary>Alle Erfolge <small class="muted">${int((p.achievements ?? []).length)}</small></summary>
      <div class="ach-row">${(p.achievements ?? []).map((a) => `<span class="ach-chip" title="${esc(a.desc)}">${icon(a.icon)} ${esc(a.title)}</span>`).join('') || '<span class="muted">noch keine</span>'}</div></details>
      ${!p.me && loggedIn() ? `<div class="dlg-actions">
        <button type="button" class="btn ghost" data-pf="${p.following ? 'unfollow' : 'follow'}">${p.following ? 'Nicht mehr folgen' : 'Folgen'}</button>
        ${p.dm && !p.rival ? (p.dm.can ? '<button type="button" class="btn ghost" data-pf="dm">Nachricht schreiben</button>' : '') : ''}
        <button type="button" class="btn" data-pf="challenge">Zum Battle herausfordern</button></div>
        ${p.dm && !p.rival && !p.dm.can ? `<p class="muted small">${icon('lock', { size: 14 })} ${esc(p.dm.why ?? 'Keine Nachrichten möglich')}${/nur Nachrichten von Freunden/.test(p.dm.why ?? '') ? `. Sobald ${esc(p.name)} dir folgt oder ihr im selben Clan seid, könnt ihr schreiben – und ${esc(p.name)} kann dir jederzeit zuerst schreiben.` : ''}</p>` : ''}` : ''}`,
    { label: `Profil ${p.name}`, cls: 'profile-modal' });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pf]');
      if (!b) return;
      if (b.dataset.pf === 'challenge') { close(); navigate('battles', { challenge: p.name }); return; }
      if (b.dataset.pf === 'dm') { close(); openDmWith(p.name, navigate); return; }
      try {
        const res = await request(b.dataset.pf, { name: p.name });
        S.friends = res.friends; changed('friends');
        toast(b.dataset.pf === 'follow' ? `Du folgst jetzt ${p.name}.` : `Du folgst ${p.name} nicht mehr.`, 'ok');
        close();
      } catch (err) { toast(err.message, 'err'); }
    });
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ Community-Ansicht
export async function loadFriends() {
  if (!loggedIn()) return;
  try { S.friends = (await request('friends')).friends; changed('friends'); } catch { /* egal */ }
}

// Aufbau wie „Mein Tag“: Kennzahlen-Kopf mit dem einen nächsten Schritt, Freunde (online zuerst, gekürzt), rechts
// Posteingang-Vorschau, Einladen und Interviews; am Handy einspaltig, Freundesliste als Zeilen statt Tabelle
const FR_CAP = 8;
let frAll = false;
const cmKpi = (label, value, sub, to, urgent = false) => `<button type="button" class="td-kpi cm-k${urgent ? ' urgent' : ''}" data-act="cmJump" data-to="${to}"><small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;

function communityHeadHtml(fr) {
  const online = fr.filter((f) => f.online);
  const unread = (S.inbox?.unread ?? 0) + (S.dms?.unread ?? 0);
  const inv = S.info?.invites?.enabled ? S.invites : null;
  const iv = S.interviews ?? [];
  const k = [
    cmKpi('Freunde', int(fr.length), fr.length ? `${int(online.length)} online${fr.some((f) => f.inBattle) ? ` · ${int(fr.filter((f) => f.inBattle).length)} im Battle` : ''}` : 'du folgst noch niemandem', 'cmFriends'),
    cmKpi('Posteingang', unread ? `${int(unread)} <small>ungelesen</small>` : 'alles gelesen', ((n) => `${int(n)} ${plural(n, 'Meldung', 'Meldungen')}`)((S.inbox?.items ?? []).filter((i) => !i.arch).length), 'cmInbox', unread > 0),
  ];
  if (inv) k.push(cmKpi('Eingeladen', `${int(inv.counts?.registered ?? 0)} <small>dabei</small>`, `${int(inv.counts?.sent ?? 0)} verschickt · ${int(inv.counts?.active ?? 0)} aktiv`, 'cmInvite'));
  k.push(cmKpi('Interviews', int(iv.length), iv.length ? 'vom Parkett' : 'noch keine', 'cmInterviews'));
  let title, sub = '', btn;
  const free = online.find((f) => !f.inBattle);
  if (!fr.length) { title = 'Folge deinem ersten Spieler'; sub = 'Freunde siehst du hier mit Rendite, Elo und Online-Status.'; btn = '<button type="button" class="btn small" data-act="cmJump" data-to="followName">Spieler suchen</button>'; }
  else if (unread) { title = `${int(unread)} ungelesene ${unread === 1 ? 'Meldung' : 'Meldungen'}`; sub = 'Nachrichten, Erfolge und Hinweise im Posteingang.'; btn = `<button type="button" class="btn small" data-act="view" data-view="post">Zum Posteingang</button>`; }
  else if (free) { title = `${esc(free.name)} ist online`; sub = 'Fordere deinen Freund zu einem Battle heraus.'; btn = `<button type="button" class="btn small" data-act="challengeName" data-name="${esc(free.name)}">Zum Battle herausfordern</button>`; }
  else if (inv && !(inv.counts?.registered > 0)) { title = 'Lade Freunde ein'; sub = 'Beim ersten Handel bekommt ihr beide XP.'; btn = '<button type="button" class="btn small" data-act="inviteShare">Einladen</button>'; }
  else { title = 'Finde weitere Spieler'; sub = 'Profil ansehen, folgen oder herausfordern.'; btn = '<button type="button" class="btn small" data-act="cmJump" data-to="ppFind">Spieler finden</button>'; }
  return `<div class="cm-kpis">${k.join('')}</div><div class="td-next cm-next"><span class="td-next-k">Als Nächstes</span><span class="td-next-t"><b>${title}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</span>${btn}</div>`;
}

function friendsHtml(fr) {
  if (!fr.length) return `<div class="cm-none">${emptyArt('users', 'Suche oben nach einem Namen oder klicke auf einen Spieler, z. B. in der Rangliste.', { title: 'Du folgst noch niemandem', size: 'sm' })}</div>`;
  const list = [...fr].sort((a, b) => (b.online - a.online) || (b.inBattle - a.inBattle) || (b.returnPct - a.returnPct));
  const shown = frAll || list.length <= FR_CAP + 1 ? list : list.slice(0, FR_CAP);
  const btn = list.length > FR_CAP + 1 ? `<button type="button" class="td-more" data-act="cmMore" aria-expanded="${frAll}">${frAll ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return `<table class="friends cm-fr"><thead><tr><th>Spieler</th><th class="num">Rendite</th><th class="num">Elo</th><th class="num">Stufe</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
    ${shown.map((f) => `<tr><td class="cm-name"><span class="${f.online ? 'online' : 'offline'}" aria-label="${f.online ? 'online' : 'offline'}">●</span> ${player(f.name, { av: 28 })}${clanBadge(f.name, { size: 16 })}${f.inBattle ? ' <span class="badge-s battle">im Battle</span>' : ''}<small class="muted block">${f.online ? 'online' : `zuletzt ${ago(f.lastSeen)}`}</small></td>
      <td class="num" data-l="Rendite">${chg(f.returnPct)}</td><td class="num" data-l="Elo">${int(f.elo)}</td><td class="num" data-l="Stufe">${int(f.level)}</td>
      <td class="row-actions"><button type="button" class="btn ghost small" data-act="challengeName" data-name="${esc(f.name)}">Battle</button><button type="button" class="btn ghost small" data-act="unfollow" data-name="${esc(f.name)}" data-k="unf-${esc(f.name)}">Entfolgen</button></td></tr>`).join('')}</tbody></table>${btn}`;
}

function renderCommunity() {
  const el = $('#v-community');
  if (!loggedIn()) { patch(el, '<div class="card"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um Freunde und Benachrichtigungen zu sehen.</p></div></div>'); return; }
  const fr = S.friends ?? [];
  const iv = (S.interviews ?? []).length ? interviewsCardHtml()
    : `<div class="card stage-iv-card"><h2 class="card-h"><span>${icon('chat', { size: 18 })} Interviews vom Parkett</span></h2><div class="body">${emptyArt('mic', 'Nach großen Gewinnen oder Verlusten sprechen die Rivalen mit den Wirtschaftsmedien.', { title: 'Noch keine Interviews', size: 'sm' })}</div></div>`;
  patch(el, `<div class="page cm">
    <div class="cm-head" aria-label="Community auf einen Blick">${communityHeadHtml(fr)}</div>
    <div class="cm-grid">
    <div class="col-stack"><div class="card" id="cmFriends"><h2 class="card-h"><span class="ch-t">Freunde</span> <span class="muted small">${int(fr.length)}</span></h2><div class="body cm-follow">
      <form class="inline-form" id="followForm"><label class="sr" for="followName">Spieler zum Folgen</label><input id="followName" data-k="followName" ${ppAttrs('friend')} placeholder="Name suchen oder Vorschlag wählen" minlength="3" maxlength="20"><button type="submit" class="btn">Folgen</button></form></div>
      <div class="body flush">${S.friends ? friendsHtml(fr) : skelHtml('list', { n: 3, label: 'Freunde werden geladen …' })}</div>
    </div>
    ${findCardHtml()}</div>
    <div class="col-stack"><div class="card" id="cmInbox"><h2 class="card-h"><span class="ch-t">Posteingang</span></h2><div class="body">${inboxHtml()}</div></div>
    <div id="cmInvite">${inviteCardHtml()}</div>
    <div id="cmInterviews">${iv}</div></div>
  </div></div>`);
}

/** Spieler finden: Name suchen, Profil öffnen */
function findCardHtml() {
  return `<div class="card pp-find"><h2 class="card-h"><span class="ch-t">Spieler finden</span></h2><div class="body">
    <form class="inline-form" id="ppFindForm" role="search"><label class="sr" for="ppFind">Spieler suchen</label><input id="ppFind" data-k="ppFind" ${ppAttrs('profile')} placeholder="Name eingeben – Profil öffnen" maxlength="20"><button type="submit" class="btn ghost">Profil</button></form>
    <p class="muted small">Vorschläge beim Antippen: deine Freunde und wer gerade online ist.</p></div></div>`;
}

/** Zu einer Karte oder einem Feld springen und kurz hervorheben */
function cmJump(id) {
  const el = document.getElementById(id);
  if (!el || el.offsetParent === null) return;
  const field = el.matches('input, select, textarea');
  const card = el.querySelector?.('.card') ?? el.closest('.card') ?? el;
  (field ? el : card).scrollIntoView({ block: field ? 'center' : 'start', behavior: 'smooth' });
  card.classList.remove('td-flash');
  void card.offsetWidth;
  card.classList.add('td-flash');
  setTimeout(() => card.classList.remove('td-flash'), 2200);
  if (field) el.focus({ preventScroll: true });
}

// ================================================================ Init
export function initSocial(nav) {
  navigate = nav;
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'profile') openProfile(a.dataset.name);
    else if (act === 'inbox') { if (loggedIn()) openInbox(); }
    else if (act === 'cmJump') cmJump(a.dataset.to);
    else if (act === 'cmMore') { frAll = !frAll; renderCommunity(); }
    else if (act === 'readAll') markRead(null, { confirm: true });
    else if (act === 'readOne') markRead([a.dataset.id], { confirm: true });
    else if (act === 'unfollow') {
      try { S.friends = (await request('unfollow', { name: a.dataset.name })).friends; changed('friends'); toast(`Du folgst ${a.dataset.name} nicht mehr.`, 'ok'); } catch (err) { toast(err.message, 'err'); }
    } else if (act === 'challengeName') navigate('battles', { challenge: a.dataset.name });
  });
  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'ppFindForm') {
      e.preventDefault();
      const inp = $('#ppFind'), name = inp.value.trim();
      if (name.length < 2) { fieldError(inp, 'Bitte mindestens 2 Zeichen eingeben'); return; }
      openProfile(name);
      return;
    }
    if (e.target.id !== 'followForm') return;
    e.preventDefault();
    const inp = $('#followName'), name = inp.value.trim();   // Wert erst beim Absenden lesen (Spielerauswahl)
    if (!name) { fieldError(inp, 'Bitte einen Spielernamen eingeben oder einen Vorschlag wählen'); return; }
    try {
      S.friends = (await request('follow', { name })).friends; changed('friends'); toast(`Du folgst jetzt ${name}.`, 'ok');
      inp.value = ''; forgetPlayers('friend');
    } catch (err) { if (!fieldError(inp, err.message)) toast(err.message, 'err'); }
  });
  // Spieler finden: Wahl eines Eintrags öffnet gleich das Profil
  document.addEventListener('pp-pick', (e) => { if (e.target.id === 'ppFind') { openProfile(e.detail.name); e.target.value = ''; } });
  sub('inbox profile dms', renderBell);
  sub('friends invites interviews clanmarks', () => { if (S.view === 'community') renderCommunity(); });
}

export const showCommunity = () => { renderCommunity(); loadFriends(); loadInvites(); loadInterviews(); };
