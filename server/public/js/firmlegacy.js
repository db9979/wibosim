// Meine Firma, Paket „Vermächtnis“: Bereich „Chronik“ mit Tradition, Gründerdividende, Nachfolge und den Saisonkarten
// („Was aus deiner Firma wurde“), dazu der Rang im Firmenkopf, ein Abschnitt im öffentlichen Firmenporträt und für
// Spieler ohne Firma die Firmen, die gerade zum Verkauf stehen. Regeln auf dem Server (firmlegacy.js); hier nur
// Darstellung und Rückfragen.
import { ask } from './ui.js';
import { esc, int, num } from './util.js';
import { dayLbl } from './days.js';
import { mio, sPct, dep, card, help } from './firmfmt.js';

const chg = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && a > 0 ? b / a - 1 : null);
const TRAD_CLS = { Neugründung: '', Etabliert: '', Traditionshaus: ' earn', Institution: ' earn' };

/** Rang im Firmenkopf */
export function legacyBadge(f) {
  const t = f.legacy?.trad;
  if (!t) return '';
  return `<span class="badge-s${TRAD_CLS[t.label] ?? ''}" title="${esc(`${t.label}: ${t.survived} überstandene Saison${t.survived === 1 ? '' : 's'}, gegründet in Saison ${t.season0}`)}">${esc(t.label)}</span>`;
}

