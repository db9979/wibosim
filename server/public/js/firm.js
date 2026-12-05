// Meine Firma (Spielerfirmen): Gründungsassistent mit Logo aus dem Pool, Startup-Übersicht mit Quartalszahlen,
// Vorstandssitzung je Quartal, Börsengang-Antrag, Mitgründer, Eigengeschäfte (Directors' Dealings), Liste aller
// Spielerfirmen; Schritt B: Ad-hoc-Meldungen aus Bausteinen, Insiderinformationen und Hochrechnung, Hauptversammlung,
// Lobbyarbeit, Übernahmeangebote und Fusionen, Rückzug von der Börse, Analysten, Unternehmer-Rangliste und Ruhmeshalle.
// Die Regeln stehen auf dem Server (firm.js, firmgov.js, firmmodel.js); hier nur Darstellung und Formulare.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, eur, frac, patch, player } from './util.js';
import { logo, markSvg } from './logos.js';
import { tabsHtml, tilesHtml, tabHtml, curTab, initFirmCtl } from './firmctl.js';
import { inboundHtml, milesCardHtml, afterRender as depthAfter, initFirmDepth } from './firmdepth.js';   // Tiefe (Produkte, Meilensteine, Zukäufe)
import { foundLogoHtml, uploadFoundLogo, firmLogoCtlHtml } from './imgupload.js';   // eigenes Firmenlogo
import { overviewInfoHtml, initFirmInfo } from './firminfo.js';   // Termine, Coach, Zwischenstand, Gewinnbrücke, Pressemitteilungen

