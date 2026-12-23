// Strategie, Vorstand und Lebenszyklus einer NPC-Firma (Server: src/npcstrat.js) – Kasten auf der Aktienseite und im
// Firmenporträt. Reine Darstellung.
import { gl } from './ui.js';
import { esc, escNb, num } from './util.js';
import { dayLbl } from './days.js';
import { pplPic } from './art/pplui.js';   // Porträt des Vorstandsvorsitzes

const pc = (x, d = 1) => (Number.isFinite(x) ? `${num(x * 100, d)} %` : '–');

/** Umbau-Fortschritt: vier Stufen mit Tag bzw. erwartetem Tag (x.umbauTrack) */
export function umbauTrackHtml(t) {
  if (!t?.stages?.length) return '';
  const li = t.stages.map((st) => {
    const cls = st.done ? 'done' : st.skipped ? 'skip' : 'open';
    const when = st.done ? esc(dayLbl(st.day)) : st.skipped ? 'entfallen' : Number.isFinite(st.exp) ? `erwartet ${esc(dayLbl(st.exp))}` : '';
    return `<li class="ub-${cls}">${st.done ? `<b>${esc(st.label)}</b>` : esc(st.label)} <small class="muted">${when}</small>${st.note ? ` <small>(${escNb(st.note)})</small>` : ''}</li>`;
  }).join('');
  return `<div class="npc-umbau"><h4 class="h5">${gl('Umbau-Fortschritt')} <small class="muted">${t.done ? (t.ok ? 'abgeschlossen: zahlt sich aus' : 'abgeschlossen: enttäuscht') : `Stufe ${t.current} von ${t.stages.length}`}</small></h4><ol class="plain ub-track">${li}</ol></div>`;
}

/** Aktivistischer Großaktionär (x.activist) */
export function activistHtml(a) {
  if (!a?.fund) return '';
  return `<div class="npc-activist"><h4 class="h5">${gl('Aktivistischer Aktionär', 'Aktivistischer Großaktionär')}</h4>
    <p class="small"><b>${esc(a.fund)}</b> hält etwa ${num(a.stakePct, 1)}\u00a0% der Aktien (seit ${esc(dayLbl(a.since))}) und verlangt ${escNb(a.demandText)} (Strategie „${esc(a.demandLabel)}“).
    <br>${escNb(a.statusText)}.${a.status === 'aktiv' && a.route === 'hv' ? ' Als Aktionär stimmst du auf der Hauptversammlung mit: dafür (dem Fonds anschließen) oder dagegen.' : ''}</p></div>`;
}

/** Aktionärskampagne von Spielern (x.campaign, Server: playeractivist.js) – Anzeige im Porträt; Mitmachen auf der Aktienseite */
export function campaignHtml(k) {
  if (!k?.by) return '';
  return `<div class="npc-activist"><h4 class="h5">${gl('Aktionärskampagne')}</h4>
    <p class="small"><b>${esc(k.by)}</b>${Number.isFinite(k.startPct) ? ` (${num(k.startPct, 2)} % der Aktien)` : ''} verlangt ${esc(k.demandText)} (seit ${esc(dayLbl(k.since))}).
    <br>${esc(k.statusText)}.${k.status === 'aktiv' ? ' Anschließen oder dagegenstellen kannst du als Aktionär auf der Aktienseite.' : ''}</p></div>`;
}

/** Vorstandszeugnis der letzten Saison (x.review) */
export function reviewHtml(r) {
  if (!r?.grade) return '';
  const earlier = (r.earlier ?? []).length ? ` <small class="muted">Davor: ${r.earlier.map((e) => `Saison ${esc(e.season)} Note ${esc(e.grade)}`).join(', ')}</small>` : '';
  return `<div class="npc-review"><h4 class="h5">${gl('Vorstandszeugnis', 'Was hat der Vorstand erreicht?')} <small class="muted">Saison ${esc(r.season)}</small></h4>
    <p><span class="badge-s grade g${esc(r.grade)}" title="Schulnote 1 (sehr gut) bis 6 (ungenügend)">Note ${esc(r.grade)} · ${esc(r.gradeLabel)}</span>${r.ceo ? ` <small class="muted">${esc(r.ceo)}</small>` : ''}${earlier}</p>
    ${(r.paras ?? []).map((p) => `<p class="small">${escNb(p)}</p>`).join('')}
    ${r.by === 'ki' ? '<p class="small muted">Text sprachlich überarbeitet (KI), Zahlen aus dem Spiel.</p>' : ''}</div>`;
}

