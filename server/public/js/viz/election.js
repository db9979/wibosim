// Wahlabend in „Politik“ (Reiter Parteien & Wahl): Säulen der Hochrechnung bzw. des Endergebnisses, die sich beim
// ersten Zeigen der Reihe nach aufbauen, Gewinne und Verluste gegenüber der Wahl davor (Strich in der Säule: alter
// Stand) und ein Koalitionsrechner: Parteien antippen, Sitze addieren sich, die Linie zeigt die Mehrheit.
//
// Modi: „trend“ (Wahl noch nicht in Sicht: Projektion aus Umfragen und Spielerstimmen), „night“ (Wahltag: Hochrechnung
// bis zur Schließung), „final“ (Wahl gelaufen: amtliches Ergebnis, verglichen mit der Wahl davor bzw. der Ausgangslage).
// Rechnung (Sitze nach Sainte-Laguë mit Sperrklausel, Mehrheiten) ohne DOM nutzbar.
import { esc, num, int } from '../util.js';
import { partyLogo } from '../art/partylogo.js';
import { reduceMotion } from './parliament.js';

const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) ? c : '#888888');
const NIGHT_MS = 6 * 3_600_000;        // ab sechs Stunden vor der Wahl: Wahlabend
const FRESH_MS = 36 * 3_600_000;       // so lange nach der Wahl heißt das Ergebnis noch „Wahlabend“

/** Sitze nach Sainte-Laguë mit Sperrklausel (wie Government.allocate im Server) */
export function allocateSeats(shares, total = 200, threshold = 0.05) {
  const el = Object.entries(shares ?? {}).filter(([, v]) => Number(v) >= threshold);
  const seats = Object.fromEntries(el.map(([k]) => [k, 0]));
  if (!el.length) return seats;
  for (let i = 0; i < total; i++) {
    let best = null, bq = -1;
    for (const [k, v] of el) { const q = v / (2 * seats[k] + 1); if (q > bq) { bq = q; best = k; } }
    seats[best]++;
  }
  return seats;
}

/**
 * Modell des Wahlabends aus S.government.
 * @returns {null|{mode: 'trend'|'night'|'final', title: string, sub: string, key: string, rows: {p, v: number, prev: number|null, seats: number}[],
 *   others: number, prevOthers: number|null, total: number, need: number, threshold: number, prevLabel: string, until: number|null}}
 */
export function nightModel(gv, now = Date.now()) {
  if (!gv?.parties?.length) return null;
  const e = gv.election ?? {};
  const total = gv.seatsTotal ?? 200, threshold = gv.threshold ?? 0.05;
  const need = Math.floor(total / 2) + 1;
  const lr = gv.lastResult, pr = gv.prevResult;
  const final = !!e.done && !!lr && !lr.initial;
  let mode, shares, seats, prev, prevLabel;
  if (final) {
    mode = 'final';
    shares = lr.shares ?? {};
    seats = lr.seats ?? allocateSeats(shares, total, threshold);
    prev = pr?.shares ?? null;
    prevLabel = pr ? (pr.initial ? 'gegenüber der Ausgangslage' : 'gegenüber der Wahl davor') : '';
  } else {
    mode = !e.done && Number.isFinite(e.at) && e.at - now <= NIGHT_MS ? 'night' : 'trend';
    shares = Object.fromEntries(gv.parties.filter((p) => p.onBallot !== false).map((p) => [p.id, Number(p.projected) || 0]));
    seats = allocateSeats(shares, total, threshold);
    prev = lr?.shares ?? null;
    prevLabel = lr ? (lr.initial ? 'gegenüber der Ausgangslage' : 'gegenüber der letzten Wahl') : '';
  }
  const byId = new Map(gv.parties.map((p) => [p.id, p]));
  const rows = Object.entries(shares).filter(([id, v]) => byId.has(id) && (v > 0.0005 || (prev?.[id] ?? 0) > 0.0005))
    .map(([id, v]) => ({ p: byId.get(id), v, prev: prev ? (Number(prev[id]) || 0) : null, seats: seats[id] ?? 0 }))
    .sort((a, b) => b.v - a.v);
  const sum = rows.reduce((a, r) => a + r.v, 0);
  const others = Math.max(0, 1 - sum);
  const prevOthers = prev ? Math.max(0, 1 - Object.entries(prev).filter(([id]) => byId.has(id)).reduce((a, [, v]) => a + (Number(v) || 0), 0)) : null;
  const fresh = final && now - (lr.ts ?? 0) < FRESH_MS;
  const title = mode === 'final' ? (fresh ? 'Wahlabend: Endergebnis' : 'Ergebnis der letzten Wahl') : mode === 'night' ? 'Wahlabend: Hochrechnung' : 'Wahltrend';
  const sub = mode === 'final' ? 'amtliches Ergebnis der Wahlleitung' : mode === 'night' ? 'aus Umfragen und Spielerstimmen – die Wahllokale schließen bald' : 'Projektion aus Umfragen und Spielerstimmen';
  return { mode, title, sub, key: `${mode}|${final ? lr.ts : e.at}`, rows, others, prevOthers, total, need, threshold, prevLabel, until: mode === 'night' ? e.at : null };
}

