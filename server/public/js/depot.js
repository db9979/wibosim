// Depot: Kennzahlen, Margin, Positionen, offene & bedingte Orders, Rückrufe, Rang und Journal.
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
import { tradeJournalCardHtml, initTradeJournal } from './tradejournal.js';
import { onbBannerHtml } from './onboarding.js';
import { protectBtnHtml, stopChipHtml, initProtect } from './protect.js';
import { emptyDepotHint } from './battlewk.js';
import { posTag, markHint } from './offex.js';
import { accBandHtml, accTagHtml, accCls, ACC_KINDS } from './acct.js';   // Kontoband/-schild in der Kontofarbe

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

/** Steuer-Übersicht (Abgeltungsteuer): gezahlt, Töpfe, Freibetrag, latente Steuer */
function taxHtml(p) {
  const t = p.tax;
  if (!t) return '';
  const h = '<h2 class="card-h">Steuer</h2>';   // „?“ setzt help.js an die Überschrift
  if (!t.on) {
    const why = t.exempt === 'battle' ? 'Battle-Depots sind steuerfrei – im Duell zählt der reine Handelserfolg.'
      : t.exempt === 'fund' ? 'Der Clan-Fonds selbst zahlt keine Steuer. Versteuert wird beim Anleger: Gibt ein Mitglied Anteile mit Gewinn zurück, wird der Gewinn in seinem Hauptdepot besteuert.'
        : t.nextSeason ? 'Die Abgeltungsteuer ist eingeschaltet und gilt ab der nächsten Saison. In dieser Saison bleiben Gewinne steuerfrei.'
          : 'In dieser Saison gibt es keine Steuer auf Gewinne.';
    return `<div class="card">${h}<div class="body"><p class="muted small">${why}</p></div></div>`;
  }
  const rate = num(t.fullRate * 100, 3).replace(/0+$/, '').replace(/,$/, '');
  return `<div class="card">${h}<div class="body">
    <div class="kpis">
      <div><small>Gezahlt (Saison)</small><b>${eur(t.paid)}</b><small>einbehalten ${eur(t.withheld)} · erstattet ${eur(t.refunded)}</small></div>
      <div><small>${gl('Sparerpauschbetrag', 'Freibetrag')} übrig</small><b>${eur(t.allowanceLeft)}</b><small>von ${eur(t.allowance)}</small></div>
      <div><small>Aktien-${gl('Verlustverrechnungstopf', 'Verlusttopf')}</small><b>${eur(t.stockLossPot)}</b><small>nur mit Aktiengewinnen</small></div>
      <div><small>Allgemeiner Verlusttopf</small><b>${eur(t.generalLossPot)}</b><small>mit allen Erträgen</small></div>
      <div><small>Latente Steuer</small><b>${eur(t.latent)}</b><small>falls du jetzt alles verkaufst</small></div>
    </div>
    <p class="muted small">${gl('Abgeltungsteuer')}: ${num(t.rate * 100, 0)} % plus Solidaritätszuschlag = ${rate} % auf realisierte Gewinne, Dividenden, Kupons und Hebelprodukte – direkt beim Verkauf einbehalten. Verluste später in der Saison werden mit gezahlter Steuer verrechnet und erstattet. Saldo Aktien ${eur(t.stock)} · übrige Erträge ${eur(t.other)}. Die Rangliste rechnet mit dem Depotwert nach Steuern; die latente Steuer ist nur eine Information.</p>
  </div></div>`;
}

// ---------------------------------------------------------------- Grafik: Kopfbereich, Aufteilung, Kacheln
const KIND_LABEL = { stock: 'Aktien', etf: 'ETFs', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };
const SEG_ORDER = ['cash', 'stock', 'etf', 'bond', 'commodity', 'fx', 'crypto', 'deriv', 'fund', 'firm', 'short'];
const SEG_LABEL = { cash: 'Bargeld', ...KIND_LABEL, deriv: 'Hebelprodukte', fund: 'Fondsanteile', firm: 'Firmenbeteiligung', short: 'Short' };

