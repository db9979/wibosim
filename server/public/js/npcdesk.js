// Telefonkonferenz zu den Quartalszahlen, Directors' Dealings und Leerverkäufer-Studien der Computerfirmen
// (Server: src/npccall.js, src/npcdeals.js, src/npcshort.js; Ansicht c.desk bzw. d.desk im Firmenporträt).
// Die Konferenz ist reiner Text: der Vorstand antwortet nur mit Spielfakten, der Ton verrät höchstens die Lage, Kurse
// bewegt sie nicht. Aktionäre können vorab eine Frage einreichen (Thema oder freier, geprüfter Text). Die Geschäfte des
// Vorstands und die Studien stehen als Tabelle bzw. Liste mit Trefferquote der Häuser. Keine Anlageberatung.
import { S, changed } from './state.js';
import { request, on } from './net.js';
import { toast, gl } from './ui.js';
import { esc, num, int, eur } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { pplPic } from './art/pplui.js';   // Porträts in der Abschrift (nur erfundene Figuren, keine Spieler)

const KI_TITLE = 'Von einem Sprachmodell formuliert – alle Fakten und Zahlen stammen aus dem Spiel';
const kiMark = (by) => (by === 'ki' ? ` <abbr class="pr-ki" title="${KI_TITLE}">KI</abbr>` : '');
const cache = new Map();   // Konferenz-ID → Abschrift
const open = new Set();    // aufgeklappte Abschriften unter Meldungen
const busy = new Set();
const pc = (x, d = 0) => (Number.isFinite(x) ? `${num(x * 100, d)} %` : '–');

// ================================================================ Telefonkonferenz
/** Abschrift einer Konferenz; h = Überschriftenebene */
export function callDocHtml(c, { h = 'h4' } = {}) {
  if (!c) return '';
  return `<article class="nc-doc" data-k="nc-${esc(c.id)}">
    <${h} class="nc-title">${esc(c.title)}${kiMark(c.by)}</${h}>
    <p class="nc-line small muted">${esc(dayLbl(c.day))} · Vorstand: ${esc(c.ceo ?? '–')}${c.askedBy ? ` · mit einer Frage von ${esc(c.askedBy)}` : ''}</p>
    <dl class="nc-parts">${(c.parts ?? []).map((p) => `<div class="nc-${p.role === 'q' ? 'q' : p.role === 'a' ? 'a' : 'x'}${p.player ? ' nc-pl' : ''}">
      <dt>${!p.player && p.who ? pplPic(String(p.who).split(' (')[0], { size: 28, role: p.role === 'q' ? 'finanzen' : 'ceo', mood: p.role === 'q' ? 'serious' : 'neutral', cls: 'ppl-inl' }) : ''}${esc(p.who ?? '')}${p.role === 'q' && p.topicLabel ? ` <small class="muted">· ${esc(p.topicLabel)}</small>` : ''}${p.player ? ' <span class="badge-s">Frage eines Aktionärs</span>' : ''}${p.role === 'a' && p.tone ? ` <small class="muted nc-tone">Ton: ${esc(p.tone)}</small>` : ''}</dt>
      <dd>${esc(p.text ?? '')}</dd></div>`).join('')}</dl>
    <p class="small muted nc-foot">Abschrift der Telefonkonferenz. Die Antworten stützen sich nur auf veröffentlichte Zahlen; der Ton ist eine Einschätzung der Redaktion. Die Konferenz bewegt keine Kurse.</p>
  </article>`;
}

/** Knopf (und aufgeklappte Abschrift) unter der Zahlenmeldung */
export function callNewsBtn(n) {
  if (!n?.call) return '';
  const isOpen = open.has(n.call);
  const btn = `<button type="button" class="link-btn nc-nbtn" data-act="npcCall" data-id="${esc(n.call)}" aria-expanded="${isOpen ? 'true' : 'false'}">${icon('doc', { size: 13 })}${isOpen ? 'Telefonkonferenz zuklappen' : 'Telefonkonferenz lesen'}</button>`;
  if (!isOpen) return btn;
  const c = cache.get(n.call);
  return `${btn}<div class="nc-inline">${c ? callDocHtml(c) : '<p class="muted small">Lade …</p>'}</div>`;
}

