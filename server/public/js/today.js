// „Mein Tag“: zentrale Übersicht über alles, was gerade für den Spieler ansteht – nach Dringlichkeit gruppiert,
// mit Frist und einem Knopf, der direkt an die richtige Stelle springt. Dazu die Zähler im Kopf („N zu tun“),
// an den Menüpunkten, am „Mehr“-Knopf und im Mehr-Menü. Die Einträge berechnet der Server (todo.js) und schickt
// sie bei jeder Änderung als Nachricht „todo“; „Gesehen“ (Erledigtes quittieren) und „Für heute ausblenden“ laufen über WebSocket-Aktionen.
import { art } from './art.js';
import { S, sub, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast } from './ui.js';
import { esc, $, $$, int, chg, countdown, now, when, patch, setText } from './util.js';
import { selectSymbol } from './trade.js';
import { openDerivTicket } from './derivs.js';
import { setPolTab } from './politics.js';
import { showRecap } from './progress.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { onbCardHtml, initOnboarding } from './onboarding.js';
import { showPaper } from './info.js';
import { openCoachChat } from './coach.js';

const GROUPS = [
  ['urgent', 'Sofort handeln', 'urgent'], ['today', 'Heute fällig', 'alarm'], ['claim', 'Erledigt – XP gutgeschrieben', 'gift'],
  ['watch', 'Im Blick behalten', 'eye'], ['start', 'Erste Schritte', 'go'],
];
const COUNTED = new Set(['urgent', 'today', 'claim']);
// Beschriftung des Sprung-Knopfs je Bereich (Einträge können mit btn eine eigene mitbringen)
const BTN = {
  margin: 'Zum Depot', recalls: 'Eindecken', takeover: 'Andienen', parliament: 'Abstimmen', agm: 'Abstimmen', ipo: 'Zeichnen',
  predict: 'Tippen', battles: 'Antworten', tournaments: 'Anmelden', clans: 'Ansehen', quests: 'Ansehen', achievements: 'Ansehen',
  recap: 'Ansehen', holdings: 'Zum Wert', alerts: 'Zum Wert', orders: 'Orders prüfen', strikes: 'Ansehen',
};
// Menüpunkte, die am Handy unter „Mehr“ liegen
const MORE_VIEWS = ['termine', 'parlament', 'battles', 'clans', 'fortschritt', 'community', 'news', 'hilfe'];

let go = () => {};
/** Weitere Dialog-Ziele (target.act) aus anderen Modulen, z. B. Saisonziele (exp.js) */
const ACTS = new Map();
export function registerTodoAct(name, fn) { ACTS.set(name, fn); }

const items = () => (loggedIn() ? S.todo?.items ?? [] : []);
/** offene Tagesaufgaben ({done, n}) oder null, wenn alle erledigt sind */
const questsOpen = () => { const q = loggedIn() ? S.todo?.quests : null; return q && q.done < q.n ? q : null; };
const counted = () => items().filter((i) => COUNTED.has(i.group));
const targetView = (t) => t?.view ?? (t?.act === 'recap' ? 'fortschritt' : null);

// ================================================================ Zähler
/** Anzahl offener Einträge je Ansicht und ob etwas Dringendes dabei ist */
function perView() {
  const out = {};
  for (const it of counted()) {
    const v = targetView(it.target);
    if (!v) continue;
    const x = (out[v] ??= { n: 0, urgent: false });
    x.n++;
    if (it.group === 'urgent') x.urgent = true;
  }
  return out;
}
const sum = (pv, views) => views.reduce((a, v) => ({ n: a.n + (pv[v]?.n ?? 0), urgent: a.urgent || !!pv[v]?.urgent }), { n: 0, urgent: false });

function setBadge(btn, c, label) {
  if (!btn) return;
  let el = btn.querySelector(':scope > .nav-count');
  if (!c?.n) { el?.remove(); return; }
  if (!el) { el = document.createElement('span'); el.className = 'nav-count'; btn.append(el); }
  setText(el, c.n > 99 ? '99+' : String(c.n));
  el.classList.toggle('urgent', !!c.urgent);
  el.setAttribute('aria-label', `${c.n} ${label}`);
}

