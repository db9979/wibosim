// Karriere über alle Saisons (career.js am Server): Reiter „Karriere“ unter Fortschritt (Rang, Punkte, Zwischenstand,
// Trophäenregal, Archiv, Rahmen und Titel), Ranglisten „Alle Saisons“ und „Jahr“, Karriere im Spielerprofil und im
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
const paper = (x) => (x ? `<span title="${esc(x.name)}">${esc(x.symbol ?? x.name)}</span> <small class="${x.pnl >= 0 ? 'up' : 'down'}">${Number.isFinite(x.pct) ? pct(x.pct, 1) : ''}</small>` : '<span class="muted">–</span>');
const firmCell = (f) => (f ? `${esc(f.name)}${f.rank ? ` <small class="muted">Platz ${int(f.rank)}/${int(f.of)}</small>` : ''}${f.miles ? ` <small class="muted">· ${int(f.miles)} Meilenst.</small>` : ''}` : '<span class="muted">–</span>');
const leagueCell = (e) => (e.tier ? `${esc(e.tier)}${e.leagueChange && e.leagueChange !== 'Klassenerhalt' ? ` <small class="${e.leagueChange === 'Aufstieg' ? 'up' : 'down'}">${e.leagueChange === 'Aufstieg' ? '▲' : '▼'} ${esc(e.newTier ?? '')}</small>` : ''}` : '–');

/** Bausteine „So kamen deine Punkte zustande“ */
function partsHtml(parts, { total, raw, cap, capped, live = false, foldZero = false } = {}) {
  const max = Math.max(10, ...parts.map((p) => p.pts));
  const li = (p) => `<li class="${p.pts ? '' : 'zero'}"><span class="cp-ic">${icon(PART_ICON[p.id] ?? 'star', { size: 16 })}</span>
      <span class="cp-l"><b>${esc(p.label)}</b><small class="muted">${esc(p.why)}</small></span>
      <span class="cp-bar">${meter(Math.max(0, p.pts) / max, { label: `${p.label}: ${p.pts} Punkte`, cls: 'car-meter' })}</span><b class="cp-v${p.pts < 0 ? ' down' : ''}">${p.pts > 0 ? `+${int(p.pts)}` : p.pts < 0 ? `−${int(-p.pts)}` : '0'}</b></li>`;
  // Reiter „Karriere“: Bausteine ohne Punkte zugeklappt unter der Liste
  const zero = foldZero ? parts.filter((p) => !p.pts) : [];
  const main = foldZero ? parts.filter((p) => p.pts) : parts;
  return `${main.length ? `<ul class="car-parts">${main.map(li).join('')}</ul>` : emptyArt('star', 'Noch keine Punkte in dieser Saison.', { size: 'sm', cls: 'car-none' })}
    ${zero.length ? `<details class="tm-fold car-zero"><summary>Noch ohne Punkte <small class="muted">${esc(zero.map((p) => p.label).join(', '))}</small></summary><div class="tm-fold-b"><ul class="car-parts">${zero.map(li).join('')}</ul></div></details>` : ''}
    <p class="car-sum">${live ? 'Voraussichtlich' : 'Summe'} <b>${int(total)} Karrierepunkte</b>${capped ? ` <small class="muted">(${int(raw)} erreicht, je Saison höchstens ${int(cap)})</small>` : raw < 0 ? ` <small class="muted">(${int(raw)} erreicht, eine Saison zählt mindestens 0)</small>` : ''}</p>`;
}

/** Leiter der Karriereränge */
function ladderHtml(c) {
  return `<ol class="car-ladder" aria-label="Karriereränge">${c.ranks.map((t, i) => `<li class="${i < c.rank.i ? 'done' : i === c.rank.i ? 'cur' : ''}"${i === c.rank.i ? ' aria-current="step"' : ''}><span class="cl-n">${i + 1}</span><span class="cl-t">${esc(t)}</span></li>`).join('')}</ol>`;
}

/** Regal mit Saison-Trophäen (neueste zuerst) */
function shelfHtml(archive, max = 24, { more = '', line = false } = {}) {
  const all = archive.filter((e) => e.trophy);
  if (!all.length) return line ? '<p class="muted small car-none">Noch keine Trophäe – nach dem ersten gewerteten Saisonende steht hier dein erster Pokal.</p>' : emptyArt('trophy', 'Noch keine Trophäe – nach dem ersten gewerteten Saisonende steht hier dein erster Pokal.', { size: 'sm' });
  const { shown, btn } = more ? capList(more, all, max) : { shown: all.slice(0, max), btn: '' };
  return `<ul class="car-shelf">${shown.map((e) => `<li title="Saison ${int(e.n)}: ${esc(e.trophy.label)}">${cupArt(e.trophy, e.n)}<small>${esc(e.trophy.label)}</small></li>`).join('')}</ul>${btn}`;
}

