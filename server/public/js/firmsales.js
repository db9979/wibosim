// Meine Firma, Lieferkette Stufe 3 (docs/LIEFERKETTE.md Abschnitt 6): Reiter „Geschäft → Vertrieb“ mit Trichter des
// Quartals (Anfragen, Angebote, Abschlüsse), Abweichung gegenüber Plan, Autopilot, offenen Anfragen samt Angeboten und
// Gegenangeboten (Kundenbrief), Vertriebswegen und Forderungen (offen, Bonität, Absicherung). Die Regeln stehen auf dem
// Server (firmsales.js, salesrules.js).
import { esc, int, num, plural } from './util.js';
import { mio, sMio, ofRev } from './firmfmt.js';
import { areaDis, areaNote } from './firmroles.js';   // Stufe 4: Zuständigkeiten im Gründerteam

const POSTEN = { menge: 'Menge', rabatt: 'Rabatte', forderungen: 'Zahlungsziele und Ausfälle', ausfall: 'Ausfälle im Stammgeschäft' };
const LV = ['aus', 'wenig', 'mittel', 'viel'];
const STAGE = { anfrage: 'Anfrage', angebot: 'Angebot', verhandlung: 'Gegenangebot' };
const OUT = { abschluss: 'Abschluss', verloren: 'kein Abschluss', abgelehnt: 'abgelehnt' };
const pctP = (v, d = 0) => (Number.isFinite(v) ? `${num(v * 100, d)} %` : '–');
const decOf = (sc) => (sc?.dec ?? []).filter((d) => d.area === 'vertrieb');

