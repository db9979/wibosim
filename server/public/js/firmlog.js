// Meine Firma, Lieferkette Stufe 2 (docs/LIEFERKETTE.md Abschnitt 5): Reiter „Geschäft → Lager & Logistik“ mit
// Lieferquote, Fracht gegenüber Plan, Autopilot, Entscheidungen (Unwetter, Streik, Spediteur), Wegen je Strom, Spediteur
// oder eigenem Fuhrpark, Lagern samt Karte, Zahlungszielen; Karte „Kapitalbindung“ im Bereich Geld (Vorräte, Forderungen,
// Verbindlichkeiten, Kapitalbindungsdauer gegen die Branche). Die Regeln stehen auf dem Server (firmlog.js, scrules.js).
import { esc, int, num, plural } from './util.js';
import { mio, sMio, ofRev } from './firmfmt.js';
import { areaDis, areaNote } from './firmroles.js';   // Stufe 4: Zuständigkeiten im Gründerteam
import { wiboMapSvg } from './art/map.js';

const MODE_LBL = { strasse: 'Straße', schiene: 'Schiene', schiff: 'Schiff', luft: 'Luft' };
const MODE_NOTE = { strasse: 'Bezug', schiene: 'billiger auf langen Wegen, langsamer, wenig CO₂', schiff: 'am billigsten, am langsamsten, kaum CO₂', luft: 'schnell und zuverlässig, sehr teuer, viel CO₂' };
const POSTEN = { fracht: 'Fracht', stoerung: 'Störungen', verderb: 'Verderb', kapital: 'Kapitalbindung', zahlungsziel: 'Zahlungsziele' };
const WX = { sonnig: 'sonnig', heiter: 'heiter', grau: 'grau', neblig: 'neblig', regnerisch: 'Regen', stuermisch: 'Sturm', gewittrig: 'Gewitter', frostig: 'Frost', verschneit: 'Schnee' };
const pctP = (v, d = 1) => (Number.isFinite(v) ? `${num(v, d)} %` : '–');
const signP = (v, d = 1) => (Number.isFinite(v) ? `${v >= 0 ? '+' : '−'}${num(Math.abs(v), d)}` : '–');
const decOf = (sc) => (sc?.dec ?? []).filter((d) => d.area === 'logistik');

