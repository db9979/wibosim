// Spielersuche und Vorschläge für Namensfelder (Clan-Einladung, Battle-Herausforderung, neue Nachricht, Freunde,
// Profil öffnen): GET /api/players/search?q=&for=clan|battle|dm|friend|profile.
//
// - Mit q (mindestens 2 Zeichen): Präfix-/Teilwort-Suche ohne Rücksicht auf Groß/Klein, höchstens LIMIT Treffer.
// - Ohne q: Vorschläge passend zum Zweck (Clan: aktive Spieler ohne Clan auf ähnlichem Niveau; Battle: Freunde,
//   frühere Gegner, ähnliche Elo; Nachricht: Freunde, Clan, letzte Kontakte; Freunde: Clan-Mitglieder, häufige Gegner).
// - Nie dabei: man selbst, gesperrte und gelöschte Konten, Spieler, die man blockiert hat oder die einen blockiert
//   haben; Rivalen (KI) nur, wo der Zweck sie zulässt (Battle, Freunde, Profil – nicht Clan und Nachricht).
// - Antwort nur mit öffentlichen Angaben: Name, Level, Liga, grob „zuletzt aktiv“, Clan-Kürzel, eigenes Bild ja/nein,
//   Grund des Vorschlags. Gegen das Abgrasen aller Namen: Mindestlänge, Trefferzahl und Drosselung je Spieler.
import { levelOf, TIERS } from './progress.js';

export const PURPOSES = ['clan', 'battle', 'dm', 'friend', 'profile'];
export const LIMIT = 8;          // Treffer je Anfrage
export const MIN_Q = 2;          // Mindestlänge der freien Suche
const Q_MAX = 20;                // Spielernamen sind höchstens 20 Zeichen lang
const DAY = 86_400_000;
const ACTIVE_MS = 14 * DAY;      // „aktiv“ für Vorschläge
// Drosselung je Spieler (zusätzlich zur Grenze je Anschluss in der Route): kurzes und langes Fenster
export const THROTTLE = { perMin: 40, perHour: 400 };

/** Grobe Angabe „zuletzt aktiv“ – keine genaue Uhrzeit */
export function seenBucket(online, ts, now = Date.now()) {
  if (online) return 'online';
  if (!ts) return null;
  const d = now - ts;
  if (d < DAY) return 'heute';
  if (d < 7 * DAY) return 'diese Woche';
  if (d < 30 * DAY) return 'diesen Monat';
  return 'länger her';
}

export class PlayerSearch {
  /** @param {any} g Spiel */
  constructor(g) {
    this.g = g;
    this.hits = new Map();   // pid → Zeitstempel der letzten Anfragen (höchstens perHour)
    this.stats = { search: 0, suggest: 0, throttled: 0 };
  }

