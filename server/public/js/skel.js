// Ladezustände: Skeleton-Platzhalter in der Form des späteren Inhalts statt leerer Flächen oder „Lade …“.
// Eine gemeinsame Hilfsfunktion für alle Seiten; reine Zeichenketten (ohne DOM), damit patch()/morph() sie wie jeden
// anderen Inhalt behandeln. Für Screenreader steht ein kurzer Text („Wird geladen …“) in einer Live-Region; die
// grauen Formen selbst sind verborgen. Der Schimmer läuft nur ohne „weniger Bewegung“ (style.css, Block „Skeleton“).
//
//   skelHtml(kind, { n, label, cls })
//     kind: kpis (Kennzahl-Kacheln), list (Zeilen mit Symbol), feed (Meldungen mit Bild), cards (Karten),
//           table (Tabellenzeilen), text (Absatz), chart (Diagrammfläche), paper (Zeitungsseite),
//           page (Kacheln und Liste in einer Karte, für ganze Seiten)
//   skelPage(...kinds) mehrere Formen untereinander (eine Live-Region)
import { esc } from './util.js';

// feste, leicht unregelmäßige Breiten: sieht nach Text aus und bleibt beim Neuzeichnen gleich (kein Flackern)
const WID = [92, 74, 86, 61, 79, 68, 88, 55, 72, 83];
const w = (i, scale = 1) => `${Math.round(WID[i % WID.length] * scale)}%`;
const line = (i, { scale = 1, cls = '' } = {}) => `<i class="sk-l${cls ? ` ${cls}` : ''}" style="width:${w(i, scale)}"></i>`;
const rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');

const KIND = {
  kpis: (n = 4) => `<div class="sk-kpis">${rep(n, (i) => `<div class="sk-kpi"><i class="sk-dot"></i><div>${line(i, { scale: 0.45, cls: 'sk-xs' })}${line(i + 3, { scale: 0.7, cls: 'sk-lg' })}${line(i + 5, { scale: 0.55, cls: 'sk-xs' })}</div></div>`)}</div>`,
  list: (n = 5) => `<ul class="sk-list">${rep(n, (i) => `<li><i class="sk-ic"></i><div>${line(i, { scale: 0.7 })}${line(i + 4, { scale: 0.95, cls: 'sk-sm' })}</div><i class="sk-btn"></i></li>`)}</ul>`,
  feed: (n = 4) => `<ul class="sk-list sk-feed">${rep(n, (i) => `<li><div>${line(i, { scale: 1 })}${line(i + 2, { scale: 0.8 })}${line(i + 6, { scale: 0.4, cls: 'sk-sm' })}</div><i class="sk-pic"></i></li>`)}</ul>`,
  cards: (n = 3) => `<div class="sk-cards">${rep(n, (i) => `<div class="sk-card">${line(i, { scale: 0.5, cls: 'sk-lg' })}${line(i + 1)}${line(i + 2)}${line(i + 3, { scale: 0.6 })}</div>`)}</div>`,
  table: (n = 6) => `<div class="sk-table">${rep(n, (i) => `<div class="sk-row"><i class="sk-ic sk-ic-s"></i>${line(i, { scale: 0.6 })}${line(i + 3, { scale: 0.4 })}${line(i + 5, { scale: 0.35 })}</div>`)}</div>`,
  text: (n = 4) => `<div class="sk-text">${rep(n, (i) => line(i, { scale: i === n - 1 ? 0.6 : 1 }))}</div>`,
  chart: () => '<div class="sk-chart"><i></i></div>',
  paper: () => `<div class="sk-paper"><div class="sk-mast">${line(1, { scale: 0.45, cls: 'sk-xl' })}${line(3, { scale: 0.3, cls: 'sk-sm' })}</div>
    <div class="sk-front"><div><i class="sk-pic sk-hero"></i>${line(0, { scale: 0.85, cls: 'sk-lg' })}${line(2)}${line(4)}${line(6, { scale: 0.7 })}</div>
    <div>${rep(2, (i) => `<i class="sk-pic"></i>${line(i + 1, { scale: 0.8, cls: 'sk-lg' })}${line(i + 5)}${line(i + 7, { scale: 0.6 })}`)}</div></div>
    <div class="sk-cols">${rep(3, (c) => `<div>${rep(5, (i) => line(c * 3 + i))}</div>`)}</div></div>`,
  page: (n = 4) => `<div class="card sk-pagecard"><div class="body">${KIND.kpis(4)}${KIND.list(n)}</div></div>`,
};

/**
 * Platzhalter in der Form des Inhalts. kind siehe oben; n = Anzahl Zeilen/Karten/Kacheln; label = Text für
 * Screenreader; cls = zusätzliche Klassen.
 */
export function skelHtml(kind = 'list', { n, label = 'Wird geladen …', cls = '' } = {}) {
  const fn = KIND[kind] ?? KIND.list;
  return `<div class="skel skel-${esc(kind)}${cls ? ` ${esc(cls)}` : ''}" role="status" aria-busy="true"><span class="sr">${esc(label)}</span><div aria-hidden="true">${fn(n)}</div></div>`;
}

/** mehrere Formen untereinander, z. B. skelPage('kpis', 'cards') */
export function skelPage(...kinds) {
  return `<div class="skel skel-page" role="status" aria-busy="true"><span class="sr">Wird geladen …</span><div aria-hidden="true">${kinds.map((k) => (KIND[k] ?? KIND.list)()).join('')}</div></div>`;
}

/** alle Formen (Smoke-Test und Bildschirmfotos) */
export const SKEL_KINDS = Object.keys(KIND);