/** Kopf: Lieferquote (Ampel gegen die Branche), Kosten des Quartals gegenüber Plan, Autopilot */
function headHtml(f, lg, sc) {
  const o = lg.otif;
  const q = o.now ?? o.q;
  const cls = q >= o.ref ? 'ok' : q >= o.ref - 2 ? 'warn' : 'bad';
  const short = q >= o.ref ? 'Lieferquote im Branchenschnitt' : q >= o.ref - 2 ? 'Lieferquote knapp darunter' : 'Lieferquote deutlich darunter';
  const dev = lg.dev;
  const top = (dev?.posten ?? []).filter((p) => Math.abs(p.ab) >= 1).sort((a, c) => Math.abs(c.ab) - Math.abs(a.ab)).slice(0, 2);
  const devTxt = dev ? `${Math.abs(dev.ab) < 1 ? '<b>genau im Plan</b>' : dev.ab < 0 ? `<b class="down">${mio(-dev.ab)} über Plan</b>` : `<b class="up">${mio(dev.ab)} unter Plan</b>`}${ofRev(dev.ab, lg.rev)}${top.length ? ` <span class="muted">(davon ${top.map((p) => `${POSTEN[p.k] ?? p.k} ${p.ab <= 0 ? '+' : '−'}${mio(Math.abs(p.ab))}`).join(', ')})</span>` : ''}` : '<span class="muted">noch keine Zahlen in diesem Quartal</span>';
  const mode = sc.auto?.logistik ?? 'vorschlag';
  const dis = areaDis(f, 'logistik');
  return `<div class="sc-buyhead">
      <div class="sc-amp ${cls}" role="status"><i aria-hidden="true"></i><b>${pctP(q)} pünktlich und vollständig</b><small>${esc(short)} (${pctP(o.ref)})</small></div>
      <p class="small">Logistikkosten des Quartals bisher: ${devTxt}. Ausgleich in der Kasse mit dem nächsten Quartalsbericht.</p>
      <div class="sc-auto" role="group" aria-label="Autopilot Logistik"><small class="muted">Autopilot</small>
        <button type="button" class="chip${mode === 'vorschlag' ? ' on' : ''}" data-act="firmScAutoSet" data-area="logistik" data-mode="vorschlag" aria-pressed="${mode === 'vorschlag'}"${dis}>Vorschläge</button>
        <button type="button" class="chip${mode === 'ruhe' ? ' on' : ''}" data-act="firmScAutoSet" data-area="logistik" data-mode="ruhe" aria-pressed="${mode === 'ruhe'}"${dis}>Ruhe</button></div>
    </div>`;
}
/** offene Entscheidungen der Logistik: Empfehlung vorausgewählt, Frist */
function decHtml(f, sc) {
  const list = decOf(sc);
  if (!list.length) return '';
  const dis = areaDis(f, 'logistik');
  return `<ul class="sc-decs">${list.map((d) => {
    const rec = d.opts.find((o) => o.id === d.rec);
    return `<li class="sc-dec"><b>${esc(d.title)}</b> <span class="muted small">bis Handelstag ${int(d.due)} – sonst: ${esc(rec?.label ?? '–')}</span>
      ${d.text ? `<p class="small">${esc(d.text)}</p>` : ''}
      <div class="firm-opts">${d.opts.map((o) => `<button type="button" class="firm-opt${o.id === d.rec ? ' rec' : ''}" data-act="firmScDecide" data-id="${esc(d.id)}" data-opt="${esc(o.id)}" data-label="${esc(o.label)}"${dis}><b>${esc(o.label)}</b>${o.short ? `<span>${esc(o.short)}</span>` : ''}${o.id === d.rec ? '<small>Empfehlung</small>' : ''}</button>`).join('')}</div></li>`;
  }).join('')}</ul>`;
}
/** Wege je Strom (Eingang, Ausgang, Ausland): gewählter Weg, Lieferzeit, mögliche Wege als Chips */
function modesHtml(f, lg) {
  if (!lg.flows) return '<p class="small muted">Eure Branche liefert ohne eigene Transporte (Leitungen, Netze oder digitale Leistungen) – die Lieferquote hängt an der Netzstabilität; Sturm und Gewitter können Netzausfälle mit Entschädigungen auslösen.</p>';
  const dis = areaDis(f, 'logistik');
  return `<ul class="sc-ins lg-modes">${lg.modes.map((m) => `<li class="sc-in">
      <div class="sc-in-h"><b>${esc(m.label)}</b><small class="muted">${int(Math.round(m.w * 100))} % der Ware</small></div>
      <p class="small muted">${esc(MODE_LBL[m.mode] ?? m.mode)}${m.mode === m.std ? ' (üblich)' : ` – üblich ${esc(MODE_LBL[m.std] ?? m.std)}`} · Lieferzeit ${num(m.lead, 1)} T.${m.leg !== 'in' ? ` (Zusage ${int(lg.promise)} T.)` : ''}</p>
      <div class="sc-chips" role="group" aria-label="Weg ${esc(m.label)}">${m.opts.map((x) => `<button type="button" class="chip${x === m.mode ? ' on' : ''}" data-act="firmScLog" data-op="mode" data-leg="${esc(m.leg)}" data-mode="${esc(x)}" data-label="${esc(MODE_LBL[x] ?? x)}" data-leglabel="${esc(m.label)}" data-note="${esc(MODE_NOTE[x] ?? '')}" data-gain="${esc(Number.isFinite(m.gain?.[x]) && x !== m.mode ? sMio(m.gain[x]) : '')}" aria-pressed="${x === m.mode}"${dis}>${esc(MODE_LBL[x] ?? x)}${Number.isFinite(m.gain?.[x]) && x !== m.mode && Math.abs(m.gain[x]) >= 500 ? ` <small>${sMio(m.gain[x])} je Q.</small>` : ''}</button>`).join('')}</div>
    </li>`).join('')}</ul>`;
}
/** Spediteur (Kontraktlogistik) oder eigener Fuhrpark */
function carrierHtml(f, lg) {
  if (!lg.flows) return '';
  const dis = areaDis(f, 'logistik');
  const tierTxt = lg.tierOk ? '' : ' <small class="muted">(ab Mittelstand)</small>';
  if (lg.fleet) {
    return `<div class="sc-sup"><div class="sc-in-h"><b>Eigener Fuhrpark</b>${lg.fleet.std ? '<small class="muted">gehört zum Geschäft</small>' : ''}</div>
      <p class="small muted">Fracht −20 %, Diesel über die Energiepreise, fährt auch bei Streiks; mehr CO₂ als ein großer Spediteur.</p>
      ${lg.fleet.std ? '' : `<div class="sc-chips"><button type="button" class="chip" data-act="firmScLog" data-op="fleet" data-on="false"${dis}>Fuhrpark abgeben</button></div>`}</div>`;
  }
  const c = lg.carrier;
  if (!c) return '';
  const offers = (c.offers ?? []).map((o) => `<li><span><b>${esc(o.name)}</b><small class="muted">${esc(o.short)}</small></span><button type="button" class="chip" data-act="firmScLog" data-op="carrier" data-offer="${esc(o.id)}" data-name="${esc(o.name)}" data-cost="${esc(mio(lg.setup))}"${dis}>Wechseln</button></li>`).join('');
  return `<div class="sc-sup${c.out ? ' out' : ''}">
      <div class="sc-in-h"><b>${c.npc ? `<a href="#/aktie/${esc(c.npc)}" data-sym="${esc(c.npc)}">${esc(c.name)}</a> <small class="muted">${esc(c.npc)}</small>` : esc(c.name)}</b>${c.warn ? ' <span class="badge-s halt">in Schwierigkeiten</span>' : ''}${c.out ? ' <span class="badge-s halt">insolvent</span>' : ''}</div>
      <p class="small muted">Spediteur (Kontraktlogistik)</p>
      <div class="sc-unit"><div><small>Zuverlässigkeit</small><b>${int(c.rel)}</b></div><div><small>Preis</small><b>${lg.plan?.fr ? `${sMio(c.sur * lg.plan.fr / (1 + (lg.plan.sur ?? c.sur ?? 0)))}` : `${signP(c.sur * 100)} %`}</b>${lg.plan?.fr ? `<span class="muted">je Quartal ggü. üblich (${signP(c.sur * 100)} %)</span>` : ''}</div><div><small>Vertrag</small><b>verlängert sich</b></div></div>
      <div class="sc-chips"><button type="button" class="chip" data-act="firmScLog" data-op="fleet" data-on="true" data-cost="${esc(mio(lg.fleetCost))}"${lg.tierOk ? dis : ' disabled'}>Eigener Fuhrpark${tierTxt}</button></div>
      ${offers ? `<details class="sc-offers"><summary class="small">Andere Spediteure (${int((c.offers ?? []).length)})</summary><ul>${offers}</ul></details>` : ''}
    </div>`;
}
/** Lager: Werkslager und weitere, Kapazität, Eröffnen (ab Mittelstand), Karte mit Strömen */
function whHtml(f, lg) {
  const dis = areaDis(f, 'logistik');
  const extra = lg.wh.filter((h) => h.kind !== 'werk').length;
  const list = lg.wh.map((h) => `<li><span><b>${esc(h.label)}</b> <small class="muted">${esc(h.regionLabel)}${h.own ? '' : ', Kontraktlager'}</small></span><span>${int(h.cap)} T.</span>${h.kind === 'werk' ? '<span></span>' : `<button type="button" class="chip" data-act="firmScLog" data-op="whClose" data-id="${esc(h.id)}" data-name="${esc(`${h.label} ${h.regionLabel}`)}"${dis}>Schließen</button>`}</li>`).join('');
  const can = lg.tierOk && extra < lg.whMax && lg.store !== 'digital' && lg.flows;
  const regions = ['wiborg', 'nordhafen', 'talheim', 'kesselbach', 'oberwald', 'rotenmoor'];
  const REG = { wiborg: 'Wiborg', nordhafen: 'Nordhafen', talheim: 'Talheim', kesselbach: 'Kesselbach', oberwald: 'Oberwald', rotenmoor: 'Rotenmoor' };
  const open = can ? `<details class="sc-offers"><summary class="small">Lager eröffnen</summary><ul>${lg.whOpts.map((o) => `<li><span><b>${esc(o.label)}</b><small class="muted">${esc(o.note)} · ${mio(o.open)} einmalig</small></span>
      <select class="lg-reg" aria-label="Region für ${esc(o.label)}"${dis}>${(o.region ? [o.region] : regions).map((r) => `<option value="${r}"${r === lg.werk ? ' selected' : ''}>${esc(REG[r])}${lg.sites.includes(r) ? '' : ' (Kontrakt +20 %)'}</option>`).join('')}</select>
      <button type="button" class="chip" data-act="firmScLog" data-op="wh" data-kind="${esc(o.kind)}" data-label="${esc(o.label)}" data-cost="${esc(mio(o.open))}"${dis}>Eröffnen</button></li>`).join('')}</ul></details>`
    : `<p class="small muted">${!lg.tierOk ? 'Weitere Lager und Verteilzentren gibt es ab Mittelstand.' : extra >= lg.whMax ? `Höchstens ${int(lg.whMax)} zusätzliche Lager.` : ''}</p>`;
  const map = wiboMapSvg({ firms: [] }, { id: 'lgmap', compact: true, sites: lg.sites, wh: lg.wh, flows: lg.flowsMap, title: `Werk, Lager und Warenströme: ${lg.wh.map((h) => `${h.label} ${h.regionLabel}`).join(', ')}` });
  return `<div class="lg-wh">
      <div class="lg-map">${map}<p class="small muted">Linien: Ware vom Lieferanten (grau) und zur Kundschaft (rot); gestrichelt Schiene, gepunktet Schiff. Quadrate: Werk (dunkel) und Lager (hell).</p></div>
      <div><ul class="sc-offers lg-whlist">${list}</ul>
      <p class="small">Lagerkapazität für Sicherheitsbestand: <b>${int(lg.cap)} Tage</b>${lg.stockMax ? ` · genutzt bis ${int(lg.stockMax)} Tage` : ''} · Lagerart ${esc(lg.storeLabel)}</p>
      ${open}</div>
    </div>`;
}
/** Zahlungsziele an Lieferanten: länger bindet weniger Kapital, kostet Preisaufschlag und Liefertreue */
function payHtml(f, lg) {
  if (!lg.pay?.length) return '';
  const dis = areaDis(f, 'logistik');
  return `<ul class="sc-offers lg-pay">${lg.pay.map((y) => `<li><span><b>${esc(y.name)}</b></span><span class="sc-chips" role="group" aria-label="Zahlungsziel ${esc(y.name)}">${lg.payOpts.map((d) => `<button type="button" class="chip${d === y.pay ? ' on' : ''}" data-act="firmScLog" data-op="pay" data-sup="${esc(y.id)}" data-days="${d}" data-name="${esc(y.name)}" aria-pressed="${d === y.pay}"${dis}>${int(d)} T.</button>`).join('')}</span></li>`).join('')}</ul>
    <p class="small muted">60 Tage: Preis +0,6 Punkte, Liefertreue −2 · 90 Tage: +1,2 Punkte, −5. Das freie Kapital senkt die Nettoschulden, zählt für Note und Kreditauflagen aber nicht.</p>`;
}
/** Wetter heute und morgen an den eigenen Standorten */
function wxHtml(lg) {
  const regs = lg.regions ?? [];
  if (!lg.flows || !regs.length) return '';
  const REG = { wiborg: 'Wiborg', nordhafen: 'Nordhafen', talheim: 'Talheim', kesselbach: 'Kesselbach', oberwald: 'Oberwald', rotenmoor: 'Rotenmoor' };
  return `<p class="small muted">Wetter: ${regs.map((r) => `${esc(REG[r] ?? r)} heute ${esc(WX[lg.wx?.[r]?.today] ?? '–')}, morgen ${esc(WX[lg.wx?.[r]?.tomorrow] ?? '–')}`).join(' · ')}${lg.strike ? ` · <b class="down">Streik im Transportgewerbe bis Tag ${int(lg.strike.until)}</b>` : ''}</p>`;
}
/** Reiter „Lager & Logistik“ (Stufe 2) */
export function logistikTabHtml(f) {
  const sc = f.depth?.sc;
  const lg = sc?.lg;
  if (!lg) return '<div class="card"><h2 class="card-h">Lager &amp; Logistik</h2><div class="body"><p class="small muted">Lager und Logistik der Lieferkette sind derzeit nicht aktiv.</p></div></div>';
  const pl = lg.plan;
  return `<div class="card sc-buy" id="firmScLog"><h2 class="card-h">Lager &amp; Logistik <span class="muted small">${lg.flows ? `${int(lg.wh.length)} ${plural(lg.wh.length, 'Lager', 'Lager')} · ${lg.fleet ? 'eigener Fuhrpark' : lg.carrier ? esc(lg.carrier.name) : 'ohne Spediteur'}` : 'ohne eigene Transporte'}</span></h2><div class="body">
      ${headHtml(f, lg, sc)}
      ${decHtml(f, sc)}
      ${wxHtml(lg)}
      <h3 class="h4">Wege</h3>
      ${modesHtml(f, lg)}
      ${lg.flows ? `<p class="small muted">Fracht im Plan ${mio(pl.fr)} je Quartal${ofRev(pl.fr, lg.rev)}${pl.ratio !== 1 ? ` (${signP((pl.ratio - 1) * 100, 0)} % ggü. üblich)` : ''} · erwartete Störungen ${mio(pl.stoer)}${pl.verderb ? ` · Verderb ${mio(pl.verderb)}` : ''} · CO₂ ${pl.co2 !== 1 ? `${signP((pl.co2 - 1) * 100, 0)} %` : 'wie üblich'}${pl.esg ? ` (Umweltwert ${signP(pl.esg)} Punkte)` : ''}</p>` : ''}
      ${lg.flows ? '<h3 class="h4">Spediteur</h3>' : ''}
      ${carrierHtml(f, lg)}
      ${lg.flows ? `<h3 class="h4">Lager</h3>${whHtml(f, lg)}` : ''}
      ${lg.pay?.length ? '<h3 class="h4">Zahlungsziele an Lieferanten</h3>' : ''}
      ${payHtml(f, lg)}
      ${logHtml((sc.log ?? []).filter((l) => l.area === 'logistik').slice(0, 10))}
      ${areaNote(f, 'logistik')}
      <details class="small"><summary>So wirken Lager und Logistik</summary>
        <p><b>Lieferquote</b> (pünktlich und vollständig): Sie hebt oder senkt die Zufriedenheit der Großkunden gegenüber dem Branchenschnitt (${pctP(lg.otif.ref)}); mehr als ${int(3)} Punkte darüber bringen nichts mehr. Wetter (Sturm, Gewitter, Schnee, Frost, Nebel) und Streiks im Transportgewerbe verzögern; gegen Unwetter hilft Umleiten (Fracht +20 %), gegen Streiks ein Ersatzspediteur (+25 %) oder der eigene Fuhrpark.</p>
        <p><b>Wege:</b> Schiene und Schiff sind auf langen Wegen billiger und sauberer, aber langsamer – die Ware ist länger unterwegs und bindet Kapital. Luftfracht lohnt sich in Wiborien nicht: Die Straße ist fast so schnell. Was sich am Plan ändert, wirkt sofort und dauerhaft auf den Gewinn – der Betrag je Quartal steht an jedem Weg.</p>
        <p><b>Lager:</b> Jedes weitere Lager gibt Platz für 30 oder 40 Tage Sicherheitsbestand; ein Kühllager senkt den Verderb, ein Verteilzentrum verkürzt die Lieferzeit in seine Region. Lager außerhalb eurer Standorte sind Kontraktlager (+20 %).</p>
        <p><b>Kapitalbindung:</b> Bestand, Ware unterwegs und Zahlungsziele verändern Vorräte und Verbindlichkeiten. Mehr gebundenes Kapital erhöht die Nettoschulden und kostet Zins (Kreditzins + 2 %), weniger setzt Kapital frei. Mittelwert über das Quartal – ein Stichtag lässt sich nicht schönen.</p></details>
    </div></div>`;
}
function logHtml(list) {
  return list.length ? `<details><summary class="small">Protokoll der Logistik (${int(list.length)})</summary><ul class="small firm-dec">${list.map((l) => `<li>Tag ${int(l.day)}: ${esc(l.text)}</li>`).join('')}</ul></details>` : '';
}
/** Kachel „Logistik“ (Übersicht der Firma): Lieferquote und offene Punkte */
export function logistikTileHtml(f) {
  const lg = f.depth?.sc?.lg;
  if (!lg) return '';
  const open = decOf(f.depth.sc).length;
  const q = lg.otif.now ?? lg.otif.q;
  return `<button type="button" class="firm-tile${open || q < lg.otif.ref - 2 ? ' alert' : ''}" data-act="firmTab" data-tab="geschaeft/logistik"><small>Logistik</small><b>${pctP(q, 0)}</b><span>${open ? `${int(open)} ${plural(open, 'Entscheidung', 'Entscheidungen')} offen` : 'Lieferquote'}</span></button>`;
}
/** Karte „Kapitalbindung“ im Bereich Geld: Vorräte, Forderungen, Verbindlichkeiten, Kapitalbindungsdauer gegen die Branche */
export function kapitalCardHtml(f) {
  const w = f.depth?.sc?.lg?.wc;
  if (!w) return '';
  const row = (l, v, d, help) => `<div><small>${esc(l)}</small><b>${mio(v)}</b><span>${int(Math.round(d))} Tage${help ? ` · ${esc(help)}` : ''}</span></div>`;
  const diff = w.ccc - w.ref.ccc;
  const hist = (w.hist ?? []).slice(-8);
  return `<div class="card lg-wc" id="firmWc"><h2 class="card-h">Kapitalbindung <span class="muted small">Umlaufvermögen</span></h2><div class="body">
      <div class="sc-unit lg-wcu">${row('Vorräte', w.inv, w.dio, 'Vorratsreichweite')}${row('Forderungen (alle)', w.ar, w.dso, `Zahlungsziel der Kunden${f.depth?.sc?.sl?.ar ? ` · davon ${mio(f.depth.sc.sl.ar.open)} aus einzelnen Abschlüssen (Vertrieb)` : ''}`)}${row('Verbindlichkeiten', w.ap, w.dpo, 'eure Zahlungsziele')}</div>
      <p class="small">Kapitalbindungsdauer <b>${num(w.ccc, 0)} Tage</b> <span class="muted">(Branche ${num(w.ref.ccc, 0)} Tage${Math.abs(diff) >= 0.5 ? `, ${diff > 0 ? 'länger' : 'kürzer'} um ${num(Math.abs(diff), 0)}` : ''})</span>.
        ${Math.abs(w.delta) >= 1 ? `Gegenüber dem Branchenüblichen ${w.delta > 0 ? `<b class="down">${mio(w.delta)} mehr gebunden</b>` : `<b class="up">${mio(-w.delta)} frei</b>`} – ${w.costQ > 0 ? `Kapitalkosten ${mio(w.costQ)}` : `Ersparnis ${mio(-w.costQ)}`} je Quartal (${num(w.kc * 100, 1)} % im Jahr).` : 'Genau wie in der Branche üblich: keine zusätzlichen Kapitalkosten.'}</p>
      ${hist.length > 1 ? `<p class="small muted">Verlauf: ${hist.map((h) => `Q${int(h.r)} ${num(h.ccc, 0)} T.`).join(' · ')}</p>` : ''}
      <p class="small muted">Mehr Bestand, langsamere Wege und kürzere Zahlungsziele binden Kapital (höhere Nettoschulden), weniger setzt es frei. Frei gewordenes Kapital verbessert Note und Kreditauflagen nicht. Stellschrauben im Reiter <button type="button" class="link-btn" data-act="firmTab" data-tab="geschaeft/logistik">Lager &amp; Logistik</button>.</p>
    </div></div>`;
}
