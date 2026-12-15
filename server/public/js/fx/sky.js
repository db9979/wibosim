// Himmel über der Kopfzeile: Die obere Leiste färbt sich je Marktphase dezent ein – Vorbörse Morgendämmerung,
// fortlaufender Handel heller Tag, Schlussauktion goldener Spätnachmittag, Abendhandel Abenddämmerung, Börse
// geschlossen Nachthimmel mit wenigen Sternen, Wochenende eigener Look. Nur ein Attribut an <header class="top">;
// die Flächen liegen als Pseudo-Elemente hinter dem Inhalt (style.css, Abschnitt „fx“), Texte bleiben lesbar (WCAG AA).

/**
 * Himmel zur Marktphase: dawn | day | auction | dusk | night | weekend
 * @param {{phase?: string, after?: string|null}|null} m @param {number} t jetzt (Serverzeit)
 */
export function skyOf(m, t = Date.now()) {
  if (!m) return '';
  if (m.after === 'weekend') return 'weekend';
  if (m.after) return 'dusk';
  if (m.phase === 'preopen' || m.phase === 'opening') return 'dawn';
  if (m.phase === 'continuous') return 'day';
  if (m.phase === 'closing') return 'auction';
  const d = new Date(t).getDay();
  return d === 0 || d === 6 ? 'weekend' : 'night';
}

/** Kopfzeile einfärben (aus renderHeader in app.js) */
export function paintSky(m, t) {
  const h = document.querySelector('header.top');
  if (!h) return;
  const s = skyOf(m, t);
  if (h.dataset.fxSky === s) return;
  if (s) h.dataset.fxSky = s; else delete h.dataset.fxSky;
}
