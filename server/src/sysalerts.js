// Ausfall-Meldungen an die Spielleitung (Team Wache): Der Server prüft einmal je Minute, ob etwas im Betrieb klemmt,
// und meldet es per E-Mail (vorhandener Mailversand), im Posteingang der Admins und – falls ein Admin Taby verbunden
// hat – als Taby-Erinnerung (über den Browser des Admins; der Server kennt keine Taby-Zugangsdaten).
//
// Geprüft wird:
//  – Sicherung außer Haus fehlgeschlagen oder Zielordner nicht bereit (NAS/USB nicht eingehängt)
//  – Wiederherstellungsprobe fehlgeschlagen
//  – wenig freier Speicher (Schwellen wie bei den Warnungen der Sicherung)
//  – Sprachmodell länger als X Minuten nicht erreichbar (Sicherung im llmhub offen bzw. Fehlschläge in Folge)
//  – wiederholte Fehler im Spieltakt (in den letzten 10 Minuten)
//  – langer Spieltakt (Durchschnitt über der Schwelle) oder gar kein Takt mehr
//
// Entprellung: Dieselbe Meldung kommt höchstens alle N Stunden erneut, solange der Zustand anhält. Kurzes Flackern
// (Speicher, Takt) wird erst gemeldet, wenn es bei zwei Prüfungen in Folge besteht. Läuft es wieder, kommt eine
// Entwarnung – aber nur, wenn vorher auch gemeldet wurde.
// Fällt der ganze Server aus, kann er sich nicht selbst melden: dafür /healthz und ein externer Wächter (docs/BETRIEB.md).

const META_KEY = 'sysAlerts';
const MIN = 60_000, HOUR = 3_600_000;
const ERR_WINDOW = 10 * MIN;

export const ALERT_KINDS = {
  backup: 'Sicherung außer Haus',
  probe: 'Wiederherstellungsprobe',
  disk: 'Speicherplatz',
  llm: 'Sprachmodell',
  tickErr: 'Fehler im Spieltakt',
  tickSlow: 'Spieltakt',
  update: 'Update',
};
/** Diese Zustände müssen zwei Prüfungen in Folge bestehen, bevor gemeldet wird */
const CONFIRM = new Set(['disk', 'tickErr', 'tickSlow']);

/**
 * Aktuelle Probleme aus den Fakten (ohne Zustand außer den übergebenen Zählern).
 * @param {any} f Fakten (siehe SysAlerts#facts) @param {any} c Einstellungen @param {{llmBadMin: number, tickErrors10m: number}} d
 * @returns {{key: string, title: string, text: string}[]}
 */
export function conditions(f, c, d) {
  const out = [];
  const add = (key, text) => out.push({ key, title: ALERT_KINDS[key], text: String(text).slice(0, 400) });
  if (f.backupProblem) add('backup', `Sicherung außer Haus nicht möglich: ${f.backupProblem}`);
  else if (f.backupLast && !f.backupLast.ok) add('backup', `Kopie außer Haus fehlgeschlagen: ${f.backupLast.error ?? 'unbekannter Fehler'}`);
  if (f.probeLast && !f.probeLast.ok) add('probe', `Wiederherstellungsprobe fehlgeschlagen: ${f.probeLast.error ?? 'unbekannter Fehler'}`);
  if (f.disk?.length) add('disk', f.disk.join(' · '));
  if (c.sysAlertLlmMin > 0 && f.llm?.configured && d.llmBadMin >= c.sysAlertLlmMin) {
    add('llm', `Sprachmodell seit ${Math.round(d.llmBadMin)} Minuten nicht erreichbar${f.llm.lastError ? ` (${f.llm.lastError})` : ''} – Texte kommen aus Vorlagen.`);
  }
  if (c.sysAlertTickErrors > 0 && d.tickErrors10m >= c.sysAlertTickErrors) add('tickErr', `${d.tickErrors10m} Fehler im Spieltakt in den letzten 10 Minuten – Details im Server-Protokoll.`);
  if (c.sysAlertTickMs > 0) {
    if (f.staleMs > Math.max(60_000, c.sysAlertTickMs * 10)) add('tickSlow', `Seit ${Math.round(f.staleMs / 1000)} Sekunden kein Spieltakt mehr.`);
    else if (f.tickMs > c.sysAlertTickMs) add('tickSlow', `Spieltakt dauert im Schnitt ${Math.round(f.tickMs)} ms (Schwelle ${c.sysAlertTickMs} ms).`);
  }
  return out;
}

