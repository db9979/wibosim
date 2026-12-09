// Clans & Fonds: eigener Clan (Mitglieder, Einladungen, Pinnwand), Clan-Fonds (NAV, Bestände, Anteile,
// Einzahlen/Zurückgeben, Handel durch den Manager), Clan-Rangliste und Clan-Suche.
import { emptyArt } from './art.js';
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, ask, openModal, gl } from './ui.js';
import { renderComments } from './social.js';
import { esc, $, int, num, eur, chg, frac, when, dateY, patch, player, debounce } from './util.js';
import { logo } from './logos.js';
import { accBandHtml } from './acct.js';
import { chronicleHtml, fundLettersHtml } from './playerai.js';
import { ppAttrs, ppRowHtml, fetchPlayers, forgetPlayers, fieldError } from './playerpick.js';

let navigate = () => {};
let query = '';

/** patch(), aber Eingaben (data-k) behalten ihren Wert, wenn der Inhalt neu gezeichnet wird */
function keepPatch(el, html) {
  if (!el) return;
  const vals = new Map();
  for (const i of el.querySelectorAll('input[data-k], select[data-k]')) vals.set(i.dataset.k, i.type === 'checkbox' ? i.checked : i.value);
  if (!patch(el, html)) return;
  for (const i of el.querySelectorAll('input[data-k], select[data-k]')) {
    if (!vals.has(i.dataset.k)) continue;
    if (i.type === 'checkbox') i.checked = vals.get(i.dataset.k); else i.value = vals.get(i.dataset.k);
  }
}

// ================================================================ Bausteine
function invitesHtml(list) {
  if (!list?.length) return '';
  return list.map((i) => `<div class="card invite" role="alert"><div class="body">Einladung in den Clan <b>[${esc(i.tag)}] ${esc(i.name)}</b> <span class="muted small">(${int(i.members)} Mitglieder, ${when(i.ts)})</span>
    <div class="row-actions"><button type="button" class="btn buy" data-act="clanJoin" data-id="${esc(i.clubId)}">Annehmen</button><button type="button" class="btn ghost" data-act="clanDecline" data-id="${esc(i.clubId)}">Ablehnen</button></div></div></div>`).join('');
}

function createHtml() {
  return `<div class="card"><h2 class="card-h">Clan gründen</h2><div class="body">
    <form id="clanCreateForm">
      <div class="row2"><div class="field"><label for="clName">Name (3–24 Zeichen)</label><input id="clName" data-k="clName" required minlength="3" maxlength="24" autocomplete="off" placeholder="z. B. Nordlicht Kapital"></div>
      <div class="field"><label for="clTag">Kürzel (2–4 Großbuchstaben)</label><input id="clTag" data-k="clTag" required minlength="2" maxlength="4" autocomplete="off" placeholder="NLK" class="upper"></div></div>
      <label class="check"><input type="checkbox" id="clOpen" data-k="clOpen" checked> Offener Beitritt (sonst nur auf Einladung)</label>
      <div class="row-actions"><button type="submit" class="btn">Clan gründen</button></div>
      <p class="muted small">Du kannst nur in einem Clan sein. Max. ${int(S.clans?.maxMembers ?? 12)} Mitglieder. Als Gründer verwaltest du den Clan und später den Clan-Fonds.</p>
    </form></div></div>`;
}

