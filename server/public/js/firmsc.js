// Meine Firma, Lieferkette (docs/LIEFERKETTE.md): Stufe 0 – je Produkt Absatz, Preis und Stückkosten,
// Deckungsbeitrag, Preisklasse, Qualität (mit Anspruch der Klasse), Lagerart, Stückliste und Nachfolger; Auswahl der
// Preisklasse vor der Markteinführung und „als Nachfolger von …“ beim Projektstart; Entscheidungen der Lieferkette.
// Die Regeln stehen auf dem Server (scrules.js, firmsc.js); hier nur Darstellung.
import { esc, int, num, plural } from './util.js';
import { icon } from './icons.js';
import { mio } from './firmfmt.js';

const STORE_ICON = { normal: 'archive', verderblich: 'hourglass', sperrig: 'cart', digital: 'chip' };
const VIA_TXT = { energie: 'über Energie abgerechnet', makro: 'über die Konjunktur abgerechnet (Agrarpreise)' };
/** Stückpreis: kleine Beträge mit Cent, große in Tsd. bzw. Mio. € */
const eur = (x) => (!Number.isFinite(x) ? '–' : x >= 50_000 ? mio(x) : `${num(x, x < 100 ? 2 : 0)} €`);
/** Absatz: ganze Stück, kleine Zahlen mit einer Nachkommastelle */
const qty = (v) => (!Number.isFinite(v) ? '–' : v >= 100 ? int(v) : num(v, v >= 10 ? 0 : 1));
function trend(v, prev) {
  if (!Number.isFinite(prev) || !(prev > 0) || !Number.isFinite(v)) return '';
  const d = v / prev - 1;
  if (Math.abs(d) < 0.005) return ' <span class="muted" title="wie im Vorquartal">→</span>';
  return ` <span class="${d > 0 ? 'up' : 'down'}" title="gegenüber dem Vorquartal">${d > 0 ? '↑' : '↓'} ${num(Math.abs(d) * 100, 0)} %</span>`;
}

/** Kennzeichen hinter dem Produktnamen: Preisklasse und Lagerart */

// Ganze Prozente, die zusammen genau 100 ergeben (groesster Rest).
function roundTo100(vals) {
  const sum = vals.reduce((a, v) => a + v, 0);
  if (!(sum > 0)) return vals.map(() => 0);
  const raw = vals.map((v) => (v / sum) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, v) => a + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]]++;
  return out;
}

export function prodBadgesHtml(x) {
  if (!x.cls) return '';
  return ` <span class="sc-cls c-${esc(x.cls)}" title="${esc(`Preisklasse: ${x.clsShort ?? ''}`)}">${esc(x.clsLabel)}</span>
    <span class="sc-store s-${esc(x.store)}" title="${esc(`Lagerart ${x.storeLabel}${x.storeNote ? ` – ${x.storeNote}` : ''}`)}">${icon(STORE_ICON[x.store] ?? 'archive', { size: 12 })}${esc(x.storeLabel)}</span>`;
}

/** Stückrechnung, Qualität, Stückliste und Nachfolger eines Produkts (Reiter „Produkte“) */
export function prodScHtml(x) {
  if (!x.cls || !x.unit) return '';
  const unitTxt = (v) => `${qty(v)} ${esc(Math.round(v) === 1 ? x.unit : x.units)}`;
  const qPct = Math.max(0, Math.min(100, x.q ?? 0));
  const qCls = x.qOld ? '' : x.q >= x.claim ? 'ok' : 'low';
  const pcts = roundTo100((x.bill ?? []).map((b) => b.share * 100));
  const bill = (x.bill ?? []).map((b, i) => `<li><span>${esc(b.label)}</span><b>${int(pcts[i])} %</b>${b.via ? `<small class="muted">${esc(VIA_TXT[b.via] ?? '')}</small>` : ''}</li>`).join('');
  return `<div class="sc-unit" role="group" aria-label="Stückrechnung ${esc(x.name)}">
      <div><small>Absatz je Quartal</small><b>${unitTxt(x.V)}</b><span>${trend(x.V, x.Vprev) || `<span class="muted">in der Reife ${unitTxt(x.Vpk)}</span>`}</span></div>
      <div><small>Preis / Stückkosten</small><b>${eur(x.P)} / ${eur(x.k)}</b><span class="muted">Marge ${num((x.m ?? 0) * 100, 0)} %, Material ${num((x.mat ?? 0) * 100, 0)} % der Kosten</span></div>
      <div><small>Deckungsbeitrag</small><b>${mio(x.DB)}</b><span class="muted">je Quartal</span></div>
    </div>
    <div class="sc-q${qCls ? ` ${qCls}` : ''}"><small>Qualität <b>${int(x.q)}</b>${x.qOld ? ' (eingeführt vor der Stückrechnung, zählt nicht)' : ` · Anspruch der Klasse ${int(x.claim)}`}</small>
      <span class="sc-qbar" role="img" aria-label="Qualität ${int(x.q)} von 100, Anspruch ${int(x.claim)}"><i style="width:${qPct}%"></i><em style="left:${Math.max(0, Math.min(100, x.claim))}%"></em></span></div>
    ${x.unitShown ? '<p class="small muted">Seit dem Aufstieg zum Konzern in der großen Einheit angezeigt – gerechnet wird weiter wie bei der Einführung.</p>' : ''}
    ${x.predName || x.succName ? `<p class="small">${x.predName ? `Nachfolger von <b>${esc(x.predName)}</b>${x.carry > 0 ? ` – übernimmt noch ${num(x.carry * 100, 1)} % Gewinnniveau an Kundschaft` : ''}` : ''}${x.succName ? `Abgelöst durch <b>${esc(x.succName)}</b>` : ''}</p>` : ''}
    <details class="sc-bill"><summary class="small">Stückliste (${int((x.bill ?? []).length)} Vorprodukte)</summary><ul>${bill}</ul></details>`;
}

