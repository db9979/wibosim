// Stufe 3: Menschen mit Haltung für die Hauptmotive (Körper mit Gelenk-Skelett aus koerper.js: Fuß bei 0, Scheitel
// bei 100 Einheiten = Körpergröße) mit frei gesetzten Händen oder benannten Posen: Stange halten, Schild hochhalten,
// Einkaufswagen schieben, Megafon an den Mund, Hand zum Gruß. Dazu Sitzende von hinten (Publikum, Ratstisch),
// Menschenreihen eines Protestzugs, Transparent zwischen zwei Stangen und Schilder auf Stöcken. Jede Figur steht auf
// dem Boden der Kulisse (Fußpunkt gemeldet) und meldet ihre Größe für die Größenprüfung.
import { lighten, darken, n, P, R, Ln, O } from './kit.js';
import { contact, castBox } from './core.js';
import { FONT } from '../cue.js';
import { SKIN3, HAIR3 } from './kopf.js';
import { body, officeChair } from './koerper.js';
import { paceFig, swayFig, poseLoop } from './film.js';

export const COATS = ['#3b4a6b', '#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#2f2f35', '#b56d4a', '#5d7f9a', '#d8cfc0', '#8a8f96', '#2d5d8c', '#7a3b5e'];
export const SKIN = SKIN3;
export const HAIR = HAIR3;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Kleidung und Haut einer Figur (deterministisch aus r) */
export function outfit(c, r, Z, o = {}) {
  const coat = c.air(c.shade(o.coat ?? o.top ?? r.pick([...COATS, c.pal.a1, c.pal.a3]), [0, 0, -1], 0.9), Z, 0.8);
  return { coat, pants: c.air(darken(r.pick(COATS), 0.4), Z, 0.8), skin: r.pick(SKIN), hair: r.pick(HAIR), vest: o.vest ?? null };
}

/**
 * Figur an Bildpunkt (x, y) mit Höhe h px (Gelenk-Skelett aus koerper.js). o: { coat, pants, skin, hair, back, dir,
 * step, hands: [[ux, uy], …] (Ziel der Handgelenke in Einheiten relativ zum Fuß; ux nach rechts im Bild) oder pose
 * (Name aus POSE), kind (Kleidung), lit, rim, vest (Warnweste), cap, labcoat (Kittel), glasses (Schutzbrille), glove
 * (Handschuhe), suit (Reinraumanzug), headset, tie, under }
 */
export function figure(c, x, y, h, o) {
  let pose = o.pose;
  if (!pose && o.hands) {
    const hs = o.hands;
    pose = { arms: [0, 1].map((i) => {
      const t = hs[i] ?? [i ? 11.4 : -11.4, 46.5];
      return { w: [t[0], t[1]], el: 'out', layer: t[1] > 88 && Math.abs(t[0]) < 7 ? 'top' : 'mid', k1: 1, k2: 1 };
    }) };
  }
  const kind = o.suit ? 'suit' : o.labcoat ? 'kittel' : o.kind ?? 'jacke';
  return body(c, x, y, h, { ...o, pose: pose ?? 'haengen', view: o.back ? 'back' : 'front', top: o.top ?? o.coat, kind, walk: o.walk });
}

/**
 * Figur in der Welt: steht bei (X, Z) auf dem Boden der Kulisse, Größe hm (m), Hände relativ in Einheiten.
 * Liefert SVG; Schatten gehen in die Schattenebene.
 */