function clubHtml(c) {
  const founder = c.isFounder;
  const members = c.members.map((m) => `<tr><td>${m.online ? '<span class="online" aria-label="online">●</span> ' : ''}${player(m.name, { av: 26 })}${m.founder ? ' <span class="badge-s earn">Gründer</span>' : ''}<small class="muted block">seit ${dateY(m.joinedAt)} · Stufe ${int(m.level)}</small></td>
    <td class="num">${chg(m.returnPct)}</td><td class="num">${int(m.trades)}${m.ranked ? '' : ' <span class="muted small" title="noch nicht gewertet">(–)</span>'}</td>
    <td>${founder && !m.founder ? `<button type="button" class="btn ghost small" data-act="clanKick" data-name="${esc(m.name)}">Entfernen</button>` : ''}</td></tr>`).join('');
  return `<div class="card"><h2 class="card-h"><span>[${esc(c.tag)}] ${esc(c.name)}</span><button type="button" class="btn ghost small" data-act="clanLeave">Clan verlassen</button></h2><div class="body">
    <div class="kpis big">
      <div><small>Clan-Rang</small><b>${c.rank ? int(c.rank) : '–'}</b></div>
      <div><small>Ø Saisonrendite</small><b>${c.returnPct === null ? '<span class="muted small">noch keine Wertung</span>' : chg(c.returnPct)}</b></div>
      <div><small>Mitglieder</small><b>${int(c.members.length)} / ${int(c.maxMembers)}</b></div>
      <div><small>Gewertet</small><b>${int(c.ranked)}</b><small>ab ${int(c.minTrades)} Trades</small></div>
      <div><small>Beitritt</small><b class="small">${c.open ? 'offen' : 'auf Einladung'}</b></div>
      <div><small>Gründer</small><b class="small">${esc(c.founder)}</b></div>
    </div>
    ${founder ? `<div class="grid2 tight">
      <form class="inline-form" id="clanInviteForm"><label class="sr" for="clInvite">Spieler in den Clan einladen</label><input id="clInvite" data-k="clInvite" ${ppAttrs('clan')} placeholder="Spieler suchen und einladen" minlength="3" maxlength="20"><button type="submit" class="btn">Einladen</button></form>
      <label class="check"><input type="checkbox" data-act="clanOpen" ${c.open ? 'checked' : ''}> Offener Beitritt</label></div>
      ${c.invites.length ? `<p class="small muted">Offene Einladungen: ${c.invites.map((i) => esc(i.name)).join(', ')}</p>` : ''}` : ''}
    </div>
    <div class="body flush scroll-x"><table><thead><tr><th>Mitglied</th><th class="num">Rendite</th><th class="num">Trades</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>${members}</tbody></table></div>${c.chronicle?.length || c.fundLetters?.length ? `<div class="body spk-clan">${fundLettersHtml(c.fundLetters)}${chronicleHtml(c.chronicle)}</div>` : ''}</div>`;
}

// ================================================================ Vorschläge für den Clan (Gründer, solange Plätze frei sind)
let sugg = { ts: 0, list: [], loading: false, clubId: null };
const SUGG_MS = 90_000;
async function loadSuggestions(c, { fresh = false } = {}) {
  if (sugg.loading) return;
  if (!fresh && sugg.clubId === c.id && Date.now() - sugg.ts < SUGG_MS) return;
  sugg.loading = true;
  try {
    const d = await fetchPlayers('clan', '', { fresh });
    sugg = { ts: Date.now(), list: (d.players ?? []).filter((p) => p.ok).slice(0, 5), loading: false, clubId: c.id };
  } catch { sugg = { ...sugg, ts: Date.now(), loading: false, clubId: c.id }; }
  if (S.view === 'clans') render();
}
function suggestHtml(c) {
  if (!c.isFounder || c.members.length >= c.maxMembers) return '';
  if (sugg.clubId !== c.id || Date.now() - sugg.ts > SUGG_MS) loadSuggestions(c);
  if (!sugg.list.length) return '';
  const free = c.maxMembers - c.members.length;
  return `<div class="card pp-sugg"><h2 class="card-h"><span>Vorschläge für deinen Clan</span><span class="muted small">${int(free)} ${free === 1 ? 'Platz' : 'Plätze'} frei</span></h2><div class="body">
    <ul class="plain pp-sugg-list">${sugg.list.map((p) => `<li class="pp-sugg-row"><button type="button" class="pp-sugg-p" data-act="profile" data-name="${esc(p.name)}" aria-label="Profil von ${esc(p.name)}">${ppRowHtml(p, { size: 40, chip: false })}</button>
      <button type="button" class="btn small" data-act="clanInviteName" data-name="${esc(p.name)}" aria-label="${esc(p.name)} einladen">Einladen</button></li>`).join('')}</ul>
    <p class="muted small">Aktive Spieler ohne Clan auf ähnlichem Niveau. Eingeladene verschwinden aus der Liste.</p></div></div>`;
}

