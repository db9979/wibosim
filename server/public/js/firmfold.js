// Meine Firma: Bausteine der Firmenseiten. Jede Seite beginnt mit einem Kopf (ein Satz mit Zahl, ein Bild oder Diagramm,
// höchstens eine hervorgehobene Aktion); alles Weitere liegt in Klappen, deren Zeile schon den Stand nennt. Was eine
// Entscheidung oder laufende Frist enthält, steht oben unter „Jetzt zu tun“, ist offen und trägt ein Abzeichen.
// Dieselben Bausteine tragen das Firmenporträt und die öffentliche Ansicht der Firmen (firmpublic.js).
// Rein und ohne DOM (testbar); die Kartenfunktionen der Bereiche liefern den Inhalt.
import { esc } from './util.js';
import { icon } from './icons.js';

const H2 = /<h2 class="card-h"[^>]*>([\s\S]*?)<\/h2>/;
/** Überschrift einer Karte herauslösen: [Überschrift, Karte ohne sie] */
function takeHead(html) {
  const m = H2.exec(html);
  return m ? [m[1], html.slice(0, m.index) + html.slice(m.index + m[0].length)] : ['', html];
}

/**
 * Klappe aus einer Karte (oder mehreren). Die Überschrift der ersten Karte wandert in die Zeile (die „?“-Hilfe hängt dort
 * weiter an); mit o.title bleibt sie im Inhalt stehen. Leerer Inhalt ergibt keine Klappe.
 * key: Sprungziel (id fsec-<key>). o.st: Stand rechts in der Zeile, o.alert: Text des Abzeichens (Handlungsbedarf, offen).
 * Der Merker im Browser (data-k) wechselt mit dem Handlungsbedarf: Eine neue Frist öffnet auch eine früher zugeklappte Klappe.
 */
export function fold(key, html, { title = '', st = '', alert = '', open = false, pic = '', id = '' } = {}) {
  if (!String(html ?? '').trim()) return null;
  const [h, body] = title ? [title, html] : takeHead(html);
  const on = !!alert;
  return { key, on, html: `<details class="sx${on ? ' on' : ''}" id="${esc(id || `fsec-${key}`)}" data-k="ff-${esc(key)}${on ? '!' : ''}"${on || open ? ' open' : ''}><summary>${pic}<span class="sx-t"><h2 class="card-h">${h}</h2>${st ? `<span class="sx-st">${st}</span>` : ''}</span>${on && alert !== true ? `<span class="sx-due">${icon('alarm', { size: 14 })} ${esc(alert)}</span>` : ''}<span class="sx-c" aria-hidden="true">${icon('chev-right', { size: 18 })}</span></summary><div class="sx-b">${body}</div></details>` };
}
/** Gruppe von Klappen mit kleiner Überschrift; id: Sprungziel der ganzen Gruppe */
export function group(title, list, { id = '' } = {}) {
  const l = list.filter((x) => x && !x.on);
  if (!l.length) return '';
  return `<section class="sx-g"${id ? ` id="fsec-${esc(id)}"` : ''} data-g="${esc(id || title)}">${title ? `<h2 class="sx-gh">${title}</h2>` : ''}<div class="sx-l">${l.map((x) => x.html).join('')}</div></section>`;
}
/** alle Klappen mit Handlungsbedarf zusammen, vor den Gruppen. Offen ist nur eine: steht darüber schon eine Entscheidung
 *  offen (shut), bleiben sie zu und zeigen Abzeichen und Frist */
export function dueGroup(lists, { shut = false, id = 'firmDue' } = {}) {
  const l = lists.flat().filter((x) => x?.on).map((x, i) => (shut || i ? { ...x, html: x.html.replace(/^(<details [^>]*) open>/, '$1>') } : x));
  return l.length ? `<section class="sx-g due" id="${id}"><h2 class="sx-gh">Jetzt zu tun</h2><div class="sx-l">${l.map((x) => x.html).join('')}</div></section>` : `<section class="sx-g due" id="${id}" hidden></section>`;
}
/** Knopf zu einer Seite oder einem Abschnitt (klappt ihn auf) */
export const goBtn = (label, area, { ghost = false } = {}) => `<button type="button" class="btn${ghost ? ' ghost' : ''}" data-act="firmGo" data-area="${esc(area)}">${esc(label)}</button>`;

/** Kopf einer Seite: Satz, Zusatz, Diagramm, Kennzahlen [Name, Wert, Zusatz, Klasse], Aktion */
export function lead({ say, sub = '', facts = [], pic = '', act = '', tone = '', id = 'firmLead' }) {
  const f = facts.filter((x) => x && x[1] != null && x[1] !== '');
  return `<section class="card sx-lead${tone ? ` ${tone}` : ''}${pic ? '' : ' nopic'}"${id ? ` id="${id}"` : ''}><div class="sx-say"><p class="sx-h">${say}</p>${sub ? `<p class="sx-sub">${sub}</p>` : ''}${act ? `<div class="sx-act">${act}</div>` : ''}</div>
    ${pic ? `<div class="sx-pic">${pic}</div>` : ''}
    ${f.length ? `<dl class="sx-facts">${f.map(([k, v, s, c]) => `<div><dt>${esc(k)}</dt><dd><b${c ? ` class="${c}"` : ''}>${v}</b>${s ? `<small>${s}</small>` : ''}</dd></div>`).join('')}</dl>` : ''}</section>`;
}

