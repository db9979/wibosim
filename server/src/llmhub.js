// Zentrale Anlaufstelle für das Sprachmodell. Jede KI-Funktion des Spiels fragt hier an – nie direkt.
//
// Grundsätze:
// - Nie im Spieltakt warten: `ask()` liefert ein Promise; wer im Takt etwas braucht, nimmt sofort die Vorlage
//   und tauscht den Text später aus (oder erzeugt ihn vorab).
// - Nie werfen: Bei Ausfall, Zeitüberschreitung, vollem Budget, voller Warteschlange oder unbrauchbarer Antwort
//   kommt `null` zurück. Jeder Aufrufer MUSS dann eine regelbasierte Vorlage verwenden.
// - Ausfallschutz: Nach mehreren Fehlschlägen in Folge ist das Modell für eine Weile gesperrt (Sicherung),
//   danach geht genau eine Probeanfrage durch; die Sperrzeit verdoppelt sich bis zu einer Obergrenze.
// - Vorrang: hoch (Spieler wartet, z. B. Hilfe-Chat) vor normal vor niedrig (Hintergrund-Texte).
// - Budgets je Zweck und Stunde, kleiner Zwischenspeicher für gleiche Fragen.
// - Faire Teilung (settings.news llmFair, llmFairShare, llmQueueShare, llmPerHourTotal): Das Modell schafft nur so viele
//   Anfragen, wie es schafft – kein Zweck darf es allein belegen. Innerhalb desselben Vorrangs kommt der Zweck dran, der in
//   dieser Stunde am wenigsten gestartet hat (statt der Reihe nach); ein Zweck hält höchstens llmQueueShare % der Plätze in
//   der Warteschlange und – solange andere Zwecke warten – höchstens llmFairShare % der in dieser Stunde gestarteten
//   Anfragen. Ist ein Gesamtbudget je Stunde gesetzt (llmPerHourTotal > 0), gilt der Anteil davon als feste Obergrenze je
//   Zweck. Mehr Anfragen entstehen dadurch nie, die Anfragen werden nur anders verteilt.
// - Das Modell entscheidet nie über Kurse, Aufträge oder Spielwerte – nur Texte und Einschätzungen.
// - Werkstatt (optional, abwärtskompatibel): validate(obj, why) darf mit why('Grund: Detail') begründen, warum eine
//   Antwort verworfen wird – die Gründe werden je Zweck gezählt (Ablehnungsstatistik). Module können je Zweck einen
//   Beispiel-Erzeuger anmelden (sampler); probe() schickt dann eine Beispielanfrage am Budget vorbei ans Modell und
//   liefert Vorlage, Rohantwort, geprüften Text bzw. Ablehnungsgrund, Dauer und Prompt. Ein optionaler styler(purpose)
//   ergänzt Ton, Länge und Stilwunsch aus den Einstellungen (kistyle.js) im Systemprompt von askText.
// - Sprachprüfung (kisprache.js) für jede Antwort, vor der Prüfung des Aufrufers: fremde Schriften, englische
//   Satzbausteine und zusammengeklebte Wörter führen zur Ablehnung (Rückfall auf die Vorlage). Abschalten nur mit
//   o.lang === false (z. B. wenn die Antwort keine deutschen Fließtexte enthält).
// - Zweiter Versuch: Verwirft die Prüfung eine Antwort, fragt der Hub einmal neu – mit der abgelehnten Antwort und dem
//   konkreten Grund als Hinweis (retryHint). Die neue Antwort durchläuft dieselbe Prüfung; der Versuch zählt aufs
//   Stundenbudget, Hintergrundtexte nur bei kurzer Warteschlange (settings.news.llmRetry, llmRetryQueueMax; je Anfrage
//   o.retry === false). Statistik: retried (zweite Versuche), rescued (davon übernommen).
// - Form statt Inhalt: askText nimmt den Text auch unter anderem Feldnamen („Text“, „antwort“, einziges Textfeld –
//   textField); kleine JSON-Formfehler repariert newsanalysis.js (extractJson).

import { languageIssueDeep } from './kisprache.js';

import { textSlip } from './textcheck.js';

const PRIO = { hoch: 0, normal: 1, niedrig: 2 };
const HOUR = 3_600_000;
/** faire Teilung: ab so vielen gestarteten Anfragen je Stunde gilt der Höchstanteil je Zweck (vorher ist jede Quote Zufall) */
const FAIR_MIN = 8;
const pct = (v, d) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.min(100, x) / 100 : d; };
/** Höchstanteil eines Zwecks an den gestarteten Anfragen einer Stunde (llmFairShare, Prozent; Standard 25) */
const fairShare = (c) => pct(c?.llmFairShare, 0.25);
/** Höchstanteil eines Zwecks an den Plätzen der Warteschlange (llmQueueShare, Prozent; Standard 25) */
const queueSharePct = (c) => pct(c?.llmQueueShare, 0.25);
const shareCap = (c, total) => Math.max(1, Math.ceil(total * fairShare(c)));
const queueShare = (c, qmax) => Math.max(2, Math.ceil(qmax * queueSharePct(c)));

