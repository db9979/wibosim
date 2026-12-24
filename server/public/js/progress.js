// Fortschritt: Aufgaben (täglich/wöchentlich, Neu frei), XP & Stufe, Liga mit Auf-/Abstiegszonen, Ranglisten, Erfolge, Saisonrückblick.
import { fitTabs, tabsToTop } from './tabscroll.js';   // aktiver Reiter immer sichtbar
import { firmLeagueHtml, loadFirmLeague, firmLeagueClick } from './firmleague.js';
import { S, sub, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, gl } from './ui.js';
import { esc, $, int, num, eur, pct, chg, dateY, when, patch, player, meter } from './util.js';
import { icon } from './icons.js';
import { art, emptyArt } from './art.js';
import { avatar } from './avatar.js';
import { burstFrom } from './celebrate.js';
import { achBadge, achTier, RARITY_LABEL } from './art/badge.js';   // erzeugte Abzeichen je Erfolg
import { openSeasonReview } from './seasonreview.js';
import { unlocksHtml } from './unlockui.js';
import { certsHtml, openCert, loadCerts, laudHtml } from './playerai.js';
import { careerTabHtml, careerLbHtml, yearHallHtml, loadCareer, loadCareerBoard } from './career.js';
import { skelHtml } from './skel.js';   // Platzhalter beim Laden

let tab = 'quests';
let lbTab = 'equity';
/** Kennzeichen für Spieler, die in dieser Saison über einen KI-Agenten (MCP-Schlüssel mit Handelsrecht) spielen */
const AGENT_TIP = 'Agent: handelt in dieser Saison (auch) über einen KI-Agenten mit Handelsschlüssel (MCP-Schnittstelle). Gleiche Regeln und Limits, aber automatisiert.';
const agentBadge = (r) => (r.agent ? ` <span class="agent-badge" title="${AGENT_TIP}">${icon('chip')}<span>Agent</span></span>` : '');
const LB = { equity: 'Gesamt', career: 'Alle Saisons', real: 'Real', day: 'Tag', week: 'Woche', sharpe: 'Sharpe', elo: 'Elo', clans: 'Clans', year: 'Jahr', hall: 'Ruhmeshalle' };

// Wohin führt eine offene Aufgabe? (Art → Ansicht, Beschriftung, optional Karte auf der Seite als Sprungziel)
const QUEST_GO = {
  trade: ['handeln', 'Zum Handel'], stop: ['depot', 'Zum Depot'], vote: ['parlament', 'Zur Abstimmung'], makerfill: ['handeln', 'Limit-Order aufgeben'],
  company: ['handeln', 'Aktien ansehen'], profit: ['depot', 'Zum Depot'], auction: ['termine', 'Auktionszeiten', 'calCard'], comment: ['handeln', 'Zu den Kommentaren'],
  hold_sectors: ['handeln', 'Zum Handel'], battle_play: ['battles', 'Zu den Battles'], battle_win: ['battles', 'Zu den Battles'], dividend: ['termine', 'Dividendentermine', 'calCard'],
  week_return: ['depot', 'Zum Depot'], agm: ['termine', 'Zur Hauptversammlung', 'agmCard'], tip: ['termine', 'Zum Tippspiel', 'tipCard'], tip_hit: ['termine', 'Zum Tippspiel', 'tipCard'],
  evening: ['handeln', 'Zum Abend- und Wochenendhandel'], paper: ['news', 'Zur Zeitung'], alert: ['handeln', 'Kursalarm setzen'],
  use_etf: ['markt', 'ETFs im Markt'], use_bond: ['markt', 'Anleihen im Markt'], use_commodity: ['markt', 'Zum Markt'], use_advorders: ['handeln', 'Zum Orderticket'],
  use_battles: ['battles', 'Zu den Battles'], use_clans: ['clans', 'Zu den Clans'], use_politics: ['parlament', 'Zum Parlament'], use_short: ['handeln', 'Zum Orderticket'],
  use_derivs: ['handeln', 'Zu den Hebelprodukten'], use_firm: ['gruender', 'Zu Meine Firma'],
};

// Bild je Aufgabenart (art.js)
const QUEST_ART = {
  trade: 'chart', stop: 'shield', vote: 'ballot', makerfill: 'coins', company: 'book', profit: 'coins', auction: 'bell',
  comment: 'chat', agm: 'ballot', tip: 'sparkles', tip_hit: 'star', hold_sectors: 'briefcase', battle_play: 'swords',
  battle_win: 'trophy', dividend: 'coins', week_return: 'rocket', evening: 'moon', follow: 'users', news: 'news', paper: 'news', alert: 'bell',
  use_etf: 'chart', use_bond: 'coins', use_commodity: 'coins', use_advorders: 'shield', use_battles: 'swords', use_clans: 'clan', use_politics: 'parliament',
  use_short: 'chart', use_derivs: 'rocket', use_firm: 'briefcase',
};
// Farbton je Aufgabenart für den Fortschrittsbalken
const QUEST_TONE = {
  trade: 'blue', makerfill: 'gold', profit: 'gold', dividend: 'gold', vote: 'violet', agm: 'violet', battle_play: 'red', battle_win: 'red',
  stop: 'teal', hold_sectors: 'teal', week_return: 'green', company: 'violet', comment: 'teal', auction: 'gold', tip: 'pink', tip_hit: 'pink', evening: 'blue',
  paper: 'violet', alert: 'teal',
};
// erledigte Aufgaben (für den „Abhak“-Effekt nur beim Wechsel auf erledigt)
let doneSeen = null;
let ringShown = null;

