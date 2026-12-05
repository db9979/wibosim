// Team Märkte (Anzeige): Unternehmensanleihen mit fester Fälligkeit, Weizen (WEIZ) und die Krypto-Grenze im Orderticket.
import { gl } from './ui.js';
import { esc, num, int, eur, chg, dirCls, meter } from './util.js';

/** Unternehmensanleihen bekommen in der Marktliste eine eigene Gruppe (Staatsanleihen bleiben unter „Anleihen“) */
export const isCorpBond = (t) => t?.kind === 'bond' && !!t.issuer;
export const CORP_GROUP = 'bond:corp';
export const CORP_GROUP_NAME = 'Unternehmensanleihen';

/** Zeile „Restlaufzeit“ der Anleihe-Detailansicht: konstant (WIB2, NVLT5) oder fester Fälligkeitstag */
export function maturityHtml(i) {
  if (!i?.fixed) return `${int(i?.maturity)} Jahre (konstant)`;
  const d = i.matIn ?? 0;
  return `${num(i.maturity, 2)} Jahre · ${d <= 0 ? '<b>heute fällig</b>' : `fällig in <b>${int(d)}</b> Handelstag${d === 1 ? '' : 'en'}`}`;
}

/** Zusatzkasten für Anleihen mit fester Fälligkeit (Rückzahlung, Aufschlag, Verlauf) */
export function fixedBondHtml(c) {
  const f = c.fixedBond;
  if (!f) return '';
  const i = c.info ?? {};
  const toPar = Number.isFinite(i.cleanPrice) ? 100 - i.cleanPrice : null;
  const hist = (f.history ?? []).map((h) => `<li>${esc(h.text)}</li>`).join('');
  return `<section class="mkt-fixed" aria-label="Fälligkeit und Rückzahlung">
    <h3 class="h4">Fälligkeit &amp; Rückzahlung</h3>
    <div class="kpis">
      <div><small>Status</small><b>${esc(f.status)}</b><small>${f.issues > 1 ? `${int(f.issues)}. Emission` : 'Erstemission'}</small></div>
      <div><small>Fällig in</small><b>${int(f.matIn)} T</b><small>${num(f.maturity, 2)} Jahre</small></div>
      <div><small>${gl('Risikoaufschlag', 'Aufschlag')} ggü. Staat</small><b>${num(f.spread * 100, 0)} Bp.</b><small>Staatsrendite ${num(f.govYield, 2)} %</small></div>
      <div><small>Bis 100 €</small><b class="${dirCls(toPar)}">${toPar === null ? '–' : `${toPar >= 0 ? '+' : '−'}${num(Math.abs(toPar), 2)} €`}</b><small>Kursgewinn bei Rückzahlung</small></div>
    </div>
    <p class="muted small">Zur Fälligkeit zahlt der Emittent 100 € je Stück zurück, dazu den letzten Kupon – Kursgewinn oder -verlust bis dahin steht also schon fest, solange der Emittent nicht ausfällt. Fällt er aus, gibt es nur die ${gl('Rückzahlungsquote')}; Anleihegläubiger werden vor den Aktionären bedient. Neue Emissionen nach der Fälligkeit sind selten und werden gemeldet.</p>
    ${hist ? `<details class="mkt-hist"><summary>Verlauf dieser Anleihe</summary><ul class="plain small">${hist}</ul></details>` : ''}
  </section>`;
}

const STAGE_TXT = {
  Wachstum: 'Wetter entscheidet jetzt über die Ernte – Dürre, Frost oder ideales Wetter verschieben die Prognose.',
  'Ernte & Einlagerung': 'Die neue Ernte ist eingebracht und eingepreist; Weizen ist reichlich.',
  Winterruhe: 'Die Wintersaat ruht. Der Preis steigt langsam um die Lagerkosten, Weltmarkt-Meldungen bewegen ihn.',
  Aussaat: 'Die Felder werden bestellt – das Wetter der nächsten Monate zählt.',
};

