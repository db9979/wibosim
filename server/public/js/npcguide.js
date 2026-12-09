// Jahresprognose, Glaubwürdigkeit des Vorstands und Investorentag einer NPC-Firma (Server: src/npcguide.js) – Kasten auf
// der Aktienseite und im Firmenporträt. Reine Darstellung.
import { gl } from './ui.js';
import { esc, escNb, num, eur, int } from './util.js';
import { dayLbl } from './days.js';

const pc = (x, d = 1) => (Number.isFinite(x) ? `${num(x * 100, d)}\u00a0%` : '–');
const ST_CLS = { angehoben: 'up', gesenkt: 'down' };
const CRED_CLS = { hoch: 'up', gering: 'down' };
const fmtTarget = (it) => (it.k === 'lev' ? `${num(it.target, 1)}×` : pc(it.target));
const fmtActual = (it) => (it.k === 'lev' ? `${num(it.actual, 1)}×` : pc(it.actual));

/** Kasten „Prognose & Investorentag“ (x = view aus npcguide.view) */
export function guideHtml(x, { heading = true } = {}) {
  if (!x || (!x.guidance && !x.cred && !x.investorDay)) return '';
  const g = x.guidance, c = x.cred, inv = x.investorDay, ly = x.lastYear;
  const guide = g ? `${eur(g.lo)} bis ${eur(g.hi)} <small class="muted">je Aktie, Geschäftsjahr ${int(g.year)}</small> <span class="badge-s ${ST_CLS[g.status] ?? ''}">${esc(g.status)}</span>${g.lo0 !== g.lo || g.hi0 !== g.hi ? ` <small class="muted">(zu Jahresbeginn ${eur(g.lo0)} bis ${eur(g.hi0)})</small>` : ''}` : '–';
  const cred = c ? `<b class="${CRED_CLS[c.label] ?? ''}">${esc(c.label)}</b> <small class="muted">(${int(c.score)} von 100 · ${esc(c.ceo)})</small>
    <small class="block muted">Jahresprognosen ${int(c.hits)} erreicht, ${int(c.misses)} verfehlt · ${int(c.raises)}× angehoben, ${int(c.cuts)}× gesenkt · Ziele vom Investorentag ${int(c.invOk)} erreicht, ${int(c.invMiss)} verfehlt</small>
    <small class="block muted">Kursreaktion auf geänderte Prognosen: ${num(c.react, 2)}-fach${c.react > 1.05 ? ' (der Markt traut dem Vorstand wenig zu)' : c.react < 0.95 ? ' (der Markt vertraut dem Vorstand)' : ''}</small>` : '–';
  const last = ly ? `Geschäftsjahr ${int(ly.year)}: ${eur(ly.act)} je Aktie bei einer Prognose von ${eur(ly.lo0)} bis ${eur(ly.hi0)} – <b class="${ly.ok ? 'up' : 'down'}">${ly.over ? 'übertroffen' : ly.ok ? 'erreicht' : 'verfehlt'}</b>${Math.abs((ly.market ?? 1) - 1) >= 0.005 ? ` <small class="muted">(bereinigt um den Markt: alle Firmen ${ly.market > 1 ? '+' : '−'}${pc(Math.abs(ly.market - 1))} gegenüber den Erwartungen)</small>` : ''}${ly.own === false ? ' <small class="muted">(Prognose des früheren Vorstands)</small>' : ''}` : '';
  const tg = inv?.targets;
  const targets = tg ? [`Gewinnwachstum ${pc(tg.growth)} je Jahr`, tg.payout >= 0.05 ? `Ausschüttung ${pc(tg.payout, 0)}` : 'keine Dividende', ...(Number.isFinite(tg.lev) ? [tg.lev >= 0.3 ? `Verschuldung höchstens ${num(tg.lev, 1)}× EBITDA` : 'ohne Nettoverschuldung'] : [])].map(escNb).join(' · ') : '';
  const invLine = inv ? `${tg ? `${targets} <small class="muted">(vorgestellt ${esc(dayLbl(inv.held))})</small>` : '<span class="muted">noch keine Ziele</span>'}${Number.isFinite(inv.daysLeft) ? `<small class="block muted">Nächster Investorentag ${inv.daysLeft <= 0 ? 'heute' : `in ${int(inv.daysLeft)}\u00a0Handelstagen`} (${esc(dayLbl(inv.next))})</small>` : ''}` : '–';
  const r = inv?.result;
  const res = r && r.n ? `<b class="${r.ok === false ? 'down' : r.ok ? 'up' : ''}">${int(r.hit)} von ${int(r.n)} erreicht</b>${r.own === false ? ' <small class="muted">(Ziele des früheren Vorstands)</small>' : ''}
    <ul class="plain small">${r.items.map((it) => `<li><span class="${it.ok ? 'up' : 'down'}">${it.ok ? 'erreicht' : 'verfehlt'}</span> ${escNb(it.label)}: Ziel ${fmtTarget(it)}, erreicht ${fmtActual(it)}${Number.isFinite(it.market) ? ` <small class="muted">(bereinigt um den Markt; selbst ${pc(it.raw)}, alle Firmen ${pc(it.market)})</small>` : ''}</li>`).join('')}</ul>` : '';
  const hist = (g?.hist ?? []).length > 1 ? `<details class="small"><summary>Verlauf der Prognose</summary><ul class="plain">${g.hist.map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> ${eur(h.lo)} bis ${eur(h.hi)} <span class="${ST_CLS[h.status] ?? ''}">${esc(h.status)}</span></li>`).join('')}</ul></details>` : '';
  const credHist = (c?.last ?? []).length ? `<details class="small"><summary>Bilanz des Vorstands</summary><ul class="plain">${c.last.map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> <span class="${h.ok ? 'up' : 'down'}">${h.ok ? '+' : '−'}</span> ${escNb(h.text)}</li>`).join('')}</ul></details>` : '';
  return `<div class="npc-guide">
    ${heading ? '<h3 class="h4">Prognose &amp; Investorentag</h3>' : ''}
    <dl class="kv">
      <dt>${gl('Jahresprognose')}</dt><dd>${guide}</dd>
      ${last ? `<dt>Letztes Jahr</dt><dd>${last}</dd>` : ''}
      <dt>${gl('Glaubwürdigkeit des Vorstands')}</dt><dd>${cred}</dd>
      <dt>${gl('Mittelfristziele', 'Investorentag')}</dt><dd>${invLine}</dd>
      ${res ? `<dt>Ziele vom Investorentag</dt><dd>${res}</dd>` : ''}
    </dl>
    ${hist}${credHist}
  </div>`;
}
