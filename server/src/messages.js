// Nachrichten zwischen Spielern – wie E-Mail, aber nur im Spiel.
// Wer schreiben darf, bestimmt der Empfänger: alle, nur Freunde & Clan (Voreinstellung) oder niemand.
// Antworten auf eine selbst begonnene Unterhaltung sind immer erlaubt. Schutz: Blockieren, Melden (Admin prüft),
// keine Links, Mengenbegrenzung, Stummschaltung gilt auch hier. Texte liegen in der Datenbank (Tabelle dms),
// am Spieler nur der eigene Zustand je Unterhaltung (gelesen bis, Stern, Archiv, ausgeblendet bis).
import { notify as mailNotify } from './mailer.js';
import { cleanText } from './util.js';

export const DM_MAX = 1000;
export const DM_POLICIES = ['all', 'friends', 'none'];
const DAY = 86_400_000;
const NEW_CONVS_PER_DAY = 10;
const MSGS_PER_DAY = 150;
const MIN_GAP_MS = 2000;
const BLOCK_MAX = 200;
export const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(?:de|com|net|org|io|eu|info|biz|ru|cn|xyz|app|me|ly|gg|to|co)\b)/i;
const OPS = new Set(['read', 'unread', 'star', 'unstar', 'archive', 'unarchive', 'delete']);

export const convOf = (a, b) => [a, b].sort().join('|');

export class Messages {
  constructor(g) {
    this.g = g;
    this.lastSent = new Map();   // pid → ts (nur im Speicher)
  }