/** Auswahl der Preisklasse für einen Relaunch (nur Gründer, Reife oder Rückgang) */
export function relaunchClsHtml(x) {
  if (!x.cls) return '';
  const opts = [['', `Preisklasse ${x.clsLabel} behalten`], ['guenstig', 'auf günstig umstellen'], ['mittel', 'auf mittel umstellen'], ['hochwertig', 'auf hochwertig umstellen']].filter(([id]) => id !== x.cls);
  return `<label class="sr" for="fdCls-${esc(x.id)}">Preisklasse beim Relaunch</label><select class="sc-relcls" id="fdCls-${esc(x.id)}"${x.canCare ? '' : ' disabled'}>${opts.map(([id, l]) => `<option value="${esc(id)}">${esc(l)}</option>`).join('')}</select>`;
}

/** Erklärung unter der Produktliste */
export function prodScHelp() {
  return '<p class="small">Jedes Produkt bringt <b>Absatz × (Preis − Stückkosten)</b> – den <b>Deckungsbeitrag</b>. Die <b>Preisklasse</b> (günstig, mittel, hochwertig) verteilt ihn anders auf Menge und Marge: Der erwartete Gewinn ist gleich, das Risiko nicht. Die <b>Qualität</b> entsteht in der Projektführung (Befunde, gründlich oder zügig, Budget, Technikvorstand) und wirkt auf die Zufriedenheit der Großkunden; liegt sie unter dem Anspruch der Klasse, sinkt die Zufriedenheit. Die <b>Stückliste</b> zeigt, aus welchen Vorprodukten das Produkt besteht.</p>';
}

/** Preisklasse vor der Markteinführung (Stufenentscheidung, firmrisk.pickHtml): drei Knöpfe, Vorgabe vorausgewählt */
export function clsPickHtml(x, k, dis = '') {
  const c = k?.cls;
  if (!c) return '';
  return `<fieldset class="sc-clspick" data-proj="${esc(x.id)}"><legend class="small">Preisklasse des neuen Produkts</legend>
    ${c.options.map((o) => `<label class="sc-clsopt"><input type="radio" name="fpCls-${esc(x.id)}" value="${esc(o.id)}"${o.id === c.cur ? ' checked' : ''}${dis}><span><b>${esc(o.label)}</b>${o.id === c.def ? ' <small class="muted">(Vorgabe)</small>' : ''}<small>${esc(o.short)}</small></span></label>`).join('')}
    <small class="muted">Gilt mit der Wahl unten. Der erwartete Gewinn ist in allen Klassen gleich; später nur noch mit einem Relaunch änderbar.</small></fieldset>`;
}
/** gewählte Preisklasse aus der Stufenentscheidung (Klick auf eine Möglichkeit) */
export function pickedCls(btn) {
  const fs = btn?.closest?.('.fp-pick')?.querySelector?.('.sc-clspick');
  return fs?.querySelector?.('input[type=radio]:checked')?.value ?? null;
}

/** Projektstart: „als Nachfolger von …“ (nur wenn ein Produkt infrage kommt) */
export function succSelectHtml(f) {
  const c = f.depth?.succCands ?? [];
  if (!c.length) return '';
  return `<div class="field"><label for="fpSucc">Als Nachfolger von</label><select id="fpSucc"><option value="">– neues eigenständiges Produkt –</option>${c.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.phase)})</option>`).join('')}</select>
    <small class="muted">Bei der Markteinführung fällt der Vorgänger sofort auf seinen Rest und wird abgelöst; der Nachfolger übernimmt die Hälfte seines restlichen Absatzes (läuft in vier Quartalen aus).</small></div>`;
}

/** offene Entscheidungen der Lieferkette (ab Stufe 1 gefüllt) und Protokoll */
export function scDecHtml(f) {
  const sc = f.depth?.sc;
  if (!sc || (!sc.dec.length && !sc.log.length)) return '';
  const dis = f.isFounder ? '' : ' disabled';
  const dec = sc.dec.map((d) => `<li class="sc-dec"><b>${esc(d.title)}</b> <span class="muted small">${esc(d.areaLabel)} · ${d.left <= 0 ? 'Frist heute' : `noch ${int(d.left)} ${plural(d.left, 'Handelstag', 'Handelstage')}`}</span>
      ${d.text ? `<p class="small">${esc(d.text)}</p>` : ''}
      <div class="firm-opts">${d.opts.map((o) => `<button type="button" class="firm-opt${o.id === d.rec ? ' rec' : ''}" data-act="firmScDecide" data-id="${esc(d.id)}" data-opt="${esc(o.id)}" data-label="${esc(o.label)}"${dis}><b>${esc(o.label)}</b>${o.short ? `<span>${esc(o.short)}</span>` : ''}${o.id === d.rec ? '<small>Empfehlung – gilt nach Ablauf der Frist</small>' : ''}</button>`).join('')}</div></li>`).join('');
  const log = sc.log.length ? `<details><summary class="small">Protokoll der Lieferkette (${int(sc.log.length)})</summary><ul class="small firm-dec">${sc.log.map((l) => `<li>Tag ${int(l.day)}: ${esc(l.text)}</li>`).join('')}</ul></details>` : '';
  return `${dec ? `<h3 class="h4">Entscheidungen der Lieferkette</h3><ul class="sc-decs">${dec}</ul>` : ''}${log}`;
}
