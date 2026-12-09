// Taby (Mac-App, lokaler MCP-Server) im Dialog „Profil & Einstellungen“ und die Ereignisse, die dorthin gehen:
// Kursalarme → Erinnerung, Termine der eigenen Werte → Erinnerung mit Uhrzeit, Order/Knock-out/Rangaufstieg → Animation,
// Handelsschluss → Börsentagebuch als Notiz. Verbindung über die Brücke taby-bridge.py auf 127.0.0.1 (der Browser
// darf Taby nicht direkt ansprechen). Alles nur in diesem Browser gespeichert; das Taby-Token sieht das Spiel nie.
// Läuft immer im Hintergrund: nichts hier blockiert den Spielablauf, Fehler werden gebündelt.
import { S, sub, loggedIn } from './state.js';
import { on, request } from './net.js';
import { toast } from './ui.js';
import { esc, $, store, now, timeS } from './util.js';
import { icon } from './icons.js';
import { copyText } from './invite.js';
import { dayTs, datedDays } from './days.js';
import {
  DEFAULT_URL, FEATURES, ANIM_KINDS, ANIM_GAP_MS, McpClient, normPair, normUrl, fitArgs, resultData, resultText, animationList, pickAnimations,
  createThrottle, createSentSet, zoneOf, isoInZone, alertReminder, watchReminder, koNear, koNearReminder, marginReminder, pickDates, dateReminder, journalNote,
} from './tabycore.js';

const BRIDGE_ORIGINS = ['https://wibosim.metaluna9.i234.me', 'http://192.168.178.21:8080'];   // Standard der Brücke
const ERR_TOAST_GAP = 15 * 60_000;
const MAX_QUEUE = 20;

// ---------------------------------------------------------------- Einstellungen (nur dieses Gerät)
const blank = () => ({ url: DEFAULT_URL, pair: '', paired: false, on: { alerts: true, dates: true, watch: true, anim: true, journal: true }, map: {}, anims: [] });
let cfg = { ...blank(), ...(store.get('taby', null) ?? {}) };
cfg.on = { ...blank().on, ...cfg.on };
const save = () => store.set('taby', cfg);
const sent = createSentSet(() => store.get('tabySent', []), (v) => store.set('tabySent', v));
const animGate = createThrottle(ANIM_GAP_MS);
const datesGate = createThrottle(2 * 60_000);

let client = null;
const mcp = () => (client ??= new McpClient({ url: cfg.url, pair: cfg.pair, client: { name: 'WiBoSim', version: S.version?.version ?? '1' } }));
const st = { state: 'idle', msg: '', at: 0, errors: 0, since: 0, lastToast: 0 };
let tz = null, tzAt = 0;
let queue = Promise.resolve(), qlen = 0;
let lastRank = null, lastPhase = null;

const active = (f) => loggedIn() && cfg.paired && !!cfg.pair && !!cfg.on[f] && !document.documentElement.dataset.testInst;   // Test-Instanz: Taby aus

// ---------------------------------------------------------------- Ablauf & Fehler
function noteOk() { st.state = 'ok'; st.msg = ''; st.at = Date.now(); st.errors = 0; st.since = 0; paintStatus(); }
function noteErr(e) {
  st.state = 'err'; st.msg = String(e?.message ?? e).slice(0, 200); st.at = Date.now();
  if (!st.errors) st.since = st.at;
  st.errors++;
  paintStatus();
  // höchstens ein Hinweis je Viertelstunde – Details stehen im Profil
  if (Date.now() - st.lastToast > ERR_TOAST_GAP) { st.lastToast = Date.now(); toast(`${st.msg} Details unter Profil & Einstellungen → Taby.`, 'warn', { title: 'Taby', ms: 6000 }); }
}
/** Hintergrundaufgabe einreihen (nacheinander, damit nur eine Sitzung aufgebaut wird); läuft die Schlange über, verwerfen */
function run(fn) {
  if (qlen >= MAX_QUEUE) return Promise.resolve();
  qlen++;
  const p = queue.then(fn).then(noteOk, noteErr).finally(() => { qlen--; });
  queue = p;
  return p;
}

