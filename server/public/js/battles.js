// Battles: Herausforderung, Einladungen, Schnell-Battle (Elo-Warteschlange / Index-Bot), laufendes Battle mit
// Live-Kurve und Battle-Depot, Revanche, laufende Battles zum Zuschauen.
import { avatar } from './avatar.js';
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { LineChart } from './charts.js';
import { toast } from './ui.js';
import { esc, $, int, num, eur, pct, chg, countdown, now, when, patch, player } from './util.js';
import { icon } from './icons.js';
import { ppAttrs, fieldError, forgetPlayers } from './playerpick.js';
import { logo } from './logos.js';
import { initTournaments, renderTournaments, loadTournaments } from './tournaments.js';
import { initEvt, renderEvt, loadEvt } from './evt.js';
import { retHtml, clockHtml, emptyDepotHint, wkFormHtml, initBattleWk } from './battlewk.js';
import { selectSymbol, setAccount } from './trade.js';
import { accBandHtml } from './acct.js';
import { commentsHtml, reportHtml } from './playerai.js';
import { renderDuel } from './art/duel.js';
import { trophySvg } from './art/trophy.js';
import { loadClanMarks } from './clanmark.js';
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { emptyArt } from './art.js';

let chart = null, specChart = null;
let prefillName = '';
const durLabel = (m) => (!m ? 'bis zur Wertung am nächsten Handelstag' : m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} Tag${m >= 2880 ? 'e' : ''}` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);

function seriesOf(bt) {
  return [
    { name: bt.aName, points: (bt.series ?? []).map((p) => ({ t: p.t, v: p.a })) },
    { name: bt.bName, points: (bt.series ?? []).map((p) => ({ t: p.t, v: p.b })) },
  ];
}

/** Zustand für die Duell-Szene (art/duel.js); done = beendetes Battle aus dem Verlauf */
function duelState(bt, done = false) {
  const live = done || !bt.wkKind || !!bt.wk?.locked;
  return { id: bt.id, aName: bt.aName, bName: bt.bName, bBot: !!bt.bot, aRet: bt.aReturn, bRet: bt.bReturn, live, done, winner: bt.winner ?? null, me: S.profile?.name ?? null,
    aTxt: live ? scoreTxt(bt, bt.aReturn) : '–', bTxt: live ? scoreTxt(bt, bt.bReturn) : '–' };
}
const DUEL_SEEN = 'wibo.duelSeen';
/** zuletzt beendetes Battle (höchstens 12 Stunden her, noch nicht weggeklickt) für den Ergebnis-Bildschirm */
function recentDone(b) {
  const x = (b?.history ?? [])[0];
  if (!x || x.status !== 'done' || !(Date.now() - (x.endedAt ?? 0) < 12 * 3_600_000)) return null;
  try { if (localStorage.getItem(DUEL_SEEN) === x.id) return null; } catch { /* privat */ }
  return x;
}

// ---------------------------------------------------------------- Ergebnis-Bildschirm
/** kleine Kurve beider Spieler (eigene Linie kräftig), Nulllinie, Endpunkte */
function sparkSvg(pts, meA) {
  if (!Array.isArray(pts) || pts.length < 2) return '';
  const W = 300, H = 74, P = 6;
  const vals = pts.flatMap((p) => [p.a, p.b]).filter(Number.isFinite);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  if (hi - lo < 0.2) { hi += 0.1; lo -= 0.1; }
  const t0 = pts[0].t, t1 = pts.at(-1).t || t0 + 1;
  const X = (t) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - 2 * P - 34);
  const Y = (v) => P + (1 - (v - lo) / (hi - lo)) * (H - 2 * P);
  const line = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join('');
  const mk = meA ? 'a' : 'b', ok = meA ? 'b' : 'a';
  const end = (k, cls) => { const p = pts.at(-1); return `<circle class="${cls}" cx="${X(p.t).toFixed(1)}" cy="${Y(p[k]).toFixed(1)}" r="3"/><text class="br-sp-t ${cls}" x="${(X(p.t) + 6).toFixed(1)}" y="${(Y(p[k]) + 3.5).toFixed(1)}">${esc(pct(p[k]).replace(/\s/g, ' '))}</text>`; };
  return `<svg class="br-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf beider Renditen während des Battles" focusable="false">
    <line class="br-sp-0" x1="${P}" x2="${W - P - 34}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/>
    <path class="br-sp-o" d="${line(ok)}"/><path class="br-sp-m" d="${line(mk)}"/>${end(ok, 'br-sp-o')}${end(mk, 'br-sp-m')}</svg>`;
}

/** Ergebnis nach einem Battle: Urteil mit Pokal, Rendite-Vergleich, Kennzahlen, Verlauf */
function resultHtml(x, me) {
  const meA = x.aName === me, opp = meA ? x.bName : x.aName;
  const mine = meA ? x.aReturn : x.bReturn, theirs = meA ? x.bReturn : x.aReturn;
  const won = !!x.winner && x.winner === me, lost = !!x.winner && !won;
  const tip = x.wkKind === 'tip';
  const elo = meA ? x.aElo : x.bElo;
  const xp = won ? (x.bot ? 15 : 30) : 0;
  const cls = won ? 'br-win' : lost ? 'br-loss' : 'br-draw';
  const head = won ? 'Sieg!' : lost ? 'Niederlage' : 'Unentschieden';
  const line = won ? `Du schlägst ${esc(opp)} mit ${num(Math.abs(mine - theirs))} Prozentpunkten Vorsprung.` : lost ? `${esc(opp)} lag ${num(Math.abs(mine - theirs))} Prozentpunkte vorn – Kopf hoch, die Revanche wartet.` : 'Gleichauf bis zum Schluss – beide geben sich die Hand.';
  const max = Math.max(0.5, Math.abs(mine), Math.abs(theirs));
  const bar = (name, v, self, bot) => {
    const w = Math.min(50, (Math.abs(v) / max) * 50);
    return `<li class="br-row${self ? ' me' : ''}">${avatar(name, { size: 28, badge: bot ? 'bot' : undefined })}<span class="br-n">${esc(name)}${self ? ' <span class="duel-you">du</span>' : ''}</span>
      <span class="br-track" aria-hidden="true"><i class="${v >= 0 ? 'pos' : 'neg'}" style="${v >= 0 ? 'left:50%' : `right:50%`};width:${w.toFixed(1)}%"></i></span><b class="br-v num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${scoreTxt(x, v)}</b></li>`;
  };
  const stat = (k, v, c = '') => `<div class="br-stat"><dt>${k}</dt><dd class="num ${c}">${v}</dd></div>`;
  return `<div class="br ${cls}">
    <div class="br-banner">${won || !x.winner ? trophySvg(x.id, { size: 54, place: won ? 1 : 2, label: won ? 'Siegerpokal' : 'Pokal für den zweiten Platz' }) : trophySvg(x.id, { size: 54, place: 2, dim: true, label: 'Pokal – diesmal knapp verpasst' })}
      <div><b class="br-h">${head}</b><p class="br-l small">${line}</p></div></div>
    ${tip ? '' : `<ul class="br-cmp" aria-label="Rendite im Vergleich">${bar(me, mine, true, false)}${bar(opp, theirs, false, !!x.bot)}</ul>`}
    <dl class="br-stats">${stat('Vorsprung', `${mine - theirs > 0 ? '+' : mine - theirs < 0 ? '−' : '±'}${num(Math.abs(mine - theirs))} Pp.`, mine > theirs ? 'up' : mine < theirs ? 'down' : '')}
      ${Number.isFinite(elo) ? stat('Battle-Elo', `${elo > 0 ? '+' : elo < 0 ? '−' : '±'}${num(Math.abs(elo), 1)}`, elo > 0 ? 'up' : elo < 0 ? 'down' : '') : ''}
      ${stat('Erfahrung', xp ? `+${int(xp)} XP` : '–', xp ? 'up' : '')}
      ${stat('Modus', esc(x.modeName ?? '–'))}${x.durationMin ? stat('Dauer', esc(durLabel(x.durationMin))) : ''}</dl>
    ${tip || !x.spark?.length ? '' : `${sparkSvg(x.spark, meA)}<p class="br-sp-k small muted"><span><i></i>du</span><span><i class="o"></i>${esc(opp)}</span></p>`}
  </div>`;
}

