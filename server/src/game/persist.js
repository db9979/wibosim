// Spielstand laden und speichern: alle Module aus der Datenbank aufbauen (load, auch nach Neuaufsetzen oder
// Wiederherstellen), den Meta-Stand für die Datenbank zusammenstellen (metaSnapshot) und die Änderungen eines Takts
// in EINER Transaktion schreiben (flush). Neue Module mit eigenem Zustand: in load anlegen und in metaSnapshot eintragen.
import { Press } from '../press.js';
import { FirmPress } from '../firmpress.js';
import { WatchAlerts } from '../watchalerts.js';
import { NpcCall } from '../npccall.js';
import { NpcDeals } from '../npcdeals.js';
import { NpcShort } from '../npcshort.js';
import { NpcDistress } from '../npcdistress.js';
import { MktAi } from '../mktai.js';
import { Experience } from '../experience.js';
import { bumpOrderId, roundTick } from '../orderbook.js';
import { COMPANIES, SECTORS, SECTOR_OF, createMacro, MOOD_MAX } from '../world.js';
import { INSTRUMENTS, Assets, initAsset } from '../assets.js';
import { Credit } from '../credit.js';
import { updateAnalysts } from '../fundamentals.js';
import { upgradeRevenue } from '../margins.js';
import { Corporate } from '../corporate.js';
import { NewsBudget } from '../newsbudget.js';
import { WiboNews, migrateGame as migrateWiboNews } from '../wibonews.js';
import { Government } from '../government.js';
import { SCENARIOS } from '../scenarios.js';
import { Ipo } from '../ipo.js';
import { MarkPool } from '../markpool.js';
import { Agm } from '../agm.js';
import { SeasonReview, repairSeasonIndexStart } from '../seasonreview.js';
import { Career } from '../career.js';
import { PlayerAi } from '../playerai.js';
import { Stage } from '../stage.js';
import { Coach } from '../coach.js';
import { Onboarding } from '../onboarding.js';
import { OffText } from '../offtext/index.js';
import { Werkstatt } from '../offtext/werkstatt.js';
import { settings } from '../settings.js';
import { Unlocks } from '../unlocks.js';
import { TradeJournal } from '../tradejournal.js';
import { Portrait } from '../portrait.js';
import { Predict } from '../predict.js';
import { AfterHours, repairWeekRecaps } from '../afterhours.js';
import { ChartDrawings } from '../chartdrawings.js';
import { Analyses } from '../analyses.js';
import { Causes } from '../causes.js';
import { MarketWhy } from '../marketwhy.js';
import { Population } from '../population.js';
import { Energy } from '../energy.js';
import { Exchange } from '../exchange.js';
import { Economy } from '../economy.js';
import { Politics } from '../politics.js';
import { Regulator } from '../regulator.js';
import { Battles } from '../battles.js';
import { Progress } from '../progress.js';
import { Social } from '../social.js';
import { Messages } from '../messages.js';
import { Invites } from '../invites.js';
import { Clubs } from '../clubs.js';
import { Tournaments } from '../tournaments.js';
import { SpecialEvents } from '../specialevents.js';
import { Rivals } from '../rivals.js';
import { Sessions } from '../auth.js';
import { AchievementHooks } from '../achievements.js';
import { Todos } from '../todo.js';
import { Bundler } from '../bundle.js';
import { Derivs } from '../derivatives.js';
import { Indices } from '../indices.js';
import { ETFS, Etfs } from '../etf.js';
import { Tax, repairTaxPots } from '../tax.js';
import { Interest } from '../interest.js';
import { Holdings } from '../holdings.js';
import { Delist } from '../delist.js';
import { Spinoff } from '../spinoff.js';
import { Merger } from '../merger.js';
import { NpcProducts } from '../npcproducts.js';
import { ScIndex } from '../scindex.js';   // Einkaufsindizes der Lieferkette (docs/LIEFERKETTE.md 2.3)
import { NpcGuide } from '../npcguide.js';
import { NpcRss } from '../npcrss.js';
import { Splits } from '../splits.js';
import { Chronicle } from '../chronicle.js';
import { NpcStrat } from '../npcstrat.js';
import { NpcActivists } from '../npcactivist.js';
import { PlayerActivism } from '../playeractivist.js';
import { NpcReview } from '../npcreview.js';
import { Story } from '../story.js';
import { Firms } from '../firm.js';
import { MktBonds } from '../mktbonds.js';
import { DiagLog } from '../diaglog.js';
import { MarketHealth } from '../markthealth.js';
import { repairKiTexts } from '../kirepair.js';
import { fillFault } from '../faults.js';
import { uid } from '../util.js';
import { seasonMs } from './consts.js';
import { migratePlayer } from './players.js';
import { migrateTime } from './timemigrate.js';
import { migratePlaces } from '../placemigrate.js';
import { candleCap } from '../candlecap.js';
import { migrateCpi } from '../kaufkraft.js';

