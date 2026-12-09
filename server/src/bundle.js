// Sammelmeldungen: Schwälle von Hinweisen zu einem einzigen bündeln.
//
// Zwei Zeitpunkte erzeugen werktags viele Hinweise auf einmal:
//  – Eröffnungsauktion (09:00): alle vorgemerkten Orders, Stopps und Alarme werden ausgeführt, dazu Aufgaben, Stufen,
//    Freischaltungen und Erfolge, die daran hängen. Am ersten Montag eines neuen Spielers waren das bis zu 17 Pushes.
//  – Handelsschluss (17:30–17:35): Abendausgabe, Coach-Notiz, „Tagesorder verfallen“ je Wert, Wochenbrief.
// In diesen Fenstern landen die betroffenen Meldungen wie gewohnt im Posteingang, aber ohne eigenen Push und ohne
// eigenen Hinweis in der App. Am Ende des Fensters kommt je Spieler eine Sammelmeldung („Eröffnungsauktion: 4 Orders
// ausgeführt, Stufe 3, 2 Aufgaben geschafft“) – per Push nur, wenn mindestens eine der Meldungen per Push gekommen wäre.
// Ist es nur eine Meldung, kommt sie unverändert.
//
// Nicht gebündelt: Pflichtmeldungen außer Orders (Margin, Aufsicht, Spielleitung), Kursalarme, Einladungen, Politik,
// Firmenfristen – und die erste Ausführung eines neuen Spielers (eigene, ruhige Rückmeldung, n.nobundle).
// Im Zeitraffer gibt es keine Fenster. Der Puffer lebt nur im Speicher (wenige Minuten); nach einem Neustart fehlt höchstens
// die Sammelmeldung – die Einzelmeldungen stehen ohnehin im Posteingang.
import { tzParts, isTradingDate, zonedTs } from './calendar.js';
import { routeFor, SEND_CAT } from './notifyprefs.js';
import { uid } from './util.js';

const MIN = 60_000;
/** Meldungsarten des Posteingangs (social.notify), die in einem Schwall gebündelt werden */
export const BUNDLE_KINDS = new Set(['achievement', 'level', 'quest', 'unlock', 'analysis', 'paper', 'coach', 'weekletter', 'order']);
/** Live-Nachrichten (sendTo), die in einem Schwall gebündelt werden */
export const BUNDLE_LIVE = new Set(['fill', 'condTriggered', 'achievement', 'levelUp', 'quest', 'unlock', 'onb']);