export class SysAlerts {
  /**
   * @param {{store: any, cfg: () => any, facts: () => any, deliver: (msg: {kind: 'alarm'|'ok'|'test', key: string, title: string, text: string}) => Promise<Record<string, string>>, now?: () => number}} o
   *   facts: {backupLast, backupProblem, probeLast, disk: string[], llm: {configured, bad, lastError}, tickErrors, tickMs, staleMs}
   *   deliver: verschickt über alle eingestellten Wege und liefert je Weg ein Ergebnis (Text)
   */
  constructor({ store, cfg, facts, deliver, now = () => Date.now() }) {
    Object.assign(this, { store, cfg, facts, deliver, now });
    this.samples = [];        // [{ts, errors}] für das 10-Minuten-Fenster der Takt-Fehler
    this.llmBadSince = 0;
    this.state = this.#load();
  }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.(META_KEY) ?? null; } catch { /* egal */ }
    return { active: {}, log: [], ...(st ?? {}) };
  }
  #save() { try { this.store.metaPut?.(META_KEY, this.state); } catch (e) { console.warn('[ausfall-meldung]', e.message); } }

  #note(entry) {
    this.state.log = [{ ts: this.now(), ...entry }, ...this.state.log].slice(0, 30);
  }

  /** Zähler, die über die Zeit gehen: Takt-Fehler der letzten 10 Minuten, Dauer der Sprachmodell-Störung */
  #derived(f, now) {
    this.samples.push({ ts: now, errors: f.tickErrors ?? 0 });
    while (this.samples.length > 1 && now - this.samples[0].ts > ERR_WINDOW) this.samples.shift();
    const tickErrors10m = Math.max(0, (f.tickErrors ?? 0) - this.samples[0].errors);
    if (f.llm?.configured && f.llm.bad) this.llmBadSince ||= now; else this.llmBadSince = 0;
    return { tickErrors10m, llmBadMin: this.llmBadSince ? (now - this.llmBadSince) / MIN : 0 };
  }

  /** Einmal je Minute vom Server: Zustände prüfen, melden, entwarnen. Liefert die verschickten Meldungen. */
  async check() {
    if (this.checking) return [];
    this.checking = true;
    try { return await this.#check(); } finally { this.checking = false; }
  }

  async #check() {
    const c = this.cfg(), now = this.now();
    let f;
    try { f = this.facts(); } catch (e) { console.warn('[ausfall-meldung]', e.message); return []; }
    const d = this.#derived(f, now);
    if (!c.sysAlertEnabled) return [];
    const list = conditions(f, c, d);
    const sent = [];
    const seen = new Set();
    let dirty = false;
    for (const x of list) {
      seen.add(x.key);
      const a = this.state.active[x.key] ?? (this.state.active[x.key] = { since: now, n: 0, sentAt: 0 });
      a.n++; a.text = x.text; a.title = x.title;
      dirty = true;
      if (CONFIRM.has(x.key) && a.n < 2) continue;
      if (a.sentAt && now - a.sentAt < c.sysAlertRepeatH * HOUR) continue;
      a.sentAt = now;
      const ch = await this.#send({ kind: 'alarm', key: x.key, title: `Störung: ${x.title}`, text: x.text });
      this.#note({ kind: 'alarm', key: x.key, text: x.text, ch });
      sent.push({ kind: 'alarm', key: x.key });
    }
    for (const [key, a] of Object.entries(this.state.active)) {
      if (seen.has(key)) continue;
      delete this.state.active[key];
      dirty = true;
      if (!a.sentAt) continue;
      const mins = Math.max(1, Math.round((now - a.since) / MIN));
      const text = `${ALERT_KINDS[key] ?? key}: läuft wieder (Störung dauerte etwa ${mins < 120 ? `${mins} Minuten` : `${Math.round(mins / 60)} Stunden`}).`;
      if (c.sysAlertRecovery) {
        const ch = await this.#send({ kind: 'ok', key, title: `Entwarnung: ${ALERT_KINDS[key] ?? key}`, text });
        this.#note({ kind: 'ok', key, text, ch });
        sent.push({ kind: 'ok', key });
      } else this.#note({ kind: 'ok', key, text, ch: {} });
    }
    if (dirty) this.#save();
    return sent;
  }

  async #send(msg) {
    try { return await this.deliver(msg); } catch (e) { console.warn('[ausfall-meldung]', e.message); return { fehler: String(e.message ?? e).slice(0, 120) }; }
  }

  /** Einzelmeldung von außen (Update-Skript: Update zurückgesetzt o. Ä.), über alle eingestellten Wege, ohne Entprellung */
  async notify({ kind = 'alarm', key = 'update', title, text }) {
    const ch = await this.#send({ kind, key, title, text });
    this.#note({ kind, key, text, ch });
    this.#save();
    return ch;
  }

  /** Testknopf im Admin: über alle eingestellten Wege, ohne Entprellung */
  async test(by) {
    const text = `Testmeldung von ${by ?? 'der Spielleitung'}: So sieht eine Ausfall-Meldung aus. Bei echten Störungen steht hier, was klemmt, und eine Entwarnung folgt, sobald es wieder läuft.`;
    const ch = await this.#send({ kind: 'test', key: 'test', title: 'Testmeldung', text });
    this.#note({ kind: 'test', key: 'test', text: `Test durch ${by ?? '?'}`, ch });
    this.#save();
    try { this.store.audit?.(by ?? 'Ausfall-Meldung', 'sysAlertTest', ch); } catch { /* egal */ }
    return ch;
  }

  view() {
    const c = this.cfg();
    return {
      enabled: !!c.sysAlertEnabled, repeatH: c.sysAlertRepeatH, mail: !!c.sysAlertMail, taby: !!c.sysAlertTaby, recovery: !!c.sysAlertRecovery,
      active: Object.entries(this.state.active).map(([key, a]) => ({ key, title: a.title ?? ALERT_KINDS[key] ?? key, text: a.text, since: a.since, sentAt: a.sentAt || null })),
      log: this.state.log.slice(0, 15),
    };
  }
}
