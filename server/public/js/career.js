// Karriere über alle Saisons (career.js am Server): Reiter „Karriere“ unter Fortschritt (Rang, Punkte, Zwischenstand,
// Trophäenregal, Archiv, Rahmen und Titel), Ranglisten „Ewig“ und „Jahr“, Karriere im Spielerprofil und im
// Saisonrückblick. Nur Prestige: Karrierepunkte geben kein Startgeld und keine Spielwerte.
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, gl } from './ui.js';
import { esc, $, int, pct, chg, dateY, player, meter, countdown, now, plural } from './util.js';
import { icon } from './icons.js';
import { art, emptyArt } from './art.js';
import { avatar } from './avatar.js';
import { laudHtml } from './playerai.js';

// Metallfarben der Pokale [hell, dunkel]
const METAL = { gold: ['#fff1a8', '#e3a21a'], silber: ['#f4f6fb', '#9aa6bf'], bronze: ['#ffd2a8', '#c0702c'], stahl: ['#e3e9f4', '#7d8aa5'] };
const METAL_NAME = { gold: 'Gold', silber: 'Silber', bronze: 'Bronze', stahl: 'Stahl' };
// Baustein → Symbol
const PART_ICON = { rank: 'trophy', play: 'check-circle', league: 'medal', alpha: 'chart-up', goals: 'flag', battle: 'swords', firm: 'briefcase', these: 'bulb', legacy: 'archive' };

/** Pokal einer Saison (Metall, Saisonnummer auf dem Sockel) */
export function cupArt(t, n, { cls = '', label = true } = {}) {
  const [c1, c2] = METAL[t?.metal] ?? METAL.stahl;
  const inner = n ? `<text x="32" y="52.6" text-anchor="middle" font-size="7.4" font-weight="800" fill="#ffffff" style="font-family:inherit">S${int(n)}</text>` : '';
  return art('cup', { cls: `car-cup m-${t?.metal ?? 'stahl'}${cls ? ` ${cls}` : ''}`, c1, c2, inner, label: label ? `Saison ${n}: ${t?.label ?? 'Pokal'} (${METAL_NAME[t?.metal] ?? 'Stahl'})` : undefined });
}

const pts = (x) => `${int(x)} P.`;
const vsIdx = (e) => (Number.isFinite(e.indexPct) ? `<small class="muted block">Index ${pct(e.indexPct, 1)}</small>` : '');
const paper = (x) => (x ? `<span title="${esc(x.name)}">${esc(x.symbol ?? x.name)}</span> <small class="${x.pnl >= 0 ? 'up' : 'down'}">${Number.isFinite(x.pct) ? pct(x.pct, 1) : ''}</small>` : '<span class="muted">–</span>');
const firmCell = (f) => (f ? `${esc(f.name)}${f.rank ? ` <small class="muted">Platz ${int(f.rank)}/${int(f.of)}</small>` : ''}${f.miles ? ` <small class="muted">· ${int(f.miles)} Meilenst.</small>` : ''}` : '<span class="muted">–</span>');
const leagueCell = (e) => (e.tier ? `${esc(e.tier)}${e.leagueChange && e.leagueChange !== 'Klassenerhalt' ? ` <small class="${e.leagueChange === 'Aufstieg' ? 'up' : 'down'}">${e.leagueChange === 'Aufstieg' ? '▲' : '▼'} ${esc(e.newTier ?? '')}</small>` : ''}` : '–');

