// Depot: Kopf mit Depotwert und Kennzahlen (Kaufkraft, Erträge gesamt, Margin, Rang), Positionen nach Art gruppiert und
// sortierbar, Hebelprodukte, offene und bedingte Orders, danach Coach, Auswertung, Steuer und Journal (kompakt bzw.
// aufklappbar). Sprungziele: #dpHead, #dpPositions, #dpOrders.
import { emptyArt } from './art.js';
import { S, sub, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, ask, gl } from './ui.js';
import { prefill } from './trade.js';
import { pendingFor, pendingRowDepot } from './pending.js';
import { derivDepotHtml } from './derivs.js';
import { esc, $, int, num, kurs, eur, pct, chg, chgEur, frac, dirCls, countdown, now, when, dateY, patch, store, uid, plural } from './util.js';
import { logo } from './logos.js';
import { icon } from './icons.js';
import { coachCardHtml } from './coach.js';
import { incomeHtml, tradeJournalCardHtml, initTradeJournal } from './tradejournal.js';
import { onbBannerHtml } from './onboarding.js';
import { protectBtnHtml, stopChipHtml, initProtect } from './protect.js';
import { emptyDepotHint } from './battlewk.js';
import { posTag, markHint } from './offex.js';
import { accBandHtml, accTagHtml, accCls, ACC_KINDS } from './acct.js';   // Kontoband/-schild in der Kontofarbe
import { allocHtml, perfHtml, initDepotViz } from './viz/depotviz.js';   // Ring nach Branche/Klasse, Verlauf gegen den WIBO-10
import { wantSparks, sparkSvg, moversHtml, countEquity, resetCount } from './viz/depothead.js';   // Sparklines, Gewinner/Verlierer, zählender Depotwert
import { skelHtml } from './skel.js';   // Platzhalter beim Laden

const ACCS = ['main', 'battle', 'fund'];
// Gewähltes Depot (auch nach dem Neuladen). Ist es gerade nicht da (Battle/Fonds noch nicht geladen
// oder beendet), wird das Hauptdepot gezeigt, ohne die gespeicherte Wahl zu vergessen.
let wantAcc = ACCS.includes(store.get('depotAcc')) ? store.get('depotAcc') : 'main';
let depotAcc = 'main';
let journalOpen = false;
const ACC_LABEL = { main: 'Hauptdepot', battle: 'Battle-Depot', fund: 'Clan-Fonds' };

const STATUS = { open: 'offen', partial: 'teilausgeführt', queued: 'gesammelt (Auktion)', conditional: 'überwacht', pending: 'wartet auf Einstieg' };
const TYPE = { limit: 'Limit', market: 'Market', stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };
const TIFL = { day: 'Tag', gtc: 'GTC', gtd: 'GTD', ioc: 'IOC', fok: 'FOK' };

/** Steuer-Übersicht (Abgeltungsteuer): oben gezahlt, Freibetrag und latente Steuer, Töpfe und Regeln aufklappbar */
function taxHtml(p) {
  const t = p.tax;
  if (!t) return '';
  const h = '<h2 class="card-h"><span class="ch-t">Steuer</span></h2>';   // „?“ setzt help.js an die Überschrift
  if (!t.on) {
    const why = t.exempt === 'battle' ? 'Battle-Depots sind steuerfrei – im Duell zählt der reine Handelserfolg.'
      : t.exempt === 'fund' ? 'Der Clan-Fonds selbst zahlt keine Steuer. Versteuert wird beim Anleger: Gibt ein Mitglied Anteile mit Gewinn zurück, wird der Gewinn in seinem Hauptdepot besteuert.'
        : t.nextSeason ? 'Die Abgeltungsteuer ist eingeschaltet und gilt ab der nächsten Saison. In dieser Saison bleiben Gewinne steuerfrei.'
          : 'In dieser Saison gibt es keine Steuer auf Gewinne.';
    return `<div class="card dp-tax">${h}<div class="body"><p class="muted small dp-none">${why}</p></div></div>`;
  }
  const kp = (k, v, sub = '') => `<div class="td-kpi"><small>${k}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const rate = num(t.fullRate * 100, 3).replace(/0+$/, '').replace(/,$/, '');
  return `<div class="card dp-tax">${h}<div class="body">
    <div class="dp-kpis">
      ${kp('Gezahlt (Saison)', eur(t.paid), `einbehalten ${eur(t.withheld)} · erstattet ${eur(t.refunded)}`)}
      ${kp(`${gl('Sparerpauschbetrag', 'Freibetrag')} übrig`, eur(t.allowanceLeft), `von ${eur(t.allowance)}`)}
      ${kp('Latente Steuer', eur(t.latent), 'falls du jetzt alles verkaufst')}
    </div>
    <details class="tm-fold" data-k="dp-tax"><summary>Verlusttöpfe und Regeln <small class="muted">${rate} % auf Gewinne</small></summary><div class="tm-fold-b">
      <div class="dp-kpis">
        ${kp(`Aktien-${gl('Verlustverrechnungstopf', 'Verlusttopf')}`, eur(t.stockLossPot), 'nur mit Aktiengewinnen')}
        ${kp('Allgemeiner Verlusttopf', eur(t.generalLossPot), 'mit allen Erträgen')}
      </div>
      <p class="muted small">${gl('Abgeltungsteuer')}: ${num(t.rate * 100, 0)} % plus Solidaritätszuschlag = ${rate} % auf realisierte Gewinne, Dividenden, Kupons und Hebelprodukte – direkt beim Verkauf einbehalten. Verluste später in der Saison werden mit gezahlter Steuer verrechnet und erstattet. Saldo Aktien ${eur(t.stock)} · übrige Erträge ${eur(t.other)}. Die Saisonwertung rechnet mit dem Depotwert nach Steuern – samt der latenten Steuer auf Buchgewinne. So steht, wer Gewinne mitnimmt, nicht schlechter da als jemand, der sie nur liegen lässt.</p>
    </div></details>
  </div></div>`;
}

/** Zinsen auf dem Verrechnungskonto (interest.js): Sätze am Leitzins, Ertrag und Kosten der Saison, Erklärung aufklappbar */
function interestHtml(p) {
  const z = p.interest;
  if (!z || !z.on) return '';
  const h = '<h2 class="card-h"><span class="ch-t">Zinsen</span></h2>';
  const kp = (k, v, sub = '') => `<div class="td-kpi"><small>${k}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const pa = (x) => `${num(x * 100, 2)} %`;
  const open = z.accrued + z.accruedDebit > 0.005 ? ` · aufgelaufen ${eur(z.accrued - z.accruedDebit)}` : '';
  return `<div class="card dp-int">${h}<div class="body">
    <div class="dp-kpis">
      ${kp('Zinsertrag (Saison)', eur(z.earned), `Guthaben ${pa(z.creditRate)} p. a.${(z.rebateBase ?? 0) > 0 ? ` · Leerverkaufserlöse ${pa(z.rebateRate)}` : ''}`)}
      ${kp('Sollzinsen (Saison)', eur(z.paid), `${pa(z.debitRate)} p. a. auf ein Minus`)}
      ${kp('Laufend', `${eur(z.perYear)} p. a.`, `Gutschrift alle ${int(z.bookDays)} Handelstage${open}`)}
    </div>
    <details class="tm-fold" data-k="dp-int"><summary>So entstehen die Zinsen <small class="muted">Leitzins ${num(z.policyRate, 2)} %</small></summary><div class="tm-fold-b">
      <p class="muted small">Freies Guthaben (Bargeld ohne die als Sicherheit gebundenen Erlöse aus Leerverkäufen, jetzt ${eur(z.creditBase)}) bringt Zinsen wie Tagesgeld: Leitzins minus Abschlag, nie unter 0 %. Auf Erlöse aus Leerverkäufen (${eur(z.rebateBase)}) gibt es eine Zinsgutschrift knapp unter dem Leitzins; die Leihgebühr wird getrennt belastet. Ist das freie Guthaben im Minus (${eur(z.debitBase)}), kostet das Sollzinsen: Leitzins plus Aufschlag. Zinsen laufen täglich auf und werden alle ${int(z.bookDays)} Handelstage sowie zum Saisonende gebucht. Zinserträge sind Kapitalerträge und werden mit der ${gl('Abgeltungsteuer')} versteuert; Sollzinsen sind nicht abziehbar.</p>
    </div></details>
  </div></div>`;
}

