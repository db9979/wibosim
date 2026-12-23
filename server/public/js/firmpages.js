// Meine Firma: die zwölf Seiten hinter dem Cockpit. Jede Seite: Kopf (Satz mit Zahl, Bild oder Diagramm, eine Aktion), dann
// was gerade zu entscheiden ist, dann Klappen je Thema mit dem Stand in der Zeile. Inhalt und Formulare kommen aus den
// Kartenmodulen, die Bausteine aus firmfold.js, Aufteilung und Adressen aus firmareas.js. C: Karten aus firm.js.
import { esc, int, num, plural } from './util.js';
import { mio, sMio, dep, pct, sPct } from './firmfmt.js';
import { fold, group, dueGroup, lead, bars, columns, range, cycle, goBtn } from './firmfold.js';
import { dayLbl } from './days.js';
import { orgChartHtml } from './art/pplui.js';
import { projectsHtml, crisisHtml, tendersHtml, energyHtml, staffHtml, sitesHtml, resHtml, preFinanceHtml, hedgeHtml, subsidyHtml, bondsHtml, partnerHtml, competitionHtml, boardHtml as votesHtml, brandHtml, idayHtml } from './firmctl.js';
import { PHASES, phaseNo, productBodyHtml, productsHelpHtml, shareCard, keysCardHtml, candsCardHtml, payCardHtml, buyTabHtml, inboundHtml, milesCardHtml } from './firmdepth.js';
import { productPicHtml } from './firmscene.js';
import { scDecs, scLogHtml, einkaufParts } from './firmsc.js';
import { logistikParts, kapitalCardHtml } from './firmlog.js';
import { vertriebParts } from './firmsales.js';
import { patentParts, clientParts, callCardHtml, actCardHtml } from './firmpaket1.js';
import { esgHtml, umbauHtml, reportHtml, laborHtml, councilHtml, marketsHtml, countriesHtml, groupHtml, subsHtml } from './firmplus.js';
import { tierHtml, indexHtml, themeHtml, longStartHtml, longProjHtml } from './firmgrowth.js';
import { councilHint, mentorHtml, supplyHtml } from './firmnet.js';
import { anlassHtml, bankHtml, dueTxt } from './firmrisk.js';
import { rolesCardHtml, b2bCardHtml } from './firmroles.js';
import { hrCardHtml, arCardHtml, goCardHtml } from './firmpersonal.js';
import { tradHtml, saleHtml, divHtml, chronHtml } from './firmlegacy.js';
import { dailyParts } from './firmdaily.js';
import { reportParts, cashQuarterHtml, coachHtml, monthlyHtml, pressHtml } from './firminfo.js';
import { budgetHtml, gradeHtml } from './firmloop.js';
import { liqHtml, guvHtml, driversHtml, bilanzHtml, kapitalflussHtml } from './firmbilanz.js';
import { flowSentence, flowChart } from './firmcockpit.js';
import { texteHtml } from './firmtexte.js';