/** Zähler an Kopf, Menüleisten und Mehr-Menü setzen */
export function paintCounts() {
  const pv = perView();
  const all = counted();
  const total = { n: all.length, urgent: all.some((i) => i.group === 'urgent') };
  const q = questsOpen();
  const btn = $('#todoBtn');
  if (btn) {
    btn.hidden = !loggedIn() || !S.todo;
    btn.classList.toggle('urgent', total.urgent);
    btn.classList.toggle('none', !total.n);
    setText($('#todoN'), total.n ? String(total.n) : '✓');
    // „erledigt“ nur, wenn auch die Tagesaufgaben geschafft sind – sonst ist bloß nichts fällig
    setText($('#todoL'), total.n ? 'zu tun' : q ? 'nichts fällig' : 'erledigt');
    btn.setAttribute('aria-label', total.n ? `${total.n} zu tun${total.urgent ? ', davon dringend' : ''} – Mein Tag`
      : q ? `nichts fällig – Mein Tag; Tagesaufgaben ${q.done} von ${q.n} erledigt` : 'erledigt – Mein Tag: alles erledigt');
  }
  for (const b of $$('#mainnav [data-view]')) {
    const v = b.dataset.view;
    setBadge(b, v === 'heute' ? total : v === 'markt' ? sum(pv, ['markt', 'handeln']) : pv[v], 'offen');
  }
  for (const b of $$('#bnav [data-view]')) {
    const v = b.dataset.view;
    setBadge(b, v === 'heute' ? total : v === 'mehr' ? sum(pv, MORE_VIEWS) : pv[v], 'offen');
  }
  for (const b of $$('#v-mehr .more-item[data-view]')) setBadge(b, pv[b.dataset.view], 'offen');
  // Punkt am „Mehr“-Knopf nur noch für ungelesene Meldungen, wenn dort keine Zahl steht
  const md = $('#moreDot');
  if (md) md.hidden = !((S.inbox?.unread ?? 0) + (S.dms?.unread ?? 0)) || !!sum(pv, MORE_VIEWS).n;
}

// ================================================================ Ansicht
function headHtml() {
  const p = S.portfolio, m = S.market;
  const parts = [];
  if (p) parts.push(`Depot ${chg(p.dayPnLPct ?? 0)} ${p.daySince === 'close' ? 'seit Schluss' : 'heute'}`);
  if (p?.rank) parts.push(`Rang <b>${int(p.rank.rank)}</b> von ${int(p.rank.of)}`);
  else if (p) parts.push(`<span class="muted">ohne Rang (${int(p.trades)}/${int(p.minTradesRanked)} Trades)</span>`);
  const n = counted().length;
  const q = questsOpen();
  parts.push(n ? `<b>${int(n)}</b> ${n === 1 ? 'Aufgabe' : 'Aufgaben'} offen` : q ? 'nichts fällig' : 'nichts offen');
  if (S.todo?.quests?.n) parts.push(`<button type="button" class="linkish" data-act="view" data-view="fortschritt" data-tab="quests">Tagesaufgaben <b>${int(S.todo.quests.done)}/${int(S.todo.quests.n)}</b></button>`);
  if (m) {
    const t = now();
    if (m.phase === 'continuous' && m.closeAt > t) parts.push(`Börse schließt in <span class="cd" data-until="${m.closeAt}">${countdown(m.closeAt - t)}</span>`);
    else if (m.phase === 'closing') parts.push('Schlussauktion läuft');
    else if (m.phase === 'preopen' || m.phase === 'opening') parts.push(`Börse öffnet in <span class="cd" data-until="${m.openAt}">${countdown(m.openAt - t)}</span>`);
    else if (m.after && m.afterEndsAt > t) parts.push(`${m.after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} bis ${when(m.afterEndsAt)}`);
    else if (m.openAt > t) parts.push(`Börse öffnet ${when(m.openAt)}`);
  }
  return parts.map((x) => `<span>${x}</span>`).join('<span class="sep" aria-hidden="true">·</span>');
}

function dueHtml(it) {
  if (!it.deadline) return '';
  const left = it.deadline - now();
  const soon = left < 3_600_000;
  return `<span class="td-due${soon ? ' soon' : ''}">${icon('timer')} ${left > 0 ? `noch <span class="cd" data-until="${it.deadline}">${countdown(left)}</span> · ` : ''}bis ${esc(when(it.deadline))}</span>`;
}

