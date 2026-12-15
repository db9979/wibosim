// Infomonitor: Bildgrößen ungepackt, gepackt (PackBits, X-Enc: rle) und als Differenz (X-Enc: delta) je Seite messen.
// Aufruf (im Ordner server): node scripts/einkgroessen.mjs [--out <ordner>]
// Mit --out legt es Beispieldaten für den Test der Firmware auf dem Rechner ab (firmware/xteink-x3/test/host_codec.sh):
// je Fall base.bin (alte Ebene), full.bin (neue Ebene), rle.bin, delta.bin und crc.txt.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-groessen-'));
const { settings } = await import('../src/settings.js');
const { Store } = await import('../src/store.js');
const { Game } = await import('../src/game.js');
const { Devices } = await import('../src/eink/devices.js');
const { PAGES } = await import('../src/eink/pages.js');
const { packBits, deltaEncode, deltaApply, unpackBits, crcHex, PLANE } = await import('../src/eink/codec.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const outDir = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-groessen-'));
const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
const clk = { t: Date.UTC(2026, 11, 9, 10, 35) };
const dv = g.eink = new Devices({ game: g, firmware: { info: () => null }, now: () => clk.t });
const p = (await g.register({ name: 'Messung', password: 'geheim123' })).player;
const a = dv.start({ model: 'X3', fw: '1.5.0' });
dv.pair(p, a.code);
const d = dv.verify(dv.poll(a.id, a.secret).key).device;
dv.report(d, { battery: '80', fw: '1.5.0' });
dv.setPrefs(p, { night: 'aus' });

const rows = [];
let sumRaw = 0, sumRle = 0, sumDelta = 0, nDelta = 0;
const ids = PAGES.map((x) => x.id);
for (let i = 0; i < ids.length; i += 10) {
  const chunk = ids.slice(i, i + 10);
  try { dv.setPrefs(p, { pages: chunk }); } catch { continue; }
  for (let k = 1; k <= chunk.length; k++) {
    clk.t = Date.UTC(2026, 11, 9, 10, 35);
    const f1 = dv.frame(d, p, { page: k, fmt: 'bw' });
    if (!f1.body) continue;
    const z = packBits(f1.body);
    if (!unpackBits(z, PLANE).equals(f1.body)) throw new Error(`Rundweg falsch: ${f1.pageId}`);
    // ein paar Minuten später mit anderem Akkustand: so ändert sich ein Bild im Alltag (Uhrzeit, Kurse, Akku)
    clk.t += 7 * 60_000;
    dv.report(d, { battery: '45', fw: '1.5.0' });
    const f2 = dv.frame(d, p, { page: k, fmt: 'bw' });
    dv.report(d, { battery: '80', fw: '1.5.0' });
    let dl = null;
    if (f2.body && f2.etag !== f1.etag) {
      const de = deltaEncode(f1.body, f2.body);
      if (!deltaApply(f1.body, de).equals(f2.body)) throw new Error(`Differenz falsch: ${f1.pageId}`);
      dl = de.length; sumDelta += Math.min(dl, packBits(f2.body).length); nDelta++;
      if (outDir && rows.length < 6) {
        const c = path.join(outDir, f1.pageId);
        fs.mkdirSync(c, { recursive: true });
        fs.writeFileSync(path.join(c, 'base.bin'), f1.body);
        fs.writeFileSync(path.join(c, 'full.bin'), f2.body);
        fs.writeFileSync(path.join(c, 'rle.bin'), packBits(f2.body));
        fs.writeFileSync(path.join(c, 'delta.bin'), de);
        fs.writeFileSync(path.join(c, 'crc.txt'), `${crcHex(f2.body)}\n`);
      }
    }
    rows.push({ seite: f1.pageId, roh: f1.body.length, rle: z.length, delta: dl });
    sumRaw += f1.body.length; sumRle += z.length;
  }
}
const pct = (a, b) => `${Math.round((a / b) * 100)} %`;
for (const r of rows) console.log(`${r.seite.padEnd(22)} ${String(r.roh).padStart(6)}  rle ${String(r.rle).padStart(6)} (${pct(r.rle, r.roh).padStart(5)})  delta ${r.delta == null ? '     –' : String(r.delta).padStart(6)}`);
console.log(`Seiten ${rows.length}: roh im Mittel ${Math.round(sumRaw / rows.length)} Byte, rle ${Math.round(sumRle / rows.length)} Byte (${pct(sumRle, sumRaw)}), `
  + `nach 7 Minuten neu: ${nDelta} Seiten, im Mittel ${Math.round(sumDelta / Math.max(1, nDelta))} Byte (kleinere von delta/rle)`);
if (outDir) console.log(`Beispieldaten in ${outDir}`);
fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
process.exit(0);
