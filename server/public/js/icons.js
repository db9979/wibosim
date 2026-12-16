// Eigenes Icon-System: Strich-Icons im 24er-Raster (Strichstärke 1,75, runde Enden), Farbe über currentColor.
// Klassen im Icon: f = dezente Fläche (--icon-fill) mit Kontur, n = nur Fläche, s = voll in Strichfarbe.
// Alle Formen sind für WiBoSim gezeichnet; keine fremden Icon-Bibliotheken.
// Regeln für neue Formen: Inhalt im Feld 3–21, Ecken mit Radius 1,25–2,5, höchstens eine dezente Fläche (f) je Form,
// keine eigenen Strichstärken oder Farben im Pfad. Hell/Dunkel stimmt style.css ab (Deckkraft der Fläche, Strich im Dunkeln).

const P = {
  // ---------------------------------------------------------------- Navigation & Bedienung
  today: '<path class="f" d="M9 4.5H7A2.5 2.5 0 0 0 4.5 7v11.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V7A2.5 2.5 0 0 0 17 4.5h-2"/><rect x="9" y="2.75" width="6" height="3.5" rx="1.25"/><path d="M8 11l1.5 1.5L12 10M14.25 11.25h2M8 16.25l1.5 1.5 2.5-2.5M14.25 16.5h2"/>',
  calendar: '<path class="n" d="M3.5 9.5V7A2.5 2.5 0 0 1 6 4.5h12A2.5 2.5 0 0 1 20.5 7v2.5z"/><rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 2.75v3.5M16 2.75v3.5"/><g class="s"><circle cx="8" cy="13.25" r="1"/><circle cx="12" cy="13.25" r="1"/><circle cx="16" cy="13.25" r="1"/><circle cx="8" cy="17" r="1"/><circle cx="12" cy="17" r="1"/></g>',
  market: '<path d="M7 3v3.5M7 16.5V21M17 5.5V9M17 17.5V21"/><rect class="f" x="4.75" y="6.5" width="4.5" height="10" rx="1.25"/><rect class="f" x="14.75" y="9" width="4.5" height="8.5" rx="1.25"/>',
  depot: '<rect class="f" x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M7 16.5l3-3 2.25 2 4.75-4.5M14.5 11h2.5v2.5"/>',
  trade: '<path d="M7.5 20V4.5M4 8l3.5-3.5L11 8M16.5 4v15.5M13 16l3.5 3.5L20 16"/>',
  more: '<g class="s"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></g>',
  bell: '<path class="f" d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.75 2.25H4.25z"/><path d="M10 21.25h4M12 3v2"/>',
  gear: '<path class="f" d="M10.55 5.25 10.8 3.1h2.4l.25 2.15 2.3.95 1.7-1.35 1.7 1.7-1.35 1.7.95 2.3 2.15.25v2.4l-2.15.25-.95 2.3 1.35 1.7-1.7 1.7-1.7-1.35-2.3.95-.25 2.15h-2.4l-.25-2.15-2.3-.95-1.7 1.35-1.7-1.7 1.35-1.7-.95-2.3-2.15-.25v-2.4l2.15-.25.95-2.3-1.35-1.7 1.7-1.7 1.7 1.35z"/><circle cx="12" cy="12" r="2.75"/>',
  user: '<circle class="f" cx="12" cy="8" r="3.75"/><path d="M4.75 20.25c.6-3.6 3.6-6 7.25-6s6.65 2.4 7.25 6"/>',
  users: '<circle class="f" cx="9" cy="8.25" r="3.25"/><path d="M3 19.75c.5-3.2 2.9-5.25 6-5.25s5.5 2.05 6 5.25M15.25 5.1a3.25 3.25 0 0 1 0 6.3M17.25 14.75c2 .6 3.4 2.3 3.75 5"/>',
  key: '<circle class="f" cx="8" cy="15.5" r="4.25"/><path d="M11 12.5l8.5-8.5M16.25 7.25l2.5 2.5M13.75 9.75l1.75 1.75"/><circle class="s" cx="7" cy="16.5" r="1"/>',
  bug: '<path class="f" d="M7.75 11a4.25 4.25 0 0 1 8.5 0v4a4.25 4.25 0 0 1-8.5 0z"/><path d="M9.5 7.6a2.5 2.5 0 0 1 5 0M12 10v9M7.75 12.5H4M16.25 12.5H20M7.9 16.5l-3 2.25M16.1 16.5l3 2.25M8.5 8.75 5.75 6.5M15.5 8.75l2.75-2.25M10.5 5.6 9.25 3.5M13.5 5.6l1.25-2.1"/>',
  sparkles: '<path class="f" d="M11 3.5c.7 4.4 2.6 6.3 7 7-4.4.7-6.3 2.6-7 7-.7-4.4-2.6-6.3-7-7 4.4-.7 6.3-2.6 7-7z"/><path d="M18.5 15.5v5M16 18h5"/>',
  sun: '<circle class="f" cx="12" cy="12" r="4"/><path d="M12 2.75v2M12 19.25v2M2.75 12h2M19.25 12h2M5.45 5.45l1.4 1.4M17.15 17.15l1.4 1.4M5.45 18.55l1.4-1.4M17.15 6.85l1.4-1.4"/>',
  moon: '<path class="f" d="M19.75 14.6A8 8 0 0 1 9.4 4.25a8 8 0 1 0 10.35 10.35z"/>',
  contrast: '<circle cx="12" cy="12" r="8.25"/><path class="s" d="M12 3.75a8.25 8.25 0 0 1 0 16.5z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.75l4.25 4.25L19 7.25"/>',
  'check-circle': '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M8.25 12.25l2.6 2.6 5-5.35"/>',
  circle: '<circle cx="12" cy="12" r="8.5"/>',
  info: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M12 11v5.25"/><circle class="s" cx="12" cy="7.85" r="1.1"/>',
  help: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.45 2.45 0 1 1 3.4 2.25c-.6.3-1 .85-1 1.5v.4"/><circle class="s" cx="12" cy="16.75" r="1.1"/>',
  warn: '<path class="f" d="M10.27 4.5a2 2 0 0 1 3.46 0l7.2 12.5a2 2 0 0 1-1.73 3H4.8a2 2 0 0 1-1.73-3z"/><path d="M12 9.5V14"/><circle class="s" cx="12" cy="16.85" r="1.1"/>',
  urgent: '<path class="f" d="M8.4 3.25h7.2l5.15 5.15v7.2l-5.15 5.15H8.4l-5.15-5.15V8.4z"/><path d="M12 7.75v5"/><circle class="s" cx="12" cy="15.85" r="1.1"/>',
  go: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M8 12h7.5M12.5 8.75 15.75 12l-3.25 3.25"/>',
  plus: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>',
  link: '<path d="M10.5 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M13.5 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  mail: '<rect class="f" x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.75 7l8.25 6.25L20.25 7"/>',
  chat: '<path class="f" d="M5.5 4.5h13a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 3.5V17h-2A2.5 2.5 0 0 1 3 14.5V7a2.5 2.5 0 0 1 2.5-2.5z"/><path d="M7.5 9.25h9M7.5 12.5h5.5"/>',
  image: '<rect class="f" x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.75"/><path d="M3.5 17l5-4.75 3.5 3.25 3-2.75 5.5 5"/>',
  book: '<path class="f" d="M12 6.75C10.5 5.4 8.25 4.75 5.25 4.75H3.25v13.5h2c3 0 5.25.65 6.75 2 1.5-1.35 3.75-2 6.75-2h2V4.75h-2c-3 0-5.25.65-6.75 2z"/><path d="M12 6.75v13.5"/>',
  abc: '<path d="M3.25 18.5 7.5 5.75l4.25 12.75M4.75 14.25h5.5"/><circle class="f" cx="17.25" cy="15.25" r="3.25"/><path d="M20.5 11.75v6.75"/>',
  bulb: '<path class="f" d="M12 3a6.25 6.25 0 0 0-3.7 11.3c.45.35.7.85.7 1.4v.55h6v-.55c0-.55.25-1.05.7-1.4A6.25 6.25 0 0 0 12 3z"/><path d="M9.25 19.25h5.5M10.25 21.75h3.5"/>',
  wrench: '<path class="f" d="M15.25 3.5a5 5 0 0 0-4.7 6.7l-6.4 6.4a2.15 2.15 0 0 0 3.05 3.05l6.4-6.4a5 5 0 0 0 6.7-4.7l-3.05 3.05-2.75-.6-.6-2.75z"/>',
  logout: '<path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M10.5 12h10M17 8.5l3.5 3.5-3.5 3.5"/>',
  search: '<circle class="f" cx="10.5" cy="10.5" r="6.25"/><path d="M15.25 15.25 20.5 20.5"/>',
  // ---------------------------------------------------------------- Markt & Finanzen
  'chart-up': '<path class="n" d="M6.5 16.5l4-4.25 3 3 5.25-6V19H6.5z"/><path d="M3.75 3.75V20.25h16.5M6.5 16.5l4-4.25 3 3 5.75-6.5M15.5 8.75h3.75v3.75"/>',
  'chart-down': '<path d="M3.75 3.75V20.25h16.5M6.5 7.5l4 4.25 3-3 5.75 6.5M15.5 15.25h3.75V11.5"/>',
  bars: '<rect class="f" x="4.5" y="12.5" width="3.75" height="8" rx="1"/><rect class="f" x="10.13" y="8" width="3.75" height="12.5" rx="1"/><rect class="f" x="15.75" y="4" width="3.75" height="16.5" rx="1"/>',
  exchange: '<path d="M4 8.25h15M15.5 4.75 19 8.25l-3.5 3.5M20 15.75H5M8.5 12.25 5 15.75l3.5 3.5"/>',
  euro: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M15.25 8.9a3.9 3.9 0 1 0 0 6.2M7.5 11h5.25M7.5 13.5h4.5"/>',
  moneybag: '<path class="f" d="M9.25 7.5C6.4 9.4 4.5 12.4 4.5 15.25a4.75 4.75 0 0 0 4.75 4.75h5.5a4.75 4.75 0 0 0 4.75-4.75c0-2.85-1.9-5.85-4.75-7.75z"/><path d="M9.25 7.5 8 4h8l-1.25 3.5M14.1 12.3a2.6 2.6 0 1 0 0 3.9M9.5 13.6h3.25M9.5 15h2.75"/>',
  bank: '<path class="f" d="M12 3.25 3.5 8h17z"/><path d="M5.25 10.75v6.5M9.75 10.75v6.5M14.25 10.75v6.5M18.75 10.75v6.5M3.5 20.25h17M4.5 17.75h15"/>',
  parliament: '<path class="f" d="M6.75 10a5.25 5.25 0 0 1 10.5 0z"/><path d="M12 4.75v-2.5h2.75M3.5 10h17M5.5 10v7.5M9.25 10v7.5M14.75 10v7.5M18.5 10v7.5M3.5 20.5h17M4.5 17.75h15"/>',
  ballot: '<path class="f" d="M4 13h16v6.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5z"/><path d="M8.25 13V3.75h7.5V13M7 13h10M10.25 8.25l1.35 1.35 2.4-2.85"/>',
  doc: '<path class="f" d="M6.5 3.25h7.75l3.75 3.75v12.25a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19.25V4.75a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M14 3.5V7.25h3.75M8.25 11h7.5M8.25 14h7.5M8.25 17h4.25"/>',
  print: '<path d="M7 8.5V3.75h10V8.5"/><rect class="f" x="3.5" y="8.5" width="17" height="8" rx="1.75"/><rect x="7" y="13.5" width="10" height="6.75" rx=".75"/><path d="M16.75 11.25h.5"/>',
  scales: '<path d="M12 4v16.25M8 20.25h8M5 7h14"/><path class="f" d="M5 7 2.5 13.25a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6.25a2.5 2.5 0 0 0 5 0z"/><circle class="s" cx="12" cy="4" r="1.25"/>',
  flag: '<path class="f" d="M5.5 4.75c2.2-1.25 4.3-1.25 6.5 0s4.3 1.25 6.5 0v8.75c-2.2 1.25-4.3 1.25-6.5 0s-4.3-1.25-6.5 0z"/><path d="M5.5 21V4.25"/>',
  handshake: '<rect class="f" x="2.75" y="7.75" width="3.5" height="8" rx="1"/><rect class="f" x="17.75" y="7.75" width="3.5" height="8" rx="1"/><path d="M17.75 9.25 14.6 7.4a2 2 0 0 0-1.85-.08L9.6 8.9a1.4 1.4 0 0 0 1.2 2.53l2.45-1.08 4.5 4.15M6.25 9.25 8.6 8.1M6.25 14.75l3.4 3.2a1.25 1.25 0 0 0 1.8-1.75M11.45 16.2l1.3 1.3a1.25 1.25 0 0 0 1.8-1.75M14.55 15.75l.6.6a1.25 1.25 0 0 0 1.8-1.75l-.8-.8"/>',
  shield: '<path class="f" d="M12 3.25 19.25 6v5.4c0 4.5-3 8.25-7.25 9.35-4.25-1.1-7.25-4.85-7.25-9.35V6z"/>',
  'shield-check': '<path class="f" d="M12 3.25 19.25 6v5.4c0 4.5-3 8.25-7.25 9.35-4.25-1.1-7.25-4.85-7.25-9.35V6z"/><path d="M8.75 12l2.25 2.25 4.25-4.5"/>',
  swords: '<path d="M4.5 4.5 14 14M19.5 4.5 10 14M11.75 16.25l4.5-4.5M7.75 11.75l4.5 4.5M14 14l4.25 4.25M10 14l-4.25 4.25"/><g class="s"><circle cx="19" cy="19" r="1.3"/><circle cx="5" cy="19" r="1.3"/></g>',
  trophy: '<path class="f" d="M7.25 4h9.5v5a4.75 4.75 0 0 1-9.5 0z"/><path d="M7.25 6H4.5v1.25A3.75 3.75 0 0 0 7.6 11M16.75 6h2.75v1.25A3.75 3.75 0 0 1 16.4 11M12 13.75v3.5M8.25 20.5h7.5M9.25 20.5c0-1.75 1.25-3.25 2.75-3.25s2.75 1.5 2.75 3.25"/>',
  medal: '<path d="M8.25 3 10.75 9M15.75 3 13.25 9"/><circle class="f" cx="12" cy="14.75" r="5.75"/><path class="s" d="M12 11.75l.9 1.85 2.05.3-1.5 1.45.35 2.05L12 16.45l-1.8.95.35-2.05-1.5-1.45 2.05-.3z"/>',
  'medal-1': '<path d="M8.25 3 10.75 9M15.75 3 13.25 9"/><circle class="f" cx="12" cy="14.75" r="5.75"/><path d="M10.75 13.25 12.5 12v5.5"/>',
  'medal-2': '<path d="M8.25 3 10.75 9M15.75 3 13.25 9"/><circle class="f" cx="12" cy="14.75" r="5.75"/><path d="M10.25 13.1a1.85 1.85 0 0 1 3.6.55c0 1.5-3.6 2.4-3.6 3.85h3.6"/>',
  'medal-3': '<path d="M8.25 3 10.75 9M15.75 3 13.25 9"/><circle class="f" cx="12" cy="14.75" r="5.75"/><path d="M10.35 12.1h3.3l-1.8 2a1.8 1.8 0 1 1-1.6 2.9"/>',
  crown: '<path class="f" d="M4.5 17 3.25 7.75l4.75 3.75L12 5.25l4 6.25 4.75-3.75L19.5 17z"/><path d="M5 20.25h14"/>',
  star: '<path class="f" d="M12 3.5l2.55 5.2 5.7.85-4.12 4.03.97 5.7L12 16.6l-5.1 2.68.97-5.7-4.12-4.03 5.7-.85z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle class="f" cx="12" cy="12" r="4.75"/><circle class="s" cx="12" cy="12" r="1.5"/>',
  bolt: '<path class="f" d="M13.25 2.75 4.75 13.5h6.5l-1 7.75 8.5-10.75h-6.5z"/>',
  chip: '<rect class="f" x="6" y="6" width="12" height="12" rx="2.25"/><rect x="9.5" y="9.5" width="5" height="5" rx=".75"/><path d="M9.5 2.75V6M14.5 2.75V6M9.5 18v3.25M14.5 18v3.25M2.75 9.5H6M2.75 14.5H6M18 9.5h3.25M18 14.5h3.25"/>',
  pie: '<path d="M20.5 12A8.5 8.5 0 1 1 12 3.5V12z"/><path class="f" d="M14.75 2.75a8.5 8.5 0 0 1 6.5 6.5h-6.5z"/>',
  bandage: '<g transform="rotate(-45 12 12)"><rect class="f" x="2.5" y="8.25" width="19" height="7.5" rx="3.75"/><path d="M9.25 8.25v7.5M14.75 8.25v7.5"/></g><g class="s"><circle cx="11" cy="11" r=".8"/><circle cx="13" cy="13" r=".8"/></g>',
  refresh: '<path d="M19.75 12A7.75 7.75 0 1 1 17.5 6.5M19.75 3.75V8h-4.25"/>',
  repeat: '<path d="M4 11.5V10a3 3 0 0 1 3-3h12.5M16.5 4l3 3-3 3M20 12.5V14a3 3 0 0 1-3 3H4.5M7.5 20l-3-3 3-3"/>',
  bear: '<circle class="f" cx="6.25" cy="6.75" r="2.6"/><circle class="f" cx="17.75" cy="6.75" r="2.6"/><circle class="f" cx="12" cy="13.25" r="7.25"/><ellipse cx="12" cy="16" rx="3.25" ry="2.4"/><g class="s"><circle cx="9.25" cy="11.5" r="1"/><circle cx="14.75" cy="11.5" r="1"/><circle cx="12" cy="15.25" r="1"/></g>',
  network: '<path d="M12 6.5v4M10.4 13.7l-4.3 2.9M13.6 13.7l4.3 2.9"/><circle class="f" cx="12" cy="4.75" r="2"/><circle class="f" cx="12" cy="12.5" r="2"/><circle class="f" cx="4.75" cy="18" r="2"/><circle class="f" cx="19.25" cy="18" r="2"/>',
  globe: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M12 3.5c-2.35 2.4-3.5 5.25-3.5 8.5s1.15 6.1 3.5 8.5c2.35-2.4 3.5-5.25 3.5-8.5S14.35 5.9 12 3.5zM3.5 12h17"/>',
  rocket: '<path class="f" d="M12 2.75c3 2.1 4.5 5.1 4.5 9v4.25h-9V11.75c0-3.9 1.5-6.9 4.5-9z"/><circle cx="12" cy="10" r="1.6"/><path d="M7.5 12.75 5 15.25v3.5l2.5-1.5M16.5 12.75l2.5 2.5v3.5l-2.5-1.5M10.25 19l1.75 2.5 1.75-2.5"/>',
  flame: '<path class="f" d="M12 21.25c-3.75 0-6.5-2.6-6.5-6.25 0-3.3 2.25-5.4 3.7-7.6.4 1.6 1.2 2.7 2.3 3.2.1-3 1.2-5.45 3-7.1.6 3.2 4 5.8 4 10.8 0 4.3-2.7 6.95-6.5 6.95z"/><path d="M12 21.25c-1.5 0-2.6-1.1-2.6-2.65 0-1.75 1.3-2.75 2.6-4.35 1.3 1.6 2.6 2.6 2.6 4.35 0 1.55-1.1 2.65-2.6 2.65z"/>',
  news: '<path class="f" d="M4 5.5A1.5 1.5 0 0 1 5.5 4h10A1.5 1.5 0 0 1 17 5.5v13.25a1.75 1.75 0 0 0 1.75 1.75H5.75A1.75 1.75 0 0 1 4 18.75z"/><path d="M17 9h2.25a.75.75 0 0 1 .75.75v9a1.75 1.75 0 0 1-3 1.2M7 14h7M7 17h7"/><rect x="7" y="7" width="4" height="3.75" rx=".5"/><path d="M13.25 7.5H14M13.25 10.25H14"/>',
  megaphone: '<path class="f" d="M4 10v4a1.25 1.25 0 0 0 1.25 1.25H7L15.5 20V4L7 8.75H5.25A1.25 1.25 0 0 0 4 10z"/><path d="M7.25 15.25 8.5 20h2.25l-.75-3.6M18.5 9.5a3.5 3.5 0 0 1 0 5"/>',
  sign: '<rect class="f" x="4.5" y="3.5" width="15" height="9.5" rx="1.5"/><path d="M12 13v8M8 7h8M8 9.75h5"/>',
  party: '<path class="f" d="M3.75 20.25 7.6 8.6l7.8 7.8z"/><path d="M13.25 3.5l.35 2.25M20.5 10.75l-2.25-.35M18.5 5.5l-1.75 1.75M12.5 9.5c1.6-1.4 1.6-3 .75-4.5M14.5 11.5c1.4-1.6 3-1.6 4.5-.75"/><g class="s"><circle cx="9.75" cy="3.75" r=".9"/><circle cx="20.25" cy="14.25" r=".9"/></g>',
  alarm: '<circle class="f" cx="12" cy="13" r="7.25"/><path d="M12 9.5V13l2.5 2M3.75 6.5 6.5 3.75M20.25 6.5 17.5 3.75M7 19l-1.5 1.75M17 19l1.5 1.75"/>',
  timer: '<circle class="f" cx="12" cy="13.5" r="7.25"/><path d="M12 13.5V10M9.75 2.75h4.5M12 2.75V6.25M18.25 6.75l1.5-1.5"/>',
  hourglass: '<path class="n" d="M8.75 20.25v-1.5c0-1.2 1.4-2.4 3.25-3.5 1.85 1.1 3.25 2.3 3.25 3.5v1.5z"/><path d="M6.25 3h11.5M6.25 21h11.5M7.5 3v2.75c0 2.2 1.8 4 4.5 6.25 2.7-2.25 4.5-4.05 4.5-6.25V3M7.5 21v-2.75c0-2.2 1.8-4 4.5-6.25 2.7 2.25 4.5 4.05 4.5 6.25V21"/>',
  gift: '<path class="f" d="M4.75 11h14.5v8.5a1.25 1.25 0 0 1-1.25 1.25H6a1.25 1.25 0 0 1-1.25-1.25z"/><rect x="3.5" y="7.5" width="17" height="3.5" rx="1"/><path d="M12 7.5v13.25M12 7.5C10.5 4.25 7 3.5 7 5.5c0 1.5 2.5 2 5 2zM12 7.5c1.5-3.25 5-4 5-2 0 1.5-2.5 2-5 2z"/>',
  eye: '<path class="f" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect class="f" x="5" y="10.5" width="14" height="10" rx="2.25"/><path d="M8 10.5V7.75a4 4 0 0 1 8 0v2.75M12 14.5v2.25"/>',
  phone: '<path class="f" d="M5.25 3.5h3l1.6 4.1-2 1.35a10.6 10.6 0 0 0 5.2 5.2l1.35-2 4.1 1.6v3a2 2 0 0 1-2.15 2A15.25 15.25 0 0 1 3.25 5.65 2 2 0 0 1 5.25 3.5z"/>',
  cart: '<path class="n" d="M6.6 8h13.9l-1.6 6.4a1.5 1.5 0 0 1-1.45 1.1H8.6z"/><path d="M3 4h2.4l2.3 10.4a1.5 1.5 0 0 0 1.45 1.1h8.3a1.5 1.5 0 0 0 1.45-1.1L20.5 8H6.1"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>',
  briefcase: '<rect class="f" x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18"/><path d="M10.5 12.5v1.75h3V12.5"/>',
  cap: '<path class="f" d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.75c0 1.4 2.5 2.75 5.5 2.75s5.5-1.35 5.5-2.75V11M21.5 9v5"/>',
  helmet: '<path class="f" d="M5.5 15.5V14a6.5 6.5 0 0 1 13 0v1.5z"/><path d="M3.5 15.5h17v1.75A1.25 1.25 0 0 1 19.25 18.5H4.75A1.25 1.25 0 0 1 3.5 17.25zM10 7.75v4.25M14 7.75v4.25"/>',
  glasses: '<circle class="f" cx="6.75" cy="14" r="3.75"/><circle class="f" cx="17.25" cy="14" r="3.75"/><path d="M10.5 13.5a2.2 2.2 0 0 1 3 0M3 13 4.75 7M21 13l-1.75-6"/>',
  tractor: '<path class="f" d="M4.5 13V6.5h6.25L12.5 12h6.25a1.5 1.5 0 0 1 1.5 1.5v2.75"/><path d="M16.5 12V7.5"/><circle cx="8" cy="16.25" r="4"/><circle class="s" cx="8" cy="16.25" r="1"/><circle cx="18" cy="18.25" r="2.25"/>',
  thumb: '<path class="f" d="M4.25 10.5H7.5V20H4.25a.75.75 0 0 1-.75-.75v-8a.75.75 0 0 1 .75-.75z"/><path d="M7.5 10.5 11 3.75a2.15 2.15 0 0 1 2.35 2.55l-.6 3.2h5.5a2 2 0 0 1 1.95 2.4l-1.35 6.5A2 2 0 0 1 16.9 20H7.5"/>',
  ticket: '<path class="f" d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5V10a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5V14a2 2 0 0 0 0-4z"/><path d="M14.5 6.75v1.5M14.5 11.25v1.5M14.5 15.75v1.5"/>',
  clan: '<path class="f" d="M12 3.25 19.25 6v5.4c0 4.5-3 8.25-7.25 9.35-4.25-1.1-7.25-4.85-7.25-9.35V6z"/><path d="M8.75 9.25 12 11.5l3.25-2.25M8.75 13.25 12 15.5l3.25-2.25"/>',
  inbox: '<path class="f" d="M3.5 13.5h4.75l1.5 2.5h4.5l1.5-2.5h4.75v4.75a1.75 1.75 0 0 1-1.75 1.75H5.25A1.75 1.75 0 0 1 3.5 18.25z"/><path d="M3.5 13.5 6 5.5A1.75 1.75 0 0 1 7.7 4.25h8.6A1.75 1.75 0 0 1 18 5.5l2.5 8"/>',
  archive: '<rect class="f" x="4.5" y="8.5" width="15" height="11.5" rx="1.75"/><rect x="3" y="4" width="18" height="4.5" rx="1.25"/><path d="M10 12.5h4"/>',
  trash: '<path class="f" d="M6 7.5h12l-.9 11.4a1.75 1.75 0 0 1-1.75 1.6H8.65a1.75 1.75 0 0 1-1.75-1.6z"/><path d="M4 7.5h16M9.5 7.5V5.25c0-.7.55-1.25 1.25-1.25h2.5c.7 0 1.25.55 1.25 1.25V7.5M10.25 11v6M13.75 11v6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  'mail-open': '<path class="f" d="M3 10.5 12 16l9-5.5V19a1.75 1.75 0 0 1-1.75 1.75H4.75A1.75 1.75 0 0 1 3 19z"/><path d="M3 10.5 12 4l9 6.5"/>',
  pin: '<path class="f" d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.25"/>',
  // ---------------------------------------------------------------- Ergänzungen 0.151: Navigation, Pfeile, Vollbild, Infomonitor
  firm: '<path class="f" d="M3.5 20.5v-9l5 3v-3l5 3V8h2.5V3.5h3v17z"/><path d="M2.75 20.5h18.5M7 17.5h2M11.25 17.5h2"/>',
  grid: '<rect class="f" x="4" y="4" width="6.5" height="6.5" rx="1.75"/><rect class="f" x="13.5" y="4" width="6.5" height="6.5" rx="1.75"/><rect class="f" x="4" y="13.5" width="6.5" height="6.5" rx="1.75"/><rect class="f" x="13.5" y="13.5" width="6.5" height="6.5" rx="1.75"/>',
  'chev-down': '<path d="M6 9.5l6 6 6-6"/>',
  'chev-up': '<path d="M6 14.5l6-6 6 6"/>',
  'chev-right': '<path d="M9.5 6l6 6-6 6"/>',
  fullscreen: '<path d="M4 9V5.75A1.75 1.75 0 0 1 5.75 4H9M15 4h3.25A1.75 1.75 0 0 1 20 5.75V9M20 15v3.25A1.75 1.75 0 0 1 18.25 20H15M9 20H5.75A1.75 1.75 0 0 1 4 18.25V15"/>',
  'fullscreen-exit': '<path d="M9 4v3.25A1.75 1.75 0 0 1 7.25 9H4M20 9h-3.25A1.75 1.75 0 0 1 15 7.25V4M15 20v-3.25A1.75 1.75 0 0 1 16.75 15H20M4 15h3.25A1.75 1.75 0 0 1 9 16.75V20"/>',
  'arrow-up': '<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>',
  'arrow-down': '<path d="M12 4.5v15M6 13.5l6 6 6-6"/>',
  reader: '<rect class="f" x="5" y="2.75" width="14" height="18.5" rx="2.25"/><path d="M8.25 7h7.5M8.25 10.25h7.5M8.25 13.5h4.5M10.5 18h3"/>',
  cup: '<path class="f" d="M4.5 8.5h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.25a2.5 2.5 0 0 1 0 5H16.5M4 21h13M8.5 3.25c-.5.65-.5 1.35 0 2M12 3.25c-.5.65-.5 1.35 0 2"/>',
  indicators: '<path d="M3.5 17c2.75-.75 3.75-6 6.75-6s3.25 4 6 4c2.25 0 3-4.25 4.25-7.25"/><path d="M3.5 20.25h17" opacity=".5"/>',
};

