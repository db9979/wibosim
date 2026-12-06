// Meine Firma, Tiefe: Produkte mit Lebenszyklus, Marktanteil (Diagramm), Schlüsselpersonen, Meilensteine und Zukäufe.
// Die Regeln stehen auf dem Server (firmrules.js Abschnitt 9, firmdepth.js, firmbuy.js); hier nur Darstellung und
// Formulare. Reiter „Produkte“ und „Zukäufe“, Karten in „Personal & Standorte“ und „Marke“, Kacheln und Meilensteine
// auf der Übersicht, öffentlicher Teil in der Unternehmensansicht und im Firmenporträt.
import { S } from './state.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, frac } from './util.js';
import { paint, lineChart } from './charts.js';
import { burstFrom } from './celebrate.js';
import { art } from './art.js';

/** Beträge: gemeinsame Skala (firmfmt.js) – ab 50 Tsd. € in Mio. €, darunter Tsd. € bzw. € */
import { mio } from './firmfmt.js';   // eine Skala für alle Firmenbeträge
const sgnMio = (x) => (Number.isFinite(x) && x > 0 ? `+${mio(x)}` : mio(x));
const pc = (x, d = 1) => frac(x, d);
const card = (title, body, extra = '') => `<div class="card"${extra}><h2 class="card-h">${title}</h2><div class="body">${body}</div></div>`;
const onlyFounder = (f) => (f.isFounder ? '' : '<p class="note small">Entscheidungen trifft der Gründer (Vorstand); Mitgründer sehen alles mit.</p>');
const PHASE_CLS = { anlauf: 'ph-a', wachstum: 'ph-w', reife: 'ph-r', rueckgang: 'ph-d' };
const PHASE_ORDER = ['anlauf', 'wachstum', 'reife', 'rueckgang'];
const PHASE_LBL = { anlauf: 'Anlauf', wachstum: 'Wachstum', reife: 'Reife', rueckgang: 'Rückgang' };

// ================================================================ Übersicht
/** zusätzliche Kacheln für die Übersicht (in die Kachelreihe von firmctl.js) */
export function depthTilesHtml(f) {
  const d = f.depth;
  if (!d) return '';
  const t = (k, label, big, small, cls = '') => `<button type="button" class="firm-tile${cls ? ` ${cls}` : ''}" data-act="firmTab" data-tab="${k}"><small>${esc(label)}</small><b>${big}</b><span>${small}</span></button>`;
  const ph = PHASE_ORDER.map((p) => [p, d.products.filter((x) => x.phase === p).length]).filter(([, n]) => n);
  const care = d.products.some((x) => x.canCare && x.phase === 'rueckgang');
  const b = f.buy;
  const inb = b?.inbound;
  const sh = d.share;
  return `${t('produkte', 'Produkte & Marktanteil', `${int(d.products.length)} / ${int(d.prodMax)}`, `${ph.length ? ph.map(([p, n]) => `${int(n)} ${PHASE_LBL[p]}`).join(' · ') : 'noch keins'} · Anteil ${pc(sh.now)}${sh.rank ? ` (Platz ${int(sh.rank)})` : ''}`, care ? 'alert' : '')}
    ${b ? t('zukaeufe', 'Zukäufe', inb ? 'Angebot!' : b.pending ? esc(b.pending.name) : int(b.done.length), inb ? `${esc(inb.fromName)} bietet ${mio(inb.total)}` : b.pending ? esc(b.pending.statusText) : b.listed ? `${int(b.used)} von ${int(b.perSeason)} je Saison` : 'nach dem Börsengang', inb ? 'alert' : '') : ''}`;
}
/** Karte „Meilensteine“ (Übersicht) */
export function milesCardHtml(f) {
  const d = f.depth;
  if (!d) return '';
  const done = d.miles.filter((m) => m.done).length;
  return card(`Meilensteine <span class="muted small">${int(done)} von ${int(d.miles.length)} · ${int(d.milePts)} Ranglistenpunkte</span>`, `
    <ul class="fd-miles" aria-label="Meilensteine der Firma">${d.miles.map((m) => `<li class="fd-mile${m.done ? ' done' : ''}" title="${esc(m.text)}">${art(m.art, { cls: 'fd-mile-art', label: m.done ? `${m.label} erreicht` : `${m.label} offen` })}<b>${esc(m.label)}</b><small>${m.done ? `Tag ${int(m.day)} · +${int(m.pts)}` : `+${int(m.pts)} Punkte`}</small></li>`).join('')}</ul>
    <p class="small muted">Abzeichen erscheinen im Firmenporträt. Jeder Meilenstein bringt Punkte in der Unternehmer-Rangliste – zusammen höchstens 25, damit Wertsteigerung und Dividenden das Wichtigste bleiben.</p>`, ' id="firmMilesCard"');
}
/** Hinweis auf ein eingehendes Kaufangebot (Übersicht eines Startups) */
export function inboundHtml(f) {
  const x = f.buy?.inbound;
  if (!x) return '';
  return `<div class="card fd-inbound" id="firmBuyInbound"><h2 class="card-h">Kaufangebot von ${esc(x.fromName)}</h2><div class="body">
    <p><b>${mio(x.total)}</b> für die ganze Firma – ${num(x.price)} € je Aktie, ${pc(x.prem, 0)} über dem fairen Wert (${mio(x.fair)}). Antwort bis Handelstag ${int(x.due)} (noch ${int(Math.max(0, x.left))} T.).</p>
    <p class="small">Nehmt ihr an, prüft die Börsenaufsicht den Kauf; danach erhalten alle Inhaber Bargeld im Verhältnis ihrer Anteile, und eure Firma geht in der Käuferin auf (Produkte, Standorte und freie Führungsposten gehen mit).</p>
    ${f.isFounder ? '<div class="row-actions"><button type="button" class="btn buy" data-act="firmBuyAns" data-op="accept">Annehmen …</button> <button type="button" class="btn ghost" data-act="firmBuyAns" data-op="decline">Ablehnen</button></div>' : onlyFounder(f)}
  </div></div>`;
}