const coinIco = '<svg class="xp-coin" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="7" fill="#e8a321"/><circle cx="8" cy="8" r="5.4" fill="#ffd56b"/><path d="M8 4.6l1 2.1 2.3.3-1.7 1.6.4 2.3L8 9.8l-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="#c9861a"/></svg>';

function levelRing(q) {
  const span = Math.max(1, q.levelTo - q.levelFrom);
  const p = Math.max(0, Math.min(1, (q.xp - q.levelFrom) / span));
  const off = (100 - p * 100).toFixed(1);
  const anim = ringShown !== null && ringShown === off ? ' no-anim' : '';
  return `<div class="lvl-ring${anim}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-label="Stufe ${int(q.level)}: ${Math.round(p * 100)} % bis Stufe ${int(q.level + 1)}" style="--off:${off}">
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><defs><linearGradient id="lvlGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--gold)"/></linearGradient></defs>
      <circle class="lr-track" cx="60" cy="60" r="50" pathLength="100"/>
      <circle class="lr-fill" cx="60" cy="60" r="50" pathLength="100" stroke="url(#lvlGrad)"/></svg>
    <div class="lr-in"><small>Stufe</small><b>${int(q.level)}</b></div></div>`;
}

/** Zusatz unter einer Aufgabe: Wochenrendite (gewertet zum Wochenschluss) */
function questNote(x) {
  const q = S.quests;
  if (x.kind === 'week_return' && !x.done && typeof q?.weekPct === 'number') return ` · bisher ${chg(q.weekPct)} – gewertet zum letzten Handelsschluss der Woche`;
  return '';
}

function questItem(x) {
  const pr = Math.max(0, Math.min(1, x.progress / Math.max(1, x.n)));
  const go = !x.done && QUEST_GO[x.kind] ? `<button type="button" class="linkish" data-act="view" data-view="${QUEST_GO[x.kind][0]}"${QUEST_GO[x.kind][2] ? ` data-anchor="${QUEST_GO[x.kind][2]}"` : ''}>${esc(QUEST_GO[x.kind][1])} →</button>` : '';
  return `<li class="quest${x.done ? ' done' : ''}" data-q="${esc(x.id)}">
    <span class="q-pic">${art(QUEST_ART[x.kind] ?? 'sparkles', { cls: 'q-art' })}<span class="q-check" aria-hidden="true">${icon('check', { size: 14 })}</span></span>
    <div class="q-body"><div class="q-top"><span class="q-t">${esc(x.text)}</span><span class="xp-chip${x.done ? ' got' : ''}" title="Erfahrungspunkte">${coinIco}+${int(x.xp)} XP</span></div>
      ${meter(pr, { label: `Fortschritt ${x.text}`, cls: `q-meter tone-${QUEST_TONE[x.kind] ?? 'blue'}${x.done ? ' ok' : ''}` })}
      <div class="q-foot"><small class="muted">${x.done ? `<b class="up">Erledigt – XP gutgeschrieben</b> · ${int(x.n)} / ${int(x.n)}` : `${int(x.progress)} / ${int(x.n)}${questNote(x)}`}</small>${go}</div></div></li>`;
}

function questsHtml() {
  const q = S.quests;
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um Aufgaben zu erhalten.</p>';
  if (!q) return skelHtml('list', { n: 4, label: 'Aufgaben werden geladen …' });
  const list = (arr) => `<ul class="quests">${arr.map(questItem).join('')}</ul>`;
  const count = (arr) => `${int(arr.filter((x) => x.done).length)} / ${int(arr.length)}`;
  const sec = (k, title, sub, arr, pic) => `<section class="q-sec q-${k}"><header class="q-sec-h">${art(pic, { cls: 'q-sec-art' })}<div><h3 class="h4">${title}</h3><small class="muted">${sub}</small></div><span class="q-count${arr.length && arr.every((x) => x.done) ? ' all' : ''}" aria-label="${count(arr)} erledigt">${count(arr)}</span></header>${list(arr)}</section>`;
  const unl = S.profile?.unl;
  const nFree = unl?.features ? `${int(unl.features.filter((x) => x.open || !unl.on).length)} von ${int(unl.features.length)} Funktionen frei` : '';
  const closed = q.tradingDay === false
    ? `<p class="q-closed small" role="note">${icon('calendar', { size: 16 })} <span><b>Heute ist kein Handelstag</b> (Wochenende oder Feiertag). Die Tagesaufgaben sind darauf abgestimmt: Zeitung, Unternehmen, Kursalarme, Stopps für deine Aktien und – falls eingeschaltet – der Wochenendhandel.</span></p>` : '';
  const fresh = (q.fresh ?? []).filter((x) => !x.claimed || !x.done);
  return `<div class="level-box">${levelRing(q)}<div class="grow lvl-txt"><b class="lvl-xp">${int(q.xp)} XP</b><small class="muted">noch <b>${int(q.levelTo - q.xp)} XP</b> bis Stufe ${int(q.level + 1)}${nFree ? ` · ${nFree}` : ''}</small>
      ${meter((q.xp - q.levelFrom) / Math.max(1, q.levelTo - q.levelFrom), { label: 'Erfahrung bis zur nächsten Stufe', cls: 'xp lvl-bar' })}
      <button type="button" class="linkish small" data-act="progTab" data-tab="unlocks">Was bringt die nächste Stufe?</button></div></div>
    ${closed}
    ${fresh.length ? `<section class="q-sec q-fresh"><header class="q-sec-h">${art('key', { cls: 'q-sec-art' })}<div><h3 class="h4">Neu freigeschaltet</h3><small class="muted">Probier deine neuen Funktionen aus – ohne Frist</small></div><span class="q-count${fresh.every((x) => x.done) ? ' all' : ''}">${count(fresh)}</span></header>${list(fresh)}</section>` : ''}
    <div class="grid2 q-grid">${sec('day', 'Heute', 'Neue Tagesaufgaben jeden Tag um 0 Uhr', q.daily, 'calendar')}${sec('week', 'Diese Woche', 'Neue Wochenaufgaben montags um 0 Uhr', q.weekly, 'flag')}</div>
    <details class="tm-fold pg-rules"><summary>So funktionieren Aufgaben</summary><div class="tm-fold-b"><p class="muted small">Aufgaben bringen Erfahrung und Stufen – nie Spielgeld. Erledigte Aufgaben sind sofort gutgeschrieben, nichts verfällt. Es werden nur Aufgaben vergeben, die am jeweiligen Tag machbar sind. Trades zählen je ausgeführter Order; eine für die Eröffnung vorgemerkte Order zählt erst, wenn sie ausgeführt ist.</p></div></details>`;
}