/**
 * Aufteilung des Depots nach Anlageklassen (Beträge als Absolutwerte, nur vorhandene Teile). Alles, was im Depotwert
 * steckt, gehört dazu – auch Clan-Fondsanteile und die Firmenbeteiligung (firmValue: Wert der Gründer- bzw.
 * Mitgründeranteile, bei Beteiligungen aus früheren Saisons nur die Veränderung seit Saisonbeginn).
 * minus: Abzüge, die im Ring nicht als Stück erscheinen (Short-Positionen, Saisonverlust der Firmenbeteiligung).
 */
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

/** Ring (Donut) mit Legende */
function donutHtml(p) {
  const { total, minus, segs } = allocation(p);
  if (!total) return '';
  const R = 15.9155;   // Umfang 100
  let off = 25;        // Start oben
  const gap = segs.length > 1 ? 0.6 : 0;
  const arcs = segs.map((s) => {
    const len = Math.max(0.0001, s.f * 100 - gap);
    const a = `<circle class="dpc-${s.k}" cx="21" cy="21" r="${R}" stroke-dasharray="${len.toFixed(3)} ${(100 - len).toFixed(3)}" stroke-dashoffset="${off.toFixed(3)}"/>`;
    off -= s.f * 100;
    return a;
  }).join('');
  const invested = 1 - (segs.find((s) => s.k === 'cash')?.f ?? 0);
  const desc = segs.map((s) => `${SEG_LABEL[s.k]} ${frac(s.f, 0)}`).join(', ');
  return `<div class="dp-alloc">
    <svg class="dp-donut" viewBox="0 0 42 42" role="img" aria-label="Aufteilung: ${esc(desc)}" focusable="false">
      <circle class="dp-donut-bg" cx="21" cy="21" r="${R}"/>${arcs}
      <text x="21" y="21.4" class="dp-donut-v">${frac(invested, 0)}</text><text x="21" y="26.4" class="dp-donut-l">investiert</text>
    </svg>
    <ul class="dp-legend" aria-hidden="true">${segs.map((s) => `<li class="dpc-${s.k}"><i></i><span>${SEG_LABEL[s.k]}</span><b class="num">${frac(s.f, 0)}</b><small class="num">${eur(s.v, 0)}</small></li>`).join('')}${minus > 0.5 ? `<li class="dp-legend-sum"><small class="muted">abzüglich ${(p.firmValue ?? 0) < 0 ? 'Short und Firmen-Saisonverlust' : 'Short'}: Depotwert ${eur(total - minus, 0)}</small></li>` : ''}</ul>
  </div>`;
}

