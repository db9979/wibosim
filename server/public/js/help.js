// Hilfe: „?“-Knopf an jeder Kartenüberschrift, ausführliche Begriffserklärungen (Klick/Tippen auf unterstrichene
// Begriffe), Handbuch-Ansicht mit Suche und Glossar A–Z sowie „Neu für dich“-Hinweise beim ersten Kontakt.
import { GLOSSARY, openModal, toast, closeAllModals } from './ui.js';
import { esc, $, store } from './util.js';
import { icon } from './icons.js';
import { CARD_HELP, TERMS, MANUAL, chapterText } from './helptext.js';
import { chapterHtml } from './handbook.js';
import { termExampleHtml, wireTermExample } from './playerai.js';

// Kurztexte neuer Begriffe ins Tooltip-Glossar übernehmen
for (const [k, v] of Object.entries(TERMS)) if (v.short && !GLOSSARY[k]) GLOSSARY[k] = v.short;

let goView = () => {};
const termBtn = (t) => `<button type="button" class="chip term-chip" data-term="${esc(t)}">${esc(t)}</button>`;

// ---------------------------------------------------------------- Karten-Hilfe
export function openHelp(key) {
  const h = CARD_HELP[key];
  if (!h) return;
  const ch = MANUAL.find((c) => c.id === h.chapter);
  const { el, close } = openModal(`
    <h2><span class="help-ic" aria-hidden="true">?</span> ${esc(h.title)}</h2>
    <section class="help-sec"><h3>Worum geht's?</h3><p>${esc(h.what)}</p></section>
    <section class="help-sec"><h3>So funktioniert's</h3><ol>${h.how.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>
    <section class="help-sec effect"><h3>Wirkung im Spiel</h3><p>${esc(h.effect)}</p></section>
    <section class="help-sec tip"><h3>${icon('bulb')} Tipp</h3><p>${esc(h.tip)}</p></section>
    ${h.terms?.length ? `<section class="help-sec"><h3>Begriffe</h3><div class="chips">${h.terms.filter((t) => GLOSSARY[t] || TERMS[t]).map(termBtn).join('')}</div></section>` : ''}
    <div class="dlg-actions">${ch ? `<button type="button" class="btn ghost" data-r="book">${icon('book')} Handbuch: ${esc(ch.title)}</button>` : ''}<button type="button" class="btn" data-r="ok">Verstanden</button></div>`,
  { label: `Hilfe: ${h.title}`, cls: 'help-modal' });
  el.querySelector('[data-r="ok"]').addEventListener('click', () => close());
  el.querySelector('[data-r="book"]')?.addEventListener('click', () => { close(); openBook(h.chapter); });
}

// ---------------------------------------------------------------- Begriff ausführlich
export function openTerm(term) {
  const short = GLOSSARY[term];
  const t = TERMS[term];
  if (!short && !t) return;
  const { el, close } = openModal(`
    <h2>${icon('abc')} ${esc(term)}</h2>
    <p class="help-lead">${esc(t?.long ?? short.replace(/^[^:]+:\s*/, ''))}</p>
    ${t?.example && t.example !== '–' ? `<section class="help-sec example"><h3>Beispiel</h3><p>${esc(t.example)}</p></section>` : ''}
    ${t?.effect ? `<section class="help-sec effect"><h3>Wirkung im Spiel</h3><p>${esc(t.effect)}</p></section>` : ''}
    ${termExampleHtml(term)}
    ${t?.see?.length ? `<section class="help-sec"><h3>Siehe auch</h3><div class="chips">${t.see.filter((x) => GLOSSARY[x] || TERMS[x]).map(termBtn).join('')}</div></section>` : ''}
    <div class="dlg-actions"><button type="button" class="btn ghost" data-r="all">${icon('book')} Alle Begriffe</button><button type="button" class="btn" data-r="ok">Schließen</button></div>`,
  { label: `Begriff: ${term}`, cls: 'help-modal' });
  el.querySelector('[data-r="ok"]').addEventListener('click', () => close());
  el.querySelector('[data-r="all"]').addEventListener('click', () => { close(); openBook('glossar'); });
  wireTermExample(el, term);
}

