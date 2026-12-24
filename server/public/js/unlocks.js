// Stufen: zentrale Freischalt-Tabelle – gemeinsam für Server (src/unlocks.js prüft und erzwingt) und Browser
// (js/unlockui.js zeigt Schloss, Erklärung und Fortschritt). Stufe 1 = von Anfang an frei, Stufen 2–9 schalten je ein bis
// zwei Funktionen frei, Stufe 10 ist der Abschluss (Abzeichen „Börsenprofi“). Neue Konten starten gestuft; Bestandsspieler
// und Rivalen haben immer alles frei. KI-Agenten (MCP, Handelsschlüssel) folgen den Stufen ihres Spielers, solange der
// Admin „unlAgents“ nicht abschaltet. Einmal Freigeschaltetes bleibt frei.
//
// Bedingung je Funktion: Stufe UND Anzahl Trades UND Handelstage seit Beitritt – oder, falls angegeben, eine erledigte
// Aufgabe aus dem geführten Einstieg (onb). Die Zahlen sind Vorgaben; der Admin stellt sie unter „Freischaltungen“ ein.
// Handelstage zählen erst, wenn sie vorbei sind (Schlussauktion): Wer sonntags beitritt, hat nach dem Montag einen.
// Dazu kommt höchstens eine neue Funktion je Handelstag (Einstellung unlPerDay) – so verteilt sich der Einstieg auf
// etwa fünf Handelstage statt auf den ersten Abend.

/** Höchste Stufe der Freischalt-Tabelle („Abschluss“). Darüber steigt die Stufe weiter, schaltet aber nichts mehr frei. */
export const UNL_MAX_LEVEL = 10;

/**
 * Erfahrungspunkte für Stufe N: 50 · (N−1) · N – der Abstand wächst je Stufe um 100 XP (Stufe 2: 100, 5: 1.000,
 * 8: 2.800, 10: 4.500). Gemeinsam für Server (progress.js) und Browser. Herleitung: docs/BALANCING.md.
 */
export const unlXpFor = (lvl) => 50 * (Math.max(1, lvl) - 1) * Math.max(1, lvl);

/** Von Anfang an frei – Stufe 1 (nur zur Anzeige – hier wird nichts gesperrt) */
export const UNL_FREE = [
  { title: 'Aktien handeln', icon: 'chart-up', text: 'Market-, Limit- und Stop-Loss-Orders, Abend- und Wochenendhandel beim Market Maker, Börsengänge zeichnen' },
  { title: 'Depot und Steuern', icon: 'briefcase', text: 'Positionen, offene Orders, Steuern, Trade-Auswertung' },
  { title: 'Zeitung, Nachrichten und Termine', icon: 'news', text: 'Die Schlussglocke, Meldungen, Konjunktur, Termine und Hauptversammlungen' },
  { title: 'Mein Tag, Aufgaben und Ligen', icon: 'check-circle', text: 'Tages- und Wochenaufgaben, Erfolge, Ligen, Ranglisten, Saisonziele und Karriere' },
  { title: 'Mitreden', icon: 'ballot', text: 'Im Parlament und auf Hauptversammlungen abstimmen, wählen, kommentieren' },
  { title: 'Prognose-Tippspiel und Analysen', icon: 'target', text: 'Auf den nächsten Handelstag tippen, eigene Analysen schreiben und bewerten' },
  { title: 'Community', icon: 'users', text: 'Freunde, Spielerprofile und Direktnachrichten' },
  { title: 'Börsencoach', icon: 'chat', text: 'Fragen zu deinem Depot und zu den Spielregeln – jederzeit' },
];

/**
 * Freischaltbare Funktionen in empfohlener Reihenfolge (Stufen 2–9; Stufe 1 = UNL_FREE, Stufe 10 = UNL_FINAL).
 * level/trades/days: Vorgaben (Admin-Einstellung unl<Id>Lvl / …Trades / …Days), onb: Aufgabe des geführten Einstiegs,
 * die ebenfalls freischaltet. help/term: wohin „Mehr erfahren“ führt. views: Bereiche, in denen ein Hinweis erscheint.
 * navLock: der Bereich ist ohne die Funktion komplett gesperrt (nur Zuschauen) – Schloss in Navigation und „Mehr“-Kacheln.
 * viewNote: Text des Hinweises im Bereich, wenn dort schon etwas geht (z. B. Abstimmen im Parlament).
 */
