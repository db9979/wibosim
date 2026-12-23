// Browser-Smoketest (Team Wache): startet einen eigenen Server mit frischen Testdaten im Turbo-Modus, registriert einen
// Spieler, öffnet alle Hauptansichten auf Desktop (1440 px) und iPhone-Größe samt einer Wochenendausgabe der Zeitung,
// prüft die Seite „Termine & Briefing“ (alle Karten da, Filter der Agenda bedienbar, kein Querscrollen, am Handy Tippziele ≥ 32 px),
// bewertet je Gerät einen Offline-Text der Zeitung mit dem Daumen (am Handy angetippt, Größe und Lage geprüft), gibt eine Order über das Orderticket auf,
// prüft die Handelsseite je Detail-Reiter (kein Querscrollen, am Handy Tippziele ≥ 32 px),
// nach der Order das Depot (Kopf, Positionen, Orders, Journal, kein Querscrollen, am Handy Karten statt Tabelle und Tippziele ≥ 32 px),
// die Politik-Seite je Reiter (Kennzahlen-Kopf, kein Querscrollen, am Handy Tippziele ≥ 32 px), die Battles-Seite
// (Kennzahlen-Kopf, Karten, kein Querscrollen, am Handy Tippziele ≥ 32 px), Aufgaben & Ligen (auch die Reiter Stufen und Karriere, alles aufgeklappt), Posteingang,
// Nachrichten, Hilfe und „Heute kompakt“ (kein Querscrollen, am Handy Tippziele ≥ 32 px), „Meine Firma“ ohne und mit
// Firma (Gründung, Kopf, Bereiche; kein Querscrollen, am Handy Tippziele ≥ 32 px), die Feier-Einblendung samt „Animationen reduzieren“, die Datengrafiken (Marktkarte in Handel
// und Mein Tag, Halbrund in Politik, Ring und Verlauf im Depot: gezeichnet, nicht breiter als der Bildschirm, am Handy
// antippbare Teile ≥ 32 px), Marktliste, Wertpapierseite und Orderbuch mit Positionen im Battle-Depot (Seite bleibt bedienbar,
// sonst Stapel des hängenden Skripts in der Meldung), die
// Grafik (Symbole in der Navigation statt bunter Bilder, Seitenwechsel ohne Animation bei „Bewegung reduzieren“, Kursrichtung mit
// Pfeil oder Vorzeichen, Kontrast in Kopf und Navigation nach WCAG AA, Infomonitor-Vorschau im Vollbild) und öffnet die
// Admin-Bereiche (je Bereich und Unter-Reiter Statuskopf, kein Querscrollen, am Handy Tippziele ≥ 32 px), dazu den Hinweis auf
// Vorschläge vom reMarkable (Testhaken: Symbol im Kopf, Einblendung, Seitenleiste, Bestätigen, Escape). Jeder Seitenfehler (pageerror) und jede
// Konsolen-Fehlermeldung lässt den Test scheitern (Exit-Code 1).
//
//   node scripts/smoke.mjs [--shots ordner] [--only desk|phone] [--keep]
//
// Braucht Playwright mit Chromium (Entwicklungswerkzeug, nicht Teil der Abhängigkeiten). In der CI installiert der Job
// „smoke“ beides (.github/workflows/ci.yml). Der Server läuft auf einem freien Port in einem temporären Datenordner und
// wird am Ende beendet; der laufende Spielserver wird nicht berührt.
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { values: a } = parseArgs({ options: {
  shots: { type: 'string', default: '' }, only: { type: 'string', default: '' }, keep: { type: 'boolean', default: false },
  timeout: { type: 'string', default: '420' },
} });

let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch {
  try { pw = await import('playwright'); } catch { console.error('Playwright fehlt (npm i --no-save playwright && npx playwright install chromium).'); process.exit(2); }
}
const { chromium, devices } = pw;

const T0 = Date.now();
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GAME_VIEWS = ['heute', 'markt', 'handeln', 'depot', 'termine', 'parlament', 'battles', 'clans', 'gruender', 'fortschritt', 'community', 'post', 'news', 'hilfe', 'mehr'];
const ADMIN_SECS = ['overview', 'settings', 'players', 'control', 'moderation', 'bots', 'ki', 'bild', 'werkstatt', 'bugs', 'data', 'log'];
// Unter-Reiter, die der Admin-Schritt zusätzlich auf Querscrollen und Tippziele prüft
const ADMIN_SUBS = { control: ['events', 'econ', 'rivals', 'tours', 'marks', 'firms', 'reset'], log: ['backup', 'ops', 'audit'] };
const DEVS = [['desk', { viewport: { width: 1440, height: 900 } }], ['phone', { ...devices['iPhone 13'] }]].filter(([k]) => !a.only || a.only === k);
// Meldungen, die nichts mit dem Spiel zu tun haben (Testserver ohne Internet)
const IGNORE = [/favicon/i];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => console.log(`[smoke ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s] ${s}`);
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });

const port = await freePort();
const BASE = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-smoke-'));
const srvLog = path.join(dataDir, 'server.log');
const out = fs.openSync(srvLog, 'a');
// BOT_DETECT=off: der ferngesteuerte Browser würde sonst (richtig) als Automatisierung erkannt
const srvEnv = { ...process.env, PORT: String(port), DATA_DIR: dataDir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'smoketest', BOT_DETECT: 'off',
  NEWS_FEEDS: `${BASE}/keine-feeds`, UPDATE_CHECK: 'off', ENERGY: 'off', LLM_URL: '' };
// Vorab eine Wochenendausgabe der Zeitung ablegen (im Turbo erscheinen sonst nur Abendausgaben), damit der Schritt
// „Zeitung“ unten auch die Rubriken der Ausgaben nach Kalender zeichnet
const seed = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `
  const { Store } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'src', 'store.js')).href)});
  const { Game } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'src', 'game.js')).href)});
  const g = new Game({ store: new Store(process.env.DATA_DIR) });
  console.log(g.press.publish({ kind: 'wochenende' }).id);
  g.flush(true);
  setTimeout(() => process.exit(0), 300);`], { env: srvEnv, encoding: 'utf8', timeout: 60_000 });
const paperId = seed.status === 0 ? seed.stdout.trim().split('\n').at(-1) : '';
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'src', 'index.js')], { env: srvEnv, stdio: ['ignore', out, out] });
let failed = false;
const errors = [];
const finish = async (code) => {
  try { srv.kill('SIGTERM'); } catch { /* schon beendet */ }
  await Promise.race([new Promise((r) => srv.once('exit', r)), sleep(3000)]);
  if (code && fs.existsSync(srvLog)) console.log(`--- Server-Protokoll (Ende) ---\n${fs.readFileSync(srvLog, 'utf8').split('\n').slice(-40).join('\n')}`);
  if (!a.keep) fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(code);
};
const deadline = setTimeout(() => { console.error(`Zeitlimit von ${a.timeout} s überschritten`); finish(1); }, Number(a.timeout) * 1000);
deadline.unref();
process.on('SIGINT', () => finish(130));