const ALIAS = {
  // ältere Namen bzw. sprechende Synonyme
  welcome: 'sparkles', new: 'sparkles', settings: 'gear', handbook: 'book', glossary: 'abc', tip: 'bulb', admin: 'wrench',
  season: 'flag', law: 'doc', vote: 'ballot', election: 'ballot', agm: 'ballot', battle: 'swords', tournament: 'trophy',
  achievement: 'medal', level: 'star', quest: 'check-circle', regulator: 'scales', margin: 'warn', report: 'news',
  dividend: 'euro', earnings: 'bars', macro: 'chart-up', cb: 'bank', auction: 'bell', ipo: 'rocket', corporate: 'handshake',
  politics: 'ballot', policy: 'parliament', social: 'users', player: 'user', fund: 'pie', clanfund: 'pie',
  // Hauptnavigation (NAV_ICONS) und Bedienung
  firma: 'firm', company: 'firm', apps: 'grid', expand: 'fullscreen', infomonitor: 'reader', eink: 'reader', remarkable: 'reader', gain: 'arrow-up', loss: 'arrow-down',
};

/** Symbole der Hauptnavigation je Ansicht (Leiste am Rechner, untere Leiste und „Mehr“ am Handy) */
export const NAV_ICONS = Object.freeze({
  heute: 'today', markt: 'market', handeln: 'trade', depot: 'depot', termine: 'calendar', parlament: 'parliament', battles: 'swords',
  clans: 'clan', gruender: 'firm', fortschritt: 'trophy', community: 'users', news: 'news', hilfe: 'help', post: 'inbox', mehr: 'grid',
});

/** Ist der Name ein bekanntes Icon? */
export const hasIcon = (name) => Object.hasOwn(P, name) || Object.hasOwn(ALIAS, name);

const escA = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Inline-SVG eines Icons.
 * @param {string} name Icon-Name (unbekannt → Info-Punkt)
 * @param {{size?: number, cls?: string, label?: string}} [o] label: steht das Icon allein, beschreibt es der Text
 */
export function icon(name, { size, cls = '', label } = {}) {
  const key = Object.hasOwn(P, name) ? name : ALIAS[name] ?? 'info';
  const dim = size ? ` width="${size}" height="${size}"` : '';
  const a11y = label ? ` role="img" aria-label="${escA(label)}"` : ' aria-hidden="true"';
  return `<svg class="ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24"${dim}${a11y} focusable="false">${P[key]}</svg>`;
}

/** Alle Icon-Namen (für Übersicht/Tests) */
export const ICON_NAMES = Object.keys(P);

