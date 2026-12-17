// Bewegtes Wetter über den Szenen: eine eigene, zuschaltbare Animationsebene (HTML über dem statischen SVG).
// Das statische Bild bleibt unverändert (Bild-Hash- und Größentests); beim Zeichnen merken sich die Teile nur Ankerpunkte
// (fxHook: Sonne, Wasser, Pfützen, erleuchtete Fenster, Warnlichter, Rauchfahnen, Blitz), aus denen weatherFxHtml die
// Ebene baut: Regen fällt (schräg bei Wind), Schnee rieselt, Wolkenschleier ziehen, Nebel wabert, Blitze flackern,
// Sonnenstrahlen pulsieren, Luft flimmert bei Hitze, Fensterlichter gehen an und aus, Warnlichter blinken, Wasser glitzert,
// Pfützen kräuseln sich, Rauch zieht. Animiert werden nur transform und opacity (CSS-Klassen wfx-* in style.css), ohne
// Filter und Weichzeichner. Stufe 1 (dezent) für Listenbilder, Stufe 2 (voll) für Lesemodus und große Bilder.
// Innenräume und Merkpunkte der Stufe 3 (Laufband, Bildschirme, Uhren, Dampf, Fenster) belebt art/v3/leben.js.
// Bei Sturm wiegen sich Bäume und Fahnen: diese Teile tragen im statischen Bild die Klassen ws/wsb/wf/wfb (windy(c)).
import { rng } from '../rng.js';
import { lifeParts } from '../v3/leben.js';   // Leben ohne Wetter: Laufband, Bildschirme, Uhren, Dampf, Fenster

/** Ankerpunkt für die Animationsebene merken (ändert das Bild nicht, zieht keinen Zufall) */
export function fxHook(c, o) { if (c.fx && c.fx.length < 160) c.fx.push(o); }
/** Wind so stark, dass sich Bäume und Fahnen sichtbar wiegen (Sturm, Regen oder Schnee mit kräftigem Wind) */
export const windy = (c) => c.T?.wx === 'storm' || ((c.T?.wx === 'rain' || c.T?.wx === 'snow') && Math.abs(c.wind ?? 0) > 0.6);
/** Teil mit Klasse umhüllen, wenn es sich im Wind wiegen soll */
export const swayG = (c, cls, s) => (s && windy(c) ? `<g class="${cls}">${s}</g>` : s);

