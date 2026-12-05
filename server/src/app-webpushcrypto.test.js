// Team App: Web-Push-Verschlüsselung gegen die Testvektoren aus RFC 8291 (Anhang A) und VAPID-JWT nach RFC 8292.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { encrypt, decrypt, publicOf, newKeyPair, signingKey, vapidHeader, verifyVapid, b64u, unb64u } from './webpushcrypto.js';

// RFC 8291, Anhang A
const V = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  ecdhSecret: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  ikm: 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonce: '4h_95klXJ5E_qnoN',
  message: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

test('RFC 8291: Schlüssel und Zwischenwerte der Testvektoren', () => {
  assert.equal(b64u(publicOf(unb64u(V.asPrivate))), V.asPublic);
  assert.equal(b64u(publicOf(unb64u(V.uaPrivate))), V.uaPublic);
  const e = crypto.createECDH('prime256v1');
  e.setPrivateKey(unb64u(V.asPrivate));
  assert.equal(b64u(e.computeSecret(unb64u(V.uaPublic))), V.ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), unb64u(V.uaPublic), unb64u(V.asPublic)]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', unb64u(V.ecdhSecret), unb64u(V.auth), keyInfo, 32));
  assert.equal(b64u(ikm), V.ikm);
  assert.equal(b64u(Buffer.from(crypto.hkdfSync('sha256', ikm, unb64u(V.salt), Buffer.from('Content-Encoding: aes128gcm\0'), 16))), V.cek);
  assert.equal(b64u(Buffer.from(crypto.hkdfSync('sha256', ikm, unb64u(V.salt), Buffer.from('Content-Encoding: nonce\0'), 12))), V.nonce);
});

test('RFC 8291: verschlüsselte Nachricht stimmt Byte für Byte, Entschlüsseln liefert den Klartext', () => {
  const out = encrypt(unb64u(V.plaintext), { p256dh: V.uaPublic, auth: V.auth }, { salt: unb64u(V.salt), asPrivate: unb64u(V.asPrivate) });
  assert.equal(b64u(out), V.message);
  // Kopf: Salz, rs = 4096, idlen = 65, Absenderschlüssel
  assert.equal(out.readUInt32BE(16), 4096);
  assert.equal(out[20], 65);
  assert.equal(b64u(out.subarray(21, 86)), V.asPublic);
  const plain = decrypt(unb64u(V.message), { privateKey: unb64u(V.uaPrivate), publicKey: unb64u(V.uaPublic), auth: unb64u(V.auth) });
  assert.equal(plain.toString(), 'When I grow up, I want to be a watermelon');
});

test('Verschlüsselung: zufällige Schlüssel und Salz, Rundreise, Manipulation fällt auf, Prüfung der Eingaben', () => {
  const ua = newKeyPair();
  const auth = crypto.randomBytes(16);
  const msg = JSON.stringify({ t: 'Kursalarm NVLT', b: 'NVLT steigt über 150,00 €', u: '/#firma/NVLT' });
  const a = encrypt(msg, { p256dh: ua.publicKey, auth });
  const b = encrypt(msg, { p256dh: b64u(ua.publicKey), auth: b64u(auth) });
  assert.notEqual(b64u(a), b64u(b), 'jedes Mal neues Salz und neuer Absenderschlüssel');
  assert.equal(decrypt(a, { ...ua, auth }).toString(), msg);
  assert.equal(decrypt(b, { ...ua, auth }).toString(), msg);
  const bad = Buffer.from(a); bad[bad.length - 3] ^= 1;
  assert.throws(() => decrypt(bad, { ...ua, auth }));
  assert.throws(() => decrypt(a, { ...ua, auth: crypto.randomBytes(16) }), 'falsches Geheimnis');
  assert.throws(() => encrypt('x', { p256dh: Buffer.alloc(65), auth }));
  assert.throws(() => encrypt('x', { p256dh: ua.publicKey, auth: Buffer.alloc(4) }), /auth/);
  assert.throws(() => encrypt('x'.repeat(5000), { p256dh: ua.publicKey, auth }), /zu lang/);
});

test('VAPID (RFC 8292): ES256-JWT mit aud = Herkunft des Push-Dienstes, exp höchstens 24 h, sub, Signatur prüfbar', () => {
  const k = newKeyPair();
  const key = signingKey(k.publicKey, k.privateKey);
  const now = Date.UTC(2026, 11, 5, 12, 0, 0);
  const h = vapidHeader({ endpoint: 'https://web.push.apple.com/QGuQyavXutnMcfZ4ZqzP3w', subject: 'https://wibosim.example', publicKey: k.publicKey, key, now });
  assert.match(h, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  const v = verifyVapid(h);
  assert.deepEqual(v.header, { typ: 'JWT', alg: 'ES256' });
  assert.equal(v.claims.aud, 'https://web.push.apple.com');
  assert.equal(v.claims.sub, 'https://wibosim.example');
  assert.equal(v.claims.exp, now / 1000 + 12 * 3600);
  assert.equal(v.k, b64u(k.publicKey));
  assert.equal(unb64u(h.split('.')[2].split(',')[0]).length, 64, 'Signatur im JOSE-Format (r‖s, 64 Bytes), nicht DER');
  const long = verifyVapid(vapidHeader({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', subject: 'mailto:spielleitung@example.org', publicKey: k.publicKey, key, now, ttlSec: 7 * 86400 }));
  assert.ok(long.claims.exp - now / 1000 <= 24 * 3600, 'nie länger als 24 Stunden');
  // fremder Schlüssel in k= → Signatur ungültig
  const other = newKeyPair();
  const forged = h.replace(/k=[\w-]+$/, `k=${b64u(other.publicKey)}`);
  assert.throws(() => verifyVapid(forged), /ungültig/);
  // passt öffentlicher nicht zum privaten Schlüssel: Signatur mit dem echten privaten, Prüfung scheitert
  assert.throws(() => signingKey(Buffer.alloc(64), k.privateKey), /65 Bytes/);
});
