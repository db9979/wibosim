// Meine Firma (Spielerfirmen): Gründung in drei Schritten (Logo aus dem Pool, Entwurf bleibt in der Sitzung erhalten),
// danach „Cockpit + Bereiche“ (Paket 2: sechs Bereiche): ein kompakter Firmenkopf mit Bereichsleiste (klebt oben), das
// Cockpit (Kennzahlen, „Jetzt entscheiden“, Quartalsleiste, erste Schritte, Zuletzt passiert, Termine, Kacheln) und die
// Bereiche Vorstand & Aufsicht, Geschäft, Personal, Finanzen sowie Wachstum & Berichte mit Unterreitern (firmareas.js).
// Bereich und Unterbereich stehen in der Adresse (#gruender/<bereich>[/<unter>]); alte Adressen leiten weiter.
// Die Regeln stehen auf dem Server (firm.js, firmgov.js, firmmodel.js, firminfo.js); hier nur Darstellung und Formulare.
//
// Technik: Neuzeichnen per Abgleich (patch … {morph}) mit festen Karten-ids – keine Sprünge, keine verlorenen Eingaben.
// Laden: schlanke Ansicht ({lite, rev}: unverändert → nur {same}), Kataloge einmal je Sitzung (firmCatalog), Anstoß per
// Server-Nachricht „firmRev“ bzw. neuer Firmenmeldung im Posteingang; nur eine Anfrage gleichzeitig.
import { fitTabs } from './tabscroll.js';   // aktiver Reiter immer sichtbar
import { S, sub, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, epsNum, patch, player, store, date, plural } from './util.js';
import { logo, markSvg, noteMark } from './logos.js';
import { icon } from './icons.js';
import { art, emptyArt } from './art.js';
import { dayLbl } from './days.js';
import { mio, sMio, dep, pct, sPct, pct1, n as nm, opts, card, help, fold, cashRowsHtml, setLevelE, levelE, LBL, softNote } from './firmfmt.js';
import { tabsHtml, tilesHtml, tabHtml, finCtlHtml, supervisoryHtml, secHtml, kapitalCardHtml, plusTabHtml, growthTabHtml, curTab, curSub, setTab, tabPath, fitTab, takeAnchor, initFirmCtl } from './firmctl.js';
import { inboundHtml, milesCardHtml, afterRender as depthAfter, initFirmDepth } from './firmdepth.js';   // Tiefe (Produkte, Meilensteine, Zukäufe)
import { initFirmRoles } from './firmroles.js';   // Lieferkette Stufe 4
import { foundLogoHtml, uploadFoundLogo, firmLogoCtlHtml } from './imgupload.js';   // eigenes Firmenlogo
import { reportsHtml, cashQuarterHtml, calendarHtml, coachHtml, monthlyHtml, initFirmInfo } from './firminfo.js';
import { loopHtml, budgetHtml, stepsHtml, gradeHtml, leverPreview } from './firmloop.js';   // Spielschleife, Budget, erste Schritte, Note
import { initFirmPub, credBarHtml } from './firmpub.js';   // öffentliche Ansicht (Dialog für Startups)
import { hqFigHtml } from './karte.js';   // Firmensitz als Bild mit Lageplan und Standorten
import { callCardHtml, actCardHtml, initFirmP1 } from './firmpaket1.js';   // Paket 1: Telefonkonferenz, Aktionärsanträge
import { initFirmPlus } from './firmplus.js';   // [Paket Strategie]
import { initFirmPersonal } from './firmpersonal.js';   // Paket 5: Personalplan, Geschäftsordnung
import { initFirmGrowth } from './firmgrowth.js';   // Wachstum über Saisons
import { legacyAreaHtml, legacyBadge, playerLegacyHtml, initFirmLegacy } from './firmlegacy.js';   // [Vermächtnis] Chronik, Tradition, Nachfolge
import { initFirmNet } from './firmnet.js';   // Mentoring, Wirtschaftsrat
import { riskBanners } from './firmrisk.js';   // Vorstandsanlass und Bankgespräch oben in der Übersicht
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { dailyHtml, dailyLineHtml } from './firmdaily.js';   // Tageszahlen (Finanzen → Ergebnis, Zeile im Cockpit)
import { liqHtml, guvHtml, driversHtml, bilanzHtml, kapitalflussHtml } from './firmbilanz.js';
import { texteHtml } from './firmtexte.js';   // Paket 4: Texte des Vorstands je Bereich (ohne Spielwirkung)
import { sceneHtml, areaSceneHtml, initFirmScene } from './firmscene.js';   // Paket 3: Firmenszenen (Fotos vom Bildmodell, ohne Spielwirkung)   // Hauptbuch: Liquidität, GuV, Euro-Treiber, Bilanz, Kapitalfluss (Bereich Finanzen)

const STATUS = { startup: 'nicht notiert', ipo: 'Zeichnung läuft', listed: 'an der Börse', closed: 'beendet' };
const ENDED = {
  aufgeloest: 'aufgelöst', insolvenz: 'insolvent', delisted: 'von der Börse genommen', admin: 'von der Spielleitung beendet',
  uebernahme: 'übernommen', fusion: 'in einer Fusion aufgegangen', rueckzug: 'von der Börse zurückgezogen', neustart: 'beim Neuaufsetzen aufgelöst',
};
const ADHOC_ST = { open: ['offen – die Zahlen entscheiden', ''], covered: ['von den Zahlen gedeckt', 'up'], uncovered: ['nicht gedeckt', 'down'], void: ['gegenstandslos', ''] };
/** Größe einer Ad-hoc-Meldung (Abweichung des Quartalsergebnisses, firmmodel.ADHOC_SIZE) */
const ADHOC_K = { leicht: 0.05, deutlich: 0.1, stark: 0.2 };
/** eigener Anteil an der Firma (0…1) oder null */
const myPct = (f) => (f.shares > 0 && f.mine ? (f.mine.shares ?? 0) / f.shares : null);
const inDays = (d) => (d == null ? '' : d < 0 ? 'überfällig' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} T.`);

/** Logo-Kachel (SVG) einer Firma aus dem Pool – auch bevor sie an der Börse ist */
const markTile = (sym, name, o, size = 40) => `<svg class="tlogo firm-logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${markSvg(sym, name, o)}</svg>`;

// ================================================================ Entwürfe (sessionStorage)
// Formulare mit data-draft behalten ihre Eingaben in der Sitzung (Gründung, Hauptversammlung, Pressemitteilung …).
const DRAFT = 'wibo.firmDraft.';
const draftGet = (id) => { try { return JSON.parse(sessionStorage.getItem(DRAFT + id) ?? 'null'); } catch { return null; } };
const draftSet = (id, v) => { try { sessionStorage.setItem(DRAFT + id, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } };
const draftDrop = (id) => { try { sessionStorage.removeItem(DRAFT + id); } catch { /* egal */ } };
function draftSave(form) {
  if (!form?.id || !form.hasAttribute('data-draft')) return;
  const o = {};
  for (const x of form.elements) {
    if (!x.name && !x.id) continue;
    if (x.type === 'radio') { if (x.checked) o[`r:${x.name}`] = x.value; } else if (x.type !== 'submit' && x.type !== 'button' && x.type !== 'file' && x.id) o[x.id] = x.value;
  }
  draftSet(form.id, o);
}
function draftRestore(root) {
  for (const form of root.querySelectorAll('form[data-draft]')) {
    const o = draftGet(form.id);
    if (!o) continue;
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('r:')) { const r = [...form.querySelectorAll(`input[type=radio][name="${CSS.escape(k.slice(2))}"]`)].find((x) => x.value === v); if (r && !r.disabled) r.checked = true; continue; }
      const x = form.querySelector(`#${CSS.escape(k)}`);
      if (x && !x.disabled && document.activeElement !== x && x.value !== v && (x.tagName !== 'SELECT' || [...x.options].some((op) => op.value === v))) x.value = v;
    }
  }
}

// ================================================================ ohne Firma: Einladungen und Gründung in drei Schritten
function invitesHtml(v) {
  if (!v.invites?.length) return '';
  return v.invites.map((i) => `<section class="card invite" id="firmInvite-${esc(i.id)}" role="alert"><div class="body">
    <p><b>${esc(i.founder)}</b> lädt dich ein, Mitgründer der <b>${esc(i.name)}</b> (${esc(i.sectorName ?? i.sector)}) zu werden.</p>
    <form class="inline-form firm-join" data-id="${esc(i.id)}"><label for="fj-${esc(i.id)}">Einlage in Depot-€</label>
      <input id="fj-${esc(i.id)}" type="number" min="${v.rules.minJoin}" step="500" value="${v.rules.minJoin}" required>
      <button type="submit" class="btn buy">Einsteigen</button><button type="button" class="btn ghost" data-act="firmDecline" data-id="${esc(i.id)}">Ablehnen</button></form>
    <p class="muted small">Mindestens ${dep(v.rules.minJoin)}, höchstens ${dep(Math.min(v.maxCapital, i.founderPaid ?? Infinity))} (frei verfügbar, höchstens ${int(v.rules.maxCapitalPct)} % deines Depotwerts, nicht mehr als die Gründereinlage). Du steigst zum Anteilswert je Aktie ein; in der Firma zählt jeder Depot-€ ${int(v.rules.scale)}-fach.</p>
  </div></section>`).join('');
}

