// Saisonrückblick: persönliche Karte je Saison – Rendite gegen den WIBO-10, Platz und Ranglisten-Verlauf, bester Trade und
// größter Fehlgriff, meistgehandelte Aktie, Orders, Steuern, Gebühren, Dividenden, Erfolge und augenzwinkernde Titel.
// Laufende Saison als „Zwischenstand“, frühere Saisons aus den gespeicherten Snapshots. „Als Bild speichern“ zeichnet
// die Karte auf ein Canvas und lädt sie als PNG herunter.
import { loggedIn } from './state.js';
import { request, on } from './net.js';
import { kiTag, paras } from './stage.js';
import { toast, openModal } from './ui.js';
import { esc, int, num, eur, pct, chg, frac, dateY, patch, plural } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { logo } from './logos.js';
import { paint, lineChart } from './charts.js';
import { achMedal, burstFrom, celebrate } from './celebrate.js';
import { dayLbl, dayHover } from './days.js';
import { storyLines, goalShareLines } from './sharetext.js';
import { goalsReviewHtml } from './exp.js';
import { careerReviewHtml } from './career.js';
import { mountSurvey } from './survey.js';
import { rankWords } from './rankwords.js';

let modal = null;   // { el, close, data }

const signEur = (x, d = 0) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${eur(Math.abs(x), d)}`;
const pp = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x), 1)} Pp.`;

/** Rückblick öffnen: season fehlt → laufende Saison (Zwischenstand) */
export async function openSeasonReview(season = null) {
  if (!loggedIn()) { toast('Melde dich an, um deinen Saisonrückblick zu sehen.', 'info'); return; }
  let data;
  try { data = await request('seasonReview', season ? { season } : {}); } catch (e) { toast(e.message, 'err'); return; }
  if (modal) modal.close();
  const m = openModal('<div class="sv-wrap"></div>', { wide: true, cls: 'sv-modal', label: 'Saisonrückblick', onClose: () => { modal = null; } });
  modal = { ...m, data };
  render();
  const r = data.review;
  if (!r.live && (r.returnPct > 0 || (r.rank && r.rank <= 3))) setTimeout(() => burstFrom(m.el.querySelector('.sv-pic'), 'confetti', { spread: 1.3 }), 250);
}

/** Saisonende (Server-Nachricht „seasonRecap“): Feierkarte mit Link zum Rückblick */
export function announceSeasonEnd(rc) {
  if (!rc) return;
  const good = rc.returnPct > 0 || (rc.rank && rc.rank <= 3);
  celebrate({
    art: good ? 'trophy' : 'flag', tone: good ? 'gold' : 'blue', kicker: `Saison ${rc.season} ist vorbei`,
    title: rc.rank ? `Platz ${rc.rank} von ${rc.of}` : `${rc.returnPct >= 0 ? '+' : '−'}${num(Math.abs(rc.returnPct), 2)} % Rendite`,
    text: `${rc.rank ? `${rc.returnPct >= 0 ? '+' : '−'}${num(Math.abs(rc.returnPct), 2)} % Rendite. ` : ''}${rc.career ? `+${int(rc.career.pts)} Karrierepunkte (${rc.career.rankUp ? `neuer Rang: ${rc.career.title}` : rc.career.title}). ` : ''}Dein persönlicher Rückblick ist fertig: bester Trade, größter Fehlgriff und deine Titel der Saison.`,
    burst: good ? 'confetti' : null, ms: 12000,
    action: { label: 'Rückblick ansehen', run: () => openSeasonReview(rc.season) },
  });
}

// ---------------------------------------------------------------- Darstellung
function seasonSelect(d) {
  const r = d.review;
  const opts = [`<option value="${d.current}" ${r.season === d.current ? 'selected' : ''}>Saison ${int(d.current)} · Zwischenstand</option>`]
    .concat(d.seasons.filter((s) => s.season !== d.current).map((s) => `<option value="${s.season}" ${r.season === s.season ? 'selected' : ''}>Saison ${int(s.season)} · ${pct(s.returnPct, 1)}${s.rank ? ` · Platz ${int(s.rank)}` : ''}</option>`));
  return `<label class="sv-pick"><span class="sr">Saison wählen</span><select data-sv="season" aria-label="Saison wählen">${opts.join('')}</select></label>`;
}

