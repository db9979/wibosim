// Stufen im Browser: Gesperrtes wird nicht ausgeblendet, sondern dezent mit Schloss, „ab Stufe X“ und Erklärung gezeigt.
// Stand kommt mit dem Profil (S.profile.unl, Server: unlocks.js); die Tabelle teilt sich der Browser mit dem Server
// (unlocks.js). Hier: Reiter „Freischaltungen“ (Aufgaben & Ligen), Hinweise im Orderticket, bei Hebelprodukten und in
// Battles/Clans/Politik, Hinweis beim Freischalten und „Alle Funktionen sofort freischalten“ im Profil.
import { S, sub, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, ask, closeAllModals } from './ui.js';
import { esc, $, int, meter, dateY } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { burstFrom } from './celebrate.js';
import { chOk } from './notifyprefs.js';
import { CARD_HELP } from './helptext.js';
import { UNL_FEATURES, UNL_FREE, UNL_BY_ID, UNL_ADV_TYPES, UNL_ONB_TITLE, UNL_FINAL, UNL_MAX_LEVEL, unlReqText, unlMissText, unlKindFeature, unlNavLocks, unlStages, unlXpFor, unlViewFeatures } from './unlocks.js';

let go = () => {};

// Karten-Hilfe zur Übersicht (Überschrift „Freischaltungen“)
CARD_HELP.freischaltungen ??= {
  match: ['Freischaltungen'], title: 'Freischaltungen', chapter: 'start', terms: ['XP', 'Liga'],
  what: 'Neue Konten starten auf Stufe 1 mit dem Wichtigsten: Aktien (auch abends und am Wochenende), Depot, Zeitung, Aufgaben, Abstimmen, Tippspiel, Community und Coach. Die Stufen 2 bis 9 schalten je ein bis zwei Funktionen frei, Stufe 10 ist der Abschluss mit dem Abzeichen „Börsenprofi“.',
  how: ['Die Stufe steigt mit Erfahrungspunkten (XP) aus Aufgaben, Erfolgen, Battles, Tipps und dem geführten Einstieg. Stufe N braucht 50 × (N − 1) × N XP: Stufe 5 ab 1.000 XP, Stufe 8 ab 2.800 XP, Stufe 10 ab 4.500 XP.', '„Stufe 4“ ist dein Erfahrungsstand, „7 von 12 Funktionen frei“ zählt, was du davon schon nutzen kannst – manche Funktionen brauchen zusätzlich ein paar Trades und Handelstage.', 'Trades zählen über alle Saisons; Handelstage ab deiner Anmeldung.', 'Manche Funktionen werden auch durch eine Aufgabe aus dem Einstieg frei – etwa die erweiterten Orderarten, sobald du einen Stopp gesetzt hast.', 'Einmal freigeschaltet bleibt frei. KI-Agenten mit deinem Handelsschlüssel haben dieselben Freischaltungen wie du.'],
  effect: 'Gesperrte Funktionen siehst du trotzdem – mit Schloss und Erklärung. Zuschauen, abstimmen und verkaufen geht immer.',
  tip: 'Du kennst dich schon aus? Im Profil kannst du alle Funktionen sofort freischalten.',
};

/** Stand vom Server (oder null, solange nicht angemeldet) */
export const unlState = () => (loggedIn() ? S.profile?.unl ?? null : null);
/** Zustand einer Funktion: null = frei (oder unbekannt), sonst {f, req, miss} */
export function unlLock(id) {
  const st = unlState();
  if (!st?.on) return null;
  const x = st.features?.find((y) => y.id === id);
  if (!x || x.open) return null;
  return { f: UNL_BY_ID[id], req: x.req, miss: x.miss ?? {} };
}

const moreBtn = (f, cls = 'linkish') => (f.help ? `<button type="button" class="${cls}" data-help="${esc(f.help)}">Mehr erfahren</button>`
  : f.term ? `<button type="button" class="${cls}" data-term="${esc(f.term)}">Mehr erfahren</button>` : '');
const altText = (req) => (req.onb && UNL_ONB_TITLE[req.onb] ? ` – oder nach der Einstiegsaufgabe „${UNL_ONB_TITLE[req.onb]}“` : '');