let fstep = 1;   // Schritt der Gründung (1 Steckbrief, 2 Sitz und Strategie, 3 Einlage)
let draft = { sector: null, mark: null };
function foundHtml(v) {
  const r = v.rules, c = v.catalog;
  const why = v.canFound ?? [];
  const sectors = v.sectors ?? [];
  const d0 = draftGet('firmFoundForm') ?? {};
  if (!draft.sector && d0.ffSector) draft.sector = d0.ffSector;
  if (!draft.mark && d0['r:firmMark']) draft.mark = d0['r:firmMark'];
  const sec = sectors.find((s) => s.id === draft.sector) ?? sectors[0];
  if (sec && draft.sector !== sec.id) { draft.sector = sec.id; draft.mark = null; }
  const marks = sec?.freeMarks ?? [];
  if (draft.mark && !marks.includes(draft.mark)) draft.mark = null;
  const cur = draft.mark ?? marks[0] ?? null;
  // Logos hängen an der Branche: Schlüssel je Branche, damit beim Wechsel neue Kacheln entstehen
  const markPick = marks.length
    ? `<div class="firm-marks" role="radiogroup" aria-label="Logo aus dem Pool" data-sector="${esc(sec.id)}">${marks.slice(0, 12).map((k, i) => `<label class="firm-mark" data-k="mk-${esc(sec.id)}-${esc(k)}"><input type="radio" name="firmMark" value="${esc(k)}"${cur === k ? ' checked' : ''}><span class="sr">Logo ${i + 1}</span>${markTile(`NEU${i}`, '', { mark: k, sector: sec.id }, 44)}</label>`).join('')}</div>`
    : '<p class="muted small">Für diese Branche ist gerade kein Pool-Logo frei – deine Firma bekommt ein Monogramm.</p>';
  const regions = v.ctlCatalog?.regions ?? [];
  const step = (k, title, body) => `<fieldset class="firm-step" data-step="${k}"${fstep === k ? '' : ' hidden'}><legend class="firm-step-h"><span class="firm-step-n">${k}</span> ${title}</legend>${body}</fieldset>`;
  const nav = `<ol class="firm-steps" aria-label="Schritte der Gründung">${['Steckbrief', 'Sitz und Strategie', 'Einlage'].map((t, i) => `<li class="${fstep === i + 1 ? 'now' : fstep > i + 1 ? 'done' : ''}"${fstep === i + 1 ? ' aria-current="step"' : ''}><button type="button" class="linkish" data-act="firmStep" data-step="${i + 1}">${i + 1}. ${t}</button></li>`).join('')}</ol>`;
  return `<section class="card firm-found" id="firmFoundCard"><h2 class="card-h">Firma gründen ${art('rocket', { cls: 'firm-found-art', label: '' })}</h2><div class="body">
    <p>Gründe deine eigene Aktiengesellschaft in Wiborien und führe sie Quartal für Quartal – nach ${r.ipoMinQuarters === 1 ? 'einem Quartal' : `${int(r.ipoMinQuarters)} Quartalen`} mit Zahlen kann sie an die Börse.</p>
    ${help(`Gründen heißt hier: Mit deiner Einlage übernimmst du einen bestehenden Mittelständler in Wiborien – Belegschaft, Anlagen, Kundschaft und Lieferanten – und führst ihn unter neuem Namen weiter. Bezahlt wird der Wert des laufenden Geschäfts: Sachanlagen in der Größe, die in der Branche üblich ist, eine Kasse für die Kosten einiger Wochen und als Rest der Geschäfts- oder Firmenwert (Kundenstamm, Wissen, Ruf). Der Firmenwert steht in der Bilanz und wird nicht planmäßig abgeschrieben. Darum ist die Firma vom ersten Tag an im Geschäft: im ersten Jahr, aber nicht bei null. Deine Einlage zählt im Verhältnis 1 : ${int(r.scale)}: Aus 25.000 Depot-€ werden ${mio(25_000 * r.scale)} Firmenkapital (ergänzt durch Förderkredite und stille Beteiligungen der Wiborischen Gründerbank). Alle Firmenbeträge stehen in diesem Maßstab; dein Beteiligungswert folgt der Firma zurück in Depot-€. ${v.early ? 'Von der Spielleitung vorzeitig freigegeben.' : v.firmFree ? 'Gründen ist für dich freigeschaltet.' : `Gründen ab Stufe ${int(r.minLevel)} (du: Stufe ${int(v.level)}).`} Eine Firma je Spieler; diese Saison ${int(r.seasonUsed)} von ${int(r.maxPerSeason)} Gründungen, ${int(r.active)} von ${int(r.maxActive)} Firmen aktiv. Nach dem Börsengang gilt eine Haltefrist von ${int(r.lockDays)} Handelstagen, danach Eigengeschäfte nur im Handelsfenster nach den Quartalszahlen.`, 'Wie funktioniert das?')}
    ${why.length ? `<div class="note warn fm-why" role="status"><b>Noch nicht möglich:</b> ${why.map(esc).join(' · ')}</div>` : ''}
    ${why.length ? `<details class="tm-fold fm-found-fold" id="firmFoundFold"><summary>Gründung schon planen <small class="muted">Formular ansehen, Entwurf bleibt erhalten</small></summary><div class="tm-fold-b">` : ''}
    ${nav}
    <form id="firmFoundForm" class="firm-form" data-draft novalidate${why.length ? ' aria-disabled="true"' : ''}>
      ${step(1, 'Steckbrief', `<div class="row2"><div class="field"><label for="ffName">Name (ohne Rechtsform)</label><input id="ffName" required minlength="3" maxlength="28" autocomplete="off" placeholder="z. B. Nordlicht Werke"><small class="field-err" id="ffNameErr" role="alert"></small></div>
        <div class="field"><label for="ffLegal">Rechtsform</label><select id="ffLegal">${(v.legalForms ?? ['AG', 'SE']).map((x) => `<option>${esc(x)}</option>`).join('')}</select></div></div>
        <div class="field"><label for="ffSector">Branche</label><select id="ffSector">${sectors.map((s) => `<option value="${esc(s.id)}"${s.id === sec?.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <fieldset class="field"><legend>Logo aus dem Pool</legend>${markPick}</fieldset>
        ${foundLogoHtml()}
        <div class="row-actions"><button type="button" class="btn" data-act="firmStep" data-step="2">Weiter</button></div>`)}
      ${step(2, 'Sitz und Strategie', `<div class="row2"><div class="field"><label for="ffHq">Sitz in Wiborien</label><select id="ffHq">${(v.hqs ?? []).map((x) => `<option>${esc(x)}</option>`).join('')}</select></div>
        ${regions.length ? `<div class="field"><label for="ffRegion">Hauptstandort (Region)</label><select id="ffRegion">${regions.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select></div>` : ''}</div>
        <div class="field"><label for="ffDesc">Kurzbeschreibung (20–240 Zeichen)</label><textarea id="ffDesc" required minlength="20" maxlength="240" rows="2" placeholder="Was macht deine Firma? Keine echten Marken, Orte oder Links."></textarea><small class="field-err" id="ffDescErr" role="alert"></small></div>
        <div class="row2"><div class="field"><label for="ffPrice">Preisstrategie</label><select id="ffPrice">${opts(c?.price, 'premium')}</select></div>
          <div class="field"><label for="ffInvest">Investitionen</label><select id="ffInvest">${opts(c?.invest, 'normal')}</select></div></div>
        <div class="row2"><div class="field"><label for="ffFocus">Ausrichtung</label><select id="ffFocus">${opts(c?.focus, 'ausgewogen')}</select></div>
          <div class="field"><label for="ffDebt">Verschuldung</label><select id="ffDebt">${opts(c?.debt, 'niedrig')}</select></div></div>
        <div id="ffLever">${leverPreview({ price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' }, c)}</div>
        <div class="row-actions"><button type="button" class="btn ghost" data-act="firmStep" data-step="1">Zurück</button><button type="button" class="btn" data-act="firmStep" data-step="3">Weiter</button></div>`)}
      ${step(3, 'Einlage', `<div class="field"><label for="ffCap">Einlage in Depot-€</label><input id="ffCap" type="number" min="${r.minCapital}" max="${Math.max(r.minCapital, v.maxCapital)}" step="1000" value="${r.minCapital}" required><small class="muted" id="ffCapHint">${dep(r.minCapital)} = ${mio(r.minCapital * r.scale)} Firmenkapital (Maßstab 1 : ${int(r.scale)})</small><small class="field-err" id="ffCapErr" role="alert"></small></div>
        <p class="muted small">Möglich: ${dep(r.minCapital)} bis ${dep(Math.max(r.minCapital, v.maxCapital))} aus dem Depot. Bis zum Börsengang kommst du nur durch Auflösen (5 % Abwicklungskosten) wieder an das Geld.</p>
        <div class="firm-preview" id="ffPreview" aria-live="polite"></div>
        <div class="row-actions"><button type="button" class="btn ghost" data-act="firmStep" data-step="2">Zurück</button><button type="submit" class="btn"${why.length ? ' disabled' : ''}>Firma gründen</button></div>
        <p class="muted small">Die Firmengeschichte schreibt der Wirtschaftsredakteur mit dem Sprachmodell im Hintergrund – bis dahin steht eine Vorlage mit deiner Kurzbeschreibung im Porträt. ${(r.startProducts ?? 0) >= 2 ? `Die Firma startet mit ${r.startProducts >= 3 ? `zwei bis drei Produkten (drei ab ${dep(r.startCap3)} Einlage, Pharma zwei)` : 'zwei Produkten'} aus dem Stammgeschäft am Markt – in verschiedenen Phasen und Preisklassen, ihr Lebenszyklus ist im Gewinnniveau eingeplant. Weitere Produkte entstehen aus euren Projekten, das erste läuft mit Startbonus schneller.` : 'Produkte entstehen erst aus euren Projekten.'}</p>`)}
    </form>${why.length ? '</div></details>' : ''}</div></section>`;
}
/** Vorschau der Gründung (Schritt 3), ohne Neuzeichnen der Seite */
function previewFound() {
  const box = $('#ffPreview');
  const v = withCat(S.firmView);
  if (!box || !v) return;
  const name = $('#ffName')?.value.trim() || 'Deine Firma', legal = $('#ffLegal')?.value ?? 'AG';
  const cap = Number($('#ffCap')?.value) || 0;
  const sec = (v.sectors ?? []).find((s) => s.id === $('#ffSector')?.value);
  const mark = document.querySelector('#firmFoundForm input[name=firmMark]:checked')?.value ?? null;
  const hint = $('#ffCapHint');
  if (hint) hint.textContent = `${dep(cap)} = ${mio(cap * (v.rules?.scale ?? 1))} Firmenkapital (Maßstab 1 : ${int(v.rules?.scale)})`;
  const lev = $('#ffLever');
  if (lev && $('#ffPrice')) lev.innerHTML = leverPreview({ price: $('#ffPrice').value, invest: $('#ffInvest').value, focus: $('#ffFocus').value, debt: $('#ffDebt').value }, v.catalog);
  box.innerHTML = `<div class="firm-prev-card">${markTile('NEU', name, { mark, sector: sec?.id }, 48)}<div><b>${esc(`${name} ${legal}`)}</b><small class="muted">${esc(sec?.name ?? '')} · Sitz ${esc($('#ffHq')?.value ?? '')}${$('#ffRegion') ? ` · Hauptstandort ${esc($('#ffRegion').selectedOptions[0]?.textContent ?? '')}` : ''}</small><small>${esc($('#ffDesc')?.value.trim() ?? '')}</small></div></div>`;
}
/** Teaser für Spieler ohne Firma: Spielerfirmen und Rangliste stehen unter „Aufgaben & Ligen“ */
function teaserHtml(v) {
  const L = v.firms ?? [];
  return `<section class="card firm-teaser" id="firmTeaser"><div class="body"><div class="firm-teaser-row">${L.slice(0, 5).map((x) => `<button type="button" class="firm-teaser-b" data-act="firmPub" data-sym="${esc(x.symbol)}" aria-label="${esc(`${x.name}: öffentliche Ansicht`)}" title="${esc(x.name)}">${markTile(x.symbol, x.name, { mark: x.mark, sector: x.sector }, 28)}</button>`).join('')}</div>
    <p class="small">${L.length ? `${int(L.length)} Spielerfirma${L.length === 1 ? '' : 'en'} aktiv – wer führt die Unternehmer-Rangliste an?` : 'Noch keine Spielerfirma – sei die erste Gründerin oder der erste Gründer!'}</p>
    <button type="button" class="btn ghost small" data-act="view" data-view="fortschritt" data-tab="firmen">${icon('trophy', { size: 15 })} Spielerfirmen und Rangliste</button></div></section>`;
}

// ================================================================ Firmenkopf (kompakt, klebt mit der Bereichsleiste oben)
let descOpen = false;
function headHtml(f) {
  const listed = f.status === 'listed';
  const st = f.ended ? `beendet: ${ENDED[f.ended.reason] ?? f.ended.reason}` : STATUS[f.status];
  noteMark(f.symbol, f.mark, f.sector);
  return `<header class="firm-top" id="firmTop">
    <div class="firm-top-id">${listed ? logo(f.symbol, { size: 30, name: f.name }) : markTile(f.symbol, f.name, { mark: f.mark, sector: f.sector }, 30)}
      <div class="firm-top-n"><b class="firm-name">${esc(f.name)}</b><small class="muted">${esc(f.symbol)} · ${esc(f.sectorName)}</small></div>
      <span class="badge-s${listed ? ' earn' : f.status === 'ipo' ? ' warn' : ''}">${esc(st)}</span>${legacyBadge(f)}
      <span class="firm-top-k"><small>Kasse</small><b>${mio(f.balance?.cash)}</b></span>
      <span class="firm-top-k"><small>Zahlen</small><b>${f.nextReportIn != null ? inDays(f.nextReportIn) : '–'}</b></span>
    </div>
    ${tabsHtml(f)}
  </header>`;
}

// ================================================================ Cockpit (Übersicht)
/** Trend aus zwei Werten: Pfeil und Veränderung */
function trend(cur, prev, fmt = sMio) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return '';
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return '<small class="muted">unverändert</small>';
  return `<small class="${d > 0 ? 'up' : 'down'}">${icon(d > 0 ? 'chart-up' : 'chart-down', { size: 12, label: d > 0 ? 'gestiegen' : 'gesunken' })} ${fmt(d)}</small>`;
}
/** Kennzahl im Kopf (gleiches Muster wie „Mein Tag“, „Depot“, „Politik“: .td-kpi) */
const kpi = (label, val, sub = '', cls = '') => `<div class="td-kpi${cls ? ` ${cls}` : ''}"><small>${esc(label)}</small><b>${val}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
/** offene Entscheidungen (ohne die Krise, wenn sie schon als Banner oben steht) */
const todoList = (f) => (f.info?.todo ?? []).filter((x) => !(x.id.startsWith('crisis') && f.ctl?.crisis));
const todoDay = (f) => (f.info?.cal?.[0] ? f.info.cal[0].day - f.info.cal[0].in : null);
/** Kopf der Übersicht: wichtigste Kennzahlen und die eine nächste Entscheidung */
function kpisHtml(f) {
  const listed = f.status === 'listed', li = f.listedInfo;
  const q = f.quarters ?? [], a = q.at(-1), b = q.at(-2);
  const cash = f.info?.cash;
  const list = todoList(f), t = list[0], day = todoDay(f);
  // Umsatz laut Bericht; weicht der gebuchte Umsatz (Hauptbuch) ab, steht er daneben (eine Zahl je Begriff, LBL)
  const led = a?.revLed != null && a.revenue != null && Math.abs(a.revLed - a.revenue) >= 0.05 ? `gebucht ${num(a.revLed, 1)} Mio. €` : '';
  const rev = [a && b && a.revenue != null && b.revenue != null ? trend(a.revenue * 1e6, b.revenue * 1e6) : '', led, !led && Number.isFinite(f.growth) ? `Wachstum erwartet ${pct1(f.growth)}` : ''].filter(Boolean).join(' · ');
  const nb = (t) => t.replace(/Depot-€/g, 'Depot\u2011€');   // „Depot-€“ nicht am Bindestrich umbrechen
  const next = t
    ? `<div class="fm-next fi-${esc(t.level)}" id="firmNext"><span class="fm-next-ic">${icon(TODO_IC[t.level] ?? 'info', { size: 18 })}</span>
        <div class="fm-next-t"><small>Jetzt entscheiden${list.length > 1 ? ` <span class="badge-s halt" aria-label="${int(list.length)} offen">${int(list.length)}</span>` : ''}</small><b>${esc(t.title)}</b><span>${esc(t.text)}${t.due != null && day != null ? ` · <b>${inDays(t.due - day)}</b>` : ''}${t.founder && !f.isFounder ? ' · entscheidet der Gründer' : ''}</span></div>
        <button type="button" class="btn${t.level === 'warn' ? ' sell' : ''}" data-act="firmGo" data-area="${esc(t.area ?? 'uebersicht')}">Öffnen</button></div>`
    : `<div class="fm-next fi-ok" id="firmNext"><span class="fm-next-ic">${icon('check', { size: 18 })}</span>
        <div class="fm-next-t"><small>Jetzt entscheiden</small><b>Gerade wartet keine Entscheidung auf dich.</b><span>Nächste Quartalszahlen ${f.nextReportIn != null ? inDays(f.nextReportIn) : 'nach dem Quartal'}.</span></div></div>`;
  return `<section class="fm-head" id="firmKpis" aria-label="Firma auf einen Blick">${next}
    <div class="fm-kpis">
      ${kpi('Dein Beteiligungswert', nb(dep(f.mine?.value)), nb([myPct(f) != null ? `Anteil ${pct1(myPct(f))}` : '', `Einlage ${dep(f.mine?.paid)}`].filter(Boolean).join(' · ')))}
      ${listed ? kpi('Kurs', `${num(li.last)} €`, `Ausgabe ${num(li.ipoPrice)} € · Börsenwert ${mio(li.mcap)}`) : kpi('Anteilswert je Aktie', `${num(f.mine?.share?.ps ?? f.valuation?.bps)} €`, `Buchwert ${num(f.valuation?.bps)} € · innerer Wert ${num(f.valuation?.fv)} €`)}
      ${kpi(`${LBL.rep}${a ? ` ${a.label}` : ''}`, a ? mio(a.profit) : '–', a ? [b ? trend(a.profit, b.profit) : '', `bereinigt ${mio(a.op)}`].filter(Boolean).join(' · ') : 'nach Steuern, mit Sondereffekten')}
      ${kpi(LBL.rev, a?.revenue != null ? `${num(a.revenue, 1)} Mio. €` : '–', rev)}
      ${kpi('Kasse', mio(f.balance?.cash), [cash?.since != null ? trend(cash.now, cash.since) : '', liqLine(f)].filter(Boolean).join(' · '))}
      ${kpi('Bonität', esc(f.rating ?? '–'), `${esc(f.outlook ?? '')}${f.employees != null ? `${f.outlook ? ' · ' : ''}${int(f.employees)} Mitarbeitende` : ''}`)}
    </div>${stakeLine(f)}</section>`;
}
/** Zeile unter den Kennzahlen: Anteil im Firmenmaßstab, Dividenden und eine noch verteilte Wertminderung (die Karte bleibt so hoch wie ihre Nachbarn) */
function stakeLine(f) {
  const nb = (t) => t.replace(/Depot-€/g, 'Depot\u2011€');
  const x = [myPct(f) != null && f.scale ? `Beteiligungswert im Firmenmaßstab ${mio((f.mine?.value ?? 0) * f.scale)}` : '', f.mine?.divs ? `Dividenden erhalten ${dep(f.mine.divs)}` : ''].filter(Boolean).join(' · ');
  const soft = f.mine?.soft ? `<span class="fm-soft" id="firmSoftKpi">${esc(softNote(f.mine.soft, { short: true }))}</span>` : '';
  return x || soft ? `<p class="fm-line muted small">${[nb(x), soft].filter(Boolean).join('. ')}</p>` : '';
}
/** Liquidität in einem Halbsatz (Kennzahl „Kasse“ im Cockpit): Stufe 5 mit Reserve, sonst Nettokasse bzw. Nettoschulden */
const LIQ_KPI = { ok: ['gesichert', 'up'], knapp: ['knapp', 'down'], luecke: ['Kreditlinie überzogen', 'down'] };
function liqLine(f) {
  const l = f.acc?.liq, b = f.balance;
  if (l && LIQ_KPI[l.state]) return `Liquidität <b class="${LIQ_KPI[l.state][1]}">${LIQ_KPI[l.state][0]}</b>${l.reserve != null ? `, Reserve ${mio(l.reserve)}` : ''}`;
  if (!b || !Number.isFinite(b.netDebt)) return '';
  return b.netDebt < 0 ? `Nettokasse ${mio(-b.netDebt)}` : `Nettoschulden ${mio(b.netDebt)}`;
}
function crisisBanner(f) {
  const c = f.ctl?.crisis;
  if (!c) return '';
  return `<section class="firm-crisis" id="firmCrisisBanner" role="alert">${icon('warn', { size: 22, label: 'Krise' })}
    <div><b>Krise: ${esc(c.title)}</b><small>${c.left <= 0 ? 'Frist endet heute' : `noch ${int(c.left)} Handelstag${c.left === 1 ? '' : 'e'}`} – ohne Entscheidung gilt die schlechteste Reaktion.</small></div>
    <button type="button" class="btn sell" data-act="firmGo" data-area="geschaeft/lage">Jetzt entscheiden</button></section>`;
}
const TODO_IC = { warn: 'warn', hint: 'alarm', idea: 'bulb' };
/** gekürzte Listen („Alle anzeigen“ wie in „Mein Tag“): welche ganz offen sind */
const moreOpen = new Set();
function capList(k, list, n = 3) {
  const open = moreOpen.has(k);
  const shown = open || list.length <= n + 1 ? list : list.slice(0, n);
  const btn = list.length > n + 1 ? `<button type="button" class="td-more" data-act="firmMore" data-k="${esc(k)}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, btn };
}
/** weitere offene Entscheidungen (die erste steht im Kopf) */
function todoHtml(f) {
  const rest = todoList(f).slice(1);
  if (!rest.length) return '';
  const day = todoDay(f);
  const { shown, btn } = capList('todo', rest);
  return card('firmTodo', `Weitere Entscheidungen <span class="badge-s halt">${int(rest.length)}</span>`, `<ul class="firm-todo plain">${shown.map((x) => `<li class="fi-${esc(x.level)}"><span class="firm-todo-ic">${icon(TODO_IC[x.level] ?? 'info', { size: 16 })}</span>
      <div><b>${esc(x.title)}</b><small>${esc(x.text)}${x.due != null && day != null ? ` · <b>${inDays(x.due - day)}</b>` : ''}${x.founder && !f.isFounder ? ' · entscheidet der Gründer' : ''}</small></div>
      <button type="button" class="btn small${x.level === 'warn' ? ' sell' : ' ghost'}" data-act="firmGo" data-area="${esc(x.area ?? 'uebersicht')}">Öffnen</button></li>`).join('')}</ul>${btn}`, { cls: 'fm-list' });
}
const TONE_IC = { good: ['check', 'gut'], bad: ['warn', 'schlecht'], info: ['info', 'Hinweis'] };
function recentHtml(f) {
  const all = (f.info?.recent ?? []).slice(0, 8);
  if (!all.length) return '';
  const { shown: list, btn } = capList('recent', all);
  return card('firmRecent', 'Zuletzt passiert', `<ul class="firm-recent plain">${list.map((r) => `<li class="tone-${esc(r.tone)}"><span class="firm-recent-ic">${icon(TONE_IC[r.tone]?.[0] ?? 'info', { size: 15, label: TONE_IC[r.tone]?.[1] ?? '' })}</span>
    <div><b>${esc(r.title)}</b><small>${esc(r.text)}</small><small class="muted">${esc(dayLbl(r.day, { year: false }))}</small></div>
    ${r.area ? `<button type="button" class="btn small ghost" data-act="firmGo" data-area="${esc(r.area)}" aria-label="${esc(`${r.title}: öffnen`)}">${icon('go', { size: 14 })}</button>` : ''}</li>`).join('')}</ul>${btn}`, { cls: 'fm-list' });
}
/** Weg zur Börse: Voraussetzungen als Checkliste mit Fortschritt */
function ipoSteps(f, v) {
  const r = v.rules, q = f.quarters ?? [], last = q.at(-1);
  const why = f.ipoCheck ?? [];
  const steps = [
    [`${r.ipoMinQuarters === 1 ? 'Ein Quartal' : `${int(r.ipoMinQuarters)} Quartale`} mit Zahlen`, f.reports >= r.ipoMinQuarters, `bisher ${int(f.reports)}`],
    [`Mindestens ${num(r.ipoMinRevenue, 0)} Mio. € Umsatz im letzten Quartal`, (last?.revenue ?? 0) >= r.ipoMinRevenue, last ? `zuletzt ${num(last.revenue ?? 0, 1)} Mio. €` : 'noch keine Zahlen'],
    ['Gewinn im letzten Quartal', (last?.eps ?? 0) > 0, last ? `zuletzt ${mio(last.profit)}` : 'noch keine Zahlen'],
    ['Bonität besser als CCC', !why.some((w) => /Bonität/.test(w)), `Note ${f.rating ?? '–'}`],
  ];
  const other = why.filter((w) => !/mit Zahlen|Mindestumsatz|Gewinn|Bonität/.test(w));
  return { steps, done: steps.filter((s) => s[1]).length, other };
}
/** einmaliger Hinweis nach der Neuordnung (Paket 2): wo die früheren Bereiche jetzt stehen */
function sixNoteHtml() {
  if (store.get('firmSixSeen', false)) return '';
  return `<div class="note small fm-six" id="firmSixNote" role="note"><p><b>Neu sortiert:</b> „Meine Firma“ hat jetzt sechs Bereiche. Geld heißt Finanzen (mit Reitern für Kasse, Ergebnis, Bilanz und Finanzierung), Team und Tarifrunde stehen unter Personal, Kapitalmarkt und Verantwortung unter Vorstand & Aufsicht, Strategie und Chronik unter Wachstum & Berichte. Alte Lesezeichen und Links führen weiter an die neue Stelle.</p>
    <button type="button" class="btn small ghost" data-act="firmSixOk">Verstanden</button></div>`;
}
function cockpitHtml(f, v) {
  const x = f.info ?? {};
  // Paket 2: höchstens etwa drei Handybildschirme – Kennzahlen, Jetzt entscheiden, Liquidität (in der Kennzahl Kasse),
  // Quartalsleiste, Zuletzt passiert, Als Nächstes, Kacheln. Budget, Note, Coach und Zwischenstand stehen in ihren Bereichen,
  // der Weg zur Börse als Karte „Börsengang“ unter Vorstand & Aufsicht (im Cockpit als „Jetzt entscheiden“, sobald er möglich ist).
  return `${crisisBanner(f)}
    ${riskBanners(f)}
    ${hqFigHtml({ sym: f.symbol, name: f.name, sector: f.sector, hq: f.hq, mark: f.mark ?? null, tier: f.growth?.shown ?? 0, status: f.status, employees: f.employees ?? 0, w10: !!f.growth?.index?.member, player: true,
      sites: (f.ctl?.sites ?? []).slice().sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0)).map((x) => x.region), crisis: !!f.ctl?.crisis, build: (f.ctl?.projects?.length ?? 0) > 0 || (f.growth?.long?.list ?? []).some((x) => x.status === 'laeuft'), cls: 'hq-own' })}
    ${sceneHtml(f, 'halle', 'thumb')}
    ${kpisHtml(f)}
    ${sixNoteHtml()}
    ${dailyLineHtml(f)}
    ${loopHtml(f)}
    ${stepsHtml(f)}
    <div class="fm-cols">
      <div class="fm-col">${todoHtml(f)}${recentHtml(f)}</div>
      <div class="fm-col">${calendarHtml(x, 3)}</div>
    </div>
    ${tilesHtml(f)}`;
}

// ================================================================ Vorstand & Börse
/** Segmentknöpfe (Radio) statt Auswahlliste */
const seg = (name, list, cur, { disabled = false, fmt = (x) => x.label, val = (x) => x.id } = {}) => `<div class="seg" role="radiogroup">${list.map((x) => `<label class="seg-radio"><input type="radio" name="${esc(name)}" value="${esc(String(val(x)))}"${String(val(x)) === String(cur) ? ' checked' : ''}${disabled ? ' disabled' : ''}><span>${esc(fmt(x))}</span></label>`).join('')}</div>`;
const BOARD_F = [['price', 'Preisstrategie'], ['invest', 'Investieren oder Gewinn mitnehmen'], ['focus', 'Ausrichtung'], ['debt', 'Verschuldung']];
function boardHtml(f, v) {
  const c = v.catalog, l = f.levers, listed = f.status === 'listed';
  if (f.status === 'ipo' || f.status === 'closed' || !c) return '';
  const open = f.board.open && f.isFounder;
  const why = !f.isFounder ? 'Entscheidungen trifft der Gründer (Vorstand).' : !f.board.open ? 'Der Vorstand hat in diesem Quartal schon entschieden – die nächste Sitzung ist nach den nächsten Quartalszahlen.' : '';
  const sectors = v.sectors ?? S.firmCatalog?.sectors ?? [];
  const secName = (id) => f.sectorNames?.[id] ?? sectors.find((s) => s.id === id)?.name ?? id;
  return card('firmBoard', `Vorstandssitzung ${f.board.open ? '<span class="badge-s halt">offen</span>' : '<span class="muted small">einmal je Quartal</span>'}`, `
    ${help(`Jede Entscheidung wirkt über die Unternehmenszahlen – verzögert und mit Zufall. Es gibt keinen direkten Kurshebel.${listed ? ' Beschlüsse sind öffentlich und schließen das Handelsfenster für Eigengeschäfte bis zu den nächsten Zahlen.' : ''}${listed ? ` Bei schwacher Bonität kürzt die Firma die Dividende automatisch. Rückkauf: höchstens 3 % je Quartal, nur was die Bilanz hergibt, und die Gründergruppe bleibt unter ${int(v.rules.maxStakePct)} %.` : ''}`)}
    ${why ? `<p class="note small">${esc(why)}</p>` : ''}
    <form id="firmBoardForm" class="firm-form firm-board">
      ${BOARD_F.map(([k, t]) => `<fieldset class="field"><legend>${esc(t)}</legend>${seg(`fb_${k}`, c[k], l[k], { disabled: !open })}</fieldset>`).join('')}
      ${!f.expanded && f.neighbors?.length ? `<fieldset class="field"><legend>Expansion in eine Nachbarbranche <small class="muted">(einmalig, Ergebnis nach zwei Quartalen)</small></legend>${seg('fb_expand', [{ id: '', label: 'keine' }, ...f.neighbors.map((x) => ({ id: x, label: secName(x) }))], '', { disabled: !open })}</fieldset>` : f.expanded ? `<p class="small muted">Expandiert in: ${esc(secName(f.expanded))}</p>` : ''}
      ${listed ? `<fieldset class="field"><legend>Dividendenquote</legend>${seg('fb_payout', c.payouts.map((p) => ({ id: p, label: `${int(p * 100)} %` })), l.payout, { disabled: !open })}</fieldset>
        <fieldset class="field"><legend>Prognose für das nächste Quartal</legend>${seg('fb_guidance', c.guidance, l.guidance, { disabled: !open })}${guideStagesHtml(f, c)}</fieldset>
        <fieldset class="field"><legend>Kapitalmaßnahme</legend>${seg('fb_capital', c.capital, 'keine', { disabled: !open })}</fieldset>` : ''}
      <div class="firm-diff" id="fbDiff" aria-live="polite">${open ? '<p class="muted small">Noch keine Änderung – „Unverändert beschließen“ bestätigt den bisherigen Kurs.</p>' : ''}</div>
      <div class="row-actions"><button type="submit" class="btn" id="fbSubmit"${open ? '' : ' disabled'}>Unverändert beschließen</button></div>
    </form>
    ${f.play?.budget ? `<p class="small">Investitionsbudget dieses Quartals: <b>${mio(f.play.budget.limit)}</b> (${mio(f.play.budget.used)} verbraucht) – „Investieren“ setzt den Rahmen: ${esc(Object.entries(f.play.budget.factors).map(([k, x]) => `${c.invest.find((y) => y.id === k)?.label ?? k} ×${String(x).replace('.', ',')}`).join(', '))}.</p>` : ''}
    ${listed ? `<p class="small">Glaubwürdigkeit des Vorstands: <b>${esc(f.credibility.text)}</b> <button type="button" class="linkish" data-act="firmGo" data-area="vorstand/kapitalmarkt">Verlauf unter „Kapitalmarkt“</button></p>` : ''}`);
}
/** Erwartete Wirkung einer Wahl der Vorstandssitzung in € (Server: firm.js boardFx) als kurzer Text */
function boardFxText(k, o) {
  if (!o) return '';
  const parts = [];
  if (k === 'guidance') return `angekündigt: operatives Ergebnis etwa ${mio(o.op)} im Quartal, ${epsNum(o.eps)} € je Aktie`;
  if (k === 'payout') { parts.push(`Dividende etwa ${mio(o.div)} je Quartal`); if (o.g) parts.push(`Wachstum ${sPct(o.g)} je Jahr`); return parts.join(' · '); }
  if (k === 'capital') return o.cost != null ? `Rückkauf von ${pct(o.k)} der Aktien für etwa ${mio(o.cost)} aus der Firmenkasse` : `Erlös etwa ${mio(o.proceeds)} in die Firmenkasse; Gewinn je Aktie rein rechnerisch ${pct(o.plain)}, Gewinnerwartung je Aktie ${pct(o.dil)}, weil der Erlös in der Firma mitarbeitet`;
  if (o.lvl) parts.push(`Gewinn ${sMio(o.lvl)} je Quartal (dauerhaft)`);
  if (o.once) parts.push(`einmalig ${sMio(o.once)} im nächsten Quartal (Umbau)`);
  if (o.strike) parts.push(`Streikrisiko: dann einmalig weitere ${mio(o.strike)}`);
  if (o.credit != null) parts.push(o.credit >= 0 ? `Kreditaufnahme etwa ${mio(o.credit)}, Zinsen etwa ${mio(o.int)} je Quartal` : `Tilgung etwa ${mio(-o.credit)}, Zinsersparnis etwa ${mio(-o.int)} je Quartal`);
  if (o.g) parts.push(`Wachstum ${sPct(o.g)} je Jahr`);
  return parts.join(' · ');
}
/** Prognose-Stufen mit Zahl (angekündigtes operatives Ergebnis und je Aktie) */
function guideStagesHtml(f, c) {
  const fx = f.board?.fx?.fx;
  if (!fx) return '';
  const li = (c.guidance ?? []).map((g) => { const o = fx[`guidance:${g.id}`]; return o ? `${esc(g.label)}: ${mio(o.op)} (${epsNum(o.eps)} € je Aktie)` : ''; }).filter(Boolean);
  return li.length ? `<small class="block muted">Angekündigtes operatives Ergebnis im Quartal – ${li.join(' · ')}</small>` : '';
}
/** Vorher/Nachher der Vorstandssitzung (ohne Neuzeichnen) */
function boardDiff() {
  const form = $('#firmBoardForm');
  const v = withCat(S.firmView), f = v?.firm;
  if (!form || !f) return [];
  const c = v.catalog ?? {}, l = f.levers;
  const out = [];
  const lbl = (k, id) => (k === 'payout' ? `${int(Number(id) * 100)} %` : c[k === 'expand' ? 'x' : k]?.find?.((x) => String(x.id) === String(id))?.label ?? id);
  for (const [k, t] of [...BOARD_F, ['payout', 'Dividendenquote'], ['guidance', 'Prognose'], ['capital', 'Kapitalmaßnahme'], ['expand', 'Expansion']]) {
    const x = form.elements[`fb_${k}`]?.value;
    if (x == null || x === '') continue;
    const before = k === 'capital' ? 'keine' : k === 'expand' ? '' : l[k];
    if (String(x) !== String(before)) out.push({ k, t, from: k === 'capital' ? 'keine' : lbl(k, before), to: k === 'expand' ? (f.sectorNames?.[x] ?? (v.sectors ?? S.firmCatalog?.sectors ?? []).find((s) => s.id === x)?.name ?? x) : lbl(k, x) });
  }
  const box = $('#fbDiff'), btn = $('#fbSubmit');
  const fx = f.board?.fx?.fx ?? {};
  for (const d of out) d.fx = boardFxText(d.k, fx[`${d.k}:${form.elements[`fb_${d.k}`]?.value}`]);
  if (box) box.innerHTML = out.length ? `<p class="small"><b>Änderungen:</b></p><ul class="small firm-diff-l">${out.map((d) => `<li>${esc(d.t)}: <s>${esc(d.from || '–')}</s> → <b>${esc(d.to)}</b>${d.fx ? `<small class="block muted">${d.fx}</small>` : ''}</li>`).join('')}</ul>${f.board?.fx ? `<p class="muted small">Erwartete Wirkung in € beim heutigen Gewinnniveau (${mio(f.board.fx.E)} je Quartal); das echte Ergebnis schwankt mit Konjunktur und Zufall.</p>` : ''}` : '<p class="muted small">Noch keine Änderung – „Unverändert beschließen“ bestätigt den bisherigen Kurs.</p>';
  if (btn && !btn.disabled) btn.textContent = out.length ? `${out.length} Änderung${out.length === 1 ? '' : 'en'} beschließen` : 'Unverändert beschließen';
  return out;
}

function ipoHtml(f, v) {
  if (f.status === 'ipo') return card('firmIpo', 'Börsengang', `<div class="firm-ipo-live">${art('bell', { cls: 'firm-ipo-art', label: '' })}<p>Die Zeichnung läuft: Preisspanne ${num(f.ipo?.lo)}–${num(f.ipo?.hi)} €, ${pct1(f.ipo?.float)} Streubesitz. Gründer und Mitgründer zeichnen nicht mit. Den Prospekt sehen alle unter „Termine → Börsengänge“.</p></div>`, { cls: 'firm-ipo' });
  if (f.status !== 'startup') return '';
  const { steps, done, other } = ipoSteps(f, v);
  const ready = done === steps.length && !other.length;
  return card('firmIpo', `Börsengang <span class="muted small">${int(done)} von ${int(steps.length)} Voraussetzungen</span>`, `
    <div class="firm-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Voraussetzungen erfüllt"><i style="width:${Math.round((done / steps.length) * 100)}%"></i></div>
    <ul class="firm-check plain">${steps.map(([t, ok, d]) => `<li class="${ok ? 'ok' : ''}">${icon(ok ? 'check-circle' : 'circle', { size: 15, label: ok ? 'erfüllt' : 'offen' })}<span>${esc(t)}</span><small class="muted">${esc(d)}</small></li>`).join('')}</ul>
    ${other.map((w) => `<p class="note small">${esc(w)}</p>`).join('')}
    ${help('Der Erlös der neuen Aktien fließt in die Firmenkasse; ihr behaltet eure Anteile. Der Prospekt nennt nur Zahlen aus dem Spiel. Die Preisspanne liegt etwas unter dem inneren Wert, damit die Zeichnung gelingt.')}
    ${f.isFounder ? `<form id="firmIpoForm" class="firm-form"><div class="row2">
      <div class="field"><label for="fiFloat">Streubesitz (neue Aktien)</label><select id="fiFloat">${[0.25, 0.3, 0.35, 0.4, 0.45, 0.5].map((x) => `<option value="${x}"${x === 0.3 ? ' selected' : ''}>${int(x * 100)} %</option>`).join('')}</select></div>
      <div class="field"><label for="fiPayout">Dividendenquote danach</label><select id="fiPayout">${(v.catalog?.payouts ?? [0]).map((p) => `<option value="${p}">${int(p * 100)} %</option>`).join('')}</select></div></div>
      <div class="row-actions"><button type="submit" class="btn${ready ? ' firm-ipo-go' : ''}"${ready ? '' : ' disabled'}>${icon('bell', { size: 16 })} Börsengang beantragen</button></div></form>` : ''}`, { cls: `firm-ipo${ready ? ' ready' : ''}` });
}
/** Schätzung zum Börsengang (Rückfrage): Spanne, Erlös, Bewertung, Anteil danach */
function ipoEstimate(f, float) {
  const fv = f.valuation?.fv ?? 0, sh = f.shares ?? 0;
  const offered = Math.round((sh * float) / (1 - float));
  const lo = fv * 0.88 * 0.92, hi = fv * 0.95 * 1.08;
  const mine = f.mine?.shares ?? 0;
  return { offered, lo, hi, procLo: offered * lo, procHi: offered * hi, vLo: (sh + offered) * lo, vHi: (sh + offered) * hi, minePct: sh + offered > 0 ? mine / (sh + offered) : 0 };
}

function dealHtml(f, v) {
  if (f.status !== 'listed') return '';
  const w = f.window;
  return card('firmDeal', 'Eigengeschäfte <span class="muted small">Directors\' Dealings</span>', `
    ${help(`Als Gründer handelst du die eigene Aktie nie über das Orderbuch. Eigengeschäfte laufen über das Gründerregister: nach der Haltefrist, im Handelsfenster (${int(v.rules.windowDays)} Handelstage ab dem Tag nach den Quartalszahlen, nur vor der Vorstandssitzung), höchstens ${num(v.rules.dealMaxPct, 1)} % des Grundkapitals je Fenster, 2 % Ab- bzw. Aufschlag auf den Kurs. Jedes Geschäft wird mit Name und Stückzahl veröffentlicht.`)}
    ${w.open ? `<form id="firmDealForm" class="inline-form"><label for="fdQty">Stück</label><input id="fdQty" type="number" min="1" max="${Math.max(1, w.max - w.used)}" step="1" value="${Math.min(1000, Math.max(1, w.max - w.used))}">
      <button type="submit" class="btn sell" data-side="sell">Verkaufen (${num(w.sellPx)} €)</button><button type="submit" class="btn buy" data-side="buy">Zukaufen (${num(w.buyPx)} €)</button></form>
      <p class="muted small">In diesem Fenster noch ${int(Math.max(0, w.max - w.used))} Stück. Im Maßstab 1 : ${int(f.scale)}: 1.000 Aktien ≈ ${dep((1000 * w.sellPx) / f.scale)}.</p>`
      : `<p class="note">${esc(w.why ?? 'Gerade geschlossen')}</p>`}
    ${f.dd.length ? `<details class="fi-more"><summary>Letzte Eigengeschäfte (${int(f.dd.length)})</summary><ul class="small firm-dd">${f.dd.map((d) => `<li>${esc(dayLbl(d.day, { year: false }))}: ${esc(d.name)} (${esc(d.role)}) ${d.side === 'sell' ? 'verkauft' : 'kauft'} ${int(d.qty)} Aktien zu ${num(d.price)} €</li>`).join('')}</ul></details>` : ''}`);
}

/** Ad-hoc-Meldungen: nur Bausteine, ohne Vorauswahl; Warnung, wenn die Größe nicht zur Hochrechnung passt */
function adhocHtml(f, v) {
  if (f.status !== 'listed' || !f.gov) return '';
  const g = f.gov, c = v.catalog;
  const ins = g.inside.length ? `<div class="firm-box"><p class="small"><b>Vertraulich – Insiderinformation:</b></p><ul class="small firm-dd">${g.inside.map((i) => `<li>${esc(i.text)} (${levelE() ? `≈ ${sMio(i.x * levelE())} aufs Quartalsergebnis, ` : ''}etwa ${sPct(i.x, 0)}). Passender Baustein: „${esc(c.adhoc.find((a) => a.id === i.adhoc)?.label ?? i.adhoc)}“, ${esc(c.adhocSize.find((z) => z.id === i.size)?.label ?? i.size)}.</li>`).join('')}</ul><p class="muted small">Bis zur Veröffentlichung sind Eigengeschäfte gesperrt.</p></div>` : '';
  const proj = g.proj ? `<div class="firm-box"><p class="small"><b>Vertraulich – Hochrechnung:</b> Das Quartal steht fest, Ergebnis etwa ${levelE() ? `${sMio(g.proj.rel * levelE())} (${sPct(g.proj.rel)})` : sPct(g.proj.rel)} gegenüber der Erwartung ohne eure Prognose und Meldungen.${g.proj.duty ? ' <b>Pflicht zur Gewinnwarnung</b> vor den Zahlen – sonst meldet sich die Börsenaufsicht.' : ''}</p></div>` : '';
  const list = f.adhoc.length ? `<details class="fi-more"><summary>Bisherige Meldungen (${int(f.adhoc.length)})</summary><ul class="small firm-dec">${f.adhoc.map((a) => `<li><span class="muted">${esc(dayLbl(a.day, { year: false }))}</span> ${esc(a.label)} (${esc(a.sizeLabel)}) – <span class="${ADHOC_ST[a.status]?.[1] ?? ''}">${esc(ADHOC_ST[a.status]?.[0] ?? a.status)}</span>${a.rel != null ? ` <span class="muted">(Zahlen ${sPct(a.rel)})</span>` : ''}</li>`).join('')}</ul></details>` : '';
  const none = '<option value="" selected disabled>bitte wählen</option>';
  return card('firmAdhoc', `Ad-hoc-Meldung ${g.inside.length || g.proj?.duty ? '<span class="badge-s halt">Pflicht prüfen</span>' : '<span class="muted small">kursrelevante Nachricht</span>'}`, `
    ${help('Meldungen bestehen nur aus festen Bausteinen. Sie verschieben die Erwartung der Analysten – so weit der Markt dem Vorstand vertraut. Die nächsten Quartalszahlen müssen sie decken; sonst sinkt die Glaubwürdigkeit, und die Börsenaufsicht verhängt auf passende Eigengeschäfte ein Bußgeld.')}
    ${ins}${proj}
    ${f.isFounder ? `<form id="firmAdhocForm" class="firm-form"><div class="row2">
      <div class="field"><label for="faKind">Baustein</label><select id="faKind" required>${none}${opts(c.adhoc, null)}</select></div>
      <div class="field"><label for="faSize">Auswirkung auf das Quartalsergebnis</label><select id="faSize" required>${none}${levelE() ? (c.adhocSize ?? []).map((z) => `<option value="${esc(z.id)}">${esc(z.label)} – ≈ ${esc(mio((ADHOC_K[z.id] ?? 0) * levelE()))} aufs Quartalsergebnis</option>`).join('') : opts(c.adhocSize, null)}</select></div></div>
      <p class="small firm-adhoc-warn" id="faWarn" aria-live="polite"></p>
      <div class="row-actions"><button type="submit" class="btn"${g.adhocLeft ? '' : ' disabled'}>Veröffentlichen</button><span class="muted small">noch ${int(g.adhocLeft)} in diesem Quartal</span></div></form>` : '<p class="muted small">Meldungen veröffentlicht der Gründer (Vorstand).</p>'}
    ${list}`);
}
/** Passt die gewählte Meldung zur Hochrechnung? (Text oder leer) */
function adhocCheck() {
  const f = S.firmView?.firm, g = f?.gov;
  const kind = $('#faKind')?.value, size = $('#faSize')?.value;
  const box = $('#faWarn');
  if (!box || !g) return;
  const c = withCat(S.firmView).catalog;
  if (!c?.adhoc) return;
  const k = c.adhoc.find((x) => x.id === kind), z = c.adhocSize.find((x) => x.id === size);
  let t = '';
  if (k && z && g.proj) {
    const rel = g.proj.rel;
    const sign = Number(k.sign ?? (/warn|runter|verlust/.test(kind) ? -1 : 1));
    const lo = Number(z.lo ?? { leicht: 0.03, deutlich: 0.075, stark: 0.15 }[size] ?? 0);
    if (sign * rel < lo * 0.8) t = `Achtung: Die Hochrechnung (${sPct(rel)}) deckt „${k.label}, ${z.label}“ nicht – die Zahlen müssten die Meldung bestätigen.`;
  } else if (k && z && !g.proj && !g.inside.length) t = 'Ohne Insiderinformation oder Hochrechnung ist die Meldung eine Prognose – die nächsten Zahlen müssen sie decken.';
  box.textContent = t;
  box.classList.toggle('warn', !!t);
}

/** Hauptversammlung: Termin mit Vorlauf, Anträge des Vorstands */
function agmHtml(f, v) {
  if (f.status !== 'listed' || !f.gov) return '';
  const g = f.gov, c = v.catalog, plan = g.agmPlan ?? {};
  const cal = (f.info?.cal ?? []).find((x) => x.kind === 'agm');
  const locked = !f.isFounder || !!g.agmOpen;
  const sel = (id, list, cur, fmtx) => `<select id="${id}"${locked ? ' disabled' : ''}><option value="0">kein Antrag</option>${list.map((x) => `<option value="${x}"${x === cur ? ' selected' : ''}>${esc(fmtx(x))}</option>`).join('')}</select>`;
  const last = f.lastAgm ? `<p class="small">Letzte Hauptversammlung (${esc(dayLbl(f.lastAgm.day, { year: false }))}): ${f.lastAgm.results.map((r) => `${esc(r.title)} <span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span> (${num(r.share, 1)} %)`).join(' · ')}</p>` : '';
  const when = g.agmOpen ? `<p class="note">Die Hauptversammlung läuft: ${g.agmOpen.items.map((i) => esc(i.title)).join(', ')}. Abstimmen unter „Termine → Hauptversammlungen“.</p>`
    : f.agmYear?.held ? '<p class="small muted">In diesem Geschäftsjahr hat die Hauptversammlung schon getagt – neue Anträge gelten für die nächste (einmal je Geschäftsjahr, also nach vier Quartalsberichten).</p>'
    : g.agmHeld ? '<p class="small muted">In dieser Saison hat die Hauptversammlung schon getagt – neue Anträge gelten für die nächste Saison.</p>'
      : cal ? `<p class="small"><b>Angesetzt: ${esc(dayLbl(cal.day, { wd: true, year: false }))}</b> (${inDays(cal.in)}). ${cal.in < 0 ? 'Die Einladung geht zum Beginn des nächsten Handelstags hinaus;' : 'Bis dahin kann der Vorstand Anträge stellen;'} mit „Jetzt einberufen“ findet sie früher statt.</p>`
        : '<p class="small muted">Den Termin setzt die Börse rechtzeitig an – frühestens ein Quartal nach der Erstnotiz, mit Vorlauf.</p>';
  return card('firmAgm', `Hauptversammlung <span class="muted small">${f.agmYear ? 'einmal je Geschäftsjahr' : 'einmal je Saison'}</span>`, `
    ${when}
    ${!g.agmEnabled ? '<p class="note">Hauptversammlungen sind derzeit abgeschaltet.</p>' : ''}
    ${help('Kapitalerhöhung: Derselbe Gewinn verteilt sich auf mehr Aktien – rein rechnerisch sinkt der Gewinn je Aktie bei 10 % neuen Aktien um etwa 9 %. Die Analysten rechnen damit, dass der Erlös in der Firma mitarbeitet; darum sinkt ihre Gewinnerwartung je Aktie nur wenig. Beide Werte rechnet der Server mit derselben Formel wie den Beschluss. Die Gründergruppe stimmt mit ihren Anteilen, Mitspieler mit Aktien im Depot und die Fonds stimmen mit. Bei Vergütung und Entlastung stimmt der Gründer nicht mit. Unter 50 % kann der Vorstand verlieren – eine verweigerte Entlastung kostet Glaubwürdigkeit. Die Vergütung kommt aus der Firmenkasse in dein Depot und wird veröffentlicht. Entlastung des Vorstands steht immer auf der Tagesordnung.')}
    <form id="firmAgmForm" class="firm-form" data-draft>
      <div class="row2"><div class="field"><label for="fgDiv">Sonderdividende</label>${sel('fgDiv', c.agmDiv, plan.dividend, (x) => (f.listedInfo?.last ? `${num(x * f.listedInfo.last, 2)} € je Aktie, zusammen ${mio(x * f.listedInfo.last * f.shares)} (${int(x * 100)} % des Kurses)` : `${int(x * 100)} % des Kurses`))}</div>
        <div class="field"><label for="fgCap">Kapitalerhöhung</label>${sel('fgCap', c.agmCap, plan.capital, (x) => { const z = (g.capFx ?? []).find((y) => y.k === x); return z ? `${int(x * 100)} % neue Aktien – Erlös etwa ${mio(z.proceeds)}, Gewinn je Aktie rein rechnerisch ${pct(z.plain)}, Gewinnerwartung je Aktie ${pct(z.dil)}` : `${int(x * 100)} % neue Aktien`; })}</div></div>
      <div class="row2"><div class="field"><label for="fgSplit">Aktiensplit</label>${sel('fgSplit', c.agmSplits, plan.split, (x) => `${x}:1`)}</div>
        <div class="field"><label for="fgPay">Vergütung des Vorstands (Depot-€, höchstens ${int(g.payCap)})</label><input id="fgPay" type="number" min="0" max="${int(g.payCap)}" step="50" value="${int(plan.pay ?? 0)}"${locked ? ' disabled' : ''}><small class="muted">${plan.pay ? `${int(plan.pay)} Depot-€ entsprechen ${mio(plan.pay * f.scale)} aus der Firmenkasse` : `je 100 Depot-€ ${mio(100 * f.scale)} aus der Firmenkasse`} (Maßstab 1 : ${int(f.scale)})</small></div></div>
      ${f.isFounder ? `<div class="row-actions"><button type="submit" class="btn ghost" data-convene="0"${g.agmOpen ? ' disabled' : ''}>Anträge speichern</button><button type="submit" class="btn" data-convene="1"${g.agmOpen || g.agmHeld || !g.agmEnabled ? ' disabled' : ''}>Jetzt einberufen</button></div>` : ''}
    </form>${last}`);
}

/** Übernahmeangebot oder Fusion für die eigene Firma */
function offerHtml(f) {
  const o = f.gov?.offer;
  if (!o) return '';
  const what = o.kind === 'fusion' ? `Fusion: ${esc(o.bidder)} will die ${esc(f.name)} per Aktientausch übernehmen (${num(o.ratio, 3)} Aktien je Aktie, Aufschlag ${sPct(o.premium ?? 0, 0)}). Die Hauptversammlung entscheidet am Handelstag ${int(o.voteDay ?? 0)}; die Gründergruppe stimmt nach der Empfehlung des Vorstands.`
    : `Übernahmeangebot: ${esc(o.bidder)} bietet ${num(o.price)} € je Aktie (Aufschlag ${sPct(o.premium ?? 0, 0)}), Annahmefrist bis Handelstag ${int(o.endDay ?? 0)}. Ohne eure Anteile kommt das Angebot nur zustande, wenn ihr weniger als die Hälfte haltet. Wer nicht andient, wird bei Erfolg mit 97 % des Angebotspreises abgefunden.`;
  return card('firmOffer', o.kind === 'fusion' ? 'Fusion angekündigt' : 'Übernahmeangebot', `
    <p>${what}</p>
    ${o.rec ? `<p class="small">Empfehlung des Vorstands: <b>${o.rec === 'annehmen' ? 'annehmen' : 'ablehnen'}</b></p>` : ''}
    <div class="row-actions">
      ${f.isFounder && !o.rec ? '<button type="button" class="btn buy" data-act="firmRec" data-rec="annehmen">Annahme empfehlen</button><button type="button" class="btn sell" data-act="firmRec" data-rec="ablehnen">Ablehnung empfehlen</button>' : ''}
      ${o.kind !== 'fusion' ? `<button type="button" class="btn${o.tendered ? ' ghost' : ''}" data-act="firmTender" data-on="${o.tendered ? '0' : '1'}">${o.tendered ? 'Andienung zurückziehen' : 'Meine Anteile andienen'}</button>` : ''}
    </div>
    ${o.kind !== 'fusion' && o.p != null ? `<p class="muted small">Erfolgsaussicht nach heutigem Stand: ${int(Math.round((o.p ?? 0) * 100))} %.</p>` : ''}`, { cls: 'firm-offer' });
}

/** Lobbyarbeit (Gründer): Vorlagen, die die Branche betreffen */
function lobbyHtml(f) {
  if (!f.isFounder || !(f.status === 'startup' || f.status === 'listed')) return '';
  const bills = f.lobbyBills ?? [], mine = f.lobby ?? [];
  const cost = f.gov?.lobbyCost ?? f.lobbyCost;
  return card('firmLobby', 'Lobbyarbeit <span class="muted small">Lobbyregister des Parlaments</span>', `
    ${help(`Werben für oder gegen ein Gesetz, das eure Branche betrifft: Kostet ${cost ? `${mio(cost)} (0,4 % des Eigenkapitals)` : '0,4 % des Eigenkapitals'} aus der Firmenkasse und Ansehen, steht öffentlich im Lobbyregister und kann einen Skandal auslösen. Wirkung nur für eure Firma und gedeckelt – an der Abstimmung ändert sie nichts.`)}
    ${bills.length ? `<ul class="small firm-dec">${bills.map((b) => `<li><b>${esc(b.title)}</b> <span class="${b.eff > 0 ? 'up' : 'down'}">(${levelE() ? `≈ ${sMio(b.eff * levelE())} je Quartal bei euch, ` : ''}${sPct(b.eff)} für die Branche)</span>${b.mine ? ` – eingetragen: ${b.mine > 0 ? 'dafür' : 'dagegen'}` : ` <button type="button" class="btn small ghost" data-act="firmLobby" data-id="${esc(b.id)}" data-dir="${b.eff > 0 ? 1 : -1}">${b.eff > 0 ? 'Dafür werben' : 'Ausnahme erwirken'}</button>`}</li>`).join('')}</ul>` : '<p class="muted small">Im Parlament liegt gerade keine Vorlage, die eure Branche betrifft.</p>'}
    ${mine.length ? `<p class="small">Bisherige Einträge: ${mine.map((l) => `${esc(l.title)} (${l.dir > 0 ? 'dafür' : 'dagegen'})`).join(' · ')}</p>` : ''}
    <p class="muted small">Ansehen: ${int(f.reputation ?? 60)} von 100${f.scandals ? ` · ${int(f.scandals)} Skandal${f.scandals === 1 ? '' : 'e'}` : ''}</p>`);
}

/** Öffentliche Angaben: Analysten, Rang, Hinweise der Aufsicht */
function publicGovHtml(f) {
  if (f.status !== 'listed') return '';
  const cov = f.coverage;
  const ana = cov?.list?.length ? `<div class="scroll-x"><table class="firm-t"><thead><tr><th>Haus</th><th>Urteil</th><th class="num">Kursziel</th><th class="num">Potenzial</th></tr></thead><tbody>${cov.list.map((a) => `<tr><td data-l="Haus">${a.kind === 'rivale' ? player(a.by) : esc(a.by)}</td><td data-l="Urteil" class="${a.rating === 'Kaufen' ? 'up' : a.rating === 'Verkaufen' ? 'down' : ''}">${esc(a.rating)}</td><td data-l="Kursziel" class="num">${num(a.target)} €</td><td data-l="Potenzial" class="num">${sPct(a.up, 0)}</td></tr>`).join('')}</tbody></table></div>` : '';
  const an = f.listedInfo?.analysts;
  const cons = an && (an.buy || an.hold || an.sell) ? `<p class="small">Konsens aller Analysten (wie in der öffentlichen Unternehmensansicht): Kursziel <b>${num(an.target)} €</b> · ${int(an.buy)} Kaufen, ${int(an.hold)} Halten, ${int(an.sell)} Verkaufen.</p>` : '';
  const why = cov?.list?.length ? `${cons}${cov.why?.length ? `<p class="muted small">Begründung der Analysten (Stand ${esc(dayLbl(cov.day, { year: false }))}, Bonität aktuell): ${esc(cov.why.join(', '))}</p>` : ''}` : cons || emptyArt('chart', 'Die Analysten melden sich nach den nächsten Quartalszahlen.', { size: 'sm' });
  const notes = f.notices?.length ? `<h3 class="small">Hinweise der Börsenaufsicht</h3><ul class="small firm-dec">${f.notices.map((x) => `<li><span class="muted">${esc(dayLbl(x.day, { year: false }))}</span> <span class="down">${esc(x.text)}</span>${x.fine ? ` (Bußgeld ${mio(x.fine)})` : ''}</li>`).join('')}</ul>` : '';
  return card('firmAnalysts', 'Analysten &amp; Ansehen', `${ana}${why}
    <div class="kpis"><div><small>Unternehmer-Rangliste</small><b>${f.rank ? `Platz ${int(f.rank.rank)} von ${int(f.rank.of)}` : '–'}</b><small>${f.rank ? `${int(f.rank.score)} Punkte${f.rank.gap ? ` · ${int(f.rank.gap)} bis Platz ${int(f.rank.rank - 1)}${f.rank.ahead ? ` (${esc(f.rank.ahead.name)})` : ''}` : f.rank.rank === 1 ? ' · Spitze' : ''}` : ''}</small></div>
      <div><small>Wertsteigerung seit Börsengang</small><b>${sPct(f.tsr ?? 0)}</b><small>mit Dividenden</small></div>
      <div><small>Ansehen</small><b>${int(f.reputation ?? 60)}</b><small>von 100</small></div>
      <div><small>Glaubwürdigkeit</small><b>${esc(f.credibility?.text?.split(' – ')[0] ?? '–')}</b></div></div>
    ${notes}
    <button type="button" class="btn ghost small" data-act="view" data-view="fortschritt" data-tab="firmen">${icon('trophy', { size: 15 })} Zur Unternehmer-Rangliste</button>`);
}

/** Steckbrief: Beschreibung, Logo, Porträt, Inhaber */
function profileHtml(f) {
  const listed = f.status === 'listed';
  const canEdit = f.isFounder && f.status !== 'ipo' && f.status !== 'closed' && !f.ended;
  return card('firmProfile', 'Steckbrief &amp; Inhaber', `
    <div class="firm-title">${listed ? logo(f.symbol, { size: 48, name: f.name }) : markTile(f.symbol, f.name, { mark: f.mark, sector: f.sector }, 48)}
      <div><p class="muted small">${esc(f.sectorName)} · Sitz ${esc(f.hq)} · gegründet ${esc(Number.isFinite(f.foundedAt) ? date(f.foundedAt) : dayLbl(f.foundedDay, { year: false }))} · <span class="badge-s founder-badge">Gründer: ${esc(f.founder)}</span></p>
      <p>${esc(f.desc)}${canEdit ? ' <button type="button" class="btn ghost small" data-act="firmDescEdit">Beschreibung ändern</button>' : ''}</p>
      ${f.isFounder ? `<form id="firmDescForm" class="firm-form" data-draft${descOpen ? '' : ' hidden'}><div class="field"><label for="fdDesc">Kurzbeschreibung (20–240 Zeichen, ohne Kennzahlen – die setzt das Spiel)</label><textarea id="fdDesc" rows="2" maxlength="240">${esc(f.desc)}</textarea></div>
        <div class="row-actions"><button type="submit" class="btn buy small">Speichern</button><button type="button" class="btn ghost small" data-act="firmDescCancel">Verwerfen</button></div></form>` : ''}
      ${firmLogoCtlHtml(f)}
      ${listed ? `<button type="button" class="btn small" data-act="sym" data-sym="${esc(f.symbol)}">Zur Aktie ${esc(f.symbol)}</button> <button type="button" class="btn ghost small" data-prt="${esc(f.symbol)}">Firmenporträt</button>` : ''}</div></div>
    <div class="scroll-x"><table class="firm-t"><thead><tr><th>Name</th><th>Rolle</th><th class="num">Aktien</th><th class="num">Anteil</th><th class="num">Wert im Firmenmaßstab</th><th class="num">Wert im Depot</th></tr></thead><tbody>
      ${f.holders.map((h) => `<tr${h.me ? ' class="me"' : ''}><td data-l="Name">${player(h.name)}</td><td data-l="Rolle">${esc(h.role)}</td><td data-l="Aktien" class="num">${int(h.shares)}</td><td data-l="Anteil" class="num">${pct1(h.pct)}</td><td data-l="Wert im Firmenmaßstab" class="num">${f.scale ? mio(h.value * f.scale) : '–'}</td><td data-l="Wert im Depot" class="num">${dep(h.value)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">Maßstab 1 : ${int(f.scale ?? 1)}: Firmenbeträge stehen in €, Beteiligungen im Depot in Depot-€ – 1 Depot-€ entspricht ${mio(f.scale ?? 1)} in der Firma.</p>
    ${f.isFounder && f.status === 'startup' ? `<form class="inline-form" id="firmInviteForm"><label class="sr" for="fiName">Mitgründer einladen</label><input id="fiName" placeholder="Freund oder Clan-Mitglied einladen" autocomplete="off" minlength="3" maxlength="20"><button type="submit" class="btn">Einladen</button></form>
      ${f.invites.length ? `<p class="small muted">Offene Einladungen: ${f.invites.map((i) => esc(i.name)).join(', ')}</p>` : ''}<p class="muted small">Mitgründer steigen vor dem Börsengang zum Anteilswert je Aktie ein und unterliegen denselben Insiderregeln.</p>` : ''}
    <p class="muted small">Maßstab 1 : ${int(f.scale)} – Beteiligungswert = deine Aktien × ${listed ? 'Kurs (ohne Prognose-Aufschlag)' : `Anteilswert je Aktie (${num(f.mine?.share?.ps ?? f.valuation?.bps)} €)`} ÷ ${int(f.scale)}.${listed ? ` Haltefrist bis ${esc(dayLbl(f.listedInfo.lockUntil, { year: false }))}.` : ''}</p>
    ${!listed && f.mine?.share?.w ? `<p class="muted small" id="firmShareNote">Der Anteilswert folgt zu ${int((1 - f.mine.share.w) * 100)} % dem geschätzten Marktwert (Gewinne, Zinsen, Branche, Kursschwankung vergleichbarer Aktien) und zu ${int(f.mine.share.w * 100)} % dem Buchwert. Er kann also auch fallen.</p>` : ''}
    ${!listed && f.mine?.soft ? `<p class="muted small" id="firmSoftNote">${esc(softNote(f.mine.soft))}</p>` : ''}`);
}

/** Auszahlung beim Auflösen: der kleinere aus Buchwert und Anteilswert abzüglich 5 % (Server: firmvalue.closeTotal) */
const closePay = (f) => f?.mine?.share?.close ?? 0;
/** Gefahrenzone: Auflösen (Startup) bzw. Rückzug von der Börse – getrennt von allem anderen */
function dangerHtml(f) {
  if (!f.isFounder || f.ended) return '';
  const w = f.gov?.withdraw;
  if (f.status === 'startup') {
    const back = closePay(f);
    return card('firmDanger', 'Gefahrenzone', `<p class="small">Firma auflösen: Alle Inhaber erhalten den Buchwert ihrer Anteile, höchstens aber den Anteilswert, abzüglich 5 % Abwicklungskosten (für dich etwa ${dep(back)}). Kürzel und Logo werden frei. Das lässt sich nicht rückgängig machen.</p>
      <div class="row-actions"><button type="button" class="btn sell" data-act="firmDissolve">Firma auflösen …</button></div>`, { cls: 'firm-danger' });
  }
  if (f.status === 'listed' && w) {
    return card('firmDanger', 'Gefahrenzone', `<p class="small">Rückzug von der Börse: Der Streubesitz wird mit ${num(w.px)} € je Aktie abgefunden (10 % über dem Kurs). Den Aufschlag und 5 % Verfahrenskosten trägt die Gründergruppe; euch bleiben etwa ${dep(w.net)} (alle Gründer zusammen). Nur im Handelsfenster und wenn keine Ad-hoc-Meldung offen ist.</p>
      ${w.why ? `<p class="note small">${esc(w.why)}</p>` : ''}
      <div class="row-actions"><button type="button" class="btn sell" data-act="firmWithdraw"${w.why ? ' disabled' : ''}>Rückzug beantragen …</button></div>`, { cls: 'firm-danger' });
  }
  return '';
}

/** Bereich „Vorstand & Aufsicht“: Sitzung (mit Budget), Aufsicht & Inhaber, Verantwortung, Hauptversammlung und Kapitalmarkt (notiert) */
function vorstandHtml(f, v, k = 'sitzung') {
  if (k === 'aufsicht') { const sv = supervisoryHtml(f); return `${sv ? `<div class="grid2">${sv}</div>` : ''}${profileHtml(f)}${dangerHtml(f)}`; }
  if (k === 'verantwortung') return plusTabHtml(f, 'verantwortung');
  if (k === 'hv' && f.status === 'listed') return `<div class="grid2">${agmHtml(f, v)}${actCardHtml(f)}</div>${texteHtml(f, 'vorstand/hv')}`;
  if (k === 'kapitalmarkt' && f.status === 'listed') return kapitalmarktHtml(f, v);
  return `${offerHtml(f)}
    <div class="grid2">${boardHtml(f, v)}${ipoHtml(f, v)}${budgetHtml(f)}${lobbyHtml(f)}</div>`;
}

// ================================================================ Kapitalmarkt (nur notiert)
/** Auf einen Blick: Handelsfenster, Haltefrist, Ad-hoc-Kontingent, Hauptversammlung, Analysten, Aufsicht */
function marketGlanceHtml(f) {
  const w = f.window ?? {}, g = f.gov ?? {}, li = f.listedInfo ?? {};
  const day = S.market?.day ?? 0;
  const lock = Number.isFinite(li.lockUntil) && day < li.lockUntil;
  const agm = (f.info?.cal ?? []).find((x) => x.kind === 'agm');
  const cov = f.coverage?.list ?? [];
  const votes = {};
  for (const a of cov) votes[a.rating] = (votes[a.rating] ?? 0) + 1;
  const top = cov.length ? Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0] : null;
  const k = (label, val, small) => `<div><small>${esc(label)}</small><b>${val}</b><small>${small}</small></div>`;
  return card('firmMarketGlance', 'Kapitalmarkt auf einen Blick', `<div class="kpis firm-kpis">
    ${k('Handelsfenster', w.open ? '<span class="up">offen</span>' : 'geschlossen', w.open ? `noch ${int(Math.max(0, (w.max ?? 0) - (w.used ?? 0)))} Stück` : esc(w.why ?? 'öffnet nach den nächsten Zahlen'))}
    ${k('Haltefrist', lock ? `bis ${esc(dayLbl(li.lockUntil, { year: false }))}` : 'abgelaufen', lock ? `noch ${int(li.lockUntil - day)} ${plural(li.lockUntil - day, 'Handelstag', 'Handelstage')}` : 'Eigengeschäfte im Fenster möglich')}
    ${k('Ad-hoc-Kontingent', `${int(g.adhocLeft ?? 0)} frei`, 'Meldungen in diesem Quartal')}
    ${k('Hauptversammlung', g.agmOpen ? '<span class="up">läuft</span>' : agm ? esc(dayLbl(agm.day, { year: false })) : g.agmHeld ? 'getagt' : 'noch offen', agm ? inDays(agm.in) : g.agmHeld ? 'in dieser Saison' : 'Termin setzt die Börse')}
    ${k('Analysten', top ? esc(top) : '–', cov.length ? `${int(cov.length)} ${cov.length === 1 ? 'Haus' : 'Häuser'} · Kursziel Ø ${num(cov.reduce((a, x) => a + x.target, 0) / cov.length)} €` : 'nach den nächsten Zahlen')}
    ${k('Börsenaufsicht', f.notices?.length ? `<span class="down">${int(f.notices.length)} Hinweis${f.notices.length === 1 ? '' : 'e'}</span>` : '<span class="up">keine Hinweise</span>', f.notices?.[0] ? esc(dayLbl(f.notices[0].day, { year: false })) : 'bisher sauber')}
  </div>`);
}
/** Glaubwürdigkeit als Balken mit Verlauf je Quartal */
function credCardHtml(f) {
  const c = f.play?.cred;
  if (!c) return '';
  return card('firmCred', 'Glaubwürdigkeit des Vorstands', `${credBarHtml(c, { id: 'firmCredBar' })}
    <p class="small muted">${esc(f.credibility?.text ?? '')}</p>
    ${help('Die Glaubwürdigkeit sinkt, wenn Zahlen die Prognose oder eine Ad-hoc-Meldung nicht decken, und erholt sich langsam mit getroffenen Prognosen. Je höher sie ist, desto stärker glauben die Analysten euren Meldungen – und desto kleiner ist der Abschlag auf den Kurs.')}`);
}
function kapitalmarktHtml(f, v) {
  return `${marketGlanceHtml(f)}
    <div class="grid2">${adhocHtml(f, v)}${credCardHtml(f)}${callCardHtml(f)}${dealHtml(f, v)}</div>
    ${texteHtml(f, 'vorstand/kapitalmarkt')}
    ${publicGovHtml(f)}`;   // Hauptversammlung und Aktionärsanträge: eigener Unterreiter
}

