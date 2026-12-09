// Einführung für neue Spieler: kurze Schritt-für-Schritt-Tour mit hervorgehobenen Bereichen (Coachmarks).
import { art } from './art.js';
import { S } from './state.js';
import { esc, $, eur } from './util.js';

/** Lage der Börse jetzt – damit der erste Eindruck bei geschlossener Börse nicht „kaputt“ wirkt */
export function marketNowText(m = S.market) {
  if (!m) return '';
  if (m.phase === 'continuous') return 'Gerade läuft der fortlaufende Handel – Orders werden sofort ausgeführt, wenn jemand zu deinem Preis handelt.';
  if (m.phase === 'preopen' || m.phase === 'opening') return 'Gerade läuft die Vorbörse: Orders sammeln sich für die Eröffnungsauktion.';
  if (m.phase === 'closing') return 'Gerade läuft die Schlussauktion.';
  if (m.after === 'weekend') return 'Die Börse ist gerade zu (Wochenende oder Feiertag), aber der Wochenendhandel läuft: Ein Market Maker kauft und verkauft sofort – mit etwas breiterer Spanne. Oder du merkst Orders für die Eröffnung vor.';
  if (m.after === 'evening') return 'Die Börse hat für heute geschlossen, aber der Abendhandel läuft: Ein Market Maker kauft und verkauft sofort. Oder du merkst Orders für die Eröffnung vor.';
  return 'Die Börse ist gerade geschlossen. Das ist normal – du kannst trotzdem alles vorbereiten und Orders für die Eröffnung vormerken.';
}

/** Wie eine Order gerade ankommt – passend zur Börsenzeit (kein „Abendhandel – sofort“, wenn es ihn gerade nicht gibt) */
export function orderNowText(m = S.market) {
  if (!m || m.phase === 'continuous') return 'Gerade läuft der Handel: Deine Order wird ausgeführt, sobald jemand zu deinem Preis handelt.';
  if (m.phase === 'preopen' || m.phase === 'opening' || m.phase === 'closing') return 'Gerade läuft eine Auktion: Deine Order wird gesammelt und zum Auktionskurs ausgeführt.';
  if (m.after) return `Die Börse ist zu: Oben im Ticket wählst du „${m.after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} – sofort“ oder „Für Eröffnung vormerken“.`;
  return 'Die Börse ist zu: Deine Order wird für die Eröffnung vorgemerkt und gilt bis zur Ausführung.';
}

// Rundgang: vier Karten (Ziel, Börsenuhr, Order, Mein Tag). Alles Weitere erklärt sich beim ersten Besuch des Bereichs
// („Neu für dich“) und im Handbuch – früher waren es acht Karten mit über 30 Fachbegriffen.
const STEPS = () => [
  { view: 'markt', sel: null, title: 'Willkommen in Wiborien!',
    text: `Du startest mit ${eur(S.info?.startCash ?? 100000, 0)} Spielgeld. Ziel: dein Depot über eine Saison von drei Monaten klüger wachsen lassen als die anderen – in der Liga zählt allein die Rendite. Der Rundgang hat vier Karten.` },
  { view: 'markt', sel: () => '#phase', title: 'Die Börsenuhr',
    text: `Gehandelt wird werktags zu festen Zeiten, mit einer Auktion zur Eröffnung und zum Schluss. ${marketNowText()}` },
  { view: 'handeln', sel: () => '#ticketCard', title: 'Eine Order aufgeben',
    text: `Wähle einen Wert, Kaufen oder Verkaufen und die Stückzahl. Eine Limit-Order legt deinen Höchstpreis fest. ${orderNowText()}` },
  { view: 'heute', sel: () => '#v-heute .today', title: 'Mein Tag',
    text: 'Hier steht, was für dich ansteht – mit einem Knopf, der direkt hinführt. Dein Einstieg verteilt sich auf die ersten Handelstage: jeden Tag ein, zwei kleine Schritte, auch abends und am Wochenende machbar. Viel Erfolg!' },
];

