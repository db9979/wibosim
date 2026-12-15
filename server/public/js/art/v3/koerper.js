// Stufe 3: Körper mit Gelenk-Skelett. Eine Figur ist 100 Einheiten groß (Fuß 0, Scheitel 100); die Proportionen
// folgen dem Menschen (Kopf etwa 1/7,5 der Größe): Kinn 87, Schultergelenk 81,5, Ellbogen etwa 63, Taille 62,
// Hüftgelenk 52, Knie 28, Knöchel 5. Arme werden über zwei Knochen (Oberarm 19, Unterarm 16,5) zum Ziel der Hand
// geführt (zweigliedrige Rückwärtsrechnung, Ellbogen nach außen, unten oder oben); Glieder sind sich verjüngende
// Kapseln, die Ärmel folgen den Gliedern, Hände haben Daumen. Kleidung (Hemd, Bluse, Pullover, Sakko, Kittel,
// Reinraumanzug) folgt dem Rumpf mit Schultern, Taille und Hüfte; Hosen den Beinen. Ansicht von vorn oder von
// hinten; sitzend (Bezugspunkt = Sitzfläche), kniend, stehend oder gehend. Posen sind benannte Gelenkziele (POSE),
// die Räume wählen sie nach Regeln (Stimmung, Nachbarn verschieden), nicht zufällig.
// Zeichenfolge: Beine, Arme hinter dem Rumpf, Rumpf, Arme vor dem Rumpf, Hals und Kopf, Arme vor dem Kopf.
// Stühle (Bürostuhl, Konferenzstuhl, Saalsitz) passen zur Sitzfläche und verdecken den Rücken richtig.
import { lighten, darken, n, P, R, C, E, O } from './core.js';

/** Rundung: große Figuren auf eine Nachkommastelle, kleinere ganzzahlig (spart Platz) */
let F = n;
const setRound = (h) => { F = h > 480 ? n : Math.round; };
import { head3, headStyle } from './kopf.js';

export const UA = 19, FA = 16.5, SH = 9.6, SY = 81.5, HIP = 52;

/** sich verjüngende Kapsel von (x1, y1, Radius r1) nach (x2, y2, r2) als Pfad */
export function capsule(x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 0.001, nx = -dy / L, ny = dx / L;
  return `M${F(x1 + nx * r1)} ${F(y1 + ny * r1)}L${F(x2 + nx * r2)} ${F(y2 + ny * r2)}A${F(r2)} ${F(r2)} 0 0 0 ${F(x2 - nx * r2)} ${F(y2 - ny * r2)}L${F(x1 - nx * r1)} ${F(y1 - ny * r1)}A${F(r1)} ${F(r1)} 0 0 0 ${F(x1 + nx * r1)} ${F(y1 + ny * r1)}z`;
}

/** Ellbogen für Schulter S, Handgelenk W (Einheiten, y nach oben), Knochenlängen a, b; Hinweis el: out|down|up */
export function solve(S, W, a, b, el, side) {
  let dx = W[0] - S[0], dy = W[1] - S[1], d = Math.hypot(dx, dy);
  const max = (a + b) * 0.995, min = Math.abs(a - b) + 0.5;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < min) { const k = min / (d || 1); dx *= k; dy *= k; d = min; }
  const w = [S[0] + dx, S[1] + dy];
  const t = (a * a - b * b + d * d) / (2 * d);
  let hgt = Math.sqrt(Math.max(0, a * a - t * t));
  // gehobener Arm: Ellbogen nur leicht gebeugt (sonst spitzer Knick wie ">"; der Oberarm wirkt dann etwas verkürzt)
  if (el === 'out' && W[1] > S[1] + 15) hgt = Math.min(hgt, 0.04 * d);
  const ux = dx / d, uy = dy / d, mx = S[0] + ux * t, my = S[1] + uy * t;
  const e1 = [mx - uy * hgt, my + ux * hgt], e2 = [mx + uy * hgt, my - ux * hgt];
  let e;
  if (el === 'down') e = e1[1] < e2[1] ? e1 : e2;
  else if (el === 'up') e = e1[1] > e2[1] ? e1 : e2;
  else e = e1[0] * side > e2[0] * side ? e1 : e2;
  return [e, w];
}