// ================================================================ Reiter „Produkte“
function productsCard(f) {
  const d = f.depth;
  const row = (x) => `<li class="fd-prod ${PHASE_CLS[x.phase] ?? ''}" id="fdProd-${esc(x.id)}">
      <div class="fd-prod-h"><b>${esc(x.name)}</b>${x.jv ? ' <span class="badge-s">Joint Venture</span>' : ''} <span class="fd-phase">${esc(x.phaseLabel)}</span></div>
      ${x.desc || x.code ? `<p class="small fd-prod-desc">${x.desc ? esc(x.desc) : ''}${x.code ? ` <span class="muted">(aus dem Projekt ${esc(x.code)})</span>` : ''}</p>` : ''}
      <div class="fd-curve" role="img" aria-label="Lebenszyklus: ${esc(x.phaseLabel)}, ${int(x.age)} Quartale am Markt">${PHASE_ORDER.map((p) => `<span class="${p === x.phase ? 'on' : ''}">${esc(PHASE_LBL[p])}</span>`).join('')}</div>
      <p class="small muted">${int(x.age)} Quartal(e) am Markt · Wirkung jetzt ${num(x.cur * 100, 1)} % des Gewinnniveaus (Höchstwert ${num(x.peak * 100, 1)} %)${x.phase === 'reife' && x.left != null ? ` · Reife noch ${int(x.left)} Quartal(e)` : ''}${x.care ? ` · ${int(x.care)} Relaunch(es)` : ''}</p>
      ${f.isFounder && (x.phase === 'reife' || x.phase === 'rueckgang') ? `<button type="button" class="btn small${x.phase === 'rueckgang' ? '' : ' ghost'}" data-act="firmProdCare" data-id="${esc(x.id)}" data-name="${esc(x.name)}" data-cost="${esc(mio(x.careCost))}"${x.canCare ? '' : ' disabled'}>Relaunch (${mio(x.careCost)})</button>` : ''}
      ${f.isFounder ? `<button type="button" class="btn small ghost" data-act="firmProdRename" data-id="${esc(x.id)}" data-name="${esc(x.name)}">Umbenennen …</button>` : ''}
    </li>`;
  return card(`Produkte <span class="muted small">${int(d.products.length)} von höchstens ${int(d.prodMax)}</span>`, `
    ${d.products.length ? `<ul class="fd-prods">${d.products.map(row).join('')}</ul>` : '<p class="muted">Noch kein Produkt am Markt. Ein erfolgreich abgeschlossenes Projekt (Reiter „Projekte“) wird zum Produkt.</p>'}
    <p class="small">Jedes Produkt durchläuft <b>Anlauf → Wachstum → Reife → Rückgang</b>. Seine Wirkung auf das Gewinnniveau folgt der Kurve und wird mit jedem Quartalsbericht nachgeführt. Ein <b>Relaunch</b> kostet Geld aus der Firmenkasse und verlängert die Reife (höchstens zweimal je Produkt, im Rückgang zurück in die Reife). Bei mehr als ${int(d.prodMax)} Produkten nimmt die Firma das älteste vom Markt.</p>
    ${d.prodOld.length ? `<details><summary class="small">Frühere Produkte (${int(d.prodOld.length)})</summary><ul class="small firm-dec">${d.prodOld.map((x) => `<li>${esc(x.name)} – ${esc(x.how)} (Tag ${int(x.day)})</li>`).join('')}</ul></details>` : ''}
    ${onlyFounder(f)}`, ' id="firmProductsCard"');
}
function shareCard(f, { chart = true } = {}) {
  const s = f.depth.share;
  const dl = s.delta != null && Math.abs(s.delta) >= 0.0005 ? ` <span class="${s.delta > 0 ? 'up' : 'down'}">${s.delta > 0 ? '+' : '−'}${num(Math.abs(s.delta) * 100, 1)} Pkt.</span>` : '';
  return card('Marktanteil in der Branche', `
    <div class="kpis"><div><small>Anteil am Branchenumsatz</small><b>${pc(s.now)}</b><small>seit dem letzten Bericht${dl || ' unverändert'}</small></div><div><small>Platz</small><b>${s.rank ? int(s.rank) : '–'}</b><small>von ${int(s.n)} Anbietern</small></div><div><small>Umsatz (Jahr)</small><b>${mio(s.rev)}</b><small>Branche ${mio(s.total)}</small></div></div>
    ${chart ? `<div class="chart-wrap fd-chart"><canvas id="fdShareChart" role="img" aria-label="Marktanteil je Quartal"></canvas></div>` : ''}
    <div class="scroll-x"><table class="mini-t"><thead><tr><th>Anbieter</th><th class="num">Anteil</th></tr></thead><tbody>
      ${s.top.map((r) => `<tr${r.me ? ' class="me"' : ''}><td>${esc(r.name)}${r.player && !r.me ? ' <span class="badge-s">Spielerfirma</span>' : ''}</td><td class="num">${pc(r.share)}</td></tr>`).join('')}</tbody></table></div>
    <p class="small muted">Aus den Umsätzen der Branche abgeleitet (Computerfirmen, Rivalen und Mitspieler). Massenpreise, eine starke Marke, Vertriebsleitung und ein Preiskampf verschieben den Anteil; neue Produkte heben den Umsatz.</p>`, ' id="firmShareCard"');
}
export function productsTabHtml(f) {
  if (!f.depth) return '';
  return `<div class="grid2">${productsCard(f)}${shareCard(f)}</div>`;
}

