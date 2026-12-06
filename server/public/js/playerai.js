// Spieler: KI-Texte im Client (Server: src/playerai.js). Bausteine für die Ansichten: Kommentator und Spielbericht bei
// Battles und Turnieren, Briefe des Fondsmanagers und Clan-Chronik, Laudatio in der Ruhmeshalle, Urkunden für seltene
// Erfolge und „Erklär’s mir an einem Beispiel“ im Glossar. Texte vom Sprachmodell tragen das Kürzel „KI“; ohne Modell
// stehen feste Vorlagen aus den Spieldaten. Nachrichten „termExample“ und „certs“ verdrahtet appmessages.js.
import { art } from './art.js';
import { S, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, $, int, dateY, when } from './util.js';
import { icon } from './icons.js';

/** Kürzel „KI“ für Texte vom Sprachmodell */
export const paiTag = (by) => (by === 'ki' ? ' <span class="ki-badge" title="Vom Sprachmodell formuliert – Zahlen und Ergebnisse stammen aus dem Spiel">KI</span>' : '');

// ---------------------------------------------------------------- Battles und Turniere
const CM_KIND = { wechsel: 'Führungswechsel', schluss: 'Schlussphase' };
/** Kommentator-Zeilen eines laufenden Battles (neueste oben, höchstens drei) */
export function commentsHtml(bt) {
  const list = (bt?.comments ?? []).slice(-3).reverse();
  if (!list.length) return '';
  return `<div class="spk-cm" role="log" aria-live="polite" aria-label="Kommentator">${art('mic', { cls: 'spk-cm-art' })}
    <ul class="spk-cm-list">${list.map((c, i) => `<li class="spk-cm-l k-${esc(c.kind)}${i ? '' : ' new'}"><span class="spk-cm-k">${esc(CM_KIND[c.kind] ?? 'Kommentar')}</span> ${esc(c.text)}${paiTag(c.by)}${c.t ? ` <time class="muted small">${esc(when(c.t))}</time>` : ''}</li>`).join('')}</ul></div>`;
}

/** Spielbericht (Battle, Turnier) als kleine Karte */
export function reportHtml(rep, { title = 'Spielbericht', cls = '' } = {}) {
  if (!rep?.text) return '';
  return `<div class="spk-rep ${cls}">${icon('news', { size: 18 })}<div><b class="spk-rep-h">${esc(title)}</b>${paiTag(rep.by)}<p>${esc(rep.text)}</p></div></div>`;
}

// ---------------------------------------------------------------- Clans und Fonds
/** Briefe des Fondsmanagers (für Mitglieder und Anteilseigner): der neueste offen, ältere aufklappbar */
export function fundLettersHtml(list) {
  if (!list?.length) return '';
  const one = (l) => `<article class="spk-letter"><header><b>${esc(l.title ?? 'Brief des Fondsmanagers')}</b>${paiTag(l.by)}<small class="muted">Saison ${int(l.season ?? 0)} · Handelstag ${int(l.day ?? 0)}</small></header><p>${esc(l.text)}</p></article>`;
  return `<section class="spk-letters" aria-label="Briefe des Fondsmanagers"><div class="spk-sec-h">${art('letter', { cls: 'spk-sec-art' })}<h2 class="h4">Post vom Fondsmanager</h2></div>
    ${one(list[0])}${list.length > 1 ? `<details class="spk-more"><summary>Frühere Briefe (${int(list.length - 1)})</summary>${list.slice(1).map(one).join('')}</details>` : ''}</section>`;
}

/** Clan-Chronik: eine Zeile je Saison mit den Höhepunkten */
export function chronicleHtml(list) {
  if (!list?.length) return '';
  return `<section class="spk-chron-box" aria-label="Clan-Chronik"><div class="spk-sec-h">${art('book', { cls: 'spk-sec-art' })}<h2 class="h4">Clan-Chronik</h2></div>
    <ol class="spk-chron">${list.map((e) => `<li><span class="spk-chron-s">Saison ${int(e.season)}</span><p>${esc(e.text)}${paiTag(e.by)}</p></li>`).join('')}</ol></section>`;
}

// ---------------------------------------------------------------- Ruhmeshalle
/** Laudatio unter einem Eintrag der Ruhmeshalle */
export function laudHtml(laud) {
  if (!laud?.text) return '';
  return `<blockquote class="spk-laud"><span class="spk-laud-q" aria-hidden="true">„</span>${esc(laud.text)}${paiTag(laud.by)}</blockquote>`;
}

// ---------------------------------------------------------------- Urkunden (nur für den Spieler selbst)
export async function loadCerts() {
  if (!loggedIn()) return;
  try { S.certs = (await request('myCerts')).certs ?? []; changed('certs'); } catch { /* egal */ }
}
export function onCerts(m) { S.certs = m.certs ?? []; changed('certs'); }