/** nach dem Zeichnen: frisch erledigte Aufgaben abhaken (nur beim Wechsel, nicht bei jedem Rendern) */
function afterQuests() {
  const q = S.quests;
  if (!q || S.view !== 'fortschritt') return;
  const keyOf = (x, per) => `${per}|${x.id}`;
  const now = new Set([...q.daily.filter((x) => x.done).map((x) => keyOf(x, q.day)), ...q.weekly.filter((x) => x.done).map((x) => keyOf(x, q.week))]);
  const span = Math.max(1, q.levelTo - q.levelFrom);
  ringShown = (100 - Math.max(0, Math.min(1, (q.xp - q.levelFrom) / span)) * 100).toFixed(1);
  if (doneSeen) {
    for (const x of [...q.daily.map((e) => [e, q.day]), ...q.weekly.map((e) => [e, q.week])]) {
      const [e, per] = x;
      if (!e.done || doneSeen.has(keyOf(e, per))) continue;
      const li = document.querySelector(`#v-fortschritt li[data-q="${CSS.escape(e.id)}"]`);
      if (!li) continue;
      li.classList.add('just-done');
      setTimeout(() => burstFrom(li.querySelector('.q-pic'), 'sparks', { n: 26 }), 120);
    }
  }
  doneSeen = now;
}

