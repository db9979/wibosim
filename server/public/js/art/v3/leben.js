// Leben in den Nachrichtenbildern der Stufe 3: Teile der Animationsebene (art/parts/weatherfx.js), die nicht vom
// Wetter kommen. Aus den Merkpunkten der Szene (raum.js hook) entstehen kleine Bewegungen über dem stehenden Bild:
// Das LED-Laufband läuft, Bildschirme flackern und bauen ihre Kurve neu auf, Uhren haben einen Sekundenzeiger,
// LEDs und Aufnahmeleuchten blinken, Alarmleuchten pulsieren, die Konfliktmarke auf der Weltkarte sendet Ringe,
// aus Kaffeebechern steigt Dampf, vor den Fenstern ziehen Wolken, fällt Regen oder fliegen Vögel vorbei. Im Handelssaal
// nicken Köpfe, eine Person geht durch den Gang, Monitore wechseln den Inhalt; im Labor ebenso, bei der Pressekonferenz
// blitzen die Kameras der Fotografen.
// Animiert werden nur transform und opacity (Klassen wfx-* in style.css). Stufe 1 (Listenbild) zeigt nur wenig
// (Laufband, eine Leuchte), Stufe 2 (Lesemodus, großes Bild) alles. Bei „Animationen reduzieren“ entsteht die Ebene
// gar nicht (fx/wxanim.js), bei verstecktem Tab steht sie still.

/**
 * Bausteine der Lebensebene zu den Merkdaten m. h: Helfer aus weatherFxHtml { box, del, r, al, blob, L }.
 * Liefert ein Feld von HTML-Stücken.
 */
const wx0 = (w) => w === 'rain' || w === 'storm' || w === 'snow' || w === 'fog';

