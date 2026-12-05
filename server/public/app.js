// WiBoSim – Browser-Client. Einstieg: Verbindung, Navigation, Kopfzeile, Server-Nachrichten.
import { art } from './js/art.js';
import { celebrate, burstFrom, achMedal, SOBER_ACH } from './js/celebrate.js';
import { S, sub, changed, loggedIn } from './js/state.js';
import { api, connect, on, request, getToken, setToken, conn, reconnectNow } from './js/net.js';
import { initNetSync } from './js/netsync.js';
import { toast, openModal, closeAllModals, browserNotify, afterHistory } from './js/ui.js';
import { initNavFit, navFitCurrent } from './js/navfit.js';
import { esc, $, $$, num, int, eur, pct, chg, countdown, now, when, time, syncClock, store, setRivals, setText, patch } from './js/util.js';
import { initTrade, selectSymbol, subscribe, loadCompany, loadChart, tradeHooks, consumeFill } from './js/trade.js';
import { queueFill } from './js/fills.js';
import { showDelisted } from './js/delisted.js';
import { playConfirm } from './js/sound.js';
import { initDepot, showDepot } from './js/depot.js';
import { initInfo, showTermine, showNews, showIndex, showPaper } from './js/info.js';
import { initNotifyPrefs, chOk } from './js/notifyprefs.js';
import { initPolitics, showParliament, mergeParliament, mergeGovernment, setPolTab } from './js/politics.js';
import { initBattles, showBattles, loadBattles, onSpectate } from './js/battles.js';
import { initClans, showClans, loadClan } from './js/clans.js';
import { loadTournaments } from './js/tournaments.js';
import { initProgress, showProgress } from './js/progress.js';
import { initSeasonReview, announceSeasonEnd } from './js/seasonreview.js';
import { initSocial, showCommunity, onComment, onCommentDeleted, onInboxItem, loadFriends, openInbox, markRead } from './js/social.js';
import { initInbox, showInbox } from './js/inbox.js';
import { initAccount, openAuth, openSettings, setNovice, logout } from './js/account.js';
import { startTour } from './js/tutorial.js';
import { initTheme, setTheme } from './js/theme.js';
import { initVersion, mountVersion } from './js/version.js';
import { supportTile } from './js/support.js';
import { initToday, showToday, paintCounts } from './js/today.js';
import { initExp } from './js/exp.js';
import { initBug } from './js/bug.js';
import { initHuman, announceClient } from './js/human.js';
import { initHelp, showHandbook, hintsForView, firstTime } from './js/help.js';
import { initCoach } from './js/coach.js';
import { initInvite, inviteLanding } from './js/invite.js';
import { icon } from './js/icons.js';
import { setLogoSource } from './js/logos.js';
import { initDerivs } from './js/derivs.js';
import { initTicker } from './js/newsticker.js';
import { initSplash, showSplash, splashAfterLogout } from './js/splash.js';
import { initUserMenu, toggleUserMenu, closeUserMenu } from './js/usermenu.js';
import { initTaby } from './js/taby.js';
import { initUsage, mountPrivacyLink } from './js/privacy.js';
import { initUnlocks } from './js/unlockui.js';
import { initPortrait, portraitStart, afterPortrait } from './js/portrait.js';

const PHASE_SHORT = { closed: 'Börse geschlossen', preopen: 'Vorbörse', opening: 'Eröffnungsauktion', continuous: 'Fortlaufender Handel', closing: 'Schlussauktion' };
const VIEWS = ['heute', 'markt', 'handeln', 'depot', 'termine', 'parlament', 'battles', 'clans', 'fortschritt', 'community', 'post', 'news', 'hilfe', 'mehr'];
const isMobile = () => matchMedia('(max-width: 760px)').matches;
let tourRunning = false;

