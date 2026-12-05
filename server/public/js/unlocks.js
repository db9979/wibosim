// Stufen: zentrale Freischalt-Tabelle – gemeinsam für Server (src/unlocks.js prüft und erzwingt) und Browser
// (js/unlockui.js zeigt Schloss, Erklärung und Fortschritt). Neue Konten starten gestuft; Bestandsspieler, Rivalen und
// KI-Agenten (MCP, außer der Admin schaltet es ein) haben immer alles frei. Einmal Freigeschaltetes bleibt frei.
//
// Bedingung je Funktion: Stufe UND Anzahl Trades UND Handelstage seit Beitritt – oder, falls angegeben, eine erledigte
// Aufgabe aus dem geführten Einstieg (onb). Die Zahlen sind Vorgaben; der Admin stellt sie unter „Freischaltungen“ ein.

/** Von Anfang an frei (nur zur Anzeige – hier wird nichts gesperrt) */
export const UNL_FREE = [
  { title: 'Aktien handeln', text: 'Market-, Limit- und Stop-Loss-Orders, Abendhandel und Börsengänge' },
  { title: 'Depot und Orders', text: 'Positionen, offene Orders, Steuern, Trade-Auswertung' },
  { title: 'Zeitung und Nachrichten', text: 'Die Schlussglocke, Meldungen, Konjunktur, Termine' },
  { title: 'Mein Tag und Aufgaben', text: 'Tages- und Wochenaufgaben, Erfolge, Ligen, Ranglisten' },
  { title: 'Mitreden', text: 'Im Parlament und auf Hauptversammlungen abstimmen, wählen, kommentieren' },
];

/**
 * Freischaltbare Funktionen in empfohlener Reihenfolge.
 * level/trades/days: Vorgaben (Admin-Einstellung unl<Id>Lvl / …Trades / …Days), onb: Aufgabe des geführten Einstiegs,
 * die ebenfalls freischaltet. help/term: wohin „Mehr erfahren“ führt. views: Bereiche, in denen ein Hinweis erscheint.
 * navLock: der Bereich ist ohne die Funktion komplett gesperrt (nur Zuschauen) – Schloss in Navigation und „Mehr“-Kacheln.
 */
export const UNL_FEATURES = [
  { id: 'etf', title: 'ETFs (Indexfonds)', icon: 'pie', level: 2, trades: 1, days: 0, onb: 'spread', help: 'etf',
    text: 'Mit einem ETF kaufst du einen ganzen Index oder eine Branche in einer einzigen Order – breit gestreut, mit kleinen laufenden Kosten.' },
  { id: 'battles', title: 'Battles und Turniere', icon: 'swords', level: 2, trades: 1, days: 0, help: 'schnellBattle', views: ['battles'], navLock: true,
    text: 'Duelle gegen andere Spieler oder den Index-Bot mit eigenem Battle-Depot – wer in der Zeit mehr Rendite macht, gewinnt Elo und Erfahrung.' },
  { id: 'bond', title: 'Anleihen', icon: 'bank', level: 2, trades: 3, days: 1, term: 'Kupon',
    text: 'Staatsanleihen zahlen einen festen Kupon. Ihr Kurs schwankt mit dem Leitzins – steigen die Zinsen, fallen die Kurse.' },
  { id: 'advorders', title: 'Trailing-Stop, Take-Profit, Stop-Limit, OCO und Bracket', short: 'Erweiterte Orderarten', icon: 'shield-check', level: 3, trades: 3, days: 1, onb: 'stop', term: 'Trailing-Stop',
    text: 'Orders, die mitlaufen oder sich gegenseitig aufheben: Gewinne sichern, Verluste begrenzen, ohne ständig hinzusehen.' },
  { id: 'commodity', title: 'Rohstoffe, Devisen und Krypto', icon: 'flame', level: 3, trades: 5, days: 2, term: 'Kryptowährung',
    text: 'Öl, Gas, Gold, Dollar und WiboCoin schwanken stärker als die meisten Aktien und reagieren auf Weltlage, Energie und Stimmung.' },
  { id: 'clans', title: 'Clans und Fonds', icon: 'clan', level: 3, trades: 5, days: 2, help: 'clans', views: ['clans'], navLock: true,
    text: 'Gemeinsam anlegen: einen Clan gründen oder beitreten, Wochenziele erfüllen und Geld in den Clan-Fonds einzahlen.' },
  { id: 'short', title: 'Leerverkauf und Margin', icon: 'bear', level: 4, trades: 10, days: 3, term: 'Leerverkauf',
    text: 'Auf fallende Kurse setzen: geliehene Aktien verkaufen und später günstiger zurückkaufen. Das bindet Sicherheiten (Margin), kostet Leihzins und kann zum Margin Call führen.' },
  { id: 'politics', title: 'Politik: Partei, Vorlagen und Lobby', short: 'Politik', icon: 'parliament', level: 4, trades: 5, days: 3, help: 'vorlagen', views: ['parlament'],
    text: 'Eine Partei gründen oder ihr beitreten, Gesetzesvorlagen einbringen und mitzeichnen, an Parteien spenden. Abstimmen und wählen kannst du von Anfang an.' },
  { id: 'derivs', title: 'Optionsscheine und Turbos', icon: 'bolt', level: 5, trades: 20, days: 5, help: 'hebel',
    text: 'Hebelprodukte vervielfachen Gewinne und Verluste. Turbos verfallen sofort wertlos, wenn die Knock-out-Schwelle berührt wird.' },
  { id: 'takeover', title: 'Übernahmen, Pflichtangebot und Squeeze-out', short: 'Übernahmen', icon: 'handshake', level: 6, trades: 30, days: 7, term: 'Pflichtangebot',
    text: 'Ab 30 % an einem Unternehmen übernimmst du die Kontrolle und musst allen anderen ein Angebot machen; mit sehr großer Mehrheit kannst du sie hinausdrängen.' },
];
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

/** „noch 1 Stufe, 2 Trades“ (leer, wenn nichts fehlt) */
export function unlMissText(miss) {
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
