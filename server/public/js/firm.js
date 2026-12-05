// Meine Firma (Spielerfirmen, Schritt A): Gründungsassistent mit Logo aus dem Pool, Startup-Übersicht mit Quartalszahlen,
// Vorstandssitzung je Quartal, Börsengang-Antrag, Mitgründer, Eigengeschäfte (Directors' Dealings) und Liste aller
// Spielerfirmen. Die Regeln stehen auf dem Server (firm.js, firmmodel.js); hier nur Darstellung und Formulare.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, eur, frac, patch, player } from './util.js';
import { logo, markSvg } from './logos.js';

const STATUS = { startup: 'Startup', ipo: 'Zeichnung läuft', listed: 'an der Börse', closed: 'beendet' };
const ENDED = { aufgeloest: 'aufgelöst', insolvenz: 'insolvent', delisted: 'von der Börse genommen', admin: 'von der Spielleitung beendet' };
const mio = (x) => (Number.isFinite(x) ? `${num(x / 1e6, Math.abs(x) >= 1e8 ? 0 : 1)} Mio. €` : '–');
const pct1 = (x) => frac(x, 1);
let draft = { sector: null, mark: null };

/** Logo-Kachel (SVG) einer Firma aus dem Pool – auch bevor sie an der Börse ist */
const markTile = (sym, name, o, size = 40) => `<svg class="tlogo firm-logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${markSvg(sym, name, o)}</svg>`;
const opts = (list, cur) => list.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.label)}${x.short ? ` – ${esc(x.short)}` : ''}</option>`).join('');

// ================================================================ ohne Firma
function invitesHtml(v) {
  if (!v.invites?.length) return '';
  return v.invites.map((i) => `<div class="card invite" role="alert"><div class="body">
    <p><b>${esc(i.founder)}</b> lädt dich ein, Mitgründer der <b>${esc(i.name)}</b> (${esc(i.sectorName ?? i.sector)}) zu werden.</p>
    <form class="inline-form firm-join" data-id="${esc(i.id)}"><label for="fj-${esc(i.id)}">Einlage in €</label>
      <input id="fj-${esc(i.id)}" type="number" min="${v.rules.minJoin}" step="500" value="${v.rules.minJoin}" required>
      <button type="submit" class="btn buy">Einsteigen</button><button type="button" class="btn ghost" data-act="firmDecline" data-id="${esc(i.id)}">Ablehnen</button></form>
    <p class="muted small">Mindestens ${eur(v.rules.minJoin, 0)}, höchstens ${eur(Math.min(v.maxCapital, i.founderPaid ?? Infinity), 0)} (frei verfügbar, höchstens ${int(v.rules.maxCapitalPct)} % deines Depotwerts, nicht mehr als die Gründereinlage). Du steigst zum Buchwert je Aktie ein.</p>
  </div></div>`).join('');
}

function foundHtml(v) {
  const r = v.rules;
  const why = v.canFound ?? [];
  const sectors = v.sectors ?? [];
  const sec = sectors.find((s) => s.id === draft.sector) ?? sectors[0];
  if (sec && draft.sector !== sec.id) { draft.sector = sec.id; draft.mark = null; }
  const marks = sec?.freeMarks ?? [];
  if (draft.mark && !marks.includes(draft.mark)) draft.mark = null;
  const markPick = marks.length
    ? `<div class="firm-marks" role="radiogroup" aria-label="Logo aus dem Pool">${marks.slice(0, 12).map((k, i) => `<label class="firm-mark"><input type="radio" name="firmMark" value="${esc(k)}"${(draft.mark ?? marks[0]) === k || (!draft.mark && i === 0) ? ' checked' : ''}><span class="sr">Logo ${i + 1}</span>${markTile(`NEU${i}`, '', { mark: k, sector: sec.id }, 44)}</label>`).join('')}</div>`
    : '<p class="muted small">Für diese Branche ist gerade kein Pool-Logo frei – deine Firma bekommt ein Monogramm.</p>';
  const c = v.catalog;
  return `<div class="card"><h2 class="card-h">Firma gründen</h2><div class="body">
    <p>Gründe deine eigene Aktiengesellschaft in Wiborien: Steckbrief anlegen, Geschäftsmodell wählen, Quartal für Quartal wachsen und nach ${int(r.ipoMinQuarters)} Quartalen an die Börse gehen. Deine Einlage wird im Verhältnis 1 : ${int(r.scale)} durch Förderkredite und stille Beteiligungen der Wiborischen Gründerbank ergänzt – dein Beteiligungswert folgt der Firma im selben Verhältnis und zählt in die Rangliste.</p>
    <ul class="firm-rules small">
      <li>${v.early ? `von der Spielleitung vorzeitig freigegeben (sonst ab Stufe ${int(r.minLevel)})` : `ab Stufe ${int(r.minLevel)} (du: Stufe ${int(v.level)})`}, Einlage ${eur(r.minCapital, 0)} bis ${eur(Math.max(r.minCapital, v.maxCapital), 0)} aus dem Depot</li>
      <li>eine Firma je Spieler; diese Saison ${int(r.seasonUsed)} von ${int(r.maxPerSeason)} Gründungen, ${int(r.active)} von ${int(r.maxActive)} Firmen aktiv</li>
      <li>nach dem Börsengang: Haltefrist ${int(r.lockDays)} Handelstage, danach Eigengeschäfte nur im Handelsfenster nach den Quartalszahlen</li>
    </ul>
    ${why.length ? `<div class="note warn" role="status"><b>Noch nicht möglich:</b> ${why.map(esc).join(' · ')}</div>` : ''}
    <form id="firmFoundForm" class="firm-form"${why.length ? ' aria-disabled="true"' : ''}>
      <div class="row2"><div class="field"><label for="ffName">Name (ohne Rechtsform)</label><input id="ffName" required minlength="3" maxlength="28" autocomplete="off" placeholder="z. B. Nordlicht Werke"></div>
        <div class="field"><label for="ffLegal">Rechtsform</label><select id="ffLegal">${(v.legalForms ?? []).map((x) => `<option>${esc(x)}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="field"><label for="ffSector">Branche</label><select id="ffSector">${sectors.map((s) => `<option value="${esc(s.id)}"${s.id === sec?.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="ffHq">Sitz in Wiborien</label><select id="ffHq">${(v.hqs ?? []).map((x) => `<option>${esc(x)}</option>`).join('')}</select></div></div>
      <div class="field"><label for="ffDesc">Kurzbeschreibung (20–240 Zeichen)</label><textarea id="ffDesc" required minlength="20" maxlength="240" rows="2" placeholder="Was macht deine Firma? Keine echten Marken, Orte oder Links."></textarea></div>
      <fieldset class="field"><legend>Logo aus dem Pool</legend>${markPick}</fieldset>
      <div class="row2"><div class="field"><label for="ffPrice">Preisstrategie</label><select id="ffPrice">${opts(c.price, 'premium')}</select></div>
        <div class="field"><label for="ffInvest">Investitionen</label><select id="ffInvest">${opts(c.invest, 'normal')}</select></div></div>
      <div class="row2"><div class="field"><label for="ffFocus">Ausrichtung</label><select id="ffFocus">${opts(c.focus, 'ausgewogen')}</select></div>
        <div class="field"><label for="ffDebt">Verschuldung</label><select id="ffDebt">${opts(c.debt, 'niedrig')}</select></div></div>
      <div class="field"><label for="ffCap">Einlage in €</label><input id="ffCap" type="number" min="${r.minCapital}" max="${Math.max(r.minCapital, v.maxCapital)}" step="1000" value="${r.minCapital}" required></div>
      <div class="row-actions"><button type="submit" class="btn"${why.length ? ' disabled' : ''}>Firma gründen</button></div>
      <p class="muted small">Die Firmengeschichte schreibt der Wirtschaftsredakteur (KI) im Hintergrund – bis dahin steht eine Vorlage mit deiner Kurzbeschreibung im Porträt.</p>
    </form></div></div>`;
}

function listHtml(v) {
  const L = v.firms ?? [];
  if (!L.length) return '<div class="card"><h2 class="card-h">Spielerfirmen</h2><div class="body"><p class="muted">Noch keine Spielerfirma – sei die erste Gründerin oder der erste Gründer!</p></div></div>';
  return `<div class="card"><h2 class="card-h">Spielerfirmen <span class="muted small">${int(L.length)} aktiv</span></h2><div class="body flush scroll-x"><table><thead><tr><th>Firma</th><th>Branche</th><th>Stand</th><th>Gründer</th></tr></thead><tbody>
    ${L.map((x) => `<tr><td>${x.status === 'listed' ? `<button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 24, name: x.name })}<b>${esc(x.name)}</b></button>` : `<span class="has-logo">${markTile(x.symbol, x.name, { mark: x.mark, sector: x.sector }, 24)} <b>${esc(x.name)}</b></span>`}</td>
      <td>${esc(x.sectorName ?? x.sector)}</td><td><span class="badge-s${x.status === 'listed' ? ' earn' : ''}">${esc(STATUS[x.status] ?? x.status)}</span></td><td>${player(x.founder)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
}

// ================================================================ eigene Firma
function headHtml(f) {
  const listed = f.status === 'listed';
  const li = f.listedInfo;
  const st = f.ended ? `beendet: ${ENDED[f.ended.reason] ?? f.ended.reason}` : STATUS[f.status];
  return `<div class="card firm-head"><div class="body">
    <div class="firm-title">${markTile(f.symbol, f.name, { mark: f.mark, sector: f.sector }, 56)}
      <div><h2 class="firm-name">${esc(f.name)} <span class="muted small">${esc(f.symbol)}</span></h2>
      <p class="muted small">${esc(f.sectorName)} · Sitz ${esc(f.hq)} · gegründet an Handelstag ${int(f.foundedDay)} · <span class="badge-s founder-badge">Gründer: ${esc(f.founder)}</span> <span class="badge-s${listed ? ' earn' : ''}">${esc(st)}</span></p>
      <p>${esc(f.desc)}</p>
      ${listed ? `<button type="button" class="btn small" data-act="sym" data-sym="${esc(f.symbol)}">Zur Aktie ${esc(f.symbol)}</button> <button type="button" class="btn ghost small" data-prt="${esc(f.symbol)}">Firmenporträt</button>` : ''}</div></div>
    <div class="kpis big">
      <div><small>Dein Beteiligungswert</small><b>${eur(f.mine?.value, 0)}</b><small>Einlage ${eur(f.mine?.paid, 0)}</small></div>
      ${listed ? `<div><small>Kurs</small><b>${num(li.last)} €</b><small>Ausgabe ${num(li.ipoPrice)} €</small></div><div><small>Börsenwert</small><b>${mio(li.mcap)}</b></div><div><small>Gründergruppe</small><b>${pct1(li.groupPct)}</b></div>`
        : `<div><small>Buchwert je Aktie</small><b>${num(f.valuation?.bps)} €</b></div><div><small>Innerer Wert je Aktie</small><b>${num(f.valuation?.fv)} €</b><small>so sähe es der Markt</small></div>`}
      <div><small>Bonität</small><b>${esc(f.rating ?? '–')}</b><small>${esc(f.outlook ?? '')}</small></div>
      <div><small>Wachstum (Erwartung)</small><b>${pct1(f.growth)}</b></div>
      <div><small>Nächste Zahlen</small><b>${f.nextReportIn != null ? `in ${int(f.nextReportIn)} T.` : '–'}</b></div>
      <div><small>Mitarbeitende</small><b>${int(f.employees)}</b></div>
      ${f.mine?.divs ? `<div><small>Dividenden erhalten</small><b>${eur(f.mine.divs, 0)}</b></div>` : ''}
    </div>
    <p class="muted small">Maßstab 1 : ${int(f.scale)} – Beteiligungswert = deine Aktien × ${listed ? 'Kurs (ohne Prognose-Aufschlag)' : 'Buchwert je Aktie'} ÷ ${int(f.scale)}. ${listed ? `Haltefrist bis Handelstag ${int(li.lockUntil)}.` : ''}</p>
  </div></div>`;
}

function holdersHtml(f) {
  return `<div class="card"><h2 class="card-h">Gründer &amp; Mitgründer</h2><div class="body flush scroll-x"><table><thead><tr><th>Name</th><th>Rolle</th><th class="num">Aktien</th><th class="num">Anteil</th><th class="num">Wert</th></tr></thead><tbody>
    ${f.holders.map((h) => `<tr${h.me ? ' class="me"' : ''}><td>${player(h.name)}</td><td>${esc(h.role)}</td><td class="num">${int(h.shares)}</td><td class="num">${pct1(h.pct)}</td><td class="num">${eur(h.value, 0)}</td></tr>`).join('')}
  </tbody></table></div>
  ${f.isFounder && f.status === 'startup' ? `<div class="body"><form class="inline-form" id="firmInviteForm"><label class="sr" for="fiName">Mitgründer einladen</label><input id="fiName" placeholder="Freund oder Clan-Mitglied einladen" autocomplete="off" minlength="3" maxlength="20"><button type="submit" class="btn">Einladen</button></form>
    ${f.invites.length ? `<p class="small muted">Offene Einladungen: ${f.invites.map((i) => esc(i.name)).join(', ')}</p>` : ''}<p class="muted small">Mitgründer steigen vor dem Börsengang zum Buchwert je Aktie ein und unterliegen denselben Insiderregeln.</p></div>` : ''}</div>`;
}

function quartersHtml(f) {
  if (!f.quarters.length) return `<div class="card"><h2 class="card-h">Quartalszahlen</h2><div class="body"><p class="muted">Die ersten Zahlen kommen in ${int(f.nextReportIn ?? 0)} Handelstagen.</p></div></div>`;
  return `<div class="card"><h2 class="card-h">Quartalszahlen</h2><div class="body flush scroll-x"><table><thead><tr><th>Quartal</th><th class="num">Umsatz</th><th class="num">Ergebnis</th><th class="num">je Aktie</th><th class="num">Erwartung</th><th class="num">Überraschung</th></tr></thead><tbody>
    ${[...f.quarters].reverse().map((q) => `<tr><td>${esc(q.label)}</td><td class="num">${q.revenue != null ? `${num(q.revenue, 0)} Mio. €` : '–'}</td><td class="num">${mio(q.profit)}</td><td class="num">${num(q.eps)} €</td><td class="num">${num(q.est)} €</td><td class="num">${pct1(q.surprise)}</td></tr>`).join('')}
  </tbody></table></div>
  ${f.balance ? `<div class="body"><div class="kpis"><div><small>Eigenkapital</small><b>${mio(f.balance.equity)}</b></div><div><small>Kasse</small><b>${mio(f.balance.cash)}</b></div><div><small>Schulden</small><b>${mio(f.balance.debt)}</b></div><div><small>Verschuldung</small><b>${f.balance.lev != null ? `${num(f.balance.lev, 1)} × EBITDA` : '–'}</b></div><div><small>Forschungserfolg</small><b>${num(f.rd, 2)}</b></div></div></div>` : ''}</div>`;
}

function boardHtml(f, v) {
  const c = v.catalog, l = f.levers, listed = f.status === 'listed';
  if (f.status === 'ipo' || f.status === 'closed') return '';
  const open = f.board.open && f.isFounder;
  const why = !f.isFounder ? 'Entscheidungen trifft der Gründer (Vorstand).' : !f.board.open ? 'Der Vorstand hat in diesem Quartal schon entschieden – die nächste Sitzung ist nach den nächsten Quartalszahlen.' : '';
  return `<div class="card"><h2 class="card-h">Vorstandssitzung <span class="muted small">einmal je Quartal</span></h2><div class="body">
    <p class="small">Jede Entscheidung wirkt über die Unternehmenszahlen – verzögert und mit Zufall. Es gibt keinen direkten Kurshebel. ${listed ? 'Beschlüsse sind öffentlich und schließen das Handelsfenster für Eigengeschäfte bis zu den nächsten Zahlen.' : ''}</p>
    ${why ? `<p class="note">${esc(why)}</p>` : ''}
    <form id="firmBoardForm" class="firm-form">
      <div class="row2"><div class="field"><label for="fbInvest">Investieren oder Gewinn mitnehmen</label><select id="fbInvest"${open ? '' : ' disabled'}>${opts(c.invest, l.invest)}</select></div>
        <div class="field"><label for="fbFocus">Ausrichtung</label><select id="fbFocus"${open ? '' : ' disabled'}>${opts(c.focus, l.focus)}</select></div></div>
      <div class="row2"><div class="field"><label for="fbPrice">Preisstrategie</label><select id="fbPrice"${open ? '' : ' disabled'}>${opts(c.price, l.price)}</select></div>
        <div class="field"><label for="fbDebt">Kredit aufnehmen oder tilgen</label><select id="fbDebt"${open ? '' : ' disabled'}>${opts(c.debt, l.debt)}</select></div></div>
      ${!f.expanded && f.neighbors?.length ? `<div class="field"><label for="fbExpand">Expansion in eine Nachbarbranche (einmalig, Ergebnis nach zwei Quartalen)</label><select id="fbExpand"${open ? '' : ' disabled'}><option value="">keine</option>${f.neighbors.map((n) => `<option value="${esc(n)}">${esc(v.sectors.find((s) => s.id === n)?.name ?? n)}</option>`).join('')}</select></div>` : f.expanded ? `<p class="small muted">Expandiert in: ${esc(v.sectors.find((s) => s.id === f.expanded)?.name ?? f.expanded)}</p>` : ''}
      ${listed ? `<div class="row2"><div class="field"><label for="fbPayout">Dividendenquote</label><select id="fbPayout"${open ? '' : ' disabled'}>${c.payouts.map((p) => `<option value="${p}"${p === l.payout ? ' selected' : ''}>${int(p * 100)} % des Gewinns</option>`).join('')}</select></div>
        <div class="field"><label for="fbGuide">Prognose für das nächste Quartal</label><select id="fbGuide"${open ? '' : ' disabled'}>${opts(c.guidance, l.guidance)}</select></div></div>
      <div class="field"><label for="fbCapital">Kapitalmaßnahme</label><select id="fbCapital"${open ? '' : ' disabled'}>${opts(c.capital, 'keine')}</select></div>
      <p class="muted small">Bei schwacher Bonität kürzt die Firma die Dividende automatisch. Rückkauf: höchstens 3 % je Quartal, nur was die Bilanz hergibt, und die Gründergruppe bleibt unter ${int(v.rules.maxStakePct)} %.</p>` : ''}
      <div class="row-actions"><button type="submit" class="btn"${open ? '' : ' disabled'}>Beschließen</button></div>
    </form>
    ${listed ? `<p class="small">Glaubwürdigkeit des Vorstands: <b>${esc(f.credibility.text)}</b>${f.credibility.misses ? ` (${int(f.credibility.misses)} verfehlte Prognose${f.credibility.misses === 1 ? '' : 'n'})` : ''}</p>` : ''}
  </div></div>`;
}

function ipoHtml(f, v) {
  if (f.status === 'ipo') return `<div class="card"><h2 class="card-h">Börsengang</h2><div class="body"><p>Die Zeichnung läuft: Preisspanne ${num(f.ipo?.lo)}–${num(f.ipo?.hi)} €, ${pct1(f.ipo?.float)} Streubesitz. Gründer und Mitgründer zeichnen nicht mit. Den Prospekt sehen alle unter „Termine → Börsengänge“.</p></div></div>`;
  if (f.status !== 'startup') return '';
  const why = f.ipoCheck ?? [];
  return `<div class="card"><h2 class="card-h">Börsengang</h2><div class="body">
    <p class="small">Voraussetzungen: ${int(v.rules.ipoMinQuarters)} Quartale mit Zahlen, mindestens ${num(v.rules.ipoMinRevenue, 0)} Mio. € Umsatz und Gewinn im letzten Quartal, Bonität besser als CCC. Der Erlös der neuen Aktien fließt in die Firmenkasse; ihr behaltet eure Anteile.</p>
    ${why.length ? `<ul class="small firm-why">${why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${f.isFounder ? `<form id="firmIpoForm" class="firm-form"><div class="row2">
      <div class="field"><label for="fiFloat">Streubesitz (neue Aktien)</label><select id="fiFloat">${[0.25, 0.3, 0.35, 0.4, 0.45, 0.5].map((x) => `<option value="${x}"${x === 0.3 ? ' selected' : ''}>${int(x * 100)} %</option>`).join('')}</select></div>
      <div class="field"><label for="fiPayout">Dividendenquote danach</label><select id="fiPayout">${v.catalog.payouts.map((p) => `<option value="${p}">${int(p * 100)} %</option>`).join('')}</select></div></div>
      <div class="row-actions"><button type="submit" class="btn"${why.length ? ' disabled' : ''}>Börsengang beantragen</button>
      <button type="button" class="btn ghost" data-act="firmDissolve">Firma auflösen</button></div>
      <p class="muted small">Der Prospekt nennt nur Zahlen aus dem Spiel. Innerer Wert heute: ${num(f.valuation?.fv)} € je Aktie – die Preisspanne liegt etwas darunter, damit die Zeichnung gelingt.</p></form>` : ''}
  </div></div>`;
}

function dealHtml(f, v) {
  if (f.status !== 'listed') return '';
  const w = f.window;
  return `<div class="card"><h2 class="card-h">Eigengeschäfte <span class="muted small">Directors' Dealings</span></h2><div class="body">
    <p class="small">Als Gründer handelst du die eigene Aktie nie über das Orderbuch. Eigengeschäfte laufen über das Gründerregister: nach der Haltefrist, im Handelsfenster (${int(v.rules.windowDays)} Handelstage ab dem Tag nach den Quartalszahlen, nur vor der Vorstandssitzung), höchstens ${num(v.rules.dealMaxPct, 1)} % des Grundkapitals je Fenster, ${num(2, 0)} % Ab- bzw. Aufschlag auf den Kurs. Jedes Geschäft wird mit Name und Stückzahl veröffentlicht.</p>
    ${w.open ? `<form id="firmDealForm" class="inline-form"><label for="fdQty">Stück</label><input id="fdQty" type="number" min="1" max="${Math.max(1, w.max - w.used)}" step="1" value="${Math.min(1000, Math.max(1, w.max - w.used))}">
      <button type="submit" class="btn sell" data-side="sell">Verkaufen (${num(w.sellPx)} €)</button><button type="submit" class="btn buy" data-side="buy">Zukaufen (${num(w.buyPx)} €)</button></form>
      <p class="muted small">In diesem Fenster noch ${int(Math.max(0, w.max - w.used))} Stück. Wert im Maßstab 1 : ${int(f.scale)}: 1.000 Aktien ≈ ${eur((1000 * w.sellPx) / f.scale, 0)}.</p>`
      : `<p class="note">${esc(w.why ?? 'Gerade geschlossen')}</p>`}
    ${f.dd.length ? `<h3 class="small">Letzte Eigengeschäfte</h3><ul class="small firm-dd">${f.dd.map((d) => `<li>Tag ${int(d.day)}: ${esc(d.name)} (${esc(d.role)}) ${d.side === 'sell' ? 'verkauft' : 'kauft'} ${int(d.qty)} Aktien zu ${num(d.price)} €</li>`).join('')}</ul>` : ''}
  </div></div>`;
}

function historyHtml(f) {
  if (!f.decisions.length) return '';
  return `<div class="card"><h2 class="card-h">Beschlüsse &amp; Verlauf</h2><div class="body"><ul class="small firm-dec">${f.decisions.map((d) => `<li><span class="muted">Tag ${int(d.day)}</span> ${esc(d.text)}</li>`).join('')}</ul></div></div>`;
}

// ================================================================ Darstellung
function render() {
  const el = $('#v-gruender');
  if (!el) return;
  if (!loggedIn()) { patch(el, '<div class="page"><div class="card"><div class="body"><p>Bitte anmelden, um eine Firma zu gründen.</p></div></div></div>'); return; }
  const v = S.firmView;
  if (!v) { patch(el, '<div class="page"><div class="card"><div class="body"><p class="muted">Lade …</p></div></div></div>'); return; }
  if (!v.enabled && !v.firm) { patch(el, `<div class="page"><div class="card"><div class="body"><p>Gründungen sind derzeit abgeschaltet.</p></div></div>${listHtml(v)}</div>`); return; }
  const f = v.firm;
  const html = f
    ? `<div class="page">${invitesHtml(v)}${headHtml(f)}<div class="grid2">${boardHtml(f, v)}${ipoHtml(f, v)}${dealHtml(f, v)}</div>${quartersHtml(f)}${holdersHtml(f)}${historyHtml(f)}${listHtml(v)}</div>`
    : `<div class="page">${invitesHtml(v)}${foundHtml(v)}${listHtml(v)}</div>`;
  // Eingaben im Gründungsformular nicht verlieren, wenn neu gezeichnet wird
  const keep = new Map();
  for (const i of el.querySelectorAll('#firmFoundForm input:not([type=radio]), #firmFoundForm select, #firmFoundForm textarea')) keep.set(i.id, i.value);
  patch(el, html);
  for (const [id, val] of keep) { const i = el.querySelector(`#${id}`); if (i && id !== 'ffSector') i.value = val; }
}

async function load() {
  if (!loggedIn()) { render(); return; }
  try { const r = await request('firmView'); S.firmView = r.firm; changed('firm'); } catch (e) { toast(e.message, 'err'); }
}

async function run(type, data, msg) {
  try {
    const r = await request(type, data);
    if (r.firm) { S.firmView = r.firm; changed('firm'); }
    if (msg) toast(typeof msg === 'function' ? msg(r) : msg, 'ok');
    request('portfolio').then((p) => { S.portfolio = p.portfolio; changed('portfolio'); }).catch(() => {});
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}

/** Quelle für das Logo eines Startups (noch nicht in der Marktliste) */
export function firmLogoSource(sym) {
  const x = S.firmView?.firms?.find((f) => f.symbol === sym);
  return x ? { name: x.name, sector: x.sector, mark: x.mark } : null;
}

export function initFirm() {
  document.addEventListener('change', (e) => {
    if (e.target.id === 'ffSector') { draft.sector = e.target.value; draft.mark = null; render(); }
    else if (e.target.name === 'firmMark') draft.mark = e.target.value;
  });
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'firmDecline') run('firmDecline', { id: a.dataset.id }, 'Einladung abgelehnt.');
    else if (a.dataset.act === 'firmDissolve') {
      if (await ask({ title: 'Firma auflösen?', text: 'Alle Inhaber erhalten den Buchwert ihrer Anteile abzüglich 5 % Abwicklungskosten. Kürzel und Logo werden frei.', ok: 'Auflösen', danger: true, typed: 'AUFLÖSEN' })) run('firmDissolve', { confirm: true }, 'Firma aufgelöst – die Auszahlung liegt im Depot.');
    }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id === 'firmFoundForm') {
      e.preventDefault();
      const mark = t.querySelector('input[name=firmMark]:checked')?.value ?? null;
      const name = $('#ffName').value.trim(), legal = $('#ffLegal').value;
      if (!(await ask({ title: `${name} ${legal} gründen?`, text: `${eur(Number($('#ffCap').value), 0)} gehen aus deinem Depot in die Firma. Bis zum Börsengang kommst du nur durch Auflösen (5 % Abwicklungskosten) wieder an das Geld.`, ok: 'Gründen' }))) return;
      const r = await run('firmFound', {
        name, legal, sector: $('#ffSector').value, hq: $('#ffHq').value, desc: $('#ffDesc').value.trim(), mark, capital: Number($('#ffCap').value),
        levers: { price: $('#ffPrice').value, invest: $('#ffInvest').value, focus: $('#ffFocus').value, debt: $('#ffDebt').value },
      }, (x) => `${x.firm?.firm?.name ?? 'Firma'} gegründet – willkommen im Handelsregister!`);
      if (r) draft = { sector: null, mark: null };
    } else if (t.id === 'firmBoardForm') {
      e.preventDefault();
      const d = { price: $('#fbPrice').value, invest: $('#fbInvest').value, focus: $('#fbFocus').value, debt: $('#fbDebt').value };
      if ($('#fbExpand')?.value) d.expand = $('#fbExpand').value;
      if ($('#fbPayout')) { d.payout = Number($('#fbPayout').value); d.guidance = $('#fbGuide').value; d.capital = $('#fbCapital').value; }
      run('firmDecide', d, 'Beschlossen – die Wirkung zeigt sich in den nächsten Quartalszahlen.');
    } else if (t.id === 'firmIpoForm') {
      e.preventDefault();
      const float = Number($('#fiFloat').value), payout = Number($('#fiPayout').value);
      if (await ask({ title: 'Börsengang beantragen?', text: `${int(float * 100)} % Streubesitz über neue Aktien; der Erlös fließt in die Firmenkasse. Danach gilt für euch eine Haltefrist und die Insiderregel.`, ok: 'Beantragen' })) run('firmIpo', { float, payout }, 'Börsengang angekündigt – die Zeichnung läuft.');
    } else if (t.id === 'firmDealForm') {
      e.preventDefault();
      const side = e.submitter?.dataset.side ?? 'sell';
      const qty = Number($('#fdQty').value);
      if (await ask({ title: side === 'sell' ? 'Anteile verkaufen?' : 'Anteile zukaufen?', text: `${int(qty)} Aktien – das Geschäft wird als Directors' Dealing mit deinem Namen veröffentlicht.`, ok: side === 'sell' ? 'Verkaufen' : 'Zukaufen' })) run('firmDeal', { side, qty }, 'Eigengeschäft ausgeführt und veröffentlicht.');
    } else if (t.id === 'firmInviteForm') {
      e.preventDefault();
      const name = $('#fiName').value.trim();
      if (name && await run('firmInvite', { name }, `Einladung an ${name} gesendet.`)) $('#fiName').value = '';
    } else if (t.classList.contains('firm-join')) {
      e.preventDefault();
      const amount = Number(t.querySelector('input').value);
      run('firmJoin', { id: t.dataset.id, amount }, 'Du bist jetzt Mitgründer.');
    }
  });
  sub('firm', () => { if (S.view === 'gruender') render(); });
  sub('profile', () => { if (S.view === 'gruender') load(); });
  sub('inbox', () => { if (S.inbox?.items?.[0]?.kind === 'firm' && !S.inbox.items[0].read) load(); });
  setInterval(() => { if (S.view === 'gruender' && document.visibilityState === 'visible') load(); }, 20_000);
}

export function showFirm() {
  render();
  load();
}