// ================================================================ Navigation
function go(view, opt = {}) {
  if (view === 'login') { openAuth(); return; }
  if (!VIEWS.includes(view)) view = 'markt';
  if (view === 'mehr' && !isMobile()) view = 'markt';
  const prevView = S.view;
  S.view = view;
  document.body.dataset.view = view;
  renderVhead(view);
  // Verlauf: jede Ansicht ein Eintrag (#ansicht) – „Zurück“ führt zur vorigen Ansicht statt aus der App
  if (!opt.fromPop) {
    afterHistory(() => {
      try {
        if (opt.replace || !history.state?.view) history.replaceState({ view }, '', `#${view}`);
        else if (history.state.view !== view && prevView !== view) history.pushState({ view }, '', `#${view}`);
      } catch { /* egal */ }
    });
  }
  const navKey = view === 'handeln' && !isMobile() ? 'markt' : view;
  for (const b of $$('#mainnav [data-view], #bnav [data-view]')) {
    const on = b.dataset.view === navKey || (b.closest('#mainnav') && view === 'handeln' && b.dataset.view === 'markt');
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  navFitCurrent();
  if (view === 'heute') showToday();
  else if (view === 'markt' || view === 'handeln') { tradeHooks.renderMarketList(); tradeHooks.renderStock(); tradeHooks.renderBook(); tradeHooks.drawChart(); tradeHooks.renderStabs(); tradeHooks.updateTicket(); }
  else if (view === 'depot') showDepot();
  else if (view === 'termine') showTermine();
  else if (view === 'parlament') showParliament();
  else if (view === 'battles') showBattles(opt);
  else if (view === 'clans') showClans();
  else if (view === 'fortschritt') showProgress(opt.tab);
  else if (view === 'community') showCommunity();
  else if (view === 'post') showInbox();
  else if (view === 'news') showNews();
  else if (view === 'hilfe') showHandbook();
  else if (view === 'mehr') renderMore();
  if (!tourRunning) setTimeout(() => hintsForView(view, S), 1500);
  if (!opt.keepScroll && !tourRunning) window.scrollTo({ top: 0 });
}

// Seitenkopf mit Bild für die ruhigeren Bereiche (Markt und Handeln bleiben bewusst schlicht)
const VHEAD = {
  depot: ['briefcase', 'Depot', 'Positionen, Orders, Steuern und Erträge auf einen Blick'],
  termine: ['calendar', 'Termine & Briefing', 'Was heute und am nächsten Handelstag wichtig wird'],
  parlament: ['parliament', 'Politik & Parlament', 'Gesetze bewegen Kurse – stimme mit ab und bring Vorlagen ein'],
  battles: ['swords', 'Battles & Turniere', 'Miss dich im direkten Duell mit anderen Spielern'],
  clans: ['clan', 'Clans & Fonds', 'Gemeinsam anlegen: Clan gründen, Fonds verwalten'],
  fortschritt: ['trophy', 'Aufgaben, Ligen & Ranglisten', 'Sammle Erfahrung, steig in der Liga auf, hol dir Erfolge'],
  community: ['users', 'Freunde & Community', 'Folge Spielern, lade Freunde ein, schreib dich mit ihnen'],
  news: ['news', 'Nachrichten & Konjunktur', 'Meldungen, Ereignisse und die Wirtschaftslage in Wiborien'],
  hilfe: ['book', 'Handbuch & Begriffe', 'Alles rund ums Spiel verständlich erklärt'],
};
let vheadView = '';
function renderVhead(view) {
  const el = $('#vhead');
  if (!el || vheadView === view) return;
  vheadView = view;
  const h = VHEAD[view];
  el.hidden = !h;
  if (!h) { el.innerHTML = ''; return; }
  el.style.setProperty('--tint', `var(--vh-${view})`);
  el.innerHTML = `<div class="vh-in">${art(h[0], { cls: 'vh-art' })}<div><h1 class="vh-t">${esc(h[1])}</h1><p class="vh-s">${esc(h[2])}</p></div></div>`;
}

function renderMore() {
  const items = [
    ['termine', 'calendar', 'Termine & Morgenbriefing', 'Kalender, Briefing, Tippspiel'], ['parlament', 'parliament', 'Politik & Parlament', 'Gesetze, Wahlen, Stimmung'],
    ['battles', 'swords', 'Battles & Turniere', 'Duelle gegen Mitspieler'], ['clans', 'clan', 'Clans & Fonds', 'Gemeinsam anlegen'],
    ['fortschritt', 'trophy', 'Aufgaben, Ligen & Ranglisten', 'XP, Ligen, Bestenlisten'], ['community', 'users', 'Freunde & Community', 'Folgen, Profile, Aktivität'],
    ['news', 'news', 'Nachrichten & Konjunktur', 'Meldungen und Wirtschaftslage'], ['hilfe', 'book', 'Handbuch & Begriffe', 'Alles verständlich erklärt'],
  ];
  const n = (S.inbox.unread ?? 0) + (S.dms?.unread ?? 0);
  const tile = (attrs, a, t, sub, cls = '') => `<button type="button" class="more-item${cls}" ${attrs}>${art(a, { cls: 'more-art' })}<span class="more-t">${t}</span>${sub ? `<small class="more-sub">${sub}</small>` : ''}</button>`;
  $('#v-mehr').innerHTML = `<div class="page"><div class="more-grid">
    ${items.map(([v, a, t, sub]) => tile(`data-act="view" data-view="${v}"`, a, esc(t), esc(sub))).join('')}
    ${loggedIn() ? `${tile('data-act="inbox"', 'inbox', 'Posteingang', n ? `${int(n)} ungelesen` : 'Meldungen und Nachrichten')}
      ${tile('data-act="user"', 'gear', 'Profil &amp; Einstellungen', 'Konto, Benachrichtigungen')}
      ${tile('data-act="helpChat"', 'chat', 'Hilfe-Chat', 'Fragen zum Spiel stellen')}
      ${tile('data-act="tutorial"', 'cap', 'Einführung', 'Kurze Tour durchs Spiel')}
      ${tile('data-act="logout"', 'logout', 'Abmelden', '', ' more-logout')}`
    : tile('data-act="login"', 'key', 'Anmelden / Registrieren', 'Kostenlos mitspielen')}
    ${tile('data-act="bug"', 'bug', 'Fehler melden', 'Direkt an den Entwickler')}
    ${tile('data-act="privacy"', 'key', 'Datenschutz', 'Was gespeichert wird')}
    ${tile('data-act="changelog"', 'sparkles', 'Was ist neu?', S.version?.version ? `Version ${esc(S.version.version)}` : 'Neuerungen im Spiel')}
    ${supportTile()}
  </div></div>`;
  paintCounts();
}

// ================================================================ Kopfzeile & Börsenuhr
function renderHeader() {
  const m = S.market;
  if (!m) return;
  const ph = $('#phase');
  ph.dataset.phase = m.after ? 'evening' : m.phase;
  setText($('#phaseLabel'), m.after ? m.label : PHASE_SHORT[m.phase] ?? m.label);
  const idx = m.index;
  $('#hIndex').innerHTML = `${num(idx.value, 0)} ${chg(idx.change)}`;
  setText($('#seasonLbl'), `Saison ${m.season?.n ?? ''}`);
  $('#repSeason').hidden = !m.reportingSeason;
  setText($('#timeMode'), S.info?.timeModes?.[m.timeMode] ?? m.timeMode);
  const po = m.politics;
  const gov = $('#hGov');
  if (po && gov) {
    const coal = po.coalition?.length ? po.coalition.join('/') : 'ohne Mehrheit';
    const html = `${esc(coal)} · ${esc(po.rating ?? '–')}${po.noConfidence ? ' · <span class="warn">MV</span>' : ''}`;
    if (gov._h !== html) { gov.innerHTML = html; gov._h = html; }
    const sub = po.electionAt && po.electionAt > now() ? `Wahl in ${countdown(po.electionAt - now())}` : 'Regierung';
    setText($('#govSub'), sub);
    // Name beginnt mit dem sichtbaren Text (Sprachsteuerung), danach die Langform
    const lbl = `${sub} ${coal} · ${po.rating ?? '–'}${po.noConfidence ? ' · MV' : ''}: Regierung ${coal}, Rating ${po.rating ?? 'unbekannt'}${po.electionAt ? `, Wahl ${when(po.electionAt)}` : ''}${po.noConfidence ? ', Misstrauensvotum läuft' : ''}`;
    if ($('#govStat').getAttribute('aria-label') !== lbl) $('#govStat').setAttribute('aria-label', lbl);
  }
  tickClock();
}

// Marktphasen-Hinweis (Abend-/Wochenendhandel, Börse geschlossen, Vorbörse): kompaktes Band mit Bild, aufklappbar,
// bis zur nächsten Phase schließbar. Countdown-Angaben laufen über .cd[data-until], damit das Band nicht ständig neu gebaut wird.
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function phaseBand(ban, b) {
  if (store.get(b.key)) { ban.hidden = true; return; }
  ban.hidden = false;
  ban.classList.add('ah');
  ban.classList.toggle('ah-closed', b.tone === 'closed');
  ban.classList.toggle('ah-pre', b.tone === 'pre');
  if (ban._t === b.sig) return;
  ban._t = b.sig;
  ban._key = b.key;
  ban.innerHTML = `${art(b.art, { cls: 'ah-art' })}
    <details class="ah-more"><summary><span class="ah-line"><b>${b.title}</b><span class="ah-short"> – ${b.short}</span>${b.desk ? `<span class="ah-desk"> · ${b.desk}</span>` : ''}</span><span class="ah-tg" aria-hidden="true">${icon('back', { size: 14, cls: 'ah-chev' })}</span><span class="sr">Details</span></summary>
      <p>${b.detail}</p></details>
    <button type="button" class="ah-x" data-ahhide aria-label="Hinweis ausblenden" title="Ausblenden">${icon('close', { size: 16 })}</button>`;
  if (!ban._ahBound) {
    ban._ahBound = true;
    ban.addEventListener('click', (e) => {
      if (!e.target.closest('[data-ahhide]') || !ban._key) return;
      store.set(ban._key, 1);
      ban.hidden = true;
    });
  }
}
const cd = (ts) => `<span class="cd" data-until="${ts}">${countdown(ts - now())}</span>`;
function afterBanner(ban, m) {
  const wk = m.after === 'weekend';
  const name = wk ? 'Wochenendhandel' : 'Abendhandel';
  phaseBand(ban, {
    key: `ahHide.${m.after}.${dayKey(m.afterEndsAt)}`, sig: `${m.after}|${m.afterEndsAt}`, art: wk ? 'weekend' : 'moon',
    title: `${name} bis ${time(m.afterEndsAt)}`, short: 'sofort handeln mit dem Market Maker', desk: 'breitere Spanne, begrenzte Stückzahl',
    detail: `<b>${name} geöffnet</b> bis ${when(m.afterEndsAt)}: Aktien, Anleihen, Rohstoffe und Devisen handelst du jetzt sofort mit dem Market Maker – mit breiterer Spanne und begrenzter Stückzahl. Normale Orders werden für die Eröffnungsauktion gesammelt. <button type="button" class="linkish" data-act="view" data-view="termine">Tippspiel &amp; Termine</button>`,
  });
}
function closedBanner(ban, m, nextOpen) {
  const at = nextOpen ?? m.nextPreOpen;
  phaseBand(ban, {
    key: `ahHide.closed.${dayKey(m.nextPreOpen)}`, sig: `closed|${m.nextPreOpen}|${nextOpen}`, art: 'calendar', tone: 'closed',
    title: 'Börse geschlossen', short: `öffnet ${when(at)} (in ${cd(at)})`, desk: 'Orders werden für die Eröffnung gesammelt',
    detail: `<b>Börse geschlossen.</b> ${nextOpen ? `Vorbörse ${when(m.nextPreOpen)}, Eröffnungsauktion ${when(nextOpen)} (in ${cd(nextOpen)})` : `Nächste Vorbörse ${when(m.nextPreOpen)} (in ${cd(m.nextPreOpen)})`}. Orders werden für die Eröffnung gesammelt – Depot, Kalender, Briefing und Kommentare funktionieren wie gewohnt.`,
  });
}
function preBanner(ban, m) {
  phaseBand(ban, {
    key: `ahHide.pre.${dayKey(m.openAt)}`, sig: `pre|${m.openAt}`, art: 'coffee', tone: 'pre',
    title: 'Vorbörse', short: `Eröffnungsauktion ${time(m.openAt)} (in ${cd(m.openAt)})`, desk: 'Orders werden gesammelt',
    detail: `<b>Vorbörse.</b> Eröffnungsauktion ${when(m.openAt)}. Orders werden gesammelt. <button type="button" class="linkish" data-act="view" data-view="termine">Morgenbriefing lesen</button>`,
  });
}

function tickClock() {
  const m = S.market;
  if (m) {
    const left = m.endsAt - now();
    let sub = '';
    const nextOpen = m.openAt > now() ? m.openAt : null;   // im Turbo-Modus liegt openAt nach Schluss schon zurück
    if (m.phase === 'closed' && m.after && m.afterEndsAt > now()) sub = `Market Maker · bis ${when(m.afterEndsAt)} (in ${countdown(m.afterEndsAt - now())})`;
    else if (m.phase === 'closed') sub = nextOpen ? `öffnet ${when(nextOpen)} · in ${countdown(nextOpen - now())}` : `Vorbörse ${when(m.nextPreOpen)} · in ${countdown(m.nextPreOpen - now())}`;
    else if (m.phase === 'preopen') sub = `Eröffnungsauktion in ${countdown(left)}`;
    else if (m.phase === 'opening') sub = `endet in ca. ${countdown(left)} (zufällig)`;
    else if (m.phase === 'continuous') sub = `Schlussauktion in ${countdown(left)}`;
    else if (m.phase === 'closing') sub = `endet in ca. ${countdown(left)} (zufällig)`;
    if (conn.state !== 'open') sub = 'keine Verbindung – Kurse nicht aktuell';
    $('#phase').classList.toggle('stale', conn.state !== 'open');
    setText($('#phaseSub'), sub);
    $('#phase').setAttribute('aria-label', `${m.after ? m.label : PHASE_SHORT[m.phase]}, ${sub}`);
    setText($('#hSeason'), m.season ? `endet in ${countdown(m.season.endsAt - now())}` : '–');
    if (m.politics?.electionAt && m.politics.electionAt > now()) setText($('#govSub'), `Wahl in ${countdown(m.politics.electionAt - now())}`);
    const ban = $('#marketBanner');
    if (m.phase === 'closed' && m.after && m.afterEndsAt > now()) afterBanner(ban, m);
    else if (m.phase === 'closed') closedBanner(ban, m, nextOpen);
    else if (m.phase === 'preopen') preBanner(ban, m);
    else ban.hidden = true;
  }
  for (const el of $$('.cd[data-until]')) setText(el, countdown(Number(el.dataset.until) - now()));
}

function renderUser() {
  const p = S.profile;
  setText($('#userBtn'), p ? p.name : 'Anmelden');
  $('#userBtn').setAttribute('aria-label', p ? `Profil und Einstellungen von ${p.name}` : 'Anmelden oder registrieren');
  $('#bellBtn').hidden = !p;
  $('#eqBtn').hidden = !p || !S.portfolio;
  if (S.portfolio) patch($('#hEquity'), `${eur(S.portfolio.equity, 0)} <span class="small">${chg(S.portfolio.returnPct)}</span>`);
}

// Verbindungsstatus: kleiner Hinweis in der Kopfzeile beim ersten Verbinden, gut sichtbarer Balken nach einer Trennung
let everOpen = false;
function renderConn() {
  const el = $('#conn'), bar = $('#connBar');
  if (conn.state === 'open') { el.hidden = true; bar.hidden = true; everOpen = true; return; }
  const secs = Math.max(0, Math.ceil((conn.retryAt - Date.now()) / 1000));
  const showBar = everOpen || conn.state === 'closed';
  el.hidden = showBar;
  if (!showBar) { el.textContent = 'Verbinde …'; return; }
  document.documentElement.style.setProperty('--hdr-h', `${$('header.top')?.offsetHeight ?? 56}px`);
  const mode = conn.state === 'closed' ? 'closed' : 'connecting';
  if (bar.hidden || bar.dataset.mode !== mode) {
    bar.dataset.mode = mode;
    bar.innerHTML = `${art('plug', { cls: 'conn-art' })}<span>Verbindung getrennt – wird wiederhergestellt …</span>${mode === 'closed'
      ? '<span class="small" aria-hidden="true">neuer Versuch in <b id="connSecs"></b> s</span><button type="button" class="btn small" data-act="reconnect" data-nofeedback>Jetzt verbinden</button>'
      : '<span class="small">verbinde …</span>'}`;
    bar.hidden = false;
  }
  const s = $('#connSecs');
  if (s) s.textContent = String(secs);
}

// ================================================================ Anmeldung
async function authWithToken(isNew = false) {
  const token = getToken();
  if (!token) return;
  try {
    const r = await request('auth', { token });
    applyAuth(r);
    announceClient(r);
    loadFriends();
    if (isNew) toast(`Willkommen, ${r.profile.name}!`, 'ok');
    // Direktaufruf /firma/SYM: Einführung erst nach dem Schließen des Porträts
    if (r.profile.novice && !tourRunning) afterPortrait(() => { if (!tourRunning && S.profile?.novice) runTour(); });
  } catch (e) {
    if (/Sitzung|anmelden/i.test(e.message)) { setToken(null); S.profile = null; changed('profile'); openAuth('login', e.message); }
  }
}

function applyAuth(r) {
  S.profile = r.profile;
  S.portfolio = r.portfolio; S.battlePortfolio = r.battlePortfolio; S.battle = r.battle; S.fundPortfolio = r.fundPortfolio ?? null;
  if (r.parliament) mergeParliament(r.parliament, true);
  if (r.government) mergeGovernment(r.government, true);
  S.battles = r.battles; S.quests = r.quests; S.inbox = r.inbox ?? { items: [], unread: 0 }; S.dms = r.dms ?? { convs: [], unread: 0, policy: 'friends', blocks: [] }; S.todo = r.todo ?? null;
  changed('profile', 'portfolio', 'battles', 'quests', 'inbox', 'dms', 'parliament', 'government', 'todo');
  renderUser();
  go(S.view, { keepScroll: true });
}

function loggedOut() {
  S.profile = null; S.portfolio = null; S.battlePortfolio = null; S.battle = null; S.battles = null; S.quests = null; S.fundPortfolio = null; S.clan = null;
  S.league = null; S.friends = null; S.journal = null; S.inbox = { items: [], unread: 0 }; S.dms = { convs: [], unread: 0, policy: 'friends', blocks: [] }; S.account = 'main'; S.todo = null;
  if (S.government) S.government = { ...S.government, me: null };
  changed('profile', 'portfolio', 'inbox', 'dms', 'battles', 'quests', 'government', 'todo');
  renderUser();
  go(S.view, { keepScroll: true });
  if (!getToken()) splashAfterLogout();
}

function runTour() {
  tourRunning = true;
  if (!store.get('simpleChosen', false)) { S.simple = true; store.set('simple', true); changed('simple'); }
  startTour(go, (done) => {
    tourRunning = false;
    setNovice(false);
    // Die Begrüßung im Posteingang („Einführung starten“) ist damit erledigt
    const welcome = (S.inbox.items ?? []).filter((i) => i.kind === 'welcome' && !i.read).map((i) => i.id);
    if (done && welcome.length) markRead(welcome);
    go(isMobile() ? 'markt' : 'markt');
    if (done) celebrate({ art: 'cap', kicker: 'Einführung abgeschlossen', title: 'Bereit für die Börse!', text: 'Viel Erfolg! Begriffe mit gepunkteter Linie erklären sich per Klick.', burst: 'confetti', action: { label: 'Ersten Kauf planen', run: () => go('handeln') } });
    else toast('Einführung übersprungen. Du findest sie jederzeit in den Einstellungen.', 'info');
  });
}

// ================================================================ Server-Nachrichten
const delistShown = new Set();   // Hinweis „von der Börse genommen“ je Wert nur einmal je Sitzung
function applyMarket(market) {
  const { tickers, ...rest } = market;
  syncClock(rest.serverTime);
  S.prevLast = new Map(S.tickers.map((t) => [t.symbol, t.last]));
  S.market = { ...S.market, ...rest };
  S.tickers = tickers;
  S.tickerMap = new Map(tickers.map((t) => [t.symbol, t]));
  if (!S.tickerMap.has(S.symbol) && tickers[0]) {
    // gewählter Wert nicht mehr in der Marktliste (von der Börse genommen, auch aus einem früheren Besuch): Hinweis zeigen
    const old = S.symbol;
    S.symbol = tickers[0].symbol;
    if (old && !delistShown.has(old)) { delistShown.add(old); showDelisted(old, { quiet: true }); }
  }
  renderHeader();
  changed('market');
}


function wire() {
  on('_conn', () => { renderConn(); tickClock(); });
  on('_open', async () => {
    await authWithToken();
    subscribe();
    loadCompany();
    loadChart();
    if (S.spectate) request('spectate', { battleId: S.spectate.id }).then((r) => onSpectate(r)).catch(() => { S.spectate = null; });
  });
  on('hello', (m) => {
    if (m.version) S.version = m.version;
    setRivals(m.rivals);
    S.news = m.news ?? []; S.events = m.events ?? []; S.leaderboard = m.leaderboard; S.motd = m.motd;
    if (S.info) { S.info.battleModes ??= m.battleModes; S.info.sectors ??= m.sectors; S.info.assetClasses ??= m.assetClasses; }
    if (m.parliament) mergeParliament(m.parliament);
    if (m.government) mergeGovernment(m.government);
    applyMarket(m.market);
    changed('news', 'events', 'leaderboard');
    // Begrüßung nicht über einen offenen Dialog (z. B. Anmeldung) legen – sie kommt beim nächsten Besuch
    // (und nicht über das Firmenporträt – dann erst nach dessen Schließen)
    if (m.motd && store.get('motd') !== m.motd && !document.querySelector('.modal-bg')) afterPortrait(() => { if (store.get('motd') === m.motd) return; toast(m.motd, 'info', { title: 'Willkommen' }); store.set('motd', m.motd); });
  });
  initNetSync(applyMarket, (m) => tradeHooks.onBook(m));   // Markt und Orderbuch: Schlüsselbild + Deltas (netsync.js)
  on('phase', (m) => {
    const prev = S.market?.phase;
    S.market = { ...S.market, ...m.phase };
    renderHeader();
    changed('market');
    const prevAfter = S.market?._after ?? null;
    S.market._after = m.phase.after ?? null;
    if (m.phase.after && m.phase.after !== prevAfter) {
      toast(`${m.phase.label} geöffnet – sofort handeln über den Market Maker.`, 'info', { title: 'Börsenuhr', ms: 4500 });
      if (loggedIn()) setTimeout(() => firstTime('evening', 'Abendhandel', 'Nach Börsenschluss handelst du sofort mit einem Market Maker – mit breiterem Spread und begrenzter Größe. Der Abendkurs zeigt, wohin die Eröffnung tendiert.', { term: 'Abendhandel' }), 5000);
    }
    else if (prev && prev !== m.phase.phase && ['opening', 'continuous', 'closed'].includes(m.phase.phase)) toast(`${m.phase.label}`, 'info', { title: 'Börsenuhr', ms: 3500 });
  });
  on('book', (m) => tradeHooks.onBook(m));
  on('portfolio', (m) => {
    S.portfolio = m.portfolio; S.battlePortfolio = m.battlePortfolio; S.battle = m.battle; S.fundPortfolio = m.fundPortfolio ?? null;
    if (S.account === 'fund' && !S.fundPortfolio) { S.account = 'main'; changed('account'); }
    renderUser();
    changed('portfolio');
  });
  on('leaderboard', (m) => { S.leaderboard = m.leaderboard; changed('leaderboard'); });
  on('news', (m) => { S.news = [m.news, ...S.news.filter((n) => n.id !== m.news.id)].slice(0, 100); changed('news'); });
  on('event', (m) => { S.events = [m.event, ...S.events].slice(0, 200); changed('events'); });
  on('parliament', (m) => mergeParliament(m.parliament));
  on('government', (m) => mergeGovernment(m.government));
  on('inbox', onInboxItem);
  on('comment', (m) => onComment(m.comment));
  on('commentDeleted', (m) => onCommentDeleted(m.id));
  // Ausführungen der gerade gesendeten Order fasst deren Bestätigung zusammen (kein doppelter Toast)
  on('fill', (m) => { if (consumeFill(m)) return; queueFill(m); playConfirm(); });
  let coinAt = 0;
  on('dividend', (m) => {
    const t = toast(`${m.symbol}: ${eur(m.amount)} gutgeschrieben${m.tax > 0.005 ? ` · Steuer ${eur(m.tax)} einbehalten` : m.tax < -0.005 ? ` · Steuererstattung ${eur(-m.tax)}` : ''}`, 'ok', { title: 'Dividende', logo: m.symbol, badge: 'dividend' });
    if (Date.now() - coinAt > 4000) { coinAt = Date.now(); burstFrom(t, 'coins', { n: 14 }); }
  });
  on('condTriggered', (m) => toast(m.text, 'info', { title: 'Bedingte Order', badge: 'order' }));
  on('marginWarning', (m) => { toast(`Margin-Auslastung ${num(m.usage * 100, 0)} %. Short-Positionen reduzieren, sonst droht ein Margin Call.`, 'warn', { title: 'Margin-Warnung', ms: 9000, badge: 'margin' }); browserNotify('Margin-Warnung', `Auslastung ${num(m.usage * 100, 0)} %`); });
  on('marginCall', (m) => { toast(m.text, 'err', { title: 'Margin Call', ms: 12000, badge: 'margin' }); browserNotify('Margin Call', m.text); });
  on('regulator', (m) => toast(m.text, 'err', { title: 'Börsenaufsicht (WiBaFin)', ms: 10000, badge: 'regulator' }));
  on('achievement', (m) => {
    const a = m.achievement;
    if (!chOk(m)) { refreshMe(); return; }   // Hinweis abbestellt (Benachrichtigungen)
    const sober = SOBER_ACH.has(a.id);
    celebrate({ artHtml: achMedal(a), kicker: sober ? 'Erfolg – mit Lehrgeld' : 'Erfolg freigeschaltet', title: a.title, text: a.id === 'first_trade' ? 'Dein erster Trade ist ausgeführt – willkommen an der Börse von Wiborien!' : a.desc, tone: sober ? 'calm' : 'gold', burst: sober ? null : 'confetti', action: { label: 'Alle Erfolge', run: () => go('fortschritt', { tab: 'achievements' }) } });
    refreshMe();
  });
  on('levelUp', (m) => {
    if (chOk(m)) celebrate({ art: 'levelup', kicker: 'Level-Aufstieg', title: `Level ${m.level}`, text: 'Stark! Deine Erfahrung wächst – neue Aufgaben bringen dich weiter.', burst: 'sparks', action: { label: 'Zu den Aufgaben', run: () => go('fortschritt', { tab: 'quests' }) } });
    refreshMe();
  });
  on('quest', async (m) => {
    if (chOk(m)) burstFrom(toast(`${m.quest.text} (+${m.quest.xp} XP)`, 'gold', { title: 'Aufgabe erledigt', art: 'check' }), 'sparks', { n: 26 });
    try { S.quests = (await request('quests')).quests; changed('quests'); } catch { /* egal */ }
  });
  on('battleInvite', (m) => { if (chOk(m)) toast(`${m.invite.fromName} fordert dich heraus (${m.invite.modeName}).`, 'gold', { title: 'Battle-Einladung', ms: 9000 }); if (chOk(m, 'push')) browserNotify('Battle-Einladung', `${m.invite.fromName} fordert dich heraus`); loadBattles(); });
  on('battleDeclined', (m) => { if (chOk(m)) toast(`${m.by} hat deine Einladung abgelehnt.`, 'info', { title: 'Battle' }); loadBattles(); });
  on('battle', (m) => { S.battle = m.battle; if (chOk(m)) toast(`${m.battle.aName} vs. ${m.battle.bName} (${m.battle.modeName}) läuft!`, 'gold', { title: 'Battle gestartet' }); loadBattles(); changed('battles'); });
  on('battleEnd', (m) => {
    const b = m.battle;
    S.battle = null;
    if (S.account === 'battle') S.account = 'main';
    const me = S.profile?.name;
    const res = b.status !== 'done' ? `annulliert${b.reason ? `: ${b.reason}` : ''}` : b.winner ? (b.winner === me ? 'Du hast gewonnen!' : `${b.winner} gewinnt.`) : 'Unentschieden.';
    const score = `${b.aName} ${pct(b.aReturn ?? 0)} vs. ${b.bName} ${pct(b.bReturn ?? 0)}`;
    const mine = b.aName === me || b.bName === me;
    if (!chOk(m)) { /* Hinweis abbestellt */ } else if (b.status !== 'done' || !mine) toast(`${score} – ${res}`, 'info', { title: 'Battle beendet', ms: 9000 });
    else if (b.winner === me) celebrate({ art: 'trophy', kicker: 'Battle gewonnen', title: 'Du hast gewonnen!', text: score, burst: 'confetti', action: { label: 'Neues Battle', run: () => go('battles') } });
    else if (b.winner) celebrate({ art: 'cloud', kicker: 'Battle verloren', title: 'Knapp daneben', text: `${score}. Nächstes Mal klappt es – Revanche?`, tone: 'calm', action: { label: 'Revanche planen', run: () => go('battles') } });
    else celebrate({ art: 'swords', kicker: 'Battle beendet', title: 'Unentschieden', text: score, tone: 'calm' });
    loadBattles(); changed('battles', 'account');
  });
  on('spectate', onSpectate);
  on('fund', (m) => { if (chOk(m)) toast(m.text, 'info', { title: 'Clan-Fonds' }); if (S.view === 'clans') loadClan(); });
  on('tournament', () => { if (S.view === 'battles') loadTournaments(); });
  on('season', (m) => { S.market = { ...S.market, season: { n: m.season.n, endsAt: m.season.endsAt } }; renderHeader(); celebrate({ art: 'flag', kicker: 'Neue Saison', title: `Saison ${m.season.n} beginnt`, text: 'Alle Depots starten neu – gleiche Chancen für alle. Viel Erfolg!', burst: 'confetti' }); });
  on('seasonRecap', (m) => { if (S.profile) S.profile.recap = m.recap; announceSeasonEnd(m.recap); });
  on('announcement', (m) => {
    const a = $('#announce');
    a.hidden = false;
    a.innerHTML = `<b>Durchsage der Spielleitung:</b> ${esc(m.text)} <button type="button" class="linkish" data-act="closeAnnounce">schließen</button>`;
    toast(m.text, 'gold', { title: 'Durchsage', ms: 10000 });
  });
  on('kicked', (m) => {
    setToken(null);
    loggedOut();
    closeAllModals();
    openModal(`<h2>Verbindung beendet</h2><p>${esc(m.text)}</p><div class="dlg-actions"><button type="button" class="btn" data-act="login">Zur Anmeldung</button></div>`, { label: 'Abgemeldet' });
  });
  on('error', (m) => toast(m.error, 'err'));
  on('delisted', (m) => {
    const what = m.reason === 'insolvency' ? 'Insolvenz, Aktionäre erhalten 0 €' : `Abfindung ${eur(m.price)} je Aktie`;
    toast(`${m.name} (${m.symbol}) wird nicht mehr gehandelt – ${what}.`, 'warn', { title: 'Rückzug von der Börse', ms: 9000, logo: m.symbol });
  });
}

async function refreshMe() {
  if (!loggedIn()) return;
  try { S.profile = (await request('me')).profile; changed('profile'); renderUser(); } catch { /* egal */ }
}

// ================================================================ Klicks
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'view') { closeAllModals(); go(a.dataset.view); }
  else if (act === 'indexView') { closeAllModals(); go('news'); showIndex(a.dataset.id || 'WIBOALL'); }
  else if (act === 'paperView') { closeAllModals(); a.closest('.toast')?.remove(); go('news'); showPaper(); }
  else if (act === 'sym') { closeAllModals(); selectSymbol(a.dataset.sym, { go: true }); }
  else if (act === 'user') {
    if (!loggedIn()) openAuth();
    else if (a.id === 'userBtn') toggleUserMenu(a);   // Name oben rechts: Kontomenü mit Abmelden
    else { closeUserMenu(); openSettings(); }
  }
  else if (act === 'logout') { closeUserMenu(); logout(); }
  else if (act === 'login') { closeAllModals(); openAuth(); }
  else if (act === 'tutorial') { closeAllModals(); runTour(); }
  else if (act === 'reconnect') reconnectNow();
  else if (act === 'polTab') { closeAllModals(); setPolTab(a.dataset.tab); go('parlament'); }
  else if (act === 'closeAnnounce') $('#announce').hidden = true;
  else if (act === 'theme') setTheme(a.dataset.mode);
});