/**
 * Inflation & Kaufkraft (kaufkraft.js, nur Hauptdepot): Preisanstieg seit dem Start des Depots, reale Rendite und was die
 * Teuerung dem Bargeld an Kaufkraft nimmt – seit dem Start und auf ein Spieljahr. Der Guthabenzins steht zum Vergleich daneben.
 */
function kaufkraftHtml(p) {
  const k = p.kind === 'main' ? p.kaufkraft : null;
  if (!k) return '';
  const cash = Math.max(0, p.cash ?? 0);
  const defl = k.priceChangePct < 0;
  const loss = (x) => (cash > 0 ? chgEur(-x) : '<span class="muted">–</span>');
  const z = p.interest?.on && p.interest.creditRate > 0 ? p.interest : null;
  const zYear = z ? Math.max(0, z.creditBase ?? 0) * z.creditRate : 0;
  const yearSub = k.yearBasis === 'hist' ? `im letzten Spieljahr (Preise ${pct(k.yearPriceChangePct)})` : `bei ${pct(k.inflationPct, 1)} Inflation p. a.`;
  const lead = cash <= 0
    ? 'Du hältst gerade kein Bargeld – die Teuerung trifft nur, was auf dem Konto liegt. Aktien, Anleihen und Rohstoffe können mit den Preisen mitwachsen.'
    : defl
      ? `Die Preise sind seit deinem Start gesunken (Deflation): Dein Bargeld von ${eur(cash, 0)} kann heute sogar etwas mehr kaufen.`
      : `Dein Bargeld von ${eur(cash, 0)} bleibt auf dem Konto gleich – die Preise steigen aber. Bei der aktuellen Teuerung kauft es in einem Spieljahr rund ${eur(Math.abs(k.cashLossYear), 0)} weniger${z ? `; der Guthabenzins von ${frac(z.creditRate, 2)} bringt dagegen etwa ${eur(zYear, 0)}` : ''}.`;
  return `<div class="card dp-infl"><h2 class="card-h"><span class="ch-t">Inflation &amp; Kaufkraft</span></h2><div class="body">
    <div class="dp-kpis">
      ${kpi('Preisniveau', pct(k.priceChangePct), 'seit deinem Start in die Saison')}
      ${kpi(gl('Reale Rendite'), chg(k.realReturnPct), `nominal ${pct(p.returnPct)}`)}
      ${kpi(gl('Kaufkraft', 'Kaufkraft des Bargelds'), loss(k.cashLossStart), cash > 0 ? 'seit deinem Start' : 'kein Bargeld')}
      ${kpi('Auf ein Spieljahr', loss(k.cashLossYear), cash > 0 ? yearSub : 'kein Bargeld')}
    </div>
    <p class="small dp-infl-lead">${lead}</p>
    <details class="tm-fold dp-infl-fold" data-k="dp-infl"><summary>So rechnet das Spiel <small class="muted">Inflation ${pct(k.inflationPct, 1)} p. a.</small></summary><div class="tm-fold-b">
      <p class="muted small">Der Preisindex der Welt wächst an jedem Handelstag mit der Inflation (auf das Spieljahr verteilt, wie die Kosten der Firmen). Die ${gl('Reale Rendite', 'reale Rendite')} teilt den Preisanstieg seit deinem Start heraus: (1 + Rendite) ÷ (1 + Preisanstieg) − 1. Die Ranglisten sortieren weiter nach der nominalen Wertung; unter „Real“ kannst du sie nach realer Rendite ansehen.</p>
      <p class="muted small">Kaufkraftverlust des Bargelds: Was dein heutiges Guthaben zum aktuellen Preisniveau weniger wert ist als zum Preisniveau beim Start bzw. vor einem Spieljahr. Ohne ein volles Spieljahr Verlauf rechnet das Spiel mit der aktuellen Inflationsrate hoch. Ein Minus auf dem Konto ist eine Schuld und verliert keine Kaufkraft. Sinken die Preise (Deflation), gewinnt Bargeld an Kaufkraft.</p>
    </div></details>
  </div></div>`;
}

// ---------------------------------------------------------------- Grafik: Kopfbereich, Aufteilung, Kacheln
const KIND_LABEL = { stock: 'Aktien', etf: 'ETFs', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };
const SEG_ORDER = ['cash', 'stock', 'etf', 'bond', 'commodity', 'fx', 'crypto', 'deriv', 'fund', 'firm', 'short'];

