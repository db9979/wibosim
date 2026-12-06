// style.css: Eine verlorene Klammer (z. B. nach einem Zusammenführen) lässt den Browser alle folgenden Regeln verwerfen –
// die Seiten dahinter sehen dann ungestaltet aus. Prüft, dass jeder Block geschlossen wird und kein @media-Block offen bleibt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('style.css: Klammern ausgeglichen, keine Regel landet versehentlich in einem offenen Block', () => {
  const raw = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/'[^'\n]*'|"[^"\n]*"/g, "''");
  let depth = 0, line = 1, atDepth0 = 1;
  const stack = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\n') line++;
    else if (ch === '{') {
      const head = src.slice(src.lastIndexOf('}', i) + 1, i).trim();
      // Kommentar-Überschrift „/* ---------- “ innerhalb eines Blocks = Hinweis auf vergessene Klammer
      stack.push({ line, at: head.startsWith('@') });
      depth++;
    } else if (ch === '}') { depth--; stack.pop(); assert.ok(depth >= 0, `Zeile ${line}: } ohne öffnende Klammer`); if (depth === 0) atDepth0 = line; }
  }
  assert.equal(depth, 0, `offener Block ab Zeile ${stack[0]?.line} (zuletzt ausgeglichen bis Zeile ${atDepth0})`);
  // Abschnittsüberschriften stehen immer auf oberster Ebene
  let d = 0;
  raw.split('\n').forEach((l, i) => {
    if (/^\/\* -{5,}/.test(l)) assert.equal(d, 0, `Zeile ${i + 1}: Abschnitt beginnt innerhalb eines offenen Blocks`);
    const t = l.replace(/\/\*.*?\*\//g, '').replace(/'[^']*'|"[^"]*"/g, '');
    for (const c of t) { if (c === '{') d++; else if (c === '}') d--; }
  });
});
