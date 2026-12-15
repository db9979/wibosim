// Staatshaushalt unter Politik → Haushalt & Lobby: Einnahmen nach Art, Ausgaben nach Bereich (Mrd. € und % des BIP),
// Saldo = Defizit, Vergleich zum Vorjahr, Abgeltungsteuer der Spieler, Gesetze im Haushalt und Jahresabschlüsse.
// Außerdem: Kurztext zur Haushaltswirkung einer Vorlage („kostet 20 Mrd. € pro Jahr · Ausgaben: Subventionen“).
// Die Zahlen rechnet der Server (src/budget.js); hier wird nur dargestellt.
import { S } from './state.js';
import { esc, num, eur, int } from './util.js';
import { gl } from './ui.js';
import { art } from './art.js';
import { icon } from './icons.js';
import { BIP_START, toMrd, fmtMrd, areaLabel, billMoneyText, REV_LABEL, EXP_LABEL } from './budgetcore.js';

/** aktuelles nominales BIP (Mrd. €) – Vorgabe, solange die Regierung noch nicht geladen ist */
export const gdpNom = () => S.government?.budget?.breakdown?.gdpNom ?? BIP_START;

const mrd = (x) => fmtMrd(x);
const sgnPp = (x, d = 2) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x), d)}`;

/**
 * Haushaltswirkung einer Vorlage als HTML: „kostet 20 Mrd. € pro Jahr“ (bzw. „bringt …“), Bereich und % des BIP.
 * area: Bereich aus budgetcore.js (vom Server mitgeschickt oder aus dem Baustein abgeleitet).
 */
export function billBudgetHtml(cost, area = null, { short = false } = {}) {
  const c = Number(cost) || 0;
  const where = area ? `<span class="hh-area">${esc(areaLabel(area))}</span>` : '';
  if (Math.abs(c) < 1e-9) return `<span class="hh-bill neutral">${icon('scales', { size: 14 })} haushaltsneutral</span>${where && !short ? ` <span class="muted small">· ${where}</span>` : ''}`;
  const cls = c > 0 ? 'cost' : 'gain';
  return `<span class="hh-bill ${cls}">${icon(c > 0 ? 'chart-down' : 'chart-up', { size: 14 })} <b>${esc(billMoneyText(c, gdpNom()))}</b></span>`
    + `${where ? ` <span class="muted small">· ${where}</span>` : ''}${short ? '' : ` <span class="muted small">(${sgnPp(c)} % des BIP)</span>`}`;
}

/** Farbklasse je Posten (Farben in style.css, Block „Team Haushalt“) */
const sw = (side, k) => `hh-c-${side}-${k}`;

/** gestapelte Leiste: Einnahmen (+ Defizit als schraffierte Lücke) gegen Ausgaben */
function balanceBars(bd) {
  const max = Math.max(bd.totalRev, bd.totalExp, 1e-9);
  const seg = (side, x, tot) => (x.pct > 0 ? `<i class="${sw(side, x.k)}" style="width:${(x.pct / max) * 100}%" title="${esc(x.label)}: ${esc(mrd(x.mrd))} (${num(x.pct, 1)} % des BIP)"></i>` : '');
  const gap = bd.totalExp - bd.totalRev;
  const gapSeg = gap > 0 ? `<i class="hh-gap" style="width:${(gap / max) * 100}%" title="Defizit: ${esc(mrd(toMrd(gap, bd.gdpNom)))}"><span>Defizit</span></i>` : '';
  const surplus = gap < 0 ? `<i class="hh-surplus" style="width:${(-gap / max) * 100}%" title="Überschuss: ${esc(mrd(toMrd(-gap, bd.gdpNom)))}"><span>Überschuss</span></i>` : '';
  return `<div class="hh-bal" role="img" aria-label="Einnahmen ${esc(mrd(toMrd(bd.totalRev, bd.gdpNom)))}, Ausgaben ${esc(mrd(toMrd(bd.totalExp, bd.gdpNom)))}, ${gap >= 0 ? 'Defizit' : 'Überschuss'} ${esc(mrd(toMrd(Math.abs(gap), bd.gdpNom)))}">
    <div class="hh-bal-row"><span class="hh-bal-l">Einnahmen</span><div class="hh-bar">${bd.rev.map((x) => seg('rev', x)).join('')}${gapSeg}</div><b class="num">${esc(mrd(toMrd(bd.totalRev, bd.gdpNom)))}</b></div>
    <div class="hh-bal-row"><span class="hh-bal-l">Ausgaben</span><div class="hh-bar">${bd.exp.map((x) => seg('exp', x)).join('')}${surplus}</div><b class="num">${esc(mrd(toMrd(bd.totalExp, bd.gdpNom)))}</b></div>
  </div>`;
}

/** Tabelle einer Seite: Posten, Balken, Mrd. €, % des BIP, Änderung zum Vorjahr */
function sideTable(side, rows, total, hasPrev) {
  const max = Math.max(...rows.map((x) => x.pct), 1e-9);
  // Mehr Einnahmen bzw. weniger Ausgaben entlasten den Haushalt (grün)
  const good = (d) => (side === 'rev' ? d > 0 : d < 0);
  return `<table class="hh-t"><caption class="sr">${side === 'rev' ? 'Einnahmen nach Art' : 'Ausgaben nach Bereich'}</caption>
    <thead><tr><th>${side === 'rev' ? 'Art' : 'Bereich'}</th><th class="num">Mrd. €</th><th class="num">% BIP</th>${hasPrev ? '<th class="num"><abbr title="Änderung gegenüber dem Durchschnitt des Vorjahres in Prozentpunkten">Vorjahr</abbr></th>' : ''}</tr></thead>
    <tbody>${rows.map((x) => {
      const d = Number.isFinite(x.prev) ? x.pct - x.prev : null;
      const dTxt = d === null ? '–' : Math.abs(d) < 0.005 ? '±0' : `<span class="${good(d) ? 'up' : 'down'}">${sgnPp(d)}</span>`;
      return `<tr><td><span class="hh-lbl"><i class="hh-sw ${sw(side, x.k)}" aria-hidden="true"></i><span title="${esc(x.hint ?? '')}">${esc(x.label)}</span></span>
        <span class="hh-row-bar" aria-hidden="true"><i class="${sw(side, x.k)}" style="width:${(x.pct / max) * 100}%"></i></span></td>
        <td class="num">${int(x.mrd)}</td><td class="num">${num(x.pct, 1)}</td>${hasPrev ? `<td class="num small">${dTxt}</td>` : ''}</tr>`;
    }).join('')}</tbody>
    <tfoot><tr><th>Summe</th><th class="num">${int(total.mrd)}</th><th class="num">${num(total.pct, 1)}</th>${hasPrev ? `<th class="num small">${Number.isFinite(total.prev) ? (Math.abs(total.pct - total.prev) < 0.005 ? '±0' : `<span class="${good(total.pct - total.prev) ? 'up' : 'down'}">${sgnPp(total.pct - total.prev)}</span>`) : '–'}</th>` : ''}</tr></tfoot></table>`;
}

/** Hauptkarte „Einnahmen & Ausgaben“ */
export function budgetBreakdownHtml(b, { fold = null } = {}) {
  const bd = b?.breakdown;
  if (!bd) return '<p class="muted">Die Aufschlüsselung erscheint mit dem nächsten Handelstag.</p>';
  const hasPrev = !!bd.prev;
  const tRev = { pct: bd.totalRev, mrd: toMrd(bd.totalRev, bd.gdpNom), prev: bd.prev?.totalRev };
  const tExp = { pct: bd.totalExp, mrd: toMrd(bd.totalExp, bd.gdpNom), prev: bd.prev?.totalExp };
  const def = bd.deficit;
  const sp = bd.split ?? {};
  return `<p class="hh-meta small muted">Haushaltsjahr <b>${int(bd.year)}</b> · Tag ${int(bd.dayInYear)} von ${int(bd.daysPerYear)} · ${gl('Nominales BIP', 'Wirtschaftsleistung')} ${esc(mrd(bd.gdpNom))} · alle Werte auf ein Jahr hochgerechnet${hasPrev ? ` · Vergleich: Ø Jahr ${int(bd.prev.y)}` : ''}</p>
    ${balanceBars(bd)}
    <div class="hh-saldo ${def > 0 ? 'neg' : 'pos'}">
      <div><small>Saldo</small><b class="hh-saldo-v">${def > 0 ? '−' : '+'}${esc(mrd(Math.abs(bd.deficitMrd)))}</b><small>${def > 0 ? 'Defizit' : 'Überschuss'} ${num(Math.abs(def), 2)} % des BIP</small></div>
      <p class="small">= ${gl('Strukturelles Defizit', 'strukturell')} <b>${sgnPp(sp.structural)}</b> + ${gl('Konjunkturkomponente', 'konjunkturell')} <b>${sgnPp(sp.cyclical)}</b> + ${gl('Zinslast', 'Zinsen')} <b>${sgnPp(sp.interest)}</b> Prozentpunkte.
        ${gl('Primärsaldo')} (ohne Zinsen): <b>${sp.primary > 0 ? `${num(sp.primary, 2)} % Defizit` : `${num(-sp.primary, 2)} % Überschuss`}</b>.</p>
    </div>
    ${(() => {
      // Tabellen je Seite; mit fold (Politik-Seite) eingeklappt unter dem Saldo
      const sides = `<div class="grid2 hh-sides">
      <div><h3 class="h4">Einnahmen nach Art</h3>${sideTable('rev', bd.rev, tRev, hasPrev)}</div>
      <div><h3 class="h4">Ausgaben nach Bereich</h3>${sideTable('exp', bd.exp, tExp, hasPrev)}</div>
    </div>
    <p class="muted small">Im Abschwung sinken die Steuereinnahmen und die Sozialausgaben steigen – das ist der konjunkturelle Teil des Defizits; er verschwindet im Aufschwung von selbst. Beschlossene Gesetze landen in ihrem Bereich und werden über die Zeit gegenfinanziert. Die Zinsen folgen aus Schuldenstand und ${gl('Rendite')} der Staatsanleihen.</p>`;
      return fold ? fold('Einnahmen nach Art und Ausgaben nach Bereich', sides) : sides;
    })()}`;
}

/** Karte „Deine Steuern im Haushalt“: echte Abgeltungsteuer aller Spieler, ehrlich im Verhältnis */
export function playerTaxHtml(b) {
  const bd = b?.breakdown;
  if (!bd) return '';
  const t = bd.playerTax ?? {};
  const share = Number(t.shareOfRevenue) || 0;
  // ehrliche Größenordnung: wie viele Sekunden eines Haushaltsjahres finanziert die Spielersteuer?
  const revEurPerSec = (toMrd(bd.totalRev, bd.gdpNom) * 1e9) / (365 * 24 * 3600);
  const secs = revEurPerSec > 0 ? (t.total ?? 0) / revEurPerSec : 0;
  const secTxt = secs >= 120 ? `${num(secs / 60, 1)} Minuten` : secs >= 1 ? `${num(secs, 1)} Sekunden` : `${num(secs * 1000, 0)} Millisekunden`;
  return `<div class="hh-ptax">
    ${art('coins', { cls: 'hh-ptax-art', label: 'Münzen' })}
    <div>
      <div class="kpis"><div><small>Diese Saison</small><b>${eur(t.season ?? 0)}</b></div><div><small>Insgesamt</small><b>${eur(t.total ?? 0)}</b></div>
        <div><small>Anteil an den Einnahmen</small><b>${share > 0 && share < 0.000001 ? '< 0,000001' : num(share, 6)} %</b></div></div>
      <p class="small">Jede ${gl('Abgeltungsteuer')}, die beim Verkauf mit Gewinn, bei Dividenden oder Kupons einbehalten wird, fließt als echte Zahl in die <b>sonstigen Einnahmen</b> Wiboriens – abzüglich Erstattungen.</p>
      <p class="muted small">${(t.total ?? 0) > 0
        ? `Ehrlich gerechnet: Der Staat nimmt rund ${esc(mrd(toMrd(bd.totalRev, bd.gdpNom)))} im Jahr ein. Alle Spieler zusammen haben bisher so viel gezahlt, wie Wiborien in etwa <b>${esc(secTxt)}</b> einnimmt. Am Defizit ändert das nichts Messbares – es zeigt aber, dass euer Handeln mitzählt.`
        : `Bisher ist noch keine Abgeltungsteuer angefallen. Zum Vergleich: Der Staat nimmt rund ${esc(mrd(toMrd(bd.totalRev, bd.gdpNom)))} im Jahr ein – die Spielersteuer wird daneben ehrlich klein bleiben, aber sie zählt mit.`}</p>
    </div></div>`;
}

/** Karte „Gesetze im Haushalt“: wirkende Kosten je Bereich und beschlossene, noch nicht geltende Gesetze */
export function lawsBudgetHtml(b, pending = []) {
  const bd = b?.breakdown;
  if (!bd) return '';
  const act = bd.laws ?? [];
  const pend = (pending ?? []).filter((l) => l.cost);
  const row = (area, pct, extra = '') => {
    const rev = String(area).startsWith('r:');
    const label = rev ? REV_LABEL[area.slice(2)] ?? 'Sonstige Einnahmen' : EXP_LABEL[area] ?? 'Verwaltung & Sonstiges';
    return `<li><span class="hh-lbl"><i class="hh-sw ${rev ? sw('rev', area.slice(2)) : sw('exp', area)}" aria-hidden="true"></i>${esc(rev ? `Einnahmen: ${label}` : label)}</span>
      <span class="num ${pct > 0 ? 'down' : 'up'}">${pct > 0 ? 'kostet' : 'bringt'} ${esc(mrd(toMrd(Math.abs(pct), bd.gdpNom)))}</span>${extra}</li>`;
  };
  return `${act.length ? `<ul class="hh-laws plain">${act.map((l) => row(l.area, l.pct)).join('')}</ul>
      <p class="muted small">Pro Jahr, nach Bereichen. Die Regierung finanziert neue Lasten über etwa eine Saison gegen – die Beträge werden mit der Zeit kleiner.</p>`
    : '<p class="muted small">Zurzeit wirken keine Gesetzeskosten im Haushalt.</p>'}
    ${pend.length ? `<h3 class="h4">Beschlossen, noch nicht in Kraft</h3><ul class="plain hh-pend">${pend.map((l) => `<li>${icon('doc', { size: 14 })} ${esc(l.title)}<br>${billBudgetHtml(l.cost, l.area, { short: true })}</li>`).join('')}</ul>` : ''}`;
}

/** Karte „Jahresabschlüsse“ */
export function yearsHtml(b) {
  const ys = b?.breakdown?.years ?? [];
  if (!ys.length) return `<p class="muted small pad">Der erste Haushaltsabschluss erscheint am Ende des laufenden Haushaltsjahres (${int(b?.breakdown?.daysPerYear ?? 0)} Handelstage) – mit Meldung und Abschnitt in der Börsenzeitung.</p>`;
  return `<div class="scroll-x" tabindex="0" role="region" aria-label="Jahresabschlüsse, seitlich scrollbar"><table class="hh-years"><thead><tr><th>Jahr</th><th class="num">Einnahmen</th><th class="num">Ausgaben</th><th class="num">Saldo</th><th class="num">Zinsen</th><th class="num">Schulden</th><th class="num">Spielersteuer</th></tr></thead><tbody>
    ${ys.map((y) => `<tr><td>${int(y.y)}</td><td class="num">${esc(mrd(toMrd(y.totalRev, y.gdp)))}</td><td class="num">${esc(mrd(toMrd(y.totalExp, y.gdp)))}</td>
      <td class="num ${y.deficit > 0 ? 'down' : 'up'}">${y.deficit > 0 ? '−' : '+'}${num(Math.abs(y.deficit), 1)} %</td><td class="num">${esc(mrd(toMrd(y.interest ?? 0, y.gdp)))}</td>
      <td class="num">${num(y.debt, 1)} %</td><td class="num">${eur(y.ptax ?? 0, 0)}</td></tr>`).join('')}</tbody></table></div>`;
}