  /** Drosselung je Spieler; wirft bei Überschreitung */
  #throttle(p) {
    const now = Date.now();
    const h = (this.hits.get(p.id) ?? []).filter((t) => now - t < 3_600_000);
    const lastMin = h.filter((t) => now - t < 60_000).length;
    if (lastMin >= THROTTLE.perMin || h.length >= THROTTLE.perHour) {
      this.hits.set(p.id, h);
      this.stats.throttled++;
      const e = new Error('Zu viele Suchanfragen – bitte kurz warten');
      e.status = 429;
      throw e;
    }
    h.push(now);
    this.hits.set(p.id, h);
  }

  /** Alte Zähler aufräumen (stündlich) */
  cleanup() {
    const now = Date.now();
    for (const [k, h] of this.hits) if (!h.some((t) => now - t < 3_600_000)) this.hits.delete(k);
  }

  /**
   * Suche oder Vorschläge.
   * @param {any} p anfragender Spieler @param {{q?: string, for?: string}} o
   * @returns {{q: string, for: string, mode: 'search'|'suggest', players: any[]}}
   */
  search(p, { q = '', for: purpose = 'profile' } = {}) {
    const why = PURPOSES.includes(purpose) ? purpose : null;
    if (!why) throw new Error('Unbekannter Zweck der Suche');
    const query = String(q ?? '').normalize('NFC').trim().slice(0, Q_MAX + 10);
    if (query && query.length < MIN_Q) throw new Error(`Bitte mindestens ${MIN_Q} Zeichen eingeben`);
    if (query.length > Q_MAX) throw new Error('Suchbegriff zu lang');
    this.#throttle(p);
    const ctx = this.#ctx(p, why);
    if (query) { this.stats.search++; return { q: query, for: why, mode: 'search', players: this.#find(ctx, query) }; }
    this.stats.suggest++;
    return { q: '', for: why, mode: 'suggest', players: this.#suggest(ctx) };
  }

  // ---------------------------------------------------------------- Grundlagen
  /** Gemeinsame Daten einer Anfrage: Clan-Kürzel, Bilder, Freunde, Gegner … */
  #ctx(p, why) {
    const g = this.g;
    const tagOf = new Map();
    const myClub = g.clubs?.clubOf(p.id) ?? null;
    for (const c of g.clubs?.clubs?.values() ?? []) for (const m of c.members) tagOf.set(m.id, c.tag);
    let av = {};
    try { av = g.images?.publicMap()?.av ?? {}; } catch { /* ohne Bilder */ }
    return { p, why, now: Date.now(), tagOf, myClub, av, follows: new Set(p.follows ?? []) };
  }

  /** Darf `o` für diesen Zweck überhaupt erscheinen? */
  #visible(ctx, o) {
    const { p, why } = ctx;
    if (!o || o.id === p.id || o.banned || o.deleted) return false;
    if (o.rival && (why === 'clan' || why === 'dm')) return false;   // Rivalen treten keinem Clan bei und lesen keine Nachrichten
    if (p.blocks?.includes(o.id) || o.blocks?.includes(p.id)) return false;
    return true;
  }

  /** Spricht für diesen Zweck etwas gegen den Spieler? (Eintrag bleibt sichtbar, aber nicht wählbar) */
  #block(ctx, o) {
    const g = this.g, { p, why, tagOf, myClub } = ctx;
    if (why === 'clan') {
      if (tagOf.has(o.id)) return myClub && myClub.members.some((m) => m.id === o.id) ? 'schon in deinem Clan' : 'schon in einem Clan';
      if (myClub?.invites?.some((i) => i.pid === o.id)) return 'bereits eingeladen';
    } else if (why === 'battle') {
      if (g.bat?.active?.(o.id)) return 'gerade im Battle';
    } else if (why === 'dm') {
      const w = g.msgs?.whyNot?.(p, o);
      if (w) return /nur Nachrichten von Freunden/.test(w) ? 'nimmt nur Nachrichten von Freunden an' : 'nimmt keine Nachrichten an';
    } else if (why === 'friend') {
      if (ctx.follows.has(o.id)) return 'du folgst bereits';
    }
    return null;
  }

  #view(ctx, o, reason = null) {
    const online = !o.rival && !!this.g.isOnline?.(o.id);
    const note = this.#block(ctx, o);
    return {
      name: o.name, level: levelOf(o.xp ?? 0), tier: TIERS[o.league?.tier ?? 0] ?? TIERS[0],
      online, seen: o.rival ? null : seenBucket(online, o.lastSeen, ctx.now),
      clan: ctx.tagOf.get(o.id) ?? null, av: !!ctx.av[o.name], rival: !!o.rival,
      reason, ok: !note, note,
    };
  }

  #active(ctx, o) { return !!this.g.isOnline?.(o.id) || (o.lastSeen ?? 0) > ctx.now - ACTIVE_MS; }

  // ---------------------------------------------------------------- Suche
  #find(ctx, query) {
    const q = query.toLowerCase();
    const out = [];
    for (const o of this.g.players.values()) {
      if (!this.#visible(ctx, o)) continue;
      const n = o.name.toLowerCase();
      let rank;
      if (n === q) rank = 0;
      else if (n.startsWith(q)) rank = 1;
      else if (n.split(/[\s_.\-]+/).some((w) => w.startsWith(q))) rank = 2;   // Teilwort, z. B. „reiter“ in „Bullen_Reiter“
      else if (n.includes(q)) rank = 3;
      else continue;
      out.push({ o, rank, ok: !this.#block(ctx, o), on: this.g.isOnline?.(o.id) ? 1 : 0, seen: o.lastSeen ?? 0 });
    }
    out.sort((a, b) => a.rank - b.rank || (b.ok - a.ok) || (b.on - a.on) || (b.seen - a.seen) || a.o.name.localeCompare(b.o.name, 'de'));
    return out.slice(0, LIMIT).map((x) => this.#view(ctx, x.o, this.#reasons(ctx, x.o)[0] ?? null));
  }

  /** Bekannte Bezüge zum Spieler – auch als Hinweis in Suchtreffern */
  #reasons(ctx, o) {
    const r = [];
    if (ctx.follows.has(o.id)) r.push('Freund');
    if (ctx.myClub?.members.some((m) => m.id === o.id)) r.push('dein Clan');
    return r;
  }

  // ---------------------------------------------------------------- Vorschläge
  #suggest(ctx) {
    const g = this.g, { p, why } = ctx;
    const cand = new Map();   // id → {o, score, reasons:Set}
    const add = (o, score, reason) => {
      if (!this.#visible(ctx, o)) return;
      const c = cand.get(o.id) ?? { o, score: 0, reasons: [] };
      c.score += score;
      if (reason && !c.reasons.includes(reason)) c.reasons.push(reason);
      cand.set(o.id, c);
    };
    const myLevel = levelOf(p.xp ?? 0), myElo = Number(p.elo) || 1000;
    const others = [...g.players.values()].filter((o) => this.#visible(ctx, o));
    const opp = this.#opponents(p);

    if (why === 'clan') {
      for (const o of others) {
        if (o.rival || ctx.tagOf.has(o.id) || !this.#active(ctx, o)) continue;
        if (ctx.myClub?.invites?.some((i) => i.pid === o.id)) continue;
        // Grund in der Reihenfolge des Gewichts: der erste ist der angezeigte
        const dl = Math.abs(levelOf(o.xp ?? 0) - myLevel);
        if (ctx.follows.has(o.id)) add(o, 2, 'Freund');
        if (g.isOnline?.(o.id)) add(o, 1.5, 'online');
        if (dl <= 3) add(o, 1, 'ähnliches Niveau');
        add(o, 3 - Math.min(3, dl / 3), 'ohne Clan');
      }
    } else if (why === 'battle') {
      for (const id of ctx.follows) add(g.players.get(id), 5, 'Freund');
      for (const [id, n] of opp) add(g.players.get(id), 2 + Math.min(3, n), 'früherer Gegner');
      for (const o of others) {
        const de = Math.abs((Number(o.elo) || 1000) - myElo);
        if (!o.rival && g.isOnline?.(o.id)) add(o, 1.5, 'online');
        if (de <= 120 && (o.rival || this.#active(ctx, o))) add(o, 2 - de / 120, 'ähnliche Elo');
      }
    } else if (why === 'dm') {
      for (const id of ctx.follows) add(g.players.get(id), 4, 'Freund');
      for (const m of ctx.myClub?.members ?? []) add(g.players.get(m.id), 3, 'dein Clan');
      try {
        let i = 0;
        for (const r of g.store.dmConvs(p.id)) {
          const id = r.sender === p.id ? r.recipient : r.sender;
          add(g.players.get(id), 3.5 - Math.min(2.5, i++ * 0.5), 'letzter Kontakt');
          if (i >= 10) break;
        }
      } catch { /* ohne Verlauf */ }
    } else if (why === 'friend') {
      for (const m of ctx.myClub?.members ?? []) add(g.players.get(m.id), 4, 'dein Clan');
      // wiederholte Gegner (ab 2 Battles) vor Clan-Mitgliedern (4), ein einzelnes Battle (3,5) dahinter – kein Gleichstand
      for (const [id, n] of opp) add(g.players.get(id), 2.5 + Math.min(4, n), n > 1 ? 'häufiger Gegner' : 'früherer Gegner');
      for (const o of others) {
        if (o.rival || !this.#active(ctx, o) || ctx.follows.has(o.id)) continue;
        if (Math.abs(levelOf(o.xp ?? 0) - myLevel) <= 2) add(o, 1, 'ähnliches Niveau');
        if (g.isOnline?.(o.id)) add(o, 0.8, 'online');
      }
      for (const id of ctx.follows) cand.delete(id);   // wem man schon folgt, braucht keinen Vorschlag
    } else {   // profile
      for (const id of ctx.follows) add(g.players.get(id), 2, 'Freund');
      for (const o of others) {
        if (o.rival) continue;
        if (g.isOnline?.(o.id)) add(o, 2, 'online');
        else if (this.#active(ctx, o) && Math.abs(levelOf(o.xp ?? 0) - myLevel) <= 2) add(o, 1, 'ähnliches Niveau');
      }
    }
    const list = [...cand.values()].map((c) => ({ ...c, ok: !this.#block(ctx, c.o) }));
    // Nicht wählbare Vorschläge (schon im Clan, nimmt keine Nachrichten …) gehören nicht in die Vorschläge
    return list.filter((c) => c.ok)
      .sort((a, b) => b.score - a.score || (b.o.lastSeen ?? 0) - (a.o.lastSeen ?? 0) || a.o.name.localeCompare(b.o.name, 'de'))
      .slice(0, LIMIT).map((c) => this.#view(ctx, c.o, c.reasons[0] ?? null));
  }

  /** Frühere Battle-Gegner: id → Anzahl gemeinsamer Battles */
  #opponents(p) {
    const n = new Map();
    for (const b of this.g.bat?.list ?? []) {   // laufende und beendete Battles
      let o = null;
      if (b.a === p.id) o = b.b; else if (b.b === p.id) o = b.a;
      if (o && this.g.players.has(o)) n.set(o, (n.get(o) ?? 0) + 1);
    }
    return n;
  }
}