// ================================================================ Finanzen und Berichte
function cashHtml(f) {
  const c = f.info?.cash, b = f.balance;
  if (!b) return '';
  const lev = b.lev;
  return `${card('firmCash', 'Kasse &amp; Bilanz', `<div class="kpis"><div><small>Kasse</small><b>${mio(b.cash)}</b>${c?.since != null ? trend(c.now, c.since) : ''}</div>
      <div><small>Eigenkapital</small><b>${mio(b.equity)}</b></div><div><small>Schulden</small><b>${mio(b.debt)}</b></div>
      <div><small>${(b.netDebt ?? 0) < 0 ? 'Nettokasse' : 'Nettoschulden'}</small><b>${mio(Math.abs(b.netDebt ?? 0))}</b>${lev != null && (b.netDebt ?? 0) > 0 ? `<small class="muted">${nm(lev, 1)} × EBITDA</small>` : ''}</div></div>
    ${cashRowsHtml(c, f.reports)}
    ${help('Gewinn und Verschuldungsziel wirken mit dem Quartalsbericht; Buchungen der Steuerung (Projekte, Standorte, Absicherungen …) sofort. Die ganze Rechnung je Quartal steht daneben unter „Kasse im Quartal“.')}`)}`;   // „Kasse im Quartal“ steht nur hier (Finanzen → Kasse & Liquidität), die Berichte verweisen darauf
}
function quartersHtml(f) {
  if (!f.quarters.length) return card('firmQuarters', 'Quartalszahlen', emptyArt('chart', `Die ersten Zahlen kommen ${(f.nextReportIn ?? 0) > 1 ? `in ${int(f.nextReportIn)} Handelstagen` : inDays(f.nextReportIn ?? 0)}.`, { size: 'sm' }));
  const ledger = f.quarters.some((q) => q.ledger);
  const spOf = (q) => (q.ledger || q.sp != null ? sMio(q.spx) : '–');
  return card('firmQuarters', 'Quartalszahlen', `<div class="scroll-x"><table class="firm-t firm-q"><thead><tr><th>Quartal</th><th class="num">${LBL.rev}</th><th class="num">Bereinigt</th><th class="num">${LBL.sp}</th><th class="num">${LBL.rep}</th><th class="num">bereinigt je Aktie</th><th class="num">Überraschung</th></tr></thead><tbody>
    ${[...f.quarters].reverse().map((q) => `<tr><td data-l="Quartal">${esc(q.label)}</td><td data-l="${LBL.rev}" class="num">${q.revenue != null ? `${num(q.revenue, 1)} Mio. €` : '–'}${q.revLed != null && q.revenue != null && Math.abs(q.revLed - q.revenue) >= 0.05 ? `<small class="block muted">gebucht ${num(q.revLed, 1)} Mio. €</small>` : ''}</td><td data-l="Bereinigt" class="num">${mio(q.op)}</td><td data-l="${LBL.sp}" class="num">${spOf(q)}</td><td data-l="${LBL.rep}" class="num"><b>${mio(q.profit)}</b></td><td data-l="bereinigt je Aktie" class="num">${nm(q.eps)} €</td><td data-l="Überraschung" class="num">${sPct(q.surprise)}</td></tr>`).join('')}
  </tbody></table></div>
  ${help(`${LBL.rep}: ${ledger ? 'das Ergebnis der GuV nach Steuern, mit Sondereffekten – dieselbe Zahl wie im Kopf, in der Gewinnbrücke und in der GuV' : 'bereinigtes Ergebnis plus Buchungen der Steuerung'}. Bereinigt: Gewinn je Aktie × Aktien beim Bericht; daran messen Konsens, Überraschung und Bewertung („bereinigt je Aktie“). ${LBL.sp} = berichtet minus bereinigt. ${LBL.rev}: der veröffentlichte Umsatz des Quartalsberichts, er folgt noch aus Gewinn und Marge${ledger ? '; „gebucht“ sind die Umsatzerlöse im Hauptbuch (GuV), bis zur Umstellung stehen beide da' : ''}. Die Beträge stehen fest, wie sie berichtet wurden – neue Aktien (Börsengang, Nachschuss) ändern alte Quartale nicht. Bei älteren Quartalen ohne festgeschriebene Werte steht „–“.`)}`);
}
function historyHtml(f) {
  if (!f.decisions.length) return '';
  const { shown, btn } = capList('dec', f.decisions, 6);
  return card('firmHistory', 'Beschlüsse &amp; Verlauf', `<ul class="small firm-dec">${shown.map((d) => `<li><span class="muted">${esc(dayLbl(d.day, { year: false }))}</span> ${esc(d.text)}</li>`).join('')}</ul>${btn}`, { cls: 'fm-list' });
}