/** Schmaler Hinweis mit Schloss (Ticket, Hebelprodukte, Bereiche); leer, wenn frei */
export function unlNoteHtml(id, { what } = {}) {
  const lk = unlLock(id);
  if (!lk) return '';
  const { f, req, miss } = lk;
  const left = unlMissText(miss);
  return `<div class="unl-note" role="note" data-unl="${esc(id)}">
    <span class="unl-ic" aria-hidden="true">${icon('lock', { size: 18 })}</span>
    <div class="unl-nb"><b>${esc(what ?? f.short ?? f.title)} <span class="unl-req">${esc(unlReqText(req))}</span></b>
      <small>${esc(f.text)}</small>
      <small class="unl-left">${left ? `Dir fehlen ${esc(left)}` : 'Gleich frei'}${esc(altText(req))}.</small></div>
    <div class="unl-acts">${moreBtn(f)}<button type="button" class="linkish" data-act="unlShow">Alle Stufen</button></div>
  </div>`;
}

// ================================================================ Übersicht (Aufgaben & Ligen → Stufen)
function rowHtml(x) {
  const f = UNL_BY_ID[x.id];
  if (!f) return '';
  const left = unlMissText(x.miss ?? {});
  const state = x.open
    ? `<span class="unl-st on">${icon('check', { size: 14 })} ${x.at ? `frei seit ${esc(dateY(x.at))}` : 'frei'}</span>`
    : `<span class="unl-st off">${icon('lock', { size: 14 })} ${esc(left || 'gleich frei')}</span>`;
  return `<li class="unl-row${x.open ? ' is-open' : ''}">
    <span class="unl-fi" aria-hidden="true">${icon(f.icon, { size: 22 })}</span>
    <div class="unl-fb"><b>${esc(f.title)}</b><small class="unl-req">${esc(unlReqText(x.req))}${esc(altText(x.req))}</small><p class="unl-text">${esc(f.text)}</p></div>
    <div class="unl-fs">${state}${moreBtn(f, 'linkish small')}</div>
    <span class="sr">${x.open ? 'freigeschaltet' : 'gesperrt'}</span>
  </li>`;
}

/** Eine Stufe der Leiter 1–10: Kopf mit Nummer und XP, darunter, was sie freischaltet */
function stageHtml(stg, st, feats) {
  const lvl = st.level ?? 1;
  const reached = lvl >= stg.level;
  const cur = lvl === stg.level || (stg.level === UNL_MAX_LEVEL && lvl > UNL_MAX_LEVEL);
  const cls = `unl-stage${reached ? ' is-done' : ''}${cur ? ' is-cur' : ''}${!reached && stg.level === lvl + 1 ? ' is-next' : ''}${stg.final ? ' is-final' : ''}`;
  const xp = unlXpFor(stg.level);
  const head = `<div class="unl-stage-h"><span class="unl-stage-n" aria-hidden="true">${reached ? icon('check', { size: 16 }) : int(stg.level)}</span>
    <b>Stufe ${int(stg.level)}${stg.free ? ' · von Anfang an' : stg.final ? ' · Abschluss' : ''}</b>
    <small class="muted">${stg.level === 1 ? 'Start' : `ab ${int(xp)} XP`}${cur ? ' · <b class="unl-here">du bist hier</b>' : ''}</small></div>`;
  let body = '';
  if (stg.free) body = `<ul class="unl-free">${UNL_FREE.map((x) => `<li>${icon(x.icon ?? 'check', { size: 15 })} <b>${esc(x.title)}</b> <small class="muted">${esc(x.text)}</small></li>`).join('')}</ul>`;
  else if (stg.final) body = `<div class="unl-final">${art('medal', { cls: 'unl-final-art', c1: '#fff1a8', c2: '#e3a21a', inner: '<text x="32" y="44" text-anchor="middle" font-size="17" font-weight="800" fill="#6b4708">10</text>' })}
      <div><b>${esc(UNL_FINAL.title)}</b><p class="unl-text">${esc(UNL_FINAL.text)}</p></div></div>`;
  const rows = stg.features.map((id) => feats.find((x) => x.id === id)).filter(Boolean);
  if (rows.length) body += `<ul class="unl-list">${rows.map(rowHtml).join('')}</ul>`;
  return `<li class="${cls}"${cur ? ' aria-current="step"' : ''}>${head}${body}</li>`;
}