export const UNL_FEATURES = [
  { id: 'etf', title: 'ETFs (Indexfonds)', icon: 'pie', level: 2, trades: 1, days: 0, onb: 'spread', help: 'etf',
    text: 'Mit einem ETF kaufst du einen ganzen Index oder eine Branche in einer einzigen Order – breit gestreut, mit kleinen laufenden Kosten.' },
  { id: 'battlebot', title: 'Schnell-Battle gegen den Index-Bot', short: 'Schnell-Battle', icon: 'swords', level: 2, trades: 1, days: 1, help: 'schnellBattle', views: ['battles'], navLock: true,
    text: 'Ein kurzes Duell mit eigenem Battle-Depot gegen den Index-Bot: Wer in der Zeit mehr Rendite macht, gewinnt Elo und Erfahrung.' },
  { id: 'bond', title: 'Anleihen', icon: 'bank', level: 3, trades: 3, days: 2, term: 'Kupon',
    text: 'Staatsanleihen zahlen einen festen Kupon. Ihr Kurs schwankt mit dem Leitzins – steigen die Zinsen, fallen die Kurse.' },
  { id: 'advorders', title: 'Trailing-Stop, Take-Profit, Stop-Limit, OCO und Bracket', short: 'Erweiterte Orderarten', icon: 'shield-check', level: 3, trades: 3, days: 2, onb: 'stop', term: 'Trailing-Stop',
    text: 'Orders, die mitlaufen oder sich gegenseitig aufheben: Gewinne sichern, Verluste begrenzen, ohne ständig hinzusehen.' },
  { id: 'battles', title: 'Battles gegen Spieler und Turniere', short: 'Battles und Turniere', icon: 'trophy', level: 3, trades: 3, days: 3, help: 'schnellBattle', views: ['battles'],
    viewNote: 'Herausforderungen, Rangliste gegen Spieler und Turniere', text: 'Fordere andere Spieler heraus, spiele in der Warteschlange gegen Gleichstarke und melde dich zu Turnieren im K.-o.-System an.' },
  { id: 'clans', title: 'Clans und Clan-Fonds', short: 'Clans', icon: 'clan', level: 4, trades: 5, days: 4, help: 'clans', views: ['clans'], navLock: true,
    text: 'Gemeinsam anlegen: einen Clan gründen oder beitreten, Wochenziele erfüllen und Geld in den Clan-Fonds einzahlen.' },
  { id: 'commodity', title: 'Rohstoffe, Devisen und WiboCoin', icon: 'flame', level: 4, trades: 5, days: 4, term: 'Kryptowährung',
    text: 'Öl, Gas, Gold, Dollar und WiboCoin schwanken stärker als die meisten Aktien und reagieren auf Weltlage, Energie und Stimmung.' },
  { id: 'politics', title: 'Politik aktiv: Partei, Vorlagen und Lobby', short: 'Politik', icon: 'parliament', level: 5, trades: 5, days: 5, help: 'vorlagen', views: ['parlament'],
    viewNote: 'Partei, Vorlagen und Lobby', viewFree: 'Abstimmen und wählen geht schon',
    text: 'Eine Partei gründen oder ihr beitreten, Gesetzesvorlagen einbringen und mitzeichnen, an Parteien spenden. Abstimmen und wählen kannst du von Anfang an.' },
  { id: 'short', title: 'Leerverkauf und Margin', icon: 'bear', level: 6, trades: 10, days: 5, term: 'Leerverkauf',
    text: 'Auf fallende Kurse setzen: geliehene Aktien verkaufen und später günstiger zurückkaufen. Das bindet Sicherheiten (Margin), kostet Leihzins und kann zum Margin Call führen.' },
  { id: 'derivs', title: 'Optionsscheine und Turbos', icon: 'bolt', level: 7, trades: 15, days: 7, help: 'hebel',
    text: 'Hebelprodukte vervielfachen Gewinne und Verluste. Turbos verfallen sofort wertlos, wenn die Knock-out-Schwelle berührt wird.' },
  { id: 'firm', title: 'Meine Firma gründen', short: 'Eigene Firma', icon: 'briefcase', level: 8, trades: 10, days: 10, help: 'firma',
    text: 'Gründe eine eigene Aktiengesellschaft in Wiborien, führe sie als Vorstand und bring sie an die Börse. Mindestkapital und Höchstzahl je Saison gelten zusätzlich.' },
  { id: 'takeover', title: 'Übernahmen, Pflichtangebot und Squeeze-out', short: 'Übernahmen', icon: 'handshake', level: 9, trades: 30, days: 10, term: 'Pflichtangebot',
    text: 'Ab 30 % an einem Unternehmen übernimmst du die Kontrolle und musst allen anderen ein Angebot machen; mit sehr großer Mehrheit kannst du sie hinausdrängen.' },
];