/** Bausteine „So kamen deine Punkte zustande“ */
function partsHtml(parts, { total, raw, cap, capped, live = false } = {}) {
  const max = Math.max(10, ...parts.map((p) => p.pts));
  return `<ul class="car-parts">${parts.map((p) => `<li class="${p.pts ? '' : 'zero'}"><span class="cp-ic">${icon(PART_ICON[p.id] ?? 'star', { size: 16 })}</span>
      <span class="cp-l"><b>${esc(p.label)}</b><small class="muted">${esc(p.why)}</small></span>
      <span class="cp-bar">${meter(Math.max(0, p.pts) / max, { label: `${p.label}: ${p.pts} Punkte`, cls: 'car-meter' })}</span><b class="cp-v${p.pts < 0 ? ' down' : ''}">${p.pts > 0 ? `+${int(p.pts)}` : p.pts < 0 ? `−${int(-p.pts)}` : '0'}</b></li>`).join('')}</ul>
    <p class="car-sum">${live ? 'Voraussichtlich' : 'Summe'} <b>${int(total)} Karrierepunkte</b>${capped ? ` <small class="muted">(${int(raw)} erreicht, je Saison höchstens ${int(cap)})</small>` : raw < 0 ? ` <small class="muted">(${int(raw)} erreicht, eine Saison zählt mindestens 0)</small>` : ''}</p>`;
}

/** Leiter der Karriereränge */
function ladderHtml(c) {
  return `<ol class="car-ladder" aria-label="Karriereränge">${c.ranks.map((t, i) => `<li class="${i < c.rank.i ? 'done' : i === c.rank.i ? 'cur' : ''}"${i === c.rank.i ? ' aria-current="step"' : ''}><span class="cl-n">${i + 1}</span><span class="cl-t">${esc(t)}</span></li>`).join('')}</ol>`;
}

/** Regal mit Saison-Trophäen (neueste zuerst) */
function shelfHtml(archive, max = 24) {
  const list = archive.filter((e) => e.trophy).slice(0, max);
  if (!list.length) return emptyArt('trophy', 'Noch keine Trophäe – nach dem ersten gewerteten Saisonende steht hier dein erster Pokal.', { size: 'sm' });
  return `<ul class="car-shelf">${list.map((e) => `<li title="Saison ${int(e.n)}: ${esc(e.trophy.label)}">${cupArt(e.trophy, e.n)}<small>${esc(e.trophy.label)}</small></li>`).join('')}</ul>`;
}

/** Archiv aller eigenen Saisons (Tabelle, am Handy Karten); details: Bausteine je Saison aufklappbar */
function archiveHtml(c, { details = null, limit = 40 } = {}) {
  const rows = c.archive.slice(0, limit);
  if (!rows.length) return '<p class="muted">Noch keine abgeschlossene Saison im Archiv.</p>';
  const body = rows.map((e) => {
    const d = details?.[e.n];
    return `<tr><td data-l="Saison"><b>${int(e.n)}</b>${e.est ? ' <small class="muted" title="Aus Altdaten nachgezogen">geschätzt</small>' : ''}</td>
      <td class="num" data-l="Punkte"><b>${int(e.pts)}</b></td>
      <td class="num" data-l="Platz">${e.rank ? `${int(e.rank)} / ${int(e.of)}` : '<span class="muted">–</span>'}</td>
      <td data-l="Liga">${leagueCell(e)}</td>
      <td class="num" data-l="Rendite">${chg(e.returnPct)}${vsIdx(e)}</td>
      <td data-l="Bestes Papier">${paper(e.best)}</td><td data-l="Schlechtestes">${paper(e.worst)}</td>
      <td data-l="Firma">${firmCell(e.firm)}</td>
      <td data-l="Trophäe">${e.trophy ? `<span class="car-tr">${cupArt(e.trophy, e.n, { cls: 'car-cup-s', label: false })}<small>${esc(e.trophy.label)}</small></span>` : '<span class="muted">–</span>'}</td></tr>
      ${d ? `<tr class="car-det"><td colspan="9"><details><summary>So kamen die ${int(e.pts)} Punkte zustande</summary>${partsHtml(d.parts, { total: e.pts, raw: d.raw, cap: S.career?.cap, capped: d.capped })}</details></td></tr>` : ''}`;
  }).join('');
  return `<div class="scroll-x"><table class="car-arch"><thead><tr><th>Saison</th><th class="num">Punkte</th><th class="num">Platz</th><th>Liga</th><th class="num">Rendite</th><th>Bestes Papier</th><th>Schlechtestes</th><th>Firma</th><th>Trophäe</th></tr></thead><tbody>${body}</tbody></table></div>
    ${c.legacy ? `<p class="muted small">Dazu ${int(c.legacy.seasons)} ${plural(c.legacy.seasons, 'frühere Saison', 'frühere Saisons')} ohne gespeicherten Rückblick: ${int(c.legacy.pts)} Punkte (aus Altdaten geschätzt).</p>` : ''}`;
}

