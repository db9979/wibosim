// WiBoSim – Browser-Client. Einstieg: Verbindung, Navigation, Kopfzeile, Server-Nachrichten.
import { art } from './js/art.js';
import { celebrate } from './js/celebrate.js';
import { S, sub, changed, loggedIn } from './js/state.js';
import { api, connect, request, getToken, setToken, conn, reconnectNow } from './js/net.js';
import { toast, closeAllModals, afterHistory } from './js/ui.js';
import { initNavFit, navFitCurrent } from './js/navfit.js';
import { esc, $, $$, num, int, eur, chg, countdown, now, when, time, store, setText, patch } from './js/util.js';
import { initTrade, selectSymbol, tradeHooks } from './js/trade.js';
import { initTradeViews, tvSync } from './js/tradeviews.js';   // Ansichten im Handel: Klassisch | Liste | Terminal | Heatmap
import { initDepot, showDepot } from './js/depot.js';
import { initInfo, showTermine, showNews, showIndex, showPaper } from './js/info.js';
import { initNotifyPrefs } from './js/notifyprefs.js';
import { initPolitics, showParliament, mergeParliament, mergeGovernment, setPolTab } from './js/politics.js';
import { initBattles, showBattles, loadBattles } from './js/battles.js';
import { initClans, showClans } from './js/clans.js';
import { initProgress, showProgress } from './js/progress.js';
import { initCareer } from './js/career.js';
import { initLookUi } from './js/lookui.js';   // Spielerfigur, Banner, Vitrine
import { initSeasonReview } from './js/seasonreview.js';
import { initSocial, showCommunity, loadFriends, markRead } from './js/social.js';
import { initInbox, showInbox } from './js/inbox.js';
import { initPlayerPick } from './js/playerpick.js';
import { initAccount, openAuth, openSettings, setNovice, logout } from './js/account.js';
import { startTour } from './js/tutorial.js';
import { initTheme, setTheme } from './js/theme.js';
import { initVersion, mountVersion } from './js/version.js';
import { supportTile } from './js/support.js';
import { initToday, showToday, paintCounts, flashAnchor } from './js/today.js';
import { initRmHint } from './js/rmhint.js';   // Vorschläge vom reMarkable: Symbol im Kopf, Einblendung, Seitenleiste
import { initMarketWhy } from './js/mktwhy.js';   // „Warum bewegt sich der Markt heute?“ (Mein Tag, Leiste im Handel)
import { initExp } from './js/exp.js';
import { initBug } from './js/bug.js';
import { initHuman, announceClient } from './js/human.js';
import { initHelp, showHandbook, hintsForView } from './js/help.js';
import { initCoach } from './js/coach.js';
import { initTextRate } from './js/textrate.js';
import { initInvite, inviteLanding } from './js/invite.js';
import { icon, NAV_ICONS } from './js/icons.js';
import { avatar } from './js/avatar.js';
import { setLogoSource } from './js/logos.js';
import { initDerivs } from './js/derivs.js';
import { initTicker } from './js/newsticker.js';
import { initSplash, showSplash, splashAfterLogout } from './js/splash.js';
import { initUserMenu, toggleUserMenu, closeUserMenu } from './js/usermenu.js';
import { initTaby } from './js/taby.js';
import { initUsage, mountPrivacyLink } from './js/privacy.js';
import { initUnlocks } from './js/unlockui.js';
import { initPortrait, portraitStart, afterPortrait } from './js/portrait.js';
import { initKarte } from './js/karte.js';   // Karte von Wiborien, Firmensitz-Bilder
import { initPersonImg } from './js/personimg.js';   // Porträtfotos erfundener Figuren vom Bildmodell
import { initSceneImg } from './js/sceneimg.js';   // Fotos der Szenen der Bevölkerung vom Bildmodell
import { initMotifImg } from './js/motifimg.js';   // Motivfotos: Pressemitteilungen, Posteingang, Gesetzesvorlage
import { wireMessages } from './js/appmessages.js';
import { initFirm, showFirm, firmLogoSource } from './js/firm.js';
import { areaPath } from './js/firmareas.js';   // Meine Firma: alte Adressen auf die sechs Bereiche umschreiben
import { initImgUpload } from './js/imgupload.js';   // eigene Bilder: Avatar, Firmenlogo
import { initInfomonitor } from './js/infomonitor.js';   // E-Ink-Infomonitor (Xteink X3)
import { initFacts } from './js/steckbrief.js';   // Firmen-Steckbrief: Watchlist, Einblendung an Kürzeln, Porträt
import { showKompakt } from './js/kompakt.js';   // Heute kompakt (Kurzbefehl auf dem Home-Bildschirm)
import { initMotion, paintRing } from './js/fx/motion.js';   // Zahlen blitzen und zählen, Ring an der Börsenuhr
import { paintSky } from './js/fx/sky.js';   // Kopfzeile je Marktphase eingefärbt