/**
 * Aufteilung des Depots nach Anlageklassen (Beträge als Absolutwerte, nur vorhandene Teile). Alles, was im Depotwert
 * steckt, gehört dazu – auch Clan-Fondsanteile und die Firmenbeteiligung (firmValue: Wert der Gründer- bzw.
 * Mitgründeranteile, bei Beteiligungen aus früheren Saisons nur die Veränderung seit Saisonbeginn).
 * minus: Abzüge, die im Ring nicht als Stück erscheinen (Short-Positionen, Saisonverlust der Firmenbeteiligung).
 */
/** Paket 10: Firmenbeteiligung einer nicht notierten Firma nach einer Wertminderung des Firmenwerts (Server: firm.softOf) */
function firmSoftHtml(p) {
  const x = p.firmSoft;
  if (!x || !(x.mine > 0)) return '';
  return `<p class="muted small dp-soft" id="dpFirmSoft">Firmenbeteiligung ${esc(x.name)}: Nach der Wertminderung des Firmenwerts sind ${eur(x.mine, 0)} davon noch nicht in deinem Anteilswert enthalten. Das baut sich über ${int(x.q)} Quartalsabschlüsse ab (noch ${int(x.left)}), dann ist die Wertminderung ganz enthalten.</p>`;
}
function allocation(p) {
  const sum = Object.fromEntries(SEG_ORDER.map((k) => [k, 0]));
  sum.cash = Math.max(0, p.cash ?? 0);
  for (const x of p.positions ?? []) {
    const v = Math.abs(x.value ?? 0);
    if (x.short) { sum.short += v; continue; }
    const k = S.tickerMap?.get(x.symbol)?.kind ?? 'stock';
    sum[KIND_LABEL[k] ? k : 'stock'] += v;
  }
  sum.deriv = Math.max(0, p.derivValue ?? 0);
  sum.fund = Math.max(0, p.fundValue ?? 0);
  sum.firm = Math.max(0, p.firmValue ?? 0);
  const total = SEG_ORDER.reduce((a, k) => a + sum[k], 0);
  const minus = 2 * sum.short + Math.max(0, -(p.firmValue ?? 0));
  return { total, minus, segs: SEG_ORDER.filter((k) => sum[k] > 0.005).map((k) => ({ k, v: sum[k], f: total ? sum[k] / total : 0 })) };
}

/** Wertverlauf als Fläche (Punkte: Depotwert je Handelsschluss, dazu der aktuelle Wert) */
function sparkHtml(p) {
  const h = p.eqHist ?? [];
  if (!h.length) return '';
  const vals = [...(h.length < 120 ? [p.startCash] : []), ...h, p.equity].filter(Number.isFinite);
  if (vals.length < 2 || Math.max(...vals) - Math.min(...vals) < 0.005) return '';   // flache Linie sagt nichts
  const W = 300, H = 84, pad = 6;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(hi - lo, Math.abs(hi) * 0.004, 1);
  lo -= span * 0.08; hi += span * 0.08;
  const X = (i) => (i / (vals.length - 1)) * W;
  const Y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (H - 2 * pad);
  const pts = vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  const up = vals.at(-1) >= vals[0];
  const id = uid('dpg');
  const base = p.startCash >= lo && p.startCash <= hi ? `<path class="dp-spark-base" d="M0 ${Y(p.startCash).toFixed(1)}H${W}"/>` : '';
  // Handelstage: ein Punkt je Handelsschluss, dazu der laufende Tag, solange die Börse heute noch nicht geschlossen hat
  // (gleiche Zählung wie der Saisonrückblick – der aktuelle Stand am Wochenende ist kein eigener Handelstag)
  const days = h.length + (['preopen', 'opening', 'continuous', 'closing'].includes(S.market?.phase) ? 1 : 0);
  const dayTxt = `${int(days)} Handelstag${days === 1 ? '' : 'e'}`;
  const label = `Depotwert-Verlauf über ${dayTxt}: von ${eur(vals[0], 0)} auf ${eur(vals.at(-1), 0)}`;
  return `<figure class="dp-spark ${up ? 'up' : 'down'}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}" focusable="false">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      ${base}<path d="M0,${H} L${pts.join(' L')} L${W},${H}Z" fill="url(#${id})"/>
      <polyline class="dp-spark-l" points="${pts.join(' ')}"/>
    </svg>
    <figcaption class="muted small"><span>Verlauf · ${dayTxt}</span><span class="num">Tief ${eur(Math.min(...vals), 0)} · Hoch ${eur(Math.max(...vals), 0)}</span></figcaption>
  </figure>`;
}

/** Kennzahl im Kopf (gleiches Muster wie „Mein Tag“: .td-kpi) */
const kpi = (k, v, sub = '', cls = '') => `<div class="td-kpi${cls ? ` ${cls}` : ''}"><small>${k}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;

function rankKpi(p) {
  if (p.kind !== 'main') return '';
  if (!p.rank) return kpi('Rang', '<span class="muted">–</span>', `ab ${int(p.minTradesRanked)} Trades (${int(p.trades)} bisher)`);
  const r = p.rank.rank;
  return kpi('Rang', `<span class="dp-rank-n">${int(r)}.</span> <small class="muted">von ${int(p.rank.of)}</small>`, '', `dp-rank-k${r <= 3 ? ` r${r}` : ''}`);
}

/** Margin-Auslastung als Kennzahl mit kleinem Balken (nur mit Short-Positionen oder Auslastung) */
function marginKpi(p, usage) {
  if (!(usage > 0.0005 || (p.shortValue ?? 0) > 0)) return '';
  const lvl = usage >= 0.8 ? 'red' : usage >= 0.5 ? 'yellow' : 'green';
  const word = { green: 'entspannt', yellow: 'erhöht', red: 'kritisch' }[lvl];
  const w = Math.max(0, Math.min(1, usage)) * 100;
  return `<div class="td-kpi dp-margin-k m-${lvl}${lvl === 'red' ? ' urgent' : ''}"><small>${gl('Margin')}-Auslastung</small><b><span class="dp-mk-v">${frac(usage, 0)}</span> <small class="dp-margin-w">${word}</small></b>
    <div class="dp-mbar" role="progressbar" aria-label="Margin-Auslastung" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}"><div style="width:${w.toFixed(1)}%"></div><i style="left:50%"></i><i style="left:80%"></i></div></div>`;
}

