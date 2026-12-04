// Fortschritt: Aufgaben (täglich/wöchentlich), XP & Level, Liga mit Auf-/Abstiegszonen, Ranglisten, Erfolge, Saisonrückblick.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, openModal } from './ui.js';
import { esc, $, int, num, eur, pct, chg, frac, dateY, patch, player, meter } from './util.js';
import { icon } from './icons.js';
import { art, emptyArt } from './art.js';
import { achMedal, burstFrom } from './celebrate.js';

let tab = 'quests';
let lbTab = 'equity';
/** Kennzeichen für Spieler, die in dieser Saison über einen KI-Agenten (MCP-Schlüssel mit Handelsrecht) spielen */
const AGENT_TIP = 'Agent: handelt in dieser Saison (auch) über einen KI-Agenten mit Handelsschlüssel (MCP-Schnittstelle). Gleiche Regeln und Limits, aber automatisiert.';
const agentBadge = (r) => (r.agent ? ` <span class="agent-badge" title="${AGENT_TIP}">${icon('chip')}<span>Agent</span></span>` : '');
const LB = { equity: 'Gesamt', day: 'Tag', week: 'Woche', sharpe: 'Sharpe', elo: 'Elo', clans: 'Clans', hall: 'Ruhmeshalle' };

// Wohin führt eine offene Aufgabe? (Art → Ansicht, Beschriftung)
const QUEST_GO = {
  trade: ['handeln', 'Zum Handel'], stop: ['depot', 'Zum Depot'], vote: ['parlament', 'Zur Abstimmung'], makerfill: ['handeln', 'Limit-Order aufgeben'],
  company: ['handeln', 'Aktien ansehen'], profit: ['depot', 'Zum Depot'], auction: ['termine', 'Auktionszeiten'], comment: ['handeln', 'Zu den Kommentaren'],
  hold_sectors: ['handeln', 'Zum Handel'], battle_play: ['battles', 'Zu den Battles'], battle_win: ['battles', 'Zu den Battles'], dividend: ['termine', 'Dividendentermine'],
  week_return: ['depot', 'Zum Depot'],
};

function questsHtml() {
  const q = S.quests;
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um Aufgaben zu erhalten.</p>';
  if (!q) return '<p class="muted">Lade …</p>';
  const span = Math.max(1, q.levelTo - q.levelFrom);
  const list = (arr) => `<ul class="quests">${arr.map((x) => `<li class="${x.done ? 'done' : ''}"><div class="q-top"><span>${icon(x.done ? 'check-circle' : 'circle', { cls: x.done ? 'up' : 'muted' })} ${esc(x.text)}</span><b class="gold-t">+${int(x.xp)} XP</b></div>
    ${meter(x.progress / x.n, { label: `Fortschritt ${x.text}`, cls: x.done ? 'ok' : '' })}<div class="q-foot"><small class="muted">${int(x.progress)} / ${int(x.n)}${x.done ? ' · erledigt' : ''}</small>${!x.done && QUEST_GO[x.kind] ? `<button type="button" class="linkish" data-act="view" data-view="${QUEST_GO[x.kind][0]}">${esc(QUEST_GO[x.kind][1])} →</button>` : ''}</div></li>`).join('')}</ul>`;
  return `<div class="level-box"><div class="lvl">Level <b>${int(q.level)}</b></div><div class="grow">${meter((q.xp - q.levelFrom) / span, { label: 'Erfahrung bis zum nächsten Level', cls: 'xp' })}<small class="muted">${int(q.xp)} XP · noch ${int(q.levelTo - q.xp)} XP bis Level ${int(q.level + 1)}</small></div></div>
    <div class="grid2"><div><h3 class="h4">Heute</h3>${list(q.daily)}</div><div><h3 class="h4">Diese Woche</h3>${list(q.weekly)}</div></div>
    <p class="muted small">Aufgaben bringen Erfahrung und Level – nie Spielgeld. Neue Tagesaufgaben gibt es mit jedem Handelstag.</p>`;
}

