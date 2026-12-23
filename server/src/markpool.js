// Logo-Pool für Börsenneulinge: jede neue Firma bekommt beim Börsengang eine freie Bildmarke ihrer Branche
// (public/js/logopool.js – dieselbe Quelle wie im Client). Keine zwei aktiven Firmen tragen dieselbe Marke.
// Geht eine Firma von der Börse (Insolvenz, Übernahme), wird ihre Marke frei – aber erst nach einer Sperrzeit
// (Standard: eine Saison in Handelstagen), damit niemand eine alte Firma mit einer neuen verwechselt.
// Ist der Pool einer Branche leer, zeichnet der Client ein Generator-Logo (Branchenfarbe, Symbol, Monogramm).
// Die festen Startfirmen behalten ihre handgezeichneten Marken (logos.js) und tauchen hier nicht auf.
import { POOL_KEYS, POOL_SECTOR, isPoolKey } from '../public/js/logopool.js';
import { SECTORS } from './world.js';
import { seasonTradingDays } from './game/consts.js';

/** Deterministischer Hash (FNV-1a) – die Auswahl ist reproduzierbar, aber gut gestreut */
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export class MarkPool {
  constructor(g, saved) {
    this.g = g;
    const s = saved ?? {};
    /** Symbol → Schlüssel */
    this.bySym = { ...(s.bySym ?? {}) };
    /** Schlüssel → Handelstag, ab dem die Marke wieder vergeben werden darf */
    this.locked = { ...(s.locked ?? {}) };
    /** Schlüssel → Symbol der letzten Firma (für die Admin-Übersicht) */
    this.last = { ...(s.last ?? {}) };
    // ältere Stände (ohne v) zählten die Saison der Sperre in Kalendertagen: um den Unterschied kürzen
    const cfg = g.cfg ?? {}, extra = saved && !s.v && !(Number(cfg.markLockDays) > 0) ? Math.max(0, (Number(cfg.seasonDays) || 0) - seasonTradingDays(cfg)) : 0;
    if (extra) for (const k of Object.keys(this.locked)) this.locked[k] -= extra;
    // unbekannte Schlüssel (z. B. aus einer neueren Version) nicht weiterführen
    for (const [sym, k] of Object.entries(this.bySym)) if (!isPoolKey(k)) delete this.bySym[sym];
  }
  snapshot() { return { bySym: this.bySym, locked: this.locked, last: this.last, v: 2 }; }

  /** Sperrzeit in Handelstagen (0 in den Einstellungen = eine Saison) */
  get lockDays() { const c = this.g.cfg; return Math.max(0, Math.round(Number(c.markLockDays) || seasonTradingDays(c))); }
  get day() { return this.g.day ?? 0; }

  /** Schlüssel → Symbol, das die Marke gerade trägt */
  #owners() { const o = {}; for (const [sym, k] of Object.entries(this.bySym)) o[k] = sym; return o; }
  /** Ist die Marke frei (nicht vergeben und nicht mehr gesperrt)? */
  isFree(key, owners = this.#owners()) { return isPoolKey(key) && !owners[key] && (this.locked[key] ?? 0) <= this.day; }
  /** Freie Marken einer Branche */
  free(sector) { const o = this.#owners(); return (POOL_KEYS[sector] ?? []).filter((k) => this.isFree(k, o)); }

  /** Marke des Symbols (oder null) */
  of(symbol) { return this.bySym[symbol] ?? null; }

  /**
   * Freie Marke der Branche vergeben (bereits zugeordnet → dieselbe). Pool leer → null (Generator-Logo im Client).
   * Die Auswahl hängt nur von Symbol und freien Marken ab – reproduzierbar, aber nicht immer die erste.
   */
  assign(symbol, sector) {
    if (!symbol) return null;
    if (this.bySym[symbol]) return this.bySym[symbol];
    const free = this.free(sector);
    if (!free.length) return null;
    const key = free[hash(`${symbol}|${sector}`) % free.length];
    this.bySym[symbol] = key;
    delete this.locked[key];
    this.g.metaDirty = true;
    return key;
  }

  /** Gewählte freie Marke vergeben (Spielerfirma: der Gründer sucht sein Logo aus dem Pool aus) */
  claim(symbol, key) {
    if (!symbol) return null;
    if (this.bySym[symbol] === key) return key;
    if (!this.isFree(key)) throw new Error('Dieses Logo ist vergeben oder noch gesperrt');
    this.bySym[symbol] = key;
    delete this.locked[key];
    this.g.metaDirty = true;
    return key;
  }

  /**
   * Marke freigeben (Rückzug von der Börse). Sie ist erst nach der Sperrzeit wieder vergebbar.
   * immediate: sofort frei (z. B. abgesagter Börsengang – die Marke war nie im Handel zu sehen).
   */
  release(symbol, { immediate = false } = {}) {
    const key = this.bySym[symbol];
    if (!key) return null;
    delete this.bySym[symbol];
    this.last[key] = symbol;
    if (immediate) delete this.locked[key]; else this.locked[key] = this.day + this.lockDays;
    this.g.metaDirty = true;
    return key;
  }

  /**
   * Admin: einem Börsenneuling eine andere freie Marke geben (beliebige Branche). Die bisherige Marke ist sofort
   * wieder frei – sie war ja nur kurz zu sehen und die Spielleitung korrigiert damit eine Zuordnung.
   */
  reassign(symbol, key) {
    const s = this.g.stocks.get(symbol);
    if (!s || s.kind !== 'stock' || !s.ipo) throw new Error('Nur Börsenneulinge bekommen Marken aus dem Pool');
    if (s.delisted) throw new Error('Die Aktie ist nicht mehr gelistet');
    if (!isPoolKey(key)) throw new Error('Unbekannte Marke');
    if (this.bySym[symbol] === key) return key;
    if (!this.isFree(key)) throw new Error('Diese Marke ist vergeben oder noch gesperrt');
    const old = this.bySym[symbol];
    if (old) { delete this.bySym[symbol]; this.last[old] = symbol; delete this.locked[old]; }
    this.bySym[symbol] = key;
    delete this.locked[key];
    this.g.metaDirty = true;
    return key;
  }

  /**
   * Alte Spielstände: gelistete Börsenneulinge ohne Marke bekommen einmalig eine. Feste Startfirmen (ohne s.ipo)
   * behalten ihre handgezeichnete Marke; Marken von Symbolen, die es nicht mehr gibt, werden frei.
   */
  migrate() {
    let n = 0;
    for (const [sym, k] of Object.entries(this.bySym)) {
      const s = this.g.stocks.get(sym);
      if (!s && !this.g.ipo?.pending?.some((x) => x.symbol === sym && x.status === 'signup') && !this.g.spinoff?.reservedSymbols?.().includes(sym) && !this.g.firm?.reservedSymbols?.().includes(sym)) { delete this.bySym[sym]; this.last[k] = sym; this.g.metaDirty = true; }
      // von der Börse genommen, Marke aber noch nicht freigegeben: Sperrzeit ab dem Rückzug
      else if (s?.delisted) { this.release(sym); this.locked[k] = Math.max(this.day, (s.delisted.day ?? this.day) + this.lockDays); }
    }
    const ipos = [...this.g.stocks.values()].filter((s) => s.kind === 'stock' && s.ipo && !s.delisted).sort((a, b) => (a.ipo.day ?? 0) - (b.ipo.day ?? 0));
    for (const s of ipos) if (!this.bySym[s.symbol] && this.assign(s.symbol, s.sector)) n++;
    return n;
  }

  /** Übersicht für den Admin: alle Pool-Marken mit Status, dazu die Börsenneulinge mit ihrer Marke */
  view() {
    const owners = this.#owners();
    const name = (sym) => this.g.stocks.get(sym)?.name ?? this.g.ipo?.pending?.find((x) => x.symbol === sym)?.name ?? this.g.spinoff?.pending?.find((x) => x.symbol === sym)?.name ?? this.g.firm?.bySymbol?.(sym)?.name ?? sym;
    const pool = Object.keys(POOL_SECTOR).map((key) => {
      const sym = owners[key];
      const until = this.locked[key] ?? 0;
      return {
        key, sector: POOL_SECTOR[key],
        status: sym ? 'used' : until > this.day ? 'locked' : 'free',
        symbol: sym ?? null, name: sym ? name(sym) : null,
        until: !sym && until > this.day ? until : null, last: this.last[key] ?? null, lastName: this.last[key] ? name(this.last[key]) : null,
      };
    });
    const firms = [...this.g.stocks.values()].filter((s) => s.kind === 'stock' && s.ipo && !s.delisted)
      .map((s) => ({ symbol: s.symbol, name: s.name, sector: s.sector, sectorName: SECTORS[s.sector]?.name ?? s.sector, mark: this.bySym[s.symbol] ?? null, day: s.ipo.day ?? null }))
      .sort((a, b) => (b.day ?? 0) - (a.day ?? 0));
    const sectors = Object.fromEntries(Object.entries(POOL_KEYS).map(([k, keys]) => [k, { name: SECTORS[k]?.name ?? k, total: keys.length, free: keys.filter((x) => this.isFree(x, owners)).length }]));
    return { day: this.day, lockDays: this.lockDays, pool, firms, sectors };
  }
}