const PHASE_SHORT = { closed: 'Börse geschlossen', preopen: 'Vorbörse', opening: 'Eröffnungsauktion', continuous: 'Fortlaufender Handel', closing: 'Schlussauktion' };
const VIEWS = ['heute', 'kompakt', 'markt', 'handeln', 'depot', 'termine', 'parlament', 'battles', 'clans', 'gruender', 'fortschritt', 'community', 'post', 'news', 'hilfe', 'mehr'];
const isMobile = () => matchMedia('(max-width: 760px)').matches;
let tourRunning = false;

// ================================================================ Navigation
// Seitenwechsel: Die neue Ansicht blendet kurz ein (0,18 s, nur Deckkraft – kein Layoutsprung, kein Warten auf den
// Wechsel). View Transitions sind bewusst nicht im Einsatz: Das Abbild der ganzen Seite kostet am Handy und auf
// schwachen Rechnern spürbar Zeit und bremste Animationen danach. Bei „Bewegung reduzieren“ kein Übergang.
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const viewEl = (v) => document.getElementById(v === 'markt' || v === 'handeln' ? 'v-trade' : `v-${v}`);
function fadeInView(view) {
  const el = viewEl(view);
  if (!el) return;
  el.classList.remove('v-in');
  void el.offsetWidth;   // Animation neu starten
  el.classList.add('v-in');
}

