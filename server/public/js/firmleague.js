// Aufgaben, Ligen & Ranglisten → „Unternehmer“: Rangliste der notierten Spielerfirmen, Ruhmeshalle und die Liste aller
// Spielerfirmen (früher unter „Meine Firma“; dort jetzt nur noch als Hinweis).
import { S } from './state.js';
import { request } from './net.js';
import { esc, int, player } from './util.js';
import { logo, markSvg } from './logos.js';
import { emptyArt } from './art.js';
import { sPct } from './firmfmt.js';

const STATUS = { startup: 'Startup', ipo: 'Zeichnung läuft', listed: 'an der Börse', closed: 'beendet' };
const markTile = (sym, name, o, size = 24) => `<svg class="tlogo firm-logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${markSvg(sym, name, o)}</svg>`;

export async function loadFirmLeague() {
  try { S.firmRanking = (await request('firmRanking')).firmRanking; } catch { /* bleibt leer */ }
}

export function firmLeagueHtml() {
  const r = S.firmRanking;
  if (!r) return '<p class="muted">Lade …</p>';
  const rows = (r.rows ?? []).slice(0, 10);
  const L = r.firms ?? [];
  const rank = rows.length ? `<div class="scroll-x"><table class="firm-t"><thead><tr><th class="num">#</th><th>Firma</th><th>Gründer</th><th class="num">Wert</th><th class="num">Dividenden</th><th>Rating</th><th class="num">Punkte</th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td data-l="#" class="num">${int(x.rank)}</td><td data-l="Firma"><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 20, name: x.name })}<b>${esc(x.name)}</b></button></td><td data-l="Gründer">${player(x.founder)}${x.rival ? ' <span class="badge-s">Rivale</span>' : ''}</td><td data-l="Wert" class="num">${sPct(x.tsr, 0)}</td><td data-l="Dividenden" class="num">${int(x.dividends)}</td><td data-l="Rating">${esc(x.rating ?? '–')}</td><td data-l="Punkte" class="num"><b>${int(x.score)}</b></td></tr>`).join('')}
    </tbody></table></div><p class="muted small">Punkte aus Wertsteigerung je Aktie seit dem Börsengang (mit Dividenden), Zahl der Ausschüttungen, Rating und Meilensteinen (höchstens 25). Zum Saisonende kommen die drei Besten in die Ruhmeshalle.</p>`
    : emptyArt('trophy', 'Noch keine Spielerfirma an der Börse – die Rangliste beginnt mit dem ersten Börsengang.', { size: 'sm' });
  const fame = (r.fame ?? []).length ? `<h3 class="h4">Ruhmeshalle</h3><ul class="small firm-dec">${r.fame.map((e) => `<li><b>Saison ${int(e.season)}:</b> ${e.top.map((t) => `${int(t.rank)}. ${esc(t.founder)} (${esc(t.name)}, ${int(t.score)} Punkte)`).join(' · ')}</li>`).join('')}</ul>` : '';
  const list = L.length ? `<div class="scroll-x"><table class="firm-t"><thead><tr><th>Firma</th><th>Branche</th><th>Stand</th><th>Gründer</th></tr></thead><tbody>
    ${L.map((x) => `<tr><td data-l="Firma">${x.status === 'listed' ? `<button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 24, name: x.name })}<b>${esc(x.name)}</b></button>` : `<span class="has-logo">${markTile(x.symbol, x.name, { mark: x.mark, sector: x.sector })} <b>${esc(x.name)}</b></span>`}</td>
      <td data-l="Branche">${esc(x.sectorName ?? x.sector)}</td><td data-l="Stand"><span class="badge-s${x.status === 'listed' ? ' earn' : ''}">${esc(STATUS[x.status] ?? x.status)}</span></td><td data-l="Gründer">${player(x.founder)}</td></tr>`).join('')}
  </tbody></table></div>` : '<p class="muted">Noch keine Spielerfirma – sei die erste Gründerin oder der erste Gründer!</p>';
  return `<h3 class="h4">Unternehmer der Saison</h3>${rank}${fame}
    <h3 class="h4">Alle Spielerfirmen <span class="muted small">${int(L.length)} aktiv</span></h3>${list}
    <p><button type="button" class="btn ghost small" data-act="view" data-view="gruender">Zu „Meine Firma“</button></p>`;
}
