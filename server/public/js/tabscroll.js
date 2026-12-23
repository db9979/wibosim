// Quer rollbare Reiterleisten (Handy: Politik, Aufgaben & Ligen, Meine Firma): Der aktive Reiter steht immer im
// sichtbaren Teil, ein Verlauf an den Rändern zeigt, dass es weitergeht. Nach jedem Zeichnen aufrufen; gerollt wird nur,
// wenn die Leiste neu ist oder ein anderer Reiter aktiv wurde – wer selbst weiterschiebt, wird nicht zurückgezogen.

/** Zielstellung der Leiste, damit der aktive Reiter mittig steht (rein, testbar) */
export const centerLeft = (left, width, view, full) => Math.max(0, Math.min(full - view, left + width / 2 - view / 2));

export function fitTabs(...lists) {
  for (const el of lists) {
    if (!el) continue;
    const edges = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.classList.toggle('more-r', max > 2 && el.scrollLeft < max - 2);
      el.classList.toggle('more-l', max > 2 && el.scrollLeft > 2);
    };
    if (!el._fit) { el._fit = true; el.addEventListener('scroll', edges, { passive: true }); }
    const on = el.querySelector('[aria-selected="true"]');
    const key = on?.dataset.tab ?? '';
    if (on && el._fitKey !== key && el.clientWidth) {
      el._fitKey = key;
      const a = on.getBoundingClientRect(), b = el.getBoundingClientRect();
      el.scrollLeft = centerLeft(a.left - b.left + el.scrollLeft, a.width, el.clientWidth, el.scrollWidth);
    }
    edges();
  }
}

/** Nach einem Reiterwechsel weit unten auf der Seite: Anfang des neuen Inhalts unter die klebende Leiste holen */
export function tabsToTop(bar) {
  if (!bar || getComputedStyle(bar).position !== 'sticky') return;
  const page = bar.parentElement;
  const topH = parseFloat(document.documentElement.style.getPropertyValue('--top-h')) || 0;
  const y = page.getBoundingClientRect().top + window.scrollY - topH - 4;
  if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y) });
}
