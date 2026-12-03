// Laufzeit-Einstellungen: Defaults aus ENV, Änderungen über das Admin-Menü
// werden in DATA_DIR/settings.json gespeichert und überleben Neustarts.

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_FEEDS } from './news.js';

export const DATA_DIR = process.env.DATA_DIR ?? path.resolve('data');
const FILE = path.join(DATA_DIR, 'settings.json');
const num = (k, d) => (process.env[k] ? Number(process.env[k]) : d);

const DEFAULTS = {
  game: {
    tickMs: num('TICK_MS', 1000),
    dayMs: num('DAY_MS', 15 * 60_000),          // 1 Handelstag = 15 echte Minuten
    candleMs: num('CANDLE_MS', 10_000),
    cbEveryDays: num('CB_EVERY_DAYS', 2),        // Zentralbanksitzung alle n Handelstage
    billRoundMs: num('BILL_ROUND_MS', 5 * 60_000),
    startCash: num('START_CASH', 100_000),
    feeRate: num('FEE_RATE', 0.0005),            // 0,05 % Ordergebühr
    seasonDays: num('SEASON_DAYS', 14),          // Saisonlänge in echten Tagen
    newsImpact: num('NEWS_IMPACT', 1),           // Multiplikator für Nachrichtenwirkung
    registrationOpen: true,
    motd: 'Willkommen bei WiBoSim – viel Erfolg an der Börse!',
  },
  news: {
    enabled: true,
    feeds: process.env.NEWS_FEEDS ? process.env.NEWS_FEEDS.split(',').map((s) => s.trim()) : DEFAULT_FEEDS,
    intervalMin: num('NEWS_INTERVAL_MIN', 5),
    simulatedEveryMin: num('SIM_NEWS_MIN', 3),
  },
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: num('SMTP_PORT', 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'WiBoSim <noreply@wibosim.local>',
    baseUrl: process.env.BASE_URL ?? 'http://192.168.178.21:8086',
  },
};

function deepMerge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
  }
  return out;
}

let current = DEFAULTS;
try {
  current = deepMerge(DEFAULTS, JSON.parse(fs.readFileSync(FILE, 'utf8')));
} catch { /* noch keine Datei */ }

/** Live-Objekt – Engine liest bei jedem Tick daraus. */
export const settings = current;

export function updateSettings(patch) {
  for (const section of ['game', 'news', 'smtp']) {
    if (!patch[section]) continue;
    for (const [k, v] of Object.entries(patch[section])) {
      if (!(k in DEFAULTS[section])) continue;
      if (section === 'smtp' && k === 'pass' && v === '••••••') continue; // maskiert = unverändert
      const t = typeof DEFAULTS[section][k];
      if (t === 'number') { const n = Number(v); if (Number.isFinite(n)) settings[section][k] = n; }
      else if (t === 'boolean') settings[section][k] = v === true || v === 'true';
      else if (Array.isArray(DEFAULTS[section][k])) settings[section][k] = [].concat(v).map(String).filter(Boolean);
      else settings[section][k] = String(v);
    }
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(settings, null, 2));
  return settings;
}

/** Für das Admin-Menü: Passwort maskieren. */
export function publicSettings() {
  return { ...settings, smtp: { ...settings.smtp, pass: settings.smtp.pass ? '••••••' : '' } };
}
