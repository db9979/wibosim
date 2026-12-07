// Eigene Bilder (images.js): Prüfung der Dateien (Signatur, Aufbau, Abmessungen, Größe, Polyglot), Grenzen,
// Moderation, Datenexport und Kontolöschung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import zlib from 'node:zlib';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-img-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { inspectImage, Images, MAX_BYTES } = await import('./images.js');
const { deleteAccount, exportData } = await import('./privacy.js');

Object.assign(settings.game, { rivalsEnabled: false });
settings.news.enabled = false;

// ---------------------------------------------------------------- Testbilder
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (type, data = Buffer.alloc(0)) => { const t = Buffer.from(type, 'latin1'); return Buffer.concat([u32(data.length), t, data, u32(zlib.crc32(Buffer.concat([t, data])))]); };
/** echtes PNG (RGB, Rauschen, damit es nicht zu klein komprimiert) */
export function png(w, h, { extra = [], seed = 1 } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let x = seed;
  for (let i = 0; i < raw.length; i++) { x = (x * 1103515245 + 12345) >>> 0; raw[i] = i % (w * 3 + 1) === 0 ? 0 : (x >>> 24) & 0x0f; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND')]);
}
/** WebP mit verlustfreiem Block (nur Kopf und etwas Inhalt – geprüft wird der Aufbau, nicht das Bild) */
function webp(w, h, { chunks = [], vp8x = null } = {}) {
  const bits = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14);
  const d = Buffer.alloc(5 + 40, 7); d[0] = 0x2f; d.writeUInt32LE(bits >>> 0, 1);
  const ck = (t, data) => { const pad = data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0); const hd = Buffer.alloc(8); hd.write(t, 0, 'latin1'); hd.writeUInt32LE(data.length, 4); return Buffer.concat([hd, data, pad]); };
  const parts = [];
  if (vp8x) { const x = Buffer.alloc(10); x[0] = vp8x.flags ?? 0; x.writeUIntLE(w - 1, 4, 3); x.writeUIntLE(h - 1, 7, 3); parts.push(ck('VP8X', x)); }
  for (const [t, data] of chunks) parts.push(ck(t, data));
  parts.push(ck('VP8L', d));
  const body = Buffer.concat([Buffer.from('WEBP'), ...parts]);
  const hd = Buffer.alloc(8); hd.write('RIFF', 0, 'latin1'); hd.writeUInt32LE(body.length, 4);
  return Buffer.concat([hd, body]);
}
/** JPEG-Gerüst: SOI, APP0, SOF0 mit Größe, SOS, Daten, EOI */
function jpeg(w, h, { com = null, exif = null } = {}) {
  const seg = (m, data) => { const b = Buffer.alloc(4); b[0] = 0xff; b[1] = m; b.writeUInt16BE(data.length + 2, 2); return Buffer.concat([b, data]); };
  const sof = Buffer.alloc(15); sof[0] = 8; sof.writeUInt16BE(h, 1); sof.writeUInt16BE(w, 3); sof[5] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')), ...(exif ? [seg(0xe1, Buffer.from(exif, 'latin1'))] : []), ...(com ? [seg(0xfe, Buffer.from(com, 'latin1'))] : []),
    seg(0xc0, sof), seg(0xda, Buffer.alloc(10)), Buffer.alloc(200, 0x55), Buffer.from([0xff, 0xd9])]);
}

test('Prüfung: gültige PNG, WebP und JPEG mit richtiger Größe', () => {
  const pg = png(256, 256);
  const r = inspectImage(pg, { px: 256 });
  assert.deepEqual({ ...r, data: undefined }, { mime: 'image/png', w: 256, h: 256, ext: 'png', data: undefined });
  assert.ok(r.data.equals(pg), 'sauberes PNG bleibt unverändert');
  assert.equal(inspectImage(webp(128, 128), { px: 128 }).mime, 'image/webp');
  assert.equal(inspectImage(webp(128, 128, { vp8x: {}, chunks: [['ALPH', Buffer.alloc(9)]] }), { px: 128 }).ext, 'webp');
  const jr = inspectImage(jpeg(256, 256), { px: 256 });
  assert.equal(jr.mime, 'image/jpeg'); assert.equal(jr.ext, 'jpg');
  assert.ok(jr.data.equals(jpeg(256, 256)));
});

