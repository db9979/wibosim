// Soziales: Posteingang (In-App-Benachrichtigungen, optional E-Mail), Freunde/Folgen,
// öffentliche Profile und Kommentare zu Aktien und Gesetzesvorlagen (mit Moderation) sowie Clan-Pinnwände (nur Mitglieder).
import { ACHIEVEMENTS } from './achievements.js';
import { notify as mailNotify } from './mailer.js';
import { levelOf, TIERS } from './progress.js';
import { routeFor, anyChannel } from './notifyprefs.js';
import { addNote } from './eink/notes.js';
import { cleanText, uid } from './util.js';
import { lookCodeOf, showcaseOf } from './look.js';

const INBOX_MAX = 200;           // ältere, nicht markierte Meldungen fallen zuerst heraus
const INBOX_OPS = new Set(['read', 'unread', 'star', 'unstar', 'archive', 'unarchive', 'delete']);
const COMMENT_MAX = 280;

/** Kürzel aus der Aktion einer Meldung (Kursalarm) für den Ereignis-Sprung des Infomonitors (ab Firmware 1.4.0) */
const einkSym = (a) => (typeof a?.symbol === 'string' && /^[A-Z0-9.-]{1,16}$/.test(a.symbol) ? { sym: a.symbol } : null);

const FACTS_MAX = 8;
const TONES = new Set(['pos', 'neg']);
/**
 * Faktenzeilen einer Meldung („Ergebnis: Ja 58 % · Nein 42 %“, „Deine Stimme: Ja – richtig“). Eingabe: Liste aus
 * [Bezeichnung, Wert, Ton?] oder { k, v, tone? }; leere Einträge (null, false, ohne Wert) fallen weg, damit Aufrufer
 * Zeilen bedingt einfügen können. Ton „pos“/„neg“ färbt den Wert. Ergebnis: bereinigte Liste oder null.
 */
export function cleanFacts(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const f of list) {
    if (!f) continue;
    const [k, v, tone] = Array.isArray(f) ? f : [f.k, f.v, f.tone];
    const kk = cleanText(k, 40), vv = cleanText(v, 160);
    if (!kk || !vv) continue;
    out.push(TONES.has(tone) ? { k: kk, v: vv, tone } : { k: kk, v: vv });
    if (out.length >= FACTS_MAX) break;
  }
  return out.length ? out : null;
}

export class Social {
  constructor(g) {
    this.g = g;
    this.lastComment = new Map(); // pid -> ts
  }

  // ================================================================ Posteingang
  /** @param {string} pid @param {{kind:string, title:string, text?:string, email?:string, action?:any, facts?:Array}} n – facts: Faktenzeilen der Lesespalte (cleanFacts) */
  notify(pid, n) {
    const p = pid && this.g.players.get(pid);
    if (!p || p.banned) return false;
    if (n.email) mailNotify(p, n.email, n.title, [n.text ?? '', ...(cleanFacts(n.facts) ?? []).map((f) => `${f.k}: ${f.v}`)].filter(Boolean).join('\n'));
    const ch0 = routeFor(this.g, p, n);   // zentrale Prüfung der Benachrichtigungs-Einstellungen (notifyprefs.js)
    if (!anyChannel(ch0)) return false;
    const item = { id: uid(4), ts: Date.now(), kind: n.kind ?? 'info', title: cleanText(n.title, 120), text: cleanText(n.text, 500), action: n.action ?? null, read: false };
    const facts = cleanFacts(n.facts);
    if (facts) item.facts = facts;   // Faktenzeilen der Lesespalte (ältere Meldungen haben keine)
    // Schwall (Eröffnungsauktion, Handelsschluss): Push und Hinweis kommen gesammelt am Ende des Fensters (bundle.js)
    let ch = ch0;
    try { ch = this.g.bundle?.notice(p, n, item, ch0) ?? ch0; } catch (e) { console.warn('[sammelmeldung]', e.message); }
    if (ch.eink) { try { addNote(this.g, p, { kind: item.kind, cat: n.cat, title: item.title, text: item.text, ref: ch.inbox ? item.id : null, extra: einkSym(item.action) }); } catch (e) { console.warn('[infomonitor]', e.message); } }
    if (!ch.toast && !ch.inbox && !ch.push && !ch.taby) return true;   // nur für den Infomonitor
    if (ch.push) { try { this.g.webPush?.notice(p, item, ch)?.catch?.(() => {}); } catch (e) { console.warn('[push]', e.message); } }   // Team App: Web Push (webpush.js) – Weg „push“ aus den Einstellungen
    if (!ch.inbox) { if (!ch.bundled) this.g.sendTo(pid, { type: 'notice', item, ch }); return true; }   // nur Hinweis, nicht im Posteingang
    p.inbox ??= [];
    p.inbox.unshift(item);
    this.#trimInbox(p);
    this.g.markDirty(p);
    this.g.todo?.touch(pid);
    this.g.sendTo(pid, { type: 'inbox', item, unread: this.unread(p), ch });
    return true;
  }