function go(view, opt = {}) {
  if (view === 'login') { openAuth(); return; }
  if (!VIEWS.includes(view)) view = 'markt';
  if (view === 'mehr' && !isMobile()) view = 'markt';
  const prevView = S.view;
  S.view = view;
  document.body.dataset.view = view;
  tvSync();
  if (prevView && prevView !== view && !reduceMotion()) fadeInView(view);
  renderVhead(view);
  // Verlauf: jede Ansicht ein Eintrag (#ansicht) – „Zurück“ führt zur vorigen Ansicht statt aus der App
  if (!opt.fromPop) {
    afterHistory(() => {
      try {
        // Meine Firma: Bereich in der Adresse (#gruender/<bereich>[/<unterbereich>])
        const area = view === 'gruender' && opt.area ? areaPath(opt.area) : '';   // alte Schlüssel (#gruender/geld …) als neuer Pfad
        const h = area ? `#gruender/${area}` : `#${view}`;
        if (opt.replace || !history.state?.view) history.replaceState({ view, ...(area ? { area } : {}) }, '', h);
        else if ((history.state.view !== view && prevView !== view) || (area && history.state.area !== area)) history.pushState({ view, ...(area ? { area } : {}) }, '', h);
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
  else if (view === 'kompakt') showKompakt();
  else if (view === 'markt' || view === 'handeln') { tradeHooks.renderMarketList(); tradeHooks.renderStock(); tradeHooks.renderBook(); tradeHooks.drawChart(); tradeHooks.renderStabs(); tradeHooks.updateTicket(); }
  else if (view === 'depot') showDepot();
  else if (view === 'termine') showTermine();
  else if (view === 'parlament') showParliament();
  else if (view === 'battles') showBattles(opt);
  else if (view === 'clans') showClans();
  else if (view === 'gruender') showFirm(opt.area ?? null);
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
  parlament: ['parliament', 'Politik', 'Gesetze bewegen Kurse – stimme mit ab und bring Vorlagen ein'],
  battles: ['swords', 'Battles', 'Duelle und Turniere: Miss dich direkt mit anderen Spielern'],
  clans: ['clan', 'Clans & Fonds', 'Gemeinsam anlegen: Clan gründen, Fonds verwalten'],
  gruender: ['rocket', 'Meine Firma', 'Eigene Firma gründen, führen und an die Börse bringen'],
  fortschritt: ['trophy', 'Aufgaben & Ligen', 'Sammle Erfahrung, steig in der Liga auf, hol dir Erfolge'],
  community: ['users', 'Community', 'Folge Spielern, lade Freunde ein, schreib dich mit ihnen'],
  news: ['news', 'Nachrichten', 'Meldungen, Ereignisse und die Wirtschaftslage in Wiborien'],
  hilfe: ['book', 'Hilfe', 'Handbuch und Begriffe: alles rund ums Spiel verständlich erklärt'],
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
  // Symbole aus dem eigenen Satz (js/icons.js, NAV_ICONS) – dieselben wie in der Leiste am Rechner
  const items = [
    ['termine', 'Termine & Briefing', 'Kalender, Briefing, Tippspiel'], ['parlament', 'Politik', 'Gesetze, Wahlen, Stimmung'],
    ['battles', 'Battles', 'Duelle und Turniere'], ['clans', 'Clans & Fonds', 'Gemeinsam anlegen'],
    ['gruender', 'Meine Firma', 'Gründen, führen, Börsengang'],
    ['fortschritt', 'Aufgaben & Ligen', 'XP, Ligen, Bestenlisten'], ['community', 'Community', 'Freunde, Profile, Aktivität'],
    ['news', 'Nachrichten', 'Meldungen und Wirtschaftslage'], ['hilfe', 'Hilfe', 'Handbuch und Begriffe'],
  ].map(([v, t, sub]) => [v, NAV_ICONS[v], t, sub]);
  const n = (S.inbox.unread ?? 0) + (S.dms?.unread ?? 0);
  const tile = (attrs, a, t, sub, cls = '') => `<button type="button" class="more-item${cls}" ${attrs}><span class="more-icw">${icon(a, { cls: 'more-ic' })}</span><span class="more-t">${t}</span>${sub ? `<small class="more-sub">${sub}</small>` : ''}</button>`;
  $('#v-mehr').innerHTML = `<div class="page"><div class="more-grid">
    ${items.map(([v, a, t, sub]) => tile(`data-act="view" data-view="${v}"`, a, esc(t), esc(sub))).join('')}
    ${loggedIn() ? `${tile('data-act="inbox"', 'inbox', 'Posteingang', n ? `${int(n)} ungelesen` : 'Meldungen und Nachrichten')}
      ${tile('data-act="user"', 'gear', 'Profil &amp; Einstellungen', 'Konto, Benachrichtigungen')}
      ${tile('data-act="helpChat"', 'chat', 'Hilfe-Chat', 'Fragen zum Spiel stellen')}
      ${tile('data-act="tutorial"', 'cap', 'Einführung', 'Kurze Tour durchs Spiel')}
      ${tile('data-act="logout"', 'logout', 'Abmelden', '', ' more-logout')}`
    : tile('data-act="login"', 'key', 'Anmelden / Registrieren', 'Kostenlos mitspielen')}
    ${tile('data-act="bug"', 'bug', 'Fehler melden', 'Direkt an den Entwickler')}
    ${tile('data-act="privacy"', 'lock', 'Datenschutz', 'Was gespeichert wird')}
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
  paintSky(m, now());
  setText($('#phaseLabel'), m.after ? m.label : PHASE_SHORT[m.phase] ?? m.label);
  const idx = m.index;
  $('#hIndex').innerHTML = `${num(idx.value, 0)} ${chg(idx.change)}`;
  const th = m.season?.theme;   // Saisonthema (firmgrowth.js)
  patch($('#seasonLbl'), `Saison ${esc(m.season?.n ?? '')}${th?.now ? `<span class="sl-t"> · ${esc(th.now.title)}</span>` : ''}`);
  const stip = th?.now ? `Saisonthema ${th.now.title}: Rückenwind für ${th.now.sectors.join(' und ')}${th.next ? ` · nächste Saison: ${th.next.title}` : ''}` : '';
  if ($('#seasonStat') && $('#seasonStat').title !== stip) $('#seasonStat').title = stip;
  $('#repSeason').hidden = !m.reportingSeason;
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
    let sub = '', full = '';
    const nextOpen = m.openAt > now() ? m.openAt : null;   // im Turbo-Modus liegt openAt nach Schluss schon zurück
    // Pille in der Kopfzeile ist schmal (rund 210 px bei voller Kopfzeile): „heute“ und das Datum weglassen (die Restzeit
    // steht daneben), im Abend-/Wochenendhandel die Restzeit erst in der letzten Stunde; Langfassung im Tooltip
    const at = (ts) => (ts - now() < 6 * 86_400_000 ? when(ts).replace(/^heute /, '').replace(/^(\S+) \d\d\.\d\d\. /, '$1 ') : when(ts));
    if (m.phase === 'closed' && m.after && m.afterEndsAt > now()) {
      const rest = m.afterEndsAt - now();
      sub = rest < 3_600_000 ? `Market Maker noch ${countdown(rest)}` : `Market Maker bis ${at(m.afterEndsAt)}`;
      full = `Market Maker bis ${when(m.afterEndsAt)}, noch ${countdown(rest)}`;
    } else if (m.phase === 'closed') {
      sub = nextOpen ? `öffnet ${at(nextOpen)} · in ${countdown(nextOpen - now())}` : `Vorbörse ${at(m.nextPreOpen)} · in ${countdown(m.nextPreOpen - now())}`;
      full = nextOpen ? `öffnet ${when(nextOpen)}, in ${countdown(nextOpen - now())}` : `Vorbörse ${when(m.nextPreOpen)}, in ${countdown(m.nextPreOpen - now())}`;
    }
    else if (m.phase === 'preopen') sub = `Eröffnungsauktion in ${countdown(left)}`;
    else if (m.phase === 'opening') sub = `endet in ca. ${countdown(left)} (zufällig)`;
    else if (m.phase === 'continuous') sub = `Schlussauktion in ${countdown(left)}`;
    else if (m.phase === 'closing') sub = `endet in ca. ${countdown(left)} (zufällig)`;
    if (conn.state !== 'open') { sub = 'keine Verbindung – Kurse nicht aktuell'; full = ''; }
    $('#phase').classList.toggle('stale', conn.state !== 'open');
    paintRing(conn.state === 'open' ? m : null, now());
    setText($('#phaseSub'), sub);
    $('#phase').setAttribute('aria-label', `${m.after ? m.label : PHASE_SHORT[m.phase]}, ${full || sub}`);
    if ($('#phase').title !== (full || sub)) $('#phase').title = full || sub;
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
  // Am Handy zeigt der Knopf nur das Bild (Stylesheet), damit ein langer Name den Kopf nicht umbricht
  patch($('#userBtn'), p ? `<span class="ub-n">${esc(p.name)}</span><span class="ub-a">${avatar(p.name, { size: 32 })}</span>` : 'Anmelden');
  $('#userBtn').classList.toggle('has-av', !!p);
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
  // ohne Anmeldung lange untätig: Verbindung ruht, die nächste Eingabe verbindet neu (net.js)
  if (conn.state === 'idle') { bar.hidden = true; el.hidden = false; el.textContent = 'Kurse pausiert – tippen oder klicken zum Fortsetzen'; return; }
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
    // Rundgang erklärt den Bildschirm, der Einstieg in „Mein Tag“ die ersten Handgriffe – ohne doppelte Erklärung
    const onb = (S.todo?.items ?? []).some((x) => x.area === 'onboarding');
    if (done) celebrate({ art: 'cap', kicker: 'Rundgang abgeschlossen', title: 'Bereit für die Börse!', text: onb ? 'Weiter geht es mit deinem Einstieg in „Mein Tag“: kleine Aufgaben, die du zu jeder Uhrzeit erledigen kannst. Begriffe mit gepunkteter Linie erklären sich per Klick.' : 'Viel Erfolg! Begriffe mit gepunkteter Linie erklären sich per Klick.', burst: 'confetti', action: onb ? { label: 'Zu meinem Einstieg', run: () => go('heute') } : { label: 'Ersten Kauf planen', run: () => go('handeln') } });
    else toast('Einführung übersprungen. Du findest sie jederzeit in den Einstellungen.', 'info');
  });
}

// ================================================================ Klicks
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'view') {
    closeAllModals();
    go(a.dataset.view, { ...(a.dataset.tab ? { tab: a.dataset.tab } : {}), ...(a.dataset.area ? { area: a.dataset.area } : {}) });
    if (a.dataset.anchor) setTimeout(() => flashAnchor(a.dataset.anchor), 120);   // Karte auf der Seite (z. B. Aufgaben → Tippspiel)
  }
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
  initMotion();
  // Börsenneulinge: Name (Monogramm), Branche und Pool-Marke aus Ticker bzw. laufendem Börsengang
  // Quelle für Logos von Börsenneulingen: Ticker, laufende Zeichnung oder angekündigte Abspaltung (Tochter noch nicht gelistet)
  const spinSrc = (sym) => { const x = S.company?.corporate?.spinoff; return x?.child === sym ? { name: x.childName, sector: x.sector, mark: x.mark } : null; };
  setLogoSource((sym) => S.tickerMap.get(sym) ?? S.ipo?.pending?.find((x) => x.symbol === sym) ?? spinSrc(sym) ?? firmLogoSource(sym));
  initVersion();
  mountVersion(document.getElementById('verNav'));
  mountPrivacyLink(document.getElementById('verNav')); initUsage();   // Datenschutz-Link, Nutzungsstatistik (privacy.js)
  initAccount({ authed: (isNew) => authWithToken(isNew), loggedOut });
  initSplash({ authed: (isNew) => authWithToken(isNew) });
  initUserMenu();
  initNotifyPrefs();
  initTrade(go);
  initTradeViews();
  initDepot();
  initCoach();
  initTextRate();   // Daumen an Texten ohne Sprachmodell (Text-Werkstatt)
  initDerivs();
  initInfo();
  initTicker();
  initPolitics();
  initBattles(go);
  initClans(go);
  initFirm();
  initImgUpload();
  initInfomonitor();   // E-Ink-Infomonitor: Einstellungen › Infomonitor, Link /?infomonitor=CODE
  initProgress();
  initCareer();
  initLookUi();
  initSeasonReview();
  initSocial(go);
  initInbox();
  initPlayerPick();   // Spielerauswahl für alle Namensfelder (Vorschläge und Suche)
  // Symbole der Hauptnavigation aus dem eigenen Satz (js/icons.js): Leiste am Rechner und untere Leiste am Handy
  for (const b of $$('#mainnav [data-view]')) if (NAV_ICONS[b.dataset.view] && !b.querySelector('.nav-ic')) b.insertAdjacentHTML('afterbegin', icon(NAV_ICONS[b.dataset.view], { cls: 'nav-ic' }));
  for (const b of $$('#bnav [data-view]')) { const ic = NAV_ICONS[b.dataset.view]; const old = b.querySelector('svg.ico'); if (ic && old) old.outerHTML = icon(ic, { cls: 'nav-ic' }); }
  initToday(go);
  initRmHint();
  initMarketWhy();
  initExp(go);   // Rückkehr-Zusammenfassung, Leserbriefe, Saisonziele
  initBug();
  initHuman();
  initHelp(go);
  initInvite();
  initTaby();
  initUnlocks(go);   // Stufen: Funktionen schrittweise freischalten (unlockui.js)
  initKarte();       // Karte von Wiborien (karte.js): Ebenen, Regionen, Dialog
  initPersonImg();   // Porträtfotos (personimg.js): Karte laden, Rundruf personImg
  initSceneImg();   // Szenenfotos (sceneimg.js): Karte laden, Rundruf sceneImg
  initMotifImg();   // Motivfotos (motifimg.js): Karte laden, Rundruf motifImg
  initPortrait();    // Firmenporträt (portrait.js): Knöpfe data-prt, Adresse #firma/SYM
  initFacts();       // Firmen-Steckbrief (steckbrief.js)
  sub('tutorial', () => runTour());
  sub('profile', () => { renderUser(); if (S.view === 'mehr') renderMore(); });
  sub('inbox dms', () => { if (S.view === 'mehr') renderMore(); });
  sub('account', () => { tradeHooks.updateTicket(); tradeHooks.renderMarketList(); });
  try { S.info = await api('/api/info', { auth: false }); } catch (e) { toast(e.message, 'err'); }
  wireMessages({ go, renderHeader, renderUser, renderConn, tickClock, authWithToken, loggedOut });
  initNavFit();
  // Kopfhöhe als CSS-Variable: Sprungziele (Reiter, Termine) landen nicht unter dem klebenden Kopf
  const hdr = $('header.top');
  const nav = $('#mainnav');
  // Beim Laden hält style.css (html:not(.is-loaded)) den Platz für Kopf, Laufband und Aktienkopf frei, damit die Seite nicht springt
  setTimeout(() => document.documentElement.classList.add('is-loaded'), getToken() ? 6000 : 0);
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
  const startArea = /^gruender\/([a-z]{2,16}(?:\/[a-z]{2,16})?)$/.exec(startView)?.[1] ?? null;   // Meine Firma: Bereich (auch alte Schlüssel)
  go(startArea ? 'gruender' : VIEWS.includes(startView) ? startView : 'markt', { replace: true, ...(startArea ? { area: startArea } : {}) });
  if (getToken()) portraitStart(`#${startView}`);   // Adresse #firma/SYM öffnet das Firmenporträt (portrait.js); ohne Konto erst die Startseite
  window.addEventListener('popstate', (e) => {
    const v = e.state?.view;
    if (!v || !VIEWS.includes(v)) return;
    closeAllModals();
    go(v, { fromPop: true, ...(v === 'gruender' ? { area: e.state?.area ?? '' } : {}) });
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
  // Ohne Konto kein Zuschauen: gleich die Startseite (auch bei geteilten Links /firma/SYM)
  else if (!getToken()) { store.set('visited', true); showSplash(); }
}

main();
