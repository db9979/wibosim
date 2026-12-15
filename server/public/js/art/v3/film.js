// Bewegtbild: Das Nachrichtenbild wirkt wie ein Ausschnitt aus einer Fernsehaufnahme. renderV3(p, { film: {} })
// zeichnet dafür das stehende Grundbild OHNE die Dinge, die sich bewegen (Akteure), und liefert diese getrennt:
// gehende Menschen (Profil mit Schrittzyklus, gang.js), Autos, Fahnentücher, Schiffe, Kranlasten, Stehende, die ihr
// Gewicht verlagern. Jeder Akteur ist eine Reihe von Posen (Bildern) in einem Atlas; die Animationsebene (fx/wxanim.js,
// filmraster.js) legt sie als eigene Ebenen über das Grundbild und bewegt sie nur mit transform und opacity.
// Verdeckung: Akteure stehen in Tiefenstaffeln (Ebenen). Über jede Staffel legt die Ebene eine „Vorderplatte“: das
// Grundbild, ausgeschnitten auf alles, was im Bild vor dieser Staffel steht (Laternen, Bäume, Menschen im Vordergrund).
// Was hinter einem Ding vorbeigeht, bleibt so dahinter – ohne Maske über einer Figur.
// Schleife: eine Dauer T (8 bis 12 s) je Meldung; alle Bewegungen haben T / k als Periode, gehende Menschen rücken mit
// jeder Pose um genau ihre Schrittlänge weiter (der Fuß am Boden steht still). Wer rechts hinausgeht, kommt links wieder
// herein. Gleiche Meldung → gleicher Film (eigener Zufallszweig, unabhängig vom Zufall der Szene).
// Ohne o.film ist nichts davon aktiv: Grundbild, E-Ink-Weg und Listenbilder bleiben Byte für Byte wie vorher.
import { rng, hash } from '../rng.js';
import { walker, maxStride } from './gang.js';

/** Stellschrauben des Bewegtbilds */
export const FILM = {
  maxEl: 25,          // höchstens so viele bewegte Elemente je Bild (Akteure, Kamera, Korn, Belichtung)
  fixed: 4,           // Kamerafahrt, Handkamera, Korn, Belichtung
  cap: { walk: 4, cross: 2, car: 3, flag: 5, ship: 2, crane: 2, sway: 4 },
  bands: 5,           // höchstens so viele Staffeln (je eine Vorderplatte)
  tMin: 8, tMax: 12,  // Schleifendauer (s), in Schritten von 0,5 s
  grain: 0.5,         // Periode des laufenden Korns (s); teilt jede Schleifendauer
  minH: 22,           // kleinere Menschen (px im Großbild) bewegen sich nicht
  strip: 8192,        // Posenstreifen eines Akteurs höchstens so breit (px im Großbild)
};
const W0 = 1280, H0 = 720;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Bewegung überhaupt? (Stufe 2 = Lesemodus und großes Bild; still bei reduzierter Bewegung und verstecktem Tab) */
export function filmOn({ level = 0, reduced = false, hidden = false, v3 = true } = {}) {
  return level === 2 && !reduced && !hidden && !!v3;
}

/** Film einrichten (renderV3 mit o.film): Schleifendauer und eigener Zufall aus dem Meldungsschlüssel */
export function filmSetup(c, p) {
  const r = rng(`${p.key}|film`);
  const T = FILM.tMin + 0.5 * r.int(0, (FILM.tMax - FILM.tMin) * 2);
  c.film = { T, r, key: p.key, list: [], n: FILM.fixed, used: {}, seq: 0, done: new Map(), reserved: 0 };
  return c.film;
}

/** passt der Akteur noch ins Budget (Elemente gesamt und je Art)? */
function room(F, kind, el, reserved) {
  if (reserved) return true;
  return F.n + F.reserved + el <= FILM.maxEl && (F.used[kind] ?? 0) < (FILM.cap[kind] ?? 0);
}

/**
 * Akteur anmelden. Ohne Film zeichnet fn() wie immer. Mit Film wird der Akteur NICHT ins Grundbild gezeichnet:
 * seine Posen (spec.frames, sonst fn) wandern mit ihrem Schatten in den Atlas; die Funktion liefert ''. Reicht das
 * Budget nicht, zeichnet spec.still (bzw. fn) den Akteur stehend ins Grundbild.
 * spec: { kind, z, el (Elemente), box [x0, y0, x1, y1] im Bild (alle Posen samt Schatten), frames [fn], shadow (fn),
 * anim { t: 'cross' | 'pace' | 'frames' | 'bob' | 'lift' | 'rope', … }, key (für die Spiegelung im Wasser), reflect
 * (Spiegelbild bleibt im Grundbild), consume (fn trotzdem aufrufen, damit der Zufall der Szene gleich weiterläuft),
 * src ('fig': ersetzt eine Figur des stehenden Bildes) }
 */