const clamp = (x) => Math.max(0, Math.min(100, Number.isFinite(x) ? x : 0));
/** waagrechte Balken: {l: Name, v: Wert als Text, p: Länge in %, mark: Strich in %, cls: ok|warn|bad} */
export function bars(rows, { label = '', cap = '' } = {}) {
  const r = rows.filter(Boolean);
  if (!r.length) return '';
  return `<figure class="sx-bars"${label ? ` aria-label="${esc(label)}"` : ''}><ul class="plain">${r.map((x) => `<li${x.cls ? ` class="${x.cls}"` : ''}><span class="l">${x.l}</span><b class="v">${x.v}</b><span class="t" aria-hidden="true"><i style="width:${clamp(x.p).toFixed(1)}%"></i>${x.mark != null ? `<em style="left:${clamp(x.mark).toFixed(1)}%"></em>` : ''}</span></li>`).join('')}</ul>${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
}
/** senkrechte Säulen für einen Verlauf: {l: Beschriftung, v: Zahl, t: Text, cls: miss|soon}; die letzte ist hervorgehoben */
export function columns(rows, { label = '', cap = '' } = {}) {
  if (rows.length < 2) return '';
  const hi = Math.max(1e-9, ...rows.map((x) => Math.abs(x.v)));
  return `<figure class="sx-cols" role="img" aria-label="${esc(`${label}: ${rows.map((x) => `${x.l} ${x.t}`).join(', ')}`)}"><div>${rows.map((x) => `<span${x.v < 0 ? ' class="neg"' : x.cls ? ` class="${x.cls}"` : ''}><b>${esc(x.t)}</b><i style="height:${Math.max(3, (Math.abs(x.v) / hi) * 100).toFixed(1)}%"></i><small>${esc(x.l)}</small></span>`).join('')}</div>${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
}
/** Spanne auf einer Achse: Punkte {v, l, cls}, von lo bis hi (Kursziele gegen Kurs) */
export function range(points, { label = '', fmt = String } = {}) {
  const p = points.filter((x) => Number.isFinite(x.v));
  if (p.length < 2) return '';
  const vs = p.map((x) => x.v), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || Math.abs(hi) || 1) * 0.12;
  const x = (v) => ((v - lo + pad) / (hi - lo + 2 * pad)) * 100;
  return `<figure class="sx-range" role="img" aria-label="${esc(`${label}: ${p.map((y) => `${y.l} ${fmt(y.v)}`).join(', ')}`)}"><div class="t">${p.map((y) => `<i class="${y.cls ?? ''}" style="left:${x(y.v).toFixed(1)}%"></i>`).join('')}</div><ul class="plain">${p.filter((y) => y.show).map((y) => `<li><i class="${y.cls ?? 'o'}"></i>${y.txt ? esc(y.txt) : `${esc(y.l)} <b>${esc(fmt(y.v))}</b>`}</li>`).join('')}</ul></figure>`;
}
/** Lebenszyklus der Produkte: Kurve mit vier Phasen, darauf je Produkt ein Punkt; items: {n, name, phase 0–3, k 0–1} */
export function cycle(items, phases) {
  const y = (x) => (x < 25 ? 78 - x * 1.0 : x < 50 ? 53 - (x - 25) * 1.4 : x < 75 ? 18 : 18 + (x - 75) * 1.9);
  const per = [0, 0, 0, 0];
  const pts = items.map((it) => { const n = items.filter((z) => z.phase === it.phase).length, i = per[it.phase]++, x = it.phase * 25 + (25 * (i + 1)) / (n + 1); return { ...it, x, y: y(x) }; });
  const d = Array.from({ length: 51 }, (_, i) => `${i ? 'L' : 'M'}${i * 2} ${y(i * 2).toFixed(1)}`).join('');
  return `<figure class="sx-cycle" role="img" aria-label="${esc(`Lebenszyklus: ${items.map((z) => `${z.name} ${phases[z.phase]}`).join(', ')}`)}"><div class="c"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>${pts.map((p) => `<span class="${p.phase === 3 ? 'bad' : ''}" style="left:${p.x.toFixed(1)}%;top:${p.y.toFixed(1)}%"><i></i><b>${esc(p.name)}</b></span>`).join('')}</div><div class="x">${phases.map((p, i) => `<span${i === 3 ? ' class="bad"' : ''}>${esc(p)}</span>`).join('')}</div></figure>`;
}