// ================================================================ Schlüsselpersonen (Reiter „Personal & Standorte“)
const loyCls = (l) => (l >= 55 ? 'up' : l >= 35 ? '' : 'down');
export function keysCardHtml(f) {
  const d = f.depth;
  if (!d) return '';
  if (!d.keysOn) return card('Schlüsselpersonen', '<p class="muted">Schlüsselpersonen sind derzeit abgeschaltet.</p>');
  const keys = d.keys.map((k) => `<li class="fd-key"><div><b>${esc(k.name)}</b> – ${esc(k.title)} <span class="fd-str" aria-label="Stärke ${int(k.str)} von 3">${'●'.repeat(k.str)}${'○'.repeat(3 - k.str)}</span></div>
      <p class="small muted">${esc(k.past)}${k.from ? ` · von ${esc(k.from)}` : ''} · Gehalt ${mio(k.salary)} je Quartal · Loyalität <b class="${loyCls(k.loyal)}">${int(k.loyal)}</b> (${esc(k.loyalText)})</p>${k.cv ? `<details class="fd-cv-d"><summary class="small">Werdegang</summary><p class="small">${esc(k.cv)}</p></details>` : ''}
      <p class="small">${esc(k.effect)}</p>
      ${k.poach ? `<p class="note small"><b>${esc(k.poach.fromName)}</b> wirbt um ${esc(k.name)} – Entscheidung bis Handelstag ${int(k.poach.due)} (noch ${int(Math.max(0, k.poach.left))} T.). Ohne Gegenangebot geht die Person mit etwa ${pc(k.poach.leaveP, 0)} Wahrscheinlichkeit; die Ablöse (${mio(k.poach.abl)}) ginge in die Firmenkasse.</p>
        ${f.isFounder ? `<div class="row-actions"><button type="button" class="btn small buy" data-act="firmKeyCounter" data-id="${esc(k.id)}" data-name="${esc(k.name)}" data-cost="${esc(mio(k.poach.counter))}">Gegenangebot (+${mio(k.poach.counter)} je Quartal)</button> <button type="button" class="btn small ghost" data-act="firmKeyRelease" data-id="${esc(k.id)}" data-name="${esc(k.name)}">Ziehen lassen</button></div>` : ''}`
      : f.isFounder ? `<button type="button" class="btn small ghost" data-act="firmKeyFire" data-id="${esc(k.id)}" data-name="${esc(k.name)}" data-cost="${esc(mio(0.5 * (k.fee ?? 0)))}">Trennen …</button>` : ''}</li>`).join('');
  const cands = d.cands.map((c) => `<li class="fd-cand" id="fdCand-${esc(c.id)}"><div><b>${esc(c.name)}</b> – ${esc(c.title)} <span class="fd-str" aria-label="Stärke ${int(c.str)} von 3">${'●'.repeat(c.str)}${'○'.repeat(3 - c.str)}</span></div>
      ${c.cv?.text ? `<p class="small fd-cv">${esc(c.cv.text)}</p>` : ''}<p class="small muted">${esc(c.past)} · Antrittsgeld ${mio(c.fee)} · Gehalt ${mio(c.salary)} je Quartal</p><p class="small">${esc(c.effect)}</p>
      ${f.isFounder ? `<button type="button" class="btn small" data-act="firmKeyHire" data-id="${esc(c.id)}" data-name="${esc(c.name)}" data-fee="${esc(mio(c.fee))}"${c.free && d.keys.length < 3 ? '' : ' disabled'}>Einstellen</button>${c.free ? '' : ' <small class="muted">Stelle besetzt</small>'}` : ''}</li>`).join('');
  const targets = d.poachTargets.flatMap((q) => q.keys.filter((k) => !k.busy && k.free).map((k) => ({ v: `${q.symbol}|${k.role}`, l: `${k.name} – ${k.title} bei ${q.name} (Stärke ${k.str})` })));
  const out = d.poachOut ? `<p class="note small">Euer Angebot an <b>${esc(d.poachOut.name)}</b> (${esc(d.poachOut.toName)}) läuft bis Handelstag ${int(d.poachOut.due)}; Ablöse ${mio(d.poachOut.abl)}.</p>` : '';
  return card(`Schlüsselpersonen <span class="muted small">${int(d.keys.length)} von 3</span>`, `
    ${d.keys.length ? `<ul class="fd-keys">${keys}</ul>` : '<p class="muted small">Noch keine Führungskraft eingestellt.</p>'}
    <p class="small">Höchstens drei: <b>Technik</b> (bessere Projektchancen), <b>Finanzen</b> (günstigere Anleihen und Absicherung) und <b>Vertrieb</b> (Marke und Absatz). Das Gehalt mindert laufend das Gewinnniveau. Die Loyalität folgt der Stimmung der Belegschaft, dem Gewinn und Gehaltserhöhungen; andere Firmen können abwerben – die Ablöse geht an die Firma, höchstens das gezahlte Antrittsgeld.</p>
    ${out}
    ${f.isFounder ? `<h3 class="h4">Bewerbungen in diesem Quartal</h3><ul class="fd-keys">${cands}</ul>` : ''}
    ${f.isFounder && d.poachOn ? `<form id="firmPoachForm" class="firm-form"><div class="field"><label for="fkPoach">Abwerben (einmal je Firmenmonat)</label><select id="fkPoach"${targets.length && !d.poachUsed ? '' : ' disabled'}>${targets.length ? targets.map((x) => `<option value="${esc(x.v)}">${esc(x.l)}</option>`).join('') : '<option value="">niemand für eine freie Stelle</option>'}</select></div>
      <div class="row-actions"><button type="submit" class="btn ghost"${targets.length && !d.poachUsed ? '' : ' disabled'}>Angebot machen</button></div>${d.poachUsed ? '<p class="small muted">In diesem Quartal schon versucht.</p>' : ''}</form>` : ''}
    ${d.keyLog.length ? `<details><summary class="small">Verlauf</summary><ul class="small firm-dec">${d.keyLog.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.text)}</li>`).join('')}</ul></details>` : ''}
    ${onlyFounder(f)}`, ' id="firmKeysCard"');
}
/** Gehälter und Personalkosten (Reiter „Personal & Standorte“): Führungskräfte, Belegschaft, Bewerber im Vergleich */
export function payCardHtml(f) {
  const d = f.depth;
  if (!d?.keysOn || !d.pay) return '';
  const y = d.pay;
  const stars = (n) => `<span class="fd-str" aria-label="Stärke ${int(n)} von 3">${'●'.repeat(n)}${'○'.repeat(3 - n)}</span>`;
  const cv = (t) => (t ? `<details class="fd-cv-d"><summary class="small">Werdegang</summary><p class="small">${esc(t)}</p></details>` : '');
  const raise = (k) => (k.raiseDay != null ? `Tag ${int(k.raiseDay)}${k.raises > 1 ? ` (${int(k.raises)}×)` : ''}` : k.raises ? `${int(k.raises)}× (vor der Erfassung)` : 'keine');
  const keys = d.keys.length ? `<div class="scroll-x"><table class="mini-t fd-pay" id="fdPayKeys"><caption class="sr">Führungskräfte: Gehalt und Kosten</caption>
      <thead><tr><th scope="col">Führungskraft</th><th scope="col" class="num">Gehalt je Quartal</th><th scope="col" class="num">bisher gezahlt</th><th scope="col" class="num">Antrittsgeld</th><th scope="col" class="num">Loyalität</th><th scope="col">letzte Erhöhung</th></tr></thead>
      <tbody>${d.keys.map((k) => `<tr id="fdPay-${esc(k.id)}"><th scope="row"><b>${esc(k.name)}</b> <small class="muted">${esc(k.title)}</small> ${stars(k.str)}${cv(k.cv)}</th>
        <td class="num" data-l="Gehalt je Quartal">${mio(k.salary)}</td>
        <td class="num" data-l="bisher gezahlt">${mio(k.paid)}${k.paidSince > k.day ? `<small class="block muted">Gehalt erfasst ab Tag ${int(k.paidSince)}</small>` : ''}</td>
        <td class="num" data-l="Antrittsgeld">${mio(k.fee)}</td>
        <td class="num" data-l="Loyalität"><b class="${loyCls(k.loyal)}">${int(k.loyal)}</b> <small class="muted">${esc(k.loyalText)}</small></td>
        <td data-l="letzte Erhöhung">${raise(k)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Summe Führung</th><td class="num" data-l="Gehalt je Quartal"><b>${mio(y.keys)}</b></td><td class="num" data-l="bisher gezahlt">${mio(y.paid)}</td><td colspan="3" class="fd-pay-empty"></td></tr></tfoot></table></div>`
    : '<p class="muted small">Noch keine Führungskraft – keine Führungsgehälter.</p>';
  const st = y.staff;
  const wage = `<p class="small" id="fdPayStaff"><b>Belegschaft:</b> ${st.employees != null ? `${int(st.employees)} Beschäftigte, ` : ''}Lohnniveau <b>${esc(st.label)}</b> – ${st.extra ? `${st.extra > 0 ? 'kostet' : 'spart'} gegenüber Tarif etwa <b>${mio(Math.abs(st.extra))}</b> je Quartal` : 'keine Abweichung vom Tarif'}.</p>
    <p class="muted small">Die Lohnsumme selbst führt das Spiel nicht getrennt; sie steckt im Gewinnniveau. Gezeigt wird, was das gewählte Lohnniveau gegenüber Tarif ausmacht.</p>`;
  const kpi = `<div class="kpis fd-pay-kpis">
      <div><small>Führungsgehälter je Quartal</small><b>${mio(y.keys)}</b><small>${y.shareE != null ? `${pc(y.shareE)} des Gewinnniveaus (${mio(y.E)})` : 'Gewinnniveau noch offen'}</small></div>
      <div><small>Anteil am letzten Quartalsgewinn</small><b>${y.shareLast != null ? pc(y.shareLast) : '–'}</b><small>${y.lastE != null ? `${esc(y.lastLabel ?? '')}: ${sgnMio(y.lastE)}` : 'noch kein Quartalsbericht'}</small></div>
      <div><small>Personalkosten über Tarif je Quartal</small><b>${sgnMio(y.total)}</b><small>Führung ${mio(y.keys)} ${y.staff.extra >= 0 ? '+' : '−'} Lohnniveau ${mio(Math.abs(y.staff.extra))}</small></div></div>`;
  const cands = f.isFounder && d.cands.length ? `<h3 class="h4">Bewerber im Vergleich</h3>
    <div class="scroll-x"><table class="mini-t fd-pay" id="fdPayCands"><caption class="sr">Bewerber: Kosten gegen Wirkung je Quartal</caption>
      <thead><tr><th scope="col">Bewerbung</th><th scope="col" class="num">Gehalt je Quartal</th><th scope="col" class="num">Antrittsgeld</th><th scope="col" class="num">Wirkung je Quartal</th><th scope="col" class="num">netto je Quartal</th><th scope="col">Antrittsgeld herein</th></tr></thead>
      <tbody>${d.cands.map((c) => `<tr id="fdPayCand-${esc(c.id)}"><th scope="row"><b>${esc(c.name)}</b> <small class="muted">${esc(c.title)}</small> ${stars(c.str)}${c.cv?.text ? `<small class="block fd-cv">${esc(c.cv.text)}</small>` : ''}</th>
        <td class="num" data-l="Gehalt je Quartal">${mio(c.salary)}</td>
        <td class="num" data-l="Antrittsgeld">${mio(c.fee)}</td>
        <td class="num" data-l="Wirkung je Quartal">${c.gross ? sgnMio(c.gross) : '–'}<small class="block muted">${c.gross ? 'plus ' : ''}${esc(c.extra)}</small></td>
        <td class="num ${c.net > 0 ? 'up' : c.net < 0 ? 'down' : ''}" data-l="netto je Quartal"><b>${sgnMio(c.net)}</b></td>
        <td data-l="Antrittsgeld herein">${c.payback != null ? `nach etwa ${num(c.payback, c.payback < 10 ? 1 : 0)} Quartalen` : 'nicht über den Gewinn – nur über die Zusatzwirkung'}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">Wirkung und Netto in € beim heutigen Gewinnniveau: Gewinnzuwachs minus Gehalt, so wie es beim Einstellen verbucht wird. Projektchancen, Anleihekupon und Marke haben keinen festen €-Wert und stehen als Text dabei.</p>` : '';
  return card('Gehälter und Personalkosten', `${kpi}${keys}${wage}${cands}`, ' id="firmPayCard"');
}
/** kompakte Marktanteils-Karte (Reiter „Marke“) */
/** Kurzfassung unter „Marke“ (die Anbieter-Tabelle steht nur einmal: unter „Produkte“) */
export function shareMiniHtml(f) {
  const s = f.depth?.share;
  if (!s) return '';
  return card('Marktanteil', `<div class="kpis"><div><small>Anteil am Branchenumsatz</small><b>${pc(s.now)}</b></div><div><small>Platz</small><b>${s.rank ? int(s.rank) : '–'}</b><small>von ${int(s.n)} Anbietern</small></div></div>
    <p class="small muted">Eine starke Marke verschiebt den Anteil langsam. <button type="button" class="linkish" data-act="firmTab" data-tab="geschaeft/produkte">Alle Anbieter unter „Produkte“</button></p>`, ' id="firmShareMini"');
}

// ================================================================ Reiter „Zukäufe“
export function buyTabHtml(f) {
  const b = f.buy;
  if (!b) return '';
  if (!b.on) return `<div class="grid2">${card('Zukäufe', '<p class="muted">Firmenkäufe sind derzeit abgeschaltet.</p>')}</div>`;
  const p = b.pending;
  const status = p ? `<div class="note"><p><b>Laufend:</b> ${esc(p.name)} (${p.kind === 'ai' ? 'Computerfirma' : 'Startup'}) für ${mio(p.total)} – ${pc(p.prem, 0)} Aufschlag. ${esc(p.statusText)}, noch ${int(Math.max(0, p.left))} Handelstag(e).${p.kind === 'ai' ? ` Annahmechance etwa ${pc(p.p, 0)}.` : ''}</p>
    ${f.isFounder ? '<button type="button" class="btn small ghost" data-act="firmBuyCancel">Angebot zurückziehen</button>' : ''}</div>` : '';
  const tgt = b.targets;
  const qt = (t) => t.quotes.map((q) => `<span class="${q.ok ? '' : 'muted'}" title="${esc(q.why ?? '')}">${pc(q.prem, 0)}: ${mio(q.total)}${q.ok ? '' : ' (–)'}</span>`).join(' · ');
  const list = tgt.length ? `<div class="scroll-x"><table class="mini-t fd-targets"><thead><tr><th>Firma</th><th class="num">fairer Wert</th><th class="num">Gewinn/Jahr</th><th>Preis je Aufschlag</th></tr></thead><tbody>
      ${tgt.map((t) => `<tr><td><b>${esc(t.name)}</b> <small class="muted">${esc(t.symbol)} · ${esc(t.sectorName)} · ${t.kind === 'ai' ? `Computerfirma, Börsenwert ${mio(t.mcap)}` : `Startup von ${esc(t.owner ?? '–')}${t.rival ? ' (Rivale)' : ''}`}${t.near ? ' · <b>Freunde/Clan</b>' : ''}</small>${t.why.length ? `<small class="block down">${esc(t.why[0])}</small>` : ''}</td>
        <td class="num">${mio(t.fair)}</td><td class="num">${mio(t.E * 4)}</td><td class="small">${qt(t)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small">${!b.listed ? 'Zukaufen kann eine Firma erst nach dem Börsengang.' : p ? 'Während ein Kauf läuft, gibt es kein weiteres Angebot.' : b.used >= b.perSeason ? 'In dieser Saison ist der Zukauf schon ausgeschöpft.' : 'Kein passendes Startup oder keine kleine Computerfirma in eurer oder einer benachbarten Branche.'}</p>`;
  const okT = tgt.filter((t) => !t.why.length && t.quotes.some((q) => q.ok));
  const form = f.isFounder && okT.length ? `<form id="firmBuyForm" class="firm-form">
      <div class="row2"><div class="field"><label for="fbTarget">Kaufziel</label><select id="fbTarget">${okT.map((t) => `<option value="${esc(t.symbol)}">${esc(t.name)} (${esc(t.symbol)})</option>`).join('')}</select></div>
      <div class="field"><label for="fbPrem">Aufschlag</label><select id="fbPrem">${[0, 0.1, 0.2, 0.3, 0.4, 0.5].map((x) => `<option value="${x}"${x === 0.2 ? ' selected' : ''}>${int(x * 100)} %</option>`).join('')}</select></div></div>
      <div class="row-actions"><button type="submit" class="btn">Kaufangebot abgeben …</button></div></form>` : '';
  const done = b.done.length ? `<h3 class="h4">Bisherige Zukäufe</h3><ul class="small firm-dec">${b.done.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.name)} für ${mio(x.total)} (${pc(x.prem ?? 0, 0)} Aufschlag, fairer Wert ${mio(x.fair)})</li>`).join('')}</ul>` : '';
  const integ = b.integ ? `<p class="small">Integration von ${esc(b.integ.name)}: noch ${int(b.integ.left)} Quartal(e) Synergien.</p>` : '';
  return `<div class="grid2">${card(`Zukäufe <span class="muted small">${int(b.used)} von ${int(b.perSeason)} je Saison</span>`, `
    ${status}
    <p class="small">Eine notierte Firma kann ein <b>Startup</b> (Mitspieler oder Rivale) oder eine <b>kleine Computerfirma</b> (Börsenwert bis ${mio(b.maxMcap)}) derselben oder einer benachbarten Branche kaufen. Der Preis ist ein Aufschlag auf den fairen Wert bzw. den Kurs. Das Startup muss zustimmen, danach prüft die Börsenaufsicht ${int(b.review)} Handelstag(e); bei einer Computerfirma entscheiden die Aktionäre, die dann Bargeld zum Angebotspreis erhalten.</p>
    <p class="small">Bezahlt wird aus der Kasse und mit Krediten: Bonität mindestens BB− (jetzt ${esc(b.rating ?? '–')}), Kaufpreis höchstens ${pc(b.maxPct, 0)} des eigenen Werts (${mio(b.value * b.maxPct)}), Verschuldung danach höchstens ${num(b.maxLev, 1)}-faches EBITDA. Der Aufschlag über dem fairen Wert ist bezahlter Firmenwert – er senkt den Wert eurer Firma; Synergien zeigen sich erst über zwei Quartale. Zwischen Freunden und Clan höchstens ${pc(b.friendMax, 0)} Aufschlag.</p>
    ${form}${integ}${done}${onlyFounder(f)}`, ' id="firmBuyCard"')}
    ${card('Kaufziele', list, ' id="firmBuyTargets"')}</div>`;
}

// ================================================================ Öffentlich: Unternehmensansicht und Porträt
/** Kasten in der Unternehmensansicht (trade.js) */
export function publicDepthHtml(d) {
  if (!d) return '';
  const parts = [];
  if (d.products?.length) parts.push(`<p class="small">Produkte: ${d.products.map((x) => `${esc(x.name)} (${esc(x.phase)})`).join(', ')}</p>`);
  if (d.share) parts.push(`<p class="small">Marktanteil in der Branche: <b>${pc(d.share.now)}</b>${d.share.rank ? `, Platz ${int(d.share.rank)} von ${int(d.share.n)}` : ''}</p>`);
  if (d.keys?.length) parts.push(`<p class="small muted">Führung: ${d.keys.map((k) => `${esc(k.name)} (${esc(k.title)})`).join(', ')}</p>`);
  if (d.buy?.pending) parts.push(`<p class="small">Zukauf: ${esc(d.buy.pending.name)} für ${mio(d.buy.pending.total)} – ${esc(d.buy.pending.status)}</p>`);
  if (d.miles?.length) parts.push(`<ul class="fd-badges" aria-label="Meilensteine">${d.miles.map((m) => `<li title="${esc(m.label)}">${art(m.art, { cls: 'fd-badge-art', label: m.label })}<span>${esc(m.label)}</span></li>`).join('')}</ul>`);
  return parts.length ? `<div class="fd-pub">${parts.join('')}</div>` : '';
}
/** Abschnitt im Firmenporträt (portrait.js übergibt seine Abschnittsfunktion) */
export function firmDepthSecHtml(d, sec) {
  const x = d?.firmDepth;
  if (!x) return '';
  const prods = x.products?.length ? `<ul class="prt-list">${x.products.map((p) => `<li><b>${esc(p.name)}</b> – ${esc(p.phase)}</li>`).join('')}</ul>` : '<p class="muted">Noch kein eigenes Produkt am Markt.</p>';
  const share = x.share ? `<p>Marktanteil in der Branche: <b>${pc(x.share.now)}</b>${x.share.rank ? ` (Platz ${int(x.share.rank)} von ${int(x.share.n)})` : ''}.</p>` : '';
  const keys = x.keys?.length ? `<p class="small">Führung: ${x.keys.map((k) => `${esc(k.name)} (${esc(k.title)})`).join(', ')}.</p>` : '';
  const miles = x.miles?.length ? `<h3 class="prt-h3">Meilensteine</h3><ul class="fd-badges">${x.miles.map((m) => `<li>${art(m.art, { cls: 'fd-badge-art', label: m.label })}<span>${esc(m.label)}</span></li>`).join('')}</ul>` : '';
  const buys = x.buy?.done?.length ? `<p class="small">Zukäufe: ${x.buy.done.map((b) => `${esc(b.name)} (${mio(b.total)})`).join(', ')}.</p>` : '';
  return sec('firm', 'Produkte und Markt', `${prods}${share}${keys}${buys}${miles}`, { sub: 'Spielerfirma' });
}

// ================================================================ Nach dem Zeichnen: Diagramm, Feier
let seenKey = null;
export function afterRender(f) {
  const d = f?.depth;
  if (!d) return;
  const cv = document.getElementById('fdShareChart');
  if (cv) {
    const h = d.share.hist;
    const pts = h.map((x, i) => ({ x: i, y: x.share * 100, day: x.day }));
    if (pts.length) pts.push({ x: pts.length, y: d.share.now * 100, day: null });
    paint(cv, lineChart([{ name: 'Marktanteil', color: 'var(--accent)', points: pts }], {
      yMin: 0, yFmt: (y) => `${num(Math.abs(y) < 0.05 ? 0 : y, 1)} %`, xTicks: pts.length ? [0, pts.length - 1] : undefined,
      xFmt: (i) => (pts[i]?.day != null ? `Tag ${int(pts[i].day)}` : 'jetzt'), hoverFmt: (p) => `${p.day != null ? `Tag ${int(p.day)}` : 'jetzt'}: ${num(p.y, 2)} %`,
      endLabel: pts.length > 1 ? `${num(pts.at(-1).y, 1)} %` : '', empty: 'Verlauf ab dem nächsten Quartalsbericht',
    }));
  }
  celebrateMiles(f);
}
/** neue Meilensteine einmal feiern (je Firma im Browser gemerkt) */
function celebrateMiles(f) {
  const k = `wibo.firmMiles.${f.id}`;
  let seen;
  try { seen = JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { seen = null; }
  const done = f.depth.miles.filter((m) => m.done);
  const today = S.market?.day ?? 0;
  const fresh = done.filter((m) => (seen ? !seen.includes(m.id) : today - (m.day ?? 0) <= 2));
  if (seenKey === k && !fresh.length) return;
  seenKey = k;
  try { localStorage.setItem(k, JSON.stringify(done.map((m) => m.id))); } catch { /* privat */ }
  // ein kurzer Moment statt eines Dialogs: Hinweis mit Bild, dazu ein leichter Funkenregen an der Meldung
  fresh.slice(0, 3).forEach((m, i) => setTimeout(() => {
    const el = toast(`${m.text} +${m.pts} Punkte in der Unternehmer-Rangliste.`, 'ok', { title: `Meilenstein: ${m.label}`, art: m.art, cls: 'firm-mile-toast', ms: 7000 });
    if (el) burstFrom(el, 'sparks', { n: 18, spread: 0.6 });
  }, i * 900));
}

// ================================================================ Ereignisse
export function initFirmDepth({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    const { id, name } = a.dataset;
    if (act === 'firmProdCare') { if (await ask({ title: `Relaunch von ${name}?`, text: `Kostet ${a.dataset.cost} aus der Firmenkasse und verlängert die Reife.`, ok: 'Relaunch' })) run('firmProduct', { op: 'care', id }, 'Relaunch gestartet.'); }
    else if (act === 'firmProdRename') {
      const v = await ask({ title: `${name} umbenennen`, text: '3 bis 40 Zeichen, ohne Zahlen, Links, echte Marken oder Orte. Der Name erscheint im Firmenporträt.', input: { label: 'Neuer Produktname', value: name }, ok: 'Umbenennen' });
      if (v && String(v).trim() && String(v).trim() !== name) run('firmProduct', { op: 'rename', id, name: String(v).trim() }, 'Produkt umbenannt.');
    }
    else if (act === 'firmKeyHire') { if (await ask({ title: `${name} einstellen?`, text: `Antrittsgeld ${a.dataset.fee} aus der Firmenkasse; das Gehalt mindert laufend das Gewinnniveau.`, ok: 'Einstellen' })) run('firmKey', { op: 'hire', id }, `${name} eingestellt.`); }
    else if (act === 'firmKeyFire') { if (await ask({ title: `Von ${name} trennen?`, text: `Die Abfindung (halbes Antrittsgeld${a.dataset.cost ? `: ${a.dataset.cost}` : ''}) geht aus der Firmenkasse; die Wirkung entfällt.`, ok: 'Trennen', danger: true })) run('firmKey', { op: 'fire', id }, 'Getrennt.'); }
    else if (act === 'firmKeyCounter') { if (await ask({ title: `Gegenangebot an ${name}?`, text: `Das Gehalt steigt um ${a.dataset.cost} je Quartal; die Loyalität steigt deutlich.`, ok: 'Gegenangebot' })) run('firmKey', { op: 'counter', id }, `${name} bleibt.`); }
    else if (act === 'firmKeyRelease') { if (await ask({ title: `${name} ziehen lassen?`, text: 'Die Person wechselt sofort; die Ablöse geht in die Firmenkasse, die Stelle ist wieder frei.', ok: 'Ziehen lassen', danger: true })) run('firmKey', { op: 'release', id }, 'Gewechselt.'); }
    else if (act === 'firmBuyAns') {
      const op = a.dataset.op;
      if (op === 'decline' || await ask({ title: 'Kaufangebot annehmen?', text: 'Nach der Prüfung durch die Börsenaufsicht wird der Kauf vollzogen: Alle Inhaber erhalten Bargeld, eure Firma geht in der Käuferin auf. Das lässt sich nicht zurücknehmen.', ok: 'Annehmen', danger: true })) run('firmBuy', { op }, op === 'accept' ? 'Angenommen – die Börsenaufsicht prüft.' : 'Abgelehnt.');
    } else if (act === 'firmBuyCancel') { if (await ask({ title: 'Kaufangebot zurückziehen?', text: 'Der Vorgang endet; der Zukauf für diese Saison bleibt frei.', ok: 'Zurückziehen', danger: true })) run('firmBuy', { op: 'cancel' }, 'Angebot zurückgezogen.'); }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id !== 'firmPoachForm' && t.id !== 'firmBuyForm') return;
    e.preventDefault();
    // Werte vor der Rückfrage festhalten (die Seite kann im Hintergrund neu zeichnen)
    if (t.id === 'firmPoachForm') {
      const v = $('#fkPoach')?.value ?? '';
      const label = $('#fkPoach')?.selectedOptions?.[0]?.textContent ?? '';
      if (!v) return;
      const [to, role] = v.split('|');
      if (await ask({ title: 'Abwerbeangebot machen?', text: `${label}. Die andere Firma kann ein Gegenangebot machen; geht die Person, zahlt ihr die Ablöse und ein höheres Gehalt.`, ok: 'Angebot machen' })) run('firmKey', { op: 'poach', to, role }, 'Angebot gesendet.');
    } else {
      const target = $('#fbTarget')?.value ?? '';
      const prem = Number($('#fbPrem')?.value ?? 0);
      const label = $('#fbTarget')?.selectedOptions?.[0]?.textContent ?? target;
      const tg = S.firmView?.firm?.buy?.targets?.find((x) => x.symbol === target);
      const q = tg?.quotes?.find((x) => Math.abs(x.prem - prem) < 1e-9);
      if (!target) return;
      if (tg && !q) { toast('Dieser Aufschlag ist für dieses Ziel nicht möglich.', 'err'); return; }
      const txt = `${label}: ${q ? `${mio(q.total)} (${num(q.price)} € je Aktie)` : `${int(prem * 100)} % Aufschlag`}. ${tg?.kind === 'ai' ? `Die Aktionäre entscheiden in der Annahmefrist (Chance etwa ${pc(q?.p ?? 0, 0)}).` : 'Das Startup muss zustimmen, dann prüft die Börsenaufsicht.'}${q && !q.ok ? ` Achtung: ${q.why}.` : ''}`;
      if (await ask({ title: 'Kaufangebot abgeben?', text: txt, ok: 'Angebot abgeben' })) run('firmBuy', { op: 'offer', target, prem }, 'Kaufangebot abgegeben.');
    }
  });
}
