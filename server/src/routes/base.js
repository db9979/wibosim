// Grundgerüst der HTTP-Seite: Sicherheits-Kopfzeilen, Body-Parser, Prüfung auf gefährliche Schlüssel und statische
// Dateien (vorgepackt über staticzip.js) am Anfang; am Ende /admin, 404 für unbekannte API-Pfade und die
// Fehlerbehandlung (kurze JSON-Antworten, nie Stacktrace oder Pfade).
import express from 'express';
import { staticZip } from '../staticzip.js';
import { badKeys, untrustedProxy, PROXY_WARNING } from '../server/security.js';
import { pwaStatic } from '../webpush.js';   // Team App

/**
 * Content-Security-Policy: Verbindungen nur zum eigenen Server (WebSocket ws/wss nur auf den eigenen Host, nicht
 * beliebige) und zur lokalen Taby-Brücke (http://127.0.0.1, localhost); Formulare nur an den eigenen Server.
 * Host aus der Anfrage – nur übernommen, wenn er wie ein Hostname/IP mit Port aussieht.
 */
// img-src blob:: Nachrichtenbilder der Stufe 3 werden im Browser gezeichnet und als Blob-URL angezeigt (art/v3/raster.js)
export function cspFor(host) {
  const h = String(host ?? '');
  const ok = /^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/.test(h) || /^\[[0-9A-Fa-f:.]{2,45}\](:\d{1,5})?$/.test(h);
  const ws = ok ? ` ws://${h} wss://${h}` : '';
  return `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'${ws} http://127.0.0.1:* http://localhost:*; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'`;
}
/** Gerätefunktionen, die das Spiel nicht braucht, für die Seite und alle Einbettungen abschalten (Web Serial nur für die eigene Seite: Firmware-Installation des Infomonitors) */
export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(self), midi=(), browsing-topics=()';

/** Express-App mit allem, was vor den Routen kommt */
export function createApp({ metrics, PUBLIC, bugLimit = null, authed = () => false }) {
  const app = express();
  const tp = process.env.TRUST_PROXY;
  if (tp) app.set('trust proxy', tp === 'true' ? true : tp);
  // „true“ vertraut jedem direkten Absender: ist der Port im Netz erreichbar, kann sich jeder per X-Forwarded-For eine
  // beliebige Adresse geben und alle Grenzen je Adresse umgehen (Sicherheitsprüfung M3). Eine reine Zahl wird als
  // Adresse gelesen (Express) und wirkt praktisch nie – beides deutlich melden.
  if (tp === 'true') console.warn('[http] WARNUNG: TRUST_PROXY=true vertraut jedem Absender – Ratenbegrenzung und Login-Bremse lassen sich per X-Forwarded-For umgehen. Besser die Adresse bzw. das Netz des Proxys eintragen (docs/BETRIEB.md, „Hinter einem Proxy“).');
  else if (/^\d+$/.test(String(tp ?? ''))) console.warn(`[http] WARNUNG: TRUST_PROXY=${tp} ist keine Proxy-Adresse und wirkt nicht – die Adresse bzw. das Netz des Proxys eintragen (docs/BETRIEB.md, „Hinter einem Proxy“).`);
  app.disable('x-powered-by');
  // Proxy ohne passendes TRUST_PROXY: deutlich ins Protokoll (höchstens einmal je Stunde), sonst unverändert weiter
  let proxyWarnAt = 0;
  app.use((req, res, next) => {
    if (Date.now() - proxyWarnAt > 3_600_000 && untrustedProxy(app.get('trust proxy fn'), req.socket.remoteAddress, req.headers['x-forwarded-for'])) {
      proxyWarnAt = Date.now();
      console.warn(`[http] ${PROXY_WARNING.replace('%s', req.socket.remoteAddress)}`);
    }
    next();
  });
  app.use((req, res, next) => {
    metrics.httpRequests++;
    res.set({
      'Content-Security-Policy': cspFor(req.headers.host),
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': PERMISSIONS_POLICY,
    });
    next();
  });
  const jsonSmall = express.json({ limit: '64kb' });
  const jsonBug = express.json({ limit: '4mb' });       // Fehlerberichte angemeldeter Spieler (mit Screenshot)
  const jsonBugAnon = express.json({ limit: '256kb' }); // ohne Anmeldung: kein Screenshot, nur Text und Protokolle
  // Fehlerberichte (Sicherheitsprüfung L3): Ratenbegrenzung je Adresse VOR dem Einlesen des Bodys, großer Body nur mit
  // gültiger Anmeldung
  const jsonWerk = express.json({ limit: '1mb' });      // Import der Text-Werkstatt (nur angemeldet, Admin prüft die Route)
  app.use((req, res, next) => {
    if (req.path === '/api/admin/werkstatt/import' && req.method === 'POST' && authed(req)) return jsonWerk(req, res, next);
    if (req.path !== '/api/bugreport' || req.method !== 'POST') return jsonSmall(req, res, next);
    const parse = () => (authed(req) ? jsonBug : jsonBugAnon)(req, res, next);
    return bugLimit ? bugLimit(req, res, parse) : parse();
  });
  app.use('/api', (req, res, next) => (badKeys(req.body) ? res.status(400).json({ error: 'Ungültige Anfrage' }) : next()));
  // Kein langes Zwischenspeichern: nach einem Update sollen alle Clients sofort die neuen Dateien bekommen (ETag spart die Übertragung)
  app.use(pwaStatic(PUBLIC));   // Team App: /sw.js (Service-Worker-Allowed, no-cache) und /manifest.json – vor staticZip
  app.use(staticZip(PUBLIC, { prewarm: process.env.NODE_ENV !== 'test' }));   // Brotli/gzip, im Hintergrund vorgepackt (Team Netz, staticzip.js)
  app.use(express.static(PUBLIC, { maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
  return app;
}

/** Abschluss nach allen Routen: Admin-Seite, 404 für /api, Fehlerbehandlung */
export function finishApp(app, { PUBLIC }) {
  app.get('/admin', (req, res) => res.sendFile('admin.html', { root: PUBLIC }));   // root: sonst 404, wenn ein Elternordner mit Punkt beginnt
  app.use('/api', (req, res) => res.status(404).json({ error: 'Nicht gefunden' }));
  // Fehler beim Einlesen des Bodys an /mcp (kaputtes JSON, zu groß): JSON-RPC-Fehler ohne Stacktrace
  app.use((err, req, res, next) => {
    if (req.path !== '/mcp') return next(err);
    const big = err?.type === 'entity.too.large';
    res.status(big ? 413 : 400).set('Cache-Control', 'no-store').json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: big ? 'Anfrage zu groß (höchstens 64 KB)' : 'Ungültiges JSON' } });
  });
  // alle übrigen Fehler (kaputtes JSON, zu großer Body, Programmfehler): kurze JSON-Antwort, nie Stacktrace oder Pfade
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const st = Number(err?.status ?? err?.statusCode);
    const status = st >= 400 && st < 600 ? st : 500;
    if (status >= 500) console.error('[http]', err);
    const error = err?.type === 'entity.too.large' ? 'Anfrage zu groß' : err?.type === 'entity.parse.failed' ? 'Ungültiges JSON'
      : status < 500 ? 'Ungültige Anfrage' : 'Interner Fehler – bitte später erneut versuchen';
    res.status(status).json({ error });
  });
}