/** Spielstand aus der Datenbank laden und alle Module neu erzeugen (Konstruktor und Game.reload) */
export function load(g) {
  const store = g.store;
  const data = store.load();
  const meta = data.meta;
  const core = meta.core ?? {};
  // Turbo-Kalender: Anker und Tageslänge aus dem Spielstand (ältere Stände: nur turboEpoch, im Turbo gespeichert)
  g.clock.restore(core.clock ?? (core.turboEpoch ? { turboEpoch: core.turboEpoch, turbo: g.clock.turbo ? undefined : false } : null));
  g.day = core.day ?? 1;
  // Offline-Texte (offtext/): Gedächtnis gegen Wiederholungen und Zähler je Zweck; vor allen Modulen, die Texte bauen
  g.offtext = new OffText(meta.offtext);
  // Text-Werkstatt (offtext/werkstatt.js): eigene und gelernte Bausteine, Bewertungen, Schattenmodus, Auswertung
  g.offwerk = new Werkstatt(meta.offwerk, { cfg: () => settings.news, day: () => g.day }).attach(g);
  g.season = core.season ?? { n: 1, startedAt: Date.now(), endsAt: Date.now() + seasonMs(g.cfg) };
  g.events = core.events ?? [];
  g.news = core.news ?? [];
  g.cases = core.cases ?? [];
  g.market = core.market ?? { phase: 'closed', date: null, openUncrossAt: 0, closeUncrossAt: 0, lastCloseAt: 0 };
  g.macro = meta.macro ?? createMacro();
  migrateCpi(g.macro, g.day);   // Preisindex (kaufkraft.js): ältere Welten beginnen beim Laden mit 1
  g.season.cpiStart ??= g.macro.cpi;   // Preisindex zum Saisonstart (ältere Stände: Stand der Migration)
  // Marktstimmung höchstens ±MOOD_MAX (world.js nudgeMood) – ältere Stände klebten an der harten Grenze ±1 („−100“)
  if (Number.isFinite(g.macro.sentiment)) g.macro.sentiment = Math.max(-MOOD_MAX, Math.min(MOOD_MAX, g.macro.sentiment));
  // ältere Spielstände: neue Branchen (ab 0.25) bekommen eine neutrale Stimmung
  for (const k of Object.keys(SECTORS)) { g.macro.sectorMood[k] ??= 0; if (g.macro.moodAvg) g.macro.moodAvg[k] ??= 0; }
  g.tickCount = 0;
  /** @type {Map<string, Map<string, {ts: number, order: any}>>} clientId → Antwort je Spieler (nur im Speicher) */
  g.orderClientIds = new Map();

  // Dirty-Tracking für die Persistenz
  g.dirtyPlayers = new Set();
  g.dirtyAccounts = new Set();
  g.deletedPlayers = new Set();
  g.deletedAccounts = new Set();
  g.pendingFills = [];
  g.changedOwners = new Set();   // für das Gateway: wessen Depot hat sich geändert
  g.metaDirty = false;
  g.lastMetaAt = 0;

  g.players = new Map(data.players.map((p) => [p.id, p]));
  g.battleAccounts = new Map(data.accounts.map((a) => [a.id, a]));
  g.persistedAccounts = new Set(g.battleAccounts.keys());   // schon gespeicherte Konten (neue erzwingen den Meta-Stand)
  g.persistedPlayers = new Set(data.players.map((p) => p.id));   // ebenso neue Spieler (selten)

  g.stocks = new Map();
  // Börsengänge früherer Saisons/Tage (ipo.js) kommen nach den festen Werten
  for (const c of [...COMPANIES.map((x) => ({ kind: 'stock', ...x })), ...INSTRUMENTS, ...ETFS, ...(meta.ipo?.listed ?? []).map((x) => ({ kind: 'stock', ...x })), ...MktBonds.defs(meta.mktBonds)]) {
    if (g.stocks.has(c.symbol)) continue;
    if (c.kind === 'stock') SECTOR_OF[c.symbol] = c.sector;
    g.stocks.set(c.symbol, g.makeStock(c, meta.stocks?.[c.symbol]));
  }
  // Kerzen aus der eigenen Tabelle gelten als gespeichert (das erste Speichern schreibt nur Neues); alte Spielstände
  // (Kerzen noch im Meta-Eintrag „stocks“) schreibt das erste Speichern einmal komplett in die Tabelle um
  for (const s of g.stocks.values()) if (data.candles?.[s.symbol] && s.candles === data.candles[s.symbol]) store.adoptCandles?.(s.symbol, s.candles);

  g.ex = new Exchange(g);
  g.ex.nextCondId = meta.ex?.nextCondId ?? 1;
  g.ex.marketHaltLevel = meta.ex?.marketHaltLevel ?? 0;
  g.assets = new Assets(g);
  if (meta.assets?.foreignRate) g.assets.foreignRate = meta.assets.foreignRate;
  g.econ = new Economy(g);
  // Energielage aus echten Strom- und Gasdaten (energy.js); vor dem Bewerten anlegen – der innere Wert enthält ihre Wirkung
  g.energy = new Energy(g, meta.energy);
  g.newsBudget = new NewsBudget();   // Bündelung und Sättigung echter Meldungen (nur im Speicher, 6–12 h Gedächtnis)
  // Grundton je Kanal (14 Tage Gedächtnis) übersteht Neustarts – sonst wirkte nach jedem Update der Dauerton wieder voll
  for (const [k, t] of Object.entries(meta.econ?.newsTone ?? {})) if (Number.isFinite(t?.net) && Number.isFinite(t?.ts)) g.newsBudget.tone[k] = { net: t.net, ts: t.ts };
  Object.assign(g.econ, { cbExpect: meta.econ?.cbExpect ?? null, cbAt: meta.econ?.cbAt ?? 0, lastDecision: meta.econ?.lastDecision ?? null, cascades: meta.econ?.cascades ?? [] });
  g.corp = new Corporate(g, meta.corp);
  g.credit = new Credit(g, meta.credit);
  g.mktBonds = new MktBonds(g, meta.mktBonds);
  g.gov = new Government(g, meta.gov);
  g.pol = new Politics(g, meta.pol);
  g.reg = new Regulator();
  g.bat = new Battles(g, meta.bat);
  g.prog = new Progress(g, meta.prog);
  g.social = new Social(g);
  g.msgs = new Messages(g);
  g.invites = new Invites(g);
  g.clubs = new Clubs(g, meta.clubs);
  g.tour = new Tournaments(g, meta.tour);
  g.evt = new SpecialEvents(g, meta.evt);   // Sonderturniere am Wochenende, Saisonfinale-Woche (specialevents.js)
  g.rivals = new Rivals(g, meta.rivals);
  g.ipo = new Ipo(g, meta.ipo);
  // Abspaltungen und Fusionen (vor dem Logo-Pool: angekündigte Töchter halten ihre Marke über einen Neustart)
  g.spinoff = new Spinoff(g, meta.spinoff);
  g.merger = new Merger(g, meta.merger);
  g.npcProd = new NpcProducts(g, meta.npcProd);   // Produkte & Forschung der Computerfirmen (npcproducts.js)
  g.npcRss = new NpcRss(g, meta.npcRss);           // Firmenmeldungen aus echten Nachrichten (npcrss.js)
  // Logo-Pool für Börsenneulinge (alte Spielstände: gelistete Neulinge bekommen beim Laden einmalig eine Marke)
  g.scIndex = new ScIndex(g, meta.scIndex);         // Einkaufsindizes der Lieferkette (scindex.js), vor den Spielerfirmen
  g.firm = new Firms(g, meta.firm);                 // Spielerfirmen (firm.js): vor dem Logo-Pool (reservierte Kürzel)
  g.marks = new MarkPool(g, meta.marks);
  g.marks.migrate();
  g.delist = new Delist(g, meta.delist);
  g.chronicle = new Chronicle(g, meta.chronicle);   // Firmenchronik (chronicle.js)
  g.npcStrat = new NpcStrat(g, meta.npcStrat);      // Strategie, Vorstand und Lebenszyklus der NPC-Firmen (npcstrat.js)
  g.npcGuide = new NpcGuide(g, meta.npcGuide);      // Branchenwettbewerb, Jahresprognose, Investorentag (npcguide.js)
  g.npcCred = (s) => { const c = !s?.firm && s?.fund ? g.npcGuide?.credOf?.(s) : null; return Number.isFinite(c?.score) ? c.score / 100 : null; };   // Glaubwürdigkeit für die Analystenreaktion (analystreact.js)
  g.splits = new Splits(g, meta.splits);            // Aktiensplit / Zusammenlegung (splits.js)
  g.pendingBarScales = [];                             // Tagesbalken, die mit dem nächsten Speichern bereinigt werden (Split)
  g.agm = new Agm(g, meta.agm);
  g.review = new SeasonReview(g, meta.review);
  g.stage = new Stage(g);   // Erzähltexte: Rückblick, Politik-Texte, Rivalen-Interviews (stage.js)
  g.coach = new Coach(g);                           // Börsencoach und Hilfe-Chat (coach.js)
  g.onb = new Onboarding(g);                        // geführter Einstieg für neue Spieler (onboarding.js)
  g.unl = new Unlocks(g);                           // Funktionen schrittweise freischalten (unlocks.js)
  g.tradeJournal = new TradeJournal(g);             // Auswertung der eigenen Trades (tradejournal.js)
  g.predict = new Predict(g, meta.predict);
  g.after = new AfterHours(g, meta.after);
  g.draw = new ChartDrawings(g);                    // Zeichnungen und Linienalarme im Kurschart (chartdrawings.js, eigene Tabelle)
  g.analyses = new Analyses(g, meta.analyses);
  g.causes = new Causes(g, meta.causes);
  g.wibo = new WiboNews(g, meta.wibo);   // Wiborien-Fassung echter Meldungen; Originale nur im Server (wibonews.js)
  g.diag = new DiagLog(g);   // Diagnose-Mitschrift (diaglog.js): eigene Meta-Einträge diag, diagNews, diagHist
  g.health = new MarketHealth(g);   // Marktgesundheit je Handelstag (markthealth.js): eigener Meta-Eintrag mktHealth, nur messen
  g.mwhy = new MarketWhy(g);   // Marktanalyse „Warum bewegt sich der Markt?“ (marketwhy.js): eigener Meta-Eintrag marketWhy
  g.pop = new Population(g, meta.pop);
  g.press = new Press(g, meta.press);   // Firmenmeldungen und Börsenzeitung (press.js)
  g.firmPress = new FirmPress(g, meta.firmPress);   // Ad-hoc- und Pressemitteilungen der Computerfirmen (firmpress.js)
  g.watchAlerts = new WatchAlerts(g, meta.watchAlerts);   // Watchlist-Alarme zu Firmenereignissen (watchalerts.js)
  g.npcAct = new NpcActivists(g, meta.npcAct);      // aktivistische Großaktionäre der NPC-Firmen (npcactivist.js)
  g.pAct = new PlayerActivism(g, meta.pAct);        // Aktionärskampagnen von Spielern und Clans (playeractivist.js)
  g.npcCall = new NpcCall(g, meta.npcCall);         // Telefonkonferenz zu den Quartalszahlen mit Spielerfragen (npccall.js)
  g.npcDeals = new NpcDeals(g, meta.npcDeals);      // Directors' Dealings der NPC-Firmen (npcdeals.js)
  g.distress = new NpcDistress(g, meta.npcDistress);   // Zahlungsschwierigkeiten mit Vorwarnung, Insolvenzen (npcdistress.js)
  g.npcShort = new NpcShort(g, meta.npcShort);      // Leerverkäufer-Studien (npcshort.js)
  // Einstiege der Aktivisten für die Watchlist-Alarme (watchalerts.js erwartet {symbol, day, investor, stakePct})
  g.npcActivist = { list: () => (g.npcAct?.list ?? []).map((c) => ({ symbol: c.sym, day: c.day, investor: c.fund, stakePct: Math.round(c.stake * 1000) / 10 })) };
  g.npcRev = new NpcReview(g, meta.npcRev);         // Vorstandszeugnis zum Saisonende (npcreview.js)
  g.mktai = new MktAi(g, meta.mktai);   // Märkte: KI-Texte – Zentralbank, Telefonkonferenzen, Analysten, HV, Konzern, Rohstoffe, Aufsicht (mktai.js)
  g.exp = new Experience(g, meta.exp);  // Rückkehr-Zusammenfassung, Leserbriefe, Saisonziele (experience.js)
  g.career = new Career(g, meta.career);   // Karriere über alle Saisons (career.js)
  g.pai = new PlayerAi(g, meta.pai);       // KI-Texte für Spieler: Wochenbrief, Kommentator, Fondsbrief, Laudatio, Urkunde, Glossar-Beispiel, Vorprüfung (playerai.js)
  g.sessions = new Sessions(data.sessions);
  g.todo = new Todos(g);
  g.bundle = new Bundler(g);   // Sammelmeldungen zur Eröffnungsauktion und zum Handelsschluss (bundle.js)
  // Ereignis-Haken für Erfolge aus dem Firmenleben (Börsengang, Split, Abspaltung, Fusion, Rückzug, Insolvenz)
  g.achievements = new AchievementHooks(g);

  [...g.stocks.values()].forEach((s, idx) => {
    // ältere Spielstände: Bilanz und Rating werden beim Laden erzeugt (credit.js)
    if (s.kind === 'stock') { if (!s.fund) s.fund = g.econ.init(s, idx); else { g.credit.ensure(s); upgradeRevenue(s); } } else s.asset ??= initAsset(s, g.day);
  });
  g.assets.migrateLevel();   // Spielstand von vor dem wandernden Preisniveau: Saisonanteil von Gas und Weizen ohne Kurssprung übernehmen (assets.js)
  // NPC-Firmen ohne Strategie (neue Welt, alter Spielstand): still anlegen, vor dem ersten inneren Wert (npcstrat.js)
  try { g.npcStrat.ensureAll({ silent: true }); } catch (e) { console.warn('[strategie]', e.message); }
  try { g.npcGuide.ensureAll(); } catch (e) { console.warn('[prognose]', e.message); }   // Jahresprognose, Investorentag still anlegen (npcguide.js)
  g.econ.initOutlook();
  // ältere Spielstände: Bewertung (Diskontsatz, neutraler Zins, Wachstumsprämie) ohne Sprung im inneren Wert umstellen
  try { const n = g.econ.migrateValuation(); if (n && process.env.NODE_ENV !== 'test') console.log(`[bewertung] ${n} Aktien auf die neue Bewertung umgestellt`); } catch (e) { console.warn('[bewertung] Umstellung', e.message); }
  try { const n = g.econ.migratePriceModel(); if (n && process.env.NODE_ENV !== 'test') console.log(`[kursverlauf] ${n} Aktien auf das neue Kursmodell umgestellt`); } catch (e) { console.warn('[kursverlauf] Umstellung', e.message); }
  g.econ.refreshFv();
  g.assets.seed();
  for (const s of g.stocks.values()) if (s.kind === 'stock' && !s.fund.analysts) updateAnalysts(s, s.fv);
  if (!g.season.scenario) g.season.scenario = { id: 'normal', title: SCENARIOS.normal.title, desc: SCENARIOS.normal.desc, done: [] };

  for (const p of g.players.values()) migratePlayer(g, p);
  try { g.career.migrateAll(); } catch (e) { console.warn('[karriere] nachziehen', e.message); }   // Bestandsspieler aus Rückblicken
  // Indizes vor den Hebelprodukten anlegen: stellt die WIBO-10-Zusammensetzung (Nachrücker nach Börsenrückzügen) wieder her
  g.indices = new Indices(g, meta.indices);
  // Hebelprodukte des Emittenten (alte Spielstände: werden beim Laden erzeugt)
  g.derivs = new Derivs(g, meta.derivs);
  g.derivs.init();
  // Marktsegmente und Indizes (alte Spielstände: werden beim Laden eingeteilt, Historie aus Tageskerzen zurückgerechnet)
  g.indices.init();
  // Indexfonds (Korb aus den Indizes), Abgeltungsteuer, Meldeschwellen & Pflichtangebot (etf.js, tax.js, holdings.js)
  g.etfs = new Etfs(g);
  g.etfs.init();
  // Unternehmensanleihen mit fester Fälligkeit: neuer Spielstand oder ältere Stände bekommen die Plätze beim Laden
  try { g.mktBonds.init(); } catch (e) { console.warn('[anleihen]', e.message); }
  g.tax = new Tax(g);
  g.interest = new Interest(g);   // Guthaben-, Soll- und Rebate-Zinsen (interest.js)
  g.holdings = new Holdings(g);
  g.portrait = new Portrait(g);   // Firmenporträt (portrait.js)
  g.story = new Story(g);         // Firmengeschichte (story.js): fehlende bekommen sofort eine Vorlage
  // alte Spielstände: Firmenchronik einmalig aus vorhandenen Daten zurückfüllen
  try { g.chronicle.backfill(); } catch (e) { console.warn('[chronik]', e.message); }

  // Orders wiederherstellen (Buch + bedingte Orders)
  for (const o of data.orders) {
    const { kind, ...rest } = o;
    if (kind === 'book') {
      const s = g.stocks.get(rest.symbol);
      if (!s || !g.account(rest.ownerId)) continue;
      if (rest.type === 'limit' && Number.isFinite(rest.price)) rest.price = roundTick(rest.price);   // Kursraster (ticksize.js); alte Cent-Limits bleiben gleich
      s.book.addResting(rest);
      bumpOrderId(Number(rest.id));
    } else if (kind === 'cond' && g.account(rest.accountId)) {
      for (const k of ['trigger', 'limit']) if (Number.isFinite(rest[k]) && rest[k] > 0) rest[k] = roundTick(rest[k]);
      g.ex.condOrders.push(rest);
      const n = Number(String(rest.id).replace(/\D/g, ''));
      if (n >= g.ex.nextCondId) g.ex.nextCondId = n + 1;
    }
  }
  // wartende Bracket-Beine ohne wiederhergestellte Mutter-Order (älterer Stand, Order beim Laden verworfen) entfallen
  g.ex.condOrders = g.ex.condOrders.filter((c) => !(c.status === 'pending' && c.parent && !g.stocks.get(c.symbol)?.book.orders.has(c.parent)));

  // Volatilitätsunterbrechung bei einem Absturz verloren (Meta nicht gespeichert): Die in der Auktion gesammelten Orders
  // (Market-Orders, gekreuzte Limits) dürfen nicht im fortlaufenden Handel liegen bleiben – sie blockieren sonst das
  // Buch. Kurze Auktion nachholen, dann wird regulär ausgeglichen.
  for (const s of g.stocks.values()) {
    if (s.delisted || s.volaEndsAt || !(s.allDay || g.market.phase === 'continuous')) continue;
    const b = s.book, bb = b.bestBid(), ba = b.bestAsk();
    if (b.bids[0]?.type === 'market' || b.asks[0]?.type === 'market' || (bb && ba && bb >= ba)) s.volaEndsAt = g.clock.now() + 1000;
  }

  // Admin-Einrichtung: solange es keinen Admin gibt, gilt ein Einrichtungscode aus dem Server-Log
  g.setupCode = null;
  if (![...g.players.values()].some((p) => p.isAdmin)) {
    g.setupCode = process.env.ADMIN_SETUP_CODE || uid(12);   // 12 Zeichen: nicht zu erraten (Sicherheitsprüfung L5)
    if (process.env.NODE_ENV !== 'test') console.log(`[admin] Noch kein Admin. Einrichtungscode: ${g.setupCode}  (im Spiel unter Profil → „Admin einrichten“ eingeben)`);
  }
  // Echtzeit-Kalender: eine Welt aus dem Hybrid- oder Turbo-Betrieb einmalig umstellen (game/timemigrate.js)
  try { g.timeMigration = migrateTime(g, core.timeMode ?? null); } catch (e) { console.warn('[zeit] Umstellung', e.message); }
  g.repairs = core.repairs ?? {};
  try { repairOffHoursLast(g); } catch (e) { console.warn('[kurs] Reparatur', e.message); }
  try { repairKiTexts(g); } catch (e) { console.warn('[ki-texte] Reparatur', e.message); }   // alte KI-Texte mit Sprachfehlern (kirepair.js)
  try { repairSeasonIndexStart(g); } catch (e) { console.warn('[rückblick] Reparatur', e.message); }
  try { repairTaxPots(g); } catch (e) { console.warn('[steuer] Reparatur', e.message); }
  try { repairWeekRecaps(g); } catch (e) { console.warn('[wochenrückblick] Reparatur', e.message); }   // nach dem Saisonstart-Index
  try { migratePlaces(g); } catch (e) { console.warn('[sitze] Umstellung', e.message); }   // echte Städte → Sitze in Wiborien (placemigrate.js)
  // ältere Stände: echte Meldungen mit Originalschlagzeile auf die Wiborien-Fassung umschreiben oder ausblenden (wibonews.js)
  try { g.firm.valueReady(); } catch (e) { console.warn('[firma/wert] Umstellung', e.message); }   // Anteilswert nicht notierter Firmen: marktnah ohne Depotsprung (firmvalue.js)
  try { migrateWiboNews(g); } catch (e) { console.warn('[wibo-meldungen] Umstellung', e.message); }
  g.prog.refresh();
}