function itemHtml(it) {
  const t = it.target ?? {};
  const label = it.btn ?? BTN[it.area] ?? 'Öffnen';
  const sym = it.symbol ?? t.symbol;
  const jump = `<button type="button" class="btn small ${it.claim ? 'ghost' : ''}" data-act="todoGo" data-id="${esc(it.id)}" data-nofeedback>${esc(label)}</button>`;
  const claim = it.claim ? `<button type="button" class="btn small claim" data-act="todoClaim" data-id="${esc(it.id)}" title="Schon gutgeschrieben – nur noch als gesehen markieren">${icon('check', { size: 14 })} Gesehen</button>` : '';
  const hide = `<button type="button" class="linkish td-hide" data-act="todoHide" data-id="${esc(it.id)}" title="Bis 0 Uhr ausblenden – morgen wieder sichtbar">Für heute ausblenden</button>`;
  return `<li class="td-item" data-id="${esc(it.id)}"><span class="td-ic">${sym ? `${logo(sym, { size: 28 })}<span class="td-badge">${icon(it.icon, { size: 13 })}</span>` : icon(it.icon, { size: 22 })}</span>
    <div class="td-main"><b class="td-title">${esc(it.title)}</b>${it.detail ? `<span class="td-detail">${esc(it.detail)}</span>` : ''}${dueHtml(it)}</div>
    <div class="td-acts">${claim}${t.view || t.act ? jump : ''}${hide}</div></li>`;
}

function suggestion() {
  const m = S.market;
  if (!S.portfolio?.trades) return ['handeln', 'Zum Orderticket', 'Wie wäre es mit deinem ersten Kauf? Eine Limit-Order knapp über dem Briefkurs wird fast immer ausgeführt.'];
  if (m?.phase === 'continuous') return ['markt', 'Zum Markt', 'Die Börse ist offen – sieh dir die größten Bewegungen des Tages an oder sichere eine Position mit einem Stop-Loss ab.'];
  if (m?.after) return ['termine', 'Zum Plan', 'Abendhandel: Tippe im Prognose-Spiel auf den nächsten Tag und bereite deinen Plan für die Eröffnung vor.'];
  return ['battles', 'Zu den Battles', 'Zeit für ein Duell? Ein Schnell-Battle gegen den Index-Bot dauert nur ein paar Minuten.'];
}

function listHtml() {
  if (!loggedIn()) return '<div class="card"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button> – dann siehst du hier alles, was heute für dich ansteht: Abstimmungen, Hauptversammlungen, Tipps, Einladungen und Belohnungen.</p></div></div>';
  if (!S.todo) return '<p class="muted pad">Lade …</p>';
  const all = items().filter((i) => i.area !== 'onboarding');   // geführter Einstieg: eigene Karte (onboarding.js)
  const by = Object.fromEntries(GROUPS.map(([k]) => [k, all.filter((i) => i.group === k)]));
  let html = onbCardHtml();
  const real = all.filter((i) => i.group !== 'start');
  if (!real.length) {
    const [view, btn, text] = suggestion();
    html += `<div class="card td-empty"><div class="body"><p class="td-done">${art('coffee', { cls: 'td-art' })}</p><h3>Alles erledigt</h3><p class="muted">${esc(text)}</p>
      <button type="button" class="btn" data-act="view" data-view="${view}" data-nofeedback>${esc(btn)}</button></div></div>`;
  }
  for (const [k, label, ic] of GROUPS) {
    const list = by[k];
    if (!list.length) continue;
    html += `<section class="card td-group td-${k}" aria-label="${esc(label)}"><h3 class="td-gh">${icon(ic, { size: 18 })} ${esc(label)} <span class="td-gn">${int(list.length)}</span></h3>
      <ul class="td-list">${list.map(itemHtml).join('')}</ul></section>`;
  }
  const hid = S.todo.hidden ?? 0;
  if (hid) html += `<p class="muted small td-hidden">${int(hid)} ${hid === 1 ? 'Eintrag' : 'Einträge'} für heute ausgeblendet · <button type="button" class="linkish" data-act="todoUnhide">wieder einblenden</button></p>`;
  return html;
}

