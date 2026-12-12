// Spielerfigur gestalten und zeigen: Editor (Dialog), Kopf des Spielerprofils mit Banner und Liga-Rahmen, Vitrine mit
// Abzeichen und Pokalen. Katalog und Freischaltungen: art/look.js, Prüfung am Server: src/look.js (Aktionen lookView/setLook).
import { S } from './state.js';
import { request } from './net.js';
import { esc, int } from './util.js';
import { toast, openModal } from './ui.js';
import { icon } from './icons.js';
import { avatar, setAvatarLook } from './avatar.js';
import { LOOK_SLOTS, lookList, lookItem, lookSvg, lookDecode, lookCode, normLook, bannerSvg, leagueFrameSvg, LEAGUE_FRAMES, SHOWCASE_MAX } from './art/look.js';
import { achBadge, achTier, RARITIES, RARITY_LABEL } from './art/badge.js';
import { trophySvg } from './art/trophy.js';

const SLOT = Object.fromEntries(LOOK_SLOTS.map(([k, label]) => [k, label]));
const GROUPS = [
  ['gesicht', 'Gesicht', ['skin', 'face', 'eyes', 'brows', 'mood']],
  ['haare', 'Haare', ['hair', 'hc', 'beard']],
  ['kleidung', 'Kleidung', ['top', 'tc', 'ac']],
  ['zubehoer', 'Zubehör', ['acc', 'glasses', 'ear']],
  ['kulisse', 'Kulisse', ['bg', 'banner']],
  ['vitrine', 'Vitrine', []],
];
const COLOR_SLOTS = new Set(['skin', 'hc', 'tc', 'ac', 'bg']);
const ZOOM_OF = { face: 'gesicht', eyes: 'gesicht', brows: 'gesicht', mood: 'gesicht', glasses: 'gesicht', beard: 'gesicht', ear: 'gesicht', hair: 'kopf' };

// ---------------------------------------------------------------- Kopf des Profils
/** Banner mit Figur (oder bisherigem Avatar) im Rahmen der Liga */
export function profileHeadHtml(p) {
  const lk = p.look ? lookDecode(p.look) : null;
  const tier = Math.max(0, Math.min(LEAGUE_FRAMES.length - 1, Number(p.tierIndex) || 0));
  const F = LEAGUE_FRAMES[tier];
  const pic = lk ? lookSvg(lk, { size: 112, label: `Spielerfigur von ${p.name}` })
    : avatar(p.name, { size: 112, badge: p.rival ? 'bot' : null, frame: null, label: `Avatar von ${p.name}` });
  return `<div class="lk-head${p.rival ? ' lk-rival' : ''}">
    <div class="lk-banner">${bannerSvg(lk?.banner ?? (p.rival ? 'kurven' : 'hafen'), { uid: `p${int(p.joined ?? 0)}` })}</div>
    <div class="lk-fig lk-tier-${F.id}" title="${esc(F.label)}"><span class="lk-pic">${pic}</span>${leagueFrameSvg(tier, { size: 132, uid: 'p' })}<span class="lk-tier">${esc(F.label)}</span></div>
  </div>`;
}

// ---------------------------------------------------------------- Vitrine
const TROPHY_ACH = { season_gold: [1, 'gold', 'Saisonsieg'], season_silver: [2, 'silber', 'Vizemeister'], season_bronze: [3, 'bronze', 'Podium'], tournament_win: [1, 'platin', 'Turniersieg'],
  evt_special_win: [1, 'rosegold', 'Sonderpokal'], evt_final_win: [1, 'gold', 'Finalsieg'] };
/**
 * Vitrine im Profil: ausgewählte Abzeichen (sonst die seltensten) auf einem Glasboden, darunter die Pokale und die Zahl je
 * Seltenheit. list: freigeschaltete Erfolge [{id, icon, title, desc}], show: gewählte IDs.
 */