/**
 * Einmalige Reparatur (0.104.1): Bis 0.90 lief s.last im Abend- und Wochenendhandel mit der Quote des Market Makers
 * mit, auch ohne jeden Abschluss. Seit 0.91 gilt „kein Kurs ohne Handel“, die vorher mitgelaufenen Kurse blieben aber
 * stehen (Kurs weit unter dem Schlusskurs, ohne außerbörsliche Markierung, Index und Depotwerte zu tief). Bei
 * geschlossener Börse wird ein solcher Kurs ohne Abendabschluss (s.ah) auf den Schlusskurs zurückgesetzt – nur einmal.
 */
export function repairOffHoursLast(g) {
  if (g.repairs.offHoursLast) return 0;
  g.repairs.offHoursLast = Date.now();
  if (g.market?.phase !== 'closed') return 0;
  let n = 0;
  for (const s of g.stocks.values()) {
    if (s.allDay || s.delisted || s.ah || !(s.close > 0) || s.last === s.close) continue;
    console.log(`[kurs] ${s.symbol}: ${s.last} → Schlusskurs ${s.close} (Kurs ohne Handel aus altem Abendhandel)`);
    s.last = s.close;
    n++;
  }
  if (n) { g.log?.('market', `${n} Kurse ohne Abschluss auf den Schlusskurs zurückgesetzt`); g.metaDirty = true; }
  return n;
}