function leagueHtml() {
  const l = S.league;
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  if (!l) return '<p class="muted">Lade …</p>';
  const n = l.table.length;
  return `<div class="tiers" aria-label="Ligastufen">${l.tiers.map((t, i) => `<span class="tier ${i === l.tierIndex ? 'on' : ''} t${i}">${esc(t)}</span>`).join('<span aria-hidden="true">›</span>')}</div>
    <p>Du spielst in <b>${esc(l.tier)}</b>, Gruppe ${int(l.group)}. ${l.promote || l.relegate ? `Am Saisonende ${[l.promote ? `steigen die besten ${int(l.promote)} auf` : '', l.relegate ? `${l.promote ? '' : 'steigen '}die letzten ${int(l.relegate)} ab` : ''].filter(Boolean).join(', ')}.` : 'Auf- und Abstieg gibt es ab sechs Spielern in der Gruppe.'}</p>
    <div class="scroll-x"><table class="league"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">Rendite</th><th class="num">Trades</th><th class="num">Level</th></tr></thead><tbody>
    ${l.table.map((r) => { const zone = r.pos <= l.promote ? 'promo' : r.pos > n - l.relegate ? 'releg' : ''; return `<tr class="${zone} ${r.me ? 'me' : ''}"><td class="num">${int(r.pos)}${zone === 'promo' ? ' <span class="up" title="Aufstiegszone">▲</span>' : zone === 'releg' ? ' <span class="down" title="Abstiegszone">▼</span>' : ''}</td><td>${player(r.name)}${agentBadge(r)}${r.me ? ' <span class="chip">du</span>' : ''}</td><td class="num">${chg(r.returnPct)}</td><td class="num">${int(r.trades)}</td><td class="num">${int(r.level)}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="muted small"><span class="up">▲</span> Aufstiegszone · <span class="down">▼</span> Abstiegszone (ab 6 Spielern in der Gruppe)</p>`;
}

function lbHtml() {
  const b = S.leaderboard;
  if (!b) return '<p class="muted">Lade …</p>';
  const me = S.profile?.name;
  const p = S.portfolio;
  const own = p ? (p.rank ? `Dein Rang: <b>${int(p.rank.rank)}</b> von ${int(p.rank.of)}` : `Noch nicht in der Wertung: mind. ${int(p.minTradesRanked)} Trades (du: ${int(p.trades)}).`) : '';
  const rowCls = (n) => (n === me ? 'me' : '');
  let body;
  if (lbTab === 'elo') {
    body = b.elo.length ? `<div class="scroll-x"><table><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">Elo</th><th class="num">S/N/U</th></tr></thead><tbody>${b.elo.map((r, i) => `<tr class="${rowCls(r.name)}"><td class="num">${i + 1}</td><td>${player(r.name)}</td><td class="num">${int(r.elo)}</td><td class="num">${int(r.w)}/${int(r.l)}/${int(r.d)}</td></tr>`).join('')}</tbody></table></div>` : emptyArt('swords', 'Noch keine Battles gespielt – die Elo-Rangliste füllt sich mit dem ersten Duell.', { size: 'sm', btn: '<button type="button" class="btn small" data-act="view" data-view="battles">Zu den Battles</button>' });
  } else if (lbTab === 'clans') {
    const list = b.clans ?? [];
    body = list.length ? `<div class="scroll-x"><table><thead><tr><th class="num">#</th><th>Clan</th><th class="num">Ø Rendite</th><th class="num">Gewertet</th><th class="num">Fonds-NAV</th></tr></thead><tbody>
      ${list.map((c) => `<tr><td class="num">${int(c.rank)}</td><td><button type="button" class="plink" data-act="clanShow" data-id="${esc(c.id)}">[${esc(c.tag)}] ${esc(c.name)}</button></td><td class="num">${chg(c.returnPct)}</td><td class="num">${int(c.ranked)} / ${int(c.members)}</td><td class="num">${c.nav ? num(c.nav) : '–'}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">Durchschnittliche Saisonrendite aller Mitglieder mit mind. ${int(b.minTrades)} Trades (Fondsanteile zählen zum Depotwert).</p>`
      : emptyArt('clan', 'Noch kein Clan in der Wertung.', { size: 'sm', btn: '<button type="button" class="btn small" data-act="view" data-view="clans">Clans &amp; Fonds öffnen</button>' });
  } else if (lbTab === 'hall') {
    const th = b.tournamentHall ?? [];
    body = (th.length ? `<h3 class="h4">Turniersieger</h3><ol class="hof">${th.map((t) => `<li><span class="medal">${icon('trophy', { cls: 'gold-t' })}</span> ${player(t.winner)} <span class="muted small">${esc(t.name)} · ${esc(t.modeName)} · ${int(t.players)} Spieler${t.runnerUp ? ` · Finale gegen ${esc(t.runnerUp)}` : ''} · ${dateY(t.endedAt)}</span></li>`).join('')}</ol>` : '') + (b.hallOfFame.length ? b.hallOfFame.map((h) => `<h3 class="h4">Saison ${int(h.season)} <span class="muted small">beendet ${dateY(h.endedAt)}</span></h3><ol class="hof">${h.top.map((t) => `<li><span class="medal">${t.rank <= 3 ? icon(`medal-${t.rank}`, { cls: `rank-${t.rank}`, label: `Platz ${t.rank}` }) : int(t.rank)}</span> ${player(t.name)} ${chg(t.returnPct)} <span class="muted">${eur(t.equity, 0)}</span></li>`).join('')}</ol>`).join('') : emptyArt('trophy', 'Die Ruhmeshalle füllt sich mit dem ersten Saisonende.', { size: 'sm' }));
  } else {
    const key = { equity: 'returnPct', day: 'dayPct', week: 'weekPct', sharpe: 'sharpe' }[lbTab];
    const list = b[lbTab] ?? [];
    let pos = 0;
    const rankCell = (r) => (r.outside ? '<span class="muted small" title="Computergesteuerter Rivale – außer Konkurrenz">a. K.</span>' : int(++pos));
    const outside = list.some((r) => r.outside);
    body = (outside ? '<p class="muted small">Rivalen mit „KI“ spielen außer Konkurrenz mit: Sie stehen in der Liste, nehmen aber keinen Rang weg.</p>' : '')
      + (list.some((r) => r.agent) ? `<p class="muted small">${icon('chip')} „Agent“: Spieler handelt in dieser Saison (auch) über einen KI-Agenten (MCP) – gleiche Regeln, gleiche Wertung.</p>` : '') + (list.length ? `<div class="scroll-x"><table><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">${lbTab === 'sharpe' ? 'Sharpe' : 'Rendite'}</th><th class="num">Depotwert</th><th class="num">Trades</th><th>Liga</th></tr></thead><tbody>
      ${list.map((r) => `<tr class="${rowCls(r.name)}${r.bot ? ' bot-row' : ''}"><td class="num">${rankCell(r)}</td><td>${player(r.name)}${agentBadge(r)} <small class="muted">L${int(r.level)}</small></td><td class="num">${lbTab === 'sharpe' ? num(r.sharpe, 2) : chg(r[key])}</td><td class="num">${eur(r.equity, 0)}</td><td class="num">${int(r.trades)}</td><td>${r.outside ? '–' : esc(r.tier)}</td></tr>`).join('')}</tbody></table></div>`
      : emptyArt('trophy', `Noch niemand in der Wertung (mind. ${int(b.minTrades)} Trades${lbTab === 'sharpe' ? ', mind. 5 Handelstage' : ''}).`, { size: 'sm' }));
  }
  return `<div class="tabs sub" role="tablist" aria-label="Ranglisten">${Object.entries(LB).map(([k, v]) => `<button type="button" role="tab" data-act="lbTab" data-tab="${k}" data-k="lb-${k}" aria-selected="${k === lbTab}">${esc(v)}</button>`).join('')}</div>
    <p class="small">${own} <span class="muted">Saison ${int(b.season?.n)} · ${int(b.unranked)} Spieler noch ohne Wertung (unter ${int(b.minTrades)} Trades).</span></p>${body}`;
}