let idx = 0;
let box = null;
let navigate = () => {};
let finish = () => {};

function place() {
  const steps = STEPS();
  const st = steps[idx];
  const target = st.sel ? $(st.sel()) : null;
  const spot = box.querySelector('.tour-spot');
  const card = box.querySelector('.tour-card');
  card.innerHTML = `${idx === 0 ? `<div class="dlg-art">${art('cap', { cls: 'dlg-art-i' })}</div>` : ''}<p class="muted small">Schritt ${idx + 1} von ${steps.length}</p><h2 id="tourTitle">${esc(st.title)}</h2><p>${esc(st.text)}</p>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-tour="skip">Überspringen</button>
    ${idx > 0 ? '<button type="button" class="btn ghost" data-tour="back">Zurück</button>' : ''}
    <button type="button" class="btn" data-tour="next">${idx === steps.length - 1 ? 'Los geht’s' : 'Weiter'}</button></div>`;
  const has = !!target && target.offsetParent !== null;
  box.classList.toggle('nospot', !has);
  if (has) {
    target.scrollIntoView({ block: 'nearest' });
    // nicht unter der festen Kopfzeile verstecken
    const hdr = $('header.top')?.getBoundingClientRect().bottom ?? 0;
    const r0 = target.getBoundingClientRect();
    if (r0.top < hdr + 6 && r0.height < window.innerHeight - hdr) window.scrollBy(0, r0.top - hdr - 8);
    const r = target.getBoundingClientRect();
    const pad = 6;
    const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad);
    const h = Math.min(window.innerHeight - top - 4, r.height + pad * 2), w = Math.min(window.innerWidth - left - 4, r.width + pad * 2);
    Object.assign(spot.style, { display: 'block', top: `${top}px`, left: `${left}px`, width: `${w}px`, height: `${h}px` });
    const ch = card.offsetHeight, cw = card.offsetWidth;
    let ct = top + h + 10;
    if (ct + ch > window.innerHeight - 8) ct = Math.max(8, top - ch - 10);
    if (ct + ch > window.innerHeight - 8 || ct < 8) ct = Math.max(8, window.innerHeight - ch - 8);
    let cl = Math.max(8, Math.min(window.innerWidth - cw - 8, left));
    // hohes Ziel: Karte daneben statt darüber legen, wenn Platz ist
    if (h > window.innerHeight * 0.5) {
      if (left + w + cw + 16 < window.innerWidth) { cl = left + w + 12; ct = Math.max(8, top); }
      else if (left - cw - 12 > 8) { cl = left - cw - 12; ct = Math.max(8, top); }
    }
    Object.assign(card.style, { top: `${ct}px`, left: `${cl}px`, transform: 'none' });
  } else {
    spot.style.display = 'none';
    Object.assign(card.style, { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' });
  }
  card.querySelector('[data-tour="next"]').focus();
}

function go(i) {
  const steps = STEPS();
  if (i >= steps.length) { end(true); return; }
  idx = Math.max(0, i);
  navigate(steps[idx].view);
  requestAnimationFrame(() => requestAnimationFrame(place));
}

function end(done) {
  box?.remove();
  box = null;
  window.removeEventListener('resize', onResize);
  finish(done);
}
const onResize = () => { if (box) place(); };

/** Tour starten. nav(view) wechselt die Ansicht, onEnd(fertig) wird am Ende aufgerufen. */
export function startTour(nav, onEnd) {
  navigate = nav; finish = onEnd;
  box?.remove();
  box = document.createElement('div');
  box.className = 'tour';
  box.innerHTML = '<div class="tour-spot" aria-hidden="true"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitle"></div>';
  document.body.append(box);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    if (b.dataset.tour === 'next') go(idx + 1);
    else if (b.dataset.tour === 'back') go(idx - 1);
    else end(false);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); end(false); }
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll('button')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  window.addEventListener('resize', onResize);
  go(0);
}