/** Was beim Saisonwechsel bleibt und was neu startet */
function changeHtml(c) {
  const se = c.seasonEnd;
  const left = se?.endsAt ? se.endsAt - now() : null;
  const keep = ['Stufe und Erfahrung', 'Liga (mit Auf- oder Abstieg)', 'Erfolge und Abzeichen', 'Karrierepunkte, Trophäen und Archiv', c.firm ? `Deine Firma ${c.firm.name} und deine Gründerbeteiligung` : 'Eine eigene Firma samt Gründerbeteiligung'];
  const reset = ['Depot: alle starten mit dem Startkapital', 'Positionen, Orders und Hebelprodukte werden ausgebucht', 'Clan-Fonds werden ausgezahlt', 'Saisonziele und Saisonrangliste beginnen neu'];
  return `<section class="car-change" aria-label="Saisonwechsel"><header>${art('calendar', { cls: 'car-ch-art' })}<div><h3 class="h4">Saisonwechsel${left > 0 ? ` in ${esc(countdown(left))}` : ''}</h3><small class="muted">Saison ${int(se?.n)} · fair für alle: Das Depot startet neu, Ansehen bleibt.</small></div></header>
    <div class="car-ch-cols"><div><p class="car-ch-h up">${icon('check-circle', { size: 16 })} Bleibt</p><ul>${keep.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><p class="car-ch-h">${icon('refresh', { size: 16 })} Startet neu</p><ul>${reset.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div></section>`;
}

/** Rahmen und Titel wählen (nur Kosmetik) */
function styleHtml(c) {
  const me = S.profile?.name ?? '';
  const st = c.style;
  const frames = [{ id: '', label: 'Ohne Rahmen', ok: true, need: '' }, ...st.frames];
  return `<div class="car-style"><p class="muted small">Freischaltungen sind reine Kosmetik: Rahmen um deinen Avatar (überall im Spiel sichtbar) und ein Titel im Profil.</p>
    <div class="car-frames" role="radiogroup" aria-label="Avatar-Rahmen">${frames.map((f) => {
      const on = (st.frame ?? '') === f.id;
      return `<button type="button" class="car-fr${on ? ' on' : ''}${f.ok ? '' : ' locked'}" role="radio" aria-checked="${on}" data-act="carFrame" data-f="${esc(f.id)}" data-k="carfr-${esc(f.id || 'none')}" ${f.ok ? '' : 'aria-disabled="true"'} title="${esc(f.ok ? f.label : `${f.label}: ${f.need}`)}">
        ${avatar(me, { size: 46, frame: f.id || null })}<small>${esc(f.label)}</small>${f.ok ? '' : `<span class="car-lock">${icon('lock', { size: 12 })}<span class="sr">gesperrt: ${esc(f.need)}</span></span>`}</button>`;
    }).join('')}</div>
    <label class="car-title-l" for="carTitle">Titel im Profil</label>
    <select id="carTitle" data-k="carTitle"><option value="">Aktueller Karriererang (${esc(c.rank.title)})</option>${st.titles.map((t) => `<option value="${esc(t.id)}" ${st.title === t.id ? 'selected' : ''} ${t.ok ? '' : 'disabled'}>${esc(t.label)}${t.ok ? '' : ` – ${esc(t.need)}`}</option>`).join('')}</select></div>`;
}