/** Umsätze je Wert, die mit dem Spielstand gespeichert werden (so viele, wie die Umsatzliste zeigt) */
export const TAPE_KEEP = 25;

/**
 * Kerzen, die mit dem Spielstand gespeichert werden: so viele, wie der Speicher hält (candlecap.js – bei Minutenkerzen
 * 1.800 je Wert: ganzer Handelstag samt Abend- und Wochenendhandel, Krypto 24 Stunden). So fehlt nach einem Neustart
 * am Nachmittag nicht mehr der Vormittag im Tageschart. Früher 300.
 */
export const candleKeep = (g) => candleCap(g.cfg?.candleMs);

/**
 * Meta-Stand für die Datenbank. split (laufendes Speichern): Kerzen und Bilanzdaten getrennt – die Kerzen schreibt
 * flush je Wert in die Tabelle candles, die selten geänderten Bilanzdaten stehen im eigenen Eintrag „stockFund“ (der
 * Store schreibt unveränderte Einträge nicht neu). Ohne split (Neuaufsetzen, Datenschutz): alles im Eintrag „stocks“.
 */
/**
 * Eingestellte Aktie verschlanken (im Speicher, damit gespeicherter und laufender Stand gleich bleiben; mehrfach aufrufbar):
 * Umsätze, Bilanzverlauf, Strategie und alte Quartale braucht niemand mehr – „Ehemalige Firmen“ zeigt Grund, Kurse, Tagesbalken und Chronik.
 * Im Langlauf (91 Tage, 100 Rückzüge) waren eingestellte Werte 840 KB des Meta-Stands, je Wert gut 13 KB.
 */