/** Urkunden-Leiste über den Erfolgen */
export function certsHtml() {
  const list = S.certs ?? [];
  if (!list.length) return '';
  return `<section class="spk-certs" aria-label="Deine Urkunden"><div class="spk-sec-h">${art('scroll', { cls: 'spk-sec-art' })}<h2 class="h4">Deine Urkunden</h2><span class="muted small">für seltene Erfolge – nur für dich sichtbar</span></div>
    <div class="spk-cert-grid">${list.map((c) => `<button type="button" class="spk-cert" data-act="certOpen" data-id="${esc(c.id)}" aria-label="Urkunde „${esc(c.title)}“ ansehen">
      ${art('scroll', { cls: 'spk-cert-art' })}<b>${esc(c.title)}</b><small class="muted">${dateY(c.ts)} · ${c.holders === 1 ? 'als Erste/r' : `${int(c.holders)} von ${int(c.humans)}`}</small></button>`).join('')}</div></section>`;
}

/** Urkunde groß anzeigen */
export function openCert(id) {
  const c = (S.certs ?? []).find((x) => x.id === id);
  if (!c) return;
  const { el, close } = openModal(`<div class="spk-cert-big">
      <div class="spk-cert-frame">${art('scroll', { cls: 'spk-cert-hero', label: 'Urkunde' })}
        <p class="spk-cert-kicker">Börse Wiborien · Urkunde</p>
        <h2 class="spk-cert-title">${esc(c.title)}</h2>
        <p class="spk-cert-text">${esc(c.text)}${paiTag(c.by)}</p>
        <p class="spk-cert-foot muted small">Saison ${int(c.season ?? 0)} · ${dateY(c.ts)} · ${c.holders === 1 ? 'als Erste oder Erster in Wiborien' : `${int(c.holders)} von ${int(c.humans)} Spielern`}</p>
      </div>
      <div class="dlg-actions"><button type="button" class="btn" data-r="ok">Schließen</button></div></div>`, { label: `Urkunde: ${c.title}`, cls: 'spk-cert-modal' });
  el.querySelector('[data-r="ok"]').addEventListener('click', () => close());
}

// ---------------------------------------------------------------- Glossar: „Erklär’s mir an einem Beispiel“
const EX_BY = { ki: 'an deiner Spielsituation formuliert', spiel: 'aus den aktuellen Spieldaten', vorlage: 'Beispiel aus dem Glossar' };
function exBody(ex) {
  const src = ex.by === 'ki' ? `${EX_BY.ki}${paiTag('ki')}` : esc(EX_BY[ex.by] ?? EX_BY.vorlage);
  return `<p class="spk-ex-text">${esc(ex.text)}</p><p class="muted small spk-ex-src">${ex.pending ? `<span class="spk-ex-wait">${icon('hourglass', { size: 14 })} Das Beispiel wird gerade an deiner Lage formuliert …</span>` : src}${ex.limited ? ' · Für heute sind die formulierten Beispiele aufgebraucht.' : ''}</p>`;
}
/** Abschnitt im Begriffsfenster (nur angemeldet) */
export function termExampleHtml(term) {
  if (!loggedIn()) return '';
  return `<section class="help-sec spk-ex" aria-label="Beispiel aus deiner Spielsituation"><h3>${icon('bulb', { size: 16 })} Erklär’s mir an einem Beispiel</h3>
    <p class="muted small">Zeigt „${esc(term)}“ an der aktuellen Lage – zum Beispiel an der gerade geöffneten Aktie oder deinem Depot.</p>
    <button type="button" class="btn ghost small" id="termExBtn">${icon('sparkles', { size: 16 })} Beispiel zeigen</button>
    <div id="termExOut" class="spk-ex-out" aria-live="polite"></div></section>`;
}
/** Knopf im Begriffsfenster verdrahten */
export function wireTermExample(el, term) {
  const btn = el.querySelector('#termExBtn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const symbol = S.symbol;   // Werte lesen, bevor gewartet wird
    const out = el.querySelector('#termExOut');
    btn.disabled = true;
    try {
      const r = await request('termExample', { term, symbol });
      out.dataset.key = r.ex.key;
      out.innerHTML = exBody(r.ex);
    } catch (e) { toast(e.message, 'err'); }
    btn.disabled = false;
  });
}
/** Nachricht „termExample“: formuliertes Beispiel an Ort und Stelle einsetzen */
export function onTermExample(m) {
  const out = $('#termExOut');
  if (!out || !m?.ex || out.dataset.key !== m.ex.key) return;
  out.innerHTML = exBody(m.ex);
}