export function lifeParts(m, h) {
  const { box, del, r, al, blob, L } = h;
  const W = m.W, H = m.H;
  const hooks = m.hooks ?? [];
  const of = (t) => hooks.filter((x) => x.t === t);
  const out = [];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const vb = (b) => `${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.w.toFixed(1)} ${b.h.toFixed(1)}`;
  // ------------------------------------------------ LED-Laufband: Kurse laufen von rechts nach links
  for (const t of of('tick').slice(0, 1)) {
    const fs = t.h * 0.62;
    let x = 0, txt = '';
    const one = (x0) => {
      let s = '', xx = x0;
      if (t.alarm) { s += `<tspan x="${(xx).toFixed(1)}" fill="#ff5a52">+++ EILMELDUNG +++</tspan>`; xx += fs * 12.3; }
      for (const [sym, v, ch, up] of t.items) {
        s += `<tspan x="${xx.toFixed(1)}" fill="#f2c14e">${esc(sym)}</tspan><tspan dx="${(fs * 0.5).toFixed(1)}" fill="#e8eef8">${esc(v)}</tspan><tspan dx="${(fs * 0.4).toFixed(1)}" fill="${up ? '#3fd18a' : '#ff5a52'}">${up ? '▲' : '▼'} ${esc(ch)}</tspan>`;
        xx += fs * (sym.length * 0.66 + v.length * 0.6 + ch.length * 0.6 + 3.4);
      }
      return [s, xx - x0];
    };
    const [a, len] = one(t.h * 0.4);
    x = Math.max(len + t.h, t.w);
    const [b] = one(x + t.h * 0.4);
    txt = a + b;
    const tw = 2 * x, dur = Math.max(14, x / (L === 2 ? 42 : 30));
    out.push(`<i class="wfx-tk" style="${box(t.x, t.y, t.w, t.h)}"><i class="wfx-tkr" style="width:${((tw / t.w) * 100).toFixed(2)}%;animation-duration:${dur.toFixed(1)}s"><svg viewBox="0 0 ${tw.toFixed(1)} ${t.h.toFixed(1)}" preserveAspectRatio="none"><text y="${(t.h * 0.76).toFixed(1)}" font-size="${fs.toFixed(1)}" font-weight="700" font-family="system-ui,sans-serif">${txt}</text></svg></i></i>`);
  }
  // ------------------------------------------------ Leuchten: Alarm, LEDs, Aufnahmeleuchten, Konfliktmarke
  for (const b of of('beacon').slice(0, 2)) out.push(`<i class="wfx-bc" style="${box(b.x - b.r, b.y - b.r, 2 * b.r, 2 * b.r)};${del(1.6)}"></i>`);
  for (const l of of('led').slice(0, L === 2 ? 8 : 1)) out.push(`<i class="wfx-ld" style="${box(l.x - l.r, l.y - l.r, 2 * l.r, 2 * l.r)};background:${blob(l.col ?? '#ff3b30', 1)};animation-duration:${r.range(0.9, 2.6).toFixed(2)}s;${del(2)}"></i>`);
  if (L === 1) return out;
  // ------------------------------------------------ draußen: ein Vogelschwarm zieht ab und zu über den Himmel
  if (!m.room && !m.night && !wx0(m.wx) && (m.hz ?? H * 0.6) > H * 0.3) {
    const du = r.range(22, 34), y = (m.hz ?? H * 0.6) * r.range(0.15, 0.55);
    out.push(`<i class="wfx-bd wfx-bdf${r() < 0.5 ? ' rev' : ''}" style="${box(0, y, W * 0.09, H * 0.035)};animation-duration:${du.toFixed(1)}s;${del(du)}"><svg viewBox="0 0 40 10"><path d="M2 6q3-4 6 0q3-4 6 0M18 3q2-3 4 0q2-3 4 0M28 7q2.5-3.5 5 0q2.5-3.5 5 0" fill="none" stroke="#2a2e36" stroke-width="1.2" stroke-linecap="round"/></svg></i>`);
  }
  for (const j of of('jet').slice(0, 1)) out.push(`<i class="wfx-jt" style="${box(j.x - j.w / 2, j.y - j.h, j.w, j.h)}"></i>`);
  for (const p of of('ping').slice(0, 2)) {
    const R = p.r * 2.2;
    for (let j = 0; j < 2; j++) out.push(`<i class="wfx-pg" style="${box(p.x - R, p.y - R, 2 * R, 2 * R)};animation-delay:${-(j * 1.1).toFixed(2)}s"></i>`);
  }
  // ------------------------------------------------ Bildschirme: Flackern, Kurve baut sich neu auf
  for (const s of of('scr').filter((x) => x.w > 14).slice(0, 10)) {
    const du = r.range(3.5, 9);
    out.push(`<i class="wfx-sc" style="${box(s.x, s.y, s.w, s.h)};animation-duration:${du.toFixed(1)}s;${del(du)}"></i>`);
  }
  for (const c of of('chart').filter((x) => x.w > 40).slice(0, 4)) {
    // Abdeckung in Bildschirmfarbe, die von links nach rechts schrumpft (die Kurve wird gezeichnet) und dann neu startet
    const du = r.range(7, 11);
    const x0 = c.x + c.w * 0.03, w0 = c.w * 0.95;
    out.push(`<i class="wfx-cv" style="${box(x0, c.y + c.h * 0.06, w0, c.h * 0.86)};animation-duration:${du.toFixed(1)}s;${del(du)}"></i>`);
  }
  // ------------------------------------------------ Uhren: Sekundenzeiger
  for (const k of of('clock').slice(0, 5)) {
    const w = Math.max(0.6, k.r * 0.07);
    out.push(`<i class="wfx-ck" style="${box(k.x - w / 2, k.y - k.r, w, k.r)};animation-delay:${-((k.a ?? 0) / 6).toFixed(1)}s"></i>`);
  }
  // ------------------------------------------------ Menschen: Köpfe wippen (leichtes Nicken beim Tippen), eine Person
  // geht durch den Gang (in die Tiefe bzw. auf die Kamera zu: Größe um den Fluchtpunkt), Monitore wechseln den Inhalt.
  // Die Teile sind Kopien des stehenden Bildes an derselben Stelle; bewegt wird nur wenig (Überdeckung bleibt stimmig).
  for (const b of of('bob').filter((x) => x.svg).slice(0, 4)) {
    const du = r.range(2.2, 3.8);
    out.push(`<i class="wfx-hb" style="${box(b.x, b.y, b.w, b.h)};animation-duration:${du.toFixed(1)}s;${del(du)}"><svg viewBox="${vb(b)}">${b.svg}</svg></i>`);
  }
  for (const w of of('walk').filter((x) => x.svg).slice(0, 1)) {
    const du = r.range(13, 18);
    out.push(`<i class="wfx-wk${w.toward ? ' rev' : ''}" style="left:0;top:0;width:100%;height:100%;transform-origin:${((w.vx / W) * 100).toFixed(2)}% ${((w.vy / H) * 100).toFixed(2)}%;--k:${(w.k ?? 0.5).toFixed(3)};animation-duration:${du.toFixed(1)}s;${del(du)}"><i class="wfx-wb" style="${box(w.x, w.y, w.w, w.h)}"><svg viewBox="${vb(w)}">${w.svg}</svg></i></i>`);
  }
  for (const s of of('swap').filter((x) => x.svg).slice(0, 4)) {
    const du = r.range(7, 12);
    out.push(`<i class="wfx-sp" style="${box(s.x, s.y, s.w, s.h)};animation-duration:${du.toFixed(1)}s;${del(du)}"><svg viewBox="${vb(s)}" preserveAspectRatio="none">${s.svg}</svg></i>`);
  }
  // Blitzlichter der Fotografen (kurz, selten, versetzt)
  for (const f of of('flash').slice(0, 3)) {
    const du = r.range(3.8, 7.5);
    out.push(`<i class="wfx-fl" style="${box(f.x - f.r, f.y - f.r, 2 * f.r, 2 * f.r)};animation-duration:${du.toFixed(1)}s;${del(du)}"></i>`);
  }
  // ------------------------------------------------ Dampf aus Bechern
  for (const s of of('steam').slice(0, 4)) {
    const R = Math.max(2, s.s * 0.9);
    for (let j = 0; j < 2; j++) out.push(`<i class="wfx-st" style="${box(s.x - R, s.y - R * 2.2, 2 * R, 2 * R)};background:${blob('#ffffff', 0.55)};animation-delay:${-(j * 2.1 + r() * 0.5).toFixed(2)}s"></i>`);
  }
  // ------------------------------------------------ Fenster: Wolken, Regen, Vögel draußen
  const wx = m.wx;
  for (const p of of('pane').slice(0, 4)) {
    let inner = '';
    if (wx === 'rain' || wx === 'storm') inner += `<i class="wfx-tl" style="--a:${(m.rainDeg ?? 8).toFixed(1)}deg"><i class="wfx-rn" style="animation-duration:.4s"></i></i>`;
    else if (wx === 'snow') inner += `<i class="wfx-tl"><i class="wfx-sf" style="${del(6)}"></i></i>`;
    else if (wx !== 'fog') {
      const cw = p.w * r.range(0.7, 1.1), ch = p.h * r.range(0.12, 0.2), du = r.range(40, 70);
      inner += `<i class="wfx-cw${(m.wind ?? 0) < 0 ? ' rev' : ''}" style="left:-60%;top:${r.range(4, 30).toFixed(1)}%;width:160%;height:${((ch / p.h) * 100).toFixed(1)}%;animation-duration:${du.toFixed(1)}s;${del(du)}"><i class="wfx-cl" style="width:${((cw / (p.w * 1.6)) * 100).toFixed(1)}%;background:${blob(m.P?.cloud ?? '#ffffff', m.night ? 0.25 : 0.55)}"></i></i>`;
      if (!m.night && r() < 0.6) {
        const du2 = r.range(9, 16);
        inner += `<i class="wfx-bd${r() < 0.5 ? ' rev' : ''}" style="top:${r.range(12, 40).toFixed(1)}%;animation-duration:${du2.toFixed(1)}s;${del(du2)}"><svg viewBox="0 0 40 10"><path d="M2 6q4-5 8 0q4-5 8 0M24 3q3-4 6 0q3-4 6 0" fill="none" stroke="#2a2e36" stroke-width="1.4" stroke-linecap="round"/></svg></i>`;
      }
    }
    if (inner) out.push(`<i class="wfx-pn" style="${box(p.x, p.y, p.w, p.h)}">${inner}</i>`);
  }
  return out;
}