async function callTool(name, vals) {
  let schema = null;
  try { schema = (await mcp().tools())[name]?.inputSchema ?? null; } catch { /* ohne Schema weiter */ }
  return mcp().call(name, fitArgs(schema, vals));
}
async function remind(r) {
  if (!r || sent.has(r.id)) return;
  const zone = await timeZone();
  // Sofort-Erinnerungen (Kursalarm …) bekommen „jetzt + 1 Minute“, damit Taby wirklich meldet
  const due = r.due ?? isoInZone(Date.now() + 60_000, zone);
  await callTool('reminders_create', { title: r.title, text: r.text, due, tz: zone });
  sent.add(r.id);
}
async function timeZone() {
  if (tz && Date.now() - tzAt < 6 * 3_600_000) return tz;
  try { tz = zoneOf(resultData(await callTool('time_context', {}))); } catch { tz = null; }
  tz ??= Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  tzAt = Date.now();
  return tz;
}
async function loadAnims(force = false) {
  if (!force && cfg.anims?.length) return cfg.anims;
  const list = animationList(resultData(await callTool('animations_list', {})));
  cfg.anims = list.slice(0, 100);
  const pick = pickAnimations(list);
  for (const k of Object.keys(ANIM_KINDS)) if (!list.some((a) => a.id === cfg.map[k])) cfg.map[k] = pick[k];
  save();
  return list;
}
async function play(kind, { force = false } = {}) {
  if (!force && (!active('anim') || !animGate())) return;
  await loadAnims();
  const id = cfg.map[kind];
  if (id) await callTool('animations_play', { id });
}

// ---------------------------------------------------------------- Ereignisse
const day = () => `${S.market?.season?.n ?? 0}-${S.market?.day ?? 0}`;

function checkPortfolio() {
  const p = S.portfolio;
  if (!p || !loggedIn()) return;
  if (active('alerts')) for (const d of koNear(p)) { const r = koNearReminder(d, day()); if (!sent.has(r.id)) run(() => remind(r)); }
  const rank = p.rank?.rank ?? null;
  if (rank && lastRank && rank < lastRank && active('anim')) run(() => play('rank'));
  lastRank = rank;
  if (active('dates') && lastSymKey !== null && symKey(mySymbols(p)) !== lastSymKey) run(syncDates);
  maybeJournal();
}

// eigene Werte: Depot, Merkliste, Basiswerte der Hebelprodukte
const mySymbols = (p) => new Set([...(p?.positions ?? []).map((x) => x.symbol), ...(p?.watch ?? []), ...(p?.derivs ?? []).map((d) => d.u)]);
const symKey = (set) => [...set].sort().join(',');
let lastSymKey = null;

async function syncDates() {
  if (!active('dates') || !S.portfolio) return;
  const symbols = mySymbols(S.portfolio);
  const key = symKey(symbols);
  // Kalender höchstens alle 2 Minuten – sofort, wenn ein Wert ins Depot oder auf die Merkliste kommt
  if (key === lastSymKey && !datesGate()) return;
  lastSymKey = key;
  const { calendar } = await request('calendar');
  const turbo = !!S.market?.turbo;
  const items = pickDates(calendar, { symbols, now: now(), horizonMs: turbo ? 2 * 3_600_000 : 4 * 86_400_000 }).filter((i) => !sent.has(i.key));
  if (!items.length) return;
  const zone = await timeZone();
  const skew = now() - Date.now();
  for (const it of items) await remind(dateReminder(it, { skew, tz: zone, now: Date.now(), turbo }));
}

function maybeJournal(phase = S.market?.phase) {
  if (!active('journal') || phase !== 'closed' || !S.portfolio || !S.profile || !(S.market?.day > 0)) return;
  const key = `journal:${day()}`;
  if (sent.has(key)) return;
  run(async () => {
    if (sent.has(key)) return;
    let fills = [];
    try {
      const span = S.market?.turbo ? 3_600_000 : 20 * 3_600_000;
      const start = Number(store.get('tabyDayStart', 0));
      const since = start > now() - span ? start - 60_000 : now() - (S.market?.turbo ? 3_600_000 : 16 * 3_600_000);
      const { journal } = await request('journal');
      fills = (journal?.rows ?? []).filter((r) => r.ts >= since && r.side && r.qty && !/^[bf]:/.test(String(r.account ?? ''))).sort((a, b) => a.ts - b.ts);
    } catch { /* ohne Orderliste */ }
    const n = journalNote({ player: S.profile.name, day: S.market.day, season: S.market.season?.n, portfolio: S.portfolio, fills,
      date: dayTs(S.market.day) ?? Date.now(), turbo: !!S.market?.turbo || !datedDays() });
    await callTool('notes_create', { title: n.title, text: n.text });
    sent.add(key);
  });
}