function leagueHtml() {
  const l = S.league;
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  if (!l) return skelHtml('table', { n: 8, label: 'Liga wird geladen …' });
  const n = l.rated;
  return `<div class="tiers" aria-label="Ligastufen">${l.tiers.map((t, i) => `<span class="tier ${i === l.tierIndex ? 'on' : ''} t${i}">${esc(t)}</span>`).join('<span aria-hidden="true">›</span>')}</div>
    <p>Du spielst in <b>${esc(l.tier)}</b>, Gruppe ${int(l.group)}. ${l.promote || l.relegate ? `Am Saisonende ${[l.promote ? `steigen die besten ${int(l.promote)} auf` : '', l.relegate ? `${l.promote ? '' : 'steigen '}die letzten ${int(l.relegate)} ab` : ''].filter(Boolean).join(', ')}.` : 'Auf- und Abstieg gibt es ab sechs gewerteten Spielern in der Gruppe.'}</p>
    <div class="scroll-x"><table class="league"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">${gl('Wertungsrendite', 'Wertung')}</th><th class="num">Rendite</th><th class="num">Trades</th><th class="num">Stufe</th></tr></thead><tbody>
    ${l.table.map((r) => { const zone = r.idle ? '' : r.pos <= l.promote ? 'promo' : r.pos > n - l.relegate ? 'releg' : ''; return `<tr class="${zone} ${r.me ? 'me' : ''}"><td class="num">${r.idle ? '–' : int(r.pos)}${zone === 'promo' ? ' <span class="up" title="Aufstiegszone">▲</span>' : zone === 'releg' ? ' <span class="down" title="Abstiegszone">▼</span>' : ''}</td><td>${player(r.name, { av: 24, badge: avBadge(r) })}${agentBadge(r)}${r.me ? ' <span class="chip">du</span>' : ''}</td><td class="num">${Number.isFinite(r.scorePct) ? chg(r.scorePct) : '–'}</td><td class="num">${chg(r.returnPct)}</td><td class="num">${int(r.trades)}</td><td class="num">${int(r.level)}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="muted small"><span class="up">▲</span> Aufstiegszone · <span class="down">▼</span> Abstiegszone (ab 6 gewerteten Spielern in der Gruppe) · Sortiert nach ${l.risk === false ? 'Rendite (die Wertungsrendite zählt ab der nächsten Saison)' : 'Wertungsrendite: Rendite minus Schwankungsabzug'}${l.table.some((r) => r.idle) ? ` · – ohne Wertung: weniger als ${int(l.minTrades)} Trades in dieser Saison, die Stufe bleibt` : ''}</p>`;
}

const avBadge = (r) => (r.bot ? 'bot' : r.agent ? 'agent' : null);
const MEDAL = { 1: ['#fff1a8', '#e3a21a', '#6b4708', 'Gold'], 2: ['#f4f6fb', '#9aa6bf', '#3c475e', 'Silber'], 3: ['#ffd2a8', '#c0702c', '#5a2e0c', 'Bronze'] };
/**
 * Siegerpodest für die ersten drei Plätze (Platz 1 in der Mitte, erhöht).
 * @param {{name: string, rank: number, val: string, sub?: string, bot?: boolean, agent?: boolean}[]} top
 */
function podium(top, me) {
  if (!top.length) return '';
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return `<ol class="podium" aria-label="Siegerpodest">${order.map((r) => {
    const [c1, c2, ink, nm] = MEDAL[r.rank];
    const medal = art('medal', { cls: 'pd-medal', c1, c2, inner: `<text x="32" y="44.5" text-anchor="middle" font-size="18" font-weight="800" fill="${ink}">${r.rank}</text>` });
    return `<li class="pd pd-${r.rank}${r.name === me ? ' me' : ''}" aria-label="Platz ${r.rank}: ${esc(r.name)}">
      <div class="pd-who">${r.rank === 1 ? icon('crown', { size: 26, cls: 'pd-crown' }) : ''}${medal}${avatar(r.name, { size: r.rank === 1 ? 64 : 52, cls: 'pd-av', badge: avBadge(r) })}
        ${player(r.name)}${agentBadge(r)}${r.name === me ? ' <span class="chip">du</span>' : ''}<div class="pd-val">${r.val}</div>${r.sub ? `<small class="muted">${r.sub}</small>` : ''}</div>
      <div class="pd-step"><span class="pd-n" aria-hidden="true">${r.rank}</span><small>${nm}</small></div></li>`;
  }).join('')}</ol>`;
}

function lbHtml() {
  const b = S.leaderboard;
  if (!b) return skelHtml('cards', { n: 3, label: 'Wird geladen …' });
  const me = S.profile?.name;
  const p = S.portfolio;
  const own = p ? (p.rank ? `Dein Rang: <b>${int(p.rank.rank)}</b> von ${int(p.rank.of)}` : `Noch nicht in der Wertung: mind. ${int(p.minTradesRanked)} Trades (du: ${int(p.trades)}).`) : '';
  const rowCls = (n) => (n === me ? 'me' : '');
  let body;
  if (lbTab === 'career' || lbTab === 'year') body = careerLbHtml(lbTab, podium, me);   // Karriere (career.js)
  else if (lbTab === 'elo') {
    const top = b.elo.slice(0, 3).map((r, i) => ({ ...r, rank: i + 1, val: `${int(r.elo)} Elo`, sub: `${int(r.w)}/${int(r.l)}/${int(r.d)}` }));
    const rest = b.elo.slice(3);
    body = b.elo.length ? podium(top, me) + (rest.length ? `<div class="scroll-x"><table class="lb-rest"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">Elo</th><th class="num">S/N/U</th></tr></thead><tbody>${rest.map((r, i) => `<tr class="${rowCls(r.name)}"><td class="num">${i + 4}</td><td>${player(r.name, { av: 24, badge: avBadge(r) })}</td><td class="num">${int(r.elo)}</td><td class="num">${int(r.w)}/${int(r.l)}/${int(r.d)}</td></tr>`).join('')}</tbody></table></div>` : '') : emptyArt('swords', 'Noch keine Battles gespielt – die Elo-Rangliste füllt sich mit dem ersten Duell.', { size: 'sm', btn: '<button type="button" class="btn small" data-act="view" data-view="battles">Zu den Battles</button>' });
  } else if (lbTab === 'clans') {
    const list = b.clans ?? [], cr = b.clanRule ?? null;   // Regel der Clan-Rangliste (clubs.js ranking)
    body = list.length ? `<div class="scroll-x"><table><thead><tr><th class="num">#</th><th>Clan</th><th class="num">${cr?.on ? gl('Wertungsrendite', 'Ø Wertung') : 'Ø Rendite'}</th><th class="num">Gewertet</th><th class="num">Fonds-NAV</th></tr></thead><tbody>
      ${list.map((c) => `<tr><td class="num">${int(c.rank)}</td><td><button type="button" class="plink" data-act="clanShow" data-id="${esc(c.id)}">[${esc(c.tag)}] ${esc(c.name)}</button></td><td class="num"${c.scorePct != null ? ` title="Ø Rendite ${esc(pct(c.returnPct))}"` : ''}>${chg(c.scorePct ?? c.returnPct)}</td><td class="num">${int(c.ranked)} / ${int(c.members)}</td><td class="num">${c.nav ? num(c.nav) : '–'}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">${cr?.on ? `Mittel der ${gl('Wertungsrendite')} aller Mitglieder mit mind. ${int(b.minTrades)} Trades; gewertet wird ein Clan ab ${int(cr.min)} solchen Mitgliedern` : `Durchschnittliche Saisonrendite aller Mitglieder mit mind. ${int(b.minTrades)} Trades`} (Fondsanteile zählen zum Depotwert).${cr && !cr.on ? ` Ab Saison ${int(cr.from)} zählen die Wertungsrendite und mindestens ${int(cr.min)} gewertete Mitglieder.` : ''}</p>`
      : emptyArt('clan', `Noch kein Clan in der Wertung${cr?.on ? ` – nötig sind mind. ${int(cr.min)} Mitglieder mit je ${int(b.minTrades)} Trades` : ''}.`, { size: 'sm', btn: '<button type="button" class="btn small" data-act="view" data-view="clans">Clans &amp; Fonds öffnen</button>' });
  } else if (lbTab === 'hall') {
    const th = b.tournamentHall ?? [];
    body = yearHallHtml(b.yearHall) + (th.length ? `<h3 class="h4">Turniersieger</h3><ol class="hof">${th.map((t) => `<li><span class="medal">${icon('trophy', { cls: 'gold-t' })}</span> ${player(t.winner, { av: 22 })} <span class="muted small">${esc(t.name)} · ${esc(t.modeName)} · ${int(t.players)} Spieler${t.runnerUp ? ` · Finale gegen ${esc(t.runnerUp)}` : ''} · ${dateY(t.endedAt)}</span></li>`).join('')}</ol>` : '') + (b.hallOfFame.length ? b.hallOfFame.map((h) => `<h3 class="h4">Saison ${int(h.season)} <span class="muted small">beendet ${dateY(h.endedAt)}</span></h3><ol class="hof">${h.top.map((t) => `<li><span class="medal">${t.rank <= 3 ? icon(`medal-${t.rank}`, { cls: `rank-${t.rank}`, label: `Platz ${t.rank}` }) : int(t.rank)}</span> ${player(t.name)} ${chg(t.returnPct)}${Number.isFinite(t.scorePct) ? ` <span class="muted small">Wertung ${chg(t.scorePct)}</span>` : ''} <span class="muted">${eur(t.equity, 0)}</span></li>`).join('')}</ol>${laudHtml(h.laud)}`).join('') : emptyArt('trophy', 'Die Ruhmeshalle füllt sich mit dem ersten Saisonende.', { size: 'sm' }));
  } else {
    const key = { equity: 'returnPct', real: 'realPct', day: 'dayPct', week: 'weekPct', sharpe: 'sharpe' }[lbTab];
    const realTab = lbTab === 'real';   // reale Rendite (kaufkraft.js): eigene Sortierung, die Saisonwertung bleibt nominal
    const list = b[lbTab] ?? [];
    let pos = 0;
    const rows = list.map((r) => ({ ...r, pos: r.outside ? null : ++pos }));
    // Gesamt: Rendite und Wertungsrendite getrennt (riskscore.js); sortiert nach der Wertung, sobald sie zählt
    const eqTab = lbTab === 'equity', rk = b.risk ?? null, scoreOn = eqTab && rk?.on !== false;
    const valOf = (r) => (lbTab === 'sharpe' ? `Sharpe ${num(r.sharpe, 2)}` : scoreOn && Number.isFinite(r.scorePct) ? chg(r.scorePct) : chg(r[key]));
    const top = rows.filter((r) => r.pos && r.pos <= 3).map((r) => ({ ...r, rank: r.pos, val: valOf(r), sub: eqTab && Number.isFinite(r.scorePct) ? `${scoreOn ? 'Rendite' : 'Wertung'} ${chg(scoreOn ? r.returnPct : r.scorePct)} · ${eur(r.equity, 0)}` : realTab ? `nominal ${chg(r.returnPct)} · ${eur(r.equity, 0)}` : `${eur(r.equity, 0)} · Stufe ${int(r.level)}` }));
    const rest = rows.filter((r) => !(r.pos && r.pos <= 3));
    const rankCell = (r) => (r.outside ? '<span class="muted small" title="Computergesteuerter Rivale – außer Konkurrenz">a. K.</span>' : int(r.pos));
    const outside = list.some((r) => r.outside);
    // Bezug von „Tag“ und „Woche“ (progress.js): an Tagen ohne Handel seit dem letzten Schluss; beginnt die Saison in
    // dieser Woche, zählt die Woche ab Saisonstart (dann gleich „Gesamt“)
    const bs = b.basis ?? {};
    const basisNote = lbTab === 'day' ? `<p class="muted small">${bs.day === 'close' ? `Heute wird nicht gehandelt: Veränderung seit dem letzten Handelsschluss${bs.lastCloseAt ? ` (${esc(when(bs.lastCloseAt))})` : ''}.` : 'Veränderung seit Beginn des Handelstags.'}</p>`
      : lbTab === 'week' ? `<p class="muted small">${bs.week === 'season' ? 'Die Saison hat in dieser Woche begonnen: Die Woche zählt ab Saisonstart und entspricht deshalb noch der Gesamtwertung.' : 'Veränderung seit Wochenbeginn (Montag, 0 Uhr).'}</p>` : '';
    const sc = S.portfolio?.score, avg = S.portfolio?.scoreAvg;
    // Saisonwertung nach Steuern: Depotwert minus latenter Steuer auf Buchgewinne (progress.js, tax.latent)
    const taxNote = eqTab ? `<p class="muted small">Rendite und Depotwert der Saisonwertung rechnen nach Steuern: Abgezogen wird auch die latente ${gl('Abgeltungsteuer', 'Steuer')} auf noch nicht realisierte Gewinne. Wer Gewinne mitnimmt, steht so nicht schlechter da.</p>` : '';
    const riskNote = eqTab && rk ? `<div class="small lb-risk"><p>${scoreOn ? `Platz nach ${gl('Wertungsrendite')}: Rendite minus Schwankungsabzug.` : `Diese Saison zählt noch die Rendite; die ${gl('Wertungsrendite')} gilt ab Saison ${int(rk.from)}.`} Abzug = ${num(rk.k, 1)} × (Schwankung − Freibetrag), Freibetrag ${num(rk.free, rk.free % 0.5 ? 2 : 1)} % × Wurzel der Handelstage (mind. 20). ${rk.next ? `Ab Saison ${int(rk.next.from)}: Faktor ${num(rk.next.k, 1)}, Freibetrag ${num(rk.next.free, 2)} %. ` : ''}Ein breit gestreutes Depot ohne Hebel zahlt keinen oder nur einen kleinen Abzug.</p>${sc ? `<p>Deine Wertung: <b>${chg(sc.scorePct)}</b> = Rendite ${chg(sc.returnPct)} − Abzug ${num(sc.penaltyPct, 2)} Pp. <span class="muted">(Schwankung ${num(sc.volPct, 1)} %, Freibetrag ${num(sc.freePct, 1)} %, ${int(sc.days)} ${sc.days === 1 ? 'Tag' : 'Tage'})</span></p>` : ''}<p id="lbMulti">${avg ? `Deine letzten ${int(avg.n)} Saisons: Wertung im Mittel <b>${chg(avg.pct)}</b>, in ${int(avg.plus)} davon besser als der WIBO-10. ` : ''}Eine einzelne Saison ist zu einem guten Teil Glück. Was über Jahre trägt, zeigt die Rangliste <button type="button" class="linkish" data-act="lbTab" data-tab="career">Alle Saisons</button>.</p></div>` : '';
    const pr = b.prices ?? null;
    const realNote = realTab ? `<p class="muted small">${gl('Reale Rendite')}: Rendite nach Steuern abzüglich des Preisanstiegs seit dem Start des Depots${pr ? ` (seit Saisonstart ${pct(pr.seasonPct)})` : ''}. Nur eine Ansicht: Saisonplatz, Liga und Karriere richten sich weiter nach der Gesamtwertung.</p>` : '';
    const shNote = lbTab === 'sharpe' ? `<p class="muted small">${gl('Sharpe-Ratio', 'Sharpe')}: ${b.clanRule?.on === false ? `Rendite je Schwankung. Ab Saison ${int(b.clanRule.from)} zählt nur, was über dem Guthabenzins liegt, und es braucht mindestens 20 Handelstage.` : `Rendite über dem Guthabenzins je Schwankung, gewertet ab ${int(b.sharpeMin ?? 20)} Handelstagen. Wer nur Bargeld hält, steht bei etwa 0.`}</p>` : '';
    body = riskNote + taxNote + realNote + basisNote + shNote + (outside ? '<p class="muted small">Rivalen mit „KI“ spielen außer Konkurrenz mit: Sie stehen in der Liste, nehmen aber keinen Rang weg.</p>' : '')
      + (list.some((r) => r.agent) ? `<p class="muted small">${icon('chip')} „Agent“: Spieler handelt in dieser Saison (auch) über einen KI-Agenten (MCP) – gleiche Regeln, gleiche Wertung.</p>` : '') + (list.length ? podium(top, me) + (rest.length ? `<div class="scroll-x"><table class="lb-rest"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">${lbTab === 'sharpe' ? 'Sharpe' : realTab ? 'Real' : 'Rendite'}</th>${eqTab ? `<th class="num">${gl('Wertungsrendite', 'Wertung')}</th>` : ''}${realTab ? '<th class="num">Nominal</th>' : ''}<th class="num">Depotwert</th><th class="num">Trades</th><th>Liga</th></tr></thead><tbody>
      ${rest.map((r) => `<tr class="${rowCls(r.name)}${r.bot ? ' bot-row' : ''}"><td class="num">${rankCell(r)}</td><td>${player(r.name, { av: 24, badge: avBadge(r) })}${agentBadge(r)} <small class="muted" title="Stufe">St. ${int(r.level)}</small></td><td class="num">${lbTab === 'sharpe' ? num(r.sharpe, 2) : chg(r[key])}</td>${eqTab ? `<td class="num">${Number.isFinite(r.scorePct) ? chg(r.scorePct) : '–'}</td>` : ''}${realTab ? `<td class="num">${chg(r.returnPct)}</td>` : ''}<td class="num">${eur(r.equity, 0)}</td><td class="num">${int(r.trades)}</td><td>${r.outside ? '–' : esc(r.tier)}</td></tr>`).join('')}</tbody></table></div>` : '')
      : emptyArt('trophy', `Noch niemand in der Wertung (mind. ${int(b.minTrades)} Trades${lbTab === 'sharpe' ? `, mind. ${int(b.sharpeMin ?? 20)} Handelstage` : ''}).`, { size: 'sm' }));
  }
  return `<div class="tabs sub" role="tablist" aria-label="Ranglisten">${Object.entries(LB).map(([k, v]) => `<button type="button" role="tab" data-act="lbTab" data-tab="${k}" data-k="lb-${k}" aria-selected="${k === lbTab}">${esc(v)}</button>`).join('')}</div>
    <p class="small">${own} <span class="muted">Saison ${int(b.season?.n)} · ${int(b.unranked)} Spieler noch ohne Wertung (unter ${int(b.minTrades)} Trades).</span></p>${body}`;
}