const roundDeep = (o) => {
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v)) o[k] = Number(v.toPrecision(6));
    else if (v && typeof v === 'object') roundDeep(v);
  }
};

export function slimDelisted(s) {
  if (!s.delisted) return;
  const arr = (o, k, n = 0) => { if (o && Array.isArray(o[k]) && o[k].length > n) o[k] = n ? o[k].slice(-n) : []; };
  if (s.tape?.length) s.tape = [];
  if (s.flowPrev) s.flowPrev = null;
  if (s.closedNews) delete s.closedNews;
  const f = s.fund;
  if (f) {
    arr(f, 'bsHist'); arr(f, 'quarters', 1); arr(f, 'policy', 1);
    arr(f.cred, 'last'); arr(f.analysts, 'ratings'); arr(f.cr, 'hist'); arr(f.gd, 'hist');
    if (f.inv?.res && Object.keys(f.inv.res).length) f.inv.res = {};
    if (!f.slim) { roundDeep(f); f.slim = 1; }   // Bilanzwerte einer eingestellten Firma: 6 gültige Stellen genügen
  }
  // Strategie und Vorstand (npcstrat.js) wirken nur auf gelistete Firmen; „Ehemalige Firmen“ zeigt sie nicht
  if (s.strat) delete s.strat;
}