  policy(p) { return DM_POLICIES.includes(p.dmPolicy) ? p.dmPolicy : 'friends'; }
  #state(p, otherId) { p.dm ??= {}; return (p.dm[otherId] ??= {}); }
  #other(p, name) {
    const o = this.g.byName(String(name ?? '').trim());
    if (!o || o.banned) throw new Error('Diesen Spieler gibt es nicht');
    if (o.id === p.id) throw new Error('Du kannst dir nicht selbst schreiben');
    return o;
  }
  #nameOf(id) { return this.g.players.get(id)?.name ?? 'Gelöschtes Konto'; }

  /** Sind die beiden befreundet (Empfänger folgt dem Absender) oder im selben Clan? */
  #close(to, from) {
    if (to.follows?.includes(from.id)) return true;
    const c = this.g.clubs?.clubOf(to.id);
    return !!c && c.members.some((m) => m.id === from.id);
  }

  /** Warum `from` an `to` nicht schreiben darf – oder null */
  whyNot(from, to) {
    if (to.rival) return 'Computergesteuerte Rivalen lesen keine Nachrichten';
    if (to.blocks?.includes(from.id)) return `${to.name} nimmt keine Nachrichten von dir an`;
    if (from.blocks?.includes(to.id)) return `Du hast ${to.name} blockiert – heb die Blockierung erst auf`;
    if (this.g.store.dmHasSent(convOf(from.id, to.id), to.id)) return null;   // Antwort in einer Unterhaltung, die der andere begonnen hat
    const pol = this.policy(to);
    if (pol === 'all') return null;
    if (pol === 'friends' && this.#close(to, from)) return null;
    return pol === 'none' ? `${to.name} nimmt keine Nachrichten an` : `${to.name} nimmt nur Nachrichten von Freunden und aus dem eigenen Clan an`;
  }

  canWrite(from, to) { return !this.whyNot(from, to); }

  send(p, { to, text } = {}) {
    if (p.banned) throw new Error('Dein Konto ist gesperrt');
    if (p.mutedUntil && p.mutedUntil > Date.now()) throw new Error(`Du bist bis ${new Date(p.mutedUntil).toLocaleString('de-DE')} stummgeschaltet`);
    const o = this.#other(p, to);
    const why = this.whyNot(p, o);
    if (why) throw new Error(why);
    const t = cleanText((typeof text === 'string' ? text : '').replace(/\r\n?/g, '\n').replace(/\n/g, '\u2028'), DM_MAX).replace(/\u2028/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!t) throw new Error('Die Nachricht ist leer');
    if (LINK_RE.test(t)) throw new Error('Links und Webadressen sind in Nachrichten nicht erlaubt');
    const now = Date.now();
    if (now - (this.lastSent.get(p.id) ?? 0) < MIN_GAP_MS) throw new Error('Bitte einen Moment warten');
    const store = this.g.store, conv = convOf(p.id, o.id);
    if (store.dmCountSince(p.id, now - DAY) >= MSGS_PER_DAY) throw new Error(`Höchstens ${MSGS_PER_DAY} Nachrichten pro Tag`);
    const fresh = !store.dmThread(conv, 0, 1).length;
    if (fresh && store.dmConvsStartedSince(p.id, now - DAY) >= NEW_CONVS_PER_DAY) throw new Error(`Höchstens ${NEW_CONVS_PER_DAY} neue Unterhaltungen pro Tag`);
    const m = { conv, ts: now, sender: p.id, recipient: o.id, text: t };
    m.id = store.addDm(m);
    this.lastSent.set(p.id, now);
    // eigene Nachricht gilt als gelesen; neue Nachricht holt die Unterhaltung beim Empfänger aus dem Archiv
    const mine = this.#state(p, o.id); mine.read = m.id; delete mine.arch;
    const theirs = this.#state(o, p.id); delete theirs.arch;
    this.g.markDirty(p); this.g.markDirty(o);
    const out = this.#msgView(m, p.id);
    this.g.sendTo(p.id, { type: 'dm', with: o.name, msg: out, unread: this.unread(p) });
    this.g.sendTo(o.id, { type: 'dm', with: p.name, msg: this.#msgView(m, o.id), unread: this.unread(o) });
    if (!this.g.isOnline(o.id)) mailNotify(o, 'messages', `Neue Nachricht von ${p.name}`, t.length > 300 ? `${t.slice(0, 300)} …` : t);
    try { const r = this.g.webPush?.dm(o, p, m); if (r?.catch) r.catch(() => {}); } catch (e) { console.warn('[push]', e.message); }   // Team App: Web Push (gebündelt, webpush.js)
    this.g.prog?.event?.(p, 'message');
    return { msg: out, with: o.name };
  }

  #msgView(m, viewer) { return { id: m.id, ts: m.ts, mine: m.sender === viewer, text: m.text }; }

  /** Unterhaltungen des Spielers für die Liste */
  list(p) {
    const out = [];
    for (const r of this.g.store.dmConvs(p.id)) {
      const otherId = r.sender === p.id ? r.recipient : r.sender;
      const st = p.dm?.[otherId] ?? {};
      if (st.cut && r.id <= st.cut) continue;                         // gelöscht (ausgeblendet bis)
      const o = this.g.players.get(otherId);
      const n = this.g.store.dmIncoming(p.id, r.conv, Math.max(st.read ?? 0, st.cut ?? 0));
      out.push({
        with: o?.name ?? 'Gelöschtes Konto', gone: !o, ts: r.ts, last: r.text.slice(0, 160), lastMine: r.sender === p.id,
        unread: st.unread ? Math.max(1, n) : n,
        star: !!st.star, arch: !!st.arch, blocked: !!p.blocks?.includes(otherId),
        canWrite: !!o && !o.banned && this.canWrite(p, o),
      });
    }
    return out;
  }

  unread(p) { return this.list(p).filter((c) => !c.arch && c.unread).length; }

  summary(p) { return { convs: this.list(p), unread: this.unread(p), policy: this.policy(p), blocks: (p.blocks ?? []).map((id) => this.#nameOf(id)) }; }

  /** Verlauf einer Unterhaltung; markiert sie als gelesen */
  thread(p, name) {
    const o = this.g.byName(String(name ?? '').trim());
    if (!o) throw new Error('Diesen Spieler gibt es nicht');
    const st = this.#state(p, o.id);
    const msgs = this.g.store.dmThread(convOf(p.id, o.id), st.cut ?? 0);
    const last = msgs.at(-1)?.id ?? st.read ?? 0;
    if ((st.read ?? 0) < last || st.unread) { st.read = last; delete st.unread; this.g.markDirty(p); }
    const why = o.banned ? 'Dieses Konto ist gesperrt' : this.whyNot(p, o);
    return { with: o.name, msgs: msgs.map((m) => this.#msgView(m, p.id)), canWrite: !why, why, blocked: !!p.blocks?.includes(o.id), unread: this.unread(p) };
  }

  /** Unterhaltung bearbeiten (wie im Posteingang) */
  act(p, names, op) {
    if (!OPS.has(op)) throw new Error('Unbekannte Aktion für Nachrichten');
    const list = (Array.isArray(names) ? names : [names]).slice(0, 100);
    let n = 0;
    for (const name of list) {
      const o = this.g.byName(String(name ?? '').trim());
      if (!o) continue;
      const st = this.#state(p, o.id), conv = convOf(p.id, o.id);
      const lastId = this.g.store.dmThread(conv, 0, 1).at(-1)?.id ?? 0;
      if (op === 'read') { st.read = lastId; delete st.unread; }
      else if (op === 'unread') st.unread = true;
      else if (op === 'star') st.star = true;
      else if (op === 'unstar') delete st.star;
      else if (op === 'archive') { st.arch = true; st.read = lastId; delete st.unread; }
      else if (op === 'unarchive') delete st.arch;
      else if (op === 'delete') { st.cut = lastId; st.read = lastId; delete st.star; delete st.arch; delete st.unread; }
      n++;
    }
    if (!n) throw new Error('Diese Unterhaltung gibt es nicht mehr');
    this.g.markDirty(p);
    return { ...this.summary(p), n };
  }

  block(p, name) {
    const o = this.#other(p, name);
    p.blocks ??= [];
    if (!p.blocks.includes(o.id)) {
      if (p.blocks.length >= BLOCK_MAX) throw new Error(`Höchstens ${BLOCK_MAX} blockierte Spieler`);
      p.blocks.push(o.id);
    }
    this.#state(p, o.id).arch = true;
    this.g.markDirty(p);
    return this.summary(p);
  }

  unblock(p, name) {
    const o = this.g.byName(String(name ?? '').trim());
    if (o) p.blocks = (p.blocks ?? []).filter((id) => id !== o.id);
    this.g.markDirty(p);
    return this.summary(p);
  }

  setPolicy(p, policy) {
    if (!DM_POLICIES.includes(policy)) throw new Error('Ungültige Einstellung');
    p.dmPolicy = policy;
    this.g.markDirty(p);
    return this.summary(p);
  }

  /** Eingegangene Nachricht melden – die Admins prüfen sie */
  report(p, msgId, reason = '') {
    const m = this.g.store.dm(msgId);
    if (!m || m.deleted || m.recipient !== p.id) throw new Error('Diese Nachricht kannst du nicht melden');
    if (this.g.store.dmReported(m.id, p.id)) throw new Error('Diese Nachricht hast du schon gemeldet');
    const rid = this.g.store.addDmReport({ ts: Date.now(), msg: m.id, reporter: p.id, reason: cleanText(reason, 300) });
    // Vorprüfung (playerai.js): nur Hinweis in der Moderation, nie Sperre; ohne Sprachmodell aus der festen Musterprüfung
    try {
      let before = [];
      try { before = (this.g.store.dmContext(m.conv, m.id) ?? []).filter((c) => c.id < m.id && !c.deleted).map((c) => c.text); } catch { before = []; }
      this.g.pai?.reportCheck(rid, { text: m.text, reason, before });
    } catch (e) { console.warn('[meldung/ki]', e.message); }
    for (const a of this.g.players.values()) {
      if (a.isAdmin && !a.rival) this.g.notify(a.id, { kind: 'admin', title: 'Nachricht gemeldet', text: `${p.name} hat eine Nachricht von ${this.#nameOf(m.sender)} gemeldet. Prüfen unter Admin → Moderation & Aufsicht.` });
    }
    return { ok: true };
  }

  // ---------------------------------------------------------------- Admin
  adminReports(open = true) {
    return this.g.store.dmReports(open).map((r) => ({
      id: r.id, ts: r.ts, reason: r.reason, done: !!r.done, outcome: r.outcome, msg: r.msg,
      reporter: this.#nameOf(r.reporter), sender: r.sender ? this.#nameOf(r.sender) : null, recipient: r.recipient ? this.#nameOf(r.recipient) : null,
      senderMuted: !!(this.g.players.get(r.sender)?.mutedUntil > Date.now()),
      ai: this.g.pai?.hint(r.id) ?? null,   // Hinweis der Vorprüfung (playerai.js; by: offline = feste Musterprüfung, ki = Sprachmodell) – keine Entscheidung
      context: r.conv ? this.g.store.dmContext(r.conv, r.msg).map((c) => ({ id: c.id, ts: c.ts, from: this.#nameOf(c.sender), text: c.text, deleted: !!c.deleted, reported: c.id === r.msg })) : [],
    }));
  }

  /** Meldung erledigen: dismiss (unbedenklich), delete (Nachricht löschen), mute (löschen + Absender 24 h stumm) */
  adminResolve(id, action) {
    const r = this.g.store.dmReport(id);
    if (!r) throw new Error('Meldung nicht gefunden');
    if (!['dismiss', 'delete', 'mute'].includes(action)) throw new Error('Unbekannte Entscheidung');
    const m = this.g.store.dm(r.msg);
    if (action !== 'dismiss' && m) this.g.store.deleteDm(m.id);
    if (action === 'mute' && m) {
      const s = this.g.players.get(m.sender);
      if (s && !s.rival) { s.mutedUntil = Math.max(s.mutedUntil ?? 0, Date.now() + DAY); this.g.markDirty(s); }
    }
    this.g.store.closeDmReport(id, action);
    const text = { dismiss: 'Wir haben die gemeldete Nachricht geprüft und keinen Verstoß gefunden.', delete: 'Danke für deine Meldung – die Nachricht wurde entfernt.', mute: 'Danke für deine Meldung – die Nachricht wurde entfernt und der Absender vorübergehend stummgeschaltet.' }[action];
    this.g.notify(r.reporter, { kind: 'admin', title: 'Deine Meldung wurde geprüft', text });
    return { ok: true };
  }
}
