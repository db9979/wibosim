// Politik in Wiborien: Gesetzgebung (Verfahren mit Lesung, Ausschuss, Abstimmung, Länderkammer, Gericht),
// Spielervorlagen mit Mitzeichnern, Parteien & Wahl (Sitze, Koalition, Umfragen, Stimmzettel, Parteigründung,
// Ämter, Misstrauensvotum) sowie Haushalt & Lobbyregister.
import { fitTabs, tabsToTop } from './tabscroll.js';   // aktiver Reiter immer sichtbar
import { S, sub, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, gl, ask } from './ui.js';
import { renderComments } from './social.js';
import { paint, lineChart } from './charts.js';
import { seatsHtml, voteHemiHtml } from './viz/parliament.js';   // Halbrund (SVG): Sitze und laufende Abstimmung
import { nightHtml, armNight, initElection } from './viz/election.js';   // Wahlabend: Hochrechnung, Gewinne/Verluste, Koalitionsrechner
import { esc, $, int, num, eur, pct, frac, arrow, countdown, now, when, patch, player, meter, store, plural } from './util.js';
import { icon } from './icons.js';
import { dayLbl, dayAxis, dayHover, dayTs } from './days.js';
import { partyLogo } from './art/partylogo.js';   // Parteilogos (eigene Bildmarken)
import { sectorIcon, sectorHue } from './sectoricons.js';
import { debateHtml, declarationHtml, pledgesHtml } from './stage.js';
import { reasonHtml, reportHtml, scenesHtml, talksHtml, noConfSpeechesHtml, programsHtml, programFormHtml, renderQuestions, initPolAi } from './polai.js';   // KI-Texte (Team P)
import { noticeOk } from './notifyprefs.js';
import { renderPopVoice, renderAsk, initPopVoice, kiTag as popKi } from './popvoice.js';
import { unlTabLockHtml } from './unlockui.js';
import { pplPic, moodPanelHtml, groupFacesHtml, volkSceneHtml } from './art/pplui.js';   // Porträts, Stimmungsbarometer, Gesichter, Protest- und Alltagsszenen
import { billBudgetHtml, budgetBreakdownHtml, playerTaxHtml, lawsBudgetHtml, yearsHtml, gdpNom } from './budget.js';
import { TEMPLATE_AREA, toMrd, fmtMrd } from './budgetcore.js';
import { pollTable, factorDigits } from './sumround.js';
import { mapHtml } from './karte.js';   // Karte von Wiborien: Stimmung und Wahl je Region   // Umfragen: Parteien + Sonstige = 100 %; Faktoren passend zum Produkt
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { emptyArt } from './art.js';
import { illHtml, articleMotifPlan } from './art/ill.js';   // Szenenbild zur laufenden Abstimmung (Bildbezug aus Titel und Branchen; Motivfoto, sonst gezeichnet)
import { billArticle } from './art/motifspec.js';
/** Nachkommastellen der Faktoren Parlament × Länderkammer × Gericht, damit das Produkt zum Ergebnis passt */
const fdOf = (e) => factorDigits(e.probability, [e.pParl, e.pChamber, e.pCourt]);

const MACRO = { gdp: 'BIP-Wachstum', inflation: 'Inflation', unemployment: 'Arbeitslosigkeit', rate: 'Zins' };
const AXIS = { staat: 'Staat & Soziales', markt: 'Markt & Wirtschaft', oeko: 'Ökologie', sozial: 'Soziales', wirtschaft: 'Wirtschaft' };
const POS = {
  markt: ['Markt', '−1 staatlich gelenkt … +1 freier Markt'],
  staat: ['Staat', '−1 schlanker Staat … +1 starker Sozialstaat'],
  oeko: ['Öko', '−1 Wachstum zuerst … +1 Klimaschutz zuerst'],
};
const SOURCE = { agenda: 'Koalitionsvertrag', player: 'Spieler', news: 'Nachrichten', catalog: 'Katalog' };
// Weiche Trennstellen (­), damit die Stufen auf schmalen Bildschirmen sauber umbrechen
const STAGES = [['lesung', 'Lesung'], ['ausschuss', 'Aus­schuss'], ['abstimmung', 'Ab­stim­mung'], ['laenderkammer', 'Länder­kammer'], ['gericht', 'Gericht']];
const STAGE_ICON = { lesung: 'book', ausschuss: 'users', abstimmung: 'ballot', laenderkammer: 'flag', gericht: 'scales' };
const TABS = { gesetz: 'Gesetzgebung', volk: 'Bevölkerung', vorlagen: 'Vorlagen', parteien: 'Parteien & Wahl', haushalt: 'Haushalt & Lobby' };

let tab = TABS[store.get('polTab', 'gesetz')] ? store.get('polTab', 'gesetz') : 'gesetz';
let loadedGov = false;

/** Unterseite wählen (z. B. von der Anleihe aus) */
export function setPolTab(t) { if (TABS[t]) { tab = t; store.set('polTab', t); } }

const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) ? c : '#888888');
/** Letzter Wert einer Verlaufsreihe als Beschriftung am Linienende (leer ohne Verlauf) */
const lastY = (rows, k, d, unit = '') => (rows?.length > 1 && Number.isFinite(rows.at(-1)[k]) ? `${num(rows.at(-1)[k], d)}${unit}` : '');
const ppt = (x, d = 2) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x ?? 0), d)}`;
/** Haushaltswirkung einer Vorlage: Mrd. € pro Jahr, Bereich und % des BIP (budget.js) */
const costText = (c, area = null) => billBudgetHtml(c, area);
const sectorName = (k) => S.info?.sectors?.[k]?.name ?? k;
const ministryName = (id) => S.info?.ministries?.find((m) => m.id === id)?.name ?? id;
const partyOf = (id) => S.government?.parties?.find((p) => p.id === id);
/** Parteiwappen (Farbe geprüft); unter 22 px nur mit Anfangsbuchstaben */
const pmark = (p, size = 18) => partyLogo(p ? { id: p.id, short: p.short, color: color(p.color) } : null, { size });
const partyLabel = (id, size = 18) => { const p = partyOf(id); return p ? `<span class="pty-l">${pmark(p, size)}${esc(p.short)}</span>` : esc(id ?? '–'); };

/** Broadcasts enthalten keine persönlichen Angaben → aus der letzten persönlichen Ansicht übernehmen */
export function mergeParliament(pa, personal = false) {
  const prev = S.parliament;
  if (pa && !personal && prev) {
    if (prev.id === pa.id) { pa.myVote = prev.myVote; pa.myConflict = prev.myConflict; pa.myVoid = prev.myVoid; pa.preVote = prev.preVote; }
    const old = new Map((prev.proposals ?? []).map((x) => [x.id, x]));
    for (const x of pa.proposals ?? []) { const o = old.get(x.id); if (o) { x.mine = o.mine; x.signed = o.signed; } }
    if (pa.ai && pa.ai.mine === undefined && prev.ai?.mine) { const done = new Set((pa.ai.questions ?? []).map((q) => q.id)); pa.ai.mine = prev.ai.mine.filter((q) => !done.has(q.id)); }   // eigene Bürgerfragen (polai.js)
  }
  S.parliament = pa;
  changed('parliament');
}

export function mergeGovernment(gv, personal = false) {
  const prev = S.government;
  if (gv && !personal && prev && loggedIn()) {
    gv.me = prev.me;
    if (gv.election && prev.election && gv.election.myVote === undefined) gv.election.myVote = prev.election.myVote;
    if (gv.noConfidence && prev.noConfidence?.id === gv.noConfidence.id && gv.noConfidence.myVote === undefined) gv.noConfidence.myVote = prev.noConfidence.myVote;
  }
  // Neues Misstrauensvotum: kurz und zeitkritisch → alle angemeldeten Spieler direkt darauf hinweisen
  const nc = gv?.noConfidence;
  if (nc && prev && prev.noConfidence?.id !== nc.id && loggedIn() && noticeOk('politics')) {
    toast(`${esc((nc.alt ?? []).join('/'))} wollen die Regierung ablösen – Abstimmung noch ${countdown(nc.endsAt - now())}. <button type="button" class="linkish" data-act="polTab" data-tab="parteien">Jetzt abstimmen</button>`, 'gold', { title: 'Misstrauensvotum', html: true, ms: 12000 });
  }
  S.government = gv;
  changed('government');
}

/** Formular nur neu aufbauen, wenn sich die Voraussetzungen ändern (Eingaben bleiben erhalten) */
function patchOnce(el, key, html) {
  if (!el || el._key === key) return false;
  el._key = key;
  el.innerHTML = html;
  return true;
}

// ================================================================ Gerüst
// Aufbau wie „Mein Tag“, „Termine“ und „Depot“: Kennzahlen-Kopf (.td-kpi) über den Reitern, Karten mit einheitlichem
// Kopf (.ch-t), lange Listen gekürzt („Alle anzeigen“), Nebensächliches aufklappbar (details.tm-fold)
const card = (title, id, cls = '', meta = '') => `<div class="card"><h2 class="card-h"><span class="ch-t">${title}</span>${meta}</h2><div class="body ${cls}" id="${id}"></div></div>`;
/** aufklappbarer Abschnitt; leer, wenn kein Inhalt */
const fold = (summary, body, { open = false, cls = '' } = {}) => (body ? `<details class="tm-fold ${cls}"${open ? ' open' : ''}><summary>${summary}</summary><div class="tm-fold-b">${body}</div></details>` : '');
/** einzeilige Leermeldung */
const none = (text) => `<p class="muted small pl-none">${text}</p>`;
/** gekürzte Listen: welche ganz offen sind (Schlüssel) */
const moreOpen = new Set();
const CAP = { hist: 5, events: 3, lobby: 5, lobbyReg: 5 };
function capList(k, list) {
  const n = CAP[k] ?? 5;
  const open = moreOpen.has(k);
  const shown = open || list.length <= n + 1 ? list : list.slice(0, n);
  const btn = list.length > n + 1 ? `<button type="button" class="td-more" data-act="plMore" data-k="${k}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, btn };
}