export function vitrineHtml(list, show = [], { me = false } = {}) {
  const got = (list ?? []).filter((a) => a?.title);
  if (!got.length) return `<section class="lk-vit lk-vit-empty" aria-label="Vitrine"><p class="muted small">Noch keine Erfolge in der Vitrine.</p></section>`;
  const rank = (a) => RARITIES.indexOf(achTier(a.id));
  const pick = show.length ? show.map((id) => got.find((a) => a.id === id)).filter(Boolean) : [...got].sort((a, b) => rank(b) - rank(a)).slice(0, SHOWCASE_MAX);
  const count = Object.fromEntries(RARITIES.map((r) => [r, got.filter((a) => achTier(a.id) === r).length]));
  const cups = got.filter((a) => TROPHY_ACH[a.id]);
  return `<section class="lk-vit" aria-label="Vitrine">
    <div class="lk-vit-h"><h3 class="h4">Vitrine</h3><span class="lk-vit-n">${RARITIES.map((r) => `<span class="lk-rar lk-rar-${r}" title="${esc(RARITY_LABEL[r])}"><i aria-hidden="true"></i>${int(count[r])}<span class="sr"> ${esc(RARITY_LABEL[r])}</span></span>`).join('')}</span>
      ${me ? '<button type="button" class="btn ghost small" data-act="lookEdit" data-tab="vitrine">Auswahl ändern</button>' : ''}</div>
    <div class="lk-shelf" role="list">${pick.map((a, i) => `<div class="lk-item lk-r-${achTier(a.id)}" role="listitem" title="${esc(`${a.title} – ${a.desc ?? ''}`)}">${achBadge({ ...a, unlocked: true }, { size: 60, uid: `v${i}`, cls: 'lk-bdg' })}<small>${esc(a.title)}</small><span class="lk-rl">${esc(RARITY_LABEL[achTier(a.id)])}</span></div>`).join('')}</div>
    ${cups.length ? `<div class="lk-cups" role="list" aria-label="Pokale">${cups.map((a) => { const [place, metal, lbl] = TROPHY_ACH[a.id]; return `<div class="lk-cup" role="listitem">${trophySvg(`vit:${a.id}`, { size: 40, place, metal, label: `${lbl}: ${a.title}`, plate: place === 1 ? '1' : String(place) })}<small>${esc(lbl)}</small></div>`; }).join('')}</div>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- Editor
let ed = null;   // {draft, view, tab, show, el, close}
const titleOf = (id) => S.info?.achievements?.[id]?.title ?? (S.profile?.allAchievements ?? []).find((a) => a.id === id)?.title ?? id;
function needOf(slot, id) { return ed?.view?.needs?.[slot]?.find((x) => x.id === id) ?? null; }

function optHtml(slot, it) {
  const on = ed.draft[slot] === it.id;
  const nd = needOf(slot, it.id);
  const locked = nd && !nd.ok;
  const tip = `${it.label}${locked ? ` – gesperrt: ${nd.need}` : nd ? ` – freigeschaltet (${nd.need})` : ''}`;
  let pic;
  if (COLOR_SLOTS.has(slot)) pic = `<span class="lk-sw" style="background:${esc(it.color)}"></span>`;
  else if (slot === 'banner') pic = `<span class="lk-bn">${bannerSvg(it.id, { uid: `o${it.id}` })}</span>`;
  else pic = lookSvg({ ...ed.draft, [slot]: it.id }, { size: 52, zoom: ZOOM_OF[slot] });
  return `<button type="button" class="lk-opt${COLOR_SLOTS.has(slot) ? ' lk-col' : ''}${slot === 'banner' ? ' lk-wide' : ''}${on ? ' on' : ''}${locked ? ' locked' : ''}" role="radio" aria-checked="${on}" ${locked ? 'aria-disabled="true"' : ''} data-lk-slot="${slot}" data-lk-id="${esc(it.id)}" title="${esc(tip)}" aria-label="${esc(tip)}">${pic}${COLOR_SLOTS.has(slot) ? '' : `<small>${esc(it.label)}</small>`}${locked ? `<span class="lk-lock">${icon('lock', { size: 12 })}</span>` : ''}</button>`;
}
function vitrinePickHtml() {
  const got = (S.profile?.allAchievements ?? []).filter((a) => a.unlocked);
  if (!got.length) return '<p class="muted small">Noch keine Erfolge – der erste kommt mit deinem ersten Trade.</p>';
  return `<p class="muted small">Wähle bis zu ${SHOWCASE_MAX} Erfolge für die Vitrine in deinem Profil (${int(ed.show.length)} gewählt). Ohne Auswahl stehen dort deine seltensten.</p>
    <div class="lk-vpick" role="group" aria-label="Erfolge für die Vitrine">${got.map((a) => { const on = ed.show.includes(a.id); return `<button type="button" class="lk-vp${on ? ' on' : ''}" aria-pressed="${on}" data-lk-show="${esc(a.id)}" title="${esc(a.desc ?? '')}">${achBadge({ ...a, unlocked: true }, { size: 40, uid: `e${a.id}` })}<span>${esc(a.title)}<small>${esc(RARITY_LABEL[achTier(a.id)])}</small></span></button>`; }).join('')}</div>`;
}
function bodyHtml() {
  const g = GROUPS.find((x) => x[0] === ed.tab) ?? GROUPS[0];
  const me = S.profile?.name ?? '';
  const tier = Math.max(0, Number(S.profile?.league?.tier ?? 0) || 0);
  const preview = `<div class="lk-prev"><div class="lk-head lk-head-sm"><div class="lk-banner">${bannerSvg(ed.draft.banner, { uid: 'ed' })}</div>
    <div class="lk-fig"><span class="lk-pic">${lookSvg(ed.draft, { size: 112, label: 'Vorschau deiner Spielerfigur' })}</span>${leagueFrameSvg(tier, { size: 132, uid: 'ed' })}</div></div>
    <div class="lk-mini" aria-hidden="true">${[22, 32, 44].map((s) => `<span>${lookSvg(ed.draft, { size: s })}</span>`).join('')}<small class="muted">so in Listen</small></div></div>`;
  const tabs = `<div class="lk-tabs" role="tablist" aria-label="Bausteine">${GROUPS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === ed.tab}" data-lk-tab="${k}">${esc(l)}</button>`).join('')}</div>`;
  const sections = ed.tab === 'vitrine' ? vitrinePickHtml() : g[2].map((slot) => `<fieldset class="lk-set"><legend>${esc(SLOT[slot])}</legend><div class="lk-opts${COLOR_SLOTS.has(slot) ? ' lk-cols' : ''}" role="radiogroup" aria-label="${esc(SLOT[slot])}">${lookList(slot).map((it) => optHtml(slot, it)).join('')}</div></fieldset>`).join('');
  return `${preview}<div class="lk-side">${tabs}<div class="lk-panel" role="tabpanel">${sections}</div></div>
    <p class="muted small lk-note">${ed.view.level ? `Stufe ${int(ed.view.level)} · ` : ''}Mit einem Schloss markierte Teile gibt es ab einer Stufe oder mit einem Erfolg. ${me && !ed.view.look ? 'Bis du speicherst, zeigt das Spiel weiter deine Initialen bzw. dein Profilbild.' : ''}</p>`;
}
function paint() { if (ed?.el) { const b = ed.el.querySelector('.lk-body'); const sc = b?.querySelector('.lk-panel')?.scrollTop ?? 0; if (b) { b.innerHTML = bodyHtml(); const p = b.querySelector('.lk-panel'); if (p) p.scrollTop = sc; } } }

/** Editor öffnen (tab: gesicht | haare | kleidung | zubehoer | kulisse | vitrine) */
export async function openLookEditor({ tab = 'gesicht' } = {}) {
  let view;
  try { view = (await request('lookView')).look; } catch (e) { toast(e.message, 'err'); return; }
  ed = { view, draft: normLook(view.look ?? view.suggest), tab, show: [...(view.showcase ?? [])] };
  const { el, close } = openModal(`<h2>${icon('user', { size: 20 })} Spielerfigur gestalten</h2><div class="lk-body"></div>
    <div class="dlg-actions lk-actions"><button type="button" class="btn ghost" data-lk-act="random">Zufällig</button>${view.look ? '<button type="button" class="btn ghost" data-lk-act="reset">Zurück zu den Initialen</button>' : ''}<span class="lk-sp"></span><button type="button" class="btn ghost" data-lk-act="cancel">Abbrechen</button><button type="button" class="btn" data-lk-act="save">Speichern</button></div>`,
  { cls: 'look-modal wide', label: 'Spielerfigur gestalten', onClose: () => { ed = null; } });
  ed.el = el; ed.close = close;
  paint();
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-lk-tab]');
    if (t) { ed.tab = t.dataset.lkTab; paint(); el.querySelector(`[data-lk-tab="${ed.tab}"]`)?.focus(); return; }
    const o = e.target.closest('[data-lk-slot]');
    if (o) {
      const { lkSlot: slot, lkId: id } = o.dataset;
      const nd = needOf(slot, id);
      if (nd && !nd.ok) { toast(`${lookItem(slot, id)?.label ?? 'Dieses Teil'}: ${nd.need}`, 'info', { ms: 3500 }); return; }
      ed.draft = { ...ed.draft, [slot]: id };
      paint();
      el.querySelector(`[data-lk-slot="${slot}"][data-lk-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    const v = e.target.closest('[data-lk-show]');
    if (v) {
      const id = v.dataset.lkShow;
      if (ed.show.includes(id)) ed.show = ed.show.filter((x) => x !== id);
      else if (ed.show.length >= SHOWCASE_MAX) { toast(`Höchstens ${SHOWCASE_MAX} Erfolge in der Vitrine`, 'info'); return; }
      else ed.show = [...ed.show, id];
      paint();
      return;
    }
    const a = e.target.closest('[data-lk-act]')?.dataset.lkAct;
    if (!a) return;
    if (a === 'cancel') { close(); return; }
    if (a === 'random') {
      const d = { ...ed.draft };
      for (const [k, , list] of LOOK_SLOTS) {
        if (k === 'banner' || k === 'mood') continue;
        const free = list.filter((it) => { const nd = needOf(k, it.id); return !nd || nd.ok; });
        d[k] = free[Math.floor(Math.random() * free.length)].id;
      }
      ed.draft = d; paint(); return;
    }
    const body = a === 'reset' ? { look: null, show: ed.show } : { look: ed.draft, show: ed.show };
    try {
      const r = await request('setLook', body);
      setAvatarLook(S.profile?.name, r.look?.look ? lookCode(r.look.look) : '');
      toast(a === 'reset' ? 'Figur entfernt – du erscheinst wieder mit deinen Initialen bzw. deinem Profilbild.' : 'Spielerfigur gespeichert – sie ist jetzt überall an deinem Namen zu sehen.', 'ok', { ms: 3000 });
      close();
    } catch (err) { toast(err.message, 'err'); }
  });
}

/** Knopf „Figur gestalten“ */
export const lookEditBtn = (cls = 'btn ghost small') => `<button type="button" class="${cls}" data-act="lookEdit">${icon('user', { size: 16 })} Figur gestalten</button>`;

export function initLookUi() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="lookEdit"]');
    if (!b) return;
    b.closest('.modal-bg')?.querySelector('.modal-x')?.click();
    openLookEditor({ tab: b.dataset.tab || 'gesicht' });
  });
}