// ---------------------------------------------------------------- „?“ an Kartenüberschriften einsetzen
const MATCHERS = Object.entries(CARD_HELP).flatMap(([key, h]) => h.match.map((m) => [m, key])).sort((a, b) => b[0].length - a[0].length);
const LETTER = /[A-Za-zÄÖÜäöüß-]/;
// Überschriftentext ohne den eingesetzten „?“-Knopf
function headText(h2) {
  let s = '';
  for (const n of h2.childNodes) if (!(n.nodeType === 1 && n.classList.contains('help-q'))) s += n.textContent;
  return s.replace(/\s+/g, ' ').trim();
}
function keyFor(text) {
  for (const [m, key] of MATCHERS) if (text.startsWith(m) && !LETTER.test(text.charAt(m.length))) return key;
  return null;
}
// morph() behält Überschrift und „?“-Knopf, auch wenn an derselben Stelle jetzt eine andere Karte steht
// (z. B. beim Wechsel der Unterbereiche von „Meine Firma“). Darum merkt sich data-hq den Text, zu dem der
// Knopf gehört; ändert er sich, wird der Knopf neu zugeordnet oder entfernt.
function decorate() {
  for (const h2 of document.querySelectorAll('h2.card-h, h2.h4')) {
    const text = headText(h2);
    if (h2.dataset.hq === text) continue;
    h2.dataset.hq = text;
    if (h2.closest('.modal')) continue;
    const key = keyFor(text);
    const old = h2.querySelector(':scope > .help-q');
    if (old && old.dataset.help === key) continue;
    old?.remove();
    if (!key) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'help-q';
    b.dataset.help = key;
    b.dataset.inj = '';   // eingesetzt: patch(…, {morph}) lässt ihn stehen
    b.setAttribute('aria-label', `Hilfe: ${CARD_HELP[key].title}`);
    b.title = `Hilfe: ${CARD_HELP[key].title}`;
    b.textContent = '?';
    const first = h2.querySelector(':scope > .ch-t') ?? h2.firstChild;   // Titel mit Symbol steht in .ch-t: „?“ dahinter, nicht zwischen Symbol und Text
    h2.insertBefore(b, first ? first.nextSibling : null);
  }
}
let queued = false;
const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; decorate(); }); } };

// ---------------------------------------------------------------- Handbuch
let bookChapter = 'start';
let bookQuery = '';
let tocOpen = false;   // Handy: Kapitelliste aufgeklappt
export function openBook(chapter = 'start') { bookChapter = chapter; goView('hilfe'); }

const strip = (h) => h.replace(/<[^>]*>/g, '');
const int0 = (n) => String(Math.round(n));
function chainHtml(chain) {
  return `<figure class="chain" aria-label="Wirkungskette"><ol>${chain.map((c, i) => `<li><b>${esc(c.t)}</b><span>${esc(c.d)}</span></li>${i < chain.length - 1 ? '<li class="arrow" aria-hidden="true">→</li>' : ''}`).join('')}</ol><figcaption class="muted small">Wirkungskette</figcaption></figure>`;
}
function allTerms() {
  return [...new Set([...Object.keys(GLOSSARY), ...Object.keys(TERMS)])].sort((a, b) => a.localeCompare(b, 'de'));
}
// ohne Kurztext: erster Satz der ausführlichen Fassung – kein Begriff steht leer in der Liste
function termText(k) { return TERMS[k]?.short ?? GLOSSARY[k] ?? (TERMS[k]?.long ?? '').split(/(?<=[.!?])\s/)[0]; }