function render() {
  const el = $('#v-heute');
  if (!el) return;
  if (!el.querySelector('#tdHead')) {
    el.innerHTML = `<div class="page today"><div class="card today-card"><h2 class="card-h">Mein Tag</h2>
      <div class="body"><p class="td-head" id="tdHead"></p></div></div><div id="tdList" class="td-groups"></div></div>`;
  }
  patch($('#tdHead'), loggedIn() ? headHtml() : 'Dein Überblick über alles, was heute ansteht.');
  patch($('#tdList'), listHtml());
}

// ================================================================ Sprung an die richtige Stelle
function flash(id, tries = 25) {
  const el = document.getElementById(id);
  if (!el || el.offsetParent === null) { if (tries > 0) setTimeout(() => flash(id, tries - 1), 150); return; }
  const field = el.matches('input, select, textarea');
  const card = (field ? el.closest('.tender, fieldset, form') : null) ?? el.closest('.card') ?? el;
  (field ? el : card).scrollIntoView({ block: field ? 'center' : 'start', behavior: 'smooth' });
  card.classList.remove('td-flash');
  void card.offsetWidth;
  card.classList.add('td-flash');
  setTimeout(() => card.classList.remove('td-flash'), 2200);
  if (field) el.focus({ preventScroll: true });
}

function openTarget(it) {
  const t = it.target ?? {};
  if (t.act === 'recap') { showRecap(S.profile?.recap); return; }
  if (t.act === 'tutorial') { changed('tutorial'); return; }
  if (t.act === 'paper') { go('news'); showPaper(); return; }
  if (t.act === 'coach') { openCoachChat('coach'); return; }
  if (t.act && ACTS.has(t.act)) { ACTS.get(t.act)(t); return; }
  if (t.symbol) {
    selectSymbol(t.symbol, { go: true });
    if (t.stab) setTimeout(() => document.querySelector(`#sTabs [data-stab="${CSS.escape(t.stab)}"]`)?.click(), 0);
    if (t.deriv) setTimeout(() => openDerivTicket(t.deriv), 60);
  } else if (t.view) {
    if (t.view === 'parlament' && t.tab) setPolTab(t.tab);
    go(t.view, t.tab ? { tab: t.tab } : t.area ? { area: t.area } : {});
  }
  if (t.anchor) setTimeout(() => flash(t.anchor), 120);
}

async function act(type, id) {
  try {
    const r = await request(type, id ? { id } : {});
    S.todo = r.todo;
    changed('todo');
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}

export async function loadToday() {
  if (!loggedIn()) return;
  try { S.todo = (await request('todo')).todo; changed('todo'); } catch { /* egal */ }
}

export function initToday(nav) {
  go = nav;
  initOnboarding(openTarget);
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="todo"]');
    if (!a) return;
    const id = a.dataset.id;
    const it = items().find((x) => x.id === id);
    if (a.dataset.act === 'todoGo') { if (it) openTarget(it); }
    else if (a.dataset.act === 'todoHide') {
      if (await act('todoHide', id)) toast('Für heute ausgeblendet – ab 0 Uhr wieder sichtbar.', 'info', { ms: 3500 });
    } else if (a.dataset.act === 'todoUnhide') await act('todoUnhide');
    else if (a.dataset.act === 'todoClaim') {
      const r = await act('todoClaim', id);
      if (!r) return;
      const c = r.claimed ?? {};
      toast(id === 'quests' ? `${int(c.n)} ${c.n === 1 ? 'erledigte Aufgabe' : 'erledigte Aufgaben'} – die +${int(c.xp)} XP waren schon gutgeschrieben.` : id === 'achievements' ? 'Gesehen – alle Erfolge findest du unter „Aufgaben & Ligen“.' : 'Gesehen.', 'gold', { title: 'Erledigt' });
      if (it?.target?.act === 'recap') showRecap(S.profile?.recap);
    }
  });
  on('todo', (m) => { S.todo = m.todo; changed('todo'); });
  sub('todo profile inbox dms', () => { paintCounts(); if (S.view === 'heute') render(); });
  sub('portfolio', () => { if (S.view === 'heute') patch($('#tdHead'), headHtml()); });
  let lastPhase = null;
  sub('market', () => {
    if (S.view !== 'heute' || !loggedIn()) return;
    const ph = `${S.market?.phase}|${S.market?.after ?? ''}`;
    if (ph !== lastPhase) { lastPhase = ph; render(); }
  });
}

export function showToday() {
  render();
  paintCounts();
  loadToday();
}