export function standing(c, X, Z, r, o = {}) {
  // Bewegtbild (film.js): Gehende gehen wirklich (im Profil hin und her), Stehende verlagern das Gewicht; im Grundbild
  // fehlen sie dann. Ohne Film wie immer.
  if (c.film && c.mirror == null && !o.noFilm) {
    if (o.walk || o.pose === 'gehen') {
      // die stehende Fassung meldet Größe und Kleidung: die gehende Figur sieht genauso aus
      let look = null;
      const still = () => standingRaw(c, X, Z, r, { ...o, walk: false, pose: o.pose === 'gehen' ? undefined : o.pose, peek: (v) => { look = v; } });
      return paceFig(c, X, Z, r, { Y: o.Y, dir: o.dir, umbrella: o.umbrella, look: () => look }, still, c.filmWalk ?? (() => true));
    }
    // Gebärden (o.gest: Posen, o.seq: Folge je Schlag, o.rf: frischer Zufall wie r für jede Pose): Telefon ans Ohr,
    // Handzeichen, Zeigen; sonst Gewicht verlagern
    if (o.gest && o.rf) {
      const Y = o.Y ?? c.ground(X, Z), [x, y] = c.p(X, Y, Z), h = c.sx(o.hm ?? 1.8, Z);
      if (h >= 40) {
        const F = c.film, per = F.T / Math.max(1, Math.round(F.T / (o.per ?? 5)));
        const fr = o.gest.map((pz) => () => standingRaw(c, X, Z, o.rf(), { ...o, pose: pz }));
        const raw = () => standingRaw(c, X, Z, r, o);
        return poseLoop(c, 'gest', Z, [x - 0.62 * h, y - 1.25 * h, x + 0.62 * h, y + 0.08 * h], fr, o.seq, per, raw,
          () => swayFig(c, X, Y, Z, c.sx(o.hm ?? 1.75, Z), raw));
      }
    }
    return swayFig(c, X, o.Y ?? c.ground(X, Z), Z, c.sx(o.hm ?? 1.75, Z), () => standingRaw(c, X, Z, r, o));
  }
  return standingRaw(c, X, Z, r, o);
}
function standingRaw(c, X, Z, r, o) {
  const Y = o.Y ?? c.ground(X, Z);
  c.foot(o.name ?? 'Mensch', X, Y, Z);
  const hm = o.hm ?? r.range(1.64, 1.84);
  c.dim(o.dimName ?? 'Mensch', X, Y, Z, Y + hm);
  const [x, y] = c.p(X, Y, Z), h = c.sx(hm, Z);
  if (h < 3) return '';
  if (o.shadow !== false) c.shadowOn(contact(c, X, Y, Z, 0.7, 0.5, 0.36) + castBox(c, X - 0.25, X + 0.25, Z - 0.15, Z + 0.15, hm, Y));
  const f = outfit(c, r, Z, o);
  o.peek?.({ hm, coat: f.coat, pants: o.pants ? c.air(o.pants, Z, 0.8) : f.pants, skin: o.skin ?? f.skin, hair: o.hair ?? f.hair });
  // Schirm: die vordere Hand hält den Stock vor der Brust, das Dach sitzt über dem Kopf (hängt an der Hand)
  const um = o.umbrella ? (o.dir ?? 1) : 0;
  const oo = um ? { ...o, pose: undefined, hands: [[-11.4, 46.5], [um * 7, 70]] } : o;
  // Oberteil und Hose immer mit Dunst und Licht der Tiefe (auch wenn die Kleidung aus dress() kommt)
  let s = figure(c, x, y, h, { ...f, ...oo, coat: f.coat, top: f.coat, pants: o.pants ? c.air(o.pants, Z, 0.8) : f.pants, lit: c.side, rim: c.T.night ? '#ffd9a0' : c.T.sunCol ?? '#f4f6fa', step: o.step ?? r(), back: o.back ?? false, scarf: c.T.snow ? r.pick(['#b8413c', '#2f6e5e', '#c98a2b']) : undefined });
  if (um) s += umbrellaAt(x + um * 7 * (h / 100), y - 70 * (h / 100), y - 121 * (h / 100), h / 100, c.air(o.umbrella, Z, 0.8));
  return s;
}