/** Mandat, Zugriff, Erfolgsgebühr und Meldungen zum Vorlaufhandel (Mitglieder sehen alles, die Leitung kann ändern) */
function fundRulesHtml(c, f) {
  if (!f.mandate) return '';
  const lead = c.isFounder;
  const mandate = lead
    ? `<label>Mandat <select id="fMandate" data-k="fMandate">${f.mandates.map((m) => `<option value="${esc(m.key)}" ${m.key === f.mandate.kind ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>`
    : `<b>${esc(f.mandate.label)}</b>`;
  const maxPos = f.mandate.kind === 'frei' ? 'ohne Grenze je Wert' : `höchstens ${num(f.mandate.maxPosPct, 1)} % des Fondsvermögens in einem Wert`;
  const others = c.members.filter((m) => !m.founder);
  const mgrNames = new Set(f.managers.filter((m) => !m.lead).map((m) => m.name));
  const access = lead
    ? `<form id="fundAccessForm" class="f-access"><label>Wer handelt <select id="fAccess" data-k="fAccess"><option value="leitung" ${f.access === 'leitung' ? 'selected' : ''}>nur die Clanleitung</option><option value="manager" ${f.access === 'manager' ? 'selected' : ''}>Clanleitung und benannte Manager</option></select></label>
        ${others.length ? `<fieldset class="row wrap"><legend class="small">Benannte Manager (höchstens ${int(f.managersMax)})</legend>${others.map((m) => `<label class="check"><input type="checkbox" name="fMgr" value="${esc(m.name)}" ${mgrNames.has(m.name) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('')}</fieldset>` : ''}
        <button type="submit" class="btn small">Zugriff speichern</button></form>`
    : `<p class="small">Handeln dürfen: ${f.managers.map((m) => esc(m.name)).join(', ')}</p>`;
  const pf = f.perf;
  const perf = pf && pf.rate > 0 ? `<p class="small">${gl('Erfolgsgebühr')}: ${num(pf.rate * 100, 0)} % vom Fondsgewinn der Saison, höchstens ${eur(pf.cap, 0)} – aufgeteilt nach Fondsorders, ausgezahlt bei der Auflösung zum Saisonende. Stand jetzt: Gewinn ${eur(pf.gain, 0)}, Gebühr ${eur(pf.fee, 0)}${pf.shares.length ? ` (${pf.shares.map((x) => `${esc(x.name)} ${int(x.orders)} Order${x.orders === 1 ? '' : 's'}${x.forfeited ? ', verwirkt' : ''}`).join('; ')})` : ''}.</p>` : '';
  const flags = f.flags?.length ? `<div class="f-flags"><p class="small warn">${gl('Vorlaufhandel')} gemeldet:</p><ul class="small">${f.flags.map((x) => `<li>${when(x.ts)}: ${esc(x.name)} – ${int(x.ownQty)} ${esc(x.symbol)} im eigenen Depot ${x.side === 'buy' ? 'gekauft' : 'verkauft'}, etwa ${int(x.mins)} Handelsminuten später ${int(x.fundQty)} Stück für den Fonds (Saison ${int(x.season)}, Erfolgsgebühr verwirkt)</li>`).join('')}</ul></div>` : '';
  const log = f.log?.length ? `<details class="small"><summary>Protokoll der Fondsregeln</summary><ul>${f.log.map((l) => `<li>${when(l.ts)}: ${esc(l.text)}</li>`).join('')}</ul></details>` : '';
  return `<div class="f-rules"><h3 class="h4">${gl('Fondsmandat')} und Aufsicht</h3>
    <p class="small">Mandat: ${mandate} <span class="muted">– ${esc(f.mandate.desc)} Neue Käufe werden geprüft, ${maxPos}.</span></p>
    ${access}${perf}
    <p class="muted small">Wer für den Fonds handelt und kurz vorher (bis ${int(f.frontMin)} Handelsminuten) im eigenen Depot denselben Wert in dieselbe Richtung handelt, wird dem Clan gemeldet und verliert seine Erfolgsgebühr der Saison.</p>
    ${flags}${log}</div>`;
}

function fundHtml(c) {
  const f = c.fund;
  if (!f) {
    return `<div class="card"><h2 class="card-h">Clan-Fonds</h2><div class="body">
      <p>Ein Clan-Fonds ist ein gemeinsames Depot: Mitglieder zahlen Geld aus ihrem Hauptdepot ein und erhalten Anteile zum aktuellen Anteilswert (NAV, Start ${num(100)} €). Die Clanleitung (und auf Wunsch benannte Manager) handelt den Fonds unter einem Mandat; Gewinne und Verluste tragen alle Anleger anteilig.</p>
      ${c.isFounder ? '<button type="button" class="btn" data-act="fundOpen">Fonds auflegen</button>' : '<p class="muted">Der Gründer hat noch keinen Fonds aufgelegt.</p>'}
    </div></div>`;
  }
  const pos = f.positions.map((x) => `<tr><td><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 24 })}<b>${esc(x.symbol)}</b></button></td><td class="num">${int(x.qty)}</td><td class="num">${num(x.avgCost)}</td><td class="num">${num(x.last)}</td><td class="num">${eur(x.value, 0)}</td><td class="num">${chg(x.pnlPct)}</td><td class="num">${frac(x.weight, 1)}</td></tr>`).join('');
  const holders = f.holders.map((h) => `<tr><td>${player(h.name)}</td><td class="num">${num(h.units, 2)}</td><td class="num">${eur(h.value, 0)}</td><td class="num">${frac(h.share, 1)}</td></tr>`).join('');
  return `<div class="card"><h2 class="card-h"><span>Clan-Fonds <span class="muted small">Manager: ${esc(f.manager)}</span></span>${f.isManager ? '<button type="button" class="btn small" data-act="fundTicket">Mit dem Fonds handeln</button>' : ''}</h2><div class="body">
    ${f.isManager && S.fundPortfolio ? accBandHtml('fund', { lead: 'Du verwaltest den' }) : ''}
    <div class="kpis big">
      <div><small>Anteilswert (NAV)</small><b>${num(f.nav)} €</b></div>
      <div><small>seit Auflage</small><b>${chg(f.returnPct)}</b></div>
      <div><small>Fondsvermögen</small><b>${eur(f.equity, 0)}</b></div>
      <div><small>Freie Liquidität</small><b>${eur(f.free, 0)}</b></div>
      <div><small>Anteile im Umlauf</small><b>${num(f.totalUnits, 2)}</b></div>
      <div><small>Meine Anteile</small><b>${num(f.myUnits, 2)}</b><small>${eur(f.myValue)}</small></div>
    </div>
    ${c.member ? fundRulesHtml(c, f) : ''}
    <div class="grid2 tight">
      ${c.member ? `<form id="fundInvestForm"><div class="field"><label for="fInvest">Einzahlen (€, aus dem Hauptdepot)</label><input id="fInvest" data-k="fInvest" type="number" inputmode="decimal" min="${f.minInvest}" step="100" placeholder="${int(f.minInvest)} oder mehr"></div>
        <button type="submit" class="btn buy">Einzahlen</button>
        <p class="muted small">Kaufkraft im Hauptdepot: ${eur(S.portfolio?.available)}${f.maxInvest ? ` · max. ${eur(f.maxInvest, 0)} je Spieler` : ''}</p></form>` : '<p class="muted small">Nur Mitglieder können einzahlen.</p>'}
      <form id="fundRedeemForm" data-clan="${esc(c.id)}"><div class="field"><label for="fRedeem">Anteile zurückgeben</label><input id="fRedeem" data-k="fRedeem" type="number" inputmode="decimal" min="0.0001" step="any" max="${f.myUnits}" placeholder="Anzahl Anteile" ${f.myUnits > 0 ? '' : 'disabled'}></div>
        <div class="row-actions"><button type="submit" class="btn sell" ${f.myUnits > 0 ? '' : 'disabled'}>Zurückgeben</button><button type="button" class="btn ghost" data-act="fundRedeemAll" data-id="${esc(c.id)}" ${f.myUnits > 0 ? '' : 'disabled'}>Alle</button></div>
        <p class="muted small">Auszahlung zum NAV, nur bis zur freien Liquidität des Fonds.</p></form>
    </div>
    <p class="muted small">Fondsanteile zählen zu deinem Depotwert (Ranglisten, Saisonrendite) – Kaufkraft und Margin nicht. Zum Saisonende wird der Fonds zum letzten Kurs aufgelöst und ausgezahlt.${f.feeRate ? ` Verwaltungsgebühr ${frac(f.feeRate, 2)} p. a. an den Manager (bisher ${eur(f.feesPaid)}).` : ''}</p>
    </div>
    <div class="body flush scroll-x"><h3 class="h4 pad">Bestände</h3>${pos ? `<table><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Ø Einstand</th><th class="num">Kurs</th><th class="num">Wert</th><th class="num">G/V</th><th class="num">Gewicht</th></tr></thead><tbody>${pos}</tbody></table>` : `<p class="muted pad">Nur Bargeld (${eur(f.cash, 0)}).</p>`}</div>
    <div class="body flush scroll-x"><h3 class="h4 pad">Anleger</h3>${holders ? `<table><thead><tr><th>Anleger</th><th class="num">Anteile</th><th class="num">Wert</th><th class="num">Anteil</th></tr></thead><tbody>${holders}</tbody></table>` : '<p class="muted pad">Noch keine Einzahlungen.</p>'}</div></div>`;
}

function holdingsHtml(list) {
  const other = (list ?? []).filter((h) => !h.member);
  if (!other.length) return '';
  return `<div class="card"><h2 class="card-h">Anteile an anderen Fonds</h2><div class="body flush scroll-x"><table><thead><tr><th>Fonds</th><th class="num">Anteile</th><th class="num">NAV</th><th class="num">Wert</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
    ${other.map((h) => `<tr><td>[${esc(h.tag)}] ${esc(h.name)}</td><td class="num">${num(h.units, 2)}</td><td class="num">${num(h.nav)}</td><td class="num">${eur(h.value)}</td><td><button type="button" class="btn ghost small" data-act="fundRedeemAll" data-id="${esc(h.clubId)}">Alle zurückgeben</button></td></tr>`).join('')}</tbody></table></div></div>`;
}

function rankingHtml() {
  const r = S.clans?.ranking ?? [];
  return `<div class="card"><h2 class="card-h">Clan-Rangliste</h2><div class="body flush scroll-x">${r.length ? `<table><thead><tr><th class="num">#</th><th>Clan</th><th class="num">Ø Rendite</th><th class="num">Gewertet</th><th class="num">NAV</th></tr></thead><tbody>
    ${r.map((c) => `<tr class="${S.clan?.club?.id === c.id ? 'me' : ''}"><td class="num">${int(c.rank)}</td><td><button type="button" class="plink" data-act="clanShow" data-id="${esc(c.id)}">[${esc(c.tag)}] ${esc(c.name)}</button></td><td class="num">${chg(c.returnPct)}</td><td class="num">${int(c.ranked)} / ${int(c.members)}</td><td class="num">${c.nav ? num(c.nav) : '–'}</td></tr>`).join('')}</tbody></table>`
    : `<div class="pad">${emptyArt('clan', `Noch kein Clan in der Wertung – Mitglieder brauchen mind. ${int(S.clans?.minTrades ?? 5)} Trades.`, { size: 'sm' })}</div>`}</div></div>`;
}

function resultsHtml() {
  const list = S.clans?.results ?? [];
  const mine = S.clan?.club?.id;
  if (!list.length) return `<p class="muted">${query ? 'Kein Clan gefunden.' : 'Noch gibt es keine Clans – gründe den ersten!'}</p>`;
  return `<ul class="plain clan-list">${list.map((c) => `<li><button type="button" class="plink" data-act="clanShow" data-id="${esc(c.id)}"><b>[${esc(c.tag)}]</b> ${esc(c.name)}</button>
    <span class="muted small">${int(c.members)} / ${int(S.clans.maxMembers)} · ${c.returnPct === null ? 'ohne Wertung' : `Ø ${chg(c.returnPct)}`}${c.nav ? ` · Fonds ${num(c.nav)}` : ''}</span>
    ${loggedIn() && !mine && c.open && c.members < S.clans.maxMembers ? `<button type="button" class="btn ghost small" data-act="clanJoin" data-id="${esc(c.id)}">Beitreten</button>` : `<span class="chip">${c.id === mine ? 'dein Clan' : c.open ? (c.members >= S.clans.maxMembers ? 'voll' : 'offen') : 'nur Einladung'}</span>`}</li>`).join('')}</ul>`;
}

// ================================================================ Ansicht
function render() {
  const el = $('#v-clans');
  if (!el) return;
  if (!el.querySelector('#clMain')) {
    el._html = null;
    el.innerHTML = `<div class="page"><div id="clMain"></div>
      <div class="card" id="clWallCard" hidden><h2 class="card-h">Pinnwand <span class="muted small">nur für Mitglieder</span></h2><div class="body" id="clWall"></div></div>
      <div class="grid2"><div id="clRanking"></div>
        <div class="card"><h2 class="card-h">Clans finden</h2><div class="body">
          <form class="inline-form" id="clanSearchForm" role="search"><label class="sr" for="clSearch">Clan suchen</label><input id="clSearch" placeholder="Name oder Kürzel" autocomplete="off" maxlength="30"><button type="submit" class="btn ghost">Suchen</button></form>
          <div id="clResults"></div></div></div></div></div>`;
  }
  const d = S.clan;
  let main;
  if (!loggedIn()) main = '<div class="card"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um einen Clan zu gründen oder beizutreten. Rangliste und Suche siehst du unten.</p></div></div>';
  else if (!d) main = '<p class="muted pad">Lade …</p>';
  else if (!d.club) main = `${invitesHtml(d.invites)}${createHtml()}${holdingsHtml(d.holdings)}`;
  else main = `${invitesHtml(d.invites)}<div class="grid2">${clubHtml(d.club)}${fundHtml(d.club)}</div>${suggestHtml(d.club)}${holdingsHtml(d.holdings)}`;
  keepPatch($('#clMain'), main);
  const wall = d?.club?.wall;
  $('#clWallCard').hidden = !wall;
  if (wall) renderComments($('#clWall'), wall);
  patch($('#clRanking'), rankingHtml());
  patch($('#clResults'), resultsHtml());
}

export async function loadClan() {
  if (!loggedIn()) return;
  try { S.clan = (await request('clan')).clan; changed('clan'); } catch (e) { toast(e.message, 'err'); }
}
async function loadClans() {
  try { S.clans = (await request('clans', { q: query })).clans; changed('clan'); } catch { /* egal */ }
}

async function showClanModal(id) {
  try {
    const c = (await request('clan', { clanId: id })).clan.club;
    const mine = S.clan?.club;
    openModal(`<h2>[${esc(c.tag)}] ${esc(c.name)}</h2>
      <div class="kpis"><div><small>Rang</small><b>${c.rank ? int(c.rank) : '–'}</b></div><div><small>Ø Rendite</small><b>${c.returnPct === null ? '–' : chg(c.returnPct)}</b></div>
        <div><small>Mitglieder</small><b>${int(c.members.length)} / ${int(c.maxMembers)}</b></div><div><small>Beitritt</small><b class="small">${c.open ? 'offen' : 'auf Einladung'}</b></div>
        ${c.fund ? `<div><small>Fonds-NAV</small><b>${num(c.fund.nav)}</b><small>${chg(c.fund.returnPct)}</small></div>` : ''}</div>
      <p class="muted small">Gegründet ${dateY(c.createdAt)} von ${esc(c.founder)}</p>
      <ul class="plain clan-mem">${c.members.map((m) => `<li>${player(m.name, { av: 22 })} ${chg(m.returnPct)}${m.founder ? ' <span class="badge-s earn">Gründer</span>' : ''}</li>`).join('')}</ul>
      ${fundLettersHtml(c.fundLetters)}${chronicleHtml(c.chronicle)}
      ${loggedIn() && !mine && c.open && c.members.length < c.maxMembers ? `<div class="dlg-actions"><button type="button" class="btn" data-act="clanJoin" data-id="${esc(c.id)}">Beitreten</button></div>` : ''}`, { label: `Clan ${c.name}`, cls: 'clan-modal' });
  } catch (e) { toast(e.message, 'err'); }
}

async function run(type, data, msg) {
  try {
    const r = await request(type, data);
    if (r.clan) { S.clan = r.clan; changed('clan'); }
    if (msg) toast(typeof msg === 'function' ? msg(r) : msg, 'ok');
    loadClans();
    request('portfolio').then((p) => { S.portfolio = p.portfolio; S.battlePortfolio = p.battlePortfolio; S.fundPortfolio = p.fundPortfolio ?? null; changed('portfolio'); }).catch(() => {});
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}

export function initClans(nav) {
  navigate = nav;
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'clanShow') showClanModal(a.dataset.id);
    else if (act === 'clanJoin') { if (await run('clanJoin', { clanId: a.dataset.id }, (r) => `Clan beigetreten${r.clan?.club ? `: [${r.clan.club.tag}] ${r.clan.club.name}` : ''} – willkommen!`)) document.querySelector('.modal-x')?.click(); }
    else if (act === 'clanInviteName') {
      const name = a.dataset.name;
      if (await run('clanInvite', { name }, `Einladung an ${name} gesendet.`)) { forgetPlayers('clan'); sugg.list = sugg.list.filter((p) => p.name !== name); render(); loadSuggestions(S.clan?.club ?? {}, { fresh: true }); }
    } else if (act === 'clanDecline') run('clanDecline', { clanId: a.dataset.id }, 'Einladung abgelehnt.');
    else if (act === 'clanLeave') {
      const c = S.clan?.club;
      const last = c && c.members.length === 1;
      if (await ask({ title: 'Clan verlassen?', text: last ? 'Du bist das letzte Mitglied: Der Clan wird aufgelöst, ein Fonds wird zum letzten Kurs geschlossen und ausgezahlt.' : c?.isFounder ? 'Die Clanführung (und die Verwaltung des Fonds) geht an das dienstälteste Mitglied. Deine Fondsanteile bleiben erhalten.' : 'Deine Fondsanteile bleiben erhalten und können jederzeit zurückgegeben werden.', ok: 'Verlassen', danger: true })) run('clanLeave', {}, 'Du hast den Clan verlassen.');
    } else if (act === 'clanKick') {
      if (await ask({ title: `${a.dataset.name} entfernen?`, text: 'Fondsanteile des Mitglieds bleiben erhalten.', ok: 'Entfernen', danger: true })) run('clanKick', { name: a.dataset.name }, `${a.dataset.name} wurde entfernt.`);
    } else if (act === 'clanOpen') run('clanSettings', { open: a.checked }, a.checked ? 'Beitritt ist jetzt offen.' : 'Beitritt nur noch auf Einladung.');
    else if (act === 'fundOpen') {
      if (await ask({ title: 'Clan-Fonds auflegen?', text: 'Mitglieder können dann Geld einzahlen. Du verwaltest den Fonds über das Orderticket (Konto „Clan-Fonds“). Handel zwischen Fonds und deinem eigenen Depot ist verboten.', ok: 'Fonds auflegen' })) run('fundOpen', {}, 'Fonds aufgelegt – Anteile zu 100 €.');
    } else if (act === 'fundRedeemAll') {
      if (await ask({ title: 'Alle Anteile zurückgeben?', text: 'Auszahlung zum aktuellen Anteilswert ins Hauptdepot.', ok: 'Zurückgeben' })) run('fundRedeem', { clanId: a.dataset.id, all: true }, (r) => `${num(r.result.units, 2)} Anteile zurückgegeben: ${eur(r.result.amount)}.`);
    } else if (act === 'fundTicket') {
      if (!S.fundPortfolio) { try { const p = await request('portfolio'); S.fundPortfolio = p.fundPortfolio ?? null; } catch { /* egal */ } }
      if (!S.fundPortfolio) { toast('Fondskonto nicht verfügbar', 'err'); return; }
      S.account = 'fund'; changed('account'); navigate('handeln');
    }
  });
  document.addEventListener('submit', async (e) => {
    const id = e.target.id;
    if (!['clanCreateForm', 'clanInviteForm', 'clanSearchForm', 'fundInvestForm', 'fundRedeemForm', 'fundAccessForm'].includes(id)) return;
    e.preventDefault();
    if (id === 'clanCreateForm') {
      if (await run('clanCreate', { name: $('#clName').value.trim(), tag: $('#clTag').value.trim().toUpperCase(), open: $('#clOpen').checked }, (r) => `Clan gegründet${r.clan?.club ? `: [${r.clan.club.tag}] ${r.clan.club.name}` : ''}.`)) { $('#clName') && ($('#clName').value = ''); }
    } else if (id === 'clanInviteForm') {
      const inp = $('#clInvite'), name = inp.value.trim();   // Wert erst beim Absenden lesen (Spielerauswahl)
      if (!name) { fieldError(inp, 'Bitte einen Spielernamen eingeben oder einen Vorschlag wählen'); return; }
      try {
        const r = await request('clanInvite', { name });
        if (r.clan) { S.clan = r.clan; changed('clan'); }
        toast(`Einladung an ${name} gesendet.`, 'ok');
        const now = $('#clInvite'); if (now) now.value = '';
        forgetPlayers('clan'); sugg.list = sugg.list.filter((p) => p.name !== name); render();
      } catch (err) { if (!fieldError($('#clInvite'), err.message)) toast(err.message, 'err'); }
    } else if (id === 'clanSearchForm') { query = $('#clSearch').value.trim(); loadClans(); }
    else if (id === 'fundInvestForm') {
      const amount = Number($('#fInvest').value);
      if (!(amount > 0)) { toast('Bitte einen Betrag eingeben', 'err'); return; }
      if (await run('fundInvest', { amount }, (r) => `${eur(r.result.amount)} eingezahlt: ${num(r.result.units, 2)} Anteile zu ${num(r.result.nav)} €.`)) $('#fInvest').value = '';
    } else if (id === 'fundAccessForm') {
      const access = $('#fAccess').value;
      const managers = [...e.target.querySelectorAll('input[name="fMgr"]:checked')].map((x) => x.value);
      run('fundAccess', { access, managers }, access === 'manager' && managers.length ? `Handeln dürfen jetzt: Clanleitung und ${managers.join(', ')}.` : 'Handeln darf nur die Clanleitung.');
    } else if (id === 'fundRedeemForm') {
      const units = Number($('#fRedeem').value);
      if (!(units > 0)) { toast('Bitte die Anzahl Anteile eingeben', 'err'); return; }
      if (await run('fundRedeem', { clanId: e.target.dataset.clan, units }, (r) => `${num(r.result.units, 2)} Anteile zurückgegeben: ${eur(r.result.amount)}.`)) $('#fRedeem').value = '';
    }
  });
  document.addEventListener('change', async (e) => {
    if (e.target?.id !== 'fMandate') return;
    const mandate = e.target.value;
    const label = e.target.selectedOptions?.[0]?.textContent ?? mandate;
    if (await ask({ title: `Mandat „${label}“ setzen?`, text: 'Bestehende Positionen bleiben. Neue Käufe für den Fonds werden ab jetzt gegen das Mandat und die größte Einzelposition geprüft. Alle Mitglieder werden benachrichtigt.', ok: 'Mandat setzen' })) run('fundMandate', { mandate }, `Mandat jetzt „${label}“.`);
    else render();
  });
  document.addEventListener('input', debounce((e) => { if (e.target.id === 'clSearch') { query = e.target.value.trim(); loadClans(); } }, 300));
  sub('clan', () => { if (S.view === 'clans') render(); });   // offene Einladungen zählt „Mein Tag“
  sub('profile', () => { if (loggedIn() && !S.clan) loadClan(); if (S.view === 'clans') render(); });
  sub('inbox', () => { if (S.inbox?.items?.[0]?.kind === 'clan' && !S.inbox.items[0].read) loadClan(); });
  setInterval(() => { if (S.view === 'clans' && document.visibilityState === 'visible') { loadClan(); loadClans(); } }, 15_000);
}

export function showClans() {
  render();
  loadClan();
  loadClans();
}