const STATUS = { startup: 'Startup', ipo: 'Zeichnung läuft', listed: 'an der Börse', closed: 'beendet' };
const ENDED = {
  aufgeloest: 'aufgelöst', insolvenz: 'insolvent', delisted: 'von der Börse genommen', admin: 'von der Spielleitung beendet',
  uebernahme: 'übernommen', fusion: 'in einer Fusion aufgegangen', rueckzug: 'von der Börse zurückgezogen', neustart: 'beim Neuaufsetzen aufgelöst',
};
const ADHOC_ST = { open: ['offen – die Zahlen entscheiden', ''], covered: ['von den Zahlen gedeckt', 'up'], uncovered: ['nicht gedeckt', 'down'], void: ['gegenstandslos', ''] };
const sgn = (x, d = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${num(Math.abs(x) * 100, d)} %` : '–');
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
      ${foundLogoHtml()}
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
let descOpen = false;   // Formular „Beschreibung ändern“ offen (übersteht das Neuzeichnen)
function headHtml(f) {
  const listed = f.status === 'listed';
  const li = f.listedInfo;
  const st = f.ended ? `beendet: ${ENDED[f.ended.reason] ?? f.ended.reason}` : STATUS[f.status];
  return `<div class="card firm-head"><div class="body">
    <div class="firm-title">${markTile(f.symbol, f.name, { mark: f.mark, sector: f.sector }, 56)}
      <div><h2 class="firm-name">${esc(f.name)} <span class="muted small">${esc(f.symbol)}</span></h2>
      <p class="muted small">${esc(f.sectorName)} · Sitz ${esc(f.hq)} · gegründet an Handelstag ${int(f.foundedDay)} · <span class="badge-s founder-badge">Gründer: ${esc(f.founder)}</span> <span class="badge-s${listed ? ' earn' : ''}">${esc(st)}</span></p>
      <p>${esc(f.desc)}${f.isFounder && f.status !== 'ipo' && f.status !== 'closed' && !f.ended ? ' <button type="button" class="btn ghost small" data-act="firmDescEdit">Beschreibung ändern</button>' : ''}</p>
      ${f.isFounder ? `<form id="firmDescForm" class="firm-form"${descOpen ? '' : ' hidden'}><div class="field"><label for="fdDesc">Kurzbeschreibung (20–240 Zeichen, ohne Kennzahlen wie Mitarbeiterzahl oder Umsatz – die setzt das Spiel)</label><textarea id="fdDesc" rows="2" maxlength="240">${esc(f.desc)}</textarea></div>
        <div class="row-actions"><button type="submit" class="btn buy small">Speichern</button><button type="button" class="btn ghost small" data-act="firmDescCancel">Abbrechen</button></div></form>` : ''}
      ${firmLogoCtlHtml(f)}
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
    ${why ? `<p class="note small">${esc(why)}</p>` : ''}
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

// ================================================================ Schritt B: Vorstand und Aufsicht nach dem Börsengang
/** Ad-hoc-Meldungen: nur Bausteine; dazu vertrauliche Insiderinformationen und die Hochrechnung des Quartals */
function adhocHtml(f, v) {
  if (f.status !== 'listed' || !f.gov) return '';
  const g = f.gov, c = v.catalog;
  const ins = g.inside.length ? `<div class="firm-box"><p class="small"><b>Vertraulich – Insiderinformation:</b></p><ul class="small firm-dd">${g.inside.map((i) => `<li>${esc(i.text)} (etwa ${sgn(i.x, 0)} auf das Quartalsergebnis). Vorschlag: „${esc(c.adhoc.find((a) => a.id === i.adhoc)?.label ?? i.adhoc)}“, ${esc(c.adhocSize.find((z) => z.id === i.size)?.label ?? i.size)}.</li>`).join('')}</ul><p class="muted small">Bis zur Veröffentlichung sind Eigengeschäfte gesperrt.</p></div>` : '';
  const proj = g.proj ? `<div class="firm-box"><p class="small"><b>Vertraulich – Hochrechnung:</b> Das Quartal steht fest, Ergebnis etwa ${sgn(g.proj.rel)} gegenüber der Erwartung ohne eure Prognose und Meldungen.${g.proj.duty ? ' <b>Pflicht zur Gewinnwarnung</b> vor den Zahlen – sonst meldet sich die Börsenaufsicht.' : ''}</p></div>` : '';
  const list = f.adhoc.length ? `<ul class="small firm-dec">${f.adhoc.map((a) => `<li><span class="muted">Tag ${int(a.day)}</span> ${esc(a.label)} (${esc(a.sizeLabel)}) – <span class="${ADHOC_ST[a.status]?.[1] ?? ''}">${esc(ADHOC_ST[a.status]?.[0] ?? a.status)}</span>${a.rel != null ? ` <span class="muted">(Zahlen ${sgn(a.rel)})</span>` : ''}</li>`).join('')}</ul>` : '';
  return `<div class="card"><h2 class="card-h">Ad-hoc-Meldung <span class="muted small">kursrelevante Nachricht</span></h2><div class="body">
    <p class="small">Meldungen bestehen nur aus festen Bausteinen. Sie verschieben die Erwartung der Analysten – so weit der Markt dem Vorstand vertraut. Die nächsten Quartalszahlen müssen sie decken; sonst sinkt die Glaubwürdigkeit, und die Börsenaufsicht verhängt auf passende Eigengeschäfte ein Bußgeld.</p>
    ${ins}${proj}
    ${f.isFounder ? `<form id="firmAdhocForm" class="firm-form"><div class="row2">
      <div class="field"><label for="faKind">Baustein</label><select id="faKind">${opts(c.adhoc, g.inside[0]?.adhoc ?? (g.proj?.duty ? 'warnung' : 'grossauftrag'))}</select></div>
      <div class="field"><label for="faSize">Auswirkung auf das Quartalsergebnis</label><select id="faSize">${opts(c.adhocSize, g.inside[0]?.size ?? 'leicht')}</select></div></div>
      <div class="row-actions"><button type="submit" class="btn"${g.adhocLeft ? '' : ' disabled'}>Veröffentlichen</button><span class="muted small">noch ${int(g.adhocLeft)} in diesem Quartal</span></div></form>` : '<p class="muted small">Meldungen veröffentlicht der Gründer (Vorstand).</p>'}
    ${list}
  </div></div>`;
}

/** Hauptversammlung: Anträge des Vorstands */
function agmHtml(f, v) {
  if (f.status !== 'listed' || !f.gov) return '';
  const g = f.gov, c = v.catalog, plan = g.agmPlan ?? {};
  const sel = (id, list, cur, fmtx) => `<select id="${id}"${f.isFounder && !g.agmOpen ? '' : ' disabled'}><option value="0">kein Antrag</option>${list.map((x) => `<option value="${x}"${x === cur ? ' selected' : ''}>${esc(fmtx(x))}</option>`).join('')}</select>`;
  const last = f.lastAgm ? `<p class="small">Letzte Hauptversammlung (Tag ${int(f.lastAgm.day)}): ${f.lastAgm.results.map((r) => `${esc(r.title)} <span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span> (${num(r.share, 1)} %)`).join(' · ')}</p>` : '';
  return `<div class="card"><h2 class="card-h">Hauptversammlung <span class="muted small">einmal je Saison</span></h2><div class="body">
    <p class="small">Die Gründergruppe stimmt mit ihren Anteilen, Mitspieler mit Aktien im Depot und die Fonds stimmen mit. Bei Vergütung und Entlastung stimmt der Gründer nicht mit. Unter 50 % kann der Vorstand verlieren – eine verweigerte Entlastung kostet Glaubwürdigkeit.</p>
    ${g.agmOpen ? `<p class="note">Die Hauptversammlung läuft: ${g.agmOpen.items.map((i) => esc(i.title)).join(', ')}. Abstimmen unter „Termine → Hauptversammlungen“.</p>` : ''}
    ${!g.agmEnabled ? '<p class="note">Hauptversammlungen sind derzeit abgeschaltet.</p>' : ''}
    <form id="firmAgmForm" class="firm-form">
      <div class="row2"><div class="field"><label for="fgDiv">Sonderdividende</label>${sel('fgDiv', c.agmDiv, plan.dividend, (x) => `${int(x * 100)} % des Kurses`)}</div>
        <div class="field"><label for="fgCap">Kapitalerhöhung</label>${sel('fgCap', c.agmCap, plan.capital, (x) => `${int(x * 100)} % neue Aktien`)}</div></div>
      <div class="row2"><div class="field"><label for="fgSplit">Aktiensplit</label>${sel('fgSplit', c.agmSplits, plan.split, (x) => `${x}:1`)}</div>
        <div class="field"><label for="fgPay">Vergütung des Vorstands (€, höchstens ${eur(g.payCap, 0)})</label><input id="fgPay" type="number" min="0" max="${int(g.payCap)}" step="50" value="${int(plan.pay ?? 0)}"${f.isFounder && !g.agmOpen ? '' : ' disabled'}></div></div>
      <p class="muted small">Die Vergütung kommt aus der Firmenkasse in dein Depot und wird veröffentlicht. Entlastung des Vorstands steht immer auf der Tagesordnung.</p>
      ${f.isFounder ? `<div class="row-actions"><button type="submit" class="btn ghost" data-convene="0"${g.agmOpen ? ' disabled' : ''}>Anträge speichern</button><button type="submit" class="btn" data-convene="1"${g.agmOpen || g.agmHeld || !g.agmEnabled ? ' disabled' : ''}>Jetzt einberufen</button>${g.agmHeld ? '<span class="muted small">In dieser Saison schon getagt</span>' : ''}</div>` : ''}
    </form>${last}
  </div></div>`;
}

/** Übernahmeangebot oder Fusion für die eigene Firma */
function offerHtml(f) {
  const o = f.gov?.offer;
  if (!o) return '';
  const what = o.kind === 'fusion' ? `Fusion: ${esc(o.bidder)} will die ${esc(f.name)} per Aktientausch übernehmen (${num(o.ratio, 3)} Aktien je Aktie, Aufschlag ${sgn(o.premium ?? 0, 0)}). Die Hauptversammlung entscheidet am Handelstag ${int(o.voteDay ?? 0)}; die Gründergruppe stimmt nach der Empfehlung des Vorstands.`
    : `Übernahmeangebot: ${esc(o.bidder)} bietet ${num(o.price)} € je Aktie (Aufschlag ${sgn(o.premium ?? 0, 0)}), Annahmefrist bis Handelstag ${int(o.endDay ?? 0)}. Ohne eure Anteile kommt das Angebot nur zustande, wenn ihr weniger als die Hälfte haltet. Wer nicht andient, wird bei Erfolg mit 97 % des Angebotspreises abgefunden.`;
  return `<div class="card firm-offer"><h2 class="card-h">${o.kind === 'fusion' ? 'Fusion angekündigt' : 'Übernahmeangebot'}</h2><div class="body">
    <p>${what}</p>
    ${o.rec ? `<p class="small">Empfehlung des Vorstands: <b>${o.rec === 'annehmen' ? 'annehmen' : 'ablehnen'}</b></p>` : ''}
    <div class="row-actions">
      ${f.isFounder && !o.rec ? '<button type="button" class="btn buy" data-act="firmRec" data-rec="annehmen">Annahme empfehlen</button><button type="button" class="btn sell" data-act="firmRec" data-rec="ablehnen">Ablehnung empfehlen</button>' : ''}
      ${o.kind !== 'fusion' ? `<button type="button" class="btn${o.tendered ? ' ghost' : ''}" data-act="firmTender" data-on="${o.tendered ? '0' : '1'}">${o.tendered ? 'Andienung zurückziehen' : 'Meine Anteile andienen'}</button>` : ''}
    </div>
    ${o.kind !== 'fusion' && o.p != null ? `<p class="muted small">Erfolgsaussicht nach heutigem Stand: ${int(Math.round((o.p ?? 0) * 100))} %.</p>` : ''}
  </div></div>`;
}

/** Lobbyarbeit (Gründer): Vorlagen, die die Branche betreffen */
function lobbyHtml(f) {
  if (!f.isFounder || !(f.status === 'startup' || f.status === 'listed')) return '';
  const bills = f.lobbyBills ?? [];
  const mine = f.lobby ?? [];
  return `<div class="card"><h2 class="card-h">Lobbyarbeit <span class="muted small">Lobbyregister des Parlaments</span></h2><div class="body">
    <p class="small">Werben für oder gegen ein Gesetz, das eure Branche betrifft: Kostet 0,4 % des Eigenkapitals aus der Firmenkasse und Ansehen, steht öffentlich im Lobbyregister und kann einen Skandal auslösen. Wirkung nur für eure Firma und gedeckelt – an der Abstimmung ändert sie nichts.</p>
    ${bills.length ? `<ul class="small firm-dec">${bills.map((b) => `<li><b>${esc(b.title)}</b> <span class="${b.eff > 0 ? 'up' : 'down'}">(${sgn(b.eff)} für die Branche)</span>${b.mine ? ` – eingetragen: ${b.mine > 0 ? 'dafür' : 'dagegen'}` : ` <button type="button" class="btn small ghost" data-act="firmLobby" data-id="${esc(b.id)}" data-dir="${b.eff > 0 ? 1 : -1}">${b.eff > 0 ? 'Dafür werben' : 'Ausnahme erwirken'}</button>`}</li>`).join('')}</ul>` : '<p class="muted small">Im Parlament liegt gerade keine Vorlage, die eure Branche betrifft.</p>'}
    ${mine.length ? `<p class="small">Bisherige Einträge: ${mine.map((l) => `${esc(l.title)} (${l.dir > 0 ? 'dafür' : 'dagegen'})`).join(' · ')}</p>` : ''}
    <p class="muted small">Ansehen: ${int(f.reputation ?? 60)} von 100${f.scandals ? ` · ${int(f.scandals)} Skandal${f.scandals === 1 ? '' : 'e'}` : ''}</p>
  </div></div>`;
}

/** Rückzug von der Börse (Gründer) */
function withdrawHtml(f) {
  const w = f.gov?.withdraw;
  if (!f.isFounder || f.status !== 'listed' || !w) return '';
  return `<div class="card"><h2 class="card-h">Rückzug von der Börse</h2><div class="body">
    <p class="small">Der Streubesitz wird mit ${num(w.px)} € je Aktie abgefunden (10 % über dem Kurs). Den Aufschlag (${eur(w.prem, 0)}) und 5 % Verfahrenskosten trägt die Gründergruppe; euch bleiben etwa ${eur(w.net, 0)} (alle Gründer zusammen). Nur im Handelsfenster und wenn keine Ad-hoc-Meldung offen ist.</p>
    ${w.why ? `<p class="note">${esc(w.why)}</p>` : ''}
    <div class="row-actions"><button type="button" class="btn sell" data-act="firmWithdraw"${w.why ? ' disabled' : ''}>Rückzug beantragen</button></div>
  </div></div>`;
}

/** Öffentliche Angaben: Analysten, Rang, Hinweise der Aufsicht */
function publicGovHtml(f) {
  if (f.status !== 'listed') return '';
  const cov = f.coverage;
  const ana = cov?.list?.length ? `<table><thead><tr><th>Haus</th><th>Urteil</th><th class="num">Kursziel</th><th class="num">Potenzial</th></tr></thead><tbody>${cov.list.map((a) => `<tr><td>${a.kind === 'rivale' ? player(a.by) : esc(a.by)}</td><td class="${a.rating === 'Kaufen' ? 'up' : a.rating === 'Verkaufen' ? 'down' : ''}">${esc(a.rating)}</td><td class="num">${num(a.target)} €</td><td class="num">${sgn(a.up, 0)}</td></tr>`).join('')}</tbody></table>` : '';
  const why = cov?.list?.length ? (cov.why?.length ? `<p class="muted small">Begründung der Analysten: ${esc(cov.why.join(', '))}</p>` : '') : '<p class="muted small">Die Analysten melden sich nach den nächsten Quartalszahlen.</p>';
  const notes = f.notices?.length ? `<h3 class="small">Hinweise der Börsenaufsicht</h3><ul class="small firm-dec">${f.notices.map((n) => `<li><span class="muted">Tag ${int(n.day)}</span> <span class="down">${esc(n.text)}</span>${n.fine ? ` (Bußgeld ${eur(n.fine, 0)})` : ''}</li>`).join('')}</ul>` : '';
  return `<div class="card"><h2 class="card-h">Analysten &amp; Ansehen</h2>${ana ? `<div class="body flush scroll-x">${ana}</div>` : ''}<div class="body">${why}
    <div class="kpis"><div><small>Unternehmer-Rangliste</small><b>${f.rank ? `Platz ${int(f.rank.rank)} von ${int(f.rank.of)}` : '–'}</b><small>${f.rank ? `${int(f.rank.score)} Punkte` : ''}</small></div>
      <div><small>Wertsteigerung seit Börsengang</small><b>${sgn(f.tsr ?? 0)}</b><small>mit Dividenden</small></div>
      <div><small>Ansehen</small><b>${int(f.reputation ?? 60)}</b><small>von 100</small></div>
      <div><small>Glaubwürdigkeit</small><b>${esc(f.credibility?.text?.split(' – ')[0] ?? '–')}</b></div></div>
    ${notes}</div></div>`;
}

/** Unternehmer der Saison: Rangliste der notierten Spielerfirmen und Ruhmeshalle */
function rankingHtml() {
  const r = S.firmRanking;
  if (!r || (!r.rows.length && !r.fame.length)) return '';
  const rows = r.rows.slice(0, 10);
  return `<div class="card"><h2 class="card-h">Unternehmer der Saison <span class="muted small">nach Punkten</span></h2>
    ${rows.length ? `<div class="body flush scroll-x"><table><thead><tr><th class="num">#</th><th>Firma</th><th>Gründer</th><th class="num">Wert</th><th class="num">Dividenden</th><th>Rating</th><th class="num">Punkte</th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td class="num">${int(x.rank)}</td><td><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 20, name: x.name })}<b>${esc(x.name)}</b></button></td><td>${player(x.founder)}${x.rival ? ' <span class="badge-s">Rivale</span>' : ''}</td><td class="num">${sgn(x.tsr, 0)}</td><td class="num">${int(x.dividends)}</td><td>${esc(x.rating ?? '–')}</td><td class="num"><b>${int(x.score)}</b></td></tr>`).join('')}
    </tbody></table></div><div class="body"><p class="muted small">Punkte aus Wertsteigerung je Aktie seit dem Börsengang (mit Dividenden), Zahl der Ausschüttungen, Rating und Meilensteinen (höchstens 25). Zum Saisonende kommen die drei Besten in die Ruhmeshalle.</p></div>` : '<div class="body"><p class="muted small">Noch keine Spielerfirma an der Börse.</p></div>'}
    ${r.fame.length ? `<div class="body"><h3 class="small">Ruhmeshalle</h3><ul class="small firm-dec">${r.fame.map((e) => `<li><b>Saison ${int(e.season)}:</b> ${e.top.map((t) => `${int(t.rank)}. ${esc(t.founder)} (${esc(t.name)}, ${int(t.score)} Punkte)`).join(' · ')}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}

// ================================================================ Darstellung
/** Ein Formularfeld der Seite ist gerade in Bearbeitung (offene Auswahlliste, Cursor im Feld)? */
const editing = (el) => { const a = document.activeElement; return !!a && el.contains(a) && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'submit' && a.type !== 'button'; };

function render() {
  const el = $('#v-gruender');
  if (!el) return;
  // nicht mitten in eine Eingabe hinein neu zeichnen (schließt sonst offene Auswahllisten) – nach dem Verlassen nachholen
  if (el._html && editing(el)) { el._later = true; return; }
  el._later = false;
  if (!loggedIn()) { patch(el, '<div class="page"><div class="card"><div class="body"><p>Bitte anmelden, um eine Firma zu gründen.</p></div></div></div>'); return; }
  const v = S.firmView;
  if (!v) { patch(el, '<div class="page"><div class="card"><div class="body"><p class="muted">Lade …</p></div></div></div>'); return; }
  if (!v.enabled && !v.firm) { patch(el, `<div class="page"><div class="card"><div class="body"><p>Gründungen sind derzeit abgeschaltet.</p></div></div>${listHtml(v)}</div>`); return; }
  const f = v.firm;
  const html = f
    ? curTab() !== 'uebersicht' && (f.ctl || f.fin)
      ? `<div class="page">${invitesHtml(v)}${headHtml(f)}${tabsHtml(f)}${tabHtml(f, v)}</div>`
      : `<div class="page">${invitesHtml(v)}${headHtml(f)}${tabsHtml(f)}${tilesHtml(f)}${overviewInfoHtml(f)}${inboundHtml(f)}${offerHtml(f)}<div class="grid2">${boardHtml(f, v)}${ipoHtml(f, v)}${dealHtml(f, v)}${adhocHtml(f, v)}${agmHtml(f, v)}${lobbyHtml(f)}${milesCardHtml(f)}</div>${publicGovHtml(f)}${quartersHtml(f)}${holdersHtml(f)}${historyHtml(f)}${withdrawHtml(f)}${rankingHtml()}${listHtml(v)}</div>`
    : `<div class="page">${invitesHtml(v)}${foundHtml(v)}${rankingHtml()}${listHtml(v)}</div>`;
  // Eingaben nicht verlieren, wenn neu gezeichnet wird: das ganze Gründungsformular und jedes Feld, das der Spieler geändert hat
  const keep = new Map();
  for (const i of el.querySelectorAll('#firmFoundForm input:not([type=radio]), #firmFoundForm select, #firmFoundForm textarea')) keep.set(i.id, i.value);
  for (const id of el._dirty ?? []) { const i = el.querySelector(`#${CSS.escape(id)}`); if (i) keep.set(id, i.value); }
  patch(el, html);
  if (f) depthAfter(f);
  for (const [id, val] of keep) { const i = el.querySelector(`#${CSS.escape(id)}`); if (i && id !== 'ffSector' && !i.disabled) i.value = val; }
}

/** geänderte Felder merken; beim Absenden eines Formulars gilt wieder der Stand vom Server */
function trackEdits(el) {
  if (!el || el._track) return;
  el._track = true;
  el._dirty = new Set();
  const mark = (e) => { const t = e.target; if (t?.id && /^(SELECT|INPUT|TEXTAREA)$/.test(t.tagName) && t.type !== 'radio') el._dirty.add(t.id); };
  el.addEventListener('input', mark);
  el.addEventListener('change', mark);
  el.addEventListener('submit', (e) => { for (const c of e.target.elements ?? []) if (c.id) el._dirty.delete(c.id); }, true);
  el.addEventListener('focusout', () => setTimeout(() => { if (el._later && !editing(el)) render(); }, 250));
}

async function load() {
  if (!loggedIn()) { render(); return; }
  try {
    const [r, k] = await Promise.all([request('firmView'), request('firmRanking').catch(() => null)]);
    S.firmView = r.firm;
    if (k?.firmRanking) S.firmRanking = k.firmRanking;
    changed('firm');
  } catch (e) { toast(e.message, 'err'); }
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
    if (a.dataset.act === 'firmDescEdit' || a.dataset.act === 'firmDescCancel') {
      descOpen = a.dataset.act === 'firmDescEdit';
      const fm = $('#firmDescForm');
      if (fm) { fm.hidden = !descOpen; if (descOpen) $('#fdDesc')?.focus(); }
    } else if (a.dataset.act === 'firmDecline') run('firmDecline', { id: a.dataset.id }, 'Einladung abgelehnt.');
    else if (a.dataset.act === 'firmRec') {
      const rec = a.dataset.rec;
      if (await ask({ title: rec === 'annehmen' ? 'Annahme empfehlen?' : 'Ablehnung empfehlen?', text: 'Die Empfehlung des Vorstands wird veröffentlicht und lässt sich nicht mehr ändern.', ok: 'Empfehlen' })) run('firmOffer', { rec }, 'Empfehlung veröffentlicht.');
    } else if (a.dataset.act === 'firmTender') {
      const on = a.dataset.on === '1';
      run('firmOffer', { tender: on }, on ? 'Anteile angedient – bei Erfolg erhältst du den Angebotspreis.' : 'Andienung zurückgezogen.');
    } else if (a.dataset.act === 'firmLobby') {
      const dir = Number(a.dataset.dir);
      if (await ask({ title: 'Lobbyarbeit eintragen?', text: 'Kostet 0,4 % des Eigenkapitals aus der Firmenkasse und Ansehen, steht öffentlich im Lobbyregister und kann einen Skandal auslösen.', ok: 'Eintragen' })) run('firmLobby', { id: a.dataset.id, dir }, 'Im Lobbyregister eingetragen.');
    } else if (a.dataset.act === 'firmWithdraw') {
      const w = S.firmView?.firm?.gov?.withdraw;
      if (w && await ask({ title: 'Rückzug von der Börse?', text: `Der Streubesitz wird mit ${num(w.px)} € je Aktie abgefunden; der Gründergruppe bleiben etwa ${eur(w.net, 0)}. Die Firma endet damit.`, ok: 'Rückzug beantragen', danger: true, typed: 'RÜCKZUG' })) run('firmWithdraw', { confirm: true }, 'Rückzug vollzogen – die Auszahlung liegt im Depot.');
    } else if (a.dataset.act === 'firmDissolve') {
      if (await ask({ title: 'Firma auflösen?', text: 'Alle Inhaber erhalten den Buchwert ihrer Anteile abzüglich 5 % Abwicklungskosten. Kürzel und Logo werden frei.', ok: 'Auflösen', danger: true, typed: 'AUFLÖSEN' })) run('firmDissolve', { confirm: true }, 'Firma aufgelöst – die Auszahlung liegt im Depot.');
    }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id === 'firmFoundForm') {
      e.preventDefault();
      const mark = t.querySelector('input[name=firmMark]:checked')?.value ?? null;
      const name = $('#ffName').value.trim(), legal = $('#ffLegal').value;
      // alle Angaben vor der Rückfrage lesen – ein Neuzeichnen im Hintergrund darf nichts zurücksetzen
      const data = {
        name, legal, sector: $('#ffSector').value, hq: $('#ffHq').value, desc: $('#ffDesc').value.trim(), mark, capital: Number($('#ffCap').value),
        levers: { price: $('#ffPrice').value, invest: $('#ffInvest').value, focus: $('#ffFocus').value, debt: $('#ffDebt').value },
      };
      if (!(await ask({ title: `${name} ${legal} gründen?`, text: `${eur(data.capital, 0)} gehen aus deinem Depot in die Firma. Bis zum Börsengang kommst du nur durch Auflösen (5 % Abwicklungskosten) wieder an das Geld.`, ok: 'Gründen' }))) return;
      const r = await run('firmFound', data, (x) => `${x.firm?.firm?.name ?? 'Firma'} gegründet – willkommen im Handelsregister!`);
      if (r) { draft = { sector: null, mark: null }; uploadFoundLogo(); }
    } else if (t.id === 'firmDescForm') {
      e.preventDefault();
      if (await run('firmDesc', { desc: $('#fdDesc').value.trim() }, 'Beschreibung geändert.')) { descOpen = false; render(); }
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
    } else if (t.id === 'firmAdhocForm') {
      e.preventDefault();
      const kind = $('#faKind').value, size = $('#faSize').value;
      const lbl = S.firmView?.catalog?.adhoc?.find((x) => x.id === kind)?.label ?? kind;
      if (await ask({ title: `Ad-hoc-Meldung „${lbl}“ veröffentlichen?`, text: 'Die Meldung ist sofort öffentlich. Decken die nächsten Quartalszahlen sie nicht, sinkt die Glaubwürdigkeit und die Börsenaufsicht meldet sich.', ok: 'Veröffentlichen' })) run('firmAdhoc', { kind, size }, 'Ad-hoc-Meldung veröffentlicht.');
    } else if (t.id === 'firmAgmForm') {
      e.preventDefault();
      const convene = e.submitter?.dataset.convene === '1';
      const d = { dividend: Number($('#fgDiv').value), capital: Number($('#fgCap').value), split: Number($('#fgSplit').value), pay: Number($('#fgPay').value) || 0, convene };
      if (!convene || await ask({ title: 'Hauptversammlung einberufen?', text: 'Die Tagesordnung wird veröffentlicht; abgestimmt wird zum Ende des nächsten Abendhandels.', ok: 'Einberufen' })) run('firmAgm', d, convene ? 'Hauptversammlung einberufen.' : 'Anträge gespeichert – sie gelten für die nächste Hauptversammlung.');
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
  initFirmCtl({ run, render, reloadCompany: () => import('./trade.js').then((m) => m.loadCompany()).catch(() => {}) });
  initFirmDepth({ run });
  initFirmInfo({ run, render, reloadCompany: () => import('./trade.js').then((m) => m.loadCompany()).catch(() => {}) });
  sub('firm', () => { if (S.view === 'gruender') render(); });
  sub('profile', () => { if (S.view === 'gruender') load(); });
  sub('inbox', () => { if (['firm', 'firmdue'].includes(S.inbox?.items?.[0]?.kind) && !S.inbox.items[0].read) load(); });
  setInterval(() => { if (S.view === 'gruender' && document.visibilityState === 'visible') load(); }, 20_000);
}

export function showFirm() {
  trackEdits($('#v-gruender'));
  render();
  load();
}