/** Stockschirm: Stock von der Hand (hx, hy) senkrecht bis top, Dach mit Rippenbögen (s = Körpergröße/100 in px) */
function umbrellaAt(hx, hy, top, s, col) {
  const ur = 21 * s;
  let t = Ln(`M${n(hx)} ${n(hy + 2 * s)}V${n(top)}`, '#2a2522', Math.max(0.6, 1.3 * s));
  t += P(`M${n(hx - ur)} ${n(top + ur * 0.42)}Q${n(hx - ur * 0.9)} ${n(top - ur * 0.5)} ${n(hx)} ${n(top - ur * 0.55)}Q${n(hx + ur * 0.9)} ${n(top - ur * 0.5)} ${n(hx + ur)} ${n(top + ur * 0.42)}q${n(-ur / 3)} ${n(-ur * 0.16)} ${n(-ur * 2 / 3)} 0q${n(-ur / 3)} ${n(-ur * 0.16)} ${n(-ur * 2 / 3)} 0q${n(-ur / 3)} ${n(-ur * 0.16)} ${n(-ur * 2 / 3)} 0z`, col);
  if (ur > 6) t += Ln(`M${n(hx - ur * 0.33)} ${n(top + ur * 0.36)}Q${n(hx - ur * 0.2)} ${n(top - ur * 0.2)} ${n(hx)} ${n(top - ur * 0.55)}M${n(hx + ur * 0.33)} ${n(top + ur * 0.36)}Q${n(hx + ur * 0.2)} ${n(top - ur * 0.2)} ${n(hx)} ${n(top - ur * 0.55)}`, darken(col, 0.25), Math.max(0.5, 0.8 * s));
  return t;
}

/**
 * Sitzende von hinten (Publikum, Ratstisch, Handelstisch) mit Gelenk-Skelett. y = Höhe der Sitzfläche im Bild, h =
 * Körpergröße px. o: { chair: 'office' (Bürostuhl, Lehne vor dem Rücken), pose: 'tippen' | 'telefon' | 'zurueck' |
 * 'zeigen' | 'drehen' | 'ruhig' | 'kopf' | 'jubel' | Name aus POSE, phone (Telefon in der gehobenen Hand), coat, kind,
 * headset, jacket (Sakko über der Lehne), onHead }
 */
export function seatedBack(c, x, y, h, r, Z, o = {}) {
  const c0 = r.pick([...COATS, c.pal.a1]);
  const coat = c.air(c.shade(o.coat ?? c0, [0, 0, -1], 0.9), Z ?? 8, 0.6), hair = r.pick(HAIR), skin = r.pick(SKIN);
  const side = r.chance(0.5) ? 1 : -1, p = o.pose ?? 'ruhig';
  const map = { ruhig: 'tisch', drehen: 'tippen', zeigen: o.phone ? 'handy2' : 'zeigen-sitz' };
  const pose = map[p] ?? p;
  let out = body(c, x, y, h, { view: 'back', seat: true, pose, m: side, top: coat, kind: o.kind ?? 'hemd', skin, hair, headset: o.headset, lit: c.side ?? 1, onHead: o.onHead, pants: '#2a2e38', maxLod: o.maxLod });
  if (o.chair === 'office') out += officeChair(x, y, h / 100, c.air('#262a33', Z ?? 8, 0.5), { view: 'back', jacket: o.jacket, lite: c.lite && h < 40 });
  return out;
}

/** Händlerin oder Händler am Tisch (von hinten): Pose aus r, Bürostuhl. Sitzhöhe 0,46 m bei Tiefe Z. */
export function deskWorker(c, X, Z, r, o = {}) {
  c.foot('Stuhl', X, 0, Z);
  const pose = o.pose ?? r.weighted([['tippen', 5], ['telefon', 1.6], ['zurueck', 1.2], ['drehen', 1.6], ['zeigen', 0.6]]);
  const [x, y] = c.p(X, 0.46, Z);
  return seatedBack(c, x, y, c.sx(r.range(1.62, 1.84), Z), r, Z, { chair: 'office', pose });
}