function wire() {
  on('fill', () => { if (active('anim')) run(() => play('fill')); });
  on('derivKO', () => { if (active('anim')) run(() => play('ko')); });
  on('alert', (m) => { if (active('alerts') && m.ch?.taby !== false) { const r = alertReminder(m); r.id += `:${day()}`; run(() => remind(r)); } });
  // Firmenereignisse der Watchlist: nur, wenn der Weg „Taby“ für „Watchlist & Depot“ gewählt ist (m.ch vom Server)
  const onWatch = (m) => { if (m.item?.kind === 'watch' && m.ch?.taby && active('watch')) { const r = watchReminder(m.item); if (r && !sent.has(r.id)) run(() => remind(r)); } };
  on('inbox', onWatch);
  on('notice', onWatch);
  on('marginWarning', (m) => { if (active('alerts')) run(() => remind(marginReminder(m, day()))); });
  // Ausfall-Meldungen an die Spielleitung (nur Admins bekommen sie; Server: src/sysalerts.js)
  on('sysAlert', (m) => { if (active('alerts') && m.id) run(() => remind({ id: `sys:${m.id}`, title: String(m.title ?? 'WiBoSim: Betrieb').slice(0, 120), text: String(m.text ?? '').slice(0, 400) })); });
  on('marginCall', (m) => { if (active('alerts')) run(() => remind(marginReminder(m, day(), true))); });
  on('phase', (m) => {
    const ph = m.phase?.phase;
    // Beginn des Handelstags merken (für „Orders des Tages“ im Tagebuch)
    if ((ph === 'preopen' || ph === 'opening') && lastPhase && !['preopen', 'opening'].includes(lastPhase)) store.set('tabyDayStart', now());
    if (ph && ph !== lastPhase) setTimeout(() => { if (active('dates')) run(syncDates); maybeJournal(ph); }, 4000);   // nach der Abrechnung
    lastPhase = ph ?? lastPhase;
  });
  sub('portfolio', checkPortfolio);
  sub('profile', () => {
    if (!loggedIn()) { lastRank = null; return; }
    setTimeout(() => { if (active('dates')) run(syncDates); }, 5000);
  });
  setInterval(() => { if (active('dates')) run(syncDates); }, 10 * 60_000);
}

let inited = false;
export function initTaby() { if (inited) return; inited = true; wire(); }

// ---------------------------------------------------------------- Profil-Abschnitt
const defaultOrigin = () => BRIDGE_ORIGINS.includes(location.origin);
const cmdDownload = () => `curl -fsSLO ${location.origin}/tools/taby-bridge.py`;
const cmdKey = 'security add-generic-password -U -s wibosim-taby -a taby -w';
const cmdStart = () => `python3 taby-bridge.py${defaultOrigin() ? '' : ` --allow-origin ${location.origin}`}`;
const cmdAuto = () => `python3 taby-bridge.py --print-launchagent${defaultOrigin() ? '' : ` --allow-origin ${location.origin}`} > ~/Library/LaunchAgents/de.wibosim.taby-bridge.plist && launchctl load ~/Library/LaunchAgents/de.wibosim.taby-bridge.plist`;
const COPY = { dl: cmdDownload, key: () => cmdKey, start: cmdStart, auto: cmdAuto };

function statusHtml() {
  if (!cfg.paired) return `${icon('info')} <span>Nicht gekoppelt. Brücke starten, Kopplungscode eintragen, „Verbindung testen“.</span>`;
  if (st.state === 'err') return `${icon('warn')} <span><b>Fehler:</b> ${esc(st.msg)}${st.errors > 1 ? ` <span class="muted">(${st.errors}× seit ${esc(timeS(st.since))})</span>` : ''}</span>`;
  if (st.state === 'ok') return `${icon('check-circle')} <span>Verbunden – zuletzt erfolgreich um ${esc(timeS(st.at))}${st.device ? ` · ${esc(st.device)}` : ''}</span>`;
  return `${icon('check-circle')} <span>Gekoppelt. Ereignisse aus dem Spiel gehen an Taby.</span>`;
}
function paintStatus() {
  const el = typeof document !== 'undefined' ? document.getElementById('tabyStatus') : null;
  if (!el) return;
  el.dataset.state = !cfg.paired ? 'idle' : st.state;
  el.innerHTML = statusHtml();
}

