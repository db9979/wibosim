// Geführter Einstieg: eine Folge kleiner Aufgaben für neue Spieler in ihren ersten Handelstagen – erster Kauf,
// Limit-Order, Stopp setzen, in drei Branchen streuen, Zeitung lesen, drei Prognose-Tipps, den Coach fragen.
// Jede Aufgabe hat einen kurzen Erklärtext und bringt ein paar Erfahrungspunkte; wer alles schafft, bekommt das
// Abzeichen „Gut gestartet“. Kein Spielgeld, nichts Spielentscheidendes.
//
// Jede Aufgabe ist zu jeder Zeit machbar: während der Handelszeit im Orderbuch, abends und am Wochenende beim Market
// Maker oder als „Für Eröffnung vormerken“ (Limit und Stopp zählen schon beim Aufgeben). Tipps gibt es nach jedem
// Handelsschluss; ist das Tippspiel abgeschaltet, tritt „Unternehmensprofile ansehen“ an seine Stelle.
//
// Gestaffelt (Einstellung onbStaged, Vorgabe an): Jede Aufgabe gehört zu einem Tag des Einstiegs (Feld day). Tag 1 gilt
// bis zur ersten Schlussauktion nach der Registrierung, danach zählt jeder vergangene Handelstag einen Tag weiter – wer
// sonntags beitritt, hat Sonntag und Montag als Tag 1. Wird eine spätere Aufgabe vorher schon erledigt, zählt sie (mit
// Erfahrungspunkten und Hinweis) erst an ihrem Tag; so fällt nicht alles auf den ersten Abend.
//
// Nur für neue Konten: register() ruft start() auf. Bestehende Spieler (ohne p.onb) sehen nichts. Der Einstieg ist
// jederzeit überspringbar und endet nach onbDays Handelstagen (Vorgabe 5, der Anmeldetag zählt nicht mit) von selbst.
// Fortschritt zählt über Ereignisse aus dem Spiel (Progress.event → event(), dazu „limit“, „paper“, „coach“) und den
// Zustand des Depots (Branchen). Angezeigt wird er in „Mein Tag“ (Bereich „onboarding“ in todo.js, Gruppe „Erste Schritte“).
import { registerTodo } from './todo.js';
import { SECTOR_OF } from './world.js';

const DAY = 86_400_000;
export const ONB_BONUS_XP = 50;
export const ONB_ACHIEVEMENT = 'onboarding';

/**
 * Aufgaben in empfohlener Reihenfolge. kind: Ereignis, das die Aufgabe erledigt (state: aus dem Depot geprüft),
 * n: so oft (Vorgabe 1). need: Admin-Schalter, ohne den die Aufgabe durch alt ersetzt wird.
 * target: Sprungziel wie in todo.js ({view, anchor} oder act).
 */
