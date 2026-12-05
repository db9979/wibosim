// Web Push ohne fremde Bibliothek (Team App): Verschlüsselung der Nachricht nach RFC 8291 (aes128gcm, RFC 8188) und
// Anmeldung beim Push-Dienst nach RFC 8292 (VAPID, ES256-JWT). Nur node:crypto – auf dem Pi keine neue Abhängigkeit.
import crypto from 'node:crypto';

export const b64u = (buf) => Buffer.from(buf).toString('base64url');
export const unb64u = (s) => Buffer.from(String(s ?? ''), 'base64url');

const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

/** P-256-Schlüsselpaar als Rohbytes: öffentlich 65 Bytes (0x04‖x‖y), privat 32 Bytes */
export function newKeyPair() {
  const e = crypto.createECDH('prime256v1');
  e.generateKeys();
  return { publicKey: e.getPublicKey(), privateKey: e.getPrivateKey() };
}

/** öffentlichen Schlüssel zum privaten berechnen (prüft zugleich, dass der private Schlüssel gültig ist) */
export function publicOf(privateKey) {
  const e = crypto.createECDH('prime256v1');
  e.setPrivateKey(Buffer.from(privateKey));
  return e.getPublicKey();
}

/** Rohschlüssel → KeyObject für ES256-Signaturen */
export function signingKey(publicKey, privateKey) {
  const pub = Buffer.from(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID: öffentlicher Schlüssel muss 65 Bytes (unkomprimiert) lang sein');
  return crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: b64u(privateKey) }, format: 'jwk' });
}

/**
 * Nachricht für ein Abo verschlüsseln (RFC 8291, ein Datensatz, Inhaltskodierung aes128gcm).
 * @param {Buffer|string} plaintext
 * @param {{p256dh: Buffer|string, auth: Buffer|string}} sub Schlüssel des Browsers (Rohbytes oder base64url)
 * @param {{salt?: Buffer, asPrivate?: Buffer, rs?: number}} [opt] nur für Testvektoren: feste Zufallswerte
 * @returns {Buffer} Kopf (Salz, Datensatzgröße, Absenderschlüssel) + Chiffretext mit Prüfsumme
 */
export function encrypt(plaintext, sub, { salt = crypto.randomBytes(16), asPrivate = null, rs = 4096 } = {}) {
  const uaPublic = typeof sub.p256dh === 'string' ? unb64u(sub.p256dh) : Buffer.from(sub.p256dh);
  const authSecret = typeof sub.auth === 'string' ? unb64u(sub.auth) : Buffer.from(sub.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Ungültiger Geräteschlüssel (p256dh)');
  if (authSecret.length < 16) throw new Error('Ungültiges Geräte-Geheimnis (auth)');
  const ecdh = crypto.createECDH('prime256v1');
  if (asPrivate) ecdh.setPrivateKey(Buffer.from(asPrivate)); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hkdf(authSecret, secret, keyInfo, 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const data = Buffer.concat([Buffer.from(plaintext), Buffer.from([2])]);   // 0x02: letzter Datensatz, keine Auffüllung
  if (data.length + 16 > rs) throw new Error('Nachricht zu lang für einen Datensatz');
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(rs, 16);
  head[20] = asPublic.length;
  return Buffer.concat([head, asPublic, body]);
}

/**
 * Entschlüsseln (Gegenstück, Sicht des Browsers). Für Tests und den lokalen Prüf-Push-Dienst.
 * @param {Buffer} msg @param {{privateKey: Buffer, publicKey: Buffer, auth: Buffer}} ua
 */
export function decrypt(msg, ua) {
  const salt = msg.subarray(0, 16), rs = msg.readUInt32BE(16), idlen = msg[20];
  const asPublic = msg.subarray(21, 21 + idlen), body = msg.subarray(21 + idlen);
  if (body.length > rs) throw new Error('Mehr als ein Datensatz wird nicht unterstützt');
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(ua.privateKey));
  const secret = ecdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), Buffer.from(ua.publicKey), asPublic]);
  const ikm = hkdf(Buffer.from(ua.auth), secret, keyInfo, 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(body.subarray(body.length - 16));
  const plain = Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]);
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;              // Auffüllung entfernen
  if (end < 0 || plain[end] !== 2) throw new Error('Ungültiger Abschluss des Datensatzes');
  return plain.subarray(0, end);
}

/**
 * VAPID-Kopfzeile (RFC 8292): signiertes JWT mit Zielgruppe (Herkunft des Push-Dienstes), Ablauf und Kontakt.
 * @param {{endpoint: string, subject: string, publicKey: Buffer, key: crypto.KeyObject, now?: number, ttlSec?: number}} o
 */
export function vapidHeader({ endpoint, subject, publicKey, key, now = Date.now(), ttlSec = 12 * 3600 }) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + Math.min(ttlSec, 24 * 3600), sub: subject }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${b64u(publicKey)}`;
}

/** JWT prüfen (Tests, Prüf-Push-Dienst): Signatur mit dem öffentlichen Schlüssel aus k=, liefert die Angaben */
export function verifyVapid(header) {
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(String(header ?? ''));
  if (!m) throw new Error('Kein VAPID-Kopf');
  const pub = unb64u(m[4]);
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
  const ok = crypto.verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: 'ieee-p1363' }, unb64u(m[3]));
  if (!ok) throw new Error('VAPID-Signatur ungültig');
  return { header: JSON.parse(unb64u(m[1])), claims: JSON.parse(unb64u(m[2])), k: m[4] };
}
