// „Mein Tag“: zentrale Übersicht über alles, was gerade für den Spieler ansteht – nach Dringlichkeit gruppiert,
// mit Frist und einem Knopf, der direkt an die richtige Stelle springt. Dazu die Zähler im Kopf („N zu tun“),
// an den Menüpunkten, am „Mehr“-Knopf und im Mehr-Menü. Die Einträge berechnet der Server (todo.js) und schickt
// sie bei jeder Änderung als Nachricht „todo“; „Gesehen“ (Erledigtes quittieren) und „Für heute ausblenden“ laufen über WebSocket-Aktionen.
import { realTod, greetOf } from './daytime.js';
import { art } from './art.js';
import { S, sub, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast } from './ui.js';
import { esc, $, $$, int, eur, chg, countdown, now, when, patch, setText } from './util.js';
import { selectSymbol, prefill, askPick } from './trade.js';
import { openDerivTicket } from './derivs.js';
import { setPolTab } from './politics.js';
import { showRecap } from './progress.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { onbCardHtml, initOnboarding } from './onboarding.js';
import { showPaper } from './info.js';
import { openCoachChat } from './coach.js';
import { illHtml, newsPlans } from './art/ill.js';   // Vorschaubilder der Schlagzeilen
import { mountTodayMap } from './viz/marketmap.js';   // Karte „Markt heute“
import { mountWhyCard } from './mktwhy.js';   // Karte „Warum bewegt sich der Markt heute?“
import { planScene, MOTIFS } from './art/index.js';   // Kopfbild: Szene von Wiborg (öffentliche Schnittstelle der Illustrationen)
import { loadGeo, geoCached } from './karte.js';   // Wetter in Wiborg (Kartendaten)
import { skelHtml } from './skel.js';   // Platzhalter beim Laden
import { sceneFile } from './art/scenephoto.js';   // Kopfbild als Foto vom Bildmodell (Art „Szenen“), wenn vorhanden
import { kopfRef } from './art/scenespec.js';
import { reducedMotion } from './fx/motion.js';

const GROUPS = [
  ['urgent', 'Sofort handeln', 'urgent'], ['today', 'Heute fällig', 'alarm'], ['claim', 'Erledigt – XP gutgeschrieben', 'gift'],
  ['watch', 'Im Blick behalten', 'eye'], ['start', 'Erste Schritte', 'go'],
];
const COUNTED = new Set(['urgent', 'today', 'claim']);
// Beschriftung des Sprung-Knopfs je Bereich (Einträge können mit btn eine eigene mitbringen)
const BTN = {
  margin: 'Zum Depot', recalls: 'Eindecken', takeover: 'Andienen', parliament: 'Abstimmen', agm: 'Abstimmen', ipo: 'Zeichnen',
  predict: 'Tippen', battles: 'Antworten', tournaments: 'Anmelden', clans: 'Ansehen', quests: 'Ansehen', achievements: 'Ansehen',
  recap: 'Ansehen', holdings: 'Zum Wert', plan: 'Ansehen', alerts: 'Zum Wert', orders: 'Orders prüfen', strikes: 'Ansehen',
  remarkable: 'Prüfen',
};
// Wie viele Einträge je Bereich sofort sichtbar sind; der Rest hinter „Alle N anzeigen“ (Dringendes immer ganz)
const LIMIT = { urgent: Infinity, today: 5, claim: 3, watch: 4, start: 3 };
const LIMIT_PHONE = { ...LIMIT, today: 4, claim: 1, watch: 2, start: 2 };   // Handy: kürzere Seite, der Rest ist einen Tipp entfernt
const limits = () => (matchMedia('(max-width: 760px)').matches ? LIMIT_PHONE : LIMIT);
/** Bereiche, die der Spieler aufgeklappt hat (bis zum Neuladen) */
const expanded = new Set();
/** Ab dieser Länge wird ein Detailtext auf zwei Zeilen gekürzt und lässt sich per Klick ganz zeigen */
const LONG_DETAIL = 130;
// Menüpunkte, die am Handy unter „Mehr“ liegen
const MORE_VIEWS = ['termine', 'parlament', 'battles', 'clans', 'fortschritt', 'community', 'news', 'hilfe'];

let go = () => {};
/** Weitere Dialog-Ziele (target.act) aus anderen Modulen, z. B. Saisonziele (exp.js) */
const ACTS = new Map();
export function registerTodoAct(name, fn) { ACTS.set(name, fn); }