function battleCard(bt, { mine = false, duel = false } = {}) {
  const meA = mine && bt.aName === S.profile?.name;
  if (duel) return `${bt.seasonCut ? `<p class="center small down" role="note">${icon('warn')} Endet nach dem Saisonende (${when(bt.seasonCut)}): Beim Saisonwechsel wird das Battle ohne Wertung abgebrochen – keine Elo, keine XP.</p>` : ''}
  <p class="center small">${esc(bt.modeName)} · ${clockHtml(bt)}${rulesHtml(bt)}${bt.tournament ? ` · ${icon('trophy')} ${esc(bt.tournament.name)}${bt.tournament.roundName ? ` – ${esc(bt.tournament.roundName)}` : ''}` : ''}</p>${swapsHtml(bt)}${commentsHtml(bt)}`;
  return `<div class="battle-card">
    <div class="${meA ? 'me' : ''}">${avatar(bt.aName, { size: 44, cls: 'bt-av' })}${player(bt.aName)}<div class="ret">${retHtml(bt, 'a')}</div></div>
    <div class="vs">VS<small class="block muted">${esc(bt.modeName)}</small></div>
    <div class="${mine && !meA ? 'me' : ''}">${avatar(bt.bName, { size: 44, cls: 'bt-av', badge: bt.bot ? 'bot' : undefined })}${bt.bot ? `<b>${esc(bt.bName)}</b>` : player(bt.bName)}<div class="ret">${retHtml(bt, 'b')}</div></div>
  </div>
  ${bt.seasonCut ? `<p class="center small down" role="note">${icon('warn')} Endet nach dem Saisonende (${when(bt.seasonCut)}): Beim Saisonwechsel wird das Battle ohne Wertung abgebrochen – keine Elo, keine XP.</p>` : ''}
  <p class="center small">${clockHtml(bt)}${rulesHtml(bt)}${bt.tournament ? ` · ${icon('trophy')} ${esc(bt.tournament.name)}${bt.tournament.roundName ? ` – ${esc(bt.tournament.roundName)}` : ''}` : ''}</p>${swapsHtml(bt)}${commentsHtml(bt)}`;
}

/** Regeln des Battles: erlaubte Werte (kurze Liste mit Logos, lange als Beschriftung), Branchen-Duell, Verbote */
function rulesHtml(bt) {
  const r = bt.rules ?? {};
  const tag = (s) => `<span class="sym-tag">${logo(s, { size: 18 })}${esc(s)}</span>`;
  let out = '';
  if (r.duel) out += ` · ${esc(bt.aName)}: <b>${esc(r.duel.a.name)}</b>, ${esc(bt.bName)}: <b>${esc(r.duel.b.name)}</b>`;
  else if (r.symbols && r.symbols.length > 6) out += ` · nur <span title="${esc(r.symbols.join(', '))}">${esc(r.label ?? 'ausgewählte Werte')} (${r.symbols.length} Werte)</span>`;
  else if (r.symbols) out += ` · nur ${r.symbols.map(tag).join(', ')}`;
  if (r.noLever) out += ' · keine Hebelprodukte';
  if (r.noShort) out += ' · keine Leerverkäufe';
  return out;
}

