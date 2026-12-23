// Team Daten (Admin): Bereich „Daten & Datenschutz“ – Nutzungsstatistik (Trends 7/30 Tage, wenig genutzt, Trichter),
// Auswertung der Saison-Umfrage (Verteilung, Freitexte mit Moderations-Filter, CSV) und Datenschutz-Werkzeuge
// (Löschanfrage ausführen, Auskunft als JSON, Stand des Datenschutzhinweises).
import { api, getToken } from './net.js';
import { toast, ask } from './ui.js';
import { esc, int, num } from './util.js';
import { icon } from './icons.js';
import { paint, lineChart } from './charts.js';
import { areaHead } from './adminhead.js';

let tab = localStorage.getItem('wibo.admin.dat') || 'usage';
let U = null, SV = null, INFO = null, err = '';
let showFlagged = false, svSeason = null;
const isOn = () => document.querySelector('#sec-data') && !document.querySelector('#sec-data').hidden;

/** Klartext für Aktionsnamen (Funktionen) – unbekannte erscheinen mit ihrem Namen */
const FN_LABEL = {
  order: 'Order aufgeben', cancel: 'Order stornieren', cancelAll: 'Alle Orders stornieren', tender: 'Andienen', squeezeOut: 'Squeeze-out', ipoSubscribe: 'Börsengang zeichnen',
  watch: 'Merkliste', alertAdd: 'Kursalarm anlegen', alertEdit: 'Kursalarm ändern', alertDel: 'Kursalarm löschen', plan: 'Abendplan',
  derivs: 'Hebelprodukte ansehen', derivQuote: 'Hebelprodukt-Kurs', derivOrder: 'Hebelprodukt handeln',
  company: 'Unternehmen ansehen', chart: 'Chart-Zeitraum', candles: 'Kerzen laden', calendar: 'Termine', briefing: 'Briefing', indexDetail: 'Index-Details', curve: 'Zinskurve',
  chronicle: 'Firmenchronik', formerList: 'Ehemalige Firmen', population: 'Bevölkerung', regulator: 'Börsenaufsicht', ipoList: 'Börsengänge', paper: 'Börsenzeitung lesen',
  parliament: 'Parlament ansehen', vote: 'Abstimmen (Gesetz)', propose: 'Gesetz vorschlagen', cosign: 'Mitzeichnen', withdrawBill: 'Vorschlag zurückziehen',
  government: 'Regierung ansehen', partyFound: 'Partei gründen', partyJoin: 'Partei beitreten', partyLeave: 'Partei verlassen', electionVote: 'Wählen',
  noConfidenceVote: 'Misstrauensvotum', lobby: 'Lobby-Spende', agmList: 'Hauptversammlungen', agmVote: 'HV-Abstimmung', agmProxy: 'HV-Vollmacht', agmCounter: 'HV-Gegenantrag', agmPact: 'HV-Stimmpakt',
  battles: 'Battles ansehen', challenge: 'Herausfordern', respond: 'Herausforderung beantworten', rematch: 'Revanche', queue: 'Battle-Warteschlange', queueLeave: 'Warteschlange verlassen',
  liveBattles: 'Live-Battles', tournaments: 'Turniere ansehen', tourJoin: 'Turnier beitreten', tourLeave: 'Turnier verlassen', evtView: 'Sonderereignisse',
  clans: 'Clans ansehen', clan: 'Clan ansehen', clanCreate: 'Clan gründen', clanJoin: 'Clan beitreten', clanDecline: 'Clan-Einladung ablehnen', clanLeave: 'Clan verlassen',
  clanKick: 'Mitglied entfernen', clanInvite: 'In Clan einladen', clanSettings: 'Clan-Einstellungen', clanEmblem: 'Clan-Wappen ändern', clanMarks: 'Clan-Wappen laden', fundOpen: 'Fonds eröffnen', fundInvest: 'In Fonds einzahlen', fundRedeem: 'Fondsanteile zurückgeben',
  coach: 'Coach ansehen', coachAsk: 'Coach fragen (KI)', coachHelp: 'Hilfe-Chat (KI)', coachResult: 'Coach-Antwort', tradeJournal: 'Trade-Auswertung', rivalInterviews: 'Rivalen-Interviews', seasonReview: 'Saisonrückblick',
  inbox: 'Posteingang', inboxAct: 'Posteingang verwalten', dmList: 'Nachrichten', dmThread: 'Unterhaltung lesen', dmSend: 'Nachricht senden', dmAct: 'Unterhaltung verwalten',
  dmBlock: 'Blockieren', dmUnblock: 'Blockade aufheben', dmPolicy: 'Nachrichten-Freigabe', dmReport: 'Nachricht melden', profile: 'Profil ansehen', friends: 'Freunde',
  follow: 'Folgen', unfollow: 'Entfolgen', comments: 'Kommentare lesen', comment: 'Kommentieren', analyses: 'Analysen lesen', analysisPost: 'Analyse schreiben',
  analysisLike: 'Analyse bewerten', predictList: 'Tippspiel', predictTip: 'Tipp abgeben', quests: 'Aufgaben', league: 'Liga', leaderboard: 'Rangliste',
  todoHide: 'Mein Tag: ausblenden', todoUnhide: 'Mein Tag: einblenden', todoClaim: 'Mein Tag: abholen', todoDecide: 'Mein Tag: Entscheidung', todoPlan: 'Mein Tag: Plan', onbSkip: 'Einstieg überspringen', journal: 'Journal', claimAdmin: 'Admin einrichten',
  surveyAnswer: 'Umfrage beantwortet',
  // Meine Firma (Spielerfirma)
  firmView: 'Meine Firma ansehen', firmCatalog: 'Firmen-Katalog', firmInfo: 'Firmenseite ansehen', firmFound: 'Firma gründen', firmInvite: 'Mitgründer einladen', firmJoin: 'Firma beitreten',
  firmDecline: 'Einladung ablehnen', firmDecide: 'Firmen-Entscheidung', firmIpo: 'Börsengang der Firma', firmDeal: 'Eigengeschäft', firmDesc: 'Firmenbeschreibung', firmDissolve: 'Firma auflösen',
  firmRanking: 'Firmen-Rangliste', firmLeague: 'Firmen-Liga', firmAdhoc: 'Ad-hoc-Meldung', firmAgm: 'Eigene Hauptversammlung', firmOffer: 'Übernahmeangebot', firmWithdraw: 'Angebot zurückziehen',
  firmLobby: 'Firmen-Lobby', firmProject: 'Projekt starten', firmCrisis: 'Krise bewältigen', firmStaff: 'Personal', firmSite: 'Standort', firmHedge: 'Absicherung', firmBrand: 'Marke und Werbung',
  firmIday: 'Investorentag', firmQuestion: 'Frage an die Firma', firmAnswer: 'Frage beantworten', firmSubsidy: 'Förderung beantragen', firmBid: 'Staatsauftrag bieten', firmBond: 'Anleihe ausgeben',
  firmPartner: 'Partnerschaft', firmPreDiv: 'Vorabdividende', firmTopUp: 'Kapital nachschießen', firmBonds: 'Anleihen ansehen', firmTenders: 'Ausschreibungen ansehen', firmProduct: 'Produkt',
  firmKey: 'Schlüsselperson', firmBuy: 'Zukauf', firmPress: 'Pressemitteilung', firmPressDraft: 'Pressemitteilung entwerfen (KI)', firmPressReport: 'Pressespiegel', firmPatent: 'Patent',
  firmClient: 'Großkunde', firmActivist: 'Aktivist', firmActStatement: 'Stellungnahme zum Aktivisten', firmCallAnswer: 'Telefonkonferenz beantworten', firmEsg: 'Nachhaltiger Umbau',
  firmAbroad: 'Auslandsmarkt', firmSubs: 'Tochterfirmen', firmLabor: 'Tarifrunde', firmGrowth: 'Wachstumspfad', firmLegacy: 'Firmenerbe', firmNet: 'Firmen-Netzwerk',
  firmCouncilPropose: 'Aufsichtsrat vorschlagen', firmMentor: 'Mentor', firmBank: 'Hausbank', firmLiq: 'Liquidität', firmRes: 'Reserve freigeben', firmAnlass: 'Anlass melden',
  // Information
  marketWhy: 'Warum bewegt sich der Markt?', mktDoc: 'Markttext lesen', mktDocs: 'Markttexte', npcPress: 'Pressemitteilung lesen', npcPressList: 'Pressemitteilungen', npcCall: 'Telefonkonferenz lesen',
  npcCallAsk: 'Frage zur Telefonkonferenz', npcDesk: 'Vorstandsbüro ansehen', myTrades: 'Eigene Trades im Chart', geo: 'Karte von Wiborien', portrait: 'Firmenporträt', termExample: 'Glossar-Beispiel (KI)',
  // Politik und Volk
  campaignLaunch: 'Aktionärskampagne starten', campaignPledge: 'Aktionärskampagne unterstützen', popAsk: 'Frag das Volk', partyProgram: 'Wahlprogramm', citizenAnswer: 'Bürgerfrage beantworten',
  // Gemeinschaft, Fortschritt, Konto
  letterSend: 'Leserbrief schreiben', letterMine: 'Eigene Leserbriefe', setLook: 'Aussehen ändern', myCerts: 'Urkunden', career: 'Karriere', careerBoard: 'Karriere-Rangliste',
  careerStyle: 'Karriere-Rahmen', goals: 'Saisonziele', goalsPick: 'Saisonziele wählen', unlOptOut: 'Freischaltungen abwählen', ipShareRequest: 'Gemeinsamer Anschluss beantragen',
  ipShareWithdraw: 'Antrag zurückziehen', thesisFile: 'Anlagethese ablegen',
};
const ORDER_LABEL = { limit: 'Limit', market: 'Market', stop: 'Stop', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop', oco: 'OCO', bracket: 'Bracket' };
const KIND_LABEL = { stock: 'Aktien', bond: 'Anleihen', commodity: 'Rohstoffe', etf: 'Indexfonds', crypto: 'Kryptowerte', fx: 'Devisen', hebel: 'Hebelprodukte' };
const fnLabel = (n) => FN_LABEL[n] ?? n;
/** Abbruchquoten im Einstiegs-Trichter erst ab so vielen Registrierungen (sonst wirkt eine einzelne wie ein Einbruch) */
const FUNNEL_MIN = 5;

// ---------------------------------------------------------------- Bausteine
const bars = (rows, { key = 'd30', label = (r) => r.label, sub = null, max = null, cls = '' } = {}) => {
  const m = max ?? Math.max(1, ...rows.map((r) => r[key]));
  if (!rows.length) return '<p class="muted small">Noch keine Daten.</p>';
  return `<ul class="dat-bars ${cls}">${rows.map((r) => `<li><span class="dat-bar-l">${esc(label(r))}${sub ? `<small class="muted">${esc(sub(r))}</small>` : ''}</span>
    <span class="dat-bar-t" role="img" aria-label="${esc(label(r))}: ${int(r[key])}"><i style="width:${Math.max(r[key] > 0 ? 2 : 0, Math.round((r[key] / m) * 100))}%"></i></span><b class="num">${int(r[key])}</b></li>`).join('')}</ul>`;
};
const kpi = (label, val, sub = '') => `<div><small>${esc(label)}</small><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
/** Titel mit Symbol: Symbol und Text zusammen in .ch-t, ein Zusatz (<small>) steht rechts daneben */
const titleHtml = (t) => { const i = t.indexOf(' <small'); return `<span class="ch-t">${i < 0 ? t : t.slice(0, i)}</span>${i < 0 ? '' : t.slice(i)}`; };
const card = (title, body, extra = '') => `<div class="card dat-card ${extra}"><h3 class="card-h">${titleHtml(title)}</h3><div class="body">${body}</div></div>`;
const dm = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.` : '');