function skeleton() {
  const el = $('#v-parlament');
  if (el._tab === tab && el.querySelector('.pol-body')) return;
  el._tab = tab;
  el._html = null;
  const body = {
    gesetz: `<div class="grid-pa"><div class="pa-main"><div id="plVote"></div>${card('Wer gewinnt, wer verliert?', 'plWin')}${card('Gesetzgebungsverfahren', 'plPipe', '', ' <span class="muted small" id="plPipeMeta"></span>')}</div>
        <div class="pa-side">${card('Debatte zur Abstimmung', 'paComments')}${card('Beschlossen, noch nicht in Kraft', 'plLaws')}</div></div>
        ${card('Letzte Entscheidungen', 'plHist', 'flush')}`,
    // Stimmung links, rechts Konsumklima, letztes Gesetz und Proteste (Szene neben der Liste) übereinander; Karte über
    // die ganze Breite; darunter Wochenbericht und Umfrage-Kommentar (ohne auf gleiche Höhe gestreckte Leerflächen)
    volk: `<div class="grid2 pl-volk">${card('Stimmung im Land', 'plMood')}
          <div class="col-stack"><div class="card"><h2 class="card-h"><span class="ch-t">${gl('Konsumklima')}</span> <span class="muted small" id="plClimMeta"></span></h2><div class="body">
            <div class="chart-wrap mini"><canvas id="plClim" role="img" aria-label="Verlauf des Konsumklimas"></canvas></div><div id="plClimText"></div></div></div>
            ${card('Letztes Gesetz: Reaktionen', 'plLastLaw')}${card('Proteste, Streiks & Zugeständnisse', 'plEvents')}</div></div>
        ${card('Karte: Stimmung in den Regionen', 'plMap', 'pl-mapbody')}
        <div class="grid2 pl-volk pl-top">${card('Stimmungsbericht der Woche', 'plWeek')}${card('Umfrage-Kommentar: Wählerwanderung', 'plPollNote')}</div>`,
    vorlagen: `<div class="grid2">${card('Vorlage einbringen', 'plPropForm')}${card('Eingebrachte Vorlagen', 'plProps')}</div>`,
    parteien: `<div id="plNoConf"></div>
        ${card('Parlamentswahl', 'plElection', '', ' <span class="muted small" id="plElMeta"></span>')}
        <div class="card el-card" id="plNightCard"><h2 class="card-h"><span class="ch-t">Wahlabend</span> <span class="muted small">Hochrechnung · Gewinne und Verluste · Koalitionsrechner</span></h2><div class="body" id="plNight"></div></div>
        <div class="grid2 pol-gov">
          <div class="col-stack">
            <div class="card"><h2 class="card-h"><span class="ch-t">Sitzverteilung</span> <span class="muted small" id="plSeatsMeta"></span></h2><div class="body">
              <div id="plHemi" class="vz-hemi-slot"></div><div id="plSeats"></div></div></div>
            <div class="card"><h2 class="card-h"><span class="ch-t">Umfragen</span></h2><div class="body"><div id="plPolls"></div>
              <div class="chart-wrap mini"><canvas id="plPollChart" role="img" aria-label="Umfrageverlauf der Parteien"></canvas></div></div></div>
          </div>
          ${card(`Regierung (${gl('Koalition')})`, 'plGov')}
        </div>
        ${card('Wahlkarte', 'plElMap')}
        ${card('Parteien', 'plParties', 'flush')}
        <div class="grid2">${card('Wahlkampf & Koalition', 'plScenes')}${card('Bürgerfragen', 'plQuestions')}</div>
        <div class="card"><h2 class="card-h"><span class="ch-t">Wahlprogramme</span></h2><div class="body"><div id="plPrograms"></div><div id="plProgForm"></div></div></div>
        <div class="grid2">${card('Mein Amt', 'plOffice')}${card('Partei gründen', 'plFound')}</div>`,
    haushalt: `<div class="card"><h2 class="card-h"><span class="ch-t">Staatshaushalt</span></h2><div class="body"><div id="plBudget"></div>
          <div class="grid2"><div><h3 class="h4">Schulden in % des BIP</h3><div class="chart-wrap mini"><canvas id="plDebt" role="img" aria-label="Verlauf der Staatsschulden"></canvas></div></div>
          <div><h3 class="h4">Defizit in % des BIP</h3><div class="chart-wrap mini"><canvas id="plDef" role="img" aria-label="Verlauf des Defizits"></canvas></div></div></div></div></div>
        ${card('Einnahmen & Ausgaben', 'plBudgetSplit', 'hh-body')}
        <div class="grid2">${card('Spielersteuer im Haushalt', 'plBudgetTax')}${card('Gesetze im Haushalt', 'plBudgetLaws')}</div>
        ${card('Haushaltsabschlüsse', 'plBudgetYears', 'flush scroll-x')}
        <div class="grid2">${card(gl('Lobbyregister'), 'plLobby', 'flush')}${card('Spenden', 'plDonate')}</div>
        ${card(gl('Länderkammer'), 'plChamber')}`,
  }[tab];
  el.innerHTML = `<div class="page pl pl-on-${tab}">
    <div class="pl-head" id="plHead" aria-label="Politik auf einen Blick"></div>
    <div class="tabs pol-tabs" role="tablist" aria-label="Politik">${Object.entries(TABS).map(([k, v]) => `<button type="button" role="tab" data-act="polSub" data-tab="${k}" aria-selected="${k === tab}">${esc(v)}${k === 'vorlagen' ? unlTabLockHtml('politics') : ''}</button>`).join('')}</div>
    <div class="pol-body" role="tabpanel" aria-label="${esc(TABS[tab])}">${body}</div></div>`;
}

function render() {
  if (S.view !== 'parlament') return;
  skeleton();
  renderHead();
  fitTabs($('#v-parlament .pol-tabs'));
  if (tab === 'gesetz') renderGesetz();
  else if (tab === 'volk') renderVolk();
  else if (tab === 'vorlagen') renderVorlagen();
  else if (tab === 'parteien') renderParteien();
  else renderHaushalt();
}