function achHtml() {
  const list = S.profile?.allAchievements;
  if (!list) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>.</p>';
  return `<p class="muted">${int(list.filter((a) => a.unlocked).length)} von ${int(list.length)} freigeschaltet – Erfolge bleiben über alle Saisons erhalten.</p>
    <div class="ach-grid">${list.map((a) => `<div class="ach ${a.unlocked ? 'on' : ''}"><span class="i">${achMedal(a, 'ach-art')}</span><b>${esc(a.title)}</b><small>${esc(a.desc)}</small><span class="sr">${a.unlocked ? 'freigeschaltet' : 'gesperrt'}</span></div>`).join('')}</div>`;
}

function render() {
  const tabs = { quests: 'Aufgaben', league: 'Liga', leaderboard: 'Ranglisten', achievements: 'Erfolge' };
  const body = tab === 'quests' ? questsHtml() : tab === 'league' ? leagueHtml() : tab === 'leaderboard' ? lbHtml() : achHtml();
  patch($('#v-fortschritt'), `<div class="page"><div class="card">
    <div class="tabs" role="tablist" aria-label="Fortschritt">${Object.entries(tabs).map(([k, v]) => `<button type="button" role="tab" data-act="progTab" data-tab="${k}" data-k="pt-${k}" aria-selected="${k === tab}">${esc(v)}</button>`).join('')}
      ${S.profile?.recap ? '<button type="button" class="btn ghost small push" data-act="recap">Saisonrückblick</button>' : ''}</div>
    <div class="body" role="tabpanel">${body}</div></div></div>`);
}