/** Text aus einer Modellantwort säubern: keine Tags, keine Links, keine Steuerzeichen, Länge begrenzt */
export function cleanText(s, max = 600) {
  let t = String(s ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (t.length > max) {
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    t = end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')} …`;
  }
  return t;
}

/** Hinweis zur Form der JSON-Antwort (häufige Formfehler kleiner Modelle) */
export const JSON_HINT = 'Absätze im Text als \\n, Anführungszeichen im Text als „…“.';

/** Feldnamen, unter denen Modelle den Text statt „text“ liefern */
const TEXT_KEYS = ['text', 'antwort', 'inhalt', 'content', 'message', 'nachricht', 'meldung', 'fazit', 'absatz', 'beitrag', 'kommentar', 'zusammenfassung'];
/**
 * Text aus einer Antwort mit anderem Feldnamen holen: „Text“, „antwort“ … (Groß/klein egal) oder das einzige Feld mit
 * einem Text. Nur die Form – geprüft wird der Text danach wie jeder andere. null, wenn nichts eindeutig passt.
 */
export function textField(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const entries = Object.entries(obj).filter(([, v]) => typeof v === 'string' && v.trim());
  for (const k of TEXT_KEYS) { const e = entries.find(([key]) => key.toLowerCase() === k); if (e) return e[1]; }
  return entries.length === 1 && Object.keys(obj).length <= 2 ? entries[0][1] : null;
}

/**
 * Hinweis für den zweiten Versuch nach einer Ablehnung: der konkrete Grund und was zu tun ist. Die neue Antwort durchläuft
 * dieselbe Prüfung – der Hinweis lockert nichts.
 */
export function retryHint(reason) {
  const r = String(reason ?? '');
  let todo = 'Behebe genau diesen Punkt und lass alles andere, wie es war.';
  if (/Zahl nicht in den Daten|Zahl im Text|Kursziel fehlt|Gewinnerwartung fehlt/.test(r)) todo = 'Übernimm Zahlen genau so, wie sie in den Daten stehen (gleiche Ziffern), oder lass die Zahl weg. Rechne nichts aus und erfinde keine Zahlen.';
  else if (/Zahl als Wort/.test(r)) todo = 'Schreib Zahlen in Ziffern wie in den Daten, nie als Wörter.';
  else if (/verbotenes Wort|fremder Name|fremde (?:Firma|Person|Einstufung)|Empfehlung|Kursprognose/.test(r)) todo = 'Lass diese Stelle weg. Nenne nur Namen aus den Daten – keine echten Firmen, Länder, Städte, Börsen oder Personen – und gib keine Kauf- oder Verkaufsempfehlung.';
  else if (/zu kurz/.test(r)) todo = 'Schreib etwas ausführlicher, in ganzen Sätzen.';
  else if (/zu lang/.test(r)) todo = 'Fasse dich kürzer.';
  else if (/fehlt|nicht alle/.test(r)) todo = 'Nimm den fehlenden Teil genau so auf, wie er in den Daten steht.';
  else if (/Sprach|Sprache|englisch|Schrift|Wort/.test(r)) todo = 'Schreib in einfachem, korrektem Deutsch ohne englische Wörter und ohne zusammengeklebte Wörter.';
  else if (/kein Feld|keine JSON|JSON/.test(r)) todo = 'Antworte nur mit dem JSON-Objekt in der verlangten Form.';
  return `Deine Antwort wurde verworfen. Grund: ${cleanText(r, 160)}. ${todo} Antworte erneut in derselben Form, nur mit dem JSON-Objekt.`;
}

export class LlmHub {
  /**
   * @param {() => object} cfg liefert die Einstellungen (settings.news): llmMaxParallel, llmQueueMax, llmBreakerFails, llmBreakerSec
   * @param {() => number} now Uhr (Tests)
   */
  constructor(cfg = () => ({}), now = Date.now) {
    this.cfg = cfg;
    this.now = now;
    this.backend = null;
    this.queue = [];
    this.running = 0;
    this.seq = 0;
    this.breaker = { fails: 0, openUntil: 0, backoffSec: 0, probing: false, opened: 0, lastError: null };
    this.purposes = new Map();   // name → {label, perHour, used, hourStart, ok, failed, fallback, lastMs}
    this.hourAll = { start: this.now(), n: 0 };   // gestartete Anfragen aller Zwecke in dieser Stunde (faire Teilung)
    this.cache = new Map();      // key → {at, ttl, val}
    this.totals = { ok: 0, failed: 0, dropped: 0, rejected: 0, cached: 0 };
    this.samplers = new Map();   // Zweck → () => Beispielanfrage {system, user, o, template} (Probelauf)
    this.lastReq = new Map();    // Zweck → letzte echte Anfrage (Probelauf, wenn es keinen Beispiel-Erzeuger gibt)
    this.styler = null;          // (purpose) => {text, len} | null – Ton und Länge aus den Einstellungen
    this.probing = null;
    this.offStats = null;        // (purpose) => Zählung der Offline-Texte {n, quote, …} | null (game.js: offtext.stats)
    // Text-Werkstatt (offtext/werkstatt.js): offCtx(purpose) liefert beim Stellen einer Textanfrage den zuletzt
    // erzeugten Offline-Text desselben Zwecks (Daten für Schattenmodus und Lernen); onText(purpose, text, info) bekommt
    // jeden geprüften Modelltext. Beide optional, Fehler darin bleiben folgenlos.
    this.offCtx = null;
    this.onText = null;
  }

  /** Verbindung zum Modell setzen (LlmAnalyzer mit chat()) oder null = aus */
  setBackend(b) {
    if (b !== this.backend) { this.breaker = { fails: 0, openUntil: 0, backoffSec: 0, probing: false, opened: this.breaker.opened, lastError: null }; this.cache.clear(); }
    this.backend = b ?? null;
    if (!this.backend) this.#flush();
  }

  /** Zweck anmelden (für Budget und Statusanzeige). perHour: Zahl oder Funktion, 0 = aus;
   *  ownFallback: der Zweck hat einen eigenen, deterministischen Rückfall ohne Modell außerhalb von offtext/ (z. B. wibonews.js) */
  purpose(name, { label = name, perHour = 30, ownFallback = false } = {}) {
    const p = this.purposes.get(name);
    if (p) { p.label = label; p.perHour = perHour; p.ownFallback = ownFallback; return p; }
    const np = { label, perHour, ownFallback, used: 0, started: 0, hourStart: this.now(), ok: 0, failed: 0, fallback: 0, lastMs: 0, lastAt: 0, rejects: new Map() };
    this.purposes.set(name, np);
    return np;
  }

  /** Ist ein Modell eingerichtet und die Sicherung nicht ausgelöst? (für Anzeigen, „KI“ vs. „Vorlage“) */
  get available() { return !!this.backend && !this.offline && this.now() >= this.breaker.openUntil; }
  /** Admin-Schalter „Sprachmodell aus – nur Offline-Texte“ (settings.news.llmOffline): keine Anfragen, alle Texte aus offtext/ */
  get offline() { return !!this.cfg()?.llmOffline; }
  get configured() { return !!this.backend; }

  /** Für einen Zweck: lohnt sich eine Anfrage gerade (Modell da, Sicherung zu, Budget frei)? */
  canAsk(purpose) {
    if (!this.available) return false;
    const p = this.purposes.get(purpose);
    if (!p) return true;
    this.#roll(p);
    return p.used < this.#limit(p) && !this.#overTotal(p);
  }

  /** Aufrufer musste auf die Vorlage ausweichen – nur für die Statistik */
  noteFallback(purpose) { const p = this.purposes.get(purpose) ?? this.purpose(purpose); p.fallback++; }

  /** Freie Anfragen eines Zwecks in dieser Stunde (Infinity, wenn der Zweck kein Budget hat) */
  remaining(purpose) {
    const p = this.purposes.get(purpose);
    if (!p) return Infinity;
    this.#roll(p);
    return Math.max(0, this.#limit(p) - p.used);
  }

  /** Antwort wurde repariert statt verworfen (z. B. ein Satz mit echtem Ort entfernt) – nur für die Statistik */
  noteRepair(purpose) { const p = this.purposes.get(purpose) ?? this.purpose(purpose); p.repaired = (p.repaired ?? 0) + 1; }

  /**
   * Aufrufer stellt nach einer Ablehnung einen gezielten zweiten Versuch: die abgelehnte Antwort zählt dann noch nicht
   * als Rückfall auf die Vorlage (scheitert auch der zweite Versuch, zählt dieser).
   */
  noteRetry(purpose) {
    const p = this.purposes.get(purpose) ?? this.purpose(purpose);
    p.retried = (p.retried ?? 0) + 1;
    if (p.fallback > 0) p.fallback--;
  }

  /**
   * Anfrage stellen. Liefert das geprüfte Ergebnis oder null (dann Vorlage verwenden). Wirft nie.
   * @param {string} purpose Zweck (siehe purpose())
   * @param {Array} messages Chat-Nachrichten [{role, content}]
   * @param {object} o priority 'hoch'|'normal'|'niedrig', maxTokens, temperature, cacheKey, ttlMs,
   *   validate(obj) → Ergebnis|null (Pflicht für sinnvolle Nutzung; Standard: Objekt durchreichen),
   *   maxWaitMs (so lange darf die Anfrage in der Warteschlange stehen)
   */
  ask(purpose, messages, o = {}) {
    this.#remember(purpose, { messages, o });
    return this.#enqueue(purpose, messages, o);
  }

  /** Sprachprüfung vor die Prüfung des Aufrufers hängen (gilt auch, wenn der Aufrufer keine eigene hat) */
  static langCheck(o = {}) {
    if (o.lang === false || o.validate?.langChecked) return o;
    const inner = o.validate;
    const validate = (obj, why = () => null) => {
      const bad = languageIssueDeep(obj);
      if (bad) return why(bad);
      return inner ? inner(obj, why) : obj;
    };
    validate.langChecked = true;
    return { ...o, validate };
  }

  #enqueue(purpose, messages, o) {
    o = LlmHub.langCheck(o);
    const p = this.purposes.get(purpose) ?? this.purpose(purpose);
    const fail = () => { p.fallback++; return Promise.resolve(null); };
    if (!this.backend || this.offline) return fail();
    const key = o.cacheKey ? `${purpose}|${o.cacheKey}` : null;
    if (key) {
      const c = this.cache.get(key);
      if (c && this.now() - c.at < c.ttl) { this.totals.cached++; return Promise.resolve(c.val); }
    }
    if (this.now() < this.breaker.openUntil) { this.totals.rejected++; return fail(); }
    this.#roll(p);
    if (p.used >= this.#limit(p) || this.#overTotal(p)) { this.totals.rejected++; return fail(); }
    const c = this.cfg() ?? {};
    const qmax = Math.max(1, c.llmQueueMax ?? 40);
    const prio = PRIO[o.priority] ?? PRIO.normal;
    // faire Teilung: ein Zweck belegt höchstens seinen Anteil der Warteschlange (Spieler warten: Vorrang hoch ist ausgenommen)
    if (this.#fair(c) && prio !== PRIO.hoch && this.queue.filter((q) => q.p === p).length >= queueShare(c, qmax)) { this.totals.rejected++; this.totals.fairRejected = (this.totals.fairRejected ?? 0) + 1; return fail(); }
    if (this.queue.length >= qmax) {
      // volle Schlange: die jüngste Anfrage mit dem niedrigsten Vorrang fliegt raus, wenn die neue wichtiger ist; bei faire
      // Teilung trifft es bei gleichem Vorrang den Zweck mit den meisten wartenden Anfragen (auch für eine gleich wichtige
      // neue Anfrage eines Zwecks, der deutlich weniger wartet)
      const fair = this.#fair(c);
      const cnt = new Map();
      if (fair) for (const q of this.queue) cnt.set(q.p, (cnt.get(q.p) ?? 0) + 1);
      const n = (q) => cnt.get(q.p) ?? 0;
      const later = (a, b) => (fair && n(a) !== n(b) ? n(a) > n(b) : a.seq > b.seq);
      let worst = -1;
      for (let i = 0; i < this.queue.length; i++) {
        const q = this.queue[i], w = this.queue[worst];
        if (worst < 0 || q.prio > w.prio || (q.prio === w.prio && later(q, w))) worst = i;
      }
      const w = this.queue[worst];
      const evict = w && (w.prio > prio || (fair && w.prio === prio && w.p !== p && n(w) > (cnt.get(p) ?? 0) + 1));
      if (!evict) { this.totals.dropped++; return fail(); }
      this.queue.splice(worst, 1);
      this.totals.dropped++; w.p.fallback++; w.resolve(null);
    }
    p.used++;
    return new Promise((resolve) => {
      this.queue.push({ purpose, p, messages, o, prio, seq: ++this.seq, at: this.now(), key, resolve });
      this.queue.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
      this.#pump();
    });
  }

  /**
   * Bequemer Weg für Texte: Modell soll {"text": "..."} liefern; Ergebnis ist der gesäuberte Text oder null.
   * minLen/maxLen begrenzen, forbid: Liste verbotener Wörter/Muster (z. B. echte Firmennamen).
   */
  async askText(purpose, system, user, o = {}) {
    this.#remember(purpose, { system, user, o });
    const r = this.#textReq(purpose, system, user, o);
    // Daten des passenden Offline-Texts für die Werkstatt (Lernen, Schattenmodus): ausdrücklich übergeben (o.off), sonst über
    // die Vorlage (o.template ist oft genau der Offline-Text – passt auch nach Warteschlange oder Zwischenspeicher), sonst
    // der Offline-Text, der eben erst zu diesem Zweck entstand
    // o.off === false: dieser Text hat ausdrücklich keinen Offline-Text (feste Vorlage). Eine Vorlage, die kein Offline-Text
    // ist, bekommt keine geratenen Daten über offCtx – das wäre ein anderer Text desselben Zwecks.
    let off = o.off && typeof o.off === 'object' ? o.off : null;
    const tpl = typeof o.template === 'string' && o.template.trim() ? o.template : null;
    if (!off && o.off !== false && tpl && this.offByText) { try { off = this.offByText(tpl) ?? null; } catch { off = null; } }
    if (!off && o.off !== false && !tpl && this.offCtx) { try { off = this.offCtx(purpose) ?? null; } catch { off = null; } }
    if (!off && (o.off === false || tpl)) off = { ohne: 'vorlage' };
    return this.#enqueue(purpose, r.messages, { ...r.o, werkText: { off, template: typeof o.template === 'string' ? o.template : null } });
  }

  /**
   * Anfrage merken, ohne sie zu stellen (z. B. wenn das Budget gerade leer ist) – damit der Probelauf im Leitstand
   * auch für Zwecke ohne Beispiel-Erzeuger ein echtes Beispiel hat. o.template: Vorlagentext zum Vergleich.
   */
  remember(purpose, system, user, o = {}) { this.#remember(purpose, { system, user, o }); }

  /** Beispiel-Erzeuger für den Probelauf anmelden: fn() → {system, user, o, template} oder null (keine Daten) */
  sampler(purpose, fn) { this.samplers.set(purpose, fn); }

  #remember(purpose, req) { this.lastReq.set(purpose, { ...req, at: this.now() }); }

  /** Nachrichten und Prüfung für askText (Ton, Länge und Stilwunsch aus den Einstellungen eingerechnet) */
  #textReq(purpose, system, user, o = {}) {
    let st = null;
    try { st = this.styler?.(purpose) ?? null; } catch { st = null; }
    const k = Number(st?.len) > 0 ? Number(st.len) : 1;
    const maxLen = Math.min(o.lenCap ?? Infinity, Math.round((o.maxLen ?? 600) * k));
    const minLen = Math.round((o.minLen ?? 20) * Math.min(1, k));
    const forbid = o.forbid ?? [];
    const sys = st?.text ? `${system}\n${st.text}` : system;
    const validate = (obj, why = () => null) => {
      // o.coerce(obj): Antwort in anderer Form (eigene Feldnamen, verschachtelt) in den Text übersetzen – nur Form, keine Prüfung
      let raw = typeof obj?.text === 'string' ? obj.text : null;
      if (raw == null && o.coerce && obj && typeof obj === 'object') { try { raw = o.coerce(obj); } catch { raw = null; } }
      if (raw == null) raw = textField(obj);   // anderer Feldname („Text“, „antwort“) oder genau ein Textfeld – nur Form
      if (typeof raw !== 'string') return why(obj && typeof obj === 'object' ? 'kein Feld „text“ in der Antwort' : 'keine JSON-Antwort');
      const t = cleanText(raw, maxLen);
      if (t.length < minLen) return why(`zu kurz: ${t.length} Zeichen, mindestens ${minLen}`);
      for (const f of forbid) {
        if (f instanceof RegExp) { const m = t.match(f); if (m) return why(`verbotenes Wort: „${cleanText(m[0], 40)}“`); }
        else if (t.toLowerCase().includes(String(f).toLowerCase())) return why(`fremder Name: „${cleanText(f, 40)}“`);
      }
      const slip = textSlip(t);   // typische Sprachfehler kleiner Modelle (textcheck.js) – dann lieber die Vorlage
      if (slip) return why(`Sprachfehler (${slip.why}): „${slip.hit}“`);
      return o.validate ? o.validate(t, why) : t;
    };
    return {
      messages: [
        { role: 'system', content: `${sys}\nAntworte NUR mit einem JSON-Objekt {"text": "..."} auf Deutsch, ohne weiteren Text. ${JSON_HINT}` },
        { role: 'user', content: user },
      ],
      o: { ...o, maxTokens: o.maxTokens ? Math.round(o.maxTokens * Math.max(1, k)) : o.maxTokens, validate },
    };
  }

  /** Kompatibel zu LlmAnalyzer.chat – damit bestehende Module (Rivalen, Bevölkerung) über die Sicherung laufen */
  chat(messages, { bucket, purpose = 'allgemein', priority = 'niedrig', ...rest } = {}) {
    return this.ask(purpose, messages, { priority, ...rest }).then((v) => {
      if (bucket) { if (v) { bucket.ok++; bucket.lastAt = this.now(); } else { bucket.failed++; bucket.lastError = this.lastReason(); bucket.lastAt = this.now(); } }
      return v;
    });
  }

  /** Kompatibel zu LlmAnalyzer.analyze (Nachrichtenbewertung); opts { source } = Standardregion der Quelle */
  async analyze(title, desc, opts) {
    if (!this.backend?.analyze || this.offline) return null;
    if (this.now() < this.breaker.openUntil) { this.totals.rejected++; return null; }
    const t0 = this.now();
    const r = await this.backend.analyze(title, desc, opts);
    if (r) this.#ok(this.now() - t0); else this.#fail(this.backend.stats?.lastError ?? 'Bewertung fehlgeschlagen');
    return r;
  }

  get stats() { return this.backend?.stats ?? null; }

  lastReason() {
    if (!this.backend) return 'kein Sprachmodell eingerichtet';
    if (this.now() < this.breaker.openUntil) return `Sicherung ausgelöst (${this.breaker.lastError ?? 'Fehler'})`;
    return this.breaker.lastError;
  }

  status() {
    const now = this.now();
    return {
      configured: !!this.backend, available: this.available, offline: this.offline,
      breaker: { open: now < this.breaker.openUntil, until: this.breaker.openUntil || null, fails: this.breaker.fails, opened: this.breaker.opened, lastError: this.breaker.lastError },
      queue: this.queue.length, running: this.running, totals: { retried: 0, rescued: 0, fairRejected: 0, ...this.totals, unusable: this.unusable ?? 0 }, lastUnusable: this.lastUnusable ?? null,
      fair: this.fairStatus(),
      purposes: [...this.purposes].map(([name, p]) => { this.#roll(p); return { name, label: p.label, perHour: this.#limit(p), used: p.used, started: p.started ?? 0, ok: p.ok, failed: p.failed, fallback: p.fallback, lastMs: p.lastMs, lastAt: p.lastAt || null, repaired: p.repaired ?? 0, retried: p.retried ?? 0, rescued: p.rescued ?? 0, rejects: this.rejects(name), probe: this.samplers.has(name) || this.lastReq.has(name), off: this.offStats?.(name) ?? null }; }),
    };
  }

  /** Ablehnungsgründe eines Zwecks, häufigste zuerst: [{kind, reason, n, example, at}] */
  rejects(purpose) {
    const p = this.purposes.get(purpose);
    if (!p?.rejects) return [];
    return [...p.rejects].map(([key, r]) => ({ kind: r.kind, reason: key.slice(key.indexOf('|') + 1), n: r.n, example: r.example, at: r.at })).sort((a, b) => b.n - a.n || b.at - a.at);
  }

  /**
   * Grund zählen, warum eine Anfrage keinen Text brachte. reason „Kategorie: Detail“ – gezählt wird je Art und
   * Kategorie, das Detail ist das letzte Beispiel. kind trennt die Fälle:
   * 'abgelehnt' (Antwort da, Prüfung verworfen), 'unbrauchbar' (Antwort ohne verwertbares JSON), 'ausfall' (keine Antwort).
   */
  noteReject(purpose, reason, kind = 'abgelehnt') {
    const p = this.purposes.get(purpose) ?? this.purpose(purpose);
    const s = String(reason ?? 'Antwort unbrauchbar').slice(0, 200);
    const i = s.indexOf(': ');
    const key = `${kind}|${(i > 0 ? s.slice(0, i) : s).slice(0, 60)}`;
    p.rejects ??= new Map();
    let r = p.rejects.get(key);
    if (!r) {
      if (p.rejects.size >= 12) {   // sparsam: höchstens 12 Gründe je Zweck, der seltenste fliegt raus
        const low = [...p.rejects].sort((a, b) => a[1].n - b[1].n || a[1].at - b[1].at)[0];
        p.rejects.delete(low[0]);
      }
      r = { kind, n: 0, example: null, at: 0 };
      p.rejects.set(key, r);
    }
    r.n++; r.example = i > 0 ? s.slice(i + 2) : null; r.at = this.now();
  }

  /**
   * Probelauf (Leitstand): eine Beispielanfrage des Zwecks direkt ans Modell – an Warteschlange, Budget und Sicherung
   * vorbei, ohne Statistik und ohne Zwischenspeicher. Nur ein Probelauf gleichzeitig. Wirft nie.
   * Quelle: der Beispiel-Erzeuger des Zwecks (aktuelle Spieldaten), sonst die letzte echte Anfrage.
   * @param {string} purpose
   * @param {object} o backend (sonst das eingerichtete), timeoutMs
   * @returns {Promise<object>} {purpose, label, source, template, prompt {system, user}, configured, ok, raw, parsed,
   *   text, reason, error, ms}
   */
  probe(purpose, { backend = this.backend, timeoutMs = 30_000 } = {}) {
    if (this.probing) return Promise.resolve({ purpose, ok: false, busy: true, error: 'Es läuft schon ein Probelauf – bitte kurz warten.' });
    this.probing = this.#probe(purpose, backend, timeoutMs).catch((e) => ({ purpose, ok: false, error: String(e?.message ?? e).slice(0, 200) }))
      .finally(() => { this.probing = null; });
    return this.probing;
  }

  async #probe(purpose, backend, timeoutMs) {
    const p = this.purposes.get(purpose);
    const out = { purpose, label: p?.label ?? purpose, source: null, template: null, prompt: null, configured: !!backend?.chat, ok: false, raw: null, parsed: null, text: null, reason: null, error: null, ms: null, at: this.now() };
    if (!p) return { ...out, error: 'Unbekannter Zweck' };
    let req = null;
    const smp = this.samplers.get(purpose);
    if (smp) { try { req = smp(); if (req) out.source = 'beispiel'; } catch (e) { out.error = `Beispiel konnte nicht erzeugt werden (${String(e?.message ?? e).slice(0, 120)})`; } }
    if (!req) { const r = this.lastReq.get(purpose); if (r) { req = r; out.source = 'letzte'; out.reqAt = r.at; out.error = null; } }
    if (!req) return { ...out, error: out.error ?? 'Für diesen Zweck gibt es noch keine Beispieldaten – der Probelauf geht, sobald der Zweck einmal gebraucht wurde.' };
    let messages, o;
    if (req.messages) { messages = req.messages; o = req.o ?? {}; }
    else ({ messages, o } = this.#textReq(purpose, req.system, req.user, req.o ?? {}));
    o = LlmHub.langCheck(o);
    let tpl = req.template ?? req.o?.template ?? null;
    if (tpl != null && typeof tpl !== 'string') tpl = JSON.stringify(tpl);
    out.template = tpl ? cleanText(tpl, 3000) : null;
    out.prompt = { system: String(messages.find((m) => m.role === 'system')?.content ?? ''), user: String(messages.at(-1)?.content ?? '') };
    if (!backend?.chat) return { ...out, kind: 'ohne', error: 'Kein Sprachmodell eingerichtet – im Spiel gilt die Vorlage.' };
    const bucket = { ok: 0, failed: 0, lastError: null, lastMs: 0, lastAt: 0 };
    let raw = null, timer, unusable = false;
    const t0 = this.now();
    const res = await Promise.race([
      Promise.resolve().then(() => backend.chat(messages, { temperature: o.temperature ?? 0.7, maxTokens: o.maxTokens ?? 400, bucket, rethrow: true, onRaw: (t) => { raw = String(t ?? ''); } }))
        .catch((e) => { bucket.lastError = String(e?.message ?? e).slice(0, 200); if (e?.unusable) unusable = true; return null; }),
      new Promise((r) => { timer = setTimeout(() => { bucket.lastError = `keine Antwort nach ${Math.round(timeoutMs / 1000)} s`; r(null); }, timeoutMs); }),
    ]);
    clearTimeout(timer);
    out.ms = this.now() - t0;
    out.raw = raw != null ? raw.slice(0, 4000) : res != null ? JSON.stringify(res).slice(0, 4000) : null;
    // drei getrennte Fälle wie in der Statistik: unbrauchbar (Antwort ohne verwertbares JSON), Ausfall, Prüfung abgelehnt
    if (res == null && unusable) return { ...out, kind: 'unbrauchbar', reason: `Antwort unbrauchbar: ${bucket.lastError}`, error: bucket.lastError };
    if (res == null) return { ...out, kind: 'ausfall', error: bucket.lastError ?? 'keine Antwort' };
    out.parsed = res;
    const reasons = [];
    let val = null;
    try { val = o.validate ? o.validate(res, (r) => { reasons.push(String(r)); return null; }) : res; } catch (e) { reasons.push(`Prüfung fehlgeschlagen: ${String(e?.message ?? e).slice(0, 120)}`); }
    if (val == null) return { ...out, kind: 'abgelehnt', reason: reasons[0] ?? 'Antwort unbrauchbar' };
    return { ...out, kind: 'ok', ok: true, text: typeof val === 'string' ? val : JSON.stringify(val) };
  }

  /** Sicherung von Hand zurücksetzen (Admin) */
  resetBreaker() { this.breaker.fails = 0; this.breaker.openUntil = 0; this.breaker.backoffSec = 0; this.breaker.probing = false; }

  // ---------------------------------------------------------------- intern
  #limit(p) { const v = typeof p.perHour === 'function' ? p.perHour() : p.perHour; return Math.max(0, Number(v) || 0); }
  #roll(p) { if (this.now() - p.hourStart >= HOUR) { p.used = 0; p.started = 0; p.hourStart = this.now(); } }
  #rollAll() { if (this.now() - this.hourAll.start >= HOUR) this.hourAll = { start: this.now(), n: 0 }; return this.hourAll; }
  #fair(c = this.cfg() ?? {}) { return c.llmFair !== false; }
  /** Gesamtbudget je Stunde (llmPerHourTotal > 0): erschöpft, oder der Zweck hat seinen festen Anteil davon schon? */
  #overTotal(p) {
    const c = this.cfg() ?? {};
    const total = Math.max(0, Number(c.llmPerHourTotal) || 0);
    if (!total) return false;
    const all = this.#rollAll();
    if (all.n >= total) return true;
    return this.#fair(c) && (p.started ?? 0) >= shareCap(c, total);
  }

  /**
   * Nächste Anfrage: höchster Vorrang zuerst; bei gleichem Vorrang (faire Teilung) der Zweck, der in dieser Stunde am
   * wenigsten gestartet hat – ein Zweck über seinem Anteil (llmFairShare) nur, wenn sonst niemand wartet.
   */
  #next() {
    const c = this.cfg() ?? {};
    if (!this.#fair(c)) return this.queue.shift();
    const top = this.queue[0].prio;   // Schlange ist nach Vorrang sortiert
    const all = this.#rollAll().n;
    const cap = shareCap(c, all);
    let best = -1, bestOver = true, bestN = Infinity;
    const seen = new Set();
    for (let i = 0; i < this.queue.length && this.queue[i].prio === top; i++) {
      const q = this.queue[i];
      if (seen.has(q.p)) continue;   // je Zweck nur die älteste Anfrage
      seen.add(q.p);
      this.#roll(q.p);
      const n = q.p.started ?? 0;
      const over = all >= FAIR_MIN && n >= cap;
      if (best < 0 || (bestOver && !over) || (over === bestOver && n < bestN)) { best = i; bestOver = over; bestN = n; }
    }
    return this.queue.splice(Math.max(0, best), 1)[0];
  }

  /** Faire Teilung für den Leitstand: Anteile der gestarteten Anfragen dieser Stunde je Zweck */
  fairStatus() {
    const c = this.cfg() ?? {};
    const all = this.#rollAll().n;
    const total = Math.max(0, Number(c.llmPerHourTotal) || 0);
    return {
      an: this.#fair(c), anteilMax: Math.round(fairShare(c) * 100), warteschlangeAnteilMax: Math.round(queueSharePct(c) * 100), gesamtJeStunde: total || null,
      gestartetStunde: all, obergrenzeJeZweck: total ? shareCap(c, total) : null,
    };
  }

  #flush() { for (const q of this.queue.splice(0)) { q.p.fallback++; q.resolve(null); } }

  #pump() {
    const c = this.cfg() ?? {};
    const par = Math.max(1, c.llmMaxParallel ?? 1);
    while (this.running < par && this.queue.length) {
      if (!this.backend) { this.#flush(); return; }
      const now = this.now();
      if (now < this.breaker.openUntil) { this.#flush(); return; }
      // halb offen: nach der Sperre geht genau eine Probeanfrage durch
      if (this.breaker.probing && this.running > 0) return;
      const job = this.#next();
      const maxWait = job.o.maxWaitMs ?? (job.prio === PRIO.hoch ? 30_000 : job.prio === PRIO.normal ? 120_000 : 600_000);
      if (now - job.at > maxWait) { this.totals.dropped++; job.p.fallback++; job.resolve(null); continue; }
      if (this.breaker.backoffSec > 0 && this.breaker.fails > 0) this.breaker.probing = true;
      this.#roll(job.p);
      job.p.started = (job.p.started ?? 0) + 1;
      this.#rollAll().n++;
      this.running++;
      this.#run(job).finally(() => { this.running--; this.#pump(); });
    }
  }

  async #run(job) {
    const t0 = this.now();
    let val = null;
    let err = null;
    try {
      let out = null;
      try {
        out = await this.backend.chat(job.messages, { temperature: job.o.temperature ?? 0.7, maxTokens: job.o.maxTokens ?? 400, rethrow: true });
      } catch (e) {
        // Modell hat geantwortet, aber unbrauchbar (kein JSON, abgeschnitten): kein Ausfall – Sicherung bleibt zu
        if (!e?.unusable) throw e;
        out = undefined;
        this.unusable = (this.unusable ?? 0) + 1; this.lastUnusable = String(e.message).slice(0, 200);
        this.noteReject(job.purpose, e.message, 'unbrauchbar');
      }
      if (out === undefined) { job.p.failed++; job.p.fallback++; this.totals.failed++; this.#ok(); job.resolve(null); return; }
      if (out == null) err = this.backend.stats?.lastError ?? 'keine Antwort';
      else {
        let why = null;
        const check = (o2) => {
          why = null;
          try { return job.o.validate ? job.o.validate(o2, (r) => { why ??= String(r); return null; }) : o2; } catch (e) { why = `Prüfung fehlgeschlagen: ${String(e?.message ?? e).slice(0, 120)}`; return null; }
        };
        val = check(out);
        // Prüfung abgelehnt: einmal gezielt mit dem Grund als Hinweis neu fragen (gleiche Prüfung, eigenes Budget)
        if (val == null && why && this.#mayRetry(job, why)) {
          this.noteReject(job.purpose, why);
          job.p.retried = (job.p.retried ?? 0) + 1;
          job.p.used++;
          this.totals.retried = (this.totals.retried ?? 0) + 1;
          const msgs = [...job.messages, { role: 'assistant', content: JSON.stringify(out).slice(0, 4000) }, { role: 'user', content: retryHint(why) }];
          let out2 = null;
          try { out2 = await this.backend.chat(msgs, { temperature: job.o.temperature ?? 0.7, maxTokens: job.o.maxTokens ?? 400, rethrow: true }); } catch (e) {
            out2 = null; why = `${e?.unusable ? 'zweiter Versuch unbrauchbar' : 'zweiter Versuch ohne Antwort'}: ${String(e?.message ?? e).slice(0, 120)}`;
          }
          if (out2 != null) { val = check(out2); if (val != null) { job.p.rescued = (job.p.rescued ?? 0) + 1; this.totals.rescued = (this.totals.rescued ?? 0) + 1; } }
          else why ??= 'zweiter Versuch ohne Antwort';
        }
        if (val == null) { job.p.failed++; job.p.fallback++; this.totals.failed++; this.noteReject(job.purpose, why ?? 'Antwort unbrauchbar'); }   // Prüfung abgelehnt: keine Sicherung
      }
    } catch (e) { err = String(e?.message ?? e).slice(0, 200); }
    const ms = this.now() - t0;
    if (err) { job.p.failed++; job.p.fallback++; this.totals.failed++; this.noteReject(job.purpose, err, 'ausfall'); this.#fail(err); job.resolve(null); return; }
    this.#ok(ms);
    if (val != null) {
      job.p.ok++; job.p.lastMs = ms; job.p.lastAt = this.now(); this.totals.ok++;
      if (job.key) { this.cache.set(job.key, { at: this.now(), ttl: job.o.ttlMs ?? HOUR, val }); if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value); }
      // Werkstatt: Textantworten direkt; JSON-Antworten (ask/chat) nur, wenn der Aufrufer werkText.text(wert) mitgibt
      if (job.o.werkText && this.onText) {
        let wt = null;
        try { wt = typeof val === 'string' ? val : typeof job.o.werkText.text === 'function' ? job.o.werkText.text(val) : null; } catch { wt = null; }
        if (typeof wt === 'string' && wt) { try { this.onText(job.purpose, wt, job.o.werkText); } catch (e) { console.warn('[werkstatt]', e.message); } }
      }
    }
    job.resolve(val);
  }

  /**
   * Zweiter Versuch nach einer Ablehnung? Nur einmal je Anfrage, wenn eingeschaltet (settings.news.llmRetry, Standard an;
   * je Anfrage abschaltbar mit o.retry === false, z. B. wenn der Aufrufer selbst neu fragt), das Stundenbudget des Zwecks
   * noch Platz hat und – für Hintergrundtexte (Vorrang niedrig) – die Warteschlange kurz ist (llmRetryQueueMax, Standard 2),
   * damit Texte, auf die Spieler warten, nicht leer ausgehen.
   */
  #mayRetry(job, why) {
    const c = this.cfg() ?? {};
    if (c.llmRetry === false || job.o.retry === false || !this.backend || this.offline) return false;
    if (/^Prüfung fehlgeschlagen/.test(why)) return false;
    this.#roll(job.p);
    if (job.p.used >= this.#limit(job.p)) return false;
    if (job.prio === PRIO.niedrig && this.queue.length > Math.max(0, c.llmRetryQueueMax ?? 2)) return false;
    return true;
  }

  #ok() { this.breaker.fails = 0; this.breaker.backoffSec = 0; this.breaker.probing = false; }

  #fail(msg) {
    const b = this.breaker;
    const c = this.cfg() ?? {};
    b.lastError = String(msg ?? 'Fehler').slice(0, 200);
    b.fails++;
    const need = Math.max(1, c.llmBreakerFails ?? 3);
    if (b.probing || b.fails >= need) {
      const base = Math.max(5, c.llmBreakerSec ?? 60);
      b.backoffSec = b.probing ? Math.min(b.backoffSec * 2 || base, 1800) : base;
      b.openUntil = this.now() + b.backoffSec * 1000;
      b.probing = false; b.opened++;
      this.#flush();
    }
  }
}
