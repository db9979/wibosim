// Kurze Umfrage am Saisonende (Team Daten): im Saisonrückblick 2–3 Fragen, freiwillig, einmal je Saison und Spieler.
//
// Datenschutz: Antworten (survey_answers) stehen OHNE Bezug zum Spielerkonto in der Datenbank – nur Saison, Kalendertag
// und die Antworten selbst. Damit niemand zweimal antwortet, liegt getrennt davon (survey_done) ein HMAC aus Spieler-ID
// und Saison mit einem Server-Geheimnis; die beiden Tabellen haben keine gemeinsame Spalte und keine Zeitstempel, über die
// man sie verbinden könnte. Freitexte werden vor dem Speichern bereinigt (E-Mail-Adressen, Links und Telefonnummern
// unkenntlich) und durch einen einfachen Wortfilter markiert; markierte Texte zeigt der Admin erst auf Klick.
import { createHmac, randomBytes } from 'node:crypto';
import { tzParts } from './calendar.js';

export const TEXT_MAX = 400;
const DAY = 86_400_000;

/** Wortfilter für Freitexte (Kleinschreibung, Wortanfang) – nur markieren, nichts löschen */
const BAD = ['arschloch', 'idiot', 'wichser', 'hurensohn', 'fotze', 'missgeburt', 'spast', 'behindert', 'nazi', 'scheiß', 'scheiss', 'fick', 'schlampe', 'hure', 'penner', 'vollpfosten', 'drecks', 'kanake', 'schwuchtel'];
const BAD_RE = new RegExp(`(^|[^a-zäöüß])(${BAD.join('|')})`, 'i');

/**
 * Freitext bereinigen und prüfen: Steuerzeichen raus, Länge begrenzen, E-Mail/Links/Telefonnummern unkenntlich machen.
 * @returns {{text: string, flagged: boolean}}
 */
export function moderate(raw) {
  let t = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
  t = t.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '[E-Mail entfernt]')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[Link entfernt]')
    .replace(/(?:\+|\b0)[\d ()/-]{7,}\d/g, '[Nummer entfernt]');
  return { text: t, flagged: BAD_RE.test(t) };
}