const items = () => (loggedIn() ? S.todo?.items ?? [] : []);
/** Läuft der geführte Einstieg? Dann zeigt „Mein Tag“ nur ihn als Fortschritt – die übrigen Systeme sind eingeklappt. */
const onbOn = () => items().some((i) => i.area === 'onboarding' && i.onb?.active);
/** Fortschrittssysteme neben dem Einstieg: Tages- und Wochenaufgaben, Erfolge, Stufen, Saisonziele, Rangliste */
const PROG_AREAS = new Set(['quests', 'achievements', 'unlock', 'seasongoals', 'career']);
const PROG_START = new Set(['rank', 'battle']);
const folded = (i) => PROG_AREAS.has(i.area) || (i.area === 'start' && PROG_START.has(i.id));
/** offene Tagesaufgaben ({done, n}) oder null, wenn alle erledigt sind (während des Einstiegs: ausgeblendet) */
const questsOpen = () => { const q = loggedIn() && !onbOn() ? S.todo?.quests : null; return q && q.done < q.n ? q : null; };
const counted = () => { const on = onbOn(); return items().filter((i) => COUNTED.has(i.group) && !(on && folded(i))); };
const targetView = (t) => t?.view ?? (t?.act === 'recap' ? 'fortschritt' : null);

// ================================================================ Zähler
/** Anzahl offener Einträge je Ansicht und ob etwas Dringendes dabei ist */
function perView() {
  const out = {};
  for (const it of counted()) {
    const v = targetView(it.target);
    if (!v) continue;
    const x = (out[v] ??= { n: 0, urgent: false });
    x.n++;
    if (it.group === 'urgent') x.urgent = true;
  }
  return out;
}
const sum = (pv, views) => views.reduce((a, v) => ({ n: a.n + (pv[v]?.n ?? 0), urgent: a.urgent || !!pv[v]?.urgent }), { n: 0, urgent: false });

function setBadge(btn, c, label) {
  if (!btn) return;
  let el = btn.querySelector(':scope > .nav-count');
  if (!c?.n) { el?.remove(); return; }
  if (!el) { el = document.createElement('span'); el.className = 'nav-count'; btn.append(el); }
  setText(el, c.n > 99 ? '99+' : String(c.n));
  el.classList.toggle('urgent', !!c.urgent);
  el.setAttribute('aria-label', `${c.n} ${label}`);
}

/** Zähler an Kopf, Menüleisten und Mehr-Menü setzen */
export function paintCounts() {
  const pv = perView();
  const all = counted();
  const total = { n: all.length, urgent: all.some((i) => i.group === 'urgent') };
  const q = questsOpen();
  const btn = $('#todoBtn');
  if (btn) {
    btn.hidden = !loggedIn() || !S.todo;
    btn.classList.toggle('urgent', total.urgent);
    btn.classList.toggle('none', !total.n);
    setText($('#todoN'), total.n ? String(total.n) : '✓');
    // „erledigt“ nur, wenn auch die Tagesaufgaben geschafft sind – sonst ist bloß nichts fällig
    setText($('#todoL'), total.n ? 'zu tun' : q ? 'nichts fällig' : 'erledigt');
    btn.setAttribute('aria-label', total.n ? `${total.n} zu tun${total.urgent ? ', davon dringend' : ''} – Mein Tag`
      : q ? `nichts fällig – Mein Tag; Tagesaufgaben ${q.done} von ${q.n} erledigt` : 'erledigt – Mein Tag: alles erledigt');
  }
  for (const b of $$('#mainnav [data-view]')) {
    const v = b.dataset.view;
    setBadge(b, v === 'heute' ? total : v === 'markt' ? sum(pv, ['markt', 'handeln']) : pv[v], 'offen');
  }
  for (const b of $$('#bnav [data-view]')) {
    const v = b.dataset.view;
    setBadge(b, v === 'heute' ? total : v === 'mehr' ? sum(pv, MORE_VIEWS) : pv[v], 'offen');
  }
  for (const b of $$('#v-mehr .more-item[data-view]')) setBadge(b, pv[b.dataset.view], 'offen');
  // Punkt am „Mehr“-Knopf nur noch für ungelesene Meldungen, wenn dort keine Zahl steht
  const md = $('#moreDot');
  if (md) md.hidden = !((S.inbox?.unread ?? 0) + (S.dms?.unread ?? 0)) || !!sum(pv, MORE_VIEWS).n;
}