/** Bereich „Finanzen“: Kasse & Liquidität, Ergebnis, Bilanz & Kapitalfluss, Finanzierung (Paket 2: statt einer langen Seite „Geld“) */
function finanzenHtml(f, v, k) {
  if (k === 'ergebnis') return `${dailyHtml(f)}${guvHtml(f)}${driversHtml(f)}`;
  if (k === 'bilanz') return `${bilanzHtml(f)}${kapitalflussHtml(f)}`;
  if (k === 'finanzierung') return `${inboundHtml(f)}${finCtlHtml(f, v)}`;
  return `<div class="grid2 fm-cash">${cashHtml(f)}${cashQuarterHtml(f)}</div>${liqHtml(f)}${kapitalCardHtml(f)}`;
}
/** Bereich „Wachstum & Berichte“: Quartalsberichte, Note & Verlauf, Wachstum, Ausland & Töchter, Chronik */
function berichteHtml(f, v, k) {
  const x = f.info ?? {};
  if (k === 'verlauf') return `<div class="grid2">${gradeHtml(f)}${coachHtml(x)}</div>${monthlyHtml(f)}<div class="grid2">${milesCardHtml(f)}${historyHtml(f)}</div>`;
  if (k === 'wachstum') return growthTabHtml(f);
  if (k === 'ausland') return `${plusTabHtml(f, 'ausland')}${secHtml('toechter', 'Töchter', plusTabHtml(f, 'toechter'))}`;
  if (k === 'chronik') return legacyAreaHtml(f);   // [Vermächtnis]
  return `${quartersHtml(f)}${texteHtml(f, 'berichte/quartale', { max: 4 })}${reportsHtml(f)}`;
}

