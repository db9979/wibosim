// Server-Nachrichten des Spiel-Clients: Begrüßung (hello), Marktdaten und Orderbuch (Delta-Takt über netsync.js),
// Phase, Depot, Rangliste, Nachrichten, Ereignisse, Erfolge, Battles, Saison, Durchsagen und Fehler.
// Neue Nachrichtentypen vom Server: hier in wireMessages() mit on('typ', …) eintragen.
import { celebrate, burstFrom, SOBER_ACH } from './celebrate.js';
import { levelUpCard } from './unlockui.js';
import { cheerAchievement, cheerLevel, cheerBattle } from './fx/cheer.js';   // kurze Feier mit erzeugtem Abzeichen
import { UNL_BY_ID } from './unlocks.js';
import { S, changed, loggedIn } from './state.js';
import { on, request, setToken } from './net.js';
import { initNetSync } from './netsync.js';
import { toast, openModal, closeAllModals, browserNotify } from './ui.js';
import { esc, $, num, eur, pct, syncClock, store, setRivals } from './util.js';
import { applyImgs } from './imgupload.js';
import { setAvatarFrames, setAvatarLooks, setAvatarLook } from './avatar.js';
import { subscribe, loadCompany, loadChart, tradeHooks, consumeFill } from './trade.js';
import { queueFill, fillHeadline } from './fills.js';
import { showDelisted } from './delisted.js';
import { playConfirm } from './sound.js';
import { chOk } from './notifyprefs.js';
import { mergeParliament, mergeGovernment } from './politics.js';
import { loadBattles, onSpectate } from './battles.js';
import { loadClan } from './clans.js';
import { loadTournaments } from './tournaments.js';
import { announceSeasonEnd } from './seasonreview.js';
import { onComment, onCommentDeleted, onInboxItem } from './social.js';
import { firstTime } from './help.js';
import { afterPortrait } from './portrait.js';
import { onTermExample, onCerts } from './playerai.js';

