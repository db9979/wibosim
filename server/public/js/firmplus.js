// Meine Firma, Paket „Strategie“: Bereich Strategie mit Verantwortung (Rating A–E), Ausland, Töchtern und Tarifrunde,
// dazu Kacheln im Cockpit und ein Abschnitt im öffentlichen Firmenporträt. Regeln auf dem Server (firmplus.js und
// firmesg.js, firmabroad.js, firmsubs.js, firmlabor.js); hier nur Darstellung und Rückfragen.
import { ask } from './ui.js';
import { S } from './state.js';
import { esc, int, num, frac, tdIn, plural } from './util.js';
import { dayLbl } from './days.js';
import { mio, sMio, card, help, kEur, levelE } from './firmfmt.js';

export const PLUS_SUBS = [['verantwortung', 'Verantwortung'], ['tarif', 'Tarifrunde'], ['ausland', 'Ausland'], ['toechter', 'Töchter']];
const pc = (x, d = 0) => frac(x, d);
const pP = (x) => `${num(x, 1)} %`;   // Prozentwerte, die schon in Prozent vorliegen (Tarif)
const dis = (f) => (f.isFounder ? '' : ' disabled');
const founderNote = (f) => (f.isFounder ? '' : '<p class="note small">Entscheidungen trifft der Gründer (Vorstand); Mitgründer sehen alles mit.</p>');
const LETTER_CLS = { A: 'up', B: 'up', C: '', D: 'down', E: 'down' };
const letter = (L, big = false) => `<span class="fpl-letter fpl-${esc(L)}${big ? ' big' : ''}" aria-label="Rating ${esc(L)}">${esc(L)}</span>`;
const sgn = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), d)}`;
const bar = (v, max = 20) => { const w = Math.min(100, Math.abs(v) / max * 50); return `<span class="fpl-bar" aria-hidden="true"><i class="${v >= 0 ? 'pos' : 'neg'}" style="${v >= 0 ? `left:50%;width:${w}%` : `right:50%;width:${w}%`}"></i></span>`; };

// ================================================================ Cockpit-Kacheln
// Paket 2: die früheren Strategie-Reiter liegen jetzt unter Vorstand, Personal und Wachstum & Berichte
const TILE_PATH = { verantwortung: 'vorstand/verantwortung', tarif: 'personal/tarif', ausland: 'berichte/ausland', toechter: 'berichte/ausland#toechter' };
export function plusTilesHtml(f) {
  const x = f.plus;
  if (!x) return '';
  const t = (k, label, big, small, cls = '') => `<button type="button" class="firm-tile${cls ? ` ${cls}` : ''}" data-act="firmTab" data-tab="${TILE_PATH[k]}"><small>${esc(label)}</small><b>${big}</b><span>${small}</span></button>`;
  const out = [];
  if (x.esg) out.push(t('verantwortung', 'Verantwortung', `Rating ${esc(x.esg.letter)}`, `Ziel ${esc(x.esg.targetLetter)} · ${x.esg.target > x.esg.score ? 'steigt' : x.esg.target < x.esg.score ? 'fällt' : 'stabil'}`, x.esg.letter === 'E' ? 'alert' : ''));
  if (x.labor) out.push(t('tarif', 'Tarifrunde', x.labor.round ? pP(x.labor.round.demand) : x.labor.nextIn > 0 ? `in ${int(x.labor.nextIn)} T.` : 'bald', x.labor.round ? `gefordert · noch ${int(Math.max(0, x.labor.round.left))} T.` : x.labor.last ? `zuletzt ${pP(x.labor.last.w)}` : 'einmal im Jahr', x.labor.round ? 'alert' : ''));
  if (x.abroad?.markets?.length) out.push(t('ausland', 'Ausland', x.abroad.markets.length === 1 ? '1 Land' : `${int(x.abroad.markets.length)} Länder`, `Auslandsanteil ${pc(x.abroad.foreignShare, 1)}`));
  if (x.subs?.subs?.length) out.push(t('toechter', 'Töchter', int(x.subs.subs.length), `${pc(1 - x.subs.seg.rows[0].share)} des Konzerngewinns`));
  return out.join('');
}

// ================================================================ Bereich Strategie
export function plusTabHtml(f, k) {
  const x = f.plus;
  if (!x) return '<p class="muted">Diese Bereiche sind derzeit abgeschaltet.</p>';
  if (k === 'tarif') return x.labor ? `<div class="grid2">${laborHtml(f, x.labor)}${councilHtml(x.labor)}</div>` : off('Die Tarifrunde');
  if (k === 'ausland') return x.abroad ? `<div class="grid2">${marketsHtml(f, x.abroad)}${countriesHtml(f, x.abroad)}</div>` : off('Die Auslandsexpansion');
  if (k === 'toechter') return x.subs ? `<div class="grid2">${groupHtml(f, x.subs)}${subsHtml(f, x.subs)}</div>` : off('Die Holding');
  return x.esg ? `<div class="grid2">${esgHtml(f, x.esg)}${umbauHtml(f, x.esg)}${reportHtml(f, x.esg)}</div>` : off('Das Verantwortungs-Rating');
}
const off = (what) => `<div class="grid2">${card('fplOff', 'Abgeschaltet', `<p class="muted">${esc(what)} ist derzeit von der Spielleitung abgeschaltet.</p>`)}</div>`;

// ---------------------------------------------------------------- Verantwortung
function esgHtml(f, e) {
  const parts = e.parts.map((p) => `<li><span>${esc(p.label)}</span>${bar(p.v)}<b class="${p.v >= 0 ? 'up' : 'down'}">${sgn(p.v)}</b></li>`).join('');
  const hist = e.hist?.length ? `<p class="small muted">Verlauf: ${e.hist.slice().reverse().map((h) => `${esc(h.letter)}`).join(' → ')}</p>` : '';
  const eff = [
    `Förderprogramme: ${e.subsidyK === 0 ? '<b class="down">kein Zugang</b>' : e.subsidyK === 1 ? 'normal' : `<b class="${e.subsidyK > 1 ? 'up' : 'down'}">${sgn((e.subsidyK - 1) * 100, 0)} %</b>`}`,
    `Bewerber für Führungsposten: ${e.letter === 'A' ? '<b class="up">stärker und günstiger</b>' : e.letter === 'D' ? '<b class="down">schwächer</b>' : e.letter === 'E' ? '<b class="down">schwächer und teurer</b>' : 'üblich'}`,
    e.fund ? `Grünfonds Waldmark: ${esc(e.fund.side)}${e.fund.pct ? ` (hält ${pc(e.fund.pct, 1)} der Aktien)` : ''}` : '',
    `Ansehen in der Bevölkerung: ${e.image >= 0.15 ? 'gut' : e.image <= -0.15 ? '<b class="down">schlecht</b>' : 'neutral'}${e.boycottP > 0 ? ` · <b class="down">Boykott-Risiko ${pc(e.boycottP)} je Monat</b>` : ''}`,
  ].filter(Boolean).map((t) => `<li>${t}</li>`).join('');
  return card('fplEsg', 'Verantwortungs-Rating', `
    <div class="fpl-head">${letter(e.letter, true)}<div><b>${int(e.score)} von 100</b><small class="block muted">Ziel aus euren Taten: ${int(e.target)} (${esc(e.targetLetter)}) – das Rating nähert sich je Quartal um ${pc(e.speed)} an.</small></div></div>
    <ul class="fpl-parts plain" aria-label="Bestandteile des Ziels">${parts}</ul>${hist}
    <h3 class="h4">Wirkung</h3><ul class="small fpl-eff">${eff}</ul>
    ${help('Ziel = 50 + Energie (Bedarf der Branche, nachhaltiger Umbau, Absicherung von Strom, Gas, Öl) + Belegschaft (Stimmung, Lohn, Fluktuation) + Krisen, Tarifrunde und Glaubwürdigkeit (klingen je Quartal ab). A ab 75, B ab 60, C ab 45, D ab 30, darunter E. Das Rating wirkt nur über Zahlen und bestehende Mechaniken: Förderbetrag, Bewerberliste, Boykott (vorübergehend weniger Gewinn) und Käufe des Grünfonds über das Orderbuch – nie direkt auf den Kurs.')}`);
}
function umbauHtml(f, e) {
  const btns = e.umbau.map((u) => `<button type="button" class="btn small" data-act="fplUmbau" data-size="${esc(u.id)}" data-label="${esc(u.label)}" data-cost="${esc(mio(u.cost))}"${e.umbauDone || !f.isFounder ? ' disabled' : ''}>${esc(u.label)}: ${mio(u.cost)}</button>`).join('');
  const pay = e.pay?.length ? `<p class="small">Wirkt noch: ${e.pay.map((p) => `${esc(p.label)} ab Quartal ${int(p.due)} (${kEur(p.k, { d: 2 })})`).join(', ')}</p>` : '';
  return card('fplUmbau', 'Nachhaltig umbauen', `
    <p class="small">Effizientere Anlagen, Ökostrom, Wärmerückgewinnung: kostet heute Marge aus dem Quartalsbudget und senkt in etwa zwei Quartalen dauerhaft die Energiekosten – in energiehungrigen Branchen mehr. Je Quartal ein Umbau; die Punkte im Rating halten nur, wenn ihr dranbleibt.</p>
    <p class="small muted">Umbau-Punkte im Rating: ${int(e.green)} von 40</p>
    <div class="row-actions">${btns}</div>${e.umbauDone ? '<p class="small muted">In diesem Quartal schon umgebaut.</p>' : ''}${pay}${founderNote(f)}`);
}
function reportHtml(f, e) {
  const claim = e.claim ? `<p class="note small"><b>Offensiver Bericht läuft:</b> Die Firma nennt sich Vorreiter – ${e.claim.gap >= 10 ? `<span class="down">das Rating liegt ${int(e.claim.gap)} Punkte darunter. Eine öffentliche Krise oder eine Prüfung der Verbraucherzentrale kann das aufdecken.</span>` : 'die Lücke zum Rating ist klein.'}</p>` : '';
  return card('fplReport', 'Nachhaltigkeitsbericht', `
    <p class="small">Einmal je Quartal. <b>Sachlich</b>: Glaubwürdigkeit der Angaben steigt, bei gutem Rating etwas Marke. <b>Offensiv</b>: mehr Marke und weniger Boykott-Risiko – aber liegt die Behauptung weit über dem Rating, droht der Vorwurf des Greenwashings (Ansehen, Marke, Glaubwürdigkeit und Rating sinken).</p>
    <p class="small">Glaubwürdigkeit der Angaben: <b>${int(e.cred)} von 100</b>${e.exposed ? ` · <span class="down">${int(e.exposed)}× Greenwashing aufgedeckt</span>` : ''}</p>${claim}
    <div class="row-actions"><button type="button" class="btn small" data-act="fplReport" data-tone="sachlich"${e.reportDone || !f.isFounder ? ' disabled' : ''}>Sachlich berichten</button><button type="button" class="btn small ghost" data-act="fplReport" data-tone="offensiv" data-gap="${int(Math.max(0, 75 - e.score))}"${e.reportDone || !f.isFounder ? ' disabled' : ''}>Offensiv berichten</button></div>
    ${e.reportDone ? '<p class="small muted">Bericht für dieses Quartal veröffentlicht.</p>' : ''}`);
}

// ---------------------------------------------------------------- Tarifrunde
function laborHtml(f, L) {
  const r = L.round;
  const d = r ?? L.preview;
  const parts = d?.parts?.length ? `<ul class="fpl-parts plain" aria-label="Bestandteile der Forderung">${d.parts.map((p) => `<li><span>${esc(p.label)}</span>${bar(p.v, 4)}<b>${sgn(p.v)} %</b></li>`).join('')}</ul>` : '';
  if (!r) {
    return card('fplLabor', 'Tarifrunde', `
      <p>Nächste Runde: <b>${esc(dayLbl(L.next, { wd: true, year: false }))}</b> (${L.nextIn > 0 ? tdIn(L.nextIn) : 'demnächst'}).</p>
      <p class="small">Stand heute würde die Gewerkschaft etwa <b>${pP(d.demand)}</b> fordern; neutral (in den Zahlen schon enthalten) ist ein Abschluss in Höhe der Inflation von ${pP(d.neutral)}.</p>${parts}
      ${help(`Einmal im Jahr. Jeder Prozentpunkt über der Inflation kostet dauerhaft ${levelE() ? `etwa ${mio((L.costK / 100) * levelE())} Gewinn je Quartal (${num(L.costK, 2)} % des Quartalsgewinns)` : `${num(L.costK, 2)} % des Quartalsgewinns`}. Angebote: annehmen, Kompromiss (meist angenommen) oder hart bleiben (Warnstreik wahrscheinlich). Danach nachbessern, Schlichtung (bindend, kleine Gebühr) oder Streik. Ein Streik kostet Produktion (${mio(L.strikeLoss[0])} bis ${mio(L.strikeLoss[1])}), verzögert Projekte, senkt Stimmung und Verantwortungs-Rating – notiert ist er eine Insiderinformation mit Ad-hoc-Pflicht. Ohne Antwort entscheidet eine Zwangsschlichtung (${mio(L.forceFee)}).`)}`);
  }
  const opts = L.options.map((o) => `<li class="fpl-opt"><div><b>${esc(o.label)}</b> – Löhne +${pP(o.w)}<small class="block muted">${esc(o.short)} · Gewinn ${sMio(-o.perQ)} je Quartal <span>(${o.level <= 0 ? '−' : '+'}${num(Math.abs(o.level) * 100, 2)} %)</span>${o.p < 1 ? ` · Annahme etwa ${pc(o.p)}` : ''}${o.fee ? ` · Gebühr ${mio(o.fee)}` : ''}</small></div>
    <button type="button" class="btn small${o.id === 'hart' ? ' ghost' : ''}" data-act="fplLabor" data-choice="${esc(o.id)}" data-label="${esc(o.label)}" data-w="${esc(pP(o.w))}" data-p="${esc(pc(o.p))}"${dis(f)}>Wählen</button></li>`).join('');
  return card('fplLabor', `Tarifrunde: ${r.stage === 'offen' ? 'Forderung' : 'nach dem Warnstreik'}`, `
    <p><b>Die Gewerkschaft fordert ${pP(r.demand)}</b> (Inflation ${pP(r.infl)}, neutral ${pP(r.neutral)})${r.offer != null ? ` – euer Angebot von ${pP(r.offer)} wurde abgelehnt` : ''}.</p>
    ${r.story?.text ? `<blockquote class="fpl-quote small">${esc(r.story.text)}</blockquote>` : ''}${parts}
    <p class="small ${r.left <= 1 ? 'down' : ''}">Frist: ${esc(dayLbl(r.due, { wd: true, year: false }))} (${r.left <= 0 ? 'heute' : `noch ${int(r.left)} Handelstag${r.left === 1 ? '' : 'e'}`}) – sonst Zwangsschlichtung.</p>
    <ul class="plain fpl-opts">${opts}</ul>${founderNote(f)}`);
}
function councilHtml(L) {
  const HOW = { einigung: 'Einigung', hart: 'hartes Angebot angenommen', schlichtung: 'Schlichterspruch', streik: 'Streik, dann Einigung' };
  const hist = L.hist?.length ? `<ul class="small firm-dec">${L.hist.map((h) => `<li>${esc(dayLbl(h.day, { year: false }))}: +${pP(h.w)} (${esc(HOW[h.how] ?? h.how)}, Forderung ${pP(h.demand)})${h.note ? ` – ${esc(h.note)}` : ''}</li>`).join('')}</ul>` : '<p class="small muted">Noch keine Tarifrunde.</p>';
  return card('fplCouncil', 'Betriebsrat und Belegschaft', `
    <p class="small">Vertrauen des Betriebsrats: <b>${int(L.trust)} von 100</b> – höher heißt: Kompromisse werden eher angenommen.</p>
    <p class="small">Fluktuation: <b>${pc(L.turnover, 0)}</b> im Jahr${L.turnover > 0.1 ? ' <span class="down">(über 10 %: Einarbeitung kostet je Quartal)</span>' : ''}${L.strikes ? ` · ${int(L.strikes)} ${plural(L.strikes, 'Streik', 'Streiks')} in Tarifrunden` : ''}</p>
    <h3 class="h4">Abschlüsse</h3>${hist}`);
}

// ---------------------------------------------------------------- Ausland
function marketsHtml(f, a) {
  const rows = a.markets.map((m) => `<li class="fpl-mkt">
      <div><b>${esc(m.name)}</b> <span class="badge-s">${['Anlauf', 'Aufbau', 'etabliert'][m.stage] ?? 'etabliert'} · ${pc(m.ramp)}</span>${m.tariff ? ` <span class="badge-s halt">Zölle −${pc(m.tariff.k)}</span>` : ''}
      <small class="block muted">Umsatz ${a.revQ ? `etwa ${mio(m.rev * a.revQ)} je Quartal (${pc(m.rev, 1)})` : `Anteil ${pc(m.rev, 1)}`} · Gewinn ${sMio(m.gainE)} je Quartal${m.gainE > 0 && m.cost > 0 ? ` · Eintritt ${mio(m.cost)} ${m.cost / m.gainE > 40 ? 'rechnet sich erst nach über zehn Jahren' : `nach etwa ${int(Math.ceil(m.cost / m.gainE))} Quartalen herein`}` : ''} · ${esc(m.code)} ${num(m.rate, 3)} (Bezug ${num(m.ref, 3)})${m.fxSum ? ` · Wechselkurs bisher ${sMio(m.fxSum)}` : ''}</small>
      <small class="block">${m.hedge ? `Abgesichert zu ${num(m.hedge.rate, 3)}, noch ${int(Math.max(0, m.hedge.left))} ${plural(Math.max(0, m.hedge.left), 'Quartal', 'Quartale')}` : `<span class="muted">nicht abgesichert</span> – Gebühr etwa ${mio(m.hedgeFee)} je Quartal`}</small></div>
      <div class="row-actions">${m.hedge ? '' : `<button type="button" class="btn small ghost" data-act="fplHedge" data-id="${esc(m.id)}" data-name="${esc(m.name)}" data-cur="${esc(m.cur)}" data-fee="${esc(mio(m.hedgeFee))}"${dis(f)}>Absichern</button>`}<button type="button" class="btn small ghost danger" data-act="fplLeave" data-id="${esc(m.id)}" data-name="${esc(m.name)}" data-exit="${esc(mio(m.exit))}" data-cost="${esc(mio(m.cost))}"${dis(f)}>Rückzug</button></div></li>`).join('');
  return card('fplMarkets', `Auslandsmärkte <span class="muted small">${int(a.markets.length)} von ${int(a.max)}</span>`, `
    ${a.markets.length ? `<p class="small">Auslandsanteil am Umsatz: <b>${a.revQ ? `${mio(a.foreignShare * a.revQ)} je Quartal` : pc(a.foreignShare, 1)}</b>${a.revQ ? ` (${pc(a.foreignShare, 1)})` : ''}${a.pressure > 0.2 ? ` · <span class="down">Zolldruck ${pc(a.pressure)}</span>` : ''}</p><ul class="plain fpl-list">${rows}</ul>` : `<p class="muted small">Noch kein Auslandsmarkt.${a.minReports ? ` Eintritt ab ${int(a.minReports)} Quartalsberichten.` : ''}</p>`}
    ${a.log?.length ? `<h3 class="h4">Zuletzt</h3><ul class="small firm-dec">${a.log.slice(0, 4).map((x) => `<li>${esc(dayLbl(x.day, { year: false }))}: ${esc(x.what)} ${sMio(x.v)}</li>`).join('')}</ul>` : ''}
    ${help('Markteintritt aus dem Quartalsbudget, Anlauf über drei Quartalsberichte (30 → 70 → 100 %). Die Marge im Ausland ist kleiner als zu Hause; dazu ein kleiner Wachstumsimpuls. Der Wechselkurs verschiebt je Quartal den Auslandsgewinn – eine Absicherung schreibt ihn gegen eine Gebühr fest. Zölle eines Nachbarlands senken die Wirkung, solange sie gelten. Rückzug: Abfindung, die Wirkung fällt weg, Wiedereintritt erst nach vier Quartalen.')}${founderNote(f)}`);
}
const spark = (h) => {
  if (!h?.length) return '';
  const lo = Math.min(...h), hi = Math.max(...h), w = 80, ht = 22;
  const pts = h.map((v, i) => `${(i / Math.max(1, h.length - 1) * w).toFixed(1)},${(ht - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * ht).toFixed(1)}`).join(' ');
  return `<svg class="fpl-spark" viewBox="0 0 ${w} ${ht}" width="${w}" height="${ht}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
};
function countriesHtml(f, a) {
  const rows = a.countries.map((c) => `<li class="fpl-mkt">
      <div><b>${esc(c.name)}</b>${c.inside ? ' <span class="badge-s">aktiv</span>' : ''}${c.tariff ? ` <span class="badge-s halt">Zölle bis ${esc(dayLbl(c.tariff.until, { year: false }))}</span>` : ''}
      <small class="block muted">${esc(c.text)}</small>
      <small class="block">${esc(c.cur)}: ${num(c.rate, 3)} ${spark(c.hist)} · Schwankung ${pc(c.vol, 0)} je Quartal · Zollrisiko ${pc(c.tariffRisk, 0)}</small>
      <small class="block">Eintritt ${mio(c.cost)} · bei voller Wirkung etwa ${sMio(c.gainFull)} Gewinn je Quartal${c.gainFull > 0 && c.cost > 0 ? ` · ${c.cost / c.gainFull > 40 ? 'rechnet sich erst nach über zehn Jahren' : `Eintritt nach etwa ${int(Math.ceil(c.cost / c.gainFull + 2))} Quartalen wieder herein (mit Anlauf)`}` : ''}${c.blocked ? ` · <span class="down">${esc(c.blocked)}</span>` : ''}</small></div>
      ${c.inside ? '' : `<div class="row-actions"><button type="button" class="btn small" data-act="fplEnter" data-id="${esc(c.id)}" data-name="${esc(c.name)}" data-cost="${esc(mio(c.cost))}"${!a.canEnter || c.blocked || !f.isFounder ? ' disabled' : ''}>Eintreten</button></div>`}</li>`).join('');
  return card('fplCountries', 'Nachbarländer', `<ul class="plain fpl-list">${rows}</ul>${a.canEnter ? '' : '<p class="small muted">Gerade kein Eintritt möglich (Höchstzahl, ein Eintritt je Quartal oder zu wenige Quartalsberichte).</p>'}`);
}

