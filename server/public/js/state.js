// Gemeinsamer Client-Zustand und ein kleiner Ereignisbus („was hat sich geändert“).
import { store } from './util.js';

export const S = {
  info: null,              // /api/info
  market: null,            // market (ohne tickers)
  tickers: [],             // ticker[]
  tickerMap: new Map(),
  prevLast: new Map(),     // für Aufblitzen bei Kursänderung
  news: [], events: [],
  parliament: null, government: null, leaderboard: null, motd: '',
  profile: null,           // eigenes Profil (null = nicht angemeldet)
  portfolio: null, battlePortfolio: null, battle: null,
  fundPortfolio: null,     // Clan-Fonds (nur für den Fondsmanager)
  clan: null, clans: null, tournaments: null,
  battles: null, quests: null, league: null, friends: null, live: [],
  inbox: { items: [], unread: 0 },
  calendar: null, briefing: null, journal: null, cases: null,
  ipo: null,               // Börsengänge (Zeichnung, Historie)
  agm: null,               // Hauptversammlungen
  predict: null,           // Prognose-Tippspiel
  plan: null,              // Plan für den nächsten Handelstag
  symbol: store.get('symbol', 'NVLT'),
  book: null,              // {depth, tape, candle, indicative, status}
  candles: [],
  company: null,
  view: 'markt',
  account: 'main',         // Ticket/Depot: 'main' | 'battle' | 'fund'
  simple: store.get('simple', true),
  spectate: null,          // beobachtetes Battle
  chartMode: 'intraday',
};

const subs = new Map();
/** @param {string} key @param {Function} fn */
export function sub(key, fn) {
  for (const k of key.split(' ')) {
    if (!subs.has(k)) subs.set(k, new Set());
    subs.get(k).add(fn);
  }
}
/** @param {...string} keys */
export function changed(...keys) {
  const done = new Set();
  for (const k of keys) for (const fn of subs.get(k) ?? []) {
    if (done.has(fn)) continue;
    done.add(fn);
    try { fn(k); } catch (e) { console.error(`[render ${k}]`, e); }
  }
}

export const loggedIn = () => !!S.profile;
/** aktives Konto für Ticket/Depot */
export const activePortfolio = () => (S.account === 'battle' && S.battlePortfolio ? S.battlePortfolio : S.account === 'fund' && S.fundPortfolio ? S.fundPortfolio : S.portfolio);