export function renderHandbook() {
  const el = $('#v-hilfe');
  if (!el) return;
  const q = bookQuery.trim().toLowerCase();
  const toc = [...MANUAL.map((c) => [c.id, c.icon, c.title]), ['glossar', 'abc', 'Begriffe A–Z']];
  let main;
  if (q) {
    const hitsC = MANUAL.filter((c) => (`${c.title} ${strip(chapterText(c))}`).toLowerCase().includes(q));
    const hitsT = allTerms().filter((k) => (`${k} ${termText(k)} ${TERMS[k]?.long ?? ''}`).toLowerCase().includes(q));
    main = `<h2>Suche: „${esc(bookQuery)}“</h2>
      ${hitsC.length ? `<h3 class="h4">Kapitel</h3><ul class="plain">${hitsC.map((c) => `<li><button type="button" class="linkish" data-book="${c.id}">${icon(c.icon)} ${esc(c.title)}</button></li>`).join('')}</ul>` : ''}
      ${hitsT.length ? `<h3 class="h4">Begriffe</h3><dl class="gloss">${hitsT.map((k) => `<div><dt><button type="button" class="linkish" data-term="${esc(k)}">${esc(k)}</button></dt><dd>${esc(termText(k).replace(/^[^:]+:\s*/, ''))}</dd></div>`).join('')}</dl>` : ''}
      ${!hitsC.length && !hitsT.length ? '<p class="muted">Nichts gefunden – versuche einen anderen Begriff.</p>' : ''}`;
  } else if (bookChapter === 'glossar') {
    const terms = allTerms();
    // Anfangsbuchstabe ohne Umlaut-Punkte: „Übernahme“ steht unter U (wie im Duden), nicht als eigenes „Ü“ vor dem U
    const initial = (k) => k[0].toUpperCase().normalize('NFD')[0];
    const letters = [...new Set(terms.map(initial))];
    main = `<h2>${icon('abc')} Begriffe A–Z</h2><p class="muted">Ein Klick auf einen Begriff öffnet die ausführliche Erklärung mit Beispiel und Wirkung im Spiel.</p>
      <nav class="az" aria-label="Buchstaben">${letters.map((l) => `<a href="#gl-${esc(l)}">${esc(l)}</a>`).join('')}</nav>
      ${letters.map((l) => `<h3 class="h4" id="gl-${esc(l)}">${esc(l)}</h3><dl class="gloss">${terms.filter((k) => initial(k) === l).map((k) => `<div><dt><button type="button" class="linkish" data-term="${esc(k)}">${esc(k)}</button></dt><dd>${esc(termText(k).replace(/^[^:]+:\s*/, ''))}</dd></div>`).join('')}</dl>`).join('')}`;
  } else {
    const c = MANUAL.find((x) => x.id === bookChapter) ?? MANUAL[0];
    const i = MANUAL.indexOf(c);
    const helps = Object.entries(CARD_HELP).filter(([, h]) => h.chapter === c.id);
    main = `<h2>${icon(c.icon)} ${esc(c.title)}</h2>
      ${chapterHtml(c)}
      ${c.chain ? chainHtml(c.chain) : ''}
      ${helps.length ? `<h3 class="h4">Bereiche im Spiel</h3><div class="chips">${helps.map(([k, h]) => `<button type="button" class="chip" data-help="${k}">? ${esc(h.title)}</button>`).join('')}</div>` : ''}
      <div class="book-nav">${i > 0 ? `<button type="button" class="btn ghost small" data-book="${MANUAL[i - 1].id}">← ${esc(MANUAL[i - 1].title)}</button>` : '<span></span>'}
        ${i < MANUAL.length - 1 ? `<button type="button" class="btn ghost small" data-book="${MANUAL[i + 1].id}">${esc(MANUAL[i + 1].title)} →</button>` : `<button type="button" class="btn ghost small" data-book="glossar">Begriffe A–Z →</button>`}</div>`;
  }
  const had = document.activeElement?.id === 'bookSearch';
  el.innerHTML = `<div class="page hbook">
    <aside class="card book-toc"><div class="body">
      <label class="sr" for="bookSearch">Im Handbuch suchen</label>
      <input id="bookSearch" type="search" placeholder="Suchen, z. B. Leerverkauf" value="${esc(bookQuery)}" autocomplete="off">
      <button type="button" class="btn small coach-ask-btn" data-act="helpChat">${icon('chat')} Frage stellen</button>
      ${(() => { const cur = toc.find(([id]) => id === bookChapter) ?? toc[0]; return `<button type="button" class="hl-tocbtn" data-hl-toc aria-expanded="${tocOpen}" aria-controls="hlToc">${icon('book', { size: 16 })}<span>${q ? 'Kapitel' : `Kapitel: <b>${esc(cur[2])}</b>`}</span><small class="muted">${int0(toc.length)} Kapitel</small></button>`; })()}
      <nav aria-label="Kapitel" id="hlToc" class="hl-toc${tocOpen ? ' open' : ''}"><ul class="plain">${toc.map(([id, ic, t]) => `<li><button type="button" class="toc-item" data-book="${id}" ${!q && id === bookChapter ? 'aria-current="page"' : ''}>${icon(ic)} ${esc(t)}</button></li>`).join('')}</ul></nav>
      <p class="muted small">Etwas unklar oder kaputt? <button type="button" class="linkish" data-act="bug">${icon('bug')} Melden</button></p>
    </div></aside>
    <article class="card book-main"><div class="body">${main}</div></article></div>`;
  if (had) { const s = $('#bookSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
}
export const showHandbook = () => renderHandbook();

// ---------------------------------------------------------------- „Neu für dich“ beim ersten Kontakt
const SEEN_KEY = 'helpSeen';
const seen = new Set((() => { const v = store.get(SEEN_KEY, []); return Array.isArray(v) ? v : []; })());
/** Einmaliger Hinweis zu einer Funktion (key = Hilfe-Schlüssel oder Begriff) */
export function firstTime(id, title, text, { help, term } = {}) {
  if (seen.has(id) || document.querySelector('.tour')) return;
  seen.add(id);
  store.set(SEEN_KEY, [...seen]);
  const btn = help ? `<button type="button" class="linkish" data-help="${esc(help)}">Mehr erfahren</button>` : term ? `<button type="button" class="linkish" data-term="${esc(term)}">Mehr erfahren</button>` : '';
  toast(`${esc(text)} ${btn}`, 'gold', { title: `Neu für dich: ${title}`, html: true, ms: 12_000 });
}

/** Erstkontakt-Hinweise beim Öffnen einer Ansicht */
export function hintsForView(view, S) {
  if (!S?.profile) return;
  if (view === 'heute') firstTime('meintag', 'Mein Tag', 'Hier steht alles, was heute für dich ansteht – sortiert nach Dringlichkeit, mit Frist und einem Knopf, der direkt hinführt.', { help: 'meintag' });
  else if (view === 'termine') {
    if (S.agm?.open?.length) firstTime('agm', 'Hauptversammlungen', 'Als Aktionär stimmst du über Dividende, Rückkauf, Kapitalerhöhung und Vergütung ab – geschlossene Spieler können die Fonds überstimmen.', { help: 'hv' });
    else if (S.predict?.open?.length) firstTime('tip', 'Tippspiel', 'Tippe am Abend auf den nächsten Handelstag – richtige Tipps bringen Punkte, jeder gewertete Tipp bringt XP.', { help: 'tipp' });
    else if (S.ipo?.pending?.length) firstTime('ipo', 'Börsengänge', 'Zeichne Aktien eines neuen Unternehmens zum Ausgabepreis – bei Überzeichnung wird anteilig zugeteilt.', { help: 'ipo' });
    else firstTime('plan', 'Dein Plan', 'Hier bereitest du den nächsten Handelstag vor: Orders, Kursalarme, Watchlist und Termine.', { help: 'plan' });
  } else if (view === 'parlament') firstTime('politik', 'Politik', 'Gesetze verändern Gewinne ganzer Branchen. Der Markt preist die Wahrscheinlichkeit schon während der Abstimmung ein – deine Stimme zählt mit.', { help: 'abstimmung' });
  else if (view === 'battles') firstTime('battle', 'Battles', 'Duelle in einem eigenen Depot mit 50.000 € – dein Hauptdepot bleibt unberührt.', { help: 'schnellBattle' });
  else if (view === 'gruender') firstTime('gruender', 'Meine Firma', 'Gründe eine eigene Firma, führe sie als Vorstand und bring sie an die Börse – ohne direkten Kurshebel und mit fairen Insiderregeln.', { help: 'firma' });
  else if (view === 'clans') firstTime('clans', 'Clans', 'Gemeinsam spielen: Clan-Fonds, Pinnwand und ein Wochenziel mit XP für alle.', { help: 'clans' });
}

export function initHelp(go) {
  goView = go;
  decorate();
  new MutationObserver(schedule).observe(document.body, { childList: true, characterData: true, subtree: true });
  document.addEventListener('click', (e) => {
    const h = e.target.closest('[data-help]');
    if (h) { e.preventDefault(); e.stopPropagation(); openHelp(h.dataset.help); return; }
    const t = e.target.closest('[data-term]');
    if (t) { e.preventDefault(); openTerm(t.dataset.term); return; }
    // Inhaltsverzeichnis eines Kapitels: zum Abschnitt springen (Knopf statt #-Link, der Router bleibt unberührt)
    const j = e.target.closest('[data-hb-jump]');
    if (j) { e.preventDefault(); document.getElementById(j.dataset.hbJump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const b = e.target.closest('[data-book]');
    if (b) {
      bookQuery = ''; tocOpen = false;
      // außerhalb der Hilfe (Firmenansicht, Handel, Dialoge): Dialoge schließen und zur Hilfe wechseln
      if (!b.closest('#v-hilfe')) { e.preventDefault(); closeAllModals(); openBook(b.dataset.book); window.scrollTo({ top: 0 }); return; }
      bookChapter = b.dataset.book; renderHandbook(); window.scrollTo({ top: 0 }); return;
    }
    const tb = e.target.closest('[data-hl-toc]');
    if (tb) { tocOpen = !tocOpen; renderHandbook(); return; }
    // unterstrichene Begriffe: Klick/Tippen öffnet die ausführliche Erklärung (nicht innerhalb von Knöpfen/Links)
    const g = e.target.closest('[data-gl]');
    if (g && !g.closest('button, a, .modal, tr[data-sym], label')) { openTerm(g.dataset.gl); }
  }, true);
  document.addEventListener('keydown', (e) => {
    const g = e.target.closest?.('[data-gl]');
    if (g && (e.key === 'Enter' || e.key === ' ') && !g.closest('button, a')) { e.preventDefault(); openTerm(g.dataset.gl); }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'bookSearch') { bookQuery = e.target.value; renderHandbook(); } });
}