/** Kasten „Strategie & Vorstand“ (x = view aus npcstrat.view) */
export function stratHtml(x, { heading = true } = {}) {
  if (!x?.kind) return '';
  const ceo = x.ceo ? `${pplPic(x.ceo.name, { size: 40, role: 'ceo', mood: x.uncertain ? 'serious' : x.umbau ? 'worried' : 'neutral', cls: 'ppl-inl', plain: true })}${esc(x.ceo.name)}${x.ceo.style ? ` <small class="muted">(${esc(x.ceo.style)})</small>` : ''} · seit ${esc(dayLbl(x.ceo.since))}${Number.isFinite(x.ceo.years) ? ` <small class="muted">(${num(x.ceo.years, 1)} J.)</small>` : ''}` : '–';
  const flags = [
    x.uncertain ? '<span class="badge-s halt" title="Nach dem Vorstandswechsel schwankt die Aktie stärker und die Analysten sind sich uneiniger.">Führung neu</span>' : '',
    x.umbau ? '<span class="badge-s" title="Umbau läuft: Ergebnis ungewiss">Umbau läuft</span>' : '',
    x.charge > 0 ? `<span class="badge-s" title="Angekündigter Sonderaufwand im nächsten Quartal">Sonderaufwand ${pc(x.charge, 0)} eines Quartalsgewinns</span>` : '',
    x.acquirer ? '<span class="badge-s" title="Strategie Zukäufe: sucht Übernahmeziele">sucht Zukäufe</span>' : '',
    x.activist?.status === 'aktiv' ? `<span class="badge-s halt" title="Ein Großaktionär verlangt einen Strategiewechsel">Aktivist: ${esc(x.activist.fund)}</span>` : '',
    x.campaign?.status === 'aktiv' ? `<span class="badge-s halt" title="Aktionäre verlangen öffentlich: ${esc(x.campaign.demandText)}">Aktionärskampagne: ${esc(x.campaign.by)}</span>` : '',
  ].filter(Boolean).join(' ');
  const hist = (x.hist ?? []).length > 1 ? `<details class="small"><summary>Frühere Strategien</summary><ul class="plain">${x.hist.slice(1).map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> ${esc(h.label)}${h.why ? ` – ${escNb(h.why)}` : ''}</li>`).join('')}</ul></details>` : '';
  const ceoHist = (x.ceoHist ?? []).length ? `<details class="small"><summary>Vorstandswechsel</summary><ul class="plain">${x.ceoHist.map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> ${esc(h.name)} folgt auf ${esc(h.from || '–')}${h.why ? ` (${esc(h.why)})` : ''}</li>`).join('')}</ul></details>` : '';
  return `<div class="npc-strat">
    ${heading ? '<h3 class="h4">Strategie &amp; Vorstand</h3>' : ''}
    <dl class="kv">
      <dt>${gl('Unternehmensstrategie', 'Strategie')}</dt><dd><b>${esc(x.label)}</b> <small class="muted">seit ${esc(dayLbl(x.since))}</small> ${flags}</dd>
      <dt>${gl('Lebenszyklus')}</dt><dd>${esc(x.phaseLabel)}</dd>
      <dt>${gl('Vorstandswechsel', 'Vorstandsvorsitz')}</dt><dd>${ceo}</dd>
      <dt>Folgen</dt><dd>${escNb(x.plan?.text ?? '')}</dd>
    </dl>
    <p class="small">${escNb(x.why)}</p>
    ${umbauTrackHtml(x.umbauTrack)}${activistHtml(x.activist)}${campaignHtml(x.campaign)}${reviewHtml(x.review)}
    ${hist}${ceoHist}
  </div>`;
}
