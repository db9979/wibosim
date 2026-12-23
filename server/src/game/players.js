// Spielerdaten: fehlende Felder älterer Spielstände ergänzen und frisches Depot (Saisonstart, Zurücksetzen).
import { freshTax } from '../tax.js';

export function migratePlayer(g, p) {
  p.compliance ??= { cases: 0, warnings: 0, fines: 0, finedTotal: 0 };
  p.dividendCount ??= 0;
  p.votes ??= 0;
  p.notify ??= {};
  for (const [k, v] of Object.entries({ battle: true, season: true, achievements: false, margin: true, morning: false, daily: false, messages: true, paper: false, watch: false })) p.notify[k] ??= v;
  p.battleStats ??= { w: 0, l: 0, d: 0 };
  p.achievements ??= [];
  p.elo ??= 1000;
  p.inbox ??= [];
  p.follows ??= [];
  p.ips ??= [];
  p.novice ??= true;
  p.party ??= null;
  p.cpiStart ??= g.macro?.cpi ?? 1;   // Preisindex beim Start des Depots (kaufkraft.js); ältere Stände: Stand der Migration
  p.cashDays ??= 0;
  delete p.token;
  g.prog.initPlayer(p);
}

export function freshAccount(g) {
  const c = g.cfg.startCash;
  return {
    cash: c, positions: {}, realized: 0, fees: 0, trades: 0, peakEquity: c, wasDown20: false, locked: false,
    recalls: [], borrowAccrued: 0, intAcc: 0, intDebAcc: 0, intEarned: 0, intPaid: 0, derivs: {}, dayStartEquity: c, weekStartEquity: c, eqHist: [], exHist: [], exPrev: null, marginWarned: false, dayStats: null,
    tax: freshTax(), stakes: {}, seasonOrders: 0, seasonTrack: null, seasonAch: null,   // Steuerjahr = Saison; gemeldete Beteiligungsschwellen
    cpiStart: g.macro?.cpi ?? 1, cashDays: 0,   // Preisindex beim Start (reale Rendite) und Schlüsse in Folge mit viel Bargeld (kaufkraft.js)
  };
}