// ---------------------------------------------------------------- Töchter
function groupHtml(f, x) {
  const s = x.seg;
  const rows = s.rows.map((r) => `<tr${r.core ? ' class="fpl-core"' : ''}><td>${esc(r.name)}${r.listed ? ` <small class="muted">(${esc(r.listed.symbol)}, ${pc(r.listed.keep)} gehalten)</small>` : ''}</td><td class="num">${pc(r.share, 1)}</td><td class="num">${mio(r.E)}</td><td class="num">${mio(r.eq)}</td></tr>`).join('');
  return card('fplGroup', 'Konzern und Segmente', `
    <div class="scroll-x"><table class="mini-t"><thead><tr><th>Segment</th><th class="num">Anteil</th><th class="num">Gewinn/Q.</th><th class="num">Eigenkapital</th></tr></thead>
    <tbody>${rows}<tr class="fpl-sum"><td><b>Konzern</b></td><td class="num">100 %</td><td class="num"><b>${mio(s.total.E)}</b></td><td class="num">${mio(s.total.eq)}</td></tr></tbody></table></div>
    ${help('Töchter sind voll in den Konzernzahlen enthalten – die Segmente ergeben genau den Konzern, nichts wird doppelt gezählt. Nach einem Teilbörsengang gehört den Minderheiten ihr Teil des Tochtergewinns; er ist im Gewinn der Mutter schon abgezogen.')}`);
}
function subsHtml(f, x) {
  if (!x.subs.length) {
    return card('fplSubs', 'Tochterfirmen', `<p class="small">Noch keine Tochter. Beim Zukauf (Finanzen → Finanzierung → Zukäufe) könnt ihr die gekaufte Firma <b>als Tochter führen</b> statt sie zu integrieren: kaum Integrationskosten (${pc(x.integK)} der üblichen), keine Synergien, Produkte und Standorte bleiben in der Tochter. ${x.listed ? '' : 'Zukaufen kann eine Firma erst nach dem Börsengang.'}</p>`);
  }
  const list = x.subs.map((s) => {
    const acts = [];
    if (s.status === 'aktiv') {
      acts.push(`<label class="small">Budgetanteil <select data-act-change="fplSubBudget" data-id="${esc(s.id)}"${dis(f)}>${x.pcts.map((p) => `<option value="${p}"${p === s.budgetPct ? ' selected' : ''}>${p} %</option>`).join('')}</select></label>`);
      acts.push(`<button type="button" class="btn small ghost" data-act="fplSubSell" data-id="${esc(s.id)}" data-name="${esc(s.name)}" data-est="${esc(mio(s.sellEst))}"${s.canSell && f.isFounder ? '' : ' disabled'}>Verkaufen</button>`);
      if (x.listed) {
        acts.push(`<button type="button" class="btn small ghost" data-act="fplSubSpin" data-id="${esc(s.id)}" data-name="${esc(s.name)}"${s.canExit && s.spinOk && f.isFounder ? '' : ' disabled'}>Abspalten</button>`);
        acts.push(`<button type="button" class="btn small ghost" data-act="fplSubCarve" data-id="${esc(s.id)}" data-name="${esc(s.name)}"${s.canExit && f.isFounder ? '' : ' disabled'}>Teilbörsengang</button>`);
      }
    } else if (s.status === 'boerse' && s.listed) acts.push(`<button type="button" class="btn small ghost" data-act="fplSubStake" data-id="${esc(s.id)}" data-name="${esc(s.name)}" data-val="${esc(mio(s.listed.value ?? 0))}"${dis(f)}>Restanteil verkaufen${s.listed.value ? ` (${mio(s.listed.value)})` : ''}</button>`);
    return `<li class="fpl-sub"><div><b>${esc(s.name)}</b> <span class="badge-s">${esc(s.statusText)}</span>
      <small class="block muted">${pc(s.share, 1)} des Konzerngewinns · seit ${int(s.heldQ)} ${plural(s.heldQ, 'Quartal', 'Quartalen')}${s.invested ? ` · investiert ${mio(s.invested)}` : ''}${s.pending ? ' · Ertrag kommt mit dem nächsten Bericht' : ''}${s.from?.prods?.length ? ` · Produkte: ${esc(s.from.prods.join(', '))}` : ''}</small>
      ${s.budgetPct ? `<small class="block">Nächstes Quartal: ${mio(s.budgetNext)} aus dem Budget</small>` : ''}</div>
      <div class="row-actions">${acts.join('')}</div></li>`;
  }).join('');
  return card('fplSubs', 'Tochterfirmen', `<ul class="plain fpl-list">${list}</ul>
    ${x.log?.length ? `<h3 class="h4">Verlauf</h3><ul class="small firm-dec">${x.log.slice(0, 5).map((l) => `<li>${esc(dayLbl(l.day, { year: false }))}: ${esc(l.name)} ${esc(l.what)}${l.v ? ` (${sMio(l.v)})` : ''}</li>`).join('')}</ul>` : ''}
    ${help('Budgetanteil: so viel Prozent des Quartalsbudgets fließt mit jedem Bericht in die Tochter; ihr Gewinn steigt ein Quartal später im Mittel um etwa das, was es kostet (mit Streuung). Verkauf frühestens nach einem Quartal, etwa zum fairen Anteil am Konzernwert mit kleinem Abschlag. Abspaltung (bis 50 % des Konzerns) und Teilbörsengang frühestens nach zwei Quartalen und nur an der Börse: Bei der Abspaltung bekommen alle Aktionäre – auch die Gründergruppe ins Depot – Aktien der Tochter. Beim Teilbörsengang gehen 25–50 % an die Börse, der Erlös in die Kasse; den Rest verkauft die Mutter später höchstens zum inneren Wert.')}${founderNote(f)}`);
}