/** Weizenmarkt: Saison, Ernteprognose, Weltmarkt, Agrarpolitik */
export function wheatHtml(w) {
  if (!w) return '';
  const p = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x * 100), 1)} %`;
  const fcW = Math.round((w.forecastWeight ?? 0) * 100);
  const laws = [w.exportStop ? 'Der <b>Exportstopp</b> gilt: Weizen bleibt im Land, der Inlandspreis ist niedriger – die Landwirte sind unzufrieden.' : '',
    w.reserve ? 'Die <b>staatliche Getreidereserve</b> gilt: Ernte- und Weltmarktschocks wirken nur zu 60 %.' : ''].filter(Boolean).join(' ');
  return `<section class="mkt-wheat" aria-label="Weizenmarkt">
    <h3 class="h4">${gl('Ernte', 'Ernte')} &amp; Saison</h3>
    <div class="kpis">
      <div><small>Spielmonat</small><b>${esc(w.month)}</b><small>${esc(w.stage)}</small></div>
      <div><small>Saisonanteil</small><b class="${dirCls(w.season)}">${p(w.season)}</b><small>billig nach der Ernte</small></div>
      <div><small>Ernteprognose</small><b class="${dirCls(w.forecast)}">${p(w.forecast)}</b><small>ggü. Mittel · ${fcW} % eingepreist</small></div>
      <div><small>Letzte Ernte</small><b class="${dirCls(w.crop ?? 0)}">${w.crop === null || w.crop === undefined ? '–' : p(w.crop)}</b><small>Wirkung ${chg((w.cropEffect ?? 0) * 100)}</small></div>
      <div><small>Weltmarkt</small><b class="${dirCls(-(w.world ?? 0))}">${chg((w.world ?? 0) * 100)}</b><small>klingt ab</small></div>
    </div>
    ${meter(w.cycle ?? 0, { label: `Erntejahr: ${num((w.cycle ?? 0) * 100, 0)} Prozent bis zur nächsten Ernte`, cls: 'mkt-cycle' })}
    <p class="small">Nächster Erntebericht in <b>${int(w.nextHarvestIn)}</b> Handelstagen. ${esc(STAGE_TXT[w.stage] ?? '')}</p>
    <p class="muted small">Eine kleinere Ernte (Prognose im Minus) macht Weizen teurer – je näher die Ernte, desto stärker ist die Prognose schon im Preis. Teurer Weizen erhöht die Lebensmittelpreise (Inflation), belastet Konsum- und Brauereiwerte leicht und freut die Landbevölkerung; Agrarchemie profitiert.${laws ? ` ${laws}` : ''}</p>
  </section>`;
}

/** Krypto-Grenze im Orderticket: „erlaubt noch bis … Stück“ (p = aktives Depot vom Server, px = erwarteter Preis) */
export function cryptoHint(t, p, qty, px) {
  const c = p?.crypto;
  if (t?.kind !== 'crypto' || !c?.on) return '';
  const price = px > 0 ? px : (t.ask ?? t.last);
  const n = price > 0 ? Math.max(0, Math.floor(c.room / price + 1e-9)) : 0;
  const share = c.equity > 0 ? (c.held / c.equity) * 100 : 0;
  const base = `${gl('Krypto-Grenze')}: höchstens ${num(c.pct, 0)} % des Depotwerts (${eur(c.cap, 0)}) in Krypto – du hältst ${eur(c.held, 0)} (${num(share, 1)} %)${c.pending > 0 ? `, offene Kauforders ${eur(c.pending, 0)}` : ''}.`;
  if (qty > n) return `<span class="warn">${base} Erlaubt sind noch bis ${int(n)} Stück – so würde die Order abgelehnt.</span>`;
  return `${base} Erlaubt noch bis <b>${int(n)} Stück</b>.`;
}
