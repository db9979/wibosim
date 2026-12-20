// Meine Firma, Lieferkette (docs/LIEFERKETTE.md): Stufe 0 – je Produkt Absatz, Preis und Stückkosten,
// Deckungsbeitrag, Preisklasse, Qualität (mit Anspruch der Klasse), Lagerart, Stückliste und Nachfolger; Auswahl der
// Preisklasse vor der Markteinführung und „als Nachfolger von …“ beim Projektstart; Entscheidungen der Lieferkette.
// Die Regeln stehen auf dem Server (scrules.js, firmsc.js); hier nur Darstellung.
import { esc, int, num, plural } from './util.js';
import { icon } from './icons.js';
import { mio, ofRev, kEur } from './firmfmt.js';
import { areaDis, areaNote } from './firmroles.js';   // Stufe 4: Zuständigkeiten im Gründerteam

const STORE_ICON = { normal: 'archive', verderblich: 'hourglass', sperrig: 'cart', digital: 'chip' };
const VIA_TXT = { energie: 'über Energie abgerechnet', makro: 'über die Konjunktur abgerechnet (Agrarpreise)' };
/** Stückpreis: kleine Beträge mit Cent, große in Tsd. bzw. Mio. € */
const eur = (x) => (!Number.isFinite(x) ? '–' : x >= 50_000 ? mio(x) : `${num(x, x < 100 ? 2 : 0)} €`);
/** Absatz: ganze Stück, kleine Zahlen mit einer Nachkommastelle */
/** Absatz in ganzen Stück (unter einem Stück: „unter 1“) */
const qty = (v) => (!Number.isFinite(v) ? '–' : v > 0 && v < 0.5 ? 'unter 1' : int(Math.round(v)));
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
    ${x.predName || x.succName ? `<p class="small">${x.predName ? `Nachfolger von <b>${esc(x.predName)}</b>${x.carry > 0 ? ` – übernimmt noch Kundschaft für ${kEur(x.carry, { sign: false })}` : ''}` : ''}${x.succName ? `Abgelöst durch <b>${esc(x.succName)}</b>` : ''}</p>` : ''}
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

