#!/usr/bin/env node
// Ersatz für rmapi in Tests (RMAPI_BIN=…/fake-rmapi.mjs): keine Netzverbindung, kein Konto.
// Liest die Konfiguration wie rmapi (RMAPI_CONFIG, YAML devicetoken/usertoken), schreibt je Aufruf eine Zeile JSON in
// RMAPI_FAKE_LOG – ohne Token, nur ob eines da war – und hält die „Cloud“ in RMAPI_FAKE_LOG.cloud.json.
// put nimmt PDF und EPUB (wie rmapi; Prüfung der Dateikennung).
// get <pfad> legt wie rmapi „<Name>.rmdoc“ ins aktuelle Verzeichnis: liegt unter RMAPI_FAKE_LOG.docs/<Name>.rmdoc ein
// vorbereitetes (annotiertes) Dokument, kommt dieses, sonst ein Dokument ohne Striche (.content, .metadata, .pdf).
// ls listet nur direkte Einträge (wie rmapi) mit version und modifiedClient (Feld v bzw. t im Cloud-Eintrag); ls auf
// einen fehlenden Ordner scheitert. mkdir braucht den Elternordner (wie rmapi: „directory doesn't exist“), mv <quelle>
// <ordner> verschiebt in einen vorhandenen Ordner, sonst wird umbenannt (wie rmapi shell/mv.go).
// RMAPI_FAKE_MODE: ok (Vorgabe) | expired (wie rmapi bei ungültigem Geräte-Token: Token leeren, „missing token“, Exit 1)
//                  | netz (DNS-Fehler, Exit 1) | slow (hängt 30 s) | putfail (nur put scheitert) | getfail (nur get scheitert)
//                  | mvfail (nur mv scheitert) | rmfail (nur rm scheitert)
import fs from 'node:fs';
import path from 'node:path';
import { zipStore } from '../src/remarkable/epub.js';

const log = process.env.RMAPI_FAKE_LOG;
const mode = process.env.RMAPI_FAKE_MODE || 'ok';
const confPath = process.env.RMAPI_CONFIG;
const argv = process.argv.slice(2);
const flags = argv.filter((a) => /^-(ni|json)$/.test(a));
const args = argv.filter((a) => !/^-(ni|json)$/.test(a));

