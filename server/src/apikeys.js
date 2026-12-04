// Zugangsschlüssel für KI-Agenten (MCP-Schnittstelle, mcp.js). Jeder Spieler kann bis zu fünf Schlüssel anlegen,
// jeweils „Nur lesen“ oder „Lesen + Handeln“. Der Schlüssel wird genau einmal im Klartext ausgegeben; gespeichert
// wird nur sein SHA-256-Hash (wie bei den Sitzungen in auth.js). Nutzungszähler werden gesammelt und höchstens
// alle 30 Sekunden geschrieben (schont die SD-Karte des Raspberry Pi).
import { randomBytes } from 'node:crypto';
import { tokenHash } from './auth.js';
import { cleanText, uid } from './util.js';

export const KEY_PREFIX = 'wbs_';
/** Form eines Schlüssels: Präfix + 40 Zeichen base64url. Sitzungstokens (64 Hex-Zeichen) passen nie dazu. */
export const KEY_RE = /^wbs_[A-Za-z0-9_-]{40}$/;
export const MAX_KEYS = 5;
export const SCOPES = { read: 'Nur lesen', trade: 'Lesen + Handeln' };
const PURGE_AFTER = 90 * 86_400_000;     // widerrufene Schlüssel bleiben 90 Tage zur Nachvollziehbarkeit stehen

export class ApiKeys {
  /** @param {import('./store.js').Store} store */
  constructor(store, { now = () => Date.now() } = {}) {
    this.store = store;
    this.now = now;
    this.reload();
  }

  /** aus der Datenbank laden (beim Start und nach dem Wiederherstellen einer Sicherung) */
  reload() {
    this.dirty = new Set();
    try { this.store.apiKeyPurge(this.now() - PURGE_AFTER); } catch { /* egal */ }
    /** @type {Map<string, any>} */
    this.byId = new Map(this.store.apiKeys().map((k) => [k.id, k]));
    this.byHash = new Map([...this.byId.values()].filter((k) => !k.revoked).map((k) => [k.hash, k]));
  }

  active(pid) { return [...this.byId.values()].filter((k) => k.player === pid && !k.revoked).sort((a, b) => b.created - a.created); }

  /** Ansicht für Spieler und Admin – nie mit Hash */
  view(k) {
    return { id: k.id, name: k.name, scope: k.scope, scopeLabel: SCOPES[k.scope] ?? k.scope, prefix: k.prefix, created: k.created, lastUsed: k.lastUsed, calls: k.calls, orders: k.orders, revoked: k.revoked };
  }

  /** @returns {{key: string, view: any}} key = Klartext, wird nur dieses eine Mal herausgegeben */
  create(p, { name, scope } = {}) {
    if (!p) throw new Error('Bitte anmelden');
    if (p.rival) throw new Error('Nicht möglich für computergesteuerte Rivalen');
    if (!Object.hasOwn(SCOPES, String(scope))) throw new Error('Bitte einen Umfang wählen: „Nur lesen“ oder „Lesen + Handeln“');
    const n = cleanText(name, 40);
    if (n.length < 2) throw new Error('Bitte dem Schlüssel einen Namen geben (2–40 Zeichen), z. B. „Claude Code“');
    if (this.active(p.id).length >= MAX_KEYS) throw new Error(`Höchstens ${MAX_KEYS} Schlüssel je Spieler – bitte erst einen widerrufen`);
    const key = KEY_PREFIX + randomBytes(30).toString('base64url');
    const k = { id: `k_${uid(8)}`, player: p.id, hash: tokenHash(key), name: n, scope: String(scope), prefix: key.slice(0, 8), created: this.now(), lastUsed: null, calls: 0, orders: 0, seasonUsed: null, revoked: null };
    this.store.apiKeyInsert(k);
    this.byId.set(k.id, k);
    this.byHash.set(k.hash, k);
    return { key, view: this.view(k) };
  }

  /** Schlüssel widerrufen; pid = null: durch die Spielleitung (beliebiger Spieler) */
  revoke(pid, id) {
    const k = this.byId.get(String(id ?? ''));
    if (!k || k.revoked || (pid !== null && k.player !== pid)) throw new Error('Schlüssel nicht gefunden');
    k.revoked = this.now();
    this.flushOne(k);
    this.store.apiKeyRevoke(k.id, k.revoked);
    this.byHash.delete(k.hash);
    return this.view(k);
  }

  /** Schlüssel aus dem Bearer-Token: nur gültige Form, nur nicht widerrufen */
  verify(token) {
    if (typeof token !== 'string' || !KEY_RE.test(token)) return null;
    return this.byHash.get(tokenHash(token)) ?? null;
  }

  /** Nutzung zählen (Aufruf bzw. Order), Saison der letzten Nutzung merken */
  touch(k, { order = false, season = null } = {}) {
    k.lastUsed = this.now();
    k.calls++;
    if (order) k.orders++;
    if (season !== null) k.seasonUsed = season;
    this.dirty.add(k.id);
  }

  flushOne(k) { if (this.dirty.delete(k.id)) this.store.apiKeyUsage(k); }
  flush() { for (const id of [...this.dirty]) { const k = this.byId.get(id); if (k) this.flushOne(k); else this.dirty.delete(id); } }

  /** Kennzeichen „Agent“: aktiver Handelsschlüssel, der in dieser Saison benutzt wurde */
  agentActive(pid, season) {
    for (const k of this.byId.values()) if (k.player === pid && !k.revoked && k.scope === 'trade' && k.seasonUsed === season) return true;
    return false;
  }

  /** Admin-Übersicht: alle aktiven Schlüssel mit Spielername */
  adminList(players) {
    return [...this.byId.values()].filter((k) => !k.revoked && players.has(k.player))
      .map((k) => ({ ...this.view(k), player: players.get(k.player).name, playerId: k.player, banned: !!players.get(k.player).banned }))
      .sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || b.created - a.created);
  }
}