// ================================================================ Öffentliches Firmenporträt
export function plusPubHtml(f, sec) {
  const x = f.plus;
  if (!x) return '';
  const parts = [];
  if (x.esg) parts.push(`<div class="fpl-head">${letter(x.esg.letter)}<div><b>Verantwortungs-Rating ${esc(x.esg.letter)}</b><small class="block muted">Glaubwürdigkeit der Angaben ${int(x.esg.cred)} von 100${x.esg.claim ? ` · Selbstauskunft: ${esc(x.esg.claim)}` : ''}${x.esg.exposed ? ` · <span class="down">${int(x.esg.exposed)}× Greenwashing-Vorwurf</span>` : ''}${x.esg.boycotts ? ` · ${int(x.esg.boycotts)} ${plural(x.esg.boycotts, 'Boykott', 'Boykotte')}` : ''}</small>${x.esg.fund ? `<small class="block">${esc(x.esg.fund)}</small>` : ''}</div></div>`);
  if (x.labor?.last || x.labor?.open) parts.push(`<p class="small">Tarif: ${x.labor.open ? `Runde läuft (Forderung ${pP(x.labor.open.demand)}${x.labor.open.stage === 'warnstreik' ? ', Warnstreik' : ''})` : `zuletzt +${pP(x.labor.last.w)} (${esc({ einigung: 'Einigung', hart: 'hartes Angebot', schlichtung: 'Schlichtung', streik: 'nach Streik' }[x.labor.last.how] ?? x.labor.last.how)})`}</p>`);
  if (x.abroad) parts.push(`<p class="small">Ausland: ${esc(x.abroad.countries.join(', '))} · Auslandsanteil ${pc(x.abroad.foreignShare, 1)}</p>`);
  if (x.subs) parts.push(`<p class="small">Töchter: ${x.subs.subs.map((s) => `${esc(s.name)} (${pc(s.share)}${s.symbol ? `, ${esc(s.symbol)}` : ''})`).join(', ')}</p>`);
  if (!parts.length) return '';
  const body = parts.join('');
  return typeof sec === 'function' ? sec('plus', 'Verantwortung und Strategie', body) : `<div class="fd-pub">${body}</div>`;
}