test('Prüfung: falsche Abmessungen, zu groß, falsches Format', () => {
  assert.throws(() => inspectImage(png(255, 256), { px: 256 }), /genau 256×256/);
  assert.throws(() => inspectImage(webp(256, 256), { px: 128 }), /genau 128×128/);
  assert.throws(() => inspectImage(jpeg(300, 300), { px: 256 }), /256×256/);
  const big = png(256, 256);
  assert.throws(() => inspectImage(Buffer.concat([big, Buffer.alloc(MAX_BYTES)]), { px: 256 }), /zu groß/);
  // GIF, SVG, HTML – auch wenn sie sich als PNG ausgeben
  assert.throws(() => inspectImage(Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;' + ' '.repeat(10), 'latin1')), /Nur PNG, JPEG oder WebP/);
  assert.throws(() => inspectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), /Nur PNG, JPEG oder WebP/);
  assert.throws(() => inspectImage(Buffer.from('<!doctype html><html><body>hallo</body></html>')), /Nur PNG, JPEG oder WebP/);
  assert.throws(() => inspectImage(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('<html><script>alert(1)</script></html>')])), /PNG/);
  assert.throws(() => inspectImage(Buffer.alloc(4)), /Keine Bilddatei/);
});

test('Bereinigung: Text, EXIF/GPS, XMP, Kommentare und ICC werden entfernt', () => {
  const clean = png(256, 256);
  const withText = png(256, 256, { extra: [chunk('tEXt', Buffer.from('c\0<script>alert(1)</script>')), chunk('eXIf', Buffer.from('MM\0*GPSLatitude')), chunk('iDOT', Buffer.alloc(28)), chunk('pHYs', Buffer.alloc(9))] });
  const r = inspectImage(withText, { px: 256 });
  assert.doesNotMatch(r.data.toString('latin1'), /script|GPS|iDOT|tEXt|eXIf/);
  assert.match(r.data.toString('latin1'), /pHYs/, 'Pixelgröße bleibt');
  assert.equal(r.data.length, clean.length + 21);
  // WebP: EXIF/XMP/ICC weg, Kennzeichen in VP8X gelöscht, RIFF-Länge stimmt
  const w = inspectImage(webp(128, 128, { vp8x: { flags: 0x2c | 0x10 }, chunks: [['ICCP', Buffer.alloc(12, 3)], ['EXIF', Buffer.from('GPS-Daten')], ['XMP ', Buffer.from('<x:xmpmeta>')], ['ALPH', Buffer.alloc(9)]] }), { px: 128 });
  const ws = w.data.toString('latin1');
  assert.doesNotMatch(ws, /ICCP|EXIF|XMP |GPS/);
  assert.equal(w.data.readUInt32LE(4) + 8, w.data.length);
  assert.equal(w.data[20] & 0x2c, 0);
  assert.equal(w.data[20] & 0x10, 0x10, 'Alpha-Kennzeichen bleibt');
  assert.doesNotThrow(() => inspectImage(w.data, { px: 128 }), 'bereinigte Datei ist wieder gültig');
  // JPEG: Kommentar und EXIF weg
  const j = inspectImage(jpeg(256, 256, { com: '<script>alert(1)</script>', exif: 'Exif\0\0GPS' }), { px: 256 });
  assert.doesNotMatch(j.data.toString('latin1'), /script|Exif|GPS/);
  assert.ok(j.data.equals(jpeg(256, 256)));
});

