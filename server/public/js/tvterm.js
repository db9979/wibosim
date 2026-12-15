// Handelsansicht „Terminal“ (Desktop und Tablet): Felder Merkliste, Chart, Orderbuch, Depot, Offene Orders ·
// Ausführungen und Nachrichten in drei Spalten. Ein Klick auf ein Kürzel – egal in welchem Feld – wählt den Wert
// überall (S.symbol, selectSymbol in trade.js). Chart (Zeitraumleiste und Leinwand) und Orderbuch sind die echten
// Bausteine der klassischen Seite, nur umgehängt (tradeviews.js). Spaltenbreiten und Feldhöhen lassen sich ziehen
// (oder mit den Pfeiltasten auf dem Trenner ändern), Felder verschieben und ausblenden; das Layout gilt je Spieler.
import { S, loggedIn, activePortfolio } from './state.js';
import { request, on } from './net.js';
import { esc, kurs, num, int, pct, eur, signAt, time } from './util.js';
import { watchSet } from './trade.js';
import { PANELS, PANEL_IDS, DEFAULT_LAYOUT, cleanLayout, movePanel, togglePanel, resizeCols, resizeRows, sparkD, livePts } from './tvcore.js';

const dir = (x, d = 2) => { const g = signAt(x, d); return g > 0 ? 'up' : g < 0 ? 'down' : 'flat'; };
const TYP = { limit: 'Limit', market: 'Market', stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };
const ST = { open: 'offen', partial: 'teilausgeführt', queued: 'gesammelt', conditional: 'überwacht', pending: 'wartet', active: 'aktiv' };