/** Hinweis auf den Reiter Einkauf (Entscheidungen des Einkaufs stehen nur dort) */
function buyHint(n) {
  return `<p class="small sc-buyhint">${icon('alarm', { size: 14 })} ${int(n)} ${plural(n, 'Entscheidung', 'Entscheidungen')} im Einkauf offen – <button type="button" class="link-btn" data-act="firmTab" data-tab="geschaeft/einkauf">zum Reiter Einkauf</button></p>`;
}
/** offene Entscheidungen der Lieferkette außerhalb des Einkaufs und Protokoll (Reiter Produkte); Einkauf nur als Hinweis */
export function scDecHtml(f) {
  const sc = f.depth?.sc;
  if (!sc) return '';
  const buyN = (sc.dec ?? []).filter((d) => d.area === 'einkauf').length;
  const logN = (sc.dec ?? []).filter((d) => d.area === 'logistik').length;   // Stufe 2: Reiter Lager & Logistik
  const salN = (sc.dec ?? []).filter((d) => d.area === 'vertrieb').length;   // Stufe 3: Reiter Vertrieb
  const own = (sc.dec ?? []).filter((d) => d.area !== 'einkauf' && d.area !== 'logistik' && d.area !== 'vertrieb');
  const logs = (sc.log ?? []).filter((l) => l.area !== 'einkauf' && l.area !== 'logistik' && l.area !== 'vertrieb').slice(0, 10);
  if (!own.length && !logs.length && !buyN && !logN && !salN) return '';
  const dis = f.isFounder ? '' : ' disabled';
  const dec = own.map((d) => `<li class="sc-dec"><b>${esc(d.title)}</b> <span class="muted small">${esc(d.areaLabel)} · ${d.left <= 0 ? 'Frist heute' : `noch ${int(d.left)} ${plural(d.left, 'Handelstag', 'Handelstage')}`}</span>
      ${d.text ? `<p class="small">${esc(d.text)}</p>` : ''}
      <div class="firm-opts">${d.opts.map((o) => `<button type="button" class="firm-opt${o.id === d.rec ? ' rec' : ''}" data-act="firmScDecide" data-id="${esc(d.id)}" data-opt="${esc(o.id)}" data-label="${esc(o.label)}"${dis}><b>${esc(o.label)}</b>${o.short ? `<span>${esc(o.short)}</span>` : ''}${o.id === d.rec ? '<small>Empfehlung – gilt nach Ablauf der Frist</small>' : ''}</button>`).join('')}</div></li>`).join('');
  const logHint = logN ? `<p class="small sc-buyhint">${icon('alarm', { size: 14 })} ${int(logN)} ${plural(logN, 'Entscheidung', 'Entscheidungen')} in der Logistik offen – <button type="button" class="link-btn" data-act="firmTab" data-tab="geschaeft/logistik">zum Reiter Lager &amp; Logistik</button></p>` : '';
  const salHint = salN ? `<p class="small sc-buyhint">${icon('alarm', { size: 14 })} ${int(salN)} ${plural(salN, 'Anfrage', 'Anfragen')} im Vertrieb offen – <button type="button" class="link-btn" data-act="firmTab" data-tab="geschaeft/vertrieb">zum Reiter Vertrieb</button></p>` : '';
  return `${dec ? `<h3 class="h4">Entscheidungen der Lieferkette</h3><ul class="sc-decs">${dec}</ul>` : ''}${buyN ? buyHint(buyN) : ''}${logHint}${salHint}${logHtml(logs, 'Protokoll der Lieferkette')}`;
}
function logHtml(list, title) {
  return list.length ? `<details><summary class="small">${esc(title)} (${int(list.length)})</summary><ul class="small firm-dec">${list.map((l) => `<li>Tag ${int(l.day)}: ${esc(l.text)}</li>`).join('')}</ul></details>` : '';
}