test('Prüfung: Polyglot-Dateien und versteckte Daten werden abgelehnt', () => {
  // HTML hinter IEND
  assert.throws(() => inspectImage(Buffer.concat([png(256, 256), Buffer.from('<html><script>alert(1)</script>')]), { px: 256 }), /weitere Daten/);
  // unbekannter kritischer Block
  assert.throws(() => inspectImage(png(256, 256, { extra: [chunk('ABCD', Buffer.alloc(4))] }), { px: 256 }), /nicht erlaubten Block \(ABCD\)/);
  // Markup in den Bilddaten selbst (Polyglot über einen Bildblock, der bleiben muss)
  assert.throws(() => inspectImage(png(256, 256, { extra: [chunk('IDAT', Buffer.from('<svg onload=alert(1)>'))] }), { px: 256 }), /unzulässige Daten/);
  assert.throws(() => inspectImage(png(256, 256, { extra: [chunk('tRNS', Buffer.from('<html><body>'))] }), { px: 256 }), /unzulässige Daten/);
  // falsche Prüfsumme
  const p = png(256, 256); p[60] ^= 0xff;
  assert.throws(() => inspectImage(p, { px: 256 }), /beschädigt/);
  // WebP: Metadaten, Animation, Anhang hinter dem RIFF
  assert.throws(() => inspectImage(webp(128, 128, { vp8x: { flags: 0x02 } }), { px: 128 }), /Animierte/);
  assert.throws(() => inspectImage(Buffer.concat([webp(128, 128), Buffer.from('<html>')]), { px: 128 }), /weitere Daten/);
  assert.throws(() => inspectImage(webp(128, 128, { vp8x: {}, chunks: [['VP8L', Buffer.from([0x2f, 0xff, 0xff, 0xff, 0xff, 0])]] }), { px: 128 }), /widersprechen/);
  assert.throws(() => inspectImage(webp(128, 128, { chunks: [['ANIM', Buffer.alloc(6)]] }), { px: 128 }), /Animierte/);
  // JPEG: Markup im Bildinhalt, andere Kodierung, Anhang hinter EOI
  const jp = jpeg(256, 256); jp.write('<script>', 200, 'latin1');
  assert.throws(() => inspectImage(jp, { px: 256 }), /unzulässige Daten/);
  const j3 = jpeg(256, 256); j3[j3.indexOf(Buffer.from([0xff, 0xc0])) + 1] = 0xc3;
  assert.throws(() => inspectImage(j3, { px: 256 }), /nicht unterstützter Kodierung/);
  assert.throws(() => inspectImage(Buffer.concat([jpeg(256, 256), Buffer.from('<html>')]), { px: 256 }), /weitere Daten/);
});

// ---------------------------------------------------------------- Verwaltung mit echtem Spiel
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-img-g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const sent = [];
  const images = g.images = new Images({ game: g, cfg: () => settings.game, broadcast: (m) => sent.push(m), now: () => clock.t });
  return { g, clock, images, sent };
}
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const inbox = (p) => (p.inbox ?? []).map((n) => n.title);

test('Avatar: sofort sichtbar, ersetzt das alte, Grenzen je Tag, Entfernen', async () => {
  const { g, clock, images, sent } = setup();
  const a = await reg(g, 'Anna');
  a.bot = { score: 0, signals: {}, level: 'ok', since: 0, notifiedAt: 0, checks: 3 };   // von der Bot-Erkennung geprüft – darf trotzdem
  const r = images.upload(a, 'avatar', png(256, 256));
  assert.ok(r.avatar.ok.file.endsWith('.png'));
  assert.equal(images.publicMap().av.Anna, r.avatar.ok.file);
  assert.equal(sent.at(-1).type, 'imgs');
  // Auslieferung
  const f = images.file(r.avatar.ok.file);
  assert.equal(f.mime, 'image/png'); assert.ok(f.ok);
  assert.equal(images.file('../../etc/passwd'), null);
  assert.equal(images.file(`${'0'.repeat(64)}.png`), null);
  // Wechsel höchstens einmal je Tag (Einstellung)
  assert.throws(() => images.upload(a, 'avatar', png(256, 256, { seed: 2 })), /Bildwechsel erst wieder/);
  clock.t += 25 * 3_600_000;
  const r2 = images.upload(a, 'avatar', png(256, 256, { seed: 2 }));
  assert.notEqual(r2.avatar.ok.file, r.avatar.ok.file);
  assert.equal(images.file(r.avatar.ok.file), null, 'ersetztes Bild ist gelöscht');
  assert.equal(g.store.db.prepare("SELECT COUNT(*) AS n FROM images WHERE owner = ?").get(a.id).n, 1);
  // Kontingent je Tag (bei ausgeschalteter Wechselpause)
  settings.game.imgChangeHours = 0; settings.game.imgDailyMax = 2;
  images.upload(a, 'avatar', png(256, 256, { seed: 3 }));
  assert.throws(() => images.upload(a, 'avatar', png(256, 256, { seed: 4 })), /Tageskontingent/);
  settings.game.imgChangeHours = 24; settings.game.imgDailyMax = 6;
  // Entfernen → zurück zum erzeugten Bild
  images.remove(a, 'avatar');
  assert.equal(images.publicMap().av.Anna, undefined);
  assert.throws(() => images.remove(a, 'avatar'), /Kein eigenes Bild/);
  // falsche Größe, Rivalen, Sperre, abgeschaltet
  clock.t += 25 * 3_600_000;
  assert.throws(() => images.upload(a, 'avatar', png(128, 128)), /256×256/);
  assert.throws(() => images.upload({ ...a, rival: true }, 'avatar', png(256, 256)), /Nur angemeldete Spieler/);
  assert.throws(() => images.upload(a, 'logo', png(128, 128)), /nur der Gründer/);
  settings.game.imgEnabled = false;
  assert.throws(() => images.upload(a, 'avatar', png(256, 256)), /abgeschaltet/);
  settings.game.imgEnabled = true;
});

