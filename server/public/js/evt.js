// Sonderereignisse in der Battles-Ansicht: Saisonfinale-Woche mit eigener Wertung, das nächste Sonderturnier am
// Wochenende (Nur Nebenwerte, Ohne Hebel, Branchen-Duell), geplante Sonderturniere und die letzten Sieger.
// Daten: Aktion „evtView“ (specialevents.js), Hinweis per Broadcast „evt“.
import { art, emptyArt } from './art.js';
import { S, sub, changed } from './state.js';
import { request, on } from './net.js';
import { toast } from './ui.js';
import { esc, $, int, pct, countdown, now, when, patch } from './util.js';
import { icon } from './icons.js';

const TYPE_ART = { smallcaps: 'rocket', nolever: 'briefcase', sectorduel: 'swords', crypto: 'coins', montip: 'calendar', wkpf: 'weekend' };
const pics = {};
/** Bild je Motiv nur einmal erzeugen – sonst ändern sich die Verweis-IDs und die Karte würde ständig neu gezeichnet */
const pic = (name, cls) => (pics[`${name}|${cls}`] ??= art(name, { cls }));
let busy = false;
let allRows = false;   // Wertung der Finalwoche ganz zeigen
const CAP = 10;
const fold = (summary, body) => `<details class="tm-fold bt-fold"><summary>${summary}</summary><div class="tm-fold-b">${body}</div></details>`;

export async function loadEvt() {
  if (busy) return;
  busy = true;
  try { S.evt = (await request('evtView', {}, { feedback: false })).evt; changed('evt'); } catch { /* egal */ } finally { busy = false; }
}

function finaleHtml(f) {
  const rows = f.rows ?? [];
  const head = f.active
    ? `<p class="evt-kicker">${icon('flag', { size: 14 })} Saison ${int(f.season)} · Finalwoche</p><h3 class="evt-h">Saisonfinale-Woche läuft</h3>
       <p class="small">Eigene Wertung: Rendite des Hauptdepots seit ${esc(when(f.startedAt))}${f.minTrades ? `, mindestens ${int(f.minTrades)} Trades` : ''}. Ende in <b><span class="cd" data-until="${f.endsAt}">${countdown(f.endsAt - now())}</span></b>.</p>`
    : `<p class="evt-kicker">${icon('flag', { size: 14 })} Saison ${int(f.season)} · Finalwoche</p><h3 class="evt-h">${f.cancelled ? 'Finalwoche abgebrochen' : 'Endstand der Finalwoche'}</h3>`;
  const me = f.me ? `<p class="evt-me small">${f.me.ok ? `Du bist auf <b>Platz ${int(f.me.rank)}</b> mit <b>${pct(f.me.ret)}</b>.` : `Noch nicht gewertet: ${int(f.me.trades)} von ${int(f.minTrades)} Trades.`}</p>` : '';
  const podium = rows.filter((r) => r.rank && r.rank <= 3);
  // gekürzt: die ersten zehn und die eigene Zeile
  const cut = !allRows && rows.length > CAP + 1;
  const shown = cut ? rows.filter((r, i) => i < CAP || r.me) : rows;
  const more = rows.length > CAP + 1 ? `<button type="button" class="td-more" data-act="evtMore" aria-expanded="${allRows}">${allRows ? 'Weniger anzeigen' : `Alle ${int(rows.length)} anzeigen <span class="muted">(${int(rows.length - shown.length)} weitere)</span>`}</button>` : '';
  const table = rows.length ? `<table class="evt-rank"><caption class="sr">Wertung der Saisonfinale-Woche</caption><thead><tr><th class="num">Platz</th><th>Spieler</th><th class="num">Rendite</th><th class="num">Trades</th></tr></thead><tbody>
    ${shown.map((r) => `<tr class="${r.me ? 'me' : ''}${r.ok ? '' : ' muted'}"><td class="num">${r.rank ? (r.rank <= 3 ? `<span class="evt-pl evt-pl${r.rank}">${int(r.rank)}</span>` : int(r.rank)) : '–'}</td><td>${esc(r.name)}</td><td class="num">${pct(r.ret)}</td><td class="num">${int(r.trades)}</td></tr>`).join('')}</tbody></table>`
    : emptyArt('users', 'Noch keine Teilnehmer.', { size: 'sm' });
  // solange niemand gewertet ist: eine Zeile statt einer langen Tabelle mit ±0,00 % und 0 Trades
  const rated = rows.some((r) => r.ok);
  const need = f.minTrades ? `zählt ab ${int(f.minTrades)} ${f.minTrades === 1 ? 'Trade' : 'Trades'}` : 'zählt ab dem ersten Trade';
  const busyN = rows.filter((r) => r.trades > 0).length;
  const tableBox = rated ? `<div class="scroll-x">${table}</div>${more}`
    : `<p class="evt-none small">${icon('info', { size: 14 })} ${f.active ? `<b>Noch keine Wertung</b> – ${need}.` : `<b>Keine Wertung zustande gekommen</b> – ${need}.`}${busyN ? ` <span class="muted">${int(busyN)} ${busyN === 1 ? 'Spieler handelt' : 'Spieler handeln'} schon.</span>` : ''}${rows.length ? ` <span class="muted">${int(f.count ?? rows.length)} im Feld.</span>` : ''}</p>`;
  return `<section class="evt-finale${f.active ? ' on' : ''}" aria-label="Saisonfinale-Woche">
    <div class="evt-top">${pic('podium', 'evt-art')}<div>${head}${me}</div></div>
    ${!f.active && podium.length ? `<p class="small">${podium.map((r) => `<span class="evt-pl evt-pl${r.rank}">${int(r.rank)}</span> ${esc(r.name)} ${pct(r.ret)}`).join(' · ')}</p>` : ''}
    ${f.active || !rated ? tableBox : fold(`Ganze Wertung <small class="muted">(${int(rows.length)})</small>`, tableBox)}</section>`;
}

