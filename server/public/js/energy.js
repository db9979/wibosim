// Energielage Wiborien: kompakte Karte mit Energieindex, Strommix, Preis, Verbrauch und Gas – jeweils gegenüber dem jahreszeitlich Üblichen.
// Die Werte stammen aus öffentlichen Energiedaten (Quellen: Hilfe → Datenquellen) und wirken über den Server sanft auf Kurse und Stimmung.
import { api } from './net.js';
import { gl } from './ui.js';
import { paint, lineChart } from './charts.js';
import { esc, num, int, when } from './util.js';
import { icon } from './icons.js';

let cache = null, triedAt = 0, pending = null;
const MAX_AGE = 120_000;

/** Daten holen (höchstens alle 2 Minuten neu); onChange wird nach dem Laden aufgerufen */
export function loadEnergy(onChange, force = false) {
  if (pending) return pending;
  if (!force && Date.now() - triedAt < MAX_AGE) return Promise.resolve(cache);
  triedAt = Date.now();
  pending = api('/api/energy', { auth: false })
    .then((v) => { cache = v; onChange?.(v); return v; })
    .catch(() => cache)
    .finally(() => { pending = null; });
  return pending;
}
export const energyCached = () => cache;

const dm = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.` : '');
const signed = (x, d = 0, unit = ' %') => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x), d)}${unit}` : '–');
/** Abweichung einfärben: angespannt (teurer, knapper) warm, entspannt kühl */
const tone = (x, eps = 0) => (x > eps ? 'en-hi' : x < -eps ? 'en-lo' : 'en-mid');

/** Kurzurteil zum Index */
export function energyMood(index) {
  if (!Number.isFinite(index)) return ['ruhig', 'en-mid'];
  if (index >= 115) return ['stark angespannt', 'en-hi'];
  if (index >= 105) return ['angespannt', 'en-hi'];
  if (index > 95) return ['ausgeglichen', 'en-mid'];
  if (index > 85) return ['entspannt', 'en-lo'];
  return ['sehr entspannt', 'en-lo'];
}

const STRENGTH = { leicht: 'leicht', spuerbar: 'spürbar', stark: 'stark' };

function kpi(label, value, sub, cls = '', tip = '') {
  return `<div${tip ? ` title="${esc(tip)}"` : ''}><small>${label}</small><b class="${cls}">${value}</b><small>${sub}</small></div>`;
}
/** Tooltip zur Herkunft des Füllstands der Gasspeicher */
const STORAGE_TIP = {
  messwert: 'Messwert der echten Gasspeicher – das Spiel rechnet mit ihm (Gaspreis, Meldungen, Konjunktur).',
  angleichung: 'Messwert der echten Gasspeicher: Das Spielmodell gleicht sich im Handel schrittweise an, ohne Sprung im Gaspreis.',
  modell: 'Spielmodell – derzeit kein aktueller Messwert der echten Gasspeicher.',
};

function mixHtml(mix) {
  if (!mix?.length) return '';
  const parts = mix.filter((m) => m.share > 0.004);
  return `<div class="en-mix" role="img" aria-label="Strommix: ${esc(parts.map((m) => `${m.name} ${num(m.share * 100, 0)} Prozent`).join(', '))}">
    ${parts.map((m) => `<span class="en-${esc(m.key)}" style="width:${(m.share * 100).toFixed(1)}%" title="${esc(m.name)} ${num(m.share * 100, 0)} %"></span>`).join('')}</div>
    <ul class="en-legend">${parts.map((m) => `<li><i class="en-${esc(m.key)}" aria-hidden="true"></i>${esc(m.name)} <b>${num(m.share * 100, 0)} %</b></li>`).join('')}</ul>`;
}