// gekürzte Listen im Reiter „Karriere“ („Alle anzeigen“, .td-more): welche ganz offen sind
const carOpen = new Set();
function capList(k, list, n) {
  const open = carOpen.has(k);
  const shown = open || list.length <= n + 1 ? list : list.slice(0, n);
  const btn = list.length > n + 1 ? `<button type="button" class="td-more" data-act="carMore" data-k="${esc(k)}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, btn };
}

/** Archiv als kompakte Zeilen (eine Zeile je Saison, Einzelheiten und Punkte aufklappbar) – ohne Querscrollen */
function archiveRowsHtml(c, { details = null, limit = 40, more = '' } = {}) {
  const all = c.archive.slice(0, limit);
  if (!all.length) return emptyArt('laurel', 'Noch keine abgeschlossene Saison im Archiv.', { size: 'sm', cls: 'car-none' });
  const { shown, btn } = more ? capList(more, all, 5) : { shown: all, btn: '' };
  const kv = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const row = (e) => {
    const d = details?.[e.n];
    return `<li><details class="tm-fold car-ar"><summary><span class="car-ar-n">Saison ${int(e.n)}${e.est ? ' <small class="muted" title="Aus Altdaten nachgezogen">geschätzt</small>' : ''}</span>
        <b class="car-ar-p">${int(e.pts)} P.</b><span class="car-ar-r">${e.rank ? `Platz ${int(e.rank)}/${int(e.of)}` : '–'}</span><span class="car-ar-l">${leagueCell(e)}</span>
        <span class="car-ar-c">${chg(e.returnPct)}</span><span class="car-ar-t">${e.trophy ? cupArt(e.trophy, e.n, { cls: 'car-cup-s', label: false }) : ''}</span></summary>
      <div class="tm-fold-b"><dl class="car-ar-d">${kv('Rendite', `${chg(e.returnPct)}${Number.isFinite(e.indexPct) ? ` <small class="muted">Index ${pct(e.indexPct, 1)}</small>` : ''}`)}${kv('Bestes Papier', paper(e.best))}${kv('Schlechtestes', paper(e.worst))}${kv('Firma', firmCell(e.firm))}${kv('Trophäe', e.trophy ? esc(e.trophy.label) : '<span class="muted">–</span>')}</dl>
        ${d ? `<p class="car-ar-h">So kamen die ${int(e.pts)} Punkte zustande</p>${partsHtml(d.parts, { total: e.pts, raw: d.raw, cap: S.career?.cap, capped: d.capped })}` : ''}</div></details></li>`;
  };
  return `<ul class="car-arl">${shown.map(row).join('')}</ul>${btn}
    ${c.legacy ? `<p class="muted small">Dazu ${int(c.legacy.seasons)} ${plural(c.legacy.seasons, 'frühere Saison', 'frühere Saisons')} ohne gespeicherten Rückblick: ${int(c.legacy.pts)} Punkte (aus Altdaten geschätzt).</p>` : ''}`;
}

/** Was beim Saisonwechsel bleibt und was neu startet */
function changeHtml(c) {
  const se = c.seasonEnd;
  const left = se?.endsAt ? se.endsAt - now() : null;
  const keep = ['Stufe und Erfahrung', 'Liga (mit Auf- oder Abstieg)', 'Erfolge und Abzeichen', 'Karrierepunkte, Trophäen und Archiv', c.firm ? `Deine Firma ${c.firm.name} und deine Gründerbeteiligung` : 'Eine eigene Firma samt Gründerbeteiligung'];
  const reset = ['Depot: alle starten mit dem Startkapital', 'Positionen, Orders und Hebelprodukte werden ausgebucht', 'Clan-Fonds werden ausgezahlt', 'Saisonziele und Saisonrangliste beginnen neu'];
  return `<details class="tm-fold car-change2" aria-label="Saisonwechsel"><summary>Saisonwechsel${left > 0 ? ` in ${esc(countdown(left))}` : ''} <small class="muted">was bleibt, was neu startet</small></summary><div class="tm-fold-b">
    <p class="muted small">Saison ${int(se?.n)} · fair für alle: Das Depot startet neu, Ansehen bleibt.</p>
    <div class="car-ch-cols"><div><p class="car-ch-h up">${icon('check-circle', { size: 16 })} Bleibt</p><ul>${keep.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><p class="car-ch-h">${icon('refresh', { size: 16 })} Startet neu</p><ul>${reset.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div></div></details>`;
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
  return `<section class="car-sec car-th">${head}${body}${t.hist?.length ? `<details class="tm-fold car-th-fold"><summary>Frühere Thesen <small class="muted">(${int(t.hist.length)})</small></summary><div class="tm-fold-b">${thHist(t.hist)}</div></details>` : ''}</section>`;
}

/** Reiter „Karriere“ (Fortschritt): Kopf mit Rang und nächstem Rang, Kennzahlen (.td-kpi), „Als Nächstes“ (Saisonthese),
 *  links Zwischenstand der laufenden Saison, rechts Karriereleiter und These, darunter Archiv (Zeilen) und Trophäen –
 *  gekürzt mit „Alle anzeigen“; Saisonwechsel, Rahmen &amp; Titel und Regeln aufklappbar. */
export function careerTabHtml() {
  if (!loggedIn()) return '<p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um deine Karriere zu sehen.</p>';
  const c = S.career;
  if (!c) return '<p class="muted">Lade …</p>';
  const me = S.profile?.name ?? '';
  const b = S.careerBoard?.me;
  const nx = c.rank.next;
  const kpi = (k, v, sub) => `<div class="td-kpi"><small>${k}</small><b>${v}</b><span>${sub}</span></div>`;
  const kpis = [
    kpi('Karrierepunkte', int(c.points), b?.eternal ? `Alle Saisons: Platz ${int(b.eternal.rank)} von ${int(b.eternal.of)}` : 'noch nicht platziert'),
    kpi(`Jahr ${int(c.year.n)}`, `${int(c.year.pts)} <small>P.</small>`, `Saisons ${int(c.year.from)}–${int(c.year.to)}${b?.year ? ` · Platz ${int(b.year.rank)}` : ''}`),
    kpi('Ø-Perzentil', c.avgPct === null ? '–' : int(c.avgPct), 'letzte 4 gewerteten Saisons'),
    kpi('Beste Saison', `${int(c.best)} <small>P.</small>`, `${int(c.seasons)} ${plural(c.seasons, 'Saison', 'Saisons')} gespielt`),
  ];
  const pv = c.preview;
  const t = c.thesis;
  const next = t?.window?.open && !t.cur ? `<div class="td-next car-nx"><span class="td-next-k">${icon('bulb', { size: 14 })} Als Nächstes</span><span class="td-next-t"><b>Saisonthese abgeben</b><small class="muted">Noch ${int(t.window.left + 1)} ${plural(t.window.left + 1, 'Handelstag', 'Handelstage')} – danach bis zum Saisonende gesperrt.</small></span><button type="button" class="btn small" data-act="carThesis">Zur These</button></div>` : '';
  const sec = (ic, title, body, cls = '') => `<section class="car-sec${cls ? ` ${cls}` : ''}"><h3 class="h4">${icon(ic, { size: 16 })} ${title}</h3>${body}</section>`;
  const adj = c.adj?.length ? (() => { const { shown, btn } = capList('adj', c.adj, 3); return sec('wrench', 'Korrekturen der Spielleitung', `<ul class="car-adj">${shown.map((a) => `<li><b class="${a.delta >= 0 ? 'up' : 'down'}">${a.delta > 0 ? '+' : '−'}${int(Math.abs(a.delta))}</b> ${esc(a.why)} <small class="muted">${dateY(a.ts)} · Saison ${int(a.season)}</small></li>`).join('')}</ul>${btn}`); })() : '';
  return `<div class="car-pg">
    <div class="car-hero car-top">
      <div class="car-id">${avatar(me, { size: 56, cls: 'car-av' })}<div><small class="muted">Karriererang ${int(c.rank.i + 1)} von ${int(c.ranks.length)}</small><h3 class="car-title">${esc(c.title)}</h3>
        ${c.title !== c.rank.title ? `<small class="muted">Rang: ${esc(c.rank.title)}</small>` : ''}${c.yearWins.length ? ` <span class="chip car-chip">${icon('crown', { size: 14 })} Jahresmeister ${c.yearWins.map((y) => int(y)).join(', ')}</span>` : ''}</div></div>
      <div class="car-next">${nx ? `<small class="muted">noch <b>${int(nx.min - c.points)} Punkte</b> bis „${esc(nx.title)}“</small>${meter(c.rank.progress, { label: `Fortschritt bis ${nx.title}`, cls: 'car-meter big' })}` : `<small class="muted">Höchster Karriererang erreicht.</small>${meter(1, { label: 'Höchster Rang', cls: 'car-meter big' })}`}</div></div>
    <div class="car-k4">${kpis.join('')}</div>
    ${c.on === false ? '<p class="warn small">Die Spielleitung hat die Vergabe von Karrierepunkten zurzeit ausgeschaltet.</p>' : ''}
    ${next}
    <div class="car-cols">
      <div class="car-col">${sec('timer', `Laufende Saison ${pv ? int(pv.season) : ''} <small class="muted">Zwischenstand</small>`, pv ? `<p class="muted small car-lead">So viele Punkte gäbe es, wenn die Saison jetzt endete.</p>${partsHtml(pv.parts, { total: pv.pts, raw: pv.raw, cap: pv.cap, capped: pv.capped, live: true, foldZero: true })}` : '<p class="muted small car-none">Kein Zwischenstand verfügbar.</p>')}
        ${sec('archive', `Archiv deiner Saisons <small class="muted">${int(c.archive.length)}</small>`, archiveRowsHtml(c, { details: c.details, more: 'arch' }), 'car-arch-sec')}</div>
      <div class="car-col">${sec('star', 'Karriereleiter', `${ladderHtml(c)}<details class="tm-fold car-fold"><summary>Rang und Stufe – der Unterschied</summary><div class="tm-fold-b"><p class="muted small">Der Karriererang misst deine Leistung über Saisons. Die Stufe misst deine Erfahrung (Aufgaben, Erfolge) und schaltet Funktionen frei – zwei getrennte Leitern.</p></div></details>`)}
        ${thesisHtml(t)}
        ${sec('trophy', `Trophäenregal <small class="muted">${int(c.archive.filter((e) => e.trophy).length)}</small>`, shelfHtml(c.archive, 8, { more: 'shelf', line: true }))}
        ${adj}</div>
    </div>
    <div class="car-folds">${changeHtml(c)}
      <details class="tm-fold car-style-fold"><summary>Rahmen &amp; Titel <small class="muted">${esc(c.style?.frame ? (c.style.frames.find((f) => f.id === c.style.frame)?.label ?? '') : 'ohne Rahmen')} · ${esc(c.title)}</small></summary><div class="tm-fold-b">${styleHtml(c)}</div></details>
      <details class="tm-fold"><summary>So entstehen Karrierepunkte</summary><div class="tm-fold-b"><p class="muted small">Karrierepunkte gibt es am Saisonende für Platzierung, Liga, Rendite gegen den WIBO-10, Saisonziele, Battles und Turniere, deine Saisonthese sowie deine Firma – höchstens ${int(c.cap)} je Saison. Sie bringen nur Ansehen: kein Startgeld, keine Spielvorteile.</p></div></details></div>
  </div>`;
}

/** Ranglisten „Alle Saisons“ (Karrierepunkte gesamt) und „Jahr“ (vier Saisons) */
export function careerLbHtml(kind, podium, me) {
  const b = S.careerBoard;
  if (!b) return '<p class="muted">Lade …</p>';
  const year = kind === 'year';
  const list = year ? b.year.rows : b.eternal;
  const head = year
    ? `<p class="small">Jahreswertung ${int(b.year.year)}: Saisons ${int(b.year.from)} bis ${int(b.year.to)} · ${int(b.year.done)} von 4 gewertet${b.year.skipped?.length ? ` (Saison ${b.year.skipped.map((k) => int(k)).join(', ')} ohne Wertung beendet)` : ''}. Wer nach der vierten Saison vorn liegt, wird Jahresmeister und kommt in die Ruhmeshalle.</p>`
    : '<p class="small">Alle Saisons: alle Karrierepunkte seit dem ersten Tag. Daneben das Ø-Perzentil der letzten vier gewerteten Saisons – die faire Kennzahl für Spieler, die erst später eingestiegen sind.</p>';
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
    ${recent.length ? `<details class="car-prof-arch"><summary>Archiv: ${int(c.seasons)} ${plural(c.seasons, 'Saison', 'Saisons')}</summary>${archiveRowsHtml({ ...c, archive: recent }, { limit: 6 })}</details>` : '<p class="muted small">Noch keine abgeschlossene Saison.</p>'}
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
    const m = e.target.closest('[data-act="carMore"], [data-act="carThesis"]');
    if (m?.dataset.act === 'carMore') { const k = m.dataset.k; if (carOpen.has(k)) carOpen.delete(k); else carOpen.add(k); changed('carUi'); return; }
    if (m) { const f = $('#thesisForm'); f?.scrollIntoView({ behavior: 'smooth', block: 'center' }); f?.querySelector('input, select')?.focus({ preventScroll: true }); return; }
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
