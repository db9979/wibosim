// Erlebnis: „Während du weg warst“ (Zusammenfassung nach längerer Abwesenheit), Leserbriefe in der Börsenzeitung
// und Saisonziele zum Auswählen. Die Daten berechnet der Server (away.js, letters.js, seasongoals.js).
import { art } from './art.js';
import { S, sub, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, openModal } from './ui.js';
import { esc, int, eur, pct, chg, when, meter, player } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { kiTag, loadPaper } from './press.js';
import { showPaper } from './info.js';
import { registerTodoAct } from './today.js';
import { openInbox } from './social.js';

let go = () => {};
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ================================================================ Während du weg warst
let awayModal = null;
let awayFor = null;    // Spieler, für den schon nachgefragt wurde (einmal je Anmeldung)

const durTxt = (h) => (h >= 48 ? `${int(Math.floor(h / 24))} Tage` : `${int(Math.max(1, Math.round(h)))} Stunden`);
const KIND_CLS = { Insolvenz: 'bad', Börsenrückzug: 'bad', Dividende: 'good', Split: 'info', Kapitalmaßnahme: 'info', Rating: 'info', 'Übernahme/Fusion': 'info', Abspaltung: 'info', Börsengang: 'info', Zahlen: 'info', Unternehmen: 'info' };