function effectsHtml(v) {
  const chip = (name, pct) => `<span class="chip ${pct > 0 ? 'pos' : 'neg'}">${esc(name)} ${signed(pct, 1)}</span>`;
  const gas = Number.isFinite(v.gasPct) && Math.abs(v.gasPct) >= 0.1 ? chip('Erdgas (GAS)', v.gasPct) : '';
  if (v.effects?.length || gas) return `<div class="chips">${(v.effects ?? []).map((x) => chip(x.name, x.pct)).join('')}${gas}</div>`;
  if (v.active && v.goals?.length) return `<p class="muted small">Noch nicht eingepreist – angestrebt, wird über die nächsten Handelsstunden allmählich wirksam:</p><div class="chips">${v.goals.map((x) => chip(x.name, x.pct)).join('')}</div>`;
  return '<p class="muted small">Derzeit keine nennenswerte Wirkung auf die Kurse.</p>';
}

/**
 * HTML der Energie-Karte (ohne äußere .card). opt.compact: nur Kopf, Kennzahlen und Wirkung (für „Konjunktur“).
 * @param {object|null} v Antwort von GET /api/energy
 */
export function energyHtml(v, { compact = false } = {}) {
  if (!v) return `<h2 class="h4">${icon('bolt')} Energielage Wiborien</h2><p class="muted">Energiedaten werden geladen …</p>`;
  if (!v.on) return `<h2 class="h4">${icon('bolt')} Energielage Wiborien</h2><p class="muted">Die Energiedaten sind derzeit abgeschaltet – Strom und Gas wirken nicht auf die Kurse.</p>`;
  const [mood, moodCls] = energyMood(v.index);
  const P = v.power, G = v.gas, St = v.storage;
  const head = `<h2 class="h4">${icon('bolt')} Energielage Wiborien</h2>
    <div class="en-head">
      <div class="en-idx"><small>${gl('Energieindex', 'Energieindex')}</small><b class="${moodCls}">${num(v.index, 1)}</b><span class="badge-s ${moodCls}">${mood}</span></div>
      <p class="small muted">100 = jahreszeitlich üblich. Über 100: Strom und Gas sind knapper oder teurer als sonst um diese Zeit – das belastet energiehungrige Branchen und hebt die Stimmung der Versorger.
        ${v.active ? `Wirkung: <b>${esc(STRENGTH[v.strength] ?? v.strength)}</b>.` : '<b>Derzeit keine frischen Daten – der Index wirkt neutral.</b>'}</p>
    </div>`;
  const kp = [];
  if (P?.price) kp.push(kpi('Strompreis (7 Tage)', `${int(P.price.now)} €/MWh`, `üblich ${int(P.price.normal)} · ${signed((P.price.now / P.price.normal - 1) * 100)}`, tone(P.price.now / P.price.normal - 1, 0.1)));
  if (P?.load) kp.push(kpi('Stromverbrauch', `${num(P.load.now / 1000, 1)} GW`, `üblich ${num(P.load.normal / 1000, 1)} · ${signed(P.load.dev * 100, 1)}`, tone(P.load.dev, 0.02)));
  if (P?.ren) kp.push(kpi('Ökostrom-Anteil', `${num(P.ren.now * 100, 0)} %`, `üblich ${num(P.ren.normal * 100, 0)} · ${signed(P.ren.dev, 1, ' Pp.')}`, tone(-P.ren.dev, 3)));
  if (G) kp.push(kpi(`Gasverbrauch KW ${int(G.kw)}`, `${int(G.now)} GWh/Tag`, `üblich ${int(G.normal)} · ${signed(G.dev * 100)}`, tone(G.dev, 0.05)));
  // Gasspeicher: dieselbe Zahl wie unter „Konjunktur & Zinsen“ und beim Erdgas (Messwert, sonst Spielmodell – siehe Tooltip)
  if (St) kp.push(kpi(St.source === 'modell' ? 'Gasspeicher (Spielmodell)' : 'Gasspeicher', `${num(St.now, 0)} %`, `${esc(St.refLabel ?? 'Vorjahr')} ${num(St.ref, 0)} · ${signed(St.dev, 0, ' Pp.')}`, tone(-St.dev, 3), STORAGE_TIP[St.source] ?? ''));
  const kpis = kp.length ? `<div class="kpis en-kpis">${kp.join('')}</div>` : '<p class="muted small">Noch keine Messwerte.</p>';
  const eff = `<h3 class="h4 en-sub">Wirkung auf die Börse</h3>${effectsHtml(v)}`;
  if (compact) return `${head}${kpis}${eff}`;
  const stamp = v.fetchedAt ? `Stand ${when(v.fetchedAt)}${P?.dates ? ` · Strom ${dm(P.dates[0])}–${dm(P.dates[1])}` : ''}${G ? ` · Gas KW ${int(G.kw)}` : ''}${St?.date ? ` · Speicher ${dm(St.date)}` : ''}` : 'Noch kein Abruf';
  const stampDot = stamp.endsWith('.') ? stamp : `${stamp}.`;
  return `${head}${kpis}
    ${P?.mix?.length ? `<h3 class="h4 en-sub">Strommix der letzten 7 Tage</h3>${mixHtml(P.mix)}` : ''}
    <div class="grid2 en-charts">
      <div><h3 class="h4 en-sub">Strompreis je Tag</h3><div class="chart-wrap mini"><canvas id="enPriceChart" role="img" aria-label="Strompreis je Tag der letzten Woche gegenüber dem Üblichen"></canvas></div></div>
      <div><h3 class="h4 en-sub">Gasverbrauch je Woche</h3><div class="chart-wrap mini"><canvas id="enGasChart" role="img" aria-label="Gasverbrauch je Kalenderwoche gegenüber dem Üblichen"></canvas></div></div>
    </div>
    ${eff}
    <p class="muted small en-foot">${stampDot} Der Index folgt echten, öffentlichen Strom- und Gasdaten und vergleicht sie mit denselben Wochen früherer Jahre; Kurse ändern sich dadurch nur allmählich und begrenzt.${St ? ' Der Gasspeicher ist überall dieselbe Zahl: der Messwert, solange einer vorliegt, sonst das Spielmodell.' : ''} <button type="button" class="linkish" data-help="energielage">Erklärung &amp; Datenquellen</button></p>`;
}

