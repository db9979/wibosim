// Strategie, Vorstand und Lebenszyklus einer NPC-Firma (Server: src/npcstrat.js) – Kasten auf der Aktienseite und im
// Firmenporträt. Reine Darstellung.
import { gl } from './ui.js';
import { esc, num } from './util.js';
import { dayLbl } from './days.js';

const pc = (x, d = 1) => (Number.isFinite(x) ? `${num(x * 100, d)} %` : '–');

/** Kasten „Strategie & Vorstand“ (x = view aus npcstrat.view) */
export function stratHtml(x, { heading = true } = {}) {
  if (!x?.kind) return '';
  const ceo = x.ceo ? `${esc(x.ceo.name)}${x.ceo.style ? ` <small class="muted">(${esc(x.ceo.style)})</small>` : ''} · seit ${esc(dayLbl(x.ceo.since))}${Number.isFinite(x.ceo.years) ? ` <small class="muted">(${num(x.ceo.years, 1)} J.)</small>` : ''}` : '–';
  const flags = [
    x.uncertain ? '<span class="badge-s halt" title="Nach dem Vorstandswechsel schwankt die Aktie stärker und die Analysten sind sich uneiniger.">Führung neu</span>' : '',
    x.umbau ? '<span class="badge-s" title="Umbau läuft: Ergebnis ungewiss">Umbau läuft</span>' : '',
    x.charge > 0 ? `<span class="badge-s" title="Angekündigter Sonderaufwand im nächsten Quartal">Sonderaufwand ${pc(x.charge, 0)} eines Quartalsgewinns</span>` : '',
    x.acquirer ? '<span class="badge-s" title="Strategie Zukäufe: sucht Übernahmeziele">sucht Zukäufe</span>' : '',
  ].filter(Boolean).join(' ');
  const hist = (x.hist ?? []).length > 1 ? `<details class="small"><summary>Frühere Strategien</summary><ul class="plain">${x.hist.slice(1).map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> ${esc(h.label)}${h.why ? ` – ${esc(h.why)}` : ''}</li>`).join('')}</ul></details>` : '';
  const ceoHist = (x.ceoHist ?? []).length ? `<details class="small"><summary>Vorstandswechsel</summary><ul class="plain">${x.ceoHist.map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> ${esc(h.name)} folgt auf ${esc(h.from || '–')}${h.why ? ` (${esc(h.why)})` : ''}</li>`).join('')}</ul></details>` : '';
  return `<div class="npc-strat">
    ${heading ? '<h3 class="h4">Strategie &amp; Vorstand</h3>' : ''}
    <dl class="kv">
      <dt>${gl('Unternehmensstrategie', 'Strategie')}</dt><dd><b>${esc(x.label)}</b> <small class="muted">seit ${esc(dayLbl(x.since))}</small> ${flags}</dd>
      <dt>${gl('Lebenszyklus')}</dt><dd>${esc(x.phaseLabel)}</dd>
      <dt>${gl('Vorstandswechsel', 'Vorstandsvorsitz')}</dt><dd>${ceo}</dd>
      <dt>Folgen</dt><dd>${esc(x.plan?.text ?? '')}</dd>
    </dl>
    <p class="small">${esc(x.why)}</p>
    ${hist}${ceoHist}
  </div>`;
}
