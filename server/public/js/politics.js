// Parlament von Wiborien: aktuelle Vorlage, Wirkungen je Sektor, Markterwartung, Quorum, verdeckte Schlussphase,
// Interessenregister, Abstimmung, Gesetze vor Inkrafttreten, Verlauf und Kommentare.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, gl } from './ui.js';
import { renderComments } from './social.js';
import { esc, $, int, num, pct, frac, dirCls, arrow, countdown, now, when, patch, player, meter } from './util.js';

const MACRO = { gdp: 'BIP-Wachstum', inflation: 'Inflation', unemployment: 'Arbeitslosigkeit', rate: 'Zins' };
const AXIS = { staat: 'Staat & Markt', oeko: 'Ökologie', sozial: 'Soziales', wirtschaft: 'Wirtschaft' };

/** Broadcasts enthalten keine persönliche Stimme → aus der letzten persönlichen Ansicht übernehmen */
export function mergeParliament(pa, personal = false) {
  if (pa && !personal && S.parliament && S.parliament.id === pa.id) {
    pa.myVote = S.parliament.myVote;
    pa.myConflict = S.parliament.myConflict;
  }
  S.parliament = pa;
  changed('parliament');
}

function render() {
  const el = $('#v-parlament');
  const pa = S.parliament;
  if (!pa) { patch(el.querySelector('.pa-main') ?? el, '<div class="card page"><div class="body"><p class="muted">Derzeit liegt keine Vorlage zur Abstimmung vor.</p></div></div>'); return; }
  if (!el.querySelector('.pa-main')) {
    el._html = null;
    el.innerHTML = `<div class="page grid-pa"><div class="pa-main"></div><div class="card"><h2 class="card-h">Debatte</h2><div class="body" id="paComments"></div></div></div>`;
  }
  const effects = Object.entries(pa.bill.effects ?? {}).sort((a, b) => b[1] - a[1]);
  const macro = Object.entries(pa.bill.macro ?? {}).filter(([, v]) => v);
  const left = Math.max(0, pa.endsAt - now());
  const secretIn = pa.secretFrom - now();
  const quorumOk = pa.voters >= pa.quorum;
  const total = (pa.yes ?? 0) + (pa.no ?? 0);
  const voted = pa.myVote !== undefined && pa.myVote !== null;
  patch(el.querySelector('.pa-main'), `
  <div class="card"><div class="body">
    <p class="muted small">${esc(pa.source)} · Vorlage ${esc(AXIS[pa.bill.axis] ?? pa.bill.axis ?? '')}</p>
    <h1 class="bill-title">${esc(pa.bill.title)}</h1>
    <p>Abstimmung endet ${when(pa.endsAt)} – noch <b><span class="cd" data-until="${pa.endsAt}">${countdown(left)}</span></b>.
      ${pa.secret ? '<span class="badge-s halt">Verdeckte Schlussphase</span>' : secretIn > 0 ? `<span class="muted">Verdeckte Schlussphase ab ${when(pa.secretFrom)}.</span>` : ''}</p>
    <h2 class="h4">Erwartete Wirkung auf Unternehmensgewinne</h2>
    <div class="chips">${effects.map(([k, v]) => `<span class="chip ${v > 0 ? 'pos' : 'neg'}"><span aria-hidden="true">${arrow(v)}</span> ${esc(pa.sectors?.[k] ?? k)} ${pct(v * 100, 0)}</span>`).join('')}</div>
    ${macro.length ? `<p class="muted small">Makro: ${macro.map(([k, v]) => `${esc(MACRO[k] ?? k)} ${v > 0 ? '+' : '−'}${num(Math.abs(v), 2)} Pkt.`).join(' · ')} – wirkt ${int(pa.inForceDays)} Handelstage nach Beschluss.</p>` : ''}
    <div class="grid2 tight">
      <div>
        <h2 class="h4">Markterwartung</h2>
        <div class="big-num">${frac(pa.probability, 0)}</div>
        <p class="muted small">Annahmewahrscheinlichkeit, die die Kurse bereits einpreisen. Ohne Spielerstimmen rechnet der Markt mit ${int(pa.baseline)} % Ja-Anteil der Fraktionen.</p>
      </div>
      <div>
        <h2 class="h4">Spielerstimmen</h2>
        ${pa.secret ? '<p><b>Zwischenstand verborgen.</b> In der verdeckten Schlussphase werden Ja/Nein nicht angezeigt.</p>'
          : `<div class="votebar" role="img" aria-label="${int(pa.yes)} Ja, ${int(pa.no)} Nein"><div style="width:${total ? (pa.yes / total) * 100 : 50}%"></div></div>
             <p><span class="up">▲ Ja ${int(pa.yes)}</span> · <span class="down">▼ Nein ${int(pa.no)}</span></p>`}
        <p class="small">${int(pa.voters)} Stimmen · Quorum ${int(pa.quorum)} ${quorumOk ? '<span class="up">✓ erreicht</span>' : '<span class="muted">(noch nicht erreicht – Spielerstimmen zählen dann nicht)</span>'}<br>
        Gewicht der Spielerstimmen: <b>${frac(pa.weight, 0)}</b></p>
      </div>
    </div>
    ${loggedIn() ? `<div class="vote-btns" role="group" aria-label="Abstimmen">
        <button type="button" class="btn buy" data-act="vote" data-yes="1" aria-pressed="${pa.myVote === true}">${pa.myVote === true ? '✓ ' : ''}Ja</button>
        <button type="button" class="btn sell" data-act="vote" data-yes="0" aria-pressed="${pa.myVote === false}">${pa.myVote === false ? '✓ ' : ''}Nein</button></div>
      <p class="muted small">${voted ? `Deine Stimme: <b>${pa.myVote ? 'Ja' : 'Nein'}</b> – du kannst sie bis zum Ende ändern.` : 'Du hast noch nicht abgestimmt.'}
      ${pa.myConflict ? ` <span class="warn">Du stehst im Interessenregister (${int(pa.myConflict)} % deines Depots in betroffenen Sektoren).</span>` : ''}
      Handel in betroffenen Werten nach deiner Stimmabgabe in der verdeckten Phase prüft die Börsenaufsicht.</p>`
      : '<p>Zum Abstimmen bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>'}
  </div></div>
  <div class="grid2">
    <div class="card"><h2 class="card-h">Interessenregister</h2><div class="body">
      ${pa.register?.length ? `<table><thead><tr><th>Spieler</th><th class="num">Depotanteil</th><th>Stimme</th></tr></thead><tbody>${pa.register.map((r) => `<tr><td>${player(r.name)}</td><td class="num">${int(r.pct)} %</td><td>${r.yes === null ? '<span class="muted">verdeckt</span>' : r.yes ? '<span class="up">Ja</span>' : '<span class="down">Nein</span>'}</td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">Keine Einträge. Wer mit mind. 20 % des Depots in betroffenen Sektoren abstimmt, wird hier geführt.</p>'}
    </div></div>
    <div class="card"><h2 class="card-h">Beschlossen, noch nicht in Kraft</h2><div class="body">
      ${pa.laws?.length ? `<ul class="plain">${pa.laws.map((l) => `<li>📜 ${esc(l.title)} <span class="muted">– tritt an Handelstag ${int(l.inForceDay)} in Kraft${S.market ? ` (in ${int(Math.max(0, l.inForceDay - S.market.day))} T)` : ''}</span></li>`).join('')}</ul>` : '<p class="muted">Keine.</p>'}
    </div></div>
  </div>
  <div class="card"><h2 class="card-h">Letzte Abstimmungen</h2><div class="body flush scroll-x">
    ${pa.history?.length ? `<table><thead><tr><th>Vorlage</th><th>Ergebnis</th><th class="num">Ja-Anteil</th><th class="num">Erwartet</th><th class="num">Spieler</th><th>Zeit</th></tr></thead><tbody>
      ${pa.history.map((h) => `<tr><td>${esc(h.title)}</td><td>${h.passed ? '<span class="up">✓ angenommen</span>' : '<span class="down">✗ abgelehnt</span>'}${Math.abs((h.passed ? 1 : 0) - h.expected) > 0.5 ? ' <span class="badge-s halt">Überraschung</span>' : ''}</td><td class="num">${frac(h.share, 0)}</td><td class="num">${frac(h.expected, 0)}</td><td class="num">${int(h.playerYes)}/${int(h.playerVotes)}${h.conflicts ? ` <span class="muted small">(${int(h.conflicts)} Register)</span>` : ''}</td><td>${when(h.ts)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted pad">Noch keine.</p>'}
  </div></div>`);
  renderComments($('#paComments'), `bill:${pa.id}`);
}

export function initPolitics() {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act="vote"]');
    if (!a || !S.parliament) return;
    a.disabled = true;
    try {
      const r = await request('vote', { billId: S.parliament.id, yes: a.dataset.yes === '1' });
      mergeParliament(r.parliament, true);
      toast(`Stimme abgegeben: ${a.dataset.yes === '1' ? 'Ja' : 'Nein'}`, 'ok');
    } catch (err) { toast(err.message, 'err'); } finally { a.disabled = false; }
  });
  sub('parliament', () => { if (S.view === 'parlament') render(); });
}
export async function showParliament() {
  render();
  try { mergeParliament((await request('parliament')).parliament, true); } catch { /* egal */ }
}