/** Wertverlauf als Fläche (Punkte: Depotwert je Handelsschluss, dazu der aktuelle Wert) */
function sparkHtml(p) {
  const h = p.eqHist ?? [];
  if (!h.length) return '';
  const vals = [...(h.length < 120 ? [p.startCash] : []), ...h, p.equity].filter(Number.isFinite);
  if (vals.length < 2) return '';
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

/** Kleine Kennzahl-Kachel mit farbigem Symbol */
const tile = (ic, tone, label, value, sub = '') => `<div class="dp-tile t-${tone}"><span class="dp-ti">${icon(ic, { size: 18 })}</span><div><small>${label}</small><b>${value}</b>${sub ? `<small class="dp-ts">${sub}</small>` : ''}</div></div>`;

function rankTile(p) {
  if (p.kind !== 'main') return '';
  if (!p.rank) return `<div class="dp-tile dp-rank t-gold off"><span class="dp-ti">${icon('trophy', { size: 18 })}</span><div><small>Rang</small><b class="small">noch nicht gewertet</b><small class="dp-ts">mind. ${int(p.minTradesRanked)} Trades (${int(p.trades)} bisher)</small></div></div>`;
  const r = p.rank.rank;
  return `<div class="dp-tile dp-rank t-gold${r <= 3 ? ` r${r}` : ''}"><span class="dp-ti">${icon('trophy', { size: 20 })}</span><div><small>Rang</small><b><span class="dp-rank-n">${int(r)}.</span> <span class="muted small">von ${int(p.rank.of)}</span></b></div></div>`;
}

/** Margin-Auslastung als Balken mit Ampel */
function marginHtml(p, usage) {
  const lvl = usage >= 0.8 ? 'red' : usage >= 0.5 ? 'yellow' : 'green';
  const word = { green: 'entspannt', yellow: 'erhöht', red: 'kritisch' }[lvl];
  const w = Math.max(0, Math.min(1, usage)) * 100;
  return `<div class="dp-margin m-${lvl}">
    <div class="dp-margin-h"><span>${gl('Margin')}-Auslastung</span>
      <span class="dp-ampel" role="img" aria-label="Ampel: ${word}"><i class="a-g"></i><i class="a-y"></i><i class="a-r"></i></span>
      <b class="num">${frac(usage, 0)}</b><span class="dp-margin-w">${word}</span></div>
    <div class="dp-mbar" role="progressbar" aria-label="Margin-Auslastung" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}"><div style="width:${w.toFixed(1)}%"></div><i style="left:50%"></i><i style="left:80%"></i></div>
    <div class="muted small">Long ${eur(p.longValue, 0)} · Short ${eur(p.shortValue, 0)} · Short-Kapazität ${eur(p.shortCapacity, 0)}</div>
  </div>`;
}

/** Schmaler G/V-Balken (Mitte = 0, voll bei ±40 %) */
function pnlBar(x) {
  const v = Math.max(-1, Math.min(1, (x.pnlPct ?? 0) / 40));
  const w = Math.abs(v) * 50;
  return `<span class="dp-pbar ${v >= 0 ? 'up' : 'down'}" aria-hidden="true"><i style="left:${(v >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${Math.max(w, 1).toFixed(1)}%"></i></span>`;
}

function render() {
  const el = $('#v-depot');
  if (!loggedIn()) { patch(el, '<div class="card page"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um dein Depot zu sehen. Jeder startet mit Spielgeld.</p></div></div>'); return; }
  depotAcc = (wantAcc === 'battle' && !S.battlePortfolio) || (wantAcc === 'fund' && !S.fundPortfolio) ? 'main' : wantAcc;
  const p = depotAcc === 'battle' ? S.battlePortfolio : depotAcc === 'fund' ? S.fundPortfolio : S.portfolio;
  if (!p) { patch(el, '<p class="muted pad">Lade Depot …</p>'); return; }
  const usage = p.marginUsage ?? 0;
  const warn = [];
  if (p.locked) warn.push('<div class="banner-in down-b" role="alert"><b>Depot gesperrt:</b> Das Eigenkapital ist negativ. Nur das Abbauen von Positionen ist erlaubt – ggf. hilft ein Nachschuss durch die Spielleitung.</div>');
  if (usage >= 0.8) warn.push(`<div class="banner-in down-b" role="alert"><b>Margin kritisch (${frac(usage, 0)}):</b> Ab 100 % droht die Zwangsglattstellung. Short-Positionen reduzieren oder Liquidität erhöhen.</div>`);
  else if (usage >= 0.5) warn.push(`<div class="banner-in">Margin-Auslastung ${frac(usage, 0)} – behalte deine ${gl('Leerverkauf', 'Short-Positionen')} im Blick.</div>`);
  for (const r of p.recalls ?? []) warn.push(`<div class="banner-in down-b" role="alert"><b>Rückruf ${esc(r.symbol)}:</b> Leihgeber fordern Aktien zurück. Short-Position bis <b>${when(r.deadline)}</b> (noch <span class="cd" data-until="${r.deadline}">${countdown(r.deadline - now())}</span>) auf höchstens ${int(r.targetShort)} St. reduzieren, sonst wird zwangsweise eingedeckt.</div>`);

  const pos = p.positions ?? [];
  const tkOf = (sym) => S.tickers?.find((t) => t.symbol === sym);   // Indikation / außerbörslich (offex.js)
  const eqBase = Math.max(1, Math.abs(p.equity ?? 0));
  const splitChip = (x) => (x.split ? ` <span class="badge-s split-chip" title="${x.split.reverse ? 'Aktien zusammengelegt' : 'Aktiensplit'} ${esc(x.split.label)}: Stückzahl und Einstand wurden umgerechnet, der Wert ist gleich geblieben.">${x.split.reverse ? 'Zusammengelegt' : 'Split'} ${esc(x.split.label)}</span>` : '');
  const posRows = pos.map((x) => `<tr>
    <td><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 26 })}<b>${esc(x.symbol)}</b></button>${x.short ? ' <span class="badge-s short">Short</span>' : ''}${splitChip(x)}${stopChipHtml(x, p)}</td>
    <td class="num">${int(x.qty)}</td><td class="num">${num(x.avgCost)}</td><td class="num">${kurs(x.last)}${posTag(tkOf(x.symbol))}${markHint(x)}</td>
    <td class="num">${eur(x.value)}<small class="block muted">${frac(Math.abs(x.value) / eqBase, 1)} vom Depot</small></td><td class="num dp-pnl">${chgEur(x.pnl)}<small class="block">${chg(x.pnlPct)}</small>${pnlBar(x)}</td>
    <td class="num">${chg(x.dayChange)}</td><td class="num">${x.short ? frac(x.borrowRate, 1) : '–'}</td>
    <td><div class="row-actions"><button type="button" class="btn ghost small" data-act="posTrade" data-sym="${esc(x.symbol)}">Handeln</button><button type="button" class="btn ghost small" data-act="posClose" data-sym="${esc(x.symbol)}" data-qty="${x.qty}" data-k="close-${esc(x.symbol)}">${x.short ? 'Eindecken' : 'Verkaufen'}</button>${protectBtnHtml(x, p, depotAcc)}</div></td></tr>`).join('');
  // Handy: Positionen als Karten statt breiter Tabelle (per CSS umgeschaltet)
  const posCards = pos.map((x) => `<li class="dp-pc${x.short ? ' is-short' : ''}">
    <div class="dp-pc-top"><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 32 })}<b>${esc(x.symbol)}</b></button>${x.short ? '<span class="badge-s short">Short</span>' : ''}${splitChip(x)}${stopChipHtml(x, p)}
      <span class="dp-pc-val"><b class="num">${eur(x.value)}</b><small class="muted">${frac(Math.abs(x.value) / eqBase, 1)} vom Depot</small></span></div>
    <div class="dp-pc-mid"><span class="muted small num">${int(x.qty)} St. · Ø ${num(x.avgCost)} → ${kurs(x.last)}${posTag(tkOf(x.symbol))}${markHint(x)}</span><span class="num dp-pc-pnl">${chgEur(x.pnl)} <small>${chg(x.pnlPct)}</small></span></div>
    ${pnlBar(x)}
    <div class="dp-pc-bot"><span class="small">Heute ${chg(x.dayChange)}${x.short ? ` · Leihzins ${frac(x.borrowRate, 1)}` : ''}</span>
      <span class="row-actions"><button type="button" class="btn ghost small" data-act="posTrade" data-sym="${esc(x.symbol)}">Handeln</button><button type="button" class="btn ghost small" data-act="posClose" data-sym="${esc(x.symbol)}" data-qty="${x.qty}" data-k="mclose-${esc(x.symbol)}">${x.short ? 'Eindecken' : 'Verkaufen'}</button>${protectBtnHtml(x, p, depotAcc)}</span></div></li>`).join('');
  const ordRows = pendingFor(depotAcc, p).map(pendingRowDepot).join('') + (p.orders ?? []).map((o) => `<tr>
    <td>${esc(o.symbol)}</td><td class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? '▲ Kauf' : '▼ Verkauf'}</td><td>${esc(TYPE[o.type] ?? o.type)}${o.peak ? ` · Iceberg ${int(o.peak)}` : ''}${o.bracket ? ' · Bracket' : ''}</td>
    <td class="num">${o.price ? kurs(o.price) : 'Market'}</td><td class="num">${int(o.filled)} / ${int(o.qty)}</td>
    <td>${esc(TIFL[o.tif] ?? o.tif ?? '')}${o.expireAt && o.tif === 'gtd' ? ` bis ${dateY(o.expireAt)}` : ''}</td>
    <td><span class="badge-s ${o.status === 'queued' ? 'auction' : ''}">${esc(STATUS[o.status] ?? o.status)}</span></td>
    <td><button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(o.id)}" data-k="cx-${esc(o.id)}" aria-label="Order ${esc(o.id)} stornieren">Stornieren</button></td></tr>`).join('');
  const condRows = (p.cond ?? []).map((c) => `<tr>
    <td>${esc(c.symbol)}</td><td class="${c.side === 'buy' ? 'up' : 'down'}">${c.side === 'buy' ? '▲ Kauf' : '▼ Verkauf'}</td>
    <td>${esc(c.label ?? TYPE[c.type])}${c.oco ? ` · ${gl('OCO')}` : ''}${c.parent ? ' · Bracket' : ''}</td>
    <td class="num">${kurs(c.trigger)}${c.trailPct ? `<small class="block">${num(c.trailPct * 100, 1)} % Abstand</small>` : ''}</td><td class="num">${c.limit ? kurs(c.limit) : '–'}</td>
    <td class="num">${int(c.qty)}</td><td><span class="badge-s">${esc(STATUS[c.status] ?? c.status)}</span></td>
    <td><button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(c.id)}" data-k="cx-${esc(c.id)}" aria-label="Bedingte Order ${esc(c.id)} löschen">Löschen</button></td></tr>`).join('');
  const comp = p.compliance;
  patch(el, `<div class="page">
    ${S.battlePortfolio || S.fundPortfolio ? `<div class="seg w-auto acc-seg" role="group" aria-label="Depot wählen">${['main', S.battlePortfolio ? 'battle' : null, S.fundPortfolio ? 'fund' : null].filter(Boolean).map((k) => `<button type="button" data-act="depotAcc" data-acc="${k}" class="${accCls(k)}" aria-pressed="${depotAcc === k}">${icon(ACC_KINDS[k].icon, { size: 15 })}${ACC_LABEL[k]}</button>`).join('')}</div>` : ''}
    ${depotAcc !== 'main' ? accBandHtml(depotAcc, { lead: 'Du bist im' }) : ''}
    ${p.kind === 'main' && p.fundValue ? `<p class="muted small">Im Depotwert enthalten: Clan-Fondsanteile ${eur(p.fundValue)} (<button type="button" class="linkish" data-act="view" data-view="clans">Clans &amp; Fonds</button>). Kaufkraft und Margin beziehen sich nur auf das Hauptdepot.</p>` : ''}
    ${p.kind === 'fund' ? `<p class="muted small">Clan-Fonds: NAV ${num(p.nav)} € je Anteil (${chg(p.returnPct)} seit Auflage) · ${num(p.totalUnits, 2)} Anteile im Umlauf. Nur Long-Positionen.</p>` : ''}
    ${warn.join('')}
    ${p.kind === 'main' ? onbBannerHtml() : ''}
    ${depotAcc === 'battle' ? emptyDepotHint(p, S.battle ?? S.battles?.active) : ''}
    <div class="card dp-hero acc-card ${accCls(depotAcc)}"><div class="body">
      <div class="dp-hero-main">
        <small class="dp-eq-l">Depotwert ${accTagHtml(depotAcc)}</small>
        <div class="dp-eq num">${eur(p.equity)}</div>
        <div class="dp-chips"><span class="dp-chip ${dirCls(p.returnPct)}"><small>Rendite</small> ${chg(p.returnPct)}</span><span class="dp-chip ${dirCls(p.dayPnL)}" title="${p.daySince === 'close' ? 'Veränderung seit dem letzten Handelsschluss (heute ist kein Handelstag)' : 'Veränderung seit Beginn des Handelstags'}"><small>${p.daySince === 'close' ? 'Seit Schluss' : 'Heute'}</small>${chgEur(p.dayPnL)} <small class="num">(${pct(p.dayPnLPct)})</small></span></div>
        ${sparkHtml(p)}
      </div>
      ${donutHtml(p)}
    </div></div>
    <div class="card"><div class="body">
      <div class="dp-tiles">
        ${tile('moneybag', 'accent', 'Bargeld', eur(p.cash))}
        ${tile('cart', 'up', gl('Kaufkraft'), eur(p.available))}
        ${tile('check', p.realized < 0 ? 'down' : 'up', 'Realisiert', chgEur(p.realized), 'nach Gebühren, vor Steuern')}
        ${tile('ticket', 'muted', 'Gebühren', eur(p.fees))}
        ${tile('handshake', 'violet', 'Leihgebühren', eur(p.borrowAccrued))}
        ${tile('repeat', 'info', 'Trades', int(p.trades))}
        ${rankTile(p)}
      </div>
      ${p.kind === 'main' ? `<button type="button" class="sv-teaser" data-act="seasonReview">${icon('season', { size: 20 })}<span><b>Saisonrückblick</b><small>Zwischenstand: Rendite gegen den WIBO-10, bester Trade, Platz und deine Titel</small></span>${icon('go', { size: 16 })}</button>` : ''}
      ${marginHtml(p, usage)}
      ${p.rules?.symbols ? `<p class="muted">Battle-Regel: nur ${esc(p.rules.label ? `${p.rules.label} (${p.rules.symbols.join(', ')})` : p.rules.symbols.join(', '))} handelbar.</p>` : ''}${p.rules?.noShort ? `<p class="muted">${p.kind === 'fund' ? 'Fonds-Regel' : 'Battle-Regel'}: keine Leerverkäufe.</p>` : ''}${p.rules?.noLever ? '<p class="muted">Battle-Regel: keine Hebelprodukte.</p>' : ''}
      ${comp && (comp.cases || comp.fines) ? `<p class="muted small">Börsenaufsicht: ${int(comp.cases)} Verfahren · ${int(comp.warnings)} ${plural(comp.warnings, 'Verwarnung', 'Verwarnungen')} · ${int(comp.fines)} ${plural(comp.fines, 'Bußgeld', 'Bußgelder')}, gesamt ${eur(comp.finedTotal)}</p>` : ''}
    </div></div>
    ${p.kind === 'main' ? coachCardHtml() : ''}
    <div class="card"><h2 class="card-h">Positionen <span class="muted small">${int(pos.length)}</span></h2><div class="body flush scroll-x">
      ${pos.length ? `<ul class="dp-cards" aria-label="Positionen">${posCards}</ul><table class="dp-ptable"><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Ø Einstand</th><th class="num">Kurs</th><th class="num">Wert</th><th class="num">G/V</th><th class="num">Heute</th><th class="num">Leihzins</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${posRows}</tbody></table>`
        : emptyArt('briefcase', `Wähle im Markt einen Wert und kaufe deine ersten Stücke – außerhalb der Handelszeit wird die Order für die nächste Auktion gesammelt.${p.kind === 'main' ? ` Für die Rangliste brauchst du mindestens ${int(S.leaderboard?.minTrades ?? 5)} Trades.` : ''}`, { title: 'Dein Depot ist noch leer', btn: '<button type="button" class="btn small" data-act="view" data-view="handeln">Zum Handel</button><button type="button" class="btn ghost small" data-act="view" data-view="termine">Morgenbriefing lesen</button>' })}
    </div></div>
    ${taxHtml(p)}
    ${derivDepotHtml(p)}
    <div class="card"><h2 class="card-h">Offene Orders <span>${(p.orders?.length || p.cond?.length) ? '<button type="button" class="btn ghost small" data-act="cancelAll">Alle stornieren</button>' : ''}</span></h2><div class="body flush scroll-x">
      ${ordRows ? `<table><thead><tr><th>Wert</th><th>Seite</th><th>Typ</th><th class="num">Limit</th><th class="num">Ausgeführt</th><th>Gültig</th><th>Status</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>${ordRows}</tbody></table>` : '<p class="muted pad">Keine offenen Orders.</p>'}
      <h3 class="h4 pad">Bedingte Orders (Stop, Take-Profit, Trailing, OCO)</h3>
      ${condRows ? `<table><thead><tr><th>Wert</th><th>Seite</th><th>Typ</th><th class="num">Auslöser</th><th class="num">Limit</th><th class="num">Stück</th><th>Status</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>${condRows}</tbody></table>` : '<p class="muted pad">Keine bedingten Orders.</p>'}
    </div></div>
    ${p.kind === 'main' ? tradeJournalCardHtml() : ''}
    ${p.kind === 'main' ? `<div class="card"><h2 class="card-h">Journal <button type="button" class="btn ghost small" data-act="journal" aria-expanded="${journalOpen}">${journalOpen ? 'Aktualisieren' : 'Anzeigen'}</button></h2><div class="body" id="journalBody">${journalOpen ? journalHtml() : '<p class="muted">Alle Ausführungen, Gebühren und Kennzahlen dieser Saison.</p>'}</div></div>` : ''}
  </div>`, { morph: true }); // laufende Kurse: nur geänderte Zahlen nachziehen, nicht die ganze Seite
}

function journalHtml() {
  const j = S.journal;
  if (!j) return '<p class="muted">Lade Journal …</p>';
  const s = j.stats ?? {};
  const KIND = { deriv: 'Hebelprodukt', derivExpiry: 'Fälligkeit', derivKO: 'Knock-out', derivSeason: 'Saisonende', trade: 'Trade', auction: 'Auktion', evening: 'Abendhandel', ipo: 'Börsengang (Zuteilung)', dividend: 'Dividende', fine: 'Bußgeld', borrow: 'Leihgebühr', admin: 'Spielleitung', liquidation: 'Zwangsglattstellung', fund: 'Clan-Fonds', fundfee: 'Fondsgebühr', fundclose: 'Fondsauflösung', tax: 'Steuer', tender: 'Andienung', delist: 'Börsenrückzug (Abfindung)', default: 'Anleihe ausgefallen (Restwert)', maturity: 'Anleihe fällig (Rückzahlung)', derivDelist: 'Abrechnung (Basiswert eingestellt)', split: 'Aktiensplit', spinoff: 'Abspaltung (Einbuchung, steuerfrei)', spinoffCash: 'Abspaltung (Bruchteil bar)', merger: 'Fusion (Umtausch, steuerfrei)', mergerCash: 'Fusion (Bruchteil bar)', firm: 'Spielerfirma', pact: 'Stimmpakt (Kaution)', firmbond: 'Firmenanleihe', coupon: 'Kupon', lobby: 'Lobbyarbeit', party: 'Partei', campaign: 'Aktionärskampagne (Kosten)' };
  const SIDE = { buy: '▲ Kauf', sell: '▼ Verkauf', fee: 'Gebühr', deposit: 'Einzahlung', withdraw: 'Belastung', invest: 'Fonds-Einzahlung', redeem: 'Fonds-Rückgabe', tax: 'Steuer einbehalten', taxrefund: 'Steuer erstattet',
    div: 'Ausschüttung', coupon: 'Kupon', found: 'Firmengründung (Einlage)', join: 'Einstieg als Mitgründer', stakeBuy: 'Anteile gekauft', stakeSell: 'Anteile verkauft', payout: 'Auszahlung', pay: 'Zahlung' };
  const kindOf = (r) => (r.kind === 'evening' && r.venue === 'weekend' ? 'Wochenendhandel' : KIND[r.kind] ?? 'Sonstiges');
  return `<div class="kpis">
      <div><small>Geschlossene Trades</small><b>${int(s.closedTrades)}</b><small class="muted">Teilausführungen einer Order = 1 Trade</small></div>
      <div><small>Trefferquote</small><b>${frac(s.winRate, 0)}</b></div>
      <div><small>Ø Gewinn</small><b class="up">${eur(s.avgWin)}</b></div>
      <div><small>Ø Verlust</small><b class="down">${eur(s.avgLoss)}</b></div>
      <div><small>Bester</small><b>${chgEur(s.best ?? 0)}</b></div>
      <div><small>Schlechtester</small><b>${chgEur(s.worst ?? 0)}</b></div>
      <div><small>Gebühren gesamt</small><b>${eur(S.portfolio?.fees ?? 0)}</b><small class="muted">Einzelbeträge unten auf Cent gerundet</small></div>
      <div><small>Profit-Faktor</small><b>${s.profitFactor === null || s.profitFactor === undefined ? '–' : num(s.profitFactor, 2)}</b></div>
    </div>
    ${j.rows?.length ? `<div class="scroll-x"><table><thead><tr><th>Zeit</th><th>Art</th><th>Wert</th><th>Seite</th><th class="num">Stück</th><th class="num">Preis</th><th class="num">Gebühr</th><th class="num">Realisiert</th><th>Depot</th></tr></thead><tbody>
      ${j.rows.map((r) => `<tr><td>${when(r.ts)}</td><td>${esc(kindOf(r))}</td><td>${r.kind === 'delist' || (r.kind === 'merger' && S.tickerMap && !S.tickerMap.has(r.symbol)) ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(r.symbol)}" title="Von der Börse genommen – Details">${esc(r.symbol)}</button> <span class="dl-tag">eingestellt</span>` : esc(r.symbol)}</td><td>${esc(SIDE[r.side] ?? r.side)}</td><td class="num">${r.qty ? int(r.qty) : ''}</td><td class="num">${r.price ? num(r.price) : ''}</td><td class="num">${num(r.fee)}</td><td class="num">${r.realized ? chgEur(r.realized) : ''}</td><td>${String(r.account).startsWith('b:') ? 'Battle' : String(r.account).startsWith('f:') || r.kind === 'fund' ? 'Fonds' : 'Haupt'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Noch keine Einträge in dieser Saison.</p>'}`;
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
    } else if (act === 'depotAcc') { if (ACCS.includes(a.dataset.acc)) { wantAcc = a.dataset.acc; store.set('depotAcc', wantAcc); } render(); }
    else if (act === 'posTrade') prefill({ symbol: a.dataset.sym, account: depotAcc });
    else if (act === 'posClose') {
      const q = Number(a.dataset.qty);
      prefill({ symbol: a.dataset.sym, side: q > 0 ? 'sell' : 'buy', qty: Math.abs(q), type: 'limit', account: depotAcc });
      toast('Ticket vorbelegt – Limit prüfen und absenden. Du wirst vor dem Senden noch einmal gefragt.', 'info');
    } else if (act === 'journal') { journalOpen = true; S.journal = S.journal ?? null; render(); loadJournal(); }
  });
  initTradeJournal();
  initProtect();   // „Absichern“ / „Stop ändern“ je Position (protect.js)
  sub('portfolio profile pending coach tradeJournal todo', () => { if (S.view === 'depot') render(); });
}
export const showDepot = render;