/** Schild auf einem Stock, von einer Hand gehalten: Stockfuß in der Hand, Tafel oben (Bildpunkte) */
export function placard(c, hx, hy, top, w, col, text = '') {
  const bw = w, bh = w * 0.7;
  let s = Ln(`M${n(hx)} ${n(hy + 2)}V${n(top + bh * 0.5)}`, '#6a5038', Math.max(0.8, w * 0.06));
  s += R(hx - bw / 2, top - bh * 0.1, bw, bh, col) + R(hx - bw / 2, top - bh * 0.1, bw, Math.max(0.6, bh * 0.08), lighten(col, 0.3), O(0.7));
  if (text && bw > 26) s += `<text x="${n(hx)}" y="${n(top + bh * 0.5)}" text-anchor="middle" font-size="${n(Math.min(bh * 0.42, (bw * 1.6) / Math.max(4, text.length)))}" font-weight="800" ${FONT} fill="#1d2433">${esc(text)}</text>`;
  else if (bw > 8) s += Ln(`M${n(hx - bw * 0.3)} ${n(top + bh * 0.25)}h${n(bw * 0.6)}M${n(hx - bw * 0.3)} ${n(top + bh * 0.45)}h${n(bw * 0.45)}`, darken(col, 0.45), Math.max(0.6, bh * 0.08), O(0.7));
  return s;
}

/**
 * Transparent zwischen zwei Stangen: Tuch in Weltkoordinaten (x0…x1 bei Tiefe Z, Unterkante y0, Oberkante y1 über dem
 * Boden Y), Stangen von yLow (in den Händen der Träger) bis über das Tuch. Text: feste Losung (nie Schlagzeile).
 */
export function banner3(c, x0, x1, Z, Y, y0, y1, col, text) {
  const a = c.p(x0, Y + y1, Z), b = c.p(x1, Y + y0, Z), pole = Math.max(1, c.sx(0.05, Z));
  const w = b[0] - a[0], h = b[1] - a[1];
  let s = '';
  for (const X of [x0, x1]) { const p0 = c.p(X, Y + 0.55, Z), p1 = c.p(X, Y + y1 + 0.25, Z); s += Ln(`M${n(p0[0])} ${n(p0[1])}V${n(p1[1])}`, c.air('#5a4630', Z, 0.6), pole); }
  const sag = h * 0.1;
  const d = `M${n(a[0])} ${n(a[1])}q${n(w / 2)} ${n(sag)} ${n(w)} 0v${n(h)}q${n(-w / 2)} ${n(sag * 0.6)} ${n(-w)} 0z`;
  const cc = c.air(c.shade(col, [0, 0, -1]), Z, 0.6);
  s += P(d, cc) + P(d, c.lgu([[0, '#000', 0.1], [0.3, '#fff', 0.08], [0.55, '#000', 0.12], [0.8, '#fff', 0.06], [1, '#000', 0.12]], a[0], 0, b[0], 0));
  s += Ln(`M${n(a[0])} ${n(a[1] + h * 0.07)}q${n(w / 2)} ${n(sag)} ${n(w)} 0M${n(a[0])} ${n(b[1] - h * 0.07)}q${n(w / 2)} ${n(sag * 0.6)} ${n(w)} 0`, darken(cc, 0.3), Math.max(0.5, h * 0.03), O(0.6));
  if (text) {
    const t = String(text).toUpperCase(), fs = Math.min(h * 0.52, (w * 1.5) / Math.max(6, t.length));
    if (fs > 3) s += `<text x="${n(a[0] + w / 2)}" y="${n(a[1] + h * 0.5 + sag * 0.5 + fs * 0.36)}" text-anchor="middle" font-size="${n(fs)}" font-weight="800" ${FONT} fill="#ffffff" letter-spacing=".03em">${esc(t)}</text>`;
  }
  return s;
}

/**
 * Protestgruppe: Reihen von Menschen (vorn ausgearbeitet, hinten dichter), einige mit Schildern, vorn ein Transparent
 * mit zwei Trägern. Ort: Mitte X, vorderste Reihe bei Z, Breite wm (m), Tiefe dm (m). Liefert Zeichenaufträge {z, f}.
 * o: { slogan, banner (Farbe), dir (Gehrichtung −1/1 oder 0 = stehen, zur Kamera), back (Rückenansicht), signs (Anteil) }
 */