function askHtml(sym, a) {
  if (!a) return '';
  if (!a.can) return `<p class="small muted nc-ask">${icon('info', { size: 13 })} Fragen zur nächsten Konferenz: ${esc(a.why ?? 'nicht möglich')}.</p>`;
  const next = Number.isFinite(a.nextDay) ? ` (Zahlen ${esc(dayLbl(a.nextDay))})` : '';
  const mine = a.mine ? `<p class="small">Deine Frage${next}: <b>${esc(a.mine.text || a.mine.topicLabel || '')}</b> <button type="button" class="link-btn" data-act="npcCallUnask" data-sym="${esc(sym)}">zurückziehen</button></p>` : '';
  return `<form class="nc-ask" data-sym="${esc(sym)}" data-act="npcCallAskForm">
    ${mine}
    <p class="small muted">Als Aktionär kannst du vor den nächsten Zahlen${next} eine Frage einreichen${a.minPct > 0 ? ` (ab ${num(a.minPct, 1)} % der Aktien)` : ''}. Je Konferenz wird eine Aktionärsfrage gestellt${a.waiting ? `, bisher ${int(a.waiting)} eingereicht` : ''}.</p>
    <label class="small">Thema <select name="topic"><option value="">eigene Frage</option>${a.topics.map((t) => `<option value="${esc(t.k)}">${esc(t.label)}</option>`).join('')}</select></label>
    <label class="small block">Eigene Frage <input name="text" type="text" maxlength="${int(a.max ?? 200)}" placeholder="Zum Beispiel: Wann sinkt die Verschuldung?" autocomplete="off"></label>
    <button type="submit" class="btn small">${a.mine ? 'Frage ersetzen' : 'Frage einreichen'}</button>
    <small class="block muted">Ohne Namen von Personen, echte Firmen und Links; der Vorstand antwortet nur mit veröffentlichten Zahlen.</small>
  </form>`;
}

function callsHtml(sym, c, { portrait = false } = {}) {
  if (!c || (!c.list?.length && !c.ask)) return '';
  const list = c.list?.length
    ? `<ul class="nc-list">${c.list.map((x, i) => { cache.set(x.id, x); return `<li><details${i === 0 && portrait ? ' open' : ''}><summary><time>${esc(dayLbl(x.day))}</time> Zahlen ${esc(x.quarter ?? '')}${kiMark(x.by)}</summary>${callDocHtml(x, { h: portrait ? 'h3' : 'h4' })}</details></li>`; }).join('')}</ul>`
    : '<p class="small muted">Noch keine Telefonkonferenz – sie folgt auf die nächsten Quartalszahlen.</p>';
  return `<div class="nc-calls">${portrait ? '' : `<h3 class="h4">${gl('Telefonkonferenz')} zu den Zahlen</h3>`}${list}${portrait ? '' : askHtml(sym, c.ask)}</div>`;
}

