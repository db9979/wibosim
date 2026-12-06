// Handbuch-Kapitel als HTML: reine Funktion ohne DOM (auch im Test nutzbar). Das Kapitelformat steht bei MANUAL in helptext.js.
// Abschnitte werden in der Reihenfolge ihrer Schlüssel gezeichnet, so steht z. B. eine Tabelle vor oder nach der Liste.

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const strip = (h) => String(h).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();
const many = (v) => (Array.isArray(v) ? v : [v]);

/** Anker eines Abschnitts (Sprungmarke im Inhaltsverzeichnis) */
export const sectionId = (cid, i) => `hb-${cid}-${i}`;

const BOX = { tip: 'Tipp', note: 'Hinweis', warn: 'Achtung' };
const PART = {
  text: (v) => many(v).map((p) => `<p>${p}</p>`).join(''),
  steps: (v) => `<ol class="hb-steps">${v.map((x) => `<li>${x}</li>`).join('')}</ol>`,
  list: (v) => `<ul class="hb-list">${v.map((x) => `<li>${x}</li>`).join('')}</ul>`,
  defs: (v) => `<dl class="hb-defs">${v.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`,
  table: ({ head, rows, stack }) => `<div class="hb-table${stack ? ' hb-stack' : ''}"><table>
    <thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, j) => `<td data-l="${escAttr(strip(head[j] ?? ''))}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
  tip: (v) => box('tip', v), note: (v) => box('note', v), warn: (v) => box('warn', v),
};
function box(kind, v) {
  return `<div class="hb-box hb-${kind}" role="note"><span class="hb-box-t">${BOX[kind]}</span>${many(v).map((p) => `<p>${p}</p>`).join('')}</div>`;
}
/** Schlüssel, die ein Abschnitt haben darf (h, num und badge bilden die Überschrift) */
export const SECTION_KEYS = ['h', 'num', 'badge', ...Object.keys(PART)];

function sectionHtml(cid, b, i) {
  const id = sectionId(cid, i);
  const head = b.h
    ? `<h3 class="hb-h" id="${id}-h">${b.num != null ? `<span class="hb-num" aria-hidden="true">${b.num}</span>` : ''}<span>${b.num != null ? `<span class="sr">Schritt ${b.num}: </span>` : ''}${b.h}</span>${b.badge ? ` <span class="hb-since">${b.badge}</span>` : ''}</h3>`
    : '';
  const parts = Object.entries(b).filter(([k]) => PART[k]).map(([k, v]) => PART[k](v)).join('');
  return `<section class="hb-sec" id="${id}"${b.h ? ` aria-labelledby="${id}-h"` : ''}>${head}${parts}</section>`;
}

/** Kapitelinhalt: Einleitung, ab vier Abschnitten ein kleines Inhaltsverzeichnis, dann die Abschnitte.
 *  Alte Kapitel (body nur aus Strings) bleiben einfache Absätze. */
export function chapterHtml(c) {
  const lead = c.lead ? `<p class="hb-lead">${c.lead}</p>` : '';
  const secs = c.body.map((b, i) => [b, i]).filter(([b]) => b && typeof b === 'object' && b.h);
  const toc = secs.length >= 4
    ? `<nav class="hb-toc" aria-label="Inhalt dieses Kapitels"><p class="hb-toc-t">In diesem Kapitel</p><ol>${secs.map(([b, i]) => `<li><button type="button" class="linkish" data-hb-jump="${sectionId(c.id, i)}">${strip(b.h)}</button></li>`).join('')}</ol></nav>`
    : '';
  const body = c.body.map((b, i) => (typeof b === 'string' ? `<p>${b}</p>` : sectionHtml(c.id, b, i))).join('');
  return `<div class="hb-chapter">${lead}${toc}${body}</div>`;
}
