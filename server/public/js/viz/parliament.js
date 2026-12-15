// Halbrund in „Politik“: Sitzverteilung (Reiter Parteien & Wahl) und die laufende Abstimmung (Reiter Gesetzgebung).
// Für die Abstimmung gibt es keine Einzelstimmen der Abgeordneten – gezeigt wird der erwartete Ja-Anteil je Fraktion
// (pa.stance vom Server), anteilig auf ihre Sitze verteilt. Beim ersten Zeigen füllen sich die Sitze nacheinander;
// mit reduzierter Bewegung (System oder Einstellung fx-reduce) sofort.
import { hemiSvg, hemiOrder, majority } from './hemicycle.js';

const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) ? c : '#888888');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduceMotion = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  || (typeof document !== 'undefined' && (document.body?.classList.contains('fx-reduce') || document.documentElement.classList.contains('fx-reduce')));

const ordered = (gv) => {
  const coal = new Set(gv.coalition?.parties ?? []);
  return hemiOrder(gv.parties ?? [], coal).map((p) => ({ id: p.id, short: p.short, color: color(p.color), seats: p.seats, gov: coal.has(p.id) }));
};

let seatAnim = null;
/** Sitzverteilung: Regierung links, Opposition rechts, Linie bei der Mehrheit. Die Figuren nehmen beim Öffnen des Reiters
 * der Reihe nach Platz (einmal entschieden, damit spätere Aktualisierungen denselben Text liefern und nichts neu startet). */
export function seatsHtml(gv) {
  if (!gv?.parties?.length || !gv.seatsTotal) return '';
  const ps = ordered(gv);
  const gov = ps.filter((p) => p.gov).reduce((a, p) => a + p.seats, 0);
  seatAnim ??= !reduceMotion();
  return `<div class="vz-hemi-box">${hemiSvg(ps, { total: gv.seatsTotal, anim: seatAnim })}
    <p class="vz-hemi-cap muted small">${gov ? `<span class="vz-cap-gov">Regierung ${gov}</span> · ` : ''}Opposition ${gv.seatsTotal - gov} · Mehrheit ab ${majority(gv.seatsTotal)}</p></div>`;
}

const seen = new Set();
/**
 * Laufende Abstimmung als Halbrund (Ja / Nein je Fraktion). Leer, wenn keine Abstimmung läuft oder Daten fehlen.
 * @param {any} pa S.parliament @param {any} gv S.government
 */
export function voteHemiHtml(pa, gv) {
  if (!pa?.id || !pa.bill || !gv?.parties?.length || !gv.seatsTotal) return '';
  const ps = ordered(gv);
  const st = pa.stance ?? null;
  // ohne Werte je Fraktion: alle Fraktionen mit dem Gesamt-Ja-Anteil (Markterwartung der Fraktionen)
  const base = Number.isFinite(pa.baseline) ? pa.baseline / 100 : 0.5;
  const votes = Object.fromEntries(ps.map((p) => [p.id, { yes: Number.isFinite(st?.[p.id]) ? st[p.id] : base }]));
  const yesSeats = ps.reduce((a, p) => a + Math.round(votes[p.id].yes * p.seats), 0);
  const need = majority(gv.seatsTotal);
  const first = !seen.has(pa.id);
  seen.add(pa.id);
  const anim = first && !reduceMotion();
  if (anim && typeof requestAnimationFrame === 'function') {
    // nach dem Einfügen: Klasse setzen, damit die Übergänge laufen
    requestAnimationFrame(() => requestAnimationFrame(() => { for (const s of document.querySelectorAll(`.vz-hemi-vote[data-bill="${CSS.escape(pa.id)}"]`)) s.classList.add('vz-on'); }));
  }
  const svg = hemiSvg(ps, { total: gv.seatsTotal, votes, anim }).replace('<svg class="vz-hemi vz-hemi-vote"', `<svg class="vz-hemi vz-hemi-vote${anim ? '' : ' vz-on'}" data-bill="${esc(pa.id)}"`);
  const rows = ps.map((p) => `<li><i style="background:${esc(p.color)}"></i><b>${esc(p.short)}</b><span class="num">${Math.round(votes[p.id].yes * 100)} % Ja</span></li>`).join('');
  return `<div class="vz-vote">
    <h2 class="h4">Erwartung der Fraktionen</h2>
    <div class="vz-hemi-box">${svg}</div>
    <p class="vz-vote-key small"><span class="vz-k vz-k-y"><i></i>Ja</span><span class="vz-k vz-k-n"><i></i>Nein</span><span class="muted">${yesSeats >= need ? 'Mehrheit erwartet' : 'keine Mehrheit erwartet'}: ${yesSeats} Ja, ${need} nötig</span></p>
    <details class="tm-fold vz-vote-f" data-k="vz-vote-f"><summary>Je Fraktion <small class="muted">außen: Parteifarbe</small></summary><div class="tm-fold-b"><ul class="vz-vote-l">${rows}</ul>
      <p class="muted small">Erwarteter Ja-Anteil je Fraktion aus Programm, Koalitionsvertrag und Lobby – keine Einzelstimmen. Das Ergebnis streut; Spielerstimmen zählen ab dem Quorum dazu.</p></div></details>
  </div>`;
}
