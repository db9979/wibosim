// Illustrierte Bild-Icons (64er-Raster, mehrfarbig, mit dezenten Animationen).
// Alle Motive sind eigens für WiBoSim gezeichnet. Animationen laufen über CSS-Klassen (a-…)
// in style.css und ruhen bei „Bewegung reduzieren“.

let seq = 0;

const lg = (id, a, b, x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const shadow = (rx = 18) => `<ellipse class="art-sh" cx="32" cy="59" rx="${rx}" ry="3"/>`;
/** Funkelnder Stern (vier Zacken) mit Mittelpunkt x,y und Radius r */
const twinkle = (x, y, r, fill, cls = 'a-twinkle', delay = 0) =>
  `<path class="${cls}" style="transform-origin:${x}px ${y}px;animation-delay:${delay}s" fill="${fill}" d="M${x} ${y - r}C${x + r * 0.18} ${y - r * 0.18} ${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y}C${x + r * 0.18} ${y + r * 0.18} ${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r}C${x - r * 0.18} ${y + r * 0.18} ${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y}C${x - r * 0.18} ${y - r * 0.18} ${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}z"/>`;

/** Zahnrad als Pfad */
function gear(cx, cy, ro, ri, teeth) {
  const pts = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [r, o] of [[ri, -0.5], [ro, -0.3], [ro, 0.3], [ri, 0.5]]) {
      const t = a + o * step;
      pts.push(`${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`);
    }
  }
  return `M${pts.join('L')}z`;
}

/** Blätter eines Lorbeerkranzes: zwei Zweige entlang eines Kreises um (32,33), gespiegelt */
function laurelLeaves(fill) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const deg = 118 + i * 22, a = (deg * Math.PI) / 180;
    const x = 32 + 19 * Math.cos(a), y = 33 + 19 * Math.sin(a), rot = deg + 90 - 25;
    for (const [px, r] of [[x, rot], [64 - x, 180 - rot]]) out.push(`<ellipse cx="${px.toFixed(1)}" cy="${y.toFixed(1)}" rx="6.2" ry="2.9" transform="rotate(${r.toFixed(0)} ${px.toFixed(1)} ${y.toFixed(1)})" fill="${fill}"/>`);
  }
  return out.join('');
}

