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
import { walker, maxStride, rider } from './gang.js';

/** Stellschrauben des Bewegtbilds */
export const FILM = {
  maxEl: 25,          // höchstens so viele bewegte Elemente je Bild (Akteure, Kamera, Korn, Belichtung)
  fixed: 4,           // Kamerafahrt, Handkamera, Korn, Belichtung
  cap: { walk: 4, cross: 2, pass: 2, bike: 2, car: 3, flag: 5, ship: 2, crane: 3, sway: 4, gest: 4, foto: 3, flash: 3, tick: 1, wave: 1 },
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
  c.film = { T, r, key: p.key, list: [], n: FILM.fixed, used: {}, seq: 0, done: new Map(), reserved: 0, occl: [], roads: [], spots: [] };
  return c.film;
}

/**
 * Hindernis für Gehende im Film anmelden (Grundriss: Mitte X, Z, halbe Ausdehnung rx, rz in m): Menschen, Bänke,
 * Fahrzeuge, Material. Die Kulisse meldet beim Planen (vor dem Zeichnen); gelesen wird beim Zeichnen. Ohne Film nichts.
 */
export function spot(c, X, Z, rx = 0.45, rz = rx) {
  if (c.film) c.film.spots.push([X, Z, rx, rz]);
}
/**
 * Ist die Stelle (X, Z) frei von angemeldeten Hindernissen (Abstand m)? Ein Hindernis genau in der Tiefe Z ist die
 * Figur selbst (sie hat sich dort angemeldet) und zählt nicht.
 */