function tradeCard(t, kind) {
  const good = kind === 'best';
  const head = good ? 'Bester Trade' : 'Größter Fehlgriff';
  if (!t) {
    return `<div class="sv-trade ${good ? 'good' : 'bad'} none"><p class="sv-lbl">${icon(good ? 'chart-up' : 'chart-down', { size: 16 })} ${head}</p>
      <p class="muted small">${good ? 'Kein Trade mit Gewinn – das kommt noch.' : 'Kein Verlust-Trade. Sauber!'}</p></div>`;
  }
  const what = t.kind === 'open'
    ? `${t.side === 'short' ? 'Short' : 'Long'} ${int(t.qty)} Stück, offen zum Saisonende bewertet`
    : `${t.side === 'buy' ? 'Short eingedeckt' : 'Verkauf'} · ${int(t.qty)} Stück${t.ts ? ` · ${dateY(t.ts)}` : ''}`;
  return `<div class="sv-trade ${good ? 'good' : 'bad'}"><p class="sv-lbl">${icon(good ? 'chart-up' : 'chart-down', { size: 16 })} ${head}</p>
    <div class="sv-trade-main">${logo(t.symbol, { size: 40, name: t.name })}
      <div class="sv-trade-txt"><b>${esc(t.name)}</b><small class="muted">${esc(what)}</small></div></div>
    <div class="sv-trade-val ${good ? 'up' : 'down'}">${signEur(t.pnl, 0)}${t.pct !== null && t.pct !== undefined ? `<small>${pct(t.pct, 1)}</small>` : ''}</div>
    ${t.kind === 'open' ? '<span class="sv-tag">Buchwert</span>' : ''}</div>`;
}

/** Offene Positionen: Buchgewinn/-verlust getrennt von den geschlossenen Trades (gleiche Zählung wie die Auswertung im Depot) */
function openHtml(r) {
  const a = r.bestOpen, b = r.worstOpen;
  if (!a && !b) return '';
  const one = (t, lbl, cls) => (t ? `<li><small class="muted">${lbl}</small><span class="sv-open-main">${logo(t.symbol, { size: 22, name: t.name })}<b>${esc(t.name)}</b></span>
    <span class="${cls}">${signEur(t.pnl, 0)}${t.pct !== null && t.pct !== undefined ? ` <small>${pct(t.pct, 1)}</small>` : ''}</span></li>` : '');
  return `<section class="sv-open"><p class="sv-lbl">${icon('hourglass', { size: 16 })} Offene Positionen · Buchwert ${r.live ? 'zum aktuellen Kurs' : 'zum Saisonende'}</p>
    <ul>${one(a, 'Größter Buchgewinn', 'up')}${one(b, 'Größter Buchverlust', 'down')}</ul>
    <p class="muted small">Nicht realisiert – zählt im Depotwert${r.live ? '' : ' und in der Wertung'}, aber nicht als Trade.</p></section>`;
}