const ART = {
  // Termine: Kalender mit markiertem Tag und laufender Uhr
  calendar: (u) => `<defs>${lg(`${u}b`, '#7b93ff', '#4152d4')}${lg(`${u}t`, '#ff7a85', '#e0384f')}${lg(`${u}c`, '#ffe08a', '#f5b43c')}</defs>
    ${shadow()}
    <rect x="8" y="11" width="44" height="43" rx="9" fill="url(#${u}b)"/>
    <rect x="11.5" y="22" width="37" height="28.5" rx="5" fill="#f5f7ff"/>
    <path d="M8 20a9 9 0 0 1 9-9h26a9 9 0 0 1 9 9v3H8z" fill="url(#${u}t)"/>
    <rect x="18" y="6" width="4.5" height="11" rx="2.25" fill="#e6eaff"/><rect x="37.5" y="6" width="4.5" height="11" rx="2.25" fill="#e6eaff"/>
    <g fill="#cdd5f7">${[27, 34, 41].map((y) => [15.5, 23.5, 31.5, 39.5].map((x) => `<rect x="${x}" y="${y}" width="5.5" height="4.5" rx="1.4"/>`).join('')).join('')}</g>
    <rect class="a-pulse" style="transform-origin:26.25px 36.25px" x="22.5" y="33" width="7.5" height="6.5" rx="2" fill="#ff5a6e"/>
    <circle cx="48" cy="47" r="10" fill="url(#${u}c)" stroke="#1b2147" stroke-width="2.5"/>
    <path d="M48 47v-5.5" stroke="#1b2147" stroke-width="2.4" stroke-linecap="round"/>
    <path class="a-spin" style="transform-origin:48px 47px" d="M48 47h4.5" stroke="#1b2147" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="48" cy="47" r="1.6" fill="#1b2147"/>`,

  // Politik: Parlament mit wehender Fahne
  parliament: (u) => `<defs>${lg(`${u}r`, '#ffe6a6', '#eeb03e')}${lg(`${u}w`, '#ffffff', '#cfd4ea')}</defs>
    ${shadow(24)}
    <path d="M32 4v9" stroke="#8d97bd" stroke-width="1.8" stroke-linecap="round"/>
    <path class="a-wave" style="transform-origin:32px 6px" d="M32.5 4.5h11l-3 3.25 3 3.25h-11z" fill="#2fd39a"/>
    <path d="M21 23a11 11 0 0 1 22 0z" fill="url(#${u}r)"/>
    <rect x="20" y="22" width="24" height="5" rx="1.5" fill="url(#${u}w)"/>
    <rect x="9" y="26.5" width="46" height="6" rx="2" fill="url(#${u}r)"/>
    <g fill="url(#${u}w)">${[12.5, 21, 29.5, 38, 46.5].map((x) => `<rect x="${x}" y="32.5" width="5" height="15" rx="1.2"/>`).join('')}</g>
    <g fill="#b9bfdb" opacity=".7">${[12.5, 21, 29.5, 38, 46.5].map((x) => `<rect x="${x + 3.4}" y="32.5" width="1.6" height="15"/>`).join('')}</g>
    <rect x="7" y="47.5" width="50" height="4.5" rx="1.5" fill="#d7dbef"/>
    <rect x="4" y="52" width="56" height="4.5" rx="1.5" fill="#aeb5d6"/>`,

  // Battles: gekreuzte Schwerter mit Funken
  swords: (u) => {
    const sword = `<path d="M16 29.6h30.5l5.5 2.4-5.5 2.4H16z" fill="url(#${u}s)"/><path d="M16 32h33" stroke="#ffffff" stroke-opacity=".7" stroke-width=".9"/>
      <rect x="13" y="24.5" width="4" height="15" rx="2" fill="url(#${u}g)"/><rect x="5.5" y="30.4" width="8" height="3.2" rx="1.6" fill="#8a4b2a"/><circle cx="5" cy="32" r="2.6" fill="url(#${u}g)"/>`;
    return `<defs>${lg(`${u}bg`, '#ff8a5c', '#d8344f')}${lg(`${u}s`, '#ffffff', '#a9b4cc')}${lg(`${u}g`, '#ffe08a', '#e39a1f')}</defs>
    ${shadow(20)}
    <circle cx="32" cy="31" r="24" fill="url(#${u}bg)"/>
    <circle cx="32" cy="31" r="24" fill="none" stroke="#ffffff" stroke-opacity=".25" stroke-width="2"/>
    <g class="a-clash-l" style="transform-origin:32px 32px"><g transform="rotate(-45 32 32)">${sword}</g></g>
    <g class="a-clash-r" style="transform-origin:32px 32px"><g transform="translate(64 0) scale(-1 1) rotate(-45 32 32)">${sword}</g></g>
    <path class="a-flash" style="transform-origin:32px 21px" d="M32 13l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="#fff6c4"/>`;
  },

  // Clans: Wappenschild mit Krone und Glanz
  clan: (u) => `<defs>${lg(`${u}b`, '#3fe0b2', '#0d8a76')}${lg(`${u}g`, '#ffe48f', '#eda52a')}
      <clipPath id="${u}k"><path d="M32 5 53 12.5v15.5c0 13.5-8.8 22.5-21 28.5C19.8 50.5 11 41.5 11 28V12.5z"/></clipPath></defs>
    ${shadow(16)}
    <path d="M32 5 53 12.5v15.5c0 13.5-8.8 22.5-21 28.5C19.8 50.5 11 41.5 11 28V12.5z" fill="url(#${u}b)"/>
    <path d="M32 10 48.5 16v12.2c0 10.6-6.8 17.8-16.5 22.8-9.7-5-16.5-12.2-16.5-22.8V16z" fill="none" stroke="#ffffff" stroke-opacity=".4" stroke-width="1.6"/>
    <path d="M21 36.5 23.5 23l5.5 5.5L32 20l3 8.5 5.5-5.5L43 36.5z" fill="url(#${u}g)"/>
    <rect x="21" y="36.5" width="22" height="4.5" rx="1.5" fill="#e39a1f"/>
    <circle cx="32" cy="38.75" r="1.4" fill="#d8344f"/><circle cx="25.5" cy="38.75" r="1.1" fill="#ffffff"/><circle cx="38.5" cy="38.75" r="1.1" fill="#ffffff"/>
    <g clip-path="url(#${u}k)"><rect class="a-shine" x="-6" y="0" width="9" height="64" fill="#ffffff" opacity=".35" transform="skewX(-20)"/></g>`,

  // Fortschritt: Pokal mit Stern und Konfetti
  trophy: (u) => `<defs>${lg(`${u}g`, '#ffe9a0', '#e8a321')}${lg(`${u}b`, '#8f6bff', '#5636c9')}</defs>
    ${shadow(15)}
    <g class="a-bob">
      <path d="M20 14h-5.5a6 6 0 0 0 6 10M44 14h5.5a6 6 0 0 1-6 10" fill="none" stroke="#eab036" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M18.5 9h27v11c0 10-6 16-13.5 16S18.5 30 18.5 20z" fill="url(#${u}g)"/>
      <path d="M23 12v8c0 5 2 9 5.5 11" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
      <path d="M32 15.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="#ffffff"/>
      <rect x="29" y="35.5" width="6" height="7" fill="#e39a1f"/>
      <rect x="21" y="42" width="22" height="5" rx="2" fill="url(#${u}g)"/>
      <rect x="17.5" y="47" width="29" height="8" rx="2.5" fill="url(#${u}b)"/>
    </g>
    <rect class="a-twinkle" style="transform-origin:10px 14px;animation-delay:.2s" x="8.5" y="12.5" width="3" height="3" rx=".6" fill="#ff6b8a" transform="rotate(20 10 14)"/>
    <rect class="a-twinkle" style="transform-origin:55px 10px;animation-delay:.9s" x="53.5" y="8.5" width="3" height="3" rx=".6" fill="#4cc9f0" transform="rotate(-15 55 10)"/>
    <circle class="a-twinkle" style="transform-origin:54px 33px;animation-delay:1.5s" cx="54" cy="33" r="1.8" fill="#3ddc97"/>
    ${twinkle(9, 32, 3.5, '#ffd166', 'a-twinkle', 0.6)}`,

  // Freunde: zwei Personen mit Sprechblase (tippt gerade)
  users: (u) => `<defs>${lg(`${u}a`, '#4fd1e8', '#1b8fb8')}${lg(`${u}o`, '#ffb36b', '#f06a3c')}</defs>
    ${shadow(22)}
    <circle cx="41" cy="25" r="7.5" fill="url(#${u}a)"/>
    <path d="M28 51c0-9.5 5.8-15.5 13-15.5S54 41.5 54 51z" fill="url(#${u}a)"/>
    <circle cx="24" cy="29" r="8.5" fill="url(#${u}o)"/>
    <path d="M9 56c0-10.5 6.7-17.5 15-17.5S39 45.5 39 56z" fill="url(#${u}o)"/>
    <circle cx="21" cy="27" r="2.6" fill="#ffffff" opacity=".35"/>
    <g class="a-pop" style="transform-origin:42px 17px">
      <path d="M37 3.5h20a6 6 0 0 1 6 6v3a6 6 0 0 1-6 6H44l-5.5 4.5 1-4.5H37a6 6 0 0 1-6-6v-3a6 6 0 0 1 6-6z" fill="#ffffff"/>
      <circle class="a-dot" cx="40.5" cy="11" r="1.8" fill="#5865f2"/>
      <circle class="a-dot" style="animation-delay:.2s" cx="47" cy="11" r="1.8" fill="#5865f2"/>
      <circle class="a-dot" style="animation-delay:.4s" cx="53.5" cy="11" r="1.8" fill="#5865f2"/>
    </g>`,

  // Nachrichten & Konjunktur: Zeitung mit wachsender Kurve
  news: (u) => `<defs>${lg(`${u}u`, '#4ade80', '#16a34a')}</defs>
    ${shadow(20)}
    <rect x="15" y="8" width="40" height="44" rx="4" fill="#d3dbf0" transform="rotate(6 35 30)"/>
    <rect x="9" y="11" width="40" height="45" rx="4.5" fill="#fbfcff"/>
    <rect x="14" y="16" width="30" height="6" rx="1.8" fill="#26335f"/>
    <rect x="14" y="25" width="30" height="2" rx="1" fill="#cbd2e6"/>
    <rect x="14" y="30.5" width="17" height="15" rx="2.5" fill="#e7f8ee"/>
    <polyline class="a-draw" points="16,42.5 20,38.5 23.5,40.5 27,35 29.5,36" fill="none" stroke="#16a34a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <g fill="#cbd2e6"><rect x="34" y="31" width="10" height="2" rx="1"/><rect x="34" y="35.5" width="10" height="2" rx="1"/><rect x="34" y="40" width="7" height="2" rx="1"/><rect x="14" y="49" width="30" height="2" rx="1"/></g>
    <g class="a-bob" style="animation-delay:.4s"><circle cx="50" cy="47" r="9" fill="url(#${u}u)" stroke="#ffffff" stroke-width="2"/>
    <path d="M50 51.5v-9M46 46.5l4-4 4 4" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>`,

  // Handbuch: aufgeschlagenes Buch, eine Seite blättert
  book: (u) => `<defs>${lg(`${u}c`, '#9b7bff', '#5b3fd6')}${lg(`${u}l`, '#ffe08a', '#f5b43c')}</defs>
    ${shadow(22)}
    <path d="M6 16h3.5v32c8.5-1.3 16-.2 22.5 4 6.5-4.2 14-5.3 22.5-4V16H58v36.5c-9-1.3-17.5 0-26 4.5-8.5-4.5-17-5.8-26-4.5z" fill="url(#${u}c)"/>
    <path d="M32 18c-6.3-4.2-13.3-5.3-20-4.3v32.5c7-1 13.8.2 20 4.3z" fill="#fff7e6"/>
    <path d="M32 18c6.3-4.2 13.3-5.3 20-4.3v32.5c-7-1-13.8.2-20 4.3z" fill="#fffdf6"/>
    <g stroke="#e3d6b8" stroke-width="1.6" stroke-linecap="round"><path d="M16 21.5c3.5-.4 7 0 10.5 1.4M16 27c3.5-.4 7 0 10.5 1.4M16 32.5c3.5-.4 7 0 10.5 1.4M16 38c3.5-.4 7 0 7.5.6"/></g>
    <path class="a-flip" style="transform-origin:32px 32px" d="M32 18c6.3-4.2 13.3-5.3 20-4.3v32.5c-7-1-13.8.2-20 4.3z" fill="#f1eaff" stroke="#d9ccff" stroke-width=".8"/>
    <g class="a-glow" style="transform-origin:46px 8px"><circle cx="46" cy="8" r="5.5" fill="url(#${u}l)"/><rect x="43.6" y="13" width="4.8" height="3.2" rx="1" fill="#8d97bd"/></g>`,

  // Posteingang: Ablage, in die ein Brief fällt
  inbox: (u) => `<defs>${lg(`${u}b`, '#6aa8ff', '#2f63d8')}${lg(`${u}f`, '#8fc0ff', '#4a7ff0')}</defs>
    ${shadow(22)}
    <path d="M7 34 14.5 17h35L57 34v14.5a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6z" fill="url(#${u}b)"/>
    <g class="a-drop"><rect x="17" y="12" width="30" height="21" rx="2.5" fill="#ffffff"/>
      <path d="M17.5 13.5 32 23.5l14.5-10" fill="none" stroke="#c4cbea" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="42" cy="28" r="2.4" fill="#ff5a6e"/></g>
    <path d="M7 34h14.5l3 5.5h15l3-5.5H57v14.5a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6z" fill="url(#${u}f)"/>
    <path d="M7 34h14.5l3 5.5h15l3-5.5H57" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.6" stroke-linejoin="round"/>`,

  // Einstellungen: zwei ineinandergreifende Zahnräder
  gear: (u) => `<defs>${lg(`${u}a`, '#b9c8ec', '#5d72a6')}${lg(`${u}o`, '#ffc46b', '#ec7a2c')}</defs>
    ${shadow(20)}
    <g class="a-spin-slow" style="transform-origin:26px 28px"><path d="${gear(26, 28, 18, 14, 10)}" fill="url(#${u}a)"/><circle cx="26" cy="28" r="6" fill="#1d2448"/><circle cx="26" cy="28" r="9.5" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.5"/></g>
    <g class="a-spin-rev" style="transform-origin:46px 45px"><path d="${gear(46, 45, 11.5, 8.5, 8)}" fill="url(#${u}o)"/><circle cx="46" cy="45" r="3.6" fill="#1d2448"/></g>`,

  // Einführung: Doktorhut mit schwingender Quaste
  cap: (u) => `<defs>${lg(`${u}t`, '#4a5590', '#232a55')}${lg(`${u}g`, '#ffe08a', '#e8a321')}</defs>
    ${shadow(18)}
    <path d="M17 30v10c0 4.5 6.7 8 15 8s15-3.5 15-8V30l-15 7z" fill="#1c2247"/>
    <path d="M32 11 59 23.5 32 36 5 23.5z" fill="url(#${u}t)"/>
    <path d="M32 11 59 23.5 32 36" fill="none" stroke="#ffffff" stroke-opacity=".25" stroke-width="1.4"/>
    <g class="a-swing" style="transform-origin:32px 23.5px">
      <path d="M32 23.5 49 27v13" fill="none" stroke="url(#${u}g)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M46.5 39.5h5l1.5 8h-8z" fill="url(#${u}g)"/>
    </g>
    <circle cx="32" cy="23.5" r="2.6" fill="url(#${u}g)"/>`,

  // Abmelden: Tür mit Pfeil nach draußen
  logout: (u) => `<defs>${lg(`${u}d`, '#ff9a8a', '#d9425a')}</defs>
    ${shadow(18)}
    <rect x="10" y="7" width="30" height="49" rx="4" fill="#3d4670"/>
    <path d="M13 10h24v43H13z" fill="url(#${u}d)"/>
    <path d="M13 10l14 4v43l-14-4z" fill="#b8324a" opacity=".55"/>
    <circle cx="33" cy="33" r="2.2" fill="#ffd166"/>
    <g class="a-nudge"><path d="M34 33h20M47 25.5l7.5 7.5-7.5 7.5" fill="none" stroke="#ffd166" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></g>`,

  // Anmelden: goldener Schlüssel mit Glanz
  key: (u) => `<defs>${lg(`${u}g`, '#ffe9a0', '#e39a1f')}</defs>
    ${shadow(18)}
    <g class="a-turn" style="transform-origin:21px 32px">
      <circle cx="21" cy="32" r="12" fill="url(#${u}g)"/><circle cx="18" cy="32" r="4.2" fill="#1d2448"/>
      <rect x="31" y="29" width="25" height="6.5" rx="2.5" fill="url(#${u}g)"/>
      <rect x="44" y="35" width="4.5" height="7" rx="1.2" fill="#e39a1f"/><rect x="51" y="35" width="4.5" height="9.5" rx="1.2" fill="#e39a1f"/>
      <path d="M14 26a9 9 0 0 1 6-3" fill="none" stroke="#ffffff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>
    </g>
    ${twinkle(38, 18, 6, '#fff6c4', 'a-flash', 0)}`,

  // Fehler melden: Käfer mit wackelnden Fühlern und Beinen
  bug: (u) => `<defs>${lg(`${u}s`, '#6ef0b0', '#119a66')}</defs>
    ${shadow(16)}
    <g class="a-legs" stroke="#24305e" stroke-width="2.6" stroke-linecap="round" fill="none">
      <path d="M20 30l-8-4M19 38h-9M20 46l-7 5M44 30l8-4M45 38h9M44 46l7 5"/></g>
    <g class="a-antenna" style="transform-origin:32px 15px" stroke="#24305e" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M29 14c-2-4-5-6-8-6M35 14c2-4 5-6 8-6"/></g>
    <circle cx="32" cy="19" r="7.5" fill="#24305e"/>
    <ellipse cx="32" cy="38" rx="14" ry="17" fill="url(#${u}s)"/>
    <path d="M32 22v32" stroke="#0c6e48" stroke-width="1.8"/>
    <g fill="#0c6e48"><circle cx="25.5" cy="31" r="2.6"/><circle cx="39" cy="34" r="2.2"/><circle cx="26" cy="44" r="2.2"/><circle cx="38.5" cy="46" r="2.6"/></g>
    <ellipse cx="25" cy="27" rx="3.5" ry="2" fill="#ffffff" opacity=".45" transform="rotate(-30 25 27)"/>`,

  // Was ist neu: Funkelsterne
  sparkles: () => `${shadow(14)}
    ${twinkle(28, 30, 19, '#ffd166', 'a-twinkle-big', 0)}
    ${twinkle(49, 13, 8, '#ff7aa8', 'a-twinkle', 0.5)}
    ${twinkle(50, 46, 6, '#6ad5ff', 'a-twinkle', 1.1)}
    <circle class="a-twinkle" style="transform-origin:12px 12px;animation-delay:1.6s" cx="12" cy="12" r="2.2" fill="#b69cff"/>`,

  // Stufenaufstieg: Stern mit Strahlen und Pfeil nach oben
  levelup: (u) => `<defs>${lg(`${u}g`, '#fff0a8', '#f0a522')}${lg(`${u}a`, '#5ee0a0', '#12a56c')}</defs>
    ${shadow(16)}
    <g class="a-spin-slow" style="transform-origin:32px 30px" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round" opacity=".7">
      ${[0, 45, 90, 135, 180, 225, 270, 315].map((d) => `<path d="M32 4v5" transform="rotate(${d} 32 30)"/>`).join('')}</g>
    <g class="a-bob"><path d="M32 11.5l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L32 40.2l-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill="url(#${u}g)" stroke="#e39a1f" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M27 25l3-6" stroke="#ffffff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></g>
    <g class="a-nudge-up"><circle cx="49" cy="47" r="9" fill="url(#${u}a)" stroke="#ffffff" stroke-width="2"/>
    <path d="M49 51.5v-9M45 46.5l4-4 4 4" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>`,

  // Medaille mit Band; opt.inner = Symbol (24er-SVG) in der Mitte
  medal: (u, o) => `<defs>${lg(`${u}g`, o.c1 ?? '#ffe9a0', o.c2 ?? '#e39a1f')}${lg(`${u}r`, '#ff6b8a', '#c9304f')}${lg(`${u}b`, '#5b8cff', '#2f56c9')}</defs>
    ${shadow(14)}
    <path d="M20 3h9l6 17h-9z" fill="url(#${u}r)"/><path d="M44 3h-9l-6 17h9z" fill="url(#${u}b)"/>
    <g class="a-medal" style="transform-origin:32px 38px">
      <circle cx="32" cy="38" r="17" fill="url(#${u}g)"/>
      <circle cx="32" cy="38" r="13" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.6"/>
      <path d="M21 31a13 13 0 0 1 9-6" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="2.2" stroke-linecap="round"/>
      <g class="art-inner" color="#5a3a08">${o.inner ?? ''}</g>
    </g>
    ${twinkle(51, 24, 4.5, '#fff6c4', 'a-twinkle', 0.4)}`,

  // Karriere: Saisonpokal in Metallfarbe (opt.c1/c2), opt.inner = Text oder Symbol auf dem Sockel
  cup: (u, o) => `<defs>${lg(`${u}g`, o.c1 ?? '#ffe9a0', o.c2 ?? '#e39a1f')}${lg(`${u}s`, '#4a5578', '#262d48')}</defs>
    ${shadow(14)}
    <g class="a-bob">
      <path d="M17 13h-4.5a7 7 0 0 0 7.5 10.5M47 13h4.5A7 7 0 0 1 44 23.5" fill="none" stroke="url(#${u}g)" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M16 8h32v9c0 11-7 18-16 18S16 28 16 17z" fill="url(#${u}g)"/>
      <path d="M16 8h32v3H16z" fill="#ffffff" opacity=".35"/>
      <path d="M21 12v6c0 6 3 10 7 12" fill="none" stroke="#ffffff" stroke-opacity=".6" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M28 35h8l-1.5 6h-5z" fill="url(#${u}g)"/>
      <rect x="22" y="41" width="20" height="4" rx="1.5" fill="url(#${u}g)"/>
      <rect x="18" y="45" width="28" height="10" rx="2.5" fill="url(#${u}s)"/>
      <g class="art-inner">${o.inner ?? ''}</g>
    </g>
    ${twinkle(50, 9, 4, '#fff6c4', 'a-twinkle', 0.3)}`,

  // Jahresmeister: Lorbeerkranz mit Stern
  laurel: (u) => `<defs>${lg(`${u}l`, '#8fe0a8', '#2f9a5b')}${lg(`${u}g`, '#ffe9a0', '#e39a1f')}</defs>
    ${shadow(16)}
    <g class="a-bob">${laurelLeaves(`url(#${u}l)`)}
      <path d="M23 52q9 4 18 0" fill="none" stroke="#e0384f" stroke-width="3" stroke-linecap="round"/>
      <circle cx="32" cy="32" r="10.5" fill="url(#${u}g)"/>
      <path d="M32 25.4l2 4.1 4.5.6-3.3 3.2.8 4.5-4-2.1-4 2.1.8-4.5-3.3-3.2 4.5-.6z" fill="#ffffff"/>
    </g>
    ${twinkle(52, 13, 4.5, '#fff6c4', 'a-twinkle', 0.6)}${twinkle(11, 18, 3, '#ffd166', 'a-twinkle', 1.2)}`,

  // Niederlage: Wolke, hinter der die Sonne hervorkommt
  cloud: (u) => `<defs>${lg(`${u}c`, '#e6ebf7', '#a9b4cf')}${lg(`${u}s`, '#ffe08a', '#f5a524')}</defs>
    ${shadow(20)}
    <g class="a-peek" style="transform-origin:42px 22px"><circle cx="42" cy="22" r="11" fill="url(#${u}s)"/>
      <g stroke="#ffd166" stroke-width="2.4" stroke-linecap="round">${[0, 60, 120, 180, 240, 300].map((d) => `<path d="M42 5.5v3" transform="rotate(${d} 42 22)"/>`).join('')}</g></g>
    <path d="M17 44a9 9 0 0 1-.5-18 12 12 0 0 1 22.5-3.5A9.5 9.5 0 0 1 49 33a5.5 5.5 0 0 1-.5 11z" fill="url(#${u}c)"/>
    <g fill="#6ab8ff"><path class="a-rain" d="M22 48l-2 5a1.6 1.6 0 0 0 3 .8z"/><path class="a-rain" style="animation-delay:.4s" d="M31 48l-2 5a1.6 1.6 0 0 0 3 .8z"/><path class="a-rain" style="animation-delay:.8s" d="M40 48l-2 5a1.6 1.6 0 0 0 3 .8z"/></g>`,

  // Neue Saison: Fahne am Mast
  flag: (u) => `<defs>${lg(`${u}f`, '#5ee0a0', '#12a56c', 1, 0)}</defs>
    ${shadow(14)}
    <rect x="15" y="6" width="3.5" height="50" rx="1.75" fill="#aeb5d6"/><circle cx="16.75" cy="6" r="3" fill="#ffd166"/>
    <g class="a-wave" style="transform-origin:18px 12px"><path d="M18.5 10c8-3 14 3 22 0s10-2 14-1v22c-4-1-6-2-14 1s-14-3-22 0z" fill="url(#${u}f)"/>
    <path d="M33 16.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#ffffff"/></g>
    <rect x="9" y="54" width="15.5" height="4" rx="2" fill="#7a83ad"/>`,

  // Börsengang: Rakete mit flackernder Flamme
  rocket: (u) => `<defs>${lg(`${u}b`, '#ffffff', '#c9d1ea', 1, 0)}${lg(`${u}f`, '#ffe08a', '#ff5a3c')}</defs>
    ${shadow(12)}
    <g class="a-bob">
      <path class="a-flame" style="transform-origin:32px 46px" d="M26.5 46c0 6 3 10 5.5 13 2.5-3 5.5-7 5.5-13z" fill="url(#${u}f)"/>
      <path d="M24 36l-7 7v6l7-3zM40 36l7 7v6l-7-3z" fill="#e0384f"/>
      <path d="M32 4c7 5 10 13 10 22v20H22V26c0-9 3-17 10-22z" fill="url(#${u}b)"/>
      <path d="M32 4c3 2.2 5.3 5 6.9 8.3H25.1C26.7 9 29 6.2 32 4z" fill="#e0384f"/>
      <circle cx="32" cy="24" r="5.2" fill="#4a8bff" stroke="#26335f" stroke-width="2"/><circle cx="30.5" cy="22.5" r="1.5" fill="#ffffff" opacity=".8"/>
      <rect x="28.5" y="40" width="7" height="6" rx="1.5" fill="#8d97bd"/>
    </g>
    ${twinkle(12, 14, 4, '#ffd166', 'a-twinkle', 0.3)}${twinkle(52, 20, 3, '#6ad5ff', 'a-twinkle', 1)}`,

  // Aufgabe erledigt: Haken, der sich zeichnet
  check: (u) => `<defs>${lg(`${u}g`, '#5ee0a0', '#0f9a63')}</defs>
    ${shadow(16)}
    <circle cx="32" cy="31" r="22" fill="url(#${u}g)"/>
    <circle cx="32" cy="31" r="22" fill="none" stroke="#ffffff" stroke-opacity=".3" stroke-width="2"/>
    <path class="a-tick" d="M21 31.5l7.5 7.5L44 23.5" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${twinkle(53, 12, 4, '#ffd166', 'a-twinkle', 0.5)}`,

  // Dividende: Münzstapel, eine Münze fällt dazu
  coins: (u) => `<defs>${lg(`${u}g`, '#ffe9a0', '#e39a1f')}</defs>
    ${shadow(18)}
    ${[50, 44, 38, 32].map((y) => `<ellipse cx="28" cy="${y + 3}" rx="15" ry="5" fill="#c9861a"/><ellipse cx="28" cy="${y}" rx="15" ry="5" fill="url(#${u}g)"/>`).join('')}
    <ellipse cx="28" cy="32" rx="9" ry="2.6" fill="none" stroke="#ffffff" stroke-opacity=".5" stroke-width="1.2"/>
    <g class="a-drop-coin"><circle cx="48" cy="18" r="9" fill="url(#${u}g)" stroke="#c9861a" stroke-width="1.6"/>
    <path d="M51 14.5a5 5 0 1 0 0 7M43.5 17h6M43.5 19.5h5" fill="none" stroke="#8a5a0e" stroke-width="1.6" stroke-linecap="round"/></g>`,

  // Depot: offener Aktenkoffer, in den eine Münze fällt
  briefcase: (u) => `<defs>${lg(`${u}b`, '#a27a52', '#6b4526')}${lg(`${u}g`, '#ffe9a0', '#e39a1f')}</defs>
    ${shadow(22)}
    <path d="M24 17v-4a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v4" fill="none" stroke="#5a3a1f" stroke-width="3.2"/>
    <g class="a-drop-coin2"><circle cx="32" cy="14" r="7" fill="url(#${u}g)" stroke="#c9861a" stroke-width="1.4"/><path d="M34.5 11a4 4 0 1 0 0 6M28.5 13.2h4.5M28.5 15h4" fill="none" stroke="#8a5a0e" stroke-width="1.3" stroke-linecap="round"/></g>
    <rect x="7" y="18" width="50" height="36" rx="6" fill="url(#${u}b)"/>
    <path d="M7 31h50" stroke="#5a3a1f" stroke-width="2"/>
    <rect x="27" y="27" width="10" height="8" rx="2" fill="url(#${u}g)"/>
    <path d="M11 22h14" stroke="#ffffff" stroke-opacity=".3" stroke-width="2.4" stroke-linecap="round"/>`,

  // Nachrichten unter Spielern: zwei Sprechblasen
  chat: (u) => `<defs>${lg(`${u}a`, '#7aa7ff', '#3d63e0')}${lg(`${u}b`, '#5ee0c0', '#13a08a')}</defs>
    ${shadow(20)}
    <g class="a-bob"><path d="M8 10h30a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H20l-8 6 1.5-6H8a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6z" fill="url(#${u}a)"/>
      <g fill="#ffffff"><rect x="9" y="17" width="24" height="3" rx="1.5"/><rect x="9" y="23" width="16" height="3" rx="1.5"/></g></g>
    <g class="a-pop" style="transform-origin:42px 42px;animation-delay:.6s"><path d="M28 30h28a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6h-3l1.5 6-8-6H28a6 6 0 0 1-6-6V36a6 6 0 0 1 6-6z" fill="url(#${u}b)"/>
      <circle class="a-dot" cx="34" cy="41" r="2" fill="#ffffff"/><circle class="a-dot" style="animation-delay:.2s" cx="42" cy="41" r="2" fill="#ffffff"/><circle class="a-dot" style="animation-delay:.4s" cx="50" cy="41" r="2" fill="#ffffff"/></g>`,

  // Merkliste: funkelnder Stern
  star: (u) => `<defs>${lg(`${u}g`, '#fff0a8', '#f0a522')}</defs>
    ${shadow(15)}
    <g class="a-twinkle-big" style="transform-origin:32px 32px"><path d="M32 7l7.3 14.8 16.3 2.4-11.8 11.5 2.8 16.2L32 44.3l-14.6 7.6 2.8-16.2L8.4 24.2l16.3-2.4z" fill="url(#${u}g)" stroke="#e39a1f" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M25 24.5l4-7" stroke="#ffffff" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/></g>
    ${twinkle(54, 12, 4, '#ffffff', 'a-twinkle', 0.6)}${twinkle(10, 46, 3, '#ffd166', 'a-twinkle', 1.2)}`,

  // Kursalarm: klingelnde Glocke
  // Börsenzeitung „Die Schlussglocke“: gefaltete Abendzeitung mit Kopfleiste, Kurve und schwingender Glocke
  paper: (u) => `<defs>${lg(`${u}p`, '#3b4a7a', '#1f2a4f')}${lg(`${u}g`, '#ffe08a', '#eda52a')}</defs>
    ${shadow(21)}
    <path d="M14 13h34a4 4 0 0 1 4 4v33a5 5 0 0 1-5 5H14z" fill="#d3dbf0" transform="rotate(-5 33 34)"/>
    <rect x="8" y="12" width="40" height="44" rx="4" fill="#fbfcff"/>
    <rect x="8" y="12" width="40" height="10" rx="4" fill="url(#${u}p)"/>
    <rect x="8" y="18" width="40" height="4" fill="url(#${u}p)"/>
    <rect x="13" y="15.6" width="22" height="2.8" rx="1.4" fill="#ffffff" opacity=".9"/>
    <rect x="13" y="26" width="30" height="3.6" rx="1.4" fill="#26335f"/>
    <g fill="#cbd2e6"><rect x="13" y="32" width="13" height="2" rx="1"/><rect x="13" y="36" width="13" height="2" rx="1"/><rect x="13" y="40" width="13" height="2" rx="1"/><rect x="13" y="44" width="10" height="2" rx="1"/><rect x="13" y="50" width="30" height="2" rx="1"/></g>
    <rect x="29" y="32" width="14" height="14" rx="2.2" fill="#eef1fb"/>
    <polyline class="a-draw" points="30.5,43.5 33.5,39.5 36,41 38.5,36 41.5,34.5" fill="none" stroke="#e5484d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <g class="a-ring" style="transform-origin:51px 6px">
      <path d="M43.5 21v-6.5a7.5 7.5 0 0 1 15 0V21l2.2 2.8H41.3z" fill="url(#${u}g)" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M46.5 14a4.6 4.6 0 0 1 3-4" fill="none" stroke="#ffffff" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="51" cy="5.6" r="1.8" fill="#e39a1f"/>
      <circle class="a-clapper" style="transform-origin:51px 24px" cx="51" cy="26" r="2.4" fill="#c9861a"/>
    </g>`,

  bell: (u) => `<defs>${lg(`${u}g`, '#ffe08a', '#eda52a')}</defs>
    ${shadow(16)}
    <g class="a-ring" style="transform-origin:32px 8px">
      <path d="M18 42V29a14 14 0 0 1 28 0v13l4 5H14z" fill="url(#${u}g)"/>
      <path d="M23 28a9 9 0 0 1 6-8" fill="none" stroke="#ffffff" stroke-opacity=".6" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="32" cy="12" r="3.2" fill="#e39a1f"/>
      <circle class="a-clapper" style="transform-origin:32px 47px" cx="32" cy="51.5" r="4.2" fill="#c9861a"/>
    </g>
    <g fill="none" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round"><path class="a-twinkle" d="M8 22c-2 4-2 8 0 12"/><path class="a-twinkle" style="animation-delay:.3s" d="M56 22c2 4 2 8 0 12"/></g>`,

  // Abstimmung (Hauptversammlung, Vorlagen): Wahlurne mit Stimmzettel
  ballot: (u) => `<defs>${lg(`${u}b`, '#7aa7ff', '#3d63e0')}${lg(`${u}t`, '#a9c4ff', '#6b8ff0')}</defs>
    ${shadow(20)}
    <g class="a-vote"><rect x="22" y="6" width="20" height="24" rx="2" fill="#ffffff" stroke="#c4cbea" stroke-width="1.4"/>
      <path d="M26 17l4 4 7-8" fill="none" stroke="#16a34a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
    <path d="M10 26h44l-3 6H13z" fill="url(#${u}t)"/>
    <rect x="12" y="31" width="40" height="24" rx="3.5" fill="url(#${u}b)"/>
    <rect x="22" y="26.5" width="20" height="3" rx="1.5" fill="#1d2b66"/>
    <path d="M24 43h16" stroke="#ffffff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/>`,

  // Börsenalltag: Kerzenchart mit steigender Linie
  chart: (u) => `<defs>${lg(`${u}p`, '#2a3566', '#171d3d')}${lg(`${u}l`, '#6ad5ff', '#4a8bff', 1, 0)}</defs>
    ${shadow(22)}
    <rect x="6" y="8" width="52" height="46" rx="8" fill="url(#${u}p)"/>
    <g stroke-width="1.6">${[[14, 34, 42, 30, 46, 1], [22, 30, 38, 26, 42, 0], [30, 26, 34, 22, 38, 1], [38, 28, 32, 24, 36, 1], [46, 18, 26, 14, 30, 1]].map(([x, t, b, w1, w2, up]) => `<path d="M${x} ${w1}v${w2 - w1}" stroke="${up ? '#3ddc97' : '#ff5a6e'}"/><rect x="${x - 2.5}" y="${t}" width="5" height="${b - t}" rx="1" fill="${up ? '#3ddc97' : '#ff5a6e'}"/>`).join('')}</g>
    <polyline class="a-draw" points="11,44 19,40 27,36 35,32 43,25 52,16" fill="none" stroke="url(#${u}l)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <circle class="a-pulse" style="transform-origin:52px 16px" cx="52" cy="16" r="3" fill="#6ad5ff"/>`,

  // Rückzug von der Börse: Kurstafel, deren Linie abbricht, davor ein schwingendes Schild „Handel eingestellt“
  delisted: (u) => `<defs>${lg(`${u}p`, '#3a4370', '#1b2147')}${lg(`${u}s`, '#ff8a95', '#d9364c')}${lg(`${u}c`, '#ffe08a', '#e8a321')}</defs>
    ${shadow(22)}
    <rect x="6" y="7" width="52" height="40" rx="8" fill="url(#${u}p)"/>
    <g stroke="#ffffff" stroke-opacity=".1" stroke-width="1"><path d="M11 18h42M11 27h42M11 36h42"/></g>
    <polyline points="11,22 18,19 24,24 30,21 35,29" fill="none" stroke="#6ad5ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M35 29l3 7" stroke="#6ad5ff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1.5 3"/>
    <circle cx="35" cy="29" r="2.6" fill="#6ad5ff"/>
    <g class="a-swing" style="transform-origin:32px 33px">
      <path d="M24 33l8-6 8 6" fill="none" stroke="url(#${u}c)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="32" cy="27" r="2" fill="url(#${u}c)"/>
      <rect x="15" y="33" width="34" height="18" rx="4.5" fill="url(#${u}s)"/>
      <rect x="15" y="33" width="34" height="5" rx="2.5" fill="#ffffff" opacity=".18"/>
      <rect x="22" y="40" width="20" height="4.5" rx="2.25" fill="#ffffff"/>
    </g>`,

  // Abspaltung: großer Konzernblock, aus dem sich eine Sparte (goldener Block) löst und abhebt
  spinoff: (u) => `<defs>${lg(`${u}b`, '#7b93ff', '#3f50c9')}${lg(`${u}g`, '#ffe08a', '#e8a321')}${lg(`${u}w`, '#ffffff', '#dfe5ff')}</defs>
    ${shadow(22)}
    <path d="M6 54V22a6 6 0 0 1 6-6h18v12h12v26z" fill="url(#${u}b)"/>
    <g fill="#ffffff" opacity=".28">${[24, 32, 40, 48].map((y) => [11, 18, 25, 32].map((x) => (x < 30 || y >= 32 ? `<rect x="${x}" y="${y}" width="4" height="4" rx="1"/>` : '')).join('')).join('')}</g>
    <path d="M30 16v12h12" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.6" stroke-dasharray="2.5 2.5"/>
    <g class="a-split" style="transform-origin:46px 18px">
      <rect x="35" y="6" width="22" height="20" rx="5" fill="url(#${u}g)"/>
      <rect x="35" y="6" width="22" height="6" rx="3" fill="#ffffff" opacity=".25"/>
      <g fill="#7a4a00" opacity=".45"><rect x="40" y="15" width="4" height="4" rx="1"/><rect x="48" y="15" width="4" height="4" rx="1"/></g>
    </g>
    ${twinkle(56, 32, 3.2, '#ffe08a', 'a-twinkle', 0.4)}
    <path d="M47 46a10 10 0 0 0 6-12" fill="none" stroke="url(#${u}w)" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M50.5 33.2l2.8 1.1 1.2-2.9" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,

  // Fusion: zwei Firmenblöcke schieben sich zusammen, dazwischen ein Funke; darunter die Umtauschpfeile
  merger: (u) => `<defs>${lg(`${u}a`, '#7b93ff', '#3f50c9')}${lg(`${u}b`, '#5ee0b0', '#1f9e74')}${lg(`${u}c`, '#ffe08a', '#e8a321')}</defs>
    ${shadow(22)}
    <g class="a-merge-l" style="transform-origin:18px 30px">
      <rect x="5" y="14" width="24" height="32" rx="6" fill="url(#${u}a)"/>
      <g fill="#ffffff" opacity=".3">${[20, 27, 34].map((y) => `<rect x="10" y="${y}" width="4" height="4" rx="1"/><rect x="18" y="${y}" width="4" height="4" rx="1"/>`).join('')}</g>
    </g>
    <g class="a-merge-r" style="transform-origin:46px 30px">
      <rect x="35" y="20" width="22" height="26" rx="6" fill="url(#${u}b)"/>
      <g fill="#ffffff" opacity=".3">${[26, 33].map((y) => `<rect x="40" y="${y}" width="4" height="4" rx="1"/><rect x="48" y="${y}" width="4" height="4" rx="1"/>`).join('')}</g>
    </g>
    ${twinkle(32, 24, 5, `url(#${u}c)`, 'a-twinkle-big')}
    <path d="M20 52h22" stroke="#cdd5f7" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M38 48.5l4 3.5-4 3.5" fill="none" stroke="#cdd5f7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,

  // Bot-Abfrage: freundlicher Roboter, der winkt
  robot: (u) => `<defs>${lg(`${u}b`, '#e6ebf7', '#9fb0d6')}${lg(`${u}s`, '#7aa7ff', '#3d63e0')}</defs>
    ${shadow(18)}
    <path d="M32 4v7" stroke="#8d97bd" stroke-width="2.4" stroke-linecap="round"/><circle class="a-pulse" style="transform-origin:32px 4px" cx="32" cy="4" r="3" fill="#ff5a6e"/>
    <rect x="14" y="11" width="36" height="25" rx="9" fill="url(#${u}b)"/>
    <rect x="19" y="16" width="26" height="15" rx="6" fill="#1d2448"/>
    <g class="a-blink" style="transform-origin:32px 23.5px"><circle cx="26" cy="23.5" r="2.8" fill="#6ad5ff"/><circle cx="38" cy="23.5" r="2.8" fill="#6ad5ff"/></g>
    <path d="M27.5 28c2.5 1.6 6.5 1.6 9 0" fill="none" stroke="#6ad5ff" stroke-width="1.8" stroke-linecap="round"/>
    <rect x="18" y="38" width="28" height="18" rx="7" fill="url(#${u}s)"/>
    <circle cx="32" cy="47" r="3.4" fill="#ffd166"/>
    <path d="M18 43l-6 6" stroke="#9fb0d6" stroke-width="4.2" stroke-linecap="round"/>
    <g class="a-waveh" style="transform-origin:46px 42px"><path d="M46 42l7-9" stroke="#9fb0d6" stroke-width="4.2" stroke-linecap="round"/><circle cx="54" cy="31.5" r="3.6" fill="url(#${u}b)"/></g>`,

  // Verbindung getrennt: Stecker und Buchse mit Funken
  plug: (u) => `<defs>${lg(`${u}a`, '#c9d3ee', '#7d8bb4')}</defs>
    <g class="a-plug-l"><path d="M2 38h12" stroke="#4a5590" stroke-width="5" stroke-linecap="round"/><rect x="12" y="28" width="14" height="20" rx="4" fill="url(#${u}a)"/>
      <path d="M26 33h7M26 43h7" stroke="#ffd166" stroke-width="3" stroke-linecap="round"/></g>
    <g class="a-plug-r"><rect x="38" y="28" width="14" height="20" rx="4" fill="url(#${u}a)"/><path d="M52 38h10" stroke="#4a5590" stroke-width="5" stroke-linecap="round"/>
      <circle cx="42" cy="33" r="1.6" fill="#1d2448"/><circle cx="42" cy="43" r="1.6" fill="#1d2448"/></g>
    <path class="a-flash" style="transform-origin:35.5px 24px" d="M35.5 14l2 6.5 5.5 2-5.5 2-2 6.5-2-6.5-5.5-2 5.5-2z" fill="#ffd166"/>`,

  // E-Ink-Infomonitor: kleines Lesegerät mit Kursverlauf auf dem Papier-Display
  eink: (u) => `<defs>${lg(`${u}b`, '#4a5168', '#232838')}${lg(`${u}s`, '#f4f3ee', '#dcdbd3')}</defs>
    ${shadow(17)}
    <rect x="15" y="6" width="34" height="50" rx="6" fill="url(#${u}b)"/>
    <rect x="19" y="10" width="26" height="38" rx="1.5" fill="url(#${u}s)"/>
    <path d="M22 14h12" stroke="#2b2f3a" stroke-width="2" stroke-linecap="round"/>
    <path d="M22 31l4-3 4 2 4-6 4 3 4-5" fill="none" stroke="#2b2f3a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M22 37h20M22 41h14" stroke="#9a9a92" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="32" cy="52" r="1.6" fill="#8d93a8"/>
    ${twinkle(50, 12, 5, '#ffd166')}`,

  // Projekt unterstützen: Kaffeetasse mit Dampf
  coffee: (u) => `<defs>${lg(`${u}c`, '#ffffff', '#d9def0')}${lg(`${u}k`, '#a0663a', '#6b3d1c')}</defs>
    ${shadow(20)}
    <g fill="none" stroke="#c8cde3" stroke-width="2.6" stroke-linecap="round">
      <path class="a-steam" d="M22 18c-3-3 3-6 0-9"/><path class="a-steam" style="animation-delay:.6s" d="M31 18c-3-3 3-6 0-9"/><path class="a-steam" style="animation-delay:1.2s" d="M40 18c-3-3 3-6 0-9"/></g>
    <path d="M47 27h3.5a7 7 0 0 1 0 14H46" fill="none" stroke="#d9def0" stroke-width="4.5"/>
    <path d="M12 22h37v15a14 14 0 0 1-14 14h-9a14 14 0 0 1-14-14z" fill="url(#${u}c)"/>
    <ellipse cx="30.5" cy="22.5" rx="17" ry="3.2" fill="url(#${u}k)"/>
    <path d="M28 35c0-2.2 2.5-3.5 2.5-3.5S33 32.8 33 35a2.5 2.5 0 0 1-5 0z" fill="#ff6b8a"/>
    <rect x="8" y="51" width="45" height="4" rx="2" fill="#ffd34d"/>`,

  // Abendhandel: Mondsichel mit funkelnden Sternen und kleiner Kurslinie
  moon: (u) => `<defs>${lg(`${u}m`, '#fff3c4', '#f5b942', 1, 1)}${lg(`${u}n`, '#6d7cff', '#3b2f8f')}
      <mask id="${u}c"><rect width="64" height="64" fill="#fff"/><circle cx="41" cy="20" r="17" fill="#000"/></mask></defs>
    ${shadow(16)}
    <circle cx="32" cy="30" r="25" fill="url(#${u}n)" opacity=".35"/>
    <g class="a-bob"><circle cx="30" cy="30" r="20" fill="url(#${u}m)" mask="url(#${u}c)"/>
      <circle cx="20" cy="36" r="2.6" fill="#e3a12f" opacity=".45"/><circle cx="26" cy="44" r="1.8" fill="#e3a12f" opacity=".4"/><circle cx="15" cy="27" r="1.5" fill="#e3a12f" opacity=".35"/></g>
    ${twinkle(49, 37, 4.5, '#fff6c4')}${twinkle(54, 14, 3, '#ffffff', 'a-twinkle', 0.9)}${twinkle(39, 6, 2.4, '#c9d3ff', 'a-twinkle', 1.6)}
    <polyline class="a-draw" points="34,52 40,47 45,49 51,42 57,44" fill="none" stroke="#3ddc97" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,

  // Wochenendhandel: Sonne mit Sonnenbrille, gemütlich drehende Strahlen
  weekend: (u) => `<defs>${lg(`${u}s`, '#ffe48f', '#f59e0b')}</defs>
    ${shadow(16)}
    <g class="a-spin-slow" style="transform-origin:32px 29px" stroke="#f5b942" stroke-width="3" stroke-linecap="round">
      ${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const r = (a * Math.PI) / 180; return `<path d="M${(32 + Math.cos(r) * 20).toFixed(1)} ${(29 + Math.sin(r) * 20).toFixed(1)}L${(32 + Math.cos(r) * 26).toFixed(1)} ${(29 + Math.sin(r) * 26).toFixed(1)}"/>`; }).join('')}</g>
    <circle cx="32" cy="29" r="15" fill="url(#${u}s)"/>
    <path d="M20.5 25.5h23" stroke="#1d2448" stroke-width="2" stroke-linecap="round"/>
    <rect x="21.5" y="24.5" width="9" height="6.5" rx="3" fill="#1d2448"/><rect x="33.5" y="24.5" width="9" height="6.5" rx="3" fill="#1d2448"/>
    <path d="M23.5 26.5l2.5-1" stroke="#7aa7ff" stroke-width="1.2" stroke-linecap="round"/><path d="M35.5 26.5l2.5-1" stroke="#7aa7ff" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M27 35.5c2.8 2.4 7.2 2.4 10 0" fill="none" stroke="#b45309" stroke-width="2" stroke-linecap="round"/>`,

  // Absicherung (Stop-Loss): Schild mit Haken und fallendem Pfeil, der abprallt
  shield: (u) => `<defs>${lg(`${u}s`, '#6ad5ff', '#2f63d8')}</defs>
    ${shadow(16)}
    <path class="a-nudge" d="M50 9l-6 9m6-9l-7 1m7-1l1 7" fill="none" stroke="#ff5a6e" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M32 6l20 7v14c0 13-8.5 22-20 28C20.5 49 12 40 12 27V13z" fill="url(#${u}s)"/>
    <path d="M32 6l20 7v14c0 13-8.5 22-20 28z" fill="#000" opacity=".12"/>
    <path d="M18 17l14-5" stroke="#ffffff" stroke-opacity=".55" stroke-width="2.4" stroke-linecap="round"/>
    <path class="a-tick" d="M23 30l6 6 12-12" fill="none" stroke="#ffffff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  // Saisonfinale: Siegertreppchen 2-1-3 mit Zielflagge, Stern über Platz 1
  podium: (u) => `<defs>${lg(`${u}g`, '#ffe9a0', '#e8a321')}${lg(`${u}s`, '#f4f6ff', '#a9b4cc')}${lg(`${u}b`, '#ffcf9e', '#c06a2b')}${lg(`${u}p`, '#8f6bff', '#5636c9')}</defs>
    ${shadow(24)}
    <rect x="8" y="38" width="16" height="17" rx="2.5" fill="url(#${u}s)"/>
    <rect x="24" y="30" width="16" height="25" rx="2.5" fill="url(#${u}g)"/>
    <rect x="40" y="43" width="16" height="12" rx="2.5" fill="url(#${u}b)"/>
    <rect x="8" y="52" width="48" height="4" rx="1.5" fill="url(#${u}p)"/>
    <g fill="#1b2147" opacity=".55" font-family="system-ui, sans-serif" font-weight="800" font-size="9" text-anchor="middle">
      <text x="16" y="49">2</text><text x="32" y="44">1</text><text x="48" y="52">3</text></g>
    <path d="M38 8v20" stroke="#5b6585" stroke-width="2" stroke-linecap="round"/>
    <g class="a-wave" style="transform-origin:38px 9px">
      <path d="M38 8h13l-2.5 4 2.5 4H38z" fill="#ffffff" stroke="#1b2147" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M41.25 8h3.25v4h-3.25zM47.75 8h2.75l-1.25 2-1.5 2zM44.5 12h3.25v4H44.5zM38 12h3.25v4H38z" fill="#1b2147"/></g>
    <g class="a-bob">${twinkle(28, 18, 6, '#ffd166', 'a-twinkle', 0)}</g>
    <circle class="a-twinkle" style="transform-origin:13px 30px;animation-delay:.8s" cx="13" cy="30" r="1.8" fill="#4cc9f0"/>
    <rect class="a-twinkle" style="transform-origin:53px 34px;animation-delay:1.4s" x="51.5" y="32.5" width="3" height="3" rx=".6" fill="#ff6b8a" transform="rotate(20 53 34)"/>`,

  // Urkunde für seltene Erfolge: Pergament mit Zeilen, rotes Siegel mit Bändern
  scroll: (u) => `<defs>${lg(`${u}p`, '#fff8e6', '#ecd9a8')}${lg(`${u}e`, '#f3e2b5', '#c9a964')}${lg(`${u}s`, '#ff7a85', '#c42f47')}</defs>
    ${shadow(20)}
    <g class="a-bob">
      <rect x="11" y="9" width="42" height="40" rx="3" fill="url(#${u}p)"/>
      <rect x="8" y="6" width="48" height="7" rx="3.5" fill="url(#${u}e)"/>
      <rect x="8" y="45" width="48" height="7" rx="3.5" fill="url(#${u}e)"/>
      <path d="M18 20h28M18 25h28M18 30h20" stroke="#b08a3e" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
      <path d="M38 41l-3 13 5-3 3 4 2-13zM48 41l3 13-5-3-3 4-2-13z" fill="#2f56c9"/>
      <circle cx="43" cy="39" r="7.5" fill="url(#${u}s)"/>
      <path d="M43 34.6l1.4 2.8 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z" fill="#ffe9a0"/>
    </g>
    ${twinkle(53, 9, 4, '#fff6c4', 'a-twinkle', 0.5)}${twinkle(9, 30, 2.8, '#ffd166', 'a-twinkle', 1.1)}`,

  // Kommentator bei Battles: Mikrofon mit Schallbögen
  mic: (u) => `<defs>${lg(`${u}h`, '#c9d3ee', '#6d7ca8')}${lg(`${u}b`, '#ff8a6b', '#e0384f')}</defs>
    ${shadow(14)}
    <g class="a-bob">
      <rect x="23" y="8" width="18" height="28" rx="9" fill="url(#${u}h)"/>
      <path d="M26 15h12M26 20h12M26 25h12" stroke="#ffffff" stroke-opacity=".7" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M18 28a14 14 0 0 0 28 0" fill="none" stroke="#5b6585" stroke-width="3" stroke-linecap="round"/>
      <path d="M32 42v8" stroke="#5b6585" stroke-width="3" stroke-linecap="round"/>
      <rect x="22" y="49" width="20" height="5" rx="2.5" fill="url(#${u}b)"/>
    </g>
    <g class="a-wave" style="transform-origin:32px 22px">
      <path d="M50 14a12 12 0 0 1 0 16M54.5 10a18 18 0 0 1 0 24" fill="none" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M14 14a12 12 0 0 0 0 16M9.5 10a18 18 0 0 0 0 24" fill="none" stroke="#4cc9f0" stroke-width="2.4" stroke-linecap="round"/></g>`,

  // Persönlicher Brief (Wochenbrief, Fondsbrief): Umschlag mit herausragendem Brief und Kurve
  letter: (u) => `<defs>${lg(`${u}e`, '#7b93ff', '#3f50c9')}${lg(`${u}f`, '#9fb2ff', '#5b6fe0')}${lg(`${u}l`, '#5ee0a0', '#12a56c', 1, 0)}</defs>
    ${shadow(20)}
    <rect x="9" y="26" width="46" height="28" rx="3.5" fill="url(#${u}e)"/>
    <g class="a-bob"><rect x="15" y="8" width="34" height="34" rx="2.5" fill="#ffffff"/>
      <path d="M20 15h16M20 19h22" stroke="#a9b4cf" stroke-width="2" stroke-linecap="round"/>
      <path d="M20 33l6-5 5 3 7-8 6 3" fill="none" stroke="url(#${u}l)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>
    <path d="M9 30l23 14 23-14v20a3.5 3.5 0 0 1-3.5 3.5h-39A3.5 3.5 0 0 1 9 50z" fill="url(#${u}f)"/>
    ${twinkle(53, 14, 4, '#ffd166', 'a-twinkle', 0.3)}`,
};