function awayHtml(v) {
  const d = v.depot ?? {};
  const rk = v.rank ?? {};
  const o = v.orders ?? {};
  const kpi = (lbl, val, sub) => `<div class="xa-kpi"><small>${lbl}</small><b>${val}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  const rankMove = rk.before && rk.now && rk.before !== rk.now
    ? `<span class="${rk.now < rk.before ? 'up' : 'down'}">${icon(rk.now < rk.before ? 'chart-up' : 'chart-down', { size: 13 })} von Platz ${int(rk.before)}</span>` : rk.now ? 'unverändert' : '';
  const kpis = [
    d.seasonChanged ? kpi('Depot', eur(d.now, 0), 'neue Saison') : kpi('Depot', chg(d.pct ?? 0), `${(d.diff ?? 0) >= 0 ? '+' : '−'}${eur(Math.abs(d.diff ?? 0), 0)} · jetzt ${eur(d.now, 0)}`),
    kpi('Rang', rk.now ? `Platz ${int(rk.now)}` : '–', rk.now ? rankMove : 'noch nicht in der Wertung'),
    kpi('Orders', int(o.filled ?? 0), `ausgeführt${o.stops ? ` · ${int(o.stops)} Stopp${o.stops === 1 ? '' : 's'}` : ''}${o.expired ? ` · ${int(o.expired)} verfallen` : ''}`),
  ].join('');
  const sec = (ic, title, body) => `<section class="xa-sec"><h3 class="xa-h">${icon(ic, { size: 16 })} ${esc(title)}</h3>${body}</section>`;
  const parts = [];
  if (o.list?.length || o.stopList?.length || o.expired || v.dividends?.n) {
    const rows = (o.list ?? []).map((x) => `<li><button type="button" class="xa-row" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 22 })}<span class="xa-row-t"><b>${x.side === 'buy' ? 'Kauf' : 'Verkauf'} ${int(x.qty)} × ${esc(x.name)}</b><small class="muted">zu ${eur(x.price)} · ${esc(when(x.ts))}</small></span>${x.realized ? `<span class="xa-row-v ${x.realized > 0 ? 'up' : 'down'}">${x.realized > 0 ? '+' : '−'}${eur(Math.abs(x.realized), 0)}</span>` : ''}</button></li>`);
    for (const t of o.stopList ?? []) rows.push(`<li class="xa-note">${icon('alarm', { size: 15 })}<span>${esc(t)}</span></li>`);
    if (o.expired) rows.push(`<li class="xa-note">${icon('hourglass', { size: 15 })}<span>${int(o.expired)} Order${o.expired === 1 ? '' : 's'} verfallen oder abgelaufen</span></li>`);
    if (v.dividends?.n) rows.push(`<li class="xa-note">${icon('euro', { size: 15 })}<span>${int(v.dividends.n)} Dividendenzahlung${v.dividends.n === 1 ? '' : 'en'}: <b class="up">${eur(v.dividends.sum)}</b></span></li>`);
    parts.push(sec('exchange', 'Deine Orders', `<ul class="xa-list">${rows.join('')}</ul>`));
  }
  if (v.corp?.length) {
    parts.push(sec('news', 'Zu deinen Werten', `<ul class="xa-list">${v.corp.map((c) => `<li><button type="button" class="xa-row" data-act="sym" data-sym="${esc(c.symbol)}">${logo(c.symbol, { size: 22 })}<span class="xa-row-t"><span class="xa-chip ${KIND_CLS[c.kind] ?? 'info'}">${esc(c.kind)}</span> ${esc(c.title)}</span></button></li>`).join('')}</ul>`));
  }
  if (v.laws?.length) parts.push(sec('parliament', 'Beschlossene Gesetze', `<ul class="xa-list">${v.laws.map((l) => `<li class="xa-note">${icon('check', { size: 15 })}<span>${esc(l.title)}</span></li>`).join('')}</ul>`));
  const so = v.social ?? {};
  if (so.dms || so.inbox || so.invites) {
    const b = [];
    if (so.dms) b.push(`<button type="button" class="btn ghost small" data-xa="dms">${icon('chat', { size: 15 })} ${int(so.dms)} ungelesene Unterhaltung${so.dms === 1 ? '' : 'en'}</button>`);
    if (so.inbox) b.push(`<button type="button" class="btn ghost small" data-xa="inbox">${icon('inbox', { size: 15 })} ${int(so.inbox)} neue Meldung${so.inbox === 1 ? '' : 'en'}</button>`);
    if (so.invites) b.push(`<button type="button" class="btn ghost small" data-xa="today">${icon('mail', { size: 15 })} ${int(so.invites)} Einladung${so.invites === 1 ? '' : 'en'}</button>`);
    parts.push(sec('mail', 'Post für dich', `<div class="xa-btns">${b.join('')}</div>`));
  }
  if (v.papers?.length) {
    parts.push(sec('news', 'Verpasste Zeitungsausgaben', `<ul class="xa-list">${v.papers.map((x) => `<li><button type="button" class="xa-row" data-xa="paper" data-id="${esc(x.id)}">${icon('news', { size: 20 })}<span class="xa-row-t"><b>Die Schlussglocke Nr. ${int(x.nr)}</b><small class="muted">${esc(x.headline)}</small></span>${icon('go', { size: 16 })}</button></li>`).join('')}</ul>`));
  }
  if (!parts.length) parts.push(`<p class="muted small xa-calm">${art('coffee', { cls: 'xa-calm-art' })} Ansonsten war es ruhig – keine Orders, keine Meldungen zu deinen Werten.</p>`);
  return `<div class="xa">
    <header class="xa-head">${art('coffee', { cls: 'xa-art' })}<div><p class="xa-kicker">Willkommen zurück</p><h2>Während du weg warst</h2>
      <p class="muted small">${durTxt(v.hours)} · seit ${esc(when(v.since))}</p></div></header>
    <p class="xa-line" id="xaLine">${esc(v.line?.text ?? '')} ${kiTag(v.line?.by)}</p>
    <div class="xa-kpis">${kpis}</div>
    ${parts.join('')}
    <div class="xa-foot"><button type="button" class="btn" data-xa="ok" autofocus>Alles klar</button></div>
  </div>`;
}

function showAway(v) {
  if (!v || awayModal) return;
  const m = openModal(awayHtml(v), { label: 'Während du weg warst', cls: 'xa-modal', onClose: () => { awayModal = null; request('awayAck', {}, { feedback: false }).catch(() => {}); } });
  awayModal = { ...m, v };
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-xa], [data-act="sym"]');
    if (!b) return;
    const what = b.dataset.xa;
    m.close();
    if (what === 'paper') { go('news'); showPaper(); loadPaper(b.dataset.id); }
    else if (what === 'inbox') openInbox?.();
    else if (what === 'dms') go('community');
    else if (what === 'today') go('heute');
  });
}

async function checkAway() {
  if (!loggedIn() || !S.profile?.name) return;
  if (awayFor === S.profile.name) return;
  awayFor = S.profile.name;
  try { const r = await request('away', {}, { feedback: false }); if (r.away) showAway(r.away); } catch { /* egal */ }
}

// ================================================================ Saisonziele
let goalsModal = null;

function goalCard(x, g, picked) {
  const prog = g.progress.find((p) => p.id === x.id);
  const on = picked.has(x.id);
  const st = prog?.state;
  const badge = st === 'ok' ? `<span class="xg-st ok">${icon('check', { size: 13 })} ${g.done ? 'erreicht' : 'zurzeit erreicht'}</span>` : st === 'failed' ? `<span class="xg-st bad">verfehlt</span>` : st ? '<span class="xg-st">auf dem Weg</span>' : '';
  const input = g.canPick ? `<input type="checkbox" class="xg-cb" name="goal" value="${esc(x.id)}"${on ? ' checked' : ''} aria-describedby="xg-d-${esc(x.id)}">` : '';
  return `<li class="xg-item${on ? ' on' : ''}${st ? ` st-${st}` : ''}"><label class="xg-lab">${input}<span class="xg-ic">${icon(x.icon, { size: 22 })}</span>
    <span class="xg-txt"><span class="xg-top"><b>${esc(x.title)}</b>${badge}</span><small id="xg-d-${esc(x.id)}" class="muted">${esc(x.desc)}</small>
    ${prog ? `${meter(prog.pct, { label: `Fortschritt ${x.title}`, cls: `xg-meter ${st ?? ''}` })}<small class="xg-val">${esc(prog.value)}</small>` : ''}</span></label></li>`;
}

function goalsHtml(g) {
  const picked = new Set(g.picked);
  const list = g.canPick ? g.list : g.list.filter((x) => picked.has(x.id));
  const head = g.canPick
    ? `Wähle bis zu ${int(g.max)} Ziele für Saison ${int(g.season)}. Ändern geht bis Tag ${int(g.pickDays)} der Saison (heute: Tag ${int(g.seasonDay)}).`
    : picked.size ? `Deine Ziele für Saison ${int(g.season)} – ausgewertet wird am Saisonende.` : `Die Wahl ist für diese Saison vorbei (bis Tag ${int(g.pickDays)}). Zur nächsten Saison geht es wieder.`;
  return `<div class="xg">
    <header class="xa-head">${art('flag', { cls: 'xa-art' })}<div><p class="xa-kicker">Persönliche Herausforderung</p><h2>Saisonziele</h2><p class="muted small">${esc(head)}</p></div></header>
    ${list.length ? `<form class="xg-form"><fieldset><legend class="sr">Saisonziele</legend><ul class="xg-list">${list.map((x) => goalCard(x, g, picked)).join('')}</ul></fieldset>
      <p class="muted small xg-rew">${icon('medal', { size: 15 })} Belohnung je erreichtem Ziel: ${int(g.xp)} Erfahrungspunkte und Abzeichen – kein Spielgeld. Das Ergebnis steht im Saisonrückblick.</p>
      ${g.canPick ? `<div class="xa-foot"><span class="xg-count muted small" aria-live="polite"></span><button type="submit" class="btn">Ziele speichern</button></div>` : ''}</form>` : ''}
  </div>`;
}

async function openGoals() {
  if (!loggedIn()) return;
  let g;
  try { g = (await request('goals', {}, { feedback: false })).goals; } catch (e) { toast(e.message, 'err'); return; }
  if (!g.enabled) { toast('Saisonziele sind zurzeit abgeschaltet.', 'info'); return; }
  goalsModal?.close();
  const m = openModal(goalsHtml(g), { label: 'Saisonziele', cls: 'xg-modal', onClose: () => { goalsModal = null; } });
  goalsModal = m;
  const form = m.el.querySelector('.xg-form');
  const count = () => {
    const boxes = [...m.el.querySelectorAll('.xg-cb')];
    const n = boxes.filter((b) => b.checked).length;
    for (const b of boxes) { b.disabled = !b.checked && n >= g.max; b.closest('.xg-item')?.classList.toggle('on', b.checked); }
    const c = m.el.querySelector('.xg-count');
    if (c) c.textContent = `${n} von ${g.max} gewählt`;
  };
  form?.addEventListener('change', count);
  count();
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = [...m.el.querySelectorAll('.xg-cb:checked')].map((b) => b.value);
    try {
      await request('goalsPick', { ids });
      m.close();
      toast(ids.length === 1 ? 'Saisonziel gespeichert – viel Erfolg!' : 'Saisonziele gespeichert – viel Erfolg!', 'ok', { title: 'Saisonziele', art: 'flag' });
    } catch (err) { toast(err.message, 'err'); }
  });
}

/** Für den Saisonrückblick: gewählte Ziele mit Fortschritt bzw. Ergebnis */
export function goalsReviewHtml(x) {
  if (!x?.list?.length) return '';
  return `<section class="sv-goals"><p class="sv-lbl">${icon('flag', { size: 16 })} Saisonziele ${x.final ? `· ${int(x.hits)} von ${int(x.list.length)} erreicht` : '· Zwischenstand'}</p>
    <ul>${x.list.map((g) => `<li class="st-${esc(g.state)}"><span class="xg-ic">${icon(g.icon, { size: 18 })}</span><span><b>${esc(g.title)}</b><small class="muted">${esc(g.value)}</small></span>
      <span class="xg-st ${g.state === 'ok' ? 'ok' : g.state === 'failed' ? 'bad' : ''}">${g.state === 'ok' ? (x.final ? 'erreicht' : 'auf Kurs') : g.state === 'failed' ? 'verfehlt' : 'offen'}</span></li>`).join('')}</ul></section>`;
}

// ================================================================ Leserbriefe
/** Abschnitt „Leserbriefe“ in der Zeitung (press.js), mit Knopf zum Schreiben */
export function lettersSectionHtml(issue) {
  const list = issue?.letters ?? [];
  if (!list.length && !loggedIn()) return '';
  return `<section class="pr-art pr-letters" aria-label="Leserbriefe"><h3 class="pr-h">Leserbriefe</h3>
    ${list.length ? list.map((l) => `<blockquote class="pr-letter"><p>${esc(l.text)}</p><footer>– ${player(l.name)}</footer></blockquote>`).join('')
      : '<p class="muted small">In dieser Ausgabe gibt es noch keine Leserbriefe.</p>'}
    ${loggedIn() ? `<p class="pr-letter-cta"><button type="button" class="btn ghost small" data-act="letterWrite">${icon('doc', { size: 15 })} Leserbrief schreiben</button></p>` : ''}
    ${list.length ? '<p class="muted small pr-letter-note">Leserbriefe geben die Meinung der Schreibenden wieder, nicht die der Redaktion.</p>' : ''}
  </section>`;
}

const ST = { new: ['wird geprüft', ''], ok: ['angenommen – erscheint in der nächsten Ausgabe', 'up'], no: ['nicht veröffentlicht', 'muted'], printed: ['erschienen', 'up'] };

async function writeLetter() {
  if (!loggedIn()) return;
  let mine;
  try { mine = (await request('letterMine', {}, { feedback: false })).letters; } catch (e) { toast(e.message, 'err'); return; }
  if (!mine.enabled) { toast('Leserbriefe sind zurzeit abgeschaltet.', 'info'); return; }
  const own = mine.list.length ? `<div class="xl-own"><h3 class="xa-h">${icon('archive', { size: 15 })} Deine letzten Briefe</h3><ul class="xa-list">${mine.list.map((l) => `<li class="xa-note"><span><span class="xl-st ${ST[l.status]?.[1] ?? ''}">${esc(ST[l.status]?.[0] ?? l.status)}</span> <small class="muted">${esc(when(l.ts))}</small><br>${esc(l.text)}</span></li>`).join('')}</ul></div>` : '';
  const m = openModal(`<div class="xl">
    <header class="xa-head">${art('paper', { cls: 'xa-art' })}<div><p class="xa-kicker">Die Schlussglocke</p><h2>Leserbrief schreiben</h2>
      <p class="muted small">Deine Meinung zur aktuellen Ausgabe oder zum Geschehen in Wiborien. Die Redaktion (Spielleitung) wählt aus; veröffentlichte Briefe erscheinen in der nächsten Ausgabe mit deinem Spielernamen.</p></div></header>
    ${mine.canSend ? `<form class="xl-form"><label for="xlText" class="xl-lab">Dein Brief</label>
      <textarea id="xlText" maxlength="${int(mine.max)}" rows="6" required minlength="15" placeholder="Sehr geehrte Redaktion, …" aria-describedby="xlHint xlCount"></textarea>
      <p class="xl-meta"><small id="xlHint" class="muted">Höchstens ${int(mine.max)} Zeichen, einer pro Tag. Keine Links, keine Beleidigungen.</small><small id="xlCount" class="muted num" aria-live="polite">0 / ${int(mine.max)}</small></p>
      <div class="xa-foot"><button type="submit" class="btn">${icon('mail', { size: 15 })} Einreichen</button></div></form>`
      : `<p class="xl-done">${icon('check', { size: 16 })} Du hast heute schon einen Leserbrief eingereicht – morgen gern wieder.</p>`}
    ${own}</div>`, { label: 'Leserbrief schreiben', cls: 'xl-modal' });
  const ta = m.el.querySelector('#xlText');
  const cnt = m.el.querySelector('#xlCount');
  ta?.addEventListener('input', () => { cnt.textContent = `${int(ta.value.length)} / ${int(mine.max)}`; });
  m.el.querySelector('.xl-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await request('letterSend', { text: ta.value });
      m.close();
      toast('Danke! Dein Leserbrief liegt der Redaktion vor.', 'ok', { title: 'Leserbrief eingereicht', art: 'paper' });
    } catch (err) { toast(err.message, 'err'); }
  });
}

// ================================================================ Einbinden
export function initExp(nav) {
  go = nav;
  registerTodoAct('seasonGoals', () => openGoals());
  sub('profile', () => { if (loggedIn()) checkAway(); else awayFor = null; });
  on('awayLine', (m) => {
    if (!awayModal || awayModal.v.at !== m.at) return;
    awayModal.v.line = m.line;
    const el = awayModal.el.querySelector('#xaLine');
    if (el) { el.innerHTML = `${esc(m.line.text)} ${kiTag(m.line.by)}`; if (!reduce()) el.classList.add('xa-fresh'); }
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="letterWrite"], [data-act="seasonGoals"]');
    if (!a) return;
    if (a.dataset.act === 'letterWrite') writeLetter(); else openGoals();
  });
}