// ================================================================ Start
async function main() {
  initTheme();
  // Börsenneulinge: Name (Monogramm), Branche und Pool-Marke aus Ticker bzw. laufendem Börsengang
  // Quelle für Logos von Börsenneulingen: Ticker, laufende Zeichnung oder angekündigte Abspaltung (Tochter noch nicht gelistet)
  const spinSrc = (sym) => { const x = S.company?.corporate?.spinoff; return x?.child === sym ? { name: x.childName, sector: x.sector, mark: x.mark } : null; };
  setLogoSource((sym) => S.tickerMap.get(sym) ?? S.ipo?.pending?.find((x) => x.symbol === sym) ?? spinSrc(sym));
  initVersion();
  mountVersion(document.getElementById('verNav'));
  mountPrivacyLink(document.getElementById('verNav')); initUsage();   // Datenschutz-Link, Nutzungsstatistik (privacy.js)
  initAccount({ authed: (isNew) => authWithToken(isNew), loggedOut });
  initSplash({ authed: (isNew) => authWithToken(isNew) });
  initUserMenu();
  initNotifyPrefs();
  initTrade(go);
  initDepot();
  initCoach();
  initDerivs();
  initInfo();
  initTicker();
  initPolitics();
  initBattles(go);
  initClans(go);
  initProgress();
  initSeasonReview();
  initSocial(go);
  initInbox();
  // Kleine Bilder in der Hauptnavigation (Rechner)
  const NAV_ART = { heute: 'check', markt: 'chart', depot: 'briefcase', termine: 'calendar', parlament: 'parliament', battles: 'swords', clans: 'clan', fortschritt: 'trophy', community: 'users', news: 'news', hilfe: 'book' };
  for (const b of $$('#mainnav [data-view]')) if (NAV_ART[b.dataset.view] && !b.querySelector('.nav-art')) b.insertAdjacentHTML('afterbegin', art(NAV_ART[b.dataset.view], { cls: 'nav-art' }));
  initToday(go);
  initExp(go);   // Rückkehr-Zusammenfassung, Leserbriefe, Saisonziele
  initBug();
  initHuman();
  initHelp(go);
  initInvite();
  initTaby();
  initUnlocks(go);   // Stufen: Funktionen schrittweise freischalten (unlockui.js)
  initPortrait();    // Firmenporträt (portrait.js): Knöpfe data-prt, Adresse #firma/SYM
  sub('tutorial', () => runTour());
  sub('profile', () => { renderUser(); if (S.view === 'mehr') renderMore(); });
  sub('inbox dms', () => { if (S.view === 'mehr') renderMore(); });
  sub('account', () => { tradeHooks.updateTicket(); tradeHooks.renderMarketList(); });
  try { S.info = await api('/api/info', { auth: false }); } catch (e) { toast(e.message, 'err'); }
  wire();
  initNavFit();
  // Kopfhöhe als CSS-Variable: Sprungziele (Reiter, Termine) landen nicht unter dem klebenden Kopf
  const hdr = $('header.top');
  const nav = $('#mainnav');
  const measureTop = () => {
    const h = hdr?.offsetHeight ?? 56;
    const ns = nav ? getComputedStyle(nav) : null;
    const n = ns && ns.display !== 'none' && ns.position === 'sticky' ? nav.offsetHeight : 0;
    const st = hdr && getComputedStyle(hdr).position === 'sticky' ? h : 0;
    document.documentElement.style.setProperty('--hdr-h', `${h}px`);
    document.documentElement.style.setProperty('--top-h', `${st + n}px`);
  };
  measureTop();
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(measureTop); if (hdr) ro.observe(hdr); if (nav) ro.observe(nav); }
  window.addEventListener('resize', measureTop, { passive: true });
  const startView = decodeURIComponent(location.hash.slice(1));
  go(VIEWS.includes(startView) ? startView : 'markt', { replace: true });
  portraitStart(`#${startView}`);   // Adresse #firma/SYM öffnet das Firmenporträt (portrait.js)
  window.addEventListener('popstate', (e) => {
    const v = e.state?.view;
    if (!v || !VIEWS.includes(v)) return;
    closeAllModals();
    go(v, { fromPop: true });
  });
  connect();
  let n = 0;
  setInterval(() => {
    n++;
    tickClock();
    if (conn.state === 'closed') renderConn();
    if (S.view === 'battles' && S.battles?.queue && n % 5 === 0) loadBattles();
  }, 1000);
  matchMedia('(max-width: 760px)').addEventListener('change', () => go(S.view === 'mehr' ? 'markt' : S.view, { keepScroll: true }));
  // Ohne Anmeldung: Startseite (Einladungslink: mit Willkommenskarte und eingetragenem Code)
  if (await inviteLanding((invite) => showSplash({ invite }))) store.set('visited', true);
  // geteilter Link /firma/SYM: erst das Porträt, die Startseite nach dessen Schließen
  else if (!getToken()) { store.set('visited', true); afterPortrait(() => { if (!getToken()) showSplash(); }); }
}

main();
