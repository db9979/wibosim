// Kontomenü am Namen oben rechts: Profil & Einstellungen, Admin-Bereich (nur Admins), Abmelden.
import { S } from './state.js';
import { esc } from './util.js';
import { icon } from './icons.js';
import { openSettings, logout } from './account.js';
import { openSeasonReview } from './seasonreview.js';

let menu = null;
let btn = null;

export function closeUserMenu() {
  if (!menu) return;
  menu.remove();
  menu = null;
  btn?.setAttribute('aria-expanded', 'false');
}

function place() {
  if (!menu || !btn) return;
  const r = btn.getBoundingClientRect();
  menu.style.top = `${Math.round(r.bottom + 6)}px`;
  menu.style.right = `${Math.max(8, Math.round(innerWidth - r.right))}px`;
}

export function toggleUserMenu(anchor) {
  if (menu) { closeUserMenu(); return; }
  btn = anchor;
  const p = S.profile;
  menu = document.createElement('div');
  menu.className = 'user-menu';
  menu.id = 'userMenu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Konto');
  menu.innerHTML = `
    <div class="um-head"><b>${esc(p?.name ?? '')}</b>${p ? `<small class="muted">Level ${esc(String(p.level ?? ''))} · Liga ${esc(p.tier ?? '–')}</small>` : ''}</div>
    <button type="button" role="menuitem" data-um="settings">${icon('gear', { size: 16 })}Profil &amp; Einstellungen</button>
    <button type="button" role="menuitem" data-act="notifPrefs">${icon('bell', { size: 16 })}Benachrichtigungen</button>
    <button type="button" role="menuitem" data-act="infomonitor">${icon('chip', { size: 16 })}Infomonitor</button>
    <button type="button" role="menuitem" data-um="review">${icon('season', { size: 16 })}Saisonrückblick</button>
    <a role="menuitem" href="/datenschutz" target="_blank" rel="noopener">${icon('lock', { size: 16 })}Datenschutz &amp; meine Daten</a>
    ${p?.isAdmin ? `<a role="menuitem" href="/admin">${icon('shield', { size: 16 })}Admin-Bereich</a>` : ''}
    <button type="button" role="menuitem" data-um="logout" class="um-logout">${icon('logout', { size: 16 })}Abmelden</button>`;
  document.body.append(menu);
  place();
  btn.setAttribute('aria-expanded', 'true');
  menu.querySelector('[role="menuitem"]')?.focus();
  menu.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="notifPrefs"], [data-act="infomonitor"]')) { closeUserMenu(); return; }   // öffnen notifyprefs.js bzw. infomonitor.js
    const b = e.target.closest('[data-um]');
    if (!b) return;
    const what = b.dataset.um;
    closeUserMenu();
    if (what === 'settings') openSettings();
    else if (what === 'review') openSeasonReview();
    else if (what === 'logout') logout();
  });
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  });
}

export function initUserMenu() {
  document.addEventListener('click', (e) => {
    if (!menu) return;
    if (menu.contains(e.target) || e.target.closest('#userBtn')) return;
    closeUserMenu();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { const b = btn; closeUserMenu(); b?.focus(); } });
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true });
}
