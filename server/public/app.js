'use strict';
// WiBoSim Client – reines Vanilla-JS, keine Build-Tools nötig.

const $ = (s) => document.querySelector(s);
const eur = (v, d = 2) => (v == null || Number.isNaN(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v) => `${v >= 0 ? '+' : ''}${eur(v)} %`;
const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const big = (v) => (v >= 1e9 ? `${eur(v / 1e9, 1)} Mrd.` : v >= 1e6 ? `${eur(v / 1e6, 1)} Mio.` : eur(v, 0));
const time = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const S = {
  token: localStorage.getItem('wibo.token'), profile: null, portfolio: null, market: null, sectors: {},
  symbol: localStorage.getItem('wibo.symbol') || 'NVLT', candles: [], depth: null, tape: [],
  news: [], events: [], parliament: null, leaderboard: null, battles: null, invite: null,
  side: 'buy', tab: 'portfolio', prev: {},
};

// ------------------------------------------------------------ WebSocket
let ws; let reqId = 0; const pending = new Map();
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = async () => {
    if (S.token) {
      try { const r = await rpc({ type: 'auth', token: S.token }); onAuth(r); }
      catch { S.token = null; localStorage.removeItem('wibo.token'); renderUser(); }
    }
    subscribe(S.symbol);
  };
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => setTimeout(connect, 2000);
}
function rpc(msg) {
  return new Promise((resolve, reject) => {
    const id = ++reqId; pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ ...msg, reqId: id }));
    setTimeout(() => pending.has(id) && (pending.delete(id), reject(new Error('Zeitüberschreitung'))), 8000);
  });
}
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(S.token ? { authorization: `Bearer ${S.token}` } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Fehler');
  return j;
}

function handle(m) {
  switch (m.type) {
    case 'reply': { const p = pending.get(m.reqId); if (!p) return; pending.delete(m.reqId); m.ok ? p.resolve(m) : p.reject(new Error(m.error)); break; }
    case 'hello':
      S.market = m.market; S.news = m.news; S.events = m.events; S.parliament = m.parliament; S.leaderboard = m.leaderboard; S.sectors = m.sectors;
      renderAll(); if (m.motd) toast(m.motd); break;
    case 'market':
      S.market = m.market; renderHeader(); renderWatchlist(); renderChartHead(); updateEstimate();
      if (S.tab === 'ranking' || S.tab === 'portfolio') renderTab();
      break;
    case 'book':
      if (m.symbol !== S.symbol) return;
      S.depth = m.depth; S.tape = m.tape;
      if (m.candle) { const last = S.candles[S.candles.length - 1]; if (last && last.t === m.candle.t) S.candles[S.candles.length - 1] = m.candle; else S.candles.push(m.candle); }
      renderBook(); renderTape(); drawChart(); break;
    case 'portfolio': S.portfolio = m.portfolio; renderHeader(); updateEstimate(); if (['portfolio', 'orders'].includes(S.tab)) renderTab(); break;
    case 'news': S.news.unshift(m.news); S.news = S.news.slice(0, 60); renderTicker(); if (S.tab === 'news') renderTab();
      if (m.news.affected?.length) toast(`📰 ${m.news.title}`); break;
    case 'event': S.events.unshift(m.event); S.events = S.events.slice(0, 60); if (S.tab === 'events') renderTab(); break;
    case 'parliament': S.parliament = { ...m.parliament, myVote: S.parliament?.bill.id === m.parliament.bill.id ? S.parliament.myVote : undefined }; renderParliament(); break;
    case 'leaderboard': S.leaderboard = m.leaderboard; if (S.tab === 'ranking') renderTab(); break;
    case 'fill': toast(`${m.side === 'buy' ? 'Gekauft' : 'Verkauft'}: ${m.qty} × ${m.symbol} zu ${eur(m.price)} €`, 'ok'); break;
    case 'achievement': toast(`${m.achievement.icon} Erfolg freigeschaltet: ${m.achievement.title}`, 'gold'); refreshProfile(); break;
    case 'battleInvite': S.invite = m.invite; $('#inviteBadge').hidden = false; toast(`⚔️ ${m.invite.fromName} fordert dich zum Battle heraus (${m.invite.durationMin} Min.)!`, 'gold'); loadBattles(); break;
    case 'battleDeclined': toast(`${m.by} hat die Herausforderung abgelehnt`, 'err'); break;
    case 'battle': if (S.battles) { S.battles.active = m.battle; if (S.tab === 'battles') renderTab(); } else loadBattles(); break;
    case 'battleEnd': toast(`⚔️ Battle beendet – ${m.battle.winner ? `Sieger: ${m.battle.winner}` : 'Unentschieden'}`, 'gold'); loadBattles(); break;
    case 'season': toast(`🏁 Saison ${m.season.n} gestartet – alle Depots wurden zurückgesetzt!`, 'gold'); break;
    case 'announcement': toast(`📣 ${m.text}`, 'gold'); break;
  }
}