function achHtml() {
  const list = S.profile?.allAchievements;
  if (!list) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  const card = (a) => { const r = achTier(a.id); return `<div class="ach ${a.unlocked ? `on ach-r-${r}` : ''}"><span class="i">${achBadge(a, { cls: 'ach-art bdg-card', size: 56 })}</span><b>${esc(a.title)}</b><small>${esc(a.desc)}</small>${a.unlocked ? `<span class="ach-rl">${esc(RARITY_LABEL[r])}</span>` : ''}<span class="sr">${a.unlocked ? 'freigeschaltet' : 'gesperrt'}</span></div>`; };
  // gesperrte Erfolge als kurze Zeilen (Titel und Bedingung), je Abschnitt aufklappbar
  const row = (a) => `<li class="pg-ach-r"><span class="pg-ach-i bdg-slot">${achBadge(a, { cls: 'ach-art', size: 30, locked: true })}</span><span class="pg-ach-t"><b>${esc(a.title)}</b><small>${esc(a.desc)}</small></span><span class="sr">gesperrt</span></li>`;
  // Abschnitte: allgemeine Erfolge, danach „Firmenleben“ (Börsengang, Split, Abspaltung, Fusion, Rückzug) und „Unternehmer“
  const groups = [['Handel & Spiel', list.filter((a) => a.group !== 'corp' && a.group !== 'firm')], ['Firmenleben', list.filter((a) => a.group === 'corp')], ['Unternehmer', list.filter((a) => a.group === 'firm')]].filter((x) => x[1].length);
  const got = list.filter((a) => a.unlocked);
  const open = (l) => l.filter((a) => !a.unlocked);
  return `${certsHtml()}
    <section class="pg-ach-sec"><h3 class="h4 ach-group-h">Freigeschaltet <span class="muted small">${int(got.length)} von ${int(list.length)} · bleiben über alle Saisons erhalten</span></h3>
      ${got.length ? `<div class="ach-grid">${got.map(card).join('')}</div>` : emptyArt('medal', 'Noch kein Erfolg – der erste kommt mit deinem ersten Trade.', { size: 'sm', cls: 'pg-none' })}</section>
    <section class="pg-ach-sec"><h3 class="h4 ach-group-h">Noch offen <span class="muted small">${int(list.length - got.length)}</span></h3>
      ${groups.map(([lbl, l], i) => { const o = open(l); return o.length ? `<details class="tm-fold pg-ach-fold"${!got.length && i === 0 ? ' open' : ''}><summary>${esc(lbl)} <small class="muted">${int(l.length - o.length)} / ${int(l.length)} geschafft</small></summary><div class="tm-fold-b"><ul class="pg-ach-list">${o.map(row).join('')}</ul></div></details>` : ''; }).join('')}</section>`;
}