/** Schmaler G/V-Balken (Mitte = 0, voll bei ±40 %) */
function pnlBar(x) {
  const v = Math.max(-1, Math.min(1, (x.pnlPct ?? 0) / 40));
  const w = Math.abs(v) * 50;
  return `<span class="dp-pbar ${v >= 0 ? 'up' : 'down'}" aria-hidden="true"><i style="left:${(v >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${Math.max(w, 1).toFixed(1)}%"></i></span>`;
}

// ---------------------------------------------------------------- Positionen: Gruppen, Sortierung, Kürzen
const GROUPS = [['stock', 'Aktien'], ['etf', 'ETFs & Fonds'], ['bond', 'Anleihen'], ['other', 'Rohstoffe, Devisen & Krypto'], ['short', 'Short']];
const groupOf = (x) => {
  if (x.short) return 'short';
  const k = S.tickerMap?.get(x.symbol)?.kind ?? 'stock';
  return k === 'etf' || k === 'bond' ? k : k === 'stock' ? 'stock' : 'other';
};
const SORTS = { value: ['Wert', (a, b) => Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0)], pnl: ['G/V', (a, b) => (b.pnlPct ?? 0) - (a.pnlPct ?? 0)], day: ['Heute', (a, b) => (b.dayChange ?? 0) - (a.dayChange ?? 0)], sym: ['A–Z', (a, b) => a.symbol.localeCompare(b.symbol)] };
let sortKey = SORTS[store.get('depotSort')] ? store.get('depotSort') : 'value';
/** Wie viele Positionen bzw. Orders je Gruppe sofort sichtbar sind; der Rest hinter „Alle N anzeigen“ */
const CAP = 8;
const expanded = new Set();
/** sichtbarer Teil einer Liste (nie nur einen einzelnen Eintrag verstecken) und Knopf „Alle N anzeigen“ */
function capped(list, k, cap = CAP) {
  const open = expanded.has(k);
  const shown = open || list.length <= cap + 1 ? list : list.slice(0, cap);
  const more = list.length > cap + 1
    ? `<button type="button" class="td-more" data-act="dpMore" data-k="${esc(k)}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, more };
}

function positionsHtml(p, pos) {
  const tkOf = (sym) => S.tickers?.find((t) => t.symbol === sym);   // Indikation / außerbörslich (offex.js)
  const eqBase = Math.max(1, Math.abs(p.equity ?? 0));
  const splitChip = (x) => (x.split ? ` <span class="badge-s split-chip" title="${x.split.reverse ? 'Aktien zusammengelegt' : 'Aktiensplit'} ${esc(x.split.label)}: Stückzahl und Einstand wurden umgerechnet, der Wert ist gleich geblieben.">${x.split.reverse ? 'Zusammengelegt' : 'Split'} ${esc(x.split.label)}</span>` : '');
  const acts = (x, pre) => `<button type="button" class="btn ghost small" data-act="posTrade" data-sym="${esc(x.symbol)}">Handeln</button><button type="button" class="btn ghost small" data-act="posClose" data-sym="${esc(x.symbol)}" data-qty="${x.qty}" data-k="${pre}close-${esc(x.symbol)}">${x.short ? 'Eindecken' : 'Verkaufen'}</button>`;
  const share = (x) => `${frac(Math.abs(x.value) / eqBase, 1)} vom Depot`;
  const row = (x) => `<tr${x.short ? ' class="is-short"' : ''}>
    <td><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 26 })}<b>${esc(x.symbol)}</b></button>${x.short ? ' <span class="badge-s short">Short</span>' : ''}${splitChip(x)}${stopChipHtml(x, p)}</td>
    <td class="num">${int(x.qty)}</td><td class="num">${num(x.avgCost)}</td><td class="num">${kurs(x.last)}${posTag(tkOf(x.symbol))}${markHint(x)}${x.short ? `<small class="block muted">Leihzins ${frac(x.borrowRate, 1)}</small>` : ''}</td>
    <td class="dp-slc">${sparkSvg(x.symbol, x.last, { short: x.short })}</td>
    <td class="num">${eur(x.value)}<small class="block muted">${share(x)}</small></td><td class="num dp-pnl">${chgEur(x.pnl)}<small class="block">${chg(x.pnlPct)}</small>${pnlBar(x)}</td>
    <td class="num">${chg(x.dayChange)}</td>
    <td><div class="row-actions">${acts(x, '')}${protectBtnHtml(x, p, depotAcc)}</div></td></tr>`;
  // Handy: Positionen als Karten statt breiter Tabelle (per CSS umgeschaltet)
  const card = (x) => `<li class="dp-pc${x.short ? ' is-short' : ''}">
    <div class="dp-pc-top"><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 30 })}<b>${esc(x.symbol)}</b></button>${x.short ? '<span class="badge-s short">Short</span>' : ''}${splitChip(x)}${stopChipHtml(x, p)}
      <span class="dp-pc-val"><b class="num">${eur(x.value)}</b><span class="num dp-pc-pnl">${chgEur(x.pnl)} <small>${chg(x.pnlPct)}</small></span></span></div>
    <div class="dp-pc-mid"><span class="muted small num">${int(x.qty)} St. · Ø ${num(x.avgCost)} → ${kurs(x.last)}${posTag(tkOf(x.symbol))}${markHint(x)}</span><span class="dp-pc-sl">${sparkSvg(x.symbol, x.last, { w: 64, h: 22, short: x.short })}<span class="small num">heute ${chg(x.dayChange)}</span></span></div>
    ${pnlBar(x)}
    <div class="dp-pc-bot"><span class="muted small" title="${share(x)}">${frac(Math.abs(x.value) / eqBase, 1)} Anteil${x.short ? ` · Leihzins ${frac(x.borrowRate, 1)}` : ''}</span><span class="row-actions">${acts(x, 'm')}${protectBtnHtml(x, p, depotAcc)}</span></div></li>`;
  const cmp = SORTS[sortKey][1];
  const groups = GROUPS.map(([k, label]) => ({ k, label, list: pos.filter((x) => groupOf(x) === k).sort(cmp) })).filter((g) => g.list.length);
  const one = groups.length === 1 && groups[0].k === 'stock';   // nur Aktien: keine Gruppenzeile nötig
  const gHead = (g) => `${esc(g.label)} <span class="dp-gn">${int(g.list.length)}</span><span class="dp-gv num">${eur(g.list.reduce((a, x) => a + (x.value ?? 0), 0), 0)}</span>`;
  let rows = '', cards = '';
  for (const g of groups) {
    const { shown, more } = capped(g.list, `pos-${g.k}`);
    if (!one) { rows += `<tr class="dp-gh"><th colspan="9" scope="colgroup">${gHead(g)}</th></tr>`; cards += `<li class="dp-gh">${gHead(g)}</li>`; }
    rows += shown.map(row).join('');
    cards += shown.map(card).join('');
    if (more) { rows += `<tr class="dp-more-r"><td colspan="9">${more}</td></tr>`; cards += `<li class="dp-more-r">${more}</li>`; }
  }
  return `<ul class="dp-cards" aria-label="Positionen">${cards}</ul><table class="dp-ptable"><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Ø Einstand</th><th class="num">Kurs</th><th class="dp-slc">Verlauf</th><th class="num">Wert</th><th class="num">G/V</th><th class="num">Heute</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ---------------------------------------------------------------- Orders: offene und bedingte als eine Liste