export const ONB_TASKS = [
  { id: 'buy', kind: 'trade', day: 1, xp: 20, icon: 'cart', title: 'Kaufe deine ersten Aktien',
    text: 'Wähle im Markt einen Wert, den du begründen kannst – eine Branche, die du verstehst, ein Kursziel der Analysten über dem Kurs oder eine Nachricht, die du einschätzen kannst. Gib dann die Stückzahl ein und kaufe. Ist die Börse zu, kaufst du abends und am Wochenende sofort beim Market Maker („Abendhandel – sofort“) – oder du merkst die Order mit „Für Eröffnung vormerken“ für die Eröffnungsauktion vor. Eine vorgemerkte Order zählt, sobald sie ausgeführt ist.',
    target: { view: 'markt', first: true }, btn: 'Wert auswählen' },
  { id: 'limit', kind: 'limit', day: 1, xp: 25, icon: 'target', title: 'Gib eine Limit-Order auf',
    text: 'Mit einem Limit legst du fest, wie viel du höchstens zahlst (oder beim Verkauf mindestens bekommst). Während der Handelszeit wartet die Order im Orderbuch, bis jemand zu deinem Preis handelt – und kostet als Maker weniger Gebühr. Abends und am Wochenende kauft der Market Maker nur, wenn dein Limit seinen Kurs erreicht; sonst wähle „Für Eröffnung vormerken“. Beides zählt.',
    target: { view: 'handeln', anchor: 'oType' }, btn: 'Limit setzen' },
  { id: 'stop', kind: 'stop', day: 2, xp: 30, icon: 'shield-check', title: 'Sichere eine Position mit einem Stopp ab',
    text: 'Ein Stop-Loss verkauft automatisch, wenn der Kurs unter deinen Auslöser fällt. Lege ihn nicht zu eng – sonst löst schon das normale Auf und Ab aus. Im Orderticket: Verkaufen, Ordertyp „Stop-Loss“. Ist die Börse zu, wird der Stopp für die Eröffnung vorgemerkt und wacht ab dann.',
    target: { view: 'handeln', anchor: 'oType' }, btn: 'Stopp setzen' },
  { id: 'spread', state: true, n: 3, day: 3, xp: 40, icon: 'pie', title: 'Streue über drei Branchen',
    text: 'Halte gleichzeitig Aktien aus mindestens drei verschiedenen Branchen. Eine schlechte Meldung trifft dann nicht gleich dein ganzes Depot.',
    target: { view: 'markt' }, btn: 'Zum Markt' },
  { id: 'paper', kind: 'paper', day: 2, xp: 15, icon: 'news', title: 'Lies die Börsenzeitung',
    text: 'Die Zeitung fasst nach jedem Handelsschluss zusammen, was die Kurse bewegt hat: Gewinner, Verlierer, Politik und Firmenmeldungen.',
    target: { act: 'paper' }, btn: 'Zeitung öffnen' },
  { id: 'tip', kind: 'tip', n: 3, day: 4, xp: 30, icon: 'target', title: 'Gib 3 Tipps im Prognose-Tippspiel ab', need: 'predictEnabled',
    text: 'Nach jedem Handelsschluss gibt es neue Fragen zum nächsten Handelstag – etwa, ob der WIBO-10 höher eröffnet. Tippen kostet nichts; richtige Tipps bringen Punkte und Erfahrung. Die Fragen stehen unter „Termine“.',
    target: { view: 'termine', anchor: 'tipCard' }, btn: 'Zum Tippspiel',
    alt: { kind: 'company', n: 2, icon: 'bars', title: 'Sieh dir zwei Unternehmensprofile an', target: { view: 'markt' }, btn: 'Zum Markt',
      text: 'Unter „Unternehmen“ stehen Gewinne, Dividende, Kursziele der Analysten und die nächsten Termine einer Aktie – die beste Grundlage für die nächste Order.' } },
  { id: 'coach', kind: 'coach', day: 5, xp: 15, icon: 'chat', title: 'Frag den Börsencoach',
    text: 'Der Coach kennt dein Depot und deine Aufträge. Frag ihn etwa, ob dein Depot gut verteilt ist – oder stell im Hilfe-Chat eine Frage zu den Regeln.',
    target: { act: 'coach' }, btn: 'Coach fragen' },
];
export const ONB_XP_TOTAL = ONB_TASKS.reduce((a, t) => a + t.xp, 0) + ONB_BONUS_XP;

/** Aufgabe mit den Admin-Schaltern (abgeschaltetes Tippspiel → Ersatzaufgabe) */
export const onbTask = (t, cfg = {}) => (t.need && cfg[t.need] === false && t.alt ? { ...t, ...t.alt, need: undefined, alt: undefined } : t);

/** Zahl der Branchen, aus denen der Spieler gerade Aktien hält (long) */
export function sectorsHeld(p) {
  return new Set(Object.entries(p.positions ?? {}).filter(([s, x]) => x?.qty > 0 && SECTOR_OF[s]).map(([s]) => SECTOR_OF[s])).size;
}

export class Onboarding {
  constructor(g) { this.g = g; }
  get cfg() { return this.g.cfg; }
  #days() { return Math.max(1, Math.floor(Number(this.cfg.onbDays) || 5)); }
  #tasks() { return ONB_TASKS.map((t) => onbTask(t, this.cfg)); }

