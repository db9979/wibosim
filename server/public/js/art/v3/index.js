// Renderer der Stufe 3 („Illustration“): nimmt denselben Plan wie der alte Renderer (planScene: Motiv, Hintergrund,
// Tageszeit, Wetter, Stimmung, Palette, Ausschnitt, Bildzeichen) und zeichnet ihn in einer 3D-Kulisse mit einem
// Horizont, einer Lichtquelle und Bodenkontakt aller Dinge. Für Kulissen, die noch nicht umgebaut sind, und für
// Motive, die ihre Umgebung selbst zeichnen (Innenräume, Wasser oder Fahrbahn bis zum Bildrand), liefert renderV3
// null: dann zeichnet der alte Renderer (Weiche in ill.js). Detailstufe 'list' (Listenbild: ganzzahlige Koordinaten,
// keine Rauschfilter) und 'big' (Lesemodus) zeigen denselben Bildinhalt.
import { rng } from '../rng.js';
import { MOTIFS } from '../motifs/index.js';
import { legacyMotif, sceneLabel } from '../scene.js';
import { scene as kitScene, svg as kitSvg } from './kit.js';
import { W, H, setup, enrich, skyLayer, cloudLayer, boltLayer, fogLayer, rainLayer, snowLayer, postLayer, shadowLayer, human, contact, castBox, clamp, n, R, G } from './core.js';
import * as stadt from './stadt.js';
import * as wasser from './wasser.js';
import * as land from './land.js';
import * as innen from './innen.js';
import { V3M } from './motive.js';
import { firmEntry } from './firma.js';   // Firmensitz (Meine Firma, Firmenporträt): Plan mit p.firm
import { protest } from './figur.js';
import { tickerItems } from './szenen.js';
import { wetSheen } from './material.js';
import { filmSetup, filmFinish, filmSplit, crossers, cyclists, occluder, usedDefs, spot } from './film.js';

const FAMILIES = [stadt, wasser, land];
const FAM = { stadt, wasser, land, innen };
/** Hintergrund → Kulisse */
export const V3_BG = Object.fromEntries(FAMILIES.flatMap((f) => f.BGS.map((b) => [b, f])));
export const V3_BGS = Object.keys(V3_BG);
/** Motive, die in Stufe 3 (noch) nicht in eine fremde Kulisse passen (seit Phase 2 leer: Himmels- und Wetterbilder
 * sind Wetterszenen in passenden Kulissen, siehe motive.js); bleibt als Schalter für künftige Sonderfälle */
export const V3_SKIP = new Set([]);
export { V3M };

/**
 * Wirkliche Größe des Hauptmotivs (m für das Maß s des alten Motivs): Gebäude stehen weiter hinten, Maschinen und
 * Gegenstände näher. Daraus folgt die Tiefe, in der das Motiv steht (realistische Größenverhältnisse zu Menschen).
 */
const HM = {
  'boerse:muenzen': 3.2, 'boerse:stier': 4.5, 'boerse:baer': 4.5, 'boerse:laufschrift': 9, 'technik:roboter': 5, 'technik:kryptomuenze': 3.5,
  'bau:bagger': 7, 'energie:oelpumpe': 9, 'verkehr:ladesaeule': 3.5, 'verkehr:bushaltestelle': 5, 'gesundheit:rettungswagen': 5, 'agrar:maehdrescher': 7,
  'konsum:einkaufswagen': 8, 'konsum:schaufenster': 8, 'konsum:tueten': 3, 'konsum:pakete': 3.2, 'konsum:markt': 6, 'konsum:cafe': 7, 'sport:pokal': 4, 'sport:podest': 6,
  'generic:globus': 5, 'generic:brunnen': 5, 'generic:zeitungsstapel': 3, 'krise:waage': 4.5, 'krise:schranke': 5, 'krise:zaun': 5, 'krise:warnlicht': 6,
  'proteste:demo': 6, 'proteste:zug': 6, 'proteste:megafon': 6, 'proteste:streik': 6, 'proteste:sitzblockade': 5, 'proteste:mahnwache': 5,
  'proteste:fahnenmeer': 6, 'proteste:parlamentsdemo': 9, 'politik:wahlurne': 5, 'politik:fahnen': 9, 'wetter:wetterstation': 6, 'sport:ziel': 7,
  'sport:wimpel': 7, 'firmen:rueckruf': 9, 'firmen:insolvenz': 14, 'energie:dachsolar': 9, 'gesundheit:dna': 5, 'politik:jobboerse': 12,
};
const FS = { wide: 0.86, close: 1.22, low: 1.08, high: 0.8 };
/** Lage des Motivfußes zwischen Horizont (0) und unterem Bildrand (1) je Ausschnitt */
const TF = { wide: 0.6, close: 0.7, low: 0.42, high: 0.78 };