/** Kopf über allen Reitern: Kennzahlen (als Knöpfe in die Reiter) und der eine nächste Schritt */
function headHtml() {
  if (!loggedIn()) return '';
  const q = S.quests, all = S.profile?.allAchievements, p = S.portfolio;
  const kpi = (t, k, v, sub, { urgent = false } = {}) => `<button type="button" class="td-kpi pg-k${tab === t ? ' cur' : ''}${urgent ? ' urgent' : ''}" data-act="progTab" data-tab="${t}"><small>${k}</small><b>${v}</b><span>${sub}</span></button>`;
  const dn = (arr) => (arr ?? []).filter((x) => x.done).length;
  const ks = [];
  if (q) {
    ks.push(kpi('unlocks', 'Stufe', `${int(q.level)} <small>· ${int(q.xp)} XP</small>`, `noch ${int(Math.max(0, q.levelTo - q.xp))} XP bis Stufe ${int(q.level + 1)}`));
    ks.push(kpi('quests', 'Heute', `${int(dn(q.daily))} <small>/ ${int(q.daily.length)}</small>`, `Woche ${int(dn(q.weekly))} / ${int(q.weekly.length)} erledigt`));
  }
  if (all) ks.push(kpi('achievements', 'Erfolge', `${int(all.filter((a) => a.unlocked).length)} <small>/ ${int(all.length)}</small>`, 'freigeschaltet'));
  if (p) ks.push(kpi('leaderboard', 'Rang', p.rank ? `${int(p.rank.rank)} <small>/ ${int(p.rank.of)}</small>` : '–', p.rank ? 'in der Saisonwertung' : `ab ${int(p.minTradesRanked)} Trades (du: ${int(p.trades)})`));
  // nächster Schritt: erste offene Tages- oder Wochenaufgabe mit Ziel, sonst neu Freigeschaltetes ausprobieren
  const openQ = q ? [...(q.fresh ?? []), ...q.daily, ...q.weekly].find((x) => !x.done && QUEST_GO[x.kind]) : null;
  const next = openQ ? `<div class="td-next pg-next"><span class="td-next-k">${icon('flag', { size: 14 })} Als Nächstes</span><span class="td-next-t"><b>${esc(openQ.text)}</b><small class="muted">${int(openQ.progress)} / ${int(openQ.n)} · +${int(openQ.xp)} XP</small></span><button type="button" class="btn small" data-act="view" data-view="${QUEST_GO[openQ.kind][0]}"${QUEST_GO[openQ.kind][2] ? ` data-anchor="${QUEST_GO[openQ.kind][2]}"` : ''}>${esc(QUEST_GO[openQ.kind][1])}</button></div>`
    : q && q.daily.length && q.daily.every((x) => x.done) ? `<div class="td-next pg-next"><span class="td-next-k">${icon('check', { size: 14 })} Erledigt</span><span class="td-next-t"><b>Alle Tagesaufgaben geschafft</b><small class="muted">Neue Aufgaben gibt es um 0 Uhr.</small></span></div>` : '';
  return ks.length ? `<div class="pg-head">${ks.join('')}</div>${next}` : '';
}

