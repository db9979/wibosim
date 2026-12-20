// Meine Firma, Paket 4: Texte des Vorstands (Brief an die Aktionäre, Quartalsausblick, Personalmeldungen,
// Krisenerklärungen, Markteinführung, Telefonkonferenz mit Fragen und Antworten, Rede zur Hauptversammlung). Ohne
// Spielwirkung; der Server liefert sie je Bereich (f.texte, öffentlich nur freigegebene). Kompakt: Anfang des Textes,
// der Rest hinter „mehr lesen“.
import { esc } from './util.js';
import { dayLbl } from './days.js';
import { card } from './firmfmt.js';

const TEASE = 200;
/** Anfang bis zum Satzende nach etwa TEASE Zeichen; Rest getrennt */
export function split(text, n = TEASE) {
  const t = String(text ?? '').trim();
  if (t.length <= n + 60) return [t, ''];
  // Satzende: Punkt, Ausrufe- oder Fragezeichen vor einem Leerzeichen – nicht nach Abkürzungen („Mio.“, „Tsd.“, „Nr.“)
  const m = /(?<!\b(?:Mio|Tsd|Nr|ca|bzw|vgl|z|B))[.!?](?=\s+[A-ZÄÖÜ„]|$)/g;
  m.lastIndex = Math.max(40, Math.floor(n * 0.6));
  const hit = m.exec(t);
  const cut = hit && hit.index < n + 120 ? hit.index + 1 : t.lastIndexOf(' ', n) > 40 ? t.lastIndexOf(' ', n) : n;
  return [t.slice(0, cut).trim(), t.slice(cut).trim()];
}
const para = (t) => String(t).split(/\n{2,}/).map((x) => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
const by = (e) => (e.by === 'ki' ? 'formuliert vom Sprachmodell' : 'Vorlage');

function qaHtml(e) {
  const [first, ...rest] = e.qa;
  const one = (x) => `<div class="ftx-qa"><p><b>Frage${x.haus ? ` (${esc(x.haus)})` : ''}:</b> ${esc(x.q)}</p><p><b>Antwort des Vorstands:</b> ${esc(x.a)}</p></div>`;
  return `${one(first)}${rest.length ? `<details class="ftx-more"><summary>mehr lesen (${rest.length} weitere ${rest.length === 1 ? 'Frage' : 'Fragen'})</summary>${rest.map(one).join('')}</details>` : ''}`;
}
function itemHtml(e) {
  const head = `<div class="ftx-h"><b>${esc(e.title)}</b><small class="muted">${esc(dayLbl(e.day, { year: false }))} · ${esc(by(e))}${e.pub ? ' · öffentlich' : ' · vertraulich'}</small></div>`;
  if (e.qa?.length) return `<li class="ftx-item">${head}${qaHtml(e)}</li>`;
  const [a, b] = split(e.text);
  return `<li class="ftx-item">${head}${para(a)}${b ? `<details class="ftx-more"><summary>mehr lesen</summary>${para(b)}</details>` : ''}</li>`;
}
/**
 * Karte mit den Texten eines Bereichs (z. B. „berichte/quartale“); leer, wenn es keine gibt.
 * o.max: höchstens so viele (neueste zuerst), o.pub: öffentliche Ansicht.
 */
export function texteHtml(f, area, { max = 3, pub = false } = {}) {
  const list = (f?.texte ?? []).filter((e) => !area || e.area === area).slice(0, max);
  if (!list.length) return '';
  const id = `firmTexte-${String(area || 'alle').replace(/[^\w]/g, '-')}`;
  return card(id, pub ? 'Mitteilungen des Vorstands' : 'Texte des Vorstands', `<ul class="ftx-list plain">${list.map(itemHtml).join('')}</ul>
    <p class="small muted">Ohne Wirkung aufs Spiel. Zahlen aus den Berichten der Firma${pub ? '' : '; vertrauliche Texte sieht nur die Gründergruppe'}.</p>`);
}