/** Fenster je Handelstag: [Beginn relativ zur Uhrzeit, Ende relativ] in Minuten */
const WIN = {
  open: { label: 'Eröffnungsauktion', from: -1, to: 3 },
  close: { label: 'Handelsschluss', from: 0, to: 3 },   // to: nach dem Ende der Schlussauktion
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export class Bundler {
  constructor(g) {
    this.g = g;
    /** pid → Puffer des laufenden Fensters */
    this.buf = new Map();
  }

  /**
   * Bündel-Fenster zum Zeitpunkt t (Spieluhr) oder null: {key, label, endsAt}. Nur Echtzeit, nur Handelstage.
   * @param {number} [t]
   */
  window(t = this.g.clock.now()) {
    const g = this.g, c = g.clock, cfg = g.cfg;
    if (c.turbo || cfg.bundleBursts === false) return null;
    const p = tzParts(t, cfg.timezone);
    if (!isTradingDate(p.y, p.m, p.d)) return null;
    const at = (hm) => { const [h, m] = String(hm ?? '00:00').split(':').map(Number); return zonedTs(p.y, p.m, p.d, h || 0, m || 0, cfg.timezone); };
    const open = at(cfg.openTime ?? '09:00');
    const close = at(cfg.closeTime ?? '17:30');
    const closeEnd = close + (Number(cfg.closeAuctionMin) || 5) * MIN;
    const date = `${p.y}-${p.m}-${p.d}`;
    if (t >= open + WIN.open.from * MIN && t < open + WIN.open.to * MIN) return { key: `open|${date}`, label: WIN.open.label, endsAt: open + WIN.open.to * MIN };
    if (t >= close + WIN.close.from * MIN && t < closeEnd + WIN.close.to * MIN) return { key: `close|${date}`, label: WIN.close.label, endsAt: closeEnd + WIN.close.to * MIN };
    return null;
  }

  #entry(p, w) {
    let e = this.buf.get(p.id);
    if (e && e.key !== w.key) { this.#flush(p.id, e); e = null; }
    if (!e) { e = { key: w.key, label: w.label, endsAt: w.endsAt, n: 0, push: false, toast: false, parts: {}, fills: new Set(), first: null }; this.buf.set(p.id, e); }
    return e;
  }

  #add(e, part, k = 1) { e.parts[part] = (e.parts[part] ?? 0) + k; }

  /**
   * Meldung für den Posteingang (social.notify). Liefert die Wege, mit denen sie jetzt zugestellt wird (Push und Hinweis
   * aus, kommt gesammelt), oder null = nicht bündeln.
   */
  notice(p, n, item, ch) {
    if (!p || p.rival || n?.nobundle || !BUNDLE_KINDS.has(n?.kind ?? 'info')) return null;
    if (!(ch.push || ch.toast || ch.taby)) return null;   // käme ohnehin nur still an
    const w = this.window();
    if (!w) return null;
    const e = this.#entry(p, w);
    e.n++;
    e.push ||= !!ch.push;
    e.toast ||= !!ch.toast;
    this.#add(e, n.kind);
    if (n.kind === 'level') e.level = item.title;
    e.first ??= { kind: 'notice', item, ch };
    return { ...ch, push: false, toast: false, taby: false, bundled: true };
  }

  /** Live-Nachricht (sendTo): gebündelt → mit bundled und ohne Hinweis; sonst null */
  live(pid, m) {
    if (!m || !BUNDLE_LIVE.has(m.type) || m.first) return null;
    const p = this.g.players?.get(pid);
    if (!p || p.rival) return null;
    const w = this.window();
    if (!w) return null;
    if (m.type === 'fill' && !m.auction) return null;   // nur Ausführungen der Auktion (Schwall), nicht der eigene Handel
    const e = this.#entry(p, w);
    const own = { fill: 'fill', condTriggered: 'cond', onb: 'onb' }[m.type];
    if (own) {
      if (m.type === 'fill') e.fills.add(m.symbol);
      this.#add(e, own);
      e.toast = true;
      e.first ??= { kind: 'live', m };
      e.live = (e.live ?? 0) + 1;
    } else {
      // Erfolge, Stufen, Aufgaben, Freischaltungen: die Posteingangsmeldung dazu zählt schon (notice), hier nur still stellen
      const ch = m.ch ?? routeFor(this.g, p, { cat: SEND_CAT[m.type] });
      e.toast ||= !!ch.toast;
    }
    return { ...m, bundled: true, ch: { ...(m.ch ?? {}), toast: false, push: false } };
  }

  /** Takt: abgelaufene Fenster als Sammelmeldung zustellen */
  tick(now = this.g.clock.now()) {
    if (!this.buf.size) return;
    for (const [pid, e] of [...this.buf]) if (now >= e.endsAt) this.#flush(pid, e);
  }

  /** Text der Sammelmeldung (rein; für Tests offen) */
  static text(e) {
    const x = e.parts, out = [];
    if (x.fill) out.push(`${plural(x.fill, 'Ausführung', 'Ausführungen')}${e.fills.size ? ` (${[...e.fills].slice(0, 4).join(', ')}${e.fills.size > 4 ? ' …' : ''})` : ''}`);
    if (x.cond) out.push(plural(x.cond, 'Meldung zu Orders', 'Meldungen zu Orders'));
    if (x.order) out.push(plural(x.order, 'Order-Hinweis', 'Order-Hinweise'));
    if (e.level) out.push(e.level.replace(/!$/, ''));
    if (x.unlock) out.push(plural(x.unlock, 'Freischaltung', 'Freischaltungen'));
    if (x.quest) out.push(plural(x.quest, 'Aufgabe geschafft', 'Aufgaben geschafft'));
    if (x.onb) out.push(plural(x.onb, 'Einstiegsaufgabe erledigt', 'Einstiegsaufgaben erledigt'));
    if (x.achievement) out.push(plural(x.achievement, 'neuer Erfolg', 'neue Erfolge'));
    if (x.analysis) out.push(plural(x.analysis, 'Analyse ausgewertet', 'Analysen ausgewertet'));
    if (x.paper) out.push('neue Zeitung');
    if (x.coach) out.push('Coach-Notiz');
    if (x.weekletter) out.push('Wochenbrief');
    return out.join(' · ');
  }

  #flush(pid, e) {
    this.buf.delete(pid);
    const g = this.g, p = g.players?.get(pid);
    if (!p || p.banned) return;
    const total = e.n + (e.live ?? 0);
    if (!total || !(e.push || e.toast)) return;
    // nur eine Meldung: unverändert nachreichen
    if (total === 1 && e.first) {
      if (e.first.kind === 'notice') {
        const { item, ch } = e.first;
        if (ch.push) { try { g.webPush?.notice(p, item, ch)?.catch?.(() => {}); } catch (err) { console.warn('[push]', err.message); } }
        if (ch.toast) g.sendTo(pid, { type: 'notice', item, ch: { ...ch, inbox: false } });
      } else g.sendTo(pid, { ...e.first.m, bundled: false });
      return;
    }
    const text = Bundler.text(e) || `${total} Meldungen`;
    const item = { id: uid(4), ts: Date.now(), kind: 'digest', title: `${e.label}: ${plural(total, 'Meldung', 'Meldungen')}`, text, action: { view: 'heute' }, read: true };
    const ch = { toast: e.toast, push: e.push, inbox: false, taby: false, eink: false, cat: null };
    if (e.push) { try { g.webPush?.notice(p, item, ch)?.catch?.(() => {}); } catch (err) { console.warn('[push]', err.message); } }
    g.social?.digest?.(p, item, ch);
    if (e.toast) g.sendTo(pid, { type: 'notice', item, ch });
  }
}