/** Stufe 10: Abschluss der Freischaltungen – Abzeichen und Profiltitel, keine Sperre */
export const UNL_FINAL = {
  level: UNL_MAX_LEVEL, title: 'Abschluss: Börsenprofi', icon: 'crown', achievement: 'boersenprofi', profileTitle: 'Börsenprofi',
  text: 'Alle Stufen geschafft: das Abzeichen „Börsenprofi“ und den Profiltitel „Börsenprofi“ (wählbar unter Karriere).',
};
export const UNL_BY_ID = Object.fromEntries(UNL_FEATURES.map((f) => [f.id, f]));

/** Name einer Einstellung, z. B. unlEtfLvl */
export const unlKey = (id, what) => `unl${id[0].toUpperCase()}${id.slice(1)}${what}`;

/** Bedingungen einer Funktion mit den Admin-Einstellungen (fehlt ein Wert: Vorgabe aus der Tabelle) */
export function unlReq(f, cfg = {}) {
  const pick = (what, def) => { const v = Number(cfg[unlKey(f.id, what)]); return Number.isFinite(v) && v >= 0 ? Math.floor(v) : def; };
  return { level: Math.max(1, pick('Lvl', f.level)), trades: pick('Trades', f.trades), days: pick('Days', f.days), onb: f.onb ?? null };
}

/**
 * Ist die Bedingung erfüllt? st = { level, trades, days, onbDone: {taskId: ts} }
 * @returns {{ok: boolean, miss: {level?: number, trades?: number, days?: number}}}
 */
export function unlMet(req, st) {
  const miss = {};
  if ((st.level ?? 1) < req.level) miss.level = req.level - (st.level ?? 1);
  if ((st.trades ?? 0) < req.trades) miss.trades = req.trades - (st.trades ?? 0);
  if ((st.days ?? 0) < req.days) miss.days = req.days - (st.days ?? 0);
  const ok = !Object.keys(miss).length || (!!req.onb && !!st.onbDone?.[req.onb]);
  return { ok, miss };
}

const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;

/** „ab Stufe 3 · 5 Trades · 2 Handelstage“ */
export function unlReqText(req) {
  const parts = [`ab Stufe ${req.level}`];
  if (req.trades) parts.push(n(req.trades, 'Trade', 'Trades'));
  if (req.days) parts.push(`${n(req.days, 'Handelstag', 'Handelstage')} dabei`);
  return parts.join(' · ');
}

/** „noch 1 Stufe, 2 Trades“ (leer, wenn nichts fehlt); wait: alles erfüllt, aber heute ist schon etwas neu frei geworden */
export function unlMissText(miss) {
  if (miss?.wait && !miss.level && !miss.trades && !miss.days) return 'kommt am nächsten Handelstag (höchstens eine neue Funktion je Tag)';
  const parts = [];
  if (miss.level) parts.push(n(miss.level, 'Stufe', 'Stufen'));
  if (miss.trades) parts.push(n(miss.trades, 'Trade', 'Trades'));
  if (miss.days) parts.push(n(miss.days, 'Handelstag', 'Handelstage'));
  return parts.length ? `noch ${parts.join(', ')}` : '';
}