function render() {
  if (!modal) return;
  const d = modal.data, r = d.review;
  const wrap = modal.el.querySelector('.sv-wrap');
  const top3 = r.rank && r.rank <= 3;
  const pic = art(r.live ? 'chart' : top3 || r.returnPct > 0 ? 'trophy' : 'flag', { cls: 'sv-art' });
  const beat = r.alpha >= 0;
  const even = Math.abs(r.alpha) < 0.05;
  const dir = (x) => (x > 0.004 ? 'up' : x < -0.004 ? 'down' : 'flat');
  const moved = r.leagueChange === 'Aufstieg' ? 'up' : r.leagueChange === 'Abstieg' ? 'down' : '';
  const t = r.top;
  const k = [
    ['Orders', int(r.orders), `${int(r.fills)} Ausführungen`],
    ['Trefferquote', r.closed ? frac(r.winRate, 0) : '–', r.closed ? `${int(r.closed)} geschlossen` : 'nichts geschlossen'],
    ['Gebühren', eur(r.fees, 0), 'Börse & Handel'],
    ['Steuern', eur(r.taxes, 0), r.taxes < 0 ? 'Erstattung' : 'Abgeltungsteuer'],
    ['Dividenden', eur(r.dividends, 0), r.divCount ? `${int(r.divCount)} Zahlung${r.divCount === 1 ? '' : 'en'}` : 'keine'],
    ['Max. Rückgang', r.maxDrawdown ? `−${num(r.maxDrawdown, 1)} %` : '–', 'vom Höchststand'],
  ];
  const html = `<div class="sv" data-season="${r.season}">
    <header class="sv-head">
      <div class="sv-pic">${pic}</div>
      <div class="sv-head-txt">
        <p class="sv-kicker">Saisonrückblick${r.live ? ' <span class="sv-live">Zwischenstand</span>' : ''}</p>
        <h2>Saison ${int(r.season)} · ${esc(r.name)}</h2>
        <p class="muted small">${r.live ? `Läuft bis ${dateY(r.endsAt)} · ${int(r.days)} Handelstag${r.days === 1 ? '' : 'e'} bisher` : `${int(r.days)} ${plural(r.days, 'Handelstag', 'Handelstage')}`}${r.scenario ? ` · Szenario: ${esc(r.scenario)}` : ''}</p>
      </div>
      ${seasonSelect(d)}
    </header>
    <section class="sv-hero">
      <div class="sv-ret">
        <small>Rendite der Saison</small>
        <div class="sv-big ${dir(r.returnPct)}">${pct(r.returnPct, 2)}</div>
        <p class="sv-vs"><span>${esc(r.indexName)} ${chg(r.indexPct, 2)}</span><span class="sv-alpha ${even ? 'flat' : beat ? 'up' : 'down'}">${icon(even ? 'scales' : beat ? 'chart-up' : 'chart-down', { size: 14 })}${even ? 'gleichauf mit dem Index' : `${pp(r.alpha)} ${beat ? 'vor' : 'hinter'} dem Index`}</span></p>
        <p class="muted small">Depotwert ${eur(r.equity, 0)} · Start ${eur(r.startCash, 0)}</p>
      </div>
      <div class="sv-rank">
        ${r.rank ? `<small>${r.live ? 'Platz aktuell' : 'Endplatz'}</small><div class="sv-place"><b>${int(r.rank)}</b><span>von ${int(r.of)}</span></div>
          <p class="small">${r.percentile !== null && r.percentile !== undefined ? `Perzentil ${int(r.percentile)} · ${rankWords(r.rank, r.of)}` : ''}${r.bestRank && r.bestRank < r.rank ? ` · bester Platz ${int(r.bestRank)}` : ''}</p>`
          : `<small>Platz</small><div class="sv-place none"><b>–</b></div><p class="small muted">Nicht in der Wertung (ab ${int(r.minTrades)} Trades)</p>`}
        ${r.leagueChange ? `<p class="sv-league ${moved}">${moved === 'up' ? icon('chart-up', { size: 14 }) : moved === 'down' ? icon('chart-down', { size: 14 }) : icon('shield-check', { size: 14 })}${esc(r.leagueChange)} · Liga ${esc(r.newTier ?? r.tier ?? '')}</p>` : ''}
      </div>
    </section>
    ${r.story?.text ? `<section class="sv-story" aria-label="Deine Saison in Worten"><p class="sv-lbl">${icon('book', { size: 16 })} Deine Saison in Worten ${kiTag(r.story.by)}</p>${paras(r.story.text)}</section>` : ''}
    <ul class="sv-titles" aria-label="Deine Titel der Saison">${r.titles.map((x, i) => `<li class="sv-title t${i}"><span class="sv-title-i">${icon(x.icon, { size: 20 })}</span><span><b>${esc(x.title)}</b><small>${esc(x.text)}</small></span></li>`).join('')}</ul>
    <section class="sv-charts">
      <div class="sv-chart"><h3>Depot gegen ${esc(r.indexName)} <small class="muted">Start = 100</small></h3><div class="sv-canvas"><canvas id="svEq" aria-label="Verlauf: Depotwert gegen Leitindex, beide auf 100 zum Start" role="img"></canvas></div></div>
      <div class="sv-chart"><h3>Ranglisten-Verlauf <small class="muted">Platz</small></h3><div class="sv-canvas"><canvas id="svRank" aria-label="Verlauf des Ranglistenplatzes" role="img"></canvas></div></div>
    </section>
    <section class="sv-trades">${tradeCard(r.best, 'best')}${tradeCard(r.worst, 'worst')}</section>
    ${openHtml(r)}
    ${t ? `<section class="sv-top"><p class="sv-lbl">${icon('repeat', { size: 16 })} Meistgehandelt</p>
      <div class="sv-top-main">${logo(t.symbol, { size: 48, name: t.name })}<div><b>${esc(t.name)}</b><small class="muted">${int(t.fills)} Ausführung${t.fills === 1 ? '' : 'en'} · Umsatz ${eur(t.turnover, 0)}</small>
        <div class="sv-share" role="img" aria-label="${int(Math.round(t.share * 100))} Prozent deines Umsatzes"><i style="width:${Math.max(2, Math.round(t.share * 100))}%"></i></div><small class="muted">${int(Math.round(t.share * 100))} % deines Umsatzes</small></div></div></section>` : ''}
    <section class="sv-kpis">${k.map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b>${c ? `<small class="muted">${c}</small>` : ''}</div>`).join('')}</section>
    ${goalsReviewHtml(r.goals)}
    ${careerReviewHtml(r.career)}
    <section class="sv-ach"><p class="sv-lbl">${icon('medal', { size: 16 })} Erfolge in dieser Saison</p>
      ${r.achievements.length ? `<ul>${r.achievements.map((a) => `<li title="${esc(a.desc)}">${achMedal(a, 'sv-medal')}<span>${esc(a.title)}</span></li>`).join('')}</ul>` : '<p class="muted small">Keine neuen Erfolge in dieser Saison.</p>'}</section>
    <footer class="sv-foot">
      <button type="button" class="btn" data-sv="png">${icon('image', { size: 16 })} Als Bild speichern</button>
      <p class="muted small">Bester Trade, Fehlgriff und Trefferquote: geschlossene Trades nach der Verkaufsgebühr, Teilausführungen einer Order als ein Trade – wie die Auswertung im Depot.${r.bestOpen || r.worstOpen ? ' Offene Positionen stehen getrennt als Buchwert.' : ''}</p>
    </footer>
  </div>`;
  patch(wrap, html);
  drawCharts(r);
  mountSurvey(modal.el, r);   // Umfrage am Saisonende (survey.js)
}

function drawCharts(r) {
  const s = r.series ?? [];
  const e0 = s[0]?.e || r.startCash, i0 = s.find((x) => x.i)?.i;
  const xLbl = (x) => { const p = s.find((q) => q.d === x); return p?.now ? (r.live ? 'Jetzt' : 'Ende') : p === s[0] ? 'Start' : dayLbl(x, { year: false }); };
  const eq = s.map((x) => ({ x: x.d, y: (x.e / e0) * 100 }));
  const ix = i0 ? s.filter((x) => x.i).map((x) => ({ x: x.d, y: (x.i / i0) * 100 })) : [];
  const ticks = s.length > 2 ? [s[0].d, s[Math.floor((s.length - 1) / 2)].d, s.at(-1).d] : s.map((x) => x.d);
  paint(modal.el.querySelector('#svEq'), lineChart([
    { name: 'Dein Depot', color: 'var(--accent)', points: eq },
    { name: r.indexName, color: 'var(--muted)', dash: [5, 4], points: ix },
  ], {
    legend: true, area: false, yFmt: (v) => num(v, 0), xFmt: xLbl, xTicks: ticks, hlines: [{ y: 100 }], minSpanRel: 0.04,
    endLabel: pct(r.returnPct, 1), empty: 'Verlauf ab dem ersten Handelsschluss',
    hoverFmt: (p) => `${s.find((q) => q.d === p.x)?.start ? 'Start' : dayHover(p.x)}: ${num(p.y, 1)}`,
  }));
  const rk = s.filter((x) => x.r).map((x) => ({ x: x.d, y: -x.r }));
  // Textalternativen mit den Kernaussagen der Diagramme
  modal.el.querySelector('#svEq')?.setAttribute('aria-label', eq.length > 1
    ? `Depotwert gegen ${r.indexName}, beide auf 100 zum Start: Depot ${pct(r.returnPct, 1)}${ix.length ? `, ${r.indexName} ${pct(r.indexPct, 1)}` : ''}; Tief ${num(Math.min(...eq.map((p) => p.y)), 1)}, Hoch ${num(Math.max(...eq.map((p) => p.y)), 1)}`
    : 'Verlauf: Depotwert gegen Leitindex – noch keine Daten');
  modal.el.querySelector('#svRank')?.setAttribute('aria-label', rk.length
    ? `Ranglisten-Verlauf: von Platz ${int(-rk[0].y)} auf Platz ${int(-rk.at(-1).y)}, bester Platz ${int(Math.min(...rk.map((p) => -p.y)))}`
    : 'Ranglisten-Verlauf: noch kein Platz');
  paint(modal.el.querySelector('#svRank'), lineChart([{ name: 'Platz', color: 'var(--gold)', points: rk }], {
    yFmt: (v) => (Math.abs(v - Math.round(v)) < 1e-6 && v < 0 ? int(-v) : ''), xFmt: xLbl, xTicks: rk.length > 2 ? [rk[0].x, rk.at(-1).x] : rk.map((p) => p.x),
    yMax: -1, endLabel: rk.length ? `Platz ${int(-rk.at(-1).y)}` : '', area: true,
    empty: r.minTrades ? `In der Rangliste ab ${r.minTrades} Trades` : 'Noch kein Platz',
    hoverFmt: (p) => `${dayHover(p.x)}: Platz ${int(-p.y)}`,
  }));
}

// ---------------------------------------------------------------- Teilen: Karte als PNG
function cssVar(name, fb) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb; }

/** Karte zeichnen (1080 × 1350, Hochformat für Messenger und soziale Netze) */
export function drawShareCard(r, canvas = document.createElement('canvas')) {
  const W = 1080, H = 1350;
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  const col = {
    bg: cssVar('--bg', '#0b0f17'), panel: cssVar('--panel', '#121826'), panel2: cssVar('--panel2', '#182033'), line: cssVar('--line', '#26314a'),
    text: cssVar('--text', '#e3e9f5'), muted: cssVar('--muted', '#95a1b8'), up: cssVar('--up', '#2bd36b'), down: cssVar('--down', '#ff5c5c'),
    accent: cssVar('--accent', '#4c8dff'), gold: cssVar('--gold', '#f5b942'), from: cssVar('--recap-from', '#18233d'),
  };
  const font = (w, px) => `${w} ${px}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  const g = c.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, col.from); g.addColorStop(0.55, col.panel); g.addColorStop(1, col.bg);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // dekorative Ringe
  c.globalAlpha = 0.08; c.strokeStyle = col.gold; c.lineWidth = 40;
  c.beginPath(); c.arc(W - 90, 150, 220, 0, 7); c.stroke(); c.globalAlpha = 1;
  const pad = 80;
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.fillStyle = col.gold; c.font = font(700, 30); c.fillText(`WIBOSIM · SAISONRÜCKBLICK${r.live ? ' · ZWISCHENSTAND' : ''}`, pad, 120);
  c.fillStyle = col.text; c.font = font(800, 64); c.fillText(`Saison ${r.season}`, pad, 200);
  c.fillStyle = col.muted; c.font = font(500, 36); c.fillText(clip(c, r.name, W - 2 * pad), pad, 252);
  // Rendite groß
  c.fillStyle = r.returnPct >= 0 ? col.up : col.down; c.font = font(800, 150);
  c.fillText(pct(r.returnPct, 1).replace(' ', ' '), pad - 6, 420);
  c.fillStyle = col.text; c.font = font(600, 34);
  c.fillText(`${r.indexName} ${pct(r.indexPct, 1).replace(' ', ' ')}  ·  ${pp(r.alpha).replace(' ', ' ')} ${r.alpha >= 0 ? 'vor' : 'hinter'} dem Index`, pad, 480);
  // Platz rechts oben
  if (r.rank) {
    c.textAlign = 'right'; c.fillStyle = col.gold; c.font = font(800, 120); c.fillText(`#${r.rank}`, W - pad, 220);
    c.fillStyle = col.muted; c.font = font(500, 32); c.fillText(`von ${r.of}`, W - pad, 262); c.textAlign = 'left';
  }
  // Erzähltext (gekürzt) – dafür werden Diagramm und Titelliste etwas kleiner
  // Saisonziele (je Ziel eine Zeile) – mit Zielen werden Erzähltext und Diagramm etwas knapper
  const goals = goalShareLines(r.goals);
  const story = r.story?.text ? storyLines(r.story.text, (t) => { c.font = font(500, 30); return c.measureText(t).width; }, W - 2 * pad - 96, goals ? 3 : 4) : [];
  // Diagramm
  const cx = pad, cy = 520, cw = W - 2 * pad, ch = story.length ? (goals ? 190 : 230) : (goals ? 240 : 300);
  roundRect(c, cx, cy, cw, ch, 28); c.fillStyle = col.panel2; c.globalAlpha = 0.75; c.fill(); c.globalAlpha = 1;
  const s = r.series ?? [];
  const e0 = s[0]?.e || r.startCash, i0 = s.find((x) => x.i)?.i;
  const A = s.map((x) => (x.e / e0) * 100), B = i0 ? s.map((x) => (x.i ? (x.i / i0) * 100 : null)) : [];
  const all = [...A, ...B.filter((v) => v !== null), 100];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 2) { hi += 1; lo -= 1; }
  const px = (i) => cx + 40 + (s.length > 1 ? (i / (s.length - 1)) * (cw - 80) : (cw - 80) / 2), py = (v) => cy + 78 + ((hi - v) / (hi - lo)) * (ch - 110);
  c.setLineDash([8, 8]); c.strokeStyle = col.line; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + 30, py(100)); c.lineTo(cx + cw - 30, py(100)); c.stroke(); c.setLineDash([]);
  const line = (vals, color, w, dash = []) => {
    c.strokeStyle = color; c.lineWidth = w; c.lineJoin = 'round'; c.setLineDash(dash); c.beginPath();
    let started = false;
    vals.forEach((v, i) => { if (v === null) return; if (!started) { c.moveTo(px(i), py(v)); started = true; } else c.lineTo(px(i), py(v)); });
    c.stroke(); c.setLineDash([]);
  };
  if (B.length) line(B, col.muted, 4, [14, 10]);
  line(A, col.accent, 7);
  c.font = font(600, 26); c.fillStyle = col.accent; c.fillRect(cx + 40, cy + 38, 30, 6); c.fillText('Dein Depot', cx + 82, cy + 50);
  c.fillStyle = col.muted; c.fillRect(cx + 260, cy + 38, 30, 6); c.fillText(r.indexName, cx + 302, cy + 50);
  let y = cy + ch + 30;
  if (story.length) {
    const bh = 64 + story.length * 42;
    roundRect(c, pad, y, W - 2 * pad, bh, 28); c.fillStyle = col.panel2; c.globalAlpha = 0.75; c.fill(); c.globalAlpha = 1;
    c.fillStyle = col.gold; c.fillRect(pad + 32, y + 30, 6, bh - 60);
    c.fillStyle = col.text; c.font = font(500, 30);
    story.forEach((l, i) => c.fillText(l, pad + 62, y + 60 + i * 42));
    if (r.story.by === 'ki') { c.textAlign = 'right'; c.fillStyle = col.muted; c.font = font(700, 18); c.fillText('KI', W - pad - 22, y + bh - 16); c.textAlign = 'left'; }
    y += bh + 22;
  }
  if (goals) {
    const lh = 40, gh = 26 + 34 + goals.lines.length * lh + 14;
    roundRect(c, pad, y, W - 2 * pad, gh, 28); c.fillStyle = col.panel2; c.globalAlpha = 0.75; c.fill(); c.globalAlpha = 1;
    c.fillStyle = col.gold; c.font = font(700, 26); c.fillText(goals.head.toUpperCase(), pad + 32, y + 50);
    goals.lines.forEach((l, i) => {
      const ly = y + 60 + (i + 1) * lh - 8;
      const tc = l.tone === 'ok' ? col.up : l.tone === 'bad' ? col.down : col.muted;
      c.fillStyle = tc; c.beginPath(); c.arc(pad + 42, ly - 9, 9, 0, 7); c.fill();
      c.font = font(700, 24); c.textAlign = 'right'; const sw = c.measureText(l.status).width; c.fillText(l.status, W - pad - 32, ly); c.textAlign = 'left';
      c.fillStyle = col.text; c.font = font(600, 28); c.fillText(clip(c, l.title, W - 2 * pad - 110 - sw), pad + 66, ly);
    });
    y += gh + 22;
  }
  // Titel (so viele, wie über den Kennzahlen Platz haben)
  for (const t of r.titles.slice(0, story.length || goals ? Math.max(0, Math.min(3, Math.floor((H - 170 - y) / 108))) : 3)) {
    roundRect(c, pad, y, W - 2 * pad, 96, 30); c.fillStyle = col.gold; c.globalAlpha = 0.13; c.fill(); c.globalAlpha = 1;
    c.fillStyle = col.gold; c.font = font(800, 34); c.fillText(t.title, pad + 32, y + 44);
    c.fillStyle = col.muted; c.font = font(500, 23); c.fillText(clip(c, t.text, W - 2 * pad - 64), pad + 32, y + 78);
    y += 108;
  }
  // Kennzahlen
  const kp = [
    ['Bester Trade', r.best ? `${signEur(r.best.pnl, 0).replace(/ /g, ' ')}` : '–', col.up],
    ['Orders', int(r.orders), col.text],
    ['Dividenden', eur(r.dividends, 0).replace(/ /g, ' '), col.text],
  ];
  const kw = (W - 2 * pad) / kp.length;
  kp.forEach(([a, b, color], i) => {
    c.fillStyle = col.muted; c.font = font(500, 26); c.fillText(a, pad + i * kw, H - 120);
    c.fillStyle = color; c.font = font(800, 40); c.fillText(clip(c, b, kw - 20), pad + i * kw, H - 70);
  });
  return canvas;
}

