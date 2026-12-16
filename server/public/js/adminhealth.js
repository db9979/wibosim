// Admin-Menü: Karte „Marktgesundheit“ unter Betrieb – je Kennzahl Ampel, Wert, kleiner Verlauf der letzten 30 Handelstage
// mit den Ampelgrenzen als Hilfslinien und eine kurze Erklärung; dazu der heutige Stand. Misst die Wirkung der Kursregeln
// (Korridor nach Volatilität, schnellere Rückkehr zum inneren Wert, gleitender Preisabschlag) im echten Spiel.
// Server: src/markthealth.js, GET /api/admin/markthealth. Eigenständig wie adminremarkable.js (data-mgh).
import { api } from './net.js';
import { esc, int, num } from './util.js';
import { paint, lineChart } from './charts.js';
import { fold } from './adminhead.js';

let st = null, err = '';

const AMPEL = { gruen: 'grün', gelb: 'gelb', rot: 'rot', offen: 'offen' };
const pctS = (x, d = 1) => (Number.isFinite(x) ? `${num(x * 100, d)} %` : '–');
/** Wert einer Kennzahl je Einheit */
function fmt(k, v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  if (k.einheit === 'Anteil') return pctS(v, k.key === 'abstand' || k.key === 'lager' ? 1 : 0);
  if (k.einheit === 'Anzahl') return int(v);
  return num(v, 1);
}
const isPct = (k) => k.einheit === 'Anteil';

export function healthAdminHtml() {
  setTimeout(load, 0);
  return `<div class="mgh" id="mghCard" aria-live="polite">${body()}</div>`;
}

function klassen(obj, f = (v) => int(v)) {
  if (!obj || !st) return '';
  return st.klassen.map(({ k, label }) => (obj[k] === null || obj[k] === undefined ? '' : `${esc(label)} ${f(obj[k])}`)).filter(Boolean).join(' · ');
}

function detailHtml(k) {
  const d = k.detail;
  if (!d) return '';
  if (k.key === 'halts') return `${klassen(d.jeKlasse)} · ${int(d.betroffeneWerte)} Werte betroffen`;
  if (k.key === 'abstand') return `Mittel ${pctS(d.mittel)} · größter ${pctS(d.max)}`;
  if (k.key === 'lager') return `${klassen(d.jeKlasse, (v) => pctS(v[0], 0))} · Aktien-Bestand ÷ Stückzahl: Median ${pctS(d.aktienBestandMedian, 3)}, größter ${pctS(d.aktienBestandMax, 2)} (grün bis ${pctS(d.grenzenAktien.median.gruen, 0)} / ${pctS(d.grenzenAktien.max.gruen, 0)})`;
  if (k.key === 'spruenge' || k.key === 'skew') { const { crypto, ...rest } = d.jeKlasse ?? {}; return `letzter Tag: ${klassen(rest) || 'keine'} (Krypto ohne Minutenprobe)`; }
  if (k.key === 'ersatz') return `${int(d.ersatz)} Ersatztexte, ${int(d.antworten)} Antworten`;
  return '';
}

function tileHtml(k, i) {
  const g = k.grenzen;
  const lim = `grün bis ${fmt(k, g.gruen)}, gelb bis ${fmt(k, g.gelb)}`;
  const det = detailHtml(k);
  return `<article class="mgh-tile a-${esc(k.ampel)}">
    <h3 class="mgh-h"><span class="mw-sdot s-${esc(k.ampel)}" aria-hidden="true"></span>${esc(k.label)}</h3>
    <p class="mgh-v"><b class="num">${fmt(k, k.wert)}</b> <span class="mgh-amp">${esc(AMPEL[k.ampel] ?? k.ampel)}</span></p>
    <p class="small muted">${esc(k.basis)} · ${esc(lim)}</p>
    <div class="mgh-chart"><canvas data-mgh-chart="${i}" role="img" aria-label="${esc(k.label)}: Verlauf der letzten ${int(k.reihe.length)} Handelstage"></canvas></div>
    ${det ? `<p class="small mgh-det">${det}</p>` : ''}
    <p class="small muted">${esc(k.erklaerung)}</p>
  </article>`;
}