/** 3D-Motiv zu einem Plan: Firmensitz (p.firm, firma.js) oder Eintrag des Verzeichnisses */
const vmOf = (p) => (p.firm ? firmEntry(p) : V3M[`${p.cat}:${p.motif}`]);

/** Kann die Stufe 3 diesen Plan zeichnen? (Seitenverhältnis 16 : 9, umgebaute Kulisse, Motiv ohne eigene Umgebung) */
export function v3Supports(p) {
  if (!p || !p.w || !p.h || Math.abs(p.w / p.h - 16 / 9) > 0.02) return false;
  const m = MOTIFS[p.cat]?.find((x) => x.k === p.motif);
  if (!m) return false;
  const vm = vmOf(p);
  // Motive mit eigener Umgebung (Wasser, Fahrbahn, Gleise bis zum Bildrand) nur, wenn Stufe 3 sie als 3D-Motiv mit
  // eigener Kulisse kennt (Containerkran, Flughafen, Autobahn, Umspannwerk, Staudamm, Hochwasser)
  if (m.ground === false && !vm?.own) return false;
  // Innenraum-Motive bekommen die Kulisse „Innenraum“ (der Hintergrund des Plans ist dann die Aussicht im Fenster)
  if (!m.room && !V3_BG[p.bg] && !vm?.fam) return false;
  return !V3_SKIP.has(`${p.cat}:${p.motif}`);
}

/** Lage des Hauptmotivs: Tiefe aus seiner wirklichen Größe, Fuß im Bild, seitlich nach Drittelregel */
function placeMotif(c, p, m, r, fd) {
  const k = W / p.w;
  const s0 = p.h * 0.5 * (FS[p.framing] ?? 0.9) * r.range(0.9, 1.1) * k;
  const hm = HM[`${p.cat}:${p.motif}`] ?? (m.room ? 4.2 : 13);
  const Y = fd.standY;
  const Z = clamp((hm * c.f) / s0, 7, fd.zMax ?? 200);
  const size = (hm * c.f) / Z;
  // Augenhöhe so, dass der Fuß des Motivs im Bild an der gewünschten Stelle steht (wie ein Fotograf, der auf eine
  // Treppe oder einen Balkon steigt); bei Untersicht tief, bei Aufsicht hoch
  const target = c.hz + (H - c.hz) * ((TF[p.framing] ?? 0.62) + r.range(-0.05, 0.05));
  c.camY = clamp(Y + ((target - c.hz) * Z) / c.f, Y + 1.3, Y + 40);
  const x = W * (m.center ? r.range(0.42, 0.58) : r.pick([0.34, 0.5, 0.66]) + r.range(-0.04, 0.04));
  const X = ((x - c.cx) * Z) / c.f;
  const footY = c.p(X, Y, Z)[1];
  return { X, Y, Z, x, footY, size, hm, hw: (1.15 * size * Z) / c.f, k };
}

/** Bildbreite (Anteil), die ein 3D-Motiv je Ausschnitt einnimmt */
const WF = { wide: 0.52, close: 0.74, low: 0.62, high: 0.5 };
/**
 * Lage eines 3D-Motivs (motive.js): Tiefe aus seiner Breite (es soll einen festen Teil des Bildes füllen), bei
 * Bedarf weiter weg, damit es ganz ins Bild passt (fit); Augenhöhe so, dass der Fuß an der gewünschten Stelle steht.
 */
