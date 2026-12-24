// Handel: Marktliste, Aktienansicht (Kopf, Chart, Detail-Tabs), Orderticket, Orderbuch und Umsätze.
import { S, sub, changed, loggedIn, activePortfolio } from './state.js';
import { request, on, api } from './net.js';
import { paint, curveChart, lineChart } from './charts.js';
import { CandleChart, fullscreen } from './candlechart.js';   // interaktiver Kurschart (Zoom, Fadenkreuz, Indikatoren)
import { unpackGrid } from './chartdraw.js';   // Kerzenraster der Trendlinien über Ansichten hinweg
import { cleanInd, bucketBars, RES_MIN, BUNDLE_MAX, bundleLevels, bundleFor, levelNote } from './chartview.js';   // levelNote: Linie und Fläche zeigen Schlusskurse
import { roundTick, ceilTick, floorTick, onTick, tickError, tickInput, tickOf, tickText, tickDec } from './ticksize.js';   // Kursraster nach Preis
import { toast, ask, gl, coarse } from './ui.js';
import { esc, $, $$, num, epsEur, kurs, int, tdIn, eur, compact, pct, frac, chg, dirCls, arrow, countdown, now, time, timeS, date, ago, patch, patchRows, player, meter, safeUrl, store, keepHeight, setText, plural } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { newsCat, NEWS_CATS } from './newscat.js';
import { renderComments } from './social.js';
import { firstTime } from './help.js';
import { addPending, settlePending, pendingFor, pendingBadge } from './pending.js';
import { playConfirm } from './sound.js';
import { firmPubHero, firmPubLead, firmPubFolds } from './firmpub.js';   // öffentliche Ansicht einer Spielerfirma
import { pubHeroHtml, KPI, folder, foldsHtml, epsSentence, epsColumns, beats, bold1, inT, nOf } from './firmpublic.js';   // Bausteine der öffentlichen Ansicht
import { lead } from './firmfold.js';
import { siteHtml } from './karte.js';   // Standort mit Ortsbild
import { fillToast, sumFills } from './fills.js';
import { creditHtml, corpBondHtml, ratingBadge } from './credit.js';
import { renderDerivTab } from './derivs.js';
import { SEG_OPTIONS, SORT_OPTIONS, filterTickers, sortTickers, filterActive, cleanFilter } from './marketfilter.js';
import { taxDelta } from './taxcalc.js';
import { openAlerts } from './alerts.js';
import { dayLbl, dayAxis, dayHover } from './days.js';
import { showDelisted } from './delisted.js';
import { corpActionsHtml, corpActionBadge } from './corpactions.js';
import { chronicleHtml } from './chronicle.js';
import { stratHtml } from './npcstrat.js';   // Strategie, Vorstand, Lebenszyklus der NPC-Firma
import { bidWarHtml, campaignBoxHtml, campaignAct } from './pcampaign.js';   // Bieterkampf, Aktionärskampagnen der Spieler
import { guideHtml } from './npcguide.js';   // Jahresprognose, Glaubwürdigkeit, Investorentag der NPC-Firma
import { deskHtml } from './npcdesk.js';   // Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien
import { mktListHtml } from './mktai.js';   // Telefonkonferenz, Analysten, HV, Konzernereignisse (Märkte: KI-Texte)
import { portraitBtn } from './portrait.js';
import { rmSendBtn } from './remarkable.js';
import { art, emptyArt } from './art.js';
import { newsTextHtml } from './press.js';
import { illHtml, newsPlans } from './art/ill.js';   // Bilder zu Meldungen (Illustrationen)
import { storyShortHtml } from './story.js';   // Firmengeschichte: Kurzbeschreibung mit KI-Kürzel
import { tradeMarks, orderLevels, levelsKey, overlayText } from './chartmarks.js';
import { chartEvents, eventsText } from './chartevents.js';   // Ereignismarker: Zahlen, Dividende, Meldungen, Splits, eigene Trades
import { psHtml, psUpdate, psApply, psInput } from './possizeui.js';
import { unlTicket } from './unlockui.js';
import { isCorpBond, CORP_GROUP, CORP_GROUP_NAME, maturityHtml, fixedBondHtml, wheatHtml, cryptoHint } from './mkt.js';   // Team Märkte
import { accBandHtml, accPortfolio, accShort, accLong, accCls, multiAcc, ACC_KINDS } from './acct.js';   // Kontoband: in welchem Depot gehandelt wird
import { indSmall, ahMark, pxSubHtml, closedBannerHtml, hasInd } from './offex.js';
import { stockWhyHtml, helpQ, handelLabel } from './mktwhyviz.js';   // Klartext zu „Warum bewegt sich der Kurs?“
import { klartextRows, klartextHtml, cryptoRoom, flowEmptyText, tapeEmptyText } from './klartext.js';   // Klartext im Orderticket (reine Rechnung)
import { initMarketMap } from './viz/marketmap.js';   // Marktkarte (Umschalter „Liste | Karte“)
import { eveFill } from './evefill.js';   // Abend-/Wochenendhandel: sofort ausgeführt oder nicht   // Indikation, außerbörslich
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { initChartHub, hubAct, hubSymbol, hubBars, hubOpts, hubText, hubTick, hubRemote, hubReload, replayOn, oscCount, noteBook, renderSkew } from './charthub.js';   // Zeichnen, Unterfenster, Planer, Rückblick, Schieflage

const ORDER_TYPES = {
  limit: { label: 'Limit', simple: true },
  market: { label: 'Bestens (Market)', simple: true },
  stop: { label: 'Stop-Loss', simple: true },
  stoplimit: { label: 'Stop-Limit' },
  takeprofit: { label: 'Take-Profit' },
  trailing: { label: 'Trailing-Stop' },
};
const COND = new Set(['stop', 'stoplimit', 'takeprofit', 'trailing']);
const TIF = { day: 'Tag (bis Handelsschluss)', gtc: 'GTC – bis auf Widerruf', gtd: 'GTD – bis Datum', ioc: 'IOC – sofort, Rest streichen', fok: 'FOK – ganz oder gar nicht' };

let chart = null;
const STABS = ['company', 'lending', 'holders', 'news', 'comments', 'derivs'];
let stab = STABS.includes(store.get('stockTab')) ? store.get('stockTab') : 'company'; // zuletzt gewählter Tab, auch nach dem Neuladen
let side = 'buy';
/** Begründungshilfe im Ticket (Entscheidungskarte aus „Mein Tag“); bei der allerersten Order eine feste Hilfe */
let whyText = '';
let firstTifSet = false;
/** Einstieg „Erste Order“: keine Aktie vorausgewählt – der Kaufknopf wartet, bis der Spieler selbst einen Wert anklickt */
let pickFirst = false;
export function askPick() { pickFirst = true; if (v('ticket')) updateTicket(); }
const FIRST_WHY = 'Deine erste Order: Warum dieser Wert? Kennst du die Firma, überzeugen dich die letzten Zahlen (Reiter „Unternehmen“), passt die Branche? Kursziele der Analysten sind Schätzungen, kein Kaufsignal. Kauf zum Start nur einen kleinen Teil deines Geldes – ein Stop-Loss begrenzt später den Verlust.';
let navigate = () => {};
let lastNewsId = null;

export const ticker = (sym = S.symbol) => S.tickerMap.get(sym);
const narrow = () => matchMedia('(max-width: 760px)').matches;
const tradeView = () => S.view === 'markt' || S.view === 'handeln';
/** Marktliste bzw. Aktie/Ticket gerade sichtbar? (gleiche Regeln wie style.css: body[data-view] und Handy-Breite) */
// Handelsansichten Liste/Terminal/Heatmap (tradeviews.js) ersetzen die Marktspalte: dann zeichnet sie nicht mit
const altView = () => ['list', 'terminal', 'heat'].includes(document.body.dataset.tv);
const listShown = () => tradeView() && !(S.view === 'handeln' && narrow()) && !altView();
const stockShown = () => tradeView() && !(S.view === 'markt' && narrow());

// ================================================================ Marktliste
function statusBadges(t, { long = false } = {}) {
  const b = [];
  if (t.status === 'call') b.push(`<span class="badge-s auction" title="Auktion: Orders werden gesammelt">${gl('Auktion', 'Auktion')}</span>`);
  if (t.status === 'vola') b.push(`<span class="badge-s halt" title="Volatilitätsunterbrechung">${long ? gl('Volatilitätsunterbrechung', 'Volatilitätsunterbrechung') : '<abbr title="Volatilitätsunterbrechung">VU</abbr>'} ${t.volaEndsAt ? `<span class="cd" data-until="${t.volaEndsAt}">${countdown(t.volaEndsAt - now())}</span>` : ''}</span>`);
  if (t.allDay) b.push('<span class="badge-s allday" title="Rund um die Uhr handelbar, auch wenn die Börse geschlossen ist">24/7</span>');
  if (Number.isFinite(t.ipoDay) && (S.market?.day ?? 0) - t.ipoDay <= 5) b.push(`<span class="badge-s new" title="Börsengang am ${dayLbl(t.ipoDay)}">${long ? 'Neu an der Börse' : 'Neu'}</span>`);
  if (t.founder) b.push(`<span class="badge-s founder-badge" title="Spielerfirma, gegründet von ${esc(t.founder)}">${long ? `Gründerfirma von ${esc(t.founder)}` : 'Gründer'}</span>`);
  if (t.htb) b.push(`<span class="badge-s short" title="Hard to borrow – Leihpool fast ausgeschöpft">HTB</span>`);
  if (Number.isFinite(t.earningsIn) && t.earningsIn >= 0 && t.earningsIn <= 3) b.push(`<span class="badge-s earn" title="Quartalszahlen">${t.earningsIn === 0 ? 'Zahlen heute' : `Zahlen in ${t.earningsIn} T`}</span>`);
  if (t.kind === 'bond' && Number.isFinite(t.exDivIn)) b.push(`<span class="badge-s div" title="Nächste Kuponzahlung (Handelstage)">${t.exDivIn <= 0 ? 'Kupon heute' : `Kupon in ${t.exDivIn} T`}</span>`);
  else if (Number.isFinite(t.exDivIn) && t.exDivIn >= 0 && t.exDivIn <= 3) b.push(`<span class="badge-s div" title="Ex-Dividenden-Tag">${t.exDivIn === 0 ? 'Ex-Tag heute' : `Ex-Div. in ${t.exDivIn} T`}</span>`);
  if (t.corp === 'offer') b.push(`<span class="badge-s offer" title="Laufendes Übernahmeangebot">${long ? gl('Übernahmeangebot', 'Übernahme') : 'Übernahme'}</span>`);
  if (t.corp === 'trial') b.push('<span class="badge-s trial" title="Studienergebnis angekündigt">Studie</span>');
  if (t.corp === 'spinoff' || t.corp === 'merger') b.push(corpActionBadge(t, long));
  if (t.rating && (long || t.issuer)) b.push(ratingBadge(t.rating, null, { small: true }));
  return b.join('');
}

// ================================================================ Anlageklassen & Einheiten
const CLASS_FALLBACK = { stock: 'Aktien', etf: 'ETFs (Indexfonds)', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };
export const kindOf = (t) => t?.kind ?? 'stock';
export const className = (k) => S.info?.assetClasses?.[k] ?? CLASS_FALLBACK[k] ?? k;
/** Preiseinheit eines Instruments */
export function unitOf(t) {
  if (!t) return '';
  if (kindOf(t) === 'bond') return 'je 100 € Nennwert';
  if (kindOf(t) === 'etf') return 'je Anteil';
  return { OEL: 'je Barrel', GAS: 'je MWh', GOLD: 'je 10 g', USD: 'je 100 $', WIBC: 'je Coin', WEIZ: 'je Tonne' }[t.symbol] ?? (kindOf(t) === 'stock' ? 'je Aktie' : 'je Stück');
}
/** Was treibt den Preis (Rohstoffe/Devisen) */
const DRIVERS = {
  OEL: ['Weltkonjunktur (BIP-Wachstum über/unter Trend)', 'Marktstimmung', 'Förderentscheidungen des Petrolia-Kartells (Angebotsschocks, klingen über Wochen ab)', 'Wirkt zurück: teures Öl erhöht die Inflation und belastet Auto, Industrie und Handel – Energiewerte profitieren'],
  GAS: ['Terminkontrakt: Der Aufschlag des Winters (Spotpreis etwa ±15 % um den Jahresdurchschnitt) ist das ganze Jahr eingepreist', 'Füllstand der Gasspeicher: Sind sie vor oder im Winter knapper gefüllt als üblich, steigt der Preis deutlich', 'Lieferungen und Ereignisse: Pipelines, Flüssiggas-Terminals, Kältewellen, Gaspreis-Meldungen (auch echte)', 'Schwach an Öl und Konjunktur gekoppelt', 'Wirkt zurück: teures Gas erhöht die Inflation, belastet Haushalte, energieintensive Industrie und Handel – Versorger profitieren'],
  GOLD: ['Realzins (Leitzins minus Inflation): fallende Realzinsen machen Gold attraktiver', 'Angst: schlechte Stimmung treibt den sicheren Hafen', 'Risikoaufschlag auf Wiborien-Anleihen (Zweifel an den Staatsfinanzen)'],
  WIBC: ['Stimmung und Hype: Krypto-Meldungen (auch echte) und Ereignisse wie Börsenzulassungen, Hackerangriffe oder Verbotsdebatten', 'Risikoappetit: gute Marktstimmung treibt, Angst belastet stark', 'Zinsen: steigende Leitzinsen machen den zinslosen Coin unattraktiver', 'Handel rund um die Uhr – auch nachts und am Wochenende, ohne Auktionen; deutlich weiterer Preiskorridor, keine Leerverkäufe'],
  WEIZ: ['Terminkontrakt: Der Verlauf über das Erntejahr (nach der Ernte billig, im Frühsommer teurer) ist eingepreist', 'Ernte: Wetter in der Wachstumszeit verschiebt die Ernteprognose, der Erntebericht legt sie fest', 'Weltmarkt: Ausfuhrstopps, Rekordernten und Schädlinge in anderen Ländern (fiktiv)', 'Agrarpolitik: Exportstopp senkt den Inlandspreis, eine Getreidereserve dämpft Schocks', 'Energie: teures Öl und Gas verteuern Dünger und Diesel', 'Wirkt zurück: teurer Weizen erhöht die Lebensmittelpreise, belastet Konsumwerte leicht und hebt die Stimmung der Landbevölkerung'],
  USD: ['Zinsdifferenz: Auslandszins minus Leitzins – sinkt der Leitzins relativ, wird der Dollar teurer', 'Risikoaufschlag Wiboriens (Kapitalflucht schwächt den Euro)', 'Wirkt zurück: teurer Dollar hilft Exporteuren und erhöht die Inflation'],
};
const groupClosed = new Set(store.get('mgrpClosed', []));
/** Gruppen der Marktliste, die ganz statt gekürzt gezeigt werden (nur für diese Sitzung) */
const groupAll = new Set();
const GROUP_CAP = 8;
/** Bestand je Wert im gerade gewählten Depot (Leerverkauf negativ) */
function heldMap() {
  const m = new Map();
  for (const x of activePortfolio()?.positions ?? []) if (x.qty) m.set(x.symbol, x.qty);
  return m;
}
const heldBadge = (q) => (q ? `<span class="badge-s held" title="${q > 0 ? `Im Depot: ${int(q)} Stück` : `Leerverkauft: ${int(-q)} Stück`}">${q > 0 ? `${compact(q)} St.` : `Short ${compact(-q)}`}</span>` : '');

function renderMarketList() {
  const rules = S.account === 'battle' ? S.battlePortfolio?.rules : null;
  const visible = rules?.symbols ? S.tickers.filter((t) => rules.symbols.includes(t.symbol) || t.symbol === S.symbol) : S.tickers;
  const hidden = S.tickers.length - visible.length;
  const wl = watchSet();
  const held = heldMap();
  const row = (t) => {
    const prev = S.prevLast.get(t.symbol);
    const flash = prev !== undefined && prev !== t.last ? (t.last > prev ? 'flash-up' : 'flash-down') : '';
    const blocked = rules?.symbols && !rules.symbols.includes(t.symbol);
    // Auktion: indikativer Preis aus dem Orderbuch; Börse zu: vorbörsliche Indikation (offex.js)
    const ind = t.indicative && t.status === 'call'
      ? `<small class="ind" title="Indikativer Auktionspreis und ausführbares Volumen">ind. ${kurs(t.indicative.price)} · ${compact(t.indicative.volume)} St.</small>`
      : indSmall(t) || (t.indicative && t.status !== 'continuous' ? `<small class="ind" title="Indikativer Auktionspreis und ausführbares Volumen">ind. ${kurs(t.indicative.price)} · ${compact(t.indicative.volume)} St.</small>` : '');
    const extra = kindOf(t) === 'bond' ? `<small class="yl">Rendite ${num(t.yield, 2)} % · Dur. ${num(t.duration, 1)}${Number.isFinite(t.matIn) ? ` · fällig in ${int(t.matIn)} T` : ''}</small>`
      : kindOf(t) === 'etf' ? `<small class="yl">NAV ${num(t.nav)}${t.inav ? ` · iNAV ${num(t.inav)}` : ''} · Kosten ${num(t.ter * 100, 2)} % p. a.</small>` : '';
    const fav = wl.has(t.symbol);
    // Kopf (Logo, Name, Hinweise) und Kurszellen getrennt: ändern sich nur Kurse, ersetzt patchRows nur diese Zellen
    return { k: t.symbol, head: `<tr class="${t.symbol === S.symbol ? 'sel' : ''} ${blocked ? 'dim' : ''}" data-sym="${esc(t.symbol)}">
      <td><button type="button" class="wl-btn${fav ? ' on' : ''}" data-act="wl" data-sym="${esc(t.symbol)}" data-k="wl-${esc(t.symbol)}" aria-pressed="${fav}" aria-label="${esc(t.symbol)} ${fav ? 'von der Merkliste entfernen' : 'auf die Merkliste'}" title="${fav ? 'Gemerkt' : 'Merken'}">${icon('star')}</button><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(t.symbol)}" data-k="sym-${esc(t.symbol)}">${logo(t.symbol, { size: 28, name: t.name })}<span class="sym-txt"><b>${esc(t.symbol)}</b>${rules?.symbols?.includes(t.symbol) ? ' <span class="badge-s battle" title="Im Battle handelbar">Battle</span>' : ''}</span><small class="m-name">${esc(t.name)}</small>${extra}</button><div class="badges">${heldBadge(held.get(t.symbol))}${statusBadges(t)}</div>${ind}</td>`,
      tail: `<td class="num ${flash}${pxLen(t.last)}">${kurs(t.last)}${ahMark(t)}</td><td class="num">${chg(t.change)}</td>` };
  };
  const one = (k, html) => ({ k, head: html, tail: '' });
  renderIdxStrip();
  syncFilterControls();
  const hiddenNote = hidden ? [one('_hidden', `<tr class="dim"><td colspan="3"><small>${hidden} weitere Werte im Battle-Modus „3 Aktien“ ausgeblendet – für alle Werte auf das Hauptdepot wechseln.</small></td></tr>`)] : [];
  let rows;
  if (filterActive(mf)) {
    // Suche/Filter/Sortierung: flache Liste
    const list = sortTickers(filterTickers(visible, mf, { watch: watchSet(), held: new Set(held.keys()), sectorName }), mf.sort);
    const emptyTxt = mf.seg === 'watch' && !watchSet().size ? 'Deine Merkliste ist noch leer – tippe in der Liste auf den Stern neben einem Wert.'
      : mf.seg === 'held' && !held.size ? 'In diesem Depot liegen noch keine Wertpapiere.' : 'Keine Treffer.';
    rows = list.length ? list.map(row)
      : [one('_none', `<tr class="dim"><td colspan="3"><p class="small trd-none">${emptyTxt} <button type="button" class="linkish" data-act="mfReset">Filter zurücksetzen</button></p></td></tr>`)];
  } else {
    // Standard: Gruppen nach Anlageklasse, Aktien nach Segment (Leitindex, Mid, Small), einklappbar
    const groupKey = (t) => (kindOf(t) === 'stock' ? `stock:${t.seg ?? 'large'}` : isCorpBond(t) ? CORP_GROUP : kindOf(t));
    const keys = [...new Set([...GROUP_ORDER, ...visible.map(groupKey)])];
    const multi = keys.filter((k) => visible.some((t) => groupKey(t) === k)).length > 1;
    rows = keys.flatMap((k) => {
      const list = visible.filter((t) => groupKey(t) === k);
      if (!list.length) return [];
      if (!multi) return list.map(row);
      const closed = groupClosed.has(k);
      // lange Gruppen gekürzt: die ersten Werte, dazu der gewählte, gemerkte und gehaltene – Rest über „Alle anzeigen“
      const capped = !closed && list.length > GROUP_CAP + 2 && !groupAll.has(k);
      const shown = closed ? list.filter((t) => t.symbol === S.symbol)
        : capped ? list.filter((t, i) => i < GROUP_CAP || t.symbol === S.symbol || wl.has(t.symbol) || held.has(t.symbol)) : list;
      const more = !closed && list.length > GROUP_CAP + 2 && (!capped || shown.length < list.length)
        ? [one(`more:${k}`, `<tr class="grp-more"><td colspan="3"><button type="button" class="td-more" data-act="mgrpAll" data-g="${esc(k)}" data-k="grpall-${esc(k)}" aria-expanded="${!capped}">${capped ? `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>` : 'Weniger anzeigen'}</button></td></tr>`)] : [];
      return [one(`grp:${k}`, `<tr class="grp"><th colspan="3" scope="colgroup"><button type="button" class="grp-btn" data-act="mgrp" data-g="${esc(k)}" data-k="grp-${esc(k)}" aria-expanded="${!closed}"><span aria-hidden="true">${closed ? '▸' : '▾'}</span> ${esc(groupName(k))} <span class="muted">(${list.length})</span></button></th></tr>`), ...shown.map(row), ...more];
    });
  }
  patchRows($('#mlist'), [...rows, ...hiddenNote]);
  const m = S.market;
  if (m) {
    // außerhalb der Börsenzeit steht hier der letzte Handelstag – das sagen, sonst wirkt „Fr“ am Samstag falsch
    const d = dayLbl(m.day, { wd: true, year: false });
    const off = m.phase === 'closed';
    const lbl = !off ? d : m.after === 'weekend' ? `Wochenendhandel · Schluss ${d}` : m.after ? `Abendhandel · Schluss ${d}` : `Börse zu · letzter Handelstag ${d}`;
    setText($('#marketMeta'), lbl);
  }
}

// ---------------------------------------------------------------- Suche, Filter, Merkliste, Indizes
const GROUP_ORDER = ['stock:large', 'stock:mid', 'stock:small', 'etf', 'bond', CORP_GROUP, 'commodity', 'fx', 'crypto'];
const SEG_SHORT = { large: 'Leitindex', mid: 'Mid Cap', small: 'Small Cap' };
const SEG_GROUP = { large: 'Aktien · Leitindex (WIBO-10)', mid: 'Aktien · Mid Caps (WIBO-Mid)', small: 'Aktien · Small Caps (WIBO-Small)' };
const groupName = (k) => (k.startsWith('stock:') ? SEG_GROUP[k.slice(6)] ?? className('stock') : k === CORP_GROUP ? CORP_GROUP_NAME : k === 'bond' ? 'Staatsanleihen' : className(k));
const sectorName = (k) => S.info?.sectors?.[k]?.name ?? '';
const mf = cleanFilter({ ...store.get('mfilter', {}), q: '' });
const saveFilter = () => store.set('mfilter', { seg: mf.seg, sector: mf.sector, sort: mf.sort });
/** Merkliste: angemeldet auf dem Server (Depot), sonst lokal im Browser */
const localWatch = () => new Set(store.get('watchLocal', []));
export const watchSet = () => (loggedIn() && S.portfolio ? new Set(S.portfolio.watch ?? []) : localWatch());
const IDX_SEG = { WIBO10: 'large', WIBOMID: 'mid', WIBOSMALL: 'small', WIBOALL: 'stocks' };

/** Mini-Verlauf (Fläche + Linie) am unteren Rand einer Index-Kachel */
function sparkSvg(pts, change) {
  if (!Array.isArray(pts) || pts.length < 2) return '';
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * 100).toFixed(1)} ${(2 + (1 - (v - lo) / span) * 24).toFixed(1)}`).join('');
  return `<svg class="idx-spark ${change < 0 ? 'down' : 'up'}" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="${d}L100 28L0 28z"/><path class="l" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}

function renderIdxStrip() {
  const el = $('#idxStrip');
  const list = S.market?.indices ?? (S.market?.index ? [{ id: 'WIBO10', name: 'WIBO-10', ...S.market.index }] : []);
  if (!el || !list.length) return;
  patch(el, list.map((x) => {
    const seg = IDX_SEG[x.id] ?? 'all';
    const on = mf.seg === seg;
    return `<button type="button" class="idx-chip${on ? ' on' : ''}" data-act="mseg" data-seg="${esc(seg)}" data-k="idx-${esc(x.id)}" aria-pressed="${on}" title="${on ? 'Filter aufheben' : `Nur Werte aus ${esc(x.name)} zeigen`}"><span class="idx-n">${esc(x.name)}</span><b class="num">${num(x.value, 0)}</b>${chg(x.change)}${x.id === 'WIBO10' && S.market?.index?.ind ? `<small class="idx-ind" title="Vorbörsliche Indikation des WIBO-10: ${num(S.market.index.ind.value, 0)} Punkte">Ind. <span class="${dirCls(S.market.index.ind.change)}">${pct(S.market.index.ind.change)}</span></small>` : ''}${sparkSvg(x.spark, x.change)}</button>`;
  }).join('') + `<button type="button" class="linkish idx-more" data-act="indexView" data-id="${esc(IDX_ID[mf.seg] ?? 'WIBOALL')}" data-k="idx-more">Indizes im Detail</button>`);
}
const IDX_ID = Object.fromEntries(Object.entries(IDX_SEG).map(([k, v]) => [v, k]));

let filterBuilt = false;
function syncFilterControls() {
  const seg = $('#mfSeg'), sec = $('#mfSec'), sort = $('#mfSort');
  if (!seg) return;
  const secs = Object.entries(S.info?.sectors ?? {}).map(([k, v]) => [k, v.name ?? k]).sort((a, b) => a[1].localeCompare(b[1], 'de'));
  const secKey = secs.map(([k]) => k).join(',');
  if (!filterBuilt || sec._k !== secKey) {
    seg.innerHTML = SEG_OPTIONS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
    sort.innerHTML = SORT_OPTIONS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
    sec.innerHTML = `<option value="">Alle Branchen</option>${secs.map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('')}`;
    sec._k = secKey;
    filterBuilt = true;
  }
  if (seg.value !== mf.seg) seg.value = mf.seg;
  if (sec.value !== mf.sector) sec.value = mf.sector;
  if (sort.value !== mf.sort) sort.value = mf.sort;
  const q = $('#mfQ');
  if (q && document.activeElement !== q && q.value !== mf.q) q.value = mf.q;
  $('#mFilter')?.classList.toggle('active', filterActive(mf));
}

function setFilter(patchObj) {
  Object.assign(mf, patchObj);
  saveFilter();
  renderMarketList();
  const body = $('#marketCol .body');
  if (body) body.scrollTop = 0;
}

