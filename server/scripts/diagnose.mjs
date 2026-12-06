#!/usr/bin/env node
// Prüfbericht zu einem Diagnose-Export (Admin → Protokoll & Sicherungen → Betrieb → „Diagnose-Export“).
//   node scripts/diagnose.mjs <datei.json.gz>             Prüfbericht mit Ampel (Invarianten, Balancing-Ziele, Spieler,
//                                                          Geldströme, Fehler, KI, Feeds und Nachrichten, Missbrauch)
//   node scripts/diagnose.mjs <alt.json.gz> <neu.json.gz> Vergleich zweier Exporte
//   --json                                                 Prüfpunkte als JSON statt Text
// Ziele: src/diagtargets.js (dieselbe Quelle wie der Export). Exit-Code 1, wenn die Ampel rot ist.
import fs from 'node:fs';
import { readExport } from '../src/diagnose.js';
import { checkReport, compareReport } from '../src/diagreport.js';

const args = process.argv.slice(2);
const json = args.includes('--json');
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length || files.length > 2) {
  console.error('Aufruf: node scripts/diagnose.mjs <export.json.gz> [<neuerer-export.json.gz>] [--json]');
  process.exit(2);
}
const load = (f) => {
  try { return readExport(fs.readFileSync(f)); } catch (e) { console.error(`Kann ${f} nicht lesen: ${e.message}`); process.exit(2); }
};
const a = load(files[0]);
if (a.format !== 'wibosim-diagnose') { console.error(`${files[0]} ist kein WiBoSim-Diagnose-Export`); process.exit(2); }
if (files.length === 2) {
  const b = load(files[1]);
  console.log(compareReport(a, b));
  console.log('');
  const r = checkReport(b);
  console.log(json ? JSON.stringify(r.punkte, null, 2) : r.text);
  process.exit(r.ampel === 'rot' ? 1 : 0);
}
const r = checkReport(a);
console.log(json ? JSON.stringify({ ampel: r.ampel, punkte: r.punkte }, null, 2) : r.text);
process.exit(r.ampel === 'rot' ? 1 : 0);