function place3(c, p, vm, dims, r, fd) {
  const fr = p.framing ?? 'wide';
  const frac = (WF[fr] ?? 0.55) * (vm.frac ?? 1) * r.range(0.92, 1.08);
  const Y = fd.standY;
  let Z = (c.f * dims.w) / (frac * W);
  const target = c.hz + (H - c.hz) * ((vm.tf?.[fr] ?? TF[fr] ?? 0.62) + r.range(-0.04, 0.04));
  // ganz ins Bild: Oberkante mindestens 6 % unter dem oberen Rand
  if (vm.fit !== false) Z = Math.max(Z, (c.f * dims.h * (vm.fitK ?? 1)) / Math.max(40, target - H * 0.06));
  Z = clamp(Z, vm.zMin ?? 5, vm.zMax ?? fd.zMax ?? 200);
  c.camY = clamp(Y + ((target - c.hz) * Z) / c.f, Y + 1.2, Y + 60);
  // Mindest-Augenhöhe je Ausschnitt (Innenräume: stehende Fotografin, bei Aufsicht von der Galerie)
  if (vm.eye?.[fr]) c.camY = Math.max(c.camY, Y + vm.eye[fr]);
  // feste Kamerahöhe je Ausschnitt (Augenhöhe auf der Straße): Menschen im Vordergrund werden groß und bleiben ganz im Bild
  if (vm.cam?.[fr] != null) c.camY = Y + vm.cam[fr];
  const x = W * (vm.center || dims.w * c.f / Z > W * 0.62 ? r.range(0.46, 0.54) : r.pick([0.36, 0.5, 0.64]) + r.range(-0.03, 0.03));
  const X = ((x - c.cx) * Z) / c.f;
  const footY = c.p(X, Y, Z)[1];
  return { X, Y, Z, x, footY, size: (dims.h * c.f) / Z, hm: dims.h, hw: dims.w / 2, d: dims.d ?? 10, k: W / p.w, v3m: true, dims };
}

/** Hauptmotiv im alten 2D-Stil auf der Bodenlinie: Kontakt- und Schlagschatten, Luftperspektive, Spiegelung auf Nässe */
function motifItem(c, p, pl, lm, wetMirror) {
  return () => {
    c.foot('Hauptmotiv', pl.X, pl.Y, pl.Z);
    c.shadowOn(contact(c, pl.X, pl.Y, pl.Z, pl.hw * 1.7, 2.5, 0.5) + castBox(c, pl.X - pl.hw * 0.75, pl.X + pl.hw * 0.75, pl.Z - 0.6, pl.Z + 0.6, pl.hm * 0.75, pl.Y));
    const t = 1 - Math.exp(-pl.Z / c.hazeZ);
    const air = t > 0.04 ? ` filter="${c.filter(`air${n(t * 100)}`, `<feFlood flood-color="${c.haze}" flood-opacity="${Math.round(t * 85) / 100}"/><feComposite in2="SourceGraphic" operator="in"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge>`, 'x="-5%" y="-5%" width="110%" height="110%"')}"` : '';
    const id = `${c.idp}mo`;
    let body = lm.svg, over = '';
    let s;
    if (wetMirror) {
      // Spiegelung auf nassem Boden: senkrecht unter dem Motiv, an der Fußlinie gespiegelt; Schrift und Logos nicht
      body = body.replace(/<text[^>]*>[^<]*<\/text>|<svg [^>]*>[\s\S]*?<\/svg>/g, (t) => { over += t; return ''; });
      s = `<g transform="scale(${pl.k})"${air}><g id="${id}">${body}</g>${over}</g>`;
      s += `<g clip-path="${c.clip(`M0 ${n(pl.footY)}H${W}V${H}H0z`)}" opacity="0.2"><g transform="matrix(1 0 0 -1 0 ${n(2 * pl.footY)}) scale(${pl.k})"><use href="#${id}"/></g></g>`;
    } else s = `<g transform="scale(${pl.k})"${air}>${body}</g>`;
    if (lm.slogan) s += `<g transform="scale(${pl.k})">${lm.slogan}</g>`;
    return s;
  };
}

