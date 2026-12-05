// Grundgerüst der HTTP-Seite: Sicherheits-Kopfzeilen, Body-Parser, Prüfung auf gefährliche Schlüssel und statische
// Dateien (vorgepackt über staticzip.js) am Anfang; am Ende /admin, 404 für unbekannte API-Pfade und die
// Fehlerbehandlung (kurze JSON-Antworten, nie Stacktrace oder Pfade).
import express from 'express';
import { staticZip } from '../staticzip.js';
import { badKeys } from '../server/security.js';
import { pwaStatic } from '../webpush.js';   // Team App

/** Express-App mit allem, was vor den Routen kommt */
export function createApp({ metrics, PUBLIC }) {
  const app = express();
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? true : process.env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    metrics.httpRequests++;
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss: http://127.0.0.1:* http://localhost:*; frame-ancestors 'none'; base-uri 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    });
    next();
  });
  const jsonSmall = express.json({ limit: '64kb' });
  const jsonBug = express.json({ limit: '4mb' });   // Fehlerberichte mit Screenshot
  app.use((req, res, next) => (req.path === '/api/bugreport' && req.method === 'POST' ? jsonBug : jsonSmall)(req, res, next));
  app.use('/api', (req, res, next) => (badKeys(req.body) ? res.status(400).json({ error: 'Ungültige Anfrage' }) : next()));
  // Kein langes Zwischenspeichern: nach einem Update sollen alle Clients sofort die neuen Dateien bekommen (ETag spart die Übertragung)
  app.use(pwaStatic(PUBLIC));   // Team App: /sw.js (Service-Worker-Allowed, no-cache) und /manifest.json – vor staticZip
  app.use(staticZip(PUBLIC));   // Brotli/gzip, einmal gepackt und zwischengespeichert (Team Netz, staticzip.js)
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