// ================================================================ Bereich „Chronik“
function tradHtml(f, x) {
  const t = x.trad, e = t.effects;
  const eff = e ? [
    e.kdPp > 0 ? `Zinsvorteil für neue Kredite: <b class="up">−${num(e.kdPp, 2)} Pp.</b>` : 'Zinsvorteil: noch keiner',
    e.loyalPct > 0 ? `Großkunden verlängern eher: <b class="up">+${num(e.loyalPct, 1)} %</b>` : 'Kundentreue: üblich',
    e.candPct > 0 ? `Bewerber verlangen weniger Gehalt: <b class="up">−${num(e.candPct, 1)} %</b>${e.strong ? ', dazu stärkere Bewerber' : ''}` : 'Bewerber: üblich',
  ].map((s) => `<li>${s}</li>`).join('') : '<li>Abgeschaltet</li>';
  return card('flgTrad', 'Tradition &amp; Vermächtnis', `
    <p class="fpl-head"><b>${esc(t.label)}</b> <small class="muted">${int(t.survived)} überstandene Saison${t.survived === 1 ? '' : 's'} · gegründet in Saison ${int(t.season0)}</small></p>
    ${t.next ? `<p class="small">Nächster Rang: <b>${esc(t.next.label)}</b> nach ${int(t.next.in)} weiteren Saison${t.next.in === 1 ? '' : 's'}.</p>` : '<p class="small">Höchster Rang erreicht.</p>'}
    <ul class="small">${eff}</ul>
    ${help('Jede überstandene Saison zählt. Ränge: im ersten Jahr, Etabliert (2), Traditionshaus (ab 3), Institution (ab 6). Die Wirkung ist klein und gedeckelt: ein Abschlag auf den Zins neuer Schulden, etwas treuere Großkunden und etwas günstigere Bewerber; eine Institution zieht zusätzlich stärkere Bewerber an. Gekaufte Firmen behalten ihr Alter.')}`);
}
function divHtml(f, x) {
  const r = x.rules;
  if (!r.divOn) return '';
  const list = x.divs.length ? `<ul class="small plain">${x.divs.map((d) => `<li>Saison ${int(d.season)}: ${dep(d.total, 2)} – ${d.void ? `<span class="down">entfallen (${esc(d.void === 'insolvenz' ? 'Insolvenz' : 'Firma beendet')})</span>, gezahlt ${dep(d.paid, 2)}` : d.next == null ? 'vollständig gezahlt' : `Rate ${int(d.k)} von ${int(d.n)} gezahlt, nächste ${esc(dayLbl(d.next, { year: false }))}`}</li>`).join('')}</ul>` : '<p class="muted small">Noch keine Gründerdividende – sie kommt mit dem nächsten Saisonwechsel.</p>';
  const est = x.est ? `<p class="small">Stand jetzt etwa <b>${dep(x.est.div, 0)}</b> für die ganze Gründergruppe (nach Anteilen aufgeteilt).</p>` : '';
  return card('flgDiv', 'Gründerdividende', `${est}${list}
    ${help(`Wer zum Saisonende Gründer- oder Vorstandsanteile hält, bekommt in der neuen Saison einen Betrag ins Depot: Standard ${num(r.divPct, 1)} % der eingezahlten Einlage der Gründergruppe (bei euch ${dep(r.paid ?? 0, 0)}), je nach Gewinn, Wertentwicklung und Platz in der Unternehmer-Rangliste das 0,6- bis 1,8-Fache, höchstens ${num(r.divMax, 1)} % des Startkapitals je Firma; aufgeteilt nach Einlage. Wer Anteile ohne Einlage übernommen hat (Nachfolge), bekommt keinen Anteil. Ausgezahlt in ${int(r.rates)} Raten im Abstand von ${int(r.every)} Handelstagen, gebucht als Dividende (Abgeltungsteuer wie im Depot). Insolvente oder verkaufte Firmen zahlen nichts.`)}`);
}
function saleHtml(f, x) {
  const r = x.rules, w = x.window;
  if (!r.saleOn) return '';
  const founder = f.isFounder;
  let body;
  if (x.sale?.status === 'vereinbart') {
    body = `<p>Übergabe an <b>${esc(x.sale.buyer)}</b>${x.sale.rival ? ' (KI-Rivale)' : ''} zum Saisonende vereinbart.</p>
      ${founder && w.open ? '<p class="row-actions"><button type="button" class="btn ghost small" data-act="flgCancel">Zurückziehen und behalten</button></p>' : ''}`;
  } else if (x.sale?.status === 'offen') {
    const bids = x.bids.length ? `<ul class="plain">${x.bids.map((b) => `<li>${esc(b.name)} <small class="muted">${esc(dayLbl(b.day, { year: false }))}</small> ${founder ? `<button type="button" class="btn small buy" data-act="flgAccept" data-pid="${esc(b.pid)}" data-name="${esc(b.name)}">Annehmen</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Noch kein Angebot eines Mitspielers.</p>';
    body = `<p>Die Firma steht zum Verkauf.</p>${bids}${founder ? `<p class="row-actions">${x.rivalsFree ? '<button type="button" class="btn small" data-act="flgRival">An einen KI-Rivalen übergeben</button>' : ''}<button type="button" class="btn ghost small" data-act="flgCancel">Doch behalten</button></p>` : ''}`;
  } else if (w.open) {
    body = founder ? `<p>Letzte Saisonwoche: noch ${int(w.left)} Tag${w.left === 1 ? '' : 'e'}. Behalten bringt die Gründerdividende, eine Übergabe bringt Karrierepunkte${x.est ? ` (etwa ${int(x.est.pts)})` : ''}.</p>
      <p class="row-actions"><button type="button" class="btn small" data-act="flgOffer">Mitspielern anbieten</button>${x.rivalsFree ? '<button type="button" class="btn ghost small" data-act="flgRival">An einen KI-Rivalen übergeben</button>' : ''}</p>` : '<p class="small">Über eine Nachfolge entscheidet der Gründer.</p>';
  } else body = `<p class="small muted">Verkaufen geht nur in der letzten Saisonwoche (die letzten ${int(w.days)} Tage).${x.est ? ` Stand jetzt brächte eine Übergabe etwa ${int(x.est.pts)} Karrierepunkte.` : ''}</p>`;
  return card('flgSale', 'Nachfolge &amp; Verkauf', `${body}
    ${help(`Zum Saisonende kann der Gründer die Firma an einen KI-Rivalen oder an einen Mitspieler mit Angebot übergeben. Der Erlös ist kein Geld, sondern Karrierepunkte (Baustein „Firmenverkauf“, höchstens ${int(r.saleMax)}), ab dem zweiten Verkauf der Profil-Titel „Serienunternehmer“. Die Firma lebt beim Käufer weiter, die Chronik bleibt. Danach darfst du sofort neu gründen – in einer anderen Branche und ohne Saisonkontingent.`)}`);
}
function seasonCard(e, cur = false) {
  const ch = chg(e.from?.value, e.to?.value);
  const what = e.listed ? 'Börsenwert' : 'Eigenkapital';
  const row = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');
  const status = e.end ? `<span class="badge-s halt">${esc(e.end.text)}</span>` : e.sale ? `<span class="badge-s warn">übernommen von ${esc(e.sale.buyer)}</span>` : e.trad ? `<span class="badge-s">${esc(e.trad)}</span>` : '';
  return `<article class="card flg-season" id="flgS-${int(e.n)}${e.end ? '-e' : ''}"><h3 class="card-h">Saison ${int(e.n)} ${status}</h3><div class="body">
    <dl class="fi-cash">
      ${row(`${what} Beginn → Ende`, `${mio(e.from?.value)} → ${mio(e.to?.value)}${ch != null ? ` <span class="${ch >= 0 ? 'up' : 'down'}">${sPct(ch)}</span>` : ''}`)}
      ${row(e.listed ? 'Kurs Beginn → Ende' : 'Buchwert je Aktie', Number.isFinite(e.from?.px) || Number.isFinite(e.to?.px) ? `${Number.isFinite(e.from?.px) ? `${num(e.from.px)} €` : '–'} → ${Number.isFinite(e.to?.px) ? `${num(e.to.px)} €` : '–'}` : '')}
      ${row('Unternehmer-Rangliste', e.rank ? `Platz ${int(e.rank)} von ${int(e.of)}` : '')}
      ${row('Bestes Quartal', e.best ? `${esc(e.best.label)}: ${mio(e.best.profit)}` : '')}
      ${row('Schwächstes Quartal', e.worst ? `${esc(e.worst.label)}: ${mio(e.worst.profit)}` : '')}
      ${row('Meilensteine', e.miles?.length ? esc(e.miles.join(', ')) : '')}
      ${row('Überstandene Krisen', e.crises?.length ? esc(e.crises.join(', ')) : '')}
      ${row('Gründerdividende', e.div ? `${dep(e.div.total, 2)} in ${int(e.div.rates)} Raten` : '')}
    </dl>
    ${e.review?.text && !cur ? `<blockquote class="small flg-review">${esc(e.review.text)}${e.review.by === 'vorlage' ? '' : ' <small class="muted">(formuliert)</small>'}</blockquote>` : ''}
  </div></article>`;
}
/** Bereich „Chronik“: Tradition, Gründerdividende, Nachfolge, Saisonkarten */
export function legacyAreaHtml(f) {
  const x = f.legacy;
  if (!x) return '<p class="muted">Die Chronik ist derzeit abgeschaltet.</p>';
  const cur = x.cur ? seasonCard({ n: x.cur.n, from: x.cur.from, to: { value: f.listedInfo?.mcap ?? f.balance?.equity ?? null, px: f.listedInfo?.last ?? f.valuation?.bps ?? null }, listed: f.status === 'listed', rank: x.est?.rank ?? null, of: f.rank?.of ?? 0, trad: 'laufende Saison' }, true) : '';
  const list = x.chron.length ? x.chron.map((e) => seasonCard(e)).join('') : '<p class="muted small">Der erste Eintrag entsteht beim nächsten Saisonwechsel: Wert zu Beginn und am Ende, Rang, bestes und schwächstes Quartal, Meilensteine, Krisen – und ein Rückblick „Was aus deiner Firma wurde“.</p>';
  return `<div class="grid2">${tradHtml(f, x)}${saleHtml(f, x)}${divHtml(f, x)}</div>
    <section class="flg-chron" id="flgChron" aria-labelledby="flgChronH"><h2 class="card-h" id="flgChronH">Saisonchronik</h2>${cur}${list}</section>`;
}

// ================================================================ öffentliches Firmenporträt
export function legacyPubHtml(f, sec) {
  const x = f.legacy;
  if (!x?.trad) return '';
  const t = x.trad;
  const rows = (x.chron ?? []).map((e) => {
    const ch = chg(e.from?.value, e.to?.value);
    return `<li><b>Saison ${int(e.n)}</b> ${e.rank ? `· Platz ${int(e.rank)} von ${int(e.of)} ` : ''}${ch != null ? `· <span class="${ch >= 0 ? 'up' : 'down'}">${sPct(ch)}</span> ` : ''}${e.sale ? `· übernommen von ${esc(e.sale.buyer)}` : e.end ? `· ${esc(e.end.text)}` : ''}${e.miles?.length ? ` <small class="muted">${esc(e.miles.slice(0, 2).join(', '))}</small>` : ''}</li>`;
  }).join('');
  const sale = x.forSale ? `<p class="small"><b>Steht zum Saisonende zum Verkauf</b> (${int(x.forSale.bids)} Angebot${x.forSale.bids === 1 ? '' : 'e'}). <button type="button" class="btn small" data-act="flgBid" data-id="${esc(x.id)}">Angebot abgeben</button></p>` : '';
  return sec('legacy', 'Tradition und Chronik', `<p class="small"><b>${esc(t.label)}</b> · ${int(t.survived)} überstandene Saison${t.survived === 1 ? '' : 's'} · gegründet in Saison ${int(t.season0)}</p>${sale}${rows ? `<ul class="fpb-list plain">${rows}</ul>` : ''}`);
}

// ================================================================ ohne Firma: Angebote und eigene Verkäufe
export function playerLegacyHtml(v) {
  const x = v.legacy;
  if (!x) return '';
  const offers = x.offers?.length ? card('flgOffers', 'Firmen zum Saisonende abzugeben', `<ul class="plain">${x.offers.map((o) => `<li><b>${esc(o.name)}</b> <small class="muted">${esc(o.sectorName)} · ${esc(o.trad)} · Gründer ${esc(o.founder)} · ${int(o.bids)} Angebot${o.bids === 1 ? '' : 'e'}</small>
      ${o.mine ? `<button type="button" class="btn ghost small" data-act="flgUnbid" data-id="${esc(o.id)}">Angebot zurückziehen</button>` : o.why ? `<small class="muted">${esc(o.why)}</small>` : `<button type="button" class="btn small" data-act="flgBid" data-id="${esc(o.id)}">Angebot abgeben</button>`}</li>`).join('')}</ul>
      ${help('Gründer können ihre Firma in der letzten Saisonwoche übergeben. Wer ein Angebot abgibt und angenommen wird, führt die Firma ab der neuen Saison weiter – ohne Kaufpreis; der Gründer bekommt Karrierepunkte. Eine Firma je Spieler.')}`) : '';
  const sales = x.sales?.length ? card('flgSales', `Deine Firmenverkäufe${x.serial ? ' · Serienunternehmer' : ''}`, `<ul class="small plain">${x.sales.map((s) => `<li>Saison ${int(s.season)}: ${esc(s.name)} an ${esc(s.buyer)}${s.rival ? ' (KI-Rivale)' : ''} – ${int(s.pts)} Karrierepunkte</li>`).join('')}</ul>
      ${x.ban ? `<p class="small">Nach dem Verkauf der ${esc(x.ban.name)}: in dieser Saison keine weitere Gründung in der Branche ${esc(x.ban.sectorName)}.${x.quotaFree ? ' Deine nächste Gründung zählt nicht zum Saisonkontingent.' : ''}</p>` : ''}`) : '';
  return offers || sales ? `<div class="grid2">${offers}${sales}</div>` : '';
}

// ================================================================ Aktionen
export function initFirmLegacy({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="flg"]');
    if (!a || a.disabled) return;
    const d = a.dataset;
    switch (d.act) {
      case 'flgOffer': if (await ask({ title: 'Firma zum Verkauf stellen?', text: 'Mitspieler können bis zum Saisonende ein Angebot abgeben; du entscheidest, wen du nimmst. Übergeben wird beim Saisonwechsel – bis dahin kannst du zurückziehen.', ok: 'Anbieten' })) run('firmLegacy', { op: 'offer' }, 'Die Firma steht zum Verkauf.'); break;
      case 'flgRival': if (await ask({ title: 'An einen KI-Rivalen übergeben?', text: 'Ein Rivale ohne eigene Firma übernimmt zum Saisonende und führt nach seiner Strategie weiter. Du bekommst Karrierepunkte, kein Geld, und keine Gründerdividende für diese Saison.', ok: 'Übergabe vereinbaren', danger: true })) run('firmLegacy', { op: 'rival' }, 'Übergabe an einen Rivalen vereinbart.'); break;
      case 'flgAccept': if (await ask({ title: `Angebot von ${d.name} annehmen?`, text: `${d.name} übernimmt die Firma zum Saisonende. Du bekommst Karrierepunkte, kein Geld, und keine Gründerdividende für diese Saison.`, ok: 'Annehmen', danger: true })) run('firmLegacy', { op: 'accept', pid: d.pid }, `Übergabe an ${d.name} vereinbart.`); break;
      case 'flgCancel': if (await ask({ title: 'Verkauf zurückziehen?', text: 'Die Firma bleibt bei dir; offene Angebote verfallen.', ok: 'Behalten' })) run('firmLegacy', { op: 'cancel' }, 'Die Firma bleibt bei dir.'); break;
      case 'flgBid': if (await ask({ title: 'Angebot abgeben?', text: 'Nimmt der Gründer an, führst du die Firma ab der neuen Saison. Eine Firma je Spieler.', ok: 'Angebot abgeben' })) run('firmLegacy', { op: 'bid', id: d.id }, 'Angebot abgegeben.'); break;
      case 'flgUnbid': run('firmLegacy', { op: 'unbid', id: d.id }, 'Angebot zurückgezogen.'); break;
      default: break;
    }
  });
}