// ================================================================ Ansicht
/** Marktlage für die Kennzahl „Börse“: [Zustand, Zusatz] (Börsenuhr) */
function marketKpi() {
  const m = S.market;
  if (!m) return null;
  const t = now();
  const cd = (at) => `<span class="cd" data-until="${at}">${countdown(at - t)}</span>`;
  if (m.phase === 'continuous' && m.closeAt > t) return ['offen', `schließt in ${cd(m.closeAt)}`];
  if (m.phase === 'closing') return ['Schlussauktion', 'läuft gerade'];
  if (m.phase === 'preopen' || m.phase === 'opening') return ['vor Eröffnung', `öffnet in ${cd(m.openAt)}`];
  if (m.after && m.afterEndsAt > t) return [m.after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel', `bis ${when(m.afterEndsAt)}`];
  if (m.openAt > t) return ['geschlossen', `öffnet ${when(m.openAt)}`];
  return ['geschlossen', ''];
}

// ================================================================ Kopfbild: kleine Szene von Wiborg
// Tageszeit nach der Uhr in Wiborg, Wetter aus den Kartendaten (Hauptstadtregion), Stimmung und Motiv aus dem Leitindex.
const WX_OF = { regnerisch: 'rain', gewittrig: 'storm', stuermisch: 'storm', verschneit: 'snow', neblig: 'fog', grau: 'overcast', wolkig: 'overcast' };
const SCENE_BG = ['bankenviertel', 'skyline', 'kanal', 'promenade', 'altstadt'];
const motifOk = (k, tod) => { const m = MOTIFS.boerse.find((x) => x.k === k); return !!m && (!m.tods || m.tods.includes(tod)); };
let geoTry = 0;
// Szenenfotos geladen oder geändert (js/sceneimg.js): Kopfbild neu, wenn „Mein Tag“ offen ist
if (typeof document !== 'undefined') document.addEventListener('wibo:sceneimg', () => { if (S.view === 'heute') paintScene(); });
let picKey = '', picSvg = '';   // zuletzt gezeichnetes Kopfbild (render() läuft oft)
/** Stimmung im Kopfbild: {tod, base, w (Wetter), chg (WIBO-10 in %), mood, motif} */
function sceneState() {
  const m = S.market;
  const base = realTod();
  const geo = geoCached();
  if (!geo && Date.now() - geoTry > 60_000) { geoTry = Date.now(); loadGeo().then((g) => { if (g && S.view === 'heute') paintScene(); }); }
  const w = geo?.weather?.wiborg ?? null;
  const wx = WX_OF[w?.art];
  const tod = wx && !(wx === 'overcast' && base === 'night') ? wx : base;
  const chg = Number(m?.index?.change ?? 0);
  const mood = Math.max(-1, Math.min(1, chg / 1.5));
  const want = chg >= 0.4 ? 'stier' : chg <= -0.4 ? 'baer' : (m?.phase === 'closing' || m?.phase === 'opening') ? 'glocke' : 'laufschrift';
  const motif = motifOk(want, tod) ? want : 'laufschrift';
  return { tod, base, w, chg, mood, motif, want };
}
/** Kopfbild zeichnen: Bild nur bei neuer Stimmung, Text (Gruß, Wetter, Index) getrennt davon */
function paintScene() {
  const box = $('#tdScene');
  if (!box) return;
  const st = sceneState();
  const day = S.market?.day ?? 0;
  const bg = SCENE_BG[Math.abs(Number(day) || 0) % SCENE_BG.length];
  const mood = Math.round(st.mood * 4) / 4;   // grob gestuft: das Bild entsteht nur neu, wenn sich die Lage spürbar ändert
  // Foto vom Bildmodell zum gewünschten Motiv und zur Kulisse (immer bei Tag, ohne Wetterebene); lädt es nicht, zeichnet ill.js
  // die Szene wie bisher (Motiv und Tageszeit wie ohne Foto)
  const photo = sceneFile(kopfRef(st.want, bg));
  // mit Foto hängt das Bild nur an der Datei (Stimmung und Tageszeit ändern nur die Zeichnung): kein Neuaufbau mitten im Laden
  const key = photo ? `foto|${photo}` : `${day}|${st.motif}|${bg}|${st.tod}|${mood}`;
  if (picKey !== key) {
    picKey = key;
    const plan = planScene({ seed: `heute|${day}|${st.motif}`, category: 'boerse', motif: st.motif, bg, tod: st.tod, mood, framing: 'wide', w: 320, h: 180 });
    picSvg = illHtml(photo ? { ...plan, gimg: photo, gtod: 'day' } : plan, { cls: 'td-scene-pic', eager: true });   // 16 : 9 wie alle Nachrichtenbilder (Stufe 3), das Band schneidet zu
  }
  const name = loggedIn() ? S.profile?.name : '';
  const wtxt = st.w ? `${int(st.w.temp)} °C, ${esc(st.w.adj)}` : '';
  const mk = S.market?.index ? `${esc(S.market.indexLabel ?? 'WIBO-10')} ${chg(st.chg)}` : '';
  const cls = `td-scene td-tod-${st.base}`;
  if (box.className !== cls) box.className = cls;
  if (box._pic !== picKey) { box._pic = picKey; patch($('#tdScenePic'), picSvg); }
  patch($('#tdSceneT'), `<p class="td-scene-g">${esc(greetOf())}${name ? `, <b>${esc(name)}</b>` : ''}</p>
      <p class="td-scene-s">${icon(st.base === 'night' ? 'moon' : 'sun', { size: 14 })} Wiborg${wtxt ? ` · ${wtxt}` : ''}${mk ? `<span class="td-scene-ix">${mk}</span>` : ''}</p>`);
}

// ================================================================ Erledigt: kurze Animation
// Verschwindet ein fälliger Eintrag (nicht ausgeblendet), springt die Kachel „Zu tun“ kurz mit einem Haken auf.
let openIds = null;
const hiddenNow = new Set();
function noteDone() {
  const now = new Set(counted().map((i) => i.id));
  const gone = openIds ? [...openIds].filter((id) => !now.has(id) && !hiddenNow.has(id)) : [];
  openIds = now;
  hiddenNow.clear();
  return gone.length;
}
function celebrateDone(n) {
  if (!n || reducedMotion() || S.view !== 'heute') return;
  const tile = $('#tdHead .td-k-todo');
  if (!tile) return;
  tile.classList.remove('td-pop');
  void tile.offsetWidth;
  tile.classList.add('td-pop');
  const b = document.createElement('span');
  b.className = 'td-burst';
  b.setAttribute('aria-hidden', 'true');
  b.innerHTML = `${icon('check', { size: 18 })}<i></i><i></i><i></i><i></i><i></i><i></i>`;
  tile.append(b);
  setTimeout(() => { b.remove(); tile.classList.remove('td-pop'); }, 1100);
}
/** Eintrag weich ausblenden, bevor die Liste neu gezeichnet wird (ohne Animation sofort) */
const leave = (li) => new Promise((res) => { if (!li || reducedMotion()) { res(); return; } li.classList.add('td-leave'); setTimeout(res, 380); });

/** zweite Zeile der Rang-Kachel, damit alle Kacheln gleich hoch sind */
const RANK_LINK = '<button type="button" class="linkish" data-act="view" data-view="fortschritt" data-tab="leaderboard">Zur Rangliste</button>';

/** Kopf von „Mein Tag“: Depot, Rang, offene Aufgaben und Börse als kleine Kennzahlen */
function headHtml() {
  const p = S.portfolio;
  const onb = onbOn();   // Einstieg: Rang und Tagesaufgaben stehen eingeklappt unten
  // Kachel mit Symbol (Kopfzeile: Symbol und Bezeichnung), Wert und Zusatz
  const kpi = (k, v, sub = '', cls = '', ic = 'info') => `<div class="td-kpi td-k${cls ? ` ${cls}` : ''}"><small><span class="td-k-ic">${icon(ic, { size: 15 })}</span>${k}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const out = [];
  const dp = p?.dayPnLPct ?? 0;
  if (p) out.push(kpi('Depot', eur(p.equity, 0), `${chg(dp)} ${p.daySince === 'close' ? 'seit Schluss' : 'heute'}`, `td-k-depot ${dp > 0.005 ? 'is-up' : dp < -0.005 ? 'is-down' : ''}`, 'briefcase'));
  if (p?.rank) out.push(kpi('Rang', `${int(p.rank.rank)} <small class="muted">von ${int(p.rank.of)}</small>`, RANK_LINK, 'td-k-rank', 'trophy'));
  else if (p && !onb) out.push(kpi('Rang', '<span class="muted">–</span>', `ohne Rang (${int(p.trades)}/${int(p.minTradesRanked)} Trades)`, 'td-k-rank', 'trophy'));
  const all = counted();
  const n = all.length;
  const urg = all.filter((i) => i.group === 'urgent').length;
  const q = questsOpen();
  const tq = S.todo?.quests?.n && !onb ? `<button type="button" class="linkish" data-act="view" data-view="fortschritt" data-tab="quests">Tagesaufgaben <b>${int(S.todo.quests.done)}/${int(S.todo.quests.n)}</b></button>` : '';
  out.push(kpi('Zu tun', n ? `${int(n)} <small class="muted">${n === 1 ? 'Aufgabe' : 'Aufgaben'} offen</small>` : q ? 'nichts fällig' : 'nichts offen',
    [urg ? `<span class="down">${int(urg)} dringend</span>` : '', tq].filter(Boolean).join(' · '), `td-k-todo${urg ? ' urgent' : n ? '' : ' is-done'}`, n ? 'check-circle' : 'check'));
  const mk = marketKpi();
  if (mk) out.push(kpi('Börse', `<span class="td-k-dot" aria-hidden="true"></span>${mk[0]}`, mk[1], `td-k-mkt td-ph-${S.market?.after ? 'after' : esc(S.market?.phase ?? 'closed')}`, 'bell'));
  return out.join('');
}

/** „Als Nächstes“: der wichtigste offene Eintrag mit seinem Knopf (im Einstieg übernimmt das die Einstiegskarte) */
function nextHtml() {
  if (!loggedIn() || !S.todo || onbOn()) return '';
  // Vorschläge vom reMarkable (rmhint.js) gleich nach Dringendem: sie warten auf eine Bestätigung des Spielers
  const it = counted().find((i) => i.group === 'urgent') ?? counted().find((i) => i.area === 'remarkable') ?? counted().find((i) => i.group === 'today');
  if (!it) return '';
  const t = it.target ?? {};
  const label = it.decide ? 'Ansehen' : it.btn ?? BTN[it.area] ?? 'Öffnen';
  const btn = t.view || t.act || t.symbol ? `<button type="button" class="btn small" data-act="todoGo" data-id="${esc(it.id)}" data-nofeedback>${esc(label)}</button>` : '';
  return `<div class="td-next${it.group === 'urgent' ? ' urgent' : ''}"><span class="td-next-k">${icon(it.group === 'urgent' ? 'urgent' : 'go', { size: 16 })} Als Nächstes</span>
    <span class="td-next-t"><b>${esc(it.title)}</b>${dueHtml(it)}</span>${btn}</div>`;
}

function dueHtml(it) {
  if (!it.deadline) return '';
  const left = it.deadline - now();
  const soon = left < 3_600_000;
  return `<span class="td-due${soon ? ' soon' : ''}">${icon('timer')} ${left > 0 ? `noch <span class="cd" data-until="${it.deadline}">${countdown(left)}</span> · ` : ''}bis ${esc(when(it.deadline))}</span>`;
}

function itemHtml(it) {
  const t = it.target ?? {};
  const label = it.btn ?? BTN[it.area] ?? 'Öffnen';
  const sym = it.symbol ?? t.symbol;
  // gefüllte Knöpfe nur für Dringendes und heute Fälliges; „Im Blick“, „Erste Schritte“ und Erledigtes als Umriss
  const quiet = it.claim || it.group === 'watch' || it.group === 'start';
  const jump = `<button type="button" class="btn small${quiet ? ' ghost' : ''}" data-act="todoGo" data-id="${esc(it.id)}" data-nofeedback>${esc(label)}</button>`;
  const claim = it.claim ? `<button type="button" class="btn small claim" data-act="todoClaim" data-id="${esc(it.id)}" title="Schon gutgeschrieben – nur noch als gesehen markieren">${icon('check', { size: 14 })} Gesehen</button>` : '';
  const hide = it.nohide ? '' : `<button type="button" class="td-hide" data-act="todoHide" data-id="${esc(it.id)}" aria-label="Für heute ausblenden: ${esc(it.title)}" title="Für heute ausblenden – ab 0 Uhr wieder sichtbar">${icon('close', { size: 16 })}</button>`;
  const ic = `<span class="td-ic">${sym ? `${logo(sym, { size: 28 })}<span class="td-badge">${icon(it.icon, { size: 13 })}</span>` : icon(it.icon, { size: 22 })}</span>`;
  const long = (it.detail?.length ?? 0) > (it.group === 'watch' || it.group === 'claim' ? LONG_DETAIL / 2 : LONG_DETAIL);
  const detail = !it.detail ? '' : long
    ? `<span class="td-detail td-clamp" data-act="todoText" role="button" tabindex="0" aria-expanded="false" title="Ganzen Text zeigen">${esc(it.detail)}</span>`
    : `<span class="td-detail">${esc(it.detail)}</span>`;
  const head = `<b class="td-title">${esc(it.title)}</b>${detail}${dueHtml(it)}`;
  // Entscheidungskarte (decide.js): drei Knöpfe statt Sprung
  if (it.decide) {
    const btns = it.decide.map((d) => `<button type="button" class="btn small${d.k === 'hold' ? ' ghost' : ''}" data-act="todoDecide" data-id="${esc(it.id)}" data-k="${esc(d.k)}">${esc(d.label)}</button>`).join('');
    return `<li class="td-item td-decide" data-id="${esc(it.id)}">${ic}<div class="td-main">${head}
      <div class="td-choice" role="group" aria-label="Deine Entscheidung">${btns}<button type="button" class="linkish" data-act="todoGo" data-id="${esc(it.id)}" data-nofeedback>Erst ansehen</button></div></div>
      ${hide}</li>`;
  }
  // „Plan für Montag“: Notizen zu Watchlist und Depot
  const plan = it.plan?.rows?.length ? planHtml(it) : '';
  return `<li class="td-item" data-id="${esc(it.id)}">${ic}
    <div class="td-main">${head}${plan}</div>
    <div class="td-acts">${claim}${t.view || t.act ? jump : ''}</div>${hide}</li>`;
}

const PLAN_ACTS = [['', '–'], ['buy', 'kaufen'], ['sell', 'verkaufen'], ['hold', 'halten'], ['watch', 'beobachten']];
function planHtml(it) {
  const rows = it.plan.rows.map((r) => `<div class="td-plan-row"><span class="td-plan-sym"><b>${esc(r.symbol)}</b> <small class="muted">${esc(r.name)}</small></span>
    <select data-sym="${esc(r.symbol)}" data-f="act" aria-label="${esc(r.symbol)}: Vorhaben">${PLAN_ACTS.map(([k, l]) => `<option value="${k}"${k === r.act ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <input type="text" data-sym="${esc(r.symbol)}" data-f="text" maxlength="80" value="${esc(r.text)}" placeholder="Notiz, z. B. Kauf unter 40 €" aria-label="${esc(r.symbol)}: Notiz"></div>`).join('');
  return `<details class="td-plan" data-k="plan-${esc(it.id)}"><summary>Notizen für ${esc(it.plan.day)}</summary><div class="td-plan-rows">${rows}</div>
    <button type="button" class="btn small" data-act="todoPlan" data-id="${esc(it.id)}">Plan speichern</button></details>`;
}

function suggestion() {
  const m = S.market;
  if (!S.portfolio?.trades) return ['handeln', 'Zum Orderticket', 'Wie wäre es mit deinem ersten Kauf? Eine Limit-Order knapp über dem Briefkurs wird fast immer ausgeführt.'];
  if (m?.phase === 'continuous') return ['markt', 'Zum Markt', 'Die Börse ist offen – sieh dir die größten Bewegungen des Tages an oder sichere eine Position mit einem Stop-Loss ab.'];
  if (m?.after) return ['termine', 'Zum Plan', 'Abendhandel: Tippe im Prognose-Spiel auf den nächsten Tag und bereite deinen Plan für die Eröffnung vor.'];
  return ['battles', 'Zu den Battles', 'Zeit für ein Duell? Ein Schnell-Battle gegen den Index-Bot dauert nur ein paar Minuten.'];
}

/** Zwei Blöcke, dazwischen steht die Karte „Markt heute“: [Dringendes und heute Fälliges, alles Übrige] */
function listHtml() {
  if (!loggedIn()) return ['<div class="card"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button> – dann siehst du hier alles, was heute für dich ansteht: Abstimmungen, Hauptversammlungen, Tipps, Einladungen und Belohnungen.</p></div></div>', ''];
  if (!S.todo) return [skelHtml('cards', { n: 2, label: 'Deine Aufgaben werden geladen …' }), ''];
  const onb = onbOn();
  const rest = items().filter((i) => i.area !== 'onboarding');   // geführter Einstieg: eigene Karte (onboarding.js)
  // Während des Einstiegs nur ein Fortschrittssystem: Aufgaben, Erfolge, Stufen, Saisonziele und Rang eingeklappt
  const fold = onb ? rest.filter(folded) : [];
  const all = onb ? rest.filter((i) => !folded(i)) : rest;
  const by = Object.fromEntries(GROUPS.map(([k]) => [k, all.filter((i) => i.group === k)]));
  by.today.sort((a, b) => (b.area === 'remarkable') - (a.area === 'remarkable'));   // Vorschläge vom reMarkable oben (stabil)
  let html = onbCardHtml();
  const real = all.filter((i) => i.group !== 'start');
  if (!real.length) {
    const [view, btn, text] = suggestion();
    html += `<div class="card td-empty"><div class="body"><p class="td-done">${art('coffee', { cls: 'td-art' })}</p><h3>Alles erledigt</h3><p class="muted">${esc(text)}</p>
      <button type="button" class="btn" data-act="view" data-view="${view}" data-nofeedback>${esc(btn)}</button></div></div>`;
  }
  let first = '';
  for (const [k, label, ic] of GROUPS) {
    if (k === 'claim') { first = html; html = ''; }   // ab hier unter der Marktkarte
    const list = by[k];
    if (!list.length) continue;
    const cap = limits()[k] ?? Infinity;
    const open = expanded.has(k);
    const shown = open || list.length <= cap + 1 ? list : list.slice(0, cap);   // nie nur einen einzelnen Eintrag verstecken
    const more = list.length > shown.length || open && list.length > cap + 1
      ? `<button type="button" class="td-more" data-act="todoMore" data-k="${k}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
    html += `<section class="card td-group td-${k}" aria-label="${esc(label)}"><h3 class="td-gh">${icon(ic, { size: 18 })} ${esc(label)} <span class="td-gn">${int(list.length)}</span></h3>
      <ul class="td-list">${shown.map(itemHtml).join('')}</ul>${more}</section>`;
  }
  if (fold.length) {
    const q = S.todo?.quests;
    html += `<details class="card td-fold" data-k="td-fold"><summary>${icon('bars', { size: 16 })} Weitere Fortschritte <span class="muted small">(${esc([q?.n ? `Tagesaufgaben ${int(q.done)}/${int(q.n)}` : '', 'Stufen, Erfolge, Saisonziele'].filter(Boolean).join(' · '))}) – nach dem Einstieg wichtig</span></summary>
      <ul class="td-list">${fold.map(itemHtml).join('')}</ul></details>`;
  }
  const hid = S.todo.hidden ?? 0;
  if (hid) html += `<p class="muted small td-hidden">${int(hid)} ${hid === 1 ? 'Eintrag' : 'Einträge'} für heute ausgeblendet · <button type="button" class="linkish" data-act="todoUnhide">wieder einblenden</button></p>`;
  return [first, html];
}

/** Schlagzeilen mit kleinen Vorschaubildern (antippen öffnet den Lesemodus, newsread.js) */
function newsSnipHtml() {
  const list = (S.news ?? []).filter((n) => n?.title && !/^halt-/.test(String(n.id ?? ''))).slice(0, 3);
  if (!list.length) return '';
  const pics = newsPlans(list);
  return `<section class="card td-news" aria-label="Schlagzeilen"><h3 class="td-gh">${icon('news', { size: 18 })} Schlagzeilen</h3><ul class="td-list ill-snips">${list.map((n) => {
    const s = n.sentiment ?? 0;
    return `<li><button type="button" class="ill-snip ${s > 0.2 ? 'up' : s < -0.2 ? 'down' : ''}" data-act="newsRead" data-id="${esc(n.id ?? '')}">${illHtml(pics.get(String(n.id ?? n.title)))}<span class="ill-snip-t"><b>${esc(n.title)}</b><small class="muted">${esc(n.source ?? '')}${n.ts ? ` · ${esc(when(n.ts))}` : ''}</small></span></button></li>`;
  }).join('')}</ul><button type="button" class="td-more" data-act="view" data-view="news">Alle Nachrichten</button></section>`;
}

function render() {
  const el = $('#v-heute');
  if (!el) return;
  if (!el.querySelector('#tdHead')) {
    el.innerHTML = `<div class="page today"><div class="card today-card"><h2 class="card-h"><span class="ch-t">Mein Tag</span><button type="button" class="btn ghost small map-open" data-act="wiboMapOpen" aria-label="Karte von Wiborien öffnen">Karte</button></h2>
      <div id="tdScene" class="td-scene"><div id="tdScenePic"></div><div id="tdSceneT" class="td-scene-t"></div></div><div class="body"><div class="td-head" id="tdHead"></div><div id="tdNext"></div></div></div><div id="tdList" class="td-groups"></div><div id="tdMkt"></div><div id="tdList2" class="td-groups"></div><div id="tdNews"></div><div id="tdWhy"></div></div>`;
  }
  paintScene();
  patch($('#tdNews'), newsSnipHtml());
  mountTodayMap($('#tdMkt'));
  mountWhyCard($('#tdWhy'));
  patch($('#tdHead'), loggedIn() ? headHtml() : '<p class="muted">Dein Überblick über alles, was heute ansteht.</p>');
  patch($('#tdNext'), nextHtml());
  if (document.activeElement?.closest?.('.td-plan')) return;   // Plan wird gerade ausgefüllt: Eingaben nicht überschreiben
  const [first, rest] = listHtml();
  patch($('#tdList'), first);
  patch($('#tdList2'), rest);
}

// ================================================================ Sprung an die richtige Stelle
/** Zu einer Karte springen und sie kurz hervorheben (wartet, bis die Ansicht sie zeigt) */
export function flashAnchor(id, tries = 25) {
  const el = document.getElementById(id);
  if (!el || el.offsetParent === null) { if (tries > 0) setTimeout(() => flashAnchor(id, tries - 1), 150); return; }
  const field = el.matches('input, select, textarea');
  const card = (field ? el.closest('.tender, fieldset, form') : null) ?? el.closest('.card') ?? el;
  (field ? el : card).scrollIntoView({ block: field ? 'center' : 'start', behavior: 'smooth' });
  card.classList.remove('td-flash');
  void card.offsetWidth;
  card.classList.add('td-flash');
  setTimeout(() => card.classList.remove('td-flash'), 2200);
  if (field) el.focus({ preventScroll: true });
}

function openTarget(it) {
  const t = it.target ?? {};
  if (t.act === 'recap') { showRecap(S.profile?.recap); return; }
  if (t.act === 'tutorial') { changed('tutorial'); return; }
  if (t.act === 'paper') { go('news'); showPaper(); return; }
  if (t.act === 'coach') { openCoachChat('coach'); return; }
  if (t.act && ACTS.has(t.act)) { ACTS.get(t.act)(t); return; }
  if (t.symbol) {
    selectSymbol(t.symbol, { go: true });
    if (t.stab) setTimeout(() => document.querySelector(`#sTabs [data-stab="${CSS.escape(t.stab)}"]`)?.click(), 0);
    if (t.deriv) setTimeout(() => openDerivTicket(t.deriv), 60);
  } else if (t.view) {
    if (t.view === 'parlament' && t.tab) setPolTab(t.tab);
    go(t.view, t.tab ? { tab: t.tab } : t.area ? { area: t.area } : {});
    // erste Order im Einstieg: keine Aktie vorausgewählt – kurzer Hinweis, wie man einen Wert findet
    if (t.first) askPick();
    if (t.first) toast('Such dir einen Wert aus: eine Firma, die du kennst, oder einen Wert, dessen Kursziel über dem Kurs liegt. Ein Klick öffnet das Orderticket.', 'info', { title: 'Deine erste Order', ms: 7000 });
  }
  if (t.anchor) setTimeout(() => flashAnchor(t.anchor), 120);
}

async function act(type, id) {
  try {
    const r = await request(type, id ? { id } : {});
    S.todo = r.todo;
    changed('todo');
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}

export async function loadToday() {
  if (!loggedIn()) return;
  try { S.todo = (await request('todo')).todo; changed('todo'); } catch { /* egal */ }
}

function toggleText(el) {
  const open = el.classList.toggle('open');
  el.setAttribute('aria-expanded', String(open));
  el.title = open ? 'Text kürzen' : 'Ganzen Text zeigen';
}

export function initToday(nav) {
  go = nav;
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-act="todoText"]')) { e.preventDefault(); toggleText(e.target); }
  });
  initOnboarding(openTarget);
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="todo"]');
    if (!a) return;
    if (a.dataset.act === 'todoMore') {
      const k = a.dataset.k;
      if (expanded.has(k)) expanded.delete(k); else expanded.add(k);
      render();
      if (!expanded.has(k)) $(`#v-heute .td-${CSS.escape(k)}`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (a.dataset.act === 'todoText') { toggleText(a); return; }
    const id = a.dataset.id;
    const it = items().find((x) => x.id === id);
    if (a.dataset.act === 'todoGo') { if (it) openTarget(it); }
    else if (a.dataset.act === 'todoDecide') {
      try {
        const r = await request('todoDecide', { id, k: a.dataset.k });
        S.todo = r.todo; changed('todo');
        if (r.prefill) {
          prefill({ ...r.prefill, tif: 'gtc', why: a.dataset.k === 'hedge'
            ? 'Absichern: Ein Stop-Loss verkauft automatisch, wenn der Kurs unter den Auslöser fällt. Prüfe den Abstand – zu eng löst schon bei normalen Schwankungen aus.'
            : 'Nachkaufen: Das Limit steht beim letzten Kurs. Überlege, ob du nach der Meldung wirklich mehr von diesem Wert willst – und wie groß sein Anteil am Depot dann ist.' });
        } else toast('Entschieden: Du hältst die Position. Am nächsten Handelstag siehst du hier, wie es lief.', 'ok', { ms: 3500 });
      } catch (err) { toast(err.message, 'err'); }
    } else if (a.dataset.act === 'todoPlan') {
      const box = a.closest('.td-plan')?.querySelector('.td-plan-rows');
      const notes = [];
      for (const sel of box?.querySelectorAll('select[data-f="act"]') ?? []) {
        const sym = sel.dataset.sym;
        const text = box.querySelector(`input[data-f="text"][data-sym="${CSS.escape(sym)}"]`)?.value ?? '';
        if (sel.value || text.trim()) notes.push({ symbol: sym, act: sel.value, text });
      }
      try {
        const r = await request('todoPlan', { notes });
        S.todo = r.todo; changed('todo');
        const n = r.plan?.notes?.length ?? 0;
        toast(`Plan gespeichert: ${int(n)} ${n === 1 ? 'Notiz' : 'Notizen'}. Nach der Eröffnung siehst du hier, wie es lief.`, 'ok', { ms: 4000 });
      } catch (err) { toast(err.message, 'err'); }
    } else if (a.dataset.act === 'todoHide') {
      hiddenNow.add(id);
      if (await act('todoHide', id)) toast('Für heute ausgeblendet – ab 0 Uhr wieder sichtbar.', 'info', { ms: 3500 });
    } else if (a.dataset.act === 'todoUnhide') await act('todoUnhide');
    else if (a.dataset.act === 'todoClaim') {
      await leave(a.closest('.td-item'));
      const r = await act('todoClaim', id);
      if (!r) return;
      const c = r.claimed ?? {};
      toast(id === 'quests' ? `${int(c.n)} ${c.n === 1 ? 'erledigte Aufgabe' : 'erledigte Aufgaben'} – die +${int(c.xp)} XP waren schon gutgeschrieben.` : id === 'achievements' ? 'Gesehen – alle Erfolge findest du unter „Aufgaben & Ligen“.' : 'Gesehen.', 'gold', { title: 'Erledigt' });
      if (it?.target?.act === 'recap') showRecap(S.profile?.recap);
    }
  });
  on('todo', (m) => { S.todo = m.todo; changed('todo'); });
  sub('todo profile inbox dms', () => { paintCounts(); const done = noteDone(); if (S.view === 'heute') { render(); celebrateDone(done); } });
  sub('portfolio', () => { if (S.view === 'heute' && loggedIn()) patch($('#tdHead'), headHtml()); });
  sub('news', () => { if (S.view === 'heute') patch($('#tdNews'), newsSnipHtml()); });
  let lastPhase = null;
  sub('market', () => {
    if (S.view !== 'heute' || !loggedIn()) return;
    const ph = `${S.market?.phase}|${S.market?.after ?? ''}`;
    if (ph !== lastPhase) { lastPhase = ph; render(); }
  });
}

export function showToday() {
  render();
  paintCounts();
  loadToday();
}