export function clearOf(c, X, Z, m = 0.4) {
  for (const [sx, sz, rx, rz] of c.film?.spots ?? []) if (sz !== Z && Math.abs(X - sx) < rx + m && Math.abs(Z - sz) < rz + m) return false;
  return true;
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
  if (bx && a.t !== 'cross' && a.t !== 'pass') {
    const ex = a.t === 'pace' ? Math.abs(a.d) : a.t === 'lift' && a.dx ? Math.abs(a.dx) : (bx[2] - bx[0]) * 0.08, ey = a.t === 'lift' ? Math.abs(a.dy) : (bx[3] - bx[1]) * 0.08;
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
  const wr = rng(`${F.key}|geh|${Math.round(X * 10)}|${Math.round(Z * 10)}`);
  const t = paceTiming(F, wr, hm);
  let dir = o.dir ?? wr.sign();
  const good = (d) => { const x0 = X - (d * t.half) / 2, x1 = X + (d * t.half) / 2; for (let i = 0; i <= 6; i++) { const x = x0 + ((x1 - x0) * i) / 6; if (!ok(x, Z) || Math.abs(c.ground(x, Z) - Y) > 0.05) return false; } return true; };
  if (!good(dir)) { dir = -dir; if (!good(dir)) return sv; }
  return paceMover(c, X, Z, wr, { dir, hm, Y, umbrella: o.umbrella, look }, t, { src: 'fig', drop, still: () => sv }) ?? sv;
}
/** Takt eines Hin-und-her-Gehenden: Doppelschritt etwa 1 m (je Körpergröße), Taktzahl gerade (Wende genau zwischen zwei Doppelschritten) */
function paceTiming(F, wr, hm) {
  let K = Math.round(F.T / wr.range(0.92, 1.12));
  if (K % 2) K += 1;
  const stride = Math.min(maxStride() / 100 * hm * 0.97, (wr.range(0.92, 1.04) * hm) / 1.75);
  return { K, cyc: F.T / K, stride, half: (K / 2) * stride };
}
/** gehende Figur, die um X auf der Tiefe Z hin und her geht (Weg t.half in Richtung o.dir), als Akteur; null: zu groß */
function paceMover(c, X, Z, wr, o, t, extra = {}) {
  const Xh = X - (o.dir * t.half) / 2, h = c.sx(o.hm, Z);
  const mk = (n) => walker(c, Xh, Z, wr.fork('figur'), { dir: o.dir, hm: o.hm, stride: t.stride, n, umbrella: o.umbrella, look: o.look, Y: o.Y, coat: o.coat, kind: o.kind, cap: o.cap });
  let nF = posesFor(h), wk = mk(nF);
  if (!wk) return null;
  const nF2 = posesFit(h, wk.box[2] - wk.box[0]);
  if (!nF2) return null;
  if (nF2 !== nF) { nF = nF2; wk = mk(nF); }
  const dpx = c.sx(t.half, Z);
  return mover(c, { kind: 'walk', z: Z, el: 2, frames: wk.frames, shadow: wk.shadow, box: wk.box, fade: wk.fade, foot: wk.foot, ...extra,
    anim: { t: 'pace', d: o.dir * dpx, n: nF, cyc: t.cyc, steps: t.K * nF } }, () => '');
}

/**
 * Gehende auf festen Bahnen einer Szene (nur im Film; das stehende Bild bleibt, wie es ist): Ordner an der Bande,
 * Passanten auf dem Gehweg vor dem Bauzaun, Arbeiter zwischen Zaun und Rohbau. Eine Bahn ist ein Streifen des Bodens
 * { z0, z1 (Tiefen), x0, x1 (Weltbreite), ok(X, Z) (begehbar), k (Menschen), o: { coat, kind, cap, hm } }. Jede Figur
 * geht auf ihrer Tiefe hin und her (wie paceFig): Der ganze Weg ist begehbar, eben und frei von angemeldeten
 * Hindernissen (spot), in Schritten von 0,25 m geprüft; die Figur steht im Bild und ist groß genug. Die Tiefe steht
 * beim Planen fest (Reihenfolge der Zeichenaufträge), die Stelle auf der Bahn wird erst beim Zeichnen gesucht: Dann
 * sind alle Hindernisse gemeldet, auch die Menschen, die renderV3 nach dem Motiv aufstellt. Liefert Zeichenaufträge
 * (z, f) für die Szene.
 */
export function strollers(c, lanes) {
  const F = c.film;
  if (!F || !lanes?.length) return [];
  const out = [], used = [], r = F.r.fork('bahnen');
  lanes.forEach((L, li) => {
    for (let i = 0; i < (L.k ?? 1); i++) {
      const wr = r.fork(`b${li}|${i}`), hm = L.o?.hm ?? wr.range(1.64, 1.86), t = paceTiming(F, wr, hm);
      if (L.x1 - L.x0 < t.half + 1) continue;
      // Tiefe: Figur groß genug, Fuß über dem unteren Bildrand, Kopf unter dem oberen
      let Z = null;
      for (let k = 0; k < 12 && Z == null; k++) {
        const z = wr.range(L.z0, L.z1), Y = c.ground(c.camX, z), y = c.p(c.camX, Y, z)[1], h = c.sx(hm, z);
        if (h >= FILM.minH * 1.1 && y <= H0 - 6 && y - h * 1.1 >= 0 && !used.some((u) => u.lane !== li && Math.abs(u.z - z) < 1)) Z = z;
      }
      if (Z == null) continue;
      const dir = wr.sign(), us = Array.from({ length: 40 }, () => wr()), me = { lane: li, z: Z, a: null, b: null };
      used.push(me);
      out.push({ z: Z, f: () => {
        if (!room(F, 'walk', 2, false)) return '';
        for (const u of us) {
          const X = L.x0 + t.half / 2 + 0.5 + u * (L.x1 - L.x0 - t.half - 1);
          if (used.some((v) => v !== me && v.a != null && Math.abs(v.z - Z) < 1 && X + t.half / 2 > v.a - 1 && X - t.half / 2 < v.b + 1)) continue;
          const Y = c.ground(X, Z), x = c.p(X, Y, Z)[0];
          // Weg großteils im Bild
          if (x < W0 * 0.06 || x > W0 * 0.94) continue;
          let fine = true;
          for (let d = -t.half / 2; d <= t.half / 2 + 1e-6 && fine; d += 0.25) {
            const Xd = X + d;
            if (!(L.ok?.(Xd, Z) ?? true) || !clearOf(c, Xd, Z) || Math.abs(c.ground(Xd, Z) - Y) > 0.05) fine = false;
          }
          if (!fine) continue;
          me.a = X - t.half / 2; me.b = X + t.half / 2;
          // der eigene Weg ist für später Gezeichnete (näher an der Kamera) ein Hindernis
          spot(c, X, Z, t.half / 2 + 0.3, 0.3);
          return paceMover(c, X, Z, wr, { dir, hm, Y, coat: L.o?.coat, kind: L.o?.kind, cap: L.o?.cap }, t) ?? '';
        }
        return '';
      } });
    }
  });
  return out;
}

/**
 * Passanten (nur draußen): Wer quer durchs ganze Bild geht, kommt rechts hinaus und links wieder herein – das geht
 * nur nah an der Kamera, wo das Tempo (0,95 bis 1,7 m/s) zur Breite des Bildes passt. Weiter hinten queren Passanten
 * nur ein Stück des Bildes: Sie treten hinter einem Verdecker hervor (Hauptmotiv, Hauswand, Litfaßsäule; c.film.occl)
 * und verschwinden hinter einem anderen bzw. am Bildrand – der Sprung zurück an den Anfang der Schleife liegt immer
 * ganz verdeckt. Liefert Zeichenaufträge (z, f) für renderV3. walkOk(X, Z): begehbarer Boden; zMin/zMax: Tiefen für
 * die ganze Querung, zFar: so weit hinten dürfen Teilquerungen liegen.
 */
export function crossers(c, p, walkOk, zMin, zMax, zFar = zMax) {
  const F = c.film;
  if (!F) return [];
  const out = [], r = F.r.fork('quer'), want = r.weighted([[1, 1], [2, 3]]);
  const wx = c.T?.wx, used = [];
  const flatOk = (X, Z, Y) => walkOk(X, Z) && Math.abs(c.ground(X, Z) - Y) <= 0.05;
  for (let i = 0; i < want; i++) {
    const hm = r.range(1.62, 1.86), dir = r.sign(), wr = r.fork(`w${i}`);
    const umbrella = (wx === 'rain' || wx === 'storm') && r.chance(0.7) ? r.pick(['#2a3550', '#7a2f2f', '#2f5a4a', '#1e1e24']) : null;
    // Tiefe so, dass der Weg (von ganz draußen links bis ganz draußen rechts) in T mit 0,95 … 1,7 m/s gegangen wird
    const cands = [];
    // nah an der Kamera (Augenhöhe) auch angeschnitten: Füße unter dem Bildrand, Hüfte im Bild
    const zLo = Math.max(4.5, zMin * (c.camY <= 3 ? 0.62 : 0.55));
    for (let Z = zLo; Z <= zMax; Z += 0.25) {
      if (used.some((z) => Math.abs(z - Z) < 1.4)) continue;
      const Zg = Math.max(Z, zMin), Y = c.ground(0, Zg), wk = walker(c, 0, Z, wr.fork('mass'), { dir, hm, umbrella, Y });
      if (!wk || wk.h < FILM.minH) continue;
      if (Z < zMin && c.p(0, Y + hm * 0.5, Z)[1] > H0 - 14) continue;
      const Dpx = W0 + (wk.box[2] - wk.box[0]) + 8, Dm = (Dpx * Z) / c.f, v = Dm / F.T;
      if (v > 1.7) continue;
      // Doppelschritte je Schleife: Schrittlänge höchstens maxStride, Takt 0,74 … 1,3 s
      let K = Math.ceil(Dm / ((maxStride() / 100) * hm * 0.96)), cyc = F.T / K, M = K;
      if (v < 0.95) {
        // nah: ein Weg je Schleife wäre zu langsam; geht zügig durch, dann bleibt die Bahn eine Weile leer (M Takte
        // je Schleife, davon K gehend), Takt nahe 1 s
        M = 0;
        for (let m = Math.ceil(F.T / 1.15); m <= Math.floor(F.T / 0.85); m++) {
          const vv = Dm / (K * (F.T / m));
          if (m > K && vv >= 1 && vv <= 1.6 && (!M || Math.abs(F.T / m - 1) < Math.abs(F.T / M - 1))) M = m;
        }
        if (!M) continue;
        cyc = F.T / M;
      }
      if (cyc < 0.74 || cyc > 1.3) continue;
      // ganzer Weg begehbar und eben
      let fine = true;
      for (let k = -8; k <= 8; k++) { const X = c.camX + ((k / 8) * (W0 / 2 + wk.h) * Z) / c.f; if (!flatOk(X, Zg, Y)) { fine = false; break; } }
      const nF = posesFit(wk.h, wk.box[2] - wk.box[0]);
      if (fine && nF) cands.push({ Z, h: wk.h, Dm, K, M, cyc, Y, nF });
    }
    if (!cands.length) {
      // weiter hinten: Teilquerung zwischen zwei Verdeckern
      const q = passLane(c, F, wr, flatOk, Math.max(zMin, 5), zFar, { dir, hm, umbrella }, used);
      if (!q) continue;
      used.push(q.Z);
      F.reserved += 2;
      out.push({ z: q.Z, f: () => {
        const wk = walker(c, q.X0, q.Z, wr.fork('figur'), { dir, hm, stride: q.stride, n: q.nF, umbrella, Y: q.Y });
        if (!wk) { F.reserved -= 2; return ''; }
        return mover(c, { kind: 'pass', z: q.Z, el: 2, frames: wk.frames, shadow: wk.shadow, box: wk.box, fade: wk.fade, foot: wk.foot, reserved: true,
          anim: { t: 'pass', dx: dir * c.sx(q.Dm, q.Z), n: q.nF, cyc: q.cyc, steps: q.K * q.nF } }, () => '');
      } });
      continue;
    }
    const q = cands[Math.floor(r() * cands.length)];
    used.push(q.Z);
    const nF = q.nF, stride = q.Dm / q.K, X = c.camX + (((r.range(0.18, 0.82) - 0.5) * W0) * q.Z) / c.f;
    F.reserved += 2;
    out.push({ z: q.Z, f: () => {
      const wk = walker(c, X, q.Z, wr.fork('figur'), { dir, hm, stride, n: nF, umbrella, Y: q.Y });
      if (!wk) { F.reserved -= 2; return ''; }
      return mover(c, { kind: 'cross', z: q.Z, el: 2, frames: wk.frames, shadow: wk.shadow, box: wk.box, fade: wk.fade, foot: wk.foot, reserved: true,
        anim: { t: 'cross', dx: dir * q.K * c.sx(stride, q.Z), n: nF, cyc: q.cyc, steps: q.K * nF, walk: q.K / q.M } }, () => '');
    } });
  }
  return out;
}

/**
 * Verdecker für Teilquerungen anmelden (vor dem Zeichnen): Rechteck im Bild [x0, x1] × [top, bot] (px), das alles
 * dahinter (Tiefe > z) sicher verdeckt (undurchsichtig, von der Oberkante bis zum Fuß).
 */
export function occluder(c, z, x0, x1, top, bot) {
  if (c.film && x1 - x0 > 4 && bot - top > 4) c.film.occl.push({ z, x0, x1, top, bot });
}
/** ist das Bildstück [a, b] × [yT, yB] in der Tiefe Z ganz verdeckt (Verdecker davor oder außerhalb des Bildes)? */
function covered(F, a, b, yT, yB, Z) {
  const iv = [[-1e9, 0], [W0, 1e9]];
  for (const o of F.occl) if (o.z < Z - 0.3 && o.top <= yT && o.bot >= yB) iv.push([o.x0, o.x1]);
  iv.sort((u, v) => u[0] - v[0]);
  let lo = null, hi = null;
  for (const [u, v] of iv) {
    if (hi != null && u <= hi + 0.5) { hi = Math.max(hi, v); continue; }
    if (lo != null && lo <= a && hi >= b) return true;
    lo = u; hi = v;
  }
  return lo <= a && hi >= b;
}
/**
 * Bahn für eine Teilquerung: Tiefe Z, Anfang X0 (ganz verdeckt), Weg Dm in T (Tempo 0,95 … 1,6 m/s), Ende ganz
 * verdeckt, dazwischen mindestens ein Drittel des Weges sichtbar. Liefert null, wenn es keine solche Bahn gibt.
 */
function passLane(c, F, wr, ok, zLo, zHi, o, used) {
  if (!F.occl.length) return null;
  const best = [];
  for (let Z = zLo; Z <= zHi; Z *= 1.04) {
    if (used.some((z) => Math.abs(z - Z) < 1.4)) continue;
    const Y = c.ground(c.camX, Z), wk = walker(c, c.camX, Z, wr.fork('mass'), { dir: o.dir, hm: o.hm, umbrella: o.umbrella, Y });
    if (!wk || wk.h < FILM.minH * 1.2) continue;
    const fx = wk.foot[0], a0 = wk.box[0] - fx, a1 = wk.box[2] - fx, yT = wk.box[1], yB = wk.foot[1] + 2;
    const mg = c.sx(0.2, Z) + 1, hid = (x) => covered(F, x + a0 - mg, x + a1 + mg, yT, yB, Z);
    const toX = (x) => c.camX + ((x - c.cx) * Z) / c.f;
    // Abtastung in Bildpunkten, je etwa 0,3 m
    const st = Math.max(3, c.sx(0.3, Z)), xs = [];
    for (let x = -W0 * 0.4; x <= W0 * 1.4; x += st) xs.push(x);
    const H = xs.map(hid);
    if (H.every(Boolean)) continue;
    const OK = xs.map((x) => ok(toX(x), Z, Y));
    // Vorsummen: sichtbare Stellen, Wechsel verdeckt/sichtbar, nicht begehbare Stellen
    const N = xs.length, sv = [0], tr = [0];
    // neben einer verdeckten Stelle (Figur halb hinter der Hausecke) darf der Fuß noch im Grundriss stehen
    const wn = Math.ceil((a1 - a0 + c.sx(1, Z)) / st), nearH = xs.map((_, k) => { for (let d = -wn; d <= wn; d++) if (H[k + d]) return true; return false; });
    for (let k = 0; k < N; k++) { sv.push(sv[k] + (H[k] ? 0 : 1)); tr.push(tr[k] + (k && H[k] !== H[k - 1] ? 1 : 0)); }
    for (const v of [1.25, 1.05, 1.45, 0.95, 1.6]) {
      const Dm = v * F.T, n = Math.round(c.sx(Dm, Z) / st);
      if (n < 4) continue;
      for (let i = 0; i + n < N; i++) {
        const j = i + n, s0 = o.dir > 0 ? i : j, s1 = o.dir > 0 ? j : i;
        if (!H[i] || !H[j]) continue;
        const seen = sv[j + 1] - sv[i], gaps = tr[j + 1] - tr[i + 1];
        // ein sichtbares Stück (hervortreten, gehen, verschwinden), mindestens ein Drittel des Weges, nicht nur Bildrand
        // zu Bildrand (das ist die ganze Querung), ganzer Weg (auch der verdeckte) begehbar und eben
        if (seen < n / 3 || gaps !== 2) continue;
        // sichtbares Stück begehbar und eben (verdeckt kommt der Weg aus einer Seitenstraße oder einem Durchgang)
        let fine = true;
        for (let k = i; k <= j && fine; k++) if (!H[k] && !OK[k] && !nearH[k]) fine = false;
        if (!fine) continue;
        if (xs[i] < 0 && xs[j] > W0) continue;
        best.push({ Z, Y, X0: toX(xs[s0]), Dm: ((xs[j] - xs[i]) * Z) / c.f, seen: seen / n, h: wk.h, w: wk.box[2] - wk.box[0] });
      }
      if (best.length) break;
    }
  }
  if (!best.length) return null;
  best.sort((a, b) => b.seen * b.h - a.seen * a.h);
  const q = best[Math.floor(wr() * Math.min(3, best.length))];
  const K = Math.max(2, Math.round(q.Dm / ((maxStride() / 100) * o.hm * 0.9))), cyc = F.T / K;
  if (cyc < 0.7 || cyc > 1.35) return null;
  const nF = posesFit(q.h, q.w);
  if (!nF) return null;
  return { ...q, K, cyc, nF, stride: q.Dm / K };
}

/**
 * Radfahrer auf der Fahrbahn bzw. dem Radweg (Bahnen c.film.roads, von der Kulisse angemeldet): fährt mit 3,5 bis
 * 6,5 m/s quer durchs Bild, Kurbel und Beine drehen sich (Posen), Periode T/k.
 */
export function cyclists(c, p) {
  const F = c.film;
  if (!F || !F.roads.length) return [];
  const r = F.r.fork('rad'), out = [];
  const want = r.weighted([[1, 3], [2, 2]]);
  const lanes = r.shuffle(F.roads.slice());
  let got = 0;
  for (let i = 0; got < want && i < lanes.length; i++) {
    const L = lanes[i], Z = L.z, Y = L.Y ?? c.ground(c.camX, Z), dir = L.dir ?? r.sign();
    const rr = r.fork(`r${i}`), X = c.camX + ((rr.range(-0.3, 0.3) * W0) * Z) / c.f;
    const h = c.sx(1.75, Z);
    if (h < FILM.minH * 1.2 || h > 420) continue;
    // Spur muss großteils frei liegen (nicht hinter dem Motiv oder Häusern)
    const yB = c.p(c.camX, Y, Z)[1], yM = yB - h * 0.5;
    let vis = 0;
    for (let k = 0; k < 24; k++) { const a = ((k + 0.5) * W0) / 24; if (!covered(F, a - 2, a + 2, yM, yM, Z)) vis++; }
    if (vis < 7) continue;
    got++;
    F.reserved += 2;
    out.push({ z: Z, f: () => {
      const rd = rider(c, X, Z, rr.fork('figur'), { dir, Y, umbrella: null });
      if (!rd) { F.reserved -= 2; return ''; }
      const cw = rd.box[2] - rd.box[0], D = W0 + cw + 8, Dm = (D * Z) / c.f;
      let k = Math.max(1, Math.round((F.T * rr.range(4.2, 5.4)) / Dm));
      while (k > 1 && (Dm * k) / F.T > 7) k--;
      const v = (Dm * k) / F.T;
      if (v < 3 || v > 8.5) { F.reserved -= 2; return ''; }
      // Kurbel: etwa 5 m je Umdrehung, Periode teilt T
      const kc = Math.max(1, Math.round(F.T / (rd.dev / v)));
      return mover(c, { kind: 'bike', z: Z, el: 2, frames: rd.frames, shadow: rd.shadow, box: rd.box, foot: rd.foot, reserved: true,
        anim: { t: 'cross', dx: dir * D, cw, per: F.T / k, n: rd.frames.length, cyc: F.T / kc } }, () => '');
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
  const ok = room(F, 'crane', 2, false) && !F.hoisted && (F.used.crane ?? 0) <= 1;
  if (ok) F.hoisted = true;
  if (!ok) return rope() + load();
  const L = ropeBox[3] - ropeBox[1];
  const s1 = mover(c, { kind: 'crane', z: Z, key: `${key}s`, el: 1, box: ropeBox, anim: { t: 'rope', sy: r3((L + dy) / L), per: F.T } }, rope);
  const s2 = mover(c, { kind: 'crane', z: Z - 0.01, key: `${key}l`, el: 1, box: loadBox, anim: { t: 'lift', dy, per: F.T } }, load);
  return s1 + s2;
}

/**
 * Mensch mit Gebärden: Posen (frames, frames[0] = stehendes Bild) in fester Folge seq (Posennummer je Schlag, alle
 * Schläge gleich lang), eine Folge dauert per (teilt T). kind 'gest' (Redner, Händler) bzw. 'foto' (Fotografen).
 * Hilfslisten (Maße, Füße) der Posen werden verworfen: sie zählen nur einmal (fn, das stehende Bild, meldet sie).
 * still: Ersatz, wenn das Budget nicht reicht (z. B. wiegende Figur).
 */
export function poseLoop(c, kind, Z, box, frames, seq, per, fn, still = fn) {
  const F = c.film;
  if (!F || c.mirror != null) return still();
  const keep = (f) => () => { const nd = c.dims?.length ?? 0, nf = c.feet?.length ?? 0, t = f(); if (c.dims) c.dims.length = nd; if (c.feet) c.feet.length = nf; return t; };
  return mover(c, { kind, z: Z, el: 1, box, src: 'fig', frames: frames.map(keep), consume: true, still, anim: { t: 'frames', n: frames.length, cyc: per, seq } }, fn);
}

/**
 * Blitzlicht eines Fotografen: kurzer Lichtblitz am Blitzkopf (Mitte x, y, Radius rad in px), im Takt seiner
 * Posenfolge seq (je Schlag eine Pose, 0 = Kamera am Auge; die Folge dauert per). Es blitzt nur in Schlägen, in denen
 * die Kamera ruhig am Auge ist (auch davor und danach): einmal kurz bevor sie sinkt (Bild prüfen) und einmal sonst.
 * Animiert wird nur die Deckkraft; der Blitz liegt in derselben Ebene wie der Fotograf (gleicher Takt, gleicher
 * Start). Ohne Film: nichts (das stehende Bild blitzt über die Merkpunkte der Wetterebene).
 */
export function flashAt(c, Z, x, y, rad, seq, per) {
  const F = c.film;
  if (!F || c.mirror != null || !seq?.length) return '';
  const S = seq.length, up = (j) => seq[((j % S) + S) % S] === 0;
  const steady = [];
  for (let j = 0; j < S; j++) if (up(j - 1) && up(j) && up(j + 1)) steady.push(j);
  if (!steady.length) return '';
  const wr = rng(`${F.key}|blitz|${Math.round(x)}|${Math.round(y)}`);
  // vor dem Senken (letzter ruhiger Schlag vor einer gesenkten Pose), sonst ein beliebiger ruhiger Schlag
  const before = steady.filter((j) => !up(j + 2));
  const at = [before.length ? before[0] : wr.pick(steady)];
  const far = steady.filter((j) => at.every((a) => Math.min(Math.abs(j - a), S - Math.abs(j - a)) >= 4));
  if (far.length) at.push(wr.pick(far));
  at.sort((a, b) => a - b);
  const box = [x - rad, y - rad, x + rad, y + rad];
  const frame = () => `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(rad)}" fill="${c.rg([[0, '#ffffff', 0.95], [0.45, '#e6f0ff', 0.35], [1, '#e6f0ff', 0]])}"/>`;
  // Mitte des Schlags (die Pose steht dort sicher)
  return mover(c, { kind: 'flash', z: Z - 0.01, el: 1, box, frames: [frame], anim: { t: 'flash', per, at: at.map((j) => r3((j + 0.5) / S)) } }, () => '');
}

/**
 * Laufkatze fährt mit hängender Last den Ausleger entlang (um dx, dy px im Bild), steht an beiden Enden eine Weile
 * (Last aufnehmen, absetzen); fn zeichnet Katze, Seile und Last an der Ausgangslage.
 */
export function trolley(c, Z, box, dx, dy, fn, key) {
  const F = c.film;
  if (!F || c.mirror != null) return fn();
  if (!room(F, 'crane', 1, false)) return fn();
  return mover(c, { kind: 'crane', z: Z, key, el: 1, box, anim: { t: 'lift', dx, dy, per: F.T, hold: 0.3 } }, fn);
}

/**
 * Großes Schiff am Kai: hebt sich kaum merklich in der Dünung und neigt sich um Bruchteile eines Grades (Periode etwa
 * 6 s); am Bug kräuselt sich das Wasser (Schaumstreifen in drei Posen). Spiegelung bleibt im Grundbild.
 */
export function moored(c, Z, box, dy, deg, fn, key) {
  const F = c.film;
  if (!F) return fn();
  const k = Math.max(1, Math.round(F.T / 6));
  return mover(c, { kind: 'ship', z: Z, key, reflect: true, el: 1, box, anim: { t: 'bob', dy, rot: deg, per: F.T / k, ox: 0.5, oy: 0.95 } }, fn);
}
/** Wasser kräuselt sich (Posen frames, Periode etwa 1,2 s) */
export function ripple(c, Z, box, frames, orig) {
  const F = c.film;
  if (!F || c.mirror != null) return orig();
  const k = Math.max(1, Math.round(F.T / 1.2));
  return mover(c, { kind: 'wave', z: Z, el: 1, box, frames, anim: { t: 'frames', n: frames.length, cyc: F.T / k } }, orig);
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
  // zu viele Staffeln: die beiden mit dem wenigsten Dazwischen zusammenlegen. Teilquerungen (pass) brauchen ihre
  // Verdecker in der Vorderplatte: ihre Staffel wird nie mit der nächsten zusammengelegt; geht es nicht anders,
  // fallen sie weg (sie stehen nicht im Grundbild)
  const passIn = (b) => b.ms.some((m) => m.kind === 'pass');
  while (bands.length > FILM.bands) {
    let bi = -1;
    for (let i = 1; i < bands.length; i++) if (!passIn(bands[i - 1]) && (bi < 0 || bands[i].gap < bands[bi].gap)) bi = i;
    if (bi < 0) {
      const lost = bands.findIndex(passIn);
      bands[lost].ms = bands[lost].ms.filter((m) => m.kind !== 'pass');
      if (!bands[lost].ms.length) bands.splice(lost, 1);
      continue;
    }
    const a = bands[bi - 1], b = bands[bi];
    bands.splice(bi - 1, 2, { ms: [...a.ms, ...b.ms], gap: a.gap });
  }
  const live = new Set(bands.flatMap((b) => b.ms));
  for (let i = L.length - 1; i >= 0; i--) if (!live.has(L[i])) L.splice(i, 1);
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
  if (a.t === 'pass') return [Math.min(x0, x0 + a.dx), y0, Math.max(x1, x1 + a.dx), y1];
  if (a.t === 'pace') return [Math.min(x0, x0 + a.d), y0, Math.max(x1, x1 + a.d), y1];
  if (a.t === 'lift') return [Math.min(x0, x0 + (a.dx ?? 0)), Math.min(y0, y0 + a.dy), Math.max(x1, x1 + (a.dx ?? 0)), Math.max(y1, y1 + a.dy)];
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
    const per = a.per ?? T, wf = a.walk ?? 1;
    if (wf < 0.999) {
      // geht nur einen Teil der Schleife (wf), dann bleibt die Bahn leer (draußen)
      kf.push(`@keyframes ${nm}{0%{transform:translateX(${wPc(a0)}%);animation-timing-function:steps(${steps})}${r3(wf * 100)}%,100%{transform:translateX(${wPc(a1)}%)}}`);
      win = `animation:${nm} ${s(per)} linear infinite;animation-delay:${s(-ph * wf * per)}`;
    } else {
      kf.push(`@keyframes ${nm}{from{transform:translateX(${wPc(a0)}%)}to{transform:translateX(${wPc(a1)}%)}}`);
      win = `animation:${nm} ${s(per)} ${steps ? `steps(${steps})` : 'linear'} infinite;animation-delay:${s(-ph * per)}`;
    }
  } else if (a.t === 'pass') {
    // Teilquerung: vom verdeckten Anfang zum verdeckten Ende, in Schritten (Fuß steht), Sprung zurück verdeckt
    kf.push(`@keyframes ${nm}{from{transform:translateX(0)}to{transform:translateX(${wPc(a.dx)}%)}}`);
    win = `animation:${nm} ${s(T)} steps(${a.steps}) infinite`;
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
    // dx: auch seitlich (Laufkatze fährt den Ausleger entlang); hold: Anteil der Schleife, den es an beiden Enden steht
    const tf = a.dx ? `translate(${wPc(a.dx)}%,${hPc(a.dy)}%)` : `translateY(${hPc(a.dy)}%)`, hd = r2((a.hold ?? 0) * 50);
    kf.push(hd ? `@keyframes ${nm}{0%,${hd}%,100%{transform:none}${r2(50 - hd)}%,${r2(50 + hd)}%{transform:${tf}}}` : `@keyframes ${nm}{0%,100%{transform:none}50%{transform:${tf}}}`);
    win = `animation:${nm} ${s(a.per)} ease-in-out infinite`;
  } else if (a.t === 'flash') {
    // Lichtblitz: aus, an den Stellen at (Anteil der Folge) kurz voll an, dann rasch abklingend (etwa 0,15 s)
    const k = (v) => r3(Math.min(99.9, v * 100)), d1 = 0.05 / a.per, d2 = 0.15 / a.per;
    kf.push(`@keyframes ${nm}{0%,100%{opacity:0}${a.at.map((t) => `${k(t - 0.002)}%{opacity:0}${k(t)}%{opacity:1}${k(t + d1)}%{opacity:.18}${k(t + d2)}%{opacity:0}`).join('')}}`);
    win = `opacity:0;animation:${nm} ${s(a.per)} linear infinite`;
  } else if (a.t === 'rope') {
    kf.push(`@keyframes ${nm}{0%,100%{transform:none}50%{transform:scaleY(${a.sy})}}`);
    org = 'transform-origin:50% 0;';
    win = `animation:${nm} ${s(a.per)} ease-in-out infinite`;
  }
  let stAn = `wmv-st ${s(a.cyc)} steps(${m.n}) infinite${sd}`;
  if (a.seq && m.n > 1) {
    // Posen in fester Folge (Gebärden): jeder Schlag hält seine Pose (Sprung, kein Gleiten)
    const S = a.seq.length, at = (j) => `transform:translateX(${r3((-a.seq[j % S] / m.n) * 100)}%)`;
    kf.push(`@keyframes ${nm}s{${a.seq.map((_, j) => `${r3((j / S) * 100)}%{${at(j)}}`).join('')}100%{${at(0)}}}`);
    stAn = `${nm}s ${s(a.cyc)} step-end infinite`;
  }
  const strip = m.n > 1
    ? `<canvas class="wmv-f" data-c="s${i}" style="width:${m.n * 100}%;animation:${stAn}"></canvas>`
    : `<canvas class="wmv-f" data-c="s${i}"></canvas>`;
  return `<i class="wmv-w" style="${box};${org}${win}">${strip}</i>`;
}

/** Zahl der bewegten Elemente einer Ebene (jede Animation steht im style-Attribut) */
export const filmCount = (html) => (String(html).match(/animation:/g) ?? []).length;