/**
 * Illustriertes Bild-Icon. `cls` ergänzt Klassen (z. B. Größe), `label` macht es für Screenreader sichtbar.
 */
export function art(name, { cls = '', label, ...opt } = {}) {
  const fn = ART[name] ?? ART.sparkles;
  const u = `ar_g${(++seq).toString(36)}_`; // Form „_g…_“: patch() blendet sie beim Vergleich aus
  const a11y = label ? ` role="img" aria-label="${String(label).replace(/"/g, '&quot;')}"` : ' aria-hidden="true"';
  return `<svg class="art art-${name}${cls ? ` ${cls}` : ''}" viewBox="0 0 64 64"${a11y} focusable="false">${fn(u, opt)}</svg>`;
}

/**
 * Leerer Bereich mit Bild: name = Bild, text/title = fertiges HTML (vom Aufrufer escaped), btn = Knopf-HTML.
 * size: 'lg' (Standard, mittig) oder 'sm' (kompakt, Bild links); cls = zusätzliche Klassen.
 * Gemeinsame Hilfsfunktion für alle leeren Listen (einheitliches Aussehen, style.css „leere Zustände“).
 */
export function emptyArt(name, text, { title = '', btn = '', size = 'lg', cls = '' } = {}) {
  return `<div class="empty-art ea-${size}${cls ? ` ${cls}` : ''}">${art(name, { cls: 'ea-pic' })}<div class="ea-body">${title ? `<b class="ea-title">${title}</b>` : ''}<p>${text}</p>${btn ? `<div class="btn-row">${btn}</div>` : ''}</div></div>`;
}