try {
  // ---------------------------------------------------------------- Server und Spieler
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${BASE}/healthz`)).ok) break; } catch { /* startet noch */ }
    if (i > 300) throw new Error('Server startet nicht');
    await sleep(100);
  }
  log(`Server läuft auf Port ${port}`);
  const post = async (url, body, token) => {
    const r = await fetch(BASE + url, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${url}: ${j.error ?? r.status}`);
    return j;
  };
  const { token } = await post('/api/register', { name: 'Smoketest', password: 'smoketest123', email: '' });
  await post('/api/action/claimAdmin', { code: 'smoketest' }, token);
  log('Spieler registriert und als Admin eingerichtet');

  const browser = await chromium.launch();
  for (const [dk, dopt] of DEVS) {
    const ctx = await browser.newContext({ ...dopt });
    await ctx.addInitScript((t) => { localStorage.setItem('wibo.token', t); localStorage.setItem('wibo.visited', '1'); localStorage.setItem('wibo.simpleChosen', '1'); }, token);
    const page = await ctx.newPage();
    let where = `${dk}/start`;
    page.on('pageerror', (e) => errors.push(`[${where}] Seitenfehler: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.some((re) => re.test(m.text()))) errors.push(`[${where}] Konsole: ${m.text().slice(0, 300)}`); });
    const shot = async (name) => { if (a.shots) { fs.mkdirSync(a.shots, { recursive: true }); await page.screenshot({ path: path.join(a.shots, `${dk}-${name}.png`) }).catch(() => {}); } };
    const clean = () => page.evaluate(() => document.querySelectorAll('.modal-bg, .tour, #splash, .cel-wrap').forEach((m) => m.remove())).catch(() => {});

    await page.goto(`${BASE}/`);
    await page.waitForSelector('[data-act="view"]', { state: 'attached', timeout: 15_000 });
    await page.waitForFunction(() => !!document.getElementById('hEquity') && document.getElementById('hEquity').textContent.trim() !== '–', null, { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(500);
    await clean();
    // ---------------------------------------------------------------- Hauptansichten
    let opened = 0;
    for (const v of GAME_VIEWS) {
      where = `${dk}/${v}`;
      const ok = await page.evaluate((v) => {
        const b = [...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`);
        if (b) b.click();
        return !!b;
      }, v);
      if (!ok) continue;
      await page.waitForTimeout(500);
      await clean();
      const shown = await page.evaluate((v) => { const s = document.getElementById(`v-${v}`); return !s || !s.hidden; }, v);
      if (!shown) errors.push(`[${where}] Ansicht wird nicht angezeigt`);
      opened++;
      await shot(v);
    }
    log(`${dk}: ${opened} Ansichten geöffnet`);
    if (opened < 8) errors.push(`[${dk}] nur ${opened} Ansichten gefunden`);

    // ---------------------------------------------------------------- Zeitung: Wochenendausgabe aus dem Archiv
    where = `${dk}/zeitung`;
    if (!paperId) errors.push(`[${where}] Wochenendausgabe ließ sich nicht anlegen: ${(seed.stderr || seed.error?.message || '').slice(-300)}`);
    else {
      await page.evaluate(() => {
        ([...document.querySelectorAll('[data-act="view"][data-view="news"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="news"]'))?.click();
      });
      await page.waitForTimeout(300);
      await page.evaluate(() => document.querySelector('[data-act="newsTab"][data-tab="paper"]')?.click());
      const sel = `.pr-archive [data-act="paperIssue"][data-id="${paperId}"]`;
      const ok = await page.waitForSelector(sel, { state: 'attached', timeout: 10_000 }).then(() => true).catch(() => false);
      if (!ok) errors.push(`[${where}] Wochenendausgabe ${paperId} fehlt im Archiv`);
      else {
        await page.evaluate((sel) => document.querySelector(sel).click(), sel);
        const shown = await page.waitForSelector('.pr-paper.pr-ed-wochenende .pr-ed', { timeout: 10_000 }).then((h) => h.textContent()).catch(() => '');
        if (shown.trim() !== 'Wochenendausgabe') errors.push(`[${where}] Wochenendausgabe wird nicht angezeigt`);
        else log(`${dk}: Zeitung – Wochenendausgabe geöffnet`);
        // Daumen an den Offline-Texten der Ausgabe: Die Ausgabe entstand vor dem Serverstart, ihre Spuren kommen aus dem
        // Spielstand (werkstatt.js). Je Gerät einen noch nicht bewerteten Text mit einem echten Klick (am Handy: Tippen)
        // bewerten; der Daumen muss sichtbar sein, groß genug zum Tippen (am Handy ≥ 32 px) und darf keinen Text verdecken.
        const thumbs = await page.evaluate(() => document.querySelectorAll('.pr-paper .trate [data-act="offRate"]').length);
        if (!thumbs) errors.push(`[${where}] keine Daumen an den Offline-Texten der Zeitung`);
        else {
          // Desktop und Handy sind derselbe Spieler: jedes Gerät nimmt einen anderen Text (eine Stimme je Text)
          const boxes = page.locator('.pr-paper .trate:has([data-act="offRate"])');
          const box = dk === 'phone' ? boxes.last() : boxes.first();
          await box.scrollIntoViewIfNeeded().catch(() => {});
          const geo = await box.evaluate((el) => {
            const bs = [...el.querySelectorAll('[data-act="offRate"]')].map((b) => b.getBoundingClientRect());
            const vis = bs.every((r) => r.width > 0 && r.height > 0) && getComputedStyle(el).visibility !== 'hidden';
            // verdeckt der Daumen Text? Mitte jedes Knopfs muss den Knopf selbst treffen, und kein Textzeichen des
            // Absatzes darf unter einem Knopf liegen
            const oben = bs.every((r) => { const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x?.closest('.trate'); });
            const p = el.parentElement, rg = document.createRange(), ueber = [];
            const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (el.contains(n) || !n.textContent.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
            for (let n = walk.nextNode(); n; n = walk.nextNode()) {
              rg.selectNodeContents(n);
              for (const t of rg.getClientRects()) for (const r of bs) if (t.left < r.right - 1 && t.right > r.left + 1 && t.top < r.bottom - 1 && t.bottom > r.top + 1) ueber.push(n.textContent.trim().slice(0, 30));
            }
            return { vis, oben, ueber, w: Math.min(...bs.map((r) => r.width)), h: Math.min(...bs.map((r) => r.height)) };
          });
          const minPx = dk === 'phone' ? 32 : 0;
          if (!geo.vis) errors.push(`[${where}] Daumen der Zeitung nicht sichtbar`);
          else if (geo.w < minPx || geo.h < minPx) errors.push(`[${where}] Daumen der Zeitung zu klein zum Tippen (${geo.w.toFixed(0)}×${geo.h.toFixed(0)} px, nötig ${minPx} px)`);
          if (!geo.oben) errors.push(`[${where}] Daumen der Zeitung ist verdeckt`);
          if (geo.ueber.length) errors.push(`[${where}] Daumen der Zeitung liegt über Text: ${geo.ueber.slice(0, 2).join(' / ')}`);
          const rid = await box.getAttribute('data-rid');
          const antwort = page.waitForResponse((r) => r.url().endsWith('/api/texte/bewertung') && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null);
          const knopf = box.locator('[data-act="offRate"]').first();
          if (dk === 'phone') await knopf.tap({ timeout: 5000 }).catch((e) => errors.push(`[${where}] Daumen lässt sich nicht antippen: ${e.message.split('\n')[0]}`));
          else await knopf.click({ timeout: 5000 }).catch((e) => errors.push(`[${where}] Daumen lässt sich nicht anklicken: ${e.message.split('\n')[0]}`));
          const r = await antwort;
          const thanks = r?.ok() && await page.waitForFunction((rid) => document.querySelector(`.pr-paper .trate[data-rid="${CSS.escape(rid)}"]`)?.textContent.includes('Danke'), rid, { timeout: 8000 }).then(() => true).catch(() => false);
          if (!r) errors.push(`[${where}] Daumen schickt keine Bewertung (POST /api/texte/bewertung)`);
          else if (!r.ok()) errors.push(`[${where}] Bewertung eines Zeitungstextes abgelehnt: ${r.status()} ${(await r.text().catch(() => '')).slice(0, 200)}`);
          else if (!thanks) errors.push(`[${where}] Bewertung eines Zeitungstextes ging nicht durch`);
          else log(`${dk}: Zeitung – ${thumbs / 2} Texte mit Daumen (${geo.w.toFixed(0)}×${geo.h.toFixed(0)} px), einer bewertet`);
        }
        await clean();
        await shot('zeitung');
      }
    }

    // ---------------------------------------------------------------- Termine & Briefing: Aufbau, Querscrollen, Tippziele
    where = `${dk}/termine`;
    await page.evaluate(() => {
      ([...document.querySelectorAll('[data-act="view"][data-view="termine"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="termine"]'))?.click();
    });
    const tmOk = await page.waitForSelector('#calCard .tm-filter', { timeout: 10_000 }).then(() => true).catch(() => false);
    if (!tmOk) errors.push(`[${where}] Agenda der Termine-Seite wird nicht gezeichnet`);
    else {
      await clean();
      // Filter „Firmen“ und Sprungmarke „Agenda“ bedienen (Klick, am Handy Tippen)
      const tapOrClick = (loc) => (dk === 'phone' ? loc.tap({ timeout: 5000 }) : loc.click({ timeout: 5000 }));
      await tapOrClick(page.locator('#calCard [data-act="calF"][data-f="firm"]')).catch((e) => errors.push(`[${where}] Filter nicht bedienbar: ${e.message.split('\n')[0]}`));
      const pressed = await page.waitForFunction(() => document.querySelector('#calCard [data-act="calF"][data-f="firm"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).then(() => true).catch(() => false);
      if (!pressed) errors.push(`[${where}] Filter „Firmen“ greift nicht`);
      await page.evaluate(() => document.querySelector('#calCard [data-act="calF"][data-f="all"]')?.click());
      const geo = await page.evaluate((phone) => {
        const W = document.documentElement.clientWidth;
        const cards = ['briefCard', 'calCard', 'tipCard', 'agmCard', 'ipoCard'].filter((id) => !document.getElementById(id));
        const wide = [];
        for (const el of document.querySelectorAll('#v-termine *')) {
          if (el.closest('.scroll-x, .tm-jump, .tm-filter, .ill svg, .wfx, .wmv, .wst')) continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        const small = [];
        if (phone) {
          for (const el of document.querySelectorAll('#v-termine :is(.tm-jump .chip, .tm-filter button, summary, .btn, .tip-opt, .seg button)')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.height < 32) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
          }
        }
        return { cards, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), sw: document.documentElement.scrollWidth, W, rows: document.querySelectorAll('#calCard .tm-row').length };
      }, dk === 'phone');
      if (geo.cards.length) errors.push(`[${where}] Karten fehlen: ${geo.cards.join(', ')}`);
      if (geo.sw > geo.W + 1 || geo.wide.length) errors.push(`[${where}] Seite breiter als der Bildschirm (${geo.sw} > ${geo.W} px): ${geo.wide.join(', ')}`);
      if (geo.small.length) errors.push(`[${where}] Tippziele unter 32 px: ${geo.small.join(' · ')}`);
      await tapOrClick(page.locator('.tm-jump [data-act="tmJump"][data-to="ipoCard"]')).catch((e) => errors.push(`[${where}] Sprungmarke nicht bedienbar: ${e.message.split('\n')[0]}`));
      log(`${dk}: Termine – ${geo.rows} Terminzeilen, ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      await shot('termine-agenda');
    }

    // ---------------------------------------------------------------- Order über das Orderticket
    where = `${dk}/order`;
    await page.evaluate(() => {
      const vis = (v) => [...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null);
      (vis('handeln') ?? vis('markt'))?.click();   // Handy: „Handeln“ in der unteren Leiste, Desktop: „Handel“
    });
    await page.waitForSelector('#ticket #oSubmit', { state: 'attached', timeout: 10_000 });
    await page.waitForTimeout(800);
    await clean();
    await page.evaluate(() => { for (const t of document.querySelectorAll('#toasts .toast')) t.dataset.smokeOld = '1'; });
    await page.evaluate(() => {
      const t = document.getElementById('oType');
      if (t && [...t.options].some((o) => o.value === 'limit')) { t.value = 'limit'; t.dispatchEvent(new Event('change', { bubbles: true })); }
      const q = document.getElementById('oQty'); q.value = '1'; q.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    // am Handy steckt das Ticket hinter der Leiste „Kaufen / Verkaufen“
    if (!(await page.locator('#oSubmit').isVisible())) {
      await page.locator('[data-act="quickSide"][data-side="buy"]').click();
      await page.waitForTimeout(500);
      await page.evaluate(() => { const q = document.getElementById('oQty'); q.value = '1'; q.dispatchEvent(new Event('input', { bubbles: true })); });
    }
    await page.locator('#oSubmit').click({ timeout: 10_000 });
    const res = await page.waitForFunction(() => {
      const ts = [...document.querySelectorAll('#toasts .toast:not([data-smoke-old])')];
      // Rückmeldung des Orderickets (Titel) oder Ausführungsmeldung; andere Hinweise (Einstieg, Erfolge) zählen nicht
      const hit = ts.find((t) => t.classList.contains('fill-toast') || /^(Order|Limit-Order|Bedingte Order|Teilweise)/.test(t.querySelector('b')?.textContent ?? ''));
      return hit ? { err: hit.classList.contains('err'), text: hit.textContent.trim().slice(0, 200) } : null;
    }, null, { timeout: 10_000, polling: 100 }).then((h) => h.jsonValue()).catch(() => null);
    if (!res) errors.push(`[${where}] keine Rückmeldung auf die Order`);
    else if (res.err) errors.push(`[${where}] Order abgelehnt: ${res.text}`);
    else log(`${dk}: Order aufgegeben – ${res.text.replace(/\s+/g, ' ').slice(0, 90)}`);
    await shot('order');

    // ---------------------------------------------------------------- Handel: Querscrollen und Tippziele je Detail-Reiter
    where = `${dk}/handel`;
    await clean();
    const trGeo = [];
    for (const tab of ['company', 'lending', 'holders', 'news', 'comments', 'derivs']) {
      await page.evaluate((t) => document.querySelector(`#sTabs [data-stab="${t}"]`)?.click(), tab);
      await page.waitForTimeout(600);
      if (tab === 'derivs') { await page.evaluate(() => document.querySelector('#sTabBody [data-act="dReveal"]')?.click()); await page.waitForTimeout(800); }
      trGeo.push([tab, await page.evaluate((phone) => {
        const W = document.documentElement.clientWidth;
        const wide = [];
        for (const el of document.querySelectorAll('#v-trade *')) {
          if (el.closest('.kv-row, .scroll-x, .cc-ind-pop') || el.offsetParent === null || (el.closest('svg') && el.tagName.toLowerCase() !== 'svg')) continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        const small = [];
        if (phone) {
          // Bedienelemente außerhalb von Fließtext (Links in Sätzen zählen nicht)
          for (const el of document.querySelectorAll('#v-trade :is(summary, .btn, .seg button, [role=tab], select, .px-btn, .td-more, .grp-btn, .wl-btn, .help-q, .d-open, .th-sort, label.switch, .idx-chip, .idx-more)')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.height < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
          }
        }
        return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5) };
      }, dk === 'phone')]);
    }
    for (const [tab, g] of trGeo) {
      if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${where}/${tab}] Seite breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
      if (g.small.length) errors.push(`[${where}/${tab}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
    }
    await page.evaluate(() => document.querySelector('#sTabs [data-stab="company"]')?.click());
    log(`${dk}: Handel – ${trGeo.length} Reiter ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);

    // ---------------------------------------------------------------- Depot: Aufbau, Querscrollen, Tippziele (nach der Order: Position oder offene Order)
    where = `${dk}/depot`;
    await page.evaluate(() => {
      ([...document.querySelectorAll('[data-act="view"][data-view="depot"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="depot"]'))?.click();
    });
    const dpOk = await page.waitForSelector('#dpHead .dp-eq', { timeout: 10_000 }).then(() => true).catch(() => false);
    if (!dpOk) errors.push(`[${where}] Depot wird nicht gezeichnet`);
    else {
      await page.waitForTimeout(600);
      await clean();
      const geo = await page.evaluate((phone) => {
        const W = document.documentElement.clientWidth;
        const cards = ['dpHead', 'dpPositions', 'dpOrders'].filter((id) => !document.getElementById(id));
        const wide = [];
        for (const el of document.querySelectorAll('#v-depot *')) {
          if (el.closest('table, .dp-sort')) continue;   // breite Tabellen liegen in .scroll-x, am Handy ausgeblendet
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        const small = [];
        if (phone) {
          for (const el of document.querySelectorAll('#v-depot :is(.btn, summary, .seg button, .td-more, .sym-btn)')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.height < 32) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
          }
        }
        const tableShown = [...document.querySelectorAll('#v-depot table.dp-ptable')].some((t) => t.offsetParent !== null);
        return { cards, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), sw: document.documentElement.scrollWidth, W, tableShown,
          pos: document.querySelectorAll('#dpPositions .dp-pc').length, ord: document.querySelectorAll('#dpOrders .dp-or').length };
      }, dk === 'phone');
      if (geo.cards.length) errors.push(`[${where}] Bereiche fehlen: ${geo.cards.join(', ')}`);
      if (geo.sw > geo.W + 1 || geo.wide.length) errors.push(`[${where}] Seite breiter als der Bildschirm (${geo.sw} > ${geo.W} px): ${geo.wide.join(', ')}`);
      if (dk === 'phone' && geo.tableShown) errors.push(`[${where}] breite Positionstabelle am Handy sichtbar (statt Karten)`);
      if (geo.small.length) errors.push(`[${where}] Tippziele unter 32 px: ${geo.small.join(' · ')}`);
      log(`${dk}: Depot – ${geo.pos} Positionen, ${geo.ord} Orders, ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      await shot('depot-check');
      // Journal: aufklappen; am Handy Karten statt Tabelle, nichts scrollt seitlich (weder die Seite noch die Karte selbst)
      await page.evaluate(() => document.querySelector('#v-depot [data-act="journal"]')?.click());
      const jOk = await page.waitForFunction(() => { const b = document.getElementById('journalBody'); return b && !/Lade Journal/.test(b.textContent) && b.querySelector('.dp-jkpis'); }, null, { timeout: 10_000 }).then(() => true).catch(() => false);
      if (!jOk) errors.push(`[${where}] Journal lädt nicht`);
      else {
        await page.waitForTimeout(300);
        await clean();
        const jg = await page.evaluate(() => {
          const card = document.querySelector('#v-depot .dp-journal');
          const cr = card.getBoundingClientRect();
          const over = [];
          for (const el of card.querySelectorAll('*')) {
            if (el.offsetParent === null) continue;
            const r = el.getBoundingClientRect();
            if (r.width && (r.right > cr.right + 1 || r.left < cr.left - 1)) over.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
            if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) over.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} (scrollt ${el.scrollWidth} > ${el.clientWidth})`);
          }
          const vis = (sel) => [...card.querySelectorAll(sel)].some((x) => x.offsetParent !== null);
          return { over: [...new Set(over)].slice(0, 5), rows: card.querySelectorAll('.dp-jc').length, table: vis('.dp-jtable table'), list: vis('.dp-jlist'),
            sw: document.documentElement.scrollWidth, W: document.documentElement.clientWidth };
        });
        if (dk === 'phone' && (jg.over.length || jg.sw > jg.W + 1)) errors.push(`[${where}] Journal scrollt seitlich: ${jg.over.join(', ') || `${jg.sw} > ${jg.W} px`}`);
        if (dk === 'phone' && jg.table) errors.push(`[${where}] Journal: breite Tabelle am Handy sichtbar (statt Karten)`);
        if (dk === 'phone' && jg.rows && !jg.list) errors.push(`[${where}] Journal: Karten am Handy unsichtbar`);
        if (dk === 'desk' && jg.rows && (jg.list || !jg.table)) errors.push(`[${where}] Journal: am Desktop Tabelle erwartet`);
        log(`${dk}: Journal – ${jg.rows} Einträge${dk === 'phone' ? ' als Karten, ohne Querscrollen' : ' als Tabelle'}`);
        await clean();
        await page.evaluate(() => document.querySelector('#v-depot .dp-journal')?.scrollIntoView({ block: 'start' }));
        await shot('depot-journal');
      }
    }

    // ---------------------------------------------------------------- Politik: Kopf, Reiter, Querscrollen, Tippziele
    where = `${dk}/politik`;
    await page.evaluate(() => {
      ([...document.querySelectorAll('[data-act="view"][data-view="parlament"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="parlament"]'))?.click();
    });
    const plOk = await page.waitForSelector('#plHead .pl-k', { timeout: 10_000 }).then(() => true).catch(() => false);
    if (!plOk) errors.push(`[${where}] Kopf der Politik-Seite wird nicht gezeichnet`);
    else {
      const plGeo = [];
      for (const tab of ['gesetz', 'volk', 'vorlagen', 'parteien', 'haushalt']) {
        await page.evaluate((t) => document.querySelector(`#v-parlament .pol-tabs [data-tab="${t}"]`)?.click(), tab);
        await page.waitForTimeout(700);
        await clean();
        plGeo.push([tab, await page.evaluate((phone) => {
          const W = document.documentElement.clientWidth;
          const wide = [];
          for (const el of document.querySelectorAll('#v-parlament *')) {
            // .map-frame schneidet die Karte ab (overflow: hidden): Hintergrund über den Kartenrand hinaus zählt nicht; ebenso die Bewegungsebene .wfx der Bilder
            if (el.closest('.scroll-x, .pl-head, .pol-tabs, .map-frame, .wfx, .wmv, .wst') || el.offsetParent === null || (el.closest('svg') && el.tagName.toLowerCase() !== 'svg')) continue;
            const r = el.getBoundingClientRect();
            if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
          }
          const small = [];
          if (phone) {
            for (const el of document.querySelectorAll('#v-parlament :is(.pl-k, [role=tab], summary, .btn, .td-more, .help-q, .ballot-btn, select)')) {
              const r = el.getBoundingClientRect();
              if (r.width && r.height && r.height < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
            }
          }
          return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), cards: document.querySelectorAll('#v-parlament .pol-body .card').length };
        }, dk === 'phone')]);
      }
      for (const [tab, g] of plGeo) {
        if (!g.cards) errors.push(`[${where}/${tab}] Reiter zeigt keine Karten`);
        if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${where}/${tab}] Seite breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
        if (g.small.length) errors.push(`[${where}/${tab}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
      }
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="gesetz"]')?.click());
      log(`${dk}: Politik – ${plGeo.length} Reiter ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      await shot('politik');
    }

    // ---------------------------------------------------------------- Battles: Kopf, Karten, Querscrollen, Tippziele
    where = `${dk}/battles`;
    await page.evaluate(() => {
      ([...document.querySelectorAll('[data-act="view"][data-view="battles"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="battles"]'))?.click();
    });
    const btOk = await page.waitForSelector('#btHead .bt-k', { timeout: 10_000 }).then(() => true).catch(() => false);
    if (!btOk) errors.push(`[${where}] Kopf der Battles-Seite wird nicht gezeichnet`);
    else {
      await page.waitForTimeout(1200);
      await clean();
      const g = await page.evaluate((phone) => {
        const W = document.documentElement.clientWidth;
        const wide = [];
        for (const el of document.querySelectorAll('#v-battles *')) {
          if (el.closest('.scroll-x, .bracket') || el.offsetParent === null || (el.closest('svg') && el.tagName.toLowerCase() !== 'svg')) continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        const small = [];
        if (phone) {
          for (const el of document.querySelectorAll('#v-battles :is(.bt-k, summary, .btn, .td-more, .help-q, select)')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.height < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
          }
        }
        const cards = ['btTourCard', 'btLiveCard', 'btEvtCard'].filter((id) => document.getElementById(id)?.offsetParent).length;
        return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), cards, forms: !!document.querySelector('#v-battles #challengeForm, #v-battles #btActive:not([hidden])') };
      }, dk === 'phone');
      if (g.cards < 3) errors.push(`[${where}] nur ${g.cards} von 3 Karten (Turniere, Live, Sonderereignisse) sichtbar`);
      if (!g.forms) errors.push(`[${where}] weder Formular „Herausfordern“ noch laufendes Battle sichtbar`);
      if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${where}] Seite breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
      if (g.small.length) errors.push(`[${where}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
      log(`${dk}: Battles – Kopf und ${g.cards} Karten, ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      await shot('battles-check');
    }

    // ---------------------------------------------------------------- Aufgaben & Ligen, Posteingang, Nachrichten, Hilfe, Heute kompakt: Querscrollen, Tippziele
    {
      const PAGES = [['fortschritt', 'quests', '#v-fortschritt .pg-head'], ['fortschritt', 'achievements', '#v-fortschritt .pg-ach-sec'], ['post', null, '#v-post .ib-cols'],
        ['news', null, '#v-news [role="tabpanel"]'], ['hilfe', null, '#v-hilfe .book-main'], ['kompakt', null, '#v-kompakt .kp']];
      let okN = 0;
      for (const [v, tab, sel] of PAGES) {
        where = `${dk}/${v}${tab ? `/${tab}` : ''}`;
        await page.evaluate((v) => {
          let b = [...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`);
          if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.act = 'view'; b.dataset.view = v; b.hidden = true; document.body.append(b); }
          b.click();
        }, v);
        if (tab) { await page.waitForTimeout(300); await page.evaluate((t) => document.querySelector(`#v-fortschritt [data-act="progTab"][data-tab="${t}"]`)?.click(), tab); }
        const ok = await page.waitForSelector(sel, { timeout: 10_000 }).then(() => true).catch(() => false);
        if (!ok) { errors.push(`[${where}] Seite wird nicht gezeichnet (${sel})`); continue; }
        await page.waitForTimeout(600);
        await clean();
        const g = await page.evaluate(([v, phone]) => {
          const W = document.documentElement.clientWidth;
          const wide = [];
          for (const el of document.querySelectorAll(`#v-${v} *`)) {
            if (el.closest('.scroll-x, .nw-filter, .ib-folders, .tabs, .pg-head, .ill svg, .wfx, .wmv, .wst') || el.offsetParent === null || (el.closest('svg') && el.tagName.toLowerCase() !== 'svg')) continue; // Bildinhalt schneidet das SVG selbst ab
            const r = el.getBoundingClientRect();
            if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
          }
          const small = [];
          if (phone) {
            for (const el of document.querySelectorAll(`#v-${v} :is(summary, .btn, [role=tab], .td-more, .pg-k, .nw-f, .ib-f, .ib-star, .ib-chk, .hl-tocbtn, .toc-item, .help-q, .kp-row)`)) {
              const r = el.getBoundingClientRect();
              if (r.width && r.height && r.height < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
            }
          }
          return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5) };
        }, [v, dk === 'phone']);
        if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${where}] Seite breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
        if (g.small.length) errors.push(`[${where}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
        okN++;
        await shot(`rest-${v}${tab ? `-${tab}` : ''}`);
      }
      log(`${dk}: Aufgaben, Posteingang, Nachrichten, Hilfe, Heute kompakt – ${okN} Seiten ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
    }

    // ---------------------------------------------------------------- Clans & Fonds und Community: Kopf, Karten, Querscrollen, Tippziele
    // Zuerst ohne Clan (Gründen, Rangliste, Suche; am Handy hat der Spieler schon den Clan vom Desktop), dann mit eigenem
    // Clan samt Fonds (über die API angelegt)
    for (const step of ['ohne', 'mit', 'community']) {
      where = `${dk}/${step === 'community' ? 'community' : `clans-${step}`}`;
      if (step === 'mit') {
        await post('/api/action/unlOptOut', { confirm: true }, token).catch(() => {});
        await post('/api/action/clanCreate', { name: 'Smoke Kapital', tag: 'SMK', open: true }, token).catch(() => {});
        await post('/api/action/fundOpen', {}, token).catch(() => {});
        await post('/api/action/fundInvest', { amount: 1000 }, token).catch(() => {});
        // Abstimmung im Clan-Fonds: Mandatswechsel beantragen (bleibt offen, bis abgestimmt ist; am Handy läuft sie schon)
        await post('/api/action/fundVoteStart', { type: 'mandate', mandate: 'dividende' }, token).catch(() => {});
      }
      const v = step === 'community' ? 'community' : 'clans';
      await page.evaluate((v) => {
        ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click();
      }, v);
      const sel = step === 'community' ? '#v-community .cm-head .cm-k' : step === 'mit' ? '#clFundCard .cl-fk' : '#clHead .cl-k';
      if (step === 'mit') await page.evaluate(() => document.querySelector('[data-act="view"][data-view="clans"]')?.click());
      const ok = await page.waitForSelector(sel, { timeout: 12_000 }).then(() => true).catch(() => false);
      if (!ok) { errors.push(`[${where}] Seite wird nicht gezeichnet (${sel})`); continue; }
      await page.waitForTimeout(600);
      await clean();
      const geo = await page.evaluate(({ v, phone, step }) => {
        const W = document.documentElement.clientWidth;
        const need = { ohne: ['clHead', 'clFindCard', 'clRanking', document.getElementById('clClubCard') ? 'clClubCard' : 'clanCreateForm'], mit: ['clHead', 'clClubCard', 'clFundCard', 'clWallCard', 'clVotes'], community: ['cmFriends', 'cmInbox', 'ppFindForm'] }[step];
        const cards = need.filter((id) => !document.getElementById(id) || document.getElementById(id).offsetParent === null);
        const wide = [];
        for (const el of document.querySelectorAll(`#v-${v} *`)) {
          if (el.offsetParent === null) continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        const small = [];
        if (phone) {
          for (const el of document.querySelectorAll(`#v-${v} :is(.btn, summary, .td-kpi, .td-more, .help-q, .sym-btn, .plink, label.check, select, input:not([type=checkbox]))`)) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.height < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
          }
        }
        return { cards, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), sw: document.documentElement.scrollWidth, W, h: document.documentElement.scrollHeight };
      }, { v, phone: dk === 'phone', step });
      if (geo.cards.length) errors.push(`[${where}] Bereiche fehlen: ${geo.cards.join(', ')}`);
      if (geo.sw > geo.W + 1 || geo.wide.length) errors.push(`[${where}] Seite breiter als der Bildschirm (${geo.sw} > ${geo.W} px): ${geo.wide.join(', ')}`);
      if (geo.small.length) errors.push(`[${where}] Tippziele unter 32 px: ${geo.small.join(' · ')}`);
      if (step === 'mit') {
        // offene Abstimmung: Frage, Balken, Gewicht und Ja/Nein; im Kopf „Als Nächstes“ mit Sprung zur Abstimmung
        const vt = await page.evaluate(() => ({
          vote: !!document.querySelector('#clVotes .cl-vote .cl-vbar'), yes: !!document.querySelector('#clVotes [data-act="fundVote"][data-choice="yes"]'),
          q: document.querySelector('#clVotes .cl-vq-t')?.textContent ?? '', next: document.querySelector('#clHead .cl-next')?.textContent ?? '',
        }));
        if (!vt.vote || !vt.yes || !/Mandat/.test(vt.q)) errors.push(`[${where}] Abstimmung im Clan-Fonds fehlt (${JSON.stringify(vt)})`);
        else if (!/Abstimmung im Clan-Fonds offen/.test(vt.next)) errors.push(`[${where}] „Als Nächstes“ zeigt die offene Abstimmung nicht: ${vt.next.slice(0, 80)}`);
      }
      log(`${dk}: ${step === 'community' ? 'Community' : `Clans ${step} Clan${step === 'mit' ? ' (mit offener Abstimmung im Fonds)' : ''}`} – ${geo.h} px hoch, ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      await shot(where.split('/')[1]);
    }

    // ---------------------------------------------------------------- Meine Firma: Gründung (ohne Firma) und Firmenseite (mit Firma), Querscrollen, Tippziele
    where = `${dk}/firma`;
    {
      // Prüft #v-gruender: nichts breiter als der Bildschirm, am Handy Tippziele ≥ 32 px
      const fmGeo = (pg) => pg.evaluate((phone) => {
        const W = document.documentElement.clientWidth, wide = [], small = [];
        for (const el of document.querySelectorAll('#v-gruender *')) {
          if (el.closest('.scroll-x, .firm-tabs, .firm-subtabs, .fd-cc-row, .wfx, .wmv, .wst') || el.offsetParent === null || (el.closest('svg') && el.tagName.toLowerCase() !== 'svg')) continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        if (phone) {
          for (const el of document.querySelectorAll('#v-gruender :is(.btn, summary, .td-more, [role=tab], .firm-tile, select, .help-q, .linkish, .plink)')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.height < 31.5 && el.offsetParent !== null) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
          }
        }
        // Überbreite ohne Fund im Bereich: Verursacher in der ganzen Seite suchen (auch ausgenommene Leisten), damit die Meldung ihn nennt
        if (!wide.length && document.documentElement.scrollWidth > W + 1) {
          const all = [];
          // nur Elemente, die nicht in einem abschneidenden oder scrollenden Behälter liegen (Laufschrift, Leisten)
          const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(p).overflowX)) return true; } return false; };
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.right > W + 1 && el.offsetParent !== null && !clipped(el)) all.push([r.right, `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}#${el.id || ''} (rechts ${Math.round(r.right)} px)`]);
          }
          all.sort((a, b) => b[0] - a[0]);
          wide.push(...all.slice(0, 5).map((x) => `außerhalb: ${x[1]}`));
        }
        return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), cards: document.querySelectorAll('#v-gruender .card, #v-gruender .ck-hero').length };
      }, dk === 'phone');
      const fmCheck = (tag, g) => {
        if (!g.cards) errors.push(`[${where}/${tag}] keine Karten`);
        if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${where}/${tag}] Seite breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
        if (g.small.length) errors.push(`[${where}/${tag}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
      };
      const openFirm = (pg) => pg.evaluate(() => {
        ([...document.querySelectorAll('[data-act="view"][data-view="gruender"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="gruender"]'))?.click();
      });
      // ohne Firma: Gründungskarte
      await openFirm(page);
      if (!await page.waitForSelector('#firmFoundCard', { timeout: 10_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Gründungskarte fehlt (Spieler ohne Firma)`);
      else { await page.waitForTimeout(400); await clean(); fmCheck('gruendung', await fmGeo(page)); await shot('firma-gruendung'); }
      // mit Firma: eigener Spieler je Gerät, vorzeitig freigegeben, gründet über die Aktion firmFound
      const fr = await post('/api/register', { name: `Firmentest${dk}`, password: 'smoketest123', email: '' });
      await post('/api/admin/action', { action: 'firmEarly', id: fr.profile.id, value: true }, token);
      const fv = (await post('/api/action/firmView', {}, fr.token)).firm;
      await post('/api/action/firmFound', { name: `Smoke ${dk === 'phone' ? 'Handy' : 'Pult'} Werke`, legal: 'AG', sector: fv.sectors?.[0]?.id ?? 'tech', hq: fv.hqs?.[0], desc: 'Wir testen die Firmenseite auf allen Bildschirmgrößen in Wiborien.', capital: fv.rules?.minCapital ?? 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } }, fr.token);
      const fctx = await browser.newContext({ ...dopt });
      await fctx.addInitScript((t) => { localStorage.setItem('wibo.token', t); localStorage.setItem('wibo.visited', '1'); localStorage.setItem('wibo.simpleChosen', '1'); }, fr.token);
      const fp = await fctx.newPage();
      fp.on('pageerror', (e) => errors.push(`[${where}] Seitenfehler: ${e.message}`));
      fp.on('console', (m) => { if (m.type() === 'error' && !IGNORE.some((re) => re.test(m.text()))) errors.push(`[${where}] Konsole: ${m.text().slice(0, 300)}`); });
      await fp.goto(`${BASE}/`);
      await fp.waitForSelector('[data-act="view"]', { state: 'attached', timeout: 15_000 });
      await fp.waitForTimeout(500);
      await fp.evaluate(() => document.querySelectorAll('.modal-bg, .tour, #splash, .cel-wrap').forEach((m) => m.remove()));
      await openFirm(fp);
      if (!await fp.waitForSelector('#firmKpis .ck-kpi', { timeout: 10_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Kopf der Firmenseite (#firmKpis) fehlt`);
      else {
        // Paket 2: alle sechs Bereiche und ihre Unterreiter aus der Leiste, je ohne Querscrollen; Seitenlängen ins Protokoll
        const goFirm = async (ar, act = 'firmGo') => {
          await fp.evaluate(([ar, act]) => { const b = document.createElement('button'); b.dataset.act = act; if (act === 'firmGo') b.dataset.area = ar; else b.dataset.tab = ar; b.hidden = true; document.body.append(b); b.click(); b.remove(); }, [ar, act]);
          await fp.waitForTimeout(400);
          await fp.evaluate(() => document.querySelectorAll('.modal-bg, .tour, #splash, .cel-wrap').forEach((m) => m.remove()));
        };
        const here = () => fp.evaluate(() => { const p = document.querySelector('#v-gruender .firm-page'); return p ? `${p.dataset.area}${p.dataset.sub ? `/${p.dataset.sub}` : ''}` : ''; });
        const areas = [];
        const navAreas = await fp.$$eval('#firmNav .firm-tabs [data-tab]', (xs) => xs.map((x) => x.dataset.tab));
        if (navAreas.length < 4 || navAreas.length > 6) errors.push(`[${where}] Bereichsleiste: ${navAreas.length} Bereiche (erwartet 4–6): ${navAreas.join(', ')}`);
        for (const t of navAreas) {
          await goFirm(t, 'firmTab');
          const subs = await fp.$$eval('#firmNav .firm-subtabs [data-tab]', (xs) => xs.map((x) => x.dataset.tab));
          if (await fp.evaluate(() => { const s = document.querySelector('#firmNav .firm-subtabs'); return !!s && !/(auto|scroll)/.test(getComputedStyle(s).overflowX); })) errors.push(`[${where}/${t}] Unterreiter-Leiste ist nicht wischbar`);
          areas.push(...(subs.length ? subs : [t]));
        }
        const heights = [];
        for (const ar of areas) {
          await goFirm(ar);
          fmCheck(ar, await fmGeo(fp));
          // auch mit allen aufgeklappten Abschnitten nichts breiter als der Bildschirm
          await fp.evaluate(() => document.querySelectorAll('#v-gruender details').forEach((d) => { d.dataset.zu = d.open ? '' : '1'; d.open = true; }));
          await fp.waitForTimeout(250);
          fmCheck(`${ar} aufgeklappt`, await fmGeo(fp));
          await fp.evaluate(() => document.querySelectorAll('#v-gruender details[data-zu="1"]').forEach((d) => { d.open = false; }));
          await fp.waitForTimeout(50);
          if (await here() !== ar) errors.push(`[${where}] Bereich ${ar} öffnet ${await here()}`);
          heights.push(`${ar} ${await fp.evaluate(() => document.documentElement.scrollHeight)}`);
          if (ar === 'uebersicht' && !await fp.evaluate(() => !!document.querySelector('#firmNext'))) errors.push(`[${where}] nächste Entscheidung (#firmNext) fehlt`);
        }
        // alte Adressen (Posteingang, Lesezeichen): führen in den neuen Bereich, die Adresszeile zeigt den neuen Pfad
        for (const [old, want, sec] of [['geld', 'finanzen/kasse'], ['team', 'personal/belegschaft'], ['kapitalmarkt', 'vorstand/aufsicht'], ['strategie/tarif', 'personal/belegschaft', 'tarif'], ['geschaeft/marke', 'geschaeft/kunden', 'marke'], ['chronik', 'berichte/quartale', 'chronik'], ['berichte', 'berichte/quartale'], ['geschaeft/partner', 'geschaeft/lage', 'partner'], ['finanzen/finanzierung', 'finanzen/kasse', 'finanzierung'], ['personal/fuehrung', 'personal/fuehrung']]) {
          await goFirm(old);
          const got = await here();
          if (got !== want) errors.push(`[${where}] alte Adresse ${old} öffnet ${got} (erwartet ${want})`);
          // der frühere Abschnitt ist aufgeklappt und im Bild
          if (sec) {
            await fp.waitForTimeout(500);
            const r = await fp.evaluate((id) => { const e = document.getElementById(id), t = e?.getBoundingClientRect(); return e ? { open: e.tagName !== 'DETAILS' || e.open, seen: t.top > -4 && t.top < innerHeight } : null; }, `fsec-${sec}`);
            if (!r?.open || !r.seen) errors.push(`[${where}] ${old}: Abschnitt ${sec} ${r ? (r.open ? 'nicht im Bild' : 'zugeklappt') : 'fehlt'}`);
          }
          const h = await fp.evaluate(() => location.hash);
          if (/#gruender\/(geld|team|kapitalmarkt|strategie|chronik)\b/.test(h)) errors.push(`[${where}] Adresse nicht umgeschrieben: ${h}`);
        }
        log(`${dk}: Seitenlängen Meine Firma (px): ${heights.join(' · ')}`);
        if (a.shots) await fp.screenshot({ path: path.join(a.shots, `${dk}-firma.png`) }).catch(() => {});
        log(`${dk}: Meine Firma – Gründung, ${navAreas.length} Bereiche und ${areas.length} Unterreiter ohne Querscrollen, alte Adressen leiten weiter${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      }
      await fctx.close();
    }
    // ---------------------------------------------------------------- Aufgaben & Ligen: Reiter „Stufen“ und „Karriere“ (gezeichnet, alles aufgeklappt ohne Querscrollen, am Handy Tippziele ≥ 32 px)
    {
      let okN = 0;
      for (const [tab, sel] of [['unlocks', '#v-fortschritt .unl-pg'], ['career', '#v-fortschritt .car-pg']]) {
        where = `${dk}/fortschritt/${tab}`;
        await page.evaluate(() => {
          const b = [...document.querySelectorAll('[data-act="view"][data-view="fortschritt"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="fortschritt"]');
          b?.click();
        });
        await page.waitForTimeout(300);
        await page.evaluate((t) => document.querySelector(`#v-fortschritt [data-act="progTab"][data-tab="${t}"]`)?.click(), tab);
        if (!await page.waitForSelector(sel, { timeout: 10_000 }).then(() => true).catch(() => false)) { errors.push(`[${where}] Reiter wird nicht gezeichnet (${sel})`); continue; }
        await page.waitForTimeout(500);
        await clean();
        const geo = await page.evaluate(([sel, phone]) => {
          const root = document.querySelector(sel);
          const W = document.documentElement.clientWidth;
          const small = [];
          if (phone) {
            for (const el of root.querySelectorAll(':is(summary, .btn, .td-more, .help-q, .linkish, .car-fr, select)')) {
              const r = el.getBoundingClientRect();
              if (el.offsetParent !== null && r.width && r.height && r.height < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
            }
          }
          // alles aufklappen (Stufen, Archiv, Erklärungen), dann auf Querscrollen prüfen
          root.querySelectorAll('details').forEach((d) => { d.open = true; });
          const wide = [];
          for (const el of root.querySelectorAll('*')) {
            if (el.offsetParent === null) continue;
            const r = el.getBoundingClientRect();
            if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
          }
          const out = { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), h: root.getBoundingClientRect().height };
          root.querySelectorAll('details').forEach((d) => { d.open = false; });
          return out;
        }, [sel, dk === 'phone']);
        if (geo.sw > geo.W + 1 || geo.wide.length) errors.push(`[${where}] Seite breiter als der Bildschirm (${geo.sw} > ${geo.W} px): ${geo.wide.join(', ')}`);
        if (geo.small.length) errors.push(`[${where}] Tippziele unter 32 px: ${geo.small.join(' · ')}`);
        if (!geo.h) errors.push(`[${where}] Reiter ist leer`);
        okN++;
        await shot(`fortschritt-${tab}`);
      }
      log(`${dk}: Stufen und Karriere – ${okN} Reiter ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
    }
    // ---------------------------------------------------------------- Menschen: Porträts, Stimmungsbarometer, Gesichter, Szene (art/people.js, art/crowd.js)
    where = `${dk}/menschen`;
    {
      await page.evaluate(() => ([...document.querySelectorAll('[data-act="view"][data-view="parlament"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="parlament"]'))?.click());
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="volk"]')?.click());
      await page.waitForSelector('#plMood .mood-gauge', { timeout: 10_000 }).catch(() => {});
      await clean();
      const pg = await page.evaluate(async () => {
        const W = document.documentElement.clientWidth;
        const out = { gauge: !!document.querySelector('#plMood .mood-gauge[role="img"][aria-label^="Stimmungsbarometer"]'), faces: document.querySelectorAll('#plMood .mood-faces svg').length,
          scene: !!document.querySelector('#plEvents .mood-scene svg[role="img"]'), wide: [] };
        for (const el of document.querySelectorAll('#v-parlament :is(.mood-panel, .mood-faces, .mood-scene, .ppl-av)')) { const r = el.getBoundingClientRect(); if (r.width && r.right > W + 1) out.wide.push(String(el.className).split(' ')[0]); }
        const m = await import('/js/art/people.js');
        for (let i = 0; i < 20; i++) m.portrait({ seed: `warm${i}`, size: 120 });   // Aufwärmen (JIT)
        const t0 = performance.now();
        const svgs = Array.from({ length: 100 }, (_, i) => m.portrait({ seed: `smoke${i}`, mood: m.MOODS[i % 5], size: i % 2 ? 160 : 36, name: `Figur ${i}` }));
        out.ms = (performance.now() - t0) / 100;
        out.big = Math.max(...svgs.map((x) => x.length));
        const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;width:200px'; box.innerHTML = svgs[1]; document.body.append(box);
        const r = box.firstElementChild.getBoundingClientRect(); out.px = [Math.round(r.width), Math.round(r.height)]; box.remove();
        return out;
      });
      if (!pg.gauge) errors.push(`[${where}] Stimmungsbarometer fehlt oder ohne Beschriftung`);
      if (pg.faces < 10) errors.push(`[${where}] Gesichter je Gruppe fehlen (${pg.faces})`);
      if (!pg.scene) errors.push(`[${where}] Szene (Protest oder Alltag) fehlt`);
      if (pg.wide.length) errors.push(`[${where}] Menschen-Grafik breiter als der Bildschirm: ${[...new Set(pg.wide)].join(', ')}`);
      if (pg.big >= 8192 || pg.ms > 3 || pg.px[0] !== 160 || pg.px[1] !== 160) errors.push(`[${where}] Porträt-Budget verletzt: ${pg.big} B, ${pg.ms.toFixed(2)} ms, ${pg.px.join('×')} px`);
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="parteien"]')?.click());
      await page.waitForTimeout(700);
      const gov = await page.evaluate(() => document.querySelectorAll('#plGov .ppl-av svg[role="img"][aria-label^="Porträt von"]').length);
      if (!gov) errors.push(`[${where}] Porträts in der Regierung fehlen`);
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="gesetz"]')?.click());
      log(`${dk}: Menschen – Barometer, ${pg.faces} Gesichter, Szene, ${gov} Porträts in der Regierung, Porträt ${pg.big} B / ${pg.ms.toFixed(2)} ms`);
      await shot('menschen');
    }
    // ---------------------------------------------------------------- Illustrationen: Nachrichtenbilder, Lesemodus, Titelseite der Zeitung
    where = `${dk}/illustrationen`;
    {
      const goView = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      // Bild steht: altes Inline-SVG oder Rasterbild der Stufe 3 (img.ill-img, fertig dekodiert, nicht leer)
      const illDrawn = (sel, timeout = 5_000) => page.waitForFunction((q) => [...document.querySelectorAll(q)].some((el) => {
        if (el.querySelector(':scope > svg')) return true;
        const im = el.querySelector(':scope > img.ill-img');
        return !!(im && im.complete && im.naturalWidth >= 160 && im.naturalHeight > 0 && Math.abs(im.naturalWidth / im.naturalHeight - 16 / 9) < 0.05);
      }), sel, { timeout }).then(() => true).catch(() => false);
      await goView('news');
      await page.waitForSelector('[data-act="newsTab"][data-tab="news"]', { state: 'attached', timeout: 5_000 }).catch(() => {});
      await page.evaluate(() => document.querySelector('[data-act="newsTab"][data-tab="news"]')?.click());
      await clean();
      const thumbs = await page.waitForSelector('.ill-thumb .ill', { state: 'attached', timeout: 10_000 }).then(() => true).catch(() => false);
      if (!thumbs) errors.push(`[${where}] keine Vorschaubilder an den Nachrichten`);
      else {
        // Bilder entstehen erst beim Sichtbarwerden (IntersectionObserver): einmal hinscrollen, dann muss ein SVG oder ein
        // fertiges Rasterbild (Stufe 3) darin stecken
        await page.evaluate(() => document.querySelector('.ill-thumb')?.scrollIntoView({ block: 'center' }));
        const drawn = await illDrawn('.ill-thumb .ill.ill-on');
        if (!drawn) errors.push(`[${where}] Vorschaubild der Nachricht wird nicht gezeichnet`);
        const lbl = await page.evaluate(() => document.querySelector('.ill-thumb .ill')?.getAttribute('aria-label') ?? '');
        if (!/^Illustration: /.test(lbl)) errors.push(`[${where}] Vorschaubild ohne deutsche Bildbeschreibung (${lbl.slice(0, 60)})`);
        const ow = await overflow();
        if (ow > 1) errors.push(`[${where}] Nachrichten mit Bildern scrollen quer (${ow} px)`);
        await page.evaluate(() => document.querySelector('.ill-thumb')?.click());
        const hero = await illDrawn('.ill-read .ill-hero .ill');
        if (!hero) errors.push(`[${where}] Lesemodus zeigt kein Titelbild`);
        // Foto-Nachbearbeitung der Stufe-3-Bilder (art/v3/foto.js): darf nicht scheitern; ohne Canvas oder wenn zu
        // langsam ist sie abgeschaltet (off), die Bilder kommen dann als einfach gerastertes SVG
        await page.waitForFunction(() => { const f = window.__wiboArt?.foto; return !f || f.n > 0 || f.off; }, null, { timeout: 8_000 }).catch(() => {});
        const fo = await page.evaluate(() => window.__wiboArt?.foto ?? null);
        if (fo?.fail) errors.push(`[${where}] Foto-Nachbearbeitung scheitert (${fo.fail}×)`);
        if (fo) log(`${dk}: Foto-Nachbearbeitung – ${fo.n} Bilder, ${fo.ms.length ? `Median ${[...fo.ms].sort((a, b) => a - b)[fo.ms.length >> 1]} ms` : 'noch keine Zeit'}${fo.off ? `, aus (${fo.off})` : ''}`);
        await clean();
      }
      // Titelseite der Zeitung: Aufmacher mit großem Bild, Nebengeschichten mit kleinen Bildern
      await page.evaluate(() => document.querySelector('[data-act="newsTab"][data-tab="paper"]')?.click());
      const front = await page.waitForSelector('.zt-front .zt-hero', { state: 'attached', timeout: 10_000 }).then(() => true).catch(() => false);
      if (!front) errors.push(`[${where}] Titelseite der Zeitung ohne Aufmacher-Bild`);
      else {
        await page.evaluate(() => document.querySelector('.zt-front')?.scrollIntoView({ block: 'start' }));
        const drawn = await illDrawn('.zt-front .zt-hero.ill-on');
        if (!drawn) errors.push(`[${where}] Aufmacher-Bild der Zeitung wird nicht gezeichnet`);
        const geo = await page.evaluate(() => { const f = document.querySelector('.zt-front'), r = f.getBoundingClientRect(); return { w: r.width, sw: f.scrollWidth, cw: f.clientWidth, secs: f.querySelectorAll('.zt-sec').length, hero: f.querySelector('.zt-hero').getBoundingClientRect().width }; });
        if (geo.sw > geo.cw + 1) errors.push(`[${where}] Titelseite läuft seitlich über (${geo.sw} > ${geo.cw} px)`);
        if (geo.hero < geo.w * 0.5) errors.push(`[${where}] Aufmacher-Bild zu schmal (${geo.hero.toFixed(0)} von ${geo.w.toFixed(0)} px)`);
        const ow = await overflow();
        if (ow > 1) errors.push(`[${where}] Zeitung mit Titelbild scrollt quer (${ow} px)`);
        log(`${dk}: Illustrationen – Nachrichtenbilder, Lesemodus und Titelseite mit ${geo.secs} Nebengeschichten`);
      }
      await shot('illustrationen');
    }
    // ---------------------------------------------------------------- Feier-Einblendung und „Animationen reduzieren“ (fx/*)
    where = `${dk}/feier`;
    {
      await page.evaluate(() => document.querySelectorAll('.modal-bg, .tour, #splash, .cel').forEach((m) => m.remove()));
      const r = await page.evaluate(async () => {
        const out = [];
        const { cheerAchievement, closeCheer, CHEER_MS } = await import('/js/fx/cheer.js');
        const { setReducedMotion } = await import('/js/fx/motion.js');
        const wait = (f, ms = 2000) => new Promise((res) => { const t0 = performance.now(); const go = () => (f() ? res(true) : performance.now() - t0 > ms ? res(false) : setTimeout(go, 40)); go(); });
        // Echte Feiern (Erfolg, Stufenaufstieg) kommen jederzeit vom Server und reihen sich vor oder zwischen die Testkarten.
        // Darum: vorher die Warteschlange leeren und danach nur die eigenen Karten (am Titel erkennbar) prüfen.
        const own = (t) => [...document.querySelectorAll('.fx-cheer')].find((e) => e.querySelector('.fx-cheer-t b')?.textContent === t);
        const foreign = new Set();
        const seen = new MutationObserver(() => { for (const e of document.querySelectorAll('.fx-cheer-t b')) if (!e.textContent.startsWith('Smoke: ')) foreign.add(e.textContent); });
        seen.observe(document.body, { subtree: true, childList: true });
        for (let i = 0; i < 10 && document.querySelector('.fx-cheer'); i++) { closeCheer(); await wait(() => !document.querySelector('.fx-cheer.out'), 800); }
        const QUEUE_MS = 8000;   // höchstens ein paar fremde Karten zu je 2,5 s davor
        setReducedMotion(false);
        const before = document.activeElement;
        cheerAchievement({ id: 'return_10', icon: 'chart-up', title: 'Smoke: Zweistellig', desc: 'Smoketest' });
        if (!await wait(() => own('Smoke: Zweistellig')?.classList.contains('in'), QUEUE_MS)) out.push('Einblendung erscheint nicht');
        const host = document.querySelector('.fx-cheer-host');
        if (host?.getAttribute('aria-live') !== 'polite' || host?.getAttribute('role') !== 'status') out.push('Einblendung ohne role/aria-live');
        if (!own('Smoke: Zweistellig')?.querySelector('svg.bdg')) out.push('Abzeichen fehlt');
        if (document.activeElement !== before) out.push('Einblendung nimmt den Fokus');
        own('Smoke: Zweistellig')?.querySelector('.fx-cheer-x')?.click();
        if (!await wait(() => !own('Smoke: Zweistellig'), 3000)) out.push('Schließen-Knopf wirkt nicht');
        // Selbstschließen: ein Vergleichs-Zeitgeber über CHEER_MS startet, sobald die eigene Karte im DOM steht (dort
        // startet auch ihr eigener Zeitgeber). Zeitgeber laufen in der Reihenfolge ihrer Fälligkeit, auch wenn die Seite
        // gerade hängt (lange Aufgaben auf einem ausgelasteten CI-Rechner) – feste Fristen in Wanduhrzeit wären dann
        // wackelig. Beim Vergleichs-Zeitgeber muss die Karte schon von selbst am Schließen (.out) oder weg sein.
        const selfClose = new Promise((res) => {
          let seenOwn = false;
          const mo = new MutationObserver(() => {
            const el = own('Smoke: Raketenstart');
            if (!el) return;
            seenOwn = true;
            mo.disconnect();
            setTimeout(() => res(!el.isConnected || el.classList.contains('out')), CHEER_MS);
          });
          mo.observe(document.body, { subtree: true, childList: true });
          setTimeout(() => { if (!seenOwn) { mo.disconnect(); res(null); } }, QUEUE_MS);
        });
        cheerAchievement({ id: 'return_50', icon: 'rocket', title: 'Smoke: Raketenstart', desc: 'Smoketest' });
        const closed = await selfClose;
        if (closed === null) out.push('zweite Einblendung erscheint nicht');
        else if (!closed) out.push(`Einblendung schließt nicht von selbst (≤ ${String(CHEER_MS / 1000).replace('.', ',')} s)`);
        if (!await wait(() => !own('Smoke: Raketenstart'), 3000)) out.push('Einblendung verschwindet nach dem Schließen nicht');
        // Zahlen: Änderung am Depotwert blitzt auf; mit „Animationen reduzieren“ nicht
        scrollTo(0, 0);   // der Block davor scrollt zur Zeitung: Zahlen blitzen nur, wenn sie sichtbar sind
        const eq = document.getElementById('hEquity');
        const bump = async (v) => { const n = [...eq.childNodes].find((x) => x.nodeType === 3 && /\d/.test(x.data)); if (n) n.data = `${v} € `; await new Promise((res) => setTimeout(res, 60)); };
        const visible = eq && eq.getBoundingClientRect().width > 0;
        if (visible) { await bump('100.000'); await bump('100.120'); if (!eq.getAnimations().length) out.push('Depotwert blitzt nicht auf'); }
        setReducedMotion(true);
        if (document.documentElement.dataset.motion !== 'reduce') out.push('data-motion fehlt');
        if (visible) { for (const an of eq.getAnimations()) an.finish(); await bump('100.300'); if (eq.getAnimations().length) out.push('Animation trotz „Animationen reduzieren“'); }
        cheerAchievement({ id: 'voter', icon: 'ballot', title: 'Smoke: Wähler', desc: 'Smoketest' });
        if (!await wait(() => own('Smoke: Wähler'), QUEUE_MS)) out.push('ruhige Einblendung erscheint nicht');
        else {
          if (!own('Smoke: Wähler').classList.contains('fx-still')) out.push('ruhige Einblendung fehlt');
          if (own('Smoke: Wähler').querySelector('.fx-cheer-glow, .fx-cheer-rays, .fx-cheer-shine')) out.push('Glanz trotz reduzierter Bewegung');
          own('Smoke: Wähler').querySelector('.fx-cheer-x')?.click();
          await wait(() => !own('Smoke: Wähler'), 1000);
        }
        seen.disconnect();
        setReducedMotion(null);
        // Schalter in den Einstellungen
        const { openSettings } = await import('/js/account.js');
        openSettings();
        const c = await wait(() => document.getElementById('sMotion')) && document.getElementById('sMotion');
        if (!c) out.push('Schalter „Animationen reduzieren“ fehlt');
        else {
          const was = c.checked;
          c.click();
          if ((document.documentElement.dataset.motion === 'reduce') !== !was || JSON.parse(localStorage.getItem('wibo.reduceMotion') ?? 'null') === null && was === matchMedia('(prefers-reduced-motion: reduce)').matches) out.push('Schalter wirkt nicht');
          c.click();
        }
        localStorage.removeItem('wibo.reduceMotion');
        setReducedMotion(null);
        return { out, foreign: [...foreign] };
      }).catch((e) => ({ out: [`Ausnahme: ${e.message}`], foreign: [] }));
      for (const x of r.out) errors.push(`[${where}] ${x}`);
      if (r.foreign.length) log(`${dk}: Feier – fremde Feiern während der Prüfung übersprungen: ${r.foreign.join(', ')}`);
      await page.evaluate(() => document.querySelectorAll('.modal-bg, .fx-cheer').forEach((m) => m.remove()));
      log(`${dk}: Feier-Einblendung (erscheint, schließt, Fokus bleibt) und „Animationen reduzieren“ geprüft`);
    }
    // ---------------------------------------------------------------- Datengrafiken (js/viz): Marktkarte, Halbrund, Depot-Ring
    // Jede Grafik wird gezeichnet, ragt nicht über den Bildschirm, und am Handy sind die antippbaren Teile ≥ 32 px.
    {
      const vzGo = (v) => page.evaluate((v) => { const bs = [...document.querySelectorAll(`button[data-act="view"][data-view="${v}"]`)]; (bs.find((x) => x.offsetParent !== null) ?? bs[0])?.click(); }, v);
      const vzGeo = (sel, tap) => page.evaluate(([sel, tap, phone]) => {
        const box = document.querySelector(sel);
        if (!box || !box.getClientRects().length) return { missing: true };
        const W = document.documentElement.clientWidth, r = box.getBoundingClientRect();
        const small = phone ? [...box.querySelectorAll(tap)].map((e) => e.getBoundingClientRect()).filter((b) => b.width && (b.width < 31.5 || b.height < 31.5)).length : 0;
        return { w: Math.round(r.width), h: Math.round(r.height), over: r.right > W + 1 || r.left < -1 || document.documentElement.scrollWidth > W + 1, small, n: box.querySelectorAll(tap).length };
      }, [sel, tap, dk === 'phone']);
      const vzCheck = (name, g, { minN = 1 } = {}) => {
        if (g.missing) { errors.push(`[${dk}/grafik/${name}] wird nicht gezeichnet`); return; }
        if (g.over) errors.push(`[${dk}/grafik/${name}] ragt über den Bildschirm`);
        if (g.n < minN) errors.push(`[${dk}/grafik/${name}] nur ${g.n} Elemente`);
        if (g.small) errors.push(`[${dk}/grafik/${name}] ${g.small} Tippziele unter 32 px`);
      };
      where = `${dk}/grafik`;
      await vzGo('markt');
      await page.waitForTimeout(400);
      await clean();
      await page.evaluate(() => document.querySelector('[data-act="vzMode"][data-mode="map"]')?.click());
      await page.waitForSelector('#vzHeat .vz-tile', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(300);
      const gHeat = await vzGeo('#vzHeat', '.vz-tile rect');
      vzCheck('marktkarte', gHeat, { minN: 5 });
      const modeBtn = await vzGeo('#marketCol .vz-mode', 'button');
      vzCheck('umschalter', modeBtn, { minN: 2 });
      await page.evaluate(() => document.querySelector('[data-act="vzMode"][data-mode="list"]')?.click());
      await vzGo('heute');
      await page.waitForSelector('#vzHeatToday .vz-tile', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(300);
      await clean();
      vzCheck('markt-heute', await vzGeo('#vzHeatToday', '.vz-tile rect'), { minN: 3 });
      await vzGo('parlament');
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="parteien"]')?.click());
      await page.waitForSelector('#plHemi .vz-hemi', { timeout: 8000 }).catch(() => {});
      await clean();
      const gHemi = await vzGeo('#plHemi', '.vz-seat');
      vzCheck('halbrund', { ...gHemi, small: 0 }, { minN: 50 });
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="gesetz"]')?.click());
      await vzGo('depot');
      await page.waitForSelector('#dpHead', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(600);
      await clean();
      const hasRing = await page.evaluate(() => !!document.querySelector('#dpHead .vz-donut'));
      if (hasRing) vzCheck('depot-ring', await vzGeo('#dpHead .vz-alloc', '.vz-alloc-sw button'), { minN: 2 });
      const hasPerf = await page.evaluate(() => !!document.querySelector('#vzPerf .vz-perf-svg'));
      if (hasPerf) vzCheck('depot-verlauf', { ...(await vzGeo('#vzPerf', '.vz-mk')), small: 0 }, { minN: 0 });
      log(`${dk}: Grafiken – Marktkarte ${gHeat.n ?? 0} Kacheln, Halbrund ${gHemi.n ?? 0} Sitze${hasRing ? ', Depot-Ring' : ''}${hasPerf ? ', Depotverlauf' : ''}`);
      await shot('grafiken');
    }
    // ---------------------------------------------------------------- Karte von Wiborien und Firmensitz: Dialog aus „Mein Tag“ (alle Ebenen, Region
    // antippen), Zoom (Knöpfe, viewBox, Taste Plus, Zurücksetzen) im Dialog und auf der Politik-Seite (Karte breit und am
    // Desktop ganz sichtbar, Übersicht der Regionen), Bild im Firmenporträt; kein Querscrollen, am Handy Tippziele ≥ 32 px
    {
      where = `${dk}/karte`;
      await clean();
      await page.evaluate(() => ([...document.querySelectorAll('[data-act="view"][data-view="heute"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="heute"]'))?.click());
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('#v-heute [data-act="wiboMapOpen"]')?.click());
      if (!await page.waitForSelector('.map-modal .map-svg', { timeout: 12_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Karte von Wiborien öffnet nicht`);
      else {
        const mapGeo = () => page.evaluate((phone) => {
          const W = document.documentElement.clientWidth, wide = [], small = [];
          for (const el of document.querySelectorAll('.map-modal *')) {
            if ((el.closest('svg') && el.tagName.toLowerCase() !== 'svg') || el.closest('.map-wxl')) continue;   // Wetterebene: im Rahmen abgeschnitten
            const r = el.getBoundingClientRect();
            if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ')[0]}`);
          }
          if (phone) {
            for (const el of document.querySelectorAll('.map-modal :is(.map-chip, .map-fb, .btn, .map-reg, .map-zb, .map-rk)')) {
              const r = el.getBoundingClientRect();
              if (r.width && r.height && Math.min(r.height, el.classList.contains('map-reg') ? r.width : 99) < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ')[0]} ${Math.round(r.height)} px`);
            }
          }
          return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5), regs: document.querySelectorAll('.map-modal .map-reg[tabindex="0"]').length, firms: document.querySelectorAll('.map-modal .map-firm').length };
        }, dk === 'phone');
        let layers = 0;
        for (const l of ['firmen', 'stimmung', 'wahl', 'energie']) {
          await page.evaluate((l) => document.querySelector(`.map-modal [data-act="mapLayer"][data-layer="${l}"]`)?.click(), l);
          await page.waitForTimeout(120);
          const g = await mapGeo();
          if (g.regs !== 6) errors.push(`[${where}/${l}] ${g.regs} statt 6 bedienbare Regionen`);
          if (l === 'firmen' && g.firms < 20) errors.push(`[${where}] nur ${g.firms} Firmensitze auf der Karte`);
          if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${where}/${l}] breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
          if (g.small.length) errors.push(`[${where}/${l}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
          layers++;
        }
        await page.evaluate(() => document.querySelector('.map-modal .map-reg[data-reg="kesselbach"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
        await page.waitForTimeout(300);
        if (!await page.evaluate(() => !!document.querySelector('.map-modal .map-panel.open .map-fb, .map-modal .map-panel.open p'))) errors.push(`[${where}] Detailtafel der Region fehlt`);
        const g2 = await mapGeo();
        if (g2.small.length) errors.push(`[${where}/region] Tippziele unter 32 px: ${g2.small.join(' · ')}`);
        // Zoom: Knöpfe mit Beschriftung, Vergrößern ändert die viewBox (Städte bleiben gleich groß), Tastatur, Zurücksetzen
        const zoomCheck = async (root, tag) => {
          const vb = () => page.evaluate((r) => document.querySelector(`${r} .map-frame svg.map-svg`)?.getAttribute('viewBox') ?? '', root);
          const z = await page.evaluate((r) => ({ btns: [...document.querySelectorAll(`${r} .map-frame [data-zoom]`)].filter((b) => b.getAttribute('aria-label')).length, custom: !!customElements.get('wibo-karte') }), root);
          if (z.btns !== 3 || !z.custom) { errors.push(`[${where}/${tag}] Zoom-Knöpfe fehlen (${z.btns} von 3, Element ${z.custom})`); return; }
          const v0 = await vb();
          const city0 = await page.evaluate((r) => document.querySelector(`${r} .map-city.mk:not(.vil) text`)?.getBoundingClientRect().height ?? 0, root);
          await page.evaluate((r) => document.querySelector(`${r} [data-zoom="in"]`)?.click(), root);
          await page.waitForTimeout(450);
          const v1 = await vb();
          const city1 = await page.evaluate((r) => document.querySelector(`${r} .map-city.mk:not(.vil) text`)?.getBoundingClientRect().height ?? 0, root);
          if (v1 === v0) errors.push(`[${where}/${tag}] Vergrößern ändert die viewBox nicht (${v0})`);
          if (city0 && city1 > Math.max(city0 * 1.35, 18)) errors.push(`[${where}/${tag}] Ortsnamen wachsen beim Zoomen mit (${city0.toFixed(1)} → ${city1.toFixed(1)} px)`);
          await page.focus(`${root} .map-frame`);
          await page.keyboard.press('+');
          await page.waitForTimeout(450);
          const v2 = await vb();
          if (v2 === v1) errors.push(`[${where}/${tag}] Taste Plus zoomt nicht`);
          const g = await mapGeo();
          if (g.sw > g.W + 1) errors.push(`[${where}/${tag}] gezoomt breiter als der Bildschirm (${g.sw} > ${g.W} px)`);
          await page.evaluate((r) => document.querySelector(`${r} [data-zoom="reset"]`)?.click(), root);
          await page.waitForTimeout(450);
          const v3 = await vb();
          if (v3 !== '0 0 1000 760') errors.push(`[${where}/${tag}] Zurücksetzen stellt die ganze Karte nicht her (${v3})`);
        };
        await zoomCheck('.map-modal', 'zoom');
        await shot('karte');
        await clean();
        // Politik, Reiter Bevölkerung: Karte über die Breite, ganz sichtbar ohne Scrollen (Desktop), zoombar
        await page.evaluate(() => ([...document.querySelectorAll('[data-act="view"][data-view="parlament"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="parlament"]'))?.click());
        await page.waitForTimeout(400);
        await page.evaluate(() => document.querySelector('[data-act="polSub"][data-tab="volk"]')?.click());
        if (!await page.waitForSelector('#plMap .map-frame svg.map-svg', { timeout: 12_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Karte auf der Politik-Seite fehlt`);
        else {
          const pm = await page.evaluate(() => { const f = document.querySelector('#plMap .map-frame').getBoundingClientRect(), b = document.querySelector('#plMap').getBoundingClientRect(); return { fh: f.height, fw: f.width, bw: b.width, vh: innerHeight, rank: document.querySelectorAll('#plMap .map-rk').length }; });
          if (dk === 'desk' && pm.fh > pm.vh - 100) errors.push(`[${where}/politik] Karte höher als der Bildschirm (${Math.round(pm.fh)} von ${pm.vh} px)`);
          if (pm.fw < pm.bw * (dk === 'desk' ? 0.6 : 0.9)) errors.push(`[${where}/politik] Karte zu schmal (${Math.round(pm.fw)} von ${Math.round(pm.bw)} px)`);
          if (pm.rank !== 6) errors.push(`[${where}/politik] Übersicht der Regionen unvollständig (${pm.rank} von 6)`);
          await page.evaluate(() => document.querySelector('#plMap')?.scrollIntoView({ block: 'start' }));
          await zoomCheck('#plMap', 'politik-zoom');
        }
        // Firmensitz im Firmenporträt
        await page.evaluate(() => { const b = document.createElement('button'); b.dataset.prt = 'NVLT'; document.body.append(b); b.click(); b.remove(); });
        const okHq = await page.waitForSelector('#prtPage .pub-hero .hq-hero-pic', { timeout: 12_000 }).then(() => true).catch(() => false);
        if (!okHq) errors.push(`[${where}] Kopf mit Firmensitz im Firmenporträt fehlt`);
        else {
          const h = await page.evaluate(() => { const s = document.querySelector('#prtPage .pub-hero'); const r = s.getBoundingClientRect(); return { w: r.width, right: r.right, W: document.documentElement.clientWidth, len: s.outerHTML.length, pic: !!s.querySelector('.hq-hero-pic img, .fcalm'), drawn: !!s.querySelector('.hq-svg'), loc: !!s.querySelector('.hq-hero-map .map-svg'), heroes: document.querySelectorAll('#prtPage .hq-hero-pic').length }; });
          if (h.right > h.W + 1 || h.w < 280) errors.push(`[${where}] Kopf im Firmenporträt falsch bemessen (${Math.round(h.w)} px)`);
          if (h.len > 60_000) errors.push(`[${where}] Kopf im Firmenporträt zu groß (${h.len} Bytes)`);
          if (!h.pic || h.drawn) errors.push(`[${where}] Kopf im Firmenporträt: weder Foto noch ruhige Fläche`);
          if (h.heroes !== 1) errors.push(`[${where}] Kopfbild im Firmenporträt ${h.heroes}-mal`);
          if (!h.loc) errors.push(`[${where}] Lageplan im Firmenporträt fehlt`);
        }
        await page.evaluate(() => document.querySelector('[data-prt-act="close"]')?.click());
        log(`${dk}: Karte von Wiborien – ${layers} Ebenen, Detailtafel, Zoom (Knöpfe, Tastatur, Zurücksetzen) im Dialog und in Politik, Firmensitz im Porträt ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      }
    }
    // ---------------------------------------------------------------- Duell, Turnierbaum, Clan-Wappen (Team Grafik)
    // Einmal: zweiter Spieler, gemeinsamer Clan, Turnier mit 4 Plätzen (beide spielen gegeneinander). Je Gerät: Duellszene
    // mit Tauziehen, grafischer Baum mit Linien und Pokal, Wappen in Kopf/Rangliste/Suche, Baukasten offen; kein
    // Querscrollen, am Handy Tippziele ≥ 32 px.
    where = `${dk}/grafik`;
    try {
      if (!globalThis.__grafik) {
        const me = await post('/api/action/me', {}, token).then((r) => r.profile ?? {}).catch(() => ({}));
        const du = await post('/api/register', { name: 'Duelltest', password: 'smoketest123', email: '' });
        for (const id of [me.id, du.profile.id].filter(Boolean)) await post('/api/admin/action', { action: 'unlGrant', id, value: ['clans', 'battles', 'battlebot'] }, token).catch(() => {});
        const mine = (await post('/api/action/clan', {}, token)).clan?.club;
        const cid = mine?.id ?? (await post('/api/action/clanCreate', { name: 'Smoke Wappen', tag: 'SMW', open: true }, token)).clan.club.id;
        await post('/api/action/clanJoin', { clanId: cid }, du.token);
        const durs = (await post('/api/action/battles', {}, token)).battles.durations;
        const tr = await post('/api/admin/action', { action: 'tournament', value: { op: 'create', name: 'Smoke-Pokal', size: 4, mode: 'arena', durationMin: durs[durs.length - 1], signupMin: 30 } }, token);
        const tid = tr.id ?? tr.detail?.id ?? tr.result?.id;
        for (const t of [token, du.token]) await post('/api/action/tourJoin', { tournamentId: tid }, t);
        await post('/api/admin/action', { action: 'tournament', value: { op: 'start', id: tid } }, token);
        globalThis.__grafik = true;
      }
      await page.evaluate(() => ([...document.querySelectorAll('[data-act="view"][data-view="battles"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="battles"]'))?.click());
      if (!await page.waitForSelector('#btDuel .duel .duel-stage', { timeout: 10_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Duellszene des laufenden Battles fehlt`);
      await page.evaluate(() => { for (const b of document.querySelectorAll('#btTour [data-act="tourToggle"][aria-expanded="false"]')) b.click(); });
      await page.waitForTimeout(900);
      await clean();
      const geo = async (root, sel) => page.evaluate(([root, sel, phone]) => {
        const W = document.documentElement.clientWidth, wide = [], small = [];
        for (const el of document.querySelectorAll(`${root} *`)) {
          if (el.offsetParent === null && !(el instanceof SVGElement)) continue;
          if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ')[0]}`);
        }
        if (phone) for (const el of document.querySelectorAll(`${root} :is(${sel})`)) { const r = el.getBoundingClientRect(); if (r.width && r.height && Math.min(r.width, r.height) < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)}`); }
        return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5),
          tug: !!document.querySelector(`${root} .duel-knot`), tb: document.querySelectorAll(`${root} .tb .tb-m`).length, lines: !!document.querySelector(`${root} .tb-lines path[d^="M"]`), rounds: document.querySelectorAll(`${root} .tb .tb-col:not(.tb-champ)`).length,
          cup: !!document.querySelector(`${root} .tb-cup .trophy`), emb: document.querySelectorAll(`${root} svg.emb`).length };
      }, [root, sel, dk === 'phone']);
      const gb = await geo('#v-battles', '.btn, .tb-livel .btn, .duel-n .plink');
      if (!gb.tug) errors.push(`[${where}] Tauziehen fehlt`);
      if (gb.tb < 2 || (gb.rounds > 1 && !gb.lines) || !gb.cup) errors.push(`[${where}] Turnierbaum unvollständig (Paarungen ${gb.tb}, Linien ${gb.lines}, Pokal ${gb.cup})`);
      if (gb.sw > gb.W + 1 || gb.wide.length) errors.push(`[${where}] Battles breiter als der Bildschirm (${gb.sw} > ${gb.W} px): ${gb.wide.join(', ')}`);
      if (gb.small.length) errors.push(`[${where}] Battles: Tippziele unter 32 px: ${gb.small.join(' · ')}`);
      await shot('grafik-duell');
      await page.evaluate(() => ([...document.querySelectorAll('[data-act="view"][data-view="clans"]')].find((x) => x.offsetParent !== null) ?? document.querySelector('[data-act="view"][data-view="clans"]'))?.click());
      if (!await page.waitForSelector('#clEmbCard svg.emb', { timeout: 10_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Wappen-Karte fehlt`);
      else {
        await page.evaluate(() => document.querySelector('#clEmbCard [data-act="embToggle"][aria-expanded="false"]')?.click());
        await page.waitForSelector('#clEmbCard [data-act="embTab"][data-k="m"]', { timeout: 3000 }).catch(() => {});
        await page.evaluate(() => document.querySelector('#clEmbCard [data-act="embTab"][data-k="m"]')?.click());
        await page.waitForSelector('#clEmbCard .emb-opt[data-k="m"]', { timeout: 3000 }).catch(() => {});
        await clean();
        const gc = await geo('#v-clans', '.emb-opt, .emb-tab, #clEmbCard .btn');
        if (await page.$$eval('#clEmbCard .emb-opt', (l) => l.length) < 50) errors.push(`[${where}] Baukasten zeigt keine 50 Zeichen`);
        if (gc.emb < 4) errors.push(`[${where}] zu wenige Wappen auf der Clan-Seite (${gc.emb})`);
        if (gc.sw > gc.W + 1 || gc.wide.length) errors.push(`[${where}] Clans breiter als der Bildschirm (${gc.sw} > ${gc.W} px): ${gc.wide.join(', ')}`);
        if (gc.small.length) errors.push(`[${where}] Clans: Tippziele unter 32 px: ${gc.small.join(' · ')}`);
        await page.evaluate(() => document.querySelector('#clEmbCard [data-act="embToggle"][aria-expanded="true"]')?.click());
        await shot('grafik-wappen');
      }
      log(`${dk}: Duell, Turnierbaum und Wappen gezeichnet, ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Marktansichten mit Battle-Positionen
    // Das Turnier oben läuft (Arena, eigenes Battle-Depot). Mit Positionen im Battle-Depot Marktliste, Wertpapierseite und
    // Orderbuch öffnen und dabei prüfen, dass die Seite bedienbar bleibt (keine Endlosschleife im Hauptthread).
    where = `${dk}/battlemarkt`;
    try {
      const syms = await page.evaluate(() => [...new Set([...document.querySelectorAll('#mlist [data-act="sym"][data-sym]')].map((b) => b.dataset.sym))].slice(0, 3));
      for (const sym of syms.length ? syms : ['NVLT']) await post('/api/action/order', { symbol: sym, side: 'buy', qty: 3, orderType: 'market', account: 'battle' }, token).catch(() => {});
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Debugger.enable');
      const alive = async (label) => {
        const t = Date.now();
        const ok = await Promise.race([page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(true)))), sleep(5000).then(() => false)]);
        if (ok) return Date.now() - t;
        // Stapel des hängenden Skripts für die Fehlermeldung
        const paused = new Promise((r) => cdp.once('Debugger.paused', r));
        await cdp.send('Debugger.pause').catch(() => {});
        const ev = await Promise.race([paused, sleep(3000).then(() => null)]);
        const stack = ev ? ev.callFrames.slice(0, 8).map((f) => `${f.functionName || '?'}@${f.url.split('/').pop()}:${f.location.lineNumber + 1}`).join(' < ') : 'kein Stapel';
        await cdp.send('Debugger.resume').catch(() => {});
        throw new Error(`Seite reagiert nicht mehr (${label}): ${stack}`);
      };
      const go = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await go('handeln');
      await page.waitForTimeout(800);
      await clean();
      await alive('Handel');
      await page.evaluate(() => document.querySelector('#accSeg [data-acc="battle"]:not([hidden])')?.click());
      await page.waitForTimeout(800);
      await alive('Battle-Depot im Ticket');
      const held = await page.evaluate(() => document.querySelectorAll('#mlist .badge-s.held').length);
      const bpos = (await post('/api/action/portfolio', {}, token).catch(() => ({}))).battlePortfolio?.positions?.length ?? 0;
      for (const sym of syms) {
        await page.evaluate((s) => document.querySelector(`#mlist [data-act="sym"][data-sym="${s}"]`)?.click(), sym);
        await page.waitForTimeout(700);
        await alive(`Wertpapier ${sym}`);
      }
      for (const tab of ['lending', 'company']) { await page.evaluate((t) => document.querySelector(`#sTabs [data-stab="${t}"]`)?.click(), tab); await page.waitForTimeout(400); await alive(`Reiter ${tab}`); }
      await page.evaluate(() => document.getElementById('book')?.scrollIntoView());
      await page.waitForTimeout(1500);
      const ms = await alive('Orderbuch');
      if (!await page.evaluate(() => !!document.querySelector('#book')?.children.length)) errors.push(`[${where}] Orderbuch leer`);
      for (const v of ['depot', 'markt', 'handeln']) { await go(v); await page.waitForTimeout(600); await alive(v); }
      await page.evaluate(() => document.querySelector('#accSeg [data-acc="main"]:not([hidden])')?.click());
      await cdp.detach().catch(() => {});
      log(`${dk}: Marktansichten mit Battle-Positionen (${bpos} im Battle-Depot, ${held} markiert) bleiben bedienbar (${ms} ms)`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Grafik 1: Kurschart (Ereignismarker, Tooltip, Übergang) und Depot
    // (Sparklines, Gewinner/Verlierer, Zeiträume des Verlaufs, zählender Depotwert), Kursverlauf im Firmenporträt
    where = `${dk}/grafik1`;
    try {
      const go1 = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await go1('handeln');
      await page.waitForTimeout(700);
      await clean();
      await page.evaluate(() => document.querySelector('[data-act="chartRange"][data-range="1T"]')?.click());
      await page.waitForFunction(() => document.getElementById('chart')?.ccChart?.bars?.length > 2, null, { timeout: 15_000 }).catch(() => {});
      // Marken künstlich setzen (frischer Server hat kaum Ereignisse): drei Arten, zwei davon dicht beieinander (Bündel)
      const ev = await page.evaluate(() => {
        const ch = document.getElementById('chart')?.ccChart;
        if (!ch || ch.bars.length < 3) return { skip: true };
        const n = ch.bars.length;
        ch.set(ch.bars, { ...ch.opt, events: [{ i: 0, kind: 'earnings', items: [{ title: 'Quartalszahlen Q1', text: 'Erwartung übertroffen' }] }, { i: 1, kind: 'dividend', items: [{ title: 'Ex-Tag' }] }, { i: n - 1, kind: 'buy', items: [{ title: 'Kauf: 3 Stück' }] }] });
        return { n };
      });
      let evN = 0;
      if (!ev.skip) {
        await page.waitForTimeout(400);
        await page.evaluate(() => document.getElementById('chart').scrollIntoView({ block: 'center' }));
        const g = await page.evaluate(() => {
          const bs = [...document.querySelectorAll('.chart-wrap .cc-evb')];
          const W = document.documentElement.clientWidth;
          return { n: bs.length, small: bs.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 31.5 || r.height < 31.5; }).length, label: bs.every((b) => b.getAttribute('aria-label')?.length > 5), over: bs.some((b) => b.getBoundingClientRect().right > W + 1) || document.documentElement.scrollWidth > W + 1 };
        });
        evN = g.n;
        if (!g.n) errors.push(`[${where}] Ereignismarker im Kurschart fehlen`);
        if (g.small) errors.push(`[${where}] ${g.small} Ereignismarker kleiner als 32 px`);
        if (!g.label) errors.push(`[${where}] Ereignismarker ohne Beschriftung`);
        if (g.over) errors.push(`[${where}] Ereignismarker ragen über den Bildschirm`);
        const b0 = page.locator('.chart-wrap .cc-evb').first();
        if (dk === 'phone') await b0.tap({ timeout: 5000 }).catch((e) => errors.push(`[${where}] Ereignismarker nicht antippbar: ${e.message.split('\n')[0]}`));
        else await b0.click({ timeout: 5000 }).catch((e) => errors.push(`[${where}] Ereignismarker nicht anklickbar: ${e.message.split('\n')[0]}`));
        // auf langsamen Läufern braucht das Öffnen länger als einen festen Moment: bis zu 3 s warten
        await page.waitForFunction(() => { const p = document.querySelector('.chart-wrap .cc-evpop'); return p && !p.hidden; }, null, { timeout: 3000 }).catch(() => {});
        const pop = await page.evaluate(() => { const p = document.querySelector('.chart-wrap .cc-evpop'); if (!p || p.hidden) return null; const r = p.getBoundingClientRect(); return { txt: p.textContent, left: r.left, right: r.right, W: document.documentElement.clientWidth }; });
        if (!pop) errors.push(`[${where}] Ereignis-Hinweis öffnet nicht`);
        else {
          if (!/Quartalszahlen|Dividende|Kauf|Verkauf|Meldung|Aktiensplit/.test(pop.txt)) errors.push(`[${where}] Ereignis-Hinweis ohne Erklärung: ${pop.txt.slice(0, 80)}`);
          if (pop.left < -1 || pop.right > pop.W + 1) errors.push(`[${where}] Ereignis-Hinweis ragt über den Bildschirm`);
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
        if (await page.evaluate(() => !document.querySelector('.chart-wrap .cc-evpop')?.hidden)) errors.push(`[${where}] Ereignis-Hinweis schließt nicht mit Escape`);
        // Fadenkreuz mit Tooltip zeichnet ohne Fehler; Zeitraumwechsel mit Übergang
        await page.evaluate(() => { const ch = document.getElementById('chart').ccChart; const r = ch.c.getBoundingClientRect(); ch.hoverPt = { x: r.width * 0.5, y: r.height * 0.4 }; ch.redraw(); });
        await page.waitForTimeout(150);
        await page.evaluate(() => { const ch = document.getElementById('chart').ccChart; ch.hoverPt = null; ch.redraw(); document.querySelector('[data-act="chartRange"][data-range="1W"]')?.click(); });
        await page.waitForTimeout(700);
        await page.evaluate(() => document.querySelector('[data-act="chartRange"][data-range="1T"]')?.click());
      }
      // Depot: Kopf mit Gewinner/Verlierer, Zeiträume, Sparklines je Position
      await go1('depot');
      await page.waitForSelector('#dpHead', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await clean();
      const d = await page.evaluate((phone) => {
        const W = document.documentElement.clientWidth;
        const vis = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length);
        const pos = vis(phone ? '#dpPositions .dp-pc' : '#dpPositions .dp-ptable tbody tr:not(.dp-gh):not(.dp-more-r)').length;
        const sl = vis(phone ? '#dpPositions .dp-pc .dp-sl' : '#dpPositions .dp-ptable .dp-sl').length;
        const taps = vis('#dpHead .dp-mv-t, #dpHead .vz-range button').map((b) => b.getBoundingClientRect()).filter((r) => r.width < 31.5 || r.height < 31.5).length;
        const eq = document.querySelector('#dpHead .dp-eq')?.textContent ?? '';
        return { pos, sl, movers: !!document.querySelector('#dpHead .dp-movers'), taps, eq, over: document.documentElement.scrollWidth > W + 1 };
      }, dk === 'phone');
      if (d.pos && d.sl < d.pos) errors.push(`[${where}] Sparklines fehlen (${d.sl} von ${d.pos} Positionen)`);
      if (d.pos && !d.movers) errors.push(`[${where}] Kacheln „Gewinner und Verlierer heute“ fehlen`);
      if (dk === 'phone' && d.taps) errors.push(`[${where}] Depot-Kopf: ${d.taps} Tippziele unter 32 px`);
      if (!/\d/.test(d.eq)) errors.push(`[${where}] Depotwert im Kopf fehlt`);
      if (d.over) errors.push(`[${where}] Depot breiter als der Bildschirm`);
      const sp = await post('/api/action/sparks', { symbols: ['NVLT', 'GIBTSNICHT'], days: 5 }, token).catch((e) => ({ error: e.message }));
      if (!sp.sparks?.closes || 'GIBTSNICHT' in sp.sparks.closes) errors.push(`[${where}] Aktion „sparks“ antwortet falsch: ${JSON.stringify(sp).slice(0, 120)}`);
      // Firmenporträt: Kursverlauf mit Fadenkreuz
      await page.evaluate(() => { const b = document.createElement('button'); b.dataset.prt = 'NVLT'; document.body.append(b); b.click(); b.remove(); });
      await page.waitForSelector('#prt-t-aktie', { timeout: 12_000 }).then((t) => t.click()).catch(() => {});
      if (await page.waitForSelector('#prtPage [data-chart="price"] svg', { timeout: 12_000 }).then(() => true).catch(() => false)) {
        const pc = await page.evaluate(() => { const s = document.querySelector('#prtPage [data-chart="price"] svg'); return { cross: !!s.querySelector('.prt-cross') || !s.dataset.geo, right: s.getBoundingClientRect().right, W: document.documentElement.clientWidth }; });
        if (!pc.cross) errors.push(`[${where}] Fadenkreuz im Kursverlauf des Porträts fehlt`);
        if (pc.right > pc.W + 1) errors.push(`[${where}] Kursverlauf im Porträt ragt über den Bildschirm`);
      } else errors.push(`[${where}] Kursverlauf im Reiter „Aktie“ des Porträts fehlt`);
      await page.evaluate(() => document.querySelector('[data-prt-act="close"]')?.click());
      log(`${dk}: Grafik 1 – Kurschart mit ${evN} Ereignismarker${evN === 1 ? '' : 'n'} und Hinweis, Depot mit ${d.sl} Sparklines${d.movers ? ', Gewinner/Verlierer' : ''}${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
      await shot('grafik1');
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Grafik Politik und Battles: Parteilogos, Halbrund mit Figuren, Wahlabend
    // (Säulen, Gewinne/Verluste, Koalitionsrechner: Antippen ändert Auswahl und Sitzsumme), Arena mit Publikum und
    // Anzeigetafel, Siegerehrung auf dem Podest, Ergebnis-Bildschirm; kein Querscrollen, am Handy Tippziele ≥ 32 px
    try {
      where = `${dk}/grafik-politik`;
      const goV = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await goV('parlament');
      await page.waitForTimeout(500);
      await page.evaluate(() => document.querySelector('#v-parlament .pol-tabs [data-tab="parteien"]')?.click());
      await page.waitForSelector('#plNight .el-col', { timeout: 8000 }).catch(() => {});
      await clean();
      await page.evaluate(() => document.querySelector('#plNight')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(1600);
      const pol = await page.evaluate((phone) => {
        const W = document.documentElement.clientWidth;
        const chips = [...document.querySelectorAll('#plNight .el-chip')];
        const small = phone ? chips.filter((b) => { const r = b.getBoundingClientRect(); return r.height < 31.5 || r.width < 31.5; }).length : 0;
        const bar = document.querySelector('#plNight .el-bar');
        return { cols: document.querySelectorAll('#plNight .el-col').length, chips: chips.length, small, logos: document.querySelectorAll('#v-parlament svg.plogo use').length,
          seats: document.querySelectorAll('#plHemi use.vz-seat').length, grown: bar ? parseFloat(getComputedStyle(bar).height) > 2 : false,
          wait: !!document.querySelector('#plNight .el-wait'), over: document.documentElement.scrollWidth > W + 1 };
      }, dk === 'phone');
      if (pol.cols < 3) errors.push(`[${where}] Wahlabend: nur ${pol.cols} Säulen`);
      if (pol.wait || !pol.grown) errors.push(`[${where}] Wahlabend: Säulen bauen sich nicht auf`);
      if (pol.seats < 50) errors.push(`[${where}] Halbrund: nur ${pol.seats} Figuren`);
      if (pol.logos < 5) errors.push(`[${where}] nur ${pol.logos} Parteilogos`);
      if (pol.small) errors.push(`[${where}] Koalitionsrechner: ${pol.small} Knöpfe unter 32 px`);
      if (pol.over) errors.push(`[${where}] Seite scrollt quer`);
      if (pol.chips) {
        const before = await page.evaluate(() => ({ p: document.querySelector('#plNight .el-chip')?.getAttribute('aria-pressed'), n: document.querySelector('#plNight .el-meter')?.getAttribute('aria-valuenow') }));
        // Der Installationshinweis klebt am unteren Rand: schließen und den Knopf frei in die Mitte rollen
        await page.evaluate(() => { document.querySelector('.pwa-hint-x')?.click(); document.querySelector('#plNight .el-chip')?.scrollIntoView({ block: 'center' }); });
        await page.waitForTimeout(400);
        await page.locator('#plNight .el-chip').first().click({ timeout: 4000 }).catch((e) => errors.push(`[${where}] Koalitionsrechner: ${e.message.split('\n')[0]}`));
        await page.waitForTimeout(200);
        const after = await page.evaluate(() => ({ p: document.querySelector('#plNight .el-chip')?.getAttribute('aria-pressed'), n: document.querySelector('#plNight .el-meter')?.getAttribute('aria-valuenow') }));
        if (after.p === before.p || after.n === before.n) errors.push(`[${where}] Koalitionsrechner reagiert nicht (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
        await page.locator('#plNight .el-chip').first().click({ timeout: 4000 }).catch(() => {});
      } else errors.push(`[${where}] Koalitionsrechner fehlt`);
      log(`${dk}: Politik-Grafik – ${pol.cols} Säulen, ${pol.chips} Parteien im Rechner, ${pol.seats} Figuren, ${pol.logos} Logos`);
      // Battles: Arena, Ergebnis und Podest mit den echten Modulen zeichnen (unabhängig vom Spielstand)
      where = `${dk}/grafik-battles`;
      await goV('battles');
      await page.waitForTimeout(600);
      await clean();
      const bat = await page.evaluate(async () => {
        const { duelSceneSvg } = await import('/js/art/duel.js');
        const { podiumSvg, podiumPlaces } = await import('/js/art/podium.js');
        const live = duelSceneSvg({ id: 'smoke', aName: 'Smoke A', bName: 'Smoke B', live: true, aTxt: '+1,00 %', bTxt: '−0,50 %' }, 'cheer', 'nervous');
        const m = (a, b, w, ra, rb) => ({ aName: a, bName: b, status: 'done', winnerName: w, aReturn: ra, bReturn: rb });
        const t = { winnerName: 'A', rounds: [{ matches: [m('A', 'D', 'A', 1, 0), m('B', 'C', 'B', 1, 2)] }, { matches: [m('A', 'B', 'A', 2, 1)] }] };
        const pl = podiumPlaces(t);
        const pod = podiumSvg(pl, { seed: 'smoke' });
        const box = document.createElement('div');
        box.innerHTML = live + pod;
        const ok = box.querySelectorAll('svg.duel-stage .duel-sb, svg.pod-stage .pod-cup').length;
        const scrollW = document.documentElement.scrollWidth, W = document.documentElement.clientWidth;
        return { ok, fans: (live.match(/<use href="#duel-sp"/g) ?? []).length, places: pl ? [pl.first, pl.second, pl.third].join(',') : '', over: scrollW > W + 1,
          duel: !!document.querySelector('#btDuel .duel-sb, #btDuelEndScene .duel-sb, #specDuel .duel-sb') || !document.querySelector('#btDuel .duel-stage, #btDuelEndScene .duel-stage') };
      });
      if (bat.ok < 2) errors.push(`[${where}] Arena-Anzeigetafel oder Pokal fehlt`);
      if (bat.fans < 60) errors.push(`[${where}] Arena: nur ${bat.fans} Zuschauer`);
      if (bat.places !== 'A,B,C') errors.push(`[${where}] Podest: Plätze ${bat.places} statt A,B,C`);
      if (!bat.duel) errors.push(`[${where}] laufendes Duell ohne Arena`);
      if (bat.over) errors.push(`[${where}] Seite scrollt quer`);
      log(`${dk}: Battle-Grafik – Arena mit ${bat.fans} Zuschauern, Podest ${bat.places}`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Handel: Ansichten Liste, Terminal (nur Desktop), Heatmap, zurück zu Klassisch
    where = `${dk}/handelsansichten`;
    try {
      await clean();
      await page.evaluate(() => ([...document.querySelectorAll('[data-act="view"][data-view="markt"]')].find((x) => x.offsetParent !== null))?.click());
      await page.waitForTimeout(700);
      const modes = dk === 'phone' ? ['list', 'heat'] : ['list', 'terminal', 'heat'];
      const seen = [];
      for (const m of modes) {
        await page.evaluate((m) => document.querySelector(`#tvBar [data-tvmode="${m}"]`)?.click(), m);
        const sel = { list: '#tvHost .tvl-t tr.tvl-r', terminal: '#tvHost .tvt-p #book', heat: '#tvHost .tvh-tile' }[m];
        if (!await page.waitForSelector(sel, { timeout: 8000 }).then(() => true).catch(() => false)) { errors.push(`[${where}] Ansicht ${m}: Inhalt fehlt (${sel})`); continue; }
        await page.waitForTimeout(500);
        const r = await page.evaluate((sel) => {
          const W = document.documentElement.clientWidth, wide = [];
          for (const el of document.querySelectorAll('body *')) {
            const b = el.getBoundingClientRect();
            if (!b.width || b.right <= W + 1) continue;
            let a = el.parentElement, clip = false;
            for (; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') { clip = true; break; }
            if (!clip) wide.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className?.baseVal ?? el.className).split(' ')[0]}`);
          }
          return { n: document.querySelectorAll(sel).length, tv: document.body.dataset.tv, ow: document.documentElement.scrollWidth - W, wide: wide.slice(0, 4) };
        }, sel);
        if (r.tv !== m) errors.push(`[${where}] Ansicht ${m} nicht aktiv (${r.tv})`);
        if (r.ow > 1) errors.push(`[${where}] Ansicht ${m}: Seite scrollt quer (${r.ow} px: ${r.wide.join(', ') || 'unbekannt'})`);
        seen.push(`${m} ${r.n}`);
      }
      if (dk === 'phone' && await page.evaluate(() => document.querySelector('#tvBar [data-tvmode="terminal"]')?.offsetParent !== null)) errors.push(`[${where}] Terminal am Handy sichtbar`);
      await page.evaluate(() => document.querySelector('#tvBar [data-tvmode="classic"]')?.click());
      await page.waitForTimeout(500);
      if (await page.evaluate(() => document.body.dataset.tv !== 'classic' || !document.querySelector('#ticketCard')?.closest('#v-trade'))) errors.push(`[${where}] Zurück zu Klassisch: Ticket nicht an seinem Platz`);
      log(`${dk}: Handelsansichten – ${seen.join(', ')}`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Grafik 2/3/9: Logos, Spielerfigur, Vitrine, Firmen-Großansicht
    where = `${dk}/figur`;
    try {
      await clean();
      const go = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await go('markt');
      await page.waitForTimeout(700);
      const lg = await page.evaluate(async () => { const L = await import('/js/logos.js'); const t = document.createElement('div'); t.innerHTML = L.logo('NVLT', { size: 16, name: 'Novalith' }); document.body.append(t); const u = t.querySelector('use')?.getAttribute('href') ?? ''; const ok = u.endsWith('--k') && document.getElementById(u.slice(1))?.tagName.toLowerCase() === 'symbol'; t.remove();
        return { all: document.querySelectorAll('#mlist svg.tlogo').length, lgx: document.querySelectorAll('#mlist svg.tlogo.lgx').length, small: ok }; });
      if (!lg.small) errors.push(`[${where}] Logo-Kleinfassung (16 px) fehlt im Sprite`);
      if (!lg.all || lg.lgx < lg.all) errors.push(`[${where}] Marktliste: Logos ohne neue Fassung (${lg.lgx}/${lg.all})`);
      const box = async (sel, taps) => page.evaluate(([sel, taps, phone]) => {
        const root = document.querySelector(sel);
        if (!root) return null;
        const W = document.documentElement.clientWidth, wide = [], small = [];
        for (const el of root.querySelectorAll('*')) {
          if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
          const r = el.getBoundingClientRect();
          if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ')[0]}`);
        }
        if (phone) for (const el of root.querySelectorAll(taps)) { const r = el.getBoundingClientRect(); if (r.width && r.height && Math.min(r.width, r.height) < 31.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)}`); }
        return { sw: root.scrollWidth, cw: root.clientWidth, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5) };
      }, [sel, taps, dk === 'phone']);
      // eigenes Profil: Banner, Liga-Rahmen, Vitrine
      await page.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'profile'; b.dataset.name = 'Smoketest'; document.body.append(b); b.click(); b.remove(); });
      if (!await page.waitForSelector('.profile-modal .lk-head .lk-banner svg', { timeout: 8000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Profil ohne Banner`);
      const pf = await page.evaluate(() => ({ frame: !!document.querySelector('.profile-modal .lk-fig > svg'), vit: !!document.querySelector('.profile-modal .lk-vit'), btn: !!document.querySelector('.profile-modal [data-act="lookEdit"]') }));
      if (!pf.frame || !pf.vit || !pf.btn) errors.push(`[${where}] Profil unvollständig (Rahmen ${pf.frame}, Vitrine ${pf.vit}, Knopf ${pf.btn})`);
      const gp = await box('.profile-modal', '.lk-vit .btn, [data-act="lookEdit"]');
      if (gp && (gp.wide.length || gp.sw > gp.cw + 1)) errors.push(`[${where}] Profil breiter als der Bildschirm: ${gp.wide.join(', ')}`);
      if (gp?.small.length) errors.push(`[${where}] Profil: Tippziele unter 32 px: ${gp.small.join(' · ')}`);
      // Editor öffnen, Reiter durchgehen, freie Frisur wählen und speichern
      await page.evaluate(() => document.querySelector('.profile-modal [data-act="lookEdit"]')?.click());
      if (!await page.waitForSelector('.look-modal .lk-opt', { timeout: 8000 }).then(() => true).catch(() => false)) throw new Error('Figur-Editor öffnet nicht');
      let locked = 0, opts = 0;
      for (const t of ['gesicht', 'haare', 'kleidung', 'zubehoer', 'kulisse']) {
        await page.evaluate((t) => document.querySelector(`.look-modal [data-lk-tab="${t}"]`)?.click(), t);
        await page.waitForTimeout(150);
        const c = await page.evaluate(() => ({ o: document.querySelectorAll('.look-modal .lk-opt').length, l: document.querySelectorAll('.look-modal .lk-opt.locked').length }));
        opts += c.o; locked += c.l;
        const ge = await box('.look-modal', '.lk-opt, .lk-tabs button, .lk-actions .btn');
        if (ge && (ge.wide.length || ge.sw > ge.cw + 1)) errors.push(`[${where}] Editor (${t}) breiter als der Bildschirm: ${ge.wide.join(', ')}`);
        if (ge?.small.length) errors.push(`[${where}] Editor (${t}): Tippziele unter 32 px: ${ge.small.join(' · ')}`);
      }
      if (opts < 80 || !locked) errors.push(`[${where}] Editor: zu wenig Auswahl (${opts}) oder nichts gesperrt (${locked})`);
      await page.evaluate(() => document.querySelector('.look-modal [data-lk-tab="haare"]')?.click());
      await page.waitForTimeout(150);
      const pick = await page.evaluate(() => { const b = [...document.querySelectorAll('.look-modal .lk-opt[data-lk-slot="hair"]:not(.locked):not(.on)')][0]; b?.click(); return b?.dataset.lkId ?? null; });
      await page.evaluate(() => document.querySelector('.look-modal [data-lk-act="save"]')?.click());
      await page.waitForSelector('.look-modal', { state: 'detached', timeout: 5000 }).catch(() => {});
      const lv = (await post('/api/action/lookView', {}, token).catch(() => ({}))).look;
      if (!lv?.look || (pick && lv.look.hair !== pick)) errors.push(`[${where}] Figur nicht gespeichert (gewählt ${pick}, Server ${lv?.look?.hair})`);
      const bad = await post('/api/action/setLook', { look: { acc: 'krone' } }, token).then(() => 'angenommen').catch((e) => e.message);
      if (bad === 'angenommen') errors.push(`[${where}] Server nimmt gesperrte Krone an`);
      if (!await page.evaluate(async () => (await import('/js/avatar.js')).avatar('Smoketest', { size: 32 }).includes('av-look'))) errors.push(`[${where}] Figur erscheint nicht als Avatar`);
      await clean();
      // Firmenporträt über die teilbare Adresse: Kopf mit Logo und Kennzahlen, fünf Reiter ohne Querscrollen
      await page.goto(`${BASE}/firma/NVLT`);
      if (!await page.waitForSelector('.prt-doc .pub-hero', { timeout: 15_000 }).then(() => true).catch(() => false)) errors.push(`[${where}] Firmenporträt ohne Kopf`);
      const ph = await page.evaluate(() => {
        const D = document.documentElement, q = (x) => document.querySelectorAll(x), out = { logo: !!document.querySelector('.pub-hero .tlogo'), kpi: q('.pub-hero .ck-kpi').length, tabs: q('.prt-doc [role="tab"]').length, bad: [], sw: 0, W: D.clientWidth };
        for (const t of q('.prt-doc [role="tab"]')) { t.click(); out.sw = Math.max(out.sw, D.scrollWidth); if ([...q('.prt-panel')].filter((p) => p.getClientRects().length).length !== 1) out.bad.push(t.textContent.trim()); }
        return out;
      });
      if (!ph.logo || ph.kpi < 3) errors.push(`[${where}] Kopf im Firmenporträt ohne Logo oder Kennzahlen (${ph.kpi})`);
      if (ph.tabs !== 5 || ph.bad.length) errors.push(`[${where}] Reiter im Firmenporträt: ${ph.tabs} von 5, fehlerhaft: ${ph.bad.join(', ') || 'keiner'}`);
      if (ph.sw > ph.W + 1) errors.push(`[${where}] Firmenporträt breiter als der Bildschirm (${ph.sw} > ${ph.W})`);
      log(`${dk}: Logos (${lg.lgx} in der Marktliste, Kleinfassung für 16 px), Profil mit Banner und Vitrine, Figur-Editor (${opts} Teile, ${locked} gesperrt) gespeichert, Firmenporträt mit 5 Reitern`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Symbole, Seitenwechsel, Gewinn/Verlust, Kontrast, Infomonitor-Vollbild (Grafik 8 und 12)
    // Navigation zeigt Symbole aus dem eigenen Satz (keine bunten Bilder), Seitenwechsel blendet nur über die Deckkraft
    // und ruht bei „Bewegung reduzieren“, Kursrichtungen tragen Pfeil oder Vorzeichen, Texte in Kopf und Navigation
    // erreichen im dunklen Standard-Look WCAG AA, und die Infomonitor-Vorschau öffnet im Vollbild (mit Rückfall).
    where = `${dk}/grafik`;
    try {
      const go2 = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await go2(dk === 'phone' ? 'mehr' : 'markt');
      await page.waitForTimeout(600);
      await clean();
      const nav = await page.evaluate((phone) => {
        const EMO = /\p{Extended_Pictographic}/u;
        const btns = phone ? [...document.querySelectorAll('#bnav [data-view]'), ...document.querySelectorAll('#v-mehr .more-item')] : [...document.querySelectorAll('#mainnav > button[data-view]')];
        const noIc = btns.filter((b) => !b.querySelector(phone && b.matches('.more-item') ? '.more-icw svg.ico' : 'svg.ico.nav-ic')).map((b) => b.dataset.view ?? b.dataset.act ?? b.className);
        const art = document.querySelectorAll('#mainnav .nav-art, #bnav .art, #v-mehr .more-art, .nav-pop .nav-art').length;
        const emoji = btns.filter((b) => EMO.test(b.textContent)).length;
        const shapes = new Set(btns.filter((b) => b.dataset.view).map((b) => b.querySelector('svg.ico')?.innerHTML)).size;
        const small = btns.filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.width < 32 || r.height < 32); }).length;
        return { n: btns.length, noIc, art, emoji, shapes, views: btns.filter((b) => b.dataset.view).length, small };
      }, dk === 'phone');
      if (nav.noIc.length) errors.push(`[${where}] Navigation ohne Symbol: ${nav.noIc.join(', ')}`);
      if (nav.art) errors.push(`[${where}] noch ${nav.art} bunte Bilder in der Navigation`);
      if (nav.emoji) errors.push(`[${where}] Emoji in der Navigation`);
      if (nav.shapes < nav.views) errors.push(`[${where}] Symbole der Navigation nicht unterscheidbar (${nav.shapes} Formen für ${nav.views} Bereiche)`);
      if (dk === 'phone' && nav.small) errors.push(`[${where}] ${nav.small} Navigationsknöpfe kleiner als 32 px`);
      // Seitenwechsel: neue Ansicht blendet ein; mit „Bewegung reduzieren“ keine Animation
      await go2('depot');
      const anim = await page.evaluate(() => getComputedStyle(document.getElementById('v-depot')).animationName);
      if (anim !== 'v-in') errors.push(`[${where}] neue Ansicht blendet nicht ein (${anim})`);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await go2('markt');
      await page.waitForTimeout(80);
      const still = await page.evaluate(() => getComputedStyle(document.getElementById('v-trade')).animationName);
      if (still !== 'none') errors.push(`[${where}] Seitenwechsel animiert trotz „Bewegung reduzieren“ (${still})`);
      await page.emulateMedia({ reducedMotion: null });
      await page.waitForTimeout(400);
      // Gewinn/Verlust: Farbe nie allein – Marktliste und Kopfzeile tragen Pfeil oder Vorzeichen
      const gl = await page.evaluate(() => {
        const els = [...document.querySelectorAll('#mlist .up, #mlist .down, header.top .up, header.top .down, #v-trade .stock-head .up, #v-trade .stock-head .down')].filter((e) => e.offsetParent !== null && e.textContent.trim());
        const bad = els.filter((e) => !/[+−\-±▲▼↑↓]/.test(e.textContent) && !e.querySelector('svg'));
        const vars = getComputedStyle(document.documentElement);
        return { n: els.length, bad: bad.slice(0, 3).map((e) => e.textContent.trim().slice(0, 20)), gain: vars.getPropertyValue('--gain').trim(), up: getComputedStyle(document.body).getPropertyValue('--up').trim() };
      });
      if (!gl.gain || gl.gain !== gl.up) errors.push(`[${where}] Farbsystem Gewinn/Verlust: --up folgt nicht --gain (${gl.up} / ${gl.gain})`);
      if (gl.bad.length) errors.push(`[${where}] Kursrichtung nur über die Farbe: ${gl.bad.join(' / ')}`);
      // Kontrast im dunklen Standard-Look: Kopf, Navigation und „Mehr“ (gemessen wie WCAG, halbtransparente Flächen verrechnet)
      const low = await page.evaluate(() => {
        const P = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; };
        const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
        const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
        const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
        const bgOf = (el) => { const st = []; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (/url\(/.test(cs.backgroundImage)) return null; let c = P(cs.backgroundColor); if (/linear-gradient/.test(cs.backgroundImage)) { const cols = [...cs.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map((m) => P(m[0])).filter(Boolean); if (cols.length) { const g = [0, 1, 2, 3].map((i) => cols.reduce((s, x) => s + x[i], 0) / cols.length); if (g[3] > 0.5) c = g; } } if (c && c[3] > 0) { st.push(c); if (c[3] >= 1) break; } } let b = P(getComputedStyle(document.body).backgroundColor) ?? [0, 0, 0, 1]; for (const c of st.reverse()) b = over(c, b); return b; };
        const out = [];
        for (const root of document.querySelectorAll('header.top, #mainnav, #bnav, #v-mehr .more-grid')) {
          const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let n = tw.nextNode(); n; n = tw.nextNode()) {
            const el = n.parentElement;
            if (!n.textContent.trim() || !el.getClientRects().length || el.closest('[aria-hidden="true"], .sr, [hidden], button:disabled')) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || /0, 0, 0, 0\)/.test(cs.webkitTextFillColor ?? '')) continue;
            let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
            const b = bgOf(el), f = P(cs.color); if (!b || !f) continue;
            f[3] *= op;
            const l1 = L(over(f, b)), l2 = L(b), r = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            const big = parseFloat(cs.fontSize) >= 24 || (+cs.fontWeight >= 700 && parseFloat(cs.fontSize) >= 18.66);
            if (r < (big ? 3 : 4.5)) out.push(`${n.textContent.trim().slice(0, 24)} ${r.toFixed(2)}:1`);
          }
        }
        return out;
      });
      if (low.length) errors.push(`[${where}] Kontrast unter WCAG AA im dunklen Look: ${low.slice(0, 4).join(' / ')}`);
      // Infomonitor: Vorschau im Vollbild, Esc schließt nur das Vollbild
      await page.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'infomonitor'; document.body.append(b); b.click(); b.remove(); });
      await page.waitForSelector('[data-ek-tab="seiten"]', { timeout: 8000 });
      await page.evaluate(() => document.querySelector('[data-ek-tab="seiten"]').click());
      const fsBtn = await page.waitForSelector('[data-ek="fs"]', { timeout: 8000 }).catch(() => null);
      if (!fsBtn) errors.push(`[${where}] Infomonitor: Knopf „Vollbild“ fehlt`);
      else {
        await page.waitForFunction(() => document.querySelector('.eink-prev img'), null, { timeout: 15_000 }).catch(() => {});
        await fsBtn.click();
        const fsv = await page.waitForSelector('.ekfs .ekfs-img[src^="data:"]', { timeout: 8000 }).then(() => page.evaluate(() => {
          const el = document.querySelector('.ekfs'), r = el.getBoundingClientRect(), img = el.querySelector('.ekfs-img').getBoundingClientRect();
          const btns = [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((x) => x.width);
          return { cover: r.width >= innerWidth - 1 && r.height >= innerHeight - 1, img: img.height > innerHeight * 0.5, mode: el.classList.contains('ekfs-native') ? 'Fullscreen-API' : 'Rückfall', small: btns.filter((b) => b.width < 32 || b.height < 32).length, over: btns.some((b) => b.top < img.bottom - 1 && b.bottom > img.top + 1 && b.left < img.right - 1 && b.right > img.left + 1) };
        })).catch(() => null);
        if (!fsv) errors.push(`[${where}] Infomonitor-Vorschau öffnet nicht im Vollbild`);
        else {
          if (!fsv.cover) errors.push(`[${where}] Infomonitor-Vollbild deckt das Fenster nicht ab`);
          if (!fsv.img) errors.push(`[${where}] Infomonitor-Vollbild: Bild zu klein`);
          if (fsv.small) errors.push(`[${where}] Infomonitor-Vollbild: ${fsv.small} Knöpfe kleiner als 32 px`);
          if (fsv.over) errors.push(`[${where}] Infomonitor-Vollbild: Knöpfe verdecken das Bild`);
          await page.keyboard.press('ArrowRight');
          const n2 = await page.evaluate(() => document.querySelector('.ekfs-n')?.textContent ?? '');
          if (!n2.startsWith('2 /')) errors.push(`[${where}] Infomonitor-Vollbild: Pfeiltaste blättert nicht (${n2})`);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
          const after = await page.evaluate(() => ({ fs: !!document.querySelector('.ekfs'), modal: !!document.querySelector('.modal-eink') }));
          if (after.fs) errors.push(`[${where}] Infomonitor-Vollbild schließt nicht mit Esc`);
          if (!after.modal) errors.push(`[${where}] Esc im Vollbild schließt auch den Infomonitor-Dialog`);
          log(`${dk}: Grafik – ${nav.n} Navigationseinträge mit Symbolen, Seitenwechsel blendet ein, ${gl.n} Kursrichtungen mit Pfeil, Kontrast ok, Infomonitor-Vollbild (${fsv.mode})`);
        }
      }
      await page.evaluate(() => document.querySelectorAll('.modal-bg').forEach((m) => m.remove()));
      await page.evaluate(() => document.documentElement.classList.remove('modal-open'));
    } catch (e) { errors.push(`[${where}] ${e.message.split('\n')[0]}`); }
    // ---------------------------------------------------------------- Zeitungslayout, Kopfbild „Mein Tag“, Skeletons und leere Zustände
    // Zeitung (press.js): Zeitungskopf, Rubriken, Bildunterschriften, Kurstabellen, Infokasten, Kommentar mit Karikatur
    // (art/cartoon.js), Initialen; am Handy einspaltig, Tippziele ≥ 32 px, kein Querscrollen. Mein Tag (today.js): Kopfbild
    // gezeichnet, Kacheln mit Symbolen, Animation beim Erledigen (nicht bei „Animationen reduzieren“). skel.js: alle Formen
    // mit Live-Region; ohne Bewegung kein Schimmer.
    where = `${dk}/zeitungslayout`;
    try {
      const vis = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await vis('news');
      await page.waitForTimeout(300);
      await page.evaluate(() => document.querySelector('[data-act="newsTab"][data-tab="paper"]')?.click());
      await page.waitForSelector('.pr-paper .pr-mast.zk', { timeout: 10_000 });
      // die Abendausgabe (nicht die Wochenendausgabe aus dem Archiv): neueste tägliche Ausgabe
      await page.evaluate(() => { const b = [...document.querySelectorAll('.pr-archive [data-act="paperIssue"]')].find((x) => /Abend|Vorab/.test(x.textContent)); b?.click(); });
      await page.waitForTimeout(900);
      await clean();
      for (let y = 0; y < 9000; y += 600) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(60); }
      const z = await page.evaluate((phone) => {
        const p = document.querySelector('.pr-paper');
        const q = (s) => p.querySelectorAll(s).length;
        const toon = p.querySelector('.pr-cmt .pr-toon svg.cartoon');
        const g3 = p.querySelector('.pr-g3');
        const cols = g3 ? getComputedStyle(g3).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
        const small = [];
        if (phone) for (const el of p.querySelectorAll('.pr-kt-t .pr-mv, .pr-arch, .pr-brief, .pr-lead-logo')) { const r = el.getBoundingClientRect(); if (r.width && r.height < 31.5) small.push(`${el.className.split(' ')[0]} ${Math.round(r.height)} px`); }
        return { mast: q('.zk-ear') === 2 && q('.zk-bell') === 1, rub: q('.pr-rubrik'), cap: q('.zt-fig .zt-cap'), kt: q('.pr-kt-t'), box: q('.pr-box'), drop: q('.pr-drop'),
          toon: !!toon && /^Karikatur: /.test(toon.getAttribute('aria-label') ?? '') && !!p.querySelector('.pr-toon figcaption')?.textContent.trim(), cols, small: small.slice(0, 4),
          ow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      }, dk === 'phone');
      if (!z.mast) errors.push(`[${where}] Zeitungskopf ohne Ohren oder Glocke`);
      if (z.rub < 2 || z.cap < 1 || z.kt < 1 || z.box < 1 || z.drop < 1) errors.push(`[${where}] Zeitungslayout unvollständig (Rubriken ${z.rub}, Bildunterschriften ${z.cap}, Kurstabellen ${z.kt}, Infokästen ${z.box}, Initialen ${z.drop})`);
      if (!z.toon) errors.push(`[${where}] Kommentar ohne Karikatur mit Bildbeschreibung und Unterschrift`);
      if (dk === 'phone' && z.cols !== 1) errors.push(`[${where}] Zeitung am Handy nicht einspaltig (${z.cols} Spalten)`);
      if (dk !== 'phone' && z.cols < 2) errors.push(`[${where}] Zeitung am Desktop nicht mehrspaltig (${z.cols} Spalten)`);
      if (z.small.length) errors.push(`[${where}] Tippziele der Zeitung unter 32 px: ${z.small.join(' · ')}`);
      if (z.ow > 1) errors.push(`[${where}] Zeitung scrollt quer (${z.ow} px)`);
      // jede Karikatur: gültiges SVG, Bildbeschreibung, Größe
      const toons = await page.evaluate(async () => {
        const { cartoon, cartoonMotif } = await import('/js/art/cartoon.js');
        const out = [];
        for (const m of ['zins', 'parlament', 'bulle', 'baer', 'flaute', 'vorstand']) {
          const c = cartoon({ seed: `smoke-${m}`, motif: m, rate: 2.5 });
          const doc = new DOMParser().parseFromString(c.svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml');
          if (doc.querySelector('parsererror') || c.motif !== m || !c.caption || c.svg.length > 40_000) out.push(`${m} (${c.svg.length} Zeichen)`);
        }
        if (cartoonMotif({ comment: { title: 'Zinsentscheid', text: '' } }) !== 'zins' || cartoonMotif({ index: { change: 1.4 }, comment: { title: '', text: '' } }) !== 'bulle') out.push('Motivwahl');
        return out;
      });
      if (toons.length) errors.push(`[${where}] Karikaturen fehlerhaft: ${toons.join(', ')}`);
      // Mein Tag: Kopfbild und Kacheln
      where = `${dk}/meintag-kopf`;
      await vis('heute');
      await page.waitForSelector('#tdScene .td-scene-pic', { timeout: 8000 });
      await page.waitForTimeout(500);
      const t = await page.evaluate(() => {
        const s = document.querySelector('#tdScene .td-scene-pic');
        return { drawn: !!s?.querySelector('svg, img'), lbl: s?.getAttribute('aria-label') ?? '', g: document.querySelector('#tdScene .td-scene-g')?.textContent ?? '',
          tiles: document.querySelectorAll('#tdHead .td-k .td-k-ic').length, ow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      if (!t.drawn || !/^Illustration: /.test(t.lbl)) errors.push(`[${where}] Kopfbild nicht gezeichnet oder ohne Bildbeschreibung`);
      // Gruß nach Tageszeit (public/js/daytime.js): zwischen 0 und 5 Uhr „Hallo“ – sonst schlug der Smoke-Test nachts fehl
      if (!/^(Guten (Morgen|Tag|Abend)|Hallo)\b/.test(t.g)) errors.push(`[${where}] Kopfbild ohne Gruß (${t.g.slice(0, 30)})`);
      if (t.tiles < 3) errors.push(`[${where}] Kacheln ohne Symbole (${t.tiles})`);
      if (t.ow > 1) errors.push(`[${where}] Mein Tag scrollt quer (${t.ow} px)`);
      // erledigte Aufgabe: Eintrag verschwindet aus der Liste → Haken an „Zu tun“; mit „Animationen reduzieren“ nicht
      const anim = await page.evaluate(async () => {
        const { S, changed } = await import('/js/state.js');
        const { setReducedMotion } = await import('/js/fx/motion.js');
        const one = async (reduce) => {
          setReducedMotion(reduce);
          const it = (S.todo?.items ?? []).find((i) => ['urgent', 'today', 'claim'].includes(i.group) && i.area !== 'onboarding');
          if (!it) return null;
          const keep = S.todo;
          // jede Einfügung von .td-burst mitschreiben (auch eine kurze, die zwischen zwei Abfragen wieder verschwindet)
          let shown = false;
          const hit = (n) => n.nodeType === 1 && (n.matches?.('.td-burst') || n.querySelector?.('.td-burst'));
          const mo = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (hit(n)) shown = true; });
          mo.observe(document.body, { childList: true, subtree: true });
          S.todo = { ...keep, items: keep.items.filter((i) => i !== it) };
          changed('todo');
          // bis zu 2,5 s warten (unter Last in der CI kommt der Neuaufbau deutlich später)
          for (let w = 0; w < 2500 && !shown; w += 20) { await new Promise((r) => setTimeout(r, 20)); shown ||= !!document.querySelector('#tdHead .td-burst'); }
          mo.disconnect();
          S.todo = keep; changed('todo');
          await new Promise((r) => setTimeout(r, 1200));
          return shown;
        };
        const on = await one(false), off = await one(true);
        setReducedMotion(null);
        return { on, off };
      });
      if (anim.on === null) log(`${dk}: Mein Tag – keine fällige Aufgabe für die Erledigt-Animation`);
      else {
        if (!anim.on) errors.push(`[${where}] keine Animation beim Erledigen einer Aufgabe`);
        if (anim.off) errors.push(`[${where}] Animation trotz „Animationen reduzieren“`);
      }
      // Skeletons und leere Zustände (gemeinsame Hilfsfunktionen)
      where = `${dk}/skeleton`;
      const sk = await page.evaluate(async () => {
        const { skelHtml, SKEL_KINDS } = await import('/js/skel.js');
        const { emptyArt } = await import('/js/art.js');
        const { setReducedMotion } = await import('/js/fx/motion.js');
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:0;top:0;width:100%;visibility:hidden';
        document.body.append(host);
        const bad = [];
        for (const k of SKEL_KINDS) {
          host.innerHTML = skelHtml(k);
          const el = host.firstElementChild;
          if (el.getAttribute('role') !== 'status' || el.getAttribute('aria-busy') !== 'true' || !el.querySelector('.sr')?.textContent.trim()) bad.push(`${k}: ohne Live-Region`);
          if (el.getBoundingClientRect().height < 20) bad.push(`${k}: leer`);
          if (el.scrollWidth > host.clientWidth + 1) bad.push(`${k}: zu breit`);
        }
        host.innerHTML = skelHtml('list');
        setReducedMotion(true);
        const still = getComputedStyle(host.querySelector('.skel > [aria-hidden]')).animationName;
        setReducedMotion(null);
        if (still !== 'none') bad.push(`Schimmer trotz „Animationen reduzieren“ (${still})`);
        host.innerHTML = emptyArt('news', 'Leer.', { size: 'sm', cls: 'x-test' });
        if (!host.querySelector('.empty-art.ea-sm.x-test .ea-pic')) bad.push('emptyArt ohne Bild oder Klasse');
        host.remove();
        return { bad, n: SKEL_KINDS.length };
      });
      if (sk.bad.length) errors.push(`[${where}] ${sk.bad.join(' · ')}`);
      log(`${dk}: Zeitungslayout (${z.rub} Rubriken, ${z.kt} Kurstabellen, Karikatur, ${z.cols} Spalten), Mein-Tag-Kopfbild mit ${t.tiles} Kacheln, ${sk.n} Skeleton-Formen geprüft`);
      await clean();
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Bewegtes Wetter (Nachrichtenbilder und Karte)
    // Lesemodus: Animationsebene in voller Stufe über dem unveränderten Bild; Liste: höchstens 3 bewegte Bilder, dezent;
    // „Wetter animieren: aus“ und „Animationen reduzieren“ lassen alles still; Karte: Wetterebene mit Knopf, Wahl gemerkt.
    where = `${dk}/wetteranimation`;
    try {
      const go = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await clean();
      await go('news');
      await page.waitForTimeout(500);
      await page.evaluate(() => document.querySelector('[data-act="newsTab"][data-tab="news"]')?.click());
      await page.waitForSelector('.ill-thumb .ill', { state: 'attached', timeout: 10_000 });
      await page.evaluate(() => document.querySelector('.ill-thumb')?.scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(900);
      const li = await page.evaluate(() => ({ n: document.querySelectorAll('.ill-thumb .ill > .wfx').length, full: document.querySelectorAll('.ill-thumb .wfx[data-l="2"]').length, ow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
      if (li.n > 3) errors.push(`[${where}] ${li.n} Listenbilder bewegen sich gleichzeitig (höchstens 3)`);
      if (li.full) errors.push(`[${where}] Listenbild in voller Stufe statt dezent`);
      if (li.ow > 1) errors.push(`[${where}] Wetterebene lässt die Liste quer scrollen (${li.ow} px)`);
      await page.evaluate(() => document.querySelector('.ill-thumb')?.click());
      // Titelbild: altes Inline-SVG oder fertig dekodiertes Rasterbild der Stufe 3
      await page.waitForFunction(() => { const el = document.querySelector('.ill-read .ill-hero .ill'); const im = el?.querySelector(':scope > img.ill-img'); return !!(el?.querySelector(':scope > svg') || (im && im.complete && im.naturalWidth >= 160)); }, null, { timeout: 5_000 });
      await page.waitForTimeout(700);
      const rd = await page.evaluate(() => { const ill = document.querySelector('.ill-hero .ill'), x = ill?.querySelector(':scope > .wfx'); return { has: !!x, l: x?.dataset.l, hidden: x?.getAttribute('aria-hidden'), svg: !!ill?.querySelector(':scope > svg') || !!(ill?.querySelector(':scope > img.ill-img')?.naturalWidth), lbl: ill?.getAttribute('aria-label') ?? '', bad: x ? [...x.querySelectorAll('*')].filter((e) => /blur|turbulence/i.test(getComputedStyle(e).filter)).length : 0 }; });
      // Szenen ohne bewegtes Wetter (Innenraum, klarer Tag ohne Sonne) haben keine Ebene: dann nur prüfen, dass das Bild steht
      if (rd.has && (rd.l !== '2' || rd.hidden !== 'true')) errors.push(`[${where}] Animationsebene im Lesemodus falsch (Stufe ${rd.l}, aria-hidden ${rd.hidden})`);
      if (!rd.svg || !/^Illustration: /.test(rd.lbl)) errors.push(`[${where}] Titelbild im Lesemodus fehlt neben der Animationsebene`);
      if (rd.bad) errors.push(`[${where}] Animationsebene nutzt Filter`);
      // Bewegtbild (art/v3/film.js): großes Stufe-3-Bild bekommt Akteure, Kamera und Korn als eigene Ebene
      const v3hero = await page.evaluate(() => !!document.querySelector('.ill-hero .ill[data-v3]') && !window.__wiboArt?.foto?.off);
      if (v3hero) {
        const mv = await page.waitForSelector('.ill-hero .ill > .wmv.on', { state: 'attached', timeout: 15_000 }).then(() => true).catch(() => false);
        if (!mv) errors.push(`[${where}] Bewegtbild im Lesemodus fehlt`);
        else {
          const m = await page.evaluate(() => { const x = document.querySelector('.ill-hero .ill > .wmv'); return { n: (x.innerHTML.match(/animation:/g) ?? []).length, bad: [...x.querySelectorAll('*')].filter((e) => getComputedStyle(e).filter !== 'none').length, cv: x.querySelectorAll('canvas[data-c]').length, empty: [...x.querySelectorAll('canvas')].filter((c) => !c.width || !c.height).length }; });
          if (m.n > 25) errors.push(`[${where}] Bewegtbild mit ${m.n} bewegten Elementen (höchstens 25)`);
          if (m.bad) errors.push(`[${where}] Bewegtbild nutzt Filter`);
          if (!m.cv || m.empty) errors.push(`[${where}] Bewegtbild ohne Bilder (${m.cv} Flächen, ${m.empty} leer)`);
          log(`${where}: Bewegtbild – ${m.n} bewegte Elemente, ${m.cv} Flächen`);
        }
      }
      await page.evaluate(() => { localStorage.setItem('wibo.wxAnim', '"aus"'); document.dispatchEvent(new CustomEvent('wibo:wxanim')); });
      await page.waitForTimeout(300);
      if (await page.evaluate(() => document.querySelectorAll('.wfx').length)) errors.push(`[${where}] „Wetter animieren: aus“ lässt Bilder weiterlaufen`);
      if (await page.evaluate(() => document.querySelectorAll('.wmv').length)) errors.push(`[${where}] „Wetter animieren: aus“ lässt das Bewegtbild laufen`);
      await page.evaluate(() => { localStorage.setItem('wibo.wxAnim', '"an"'); localStorage.setItem('wibo.reduceMotion', 'true'); document.dispatchEvent(new CustomEvent('wibo:motion')); });
      await page.waitForTimeout(300);
      if (await page.evaluate(() => document.querySelectorAll('.wfx').length)) errors.push(`[${where}] „Animationen reduzieren“ lässt Wetter weiterlaufen`);
      if (await page.evaluate(() => document.querySelectorAll('.wmv').length)) errors.push(`[${where}] „Animationen reduzieren“ lässt das Bewegtbild laufen`);
      await page.evaluate(() => { localStorage.removeItem('wibo.reduceMotion'); document.dispatchEvent(new CustomEvent('wibo:motion')); });
      await page.keyboard.press('Escape');
      await clean();
      // Karte: Wetterebene über dem SVG, folgt dem Zoom, Knopf blendet aus und merkt sich die Wahl
      await go('heute');
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('#v-heute [data-act="wiboMapOpen"]')?.click());
      await page.waitForSelector('.map-modal .map-svg', { timeout: 12_000 });
      await page.waitForTimeout(500);
      const m0 = await page.evaluate(() => { const k = document.querySelector('.map-modal wibo-karte'), l = k?.querySelector('.map-wxl'), b = k?.querySelector('.map-wxb'); const r = b?.getBoundingClientRect(); return { l: !!l, n: l?.children.length ?? 0, tf: l?.style.transform ?? '', run: k?.classList.contains('wx-run'), b: !!b, pr: b?.getAttribute('aria-pressed'), bh: r?.height ?? 0, bw: r?.width ?? 0 }; });
      if (!m0.l || !m0.n) errors.push(`[${where}] Wetterebene der Karte fehlt`);
      else {
        if (!m0.b || m0.pr !== 'true') errors.push(`[${where}] Knopf „Wetter“ fehlt oder ist nicht gedrückt (${m0.pr})`);
        if (m0.bh < 31.5 || m0.bw < 31.5) errors.push(`[${where}] Knopf „Wetter“ kleiner als 32 px (${Math.round(m0.bw)} × ${Math.round(m0.bh)})`);
        if (!m0.run) errors.push(`[${where}] Wetterebene bewegt sich auf der sichtbaren Karte nicht`);
        await page.evaluate(() => document.querySelector('.map-modal [data-zoom="in"]')?.click());
        await page.waitForTimeout(300);
        // während des Übergangs ausgeblendet, danach neu gelegt
        await page.waitForFunction(() => !document.querySelector('.map-modal wibo-karte')?.classList.contains('wx-mv'), null, { timeout: 4000 }).catch(() => {});
        const tf1 = await page.evaluate(() => document.querySelector('.map-modal .map-wxl')?.style.transform ?? '');
        if (tf1 === m0.tf) errors.push(`[${where}] Wetterebene folgt dem Zoom nicht (${tf1})`);
        await page.evaluate(() => document.querySelector('.map-modal .map-wxb')?.click());
        await page.waitForTimeout(200);
        const m1 = await page.evaluate(() => ({ off: document.querySelector('.map-modal wibo-karte').classList.contains('wx-off'), vis: getComputedStyle(document.querySelector('.map-modal .map-wxl')).display, pr: document.querySelector('.map-modal .map-wxb').getAttribute('aria-pressed'), st: localStorage.getItem('wibo.mapWx'), vb: document.querySelector('.map-modal svg.map-svg').getAttribute('viewBox') }));
        if (!m1.off || m1.vis !== 'none' || m1.pr !== 'false' || m1.st !== 'false') errors.push(`[${where}] Knopf „Wetter“ blendet die Ebene nicht aus (${JSON.stringify(m1)})`);
        if (m1.vb === '0 0 1000 760') errors.push(`[${where}] Ausblenden des Wetters setzt den Zoom zurück`);
        await page.evaluate(() => document.querySelector('.map-modal .map-wxb')?.click());
        await page.evaluate(() => document.querySelector('.map-modal [data-zoom="reset"]')?.click());
      }
      await clean();
      log(`${dk}: Wetteranimation: ${li.n} Listenbilder dezent, Lesemodus ${rd.has ? `Stufe ${rd.l}` : 'ohne bewegtes Wetter'}, Karte mit ${m0.n} Wetterelementen, Knopf und Zoom in Ordnung`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Vorschläge vom reMarkable: Symbol im Kopf, Einblendung, Seitenleiste
    // Testhaken (nur NODE_ENV=test, Spielleitung): Kopplung ohne Cloud und ein Formular mit Vorschlägen (remarkable/hinweis.js)
    where = `${dk}/remarkable-hinweis`;
    try {
      // frisch laden: Dialoge und Porträts der vorigen Schritte liegen sonst über der Seite
      await page.goto(`${BASE}/`);
      await page.waitForSelector('[data-act="view"]', { state: 'attached', timeout: 15_000 });
      await page.waitForTimeout(800);
      await clean();
      const go = (v) => page.evaluate((v) => ([...document.querySelectorAll(`[data-act="view"][data-view="${v}"]`)].find((x) => x.offsetParent !== null) ?? document.querySelector(`[data-act="view"][data-view="${v}"]`))?.click(), v);
      await go('heute');
      const made = await post('/api/remarkable/test/vorschlaege', {}, token);
      if (!(made.n >= 2)) errors.push(`[${where}] Testhaken lieferte keine Vorschläge (${JSON.stringify(made)})`);
      // Symbol im Kopf: kommt live mit „Mein Tag“ (Nachricht „todo“)
      await page.waitForFunction((n) => { const b = document.getElementById('rmHintBtn'); return b && !b.hidden && b.offsetParent !== null && document.getElementById('rmHintN')?.textContent === String(n); }, made.n, { timeout: 20_000 });
      const bd = await page.evaluate(() => { const b = document.getElementById('rmHintBtn'), r = b.getBoundingClientRect(), bell = document.getElementById('bellBtn'); return { label: b.getAttribute('aria-label'), h: r.height, w: r.width, right: r.right, W: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, nextToBell: b.nextElementSibling === bell }; });
      if (!/^Vom reMarkable: \d+ Vorschläge zu bestätigen$/.test(bd.label ?? '')) errors.push(`[${where}] Beschriftung des Symbols: ${bd.label}`);
      if (!bd.nextToBell) errors.push(`[${where}] Symbol steht nicht neben der Glocke`);
      if (bd.h < 31.5 || bd.w < 31.5) errors.push(`[${where}] Symbol kleiner als 32 px (${Math.round(bd.w)} × ${Math.round(bd.h)})`);
      if (bd.right > bd.W + 1 || bd.sw > bd.W + 1) errors.push(`[${where}] Kopf mit Symbol breiter als der Bildschirm (${bd.sw} > ${bd.W} px)`);
      // Einblendung unten rechts: Text, Hervorhebung des bewegten Kurses, zwei Knöpfe; bleibt stehen
      await page.waitForSelector('#rmHintToast', { timeout: 5000 });
      await page.waitForTimeout(5500);
      const tt = await page.evaluate(() => { const el = document.getElementById('rmHintToast'); if (!el) return null; const r = el.getBoundingClientRect(); return { text: el.querySelector('.rmh-t-title')?.textContent ?? '', moved: el.classList.contains('rmh-moved'), btns: [...el.querySelectorAll('[data-rmh]')].map((b) => b.textContent.trim()), right: r.right, bottom: r.bottom, W: innerWidth, H: innerHeight }; });
      if (!tt) errors.push(`[${where}] Einblendung verschwindet von selbst`);
      else {
        if (!/^Vom reMarkable: \d+ Vorschläge – \d+ Orders/.test(tt.text)) errors.push(`[${where}] Text der Einblendung: „${tt.text}“`);
        if (!tt.moved) errors.push(`[${where}] Kursbewegung über 3 % nicht hervorgehoben`);
        if (tt.btns.join('|') !== 'Jetzt prüfen|Später') errors.push(`[${where}] Knöpfe der Einblendung: ${tt.btns.join(', ')}`);
        if (tt.right > tt.W + 1 || tt.bottom > tt.H + 1 || tt.right < tt.W * 0.6) errors.push(`[${where}] Einblendung nicht unten rechts im Bild (${Math.round(tt.right)}/${Math.round(tt.bottom)})`);
      }
      // „Mein Tag“: Eintrag in der Liste, zählt zu „zu tun“, ohne „Für heute ausblenden“
      const td = await page.evaluate(() => { const li = document.querySelector('#tdList .td-item[data-id="rm-vorschlaege"]'); return { li: !!li, hide: !!li?.querySelector('.td-hide'), next: document.querySelector('#tdNext')?.textContent ?? '' }; });
      if (!td.li) errors.push(`[${where}] Eintrag in „Mein Tag“ fehlt`);
      if (td.hide) errors.push(`[${where}] Eintrag lässt sich ausblenden`);
      if (td.next.trim() && !/Vom reMarkable/.test(td.next)) errors.push(`[${where}] „Als Nächstes“ zeigt nicht die Vorschläge: ${td.next.trim().slice(0, 80)}`);
      await shot('rm-toast');
      // „Jetzt prüfen“ → Seitenleiste über der Seite (am Handy ganzer Bildschirm), Fokus darin
      await page.click('#rmHintToast [data-rmh="jetzt"]');
      await page.waitForSelector('.rmh-drawer .rmb-prop.rmb-offen [data-rmb="ok"]', { timeout: 10_000 });
      await page.waitForTimeout(400);   // Einblenden der Leiste abwarten
      const dr = await page.evaluate(() => { const m = document.querySelector('.rmh-drawer'), r = m.getBoundingClientRect(); return { toast: !!document.getElementById('rmHintToast'), l: r.left, w: r.width, h: r.height, right: r.right, W: innerWidth, H: innerHeight, focus: m.contains(document.activeElement), modal: m.getAttribute('aria-modal'), unklar: !!m.querySelector('.rmb-unklar .rmb-open') || !m.querySelector('.rmb-unklar') }; });
      if (dr.toast) errors.push(`[${where}] Einblendung bleibt nach „Jetzt prüfen“ stehen`);
      if (!dr.focus || dr.modal !== 'true') errors.push(`[${where}] Seitenleiste ohne Fokus bzw. nicht modal`);
      if (Math.abs(dr.right - dr.W) > 1 || Math.abs(dr.h - dr.H) > 1) errors.push(`[${where}] Seitenleiste nicht rechts über die ganze Höhe (${Math.round(dr.l)}–${Math.round(dr.right)} × ${Math.round(dr.h)})`);
      if (dk === 'phone' ? dr.w < dr.W - 1 : dr.w > 500) errors.push(`[${where}] Breite der Seitenleiste ${Math.round(dr.w)} px`);
      if (!dr.unklar) errors.push(`[${where}] unklarer Vorschlag ohne Auswahl`);
      await shot('rm-drawer');
      // einen klaren Vorschlag bestätigen: Karte wird „bestätigt“, Zahl im Kopf sinkt
      await page.click('.rmh-drawer .rmb-prop.rmb-offen [data-rmb="ok"]');
      await page.waitForSelector('.rmh-drawer .rmb-prop.rmb-bestaetigt', { timeout: 10_000 });
      await page.waitForFunction((n) => document.getElementById('rmHintN')?.textContent === String(n), made.n - 1, { timeout: 10_000 }).catch(() => errors.push(`[${where}] Zahl im Kopf sinkt nach dem Bestätigen nicht`));
      const fx = await page.evaluate(() => document.querySelector('.rmh-drawer')?.contains(document.activeElement));
      if (!fx) errors.push(`[${where}] Fokus verlässt nach dem Bestätigen die Seitenleiste`);
      // Escape schließt, Fokus kehrt zurück
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.rmh-drawer'), null, { timeout: 3000 }).catch(() => errors.push(`[${where}] Escape schließt die Seitenleiste nicht`));
      // Symbol im Kopf öffnet die Liste direkt; nach Neuladen keine Einblendung für denselben Stapel
      await page.click('#rmHintBtn');
      await page.waitForSelector('.rmh-drawer .rmb-prop', { timeout: 10_000 }).catch(() => errors.push(`[${where}] Symbol im Kopf öffnet die Liste nicht`));
      await page.keyboard.press('Escape');
      await page.reload();
      await page.waitForFunction(() => { const b = document.getElementById('rmHintBtn'); return b && !b.hidden; }, null, { timeout: 20_000 });
      await page.waitForTimeout(1500);
      if (await page.evaluate(() => !!document.getElementById('rmHintToast'))) errors.push(`[${where}] Einblendung nach Neuladen für denselben Stapel wieder da`);
      await clean();
      log(`${dk}: reMarkable-Hinweis: Symbol (${made.n}), Einblendung, Seitenleiste, Bestätigen und Escape in Ordnung`);
    } catch (e) { errors.push(`[${where}] ${e.message}`); }
    // ---------------------------------------------------------------- Admin
    where = `${dk}/admin`;
    await page.goto(`${BASE}/admin.html`);
    await page.waitForSelector('#aNav [data-sec]', { timeout: 10_000 });
    await page.waitForTimeout(1000);
    let secs = 0;
    for (const s of ADMIN_SECS) {
      where = `${dk}/admin/${s}`;
      const ok = await page.evaluate((s) => { const b = document.querySelector(`#aNav [data-sec="${s}"]`); if (b) b.click(); return !!b; }, s);
      if (!ok) { errors.push(`[${where}] Bereich fehlt`); continue; }
      await page.waitForTimeout(700);
      const empty = await page.evaluate((s) => !(document.getElementById(`sec-${s}`)?.textContent.trim()), s);
      if (empty) errors.push(`[${where}] Bereich bleibt leer`);
      if (s === 'werkstatt') {   // Text-Werkstatt: einen Zweck öffnen und eine Vorschau erzeugen
        await page.evaluate(() => document.querySelector('#werkList [data-a="werkSel"]')?.click());
        await page.waitForTimeout(700);
        await page.evaluate(() => document.querySelector('#werkDet [data-a="werkPv"]')?.click());
        await page.waitForTimeout(700);
      }
      // Statuskopf, kein Querscrollen, am Handy Tippziele ≥ 32 px – je Bereich und Unter-Reiter
      if (!await page.evaluate((s) => !!document.querySelector(`#sec-${s} .ad-head .td-kpi`), s)) errors.push(`[${where}] Statuskopf (.ad-head) fehlt`);
      for (const sub of ADMIN_SUBS[s] ?? [null]) {
        if (sub) { await page.evaluate(([g, sub]) => document.querySelector(`[data-group="${g}"][data-subtab="${sub}"]`)?.click(), [s, sub]); await page.waitForTimeout(300); }
        const g = await page.evaluate((phone) => {
          document.querySelectorAll('.toasts > *, .modal-bg').forEach((m) => m.remove());   // Meldungen schweben über der Seite
          const W = document.documentElement.clientWidth, wide = [], small = [];
          // Inhalt zugeklappter Faltbereiche ist nicht sichtbar (Chrome rechnet ihn trotzdem aus)
          const folded = (el) => { for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) if (!d.open && !el.closest('summary')?.parentElement?.isSameNode(d)) return true; return false; };
          for (const el of document.querySelectorAll('#adminMain *')) {
            if (el.closest('.scroll-x, .subtabs, .set-nav') || el.offsetParent === null || folded(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.width && r.right > W + 1) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
          }
          if (phone) {
            for (const el of document.querySelectorAll('#adminMain :is(.btn, summary, .td-more, [role=tab], select, .linkish, .link-btn, .ad-chip), #aNav button')) {
              const r = el.getBoundingClientRect();
              if (r.width && r.height && r.height < 31.5 && el.offsetParent !== null && !folded(el)) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.height)} px „${el.textContent.trim().slice(0, 20)}“`);
            }
          }
          return { sw: document.documentElement.scrollWidth, W, wide: [...new Set(wide)].slice(0, 5), small: [...new Set(small)].slice(0, 5) };
        }, dk === 'phone');
        const w = sub ? `${where}/${sub}` : where;
        if (g.sw > g.W + 1 || g.wide.length) errors.push(`[${w}] Seite breiter als der Bildschirm (${g.sw} > ${g.W} px): ${g.wide.join(', ')}`);
        if (g.small.length) errors.push(`[${w}] Tippziele unter 32 px: ${g.small.join(' · ')}`);
      }
      secs++;
      await shot(`admin-${s}`);
    }
    log(`${dk}: ${secs} Admin-Bereiche geöffnet – Statuskopf, ohne Querscrollen${dk === 'phone' ? ', Tippziele ≥ 32 px' : ''}`);
    await ctx.close();
  }
  await browser.close();
} catch (e) {
  errors.push(`Abbruch: ${e.message}`);
}

if (errors.length) {
  failed = true;
  console.error(`\n${errors.length} Fehler:`);
  for (const e of [...new Set(errors)]) console.error(`  ${e}`);
}
log(failed ? 'FEHLGESCHLAGEN' : 'alles in Ordnung');
clearTimeout(deadline);
await finish(failed ? 1 : 0);