// ================================================================ Darstellung
function areaHtml(f, v) {
  const a = curTab(), k = curSub();
  const top = a === 'uebersicht' ? '' : areaSceneHtml(f, `${a}/${k}`);   // Paket 3: Kopfbild des Bereichs (nur mit Foto)
  return top + areaBody(f, v, a, k);
}
function areaBody(f, v, a, k) {
  if (a === 'vorstand') return vorstandHtml(f, v, k);
  if (a === 'finanzen') return finanzenHtml(f, v, k);
  if (a === 'berichte') return berichteHtml(f, v, k);
  if (a === 'geschaeft' || a === 'personal') return tabHtml(f, v) || cockpitHtml(f, v);
  return cockpitHtml(f, v);
}
/** Ein Formularfeld der Seite ist gerade in Bearbeitung (offene Auswahlliste, Cursor im Feld)? */
const editing = (el) => { const a = document.activeElement; return !!a && el.contains(a) && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'submit' && a.type !== 'button' && a.type !== 'radio'; };

/** Ansicht mit Katalogen (lite-Antworten bekommen sie aus dem Zwischenspeicher) */
const withCat = (v) => (v && S.firmCatalog ? { ...S.firmCatalog, ...v, sectors: v.sectors ?? S.firmCatalog.sectors } : v);