function clip(c, s, max) {
  let t = String(s ?? '');
  while (t.length > 1 && c.measureText(t).width > max) t = t.slice(0, -2) + '…';
  return t;
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function savePng() {
  const r = modal?.data?.review;
  if (!r) return;
  const cv = drawShareCard(r);
  const name = `wibosim-saison-${r.season}${r.live ? '-zwischenstand' : ''}.png`;
  cv.toBlob((blob) => {
    if (!blob) { toast('Das Bild konnte nicht erstellt werden.', 'err'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Bild gespeichert.', 'ok', { ms: 2500 });
  }, 'image/png');
}

export function initSeasonReview() {
  // Erzähltext vom Sprachmodell kommt nach (stage.js auf dem Server) – nur übernehmen, wenn dieselbe Saison offen ist
  on('reviewStory', (m) => {
    const r = modal?.data?.review;
    if (!r || r.season !== m.season || !!r.live !== !!m.live || !m.story?.text) return;
    r.story = m.story;
    render();
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="seasonReview"]');
    if (a) { openSeasonReview(a.dataset.season ? Number(a.dataset.season) : null); return; }
    const b = e.target.closest('[data-sv="png"]');
    if (b && modal) savePng();
  });
  document.addEventListener('change', async (e) => {
    const sel = e.target.closest?.('[data-sv="season"]');
    if (!sel || !modal) return;
    try {
      const n = Number(sel.value);
      const d = await request('seasonReview', { season: n });
      if (!modal) return;
      modal.data = d;
      render();
    } catch (err) { toast(err.message, 'err'); }
  });
}