export function unlocksHtml() {
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  const st = unlState();
  if (!st) return '<p class="muted">Lade …</p>';
  const feats = st.features ?? UNL_FEATURES.map((f) => ({ id: f.id, open: true, req: f, miss: {} }));
  const nOpen = feats.filter((x) => x.open).length;
  const lvl = st.level ?? 1;
  const span = Math.max(1, (st.nextXp ?? 1) - (st.levelXp ?? 0));
  const lvlBar = meter(((st.xp ?? 0) - (st.levelXp ?? 0)) / span, { label: `Fortschritt bis Stufe ${int(lvl + 1)}`, cls: 'unl-meter' });
  const stagesTop = Math.min(lvl, UNL_MAX_LEVEL);
  const head = `<div class="unl-head">${art(st.on ? 'key' : 'sparkles', { cls: 'unl-art' })}
    <div class="unl-hb"><h3 class="h4">Stufen und Freischaltungen <button type="button" class="help-q" data-help="freischaltungen" aria-label="Hilfe: Stufen und Freischaltungen" title="Hilfe: Stufen und Freischaltungen">?</button></h3>
      <div class="unl-kpis" role="group" aria-label="Dein Stand">
        <div class="unl-kpi"><small>Deine Stufe</small><b>${int(lvl)}<span class="muted"> / ${int(UNL_MAX_LEVEL)}</span></b></div>
        <div class="unl-kpi"><small>Funktionen frei</small><b>${int(st.on ? nOpen : feats.length)}<span class="muted"> von ${int(feats.length)}</span></b></div>
        <div class="unl-kpi"><small>Erfahrung</small><b>${int(st.xp)} XP</b></div>
      </div>
      ${lvlBar}<p class="small">${lvl >= UNL_MAX_LEVEL ? `Alle Stufen geschafft – noch ${int((st.nextXp ?? 0) - (st.xp ?? 0))} XP bis Stufe ${int(lvl + 1)}.` : `Noch <b>${int((st.nextXp ?? 0) - (st.xp ?? 0))} XP</b> bis Stufe ${int(lvl + 1)}.`}${st.on ? ` ${int(st.trades)} Trades · ${int(st.days)} Handelstage dabei.` : ''}</p>
      ${st.on ? '<p class="muted small">Die Stufe misst deine Erfahrung; manche Funktionen brauchen zusätzlich ein paar Trades und Handelstage. Einmal frei bleibt frei.</p>'
    : `<p class="small">${st.allOpen ? 'Auf diesem Server ist alles sofort freigeschaltet.' : st.legacy ? 'Du bist schon länger dabei – bei dir ist alles freigeschaltet.' : st.optOut ? 'Du hast alle Funktionen sofort freigeschaltet.' : 'Alles freigeschaltet.'}</p>
        <p class="muted small">Neue Spieler bekommen die Funktionen Schritt für Schritt. Die Leiter zeigt, was auf welcher Stufe dazukommt.</p>`}
    </div></div>`;
  const stages = (st.stages ?? unlStages({})).map((x) => stageHtml(x, st, feats)).join('');
  const list = `<h4 class="unl-sub">Stufe 1 bis ${int(UNL_MAX_LEVEL)}</h4><ol class="unl-stages" style="--unl-done:${int(stagesTop)}">${stages}</ol>`;
  const foot = st.on ? `<div class="unl-foot"><p class="muted small">Du kennst dich schon aus? Dann schalte alles auf einmal frei – auch Leerverkauf, Hebelprodukte und die eigene Firma. Das lässt sich nicht rückgängig machen.</p>
    <button type="button" class="btn ghost small" data-act="unlOptOut">Alle Funktionen sofort freischalten</button></div>` : '';
  return `<div class="unl-page">${head}${list}${foot}</div>`;
}