// ================================================================ Aktionen
export function initFirmPlus({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="fpl"]');
    if (!a || a.disabled) return;
    const d = a.dataset;
    switch (d.act) {
      case 'fplUmbau': if (await ask({ title: `${d.label}?`, text: `Kostet ${d.cost} aus dem Quartalsbudget. Die Energiekosten sinken in etwa zwei Quartalen dauerhaft; das Rating steigt verzögert.`, ok: 'Umbauen' })) run('firmEsg', { op: 'umbau', size: d.size }, `${d.label} beschlossen.`); break;
      case 'fplReport': {
        const off = d.tone === 'offensiv';
        if (await ask({ title: off ? 'Offensiv berichten?' : 'Sachlich berichten?', text: off ? `Die Firma nennt sich „Vorreiter“. ${Number(d.gap) >= 10 ? `Das Rating liegt ${d.gap} Punkte unter dem, was ein Vorreiter bräuchte – eine öffentliche Krise oder eine Prüfung kann das als Greenwashing aufdecken.` : 'Das Rating trägt die Aussage.'}` : 'Nüchterner Bericht: Die Glaubwürdigkeit der Angaben steigt.', ok: 'Veröffentlichen', danger: off && Number(d.gap) >= 10 })) run('firmEsg', { op: 'bericht', tone: d.tone }, 'Nachhaltigkeitsbericht veröffentlicht.');
        break;
      }
      case 'fplLabor': if (await ask({ title: `„${d.label}“?`, text: `Löhne +${d.w}${d.p && d.p !== '100 %' ? `, Annahme etwa ${d.p} – sonst Warnstreik bzw. Streik` : ''}. Der Abschluss wirkt dauerhaft auf Marge und Stimmung.`, ok: d.label, danger: d.choice === 'hart' })) run('firmLabor', { choice: d.choice }, () => { const l = S.firmView?.firm?.plus?.labor; return l?.round ? (l.round.stage === 'warnstreik' ? 'Abgelehnt – Warnstreik. Jetzt nachbessern, schlichten oder hart bleiben.' : 'Angebot abgegeben.') : l?.last ? `Tarifabschluss: +${pP(l.last.w)}.` : 'Entschieden.'; }); break;
      case 'fplEnter': if (await ask({ title: `Markteintritt ${d.name}?`, text: `Kostet ${d.cost} aus dem Quartalsbudget. Das Geschäft läuft über drei Quartalsberichte an; Wechselkurs und Zölle wirken auf den Auslandsgewinn.`, ok: 'Eintreten' })) run('firmAbroad', { op: 'enter', id: d.id }, `Markteintritt ${d.name} beschlossen.`); break;
      case 'fplLeave': if (await ask({ title: `Rückzug aus ${d.name}?`, text: `Abfindungen ${d.exit}; die Eintrittskosten (${d.cost}) sind verloren, die Auslandswirkung fällt weg. Wiedereintritt erst nach vier Quartalen.`, ok: 'Zurückziehen', danger: true })) run('firmAbroad', { op: 'leave', id: d.id }, `Rückzug aus ${d.name}.`); break;
      case 'fplHedge': {
        const q = await ask({ title: `${d.cur} absichern?`, text: `Gebühr etwa ${d.fee} je Quartal, sofort für die ganze Laufzeit. Der Kurs ist dann festgeschrieben – Gewinne und Verluste aus dem Wechselkurs entfallen.`, input: { label: 'Laufzeit in Quartalen (1–4)', value: '2' }, ok: 'Absichern' });
        if (q) run('firmAbroad', { op: 'hedge', id: d.id, quarters: Math.max(1, Math.min(4, Math.round(Number(q) || 2))) }, `${d.cur} abgesichert.`);
        break;
      }
      case 'fplSubSell': if (await ask({ title: `${d.name} verkaufen?`, text: `Ein Finanzinvestor zahlt etwa ${d.est} (fairer Anteil am Konzernwert mit kleinem Abschlag, mit Streuung). Das Segment fällt aus den Konzernzahlen.`, ok: 'Verkaufen', danger: true })) run('firmSubs', { op: 'sell', id: d.id }, `${d.name} verkauft.`); break;
      case 'fplSubSpin': if (await ask({ title: `${d.name} abspalten?`, text: 'Die Tochter kommt als eigene Aktie an die Börse; alle Aktionäre bekommen je nach Bezugsverhältnis Tochteraktien, die Gründergruppe ins Depot. Der Kurs der Mutter sinkt am Stichtag um den Wert der Tochter.', ok: 'Abspaltung ankündigen', danger: true })) run('firmSubs', { op: 'spinoff', id: d.id }, `Abspaltung von ${d.name} angekündigt.`); break;
      case 'fplSubCarve': {
        const k = await ask({ title: `Teilbörsengang ${d.name}`, text: 'Wie viel behält die Mutter? 50, 60 oder 75 % – der Rest geht an die Börse, der Erlös in die Kasse. Scheitert die Zeichnung, bleibt die Tochter im Konzern.', input: { label: 'Anteil der Mutter in % (50, 60 oder 75)', value: '60' }, ok: 'Teilbörsengang ankündigen' });
        if (k) run('firmSubs', { op: 'carve', id: d.id, keep: Number(k) / 100 }, `Teilbörsengang von ${d.name} angekündigt.`);
        break;
      }
      case 'fplSubStake': if (await ask({ title: `Restanteil an ${d.name} verkaufen?`, text: `Zum Börsenkurs, höchstens zum inneren Wert, 3 % Abschlag (etwa ${d.val}). Danach ist die Tochter nicht mehr im Konzern.`, ok: 'Verkaufen', danger: true })) run('firmSubs', { op: 'sellstake', id: d.id }, 'Restanteil verkauft.'); break;
      default: break;
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target.closest?.('[data-act-change="fplSubBudget"]');
    if (!t) return;
    run('firmSubs', { op: 'budget', id: t.dataset.id, pct: Number(t.value) }, `Budgetanteil ${t.value} % – fließt mit dem nächsten Quartalsbericht.`);
  });
}
export { LETTER_CLS };