// ================================================================ Kopf: Politik auf einen Blick
/** Kennzahl als Knopf: springt in den passenden Reiter (und dort zur Karte) */
const kpi = (label, value, sub, { t, anchor = '', urgent = false } = {}) => `<button type="button" class="td-kpi pl-k${urgent ? ' urgent' : ''}${t === tab ? ' cur' : ''}" data-act="polSub" data-tab="${t}"${anchor ? ` data-anchor="${anchor}"` : ''}>
  <small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
const cd = (ts) => `<span class="cd" data-until="${ts}">${countdown(ts - now())}</span>`;

function renderHead() {
  const el = $('#plHead');
  if (!el) return;
  const pa = S.parliament, gv = S.government, pop = S.population;
  if (!pa && !gv) { patch(el, ''); return; }
  const out = [];
  // Regierung und Mehrheit
  const c = gv?.coalition;
  if (gv) {
    const need = Math.floor((gv.seatsTotal ?? 0) / 2) + 1;
    out.push(c ? kpi('Regierung', c.parties.map((id) => esc(partyOf(id)?.short ?? id)).join(' + '), `${int(c.seats)} von ${int(gv.seatsTotal)} Sitzen · Mehrheit ab ${int(need)}`, { t: 'parteien', anchor: 'plGov' })
      : kpi('Regierung', 'geschäftsführend', 'keine Mehrheit im Parlament', { t: 'parteien', anchor: 'plGov' }));
  }
  // Abstimmung im Parlament
  if (pa?.id && pa.bill) {
    const voted = pa.myVote === true || pa.myVote === false;
    out.push(kpi('Abstimmung läuft', cd(pa.endsAt), `Markterwartung ${frac(pa.probability, 0)} · ${!loggedIn() ? 'anmelden zum Abstimmen' : voted ? `deine Stimme: <b>${pa.myVote ? 'Ja' : 'Nein'}</b>` : '<b>noch nicht abgestimmt</b>'}`, { t: 'gesetz', anchor: 'plVote', urgent: loggedIn() && !voted }));
  } else if (pa) {
    const next = (pa.pipeline ?? []).find((e) => ['lesung', 'ausschuss'].includes(e.stage));
    out.push(kpi('Abstimmung', next ? cd(next.stageEndsAt) : 'keine', next ? `nächste Stufe: ${esc(next.stageLabel)}` : 'gerade nichts im Verfahren', { t: 'gesetz', anchor: 'plPipe' }));
  }
  // Wahl oder Misstrauensvotum
  const nc = gv?.noConfidence, e = gv?.election;
  if (nc) out.push(kpi(gl('Misstrauensvotum'), cd(nc.endsAt), nc.myVote === true || nc.myVote === false ? `deine Stimme: <b>${nc.myVote ? 'Ja' : 'Nein'}</b>` : '<b>jetzt abstimmen</b>', { t: 'parteien', anchor: 'plNoConf', urgent: loggedIn() && nc.myVote == null }));
  else if (e && !e.done && e.open !== false) out.push(kpi('Parlamentswahl', cd(e.at), !loggedIn() ? `${int(e.voters)} Spielerstimmen` : e.myVote ? `deine Stimme: <b>${esc(partyOf(e.myVote)?.short ?? e.myVote)}</b>` : 'noch nicht gewählt', { t: 'parteien', anchor: 'plElection' }));
  else if (e && !e.done) out.push(kpi('Nächste Wahl', cd(e.at), `Saison ${int(e.season)} · Stimmzettel ab Beginn der Wahlsaison`, { t: 'parteien', anchor: 'plElection' }));
  else if (e) out.push(kpi('Parlamentswahl', 'vorbei', e.next ? `nächste in Saison ${int(e.next.season)}, ${esc(when(e.next.at))}` : 'nächste in zwei Saisons', { t: 'parteien', anchor: 'plElection' }));
  // Stimmung
  if (pop?.on && pop.groups?.length) {
    const avg = pop.groups.reduce((s, g) => s + g.mood * (g.share ?? 0), 0) / Math.max(1e-9, pop.groups.reduce((s, g) => s + (g.share ?? 0), 0));
    out.push(kpi('Stimmung im Land', `<span class="${avg >= 57 ? 'up' : avg <= 43 ? 'down' : ''}">${int(avg)}</span> <small>${moodWord(avg)}</small>`, `${gl('Konsumklima')} ${num(pop.climate, 1)}${pop.strikes?.length ? ` · <b class="down">${int(pop.strikes.length)} Streik${pop.strikes.length === 1 ? '' : 's'}</b>` : ''}`, { t: 'volk' }));
  }
  // Haushalt
  const b = gv?.budget;
  if (b && Number.isFinite(b.deficit)) out.push(kpi('Haushalt', `Defizit ${num(b.deficit, 1)} %`, `Schulden ${num(b.debt, 0)} % · Rating ${esc(b.rating ?? '–')}${b.crisis ? ' · <b class="down">Krise</b>' : ''}`, { t: 'haushalt' }));
  patch(el, out.join(''));
}

// ================================================================ Gesetzgebung
/** Branchen, in denen das eigene Hauptdepot Aktien hält (Long oder Short) → Hinweis „im Depot“ */
function depotSectors() {
  const out = new Map();
  for (const x of S.portfolio?.positions ?? []) {
    if (!x.qty) continue;
    const sec = S.tickers?.find((t) => t.symbol === x.symbol)?.sector;
    if (!sec) continue;
    if (!out.has(sec)) out.set(sec, []);
    out.get(sec).push(x.symbol);
  }
  return out;
}
/** Satz „Betrifft dein Depot: …“ zu den Branchenwirkungen einer Vorlage (leer ohne Treffer) */
function depotHint(effects) {
  const mine = depotSectors();
  const hits = Object.entries(effects ?? {}).filter(([k, v]) => Number.isFinite(v) && v && mine.has(k));
  if (!hits.length) return '';
  return `<p class="pl-depot small">${icon('briefcase', { size: 14 })} <b>Betrifft dein Depot:</b> ${hits.map(([k, v]) => `${esc(mine.get(k).join(', '))} <span class="muted">(${esc(sectorName(k))}</span> <span class="${v > 0 ? 'up' : 'down'}">${pct(v * 100, 1)}</span><span class="muted">)</span>`).join(' · ')}</p>`;
}

/** Wirkung auf Branchengewinne: je Branche Symbol, Name, Balken (Mitte = 0) und Wert */
function sectorBars(effects, sectors, { compact = false } = {}) {
  const rows = Object.entries(effects ?? {}).filter(([, v]) => Number.isFinite(v)).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '';
  const max = Math.max(0.04, ...rows.map(([, v]) => Math.abs(v)));
  const mine = depotSectors();
  return `<ul class="plain sec-imp${compact ? ' compact' : ''}">${rows.map(([k, v]) => {
    const name = sectors?.[k] ?? sectorName(k);
    const w = Math.max(3, (Math.abs(v) / max) * 50).toFixed(1);
    return `<li class="${v > 0 ? 's-up' : v < 0 ? 's-down' : ''}"><span class="sec-b" style="--sec:${sectorHue(k)}">${sectorIcon(k, { size: compact ? 14 : 16 })}</span><span class="sec-n">${esc(name)}${mine.has(k) ? ' <span class="badge-s battle" title="Du hältst Aktien dieser Branche">im Depot</span>' : ''}</span>
      <span class="sec-bar" role="img" aria-label="${esc(`${name}: ${v > 0 ? 'Gewinn' : 'Belastung'} ${pct(v * 100, 1)}`)}"><i style="${v >= 0 ? 'left:50%' : 'right:50%'};width:${w}%"></i></span>
      <span class="sec-v num"><span aria-hidden="true">${arrow(v)}</span> ${pct(v * 100, 1)}</span></li>`;
  }).join('')}</ul>`;
}

/** Szenenbild zur Vorlage: Bildbezug aus Titel und den am stärksten betroffenen Branchen, sonst ein Politikmotiv (Motivfoto, sonst gezeichnet) */
function votePic(pa) {
  return illHtml(articleMotifPlan(billArticle(pa.id, pa.bill, sectorName)));
}

/** Hinweis der Börsenaufsicht vor der Stimmabgabe: Handel in betroffenen Werten kurz davor lässt die Stimme ruhen */
function preVoteHtml(pa) {
  const h = pa.preVote;
  const min = int(pa.preVoteMin ?? 30);
  if (h?.trades?.length) {
    const dir = h.yesRisk && h.noRisk ? 'Ja oder Nein' : h.yesRisk ? 'Ja' : 'Nein';
    return `<p class="small warn" role="note"><b>Achtung Aufsicht:</b> Du hast in den letzten ${min} Handelsminuten ${esc(h.trades.join(', '))} gehandelt. Stimmst du jetzt mit ${dir}, ruht deine Stimme (sie zählt nicht), und die Börsenaufsicht verwarnt dich – beim nächsten Mal mit Bußgeld. Frei wieder ab ${when(h.until)}.</p>`;
  }
  return `<p class="muted small">Börsenaufsicht: Wer betroffene Werte (auch über Hebelprodukte) in den ${min} Handelsminuten vor seiner Stimme in deren Richtung handelt, dessen Stimme ruht.</p>`;
}

function voteHtml(pa) {
  if (!pa.id || !pa.bill) {
    const next = (pa.pipeline ?? []).find((e) => ['lesung', 'ausschuss'].includes(e.stage));
    return `<div class="card pl-vote"><h2 class="card-h"><span class="ch-t">Aktuelle Abstimmung</span></h2><div class="body">
      ${none(`Derzeit läuft keine Abstimmung im Parlament.${next ? ` Als Nächstes: <b>${esc(next.bill.title)}</b> (${esc(next.stageLabel)}, Abstimmung in ca. ${cd(next.stageEndsAt)}${next.stage === 'lesung' ? ' + Ausschuss' : ''}).` : ''}`)}</div></div>`;
  }
  const macro = Object.entries(pa.bill.macro ?? {}).filter(([, v]) => v);
  const secretIn = pa.secretFrom - now();
  const total = (pa.yes ?? 0) + (pa.no ?? 0);
  const voted = pa.myVote !== undefined && pa.myVote !== null;
  const reg = pa.register ?? [];
  const regHtml = `<h2 class="h4">Interessenregister</h2>${reg.length ? `<div class="scroll-x"><table class="mini-t"><thead><tr><th>Spieler</th><th>Rolle</th><th class="num">Depotanteil betroffen</th><th>Stimme</th></tr></thead><tbody>${reg.map((r) => `<tr><td>${player(r.name)}</td>
        <td>${[r.proposer ? '<span class="badge-s earn">Antragsteller/in</span>' : '', r.mp ? '<span class="badge-s battle">Abgeordnete/r</span>' : '', r.pct ? '<span class="badge-s halt">Interessen</span>' : ''].join(' ') || '–'}</td>
        <td class="num">${r.pct ? `${int(r.pct)} %` : '–'}</td><td>${r.yes === null || r.yes === undefined ? '<span class="muted">verdeckt</span>' : r.yes ? '<span class="up">Ja</span>' : '<span class="down">Nein</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : emptyArt('scroll', 'Geführt werden Abgeordnete aus Spielerparteien, Antragsteller und wer mit mind. 20 % des Depots in betroffenen Sektoren abstimmt.', { title: 'Keine Einträge', size: 'sm' })}`;
  const nSpeech = (pa.debate?.pro ? 1 : 0) + (pa.debate?.contra ? 1 : 0) + (pa.debate?.more?.filter((x) => x?.text).length ?? 0);
  return `<div class="card pl-vote"><h2 class="card-h"><span class="ch-t">Aktuelle Abstimmung</span> <span class="badge-s ${pa.secret ? 'halt' : 'earn'} pl-vote-cd">${pa.secret ? 'verdeckt · ' : ''}noch ${cd(pa.endsAt)}</span></h2><div class="body">
    <p class="muted small pl-vote-meta">${esc(AXIS[pa.bill.axis] ?? pa.bill.axis ?? '')} · <span class="badge-s src-${esc(pa.source)}">${esc(SOURCE[pa.source] ?? pa.source)}</span>${pa.compromise ? ' <span class="badge-s halt">Kompromissfassung</span>' : ''}${pa.proposer ? ` · eingebracht von ${player(pa.proposer)}` : ''}</p>
    <div class="pl-vote-top"><figure class="pl-vote-pic">${votePic(pa)}</figure><div>
    <h3 class="bill-title">${esc(pa.bill.title)}</h3>
    ${depotHint(pa.bill.effects)}</div></div>
    <div class="pl-vgrid">
      <div class="pl-vk">
        <h2 class="h4">Markterwartung</h2>
        <b class="pl-big">${frac(pa.probability, 0)}</b>
        <span class="muted small">Chance, dass das Gesetz in Kraft tritt</span>
      </div>
      <div class="pl-vk">
        <h2 class="h4">Spielerstimmen</h2>
        ${pa.secret ? '<p class="small"><b>Zwischenstand verborgen</b> – verdeckte Schlussphase.</p>'
          : `<div class="votebar" role="img" aria-label="${int(pa.yes)} Ja, ${int(pa.no)} Nein"><div style="width:${total ? (pa.yes / total) * 100 : 50}%"></div></div>
             <p class="small"><span class="up">▲ Ja ${int(pa.yes)}</span> · <span class="down">▼ Nein ${int(pa.no)}</span></p>`}
        <span class="muted small">${int(pa.voters)} ${plural(pa.voters, 'Stimme', 'Stimmen')} · Gewicht ${frac(pa.weight, 0)} <span title="Das Gewicht wächst stetig mit der Zahl der Stimmen (höchstens 40 %); der Markt bewertet den Zwischenstand gebündelt, höchstens alle 15 Handelsminuten neu.">(stetig)</span></span>
      </div>
    </div>
    ${voteHemiHtml(pa, S.government)}
    ${loggedIn() ? `<div class="vote-btns" role="group" aria-label="Abstimmen">
        <button type="button" class="btn buy" data-act="vote" data-yes="1" aria-pressed="${pa.myVote === true}">${pa.myVote === true ? '✓ ' : ''}Ja</button>
        <button type="button" class="btn sell" data-act="vote" data-yes="0" aria-pressed="${pa.myVote === false}">${pa.myVote === false ? '✓ ' : ''}Nein</button></div>
      <p class="muted small">${voted ? `Deine Stimme: <b>${pa.myVote ? 'Ja' : 'Nein'}</b> – bis zum Ende änderbar.` : '<b>Du hast noch nicht abgestimmt.</b>'}
      ${pa.myConflict ? ` <span class="warn">Du stehst im Interessenregister (${int(pa.myConflict)} % deines Depots in betroffenen Sektoren).</span>` : ''}
      ${pa.myVoid ? ' <span class="warn">Deine Stimme ruht: Die Börsenaufsicht hat Handel in betroffenen Werten kurz davor festgestellt – sie zählt nicht.</span>' : ''}
      Endet ${when(pa.endsAt)}${pa.secret ? '' : secretIn > 0 ? `, verdeckte Schlussphase ab ${when(pa.secretFrom)}` : ''}.</p>
      ${preVoteHtml(pa)}`
      : `<p>Zum Abstimmen bitte <button type="button" class="linkish" data-act="login">anmelden</button>. <span class="muted small">Endet ${when(pa.endsAt)}.</span></p>`}
    ${reasonHtml(pa)}
    <div class="pl-folds">
    ${fold('Wirkung, Haushalt und Rechnung', `<p class="small">Erwartete Wirkung auf Unternehmensgewinne: siehe „Wer gewinnt, wer verliert?“${macro.length ? ` · Makro: ${macro.map(([k, v]) => `${esc(MACRO[k] ?? k)} ${ppt(v)} Pkt.`).join(' · ')}` : ''} · wirkt ${int(pa.inForceDays)} Handelstage nach Verkündung.</p>
      <p class="bill-budget"><span class="muted small">Haushalt:</span> ${costText(pa.bill.cost, pa.bill.area)}</p>
      <p class="muted small">Markterwartung = Parlament ${frac(pa.pParl, fdOf(pa))} × ${gl('Länderkammer')} ${frac(pa.pChamber, fdOf(pa))} × Gericht ${frac(pa.pCourt, fdOf(pa))}. Ohne Spielerstimmen rechnet der Markt mit ${int(pa.baseline)} % Ja-Anteil der Fraktionen. Spielerstimmen zählen mit stetigem Gewicht. Die Börsenaufsicht prüft Handel in betroffenen Werten kurz vor deiner Stimme (die Stimme ruht) und nach deiner Stimmabgabe in der verdeckten Phase.</p>`)}
    ${fold(`${icon('megaphone', { size: 14 })} Reden der Fraktionen <small class="muted">${int(nSpeech)}</small>`, debateHtml(pa.debate), { cls: 'pl-debate' })}
    ${reportHtml(pa.report)}
    ${fold(`Interessenregister <small class="muted">${reg.length ? int(reg.length) : 'leer'}</small>`, regHtml)}
    </div>
  </div></div>`;
}

function stepper(e) {
  const idx = STAGES.findIndex(([k]) => k === e.stage);
  const court = e.stage === 'gericht' || (e.bill.legal ?? 0) > 0;
  return `<ol class="stepper st-ill" aria-label="Verfahrensstand">${STAGES.map(([k, l], i) => {
    const cls = i < idx ? 'done' : i === idx ? 'cur' : 'todo';
    const opt = k === 'gericht';
    const st = cls === 'done' ? 'erledigt' : cls === 'cur' ? 'läuft' : 'folgt';
    return `<li class="${cls}${opt && !court ? ' off' : ''}" ${i === idx ? 'aria-current="step"' : ''}><span class="st-dot" aria-hidden="true">${icon(STAGE_ICON[k], { size: 16 })}${cls === 'done' ? `<i class="st-ok">${icon('check', { size: 10 })}</i>` : ''}</span><span class="st-l">${opt ? `(${esc(l)})` : esc(l)}<span class="sr"> – ${st}</span></span></li>`;
  }).join('')}</ol>`;
}

function pipelineHtml(pa) {
  const list = pa.pipeline ?? [];
  if (!list.length) return none('Gerade ist keine Vorlage im Gesetzgebungsverfahren.');
  return `<ul class="pipe-list">${list.map((e) => {
    const live = e.stage === 'abstimmung';
    const details = `<div class="psplit" aria-label="Wahrscheinlichkeit des Inkrafttretens">
      <span title="Zustimmung im Parlament">Parlament <b>${frac(e.pParl, fdOf(e))}</b></span><span aria-hidden="true">×</span>
      <span title="Zustimmung der Länderkammer">${gl('Länderkammer')} <b>${frac(e.pChamber, fdOf(e))}</b></span><span aria-hidden="true">×</span>
      <span title="Gericht hält das Gesetz (bzw. keine Klage)">${gl('Normenkontrolle', 'Gericht')} <b>${frac(e.pCourt, fdOf(e))}</b></span><span aria-hidden="true">=</span>
      <span>Inkrafttreten <b class="big">${frac(e.probability, 0)}</b></span>
    </div>
    <p class="small">Haushalt: ${costText(e.bill.cost, e.bill.area)}<br>Rechtsrisiko: <b>${frac(e.bill.legal ?? 0, 0)}</b> · Fraktionen ca. ${int(e.baseline)} % Ja</p>
    ${sectorBars(e.bill.effects, e.sectors, { compact: true })}
    ${reasonHtml(e)}
    ${reportHtml(e.report)}
    ${e.debate ? debateHtml(e.debate, { title: 'Debatte zur Vorlage' }) : ''}`;
    return `<li class="pipe ${live ? 'live' : ''}">
    <div class="pipe-h"><b>${esc(e.bill.title)}</b>
      <span class="badge-s src-${esc(e.source)}" title="Herkunft der Vorlage">${esc(SOURCE[e.source] ?? e.source)}</span>
      ${e.compromise ? '<span class="badge-s halt" title="Im Ausschuss abgeschwächt">Kompromiss</span>' : ''}
      ${e.proposer ? `<span class="muted small">von ${player(e.proposer)}</span>` : ''}</div>
    ${stepper(e)}
    <p class="small">${esc(e.stageLabel)} endet in <b>${cd(e.stageEndsAt)}</b> · Inkrafttreten <b>${frac(e.probability, 0)}</b>${live ? ' · <button type="button" class="linkish" data-act="plJump" data-to="plVote">jetzt oben abstimmen</button>' : ''}</p>
    ${live ? '' : `${depotHint(e.bill.effects)}${fold('Details zur Vorlage', details)}`}
  </li>`;
  }).join('')}</ul>
  ${fold('So läuft ein Gesetz', `<p class="muted small">Erste Lesung → Ausschuss (evtl. Kompromissfassung) → Abstimmung → ${gl('Länderkammer')} → bei rechtlich umstrittenen Gesetzen ggf. ${gl('Normenkontrolle')} beim Verfassungsgericht. Die Kurse preisen die Wahrscheinlichkeit des Inkrafttretens laufend ein.</p>`)}`;
}

function historyHtml(pa) {
  if (!pa.history?.length) return `<div class="pad">${none('Noch keine Entscheidungen.')}</div>`;
  const { shown, btn } = capList('hist', pa.history);
  return `<div class="scroll-x"><table class="pl-hist"><thead><tr><th>Vorlage</th><th>Ergebnis</th><th class="num">Ja-Anteil</th><th class="num">Erwartet</th><th class="num">Spieler</th><th>Zeit</th></tr></thead><tbody>
    ${shown.map((h) => `<tr><td><b class="pl-ht">${esc(h.title)}</b><small class="block muted">${esc(SOURCE[h.source] ?? h.source ?? '–')}${h.proposer ? ` · ${esc(h.proposer)}` : ''}</small></td>
      <td>${h.passed ? '<span class="up">✓ beschlossen</span>' : '<span class="down">✗ gescheitert</span>'}${Math.abs((h.passed ? 1 : 0) - (h.expected ?? 0.5)) > 0.5 ? ' <span class="badge-s halt">Überraschung</span>' : ''}<small class="block muted">${esc(h.reason ?? '')}</small></td>
      <td class="num" data-l="Ja">${Number.isFinite(h.share) ? frac(h.share, 0) : '–'}</td><td class="num" data-l="erwartet">${frac(h.expected, 0)}</td>
      <td class="num" data-l="Spieler">${int(h.playerYes)}/${int(h.playerVotes)}${h.conflicts ? ` <span class="muted small">(${int(h.conflicts)} Register)</span>` : ''}</td><td class="pl-when">${when(h.ts)}</td></tr>`).join('')}</tbody></table></div>${btn}`;
}

/** Lobbyregister: Spielerfirmen, die für oder gegen eine Vorlage geworben haben (öffentlich) */
function lobbyRegHtml(pa) {
  if (!pa.lobbyReg?.length) return '';
  const { shown, btn } = capList('lobbyReg', pa.lobbyReg);
  return `<div class="pad">${fold(`Lobbyregister <small class="muted">Spielerfirmen · ${int(pa.lobbyReg.length)}</small>`, `<div class="scroll-x"><table class="mini-t"><thead><tr><th>Firma</th><th>Vorlage</th><th>Richtung</th><th>Tag</th></tr></thead><tbody>
    ${shown.map((l) => `<tr><td>${esc(l.name)} <small class="block muted">${esc(l.founder ?? '')}</small></td><td>${esc(l.title)}</td><td>${l.dir > 0 ? 'dafür' : 'dagegen'}</td><td>${int(l.day)}</td></tr>`).join('')}</tbody></table></div>${btn}`)}</div>`;
}

function renderGesetz() {
  const pa = S.parliament;
  if (!pa) { patch($('#plVote'), `<div class="card"><div class="body">${skelHtml('cards', { n: 2, label: 'Abstimmungen werden geladen …' })}</div></div>`); return; }
  patch($('#plVote'), voteHtml(pa));
  patch($('#plPipe'), pipelineHtml(pa));
  const pm = $('#plPipeMeta');
  if (pm) pm.textContent = pa.pipeline?.length ? `${int(pa.pipeline.length)} ${pa.pipeline.length === 1 ? 'Vorlage' : 'Vorlagen'}` : '';
  const pv = S.population?.preview;
  const secs = pa.id && pa.bill ? sectorBars(pa.bill.effects, pa.sectors) : '';
  patch($('#plWin'), (pv || secs) && pa.id ? `${secs ? `<h3 class="h5 win-h">${icon('briefcase', { size: 16 })} Branchen <small class="muted">Gewinnwirkung</small></h3>${secs}` : ''}
    ${pv ? `<h3 class="h5 win-h">${icon('users', { size: 16 })} Bevölkerung</h3><p class="small muted">Bewegt später Umfragen, ${gl('Konsumklima')} und womöglich Proteste.</p>${impactBars(pv.groups)}` : ''}
    <p class="small"><button type="button" class="linkish" data-act="polSub" data-tab="volk">Stimmung im Land ansehen →</button></p>` : none('Gerade läuft keine Abstimmung.'));
  patch($('#plLaws'), pa.laws?.length ? `<ul class="plain pl-laws">${pa.laws.map((l) => `<li>${icon('doc')} <span>${esc(l.title)} <span class="muted small">– ab ${dayLbl(l.inForceDay, { wd: true })}${S.market ? ` (in ${int(Math.max(0, l.inForceDay - S.market.day))} T)` : ''}${l.cost ? ` · ${l.cost > 0 ? 'kostet' : 'bringt'} ${fmtMrd(toMrd(Math.abs(l.cost), gdpNom()))} pro Jahr` : ''}</span></span></li>`).join('')}</ul>` : none('Derzeit kein beschlossenes Gesetz, das noch auf sein Inkrafttreten wartet.'));
  patch($('#plHist'), historyHtml(pa) + lobbyRegHtml(pa));
  const c = $('#paComments');
  if (pa.id) renderComments(c, `bill:${pa.id}`);
  else if (c._commentsTarget !== null) { c._commentsTarget = null; c._html = null; c.innerHTML = none('Die Debatte öffnet mit der nächsten Abstimmung.'); }
}

// ================================================================ Bevölkerung
const GROUP_NAMES = { arbeit: 'Beschäftigte', rente: 'Rentner', unter: 'Unternehmen', jung: 'Junge Leute', land: 'Land' };
const GROUP_ICON = { arbeit: 'helmet', rente: 'glasses', unter: 'briefcase', jung: 'cap', land: 'tractor' };
const moodWord = (m) => (m >= 70 ? 'sehr zufrieden' : m >= 57 ? 'zufrieden' : m > 43 ? 'gemischt' : m > 30 ? 'unzufrieden' : 'wütend');
/** Balken −0,35 … +0,35 je Gruppe */
function impactBars(groups) {
  const rows = Object.entries(groups ?? {}).sort((a, b) => b[1] - a[1]);
  return `<ul class="plain pop-imp">${rows.map(([k, v]) => `<li><span>${GROUP_ICON[k] ? `${icon(GROUP_ICON[k])} ` : ''}${GROUP_NAMES[k] ?? esc(k)}</span>
    <span class="pop-bar"><span class="${v >= 0 ? 'up' : 'down'}" style="width:${Math.min(50, (Math.abs(v) / 0.35) * 50).toFixed(0)}%;${v >= 0 ? 'left:50%' : `right:50%`}"></span></span>
    <span class="${v > 0.02 ? 'up' : v < -0.02 ? 'down' : 'muted'}">${v > 0.02 ? 'gewinnt' : v < -0.02 ? 'verliert' : 'kaum betroffen'}</span></li>`).join('')}</ul>`;
}
function renderVolk() {
  const pop = S.population;
  if (!pop) { patch($('#plMood'), skelHtml('list', { n: 5, label: 'Stimmung im Volk wird geladen …' })); return; }
  if (!pop.on) { patch($('#plMood'), none('Die Stimmung der Bevölkerung ist in diesem Spiel ausgeschaltet.')); return; }
  const why = pop.groups.filter((g) => g.reasons?.length).map((g) => `<li><b>${icon(g.icon)} ${esc(g.name)}</b><p class="small muted">${g.reasons.map((r) => `${esc(r.label)} <span class="${r.amt >= 0 ? 'up' : 'down'}">${r.amt >= 0 ? '+' : '−'}${int(Math.round(Math.abs(r.amt) * 50))}</span>`).join(' · ')}</p></li>`).join('');
  patch($('#plMood'), `${moodPanelHtml(pop)}<p class="small muted">Zufriedenheit 0–100 je Gruppe, Anteil an den Wählern. Folgt Jobs, Preisen und Wachstum und reagiert verzögert auf Gesetze.</p>
    <ul class="plain pl-groups">${pop.groups.map((g) => `<li><span class="pl-gn">${icon(g.icon)} <b>${esc(g.name)}</b> <small class="muted">${int(Math.round(g.share * 100))} %</small>${groupFacesHtml(g)}</span>
      ${meter(g.mood / 100, { label: `Stimmung ${g.name}`, cls: g.mood >= 57 ? 'ok' : g.mood <= 35 ? 'hi' : 'mid' })}
      <span class="pl-gm ${g.mood >= 57 ? 'up' : g.mood <= 43 ? 'down' : ''}"><b class="num">${int(g.mood)}</b> ${moodWord(g.mood)}${g.trend ? ` <small>${g.trend > 0 ? '▲' : '▼'}${int(Math.abs(g.trend))}</small>` : ''}</span></li>`).join('')}</ul>
    ${fold('Warum? Gründe je Gruppe', why ? `<ul class="plain pl-why">${why}</ul>` : '')}`);
  const c = pop.climate;
  patch($('#plClimMeta'), `${num(c, 1)} Punkte`);
  patch($('#plClimText'), `<p class="small">${c >= 105 ? 'Die Leute geben gern Geld aus – gut für Konsum- und Autowerte.' : c <= 95 ? 'Die Leute halten ihr Geld zusammen – das drückt die Gewinne von Konsum und Automobil.' : 'Das Konsumklima ist ausgeglichen.'} <span class="muted">Wirkt direkt auf die Gewinnerwartung von Konsum (stark) und Automobil (schwächer).</span></p>`);
  paint($('#plClim'), lineChart([{ name: 'Konsumklima', color: 'var(--accent)', points: (pop.climateHist ?? []).map((x) => ({ x: x.day, y: x.v })) }], { yFmt: (v, s) => num(v, s < 0.1 ? 2 : s < 1 ? 1 : 0), xFmt: dayAxis, hlines: [{ y: 100, label: '100' }], endLabel: lastY(pop.climateHist, 'v', 1), empty: 'Verlauf ab dem nächsten Handelstag', hoverFmt: (p) => `${dayHover(p.x)}: ${num(p.y, 1)}` }));
  const L = pop.lastLaw;
  patch($('#plLastLaw'), L ? `<p><b>${esc(L.title)}</b> <span class="muted small">${dayLbl(L.day)} · Einschätzung ${L.by === 'llm' ? 'mit Sprachmodell' : 'nach Regeln'}</span></p>
    ${impactBars(L.groups)}${L.reason ? `<p class="small">${esc(L.reason)}</p>` : ''}
    ${fold(`Stimmen aus dem Volk <small class="muted">${int((L.voices ?? []).length)}</small>`, (L.voices ?? []).map((v) => `<blockquote class="pop-voice ppl-q">${pplPic(v.who, { size: 36, seed: `${v.who}|${v.text}`, role: v.group, mood: (L.groups?.[v.group] ?? 0) >= 0 ? 'smile' : 'worried', label: `Porträt: ${v.who}` })}<span>„${esc(v.text)}“<small class="block muted">– ${esc(v.who)}</small></span></blockquote>`).join(''))}` : none('Noch kein Gesetz beschlossen.'));
  const ev = pop.events ?? [];
  const OUTCOME = { einigung: 'Einigung', zugestaendnis: 'Zugeständnis', abgeebbt: 'Abgeebbt' };
  const ICON = { strike: 'sign', protest: 'megaphone', concession: 'handshake', strikeEnd: 'check-circle', boom: 'party', scandal: 'warn' };
  const { shown, btn } = capList('events', ev);
  const evHtml = (e) => {
    const body = `${e.text ? `<p class="small pop-ev-t">${esc(e.text)}${popKi(e.by)}</p>` : ''}${e.outcome?.text ? `<p class="small pop-ev-out"><b>${esc(OUTCOME[e.outcome.kind] ?? 'Ausgang')}:</b> ${esc(e.outcome.text)}${popKi(e.outcome.by)}</p>` : ''}`;
    const head = `${icon(ICON[e.kind] ?? 'info')} <span class="pl-evt">${esc(e.title)}</span> <span class="muted small">${dayLbl(e.day)}${e.outcome?.kind ? ` · ${esc(OUTCOME[e.outcome.kind] ?? '')}` : ''}</span>`;
    return `<li>${body ? `<details class="tm-fold pl-ev"><summary>${head}</summary><div class="tm-fold-b">${body}</div></details>` : `<p class="pl-ev0">${head}</p>`}</li>`;
  };
  patch($('#plEvents'), `<div class="pl-evgrid">${volkSceneHtml(pop, { day: S.market?.day, ts: dayTs(S.market?.day) ?? undefined })}<div class="pl-evmain">${pop.strikes?.length ? `<p class="small pl-strikes"><b>Laufende Streiks:</b> ${pop.strikes.map((s) => `${esc(s.name)} (bis ${dayLbl(s.until, { wd: true })})`).join(', ')}</p>` : ''}
    ${ev.length ? `<ul class="plain pl-evs">${shown.map(evHtml).join('')}</ul>${btn}` : none('Ruhig im Land – keine Proteste.')}</div></div>
    <p class="small muted">Sinkt die Stimmung einer Gruppe stark, kommt es zu Protesten; Beschäftigte streiken (Kursdruck in der Branche bis zur Einigung). Wiederholte Proteste erzwingen Zugeständnisse, die den Haushalt belasten.</p>`);
  renderPopVoice(pop);
  patch($('#plMap'), mapHtml('mapVolk', { layers: ['stimmung', 'firmen', 'energie'] }));
}

// ================================================================ Vorlagen
function propPreview() {
  const box = $('#propPreview');
  if (!box) return;
  const tk = $('#propTpl')?.value, sec = $('#propSector')?.value;
  const t = S.info?.billTemplates?.[tk];
  if (!t || !sec) { box.innerHTML = ''; return; }
  const title = `${t.title ?? t.label} ${S.info?.sectorPhrase?.[sec] ?? ''}`.trim();
  box.innerHTML = `<p class="prop-title">„${esc(title)}“</p>
    <dl class="kv"><dt>Wirkung auf Gewinne</dt><dd><span class="chip ${t.eff > 0 ? 'pos' : 'neg'}">${arrow(t.eff)} ${esc(sectorName(sec))} ${pct(t.eff * 100, 1)}</span></dd>
    <dt>Haushalt</dt><dd>${costText(t.cost, TEMPLATE_AREA[tk] ?? null)}</dd>
    <dt>Rechtsrisiko</dt><dd>${frac(t.legal ?? 0, 0)}${t.legal ? ' <span class="muted small">(mögliche Normenkontrolle)</span>' : ''}</dd>
    <dt>Politische Richtung</dt><dd>${esc(AXIS[t.axis] ?? t.axis)}</dd></dl>`;
}

function renderVorlagen() {
  const pa = S.parliament, gv = S.government;
  const me = gv?.me;
  const mine = (pa?.proposals ?? []).find((x) => x.mine);
  const needed = pa?.proposals?.[0]?.needed;
  const key = `${loggedIn()}|${me?.party ?? ''}|${mine?.id ?? ''}|${S.info ? 1 : 0}`;
  const tpls = Object.entries(S.info?.billTemplates ?? {});
  const secs = Object.keys(S.info?.sectorPhrase ?? S.info?.sectors ?? {});
  const explain = `<p class="muted small">Nur <b>Parteimitglieder</b> können Vorlagen einbringen – eine offene Vorlage je Spieler. Sie kommt ins Verfahren, sobald genug Spieler mitzeichnen${needed ? ` (${int(needed)} inkl. dir)` : ''}; Regierungsmitglieder brauchen keine Mitzeichner. Ohne Unterstützung verfällt sie nach 7 Tagen.</p>`;
  let form;
  if (!loggedIn()) form = `<p>Zum Einbringen bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>${explain}`;
  else if (!me?.party) form = `<p class="warn">Du bist in keiner Partei.</p>${explain}<button type="button" class="btn ghost" data-act="polSub" data-tab="parteien">Partei beitreten oder gründen</button>`;
  else if (mine) form = `<p>Du hast bereits „<b>${esc(mine.title)}</b>“ eingebracht. Ziehe sie zurück, um eine neue Vorlage einzubringen.</p>${explain}`;
  else {
    form = `<form id="propForm" novalidate>
      <div class="field"><label for="propTpl">Baustein</label><select id="propTpl">${tpls.map(([k, t]) => `<option value="${esc(k)}">${esc(t.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="propSector">Branche</label><select id="propSector">${secs.map((k) => `<option value="${esc(k)}">${esc(sectorName(k))}</option>`).join('')}</select></div>
      <div id="propPreview" class="prop-prev" aria-live="polite"></div>
      <button type="submit" class="btn">Vorlage einbringen</button></form><div id="popAskBox" class="pv-box"></div>${explain}`;
  }
  if (patchOnce($('#plPropForm'), key, form)) propPreview();
  renderAsk();   // „Frag das Volk“ (popvoice.js)
  const props = pa?.proposals ?? [];
  patch($('#plProps'), props.length ? `<ul class="prop-list">${props.map((x) => `<li>
      <div class="pipe-h"><b>${esc(x.title)}</b>${x.byGov ? ' <span class="badge-s earn" title="Von einem Regierungsmitglied – braucht keine Mitzeichner">Regierung</span>' : ''}${x.mine ? ' <span class="badge-s battle">deine</span>' : ''}</div>
      <p class="small muted">von ${player(x.by)}${x.party ? ` (${esc(x.party)})` : ''} · ${when(x.ts)} · ${esc(AXIS[x.axis] ?? x.axis ?? '')}</p>
      ${sectorBars(x.effects, null, { compact: true })}
      <p class="small">Haushalt: ${costText(x.cost, x.area)}</p>
      <div class="cosign">${meter((x.cosigners + 1) / Math.max(1, x.needed), { label: 'Unterstützer', cls: x.cosigners + 1 >= x.needed ? 'ok' : '' })}<span class="small">${int(x.cosigners + 1)} / ${int(x.needed)} Unterstützer</span>
        ${loggedIn() && !x.mine ? `<button type="button" class="btn small ${x.signed ? '' : 'ghost'}" data-act="cosign" data-id="${esc(x.id)}" aria-pressed="${!!x.signed}">${x.signed ? '✓ Mitgezeichnet' : 'Mitzeichnen'}</button>` : ''}
        ${x.mine ? `<button type="button" class="btn small sell" data-act="withdrawBill" data-id="${esc(x.id)}">Zurückziehen</button>` : ''}</div>
    </li>`).join('')}</ul>` : none('Keine offenen Vorlagen. Hier landen Vorlagen von Spielern, die noch Mitzeichner suchen.'));
}

// ================================================================ Parteien & Wahl
function posBars(pos) {
  return `<div class="posbars">${Object.entries(POS).map(([k, [l, hint]]) => {
    const v = Math.max(-1, Math.min(1, Number(pos?.[k]) || 0));
    const left = v < 0 ? 50 + v * 50 : 50;
    return `<span class="pb" title="${esc(`${l}: ${num(v, 2)} (${hint})`)}"><small>${esc(l)}</small><span class="pbar" role="img" aria-label="${esc(`${l} ${num(v, 1)}`)}"><i class="${v < 0 ? 'neg' : 'pos'}" style="left:${left.toFixed(1)}%;width:${(Math.abs(v) * 50).toFixed(1)}%"></i></span></span>`;
  }).join('')}</div>`;
}

function noConfHtml(gv) {
  const nc = gv.noConfidence;
  if (!nc) return '';
  return `<div class="card nc-card"><h2 class="card-h"><span>${gl('Misstrauensvotum')} läuft</span> <span class="cd" data-until="${nc.endsAt}">${countdown(nc.endsAt - now())}</span></h2><div class="body">
    <p><b>${esc((nc.alt ?? []).join('/'))}</b> wollen die Regierung ablösen. ${int(nc.voters)} ${plural(nc.voters, 'Spielerstimme', 'Spielerstimmen')} bisher.</p>
    ${noConfSpeechesHtml(nc)}
    ${loggedIn() ? `<div class="vote-btns" role="group" aria-label="Misstrauensvotum">
      <button type="button" class="btn buy" data-act="ncVote" data-yes="1" aria-pressed="${nc.myVote === true}">${nc.myVote === true ? '✓ ' : ''}Ja – neue Regierung</button>
      <button type="button" class="btn sell" data-act="ncVote" data-yes="0" aria-pressed="${nc.myVote === false}">${nc.myVote === false ? '✓ ' : ''}Nein – Regierung bleibt</button></div>` : '<p>Zum Abstimmen bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>'}
    <p class="muted small">Ein erfolgreiches Misstrauensvotum bringt eine neue Koalition und erhöht kurzfristig die Schwankungen am Markt.</p></div></div>`;
}

function renderParteien() {
  const gv = S.government;
  if (!gv) { patch($('#plSeats'), skelHtml('chart', { label: 'Sitzverteilung wird geladen …' })); return; }
  const coal = new Set(gv.coalition?.parties ?? []);
  patch($('#plNoConf'), noConfHtml(gv));
  patch($('#plElMap'), mapHtml('mapWahl', { layers: ['wahl', 'stimmung'] }));
  // Sitze
  const seated = gv.parties.filter((p) => p.seats > 0).sort((a, b) => (coal.has(b.id) - coal.has(a.id)) || (a.pos?.markt ?? 0) - (b.pos?.markt ?? 0));   // wie im Halbrund
  patch($('#plHemi'), seatsHtml(gv));
  const nh = nightHtml(gv, now());
  $('#plNightCard').hidden = !nh;
  patch($('#plNight'), nh);
  armNight($('#plNight'));
  $('#plSeatsMeta').textContent = `${int(gv.seatsTotal)}\u00a0Sitze`;
  patch($('#plSeats'), `<ul class="seat-legend">${seated.map((p) => `<li>${pmark(p, 18)}<b>${esc(p.short)}</b> <span class="muted" title="${esc(p.name)}">${esc(p.name)}</span><span class="num">${int(p.seats)}</span>${coal.has(p.id) ? '<span class="badge-s earn" title="Regierungspartei">Reg.</span>' : '<span></span>'}</li>`).join('')}</ul>
    <p class="muted small">Links die Regierung, rechts die Opposition, jeweils von staatsnah bis marktliberal; umrandete Figuren: Regierungsparteien; außen der Bogen je Fraktion. ${gl('Sperrklausel')}: ${frac(gv.threshold, 0)}.</p>`);
  // Regierung
  const c = gv.coalition;
  const mins = gv.ministers ?? [];
  patch($('#plGov'), c ? `<p>${c.parties.map((id) => partyLabel(id, 26)).join('<span class="coal-plus" aria-hidden="true">+</span><span class="sr">und</span>')} · <b>${int(c.seats)}</b> von ${int(gv.seatsTotal)}\u00a0Sitzen</p>
    <p class="ppl-head">${mins.some((m) => m.player && m.name === c.head) ? '' : pplPic(c.head, { size: 48, role: 'minister', mood: 'smile', cls: 'ppl-inl' })}<span>Regierungschef/in: <b>${esc(c.head)}</b> <span class="muted small">seit ${when(c.formedAt)}</span></span></p>
    ${declarationHtml(c.declaration, { open: false })}
    <h3 class="h4">Koalitionsvertrag</h3>
    <ul class="agenda">${c.agenda.map((a) => `<li class="${a.done ? 'done' : ''}"><span aria-hidden="true">${a.done ? '✓' : '○'}</span> ${esc(a.title)}${a.done ? ' <span class="sr">(umgesetzt)</span>' : ''}</li>`).join('')}</ul>
    ${fold(`Kabinett <small class="muted">${int(mins.length)} Ressorts</small>`, `<div class="scroll-x"><table class="mini-t cab-t"><thead><tr><th>Ressort <span class="cab-hint">· Sektoren: nur Abbau</span></th><th>Leitung · Partei</th></tr></thead><tbody>
    ${mins.map((m) => `<tr class="${m.player ? 'me' : ''}"><td>${esc(ministryName(m.id))}${m.sectors?.length ? `<small class="block muted">${m.sectors.map((s) => esc(sectorName(s))).join(', ')}</small>` : ''}</td><td>${m.player ? `${player(m.name)} <span class="badge-s battle">Spieler</span>` : `${pplPic(m.name, { size: 32, role: 'minister', cls: 'ppl-inl' })}${esc(m.name)}`}<small class="block muted">${(() => { const mp = S.government?.parties?.find((p) => p.short === m.party || p.id === m.party); return mp ? `<span class="pty-l">${pmark(mp, 14)}${esc(m.party)}</span>` : esc(m.party ?? '–'); })()}</small></td></tr>`).join('')}</tbody></table></div>`)}`
    : '<p class="warn">Keine Mehrheit – geschäftsführende Regierung.</p>');
  // Wahl
  const e = gv.election ?? {};
  const ballot = gv.parties.filter((p) => p.onBallot);
  const lr = gv.lastResult;
  const em = $('#plElMeta');
  if (em) em.innerHTML = e.done ? 'vorbei' : `in ${cd(e.at)}`;
  const open = !e.done && e.open !== false;
  const mt = gv.coalition?.midterm;
  const legis = `Eine Legislatur dauert ${int(e.termSeasons ?? 2)} Saisons; gewählt wird zur Mitte jeder zweiten Saison.`;
  patch($('#plElection'), `${e.done ? none(`Die Wahl dieser Legislatur ist vorbei. Die nächste Parlamentswahl ist in Saison ${int(e.next?.season)}${e.next ? `, voraussichtlich ${esc(when(e.next.at))}` : ''}. ${legis}`)
      : !open ? `<p class="small"><b>Nächste Parlamentswahl: Saison ${int(e.season)}</b>, voraussichtlich ${esc(when(e.at))} (in ${cd(e.at)}). Diese Saison ist die zweite Hälfte der Legislatur: Gesetze, Umfragen und Misstrauensvoten laufen weiter, gewählt wird nicht. Der Stimmzettel öffnet mit Beginn der Wahlsaison.</p>
        ${mt ? `<p class="small muted">Halbzeitbilanz der Koalition: ${int(mt.done)} von ${int(mt.total)} Vorhaben umgesetzt${mt.tone === 'streit' ? ' – Streit im Koalitionsausschuss' : ''}.</p>` : ''}<p class="muted small">${legis}</p>`
      : `<p class="small">Wahl ${when(e.at)} · ${int(e.voters)} Spielerstimmen · Gewicht der Spielerstimmen <b>${frac(e.weight, 0)}</b> <span class="muted">(0 % bis zum Quorum, sonst gemischt mit den Umfragen)</span></p>`}
    ${open && loggedIn() ? `<h3 class="h4">Stimmzettel</h3><div class="ballot" role="group" aria-label="Stimmzettel">${ballot.map((p) => `<button type="button" class="ballot-btn" data-act="elVote" data-id="${esc(p.id)}" aria-pressed="${e.myVote === p.id}">${pmark(p, 26)}<b>${esc(p.short)}</b> <span>${esc(p.name)}</span>${e.myVote === p.id ? ' <span class="up">✓</span>' : ''}</button>`).join('')}</div>
      <p class="muted small">${e.myVote ? `Deine Stimme: <b>${esc(partyOf(e.myVote)?.short ?? e.myVote)}</b> – bis zur Wahl änderbar.` : 'Du hast noch nicht gewählt.'} Spielerparteien stehen ab ${int(gv.minMembers)} Mitgliedern auf dem Stimmzettel.</p>`
      : open ? '<p>Zum Wählen bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>' : ''}
    ${open ? pledgesHtml(e.pledges) : ''}
    ${lr ? fold(lr.initial ? 'Ausgangslage der Legislatur' : 'Letztes Wahlergebnis', `<table class="mini-t"><thead><tr><th>Partei</th><th class="num">Stimmen</th><th class="num">Sitze</th></tr></thead><tbody>
      ${Object.entries(lr.shares ?? {}).sort((a, b) => b[1] - a[1]).map(([id, v]) => `<tr><td>${partyLabel(id)}</td><td class="num">${frac(v, 1)}</td><td class="num">${int(lr.seats?.[id] ?? 0)}</td></tr>`).join('')}</tbody></table>
      ${lr.initial ? '' : `<p class="muted small">${int(lr.turnout)} Spielerstimmen${Number.isFinite(lr.weight) ? ` · Gewicht ${frac(lr.weight, 0)}` : ''}</p>`}`) : ''}`);
  // Umfragen
  const polls = gv.polls ?? [];
  const last = polls[0];
  const { rows: pollRows, rest: pollRest, fromPoll } = pollTable(gv.parties, last);
  const maxV = Math.max(0.01, ...pollRows.map((r) => r.v));
  patch($('#plPolls'), `<p class="small">${fromPoll ? `${esc(last.institute)} · ${dayLbl(last.day)}` : last ? 'Projektion – eine neue Partei auf dem Stimmzettel ist in der letzten Umfrage noch nicht erfasst' : 'Noch keine veröffentlichte Umfrage – Projektion'}</p>
    ${pollRows.map(({ p, v }) => `<div class="poll-row"><span>${pmark(p, 18)}${esc(p.short)}</span><span class="pollbar"><i style="width:${((v / maxV) * 100).toFixed(1)}%;background:${color(p.color)}"></i></span><span class="num">${frac(v, 1)}</span></div>`).join('')}
    ${pollRest >= 0.0005 ? `<div class="poll-row poll-rest"><span class="muted">Sonstige</span><span class="pollbar"><i style="width:${((pollRest / maxV) * 100).toFixed(1)}%"></i></span><span class="num muted">${frac(pollRest, 1)}</span></div>` : ''}`);
  const chron = [...polls].reverse();
  const shown = gv.parties.filter((p) => chron.some((x) => x.shares?.[p.id] !== undefined));
  paint($('#plPollChart'), lineChart(shown.map((p) => ({ name: p.short, color: color(p.color), points: chron.filter((x) => x.shares?.[p.id] !== undefined).map((x) => ({ x: x.day, y: x.shares[p.id] * 100 })) })), {
    legend: true, yFmt: (v) => `${num(v, 0)}\u00a0%`, xFmt: dayAxis, hlines: [{ y: (gv.threshold ?? 0.05) * 100, label: '5-%-Hürde' }], yMin: 0,
    empty: 'Der Verlauf erscheint nach den ersten Umfragen', hoverFmt: (pt) => `${dayHover(pt.x)}: ${num(pt.y, 1)}\u00a0%`,
  }));
  // Parteien
  const me = gv.me;
  // Umfrage-Spalte aus derselben Quelle wie die Balken (pollTable): gleiche Umfrage, gleiche Rundung, zusammen 100 %;
  // Parteien nicht auf dem Stimmzettel stehen in keiner Umfrage
  const pollOf = new Map(pollRows.map(({ p, v }) => [p.id, v]));
  patch($('#plParties'), `<div class="scroll-x"><table class="pl-parties"><thead><tr><th>Partei</th><th>Positionen</th><th class="num">Sitze</th><th class="num" title="${fromPoll ? `${esc(last.institute)} · ${esc(dayLbl(last.day))}` : 'Projektion'} – wie die Umfrage-Balken">Umfrage</th><th class="num">Mitglieder</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
    ${gv.parties.map((p) => `<tr class="${me?.party === p.id ? 'me' : ''}"><td>${pmark(p, 30)}<b>${esc(p.short)}</b> ${esc(p.name)}${p.npc ? '' : ` <span class="badge-s battle">Spielerpartei</span>${p.onBallot ? '' : ` <span class="badge-s halt" title="Mindestens ${int(gv.minMembers)} Mitglieder nötig">nicht auf dem Stimmzettel</span>`}`}
        ${p.npc ? '' : `<small class="block muted">Gründer/in ${esc(p.founder ?? '–')}${p.memberNames?.length ? ` · ${p.memberNames.map((n) => esc(n)).join(', ')}` : ''}${p.funds ? ` · Kasse ${eur(p.funds, 0)}` : ''}</small>`}</td>
      <td class="pl-pos">${posBars(p.pos)}</td><td class="num" data-l="Sitze">${int(p.seats)}</td><td class="num" data-l="Umfrage">${pollOf.has(p.id) ? frac(pollOf.get(p.id), 1) : '–'}</td><td class="num" data-l="Mitglieder">${p.npc ? '–' : int(p.members)}</td>
      <td class="pty-act">${!loggedIn() ? '' : me?.party === p.id ? '<button type="button" class="btn small sell" data-act="partyLeave">Austreten</button>' : me?.party ? '' : `<button type="button" class="btn small ghost" data-act="partyJoin" data-id="${esc(p.id)}" data-name="${esc(p.short)}">Beitreten</button>`}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted small pad">Positionen von −1 bis +1: ${Object.values(POS).map(([l, h]) => `${esc(l)} (${esc(h)})`).join(' · ')}.</p>`);
  // Mein Amt
  let office;
  if (!loggedIn()) office = '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  else {
    const mp = partyOf(me?.party);
    office = `<p>Partei: ${mp ? `${pmark(mp, 22)}<b>${esc(mp.name)}</b> (${esc(mp.short)})` : '<span class="muted">keine</span>'}${me?.mp ? ' · <span class="badge-s battle">Abgeordnete/r</span>' : ''}</p>
      ${me?.office ? `<div class="corp-box"><p><b>${esc(me.office.ministry)}</b></p>
        ${me.office.sectors?.length ? `<p class="warn">Handelsbeschränkung (Interessenkonflikt): Aktien aus ${me.office.sectors.map((s) => esc(sectorName(s))).join(', ')} darfst du nur verkaufen bzw. Short-Positionen eindecken – kein Positionsaufbau, solange du im Amt bist. Orders dagegen lehnt die Börse ab.</p>` : '<p class="muted small">Als Regierungschef/in gilt keine sektorbezogene Handelsbeschränkung.</p>'}</div>`
        : `<p class="muted small">Kein Regierungsamt. Sitzt deine Spielerpartei in der Koalition, besetzen ihre Mitglieder Ministerien – wer ein Ressort leitet, darf Aktien der zugehörigen Sektoren nur noch abbauen.</p>`}
      ${me?.mp ? '<p class="muted small">Als Abgeordnete/r stehst du bei Abstimmungen im Interessenregister.</p>' : ''}
      ${me?.office || me?.mp ? `<p class="muted small">Als Amtsträger/in bekommst du gelegentlich Bürgerfragen (Karte „Bürgerfragen“).${me?.civic ? ` Bürgernähe in dieser Saison: <b>${int(me.civic)}</b>.` : ''}</p>` : ''}`;
  }
  patch($('#plOffice'), office);
  // KI-Texte (polai.js): Wahlkampf-Szenen, Koalitionsverhandlungen, Wahlprogramme, Bürgerfragen
  const pa = S.parliament;
  const sc = scenesHtml(pa?.ai?.scenes);
  patch($('#plScenes'), (sc || (c?.talks ? '' : none('TV-Duell, Kundgebungen und Koalitionsverhandlungen erscheinen hier, sobald der Wahlkampf läuft.'))) + (c?.talks ? `<h3 class="h4">Koalition</h3>${talksHtml(c.talks)}` : ''));
  patch($('#plPrograms'), programsHtml(gv));
  const mp = gv.parties.find((p) => !p.npc && p.id === me?.party);
  patchOnce($('#plProgForm'), `${loggedIn()}|${me?.party ?? ''}|${me?.founder ? 1 : 0}|${mp?.program?.text ?? ''}`, programFormHtml(gv));
  renderQuestions($('#plQuestions'), pa, gv);
  // Partei gründen
  const fkey = `${loggedIn()}|${me?.party ?? ''}`;
  let found;
  if (!loggedIn()) found = '<p>Zum Gründen bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  else if (me?.party) found = `<p class="muted">Du bist bereits Mitglied einer Partei. Zum Gründen erst austreten.</p>`;
  else {
    found = `<p class="muted small">Eigene Partei mit Positionen zu Markt, Staat und Ökologie – kostet ${eur(gv.foundCost ?? 5000, 0)}.</p>
      <details class="tm-fold pl-found"><summary>Formular öffnen</summary><div class="tm-fold-b"><form id="foundForm" novalidate>
      <div class="row2"><div class="field"><label for="fpName">Name (3–32 Zeichen)</label><input id="fpName" maxlength="32" autocomplete="off" required></div>
        <div class="field"><label for="fpShort">Kürzel (2–5, A–Z/0–9)</label><input id="fpShort" class="upper" maxlength="5" autocomplete="off" required></div></div>
      ${Object.entries(POS).map(([k, [l, hint]]) => `<div class="field"><label for="fp-${k}">${esc(l)}: <b id="fp-${k}-v">0,0</b> <small>(${esc(hint)})</small></label><input id="fp-${k}" data-axis="${k}" type="range" min="-1" max="1" step="0.1" value="0"></div>`).join('')}
      <p class="muted small">Gründung kostet <b>${eur(gv.foundCost ?? 5000, 0)}</b> aus dem Hauptdepot. Auf den Stimmzettel kommt die Partei ab ${int(gv.minMembers)} Mitgliedern; mit ${frac(gv.threshold, 0)} der Stimmen zieht sie ins Parlament ein. Positionen bestimmen, welche Vorlagen deine Fraktion unterstützt.</p>
      <button type="submit" class="btn">Partei gründen (${eur(gv.foundCost ?? 5000, 0)}) …</button></form></div></details>`;
  }
  patchOnce($('#plFound'), fkey, found);
}

// ================================================================ Haushalt & Lobby
function renderHaushalt() {
  const gv = S.government;
  if (!gv) { patch($('#plBudget'), skelHtml('table', { label: 'Haushalt wird geladen …' })); return; }
  const b = gv.budget ?? {};
  const k = (l, v, sub = '') => `<div class="td-kpi"><small>${l}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  patch($('#plBudget'), `<div class="pl-kpis">
      ${k('Schulden', `${num(b.debt, 1)}\u00a0%`, `des BIP${b.breakdown ? ` · ${fmtMrd(b.breakdown.debtMrd)}` : ''}`)}
      ${k('Defizit', `${num(b.deficit, 2)}\u00a0%`, `des BIP${b.breakdown ? ` · ${fmtMrd(Math.abs(b.breakdown.deficitMrd))}` : ''}`)}
      ${k('davon strukturell', `${num(b.structural, 2)}\u00a0%`, Math.abs(b.pending ?? 0) >= 0.005 ? `${(b.pending ?? 0) > 0 ? '+' : '−'}${num(Math.abs(b.pending), 2)}\u00a0Pp. beschlossen, noch im Aufbau` : '')}
      ${k(gl('Rating'), esc(b.rating ?? '–'))}
      ${k(gl('Risikoaufschlag'), `${num(b.riskPremium, 2)}\u00a0Pp.`)}
      ${k('Lage', `<span class="${b.crisis ? 'down' : 'up'}">${b.crisis ? `${icon('warn')} Haushaltskrise` : `${icon('check')} stabil`}</span>`)}
    </div>
    <p class="muted small">Beschlossene Gesetze verändern das strukturelle Defizit: Ihre Kosten (in % BIP p. a.) bauen sich nach dem Inkrafttreten über einige Wochen auf und sind nach etwa einer Legislatur (zwei Saisons) zur Hälfte gegenfinanziert. Der konjunkturelle Teil folgt den Konjunkturdaten mit Verzögerung. Schulden über 80 % und Defizite über 3 % erhöhen den Risikoaufschlag auf Wiborien-Anleihen; über 1,2 Pp. gilt das Land als in der Haushaltskrise – das kostet die Regierung Zustimmung. <button type="button" class="linkish" data-act="sym" data-sym="WIB10">Zur 10-jährigen Anleihe</button></p>`);
  patch($('#plBudgetSplit'), budgetBreakdownHtml(b, { fold }));
  patch($('#plBudgetTax'), playerTaxHtml(b) || skelHtml('text', { n: 3 }));
  patch($('#plBudgetLaws'), lawsBudgetHtml(b, S.parliament?.laws ?? []) || skelHtml('list', { n: 3 }));
  patch($('#plBudgetYears'), yearsHtml(b));
  const hist = b.history ?? [];
  paint($('#plDebt'), lineChart([{ name: 'Schulden', color: 'var(--gold)', points: hist.map((x) => ({ x: x.day, y: x.debt })) }], { yFmt: (v) => `${num(v, 0)}\u00a0%`, xFmt: dayAxis, hlines: [{ y: 80, label: '80 %' }], endLabel: lastY(hist, 'debt', 1, '\u00a0%'), empty: 'Verlauf ab dem nächsten Handelstag', hoverFmt: (p) => `${dayHover(p.x)}: ${num(p.y, 1)}\u00a0%` }));
  paint($('#plDef'), lineChart([{ name: 'Defizit', color: 'var(--down)', points: hist.map((x) => ({ x: x.day, y: x.deficit })) }], { yFmt: (v, s) => `${num(v, s < 1 ? 1 : 0)}\u00a0%`, xFmt: dayAxis, hlines: [{ y: 3, label: '3 %' }], endLabel: lastY(hist, 'deficit', 2, '\u00a0%'), empty: 'Verlauf ab dem nächsten Handelstag', hoverFmt: (p) => `${dayHover(p.x)}: ${num(p.y, 2)}\u00a0%` }));
  const lobby = gv.lobby ?? [];
  const lob = capList('lobby', lobby);
  patch($('#plLobby'), lobby.length ? `<div class="scroll-x"><table class="pl-lobby"><thead><tr><th>Zeit</th><th>Spender/in</th><th>Partei</th><th class="num">Betrag</th><th>Interesse</th></tr></thead><tbody>
    ${lob.shown.map((l) => `<tr><td>${when(l.ts)}</td><td>${player(l.name)}</td><td>${esc(l.party)}</td><td class="num">${eur(l.amount, 0)}</td><td>${esc(sectorName(l.sector))} <span class="${l.direction === 'Belastung' ? 'down' : 'up'}">${esc(l.direction)}</span></td></tr>`).join('')}</tbody></table></div>${lob.btn}`
    : `<div class="pad">${none('Noch keine Spenden eingetragen.')}</div>`);
  const dkey = `${loggedIn()}|${gv.parties.map((p) => p.id).join(',')}`;
  let form;
  if (!loggedIn()) form = '<p>Zum Spenden bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  else {
    form = `<form id="donateForm" novalidate>
      <div class="row2"><div class="field"><label for="dParty">Partei</label><select id="dParty">${gv.parties.map((p) => `<option value="${esc(p.id)}">${esc(p.short)} – ${esc(p.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="dAmount">Betrag (€, ab ${eur(gv.lobbyMin ?? 5000, 0)})</label><input id="dAmount" type="number" inputmode="numeric" min="${gv.lobbyMin ?? 5000}" step="1000" value="${gv.lobbyMin ?? 5000}"></div></div>
      <div class="row2"><div class="field"><label for="dSector">Interessengebiet</label><select id="dSector">${Object.keys(S.info?.sectors ?? {}).map((k) => `<option value="${esc(k)}">${esc(sectorName(k))}</option>`).join('')}</select></div>
        <fieldset class="dir"><legend>Richtung</legend><label class="check"><input type="radio" name="dDir" value="plus" checked> Förderung</label><label class="check"><input type="radio" name="dDir" value="minus"> Belastung</label></fieldset></div>
      <p class="muted small">Spenden landen mit deinem Namen im öffentlichen ${gl('Lobbyregister')}. Vorlagen, die dem Sektor nützen (Förderung) bzw. schaden (Belastung), kommen eher auf die Tagesordnung, Regierungsfraktionen stimmen eher zu. Das Geld ist weg.</p>
      <button type="submit" class="btn">Spenden …</button></form>`;
  }
  patchOnce($('#plDonate'), dkey, form);
  const ch = gv.chamber?.pos ?? {};
  patch($('#plChamber'), `${posBars(ch)}
    <p class="small">Die ${gl('Länderkammer')} spiegelt die Stimmung zur letzten Wahl (mit Streuung). Je weiter eine Vorlage von ihrer Haltung entfernt ist, desto eher legt sie Einspruch ein – die Wahrscheinlichkeit dafür steht bei jeder Vorlage im Verfahren.</p>
    ${gv.chamber?.formedAt ? `<p class="muted small">Zusammensetzung seit ${when(gv.chamber.formedAt)}.</p>` : ''}`);
}

// ================================================================ Aktionen
async function act(type, data, ok, apply) {
  try {
    const r = await request(type, data);
    apply?.(r);
    if (ok) toast(ok, 'ok');
    return r;
  } catch (err) { toast(err.message, 'err'); return null; }
}
const applyGov = (r) => { if (r?.government) mergeGovernment(r.government, true); };
const applyPa = (r) => { if (r?.parliament) mergeParliament(r.parliament, true); };
const refreshMe = async () => { try { S.profile = (await request('me')).profile; changed('profile'); } catch { /* egal */ } };

async function onClick(e) {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const k = a.dataset.act;
  if (k === 'polSub') {
    setPolTab(a.dataset.tab); render();
    const to = a.dataset.anchor && document.getElementById(a.dataset.anchor);
    if (to) (to.closest('.card') ?? to).scrollIntoView({ block: 'start', behavior: 'smooth' });
    else if (!a.classList.contains('pl-k')) $('#v-parlament .pol-tabs [aria-selected="true"]')?.focus({ preventScroll: true });
    if (!to) tabsToTop($('#v-parlament .pol-tabs'));
    refresh(); return;
  }
  if (k === 'plMore') { const key = a.dataset.k; if (moreOpen.has(key)) moreOpen.delete(key); else moreOpen.add(key); render(); return; }
  if (k === 'plJump') { document.getElementById(a.dataset.to)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (k === 'vote') {
    if (!S.parliament?.id) return;
    await act('vote', { billId: S.parliament.id, yes: a.dataset.yes === '1' }, `Stimme gezählt: ${a.dataset.yes === '1' ? 'Ja' : 'Nein'}`, applyPa);
  } else if (k === 'cosign') {
    const was = a.getAttribute('aria-pressed') === 'true';
    await act('cosign', { id: a.dataset.id }, was ? 'Mitzeichnung zurückgezogen.' : 'Vorlage mitgezeichnet.', applyPa);
  } else if (k === 'withdrawBill') {
    if (await ask({ title: 'Vorlage zurückziehen?', text: 'Die Vorlage und alle Mitzeichnungen werden gelöscht.', ok: 'Zurückziehen', danger: true })) await act('withdrawBill', { id: a.dataset.id }, 'Vorlage zurückgezogen.', applyPa);
  } else if (k === 'elVote') {
    await act('electionVote', { partyId: a.dataset.id }, `Stimme gezählt: ${partyOf(a.dataset.id)?.short ?? ''} – bis zur Wahl änderbar.`, applyGov);
  } else if (k === 'ncVote') {
    await act('noConfidenceVote', { yes: a.dataset.yes === '1' }, `Stimme zum Misstrauensvotum gezählt: ${a.dataset.yes === '1' ? 'Ja' : 'Nein'}`, applyGov);
  } else if (k === 'partyJoin') {
    if (await act('partyJoin', { partyId: a.dataset.id }, `Partei beigetreten – willkommen in der ${a.dataset.name}!`, applyGov)) refreshMe();
  } else if (k === 'partyLeave') {
    if (!(await ask({ title: 'Aus der Partei austreten?', text: 'Ämter gehen verloren. Bist du das letzte Mitglied einer Spielerpartei, löst sie sich auf.', ok: 'Austreten', danger: true }))) return;
    if (await act('partyLeave', {}, 'Aus der Partei ausgetreten.', applyGov)) refreshMe();
  }
}

async function onSubmit(e) {
  const f = e.target;
  if (f.id === 'propForm') {
    e.preventDefault();
    const t = S.info?.billTemplates?.[$('#propTpl').value];
    const title = `${t?.title ?? t?.label ?? ''} ${S.info?.sectorPhrase?.[$('#propSector').value] ?? ''}`;
    if (!(await ask({ title: 'Vorlage einbringen?', html: `<p>„<b>${esc(title)}</b>“</p><p class="muted small">Die Vorlage erscheint öffentlich mit deinem Namen. Sie kommt ins Verfahren, sobald genug Spieler mitzeichnen.</p>`, ok: 'Einbringen' }))) return;
    await act('propose', { template: $('#propTpl').value, sector: $('#propSector').value }, 'Vorlage eingebracht – jetzt Mitzeichner finden!', applyPa);
  } else if (f.id === 'foundForm') {
    e.preventDefault();
    const name = $('#fpName').value.trim(), short = $('#fpShort').value.trim().toUpperCase();
    if (name.length < 3) { toast('Parteiname: 3–32 Zeichen', 'err'); $('#fpName').focus(); return; }
    if (!/^[A-ZÄÖÜ0-9]{2,5}$/.test(short)) { toast('Kürzel: 2–5 Großbuchstaben oder Ziffern', 'err'); $('#fpShort').focus(); return; }
    const pos = Object.fromEntries(Object.keys(POS).map((k) => [k, Number($(`#fp-${k}`).value)]));
    const cost = S.government?.foundCost ?? 5000;
    const ok = await ask({ title: 'Partei gründen?', html: `<p><b>${esc(name)}</b> (${esc(short)})</p><p>${Object.entries(POS).map(([k, [l]]) => `${esc(l)} ${num(pos[k], 1)}`).join(' · ')}</p><p class="warn">Die Gründung kostet ${eur(cost, 0)} (Registrierung, Satzung, Notar) aus deinem Hauptdepot – das Geld ist weg.</p>`, ok: `Gründen (${eur(cost, 0)})` });
    if (!ok) return;
    if (await act('partyFound', { name, short, pos }, `Partei „${name}“ gegründet. Ab ${int(S.government?.minMembers ?? 3)} Mitgliedern steht sie auf dem Stimmzettel.`, applyGov)) refreshMe();
  } else if (f.id === 'donateForm') {
    e.preventDefault();
    const partyId = $('#dParty').value, amount = Math.round(Number($('#dAmount').value)), sector = $('#dSector').value;
    const direction = f.querySelector('input[name="dDir"]:checked')?.value ?? 'plus';
    const min = S.government?.lobbyMin ?? 5000;
    if (!(amount >= min)) { toast(`Spenden ab ${eur(min, 0)}`, 'err'); $('#dAmount').focus(); return; }
    const p = partyOf(partyId);
    const ok = await ask({
      title: 'Spende bestätigen', danger: true, ok: `${eur(amount, 0)} spenden`,
      html: `<p><b>${eur(amount, 0)}</b> an <b>${esc(p?.name ?? partyId)}</b> – Interesse: ${esc(sectorName(sector))} (${direction === 'minus' ? 'Belastung' : 'Förderung'}).</p>
        <p class="warn">Die Spende wird <b>öffentlich</b> mit deinem Namen im Lobbyregister eingetragen. Das Geld wird sofort aus deinem Hauptdepot abgebucht und ist weg – es gibt keine Rendite und keine Erstattung.</p>`,
    });
    if (!ok) return;
    await act('lobby', { partyId, amount, sector, direction }, `Spende über ${eur(amount, 0)} an ${p?.short ?? p?.name ?? partyId} eingetragen.`, applyGov);
  }
}

function onInput(e) {
  const t = e.target;
  if (t.id === 'propTpl' || t.id === 'propSector') propPreview();
  else if (t.dataset?.axis && t.id?.startsWith('fp-')) { const o = $(`#${t.id}-v`); if (o) o.textContent = num(Number(t.value), 1); }
}

export function initPolitics() {
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);
  initPopVoice();
  initElection();
  initPolAi({ applyPa, applyGov });
  sub('parliament government profile population portfolio', () => { if (S.view === 'parlament') render(); });
  on('population', (m) => { S.population = m.population; changed('population'); });
  // Stufenwechsel ohne Broadcast abfangen: fällige Stufen neu laden
  let lastRefresh = 0;
  setInterval(() => {
    if (S.view !== 'parlament' || !S.parliament || now() - lastRefresh < 5000) return;
    if ((S.parliament.pipeline ?? []).some((e) => e.stageEndsAt < now() - 1500)) { lastRefresh = now(); refresh(); }
  }, 2000);
}

/** Persönliche Ansichten neu laden (Vorlagen und Mitzeichnungen werden nicht an alle gesendet) */
async function refresh() {
  try {
    const [pa, gv] = await Promise.all([request('parliament'), request('government')]);
    mergeParliament(pa.parliament, true);
    mergeGovernment(gv.government, true);
  } catch { /* egal */ }
}

export async function showParliament() {
  render();
  try {
    const [pa, gv, pop] = await Promise.all([request('parliament'), loggedIn() || !loadedGov || !S.government ? request('government') : null, request('population').catch(() => null)]);
    if (pop?.population) { S.population = pop.population; changed('population'); }
    mergeParliament(pa.parliament, true);
    if (gv) { loadedGov = true; mergeGovernment(gv.government, true); }
  } catch { /* egal */ }
}