async function load() {
  if (!loggedIn()) return;
  try {
    if (tab === 'quests') S.quests = (await request('quests')).quests;
    else if (tab === 'league') S.league = (await request('league')).league;
    else if (tab === 'leaderboard') S.leaderboard = (await request('leaderboard')).leaderboard;
  } catch (e) { toast(e.message, 'err'); }
  render();
}

/** Saisonrückblick als Karte */
export function showRecap(rc) {
  if (!rc) { toast('Noch kein Saisonrückblick vorhanden.', 'info'); return; }
  const top = rc.rank && rc.rank <= 3;
  const tiers = S.league?.tiers ?? ['Bronze', 'Silber', 'Gold', 'Platin', 'Diamant'];
  const moved = rc.newTier && rc.newTier !== rc.tier ? (tiers.indexOf(rc.newTier) > tiers.indexOf(rc.tier) ? 'up' : 'down') : '';
  const good = rc.returnPct > 0 || top || moved === 'up';
  const { el } = openModal(`<div class="recap">
    <div class="recap-pic">${art(top || rc.returnPct > 0 ? 'trophy' : 'flag', { cls: 'recap-art' })}</div>
    <p class="muted small">WiBoSim · Saisonrückblick</p>
    <h2>Saison ${int(rc.season)}</h2>
    ${moved ? `<p class="recap-move ${moved}">${moved === 'up' ? `Aufstieg in die Liga ${esc(rc.newTier)}!` : `Abstieg in die Liga ${esc(rc.newTier)} – neue Saison, neue Chance.`}</p>` : ''}
    <div class="recap-big ${rc.returnPct >= 0 ? 'up' : 'down'}">${chg(rc.returnPct)}</div>
    <p>${rc.rank ? `Rang <b>${int(rc.rank)}</b> von ${int(rc.of)} – besser als ${int(Math.max(0, (rc.percentile ?? 0) - 1))} %` : 'Nicht in der Wertung'}</p>
    <div class="kpis">
      <div><small>Depotwert</small><b>${eur(rc.equity, 0)}</b></div>
      <div><small>Trades</small><b>${int(rc.trades)}</b></div>
      <div><small>Trefferquote</small><b>${frac(rc.winRate, 0)}</b></div>
      <div><small>Bester Trade</small><b class="up">${eur(rc.bestTrade)}</b></div>
      <div><small>Schlechtester</small><b class="down">${eur(rc.worstTrade)}</b></div>
      <div><small>Sharpe</small><b>${rc.sharpe === null || rc.sharpe === undefined ? '–' : num(rc.sharpe, 2)}</b></div>
      <div><small>Liga</small><b>${esc(rc.tier)}${rc.newTier && rc.newTier !== rc.tier ? ` → ${esc(rc.newTier)}` : ''}</b><small>${esc(rc.leagueChange ?? '')}</small></div>
      <div><small>Level</small><b>${int(rc.level)}</b><small>${int(rc.xp)} XP</small></div>
    </div>
    <p class="muted small">Neue Saison, neues Glück: Alle starten wieder mit dem gleichen Kapital.</p></div>`, { label: 'Saisonrückblick', cls: 'recap-modal' });
  if (good) setTimeout(() => burstFrom(el?.querySelector?.('.recap-pic'), 'confetti', { spread: 1.3 }), 250);
}

export function initProgress() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'progTab') { tab = a.dataset.tab; render(); load(); }
    else if (a.dataset.act === 'lbTab') { lbTab = a.dataset.tab; render(); }
    else if (a.dataset.act === 'recap') showRecap(S.profile?.recap);
  });
  sub('quests leaderboard profile', () => { if (S.view === 'fortschritt') render(); });
}
export const showProgress = (t) => { if (t) tab = t; render(); load(); };