/** Alle Koalitionen mit Mehrheit, in denen keine Partei überflüssig ist; nach Parteienzahl, dann Sitzen */
export function minimalMajorities(seats, need) {
  const ids = Object.keys(seats).filter((k) => seats[k] > 0);
  const out = [];
  const n = ids.length;
  for (let m = 1; m < 1 << n && n <= 12; m++) {
    const set = ids.filter((_, i) => m & (1 << i));
    const sum = set.reduce((a, k) => a + seats[k], 0);
    if (sum < need) continue;
    if (set.some((k) => sum - seats[k] >= need)) continue;   // eine Partei wäre entbehrlich
    out.push({ ids: set.sort((a, b) => seats[b] - seats[a]), seats: sum });
  }
  return out.sort((a, b) => a.ids.length - b.ids.length || b.seats - a.seats);
}

const pp = (x) => `${x > 0.00049 ? '+' : x < -0.00049 ? '−' : '±'}${num(Math.abs(x) * 100, 1)}`;
const pct1 = (x) => `${num(x * 100, 1)} %`;

/** Säulen (HTML). wait: Säulen starten bei null und wachsen, sobald sichtbar. */
export function columnsHtml(m, { wait = false } = {}) {
  const all = [...m.rows.map((r) => ({ ...r, c: color(r.p.color), short: r.p.short, name: r.p.name })),
    ...(m.others >= 0.0005 ? [{ p: null, v: m.others, prev: m.prevOthers, seats: 0, c: 'var(--el-other)', short: 'Sonst.', name: 'Sonstige' }] : [])];
  const max = Math.max(0.05, ...all.map((r) => Math.max(r.v, r.prev ?? 0)));
  const scale = Math.min(0.6, Math.ceil(max * 20) / 20);   // Achse in 5-Prozent-Schritten
  const cols = all.map((r, i) => {
    const h = (r.v / scale) * 100, ph = r.prev != null ? (r.prev / scale) * 100 : null;
    const d = r.prev != null ? r.v - r.prev : null;
    const out = r.p && r.v < m.threshold;
    const aria = `${r.name}: ${pct1(r.v)}${d != null ? `, ${pp(d)} Prozentpunkte` : ''}${r.p ? `, ${int(r.seats)} Sitze` : ''}${out ? ', unter der Sperrklausel' : ''}`;
    return `<li class="el-col${out ? ' el-out' : ''}" style="--i:${i}" aria-label="${esc(aria)}">
      <span class="el-v num" aria-hidden="true">${num(r.v * 100, 1)}<small> %</small></span>
      <span class="el-track" aria-hidden="true"><i class="el-bar" style="--h:${h.toFixed(1)}%;--c:${r.c}"></i>${ph != null ? `<i class="el-prev" style="--h:${ph.toFixed(1)}%"></i>` : ''}</span>
      <span class="el-who" aria-hidden="true">${r.p ? partyLogo(r.p, { size: 22 }) : '<span class="el-dot"></span>'}<b>${esc(r.short)}</b></span>
      ${d != null ? `<span class="el-d num ${d > 0.00049 ? 'up' : d < -0.00049 ? 'down' : 'muted'}" aria-hidden="true">${pp(d)}</span>` : '<span class="el-d" aria-hidden="true"></span>'}
    </li>`;
  }).join('');
  const thr = (m.threshold / scale) * 100;
  return `<div class="el-chart${wait ? ' el-wait' : ''}">
    <ol class="el-cols" style="--thr:${thr.toFixed(1)}%" aria-label="${esc(`${m.title}: Stimmenanteile je Partei${m.prevLabel ? `, Veränderung ${m.prevLabel}` : ''}`)}">${cols}</ol>
  </div>`;
}