const delistShown = new Set();   // Hinweis „von der Börse genommen“ je Wert nur einmal je Sitzung
let firstFillShown = false;   // erste Ausführung (eigene Karte) in dieser Sitzung gezeigt – dann ohne zweite Feier „Erster Trade“
function applyMarketWith(market, renderHeader) {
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


/**
 * Handler für alle Server-Nachrichten anmelden (einmal beim Start, Reihenfolge wie bisher in app.js).
 * h: Funktionen der Oberfläche aus app.js (Navigation, Kopfzeile, Anmeldung).
 */
export function wireMessages(h) {
  const { go, renderHeader, renderUser, renderConn, tickClock, authWithToken, loggedOut } = h;
  const applyMarket = (market) => applyMarketWith(market, renderHeader);
  const refreshMe = () => refreshMeWith(renderUser);
  on('_conn', () => { renderConn(); tickClock(); });
  on('_open', async () => {
    await authWithToken();
    subscribe();
    loadCompany();
    loadChart();
    if (S.spectate) request('spectate', { battleId: S.spectate.id }).then((r) => onSpectate(r)).catch(() => { S.spectate = null; });
  });
  on('imgs', (m) => applyImgs(m.imgs));   // eigene Bilder freigegeben, ersetzt oder entfernt
  // Avatar-Rahmen aus der Karriere (career.js): gewählt, geändert oder neu freigeschaltet
  on('frames', (m) => { setAvatarFrames(m.frames); changed('profile', 'friends', 'leaderboard', 'career', 'careerBoard'); });
  // Spielerfiguren (look.js): eine Figur gewählt, geändert oder zurück zu Initialen/Profilbild
  on('look', (m) => { setAvatarLook(m.name, m.code); changed('profile', 'friends', 'leaderboard', 'career', 'careerBoard'); });
  on('hello', (m) => {
    if (m.version) S.version = m.version;
    setRivals(m.rivals);
    applyImgs(m.imgs, { redraw: false });
    setAvatarFrames(m.frames);
    setAvatarLooks(m.looks);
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
      if (loggedIn()) setTimeout(() => firstTime('evening', 'Abendhandel', 'Nach Börsenschluss handelst du sofort mit einem Market Maker – mit breiterem Spread und begrenzter Größe. Diese Kurse sind außerbörslich; der offizielle Schlusskurs bleibt sichtbar, Stops und Kursalarme greifen erst zur Eröffnung.', { term: 'Abendhandel' }), 5000);
    }
    else if (prev && prev !== m.phase.phase && ['opening', 'continuous', 'closed'].includes(m.phase.phase)) toast(`${m.phase.label}`, 'info', { title: 'Börsenuhr', ms: 3500 });
  });
  on('book', (m) => tradeHooks.onBook(m));
  on('portfolio', (m) => {
    S.portfolio = m.portfolio; S.battlePortfolio = m.battlePortfolio; S.battle = m.battle; S.fundPortfolio = m.fundPortfolio ?? null;
    // Fonds weg: nur zurücksetzen, wenn das Ticket gerade nicht offen ist – sonst warnt es (kein stiller Wechsel ins Hauptdepot)
    if (S.account === 'fund' && !S.fundPortfolio && S.view !== 'handeln') S.account = 'main';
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
  // Erste Ausführung eines neuen Spielers: einzeln und ruhig, mit dem Hinweis, wo die Position jetzt steht (ohne Konfetti
  // und ohne XP daneben). Sammelmeldung (bundle.js): Ausführungen der Eröffnungsauktion kommen gebündelt als ein Hinweis.
  on('fill', (m) => {
    if (m.first) {
      firstFillShown = true;
      consumeFill(m);
      celebrate({ art: 'check', kicker: 'Deine erste Order', title: fillHeadline(m), tone: 'calm',
        text: 'So liest du die Position: Im Depot stehen jetzt Stückzahl, Einstand (dein Kaufkurs), aktueller Kurs und Gewinn oder Verlust. Von dort kannst du sie mit einem Stopp absichern oder wieder verkaufen.',
        action: { label: 'Zum Depot', run: () => go('depot') } });
      return;
    }
    if (consumeFill(m)) return;
    if (m.bundled) return;
    queueFill(m); playConfirm();
  });
  // Dauerhafter Kursimpuls eines eigenen großen Auftrags (exchange.js #permImpact): einmal je Wert und Takt
  on('impact', (m) => {
    if (Math.abs(m.permPct ?? 0) < 0.05) return;
    toast(`Dein Auftrag hat den Kurs von ${esc(m.symbol)} dauerhaft um ${pct(m.permPct)} verschoben. Der übrige Kursimpuls klingt in Minuten ab; der dauerhafte Teil hält länger und läuft über Wochen zum inneren Wert zurück. Zurückhandeln hebt ihn wieder auf.`, 'info', { title: 'Kursimpuls', logo: m.symbol, ms: 8000 });
  });
  let coinAt = 0;
  on('dividend', (m) => {
    const t = toast(`${m.symbol}: ${eur(m.amount)} gutgeschrieben${m.tax > 0.005 ? ` · Steuer ${eur(m.tax)} einbehalten` : m.tax < -0.005 ? ` · Steuererstattung ${eur(-m.tax)}` : ''}`, 'ok', { title: 'Dividende', logo: m.symbol, badge: 'dividend' });
    if (Date.now() - coinAt > 4000) { coinAt = Date.now(); burstFrom(t, 'coins', { n: 14 }); }
  });
  on('condTriggered', (m) => !m.bundled && toast(m.text, m.gap ? 'warn' : 'info', { title: m.gap ? 'Stop zur Eröffnung' : 'Bedingte Order', badge: 'order', ms: m.gap ? 9000 : undefined }));
  on('marginWarning', (m) => { toast(`Margin-Auslastung ${num(m.usage * 100, 0)} %. Short-Positionen reduzieren, sonst droht ein Margin Call.`, 'warn', { title: 'Margin-Warnung', ms: 9000, badge: 'margin' }); browserNotify('Margin-Warnung', `Auslastung ${num(m.usage * 100, 0)} %`); });
  on('marginCall', (m) => { toast(m.text, 'err', { title: 'Margin Call', ms: 12000, badge: 'margin' }); browserNotify('Margin Call', m.text); });
  on('regulator', (m) => toast(m.text, 'err', { title: 'Börsenaufsicht (WiBaFin)', ms: 10000, badge: 'regulator' }));
  on('achievement', (m) => {
    const a = m.achievement;
    if (!chOk(m)) { refreshMe(); return; }   // Hinweis abbestellt (Benachrichtigungen)
    if (a.id === 'first_trade' && firstFillShown) { refreshMe(); return; }   // die erste Ausführung hat schon ihre eigene Karte
    const sober = SOBER_ACH.has(a.id);
    cheerAchievement(a, { sober, text: a.id === 'first_trade' ? 'Dein erster Trade ist ausgeführt – willkommen an der Börse von Wiborien!' : a.desc, action: { label: 'Alle Erfolge', run: () => go('fortschritt', { tab: 'achievements' }) } });
    refreshMe();
  });
  on('levelUp', (m) => {
    if (chOk(m)) {
      const c = levelUpCard(m, go);
      const fs = (m.unlocked ?? []).map((id) => UNL_BY_ID[id]?.short ?? UNL_BY_ID[id]?.title).filter(Boolean);
      cheerLevel(m.level, { final: m.final, text: fs.length ? `Neu frei: ${fs.join(', ')}` : c.text, action: c.action });
    }
    refreshMe();
  });
  on('quest', async (m) => {
    if (chOk(m)) burstFrom(toast(`${m.quest.text} (+${m.quest.xp} XP)`, 'gold', { title: 'Aufgabe erledigt', art: 'check' }), 'sparks', { n: 26 });
    try { S.quests = (await request('quests')).quests; changed('quests'); } catch { /* egal */ }
  });
  on('battleInvite', (m) => { if (chOk(m)) toast(`${m.invite.fromName} fordert dich heraus (${m.invite.modeName}).`, 'gold', { title: 'Battle-Einladung', ms: 9000 }); if (chOk(m, 'push')) browserNotify('Battle-Einladung', `${m.invite.fromName} fordert dich heraus`); loadBattles(); });
  on('battleDeclined', (m) => { if (chOk(m)) toast(`${m.by} hat deine Einladung abgelehnt.`, 'info', { title: 'Battle' }); loadBattles(); });
  // update: Battle-Uhr pausiert/läuft weiter, Nachrücker – kein neuer Start; intro: ein Satz, worauf es im Modus ankommt
  on('battle', (m) => { S.battle = m.battle; if (!m.update && chOk(m)) toast(`${m.battle.aName} vs. ${m.battle.bName} (${m.battle.modeName}) läuft!${m.intro ? ` ${m.intro}` : ''}`, 'gold', { title: 'Battle gestartet', ms: m.intro ? 12_000 : undefined }); loadBattles(); changed('battles'); });
  on('battleEnd', (m) => {
    const b = m.battle;
    S.battle = null;
    // Ticket offen: Konto bleibt stehen, das Ticket meldet „Battle-Depot nicht mehr verfügbar“ statt still ins Hauptdepot zu wechseln
    if (S.account === 'battle' && S.view !== 'handeln') S.account = 'main';
    const me = S.profile?.name;
    const res = b.status !== 'done' ? `annulliert${b.reason ? `: ${b.reason}` : ''}` : b.winner ? (b.winner === me ? 'Du hast gewonnen!' : `${b.winner} gewinnt.`) : 'Unentschieden.';
    const score = b.wkKind === 'tip' ? `Ø Abweichung ${b.aName} ${num(-(b.aReturn ?? 0))} % vs. ${b.bName} ${num(-(b.bReturn ?? 0))} %` : `${b.aName} ${pct(b.aReturn ?? 0)} vs. ${b.bName} ${pct(b.bReturn ?? 0)}`;
    const mine = b.aName === me || b.bName === me;
    if (!chOk(m)) { /* Hinweis abbestellt */ } else if (b.status !== 'done' || !mine) toast(`${score} – ${res}`, 'info', { title: 'Battle beendet', ms: 9000 });
    else if (b.winner === me) cheerBattle(score, { id: b.id, action: { label: 'Neues Battle', run: () => go('battles') } });
    else if (b.winner) celebrate({ art: 'cloud', kicker: 'Battle verloren', title: 'Knapp daneben', text: `${score}. Nächstes Mal klappt es – Revanche?`, tone: 'calm', action: { label: 'Revanche planen', run: () => go('battles') } });
    else celebrate({ art: 'swords', kicker: 'Battle beendet', title: 'Unentschieden', text: score, tone: 'calm' });
    loadBattles(); changed('battles', 'account');
  });
  on('spectate', onSpectate);
  on('fund', (m) => { if (chOk(m)) toast(m.text, 'info', { title: 'Clan-Fonds' }); if (S.view === 'clans') loadClan(); });
  on('tournament', () => { if (S.view === 'battles') loadTournaments(); });
  // Spieler: KI-Texte (playerai.js): formuliertes Glossar-Beispiel, Urkunde, Spielbericht eines beendeten Battles
  on('termExample', onTermExample);
  on('certs', onCerts);
  on('battleText', () => loadBattles());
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

async function refreshMeWith(renderUser) {
  if (!loggedIn()) return;
  try { S.profile = (await request('me')).profile; changed('profile'); renderUser(); } catch { /* egal */ }
}