const CONV_TXT = { niedrig: 'niedrig (55 %)', mittel: 'mittel (65 %)', hoch: 'hoch (80 %)' };
const thHist = (hist) => (hist?.length ? `<ul class="car-th-hist">${hist.map((e) => `<li><b class="${e.pts >= 0 ? 'up' : 'down'}">${e.pts > 0 ? '+' : e.pts < 0 ? '−' : ''}${int(Math.abs(e.pts))} P.</b> Saison ${int(e.n)}: ${esc(e.label)} <small class="muted">(${esc(e.conv)}) · Korb ${pct(e.ret * 100, 1)}, WIBO-10 ${pct(e.idxRet * 100, 1)} · ${e.hit ? 'getroffen' : e.weak ? 'nur mit dem Markt' : 'nicht getroffen'}</small></li>`).join('')}</ul>` : '');

/** Saisonthese: Abgabe in den ersten Handelstagen, danach gesperrt mit Zwischenstand */
function thesisHtml(t) {
  if (!t) return '';
  const head = `<h3 class="h4">${icon('bulb', { size: 16 })} ${gl('Saisonthese')}${t.title ? ' <span class="chip car-chip">Vordenker</span>' : ''}</h3>`;
  let body;
  if (t.cur) {
    const L = t.cur.live;
    body = `<p><b>${esc(t.cur.label)}</b> · Überzeugung ${esc(CONV_TXT[t.cur.conv] ?? t.cur.conv)} <small class="muted">· abgegeben an Handelstag ${int(t.cur.day)}, gesperrt bis Saisonende · ${t.public ? 'im Profil öffentlich' : 'ab der Saisonmitte im Profil öffentlich'}</small></p>
      ${L ? `<p class="small">Zwischenstand: Korb ${chg(L.ret * 100)}, WIBO-10 ${chg(L.idxRet * 100)} → ${L.hit ? (L.weak ? 'getroffen, aber nur mit dem Markt (halbe Punkte)' : 'getroffen') : 'nicht getroffen'}: <b class="${L.pts >= 0 ? 'up' : 'down'}">${L.pts > 0 ? '+' : ''}${int(L.pts)} Karrierepunkte</b> <small class="muted">(erwartete Bewegung ${pct(t.cur.exp * 100, 1).replace('+', '±')})</small></p>` : ''}`;
  } else if (t.window?.open) {
    const stocks = (S.tickers ?? []).filter((x) => (x.kind ?? 'stock') === 'stock' && !x.allDay && !x.firm);
    const pick = (i) => `<input id="thSym${i}" list="thSyms" maxlength="8" autocomplete="off" placeholder="Aktie ${i + 1}" aria-label="Aktie ${i + 1}" class="th-sym">`;
    body = `<p class="small">Leg dich fest – noch ${int(t.window.left + 1)} ${plural(t.window.left + 1, 'Handelstag', 'Handelstage')}: bis zu ${int(t.maxPicks)} Aktien <i>oder</i> eine Branche, eine Richtung und deine Überzeugung. Danach ist die These bis zum Saisonende gesperrt. Treffer bringen Karrierepunkte, Fehlschläge kosten – je höher die Überzeugung, desto mehr in beide Richtungen. Kein Geld, nur Ansehen.</p>
      <form id="thesisForm" class="th-form"><datalist id="thSyms">${stocks.map((x) => `<option value="${esc(x.symbol)}">${esc(x.name)}</option>`).join('')}</datalist>
        <div class="row wrap">${[0, 1, 2].slice(0, t.maxPicks).map(pick).join('')}
          <label>oder Branche <select id="thSector"><option value="">–</option>${(t.sectors ?? []).map((x) => `<option value="${esc(x.key)}">${esc(x.name)}</option>`).join('')}</select></label></div>
        <div class="row wrap"><label>Richtung <select id="thDir">${Object.entries(t.dirs).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select></label>
          <label>Überzeugung <select id="thConv">${Object.keys(t.conv).map((k) => `<option value="${esc(k)}" ${k === 'mittel' ? 'selected' : ''}>${esc(CONV_TXT[k] ?? k)}</option>`).join('')}</select></label>
          <button type="submit" class="btn primary">These abgeben</button></div></form>`;
  } else {
    body = `<p class="muted small">${t.window?.on === false ? 'Die Saisonthese ist zurzeit ausgeschaltet.' : `Diese Saison hast du keine These abgegeben – das geht nur in den ersten ${int(t.window?.days ?? 5)} Handelstagen einer Saison.`}</p>`;
  }
  return `<section class="car-sec car-th">${head}${body}${thHist(t.hist)}</section>`;
}