// ================================================================ Directors' Dealings
function dealsHtml(d, { portrait = false } = {}) {
  if (!d || (!d.on && !d.rows?.length)) return '';
  const blk = d.on ? `<p class="small muted">${gl('Handelssperre vor den Zahlen')}: ${int(d.blackoutDays)} Handelstage vor jedem Bericht${d.inBlackout ? ' – <b>derzeit gesperrt</b>' : Number.isFinite(d.blackoutFrom) ? ` (nächste ab ${esc(dayLbl(d.blackoutFrom))})` : ''}. Vorstand und Aufsicht: ${(d.board ?? []).map((b) => `${esc(b.name)} <small>(${esc(b.role)})</small>`).join(', ')}.</p>` : '';
  const rows = d.rows?.length
    ? `<table class="mini-t dd-t"><thead><tr><th>Tag</th><th>Person</th><th>Geschäft</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">Wert</th></tr></thead><tbody>${d.rows.map((r) => `<tr>
      <td>${esc(dayLbl(r.day))}</td><td>${esc(r.who)} <small class="muted">${esc(r.role)}</small></td>
      <td class="${r.side === 'buy' ? 'up' : 'down'}">${r.side === 'buy' ? 'Kauf' : 'Verkauf'}${r.cluster ? ' <span class="badge-s" title="Mehrere Personen aus Vorstand und Aufsicht handeln kurz nacheinander in dieselbe Richtung">Häufung</span>' : ''}${r.reason ? ` <small class="muted">${esc(r.reason)}</small>` : ''}</td>
      <td class="num">${int(r.qty)}</td><td class="num">${eur(r.price)}</td><td class="num">${eur(r.value, 0)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="small muted">Noch keine meldepflichtigen Geschäfte.</p>';
  return `<div class="dd-box">${portrait ? '' : `<h3 class="h4">${gl("Directors' Dealings")}</h3>`}${blk}${rows}
    <p class="small muted">Pflichtmeldungen über Käufe und Verkäufe eigener Aktien durch Vorstand und Aufsichtsrat. Käufe sind ein schwaches Signal, Häufungen ein etwas stärkeres; Verkäufe haben oft private Gründe. Keine Anlageberatung.</p></div>`;
}

// ================================================================ Leerverkäufer-Studien
const SR_STATUS = { offen: ['offen', ''], bestaetigt: ['bestätigt', 'down'], widerlegt: ['widerlegt', 'up'], eingestellt: ['eingestellt', 'muted'] };
const rate = (r) => (r?.n ? `${int(r.hits)} von ${int(r.n)} bestätigt (${pc(r.rate)})` : 'noch keine aufgelöste Studie');

function shortsHtml(list, houses, { portrait = false } = {}) {
  if (!list?.length) return '';
  const items = list.map((r) => {
    const [st, cls] = SR_STATUS[r.status] ?? [r.status, ''];
    return `<li class="sr-item"><p><b>${esc(r.house)}</b> · ${esc(dayLbl(r.day))} · ${esc(r.kindLabel)} <span class="badge-s ${cls}">${esc(st)}</span>${r.ceoOut ? ' <small class="muted">(Vorstand ausgetauscht)</small>' : ''}${kiMark(r.by)}</p>
      <p class="small">${esc(r.summary)}</p>
      ${r.points?.length ? `<ul class="plain small">${r.points.map((p) => `<li><span class="muted">${esc(p.label)}:</span> ${esc(p.text)}</li>`).join('')}</ul>` : ''}
      <p class="small muted">Kursabschlag bei Veröffentlichung etwa ${num(r.dropPct, 1)} % · Bilanz des Hauses: ${esc(rate(r.record))}</p></li>`;
  }).join('');
  const hs = (houses ?? []).filter((h) => h.n).map((h) => `${esc(h.house)} ${int(h.hits)}/${int(h.n)}`).join(' · ');
  return `<div class="sr-box">${portrait ? '' : `<h3 class="h4">${gl('Leerverkäufer-Studie', 'Leerverkäufer-Studien')}</h3>`}<ul class="plain sr-list">${items}</ul>
    ${hs ? `<p class="small muted">Trefferquote der Häuser (bestätigt/aufgelöst): ${hs}</p>` : ''}
    <p class="small muted">Studien erfundener Leerverkäufer-Häuser. Ob ein Vorwurf zutrifft, zeigen erst die nächsten ein bis zwei Quartalsberichte. Keine Anlageberatung.</p></div>`;
}

/** Aktienseite (Reiter „Unternehmen“): Konferenz mit Frageformular, Geschäfte des Vorstands, Studien */
export function deskHtml(desk) {
  if (!desk) return '';
  const sym = S.company?.symbol ?? '';
  return `<div class="npc-desk">${callsHtml(sym, desk.calls)}${dealsHtml(desk.deals)}${shortsHtml(desk.shorts, desk.houses)}</div>`;
}

/** Firmenporträt: drei Abschnitte (sec = Abschnittsbauer des Porträts) */
export function deskSecHtml(d, sec) {
  const x = d?.desk;
  if (!x) return '';
  const c = callsHtml(d.symbol, x.calls, { portrait: true }), dd = dealsHtml(x.deals, { portrait: true }), sr = shortsHtml(x.shorts, x.houses, { portrait: true });
  return `${c ? sec('call', 'Telefonkonferenz zu den Zahlen', c) : ''}${dd ? sec('dealings', "Directors' Dealings", dd) : ''}${sr ? sec('short', 'Leerverkäufer-Studien', sr) : ''}`;
}

// ================================================================ Aktionen
async function toggle(id) {
  if (open.has(id)) { open.delete(id); changed('news'); return; }
  open.add(id);
  changed('news');
  if (cache.has(id) || busy.has(id)) return;
  busy.add(id);
  try { const c = (await request('npcCall', { id }, { feedback: false })).call; if (c) cache.set(id, c); else open.delete(id); }
  catch { open.delete(id); }
  finally { busy.delete(id); changed('news'); }
}

async function sendAsk(sym, body) {
  try {
    const r = await request('npcCallAsk', { symbol: sym, ...body });
    if (S.company?.symbol === sym && S.company.desk) S.company.desk.calls = r.calls;
    toast(body.op === 'withdraw' ? 'Frage zurückgezogen.' : 'Frage eingereicht – sie wird in der nächsten Telefonkonferenz gestellt, wenn sie ausgewählt wird.', 'ok');
    changed('npcDesk');
  } catch (err) { toast(err.message, 'err'); }
}

export function initNpcDesk() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="npcCall"]');
    if (a) { e.preventDefault(); toggle(a.dataset.id); return; }
    const u = e.target.closest('[data-act="npcCallUnask"]');
    if (u) { e.preventDefault(); sendAsk(u.dataset.sym, { op: 'withdraw' }); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest?.('form[data-act="npcCallAskForm"]');
    if (!f) return;
    e.preventDefault();
    const topic = f.elements.topic?.value || '', text = (f.elements.text?.value || '').trim();
    if (!topic && !text) { toast('Bitte ein Thema wählen oder eine Frage schreiben.', 'err'); return; }
    sendAsk(f.dataset.sym, text ? { text } : { topic });
  });
  // Verweis an einer schon verteilten Zahlenmeldung nachgereicht
  on('newsCall', (m) => {
    let hit = false;
    for (const list of [S.news, S.company?.news]) for (const n of list ?? []) if (n.id === m.id) { n.call = m.call; hit = true; }
    if (hit) changed('news');
  });
  // Sprachmodell hat die Antworten nachgereicht
  on('npcCallText', (m) => {
    if (!m.call) return;
    cache.set(m.id, m.call);
    const L = S.company?.desk?.calls?.list;
    const i = L?.findIndex((x) => x.id === m.id) ?? -1;
    if (i >= 0) { L[i] = m.call; changed('npcDesk'); }
    if (open.has(m.id)) changed('news');
  });
}