/**
 * Plan → SVG der Stufe 3 oder null (alter Renderer). o: { detail: 'list'|'big', idp (Präfix der Kennungen), label,
 * fx (Objekt für die Merkdaten der Wetter-Animation), wx (false: Niederschlag nicht ins Bild, siehe unten) }
 */
export function renderV3(p, o = {}) {
  if (!v3Supports(p)) return null;
  const m = MOTIFS[p.cat].find((x) => x.k === p.motif);
  const vm0 = vmOf(p);
  // 3D-Motive mit eigener Umgebung wählen ihre Kulisse selbst (z. B. Flughafen immer auf dem Land)
  const fam = m.room ? innen : vm0?.fam ? FAM[vm0.fam] : V3_BG[p.bg];
  const lite = o.detail !== 'big';
  const idp = o.idp ?? `v${(rng(`${p.key}|id`)() * 1e8 | 0).toString(36)}`;
  const r = rng(`${p.key}|v3`);
  const S = setup(p, r.fork('licht'));
  const T = S.T;
  const c = kitScene({ W, H, L: 3, seed: `${p.key}|v3k`, hz: S.hz, f: S.cam.f, camY: S.cam.camY, camX: 0, sun: S.sun, sunCol: T.sunCol, skyCol: T.skyCol, amb: T.amb, lk: T.lk, cool: T.diffuse ? 0.05 : 0.12, haze: T.haze, hazeZ: T.hazeZ, prec: lite ? 1 : 10, idp });
  enrich(c, S, p, lite);
  // o.wx === false: Regen und Schnee nicht ins stehende Bild zeichnen (Nässe, Pfützen und Himmel bleiben). Die Striche
  // kommen dann als eigene Ebene darüber, die bewegt oder still ist (ill.js, parts/weatherfx.js): sonst stünde
  // gezeichneter Regen still unter dem fallenden der Animationsebene
  c.wxOff = o.wx === false;
  // Bewegtbild (film.js): Akteure getrennt vom Grundbild; nur im Großbild und nur auf Wunsch (o.film)
  if (o.film && !lite) { filmSetup(c, p); c.planInfo = { cat: p.cat, bg: p.bg, room: !!m.room, street: p.motif === 'strasse' }; }
  const fd = fam.prep(c, p, r.fork('prep'));
  const vm = vm0;
  const mr = r.fork('motiv');
  const dims = vm ? (typeof vm.dims === 'function' ? vm.dims(p, mr.fork('mass')) : vm.dims) : null;
  const pl = vm ? place3(c, p, vm, dims, mr, fd) : placeMotif(c, p, m, mr, fd);
  if (vm?.pre) vm.pre(c, p, pl, mr.fork('vor'));
  if (o.figs) c.figs = [];   // Prüfdaten der Figuren (Ausrichtung von Kopf und Rumpf), nur für Tests
  if (o.mark) { c.markFig = []; c.occ = []; }   // Prüfmodus: Figuren markiert, Verdecker (Skulpturen) gemeldet
  const sc = fam.build(c, p, r.fork('kulisse'), pl);
  const k = pl.k, sr = r.fork('zeichen');
  let lm, items = sc.items, mres = null;
  // draußen keine schwebenden Kurssymbole im alten Motiv (die Infostele zeigt die Richtung), innen bleibt alles
  const pL = sc.room || !p.cue?.arrow ? p : { ...p, cue: { ...p.cue, arrow: null } };
  if (vm) {
    // 3D-Hauptmotiv (motive.js): eigene Zeichenaufträge in der Tiefe, Logo auf der Fassade, Transparent bei Protesten
    mres = vm.build(c, p, pl, mr.fork('bau'), sc) ?? {};
    for (const it of mres.items ?? []) items.push(it);
    let sign = null;
    if (p.cue?.ticker && p.cue?.logo && !mres.logo) sign = groundSign(c, p, pl, fd, k);
    if (p.cue?.slogan && !mres.slogan) {
      // Losung ohne eigenes Protestmotiv: kleine Gruppe mit Transparent seitlich vor dem Motiv
      const sd = pl.x < W / 2 ? 1 : -1, Zg = Math.max(fd.zNearOk ?? 6, pl.Z * 0.62), Xg = pl.X + sd * (pl.hw * 0.7 + 3) * (Zg / pl.Z);
      for (const it of protest(c, Xg, Zg, 6, 2.4, sr.fork('gruppe'), { banner: '#c0392b', slogan: p.cue.slogan, signs: 0.3 })) items.push(it);
    }
    lm = legacyMotif(pL, { hz: c.hz / k, lx: c.side, wind: c.wind, sunX: c.sunScreen[0] / k, sunY: c.sunScreen[1] / k, x: pl.x / k, y: pl.footY / k, s: pl.size / k, idp: `${idp}m`, sign, slogan: null, motif: false });
  } else {
    // Hauptmotiv im alten Stil (eigener Zufallszweig), Bildzeichen: Firmenschild neben dem Motiv auf dem Boden
    const sign = p.cue?.ticker && p.cue?.logo ? groundSign(c, p, pl, fd, k) : null;
    lm = legacyMotif(pL, { hz: c.hz / k, lx: c.side, wind: c.wind, sunX: c.sunScreen[0] / k, sunY: c.sunScreen[1] / k, x: pl.x / k, y: pl.footY / k, s: pl.size / k, idp: `${idp}m`, sign,
      slogan: p.cue?.slogan ? { x1: (pl.x - pl.size * 0.9) / k, x2: (pl.x + pl.size * 0.9) / k, y: (pl.footY - pl.size * 0.38) / k } : null });
    items.push({ z: pl.Z, f: motifItem(c, p, pl, lm, T.wet && !sc.noMirror) });
  }
  c.defs.push(lm.defs);
  for (const h of lm.hooks ?? []) c.hooks.push(scaleHook(h, k));
  if (lm.sign) items.push({ z: pl.signZ ?? pl.Z * 0.72, f: () => `<g transform="scale(${k})">${lm.sign}</g>` });
  // Menschen: auf begehbarem Boden, vor dem Motiv nur seitlich
  const hr = r.fork('menschen');
  const want = (mres?.people ?? m.people ?? hr.int(1, 3)) + (sc.people ?? 2);
  for (let i = 0, tries = 0; i < want && tries < 60; tries++) {
    const Z = hr.range(Math.max(4.5, (c.f * c.camY) / (H - 8 - c.hz)), Math.min(pl.Z * 1.6, sc.zFront ?? 60));
    const X = ((hr.range(0.05, 0.95) * W - c.cx) * Z) / c.f;
    if (sc.walk && !sc.walk(X, Z)) continue;
    if (Z < pl.Z + 2 && Math.abs(X - pl.X) < pl.hw * 1.05) continue;
    if (mres?.keep && !mres.keep(X, Z)) continue;
    // nicht im Grundriss eines 3D-Motivs (Gebäude haben Tiefe)
    if (pl.v3m && Z > pl.Z - 1.5 && Z < pl.Z + pl.d + 1 && Math.abs(X - pl.X) < pl.hw + 0.8) continue;
    // nicht hinter dem Hauptmotiv, wo es die Figur ganz oder teilweise verdeckt (abgeschnittene Körper)
    if (Z > pl.Z && hiddenBy(c, pl, X, Z)) continue;
    items.push({ z: Z, f: ((X, Z, rr) => () => human(c, X, Z, rr))(X, Z, hr.fork(`m${i}`)) });
    // Bewegtbild: Hindernis für Gehende auf festen Bahnen (geht die Person selbst, braucht sie ihren Weg)
    spot(c, X, Z, 2.8, 0.45);
    i++;
  }
  // Bewegtbild: begehbarer Boden für gehende Menschen; draußen gehen im Vordergrund Passanten quer durchs Bild
  if (c.film) {
    // mres.walk: wo im Film gegangen werden darf (Gehwege), sonst wo die Kulisse Menschen aufstellen darf (keep);
    // Motive mit eigenem Boden ohne Angabe: frei ist der Streifen vor allem, was das Motiv aufstellt (die
    // Vordergrundgruppe am Bildrand darf passiert werden)
    if (mres && !mres.walk && mres.keep && !mres.keep(pl.X, 1e3) && !sc.room) {
      const zs = (mres.items ?? []).filter((it) => !it.fore && !it.veil && it.z > 0.5).map((it) => it.z);
      const zFree = zs.length ? Math.min(...zs) - 1 : pl.Z - 2;
      mres.walk = (X, Z) => Z < zFree;
    }
    const walkOk = (X, Z) => (!sc.walk || sc.walk(X, Z)) && (mres?.walk ? mres.walk(X, Z) : (!mres?.keep || mres.keep(X, Z)))
      && !(pl.v3m && Z > pl.Z - 1.5 && Z < pl.Z + (pl.d ?? 0) + 1 && Math.abs(X - pl.X) < pl.hw + 0.8)
      && !(!pl.v3m && Math.abs(Z - pl.Z) < 2.5 && Math.abs(X - pl.X) < (pl.hw ?? 2) + 0.8);
    c.filmWalk = walkOk;
    if (!sc.room) {
      // Hauptmotiv als Verdecker für Teilquerungen (Gebäude: undurchsichtig bis knapp unter die Traufe)
      if (pl.v3m && pl.dims) {
        const Yb = pl.Y ?? 0, a = c.p(pl.hide?.[0] ?? pl.X - pl.hw, Yb, pl.Z), b = c.p(pl.hide?.[1] ?? pl.X + pl.hw, Yb + pl.dims.h * 0.85, pl.Z);
        occluder(c, pl.Z, Math.min(a[0], b[0]) + 2, Math.max(a[0], b[0]) - 2, b[1], a[1]);
      }
      const zMin = Math.max(4.5, (c.f * c.camY) / (H - 8 - c.hz)) + 0.4, zMax = Math.min(sc.zFront ?? 60, 30), zFar = Math.min(sc.zFront ?? 60, 70);
      // mres.crossOk: nur dort quer durchs Bild (z. B. an der Seitenlinie, nicht über das Spielfeld)
      const crossOk = mres?.crossOk ? (X, Z) => walkOk(X, Z) && mres.crossOk(X, Z) : walkOk;
      for (const it of crossers(c, p, crossOk, zMin, zMax, zFar)) items.push(it);
      if (T.wx !== 'snow') for (const it of cyclists(c, p)) items.push(it);
    }
  }
  // Kursrichtung draußen als Infostele im Bild statt als schwebende Karte (Innenräume behalten die Karte)
  if (p.cue?.arrow && !sc.room) for (const it of tickerItems(c, p, pl, r.fork('kurstafel'))) items.push(it);
  // Nebel mit Tiefenstaffelung: Nebelschleier als senkrechte Ebenen in mehreren Tiefen; alles dahinter liegt hinter
  // einer Lage mehr Nebel (zusätzlich zur stetigen Luftperspektive), am Boden dichter als oben
  if (T.wx === 'fog' && !sc.room) {
    for (const Zs of [14, 34, 80, 190]) {
      const y = c.p(0, fd.standY ?? 0, Zs)[1];
      if (y > H + 40 || y < c.hz + 2) continue;
      items.push({ z: Zs, veil: true, f: ((y) => () => `<rect x="0" y="0" width="${W}" height="${n(y + 1)}" fill="${c.lgu([[0, T.haze, 0], [0.55, T.haze, 0.1], [1, T.haze, 0.26]], 0, c.hz - 180, 0, y)}"/>`)(y) });
    }
  }
  items.sort((a, b) => b.z - a.z);
  // Foto: Bewegungsunschärfe an Gehenden (Füße, schwingende Hände) – die Körper melden die Stellen in c.moves
  if (o.foto) c.moves = [];
  let strs = items.map((it, i) => { if (c.film) c.film.item = i; return it.f(); });
  if (c.film) strs = filmSplit(c, strs);
  const body = strs.join('');
  const shadows = shadowLayer(c);
  // im Innenraum fällt kein Regen und liegt kein Nebel: Wetter nur draußen vor dem Fenster (innen.js)
  const fogS = sc.room ? '' : fogLayer(c);
  const wx = sc.room || c.wxOff ? '' : T.wx === 'rain' || T.wx === 'storm' ? rainLayer(c) : T.wx === 'snow' ? snowLayer(c) : '';
  // Foto-Nachbearbeitung (foto.js): Vignette und Korn macht dann das Canvas, nicht das SVG
  if (o.foto) c.foto = true;
  // nasser Boden: Lichtbahnen unter Laternen, Fenstern und Scheinwerfern (Wasserflächen spiegeln selbst)
  if (c.film) c.film.item = -1;   // Akteure im Hintergrund (Wasser, Ferne): alle Aufträge liegen davor
  const back0 = skyLayer(c) + cloudLayer(c) + (mres?.sky ?? '') + (sc.room ? '' : boltLayer(c)) + (sc.far ?? '') + (sc.ground ?? '') + (mres?.ground ?? '') + (sc.water ? sc.water() : '');
  const waterY = c.hooks.filter((h) => h.t === 'water');
  const sheen = sc.room ? '' : wetSheen(c, c.hz, H, (x, y) => waterY.some((h) => y >= h.y0 - 2 && y <= h.y1 + 2));
  const back = back0 + sheen + fogS + shadows;
  const postL = postLayer(c), post = wx + postL;
  let out = back + body + (sc.front ?? '') + (mres?.front ?? '') + post
    + (lm.badge && sc.room ? `<g transform="scale(${k})">${lm.badge}</g>` : '');
  if (c.film) out = out.replace(/<!--mv\d+-->/g, '');
  const label = o.label === false ? false : (o.label ?? sceneLabel(p));
  // Bewegtbild: Atlas der Akteure, Tiefenstaffeln mit Vorderplatten, Licht- und Farbstimmung für die Akteure
  if (c.film) {
    const Zf = pl.Z, cut = Zf + Math.max(pl.d ?? 0, 6) + Zf * 0.5;
    // Innenräume: der Vordergrund ist Licht und Stimmung über dem ganzen Bild (gehört zum Look, verdeckt nichts)
    const fr = (sc.front ?? '') + (mres?.front ?? '');
    const fd = filmFinish(c, items, strs, sc.room ? '' : fr, sc.room ? fr + postL : postL, (body, w = W, h = H) => kitSvg({ ...c, W: w, H: h, defs: usedDefs(c.defs, body) }, body, false), { cut });
    Object.assign(o.film, fd);
    Object.defineProperty(o.film, 'frames', { value: fd.frames, enumerable: false, configurable: true });
  }
  const svg = kitSvg(c.film ? { ...c, defs: usedDefs(c.defs, out) } : c, out, label);
  if (o.foto) {
    // grobe Tiefe für die Tiefenunschärfe: Umriss von allem, was bis kurz hinter der Schärfeebene (Hauptmotiv) steht,
    // als weiße Fläche ohne Verläufe und Filter (rastert sehr schnell); was nicht darin liegt, ist fern (weich)
    const Zf = pl.Z, cut = Zf + Math.max(pl.d ?? 0, 6) + Zf * 0.5;
    const near = strs.filter((_, i) => items[i].z <= cut && !items[i].veil).join('') + (sc.front ?? '') + (mres?.front ?? '');
    Object.assign(o.foto, {
      near: kitSvg(c, `<style>*:not([fill=none]){fill:#fff!important}[stroke]:not([stroke=none]){stroke:#fff!important}*{filter:none!important;mask:none!important}</style>${near}`, false), Zf, cut, hz: c.hz, f: c.f, camY: c.camY, standY: fd.standY ?? 0,
      night: !!T.night, tod: p.tod, wx: T.wx ?? null, room: !!sc.room, diffuse: !!T.diffuse, key: p.key,
      W, moves: c.moves.slice(0, 48),
    });
  }
  if (o.fx) {
    const sp = c.sunScreen, hooks = c.hooks.slice(0, 160);
    if (!sc.room && !T.diffuse && !T.moon && sp[1] < c.hz && sp[0] > 0 && sp[0] < W) hooks.unshift({ t: 'sun', x: sp[0], y: sp[1], r: 21, rays: true });
    Object.assign(o.fx, {
      seed: p.key, W, H, hz: c.hz, wind: c.wind, lx: c.side, sunX: sp[0], sunY: sp[1], tod: p.tod, wx: T.wx ?? null, night: !!T.night, room: !!sc.room, bg: p.bg, mood: p.mood, hooks, v3: true,
      still: c.wxOff, rainDeg: -Math.atan(c.rainSlant) * 180 / Math.PI, snowDeg: -Math.atan(c.snowSlant) * 180 / Math.PI,
      P: { cloud: T.cloud, cloudSh: T.cloudSh, fog: T.haze, sun: T.sunCol ?? '#fff0b0', sunCore: T.disk ?? '#fff8e0', lamp: '#ffd27a', winOff: '#283152', smoke: '#e8e6e2' },
    });
  }
  c.feetReport = c.checkFeet(1);
  if (o.feet) o.feet.push(c.feetReport);
  if (o.dims) o.dims.push(c.checkDims());
  if (o.sizes) o.sizes.push(c.checkSizes());
  if (o.ships) o.ships.push(c.checkShips());
  if (o.figs) o.figs.push(c.figs);
  if (o.mark) o.mark.push({ figs: c.markFig, occ: c.occ });
  return svg;
}