/** Nachrücker im Battle „3 Aktien“ (eine Aktie wurde von der Börse genommen) – für beide Seiten gleich */
function swapsHtml(bt) {
  const sw = (bt.swaps ?? []).slice(-3);
  if (!sw.length) return '';
  const tag = (s) => `<span class="sym-tag">${logo(s, { size: 18 })}${esc(s)}</span>`;
  return `<ul class="bt-swaps" aria-label="Wechsel in der Aktienauswahl">${sw.map((x) => `<li>${icon('refresh', { size: 14 })}
    ${x.from ? `<s title="${esc(x.fromName ?? x.from)} von der Börse genommen">${esc(x.from)}</s>` : 'Doppelter Wert'} ${x.to ? `→ ${tag(x.to)} <span class="muted">rückt nach</span>` : '<span class="muted">ohne Nachrücker</span>'}
    <small class="muted block">${esc(x.reason ?? '')} · für beide Seiten gleich, Positionen zum Rückzugspreis abgerechnet</small></li>`).join('')}</ul>`;
}

/** Ergebnis einer Seite kurz: Rendite bzw. mittlere Abweichung (Montags-Tipp) */
const scoreTxt = (bt, v) => (bt.wkKind === 'tip' && !v ? '–' : bt.wkKind === 'tip' ? `Ø ${num(-v)} % Abw.` : pct(v));

/** Hinweis unter der Dauer: Battle-Uhr und voraussichtliches Ende bzw. Termine der Wochenend-Modi */
function durHintText(b, mode, dur) {
  const m = b?.modes?.[mode] ?? S.info?.battleModes?.[mode] ?? {};
  const w = b?.wkWindow;
  if (m.weekend && w) return `${icon('calendar', { size: 14 })} Kein Handel nötig – ${m.weekend === 'tip' ? 'Tipps' : 'Portfolio'} bis ${when(w.lockAt)}, Wertung ${when(m.weekend === 'tip' ? w.tipAt : w.pfEvalAt)}. Die Dauer ist dadurch fest.`;
  if (m.clock === 'always') return `${icon('timer', { size: 14 })} Die Battle-Uhr läuft rund um die Uhr – auch nachts und am Wochenende.`;
  if (!b?.clockPause) return '';
  const end = b?.projEnds?.[dur];
  return `${icon('hourglass', { size: 14 })} Die Battle-Uhr läuft nur, solange gehandelt werden kann (Handelszeit, Auktionen, Abend- und Wochenendhandel). ${end ? `Ende voraussichtlich ${when(end)}.` : ''}`;
}