// ---------------------------------------------------------------- Koalitionsrechner
const picks = new Map();   // Modell-Schlüssel → Set der gewählten Parteien

function pickFor(m, coalition) {
  if (picks.has(m.key)) return picks.get(m.key);
  const seated = new Set(m.rows.filter((r) => r.seats > 0).map((r) => r.p.id));
  let set = new Set((coalition ?? []).filter((id) => seated.has(id)));
  if (!set.size) {
    const best = minimalMajorities(Object.fromEntries(m.rows.map((r) => [r.p.id, r.seats])), m.need)[0];
    set = new Set(best?.ids ?? []);
  }
  picks.set(m.key, set);
  return set;
}

/** Rechner (HTML): Knöpfe je Partei mit Sitzen, Balken mit Mehrheitslinie, Vorschläge */
export function calcHtml(m, coalition) {
  const seated = m.rows.filter((r) => r.seats > 0);
  if (!seated.length) return '<p class="muted small">Noch keine Sitze zu verteilen.</p>';
  const sel = pickFor(m, coalition);
  const chosen = seated.filter((r) => sel.has(r.p.id));
  const sum = chosen.reduce((a, r) => a + r.seats, 0);
  const ok = sum >= m.need;
  const gap = m.need - sum;
  const segs = chosen.map((r) => `<i style="width:${((r.seats / m.total) * 100).toFixed(2)}%;background:${color(r.p.color)}" title="${esc(`${r.p.short}: ${r.seats} Sitze`)}"></i>`).join('');
  const sug = minimalMajorities(Object.fromEntries(seated.map((r) => [r.p.id, r.seats])), m.need).slice(0, 4);
  const short = (id) => seated.find((r) => r.p.id === id)?.p.short ?? id;
  const verdict = !chosen.length ? 'Tippe Parteien an, um eine Koalition zu bilden.'
    : ok ? `<b class="up">Mehrheit</b> – ${int(sum)} von ${int(m.total)} Sitzen, ${int(sum - m.need)} mehr als nötig`
      : `<b class="down">Keine Mehrheit</b> – ${int(sum)} Sitze, es fehlen ${int(gap)}`;
  return `<div class="el-calc">
    <div class="el-chips" role="group" aria-label="Parteien für die Koalition auswählen">${seated.map((r) => `<button type="button" class="el-chip" data-act="elCoal" data-id="${esc(r.p.id)}" data-k="elc-${esc(r.p.id)}" aria-pressed="${sel.has(r.p.id)}" style="--c:${color(r.p.color)}">${partyLogo(r.p, { size: 20 })}<b>${esc(r.p.short)}</b><span class="num">${int(r.seats)}</span></button>`).join('')}</div>
    <div class="el-meter${ok ? ' ok' : ''}" role="meter" aria-valuemin="0" aria-valuemax="${m.total}" aria-valuenow="${sum}" aria-label="${esc(`Sitze der gewählten Koalition: ${sum}, Mehrheit ab ${m.need}`)}">
      <span class="el-meter-bar">${segs}</span><span class="el-meter-maj" style="left:${((m.need / m.total) * 100).toFixed(2)}%"><small>${int(m.need)}</small></span></div>
    <p class="el-verdict small" aria-live="polite">${verdict}</p>
    ${sug.length ? `<p class="el-sug small"><span class="muted">Mögliche Mehrheiten:</span> ${sug.map((s) => `<button type="button" class="linkish el-sug-b" data-act="elCoalSet" data-ids="${esc(s.ids.join(','))}">${s.ids.map((id) => esc(short(id))).join(' + ')} <span class="muted">(${int(s.seats)})</span></button>`).join(' ')}</p>` : '<p class="el-sug small muted">Keine Kombination erreicht eine Mehrheit.</p>'}
  </div>`;
}