export async function toggleWatchSym(sym) {
  if (!sym) return;
  if (!loggedIn()) {
    const w = localWatch();
    if (w.has(sym)) w.delete(sym); else w.add(sym);
    store.set('watchLocal', [...w].slice(0, 30));
    toast(w.has(sym) ? `${sym} auf der Merkliste (in diesem Browser – angemeldet wird sie im Konto gespeichert).` : `${sym} von der Merkliste entfernt.`, 'ok');
    renderMarketList(); renderStock();
    return;
  }
  try {
    const r = await request('watch', { symbol: sym });
    if (S.portfolio) S.portfolio.watch = r.watch;
    toast(r.watch.includes(sym) ? `${sym} gemerkt – Filter „Merkliste“ zeigt deine Favoriten, der Plan unter „Termine“ ihre Termine.` : `${sym} von der Merkliste entfernt.`, 'ok');
    renderMarketList(); renderStock();
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ Aktie
export function selectSymbol(sym, { go = false } = {}) {
  if (!S.tickerMap.has(sym)) {
    // nicht (mehr) in der Marktliste: von der Börse genommen (alter Link, Benachrichtigung) → Hinweis statt Handelsmaske
    if (sym && S.tickers.length) showDelisted(sym);
    return;
  }
  if (go && pickFirst) { pickFirst = false; if (sym === S.symbol && v('ticket')) updateTicket(); }   // bewusst gewählt (Klick in der Liste, Sprung aus „Mein Tag“)
  if (sym !== S.symbol) {
    S.symbol = sym;
    whyText = '';   // Begründungshilfe gehört zum Wert der Entscheidungskarte
    store.set('symbol', sym);
    hintForSymbol(S.tickerMap.get(sym));
    S.book = null; S.candles = []; S.company = null; cd = null;
    resetFine();
    subscribe();
    loadCompany();
    loadChart();
    renderMarketList();
    renderStock();
    renderBook();
    syncTicketDefaults(true);
    changed('symbol');   // Handelsansichten (tradeviews.js): Auswahl in allen Feldern nachziehen
  }
  if (go) navigate('handeln');
}

export async function subscribe() {
  try {
    const r = await request('subscribe', { symbol: S.symbol });
    if (r.symbol !== S.symbol) return;
    S.candles = r.candles ?? [];
    if (fine.sym === r.symbol) { fine.sym = null; fine.bars = []; }   // neu verbunden: feine Kerzen bei Bedarf frisch laden
    S.book = { ...(S.book ?? {}), depth: r.depth, tape: r.tape ?? [] };
    noteBook(r.symbol, r.depth);
    drawChart();
    renderBook();
  } catch (e) { if (!/Verbindung/.test(e.message)) toast(e.message, 'err'); }
}

export async function loadCompany() {
  const sym = S.symbol;
  try {
    const r = await request('company', { symbol: sym });
    if (sym !== S.symbol) return;
    S.company = r.company;
    renderStabs();
    drawChart();   // Ereignismarker im Kurschart brauchen Quartale, Chronik und Meldungen
  } catch (e) { if (!/Verbindung/.test(e.message)) toast(e.message, 'err'); }
}

function onBook(m) {
  if (m.symbol !== S.symbol) return;
  S.book = { depth: m.depth, tape: m.tape, candle: m.candle, indicative: m.indicative, status: m.status };
  noteBook(m.symbol, m.depth);   // Orderbuch-Schieflage: Verlauf je Wert (nur im Browser)
  if (m.candle) {
    const c = S.candles;
    const last = c[c.length - 1];
    if (last && last.t === m.candle.t) c[c.length - 1] = m.candle;
    else if (!last || m.candle.t > last.t) { c.push(m.candle); if (c.length > 2000) c.shift(); }   // Server: candlecap.js
  }
  if (m.fc && fine.sym === m.symbol) {   // laufende 5-Sekunden-Kerze (finecandles.js)
    const f = fine.bars, last = f[f.length - 1];
    if (last && last.t === m.fc.t) f[f.length - 1] = m.fc;
    else if (!last || m.fc.t > last.t) { f.push(m.fc); if (f.length > 800) f.shift(); }
  }
  if (!stockShown()) return;   // Daten sind gemerkt, go() zeichnet beim Wechsel in den Handel
  renderBook();
  if (range === '1T') drawChart();
}

// ---------------------------------------------------------------- Kurschart mit Zeitraumwahl
const RANGES = ['1T', '1W', '1M', '1Q', '1J', 'Max'];
let range = RANGES.includes(store.get('chartRange')) ? store.get('chartRange') : '1T';
const chartStyles = store.get('chartStyle', {});        // nur ausdrücklich gewählte Darstellungen je Zeitraum
const CHART_STYLES = ['line', 'candle', 'area'];
const styleOf = (r) => (CHART_STYLES.includes(chartStyles[r]) ? chartStyles[r] : (r === '1T' || r === '1W' ? 'candle' : 'area'));
const chartInd = cleanInd(store.get('chartInd'));      // eingeblendete Indikatoren (MA 20, MA 50, Bollinger)
let chartFs = null;         // Vollbild-Ansicht des Charts
let cd = null;              // Antwort von „chart“ für (S.symbol, range)
let cdLoading = '';
let cdKey = '';             // Handelstag + laufender Handel → bei Wechsel neu laden
let cdAt = 0;

const barLbl = (day, ts) => (cd?.dated && ts ? date(ts) : `T${day}`);

export async function loadChart() {
  const sym = S.symbol, r = range, key = `${sym}|${r}`;
  if (cdLoading === key) return;
  cdLoading = key;
  try {
    // warm: Vorlauf für RSI, MACD und gleitende Durchschnitte; grid: Kerzenraster der Trendlinien (einmal je Wert und Handelstag)
    const gk = `${sym}|${cdKey}`, wantGrid = gridC.key !== gk;
    const res = await request('chart', { symbol: sym, range: r, warm: true, ...(wantGrid ? { grid: true } : {}) });
    if (res.chart?.grid) gridC = { key: gk, pk: res.chart.grid, at: '', grids: null };
    if (sym === S.symbol && r === range) { cd = res.chart; cdAt = Date.now(); drawChart(); }
  } catch (e) { if (!/Verbindung/.test(e.message)) toast(e.message, 'err'); }
  finally { if (cdLoading === key) cdLoading = ''; }
}

/** Neu laden, wenn ein neuer Handelstag beginnt bzw. der fortlaufende Handel startet – sonst nur fortschreiben */
function chartTick() {
  const m = S.market;
  const key = `${m?.day}|${['continuous', 'closing'].includes(m?.phase)}`;
  if (key !== cdKey) { const first = !cdKey; cdKey = key; if (!first) { fine.sym = null; fine.bars = []; loadChart(); return; } }
  // 1W aus Minutenkerzen: neuen Block erst nach Ablauf des letzten anfangen (höchstens alle 30 s)
  if (cd?.level === 'minute' && range === '1W' && cd.live) {
    const lb = cd.bars[cd.bars.length - 1];
    if (lb && Date.now() > lb.t + cd.unit * cd.candleMs && Date.now() - cdAt > 30_000) loadChart();
  }
}

/** Balken des Zeitraums, der laufende Balken mit dem aktuellen Kurs fortgeschrieben */
function rangeBars() {
  const t = ticker();
  if (range === '1T') {
    const since = cd && cd.range === '1T' && cd.symbol === S.symbol ? cd.since : 0;
    const ms = shownRes();
    if (ms < baseMs()) return bucketBars(fine.bars.filter((c) => c.t >= since), ms);
    const day = S.candles.filter((c) => c.t >= since);
    return ms > baseMs() ? bucketBars(day, ms) : day;   // viele Kerzen im Bild: zu 2- bzw. 5-Minuten-Kerzen gebündelt
  }
  if (!cd || cd.symbol !== S.symbol || cd.range !== range) return null;
  const bars = cd.bars;
  const lb = bars[bars.length - 1];
  if (lb?.live && t && Number.isFinite(t.last)) {
    lb.c = t.last;
    lb.h = Math.max(lb.h, t.last, cd.level === 'day' ? t.high ?? 0 : 0);
    lb.l = Math.min(lb.l, t.last, cd.level === 'day' && t.low > 0 ? t.low : Infinity);
    if (cd.level === 'day') lb.v = t.volume ?? lb.v;
    else if (cd.level !== 'minute') lb.v = (lb.vPrev ?? 0) + (t.volume ?? 0);
  }
  return bars;
}

/**
 * Kerzenraster der Trendlinien (chartdraw.js unpackGrid): Tagesschlüsse und Minutenkerzen vom Server, neuere Minutenkerzen
 * aus dem Abo angehängt. Neu entpackt nur bei neuen Kerzen oder jede Minute (laufender Handelstag endet „jetzt“).
 */
let gridC = { key: '', pk: null, at: '', grids: null };
/** Minutenkerzen je Balken der Ansicht (1T gebündelt, 1W aus Minutenkerzen), sonst 1 */
function gridUnit() {
  if (range === '1T') return shownRes() > baseMs() ? Math.round(shownRes() / baseMs()) : 1;
  return cd?.level === 'minute' && cd.unit > 1 ? cd.unit : 1;
}
function trendGrids() {
  if (!gridC.pk || !gridC.key.startsWith(`${S.symbol}|`)) return null;
  const t = now(), lc = S.candles[S.candles.length - 1];
  const at = `${S.candles.length}|${lc?.t ?? 0}|${Math.floor(t / 60_000)}`;
  if (gridC.at !== at) gridC = { ...gridC, at, grids: unpackGrid(gridC.pk, S.candles, t) };
  return gridC.grids;
}

/**
 * Vorlauf der Unterfenster (RSI, MACD …): Kerzen vor den gezeigten in derselben Kerzenlänge – im 1T die Minutenkerzen
 * (bzw. 5-Sekunden-Kerzen) vor dem Handelsbeginn, sonst die vom Server mitgelieferten (chartrange.js warm).
 * Gemerkt, solange sich Wert, Zeitraum, Kerzenlänge und Datenstand nicht ändern.
 */
const WARM_MAX = 150;
let warmC = { key: '', bars: [] };
function warmBars() {
  if (range !== '1T') return cd && cd.symbol === S.symbol && cd.range === range ? cd.warm ?? [] : [];
  const since = cd && cd.range === '1T' && cd.symbol === S.symbol ? cd.since : 0;
  const ms = shownRes(), src = ms < baseMs() ? fine.bars : S.candles;
  const key = `${S.symbol}|${since}|${ms}|${src.length}|${src[0]?.t ?? 0}`;
  if (warmC.key !== key) {
    const pre = [];
    for (const c of src) { if (c.t >= since) break; pre.push(c); }
    warmC = { key, bars: (ms === baseMs() ? pre : bucketBars(pre, ms)).slice(-WARM_MAX) };
  }
  return warmC.bars;
}

// ---------------------------------------------------------------- Eigene Trades und Orders im Chart (chartmarks.js)
let marksOn = store.get('trdChartMarks', true) !== false;
const myTr = { sym: null, list: [], ver: 0, loading: '' };
let ovl = { key: '', marks: [], levels: [], text: '' };
let ovText = '';
let evc = { key: '', list: [], text: '' };
/** Ereignisse für die gezeigten Balken (nur neu berechnet, wenn sich Balken, Firmendaten oder eigene Trades ändern) */
function eventsFor(bars, minute) {
  const c = S.company?.symbol === S.symbol ? S.company : null;
  if (!bars?.length || (!c && myTr.sym !== S.symbol)) return [];
  const f = bars[0], l = bars[bars.length - 1];
  const mine = marksOn && myTr.sym === S.symbol ? myTr.list : [];
  const key = [S.symbol, range, minute, shownRes(), bars.length, f.t ?? f.ts, l.t ?? l.tsTo ?? l.ts, c ? `${c.day}|${c.news?.[0]?.id ?? ''}|${c.chronicle?.total ?? 0}` : '-', mine.length, myTr.ver, marksOn].join('/');
  if (key !== evc.key) {
    const list = chartEvents(c, mine, bars, { minute, today: S.market?.day ?? c?.day ?? null });
    evc = { key, list, text: eventsText(list) };
  }
  return evc.list;
}
let trTimer = 0;
async function loadMyTrades(sym = S.symbol) {
  if (!loggedIn() || !sym || myTr.loading === sym) return;
  myTr.loading = sym;
  try {
    const r = await request('myTrades', { symbol: sym });
    if (sym === S.symbol) { myTr.sym = sym; myTr.list = r.trades ?? []; myTr.ver++; drawChart(); }
  } catch { /* ohne Markierungen weiter */ } finally { if (myTr.loading === sym) myTr.loading = ''; }
}
/** Markierungen und Linien für die gezeigten Balken – nur neu berechnet, wenn sich Balken, Trades oder Orders ändern */
function overlayFor(bars, minute) {
  if (!loggedIn() || !bars?.length) return null;
  // außerbörsliche eigene Abschlüsse (Abend-/Wochenendhandel) immer zeigen: sie sind kein Marktgeschehen, sondern der eigene
  // Handel mit dem Market Maker – ohne Markierung läse sich ein Kauf zum Brief wie ein Kurssprung
  const off = range === '1T' && !ticker()?.allDay ? offZone() : null;
  if (!marksOn && !off) return null;
  if (myTr.sym !== S.symbol) loadMyTrades();
  const levels = marksOn ? orderLevels([{ acc: 'main', p: S.portfolio }, { acc: 'battle', p: S.battlePortfolio }, { acc: 'fund', p: S.fundPortfolio }], S.symbol) : [];
  const f = bars[0], l = bars[bars.length - 1];
  const key = [S.symbol, range, minute, shownRes(), bars.length, f.t ?? f.ts, l.t ?? l.tsTo ?? l.ts, myTr.sym === S.symbol ? myTr.ver : -1, levelsKey(levels), marksOn, off?.from, off?.to].join('/');
  if (key !== ovl.key) {
    const inOff = (t) => !!off && t >= off.from && !(t >= (off.to ?? Infinity));
    const list = myTr.sym === S.symbol ? (marksOn ? myTr.list : myTr.list.filter((x) => inOff(x.ts))) : [];
    const marks = tradeMarks(list, bars, { minute });
    for (const m of marks) if (inOff(bars[m.i]?.t)) m.off = true;
    ovl = { key, marks, levels, text: overlayText(marks, levels) };
  }
  return ovl;
}
function syncMarksBtn() {
  const b = $('#trdMarksBtn');
  if (!b) return;
  b.hidden = !loggedIn();
  b.setAttribute('aria-pressed', String(marksOn));
}

/** Auswahl der Indikatoren auf- und zuklappen */
function indMenu(open) {
  const b = $('#ccIndBtn'), pop = $('#ccIndPop');
  if (!b || !pop || (b.getAttribute('aria-expanded') === 'true') === open) return;
  b.setAttribute('aria-expanded', String(open));
  pop.hidden = !open;
  if (open) pop.querySelector('button')?.focus();
}

const minuteWord = (ms) => (ms >= 60_000 ? `${Math.round(ms / 60_000)}-Minuten` : `${Math.round(ms / 1000)}-Sekunden`);

// ---------------------------------------------------------------- Feinere Kerzen beim Zoomen im Tageschart (1T)
// Der Server hält die 5-Sekunden-Kerzen der letzten Stunde (finecandles.js) und liefert sie auf Anfrage mit „chart“
// (fine: true). Zoomt man über ~20 Kerzen hinaus hinein, bittet der Chart um die nächstfeinere Stufe (30 s, 15 s, 5 s),
// beim Herauszoomen um die gröbere; 15 und 30 s entstehen hier aus den 5-Sekunden-Kerzen. Umgekehrt bündelt der Chart bei
// mehr als BUNDLE_MAX Kerzen im Bild zu 2- bzw. 5-Minuten-Kerzen (aus den Minutenkerzen, chartview.bundleFor/pickRes).
const fine = { sym: null, bars: [], loading: '' };
let res = 0;               // gewählte Kerzenlänge im 1T (0 = Kerzenlänge des Spiels; größer = gebündelt, kleiner = fein)
function resetFine() { fine.sym = null; fine.bars = []; res = 0; }
const baseMs = () => cd?.candleMs ?? (S.market?.turbo ? 10_000 : 60_000);
/** Tatsächlich gezeigte Kerzenlänge: feine Stufe nur, wenn ihre Daten für den Wert geladen sind */
const shownRes = () => (range === '1T' && res && ((res < baseMs() && fine.sym === S.symbol) || bundleLevels(baseMs()).includes(res)) ? res : baseMs());
async function loadFine() {
  const sym = S.symbol;
  if (fine.loading === sym) return;
  fine.loading = sym;
  try {
    const r = await request('chart', { symbol: sym, range: '1T', fine: true });
    const f = r.chart?.fine;
    if (sym !== S.symbol || !f) return;
    fine.sym = sym;
    fine.bars = (f.rows ?? []).map(([k, o, h, l, c, v]) => ({ t: f.t0 + k * f.ms, o, h, l, c, v }));
  } catch { /* ohne feine Kerzen weiter */ } finally { if (fine.loading === sym) fine.loading = ''; }
}
/** Bitte des Charts um eine andere Auflösung (candlechart.js res.onRes) */
function chartRes(ms) {
  if (range !== '1T') return;
  if (ms > baseMs()) { res = ms; drawChart(); return; }    // gebündelt: entsteht hier aus den Minutenkerzen
  if (ms === baseMs()) { res = 0; drawChart(); return; }
  if (fine.sym === S.symbol) { res = ms; drawChart(); return; }
  // erst laden; danach entscheidet der Chart mit bekannter Abdeckung erneut
  loadFine().then(() => { if (fine.sym === S.symbol) drawChart(); });
}
/** Auflösungen für den Chart: Bündelstufen, Spiel-Kerzenlänge und feine Stufen (diese je mit ihrem ältesten Zeitpunkt) */
function resOpt(since) {
  const base = baseMs();
  const levels = [...bundleLevels(base), base, ...(cd?.fineLevels ?? [])];
  const from = {};
  if (fine.sym === S.symbol) {
    const first = fine.bars.find((b) => b.t >= since);
    for (const ms of cd?.fineLevels ?? []) from[ms] = first ? first.t : Infinity;
  }
  let n = 0;
  for (const c of S.candles) if (c.t >= since) n++;
  return { ms: shownRes(), levels, from, base, max: BUNDLE_MAX, full: bundleFor(n, base), onRes: chartRes };
}

/** Erklärung zur goldenen Zone im Tageschart (offex.js markPrice) */
const OFF_MID_NOTE = 'Letzter Abendkurs = letzter Abschluss mit dem Market Maker; bewertet wird dein Depot abends mit der Mitte (gestrichelte Linie)';
/** außerbörslicher Zeitraum im Tageschart: ab dem letzten Handelsschluss bis zur nächsten Eröffnung (offex.js) */
function offZone() {
  const m = S.market;
  if (!m?.lastCloseAt) return null;
  return { from: m.lastCloseAt, to: m.openedAt > m.lastCloseAt ? m.openedAt : null, label: 'außerbörslich' };
}

function drawChart() {
  if (!chart) return;
  const t = ticker();
  // Auktion: indikativer Preis; Börse zu: vorbörsliche Indikation (offex.js)
  const ind = t?.indicative && t.status === 'call' ? t.indicative.price : hasInd(t) ? t.ind.price : t?.indicative && t.status !== 'continuous' ? t.indicative.price : null;
  const style = styleOf(range);
  for (const b of $$('[data-act="chartRange"]')) b.setAttribute('aria-pressed', String(b.dataset.range === range));
  for (const b of $$('[data-act="chartStyle"]')) b.setAttribute('aria-pressed', String(b.dataset.style === style));
  for (const b of $$('[data-act="chartInd"]')) b.setAttribute('aria-pressed', String(!!chartInd[b.dataset.ind]));
  const nInd = Object.values(chartInd).filter(Boolean).length + oscCount();
  setText($('#ccIndN'), nInd ? String(nInd) : '');
  const viewKey = `${S.symbol}|${range}`;
  hubSymbol(S.symbol, viewKey);   // Zeichnungen des Werts; Rückblick endet bei anderem Wert oder Zeitraum
  const bars = rangeBars();
  // Kurschart setzen – mit Unterfenstern und Zeichnungen; im Rückblick nur die Kerzen bis zur aktuellen, ohne Live-Kurs
  const put = (b, opt) => {
    if (!replayOn()) { chart.set(b, { ...opt, ...hubOpts(b ?? [], { range, symbol: S.symbol, ms: range === '1T' ? shownRes() : 0, warm: warmBars(), grids: trendGrids(), unit: gridUnit() }) }); return; }
    const rb = hubBars(b);
    chart.set(rb, { ...opt, ...hubOpts(rb, { range, symbol: S.symbol, ms: 0, grids: trendGrids() }), viewKey: `${opt.viewKey}|rb`, last: undefined, daily: true, liveBar: false, indicative: null, prevClose: undefined,
      res: undefined, off: null, mid: undefined, marks: [], levels: [], events: (opt.events ?? []).filter((e) => e.i < rb.length), fit: false, base: rb[0]?.o, baseLabel: 'seit Beginn des Rückblicks',
      xLabel: opt.xLabel ?? (range === '1T' ? (x) => time(x.t) : undefined) });
  };
  const stats = $('#chartStats'), note = $('#chartNote');
  syncMarksBtn();
  const ov = overlayFor(bars, range === '1T' || cd?.level === 'minute');
  ovText = ov?.text ?? '';
  const ovOpt = ov ? { marks: ov.marks, levels: ov.levels } : {};
  ovOpt.events = eventsFor(bars, range === '1T' || cd?.level === 'minute');
  if (evc.text) ovText = `${ovText ? `${ovText} ` : ''}${evc.text}`;
  if (range === '1T') {
    const since = cd && cd.range === '1T' && cd.symbol === S.symbol ? cd.since : 0;
    const ms = shownRes(), sec = ms < 60_000, bundled = ms > baseMs();
    const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    const multiDay = bars.length > 1 && new Date(bars[0].t).toDateString() !== new Date(bars[bars.length - 1].t).toDateString();
    const wd = (ts) => (multiDay ? `${WD[new Date(ts).getDay()]} ` : '');
    put(bars, { ...ovOpt, style, viewKey, ind: chartInd, last: t?.last, indicative: ind, prevClose: t?.prevClose, base: t?.prevClose, baseLabel: 'zum Vortag', fit: style !== 'candle', off: t?.allDay ? null : offZone(), mid: t?.eve?.mid,
      minBars: RES_MIN, res: resOpt(since), xLabel: sec ? (b) => `${wd(b.t)}${timeS(b.t)}` : multiDay ? (b) => `${wd(b.t)}${time(b.t)}` : undefined, liveBar: !!bars.length && now() < bars[bars.length - 1].t + ms,
      tipTitle: (b) => `${multiDay ? `${WD[new Date(b.t).getDay()]} ${date(b.t)} ` : ''}${(sec ? timeS : time)(b.t)}${bundled ? `–${(sec ? timeS : time)(b.t + ms)}` : ''} Uhr`, empty: 'Heute noch keine Umsätze – der Verlauf beginnt mit dem ersten Handel.' });
    const what = bundled ? `${ms >= 60_000 ? `${Math.round(ms / 60_000)}-Min` : minuteWord(ms)}-Kerzen` : ms < baseMs() ? `${minuteWord(ms)}-Kerzen` : `${S.market?.turbo ? minuteWord(baseMs()) : 'Minuten'}kerzen`;
    const offNote = !t?.allDay && offZone() && bars.some((b) => b.t >= offZone().from) ? ` · golden hinterlegt: außerbörslich (Abend-/Wochenendhandel) · ${OFF_MID_NOTE}` : '';
    note.textContent = bars.length ? `${what} seit ${wd(bars[0].t)}${time(bars[0].t)}${multiDay ? ' · Handelstag mit Abend- und Wochenendhandel' : ''} · gestrichelt: Vortagesschluss${offNote}` : '';
    // gebündelte Kerzen auch am Handy nennen (dort ist die Zeile darunter ausgeblendet)
    patch(stats, t ? `${statsHtml(t.change, t.high, t.low, 'heute')}${bundled ? ` <span class="muted cc-res-hint">· ${what}</span>` : ''}` : '');
    chartLabel(t, t?.change, t?.high, t?.low, 'heute');
    return;
  }
  if (!bars) { chart.set([], { viewKey, empty: 'Lade Kursverlauf …' }); note.textContent = ''; patch(stats, ''); chartLabel(t, NaN); return; }
  const minute = cd.level === 'minute';
  const multi = (b) => b.dayTo && b.dayTo !== b.day;
  const span = (b) => (multi(b) ? `${barLbl(b.day, b.ts)}–${barLbl(b.dayTo, b.tsTo)}` : barLbl(b.day, b.ts));
  put(bars, {
    ...ovOpt, style, viewKey, ind: chartInd, fit: true, last: cd.live ? t?.last : undefined, daily: !cd.live, indicative: ind, base: cd.base, baseLabel: `in ${range}`, liveBar: !!bars[bars.length - 1]?.live,
    xLabel: minute ? (b) => `${barLbl(b.day, b.t)} ${time(b.t)}` : (b) => barLbl(b.day, b.ts),
    tipTitle: minute
      ? (b) => `${cd.dated ? date(b.t) : `Tag ${b.day}`} ${time(b.t)} Uhr`
      : (b) => `${cd.dated ? span(b) : `Tag ${b.day}${multi(b) ? `–${b.dayTo}` : ''}`}${b.live ? ' (läuft)' : ''}`,
    empty: cd.from === null ? 'Noch keine abgeschlossenen Handelstage – längere Zeiträume füllen sich ab dem ersten Handelsschluss. Mit 1T siehst du den heutigen Verlauf.' : 'Keine Kursdaten in diesem Zeitraum',
  });
  if (!bars.length) { note.textContent = ''; patch(stats, ''); chartLabel(t, NaN); return; }
  let hi = -Infinity, lo = Infinity;
  for (const b of bars) { hi = Math.max(hi, b.h); lo = Math.min(lo, b.l); }
  const ch = cd.base ? (bars[bars.length - 1].c / cd.base - 1) * 100 : 0;
  patch(stats, statsHtml(ch, hi, lo, range === 'Max' ? `seit ${dayLbl(cd.from)}` : `in ${range}`));
  chartLabel(t, ch, hi, lo, range === 'Max' ? `seit ${dayLbl(cd.from)}` : `in ${range}`);
  const parts = [];
  if (cd.partial) parts.push(`Daten seit ${dayLbl(cd.from)}`);
  parts.push(minute ? `${minuteWord(cd.unit * cd.candleMs)}kerzen der letzten 5 Handelstage` : `${levelNote(style, cd.level)} · ${cd.from === cd.to ? dayLbl(cd.from) : `${dayLbl(cd.from)}–${dayLbl(cd.to)}`}`);
  setText(note, parts.join(' · '));
}

/** Textalternative des Kurscharts (Screenreader): Wert, Veränderung, Hoch und Tief des gezeigten Zeitraums, dazu eigene Trades/Orders */
function chartLabel(t, ch, hi, lo, what = '') {
  const c = $('#chart');
  if (!c) return;
  const name = t ? `${t.symbol} ${t.name ?? ''}`.trim() : '';
  const txt = !t ? 'Kursverlauf'
    : !Number.isFinite(ch) ? `Kursverlauf ${name}: keine Kursdaten im gewählten Zeitraum`
      : `Kursverlauf ${name} ${what}: ${ch > 0 ? 'plus' : ch < 0 ? 'minus' : ''} ${num(Math.abs(ch), 1)} Prozent, Hoch ${num(hi)}, Tief ${num(lo)}, zuletzt ${num(t.last)} Euro`.replace(/\s+/g, ' ');
  const full = ovText && t ? `${txt}. ${ovText}` : txt;
  const hub = t ? hubText() : '';   // Zeichnungen, Planer
  const label = hub ? `${full}${full === txt ? '.' : ''} ${hub}` : full;
  if (c.getAttribute('aria-label') !== label) c.setAttribute('aria-label', label);
}

// Kursspalte der Marktliste ist schmal (feste Tabellenbreiten): lange Kurse kleiner setzen, sehr lange umbrechen statt überlappen
const pxLen = (x) => { const n = kurs(x).length; return n > 9 ? ' ui-px-xl' : n > 8 ? ' ui-px-l' : ''; };

function statsHtml(ch, hi, lo, what) {
  if (!Number.isFinite(ch)) return '';
  return `<b class="${dirCls(ch)}">${ch > 0 ? '+' : ch < 0 ? '−' : '±'}${num(Math.abs(ch), 1)} %</b> ${esc(what)} <span class="muted">· Hoch <span class="num">${num(hi)}</span> · Tief <span class="num">${num(lo)}</span></span>`;
}

function renderStock() {
  const t = ticker();
  if (!t) return;
  // Börse zu, Abend-/Wochenendhandel: handelbar sind die Kurse des Market Makers (t.eve), nicht das Auktionsbuch
  const mmq = t.status === 'closed' && !t.allDay && t.eve ? t.eve : null;
  const bid = mmq ? mmq.bid : t.bid, ask = mmq ? mmq.ask : t.ask;
  const spread = bid && ask ? ask - bid : null;
  const mmTag = mmq ? ` <abbr class="mm-tag" title="Kurse des Market Makers (${mmq.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'}), höchstens ${int(mmq.maxQty)} St. je Order">MM</abbr>` : '';
  const kind = kindOf(t);
  const common = `
      <div><dt>Geld / Brief${mmTag}</dt><dd class="num">${kurs(bid)} / ${kurs(ask)}</dd></div>
      <div><dt>${gl('Spread')}${mmTag}</dt><dd class="num">${spread !== null ? `${num(spread, tickDec(bid))} <span class="muted small">(${num((spread / ((ask + bid) / 2)) * 100, 2)} %)</span>` : '–'}</dd></div>
      <div><dt>Hoch / Tief</dt><dd class="num">${kurs(t.high)} / ${kurs(t.low)}</dd></div>
      <div><dt>Eröffnung</dt><dd class="num">${kurs(t.open)}</dd></div>
      <div><dt>Volumen</dt><dd class="num">${compact(t.volume)}</dd></div>`;
  let kv;
  if (kind === 'stock') {
    const pe = t.pe ? num(t.pe, 1) : 'n. a.';
    kv = `${common}
      <div><dt>Börsenwert</dt><dd class="num">${compact(t.mcap)} €</dd></div>
      <div><dt>${gl('KGV')}</dt><dd class="num">${pe}</dd></div>
      <div><dt>${gl('Dividende', 'Div.-Rendite')}</dt><dd class="num">${frac(t.divYield, 2)}</dd></div>`;
  } else if (kind === 'bond') {
    kv = `${common}
      <div><dt>${gl('Rendite')}</dt><dd class="num">${num(t.yield, 2)} %</dd></div>
      ${Number.isFinite(t.matIn) || !Number.isFinite(t.divYield) ? '' : `<div><dt>${gl('Laufende Rendite', 'Lfd. Rendite')}</dt><dd class="num">${frac(t.divYield, 2)}</dd></div>`}
      <div><dt>${gl('Duration')}</dt><dd class="num">${num(t.duration, 1)} J.</dd></div>
      <div><dt>${gl('Kupon')}</dt><dd class="num">${Number.isFinite(t.exDivIn) ? (t.exDivIn <= 0 ? 'heute' : `in ${int(t.exDivIn)} T`) : '–'}</dd></div>`;
  } else if (kind === 'etf') {
    kv = `${common}
      <div><dt>${gl('NAV', 'Inventarwert (NAV)')}</dt><dd class="num">${num(t.nav)}</dd></div>
      <div><dt>Abweichung</dt><dd class="num">${pct((t.premium ?? 0) * 100, 2)}</dd></div>
      <div><dt>${gl('TER', 'Kosten p. a.')}</dt><dd class="num">${num(t.ter * 100, 2)} %</dd></div>
      <div><dt>Ausschüttung</dt><dd class="num">${Number.isFinite(t.exDivIn) ? (t.exDivIn <= 0 ? 'heute' : `in ${int(t.exDivIn)} T`) : '–'}</dd></div>`;
  } else {
    kv = `${common}
      <div><dt>Volatilität p. a.</dt><dd class="num">${frac(t.vol, 0)}</dd></div>`;
  }
  patch($('#sHead'), `
    <div class="sh-top">
      <div class="sh-id">${logo(t.symbol, { size: 52, name: t.name, cls: 'sh-logo' })}<div><h1 class="sym">${esc(t.symbol)}</h1><span class="muted">${esc(t.name)} · ${esc(kind === 'stock' ? (S.info?.sectors?.[t.sector]?.name ?? t.sector) : className(kind))}${kind === 'stock' && t.seg ? ` · <span class="seg-tag seg-${esc(t.seg)}">${esc(SEG_SHORT[t.seg] ?? t.seg)}</span>` : ''}</span></div></div>
      <div class="px-big"><span class="num">${kurs(t.last)} €</span> ${chg(t.change)}${pxSubHtml(t)}</div>
      <div class="badges">${statusBadges(t, { long: true })}</div>
      <button type="button" class="help-q" data-help="aktie" aria-label="Hilfe: Wertpapier-Seite" title="Hilfe: Wertpapier-Seite">?</button>
      ${kind === 'stock' ? `<div class="sh-prt">${portraitBtn(t.symbol)}${loggedIn() && !t.delisted && S.profile?.rmPaired ? ` ${rmSendBtn(t.symbol)}` : ''}</div>` : ''}
      ${loggedIn() ? `<div class="sh-act"><button type="button" class="btn ghost small" data-act="watch" aria-pressed="${watching(t.symbol)}" title="${watching(t.symbol) ? 'Gemerkt' : 'Merken'}">${icon('star', { cls: `ico-star${watching(t.symbol) ? ' star-on' : ''}` })}<span class="sh-act-l">${watching(t.symbol) ? 'Gemerkt' : 'Merken'}</span></button>
        <button type="button" class="btn ghost small" data-act="alert" title="Kursalarm">${icon('bell', { cls: `ico-bell${alertsOf(t.symbol).length ? ' bell-on' : ''}` })}<span class="sh-act-l">Kursalarm</span>${alertsOf(t.symbol).length ? `<span class="sh-act-n">(${alertsOf(t.symbol).length})</span>` : ''}</button></div>` : ''}
    </div>
    ${kind === 'etf' ? `<p class="muted small unit-line">Kurs = Preis in € ${esc(unitOf(t))} · gehandelt wie Aktien im Orderbuch; Market Maker stellen Kurse nahe am Inventarwert (NAV)</p>`
      : kind !== 'stock' ? `<p class="muted small unit-line">Kurs = Preis in € ${esc(unitOf(t))} · ${t.allDay ? 'rund um die Uhr im Orderbuch handelbar, ohne Auktionen, keine Leerverkäufe' : 'gehandelt wie Aktien (Orderbuch, Auktionen, Leerverkauf möglich)'}</p>` : ''}
    <dl class="kv-row">${kv}
      <div><dt>Leihzins p. a.</dt><dd class="num">${frac(t.borrowRate, 1)}${t.htb ? ' <span class="badge-s short">HTB</span>' : ''}</dd></div>
    </dl>`);
  // Status-Hinweis (Auktion / Unterbrechung / geschlossen)
  const ban = $('#sBanner');
  let txt = '';
  const ph = S.market?.phase;
  if (t.status === 'vola') {
    txt = `<b>${gl('Volatilitätsunterbrechung')}</b> – Auktion endet in ca. <span class="cd" data-until="${t.volaEndsAt}">${countdown(t.volaEndsAt - now())}</span> (zufälliges Ende). Orders werden gesammelt.`;
  } else if (t.status === 'call') {
    txt = `<b>${esc(S.market?.label ?? 'Auktion')}</b> – Orders werden gesammelt und zu einem Preis ausgeführt.`;
  } else if (t.eve) {
    txt = `<b>${t.eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} (außerbörslich)</b> – der Market Maker stellt Kurse (Geld ${kurs(t.eve.bid)} € / Brief ${kurs(t.eve.ask)} €, Mitte ${kurs(t.eve.mid)} €). ${t.ah ? `Letzter außerbörslicher Kurs ${kurs(t.last)} € (${chg(t.ah.change)} ggü. Schlusskurs ${kurs(t.close)} €) – das ist der letzte Abschluss mit dem Market Maker, kein Börsenkurs.` : `Noch kein Abschluss – der Kurs steht beim Schlusskurs ${kurs(t.close ?? t.last)} €.`} Bewertet wird dein Depot abends mit der Mitte. Im Orderticket gehen Orders mit „${t.eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} – sofort“ direkt an den Market Maker, mit „Für Eröffnung vormerken“ in die Eröffnungsauktion.`;
  } else if (t.allDay && ph !== 'continuous') {
    txt = `<b>${esc(t.name)} handelt rund um die Uhr</b> – auch jetzt, während die Börse geschlossen ist. Achtung: nachts ist das Orderbuch dünner.`;
  } else if (ph === 'closed' || ph === 'preopen') {
    txt = closedBannerHtml(t, ph);
  }
  if (t.indicative && t.status !== 'continuous' && (t.status === 'call' || !hasInd(t))) {
    const s = t.indicative.surplus;
    txt += ` <span class="ind-line">Indikativ: <b class="num">${kurs(t.indicative.price)} €</b> · ${int(t.indicative.volume)} St.${s ? ` · Überhang ${s > 0 ? 'Kauf' : 'Verkauf'} ${int(Math.abs(s))}` : ''}</span>`;
  }
  ban.hidden = !txt;
  patch(ban, txt);
  kvEdges($('#sHead .kv-row'), t.symbol);
  keepHeight($('#sHead'), `${t.symbol}|${t.status}|${!!t.eve}|${innerWidth}`);   // Abzeichen kommen und gehen – Kopf hält seine Höhe je Wert und Handelsphase
  updateSticky();
}

/**
 * Kennzahlenzeile am Handy (waagrecht scrollbar): Verlauf am Rand zeigt, dass es weitergeht (Klassen more-l/more-r).
 * Die Zeile wird bei Kursänderungen neu gezeichnet – die Scrollposition je Wert bleibt dabei erhalten.
 */
let kvPos = { sym: null, x: 0 };
function kvEdges(el, sym) {
  if (!el) return;
  const upd = () => {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('more-r', max > 2 && el.scrollLeft < max - 2);
    el.classList.toggle('more-l', max > 2 && el.scrollLeft > 2);
  };
  if (!el._kvEdges) {
    el._kvEdges = true;
    if (kvPos.sym === sym && kvPos.x > 0) el.scrollLeft = kvPos.x;
    el.addEventListener('scroll', () => { kvPos = { sym, x: el.scrollLeft }; upd(); }, { passive: true });
  }
  if (kvPos.sym !== sym) kvPos = { sym, x: 0 };
  upd();
}

// ---------------------------------------------------------------- Watchlist, Kursalarm, Analysen
const watching = (sym) => watchSet().has(sym);
const alertsOf = (sym) => (S.portfolio?.alerts ?? []).filter((a) => a.symbol === sym);
function alertDialog() {
  const t = ticker();
  if (!t) return;
  openAlerts({ symbol: t.symbol, onChange: renderStock });
}

let anaCache = null;
async function loadAnalyses() {
  // Fehlschlag merken statt sofort neu zu laden (sonst Endlosschleife, solange keine Verbindung besteht);
  // neuer Versuch, sobald die Verbindung (wieder) steht – siehe on('_open') unten
  try { anaCache = { symbol: S.symbol, ...(await request('analyses', { symbol: S.symbol })).analyses }; } catch { anaCache = { symbol: S.symbol, failed: true, list: [], board: [] }; }
  if (stab === 'comments') renderStabs();
}
function analysesHtml(v) {
  const t = ticker();
  const item = (a) => `<li class="ana ana--${a.dir === 'up' ? 'up' : 'down'}">
    <div class="meta">${player(a.name)}${a.rep ? ` <span class="badge-s" title="Trefferquote als Analyst">${frac(a.rep.rate, 0)} von ${int(a.rep.n)}</span>` : ''} <span>${ago(a.ts)}</span></div>
    <p><b class="${a.dir === 'up' ? 'up' : 'down'}">${a.dir === 'up' ? '▲ Steigt' : '▼ Fällt'}</b> ab ${num(a.start)} €${a.target ? ` · Kursziel ${num(a.target)} €` : ''}
      ${a.status === 'open' ? `<span class="muted small">· noch ${int(a.daysLeft)} ${plural(a.daysLeft, 'Handelstag', 'Handelstage')} · jetzt ${num(a.now)} €</span>` : `<span class="${a.hit ? 'up' : 'down'}">· ${a.hit ? 'lag richtig' : 'lag daneben'}${a.targetHit ? ', Ziel erreicht' : ''} (${num(a.end)} €${a.bench && Number.isFinite(a.rel) ? `, ${a.rel >= 0 ? '+' : '−'}${num(Math.abs(a.rel) * 100, 1)} Pp. gegen den ${esc(a.bench)}` : ''})</span>${Number.isFinite(a.pts) ? ` <b class="${a.pts >= 0 ? 'up' : 'down'}" title="${a.parts ? `Richtung ${a.parts.dir}, Kursziel ${a.parts.target}, hilfreich ${a.parts.likes}` : ''}">${a.pts > 0 ? '+' : a.pts < 0 ? '−' : ''}${int(Math.abs(a.pts))} Punkte</b>` : ''}`}</p>
    <p>${esc(a.text)}</p>
    <button type="button" class="btn ghost small" data-act="anaLike" data-id="${esc(a.id)}" aria-pressed="${a.liked}" ${a.mine || !loggedIn() ? 'disabled' : ''}>${icon('thumb')} hilfreich (${int(a.likes)})</button></li>`;
  const form = loggedIn() && t && t.kind !== 'bond' ? `<form class="ana-form">
      <div class="seg" role="radiogroup" aria-label="Richtung"><label class="seg-radio"><input type="radio" name="anaDir" value="up" checked><span class="up" aria-hidden="true">▲</span> Steigt</label><label class="seg-radio"><input type="radio" name="anaDir" value="down"><span class="down" aria-hidden="true">▼</span> Fällt</label></div>
      <label>Kursziel (optional) <input name="anaTarget" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="${num(t.last)}"><small class="muted">${Number.isFinite(v?.minTargetPct) ? `mindestens ${num(v.minTargetPct, 1)} % vom Kurs entfernt (übliche Bewegung in ${int(v?.days ?? 5)} Tagen: ${num(v.movePct, 1)} %)` : ''}</small></label>
      <label>Begründung <textarea name="anaText" rows="3" maxlength="600" minlength="30" required placeholder="Warum? Zahlen, Nachrichten, Politik, Charttechnik …"></textarea></label>
      <div class="btn-row"><button type="submit" class="btn small">Analyse veröffentlichen</button><span class="muted small">Ausgewertet nach ${int(v?.days ?? 5)} Handelstagen${v?.bench ? ` gegen den ${esc(v.bench)}` : ''}: Treffer +4 bis +10, Fehltreffer −4 bis −10 nach Größe der Bewegung; Kursziel erreicht +5 bis +15, verfehlt −3. XP höchstens ${int(v?.xpWeek ?? 60)} je Woche.</span></div>
    </form>` : '';
  const board = v?.board?.length ? `<details><summary>Beste Analysten</summary><table><thead><tr><th>#</th><th>Spieler</th><th class="num">Punkte</th><th class="num">Treffer</th></tr></thead><tbody>
    ${v.board.map((r, i) => `<tr><td>${i + 1}</td><td>${player(r.name)}</td><td class="num">${int(r.pts)}</td><td class="num">${frac(r.rate, 0)} (${int(r.n)})</td></tr>`).join('')}</tbody></table></details>` : '';
  return `<h3 class="h4">Analysen</h3>${form}
    ${v?.failed ? '<p class="muted">Analysen konnten gerade nicht geladen werden – sie erscheinen, sobald die Verbindung steht.</p>' : v ? (v.list.length ? `<ul class="plain ana-list">${v.list.map(item).join('')}</ul>${capBtn('ana', 'Analysen')}` : emptyArt('scroll', 'Noch keine Analyse zu diesem Wert – schreib die erste, gern am Abend in Ruhe.', { size: 'sm' })) : skelHtml('list', { n: 2, label: 'Analysen werden geladen …' })}
    ${board}<h3 class="h4">Kommentare</h3><div id="anaComments"></div>${capBtn('com', 'Kommentare')}`;
}
/** Analysen und Kommentare gekürzt (style.css: die ersten fünf bzw. acht); der Knopf erscheint nur bei längeren Listen */
const capBtn = (k, what) => `<button type="button" class="td-more trd-cap-btn" data-act="trdCap" data-cap="${k}"><span class="cap-more">Alle ${what} anzeigen</span><span class="cap-less">Weniger anzeigen</span></button>`;
function renderAnalyses(el) {
  if (!anaCache || anaCache.symbol !== S.symbol) { if (!anaCache || anaCache.symbol !== S.symbol) { anaCache = { symbol: S.symbol, loading: true, list: [], board: [] }; loadAnalyses(); } }
  if (el._anaSym !== S.symbol || el._anaHtml !== JSON.stringify(anaCache)) {
    const inp = el.querySelector('textarea[name="anaText"]');
    if (inp && document.activeElement === inp) return;   // nicht beim Schreiben neu zeichnen
    el._anaSym = S.symbol; el._anaHtml = JSON.stringify(anaCache);
    el._commentsTarget = null;
    el.innerHTML = analysesHtml(anaCache.loading ? null : anaCache);
    el._html = null;   // direkt geschrieben: patch() der anderen Reiter darf seinen Merker nicht für gültig halten
    renderComments($('#anaComments'), `stock:${S.symbol}`);
  }
}

// ---------------------------------------------------------------- Detail-Tabs
function renderStabs() {
  for (const b of $$('#sTabs [data-stab]')) b.setAttribute('aria-selected', String(b.dataset.stab === stab));
  const t0 = $('#sTabs [data-stab="company"]');
  const k0 = kindOf(ticker());
  const lbl = k0 === 'stock' ? 'Unternehmen' : k0 === 'etf' ? 'ETF' : k0 === 'bond' ? 'Anleihe' : k0 === 'fx' ? 'Devise' : k0 === 'crypto' ? 'Krypto' : 'Rohstoff';
  if (t0 && t0.textContent !== lbl) t0.textContent = lbl;
  const t1 = $('#sTabs [data-stab="holders"]');
  if (t1) t1.textContent = k0 === 'stock' ? 'Aktionäre' : 'Halter';
  const el = $('#sTabBody');
  const c = S.company;
  if (stab === 'comments') { renderAnalyses(el); return; }
  el._commentsTarget = null; el._anaSym = null;
  if (stab === 'derivs') { renderDerivTab(el); return; }
  if (!c || c.symbol !== S.symbol) { patch(el, skelHtml('text', { n: 4, label: 'Daten werden geladen …' })); return; }
  if (stab === 'company') {
    if (c.kind === 'etf') patch(el, etfHtml(c));
    else if (c.kind && c.kind !== 'stock') { patch(el, causesHtml(c) + instrumentHtml(c)); paint($('#instCurve'), curveChart(c.curve)); paintGas(c.gas); }
    else patch(el, companyHtml(c));
  }
  else if (stab === 'lending') patch(el, lendingHtml(c));
  else if (stab === 'holders') patch(el, holdersHtml(c));
  else if (stab === 'news') {
    // gekürzt auf die neuesten Meldungen, Rest über „Alle … anzeigen“ (wie in „Mein Tag“)
    const all = c.news ?? [], open = newsAll === c.symbol, cut = all.length > NEWS_CAP + 2 && !open;
    const more = all.length > NEWS_CAP + 2 ? `<button type="button" class="td-more trd-news-more" data-act="stNewsAll" aria-expanded="${!cut}">${cut ? `Alle ${int(all.length)} Meldungen anzeigen <span class="muted">(${int(all.length - NEWS_CAP)} weitere)</span>` : 'Weniger anzeigen'}</button>` : '';
    patch(el, newsList(cut ? all.slice(0, NEWS_CAP) : all, c.kind && c.kind !== 'stock' ? 'Keine Meldungen zu diesem Wertpapier.' : 'Keine Meldungen zu diesem Unternehmen.') + more);
  }
}

const NEWS_CAP = 6;
let newsAll = '';   // Wert, dessen Meldungen gerade ganz gezeigt werden

/** Karte „Warum bewegt sich der Kurs?“ (Rohstoffe, Devisen, Anleihen); bei Aktien steht der Inhalt in einer Klappe */
function causesHtml(c) {
  const open = c.why || (c.causes ?? []).some((d) => d.day === S.market?.day);
  // Hilfeknopf neben (nicht in) der Zusammenfassung: Bedienelemente innerhalb von <summary> sind per Tastatur/Screenreader nicht erreichbar
  return `<div class="ui-causes-w"><details class="causes" data-k="causes" ${open ? 'open' : ''}><summary><b>Warum bewegt sich der Kurs?</b></summary>${causesBody(c)}</details><button type="button" class="help-q ui-causes-q" data-term="Innerer Wert" aria-label="Erklärung: innerer Wert">?</button></div>`;
}
/** Stand für die Zeile der Klappe: Tagesveränderung und wichtigster Grund */
function causesSt(c) {
  const w = c.why, top = (w?.causes ?? []).reduce((a, x) => (Math.abs(x.pct ?? 0) > Math.abs(a?.pct ?? 0) ? x : a), null), chg = w?.change ?? ticker()?.change;
  return `${Number.isFinite(chg) ? `<b class="${dirCls(chg)}">${pct(chg, 1)}</b> heute` : ''}${top?.label ? ` · vor allem: ${esc(top.label)}` : ''}`;
}
// Ursachen der Verschiebung des inneren Werts, Rest = Handel/Orderfluss
function causesBody(c) {
  const days = c.causes ?? [];
  const t = ticker();
  const today = days.find((d) => d.day === S.market?.day);
  const bar = (v, max) => `<span class="cz-bar ${v >= 0 ? 'up' : 'down'}" style="width:${Math.min(100, (Math.abs(v) / max) * 100).toFixed(0)}%"></span>`;
  const rows = (items, total) => {
    const max = Math.max(0.1, ...items.map((x) => Math.abs(x.pct)), Math.abs(total ?? 0));
    return items.map((x) => `<li><span class="cz-lbl">${esc(x.label)}</span><span class="cz-val ${x.pct >= 0 ? 'up' : 'down'}">${x.pct >= 0 ? '+' : ''}${num(x.pct, 2)} %</span>${bar(x.pct, max)}</li>`).join('');
  };
  let body;
  // Klartext aus der Marktanalyse (marketwhy.js stockWhy): Satz, Balken, „Was heißt das für mich?“, Zahlen mit Wirkungsketten
  const w = c.why;
  if (w && Number.isFinite(w.change) && (w.causes?.length || Math.abs(w.change) >= 0.05)) {
    body = stockWhyHtml(w, { link: false, kp: 'trd' });
  } else if (today && t) {
    const sum = today.items.reduce((a, x) => a + x.pct, 0);
    const rest = (t.change ?? 0) - sum;
    const items = [...today.items, ...(Math.abs(rest) >= 0.05 ? [{ label: `${handelLabel(rest)} (Rest)`, pct: rest }] : [])];
    body = `<p class="small">Heute ${t.change >= 0 ? '+' : ''}${num(t.change ?? 0, 2)} % – davon:</p><ul class="plain cz">${rows(items, t.change)}</ul>`;
  } else body = '<p class="muted small">Heute gab es noch kein Ereignis, das den inneren Wert verschoben hat – Bewegungen kommen aus Angebot und Nachfrage im Orderbuch.</p>';
  const older = days.filter((d) => d !== today).slice(0, 2);
  return `${body}
    ${older.length ? `<details class="tm-fold" data-k="causes-older"><summary>Frühere Tage <small class="muted">${older.map((d) => dayLbl(d.day, { wd: true })).join(' · ')}</small></summary><div class="tm-fold-b">
      ${older.map((d) => `<p class="small muted">${dayLbl(d.day, { wd: true })}:</p><ul class="plain cz">${rows(d.items)}</ul>`).join('')}</div></details>` : ''}
    <p class="muted small">${w ? 'Die Meldungen verschieben den inneren Wert; der Kurs folgt mit Verzögerung, Überreaktionen durch große Orders laufen zurück. Begriffe:' : 'Ungefähre Beiträge zur Veränderung des inneren Werts. Der Kurs folgt mit Verzögerung; Überreaktionen durch große Orders laufen zurück.'}${w ? ` ${helpQ('Ganzer Markt')} ganzer Markt · ${helpQ('Branchenbewegung')} Branche · ${helpQ('Handel ohne Nachricht')} ohne Nachricht` : ''}</p>`;
}

/** Kursziele der Analysehäuser: Spanne, Median, Kurs, einzelne Häuser */
function analystsHtml(c) {
  const a = c.analysts;
  if (!a) return emptyArt('chart', 'Keine Einschätzungen der Analysten.', { size: 'sm' });
  const lo = Math.min(a.low, c.last), hi = Math.max(a.high, c.last);
  const pos = (v) => ((v - lo) / Math.max(1e-9, hi - lo)) * 100;
  return `<div class="an-counts"><span class="up">Kaufen ${a.buy}</span> · <span class="gold-t">Halten ${a.hold}</span> · <span class="down">Verkaufen ${a.sell}</span></div>
      <div class="range" aria-label="Spanne der Kursziele ${num(a.low)} bis ${num(a.high)} Euro, Median ${num(a.target)}, aktueller Kurs ${num(c.last)}">
        <div class="range-bar" style="left:${pos(a.low)}%;width:${pos(a.high) - pos(a.low)}%"></div>
        <div class="range-mark med" style="left:${pos(a.target)}%" title="Median-Kursziel"></div>
        <div class="range-mark cur" style="left:${pos(c.last)}%" title="Aktueller Kurs"></div>
      </div>
      <div class="range-lbl"><span>Tief ${num(a.low)} €</span><span>Median ${num(a.target)} €</span><span>Hoch ${num(a.high)} €</span></div>
      <table class="mini-t"><thead><tr><th>Analysehaus</th><th>Urteil</th><th class="num">Kursziel</th></tr></thead><tbody>${a.ratings.map((r) => `<tr><td>${esc(r.firm)}</td><td class="rating r-${esc(r.rating)}">${esc(r.rating)}</td><td class="num">${num(r.target)} €</td></tr>`).join('')}</tbody></table>
      <p class="muted small">Kursziele sind Einschätzungen der Häuser, kein „fairer Wert“.</p>`;
}
/** Kennzahlen zu Aktie, Gewinn und Dividende, darunter die letzten Quartale gegen die Erwartung */
function figuresHtml(c) {
  const qs = (c.quarters ?? []).slice(-6).reverse();
  return `<div class="pub-two"><dl class="kv">
        <dt>Gewinn je Aktie (12 M.)</dt><dd>${eur(c.epsTTM)}</dd>
        <dt>${gl('KGV')} / Sektor</dt><dd>${c.pe ? num(c.pe, 1) : 'n. a.'} / ${num(c.sectorPe, 0)}</dd>
        <dt>Erw. Wachstum</dt><dd>${frac(c.growth, 1)}</dd>
        <dt>Ausschüttungsquote</dt><dd>${frac(c.payout, 0)}</dd>
        <dt>Letzte ${gl('Dividende')}</dt><dd>${eur(c.lastDividend)} (${frac(c.divYield, 2)} p. a.)</dd>
        ${c.pendingDividend ? `<dt>Nächste Dividende</dt><dd>${eur(c.pendingDividend)} · ${gl('Ex-Tag')} ${c.exDivIn === 0 ? 'heute' : tdIn(c.exDivIn)}</dd>` : ''}
        <dt>Nächste Zahlen</dt><dd>${c.earningsIn <= 0 ? 'heute' : tdIn(c.earningsIn)} · Konsens ${epsEur(c.consensus)}</dd></dl>
      <dl class="kv"><dt>Aktien</dt><dd>${compact(c.shares)}</dd><dt>Börsenwert</dt><dd>${compact(c.mcap)} €</dd>
        <dt>Volatilität p. a.</dt><dd>${frac(volOf(c), 0)}</dd>
        ${c.seg ? `<dt>${gl('Marktsegment', 'Segment')}</dt><dd>${esc(SEG_SHORT[c.seg] ?? c.seg)}${c.liq < 1 ? ' · weniger liquide (breitere Spanne)' : ''}</dd>` : ''}
        ${c.indexWeights?.length ? `<dt>Indizes</dt><dd>${c.indexWeights.map((w) => `${esc(w.name)} ${num(w.weight * 100, 1)} %`).join(' · ')}</dd>` : ''}
        ${c.lastAuction?.price ? `<dt>Letzte Auktion</dt><dd>${eur(c.lastAuction.price)} · ${int(c.lastAuction.volume)} St.</dd>` : ''}</dl></div>
    ${qs.length ? `<div class="scroll-x"><table class="mini-t"><thead><tr><th>Quartal</th><th class="num">Gewinn je Aktie</th><th class="num">Erwartung</th><th class="num">Abweichung</th></tr></thead><tbody>${qs.map((q) => `<tr><td>${esc(q.label)}</td><td class="num">${epsEur(q.eps)}</td><td class="num">${epsEur(q.est)}</td><td class="num ${dirCls(q.surprise)}">${pct(q.surprise * 100, 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
}
/** Reiter „Unternehmen“ einer Aktie: laufende Ereignisse, Kopf, Satz mit Diagramm, dann Klappen nach Themen */
function companyHtml(c) {
  const a = c.analysts, qs = c.quarters ?? [], f = c.firm, F = folder('cf');
  const sens = (x, what) => (Number.isFinite(x) && x !== 0 ? `<span class="${dirCls(x)}">${x > 0 ? '+' : '−'}${num(Math.abs(x), 2)}</span> <small class="muted">(${what} +10 % → Gewinn ${x > 0 ? '+' : '−'}${num(Math.abs(x) * 10, 1)} %)</small>` : '<span class="muted">kaum betroffen</span>');
  const office = S.government?.me?.office ?? S.profile?.office;
  const conflict = office?.sectors?.includes(c.sector);
  const policy = (c.policy ?? []).length
    ? `<ul class="plain">${c.policy.map((p) => `<li>${esc(p.bill)}: <span class="${dirCls(p.pct)}">${pct(p.pct, 1)}</span> auf den Gewinn · ${p.startDay > c.day ? 'in Kraft ab' : 'in Kraft seit'} ${dayLbl(p.startDay)}${Number.isFinite(p.passedDay) ? ` <small class="muted">(beschlossen ${dayLbl(p.passedDay)})</small>` : ''}</li>`).join('')}</ul>` : '';
  const st = c.strategy, gd = c.guidance?.guidance, desk = c.desk, chr = c.chronicle, k = c.credit;
  const deskN = [desk?.calls?.ask?.can ? 'Fragen möglich' : '', desk?.deals?.rows?.length ? nOf(desk.deals.rows.length, 'Geschäft des Vorstands', 'Geschäfte des Vorstands') : '', desk?.shorts?.length ? nOf(desk.shorts.length, 'Studie', 'Studien') : ''].filter(Boolean).join(' · ');
  const pr = c.corporate?.products, next = pr?.pending?.[0];
  const [hit, of] = beats(qs), P = f ? firmPubFolds(f, c.symbol, F, { ort: false }) : null;
  const hero = f ? firmPubHero(f, c.symbol, { stock: true }) : pubHeroHtml({ symbol: c.symbol, name: c.name, sector: c.sector, sectorName: c.sectorName, mark: c.mark, hq: c.hq, employees: c.employees, listed: true, mcap: c.mcap, w10: (c.indexWeights ?? []).some((w) => w.id === 'WIBO10'), desc: storyShortHtml(c.story, c.desc),
    kpis: [KPI.mcap(c.mcap, c.indexWeights?.[0]?.name ?? ''), KPI.revenue(qs), KPI.eps(qs), KPI.rating(k?.rating, k?.outlook)] });
  const head = f ? firmPubLead(f) : lead({ id: '', say: bold1(epsSentence(qs)), sub: of > 1 ? `In ${int(hit)} von ${int(of)} Quartalen lag der Gewinn über der Erwartung.` : '', pic: epsColumns(qs, c.consensus),
    facts: [['KGV', c.pe ? num(c.pe, 1) : 'n. a.', `Branche ${num(c.sectorPe, 0)}`], ['Dividende', frac(c.divYield, 1), 'vom Kurs im Jahr'], ['Kursziel', a ? `${num(a.target)} €` : null, a ? `${pct((a.target / c.last - 1) * 100, 0)} zum Kurs` : ''], ['Nächste Zahlen', inT(c.earningsIn)]] });
  const stock = [
    F('why', 'Warum bewegt sich der Kurs?', causesBody(c), { st: causesSt(c) }),
    F('an', 'Analysten', analystsHtml(c), { st: a ? `${int(a.buy)} Kaufen · ${int(a.hold)} Halten · ${int(a.sell)} Verkaufen` : 'keine Einschätzung' }),
    F('kz', 'Kennzahlen, Bilanz und Bonität', `${figuresHtml(c)}${creditHtml(c)}`, { st: `KGV ${c.pe ? num(c.pe, 1) : 'n. a.'}${k ? ` · ${esc(k.rating)}` : ''}` }),
    F('policy', 'Gewinnwirkung von Gesetzen, Studien und Strategie', policy, { st: c.policy?.length ? nOf(c.policy.length, 'Wirkung', 'Wirkungen') : '' }),
  ];
  const biz = [
    F('strat', 'Strategie und Vorstand', stratHtml(st, { heading: false }), { st: st?.kind ? [st.label, st.phaseLabel !== st.label ? st.phaseLabel : '', st.uncertain ? 'Führung neu' : ''].filter(Boolean).map(esc).join(' · ') : '' }),
    F('guide', 'Prognose und Investorentag', guideHtml(c.guidance, { heading: false }), { st: gd ? `${eur(gd.lo)} bis ${eur(gd.hi)} je Aktie · ${esc(gd.status ?? '')}` : '' }),
    F('desk', "Telefonkonferenz und Directors' Dealings", deskHtml(desk), { st: deskN }),
    F('fue', 'Produkte und Forschung', productsHtml(pr), { st: next ? `${esc(next.label)} ${esc(inT(next.daysLeft))}` : pr?.recent?.[0] ? `zuletzt ${pr.recent[0].ok ? 'Erfolg' : 'Rückschlag'}` : '' }),
    ...(P?.biz ?? []),
    F('ort', 'Standort und Abhängigkeiten', `${siteHtml({ sym: c.symbol, name: c.name, sector: c.sector, hq: c.hq, sites: f?.ctl?.sites })}<dl class="kv">
        <dt>Zuständiges Ministerium</dt><dd>${esc(c.ministry ?? '–')}${conflict ? ' <span class="badge-s halt" title="Du leitest dieses Ressort">dein Ressort</span>' : ''}</dd>
        <dt>Ölpreis-Empfindlichkeit</dt><dd>${sens(c.oilSens, 'Öl')}</dd>
        <dt>Gaspreis-Empfindlichkeit</dt><dd>${sens(c.gasSens, 'Gas')}</dd>
        <dt>Dollar-Empfindlichkeit</dt><dd>${sens(c.fxSens, 'Dollar')}</dd>
        <dt>Gegründet</dt><dd>${esc(c.founded)}</dd></dl>`, { st: esc(c.hq ?? '') }),
  ];
  const past = [
    ...(P?.news ?? []),
    F('voices', 'Stimmen zur Aktie', mktListHtml(c.mktDocs, { title: 'Stimmen zur Aktie' }), { st: c.mktDocs?.length ? nOf(c.mktDocs.length, 'Bericht', 'Berichte') : '' }),
    chr ? F('chron', 'Chronik', chronicleHtml(chr, { limit: 6, heading: '' }), { st: chr.items?.length ? nOf(chr.total ?? chr.items.length, 'Eintrag', 'Einträge') : 'noch leer' })
      : F('chron', 'Unternehmensereignisse', c.corporate?.history?.length ? `<ul class="plain">${c.corporate.history.map((h) => `<li><span class="muted">${dayLbl(h.day)} ·</span> ${esc(h.title)}</li>`).join('')}</ul>` : '', { st: nOf(c.corporate?.history?.length ?? 0, 'Eintrag', 'Einträge') }),
  ];
  return `<div class="ck pub">${corpHtml(c)}${hero}${head}
    ${foldsHtml([['Aktie', stock], [f ? 'Geschäft' : 'Firma', biz], ...(P ? [['Vorstand und Eigentümer', P.gov]] : []), [P ? 'Nachrichten und Verlauf' : 'Verlauf', past]])}
    <p class="prt-hint">${portraitBtn(c.symbol, { cls: 'btn ghost small', label: 'Firmenporträt öffnen' })} <span class="muted small">Dazu alle Quartale, Wettbewerber und Nachrichten, auch zum Drucken.</span></p></div>`;
}

const symLink = (sym, label = sym) => `<button type="button" class="linkish" data-act="sym" data-sym="${esc(sym)}">${esc(label)}</button>`;

/** Produkte und Forschung (npcproducts.js): angekündigte Termine und letzte Ereignisse */
function productsHtml(pr) {
  if (!pr?.pending?.length && !pr?.recent?.length) return '';
  const next = (pr.pending ?? []).map((x) => `<div class="kpis">
        <div><small>${esc(x.label)}</small><b>„${esc(x.name)}“</b></div>
        <div><small>Termin</small><b>${x.daysLeft <= 0 ? 'heute' : `in ${int(x.daysLeft)} T`}</b><small>${esc(dayLbl(x.day))}</small></div>
        <div><small>Erfolgschance</small><b>${frac(x.probability, 0)}</b></div>
        <div><small>bei Erfolg</small><b class="up">▲ ${pct(x.up * 100, 1)}</b></div>
        <div><small>bei Misserfolg</small><b class="down">▼ ${pct(-x.down * 100, 1)}</b></div>
      </div>`).join('');
  const last = (pr.recent ?? []).slice(0, 4).map((h) => `<li><span class="muted">${esc(dayLbl(h.day))} ·</span> <span class="${h.ok ? 'up' : 'down'}">${h.ok ? 'Erfolg' : 'Rückschlag'}</span> ${esc(h.title)}</li>`).join('');
  return `${next}${next ? '<p class="muted small">Wirkung auf das Gewinnniveau. Der Kurs preist die Erfolgschance schon ein – am Termin bewegt er sich nur um die Überraschung. Der Termin steht auch im Kalender.</p>' : ''}
      ${last ? `<ul class="plain small">${last}</ul>` : ''}`;
}
/** Übernahmeangebot, Studie, Beherrschung – oben in der Unternehmensansicht */
function corpHtml(c) {
  const k = c.corporate;
  if (!k) return '';
  const out = [corpActionsHtml(c)];   // laufende Abspaltung / Fusion (corpactions.js)
  const o = k.offer;
  if (o) {
    const target = o.role === 'target';
    const own = Math.max(0, S.portfolio?.positions?.find((x) => x.symbol === c.symbol)?.qty ?? 0);
    const mine = o.myTender ?? 0;
    const tender = !target ? `<p class="muted small">${esc(c.name)} ist hier ${o.role === 'rival' ? 'der Gegenbieter' : 'der Bieter'}. Bieter zahlen im Mittel zu viel – scheitert die Übernahme, erholt sich der Kurs meist etwas.</p>`
      : loggedIn() ? `<div class="tender">
          <p>Deine ${gl('Andienung')}: <b>${int(mine)} St.</b>${mine ? ` → bei Erfolg ${eur(mine * o.price)}` : ''} · Bestand im Hauptdepot: <b>${int(own)} St.</b></p>
          ${own > 0 || mine ? `<div class="inline-form"><label class="sr" for="tenderQty">Stückzahl andienen (0 = zurückziehen)</label>
            <input id="tenderQty" data-k="tenderQty" type="number" inputmode="numeric" min="0" max="${own}" step="1" value="${mine || own}">
            <button type="button" class="btn" data-act="tender" data-sym="${esc(c.symbol)}">Andienen</button>
            ${mine ? `<button type="button" class="btn ghost" data-act="tender" data-sym="${esc(c.symbol)}" data-zero="1">Zurückziehen</button>` : ''}</div>`
            : '<p class="muted small">Du hältst keine Aktien dieses Unternehmens im Hauptdepot.</p>'}
          <p class="muted small">Angedient wird aus dem Hauptdepot (höchstens dein Bestand, 0 = zurückziehen). Gelingt die Übernahme, werden die Aktien zum Angebotspreis gebührenfrei ausgebucht; scheitert sie, bleiben sie im Depot. Verkaufst du vorher, zählt nur der verbleibende Bestand.</p></div>`
        : '<p class="muted small">Zum Andienen bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
    if (o.mandatory) out.push(mandatoryHtml(c, o, tender));
    else out.push(`<div class="corp-box offer">
      <h3 class="h4">${o.partial ? 'Teilangebot (Vorkaufsvorsprung)' : gl('Übernahmeangebot')}${target ? '' : ' – als Bieter'}</h3>
      <p>${target ? `<b>${esc(o.bidderName)}</b> (${symLink(o.bidder)}) bietet` : `<b>${esc(c.name)}</b> bietet für <b>${esc(o.targetName)}</b> (${symLink(o.target)})`} <b class="num">${eur(o.price)}</b> je Aktie.</p>
      <div class="kpis">
        <div><small>Angebotspreis</small><b>${eur(o.price)}</b></div>
        <div><small>Aufschlag</small><b>${frac(o.premium, 0)}</b></div>
        ${o.partial ? `<div><small>Höchstens</small><b>${pct(o.maxPct ?? 29.99, 2)}</b><small>des Grundkapitals</small></div>` : `<div><small>Erfolgschance</small><b>${frac(o.probability, 0)}</b></div>`}
        <div><small>Annahmefrist</small><b>${o.daysLeft <= 0 ? 'endet heute' : `${int(o.daysLeft)} ${plural(o.daysLeft, 'Handelstag', 'Handelstage')}`}</b></div>
        <div><small>Angedient (Spieler)</small><b>${int(o.tenderedTotal)} St.</b></div>
        ${target ? `<div><small>Kurs → Angebot</small><b>${pct((o.price / c.last - 1) * 100, 1)}</b></div>` : ''}
      </div>
      ${o.why ? `<p class="small">Hintergrund: ${esc(o.why.charAt(0).toUpperCase() + o.why.slice(1))}.${o.hostile === true ? ' Der Vorstand lehnt ab – <b>feindliches Angebot</b> (geringere Erfolgschance).' : o.hostile === false ? ' Der Vorstand begrüßt das Angebot.' : ''}</p>` : ''}
      <p class="small">${o.partial ? 'Teilangebot einer Spielerfirma an den Streubesitz: gekauft wird höchstens bis knapp unter 30 % (kein Pflichtangebot), bei Überzeichnung anteilig – der Rest bleibt im Depot. Die Gründergruppe behält die Mehrheit.' : o.authority ? `Prüfung durch das <b>${esc(o.authority)}</b> (gleiche Branche) – kann den Zusammenschluss untersagen.` : 'Keine kartellrechtliche Prüfung (verschiedene Branchen).'}</p>
      ${tender}</div>`);
    if (o.war) out.push(bidWarHtml(c, o, { own, logged: loggedIn() }));   // Bieterkampf: Gegenangebot, Chancen, Andienung bei Bieter B
  }
  if (k.campaign) out.push(campaignBoxHtml(c, k.campaign, { logged: loggedIn() }));   // Aktionärskampagne (playeractivist.js)
  const t = k.trial;
  if (t) {
    out.push(`<div class="corp-box">
      <h3 class="h4">Studienergebnis erwartet</h3>
      <div class="kpis">
        <div><small>Wirkstoff</small><b>${esc(t.drug)}</b><small>Phase ${esc(t.phase)}</small></div>
        <div><small>Ergebnis</small><b>${t.daysLeft <= 0 ? 'heute' : `in ${int(t.daysLeft)} T`}</b></div>
        <div><small>Erfolgschance</small><b>${frac(t.probability, 0)}</b></div>
        <div><small>bei Erfolg</small><b class="up">▲ ${pct(t.up * 100, 0)}</b></div>
        <div><small>bei Misserfolg</small><b class="down">▼ ${pct(-t.down * 100, 0)}</b></div>
      </div>
      <p class="muted small">Wirkung auf den Unternehmenswert. Der Kurs preist die Erfolgschance schon ein – bei der Veröffentlichung bewegt er sich nur um die Überraschung.</p></div>`);
  }
  const sp = c.split?.pending;
  if (sp) {
    const what = sp.reverse ? `Je ${int(sp.den)} Aktien werden zu einer zusammengelegt` : `Aus jeder Aktie werden ${int(sp.num)}`;
    const after = sp.reverse ? c.last * sp.den : c.last / sp.num;
    out.push(`<div class="corp-box split-box">
      <h3 class="h4">${icon('pie', { size: 16 })} ${sp.reverse ? 'Zusammenlegung' : 'Aktiensplit'} ${esc(sp.label)} angekündigt</h3>
      <div class="kpis">
        <div><small>Wirksam</small><b>${sp.dayIn <= 0 ? 'zum nächsten Handelsbeginn' : `in ${int(sp.dayIn)} Handelstag${sp.dayIn === 1 ? '' : 'en'}`}</b><small>${esc(dayLbl(sp.day))}, zum Handelsbeginn</small></div>
        <div><small>Verhältnis</small><b>${esc(sp.label)}</b></div>
        <div><small>Kurs danach etwa</small><b>${eur(after)}</b></div>
      </div>
      <p class="small">${what}. Der Wert deiner Position ändert sich dadurch nicht: Stückzahl, Einstand, offene Orders, Stopps, Kursalarme und Hebelprodukte werden automatisch umgerechnet.</p></div>`);
  }
  const ctl = k.control;
  if (ctl) {
    out.push(`<div class="corp-box">
      <h3 class="h4">Beherrscht von ${symLink(ctl.by)}</h3>
      <p>Abfindungsangebot für Minderheitsaktionäre: <b class="num">${eur(ctl.floor)}</b> je Aktie – noch ${int(ctl.daysLeft)} ${plural(ctl.daysLeft, 'Handelstag', 'Handelstage')}. So lange dient es als Untergrenze für den Kurs.</p></div>`);
  }
  return out.join('');
}

/** Pflichtangebot eines Spielers (ab 30 %): kein Erfolgsrisiko, Mindestpreis nach Regel */
function mandatoryHtml(c, o, tender) {
  const b = o.basis ?? {};
  return `<div class="corp-box offer">
      <h3 class="h4">${gl('Pflichtangebot')}${o.mine ? ' – dein Angebot' : ''}</h3>
      <p>${o.mine ? 'Du bietest' : `<b>${player(o.bidderName)}</b> hält ${num(b.pct ?? 30, 1)} % und bietet`} allen übrigen Aktionären <b class="num">${eur(o.price)}</b> je Aktie.</p>
      <div class="kpis">
        <div><small>Angebotspreis</small><b>${eur(o.price)}</b></div>
        <div><small>Kurs → Angebot</small><b>${pct((o.price / c.last - 1) * 100, 1)}</b></div>
        <div><small>Annahmefrist</small><b>${o.daysLeft <= 0 ? 'endet heute' : `${int(o.daysLeft)} ${plural(o.daysLeft, 'Handelstag', 'Handelstage')}`}</b></div>
        <div><small>Angedient (Spieler)</small><b>${int(o.tenderedTotal)} St.</b></div>
      </div>
      <p class="small">Mindestpreis: der höhere Wert aus dem höchsten Kaufpreis des Bieters der letzten ~6 Monate (${eur(b.maxPaid)}) und dem Durchschnittskurs der letzten ~3 Monate (${eur(b.vwap)}). Kein Kartellrisiko – das Angebot wird sicher abgewickelt.</p>
      ${o.mine ? '<p class="muted small">Der Gegenwert aller Spieleraktien ist in deinem Hauptdepot reserviert. Reicht dein Geld bei Fristende nicht, wird anteilig zugeteilt.</p>' : tender}</div>`;
}

/** Volatilität für die Detailansicht: wie im Kopf der Seite aus dem laufend aktualisierten Ticker (die Detaildaten werden
 *  nur beim Öffnen geholt – sonst stand oben 197 %, unten 196 %) */
function volOf(c) { return ticker(c.symbol)?.vol ?? c.vol; }

/** Detailansicht ETF: Korb mit Gewichten, Inventarwert (NAV), Abweichung, Kosten, Ausschüttungen, Vergleich mit dem Index */
function etfHtml(c) {
  const e = c.etf;
  if (!e) return `<p>${esc(c.desc)}</p>`;
  const t = ticker(c.symbol);
  const last = t?.last ?? c.last;
  const prem = e.nav > 0 ? last / e.nav - 1 : 0;
  const what = e.indexName ? `Index <b>${esc(e.indexName)}</b>` : `Branche${e.sectors.length > 1 ? 'n' : ''} <b>${e.sectors.map(esc).join(' und ')}</b>`;
  const since = e.sinceStart ?? {};
  const dists = (e.dists ?? []).slice(0, 4);
  const members = e.members.map((m) => `<tr><td>${logo(m.symbol, { size: 20, name: m.name })} ${symLink(m.symbol)}</td><td class="etf-name">${esc(m.name)}</td>
    <td class="num etf-w">${meter(m.weight, { label: `Gewicht ${m.symbol}` })}<span>${num(m.weight * 100, 1)} %</span></td><td class="num">${chg(m.change)}</td></tr>`).join('');
  const sectors = e.sectorWeights.length > 1 ? `<h3 class="h4">Branchen im Korb</h3>
    ${e.sectorWeights.map((x) => `<div class="flow-row"><span>${esc(x.name)}</span>${meter(x.weight, { label: `Anteil ${x.name}` })}<span class="num">${num(x.weight * 100, 1)} %</span></div>`).join('')}` : '';
  return `<p>${esc(c.desc)}</p>
  <div class="grid2">
    <div>
      <h3 class="h4">Fonds <button type="button" class="help-q" data-help="etf" aria-label="Hilfe: ETF" title="Hilfe: ETF">?</button></h3>
      <dl class="kv">
        <dt>Anbieter</dt><dd>${esc(e.issuer)} (fiktiv)</dd>
        <dt>Bildet ab</dt><dd>${what}</dd>
        <dt>${gl('NAV', 'Inventarwert (NAV)')}</dt><dd><b>${eur(e.nav)}</b> je Anteil <small class="muted">(Vortag ${eur(e.navPrev)})</small></dd>
        <dt>Börsenkurs</dt><dd>${eur(last)} · Abweichung <b class="${Math.abs(prem) > 0.005 ? dirCls(prem) : ''}">${pct(prem * 100, 2)}</b></dd>
        <dt>${gl('TER', 'Laufende Kosten (TER)')}</dt><dd>${num(e.ter * 100, 2)} % pro Jahr <small class="muted">(täglich anteilig aus dem Fondsvermögen)</small></dd>
        <dt>Ertragsverwendung</dt><dd>${esc(e.distribution)}</dd>
        <dt>Gesammelte Dividenden</dt><dd>${num(e.accrued, 3)} € je Anteil <small class="muted">(im NAV enthalten)</small></dd>
        <dt>Nächste Ausschüttung</dt><dd>${e.nextDistIn <= 0 ? 'heute' : tdIn(e.nextDistIn)}${e.lastDist ? ` · zuletzt ${eur(e.lastDist)}` : ''}</dd>
        <dt>${e.indexName ? 'Index-Anpassung' : 'Neugewichtung'}</dt><dd>${e.nextReviewIn <= 0 ? 'täglich' : tdIn(e.nextReviewIn)}</dd>
        ${c.lastAuction?.price ? `<dt>Letzte Auktion</dt><dd>${eur(c.lastAuction.price)} · ${int(c.lastAuction.volume)} St.</dd>` : ''}
      </dl>
      <h3 class="h4">Seit Auflage (${dayLbl(since.day ?? 1)})</h3>
      <div class="kpis">
        <div><small>ETF inkl. Ausschüttungen</small><b class="${dirCls(since.etf)}">${pct((since.etf ?? 0) * 100, 2)}</b></div>
        ${Number.isFinite(since.basket) ? `<div><small>ETF ohne Dividenden</small><b class="${dirCls(since.basket)}">${pct(since.basket * 100, 2)}</b></div>` : ''}
        ${since.index !== null && since.index !== undefined ? `<div><small>${esc(e.indexName)} (Kursindex)</small><b class="${dirCls(since.index)}">${pct(since.index * 100, 2)}</b></div>` : ''}
      </div>
      ${Number.isFinite(since.distSum) ? `<p class="small muted">Inkl. Ausschüttungen: Inventarwert plus ${eur(since.distSum)} je Anteil, die seit Auflage ausgezahlt wurden. Ohne Dividenden: nur der Aktienkorb – vergleichbar mit dem Kursindex, der Abstand sind die laufenden Kosten.</p>` : ''}
      ${dists.length ? `<p class="small">Ausschüttungen: ${dists.map((d) => `${dayLbl(d.day)}: ${eur(d.amount)}`).join(' · ')}</p>` : ''}
    </div>
    <div>${sectors}
      <h3 class="h4">So funktioniert der ETF</h3>
      <ul class="plain small">
        <li>Ein Anteil enthält einen kleinen Korb aller Aktien unten – du kaufst mit einer Order den ganzen ${e.indexName ? 'Index' : 'Branchenkorb'}.</li>
        <li>Der Inventarwert (NAV) ist der Wert dieses Korbs. Market Maker halten den Börsenkurs nah am NAV – große Abweichungen kaufen oder verkaufen sie weg.</li>
        <li>Dividenden der Aktien sammelt der Fonds und schüttet sie vierteljährlich aus. Am Ex-Tag sinkt der Kurs um die Ausschüttung.</li>
        <li>Die laufenden Kosten (TER) werden täglich vom Fondsvermögen abgezogen – deshalb liegt der ETF auf Dauer knapp unter dem Index.</li>
        <li>Steuer: Gewinne und Ausschüttungen sind zu 30 % steuerfrei (Teilfreistellung für Aktienfonds).</li>
      </ul>
    </div>
  </div>
  <h3 class="h4">Bestandteile (${int(e.members.length)})</h3>
  <div class="scroll-x"><table class="etf-tbl"><thead><tr><th>Wert</th><th class="etf-name">Name</th><th class="num">Gewicht</th><th class="num">Heute</th></tr></thead><tbody>${members}</tbody></table></div>`;
}

/** Detailansicht für Anleihen, Rohstoffe und Devisen */
function instrumentHtml(c) {
  const i = c.info ?? {};
  const t = ticker(c.symbol);
  const unit = unitOf(t ?? c);
  const head = `<p>${esc(c.desc)}</p>`;
  const auction = c.lastAuction?.price ? `<dt>Letzte Auktion</dt><dd>${eur(c.lastAuction.price)} · ${int(c.lastAuction.volume)} St.</dd>` : '';
  if (c.kind === 'bond') {
    const cv = c.curve ?? {};
    const b = c.budget ?? {};
    return `${head}
    <div class="grid2">
      <div>
        <h3 class="h4">Anleihe</h3>
        <dl class="kv">
          <dt>Restlaufzeit</dt><dd>${maturityHtml(i)}</dd>
          <dt>${gl('Kupon')}</dt><dd>${num(i.coupon, 2)} % p. a., vierteljährlich</dd>
          <dt>${gl('Rendite')}</dt><dd><b>${num(i.yield, 2)} %</b>${Number.isFinite(i.current) ? ' <small class="muted">(Marktzins)</small>' : ''}</dd>
          ${Number.isFinite(i.current) ? `<dt>${gl('Laufende Rendite')}</dt><dd><b>${num(i.current, 2)} %</b> <small class="muted">(das bringt sie bei gleichen Zinsen)</small></dd>` : ''}
          <dt>${gl('Duration')}</dt><dd>${num(i.duration, 2)} Jahre <small class="muted">(Rendite +1 Pp. ≈ Kurs −${num(i.duration, 1)} %)</small></dd>
          <dt>Stückzinsen</dt><dd>${num(i.accrued, 3)} €</dd>
          <dt>Kurs ohne Stückzinsen</dt><dd>${num(i.cleanPrice, 2)} € <small class="muted">(„clean“)</small></dd>
          <dt>Kurs mit Stückzinsen</dt><dd>${num(c.last, 2)} € ${esc(unit)}</dd>
          <dt>Nächster Kupon</dt><dd>${i.nextCouponIn <= 0 ? 'heute' : tdIn(i.nextCouponIn)} · ${num(i.coupon / 4, 3)} € je 100 €</dd>
          <dt>Volatilität p. a.</dt><dd>${frac(volOf(c), 1)}</dd>
          ${auction}
        </dl>
      </div>
      <div>
        <h3 class="h4">${gl('Zinskurve')}</h3>
        <div class="chart-wrap mini"><canvas id="instCurve" role="img" aria-label="Zinskurve: 2 Jahre ${num(cv.y2, 2)} Prozent, 10 Jahre ${num(cv.y10, 2)} Prozent"></canvas></div>
        <p class="small">2 J. <b>${num(cv.y2, 2)} %</b> · 10 J. <b>${num(cv.y10, 2)} %</b> · Abstand <b>${num((cv.spread ?? 0) * 100, 0)} Bp.</b>
          ${cv.inverted ? '<span class="badge-s halt">invertiert</span>' : '<span class="badge-s div">normal</span>'}</p>
        <p class="muted small">${cv.inverted ? 'Kurze Laufzeiten rentieren höher als lange – klassisches Rezessionssignal.' : 'Lange Laufzeiten rentieren höher als kurze.'} Leitzins ${num(c.rate, 2)} % · langfristiges Niveau ${num(cv.longNeutral, 2)} %.</p>
      </div>
    </div>
    ${c.fixedBond ? fixedBondHtml(c) : ''}${c.credit ? corpBondHtml(c) : `<h3 class="h4">Staatshaushalt Wiborien</h3>
    <div class="kpis">
      <div><small>Schulden</small><b>${num(b.debt, 1)} %</b><small>des BIP</small></div>
      <div><small>Defizit</small><b>${num(b.deficit, 1)} %</b><small>des BIP</small></div>
      <div><small>${gl('Rating')}</small><b>${esc(b.rating ?? '–')}</b></div>
      <div><small>${gl('Risikoaufschlag')}</small><b>${num(b.riskPremium, 2)} Pp.</b></div>
    </div>
    <p class="muted small">Hohe Schulden und Defizite treiben den Risikoaufschlag – er wächst mit der Laufzeit und drückt besonders lange Anleihen. <button type="button" class="linkish" data-act="polTab" data-tab="haushalt">Haushalt &amp; Politik ansehen</button></p>`}`;
  }
  const fx = c.kind === 'fx';
  const diff = Number.isFinite(c.foreignRate) ? c.foreignRate - c.rate : null;
  return `${head}
  <div class="grid2">
    <div>
      <h3 class="h4">Kennzahlen</h3>
      <dl class="kv">
        <dt>Kurs</dt><dd>${eur(t?.last ?? c.last)} ${esc(unit)}</dd>
        ${c.spot ? `<dt>Spotpreis jetzt</dt><dd>${eur(c.spot.spot)} <small class="muted">(Saison ${chg(c.spot.seasonPct)}, im Kurs eingepreist)</small></dd>` : ''}
        <dt>Startkurs</dt><dd>${eur(i.base)}</dd>
        <dt>Seit Spielstart</dt><dd>${chg(i.base ? ((t?.last ?? c.last) / i.base - 1) * 100 : i.changeFromStart)}</dd>
        <dt>Vortag</dt><dd>${eur(c.prevClose)}</dd>
        <dt>Volatilität p. a.</dt><dd>${frac(volOf(c), 0)} <small class="muted">(normal ${frac(c.baseVol, 0)})</small></dd>
        ${fx ? `<dt>Zins im Ausland (USA)</dt><dd>${num(c.foreignRate, 2)} %</dd><dt>Leitzins Wiborien</dt><dd>${num(c.rate, 2)} %</dd>
          <dt>Zinsdifferenz</dt><dd class="${dirCls(diff)}">${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${num(Math.abs(diff), 2)} Pp. <small class="muted">${diff > 0 ? '(spricht für den Dollar)' : '(spricht für den Euro)'}</small></dd>` : ''}
        ${auction}
      </dl>
    </div>
    <div>
      <h3 class="h4">Was den Preis treibt</h3>
      <ul class="plain">${(DRIVERS[c.symbol] ?? ['Angebot und Nachfrage im Orderbuch', 'Konjunktur und Marktstimmung']).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
      ${fx ? '<p class="muted small">Steigt der Kurs, bekommst du für 100 $ mehr Euro – der Euro ist schwächer geworden.</p>' : ''}
    </div>
  </div>${c.gas ? gasHtml(c.gas) : ''}${c.wheat ? wheatHtml(c.wheat) : ''}${mktListHtml(c.mktDocs, { title: 'Rohstoff- und Energiebericht der Woche' })}`;
}

/** Herkunft des Füllstands für Tooltip und Kennzeichnung: Messwert, Angleichen oder Spielmodell (assets.gasInfo) */
export function gasSourceText(g) {
  const d = g?.measured?.date ? ` vom ${g.measured.date.slice(8, 10)}.${g.measured.date.slice(5, 7)}.` : '';
  if (g?.source === 'messwert') return `Messwert der echten Gasspeicher${d} – das Spiel rechnet mit ihm.`;
  if (g?.source === 'angleichung') return `Messwert der echten Gasspeicher${d}: Das Spielmodell gleicht sich im Handel schrittweise an, ohne Sprung im Gaspreis.`;
  return 'Spielmodell – derzeit kein aktueller Messwert der echten Gasspeicher. Kommt wieder einer, gleicht sich das Modell schrittweise an.';
}
/** Kurzes Etikett zur Herkunft (Spielmodell nur, wenn kein Messwert gilt) */
export const gasSourceTag = (g) => (g?.source === 'modell' || !g?.source ? 'Spielmodell' : g.source === 'angleichung' ? 'Messwert, wird angeglichen' : 'Messwert');

/** Erdgas: Heizsaison und Gasspeicher (auch in der Wirtschaftslage) – eine Zahl, Herkunft im Tooltip */
export function gasHtml(g, { link = false, id = 'gasChart' } = {}) {
  if (!g) return '';
  const p = (x) => num(x * 100, 0);
  const gap = g.storage - g.norm;
  const src = esc(gasSourceText(g));
  return `<h3 class="h4">${gl('Gasspeicher')} &amp; ${gl('Heizsaison')}${link ? ' <button type="button" class="linkish" data-act="sym" data-sym="GAS">GAS</button>' : ''}</h3>
    <div class="kpis">
      <div title="${src}"><small>Füllstand</small><b>${p(g.storage)}\u00a0%</b><small>${esc(gasSourceTag(g))} · üblich ${p(g.norm)}\u00a0%</small></div>
      <div><small>Abweichung</small><b class="${dirCls(gap)}">${gap > 0 ? '+' : gap < 0 ? '−' : '±'}${num(Math.abs(gap) * 100, 0)}\u00a0Pp.</b><small>${g.filling ? 'wird gefüllt' : 'wird geleert'}</small></div>
      <div><small>Monat</small><b>${esc(g.month)}</b><small>${g.heating ? 'Heizsaison' : 'Sommerhalbjahr'}</small></div>
      <div><small>Saison am Spotmarkt</small><b class="${dirCls(g.season)}">${chg(g.season * 100)}</b><small>eingepreist · Speicher ${chg(g.storagePremium * 100)}</small></div>
    </div>
    ${meter(g.storage, { label: 'Füllstand der Gasspeicher', cls: g.storage < g.norm - 0.08 ? 'hi' : g.storage < g.norm - 0.03 ? 'mid' : '' })}
    <div class="chart-wrap mini"><canvas id="${id}" role="img" aria-label="Füllstand der Gasspeicher ${p(g.storage)} Prozent, üblich ${p(g.norm)} Prozent"></canvas></div>
    <p class="muted small">Im Sommer werden die Speicher gefüllt, im Winter geleert. Fehlt vor oder im Winter Gas im Speicher, steigt der Preis; im Hochsommer spielt der Füllstand kaum eine Rolle.${g.duty ? ' Die <b>Speicherpflicht</b> gilt: Betreiber lagern mehr ein, Lücken schließen sich schneller.' : ''}${g.brake ? ' Die <b>Gaspreisbremse</b> gilt: Haushalte und Inflation spüren nur die Hälfte teurer Gaspreise.' : ''}</p>`;
}
/** Verlauf des Füllstands zeichnen (nach dem Einfügen von gasHtml) */
export function paintGas(g, id = 'gasChart') {
  const el = document.getElementById(id);
  if (!el || !g) return;
  const h = g.history ?? [];
  paint(el, lineChart([
    { name: 'Füllstand', points: h.map((x) => ({ x: x.day, y: x.fill * 100 })) },
    { name: 'üblich', points: h.map((x) => ({ x: x.day, y: x.norm * 100 })) },
  ], { legend: true, yMin: 0, yMax: 100, yFmt: (v) => `${num(v, 0)} %`, xFmt: dayAxis, empty: 'Noch kein Verlauf', hoverFmt: (pt) => `${dayHover(pt.x)}: ${num(pt.y, 0)} %` }));
}

function lendingHtml(c) {
  const l = c.lending;
  const fp = c.flowPrev;
  let flow = `<p class="muted">${flowEmptyText(c.day)}</p>`;
  if (fp) {
    const rows = [...Object.values(fp.bots), { name: 'Spieler', desc: 'Alle menschlichen Spieler zusammen', ...fp.players }];
    flow = rows.map((r) => `<div class="flow-row"><span title="${esc(r.desc ?? '')}">${esc(r.name)}</span>${meter(r.pct, { label: `${r.name} Anteil am Umsatz` })}<span class="num">${frac(r.pct, 0)}</span></div>`).join('');
  }
  return `<div class="grid2">
    <div>
      <h3 class="h4">Wertpapierleihe (für ${gl('Leerverkauf', 'Leerverkäufe')})</h3>
      <dl class="kv">
        <dt>Leihpool</dt><dd>${int(l.pool)} St.</dd>
        <dt>Verliehen</dt><dd>${int(l.used)} St.</dd>
        <dt>Auslastung</dt><dd class="lend-util"><span>${frac(l.util, 0)}</span>${meter(l.util, { label: 'Auslastung des Leihpools', cls: l.util > 0.9 ? 'hi' : l.util > 0.6 ? 'mid' : '' })}</dd>
        <dt>Leihgebühr p. a.</dt><dd>${frac(l.rate, 2)}</dd>
        <dt>Status</dt><dd>${l.hardToBorrow ? `<span class="badge-s short">${gl('HTB', 'Hard to borrow')}</span>` : 'leihbar'}${l.recalled ? ` · Rückruf ${frac(l.recalled, 0)} des Pools` : ''}</dd>
        <dt>Short-Position der Spieler</dt><dd>${int(c.shortInterest)} St.</dd>
      </dl>
    </div>
    <div>
      <h3 class="h4">${gl('Orderfluss')} Vortag${fp ? ` (${dayLbl(fp.day, { wd: true })})` : ''}</h3>
      <p class="muted small">Anteile am Umsatz des Vortags – absichtlich kein Echtzeitsignal.</p>
      ${flow}
    </div>
  </div>`;
}

function holdersHtml(c) {
  const head = c.structure ? structureHtml(c) + '<h3 class="h4">Spieler mit Aktien</h3>' : '';
  if (!c.holders?.length) return `${head}${emptyArt('users', `Kein Spieler hält ${c.kind && c.kind !== 'stock' ? 'dieses Wertpapier' : 'diese Aktie'}.`, { size: 'sm' })}`;
  return `${head}<table><thead><tr><th>Spieler</th><th class="num">Stück</th><th class="num">Anteil</th></tr></thead><tbody>
    ${c.holders.map((h) => `<tr><td>${player(h.name)}</td><td class="num">${int(h.qty)}</td><td class="num">${Number.isFinite(h.pct) ? tinyPct(h.pct) : '–'}</td></tr>`).join('')}</tbody></table>`;
}

/** Sehr kleine Anteile nicht als 0,0000 % zeigen: bis zur ersten signifikanten Stelle, unter 0,000001 % als „< 0,000001 %“ */
function tinyPct(x) {
  if (!(x > 0)) return `${num(0, 2)} %`;
  if (x >= 0.01) return `${num(x, 4)} %`;
  if (x < 1e-6) return '< 0,000001 %';
  return `${num(x, Math.min(6, Math.ceil(-Math.log10(x)) + 1))} %`;
}
/** Aktionärsstruktur: Großaktionäre ab 3 % (Stimmrechtsmitteilungen), Streubesitz, eigener Anteil mit nächster Schwelle */
function structureHtml(c) {
  const st = c.structure, me = c.stake;
  const pc = (x) => (x > 0 && x < 0.01 ? tinyPct(x) : `${num(x, x < 10 ? 2 : 1)} %`);
  const rows = st.major.map((m) => `<tr><td>${player(m.name)}${m.rival ? ' <span class="badge-s">Rivale</span>' : ''}${m.fundPct > 0 ? ` <small class="muted">(davon ${pc(m.fundPct)} Clan-Fonds)</small>` : ''}</td>
    <td class="num">${pc(m.pct)}</td><td class="num">${m.level >= st.offerAt ? `<b>${int(m.level)} %</b>` : `${int(m.level)} %`}</td></tr>`).join('');
  const own = me && me.enabled ? `<p class="small">Dein Anteil: <b>${pc(me.pct)}</b> (${int(me.qty)} St. von ${compact(me.shares)}).
      ${me.next ? `Nächste ${gl('Meldeschwelle')} ${int(me.next)} % ab ${int(me.nextQty)} weiteren Aktien.` : ''}
      ${me.mandatoryOn && me.offerQty > 0 ? `${gl('Pflichtangebot')} ab ${int(st.offerAt)} % (noch ${int(me.offerQty)} St.).` : ''}
      ${me.offer ? '<b>Dein Pflichtangebot läuft.</b>' : ''}</p>${squeezeHtml(c, me.squeeze)}` : '';
  return `<div class="corp-box holders-box">
    <h3 class="h4">Aktionärsstruktur <button type="button" class="help-q" data-help="aktionaere" aria-label="Hilfe: Aktionärsstruktur" title="Hilfe: Aktionärsstruktur">?</button></h3>
    ${st.control ? `<p class="small">Beherrscht von <b>${esc(st.control.name)}</b> (Übernahme).</p>` : ''}
    ${st.major.length ? `<table class="holders-tbl"><thead><tr><th>Großaktionär (ab 3 %)</th><th class="num">Anteil</th><th class="num">Schwelle</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="small muted">Kein Spieler oder Rivale hält 3 % oder mehr – es gibt keine meldepflichtigen Großaktionäre.</p>'}
    <div class="flow-row"><span>${gl('Streubesitz')}</span>${meter(st.freeFloat / 100, { label: 'Streubesitz' })}<span class="num">${pc(st.freeFloat)}</span></div>
    <div class="flow-row"><span>Alle Spieler zusammen</span>${meter(st.playersPct / 100, { label: 'Anteil aller Spieler' })}<span class="num">${st.playersPct > 0 && st.playersPct < 0.01 ? '&lt; 0,01 %' : pc(st.playersPct)}</span></div>
    ${own}
    <p class="muted small">Wer ${st.thresholds.slice(0, -1).join(', ')} oder ${st.thresholds.at(-1)} % der ${compact(st.shares)} Aktien über- oder unterschreitet, wird öffentlich mit Namen gemeldet (Stimmrechtsmitteilung). Ab ${int(st.offerAt)} % muss allen übrigen Aktionären ein Pflichtangebot gemacht werden. Auf der Hauptversammlung zählt jede Aktie eine Stimme.</p>
  </div>`;
}

/** Squeeze-out als Hauptaktionär (holdings.js): Konditionen, Hinderungsgrund oder Knopf */
function squeezeHtml(c, q) {
  if (!q) return '';
  const pc = (x) => `${num(x, x < 10 ? 2 : 1)} %`;
  return `<div class="sq-box${q.ok ? ' sq-ready' : ''}" role="group" aria-label="Squeeze-out">
    <div class="sq-head">${art('briefcase', { cls: 'sq-art', label: '' })}<div><h4 class="h5">${gl('Squeeze-out')}</h4>
      <p class="small">Du hältst <b>${pc(q.pct)}</b> im Hauptdepot (nötig: ${pc(q.needPct)}). Die übrigen Aktionäre würden mit <b>${eur(q.price)}</b> je Aktie abgefunden, danach geht ${esc(c.name)} von der Börse.</p></div></div>
    ${q.ok ? `<button type="button" class="btn sell small" data-act="squeeze" data-sym="${esc(c.symbol)}">Squeeze-out verlangen …</button>`
      : `<p class="small muted sq-why">${icon('hourglass', { size: 14 })} ${esc(q.why)}</p>`}
  </div>`;
}

/** Nachrichtenliste (auch für andere Ansichten) */
// Regionen echter Meldungen wie im Spiel benannt (keine echten Länder): Wiborien, Nachbarländer, Übersee, Fernost, Weltmarkt
const REGION_NAMES = { inland: 'Inland', europa: 'Nachbarländer', usa: 'Übersee', asien: 'Fernost', welt: 'Weltmarkt' };
const TOPIC_NAMES = { oil: 'Öl', gas: 'Gas', rates: 'Zinsen', inflation: 'Inflation', usd: 'Dollar', gold: 'Gold', risk: 'Krisenrisiko', tariffs: 'Zölle', labor: 'Arbeitsmarkt', growth: 'Konjunktur', supply: 'Lieferketten' };
/** Kurzbegründungen der Auswertung („„rekordumsatz“ +“) in verständliche Sätze übersetzen */
function reasonText(r) {
  const m = /^„(.+)“ ([+−-])( \(verneint\))?$/.exec(String(r));
  if (m) return `Signalwort „${m[1]}“ wirkt ${m[2] === '+' ? 'positiv' : 'negativ'}${m[3] ? ' (verneint)' : ''}`;
  return String(r).replace(/ ↑/, ' steigt').replace(/ ↓/, ' sinkt').replace(' · verneint', ' (verneint)');
}
function newsAnalysisHtml(n) {
  const a = n.analysis;
  if (!a) return '';
  const topics = Object.entries(a.topics ?? {}).filter(([, v]) => Math.abs(v) >= 0.1);
  // Region der Meldung (newsanalysis.js toHome): Konjunktur und Arbeitsmarkt des Auslands sind nicht die heimischen
  const region = REGION_NAMES[a.region] && a.regionBy !== 'standard' ? a.region : null;
  const abroad = region === 'usa' || region === 'asien' || region === 'welt';
  const topicName = (k) => (abroad && k === 'growth' ? 'Weltkonjunktur' : abroad && k === 'labor' ? 'Arbeitsmarkt Ausland' : TOPIC_NAMES[k]);
  const chips = topics.map(([k, v]) => {
    // für die Börse gut oder schlecht? (Farbe) – die Pfeilrichtung zeigt das Thema selbst
    const good = { labor: 1, growth: 1 }[k] ? v > 0 : { usd: 1, gold: 1 }[k] ? null : v < 0;
    return `<span class="ntopic ${good === null ? '' : good ? 'up' : 'down'}" title="${esc(topicName(k))} ${v > 0 ? 'steigt' : 'sinkt'} (Stärke ${Math.round(Math.abs(v) * 100)} %)"><span aria-hidden="true">${v > 0 ? '▲' : '▼'}</span> ${esc(topicName(k))}</span>`;
  }).join('');
  const weak = region && region !== 'inland' && Number.isFinite(a.home) && a.home < 1;
  // Auslandsmeldung (auch als Folgemeldung): der Hinweis zur Übertragung auf Wiborien steht immer dabei
  const foreign = !!region && region !== 'inland';
  const foreignNote = !foreign ? '' : weak
    ? `Wirkung auf Wiborien abgeschwächt (Auslandsmeldung, ${esc(REGION_NAMES[region])}): wirkt etwa zu ${Math.round(a.home * 100)} %; Weltmarktpreise wie Öl und Dollar wirken voll.`
    : `Wirkung auf Wiborien abgeschwächt (Auslandsmeldung, ${esc(REGION_NAMES[region])}): Binnenthemen des Auslands wirken nur zum Teil; Weltmarktpreise wie Öl, Gas und Dollar wirken hier voll.`;
  const followNote = !a.followUp ? '' : a.reframed
    ? `Folgemeldung mit anderer Einordnung: dieselbe Geschichte wurde schon anders bewertet${a.sources > 1 ? ` (bisher ${a.sources} Quellen)` : ''} – diese Meldung wirkt nur schwach und bewegt höchstens die schon bewegten Werte.`
    : `Folgemeldung: dieselbe Geschichte wurde schon gemeldet${a.sources > 1 ? ` (bisher ${a.sources} Quellen)` : ''}, deshalb wirkt sie schwächer${a.aligned ? ' und in der Richtung der ersten Meldung' : ''}; sie bewegt höchstens die schon bewegten Werte.`;
  const reg = region ? `<span class="chip" title="Region der Meldung${weak ? ` – Wirkung auf Wiborien abgeschwächt (etwa ${Math.round(a.home * 100)} %)` : ''}">${esc(REGION_NAMES[region])}</span>` : '';
  const by = a.by === 'llm' ? '<span class="chip" title="Bewertet von einem Sprachmodell">KI-Analyse</span>' : '';
  const follow = a.followUp ? `<span class="chip" title="Dieselbe Geschichte wurde schon gemeldet – wirkt deutlich schwächer">${a.reframed ? 'Folgemeldung mit anderer Einordnung' : 'Folgemeldung'}</span>` : '';
  const why = (a.reasons ?? []).map(reasonText);
  const s = n.sentiment ?? 0;
  const secs = (n.sectors ?? []).map((k) => S.info?.sectors?.[k]?.name ?? k);
  if (!why.length && (Math.abs(s) >= 0.2 || n.affected?.length)) {
    why.push(`${n.real === false ? 'Meldung aus der Spielwelt' : 'Meldung'} mit ${Math.abs(s) >= 0.2 ? `${s > 0 ? 'positiver' : 'negativer'} Stimmung` : 'neutraler Stimmung'}${secs.length ? ` für ${secs.join(', ')}` : ''}.`);
  }
  const reasons = why.length || foreignNote || followNote
    ? `<details class="nwhy"><summary>Warum?</summary>${why.length ? `<ul>${why.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}${foreignNote ? `<p class="muted small">${foreignNote}</p>` : ''}${n.affected?.length ? `<p class="muted small">Bewegt: ${n.affected.slice(0, 12).map((x) => `<button type="button" class="linkish" data-act="sym" data-sym="${esc(x)}">${esc(x)}</button>`).join(', ')}${n.affected.length > 12 ? ' …' : ''}</p>` : ''}${followNote ? `<p class="muted small">${followNote}</p>` : ''}${a.damp && a.damp.min < 0.8 ? `<p class="muted small">Das Thema ist in den letzten Stunden schon stark eingepreist – diese Meldung wirkt nur zu ${Math.round(a.damp.min * 100)} %.</p>` : ''}</details>` : '';
  if (!chips && !by && !follow && !reasons) return '';
  return `<div class="nana">${reg}${chips}${by}${follow}${reasons}</div>`;
}

/** Meldungsliste; o.art = mit Vorschaubild je Meldung (antippen öffnet den Lesemodus, newsread.js), o.pics = fertige Bildpläne (Map id → Plan) */
export function newsList(list, empty = 'Keine Meldungen.', o = {}) {
  if (!list?.length) return `<p class="muted">${esc(empty)}</p>`;
  const pics = o.pics ?? (o.art ? newsPlans(list) : null);
  return `<ul class="news${pics ? ' n-pics' : ''}">${list.map((n) => {
    const url = safeUrl(n.url);
    const s = n.sentiment ?? 0;
    const title = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : esc(n.title);
    const strong = Math.abs(s) >= 0.6 && (n.analysis?.strength ?? 0) >= 0.7 && !n.analysis?.followUp;
    const ck = newsCat(n), cat = NEWS_CATS[ck];
    // Stimmung als farbiger Streifen links (Deckkraft nach Stärke), Rubrik als Symbol bzw. Firmenlogo
    const mood = s > 0 ? 'ns-up' : s < 0 ? 'ns-down' : 'ns-flat';
    const badge = n.symbol ? logo(n.symbol, { size: 30, cls: 'n-logo' }) : `<span class="n-cat nc-${ck}" aria-hidden="true">${icon(cat.icon, { size: 18 })}</span>`;
    const aff = [...new Set(n.affected ?? [])].filter((x) => x !== n.symbol);
    const affHtml = aff.length ? `<div class="n-aff" aria-label="Betroffene Werte">${aff.slice(0, 6).map((x) => `<button type="button" class="n-affb" data-act="sym" data-sym="${esc(x)}" title="${esc(x)} öffnen">${logo(x, { size: 16 })}${esc(x)}</button>`).join('')}${aff.length > 6 ? `<span class="muted small">+${int(aff.length - 6)}</span>` : ''}</div>` : '';
    const pic = pics?.get(String(n.id ?? n.title));
    const thumb = pic ? `<button type="button" class="ill-thumb" data-act="newsRead" data-id="${esc(n.id ?? '')}" aria-label="Meldung lesen: ${esc(n.title)}">${illHtml(pic)}</button>` : '';
    return `<li class="n-it ${mood}${strong ? ' nstrong' : ''}${thumb ? ' n-art' : ''}" style="--ns:${Math.min(1, 0.45 + Math.abs(s) * 0.55).toFixed(2)}">${badge}${thumb}<div class="meta"><span class="n-catl nc-${ck}" title="${n.real === true ? 'Weltgeschehen, auf Wiborien übertragen' : 'Meldung aus der Spielwelt'}">${icon(cat.icon, { size: 13 })}${esc(cat.label)}</span><span>${esc(n.source ?? '')}</span><span>${ago(n.ts)}</span>${strong ? `<span class="chip gold-t n-eil">${icon('bolt', { size: 12 })}Eilmeldung</span>` : ''}${Math.abs(s) >= 0.2 ? `<span class="${dirCls(s)}">${arrow(s)} Stimmung ${s > 0 ? 'positiv' : 'negativ'}</span>` : `<span class="sr">Stimmung neutral</span>`}</div><div class="n-title">${title}</div>${newsTextHtml(n)}${affHtml}${newsAnalysisHtml(n)}</li>`;
  }).join('')}</ul>`;
}

// ================================================================ Orderbuch & Umsätze
function renderBook() {
  const t = ticker();
  const d = S.book?.depth;
  if (!d) { patch($('#book'), skelHtml('table', { n: 8, label: 'Orderbuch wird geladen …' })); patch($('#tape'), ''); return; }
  const lv = narrow() ? 5 : 8;   // Handy: fünf Stufen je Seite, damit Ticket und Details nicht weit nach unten rutschen
  const asks = (d.asks ?? []).slice(0, lv).reverse();
  const bids = (d.bids ?? []).slice(0, lv);
  const max = Math.max(1, ...asks.map((x) => x.qty), ...bids.map((x) => x.qty));
  const row = (l, s) => `<tr class="${s}"><td class="num"><button type="button" class="px-btn" data-act="bookPx" data-px="${l.price}" aria-label="Limit ${kurs(l.price)} übernehmen">${kurs(l.price)}</button></td><td class="num">${int(l.qty)}</td><td class="num muted">${int(l.count)}</td><td class="barcell"><i style="width:${(l.qty / max) * 100}%"></i></td></tr>`;
  const bb = bids[0]?.price, ba = d.asks?.[0]?.price;
  const ind = S.book?.indicative ?? t?.indicative;
  const st = S.book?.status ?? t?.status;
  const sprTxt = (b, a) => `Spread ${num(a - b, tickDec(b))} (${num(((a - b) / ((a + b) / 2)) * 100, 2)} %)`;
  // Börse zu: das Buch sammelt nur Orders für die Eröffnungsauktion. Im Abend-/Wochenendhandel stellt der Market Maker
  // die handelbaren Kurse (t.eve) – die stehen dann oben, klar gekennzeichnet, mit Spread und Höchststückzahl.
  const closed = st === 'closed' && !t?.allDay;
  const eve = closed ? t?.eve : null;
  const venueName = eve?.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel';
  const empty = !asks.length && !bids.length;
  const mid = ind && st !== 'continuous'
    ? `<tr class="mid"><td colspan="4">Auktion · indikativ <b class="num">${kurs(ind.price)}</b> · ${int(ind.volume)} St.${ind.surplus ? ` · Überhang ${int(ind.surplus)}` : ''}</td></tr>`
    : `<tr class="mid"><td colspan="4">${closed ? 'Eröffnungsauktion · noch kein indikativer Kurs' : bb && ba ? `Spread ${num(ba - bb, tickDec(bb))} (${num(((ba - bb) / ((ba + bb) / 2)) * 100, 2)} %)` : 'kein Spread'}</td></tr>`;
  const mmRow = (px, side, what) => `<tr class="${side}"><td class="num"><button type="button" class="px-btn" data-act="bookPx" data-px="${px}" aria-label="Limit ${kurs(px)} übernehmen">${kurs(px)}</button></td><td class="num" title="höchstens ${int(eve.maxQty)} Stück je Order">bis ${int(eve.maxQty)}</td><td class="muted small" colspan="2">${what}</td></tr>`;
  const mm = eve ? `<table class="book mm-book" aria-label="Market Maker (${venueName})"><tbody>
    <tr class="mm-h"><td colspan="4"><b>Market Maker (${venueName})</b> <span class="muted">· sofort handelbar, außerbörslich</span></td></tr>
    ${mmRow(eve.ask, 'ask', 'Brief – er verkauft')}<tr class="mid"><td colspan="4">${sprTxt(eve.bid, eve.ask)} · bis ${int(eve.maxQty)} St. je Order</td></tr>${mmRow(eve.bid, 'bid', 'Geld – er kauft')}</tbody></table>` : '';
  const none = (side) => `<tr class="${side}"><td colspan="4" class="muted">${closed ? `noch keine ${side === 'ask' ? 'Verkaufsorders' : 'Kauforders'} vorgemerkt` : `keine ${side === 'ask' ? 'Verkaufsorders' : 'Kauforders'}`}</td></tr>`;
  const note = closed && empty && !ind;
  const body = note
    ? `<tr class="mid closed-note"><td colspan="4">Börse geschlossen – Orders werden für die Eröffnungsauktion gesammelt${eve ? '. Bisher ist keine vorgemerkt.' : ''}</td></tr>`
    : `${asks.map((l) => row(l, 'ask')).join('') || none('ask')}${mid}${bids.map((l) => row(l, 'bid')).join('') || none('bid')}`;
  const auctHead = closed && !note ? '<p class="muted small book-sub">Für die Eröffnungsauktion vorgemerkt</p>' : '';
  patch($('#book'), `${mm}${auctHead}<table class="book" aria-label="${closed ? 'Orderbuch – für die Eröffnungsauktion gesammelt' : 'Orderbuch'}">${note ? '' : '<thead><tr><th class="num">Preis</th><th class="num">Stück</th><th class="num">Ord.</th><th><span class="sr">Tiefe</span></th></tr></thead>'}<tbody>
    ${body}</tbody></table>`);
  keepHeight($('#book'), `${t?.symbol}|${innerWidth}`);
  setText($('#spread'), closed ? 'Börse geschlossen' : bb && ba ? `Geld ${kurs(bb)} · Brief ${kurs(ba)}` : '');
  renderSkew(d, t?.symbol, { closed });   // Orderbuch-Schieflage über dem Buch (bookskew.js)
  // eigene Abschlüsse: das öffentliche Band verrät nicht, ob Spieler beteiligt waren – erkannt an den eigenen Ausführungen
  if (loggedIn() && t?.symbol && myTr.sym !== t.symbol && myTr.tapeTry !== t.symbol) { myTr.tapeTry = t.symbol; loadMyTrades(t.symbol); }
  const own = myTr.sym === t?.symbol ? new Set(myTr.list.map((x) => `${x.ts}|${x.price}|${x.qty}`)) : null;
  const tape = (S.book.tape ?? []).slice(0, narrow() ? 10 : 25).map((x) => { const me = !!own?.has(`${x.ts}|${x.price}|${x.qty}`); return `<tr class="${me ? 'me' : ''}"><td class="muted">${timeS(x.ts)}</td><td class="num ${x.side === 'buy' ? 'up' : 'down'}"><span aria-hidden="true">${x.side === 'buy' ? '▲' : '▼'}</span> ${kurs(x.price)}</td><td class="num">${int(x.qty)}</td><td>${x.auction ? '<span class="badge-s auction" title="Auktionsumsatz">A</span>' : ''}${me ? '<span class="badge-s battle" title="Eigener Abschluss">Ich</span>' : ''}</td></tr>`; }).join('');
  patch($('#tape'), tape || `<tr><td class="muted pad">${esc(tapeEmptyText(t?.volume))}</td></tr>`);
}

// ================================================================ Orderticket
function ticketHtml() {
  return `<form id="ticket" class="ticket" novalidate aria-label="Orderticket">
    <div class="card-h"><h2 class="h-inline">Order <span id="tSym"></span></h2><button type="button" class="help-q" data-help="order" aria-label="Hilfe: Orderticket" title="Hilfe: Orderticket">?</button>
      <label class="switch" title="Blendet fortgeschrittene Orderarten aus"><input type="checkbox" id="simpleToggle"><span>Einsteiger-Modus</span></label></div>
    <div class="body">
      <div id="accBand"></div>
      <div class="seg acc-seg" id="accSeg" role="group" aria-label="Konto wählen" hidden>
        ${['main', 'battle', 'fund'].map((k) => `<button type="button" class="${accCls(k)}" data-acc="${k}" aria-pressed="${k === 'main'}">${icon(ACC_KINDS[k].icon, { size: 15 })}${esc(accShort(k))}</button>`).join('')}</div>
      <div class="seg side" role="group" aria-label="Richtung">
        <button type="button" data-side="buy" aria-pressed="true">Kaufen</button><button type="button" data-side="sell" aria-pressed="false">Verkaufen</button></div>
      <div class="seg venue" id="venueSeg" role="group" aria-label="Handelsplatz" hidden>
        <button type="button" data-venue="evening" aria-pressed="true">Abendhandel – sofort</button><button type="button" data-venue="auction" aria-pressed="false">Für Eröffnung vormerken</button></div>
      <p class="small eve-info" id="eveInfo" hidden></p>
      <p class="small ticket-why" id="oWhy" hidden></p>
      <div class="row2">
        <div class="field"><label for="oType">Ordertyp</label><select id="oType"></select></div>
        <div class="field"><label for="oQty">Stück</label><input id="oQty" type="number" inputmode="numeric" min="1" step="1" value="10"></div>
      </div>
      <div class="row2">
        <div class="field" id="fPrice"><label for="oPrice">${gl('Limit')} (€)</label><input id="oPrice" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" step="any" min="0.001"></div>
        <div class="field" id="fTrigger" hidden><label for="oTrigger">Auslösekurs (€)</label><input id="oTrigger" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" step="any" min="0.001"></div>
        <div class="field" id="fTrail" hidden><label for="oTrail">Abstand (%)</label><input id="oTrail" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" step="0.5" min="0.5" max="30" value="5"></div>
      </div>
      <div class="trig-tools" id="trigTools" role="group" aria-label="Auslöser in Prozent zum Kurs" hidden>
        <label for="oTrigPct" id="oTrigPctLbl">Abstand zum Kurs</label>
        <span class="trig-pct"><input id="oTrigPct" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" aria-describedby="oTrigPctHint"><span aria-hidden="true">%</span></span>
        <span class="trig-btns">${[2, 5, 10, 15, 20].map((n) => `<button type="button" class="btn ghost small" data-trigpct="${n}" aria-label="${n} Prozent">${n}&#8239;%</button>`).join('')}</span>
        <small class="muted" id="oTrigPctHint"></small>
      </div>
      <div class="lim-tools" id="limTools" role="group" aria-label="Limit schnell setzen">
        <button type="button" class="btn ghost small" data-lim="lo" title="Untere Grenze: 20 % unter dem Kurs">−20 %</button><button type="button" class="btn ghost small" data-lim="bid" title="Höchstes Kaufgebot im Orderbuch">Geld</button><button type="button" class="btn ghost small" data-lim="mid" title="Mitte zwischen Geld und Brief">Mitte</button><button type="button" class="btn ghost small" data-lim="ask" title="Niedrigstes Verkaufsangebot im Orderbuch">Brief</button><button type="button" class="btn ghost small" data-lim="hi" title="Obere Grenze: 20 % über dem Kurs">+20 %</button>
        <small class="muted lim-band" id="limBand"></small>
      </div>
      <div class="qty-quick" role="group" aria-label="Schnellauswahl Menge">
        <button type="button" class="btn ghost small" data-qf="0.1">10 %</button><button type="button" class="btn ghost small" data-qf="0.25">25 %</button><button type="button" class="btn ghost small" data-qf="0.5">50 %</button><button type="button" class="btn ghost small" data-qf="1">Max</button>
      </div>
      ${psHtml()}
      <details id="adv" class="adv"><summary>Erweitert: Gültigkeit, Iceberg, Bracket, OCO</summary>
        <div class="adv-grid">
          <div class="field adv-wide" id="fTif"><label for="oTif">${gl('TIF', 'Gültigkeit')}</label><select id="oTif">${Object.entries(TIF).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
          <div class="field" id="fDate" hidden><label for="oDate">Gültig bis</label><input id="oDate" type="date"></div>
          <div class="field" id="fPeak"><label for="oPeak">${gl('Iceberg')} <span class="muted">(sichtbar)</span></label><input id="oPeak" type="number" min="1" step="1" placeholder="aus – z. B. 100"></div>
        </div>
        <div id="fBracket">
          <label class="check"><input type="checkbox" id="oBracket"><span>${gl('Bracket')}: Stop &amp; Take-Profit anhängen</span></label>
          <div class="adv-grid" id="bracketF" hidden>
            <div class="field adv-wide"><label for="oBKind">Absicherung</label><select id="oBKind"><option value="stop">Stop-Loss</option><option value="trailing">Trailing-Stop</option></select></div>
            <div class="field"><label for="oBStop" id="oBStopLbl">Stop (€)</label><input id="oBStop" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" step="any" min="0"></div>
            <div class="field"><label for="oBTp">Take-Profit (€)</label><input id="oBTp" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" step="any" min="0"></div>
          </div>
        </div>
        <div id="fOco" hidden>
          <label class="check"><input type="checkbox" id="oOco"><span>${gl('OCO')}: Gegenstück anlegen</span></label>
          <div class="field" id="ocoF" hidden><label for="oOcoTrig" id="oOcoLbl">Take-Profit (€)</label><input id="oOcoTrig" type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" autocomplete="off" step="any" min="0"></div>
        </div>
      </details>
      <dl class="est">
        <div><dt>Kurswert ca.</dt><dd id="eNotional">–</dd></div>
        <div><dt>Gebühren ca. <span class="gl-i" tabindex="0" data-gl="Maker/Taker" aria-label="Erklärung Gebühren">ⓘ</span></dt><dd id="eFee">–</dd></div>
        <div class="tot"><dt id="eTotalLbl">Gesamt ca.</dt><dd id="eTotal">–</dd></div>
        <div><dt id="eAvailLbl">${gl('Kaufkraft')}</dt><dd id="eAvail">–</dd></div>
      </dl>
      <button type="submit" class="btn buy wide" id="oSubmit" aria-describedby="oSummary">Kaufen</button>
      <button type="button" class="btn ghost small wide" id="oPrep" hidden title="Order nur vorbereiten und später am Infomonitor mit doppeltem Tastendruck senden">Am Infomonitor freigeben …</button>
      <p class="sr" id="oSummary"></p>
      <!-- Hinweise stehen unter dem Knopf: ihre Länge ändert sich mit jedem Kurs, der Knopf soll nicht springen -->
      <div class="hint after-submit" id="oHint" aria-live="polite"></div>
      <p class="muted small" id="oLogin" hidden>Zum Handeln bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>
      <div class="my-orders" id="myOrders" aria-live="polite" hidden></div>
    </div></form>`;
}

const v = (id) => $(`#${id}`);
// Zahlenfelder im deutschen Format: Komma oder Punkt als Dezimaltrenner
const val = (id) => { const raw = String(v(id).value).trim().replace(/\s/g, '').replace(',', '.'); const x = Number(raw); return Number.isFinite(x) && raw !== '' ? x : null; };
const dec = (x) => tickInput(x);   // aufs Kursraster gerundet, deutsches Komma

function typeOptions() {
  const sel = v('oType');
  const cur = sel.value || 'limit';
  const html = Object.entries(ORDER_TYPES).filter(([, t]) => !S.simple || t.simple).map(([k, t]) => `<option value="${k}">${esc(t.label)}</option>`).join('');
  if (sel._html === html) return;   // unverändert: Auswahlliste nicht neu aufbauen (geöffnete Liste bliebe sonst hängen)
  sel.innerHTML = html; sel._html = html;
  sel.value = [...sel.options].some((o) => o.value === cur) ? cur : 'limit';
}

function setSide(s) {
  side = s;
  if (s === 'sell' && loggedIn() && position() <= 0) firstTime('short', 'Leerverkauf', 'Ohne Bestand verkaufst du leer: Du leihst dir die Aktien und verdienst, wenn der Kurs fällt – mit Leihzins, Sicherheiten und Rückrufrisiko.', { term: 'Leerverkauf' });
  for (const b of $$('#ticket [data-side]')) b.setAttribute('aria-pressed', String(b.dataset.side === s));
  $('#ticket .seg.side').dataset.on = s;
  syncTicketDefaults(false);
  updateTicket();
}

/** Sinnvolle Vorbelegung von Limit/Trigger beim Symbol- oder Seitenwechsel */
/** Erlaubte Limit-Spanne (Server lehnt mehr als 20 % Abweichung vom letzten Kurs ab), aufs Kursraster nach innen gerundet */
function limitBand(t) {
  if (!(t?.last > 0)) return null;
  let lo = ceilTick(t.last * 0.8), hi = floorTick(t.last * 1.2);
  if (lo / t.last - 1 < -0.2) lo = roundTick(lo + tickOf(lo));
  if (hi / t.last - 1 > 0.2) hi = roundTick(hi - tickOf(hi - 1e-9));
  return { lo, hi };
}

/** Limit per Knopf setzen: Geld, Mitte, Brief, Grenzen oder auf die nächste erlaubte Grenze */
function setLimit(kind) {
  const t = ticker(), band = limitBand(t);
  if (!t || !band) return;
  const clamp = (x) => Math.min(band.hi, Math.max(band.lo, x));
  const lim = val('oPrice');
  const px = { lo: band.lo, hi: band.hi, bid: t.bid, ask: t.ask, mid: t.bid > 0 && t.ask > 0 ? (t.bid + t.ask) / 2 : t.last,
    clamp: lim > 0 ? clamp(lim) : t.last, grid: lim > 0 ? roundTick(lim) : t.last }[kind];
  if (!(px > 0)) return;
  v('oPrice').value = dec(clamp(px));
  v('oPrice')._auto = false;
  updateTicket();
}

function syncTicketDefaults(force) {
  const t = ticker();
  if (!t || !v('oPrice')) return;
  const ref = t.status !== 'continuous' && t.indicative?.price ? t.indicative.price : side === 'buy' ? (t.ask ?? t.last) : (t.bid ?? t.last);
  // Limit folgt dem Markt, bis der Spieler es selbst ändert (sonst ist die Vorbelegung nach ein paar Minuten veraltet)
  const pe = v('oPrice');
  if (force || !pe.value || (pe._auto && document.activeElement !== pe)) { pe.value = dec(ref); pe._auto = true; }
  const type = v('oType').value;
  const below = (side === 'sell') === (type !== 'takeprofit');
  const te = v('oTrigger');
  if (force || !te.value || te._auto) {
    // Vorbelegung bzw. per Prozent gesetzter Auslöser folgt dem Kurs, bis der Spieler einen Betrag in € eintippt
    const pc = (te._pct ?? 5) / 100;
    te.value = dec(t.last * (below ? 1 - pc : 1 + pc));
    te._auto = true;
  }
  patch($('#tSym'), `${logo(t.symbol, { size: 22, name: t.name })}${esc(t.symbol)}`);
}

function position(sym = S.symbol) {
  const p = activePortfolio();
  return p?.positions?.find((x) => x.symbol === sym)?.qty ?? 0;
}

/** Schätzpreis je Stück für die Kostenschätzung */
let venue = 'evening';
/**
 * Order geht gerade an den Market Maker im Abend-/Wochenendhandel? Stopps und andere bedingte Orders gibt es dort
 * nicht – sie werden automatisch für die Eröffnung vorgemerkt (wachen ab dem nächsten Handelstag).
 */
const eveOn = (t = ticker()) => !!t?.eve && venue === 'evening' && !COND.has($('#oType')?.value);

function estPrice(type) {
  const t = ticker();
  if (!t) return null;
  if (eveOn(t) && type === 'market') return side === 'buy' ? t.eve.ask : t.eve.bid;
  // Limit beim Market Maker: ausgeführt wird zur Quote (nicht zum Limit) – erreicht das Limit sie nicht, gilt das Limit
  if (eveOn(t) && type === 'limit') return eveFill(t.eve, side, type, val('oPrice')).price ?? val('oPrice');
  const auction = t.status !== 'continuous';
  const mkt = auction ? (t.indicative?.price ?? t.last) : side === 'buy' ? (t.ask ?? t.last) : (t.bid ?? t.last);
  if (type === 'limit' || type === 'stoplimit') return val('oPrice');
  if (type === 'market') return mkt;
  if (type === 'trailing') { const tr = (val('oTrail') ?? 5) / 100; return t.last * (side === 'sell' ? 1 - tr : 1 + tr); }
  return val('oTrigger');
}

/** Auslöser in Prozent: Stop-Loss (Verkauf) liegt unter, Take-Profit über dem Kurs; beim Kauf umgekehrt */
function trigBelow(type) { return (side === 'sell') === (type !== 'takeprofit'); }
function syncTrigPct(type, t) {
  const box = v('trigTools');
  if (!box) return;
  box.hidden = !(type === 'stop' || type === 'stoplimit' || type === 'takeprofit') || !t?.last;
  if (box.hidden) return;
  const below = trigBelow(type);
  setText(v('oTrigPctLbl'), below ? 'Abstand unter dem Kurs' : 'Abstand über dem Kurs');
  const tr = val('oTrigger');
  const pc = tr > 0 ? (below ? 1 - tr / t.last : tr / t.last - 1) * 100 : null;
  const pe = v('oTrigPct');
  if (document.activeElement !== pe) pe.value = pc === null ? '' : String(Math.round(pc * 100) / 100).replace('.', ',');
  setText(v('oTrigPctHint'), pc !== null && pc <= 0 ? `Der Auslöser muss ${below ? 'unter' : 'über'} dem Kurs liegen.` : `Kurs ${kurs(t.last)} €`);
  for (const b of box.querySelectorAll('[data-trigpct]')) b.setAttribute('aria-pressed', String(pc !== null && Math.abs(pc - Number(b.dataset.trigpct)) < 0.005));
}
function setTrigPct(pc) {
  const t = ticker();
  if (!t?.last || !(pc > 0 && pc < 100)) return;
  const te = v('oTrigger');
  te._pct = pc; te._auto = true;
  te.value = dec(t.last * (trigBelow(v('oType').value) ? 1 - pc / 100 : 1 + pc / 100));
  updateTicket();
}

function updateTicket() {
  const form = v('ticket');
  if (!form) return;
  const t = ticker();
  const type = v('oType').value;
  const cond = COND.has(type);
  v('fPrice').hidden = !(type === 'limit' || type === 'stoplimit');
  v('fTrigger').hidden = !(type === 'stop' || type === 'stoplimit' || type === 'takeprofit');
  v('fTrail').hidden = type !== 'trailing';
  setText($('#fTrigger label'), type === 'takeprofit' ? 'Zielkurs (€)' : 'Auslösekurs (€)');
  syncTrigPct(type, t);
  v('adv').hidden = S.simple;
  v('fTif').hidden = cond;
  v('fDate').hidden = cond || v('oTif').value !== 'gtd';
  v('fPeak').hidden = type !== 'limit';
  v('fBracket').hidden = cond;
  v('bracketF').hidden = !v('oBracket').checked;
  setText(v('oBStopLbl'), v('oBKind').value === 'trailing' ? 'Abstand (%)' : 'Stop (€)');
  v('fOco').hidden = !(type === 'stop' || type === 'takeprofit');
  v('ocoF').hidden = !v('oOco').checked;
  setText(v('oOcoLbl'), type === 'takeprofit' ? 'Stop-Loss (€)' : 'Take-Profit (€)');
  v('simpleToggle').checked = S.simple;
  const qLbl = $('label[for="oQty"]');
  const qTxt = kindOf(t) === 'bond' ? 'Stück (à 100 € nominal)' : 'Stück';
  if (qLbl && qLbl.textContent !== qTxt) qLbl.textContent = qTxt;

  // Abend-/Wochenendhandel
  const eve = t?.eve ?? null;
  v('venueSeg').hidden = !eve;
  const condEve = !!eve && cond;   // Stopp & Co.: nur „Für Eröffnung vormerken“
  const eff = condEve ? 'auction' : venue;
  for (const b of $$('#venueSeg [data-venue]')) {
    b.setAttribute('aria-pressed', String(b.dataset.venue === eff));
    const off = condEve && b.dataset.venue === 'evening';
    if (b.disabled !== off) b.disabled = off;
    if (off) b.title = 'Stopps nimmt der Market Maker nicht an – sie werden für die Eröffnung vorgemerkt'; else b.removeAttribute('title');
  }
  { const eb = $('#venueSeg [data-venue="evening"]'); if (eb && t?.eve) setText(eb, `${t.eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} – sofort`); }
  v('eveInfo').hidden = !eveOn(t) && !condEve;
  if (eveOn(t)) patch(v('eveInfo'), `<b>${eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'}</b> mit dem Market Maker: er kauft zu <b class="num">${kurs(eve.bid)} €</b> und verkauft zu <b class="num">${kurs(eve.ask)} €</b> · höchstens ${int(eve.maxQty)} St. je Order. Ausführung sofort – oder gar nicht. Ein Limit wird nur ausgeführt, wenn es diesen Kurs erreicht; sonst „Für Eröffnung vormerken“.`);
  else if (condEve) patch(v('eveInfo'), `<b>Für Eröffnung vorgemerkt:</b> ${type === 'stop' ? 'Ein Stop-Loss' : 'Diese Order'} gilt ab sofort, löst aber erst aus, wenn ab der Eröffnung des nächsten Handelstags gehandelt wird. Der Market Maker im ${eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} nimmt keine Stopps an.`);

  // Konto: Band in der Kontofarbe, Umschalter. Gibt es das gewählte Konto nicht mehr (Battle beendet), wird NICHT still
  // aufs Hauptdepot gewechselt – das Ticket warnt und sperrt den Knopf, bis der Spieler selbst wechselt.
  const hasBattle = !!S.battlePortfolio, hasFund = !!S.fundPortfolio;
  const lost = accLost();
  const accK = S.account && ACC_KINDS[S.account] ? S.account : 'main';
  // Begründungshilfe: von der Entscheidungskarte oder bei der allerersten Order (geführter Einstieg)
  const first = loggedIn() && !!S.portfolio && !S.portfolio.trades && accK === 'main';
  const why = whyText || (first ? FIRST_WHY : '');
  v('oWhy').hidden = !why;
  if (why) patch(v('oWhy'), `${icon('cap', { size: 14 })} ${esc(why)}`);
  // erste Order bei geschlossener Börse: bis zur Ausführung gültig statt nur für einen Tag
  if (first && !firstTifSet && S.market && S.market.phase !== 'continuous' && v('oTif').value === 'day') { v('oTif').value = 'gtc'; firstTifSet = true; }
  v('accSeg').hidden = !hasBattle && !hasFund;
  for (const b of $$('#accSeg [data-acc]')) {
    b.hidden = (b.dataset.acc === 'battle' && !hasBattle) || (b.dataset.acc === 'fund' && !hasFund);
    b.setAttribute('aria-pressed', String(b.dataset.acc === accK && !lost));
  }
  const card = $('#ticketCard');
  const cardCls = lost ? 'acc-k-lost' : accCls(accK);
  if (card && card._acc !== cardCls) { card.classList.remove('acc-k-main', 'acc-k-battle', 'acc-k-fund', 'acc-k-lost'); card.classList.add('acc-card', cardCls); card._acc = cardCls; }
  patch(v('accBand'), loggedIn() ? accBandHtml(accK, { lost, switchMain: true }) : '');
  { const st = $('#stickyTrade'); if (st) { st.className = `sticky-trade ${lost ? 'acc-k-lost' : accCls(accK)}`; setText($('#stAcc'), loggedIn() && (accK !== 'main' || multiAcc()) ? (lost ? `${accShort(accK)} beendet` : accLong(accK)) : ''); } }

  const qty = Math.floor(val('oQty') ?? 0);
  const px = estPrice(type);
  const fees = S.info?.fees ?? { taker: 0.0005, maker: 0.0002, fixed: 0.9 };
  const p = activePortfolio();
  const hints = [];
  let notional = null, fee = null;
  if (qty > 0 && px > 0) {
    notional = qty * px;
    // Maker nur, wenn eine Limit-Order im fortlaufenden Handel nicht sofort ausführbar ist (Auktionen zählen als Taker)
    const lim = val('oPrice');
    const passive = !eveOn(t) && type === 'limit' && lim > 0 && t?.status === 'continuous'
      && (side === 'buy' ? !(t.ask > 0 && lim >= t.ask) : !(t.bid > 0 && lim <= t.bid));
    fee = notional * (passive ? fees.maker : fees.taker) + fees.fixed;
    setText(v('eFee'), `${eur(fee)} (${passive ? 'Maker' : 'Taker'})`);
    const bnd = limitBand(t), limBad = lim > 0 && !!bnd && (lim < bnd.lo || lim > bnd.hi);   // abgelehnt: kein „wartet im Buch“
    if (limBad) { /* Hinweis zur Ablehnung steht oben */ } else if (passive) hints.push(`Dein Limit liegt ${side === 'buy' ? 'unter dem Briefkurs' : 'über dem Geldkurs'} – die Order wartet im ${gl('Orderbuch')}, bis jemand zu deinem Preis ${side === 'buy' ? 'verkauft' : 'kauft'} (dafür günstigere Maker-Gebühr).`);
    else if (!eveOn(t) && type === 'limit' && lim > 0 && t?.status === 'continuous') hints.push(`Dein Limit ${side === 'buy' ? 'erreicht den Briefkurs' : 'erreicht den Geldkurs'} – die Order wird sofort ausgeführt, höchstens zu deinem Limit (Taker-Gebühr). Liegt es ${side === 'buy' ? 'darunter' : 'darüber'}, wartet sie im ${gl('Orderbuch')}.`);
  } else setText(v('eFee'), '–');
  setText(v('eNotional'), notional ? eur(notional) : '–');
  setText(v('eTotalLbl'), side === 'buy' ? 'Gesamt ca.' : 'Erlös ca.');
  setText(v('eTotal'), notional ? eur(side === 'buy' ? notional + fee : notional - fee) : '–');
  const pos = position();
  if (side === 'buy') {
    if (v('eAvailLbl')._k !== 'buy') { v('eAvailLbl').innerHTML = gl('Kaufkraft'); v('eAvailLbl')._k = 'buy'; }
    setText(v('eAvail'), p && !lost ? eur(p.available) : '–');
    if (p && notional && pos >= 0 && notional + fee > p.available) hints.push('<span class="warn">Kaufkraft reicht voraussichtlich nicht.</span>');
    if (pos < 0) hints.push(`Kauf deckt bis zu ${int(-pos)} St. deiner Short-Position ein.`);
    const ch = cryptoHint(t, p, qty, px);   // Krypto-Grenze (Team Märkte)
    if (ch) hints.push(ch);
  } else {
    setText(v('eAvailLbl'), 'Bestand'); v('eAvailLbl')._k = 'sell';
    setText(v('eAvail'), p ? `${int(pos)} St.` : '–');
    const shortQty = Math.max(0, qty - Math.max(0, pos));
    if (shortQty > 0 && qty > 0 && t?.noShort) {
      hints.push(`<span class="warn">Leerverkäufe sind bei ${esc(t.name)} nicht möglich</span> – du kannst höchstens ${int(Math.max(0, pos))} verkaufen.`);
    } else if (shortQty > 0 && qty > 0) {
      hints.push(`<span class="warn">${gl('Leerverkauf')} von ${int(shortQty)} St.</span> Leihzins ${frac(t?.borrowRate, 1)} p. a.${t?.htb ? ' – <b>HTB</b>, Leihe knapp.' : ''} Short-Kapazität ${eur(p?.shortCapacity)}.`);
    }
  }
  const cross = S.account === 'main' || S.account === 'battle' || S.account === 'fund' ? stakeCross(qty) : null;
  if (cross?.offer) hints.push(`<span class="warn">Pflichtangebot:</span> Mit dieser Order erreichst du ${int(cross.offerAt)} % an ${esc(t.name)}. Dann musst du allen übrigen Aktionären ein ${gl('Pflichtangebot')} machen – der Gegenwert ihrer Aktien wird in deinem Hauptdepot reserviert. Du wirst vor dem Senden gefragt.`);
  else if (cross) hints.push(`${gl('Meldeschwelle')} ${int(cross.level)} %: Diese Order ${cross.up ? 'überschreitet' : 'unterschreitet'} sie (danach ${num(cross.pctAfter, 2)} %). Dein Name wird öffentlich gemeldet (Stimmrechtsmitteilung).`);
  const band = limitBand(t);
  const limOn = type === 'limit' || type === 'stoplimit';
  v('limTools').hidden = !limOn || !band;
  let limOut = null;
  if (limOn && band) {
    setText(v('limBand'), `erlaubt ${kurs(band.lo)} – ${kurs(band.hi)} € · Schritt ${tickText(val('oPrice') ?? t.last)}`);
    v('oPrice').min = String(band.lo); v('oPrice').max = String(band.hi); v('oPrice').step = String(tickOf(val('oPrice') ?? t.last));
    const lim = val('oPrice');
    if (lim > 0 && (lim < band.lo || lim > band.hi)) limOut = lim < band.lo ? band.lo : band.hi;
  }
  // Würde die Order abgelehnt? Dann zeigt der Klartext keine Ausführung, Kosten oder Bestände danach
  const reject = rejectReason({ t, type, qty, px, pos, p, lost, limOut, accK });
  const plain = klartext({ t, type, qty, px, notional, fee, pos, p, cond, reject });
  if (plain) hints.unshift(`<div class="klartext">${plain}</div>`);
  if (limOut !== null) hints.unshift(`<span class="warn">Limit weicht mehr als 20 % vom Kurs ab – so würde die Order abgelehnt.</span> <button type="button" class="btn ghost small" data-lim="clamp">Auf ${kurs(limOut)} € setzen</button>`);
  else if (limOn && val('oPrice') > 0 && !onTick(val('oPrice'))) hints.unshift(`<span class="warn">${esc(tickError(val('oPrice')))}.</span> <button type="button" class="btn ghost small" data-lim="grid">Auf ${kurs(roundTick(val('oPrice')))} € setzen</button>`);
  if (eveOn(t)) {
    if (!['market', 'limit'].includes(type)) hints.push('<span class="warn">Im Abendhandel nur Market- oder Limit-Orders.</span>');
    else if (type === 'limit') hints.push(`Limit-Order wird nur ausgeführt, wenn der Market Maker ${side === 'buy' ? `höchstens dein Limit verlangt (Brief ${kurs(eve.ask)} €)` : `mindestens dein Limit zahlt (Geld ${kurs(eve.bid)} €)`}.`);
    if (qty > eve.maxQty) hints.push(`<span class="warn">Höchstens ${int(eve.maxQty)} Stück je Order im ${eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'}.</span>`);
    hints.push(`Spanne und Kurs sind ${eve.venue === 'weekend' ? 'am Wochenende' : 'abends'} schlechter als tagsüber – dafür reagierst du sofort auf Nachrichten.`);
  } else if (eve && !cond) hints.push('Order wird für die <b>Eröffnungsauktion</b> gesammelt.');
  else if (t && t.status !== 'continuous' && !cond) hints.push(`Orders werden derzeit <b>gesammelt (Auktion)</b>${['ioc', 'fok'].includes(v('oTif').value) ? ' – IOC/FOK sind jetzt nicht möglich' : ''}.`);
  if (cond) {
    const rule = type === 'trailing' ? '' : ` Der Auslöser muss ${(side === 'sell') === (type !== 'takeprofit') ? 'unter' : 'über'} dem Kurs liegen.`;
    hints.push(t && t.status !== 'continuous'
      ? `Bedingte Order wird <b>vorgemerkt</b> – Auslöser werden erst im fortlaufenden Handel geprüft, nicht in der Auktion.${rule}`
      : `Bedingte Order: wird serverseitig überwacht und im fortlaufenden Handel ausgelöst.${rule}`);
  }
  if (S.account === 'fund' && !lost) hints.push(`Clan-Fonds: Anlegergeld, nur Long · NAV ${num(S.fundPortfolio?.nav)} €.`);
  const rules = S.account === 'battle' ? S.battlePortfolio?.rules : null;
  if (rules?.symbols && !rules.symbols.includes(S.symbol)) hints.push(`<span class="warn">Im Battle nur ${esc(rules.label ?? rules.symbols.join(', '))} handelbar.</span>`);
  if (p?.locked) hints.push('<span class="warn">Depot gesperrt: nur Positionsabbau möglich.</span>');
  const kind = kindOf(t);
  const office = S.government?.me?.office ?? S.profile?.office;
  if (t && kind === 'stock' && office?.sectors?.includes(t.sector) && ((side === 'buy' && pos >= 0) || (side === 'sell' && pos <= 0))) {
    hints.push(`<span class="warn"><b>Interessenkonflikt:</b> Als ${esc(office.ministry)} darfst du ${esc(S.info?.sectors?.[t.sector]?.name ?? t.sector)}-Aktien nur abbauen – diese Order würde abgelehnt.</span>`);
  }
  patch(v('oHint'), hints.join('<br>'));
  keepHeight(v('oHint'), [t?.symbol, side, type, S.account, t?.status, eveOn(t), innerWidth].join('|'));

  const btn = v('oSubmit');
  // Rückmeldezustand (is-busy/is-ok/is-err aus feedback.js) beim Neuzeichnen erhalten
  const fb = [...btn.classList].filter((c) => c.startsWith('is-'));
  btn.className = ['btn', 'wide', side === 'buy' ? 'buy' : 'sell', ...fb].join(' ');
  const verb = side === 'buy' ? (pos < 0 ? 'Kaufen / Eindecken' : 'Kaufen') : (pos > 0 ? 'Verkaufen' : 'Leerverkaufen');
  const overEve = eveOn(t) && qty > (eve?.maxQty ?? Infinity);
  // Knopf nennt das Konto („Kaufen 10 × NVLT für Battle-Depot“), sobald es mehr als das Hauptdepot gibt
  const forAcc = accK !== 'main' || multiAcc() ? ` für ${accShort(accK)}` : '';
  const pick = pickFirst && first;   // erste Order im Einstieg: erst bewusst einen Wert wählen
  const label = pick ? 'Erst einen Wert in der Liste wählen' : lost ? `${accShort(accK)} nicht mehr verfügbar` : limOut !== null ? 'Limit außerhalb ±20 %' : overEve ? `Höchstens ${int(eve.maxQty)} Stück je Order` : `${verb}${qty > 0 ? ` ${int(qty)} × ${S.symbol}` : ''}${forAcc}`;
  if (btn.textContent !== label) btn.textContent = label;
  // Textfassung der ganzen Order für Screenreader (am Absende-Knopf): Art, Limit/Auslöser, Gesamtbetrag oder was noch fehlt
  let sum;
  const noExec = !!reject || (eveOn(t) && !eveFill(t.eve, side, type, type === 'limit' ? val('oPrice') : null).fills);
  try { sum = `${describe(buildOrder())}.${notional && !noExec ? ` ${side === 'buy' ? 'Gesamt' : 'Erlös'} ca. ${eur(side === 'buy' ? notional + fee : notional - fee)}.` : ''}`; } catch (e) { sum = `Noch nicht vollständig: ${e.message}.`; }
  setText(v('oSummary'), S.symbol ? sum : '');
  if (btn.getAttribute('aria-busy') !== 'true') btn.disabled = !loggedIn() || limOut !== null || overEve || lost || pick;
  // Vorbereiten für den Infomonitor (Seite „Order freigeben“): nur mit gekoppeltem Gerät, Hauptdepot, Market oder Limit an der Börse
  const prep = v('oPrep');
  if (prep) prep.hidden = !loggedIn() || !((S.profile?.einkDevices ?? 0) > 0) || accK !== 'main' || eveOn(t) || !['market', 'limit'].includes(type);
  v('oLogin').hidden = loggedIn();
  renderMyOrders();
  psRefresh(type, t, p, pos);
  unlTicket();   // Stufen: gesperrte Orderarten und Wertpapierarten markieren (unlockui.js)
}

/** Werte für den Chance-Risiko-Planer im Chart (chartplan.js): Kurs, Depot, Grenzen wie im Positionsgrößen-Rechner */
function planCtx() {
  const t = ticker(), p = activePortfolio();
  const rules = S.account === 'battle' ? S.battlePortfolio?.rules : null;
  return { last: t?.last, equity: p?.equity, available: p?.available, shortCapacity: p?.shortCapacity, pos: position(), loggedIn: loggedIn(),
    noShort: !!(t?.noShort || rules?.noShort || S.account === 'fund' || kindOf(t) === 'crypto'), fees: S.info?.fees, maxQty: eveOn(t) ? t.eve.maxQty : null };
}

/** Planer zum Orderticket: Limit-Order zum Einstieg, Stop und Ziel als Bracket (im Einsteiger-Modus nur die Limit-Order) */
function applyPlan(pl) {
  setSide(pl.side);
  v('oType').value = 'limit';
  v('oPrice').value = dec(pl.entry); v('oPrice')._auto = false;
  v('oQty').value = String(pl.qty);
  if (!S.simple) {
    v('adv').open = true;
    v('oBracket').checked = true;
    v('oBKind').value = 'stop';
    v('oBStop').value = dec(pl.stop);
    v('oBTp').value = Number.isFinite(pl.target) ? dec(pl.target) : '';
  }
  updateTicket();
  v('ticket').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  toast(S.simple ? `${int(pl.qty)} Stück zu ${kurs(pl.entry)} € vorbereitet. Im Einsteiger-Modus bitte Stop und Ziel nach dem Kauf setzen.` : `${int(pl.qty)} Stück zu ${kurs(pl.entry)} € mit Stop ${kurs(pl.stop)} € und Ziel ${kurs(pl.target)} € vorbereitet – prüfen und selbst absenden.`, 'ok', { title: 'Order vorbereitet' });
}

/** Positionsgrößen-Rechner (possizeui.js) mit den Werten des Tickets füttern – nur wenn aufgeklappt */
function psRefresh(type = v('oType').value, t = ticker(), p = activePortfolio(), pos = position()) {
  if (!v('psCalc')?.open) return;
  const last = t?.last;
  const entry = estPrice(type) || last;
  let auto = null;
  if (!S.simple && !COND.has(type) && v('oBracket').checked && val('oBStop') > 0) {
    auto = v('oBKind').value === 'trailing' ? { pct: val('oBStop'), src: 'dem Bracket (Trailing)' } : { pct: Math.abs(1 - val('oBStop') / entry) * 100, src: 'dem Bracket-Stop' };
  } else if (type === 'trailing') auto = { pct: val('oTrail') ?? 5, src: 'dem Trailing-Abstand' };
  else if ((type === 'stop' || type === 'stoplimit' || type === 'takeprofit') && val('oTrigger') > 0 && last) auto = { pct: Math.abs(val('oTrigger') / last - 1) * 100, src: 'dem Auslöser' };
  const rules = S.account === 'battle' ? S.battlePortfolio?.rules : null;
  psUpdate({ price: entry, side, equity: p?.equity, available: p?.available, shortCapacity: p?.shortCapacity, pos,
    noShort: !!(t?.noShort || rules?.noShort || S.account === 'fund' || kindOf(t) === 'crypto'), fees: S.info?.fees, maxQty: eveOn(t) ? t.eve.maxQty : null, auto });
}

function hintForSymbol(t) {
  if (!t || !loggedIn()) return;
  const k = kindOf(t);
  if (k === 'crypto') firstTime('crypto', 'WiboCoin', 'Kryptowährung: handelt rund um die Uhr, schwankt stark, lebt von Hype – und lässt sich nicht leerverkaufen.', { term: 'Kryptowährung' });
  else if (k === 'bond') firstTime('bond', 'Anleihen', 'Anleihen zahlen einen festen Kupon. Steigen die Zinsen, fällt ihr Kurs – wie stark, sagt die Duration.', { term: 'Rendite' });
  else if (t.ipoDay !== null && t.ipoDay !== undefined) firstTime('ipoStock', 'Frischer Börsengang', 'Diese Aktie ist neu an der Börse – die ersten Tage schwanken besonders stark.', { term: 'Börsengang' });
}

/** Was eine Stückzahl bei Rohstoffen, Devisen und Anleihen bedeutet (z. B. 10 × GOLD = 100 g Gold); Aktien/Coins: leer */
function amountOf(t, qty) {
  if (kindOf(t) === 'bond') return `${eur(qty * 100, 0)} Nennwert`;
  const per = { OEL: [1, 'Barrel Öl'], GAS: [1, 'MWh Gas'], GOLD: [10, 'g Gold'], USD: [100, '$'] }[t.symbol];
  return per ? `${int(qty * per[0])} ${per[1]}` : '';
}

// Klartext: Was passiert mit dieser Order (klartext.js) – würde sie abgelehnt oder im Abend-/Wochenendhandel nicht
// ausgeführt, ohne Kosten und Bestände danach
function klartext({ t, type, qty, px, notional, fee, pos, p, cond, reject = null }) {
  if (!t || !(qty > 0)) return '';
  const eve = eveOn(t) ? eveFill(t.eve, side, type, type === 'limit' ? val('oPrice') : null) : null;
  return klartextHtml(klartextRows({
    t, sym: S.symbol, side, type, qty, px, notional, fee, pos, p, cond, eve, reject,
    vals: { trig: val('oTrigger'), trail: val('oTrail'), lim: val('oPrice') }, amt: amountOf(t, qty), tax: taxEstimate({ t, qty, px, fee, pos, p }),
  }));
}

/** Kurzer Grund, aus dem der Server diese Order ablehnen würde – oder null (gleiche Prüfungen wie die Hinweise darunter) */
function rejectReason({ t, type, qty, px, pos, p, lost, limOut, accK }) {
  if (!t || !(qty > 0)) return null;
  if (lost) return `${accShort(accK)} ist nicht mehr verfügbar.`;
  if (limOut !== null) return 'Das Limit weicht mehr als 20 % vom Kurs ab.';
  const lim = val('oPrice');
  if ((type === 'limit' || type === 'stoplimit') && lim > 0 && !onTick(lim)) return `${tickError(lim)}.`;
  if (eveOn(t)) {
    if (!['market', 'limit'].includes(type)) return `Im ${t.eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} gehen nur Market- und Limit-Orders.`;
    if (qty > t.eve.maxQty) return `Der Market Maker nimmt höchstens ${int(t.eve.maxQty)} Stück je Order.`;
  }
  const buy = side === 'buy';
  if (buy) {
    const room = cryptoRoom(t, p, px);
    if (room !== null && qty > room) return `Krypto-Grenze: erlaubt sind noch bis ${int(room)} Stück.`;
  } else if (t.noShort && qty > Math.max(0, pos)) return `Leerverkäufe sind bei ${t.name ?? t.symbol} nicht möglich – höchstens ${int(Math.max(0, pos))} Stück.`;
  const rules = S.account === 'battle' ? S.battlePortfolio?.rules : null;
  if (rules?.symbols && !rules.symbols.includes(S.symbol)) return `Im Battle nur ${rules.label ?? rules.symbols.join(', ')} handelbar.`;
  const office = S.government?.me?.office ?? S.profile?.office;
  if (kindOf(t) === 'stock' && office?.sectors?.includes(t.sector) && ((buy && pos >= 0) || (!buy && pos <= 0))) return `Interessenkonflikt: Als ${office.ministry} darfst du diese Aktien nur abbauen.`;
  return null;
}

/** Steuer, die ein Verkauf (oder eine Eindeckung) ungefähr auslöst: {amount, gain} – null, wenn nichts realisiert wird */
function taxEstimate({ t, qty, px, fee, pos, p }) {
  const tax = p?.tax;
  if (!tax?.on || !(qty > 0) || !(px > 0)) return null;
  const buy = side === 'buy';
  const close = buy ? (pos < 0 ? Math.min(qty, -pos) : 0) : (pos > 0 ? Math.min(qty, pos) : 0);
  if (!close) return null;
  const avg = p.positions?.find((x) => x.symbol === t.symbol)?.avgCost;
  if (!(avg > 0)) return null;
  const gain = (buy ? avg - px : px - avg) * close - (fee ?? 0) * (close / qty);
  const o = { kind: kindOf(t), allowance: tax.allowance, rate: tax.rate };
  return { amount: taxDelta(tax, gain, o) - taxDelta(tax, 0, o), gain };
}

/** Meldeschwellen im Ticket: welche Schwelle würde die Order über- oder unterschreiten? */
function stakeCross(qty) {
  const c = S.company, t = ticker();
  const st = c?.symbol === S.symbol ? c.stake : null;
  if (!st?.enabled || kindOf(t) !== 'stock' || !(qty > 0) || !(st.shares > 0)) return null;
  const th = c.structure?.thresholds ?? [3, 5, 10, 15, 20, 25, 30, 50, 75];
  const offerAt = c.structure?.offerAt ?? 30;
  const buy = side === 'buy';
  const after = buy ? st.qty + qty : Math.max(0, st.qty - qty);
  const pctAfter = (after / st.shares) * 100;
  const lvl = (x) => th.filter((k) => x + 1e-9 >= k).pop() ?? 0;
  const a = lvl(st.pct), b = lvl(pctAfter);
  if (a === b) return null;
  return { up: b > a, level: b > a ? b : th.find((k) => k > b), pctAfter, offer: buy && st.mandatoryOn && !st.offer && a < offerAt && b >= offerAt, offerAt };
}

function buildOrder() {
  const type = v('oType').value;
  const qty = Math.floor(val('oQty') ?? 0);
  if (!(qty >= 1)) throw new Error('Bitte eine Stückzahl ≥ 1 eingeben');
  const o = { symbol: S.symbol, side, orderType: type, qty, account: S.account };
  // Konto festhalten, das das Ticket zeigt: Ist es beim Server nicht mehr dasselbe (Battle beendet/neu), lehnt er ab
  if (S.account && S.account !== 'main') {
    if (accLost()) throw new Error(`${accShort(S.account)} nicht mehr verfügbar – bitte im Ticket ein Konto wählen`);
    const id = accPortfolio(S.account)?.accountId;
    if (id) o.accountId = id;
  }
  if (eveOn()) {
    if (!['market', 'limit'].includes(type)) throw new Error('Im Abendhandel nur Market- oder Limit-Orders');
    o.venue = 'evening';
    if (type === 'limit') { o.price = val('oPrice'); if (!(o.price > 0)) throw new Error('Bitte ein Limit eingeben'); if (!onTick(o.price)) throw new Error(tickError(o.price)); }
    return o;
  }
  if (type === 'limit' || type === 'stoplimit') {
    o.price = val('oPrice');
    if (!(o.price > 0)) throw new Error('Bitte ein Limit eingeben');
    if (!onTick(o.price)) throw new Error(tickError(o.price));   // gleiche Prüfung und Meldung wie auf dem Server
  }
  if (type === 'stop' || type === 'stoplimit' || type === 'takeprofit') { o.trigger = val('oTrigger'); if (!(o.trigger > 0)) throw new Error('Bitte einen Auslösekurs eingeben'); }
  if (type === 'trailing') o.trailPct = val('oTrail') ?? 5;
  if (!S.simple) {
    if (!COND.has(type)) {
      o.tif = v('oTif').value;
      if (o.tif === 'gtd') { o.expireAt = v('oDate').value; if (!o.expireAt) throw new Error('Bitte ein Datum für „Gültig bis“ wählen'); }
      if (type === 'limit' && val('oPeak')) o.peak = Math.floor(val('oPeak'));
      if (v('oBracket').checked) {
        const b = {};
        if (v('oBKind').value === 'trailing') { if (val('oBStop')) b.trailPct = val('oBStop'); } else if (val('oBStop')) b.stopTrigger = val('oBStop');
        if (val('oBTp')) b.tpTrigger = val('oBTp');
        if (!Object.keys(b).length) throw new Error('Bracket: Stop und/oder Take-Profit angeben');
        o.bracket = b;
      }
    } else if ((type === 'stop' || type === 'takeprofit') && v('oOco').checked) {
      const tr = val('oOcoTrig');
      if (!(tr > 0)) throw new Error('OCO: zweiten Auslösekurs angeben');
      o.oco = { trigger: tr };
    }
  }
  return o;
}

function describe(o) {
  const t = ticker();
  const typ = ORDER_TYPES[o.orderType].label;
  const parts = [`${o.side === 'buy' ? 'Kauf' : 'Verkauf'} ${int(o.qty)} × ${o.symbol}`, typ];
  if (o.price) parts.push(`Limit ${kurs(o.price)}\u00a0€`);   // Stellen nach Kursraster wie im Eingabefeld
  if (o.trigger) parts.push(`Auslöser ${kurs(o.trigger)}\u00a0€`);
  if (o.trailPct) parts.push(`Abstand ${num(o.trailPct, 1)} %`);
  if (o.tif && o.tif !== 'day') parts.push(TIF[o.tif].split(' –')[0]);
  if (o.peak) parts.push(`Iceberg ${int(o.peak)}`);
  if (o.bracket) parts.push('mit Bracket');
  if (o.oco) parts.push(`OCO ${kurs(o.oco.trigger)}\u00a0€`);
  if ((o.account && o.account !== 'main') || multiAcc()) parts.push(accLong(o.account ?? 'main'));
  if (o.venue === 'evening') {
    const vn = t?.eve?.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel';
    const f = t?.eve ? eveFill(t.eve, o.side, o.orderType, o.price) : null;
    return `${parts.join(' · ')} · ${vn} – ${f && !f.fills ? `würde nicht ausgeführt (${o.side === 'buy' ? 'Brief über' : 'Geld unter'} dem Limit)` : 'sofort'}`;
  }
  return parts.join(' · ') + (t && t.status !== 'continuous' && !COND.has(o.orderType) ? ' · wird für die Auktion gesammelt' : t && t.status !== 'continuous' ? ' · vorgemerkt bis zum fortlaufenden Handel' : '');
}

async function submitOrder(e) {
  e?.preventDefault();
  if (!loggedIn()) { navigate('login'); return; }
  let o;
  try { o = buildOrder(); } catch (err) { toast(err.message, 'err'); return; }
  const p = activePortfolio();
  const px = estPrice(o.orderType) ?? ticker()?.last ?? 0;
  const notional = o.qty * px;
  const pos = position();
  const shortQty = o.side === 'sell' ? Math.max(0, o.qty - Math.max(0, pos)) : 0;
  const large = p && notional > Math.max(1, p.equity) * 0.25;
  const cross = stakeCross(o.qty);
  if (cross?.offer) {
    const ok = await ask({ title: 'Pflichtangebot auslösen?', html: `<p>${esc(describe(o))}</p><p class="warn">Damit erreichst du <b>${int(cross.offerAt)} %</b> an ${esc(ticker()?.name ?? o.symbol)}. Du musst dann allen übrigen Aktionären ein <b>Pflichtangebot</b> machen.</p>
      <p>Mindestpreis: dein höchster Kaufpreis der letzten ~6 Monate, mindestens der Durchschnittskurs der letzten ~3 Monate. Der Gegenwert aller übrigen Spieleraktien wird bis Fristende in deinem Hauptdepot reserviert – reicht dein freies Geld dafür nicht, lehnt die Börse die Order ab.</p>
      <p class="muted small">Dein Name und dein Anteil werden öffentlich gemeldet.</p>`, ok: 'Verstanden – Order senden', danger: true });
    if (!ok) return;
    o.ackOffer = true;
  } else if (cross) {
    const ok = await ask({ title: `Meldeschwelle ${int(cross.level)} % ${cross.up ? 'überschreiten' : 'unterschreiten'}?`, html: `<p>${esc(describe(o))}</p><p>Danach hältst du ${num(cross.pctAfter, 2)} % an ${esc(ticker()?.name ?? o.symbol)}. Das wird als <b>Stimmrechtsmitteilung</b> mit deinem Namen veröffentlicht – alle Spieler sehen es.</p>`, ok: 'Order senden' });
    if (!ok) return;
  } else if (o.side === 'sell' || large) {
    const lines = [`<p>${esc(describe(o))}</p>`, `<p>Kurswert ca. <b>${eur(notional)}</b></p>`];
    if (shortQty > 0) lines.push(`<p class="warn">Das ist ein <b>Leerverkauf</b> über ${int(shortQty)} Stück. Steigt der Kurs, ist der Verlust nach oben offen; es fallen Leihgebühren an (${frac(ticker()?.borrowRate, 1)} p. a.).</p>`);
    else if (o.side === 'sell') lines.push(`<p>Du verkaufst ${int(o.qty)} von ${int(pos)} Stück.</p>`);
    if (large) lines.push(`<p class="warn">Große Order: rund ${num((notional / Math.max(1, p.equity)) * 100, 0)} % deines Depotwerts.</p>`);
    const ok = await ask({ title: o.side === 'sell' ? (shortQty > 0 ? 'Leerverkauf bestätigen' : 'Verkauf bestätigen') : 'Große Order bestätigen', html: lines.join(''), ok: 'Order senden', danger: o.side === 'sell' });
    if (!ok) return;
  }
  // clientId: Wird dieselbe Order nach Verbindungsabbruch/Zeitüberschreitung erneut gesendet, erkennt der Server sie wieder
  const key = JSON.stringify(o);
  if (!(unsure && unsure.key === key && Date.now() - unsure.ts < 9 * 60_000)) unsure = { key, cid: newClientId(), ts: Date.now() };
  const cid = unsure.cid;
  const acc = o.account ?? 'main';
  addPending({ cid, symbol: o.symbol, side: o.side, type: o.orderType, qty: o.qty, price: o.price, trigger: o.trigger, account: acc });
  const fills = [];
  inflight = { symbol: o.symbol, side: o.side, account: acc, fills };
  try {
    let r;
    try { r = await request('order', { ...o, clientId: cid }); } catch (e1) {
      if (e1.needAck !== 'offer') throw e1;
      // Server meldet: Order erreicht 30 % (z. B. weil die Daten im Browser noch nicht aktuell waren)
      if (!(await ask({ title: 'Pflichtangebot auslösen?', html: `<p>${esc(e1.message)}</p>`, ok: 'Verstanden – Order senden', danger: true }))) { unsure = null; settlePending(cid, false, { note: 'abgebrochen' }); return; }
      o.ackOffer = true;
      r = await request('order', { ...o, clientId: cid });
    }
    unsure = null;
    const ord = r.order ?? {};
    const msg = orderResult(o, ord, fills);
    settlePending(cid, true, { id: ord.id ?? null, note: msg.short });
    // Ausgeführt: Meldung mit Firmenlogo und Funken; sonst die bisherige Bestätigung
    if (msg.filled && fills.length) fillToast(sumFills(fills), { note: msg.note, kind: msg.kind });
    else toast(msg.text, msg.kind, { title: msg.title });
    if (msg.filled) playConfirm();
    flashSent();
  } catch (err) {
    const uncertain = /Verbindung|Zeitüberschreitung|nicht erreichbar/.test(err.message);
    if (!uncertain) unsure = null;
    if (fills.length) fillToast(sumFills(fills));   // bereits gemeldete Ausführungen nicht verschlucken
    settlePending(cid, false, { note: uncertain ? 'keine Antwort – Orderliste prüfen' : err.message });
    const coi = /Interessenkonflikt/.test(err.message);
    toast(uncertain ? `${err.message}. Bitte Orderliste prüfen – ein erneutes Senden derselben Order wird nicht doppelt ausgeführt.` : err.message, uncertain ? 'warn' : 'err',
      { title: coi ? 'Interessenkonflikt – Order abgelehnt' : uncertain ? 'Order unklar' : 'Order abgelehnt', ms: coi || uncertain ? 10000 : undefined });
  } finally {
    if (inflight?.fills === fills) inflight = null;
    v('oSubmit').disabled = !loggedIn();
  }
}

/** Order für den Infomonitor vorbereiten (PUT /api/eink/prep): am Gerät mit doppeltem Druck freigeben, nicht sofort senden */
async function prepOrder() {
  let o;
  try { o = buildOrder(); } catch (err) { toast(err.message, 'err'); return; }
  if (o.bracket || o.oco || o.peak) { toast('Am Infomonitor nur einfache Orders (ohne Bracket, OCO, Iceberg)', 'err'); return; }
  const pos = position();
  const shortQty = o.side === 'sell' ? Math.max(0, o.qty - Math.max(0, pos)) : 0;
  const warn = shortQty > 0 ? `<p class="warn">Das wäre ein <b>Leerverkauf</b> über ${int(shortQty)} Stück.</p>` : '';
  const ok = await ask({ title: 'Am Infomonitor freigeben?', html: `<p>${esc(describe(o))}</p>${warn}<p>Die Order geht <b>noch nicht</b> an die Börse. Sie wartet auf der Infomonitor-Seite „Order freigeben“ und wird erst mit zweimal „Weiter“ (je 1 s) gesendet – mit denselben Prüfungen wie hier. Hat sich der Kurs bis dahin zu weit bewegt, lehnt der Server ab.</p><p class="muted small">Eine neue Vorbereitung ersetzt die alte. Wie lange sie gilt, stellst du unter Einstellungen › Infomonitor › Seiten ein.</p>`, ok: 'Vorbereiten' });
  if (!ok) return;
  try {
    const r = await api('/api/eink/prep', { method: 'PUT', body: { symbol: o.symbol, side: o.side, qty: o.qty, type: o.orderType, price: o.price, tif: o.tif ?? 'day', account: o.account ?? 'main' } });
    const until = r.prep ? time(r.prep.until) : '';
    toast(`Vorbereitet – am Infomonitor freigeben${until ? ` (bis ${until} Uhr)` : ''}`, 'ok');
  } catch (err) { toast(err.message, 'err'); }
}

// ---------------------------------------------------------------- Order-Rückmeldung
let unsure = null;      // {key, cid, ts}: zuletzt gesendete Order ohne sichere Antwort
let inflight = null;    // {symbol, side, account, fills[]}: Ausführungen der gerade gesendeten Order sammeln
function newClientId() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch { /* unsicherer Kontext (http) */ }
  const a = new Uint8Array(16);
  try { crypto.getRandomValues(a); } catch { for (let i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256); }
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** Ausführungsmeldung (fill) der gerade gesendeten Order? Dann nicht einzeln melden – die Bestätigung fasst sie zusammen. */
export function consumeFill(m) {
  if (!inflight || m.symbol !== inflight.symbol || m.side !== inflight.side || (m.account ?? 'main') !== inflight.account) return false;
  inflight.fills.push(m);
  return true;
}
/** Absende-Knopf kurz bestätigen (Haken mit kleinem Puls) – zusätzlich zur Haken-Rückmeldung aus feedback.js */
let sentTimer = 0;
function flashSent() {
  const btn = v('oSubmit');
  if (!btn) return;
  clearTimeout(sentTimer);
  btn.classList.remove('is-sent');
  void btn.offsetWidth;   // Animation neu starten
  btn.classList.add('is-sent');
  sentTimer = setTimeout(() => v('oSubmit')?.classList.remove('is-sent'), 1100);
}

/** Bestätigung mit echten Werten aus der Antwort und den Ausführungen: {title, text, kind, short, filled} */
function orderResult(o, ord, fills) {
  const w = o.side === 'buy' ? 'Kauf' : 'Verkauf';
  const fq = fills.reduce((a, f) => a + f.qty, 0);
  const avg = fq ? fills.reduce((a, f) => a + f.qty * f.price, 0) / fq : null;
  const fee = fills.reduce((a, f) => a + (f.fee ?? 0), 0);
  const real = fills.reduce((a, f) => a + (f.realized ?? 0), 0);
  const tax = fills.reduce((a, f) => a + (f.tax ?? 0), 0);
  const filled = Math.max(ord.filled ?? 0, fq);
  const px = avg ?? ord.price;
  const extra = `${fee ? ` · Gebühr ${eur(fee)}` : ''}${real ? ` · realisiert ${real > 0 ? '+' : ''}${eur(real)}` : ''}${tax > 0.005 ? ` · Steuer ${eur(tax)} einbehalten` : tax < -0.005 ? ` · Steuererstattung ${eur(-tax)}` : ''}${(o.account && o.account !== 'main') || multiAcc() ? ` · ${accLong(o.account ?? 'main')}` : ''}`;
  const dup = ord.duplicate ? ' (Wiederholung erkannt – nicht doppelt ausgeführt)' : '';
  const done = (title, text, kind, short, f = 0, note = '') => ({ title, text: text + dup, kind, short, filled: f > 0, note: note + dup });
  if (o.venue === 'evening') return done(`${eveOn(ticker()) && ticker()?.eve?.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'}: ausgeführt`, `${w} ${int(filled)} ${o.symbol} ausgeführt zu ${eur(px)}${extra}`, 'ok', 'ausgeführt', filled);
  if (COND.has(o.orderType)) return done('Bedingte Order aktiv', `${ORDER_TYPES[o.orderType].label}: ${w} ${int(o.qty)} ${o.symbol}${ord.trigger ? ` – Auslöser ${eur(ord.trigger)}` : ''}${ord.legs > 1 ? ' (OCO)' : ''} – wird überwacht.`, 'ok', 'überwacht');
  if (ord.status === 'filled') return done('Order ausgeführt', `${w} ${int(filled)} ${o.symbol} ausgeführt zu ${eur(px)}${fills.length > 1 ? ' (Durchschnitt)' : ''}${extra}`, 'ok', 'ausgeführt', filled);
  if (ord.status === 'cancelled') {
    return filled
      ? done('Teilweise ausgeführt', `${w} ${int(filled)} von ${int(o.qty)} ${o.symbol} zu ${eur(px)}, Rest gestrichen (IOC/FOK oder Preiskorridor).${extra}`, 'warn', 'teilweise, Rest gestrichen', filled, `${int(filled)} von ${int(o.qty)} – Rest gestrichen (IOC/FOK oder Preiskorridor)`)
      : done('Order gestrichen', `${w} ${int(o.qty)} ${o.symbol}: nicht ausgeführt und gestrichen (IOC/FOK oder Preiskorridor).`, 'warn', 'gestrichen');
  }
  if (ticker()?.status !== 'continuous' || S.market?.phase !== 'continuous') return done('Order gesammelt (Auktion)', `${describe(o)}.`, 'ok', 'gesammelt');
  if (filled) return done('Teilweise ausgeführt', `${w} ${int(filled)} von ${int(o.qty)} ${o.symbol} zu ${eur(px)} ausgeführt – Rest ${int(o.qty - filled)} liegt im Orderbuch (Order #${ord.id}).${extra}`, 'ok', 'teilweise ausgeführt', filled, `${int(filled)} von ${int(o.qty)} – Rest ${int(o.qty - filled)} liegt im Orderbuch (Order #${ord.id})`);
  return done('Limit-Order liegt im Orderbuch', `${w} ${int(o.qty)} ${o.symbol} zu ${eur(ord.price ?? o.price)} · Order #${ord.id}`, 'ok', 'offen');
}

/** Eigene Orders für das gewählte Wertpapier unter dem Ticket – inklusive „wird übermittelt …“ */
function renderMyOrders() {
  const box = v('myOrders');
  if (!box) return;
  const p = activePortfolio();
  if (!loggedIn() || !p) { box.hidden = true; return; }
  const sym = S.symbol;
  const TYP = { limit: 'Limit', market: 'Market', stop: 'Stop', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing' };
  const ST = { open: 'offen', partial: 'teilausgeführt', queued: 'gesammelt', conditional: 'überwacht', pending: 'wartet' };
  const sideTd = (sd, q) => `<td class="${sd === 'buy' ? 'up' : 'down'}">${sd === 'buy' ? '▲' : '▼'} ${int(q)}</td>`;
  const pend = pendingFor(S.account, p, sym).map((x) => `<tr class="ord-pending ${x.state === 'sending' ? '' : x.state}">${sideTd(x.side, x.qty)}<td>${esc(TYP[x.type] ?? x.type)}</td>
    <td class="num">${x.price ? kurs(x.price) : x.trigger ? kurs(x.trigger) : '–'}</td><td colspan="2">${pendingBadge(x)}</td></tr>`);
  const open = (p.orders ?? []).filter((o) => o.symbol === sym).map((o) => `<tr>${sideTd(o.side, o.qty)}<td>${esc(TYP[o.type] ?? o.type)}</td>
    <td class="num">${o.price ? kurs(o.price) : '–'}</td><td><span class="badge-s ${o.status === 'queued' ? 'auction' : ''}">${esc(ST[o.status] ?? o.status)}</span>${o.filled ? ` <small class="muted">${int(o.filled)}/${int(o.qty)}</small>` : ''}</td>
    <td><button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(o.id)}" data-k="tcx-${esc(o.id)}" aria-label="Order ${esc(o.id)} stornieren">Stornieren</button></td></tr>`);
  const cond = (p.cond ?? []).filter((c) => c.symbol === sym).map((c) => `<tr>${sideTd(c.side, c.qty)}<td>${esc(c.label ?? TYP[c.type] ?? c.type)}</td>
    <td class="num">${kurs(c.trigger)}</td><td><span class="badge-s">${esc(ST[c.status] ?? c.status)}</span></td>
    <td><button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(c.id)}" data-k="tcx-${esc(c.id)}" aria-label="Bedingte Order ${esc(c.id)} löschen">Löschen</button></td></tr>`);
  const rows = [...pend, ...open, ...cond];
  box.hidden = !rows.length;
  patch(box, rows.length ? `<h3><span>Deine Orders · ${esc(sym)}</span><button type="button" class="linkish small" data-act="view" data-view="depot">alle im Depot</button></h3>
    <table aria-label="Deine Orders für ${esc(sym)}"><tbody>${rows.join('')}</tbody></table>` : '');
}

/** Konto, das das Ticket beim ersten Zeichnen gezeigt hat (accountId) – wechselt es unbemerkt, gilt es als verloren */
let accPin = { acc: null, id: null };
/** Gewähltes Konto gibt es nicht mehr (Battle beendet bzw. inzwischen ein anderes Battle, Fonds abgegeben)? */
function accLost() {
  const acc = S.account;
  if (!acc || acc === 'main' || !loggedIn()) return false;
  const p = accPortfolio(acc);
  if (!p) return true;
  if (accPin.acc !== acc || !accPin.id) { accPin = { acc, id: p.accountId ?? null }; return false; }
  return !!p.accountId && p.accountId !== accPin.id;
}
/** Konto im Ticket bewusst wählen (Umschalter, Link „stattdessen im Hauptdepot“, Battle-/Fondsansicht) */
export function setAccount(acc) {
  S.account = ACC_KINDS[acc] ? acc : 'main';
  accPin = { acc: null, id: null };
  changed('account');
}

/** Ticket von außen befüllen (z. B. „Position schließen“ im Depot) */
export function prefill({ symbol, side: sd, qty, type, price, account, tif, why }) {
  if (account) { S.account = account; accPin = { acc: null, id: null }; }
  if (symbol) selectSymbol(symbol);
  if (type) { if (S.simple && !ORDER_TYPES[type]?.simple) { S.simple = false; store.set('simple', false); typeOptions(); } v('oType').value = type; }
  if (qty) v('oQty').value = String(qty);
  if (price) { v('oPrice').value = dec(Number(price)); v('oPrice')._auto = false; }
  // Gültigkeit nur außerhalb des fortlaufenden Handels (vorgemerkte Order wartet sonst nur einen Tag); kurze Begründungshilfe
  if (tif && TIF[tif] && S.market?.phase !== 'continuous') v('oTif').value = tif;
  whyText = why ? String(why) : '';
  setSide(sd ?? side);
  navigate('handeln');
  setTimeout(() => { v('ticket')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); if (!coarse()) v('oQty')?.focus(); }, 50);
}

/** Seite im Ticket wählen (Handelsansichten: Knöpfe K/V, Kaufen/Verkaufen im Orderbuch und in der Heatmap) */
export function ticketSide(sd) {
  setSide(sd === 'sell' ? 'sell' : 'buy');
  if (!coarse()) v('oQty')?.focus({ preventScroll: true });
}

function quickQty(f) {
  const t = ticker();
  const p = activePortfolio();
  if (!t || !p) return;
  const pos = position();
  let q;
  if (side === 'sell' && pos > 0) q = Math.floor(pos * f);
  else {
    const px = estPrice(v('oType').value) || t.last;
    const fees = S.info?.fees ?? { taker: 0.0005, fixed: 0.9 };
    q = Math.floor(((side === 'buy' ? p.available : p.shortCapacity) * f - fees.fixed) / (px * (1 + fees.taker) * (side === 'buy' ? 1.02 : 1)));
  }
  if (eveOn(t) && t.eve.maxQty > 0) q = Math.min(q, t.eve.maxQty);
  v('oQty').value = String(Math.max(1, q));
  updateTicket();
}

async function tender(btn) {
  const sym = btn.dataset.sym;
  const side = btn.dataset.side === 'b' ? 'b' : 'a';   // Bieterkampf: Andienung beim Gegenbieter
  const qty = btn.dataset.zero ? 0 : Math.floor(Number($(side === 'b' ? '#tenderQtyB' : '#tenderQty')?.value ?? 0));
  if (!Number.isFinite(qty) || qty < 0) { toast('Bitte eine gültige Stückzahl eingeben', 'err'); return; }
  const o0 = S.company?.corporate?.offer;
  const o = side === 'b' && o0?.war ? { ...o0, price: o0.war.price, probability: o0.war.probability } : o0;
  if (qty > 0 && o) {
    const ok = await ask({ title: 'Aktien andienen?', html: `<p>${int(qty)} × ${esc(sym)} zum Angebotspreis von <b>${eur(o.price)}</b> (zusammen ${eur(qty * o.price)})${o0?.war ? ` bei ${esc(side === 'b' ? o0.war.bidderName : o0.bidderName)} andienen – eine Andienung beim anderen Bieter wird aufgehoben` : ' andienen'}.</p><p class="muted small">${o.partial ? `Teilangebot: In ${int(Math.max(0, o.daysLeft))} ${plural(Math.max(0, o.daysLeft), 'Handelstag', 'Handelstagen')} wird zum Angebotspreis zugeteilt – bei Überzeichnung nur anteilig, der Rest bleibt im Depot.` : o.mandatory ? `Pflichtangebot: Die Aktien werden in ${int(Math.max(0, o.daysLeft))} ${plural(Math.max(0, o.daysLeft), 'Handelstag', 'Handelstagen')} zum Angebotspreis ausgebucht (fehlt dem Bieter Geld, anteilig).` : `Gelingt die Übernahme (Erfolgschance ${frac(o.probability, 0)}), werden die Aktien in ${int(Math.max(0, o.daysLeft))} ${plural(Math.max(0, o.daysLeft), 'Handelstag', 'Handelstagen')} ausgebucht.`} Bis dahin kannst du die Andienung ändern oder zurückziehen.</p>`, ok: 'Andienen' });
    if (!ok) return;
  }
  try {
    const r = await request('tender', { symbol: sym, qty, side });
    toast(qty ? `${int((side === 'b' ? r.offer?.war?.myTender : r.offer?.myTender) ?? qty)} ${sym} zu ${eur(o?.price)} angedient.` : `Andienung für ${sym} zurückgezogen.`, 'ok', { title: o?.mandatory ? 'Pflichtangebot' : o?.partial ? 'Teilangebot' : 'Übernahmeangebot' });
    await loadCompany();
  } catch (err) { toast(err.message, 'err'); }
}

async function squeeze(btn) {
  const sym = btn.dataset.sym;
  const c = S.company;
  const q = c?.stake?.squeeze;
  if (!q?.ok) return;
  const b = q.basis ?? {};
  const rows = [
    ['Abfindung je Aktie', eur(q.price), `höchster Wert aus Angebotspreis${b.offer ? ` (${eur(b.offer)})` : ''}, Durchschnittskurs ${int(b.avgDays)} Handelstage (${eur(b.vwap)}), deinem höchsten Kaufpreis (${eur(b.maxPaid)}) und letztem Kurs (${eur(b.last)})`],
    ['Du zahlst an die übrigen Aktionäre', `<b class="down">−${eur(q.pay)}</b>`, `${int(q.others)} Aktien – auch Battle-Depots, Clan-Fonds und Rivalen; Leerverkäufer decken zum selben Preis ein`],
    ['Du bekommst gutgeschrieben', `<b class="up">+${eur(q.credit)}</b>`, `das ganze Unternehmen (${compact(q.shares)} Aktien) zum fairen Kurs von ${eur(q.ownPrice)}`],
    ['Netto auf dein Hauptdepot', `<b>${q.net >= 0 ? '+' : '−'}${eur(Math.abs(q.net))}</b>`, `deine ${int(q.qty)} Aktien werden damit ausgebucht`],
  ];
  const html = `<div class="sq-dlg">${art('coins', { cls: 'sq-dlg-art', label: '' })}
    <p class="warn"><b>Das kostet dich ${eur(q.pay)}</b> für die Abfindung der übrigen Aktionäre. Gegenüber dem fairen Kurs zahlst du einen Aufschlag von <b>${eur(Math.max(0, q.pay - q.others * q.ownPrice))}</b>.</p>
    <dl class="sq-rows">${rows.map(([k, v, d]) => `<div><dt>${esc(k)}</dt><dd>${v}<small class="muted">${esc(d)}</small></dd></div>`).join('')}</dl>
    <p class="small">${esc(c.name)} (${esc(sym)}) wird danach <b>endgültig von der Börse genommen</b> – Rückzug mit dem Grund „Squeeze-out durch dich“, öffentliche Meldung und Eintrag in der Firmenchronik. Das lässt sich nicht rückgängig machen.</p></div>`;
  if (!(await ask({ title: `Squeeze-out ${sym} verlangen?`, html, ok: 'Squeeze-out verlangen', danger: true, typed: sym }))) return;
  try {
    const r = await request('squeezeOut', { symbol: sym, ack: true });
    toast(`${c.name} gehört jetzt ganz dir und wurde von der Börse genommen. Netto ${r.squeeze?.own?.net >= 0 ? '+' : '−'}${eur(Math.abs(r.squeeze?.own?.net ?? 0))}.`, 'ok', { title: 'Squeeze-out vollzogen', art: 'trophy' });
    await loadCompany();
  } catch (err) { toast(err.message, 'err'); }
}

function updateSticky() {
  const t = ticker();
  if (!t) return;
  // abends/am Wochenende: Kurse des Market Makers statt des letzten Abschlusses
  const ev = eveOn(t) ? t.eve : null;
  setText($('#stBuy'), ev?.ask ? kurs(ev.ask) : t.ask ? kurs(t.ask) : kurs(t.last));
  setText($('#stSell'), ev?.bid ? kurs(ev.bid) : t.bid ? kurs(t.bid) : kurs(t.last));
}

// ================================================================ Init
export function initTrade(nav) {
  navigate = nav;
  $('#ticketCard').innerHTML = ticketHtml();
  // Handy: Kauf-Leiste ausblenden, solange das Orderticket selbst sichtbar ist (kein zweiter „Kaufen“-Knopf darüber)
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver((es) => { for (const e of es) document.body.classList.toggle('ticket-visible', e.isIntersecting); }, { rootMargin: '0px 0px -120px 0px', threshold: 0.25 }).observe($('#ticketCard'));
  }
  typeOptions();
  initMarketMap();
  chart = new CandleChart($('#chart'));
  initChartHub(chart, {
    request, toast, loggedIn, redraw: () => drawChart(), planCtx, applyPlan,
    bars: () => rangeBars(), warm: () => warmBars(), key: () => `${S.symbol}|${range}`,
    label: (b) => (range === '1T' ? time(b.t) : cd?.level === 'minute' ? `${barLbl(b.day, b.t)} ${time(b.t)}` : barLbl(b.day, b.ts)),
  });
  on('drawings', hubRemote);   // Linienalarm ausgelöst: neuer Stand der Zeichnungen
  // Vollbild: die ganze Chart-Karte (Zeitraum, Darstellung, Chart) über die Seite legen
  const fsCard = $('#chart').closest('.card');
  chartFs = fullscreen(fsCard, {
    onChange: (on) => {
      const b = $('#ccFsBtn');
      if (b) { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Vollbild beenden' : 'Vollbild'); b.title = on ? 'Vollbild beenden (Esc)' : 'Chart im Vollbild zeigen'; }
      if (on) $('#chart').focus({ preventScroll: true }); else b?.focus({ preventScroll: true });
      chart.redraw();
    },
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.cc-tools')) indMenu(false); }, { capture: true, passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#ccIndBtn')?.getAttribute('aria-expanded') === 'true') { e.preventDefault(); indMenu(false); $('#ccIndBtn').focus(); } }, true);
  $('#chartNote')?.insertAdjacentHTML('beforebegin', '<button type="button" class="btn ghost small trd-marks-btn" id="trdMarksBtn" data-act="trdMarks" aria-pressed="true" title="Eigene Käufe und Verkäufe sowie aktive Stops, Limits und Take-Profit im Chart zeigen" aria-label="Meine Trades" hidden><span class="tm-long">Meine </span>Trades</button>');
  // Anzeige-Zwischenkurse (Server: displayticks.js) – nur der Kurschart bewegt sich damit, alles andere zeigt echte Kurse
  on('px', (m) => { if (chart && m.s === S.symbol && stockShown()) chart.live(m.p); });
  on('fill', (m) => { if (m.symbol === myTr.sym) { clearTimeout(trTimer); trTimer = setTimeout(() => loadMyTrades(m.symbol), 800); } });
  drawChart();
  loadChart();
  const form = v('ticket');
  form.addEventListener('submit', submitOrder);
  v('oPrep')?.addEventListener('click', prepOrder);
  $('#sTabBody').addEventListener('submit', async (e) => {
    const f = e.target.closest('.ana-form');
    if (!f) return;
    e.preventDefault();
    const fd = new FormData(f);
    try {
      await request('analysisPost', { symbol: S.symbol, dir: fd.get('anaDir'), target: fd.get('anaTarget') || null, text: fd.get('anaText') });
      toast('Analyse veröffentlicht – abgerechnet wird nach Ablauf.', 'ok');
      f.reset();
      if (document.activeElement) document.activeElement.blur();
      loadAnalyses();
    } catch (err) { toast(err.message, 'err'); }
  });
  on('analysis', (m) => { if (m.symbol === S.symbol && stab === 'comments') loadAnalyses(); });
  on('_open', () => { if (anaCache?.failed) { anaCache = null; if (stab === 'comments') renderStabs(); } });
  // Einsteiger-Modus schon beim input-Ereignis übernehmen – sonst setzt updateTicket() den Schalter vor dem change-Ereignis zurück
  form.addEventListener('input', (e) => {
    if (e.target.closest('#psCalc')) { psInput(e.target); psRefresh(); return; }
    if (e.target.id === 'simpleToggle') { S.simple = e.target.checked; store.set('simple', S.simple); changed('simple'); return; }
    if (e.target.id === 'oTrigger') { e.target._auto = false; e.target._pct = null; }
    if (e.target.id === 'oTrigPct') { setTrigPct(val('oTrigPct')); return; }
    if (e.target.id === 'oPrice') e.target._auto = false;
    updateTicket();
  });
  form.addEventListener('change', (e) => {
    if (e.target.id === 'simpleToggle') return;
    if (e.target.closest('#psCalc')) { psInput(e.target); psRefresh(); return; }
    if (e.target.id === 'oType') { syncTicketDefaults(false); if (v('oTrigger')._auto) syncTicketDefaults(false); }
    updateTicket();
  });
  form.addEventListener('click', (e) => {
    const sd = e.target.closest('[data-side]');
    if (sd) { setSide(sd.dataset.side); return; }
    const vn = e.target.closest('[data-venue]');
    if (vn) { venue = vn.dataset.venue; updateTicket(); return; }
    const acc = e.target.closest('[data-acc]');
    if (acc) { setAccount(acc.dataset.acc); return; }
    const lb = e.target.closest('[data-lim]');
    if (lb) { setLimit(lb.dataset.lim); return; }
    const tp = e.target.closest('[data-trigpct]');
    if (tp) { setTrigPct(Number(tp.dataset.trigpct)); return; }
    const qf = e.target.closest('[data-qf]');
    if (qf) { quickQty(Number(qf.dataset.qf)); return; }
    if (e.target.closest('[data-ps="apply"]')) {
      const q = psApply();
      if (q) { v('oQty').value = String(q); updateTicket(); toast(`${int(q)} Stück übernommen – Ordertyp und Stop prüfen.`, 'ok'); }
    }
  });
  v('psCalc').addEventListener('toggle', () => psRefresh());
  $('#sTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-stab]');
    if (!b) return;
    stab = b.dataset.stab;
    if (STABS.includes(stab)) store.set('stockTab', stab);
    if (stab !== 'comments' && stab !== 'derivs' && !S.company) loadCompany();
    renderStabs();
  });
  $('#sTabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const tabs = $$('#sTabs [data-stab]');
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    n.focus(); n.click();
  });
  // Suche und Filter der Marktliste
  let qTimer = null;
  $('#mfQ')?.addEventListener('input', (e) => { clearTimeout(qTimer); const v = e.target.value; qTimer = setTimeout(() => setFilter({ q: v }), 120); });
  $('#mfQ')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; setFilter({ q: '' }); }
    // Enter: genau ein Treffer → direkt öffnen
    if (e.key === 'Enter') {
      const hits = filterTickers(S.tickers, { ...mf, q: e.target.value }, { watch: watchSet(), held: new Set(heldMap().keys()), sectorName });
      if (hits.length === 1) { e.target.blur(); selectSymbol(hits[0].symbol, { go: true }); }
    }
  });
  $('#mfSeg')?.addEventListener('change', (e) => setFilter({ seg: e.target.value }));
  $('#mfSec')?.addEventListener('change', (e) => setFilter({ sector: e.target.value }));
  $('#mfSort')?.addEventListener('change', (e) => setFilter({ sort: e.target.value }));
  $('#mlist').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-sym]');
    if (tr && !e.target.closest('[data-gl]') && !e.target.closest('.wl-btn')) selectSymbol(tr.dataset.sym, { go: true });
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act.startsWith('chart') && hubAct(act, a)) return;   // Zeichnen, Unterfenster, Planer, Rückblick (charthub.js)
    if (act === 'trdCap') { $('#sTabBody')?.classList.toggle(`cap-${a.dataset.cap}`); return; }
    if (act === 'stNewsAll') { newsAll = newsAll === S.symbol ? '' : S.symbol; renderStabs(); return; }
    if (act === 'mgrpAll') {
      const g = a.dataset.g;
      if (groupAll.has(g)) groupAll.delete(g); else groupAll.add(g);
      renderMarketList();
      return;
    }
    if (act === 'mgrp') {
      const g = a.dataset.g;
      if (groupClosed.has(g)) groupClosed.delete(g); else groupClosed.add(g);
      store.set('mgrpClosed', [...groupClosed]);
      renderMarketList();
      return;
    }
    if (act === 'tender') { tender(a); return; }
    if (act === 'campLaunch' || act === 'campPledge') { campaignAct(a, { request, toast, ask, reload: loadCompany }); return; }
    if (act === 'squeeze') { squeeze(a); return; }
    if (act === 'sym' && a.dataset.sym) { selectSymbol(a.dataset.sym, { go: true }); return; }
    if (act === 'watch') { toggleWatchSym(S.symbol); return; }
    if (act === 'wl') { toggleWatchSym(a.dataset.sym); return; }
    if (act === 'mseg') { setFilter({ seg: mf.seg === a.dataset.seg ? 'all' : a.dataset.seg }); return; }
    if (act === 'mfReset') { setFilter({ q: '', seg: 'all', sector: '', sort: 'std' }); return; }
    if (act === 'alert') { alertDialog(); return; }
    if (act === 'anaLike') {
      request('analysisLike', { id: a.dataset.id }).then((r) => { toast(r.analysis?.liked === false ? 'Bewertung zurückgenommen.' : 'Als hilfreich markiert.', 'ok'); loadAnalyses(); }, (err) => toast(err.message, 'err'));
      return;
    }
    if (act === 'bookPx') { if (v('oType').value !== 'limit' && v('oType').value !== 'stoplimit') v('oType').value = 'limit'; v('oPrice').value = dec(Number(a.dataset.px)); v('oPrice')._auto = false; updateTicket(); }
    else if (act === 'chartRange') {
      if (!RANGES.includes(a.dataset.range)) return;
      range = a.dataset.range;
      res = 0;
      store.set('chartRange', range);
      if (!cd || cd.range !== range || cd.symbol !== S.symbol) cd = null;
      drawChart();
      loadChart();
    } else if (act === 'trdMarks') {
      marksOn = !marksOn;
      store.set('trdChartMarks', marksOn);
      ovl.key = '';
      drawChart();
    } else if (act === 'chartStyle') {
      chartStyles[range] = CHART_STYLES.includes(a.dataset.style) ? a.dataset.style : 'candle';
      store.set('chartStyle', chartStyles);
      drawChart();
    } else if (act === 'chartInd') {
      const k = a.dataset.ind;
      if (!(k in chartInd)) return;
      chartInd[k] = !chartInd[k];
      store.set('chartInd', chartInd);
      drawChart();
    } else if (act === 'chartIndMenu') {
      indMenu(a.getAttribute('aria-expanded') !== 'true');
    } else if (act === 'chartFs') {
      chartFs?.toggle();
    } else if (act === 'quickSide') {
      setSide(a.dataset.side);
      v('ticket').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      // am Handy keine Tastatur aufklappen – Stückzahl per Schnellknopf oder Antippen wählen
      if (!coarse()) v('oQty').focus({ preventScroll: true });
    }
  });

  // Aktiensplit: Hinweis für alle, Chart und Firmendaten der offenen Aktie neu laden (Kurse wurden umgerechnet)
  on('split', (m) => {
    const rev = m.num < m.den, lbl = `${m.num}:${m.den}`;
    if (m.phase === 'announced') toast(`${esc(m.name)} kündigt ${rev ? 'eine Zusammenlegung' : 'einen Aktiensplit'} ${lbl} an.`, 'info', { title: rev ? 'Zusammenlegung' : 'Aktiensplit', html: true });
    else toast(`${logo(m.symbol, { size: 22 })} ${esc(m.name)}: ${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${lbl} ist wirksam. Neuer Kurs etwa ${eur(m.price)}.`, 'info', { title: rev ? 'Zusammenlegung' : 'Aktiensplit', html: true, ms: 6000 });
    if (m.symbol === S.symbol) { loadCompany(); if (m.phase === 'done') { S.candles = []; cd = null; resetFine(); loadChart(); } }
  });
  let lastDay = null;
  sub('market', () => { if (S.market?.day !== lastDay) { if (lastDay !== null) loadCompany(); lastDay = S.market?.day; } });
  sub('news', () => {
    const n = S.news[0];
    if (n && (n.symbol === S.symbol || n.affected?.includes(S.symbol)) && n.id !== lastNewsId) { lastNewsId = n.id; loadCompany(); }
  });
  sub('market', () => { if (stab === 'company' && S.company?.kind && S.company.kind !== 'stock' && S.company.symbol === S.symbol) renderStabs(); });
  sub('npcDesk', () => { if (stab === 'company') renderStabs(); });
  // Nur zeichnen, was zu sehen ist: In anderen Ansichten (Depot, Mein Tag …) ist der Handelsbereich ausgeblendet –
  // go() zeichnet beim Zurückwechseln alles neu. Am Handy zeigt „Markt“ nur die Liste, „Handel“ nur Aktie und Ticket.
  sub('market', () => {
    chartTick();
    if (listShown()) renderMarketList();
    // Market-Maker-Quote (t.eve) kommt mit dem Markt, nicht mit dem Orderbuch: Buch und Ticket aus demselben Stand zeichnen
    if (stockShown()) { renderStock(); updateTicket(); drawChart(); hubTick(); if (ticker()?.eve) renderBook(); }
    if (!v('oPrice').value || v('oPrice')._auto) syncTicketDefaults(false);
  });
  sub('account', () => { accPin = { acc: null, id: null }; });   // bewusst gewähltes Konto: neu festhalten (vor dem Neuzeichnen)
  sub('portfolio account profile government', () => { if (stockShown()) { updateTicket(); hubTick(); } if (listShown()) renderMarketList(); });
  sub('profile', () => hubReload());   // An- oder Abmeldung: Zeichnungen aus der richtigen Quelle laden
  sub('pending', renderMyOrders);
  sub('simple', () => { typeOptions(); updateTicket(); });
  syncTicketDefaults(true);
  setSide('buy');
}

export const tradeHooks = { onBook, renderMarketList, renderStock, renderBook, drawChart, renderStabs, updateTicket };