function render() {
  const tabs = { quests: 'Aufgaben', league: 'Liga', leaderboard: 'Ranglisten', firmen: 'Unternehmer', career: 'Karriere', achievements: 'Erfolge', unlocks: 'Stufen' };
  const body = tab === 'quests' ? questsHtml() : tab === 'league' ? leagueHtml() : tab === 'leaderboard' ? lbHtml() : tab === 'firmen' ? firmLeagueHtml() : tab === 'career' ? careerTabHtml() : tab === 'unlocks' ? unlocksHtml() : achHtml();
  const root = $('#v-fortschritt');
  const html = `<div class="page pg pg-on-${tab}">${headHtml()}<div class="card"><h2 class="sr">${esc(tabs[tab] ?? 'Fortschritt')}</h2>
    <div class="tabs"><div class="ui-tabgroup" role="tablist" aria-label="Fortschritt">${Object.entries(tabs).map(([k, v]) => `<button type="button" role="tab" data-act="progTab" data-tab="${k}" data-k="pt-${k}" aria-selected="${k === tab}">${esc(v)}</button>`).join('')}</div>
      ${loggedIn() ? `<button type="button" class="btn ghost small push" data-act="recap">${icon('season', { size: 16 })} Saisonrückblick</button>` : ''}</div>
    <div class="body" role="tabpanel">${body}</div></div></div>`;
  // Bilder aus art.js bekommen bei jedem Aufruf neue ids – ohne echte Änderung nicht neu zeichnen,
  // sonst starten Ring-, Podest- und Abhak-Animationen bei jeder Aktualisierung von vorn.
  const key = html.replace(/\bar[0-9a-z]+/g, '');
  if (root && root._artKey === key) { fitTabs(root.querySelector('.pg > .card > .tabs')); return; }
  if (root) root._artKey = key;
  patch(root, html);
  fitTabs(root.querySelector('.pg > .card > .tabs'));
  if (tab === 'quests') afterQuests();
}