/** Reiter „Karriere“ (Fortschritt) */
export function careerTabHtml() {
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um deine Karriere zu sehen.</p>';
  const c = S.career;
  if (!c) return '<p class="muted">Lade …</p>';
  const me = S.profile?.name ?? '';
  const b = S.careerBoard?.me;
  const nx = c.rank.next;
  const kpis = [
    ['Karrierepunkte', int(c.points), b?.eternal ? `Ewig: Platz ${int(b.eternal.rank)} von ${int(b.eternal.of)}` : 'noch nicht platziert'],
    [`Jahr ${int(c.year.n)}`, `${int(c.year.pts)} P.`, `Saisons ${int(c.year.from)}–${int(c.year.to)}${b?.year ? ` · Platz ${int(b.year.rank)}` : ''}`],
    ['Ø-Perzentil', c.avgPct === null ? '–' : int(c.avgPct), 'letzte 4 gewerteten Saisons'],
    ['Beste Saison', `${int(c.best)} P.`, `${int(c.seasons)} ${plural(c.seasons, 'Saison', 'Saisons')} gespielt`],
  ];
  const pv = c.preview;
  return `<div class="car-hero">
      <div class="car-id">${avatar(me, { size: 76, cls: 'car-av' })}<div><small class="muted">Karriererang ${int(c.rank.i + 1)} von ${int(c.ranks.length)}</small><h3 class="car-title">${esc(c.title)}</h3>
        ${c.title !== c.rank.title ? `<small class="muted">Rang: ${esc(c.rank.title)}</small>` : ''}${c.yearWins.length ? ` <span class="chip car-chip">${icon('crown', { size: 14 })} Jahresmeister ${c.yearWins.map((y) => int(y)).join(', ')}</span>` : ''}</div></div>
      <div class="car-next">${nx ? `<small class="muted">noch <b>${int(nx.min - c.points)} Punkte</b> bis „${esc(nx.title)}“</small>${meter(c.rank.progress, { label: `Fortschritt bis ${nx.title}`, cls: 'car-meter big' })}` : `<small class="muted">Höchster Karriererang erreicht.</small>${meter(1, { label: 'Höchster Rang', cls: 'car-meter big' })}`}</div>
      <div class="car-kpis">${kpis.map(([a, v, s]) => `<div><small>${a}</small><b>${v}</b><small class="muted">${s}</small></div>`).join('')}</div></div>
    ${c.on === false ? '<p class="warn small">Die Spielleitung hat die Vergabe von Karrierepunkten zurzeit ausgeschaltet.</p>' : ''}
    <div class="grid2 car-grid">
      <section class="car-sec"><h3 class="h4">${icon('timer', { size: 16 })} Laufende Saison ${pv ? int(pv.season) : ''} <small class="muted">Zwischenstand</small></h3>
        ${pv ? `<p class="muted small">So viele Punkte gäbe es, wenn die Saison jetzt endete.</p>${partsHtml(pv.parts, { total: pv.pts, raw: pv.raw, cap: pv.cap, capped: pv.capped, live: true })}` : '<p class="muted">Kein Zwischenstand verfügbar.</p>'}</section>
      <div class="col-stack">${changeHtml(c)}
        <section class="car-sec"><h3 class="h4">${icon('star', { size: 16 })} Karriereleiter</h3>${ladderHtml(c)}
          <p class="muted small">Der Karriererang misst deine Leistung über Saisons. Die Stufe misst deine Erfahrung (Aufgaben, Erfolge) und schaltet Funktionen frei – zwei getrennte Leitern.</p></section></div>
    </div>
    ${thesisHtml(c.thesis)}
    <section class="car-sec"><h3 class="h4">${icon('trophy', { size: 16 })} Trophäenregal</h3>${shelfHtml(c.archive)}</section>
    <section class="car-sec"><h3 class="h4">${icon('archive', { size: 16 })} Archiv deiner Saisons</h3>${archiveHtml(c, { details: c.details })}</section>
    ${c.adj?.length ? `<section class="car-sec"><h3 class="h4">${icon('wrench', { size: 16 })} Korrekturen der Spielleitung</h3><ul class="car-adj">${c.adj.map((a) => `<li><b class="${a.delta >= 0 ? 'up' : 'down'}">${a.delta > 0 ? '+' : '−'}${int(Math.abs(a.delta))}</b> ${esc(a.why)} <small class="muted">${dateY(a.ts)} · Saison ${int(a.season)}</small></li>`).join('')}</ul></section>` : ''}
    <section class="car-sec"><h3 class="h4">${icon('sparkles', { size: 16 })} Rahmen &amp; Titel</h3>${styleHtml(c)}</section>
    <p class="muted small">Karrierepunkte gibt es am Saisonende für Platzierung, Liga, Rendite gegen den WIBO-10, Saisonziele, Battles und Turniere, deine Saisonthese sowie deine Firma – höchstens ${int(c.cap)} je Saison. Sie bringen nur Ansehen: kein Startgeld, keine Spielvorteile.</p>`;
}