  /** Sammelmeldung zugestellt (bundle.js) – Haken für Auswertungen, hier nichts zu tun */
  digest(p, item, ch) { void p; void item; void ch; }

  /** Höchstens INBOX_MAX Meldungen: zuerst die ältesten ohne Stern streichen */
  #trimInbox(p) {
    while (p.inbox.length > INBOX_MAX) {
      let i = p.inbox.length - 1;
      while (i >= 0 && p.inbox[i].star) i--;
      p.inbox.splice(i >= 0 ? i : p.inbox.length - 1, 1);
    }
  }

  unread(p) { return (p.inbox ?? []).filter((i) => !i.read && !i.arch).length; }

  inbox(p) { return { items: p.inbox ?? [], unread: this.unread(p) }; }

  /**
   * Posteingang bearbeiten wie im Mailprogramm.
   * @param {object} p @param {string[]} ids @param {'read'|'unread'|'star'|'unstar'|'archive'|'unarchive'|'delete'} op
   */
  inboxAct(p, ids, op) {
    if (!INBOX_OPS.has(op)) throw new Error('Unbekannte Aktion für den Posteingang');
    if (!Array.isArray(ids) || !ids.length) throw new Error('Keine Meldung ausgewählt');
    const set = new Set(ids.slice(0, INBOX_MAX).map(String));
    const hit = (p.inbox ?? []).filter((i) => set.has(i.id));
    if (!hit.length) throw new Error('Diese Meldungen gibt es nicht mehr');
    if (op === 'delete') p.inbox = p.inbox.filter((i) => !set.has(i.id));
    else {
      for (const i of hit) {
        if (op === 'read' || op === 'unread') i.read = op === 'read';
        else if (op === 'star' || op === 'unstar') { if (op === 'star') i.star = true; else delete i.star; }
        else if (op === 'archive') { i.arch = true; i.read = true; }   // Archiviertes gilt als gelesen
        else delete i.arch;
      }
    }
    this.g.markDirty(p);
    this.g.todo?.touch(p.id);
    return { ...this.inbox(p), n: hit.length };
  }

  markRead(p, ids) {
    const all = ids === 'all' || !Array.isArray(ids);
    for (const i of p.inbox ?? []) if (all || ids.includes(i.id)) i.read = true;
    this.g.markDirty(p);
    return this.inbox(p);
  }

  // ================================================================ Freunde
  follow(p, name) {
    const o = this.g.byName(name);
    if (!o || o.banned) throw new Error('Spieler nicht gefunden');
    if (o.id === p.id) throw new Error('Du kannst dir nicht selbst folgen');
    p.follows ??= [];
    if (!p.follows.includes(o.id)) {
      if (p.follows.length >= 100) throw new Error('Maximal 100 Freunde');
      p.follows.push(o.id);
      this.notify(o.id, { kind: 'social', title: `${p.name} folgt dir jetzt`, text: `Sieh dir das Profil an oder fordere ${p.name} direkt zum Battle heraus.`, action: { challenge: p.name, profile: p.name } });
    }
    this.g.markDirty(p);
    return this.friends(p);
  }

  unfollow(p, name) {
    const o = this.g.byName(name);
    p.follows = (p.follows ?? []).filter((id) => id !== o?.id);
    this.g.markDirty(p);
    return this.friends(p);
  }

  friends(p) {
    const g = this.g;
    return (p.follows ?? []).map((id) => g.players.get(id)).filter((o) => o && !o.banned).map((o) => ({
      name: o.name, online: g.isOnline(o.id), returnPct: (g.equity(o) / g.cfg.startCash - 1) * 100,
      elo: Math.round(o.elo), level: levelOf(o.xp ?? 0), inBattle: !!g.bat.active(o.id), lastSeen: o.lastSeen,
    }));
  }

  // ================================================================ Profile
  publicProfile(name, viewer) {
    const g = this.g;
    const o = g.byName(name);
    if (!o || o.banned) throw new Error('Spieler nicht gefunden');
    const eq = g.equity(o);
    const sectors = {};
    for (const [sym, pos] of Object.entries(o.positions)) {
      if (pos.qty <= 0) continue;
      const s = g.stocks.get(sym);
      sectors[s.sector] = (sectors[s.sector] ?? 0) + pos.qty * s.last;
    }
    const total = Object.values(sectors).reduce((a, b) => a + b, 0) || 1;
    return {
      name: o.name, joined: o.joined, online: g.isOnline(o.id), level: levelOf(o.xp ?? 0), xp: o.xp ?? 0,
      tier: TIERS[o.league?.tier ?? 0], tierIndex: o.league?.tier ?? 0, elo: Math.round(o.elo), battleStats: o.battleStats,
      look: lookCodeOf(o) || null, showcase: showcaseOf(o),   // Spielerfigur mit Banner und Vitrine (look.js)
      returnPct: (eq / g.cfg.startCash - 1) * 100, rank: g.prog.rankOf(o.id), trades: o.trades ?? 0,
      seasonsPlayed: o.seasonsPlayed, bestReturn: o.bestReturn ?? 0,
      // nur grobe Sektorgewichte – keine Positionen (kein Kopieren in Echtzeit)
      sectorMix: Object.fromEntries(Object.entries(sectors).map(([k, v]) => [k, Math.round((v / total) * 100)])),
      achievements: o.achievements.map((id) => ({ id, ...ACHIEVEMENTS[id] })).filter((a) => a.title),
      followers: [...g.players.values()].filter((x) => x.follows?.includes(o.id)).length,
      following: !!viewer?.follows?.includes(o.id), me: viewer?.id === o.id,
      lastRecap: o.recap ?? null,
      career: g.career?.publicView(o) ?? null,   // Karriere über alle Saisons (career.js)
      net: g.firm?.netBadges?.(o.id) ?? null,   // Abzeichen Wirtschaftsrat und Mentor (firmnet.js)
      rival: g.rivals?.info(o) ?? null,
      // Nachrichten: darf der Betrachter schreiben? (Begründung, falls nicht)
      dm: viewer && viewer.id !== o.id ? { can: g.msgs.canWrite(viewer, o), why: g.msgs.whyNot(viewer, o), blocked: !!viewer.blocks?.includes(o.id) } : null,
    };
  }

  // ================================================================ Kommentare
  #checkTarget(target, viewer) {
    const [kind, id] = String(target ?? '').split(':');
    if (kind === 'stock' && this.g.stocks.has(id)) return `stock:${id}`;
    if (kind === 'bill' && /^[\w-]{1,40}$/.test(id ?? '')) return `bill:${id}`;
    if (kind === 'clan' && this.g.clubs?.get(id)) {
      if (!viewer || !this.g.clubs.isMember(viewer.id, id)) throw new Error('Die Clan-Pinnwand ist nur für Mitglieder');
      return `clan:${id}`;
    }
    throw new Error('Ungültiges Kommentarziel');
  }

  comments(target, viewer = null) {
    return this.g.store.comments(this.#checkTarget(target, viewer), 50);
  }

  postComment(p, target, text) {
    target = this.#checkTarget(target, p);
    if (p.mutedUntil && p.mutedUntil > Date.now()) throw new Error(`Du bist bis ${new Date(p.mutedUntil).toLocaleString('de-DE')} stummgeschaltet`);
    const t = typeof text === 'string' ? cleanText(text, COMMENT_MAX) : '';   // kein „[object Object]“ aus Nicht-Text
    if (t.length < 2) throw new Error('Kommentar ist zu kurz');
    const last = this.lastComment.get(p.id) ?? 0;
    if (Date.now() - last < 10_000) throw new Error('Bitte warte kurz vor dem nächsten Kommentar');
    this.lastComment.set(p.id, Date.now());
    const c = { target, ts: Date.now(), player: p.id, name: p.name, text: t };
    c.id = this.g.store.addComment(c);
    if (target.startsWith('clan:')) for (const m of this.g.clubs.get(target.slice(5)).members) this.g.sendTo(m.id, { type: 'comment', comment: c });
    else this.g.broadcast({ type: 'comment', comment: c });
    this.g.prog.event(p, 'comment');
    return c;
  }
}