// ---------------------------------------------------------------- Nutzung
function usageHtml() {
  if (!U) return '<p class="muted">Lade …</p>';
  const off = !U.enabled ? `<p class="banner-in">${icon('warn', { size: 16 })} Die Nutzungsstatistik ist abgeschaltet – es wird nichts gezählt. Einschalten unter Einstellungen → Datenschutz &amp; Statistik.</p>` : '';
  const dev = U.devices.sum, devAll = dev.m + dev.d;
  const sess30 = U.sessions.reduce((a, s) => a + s.d30, 0);
  const f0 = U.funnel[0]?.n || 0;
  const funnel = U.funnel.map((f, i) => ({ ...f, d30: f.n, pct: f0 ? f.n / f0 : 0, drop: i && U.funnel[i - 1].n ? 1 - f.n / U.funnel[i - 1].n : 0 }));
  const tabsRows = U.tabs.slice(0, 20).map((t) => ({ ...t, label: t.label && t.label !== t.name ? t.label : t.name.replace('.', ' › ') }));
  return `${off}
    <p class="muted small">Anonym und zusammengefasst: nur Tageszähler, keine Einzelverläufe. Aufbewahrung ${int(U.keepDays)} Tage. Der heutige Tag ist noch nicht abgeschlossen.</p>
    <div class="kpis dat-kpis">
      ${kpi('Aktive Spieler · Ø 7 Tage', num(U.activeAvg7, 1), `Ø 30 Tage ${num(U.activeAvg30, 1)}`)}
      ${kpi('Heute aktiv', int(U.active.at(-1) ?? 0), `gestern ${int(U.active.at(-2) ?? 0)}`)}
      ${kpi('Gerät (30 Tage)', devAll ? `${int(Math.round((dev.m / devAll) * 100))} % Handy` : '–', devAll ? `${int(Math.round((dev.d / devAll) * 100))} % Desktop` : 'noch keine Meldungen')}
      ${kpi('Sitzungen (30 Tage)', int(sess30), 'aus offenen Verbindungen')}
    </div>
    <div class="dat-grid">
      ${card(`${icon('users', { size: 18 })} Aktive Spieler je Tag`, '<div class="dat-chart"><canvas id="datActChart" role="img" aria-label="Aktive Spieler je Tag, letzte 30 Tage"></canvas></div>')}
      ${card(`${icon('target', { size: 18 })} Einstiegs-Trichter <small class="muted">Registrierungen der letzten 30 Tage</small>`, `<ol class="dat-funnel">${funnel.map((f, i) => `<li><span class="dat-fn-l">${esc(f.label)}</span>
          <span class="dat-fn-t"><i style="width:${f0 ? Math.max(f.n ? 3 : 0, Math.round(f.pct * 100)) : 0}%"></i></span><b class="num">${int(f.n)}</b><small class="num muted">${f0 ? `${int(Math.round(f.pct * 100))} %` : ''}${i && f.drop > 0 && f0 >= FUNNEL_MIN ? ` <span class="down">−${int(Math.round(f.drop * 100))} %</span>` : ''}</small></li>`).join('')}</ol>
        ${f0 && f0 < FUNNEL_MIN ? `<p class="muted small">Erst ${int(f0)} ${f0 === 1 ? 'Registrierung' : 'Registrierungen'} in 30 Tagen – zu wenige für belastbare Abbruchquoten; sie erscheinen ab ${FUNNEL_MIN}.</p>` : ''}
        <p class="muted small">Tag 2 aktiv = 24–48 Std. nach der Registrierung wiedergekommen, Woche 1 aktiv = 6–14 Tage danach. Jüngste Registrierungen haben spätere Schritte noch nicht erreichen können.</p>
        ${U.cohorts.length ? `<details class="dat-det"><summary>Je Registrierungstag</summary><div class="scroll-x"><table class="small"><thead><tr><th>Tag</th><th class="num">Reg.</th><th class="num">Order</th><th class="num">Tag 2</th><th class="num">Woche 1</th><th class="num">Einstieg</th></tr></thead>
          <tbody>${U.cohorts.map((c) => `<tr><td>${dm(c.day)}</td><td class="num">${int(c.reg)}</td><td class="num">${int(c.order)}</td><td class="num">${int(c.d2)}</td><td class="num">${int(c.w1)}</td><td class="num">${int(c.onb)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`)}
      ${card(`${icon('timer', { size: 18 })} Sitzungsdauer <small class="muted">30 Tage</small>`, bars(U.sessions))}
      ${card(`${icon('pie', { size: 18 })} Bereiche <small class="muted">genutzte Funktionen, 30 Tage</small>`, bars(U.groups.map((g) => ({ ...g, label: g.group })), { sub: (r) => `7 Tage: ${int(r.d7)}` }))}
      ${card(`${icon('eye', { size: 18 })} Ansichten <small class="muted">geöffnet, 30 Tage</small>`, bars(U.views, { sub: (r) => `7 Tage: ${int(r.d7)}` }))}
      ${card(`${icon('exchange', { size: 18 })} Ordertypen &amp; Produktarten <small class="muted">30 Tage</small>`, `${bars(U.orderTypes.map((o) => ({ ...o, label: ORDER_LABEL[o.name] ?? o.name })))}<hr class="dat-hr">${bars(U.products.map((o) => ({ ...o, label: KIND_LABEL[o.name] ?? o.name })))}`)}
      ${card(`${icon('hourglass', { size: 18 })} Wenig genutzt <small class="muted">30 Tage, inklusive nie genutzter</small>`, `<ul class="dat-low">${U.low.map((l) => `<li><span class="chip">${esc(l.kind)}</span> <b>${esc(l.kind === 'Funktion' ? fnLabel(l.name) : l.label)}</b> <small class="muted">${esc(l.group)}</small><span class="num ${l.d30 ? '' : 'down'}">${int(l.d30)}</span></li>`).join('')}</ul>`)}
      ${card(`${icon('bars', { size: 18 })} Reiter <small class="muted">angeklickt, 30 Tage</small>`, bars(tabsRows, { sub: (r) => `7 Tage: ${int(r.d7)}` }))}
    </div>
    ${card(`${icon('doc', { size: 18 })} Alle Funktionen <small class="muted">${int(U.features.length)} Aktionen</small>`, `<details class="dat-det"><summary>Tabelle aufklappen (sortiert nach Nutzung)</summary><div class="scroll-x"><table class="small dat-table"><thead><tr><th>Funktion</th><th>Bereich</th><th class="num">7 Tage</th><th class="num">30 Tage</th></tr></thead>
      <tbody>${U.features.map((f) => `<tr><td>${esc(fnLabel(f.name))} <small class="muted">${esc(f.name)}</small></td><td>${esc(f.group)}</td><td class="num">${int(f.d7)}</td><td class="num">${int(f.d30)}</td></tr>`).join('')}</tbody></table></div></details>`, 'dat-wide')}`;
}

function drawUsage() {
  const c = document.getElementById('datActChart');
  if (!c || !U) return;
  const pts = (arr) => arr.map((y, i) => ({ x: i, y }));
  paint(c, lineChart([
    { name: 'aktiv', points: pts(U.active) },
    { name: 'Handy', color: 'var(--gold)', dash: [4, 3], points: pts(U.devices.m) },
    { name: 'Desktop', color: 'var(--muted)', dash: [2, 3], points: pts(U.devices.d) },
  ], { legend: true, yMin: 0, yFmt: (y) => int(Math.abs(y) < 0.5 ? 0 : y), xTicks: [0, 7, 14, 21, 29], xFmt: (i) => dm(U.days[i]), hoverFmt: (p) => `${dm(U.days[p.x])}: ${int(p.y)}`, empty: 'Noch keine Daten' }));
}

// ---------------------------------------------------------------- Umfrage
function stars(n) { return `<span class="dat-stars-s" aria-label="${n} von 5">${[1, 2, 3, 4, 5].map((i) => `<span class="${i <= n ? 'on' : ''}">${icon('star', { size: 14 })}</span>`).join('')}</span>`; }

function surveyHtml() {
  if (!SV) return '<p class="muted">Lade …</p>';
  const head = `<div class="admin-actions dat-sv-bar">
    ${SV.seasons.length ? `<label>Saison <select data-dat="svSeason">${SV.seasons.map((s) => `<option value="${s.season}" ${s.season === SV.season ? 'selected' : ''}>Saison ${int(s.season)} · ${int(s.n)} Antworten</option>`).join('')}</select></label>` : ''}
    ${SV.season !== null ? `<button type="button" class="btn ghost" data-dat="csv">${icon('doc', { size: 16 })} CSV herunterladen</button>` : ''}
    <label class="check"><input type="checkbox" data-dat="flagged" ${showFlagged ? 'checked' : ''}> Markierte Freitexte zeigen</label></div>`;
  if (SV.season === null) return `${head}<p class="muted">Noch keine Antworten. Die Umfrage erscheint im Saisonrückblick der zuletzt beendeten Saison${INFO && !INFO.survey ? ' – sie ist derzeit <b>abgeschaltet</b>' : ''}. Fragen stellst du unter Einstellungen → Umfrage am Saisonende ein.</p>`;
  const q = Object.fromEntries(SV.questions.map((x) => [x.id, x]));
  const dist = (id) => {
    const d = SV.dist[id] ?? {};
    const opts = [...new Set([...(q[id]?.options ?? []), ...Object.keys(d)])];
    return bars(opts.map((o) => ({ label: o, d30: d[o] ?? 0 })).sort((a, b) => b.d30 - a.d30));
  };
  const rd = SV.dist.rating ?? {};
  return `${head}
    <div class="kpis dat-kpis">${kpi('Antworten', int(SV.n))}${kpi('Gesamtnote', SV.ratingAvg ? `${num(SV.ratingAvg, 1)} / 5` : '–', SV.ratingAvg ? stars(Math.round(SV.ratingAvg)) : '')}${kpi('Markierte Freitexte', int(SV.flagged), 'Wortfilter')}</div>
    <div class="dat-grid">
      ${card(`${icon('star', { size: 18 })} ${esc(q.fun?.text ?? 'Spaß gemacht')}`, dist('fun'))}
      ${card(`${icon('warn', { size: 18 })} ${esc(q.annoy?.text ?? 'Genervt')}`, dist('annoy'))}
      ${card(`${icon('medal', { size: 18 })} ${esc(q.rating?.text ?? 'Gesamtnote')}`, bars([5, 4, 3, 2, 1].map((n) => ({ label: `${n} Sterne`, d30: rd[n] ?? 0 }))))}
    </div>
    ${card(`${icon('chat', { size: 18 })} Freitexte <small class="muted">${int(SV.texts.length)} · zufällige Reihenfolge</small>`, SV.texts.length ? `<ul class="dat-texts">${SV.texts.map((t) => `<li class="${t.flagged ? 'flag' : ''} ${t.hidden ? 'hid' : ''}">
        <span class="chip">${esc(t.q)}</span>${t.flagged ? `<span class="chip dat-flag">${icon('warn', { size: 12 })} Wortfilter</span>` : ''}
        <p>${t.text === null ? `<i class="muted">${t.hidden ? 'ausgeblendet' : 'ausgeblendet (Wortfilter) – „Markierte Freitexte zeigen“ wählen'}</i>` : esc(t.text)}</p>
        <span class="dat-t-act"><button type="button" class="btn ghost small" data-dat="hide" data-id="${t.id}" data-h="${t.hidden ? '0' : '1'}">${t.hidden ? 'Einblenden' : 'Ausblenden'}</button>
        <button type="button" class="btn ghost small danger" data-dat="svDel" data-id="${t.id}">Antwort löschen</button></span></li>`).join('')}</ul>` : '<p class="muted small">Keine Freitexte.</p>', 'dat-wide')}`;
}

// ---------------------------------------------------------------- Datenschutz
function privacyHtml() {
  const i = INFO ?? {};
  const row = (ok, text, hint = '') => `<li class="${ok ? 'ok' : 'todo'}">${icon(ok ? 'check-circle' : 'warn', { size: 16 })}<span>${text}${hint ? ` <small class="muted">${hint}</small>` : ''}</span></li>`;
  return `<div class="dat-grid">
    ${card(`${icon('shield-check', { size: 18 })} Datenschutzhinweis`, `<ul class="dat-check">
        ${row(i.operator, 'Betreiber eingetragen', i.operator ? '' : 'Einstellungen → Datenschutz &amp; Statistik')}
        ${row(i.contact, 'Kontakt für Datenschutzfragen eingetragen')}
        ${row(i.selfDelete, 'Spieler können ihr Konto selbst löschen')}
        ${row(true, `Nutzungsstatistik ${i.stats ? 'eingeschaltet (anonym)' : 'abgeschaltet'}`)}
        ${row(true, `Umfrage am Saisonende ${i.survey ? 'eingeschaltet' : 'abgeschaltet'}`)}</ul>
      <p><a class="btn ghost" href="/datenschutz" target="_blank" rel="noopener">${icon('eye', { size: 16 })} Hinweis ansehen</a></p>
      <p class="muted small">Die Seite wird aus den aktuellen Einstellungen erzeugt (Fristen, KI-Anbindung, Mailserver). Aufbewahrung von Audit-Log und Nachrichten: Einstellungen → Datenpflege; Fehlerberichte, Statistik und Umfrage: Einstellungen → Datenschutz &amp; Statistik.</p>`)}
    ${card(`${icon('trash', { size: 18 })} Löschanfrage ausführen`, `<p class="small">Für Spieler, die ihr Konto nicht selbst löschen können (z. B. Passwort vergessen). Gleiche Abwicklung wie die Selbstlöschung: Orders storniert, Battles beendet, Clan/Fonds/Partei abgewickelt, Journal und Nachrichten gelöscht, Name in Historien ersetzt.</p>
      <form class="dat-form" data-form="del"><div class="field"><label for="datDelN">Spielername</label><input id="datDelN" autocomplete="off" required></div>
      <div class="field"><label for="datDelC">Spielername zur Bestätigung wiederholen</label><input id="datDelC" autocomplete="off" required></div>
      <button type="submit" class="btn dat-danger">Konto löschen</button></form>`)}
    ${card(`${icon('doc', { size: 18 })} Auskunft (Datenexport)`, `<p class="small">Alle Daten zu einem Konto als JSON – für eine Auskunftsanfrage per E-Mail. Spieler können das auch selbst (Profil → Meine Daten).</p>
      <form class="dat-form" data-form="exp"><div class="field"><label for="datExpN">Spielername</label><input id="datExpN" autocomplete="off" required></div>
      <button type="submit" class="btn ghost">JSON herunterladen</button></form>`)}
  </div>`;
}

// ---------------------------------------------------------------- Rahmen
const TABS = [['usage', 'Nutzung', 'chart-up'], ['survey', 'Umfrage', 'chat'], ['privacy', 'Datenschutz', 'shield']];
export function dataHtml() {
  if (!TABS.some((t) => t[0] === tab)) tab = 'usage';
  const body = err ? `<p class="err-line">${esc(err)}</p>` : tab === 'usage' ? usageHtml() : tab === 'survey' ? surveyHtml() : privacyHtml();
  return `${areaHead('data')}<div class="subtabs" role="tablist" aria-label="Daten">${TABS.map(([id, l, ic]) => `<button type="button" role="tab" data-dattab="${id}" aria-selected="${id === tab}">${icon(ic)} ${esc(l)}</button>`).join('')}</div>
    <div class="dat-admin" role="tabpanel">${body}</div>`;
}
function paintSec() {
  const el = document.querySelector('#sec-data');
  if (!el || !isOn()) return;
  el.innerHTML = dataHtml();
  if (tab === 'usage') drawUsage();
}

export async function loadData() {
  err = '';
  try {
    if (!INFO) INFO = await api('/api/admin/data/info');
    if (tab === 'usage') U = await api('/api/admin/data/usage');
    else if (tab === 'survey') SV = await api(`/api/admin/data/survey?${svSeason ? `season=${svSeason}&` : ''}${showFlagged ? 'flagged=1' : ''}`);
    else INFO = await api('/api/admin/data/info');
  } catch (e) { err = e.message; }
  paintSec();
}

async function download(url, fallback) {
  const r = await fetch(url, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!r.ok) { let j = null; try { j = await r.json(); } catch { /* egal */ } throw new Error(j?.error || `Fehler ${r.status}`); }
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? fallback;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function initDataAdmin() {
  document.addEventListener('click', async (e) => {
    const sec = e.target.closest?.('#sec-data');
    if (!sec) return;
    const t = e.target.closest('[data-dattab]');
    if (t) { tab = t.dataset.dattab; localStorage.setItem('wibo.admin.dat', tab); paintSec(); loadData(); return; }
    const b = e.target.closest('[data-dat]');
    if (!b || b.tagName === 'SELECT' || b.type === 'checkbox') return;
    try {
      if (b.dataset.dat === 'csv') await download(`/api/admin/data/survey.csv?season=${SV.season}${showFlagged ? '&flagged=1' : ''}`, `umfrage-${SV.season}.csv`);
      else if (b.dataset.dat === 'hide') { await api(`/api/admin/data/survey/${b.dataset.id}`, { method: 'POST', body: { hidden: b.dataset.h === '1' } }); await loadData(); }
      else if (b.dataset.dat === 'svDel') {
        if (!(await ask({ title: 'Antwort löschen?', text: 'Die ganze Antwort (Auswahl, Freitexte, Note) wird endgültig entfernt.', ok: 'Löschen', danger: true }))) return;
        await api(`/api/admin/data/survey/${b.dataset.id}`, { method: 'DELETE' }); toast('Antwort gelöscht.', 'ok'); await loadData();
      }
    } catch (ex) { toast(ex.message, 'err'); }
  });
  document.addEventListener('change', (e) => {
    const c = e.target.closest?.('#sec-data [data-dat]');
    if (!c) return;
    if (c.dataset.dat === 'flagged') { showFlagged = c.checked; loadData(); }
    else if (c.dataset.dat === 'svSeason') { svSeason = Number(c.value); loadData(); }
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest?.('#sec-data [data-form]');
    if (!f) return;
    e.preventDefault();
    try {
      if (f.dataset.form === 'del') {
        const name = f.querySelector('#datDelN').value.trim(), confirm = f.querySelector('#datDelC').value.trim();
        if (!(await ask({ title: `Konto „${name}“ löschen?`, text: 'Das lässt sich nicht rückgängig machen.', ok: 'Endgültig löschen', danger: true }))) return;
        await api('/api/admin/data/delete', { method: 'POST', body: { name, confirm } });
        toast(`Konto „${name}“ gelöscht.`, 'ok');
        f.reset();
      } else if (f.dataset.form === 'exp') {
        const name = f.querySelector('#datExpN').value.trim();
        await download(`/api/admin/data/export?name=${encodeURIComponent(name)}`, 'export.json');
      }
    } catch (ex) { toast(ex.message, 'err'); }
  });
}