  /** neues Konto: Einstieg anlegen (nur wenn eingeschaltet) */
  start(p) {
    if (!p || p.rival || p.onb || this.cfg.onbEnabled === false) return;
    const day = this.g.day ?? 0;
    // d0: Bezug für die Tage des Einstiegs (gestaffelt); der laufende Handelstag zählt erst nach der Schlussauktion
    p.onb = { at: Date.now(), day0: day, d0: day - (this.#inSession() ? 1 : 0), done: {}, cnt: {}, early: {}, skipped: false, doneAt: null };
    this.g.markDirty(p);
  }

  #inSession() { const ph = this.g.market?.phase; return !!ph && ph !== 'closed'; }

  /**
   * Tag des Einstiegs (1 …): 1 + vergangene Handelstage seit der Registrierung. Ohne Staffelung oder bei Ständen von
   * vor der Staffelung (ohne d0): Infinity – alle Aufgaben sind sofort offen.
   */
  dayNo(p) {
    const o = p?.onb;
    if (!o || this.cfg.onbStaged === false || !Number.isFinite(o.d0)) return Infinity;
    return 1 + Math.max(0, (this.g.day ?? 0) - o.d0 - (this.#inSession() ? 1 : 0));
  }

  /** Tag, ab dem eine Aufgabe zählt (höchstens die Dauer des Einstiegs) */
  #taskDay(t) { return Math.min(Math.max(1, t.day ?? 1), this.#days()); }
  #due(p, t) { return this.#taskDay(t) <= this.dayNo(p); }

  /**
   * Handelstag der Anmeldung. Stände von vor der Umstellung auf Handelstage (ohne day0): wer noch in seinen
   * ersten 7 Kalendertagen ist, bekommt ab jetzt die Frist in Handelstagen – Abgelaufenes bleibt abgelaufen.
   */
  #day0(p) {
    const o = p.onb;
    if (Number.isFinite(o.day0)) return o.day0;
    if (o.expired || Date.now() - (o.at ?? 0) >= 7 * DAY) { o.expired = true; return -Infinity; }
    o.day0 = this.g.day ?? 0;
    this.g.markDirty(p);
    return o.day0;
  }

  /** verbleibende Handelstage nach dem heutigen (0 = heute ist der letzte) */
  daysLeft(p) { return p?.onb ? Math.max(0, this.#day0(p) + this.#days() - (this.g.day ?? 0)) : 0; }

  /** läuft der Einstieg für diesen Spieler gerade? */
  active(p) {
    const o = p?.onb;
    return !!o && !p.rival && this.cfg.onbEnabled !== false && !o.skipped && !o.doneAt && (this.g.day ?? 0) <= this.#day0(p) + this.#days();
  }

  /** Zeitpunkt, an dem der Einstieg endet: Vorbörse des ersten Handelstags nach der Frist */
  #endsAt(p) {
    const g = this.g, c = g.clock;
    const k = this.#day0(p) + this.#days() + 1 - (g.day ?? 0);
    if (!Number.isFinite(k)) return null;
    try {
      const off = !c.turbo && g.market?.phase === 'closed' && (!g.market?.date || c.state().date !== g.market.date) ? 1 : 0;
      return c.tradingDayStart(Math.max(0, k - off));
    } catch { return null; }
  }

  /** Ereignis aus dem Spiel (Progress.event und direkte Aufrufe): passende Aufgaben erledigen */
  event(p, kind) {
    if (!this.active(p)) return;
    for (const t of this.#tasks()) {
      if (t.kind !== kind || t.state || p.onb.done[t.id]) continue;
      const need = t.n ?? 1;
      if (need > 1) {
        p.onb.cnt ??= {};
        p.onb.cnt[t.id] = (p.onb.cnt[t.id] ?? 0) + 1;
        this.g.markDirty(p);
        this.g.todo?.touch(p.id);
        if (p.onb.cnt[t.id] < need) continue;
      }
      if (!this.#due(p, t)) { this.#early(p, t); continue; }
      this.#complete(p, t);
    }
    this.check(p);
  }

  /** spätere Aufgabe schon erledigt: vormerken, zählt an ihrem Tag */
  #early(p, t) {
    p.onb.early ??= {};
    if (p.onb.early[t.id]) return;
    p.onb.early[t.id] = Date.now();
    this.g.markDirty(p);
    this.g.todo?.touch(p.id);
  }

  /** zustandsabhängige Aufgaben prüfen (Branchen im Depot) und vorgemerkte Aufgaben an ihrem Tag gutschreiben */
  check(p) {
    if (!this.active(p)) return;
    for (const t of this.#tasks()) {
      if (p.onb.done[t.id]) continue;
      const hit = !!p.onb.early?.[t.id] || (t.state && t.id === 'spread' && sectorsHeld(p) >= t.n);
      if (!hit) continue;
      if (this.#due(p, t)) this.#complete(p, t);
      else if (!p.onb.early?.[t.id]) this.#early(p, t);
    }
  }

  #complete(p, t) {
    const g = this.g;
    p.onb.done[t.id] = Date.now();
    if (p.onb.early?.[t.id]) delete p.onb.early[t.id];
    g.prog.addXp(p, t.xp);
    const n = this.#count(p);
    const finished = n >= ONB_TASKS.length;
    if (finished) p.onb.doneAt = Date.now();
    g.markDirty(p);
    g.todo?.touch(p.id);
    g.sendTo(p.id, { type: 'onb', task: { id: t.id, title: t.title, xp: t.xp }, n, total: ONB_TASKS.length, finished, bonusXp: finished ? ONB_BONUS_XP : 0 });
    if (finished) {
      g.prog.addXp(p, ONB_BONUS_XP);
      g.unlock(p, ONB_ACHIEVEMENT);
    }
  }

  #count(p) { return ONB_TASKS.filter((t) => p.onb?.done?.[t.id]).length; }

  /** Einstieg überspringen (lässt sich nicht rückgängig machen) */
  skip(p) {
    if (!this.active(p)) throw new Error('Der geführte Einstieg ist schon beendet');
    p.onb.skipped = true;
    this.g.markDirty(p);
    this.g.todo?.touch(p.id);
    return this.view(p);
  }

  /** Stand für den Client */
  view(p) {
    const o = p?.onb;
    if (!o) return { active: false };
    const today = this.dayNo(p);
    const tasks = this.#tasks().map((t) => ({
      id: t.id, title: t.title, text: t.text, xp: t.xp, icon: t.icon, target: t.target, btn: t.btn, done: !!o.done?.[t.id],
      day: Number.isFinite(today) ? this.#taskDay(t) : null, later: !o.done?.[t.id] && this.#taskDay(t) > today, early: !!o.early?.[t.id],
      ...(t.id === 'spread' ? { progress: Math.min(t.n, sectorsHeld(p)), n: t.n } : (t.n ?? 1) > 1 ? { progress: Math.min(t.n, o.cnt?.[t.id] ?? 0), n: t.n } : {}),
    }));
    const n = tasks.filter((t) => t.done).length;
    const active = this.active(p);
    return {
      active, n, total: tasks.length, tasks, endsAt: this.#endsAt(p), daysLeft: active ? this.daysLeft(p) : 0, days: this.#days(),
      dayNo: Number.isFinite(today) ? Math.min(today, this.#days()) : null, staged: Number.isFinite(today),
      xp: tasks.filter((t) => t.done).reduce((a, t) => a + t.xp, 0) + (o.doneAt ? ONB_BONUS_XP : 0), xpTotal: ONB_XP_TOTAL, bonusXp: ONB_BONUS_XP,
      finished: !!o.doneAt, skipped: !!o.skipped,
    };
  }
}

// „Mein Tag“: ein Eintrag unter „Erste Schritte“ mit dem ganzen Einstieg (der Client zeichnet daraus eine eigene Karte)
registerTodo('onboarding', (g, p) => {
  if (!g.onb?.active(p)) return [];
  g.onb.check(p);   // vorgemerkte Aufgaben am neuen Tag gutschreiben
  if (!g.onb.active(p)) return [];
  const v = g.onb.view(p);
  const next = v.tasks.find((t) => !t.done && !t.later) ?? v.tasks.find((t) => !t.done);
  return [{ id: 'onboarding', group: 'start', icon: 'cap', title: `Einstieg: ${v.n} von ${v.total} Aufgaben erledigt`,
    detail: !next ? 'Alles geschafft!' : next.later ? `Für heute geschafft – ab Tag ${next.day}: ${next.title}` : `Als Nächstes: ${next.title}`, target: next?.target ?? { view: 'fortschritt' }, btn: next?.btn ?? 'Ansehen', onb: v }];
});
