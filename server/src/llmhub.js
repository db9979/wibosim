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
// - Das Modell entscheidet nie über Kurse, Aufträge oder Spielwerte – nur Texte und Einschätzungen.

const PRIO = { hoch: 0, normal: 1, niedrig: 2 };
const HOUR = 3_600_000;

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
    this.cache = new Map();      // key → {at, ttl, val}
    this.totals = { ok: 0, failed: 0, dropped: 0, rejected: 0, cached: 0 };
  }

  /** Verbindung zum Modell setzen (LlmAnalyzer mit chat()) oder null = aus */
  setBackend(b) {
    if (b !== this.backend) { this.breaker = { fails: 0, openUntil: 0, backoffSec: 0, probing: false, opened: this.breaker.opened, lastError: null }; this.cache.clear(); }
    this.backend = b ?? null;
    if (!this.backend) this.#flush();
  }

  /** Zweck anmelden (für Budget und Statusanzeige). perHour: Zahl oder Funktion, 0 = aus */
  purpose(name, { label = name, perHour = 30 } = {}) {
    const p = this.purposes.get(name);
    if (p) { p.label = label; p.perHour = perHour; return p; }
    const np = { label, perHour, used: 0, hourStart: this.now(), ok: 0, failed: 0, fallback: 0, lastMs: 0, lastAt: 0 };
    this.purposes.set(name, np);
    return np;
  }

  /** Ist ein Modell eingerichtet und die Sicherung nicht ausgelöst? (für Anzeigen, „KI“ vs. „Vorlage“) */
  get available() { return !!this.backend && this.now() >= this.breaker.openUntil; }
  get configured() { return !!this.backend; }

  /** Für einen Zweck: lohnt sich eine Anfrage gerade (Modell da, Sicherung zu, Budget frei)? */
  canAsk(purpose) {
    if (!this.available) return false;
    const p = this.purposes.get(purpose);
    if (!p) return true;
    this.#roll(p);
    return p.used < this.#limit(p);
  }

  /** Aufrufer musste auf die Vorlage ausweichen – nur für die Statistik */
  noteFallback(purpose) { const p = this.purposes.get(purpose) ?? this.purpose(purpose); p.fallback++; }

  /**
   * Anfrage stellen. Liefert das geprüfte Ergebnis oder null (dann Vorlage verwenden). Wirft nie.
   * @param {string} purpose Zweck (siehe purpose())
   * @param {Array} messages Chat-Nachrichten [{role, content}]
   * @param {object} o priority 'hoch'|'normal'|'niedrig', maxTokens, temperature, cacheKey, ttlMs,
   *   validate(obj) → Ergebnis|null (Pflicht für sinnvolle Nutzung; Standard: Objekt durchreichen),
   *   maxWaitMs (so lange darf die Anfrage in der Warteschlange stehen)
   */
  ask(purpose, messages, o = {}) {
    const p = this.purposes.get(purpose) ?? this.purpose(purpose);
    const fail = () => { p.fallback++; return Promise.resolve(null); };
    if (!this.backend) return fail();
    const key = o.cacheKey ? `${purpose}|${o.cacheKey}` : null;
    if (key) {
      const c = this.cache.get(key);
      if (c && this.now() - c.at < c.ttl) { this.totals.cached++; return Promise.resolve(c.val); }
    }
    if (this.now() < this.breaker.openUntil) { this.totals.rejected++; return fail(); }
    this.#roll(p);
    if (p.used >= this.#limit(p)) { this.totals.rejected++; return fail(); }
    const c = this.cfg() ?? {};
    const qmax = Math.max(1, c.llmQueueMax ?? 40);
    const prio = PRIO[o.priority] ?? PRIO.normal;
    if (this.queue.length >= qmax) {
      // volle Schlange: die jüngste Anfrage mit dem niedrigsten Vorrang fliegt raus, wenn die neue wichtiger ist
      let worst = -1;
      for (let i = 0; i < this.queue.length; i++) if (worst < 0 || this.queue[i].prio > this.queue[worst].prio || (this.queue[i].prio === this.queue[worst].prio && this.queue[i].seq > this.queue[worst].seq)) worst = i;
      if (worst < 0 || this.queue[worst].prio <= prio) { this.totals.dropped++; return fail(); }
      const [out] = this.queue.splice(worst, 1);
      this.totals.dropped++; out.p.fallback++; out.resolve(null);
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
    const { minLen = 20, maxLen = 600, forbid = [] } = o;
    return this.ask(purpose, [
      { role: 'system', content: `${system}\nAntworte NUR mit einem JSON-Objekt {"text": "..."} auf Deutsch, ohne weiteren Text.` },
      { role: 'user', content: user },
    ], {
      ...o,
      validate: (obj) => {
        const t = cleanText(obj?.text, maxLen);
        if (t.length < minLen) return null;
        for (const f of forbid) if (f instanceof RegExp ? f.test(t) : t.toLowerCase().includes(String(f).toLowerCase())) return null;
        return o.validate ? o.validate(t) : t;
      },
    });
  }

  /** Kompatibel zu LlmAnalyzer.chat – damit bestehende Module (Rivalen, Bevölkerung) über die Sicherung laufen */
  chat(messages, { bucket, purpose = 'allgemein', priority = 'niedrig', ...rest } = {}) {
    return this.ask(purpose, messages, { priority, ...rest }).then((v) => {
      if (bucket) { if (v) { bucket.ok++; bucket.lastAt = this.now(); } else { bucket.failed++; bucket.lastError = this.lastReason(); bucket.lastAt = this.now(); } }
      return v;
    });
  }

  /** Kompatibel zu LlmAnalyzer.analyze (Nachrichtenbewertung) */
  async analyze(title, desc) {
    if (!this.backend?.analyze) return null;
    if (this.now() < this.breaker.openUntil) { this.totals.rejected++; return null; }
    const t0 = this.now();
    const r = await this.backend.analyze(title, desc);
    if (r || this.backend.stats?.lastUnusable) this.#ok(this.now() - t0); else this.#fail(this.backend.stats?.lastError ?? 'Bewertung fehlgeschlagen');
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
      configured: !!this.backend, available: this.available,
      breaker: { open: now < this.breaker.openUntil, until: this.breaker.openUntil || null, fails: this.breaker.fails, opened: this.breaker.opened, lastError: this.breaker.lastError },
      queue: this.queue.length, running: this.running, totals: { ...this.totals, unusable: this.unusable ?? 0 }, lastUnusable: this.lastUnusable ?? null,
      purposes: [...this.purposes].map(([name, p]) => { this.#roll(p); return { name, label: p.label, perHour: this.#limit(p), used: p.used, ok: p.ok, failed: p.failed, fallback: p.fallback, lastMs: p.lastMs, lastAt: p.lastAt || null }; }),
    };
  }

  /** Sicherung von Hand zurücksetzen (Admin) */
  resetBreaker() { this.breaker.fails = 0; this.breaker.openUntil = 0; this.breaker.backoffSec = 0; this.breaker.probing = false; }

  // ---------------------------------------------------------------- intern
  #limit(p) { const v = typeof p.perHour === 'function' ? p.perHour() : p.perHour; return Math.max(0, Number(v) || 0); }
  #roll(p) { if (this.now() - p.hourStart >= HOUR) { p.used = 0; p.hourStart = this.now(); } }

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
      const job = this.queue.shift();
      const maxWait = job.o.maxWaitMs ?? (job.prio === PRIO.hoch ? 30_000 : job.prio === PRIO.normal ? 120_000 : 600_000);
      if (now - job.at > maxWait) { this.totals.dropped++; job.p.fallback++; job.resolve(null); continue; }
      if (this.breaker.backoffSec > 0 && this.breaker.fails > 0) this.breaker.probing = true;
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
      }
      if (out === undefined) { job.p.failed++; job.p.fallback++; this.totals.failed++; this.#ok(); job.resolve(null); return; }
      if (out == null) err = this.backend.stats?.lastError ?? 'keine Antwort';
      else {
        try { val = job.o.validate ? job.o.validate(out) : out; } catch { val = null; }
        if (val == null) { job.p.failed++; job.p.fallback++; this.totals.failed++; }   // Modell antwortet, aber unbrauchbar: keine Sicherung
      }
    } catch (e) { err = String(e?.message ?? e).slice(0, 200); }
    const ms = this.now() - t0;
    if (err) { job.p.failed++; job.p.fallback++; this.totals.failed++; this.#fail(err); job.resolve(null); return; }
    this.#ok(ms);
    if (val != null) {
      job.p.ok++; job.p.lastMs = ms; job.p.lastAt = this.now(); this.totals.ok++;
      if (job.key) { this.cache.set(job.key, { at: this.now(), ttl: job.o.ttlMs ?? HOUR, val }); if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value); }
    }
    job.resolve(val);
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