export function protest(c, X, Z, wm, dm, r, o = {}) {
  const items = [];
  const signCols = ['#f4efe2', '#ffd75a', '#e8e2d0', '#ffffff', '#f2c4b0', '#cfe4f0'];
  const rows = Math.max(2, Math.round(dm / 1.1));
  for (let j = rows - 1; j >= 0; j--) {
    const z = Z + 0.6 + j * (dm / rows);
    const k = Math.max(3, Math.round(wm / (j === 0 ? 1.0 : 0.85)));
    for (let i = 0; i < k; i++) {
      const xx = X - wm / 2 + ((i + 0.5) * wm) / k + r.range(-0.22, 0.22), zz = z + r.range(-0.25, 0.25), rr = r.fork(`p${j}-${i}`);
      const sign = rr.chance(o.signs ?? 0.28);
      const fist = !sign && rr.chance(0.12);
      items.push({ z: zz, f: () => {
        const Y = c.ground(xx, zz);
        const hm = rr.range(1.62, 1.86), [px, py] = c.p(xx, Y, zz), h = c.sx(hm, zz), s = h / 100;
        let hands, extra = '';
        if (sign) {
          const side = rr.sign();
          hands = side > 0 ? [[-9, 52], [5, 112]] : [[-5, 112], [9, 52]];
          const hx = px + side * 5 * s, hy = py - 112 * s, top = py - (rr.range(2.3, 2.55) / hm) * 100 * s;
          extra = (z2) => placard(c, hx, hy, top, c.sx(rr.range(0.55, 0.75), z2), c.air(rr.pick(signCols), z2, 0.6));
        } else if (fist) hands = rr.chance(0.5) ? [[-12, 50], [9, 118]] : [[-9, 118], [12, 50]];
        let s2 = standing(c, xx, zz, rr, { hm, hands, back: o.back ?? false, dir: o.dir || rr.sign(), step: o.dir ? rr() : 0.5, name: 'Demonstrant', vest: o.vest && rr.chance(0.6) ? c.air('#e8d22a', zz, 0.5) : null });
        if (extra) s2 += extra(zz);
        return s2;
      } });
    }
  }
  if (o.banner) {
    // Transparent vor der ersten Reihe, getragen von zwei Menschen direkt dahinter
    const bw = Math.min(wm * 0.7, r.range(3.6, 5)), bx0 = X - bw / 2 + r.range(-0.4, 0.4), bx1 = bx0 + bw, bz = Z + 0.2;
    items.push({ z: bz - 0.05, f: () => {
      const Y = c.ground((bx0 + bx1) / 2, bz);
      c.foot('Transparentträger', bx0, c.ground(bx0, bz + 0.25), bz + 0.25);
      c.foot('Transparentträger', bx1, c.ground(bx1, bz + 0.25), bz + 0.25);
      c.dim('Transparent', (bx0 + bx1) / 2, Y, bz, Y + 1.55);
      let s = '';
      for (const [xx, sd] of [[bx0, -1], [bx1, 1]]) {
        const rr = r.fork(`tr${sd}`), hm = rr.range(1.66, 1.84), u = (m) => (m / hm) * 100;
        // Hände an der Stange (außen) und am Tuchrand
        const hands = sd < 0 ? [[-2, u(1.25)], [3, u(1.0)]] : [[-3, u(1.0)], [2, u(1.25)]];
        s += standing(c, xx + sd * 0.12, bz + 0.25, rr, { hm, hands, back: o.back ?? false, dir: -sd, step: 0.5, name: 'Transparentträger', shadow: true });
      }
      return s + banner3(c, bx0, bx1, bz, Y, 0.72, 1.5, o.banner, o.slogan);
    } });
  }
  return items;
}