const read = () => { try { return fs.readFileSync(confPath, 'utf8'); } catch { return ''; } };
const field = (t, k) => { const m = new RegExp(`^${k}:\\s*"?([^"\\n]*)"?`, 'm').exec(t); return m ? m[1] : ''; };
const conf = read();
const dt = field(conf, 'devicetoken'), ut = field(conf, 'usertoken');
let mode0 = '';
try { mode0 = (fs.statSync(confPath).mode & 0o777).toString(8); } catch { /* fehlt */ }
let dirMode = '';
try { dirMode = (fs.statSync(confPath.replace(/\/[^/]+$/, '')).mode & 0o777).toString(8); } catch { /* fehlt */ }
const cloudFile = log ? `${log}.cloud.json` : null;
const cloud = (() => { try { return JSON.parse(fs.readFileSync(cloudFile, 'utf8')); } catch { return { docs: [] }; } })();
const entry = { args: args.map((a) => a.replace(/^.*\/(wibo-rm-[^/]+)\//, '<tmp>/')), flags, hasDevice: !!dt, hasUser: !!ut, confMode: mode0, dirMode, home: process.env.HOME === confPath?.replace(/\/[^/]+$/, ''), leaked: Object.keys(process.env).filter((k) => /SECRET|WIBOSIM/.test(k)) };
if (log) fs.appendFileSync(log, `${JSON.stringify(entry)}\n`);

const out = (s) => process.stdout.write(`${s}\n`);
const fail = (s) => { process.stderr.write(`${s}\n`); process.exit(1); };
if (!flags.includes('-ni')) fail('fake: -ni fehlt');
if (mode === 'slow') { setTimeout(() => process.exit(0), 30_000); }
else {
  if (!dt) fail('Error: missing token, not asking, aborting');
  if (mode === 'expired') {
    fs.writeFileSync(confPath, 'devicetoken: ""\nusertoken: ""\n');
    fail('Error: failed to create user token from device token: request failed with status 401');
  }
  if (mode === 'netz') fail('Error: Post "https://webapp-prod.cloud.remarkable.engineering/token/json/2/user/new": dial tcp: lookup webapp-prod.cloud.remarkable.engineering: no such host');
  // wie rmapi: erneuertes Nutzer-Token zurückschreiben
  fs.writeFileSync(confPath, `devicetoken: "${dt}"\nusertoken: "fake-user-${Date.now()}"\n`);
  const save = () => { if (cloudFile) fs.writeFileSync(cloudFile, JSON.stringify(cloud)); };
  const [cmd, ...rest] = args;
  const isDir = (p) => p === '/' || p === '' || cloud.docs.some((d) => d.path === p && d.type === 'CollectionType');
  const parent = (p) => p.replace(/\/[^/]*$/, '') || '/';
  if (cmd === 'mkdir') {
    if (cloud.docs.some((d) => d.path === rest[0])) out('entry already exists');
    else if (!isDir(parent(rest[0]))) fail('Error: directory doesn\'t exist');
    else { cloud.docs.push({ path: rest[0], type: 'CollectionType' }); save(); }
  } else if (cmd === 'mv') {
    if (mode === 'mvfail') fail('Error: failed to move entry request failed with status 500');
    const [src, dst] = rest;
    const d = cloud.docs.find((x) => x.path === src);
    if (!d) fail('Error: no nodes found');
    const target = isDir(dst) ? `${dst}/${src.replace(/^.*\//, '')}` : dst;
    if (!isDir(dst) && !isDir(parent(dst))) fail('Error: cannot move');
    for (const x of cloud.docs) if (x.path === src || x.path.startsWith(`${src}/`)) x.path = target + x.path.slice(src.length);
    save();
  } else if (cmd === 'put') {
    if (mode === 'putfail') fail('Error: upload failed: request failed with status 400');
    const files = rest.filter((a) => !a.startsWith('--'));
    const [src, dir] = files;
    if (!isDir(dir)) fail('Error: directory doesn\'t exist');
    const epub = /\.epub$/.test(src);
    const name = src.replace(/^.*\//, '').replace(/\.(pdf|epub)$/, '');
    const buf = fs.readFileSync(src);
    if (epub ? buf.subarray(0, 4).toString('latin1') !== 'PK\x03\x04' : buf.subarray(0, 5).toString() !== '%PDF-') fail(`Error: kein ${epub ? 'EPUB' : 'PDF'}`);
    const p = `${dir}/${name}`;
    const had = cloud.docs.findIndex((d) => d.path === p);
    if (had >= 0 && !rest.includes('--force')) fail('Error: entry already exists (use --force to recreate, --content-only to replace content)');
    if (had >= 0) cloud.docs.splice(had, 1);
    cloud.docs.push({ path: p, type: 'DocumentType', size: buf.length, t: Date.now(), fmt: epub ? 'epub' : 'pdf' });
    save();
    out(`uploading: [${src}]...`);
  } else if (cmd === 'ls') {
    const dir = rest[0];
    if (dir && dir !== '/' && !isDir(dir)) fail('Error: directory doesn\'t exist');
    const list = cloud.docs.map((d, i) => ({ d, i })).filter(({ d }) => d.path.startsWith(`${dir}/`) && !d.path.slice(dir.length + 1).includes('/'))
      .map(({ d, i }) => ({ id: d.id ?? `id-${i}`, name: d.path.slice(dir.length + 1), type: d.type, version: d.v ?? 1, modifiedClient: new Date(d.t ?? 0).toISOString() }));
    out(JSON.stringify(list));
  } else if (cmd === 'get') {
    if (mode === 'getfail') fail('Error: Get "https://internal.cloud.remarkable.com/sync/v3/files/x": dial tcp: lookup internal.cloud.remarkable.com: no such host');
    const src = rest.filter((a) => !a.startsWith('--'))[0];
    const doc = cloud.docs.find((d) => d.path === src && d.type === 'DocumentType');
    if (!doc) fail('Error: file doesn\'t exist');
    const name = src.replace(/^.*\//, '');
    const ready = log ? path.join(`${log}.docs`, `${name}.rmdoc`) : null;
    out(`downloading: [${name}]...`);
    if (ready && fs.existsSync(ready)) fs.copyFileSync(ready, path.join(process.cwd(), `${name}.rmdoc`));
    else {
      const id = 'f0e1d2c3-0000-4000-8000-000000000001';
      const content = { cPages: { pages: [{ id: 'p-0', idx: { timestamp: '1:2', value: 'ba' }, redir: { timestamp: '1:2', value: 0 } }] }, fileType: doc.fmt ?? 'pdf', formatVersion: 2, orientation: 'portrait', pageCount: 1 };
      fs.writeFileSync(path.join(process.cwd(), `${name}.rmdoc`), zipStore([{ name: `${id}.content`, data: JSON.stringify(content) }, { name: `${id}.metadata`, data: JSON.stringify({ visibleName: name, type: 'DocumentType' }) }, { name: `${id}.pdf`, data: '%PDF-1.4\n%%EOF\n', store: true }]));
    }
    out('OK');
  } else if (cmd === 'rm') {
    if (mode === 'rmfail') fail('Error: failed to remove entry request failed with status 500');
    const i = cloud.docs.findIndex((d) => d.path === rest[0]);
    if (i < 0) fail('Error: entry doesn\'t exist');
    cloud.docs.splice(i, 1);
    save();
  } else fail(`fake: unbekannter Befehl ${cmd}`);
}