// ================================================================ Stufe 1: Einkauf (Reiter „Geschäft → Einkauf“)
const AMP = { gruen: ['ok', 'Versorgung gesichert'], gelb: ['warn', 'Störung, gedeckt'], rot: ['bad', 'Produktion gedrosselt'] };
const POSTEN = { preis: 'Preise', ausfall: 'Ausfälle', nacharbeit: 'Nacharbeit', lager: 'Lager', gebuehr: 'Rahmenverträge (Plan)' };
const pctX = (x, d = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${num(Math.abs(x) * 100, d)} %` : '–');
/** kleine Indexkurve (letzte 60 Tage), 0 = üblicher Preis als Strich */
function spark(vals, label) {
  const v = (vals ?? []).filter(Number.isFinite);
  const w = 96, h = 26;
  if (v.length < 2) return `<svg class="sc-spark empty" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M2 ${h / 2}H${w - 2}"/></svg>`;
  const lo = Math.min(0, ...v), hi = Math.max(0, ...v), span = hi - lo || 1;
  const y = (x) => 2 + (1 - (x - lo) / span) * (h - 4);
  const d = v.map((x, i) => `${i ? 'L' : 'M'}${(2 + (i / (v.length - 1)) * (w - 4)).toFixed(1)} ${y(x).toFixed(1)}`).join('');
  return `<svg class="sc-spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><path class="sc-spark-0" d="M2 ${y(0).toFixed(1)}H${w - 2}"/><path class="sc-spark-l" d="${d}"/></svg>`;
}
/** Kopf: Ampel, Abweichung des Quartals gegenüber Plan, Autopilot */
function buyHeadHtml(f, b, sc) {
  const [cls, short] = AMP[b.amp] ?? AMP.gruen;
  const dev = b.dev;
  const top = (dev?.posten ?? []).filter((p) => p.k !== 'gebuehr' && Math.abs(p.ab) >= 1).sort((a, c) => Math.abs(c.ab) - Math.abs(a.ab)).slice(0, 2);
  // Beträge mit Bezug: Anteil am Quartalsgewinn (bei kleinen Firmen sagen Tsd. € allein wenig)
  const devTxt = dev ? `${Math.abs(dev.ab) < 1 ? '<b>genau im Plan</b>' : dev.ab < 0 ? `<b class="down">${mio(-dev.ab)} über Plan</b>` : `<b class="up">${mio(dev.ab)} unter Plan</b>`}${ofRev(dev.ab, b.rev)}${top.length ? ` <span class="muted">(davon ${top.map((p) => `${POSTEN[p.k] ?? p.k} ${p.ab <= 0 ? '+' : '−'}${mio(Math.abs(p.ab))}`).join(', ')})</span>` : ''}` : '<span class="muted">noch keine Zahlen in diesem Quartal</span>';
  const mode = sc.auto?.einkauf ?? 'vorschlag';
  const dis = areaDis(f, 'einkauf');
  return `<div class="sc-buyhead">
      <div class="sc-amp ${cls}" role="status"><i aria-hidden="true"></i><b>${esc(short)}</b><small>${esc(b.ampText)}</small></div>
      <p class="small">Kosten des Quartals bisher: ${devTxt}. Ausgleich in der Kasse mit dem nächsten Quartalsbericht.</p>
      <div class="sc-auto" role="group" aria-label="Autopilot Einkauf"><small class="muted">Autopilot</small>
        <button type="button" class="chip${mode === 'vorschlag' ? ' on' : ''}" data-act="firmScAutoSet" data-area="einkauf" data-mode="vorschlag" aria-pressed="${mode === 'vorschlag'}"${dis}>Vorschläge</button>
        <button type="button" class="chip${mode === 'ruhe' ? ' on' : ''}" data-act="firmScAutoSet" data-area="einkauf" data-mode="ruhe" aria-pressed="${mode === 'ruhe'}"${dis}>Ruhe</button></div>
    </div>`;
}
/** offene Entscheidungen des Einkaufs, Empfehlung vorausgewählt, Frist */
function buyDecHtml(f, sc) {
  const list = (sc.dec ?? []).filter((d) => d.area === 'einkauf');
  if (!list.length) return '';
  const dis = areaDis(f, 'einkauf');
  return `<ul class="sc-decs">${list.map((d) => {
    const rec = d.opts.find((o) => o.id === d.rec);
    return `<li class="sc-dec"><b>${esc(d.title)}</b> <span class="muted small">bis Handelstag ${int(d.due)} – sonst: ${esc(rec?.label ?? '–')}</span>
      ${d.text ? `<p class="small">${esc(d.text)}</p>` : ''}
      <div class="firm-opts">${d.opts.map((o) => `<button type="button" class="firm-opt${o.id === d.rec ? ' rec' : ''}" data-act="firmScDecide" data-id="${esc(d.id)}" data-opt="${esc(o.id)}" data-label="${esc(o.label)}"${dis}><b>${esc(o.label)}</b>${o.short ? `<span>${esc(o.short)}</span>` : ''}${o.id === d.rec ? '<small>Empfehlung</small>' : ''}</button>`).join('')}</div></li>`;
  }).join('')}</ul>`;
}
/** Karte je Vorprodukt: Index, Bedarf, Lieferanten, Bestand, Zweitlieferant */
function inputCardHtml(f, b, x) {
  const dis = areaDis(f, 'einkauf');
  const st = x.stock;
  const fill = st.tgt > 0 ? Math.max(0, Math.min(100, (st.days / st.tgt) * 100)) : 0;
  const idx = x.via ? `<small class="muted">${x.via === 'energie' ? 'Preis über Energie abgerechnet' : 'Preis über die Konjunktur abgerechnet'}</small>` : `<span class="sc-idx">${spark(x.hist, `Einkaufsindex ${x.label}, letzte 60 Handelstage`)}<b class="${x.x > 0.005 ? 'down' : x.x < -0.005 ? 'up' : ''}">${pctX(x.x)}</b><small class="muted">gegenüber üblich</small></span>`;
  const sups = x.sups.map((y) => `<li><span>${esc(y.name)}${y.out ? ' <span class="badge-s halt">gestört</span>' : ''}</span><b>${int(Math.round(y.share * 100))} %</b><small class="muted">${y.frame ? 'Rahmen' : 'Spot'}</small></li>`).join('');
  const stockBtns = st.max > 0 ? b.opts.stock.filter((d) => d <= st.max).map((d) => `<button type="button" class="chip${d === st.tgt ? ' on' : ''}" data-act="firmScSup" data-op="stock" data-in="${esc(x.id)}" data-days="${d}" aria-pressed="${d === st.tgt}"${dis}>${int(d)} T.</button>`).join('') : '';
  return `<li class="sc-in${x.avail < 0.999 ? ' bad' : ''}">
      <div class="sc-in-h"><b>${esc(x.label)}</b>${idx}</div>
      <p class="small muted">${x.use != null ? `Verbrauch ${mio(x.use)} je Quartal${ofRev(x.use, b.rev)} (Buchhaltung), davon ${mio(x.need)} zum Einkaufsindex` : `Bedarf ${mio(x.need)} je Quartal${ofRev(x.need, b.rev)}`}${Math.abs(x.x ?? 0) > 0.005 && !x.via ? ` · Preis ${x.x > 0 ? `<b class="down">${mio(x.need * x.x)} teurer</b>` : `<b class="up">${mio(-x.need * x.x)} günstiger</b>`} je Quartal als üblich` : ''}${x.mode ? ` · bei Lücken: ${esc(x.mode === 'spot' ? 'Spotmarkt' : x.mode === 'zweit' ? 'Zweitlieferant' : 'drosseln')}` : ''}${x.avail < 0.999 ? ` · <b class="down">heute ${int(Math.round(x.avail * 100))} % versorgt</b>` : ''}</p>
      <ul class="sc-supmini">${sups}</ul>
      ${st.max > 0 ? `<div class="sc-stock"><small>Sicherheitsbestand <b>${num(st.days, 1)}</b> von ${int(st.tgt)} Tagen${st.std ? ` <span class="muted">(üblich ${int(st.std)})</span>` : ''}</small>
        <span class="sc-stockbar" role="img" aria-label="Bestand ${num(st.days, 1)} von ${int(st.tgt)} Tagen"><i style="width:${fill.toFixed(0)}%"></i></span>
        <div class="sc-chips" role="group" aria-label="Sicherheitsbestand ${esc(x.label)}">${stockBtns}</div></div>` : '<p class="small muted">Nicht lagerbar – Ausfälle überbrücken Zweitlieferant und Spotmarkt.</p>'}
      <div class="sc-chips"><button type="button" class="chip${x.second ? ' on' : ''}" data-act="firmScSup" data-op="second" data-in="${esc(x.id)}" data-on="${x.second ? 'false' : 'true'}" data-cost="${esc(mio(b.opts.setup))}" aria-pressed="${x.second}"${dis}>Zweitlieferant ${x.second ? 'an' : 'aus'}</button></div>
    </li>`;
}
/** Auf-/Abschlag eines Lieferanten in € je Quartal: Bedarf je Vorprodukt × sein Anteil × Aufschlag (null ohne Bedarf) */
function supEur(b, y) {
  let v = 0, any = false;
  for (const z of y.ins ?? []) { const x = b.inputs.find((i) => i.id === z.in); if (x?.need > 0) { v += x.need * z.share * (y.sur ?? 0); any = true; } }
  return any ? v : null;
}
/** Karte je Lieferant: Region, Liefertreue, Qualität, Auf-/Abschlag, Vertrag, Warnhinweis, Wechsel */
function supCardHtml(f, b, y) {
  const dis = areaDis(f, 'einkauf');
  const con = y.con.kind === 'rahmen' ? `Rahmenvertrag${y.con.left != null ? `, noch ${int(Math.max(0, y.con.left))} ${plural(Math.max(0, y.con.left), 'Bericht', 'Berichte')}` : ''}` : 'Spot (Tagespreis)';
  const btns = y.con.kind === 'rahmen'
    ? `<button type="button" class="chip" data-act="firmScSup" data-op="contract" data-sup="${esc(y.id)}" data-kind="spot" data-name="${esc(y.name)}" data-exit="${esc(y.con.exit > 0 ? mio(y.con.exit) : '')}"${dis}>Auf Spot</button>`
    : `<button type="button" class="chip" data-act="firmScSup" data-op="contract" data-sup="${esc(y.id)}" data-kind="rahmen" data-q="2" data-name="${esc(y.name)}"${dis}>Rahmen 2 Q.</button><button type="button" class="chip" data-act="firmScSup" data-op="contract" data-sup="${esc(y.id)}" data-kind="rahmen" data-q="4" data-name="${esc(y.name)}"${dis}>Rahmen 4 Q.</button>`;
  const offers = (y.offers ?? []).map((o) => `<li><span><b>${esc(o.name)}</b><small class="muted">${esc(o.short)}</small></span><button type="button" class="chip" data-act="firmScSup" data-op="switch" data-sup="${esc(y.id)}" data-offer="${esc(o.id)}" data-name="${esc(o.name)}" data-cost="${esc(mio(b.opts.setup))}"${dis}>Wechseln</button></li>`).join('');
  return `<li class="sc-sup${y.out ? ' out' : ''}">
      <div class="sc-in-h"><b>${y.npc ? `<a href="#/aktie/${esc(y.npc)}" data-sym="${esc(y.npc)}">${esc(y.name)}</a> <small class="muted">${esc(y.npc)}</small>` : esc(y.name)}</b>${y.warn ? ' <span class="badge-s halt" title="öffentlicher Warnhinweis">in Schwierigkeiten</span>' : ''}${y.out ? ` <span class="badge-s halt">${esc(y.out.label)}${y.out.left != null ? `, noch ${int(Math.max(0, y.out.left))} T.` : ''}</span>` : ''}</div>
      <p class="small muted">${esc(y.regionLabel)} · liefert ${y.ins.map((z) => `${esc(z.label)} ${int(Math.round(z.share * 100))} %`).join(', ')}</p>
      <div class="sc-unit"><div><small>Liefertreue</small><b>${int(y.rel)}</b></div><div><small>Qualität</small><b>${int(y.qual)}</b></div><div><small>Preis</small><b>${supEur(b, y) != null ? `${supEur(b, y) >= 0 ? '+' : '−'}${mio(Math.abs(supEur(b, y)))}` : pctX(y.sur)}</b><span class="muted">${supEur(b, y) != null ? `je Quartal ggü. Index (${pctX(y.sur)})` : 'ggü. Index'}</span>${y.spec ? `<span class="up">Sonderkondition −${num(y.spec.d * 100, 0)} %</span>` : ''}</div></div>
      <p class="small">${esc(con)}</p>
      <div class="sc-chips">${btns}</div>
      ${offers ? `<details class="sc-offers"><summary class="small">Andere Angebote (${int((y.offers ?? []).length)})</summary><ul>${offers}</ul></details>` : ''}
    </li>`;
}
/** Vorräte in der Bilanz (Buchhaltung Stufe 4b): Einkauf als Zugang, Produktion als Verbrauch */
function invLedHtml(f) {
  const v = f.acc?.drivers?.b4?.inv;
  if (!v) return '';
  return `<div class="sc-unit"><div><small>Vorräte in der Bilanz</small><b>${mio(v.stock ?? 0)}</b><span class="muted">Ziel ${mio(v.T ?? 0)}${v.days != null ? `, Reichweite ${int(Math.round(v.days))} Tage` : ''}</span></div><div><small>Eingekauft im Quartal</small><b>${mio(v.in ?? 0)}</b></div><div><small>Verbraucht im Quartal</small><b>${mio(v.out ?? 0)}</b></div></div>`;
}
/** Reiter „Einkauf“ (Stufe 1) */
export function einkaufTabHtml(f) {
  const sc = f.depth?.sc;
  const b = sc?.buy;
  if (!b) return '<div class="card"><h2 class="card-h">Einkauf</h2><div class="body"><p class="small muted">Der Einkauf der Lieferkette ist derzeit nicht aktiv.</p></div></div>';
  const frames = b.sups.filter((y) => y.con.kind === 'rahmen').length;
  return `<div class="card sc-buy" id="firmScBuy"><h2 class="card-h">Einkauf <span class="muted small">${int(b.sups.length)} Lieferanten · ${int(frames)} im Rahmenvertrag</span></h2><div class="body">
      ${buyHeadHtml(f, b, sc)}
      ${buyDecHtml(f, sc)}
      ${invLedHtml(f)}
      <h3 class="h4">Vorprodukte</h3>
      <ul class="sc-ins">${b.inputs.map((x) => inputCardHtml(f, b, x)).join('')}</ul>
      <h3 class="h4">Lieferanten</h3>
      <ul class="sc-ins">${b.sups.map((y) => supCardHtml(f, b, y)).join('')}</ul>
      ${logHtml((sc.log ?? []).filter((l) => l.area === 'einkauf').slice(0, 10), 'Protokoll des Einkaufs')}
      ${areaNote(f, 'einkauf')}
      <details class="small"><summary>So wirkt der Einkauf</summary>
        <p>Preise der Vorprodukte schwanken um ihren üblichen Wert (Einkaufsindex). Was über dem Plan liegt, kostet Kasse, was darunter liegt, bringt Kasse – im Mittel gleicht sich das aus. Absicherung kostet etwa so viel, wie sie im Mittel erspart; sie lohnt sich, wenn ihr mehr wisst als der Durchschnitt.</p>
        <p><b>Rahmenvertrag:</b> fester Preis (der erwartete Durchschnittspreis der Laufzeit), Gebühr ${num(b.opts.frameFee * 100, 2)} % des gedeckten Einkaufs je Quartal Laufzeit (beim Abschluss bezahlt), Vorrang bei Engpässen, bessere Bonität. <b>Spot:</b> Tagespreis, keine Gebühr. <b>Zweitlieferant:</b> 30 % zu einem zweiten Lieferanten, etwas teurer, Einrichtung ${mio(b.opts.setup)} aus dem Quartalsbudget. <b>Sicherheitsbestand:</b> überbrückt Ausfälle und mildert die Krise „Lieferengpass“, kostet ${num(b.opts.holdRate * 100, 2)} % des Bestandswerts je Quartal (Lagerart ${esc(b.opts.storeLabel)}). Bei Lücken kauft der Autopilot am Spotmarkt zu (+${num(b.opts.spotPrem * 100, 0)} %), wenn das billiger ist als Produktion zu drosseln.</p></details>
    </div></div>`;
}
/** Kachel „Einkauf“ (Übersicht der Firma): Ampel und offene Punkte */
export function einkaufTileHtml(f) {
  const b = f.depth?.sc?.buy;
  if (!b) return '';
  const open = (f.depth.sc.dec ?? []).filter((d) => d.area === 'einkauf').length;
  const [, short] = AMP[b.amp] ?? AMP.gruen;
  return `<button type="button" class="firm-tile${b.amp === 'rot' || open ? ' alert' : ''}" data-act="firmTab" data-tab="geschaeft/einkauf"><small>Lieferkette</small><b>${esc(short)}</b><span>${open ? `${int(open)} ${plural(open, 'Entscheidung', 'Entscheidungen')} offen` : `${int(b.sups.length)} Lieferanten · Einkauf`}</span></button>`;
}