const side = (s) => `<span class="${s === 'buy' ? 'up' : 'down'}">${s === 'buy' ? '▲ Kauf' : '▼ Verkauf'}</span>`;
const ordLi = (o) => `<li class="dp-or">
  <span class="dp-or-t"><b>${esc(o.symbol)}</b> ${side(o.side)} <span class="dp-or-ty">${esc(TYPE[o.type] ?? o.type)}${o.peak ? ` · Iceberg ${int(o.peak)}` : ''}${o.bracket ? ' · Bracket' : ''}</span></span>
  <span class="dp-or-m"><span class="num">${o.price ? `Limit ${kurs(o.price)}` : 'Market'}</span> · <span class="num">${int(o.filled)} von ${int(o.qty)} St. ausgeführt</span> · ${esc(TIFL[o.tif] ?? o.tif ?? '')}${o.expireAt && o.tif === 'gtd' ? ` bis ${dateY(o.expireAt)}` : ''} <span class="badge-s ${o.status === 'queued' ? 'auction' : ''}">${esc(STATUS[o.status] ?? o.status)}</span></span>
  <button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(o.id)}" data-k="cx-${esc(o.id)}" aria-label="Order ${esc(o.id)} stornieren">Stornieren</button></li>`;
const condLi = (c) => `<li class="dp-or">
  <span class="dp-or-t"><b>${esc(c.symbol)}</b> ${side(c.side)} <span class="dp-or-ty">${esc(c.label ?? TYPE[c.type])}${c.oco ? ` · ${gl('OCO')}` : ''}${c.parent ? ' · Bracket' : ''}</span></span>
  <span class="dp-or-m"><span class="num">Auslöser ${kurs(c.trigger)}</span>${c.trailPct ? ` (${num(c.trailPct * 100, 1)} % Abstand)` : ''}${c.limit ? ` · <span class="num">Limit ${kurs(c.limit)}</span>` : ''} · <span class="num">${int(c.qty)} St.</span> <span class="badge-s">${esc(STATUS[c.status] ?? c.status)}</span></span>
  <button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(c.id)}" data-k="cx-${esc(c.id)}" aria-label="Bedingte Order ${esc(c.id)} löschen">Löschen</button></li>`;

function ordersHtml(p) {
  const open = [...pendingFor(depotAcc, p).map(pendingRowDepot), ...(p.orders ?? []).map(ordLi)];
  const cond = (p.cond ?? []).map(condLi);
  if (!open.length && !cond.length) return emptyArt('scroll', 'Limit-, Stop- und Trailing-Orders erscheinen hier, bis sie ausgeführt oder gelöscht sind.', { title: 'Keine offenen Orders', size: 'sm', cls: 'dp-none' });
  const part = (k, label, list) => {
    if (!list.length) return '';
    const { shown, more } = capped(list, `ord-${k}`, 6);
    return `<h3 class="dp-sh">${label} <span class="dp-gn">${int(list.length)}</span></h3><ul class="dp-olist">${shown.join('')}</ul>${more}`;
  };
  return part('open', 'Offen', open) + part('cond', 'Bedingt <small class="muted">(Stop, Take-Profit, Trailing, OCO)</small>', cond);
}

/** wichtigster Hinweis des Coaches (Stufe „Achtung“): steht als Zeile im Kopf und deshalb nicht noch einmal in der Coach-Karte */
const headTip = (p) => (p.kind === 'main' && S.coach?.enabled ? (S.coach.tips ?? []).find((x) => x.level === 'warn') ?? null : null);
/** Zeile im Kopf; Erklären öffnet den Coach */
function nextHintHtml(p) {
  const t = headTip(p);
  if (!t) return '';
  return `<div class="td-next dp-next urgent"><span class="td-next-k">${icon('warn', { size: 16 })} Coach-Hinweis</span>
    <span class="td-next-t"><b>${esc(t.title)}</b><span class="muted small">${esc(t.text)}</span></span>
    <button type="button" class="btn ghost small" data-act="coachTip" data-tip="${esc(t.id)}" data-k="hct-${esc(t.id)}" aria-label="Erklären: ${esc(t.title)}">Erklären</button></div>`;
}