export function mover(c, spec, fn) {
  const F = c.film;
  if (!F) return fn();
  if (c.mirror != null) return spec.reflect || !F.done.get(spec.key ?? '') ? fn() : '';
  const el = spec.el ?? 1;
  // Bildrechteck auf das beschränken, was im Bild (samt Bewegung) zu sehen sein kann; ganz draußen: kein Akteur
  const a = spec.anim ?? {}, bx = typeof spec.box === 'function' ? null : spec.box;
  if (bx && a.t !== 'cross') {
    const ex = a.t === 'pace' ? Math.abs(a.d) : (bx[2] - bx[0]) * 0.08, ey = a.t === 'lift' ? Math.abs(a.dy) : (bx[3] - bx[1]) * 0.08;
    if (bx[2] + ex < 0 || bx[0] - ex > W0 || bx[3] + ey < 0 || bx[1] - ey > H0) { if (spec.key) F.done.set(spec.key, false); return (spec.still ?? fn)(); }
    spec.box = [Math.max(bx[0], -ex - 2), Math.max(bx[1], -ey - 2), Math.min(bx[2], W0 + ex + 2), Math.min(bx[3], H0 + ey + 2)];
  } else if (bx) spec.box = [bx[0], Math.max(bx[1], -2), bx[2], Math.min(bx[3], H0 + 2)];
  const ok = (spec.frames || fn) && room(F, spec.kind, el, spec.reserved);
  if (!ok) { if (spec.key) F.done.set(spec.key, false); return (spec.still ?? fn)(); }
  // drop: Längen der Sammellisten vor einer schon gezeichneten stehenden Fassung (paceFig), die wieder herausfällt
  const [k0, kl, km, kf] = spec.drop ?? [c.shadows.length, c.lights?.length ?? 0, c.moves?.length ?? 0, c.markFig?.length ?? 0];
  // Zufall der Szene unverändert lassen: die stehende Fassung einmal zeichnen und verwerfen
  if (spec.consume) fn();
  let shadow = '';
  const frames = (spec.frames ?? [fn]).map((f, j) => {
    const ks = c.shadows.length, t = f();
    if (j === 0) shadow = c.shadows.slice(ks).join('');
    return t;
  });
  if (spec.shadow) shadow = spec.shadow();
  c.shadows.splice(k0);
  if (c.lights) c.lights.splice(kl);
  if (c.moves) c.moves.splice(km);
  if (c.markFig) c.markFig.splice(kf);
  if (!frames.some((s) => s)) return '';
  if (spec.reserved) F.reserved = Math.max(0, F.reserved - el);
  F.n += el;
  F.used[spec.kind] = (F.used[spec.kind] ?? 0) + 1;
  if (spec.key) F.done.set(spec.key, true);
  const b = typeof spec.box === 'function' ? spec.box() : spec.box;
  const seq = F.seq++;
  F.list.push({ kind: spec.kind, z: spec.z, el, box: b.map(r2), frames, shadow, anim: spec.anim ?? { t: 'still' }, src: spec.src ?? null, seq, item: F.item ?? -1, fade: spec.fade ?? null, foot: spec.foot ?? [(b[0] + b[2]) / 2, b[3]] });
  // Marke an der Stelle im SVG, an der der Akteur gestanden hätte: was danach kommt, verdeckt ihn (filmSplit)
  return `<!--mv${seq}-->`;
}

// ---------------------------------------------------------------------------------------------- gehende Menschen
/** Bilder je Doppelschritt nach Größe der Figur (px): große Figuren ruhiger (mehr Posen) */
const posesFor = (h) => (h >= 120 ? 20 : h >= 50 ? 16 : 12);
/** Posen so, dass der Streifen höchstens FILM.strip breit wird (Bildspeicher); null: zu groß zum Gehen */
const posesFit = (h, w) => { for (const n of [posesFor(h), 16, 12]) if (n <= posesFor(h) && n * (w + 4) <= FILM.strip) return n; return null; };

/**
 * Mensch, der hin und her geht (wandelt): T/2 in Richtung dir, Wende, T/2 zurück. Ersetzt eine gehende (bzw. im
 * Film gehende) Figur des stehenden Bildes bei (X, Z). still: Zeichnung der Figur stehend (wenn sie nicht geht).
 * ok(X, Z): darf dort gehen. Liefert SVG ('' wenn sie im Film geht).
 */