/** Steht eine Figur bei (X, Z) im Bild hinter dem Umriss des Hauptmotivs (Rechteck aus Breite und Höhe)? */
function hiddenBy(c, pl, X, Z) {
  const Y = c.ground(X, Z), [x, yf] = c.p(X, Y, Z), wq = c.sx(0.45, Z);
  const a = c.p(pl.X - pl.hw, pl.Y, pl.Z), b = c.p(pl.X + pl.hw, pl.Y + (pl.hm ?? pl.size * pl.Z / c.f), pl.Z);
  return x + wq > Math.min(a[0], b[0]) && x - wq < Math.max(a[0], b[0]) && yf > b[1];
}

/** Firmenschild auf zwei Pfosten neben dem Motiv (Lage in Bildkoordinaten des alten Motivs, Fuß auf dem Boden) */
function groundSign(c, p, pl, fd, k) {
  const sd = pl.x < W / 2 ? 1 : -1, Zs = Math.max(fd.zNearOk ?? 4, pl.Z * 0.72), Xs = pl.X + sd * (pl.hw * 0.8 + 2.2) * (Zs / pl.Z);
  const Ys = c.ground(Xs, Zs), [sx, sy] = c.p(Xs, Ys, Zs);
  if (sx < 40 || sx > W - 40) return null;
  c.foot('Firmenschild', Xs, Ys, Zs);
  pl.signZ = Zs;
  return { x: sx / k, yb: sy / k, h: c.sx(2.6, Zs) / k };
}

const scaleHook = (h, k) => {
  const o = { ...h };
  for (const key of ['x', 'y', 'w', 'h', 'r', 'rx', 'ry', 'y0', 'y1']) if (typeof o[key] === 'number') o[key] *= k;
  if (o.k) o.k *= k;
  return o;
};