function render() {
  const el = $('#v-depot');
  if (!loggedIn()) { patch(el, '<div class="card page"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um dein Depot zu sehen. Jeder startet mit Spielgeld.</p></div></div>'); return; }
  depotAcc = (wantAcc === 'battle' && !S.battlePortfolio) || (wantAcc === 'fund' && !S.fundPortfolio) ? 'main' : wantAcc;
  const p = depotAcc === 'battle' ? S.battlePortfolio : depotAcc === 'fund' ? S.fundPortfolio : S.portfolio;
  if (!p) { patch(el, `<div class="page dp">${skelHtml('page', { n: 5, label: 'Dein Depot wird geladen …' })}</div>`); return; }
  const usage = p.marginUsage ?? 0;
  const warn = [];
  if (p.locked) warn.push('<div class="banner-in down-b" role="alert"><b>Depot gesperrt:</b> Das Eigenkapital ist negativ. Nur das Abbauen von Positionen ist erlaubt – ggf. hilft ein Nachschuss durch die Spielleitung.</div>');
  if (usage >= 0.8) warn.push(`<div class="banner-in down-b" role="alert"><b>Margin kritisch (${frac(usage, 0)}):</b> Ab 100 % droht die Zwangsglattstellung. Short-Positionen reduzieren oder Liquidität erhöhen.</div>`);
  else if (usage >= 0.5) warn.push(`<div class="banner-in">Margin-Auslastung ${frac(usage, 0)} – behalte deine ${gl('Leerverkauf', 'Short-Positionen')} im Blick.</div>`);
  for (const r of p.recalls ?? []) warn.push(`<div class="banner-in down-b" role="alert"><b>Rückruf ${esc(r.symbol)}:</b> Leihgeber fordern Aktien zurück. Short-Position bis <b>${when(r.deadline)}</b> (noch <span class="cd" data-until="${r.deadline}">${countdown(r.deadline - now())}</span>) auf höchstens ${int(r.targetShort)} St. reduzieren, sonst wird zwangsweise eingedeckt.</div>`);

  const pos = p.positions ?? [];
  const nOrd = (p.orders?.length ?? 0) + (p.cond?.length ?? 0);
  const comp = p.compliance;
  // Fußzeile des Kopfs: seltener gebrauchte Zahlen in einer Zeile
  const foot = [`${int(p.trades)} ${plural(p.trades, 'Trade', 'Trades')}`, (p.borrowAccrued ?? 0) > 0.005 ? `Leihgebühren ${eur(p.borrowAccrued)}` : '',
    (p.shortValue ?? 0) > 0 ? `Long ${eur(p.longValue, 0)} · Short ${eur(p.shortValue, 0)} · Short-Kapazität ${eur(p.shortCapacity, 0)}` : '',
    comp && (comp.cases || comp.fines) ? `Börsenaufsicht: ${int(comp.cases)} Verfahren · ${int(comp.warnings)} ${plural(comp.warnings, 'Verwarnung', 'Verwarnungen')} · ${int(comp.fines)} ${plural(comp.fines, 'Bußgeld', 'Bußgelder')}, gesamt ${eur(comp.finedTotal)}` : ''].filter(Boolean);
  const rules = [p.rules?.symbols ? `Battle-Regel: nur ${esc(p.rules.label ? `${p.rules.label} (${p.rules.symbols.join(', ')})` : p.rules.symbols.join(', '))} handelbar.` : '',
    p.rules?.noShort ? `${p.kind === 'fund' ? 'Fonds-Regel' : 'Battle-Regel'}: keine Leerverkäufe.` : '', p.rules?.noLever ? 'Battle-Regel: keine Hebelprodukte.' : ''].filter(Boolean);
  const sortSeg = pos.length > 1 ? `<span class="seg w-auto mini dp-sort" role="group" aria-label="Positionen sortieren nach">${Object.entries(SORTS).map(([k, [l]]) => `<button type="button" data-act="dpSort" data-s="${k}" aria-pressed="${sortKey === k}">${l}</button>`).join('')}</span>` : '';
  patch(el, `<div class="page dp">
    ${S.battlePortfolio || S.fundPortfolio ? `<div class="seg w-auto acc-seg" role="group" aria-label="Depot wählen">${['main', S.battlePortfolio ? 'battle' : null, S.fundPortfolio ? 'fund' : null].filter(Boolean).map((k) => `<button type="button" data-act="depotAcc" data-acc="${k}" class="${accCls(k)}" aria-pressed="${depotAcc === k}">${icon(ACC_KINDS[k].icon, { size: 15 })}${ACC_LABEL[k]}</button>`).join('')}</div>` : ''}
    ${depotAcc !== 'main' ? accBandHtml(depotAcc, { lead: 'Du bist im' }) : ''}
    ${p.kind === 'main' && p.fundValue ? `<p class="muted small">Im Depotwert enthalten: Clan-Fondsanteile ${eur(p.fundValue)} (<button type="button" class="linkish" data-act="view" data-view="clans">Clans &amp; Fonds</button>). Kaufkraft und Margin beziehen sich nur auf das Hauptdepot.</p>` : ''}
    ${p.kind === 'fund' ? `<p class="muted small">Clan-Fonds: NAV ${num(p.nav)} € je Anteil (${chg(p.returnPct)} seit Auflage) · ${num(p.totalUnits, 2)} Anteile im Umlauf. Nur Long-Positionen.</p>` : ''}
    ${warn.join('')}
    ${p.kind === 'main' ? onbBannerHtml() : ''}
    ${depotAcc === 'battle' ? emptyDepotHint(p, S.battle ?? S.battles?.active) : ''}
    <div class="card dp-hero acc-card ${accCls(depotAcc)}" id="dpHead"><div class="body">
      <div class="dp-hero-main">
        <small class="dp-eq-l">Depotwert ${accTagHtml(depotAcc)}</small>
        <div class="dp-eq num">${eur(p.equity)}</div>
        <div class="dp-chips"><span class="dp-chip ${dirCls(p.dayPnL)}" title="${p.daySince === 'close' ? 'Veränderung seit dem letzten Handelsschluss (heute ist kein Handelstag)' : 'Veränderung seit Beginn des Handelstags'}"><small>${p.daySince === 'close' ? 'Seit Schluss' : 'Heute'}</small>${chgEur(p.dayPnL)} <small class="num">(${pct(p.dayPnLPct)})</small></span><span class="dp-chip ${dirCls(p.returnPct)}"><small>Rendite</small> ${chg(p.returnPct)}</span>${p.kind === 'main' && p.kaufkraft ? `<span class="dp-chip ${dirCls(p.kaufkraft.realReturnPct)}" title="Reale Rendite: nach Abzug des Preisanstiegs seit deinem Start (${pct(p.kaufkraft.priceChangePct)})"><small>Real</small> ${chg(p.kaufkraft.realReturnPct)}</span>` : ''}</div>
        ${perfHtml(p, render) || sparkHtml(p)}
      </div>
      ${allocHtml(p, allocation(p))}
      ${firmSoftHtml(p)}
      ${moversHtml(p)}
      <div class="dp-kpis">
        ${kpi(gl('Kaufkraft'), eur(p.available), `Bargeld ${eur(p.cash)}`)}
        ${kpi('Erträge gesamt', chgEur(p.realized), `Gebühren ${eur(p.fees)}`)}
        ${marginKpi(p, usage)}
        ${rankKpi(p)}
      </div>
      ${incomeHtml(p)}
      <div class="dp-foot"><span class="muted small">${foot.join(' · ')}</span>${p.kind === 'main' ? `<button type="button" class="btn ghost small" data-act="seasonReview" title="Zwischenstand: Rendite gegen den WIBO-10, bester Trade, Platz und deine Titel">${icon('season', { size: 15 })} Saisonrückblick</button>` : ''}</div>
      ${rules.length ? `<p class="muted small dp-rules">${rules.join(' ')}</p>` : ''}
      ${nextHintHtml(p)}
    </div></div>
    <div class="card dp-pos" id="dpPositions"><h2 class="card-h"><span class="ch-t">Positionen <span class="dp-gn">${int(pos.length)}</span></span>${sortSeg ? ` <span class="ch-acts">${sortSeg}</span>` : ''}</h2><div class="body flush scroll-x">
      ${pos.length ? positionsHtml(p, pos)
        : emptyArt('briefcase', `Wähle im Markt einen Wert und kaufe deine ersten Stücke – außerhalb der Handelszeit wird die Order für die nächste Auktion gesammelt.${p.kind === 'main' ? ` Für die Rangliste brauchst du mindestens ${int(S.leaderboard?.minTrades ?? 5)} Trades.` : ''}`, { title: 'Dein Depot ist noch leer', size: 'sm', btn: '<button type="button" class="btn small" data-act="view" data-view="handeln">Zum Handel</button><button type="button" class="btn ghost small" data-act="view" data-view="termine">Morgenbriefing lesen</button>' })}
    </div></div>
    ${derivDepotHtml(p)}
    <div class="card dp-ord" id="dpOrders"><h2 class="card-h"><span class="ch-t">Offene Orders <span class="dp-gn">${int(nOrd)}</span></span>${nOrd ? ' <span class="ch-acts"><button type="button" class="btn ghost small" data-act="cancelAll">Alle stornieren</button></span>' : ''}</h2><div class="body">
      ${ordersHtml(p)}
    </div></div>
    ${p.kind === 'main' ? coachCardHtml({ skip: headTip(p)?.id }) : ''}
    ${p.kind === 'main' ? tradeJournalCardHtml() : ''}
    ${taxHtml(p)}
    ${interestHtml(p)}
    ${kaufkraftHtml(p)}
    ${p.kind === 'main' ? `<div class="card dp-journal"><h2 class="card-h"><span class="ch-t">Journal</span> <span class="ch-acts"><button type="button" class="btn ghost small" data-act="journal" aria-expanded="${journalOpen}">${journalOpen ? 'Aktualisieren' : 'Anzeigen'}</button></span></h2><div class="body" id="journalBody">${journalOpen ? journalHtml() : '<p class="muted small dp-none">Alle Ausführungen, Gebühren und Kennzahlen dieser Saison.</p>'}</div></div>` : ''}
  </div>`, { morph: true }); // laufende Kurse: nur geänderte Zahlen nachziehen, nicht die ganze Seite
  if (lastAcc !== depotAcc) { lastAcc = depotAcc; resetCount(); }
  countEquity(el.querySelector('.dp-eq'), p.equity);
  if (pos.length) wantSparks(pos.map((x) => x.symbol), render);
}
let lastAcc = '';