/** Ranglisten „Ewig“ (Karrierepunkte gesamt) und „Jahr“ (vier Saisons) */
export function careerLbHtml(kind, podium, me) {
  const b = S.careerBoard;
  if (!b) return '<p class="muted">Lade …</p>';
  const year = kind === 'year';
  const list = year ? b.year.rows : b.eternal;
  const head = year
    ? `<p class="small">Jahreswertung ${int(b.year.year)}: Saisons ${int(b.year.from)} bis ${int(b.year.to)} · ${int(b.year.done)} von 4 gewertet${b.year.skipped?.length ? ` (Saison ${b.year.skipped.map((k) => int(k)).join(', ')} ohne Wertung beendet)` : ''}. Wer nach der vierten Saison vorn liegt, wird Jahresmeister und kommt in die Ruhmeshalle.</p>`
    : '<p class="small">Ewige Rangliste: alle Karrierepunkte seit dem ersten Tag. Daneben das Ø-Perzentil der letzten vier gewerteten Saisons – die faire Kennzahl für Spieler, die erst später eingestiegen sind.</p>';
  const mine = year ? b.me?.year : b.me?.eternal;
  const own = loggedIn() ? (mine ? `Dein Platz: <b>${int(mine.rank)}</b> von ${int(mine.of)} · ${int(mine.pts)} Punkte` : 'Du hast hier noch keine Punkte.') : '';
  if (!list.length) return head + emptyArt(year ? 'laurel' : 'trophy', year ? 'In diesem Karrierejahr ist noch keine Saison abgeschlossen.' : 'Die ewige Rangliste füllt sich mit dem ersten Saisonende.', { size: 'sm' });
  const top = list.slice(0, 3).map((r) => ({ name: r.name, rank: r.rank, val: `${int(r.pts)} P.`, sub: year ? `Ø-Perzentil ${r.avgPct ?? '–'}` : esc(r.title) }));
  const rest = list.slice(3);
  return `${head}<p class="small">${own}</p>${podium(top, me)}${rest.length ? `<div class="scroll-x"><table class="lb-rest car-lb"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">Punkte</th>${year ? '<th class="num">Saisons</th>' : '<th>Karriererang</th><th class="num">Saisons</th>'}<th class="num">Ø-Perzentil</th></tr></thead><tbody>
    ${rest.map((r) => `<tr class="${r.name === me ? 'me' : ''}"><td class="num">${int(r.rank)}</td><td>${player(r.name, { av: 24 })}${r.yearWins ? ` <span class="car-crown" title="Jahresmeister">${icon('crown', { size: 14 })}</span>` : ''}</td><td class="num" data-l="Punkte">${int(r.pts)}</td>${year ? `<td class="num" data-l="Saisons">${int(r.seasons)}</td>` : `<td data-l="Rang">${esc(r.title)}</td><td class="num" data-l="Saisons">${int(r.seasons)}</td>`}<td class="num" data-l="Ø-Perzentil">${r.avgPct ?? '–'}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
}

/** Jahresmeister in der Ruhmeshalle */
export function yearHallHtml(list) {
  if (!list?.length) return '';
  return `<h3 class="h4 car-hall-h">${art('laurel', { cls: 'car-hall-art' })} Jahresmeister</h3><ol class="hof">${list.map((h) => `<li><span class="medal">${icon('crown', { cls: 'gold-t' })}</span> ${player(h.top[0].name, { av: 22 })} <b>${int(h.top[0].pts)} P.</b> <span class="muted small">Jahr ${int(h.year)} · Saisons ${int(h.from)}–${int(h.to)}${h.top[1] ? ` · vor ${esc(h.top[1].name)}${h.top[2] ? ` und ${esc(h.top[2].name)}` : ''}` : ''}</span>${laudHtml(h.laud)}</li>`).join('')}</ol>`;
}

/** Saisonthese im fremden Profil: erst ab der Saisonmitte sichtbar */
function profThesis(t) {
  if (!t) return '';
  const cur = t.cur ? `<p class="small">${icon('bulb', { size: 14 })} ${gl('Saisonthese')}: <b>${esc(t.cur.label)}</b> <small class="muted">(Überzeugung ${esc(t.cur.conv)})</small></p>` : t.hidden ? `<p class="small muted">${icon('bulb', { size: 14 })} Saisonthese abgegeben – sichtbar ab der Saisonmitte.</p>` : '';
  const last = t.hist?.[0];
  return `${cur}${last ? `<p class="small muted">Letzte These (Saison ${int(last.n)}): ${esc(last.label)} – ${last.hit ? 'getroffen' : 'nicht getroffen'}${t.title ? ' · Titel „Vordenker“' : ''}</p>` : ''}`;
}

/** Karriere im öffentlichen Spielerprofil */
export function careerProfileHtml(c) {
  if (!c) return '';
  const recent = c.archive.slice(0, 6);
  return `<section class="car-prof" aria-label="Karriere">
    <div class="car-prof-h">${c.yearWins.length ? art('laurel', { cls: 'car-prof-art' }) : art('cup', { cls: 'car-prof-art', ...(c.rank.i >= 6 ? {} : c.rank.i >= 4 ? { c1: METAL.silber[0], c2: METAL.silber[1] } : { c1: METAL.bronze[0], c2: METAL.bronze[1] }) })}
      <div><small class="muted">Karriere · Rang ${int(c.rank.i + 1)} von ${int(c.ranks.length)}</small><b class="car-prof-t">${esc(c.title)}</b>
        <small>${int(c.points)} Karrierepunkte · Ø-Perzentil ${c.avgPct ?? '–'} · Jahr ${int(c.year.n)}: ${int(c.year.pts)} P.${c.yearWins.length ? ` · Jahresmeister ${c.yearWins.map((y) => int(y)).join(', ')}` : ''}</small></div></div>
    ${profThesis(c.thesis)}
    ${c.archive.some((e) => e.trophy) ? `<div class="car-shelf-s">${shelfHtml(c.archive, 8)}</div>` : ''}
    ${recent.length ? `<details class="car-prof-arch"><summary>Archiv: ${int(c.seasons)} ${plural(c.seasons, 'Saison', 'Saisons')}</summary>${archiveHtml({ ...c, archive: recent }, { limit: 6 })}</details>` : '<p class="muted small">Noch keine abgeschlossene Saison.</p>'}
  </section>`;
}

/** Karrierepunkte im Saisonrückblick */
export function careerReviewHtml(car) {
  if (!car?.parts?.length) return '';
  return `<section class="sv-career car-sec"><p class="sv-lbl">${icon('trophy', { size: 16 })} ${car.live ? 'Karrierepunkte (Zwischenstand)' : `Karrierepunkte: +${int(car.pts)}`}${car.title ? ` <span class="muted">· ${esc(car.title)}${Number.isFinite(car.total) ? `, ${int(car.total)} gesamt` : ''}</span>` : ''}</p>
    ${partsHtml(car.parts, { total: car.pts, raw: car.raw, cap: car.cap, capped: car.capped, live: !!car.live })}
    ${car.trophy ? `<p class="car-rv-tr">${cupArt(car.trophy, car.season, { cls: 'car-cup-s', label: false })} Trophäe: <b>${esc(car.trophy.label)}</b></p>` : ''}</section>`;
}

// ---------------------------------------------------------------- Laden und Aktionen
export async function loadCareer() {
  if (!loggedIn()) return;
  try {
    const [c, b] = await Promise.all([request('career'), request('careerBoard')]);
    S.career = c.career; S.careerBoard = b.board;
    changed('career', 'careerBoard');
  } catch (e) { toast(e.message, 'err'); }
}
export async function loadCareerBoard() {
  try { S.careerBoard = (await request('careerBoard')).board; changed('careerBoard'); } catch (e) { toast(e.message, 'err'); }
}

async function setStyle(body, okMsg) {
  try {
    S.career = (await request('careerStyle', body)).career;
    changed('career');
    toast(okMsg, 'ok', { ms: 2500 });
  } catch (e) { toast(e.message, 'err'); }
}

export function initCareer() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="carFrame"]');
    if (!a) return;
    if (a.classList.contains('locked')) { toast(a.title, 'info', { ms: 3500 }); return; }
    const f = a.dataset.f || null;
    setStyle({ frame: f }, f ? 'Rahmen gesetzt – er ist jetzt überall an deinem Avatar zu sehen.' : 'Rahmen entfernt.');
  });
  document.addEventListener('submit', async (e) => {
    if (e.target?.id !== 'thesisForm') return;
    e.preventDefault();
    const sector = $('#thSector')?.value || '';
    const symbols = [0, 1, 2].map((i) => $(`#thSym${i}`)?.value.trim().toUpperCase()).filter(Boolean);
    if (!sector && !symbols.length) { toast('Bitte mindestens eine Aktie oder eine Branche wählen', 'err'); return; }
    if (sector && symbols.length) { toast('Entweder Aktien oder eine Branche – nicht beides', 'err'); return; }
    const body = { dir: $('#thDir').value, conv: $('#thConv').value, ...(sector ? { sector } : { symbols }) };
    try {
      S.career = (await request('thesisFile', body)).career;
      changed('career');
      toast('Saisonthese abgegeben – sie ist jetzt bis zum Saisonende gesperrt.', 'ok', { ms: 3500 });
    } catch (err) { toast(err.message, 'err'); }
  });
  document.addEventListener('change', (e) => {
    if (e.target?.id !== 'carTitle') return;
    const v = e.target.value || null;   // Wert lesen, bevor etwas neu gezeichnet wird
    setStyle({ title: v }, 'Titel gespeichert.');
  });
  // nach dem Abmelden nichts Fremdes zeigen
  sub('profile', () => { if (!loggedIn()) { S.career = null; if (S.careerBoard) S.careerBoard = { ...S.careerBoard, me: null }; } });
}