export function metaSnapshot(g, { split = false } = {}) {
  const stocks = {}, stockFund = {};
  for (const s of g.stocks.values()) {
    if (s.delisted) slimDelisted(s);
    if (split) stockFund[s.symbol] = s.fund;
    stocks[s.symbol] = {
      fair: s.fair, last: s.last, prevClose: s.prevClose, close: s.close, open: s.open, high: s.high, low: s.low,
      volume: s.volume, turnover: s.turnover, turnoverAvg: s.turnoverAvg, hDay: s.hDay, mis: s.mis, imp: s.imp, mmInv: s.mmInv,
      ...(Number.isFinite(s.hx) ? { hx: Math.round(s.hx * 1e6) / 1e6 } : {}),   // eigene Volatilität der Aktie (economy.js, Abschnitt 60)
      // eingestellte Werte: Intraday-Kerzen nicht mehr mitschleppen (Tageskerzen liegen in der DB)
      ...(split ? {} : { fund: s.fund, candles: s.delisted ? [] : s.candles.slice(-candleKeep(g)) }), refAuction: s.refAuction, lastAuction: s.lastAuction, lend: s.lend, flowPrev: s.flowPrev,
      shares: s.shares, asset: s.asset, control: s.control, delisted: s.delisted ?? null,
      ...(s.strat ? { strat: s.strat } : {}),   // Strategie, Vorstand, Lebenszyklus der NPC-Firma (npcstrat.js)
      ...(s.volaEndsAt ? { volaEndsAt: s.volaEndsAt } : {}),   // laufende Volatilitätsunterbrechung (Auktion) übersteht einen Neustart
      ...(s.splitF && s.splitF !== 1 ? { splitF: s.splitF } : {}),
      // Abend-/Wochenendhandel: Druck auf den Market-Maker-Kurs und Stand der Quotes überstehen einen Neustart
      ...(s.eveImp ? { eveImp: Math.round(s.eveImp * 1e6) / 1e6 } : {}),
      // Quote-Basis (economy.stepQuotes): noch nicht nachvollzogene Modellbewegung übersteht einen Neustart
      ...(s.qd ? { qd: Math.round(s.qd * 1e7) / 1e7 } : {}),
      ...(s.ah ? { ah: s.ah } : {}),   // außerbörslicher Kurs (offex.js) gilt bis zur nächsten Eröffnung
      // Nachrichtendeckel der Schließzeit (economy.#closedNews): übersteht einen Neustart am Wochenende, sonst begänne er von vorn
      ...(s.closedNews?.key ? { closedNews: s.closedNews } : {}),
      ...(s.mmState?.mid ? { mmState: { mid: s.mmState.mid, half: s.mmState.half ?? 0 } } : {}),
      // Orderfluss des laufenden Tags und letzte Umsätze überstehen einen Neustart (Update): sonst fehlte nach einem
      // Neustart am Handelstag der Fluss bis dahin im „Orderfluss Vortag“, und „Umsätze“ war leer trotz Volumen
      flow: s.flow, playerFlow: s.playerFlow ?? 0, ...(s.tape?.length ? { tape: s.tape.slice(0, TAPE_KEEP) } : {}),
    };
  }
  return {
    core: {
      day: g.day, timeMode: g.cfg.timeMode, season: g.season, events: g.events.slice(0, 100), news: g.news.slice(0, 60),
      cases: g.cases.slice(0, 300), market: g.market, turboEpoch: g.clock.turboEpoch, clock: g.clock.snapshot(), repairs: g.repairs ?? {},
    },
    macro: g.macro, stocks, ...(split ? { stockFund } : {}),
    econ: { cbExpect: g.econ.cbExpect, cbAt: g.econ.cbAt, lastDecision: g.econ.lastDecision, cascades: g.econ.cascades, newsTone: g.newsBudget?.tone ?? {} },
    assets: { foreignRate: g.assets.foreignRate }, corp: g.corp.snapshot(), credit: g.credit.snapshot(), gov: g.gov.snapshot(),
    pol: g.pol.snapshot(), bat: g.bat.snapshot(), prog: g.prog.snapshot(),
    clubs: g.clubs.snapshot(), tour: g.tour.snapshot(), evt: g.evt.snapshot(), rivals: g.rivals.snapshot(), ipo: g.ipo.snapshot(), firm: g.firm.snapshot(), delist: g.delist.snapshot(), splits: g.splits.snapshot(), chronicle: g.chronicle.snapshot(), spinoff: g.spinoff.snapshot(), merger: g.merger.snapshot(), npcProd: g.npcProd.snapshot(), scIndex: g.scIndex?.snapshot() ?? null, npcRss: g.npcRss.snapshot(), marks: g.marks.snapshot(), agm: g.agm.snapshot(), review: g.review.snapshot(), predict: g.predict.snapshot(), after: g.after.snapshot(), analyses: g.analyses.snapshot(), causes: g.causes.snapshot(), wibo: g.wibo?.snapshot(), pop: g.pop.snapshot(), energy: g.energy.snapshot(), press: g.press.snapshot(), firmPress: g.firmPress.snapshot(), watchAlerts: g.watchAlerts.snapshot(), mktai: g.mktai.snapshot(),
    ex: { nextCondId: g.ex.nextCondId, marketHaltLevel: g.ex.marketHaltLevel }, derivs: g.derivs.snapshot(), indices: g.indices.snapshot(),
    career: g.career?.snapshot() ?? null,   // Jahresmeister, Saisonende-Hinweis (career.js)
    exp: g.exp.snapshot(),   // Leserbriefe (letters.js)
    offtext: g.offtext?.snapshot() ?? null,   // Gedächtnis und Zähler der Offline-Texte (offtext/index.js)
    offwerk: g.offwerk?.snapshot() ?? null,   // Text-Werkstatt: Bausteine, Vorschläge, Bewertungen, Schattenpaare (offtext/werkstatt.js)
    mktBonds: g.mktBonds.snapshot(),
    npcStrat: g.npcStrat?.snapshot() ?? null,   // Salz, Ereignisliste (npcstrat.js)
    npcGuide: g.npcGuide?.snapshot() ?? null,   // Salz, Ereignisliste, Zähler (npcguide.js)
    npcAct: g.npcAct?.snapshot() ?? null,       // laufende und beendete Kampagnen der Aktivisten (npcactivist.js)
    pAct: g.pAct?.snapshot() ?? null,           // Aktionärskampagnen der Spieler, Verkaufsprozesse (playeractivist.js)
    npcCall: g.npcCall?.snapshot() ?? null,     // Telefonkonferenzen, eingereichte Spielerfragen (npccall.js)
    npcDeals: g.npcDeals?.snapshot() ?? null,   // Directors' Dealings (npcdeals.js)
    npcDistress: g.distress?.snapshot() ?? null,   // Verhandlungen mit Gläubigern (npcdistress.js)
    npcShort: g.npcShort?.snapshot() ?? null,   // Leerverkäufer-Studien und Trefferquoten der Häuser (npcshort.js)
    npcRev: g.npcRev?.snapshot() ?? null,       // Ausgangswerte der Saison und Vorstandszeugnisse (npcreview.js)
    pai: g.pai?.snapshot() ?? null,   // Hinweise der Vorprüfung, Glossar-Kontingent (playerai.js)
  };
}

