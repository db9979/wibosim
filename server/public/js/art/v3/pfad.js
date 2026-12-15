// Pfaddaten kürzer schreiben (gleiche Form): jeder Befehl absolut oder relativ, je nachdem, was kürzer ist; Zahlen auf
// dem Raster 0,1. Schnell (ein Durchlauf ohne reguläre Ausdrücke), für Körper und Kopf-Vorlagen.
const ARGS = new Int8Array(128).fill(-1);
for (const [k, v] of Object.entries({ M: 2, L: 2, T: 2, H: 1, V: 1, Q: 4, S: 4, C: 6, A: 7, Z: 0 })) { ARGS[k.charCodeAt(0)] = v; ARGS[k.toLowerCase().charCodeAt(0)] = v; }
const AV = new Float64Array(7), RV = new Float64Array(7);
/** Länge der Zahl in Zehnteln (ganzzahlig v = Wert·10) als Text */
const tl = (v) => { const a = v < 0 ? -v : v, i = (a / 10) | 0, f = a % 10; return (v < 0) + (i ? (i < 10 ? 1 : i < 100 ? 2 : i < 1000 ? 3 : i < 10000 ? 4 : 5) : f ? 0 : 1) + (f ? 2 : 0); };
const ft = (v) => { const a = v < 0 ? -v : v, i = (a / 10) | 0, f = a % 10; return (v < 0 ? '-' : '') + (i || !f ? i : '') + (f ? '.' + f : ''); };
function seq(v, n) {
  let o = ft(v[0]);
  for (let k = 1; k < n; k++) o += (v[k] < 0 ? '' : ' ') + ft(v[k]);
  return o;
}
function len(v, n) { let L = 0; for (let k = 0; k < n; k++) L += tl(v[k]) + (k && v[k] >= 0 ? 1 : 0); return L; }
export function relPath(d) {
  let out = '', cx = 0, cy = 0, sx = 0, sy = 0, tx = 0, ty = 0, tsx = 0, tsy = 0, up = 0, n = -1, rel = false, k = 0;
  const L = d.length;
  for (let i = 0; i < L;) {
    const ch = d.charCodeAt(i);
    if (ch === 32 || ch === 44) { i++; continue; }
    if (ch >= 65) {   // Befehl
      n = ARGS[ch]; if (n < 0 || k) return d;
      rel = ch >= 97; up = rel ? ch - 32 : ch; i++;
      if (n === 0) { out += 'z'; cx = sx; cy = sy; tx = tsx; ty = tsy; }
      continue;
    }
    // Zahl lesen
    let j = i + 1;
    while (j < L) { const c = d.charCodeAt(j); if ((c >= 48 && c <= 57) || c === 46) j++; else break; }
    if (n <= 0) return d;
    const v = +d.slice(i, j); i = j;
    if (v !== v) return d;
    AV[k++] = v;
    if (k < n) continue;
    k = 0;
    // in Zehnteln: Eingabe relativ zum genauen Punkt (tx, ty), Ausgabe auf dem Raster relativ zum gerundeten (cx, cy) –
    // so summieren sich die Rundungen langer relativer Pfade nicht auf
    let ex = tx, ey = ty;
    if (up === 72) { ex = (rel ? tx : 0) + AV[0] * 10; AV[0] = Math.round(ex); RV[0] = AV[0] - cx; }
    else if (up === 86) { ey = (rel ? ty : 0) + AV[0] * 10; AV[0] = Math.round(ey); RV[0] = AV[0] - cy; }
    else {
      const j0 = up === 65 ? 5 : 0;
      for (let q = 0; q < j0; q++) RV[q] = AV[q] = Math.round(AV[q] * 10);
      for (let q = j0; q < n; q += 2) {
        ex = (rel ? tx : 0) + AV[q] * 10; ey = (rel ? ty : 0) + AV[q + 1] * 10;
        AV[q] = Math.round(ex); AV[q + 1] = Math.round(ey);
        RV[q] = AV[q] - cx; RV[q + 1] = AV[q + 1] - cy;
      }
    }
    tx = ex; ty = ey;
    if (len(RV, n) < len(AV, n)) out += String.fromCharCode(up + 32) + seq(RV, n); else out += String.fromCharCode(up) + seq(AV, n);
    if (up === 72) cx = AV[0]; else if (up === 86) cy = AV[0]; else { cx = AV[n - 2]; cy = AV[n - 1]; }
    if (up === 77) { sx = cx; sy = cy; tsx = tx; tsy = ty; up = 76; }
  }
  return k ? d : out;
}