async function subscribe(sym) {
  S.symbol = sym; localStorage.setItem('wibo.symbol', sym);
  S.candles = []; S.depth = null;
  try { const r = await rpc({ type: 'subscribe', symbol: sym }); S.candles = r.candles; } catch {}
  const t = S.market?.tickers.find((x) => x.symbol === sym);
  if (t) $('#oPrice').value = t.last.toFixed(2);
  $('#tSym').textContent = sym;
  renderWatchlist(); renderChartHead(); drawChart();
}

// ------------------------------------------------------------ Rendering
function renderAll() { renderHeader(); renderWatchlist(); renderChartHead(); renderTicker(); renderParliament(); renderTab(); renderUser(); }

function renderHeader() {
  const m = S.market; if (!m) return;
  $('#hIndex').innerHTML = `${eur(m.index.value)} <span class="${cls(m.index.change)}">${pct(m.index.change)}</span>`;
  $('#hRate').textContent = `${eur(m.macro.rate)} %`;
  $('#hInfl').textContent = `${eur(m.macro.inflation, 1)} %`;
  $('#hGdp').innerHTML = `<span class="${cls(m.macro.gdp)}">${eur(m.macro.gdp, 1)} %</span>`;
  $('#hUnemp').textContent = `${eur(m.macro.unemployment, 1)} %`;
  const sent = m.macro.sentiment;
  $('#hSent').innerHTML = `<span class="${cls(sent)}">${sent > 0.15 ? 'Gier' : sent < -0.15 ? 'Angst' : 'Neutral'} ${sent >= 0 ? '▲' : '▼'}</span>`;
  const left = Math.max(0, m.dayEndsAt - Date.now());
  $('#hDay').textContent = `${m.day} · ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
  $('#hEquity').innerHTML = S.portfolio ? `${eur(S.portfolio.equity)} € <span class="${cls(S.portfolio.returnPct)}">${pct(S.portfolio.returnPct)}</span>` : '–';
}

function renderWatchlist() {
  if (!S.market) return;
  $('#watchlist').innerHTML = S.market.tickers.map((t) => {
    const prev = S.prev[t.symbol]; S.prev[t.symbol] = t.last;
    const flash = prev && prev !== t.last ? (t.last > prev ? 'flash-up' : 'flash-down') : '';
    return `<tr class="click ${t.symbol === S.symbol ? 'sel' : ''}" data-sym="${t.symbol}">
      <td><b>${t.symbol}</b><small>${esc(S.sectors[t.sector]?.name ?? t.sector)}</small></td>
      <td class="num ${flash}">${eur(t.last)}</td><td class="num ${cls(t.change)}">${pct(t.change)}</td></tr>`;
  }).join('');
}

function renderChartHead() {
  const t = S.market?.tickers.find((x) => x.symbol === S.symbol); if (!t) return;
  $('#cSym').textContent = t.symbol; $('#cName').textContent = t.name;
  $('#cPx').textContent = `${eur(t.last)} €`;
  $('#cChg').innerHTML = `<span class="${cls(t.change)}">${pct(t.change)}</span>`;
  $('#cHigh').textContent = eur(t.high); $('#cLow').textContent = eur(t.low);
  $('#cVol').textContent = big(t.volume); $('#cMcap').textContent = big(t.mcap);
}

function renderTicker() {
  $('#tickerTrack').innerHTML = S.news.slice(0, 15).map((n) =>
    `<span><span class="src">${esc(n.source)}</span>${n.sentiment ? `<b class="${cls(n.sentiment)}">${n.sentiment > 0 ? '▲' : '▼'}</b> ` : ''}${esc(n.title)}</span>`).join('');
}

function renderBook() {
  const d = S.depth; if (!d) return;
  const max = Math.max(...d.bids.map((x) => x.qty), ...d.asks.map((x) => x.qty), 1);
  const row = (l, side) => `<tr><td class="num"><span class="${side === 'a' ? 'down' : 'up'}">${eur(l.price)}</span></td><td class="num"><span>${l.qty.toLocaleString('de-DE')}</span><div class="bar" style="width:${(l.qty / max) * 100}%;background:var(--${side === 'a' ? 'down' : 'up'})"></div></td></tr>`;
  const asks = d.asks.slice(0, 10).reverse().map((l) => row(l, 'a')).join('');
  const bids = d.bids.slice(0, 10).map((l) => row(l, 'b')).join('');
  const sp = d.asks[0] && d.bids[0] ? d.asks[0].price - d.bids[0].price : null;
  $('#spread').textContent = sp != null ? `Spread ${eur(sp)} €` : '';
  $('#book').innerHTML = `<thead><tr><th class="num">Preis</th><th class="num">Stück</th></tr></thead>${asks}<tr class="spread"><td colspan="2">${sp != null ? `${eur(((d.asks[0].price + d.bids[0].price) / 2))} €` : '–'}</td></tr>${bids}`;
  $('#book').onclick = (e) => { const td = e.target.closest('tr')?.querySelector('td'); if (td && td.textContent.match(/\d/)) { $('#oPrice').value = td.textContent.replace(/\./g, '').replace(',', '.'); $('#oType').value = 'limit'; updateTicket(); } };
}

function renderTape() {
  $('#tape').innerHTML = S.tape.map((t) => `<tr class="${t.player ? 'me' : ''}"><td class="muted">${time(t.ts)}</td><td class="num ${t.side === 'buy' ? 'up' : 'down'}">${eur(t.price)}</td><td class="num">${t.qty}</td></tr>`).join('');
}

function renderParliament() {
  const p = S.parliament; if (!p) return;
  const total = p.yes + p.no;
  const chips = Object.entries(p.bill.effects).map(([k, v]) => `<span class="chip ${v > 0 ? 'pos' : 'neg'}">${esc(p.sectors[k] ?? k)} ${v > 0 ? '▲' : '▼'}</span>`).join('');
  $('#parliament').innerHTML = `
    <div class="bill-title">${esc(p.bill.title)}</div>
    <div class="chips">${chips}</div>
    <div class="muted">Fraktionen tendieren zu <b>${p.baseline} %</b> Ja · Spielerstimmen: ${p.yes} Ja / ${p.no} Nein</div>
    <div class="votebar"><div style="width:${total ? (p.yes / total) * 100 : 50}%"></div></div>
    <div class="vote-btns">
      <button class="btn small buy" data-vote="1" ${!S.profile ? 'disabled' : ''}>${p.myVote === true ? '✓ ' : ''}Dafür</button>
      <button class="btn small sell" data-vote="0" ${!S.profile ? 'disabled' : ''}>${p.myVote === false ? '✓ ' : ''}Dagegen</button>
    </div>`;
}
setInterval(() => {
  if (S.parliament) { const l = Math.max(0, S.parliament.endsAt - Date.now()); $('#billTimer').textContent = `${Math.floor(l / 60000)}:${String(Math.floor(l / 1000) % 60).padStart(2, '0')}`; }
  renderHeader();
}, 1000);

// ------------------------------------------------------------ Tabs
const needLogin = '<p class="muted">Bitte <a href="#" onclick="openAuth();return false" style="color:var(--accent)">anmelden</a>, um mitzuspielen.</p>';
const TABS = {
  portfolio() {
    const p = S.portfolio; if (!p) return needLogin;
    return `<div style="display:flex;gap:28px;margin-bottom:10px;flex-wrap:wrap">
      <div class="stat"><small>Depotwert</small><b>${eur(p.equity)} €</b></div>
      <div class="stat"><small>Cash</small><b>${eur(p.cash)} €</b></div>
      <div class="stat"><small>Verfügbar</small><b>${eur(p.available)} €</b></div>
      <div class="stat"><small>Rendite</small><b class="${cls(p.returnPct)}">${pct(p.returnPct)}</b></div>
      <div class="stat"><small>Realisiert</small><b class="${cls(p.realized)}">${eur(p.realized)} €</b></div>
      <div class="stat"><small>Gebühren</small><b>${eur(p.fees)} €</b></div></div>
      <table><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Ø Kaufkurs</th><th class="num">Kurs</th><th class="num">Wert</th><th class="num">G/V</th><th></th></tr></thead><tbody>
      ${p.positions.map((x) => `<tr class="click" data-sym="${x.symbol}"><td><b>${x.symbol}</b></td><td class="num">${x.qty}</td><td class="num">${eur(x.avgCost)}</td><td class="num">${eur(x.last)}</td><td class="num">${eur(x.value)}</td><td class="num ${cls(x.pnl)}">${eur(x.pnl)} (${pct((x.last / x.avgCost - 1) * 100)})</td><td><button class="btn small sell" data-close="${x.symbol}" data-qty="${x.qty}">Verkaufen</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Noch keine Positionen – wähle links eine Aktie und kaufe.</td></tr>'}
      </tbody></table>`;
  },
  orders() {
    const p = S.portfolio; if (!p) return needLogin;
    return `<table><thead><tr><th>Zeit</th><th>Wert</th><th>Seite</th><th class="num">Limit</th><th class="num">Ausgeführt</th><th></th></tr></thead><tbody>
      ${p.orders.map((o) => `<tr><td>${time(o.ts)}</td><td>${o.symbol}</td><td class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? 'Kauf' : 'Verkauf'}</td><td class="num">${eur(o.price)}</td><td class="num">${o.filled}/${o.qty}</td><td><button class="btn small ghost" data-cancel="${o.id}">Stornieren</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Keine offenen Orders</td></tr>'}</tbody></table>`;
  },
  news() {
    return S.news.map((n) => `<div class="news-item">
      <div>${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a>` : esc(n.title)}</div>
      <div class="meta"><span>${time(n.ts)}</span><span>${esc(n.source)}</span>${n.real ? '<span class="chip">echt</span>' : ''}
      ${n.sentiment ? `<span class="sent ${cls(n.sentiment)}">${n.sentiment > 0 ? 'positiv' : 'negativ'} ${eur(Math.abs(n.sentiment) * 100, 0)} %</span>` : ''}
      ${(n.sectors || []).map((s) => `<span class="chip">${esc(S.sectors[s]?.name ?? s)}</span>`).join('')}
      ${n.affected?.length ? `<span>→ ${n.affected.join(', ')}</span>` : ''}</div></div>`).join('') || '<p class="muted">Noch keine Nachrichten</p>';
  },
  battles() {
    if (!S.profile) return needLogin;
    const b = S.battles; if (!b) { loadBattles(); return '<p class="muted">Lade…</p>'; }
    const card = (x, live) => `<div class="battle-card"><div><div>${esc(x.aName)}</div><div class="ret ${cls(x.aReturn)}">${pct(x.aReturn)}</div></div>
      <div class="vs">VS<div class="muted" style="font-weight:400;font-size:11px">${live ? `noch ${Math.max(0, Math.ceil((x.endsAt - Date.now()) / 60000))} Min.` : x.winner ? `🏆 ${esc(x.winner)}` : 'Unentschieden'}</div></div>
      <div><div>${esc(x.bName)}</div><div class="ret ${cls(x.bReturn)}">${pct(x.bReturn)}</div></div></div>`;
    const inv = b.invites.filter((i) => i.to === S.profile.id || i.toName === S.profile.name);
    return `${b.active ? card(b.active, true) : ''}
      ${inv.map((i) => `<div class="battle-card" style="grid-template-columns:1fr auto auto"><div>⚔️ <b>${esc(i.fromName)}</b> fordert dich heraus · ${i.durationMin} Min.</div><button class="btn small buy" data-accept="${i.id}">Annehmen</button><button class="btn small ghost" data-decline="${i.id}">Ablehnen</button></div>`).join('')}
      ${!b.active ? `<div style="display:flex;gap:8px;align-items:end;margin-bottom:12px"><div class="field" style="flex:1;margin:0"><label>Gegner (Spielername)</label><input id="bOpp" list="onlineList" placeholder="Name"><datalist id="onlineList"></datalist></div>
        <div class="field" style="margin:0"><label>Dauer</label><select id="bDur"><option value="5">5 Min.</option><option value="15" selected>15 Min.</option><option value="30">30 Min.</option><option value="60">1 Std.</option><option value="240">4 Std.</option><option value="1440">24 Std.</option></select></div>
        <button class="btn" id="bGo">Herausfordern</button></div>
        <p class="muted">Im Battle zählt die prozentuale Depotentwicklung ab Start. Der Sieger gewinnt Elo-Punkte.</p>` : ''}
      <h4 style="margin:10px 0 6px">Letzte Battles</h4>${b.history.map((x) => card(x, false)).join('') || '<p class="muted">Noch keine Battles</p>'}`;
  },
  ranking() {
    const lb = S.leaderboard; if (!lb) return '';
    const me = S.profile?.name;
    const ends = new Date(lb.season.endsAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    return `<div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:16px">
      <div><h4 style="margin:0 0 6px">Saison ${lb.season.n} <span class="muted" style="font-weight:400">· endet ${ends}</span></h4>
      <table><thead><tr><th>#</th><th>Spieler</th><th class="num">Depotwert</th><th class="num">Rendite</th><th class="num">Trades</th></tr></thead><tbody>
      ${lb.equity.map((r, i) => `<tr ${r.name === me ? 'class="sel"' : ''}><td>${['🥇', '🥈', '🥉'][i] ?? i + 1}</td><td>${esc(r.name)}</td><td class="num">${eur(r.equity, 0)} €</td><td class="num ${cls(r.returnPct)}">${pct(r.returnPct)}</td><td class="num">${r.trades}</td></tr>`).join('')}</tbody></table></div>
      <div><h4 style="margin:0 0 6px">⚔️ Battle-Elo</h4><table><tbody>${lb.elo.map((r, i) => `<tr ${r.name === me ? 'class="sel"' : ''}><td>${i + 1}</td><td>${esc(r.name)}</td><td class="num">${r.elo}</td><td class="num muted">${r.w}-${r.l}-${r.d}</td></tr>`).join('') || '<tr><td class="muted">Noch keine Battles</td></tr>'}</tbody></table></div>
      <div><h4 style="margin:0 0 6px">🏛️ Ruhmeshalle</h4>${lb.hallOfFame.map((h) => `<div style="margin-bottom:8px"><b>Saison ${h.season}</b>${h.top.slice(0, 3).map((t) => `<div>${['🥇', '🥈', '🥉'][t.rank - 1]} ${esc(t.name)} <span class="${cls(t.returnPct)}">${pct(t.returnPct)}</span></div>`).join('')}</div>`).join('') || '<p class="muted">Erste Saison läuft</p>'}</div></div>`;
  },
  achievements() {
    if (!S.profile) return needLogin;
    return `<div class="ach-grid">${S.profile.allAchievements.map((a) => `<div class="ach ${a.unlocked ? 'on' : ''}"><div class="i">${a.icon}</div><b>${esc(a.title)}</b><div class="muted">${esc(a.desc)}</div></div>`).join('')}</div>`;
  },
  events() {
    return `<table><tbody>${S.events.map((e) => `<tr><td class="muted" style="width:80px">${time(e.ts)}</td><td>${esc(e.text)}</td></tr>`).join('')}</tbody></table>`;
  },
};
function renderTab() {
  const body = $('#tabBody');
  const ae = document.activeElement;
  if (ae && body.contains(ae) && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName)) return; // Eingaben nicht überschreiben
  body.innerHTML = TABS[S.tab]();
}
async function loadBattles() {
  if (!S.profile) return;
  try { const r = await rpc({ type: 'battles' }); S.battles = r.battles; $('#inviteBadge').hidden = !r.battles.invites.some((i) => i.toName === S.profile.name); if (S.tab === 'battles') renderTab(); } catch {}
}

// ------------------------------------------------------------ Chart (Canvas)
function drawChart() {
  const cv = $('#chart'); const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth; const h = cv.clientHeight; if (!w || !h) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  const data = S.candles.slice(-Math.floor((w - 60) / 7));
  if (data.length < 2) { g.fillStyle = '#7f8ba3'; g.fillText('Sammle Kursdaten…', 20, 30); return; }
  const padR = 62; const volH = h * 0.18; const ch = h - volH - 24;
  const hi = Math.max(...data.map((c) => c.h)); const lo = Math.min(...data.map((c) => c.l));
  const span = hi - lo || 1; const y = (p) => 10 + (1 - (p - lo) / span) * (ch - 10);
  const cw = Math.min(14, (w - padR) / data.length); const x0 = w - padR - cw * data.length; const vmax = Math.max(...data.map((c) => c.v), 1);
  g.font = '11px ui-monospace, monospace'; g.strokeStyle = '#1a2233'; g.fillStyle = '#7f8ba3';
  for (let i = 0; i <= 5; i++) {
    const p = lo + (span * i) / 5; const yy = y(p);
    g.beginPath(); g.moveTo(0, yy); g.lineTo(w - padR, yy); g.stroke(); g.fillText(eur(p), w - padR + 6, yy + 4);
  }
  data.forEach((c, i) => {
    const x = x0 + i * cw + cw / 2; const up = c.c >= c.o; const col = up ? '#22c55e' : '#ef4444';
    g.strokeStyle = col; g.fillStyle = col;
    g.beginPath(); g.moveTo(x, y(c.h)); g.lineTo(x, y(c.l)); g.stroke();
    const top = y(Math.max(c.o, c.c)); g.fillRect(x - cw * 0.35, top, cw * 0.7, Math.max(1, y(Math.min(c.o, c.c)) - top));
    g.globalAlpha = 0.35; const vh = (c.v / vmax) * (volH - 4); g.fillRect(x - cw * 0.35, h - 20 - vh, cw * 0.7, vh); g.globalAlpha = 1;
    if (i % Math.ceil(70 / cw) === 0) { g.fillStyle = '#7f8ba3'; g.fillText(new Date(c.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), x - 14, h - 5); }
  });
  const last = data[data.length - 1].c; const ly = y(last);
  g.setLineDash([4, 4]); g.strokeStyle = '#3b82f6'; g.beginPath(); g.moveTo(x0, ly); g.lineTo(w - padR, ly); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#3b82f6'; g.fillRect(w - padR + 2, ly - 9, padR - 4, 18); g.fillStyle = '#fff'; g.fillText(eur(last), w - padR + 6, ly + 4);
}
window.addEventListener('resize', drawChart);

// ------------------------------------------------------------ Order-Ticket
function updateTicket() {
  $('#limitField').style.display = $('#oType').value === 'limit' ? '' : 'none';
  const b = $('#orderBtn'); b.className = `btn ${S.side}`; b.textContent = S.side === 'buy' ? 'Kaufen' : 'Verkaufen';
  document.querySelectorAll('#sideSeg button').forEach((x) => (x.className = x.dataset.side === S.side ? `on-${S.side}` : ''));
  updateEstimate();
}
function updateEstimate() {
  const t = S.market?.tickers.find((x) => x.symbol === S.symbol); if (!t) return;
  const qty = Number($('#oQty').value) || 0;
  const px = $('#oType').value === 'limit' ? Number($('#oPrice').value) : (S.side === 'buy' ? t.ask : t.bid) ?? t.last;
  $('#oEst').textContent = `${eur(qty * px * 1.0005)} €`;
  const pos = S.portfolio?.positions.find((x) => x.symbol === S.symbol);
  $('#oAvail').textContent = !S.portfolio ? '–' : S.side === 'buy' ? `${eur(S.portfolio.available)} €` : `${pos?.qty ?? 0} Stück`;
}
async function placeOrder(side = S.side, qty = Number($('#oQty').value), symbol = S.symbol, type = $('#oType').value) {
  if (!S.profile) return openAuth();
  try {
    const r = await rpc({ type: 'order', symbol, side, orderType: type, qty, price: Number($('#oPrice').value) });
    const o = r.order;
    toast(o.status === 'filled' ? `Order ausgeführt (${o.filled} Stück)` : o.status.includes('cancel') ? `Order nicht (vollständig) ausführbar: ${o.filled}/${o.qty}` : `Order im Buch: ${o.qty} × ${symbol} @ ${eur(o.price)}`, o.status === 'filled' ? 'ok' : '');
  } catch (e) { toast(e.message, 'err'); }
}

// ------------------------------------------------------------ Auth & Profil
let authMode = 'login';
function openAuth() { $('#authModal').classList.add('show'); $('#aName').focus(); }
function setAuthMode(m) {
  authMode = m; $('#aMailF').hidden = m !== 'register';
  $('#authBtn').textContent = m === 'login' ? 'Anmelden' : 'Konto erstellen';
  document.querySelectorAll('#authSeg button').forEach((b) => (b.className = b.dataset.m === m ? 'on' : ''));
}
async function doAuth() {
  try {
    const r = await api(`/api/${authMode}`, { method: 'POST', body: { name: $('#aName').value, password: $('#aPw').value, email: $('#aMail').value } });
    S.token = r.token; localStorage.setItem('wibo.token', r.token);
    onAuth(await rpc({ type: 'auth', token: r.token }));
    $('#authModal').classList.remove('show'); toast(`Willkommen, ${r.profile.name}!`, 'ok');
  } catch (e) { toast(e.message, 'err'); }
}
function onAuth(r) { S.profile = r.profile; S.portfolio = r.portfolio; S.parliament = r.parliament; S.battles = r.battles; $('#inviteBadge').hidden = !r.battles.invites.some((i) => i.toName === r.profile.name); renderAll(); }
async function refreshProfile() { try { S.profile = await api('/api/me'); if (S.tab === 'achievements') renderTab(); } catch {} }
function renderUser() { $('#userBtn').textContent = S.profile ? `👤 ${S.profile.name}` : 'Anmelden'; renderParliament(); }
function openProfile() {
  const p = S.profile; $('#pTitle').textContent = `Profil · ${p.name} (Elo ${p.elo})`;
  $('#pMail').value = p.email; $('#nBattle').checked = p.notify.battle; $('#nSeason').checked = p.notify.season; $('#nAch').checked = p.notify.achievements;
  $('#adminLink').hidden = !p.isAdmin; $('#profileModal').classList.add('show');
}
async function saveProfile() {
  try {
    const body = { email: $('#pMail').value, notify: { battle: $('#nBattle').checked, season: $('#nSeason').checked, achievements: $('#nAch').checked } };
    if ($('#pNew').value) Object.assign(body, { password: $('#pNew').value, oldPassword: $('#pOld').value });
    const r = await api('/api/me', { method: 'PUT', body });
    S.profile = r.profile; S.token = r.token; localStorage.setItem('wibo.token', r.token);
    $('#pOld').value = $('#pNew').value = ''; $('#profileModal').classList.remove('show'); toast('Gespeichert', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

function toast(text, kind = '') {
  const el = document.createElement('div'); el.className = `toast ${kind}`; el.textContent = text;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 5000);
}

// ------------------------------------------------------------ Events
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-sym],[data-tab],[data-side],[data-vote],[data-cancel],[data-close],[data-accept],[data-decline],[data-m],#bGo');
  if (!t) { if (e.target.classList.contains('modal-bg')) e.target.classList.remove('show'); return; }
  if (t.dataset.close) { e.stopPropagation(); return placeOrder('sell', Number(t.dataset.qty), t.dataset.close, 'market'); }
  if (t.dataset.sym) return subscribe(t.dataset.sym);
  if (t.dataset.tab) { S.tab = t.dataset.tab; document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === t)); if (S.tab === 'battles') loadBattles(); if (S.tab === 'achievements') refreshProfile(); return renderTab(); }
  if (t.dataset.side) { S.side = t.dataset.side; return updateTicket(); }
  if (t.dataset.m) return setAuthMode(t.dataset.m);
  try {
    if (t.dataset.vote) { const r = await rpc({ type: 'vote', billId: S.parliament.bill.id, yes: t.dataset.vote === '1' }); S.parliament = { ...r.parliament }; renderParliament(); toast('Stimme abgegeben', 'ok'); }
    if (t.dataset.cancel) { await rpc({ type: 'cancel', orderId: Number(t.dataset.cancel) }); toast('Order storniert'); }
    if (t.dataset.accept || t.dataset.decline) { const r = await rpc({ type: 'respond', inviteId: t.dataset.accept || t.dataset.decline, accept: !!t.dataset.accept }); S.battles = r.battles; $('#inviteBadge').hidden = true; renderTab(); }
    if (t.id === 'bGo') { await rpc({ type: 'challenge', opponent: $('#bOpp').value, durationMin: Number($('#bDur').value) }); toast('Herausforderung gesendet', 'ok'); loadBattles(); }
  } catch (err) { toast(err.message, 'err'); }
});
document.addEventListener('focusin', async (e) => {
  if (e.target.id !== 'bOpp') return;
  const names = await api('/api/players/online').catch(() => []);
  $('#onlineList').innerHTML = names.filter((n) => n !== S.profile?.name).map((n) => `<option value="${esc(n)}">`).join('');
});
$('#oType').onchange = updateTicket; $('#oQty').oninput = updateEstimate; $('#oPrice').oninput = updateEstimate;
$('#orderBtn').onclick = () => placeOrder();
$('#userBtn').onclick = () => (S.profile ? openProfile() : openAuth());
$('#authBtn').onclick = doAuth; $('#aPw').onkeydown = (e) => e.key === 'Enter' && doAuth();
$('#pSave').onclick = saveProfile;
$('#logoutBtn').onclick = () => { localStorage.removeItem('wibo.token'); location.reload(); };
setInterval(async () => { const r = await api('/api/health').catch(() => null); if (r) $('#online').textContent = `${r.online} online`; }, 10000);

updateTicket();
connect();