function journalHtml() {
  const j = S.journal;
  if (!j) return skelHtml('list', { n: 4, label: 'Journal wird geladen …' });
  const s = j.stats ?? {};
  const KIND = { deriv: 'Hebelprodukt', derivExpiry: 'Fälligkeit', derivKO: 'Knock-out', derivSeason: 'Saisonende', trade: 'Trade', auction: 'Auktion', evening: 'Abendhandel', ipo: 'Börsengang (Zuteilung)', dividend: 'Dividende', fine: 'Bußgeld', borrow: 'Leihgebühr', admin: 'Spielleitung', liquidation: 'Zwangsglattstellung', fund: 'Clan-Fonds', fundfee: 'Fondsgebühr', fundclose: 'Fondsauflösung', tax: 'Steuer', tender: 'Andienung', delist: 'Börsenrückzug (Abfindung)', default: 'Anleihe ausgefallen (Restwert)', maturity: 'Anleihe fällig (Rückzahlung)', derivDelist: 'Abrechnung (Basiswert eingestellt)', split: 'Aktiensplit', spinoff: 'Abspaltung (Einbuchung, steuerfrei)', spinoffCash: 'Abspaltung (Bruchteil bar)', merger: 'Fusion (Umtausch, steuerfrei)', mergerCash: 'Fusion (Bruchteil bar)', firm: 'Spielerfirma', pact: 'Stimmpakt (Kaution)', firmbond: 'Firmenanleihe', coupon: 'Kupon', lobby: 'Lobbyarbeit', party: 'Partei', campaign: 'Aktionärskampagne (Kosten)' };
  const SIDE = { buy: '▲ Kauf', sell: '▼ Verkauf', fee: 'Gebühr', deposit: 'Einzahlung', withdraw: 'Belastung', invest: 'Fonds-Einzahlung', redeem: 'Fonds-Rückgabe', tax: 'Steuer einbehalten', taxrefund: 'Steuer erstattet',
    div: 'Ausschüttung', coupon: 'Kupon', found: 'Firmengründung (Einlage)', join: 'Einstieg als Mitgründer', stakeBuy: 'Anteile gekauft', stakeSell: 'Anteile verkauft', payout: 'Auszahlung', pay: 'Zahlung' };
  const kindOf = (r) => (r.kind === 'evening' && r.venue === 'weekend' ? 'Wochenendhandel' : KIND[r.kind] ?? 'Sonstiges');
  const { shown, more } = capped(j.rows ?? [], 'journal', 15);
  return `<div class="dp-kpis dp-jkpis">
      ${kpi('Geschlossene Trades', int(s.closedTrades), 'Teilausführungen einer Order = 1 Trade')}
      ${kpi('Trefferquote', frac(s.winRate, 0))}
      ${kpi('Ø Gewinn / Verlust', `<span class="up">${eur(s.avgWin)}</span>`, `<span class="down">${eur(s.avgLoss)}</span>`)}
      ${kpi('Bester / Schlechtester', chgEur(s.best ?? 0), chgEur(s.worst ?? 0))}
      ${kpi('Gebühren gesamt', eur(S.portfolio?.fees ?? 0), 'Einzelbeträge unten auf Cent gerundet')}
      ${kpi('Profit-Faktor', s.profitFactor === null || s.profitFactor === undefined ? '–' : num(s.profitFactor, 2))}
    </div>
    ${j.rows?.length ? `<ul class="dp-jlist" aria-label="Journal">${shown.map((r) => journalCardHtml(r, kindOf(r), SIDE)).join('')}</ul><div class="scroll-x dp-jtable"><table><thead><tr><th>Zeit</th><th>Art</th><th>Wert</th><th>Seite</th><th class="num">Stück</th><th class="num">Preis</th><th class="num">Gebühr</th><th class="num">Realisiert</th><th>Depot</th></tr></thead><tbody>
      ${shown.map((r) => `<tr><td>${when(r.ts)}</td><td>${esc(kindOf(r))}</td><td>${journalSym(r)}</td><td>${esc(SIDE[r.side] ?? r.side)}</td><td class="num">${r.qty ? int(r.qty) : ''}</td><td class="num">${r.price ? num(r.price) : ''}</td><td class="num">${num(r.fee)}</td><td class="num">${r.realized ? chgEur(r.realized) : ''}</td><td>${journalAcc(r)}</td></tr>`).join('')}</tbody></table></div>${more}`
      : emptyArt('book', 'Noch keine Einträge in dieser Saison.', { size: 'sm', cls: 'dp-none' })}`;
}