/** Mindestabstand zwischen zwei Meta-Speicherungen ohne force (ms) */
export const META_MIN_MS = 5000;

/** Eine Transaktion mit allen Änderungen seit dem letzten Takt */
export function flush(g, force = false) {
  const w = g.sessions.drain();
  for (const id of g.deletedAccounts) g.dirtyAccounts.delete(id);
  for (const id of g.deletedPlayers) g.dirtyPlayers.delete(id);
  w.players = [...g.dirtyPlayers].map((id) => g.players.get(id)).filter(Boolean);
  w.accounts = [...g.dirtyAccounts].map((id) => g.battleAccounts.get(id)).filter(Boolean);
  // Bargeld, das keine Zahl ist, nie über den letzten guten Stand schreiben (nach einem Neustart gilt dieser)
  const broken = [...w.players, ...w.accounts].filter((a) => a.cash !== undefined && !Number.isFinite(a.cash));
  if (broken.length) {
    for (const a of broken) g.faults.report('konto', `Bargeld von Konto ${a.id} ist keine Zahl (${a.cash}) – der letzte gespeicherte Stand bleibt stehen`);
    w.players = w.players.filter((p) => !broken.includes(p)); w.accounts = w.accounts.filter((a) => !broken.includes(a));
  }
  w.orders = new Map([...g.dirtyPlayers, ...g.dirtyAccounts].map((id) => [id, g.ex.ordersOf(id)]));
  // Eine Buchung, die die Datenbank ablehnt, ließe sonst jedes weitere Speichern für alle scheitern: aussondern und melden
  w.fills = g.pendingFills.splice(0).filter((f) => {
    const bad = fillFault(f);
    if (bad) g.faults.report('buchung', `Buchung ausgesondert, ${bad}: ${JSON.stringify(f)}`);
    return !bad;
  });
  w.deletedPlayers = [...g.deletedPlayers];
  w.deletedAccounts = [...g.deletedAccounts];
  w.barScales = g.pendingBarScales.splice(0);   // Split: Tagesbalken bereinigen – in derselben Transaktion wie der Meta-Stand
  const now = Date.now();
  // Meta-Stand gedrosselt: geänderter Stand höchstens alle META_MIN_MS, sonst spätestens nach einer Minute; erzwungen
  // (Tagesschluss, Beenden, Admin) und mit Split-Bereinigung sofort. Schont die SD-Karte (früher ~70 MB/min im Turbo).
  // Neue oder gelöschte Konten (Battle-Depot, Clan-Fonds) und Spieler gehören zu Einträgen im Meta-Stand (Battle, Clan):
  // dann sofort mitschreiben, sonst stünde nach einem Absturz ein Depot ohne Battle da (oder umgekehrt)
  const linked = w.deletedAccounts.length > 0 || w.deletedPlayers.length > 0 || w.accounts.some((a) => !g.persistedAccounts?.has(a.id))
    || w.players.some((p) => !g.persistedPlayers?.has(p.id));
  // Neuer Wert (Börsengang, Abspaltung, Anleihe): sofort mitschreiben – Zuteilungen landen im selben Takt in den Depots,
  // nach einem Absturz stünde sonst eine Position in einem Wert da, den der geladene Meta-Stand nicht kennt
  const newSym = g.stocks.size !== g.metaStocksN;
  // Geld zwischen Spieler und Weltstand (game.js worldMoney: Einlage, Firmenanleihe, Anteile …): sofort zusammen speichern
  const withMeta = force || newSym || g.metaNow || w.barScales.length > 0 || (g.metaDirty && (linked || now - g.lastMetaAt >= (g.metaMinMs ?? META_MIN_MS))) || now - g.lastMetaAt > 60_000;
  try {
    // im try: scheitert schon das Zusammenstellen, gehen die oben entnommenen Buchungen und Sitzungen nicht verloren
    if (withMeta) {
      w.meta = g.metaSnapshot({ split: true });
      w.candles = [...g.stocks.values()].map((s) => [s.symbol, s.candles]);
      w.candleKeep = candleKeep(g);
    }
    g.store.write(w);
  } catch (e) {
    // Transaktion zurückgerollt: nichts verwerfen, der nächste Takt schreibt alles erneut
    g.pendingFills.unshift(...w.fills);
    g.pendingBarScales.unshift(...w.barScales);
    g.sessions.pendingSet.unshift(...w.sessions); g.sessions.pendingDel.unshift(...w.deletedSessions); g.sessions.pendingDelPlayers.unshift(...w.deletedSessionsOf);
    if (withMeta) g.metaDirty = true;
    throw e;
  }
  if (withMeta) { g.metaDirty = false; g.metaNow = false; g.lastMetaAt = now; g.metaStocksN = g.stocks.size; }
  for (const a of w.accounts) g.persistedAccounts?.add(a.id);
  for (const p of w.players) g.persistedPlayers?.add(p.id);
  for (const id of w.deletedAccounts) g.persistedAccounts?.delete(id);
  if (force) g.coach?.saveNow?.();
  if (force) g.health?.saveNow?.();   // Marktgesundheit (markthealth.js, sonst gebündelt alle 5 Minuten)
  if (force) g.diag?.saveNow?.();   // Diagnose-Zähler (diaglog.js, sonst gebündelt alle 5 Minuten)   // Coach-Notizen und -Antworten (eigener Meta-Eintrag, sonst verzögert gespeichert)
  g.dirtyPlayers.clear(); g.dirtyAccounts.clear(); g.deletedPlayers.clear(); g.deletedAccounts.clear();
}
