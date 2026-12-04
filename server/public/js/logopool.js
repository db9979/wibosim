// Logo-Pool für Börsenneulinge: je Branche ein Satz eigener Bildmarken im Stil der festen Marken (logos.js) –
// helle Bildmarke auf farbiger Platte, 40er-Raster, klare Formen, bei 18–24 px gut lesbar. Die Farben einer Branche
// sind Töne einer Familie. Der Server (markpool.js) vergibt die Schlüssel, der Client zeichnet sie.
// Alle Marken sind für WiBoSim erfunden.
//
// Schlüssel sind dauerhaft (gespeicherte Zuordnungen verweisen darauf): neue Marken nur hinten anhängen,
// vorhandene nie umsortieren oder löschen.

const W = '#fff';
const st = (w, c = W, o = 1) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` stroke-opacity="${o}"` : ''}`;
const fo = (c = W, o = 1) => `fill="${c}"${o < 1 ? ` fill-opacity="${o}"` : ''}`;
const f2 = (x) => Number(x.toFixed(2));
/** Punkt auf dem Kreis (Grad, 0 = oben, im Uhrzeigersinn) */
const pt = (cx, cy, r, deg) => { const a = (deg - 90) * Math.PI / 180; return [f2(cx + r * Math.cos(a)), f2(cy + r * Math.sin(a))]; };
/** Regelmäßiges Vieleck (Spitze oben bei rot = 0) */
const poly = (cx, cy, r, n, rot = 0) => `M${Array.from({ length: n }, (_, i) => pt(cx, cy, r, rot + i * 360 / n).join(' ')).join('L')}z`;
/** Stern mit n Zacken */
const star = (cx, cy, r, n = 5, inner = 0.45) => `M${Array.from({ length: n * 2 }, (_, i) => pt(cx, cy, i % 2 ? r * inner : r, i * 180 / n).join(' ')).join('L')}z`;
/** Zahnrad als ein Pfad (mit Loch, evenodd) */
function gear(cx, cy, ro, ri, n, hole, rot = 0) {
  const p = [];
  const step = 360 / n;
  for (let i = 0; i < n; i++) {
    const a = rot + i * step;
    p.push(pt(cx, cy, ri, a - step * 0.5), pt(cx, cy, ri, a - step * 0.22), pt(cx, cy, ro, a - step * 0.14), pt(cx, cy, ro, a + step * 0.14), pt(cx, cy, ri, a + step * 0.22));
  }
  return `M${p.map((x) => x.join(' ')).join('L')}zM${cx - hole} ${cy}a${hole} ${hole} 0 1 0 ${hole * 2} 0a${hole} ${hole} 0 1 0-${hole * 2} 0z`;
}
/** Tropfen (Spitze oben bei y, Breite r) */
const drop = (x, y, r) => `M${x} ${y}c${f2(r * 0.65)} ${f2(r * 0.85)} ${r} ${f2(r * 1.35)} ${r} ${f2(r * 1.8)}a${r} ${r} 0 0 1-${2 * r} 0c0-${f2(r * 0.45)} ${f2(r * 0.35)}-${f2(r * 0.95)} ${r}-${f2(r * 1.8)}z`;

// Die Bildmarken je Branche: [Schlüssel, Plattenfarbe, Bildmarke, helle Platte?]
// Die Bildmarke darf die Plattenfarbe für Aussparungen verwenden (Parameter c).
const DEF = {
  // ---------------------------------------------------------------- Technologie: Indigo
  tech: [
    // Wolke mit Upload-Pfeil
    ['#4F46E5', (c) => `<path ${fo()} d="M12 29a6.2 6.2 0 0 1-.9-12.3 9 9 0 0 1 17.2-2A7.2 7.2 0 0 1 28 29z"/><path ${st(2.8, c)} d="M20 26v-8.5M16.3 21 20 17.3l3.7 3.7"/>`],
    // Code-Klammern
    ['#4338CA', () => `<path ${st(3.4)} d="M13.5 12.5 6.5 20l7 7.5M26.5 12.5l7 7.5-7 7.5"/><path ${st(3.4, W, 0.62)} d="M22.6 10.5l-5.2 19"/>`],
    // Netzknoten
    ['#3730A3', () => `<path ${st(2, W, 0.5)} d="M20 8.5 9.5 28.5h21z"/><path ${st(2.6)} d="M20 21V8.5M20 21 9.5 28.5M20 21l10.5 7.5"/><g ${fo()}><circle cx="20" cy="8.5" r="4"/><circle cx="9.5" cy="28.5" r="4"/><circle cx="30.5" cy="28.5" r="4"/></g><circle cx="20" cy="21" r="3" ${fo(W, 0.8)}/>`],
    // Datenbank-Zylinder
    ['#5145CD', () => {
      const seg = (y, o) => `<path ${fo(W, o)} d="M10 ${y}c0 2 4.5 3.6 10 3.6s10-1.6 10-3.6v5.4c0 2-4.5 3.6-10 3.6s-10-1.6-10-3.6z"/>`;
      return `<ellipse cx="20" cy="10.5" rx="10" ry="3.6" ${fo()}/>${seg(12.7, 0.85)}${seg(20.3, 0.62)}`;
    }],
    // Mauszeiger mit Klick
    ['#312E81', () => `<path ${fo()} d="M14 10l14.5 13.2-6.6.6 3.9 8.1-3.3 1.6-3.9-8.2-4.6 4.4z"/><path ${st(2.2, W, 0.6)} d="M10.2 12.8 7.5 11.6M11.6 8.6 10.2 6M15.6 7.5l.8-2.8"/>`],
    // Endlosschleife
    ['#4F46E5', () => `<path ${st(3.6)} d="M20 20c-3-3.8-5.2-5.6-7.8-5.6a5.6 5.6 0 0 0 0 11.2c2.6 0 4.8-1.8 7.8-5.6"/><path ${st(3.6, W, 0.62)} d="M20 20c3-3.8 5.2-5.6 7.8-5.6a5.6 5.6 0 0 1 0 11.2c-2.6 0-4.8-1.8-7.8-5.6"/>`],
    // Terminal mit Eingabezeile
    ['#3B3FB8', (c) => `<rect x="6.5" y="9" width="27" height="22" rx="3.6" ${fo()}/><path ${st(3, c)} d="M12.5 16l4.5 4-4.5 4"/><path ${st(3, c)} d="M20 25h7.5"/>`],
  ],

  // ---------------------------------------------------------------- Energie: Bernstein und Gold
  energy: [
    // Flamme mit Kern
    ['#D97706', (c) => `<path ${fo()} d="M20 5.5c1 5.5 9 9.2 9 17.5a9 9 0 0 1-18 0c0-4.5 2.5-7.5 5-9.5 0 3 1 5 3 6-.5-5 .5-9.5 1-14z"/><path fill="${c}" d="${drop(20, 21, 4)}"/>`],
    // Bohrturm mit Tropfen
    ['#B45309', () => `<path ${st(2.6)} d="M12 33 18.6 7.5h2.8L28 33M10 33h20"/><path ${st(2.2, W, 0.75)} d="M15.6 22h8.8M17.1 15.5h5.8M14.2 28h11.6"/><path ${fo(W, 0.85)} d="${drop(31, 9, 3)}"/>`],
    // Blitz im Kreis
    ['#CA8A04', (c) => `<circle cx="20" cy="20" r="13" ${fo()}/><path fill="${c}" d="M22.4 8.5 13.2 21.8h6.2l-2.2 9.7 9.6-13.6h-6.3z"/>`],
    // zwei Windräder
    ['#92400E', () => {
      const wheel = (x, y, len, w, rot, o) => [0, 120, 240].map((a) => `<ellipse cx="${x}" cy="${f2(y - len / 2)}" rx="${w}" ry="${f2(len / 2)}" transform="rotate(${a + rot} ${x} ${y})" ${fo(W, o)}/>`).join('') + `<circle cx="${x}" cy="${y}" r="${w + 0.6}" ${fo(W, o)}/>`;
      return `<path ${st(2.6)} d="M25 15v18"/><path ${st(2, W, 0.7)} d="M12 23.5V33"/><path ${st(2.4)} d="M6 33.2h28"/>${wheel(25, 15, 9.5, 1.7, 15, 1)}${wheel(12, 23.5, 6, 1.2, 50, 0.7)}`;
    }],
    // volle Sonne (helle Platte)
    ['#F59E0B', () => {
      const d = '#78350F';
      const rays = Array.from({ length: 8 }, (_, i) => { const [a, b] = pt(20, 20, 9.8, i * 45), [x, y] = pt(20, 20, 14, i * 45); return `M${a} ${b}L${x} ${y}`; }).join('');
      return `<circle cx="20" cy="20" r="6.6" fill="${d}"/><path ${st(2.8, d)} d="${rays}"/>`;
    }, true],
    // Pipeline mit Absperrventil
    ['#A16207', () => `<path ${st(4.4)} d="M5 27h30M14 27V17"/><circle cx="14" cy="11.4" r="5" ${st(2.2)}/><path ${st(1.8)} d="M9 11.4h10M14 6.4v10"/><g ${fo()}><rect x="21.5" y="22.4" width="3" height="9.2" rx="1"/><rect x="29" y="22.4" width="3" height="9.2" rx="1"/></g>`],
    // Batterie mit Blitz (helle Platte)
    ['#EAB308', () => {
      const d = '#422006';
      return `<rect x="6.5" y="12.5" width="24" height="15" rx="3.2" ${st(2.8, d)}/><rect x="31.5" y="17" width="3" height="6" rx="1.2" fill="${d}"/><path fill="${d}" d="M20.4 14.5 14 21h4.5l-1.8 4.6 6.5-6.6h-4.6z"/>`;
    }, true],
  ],

  // ---------------------------------------------------------------- Automobil: Schiefer und Graphit
  auto: [
    // Lenkrad
    ['#334155', () => `<circle cx="20" cy="20" r="12.2" ${st(3.4)}/><circle cx="20" cy="20" r="3.6" ${fo()}/><path ${st(3)} d="M8.5 18.2h8M23.5 18.2h8M20 23.6V32"/>`],
    // Auto von der Seite
    ['#475569', (c) => {
      const wheel = (x) => `<circle cx="${x}" cy="26.5" r="4.6" fill="${c}"/><circle cx="${x}" cy="26.5" r="3.3" ${fo()}/><circle cx="${x}" cy="26.5" r="1.2" fill="${c}"/>`;
      return `<path ${fo()} d="M4.5 26v-4c0-1 .7-1.8 1.7-2l4.6-1 4.5-4.5a3 3 0 0 1 2.1-.9h7.4a3 3 0 0 1 2.3 1.1l3.5 4.2 3.6.9c.9.2 1.5 1 1.5 1.9V26z"/><path ${fo(c, 0.9)} d="M17.2 15.8h3.4v3.6h-6.9zM22.4 15.8h3.1l3 3.6h-6.1z"/>${wheel(11.5)}${wheel(28.5)}`;
    }],
    // Felge
    ['#1E293B', () => {
      const sp = Array.from({ length: 5 }, (_, i) => { const [a, b] = pt(20, 20, 3.4, i * 72), [x, y] = pt(20, 20, 9.2, i * 72); return `M${a} ${b}L${x} ${y}`; }).join('');
      return `<circle cx="20" cy="20" r="12.6" ${st(3.6)}/><circle cx="20" cy="20" r="8.8" ${st(1.4, W, 0.5)}/><path ${st(2.8)} d="${sp}"/><circle cx="20" cy="20" r="2.6" ${fo()}/>`;
    }],
    // Auto von vorn
    ['#52525B', (c) => `<path ${fo()} d="M7 29.5V21.5l3.3-9a3 3 0 0 1 2.8-2h13.8a3 3 0 0 1 2.8 2l3.3 9v8z"/><path fill="${c}" d="M12.4 19.5l2.2-5.8a1.5 1.5 0 0 1 1.4-1h8a1.5 1.5 0 0 1 1.4 1l2.2 5.8z"/><g fill="${c}"><circle cx="12.2" cy="24.4" r="2.1"/><circle cx="27.8" cy="24.4" r="2.1"/></g><path ${st(2, c)} d="M17 25h6"/><g ${fo()}><rect x="8" y="28.5" width="5.4" height="5" rx="1.6"/><rect x="26.6" y="28.5" width="5.4" height="5" rx="1.6"/></g><path ${st(2.2)} d="M7 18.4H5M33 18.4h2"/>`],
    // Tachometer
    ['#3F3F46', () => {
      const ticks = [-120, -80, -40, 0, 40, 80, 120].map((a) => { const [x1, y1] = pt(20, 23, 8, a), [x2, y2] = pt(20, 23, 10.2, a); return `M${x1} ${y1}L${x2} ${y2}`; }).join('');
      const [nx, ny] = pt(20, 23, 9.5, 50);
      return `<path ${st(3)} d="M8.2 29.8a13.6 13.6 0 1 1 23.6 0"/><path ${st(1.8, W, 0.6)} d="${ticks}"/><path ${st(3)} d="M20 23 ${nx} ${ny}"/><circle cx="20" cy="23" r="2.8" ${fo()}/>`;
    }],
    // Schaltkulisse
    ['#0F172A', () => `<path ${st(2.6, W, 0.8)} d="M11 10.5v19M20 10.5v19M29 10.5v19M11 20h18"/><g ${fo()}><circle cx="11" cy="10.5" r="3"/><circle cx="20" cy="10.5" r="3"/><circle cx="11" cy="29.5" r="3"/><circle cx="20" cy="29.5" r="3"/><circle cx="29" cy="29.5" r="3"/></g><circle cx="29" cy="10.5" r="4.2" ${fo()}/><circle cx="29" cy="10.5" r="1.6" fill="#0F172A"/>`],
    // Scheinwerfer
    ['#64748B', () => `<path ${fo()} d="M20 9.5h1.5a10.5 10.5 0 0 1 0 21H20z"/><path ${st(2.8)} d="M16 12 7 13.6M16 17.4 6.2 18.4M16 22.6l-9.8.8M16 28l-9-1.4"/>`],
  ],

  // ---------------------------------------------------------------- Banken und Versicherungen: Marineblau
  banks: [
    // ionische Säule
    ['#1E3A8A', (c) => `<rect x="9" y="7.5" width="22" height="3.4" rx="1.2" ${fo()}/><path ${fo()} d="M10.5 12.1h19c0 1.8-1.3 3.1-3 3.1h-13c-1.7 0-3-1.3-3-3.1z"/><circle cx="11.4" cy="14.2" r="2.6" ${fo()}/><circle cx="28.6" cy="14.2" r="2.6" ${fo()}/><circle cx="11.4" cy="14.2" r="1" fill="${c}"/><circle cx="28.6" cy="14.2" r="1" fill="${c}"/><rect x="14" y="16.2" width="12" height="13" ${fo()}/><path ${st(1.4, c)} d="M17.5 18v9.4M20 18v9.4M22.5 18v9.4"/><rect x="11" y="29.6" width="18" height="3.6" rx="1.2" ${fo()}/>`],
    // Tresortür
    ['#1E40AF', (c) => {
      const sp = [0, 90, 180, 270].map((a) => { const [x1, y1] = pt(20, 20, 4.4, a + 45), [x2, y2] = pt(20, 20, 6.8, a + 45); return `M${x1} ${y1}L${x2} ${y2}`; }).join('');
      return `<rect x="7" y="7" width="26" height="24" rx="4" ${fo()}/><rect x="10" y="31" width="5" height="2.6" rx="1" ${fo()}/><rect x="25" y="31" width="5" height="2.6" rx="1" ${fo()}/><circle cx="20" cy="19" r="7.6" fill="${c}"/><circle cx="20" cy="19" r="4" ${st(2)}/><g transform="translate(0 -1)"><path ${st(2)} d="${sp}"/></g><path ${st(2.2, c)} d="M9.5 12.5v3M9.5 22.5v3"/>`;
    }],
    // Münzstapel
    ['#172554', (c) => {
      const coin = (x, y, o) => `<path ${fo(W, o * 0.72)} d="M${x - 10} ${y}v3.4c0 1.9 4.5 3.4 10 3.4s10-1.5 10-3.4V${y}z"/><ellipse cx="${x}" cy="${y}" rx="10" ry="3.4" ${fo(W, o)} stroke="${c}" stroke-width="1.2"/>`;
      return `${coin(19, 27, 1)}${coin(21, 20.5, 1)}${coin(19.5, 14, 1)}<ellipse cx="19.5" cy="14" rx="5.6" ry="1.8" ${st(1.3, c)}/>`;
    }],
    // Schild mit Haken
    ['#1D4ED8', (c) => `<path ${fo()} d="M20 6 31 10v8.6c0 7-4.7 12.3-11 14.4-6.3-2.1-11-7.4-11-14.4V10z"/><path ${st(3.2, c)} d="M14.6 19.4l3.8 3.8 7-7.2"/>`],
    // Schlüssel
    ['#0C4A6E', () => `<circle cx="13.5" cy="13.5" r="5.6" ${st(3.4)}/><path ${st(3.4)} d="M17.5 17.5l14 14"/><path ${st(3)} d="M25.2 25.2l3.2-3.2M29.4 29.4l2.6-2.6"/>`],
    // Waage
    ['#2563EB', () => {
      const pan = (x) => `<path ${st(1.6, W, 0.8)} d="M${x} 13.2l-3.8 8.8M${x} 13.2l3.8 8.8"/><path ${fo()} d="M${x - 5} 22h10a5 5 0 0 1-10 0z"/>`;
      return `<path ${st(2.6)} d="M20 10v21M9 13.2h22M14 32.5h12"/><circle cx="20" cy="8.4" r="2.2" ${fo()}/>${pan(9)}${pan(31)}`;
    }],
    // Geldscheine
    ['#1E3A5F', (c) => `<rect x="9.5" y="8" width="25" height="16" rx="2.4" ${fo(W, 0.5)}/><rect x="5.5" y="14" width="25" height="17" rx="2.4" ${fo()}/><circle cx="18" cy="22.5" r="4.4" ${st(2, c)}/><g fill="${c}"><circle cx="9.6" cy="18" r="1.3"/><circle cx="26.4" cy="27" r="1.3"/></g>`],
  ],

  // ---------------------------------------------------------------- Pharma und Biotech: Magenta
  pharma: [
    // Molekül (Ring mit Seitenketten)
    ['#DB2777', () => {
      const ring = poly(17, 21, 8, 6);
      const [tx, ty] = pt(17, 21, 8, 0), [bx, by] = pt(17, 21, 8, 120);
      return `<path ${st(2.6)} d="${ring}"/><circle cx="17" cy="21" r="3.8" ${st(1.8, W, 0.65)}/><path ${st(2.4)} d="M${tx} ${ty}V8.6M${bx} ${by}L30 28.6"/><circle cx="${tx}" cy="7.6" r="3" ${fo()}/><circle cx="31" cy="29.2" r="3.2" ${fo()}/>`;
    }],
    // zwei Tabletten mit Bruchkerbe
    ['#BE185D', (c) => `<circle cx="14.5" cy="15" r="7.6" ${fo()}/><path ${st(2, c)} d="M9.5 20 19.5 10"/><circle cx="26" cy="26" r="6.6" ${fo(W, 0.78)}/><path ${st(2, c)} d="M21.6 26h8.8"/>`],
    // Spritze
    ['#C026D3', (c) => `<g transform="rotate(45 20 20)"><path ${st(2.4)} d="M20 10V5M16 5h8M13.5 10h13"/><rect x="16" y="10" width="8" height="15.5" rx="1.6" ${fo()}/><path ${st(1.4, c)} d="M16 14.5h4M16 18h4M16 21.5h4"/><path ${st(1.8)} d="M20 25.5v8.5"/></g>`],
    // Mörser mit Stößel
    ['#A21CAF', () => `<path ${st(4.4)} d="M21.5 17.5l8.2-10"/><path ${fo()} d="M8 18h24c0 6.6-5.4 12-12 12S8 24.6 8 18z"/><path ${st(3)} d="M14.5 33h11"/>`],
    // Pipette mit Tropfen
    ['#9D174D', () => `<g transform="rotate(30 20 18)"><path ${fo()} d="M16.5 11V8a3.5 3.5 0 0 1 7 0v3z"/><rect x="14.5" y="11" width="11" height="3" rx="1.2" ${fo()}/><path ${fo(W, 0.8)} d="M17.5 14h5v6.5L20 24l-2.5-3.5z"/></g><path ${fo()} d="${drop(16.6, 26, 3)}"/>`],
    // Zellteilung
    ['#86198F', () => `<circle cx="14.5" cy="20" r="8.6" ${st(2.6)}/><circle cx="25.5" cy="20" r="8.6" ${st(2.6, W, 0.7)}/><circle cx="13" cy="19" r="3.2" ${fo()}/><circle cx="27" cy="21" r="3.2" ${fo(W, 0.8)}/>`],
    // Blatt mit Kreuz
    ['#D6336C', (c) => `<path ${fo()} d="M8 32C8 18.5 15 9 32 8c0 16-8.5 24-24 24z"/><path ${st(3, c)} d="M20.5 15.5v9M16 20h9"/>`],
  ],

  // ---------------------------------------------------------------- Konsum: Orange und Koralle
  consumer: [
    // Einkaufswagen
    ['#EA580C', () => `<path ${fo(W, 0.4)} d="M11.2 13h20l-3.2 10.5H13.6z"/><path ${st(2.8)} d="M5.5 9h4l3.4 14.5h15.4l3.2-10.5H11.2"/><circle cx="14.5" cy="29" r="2.8" ${fo()}/><circle cx="26.5" cy="29" r="2.8" ${fo()}/>`],
    // Kaffeetasse mit Dampf
    ['#C2410C', () => `<path ${fo()} d="M9 16h18v7a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z"/><path ${st(2.6)} d="M27 18.5h1.5a3.5 3.5 0 0 1 0 7H27M7 34h24"/><path ${st(2, W, 0.7)} d="M14 12.5c-1.5-1.5 1.5-3 0-4.5M19 12.5c-1.5-1.5 1.5-3 0-4.5M24 12.5c-1.5-1.5 1.5-3 0-4.5"/>`],
    // Geschenk mit Schleife
    ['#E4572E', (c) => `<rect x="7" y="13.5" width="26" height="6" rx="1.4" ${fo()}/><rect x="9" y="20.5" width="22" height="12.5" rx="1.4" ${fo(W, 0.85)}/><rect x="18.3" y="13.5" width="3.4" height="19.5" fill="${c}"/><path ${st(2.6)} d="M20 13c-2-4.5-7.5-5.2-7.5-2.2S16.5 13 20 13s7.5.8 7.5-2.2S22 8.5 20 13z"/>`],
    // Preisschild (helle Platte)
    ['#FB923C', (c) => {
      const d = '#431407';
      return `<path fill="${d}" d="M8 10.5V18l13.5 13.5a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8L18 8h-7.5A2.5 2.5 0 0 0 8 10.5z"/><circle cx="13" cy="13" r="2.1" fill="${c}"/><path ${st(1.8, d, 0.7)} d="M11.6 11.6C9 9 7.5 7 9.2 5.4"/>`;
    }, true],
    // Kleiderbügel
    ['#F2683C', () => `<path ${st(2.4)} d="M20 15v-2a3 3 0 1 0-3-3"/><path ${st(2.8)} d="M20 15 6.2 25.6a1.6 1.6 0 0 0 1 2.9h25.6a1.6 1.6 0 0 0 1-2.9z"/>`],
    // Schere
    ['#DD5A12', (c) => `<path ${st(3)} d="M15 23.5 25.5 7M25 23.5 14.5 7"/><circle cx="12" cy="27.4" r="4.6" ${st(2.8)}/><circle cx="28" cy="27.4" r="4.6" ${st(2.8)}/><circle cx="20" cy="15.6" r="1.9" ${fo()}/><circle cx="20" cy="15.6" r=".8" fill="${c}"/>`],
    // Apfel
    ['#F97316', () => `<path ${fo()} d="M20 13.5c-2-1.5-4-2-6-2-4 0-6.5 3.6-6.5 8 0 6 4 13 8 13 1.6 0 2.6-.8 4.5-.8s2.9.8 4.5.8c4 0 8-7 8-13 0-4.4-2.5-8-6.5-8-2 0-4 .5-6 2z"/><path ${fo()} d="M21.2 11.2c0-3 2-5.2 5.2-5.6 0 3-2 5.2-5.2 5.6z"/><path ${st(1.8)} d="M20 13.5c0-2 .3-3.5 1-5"/>`],
  ],

  // ---------------------------------------------------------------- Industrie: warmes Grau
  industry: [
    // Fabrik mit Schornstein
    ['#57534E', (c) => `<path ${fo()} d="M6 33V19.5l7 4.5v-4.5l7 4.5v-4.5l7 4.5V9h5v24z"/><path ${st(2, c)} d="M10 28.5h3M17 28.5h3M24 28.5h3"/><circle cx="29.5" cy="5.6" r="1.8" ${fo(W, 0.55)}/>`],
    // Schraubenschlüssel
    ['#44403C', (c) => `<g transform="rotate(45 20 20)"><circle cx="20" cy="12" r="6.6" ${fo()}/><rect x="17.6" y="3.5" width="4.8" height="8.6" rx=".8" fill="${c}"/><rect x="17.5" y="15" width="5" height="19" rx="2.5" ${fo()}/><circle cx="20" cy="30.6" r="1.3" fill="${c}"/></g>`],
    // Sechskantmutter
    ['#78716C', (c) => `<path ${fo()} d="${poly(20, 20, 13, 6, 30)}"/><circle cx="20" cy="20" r="5.4" fill="${c}"/><circle cx="20" cy="20" r="8.6" ${st(1.4, c, 0.45)}/>`],
    // Turmdrehkran
    ['#292524', () => `<path ${st(2.6)} d="M7 10.5h27M13 10.5V33M9 33h8"/><path ${st(1.4, W, 0.7)} d="M13 6 33 10.5M13 6 7.5 10.5M13 14l3 3-3 3 3 3-3 3 3 3"/><path ${st(1.6)} d="M28.5 10.5V20"/><rect x="5.5" y="10.5" width="4" height="4" rx=".8" ${fo()}/><rect x="25.5" y="20" width="6" height="5" rx="1" ${fo()}/>`],
    // zwei Zahnräder
    ['#5C534A', () => `<path ${fo()} fill-rule="evenodd" d="${gear(16, 23, 10.5, 8, 9, 3.2)}"/><path ${fo(W, 0.72)} fill-rule="evenodd" d="${gear(28.5, 11.5, 6.6, 5, 7, 1.9, 12)}"/>`],
    // Kugellager
    ['#6B6358', () => `<circle cx="20" cy="20" r="13.2" ${st(3.2)}/><circle cx="20" cy="20" r="4.6" ${st(3.2)}/>${Array.from({ length: 8 }, (_, i) => { const [x, y] = pt(20, 20, 8.9, i * 45 + 22.5); return `<circle cx="${x}" cy="${y}" r="2.2" ${fo(W, i % 2 ? 0.75 : 1)}/>`; }).join('')}`],
    // Förderband mit Kisten
    ['#3F3A36', () => `<rect x="9" y="13" width="9.5" height="9.5" rx="1.2" ${fo()}/><rect x="21" y="16" width="8" height="6.5" rx="1.2" ${fo(W, 0.72)}/><rect x="5" y="24.5" width="30" height="7" rx="3.5" ${st(2.4)}/><g ${fo()}><circle cx="9.5" cy="28" r="1.5"/><circle cx="20" cy="28" r="1.5"/><circle cx="30.5" cy="28" r="1.5"/></g><path ${st(2.2, W, 0.6)} d="M24 9h8M29 6l3 3-3 3"/>`],
  ],

  // ---------------------------------------------------------------- Verteidigung: Oliv
  defense: [
    // Radarschirm
    ['#4D5B2E', () => `<circle cx="20" cy="20" r="12.6" ${st(2.2, W, 0.5)}/><circle cx="20" cy="20" r="7.4" ${st(1.6, W, 0.45)}/><path ${fo(W, 0.32)} d="M20 20V7.4a12.6 12.6 0 0 1 10.9 6.3z"/><path ${st(2.6)} d="M20 20l10.9-6.3"/><circle cx="20" cy="20" r="2.2" ${fo()}/><circle cx="26" cy="25" r="2" ${fo()}/>`],
    // Satellit
    ['#3F4A26', (c) => `<g transform="rotate(-35 20 20)"><rect x="4.5" y="15.5" width="9.5" height="9" rx=".8" ${fo(W, 0.85)}/><rect x="26" y="15.5" width="9.5" height="9" rx=".8" ${fo(W, 0.85)}/><path ${st(1.2, c)} d="M9.25 15.5v9M4.5 20h9.5M30.75 15.5v9M26 20h9.5"/><path ${st(1.8)} d="M14 20h2.5M23.5 20H26"/><rect x="16.5" y="14.5" width="7" height="11" rx="1.4" ${fo()}/><path ${st(2)} d="M20 25.5v3"/><path ${fo()} d="M16.2 29h7.6a3.8 3.8 0 0 1-7.6 0z"/></g>`],
    // geteiltes Schild mit Stern
    ['#556B2F', (c) => `<path ${fo(W, 0.6)} d="M20 6 31.5 10v8.5c0 7.2-4.8 12.6-11.5 14.8-6.7-2.2-11.5-7.6-11.5-14.8V10z"/><path ${fo()} d="M20 6v27.3c-6.7-2.2-11.5-7.6-11.5-14.8V10z"/><path fill="${c}" d="${star(20, 18.4, 6.4)}"/>`],
    // Dienstgrad-Winkel
    ['#5A5A3C', () => `<path ${st(3.6)} d="M9.5 16.5 20 9l10.5 7.5"/><path ${st(3.6, W, 0.78)} d="M9.5 23.5 20 16l10.5 7.5"/><path ${st(3.6, W, 0.55)} d="M9.5 30.5 20 23l10.5 7.5"/>`],
    // Kokarde mit Stern
    ['#364026', (c) => `<circle cx="20" cy="20" r="13" ${fo()}/><circle cx="20" cy="20" r="9.2" fill="${c}"/><path ${fo()} d="${star(20, 20.6, 7)}"/>`],
    // Fadenkreuz
    ['#6B7240', () => `<circle cx="20" cy="20" r="11" ${st(2.8)}/><path ${st(2.8)} d="M20 5v7.5M20 27.5V35M5 20h7.5M27.5 20H35"/><circle cx="20" cy="20" r="2.4" ${fo()}/>`],
    // Vorhängeschloss
    ['#2F3A22', (c) => `<path ${st(3.2)} d="M14 18v-4a6 6 0 0 1 12 0v4"/><rect x="9.5" y="17.5" width="21" height="15.5" rx="3" ${fo()}/><circle cx="20" cy="23.6" r="2.3" fill="${c}"/><path ${st(2.4, c)} d="M20 25v3.6"/>`],
  ],

  // ---------------------------------------------------------------- Immobilien: Ziegel und Ocker
  realestate: [
    // Schlüssel mit Haus als Griff
    ['#9A3412', (c) => `<path ${fo()} d="M5.5 18 12 12l6.5 6v8.5h-13z"/><circle cx="12" cy="20.6" r="2" fill="${c}"/><path ${st(3.2)} d="M18.5 21.5H34"/><path ${st(3)} d="M28.5 21.5v4.5M33 21.5v3.5"/>`],
    // Fassade mit Fenstern
    ['#A16207', (c) => {
      const win = [];
      for (const y of [10.5, 15.5, 20.5]) for (const x of [13.3, 18.3, 23.3]) win.push(`<rect x="${x}" y="${y}" width="3.4" height="3.4" rx=".6"/>`);
      return `<rect x="10" y="7" width="20" height="26" rx="1.6" ${fo()}/><g fill="${c}">${win.join('')}<rect x="17.5" y="26" width="5" height="7" rx=".8"/></g>`;
    }],
    // Treppengiebel
    ['#78350F', (c) => `<path ${fo()} d="M9 33V17h2.5v-3.5H14V10h2.5V6.5h7V10H26v3.5h2.5V17H31v16z"/><g fill="${c}"><path d="M17.5 33v-5.5a2.5 2.5 0 0 1 5 0V33z"/><rect x="12.5" y="20.5" width="3.2" height="3.6" rx=".5"/><rect x="24.3" y="20.5" width="3.2" height="3.6" rx=".5"/><circle cx="20" cy="14.2" r="1.9"/></g>`],
    // Rundbogentür
    ['#B45309', (c) => `<path ${st(2.8)} d="M10 33V17a10 10 0 0 1 20 0v16M6.5 33.5h27"/><path ${fo()} d="M14 33V17.5a6 6 0 0 1 12 0V33z"/><circle cx="22.8" cy="25" r="1.3" fill="${c}"/>`],
    // Grundriss
    ['#854D0E', () => `<rect x="7" y="8" width="26" height="24" rx="1.2" ${st(2.8)}/><path ${st(2.4)} d="M7 19.5h8M20 8v7M20 23v9M25 19.5h8"/><path ${st(1.4, W, 0.6)} d="M15 19.5a5 5 0 0 1 5-5"/>`],
    // Standortnadel mit Haus
    ['#7C2D12', (c) => `<path ${fo()} d="M20 34s-10.5-9.6-10.5-17.5a10.5 10.5 0 0 1 21 0C30.5 24.4 20 34 20 34z"/><path fill="${c}" d="M14.5 17.5 20 12.5l5.5 5v6h-11z"/><rect x="18.6" y="19.6" width="2.8" height="3.9" ${fo()}/>`],
    // Stadtsilhouette
    ['#A0522D', (c) => `<path ${fo(W, 0.7)} d="M6 33V19l4.5-4.5L15 19v14z"/><path ${fo()} d="M16 33V12a4 4 0 0 1 8 0v21z"/><path ${fo(W, 0.85)} d="M25 33V16h9v17z"/><path ${st(1.8, W, 0.85)} d="M29.5 16v-5"/><path ${st(1.4, c)} d="M18.6 15v15M21.4 15v15"/>`],
  ],

  // ---------------------------------------------------------------- Versorger: Cyan und Himmelblau
  utilities: [
    // Wasserhahn mit Tropfen
    ['#0891B2', () => `<path ${st(4)} d="M7.5 14H20a6 6 0 0 1 6 6v2"/><path ${st(2.8)} d="M14 14V8.5M10.5 8.5h7M5.5 10.5v7"/><path ${fo()} d="${drop(26, 25.5, 3.2)}"/>`],
    // Strommast
    ['#0E7490', () => `<path ${st(2.4)} d="M13.5 33 18.6 7.5h2.8L26.5 33M8.5 13h23M10.5 19.5h19"/><path ${st(1.5, W, 0.75)} d="M16.8 19.5l7.2 7M23.2 19.5l-7.2 7M15.4 26.5h9.2"/><g ${fo()}><circle cx="8.5" cy="15.6" r="1.6"/><circle cx="31.5" cy="15.6" r="1.6"/><circle cx="10.5" cy="22.1" r="1.6"/><circle cx="29.5" cy="22.1" r="1.6"/></g>`],
    // Glühbirne
    ['#0369A1', (c) => `<circle cx="20" cy="15.5" r="9" ${fo()}/><rect x="16" y="20" width="8" height="7" rx="1.2" ${fo()}/><path ${st(1.8, c)} d="M17.2 15.5l2.8 3 2.8-3M20 18.5v5"/><path ${st(2.4)} d="M16 30h8M17.6 33.4h4.8"/>`],
    // Heizkörper
    ['#0284C7', () => {
      const fins = [7, 12.4, 17.8, 23.2, 28.6].map((x) => `<rect x="${x}" y="10" width="4.4" height="19" rx="2.2" ${fo()}/>`).join('');
      return `<path ${st(2, W, 0.55)} d="M5 14h30M5 25h30"/>${fins}<path ${st(2.2, W, 0.7)} d="M9.2 29v3.4M30.8 29v3.4"/>`;
    }],
    // Steckdose
    ['#155E75', (c) => `<circle cx="20" cy="20" r="12.6" ${fo()}/><circle cx="20" cy="20" r="8.4" ${st(1.6, c, 0.55)}/><circle cx="16" cy="20" r="2.1" fill="${c}"/><circle cx="24" cy="20" r="2.1" fill="${c}"/><g fill="${c}"><rect x="18.2" y="9.8" width="3.6" height="2.4" rx=".8"/><rect x="18.2" y="27.8" width="3.6" height="2.4" rx=".8"/></g>`],
    // Wasserturm
    ['#0E87A8', () => `<path ${fo()} d="M10.5 11.5 20 6l9.5 5.5z"/><rect x="11" y="12.2" width="18" height="8" rx="1.4" ${fo(W, 0.9)}/><path ${st(2.4)} d="M14.5 20.2 12 33M25.5 20.2 28 33M20 20.2V33"/><path ${st(1.6, W, 0.75)} d="M13.2 26.6h13.6"/>`],
    // Kreislauf
    ['#0B6E99', () => `<path ${st(3)} d="M29.2 17.5A9.6 9.6 0 0 0 12.4 13.4"/><path ${fo()} d="M8.6 10.2l1.6 7.4 6.2-3.8z"/><path ${st(3)} d="M10.8 22.5a9.6 9.6 0 0 0 16.8 4.1"/><path ${fo()} d="M31.4 29.8l-1.6-7.4-6.2 3.8z"/><path ${fo(W, 0.75)} d="${drop(20, 15.2, 2.7)}"/>`],
  ],

  // ---------------------------------------------------------------- Telekommunikation: Violett
  telecom: [
    // Funkwellen
    ['#7C3AED', () => {
      const arc = (r) => { const [x1, y1] = pt(20, 28, r, -42), [x2, y2] = pt(20, 28, r, 42); return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`; };
      return `<path ${st(3.2, W, 0.5)} d="${arc(17)}"/><path ${st(3.2, W, 0.75)} d="${arc(11.5)}"/><path ${st(3.2)} d="${arc(6)}"/><circle cx="20" cy="28" r="2.8" ${fo()}/>`;
    }],
    // Satellitenschüssel
    ['#6D28D9', () => `<path ${fo()} d="M8 14 26 32A13 13 0 0 1 8 14z"/><path ${st(2.2)} d="M17 23l8-8"/><circle cx="26" cy="14" r="2.4" ${fo()}/><path ${st(2, W, 0.7)} d="M28.6 8.6a5.4 5.4 0 0 1 2.8 2.8M29.6 4.6a9.6 9.6 0 0 1 5.8 5.8"/>`],
    // Sprechblase
    ['#9333EA', (c) => `<path ${fo()} d="M9 8.5h22a3 3 0 0 1 3 3v12.5a3 3 0 0 1-3 3H18.5L12 32.5V27H9a3 3 0 0 1-3-3V11.5a3 3 0 0 1 3-3z"/><g fill="${c}"><circle cx="14" cy="17.8" r="2"/><circle cx="20" cy="17.8" r="2"/><circle cx="26" cy="17.8" r="2"/></g>`],
    // Smartphone
    ['#7E22CE', (c) => `<rect x="12" y="5.5" width="16" height="29" rx="3.6" ${fo()}/><rect x="14.4" y="9.4" width="11.2" height="19" rx="1.2" fill="${c}"/><path ${st(1.6, W, 0.85)} d="M17 14h6M17 18h6M17 22h3.5"/><circle cx="20" cy="31.4" r="1.2" fill="${c}"/>`],
    // Signalbalken
    ['#5B21B6', () => [[8, 6, 0.5], [15, 11, 0.68], [22, 16, 0.84], [29, 22, 1]].map(([x, h, o]) => `<rect x="${x - 2.4}" y="${32 - h}" width="4.8" height="${h}" rx="1.4" ${fo(W, o)}/>`).join('')],
    // Globus
    ['#8B5CF6', () => `<circle cx="20" cy="20" r="12.6" ${st(2.6)}/><ellipse cx="20" cy="20" rx="5.4" ry="12.6" ${st(2)}/><path ${st(2)} d="M7.4 20h25.2"/><path ${st(1.6, W, 0.7)} d="M9.4 13.4h21.2M9.4 26.6h21.2"/>`],
    // Telefonhörer
    ['#581C87', () => `<path ${fo()} d="M12.4 7.6c1-.6 2.3-.3 2.9.7l2.6 4.3c.6 1 .3 2.3-.7 2.9l-1.8 1.1c1 3 3.3 5.9 6.5 7.6l1.4-1.6c.8-.9 2.1-1 3-.3l3.9 3.1c.9.7 1.1 2 .4 3l-1.7 2.3c-1 1.4-2.8 2-4.4 1.5C16 29.2 10.5 23 8.7 14.1c-.3-1.6.4-3.3 1.8-4.1z"/><path ${st(2.2, W, 0.7)} d="M23.5 7.5a9 9 0 0 1 9 9M23.5 12.5a4 4 0 0 1 4 4"/>`],
  ],

  // ---------------------------------------------------------------- Logistik: Petrol
  logistics: [
    // Lastwagen
    ['#0F766E', (c) => {
      const wheel = (x) => `<circle cx="${x}" cy="27" r="4.2" fill="${c}"/><circle cx="${x}" cy="27" r="2.9" ${fo()}/>`;
      return `<rect x="4.5" y="10" width="19" height="15" rx="1.6" ${fo()}/><path ${fo(W, 0.85)} d="M24.5 14h5.6l4.4 5.5V25h-10z"/><path fill="${c}" d="M26.4 16h3l2.5 3.3h-5.5z"/>${wheel(11)}${wheel(29)}`;
    }],
    // Kisten auf Palette
    ['#0D9488', (c) => `<rect x="7.5" y="18" width="12" height="11" rx="1.2" ${fo()}/><rect x="20.5" y="18" width="12" height="11" rx="1.2" ${fo(W, 0.82)}/><rect x="13.5" y="7" width="13" height="10.5" rx="1.2" ${fo()}/><path ${st(1.6, c)} d="M13.5 18v4M26.5 18v4M20 7v4"/><rect x="6" y="30" width="28" height="3" rx="1" ${fo(W, 0.7)}/>`],
    // Globus mit Umlaufbahn
    ['#115E59', (c) => `<circle cx="20" cy="20" r="8.6" ${fo()}/><ellipse cx="20" cy="20" rx="3.6" ry="8.6" ${st(1.4, c)}/><path ${st(1.4, c)} d="M11.4 20h17.2"/><g transform="rotate(-24 20 20)"><path ${st(2.4)} d="M4.5 20a15.5 6 0 0 0 31 0"/><path ${fo()} d="M35.5 15.6l3 4.8h-6z"/></g>`],
    // Gabelstapler
    ['#134E4A', (c) => `<path ${st(2.6)} d="M28 8v24.5h7.5"/><rect x="29.6" y="20" width="6.4" height="9.5" rx="1" ${fo(W, 0.8)}/><path ${st(2.2)} d="M10 19v-7h6l2.4 7"/><path ${fo()} d="M7.5 19H19l2.5 4.5h4.5v8H7.5z"/><circle cx="12" cy="32" r="3.4" ${fo()} stroke="${c}" stroke-width="1.6"/><circle cx="22.5" cy="32" r="3.4" ${fo()} stroke="${c}" stroke-width="1.6"/>`],
    // Zug von vorn
    ['#0E7C7B', (c) => `<path ${fo()} d="M12.5 7h15a3.5 3.5 0 0 1 3.5 3.5V25a3.5 3.5 0 0 1-3.5 3.5h-15A3.5 3.5 0 0 1 9 25V10.5A3.5 3.5 0 0 1 12.5 7z"/><rect x="12.5" y="10.5" width="15" height="7.5" rx="1.6" fill="${c}"/><circle cx="14" cy="23.5" r="1.8" fill="${c}"/><circle cx="26" cy="23.5" r="1.8" fill="${c}"/><path ${st(2.4)} d="M13.5 28.5 10 34M26.5 28.5 30 34"/>`],
    // Route zwischen zwei Standorten
    ['#1F7A70', (c) => {
      const pin = (x, y, r, o) => `<path ${fo(W, o)} d="M${x} ${f2(y + r * 2.1)}L${f2(x - r * 0.86)} ${f2(y + r * 0.6)}A${r} ${r} 0 1 1 ${f2(x + r * 0.86)} ${f2(y + r * 0.6)}z"/><circle cx="${x}" cy="${y}" r="${f2(r * 0.4)}" fill="${c}"/>`;
      return `<path ${st(2.4, W, 0.75)} stroke-dasharray="0.1 4.4" d="M11 21c0 7 7 11 14 11"/>${pin(11, 10, 4.4, 0.8)}${pin(28, 17, 5.2, 1)}`;
    }],
    // Eilsendung: Uhr mit Tempo
    ['#14B8A6', () => {
      const d = '#042F2E';
      return `<circle cx="20" cy="20" r="10" ${st(2.8, d)}/><path ${st(2.4, d)} d="M20 14v6l4 2.5"/><path ${st(2.4, d, 0.7)} d="M3.5 15h3.5M2.5 20h4.5M3.5 25h3.5"/><path ${st(2.8, d)} d="M32 15l4 5-4 5"/>`;
    }, true],
  ],

  // ---------------------------------------------------------------- Medien: Karmin und Rose
  media: [
    // Filmklappe
    ['#E11D48', (c) => `<rect x="7" y="17" width="26" height="16" rx="2" ${fo()}/><path ${st(1.6, c, 0.6)} d="M11 24.5h18M11 28.5h11"/><g transform="rotate(-12 7 15.5)"><rect x="7" y="10" width="26" height="5.2" rx="1.2" ${fo()}/><path ${st(2.2, c)} d="M12.5 10.6l-2 4M18.5 10.6l-2 4M24.5 10.6l-2 4M30.5 10.6l-2 4"/></g>`],
    // Mikrofon
    ['#BE123C', (c) => `<rect x="15" y="6" width="10" height="16" rx="5" ${fo()}/><path ${st(1.4, c)} d="M17 11h6M17 14.5h6"/><path ${st(2.6)} d="M11 18.5a9 9 0 0 0 18 0M20 27.5v5M15 33h10"/>`],
    // Kopfhörer
    ['#9F1239', () => `<path ${st(3.2)} d="M8.5 24v-4a11.5 11.5 0 0 1 23 0v4"/><rect x="6" y="21" width="7.5" height="11.5" rx="3" ${fo()}/><rect x="26.5" y="21" width="7.5" height="11.5" rx="3" ${fo()}/>`],
    // Zeitung
    ['#C81E3A', (c) => `<path ${st(2.4, W, 0.75)} d="M29 14h3v15a3 3 0 0 1-3 3"/><path ${fo()} d="M8 9h21v19a4 4 0 0 1-4 4H11a3 3 0 0 1-3-3z"/><path ${st(2.6, c)} d="M11.5 13.5h14"/><rect x="11.5" y="17" width="6" height="6" rx=".8" fill="${c}" fill-opacity=".75"/><path ${st(1.6, c, 0.6)} d="M20.5 18h5M20.5 22h5M11.5 27h14"/>`],
    // Kamera
    ['#DB2742', (c) => `<path ${fo()} d="M14 12.5l2-3.5h8l2 3.5z"/><rect x="6" y="12" width="28" height="19" rx="3.5" ${fo()}/><circle cx="20" cy="21.5" r="6.4" fill="${c}"/><circle cx="20" cy="21.5" r="3.8" ${st(2, W, 0.85)}/><circle cx="29.5" cy="16" r="1.3" fill="${c}"/>`],
    // Noten
    ['#881337', () => `<ellipse cx="12.8" cy="28.2" rx="4" ry="3" transform="rotate(-20 12.8 28.2)" ${fo()}/><ellipse cx="26.8" cy="25.2" rx="4" ry="3" transform="rotate(-20 26.8 25.2)" ${fo()}/><path ${st(2.6)} d="M16.4 27V11M30.4 24V8"/><path ${fo()} d="M15.1 11 31.7 7.4v4.4l-16.6 3.6z"/>`],
    // Filmrolle
    ['#F43F5E', (c) => {
      const holes = [0, 72, 144, 216, 288].map((a) => { const [x, y] = pt(20, 20, 7.2, a); return `<circle cx="${x}" cy="${y}" r="3"/>`; }).join('');
      return `<path ${st(3, W, 0.7)} d="M20 33h13"/><circle cx="20" cy="20" r="13" ${fo()}/><g fill="${c}">${holes}<circle cx="20" cy="20" r="1.8"/></g>`;
    }],
  ],

  // ---------------------------------------------------------------- Grundstoffe und Chemie: Gelbgrün
  materials: [
    // Kristallgruppe
    ['#4D7C0F', (c) => `<path ${fo(W, 0.65)} d="M11.5 14 15 19l-1.5 13-5-11z"/><path ${fo(W, 0.65)} d="M28.5 14 25 19l1.5 13 5-11z"/><path ${fo()} d="M20 5l5.2 9.5L20 34l-5.2-19.5z"/><path ${st(1.2, c, 0.55)} d="M14.8 14.5h10.4M20 5v29"/>`],
    // Atom
    ['#65A30D', () => `${[0, 60, 120].map((a) => `<ellipse cx="20" cy="20" rx="13" ry="4.8" transform="rotate(${a} 20 20)" ${st(2.2)}/>`).join('')}<circle cx="20" cy="20" r="3.2" ${fo()}/>`],
    // Stahlband-Rolle
    ['#3F6212', (c) => `<rect x="20" y="29.5" width="14.5" height="3.5" rx="1" ${fo(W, 0.8)}/><circle cx="20" cy="20" r="13" ${fo()}/><circle cx="20" cy="20" r="9" ${st(1.4, c, 0.6)}/><circle cx="20" cy="20" r="5.4" ${st(1.4, c, 0.6)}/><circle cx="20" cy="20" r="2.4" fill="${c}"/>`],
    // Polymerkette
    ['#5B7F1A', () => {
      const p = [[7, 25], [13.5, 15], [20, 25], [26.5, 15], [33, 25]];
      return `<path ${st(2.6)} d="M${p.map((x) => x.join(' ')).join('L')}M13.5 15V8.5M26.5 15V8.5"/>${p.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.2" ${fo(W, i % 2 ? 0.75 : 1)}/>`).join('')}<circle cx="13.5" cy="8" r="2.2" ${fo(W, 0.75)}/><circle cx="26.5" cy="8" r="2.2" ${fo(W, 0.75)}/>`;
    }],
    // Spitzhacke
    ['#365314', () => `<g transform="rotate(-38 20 20)"><path ${st(3.4)} d="M7 14.5c7.5-5 18.5-5 26 0"/><path ${st(3.2)} d="M20 11v23"/><rect x="17.2" y="9" width="5.6" height="5" rx="1.2" ${fo()}/></g>`],
    // Waben
    ['#6E8B1E', () => [[14, 25, 1], [26, 25, 0.72], [20, 14.6, 0.86]].map(([x, y, o]) => `<path ${fo(W, o)} d="${poly(x, y, 6.4, 6)}"/>`).join('')],
    // Ziegelmauer (helle Platte)
    ['#84CC16', () => {
      const rows = [[8, [[6, 13.5], [20.5, 13.5]]], [14.2, [[6, 6.5], [13.5, 13], [27.5, 6.5]]], [20.4, [[6, 13.5], [20.5, 13.5]]], [26.6, [[6, 6.5], [13.5, 13], [27.5, 6.5]]]];
      return `<g fill="#1A2E05">${rows.map(([y, bricks]) => bricks.map(([x, w]) => `<rect x="${x}" y="${y}" width="${w}" height="5" rx="1"/>`).join('')).join('')}</g>`;
    }, true],
  ],

  // ---------------------------------------------------------------- Gesundheit: Smaragd
  health: [
    // Stethoskop
    ['#059669', (c) => `<path ${st(2.6)} d="M12 7.5v6.5a6 6 0 0 0 12 0V7.5M18 20v4a6 6 0 0 0 12 0v-2"/><g ${fo()}><circle cx="12" cy="7.2" r="1.9"/><circle cx="24" cy="7.2" r="1.9"/><circle cx="30" cy="19" r="3.6"/></g><circle cx="30" cy="19" r="1.3" fill="${c}"/>`],
    // Herz mit Pulslinie
    ['#047857', (c) => `<path ${fo()} d="M20 32.5S7 25 7 15.8A6.3 6.3 0 0 1 20 12a6.3 6.3 0 0 1 13 3.8C33 25 20 32.5 20 32.5z"/><path ${st(2, c)} d="M9 19.5h5.5l2-3.8 3 7.6 2.4-5.4 1.6 1.6H31"/>`],
    // Kreuz im Rahmen
    ['#16A34A', () => `<rect x="6.5" y="6.5" width="27" height="27" rx="8" ${st(2.4, W, 0.55)}/><path ${fo()} d="M17 10.5h6v6.5h6.5v6H23v6.5h-6V23h-6.5v-6H17z"/>`],
    // Klinik
    ['#15803D', (c) => `<path ${fo()} d="M7.5 33V15h8V8.5h9V15h8v18z"/><path ${st(2, c)} d="M20 10v5.6M17.2 12.8h5.6"/><g fill="${c}"><rect x="10.5" y="19" width="3" height="3" rx=".5"/><rect x="26.5" y="19" width="3" height="3" rx=".5"/><rect x="10.5" y="25" width="3" height="3" rx=".5"/><rect x="26.5" y="25" width="3" height="3" rx=".5"/><rect x="17.5" y="26" width="5" height="7" rx=".8"/></g>`],
    // Pflaster über Kreuz
    ['#065F46', (c) => `<g transform="rotate(45 20 20)"><rect x="5" y="15" width="30" height="10" rx="5" ${fo(W, 0.5)}/></g><g transform="rotate(-45 20 20)"><rect x="5" y="15" width="30" height="10" rx="5" ${fo()}/><rect x="15.5" y="15" width="9" height="10" fill="${c}" fill-opacity=".22"/><g fill="${c}"><circle cx="18" cy="18.2" r=".9"/><circle cx="22" cy="18.2" r=".9"/><circle cx="18" cy="21.8" r=".9"/><circle cx="22" cy="21.8" r=".9"/></g></g>`],
    // Zahn
    ['#0F8A5F', (c) => `<path ${fo()} d="M13 8c-3.5 0-5.5 3-5.5 6.5 0 4 2 6 2.8 9.5.8 3.6 1.2 9 3.7 9 2.3 0 2.5-6.5 6-6.5s3.7 6.5 6 6.5c2.5 0 2.9-5.4 3.7-9 .8-3.5 2.8-5.5 2.8-9.5C32.5 11 30.5 8 27 8c-2.8 0-4.2 1.5-7 1.5S15.8 8 13 8z"/><path ${st(1.6, c, 0.6)} d="M12.2 14c.4-1.7 1.5-2.6 3-2.8"/>`],
    // Auge (helle Platte)
    ['#10B981', () => {
      const d = '#022C22';
      return `<path fill="${d}" d="M4.5 20S10 10.5 20 10.5 35.5 20 35.5 20 30 29.5 20 29.5 4.5 20 4.5 20z"/><circle cx="20" cy="20" r="6" fill="#10B981"/><circle cx="20" cy="20" r="2.6" fill="${d}"/><circle cx="22" cy="17.8" r="1.1" fill="#fff"/>`;
    }, true],
  ],
};

/** Branchen in fester Reihenfolge */
export const POOL_SECTORS = Object.keys(DEF);

/** Alle Pool-Marken: { Schlüssel: [Plattenfarbe, Bildmarke, helle Platte?] } */
export const POOL = {};
/** Schlüssel je Branche (gemeinsame Quelle für Server und Client) */
export const POOL_KEYS = {};
/** Branche einer Pool-Marke */
export const POOL_SECTOR = {};
for (const [sec, list] of Object.entries(DEF)) {
  POOL_KEYS[sec] = list.map(([color, body, light], i) => {
    const key = `p-${sec}-${i + 1}`;
    POOL[key] = [color, body(color), !!light];
    POOL_SECTOR[key] = sec;
    return key;
  });
}
/** Ist das ein Pool-Schlüssel? */
export const isPoolKey = (k) => Object.hasOwn(POOL, String(k ?? ''));

// ---------------------------------------------------------------- Generator: Branchenfarben und Branchensymbole
// Reicht der Pool einer Branche nicht, erzeugt logos.js ein Logo aus Branchenfarbe, Grundform, Monogramm und
// einem kleinen Branchensymbol. Die Farben sind dieselben Familien wie oben.
export const SECTOR_COLORS = Object.fromEntries(Object.entries(DEF).map(([k, list]) => [k, list.filter((x) => !x[2]).map((x) => x[0])]));
/** Kleines Branchensymbol (40er-Raster, weiß; wird verkleinert in eine Ecke gesetzt) */
export const SECTOR_GLYPH = {
  tech: `<path ${st(4.4)} d="M13 11 4 20l9 9M27 11l9 9-9 9"/>`,
  energy: `<path ${fo()} d="M23.5 3 9 23h9l-3 14 16-21h-9.5z"/>`,
  auto: `<circle cx="20" cy="20" r="14" ${st(5)}/><circle cx="20" cy="20" r="4.5" ${fo()}/><path ${st(4.4)} d="M6 18h9M25 18h9M20 25v9"/>`,
  banks: `<path ${fo()} d="M3 15 20 5l17 10z"/><path ${st(4.6)} d="M10 19v11M20 19v11M30 19v11"/><rect x="4" y="32" width="32" height="5" rx="1.6" ${fo()}/>`,
  pharma: `<g transform="rotate(-45 20 20)"><path ${fo()} d="M13 13h7v14h-7a7 7 0 0 1 0-14z"/><path ${fo(W, 0.6)} d="M21.5 13H27a7 7 0 0 1 0 14h-5.5z"/></g>`,
  consumer: `<path ${st(4.2)} d="M13 14v-3a7 7 0 0 1 14 0v3"/><path ${fo()} d="M5.5 14h29l-2 21a3 3 0 0 1-3 2.7H10.5a3 3 0 0 1-3-2.7z"/>`,
  industry: `<path ${fo()} d="M3 37V18l10 6.5V18l10 6.5V18l7 4.5V4h7v33z"/>`,
  defense: `<path ${fo()} d="M20 3 35 8.5v11c0 9.5-6.4 16.5-15 19.5C11.4 36 5 29 5 19.5v-11z"/>`,
  realestate: `<path ${fo()} d="M4 19 20 5l16 14v17H4z"/>`,
  utilities: `<path ${fo()} d="${drop(20, 3, 12)}"/>`,
  telecom: `<path ${st(4.4)} d="M7.5 21a17.5 17.5 0 0 1 25 0M12.5 26.5a10 10 0 0 1 15 0"/><circle cx="20" cy="32" r="4" ${fo()}/>`,
  logistics: `<rect x="2" y="9" width="23" height="19" rx="2" ${fo()}/><path ${fo()} d="M27 14h6l5 6.5V28H27z"/><circle cx="10" cy="32" r="4.5" ${fo()}/><circle cx="30" cy="32" r="4.5" ${fo()}/>`,
  media: `<circle cx="20" cy="20" r="16" ${st(4.4)}/><path ${fo()} d="M15.5 12v16l13-8z"/>`,
  materials: `<path ${fo()} d="M20 3 35 11.5v17L20 37 5 28.5v-17z"/>`,
  health: `<path ${fo()} d="M15 4h10v11h11v10H25v11H15V25H4V15h11z"/>`,
};