/** Aufgaben des geführten Einstiegs, die freischalten (Titel für den Text „oder nach …“) */
export const UNL_ONB_TITLE = { stop: 'Sichere eine Position mit einem Stopp ab', spread: 'Streue über drei Branchen' };

/** Fehlermeldung des Servers bei gesperrter Funktion (deutsch, mit Weg zur Freischaltung) */
export function unlLockedText(f, req, miss) {
  const what = f.short ?? f.title;
  const left = unlMissText(miss);
  const alt = req.onb && UNL_ONB_TITLE[req.onb] ? ` – oder sobald du die Einstiegsaufgabe „${UNL_ONB_TITLE[req.onb]}“ erledigt hast` : '';
  return `${what}: wird ${unlReqText(req)} freigeschaltet${left ? ` (${left})` : ''}${alt}. Erfahrene Spieler können im Profil alle Funktionen sofort freischalten.`;
}

/** Wertpapierart → Funktion (null = frei). Unbekannte Arten bleiben frei, damit neue Märkte nichts kaputt machen. */
export function unlKindFeature(kind) {
  if (!kind || kind === 'stock') return null;
  if (kind === 'etf') return 'etf';
  if (/bond/.test(kind)) return 'bond';
  if (kind === 'commodity' || kind === 'fx' || kind === 'crypto') return 'commodity';
  return null;
}

/** Ordertypen, die erst mit „advorders“ frei sind (Stop-Loss, Limit und Market sind immer frei) */
export const UNL_ADV_TYPES = new Set(['stoplimit', 'takeprofit', 'trailing']);

/**
 * Bereiche mit Schloss in der Navigation: {view: {id, text}} für komplett gesperrte Bereiche (navLock), sonst leer.
 * st = Stand vom Server (profile.unl); Bestandsspieler und alle mit „alles frei“ (st.on = false) bekommen nie ein Schloss.
 */
export function unlNavLocks(st) {
  const out = {};
  if (!st?.on) return out;
  for (const x of st.features ?? []) {
    const f = UNL_BY_ID[x.id];
    if (!f?.navLock || x.open || !x.req) continue;
    for (const v of f.views ?? []) out[v] = { id: f.id, text: `ab Stufe ${x.req.level}` };
  }
  return out;
}

/**
 * Stufentabelle 1–10 (rein, testbar): je Stufe die Funktionen, die dort frei werden – mit den Admin-Einstellungen.
 * Stufe 1 = UNL_FREE, Stufe 10 = UNL_FINAL. Funktionen, die der Admin über Stufe 10 hebt, landen in ihrer Stufe dahinter.
 * @returns {{level: number, features: string[], free?: boolean, final?: boolean}[]}
 */
export function unlStages(cfg = {}) {
  const by = new Map();
  for (const f of UNL_FEATURES) {
    const lv = unlReq(f, cfg).level;
    if (!by.has(lv)) by.set(lv, []);
    by.get(lv).push(f.id);
  }
  const top = Math.max(UNL_MAX_LEVEL, ...by.keys());
  const out = [];
  for (let lv = 1; lv <= top; lv++) {
    const features = by.get(lv) ?? [];
    if (lv === 1) out.push({ level: 1, features, free: true });
    else if (lv === UNL_MAX_LEVEL) out.push({ level: lv, features, final: true });
    else if (features.length || lv < UNL_MAX_LEVEL) out.push({ level: lv, features });
  }
  return out;
}

/** Text für Hinweise in einem Bereich: welche Funktion dort gerade fehlt (erste gesperrte) */
export const unlViewFeatures = (view) => UNL_FEATURES.filter((f) => (f.views ?? []).includes(view)).map((f) => f.id);
