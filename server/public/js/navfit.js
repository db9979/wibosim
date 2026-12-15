// Hauptnavigation (Desktop/Tablet): Einträge, die nicht mehr in die Zeile passen, wandern in ein „Mehr“-Menü.
// Gemessen wird die tatsächliche Breite – funktioniert damit auch bei großer Schrift und mit Zählern an den Einträgen.
import { loggedIn } from './state.js';
import { icon } from './icons.js';

let nav, more, pop, ver, raf = 0;

const items = () => [...nav.querySelectorAll(':scope > button[data-view]')];

export function initNavFit() {
  nav = document.getElementById('mainnav');
  if (!nav || typeof ResizeObserver === 'undefined') return;
  ver = nav.querySelector('.nav-ver');
  more = document.createElement('button');
  more.type = 'button';
  more.className = 'nav-more';
  more.id = 'navMore';
  more.hidden = true;
  more.setAttribute('aria-expanded', 'false');
  more.setAttribute('aria-controls', 'navPop');
  more.innerHTML = `${icon('grid', { cls: 'nav-ic' })}Mehr ${icon('chev-down', { size: 14, cls: 'nav-more-ic' })}`;
  nav.insertBefore(more, ver ?? null);
  pop = document.createElement('div');
  pop.className = 'nav-pop';
  pop.id = 'navPop';
  pop.hidden = true;
  pop.setAttribute('aria-label', 'Weitere Bereiche');
  document.body.append(pop);

  more.addEventListener('click', () => (pop.hidden ? open() : close()));
  pop.addEventListener('click', (e) => { if (e.target.closest('[data-act]')) close(); });
  document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && !more.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { close(); more.focus(); } });
  window.addEventListener('resize', close);
  window.addEventListener('scroll', close, { passive: true });
  new ResizeObserver(schedule).observe(nav);
  // Zähler an den Einträgen (Mein Tag, Handel …) ändern die Breite
  new MutationObserver(schedule).observe(nav, { childList: true, subtree: true, characterData: true });
  document.fonts?.ready.then(schedule);
  schedule();
}

function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); }

function fit() {
  if (!nav || getComputedStyle(nav).display === 'none') return;
  const list = items();
  for (const b of list) b.hidden = false;
  if (ver) ver.hidden = false;
  more.hidden = true;
  if (nav.scrollWidth > nav.clientWidth + 1) {
    if (ver) ver.hidden = true;
    more.hidden = false;
    for (let i = list.length - 1; i > 0 && nav.scrollWidth > nav.clientWidth + 1; i--) list[i].hidden = true;
  }
  if (!pop.hidden) fillPop();
  navFitCurrent();
}

/** „Mehr“ als aktuell markieren, wenn die aktive Ansicht im Menü steckt */
export function navFitCurrent() {
  if (!more) return;
  const cur = items().some((b) => b.hidden && b.getAttribute('aria-current') === 'page');
  if (cur) more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current');
  // Zähler der versteckten Einträge am „Mehr“-Knopf als Punkt andeuten
  more.classList.toggle('has-count', items().some((b) => b.hidden && b.querySelector('.nav-count')));
}

function fillPop() {
  const hidden = items().filter((b) => b.hidden);
  pop.replaceChildren(...hidden.map((b) => {
    const c = b.cloneNode(true);
    c.hidden = false;
    c.classList.add('nav-pop-item');
    c.removeAttribute('id');
    // Verläufe im Bild verweisen per id – im Original sind sie bei schmaler Leiste ausgeblendet und gelten dann nicht
    for (const el of c.querySelectorAll('[id]')) {
      const id = el.id, nid = `${id}_pop`;
      el.id = nid;
      for (const r of c.querySelectorAll('[fill], [stroke]')) {
        for (const at of ['fill', 'stroke']) if (r.getAttribute(at) === `url(#${id})`) r.setAttribute(at, `url(#${nid})`);
      }
    }
    return c;
  }));
  // wie die Mehr-Ansicht am Handy: Hilfe-Chat und Einführung (Handbuch verweist auf beide im Menü „Mehr“)
  if (loggedIn()) {
    for (const [act, label, ic] of [['helpChat', 'Hilfe-Chat', 'chat'], ['tutorial', 'Einführung', 'cap']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nav-pop-item nav-pop-extra';
      b.dataset.act = act;
      b.innerHTML = `${icon(ic, { cls: 'nav-ic' })}<span>${label}</span>`;
      pop.append(b);
    }
  }
  if (ver?.hidden) {
    const v = ver.cloneNode(true);
    v.hidden = false;
    v.className = 'nav-pop-ver';
    pop.append(v);
  }
}

function open() {
  fillPop();
  pop.hidden = false;
  more.setAttribute('aria-expanded', 'true');
  const r = more.getBoundingClientRect();
  pop.style.top = `${Math.round(r.bottom + 4)}px`;
  pop.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
  pop.querySelector('button')?.focus({ preventScroll: true });
}

function close() {
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  more.setAttribute('aria-expanded', 'false');
}
