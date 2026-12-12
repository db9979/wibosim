// Kontrastprüfung nach WCAG 2.x für die wichtigsten Text- und Hintergrundpaare der Oberfläche.
// Liest die Farbvariablen aus public/style.css (Dunkel = :root, Hell = :root[data-theme="light"],
// Börse = Dunkel plus :root[data-look="boerse"]) und rechnet für jedes Paar das Kontrastverhältnis.
// Fließtext braucht mindestens 4,5:1 (AA), große Schrift, Symbole und Ränder von Bedienelementen 3:1.
//
//   node scripts/contrast.mjs [--schema dunkel|hell|boerse] [--json] [--alle]
//
// Ohne --alle stehen nur die knappen und die durchgefallenen Paare in der Ausgabe. Exit-Code 1, wenn ein Paar
// unter seiner Schwelle liegt. Ohne Browser und ohne Abhängigkeiten; läuft auch in der CI.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { values: a } = parseArgs({ options: { schema: { type: 'string', default: '' }, json: { type: 'boolean', default: false }, alle: { type: 'boolean', default: false } } });

/** Variablen-Deklarationen des ersten Blocks mit genau diesem Selektor (alle Blöcke mit dem Selektor, in Reihenfolge) */
export function blockVars(css, selector) {
  const out = {};
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`, 'g');
  for (const m of css.matchAll(re)) {
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  }
  return out;
}

/** Farbe als [r, g, b, a] (0–255, a 0–1); versteht #rgb, #rrggbb, rgb(a)() und var(--x) */
export function parseColor(v, vars, depth = 0) {
  if (!v || depth > 8) return null;
  v = v.trim();
  const ref = /^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$/.exec(v);
  if (ref) return parseColor(vars[ref[1]] ?? ref[2], vars, depth + 1);
  // color-mix(in srgb, X n%, transparent) = X mit Deckkraft n
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%\s*,\s*transparent\s*\)$/.exec(v);
  if (mix) { const c = parseColor(mix[1], vars, depth + 1); return c ? [c[0], c[1], c[2], c[3] * (+mix[2] / 100)] : null; }
  if (v === '#fff' || v === 'white') return [255, 255, 255, 1];
  if (v === '#000' || v === 'black') return [0, 0, 0, 1];
  let m = /^#([0-9a-f]{3})$/i.exec(v);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16)).concat(1);
  m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)$/i.exec(v);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  return null;
}

const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (fg, bg) => { const f = over(fg, bg), l1 = lum(f), l2 = lum(bg); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };

// Paare: [Vordergrund, Hintergrund, Schwelle, Beschreibung]
const TEXT = ['--text', '--muted', '--link', '--accent', '--up', '--down', '--gain', '--loss', '--gold', '--info', '--down-soft', '--violet'];
const SURF = ['--bg', '--panel', '--panel2', '--panel3'];
export const PAIRS = [
  ...TEXT.flatMap((t) => SURF.map((s) => [t, s, 4.5, 'Text'])),
  ['--gain', '--gain-soft', 4.5, 'Gewinn auf Gewinn-Fläche'], ['--loss', '--loss-soft', 4.5, 'Verlust auf Verlust-Fläche'],
  ['#fff', '--accent-fill', 4.5, 'Knopf'], ['#fff', '--down-fill', 4.5, 'Zähler'], ['#fff', '--buy', 4.5, 'Kaufen'], ['#fff', '--sell', 4.5, 'Verkaufen'],
  ['#fff', '--gain-fill', 4.5, 'Gewinn-Fläche'], ['#fff', '--loss-fill', 4.5, 'Verlust-Fläche'],
  // Verlaufsknöpfe im Börse-Look (jede Stufe)
  ...['--btn-grad-a', '--btn-grad-b', '--buy-grad-a', '--buy-grad-b', '--sell-grad-a', '--sell-grad-b'].map((v) => ['#fff', v, 4.5, 'Verlaufsknopf']),
  ['--focus', '--bg', 3, 'Fokusrahmen'], ['--focus', '--panel', 3, 'Fokusrahmen'], ['--accent', '--panel', 3, 'Symbol/Rand'],
];

export function schemes(css) {
  const dark = blockVars(css, ':root');
  const light = { ...dark, ...blockVars(css, ':root[data-theme="light"]') };
  const boerse = { ...dark, ...blockVars(css, ':root[data-look="boerse"]') };
  return { dunkel: dark, hell: light, boerse };
}

/** alle Paare eines Schemas: [{fg, bg, min, what, ratio, ok}] */
export function check(vars) {
  return PAIRS.map(([fg, bg, min, what]) => {
    const f = parseColor(fg.startsWith('--') ? `var(${fg})` : fg, vars);
    const b0 = parseColor(bg.startsWith('--') ? `var(${bg})` : bg, vars);
    if (!f || !b0) return { fg, bg, min, what, ratio: null, ok: true, skip: true };
    // halbtransparente Flächen liegen auf dem Seitenhintergrund
    const base = parseColor('var(--bg)', vars) ?? [0, 0, 0, 1];
    const b = b0[3] < 1 ? over(b0, base) : b0;
    const r = ratio(f, b);
    return { fg, bg, min, what, ratio: Math.round(r * 100) / 100, ok: r >= min };
  }).filter((x) => !x.skip);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  const all = schemes(css);
  const pick = a.schema ? { [a.schema]: all[a.schema] } : all;
  let bad = 0;
  const res = {};
  for (const [k, vars] of Object.entries(pick)) {
    if (!vars) { console.error(`Unbekanntes Schema: ${k}`); process.exit(2); }
    res[k] = check(vars);
    bad += res[k].filter((x) => !x.ok).length;
  }
  if (a.json) console.log(JSON.stringify(res, null, 2));
  else {
    for (const [k, list] of Object.entries(res)) {
      const low = Math.min(...list.map((x) => x.ratio));
      console.log(`${k}: ${list.length} Paare, ${list.filter((x) => !x.ok).length} unter der Schwelle, kleinster Wert ${low.toFixed(2)}:1`);
      for (const x of list) {
        if (!a.alle && x.ok && x.ratio >= x.min + 0.5) continue;
        console.log(`  ${x.ok ? 'ok  ' : 'NEIN'} ${String(x.ratio.toFixed(2)).padStart(5)}:1 (mind. ${x.min}) ${x.fg} auf ${x.bg} – ${x.what}`);
      }
    }
    console.log(bad ? `${bad} Paare unter WCAG AA.` : 'Alle Paare erfüllen WCAG AA.');
  }
  process.exit(bad ? 1 : 0);
}