function weekendHtml(w) {
  return `<section class="evt-tile" aria-label="Nächstes Sonderturnier">${pic(TYPE_ART[w.type] ?? 'trophy', 'evt-art sm')}
    <div><p class="evt-kicker">${icon('calendar', { size: 14 })} Wochenende${w.modeName && w.modeName !== w.title ? ` · Spielart ${esc(w.modeName)}` : ''}${w.at ? ` · Ankündigung ${esc(when(w.at))}` : ''}</p>
    <h3 class="evt-h">${esc(w.title)}</h3>
    <p class="small">${esc(w.blurb)} <span class="muted">${esc(w.desc)}.</span></p></div></section>`;
}

export function renderEvt() {
  const host = $('#v-battles');
  if (!host) return;
  let box = host.querySelector('#btEvt');
  if (!box) {
    const anchor = host.querySelector('#btTourCard');
    const html = '<div class="card evt-card" id="btEvtCard"><h2 class="card-h"><span class="ch-t">Sonderereignisse</span><span class="muted small">Wochenend-Turniere und Saisonfinale</span></h2><div class="body" id="btEvt"></div></div>';
    if (anchor) anchor.insertAdjacentHTML('beforebegin', html);
    else (host.querySelector(':scope > .page:not(.card)') ?? host).insertAdjacentHTML('beforeend', html);
    box = host.querySelector('#btEvt');
  }
  const d = S.evt;
  if (!d) { patch(box, '<p class="muted small bt-none">Lade Sonderereignisse …</p>'); return; }
  const parts = [];
  if (d.finale) parts.push(finaleHtml(d.finale));
  else if (d.finaleNext) parts.push(`<p class="evt-next small">${icon('flag', { size: 14 })} Die <b>Saisonfinale-Woche</b> beginnt ${esc(when(d.finaleNext.at))} – ab dann zählt eine eigene Wertung bis zum Saisonende.</p>`);
  if (d.weekend) parts.push(weekendHtml(d.weekend));
  if (d.planned?.length) parts.push(fold(`Geplante Sonderturniere <small class="muted">(${int(d.planned.length)})</small>`, `<ul class="plain evt-list">${d.planned.map((x) => `<li>${icon('calendar', { size: 14 })} <b>${esc(x.name)}</b> <span class="chip">${esc(x.modeName)}</span> <small class="muted">Ankündigung ${esc(when(x.announceAt))}, Anmeldung bis ${esc(when(x.signupEndsAt))}</small></li>`).join('')}</ul>`));
  if (d.hall?.length) parts.push(fold(`Letzte Sieger <small class="muted">(${int(Math.min(5, d.hall.length))})</small>`, `<ul class="plain evt-list">${d.hall.slice(0, 5).map((h) => `<li>${icon('trophy', { size: 14 })} <b>${esc(h.winner ?? '–')}</b> <small class="muted">${esc(h.name)} · ${esc(h.modeName)}</small></li>`).join('')}</ul>`));
  if (!parts.length) parts.push('<p class="muted small bt-none">Gerade ist nichts geplant.</p>');
  patch(box, parts.join(''));
}

export function initEvt() {
  sub('evt', () => { if (S.view === 'battles') renderEvt(); });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-act="evtMore"]')) { allRows = !allRows; renderEvt(); } });
  on('evt', (m) => {
    if (S.view === 'battles') loadEvt();
    else S.evt = null;
    if (document.visibilityState !== 'visible') return;
    if (m.what === 'special') toast(`„${m.name}“ – Anmeldung bis ${when(m.signupEndsAt)} unter Battles.`, 'info', { title: 'Sonderturnier angekündigt', art: TYPE_ART[m.kind] ?? 'trophy', ms: 7000 });
    else if (m.what === 'finale') toast(`Ab jetzt zählt eine eigene Wertung bis zum Ende der Saison ${int(m.season)}.`, 'info', { title: 'Saisonfinale-Woche', art: 'podium', ms: 7000 });
  });
  setInterval(() => { if (S.view === 'battles' && document.visibilityState === 'visible') loadEvt(); }, 30_000);
}