// ---------------------------------------------------------------- Karte im Reiter
const seen = new Set();
let last = null;   // { m, coalition } für den Rechner

/** komplette Karte (Inhalt von #plNight) */
export function nightHtml(gv, now = Date.now()) {
  const m = nightModel(gv, now);
  if (!m || !m.rows.length) return '';
  const wait = !seen.has(m.key) && !reduceMotion();
  last = { m, coalition: gv.coalition?.parties ?? [] };
  const live = m.mode === 'night';
  return `<div class="el-night el-m-${m.mode}">
    <div class="el-head"><span class="el-badge${live ? ' live' : ''}">${live ? '<i aria-hidden="true"></i>' : ''}${esc(m.title)}</span>
      <span class="muted small">${esc(m.sub)}${m.until ? ` · Ergebnis in <span class="cd" data-until="${m.until}">\u2026</span>` : ''}</span></div>
    ${columnsHtml(m, { wait })}
    ${m.prevLabel ? `<p class="el-key small muted"><span class="el-key-prev" aria-hidden="true"></span>gestrichelt: Stand der Vorwahl · <span class="el-key-thr" aria-hidden="true"></span>gepunktet: ${num(m.threshold * 100, 0)}-%-Hürde · unten: Gewinne und Verluste in Prozentpunkten ${esc(m.prevLabel)}</p>` : ''}
    <h3 class="h4 el-calc-h">Koalitionsrechner <small class="muted">${m.mode === 'final' ? 'Sitze im neuen Parlament' : 'Sitze nach dieser Hochrechnung'} · Mehrheit ab ${int(m.need)}</small></h3>
    <div id="plNightCalc">${calcHtml(m, last.coalition)}</div>
  </div>`;
}

/** nach dem Einfügen: Säulen wachsen lassen, sobald die Karte sichtbar ist */
export function armNight(root) {
  const ch = root?.querySelector('.el-chart.el-wait');
  if (!ch) return;
  const key = last?.m.key;
  const go = () => { ch.classList.remove('el-wait'); if (key) seen.add(key); };
  if (typeof IntersectionObserver !== 'function') { go(); return; }
  if (ch._io) return;
  ch._io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { ch._io.disconnect(); requestAnimationFrame(go); } }, { threshold: 0.35 });
  ch._io.observe(ch);
}

let inited = false;
/** Klicks im Rechner (einmal registrieren) */
export function initElection() {
  if (inited || typeof document === 'undefined') return;
  inited = true;
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-act="elCoal"], [data-act="elCoalSet"]');
    if (!a || !last) return;
    const set = pickFor(last.m, last.coalition);
    if (a.dataset.act === 'elCoal') { const id = a.dataset.id; if (set.has(id)) set.delete(id); else set.add(id); }
    else { set.clear(); for (const id of (a.dataset.ids ?? '').split(',')) if (id) set.add(id); }
    const box = document.getElementById('plNightCalc');
    if (!box) return;
    const focus = a.dataset.act === 'elCoal' ? a.dataset.id : null;
    box.innerHTML = calcHtml(last.m, last.coalition);
    if (focus) box.querySelector(`[data-act="elCoal"][data-id="${CSS.escape(focus)}"]`)?.focus();
  });
}
