// Turniere (K.-o.-System) in der Battles-Ansicht: Liste, Anmeldung/Abmeldung, Turnierbaum, laufende Paarungen
// mit „Zuschauen“ (nutzt das bestehende Zuschauen der Battles) und die letzten Turniersieger.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast } from './ui.js';
import { esc, $, int, num, pct, countdown, now, when, patch } from './util.js';
import { icon } from './icons.js';
import { reportHtml } from './playerai.js';
import { avatar } from './avatar.js';
import { clanBadge } from './clanmark.js';
import { trophySvg } from './art/trophy.js';
import { podiumPlaces, podiumSvg } from './art/podium.js';   // Siegerehrung auf dem Podest
import { cheer } from './fx/cheer.js';
import { burstFrom } from './celebrate.js';
import { reducedMotion } from './fx/motion.js';

const STATUS = { signup: 'Anmeldung offen', running: 'läuft', done: 'beendet', cancelled: 'abgesagt' };
const durLabel = (m) => (m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} Tag${m >= 2880 ? 'e' : ''}` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);
let topCeremony = null;   // Turnier, dessen Siegerehrung oben steht
const openSet = new Map();   // Turnier-ID → vom Spieler auf- (true) oder zugeklappt (false); sonst Vorgabe je Status

// Turnierbaum als Grafik: Spalten je Runde (Paarungen mittig zwischen ihren Vorgängern), Verbindungslinien als SVG
// darüber (nach dem Zeichnen gemessen), der eigene Weg hervorgehoben, rechts der erzeugte Pokal mit dem Sieger.
function side(m, k, me) {
  const name = m[`${k}Name`];
  const seed = m[`${k}Seed`];
  const ret = m[`${k}Return`];
  const won = m.status === 'done' && m.winnerName && m.winnerName === name;
  const out = m.status === 'done' && name && !won;
  const val = Number.isFinite(ret) ? `<span class="tb-ret num"${m.wkKind === 'tip' ? ' title="Montags-Tipp: mittlere Abweichung der Tipps vom Schlusskurs – weniger ist besser"' : ''}>${m.wkKind === 'tip' ? (ret ? `Ø ${num(-ret)} %` : '–') : pct(ret, 1)}</span>` : '';
  return `<div class="tb-p${won ? ' win' : ''}${out ? ' out' : ''}${name && name === me ? ' me' : ''}"${name ? ` title="${esc(name)}${seed ? ` (gesetzt ${int(seed)})` : ''}"` : ''}>${name ? `${avatar(name, { size: 20 })}<span class="tb-n">${esc(name)}</span>${clanBadge(name, { size: 12, cls: 'tb-emb' })}` : '<span class="tb-n muted">Freilos</span>'}${val}</div>`;
}

function bracketHtml(t) {
  if (!t.rounds.length) return '';
  const me = S.profile?.name;
  const R = Math.max(t.totalRounds, t.rounds.length);
  const cols = [];
  for (let r = 0; r < R; r++) {
    const real = t.rounds[r];
    const n = real ? real.matches.length : Math.max(1, (t.rounds[0].matches.length) >> r);
    const ms = real ? real.matches : Array.from({ length: n }, () => null);
    cols.push(`<div class="tb-col"><h4>${esc(real?.name ?? roundTitle(r, R))}</h4><div class="tb-ms">${ms.map((m, i) => m
      ? `<div class="tb-m ${m.status}${m.me ? ' me' : ''}" data-r="${r}" data-i="${i}" data-w="${esc(m.winnerName ?? '')}"${m.note && !(m.note === 'Freilos' && (!m.aName || !m.bName)) ? ` title="${esc(m.note)}"` : ''}>${side(m, 'a', me)}${side(m, 'b', me)}${m.status === 'running' ? '<span class="tb-live" aria-label="läuft"></span>' : ''}</div>`
      : `<div class="tb-m pending" data-r="${r}" data-i="${i}"><div class="tb-p"><span class="tb-n muted">offen</span></div><div class="tb-p"><span class="tb-n muted">offen</span></div></div>`).join('')}</div></div>`);
  }
  const champ = t.status === 'done' && t.winnerName;
  cols.push(`<div class="tb-col tb-champ"><h4>Pokal</h4><div class="tb-ms"><div class="tb-m tb-cup${champ ? ' won' : ''}${champ && champ === me ? ' me' : ''}" data-r="${R}" data-i="0">${trophySvg(t.id, { size: 46, dim: !champ, label: champ ? `Pokal von ${champ}` : 'Pokal wartet auf den Sieger' })}
    ${champ ? `<span class="tb-champ-n">${avatar(champ, { size: 22 })}<b>${esc(champ)}</b></span>` : '<span class="muted small">wartet</span>'}</div></div></div>`);
  const running = t.rounds.flatMap((r) => r.matches).filter((m) => m.status === 'running');
  const live = running.length ? `<ul class="plain tb-livel">${running.map((m) => `<li${m.me ? ' class="me"' : ''}><span>${esc(m.aName ?? '–')} <span class="muted">vs.</span> ${esc(m.bName ?? '–')}
      <small class="muted block">${m.paused ? `${icon('hourglass', { size: 14 })} pausiert${m.resumeAt ? ` bis ${when(m.resumeAt)}` : ''}` : `noch <span class="cd" data-until="${m.endsAt ?? 0}">${countdown((m.endsAt ?? 0) - now())}</span>`}</small></span>
      <button type="button" class="btn ghost small" data-act="spectate" data-id="${esc(m.battleId)}">${S.spectate?.id === m.battleId ? 'Beobachtet' : 'Zuschauen'}</button></li>`).join('')}</ul>` : '';
  return `<div class="tb" role="img" aria-label="Turnierbaum ${esc(t.name)}" style="--tb-r:${R}"><div class="tb-cols">${cols.join('')}</div><svg class="tb-lines" aria-hidden="true"></svg></div>${live}`;
}

/** Verbindungslinien nach dem Zeichnen messen: von jeder Paarung zur nächsten Runde, der eigene Weg farbig */
function drawLines(root) {
  const me = S.profile?.name;
  for (const tb of root.querySelectorAll('.tb')) {
    const svg = tb.querySelector('.tb-lines');
    const box = tb.getBoundingClientRect();
    if (!svg || !box.width) continue;
    const at = new Map();
    for (const m of tb.querySelectorAll('.tb-m')) at.set(`${m.dataset.r}:${m.dataset.i}`, m);
    let d = '', dm = '';
    for (const [k, m] of at) {
      const [r, i] = k.split(':').map(Number);
      const nx = at.get(`${r + 1}:${Math.floor(i / 2)}`);
      if (!nx) continue;
      const a = m.getBoundingClientRect(), b = nx.getBoundingClientRect();
      if (b.left < a.right) continue;   // Pokal steht am Handy unter dem Baum: keine Linie
      const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top, x2 = b.left - box.left, y2 = b.top + b.height / 2 - box.top, xm = (x1 + x2) / 2;
      const seg = `M${x1.toFixed(1)} ${y1.toFixed(1)}H${xm.toFixed(1)}V${y2.toFixed(1)}H${x2.toFixed(1)}`;
      if (me && m.dataset.w === me) dm += seg; else d += seg;
    }
    svg.setAttribute('viewBox', `0 0 ${box.width.toFixed(0)} ${box.height.toFixed(0)}`);
    svg.innerHTML = `<path d="${d}" class="tb-l"/>${dm ? `<path d="${dm}" class="tb-l tb-l-me"/>` : ''}`;
  }
}
let linesQueued = false;
function queueLines() {
  if (linesQueued) return;
  linesQueued = true;
  requestAnimationFrame(() => { linesQueued = false; const box = document.querySelector('#v-battles #btTour'); if (box) drawLines(box); });
}
const roundTitle = (r, total) => ({ 1: 'Finale', 2: 'Halbfinale', 3: 'Viertelfinale', 4: 'Achtelfinale' }[total - r] ?? `Runde ${r + 1}`);

function tourHtml(t) {
  const open = openSet.get(t.id) ?? (t.status === 'running' || (t.status === 'signup' && t.joined));
  const signup = t.status === 'signup';
  const head = `<div class="tn-head"><div><b>${esc(t.name)}</b> <span class="badge-s ${t.status === 'running' ? 'battle' : t.status === 'signup' ? 'earn' : ''}">${esc(STATUS[t.status] ?? t.status)}</span>${t.special ? ' <span class="chip evt-chip">Sonderturnier</span>' : t.auto ? ' <span class="chip">Wochenturnier</span>' : ''}
      <small class="muted block">${esc(t.modeName)} · Runden à ${esc(durLabel(t.durationMin))} · ${int(t.count)} / ${int(t.size)} Spieler${signup ? ` · Anmeldeschluss ${when(t.signupEndsAt)} (<span class="cd" data-until="${t.signupEndsAt}">${countdown(t.signupEndsAt - now())}</span>)` : ''}${t.status === 'done' && t.winnerName ? ` · ${icon('trophy')} ${esc(t.winnerName)}` : ''}${t.status === 'cancelled' && t.reason ? ` · ${esc(t.reason)}` : ''}</small></div>
    <div class="row-actions">${signup && loggedIn() ? (t.joined ? `<button type="button" class="btn ghost small" data-act="tourLeave" data-id="${esc(t.id)}">Abmelden</button>` : t.count < t.size ? `<button type="button" class="btn small" data-act="tourJoin" data-id="${esc(t.id)}">Anmelden</button>` : '<span class="chip">voll</span>') : ''}
      <button type="button" class="btn ghost small" data-act="tourToggle" data-id="${esc(t.id)}" aria-expanded="${open}">${open ? 'Zuklappen' : 'Details'}</button></div></div>`;
  if (!open) return `<li class="tn">${head}</li>`;
  const players = t.players.length ? `<p class="small">${t.players.map((p) => `${p.seed ? `<small class="muted">${int(p.seed)}.</small> ` : ''}${esc(p.name)} <small class="muted">(${int(p.elo)})</small>`).join(' · ')}</p>` : '<p class="muted small">Noch keine Anmeldungen.</p>';
  return `<li class="tn">${head}${players}${bracketHtml(t)}${t.status === 'done' && t.id !== topCeremony ? ceremonyHtml(t) : ''}${t.status === 'done' ? reportHtml(t.report, { title: 'Turnierbericht', cls: 'tn-rep' }) : ''}</li>`;
}

// ---------------------------------------------------------------- Siegerehrung
const CEREMONY_MS = 3 * 86_400_000;   // so lange steht die Siegerehrung oben in der Karte
const podSeen = new Set();            // Turniere, deren Übergabe schon lief (nur einmal je Sitzung)
const MEDAL_T = { 1: 'Gold', 2: 'Silber', 3: 'Bronze' };

/** Podest mit Pokalübergabe und Platzliste; top: oben in der Karte (mit Bewegung beim ersten Zeigen) */
function ceremonyHtml(t, { top = false } = {}) {
  const pl = podiumPlaces(t);
  if (!pl) return '';
  const me = S.profile?.name;
  const anim = top && !podSeen.has(t.id) && !reducedMotion();
  const row = (n, name) => (name ? `<li class="pod-p pod-p${n}${name === me ? ' me' : ''}"><span class="pod-n" aria-hidden="true">${n}</span>${avatar(name, { size: 24 })}<b>${esc(name)}</b><small class="muted">${MEDAL_T[n]}${n === 1 ? ' und Pokal' : ''}</small></li>` : '');
  return `<div class="pod${top ? ' pod-top' : ''}${anim ? ' pod-arm' : ''}" data-tid="${esc(t.id)}">
    ${top ? `<div class="pod-head"><span>${icon('trophy', { size: 16 })} <b>Siegerehrung</b> · ${esc(t.name)}</span><small class="muted">${t.endedAt ? `beendet ${when(t.endedAt)}` : ''} · ${int(t.players?.length ?? t.count ?? 0)} Spieler</small></div>` : ''}
    <div class="pod-scene">${podiumSvg(pl, { seed: t.id })}</div>
    <ol class="pod-list" aria-label="Platzierungen">${row(1, pl.first)}${row(2, pl.second)}${row(3, pl.third)}</ol>
    ${pl.thirdNote ? `<p class="muted small pod-note">${esc(pl.thirdNote)}</p>` : ''}
  </div>`;
}

/** Beim ersten Sichtbarwerden: Konfetti; wer selbst auf dem Podest steht, bekommt eine kurze Feier (fx/cheer.js) */
function armCeremony(root) {
  const el = root?.querySelector('.pod-top');
  if (!el || el._io || typeof IntersectionObserver !== 'function') return;
  const tid = el.dataset.tid;
  el._io = new IntersectionObserver((es) => {
    if (!es.some((x) => x.isIntersecting)) return;
    el._io.disconnect();
    if (podSeen.has(tid)) return;
    podSeen.add(tid);
    if (el.classList.contains('pod-arm')) el.classList.add('pod-play');   // Pokalübergabe läuft jetzt
    const t = S.tournaments?.list?.find((x) => x.id === tid);
    const pl = podiumPlaces(t);
    const me = S.profile?.name;
    const place = !pl || !me ? 0 : pl.first === me ? 1 : pl.second === me ? 2 : pl.third === me ? 3 : 0;
    let mine = false;
    try { mine = place > 0 && localStorage.getItem('wibo.podSeen') !== tid; if (mine) localStorage.setItem('wibo.podSeen', tid); } catch { /* privat */ }
    if (mine && now() - (t.endedAt ?? 0) < 86_400_000) {
      cheer({ kicker: 'Siegerehrung', title: `Platz ${place} · ${t.name}`, text: place === 1 ? 'Der Pokal gehört dir.' : `${MEDAL_T[place]} für dich – stark gespielt.`, tone: 'gold',
        art: trophySvg(t.id, { size: 76, place, cls: 'fx-cheer-art' }) });
    } else setTimeout(() => burstFrom(el.querySelector('.pod-scene'), 'confetti', { n: 26, spread: 0.55 }), 900);
  }, { threshold: 0.5 });
  el._io.observe(el);
}

const fold = (summary, body) => (body ? `<details class="tm-fold bt-fold"><summary>${summary}</summary><div class="tm-fold-b">${body}</div></details>` : '');

export function renderTournaments() {
  const host = $('#v-battles');
  if (!host) return;
  let box = host.querySelector('#btTour');
  if (!box) {
    // Rückfall: Karte anhängen, falls die Seite (noch) keinen Platz dafür hat
    (host.querySelector('.bt-col') ?? host.querySelector(':scope > .page:not(.card)') ?? host).insertAdjacentHTML('beforeend', '<div class="card" id="btTourCard"><h2 class="card-h"><span class="ch-t">Turniere</span><span class="muted small">K.-o.-System, gesetzt nach Elo</span></h2><div class="body" id="btTour"></div></div>');
    box = host.querySelector('#btTour');
  }
  const d = S.tournaments;
  if (!d) { patch(box, '<p class="muted small bt-none">Lade Turniere …</p>'); return; }
  // Siegerehrung des zuletzt beendeten Turniers (eigener Bereich: Neuzeichnen der Liste startet die Übergabe nicht neu)
  let pod = host.querySelector('#btPodium');
  if (!pod) { box.insertAdjacentHTML('beforebegin', '<div class="body pod-body" id="btPodium"></div>'); pod = host.querySelector('#btPodium'); }
  const last = d.list.find((t) => t.status === 'done' && t.winnerName && now() - (t.endedAt ?? 0) < CEREMONY_MS);
  topCeremony = last?.id ?? null;
  const ph = last ? ceremonyHtml(last, { top: true }) : '';
  pod.hidden = !ph;
  patch(pod, ph);
  armCeremony(pod);
  const active = d.list.filter((t) => t.status === 'signup' || t.status === 'running');
  const past = d.list.filter((t) => t.status === 'done' || t.status === 'cancelled').slice(0, 5);
  patch(box, `${active.length ? `<ul class="plain tours">${active.map(tourHtml).join('')}</ul>` : '<p class="muted small bt-none">Gerade läuft kein Turnier – Wochenturniere und Ankündigungen der Spielleitung erscheinen hier.</p>'}
    ${fold(`Zuletzt beendet <small class="muted">(${int(past.length)})</small>`, past.length ? `<ul class="plain tours">${past.map(tourHtml).join('')}</ul>` : '')}
    ${fold('So laufen Turniere', '<p class="muted small">Jede Paarung ist ein normales Battle (zählt für Elo). Bei Gleichstand entscheidet die höhere Rendite auf 4 Nachkommastellen, sonst der besser Gesetzte. Wer beim Rundenstart schon in einem anderen Battle steckt, verliert kampflos. Sieger: XP, Erfolg „Turniersieger“ und ein Platz in der Ruhmeshalle.</p>')}`);
  queueLines();
}

export async function loadTournaments() {
  try { S.tournaments = (await request('tournaments')).tournaments; changed('tournaments'); } catch { /* egal */ }
}

export function initTournaments() {
  window.addEventListener('resize', () => { if (S.view === 'battles') queueLines(); }, { passive: true });
  document.addEventListener('toggle', (e) => { if (e.target.closest?.('#btTour')) queueLines(); }, true);
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'tourToggle') { openSet.set(a.dataset.id, a.getAttribute('aria-expanded') !== 'true'); renderTournaments(); }
    else if (act === 'tourJoin' || act === 'tourLeave') {
      try {
        S.tournaments = (await request(act, { tournamentId: a.dataset.id })).tournaments;
        changed('tournaments');
        toast(act === 'tourJoin' ? 'Angemeldet – viel Erfolg!' : 'Abgemeldet.', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    }
  });
  sub('tournaments', () => { if (S.view === 'battles') renderTournaments(); });
  setInterval(() => { if (S.view === 'battles' && document.visibilityState === 'visible') loadTournaments(); }, 20_000);
}