test('Moderation: Avatare mit Freigabe, Meldungen, Ablehnen mit Grund, Upload-Sperre, Audit', async () => {
  const { g, images } = setup();
  const adm = await reg(g, 'Admina'); g.claimAdmin(adm, g.setupCode);
  const b = await reg(g, 'Bodo');
  const c = await reg(g, 'Clara');
  settings.game.imgAvatarReview = true;
  const r = images.upload(b, 'avatar', png(256, 256, { seed: 5 }));
  assert.equal(r.avatar.ok, null);
  assert.ok(r.avatar.pending.file);
  assert.equal(images.publicMap().av.Bodo, undefined, 'erst nach Freigabe sichtbar');
  assert.ok(images.file(r.avatar.pending.file), 'Vorschau für Besitzer und Spielleitung');
  assert.ok(inbox(adm).includes('Bild wartet auf Freigabe'));
  const q = images.adminList('pending');
  assert.equal(q.counts.pending, 1);
  assert.equal(q.list[0].owner, 'Bodo');
  assert.throws(() => images.adminAct(adm, q.list[0].id, 'reject', ''), /Grund/);
  images.adminAct(adm, q.list[0].id, 'approve');
  assert.ok(images.publicMap().av.Bodo);
  assert.ok(inbox(b).includes('Dein Profilbild wurde freigegeben'));
  settings.game.imgAvatarReview = false;
  // melden (nicht doppelt, nicht sich selbst, nur mit eigenem Bild)
  images.report(c, 'Bodo', 'anstößig');
  assert.throws(() => images.report(c, 'Bodo', 'nochmal'), /schon gemeldet/);
  assert.throws(() => images.report(b, 'Bodo'), /nicht melden/);
  assert.throws(() => images.report(b, 'Clara'), /kein eigenes Bild/);
  assert.ok(inbox(adm).includes('Bild gemeldet'));
  const rep = images.adminList('reported');
  assert.equal(rep.list.length, 1);
  assert.equal(rep.list[0].reports[0].reason, 'anstößig');
  // entfernen mit Grund: Bytes weg, Spieler benachrichtigt, darf sofort neu hochladen
  images.adminAct(adm, rep.list[0].id, 'remove', 'Echte Person ohne Recht am Bild');
  assert.equal(images.publicMap().av.Bodo, undefined);
  assert.equal(images.file(rep.list[0].file), null);
  assert.equal(g.store.db.prepare('SELECT bytes FROM images WHERE id = ?').get(rep.list[0].id).bytes, null);
  assert.ok(inbox(b).includes('Dein Profilbild wurde entfernt'));
  assert.equal(images.mine(b).avatar.rejected.reason, 'Echte Person ohne Recht am Bild');
  images.upload(b, 'avatar', png(256, 256, { seed: 6 }));
  // Upload-Sperre
  images.adminBan(adm, 'Clara', true);
  assert.throws(() => images.upload(c, 'avatar', png(256, 256)), /Sperre/);
  assert.deepEqual(images.adminList('pending').banned, ['Clara']);
  images.adminBan(adm, 'Clara', false);
  images.upload(c, 'avatar', png(256, 256, { seed: 7 }));
  const acts = g.store.auditLog(50).map((x) => x.action);
  for (const a of ['imgUpload', 'imgApprove', 'imgRemoveAdmin', 'imgBan', 'imgUnban']) assert.ok(acts.includes(a), a);
});