/** Fragen aus den Einstellungen (Admin-Menü → Datenschutz & Statistik → Umfrage) */
export function questions(cfg) {
  const opts = (v) => (Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
  const q = [];
  if (cfg.datSurveyQ1) q.push({ id: 'fun', kind: 'choice', text: cfg.datSurveyQ1, options: opts(cfg.datSurveyQ1Opts), free: true });
  if (cfg.datSurveyQ2) q.push({ id: 'annoy', kind: 'choice', text: cfg.datSurveyQ2, options: opts(cfg.datSurveyQ2Opts), free: true });
  if (cfg.datSurveyQ3) q.push({ id: 'rating', kind: 'rating', text: cfg.datSurveyQ3, min: 1, max: 5 });
  return q;
}

export class Survey {
  /**
   * @param {{db: any, cfg: () => any, now?: () => number, secret?: string, metaGet?: (k: string) => any, metaPut?: (k: string, v: any) => void}} o
   */
  constructor({ db, cfg, now = Date.now, secret = null, metaGet = null, metaPut = null }) {
    this.dbf = typeof db === 'function' ? db : () => db;
    this.cfg = cfg;
    this.now = now;
    let s = secret ?? metaGet?.('datSurveySecret') ?? null;
    if (!s) { s = randomBytes(24).toString('hex'); metaPut?.('datSurveySecret', s); }
    this.secret = s;
  }

  /** aktuelle Datenbank (nach dem Wiederherstellen einer Sicherung eine neue) – Tabellen bei Bedarf anlegen */
  get db() {
    const db = this.dbf();
    if (db !== this._db) {
      db.exec(`CREATE TABLE IF NOT EXISTS survey_answers (id INTEGER PRIMARY KEY AUTOINCREMENT, season INTEGER NOT NULL, day TEXT NOT NULL,
        fun TEXT, fun_text TEXT, annoy TEXT, annoy_text TEXT, rating INTEGER, flagged INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS survey_answers_season ON survey_answers(season);
      CREATE TABLE IF NOT EXISTS survey_done (season INTEGER NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (season, hash)) WITHOUT ROWID;`);
      this._db = db;
    }
    return db;
  }

  get on() { return this.cfg().datSurvey !== false; }
  #hash(pid, season) { return createHmac('sha256', this.secret).update(`${pid}|${season}`).digest('hex'); }
  done(pid, season) { return !!this.db.prepare('SELECT 1 FROM survey_done WHERE season = ? AND hash = ?').get(season, this.#hash(pid, season)); }
  #day() { const p = tzParts(this.now(), this.cfg().timezone ?? 'Europe/Berlin'); return `${p.y}-${String(p.m).padStart(2, '0')}`; }

  /**
   * Umfrage zu einer Saison für den Spieler: offen nur für die zuletzt beendete Saison und nur, wenn der Spieler darin
   * einen Rückblick hat (mitgespielt). hasReview: (pid, season) => boolean
   */
  view(p, season, { current, hasReview }) {
    const s = Math.trunc(Number(season));
    const q = questions(this.cfg());
    if (!this.on || !q.length) return { open: false, reason: 'aus' };
    if (!p || p.rival) return { open: false, reason: 'gast' };
    if (!(s === current - 1)) return { open: false, reason: 'saison', season: s };
    if (!hasReview(p.id, s)) return { open: false, reason: 'nicht-dabei', season: s };
    if (this.done(p.id, s)) return { open: false, reason: 'erledigt', season: s };
    return { open: true, season: s, questions: q, textMax: TEXT_MAX };
  }

  /** Antwort speichern (einmal je Saison und Spieler). body: {fun, funText, annoy, annoyText, rating} */
  answer(p, season, body = {}, ctx) {
    const v = this.view(p, season, ctx);
    if (!v.open) throw new Error(v.reason === 'erledigt' ? 'Du hast an der Umfrage zu dieser Saison schon teilgenommen – danke!' : 'Diese Umfrage ist nicht (mehr) offen.');
    const q = Object.fromEntries(v.questions.map((x) => [x.id, x]));
    const pick = (id) => { const val = String(body[id] ?? '').trim(); return q[id] && val && q[id].options.includes(val) ? val : null; };
    const fun = pick('fun'), annoy = pick('annoy');
    const ft = q.fun ? moderate(body.funText) : { text: '', flagged: false };
    const at = q.annoy ? moderate(body.annoyText) : { text: '', flagged: false };
    const r = Math.trunc(Number(body.rating));
    const rating = q.rating && r >= 1 && r <= 5 ? r : null;
    if (!fun && !annoy && !ft.text && !at.text && !rating) throw new Error('Bitte beantworte mindestens eine Frage – oder schließe die Umfrage einfach.');
    this.db.exec('BEGIN');
    try {
      this.db.prepare('INSERT INTO survey_done (season, hash) VALUES (?, ?)').run(v.season, this.#hash(p.id, v.season));
      // nur Monat statt Tag und Uhrzeit: Antworten lassen sich nicht über die Reihenfolge der Abgabe einem Spieler zuordnen
      this.db.prepare('INSERT INTO survey_answers (season, day, fun, fun_text, annoy, annoy_text, rating, flagged) VALUES (?,?,?,?,?,?,?,?)')
        .run(v.season, this.#day(), fun, ft.text || null, annoy, at.text || null, rating, ft.flagged || at.flagged ? 1 : 0);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return { ok: true, season: v.season };
  }

  seasons() { return this.db.prepare('SELECT season, COUNT(*) AS n FROM survey_answers GROUP BY season ORDER BY season DESC LIMIT 50').all(); }

  /** Auswertung einer Saison: Verteilungen, Durchschnittsnote, Freitexte (markierte nur mit showFlagged) */
  admin(season, { showFlagged = false } = {}) {
    const seasons = this.seasons();
    const s = season ? Math.trunc(Number(season)) : seasons[0]?.season ?? null;
    const q = questions(this.cfg());
    if (s === null) return { seasons, season: null, n: 0, questions: q, dist: {}, texts: [] };
    const rows = this.db.prepare('SELECT id, fun, fun_text, annoy, annoy_text, rating, flagged, hidden FROM survey_answers WHERE season = ? ORDER BY id').all(s);
    const count = (key) => { const m = {}; for (const r of rows) if (r[key] !== null && r[key] !== undefined) m[r[key]] = (m[r[key]] ?? 0) + 1; return m; };
    const ratings = rows.map((r) => r.rating).filter((x) => x);
    const texts = [];
    for (const r of rows) {
      for (const [k, label] of [['fun_text', 'Spaß'], ['annoy_text', 'Genervt']]) {
        if (!r[k]) continue;
        const masked = (r.flagged && !showFlagged) || r.hidden;
        texts.push({ id: r.id, q: label, text: masked ? null : r[k], flagged: !!r.flagged, hidden: !!r.hidden });
      }
    }
    // Reihenfolge der Freitexte mischen (fest je Saison): keine Rückschlüsse über die Abgabereihenfolge
    texts.sort((a, b) => ((a.id * 2654435761) % 1000) - ((b.id * 2654435761) % 1000) || a.q.localeCompare(b.q));
    return {
      seasons, season: s, n: rows.length, questions: q,
      dist: { fun: count('fun'), annoy: count('annoy'), rating: count('rating') },
      ratingAvg: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      texts, flagged: rows.filter((r) => r.flagged).length,
    };
  }

  /** Freitext einer Antwort aus- oder wieder einblenden; remove: Antwort ganz löschen */
  setHidden(id, hidden) { this.db.prepare('UPDATE survey_answers SET hidden = ? WHERE id = ?').run(hidden ? 1 : 0, Math.trunc(Number(id))); }
  remove(id) { this.db.prepare('DELETE FROM survey_answers WHERE id = ?').run(Math.trunc(Number(id))); }

  /** CSV-Export einer Saison (Semikolon, UTF-8 mit BOM für Tabellenprogramme); ausgeblendete Texte bleiben leer */
  csv(season, { withFlagged = false } = {}) {
    const s = Math.trunc(Number(season));
    const rows = this.db.prepare('SELECT season, day, fun, fun_text, annoy, annoy_text, rating, flagged, hidden FROM survey_answers WHERE season = ? ORDER BY id').all(s);
    const cell = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[;"\n\r]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };
    const head = ['Saison', 'Monat', 'Spaß (Auswahl)', 'Spaß (Text)', 'Genervt (Auswahl)', 'Genervt (Text)', 'Note', 'Markiert'];
    const body = rows.map((r) => {
      const hideText = r.hidden || (r.flagged && !withFlagged);
      return [r.season, r.day, r.fun, hideText ? '' : r.fun_text, r.annoy, hideText ? '' : r.annoy_text, r.rating, r.flagged ? 'ja' : 'nein'].map(cell).join(';');
    });
    return `﻿${[head.join(';'), ...body].join('\r\n')}\r\n`;
  }

  /** Aufbewahrung: Antworten älter als datSurveyKeepDays (0 = nie) löschen; Teilnahme-Hashes beendeter Saisons ebenso */
  purge(currentSeason) {
    const days = Number(this.cfg().datSurveyKeepDays) || 0;
    let n = 0;
    if (days > 0) {
      const p = tzParts(this.now() - days * DAY, this.cfg().timezone ?? 'Europe/Berlin');
      n += Number(this.db.prepare('DELETE FROM survey_answers WHERE day < ?').run(`${p.y}-${String(p.m).padStart(2, '0')}`).changes);
    }
    // Hashes braucht es nur, solange die Umfrage offen ist (zuletzt beendete Saison)
    if (Number.isFinite(currentSeason)) n += Number(this.db.prepare('DELETE FROM survey_done WHERE season < ?').run(currentSeason - 1).changes);
    return n;
  }
}