const tage = (d) => (d == null ? '' : d <= 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} Tagen`);
const frist = (d) => (d == null ? 'offen' : d <= 0 ? 'Frist heute' : d === 1 ? 'Frist morgen' : `noch ${int(d)} Tage`);
const pc = (x, d = 0) => (Number.isFinite(x) ? `${num(x * 100, d)} %` : '–');
const nOf = (n, one, many) => `${int(n)} ${plural(n, one, many)}`;
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const body = (id, title, html) => (html ? `<div class="card" id="${id}"><h2 class="card-h">${title}</h2><div class="body">${html}</div></div>` : '');
/** Zeilen einer Seite: Kopf, offene Entscheidungen, Handlungsbedarf, Gruppen */
const page = (head, main, groups) => `${head}${main}${dueGroup(groups.map((g) => g.list.map((x) => (x?.on && g.id ? { ...x, html: x.html.replace('<details ', `<details data-in="${g.id}" `) } : x))), { shut: !!main })}${groups.map((g) => group(g.t, g.list, { id: g.id })).join('')}`;

/** Entscheidungen der Lieferkette: die erste offen zum Vergleichen, die übrigen als Klappe mit Frist; id: Sprungziel */
function decBlock(list, id) {
  if (!list.length) return '';
  const [a, ...rest] = list;
  return `<section class="card sx-dec" id="fsec-${id}"><div class="sx-dec-h"><div><small>Jetzt entscheiden</small><h2>${esc(a.title)}</h2></div><span class="ck-due${a.left != null && a.left <= 0 ? ' soon' : ''}">${esc(a.due)}</span></div>${a.html}
    ${rest.length ? `<div class="sx-l">${rest.map((x) => fold(`dec-${x.id}`, x.html, { title: esc(x.title), alert: x.due }).html.replace(' open>', '>')).join('')}</div>` : ''}</section>`;
}

// ================================================================ Vorstand & Aufsicht
const LEV = { price: 'Preise', invest: 'Investieren', focus: 'Ausrichtung', debt: 'Schulden' };
function sitzung(f, v, C) {
  const b = f.play?.budget, listed = f.status === 'listed', open = f.board?.open && !['ipo', 'closed'].includes(f.status);
  const c = v.catalog ?? {}, lbl = (k) => c[k]?.find?.((x) => x.id === f.levers?.[k])?.label;
  const ready = f.status === 'startup' && C.ipoReady(f, v), props = (f.p1?.act?.props ?? []).filter((p) => p.status === 'offen');
  const say = f.status === 'ipo' ? `Die Zeichnung läuft: <b>${num(f.ipo?.lo)} bis ${num(f.ipo?.hi)} €</b> je Aktie.`
    : open ? `Die Vorstandssitzung ist offen${b ? `, <b>${mio(b.free)}</b> Budget sind frei` : ''}.` : `Der Kurs steht${b ? `, <b>${mio(b.free)}</b> Budget sind frei` : ''}.`;
  const sub = f.status === 'ipo' ? 'Danach ist die Firma an der Börse.' : `Quartalszahlen ${tage(f.nextReportIn)}.${open && !f.isFounder ? ' Entscheiden kann nur der Gründer.' : ''}`;
  const board = C.boardHtml(f, v);
  const main = `${C.offerHtml(f)}${open && f.isFounder ? board : ''}`;
  const ipo = C.ipoHtml(f, v);
  return page(lead({ say, sub, pic: b ? budgetHtml(f, { compact: true }) : '', facts: open && f.isFounder ? [] : Object.entries(LEV).map(([k, t]) => [t, esc(lbl(k) ?? '–')]) }), main, [
    { t: '', list: [
      open && f.isFounder ? null : fold('sitzung', board, { st: open ? 'offen' : 'erst nach den nächsten Zahlen' }),
      fold('boersengang', ipo, { alert: ready ? 'bereit' : '', open: f.status === 'ipo' }),
      fold('hv', C.agmHtml(f, v), { alert: f.gov?.agmOpen ? 'Abstimmung läuft' : '' }),
      listed ? fold('antraege', actCardHtml(f), { st: props.length ? '' : 'keine', alert: props.length ? nOf(props.length, 'Antrag', 'Anträge') : '' }) : null,
      fold('budget', budgetHtml(f), { st: b ? `${mio(b.used)} von ${mio(b.limit)}` : '', alert: b?.over > 0 ? 'überzogen' : '' }),
      fold('lobby', C.lobbyHtml(f), { st: f.lobbyBills?.length ? nOf(f.lobbyBills.length, 'Vorlage', 'Vorlagen') : 'keine Vorlage' }),
      fold('texte', texteHtml(f, 'vorstand/hv'), { st: 'Rede zur Hauptversammlung' }),
    ] }]);
}
function aufsicht(f, v, C) {
  const listed = f.status === 'listed', g = f.gov ?? {}, w = f.window ?? {}, li = f.listedInfo ?? {}, e = f.plus?.esg, call = f.p1?.call;
  const cov = f.coverage?.list ?? [], tgt = li.analysts?.target ?? (cov.length ? cov.reduce((a, x) => a + x.target, 0) / cov.length : null);
  const mine = f.shares > 0 ? (f.mine?.shares ?? 0) / f.shares : null, duty = !!(g.inside?.length || g.proj?.duty), openQ = (call?.cur?.qs ?? []).some((q) => !q.answer);
  const up = tgt && li.last ? tgt / li.last - 1 : null, req = f.mkt?.boardReq;
  const say = listed ? (tgt ? `Analysten sehen die Aktie bei <b>${num(tgt)} €</b>, der Kurs steht bei ${num(li.last)} €.` : `Die Aktie steht bei <b>${num(li.last)} €</b>.`) : `Dir gehören <b>${pc(mine, 1)}</b> der Firma.`;
  const pic = listed ? range([...cov.map((a) => ({ v: a.target, l: a.by, ...(a === cov[0] ? { show: 1, txt: 'Einzelne Kursziele' } : {}) })), { v: li.last, l: 'Kurs', cls: 'now', show: 1 }, { v: tgt, l: 'Ziel im Schnitt', cls: 'tgt', show: 1 }], { label: 'Kursziele der Analysten', fmt: (x) => `${num(x)} €` })
    : bars(f.holders.slice(0, 5).map((h) => ({ l: esc(h.name), v: pc(h.pct, 1), p: h.pct * 100 })), { label: 'Inhaber' });
  const act = !f.isFounder ? '' : listed ? (duty ? '' : openQ ? '' : w.open ? goBtn('Eigene Aktien handeln', 'eigengeschaefte') : goBtn('Ad-hoc-Meldung schreiben', 'adhoc', { ghost: true })) : f.status === 'startup' ? goBtn('Mitgründer einladen', 'steckbrief', { ghost: true }) : '';
  const sv = `${arCardHtml(f)}${f.mkt && (listed || !f.ar) ? votesHtml(f) : ''}`;
  return page(lead({ say, sub: listed ? (up == null ? '' : `Das ist der Schnitt aller Häuser, ${sPct(up, 0)} zum Kurs.${w.open ? ' Das Handelsfenster ist offen.' : ''}`) : `Beteiligungswert ${dep(f.mine?.value)}.`, pic, act,
    facts: [listed ? ['Dein Anteil', pc(mine, 1), dep(f.mine?.value)] : null, listed ? ['Glaubwürdigkeit', esc(f.credibility?.text?.split(' – ')[0] ?? '–')] : null, ['Ansehen', int(f.reputation ?? 60), 'von 100'], e ? ['Verantwortung', `Note ${esc(e.letter)}`, `${int(e.score)} von 100`] : null] }), '', [
    { t: 'Aktie und Öffentlichkeit', id: 'kapitalmarkt', list: listed ? [
      fold('adhoc', C.adhocHtml(f, v), { st: `noch ${int(g.adhocLeft ?? 0)} möglich`, alert: duty ? 'Pflicht prüfen' : '' }),
      fold('telefonkonferenz', callCardHtml(f), { alert: openQ ? `bis ${dayLbl(call.cur.due, { year: false })}` : '', st: call?.last ? `zuletzt ${esc(call.last.label)}` : '' }),
      fold('eigengeschaefte', C.dealHtml(f, v), { st: w.open ? '<b class="up">Fenster offen</b>' : 'Fenster geschlossen' }),
      fold('analysten', C.publicGovHtml(f), { st: `${nOf(cov.length, 'Haus', 'Häuser')}${f.notices?.length ? `, ${nOf(f.notices.length, 'Hinweis der Aufsicht', 'Hinweise der Aufsicht')}` : ''}` }),
      fold('glaubwuerdigkeit', C.credCardHtml(f), { st: f.play?.cred ? `${int(f.play.cred.v)} von 100` : '' }),
      fold('fristen', C.marketGlanceHtml(f), { st: 'Fristen und Kontingente' }),
      fold('texte-km', texteHtml(f, 'vorstand/kapitalmarkt')),
    ] : [] },
    { t: 'Aufsicht und Eigentum', id: 'eigentum', list: [
      fold('aufsichtsrat', sv, { alert: req ? 'Antrag liegt vor' : '' }),
      fold('geschaeftsordnung', goCardHtml(f), { st: 'wer bei Fristen entscheidet' }),
      e ? fold('verantwortung', `${esgHtml(f, e)}${umbauHtml(f, e)}${reportHtml(f, e)}`, { title: 'Verantwortung und Umbau', st: `Note ${esc(e.letter)}, Ziel ${esc(e.targetLetter)}` }) : null,
      fold('steckbrief', C.profileHtml(f), { st: nOf(f.holders.length, 'Inhaber', 'Inhaber') }),
      fold('gefahr', C.dangerHtml(f), { st: listed ? 'Rückzug von der Börse' : 'Firma auflösen' }),
    ] }]);
}

// ================================================================ Geschäft
function produkte(f, v) {
  const d = f.depth, cat = v.ctlCatalog, c = f.ctl, ps = d?.products ?? [], db = (x) => (Number.isFinite(x.DB) ? x.DB : x.eur ?? 0);
  const sum = ps.reduce((a, x) => a + db(x), 0), old = ps.filter((x) => x.phase === 'rueckgang'), fix = f.isFounder ? old.find((x) => x.canCare) : null;
  const pick = c.projects.filter((x) => x.pick), next = c.projects.map((x) => x.tl?.left).filter(Number.isFinite).sort((a, b) => a - b)[0];
  const ip = f.p1?.ip, pat = patentParts(f), suit = (ip?.suits ?? []).find((x) => x.role === 'beklagt' && x.status === 'frist'), offers = ip?.offers?.length ?? 0;
  const say = !ps.length ? 'Noch <b>kein Produkt</b> am Markt.' : `<b>${nOf(ps.length, 'Produkt', 'Produkte')}</b> ${ps.length === 1 ? 'bringt' : 'bringen'} ${mio(sum)} Deckungsbeitrag im Quartal.`;
  const sub = [old.length ? `${old.length === 1 ? `${esc(old[0].name)} ist` : `${int(old.length)} sind`} im Rückgang.` : '', c.projects.length ? `${nOf(c.projects.length, 'Projekt läuft', 'Projekte laufen')}${next != null ? `, nächste Stufe ${tage(next)}` : ''}.` : 'Kein neues Projekt in Arbeit.'].filter(Boolean).join(' ');
  const thumb = (x) => productPicHtml(f, x).replace(/<button[^>]*>/, '<span class="fsc-pic">').replace('</button>', '</span>').replace(/<figcaption>.*?<\/figcaption>/, '');
  const pf = ps.map((x) => fold(`prod-${x.id}`, productBodyHtml(f, x), { id: `fdProd-${x.id}`, title: esc(x.name), pic: `<span class="sx-th">${thumb(x)}</span>`, st: `<b class="sx-ph${x.phase === 'rueckgang' ? ' down' : ''}">${esc(x.phaseLabel)}</b> ${mio(db(x))} je Quartal` }));
  const act = fix ? `${goBtn(`${fix.name} auffrischen`, `geschaeft/produkte#@fdProd-${fix.id}`)}${goBtn('Neues Projekt', 'projekte', { ghost: true })}` : f.isFounder && c.projects.length < c.projMax ? goBtn('Neues Projekt starten', 'projekte', { ghost: !!pick.length }) : '';
  const other = scDecs(f, null);
  return page(lead({ say, sub, act, pic: ps.length ? cycle(ps.map((x) => ({ name: x.name, phase: phaseNo(x) })), PHASES) : '',
    facts: [d?.share ? ['Marktanteil', pct(d.share.now), d.share.rank ? `Platz ${int(d.share.rank)} von ${int(d.share.n)}` : ''] : null, ['Projekte', `${int(c.projects.length)} von ${int(c.projMax)}`], ip ? ['Patente', int(ip.list.length)] : null] }),
  decBlock(other, 'lieferkette'), [
    { t: d?.prodMax ? `Am Markt: ${int(ps.length)} von höchstens ${int(d.prodMax)} Produkten` : 'Am Markt', list: pf },
    { t: 'Entwicklung und Rechte', list: [
      fold('projekte', projectsHtml(f, cat), { alert: pick.length ? 'Entscheidung offen' : '', st: next != null ? `nächste Stufe ${tage(next)}` : '' }),
      fold('langzeit', longProjHtml(f)),
      fold('patente', `${pat.list}${pat.deals ?? ''}`, { alert: suit ? 'Patentstreit' : offers ? nOf(offers, 'Angebot', 'Angebote') : '' }),
    ] },
    { t: 'Markt und Erklärung', list: [
      d ? fold('marktanteil', shareCard(f), { st: pct(d.share.now) }) : null,
      fold('protokoll', scLogHtml(f), { title: 'Protokoll der Lieferkette' }),
      fold('texte', texteHtml(f, 'geschaeft/produkte')),
      d ? fold('hilfe', productsHelpHtml(f), { title: `Wie Produkte Geld verdienen${d.prodOld.length ? ' und frühere Produkte' : ''}` }) : null,
    ] }]);
}
const satLow = (l) => l.reduce((a, c) => (c.sat < (a?.sat ?? 1e9) ? c : a), null);
function kunden(f, v) {
  const cl = f.p1?.clients, sl = f.depth?.sc?.sl, cat = v.ctlCatalog, V = vertriebParts(f), P = clientParts(f), decs = scDecs(f, ['vertrieb']), b = f.ctl.brand;
  const ren = (cl?.list ?? []).filter((c) => c.renew), low = satLow(cl?.list ?? []), big = [...(cl?.list ?? [])].sort((a, c) => c.share - a.share), fu = sl?.funnel;
  const say = decs.length ? `<b>${nOf(decs.length, 'Kunde', 'Kunden')}</b> ${decs.length === 1 ? 'wartet' : 'warten'} auf ein Angebot.` : ren.length ? `<b>${esc(ren[0].name)}</b> will den Vertrag verlängern.` : cl?.list?.length ? `<b>${nOf(cl.list.length, 'Großkunde', 'Großkunden')}</b> ${cl.list.length === 1 ? 'steht' : 'stehen'} für ${pc(cl.total)} des Umsatzes.` : 'Noch <b>keine Großkunden</b>.';
  const sub = cl?.cluster ? `Klumpenrisiko: Der größte Kunde bringt ${pc(cl.top)} des Umsatzes.` : low && low.sat < 45 ? `Am wenigsten zufrieden ist ${esc(low.name)} (${int(low.sat)} von 100).` : fu ? `${nOf(fu.abschluesse, 'Abschluss', 'Abschlüsse')} im Quartal bringen ${mio(fu.umsatz)} Umsatz.` : '';
  const pic = big.length ? bars(big.slice(0, 4).map((c) => ({ l: esc(c.name), v: `${int(c.sat)}`, p: c.sat, cls: c.sat < 40 ? 'bad' : c.sat < 60 ? 'warn' : 'ok' })), { label: 'Zufriedenheit der Großkunden', cap: 'Zufriedenheit der größten Kunden, 0 bis 100' }) : fu ? bars([['Anfragen', fu.anfragen], ['Angebote', fu.angebote], ['Abschlüsse', fu.abschluesse]].map(([l, n]) => ({ l, v: int(n), p: (n / Math.max(1, fu.anfragen)) * 100 }))) : '';
  const act = decs.length || ren.length || !f.isFounder ? '' : goBtn('Werbung und Marke stärken', 'marke', { ghost: true });
  return page(lead({ say, sub, pic, act, tone: cl?.cluster ? 'warn' : '',
    facts: [fu ? ['Abschlüsse', `${int(fu.abschluesse)} von ${int(fu.anfragen)}`, 'Anfragen im Quartal'] : null, sl ? ['Offene Forderungen', mio(sl.ar.open), sl.ar.late ? `<span class="down">${int(sl.ar.late)} überfällig</span>` : 'aus Abschlüssen'] : null, ['Markenwert', int(b.value), esc(b.text)]] }),
  decBlock(decs, 'vertrieb'), [
    { t: 'Kunden und Vertrieb', list: [
      fold('grosskunden', P.list, { alert: ren.length ? nOf(ren.length, 'Verlängerung', 'Verlängerungen') : '' }),
      V ? fold(decs.length ? 'vertrieb-quartal' : 'vertrieb', V.quarter, { st: `Autopilot: ${V.mode === 'ruhe' ? 'Ruhe' : 'Vorschläge'}` }) : null,
      V ? fold('wege', V.ways, { st: esc(sl.chan.filter((x) => x.lv > 0).map((x) => x.label).join(', ')) }) : null,
      V ? fold('forderungen', V.ar, { st: `${mio(sl.ar.open)} offen${sl.ar.late ? `, <b class="down">${int(sl.ar.late)} überfällig</b>` : ''}` }) : null,
      fold('kundenwechsel', P.moves, { st: `${int(cl?.won?.length ?? 0)} gewonnen, ${int(cl?.lost?.length ?? 0)} verloren` }),
    ] },
    { t: 'Marke und Öffentlichkeit', list: [
      fold('marke', brandHtml(f, cat), { st: `${int(b.value)} von 100` }),
      fold('investorentag', idayHtml(f, cat), { st: f.status !== 'listed' ? 'nach dem Börsengang' : f.ctl.idayDone ? 'angekündigt' : 'einmal je Saison' }),
      fold('presse', pressHtml(f)),
      V ? fold('hilfe', V.help, { title: 'Wie Vertrieb und Zahlungsziele wirken' }) : null,
    ] }]);
}
function einkauf(f) {
  const sc = f.depth?.sc, b = sc?.buy, lg = sc?.lg, E = einkaufParts(f), L = logistikParts(f), decs = scDecs(f, ['einkauf', 'logistik']);
  if (!E && !L) return lead({ say: 'Die Lieferkette ist derzeit <b>nicht aktiv</b>.' });
  const ab = b?.dev?.ab, q = lg ? lg.otif.now ?? lg.otif.q : null, short = b?.inputs?.filter((x) => x.avail < 0.999) ?? [];
  const cost = ab == null ? '' : Math.abs(ab) < 1 ? 'Die Kosten liegen <b>genau im Plan</b>.' : `Der Einkauf liegt <b>${mio(Math.abs(ab))} ${ab < 0 ? 'über' : 'unter'} Plan</b>.`;
  const say = short.length ? `<b>${esc(short[0].label)}</b> fehlt: nur ${int(Math.round(short[0].avail * 100))} % des Bedarfs sind gedeckt.` : `${E ? `${esc(E.short)}. ` : ''}${cost || 'Noch keine Zahlen in diesem Quartal.'}`;
  const rows = (b?.inputs ?? []).map((x) => (x.stock.max > 0 ? { l: esc(x.label), v: `${num(x.stock.days, 1)} Tage`, p: (x.stock.days / Math.max(1, x.stock.tgt)) * 100, cls: x.avail < 0.999 ? 'bad' : x.stock.days < x.stock.tgt * 0.5 ? 'warn' : 'ok' } : { l: esc(x.label), v: x.avail < 0.999 ? `${int(Math.round(x.avail * 100))} % versorgt` : 'versorgt', p: x.avail * 100, cls: x.avail < 0.999 ? 'bad' : 'ok' }));
  const inv = f.acc?.drivers?.b4?.inv;
  return page(lead({ say, sub: q != null ? `${num(q, 0)} % der Lieferungen kommen pünktlich an, üblich sind ${num(lg.otif.ref, 0)} %.` : '', pic: bars(rows, { label: 'Bestand je Vorprodukt', cap: 'Sicherheitsbestand gegen das Ziel' }), tone: E?.amp === 'bad' ? 'bad' : E?.amp === 'warn' ? 'warn' : '',
    act: decs.length || !b ? '' : goBtn('Bestand und Verträge anpassen', 'geschaeft/einkauf#vorprodukte', { ghost: true }),
    facts: [b ? ['Lieferanten', int(b.sups.length), `${int(b.sups.filter((y) => y.con.kind === 'rahmen').length)} mit Rahmenvertrag`] : null, lg?.dev ? ['Logistik', mio(Math.abs(lg.dev.ab)), lg.dev.ab < 0 ? 'über Plan' : 'unter Plan', lg.dev.ab < 0 ? 'down' : 'up'] : null, inv ? ['Vorräte', mio(inv.stock ?? 0)] : null] }),
  decBlock(decs, decs.some((x) => x.area === 'logistik') && !decs.some((x) => x.area === 'einkauf') ? 'logistik' : 'einkauf'), [
    { t: 'Einkauf', list: E ? [
      fold('vorprodukte', E.inputs, { alert: short.length ? 'Engpass' : '' }),
      fold('lieferanten', E.sups, { alert: b.sups.some((y) => y.out) ? 'gestört' : '' }),
      fold('einkauf-quartal', E.quarter, { st: `Autopilot: ${E.mode === 'ruhe' ? 'Ruhe' : 'Vorschläge'}` }),
    ] : [] },
    { t: 'Lager und Logistik', id: decs.length && decs.every((x) => x.area === 'logistik') ? 'lager' : 'logistik', list: L ? [
      fold('wege', L.ways, { st: lg.fleet ? 'eigener Fuhrpark' : esc(lg.carrier?.name ?? ''), alert: lg.carrier?.out ? 'insolvent' : '' }),
      fold('lagerorte', L.wh, { st: `Platz für ${int(lg.cap)} Tage` }),
      fold('zahlungsziele', L.pay),
      fold('logistik-quartal', L.quarter, { st: `Autopilot: ${L.mode === 'ruhe' ? 'Ruhe' : 'Vorschläge'}`, alert: lg.strike ? 'Streik' : '' }),
      fold('hilfe', `${E?.help ?? ''}${L.help}`, { title: 'Wie Einkauf und Logistik wirken' }),
    ] : [fold('hilfe', E.help, { title: 'Wie der Einkauf wirkt' })] }]);
}
function lage(f, v) {
  const c = f.ctl, m = f.mkt, k = c.crisis, a = f.anlass?.cur, e = c.energy, cat = v.ctlCatalog, n = f.net, bb = f.depth?.sc?.b2b;
  const day = f.play?.cycle?.day ?? f.info?.day;
  const bid = (m?.tenders?.open ?? []).filter((x) => x.sector === f.sector && x.mine == null), jv = m?.jvIn?.length ?? 0, req = n?.mentor?.reqsIn?.length ?? 0;
  const say = k ? `Krise: ${esc(k.title)}. ${k.left <= 0 ? '<b>Heute</b> läuft die Frist ab.' : `Noch <b>${nOf(k.left, 'Tag', 'Tage')}</b> für eine Antwort.`}` : a ? `${esc(a.title)}: Der Vorstand braucht deine Antwort bis <b>${esc(dueTxt(a.dueAt))}</b>.` : `Alles ruhig. Energie kostet <b>${e.costQ ? mio(e.costQ) : pc(e.need)}</b>${e.costQ ? ' im Quartal' : ' der Kosten'}.`;
  const mix = e.mix ? [['Strom', e.mix.strom], ['Gas', e.mix.gas], ['Öl', e.mix.oel]].filter(([, x]) => x > 0.005) : [];
  const fw = c.forwards, dir = { Strom: fw?.strom, Gas: fw?.gas, Öl: fw?.oel };
  const pic = bars(mix.map(([l, x]) => { const p = dir[l], t = p ? p.q2 / p.now - 1 : 0; return { l, v: `${e.costQ ? mio(e.costQ * x) : pc(x)}${Math.abs(t) >= 0.03 ? ` <small class="${t > 0 ? 'down' : 'up'}">${t > 0 ? 'steigend' : 'fallend'}</small>` : ''}`, p: x * 100 }; }), { label: 'Energiekosten je Quartal', cap: 'Energiekosten im Quartal und wohin die Preise gehen' });
  return page(lead({ say, sub: k ? 'Ohne Antwort gilt die schlechteste.' : bid.length ? `${nOf(bid.length, 'Staatsauftrag ist', 'Staatsaufträge sind')} ausgeschrieben.` : '', tone: k ? 'bad' : '', pic: k || a ? '' : pic, act: k || a ? '' : c.hedges && f.isFounder ? goBtn('Energiepreise absichern', 'absicherung', { ghost: true }) : '',
    facts: k || a ? [] : [e.last ? ['Mehrkosten Energie', mio(e.last.cost), 'letztes Quartal', e.last.cost > 0 ? 'down' : 'up'] : null, e.last ? ['Dollarwirkung', sMio(e.last.usd), 'letztes Quartal', tone(e.last.usd)] : null, ['Partner', int((m?.supply?.length ?? 0) + (bb?.contracts?.length ?? 0) + c.projects.filter((x) => x.jv).length), 'laufende Verträge']] }),
  `${k ? crisisHtml(f) : ''}${a ? anlassHtml(f) : ''}`, [
    { t: 'Lage', list: [
      fold('staatsauftraege', tendersHtml(f, cat), { alert: bid.length && f.isFounder && !m.contracts.length ? frist(day != null ? bid[0].due - day : null) : '', st: m?.contracts?.length ? 'ein Auftrag läuft' : bid.length ? '' : 'keine Ausschreibung' }),
      fold('energie', energyHtml(f)),
      k ? null : fold('krisen', crisisHtml(f), { st: c.crises?.length ? `bisher ${int(c.crises.length)}` : 'keine' }),
      a ? null : fold('anlaesse', anlassHtml(f), { st: 'letzte Entscheidungen' }),
      fold('texte', texteHtml(f, 'geschaeft/lage')),
    ] },
    { t: 'Partner und Wettbewerb', id: 'partner', list: m ? [
      fold('joint-ventures', partnerHtml(f, cat), { alert: jv ? nOf(jv, 'Vorschlag', 'Vorschläge') : '' }),
      fold('handel', b2bCardHtml(f), { alert: bb?.inbox?.length ? nOf(bb.inbox.length, 'Vorschlag', 'Vorschläge') : '' }),
      n ? fold('rat', councilHint(n), { st: 'du bist Mitglied' }) : null,
      n ? fold('mentoring', mentorHtml(f, n), { alert: req ? nOf(req, 'Anfrage', 'Anfragen') : '' }) : null,
      n ? fold('liefernetz', supplyHtml(n)) : null,
      fold('wettbewerb', competitionHtml(f), { st: 'Preiskampf' }),
    ] : [] }]);
}

// ================================================================ Personal
const MOOD = (x) => (x >= 60 ? 'ok' : x >= 40 ? '' : 'bad');
function team(f, v) {
  const c = f.ctl, s = c.staff, L = f.plus?.labor, h = f.plus?.hr, r = L?.round, cat = v.ctlCatalog;
  const say = r ? `Die Gewerkschaft fordert <b>${num(r.demand, 1)} %</b> mehr Lohn.` : `<b>${int(s.employees)} Menschen</b> arbeiten hier, die Stimmung ist ${esc(s.moodText)}.`;
  const sub = r ? 'Ohne Antwort entscheidet die Zwangsschlichtung.' : s.strikeP > 0 ? `<span class="down">Streikgefahr ${pc(s.strikeP)} je Quartal.</span>` : L?.next != null ? `Kein Streik in Sicht. Nächste Tarifrunde ${tage(L.nextIn)}.` : '';
  const pic = bars([{ l: 'Stimmung', v: int(s.mood), p: s.mood, cls: MOOD(s.mood) }, L ? { l: 'Vertrauen des Betriebsrats', v: int(L.trust), p: L.trust, cls: MOOD(L.trust) } : null, h ? { l: 'Auslastung', v: pc(h.util), p: h.util * 80, mark: 80, cls: h.util > 1.05 ? 'warn' : 'ok' } : null], { label: 'Belegschaft' });
  return page(lead({ say, sub, pic, tone: s.strikeP > 0 || r ? 'warn' : '', act: r || !f.isFounder ? '' : goBtn(s.changed ? 'Lohnniveau ansehen' : 'Lohnniveau ändern', 'personal/belegschaft#lohn', { ghost: true }),
    facts: [L ? ['Fluktuation', pc(L.turnover), 'im Jahr', L.turnover > 0.1 ? 'down' : ''] : null, h ? ['Lohn', mio(h.lohnQ), 'im Quartal'] : null, ['Standorte', `${int(c.sites.length)} von ${int(c.siteMax)}`]] }),
  r ? `<div id="fsec-tarif" class="sx-main">${laborHtml(f, L)}</div>` : '', [
    { t: '', list: [
      fold('lohn', staffHtml(f, cat), { title: 'Lohnniveau und Stimmung', st: esc(cat.wages?.find((x) => x.id === s.wage)?.label ?? '') }),
      L && !r ? fold('tarif', laborHtml(f, L), { st: `nächste ${tage(L.nextIn)}` }) : null,
      fold('personalplan', hrCardHtml(f), { st: h ? esc(h.plans.find((x) => x.cur)?.label ?? '') : '' }),
      fold('standorte', sitesHtml(f, cat), { st: esc(c.sites.map((x) => x.label).join(', ')) }),
      L ? fold('betriebsrat', councilHtml(L), { st: `Vertrauen ${int(L.trust)} von 100` }) : null,
      fold('texte', texteHtml(f, 'personal/belegschaft')),
    ] }]);
}
function fuehrung(f) {
  const d = f.depth, keys = d?.keys ?? [], n = keys.length, cands = f.isFounder ? (d?.cands ?? []).filter((c) => c.free && !c.hired) : [], po = keys.find((k) => k.poach), R = d?.sc?.roles;
  if (!d) return lead({ say: 'Führungskräfte gibt es mit der <b>Steuerung</b>.' });
  const roles = [...new Set(cands.map((c) => c.title))];
  const say = !d.keysOn ? 'Schlüsselpersonen sind derzeit <b>abgeschaltet</b>.' : po ? `<b>${esc(po.poach.fromName)}</b> will ${esc(po.name)} abwerben.` : `<b>${int(n)} von 3</b> Führungsposten sind besetzt.`;
  return page(lead({ say, sub: po ? `Antwort ${tage(po.poach.left)}.` : roles.length ? `Es gibt Bewerbungen für ${esc(roles.length > 1 ? `${roles.slice(0, -1).join(', ')} und ${roles.at(-1)}` : roles[0])}.` : n ? '' : 'Eine gute Führungskraft bringt mehr, als sie kostet.', pic: d.keysOn ? orgChartHtml(f) : '', tone: 'org',
    act: !po && cands.length ? goBtn(`${nOf(cands.length, 'Bewerbung', 'Bewerbungen')} vergleichen`, 'bewerbungen') : '', facts: d.pay && (d.pay.keys || d.pay.total) ? [['Führungsgehälter', mio(d.pay.keys), 'im Quartal'], ['Über Tarif', sMio(d.pay.total), 'im Quartal']] : [] }), '', [
    { t: '', list: [
      fold('schluesselpersonen', keysCardHtml(f), { alert: po ? frist(po.poach.left) : '' }),
      d.keysOn ? fold('bewerbungen', candsCardHtml(f)) : null,
      fold('gehaelter', payCardHtml(f)),
      fold('zustaendigkeiten', rolesCardHtml(f), { st: R && !R.cofounders?.length ? 'ohne Mitgründer' : '' }),
    ] }]);
}

// ================================================================ Finanzen
const LIQ = { ok: 'gesichert', knapp: 'knapp', luecke: 'überzogen' };
function kasse(f, v, C) {
  const b = f.balance ?? {}, cs = f.info?.cash, l = f.acc?.liq, talk = f.risk?.talk, cat = v.ctlCatalog, m = f.mkt, by = f.buy, inb = by?.inbound, wc = f.depth?.sc?.lg?.wc;
  const dl = cs?.since != null ? cs.now - cs.since : null, hist = [...(f.history ?? [])].filter((h) => Number.isFinite(h.cash)).sort((x, y) => x.day - y.day).slice(-6);
  const say = l?.case ? 'Der Firma geht das Geld aus: Die Kreditlinie ist <b>überzogen</b>.' : talk ? `Die Bank verlangt eine Antwort: noch <b>${nOf(talk.left, 'Tag', 'Tage')}</b>.` : `<b>${mio(b.cash)}</b> liegen in der Kasse.`;
  const sub = l?.case ? `Frist ${tage(l.case.left)}.` : talk ? `In der Kasse liegen ${mio(b.cash)}.` : `${dl == null ? '' : `Seit dem letzten Bericht ${dl >= 0 ? 'kamen' : 'gingen'} ${mio(Math.abs(dl))} ${dl >= 0 ? 'dazu' : 'ab'}.`}${l?.days != null ? ` Das reicht für die Kosten von rund ${int(Math.round(l.days))} Tagen.` : ''}`;
  const pic = columns([...hist.map((h) => ({ l: h.label, v: h.cash, t: num(h.cash / 1e6, 1) })), { l: 'jetzt', v: b.cash, t: num(b.cash / 1e6, 1) }], { label: 'Kasse in Mio. €', cap: 'Kasse je Quartal in Mio. €' });
  const act = l?.case || talk || inb || !f.isFounder ? '' : f.fin?.on ? goBtn('Geld einlegen oder ausschütten', 'ausschuettung', { ghost: true }) : cat && f.ctl ? goBtn('Preise absichern', 'absicherung', { ghost: true }) : '';
  const buy = f.ctl ? buyTabHtml(f) : '';
  return page(lead({ say, sub, pic, act, tone: l?.case || talk ? 'bad' : l?.state === 'knapp' ? 'warn' : '',
    facts: [['Schulden', mio(b.debt)], ['Bonität', esc(f.rating ?? '–'), f.outlook ? `Ausblick ${esc(f.outlook)}` : ''], l ? ['Liquidität', LIQ[l.state] ?? esc(l.state), l.reserve != null ? `Reserve ${mio(l.reserve)}` : '', l.state === 'ok' ? 'up' : 'down'] : ['Eigenkapital', mio(b.equity)]] }),
  '', [
    { t: 'Kasse', list: [
      fold('kasse', `${C.cashHtml(f)}${cashQuarterHtml(f)}`, { st: `Eigenkapital ${mio(b.equity)}` }),
      fold('liquiditaet', liqHtml(f), { alert: l?.case ? frist(l.case.left) : l?.state === 'knapp' ? 'knapp' : '', st: l?.reserve != null ? `Reserve ${mio(l.reserve)}` : '' }),
      fold('kapitalbindung', kapitalCardHtml(f), { st: wc ? `${num(wc.ccc, 0)} Tage` : '' }),
      f.status === 'listed' ? fold('reserve', resHtml(f)) : null,
    ] },
    { t: 'Finanzierung', id: 'finanzierung', list: [
      f.fin ? fold('ausschuettung', preFinanceHtml(f), { title: 'Ausschüttung und Einlage', st: `Quote ${pc(f.fin.rate)}` }) : null,
      cat && f.ctl ? fold('absicherung', hedgeHtml(f, cat), { st: f.ctl.hedges.length ? nOf(f.ctl.hedges.length, 'läuft', 'laufen') : 'keine offen' }) : null,
      cat && m ? fold('foerderung', subsidyHtml(f), { alert: m.subsidy && !m.subsidy.ok ? 'Auflage verletzt' : '', st: m.subsidy ? 'Auflage erfüllt' : `${int(m.programs.filter((x) => x.ok && !x.had).length)} möglich` }) : null,
      cat && m && f.status === 'listed' ? fold('anleihen', bondsHtml(f, cat), { st: nOf(m.bonds.filter((x) => x.status === 'live').length, 'läuft', 'laufen') }) : null,
      fold('bank', bankHtml(f), { alert: talk ? frist(talk.left) : '', st: f.risk?.cov?.state === 'warn' ? '<b class="down">Auflagen knapp</b>' : '' }),
      fold('zukaeufe', `${inboundHtml(f)}${buy}`, { title: 'Zukäufe', alert: inb ? frist(inb.left) : '', st: by?.pending ? `Kauf von ${esc(by.pending.name)} läuft` : by && !by.listed ? 'nach dem Börsengang' : '' }),
    ] }]);
}
function ergebnis(f) {
  const d = f.daily, D = dailyParts(f), a = f.quarters?.at(-1), t = d?.today, q = d?.quarter, pr = q?.proj, df = q?.plan ? q.o - q.plan.oToDate : null, kf = f.acc?.kf?.now;
  const say = t ? `${t.fresh ? 'Heute' : 'Zuletzt'} ${t.res >= 0 ? 'verdient' : 'verliert'} die Firma <b>${mio(Math.abs(t.res))}</b>.` : a ? esc(flowSentence(f)) : 'Die Tageszahlen beginnen mit dem <b>nächsten Handelstag</b>.';
  const sub = t && q ? `Im Quartal sind es bisher ${mio(q.o)}${df != null ? `, ${Math.abs(df) < 1000 ? 'genau im Plan' : `${mio(Math.abs(df))} ${df >= 0 ? 'über' : 'unter'} Plan`}` : ''}.` : '';
  const warn = (d?.hints ?? []).length;
  return page(lead({ say, sub, pic: D.chart ?? '', tone: 'wide', act: warn ? goBtn(`${nOf(warn, 'Hinweis', 'Hinweise')} zum Gegensteuern`, 'finanzen/ergebnis#gegensteuern') : '',
    facts: [t ? ['Umsatz heute', mio(t.u)] : null, pr ? ['Quartal voraussichtlich', mio(pr.o), 'bereinigt'] : null, d?.ratios ? ['Marge', pc(d.ratios.net, 1), d.bench ? `Branche ${pc(d.bench.net, 1)}` : ''] : null, kf ? ['Kasse aus dem Geschäft', sMio(kf.lfd), 'im Quartal'] : null] }), '', [
    { t: 'Laufendes Quartal', id: 'laufend', list: [
      fold('tageszahlen', D.today ?? D.none),
      fold('gegensteuern', D.hints, { st: warn ? nOf(warn, 'Hinweis', 'Hinweise') : 'nichts auffällig' }),
      fold('vergleich', D.compare),
      fold('hochrechnung', D.proj, { st: pr ? mio(pr.res) : '' }),
    ] },
    { t: 'Bücher', id: 'buecher', list: [
      fold('guv', guvHtml(f), { st: a ? `${esc(a.label)}: ${mio(a.profit)}` : '' }),
      fold('treiber', driversHtml(f)),
      fold('bilanz', bilanzHtml(f), { st: f.acc?.sum ? `Summe ${mio(f.acc.sum.aktiva)}` : '' }),
      fold('kapitalfluss', kapitalflussHtml(f)),
    ] }]);
}

// ================================================================ Wachstum & Berichte
function berichte(f, v, C) {
  const x = f.info ?? {}, R = reportParts(f), g = f.play?.grades?.[0], a = f.quarters?.at(-1), L = f.legacy, m = f.depth?.miles ?? [], sale = L?.sale, bids = L?.bids?.length ?? 0;
  return page(lead({ say: esc(flowSentence(f)).replace(/^([\d.,−]+ (?:Mio\.|Tsd\.|Mrd\.) €)/, '<b>$1</b>'), sub: a ? `Nächste Zahlen ${tage(f.nextReportIn)}.` : '', pic: flowChart(f.quarters), tone: 'wide',
    facts: [g ? ['Note des Vorstands', esc(g.grade), esc(g.label)] : null, a ? ['Gegen Erwartung', sPct(a.surprise), 'je Aktie', tone(a.surprise)] : null, m.length ? ['Meilensteine', `${int(m.filter((y) => y.done).length)} von ${int(m.length)}`] : null] }), '', [
    { t: 'Letzter Bericht', list: [
      fold('quartale', C.quartersHtml(f), { st: a ? `bis ${esc(a.label)}` : 'noch keine' }),
      fold('gewinnbruecke', R.bridge, { st: a ? 'woher die Veränderung kommt' : 'nach dem ersten Bericht' }),
      fold('brief', R.letter),
      fold('veraenderung', R.change),
      fold('buchungen', R.book),
      fold('texte', texteHtml(f, 'berichte/quartale', { max: 4 })),
    ] },
    { t: 'Einschätzung', id: 'verlauf', list: [
      fold('note', gradeHtml(f), { st: g ? `<b>${esc(g.grade)}</b>` : '' }),
      fold('coach', coachHtml(x), { st: x.coach?.length ? nOf(x.coach.length, 'Hinweis', 'Hinweise') : '' }),
      fold('zwischenstand', monthlyHtml(f)),
      fold('meilensteine', milesCardHtml(f)),
      fold('beschluesse', C.historyHtml(f)),
    ] },
    { t: 'Chronik und Nachfolge', id: 'chronik', list: L ? [
      fold('tradition', tradHtml(f, L), { st: esc(L.trad?.label ?? '') }),
      fold('nachfolge', saleHtml(f, L), { alert: bids ? nOf(bids, 'Angebot', 'Angebote') : L.window?.open && !sale ? 'letzte Woche' : '' }),
      fold('gruenderdividende', divHtml(f, L), { st: L.est ? `etwa ${dep(L.est.div)}` : '' }),
      fold('saisonchronik', chronHtml(f)),
    ] : [] }]);
}
function wachstum(f) {
  const x = f.growth, p = f.plus ?? {}, ab = p.abroad, su = p.subs;
  const miss = (x?.next?.checks ?? []).filter((c) => !c.ok), run = x?.long?.list ?? [], can = (x?.kinds ?? []).filter((k) => !k.why);
  const steps = x ? `<ol class="sx-steps" aria-label="Firmenstufen">${x.tiers.map((t, i) => `<li class="${i === x.shown ? 'now' : t.reached ? 'done' : ''}"${i === x.shown ? ' aria-current="step"' : ''}><i></i><b>${esc(t.label)}</b></li>`).join('')}</ol>` : '';
  const say = !x ? 'Wachstum über Saisons ist derzeit <b>abgeschaltet</b>.' : x.next && miss.length ? `Bis zur Stufe ${esc(x.next.label)} ${miss.length === 1 ? 'fehlt' : 'fehlen'} <b>${nOf(miss.length, 'Bedingung', 'Bedingungen')}</b>.` : x.next ? `Alle Bedingungen für <b>${esc(x.next.label)}</b> sind erfüllt.` : `<b>${esc(x.label)}</b>: Die höchste Stufe ist erreicht.`;
  return page(lead({ say, sub: miss.length ? `Offen: ${esc(miss.slice(0, 2).map((c) => c.label).join(', '))}${miss.length > 2 ? ` und ${int(miss.length - 2)} mehr` : ''}.` : '', pic: steps, tone: 'wide',
    act: x?.on && f.isFounder && can.length ? goBtn('Langzeitprojekt starten', 'berichte/wachstum#langzeit') : '',
    facts: x ? [['Jahresumsatz', x.revN ? mio((x.revenue ?? 0) * 1e6) : 'offen'], ['Firmenwert', mio(x.value)], ['Ausland', ab ? pc(ab.foreignShare) : '–', 'vom Umsatz']] : [] }), '', [
    { t: 'Wachsen', list: x ? [
      fold('stufe', tierHtml(x), { st: miss.length ? `${int(x.next.checks.length - miss.length)} von ${int(x.next.checks.length)} erfüllt` : '' }),
      x.on ? fold('langzeit', longStartHtml(f, x), { st: run.length ? 'läuft' : can.length ? '' : 'noch nicht möglich' }) : null,
      run.length ? fold('langzeit-stand', longProjHtml(f), { title: 'Stand der Langzeitprojekte' }) : null,
      fold('saisonthema', themeHtml(f, x), { st: esc(x.theme?.now?.title ?? '') }),
      fold('wibo10', indexHtml(x), { st: x.index?.member ? 'im Index' : '' }),
    ] : [] },
    { t: 'Ausland und Töchter', id: 'ausland', list: [
      ab ? fold('maerkte', marketsHtml(f, ab)) : null,
      ab ? fold('laender', countriesHtml(f, ab), { st: ab.canEnter ? 'Eintritt möglich' : '' }) : null,
      su ? fold('toechter', `${subsHtml(f, su)}${groupHtml(f, su)}`, { st: su.subs.length ? int(su.subs.length) : 'keine' }) : null,
    ] }]);
}

const PAGES = { 'vorstand/sitzung': sitzung, 'vorstand/aufsicht': aufsicht, 'geschaeft/produkte': produkte, 'geschaeft/kunden': kunden, 'geschaeft/einkauf': einkauf, 'geschaeft/lage': lage,
  'personal/belegschaft': team, 'personal/fuehrung': fuehrung, 'finanzen/kasse': kasse, 'finanzen/ergebnis': ergebnis, 'berichte/quartale': berichte, 'berichte/wachstum': wachstum };
/** Inhalt einer Seite ('' wenn es sie für diese Firma nicht gibt); C: Karten aus firm.js */
export const pageHtml = (path, f, v, C) => PAGES[path]?.(f, v, C) ?? '';
