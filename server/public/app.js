'use strict';
// WiBoSim Client – reines Vanilla-JS, keine Build-Tools nötig.

const $ = (s) => document.querySelector(s);
const eur = (v, d = 2) => (v == null || Number.isNaN(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v, d = 2) => (v == null || Number.isNaN(v) ? '–' : `${v >= 0 ? '+' : ''}${eur(v, d)} %`);
const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const big = (v) => (Math.abs(v) >= 1e9 ? `${eur(v / 1e9, 1)} Mrd.` : Math.abs(v) >= 1e6 ? `${eur(v / 1e6, 1)} Mio.` : eur(v, 0));
const time = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const secsLeft = (ts) => Math.max(0, Math.ceil((ts - Date.now()) / 1000));

const TYPE_LABEL = { limit: 'Limit', market: 'Market', stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };
const S = {
  token: localStorage.getItem('wibo.token'), profile: null, portfolio: null, battlePortfolio: null, market: null, sectors: {},
  symbol: localStorage.getItem('wibo.symbol') || 'NVLT', candles: [], depth: null, tape: [],
  news: [], events: [], parliament: null, leaderboard: null, battles: null,
  company: null, journal: null, acc: 'main',
  side: 'buy', tab: 'portfolio', prev: {},
};
const ticker = (sym = S.symbol) => S.market?.tickers.find((x) => x.symbol === sym);
const curPortfolio = () => (S.acc === 'battle' && S.battlePortfolio ? S.battlePortfolio : S.portfolio);

// ------------------------------------------------------------ Verbindung
let ws; let reqId = 0; const pending = new Map();
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = async () => {
    if (S.token) {
      try { onAuth(await rpc({ type: 'auth', token: S.token })); }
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
      if (S.tab === 'ranking') renderTab();
      break;
    case 'book':
      if (m.symbol !== S.symbol) return;
      S.depth = m.depth; S.tape = m.tape;
      if (m.candle) { const last = S.candles[S.candles.length - 1]; if (last && last.t === m.candle.t) S.candles[S.candles.length - 1] = m.candle; else S.candles.push(m.candle); }
      renderBook(); renderTape(); drawChart(); break;
    case 'portfolio':
      S.portfolio = m.portfolio; S.battlePortfolio = m.battlePortfolio;
      if (!S.battlePortfolio && S.acc === 'battle') S.acc = 'main';
      renderAccSeg(); renderHeader(); updateEstimate();
      if (['portfolio', 'orders'].includes(S.tab)) renderTab();
      break;
    case 'news': S.news.unshift(m.news); S.news = S.news.slice(0, 60); renderTicker(); if (S.tab === 'news') renderTab();
      if (m.news.affected?.length || m.news.symbol) toast(`📰 ${m.news.title}`); break;
    case 'event': S.events.unshift(m.event); S.events = S.events.slice(0, 80); if (S.tab === 'events') renderTab(); break;
    case 'parliament': S.parliament = { ...m.parliament, myVote: S.parliament?.bill.id === m.parliament.bill.id ? S.parliament.myVote : undefined }; renderParliament(); break;
    case 'leaderboard': S.leaderboard = m.leaderboard; if (S.tab === 'ranking') renderTab(); break;
    case 'fill': toast(`${m.account === 'battle' ? '⚔️ ' : ''}${m.side === 'buy' ? 'Gekauft' : 'Verkauft'}: ${m.qty} × ${m.symbol} zu ${eur(m.price)} €${Math.abs(m.realized) > 1 ? ` · G/V ${eur(m.realized)} €` : ''}`, 'ok'); break;
    case 'condTriggered': toast(m.text, m.error ? 'err' : 'gold'); break;
    case 'marginWarning': toast(`⚠️ Margin-Auslastung ${eur(m.usage * 100, 0)} % – bei 100 % werden Short-Positionen zwangsweise eingedeckt!`, 'gold'); break;
    case 'marginCall': toast(`📉 ${m.text}`, 'err'); break;
    case 'dividend': toast(`💶 Dividende ${m.symbol}: ${eur(m.amount)} €${m.amount < 0 ? ' (als Leerverkäufer ausgeglichen)' : ''}`, m.amount >= 0 ? 'ok' : 'err'); break;
    case 'regulator': toast(`⚖️ ${m.text}`, 'err'); refreshProfile(); break;
    case 'achievement': toast(`${m.achievement.icon} Erfolg freigeschaltet: ${m.achievement.title}`, 'gold'); refreshProfile(); break;
    case 'battleInvite': $('#inviteBadge').hidden = false; toast(`⚔️ ${m.invite.fromName} fordert dich heraus: ${m.invite.modeName}, ${m.invite.durationMin} Min.!`, 'gold'); loadBattles(); break;
    case 'battleDeclined': toast(`${m.by} hat die Herausforderung abgelehnt`, 'err'); break;
    case 'battle': if (S.battles) { S.battles.active = m.battle; if (S.tab === 'battles') renderTab(); } else loadBattles(); break;
    case 'battleEnd': toast(`⚔️ Battle ${m.battle.status === 'annulled' ? 'annulliert' : 'beendet'} – ${m.battle.winner ? `Sieger: ${m.battle.winner}` : m.battle.reason ?? 'Unentschieden'}`, 'gold'); S.acc = 'main'; loadBattles(); break;
    case 'season': toast(`🏁 Saison ${m.season.n} gestartet – alle Depots wurden zurückgesetzt!`, 'gold'); break;
    case 'announcement': toast(`📣 ${m.text}`, 'gold'); break;
  }
}

async function subscribe(sym) {
  S.symbol = sym; localStorage.setItem('wibo.symbol', sym);
  S.candles = []; S.depth = null; S.company = null;
  try { const r = await rpc({ type: 'subscribe', symbol: sym }); S.candles = r.candles; } catch {}
  const t = ticker(sym);
  if (t) $('#oPrice').value = t.last.toFixed(2);
  $('#oTrigger').value = '';
  $('#tSym').textContent = sym;
  renderWatchlist(); renderChartHead(); drawChart(); updateTicket();
  if (S.tab === 'company') loadCompany();
}

// ------------------------------------------------------------ Kopf, Watchlist, Chart-Kopf
function renderAll() { renderHeader(); renderWatchlist(); renderChartHead(); renderTicker(); renderParliament(); renderTab(); renderUser(); renderAccSeg(); }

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
  const p = S.portfolio;
  $('#hEquity').innerHTML = p ? `${eur(p.equity)} € <span class="${cls(p.returnPct)}">${pct(p.returnPct)}</span>` : '–';
}

