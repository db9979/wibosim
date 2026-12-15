#!/usr/bin/env node
// Ersatz für rmapi in Tests (RMAPI_BIN=…/fake-rmapi.mjs): keine Netzverbindung, kein Konto.
// Liest die Konfiguration wie rmapi (RMAPI_CONFIG, YAML devicetoken/usertoken), schreibt je Aufruf eine Zeile JSON in
// RMAPI_FAKE_LOG – ohne Token, nur ob eines da war – und hält die „Cloud“ in RMAPI_FAKE_LOG.cloud.json.
// put nimmt PDF und EPUB (wie rmapi; Prüfung der Dateikennung).
// RMAPI_FAKE_MODE: ok (Vorgabe) | expired (wie rmapi bei ungültigem Geräte-Token: Token leeren, „missing token“, Exit 1)
//                  | netz (DNS-Fehler, Exit 1) | slow (hängt 30 s) | putfail (nur put scheitert)
import fs from 'node:fs';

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
  if (cmd === 'mkdir') {
    if (cloud.docs.some((d) => d.path === rest[0])) out('entry already exists');
    else { cloud.docs.push({ path: rest[0], type: 'CollectionType' }); save(); }
  } else if (cmd === 'put') {
    if (mode === 'putfail') fail('Error: upload failed: request failed with status 400');
    const files = rest.filter((a) => !a.startsWith('--'));
    const [src, dir] = files;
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
    const list = cloud.docs.filter((d) => d.path.startsWith(`${dir}/`)).map((d, i) => ({ id: `id-${i}`, name: d.path.slice(dir.length + 1), type: d.type, modifiedClient: new Date(d.t ?? 0).toISOString() }));
    out(JSON.stringify(list));
  } else if (cmd === 'rm') {
    const i = cloud.docs.findIndex((d) => d.path === rest[0]);
    if (i < 0) fail('Error: entry doesn\'t exist');
    cloud.docs.splice(i, 1);
    save();
  } else fail(`fake: unbekannter Befehl ${cmd}`);
}