function render(force = false) {
  const el = $('#v-gruender');
  if (!el) return;
  // nicht mitten in eine Eingabe hinein neu zeichnen (schließt sonst offene Auswahllisten) – nach dem Verlassen nachholen
  if (!force && el._html && editing(el)) { el._later = true; return; }
  el._later = false;
  document.body.classList.toggle('firm-own', !!S.firmView?.firm);
  if (!loggedIn()) { patch(el, '<div class="page"><div class="card"><div class="body"><p>Bitte anmelden, um eine Firma zu gründen.</p></div></div></div>'); return; }
  const v = withCat(S.firmView);
  if (!v || !v.catalog) { patch(el, `<div class="page">${skelHtml('page', { label: 'Deine Firma wird geladen …' })}</div>`); return; }
  if (!v.enabled && !v.firm) { patch(el, `<div class="page"><div class="card"><div class="body"><p>Gründungen sind derzeit abgeschaltet.</p></div></div>${teaserHtml(v)}</div>`); return; }
  const f = v.firm;
  setLevelE(f?.levelE);
  fitTab(f);   // Bereich/Unterreiter, die diese Firma nicht hat, auf sichtbare stellen
  const html = f
    ? `<div class="page firm-page" data-area="${esc(curTab())}"${curSub() ? ` data-sub="${esc(curSub())}"` : ''}>${headHtml(f)}${invitesHtml(v)}<div class="firm-area" id="firmArea-${esc(curTab())}">${areaHtml(f, v)}</div></div>`
    : `<div class="page">${invitesHtml(v)}${playerLegacyHtml(v)}${foundHtml(v)}${teaserHtml(v)}</div>`;
  // geänderte Felder merken (morph lässt getippte Werte stehen; Auswahllisten setzen wir zurück)
  const keep = new Map();
  for (const id of el._dirty ?? []) { const i = el.querySelector(`#${CSS.escape(id)}`); if (i) keep.set(id, i.value); }
  patch(el, html, { morph: true });
  fitTabs(...el.querySelectorAll('.firm-tabs, .firm-subtabs'));
  if (f) depthAfter(f);
  for (const [id, val] of keep) { const i = el.querySelector(`#${CSS.escape(id)}`); if (i && id !== 'ffSector' && !i.disabled && i.value !== val) i.value = val; }
  draftRestore(el);
  if (!f) previewFound();
  if (f && curTab() === 'vorstand' && curSub() === 'sitzung') boardDiff();
  if (f && curTab() === 'vorstand' && curSub() === 'kapitalmarkt') adhocCheck();
  toastRecent(f);
}