function badges(t) {
  let b = '';
  if (t.halted) b += `<span class="badge-s halt" title="Handelsunterbrechung">⏸ ${secsLeft(t.halted)} s</span>`;
  if (t.earningsIn <= 1) b += `<span class="badge-s earn" title="Quartalszahlen">📊 ${t.earningsIn <= 0 ? 'heute' : 'morgen'}</span>`;
  return b;
}

function renderWatchlist() {
  if (!S.market) return;
  const held = Object.fromEntries((curPortfolio()?.positions ?? []).map((p) => [p.symbol, p.qty]));
  $('#watchlist').innerHTML = S.market.tickers.map((t) => {
    const prev = S.prev[t.symbol]; S.prev[t.symbol] = t.last;
    const flash = prev && prev !== t.last ? (t.last > prev ? 'flash-up' : 'flash-down') : '';
    const pos = held[t.symbol] ? `<span class="badge-s ${held[t.symbol] < 0 ? 'short' : 'earn'}">${held[t.symbol] > 0 ? '●' : 'S'}</span>` : '';
    return `<tr class="click ${t.symbol === S.symbol ? 'sel' : ''}" data-sym="${t.symbol}">
      <td><b>${t.symbol}</b>${pos}${badges(t)}<small>${esc(S.sectors[t.sector]?.name ?? t.sector)}</small></td>
      <td class="num ${flash}">${eur(t.last)}</td><td class="num ${cls(t.change)}">${pct(t.change)}</td></tr>`;
  }).join('');
}

function renderChartHead() {
  const t = ticker(); if (!t) return;
  $('#cSym').textContent = t.symbol; $('#cName').textContent = t.name;
  $('#cPx').textContent = `${eur(t.last)} €`;
  $('#cChg').innerHTML = `<span class="${cls(t.change)}">${pct(t.change)}</span>`;
  $('#cHigh').textContent = eur(t.high); $('#cLow').textContent = eur(t.low);
  $('#cVol').textContent = big(t.volume); $('#cMcap').textContent = big(t.mcap);
  $('#cPe').textContent = t.pe ? eur(t.pe, 1) : 'n. a.';
  $('#cDiv').textContent = `${eur(t.divYield * 100, 1)} %`;
  $('#cVola').textContent = `${eur(t.vol * 100, 0)} %`;
  $('#cBadges').innerHTML = badges(t);
  const hb = $('#haltBanner');
  const mh = S.market.marketHalt;
  if (t.halted || mh) {
    hb.hidden = false;
    hb.textContent = `⏸ ${mh ? 'Marktweite Handelsunterbrechung' : 'Volatilitätsunterbrechung'} – Handel ruht noch ${secsLeft(mh || t.halted)} s. Limit-Orders werden gesammelt und bei Wiederaufnahme ausgeführt.`;
  } else hb.hidden = true;
}

function renderTicker() {
  $('#tickerTrack').innerHTML = S.news.slice(0, 15).map((n) =>
    `<span><span class="src">${esc(n.source)}</span>${n.sentiment ? `<b class="${cls(n.sentiment)}">${n.sentiment > 0 ? '▲' : '▼'}</b> ` : ''}${esc(n.title)}</span>`).join('');
}

// ------------------------------------------------------------ Orderbuch, Tape, Parlament
function renderBook() {
  const d = S.depth; if (!d) return;
  const max = Math.max(...d.bids.map((x) => x.qty), ...d.asks.map((x) => x.qty), 1);
  const row = (l, side) => `<tr data-px="${l.price}"><td class="num"><span class="${side === 'a' ? 'down' : 'up'}">${eur(l.price)}</span></td><td class="num"><span>${l.qty.toLocaleString('de-DE')}</span><div class="bar" style="width:${(l.qty / max) * 100}%;background:var(--${side === 'a' ? 'down' : 'up'})"></div></td></tr>`;
  const asks = d.asks.slice(0, 10).reverse().map((l) => row(l, 'a')).join('');
  const bids = d.bids.slice(0, 10).map((l) => row(l, 'b')).join('');
  const sp = d.asks[0] && d.bids[0] ? d.asks[0].price - d.bids[0].price : null;
  $('#spread').textContent = sp != null ? `Spread ${eur(sp)} €` : '';
  const empty = !d.asks.length && !d.bids.length ? '<tr class="spread"><td colspan="2">Keine Quotes – Handel unterbrochen</td></tr>' : '';
  $('#book').innerHTML = `<thead><tr><th class="num">Preis</th><th class="num">Stück</th></tr></thead>${asks}<tr class="spread"><td colspan="2">${sp != null ? `${eur((d.asks[0].price + d.bids[0].price) / 2)} €` : '–'}</td></tr>${bids}${empty}`;
}
$('#book').onclick = (e) => { const tr = e.target.closest('tr[data-px]'); if (tr) { $('#oPrice').value = Number(tr.dataset.px).toFixed(2); if (!['limit', 'stoplimit'].includes($('#oType').value)) $('#oType').value = 'limit'; updateTicket(); } };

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
const meter = (v) => `<div class="meter ${v > 0.8 ? 'hi' : v > 0.5 ? 'mid' : ''}"><div style="width:${Math.min(100, v * 100)}%"></div></div>`;
const accToggle = () => (S.battlePortfolio ? `<div class="seg" style="max-width:340px"><button data-acc="main" class="${S.acc === 'main' ? 'on' : ''}">Hauptdepot</button><button data-acc="battle" class="${S.acc === 'battle' ? 'on' : ''}">⚔️ Battle-Depot</button></div>` : '');