const journalSym = (r) => (r.kind === 'delist' || (r.kind === 'merger' && S.tickerMap && !S.tickerMap.has(r.symbol)) ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(r.symbol)}" title="Von der Börse genommen – Details">${esc(r.symbol)}</button> <span class="dl-tag">eingestellt</span>` : esc(r.symbol));
const journalAcc = (r) => (String(r.account).startsWith('b:') ? 'Battle' : String(r.account).startsWith('f:') || r.kind === 'fund' ? 'Fonds' : 'Haupt');
/** Journal am Handy: je Eintrag eine Zeile als Karte (Wert und Seite, rechts Realisiert; darunter Art, Zeit, Depot und Stück × Preis) statt der breiten Tabelle */
function journalCardHtml(r, kind, SIDE) {
  const deal = [r.qty ? `${int(r.qty)} St.` : '', r.price ? `zu ${num(r.price)} €` : ''].filter(Boolean).join(' ');
  return `<li class="dp-jc"><div class="dp-jc-top"><span class="dp-jc-sym"><b>${journalSym(r) || '–'}</b> <span class="muted">${esc(SIDE[r.side] ?? r.side ?? '')}</span></span>${r.realized ? `<span class="dp-jc-pnl num">${chgEur(r.realized)}</span>` : ''}</div>
    <div class="dp-jc-sub muted small"><span>${esc(kind)} · ${when(r.ts)} · ${journalAcc(r)}</span><span class="num">${deal ? `${deal} · ` : ''}Gebühr ${num(r.fee)} €</span></div></li>`;
}

async function loadJournal() {
  try { S.journal = (await request('journal')).journal; } catch (e) { toast(e.message, 'err'); }
  render();
}

export function initDepot() {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'cancel') {
      const id = a.dataset.id;
      const all = [S.portfolio, S.battlePortfolio, S.fundPortfolio].flatMap((x) => [...(x?.orders ?? []), ...(x?.cond ?? [])]);
      const o = all.find((x) => String(x.id) === id);
      const what = o ? `${o.side === 'buy' ? 'Kauf' : 'Verkauf'} ${int(o.qty - (o.filled ?? 0))} ${o.symbol}${o.price ? ` zu ${eur(o.price)}` : o.trigger ? ` (Auslöser ${eur(o.trigger)})` : ''}` : `Order #${id}`;
      try { await request('cancel', { orderId: /^\d+$/.test(id) ? Number(id) : id }); toast(`${what} gestrichen.`, 'ok', { title: 'Order gestrichen' }); } catch (err) { toast(err.message, 'err'); }
    } else if (act === 'cancelAll') {
      const p = depotAcc === 'battle' ? S.battlePortfolio : depotAcc === 'fund' ? S.fundPortfolio : S.portfolio;
      const n = (p?.orders?.length ?? 0) + (p?.cond?.length ?? 0);
      if (!(await ask({ title: 'Alle Orders stornieren?', text: `Alle offenen und bedingten Orders im Konto „${ACC_LABEL[depotAcc]}“ werden gelöscht.`, ok: 'Alle stornieren', danger: true }))) return;
      try { await request('cancelAll', { account: depotAcc }); toast(`${int(n)} Order${n === 1 ? '' : 's'} im ${ACC_LABEL[depotAcc]} gestrichen.`, 'ok', { title: 'Orders gestrichen' }); } catch (err) { toast(err.message, 'err'); }
    } else if (act === 'dpSort') { if (SORTS[a.dataset.s]) { sortKey = a.dataset.s; store.set('depotSort', sortKey); } render(); }
    else if (act === 'dpMore') { const k = a.dataset.k; if (expanded.has(k)) expanded.delete(k); else expanded.add(k); render(); }
    else if (act === 'depotAcc') { if (ACCS.includes(a.dataset.acc)) { wantAcc = a.dataset.acc; store.set('depotAcc', wantAcc); } render(); }
    else if (act === 'posTrade') prefill({ symbol: a.dataset.sym, account: depotAcc });
    else if (act === 'posClose') {
      const q = Number(a.dataset.qty);
      prefill({ symbol: a.dataset.sym, side: q > 0 ? 'sell' : 'buy', qty: Math.abs(q), type: 'limit', account: depotAcc });
      toast('Ticket vorbelegt – Limit prüfen und absenden. Du wirst vor dem Senden noch einmal gefragt.', 'info');
    } else if (act === 'journal') { journalOpen = true; S.journal = S.journal ?? null; render(); loadJournal(); }
  });
  initTradeJournal();
  initDepotViz(render);
  initProtect();   // „Absichern“ / „Stop ändern“ je Position (protect.js)
  sub('portfolio profile pending coach tradeJournal todo', () => { if (S.view === 'depot') render(); });
}
export const showDepot = render;