/** Kopf: Trichter des Quartals, Abweichung gegenüber Plan, Autopilot */
function headHtml(f, sl, sc) {
  const fu = sl.funnel;
  const dev = sl.dev;
  const top = (dev?.posten ?? []).filter((p) => Math.abs(p.ab) >= 1).sort((a, c) => Math.abs(c.ab) - Math.abs(a.ab)).slice(0, 2);
  const devTxt = dev ? `${Math.abs(dev.ab) < 1 ? '<b>genau im Plan</b>' : dev.ab > 0 ? `<b class="up">${mio(dev.ab)} über Plan</b>` : `<b class="down">${mio(-dev.ab)} unter Plan</b>`}${ofRev(dev.ab, sl.rev)}${top.length ? ` <span class="muted">(davon ${top.map((p) => `${POSTEN[p.k] ?? p.k} ${p.ab >= 0 ? '+' : '−'}${mio(Math.abs(p.ab))}`).join(', ')})</span>` : ''}` : '<span class="muted">noch keine Zahlen in diesem Quartal</span>';
  const mode = sc.auto?.vertrieb ?? 'vorschlag';
  const dis = areaDis(f, 'vertrieb');
  const step = (l, v) => `<div><small>${esc(l)}</small><b>${int(v)}</b></div>`;
  return `<div class="sc-buyhead">
      <div class="sc-unit sl-funnel" role="group" aria-label="Trichter des Quartals">${step('Anfragen', fu.anfragen)}${step('Angebote', fu.angebote)}${step('Abschlüsse', fu.abschluesse)}<div><small>Umsatz</small><b>${mio(fu.umsatz)}</b></div></div>
      <p class="small">Vertrieb des Quartals bisher: ${devTxt}. Ausgleich in der Kasse mit dem nächsten Quartalsbericht.${sl.prev ? ` <span class="muted">Letztes Quartal: ${int(sl.prev.abschluesse)} von ${int(sl.prev.abschluesse + sl.prev.verloren)} Anfragen abgeschlossen.</span>` : ''}</p>
      <div class="sc-auto" role="group" aria-label="Autopilot Vertrieb"><small class="muted">Autopilot</small>
        <button type="button" class="chip${mode === 'vorschlag' ? ' on' : ''}" data-act="firmScAutoSet" data-area="vertrieb" data-mode="vorschlag" aria-pressed="${mode === 'vorschlag'}"${dis}>Vorschläge</button>
        <button type="button" class="chip${mode === 'ruhe' ? ' on' : ''}" data-act="firmScAutoSet" data-area="vertrieb" data-mode="ruhe" aria-pressed="${mode === 'ruhe'}"${dis}>Ruhe</button></div>
    </div>`;
}
/** offene Angebote und Gegenangebote: Empfehlung vorausgewählt, Frist */
function decHtml(f, sl, sc) {
  const list = decOf(sc);
  if (!list.length) return `<p class="small muted">Keine offene Anfrage. Im Mittel kommen ${num(sl.leadsQ, 1)} Anfragen je Quartal herein; höchstens ${int(sl.dealMax)} stehen gleichzeitig zur Entscheidung, die übrigen nimmt der Autopilot.</p>`;
  const dis = areaDis(f, 'vertrieb');
  return `<ul class="sc-decs">${list.map((d) => {
    const rec = d.opts.find((o) => o.id === d.rec);
    return `<li class="sc-dec"><b>${esc(d.title)}</b> <span class="muted small">bis Handelstag ${int(d.due)} – sonst: ${esc(rec?.label ?? '–')}</span>
      ${d.text ? `<p class="small">${esc(d.text)}</p>` : ''}
      <div class="firm-opts">${d.opts.map((o) => `<button type="button" class="firm-opt${o.id === d.rec ? ' rec' : ''}" data-act="firmScDecide" data-id="${esc(d.id)}" data-opt="${esc(o.id)}" data-label="${esc(o.label)}"${dis}><b>${esc(o.label)}</b>${o.short ? `<span>${esc(o.short)}</span>` : ''}${o.id === d.rec ? '<small>Empfehlung</small>' : ''}</button>`).join('')}</div></li>`;
  }).join('')}</ul>`;
}
/** Pipeline: offene Anfragen und die letzten Ergebnisse */
function pipeHtml(sl) {
  const open = sl.pipe.filter((L) => !L.decId);
  const rows = open.map((L) => `<li><span><b>${esc(L.name)}</b> <small class="muted">${esc(L.srcLabel)} · ${esc(L.prod)} · ${esc(L.chanLabel)}</small></span><span>${esc(STAGE[L.stage] ?? L.stage)}</span><span class="muted">${pctP(L.p)}</span></li>`).join('');
  const done = sl.done.map((y) => `<li><span><b>${esc(y.name)}</b> <small class="muted">${esc(y.prod)}${y.terms ? ` · ${int(Math.round(y.terms.d * 100))} %, ${int(y.terms.t)} T.${y.terms.fast ? ', Express' : ''}` : ''}${y.by === 'auto' ? ' · Autopilot' : ''}</small></span><span class="${y.out === 'abschluss' ? 'up' : 'muted'}">${esc(OUT[y.out] ?? y.out)}</span><span class="muted">${y.db != null && y.out === 'abschluss' ? mio(y.db) : ''}</span></li>`).join('');
  return `${rows ? `<ul class="sc-offers sl-pipe">${rows}</ul>` : ''}${done ? `<details class="sc-offers"><summary class="small">Letzte Ergebnisse (${int(sl.done.length)})</summary><ul class="sl-pipe">${done}</ul></details>` : ''}`;
}
/** Vertriebswege: Stufe je Weg (aus, wenig, mittel, viel), Anteil, Forderungslaufzeit; gilt ab dem nächsten Bericht */
function chanHtml(f, sl) {
  const dis = areaDis(f, 'vertrieb');
  const pending = sl.chan.some((c) => c.next != null);
  const rows = sl.chan.filter((c) => c.ok || c.lv > 0).map((c) => `<li class="sc-in">
      <div class="sc-in-h"><b>${esc(c.label)}</b><small class="muted">${pctP(c.share)} der Anfragen · ${int(c.dso)} T. Zahlungsziel${c.std ? '' : ' · nicht üblich'}</small></div>
      <p class="small muted">${esc(c.note)}</p>
      <div class="sc-chips" role="group" aria-label="Weg ${esc(c.label)}">${LV.map((l, i) => `<button type="button" class="chip${i === (c.next ?? c.lv) ? ' on' : ''}" data-act="firmScSales" data-op="chan" data-chan="${esc(c.id)}" data-lv="${i}" data-label="${esc(`${c.label}: ${l}`)}" aria-pressed="${i === (c.next ?? c.lv)}"${dis}>${esc(l)}</button>`).join('')}</div>
    </li>`).join('');
  return `<ul class="sc-ins sl-chan">${rows}</ul>
    <p class="small muted">${pending ? '<b>Umstellung vorgemerkt</b> – gilt ab dem nächsten Quartalsbericht. ' : ''}Wirkung der Wege auf den Gewinn derzeit ${sl.E > 0 ? `${sMio(sl.chanLvl * sl.E)} je Quartal <span>(${sl.chanLvl >= 0 ? '+' : '−'}${num(Math.abs(sl.chanLvl) * 100, 2)} %)</span>` : `${sl.chanLvl >= 0 ? '+' : '−'}${num(Math.abs(sl.chanLvl) * 100, 2)} %`} · mittleres Zahlungsziel ${int(Math.round(sl.dso))} Tage.</p>`;
}
/** Forderungen: offen, Bonität, Absicherung (keine, Kreditversicherung, Factoring) */
function arHtml(f, sl) {
  const ar = sl.ar;
  const dis = areaDis(f, 'vertrieb');
  const sel = ar.next ?? ar.mode;
  const NOTE = {
    keine: `Ausfälle trägt die Firma selbst (im Mittel ${num(ar.pd60 * 60, 2)} % der Forderungen je Quartal).`,
    versicherung: `Gebühr ${num(ar.fee.versicherung * 100, 2)} % je Quartal, deckt 80 % der Ausfälle – ruhiger, im Mittel etwas teurer.`,
    factoring: `Gebühr ${ar.fee.factoring != null ? num(ar.fee.factoring * 100, 2) : '–'} % je Quartal: Forderungen gehen sofort in die Kasse, keine Ausfälle; im Mittel etwas teurer.`,
  };
  const items = (ar.items ?? []).map((it) => `<li><span><b>${esc(it.name)}</b> <small class="muted">${int(it.t)} T.${it.rating ? ` · Bonität ${esc(it.rating)}` : ''} · fällig Tag ${int(it.due)}</small></span><span>${mio(it.amt)}</span></li>`).join('');
  return `<p class="small">Offene Forderungen aus einzelnen Abschlüssen: <b>${mio(ar.open)}</b> (${int(ar.n)})${ar.late ? ` · <b class="down">${int(ar.late)} überfällig</b>` : ''} · Forderungen aus dem Stammgeschäft (Ausfallrisiko) ${mio(ar.pool)}</p>
    <p class="small muted">Das ist der Teil der Forderungen, den der Vertrieb einzeln führt. Alle Forderungen der Firma zusammen (Stammgeschäft eingerechnet) stehen unter „Logistik → Kapitalbindung“.</p>
    ${items ? `<details class="sc-offers"><summary class="small">Größte offene Posten</summary><ul>${items}</ul></details>` : ''}
    <div class="sc-chips" role="group" aria-label="Absicherung der Forderungen">${Object.entries(ar.modes).map(([k, l]) => `<button type="button" class="chip${k === sel ? ' on' : ''}" data-act="firmScSales" data-op="ar" data-mode="${esc(k)}" data-label="${esc(l)}" data-note="${esc(NOTE[k] ?? '')}" aria-pressed="${k === sel}"${dis}>${esc(l)}</button>`).join('')}</div>
    <p class="small muted">${esc(NOTE[sel] ?? '')}${ar.next ? ' Gilt ab dem nächsten Quartalsbericht.' : ''}</p>`;
}
/** Reiter „Vertrieb“ (Stufe 3) */
export function vertriebTabHtml(f) {
  const sc = f.depth?.sc;
  const sl = sc?.sl;
  if (!sl) return '<div class="card"><h2 class="card-h">Vertrieb</h2><div class="body"><p class="small muted">Der Vertrieb der Lieferkette ist derzeit nicht aktiv.</p></div></div>';
  const open = decOf(sc).length;
  const cyc = sl.cyc >= 0.15 ? 'Die Branche läuft besser als üblich – Abschlüsse fallen größer aus.' : sl.cyc <= -0.15 ? 'Die Branche läuft schwächer als üblich – Abschlüsse fallen kleiner aus.' : '';
  const war = sl.war < 0 ? 'Euer Preiskampf läuft: Kunden brauchen weniger Rabatt.' : sl.war > 0 ? 'Ein Wettbewerber führt einen Preiskampf: Kunden verlangen mehr Rabatt.' : '';
  return `<div class="card sc-buy" id="firmScSales"><h2 class="card-h">Vertrieb <span class="muted small">${open ? `${int(open)} ${plural(open, 'Anfrage', 'Anfragen')} offen` : `${int(sl.pipe.length)} in Arbeit`}</span></h2><div class="body">
      ${headHtml(f, sl, sc)}
      ${cyc || war ? `<p class="small">${esc([cyc, war].filter(Boolean).join(' '))}</p>` : ''}
      ${decHtml(f, sl, sc)}
      ${pipeHtml(sl)}
      <h3 class="h4">Vertriebswege</h3>
      ${chanHtml(f, sl)}
      <h3 class="h4">Forderungen</h3>
      ${arHtml(f, sl)}
      ${logHtml((sc.log ?? []).filter((l) => l.area === 'vertrieb').slice(0, 10))}
      ${areaNote(f, 'vertrieb')}
      <details class="small"><summary>So wirkt der Vertrieb</summary>
        <p><b>Anfragen</b> kommen über das Quartal herein – von Großkunden, Neukunden, Händlern und aus dem Ausland. Was der Kunde an Rabatt und Zahlungsziel braucht, bleibt verdeckt; die Chance je Angebot ist über alle möglichen Bedarfe geschätzt${sl.vp ? ', der Vertriebsvorstand schätzt den Bedarf genauer' : ''}. Passt ein Angebot fast, macht der Kunde ein <b>Gegenangebot</b>.</p>
        <p><b>Plan:</b> Das Gewinnniveau enthält die erwarteten Abschlüsse unter der Empfehlung. Mehr Rabatt gewinnt öfter, kostet aber Marge; ein hartes Angebot verliert mehr Anfragen und verstimmt Großkunden. Die Abweichung geht mit dem Bericht in die Kasse. Ein gewonnener möglicher Großkunde wird Großkunde.</p>
        <p><b>Wege und Forderungen:</b> Händler zahlen schneller, nehmen aber Marge; online gibt es keine Zwischenhändler, dafür Retouren und teuren Versand. Längere Zahlungsziele binden Kapital und fallen öfter aus. Umstellungen gelten ab dem nächsten Bericht – ein Stichtag lässt sich nicht schönen.</p></details>
    </div></div>`;
}
function logHtml(list) {
  return list.length ? `<details><summary class="small">Protokoll des Vertriebs (${int(list.length)})</summary><ul class="small firm-dec">${list.map((l) => `<li>Tag ${int(l.day)}: ${esc(l.text)}</li>`).join('')}</ul></details>` : '';
}
/** Kachel „Vertrieb“ (Übersicht der Firma): offene Anfragen bzw. Abschlüsse des Quartals */
export function vertriebTileHtml(f) {
  const sl = f.depth?.sc?.sl;
  if (!sl) return '';
  const open = decOf(f.depth.sc).length;
  return `<button type="button" class="firm-tile${open ? ' alert' : ''}" data-act="firmTab" data-tab="geschaeft/vertrieb"><small>Vertrieb</small><b>${int(sl.funnel.abschluesse)} / ${int(sl.funnel.anfragen)}</b><span>${open ? `${int(open)} ${plural(open, 'Anfrage', 'Anfragen')} offen` : 'Abschlüsse im Quartal'}</span></button>`;
}