const TABS = {
  portfolio() {
    const p = curPortfolio(); if (!p) return needLogin;
    const comp = S.acc === 'main' && S.profile?.compliance?.cases
      ? `<p class="hint warn">⚖️ Aufsicht: ${S.profile.compliance.warnings} Verwarnung(en), ${S.profile.compliance.fines} Bußgeld(er) über insgesamt ${eur(S.profile.compliance.finedTotal)} €</p>` : '';
    const rules = p.rules?.symbols ? `<p class="hint warn">Battle-Regel: nur ${p.rules.symbols.join(', ')} handelbar</p>` : p.rules?.noShort ? '<p class="hint warn">Battle-Regel: keine Leerverkäufe</p>' : '';
    return `${accToggle()}${rules}<div class="kpis">
      <div class="stat"><small>Depotwert</small><b>${eur(p.equity)} €</b></div>
      <div class="stat"><small>Rendite</small><b class="${cls(p.returnPct)}">${pct(p.returnPct)}</b></div>
      <div class="stat"><small>Cash</small><b>${eur(p.cash)} €</b></div>
      <div class="stat"><small>Kaufkraft</small><b>${eur(p.available)} €</b></div>
      <div class="stat"><small>Long</small><b>${eur(p.longValue, 0)} €</b></div>
      <div class="stat"><small>Short</small><b class="${p.shortValue ? 'down' : ''}">${eur(p.shortValue, 0)} €</b></div>
      <div class="stat"><small>Realisiert</small><b class="${cls(p.realized)}">${eur(p.realized)} €</b></div>
      <div class="stat"><small>Gebühren</small><b>${eur(p.fees)} €</b></div>
      ${p.shortValue ? `<div class="stat" style="min-width:160px"><small>Margin-Auslastung ${eur(p.marginUsage * 100, 0)} %</small>${meter(p.marginUsage)}</div>` : ''}
      </div>${comp}
      <table><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Ø Einstand</th><th class="num">Kurs</th><th class="num">Wert</th><th class="num">G/V</th><th></th></tr></thead><tbody>
      ${p.positions.map((x) => `<tr class="click" data-sym="${x.symbol}"><td><b>${x.symbol}</b>${x.short ? '<span class="badge-s short">Short</span>' : ''}</td><td class="num">${x.qty}</td><td class="num">${eur(x.avgCost)}</td><td class="num">${eur(x.last)}</td><td class="num">${eur(x.value)}</td><td class="num ${cls(x.pnl)}">${eur(x.pnl)} (${pct((x.last / x.avgCost - 1) * 100 * (x.short ? -1 : 1))})</td>
        <td><button class="btn small ${x.short ? 'buy' : 'sell'}" data-close="${x.symbol}" data-qty="${x.qty}">${x.short ? 'Eindecken' : 'Verkaufen'}</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Noch keine Positionen – wähle links eine Aktie und kaufe (oder verkaufe leer).</td></tr>'}
      </tbody></table>`;
  },
  orders() {
    const p = curPortfolio(); if (!p) return needLogin;
    const rows = [
      ...p.orders.map((o) => `<tr><td>${time(o.ts)}</td><td>${o.symbol}</td><td class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? 'Kauf' : 'Verkauf'}</td><td>${o.status === 'queued' ? '⏸ gesammelt' : 'Limit'}</td><td class="num">–</td><td class="num">${eur(o.price)}</td><td class="num">${o.filled}/${o.qty}</td><td><button class="btn small ghost" data-cancel="${o.id}">Löschen</button></td></tr>`),
      ...p.cond.map((c) => `<tr><td>${time(c.ts)}</td><td>${c.symbol}</td><td class="${c.side === 'buy' ? 'up' : 'down'}">${c.side === 'buy' ? 'Kauf' : 'Verkauf'}</td><td>${TYPE_LABEL[c.type]}${c.trailPct ? ` ${eur(c.trailPct * 100, 1)} %` : ''}</td><td class="num">${eur(c.trigger)}</td><td class="num">${c.limit ? eur(c.limit) : 'Market'}</td><td class="num">0/${c.qty}</td><td><button class="btn small ghost" data-cancel="${c.id}">Löschen</button></td></tr>`),
    ];
    return `${accToggle()}<table><thead><tr><th>Zeit</th><th>Wert</th><th>Seite</th><th>Typ</th><th class="num">Auslöser</th><th class="num">Limit</th><th class="num">Ausgeführt</th><th></th></tr></thead><tbody>
      ${rows.join('') || '<tr><td colspan="8" class="muted">Keine offenen oder bedingten Orders</td></tr>'}</tbody></table>`;
  },
  company() {
    const c = S.company; if (!c) { loadCompany(); return '<p class="muted">Lade Unternehmensdaten…</p>'; }
    const q = c.quarters;
    const maxEps = Math.max(...q.map((x) => Math.max(x.eps, x.est)), c.consensus, 0.01);
    const bars = q.map((x) => `<div class="b" title="${x.label}: ${eur(x.eps)} € (Erw. ${eur(x.est)} €)"><span class="${cls(x.surprise)}">${x.day ? pct(x.surprise * 100, 0) : ''}</span><i class="${x.eps < x.est ? 'miss' : ''}" style="height:${(Math.max(0, x.eps) / maxEps) * 70}%"></i>${eur(x.eps)}</div>`).join('')
      + `<div class="b" title="Konsens nächstes Quartal"><span>Erw.</span><i class="est" style="height:${(c.consensus / maxEps) * 70}%"></i>${eur(c.consensus)}</div>`;
    const a = c.analysts;
    const flow = Object.entries(c.flow).map(([, f]) => `<div class="flow-row"><span title="${esc(f.desc)}">${esc(f.name)}</span>${meter(f.pct)}<span class="num">${eur(f.pct * 100, 0)} %</span></div>`).join('')
      + `<div class="flow-row"><span><b>Spieler</b></span>${meter(c.playerFlow.pct)}<span class="num">${eur(c.playerFlow.pct * 100, 0)} %</span></div>`;
    const spark = (() => {
      const b = c.dailyBars; if (b.length < 2) return '<span class="muted">Kurshistorie entsteht ab dem 2. Handelstag</span>';
      const hi = Math.max(...b.map((x) => x.c)); const lo = Math.min(...b.map((x) => x.c)); const sp = hi - lo || 1;
      const pts = b.map((x, i) => `${(i / (b.length - 1)) * 300},${50 - ((x.c - lo) / sp) * 46}`).join(' ');
      return `<svg viewBox="0 0 300 52" style="width:100%;height:52px"><polyline points="${pts}" fill="none" stroke="${b[b.length - 1].c >= b[0].c ? '#22c55e' : '#ef4444'}" stroke-width="1.5"/></svg><div class="muted">${b.length} Handelstage · ${eur(lo)} – ${eur(hi)} €</div>`;
    })();
    const days = c.nextEarningsDay - c.day;
    return `<div class="grid3">
      <div>
        <div class="company-title">${esc(c.name)} <span class="muted" style="font-weight:400">${c.symbol} · ${esc(c.sectorName)}</span></div>
        <p class="muted" style="margin:4px 0 10px">${esc(c.desc)} Sitz: ${esc(c.hq)} · gegründet ${c.founded} · ${c.employees.toLocaleString('de-DE')} Mitarbeitende</p>
        <div class="kpis">
          <div class="stat"><small>KGV</small><b>${c.pe ? eur(c.pe, 1) : 'n. a.'}</b><small>Branche ${c.sectorPe}</small></div>
          <div class="stat"><small>Gewinn/Aktie (12M)</small><b>${eur(c.epsTTM)} €</b></div>
          <div class="stat"><small>Div.-Rendite</small><b>${eur(c.divYield * 100, 1)} %</b><small>Quote ${eur(c.payout * 100, 0)} %</small></div>
          <div class="stat"><small>Volatilität</small><b>${eur(c.vol * 100, 0)} %</b><small>normal ${eur(c.baseVol * 100, 0)} %</small></div>
          <div class="stat"><small>Wachstum (Erw.)</small><b>${pct(c.growth * 100, 0)}</b></div>
          <div class="stat"><small>Marktkap.</small><b>${big(c.mcap)}</b></div>
        </div>
        <h4>Gewinn je Aktie pro Quartal</h4><div class="bars">${bars}</div>
        <p>📅 Nächste Zahlen: <b>${days <= 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Handelstagen`}</b> · Konsens ${eur(c.consensus)} €
        ${c.pendingDividend ? ` · 💶 Dividende ${eur(c.pendingDividend)} € (ex am Tag ${c.exDivDay})` : ` · letzte Dividende ${eur(c.lastDividend)} €`}</p>
        ${spark}
      </div>
      <div>
        <h4>Analysten</h4>
        <p><span class="up">${a.buy} Kaufen</span> · <span style="color:var(--gold)">${a.hold} Halten</span> · <span class="down">${a.sell} Verkaufen</span></p>
        <p>Ø Kursziel <b>${eur(a.target)} €</b> (${pct((a.target / c.last - 1) * 100, 1)}) · Fundamentaler Wert ${eur(c.fairValue)} €</p>
        <table><tbody>${a.ratings.map((r) => `<tr><td>${esc(r.firm)}</td><td class="rating ${r.rating}">${r.rating}</td><td class="num">${eur(r.target)} €</td></tr>`).join('')}</tbody></table>
      </div>
      <div>
        <h4>Wer handelt heute? (Umsatzanteil)</h4>${flow}
        <h4 style="margin-top:12px">Größte Spieler-Aktionäre</h4>
        <table><tbody>${c.holders.map((h) => `<tr><td>${esc(h.name)}</td><td class="num">${h.qty.toLocaleString('de-DE')}</td><td class="num muted">${eur(h.pct, 4)} %</td></tr>`).join('') || '<tr><td class="muted">Keine Spieler investiert</td></tr>'}</tbody></table>
        <p class="muted">Leerverkauft von Spielern: ${c.shortInterest.toLocaleString('de-DE')} Stück</p>
      </div></div>`;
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
      <div class="vs">VS<div class="muted" style="font-weight:400;font-size:11px">${esc(x.modeName ?? 'Klassisch')}<br>${live ? `noch ${Math.max(0, Math.ceil((x.endsAt - Date.now()) / 60000))} Min.` : x.status === 'annulled' ? `annulliert: ${esc(x.reason ?? '')}` : x.winner ? `🏆 ${esc(x.winner)}` : 'Unentschieden'}</div></div>
      <div><div>${esc(x.bName)}</div><div class="ret ${cls(x.bReturn)}">${pct(x.bReturn)}</div></div></div>`;
    const inv = b.invites.filter((i) => i.to === S.profile.id);
    const out = b.invites.filter((i) => i.from === S.profile.id);
    const modes = b.modes ?? {};
    const arena = b.active && b.active.mode !== 'classic'
      ? `<p class="hint warn">⚔️ Eigenes Battle-Depot aktiv${b.active.rules?.symbols ? ` – nur ${b.active.rules.symbols.join(', ')}` : ''}${b.active.rules?.noShort ? ' – keine Leerverkäufe' : ''}. Im Order-Ticket oben „Battle-Depot“ wählen.</p>` : '';
    return `${b.active ? card(b.active, true) + arena : ''}
      ${inv.map((i) => `<div class="battle-card" style="grid-template-columns:1fr auto auto"><div>⚔️ <b>${esc(i.fromName)}</b> fordert dich heraus · ${esc(i.modeName ?? 'Klassisch')} · ${i.durationMin} Min.</div><button class="btn small buy" data-accept="${i.id}">Annehmen</button><button class="btn small ghost" data-decline="${i.id}">Ablehnen</button></div>`).join('')}
      ${out.map((i) => `<p class="muted">⏳ Warte auf Antwort von ${esc(i.toName)} (${esc(i.modeName ?? '')}, ${i.durationMin} Min.)</p>`).join('')}
      ${!b.active ? `<div style="display:flex;gap:8px;align-items:end;margin-bottom:8px;flex-wrap:wrap"><div class="field" style="flex:1;min-width:140px;margin:0"><label>Gegner</label><input id="bOpp" list="onlineList" placeholder="Spielername"><datalist id="onlineList"></datalist></div>
        <div class="field" style="margin:0"><label>Modus</label><select id="bMode">${Object.entries(modes).map(([k, m]) => `<option value="${k}">${esc(m.name)}</option>`).join('')}</select></div>
        <div class="field" style="margin:0"><label>Dauer</label><select id="bDur"><option value="5">5 Min.</option><option value="15" selected>15 Min.</option><option value="30">30 Min.</option><option value="60">1 Std.</option><option value="240">4 Std.</option><option value="1440">24 Std.</option></select></div>
        <button class="btn" id="bGo">Herausfordern</button></div>
        <p class="muted">${Object.values(modes).map((m) => `<b>${esc(m.name)}:</b> ${esc(m.desc)}`).join(' · ')}. Sieger gewinnt Elo. Handel mit dem eigenen Gegner führt zur Annullierung.</p>` : ''}
      <h4 style="margin:10px 0 6px">Letzte Battles</h4>${b.history.map((x) => card(x, false)).join('') || '<p class="muted">Noch keine Battles</p>'}`;
  },
  ranking() {
    const lb = S.leaderboard; if (!lb) return '';
    const me = S.profile?.name;
    const ends = new Date(lb.season.endsAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    return `<div class="grid3">
      <div><h4 style="margin:0 0 6px">Saison ${lb.season.n} <span class="muted" style="font-weight:400;text-transform:none">· endet ${ends}</span></h4>
      <table><thead><tr><th>#</th><th>Spieler</th><th class="num">Depotwert</th><th class="num">Rendite</th><th class="num">Trades</th></tr></thead><tbody>
      ${lb.equity.map((r, i) => `<tr ${r.name === me ? 'class="sel"' : ''}><td>${['🥇', '🥈', '🥉'][i] ?? i + 1}</td><td>${esc(r.name)}</td><td class="num">${eur(r.equity, 0)} €</td><td class="num ${cls(r.returnPct)}">${pct(r.returnPct)}</td><td class="num">${r.trades}</td></tr>`).join('')}</tbody></table></div>
      <div><h4 style="margin:0 0 6px">⚔️ Battle-Elo</h4><table><tbody>${lb.elo.map((r, i) => `<tr ${r.name === me ? 'class="sel"' : ''}><td>${i + 1}</td><td>${esc(r.name)}</td><td class="num">${r.elo}</td><td class="num muted">${r.w}-${r.l}-${r.d}</td></tr>`).join('') || '<tr><td class="muted">Noch keine Battles</td></tr>'}</tbody></table></div>
      <div><h4 style="margin:0 0 6px">🏛️ Ruhmeshalle</h4>${lb.hallOfFame.map((h) => `<div style="margin-bottom:8px"><b>Saison ${h.season}</b>${h.top.slice(0, 3).map((t) => `<div>${['🥇', '🥈', '🥉'][t.rank - 1]} ${esc(t.name)} <span class="${cls(t.returnPct)}">${pct(t.returnPct)}</span></div>`).join('')}</div>`).join('') || '<p class="muted">Erste Saison läuft</p>'}</div></div>`;
  },
  journal() {
    if (!S.profile) return needLogin;
    const j = S.journal; if (!j) { loadJournal(); return '<p class="muted">Lade Journal…</p>'; }
    const st = j.stats;
    const KIND = { trade: '', dividend: '💶 Dividende', borrow: '🐻 Leihgebühr' };
    return `<div class="kpis">
      <div class="stat"><small>Geschlossene Trades</small><b>${st.closedTrades}</b></div>
      <div class="stat"><small>Trefferquote</small><b>${eur(st.winRate * 100, 0)} %</b></div>
      <div class="stat"><small>Ø Gewinn</small><b class="up">${eur(st.avgWin)} €</b></div>
      <div class="stat"><small>Ø Verlust</small><b class="down">${eur(st.avgLoss)} €</b></div>
      <div class="stat"><small>Profit-Faktor</small><b>${st.profitFactor == null ? '–' : eur(st.profitFactor)}</b></div>
      <div class="stat"><small>Bester / schlechtester</small><b><span class="up">${eur(st.best, 0)}</span> / <span class="down">${eur(st.worst, 0)}</span> €</b></div>
      <button class="btn small ghost" onclick="S.journal=null;renderTab()">↻</button></div>
      <table><thead><tr><th>Zeit</th><th>Depot</th><th>Wert</th><th>Art</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">Gebühr</th><th class="num">Realisiert</th></tr></thead><tbody>
      ${j.rows.map((r) => `<tr><td>${time(r.ts)}</td><td>${r.account.startsWith('b:') ? '⚔️' : 'Haupt'}</td><td>${r.symbol}</td><td>${KIND[r.kind] || (r.side === 'buy' ? '<span class="up">Kauf</span>' : '<span class="down">Verkauf</span>')}</td><td class="num">${r.qty || ''}</td><td class="num">${r.price ? eur(r.price) : ''}</td><td class="num">${eur(r.fee)}</td><td class="num ${cls(r.realized)}">${r.realized ? eur(r.realized) : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Noch keine Einträge in dieser Saison</td></tr>'}
      </tbody></table>`;
  },
  achievements() {
    if (!S.profile) return needLogin;
    return `<div class="ach-grid">${S.profile.allAchievements.map((a) => `<div class="ach ${a.unlocked ? 'on' : ''}"><div class="i">${a.icon}</div><b>${esc(a.title)}</b><div class="muted">${esc(a.desc)}</div></div>`).join('')}</div>`;
  },
  events() {
    const icon = { regulator: '⚖️', halt: '⏸', margin: '📉', battle: '⚔️', policy: '🏛️', achievement: '🏅', season: '🏁', market: '🔔', player: '👤' };
    return `<table><tbody>${S.events.map((e) => `<tr><td class="muted" style="width:80px">${time(e.ts)}</td><td>${icon[e.kind] ?? ''} ${esc(e.text)}</td></tr>`).join('')}</tbody></table>`;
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
  try { const r = await rpc({ type: 'battles' }); S.battles = r.battles; $('#inviteBadge').hidden = !r.battles.invites.some((i) => i.to === S.profile.id); if (S.tab === 'battles') renderTab(); } catch {}
}
let companyBusy = false;
async function loadCompany() {
  if (companyBusy) return; companyBusy = true;
  try { const r = await rpc({ type: 'company', symbol: S.symbol }); S.company = r.company; if (S.tab === 'company') renderTab(); } catch {} finally { companyBusy = false; }
}
async function loadJournal() {
  try { const r = await rpc({ type: 'journal' }); S.journal = r.journal; if (S.tab === 'journal') renderTab(); } catch (e) { toast(e.message, 'err'); }
}
setInterval(() => { if (S.tab === 'company') loadCompany(); if (S.tab === 'battles' && S.battles?.active) renderTab(); }, 5000);

// ------------------------------------------------------------ Chart (Canvas)
function drawChart() {
  const cv = $('#chart'); const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth; const h = cv.clientHeight; if (!w || !h) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  const data = S.candles.slice(-Math.floor((w - 60) / 7));
  if (data.length < 2) { g.fillStyle = '#7f8ba3'; g.fillText('Sammle Kursdaten…', 20, 30); return; }
  const padR = 62; const volH = h * 0.18; const ch = h - volH - 24;
  // Einstandskurs der Position und Auslöser bedingter Orders als Linien
  const p = curPortfolio();
  const pos = p?.positions.find((x) => x.symbol === S.symbol);
  const lines = [];
  if (pos) lines.push({ p: pos.avgCost, c: '#f5b942', t: 'Einstand' });
  for (const c of p?.cond ?? []) if (c.symbol === S.symbol) lines.push({ p: c.trigger, c: '#a78bfa', t: TYPE_LABEL[c.type] });
  const prices = [...data.flatMap((c) => [c.h, c.l]), ...lines.map((l) => l.p).filter((x) => Math.abs(x / data[data.length - 1].c - 1) < 0.15)];
  const hi = Math.max(...prices); const lo = Math.min(...prices);
  const span = hi - lo || 1; const y = (pr) => 10 + (1 - (pr - lo) / span) * (ch - 10);
  const cw = Math.min(14, (w - padR) / data.length); const x0 = w - padR - cw * data.length;
  const vmax = Math.max(...data.map((c) => c.v), 1);
  g.font = '11px ui-monospace, monospace'; g.strokeStyle = '#1a2233'; g.fillStyle = '#7f8ba3';
  for (let i = 0; i <= 5; i++) {
    const pr = lo + (span * i) / 5; const yy = y(pr);
    g.beginPath(); g.moveTo(0, yy); g.lineTo(w - padR, yy); g.stroke(); g.fillText(eur(pr), w - padR + 6, yy + 4);
  }
  data.forEach((c, i) => {
    const x = x0 + i * cw + cw / 2; const up = c.c >= c.o; const col = up ? '#22c55e' : '#ef4444';
    g.strokeStyle = col; g.fillStyle = col;
    g.beginPath(); g.moveTo(x, y(c.h)); g.lineTo(x, y(c.l)); g.stroke();
    const top = y(Math.max(c.o, c.c)); g.fillRect(x - cw * 0.35, top, cw * 0.7, Math.max(1, y(Math.min(c.o, c.c)) - top));
    g.globalAlpha = 0.35; const vh = (c.v / vmax) * (volH - 4); g.fillRect(x - cw * 0.35, h - 20 - vh, cw * 0.7, vh); g.globalAlpha = 1;
    if (i % Math.ceil(70 / cw) === 0) { g.fillStyle = '#7f8ba3'; g.fillText(new Date(c.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), x - 14, h - 5); }
  });
  for (const l of lines) {
    if (l.p < lo || l.p > hi) continue;
    g.setLineDash([2, 4]); g.strokeStyle = l.c; g.beginPath(); g.moveTo(x0, y(l.p)); g.lineTo(w - padR, y(l.p)); g.stroke(); g.setLineDash([]);
    g.fillStyle = l.c; g.fillText(`${l.t} ${eur(l.p)}`, x0 + 4, y(l.p) - 3);
  }
  const last = data[data.length - 1].c; const ly = y(last);
  g.setLineDash([4, 4]); g.strokeStyle = '#3b82f6'; g.beginPath(); g.moveTo(x0, ly); g.lineTo(w - padR, ly); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#3b82f6'; g.fillRect(w - padR + 2, ly - 9, padR - 4, 18); g.fillStyle = '#fff'; g.fillText(eur(last), w - padR + 6, ly + 4);
}
window.addEventListener('resize', drawChart);

// ------------------------------------------------------------ Order-Ticket
function renderAccSeg() {
  const seg = $('#accSeg');
  seg.hidden = !S.battlePortfolio;
  seg.querySelectorAll('button').forEach((b) => (b.className = b.dataset.acc === S.acc ? 'on' : ''));
}
function defaultTrigger() {
  const t = ticker(); if (!t) return '';
  const type = $('#oType').value; const sell = S.side === 'sell';
  const f = type === 'takeprofit' ? (sell ? 1.08 : 0.92) : (sell ? 0.95 : 1.05);
  return (t.last * f).toFixed(2);
}
function updateTicket() {
  const type = $('#oType').value;
  $('#limitField').hidden = !['limit', 'stoplimit'].includes(type);
  $('#triggerField').hidden = !['stop', 'stoplimit', 'takeprofit'].includes(type);
  $('#trailField').hidden = type !== 'trailing';
  if (!$('#triggerField').hidden && !$('#oTrigger').value) $('#oTrigger').value = defaultTrigger();
  const b = $('#orderBtn'); b.className = `btn ${S.side}`;
  b.textContent = `${S.side === 'buy' ? 'Kaufen' : 'Verkaufen'}${S.acc === 'battle' ? ' (Battle)' : ''}`;
  document.querySelectorAll('#sideSeg button').forEach((x) => (x.className = x.dataset.side === S.side ? `on-${S.side}` : ''));
  updateEstimate();
}
function updateEstimate() {
  const t = ticker(); if (!t) return;
  const type = $('#oType').value;
  const qty = Number($('#oQty').value) || 0;
  const px = ['limit', 'stoplimit'].includes(type) ? Number($('#oPrice').value)
    : ['stop', 'takeprofit'].includes(type) ? Number($('#oTrigger').value) || t.last
      : (S.side === 'buy' ? t.ask : t.bid) ?? t.last;
  $('#oEst').textContent = `${eur(qty * px * 1.0005)} €`;
  const p = curPortfolio();
  const pos = p?.positions.find((x) => x.symbol === S.symbol)?.qty ?? 0;
  const hint = $('#oHint'); hint.className = 'hint'; hint.textContent = '';
  if (!p) { $('#oAvail').textContent = '–'; return; }
  if (S.side === 'buy') {
    $('#oAvailLbl').textContent = 'Kaufkraft';
    $('#oAvail').textContent = `${eur(p.available)} €`;
    if (pos < 0) hint.textContent = `Deckt bis zu ${Math.min(qty, -pos)} Stück Short-Position ein`;
  } else {
    $('#oAvailLbl').textContent = 'Im Depot / Short-Spielraum';
    $('#oAvail').textContent = `${Math.max(0, pos)} Stk. / ${eur(p.shortCapacity, 0)} €`;
    const shortQty = qty - Math.max(0, pos);
    if (shortQty > 0) { hint.className = 'hint warn'; hint.textContent = `⚠ Leerverkauf von ${shortQty} Stück – Sicherheitsleistung, Leihgebühr und Margin Call beachten`; }
  }
  if (type === 'trailing') hint.textContent = `Stop folgt dem Kurs im Abstand von ${$('#oTrail').value} % ${S.side === 'sell' ? 'nach oben' : 'nach unten'}`;
  if (type === 'stop' || type === 'stoplimit') hint.textContent = `Wird ausgelöst, wenn der Kurs ${S.side === 'sell' ? 'auf/unter' : 'auf/über'} ${eur(Number($('#oTrigger').value))} € ${S.side === 'sell' ? 'fällt' : 'steigt'}`;
  if (type === 'takeprofit') hint.textContent = `Gewinnmitnahme, wenn der Kurs ${S.side === 'sell' ? 'auf/über' : 'auf/unter'} ${eur(Number($('#oTrigger').value))} € ${S.side === 'sell' ? 'steigt' : 'fällt'}`;
}
async function placeOrder(side = S.side, qty = Number($('#oQty').value), symbol = S.symbol, type = $('#oType').value) {
  if (!S.profile) return openAuth();
  try {
    const r = await rpc({ type: 'order', symbol, side, orderType: type, qty, account: S.acc,
      price: Number($('#oPrice').value), trigger: Number($('#oTrigger').value), trailPct: Number($('#oTrail').value) });
    const o = r.order;
    const msg = o.status === 'conditional' ? `${TYPE_LABEL[o.type]} angelegt: Auslöser ${eur(o.trigger)} €`
      : o.status === 'queued' ? 'Handel unterbrochen – Order wird bei Wiederaufnahme ausgeführt'
        : o.status === 'filled' ? `Order ausgeführt (${o.filled} Stück)`
          : o.status.includes('cancel') ? `Order nicht (vollständig) ausführbar: ${o.filled}/${o.qty}` : `Order im Buch: ${o.qty} × ${symbol} @ ${eur(o.price)}`;
    toast(msg, o.status === 'filled' ? 'ok' : '');
    if (COND.has(type)) $('#oTrigger').value = '';
  } catch (e) { toast(e.message, 'err'); }
}
const COND = new Set(['stop', 'stoplimit', 'takeprofit', 'trailing']);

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
function onAuth(r) {
  S.profile = r.profile; S.portfolio = r.portfolio; S.parliament = r.parliament; S.battles = r.battles; S.battlePortfolio = r.battles.account;
  $('#inviteBadge').hidden = !r.battles.invites.some((i) => i.to === r.profile.id);
  renderAll(); updateTicket();
}
async function refreshProfile() { try { S.profile = await api('/api/me'); if (['achievements', 'portfolio'].includes(S.tab)) renderTab(); } catch {} }
function renderUser() { $('#userBtn').textContent = S.profile ? `👤 ${S.profile.name}` : 'Anmelden'; renderParliament(); }
function openProfile() {
  const p = S.profile; $('#pTitle').textContent = `Profil · ${p.name} (Elo ${p.elo})`;
  $('#pMail').value = p.email; $('#nBattle').checked = p.notify.battle; $('#nSeason').checked = p.notify.season;
  $('#nAch').checked = p.notify.achievements; $('#nMargin').checked = p.notify.margin !== false;
  $('#adminLink').hidden = !p.isAdmin; $('#profileModal').classList.add('show');
}
async function saveProfile() {
  try {
    const body = { email: $('#pMail').value, notify: { battle: $('#nBattle').checked, season: $('#nSeason').checked, achievements: $('#nAch').checked, margin: $('#nMargin').checked } };
    if ($('#pNew').value) Object.assign(body, { password: $('#pNew').value, oldPassword: $('#pOld').value });
    const r = await api('/api/me', { method: 'PUT', body });
    S.profile = r.profile; S.token = r.token; localStorage.setItem('wibo.token', r.token);
    $('#pOld').value = $('#pNew').value = ''; $('#profileModal').classList.remove('show'); toast('Gespeichert', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

function toast(text, kind = '') {
  const el = document.createElement('div'); el.className = `toast ${kind}`; el.textContent = text;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 6000);
  while ($('#toasts').children.length > (innerWidth <= 760 ? 2 : 5)) $('#toasts').firstChild.remove();
}

// ------------------------------------------------------------ Mobile Ansicht
function setMobileView(v) {
  document.body.dataset.mview = v;
  document.querySelectorAll('#mnav button').forEach((b) => b.classList.toggle('on', b.dataset.mview === v));
  setTimeout(drawChart, 50);
}

// ------------------------------------------------------------ Events
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-sym],[data-tab],[data-side],[data-acc],[data-vote],[data-cancel],[data-close],[data-accept],[data-decline],[data-m],[data-mview],#bGo');
  if (!t) { if (e.target.classList.contains('modal-bg')) e.target.classList.remove('show'); return; }
  if (t.dataset.close) { e.stopPropagation(); const q = Number(t.dataset.qty); return placeOrder(q > 0 ? 'sell' : 'buy', Math.abs(q), t.dataset.close, 'market'); }
  if (t.dataset.sym) { subscribe(t.dataset.sym); if (document.body.dataset.mview === 'markt' && innerWidth <= 760) setMobileView('handel'); return; }
  if (t.dataset.mview) return setMobileView(t.dataset.mview);
  if (t.dataset.tab) {
    S.tab = t.dataset.tab; document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === t));
    if (S.tab === 'battles') loadBattles(); if (S.tab === 'achievements') refreshProfile(); if (S.tab === 'journal') S.journal = null; if (S.tab === 'company') loadCompany();
    return renderTab();
  }
  if (t.dataset.side) { S.side = t.dataset.side; $('#oTrigger').value = ''; return updateTicket(); }
  if (t.dataset.acc) { S.acc = t.dataset.acc; renderAccSeg(); updateTicket(); renderWatchlist(); drawChart(); if (['portfolio', 'orders'].includes(S.tab)) renderTab(); return; }
  if (t.dataset.m) return setAuthMode(t.dataset.m);
  try {
    if (t.dataset.vote) { const r = await rpc({ type: 'vote', billId: S.parliament.bill.id, yes: t.dataset.vote === '1' }); S.parliament = { ...r.parliament }; renderParliament(); toast('Stimme abgegeben', 'ok'); }
    if (t.dataset.cancel) { await rpc({ type: 'cancel', orderId: t.dataset.cancel }); toast('Order gelöscht'); }
    if (t.dataset.accept || t.dataset.decline) { const r = await rpc({ type: 'respond', inviteId: t.dataset.accept || t.dataset.decline, accept: !!t.dataset.accept }); S.battles = r.battles; $('#inviteBadge').hidden = true; renderTab(); }
    if (t.id === 'bGo') { await rpc({ type: 'challenge', opponent: $('#bOpp').value, durationMin: Number($('#bDur').value), mode: $('#bMode').value }); toast('Herausforderung gesendet', 'ok'); loadBattles(); }
  } catch (err) { toast(err.message, 'err'); }
});
document.addEventListener('focusin', async (e) => {
  if (e.target.id !== 'bOpp') return;
  const names = await api('/api/players/online').catch(() => []);
  $('#onlineList').innerHTML = names.filter((n) => n !== S.profile?.name).map((n) => `<option value="${esc(n)}">`).join('');
});
$('#oType').onchange = () => { $('#oTrigger').value = ''; updateTicket(); };
for (const id of ['#oQty', '#oPrice', '#oTrigger', '#oTrail']) $(id).oninput = updateEstimate;
$('#orderBtn').onclick = () => placeOrder();
$('#userBtn').onclick = () => (S.profile ? openProfile() : openAuth());
$('#authBtn').onclick = doAuth; $('#aPw').onkeydown = (e) => e.key === 'Enter' && doAuth();
$('#pSave').onclick = saveProfile;
$('#logoutBtn').onclick = () => { localStorage.removeItem('wibo.token'); location.reload(); };
setInterval(async () => { const r = await api('/api/health').catch(() => null); if (r) $('#online').textContent = `${r.online} online`; }, 10000);

setMobileView('handel');
updateTicket();
connect();
