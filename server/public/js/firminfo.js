// Meine Firma: Überblick und Kommunikation – Terminkalender „Als Nächstes“ im Cockpit, Gründer-Coach und Zwischenstand
// unter „Note & Verlauf“, Gewinnbrücke als Wasserfall unter „Berichte“, „Kasse im Quartal“ unter Finanzen, Pressemitteilungen
// bei „Marke“ (Kunden & Vertrieb) und der öffentliche
// Teil (grobe Gewinnbrücke, Pressemitteilungen mit Meldeknopf) in der Unternehmensansicht. Die Zahlen rechnet der Server
// (src/firminfo.js); hier nur Darstellung und Formulare.
import { S } from './state.js';
import { request, on } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, frac } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { art, emptyArt } from './art.js';

import { illHtml, articleMotifPlan } from './art/ill.js';   // kleines Szenenbild je Pressemitteilung (Motivfoto, sonst gezeichnet)
import { firmPressArticle } from './art/motifspec.js';
import { mio, sMio, LBL } from './firmfmt.js';   // eine Skala für alle Firmenbeträge
const card = (title, body, extra = '') => `<div class="card"${extra}><h2 class="card-h">${title}</h2><div class="body">${body}</div></div>`;
const inDays = (n) => (n < 0 ? 'überfällig' : n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${int(n)} T.`);
const COACH_MAX = 4;
const LV_ICON = { warn: 'warn', hint: 'bulb', good: 'check' };
const LV_TEXT = { warn: 'Warnung', hint: 'Hinweis', good: 'Gut' };
let bridgeIdx = 0;   // gewähltes Quartal der Gewinnbrücke

// ================================================================ Übersicht: Termine, Coach, Zwischenstand
/** Kacheln für die Übersicht von „Meine Firma“ (nur Gründergruppe) */
export function overviewInfoHtml(f) {
  const x = f?.info;
  if (!x) return '';
  return `<div class="grid2 fi-grid">${calendarHtml(x)}${coachHtml(x)}</div>${monthlyHtml(f)}`;
}

const CAL_AREA = { crisis: 'geschaeft/lage', tender: 'geschaeft/lage', project: 'geschaeft/projekte', hedge: 'finanzen/finanzierung', subsidy: 'finanzen/finanzierung', bond: 'finanzen/finanzierung', agm: 'vorstand/hv', window: 'vorstand/kapitalmarkt', ipo: 'vorstand/sitzung', board: 'vorstand/aufsicht', report: 'berichte/quartale', supply: 'geschaeft/partner', iday: 'geschaeft/marke' };   // Paket 2: Pfade der sechs Bereiche (alte Schlüssel gehen weiter über die Aliase)
export function calendarHtml(x, max = 6) {
  const list = x.cal ?? [];
  if (!list.length) return card('Als Nächstes', emptyArt('calendar', 'Gerade stehen keine Fristen an.', { size: 'sm' }), ' id="firmCalCard"');
  const row = (c) => `<li class="fi-cal-i${c.level ? ` fi-${c.level}` : ''}">
      <span class="fi-cal-d"><b>${esc(inDays(c.in))}</b><small>${esc(dayLbl(c.day, { wd: true, year: false }))}</small></span>
      <span class="fi-cal-t">${CAL_AREA[c.kind] ? `<button type="button" class="fi-cal-go" data-act="firmGo" data-area="${CAL_AREA[c.kind]}" aria-label="${esc(`${c.title}: öffnen`)}">${icon('go', { size: 14 })}</button>` : ''}${c.level ? icon(c.level === 'warn' ? 'warn' : 'alarm', { size: 14, label: c.level === 'warn' ? 'Warnung' : 'Hinweis' }) : ''}<b>${esc(c.title)}</b>${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</span></li>`;
  const first = list.slice(0, max), rest = list.slice(max);
  return card(`Als Nächstes <span class="muted small">${int(list.length)} Termin${list.length === 1 ? '' : 'e'}</span>`, `
    <ol class="fi-cal plain">${first.map(row).join('')}</ol>
    ${rest.length ? `<details class="fi-more"><summary>${int(rest.length)} weitere Termine</summary><ol class="fi-cal plain">${rest.map(row).join('')}</ol></details>` : ''}`, ' id="firmCalCard"');
}

export function coachHtml(x, max = COACH_MAX) {
  const list = x.coach ?? [];
  if (!list.length) return '';
  const item = (c) => `<li class="fi-coach-i fi-${esc(c.level)}">
      <span class="fi-coach-ic">${icon(LV_ICON[c.level] ?? 'info', { size: 18, label: LV_TEXT[c.level] ?? '' })}</span>
      <div><b>${esc(c.title)}</b><p class="small">${esc(c.ai ?? c.text)}</p>
      ${c.explain?.filter(Boolean).length || c.ai ? `<details class="fi-explain"><summary>Erklären</summary><ul class="small">${c.ai ? `<li>${esc(c.text)}</li>` : ''}${(c.explain ?? []).filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}</div></li>`;
  const shown = list.slice(0, max), rest = list.slice(max);
  return card(`Gründer-Coach <span class="muted small">aus euren Zahlen</span>`, `
    <ul class="fi-coach plain">${shown.map(item).join('')}</ul>
    ${rest.length ? `<details class="tm-fold fi-coach-more"><summary>${int(rest.length)} weitere${rest.length === 1 ? 'r Hinweis' : ' Hinweise'}</summary><div class="tm-fold-b"><ul class="fi-coach plain">${rest.map(item).join('')}</ul></div></details>` : ''}
    <p class="muted small">Der Coach rechnet nur mit euren eigenen Zahlen – er sagt nichts über den Kurs voraus.${list.some((c) => c.ai && c.aiBy !== 'offline') ? ' Einzelne Sätze formuliert das Sprachmodell; die Zahlen stehen unter „Erklären“.' : ''}</p>`, ' id="firmCoachCard"');
}

/** kleine Verlaufslinie (SVG) */
function spark(vals, label) {
  const v = vals.filter(Number.isFinite);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = vals.map((y, i) => (Number.isFinite(y) ? `${((i / (vals.length - 1)) * 100).toFixed(1)},${(22 - ((y - lo) / span) * 20).toFixed(1)}` : null)).filter(Boolean).join(' ');
  const up = v.at(-1) >= v[0];
  return `<svg class="fi-spark ${up ? 'up' : 'down'}" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" aria-label="${esc(label)}: Verlauf"><polyline points="${pts}" fill="none" vector-effect="non-scaling-stroke"/></svg>`;
}

export function monthlyHtml(f) {
  const m = f.info?.monthly;
  if (!m) return '';
  const list = m.list ?? [];
  const z = [...list].reverse().find((x) => x.kind === 'z' && x.report === f.reports) ?? null;
  const last = list.at(-1);
  const hist = list.slice(-8);
  const kpi = (label, val, small, series) => `<div><small>${esc(label)}</small><b>${val}</b>${small ? `<small>${small}</small>` : ''}${series ? spark(series, label) : ''}</div>`;
  const head = `Zwischenstand <span class="muted small">${z ? `vom ${esc(dayLbl(z.day, { year: false }))}` : 'zwischen den Quartalen'}</span>`;
  if (!z && !last) return card(head, `<p class="muted small">Der erste Zwischenstand kommt nach etwa einem Drittel des Quartals${m.next ? ` (${esc(dayLbl(m.next, { wd: true, year: false }))})` : ''}.</p>`, ' id="firmMonthCard"');
  const x = z ?? last;
  const proj = Number.isFinite(x.proj) ? `Hochrechnung ${x.proj >= 0 ? '+' : '−'}${frac(Math.abs(x.proj), 0)} ggü. Erwartung` : 'Hochrechnung steht erst kurz vor den Zahlen fest';
  return card(head, `
    <div class="kpis fi-kpis">
      ${kpi(z ? 'Umsatz bisher (geschätzt)' : 'Umsatz im Quartal', x.revenue != null ? `${num(x.revenue, 1)} Mio. €` : '–', z && x.revQ != null ? `aufs Quartal etwa ${num(x.revQ, 0)} Mio. €` : '', hist.map((y) => y.revQ))}
      ${kpi(z ? `${LBL.adj} erwartet` : LBL.adj, mio(x.E), z ? esc(proj) : '', hist.map((y) => y.E))}
      ${kpi(`Kasse am ${dayLbl(x.day, { year: false }).replace(/\.$/, '')}`, x.cash != null ? mio(x.cash) : '–', 'Stand des Zwischenstands; die Kasse heute steht oben', hist.map((y) => y.cash))}
      ${kpi('Stimmung', int(x.mood), '', hist.map((y) => y.mood))}
      ${kpi('Marke', int(x.brand), '', hist.map((y) => y.brand))}
      ${kpi('Projektkosten im Quartal', mio(x.projCost), `${int(x.projects)} Projekt${x.projects === 1 ? '' : 'e'} laufen`)}
    </div>
    <p class="muted small">Alle ${int(m.step)} Handelstage ein Stand aus euren eigenen Zahlen – die Linien zeigen die letzten Stände und Quartalszahlen.${m.next ? ` Nächster Zwischenstand: ${esc(dayLbl(m.next, { wd: true, year: false }).replace(/\.?$/, '.'))}` : ''}</p>
    ${m.insider ? `<p class="note small">${icon('lock', { size: 14 })} Vertraulich: Für eine notierte Firma ist das Insiderwissen. Weitergeben oder darauf handeln verbietet die Insiderregel – Eigengeschäfte nur im Handelsfenster.</p>` : ''}`, ' id="firmMonthCard"');
}

// ================================================================ Berichte: Gewinnbrücke
/** Wasserfall als SVG-Balken je Zeile (Beschriftung als Text daneben, damit es auch schmal lesbar bleibt) */
export function waterfallHtml(b, { coarse = false } = {}) {
  const name = b.ledger ? 'Ergebnis (berichtet)' : 'Quartalsergebnis';
  const rows = [{ k: 'start', label: `${name} ${b.prevLabel}`, v: b.from, total: true }, ...b.rows, { k: 'end', label: `${name} ${b.label}`, v: b.to, total: true }];
  let cum = 0;
  const seg = rows.map((r) => {
    if (r.total) { cum = r.v; return { ...r, a: 0, b: r.v }; }
    const a = cum; cum += r.v;
    return { ...r, a, b: cum };
  });
  const all = seg.flatMap((s) => [s.a, s.b]);
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all), span = hi - lo || 1;
  const X = (v) => ((v - lo) / span) * 100;
  const z = X(0);
  const svg = (s, i) => {
    const x0 = Math.min(X(s.a), X(s.b)), w = Math.max(0.6, Math.abs(X(s.b) - X(s.a)));
    const cls = s.total ? 'tot' : s.v >= 0 ? 'pos' : 'neg';
    const link = i > 0 ? `<line class="fi-wf-link" x1="${X(s.a).toFixed(2)}" x2="${X(s.a).toFixed(2)}" y1="0" y2="20"/>` : '';
    return `<svg class="fi-wf-bar" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      ${lo < 0 ? `<line class="fi-wf-zero" x1="${z.toFixed(2)}" x2="${z.toFixed(2)}" y1="0" y2="20"/>` : ''}${link}
      <rect class="fi-wf-${cls}" x="${x0.toFixed(2)}" y="4" width="${w.toFixed(2)}" height="12" rx="1.5"/></svg>`;
  };
  return `<div class="fi-wf${coarse ? ' coarse' : ''}" role="table" aria-label="Gewinnbrücke ${esc(b.prevLabel)} bis ${esc(b.label)}">
    ${seg.map((s, i) => `<div class="fi-wf-row${s.total ? ' total' : ''}" role="row"><span class="fi-wf-l" role="cell">${esc(s.label)}</span><span class="fi-wf-c" role="cell">${svg(s, i)}</span><span class="fi-wf-v num ${s.total ? '' : s.v >= 0 ? 'up' : 'down'}" role="cell">${s.total ? mio(s.v) : sMio(s.v)}</span></div>`).join('')}
  </div>`;
}

/** Unterreiter „Berichte“ (Wachstum & Berichte): Gewinnbrücke, Vorstandsbrief, Buchungen, Veränderung */
export function reportsHtml(f) {
  const list = f.info?.bridge ?? [];
  if (!list.length) return `<div class="grid2">${card('Gewinnbrücke', emptyArt('chart', 'Die erste Gewinnbrücke entsteht mit den nächsten Quartalszahlen: Ergebnis des Vorquartals, dann jede Ursache als Balken, am Ende das neue Ergebnis.', { size: 'sm' }), ' id="firmBridgeCard"')}</div>`;
  if (bridgeIdx >= list.length) bridgeIdx = 0;
  const b = list[bridgeIdx];
  const pick = list.length > 1 ? `<div class="fi-bq" role="group" aria-label="Quartal wählen">${list.map((x, i) => `<button type="button" class="${i === bridgeIdx ? 'on' : ''}" aria-pressed="${i === bridgeIdx}" data-act="firmBridgeQ" data-i="${i}">${esc(x.label)}</button>`).join('')}</div>` : '';
  const big = [...b.rows].sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  return `<div class="grid2 fi-reports">${card(`Gewinnbrücke <span class="muted small">${esc(b.prevLabel)} → ${esc(b.label)}</span>`, `
    ${pick}
    ${waterfallHtml(b)}
    <div class="kpis fi-kpis"><div><small>${LBL.adj}</small><b>${mio(b.op)}</b><small>Vorquartal ${mio(b.prevOp)}</small></div><div><small>${LBL.sp}</small><b class="${b.special >= 0 ? 'up' : 'down'}">${sMio(b.special)}</b><small>Vorquartal ${sMio(b.prevSpecial)}</small></div><div><small>Veränderung</small><b class="${b.to >= b.from ? 'up' : 'down'}">${sMio(b.to - b.from)}</b></div></div>
    <p class="muted small">${b.ledger
    ? `${LBL.rep} = bereinigtes Ergebnis plus Sondereffekte – dieselben Zahlen wie im Kopf und in der GuV. Je Ursache steht, wie viel sie das bereinigte Ergebnis gegenüber dem Vorquartal verändert hat; „Grundgeschäft und Markt“ sind Wachstum, Konjunktur, Strategie und die Überraschung in den Zahlen. Die letzte Zeile ist die Veränderung der Sondereffekte laut GuV (nach Steuern). Die Teile ergeben zusammen genau die Veränderung.`
    : 'Quartalsergebnis = bereinigtes Ergebnis plus Buchungen der Steuerung (Projektkosten, Energie, Absicherungen, Förderung …). Je Ursache steht, wie viel sie gegenüber dem Vorquartal verändert hat; „Grundgeschäft und Markt“ sind Wachstum, Konjunktur, Strategie und die Überraschung in den Zahlen. Die Teile ergeben zusammen genau die Veränderung.'}</p>`, ' id="firmBridgeCard"')}
    ${letterHtml(b)}
    ${b.bk ? card(`${LBL.book} <span class="muted small">${esc(b.label)}, Kasse</span>`, `<ol class="fi-big">${(b.bookRows ?? []).map((r) => `<li><span>${esc(r.label ?? BR_LBL[r.k] ?? 'Sonstiges')}</span><b class="num ${r.v >= 0 ? 'up' : 'down'}">${sMio(r.v)}</b></li>`).join('') || '<li class="muted">Keine Buchungen der Steuerung in diesem Quartal.</li>'}</ol>
      ${b.ledger && Number.isFinite(b.book) ? `<p class="small" id="firmBookNote">Zusammen ${sMio(b.book)} aus der Kasse – im Ergebnis stehen davon ${LBL.sp} von ${sMio(b.special)} (nach Steuern).</p>
      <p class="muted small">Buchungen der Steuerung sind Geld aus Entscheidungen zwischen zwei Berichten (absolut, sie wiederholen sich nicht von selbst). Sie sind nicht dasselbe wie die Sondereffekte: Investitionen (Projekte, Standorte) stehen als Anlagen in der Bilanz und mindern das Ergebnis erst über die Abschreibungen, Steuern mindern die Wirkung, und was am Tag des Berichts gebucht wird, zählt in der GuV schon zum nächsten Quartal.</p>`
    : '<p class="muted small">Buchungen der Steuerung in diesem Quartal (absolut) – sie wiederholen sich nicht von selbst.</p>'}`, ' id="firmSpecialCard"') : ''}
    ${card(`Veränderung gegenüber ${esc(b.prevLabel)}`, `<ol class="fi-big">${big.slice(0, 6).map((r) => `<li><span>${esc(r.label)}</span><b class="num ${r.v >= 0 ? 'up' : 'down'}">${sMio(r.v)}</b></li>`).join('') || '<li class="muted">Keine Veränderung.</li>'}</ol>
      <p class="muted small">Ein Plus kann auch heißen, dass eine Belastung des Vorquartals weggefallen ist. Öffentlich sehen Mitspieler nur Grundgeschäft und Sondereffekte.</p>`, ' id="firmChangeCard"')}
    ${b.cash ? `<p class="small muted fi-cashlink" id="firmCashLink">Woher die Kasse im Quartal ${esc(b.label)} kommt und wohin sie ging: <button type="button" class="linkish" data-act="firmGo" data-area="finanzen/kasse">Finanzen, Kasse im Quartal</button></p>` : ''}</div>`;
}
/** „Kasse im Quartal“ für Finanzen → Kasse & Liquidität: dasselbe Quartal wie die Gewinnbrücke (Auswahl gemeinsam) */
export function cashQuarterHtml(f) {
  const list = (f.info?.bridge ?? []).filter((x) => x.cash);
  if (!list.length) return '';
  const all = f.info.bridge;
  if (bridgeIdx >= all.length || !all[bridgeIdx]?.cash) bridgeIdx = all.indexOf(list[0]);
  const pick = list.length > 1 ? `<div class="fi-bq" role="group" aria-label="Quartal wählen">${list.map((x) => { const i = all.indexOf(x); return `<button type="button" class="${i === bridgeIdx ? 'on' : ''}" aria-pressed="${i === bridgeIdx}" data-act="firmBridgeQ" data-i="${i}">${esc(x.label)}</button>`; }).join('')}</div>` : '';
  return cashFlowHtml(all[bridgeIdx], pick);
}
const BR_LBL = { projekte: 'Projekte', produkte: 'Produkte', energie: 'Energie und Dollar', absicherung: 'Absicherungen', personal: 'Löhne und Personal', standorte: 'Standorte', krisen: 'Krisen', marke: 'Marke und Werbung', foerderung: 'Förderung', staat: 'Staatsaufträge', preiskampf: 'Preiskampf', partner: 'Lieferverträge und Joint Ventures', zinsen: 'Zinsen und Anleihen', fuehrung: 'Führungskräfte', zukauf: 'Zukäufe', patente: 'Patente und Lizenzen', kunden: 'Großkunden', verantwortung: 'Nachhaltiger Umbau und Ruf', ausland: 'Auslandsmärkte und Wechselkurse', toechter: 'Tochterfirmen', tarif: 'Tarifrunde und Fluktuation', einkauf: 'Einkauf und Lieferanten', logistik: 'Lager, Logistik und Kapitalbindung', vertrieb: 'Vertrieb, Rabatte und Zahlungsziele', sonst: 'Sonstiges' };   // letzte vier: Paket Strategie
/** Geldfluss der Kasse im Quartal (aus den gemerkten Bewegungen; Rest = Kredite, Investitionen, Abschreibungen) */
export function cashFlowHtml(b, pick = '') {
  const c = b.cash;
  const tail = Number.isFinite(c.credit)
    ? [{ label: c.credit >= 0 ? 'Kreditaufnahme (Verschuldungsziel)' : 'Tilgung von Krediten (Verschuldungsziel)', v: c.credit }, { label: 'Investitionen und übrige Bilanzbewegungen', v: c.invest }]
    : [{ label: 'Kredite und Investitionen (Verschuldungsziel)', v: c.rest }];
  const rows = [{ label: LBL.adj, v: c.op }, ...c.rows.map((r) => ({ label: r.label, v: r.v })), ...tail].filter((r) => Math.abs(r.v) >= 1);
  return card(`Kasse im Quartal <span class="muted small">${esc(b.label)}</span>`, `${pick}<dl class="fi-cash"><div class="tot"><dt>Kasse vorher</dt><dd class="num">${mio(c.from)}</dd></div>
    ${rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd class="num ${r.v >= 0 ? 'up' : 'down'}">${sMio(r.v)}</dd></div>`).join('')}
    <div class="tot"><dt>Kasse nachher</dt><dd class="num">${mio(c.to)}</dd></div></dl>
    ${c.ledger ? '<p class="muted small">Aus dem Hauptbuch: jede Zahlung des Quartals nach Ursache, bis zum Abschluss mit den Quartalszahlen. Kredite nimmt die Firma nach dem Verschuldungsziel auf oder tilgt sie; was sie aufnimmt, investiert der Autopilot in Anlagen oder hält es als Kasse.</p>' : '<p class="muted small">Die Kasse folgt dem Gewinn, den Buchungen der Steuerung, Einlagen und Ausschüttungen. Den Rest steuert die Verschuldung aus der Vorstandssitzung: Die Firma nimmt Kredite auf oder tilgt und investiert. Abschreibungen mindern den Gewinn, kosten aber kein Geld – sie sind bei den Investitionen gegengerechnet.</p>'}`, ' id="firmCashCard"');
}

const BY = { ki: 'formuliert vom Sprachmodell aus euren Zahlen', vorlage: 'aus der Vorlage' };
/** Vorstandsbrief zum Quartal (vertraulich; notiert zusätzlich die öffentliche Fassung aus der groben Brücke) */
function letterHtml(b) {
  if (!b.letter) return '';
  return card(`Vorstandsbrief <span class="muted small">${esc(b.label)}</span>`, `
    <div class="fi-letter" id="firmLetter">${art('book', { cls: 'fi-letter-art', label: 'Brief' })}
      <blockquote class="fi-letter-t"><p>${esc(b.letter.text)}</p><footer class="muted small">Der Vorstand · ${esc(BY[b.letter.by] ?? '')}</footer></blockquote></div>
    ${b.pubLetter ? `<details class="fi-letter-pub" id="firmLetterPub"><summary>Öffentliche Fassung (Firmenporträt)</summary><p class="small">${esc(b.pubLetter.text)}</p><p class="muted small">Nur Grundgeschäft und Sondereffekte – keine Einzelheiten aus der Steuerung.</p></details>` : '<p class="muted small">Nur für die Gründergruppe. Nach dem Börsengang erscheint zusätzlich eine öffentliche Fassung aus den groben Zahlen.</p>'}
    <p class="muted small">Der Brief fasst die Gewinnbrücke in Worte und nennt nur Zahlen, die oben stehen.</p>`, ' id="firmLetterCard"');
}

// ================================================================ Marke: Pressemitteilungen
/**
 * kleines Szenenbild zu einer Pressemitteilung (Bildbezug aus Titel und Text, sonst ein Firmenmotiv): Foto des Motivs vom
 * Bildmodell (Art „Motive“), sonst gezeichnet erst im Bild
 */
const pressPic = (x, sym, name) => `<span class="fi-press-pic">${illHtml(articleMotifPlan(firmPressArticle(x, sym, name)))}</span>`;

export function pressHtml(f) {
  const p = f.info?.press;
  if (!p) return '';
  const list = p.list.length ? `<ul class="fi-press plain">${p.list.map((x) => `<li>${pressPic(x, f.symbol, f.name)}<b>${esc(x.title)}</b> <span class="muted small">${esc(dayLbl(x.day, { year: false }))}${x.reports ? ` · <span class="down">${int(x.reports)}× gemeldet</span>` : ''}</span><p class="small">${esc(x.text)}</p></li>`).join('')}</ul>` : '<p class="muted small">Noch keine Pressemitteilung.</p>';
  const ai = p.ai !== false;
  const aiBox = ai ? `<details class="fpr-ai" id="fprAi"><summary>${icon('sparkles', { size: 15 })} Mit KI formulieren</summary>
      <div class="field"><label for="fprNotes">Stichworte (worum geht es?)</label><input id="fprNotes" maxlength="240" autocomplete="off" placeholder="z. B. neues Labor eröffnet, Team wächst, Tag der offenen Tür"></div>
      <div class="row-actions"><button type="button" class="btn ghost small" data-act="firmPressDraft" data-mode="stichworte">Entwurf aus Stichworten</button><button type="button" class="btn ghost small" data-act="firmPressDraft" data-mode="umformulieren">Meinen Text umformulieren</button></div>
      <p class="muted small" id="fprAiNote" aria-live="polite">Die KI füllt nur das Formular. Du kannst alles ändern – veröffentlicht wird erst mit „Veröffentlichen“.</p></details>` : '';
  const form = f.isFounder && !p.why ? `<form id="firmPressForm" class="firm-form" data-draft>
      ${aiBox}
      <div class="field"><label for="fprTitle">Titel (${int(p.title[0])}–${int(p.title[1])} Zeichen)</label><input id="fprTitle" minlength="${int(p.title[0])}" maxlength="${int(p.title[1])}" autocomplete="off" required></div>
      <div class="field"><label for="fprText">Text (${int(p.text[0])}–${int(p.text[1])} Zeichen)</label><textarea id="fprText" rows="3" minlength="${int(p.text[0])}" maxlength="${int(p.text[1])}" required></textarea><small class="muted" id="fprCount" aria-live="polite">0 / ${int(p.text[1])}</small></div>
      <div class="row-actions"><button type="submit" class="btn">Veröffentlichen</button></div></form>` : `<p class="note small">${esc(p.why ?? '')}</p>`;
  return card('Pressemitteilungen', `
    <p class="small">Kurze eigene Texte über eure Firma – Neuigkeiten, Menschen, Produkte. Sie erscheinen im Nachrichtenticker als „Pressemitteilung“, in der Chronik und im Firmenporträt, <b>ohne Wirkung auf den Kurs</b>. Keine Kennzahlen, Prognosen, Links oder echten Marken; kursrelevante Meldungen nur als Ad-hoc-Meldung. Höchstens eine alle ${int(p.every)} Handelstage; Mitspieler können melden, die Spielleitung löscht.</p>
    ${form}${list}`, ' id="firmPressCard"');
}

// ================================================================ Öffentlich (Unternehmensansicht)
export function publicInfoHtml(f, sym) {
  const x = f?.info;
  if (!x) return '';
  const mine = S.firmView?.firm?.symbol === sym;
  const parts = [];
  if (x.bridge) parts.push(`<details class="fi-pub-bridge"><summary>Gewinnbrücke ${esc(x.bridge.prevLabel)} → ${esc(x.bridge.label)}</summary>${x.bridge.letter ? `<blockquote class="fi-pub-letter"><p class="small">${esc(x.bridge.letter.text)}</p><footer class="muted small">Brief des Vorstands zum Quartal</footer></blockquote>` : ''}${waterfallHtml(x.bridge, { coarse: true })}<p class="muted small">Grundgeschäft: Wachstum, Konjunktur und Überraschung. Sondereffekte: Entscheidungen des Vorstands (Projekte, Energie, Förderung …), grob zusammengefasst.</p></details>`);
  if (x.press?.length) {
    parts.push(`<h4 class="h4">Pressemitteilungen</h4><ul class="fi-press plain">${x.press.map((p) => `<li>${pressPic(p, sym, f.name)}<b>${esc(p.title)}</b> <span class="muted small">${esc(dayLbl(p.day, { year: false }))}</span><p class="small">${esc(p.text)}</p>
      ${mine ? '' : p.mine ? '<span class="muted small">Gemeldet – danke.</span>' : `<button type="button" class="btn ghost small" data-act="firmPressReport" data-sym="${esc(sym)}" data-id="${esc(p.id)}">${icon('flag', { size: 13 })} Melden</button>`}</li>`).join('')}</ul>
      <p class="muted small">Pressemitteilungen schreibt der Gründer selbst; sie bewegen den Kurs nicht.</p>`);
  }
  return parts.length ? `<div class="fi-pub">${parts.join('')}</div>` : '';
}

// ================================================================ Ereignisse
export function initFirmInfo({ run, render, reloadCompany }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'firmBridgeQ') { bridgeIdx = Number(a.dataset.i) || 0; render(); }
    else if (a.dataset.act === 'firmPressReport') {
      const sym = a.dataset.sym, id = a.dataset.id;
      if (!(await ask({ title: 'Pressemitteilung melden?', text: 'Die Spielleitung prüft sie. Bitte nur bei Beleidigungen, echten Marken, Werbung oder irreführenden Angaben melden.', ok: 'Melden' }))) return;
      try { await request('firmPressReport', { symbol: sym, id }); toast('Gemeldet – danke.', 'ok'); reloadCompany?.(sym); } catch (err) { toast(err.message, 'err'); }
    }
  });
  // KI-Entwurf: Anfrage, dann kommt der Entwurf als Nachricht „firmPressDraft“
  let draftId = null, draftBtns = [];
  const draftDone = (msg, kind) => {
    draftBtns.forEach((b) => { b.disabled = false; b.removeAttribute('aria-busy'); });
    draftBtns = [];
    const n = $('#fprAiNote');
    if (n && msg) n.textContent = msg;
    if (msg && kind) toast(msg, kind);
  };
  let early = null;  // Antwort kam vor der Bestätigung der Anfrage an
  const applyDraft = (m) => {
    draftId = null;
    if (m.error) return draftDone(m.error, 'err');
    const a = $('#fprTitle'), b = $('#fprText');
    if (a) a.value = m.title ?? '';
    if (b) { b.value = m.text ?? ''; b.dispatchEvent(new Event('input', { bubbles: true })); }
    draftDone('Entwurf eingesetzt – lies ihn durch, ändere, was nicht passt, und veröffentliche dann.', null);
    a?.focus();
  };
  on('firmPressDraft', (m) => {
    if (!m) return;
    if (m.id === draftId) applyDraft(m); else early = m;
  });
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act="firmPressDraft"]');
    if (!a) return;
    e.preventDefault();
    const mode = a.dataset.mode;
    const body = { mode, notes: $('#fprNotes')?.value.trim() ?? '', title: $('#fprTitle')?.value.trim() ?? '', text: $('#fprText')?.value.trim() ?? '' };
    if (mode === 'umformulieren' && (body.title || body.text) && !(await ask({ title: 'Text umformulieren?', text: 'Der KI-Entwurf ersetzt Titel und Text im Formular. Veröffentlicht wird noch nichts.', ok: 'Umformulieren' }))) return;
    draftBtns = [...document.querySelectorAll('[data-act="firmPressDraft"]')];
    draftBtns.forEach((b) => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    const n = $('#fprAiNote');
    if (n) n.textContent = 'Die KI schreibt … (einige Sekunden)';
    try {
      const r = await request('firmPressDraft', body, { feedback: false });
      draftId = r?.id ?? null;
      if (early && early.id === draftId) { const m = early; early = null; applyDraft(m); return; }
      // falls keine Antwort kommt (Verbindung weg): nach 60 s wieder freigeben
      const mine = draftId;
      setTimeout(() => { if (draftId && draftId === mine) { draftId = null; draftDone('Keine Antwort von der KI – bitte noch einmal versuchen.', 'err'); } }, 60_000);
    } catch (err) { draftDone(err.message, 'err'); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'fprText') { const c = $('#fprCount'); if (c) c.textContent = `${int(e.target.value.length)} / ${int(Number(e.target.maxLength) || 280)}`; }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id !== 'firmPressForm') return;
    e.preventDefault();
    // Werte vor der Rückfrage lesen – ein Neuzeichnen im Hintergrund darf nichts zurücksetzen
    const title = $('#fprTitle')?.value.trim() ?? '', text = $('#fprText')?.value.trim() ?? '';
    if (!(await ask({ title: 'Pressemitteilung veröffentlichen?', text: `„${title}“ erscheint sofort im Nachrichtenticker und lässt sich nur von der Spielleitung entfernen.`, ok: 'Veröffentlichen' }))) return;
    const r = await run('firmPress', { title, text }, 'Pressemitteilung veröffentlicht.', t);
    if (r) { const a = $('#fprTitle'), b = $('#fprText'); if (a) a.value = ''; if (b) b.value = ''; }
  });
}