async function load() {
  if (!loggedIn()) return;
  try {
    if (tab === 'quests' || !S.quests) S.quests = (await request('quests')).quests;   // auch für den Kopf über allen Reitern
    if (tab === 'league') S.league = (await request('league')).league;
    else if (tab === 'leaderboard') { S.leaderboard = (await request('leaderboard')).leaderboard; if (lbTab === 'career' || lbTab === 'year') loadCareerBoard(); }
    else if (tab === 'career') await loadCareer();
    else if (tab === 'firmen') await loadFirmLeague();
    else if (tab === 'achievements') await loadCerts();
  } catch (e) { toast(e.message, 'err'); }
  render();
}

/** Saisonrückblick öffnen (eigene Ansicht in seasonreview.js); ohne Rückblick der letzten Saison: Zwischenstand */
export function showRecap(rc) { openSeasonReview(rc?.season ?? null); }

export function initProgress() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'progTab') { tab = a.dataset.tab; ringShown = null; render(); tabsToTop($('#v-fortschritt .pg > .card > .tabs')); load(); }
    else if (a.dataset.act === 'lbTab') { lbTab = a.dataset.tab; render(); if (lbTab === 'career' || lbTab === 'year') loadCareerBoard(); }
    else if (a.dataset.act === 'recap') showRecap(S.profile?.recap);
    else if (a.dataset.act === 'certOpen') openCert(a.dataset.id);
    else if (['flBid', 'flDefend', 'flPreempt', 'flStakeSell'].includes(a.dataset.act)) firmLeagueClick(a).then((r) => { if (r) render(); });   // Vorkaufsvorsprung (firmleague.js)
  });
  sub('quests leaderboard profile career careerBoard certs unlStages carUi', () => { if (S.view === 'fortschritt') render(); });
}
export const showProgress = (t) => { if (t) tab = t; ringShown = null; render(); load(); };
