// Client-Module: Wer eine exportierte Hilfsfunktion eines anderen Moduls aufruft (z. B. art() aus js/art.js), muss sie
// auch importieren – sonst bricht die Seite erst zur Laufzeit mit „… is not defined“ ab (so geschehen bei der
// Einladungskarte in js/invite.js). Statische Prüfung ohne Browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUB = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'public');
const files = [...fs.readdirSync(path.join(PUB, 'js')).filter((f) => f.endsWith('.js')).map((f) => path.join(PUB, 'js', f)),
  ...fs.readdirSync(PUB).filter((f) => f.endsWith('.js')).map((f) => path.join(PUB, f))];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');

test('aufgerufene Funktionen anderer Client-Module sind importiert', () => {
  const src = new Map(files.map((f) => [f, strip(fs.readFileSync(f, 'utf8'))]));
  const exported = new Map();   // Name → Modul
  for (const [f, t] of src) for (const m of t.matchAll(/^export (?:async )?function\*? ?([\w$]+)/gm)) exported.set(m[1], path.basename(f));
  const bad = [];
  for (const [f, t] of src) {
    const own = new Set();
    for (const m of t.matchAll(/import\s*\{([^}]*)\}\s*from/g)) for (const n of m[1].split(',')) own.add(n.trim().split(/\s+as\s+/).pop());
    for (const m of t.matchAll(/import\s+([\w$]+)\s+from/g)) own.add(m[1]);
    for (const m of t.matchAll(/import\s*\*\s*as\s+([\w$]+)/g)) own.add(m[1]);
    for (const m of t.matchAll(/(?:function\*?\s+|(?:const|let|var)\s+|class\s+)([\w$]+)/g)) own.add(m[1]);
    for (const m of t.matchAll(/(?:const|let|var)\s*[{[]([^}\]=]*)[}\]]\s*=/g)) for (const n of m[1].split(',')) own.add(n.trim().split(/[:=\s]/).filter(Boolean).pop());
    for (const m of t.matchAll(/\(([^()]*)\)\s*(?:=>|\{)/g)) for (const n of m[1].split(/[,{}[\]=\s.]+/)) own.add(n.trim());
    for (const m of t.matchAll(/([\w$]+)\s*=>/g)) own.add(m[1]);
    for (const m of t.matchAll(/[{,]\s*([\w$]+)\s*=[^=>]/g)) own.add(m[1]);   // Parameter mit Vorgabe: { render = () => {} }
    for (const [name, mod] of exported) {
      if (mod === path.basename(f) || own.has(name)) continue;
      if (new RegExp(`(^|[^\\w$.'"\`-])${name.replace(/\$/g, '\\$')}\\(`).test(t)) bad.push(`${path.basename(f)} ruft ${name}() aus ${mod} ohne Import`);
    }
  }
  assert.deepEqual(bad, []);
});