export function paceFig(c, X, Z, r, o, still, ok = () => true) {
  const F = c.film;
  if (!F || c.mirror != null) return still();
  // erst die stehende Fassung: der Zufall der Szene läuft gleich weiter, sie meldet Größe und Kleidung (o.look) und
  // bleibt stehen, wenn die Figur nicht gehen kann
  const drop = [c.shadows.length, c.lights?.length ?? 0, c.moves?.length ?? 0, c.markFig?.length ?? 0];
  const sv = still(), look = o.look?.() ?? null;
  const hm = look?.hm ?? o.hm ?? 1.75, Y = o.Y ?? c.ground(X, Z), h = c.sx(hm, Z);
  if (h < FILM.minH || !room(F, 'walk', 2, false)) return sv;
  // Doppelschritt etwa 1 m (je Körpergröße), Taktzahl gerade (Wende genau zwischen zwei Doppelschritten)
  const wr = rng(`${F.key}|geh|${Math.round(X * 10)}|${Math.round(Z * 10)}`);
  let K = Math.round(F.T / wr.range(0.92, 1.12));
  if (K % 2) K += 1;
  const cyc = F.T / K, stride = Math.min(maxStride() / 100 * hm * 0.97, (wr.range(0.92, 1.04) * hm) / 1.75), half = (K / 2) * stride;
  let dir = o.dir ?? wr.sign();
  const good = (d) => { const x0 = X - (d * half) / 2, x1 = X + (d * half) / 2; for (let i = 0; i <= 6; i++) { const x = x0 + ((x1 - x0) * i) / 6; if (!ok(x, Z) || Math.abs(c.ground(x, Z) - Y) > 0.05) return false; } return true; };
  if (!good(dir)) { dir = -dir; if (!good(dir)) return sv; }
  const Xh = X - (dir * half) / 2;
  const mk = (n) => walker(c, Xh, Z, wr.fork('figur'), { dir, hm, stride, n, umbrella: o.umbrella, look, Y });
  let nF = posesFor(h), wk = mk(nF);
  if (!wk) return sv;
  const nF2 = posesFit(h, wk.box[2] - wk.box[0]);
  if (!nF2) return sv;
  if (nF2 !== nF) { nF = nF2; wk = mk(nF); }
  const dpx = c.sx(half, Z);
  return mover(c, { kind: 'walk', z: Z, el: 2, frames: wk.frames, shadow: wk.shadow, box: wk.box, fade: wk.fade, foot: wk.foot, src: 'fig', drop, still: () => sv,
    anim: { t: 'pace', d: dir * dpx, n: nF, cyc, steps: K * nF } }, () => '');
}

/**
 * Passanten, die quer durchs ganze Bild gehen (nur draußen, im Vordergrund, wo ihr Tempo zur Schleife passt): wer
 * rechts hinausgeht, kommt links wieder herein. Liefert Zeichenaufträge (z, f) für renderV3.
 * walk(X, Z): begehbarer Boden; zMax: nur davor (vor dem Hauptmotiv).
 */
