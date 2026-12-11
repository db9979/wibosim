// Turniere (K.-o.-System) in der Battles-Ansicht: Liste, Anmeldung/Abmeldung, Turnierbaum, laufende Paarungen
// mit „Zuschauen“ (nutzt das bestehende Zuschauen der Battles) und die letzten Turniersieger.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast } from './ui.js';
import { esc, $, int, num, pct, countdown, now, when, patch } from './util.js';
import { icon } from './icons.js';
import { reportHtml } from './playerai.js';

const STATUS = { signup: 'Anmeldung offen', running: 'läuft', done: 'beendet', cancelled: 'abgesagt' };
const durLabel = (m) => (m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} Tag${m >= 2880 ? 'e' : ''}` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);
const openSet = new Map();   // Turnier-ID → vom Spieler auf- (true) oder zugeklappt (false); sonst Vorgabe je Status

function side(m, k) {
  const name = m[`${k}Name`];
  const seed = m[`${k}Seed`];
  const ret = m[`${k}Return`];
  const won = m.status === 'done' && m.winnerName && m.winnerName === name;
  const out = m.status === 'done' && name && !won;
  return `<div class="pl ${won ? 'win' : ''} ${out ? 'out' : ''}"><span>${seed ? `<small class="muted">${int(seed)}</small> ` : ''}${name ? esc(name) : '<span class="muted">Freilos</span>'}</span>${Number.isFinite(ret) ? `<span class="num"${m.wkKind === 'tip' ? ' title="Montags-Tipp: mittlere Abweichung der Tipps vom Schlusskurs – weniger ist besser"' : ''}>${m.wkKind === 'tip' ? (ret ? `Ø ${num(-ret)} % Abw.` : '–') : pct(ret)}</span>` : ''}</div>`;
}

function bracketHtml(t) {
  if (!t.rounds.length) return '';
  return `<div class="bracket" role="list" aria-label="Turnierbaum">${t.rounds.map((r) => `<div class="round" role="listitem"><h4>${esc(r.name)}</h4>
    ${r.matches.map((m) => `<div class="match ${m.me ? 'me' : ''} ${m.status}">${side(m, 'a')}${side(m, 'b')}
      ${m.status === 'running' ? `<div class="m-foot"><span class="small">${m.paused ? `${icon('hourglass', { size: 14 })} pausiert${m.resumeAt ? ` bis ${when(m.resumeAt)}` : ''}` : `noch <span class="cd" data-until="${m.endsAt ?? 0}">${countdown((m.endsAt ?? 0) - now())}</span>`}</span><button type="button" class="btn ghost small" data-act="spectate" data-id="${esc(m.battleId)}">${S.spectate?.id === m.battleId ? 'Beobachtet' : 'Zuschauen'}</button></div>` : ''}
      ${m.note && !(m.note === 'Freilos' && (!m.aName || !m.bName)) ? `<div class="note">${esc(m.note)}</div>` : ''}</div>`).join('')}</div>`).join('')}
    ${t.totalRounds > t.rounds.length ? Array.from({ length: t.totalRounds - t.rounds.length }, (_, i) => `<div class="round" role="listitem"><h4>${esc(roundTitle(t.rounds.length + i, t.totalRounds))}</h4><div class="match pending"><div class="pl"><span class="muted">offen</span></div></div></div>`).join('') : ''}</div>`;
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
  return `<li class="tn">${head}${players}${bracketHtml(t)}${t.status === 'done' ? reportHtml(t.report, { title: 'Turnierbericht', cls: 'tn-rep' }) : ''}</li>`;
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
  const active = d.list.filter((t) => t.status === 'signup' || t.status === 'running');
  const past = d.list.filter((t) => t.status === 'done' || t.status === 'cancelled').slice(0, 5);
  patch(box, `${active.length ? `<ul class="plain tours">${active.map(tourHtml).join('')}</ul>` : '<p class="muted small bt-none">Gerade läuft kein Turnier – Wochenturniere und Ankündigungen der Spielleitung erscheinen hier.</p>'}
    ${fold(`Zuletzt beendet <small class="muted">(${int(past.length)})</small>`, past.length ? `<ul class="plain tours">${past.map(tourHtml).join('')}</ul>` : '')}
    ${fold('So laufen Turniere', '<p class="muted small">Jede Paarung ist ein normales Battle (zählt für Elo). Bei Gleichstand entscheidet die höhere Rendite auf 4 Nachkommastellen, sonst der besser Gesetzte. Wer beim Rundenstart schon in einem anderen Battle steckt, verliert kampflos. Sieger: XP, Erfolg „Turniersieger“ und ein Platz in der Ruhmeshalle.</p>')}`);
}

export async function loadTournaments() {
  try { S.tournaments = (await request('tournaments')).tournaments; changed('tournaments'); } catch { /* egal */ }
}

export function initTournaments() {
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