/** Neue Ereignisse („Zuletzt passiert“) einmal als Hinweis zeigen */
function toastRecent(f) {
  const r = f?.info?.recent?.[0];
  if (!r) return;
  const seen = store.get('firmSeen', null);
  if (seen == null) { store.set('firmSeen', r.id); return; }
  if (seen === r.id) return;
  store.set('firmSeen', r.id);
  const fresh = [];
  for (const x of f.info.recent) { if (x.id === seen) break; fresh.push(x); }
  for (const x of fresh.slice(0, 2).reverse()) toast(`${x.title}: ${x.text}`, x.tone === 'bad' ? 'err' : 'ok');
}

/** geänderte Felder merken; erst nach erfolgreichem Absenden gilt wieder der Stand vom Server */
function trackEdits(el) {
  if (!el || el._track) return;
  el._track = true;
  el._dirty = new Set();
  const mark = (e) => {
    const t = e.target;
    if (t?.id && /^(SELECT|INPUT|TEXTAREA)$/.test(t.tagName) && t.type !== 'radio') el._dirty.add(t.id);
    const form = t?.closest?.('form');
    if (form?.hasAttribute('data-draft')) draftSave(form);
    if (form?.id === 'firmFoundForm') { previewFound(); t.closest('.field')?.querySelector('.field-err')?.replaceChildren(); }
    if (form?.id === 'firmBoardForm') boardDiff();
    if (form?.id === 'firmAdhocForm') adhocCheck();
  };
  el.addEventListener('input', mark);
  el.addEventListener('change', mark);
  el.addEventListener('focusout', () => setTimeout(() => { if (el._later && !editing(el)) render(); }, 250));
}
/** Formular erfolgreich: Merker und Entwurf zurücksetzen */
function formDone(form) {
  const el = $('#v-gruender');
  if (!form) return;
  for (const c of form.elements ?? []) if (c.id) el?._dirty?.delete(c.id);
  if (form.id) draftDrop(form.id);
}
/** Fehler am Feld zeigen (statt nur als Hinweis oben) */
function fieldError(id, msg) {
  const x = $(`#${id}`), box = $(`#${id}Err`);
  if (box) box.textContent = msg;
  x?.setAttribute('aria-invalid', 'true');
  x?.focus();
}

// ================================================================ Laden (nur eine Anfrage gleichzeitig, schlanke Antworten)
let busy = null, again = false, lastLoad = 0;
async function loadCatalog() {
  if (S.firmCatalog) return;
  const c = store.get('firmCatalog', null);
  if (c?.rev && c.v === 2) S.firmCatalog = c;
  try {
    const r = await request('firmCatalog');
    if (r.firmCatalog && r.firmCatalog.rev !== S.firmCatalog?.rev) { S.firmCatalog = { ...r.firmCatalog, v: 2 }; store.set('firmCatalog', S.firmCatalog); }
  } catch { /* alte Fassung bleibt */ }
}
async function load() {
  if (!loggedIn()) { render(); return; }
  if (busy) { again = true; return busy; }
  busy = (async () => {
    try {
      await loadCatalog();
      const r = await request('firmView', { lite: true, rev: S.firmView?.rev ?? null });
      lastLoad = Date.now();
      if (!r.firm?.same) { S.firmView = r.firm; changed('firm'); }
    } catch (e) { toast(e.message, 'err'); }
  })();
  await busy;
  busy = null;
  if (again) { again = false; return load(); }
}
const loadSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(() => { if (S.view === 'gruender') load(); }, 300); }; })();

/** Reicht das Quartalsbudget nicht, meldet der Server „Quartalsbudget reicht nicht …“: Überziehen nur mit Zustimmung
 *  und gegen Aufschlag – dann dieselbe Aktion noch einmal mit {over: true}. Formulare lesen ihre Werte vorher. */
const OVER_RE = /^Quartalsbudget reicht nicht/;
async function run(type, data, msg, form = null) {
  try {
    const before = S.firmView?.firm?.play?.budget?.used ?? null;
    const r = await request(type, { ...data, lite: true });
    if (r.firm && !r.firm.same) { S.firmView = r.firm; }
    if (form) formDone(form);
    changed('firm');
    if (msg) {
      // sprechende Bestätigung: was ist passiert – und was bleibt im Budget, wenn die Aktion davon zehrt
      const b = S.firmView?.firm?.play?.budget;
      const spent = b && before != null ? b.used - before : 0;
      const tail = spent > 0 ? ` Investitionsbudget: ${mio(spent)} verbucht, ${b.used > b.limit ? `${mio(b.used - b.limit)} überzogen` : `noch ${mio(b.free)} frei`}.` : '';
      toast(`${typeof msg === 'function' ? msg(r) : msg}${tail}`, 'ok');
    }
    request('portfolio').then((p) => { S.portfolio = p.portfolio; changed('portfolio'); }).catch(() => {});
    return r;
  } catch (e) {
    if (OVER_RE.test(e.message) && !data?.over) {
      const b = S.firmView?.firm?.play?.budget;
      const html = `<p>${esc(e.message)}</p>${b ? `<p class="small muted">Rahmen dieses Quartals ${mio(b.limit)}, verbraucht ${mio(b.used)}. Überziehen steht öffentlich im Verlauf, kostet ${int((b.feeK ?? 0.25) * 100)} % Aufschlag auf den überzogenen Teil${S.firmView?.firm?.status === 'listed' ? ', etwas Ansehen' : ''} und drückt die Quartalsnote.</p>` : ''}`;
      if (await ask({ title: 'Budget überschreiten?', html, ok: 'Überschreiten und bezahlen', cancel: 'Im Budget bleiben', danger: true })) return run(type, { ...data, over: true }, msg, form);
      return null;
    }
    toast(e.message, 'err');
    return null;
  }
}

/** Quelle für das Logo eines Startups (noch nicht in der Marktliste) */
export function firmLogoSource(sym) {
  const x = S.firmView?.firms?.find((f) => f.symbol === sym) ?? S.firmRanking?.firms?.find((f) => f.symbol === sym);
  return x ? { name: x.name, sector: x.sector, mark: x.mark } : null;
}

const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
/** Abschnitt einer alten Adresse anspringen (z. B. „Marke“ im Unterreiter „Kunden & Vertrieb“) */
const ANCHOR_ID = { kapitalbindung: 'firmWc', zukaeufe: 'firmBuyCard' };   // Abschnitte, die eine einzelne Karte sind
function jumpAnchor() {
  const a = takeAnchor();
  const el = a ? document.getElementById(`fsec-${a}`) ?? document.getElementById(ANCHOR_ID[a] ?? '') : null;
  if (el) el.scrollIntoView?.({ block: 'start', behavior: smooth() });
  return !!el;
}
/** Adresse auf den aufgelösten Pfad umschreiben (alte Adressen leiten so sichtbar weiter) */
function syncHash({ push = false } = {}) {
  const p = tabPath();
  const h = `#gruender${p ? `/${p}` : ''}`;
  if (location.hash === h) return;
  const st = { ...(history.state ?? {}), view: 'gruender', area: p };
  if (push) history.pushState(st, '', h); else history.replaceState(st, '', h);
}
/** Bereich öffnen (Adresse mitführen, ohne Sprung nach oben); nav: aus der Bereichsleiste (zuletzt gewählter Unterreiter) */
function goArea(area, { push = true, nav = false } = {}) {
  if (!area || !setTab(area, { nav })) setTab('uebersicht');
  fitTab(S.firmView?.firm);
  syncHash({ push });
  render(true);
  if (jumpAnchor()) return;
  const top = $('#v-gruender .firm-area');
  const bar = $('#firmTop');
  if (top && bar) {
    const y = top.getBoundingClientRect().top + window.scrollY - bar.offsetHeight - 8;
    if (window.scrollY > y) window.scrollTo?.({ top: Math.max(0, y), behavior: smooth() });
  }
}
export function firmArea(area) { if (area != null) setTab(area || 'uebersicht'); }