export function crossers(c, p, walkOk, zMin, zMax) {
  const F = c.film;
  if (!F) return [];
  const out = [], r = F.r.fork('quer'), want = r.weighted([[1, 3], [2, 2], [0, 1]]);
  const wx = c.T?.wx, used = [];
  for (let i = 0; i < want; i++) {
    const hm = r.range(1.62, 1.86), dir = r.sign(), wr = r.fork(`w${i}`);
    const umbrella = (wx === 'rain' || wx === 'storm') && r.chance(0.7) ? r.pick(['#2a3550', '#7a2f2f', '#2f5a4a', '#1e1e24']) : null;
    // Tiefe so, dass der Weg (von ganz draußen links bis ganz draußen rechts) in T mit 0,95 … 1,7 m/s gegangen wird
    const cands = [];
    // nah an der Kamera (Augenhöhe) auch angeschnitten: Füße unter dem Bildrand, Hüfte im Bild
    const zLo = c.camY <= 3 ? Math.max(4.5, zMin * 0.62) : zMin;
    for (let Z = zLo; Z <= zMax; Z += 0.25) {
      if (used.some((z) => Math.abs(z - Z) < 1.4)) continue;
      const Zg = Math.max(Z, zMin), Y = c.ground(0, Zg), wk = walker(c, 0, Z, wr.fork('mass'), { dir, hm, umbrella, Y });
      if (!wk || wk.h < FILM.minH) continue;
      if (Z < zMin && c.p(0, Y + hm * 0.5, Z)[1] > H0 - 14) continue;
      const Dpx = W0 + (wk.box[2] - wk.box[0]) + 8, Dm = (Dpx * Z) / c.f, v = Dm / F.T;
      if (v < 0.95 || v > 1.7) continue;
      // Doppelschritte je Schleife: Schrittlänge höchstens maxStride, Takt 0,74 … 1,3 s
      const K = Math.ceil(Dm / ((maxStride() / 100) * hm * 0.96)), cyc = F.T / K;
      if (cyc < 0.74 || cyc > 1.3) continue;
      // ganzer Weg begehbar und eben
      let fine = true;
      for (let k = -8; k <= 8; k++) { const X = ((k / 8) * (W0 / 2 + wk.h) * Z) / c.f; if (!walkOk(X, Zg) || Math.abs(c.ground(X, Zg) - Y) > 0.05) { fine = false; break; } }
      const nF = posesFit(wk.h, wk.box[2] - wk.box[0]);
      if (fine && nF) cands.push({ Z, h: wk.h, Dm, K, cyc, Y, nF });
    }
    if (!cands.length) continue;
    const q = cands[Math.floor(r() * cands.length)];
    used.push(q.Z);
    const nF = q.nF, stride = q.Dm / q.K, X = (((r.range(0.18, 0.82) - 0.5) * W0) * q.Z) / c.f;
    F.reserved += 2;
    out.push({ z: q.Z, f: () => {
      const wk = walker(c, X, q.Z, wr.fork('figur'), { dir, hm, stride, n: nF, umbrella, Y: q.Y });
      if (!wk) { F.reserved -= 2; return ''; }
      return mover(c, { kind: 'cross', z: q.Z, el: 2, frames: wk.frames, shadow: wk.shadow, box: wk.box, fade: wk.fade, foot: wk.foot, reserved: true,
        anim: { t: 'cross', dx: dir * q.K * c.sx(stride, q.Z), n: nF, cyc: q.cyc, steps: q.K * nF } }, () => '');
    } });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- Fahrzeuge, Dinge
/**
 * Fahrzeug fährt quer durchs Bild (von außerhalb nach außerhalb), Mitte X, Tiefe Z, Fahrtrichtung dir, Tempo v (m/s,
 * wird auf die Schleife abgestimmt), halbe Länge hl (m), Höhe hm (m). fn zeichnet das Fahrzeug bei X.
 */
export function driveBy(c, X, Y, Z, dir, v, hl, hm, fn, key) {
  const F = c.film;
  if (!F) return fn();
  const box = vehBox(c, X, Y, Z, hl, hm);
  const cw = box[2] - box[0], D = W0 + cw + 8, Dm = (D * Z) / c.f;
  if (cw > W0 * 1.6) return fn();   // sehr lange Züge bleiben stehen (Atlas)
  // Perioden T/k: so nah wie möglich am gewünschten Tempo, mindestens 2 m/s (stockender Verkehr)
  let k = Math.max(1, Math.round((F.T * v) / Dm));
  if ((Dm * k) / F.T < 2) return fn();
  while (k > 1 && (Dm * k) / F.T > v * 1.6) k--;
  return mover(c, { kind: 'car', z: Z, key, el: 1, box, anim: { t: 'cross', dx: dir * D, cw, per: F.T / k } }, fn);
}
/** Bildrechteck eines Fahrzeugs samt Schatten und Scheinwerferlicht */
export function vehBox(c, X, Y, Z, hl, hm) {
  const sv = c.shadowV ?? [0, 0], ext = c.shA ? Math.max(Math.abs(sv[0]), Math.abs(sv[1])) * hm : 0;
  const a = c.p(X - hl - 1.6 - ext, Y + hm + 0.6, Z), b = c.p(X + hl + 1.6 + ext, Y, Math.max(1.2, Z - 1.4 - ext));
  const b2 = c.p(X, Y, Z + 2.5 + ext);
  return [Math.min(a[0], c.p(X - hl - 1.6 - ext, Y, Math.max(1.2, Z - 1.4 - ext))[0]), Math.min(a[1], b2[1]), Math.max(b[0], c.p(X + hl + 1.6 + ext, Y + hm, Z)[0]), b[1] + 3];
}

/**
 * Fahnentuch weht: n Posen der Welle (Phase 0…1), Periode etwa 0,9 s. make(ph) zeichnet das Tuch zur Phase ph.
 * box: Bildrechteck aller Posen.
 */
export function waveFlag(c, Z, box, make, orig, key) {
  const F = c.film;
  if (!F) return orig();
  const k = Math.max(1, Math.round(F.T / 0.95)), nF = 10;
  const frames = Array.from({ length: nF }, (_, j) => () => make(j / nF));
  return mover(c, { kind: 'flag', z: Z, key, el: 1, frames, box, anim: { t: 'frames', n: nF, cyc: F.T / k } }, orig);
}

/** Schiff schaukelt leicht in der Dünung (Spiegelung bleibt im Grundbild) */
export function rockShip(c, Z, box, amp, deg, fn, key) {
  const F = c.film;
  if (!F) return fn();
  const k = Math.max(1, Math.round(F.T / 5.5));
  return mover(c, { kind: 'ship', z: Z, key, reflect: true, el: 1, box, anim: { t: 'bob', dy: amp, rot: deg, per: F.T / k, ox: 0.5, oy: 0.85 } }, fn);
}

/** Kranlast hebt und senkt sich (Seile werden länger und kürzer); top: Bildhöhe der Seilrolle, dy: Hub in px */
export function hoist(c, Z, ropeBox, loadBox, dy, rope, load, key) {
  const F = c.film;
  if (!F) return rope() + load();
  const ok = room(F, 'crane', 2, false) && (F.used.crane ?? 0) === 0;
  if (!ok) return rope() + load();
  const L = ropeBox[3] - ropeBox[1];
  const s1 = mover(c, { kind: 'crane', z: Z, key: `${key}s`, el: 1, box: ropeBox, anim: { t: 'rope', sy: r3((L + dy) / L), per: F.T } }, rope);
  const s2 = mover(c, { kind: 'crane', z: Z - 0.01, key: `${key}l`, el: 1, box: loadBox, anim: { t: 'lift', dy, per: F.T } }, load);
  return s1 + s2;
}

/** Stehende Person verlagert das Gewicht (leichtes Wiegen um die Füße) */
export function swayFig(c, X, Y, Z, h, fn) {
  const F = c.film;
  if (!F || c.mirror != null || h < 60) return fn();
  const [x, y] = c.p(X, Y, Z), wr = rng(`${F.key}|wieg|${Math.round(x)}|${Math.round(y)}`);
  const box = [x - 0.62 * h, y - 1.12 * h, x + 0.62 * h, y + 0.1 * h];
  const k = Math.max(1, Math.round(F.T / wr.range(3.6, 5.5)));
  return mover(c, { kind: 'sway', z: Z, el: 1, box, src: 'fig', anim: { t: 'bob', dy: -0.004 * h, rot: wr.range(0.5, 0.9) * wr.sign(), per: F.T / k, ox: (x - box[0]) / (box[2] - box[0]), oy: (y - box[1]) / (box[3] - box[1]), ph: wr() } }, fn);
}

// ---------------------------------------------------------------------------------------------- Abschluss in renderV3
/**
 * Nur die Definitionen (Verläufe, Filter, Masken), die ein SVG-Körper wirklich braucht (auch über Verweise
 * untereinander): die Posen der Akteure legen viele eigene an, die das Grundbild nicht mehr braucht.
 */
export function usedDefs(defs, body) {
  const ids = defs.map((d) => [...d.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const byId = new Map();
  ids.forEach((l, i) => { for (const id of l) byId.set(id, i); });
  const keep = new Set(), todo = [body];
  while (todo.length) {
    for (const m of todo.pop().matchAll(/(?:url\(#|href="#)([^)"]+)/g)) {
      const i = byId.get(m[1]);
      if (i === undefined || keep.has(i)) continue;
      keep.add(i); todo.push(defs[i]);
    }
  }
  return defs.filter((d, i) => !ids[i].length || keep.has(i));
}
const MARK = /<!--mv(\d+)-->/g;
/**
 * Marken der Akteure aus den gezeichneten Aufträgen nehmen. Was innerhalb desselben Auftrags nach einem Akteur kommt
 * (z. B. die Hauswand vor der Fahne), merkt sich der Film als Verdeckung dieses Akteurs – samt der Gruppen, in denen
 * die Marke steht (offene Tags davor), damit das Stück für sich gültiges SVG ist. Liefert die bereinigten Aufträge.
 */
export function filmSplit(c, strs) {
  const F = c.film;
  F.rest = new Map(); F.pre = new Map(); F.post = new Map();
  return strs.map((s) => {
    if (!s || !s.includes('<!--mv')) return s;
    const ms = [...s.matchAll(MARK)];
    ms.forEach((m, k) => {
      const at = m.index, end = at + m[0].length, seq = Number(m[1]), stack = [];
      for (const t of s.slice(0, at).matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g)) {
        if (t[4]) continue;
        if (t[1]) stack.pop(); else stack.push(t[0]);
      }
      const after = s.slice(end).replace(MARK, '');
      if (drawn(after)) F.rest.set(seq, stack.join('') + after);
      // gezeichnet zwischen der vorigen Marke (bzw. dem Anfang) und dieser, und bis zur nächsten (bzw. zum Ende)
      F.pre.set(seq, drawn(s.slice(k ? ms[k - 1].index + ms[k - 1][0].length : 0, at)));
      F.post.set(seq, drawn(s.slice(end, k + 1 < ms.length ? ms[k + 1].index : s.length)));
    });
    return s.replace(MARK, '');
  });
}
/** zeichnet ein SVG-Stück etwas (mehr als Gruppen und Marken)? */
const drawn = (t) => !!t && !!t.replace(MARK, '').replace(/<\/?g(\s[^>]*)?>/g, '').trim();

/**
 * Atlas, Staffeln und Vorderplatten aus den angemeldeten Akteuren. items/strs: Zeichenaufträge der Szene und ihr SVG
 * (Akteure leer), front: Vordergrund über allem, post: Licht- und Farbstimmung (postLayer), svgOf(body, w, h): SVG mit
 * den gemeinsamen defs der Szene. Liefert die Merkdaten des Films (ohne Bilder).
 */
export function filmFinish(c, items, strs, front, post, svgOf, foto) {
  const F = c.film, L = F.list;
  // ------------------------------------------------ Staffeln in Zeichenfolge: Akteure, zwischen denen nichts gezeichnet
  // wird, teilen sich eine Staffel; über ihr liegt alles, was danach kommt (die Vorderplatte)
  L.sort((a, b) => a.item - b.item || a.seq - b.seq);
  const empty = (i) => !strs[i] || items[i].veil || !drawn(strs[i]);
  let bands = [];
  for (const m of L) {
    const cur = bands[bands.length - 1], prev = cur?.ms[cur.ms.length - 1];
    let join = !!prev && !F.post.get(prev.seq) && !F.pre.get(m.seq) && !(prev.item !== m.item && F.rest.has(prev.seq));
    for (let i = (prev?.item ?? 0) + 1; join && i < m.item; i++) if (!empty(i)) join = false;
    if (join) cur.ms.push(m); else bands.push({ ms: [m], gap: 0 });
    // Maß für das Zusammenlegen: wie viel zwischen dieser und der vorigen Staffel gezeichnet wird
    if (!join && prev) { let g = (F.rest.get(prev.seq) ?? '').length; for (let i = prev.item + 1; i < m.item; i++) if (!empty(i)) g += strs[i].length; bands[bands.length - 1].gap = g; }
  }
  while (bands.length > FILM.bands) {
    let bi = 1;
    for (let i = 2; i < bands.length; i++) if (bands[i].gap < bands[bi].gap) bi = i;
    const a = bands[bi - 1], b = bands[bi];
    bands.splice(bi - 1, 2, { ms: [...a.ms, ...b.ms], gap: a.gap });
  }
  for (const b of bands) { b.zMin = Math.min(...b.ms.map((m) => m.z)); b.zMax = Math.max(...b.ms.map((m) => m.z)); }
  // ------------------------------------------------ Atlas: je Akteur eine Zeile seiner Posen (gleich große Zellen)
  const shOp = r2(c.shA ? 0.35 + c.shA : 0.85), blur = c.lite ? '' : ` filter="${c.blur(2.6)}"`;
  let ax = 0, ay = 0, rowH = 0, AW = 0;
  const maxW = Math.max(2048, ...L.map((m) => Math.ceil(m.box[2] - m.box[0] + 4) * m.frames.length));
  const cells = [];
  for (const m of L) {
    const cw = Math.ceil(m.box[2] - m.box[0] + 4), ch = Math.ceil(m.box[3] - m.box[1] + 4), w = cw * m.frames.length;
    if (ax + w > maxW) { ax = 0; ay += rowH + 4; rowH = 0; }
    m.cell = [ax, ay, cw, ch];
    const vb = `${r2(m.box[0] - 2)} ${r2(m.box[1] - 2)} ${cw} ${ch}`;
    const sh = m.shadow ? `<g opacity="${shOp}"${blur}>${m.shadow}</g>` : '';
    m.frames.forEach((s, j) => cells.push(`<svg x="${ax + j * cw}" y="${ay}" width="${cw}" height="${ch}" viewBox="${vb}" overflow="hidden">${sh}${s}</svg>`));
    ax += w + 4; rowH = Math.max(rowH, ch); AW = Math.max(AW, ax);
  }
  const AH = ay + rowH;
  // ------------------------------------------------ Vorderplatten: was vor einer Staffel steht (echte Farben)
  const out = [];
  bands.forEach((b, bi) => {
    let x0 = W0, y0 = H0, x1 = 0, y1 = 0;
    for (const m of b.ms) {
      m.band = bi;
      const sw = sweep(m);
      x0 = Math.min(x0, sw[0]); y0 = Math.min(y0, sw[1]); x1 = Math.max(x1, sw[2]); y1 = Math.max(y1, sw[3]);
    }
    const rect = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(W0, Math.ceil(x1)), Math.min(H0, Math.ceil(y1))];
    // davor: alles, was nach den Akteuren der Staffel gezeichnet wird (Rest ihrer Aufträge, spätere Aufträge)
    const iMax = Math.max(...b.ms.map((m) => m.item));
    const occ = b.ms.map((m) => F.rest.get(m.seq) ?? '').join('') + strs.filter((s, i) => i > iMax && s && !items[i].veil).join('') + (front ?? '');
    out.push({ zMin: r2(b.zMin), zMax: r2(b.zMax), rect, svg: occ ? svgOf(occ) : null });
  });
  // ------------------------------------------------ Licht- und Farbstimmung (postLayer) je Mischmodus, für die Akteure
  const grade = [];
  for (const el of String(post ?? '').match(/<rect[^>]*\/>/g) ?? []) {
    const md = /mix-blend-mode:\s*([a-z-]+)/.exec(el)?.[1] ?? 'source-over';
    const s = el.replace(/ style="[^"]*"/, '');
    const last = grade[grade.length - 1];
    if (md === 'source-over' && last?.mode === 'source-over') last.body += s; else grade.push({ mode: md, body: s });
  }
  // Nebelschleier vor einem Akteur liegen auch über ihm (wie im Grundbild)
  const veils = [], vKey = new Map();
  for (const m of L) {
    const vs = items.map((it, i) => (it.veil && it.z < m.z && strs[i] ? i : -1)).filter((i) => i >= 0);
    if (!vs.length) { m.veil = -1; continue; }
    const k = vs.join(',');
    if (!vKey.has(k)) { vKey.set(k, veils.length); veils.push(svgOf(vs.map((i) => strs[i]).join(''))); }
    m.veil = vKey.get(k);
  }
  const cam = camera(c, F);
  const data = {
    key: F.key, T: F.T, W: W0, H: H0, cam,
    movers: L.map((m) => ({ kind: m.kind, z: r2(m.z), box: m.box, cell: m.cell, n: m.frames.length, anim: m.anim, band: m.band, src: m.src, foot: m.foot.map(r2), el: m.el, veil: m.veil, fade: m.fade })),
    veils,
    bands: out,
    atlas: L.length ? { w: AW, h: AH, svg: svgOf(cells.join(''), AW, AH) } : null,
    grade: grade.map((g) => ({ mode: g.mode, svg: svgOf(g.body) })),
    cut: foto?.cut ?? null,
  };
  // für Prüfungen: das SVG der Posen (nicht im Grundbild)
  Object.defineProperty(data, 'frames', { value: L.map((m) => m.frames), enumerable: false });
  return data;
}

/** Bildbereich, den ein Akteur in einer Schleife überstreicht */
function sweep(m) {
  const [x0, y0, x1, y1] = m.box, a = m.anim ?? {};
  if (a.t === 'cross') return [0, y0, W0, y1];
  if (a.t === 'pace') return [Math.min(x0, x0 + a.d), y0, Math.max(x1, x1 + a.d), y1];
  if (a.t === 'lift') return [x0, Math.min(y0, y0 + a.dy), x1, Math.max(y1, y1 + a.dy)];
  const m2 = (x1 - x0) * 0.05;
  return [x0 - m2, y0 - m2, x1 + m2, y1 + m2];
}

/**
 * Kamera wie im Fernsehen: Reportage (Protest, Straße, Unfall, Hafen) aus der Hand mit leichtem Wackeln, sonst vom
 * Stativ (Pressekonferenz, Börse, Parlament, Innenräume) ruhig; dazu eine langsame Fahrt (Heranfahren oder Schwenk)
 * über die Schleife und wieder zurück.
 */
function camera(c, F) {
  const r = F.r.fork('kamera');
  const p = c.planInfo ?? {};
  const hand = !p.room && (['proteste', 'krise', 'verkehr'].includes(p.cat) || ['hafen', 'werft', 'altstadt', 'vorstadt', 'kanal', 'promenade'].includes(p.bg) || p.street);
  const s0 = 1.045, s1 = r3(s0 + r.range(0.025, 0.05));
  const pan = r.chance(0.4);
  const tx = r2(pan ? r.sign() * r.range(0.8, 1.4) : r.range(-0.4, 0.4)), ty = r2(r.range(-0.5, 0.3));
  let shake = null;
  if (hand) {
    // weiches Zittern: 8 Stützpunkte, Rückkehr zum Anfang (nahtlos)
    const pts = [];
    for (let i = 0; i < 8; i++) pts.push([r2(r.range(-0.28, 0.28)), r2(r.range(-0.22, 0.22)), r2(r.range(-0.14, 0.14))]);
    shake = { pts, per: F.T / 2 };
  }
  return { hand, s0, s1, tx, ty, shake, breathe: r2(r.range(0.035, 0.055)) };
}

// ---------------------------------------------------------------------------------------------- HTML der Ebene
/**
 * Animationsebene aus den Merkdaten des Films. Bilder (Grundbild, Posen, Vorderplatten) stehen als Platzhalter
 * <canvas data-c="…"> drin; filmraster.js setzt sie ein. o: { grain (URL der Kornkachel) }.
 * Animiert werden nur transform und opacity; jede Animation steht im style-Attribut (Zählung: „animation:“).
 */
export function filmHtml(d, o = {}) {
  if (!d) return '';
  const T = d.T, W = d.W, H = d.H, id = `wm${(hash(d.key) % 1e6).toString(36)}`;
  const pc = (v, of) => `${r3((v / of) * 100)}%`;
  const box = (b) => `left:${pc(b[0], W)};top:${pc(b[1], H)};width:${pc(b[2] - b[0], W)};height:${pc(b[3] - b[1], H)}`;
  const kf = [];
  const s = (v) => `${r3(v)}s`;
  const cam = d.cam;
  kf.push(`@keyframes ${id}c{0%,100%{transform:scale(${cam.s0})}50%{transform:scale(${cam.s1}) translate(${cam.tx}%,${cam.ty}%)}}`);
  let shake = '';
  if (cam.shake) {
    const P = cam.shake.pts, k = P.length;
    kf.push(`@keyframes ${id}h{${P.map((q, i) => `${r2((i / k) * 100)}%{transform:translate(${q[0]}%,${q[1]}%) rotate(${q[2]}deg)}`).join('')}100%{transform:translate(${P[0][0]}%,${P[0][1]}%) rotate(${P[0][2]}deg)}}`);
    shake = ` style="animation:${id}h ${s(cam.shake.per)} ease-in-out infinite"`;
  }
  kf.push(`@keyframes ${id}e{0%,100%{opacity:0}50%{opacity:${cam.breathe}}}`);
  const layers = [];
  const byBand = new Map();
  d.movers.forEach((m, i) => { if (!byBand.has(m.band)) byBand.set(m.band, []); byBand.get(m.band).push([m, i]); });
  d.bands.forEach((b, bi) => {
    for (const [m, i] of byBand.get(bi) ?? []) layers.push(moverHtml(m, i, id, kf, T, W, H));
    if (b.svg) layers.push(`<canvas class="wmv-p" data-c="p${bi}" style="${box(b.rect)}"></canvas>`);
  });
  // Korn: die Kachel springt fünfmal je Periode an eine andere Stelle (nur transform)
  const gs = r2(o.gs ?? 192);
  const gr = o.grain ? `<i class="wmv-gr" style="background-image:url(${o.grain});background-size:${gs}px;animation:wmv-gr ${FILM.grain}s steps(1,end) infinite"></i>` : '';
  return `<span class="wmv" data-inj aria-hidden="true" data-ar="${r3(W / H)}" data-t="${T}"><style>${kf.join('')}</style>`
    + `<i class="wmv-cam" style="animation:${id}c ${s(T)} ease-in-out infinite"><i class="wmv-hh"${shake}>`
    + `<canvas class="wmv-b" data-c="b"></canvas>${layers.join('')}<i class="wmv-wx"></i>`
    + `<i class="wmv-ex" style="animation:${id}e ${s(T / 2)} ease-in-out infinite"></i>${gr}</i></i></span>`;
}

/** ein Akteur: Fenster (Bildrechteck der Posen) mit Bewegung, darin der Streifen der Posen */
function moverHtml(m, i, id, kf, T, W, H) {
  const a = m.anim ?? {}, [x0, , x1] = m.box, y0 = m.box[1];
  const pc = (v, of) => `${r3((v / of) * 100)}%`;
  const box = `left:${pc(x0 - 2, W)};top:${pc(y0 - 2, H)};width:${pc(m.cell[2], W)};height:${pc(m.cell[3], H)}`;
  const nm = `${id}m${i}`, s = (v) => `${r3(v)}s`, wPc = (px) => r3((px / m.cell[2]) * 100), hPc = (px) => r3((px / m.cell[3]) * 100);
  let win = '', org = '', sd = '';
  if (a.t === 'cross') {
    // Weg D (px) von ganz links draußen nach ganz rechts draußen; Start so, dass bei t = 0 die gezeichnete Lage gilt
    const D = Math.abs(a.dx), dir = Math.sign(a.dx) || 1, steps = a.steps ?? 0;
    const lead = dir > 0 ? W - x0 + 2 : x1 + 2;   // so weit bis ganz draußen (vorn)
    let back = D - lead;                            // Strecke hinter der Lage bei t = 0
    if (steps) { const st = D / steps; back = Math.ceil(back / st - 1e-6) * st; }
    const a0 = -dir * back, a1 = a0 + dir * D, ph = back / D;
    kf.push(`@keyframes ${nm}{from{transform:translateX(${wPc(a0)}%)}to{transform:translateX(${wPc(a1)}%)}}`);
    const per = a.per ?? T;
    win = `animation:${nm} ${s(per)} ${steps ? `steps(${steps})` : 'linear'} infinite;animation-delay:${s(-ph * per)}`;
  } else if (a.t === 'pace') {
    const dd = wPc(a.d), st = a.steps / 2;
    kf.push(`@keyframes ${nm}{0%{transform:translateX(0)}50%{transform:translateX(${dd}%)}50.001%{transform:translateX(${dd}%) scaleX(-1)}100%{transform:translateX(0) scaleX(-1)}}`);
    // Wende um die Füße (nicht um die Mitte des Fensters): kein Sprung beim Umdrehen
    org = `transform-origin:${r2(((m.foot[0] - x0 + 2) / m.cell[2]) * 100)}% 100%;`;
    // bei t = 0 mitten auf dem ersten Weg: dort steht die Figur im stehenden Bild
    win = `animation:${nm} ${s(T)} steps(${st}) infinite;animation-delay:${s(-T / 4)}`;
    sd = `;animation-delay:${s(-T / 4)}`;
  } else if (a.t === 'bob') {
    const dy = hPc(a.dy), rt = r2(a.rot ?? 0);
    kf.push(`@keyframes ${nm}{0%,100%{transform:none}25%{transform:translateY(${dy}%) rotate(${rt}deg)}75%{transform:translateY(${-dy}%) rotate(${-rt}deg)}}`);
    org = `transform-origin:${r2((a.ox ?? 0.5) * 100)}% ${r2((a.oy ?? 1) * 100)}%;`;
    win = `animation:${nm} ${s(a.per)} ease-in-out infinite;animation-delay:${s(-(a.ph ?? 0) * a.per)}`;
  } else if (a.t === 'lift') {
    kf.push(`@keyframes ${nm}{0%,100%{transform:none}50%{transform:translateY(${hPc(a.dy)}%)}}`);
    win = `animation:${nm} ${s(a.per)} ease-in-out infinite`;
  } else if (a.t === 'rope') {
    kf.push(`@keyframes ${nm}{0%,100%{transform:none}50%{transform:scaleY(${a.sy})}}`);
    org = 'transform-origin:50% 0;';
    win = `animation:${nm} ${s(a.per)} ease-in-out infinite`;
  }
  const strip = m.n > 1
    ? `<canvas class="wmv-f" data-c="s${i}" style="width:${m.n * 100}%;animation:wmv-st ${s(a.cyc)} steps(${m.n}) infinite${sd}"></canvas>`
    : `<canvas class="wmv-f" data-c="s${i}"></canvas>`;
  return `<i class="wmv-w" style="${box};${org}${win}">${strip}</i>`;
}

/** Zahl der bewegten Elemente einer Ebene (jede Animation steht im style-Attribut) */
export const filmCount = (html) => (String(html).match(/animation:/g) ?? []).length;