function formHtml(b) {
  // Sondermodi nur in Sonderturnieren; Wochenend-Modi nur im offenen Wochenend-Fenster
  const modes = Object.entries(b?.modes ?? S.info?.battleModes ?? {}).filter(([, m]) => !m.special && (!m.weekend || b?.wkWindow));
  const durs = b?.durations ?? [];
  const modeOpts = (sel) => modes.map(([k, m]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''} data-wk="${esc(m.weekend ?? '')}" data-clock="${esc(m.clock ?? 'market')}">${esc(m.name)} – ${esc(m.desc)}</option>`).join('');
  // Wochenend-Modi haben eine feste Dauer (bis zur Wertung) – dann zeigt das gesperrte Feld diese Zeile statt einer Stundenzahl
  const durOpts = durs.map((d, i) => `<option value="${d}" ${i === 1 ? 'selected' : ''}>${esc(durLabel(d))}</option>`).join('')
    + `<option value="${durs[1] ?? durs[0] ?? 0}" data-wkopt="1" hidden>fest – bis zur Wertung am Montag</option>`;
  const durHint = (id, mode) => `<p class="muted small bt-durhint" id="${id}" aria-live="polite">${durHintText(b, mode, durs[1])}</p>`;
  // Saisonende in Sicht: längere Battles würden ohne Wertung abgebrochen
  const left = b?.seasonEndsAt ? b.seasonEndsAt - now() : Infinity;
  const cut = durs.filter((d) => (b?.projEnds?.[d] ?? now() + d * 60_000) - now() > left);   // mit Pausen der Battle-Uhr
  const seasonNote = cut.length ? `<p class="muted small" role="note">${icon('warn')} Die Saison endet ${when(b.seasonEndsAt)}. Battles ab ${esc(durLabel(cut[0]).replace(/\.$/, ''))} laufen darüber hinaus und werden beim Saisonwechsel ohne Wertung abgebrochen.</p>` : '';
  // Saison-Hinweis unter den Karten: darüber würde er die Karten gegenüber der Seitenspalte nach unten schieben
  return `<div class="grid2">
    <div class="card" id="btChallenge">${cardH('Herausfordern')}<div class="body">
      <details class="tm-fold bt-chfold"${prefillName || !matchMedia('(max-width: 760px)').matches ? ' open' : ''}><summary>Einen bestimmten Spieler einladen</summary><div class="tm-fold-b"><form id="challengeForm">
        <div class="field"><label for="chName">Gegner (Spielername)</label><input id="chName" ${ppAttrs('battle')} required minlength="3" maxlength="20" value="${esc(prefillName)}" placeholder="Name suchen oder Vorschlag wählen"></div>
        <div class="field"><label for="chMode">Modus</label><select id="chMode">${modeOpts('classic')}</select></div>
        <div class="field"><label for="chDur">Dauer (Battle-Zeit)</label><select id="chDur">${durOpts}</select></div>
        ${durHint('chHint', 'classic')}
        <button type="submit" class="btn">Einladung senden</button>
        <p class="muted small">Einladungen sind 24 Stunden gültig. Namen findest du unter <button type="button" class="linkish" data-act="view" data-view="fortschritt">Ranglisten</button> – oder starte ein Schnell-Battle.</p>
      </form></div></details></div></div>
    <div class="card" id="btQuick">${cardH('Schnell-Battle')}<div class="body">
      ${b?.queue ? `<p>Suche Gegner (${esc(S.info?.battleModes?.[b.queue.mode]?.name ?? b.queue.mode)}, ${esc(durLabel(b.queue.durationMin))}) … seit ${int(b.queue.waitingSec)} s.</p>
        <p class="muted small">Findet sich kein Gegner mit ähnlicher Elo, übernimmt nach kurzer Zeit der Index-Bot.</p>
        <button type="button" class="btn ghost" data-act="queueLeave">Suche abbrechen</button>`
      : `<form id="queueForm">
        <div class="field"><label for="qMode">Modus</label><select id="qMode">${modeOpts('arena')}</select></div>
        <div class="field"><label for="qDur">Dauer (Battle-Zeit)</label><select id="qDur">${durOpts}</select></div>
        ${durHint('qHint', 'arena')}
        <div class="row-actions"><button type="submit" class="btn">Gegner suchen</button><button type="button" class="btn ghost" data-act="queueBot">Sofort gegen Index-Bot</button></div>
        <p class="muted small">Matchmaking nach Battle-Elo. Der Index-Bot bildet den WIBO-10 nach.</p>
      </form>`}
    </div></div></div>${seasonNote}`;
}

// Aufbau wie „Mein Tag“, „Depot“ und „Politik“: Kennzahlen-Kopf (.td-kpi) mit dem einen wichtigsten nächsten Schritt,
// darunter das, was zu tun ist (Einladungen, laufendes Battle, neues Battle, Turniere), dann Verlauf; Zuschauen und
// Sonderereignisse in der Seitenspalte. Lange Listen gekürzt („Alle anzeigen“), Nebensächliches aufklappbar (.tm-fold).
const cardH = (title, meta = '') => `<h2 class="card-h"><span class="ch-t">${title}</span>${meta}</h2>`;
/** gekürzte Listen: welche ganz offen sind (Schlüssel) */
const moreOpen = new Set();
/** Verlauf: aufgeklappte Spielberichte (Battle-ids) */
const repOpen = new Set();
export function capList(k, list, n = 5) {
  const open = moreOpen.has(k);
  const shown = open || list.length <= n + 1 ? list : list.slice(0, n);
  const btn = list.length > n + 1 ? `<button type="button" class="td-more" data-act="btMore" data-k="${esc(k)}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, btn };
}
export const isMoreOpen = (k) => moreOpen.has(k);

function skeleton(el) {
  if (el.querySelector('#btMain')) return;
  el._html = null;
  el.innerHTML = `<div class="page bt">
    <div class="bt-head" id="btHead" aria-label="Battles auf einen Blick"></div>
    <div class="bt-grid"><div class="bt-col">
      <div id="btMain"></div>
      <div class="card" id="btActive" hidden>${cardH('Laufendes Battle', '<span class="muted small" id="btActMeta"></span>')}<div class="body">
        <div id="btDuel" class="duel-host"></div>
        <div id="btActTop"></div>
        <div id="btChartBox" hidden><h3 class="h4 bt-sub">Live-Verlauf</h3><div class="chart-wrap small"><canvas id="btChart" role="img" aria-label="Renditeverlauf beider Spieler"></canvas></div></div>
        <div id="btActDepot"></div></div></div>
      <div class="card" id="btDuelEnd" hidden>${cardH('Battle-Ergebnis', '<span class="muted small" id="btDuelEndMeta"></span>')}<div class="body"><div id="btDuelEndScene" class="duel-host"></div>
        <div id="btDuelEndRes"></div>
        <div class="row-actions duel-acts" id="btDuelEndActs"></div></div></div>
      <div id="btWk"></div>
      <div id="btForms"></div>
      <div class="card" id="btTourCard">${cardH('Turniere', '<span class="muted small">K.-o.-System, gesetzt nach Elo</span>')}<div class="body" id="btTour"></div></div>
      <div class="card" id="btHist" hidden>${cardH('Verlauf', '<span class="muted small" id="btHistMeta"></span>')}<div class="body flush" id="btHistBody"></div></div>
    </div><div class="bt-col bt-side">
      <div class="card" id="btLiveCard">${cardH('Live zuschauen', '<button type="button" class="btn ghost small" data-act="liveReload">Aktualisieren</button>')}<div class="body flush" id="btLive"></div>
        <div class="body" id="specBox" hidden><div id="specDuel" class="duel-host"></div><div id="specHead"></div><div class="chart-wrap small"><canvas id="specChart" role="img" aria-label="Verlauf des beobachteten Battles"></canvas></div></div></div>
      <div class="card evt-card" id="btEvtCard">${cardH('Sonderereignisse', '<span class="muted small">Wochenend-Turniere und Saisonfinale</span>')}<div class="body" id="btEvt"></div></div>
    </div></div></div>`;
  chart = new LineChart($('#btChart'));
  specChart = new LineChart($('#specChart'));
}

/** Kennzahl als Knopf: springt zur passenden Karte */
const kpi = (label, value, sub, { anchor, urgent = false } = {}) => `<button type="button" class="td-kpi bt-k${urgent ? ' urgent' : ''}" data-act="btJump" data-anchor="${anchor}">
  <small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
const cdHtml = (ts) => `<span class="cd" data-until="${ts}">${countdown(ts - now())}</span>`;

/** Kopf: Elo, laufendes Battle, Einladungen, Turniere – und darunter der wichtigste nächste Schritt */
function headHtml(b, bt, incoming, outgoing, bp) {
  const p = S.profile ?? {};
  const st = p.battleStats ?? { w: 0, l: 0, d: 0 };
  const out = [];
  out.push(kpi('Battle-Elo', int(p.elo ?? 1000), `Bilanz <span title="Siege · Niederlagen · Unentschieden">${int(st.w)} S · ${int(st.l)} N · ${int(st.d)} U</span>`, { anchor: 'btHist' }));
  if (bt) {
    const meA = bt.aName === p.name;
    const mine = meA ? bt.aReturn : bt.bReturn, opp = meA ? bt.bReturn : bt.aReturn;
    const val = bt.wkKind && !bt.wk?.locked ? (bt.wk?.done ? 'abgegeben' : 'Abgabe offen') : `<span class="${mine > opp ? 'up' : mine < opp ? 'down' : ''}">${scoreTxt(bt, mine)}</span> <small>vs. ${scoreTxt(bt, opp)}</small>`;
    out.push(kpi('Laufendes Battle', val, `gegen ${esc(meA ? bt.bName : bt.aName)} · ${bt.paused ? 'Uhr pausiert' : `noch ${cdHtml(bt.endsAt)}`}`, { anchor: 'btActive', urgent: !!bt.wk && !bt.wk.locked && !bt.wk.done }));
  } else if (b?.queue) out.push(kpi('Laufendes Battle', 'Suche läuft', `${esc(S.info?.battleModes?.[b.queue.mode]?.name ?? b.queue.mode)} · seit ${int(b.queue.waitingSec)} s`, { anchor: 'btForms' }));
  else out.push(kpi('Laufendes Battle', 'keins', 'Schnell-Battle oder Herausforderung', { anchor: 'btForms' }));
  out.push(kpi('Einladungen', incoming.length ? `${int(incoming.length)} offen` : 'keine offen', outgoing.length ? `${int(outgoing.length)} gesendet, wartet auf Antwort` : 'keine gesendet', { anchor: incoming.length || outgoing.length ? 'btLists' : bt ? 'btActive' : 'btForms', urgent: incoming.length > 0 }));
  const tl = S.tournaments?.list ?? [];
  const mineT = tl.find((t) => (t.status === 'running' || t.status === 'signup') && (t.joined || t.players?.some((x) => x.name === p.name)));
  const openT = tl.filter((t) => t.status === 'signup' && !t.joined && t.count < t.size);
  if (mineT) out.push(kpi('Turniere', esc(mineT.name), mineT.status === 'running' ? 'du spielst mit · läuft' : `angemeldet · Start in ${cdHtml(mineT.signupEndsAt)}`, { anchor: 'btTourCard' }));
  else if (openT.length) out.push(kpi('Turniere', `${int(openT.length)} offen`, `Anmeldeschluss in ${cdHtml(Math.min(...openT.map((t) => t.signupEndsAt)))}`, { anchor: 'btTourCard' }));
  else out.push(kpi('Turniere', tl.some((t) => t.status === 'running') ? 'laufen' : 'keins offen', S.tournaments ? 'neue erscheinen hier' : 'lädt …', { anchor: 'btTourCard' }));
  return `<div class="bt-kpis">${out.join('')}</div>${nextHtml(b, bt, incoming, bp, openT, mineT)}`;
}

/** der eine wichtigste nächste Schritt (oder nichts, wenn das laufende Battle schon alles zeigt) */
function nextHtml(b, bt, incoming, bp, openT, mineT) {
  const row = (title, sub, btn, urgent = false) => `<div class="td-next bt-next${urgent ? ' urgent' : ''}"><span class="td-next-k">${icon(urgent ? 'urgent' : 'go', { size: 16 })} Als Nächstes</span>
    <span class="td-next-t"><b>${title}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</span>${btn}</div>`;
  const i = incoming[0];
  if (i) return row(`${esc(i.fromName)} fordert dich heraus`, `${esc(i.modeName)}, ${esc(durLabel(i.durationMin).replace(/\.$/, ''))} · gültig bis ${when(i.expiresAt)}${incoming.length > 1 ? ` · ${int(incoming.length - 1)} weitere Einladung${incoming.length > 2 ? 'en' : ''}` : ''}`,
    `<button type="button" class="btn buy small" data-act="respond" data-id="${esc(i.id)}" data-accept="1">Annehmen</button>`, true);
  if (bt?.wk && !bt.wk.locked && !bt.wk.done) return row('Deine Abgabe fehlt noch', `Abgabeschluss ${when(bt.wk.lockAt)}`, '<button type="button" class="btn small" data-act="btJump" data-anchor="btWk">Zur Abgabe</button>', true);
  if (bt && bp && emptyDepotHint(bp, bt)) return row('Noch nichts gekauft – im Battle zählt nur das Battle-Depot', `Mit nur Bargeld bleibt es bei ±0,00 %.${bp.rules?.symbols ? ` Erlaubt: ${esc(bp.rules.label ?? bp.rules.symbols.join(', '))}.` : ''}`,
    `<button type="button" class="btn small" data-act="battleTicket">${icon('cart', { size: 16 })} Im Battle-Depot kaufen</button>`, true);
  if (bt || b?.queue) return '';
  const t = !mineT && openT[0];
  if (t) return row(`Turnier-Anmeldung: ${esc(t.name)}`, `${esc(t.modeName)} · ${int(t.count)} von ${int(t.size)} Plätzen · Anmeldeschluss ${when(t.signupEndsAt)}`, `<button type="button" class="btn small" data-act="tourJoin" data-id="${esc(t.id)}">Anmelden</button>`);
  return row('Zeit für ein Duell?', 'Ein Schnell-Battle gegen den Index-Bot startet sofort – oder fordere unten jemanden heraus.', '<button type="button" class="btn small" data-act="queueBot">Sofort gegen Index-Bot</button>');
}

function invitesHtml(incoming, outgoing) {
  if (!incoming.length && !outgoing.length) return '';
  const inc = incoming.map((i) => `<li class="bt-inv-in"><p class="invite-txt"><b>${player(i.fromName, { av: 24 })}</b> fordert dich heraus: ${esc(i.modeName)}, ${esc(durLabel(i.durationMin).replace(/\.$/, ''))}. <span class="muted small">gültig bis ${when(i.expiresAt)}</span></p>
      <div class="row-actions invite-btns"><button type="button" class="btn buy small" data-act="respond" data-id="${esc(i.id)}" data-accept="1">Annehmen</button><button type="button" class="btn ghost small" data-act="respond" data-id="${esc(i.id)}" data-accept="0">Ablehnen</button></div></li>`).join('');
  const outg = outgoing.map((i) => `<li class="bt-inv-out"><p class="invite-txt">an ${player(i.toName)} – ${esc(i.modeName)}, ${esc(durLabel(i.durationMin))} <span class="muted small">wartet auf Antwort · bis ${when(i.expiresAt)}</span></p></li>`).join('');
  const meta = [incoming.length ? `${int(incoming.length)} für dich` : '', outgoing.length ? `${int(outgoing.length)} gesendet` : ''].filter(Boolean).join(' · ');
  return `<div class="card bt-inv${incoming.length ? ' invite' : ''}"${incoming.length ? ' role="alert"' : ''}>${cardH('Einladungen', `<span class="muted small">${meta}</span>`)}<div class="body flush"><ul class="bt-invl">${inc}${outg}</ul></div></div>`;
}

/** Laufendes Battle: Duell-Karte oben, Battle-Depot darunter */
function activeDepotHtml(bt, bp) {
  if (!bp) return bt.wkKind ? `<p class="muted small">${bt.wkKind === 'tip' ? 'Montags-Tipp' : 'Wochenend-Portfolio'}: kein Handel, kein Battle-Depot – deine Abgabe steht unten.</p>`
    : '<p class="muted small">Klassischer Modus: Es zählt die Entwicklung deines Hauptdepots.</p>';
  const k = (l, v) => `<div class="td-kpi"><small>${l}</small><b>${v}</b></div>`;
  const pos = bp.positions ?? [];
  const { shown, btn } = capList('pos', pos, 5);
  return `${accBandHtml('battle', { lead: 'Dein' })}<div class="bt-dkpis">${k('Battle-Depot', eur(bp.equity))}${k('Rendite', chg(bp.returnPct))}${k('Positionen', int(pos.length))}</div>
    ${pos.length ? `<table class="bt-pos"><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">G/V</th></tr></thead><tbody>${shown.map((x) => `<tr><td><span class="sym-tag">${logo(x.symbol, { size: 20 })}${esc(x.symbol)}</span></td><td class="num">${int(x.qty)}</td><td class="num">${num(x.last)}</td><td class="num">${chg(x.pnlPct)}</td></tr>`).join('')}</tbody></table>${btn}` : ''}
    ${emptyDepotHint(bp, bt) ? '' : '<div class="row-actions bt-trade"><button type="button" class="btn" data-act="battleTicket">Mit Battle-Depot handeln</button></div>'}`;
}

function historyHtml(b, bt) {
  const h = b?.history ?? [];
  if (!h.length) return '';
  const { shown, btn } = capList('hist', h, 5);
  return `<table class="bt-hist"><thead><tr><th>Gegner</th><th>Modus</th><th class="num">Ergebnis</th><th>Ende</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
    ${shown.map((x) => {
      const meA = x.aName === S.profile.name;
      const opp = meA ? x.bName : x.aName;
      const rep = !!x.report?.text, repOn = rep && repOpen.has(x.id);   // Spielbericht: kleiner Knopf in der Zeile, Text darunter
      const res = x.status === 'done' ? (x.winner ? (x.winner === S.profile.name ? '<span class="up">Sieg</span>' : '<span class="down">Niederlage</span>') : 'Unentschieden') : esc(x.status === 'annulled' ? 'annulliert' : 'abgebrochen');
      return `<tr><td class="bt-opp">${x.bot ? `<span class="pl-static">${avatar(opp, { size: 22, badge: 'bot' })}<span>${esc(opp)}</span></span>` : player(opp, { av: 22 })}</td><td class="bt-mode">${esc(x.modeName)}</td><td class="num bt-res">${res} <small>${scoreTxt(x, meA ? x.aReturn : x.bReturn)} vs. ${scoreTxt(x, meA ? x.bReturn : x.aReturn)}</small></td><td class="bt-when">${when(x.endedAt ?? x.endsAt)}</td><td class="bt-act">${rep ? `<button type="button" class="btn ghost small bt-rep${repOn ? ' on' : ''}" data-act="btReport" data-id="${esc(x.id)}" aria-expanded="${repOn}" title="Spielbericht ${repOn ? 'zuklappen' : 'lesen'}">${icon('news', { size: 15 })}<span class="bt-rep-l">Bericht</span></button>` : ''}${bt ? '' : `<button type="button" class="btn ghost small" data-act="rematch" data-id="${esc(x.id)}">Revanche</button>`}</td></tr>${repOn ? `<tr class="spk-hist-row"><td colspan="5"><div class="spk-hist bt-rep-b">${reportHtml(x.report, { title: `Spielbericht: ${x.aName} gegen ${x.bName}` })}</div></td></tr>` : ''}`;
    }).join('')}</tbody></table>${btn}`;
}

function render() {
  const el = $('#v-battles');
  skeleton(el);
  if (!loggedIn()) {
    patch($('#btHead'), '');
    patch($('#btMain'), '<div class="card"><div class="body"><p class="bt-none">Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um Battles zu spielen. Zuschauen und Turniere siehst du trotzdem.</p></div></div>');
    $('#btMain').hidden = false;
    $('#btActive').hidden = true; $('#btHist').hidden = true; $('#btForms').innerHTML = ''; $('#btForms')._key = null;
    renderLive(); renderTournaments(); renderEvt(); return;
  }
  const b = S.battles;
  const bt = S.battle ?? b?.active;
  const inv = b?.invites ?? [];
  const incoming = inv.filter((i) => i.toName === S.profile.name);
  const outgoing = inv.filter((i) => i.fromName === S.profile.name);
  const bp = S.battlePortfolio ?? b?.account;
  patch($('#btHead'), b ? headHtml(b, bt, incoming, outgoing, bp) : skelHtml('kpis', { label: 'Battles werden geladen …' }));
  patch($('#btMain'), b ? `<div id="btLists">${invitesHtml(incoming, outgoing)}</div>` : skelHtml('cards', { n: 2, label: 'Battles werden geladen …' }));
  // ohne Einladungen bleibt #btMain leer (nur der leere Listen-Rahmen): ausblenden, sonst rückt die linke Spalte um den
  // Spaltenabstand nach unten und steht nicht mehr auf einer Höhe mit der Seitenspalte (Platzhalter beim Laden bleiben sichtbar)
  $('#btMain').hidden = !!b && !$('#btMain').textContent.trim();
  // laufendes Battle
  const ac = $('#btActive');
  ac.hidden = !bt;
  if (bt) {
    patch($('#btActMeta'), bt.wkKind ? '' : bt.paused ? 'Uhr pausiert' : `noch ${cdHtml(bt.endsAt)}`);
    renderDuel($('#btDuel'), duelState(bt));
    patch($('#btActTop'), battleCard(bt, { mine: true, duel: true }));
    patch($('#btActDepot'), activeDepotHtml(bt, bp));
    $('#btChartBox').hidden = !!bt.wkKind && !bt.wk?.locked;
    chart.set(seriesOf(bt), { tEnd: bt.endsAt });
  }
  // Ergebnis-Bildschirm des zuletzt beendeten Battles (Siegerpose, Pokal; Gegenseite gratuliert)
  const fin = !bt ? recentDone(b) : null;
  $('#btDuelEnd').hidden = !fin;
  if (fin) {
    const meWon = fin.winner === S.profile.name;
    patch($('#btDuelEndMeta'), `${esc(fin.modeName)} · ${when(fin.endedAt)}`);
    renderDuel($('#btDuelEndScene'), duelState(fin, true));
    patch($('#btDuelEndRes'), resultHtml(fin, S.profile.name));
    patch($('#btDuelEndActs'), `<button type="button" class="btn" data-act="rematch" data-id="${esc(fin.id)}">${icon('refresh', { size: 16 })} Revanche</button><button type="button" class="btn ghost" data-act="duelSeen" data-id="${esc(fin.id)}">Schließen</button>`);
  }
  // Abgabe der Wochenend-Modi: nur neu zeichnen, wenn sich etwas Wesentliches ändert (Eingaben bleiben)
  const wkKey = JSON.stringify(bt?.wk ? [bt.id, bt.wk.locked, bt.wk.done, bt.wk.mine, bt.wk.oppDone, bt.wk.a, bt.wk.b] : null);
  if ($('#btWk')._key !== wkKey) { $('#btWk')._key = wkKey; $('#btWk').innerHTML = bt?.wk ? wkFormHtml(bt) : ''; }
  // Formulare nur neu zeichnen, wenn sich die Struktur ändert (Eingaben nicht überschreiben)
  const formKey = JSON.stringify([!!bt, !!b?.queue, b?.queue?.waitingSec ? Math.floor(b.queue.waitingSec / 5) : 0, b?.durations, (S.friends ?? []).length, prefillName, b?.wkWindow?.key ?? null]);
  if ($('#btForms')._key !== formKey) {
    $('#btForms')._key = formKey;
    $('#btForms').innerHTML = bt ? '' : formHtml(b);
    prefillName = '';
  }
  // Verlauf (gekürzt)
  const hist = b?.history ?? [];
  const hc = $('#btHist');
  hc.hidden = !b;
  const wins = hist.filter((x) => x.status === 'done' && x.winner === S.profile.name).length;
  const losses = hist.filter((x) => x.status === 'done' && x.winner && x.winner !== S.profile.name).length;
  patch($('#btHistMeta'), hist.length ? `letzte ${int(hist.length)}: ${int(wins)} S · ${int(losses)} N · ${int(hist.length - wins - losses)} U` : '');
  patch($('#btHistBody'), hist.length ? historyHtml(b, bt) : emptyArt('swords', `Noch keine Battles – ${bt ? 'dein erstes läuft gerade.' : 'starte oben ein Schnell-Battle, auch gegen den Index-Bot.'}`, { size: 'sm', cls: 'bt-none' }));
  renderLive();
  renderTournaments();
  renderEvt();
}

function renderLive() {
  const box = $('#btLive');
  if (!box) return;
  const live = S.live ?? [];
  const { shown, btn } = capList('live', live, 5);
  patch(box, live.length ? `<ul class="bt-livel">${shown.map((l) => `<li class="${S.spectate?.id === l.id ? 'on' : ''}"><div class="bt-lv-t"><b>${esc(l.aName)} vs. ${esc(l.bName)}</b>
      <span class="bt-lv-s">${scoreTxt(l, l.aReturn)} / ${scoreTxt(l, l.bReturn)}</span>
      <small class="muted">${esc(l.modeName)}${l.tournament ? ` · ${icon('trophy', { size: 13 })} ${esc(l.tournament)}` : ''} · ${l.paused ? `<span class="bt-paused">${icon('hourglass', { size: 13 })} pausiert</span>${l.resumeAt ? ` bis ${when(l.resumeAt)}` : ''}` : `Ende ${when(l.endsAt)}`} · <span title="Zuschauer">${icon('eye', { size: 13 })} ${int(l.spectators)}</span></small></div>
      <button type="button" class="btn ghost small" data-act="spectate" data-id="${esc(l.id)}">${S.spectate?.id === l.id ? 'Beobachtet' : 'Zuschauen'}</button></li>`).join('')}</ul>${btn}`
    : '<p class="muted small bt-none">Gerade läuft kein Battle zum Zuschauen.</p>');
  const sb = $('#specBox');
  sb.hidden = !S.spectate;
  if (S.spectate) {
    renderDuel($('#specDuel'), duelState(S.spectate));
    patch($('#specHead'), `${battleCard(S.spectate, { duel: true })}<button type="button" class="btn ghost small" data-act="spectateStop">Zuschauen beenden</button>`);
    specChart?.set(seriesOf(S.spectate), { tEnd: S.spectate.endsAt });
  }
}

export async function loadBattles() {
  if (!loggedIn()) return;
  try { S.battles = (await request('battles')).battles; changed('battles'); } catch { /* egal */ }
}
async function loadLive() {
  try { S.live = (await request('liveBattles')).live; } catch { /* egal */ }
  if (S.view === 'battles') renderLive();
}

export function onSpectate(m) { S.spectate = m.battle; if (S.view === 'battles') renderLive(); }

export function initBattles(nav) {
  initTournaments();
  initEvt();
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    const run = async (type, data, msg) => {
      try { const r = await request(type, data); if (r.battles) { S.battles = r.battles; changed('battles'); } if (msg) toast(msg, 'ok'); return r; } catch (err) { toast(err.message, 'err'); return null; }
    };
    if (act === 'respond') await run('respond', { inviteId: a.dataset.id, accept: a.dataset.accept === '1' }, a.dataset.accept === '1' ? 'Battle angenommen – los geht’s!' : 'Einladung abgelehnt.');
    else if (act === 'queueLeave') await run('queueLeave', {}, 'Suche abgebrochen.');
    else if (act === 'queueBot') await run('queue', { mode: $('#qMode').value, durationMin: Number($('#qDur').value), bot: true }, 'Battle gegen den Index-Bot gestartet.');
    else if (act === 'rematch') await run('rematch', { battleId: a.dataset.id }, 'Revanche angefragt.');
    else if (act === 'liveReload') loadLive();
    else if (act === 'btReport') { const id = a.dataset.id; if (repOpen.has(id)) repOpen.delete(id); else repOpen.add(id); if (S.view === 'battles') render(); }
    else if (act === 'duelSeen') { try { localStorage.setItem(DUEL_SEEN, a.dataset.id); } catch { /* privat */ } if (S.view === 'battles') render(); }
    else if (act === 'btMore') { const k = a.dataset.k; if (moreOpen.has(k)) moreOpen.delete(k); else moreOpen.add(k); if (S.view === 'battles') render(); }
    else if (act === 'btJump') { const t = document.getElementById(a.dataset.anchor); if (t && t.offsetParent !== null) { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.classList.remove('td-flash'); void t.offsetWidth; t.classList.add('td-flash'); setTimeout(() => t.classList.remove('td-flash'), 2200); } }
    else if (act === 'spectate') {
      try { const r = await request('spectate', { battleId: a.dataset.id }); S.spectate = r.battle; renderLive(); renderTournaments(); $('#specBox')?.scrollIntoView({ block: 'nearest' }); } catch (err) { toast(err.message, 'err'); }
    } else if (act === 'spectateStop') { S.spectate = null; request('spectate', { battleId: null }).catch(() => {}); renderLive(); renderTournaments(); }
    else if (act === 'battleTicket') {
      // Battle-Depot vorwählen und – bei eingeschränkten Werten – gleich einen erlaubten Wert öffnen
      setAccount('battle');
      const syms = (S.battlePortfolio ?? S.battles?.account)?.rules?.symbols;
      if (syms?.length && !syms.includes(S.symbol)) selectSymbol(syms.find((x) => S.tickerMap?.has(x)) ?? syms[0]);
      nav('handeln');
    }
  });
  // Modus gewählt: Hinweis zur Battle-Uhr aktualisieren, Dauer bei Wochenend-Modi fest
  document.addEventListener('change', (e) => {
    const id = e.target.id;
    if (!['chMode', 'qMode', 'chDur', 'qDur'].includes(id)) return;
    const k = id[0] === 'c' ? 'ch' : 'q';
    const mode = $(`#${k}Mode`)?.value, dur = $(`#${k}Dur`);
    const wk = !!S.battles?.modes?.[mode]?.weekend;
    if (dur) {
      dur.disabled = wk;
      const wkOpt = dur.querySelector('[data-wkopt]');
      if (wk && wkOpt) wkOpt.selected = true;
      else if (!wk && dur.selectedOptions[0]?.dataset.wkopt) dur.selectedIndex = Math.min(1, dur.options.length - 2);
    }
    const hint = $(`#${k}Hint`);
    if (hint) hint.innerHTML = durHintText(S.battles, mode, Number(dur?.value));
  });
  initBattleWk();
  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'challengeForm') {
      e.preventDefault();
      try {
        const opponent = $('#chName').value.trim();   // Wert erst beim Absenden lesen (Spielerauswahl)
        await request('challenge', { opponent, mode: $('#chMode').value, durationMin: Number($('#chDur').value) });
        toast(`Einladung an ${opponent} gesendet.`, 'ok');
        forgetPlayers('battle');
        loadBattles();
      } catch (err) { if (!/Gegner|selbst|Spieler/.test(err.message) || !fieldError($('#chName'), err.message)) toast(err.message, 'err'); }
    } else if (e.target.id === 'queueForm') {
      e.preventDefault();
      try {
        const r = await request('queue', { mode: $('#qMode').value, durationMin: Number($('#qDur').value) });
        S.battles = r.battles; changed('battles');
        toast('Angemeldet – die Suche nach einem Gegner läuft …', 'ok', { title: 'Battle' });
      } catch (err) { toast(err.message, 'err'); }
    }
  });
  // offene Einladungen zählt „Mein Tag“ (Zahl am Menüpunkt Battles)
  sub('battles portfolio tournaments clanmarks', () => { if (S.view === 'battles') render(); });   // Turniere: auch der Kopf
}

export function showBattles(opt = {}) {
  if (opt.challenge) prefillName = opt.challenge;
  render();
  loadBattles();
  loadClanMarks();
  loadLive();
  loadTournaments();
  loadEvt();
}