/** Diagramme nach dem Einfügen von energyHtml zeichnen */
export function paintEnergy(v) {
  if (!v?.on) return;
  const P = v.power, G = v.gas;
  const pc = document.getElementById('enPriceChart');
  if (pc) {
    const days = P?.days ?? [];
    paint(pc, lineChart([{ name: 'Strompreis', color: 'var(--gold)', points: days.map((d, i) => ({ x: i, y: d.price, d: d.date })) }], {
      hlines: P?.price?.normal ? [{ y: P.price.normal, label: `üblich ${int(P.price.normal)}` }] : [], yMin: 0,
      endLabel: days.length > 1 && Number.isFinite(days.at(-1).price) ? `${int(days.at(-1).price)} €` : '',
      yFmt: (y) => int(Math.abs(y) < 0.5 ? 0 : y), xTicks: days.length ? [0, days.length - 1] : undefined, xFmt: (i) => dm(days[i]?.date),
      hoverFmt: (p) => `${dm(p.d)}: ${int(p.y)} €/MWh`, empty: 'Keine Strompreise',
    }));
  }
  const gc = document.getElementById('enGasChart');
  if (gc) {
    const w = G?.weeks ?? [];
    paint(gc, lineChart([
      { name: 'dieses Jahr', points: w.map((x) => ({ x: x.kw, y: x.now })) },
      { name: 'üblich', dash: [5, 4], points: w.filter((x) => Number.isFinite(x.normal)).map((x) => ({ x: x.kw, y: x.normal })) },
    ], { legend: true, yMin: 0, yFmt: (y) => int(Math.abs(y) < 0.5 ? 0 : y), xFmt: (k) => `KW ${k}`, hoverFmt: (p) => `KW ${p.x}: ${int(p.y)} GWh/Tag`, empty: 'Keine Gasdaten' }));
  }
}