export function createTermView(api) {
  const el = document.createElement('div');
  el.className = 'tvt';
  const panels = new Map();
  for (const id of PANEL_IDS) {
    const p = document.createElement('section');
    p.className = `card tvt-p tvt-${id}`;
    p.dataset.p = id;
    p.setAttribute('aria-label', PANELS[id]);
    p.innerHTML = `<h2 class="card-h tvt-h"><span class="tvt-t">${esc(PANELS[id])}</span><span class="tvt-x"></span>
      <span class="tvt-mv" role="group" aria-label="Feld ${esc(PANELS[id])} anordnen">
        <button type="button" data-mv="left" aria-label="${esc(PANELS[id])} nach links" title="nach links">←</button><button type="button" data-mv="up" aria-label="${esc(PANELS[id])} nach oben" title="nach oben">↑</button><button type="button" data-mv="down" aria-label="${esc(PANELS[id])} nach unten" title="nach unten">↓</button><button type="button" data-mv="right" aria-label="${esc(PANELS[id])} nach rechts" title="nach rechts">→</button><button type="button" data-mv="hide" aria-label="${esc(PANELS[id])} ausblenden" title="ausblenden">&times;</button>
      </span></h2><div class="tvt-b"></div>`;
    panels.set(id, p);
  }
  const body = (id) => panels.get(id).querySelector('.tvt-b');
  const extra = (id) => panels.get(id).querySelector('.tvt-x');
  // feste Plätze für die umgehängten Bausteine
  const chartSlot = body('chart');
  chartSlot.classList.add('tvt-chart');
  const bookSlot = document.createElement('div');
  bookSlot.className = 'tvt-book';
  body('book').append(bookSlot);
  body('book').insertAdjacentHTML('beforeend', '<div class="tvt-bs"><button type="button" class="btn buy" data-act="tvTrade" data-side="buy">Kaufen <b class="num tvt-ask"></b></button><button type="button" class="btn sell" data-act="tvTrade" data-side="sell">Verkaufen <b class="num tvt-bid"></b></button></div>');
  body('news').innerHTML = '<div class="tvt-nf"><label class="small"><input type="checkbox" class="tvt-nonly"> nur gewählter Wert</label></div><ul class="tvt-news"></ul>';

  let L = () => api.prefs().term;
  let newsOnly = false;
  let journal = null, jBusy = false, jTimer = 0;

  // ---------------------------------------------------------------- Layout
  function applyLayout() {
    const lay = L();
    const vis = (id) => !lay.hidden.includes(id);
    const cols = lay.cols.map((c) => c.filter(vis));
    // leere Spalten verschwinden, ihre Breite geht an die Nachbarn
    const live = cols.map((c, i) => ({ c, i, w: lay.w[i] })).filter((x) => x.c.length);
    el.replaceChildren();
    const tpl = [];
    live.forEach((x, k) => {
      const col = document.createElement('div');
      col.className = 'tvt-col';
      col.dataset.col = String(x.i);
      x.c.forEach((id, j) => {
        const p = panels.get(id);
        p.style.flexGrow = String(lay.h[id] ?? 1);
        p.querySelector('[data-mv="left"]').disabled = x.i === 0;
        p.querySelector('[data-mv="right"]').disabled = x.i === 2;
        p.querySelector('[data-mv="up"]').disabled = j === 0;
        p.querySelector('[data-mv="down"]').disabled = j === x.c.length - 1;
        col.append(p);
        if (j < x.c.length - 1) col.insertAdjacentHTML('beforeend', `<div class="tvt-hs" role="separator" aria-orientation="horizontal" tabindex="0" data-a="${id}" data-b="${x.c[j + 1]}" aria-label="Höhe von ${esc(PANELS[id])} und ${esc(PANELS[x.c[j + 1]])} ändern"></div>`);
      });
      el.append(col);
      tpl.push(`${x.w}fr`);
      if (k < live.length - 1) {
        el.insertAdjacentHTML('beforeend', `<div class="tvt-vs" role="separator" aria-orientation="vertical" tabindex="0" data-i="${x.i}" data-j="${live[k + 1].i}" aria-label="Spaltenbreite ändern"></div>`);
        tpl.push('8px');
      }
    });
    el.style.gridTemplateColumns = tpl.join(' ');
    for (const id of PANEL_IDS) if (!vis(id)) panels.get(id).remove();
  }
  const saveLayout = (lay) => { api.save({ term: cleanLayout(lay) }); applyLayout(); refreshTools(); };

  // Ziehen der Trenner (Maus, Stift, Finger); Pfeiltasten auf dem fokussierten Trenner
  el.addEventListener('pointerdown', (e) => {
    const vs = e.target.closest('.tvt-vs'), hs = e.target.closest('.tvt-hs');
    if (!vs && !hs) return;
    e.preventDefault();
    const sep = vs ?? hs;
    sep.setPointerCapture(e.pointerId);
    sep.classList.add('drag');
    const start = L();
    const W = el.getBoundingClientRect().width;
    const x0 = e.clientX;
    let next = start;
    const move = (ev) => {
      if (vs) {
        const i = Number(vs.dataset.i), j = Number(vs.dataset.j);
        const dx = ((ev.clientX - x0) / W) * start.w.reduce((a, b) => a + b, 0);
        next = j === i + 1 ? resizeCols(start, i, dx) : resizeCols(resizeCols(start, i, dx / 2), i + 1, dx / 2);
        el.style.gridTemplateColumns = el.style.gridTemplateColumns.split(' ').map((t, k) => (t.endsWith('fr') ? `${next.w[Number(el.children[k].dataset.col)]}fr` : t)).join(' ');
      } else {
        const a = panels.get(hs.dataset.a), b = panels.get(hs.dataset.b);
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const f = (ev.clientY - ra.top) / (rb.bottom - ra.top);
        next = resizeRows(start, hs.dataset.a, hs.dataset.b, f);
        a.style.flexGrow = String(next.h[hs.dataset.a]); b.style.flexGrow = String(next.h[hs.dataset.b]);
      }
    };
    const up = () => { sep.removeEventListener('pointermove', move); sep.classList.remove('drag'); api.save({ term: cleanLayout(next) }); };
    sep.addEventListener('pointermove', move);
    sep.addEventListener('pointerup', up, { once: true });
    sep.addEventListener('pointercancel', up, { once: true });
  });
  el.addEventListener('keydown', (e) => {
    const vs = e.target.closest?.('.tvt-vs'), hs = e.target.closest?.('.tvt-hs');
    if (vs && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault(); e.stopPropagation();
      saveLayout(resizeCols(L(), Number(vs.dataset.i), e.key === 'ArrowLeft' ? -2 : 2));
      el.querySelector(`.tvt-vs[data-i="${vs.dataset.i}"]`)?.focus();
    } else if (hs && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); e.stopPropagation();
      const lay = L(), a = hs.dataset.a, b = hs.dataset.b;
      const f = (lay.h[a] ?? 1) / ((lay.h[a] ?? 1) + (lay.h[b] ?? 1)) + (e.key === 'ArrowUp' ? -0.05 : 0.05);
      saveLayout(resizeRows(lay, a, b, f));
      el.querySelector(`.tvt-hs[data-a="${a}"]`)?.focus();
    }
  });
  el.addEventListener('click', (e) => {
    const mv = e.target.closest('[data-mv]');
    if (mv) {
      const id = mv.closest('.tvt-p').dataset.p;
      saveLayout(mv.dataset.mv === 'hide' ? togglePanel(L(), id) : movePanel(L(), id, mv.dataset.mv));
      const again = panels.get(id).querySelector(`[data-mv="${mv.dataset.mv}"]`);
      if (again?.isConnected && !again.disabled) again.focus(); else panels.get(id).querySelector('[data-mv]:not(:disabled)')?.focus();
      return;
    }
    const row = e.target.closest('[data-tvsym]');
    if (row && !e.target.closest('button:not([data-tvsym])')) { api.select(row.dataset.tvsym); return; }
    if (e.target.closest('.tvt-nonly')) { newsOnly = e.target.closest('.tvt-nonly').checked; renderNews(); }
  });

  // ---------------------------------------------------------------- Felder
  function watchSyms() {
    const w = [...watchSet()].filter((s) => S.tickerMap.has(s));
    if (w.length) return { list: w, fallback: false };
    // leere Merkliste: die Werte des Leitindex als Vorschlag
    return { list: S.tickers.filter((t) => (t.kind ?? 'stock') === 'stock' && (t.seg ?? 'large') === 'large').map((t) => t.symbol), fallback: true };
  }
  let watchKey = '';
  const wrows = new Map();
  function renderWatch() {
    const { list, fallback } = watchSyms();
    const key = `${list.join(',')}|${fallback}`;
    const b = body('watch');
    if (key !== watchKey) {
      watchKey = key;
      b.innerHTML = `${fallback ? '<p class="muted small tvt-note">Merkliste leer – hier die Werte des WIBO-10. Merken: Stern in der Liste oder Taste <kbd>M</kbd> in der Ansicht „Liste“.</p>' : ''}<table class="tvt-wl" aria-label="Merkliste"><tbody>${list.map((s) => `<tr data-tvsym="${esc(s)}" tabindex="0"><th scope="row"><button type="button" class="linkish tvt-sym" data-tvsym="${esc(s)}">${esc(s)}</button></th><td class="num tvt-l"></td><td class="num tvt-c"></td><td class="tvt-sp" aria-hidden="true"><svg viewBox="0 0 100 22" preserveAspectRatio="none"><path/></svg></td></tr>`).join('')}</tbody></table>`;
      wrows.clear();
      for (const tr of b.querySelectorAll('tr[data-tvsym]')) wrows.set(tr.dataset.tvsym, { tr, l: tr.querySelector('.tvt-l'), c: tr.querySelector('.tvt-c'), p: tr.querySelector('path'), t: null, d: '' });
      extra('watch').textContent = fallback ? '' : int(list.length);
    }
    const st = api.stats();
    for (const [s, r] of wrows) {
      const t = S.tickerMap.get(s);
      r.tr.classList.toggle('sel', s === S.symbol);
      if (!t || t === r.t) continue;
      const up = r.t && t.last !== r.t.last ? t.last > r.t.last : null;
      r.t = t;
      const lt = kurs(t.last);
      if (r.l.textContent !== lt) { r.l.textContent = lt; if (up !== null && !api.reduce()) { r.l.classList.remove('fu1', 'fd1', 'fu2', 'fd2'); r.l.classList.add(up ? (r.f ? 'fu1' : 'fu2') : (r.f ? 'fd1' : 'fd2')); r.f = !r.f; } }
      const ct = pct(t.change);
      if (r.c.textContent !== ct) { r.c.textContent = ct; r.c.className = `num tvt-c ${dir(t.change)}`; }
      const pts = livePts(t, st);
      const d = sparkD(pts, 100, 22, 2);
      if (d !== r.d) { r.d = d; r.p.setAttribute('d', d); r.p.setAttribute('class', (pts.at(-1) ?? 0) >= 0 ? 'up' : 'down'); }
    }
  }

  function renderChartHead() {
    const t = S.tickerMap.get(S.symbol);
    const h = panels.get('chart').querySelector('.tvt-t');
    const txt = t ? `${t.symbol} · ${t.name}` : 'Chart';
    if (h.textContent !== txt) h.textContent = txt;
    const x = extra('chart');
    const html = t ? `<b class="num">${kurs(t.last)}&nbsp;€</b> <span class="num ${dir(t.change)}">${pct(t.change)}</span>` : '';
    if (x._h !== html) { x.innerHTML = html; x._h = html; }
  }

  function renderBookHead() {
    const t = S.tickerMap.get(S.symbol);
    if (!t) return;
    const ev = t.eve && S.market?.phase === 'closed' && !t.allDay ? t.eve : null;
    const a = ev?.ask ?? t.ask ?? t.last, b = ev?.bid ?? t.bid ?? t.last;
    const ae = body('book').querySelector('.tvt-ask'), be = body('book').querySelector('.tvt-bid');
    const at = kurs(a), bt = kurs(b);
    if (ae.textContent !== at) ae.textContent = at;
    if (be.textContent !== bt) be.textContent = bt;
    const x = extra('book');
    const s = t.bid && t.ask ? `Spread ${num(((t.ask - t.bid) / ((t.ask + t.bid) / 2)) * 100, 2)}&nbsp;%` : esc(t.symbol);
    if (x._h !== s) { x.innerHTML = s; x._h = s; }
  }

  function renderDepot() {
    const p = activePortfolio();
    const b = body('depot');
    if (!loggedIn() || !p) { patchHtml(b, '<p class="muted small tvt-note">Anmelden, um Depot und Orders zu sehen.</p>'); patchHtml(extra('depot'), ''); return; }
    const pos = (p.positions ?? []).filter((x) => x.qty);
    let dayTot = 0;
    const rows = pos.map((x) => {
      const t = S.tickerMap.get(x.symbol);
      const day = t && Number.isFinite(t.prevClose) ? x.qty * (t.last - t.prevClose) : 0;
      dayTot += day;
      return `<tr data-tvsym="${esc(x.symbol)}" class="${x.symbol === S.symbol ? 'sel' : ''}"><th scope="row"><button type="button" class="linkish tvt-sym" data-tvsym="${esc(x.symbol)}">${esc(x.symbol)}</button></th><td class="num">${int(x.qty)}</td><td class="num">${eur(x.value, 0)}</td><td class="num ${dir(day, 0)}">${day > 0.5 ? '+' : ''}${eur(day, 0)}</td></tr>`;
    }).join('');
    patchHtml(b, pos.length ? `<table class="tvt-dp" aria-label="Positionen"><thead><tr><th scope="col">Kürzel</th><th scope="col" class="num">Stück</th><th scope="col" class="num">Wert</th><th scope="col" class="num">G/V heute</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted small tvt-note">Noch keine Positionen. Bargeld ${eur(p.cash ?? 0, 0)}.</p>`);
    patchHtml(extra('depot'), pos.length ? `<span class="num ${dir(dayTot, 0)}">${dayTot > 0.5 ? '+' : ''}${eur(dayTot, 0)} heute</span>` : '');
  }

  function renderOrders() {
    const p = activePortfolio();
    const b = body('orders');
    if (!loggedIn() || !p) { patchHtml(b, '<p class="muted small tvt-note">Anmelden, um Orders zu sehen.</p>'); return; }
    const open = (p.orders ?? []).map((o) => ({ ts: o.ts ?? o.createdAt ?? 0, sym: o.symbol, side: o.side, typ: TYP[o.type] ?? o.type, qty: o.qty, px: o.price ? kurs(o.price) : 'Markt', st: ST[o.status] ?? o.status, id: o.id, what: 'Order' }));
    const cond = (p.cond ?? []).map((c) => ({ ts: c.ts ?? c.createdAt ?? 0, sym: c.symbol, side: c.side, typ: c.label ?? TYP[c.type] ?? c.type, qty: c.qty, px: kurs(c.trigger), st: ST[c.status] ?? 'überwacht', id: c.id, what: 'Bedingte Order' }));
    const fills = (journal?.rows ?? []).filter((r) => r.kind === 'trade' || r.kind === 'evening' || !r.kind).slice(0, 8).map((r) => ({ ts: r.ts, sym: r.symbol, side: r.side, typ: 'Ausführung', qty: r.qty, px: kurs(r.price), st: 'ausgeführt' }));
    const tr = (x) => `<tr data-tvsym="${esc(x.sym)}"><td class="muted num">${x.ts ? esc(time(x.ts)) : '–'}</td><th scope="row"><button type="button" class="linkish tvt-sym" data-tvsym="${esc(x.sym)}">${esc(x.sym)}</button></th><td><span class="${x.side === 'buy' ? 'up' : 'down'}">${x.side === 'buy' ? 'Kauf' : 'Verkauf'}</span> ${esc(x.typ)}</td><td class="num">${int(x.qty)}</td><td class="num">${x.px}</td><td class="tvt-st">${esc(x.st)}</td><td>${x.id !== undefined ? `<button type="button" class="btn ghost small" data-act="cancel" data-id="${esc(x.id)}" data-k="tvcx-${esc(x.id)}" aria-label="${esc(x.what)} ${esc(x.sym)} stornieren">Stornieren</button>` : ''}</td></tr>`;
    const rows = [...open, ...cond].map(tr).join('') + (fills.length ? `<tr class="tvt-sub"><th colspan="7" scope="colgroup">Ausführungen</th></tr>${fills.map(tr).join('')}` : '');
    patchHtml(b, rows ? `<table class="tvt-or" aria-label="Offene Orders und Ausführungen"><thead><tr><th scope="col">Zeit</th><th scope="col">Wert</th><th scope="col">Art</th><th scope="col" class="num">Stück</th><th scope="col" class="num">Limit</th><th scope="col">Status</th><th scope="col"><span class="sr">Aktion</span></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted small tvt-note">Keine offenen Orders. Ausführungen dieser Saison erscheinen hier.</p>');
  }
  async function loadJournal() {
    if (jBusy || !loggedIn()) return;
    jBusy = true;
    try { journal = (await request('journal', {}, { feedback: false })).journal; } catch { /* egal */ } finally { jBusy = false; }
    if (!el.hidden) renderOrders();
  }

  function renderNews() {
    const ul = body('news').querySelector('.tvt-news');
    const sym = S.symbol;
    const list = (S.news ?? []).filter((n) => n?.title && (!n.real || n.wibo)).filter((n) => !newsOnly || n.symbol === sym || n.affected?.includes(sym)).slice(0, 30);
    patchHtml(ul, list.length ? list.map((n) => `<li><span class="muted num">${esc(time(n.ts))}</span> <button type="button" class="linkish tvt-nt" data-act="newsRead" data-id="${esc(n.id ?? '')}">${esc(n.title)}</button>${n.symbol && S.tickerMap.has(n.symbol) ? ` <button type="button" class="tvt-ns ${dir(S.tickerMap.get(n.symbol).change)}" data-tvsym="${esc(n.symbol)}">${esc(n.symbol)}</button>` : ''}</li>`).join('') : `<li class="muted small">${newsOnly ? `Keine Meldungen zu ${esc(sym)}.` : 'Noch keine Meldungen.'}</li>`);
  }

  function patchHtml(node, html) { if (node._h !== html) { node.innerHTML = html; node._h = html; } }

  // Orderbuch: die Mitte (Spread) im Blick halten, solange man nicht selbst darin blättert
  let bookUser = 0;
  bookSlot.addEventListener('wheel', () => { bookUser = Date.now(); }, { passive: true });
  bookSlot.addEventListener('touchmove', () => { bookUser = Date.now(); }, { passive: true });
  function centerBook() {
    if (Date.now() - bookUser < 8000) return;
    const mid = bookSlot.querySelector('table.book:not(.mm-book) tr.mid');
    if (!mid) return;
    const want = Math.max(0, mid.offsetTop - (bookSlot.clientHeight - mid.offsetHeight) / 2);
    if (Math.abs(bookSlot.scrollTop - want) > 2) bookSlot.scrollTop = want;
  }
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!el.hidden) centerBook(); }).observe(bookSlot, { childList: true, subtree: true });

  function renderAll() {
    if (el.hidden) return;
    renderWatch(); renderChartHead(); renderBookHead(); renderDepot(); renderOrders(); renderNews();
  }

  // Werkzeuge im Umschalter: Felder ein/aus, Layout zurücksetzen
  function toolsHtml() {
    const lay = L();
    return `<span class="tv-tl">Felder:</span><div class="tvt-tog" role="group" aria-label="Felder ein- und ausblenden">${PANEL_IDS.map((id) => `<button type="button" class="chip" data-tvpanel="${id}" aria-pressed="${!lay.hidden.includes(id)}">${esc(id === 'orders' ? 'Orders' : id === 'news' ? 'Nachrichten' : PANELS[id])}</button>`).join('')}</div>
      <button type="button" class="btn ghost small" data-tvreset>Layout zurücksetzen</button>`;
  }
  function refreshTools() { const t = document.getElementById('tvTools'); if (t) { t.innerHTML = toolsHtml(); t._h = t.innerHTML; } }
  function onTool(e) {
    if (e.type !== 'click') return;
    const pb = e.target.closest('[data-tvpanel]');
    if (pb) { saveLayout(togglePanel(L(), pb.dataset.tvpanel)); document.querySelector(`[data-tvpanel="${pb.dataset.tvpanel}"]`)?.focus(); renderAll(); return; }
    if (e.target.closest('[data-tvreset]')) { saveLayout(cleanLayout(DEFAULT_LAYOUT)); renderAll(); document.querySelector('[data-tvreset]')?.focus(); }
  }

  on('fill', () => { if (el.hidden) return; clearTimeout(jTimer); jTimer = setTimeout(loadJournal, 1200); });

  function onKey(e) {
    const tr = e.target.closest?.('tr[data-tvsym]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); api.select(tr.dataset.tvsym); return; }
    if (tr && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const sib = e.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling;
      if (sib?.matches('tr[data-tvsym]')) { sib.focus(); api.select(sib.dataset.tvsym); }
      return;
    }
    if (e.key === 'k' || e.key === 'K') { e.preventDefault(); api.openTicket('buy'); }
    else if (e.key === 'v' || e.key === 'V') { e.preventDefault(); api.openTicket('sell'); }
  }

  return {
    el,
    chartSlot,
    bookSlot,
    toolsHtml,
    onTool,
    onKey,
    onShow() { applyLayout(); watchKey = ''; renderAll(); loadJournal(); },
    onHide() {},
    onMarket() { renderWatch(); renderChartHead(); renderBookHead(); renderDepot(); },
    onPortfolio() { renderDepot(); renderOrders(); renderWatch(); },
    onStats() { for (const r of wrows.values()) r.t = null; renderWatch(); },
    onSymbol() { for (const r of wrows.values()) r.tr.classList.toggle('sel', r.tr.dataset.tvsym === S.symbol); renderChartHead(); renderBookHead(); renderDepot(); if (newsOnly) renderNews(); },
    onNews() { renderNews(); },
  };
}