const copyRow = (k, text) => `<div class="copy-row"><code class="copy-code">${esc(text)}</code><button type="button" class="btn ghost small" data-tb="copy" data-k="${k}">${icon('link')} Kopieren</button></div>`;

/** Platzhalter im Profil-Dialog; Inhalt via bindTaby */
export function tabyFieldsetHtml() {
  return `<fieldset class="taby-fs" id="tabyFs"><legend>${icon('bell')} Taby (Mac)</legend><div id="tabyBody"></div></fieldset>`;
}

/** @param {HTMLElement} root Dialog */
export function bindTaby(root) {
  const box = $('#tabyBody', root);
  if (!box) return;
  const render = () => {
    const anims = cfg.anims ?? [];
    box.innerHTML = `<p class="muted small">Taby ist eine App auf deinem Mac. Über eine kleine Brücke schickt WiBoSim von <b>diesem Gerät</b> Erinnerungen, Notizen und Animationen an Taby – nur Inhalte aus dem Spiel und dein Spielername. Das Taby-Token bleibt im Schlüsselbund des Mac; hier stehen nur Adresse und Kopplungscode, gespeichert in diesem Browser.</p>
      <p class="taby-status" id="tabyStatus" role="status" aria-live="polite"></p>
      <div class="row2">
        <div class="field"><label for="tbUrl">Adresse der Brücke</label><input id="tbUrl" value="${esc(cfg.url)}" placeholder="${esc(DEFAULT_URL)}" autocomplete="off" spellcheck="false" inputmode="url"></div>
        <div class="field"><label for="tbPair">Kopplungscode</label><input id="tbPair" value="${esc(cfg.pair && cfg.pair.length === 8 ? `${cfg.pair.slice(0, 4)}-${cfg.pair.slice(4)}` : cfg.pair)}" placeholder="z. B. ABCD-EFGH" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20"></div>
      </div>
      <div class="taby-btns"><button type="button" class="btn small" data-tb="test">${icon('refresh')} Verbindung testen</button>${cfg.paired ? `<button type="button" class="btn ghost small" data-tb="unpair">Entkoppeln</button>` : ''}</div>
      <div class="taby-feats" ${cfg.paired ? '' : 'hidden'}>
        ${Object.entries(FEATURES).map(([k, f]) => `<label class="check taby-feat"><input type="checkbox" data-tbf="${k}" ${cfg.on[k] ? 'checked' : ''}><span><b>${esc(f.label)}</b><small class="muted block">${esc(f.desc)}</small></span></label>`).join('')}
      </div>
      <div class="taby-anim" ${cfg.paired ? '' : 'hidden'}>
        ${anims.length ? Object.entries(ANIM_KINDS).map(([k, l]) => `<div class="field"><label for="tbA-${k}">${esc(l)}</label><select id="tbA-${k}" data-tba="${k}">${anims.map((a) => `<option value="${esc(a.id)}" ${cfg.map[k] === a.id ? 'selected' : ''}>${esc(a.name || a.id)}</option>`).join('')}</select></div>`).join('') : '<p class="muted small">Animationen werden nach dem Verbindungstest geladen.</p>'}
        <div class="taby-btns"><button type="button" class="btn ghost small" data-tb="anims">Liste neu laden</button>${anims.length ? `<button type="button" class="btn ghost small" data-tb="tryAnim">Probe abspielen</button>` : ''}</div>
      </div>
      <details class="agent-setup taby-setup" ${cfg.paired ? '' : 'open'}><summary>Einrichtung auf dem Mac</summary>
        <ol class="taby-steps small">
          <li>Brücke laden (Terminal, z. B. im Ordner ~/Taby):${copyRow('dl', cmdDownload())}</li>
          <li>Taby-Token einmalig im Schlüsselbund ablegen – die Eingabe ist verdeckt:${copyRow('key', cmdKey)}</li>
          <li>Brücke starten (braucht nur python3, das auf dem Mac vorhanden ist):${copyRow('start', cmdStart())}</li>
          <li>Den angezeigten Kopplungscode oben eintragen und „Verbindung testen“. Neuer Code: <code>python3 taby-bridge.py --new-pair</code></li>
        </ol>
        <p class="muted small">Autostart beim Anmelden (optional, legt einen LaunchAgent an):</p>${copyRow('auto', cmdAuto())}
        <p class="muted small">${icon('info')} Chrome, Edge und Firefox erlauben die Verbindung zu 127.0.0.1 (ggf. nach einer Abfrage „Geräte im lokalen Netzwerk“). <b>Safari blockiert</b> sie auf https-Seiten meist als unsicheren Inhalt – dort WiBoSim im Heimnetz über die http-Adresse öffnen oder Chrome/Firefox nutzen.</p>
      </details>`;
    paintStatus();
  };
  const readForm = () => {
    const url = normUrl($('#tbUrl', box).value);
    const pair = normPair($('#tbPair', box).value);
    if (!url) { toast('Die Adresse muss auf diesem Gerät liegen, z. B. http://127.0.0.1:43128.', 'warn'); return null; }
    if (pair.length < 6) { toast('Bitte den Kopplungscode der Brücke eintragen (8 Zeichen).', 'warn'); return null; }
    return { url, pair };
  };
  const test = async (b) => {
    const f = readForm();
    if (!f) return;
    b.disabled = true;
    const was = cfg.paired;
    if (f.url !== cfg.url || f.pair !== cfg.pair) { cfg.url = f.url; cfg.pair = f.pair; client = null; }
    try {
      const s = await mcp().status();
      if (!s.taby?.connected) throw new Error(`Brücke läuft, aber Taby ist nicht erreichbar: ${s.taby?.error ?? 'unbekannter Fehler'}`);
      await mcp().ensure();
      let device = '';
      try {
        const res = await callTool('device_status', {});
        const d = resultData(res);
        const ph = d && typeof d === 'object' && d.physical && typeof d.physical === 'object' ? d.physical : null;
        const c = ph ? ph.connection === 'connected' : d && typeof d === 'object' ? d.connected ?? d.online ?? d.deviceConnected ?? d.device_connected : undefined;
        const nm = ph?.deviceName ?? d?.device ?? d?.name;
        device = c === true ? `Gerät verbunden${nm ? ` (${String(nm).slice(0, 40)})` : ''}` : c === false ? 'Gerät nicht verbunden' : resultText(res).slice(0, 80);
      } catch (e) { device = `Gerätestatus: ${e.message}`; }
      cfg.paired = true;
      if (!was) cfg.on = { alerts: true, dates: true, anim: true, journal: true };
      save();
      try { await loadAnims(true); } catch { /* Animationen später */ }
      noteOk();
      st.device = `Taby ${s.taby.version ?? ''} · ${device}`.replace(/\s+·/, ' ·');
      render();
      toast(`Taby verbunden${device ? ` – ${device}` : ''}.`, 'ok');
      if (!was) { checkPortfolio(); run(syncDates); }
    } catch (e) {
      save();
      st.state = 'err'; st.msg = String(e.message); st.at = Date.now();
      render();
      const el = document.getElementById('tabyStatus');
      if (el && !cfg.paired) { el.dataset.state = 'err'; el.innerHTML = `${icon('warn')} <span><b>Test fehlgeschlagen:</b> ${esc(e.message)}</span>`; }
    } finally { b.disabled = false; }
  };
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('#tbUrl, #tbPair')) { e.preventDefault(); box.querySelector('[data-tb="test"]')?.click(); } });
  box.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.tbf) { cfg.on[t.dataset.tbf] = t.checked; save(); }
    else if (t.dataset.tba) { cfg.map[t.dataset.tba] = t.value; save(); }
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tb]');
    if (!b) return;
    const a = b.dataset.tb;
    if (a === 'test') test(b);
    else if (a === 'unpair') { cfg = { ...blank(), url: cfg.url }; client = null; save(); st.state = 'idle'; render(); toast('Taby entkoppelt – es wird nichts mehr gesendet.', 'ok'); }
    else if (a === 'copy') { const ok = await copyText(COPY[b.dataset.k]?.() ?? ''); toast(ok ? 'Befehl kopiert.' : 'Kopieren nicht möglich – bitte markieren und von Hand kopieren.', ok ? 'ok' : 'warn'); }
    else if (a === 'anims') { b.disabled = true; await run(() => loadAnims(true)); render(); }
    else if (a === 'tryAnim') { b.disabled = true; await run(() => play('fill', { force: true })); b.disabled = false; }
  });
  render();
}
