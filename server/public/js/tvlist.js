// Handelsansicht „Liste“: alle handelbaren Werte als dichte, sortierbare Tabelle (Gruppen nach Branche oder
// Anlageklasse, Filter-Chips, Suche mit „/“, Spaltenwahl, Dichte). Rechts steht das echte Orderticket (trade.js),
// befüllt aus der gewählten Zeile. Live: Die Tabelle wird nur neu aufgebaut, wenn sich Filter, Sortierung, Spalten
// oder die Reihenfolge ändern (Reihenfolge höchstens alle 3 s); sonst ersetzt jeder Takt nur den Text der Zellen,
// deren Wert sich geändert hat, und lässt geänderte Kurse kurz aufleuchten (nicht bei „Bewegung reduzieren“).
// Am Handy: kompakte Zeilen (Kürzel, Name, Geld/Brief, Kurve, Kurs, Änderung) und unten „Kaufen“/„Verkaufen“.
// Hebel-Chip: die Basiswerte mit Hebelprodukten, darunter die Produkte des gewählten Werts (Reiter aus derivs.js).
import { S, activePortfolio } from './state.js';
import { esc, kurs, num, int, pct, eur, signAt } from './util.js';
import { watchSet, toggleWatchSym } from './trade.js';
import { filterTickers } from './marketfilter.js';
import { renderDerivTab } from './derivs.js';
import { LIST_COLS, CHIPS, GROUPS, chipFilter, chipCounts, sortRows, groupRows, colValue, spreadPct, turnoverOf, sparkD, livePts } from './tvcore.js';

const sectorName = (k) => S.info?.sectors?.[k]?.name ?? '';
const short = (x) => (!Number.isFinite(x) ? '–' : x >= 1e9 ? `${num(x / 1e9, 1)} Mrd` : x >= 1e6 ? `${num(x / 1e6, 1)} Mio` : x >= 1e3 ? `${int(x / 1e3)} T` : int(x));
const dir = (x, d = 2) => { const g = signAt(x, d); return g > 0 ? 'up' : g < 0 ? 'down' : 'flat'; };
// Werte mit Hebelprodukten (Optionsscheine/Turbos des Emittenten, derivs.js): Leitindex-Werte, Gold, Öl, Erdgas, WiboCoin
const LEV_OTHER = new Set(['GOLD', 'OIL', 'GAS', 'WIBC']);
const levSet = () => new Set(S.tickers.filter((t) => ((t.kind ?? 'stock') === 'stock' && (t.seg ?? 'large') === 'large') || LEV_OTHER.has(t.symbol)).map((t) => t.symbol));

/** Positionen im gewählten Depot: Stück und G/V seit Einstand */
function posMap() {
  const m = new Map();
  for (const x of activePortfolio()?.positions ?? []) if (x.qty) m.set(x.symbol, { qty: x.qty, pnl: x.pnl, short: !!x.short });
  return m;
}

/** Text und Klasse einer Zelle */
function cell(t, k, ctx) {
  switch (k) {
    case 'last': return { h: kurs(t.last) };
    case 'chg': { const c = t.change; return { h: `<span class="tvl-pill ${dir(c)}">${pct(c)}</span>` }; }
    case 'bid': return { h: t.bid ? kurs(t.bid) : '–' };
    case 'ask': return { h: t.ask ? kurs(t.ask) : '–' };
    case 'spread': { const s = spreadPct(t); return { h: s === null ? '–' : `${num(s, 2)}&nbsp;%` }; }
    case 'range': return { h: Number.isFinite(t.low) && Number.isFinite(t.high) && t.low > 0 ? `${kurs(t.low)} – ${kurs(t.high)}` : '–' };
    case 'turnover': return { h: short(turnoverOf(t)) };
    case 'pe': return { h: Number.isFinite(t.pe) && t.pe > 0 ? num(t.pe, 1) : '–' };
    case 'div': return { h: Number.isFinite(t.divYield) && t.divYield > 0 ? `${num(t.divYield * 100, 1)}&nbsp;%` : '–' };
    case 'rsi': { const r = colValue(t, 'rsi', ctx); return { h: r === null ? '–' : num(r, 0), c: r === null ? '' : r >= 70 ? 'rsi-hi' : r <= 30 ? 'rsi-lo' : '' }; }
    case 'pos': {
      const p = ctx.pos.get(t.symbol);
      return { h: p ? `<span class="tvl-q">${p.short ? 'Short ' : ''}${int(Math.abs(p.qty))}&nbsp;St.</span> <span class="${dir(p.pnl)}">${p.pnl > 0 ? '+' : ''}${num(p.pnl, 0)}&nbsp;€</span>` : '<span class="muted">–</span>' };
    }
    case 'name': return { h: `<span class="tvl-nm">${esc(t.name)}</span><small class="tvl-gb">G ${t.bid ? kurs(t.bid) : '–'} · B ${t.ask ? kurs(t.ask) : '–'}</small>` };
    default: return { h: '' };
  }
}