// ================================================================ Ereignisse (Tabelle statt if/else-Ketten)
const CLICK = {
  firmGo: (a) => {
    goArea(a.dataset.area);
    // Sprungziel im Bereich (z. B. Tageszahlen unter Finanzen → Ergebnis)
    const el = a.dataset.scroll ? document.getElementById(a.dataset.scroll) : null;
    if (el) el.scrollIntoView?.({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  },
  firmSixOk: () => { store.set('firmSixSeen', true); render(true); },
  firmMore: (a) => { const k = a.dataset.k; if (moreOpen.has(k)) moreOpen.delete(k); else moreOpen.add(k); render(true); },
  firmStep: (a) => {
    const to = Number(a.dataset.step);
    if (to > fstep) {
      if (fstep === 1 && ($('#ffName')?.value.trim().length ?? 0) < 3) { fieldError('ffName', 'Bitte einen Namen mit mindestens 3 Zeichen.'); return; }
      if (fstep === 2 && to === 3 && ($('#ffDesc')?.value.trim().length ?? 0) < 20) { fieldError('ffDesc', 'Bitte mindestens 20 Zeichen beschreiben.'); return; }
    }
    fstep = Math.max(1, Math.min(3, to));
    const form = $('#firmFoundForm');
    if (form) { const d = draftGet(form.id) ?? {}; d._step = fstep; draftSet(form.id, d); }
    render(true);
    $(`#firmFoundForm [data-step="${fstep}"] input, #firmFoundForm [data-step="${fstep}"] select, #firmFoundForm [data-step="${fstep}"] textarea`)?.focus();
  },
  firmDescEdit: () => { descOpen = true; const fm = $('#firmDescForm'); if (fm) { fm.hidden = false; $('#fdDesc')?.focus(); } },
  firmDescCancel: () => { descOpen = false; draftDrop('firmDescForm'); const fm = $('#firmDescForm'); if (fm) fm.hidden = true; },
  firmDecline: (a) => run('firmDecline', { id: a.dataset.id }, 'Einladung abgelehnt.'),
  firmRec: async (a) => {
    const rec = a.dataset.rec;
    if (await ask({ title: rec === 'annehmen' ? 'Annahme empfehlen?' : 'Ablehnung empfehlen?', text: 'Die Empfehlung des Vorstands wird veröffentlicht und lässt sich nicht mehr ändern.', ok: rec === 'annehmen' ? 'Annahme empfehlen' : 'Ablehnung empfehlen', cancel: 'Noch nicht' })) run('firmOffer', { rec }, 'Empfehlung veröffentlicht.');
  },
  firmTender: (a) => { const on = a.dataset.on === '1'; run('firmOffer', { tender: on }, on ? 'Anteile angedient – bei Erfolg erhältst du den Angebotspreis.' : 'Andienung zurückgezogen.'); },
  firmLobby: async (a) => {
    const cost = S.firmView?.firm?.gov?.lobbyCost ?? S.firmView?.firm?.lobbyCost;
    if (await ask({ title: 'Lobbyarbeit eintragen?', text: `Kostet ${cost ? mio(cost) : '0,4 % des Eigenkapitals'} aus der Firmenkasse und Ansehen, steht öffentlich im Lobbyregister und kann einen Skandal auslösen.`, ok: 'Eintragen', cancel: 'Lieber nicht' })) run('firmLobby', { id: a.dataset.id, dir: Number(a.dataset.dir) }, 'Im Lobbyregister eingetragen.');
  },
  firmWithdraw: async () => {
    const w = S.firmView?.firm?.gov?.withdraw;
    if (w && await ask({ title: 'Rückzug von der Börse?', text: `Der Streubesitz wird mit ${num(w.px)} € je Aktie abgefunden; der Gründergruppe bleiben etwa ${dep(w.net)}. Die Firma endet damit.`, ok: 'Rückzug beantragen', cancel: 'An der Börse bleiben', danger: true, typed: 'RÜCKZUG' })) run('firmWithdraw', { confirm: true }, 'Rückzug vollzogen – die Auszahlung liegt im Depot.');
  },
  firmDissolve: async () => {
    const f = S.firmView?.firm;
    if (await ask({ title: 'Firma auflösen?', text: `Alle Inhaber erhalten den Buchwert ihrer Anteile, höchstens aber den Anteilswert, abzüglich 5 % Abwicklungskosten – für dich etwa ${dep(closePay(f))}. Kürzel und Logo werden frei.`, ok: 'Endgültig auflösen', cancel: 'Firma behalten', danger: true, typed: 'AUFLÖSEN' })) run('firmDissolve', { confirm: true }, 'Firma aufgelöst – die Auszahlung liegt im Depot.');
  },
};
const SUBMIT = {
  firmFoundForm: async (t) => {
    const mark = t.querySelector('input[name=firmMark]:checked')?.value ?? null;
    // alle Angaben vor der Rückfrage lesen – ein Neuzeichnen im Hintergrund darf nichts zurücksetzen
    const data = {
      name: $('#ffName').value.trim(), legal: $('#ffLegal').value, sector: $('#ffSector').value, hq: $('#ffHq').value, region: $('#ffRegion')?.value ?? null,
      desc: $('#ffDesc').value.trim(), mark, capital: Number($('#ffCap').value),
      levers: { price: $('#ffPrice').value, invest: $('#ffInvest').value, focus: $('#ffFocus').value, debt: $('#ffDebt').value },
    };
    if (data.name.length < 3) { fstep = 1; render(true); fieldError('ffName', 'Bitte einen Namen mit mindestens 3 Zeichen.'); return; }
    if (data.desc.length < 20) { fstep = 2; render(true); fieldError('ffDesc', 'Bitte mindestens 20 Zeichen beschreiben.'); return; }
    const scale = S.firmView?.rules?.scale ?? 1;
    if (!(await ask({ title: `${data.name} ${data.legal} gründen?`, text: `${dep(data.capital)} gehen aus deinem Depot in die Firma (${mio(data.capital * scale)} Firmenkapital). Bis zum Börsengang kommst du nur durch Auflösen (5 % Abwicklungskosten) wieder an das Geld.`, ok: 'Firma gründen', cancel: 'Zurück zum Formular' }))) return;
    try {
      const r = await request('firmFound', { ...data, lite: true });
      S.firmView = r.firm; formDone(t); draft = { sector: null, mark: null }; fstep = 1; setTab('uebersicht');
      changed('firm'); toast(`${r.firm?.firm?.name ?? 'Firma'} gegründet – willkommen im Handelsregister!`, 'ok'); uploadFoundLogo();
    } catch (e) {
      const m = e.message;
      if (/Name/.test(m)) { fstep = 1; render(true); fieldError('ffName', m); } else if (/Beschreibung|Kurzbeschreibung|Text/.test(m)) { fstep = 2; render(true); fieldError('ffDesc', m); } else if (/€|Einlage|Mindestkapital|Höchstens/.test(m)) { fstep = 3; render(true); fieldError('ffCap', m); } else toast(m, 'err');
    }
  },
  firmDescForm: async (t) => { if (await run('firmDesc', { desc: $('#fdDesc').value.trim() }, 'Beschreibung geändert.', t)) { descOpen = false; render(true); } },
  firmBoardForm: async (t) => {
    const el = t.elements;
    const d = { price: el.fb_price?.value, invest: el.fb_invest?.value, focus: el.fb_focus?.value, debt: el.fb_debt?.value };
    if (el.fb_expand?.value) d.expand = el.fb_expand.value;
    if (el.fb_payout) { d.payout = Number(el.fb_payout.value); d.guidance = el.fb_guidance.value; d.capital = el.fb_capital.value; }
    const diff = boardDiff();
    const listed = S.firmView?.firm?.status === 'listed';
    const html = `${diff.length ? `<ul class="small">${diff.map((x) => `<li>${esc(x.t)}: ${esc(x.from || '–')} → <b>${esc(x.to)}</b></li>`).join('')}</ul>` : '<p>Der bisherige Kurs bleibt unverändert.</p>'}<p class="small muted">Die Wirkung zeigt sich verzögert in den nächsten Quartalszahlen.${listed ? ' Der Beschluss ist öffentlich und schließt das Handelsfenster für Eigengeschäfte bis zu den nächsten Zahlen.' : ''}</p>`;
    if (await ask({ title: diff.length ? `${diff.length} Änderung${diff.length === 1 ? '' : 'en'} beschließen?` : 'Kurs unverändert beschließen?', html, ok: 'Beschließen', cancel: 'Weiter überlegen' })) run('firmDecide', d, 'Beschlossen – die Wirkung zeigt sich in den nächsten Quartalszahlen.', t);
  },
  firmIpoForm: async (t) => {
    const float = Number($('#fiFloat').value), payout = Number($('#fiPayout').value);
    const f = S.firmView?.firm;
    const e = ipoEstimate(f, float);
    const html = `<div class="firm-ipo-dlg">${art('bell', { cls: 'firm-ipo-art', label: '' })}<dl class="fi-cash">
      <div><dt>Neue Aktien (Streubesitz ${int(float * 100)} %)</dt><dd class="num">${int(e.offered)}</dd></div>
      <div><dt>Erwartete Preisspanne</dt><dd class="num">etwa ${num(e.lo)}–${num(e.hi)} €</dd></div>
      <div><dt>Erlös für die Firmenkasse</dt><dd class="num">etwa ${mio(e.procLo)}–${mio(e.procHi)}</dd></div>
      <div><dt>Börsenwert danach</dt><dd class="num">etwa ${mio(e.vLo)}–${mio(e.vHi)}</dd></div>
      <div><dt>Dein Anteil danach</dt><dd class="num">${pct1(e.minePct)}</dd></div></dl></div>
      <p class="small muted">Die genaue Spanne legt die Emissionsbank fest. Danach gelten für euch eine Haltefrist (${int(S.firmView?.rules?.lockDays)} Handelstage) und die Insiderregeln; die Dividendenquote danach: ${int(payout * 100)} %.</p>`;
    if (await ask({ title: 'Börsengang beantragen?', html, ok: 'Börsengang beantragen', cancel: 'Noch warten' })) run('firmIpo', { float, payout }, 'Börsengang angekündigt – die Zeichnung läuft.', t);
  },
  firmDealForm: async (t, e) => {
    const side = e.submitter?.dataset.side ?? 'sell';
    const qty = Number($('#fdQty').value);
    const w = S.firmView?.firm?.window, sc = S.firmView?.firm?.scale ?? 1;
    const px = side === 'sell' ? w?.sellPx : w?.buyPx;
    if (await ask({ title: side === 'sell' ? 'Anteile verkaufen?' : 'Anteile zukaufen?', text: `${int(qty)} Aktien zu ${num(px)} € – etwa ${dep((qty * px) / sc)}. Das Geschäft wird als Directors' Dealing mit deinem Namen veröffentlicht.`, ok: side === 'sell' ? 'Verkaufen' : 'Zukaufen', cancel: 'Zurück' })) run('firmDeal', { side, qty }, 'Eigengeschäft ausgeführt und veröffentlicht.', t);
  },
  firmAdhocForm: async (t) => {
    const kind = $('#faKind').value, size = $('#faSize').value;
    if (!kind) { fieldError('faKind', 'Bitte einen Baustein wählen.'); return; }
    if (!size) { fieldError('faSize', 'Bitte die Auswirkung wählen.'); return; }
    const c = S.firmView?.catalog ?? S.firmCatalog?.catalog;
    const lbl = c?.adhoc?.find((x) => x.id === kind)?.label ?? kind, sz = c?.adhocSize?.find((x) => x.id === size)?.label ?? size;
    const warn = $('#faWarn')?.textContent;
    if (await ask({ title: `Ad-hoc-Meldung „${lbl}, ${sz}“ veröffentlichen?`, text: `${warn ? `${warn} ` : ''}Die Meldung ist sofort öffentlich. Decken die nächsten Quartalszahlen sie nicht, sinkt die Glaubwürdigkeit und die Börsenaufsicht meldet sich.`, ok: 'Veröffentlichen', cancel: 'Nicht melden', danger: !!warn })) run('firmAdhoc', { kind, size }, 'Ad-hoc-Meldung veröffentlicht.', t);
  },
  firmAgmForm: async (t, e) => {
    const convene = e.submitter?.dataset.convene === '1';
    const d = { dividend: Number($('#fgDiv').value), capital: Number($('#fgCap').value), split: Number($('#fgSplit').value), pay: Number($('#fgPay').value) || 0, convene };
    const sc = S.firmView?.firm?.scale ?? 1;
    if (!convene || await ask({ title: 'Hauptversammlung jetzt einberufen?', text: `Die Tagesordnung wird sofort veröffentlicht; abgestimmt wird zum Ende des nächsten Abendhandels.${d.pay ? ` Vergütung: ${dep(d.pay)} (${mio(d.pay * sc)} aus der Firmenkasse).` : ''}`, ok: 'Jetzt einberufen', cancel: 'Termin abwarten' })) run('firmAgm', d, convene ? 'Hauptversammlung einberufen.' : 'Anträge gespeichert – sie stehen auf der nächsten Hauptversammlung.', t);
  },
  firmInviteForm: async (t) => { const name = $('#fiName').value.trim(); if (name && await run('firmInvite', { name }, `Einladung an ${name} gesendet.`, t)) $('#fiName').value = ''; },
};

export function initFirm() {
  document.addEventListener('change', (e) => {
    if (e.target.id === 'ffSector') { draft.sector = e.target.value; draft.mark = null; draftSave(e.target.form); render(true); previewFound(); }
    else if (e.target.name === 'firmMark') { draft.mark = e.target.value; previewFound(); }
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    const fn = a && CLICK[a.dataset.act];
    if (fn) fn(a, e);
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.classList.contains('firm-join')) {
      e.preventDefault();
      const amount = Number(t.querySelector('input').value);
      run('firmJoin', { id: t.dataset.id, amount }, 'Du bist jetzt Mitgründer.', t);
      return;
    }
    const fn = SUBMIT[t.id];
    if (!fn) return;
    e.preventDefault();
    await fn(t, e);
  });
  const reloadCompany = () => import('./trade.js').then((m) => m.loadCompany()).catch(() => {});
  initFirmCtl({ run, render, reloadCompany, goArea });
  initFirmPub();
  initFirmDepth({ run });
  initFirmRoles({ run });   // Lieferkette Stufe 4: Zuständigkeiten, Handel mit Spielerfirmen
  initFirmPlus({ run });   // [Paket Strategie]
  initFirmPersonal({ run });   // Paket 5
  initFirmGrowth({ run });   // Wachstum über Saisons
  initFirmLegacy({ run });   // [Vermächtnis]
  initFirmNet({ run });   // Mentoring, Wirtschaftsrat
  initFirmInfo({ run, render, reloadCompany });
  initFirmP1({ run, reloadCompany });   // Paket 1
  initFirmScene({ render: () => { if (S.view === 'gruender') render(); } });   // Paket 3: Firmenszenen
  sub('firm', () => { if (S.view === 'gruender') render(); });
  sub('profile', () => { if (S.view === 'gruender') loadSoon(); });
  // Anstöße: neue Firmenmeldung im Posteingang (nur eine neue, nicht jede Änderung) und die Server-Nachricht „firmRev“
  let topId = null;
  sub('inbox', () => {
    const it = S.inbox?.items?.[0];
    if (!it || it.id === topId) return;
    topId = it.id;
    if (['firm', 'firmdue'].includes(it.kind) && !it.read) loadSoon();
  });
  on('firmRev', () => loadSoon());
  // Rückfall, falls eine Nachricht verloren geht: selten nachfragen (die Antwort ist meist {same})
  setInterval(() => { if (S.view === 'gruender' && document.visibilityState === 'visible' && Date.now() - lastLoad > 55_000) load(); }, 60_000);
  try { const d = draftGet('firmFoundForm'); if (d?._step) fstep = d._step; } catch { /* egal */ }
}

export function showFirm(area = null) {
  if (area != null && !setTab(area || 'uebersicht')) setTab('uebersicht');
  trackEdits($('#v-gruender'));
  render(true);
  if (area != null && S.view === 'gruender') { syncHash(); jumpAnchor(); }   // alte Adresse (#gruender/geld …) auf den neuen Pfad umschreiben
  load();
}
