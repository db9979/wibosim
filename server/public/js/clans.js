// Clans & Fonds: eigener Clan (Mitglieder, Einladungen, Pinnwand), Clan-Fonds (NAV, Bestände, Anteile,
// Einzahlen/Zurückgeben, Handel durch den Manager), Clan-Rangliste und Clan-Suche.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, ask, openModal, gl } from './ui.js';
import { renderComments } from './social.js';
import { esc, $, int, num, eur, chg, frac, when, dateY, patch, player, debounce, countdown, now } from './util.js';
import { logo } from './logos.js';
import { chronicleHtml, fundLettersHtml } from './playerai.js';
import { ppAttrs, ppRowHtml, fetchPlayers, forgetPlayers, fieldError } from './playerpick.js';
import { emblem, symbolIcon, loadClanMarks } from './clanmark.js';
import { EMB_SHAPES, EMB_PATTERNS, EMB_COLORS, EMB_SYMBOLS, EMB_BORDERS, fieldOk, symbolOk, fixEmblem, emblemKey, defaultEmblem, colorHex } from './art/emblem.js';
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { emptyArt } from './art.js';
import { unlBtnHtml } from './unlockui.js';   // Beitreten und Gründen erst ab der Stufe für Clans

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
// Aufbau wie „Mein Tag“ und „Politik“: Kennzahlen-Kopf mit dem wichtigsten nächsten Schritt, einheitliche Kartenköpfe
// (.ch-t), lange Listen gekürzt („Alle anzeigen“, .td-more), Nebensächliches aufklappbar (details.tm-fold)
const more = new Set();   // aufgeklappte Listen (mem, pos, rank, res)
const CAP = { mem: 6, pos: 5, rank: 8, res: 6 };
/** Liste kürzen; Knopf „Alle … anzeigen“ nur, wenn mehr als eine Zeile fehlt */
function capped(list, k) {
  const n = CAP[k], open = more.has(k);
  const shown = open || list.length <= n + 1 ? list : list.slice(0, n);
  const btn = list.length > n + 1 ? `<button type="button" class="td-more" data-act="clMore" data-k="${k}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, btn };
}
const kpi = (label, value, sub, to, urgent = false) => `<button type="button" class="td-kpi cl-k${urgent ? ' urgent' : ''}" data-act="clJump" data-to="${to}"><small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
const nextBox = (title, sub, btn) => `<div class="td-next cl-next"><span class="td-next-k">Als Nächstes</span><span class="td-next-t"><b>${title}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</span>${btn}</div>`;
const jumpBtn = (label, to) => `<button type="button" class="btn small" data-act="clJump" data-to="${to}">${label}</button>`;

/** Kopf: Clan, Fonds, eigene Anteile auf einen Blick und der eine nächste Schritt */
function headHtml(d) {
  if (!loggedIn() || !d) return '';
  const c = d.club, inv = d.invites ?? [];
  const k = [];
  let next = '';
  if (!c) {
    const own = (d.holdings ?? []).reduce((a, h) => a + h.value, 0);
    k.push(kpi('Einladungen', int(inv.length), inv.length ? inv.slice(0, 2).map((i) => `[${esc(i.tag)}]`).join(', ') : 'keine offen', 'clMain', inv.length > 0));
    k.push(kpi('Clans im Spiel', int(S.clans?.results?.length ?? 0), `${int(S.clans?.ranking?.length ?? 0)} in der Wertung`, 'clFindCard'));
    if (own) k.push(kpi('Fondsanteile', eur(own, 0), `an ${int(d.holdings.length)} Fonds`, 'clHold'));
    // offene Einladungen stehen gleich darunter als eigene Karten mit Annehmen/Ablehnen
    if (!inv.length) next = nextBox('Tritt einem Clan bei oder gründe einen', 'Gemeinsam anlegen: Clan-Fonds, Pinnwand und Clan-Rangliste.', jumpBtn('Clans finden', 'clSearch'));
  } else {
    const f = c.fund;
    k.push(kpi('Mein Clan', `${emblem(c.emblem, { size: 22, seed: c.id, cls: 'emb-kpi' })}[${esc(c.tag)}] <small>Rang ${c.rank ? int(c.rank) : '–'}</small>`, `${int(c.members.length)} / ${int(c.maxMembers)} Mitglieder · ${c.open ? 'offen' : 'auf Einladung'}`, 'clClubCard'));
    k.push(kpi(c.scorePct != null ? 'Ø Wertungsrendite' : 'Saisonrendite Ø', c.returnPct === null ? '–' : chg(c.scorePct ?? c.returnPct), `${int(c.ranked)} von ${int(c.members.length)} gewertet (ab ${int(c.minTrades)} Trades)${c.minRanked > 1 && c.ranked < c.minRanked ? ` · Rang ab ${int(c.minRanked)}` : ''}`, 'clClubCard'));
    const nOpen = f?.votes?.open?.length ?? 0, pend = pendingVote(f);
    k.push(f ? kpi('Clan-Fonds', `${num(f.nav)} €`, nOpen ? `${int(nOpen)} ${nOpen === 1 ? 'Abstimmung' : 'Abstimmungen'} offen${pend ? ' – deine Stimme fehlt' : ''}` : `${chg(f.returnPct)} seit Auflage · ${eur(f.equity, 0)}`, nOpen ? 'clVotes' : 'clFundCard', !!pend) : kpi('Clan-Fonds', 'keiner', c.isFounder ? 'du kannst ihn auflegen' : 'Gründer legt ihn auf', 'clFundCard', c.isFounder));
    if (f && f.myUnits !== undefined) k.push(kpi('Meine Anteile', eur(f.myValue, 0), `${num(f.myUnits, 2)} Anteile${f.totalUnits ? ` · ${frac(f.myUnits / f.totalUnits, 1)} des Fonds` : ''}`, 'clFundCard'));
    const free = c.maxMembers - c.members.length;
    if (inv.length) next = nextBox(`Einladung von [${esc(inv[0].tag)}] ${esc(inv[0].name)}`, 'Du kannst nur in einem Clan sein – erst austreten, dann annehmen.', jumpBtn('Ansehen', 'clMain'));
    else if (pend) next = nextBox('Abstimmung im Clan-Fonds offen', `${esc(pend.question)} Dein Gewicht: ${pc(pend.myWeight)} % · noch ${countdown(pend.endsAt - now())}.`, jumpBtn('Abstimmen', 'clVotes'));
    else if (!f && c.isFounder) next = nextBox('Clan-Fonds auflegen', 'Mitglieder zahlen ein, du handelst unter einem Mandat.', '<button type="button" class="btn small" data-act="fundOpen">Fonds auflegen</button>');
    else if (f && c.member && !(f.myUnits > 0)) next = nextBox('In den Clan-Fonds einzahlen', `Anteile zum NAV von ${num(f.nav)} € – ab ${eur(f.minInvest, 0)}.`, jumpBtn('Einzahlen', 'fInvest'));
    else if (f?.isManager && f.equity > 0 && f.free / f.equity > 0.3) next = nextBox(`${eur(f.free, 0)} freie Liquidität im Fonds`, `${frac(f.free / f.equity, 0)} des Fondsvermögens liegen als Bargeld.`, '<button type="button" class="btn small" data-act="fundTicket">Mit dem Fonds handeln</button>');
    else if (c.isFounder && free > 0) next = nextBox(`Noch ${int(free)} ${free === 1 ? 'Platz' : 'Plätze'} frei`, 'Lade aktive Spieler in deinen Clan ein.', jumpBtn('Einladen', 'clInvite'));
    else next = nextBox('Tausch dich mit deinem Clan aus', 'Die Pinnwand sehen nur Mitglieder.', jumpBtn('Zur Pinnwand', 'clWallCard'));
  }
  return `<div class="cl-kpis">${k.join('')}</div>${next}`;
}

function invitesHtml(list) {
  if (!list?.length) return '';
  return list.map((i) => `<div class="card invite cl-inv" role="alert"><div class="body"><span class="emb-row">${emblem(i.emblem, { size: 34, seed: i.clubId })}<span>Einladung in den Clan <b>[${esc(i.tag)}] ${esc(i.name)}</b> <span class="muted small">(${int(i.members)} Mitglieder, ${when(i.ts)})</span></span></span>
    <div class="row-actions"><button type="button" class="btn buy" data-act="clanJoin" data-id="${esc(i.clubId)}">Annehmen</button><button type="button" class="btn ghost" data-act="clanDecline" data-id="${esc(i.clubId)}">Ablehnen</button></div></div></div>`).join('');
}

function createHtml() {
  return `<div class="card"><h2 class="card-h"><span class="ch-t">Clan gründen</span></h2><div class="body">
    <form id="clanCreateForm">
      <div class="row2"><div class="field"><label for="clName">Name (3–24 Zeichen)</label><input id="clName" data-k="clName" required minlength="3" maxlength="24" autocomplete="off" placeholder="z. B. Nordlicht Kapital"></div>
      <div class="field"><label for="clTag">Kürzel (2–4 Großbuchstaben)</label><input id="clTag" data-k="clTag" required minlength="2" maxlength="4" autocomplete="off" placeholder="NLK" class="upper"></div></div>
      <div class="cl-row"><label class="check"><input type="checkbox" id="clOpen" data-k="clOpen" checked> Offener Beitritt (sonst nur auf Einladung)</label>
      ${unlBtnHtml('clans', 'Clan gründen', 'btn ghost') || '<button type="submit" class="btn">Clan gründen</button>'}</div>
      <p class="muted small">Du kannst nur in einem Clan sein. Max. ${int(S.clans?.maxMembers ?? 12)} Mitglieder. Als Gründer verwaltest du den Clan und später den Clan-Fonds.</p>
    </form></div></div>`;
}

function clubHtml(c) {
  const founder = c.isFounder;
  const { shown, btn } = capped(c.members, 'mem');
  const members = shown.map((m) => `<tr><td class="cl-name">${m.online ? '<span class="online" aria-label="online">●</span> ' : ''}${player(m.name, { av: 26 })}${m.founder ? ' <span class="badge-s earn">Gründer</span>' : ''}<small class="muted block">seit ${dateY(m.joinedAt)} · Stufe ${int(m.level)}</small></td>
    <td class="num" data-l="Rendite">${chg(m.returnPct)}</td><td class="num" data-l="Trades">${int(m.trades)}${m.ranked ? '' : ' <span class="muted small" title="noch nicht gewertet">(–)</span>'}</td>
    <td class="cl-act">${founder && !m.founder ? `<button type="button" class="btn ghost small" data-act="clanKick" data-name="${esc(m.name)}">Entfernen</button>` : ''}</td></tr>`).join('');
  const invite = founder ? `<form class="inline-form" id="clanInviteForm"><label class="sr" for="clInvite">Spieler in den Clan einladen</label><input id="clInvite" data-k="clInvite" ${ppAttrs('clan')} placeholder="Spieler suchen und einladen" minlength="3" maxlength="20"><button type="submit" class="btn">Einladen</button></form>
      ${c.invites.length ? `<p class="small muted cl-pend">Offene Einladungen: ${c.invites.map((i) => esc(i.name)).join(', ')}</p>` : ''}` : '';
  const chron = c.chronicle?.length ? `<details class="tm-fold"><summary>Clan-Chronik <small class="muted">${int(c.chronicle.length)} ${c.chronicle.length === 1 ? 'Saison' : 'Saisons'}</small></summary><div class="tm-fold-b spk-clan">${chronicleHtml(c.chronicle)}</div></details>` : '';
  const settings = `<details class="tm-fold"><summary>Mitgliedschaft${founder ? ' und Einstellungen' : ''} <small class="muted">gegründet ${dateY(c.createdAt)} von ${esc(c.founder)}</small></summary><div class="tm-fold-b">
      ${founder ? `<label class="check"><input type="checkbox" data-act="clanOpen" ${c.open ? 'checked' : ''}> Offener Beitritt</label>` : `<p class="small">Beitritt: ${c.open ? 'offen' : 'auf Einladung'}</p>`}
      <p class="muted small">In die Clan-Wertung zählt, wer mindestens ${int(c.minTrades)} Trades in der Saison hat.</p>
      <button type="button" class="btn ghost small" data-act="clanLeave">Clan verlassen</button></div></details>`;
  return `<div class="card" id="clClubCard"><h2 class="card-h emb-head"><span class="ch-t">${emblem(c.emblem, { size: 40, seed: c.id, label: `Wappen von [${c.tag}]` })}[${esc(c.tag)}] ${esc(c.name)}</span> <span class="muted small">${int(c.members.length)} / ${int(c.maxMembers)} Mitglieder</span></h2>
    ${invite ? `<div class="body cl-invite">${invite}</div>` : ''}
    <div class="body flush"><table class="cl-mem"><thead><tr><th>Mitglied</th><th class="num">Rendite</th><th class="num">Trades</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>${members}</tbody></table>${btn}</div>
    <div class="body cl-folds">${chron}${settings}</div></div>`;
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
  return `<div class="card pp-sugg"><h2 class="card-h"><span class="ch-t">Vorschläge für deinen Clan</span> <span class="muted small">${int(free)} ${free === 1 ? 'Platz' : 'Plätze'} frei</span></h2><div class="body">
    <ul class="plain pp-sugg-list">${sugg.list.map((p) => `<li class="pp-sugg-row"><button type="button" class="pp-sugg-p" data-act="profile" data-name="${esc(p.name)}" aria-label="Profil von ${esc(p.name)}">${ppRowHtml(p, { size: 40, chip: false })}</button>
      <button type="button" class="btn small" data-act="clanInviteName" data-name="${esc(p.name)}" aria-label="${esc(p.name)} einladen">Einladen</button></li>`).join('')}</ul>
    <p class="muted small">Aktive Spieler ohne Clan auf ähnlichem Niveau. Eingeladene verschwinden aus der Liste.</p></div></div>`;
}

// ================================================================ Abstimmungen im Clan-Fonds
let voteType = '';   // gewählte Art im Formular „Abstimmung starten“ (bleibt beim Neuzeichnen erhalten)
const pc = (x, d = 1) => num(x * 100, d).replace(/,0+$/, '');
const STATUS = { angenommen: 'earn', abgelehnt: 'halt', abgebrochen: '' };

/** offene Abstimmung, bei der ich noch nicht abgestimmt habe (für Kopf und „Als Nächstes“) */
const pendingVote = (f) => (f?.votes?.open ?? []).find((v) => v.canVote && !v.my) ?? null;

/** Balken: Ja und Nein in Prozent der stimmberechtigten Anteile, Strich beim Quorum */
function voteBar(v) {
  const y = Math.max(0, Math.min(1, v.yes)), n = Math.max(0, Math.min(1 - y, v.no));
  const label = `Ja ${pc(y)} %, Nein ${pc(n)} % der Anteile, Quorum ${pc(v.quorum, 0)} %`;
  return `<div class="cl-vbar" role="img" aria-label="${esc(label)}"><span class="cl-vy" style="width:${(y * 100).toFixed(1)}%"></span><span class="cl-vn" style="width:${(n * 100).toFixed(1)}%"></span><i class="cl-vq" style="left:${(Math.min(1, v.quorum) * 100).toFixed(1)}%" title="Quorum ${pc(v.quorum, 0)} %"></i></div>
    <p class="small cl-vlg"><span class="cl-vk y">Ja ${pc(y)} %</span><span class="cl-vk n">Nein ${pc(n)} %</span><span class="muted">abgestimmt ${pc(v.voted)} % · Quorum ${pc(v.quorum, 0)} % · ${int(v.ballots)} von ${int(v.eligible)} ${v.eligible === 1 ? 'Anleger' : 'Anlegern'}</span></p>`;
}

/** eine offene Abstimmung mit Ja/Nein; clanId für Anleger anderer Fonds */
function openVoteHtml(v, clanId) {
  const left = v.endsAt - now();
  const mine = v.canVote
    ? `<div class="cl-vact"><span class="small">Dein Gewicht: <b>${pc(v.myWeight)} %</b>${v.my ? ` · du hast mit <b>${v.my === 'yes' ? 'Ja' : 'Nein'}</b> gestimmt (änderbar)` : ''}</span>
        <span class="cl-vbtns"><button type="button" class="btn buy small${v.my === 'yes' ? ' on' : ''}" data-act="fundVote" data-id="${esc(v.id)}" data-clan="${esc(clanId)}" data-choice="yes" aria-pressed="${v.my === 'yes'}">Ja</button><button type="button" class="btn sell small${v.my === 'no' ? ' on' : ''}" data-act="fundVote" data-id="${esc(v.id)}" data-clan="${esc(clanId)}" data-choice="no" aria-pressed="${v.my === 'no'}">Nein</button></span></div>`
    : '<p class="muted small cl-vact">Du hältst keine stimmberechtigten Anteile (zählt, wer beim Start Anteile hielt).</p>';
  return `<div class="cl-vote" data-vote="${esc(v.id)}"><p class="cl-vq-t"><span class="badge-s auction">${esc(v.label)}</span> <b>${esc(v.question)}</b></p>
    <p class="muted small cl-vmeta">von ${esc(v.by)} · ${left > 0 ? `noch ${countdown(left)}` : 'wird ausgezählt'}</p>${voteBar(v)}${mine}</div>`;
}

/** Formular „Abstimmung starten“: nur die Arten, die ich gerade starten darf */
function voteFormHtml(c, f, V) {
  const allowed = V.types.filter((t) => !V.can[t.key]);
  if (!allowed.length) return '';
  if (!allowed.some((t) => t.key === voteType)) voteType = allowed[0].key;
  const opt = (k, label) => `<option value="${k}" ${voteType === k ? 'selected' : ''}>${esc(label)}</option>`;
  const fields = {
    mandate: `<label class="cl-vf">Neues Mandat<select data-k="vMandate" name="mandate">${f.mandates.filter((m) => m.key !== f.mandate.kind).map((m) => `<option value="${esc(m.key)}">${esc(m.label)}</option>`).join('')}</select></label>`,
    trade: `<label class="cl-vf">Wert<input data-k="vSym" name="symbol" required maxlength="8" autocomplete="off" placeholder="z. B. NVLT" class="upper"></label>
      <label class="cl-vf">Richtung<select data-k="vSide" name="side"><option value="buy">Kaufen</option><option value="sell">Verkaufen</option></select></label>
      <label class="cl-vf">Bis zu % des Fondsvermögens<input data-k="vPct" name="pct" type="number" inputmode="decimal" min="1" max="100" step="1" required value="${Math.min(100, Math.round(V.rules.tradePct + 5))}"></label>`,
    manager: `<label class="cl-vf">Neue Clanleitung und Fondsmanager<select data-k="vCand" name="candidate">${V.candidates.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label>`,
  };
  const hint = {
    mandate: 'Mit weiteren Anlegern ändert sich das Mandat nur per Abstimmung.',
    trade: `Angenommen wird die Order sofort zum Marktpreis aufgegeben (über den normalen Orderweg mit Mandatsprüfung). Ohne Abstimmung sind Fondsorders über ${pc(V.rules.tradePct / 100, 0)} % des Fondsvermögens gesperrt.`,
    manager: `Antrag ab ${pc(V.rules.minStake / 100, 0)} % der Fondsanteile. Angenommen übernimmt der Kandidat Clanleitung und Fondsverwaltung; offene Fondsorders werden gestrichen.`,
  };
  return `<details class="tm-fold cl-vstart"><summary>Abstimmung starten <small class="muted">${allowed.map((t) => esc(t.label)).join(', ')}</small></summary><div class="tm-fold-b">
    <form id="fundVoteForm" class="cl-vform" data-clan="${esc(c.id)}">
      <label class="cl-vf">Art<select id="fVoteType" data-k="vType" name="type">${allowed.map((t) => opt(t.key, t.label)).join('')}</select></label>
      ${fields[voteType]}
      <button type="submit" class="btn small">Abstimmung starten</button>
    </form><p class="muted small">${hint[voteType]}</p></div></details>`;
}

/** Abschnitt „Abstimmungen im Clan-Fonds“ in der Fondskarte */
function votesHtml(c, f) {
  const V = f.votes;
  if (!V) return '';
  const r = V.rules;
  const open = V.open.length ? V.open.map((v) => openVoteHtml(v, c.id)).join('') : '<p class="muted small cl-none">Gerade läuft keine Abstimmung.</p>';
  const past = V.past.length ? `<details class="tm-fold"><summary>Frühere Abstimmungen <small class="muted">${int(V.past.length)}</small></summary><ul class="plain tm-fold-b cl-vpast">${V.past.map((v) => `<li><span class="badge-s ${STATUS[v.status] ?? ''}">${esc(v.status)}</span> ${esc(v.question)}
      <small class="muted block">${when(v.decidedAt ?? v.endsAt)} · Ja ${pc(v.yes)} %, Nein ${pc(v.no)} %${v.result ? ` · ${esc(v.result)}` : ''}</small></li>`).join('')}</ul></details>` : '';
  return `<div class="body cl-votes" id="clVotes"><h2 class="h4 cl-sub">Abstimmungen im Clan-Fonds</h2>
    <p class="muted small cl-vrule">Abstimmen dürfen alle Anleger, <b>gewichtet nach ihren Fondsanteilen</b> (Stand beim Start, höchstens die noch gehaltenen). Angenommen ist ein Antrag mit mehr Ja als Nein, wenn mindestens ${pc(r.quorum, 0)} % der Anteile abgestimmt haben. Laufzeit ${int(r.hours)} Spielstunden oder bis das Ergebnis feststeht; je Art eine offene Abstimmung, danach ${int(r.coolH)} Spielstunden Pause.</p>
    ${open}${voteFormHtml(c, f, V)}${past}</div>`;
}

/** Mandat, Zugriff, Erfolgsgebühr und Meldungen zum Vorlaufhandel (Mitglieder sehen alles, die Leitung kann ändern) */
function fundRulesHtml(c, f) {
  if (!f.mandate) return '';
  const lead = c.isFounder;
  const direct = f.votes?.directMandate !== false;
  const mandate = lead && direct
    ? `<label class="cl-sel"><span class="sr">Mandat</span><select id="fMandate" data-k="fMandate">${f.mandates.map((m) => `<option value="${esc(m.key)}" ${m.key === f.mandate.kind ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>`
    : `<b>${esc(f.mandate.label)}</b>${lead ? ' <span class="small">(ändern per Abstimmung, weil weitere Anleger Anteile halten)</span>' : ''}`;
  const maxPos = f.mandate.kind === 'frei' ? 'ohne Grenze je Wert' : `höchstens ${num(f.mandate.maxPosPct, 1)} % des Fondsvermögens in einem Wert`;
  const others = c.members.filter((m) => !m.founder);
  const mgrNames = new Set(f.managers.filter((m) => !m.lead).map((m) => m.name));
  const access = lead
    ? `<form id="fundAccessForm" class="f-access"><label class="cl-sel">Wer handelt <select id="fAccess" data-k="fAccess"><option value="leitung" ${f.access === 'leitung' ? 'selected' : ''}>nur die Clanleitung</option><option value="manager" ${f.access === 'manager' ? 'selected' : ''}>Clanleitung und benannte Manager</option></select></label>
        ${others.length ? `<fieldset class="cl-mgrs"><legend class="small">Benannte Manager (höchstens ${int(f.managersMax)})</legend>${others.map((m) => `<label class="check"><input type="checkbox" name="fMgr" value="${esc(m.name)}" ${mgrNames.has(m.name) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('')}</fieldset>` : ''}
        <button type="submit" class="btn small">Zugriff speichern</button></form>`
    : `<p class="small">Handeln dürfen: ${f.managers.map((m) => esc(m.name)).join(', ')}</p>`;
  const pf = f.perf;
  const perf = pf && pf.rate > 0 ? `<p class="small">${gl('Erfolgsgebühr')}: ${num(pf.rate * 100, 0)} % vom Fondsgewinn der Saison, höchstens ${eur(pf.cap, 0)} – aufgeteilt nach Fondsorders, ausgezahlt bei der Auflösung zum Saisonende. Stand jetzt: Gewinn ${eur(pf.gain, 0)}, Gebühr ${eur(pf.fee, 0)}${pf.shares.length ? ` (${pf.shares.map((x) => `${esc(x.name)} ${int(x.orders)} Order${x.orders === 1 ? '' : 's'}${x.forfeited ? ', verwirkt' : ''}`).join('; ')})` : ''}.</p>` : '';
  const flags = f.flags?.length ? `<div class="f-flags"><p class="small warn">${gl('Vorlaufhandel')} gemeldet:</p><ul class="small">${f.flags.map((x) => `<li>${when(x.ts)}: ${esc(x.name)} – ${int(x.ownQty)} ${esc(x.symbol)} im eigenen Depot ${x.side === 'buy' ? 'gekauft' : 'verkauft'}, etwa ${int(x.mins)} Handelsminuten später ${int(x.fundQty)} Stück für den Fonds (Saison ${int(x.season)}, Erfolgsgebühr verwirkt)</li>`).join('')}</ul></div>` : '';
  const log = f.log?.length ? `<details class="tm-fold"><summary>Protokoll der Fondsregeln <small class="muted">${int(f.log.length)}</small></summary><ul class="small tm-fold-b">${f.log.map((l) => `<li>${when(l.ts)}: ${esc(l.text)}</li>`).join('')}</ul></details>` : '';
  return `<details class="tm-fold f-rules"><summary>${gl('Fondsmandat')} und Aufsicht <small class="muted">${esc(f.mandate.label)}</small>${f.flags?.length ? ` <span class="badge-s halt">${int(f.flags.length)} ${f.flags.length === 1 ? 'Meldung' : 'Meldungen'}</span>` : ''}</summary><div class="tm-fold-b">
    <p class="small cl-mandate">Mandat: ${mandate} <span class="muted">${esc(f.mandate.desc)} Neue Käufe werden geprüft, ${maxPos}.</span></p>
    ${access}${perf}
    <p class="muted small">Wer für den Fonds handelt und kurz vorher (bis ${int(f.frontMin)} Handelsminuten) im eigenen Depot denselben Wert in dieselbe Richtung handelt, wird dem Clan gemeldet und verliert seine Erfolgsgebühr der Saison.</p>
    ${flags}${log}</div></details>`;
}

function fundHtml(c) {
  const f = c.fund;
  if (!f) {
    return `<div class="card" id="clFundCard"><h2 class="card-h"><span class="ch-t">Clan-Fonds</span></h2><div class="body">
      <p>Ein Clan-Fonds ist ein gemeinsames Depot: Mitglieder zahlen Geld aus ihrem Hauptdepot ein und erhalten Anteile zum aktuellen Anteilswert (NAV, Start ${num(100)} €). Die Clanleitung (und auf Wunsch benannte Manager) handelt den Fonds unter einem Mandat; Gewinne und Verluste tragen alle Anleger anteilig.</p>
      ${c.isFounder ? '<button type="button" class="btn" data-act="fundOpen">Fonds auflegen</button>' : '<p class="muted">Der Gründer hat noch keinen Fonds aufgelegt.</p>'}
    </div></div>`;
  }
  const { shown, btn } = capped([...f.positions].sort((a, b) => b.value - a.value), 'pos');
  const pos = shown.map((x) => `<tr><td><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 24 })}<b>${esc(x.symbol)}</b></button></td><td class="num" data-l="Stück">${int(x.qty)}</td><td class="num" data-l="Ø Einstand">${num(x.avgCost)}</td><td class="num" data-l="Kurs">${num(x.last)}</td><td class="num" data-l="Wert">${eur(x.value, 0)}</td><td class="num" data-l="G/V">${chg(x.pnlPct)}</td><td class="num" data-l="Gewicht">${frac(x.weight, 1)}</td></tr>`).join('');
  const holders = f.holders.map((h) => `<tr><td>${player(h.name)}</td><td class="num" data-l="Anteile">${num(h.units, 2)}</td><td class="num" data-l="Wert">${eur(h.value, 0)}</td><td class="num" data-l="Anteil">${frac(h.share, 1)}</td></tr>`).join('');
  const dis = f.myUnits > 0 ? '' : 'disabled';
  return `<div class="card" id="clFundCard"><h2 class="card-h"><span class="ch-t">Clan-Fonds</span> <span class="muted small">Manager: ${esc(f.manager)}</span>${f.isManager ? '<button type="button" class="btn small" data-act="fundTicket">Mit dem Fonds handeln</button>' : ''}</h2><div class="body">
    <div class="cl-fk">
      <div class="td-kpi"><small>Anteilswert (NAV)</small><b>${num(f.nav)} €</b><span>${f.tradeNav ? `Ein-/Auszahlung jetzt zu ${num(f.tradeNav)} € (vorbörsliche Indikationen statt Schlusskurse)` : `${chg(f.returnPct)} seit Auflage`}</span></div>
      <div class="td-kpi"><small>Fondsvermögen</small><b>${eur(f.equity, 0)}</b><span>${int(f.positions.length)} ${f.positions.length === 1 ? 'Wert' : 'Werte'}</span></div>
      <div class="td-kpi"><small>Freie Liquidität</small><b>${eur(f.free, 0)}</b><span>${f.equity ? `${frac(f.free / f.equity, 0)} Bargeld` : ''}</span></div>
      <div class="td-kpi"><small>Meine Anteile</small><b>${num(f.myUnits, 2)}</b><span>${eur(f.myValue)}</span></div>
    </div>
    <div class="cl-money">
      ${c.member ? `<form id="fundInvestForm" class="cl-mf"><label for="fInvest">Einzahlen (€, aus dem Hauptdepot)</label><div class="inline-form"><input id="fInvest" data-k="fInvest" type="number" inputmode="decimal" min="${f.minInvest}" step="100" placeholder="${int(f.minInvest)} oder mehr"><button type="submit" class="btn buy">Einzahlen</button></div>
        <p class="muted small">Kaufkraft im Hauptdepot: ${eur(S.portfolio?.available)}${f.maxInvest ? ` · max. ${eur(f.maxInvest, 0)} je Spieler` : ''}</p></form>` : '<p class="muted small">Nur Mitglieder können einzahlen.</p>'}
      <form id="fundRedeemForm" class="cl-mf" data-clan="${esc(c.id)}"><label for="fRedeem">Anteile zurückgeben</label><div class="inline-form"><input id="fRedeem" data-k="fRedeem" type="number" inputmode="decimal" min="0.0001" step="any" max="${f.myUnits}" placeholder="Anzahl Anteile" ${dis}><button type="submit" class="btn sell" ${dis}>Zurückgeben</button><button type="button" class="btn ghost" data-act="fundRedeemAll" data-id="${esc(c.id)}" ${dis}>Alle</button></div>
        <p class="muted small">Auszahlung zum NAV, nur bis zur freien Liquidität des Fonds.</p></form>
    </div></div>
    ${votesHtml(c, f)}
    <div class="body flush"><h3 class="h4 pad cl-sub">Bestände</h3>${pos ? `<table class="cl-pos"><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Ø Einstand</th><th class="num">Kurs</th><th class="num">Wert</th><th class="num">G/V</th><th class="num">Gewicht</th></tr></thead><tbody>${pos}</tbody></table>${btn}` : `<p class="muted pad cl-none">Nur Bargeld (${eur(f.cash, 0)}).</p>`}</div>
    <div class="body cl-folds">
      <details class="tm-fold"><summary>Anleger <small class="muted">${int(f.holders.length)} · ${num(f.totalUnits, 2)} Anteile im Umlauf</small></summary><div class="tm-fold-b">${holders ? `<table class="cl-hold"><thead><tr><th>Anleger</th><th class="num">Anteile</th><th class="num">Wert</th><th class="num">Anteil</th></tr></thead><tbody>${holders}</tbody></table>` : '<p class="muted">Noch keine Einzahlungen.</p>'}</div></details>
      ${c.member ? fundRulesHtml(c, f) : ''}
      <details class="tm-fold"><summary>Regeln und Gebühren</summary><div class="tm-fold-b"><p class="muted small">Fondsanteile zählen zu deinem Depotwert (Ranglisten, Saisonrendite) – Kaufkraft und Margin nicht. Zum Saisonende wird der Fonds zum letzten Kurs aufgelöst und ausgezahlt.${f.feeRate ? ` Verwaltungsgebühr ${frac(f.feeRate, 2)} p. a. an den Manager (bisher ${eur(f.feesPaid)}).` : ''}</p></div></details>
    </div>${c.fundLetters?.length ? `<div class="body spk-clan">${fundLettersHtml(c.fundLetters)}</div>` : ''}</div>`;
}

function holdingsHtml(list) {
  const other = (list ?? []).filter((h) => !h.member);
  if (!other.length) return '';
  return `<div class="card" id="clHold"><h2 class="card-h"><span class="ch-t">Anteile an anderen Fonds</span></h2><div class="body flush"><table class="cl-oth"><thead><tr><th>Fonds</th><th class="num">Anteile</th><th class="num">NAV</th><th class="num">Wert</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
    ${other.map((h) => `<tr><td>[${esc(h.tag)}] ${esc(h.name)}</td><td class="num" data-l="Anteile">${num(h.units, 2)}</td><td class="num" data-l="NAV">${num(h.nav)}${h.tradeNav ? `<br><small class="muted" title="Rückgabe außerhalb der Börsenzeit zu den vorbörslichen Indikationen">Rückgabe ${num(h.tradeNav)}</small>` : ''}</td><td class="num" data-l="Wert">${eur(h.value)}</td><td class="cl-act"><button type="button" class="btn ghost small" data-act="fundRedeemAll" data-id="${esc(h.clubId)}">Alle zurückgeben</button></td></tr>`).join('')}</tbody></table></div>
    ${other.some((h) => h.votes?.length) ? `<div class="body cl-votes"><h3 class="h4 cl-sub">Abstimmungen als Anleger</h3><p class="muted small cl-vrule">Du hältst noch Anteile und stimmst gewichtet nach ihnen ab.</p>${other.flatMap((h) => (h.votes ?? []).map((v) => openVoteHtml({ ...v, question: `[${h.tag}] ${v.question}` }, h.clubId))).join('')}</div>` : ''}</div>`;
}

function rankingHtml() {
  const r = S.clans?.ranking ?? [];
  const { shown, btn } = capped(r, 'rank');
  return `<div class="card"><h2 class="card-h"><span class="ch-t">Clan-Rangliste</span>${r.length ? ` <span class="muted small">${int(r.length)} gewertet</span>` : ''}</h2><div class="body flush">${r.length ? `<table class="cl-rank"><thead><tr><th class="num">#</th><th>Clan</th><th class="num">${r[0]?.scorePct != null ? 'Ø Wertung' : 'Ø Rendite'}</th><th class="num">Gewertet</th><th class="num">NAV</th></tr></thead><tbody>
    ${shown.map((c) => `<tr class="${S.clan?.club?.id === c.id ? 'me' : ''}"><td class="num">${int(c.rank)}</td><td><button type="button" class="plink emb-link" data-act="clanShow" data-id="${esc(c.id)}">${emblem(c.emblem, { size: 24, seed: c.id })}<span>[${esc(c.tag)}] ${esc(c.name)}</span></button></td><td class="num" data-l="Ø">${chg(c.scorePct ?? c.returnPct)}</td><td class="num" data-l="Gewertet">${int(c.ranked)} / ${int(c.members)}</td><td class="num" data-l="NAV">${c.nav ? num(c.nav) : '–'}</td></tr>`).join('')}</tbody></table>${btn}`
    : emptyArt('clan', `Noch kein Clan in der Wertung – nötig ${(S.clans?.minRanked ?? 1) > 1 ? `sind mind. ${int(S.clans.minRanked)} Mitglieder` : 'ist ein Mitglied'} mit je ${int(S.clans?.minTrades ?? 5)} Trades.`, { size: 'sm', cls: 'pad cl-none' })}</div></div>`;
}

function resultsHtml() {
  const list = S.clans?.results ?? [];
  const mine = S.clan?.club?.id;
  if (!list.length) return `<p class="muted cl-none">${query ? 'Kein Clan gefunden.' : 'Noch gibt es keine Clans – gründe den ersten!'}</p>`;
  const { shown, btn } = capped(list, 'res');
  return `<ul class="plain clan-list">${shown.map((c) => `<li><button type="button" class="plink emb-link" data-act="clanShow" data-id="${esc(c.id)}">${emblem(c.emblem, { size: 28, seed: c.id })}<span><b>[${esc(c.tag)}]</b> ${esc(c.name)}</span></button>
    <span class="muted small">${int(c.members)} / ${int(S.clans.maxMembers)} · ${c.returnPct === null ? 'ohne Wertung' : `Ø ${chg(c.scorePct ?? c.returnPct)}`}${c.nav ? ` · Fonds ${num(c.nav)}` : ''}</span>
    ${loggedIn() && !mine && c.open && c.members < S.clans.maxMembers ? unlBtnHtml('clans', 'Beitreten', 'btn ghost small') || `<button type="button" class="btn ghost small" data-act="clanJoin" data-id="${esc(c.id)}">Beitreten</button>` : `<span class="chip">${c.id === mine ? 'dein Clan' : c.open ? (c.members >= S.clans.maxMembers ? 'voll' : 'offen') : 'nur Einladung'}</span>`}</li>`).join('')}</ul>${btn}`;
}

// ================================================================ Clan-Wappen (Baukasten für die Clanleitung)
// Entwurf im Speicher; jede Wahl hält die Kontrastregel ein (fixEmblem), unpassende Farben sind gesperrt. Gespeichert
// werden nur Kennungen (Aktion clanEmblem, Prüfung am Server in clanemblem.js).
let draft = null, draftFor = null, embOpen = false;
const embTab = { k: 's' };
function embCardHtml(c) {
  if (draftFor !== c.id) { draft = null; draftFor = c.id; }
  const cur = draft ?? c.emblem;
  const dirty = draft && emblemKey(draft) !== emblemKey(c.emblem);
  const head = `<div class="emb-top">${emblem(cur, { size: 96, tag: c.tag, seed: c.id, label: `Wappen von [${c.tag}]` })}
    <div class="emb-top-t"><p class="small">${c.emblemCustom && !dirty ? 'Euer eigenes Wappen.' : dirty ? '<b>Entwurf</b> – noch nicht gespeichert.' : 'Noch das Standardwappen – jeder Clan bekommt zum Start ein eigenes.'} Es erscheint in der Rangliste, bei Einladungen, auf der Pinnwand und im Battle.</p>
    ${c.isFounder ? `<div class="row-actions"><button type="button" class="btn small" data-act="embToggle" aria-expanded="${embOpen}">${embOpen ? 'Baukasten schließen' : 'Wappen gestalten'}</button>${dirty ? '<button type="button" class="btn buy small" data-act="embSave">Speichern</button><button type="button" class="btn ghost small" data-act="embDrop">Verwerfen</button>' : ''}</div>` : '<p class="muted small">Gestalten kann die Clanleitung.</p>'}</div></div>`;
  return `<div class="card" id="clEmbCard"><h2 class="card-h"><span class="ch-t">Clan-Wappen</span> <span class="muted small">${c.emblemCustom ? 'eigenes' : 'Standard'}</span></h2><div class="body">${head}${c.isFounder && embOpen ? builderHtml(c, cur) : ''}</div></div>`;
}
function builderHtml(c, e) {
  const tabs = [['s', 'Form'], ['p', 'Teilung'], ['c', 'Farben'], ['m', 'Zeichen'], ['b', 'Rand']];
  const opt = (k, v, inner, label, { on = e[k] === v, dis = false, cls = '' } = {}) => `<button type="button" class="emb-opt ${cls}" data-act="embSet" data-k="${k}" data-v="${esc(v)}" aria-pressed="${on}" ${dis ? 'disabled title="zu wenig Kontrast"' : `title="${esc(label)}"`} aria-label="${esc(label)}">${inner}</button>`;
  let body = '';
  if (embTab.k === 's') body = `<div class="emb-grid emb-g-s">${EMB_SHAPES.map((x) => opt('s', x.id, emblem({ ...e, s: x.id, b: 'ohne' }, { size: 34, loose: true }), x.label)).join('')}</div>`;
  else if (embTab.k === 'p') body = `<div class="emb-grid emb-g-s">${EMB_PATTERNS.map((x) => opt('p', x.id, emblem(fixEmblem({ ...e, p: x.id, b: 'ohne' }), { size: 34, loose: true }), x.label)).join('')}</div>`;
  else if (embTab.k === 'c') {
    const sw = (k, ok) => `<div class="emb-sws" role="group" aria-label="${k === 'c1' ? 'Feldfarbe' : k === 'c2' ? 'Zweite Farbe' : 'Farbe des Zeichens'}">${EMB_COLORS.map((x) => opt(k, x.id, `<span class="emb-sw" style="background:${x.value}"></span>`, x.label, { dis: !ok(x.id), cls: 'emb-swb' })).join('')}</div>`;
    body = `<p class="small emb-lbl">Feld</p>${sw('c1', () => true)}
      ${e.p === 'voll' ? '' : `<p class="small emb-lbl">Zweite Farbe <span class="muted">(Teilung)</span></p>${sw('c2', (id) => fieldOk(e.p, e.c1, id))}`}
      <p class="small emb-lbl">Zeichen</p>${sw('mc', (id) => symbolOk(e.p, e.c1, e.c2, id))}
      <p class="muted small">Gesperrte Farben heben sich zu wenig ab – so bleibt das Wappen auch klein gut erkennbar.</p>`;
  } else if (embTab.k === 'm') {
    const groups = [...new Set(EMB_SYMBOLS.map((x) => x.group))];
    body = groups.map((g) => `<p class="small emb-lbl">${esc(g)}</p><div class="emb-grid emb-g-m">${EMB_SYMBOLS.filter((x) => x.group === g).map((x) => opt('m', x.id, `<span class="emb-symbg" style="background:${colorHex(e.c1)}">${symbolIcon(x.id, e.mc, { size: 28 })}</span>`, x.label)).join('')}</div>`).join('');
  } else body = `<div class="emb-grid emb-g-b">${EMB_BORDERS.map((x) => opt('b', x.id, `${emblem({ ...e, b: x.id }, { size: 30, tag: c.tag, loose: true })}<span class="small">${esc(x.label)}</span>`, x.label, { cls: 'emb-optw' })).join('')}</div>`;
  return `<div class="emb-build"><div class="seg emb-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="emb-tab" data-act="embTab" data-k="${k}" aria-selected="${embTab.k === k}">${l}</button>`).join('')}</div>
    <div class="emb-panel" role="tabpanel">${body}</div>
    <div class="row-actions emb-acts"><button type="button" class="btn ghost small" data-act="embRandom">Zufällig</button><button type="button" class="btn ghost small" data-act="embReset">Standardwappen</button><button type="button" class="btn buy small" data-act="embSave" ${draft && emblemKey(draft) !== emblemKey(c.emblem) ? '' : 'disabled'}>Speichern</button></div></div>`;
}
function embAct(act, a) {
  const c = S.clan?.club;
  if (!c) return;
  const cur = draft ?? c.emblem;
  if (act === 'embToggle') embOpen = !embOpen;
  else if (act === 'embTab') embTab.k = a.dataset.k;
  else if (act === 'embSet') draft = fixEmblem({ ...cur, [a.dataset.k]: a.dataset.v });
  else if (act === 'embRandom') draft = defaultEmblem(`${c.id}:${Date.now()}:${Math.random()}`);
  else if (act === 'embDrop') draft = null;
  else if (act === 'embReset') {
    run('clanEmblem', { emblem: null }, 'Standardwappen wiederhergestellt.').then((r) => { if (r) { draft = null; loadClanMarks({ force: true }); render(); } });
    return;
  } else if (act === 'embSave') {
    const e = draft;
    run('clanEmblem', { emblem: e }, 'Wappen gespeichert.').then((r) => { if (r) { draft = null; loadClanMarks({ force: true }); render(); } });
    return;
  }
  patch($('#clEmb'), embCardHtml(c));
}

// ================================================================ Ansicht
function render() {
  const el = $('#v-clans');
  if (!el) return;
  if (!el.querySelector('#clMain')) {
    el._html = null;
    el.innerHTML = `<div class="page cl"><div class="cl-head" id="clHead" aria-label="Clan auf einen Blick"></div><div id="clMain"></div>
      <div class="cl-grid" id="clGrid" hidden>
        <div class="col-stack"><div id="clClub"></div><div id="clEmb"></div>
          <div class="card" id="clWallCard" hidden><h2 class="card-h emb-head"><span class="ch-t"><span id="clWallEmb"></span>Pinnwand</span> <span class="muted small">nur für Mitglieder</span></h2><div class="body" id="clWall"></div>
            <button type="button" class="td-more cl-wall-more" data-act="clWallMore" aria-expanded="false">Alle Beiträge anzeigen</button></div>
          <div id="clSugg"></div></div>
        <div class="col-stack"><div id="clFund"></div><div id="clHoldings"></div></div>
      </div>
      <div class="grid2 cl-bottom"><div id="clRanking"></div>
        <div class="card" id="clFindCard"><h2 class="card-h"><span class="ch-t">Clans finden</span></h2><div class="body">
          <form class="inline-form" id="clanSearchForm" role="search"><label class="sr" for="clSearch">Clan suchen</label><input id="clSearch" placeholder="Name oder Kürzel" autocomplete="off" maxlength="30"><button type="submit" class="btn ghost">Suchen</button></form>
          <div id="clResults"></div></div></div></div></div>`;
  }
  const d = S.clan;
  let main;
  if (!loggedIn()) main = '<div class="card"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um einen Clan zu gründen oder beizutreten. Rangliste und Suche siehst du unten.</p></div></div>';
  else if (!d) main = skelHtml('cards', { n: 2, label: 'Dein Clan wird geladen …' });
  else if (!d.club) main = `${invitesHtml(d.invites)}${createHtml()}${holdingsHtml(d.holdings)}`;
  else main = invitesHtml(d.invites);
  patch($('#clHead'), headHtml(d));
  keepPatch($('#clMain'), main);
  const club = d?.club;
  $('#clGrid').hidden = !club;
  if (club) {
    keepPatch($('#clClub'), clubHtml(club));
    patch($('#clEmb'), embCardHtml(club));
    patch($('#clWallEmb'), emblem(club.emblem, { size: 22, seed: club.id }));
    keepPatch($('#clFund'), fundHtml(club));
    patch($('#clSugg'), suggestHtml(club));
    patch($('#clHoldings'), holdingsHtml(d.holdings));
  }
  const wall = club?.wall;
  $('#clWallCard').hidden = !wall;
  if (wall) renderComments($('#clWall'), wall);
  patch($('#clRanking'), rankingHtml());
  patch($('#clResults'), resultsHtml());
}

/** Zu einer Karte oder einem Feld springen und kurz hervorheben */
function jump(id) {
  const el = document.getElementById(id);
  if (!el || el.offsetParent === null) return;
  const field = el.matches('input, select, textarea');
  const card = el.closest('.card') ?? el;
  (field ? el : card).scrollIntoView({ block: field ? 'center' : 'start', behavior: 'smooth' });
  card.classList.remove('td-flash');
  void card.offsetWidth;
  card.classList.add('td-flash');
  setTimeout(() => card.classList.remove('td-flash'), 2200);
  if (field) el.focus({ preventScroll: true });
  else if (id === 'clWallCard') el.querySelector('textarea')?.focus({ preventScroll: true });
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
    openModal(`<h2 class="emb-head">${emblem(c.emblem, { size: 56, seed: c.id, tag: c.tag })}<span>[${esc(c.tag)}] ${esc(c.name)}</span></h2>
      <div class="kpis"><div><small>Rang</small><b>${c.rank ? int(c.rank) : '–'}</b></div><div><small>${c.scorePct != null ? 'Ø Wertung' : 'Ø Rendite'}</small><b>${c.returnPct === null ? '–' : chg(c.scorePct ?? c.returnPct)}</b></div>
        <div><small>Mitglieder</small><b>${int(c.members.length)} / ${int(c.maxMembers)}</b></div><div><small>Beitritt</small><b class="small">${c.open ? 'offen' : 'auf Einladung'}</b></div>
        ${c.fund ? `<div><small>Fonds-NAV</small><b>${num(c.fund.nav)}</b><small>${chg(c.fund.returnPct)}</small></div>` : ''}</div>
      <p class="muted small">Gegründet ${dateY(c.createdAt)} von ${esc(c.founder)}</p>
      <ul class="plain clan-mem">${c.members.map((m) => `<li>${player(m.name, { av: 22 })} ${chg(m.returnPct)}${m.founder ? ' <span class="badge-s earn">Gründer</span>' : ''}</li>`).join('')}</ul>
      ${fundLettersHtml(c.fundLetters)}${chronicleHtml(c.chronicle)}
      ${loggedIn() && !mine && c.open && c.members.length < c.maxMembers ? `<div class="dlg-actions">${unlBtnHtml('clans', 'Beitreten', 'btn ghost') || `<button type="button" class="btn" data-act="clanJoin" data-id="${esc(c.id)}">Beitreten</button>`}</div>` : ''}`, { label: `Clan ${c.name}`, cls: 'clan-modal' });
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
    else if (act.startsWith('emb') && a.closest('#clEmb')) embAct(act, a);
    else if (act === 'clMore') { const k = a.dataset.k; if (more.has(k)) more.delete(k); else more.add(k); render(); }
    else if (act === 'clJump') jump(a.dataset.to);
    else if (act === 'clWallMore') { const card = $('#clWallCard'); const open = card.classList.toggle('cl-wall-all'); a.setAttribute('aria-expanded', String(open)); a.textContent = open ? 'Weniger anzeigen' : 'Alle Beiträge anzeigen'; }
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
    } else if (act === 'fundVote') {
      const yes = a.dataset.choice === 'yes';
      run('fundVote', { clanId: a.dataset.clan, voteId: a.dataset.id, choice: a.dataset.choice }, (r) => (r.vote?.status && r.vote.status !== 'open' ? `Stimme gezählt – Abstimmung ${r.vote.status}${r.vote.result ? `: ${r.vote.result}` : ''}.` : `Stimme gezählt: ${yes ? 'Ja' : 'Nein'}.`));
    } else if (act === 'fundTicket') {
      if (!S.fundPortfolio) { try { const p = await request('portfolio'); S.fundPortfolio = p.fundPortfolio ?? null; } catch { /* egal */ } }
      if (!S.fundPortfolio) { toast('Fondskonto nicht verfügbar', 'err'); return; }
      S.account = 'fund'; changed('account'); navigate('handeln');
    }
  });
  document.addEventListener('submit', async (e) => {
    const id = e.target.id;
    if (!['clanCreateForm', 'clanInviteForm', 'clanSearchForm', 'fundInvestForm', 'fundRedeemForm', 'fundAccessForm', 'fundVoteForm'].includes(id)) return;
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
        const inpNow = $('#clInvite'); if (inpNow) inpNow.value = '';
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
    } else if (id === 'fundVoteForm') {
      const fd = Object.fromEntries(new FormData(e.target));
      if (fd.symbol) fd.symbol = String(fd.symbol).trim().toUpperCase();
      if (fd.pct) fd.pct = Number(fd.pct);
      const label = e.target.querySelector('#fVoteType')?.selectedOptions?.[0]?.textContent ?? 'Abstimmung';
      if (await ask({ title: `Abstimmung „${label}“ starten?`, text: 'Alle Anleger werden benachrichtigt und stimmen gewichtet nach ihren Fondsanteilen ab. Je Art läuft nur eine Abstimmung, danach gilt eine Pause.', ok: 'Starten' })) {
        if (await run('fundVoteStart', { clanId: e.target.dataset.clan, ...fd }, 'Abstimmung gestartet – die Anleger sind benachrichtigt.')) e.target.closest('details')?.removeAttribute('open');
      }
    } else if (id === 'fundRedeemForm') {
      const units = Number($('#fRedeem').value);
      if (!(units > 0)) { toast('Bitte die Anzahl Anteile eingeben', 'err'); return; }
      if (await run('fundRedeem', { clanId: e.target.dataset.clan, units }, (r) => `${num(r.result.units, 2)} Anteile zurückgegeben: ${eur(r.result.amount)}.`)) $('#fRedeem').value = '';
    }
  });
  document.addEventListener('change', async (e) => {
    if (e.target?.id === 'fVoteType') { voteType = e.target.value; render(); return; }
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