const LIVE = ['last', 'chg', 'bid', 'ask', 'spread', 'range', 'turnover', 'pe', 'div', 'rsi', 'pos', 'name'];

export function createListView(api) {
  const el = document.createElement('div');
  el.className = 'tvl';
  el.innerHTML = `<div class="tvl-top">
      <input type="search" class="tvl-q" id="tvlQ" placeholder="Suchen: Kürzel oder Name  ( / )" aria-label="Werte durchsuchen (Taste /)" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
      <div class="tvl-chips" role="group" aria-label="Filter"></div>
    </div>
    <div class="tvl-main">
      <div class="tvl-scroll" id="tvlScroll" tabindex="-1">
        <table class="tvl-t" aria-label="Alle handelbaren Werte" aria-describedby="tvlKeys"><thead></thead><tbody></tbody></table>
        <div class="tvl-empty muted" hidden></div>
        <div class="tvl-lev card" hidden><h2 class="card-h">Hebelprodukte <span class="muted small tvl-lev-u"></span></h2><div class="body tvl-lev-b"></div></div>
      </div>
      <aside class="tvl-side" aria-label="Gewählter Wert und Orderticket">
        <div class="tvl-sel card" aria-live="off"></div>
        <div class="tvl-ticket"></div>
        <p class="tvl-keys small muted" id="tvlKeys"><kbd>↑</kbd><kbd>↓</kbd> Zeile · <kbd>K</kbd> Kaufen · <kbd>V</kbd> Verkaufen · <kbd>/</kbd> Suche · <kbd>Enter</kbd> Details · <kbd>M</kbd> Merkliste</p>
      </aside>
    </div>
    <div class="tvl-sticky"><button type="button" class="btn buy" data-act="tvTrade" data-side="buy">Kaufen <small class="tvl-sb"></small></button><button type="button" class="btn sell" data-act="tvTrade" data-side="sell">Verkaufen <small class="tvl-ss"></small></button></div>`;
  const $q = (s) => el.querySelector(s);
  const thead = $q('thead'), tbody = $q('tbody'), scroll = $q('.tvl-scroll');
  let q = '';
  let sel = S.symbol;         // sofort markierte Zeile; Ticket folgt kurz danach (selTimer)
  let selTimer = 0;
  let order = '';             // Schlüssel der aktuellen Reihenfolge
  let orderAt = 0;
  let struct = '';            // Filter, Spalten, Gruppen …
  const rows = new Map();     // sym → {tr, cells: {k: td}, txt: {k: string}, t, sp}
  let groupsRec = [];         // [{th, avg, items}]
  let shownSyms = [];
  let sparkAt = 0;

  const P = () => api.prefs().list;
  const cols = () => LIST_COLS.filter((c) => P().cols.includes(c.k));
  const ctx = () => ({ pos: posMap(), stats: api.stats(), sectorName, watch: watchSet(), held: new Set([...(activePortfolio()?.positions ?? [])].filter((x) => x.qty).map((x) => x.symbol)), lev: levSet() });

  function visibleList(c) {
    let list = S.tickers;
    if (q.trim()) list = filterTickers(list, { q, seg: 'all', sector: '', sort: 'std' }, { sectorName });
    list = chipFilter(list, P().chip, c);
    const p = P();
    if (p.sort) list = sortRows(list, p.sort, p.dir, c);
    const grouping = p.chip === 'gain' || p.chip === 'loss' || p.sort ? 'none' : p.group;
    return groupRows(list, grouping, c);
  }

  // ---------------------------------------------------------------- Kopf, Chips
  function headHtml() {
    const p = P();
    return `<tr>${cols().map((c) => {
      const on = p.sort === c.k;
      const aria = on ? ` aria-sort="${p.dir > 0 ? 'ascending' : 'descending'}"` : '';
      const lbl = esc(c.l);
      const inner = c.sort ? `<button type="button" class="tvl-sort" data-sort="${c.k}" title="${esc(c.title ?? `Nach ${c.l} sortieren`)}">${lbl}${on ? `<span aria-hidden="true">${p.dir > 0 ? ' ↑' : ' ↓'}</span>` : ''}</button>` : `<span title="${esc(c.title ?? '')}">${c.k === 'act' ? '<span class="sr">Handeln</span>' : lbl}</span>`;
      return `<th scope="col" class="c-${c.k}${c.num ? ' num' : ''}"${aria}>${inner}</th>`;
    }).join('')}</tr>`;
  }
  function chipsHtml(c) {
    const n = chipCounts(S.tickers, c);
    const p = P();
    return CHIPS.map(([k, l]) => `<button type="button" class="chip tvl-chip" data-chip="${k}" aria-pressed="${p.chip === k}">${esc(l)}${k === 'all' || k === 'held' || k === 'watch' ? ` <span class="tvl-n">${int(n[k])}</span>` : ''}</button>`).join('');
  }

  function rowHtml(t, c) {
    const held = c.pos.get(t.symbol);
    const tds = cols().map((col) => {
      if (col.k === 'sym') return `<td class="c-sym"><button type="button" class="tvl-symb" data-act="sym" data-sym="${esc(t.symbol)}" tabindex="-1">${esc(t.symbol)}</button>${held ? `<span class="tvl-tag">${held.short ? 'Short' : 'Depot'}</span>` : ''}${c.watch.has(t.symbol) ? '<span class="tvl-star" title="auf der Merkliste" aria-label="auf der Merkliste">*</span>' : ''}</td>`;
      if (col.k === 'spark') return `<td class="c-spark" aria-hidden="true"><svg viewBox="0 0 100 24" preserveAspectRatio="none"><path/></svg></td>`;
      if (col.k === 'act') return `<td class="c-act"><button type="button" class="tvl-k" data-act="tvTrade" data-side="buy" data-sym="${esc(t.symbol)}" tabindex="-1" aria-label="${esc(t.symbol)} kaufen" title="Kaufen (K)">K</button><button type="button" class="tvl-v" data-act="tvTrade" data-side="sell" data-sym="${esc(t.symbol)}" tabindex="-1" aria-label="${esc(t.symbol)} verkaufen" title="Verkaufen (V)">V</button></td>`;
      const x = cell(t, col.k, c);
      return `<td class="c-${col.k}${col.num ? ' num' : ''}${x.c ? ` ${x.c}` : ''}" data-c="${col.k}">${x.h}</td>`;
    }).join('');
    const on = t.symbol === sel;
    return `<tr class="tvl-r${on ? ' sel' : ''}" data-sym="${esc(t.symbol)}" tabindex="${on ? 0 : -1}" aria-selected="${on}">${tds}</tr>`;
  }

  // ---------------------------------------------------------------- Aufbau und Live-Takt
  function build(groups, c) {
    const n = cols().length;
    let html = '';
    for (const g of groups) {
      if (g.label) html += `<tr class="tvl-g"><th colspan="${n}" scope="colgroup"><span class="tvl-gl">${esc(g.label)}</span> <span class="tvl-ga ${dir(g.avg)}">${pct(g.avg)}</span> <span class="tvl-gn">· ${int(g.items.length)} ${g.items.length === 1 ? 'Wert' : 'Werte'}</span></th></tr>`;
      for (const t of g.items) html += rowHtml(t, c);
    }
    const hadFocus = el.contains(document.activeElement) && document.activeElement.closest('tr.tvl-r');
    tbody.innerHTML = html;
    rows.clear();
    for (const tr of tbody.querySelectorAll('tr.tvl-r')) {
      const sym = tr.dataset.sym;
      const cells = {};
      for (const td of tr.querySelectorAll('td[data-c]')) cells[td.dataset.c] = td;
      const t = S.tickerMap.get(sym);
      const txt = {};
      for (const k in cells) txt[k] = cells[k].innerHTML;
      rows.set(sym, { tr, cells, txt, t, last: t?.last, path: tr.querySelector('.c-spark path'), sp: '' });
    }
    groupsRec = [...tbody.querySelectorAll('tr.tvl-g')].map((tr, i) => ({ avg: tr.querySelector('.tvl-ga'), items: groups.filter((g) => g.label)[i]?.items.map((t) => t.symbol) ?? [] }));
    shownSyms = groups.flatMap((g) => g.items.map((t) => t.symbol));
    paintSparks(true);
    if (hadFocus) rows.get(sel)?.tr.focus({ preventScroll: true });
    const empty = $q('.tvl-empty');
    empty.hidden = shownSyms.length > 0;
    if (!shownSyms.length) empty.innerHTML = P().chip === 'watch' ? 'Deine Merkliste ist leer – markiere Werte mit <kbd>M</kbd> oder dem Stern.' : P().chip === 'held' ? 'In diesem Depot liegen noch keine Wertpapiere.' : 'Keine Treffer.';
  }

  const flashOn = () => !api.reduce();
  let flip = false;
  function flash(td, up) {
    if (!flashOn()) return;
    flip = !flip;
    td.classList.remove('fu1', 'fu2', 'fd1', 'fd2');
    td.classList.add(`${up ? 'fu' : 'fd'}${flip ? 1 : 2}`);
  }

  function patchCells(c) {
    for (const sym of shownSyms) {
      const r = rows.get(sym);
      const t = S.tickerMap.get(sym);
      if (!r || !t) continue;
      const posChanged = c.posKey !== r.posKey;
      if (t === r.t && !posChanged && !c.statsNew) continue;
      r.posKey = c.posKey;
      const moved = r.last !== undefined && t.last !== r.last;
      const up = t.last > r.last;
      r.t = t; r.last = t.last;
      for (const k of LIVE) {
        const td = r.cells[k];
        if (!td) continue;
        const x = cell(t, k, c);
        if (x.h !== r.txt[k]) { td.innerHTML = x.h; r.txt[k] = x.h; }
        if (k === 'rsi') td.className = `c-rsi num${x.c ? ` ${x.c}` : ''}`;
      }
      if (moved && r.cells.last) flash(r.cells.last, up);
    }
    for (const g of groupsRec) {
      const list = g.items.map((s) => S.tickerMap.get(s)).filter(Boolean);
      let a = 0, w = 0, s = 0, n = 0;
      for (const t of list) { if (!Number.isFinite(t.change)) continue; s += t.change; n++; if (t.mcap > 0) { a += t.change * t.mcap; w += t.mcap; } }
      const avg = w ? a / w : n ? s / n : 0;
      const txt = pct(avg);
      if (g.avg.textContent !== txt) { g.avg.textContent = txt; g.avg.className = `tvl-ga ${dir(avg)}`; }
    }
  }

  function paintSparks(force = false) {
    if (!P().cols.includes('spark')) return;
    const now = Date.now();
    if (!force && now - sparkAt < 3000) return;
    sparkAt = now;
    const st = api.stats();
    for (const sym of shownSyms) {
      const r = rows.get(sym);
      const t = S.tickerMap.get(sym);
      if (!r?.path || !t) continue;
      const pts = livePts(t, st);
      const d = sparkD(pts, 100, 24, 2);
      if (d !== r.sp) { r.path.setAttribute('d', d); r.sp = d; r.path.setAttribute('class', (pts.at(-1) ?? 0) >= 0 ? 'up' : 'down'); }
    }
  }

  function render({ force = false } = {}) {
    if (el.hidden) return;
    const c = ctx();
    c.posKey = [...c.pos].map(([k, v]) => `${k}:${v.qty}:${Math.round(v.pnl ?? 0)}`).join(',');
    const p = P();
    const sKey = JSON.stringify([q, p.chip, p.group, p.sort, p.dir, p.cols, p.dense, [...c.watch].sort(), [...c.pos.keys()].sort(), S.tickers.length]);
    const groups = visibleList(c);
    const oKey = groups.map((g) => `${g.label}:${g.items.map((t) => t.symbol).join(',')}`).join('|');
    const structural = force || sKey !== struct;
    const chipsEl = $q('.tvl-chips');
    if (structural) {
      struct = sKey;
      thead.innerHTML = headHtml();
      chipsEl.innerHTML = chipsHtml(c);
      el.classList.toggle('dense', p.dense);
    }
    if (structural || (oKey !== order && Date.now() - orderAt > 3000)) {
      order = oKey; orderAt = Date.now();
      build(groups, c);
    } else patchCells(c);
    paintSparks();
    renderSel();
    renderLev(c);
  }

  // ---------------------------------------------------------------- gewählter Wert (rechts) und Hebel
  function renderSel() {
    const t = S.tickerMap.get(S.symbol);
    const box = $q('.tvl-sel');
    if (!t) { box.innerHTML = ''; return; }
    const head = `<small class="muted">Ausgewählt</small><div class="tvl-sel-h"><b>${esc(t.symbol)}</b> <span class="muted">${esc(t.name)}</span></div>`;
    const px = `<div class="tvl-sel-p"><b class="num">${kurs(t.last)}&nbsp;€</b> <span class="${dir(t.change)} num">${pct(t.change)}</span></div>`;
    const d = sparkD(livePts(t, api.stats()), 300, 64, 4);
    const html = `${head}${px}<svg class="tvl-sel-sp ${t.change >= 0 ? 'up' : 'down'}" viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
    if (box._h !== html) { box.innerHTML = html; box._h = html; }
    const sb = el.querySelector('.tvl-sb'), ss = el.querySelector('.tvl-ss');
    const ev = t.eve && S.market?.phase === 'closed' ? t.eve : null;
    sb.textContent = `${t.symbol} ${kurs(ev?.ask ?? t.ask ?? t.last)}`;
    ss.textContent = kurs(ev?.bid ?? t.bid ?? t.last);
  }
  let levSym = '';
  function renderLev(c) {
    const box = $q('.tvl-lev');
    const on = P().chip === 'lev';
    box.hidden = !on;
    if (!on) { levSym = ''; return; }
    const sym = c.lev.has(S.symbol) ? S.symbol : null;
    $q('.tvl-lev-u').textContent = sym ? `auf ${sym}` : '';
    if (!sym) { if (levSym !== '-') { $q('.tvl-lev-b').innerHTML = '<p class="muted small">Wähle oben einen Basiswert – darunter erscheinen seine Optionsscheine und Turbos. Gekauft wird über das Ticket des Emittenten.</p>'; levSym = '-'; } return; }
    if (levSym !== sym) { levSym = sym; renderDerivTab($q('.tvl-lev-b')); }
  }

  // ---------------------------------------------------------------- Auswahl
  function mark(sym, { focus = false, scrollTo = true } = {}) {
    if (!sym) return;
    const old = rows.get(sel);
    if (old) { old.tr.classList.remove('sel'); old.tr.tabIndex = -1; old.tr.setAttribute('aria-selected', 'false'); }
    sel = sym;
    const r = rows.get(sym);
    if (!r) return;
    r.tr.classList.add('sel'); r.tr.tabIndex = 0; r.tr.setAttribute('aria-selected', 'true');
    if (focus) r.tr.focus({ preventScroll: true });
    if (scrollTo) r.tr.scrollIntoView({ block: 'nearest' });
  }
  function choose(sym, { now = false } = {}) {
    mark(sym, { focus: true });
    clearTimeout(selTimer);
    // Pfeiltasten: Ticket erst nach einer kurzen Pause umstellen (kein Datenabruf je Zeile)
    if (now) api.select(sym); else selTimer = setTimeout(() => api.select(sym), 160);
  }
  function step(d) {
    if (!shownSyms.length) return;
    const i = shownSyms.indexOf(sel);
    const j = i < 0 ? 0 : Math.max(0, Math.min(shownSyms.length - 1, i + d));
    choose(shownSyms[j]);
  }

  async function watch(sym) {
    await toggleWatchSym(sym);
    render({ force: true });
  }

  // ---------------------------------------------------------------- Bedienung
  el.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-chip]');
    if (chip) { api.save({ list: { ...P(), chip: chip.dataset.chip } }); render({ force: true }); scroll.scrollTop = 0; return; }
    const so = e.target.closest('[data-sort]');
    if (so) {
      const p = P(), k = so.dataset.sort;
      // erster Klick: Text aufsteigend, Zahlen absteigend; zweiter: umgekehrt; dritter: aus
      const first = k === 'sym' || k === 'name' ? 1 : -1;
      const next = p.sort !== k ? { sort: k, dir: first } : p.dir === first ? { sort: k, dir: -first } : { sort: null, dir: 1 };
      api.save({ list: { ...p, ...next } });
      render({ force: true });
      return;
    }
    if (e.target.closest('[data-act="tvTrade"], [data-act="sym"], .tvl-lev')) {
      const tr = e.target.closest('tr.tvl-r');
      if (tr && e.target.closest('[data-act="sym"]')) { e.preventDefault(); e.stopPropagation(); choose(tr.dataset.sym, { now: true }); }
      return;
    }
    const tr = e.target.closest('tr.tvl-r');
    if (tr) {
      const sym = tr.dataset.sym;
      // Handy: zweites Antippen der gewählten Zeile öffnet die Details
      if (api.phone() && sym === S.symbol) { api.details(sym); return; }
      choose(sym, { now: true });
    }
  }, true);
  el.addEventListener('dblclick', (e) => { const tr = e.target.closest('tr.tvl-r'); if (tr && !e.target.closest('button')) api.details(tr.dataset.sym); });
  let qt = 0;
  $q('.tvl-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { q = e.target.value; render(); scroll.scrollTop = 0; }, 100); });
  $q('.tvl-q').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; q = ''; render(); e.target.blur(); }
    if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); e.target.blur(); if (shownSyms.length) choose(shownSyms.includes(sel) ? sel : shownSyms[0], { now: true }); }
  });

  function onKey(e) {
    const k = e.key;
    if (k === '/') { e.preventDefault(); $q('.tvl-q').focus(); $q('.tvl-q').select(); return; }
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); step(k === 'ArrowDown' ? 1 : -1); return; }
    if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); step(k === 'PageDown' ? 12 : -12); return; }
    const sym = sel && S.tickerMap.has(sel) ? sel : S.symbol;
    if (k === 'k' || k === 'K') { e.preventDefault(); clearTimeout(selTimer); api.openTicket('buy', sym); }
    else if (k === 'v' || k === 'V') { e.preventDefault(); clearTimeout(selTimer); api.openTicket('sell', sym); }
    else if (k === 'Enter' && e.target.closest?.('tr.tvl-r, body, #tvlScroll')) { e.preventDefault(); api.details(sym); }
    else if (k === 'm' || k === 'M') { e.preventDefault(); watch(sym); }
  }

  // Werkzeuge im Umschalter: Gruppieren, Spalten, Dichte
  function toolsHtml() {
    const p = P();
    const g = GROUPS.map(([k, l]) => `<button type="button" data-tvgroup="${k}" aria-pressed="${p.group === k}">${esc(l)}</button>`).join('');
    const cl = LIST_COLS.filter((c) => !c.fixed).map((c) => `<label class="tvl-colopt"><input type="checkbox" data-tvcol="${c.k}" ${p.cols.includes(c.k) ? 'checked' : ''}> ${esc(c.l)}</label>`).join('');
    return `<span class="tv-tl">Gruppieren:</span><div class="seg mini tv-grp" role="group" aria-label="Gruppieren">${g}</div>
      <details class="tvl-cols"><summary class="btn ghost small">Spalten anpassen</summary><div class="tvl-colpop" role="group" aria-label="Sichtbare Spalten">${cl}</div></details>
      <button type="button" class="btn ghost small" data-tvdense aria-pressed="${p.dense}">Dichte: <b>${p.dense ? 'kompakt' : 'normal'}</b></button>`;
  }
  function onTool(e) {
    const p = P();
    const g = e.target.closest('[data-tvgroup]');
    if (g && e.type === 'click') { api.save({ list: { ...p, group: g.dataset.tvgroup, sort: null } }); refreshTools(); render({ force: true }); return; }
    const c = e.target.closest('[data-tvcol]');
    if (c && e.type === 'change') {
      const set = new Set(p.cols);
      if (c.checked) set.add(c.dataset.tvcol); else set.delete(c.dataset.tvcol);
      api.save({ list: { ...p, cols: [...set] } });
      render({ force: true });
      return;
    }
    if (e.target.closest('[data-tvdense]') && e.type === 'click') { api.save({ list: { ...p, dense: !p.dense } }); refreshTools(); render({ force: true }); }
  }
  function refreshTools() {
    const tools = document.getElementById('tvTools');
    if (!tools) return;
    const open = tools.querySelector('.tvl-cols')?.open;
    tools.innerHTML = toolsHtml(); tools._h = tools.innerHTML;
    if (open) tools.querySelector('.tvl-cols').open = true;
  }

  return {
    el,
    get ticketSlot() { return $q('.tvl-ticket'); },
    toolsHtml,
    onTool,
    onKey,
    onShow() { sel = S.symbol; render({ force: true }); requestAnimationFrame(() => rows.get(sel)?.tr.scrollIntoView({ block: 'center' })); },
    onHide() { clearTimeout(selTimer); },
    onMarket() { render(); },
    onPortfolio() { render(); },
    onStats() { render({ force: false }); paintSparks(true); patchCells({ ...ctx(), posKey: '', statsNew: true }); },
    onSymbol() { if (S.symbol !== sel) mark(S.symbol); renderSel(); renderLev(ctx()); },
  };
}