function todayHtml() {
  const h = st.heute;
  const lag = Object.entries(h.lager ?? {}).filter(([k, x]) => x && k !== 'crypto').map(([, x]) => x[0]);
  return `<div class="kpis mgh-today">
    <div><small>Handelsstopps heute</small><b>${int(h.stoppsEinzeln)}</b><small>${h.marktweit ? `${int(h.marktweit)} marktweit · ` : ''}${int(h.betroffeneWerte)} Werte</small></div>
    <div><small>Abstand innerer Wert</small><b>${pctS(h.abstand.median)}</b><small>Median jetzt, größter ${pctS(h.abstand.max, 0)}</small></div>
    <div><small>Lager Market Maker</small><b>${lag.length ? pctS(Math.max(...lag), 0) : '–'}</b><small>höchstes Klassenmittel jetzt, ohne Krypto</small></div>
    <div><small>Kurssprünge heute</small><b>${int(h.spruenge)}</b><small>Abschlag: ${int(h.abschlagSpruenge)}</small></div>
    <div><small>Ersatztexte heute</small><b>${h.sprachmodell ? pctS(h.sprachmodell.anteil, 0) : '–'}</b><small>${h.sprachmodell ? `${int(h.sprachmodell.ersatz)} von ${int(h.sprachmodell.ersatz + h.sprachmodell.antworten)}` : 'kein Sprachmodell'}</small></div>
  </div>`;
}

function body() {
  const head = '<div class="admin-actions"><button type="button" class="btn ghost small" data-mgh="reload">Neu laden</button></div>';
  if (err) return `${head}<p class="err-line">${esc(err)}</p>`;
  if (!st) return `${head}<p class="muted small">Kennzahlen werden geladen …</p>`;
  const n = st.tage.length;
  return `<p class="small">Wie ruhig und geordnet läuft der Markt? Gemessen an jedem Handelsschluss, aufbewahrt ${int(st.aufbewahrt)} Handelstage${n ? `, aufgezeichnet seit Tag ${int(st.aufzeichnungAb)}` : ''}. Die Ampel zählt nur abgeschlossene Tage.</p>
    ${head}
    <h3 class="mgh-sub">Heute bisher <small class="muted">Handelstag ${int(st.tag)}</small></h3>
    ${todayHtml()}
    ${n ? '' : '<p class="muted small">Noch kein abgeschlossener Handelstag aufgezeichnet – der erste Verlauf erscheint nach dem nächsten Handelsschluss.</p>'}
    <div class="mgh-grid">${st.kennzahlen.map(tileHtml).join('')}</div>
    ${fold('mghHow', 'So wird gemessen', `<ul class="small">
      <li>Handelsstopps: jede Volatilitätsunterbrechung eines Werts; marktweite Unterbrechungen (alle Werte zugleich) zählen getrennt.</li>
      <li>Abstand: |Kurs ÷ innerer Wert − 1| je Aktie am Handelsschluss, davon der Median – wie die Marktprüfung im Dauerlauf.</li>
      <li>Lager: Preisabschlag des Market Makers im Verhältnis zu seiner Grenze, je Anlageklasse gemittelt.</li>
      <li>Kurssprünge: einmal je Minute die Mitte aus Geld und Brief; ab ${klassen(st.grenzen.sprung, (v) => pctS(v, 2))}.</li>
      <li>Preisabschlag: Änderung um mindestens ${num(st.grenzen.abschlagSprung * 100, 1)} Prozentpunkte in einer Minute.</li>
      <li>Ersatztexte: Vorlagen statt Antworten des Sprachmodells, über die letzten ${int(st.ampelTage)} Handelstage.</li>
    </ul>`)}`;
}

function draw() {
  for (const el of document.querySelectorAll('.mgh')) el.innerHTML = body();
  if (!st) return;
  for (const c of document.querySelectorAll('[data-mgh-chart]')) {
    const k = st.kennzahlen[Number(c.dataset.mghChart)];
    if (!k) continue;
    const f = isPct(k) ? 100 : 1;
    const pts = k.reihe.filter((p) => Number.isFinite(p.wert)).map((p) => ({ x: p.tag, y: p.wert * f }));
    const yf = (v) => (isPct(k) ? `${num(v, 0)} %` : num(v, Number.isInteger(v) ? 0 : 1));
    paint(c, lineChart([{ name: k.label, points: pts }], {
      yMin: 0, empty: 'Noch keine Daten',
      hlines: [{ y: k.grenzen.gruen * f, color: 'var(--up)' }, { y: k.grenzen.gelb * f, color: 'var(--gold)' }],
      xTicks: pts.length ? [pts[0].x, pts[pts.length - 1].x] : [], xFmt: (x) => `Tag ${int(x)}`, yFmt: yf,
      hoverFmt: (p) => `Tag ${int(p.x)}: ${isPct(k) ? `${num(p.y, 1)} %` : num(p.y, 1)}`,
    }));
  }
}

async function load() {
  try { st = await api('/api/admin/markthealth'); err = ''; } catch (e) { err = e.message; }
  draw();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mgh]');
  if (!b) return;
  e.preventDefault();
  load();
});
