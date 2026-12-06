// Battles: Herausforderung, Einladungen, Schnell-Battle (Elo-Warteschlange / Index-Bot), laufendes Battle mit
// Live-Kurve und Battle-Depot, Revanche, laufende Battles zum Zuschauen.
import { emptyArt } from './art.js';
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

let chart = null, specChart = null;
let prefillName = '';
const durLabel = (m) => (!m ? 'bis zur Wertung am nächsten Handelstag' : m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} Tag${m >= 2880 ? 'e' : ''}` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);

function seriesOf(bt) {
  return [
    { name: bt.aName, points: (bt.series ?? []).map((p) => ({ t: p.t, v: p.a })) },
    { name: bt.bName, points: (bt.series ?? []).map((p) => ({ t: p.t, v: p.b })) },
  ];
}

function battleCard(bt, { mine = false } = {}) {
  const meA = mine && bt.aName === S.profile?.name;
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
  return `${seasonNote}<div class="grid2">
    <div class="card"><h2 class="card-h">Herausfordern</h2><div class="body">
      <form id="challengeForm">
        <div class="field"><label for="chName">Gegner (Spielername)</label><input id="chName" ${ppAttrs('battle')} required minlength="3" maxlength="20" value="${esc(prefillName)}" placeholder="Name suchen oder Vorschlag wählen"></div>
        <div class="field"><label for="chMode">Modus</label><select id="chMode">${modeOpts('classic')}</select></div>
        <div class="field"><label for="chDur">Dauer (Battle-Zeit)</label><select id="chDur">${durOpts}</select></div>
        ${durHint('chHint', 'classic')}
        <button type="submit" class="btn">Einladung senden</button>
        <p class="muted small">Einladungen sind 24 Stunden gültig. Namen findest du unter <button type="button" class="linkish" data-act="view" data-view="fortschritt">Ranglisten</button> – oder starte ein Schnell-Battle.</p>
      </form></div></div>
    <div class="card"><h2 class="card-h">Schnell-Battle</h2><div class="body">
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
    </div></div></div>`;
}

function render() {
  const el = $('#v-battles');
  if (!loggedIn()) { patch(el, '<div class="card page"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um Battles zu spielen. Zuschauen und Turniere siehst du unten.</p></div></div>'); renderLive(); renderTournaments(); renderEvt(); return; }
  const b = S.battles;
  const bt = S.battle ?? b?.active;
  if (!el.querySelector('#btMain')) {
    el._html = null;
    el.innerHTML = `<div class="page"><div id="btMain"></div><div id="btWk"></div>
      <div class="card" id="btChartCard" hidden><h2 class="card-h">Live-Verlauf</h2><div class="body"><div class="chart-wrap small"><canvas id="btChart" role="img" aria-label="Renditeverlauf beider Spieler"></canvas></div></div></div>
      <div id="btForms"></div><div id="btLists"></div>
      <div class="card"><h2 class="card-h">Live zuschauen <button type="button" class="btn ghost small" data-act="liveReload">Aktualisieren</button></h2><div class="body" id="btLive"></div>
        <div class="body" id="specBox" hidden><div id="specHead"></div><div class="chart-wrap small"><canvas id="specChart" role="img" aria-label="Verlauf des beobachteten Battles"></canvas></div></div></div></div>`;
    chart = new LineChart($('#btChart'));
    specChart = new LineChart($('#specChart'));
  }
  const inv = b?.invites ?? [];
  const incoming = inv.filter((i) => i.toName === S.profile.name);
  const outgoing = inv.filter((i) => i.fromName === S.profile.name);
  const bp = S.battlePortfolio ?? b?.account;
  patch($('#btMain'), `
    ${incoming.map((i) => `<div class="card invite" role="alert"><div class="body invite-row"><p class="invite-txt"><b>${player(i.fromName, { av: 24 })}</b> fordert dich heraus: ${esc(i.modeName)}, ${esc(durLabel(i.durationMin).replace(/\.$/, ''))}. <span class="muted small">gültig bis ${when(i.expiresAt)}</span></p>
      <div class="row-actions invite-btns"><button type="button" class="btn buy" data-act="respond" data-id="${esc(i.id)}" data-accept="1">Annehmen</button><button type="button" class="btn ghost" data-act="respond" data-id="${esc(i.id)}" data-accept="0">Ablehnen</button></div></div></div>`).join('')}
    ${bt ? `<div class="card"><h2 class="card-h">Laufendes Battle</h2><div class="body">${battleCard(bt, { mine: true })}
      ${bp ? `${accBandHtml('battle', { lead: 'Dein' })}<div class="kpis"><div><small>Battle-Depot</small><b>${eur(bp.equity)}</b></div><div><small>Rendite</small><b>${chg(bp.returnPct)}</b></div><div><small>Kaufkraft</small><b>${eur(bp.available)}</b></div><div><small>Positionen</small><b>${int(bp.positions?.length ?? 0)}</b></div></div>
        ${bp.positions?.length ? `<table><tbody>${bp.positions.map((x) => `<tr><td><span class="sym-tag">${logo(x.symbol, { size: 20 })}${esc(x.symbol)}</span></td><td class="num">${int(x.qty)}</td><td class="num">${num(x.last)}</td><td class="num">${chg(x.pnlPct)}</td></tr>`).join('')}</tbody></table>` : ''}
        ${emptyDepotHint(bp, bt) || '<button type="button" class="btn" data-act="battleTicket">Mit Battle-Depot handeln</button>'}`
      : bt.wkKind ? `<p class="muted small">${bt.wkKind === 'tip' ? 'Montags-Tipp' : 'Wochenend-Portfolio'}: kein Handel, kein Battle-Depot – deine Abgabe steht unten.</p>`
        : '<p class="muted small">Klassischer Modus: Es zählt die Entwicklung deines Hauptdepots.</p>'}
    </div></div>` : ''}`);
  // Abgabe der Wochenend-Modi: nur neu zeichnen, wenn sich etwas Wesentliches ändert (Eingaben bleiben)
  const wkKey = JSON.stringify(bt?.wk ? [bt.id, bt.wk.locked, bt.wk.done, bt.wk.mine, bt.wk.oppDone, bt.wk.a, bt.wk.b] : null);
  if ($('#btWk')._key !== wkKey) { $('#btWk')._key = wkKey; $('#btWk').innerHTML = bt?.wk ? wkFormHtml(bt) : ''; }
  const cc = $('#btChartCard');
  cc.hidden = !bt || !!bt.wkKind && !bt.wk?.locked;
  if (bt) chart.set(seriesOf(bt), { tEnd: bt.endsAt });
  // Formulare nur neu zeichnen, wenn sich die Struktur ändert (Eingaben nicht überschreiben)
  const formKey = JSON.stringify([!!bt, !!b?.queue, b?.queue?.waitingSec ? Math.floor(b.queue.waitingSec / 5) : 0, b?.durations, (S.friends ?? []).length, prefillName, b?.wkWindow?.key ?? null]);
  if ($('#btForms')._key !== formKey) {
    $('#btForms')._key = formKey;
    $('#btForms').innerHTML = bt ? '' : formHtml(b);
    prefillName = '';
  }
  patch($('#btLists'), `<div class="grid2">
    <div class="card"><h2 class="card-h">Gesendete Einladungen</h2><div class="body">${outgoing.length ? `<ul class="plain">${outgoing.map((i) => `<li>an ${player(i.toName)} – ${esc(i.modeName)}, ${esc(durLabel(i.durationMin))} <span class="muted small">bis ${when(i.expiresAt)}</span></li>`).join('')}</ul>` : '<p class="muted">Keine.</p>'}</div></div>
    <div class="card"><h2 class="card-h">Verlauf</h2><div class="body flush scroll-x">${b?.history?.length ? `<table><thead><tr><th>Gegner</th><th>Modus</th><th class="num">Ergebnis</th><th>Ende</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
      ${b.history.map((h) => {
        const meA = h.aName === S.profile.name;
        const opp = meA ? h.bName : h.aName;
        const res = h.status === 'done' ? (h.winner ? (h.winner === S.profile.name ? '<span class="up">Sieg</span>' : '<span class="down">Niederlage</span>') : 'Unentschieden') : esc(h.status === 'annulled' ? 'annulliert' : 'abgebrochen');
        return `<tr><td>${h.bot ? `<span class="pl-static">${avatar(opp, { size: 22, badge: 'bot' })}<span>${esc(opp)}</span></span>` : player(opp, { av: 22 })}</td><td>${esc(h.modeName)}</td><td class="num">${res}<small class="block">${scoreTxt(h, meA ? h.aReturn : h.bReturn)} vs. ${scoreTxt(h, meA ? h.bReturn : h.aReturn)}</small></td><td>${when(h.endedAt ?? h.endsAt)}</td><td>${bt ? '' : `<button type="button" class="btn ghost small" data-act="rematch" data-id="${esc(h.id)}">Revanche</button>`}</td></tr>${h.report?.text ? `<tr class="spk-hist-row"><td colspan="5"><details class="spk-hist"><summary>${icon('news', { size: 14 })} Spielbericht</summary>${reportHtml(h.report, { title: `${h.aName} gegen ${h.bName}` })}</details></td></tr>` : ''}`;
      }).join('')}</tbody></table>` : emptyArt('swords', 'Fordere oben einen Mitspieler heraus oder starte ein Schnell-Battle – auch gegen den Index-Bot.', { title: 'Noch keine Battles', size: 'sm' })}</div></div></div>`);
  renderLive();
  renderTournaments();
  renderEvt();
}

function renderLive() {
  const box = $('#btLive');
  if (!box) {
    if (!loggedIn()) { const el = $('#v-battles'); el._html = null; el.insertAdjacentHTML('beforeend', '<div class="card page"><h2 class="card-h">Live zuschauen</h2><div class="body" id="btLive"></div><div class="body" id="specBox" hidden><div id="specHead"></div><div class="chart-wrap small"><canvas id="specChart"></canvas></div></div></div>'); specChart = new LineChart($('#specChart')); return renderLive(); }
    return;
  }
  patch(box, S.live?.length ? `<div class="scroll-x"><table><thead><tr><th>Battle</th><th>Modus</th><th class="num">Stand</th><th>Ende</th><th class="num">Zuschauer</th><th><span class="sr">Aktion</span></th></tr></thead><tbody>
    ${S.live.map((l) => `<tr><td>${esc(l.aName)} vs. ${esc(l.bName)}${l.tournament ? `<small class="block muted">${icon('trophy')} ${esc(l.tournament)}</small>` : ''}</td><td>${esc(l.modeName)}</td><td class="num">${scoreTxt(l, l.aReturn)} / ${scoreTxt(l, l.bReturn)}</td><td>${l.paused ? `<span class="bt-paused">${icon('hourglass', { size: 14 })} pausiert</span>${l.resumeAt ? `<small class="block muted">bis ${when(l.resumeAt)}</small>` : ''}` : when(l.endsAt)}</td><td class="num">${int(l.spectators)}</td><td><button type="button" class="btn ghost small" data-act="spectate" data-id="${esc(l.id)}">${S.spectate?.id === l.id ? 'Beobachtet' : 'Zuschauen'}</button></td></tr>`).join('')}</tbody></table></div>`
    : emptyArt('swords', 'Gerade läuft kein Battle. Sobald Spieler gegeneinander antreten, kannst du hier live zuschauen.', { size: 'sm' }));
  const sb = $('#specBox');
  sb.hidden = !S.spectate;
  if (S.spectate) {
    patch($('#specHead'), `${battleCard(S.spectate)}<button type="button" class="btn ghost small" data-act="spectateStop">Zuschauen beenden</button>`);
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
  sub('battles portfolio', () => { if (S.view === 'battles') render(); });
}

export function showBattles(opt = {}) {
  if (opt.challenge) prefillName = opt.challenge;
  render();
  loadBattles();
  loadLive();
  loadTournaments();
  loadEvt();
}
