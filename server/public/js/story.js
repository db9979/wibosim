// Firmengeschichte (Server: src/story.js): Abschnitt „Geschichte & Geschäftsmodell“ im Firmenporträt (auch im Druck),
// Kurzbeschreibung im Reiter „Unternehmen“ und in der Zeichnung, Kurzprospekt (Mittelverwendung) beim Börsengang.
// Texte vom Sprachmodell tragen ein kleines „KI“-Kürzel, Vorlagen die Kennzeichnung „Vorlage“.
import { esc, int } from './util.js';

const KI_TITLE = 'Von einem Sprachmodell aus den Firmendaten geschrieben – frei erfunden, keine Anlageberatung';
const kiBadge = () => `<span class="ki-badge" title="${KI_TITLE}">KI</span>`;
const tplBadge = () => '<span class="prt-by" title="Aus Bausteinen der Branche zusammengesetzt (ohne Sprachmodell)">Vorlage</span>';

/** Kurzbeschreibung (Fallback: bisheriger Text), mit KI-Kürzel */
export function storyShortHtml(st, fallback = '') {
  const t = st?.short || fallback || '';
  return `${esc(t)}${st?.by === 'ki' ? ` ${kiBadge()}` : ''}`;
}

/** Produkt „Name – Erklärung“ als hervorgehobener Name plus Text */
function prodHtml(p) {
  const s = String(p ?? '');
  const i = s.indexOf(' – ');
  return i > 0 ? `<li><b>${esc(s.slice(0, i))}</b> <span>${esc(s.slice(i + 3))}</span></li>` : `<li>${esc(s)}</li>`;
}

/** Kurzprospekt eines Börsengangs: Text und Balken der Mittelverwendung */
export function prospectusHtml(p, { title = 'Kurzprospekt' } = {}) {
  if (!p?.uses?.length) return '';
  return `<div class="sty-pro" role="group" aria-label="${esc(title)}">
    <p class="sty-pro-h">${esc(title)}</p>
    <p class="small">${esc(p.text)}</p>
    <ul class="sty-uses" aria-label="Mittelverwendung">${p.uses.map((u) => `<li><span class="sty-ul">${esc(u.label)}</span><span class="sty-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, Number(u.pct) || 0))}%"></i></span><span class="num">${int(u.pct)} %</span></li>`).join('')}</ul>
  </div>`;
}

/** Inhalt der Geschichte (ohne Rahmen) – für Porträt und Zeichnung */
function bodyHtml(st, hx) {
  const parent = st.parent ? `<p class="sty-parent small">Abgespalten von <b>${esc(st.parent.name)}</b>${st.parent.unit ? ` (Sparte ${esc(st.parent.unit)})` : ''}${st.parent.year ? ` im Jahr ${esc(st.parent.year)}` : ''} – gemeinsame Wurzeln seit ${esc(st.parent.founded ?? '')}.</p>` : '';
  return `<div class="sty-grid">
      <div class="sty-col">
        <${hx}>Geschäftsmodell</${hx}><p>${esc(st.model)}</p>
        <${hx}>Produkte &amp; Marken</${hx}><ul class="sty-prod">${(st.products ?? []).map(prodHtml).join('')}</ul>
        ${parent}
      </div>
      <div class="sty-col"><${hx}>Gründung</${hx}><p class="sty-found">${esc(st.founding)}</p></div>
    </div>
    <${hx}>Meilensteine</${hx}>
    <ol class="sty-time">${(st.milestones ?? []).map((m) => `<li><span class="sty-y num">${esc(m.year)}</span><span class="sty-t">${esc(m.text)}</span></li>`).join('')}</ol>
    <div class="sty-cr">
      <div class="sty-ch"><${hx}>Chancen</${hx}><ul>${(st.chances ?? []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="sty-ri"><${hx}>Risiken</${hx}><ul>${(st.risks ?? []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>`;
}

/** Abschnitt „Geschichte & Geschäftsmodell“ im Firmenporträt (nach dem Kopf, auch im Druck) */
export function storySectionHtml(st) {
  if (!st) return '<div id="prtStory" hidden></div>';
  return `<section class="prt-sec sty-sec" id="prtStory" aria-labelledby="prtStoryH" aria-live="polite">
    <h2 id="prtStoryH">Geschichte &amp; Geschäftsmodell ${st.by === 'ki' ? kiBadge() : tplBadge()}</h2>
    <p class="sty-lead">${esc(st.short)}</p>
    ${bodyHtml(st, 'h3')}
    ${st.prospectus ? prospectusHtml(st.prospectus, { title: 'Beim Börsengang: Mittelverwendung laut Kurzprospekt' }) : ''}
    ${st.pending ? '<p class="muted small prt-wait">Eine ausführlichere Fassung wird gerade geschrieben …</p>' : ''}
    <p class="muted small sty-note">Firmengeschichte, Produkte und Marken sind Teil des Spiels und frei erfunden.</p>
  </section>`;
}

/** Aufklappbare Geschichte in der Zeichnungs-Ansicht eines Börsengangs */
export function storyDetailsHtml(st) {
  if (!st) return '';
  return `<details class="sty-det"><summary>Firmengeschichte ${st.by === 'ki' ? kiBadge() : ''}</summary>${bodyHtml(st, 'h4')}</details>`;
}