test('Firmenlogo: nur Gründer, erst nach Freigabe sichtbar, altes bleibt bis dahin, Firmenende räumt auf', async () => {
  const { g, images, clock } = setup();
  const adm = await reg(g, 'Admina'); g.claimAdmin(adm, g.setupCode);
  const f = await reg(g, 'Frieda');
  const pf = { id: 'F1', symbol: 'FRDA', name: 'Frieda Werke', status: 'startup', owner: f.id };
  g.firm.list.push(pf);
  const orig = g.firm.founderFirm.bind(g.firm);
  g.firm.founderFirm = (p) => (p.id === f.id ? pf : orig(p));
  const r = images.upload(f, 'logo', webp(128, 128));
  assert.ok(r.logo.pending.file.endsWith('.webp'));
  assert.equal(r.logo.firm.symbol, 'FRDA');
  assert.equal(images.publicMap().logo.FRDA, undefined, 'Pool-Logo bis zur Freigabe');
  const id1 = images.adminList('pending').list[0].id;
  images.adminAct(adm, id1, 'approve');
  const first = images.publicMap().logo.FRDA;
  assert.ok(first);
  assert.ok(inbox(f).includes('Dein Firmenlogo wurde freigegeben'));
  // neues Logo: bis zur Freigabe bleibt das alte sichtbar; abgelehnt → altes bleibt
  clock.t += 25 * 3_600_000;
  images.upload(f, 'logo', webp(128, 128, { chunks: [['ICCP', Buffer.alloc(12, 3)]], vp8x: {} }));
  assert.equal(images.publicMap().logo.FRDA, first);
  const id2 = images.adminList('pending').list[0].id;
  images.adminAct(adm, id2, 'reject', 'Echte Marke');
  assert.equal(images.publicMap().logo.FRDA, first);
  assert.ok(inbox(f).includes('Dein Firmenlogo wurde nicht freigegeben'));
  assert.equal(images.mine(f).logo.rejected.reason, 'Echte Marke');
  // nach der Ablehnung sofort ein neuer Versuch möglich
  images.upload(f, 'logo', png(128, 128));
  // Firma beendet → Logo verschwindet bei der Pflege
  pf.status = 'closed';
  assert.equal(images.publicMap().logo.FRDA, undefined);
  assert.ok(images.cleanup() >= 2);
  assert.equal(g.store.db.prepare("SELECT COUNT(*) AS n FROM images WHERE kind = 'logo' AND status != 'rejected'").get().n, 0);
});

test('Firmenlogo der Spielleitung: sofort sichtbar, ohne Selbstfreigabe', async () => {
  const { g, images } = setup();
  const adm = await reg(g, 'Admina'); g.claimAdmin(adm, g.setupCode);
  const pf = { id: 'F2', symbol: 'ADMW', name: 'Admina Werke', status: 'startup', owner: adm.id };
  g.firm.list.push(pf);
  const orig = g.firm.founderFirm.bind(g.firm);
  g.firm.founderFirm = (p) => (p.id === adm.id ? pf : orig(p));
  const r = images.upload(adm, 'logo', webp(128, 128));
  assert.ok(!r.logo.pending);
  assert.ok(images.publicMap().logo.ADMW);
  assert.equal(images.adminList('pending').counts.pending, 0);
});

test('Datenexport enthält die eigenen Bilder, Kontolöschung entfernt sie', async () => {
  const { g, images } = setup();
  const v = await reg(g, 'Viktor');
  const w = await reg(g, 'Wilma');
  images.upload(v, 'avatar', png(256, 256, { seed: 9 }));
  images.upload(w, 'avatar', png(256, 256, { seed: 10 }));
  images.report(w, 'Viktor', 'test');
  const ex = exportData(g, v);
  assert.equal(ex.bilder.length, 1);
  assert.equal(ex.bilder[0].status, 'sichtbar');
  assert.match(ex.bilder[0].daten, /^data:image\/png;base64,/);
  const file = images.publicMap().av.Viktor;
  deleteAccount(g, v);
  assert.equal(g.store.db.prepare('SELECT COUNT(*) AS n FROM images WHERE owner = ?').get(v.id).n, 0);
  assert.equal(images.file(file), null);
  assert.equal(images.publicMap().av.Viktor, undefined);
  assert.ok(images.publicMap().av.Wilma);
  // Meldungen des gelöschten Kontos bleiben anonym erhalten
  deleteAccount(g, w);
  assert.equal(g.store.db.prepare("SELECT COUNT(*) AS n FROM image_reports WHERE reporter = 'geloescht'").get().n, 1);
});
