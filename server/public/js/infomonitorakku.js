// Infomonitor › Diagnose: Akku-Kurve (bis 30 Tage, ein Punkt je Stunde), gemessener Verbrauch in %/Tag und mAh/Tag ohne
// Ladezeiten, Prognose mit Datum und die Schätzung, was am meisten Strom kostet (Server: src/eink/akku.js, Feld akku in
// GET /api/eink). Kurve im Stil der Depotlinie (.dp-spark): dünne Linie, gestrichelte Hilfslinien, Ladezeiten hinterlegt.
import { esc, int, num, date, wdDate } from './util.js';
import { why } from './infomonitordiag.js';

const W = 600, H = 170, PT = 8, PB = 22, PL = 30;
const GAP_MIN = 36 * 60;   // längere Pause ohne Punkt (Gerät aus): Linie unterbrechen, wie in akku.js

function curveSvg(a, nowTs) {
  const pts = a.pts ?? [];
  if (pts.length < 2) return '';
  const t0 = pts[0][0], tl = pts.at(-1)[0], tn = Math.max(tl, Math.floor(nowTs / 60_000));
  // rechts Platz für die Prognose: ein Viertel der Breite, höchstens bis zum geschätzten Leerstand
  const left = Number.isFinite(a.left) && a.left > 0 && !a.charging ? a.left : null;
  const ahead = left ? Math.min((tn - t0) * 0.33, left * 1440) : 0;
  const t1 = tn + ahead;
  const X = (m) => PL + ((m - t0) / Math.max(1, t1 - t0)) * (W - PL - 4);
  const Y = (v) => PT + (1 - v / 100) * (H - PT - PB);
  const o = [];
  for (const v of [0, 25, 50, 75, 100]) {
    o.push(`<path class="ek-akku-grid" d="M${PL} ${Y(v).toFixed(1)}H${W - 4}"/>`);
    o.push(`<text class="ek-akku-ax" x="${PL - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  // Ladezeiten hinterlegen (Punkt mit Ladekennung oder Anstieg um mehr als einen Prozentpunkt)
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    if (q[2] || p[2] || q[1] > p[1] + 1) o.push(`<rect class="ek-akku-chg" x="${X(p[0]).toFixed(1)}" y="${PT}" width="${Math.max(2, X(q[0]) - X(p[0])).toFixed(1)}" height="${H - PT - PB}"/>`);
  }
  // Linie, bei langen Pausen unterbrochen
  let d = '';
  pts.forEach((p, i) => { d += `${i && p[0] - pts[i - 1][0] <= GAP_MIN ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`; });
  o.push(`<path class="ek-akku-l" d="${d}"/>`);
  const last = pts.at(-1);
  if (left && ahead > 0) {
    const endM = tl + ahead + (tn - tl);
    const endV = Math.max(0, last[1] - (a.perDay ?? 0) * ((endM - tl) / 1440));
    o.push(`<path class="ek-akku-pro" d="M${X(tl).toFixed(1)},${Y(last[1]).toFixed(1)}L${X(endM).toFixed(1)},${Y(endV).toFixed(1)}"/>`);
  }
  o.push(`<circle class="ek-akku-dot" cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="3.5"/>`);
  // Achse: erster Tag, Mitte, heute
  const lab = (m, anchor) => `<text class="ek-akku-ax" x="${X(m).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${esc(date(m * 60_000))}</text>`;
  o.push(lab(t0, 'start'));
  if (tn - t0 > 3 * 1440) o.push(lab(t0 + (tn - t0) / 2, 'middle'));
  o.push(`<text class="ek-akku-ax" x="${X(tn).toFixed(1)}" y="${H - 6}" text-anchor="${ahead > 0 ? 'middle' : 'end'}">jetzt</text>`);
  const days = Math.max(1, Math.round((tl - t0) / 1440));
  const label = `Akkustand über ${int(days)} Tag${days === 1 ? '' : 'e'}: von ${int(pts[0][1])} % auf ${int(last[1])} %`;
  return `<figure class="ek-akku-fig"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" focusable="false">${o.join('')}</svg>
    <figcaption class="muted small"><span><i class="ek-akku-key l"></i> Akkustand</span>${pts.some((p) => p[2]) || pts.some((p, i) => i && p[1] > pts[i - 1][1] + 1) ? '<span><i class="ek-akku-key c"></i> geladen</span>' : ''}${left && ahead > 0 ? '<span><i class="ek-akku-key p"></i> Prognose</span>' : ''}</figcaption></figure>`;
}

const SPLIT = [['wifi', 'WLAN-Zeit'], ['draw', 'Zeichnen'], ['wait', 'Warten (wach)'], ['sleep', 'Tiefschlaf']];

/** Karte „Akku“ im Reiter Diagnose (auch ohne Firmware-Diagnose: der Verlauf kommt bei jedem Abruf mit) */
export function akkuHtml(d, nowTs = Date.now()) {
  const a = d.akku;
  if (!a) return '';
  const c = a.costs;
  const measured = Number.isFinite(a.perDay);
  const kv = [
    ['Verbrauch', measured ? `<span class="num">${num(a.perDay, 1)} %/Tag</span>` : '<span class="muted">wird gemessen</span>'],
    ['in mAh', measured ? `<span class="num">${num(a.mahDay, 1)} mAh/Tag</span>` : '–'],
    ['Reicht bis', a.charging ? 'lädt gerade' : Number.isFinite(a.until) ? `<span class="num">${esc(wdDate(a.until))}</span>` : a.left === 999 ? 'viele Monate' : '–'],
    ['Gemessen', `<span class="num">${num(a.measured, 1)} Tage</span>${a.charges ? ` <span class="muted">· ${int(a.charges)}× geladen</span>` : ''}`],
  ];
  const parts = c?.parts?.length ? `<ul class="ek-akku-parts">${c.parts.map((x) => `<li><span>${esc(x.label)}</span><span class="ek-akku-bar" aria-hidden="true"><i style="width:${Math.max(1, Math.min(100, x.pct))}%"></i></span><b class="num">${int(x.pct)} %</b></li>`).join('')}</ul>` : '';
  const split = c?.split ? `<p class="small muted">Nach Zustand: ${SPLIT.filter(([k]) => c.split[k] > 0).map(([k, l]) => `${esc(l)} <span class="num">${int(c.split[k])} %</span>`).join(' · ')}</p>` : '';
  return `<section class="eink-card soft ek-wide ek-akku"><h3>Akku <small class="muted">letzte ${int(a.days)} Tage · ${esc(a.text ?? '')}</small></h3>
    ${curveSvg(a, nowTs) || '<p class="muted small">Die Kurve erscheint nach ein paar Abrufen – höchstens ein Punkt je Stunde.</p>'}
    <dl class="kv-row ek-kv">${kv.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${d.stretch > 1 ? `<p class="small"><b>Akku schwach: Takt gestreckt</b> – ${d.stretch >= 4 ? 'unter 10 %' : 'unter 20 %'} holt das Gerät nur noch alle <span class="num">${int(d.stretch)}</span>-mal so lange ein neues Bild (höchstens alle 4 Stunden), am Netzteil wieder normal. Die Prognose oben rechnet mit dem bisherigen Verbrauch und ist damit eher zu knapp. Ab Firmware 1.6.0.</p>` : ''}
        ${c?.hint ? `<p class="small"><b>Größter Posten:</b> ${esc(c.hint)}</p>` : ''}
    ${parts}${split}
    ${why(`Der Verbrauch wird aus der Kurve gemessen: nur Zeiten, in denen der Akku sinkt – Ladezeiten und lange Pausen (Gerät aus) zählen nicht. mAh mit etwa ${int(a.capacity)} mAh Nennkapazität. Die Anteile sind eine Schätzung aus der Zahl der Weckabrufe je Seite und Takt, den Tastendrücken und den vom Gerät gemeldeten WLAN-, Zeichen- und Wachzeiten (ab Firmware 1.3.0, sonst typische Werte) mit Datenblatt-Strömen: WLAN etwa 90 mA, Zeichnen 25 mA, Warten 15 mA, Tiefschlaf 0,05 mA.`, 'Wie wird gerechnet?')}
  </section>`;
}