/** Haltungen: Arm-Ziele (Handgelenk, Einheiten im Stehrahmen), Ellbogen, Ebene, Gegenstand. m = führende Seite (±1) */
export function POSE(name, m = 1, view = 'front') {
  const A = (u, v, o = {}) => ({ w: [u, v], el: 'out', layer: 'mid', k1: 1, k2: 1, ...o });
  const hide = view === 'back' ? 'back' : 'mid';   // Hände vor dem Körper: von hinten verdeckt
  const flip = (a) => ({ ...a, w: [-a.w[0], a.w[1]], ...(a.e ? { e: [-a.e[0], a.e[1]] } : {}) });
  const pair = (a, b) => (m > 0 ? [a, b] : [flip(b), flip(a)]);
  const mir = (a) => (m > 0 ? a : flip(a));
  switch (name) {
    case 'haengen': return { arms: [A(-11.4, 46.5), A(11.4, 46.5)] };
    case 'gefaltet': return { arms: [A(-1.6, 50, { layer: hide, k2: 0.85 }), A(1.6, 50.5, { layer: hide, k2: 0.85 })] };
    case 'huefte': return { arms: [A(-10.6, 55, { k2: 0.8 }), A(10.6, 55, { k2: 0.8 })] };
    case 'verschraenkt': return { arms: [A(5.2, 67.5, { layer: view === 'back' ? 'back' : 'mid', k1: 0.9, k2: 0.75, el: 'down' }), A(-5.2, 66, { layer: view === 'back' ? 'back' : 'mid', k1: 0.9, k2: 0.75, el: 'down' })] };
    case 'gehen': return { arms: [A(-11, 48 + 2.5 * m), A(11, 48 - 2.5 * m)], walk: true };
    case 'tippen': return { arms: [A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' })] };
    case 'maus': return { arms: pair(A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(12.5, 65, { layer: hide, k1: 0.8, k2: 0.35, el: 'down' })) };
    case 'telefon': return { arms: pair(A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(8.6, 86, { e: [14, 69], layer: view === 'back' ? 'back' : 'top', hold: 'handset' })) };
    case 'kopf': return { arms: [A(-6.2, 95.5, { layer: 'top', k2: 0.9 }), A(6.2, 95.5, { layer: 'top', k2: 0.9 })] };
    case 'stirn': return { arms: pair(A(-11.4, 47), A(4.6, 92.5, { e: [16.5, 74], layer: view === 'back' ? 'back' : 'top' })) };
    case 'zurueck': return view === 'back'
      // Hände hinter dem Kopf verschränkt: von hinten treffen sie sich mittig am Hinterkopf
      ? { arms: [A(-2, 95, { layer: 'top', k2: 0.9 }), A(2, 95.4, { layer: 'top', k2: 0.9 })], lean: 0, sink: 2.5 }
      : { arms: [A(-4.2, 95.5, { layer: 'back', k2: 0.9 }), A(4.2, 95.5, { layer: 'back', k2: 0.9 })], lean: 0, sink: 2.5 };
    case 'handy': return { arms: pair(A(-11.4, 47), A(9, 114, { hold: 'phone', el: 'out', k1: 0.95 })) };
    case 'handy2': return { arms: pair(A(-11.4, 47), A(11.5, 103, { e: [15.5, 87.5], hold: 'phone' })) };   // Oberarm nach vorn (verkürzt), Unterarm hoch
    case 'zeigen': return { arms: pair(A(-11.4, 47), A(27, 95, { hold: 'point', el: 'down' })) };
    case 'zeigen-sitz': if (view === 'back') return { arms: pair(A(-6.5, 66, { layer: 'back', k1: 0.82, k2: 0.32, el: 'down' }), A(11.5, 99, { e: [13, 88], hold: 'point' })) };   // nach vorn gestreckt, von hinten verkürzt
      return { arms: pair(A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(14, 98, { hold: 'point', el: 'down', k2: 0.8 })) };
    case 'melden': return { arms: pair(A(-11.4, 47), A(10.5, 118, { hold: 'open', el: 'out' })) };
    case 'jubel': return { arms: [A(-15, 116, { hold: 'fist' }), A(15, 116, { hold: 'fist' })] };
    case 'faust': return { arms: pair(A(-11.4, 47), A(12, 114, { hold: 'fist' })) };
    case 'notiz': return { arms: pair(A(-2.5, 64, { layer: hide, k2: 0.55, el: 'down', hold: 'pad' }), A(2.5, 66.5, { layer: hide, k2: 0.5, el: 'down', hold: 'pen' })) };
    case 'foto': return view === 'back'
      // von hinten: Unterarme und Kamera vor dem Gesicht, vom Kopf verdeckt; Ellbogen seitlich abgespreizt
      // von hinten: Ellbogen hoch und seitlich abgewinkelt, Hände auf Ohrhöhe an den Enden der Kamera
      ? { arms: [A(-8.4, 93.5, { e: [-17.5, 85], layer: 'mid', k2: 0.5, hold: 'camera' }), A(8.4, 93.5, { e: [17.5, 85], layer: 'mid', k2: 0.5 })] }
      : { arms: [A(-6.2, 90, { layer: 'top', k2: 0.55, el: 'down', hold: 'camera' }), A(6.2, 90, { layer: 'top', k2: 0.55, el: 'down' })] };
    case 'stativ': return { arms: pair(A(-11.4, 47), A(11.8, 64, { k1: 0.92, k2: 0.45, el: 'down', layer: hide })) };   // Hand vorn am Schwenkarm
    case 'arbeit': return { arms: [A(-6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' })] };
    case 'pipette': return { arms: pair(A(-6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(4, 70, { layer: hide, k2: 0.55, el: 'down', hold: 'pipette' })) };
    case 'kolben': return { arms: pair(A(-6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(13, 101, { hold: 'flask', el: 'out' })) };
    case 'schieber': return { arms: [A(-7.5, 64, { layer: hide, k2: 0.6, el: 'down' }), A(7.5, 64, { layer: hide, k2: 0.6, el: 'down' })] };
    case 'pult': return { arms: [A(-10.5, 61, { layer: hide, k2: 0.6, el: 'down' }), A(10.5, 61, { layer: hide, k2: 0.6, el: 'down' })] };
    case 'geste': return { arms: pair(A(-10.5, 61, { layer: hide, k2: 0.6, el: 'down' }), A(17, 83, { el: 'down', hold: 'open' })) };
    case 'tisch': return { arms: [A(-7.5, 63, { layer: hide, k1: 0.85, k2: 0.45, el: 'down' }), A(7.5, 63, { layer: hide, k1: 0.85, k2: 0.45, el: 'down' })] };
    case 'kinn': return { arms: pair(A(-7.5, 63, { layer: hide, k1: 0.85, k2: 0.45, el: 'down' }), A(3, 84, { e: [9, 65], layer: view === 'back' ? 'back' : 'top' })) };
    case 'kasten': return { arms: [A(-6, 55, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(5, 56, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' })] };
    default: return { arms: [mir(A(-11.4, 46.5)), mir(A(11.4, 46.5))] };
  }
}

/**
 * Körper an Bildpunkt (x, y) mit Körpergröße h px. o: { view: 'front' | 'back', seat (y = Sitzfläche), kneel, pose
 * (Name oder {arms}), m (führende Seite), lean, dir, top (Oberteil-Farbe), kind (hemd | bluse | pulli | sakko |
 * kittel | suit | jacke), under (Hemd unter Sakko/Kittel), tie, pants, shoes, skin, hair, style, grey, headset,
 * glasses, glove, cap, vest, scarf, lit, rim, step (0…1), legs: false (Beine weglassen, z. B. hinter dem Tisch), maxLod
 * (Detailstufe begrenzen, wenn der Körper größtenteils verdeckt ist),
 * onHead(cx, cy, rad, svg) }
 */
export function body(c, x, y, h, o) {
  const t = bodyRaw(c, x, y, h, o);
  // Prüfmodus (renderV3 mit o.mark): jede Figur als markierte Gruppe, damit Tests Transparenz und Verdeckung prüfen können
  if (c.markFig && t) { c.markFig.push([x, y, h]); return `<g data-fig="">${t}</g>`; }
  return t;
}
function bodyRaw(c, x, y, h, o) {
  setRound(h);
  const s = h / 100;
  if (h < 2.5) return '';
  const lod = Math.min(o.maxLod ?? 2, h < 16 ? 0 : h < 120 || (c.lite && h < 420) ? 1 : 2);
  const back = o.view === 'back', lit = o.lit ?? c.side ?? 1, m = o.m ?? 1;
  const pz = typeof o.pose === 'object' && o.pose ? o.pose : POSE(o.pose ?? 'haengen', m, back ? 'back' : 'front');
  const H0 = o.seat ? -50 : o.kneel ? -21 : 0;
  const lean = (o.lean ?? pz.lean ?? 0), sink = (o.sink ?? pz.sink ?? 0);
  const L = (v) => lean * Math.max(0, Math.min(1.6, (v - HIP) / 30));
  const X = (u, v) => x + (u + L(v)) * s, Y = (v) => y - (v + H0 - (v > HIP ? sink : 0)) * s;
  const pt = (u, v) => `${F(X(u, v))} ${F(Y(v))}`;
  const top = o.top ?? '#4a5568', kind = o.kind ?? 'hemd', skin = o.skin, pants = o.pants ?? '#2e3440', shoes = o.shoes ?? '#1e1a18';
  const sleeve = kind === 'suit' || kind === 'kittel' ? top : top, hand = o.glove ?? skin;
  const longCoat = kind === 'kittel' || kind === 'suit';
  let legs = '', armsB = '', torso = '', armsM = '', head = '', armsT = '';
  // sitzend: hängende Hände ruhen auf den Oberschenkeln (von hinten verdeckt)
  const arms = o.seat ? pz.arms.map((a) => (a.w[1] < 56 && !a.e ? { ...a, w: [a.w[0] * 0.8, 57], k2: 0.6, el: 'down', layer: back ? 'back' : a.layer } : a)) : pz.arms;
  if (lod < 2) return bodyLite(c, x, y, s, o, { back, lit, m, X, Y, arms, kind, top, skin, pants, shoes, hand, lod, H0 });
  // ------------------------------------------------ Beine
  if (o.legs !== false) {
    const pc = longCoat && kind === 'suit' ? top : pants, pd = darken(pc, 0.14);
    const leg = (hx, hy, kx, ky, ax, ay, col, sole) => {
      let t = P(capsule(X(hx, hy), Y(hy), 4.7 * s, X(kx, ky), Y(ky), 3.7 * s) + capsule(X(kx, ky), Y(ky), 3.6 * s, X(ax, ay), Y(ay), 2.6 * s), col);
      if (lod > 0) t += sole ? E(X(ax, ay), Y(ay) + 0.6 * s, 2.9 * s, 1.6 * s, darken(shoes, 0.2)) : E(X(ax + (ax > 0 ? 0.6 : -0.6), ay), Y(ay - 2) , 3.3 * s, 2.0 * s, shoes);
      return t;
    };
    if (o.seat && !back) {
      // sitzend von vorn: Oberschenkel zur Kamera (verkürzt), Unterschenkel senkrecht bis zum Boden (Sitz 26 über Boden)
      legs += P(capsule(X(-4.4, 52), Y(52), 5 * s, X(-5.4, 47), Y(47), 4.4 * s) + capsule(X(4.4, 52), Y(52), 5 * s, X(5.4, 47), Y(47), 4.4 * s), pants);
      legs += P(capsule(X(-5.6, 47), Y(47), 3.6 * s, X(-6, 27.5), Y(27.5), 2.6 * s) + capsule(X(5.6, 47), Y(47), 3.6 * s, X(6, 27.5), Y(27.5), 2.6 * s), pd);
      if (lod > 0) legs += E(X(-6.4, 26), Y(26), 3.4 * s, 2 * s, shoes) + E(X(6.4, 26), Y(26), 3.4 * s, 2 * s, shoes);
    } else if (o.seat) {
      // von hinten verdeckt Stuhl bzw. Sitz die Beine
    } else if (o.kneel) {
      // kniend (von hinten bzw. vorn): ein Knie am Boden, das andere Bein aufgestellt
      const k = m;
      legs += leg(-4.4 * k, 52, -5 * k, 25.5, -5.5 * k, 21, pd, back);
      legs += leg(4.4 * k, 52, 5.5 * k, 44, 5.8 * k, 21.5, pc, false);
    } else {
      const st = pz.walk || o.walk ? ((o.step ?? 0.5) * 2 - 1) : 0;
      // Gehen: das vordere Bein steht tiefer im Bild (näher), das hintere höher; leichtes Knie
      const fa = -st * 1.8, fb = st * 1.8;
      legs += leg(-4.3, 51, -4.7, 28 + fa * 0.5, -4.6, 5 + fa, pd, false);
      legs += leg(4.3, 51, 4.7, 28 + fb * 0.5, 4.6, 5 + fb, pc, false);
      // Becken (Hose) zwischen den Hüften
      legs += P(`M${pt(-8.6, 54)}L${pt(8.6, 54)}L${pt(8.2, 46)}Q${pt(0, 43)} ${pt(-8.2, 46)}z`, pc);
    }
  }
  // ------------------------------------------------ Rumpf
  const hem = kind === 'kittel' || kind === 'suit' ? (o.seat ? 47 : 29) : kind === 'sakko' || kind === 'jacke' ? 47 : 51.5;
  const hw = longCoat ? (o.seat ? 9.6 : 10.6) : 8.8;
  const lt = lighten(top, 0.12), dk = darken(top, 0.16);
  const fill = `url(#${c.def(`kg${top}${lit}`, (id) => `<linearGradient id="${id}"><stop offset="0" stop-color="${lit > 0 ? dk : lt}"/><stop offset=".55" stop-color="${top}"/><stop offset="1" stop-color="${lit > 0 ? lt : dk}"/></linearGradient>`)})`;
  const tp = `M${pt(-3.2, 85)}Q${pt(-6.6, 84.8)} ${pt(-10, 83)}Q${pt(-12.7, 81.8)} ${pt(-12.2, 76.5)}L${pt(-10.4, 71.5)}Q${pt(-9.6, 66.5)} ${pt(-7.9, 62)}Q${pt(-8.3, 57)} ${pt(-hw, hem + 3)}L${pt(-hw, hem)}L${pt(hw, hem)}L${pt(hw, hem + 3)}Q${pt(8.3, 57)} ${pt(7.9, 62)}Q${pt(9.6, 66.5)} ${pt(10.4, 71.5)}L${pt(12.2, 76.5)}Q${pt(12.7, 81.8)} ${pt(10, 83)}Q${pt(6.6, 84.8)} ${pt(3.2, 85)}z`;
  torso += P(tp, fill);
  if (lod > 0 && kind !== 'kittel' && kind !== 'suit' && hem > 50 && !(o.seat && back)) torso += P(`M${pt(-8.7, 53)}L${pt(8.7, 53)}L${pt(8.7, 51.4)}L${pt(-8.7, 51.4)}z`, darken(pants, 0.25));
  if (o.vest) torso += P(`M${pt(-8.4, 79)}L${pt(-8.2, 52)}L${pt(8.2, 52)}L${pt(8.4, 79)}Q${pt(0, 76)} ${pt(-8.4, 79)}z`, o.vest) + (lod === 2 ? P(`M${pt(-8.3, 62)}L${pt(8.3, 62)}L${pt(8.3, 60.5)}L${pt(-8.3, 60.5)}zM${pt(-8.3, 70)}L${pt(8.3, 70)}L${pt(8.3, 68.5)}L${pt(-8.3, 68.5)}z`, '#f4f4ec', O(0.85)) : '');
  if (lod === 2) {
    const ln = (d, col, w, ex = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${F(w * s)}"${ex}/>`;
    if (back) {
      // Rücken: Mittelnaht bzw. Passe, Schulterblatt-Falten
      // Rücken eindeutig als Rücken: Kittel mit Rückengurt, Sakko mit Rückennaht ab der Taille, Hemd mit nach oben
      // gewölbter Passe (keine Linie, die wie eine Knopfleiste oder ein Ausschnitt wirkt)
      if (kind === 'kittel') torso += P(`M${pt(-5.5, 61.5)}L${pt(5.5, 61.5)}L${pt(5.5, 59.3)}L${pt(-5.5, 59.3)}z`, darken(top, 0.1)) + (h >= 200 ? C(X(-4.5, 60.4), Y(60.4), 0.55 * s, darken(top, 0.3)) + C(X(4.5, 60.4), Y(60.4), 0.55 * s, darken(top, 0.3)) : '');
      else if (h < 200) { /* Nähte erst bei großen Figuren */ } else if (kind === 'sakko' || kind === 'jacke') torso += ln(`M${pt(0, 66)}L${pt(0, hem + 0.5)}`, darken(top, 0.3), 0.6, ' opacity=".6"');
      else torso += ln(`M${pt(-9.5, 77.5)}Q${pt(0, 80.5)} ${pt(9.5, 77.5)}`, darken(top, 0.25), 0.6, ' opacity=".5"');
      if (h > 300) torso += ln(`M${pt(-6, 74)}Q${pt(-4, 68)} ${pt(-5.5, 63)}M${pt(6, 74)}Q${pt(4, 68)} ${pt(5.5, 63)}`, darken(top, 0.2), 0.5, ' opacity=".4"');
      // Kragen hinten
      torso += P(`M${pt(-3.6, 85.2)}Q${pt(0, 86.4)} ${pt(3.6, 85.2)}L${pt(3.2, 83.8)}Q${pt(0, 84.6)} ${pt(-3.2, 83.8)}z`, kind === 'sakko' ? darken(top, 0.2) : kind === 'hemd' || kind === 'bluse' ? lighten(top, 0.08) : darken(top, 0.12));
    } else {
      const und = o.under ?? '#f2f2ee';
      if (kind === 'sakko' || kind === 'kittel' || kind === 'jacke') {
        // offenes Oberteil: Hemd im V, Revers, Krawatte, Knöpfe
        const vb = kind === 'kittel' ? 70 : 66;
        torso += P(`M${pt(-3.4, 85)}L${pt(0, vb)}L${pt(3.4, 85)}z`, und);
        if (o.tie) torso += P(`M${pt(-0.9, 84.2)}L${pt(0.9, 84.2)}L${pt(1.4, vb + 1)}L${pt(0, vb - 0.8)}L${pt(-1.4, vb + 1)}z`, o.tie);
        torso += ln(`M${pt(-3.6, 85)}L${pt(-5.4, 78)}L${pt(-1.2, vb + 1.5)}M${pt(3.6, 85)}L${pt(5.4, 78)}L${pt(1.2, vb + 1.5)}`, darken(top, 0.32), 0.6);
        torso += ln(`M${pt(0, vb)}L${pt(0, hem + 0.5)}`, darken(top, 0.28), 0.5);
        if (kind === 'kittel') torso += ln(`M${pt(-8.2, 60)}h${F(4.5 * s)}M${pt(3.7, 60)}h${F(4.5 * s)}M${pt(3.8, 77)}h${F(3.4 * s)}`, darken(top, 0.22), 0.5);
        else torso += C(X(0.6, 60), Y(60), 0.5 * s, darken(top, 0.35)) + C(X(0.6, 55.5), Y(55.5), 0.5 * s, darken(top, 0.35));
      } else if (kind === 'hemd') {
        torso += P(`M${pt(-3.4, 85.2)}L${pt(-1.2, 81.6)}L${pt(0, 83.4)}L${pt(1.2, 81.6)}L${pt(3.4, 85.2)}z`, lighten(top, 0.14)) + ln(`M${pt(0, 83)}L${pt(0, 52)}`, darken(top, 0.22), 0.45);
        if (o.tie) torso += P(`M${pt(-0.8, 83.2)}L${pt(0.8, 83.2)}L${pt(1.3, 63)}L${pt(0, 61.6)}L${pt(-1.3, 63)}z`, o.tie);
      } else if (kind === 'bluse' || kind === 'pulli') {
        torso += P(`M${pt(-3.6, 85.1)}Q${pt(0, 81.4)} ${pt(3.6, 85.1)}z`, kind === 'pulli' ? darken(top, 0.18) : darken(skin, 0.08));
      }
    }
    // Lichtkante auf der Lichtseite
    if (o.rim && (c.rimK ?? 0.5) > 0.05) torso += ln(`M${pt(lit * 12.1, 77)}L${pt(lit * 10.4, 71.5)}Q${pt(lit * 9.6, 66.5)} ${pt(lit * 7.9, 62)}`, o.rim, 0.9 + (c.rimK ?? 0) * 0.6, ` opacity="${Math.min(0.8, 0.3 + (c.rimK ?? 0.5) * 0.5).toFixed(2)}"`);
  }
  if (o.scarf && lod > 0) torso += P(`M${pt(-4.4, 86)}Q${pt(0, 83.5)} ${pt(4.4, 86)}L${pt(4.2, 82.5)}Q${pt(0, 80.5)} ${pt(-4.2, 82.5)}z`, o.scarf);
  // ------------------------------------------------ Arme
  const rimS = lod === 2 ? ` stroke="${darken(sleeve, 0.32)}" stroke-width="${F(0.9 * s)}"` : '';
  const armOf = (a, side) => {
    const S = [side * SH, SY];
    const [e, w] = a.e ? [a.e, a.w] : solve(S, a.w, UA * a.k1, FA * a.k2, a.el, side);
    const col = side === lit ? lighten(sleeve, 0.05) : darken(sleeve, 0.1);
    const sx = X(S[0], S[1]), sy = Y(S[1]), ex = X(e[0], e[1]), ey = Y(e[1]), wx = X(w[0], w[1]), wy = Y(w[1]);
    let t = '';
    const ad = capsule(sx, sy, 2.95 * s, ex, ey, 2.4 * s) + capsule(ex, ey, 2.35 * s, wx, wy, 1.85 * s);
    // Umriss nur außen: erst mit Kontur, dann dieselbe Fläche ohne Kontur darüber (keine Nähte am Ellbogen)
    t += rimS && h > 320 ? `<path d="${ad}" fill="${col}"${rimS}/><path d="${ad}" fill="${col}"/>` : P(ad, col);
    // Manschette (Hemd unter Sakko bzw. Kittel)
    const dx = wx - ex, dy = wy - ey, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (lod === 2 && (kind === 'sakko' || kind === 'jacke')) t += P(capsule(wx - ux * 1.2 * s, wy - uy * 1.2 * s, 1.9 * s, wx, wy, 1.85 * s), o.under ?? '#f2f2ee');
    // Hand: Kapsel in Richtung des Unterarms, Daumen; Faust kürzer; Zeigefinger beim Zeigen
    const hl = a.hold === 'fist' ? 2.4 : 3.8 * Math.max(0.5, a.k2);
    const hx = wx + ux * hl * s, hy = wy + uy * hl * s;
    t += P(capsule(wx, wy, 1.65 * s, hx, hy, (a.hold === 'fist' ? 2.0 : 1.75) * s), hand);
    if (lod === 2) {
      if (a.hold === 'point') t += P(capsule(hx, hy, 0.7 * s, hx + ux * 3.4 * s, hy + uy * 3.4 * s, 0.55 * s), hand);
      else if (a.hold !== 'fist' && h > 220) t += C(wx + ux * 1.6 * s - uy * side * 1.7 * s, wy + uy * 1.6 * s + ux * side * 1.7 * s, 0.85 * s, darken(hand, 0.06));
    }
    // Gegenstände in der Hand
    if (a.hold === 'phone') {
      const pw = 4.2 * s, ph = 7.6 * s;
      t += R(hx - pw / 2, hy - ph * 0.85, pw, ph, '#16181d') + (back ? R(hx - pw / 2 + 0.5 * s, hy - ph * 0.85 + 0.6 * s, pw - s, ph - 1.2 * s, '#5a86c0', O(0.9)) : '');
      t += P(capsule(wx, wy, 1.65 * s, hx, hy, 1.75 * s), hand);
    } else if (a.hold === 'handset' && lod === 2) {
      if (!back) t += P(capsule(hx + side * 0.6 * s, hy + 1.5 * s, 1.3 * s, X(side * 1.4, 86.6), Y(86.6), 1.3 * s), '#1d1f26');
      else t += C(hx, hy - 0.5 * s, 1.5 * s, '#1d1f26');
    } else if (a.hold === 'pen' && lod === 2 && !back) t += P(capsule(hx, hy, 0.35 * s, hx - 2 * s, hy + 3 * s, 0.3 * s), '#1d2b5a');
    else if (a.hold === 'pad' && !back) t = P(`M${F(hx - 5.5 * s)} ${F(hy - 6 * s)}h${F(9 * s)}v${F(9.5 * s)}h${F(-9 * s)}z`, '#f6f4ec') + (lod === 2 ? P(`M${F(hx - 5.5 * s)} ${F(hy - 6 * s)}h${F(9 * s)}v${F(1.4 * s)}h${F(-9 * s)}z`, '#3a4a6a') : '') + t;
    else if (a.hold === 'pipette' && !back) t += P(capsule(hx, hy - 1 * s, 0.9 * s, hx + side * 0.6 * s, hy + 9 * s, 0.35 * s), '#e8ecf0') + C(hx, hy - 2 * s, 1.1 * s, '#3a6ab0');
    else if (a.hold === 'flask') t += P(`M${F(hx - 1.1 * s)} ${F(hy - 9 * s)}h${F(2.2 * s)}v${F(3.6 * s)}l${F(3 * s)} ${F(6 * s)}h${F(-8.2 * s)}l${F(3 * s)} ${F(-6 * s)}z`, '#dfeaf2', O(0.75)) + P(`M${F(hx - 3.3 * s)} ${F(hy - 1.6 * s)}h${F(6.6 * s)}l${F(0.8 * s)} ${F(2 * s)}h${F(-8.2 * s)}z`, '#3fd18a', O(0.9));
    return t;
  };
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1, a = arms[i];
    const t = armOf(a, side);
    if (a.layer === 'back') armsB += t;
    else if (a.layer === 'top') armsT += t;
    else armsM += t;
  }
  // Kamera vor dem Gesicht (Fotograf): zwischen den Händen
  const cam = arms.some((a) => a.hold === 'camera');
  // ------------------------------------------------ Hals und Kopf
  const rad = 6.3 * s;
  const cx = X(0, 93.6) + (back ? 0 : 0.35 * (o.dir ?? 1) * s), cy = Y(93.6);
  head += P(capsule(X(0, 84), Y(84), 2.5 * s, X(0, 89.5), Y(89.5), 2.3 * s), o.suit ? darken(top, 0.08) : darken(skin, 0.14));   // im Reinraumanzug deckt die Haube den Hals
  const hk = o.style ? { style: o.style, grey: o.grey } : headStyle(`${F(x)}|${F(y)}|${skin}|${o.hair}`);
  // Kopfansicht immer aus derselben Ausrichtung wie der Rumpf (keine halb gedrehten Köpfe auf Rücken)
  const ho = { skin, hair: o.hair, style: o.cap || o.suit ? 'kurz' : hk.style, grey: hk.grey, back, dir: o.dir ?? 1, lit, face: lod === 2 };
  let hs = head3(cx, cy, rad, ho);
  c.figs?.push({ x, y, h, lod, torso: back ? 'back' : 'front', head: ho.back ? 'back' : ho.turn ? 'halb' : 'front', face: !ho.back });
  if (o.suit) {
    hs += back ? C(cx, cy, rad * 1.14, top) : `<path d="M${F(cx - rad * 1.14)} ${F(cy + rad * 1.1)}V${F(cy - rad * 0.1)}C${F(cx - rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 0.1)}V${F(cy + rad * 1.1)}H${F(cx + rad * 0.72)}V${F(cy - rad * 0.26)}H${F(cx - rad * 0.72)}V${F(cy + rad * 1.1)}z" fill="${top}"/>` + R(cx - rad * 0.7, cy + rad * 0.1, rad * 1.4, rad * 0.75, '#e8f0f4');
  }
  if (o.glasses && !back && lod === 2) hs += `<rect x="${F(cx - rad * 0.86)}" y="${F(cy - rad * 0.12)}" width="${F(rad * 1.72)}" height="${F(rad * 0.44)}" rx="${F(rad * 0.18)}" fill="#cfe8f4" fill-opacity=".45" stroke="#5a6a78" stroke-width="${F(rad * 0.09)}"/>`;
  if (o.headset && lod > 0) hs += `<path d="M${F(cx - rad * 1.05)} ${F(cy + rad * 0.1)}C${F(cx - rad * 1.12)} ${F(cy - rad * 1.45)} ${F(cx + rad * 1.12)} ${F(cy - rad * 1.45)} ${F(cx + rad * 1.05)} ${F(cy + rad * 0.1)}" stroke="#1d1f26" stroke-width="${F(rad * 0.17)}" fill="none"/>` + E(cx - rad * 1.02, cy + rad * 0.12, rad * 0.24, rad * 0.34, '#1d1f26') + E(cx + rad * 1.02, cy + rad * 0.12, rad * 0.24, rad * 0.34, '#1d1f26') + (back ? '' : P(`M${F(cx + rad * 1.0)} ${F(cy + rad * 0.3)}Q${F(cx + rad * 0.9)} ${F(cy + rad * 1.0)} ${F(cx + rad * 0.3)} ${F(cy + rad * 0.95)}`, 'none', ` stroke="#1d1f26" stroke-width="${F(rad * 0.1)}"`));
  if (o.cap) hs += `<path d="M${F(cx - rad * 1.04)} ${F(cy - rad * 0.3)}Q${F(cx)} ${F(cy - rad * 1.6)} ${F(cx + rad * 1.04)} ${F(cy - rad * 0.3)}z" fill="${o.cap}"/>` + R(cx - rad * 1.18, cy - rad * 0.4, rad * 2.36, rad * 0.22, darken(o.cap, 0.25));
  let camS = '';
  if (cam) {
    const kx = cx, ky = cy + 0.5 * s;
    if (back) {
      // von hinten: Kamerakörper breiter als der Kopf (ragt links und rechts heraus), Aufsteckblitz an der Seite m auf
      // einer Schiene, Blitzkopf über Kopfhöhe – fest mit der Kamera verbunden
      const cw = 19 * s, chh = 8.5 * s, fx = kx + m * 7.6 * s;
      camS = R(kx - cw / 2, ky - chh / 2, cw, chh, '#1b1d22', ` rx="${F(1.2 * s)}"`) + R(kx - cw / 2, ky - chh / 2, cw, 1.6 * s, '#2c3038');
      camS += R(fx - 0.7 * s, ky - chh / 2 - 6 * s, 1.4 * s, 6 * s, '#2a2d34') + R(fx - 2.6 * s, ky - chh / 2 - 10.4 * s, 5.2 * s, 4.6 * s, '#22252b') + R(fx - 2.2 * s, ky - chh / 2 - 10 * s, 4.4 * s, 1.5 * s, '#e8eef4');
    } else {
      const cw = 13 * s, chh = 8 * s;
      camS = R(kx - cw / 2, ky - chh / 2, cw, chh, '#17191e') + R(kx - cw * 0.12, ky - chh / 2 - 2.6 * s, cw * 0.32, 2.6 * s, '#22252b');
      camS += C(kx + 1.5 * s, ky + 0.5 * s, 3.2 * s, '#2a2e36') + C(kx + 1.5 * s, ky + 0.5 * s, 2 * s, '#4a6a8a');
    }
  }
  head += hs;
  if (o.onHead) o.onHead(cx, cy, rad, hs);
  // Fotograf von hinten: Kamera vor dem Gesicht (also hinter dem Kopf gezeichnet), Hände seitlich sichtbar
  if (cam && back) head = camS + head;
  else if (cam) armsT = camS + armsT;
  // Brustbild (hinter Bildschirmen): Arme unterhalb der Schultern sind ohnehin verdeckt
  // Gegenlicht: Kopf und Schulterlinie (der Rumpf hat seine Lichtkante oben)
  const rimH = !o.cap ? rimEdge(c, o, lit, cx, cy, rad, `M${pt(lit * 10.6, 83.2)}Q${pt(lit * 12.6, 81.6)} ${pt(lit * 12.2, 76.5)}`, s) : '';
  if (o.bust) return torso + head + armsT + rimH;
  return legs + armsB + torso + armsM + head + armsT + rimH;
}

/**
 * Gegenlicht-Kante einer Figur (Kopf und Schulter auf der Lichtseite): bei tiefer Sonne hinter der Szene kräftig, sonst
 * schwach, bei bedecktem Himmel keine (Stärke c.rimK aus core.js). Kopfmitte (cx, cy), Radius rad.
 */
function rimEdge(c, o, lit, cx, cy, rad, sh, s) {
  const rk = c.rimK ?? 0, col = o.rim ?? c.rimCol;
  if (!col || rk < 0.3 || rad < (c.lite ? 6 : 4)) return '';
  const a = Math.min(0.85, rk * 0.8);
  const d = `M${F(cx + lit * rad * 0.15)} ${F(cy - rad * 1.0)}A${F(rad * 1.02)} ${F(rad * 1.02)} 0 0 ${lit > 0 ? 1 : 0} ${F(cx + lit * rad * 1.0)} ${F(cy + rad * 0.2)}` + sh;
  return `<path d="${d}" stroke="${col}" stroke-width="${F(Math.max(0.6, 1.4 * s))}" fill="none" stroke-linecap="round" opacity="${a.toFixed(2)}"/>`;
}

/** vereinfachter Körper für kleine Figuren: Beine und Arme als Striche, Rumpf als Vieleck, Kopf ohne Gesicht */
function bodyLite(c, x, y, s, o, k) {
  const { back, lit, X, Y, arms, kind, top, skin, pants, hand, lod } = k;
  const pt = (u, v) => `${F(X(u, v))} ${F(Y(v))}`;
  const long = kind === 'kittel' || kind === 'suit', hem = long ? (o.seat ? 47 : 29) : kind === 'sakko' || kind === 'jacke' ? 47 : 51.5;
  const hw = long ? 10.4 : 8.8;
  let t = '';
  if (o.legs !== false && !(o.seat && back)) {
    const pc = kind === 'suit' ? top : pants;
    let d;
    if (o.seat) d = `M${pt(-4.6, 51)}L${pt(-5.6, 46)}L${pt(-6, 27)}M${pt(4.6, 51)}L${pt(5.6, 46)}L${pt(6, 27)}`;
    else if (o.kneel) d = `M${pt(-4.4, 50)}L${pt(-5, 25)}L${pt(-5.5, 21)}M${pt(4.4, 50)}L${pt(5.5, 44)}L${pt(5.8, 22)}`;
    else d = `M${pt(-4.4, 50)}L${pt(-4.6, 28)}L${pt(-4.5, 4)}M${pt(4.4, 50)}L${pt(4.6, 28)}L${pt(4.5, 4)}`;
    t += `<path d="${d}" stroke="${pc}" stroke-width="${F(7.6 * s)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  }
  const seg = (a, side) => {
    const S = [side * SH, SY];
    const [e, w] = a.e ? [a.e, a.w] : solve(S, a.w, UA * a.k1, FA * a.k2, a.el, side);
    return { d: `M${pt(S[0], S[1])}L${pt(e[0], e[1])}L${pt(w[0], w[1])}`, w, e, a };
  };
  const A = [seg(arms[0], -1), seg(arms[1], 1)];
  const armP = (list) => list.length ? `<path d="${list.map((q) => q.d).join('')}" stroke="${darken(top, 0.08)}" stroke-width="${F(4.8 * s)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` + (lod > 0 ? list.map((q) => C(X(q.w[0], q.w[1]), Y(q.w[1]), 1.9 * s, hand)).join('') : '') : '';
  const under = o.bust ? [] : A.filter((q) => q.a.layer === 'back'), over = A.filter((q) => q.a.layer !== 'back' && (!o.bust || q.a.layer === 'top'));
  t += armP(under);
  t += P(`M${pt(-3.4, 85)}L${pt(-10.5, 83)}L${pt(-12, 77)}L${pt(-8, 62)}L${pt(-hw, hem)}L${pt(hw, hem)}L${pt(8, 62)}L${pt(12, 77)}L${pt(10.5, 83)}L${pt(3.4, 85)}z`, top);
  if (o.vest) t += P(`M${pt(-8.2, 78)}L${pt(-8, 53)}L${pt(8, 53)}L${pt(8.2, 78)}z`, o.vest);
  const hold = A.find((q) => q.a.hold === 'phone');
  t += armP(over.filter((q) => q.a.layer !== 'top'));
  const rad = 6.3 * s, cx = X(0, 93.6), cy = Y(93.6);
  let hs;
  if (lod === 0) hs = C(cx, cy, rad, skin) + P(`M${F(cx - rad)} ${F(cy)}a${F(rad)} ${F(rad)} 0 0 1 ${F(rad * 2)} 0z`, o.suit ? top : o.hair);
  else {
    const hk = o.style ? { style: o.style, grey: o.grey } : headStyle(`${F(x)}|${F(y)}|${skin}|${o.hair}`);
    const ho = { skin, hair: o.hair, style: o.suit ? 'kurz' : hk.style, grey: hk.grey, back, lit, face: false, ears: rad >= 7 };
    hs = head3(cx, cy, rad, ho);
    c.figs?.push({ x, y, h: s * 100, lod, torso: back ? 'back' : 'front', head: ho.back ? 'back' : ho.turn ? 'halb' : 'front', face: !ho.back });
    if (o.suit) hs += back ? C(cx, cy, rad * 1.14, top) : P(`M${F(cx - rad * 1.14)} ${F(cy + rad * 1.0)}V${F(cy - rad * 0.1)}C${F(cx - rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 0.1)}V${F(cy + rad * 1.0)}H${F(cx + rad * 0.7)}V${F(cy - rad * 0.2)}H${F(cx - rad * 0.7)}V${F(cy + rad * 1.0)}z`, top);
    if (o.headset) hs += `<path d="M${F(cx - rad)} ${F(cy)}C${F(cx - rad)} ${F(cy - rad * 1.4)} ${F(cx + rad)} ${F(cy - rad * 1.4)} ${F(cx + rad)} ${F(cy)}" stroke="#1d1f26" stroke-width="${F(rad * 0.2)}" fill="none"/>`;
  }
  // Kamera vor dem Gesicht: von hinten hinter dem Kopf (ragt seitlich heraus), von vorn davor
  const cam = A.some((q) => q.a.hold === 'camera') ? R(cx - (back ? 9.5 : 6.5) * s, cy - 3.5 * s, (back ? 19 : 13) * s, 8 * s, '#17191e') + (back ? R(cx + k.m * 7.6 * s - 2.4 * s, cy - 13.5 * s, 4.8 * s, 10 * s, '#22252b') + R(cx + k.m * 7.6 * s - 2 * s, cy - 13.1 * s, 4 * s, 1.5 * s, '#e8eef4') : '') : '';
  if (back) t += cam;
  t += hs;
  if (o.onHead) o.onHead(cx, cy, rad, hs);
  t += armP(over.filter((q) => q.a.layer === 'top'));
  if (hold) t += R(X(hold.w[0], hold.w[1]) - 2 * s, Y(hold.w[1]) - 8 * s, 4 * s, 7 * s, back ? '#3a5a8a' : '#16181d');
  if (!back) t += cam;
  if (lod > 0 && !o.cap) t += rimEdge(c, o, lit, cx, cy, rad, `M${pt(lit * 10.5, 83)}L${pt(lit * 12, 77)}L${pt(lit * 8, 62)}`, s);
  return t;
}

// ------------------------------------------------------------------------------------------- Stühle
/**
 * Bürostuhl an der Sitzfläche (x, y) px, Maßstab s = h/100 der sitzenden Person. back: von hinten gesehen (Lehne vor
 * dem Rücken; danach zeichnen), sonst von vorn (Lehne hinter dem Körper; vorher zeichnen: part 'back', danach 'front').
 */
export function officeChair(x, y, s, col, o = {}) {
  setRound(s * 100);
  const hi = lighten(col, 0.16), lite = o.lite;
  let t = '';
  const w = 8.2;
  if (o.view === 'back') {
    t += `<path d="M${F(x - w * s)} ${F(y - 27 * s)}Q${F(x)} ${F(y - 29.5 * s)} ${F(x + w * s)} ${F(y - 27 * s)}L${F(x + (w - 0.8) * s)} ${F(y - 8 * s)}Q${F(x)} ${F(y - 6 * s)} ${F(x - (w - 0.8) * s)} ${F(y - 8 * s)}z" fill="${col}"/>`;
    if (!lite) t += `<path d="M${F(x - (w - 1) * s)} ${F(y - 26.3 * s)}Q${F(x)} ${F(y - 28.6 * s)} ${F(x + (w - 1) * s)} ${F(y - 26.3 * s)}" stroke="${hi}" stroke-width="${F(0.9 * s)}" fill="none" opacity=".7"/>`;
    if (o.jacket) t += `<path d="M${F(x - (w + 0.8) * s)} ${F(y - 28 * s)}Q${F(x)} ${F(y - 31 * s)} ${F(x + (w + 0.8) * s)} ${F(y - 28 * s)}L${F(x + (w + 1.4) * s)} ${F(y - 9 * s)}H${F(x - (w + 1.4) * s)}z" fill="${o.jacket}"/>` + (lite ? '' : `<path d="M${F(x - 3 * s)} ${F(y - 29.5 * s)}L${F(x)} ${F(y - 21 * s)}L${F(x + 3 * s)} ${F(y - 29.5 * s)}" stroke="${darken(o.jacket, 0.35)}" stroke-width="${F(0.8 * s)}" fill="none"/>`);
    // Träger der Lehne, Sitz, Armlehnen-Stummel
    t += R(x - 1.4 * s, y - 7 * s, 2.8 * s, 7 * s, darken(col, 0.2)) + `<path d="M${F(x - 11.5 * s)} ${F(y - 0.8 * s)}h${F(23 * s)}l${F(-1 * s)} ${F(3.6 * s)}h${F(-21 * s)}z" fill="${col}"/>`;
  } else {
    // von vorn: ganzer Stuhl vor dem Körper zeichnen (Beine und Rumpf liegen darüber)
    t += `<path d="M${F(x - (w + 0.6) * s)} ${F(y - 33 * s)}Q${F(x)} ${F(y - 36 * s)} ${F(x + (w + 0.6) * s)} ${F(y - 33 * s)}L${F(x + w * s)} ${F(y - 6 * s)}H${F(x - w * s)}z" fill="${darken(col, 0.1)}"/>`;
    if (o.part === 'back') return `<path d="M${F(x - (w + 0.6) * s)} ${F(y - 33 * s)}Q${F(x)} ${F(y - 36 * s)} ${F(x + (w + 0.6) * s)} ${F(y - 33 * s)}L${F(x + w * s)} ${F(y - 6 * s)}H${F(x - w * s)}z" fill="${darken(col, 0.1)}"/>`;
    t += `<path d="M${F(x - 11.5 * s)} ${F(y - 1 * s)}h${F(23 * s)}l${F(-1 * s)} ${F(3.4 * s)}h${F(-21 * s)}z" fill="${col}"/>`;
  }
  t += R(x - 1.1 * s, y + 2.6 * s, 2.2 * s, 17.5 * s, '#5a5e66');
  if (!lite) {
    const fy = y + 23.5 * s;
    t += `<path d="M${F(x)} ${F(y + 20 * s)}L${F(x - 12 * s)} ${F(fy)}M${F(x)} ${F(y + 20 * s)}L${F(x + 12 * s)} ${F(fy)}M${F(x)} ${F(y + 20 * s)}L${F(x - 5 * s)} ${F(fy + 1.6 * s)}M${F(x)} ${F(y + 20 * s)}L${F(x + 5 * s)} ${F(fy + 1.6 * s)}" stroke="${col}" stroke-width="${F(1.8 * s)}" stroke-linecap="round"/>`;
    for (const [dx, dy] of [[-12, 0], [12, 0], [-5, 1.6], [5, 1.6]]) t += C(x + dx * s, fy + (dy + 1.2) * s, 1.3 * s, '#15171c');
  }
  return t;
}

/** Konferenz- bzw. Saalstuhl von hinten: Lehne vor dem Rücken, Sitzkante, vier Beine (danach zeichnen) */
export function hallChair(x, y, s, col, o = {}) {
  setRound(s * 100);
  const w = 8.6, top = o.high ? 33 : 26;
  let t = `<path d="M${F(x - w * s)} ${F(y - top * s)}Q${F(x)} ${F(y - (top + 2) * s)} ${F(x + w * s)} ${F(y - top * s)}L${F(x + (w - 0.4) * s)} ${F(y - 7 * s)}H${F(x - (w - 0.4) * s)}z" fill="${col}"/>`;
  if (!o.lite) t += `<path d="M${F(x - (w - 1) * s)} ${F(y - (top - 0.8) * s)}Q${F(x)} ${F(y - (top + 1.2) * s)} ${F(x + (w - 1) * s)} ${F(y - (top - 0.8) * s)}" stroke="${lighten(col, 0.18)}" stroke-width="${F(0.8 * s)}" fill="none" opacity=".7"/>`;
  t += `<path d="M${F(x - 10 * s)} ${F(y - 1 * s)}h${F(20 * s)}l${F(-0.6 * s)} ${F(3 * s)}h${F(-18.8 * s)}z" fill="${darken(col, 0.15)}"/>`;
  if (!o.noLegs) t += `<path d="M${F(x - 8.6 * s)} ${F(y + 2 * s)}V${F(y + 26 * s)}M${F(x + 8.6 * s)} ${F(y + 2 * s)}V${F(y + 26 * s)}" stroke="#3a3e46" stroke-width="${F(1.2 * s)}"/>`;
  return t;
}

/** Kleidung, Haut und Haare einer Person deterministisch aus r (Büro, Presse, Labor, Bank) */
export function dress(r, set, pal = {}) {
  const SKIN = ['#f6dcc6', '#f0c8a8', '#e7b896', '#e0b090', '#d29e78', '#c99470', '#b27c58', '#a8745a', '#8e5c40', '#7a5040', '#62402e', '#4e3224'];
  const HAIR = ['#2a2018', '#3a2a20', '#1a1614', '#5a4030', '#8a6a48', '#a5532c', '#c8b090', '#d9bd86', '#6a6a6a', '#9a968f', '#d8d4cc', '#3a2a20'];
  const skin = r.pick(SKIN), hair = r.pick(HAIR);
  const SHIRT = ['#f3f4f6', '#eef1f5', '#d4e3f3', '#c3d6ec', '#dcdfe4', '#efe4e6', '#e4ebf1', '#f5f0e6', '#9fb3c8'];
  const SUIT = ['#2b3550', '#33373f', '#4a505c', '#3a3330', '#1f2633', '#5a4a3a'];
  const CAS = ['#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#5d7f9a', '#c9ccd2', '#2d5d8c', '#7a3b5e', '#3b4a6b', '#8a8f96', '#a3403a'];   // keine hautähnlichen Töne (Oberkörper wirkte sonst nackt)
  const PANTS = ['#2a2e38', '#33373f', '#2b3550', '#3a3330', '#4a4f58', '#1f2633'];
  const TIES = ['#7a1f2a', '#1d2b5a', '#2f4a3a', '#5a4a1a', '#3a3a4a'];
  let o;
  if (set === 'buero') {
    const k = r.weighted([['hemd', 5], ['bluse', 3], ['sakko', 2], ['pulli', 1.2]]);
    o = { kind: k, top: k === 'sakko' ? r.pick(SUIT) : k === 'pulli' ? r.pick(['#3b4a6b', '#4a505c', '#6b4f7a', '#2f4a3a', '#8a8f96']) : r.pick(SHIRT), under: r.pick(SHIRT.slice(0, 5)), tie: k === 'hemd' && r.chance(0.25) ? r.pick(TIES) : k === 'sakko' && r.chance(0.5) ? r.pick(TIES) : null, pants: r.pick(PANTS) };
  } else if (set === 'anzug') {
    o = { kind: 'sakko', top: r.pick(SUIT), under: r.pick(SHIRT.slice(0, 5)), tie: r.chance(0.6) ? r.pick(TIES) : null, pants: null };
    o.pants = darken(o.top, 0.05);
  } else if (set === 'labor') o = { kind: 'kittel', top: '#f2f4f6', under: r.pick([...SHIRT.slice(2, 6), '#3b4a6b', '#8c3b3b']), pants: r.pick(PANTS), glasses: true, glove: '#5b8fd9' };
  else if (set === 'rein') o = { kind: 'suit', top: '#f4f6f8', pants: '#f4f6f8', suit: true, glove: '#e8eef4', shoes: '#d8dee4' };
  else {
    const k = r.weighted([['jacke', 3], ['pulli', 3], ['hemd', 2], ['bluse', 2]]);
    o = { kind: k, top: k === 'hemd' || k === 'bluse' ? r.pick(SHIRT.concat(CAS.slice(0, 3))) : r.pick(CAS), under: r.pick(SHIRT), pants: r.pick(PANTS.concat(['#3a4a6a', '#5a5048'])), tie: null };
  }
  return { skin, hair, shoes: '#1e1a18', ...o, ...pal };
}

/** Haltung für Nachbarn verschieden wählen: Liste [Name, Gewicht], die letzten gewählten werden gemieden */
export function pickPose(r, list, recent) {
  const w = list.map(([k, g]) => [k, recent.includes(k) ? g * 0.15 : g]);
  const k = r.weighted(w);
  recent.push(k);
  if (recent.length > 2) recent.shift();
  return k;
}