const HOT = new Set(['duenen', 'felder', 'weinberge', 'steinbruch', 'moor', 'promenade', 'bucht']);
const pc = (v) => `${Math.round(v * 100) / 100}%`;
/** Farbe mit Deckkraft als #rrggbbaa (oder rgba bei anderen Schreibweisen) */
function al(col, a) {
  const h = String(col ?? '#ffffff');
  const x = Math.max(0, Math.min(255, Math.round(a * 255))).toString(16).padStart(2, '0');
  if (/^#[0-9a-f]{6}$/i.test(h)) return h + x;
  if (/^#[0-9a-f]{3}$/i.test(h)) return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}${x}`;
  return `rgba(255,255,255,${a})`;
}
/** Lichtfarben erleuchteter Fenster: Glühlampe, Halogen, warmweiße und kalte Leuchten, Fernseher */
const WINLIGHT = [['#ffc874', '#e89a3c'], ['#ffdca0', '#f0b464'], ['#ffe9c4', '#e8c088'], ['#e6eeff', '#a8bce0'], ['#cfe0ff', '#7c98d8']];
/**
 * Erleuchtetes Fenster (Stil): Licht von oben innen nach unten dunkler (Verlauf), manchmal Vorhänge an den Seiten,
 * unten ein dunkles Möbelstück im Raum, warmer bis kalter Ton, leichter Schein um das Fenster. wpx: Breite im Großbild.
 */
function winLit(r, P, wpx) {
  const [a, b] = r.weighted ? r.weighted([[WINLIGHT[0], 3], [WINLIGHT[1], 3], [WINLIGHT[2], 2], [WINLIGHT[3], 1], [WINLIGHT[4], 0.6]]) : WINLIGHT[0];
  const lay = [];
  if (r.chance(0.55)) { const cw = r.range(14, 26).toFixed(0), cc = al(r.pick(['#7a2f2a', '#c8b08a', '#5a6a7a', '#e8dcc4']), 0.55); lay.push(`linear-gradient(90deg,${cc} 0 ${cw}%,transparent ${cw}% ${100 - cw}%,${cc} ${100 - cw}%)`); }
  if (r.chance(0.6)) { const fh = r.range(14, 30).toFixed(0); lay.push(`linear-gradient(0deg,${al('#2a1c10', 0.45)} 0 ${fh}%,transparent ${fh}%)`); }
  lay.push(`radial-gradient(ellipse at 50% 18%,${a},${b} 95%)`);
  const g = Math.max(1.5, wpx * 0.6).toFixed(1);
  return `background:${lay.join(',')};box-shadow:0 0 ${g}px ${al(a, 0.55)}`;
}
const blob = (col, a, at = '50% 50%', size = '100% 100%') => `radial-gradient(closest-side,${al(col, a)},${al(col, 0)}) ${at}/${size} no-repeat`;

/** Enthält eine Animationsebene fallenden Niederschlag (Regen- oder Schneeschleier)? Dann blendet sie den stillen aus. */
export const fxHasPrecip = (html) => /\bwfx-(?:rn|sf)\b/.test(html ?? '');

/**
 * Stiller Niederschlag (eine Ebene über dem stehenden Bild): Regen- und Schneeschleier aus denselben Kacheln wie die
 * Animationsebene, nur ohne Bewegung (style.css: .wst). Für Bilder, die ohne Niederschlag gezeichnet wurden
 * (renderV3(p, { wx: false }), Merkdaten still): Läuft die Animation, blendet sie diese Ebene aus (Klasse wfx-wx am
 * Bild, fx/wxanim.js); steht das Bild (reduzierte Bewegung, Wetter aus, Liste, Hintergrund), bleibt das Wetter so
 * erkennbar. Liefert HTML (span.wst, aria-hidden, data-inj) oder ''.
 */
export function stillWxHtml(m) {
  if (!m || !m.W || !m.still) return '';
  const wx = m.wx;
  if (wx !== 'rain' && wx !== 'storm' && wx !== 'snow') return '';
  const W = m.W, H = m.H, r = rng(`${m.seed ?? ''}|wst`);
  const box = (x, y, w, h) => `left:${pc((x / W) * 100)};top:${pc((y / H) * 100)};width:${pc((w / W) * 100)};height:${pc((h / H) * 100)}`;
  const off = () => `background-position:${r.int(0, 119)}px ${r.int(0, 159)}px`;
  const rain = wx !== 'snow', deg = (rain ? m.rainDeg : m.snowDeg) ?? 0;
  const veil = (fine) => (rain
    ? `<i class="wfx-tl" style="--a:${deg.toFixed(1)}deg"><i class="wfx-rn${fine ? ' wfx-rf' : ''}" style="${off()}"></i></i>`
    : `<i class="wfx-tl" style="--a:${deg.toFixed(1)}deg"><i class="wfx-sf${fine ? ' wfx-sff' : ''}" style="${off()}"></i></i>`);
  let s = '';
  if (!m.room) s = veil(true) + veil(false);
  else for (const p of (m.hooks ?? []).filter((h) => h.t === 'pane').slice(0, 4)) s += `<i class="wfx-pn" style="${box(p.x, p.y, p.w, p.h)}">${veil(false)}</i>`;
  return s ? `<span class="wst" data-inj aria-hidden="true" data-ar="${(W / H).toFixed(4)}">${s}</span>` : '';
}

/**
 * Animationsebene zu den Merkdaten einer Szene (renderScene(p, { fx })). o.level: 1 dezent, 2 voll.
 * Liefert HTML (span.wfx, aria-hidden, data-inj: patch/morph lassen sie stehen) oder '' ohne bewegtes Wetter.
 */
export function weatherFxHtml(m, o = {}) {
  if (!m || !m.W) return '';
  const L = o.level === 2 ? 2 : 1, W = m.W, H = m.H, P = m.P ?? {}, r = rng(`${m.seed ?? ''}|wfx`);
  const X = (x) => pc((x / W) * 100), Y = (y) => pc((y / H) * 100), WW = (w) => pc((w / W) * 100), HH = (h) => pc((h / H) * 100);
  const box = (x, y, w, h) => `left:${X(x)};top:${Y(y)};width:${WW(w)}${h ? `;height:${HH(h)}` : ''}`;
  const del = (dur) => `animation-delay:${-(r() * dur).toFixed(2)}s`;
  const hooks = m.hooks ?? [];
  // Innenraum: kein Wetter im Raum, nur das Leben (draußen vor den Fenstern zieht das Wetter mit)
  if (m.room) {
    const parts = lifeParts(m, { box, del, r, al, blob, L });
    return parts.length ? `<span class="wfx wfx-life" data-inj aria-hidden="true" data-l="${L}" data-ar="${(W / H).toFixed(4)}">${parts.join('')}</span>` : '';
  }
  const of = (t) => hooks.filter((h) => h.t === t);
  const wx = m.wx, night = !!m.night, hz = m.hz ?? H * 0.6;
  const out = [];
  const add = (s, extra = false) => { if (!extra || L === 2) out.push(s); };

  // ------------------------------------------------ Wolkenschleier ziehen langsam durch den Himmel
  // Foto vom Bildmodell (m.photo, art/ill.js): keine Ankerpunkte der Zeichnung – nur Niederschlag, Nebel und Blitzschein,
  // keine Wolkenschleier und kein Hitzeflimmern über dem fotografierten Himmel
  const ph = !!m.photo;
  const nCl = ph ? 0 : wx === 'storm' ? 3 : wx === 'rain' || m.tod === 'overcast' ? 3 : wx === 'snow' ? 2 : wx === 'fog' ? 0 : night ? 1 : 2;
  const cCol = P.cloud ?? '#ffffff', cA = wx === 'storm' ? 0.55 : wx === 'rain' || m.tod === 'overcast' ? 0.45 : night ? 0.22 : 0.5;
  for (let i = 0; i < nCl; i++) {
    const w = W * r.range(0.32, 0.55), h = H * r.range(0.09, 0.16), y = Math.max(0, hz * r.range(0.04, 0.55) - h / 2);
    const dur = (wx === 'storm' ? r.range(26, 38) : r.range(55, 90)) * (L === 1 ? 1.3 : 1);
    const bg = `${blob(cCol, cA, '0 70%', '55% 80%')},${blob(cCol, cA * 0.9, '45% 10%', '50% 100%')},${blob(P.cloudSh ?? cCol, cA * 0.6, '100% 80%', '45% 70%')}`;
    // Bahn von links außerhalb bis rechts außerhalb (W + w breit): translateX(100 %) führt die Wolke einmal durchs Bild
    add(`<i class="wfx-cw${m.wind < 0 ? ' rev' : ''}" style="${box(-w, y, W + w, h)};animation-duration:${dur.toFixed(1)}s;${del(dur)}"><i class="wfx-cl" style="width:${pc((w / (W + w)) * 100)};background:${bg}"></i></i>`, i > 0);
  }
  // ------------------------------------------------ Sonne: Lichthof und Strahlenfächer pulsieren leicht
  const sun = of('sun')[0];
  if (sun && !wx && m.tod !== 'overcast' && !night) {
    const R = sun.r * 9;
    add(`<i class="wfx-sn" style="${box(sun.x - R, sun.y - R, 2 * R, 2 * R)};background:${blob(P.sun, 0.55)}"></i>`);
    if (sun.rays || m.tod === 'dusk' || m.tod === 'dawn') {
      const S = H * 1.25;
      add(`<i class="wfx-ry" style="${box(sun.x - S, sun.y - S, 2 * S, 2 * S)};background:repeating-conic-gradient(from ${r.int(0, 30)}deg,${al(P.sun, 0.2)} 0deg 3deg,${al(P.sun, 0)} 8deg 22deg,${al(P.sun, 0.2)} 27deg 30deg)"></i>`, true);
    }
  }
  // ------------------------------------------------ Hitze: feines Flimmern über dem Horizont
  if (!ph && m.tod === 'day' && !wx && (m.mood ?? 0) > 0.2 && HOT.has(m.bg)) {
    for (let i = 0; i < 2; i++) add(`<i class="wfx-ht" style="${box(-W * 0.05, hz - H * (0.035 - i * 0.04), W * 1.1, H * 0.035)};${del(2)}"></i>`, i > 0);
  }
  // ------------------------------------------------ Regen und Schnee: Schleier aus Kacheln, die endlos fallen
  if (wx === 'rain' || wx === 'storm') {
    // Stufe 3 liefert die Neigung ihres stehenden Regens mit (rainDeg), damit beide Ebenen in dieselbe Richtung fallen
    const sl = (m.wind ?? 0) * 3 + 2, deg = m.rainDeg ?? (Math.atan2(sl * 0.5, 7) * 180) / Math.PI * (wx === 'storm' ? 1.5 : 1);
    add(`<i class="wfx-tl" style="--a:${deg.toFixed(1)}deg"><i class="wfx-rn wfx-rf" style="animation-duration:${(wx === 'storm' ? 0.42 : 0.55).toFixed(2)}s"></i></i>`, true);
    add(`<i class="wfx-tl" style="--a:${deg.toFixed(1)}deg"><i class="wfx-rn" style="animation-duration:${(wx === 'storm' ? 0.26 : 0.34) * (L === 1 ? 1.25 : 1)}s"></i></i>`);
  }
  if (wx === 'snow') {
    const deg = m.snowDeg ?? (m.wind ?? 0) * 12;
    add(`<i class="wfx-tl" style="--a:${deg.toFixed(1)}deg"><i class="wfx-sw" style="${del(4)}"><i class="wfx-sf wfx-sff" style="${del(9)}"></i></i></i>`, true);
    add(`<i class="wfx-tl" style="--a:${deg.toFixed(1)}deg"><i class="wfx-sw" style="animation-duration:4.6s;${del(4)}"><i class="wfx-sf" style="${del(6)}"></i></i></i>`);
  }
  // ------------------------------------------------ Nebel wabert in Bänken über dem Horizont
  if (wx === 'fog') {
    for (let i = 0; i < 3; i++) {
      const w = W * r.range(0.7, 1.1), h = H * r.range(0.1, 0.18), x = W * r.range(-0.25, 0.4), y = hz + H * (i === 0 ? -0.08 : i === 1 ? 0.02 : 0.14) - h / 2;
      const dur = r.range(10, 17);
      add(`<i class="wfx-fg" style="${box(x, y, w, h)};background:${blob(P.fog, 0.85)};animation-duration:${dur.toFixed(1)}s;${del(dur)}"></i>`, i > 0);
    }
  }
  // ------------------------------------------------ Gewitter: ab und zu ein Blitz mit Lichtschein
  if (wx === 'storm') {
    const dur = r.range(6.5, 10).toFixed(1), d = del(Number(dur));
    // Trägt das stehende Bild schon einen Blitz, flackert nur der Lichtschein (sonst zwei Blitze auf einmal)
    const old = of('bolt')[0];
    const bx = W * r.range(0.15, 0.85);
    let pth = `M${(bx).toFixed(1)} 0`, xx = bx;
    const y1 = hz * r.range(0.6, 0.95);
    for (let i = 1; i <= 6; i++) { xx += r.range(-W * 0.03, W * 0.03); pth += `L${xx.toFixed(1)} ${((y1 * i) / 6).toFixed(1)}`; }
    add(`<i class="wfx-fl" style="animation-duration:${dur}s;${d}"></i>`);
    if (!old && !ph) add(`<i class="wfx-bo" style="animation-duration:${dur}s;${d}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${pth}" fill="none" stroke="#fff8d8" stroke-width="${(W / 320).toFixed(2)}" stroke-linejoin="bevel"/><path d="${pth}" fill="none" stroke="#fff8d8" stroke-opacity=".25" stroke-width="${(W / 110).toFixed(2)}"/></svg></i>`, true);
    // Windböen als feine Streifen
    for (let i = 0; i < 3; i++) {
      const w = W * r.range(0.14, 0.24), y = H * r.range(0.15, 0.8), du = r.range(2.2, 3.6);
      add(`<i class="wfx-cw${m.wind < 0 ? ' rev' : ''}" style="${box(-w, y, W + w, 0)};height:1px;animation-duration:${du.toFixed(1)}s;${del(du)}"><i class="wfx-gu" style="width:${pc((w / (W + w)) * 100)}"></i></i>`, true);
    }
  }
  // ------------------------------------------------ Wasser glitzert, Pfützen kräuseln sich im Regen
  const water = of('water')[0];
  if (water && wx !== 'fog' && wx !== 'snow') {
    const k = L === 2 ? 7 : 3, sunny = !wx && m.tod !== 'overcast', gc = night ? '#eef2fb' : sunny ? (P.sunCore ?? '#ffffff') : '#ffffff';
    for (let i = 0; i < k; i++) {
      const y = water.y0 + (water.y1 - water.y0) * r() ** 0.8, near = sunny && i < k / 2;
      const x = near ? (m.sunX ?? W / 2) + r.range(-W * 0.06, W * 0.06) : r() * W, w = 4 + (y - water.y0) * 0.5;
      const du = near ? r.range(1, 1.8) : r.range(2.6, 4.6);
      out.push(`<i class="wfx-gl" style="${box(x - w / 2, y, w, 0)};background:linear-gradient(90deg,${al(gc, 0)},${al(gc, 0.85)},${al(gc, 0)});animation-duration:${du.toFixed(1)}s;${del(du)}"></i>`);
    }
  }
  if (wx === 'rain' || wx === 'storm') {
    const pud = of('pud').slice(0, L === 2 ? 3 : 1);
    for (const p of pud) for (let j = 0; j < (L === 2 ? 2 : 1); j++) {
      const rx = p.rx * r.range(0.35, 0.6), x = p.x + r.range(-p.rx, p.rx) * 0.5;
      out.push(`<i class="wfx-rg" style="${box(x - rx, p.y - p.ry * 0.8, 2 * rx, p.ry * 1.6)};${del(1.2)}"></i>`);
    }
  }
  // ------------------------------------------------ Rauch aus Schornsteinen zieht mit dem Wind
  for (const s of of('smoke').slice(0, L === 2 ? 2 : 1)) {
    const R = s.r * 1.3;
    for (let j = 0; j < (L === 2 ? 3 : 2); j++) {
      out.push(`<i class="wfx-pf" style="${box(s.x - R, s.y - R * 1.4, 2 * R, 2 * R)};background:${blob(s.col ?? P.smoke, 0.7)};animation-name:${(m.wind ?? 0) > 0.3 ? 'wfx-puffr' : (m.wind ?? 0) < -0.3 ? 'wfx-puffl' : 'wfx-puff'};animation-delay:${-(j * 2.2 + r() * 0.6).toFixed(2)}s"></i>`);
    }
  }
  // ------------------------------------------------ Nachts: einzelne Fenster gehen an und aus, Warnlichter blinken
  if (night || m.tod === 'dusk') {
    const wins = [];
    const lit = of('win');
    for (const b of of('bld')) {
      const cw = 2.6 * b.k, ch = 3.4 * b.k;
      for (let t = 0; t < 3; t++) {
        const i = Math.floor(r.range(b.x + 1, b.x + b.w - 2) / cw), j = Math.floor(r.range(b.y + b.h * 0.08, b.y + b.h * 0.85) / ch);
        const x = i * cw + 0.6 * b.k, y = j * ch + 0.8 * b.k;
        if (x >= b.x && x + 1.3 * b.k <= b.x + b.w && y >= b.y && y + 1.9 * b.k <= b.y + b.h) { wins.push({ x, y, w: 1.3 * b.k, h: 1.9 * b.k, on: true }); break; }
      }
    }
    for (const w of lit) wins.push({ ...w, on: r.chance(0.5) });
    const pick = r.shuffle ? r.shuffle(wins) : wins;
    pick.slice(0, L === 2 ? 7 : 3).forEach((w, k) => {
      // selten: nur zwei Fenster schalten, je eine halbe bis anderthalb Minuten an bzw. aus; die übrigen leuchten still
      const du = r.range(45, 95), st = k >= 2 && w.on;
      out.push(`<i class="wfx-wn${w.on ? '' : ' off'}${st ? ' st' : ''}" style="${box(w.x - 0.2, w.y - 0.2, w.w + 0.4, w.h + 0.4)};${w.on ? winLit(r, P, (w.w / W) * 1280) : `background:${P.winOff ?? '#283152'}`};animation-duration:${du.toFixed(1)}s;${del(du)}"></i>`);
    });
  }
  for (const w of of('warn').slice(0, 3)) {
    const R = Math.max(2.5, w.r * 3.2);
    out.push(`<i class="wfx-wl" style="${box(w.x - R, w.y - R, 2 * R, 2 * R)};${del(2.4)}"></i>`);
  }
  if (m.v3) for (const x of lifeParts(m, { box, del, r, al, blob, L })) out.push(x);
  if (!out.length) return '';
  return `<span class="wfx" data-inj aria-hidden="true" data-l="${L}" data-ar="${(W / H).toFixed(4)}">${out.join('')}</span>`;
}