// ================================================================ Profil: alles sofort freischalten
export function unlFieldsetHtml() {
  const st = unlState();
  if (!st?.on) return '';
  return `<fieldset class="unl-fs-set"><legend>Freischaltungen</legend>
    <p class="muted small">Neue Konten bekommen Funktionen Schritt für Schritt. Du bist auf Stufe ${int(st.level)}; ${int(st.features.filter((x) => x.open).length)} von ${int(st.features.length)} Funktionen sind frei. Erfahrene Spieler können alles sofort freischalten – auch die eigene Firma.</p>
    <div class="btn-row"><button type="button" class="btn ghost small" data-act="unlOptOut">Alle Funktionen sofort freischalten</button><button type="button" class="linkish small" data-act="unlShow">Übersicht</button></div></fieldset>`;
}

async function optOut(btn) {
  const ok = await ask({ title: 'Alle Funktionen sofort freischalten?', ok: 'Alles freischalten',
    html: '<p>Leerverkauf, Hebelprodukte, Übernahmen, Politik, Battles gegen Spieler, die eigene Firma und alle anderen Funktionen stehen dir dann sofort zur Verfügung. Das ist für Spieler gedacht, die sich an der Börse schon auskennen.</p><p class="muted small">Lässt sich nicht rückgängig machen. Erfahrungspunkte und Stufe bleiben, wie sie sind; das Abzeichen „Börsenprofi“ gibt es weiterhin erst auf Stufe 10.</p>' });
  if (!ok) return;
  try {
    const r = await request('unlOptOut', { confirm: true });
    S.profile = { ...S.profile, unl: r.unl };
    changed('profile');
    const set = btn?.closest('.unl-fs-set');
    if (set) set.remove();
    toast('Alle Funktionen sind freigeschaltet. Die Hilfe zu jeder Funktion findest du im Handbuch.', 'ok', { title: 'Freigeschaltet' });
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ Orderticket
let ticketKey = '';
/** nach jedem Aktualisieren des Tickets (trade.js): gesperrte Orderarten markieren, Hinweis zur Wertpapierart */
export function unlTicket() {
  const sel = $('#oType');
  if (!sel) return;
  const adv = unlLock('advorders');
  const tag = adv ? ` (${unlReqText(adv.req).replace(/ ·.*$/, '')})` : '';
  for (const o of sel.options) {
    if (!UNL_ADV_TYPES.has(o.value)) continue;
    o.dataset.unlBase ??= o.textContent;   // neu aufgebaute Liste (trade.js): Beschriftung ohne Zusatz merken
    const base = o.dataset.unlBase;
    const want = adv ? `${base}${tag}` : base;
    if (o.textContent !== want) o.textContent = want;
    if (o.disabled !== !!adv) o.disabled = !!adv;
  }
  for (const id of ['oBracket', 'oOco']) {
    const c = document.getElementById(id);
    if (!c) continue;
    if (c.disabled !== !!adv) { c.disabled = !!adv; if (adv) c.checked = false; }
    const lbl = c.closest('label');
    let s = lbl?.querySelector('.unl-inline');
    if (adv && lbl && !s) { lbl.insertAdjacentHTML('beforeend', `<small class="unl-inline">${icon('lock', { size: 12 })} ${esc(tag.trim().replace(/[()]/g, ''))}</small>`); s = null; }
    if (!adv && s) s.remove();
  }
  // Hinweis unter Kaufen/Verkaufen: gesperrte Wertpapierart oder Verkauf ohne Bestand (Leerverkauf)
  const t = S.tickerMap.get(S.symbol);
  const side = $('#ticket .seg.side')?.dataset.on ?? 'buy';
  let id = null, what = null;
  if (S.account === 'main' || !S.account) {
    const held = S.portfolio?.positions?.find((x) => x.symbol === S.symbol)?.qty ?? 0;
    if (side === 'buy' && held >= 0) id = unlKindFeature(t?.kind);
    else if (side === 'sell' && held <= 0) { id = 'short'; what = 'Leerverkauf (Verkauf ohne Bestand)'; }
  }
  const html = id ? unlNoteHtml(id, { what }) : '';
  const key = `${id}|${html.length}|${adv ? 1 : 0}`;
  if (key === ticketKey && (!!html === !!$('#unlTicketNote'))) return;
  ticketKey = key;
  let box = $('#unlTicketNote');
  if (!html) { box?.remove(); return; }
  if (!box) {
    const anchor = $('#ticket .seg.side');
    if (!anchor) return;
    anchor.insertAdjacentHTML('afterend', '<div id="unlTicketNote" class="unl-ticket" aria-live="polite"></div>');
    box = $('#unlTicketNote');
  }
  box.innerHTML = html;
}

// ================================================================ Bereiche (Battles, Clans, Politik)
/** Hinweis im Bereich: erste noch gesperrte Funktion dieses Bereichs (z. B. Battles: erst Schnell-Battle, dann gegen Spieler) */
export function viewBarHtml(view) {
  const id = unlViewFeatures(view).find((x) => unlLock(x));
  if (!id) return { html: '', watch: '' };
  const f = UNL_BY_ID[id];
  const openOne = unlViewFeatures(view).find((x) => x !== id && !unlLock(x));
  const what = f.viewNote ?? `Mitmachen bei ${f.short ?? f.title}`;
  const watch = f.viewFree ? `${f.viewFree} – ${esc(f.viewNote ?? f.short ?? f.title)} ${esc(unlReqText(unlLock(id).req).replace(/ ·.*$/, ''))}.`
    : openOne ? `${esc(UNL_BY_ID[openOne].short ?? UNL_BY_ID[openOne].title)} geht schon jetzt.` : 'Zuschauen und Stöbern geht schon jetzt.';
  return { html: unlNoteHtml(id, { what }), watch };
}
function paintViewBar() {
  const view = document.body.dataset.view;
  const { html, watch } = viewBarHtml(view);
  let bar = $('#unlViewBar');
  if (!html) { if (bar) { bar.hidden = true; bar.innerHTML = ''; } return; }
  if (!bar) {
    const vh = $('#vhead');
    if (!vh) return;
    vh.insertAdjacentHTML('afterend', '<div id="unlViewBar" class="unl-viewbar"></div>');
    bar = $('#unlViewBar');
  }
  const full = `${html}<p class="unl-watch muted small">${watch}</p>`;
  if (bar.innerHTML !== full) bar.innerHTML = full;
  bar.hidden = false;
}

// ================================================================ Schloss in Navigation und „Mehr“-Kacheln
/** Schloss-Markierung für einen Bereich (rein, testbar): Inhalt und Tooltip; Kacheln zeigen „ab Stufe X“ sichtbar */
export function navLockHtml(lk, tile = false) {
  const tip = `Noch gesperrt – ${lk.text}. Zuschauen geht schon.`;
  return { tip, html: `${icon('lock', { size: tile ? 13 : 12 })}${tile ? `<b>${esc(lk.text)}</b>` : ''}<span class="sr">, noch gesperrt – ${esc(lk.text)}, Zuschauen geht</span>` };
}
/** Schloss an einem Unterreiter, der ganz an einer gesperrten Funktion hängt (z. B. Politik → Vorlagen); leer, wenn frei */
export function unlTabLockHtml(id) {
  const lk = unlLock(id);
  if (!lk) return '';
  const { tip, html } = navLockHtml({ id, text: `ab Stufe ${lk.req.level}` });
  return `<span class="nav-lock" title="${esc(tip)}">${html}</span>`;
}
const NAV_SEL = '#mainnav > button[data-view], #v-mehr .more-item[data-view]';
function paintNavLocks() {
  const locks = unlNavLocks(unlState());
  for (const b of document.querySelectorAll(NAV_SEL)) {
    const lk = locks[b.dataset.view];
    let el = b.querySelector(':scope > .nav-lock');
    if (!lk) {
      if (el) { el.remove(); if (b.dataset.lockTip === b.title) b.removeAttribute('title'); delete b.dataset.lockTip; }
      continue;
    }
    const tile = b.classList.contains('more-item');
    const { tip, html } = navLockHtml(lk, tile);
    if (!el) { el = document.createElement('span'); el.className = `nav-lock${tile ? ' nav-lock-tile' : ''}`; b.append(el); }
    if (el.dataset.k !== lk.text) { el.innerHTML = html; el.dataset.k = lk.text; }
    if (b.title !== tip) { b.title = tip; b.dataset.lockTip = tip; }
  }
}

// ================================================================ Stufenaufstieg (Feierkarte, appmessages.js)
/**
 * Inhalt der Feierkarte zum Stufenaufstieg (rein, testbar): nennt, was frei wurde, oder was als Nächstes kommt.
 * m = { level, unlocked: [ids], next: {id, level, miss} | null, final } – miss: „noch 2 Trades“, wenn die Stufe schon reicht
 */
export function levelUpCard(m, nav = go) {
  const fs = (m.unlocked ?? []).map((id) => UNL_BY_ID[id]).filter(Boolean);
  const nx = m.next ? UNL_BY_ID[m.next.id] : null;
  const list = fs.length ? `<ul class="cel-unl" aria-label="Neu freigeschaltet">${fs.map((f) => `<li>${icon(f.icon, { size: 18 })}<span><b>${esc(f.short ?? f.title)}</b><small>${esc(f.text)}</small></span></li>`).join('')}</ul>` : '';
  const text = m.final ? 'Alle Stufen geschafft: Du bekommst das Abzeichen „Börsenprofi“ und kannst den Profiltitel „Börsenprofi“ unter Karriere wählen.'
    : fs.length ? `Neu frei auf Stufe ${m.level}:`
      : nx ? `Deine Erfahrung wächst. Als Nächstes: ${nx.short ?? nx.title}${m.next.miss ? ` – ${m.next.miss}` : m.next.level > m.level ? ` ab Stufe ${m.next.level}` : ''}.` : 'Deine Erfahrung wächst – weiter so.';
  return { art: m.final ? 'trophy' : fs.length ? 'key' : 'levelup', kicker: 'Stufenaufstieg', title: `Stufe ${m.level} erreicht`, text, extraHtml: list, burst: m.final ? 'confetti' : 'sparks',
    action: fs.length || m.final ? { label: 'Alle Stufen ansehen', run: () => nav('fortschritt', { tab: 'unlocks' }) } : { label: 'Zu den Aufgaben', run: () => nav('fortschritt', { tab: 'quests' }) } };
}

// ================================================================ Start
export function initUnlocks(nav) {
  go = nav;
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="unlOptOut"], [data-act="unlShow"]');
    if (!a) return;
    if (a.dataset.act === 'unlShow') { if (a.closest('.modal-bg, .modal, dialog')) closeAllModals(); go('fortschritt', { tab: 'unlocks' }); return; }
    optOut(a);
  });
  on('unlock', (m) => {
    if (S.profile && m.unl) { S.profile = { ...S.profile, unl: m.unl }; changed('profile'); }
    if (!chOk(m) || !m.ids?.length || m.withLevel) return;   // Stufenaufstieg: die Feier nennt die neuen Funktionen
    const fs = m.ids.map((id) => UNL_BY_ID[id]).filter(Boolean);
    const first = fs[0];
    const el = toast(`${fs.length === 1 ? esc(first.text) : `${fs.map((f) => `<b>${esc(f.short ?? f.title)}</b>`).join(', ')} sind jetzt frei.`} <span class="unl-toast-acts">${fs.length === 1 ? moreBtn(first) : ''}<button type="button" class="linkish" data-act="unlShow">Alle Stufen</button></span>`,
      'gold', { title: `Neu freigeschaltet: ${fs.map((f) => f.short ?? f.title).join(', ')}`, html: true, art: 'key', ms: 9000 });
    if (el) burstFrom(el, 'sparks', { n: 22 });
  });
  sub('profile', () => { paintViewBar(); unlTicket(); paintNavLocks(); });
  // „Mehr“-Kacheln werden neu aufgebaut (app.js) – Schloss danach wieder setzen
  const more = document.getElementById('v-mehr');
  if (more) new MutationObserver(() => paintNavLocks()).observe(more, { childList: true });
  paintNavLocks();
  new MutationObserver(() => paintViewBar()).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
}
