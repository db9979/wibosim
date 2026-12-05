// Lokaler Prüf-Push-Dienst (Team App, nur Tests): nimmt Pushes wie Apple/Google an, prüft das VAPID-JWT und
// entschlüsselt die Nachricht mit den Schlüsseln eines simulierten Geräts – so ist die Verschlüsselung Ende zu Ende geprüft.
//   const fp = await fakePushService();  const dev = fp.device();   // dev.subscription → POST /api/push/subscribe
//   … fp.messages → [{id, json, claims, headers}] ;  fp.status.set(id, 410) → Antwort für dieses Gerät
import http from 'node:http';
import crypto from 'node:crypto';
import { decrypt, verifyVapid, newKeyPair, b64u } from '../src/webpushcrypto.js';

export async function fakePushService({ port = 0 } = {}) {
  const devices = new Map();     // id → {privateKey, publicKey, auth}
  const messages = [];
  const status = new Map();      // id → HTTP-Status (Vorgabe 201)
  const waiters = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const id = decodeURIComponent(req.url.replace(/^\/push\//, ''));
      const code = status.get(id) ?? (devices.has(id) ? 201 : 404);
      if (code >= 300) { res.writeHead(code).end(); return; }
      try {
        const v = verifyVapid(req.headers.authorization);
        const plain = decrypt(Buffer.concat(chunks), devices.get(id));
        const m = { id, json: JSON.parse(plain.toString('utf8')), claims: v.claims, k: v.k, headers: req.headers };
        messages.push(m);
        for (const w of waiters.splice(0)) w(m);
        res.writeHead(201).end();
      } catch (e) {
        messages.push({ id, error: e.message });
        res.writeHead(400).end(e.message);
      }
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const host = `127.0.0.1:${server.address().port}`;
  return {
    host,
    messages,
    status,
    /** simuliertes Gerät (Browser) mit eigenem Schlüsselpaar und Geheimnis */
    device(id = crypto.randomBytes(6).toString('hex')) {
      const k = newKeyPair();
      const auth = crypto.randomBytes(16);
      devices.set(id, { ...k, auth });
      return { id, endpoint: `http://${host}/push/${id}`, subscription: { endpoint: `http://${host}/push/${id}`, keys: { p256dh: b64u(k.publicKey), auth: b64u(auth) } } };
    },
    next: () => new Promise((r) => waiters.push(r)),
    close: () => new Promise((r) => server.close(r)),
  };
}
