// Überlauf-Prüfung der Oberfläche: Läuft Text irgendwo über seinen Kasten hinaus?
//
//   node scripts/overflow-audit.mjs --base http://127.0.0.1:8080 --user Anna --pass … [--admin] [--only desk|phone]
//                                   [--no-stress] [--views heute,markt] [--out bericht.json] [--shots ordner]
//
// Öffnet Spiel (und mit --admin das Admin) auf Desktop (1440 px) und iPhone (390 px), klickt jede Ansicht und jeden
// Reiter (Unteransicht) an und sucht:
//   - Text, der rechts/links über die Innenkante (Padding) seines Kastens (Karte, Kachel, Zelle, Knopf …) hinausragt,
//   - Elemente mit overflow:hidden, deren Inhalt ohne Auslassungspunkte abgeschnitten wird (scrollWidth > clientWidth),
//   - waagerechtes Überlaufen der ganzen Seite.
// Gewolltes Scrollen (overflow-x auto/scroll) und Auslassungspunkte (text-overflow: ellipsis) gelten nicht als Fund.
// „Stress“ (Standard): Antworten vom Server werden im Browser so verändert, dass lange Werte entstehen – lange Namen,
// Beträge in Milliarden, winzige Prozente. Daran zeigt sich, wo feste Breiten zu knapp sind. Am Server ändert sich nichts.
// Braucht Playwright (Entwicklungswerkzeug, nicht Teil der Abhängigkeiten). Exit-Code 1 bei Funden.
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';

const { values: a } = parseArgs({
  options: {
    base: { type: 'string', default: process.env.AUDIT_BASE ?? 'http://127.0.0.1:8080' },
    user: { type: 'string', default: process.env.AUDIT_USER ?? '' },
    pass: { type: 'string', default: process.env.AUDIT_PASS ?? '' },
    admin: { type: 'boolean', default: false },
    only: { type: 'string', default: '' },
    'no-stress': { type: 'boolean', default: false },
    views: { type: 'string', default: '' },
    out: { type: 'string', default: '' },
    shots: { type: 'string', default: '' },
    theme: { type: 'string', default: '' },
  },
});
if (!a.user || !a.pass) { console.error('Bitte --user und --pass angeben (oder AUDIT_USER/AUDIT_PASS).'); process.exit(2); }

let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch {
  try { pw = await import('playwright'); } catch { console.error('Playwright fehlt (npm i -D playwright, danach npx playwright install chromium).'); process.exit(2); }
}
const { chromium, devices } = pw;

const GAME_VIEWS = ['heute', 'markt', 'handeln', 'depot', 'termine', 'parlament', 'battles', 'clans', 'fortschritt', 'community', 'post', 'news', 'hilfe', 'mehr'];
const ADMIN_SECS = ['overview', 'settings', 'players', 'control', 'moderation', 'bots', 'ki', 'bugs', 'log'];
const views = a.views ? a.views.split(',') : GAME_VIEWS;
const devs = [
  ['desk', { viewport: { width: 1440, height: 900 } }],
  ['phone', { ...devices['iPhone 13'] }],
].filter(([k]) => !a.only || a.only === k);

// ---------------------------------------------------------------- im Browser: lange Werte erzwingen
function stressInit() {
  const LONG = ' Landesbeteiligungs- und Verwaltungsgesellschaft Wiborien';
  const NAME = /^(name|title|headline|company|companyName|fullName|clanName|partyName|label|indexName|ministry|playerName|by|holder)$/;
  const MONEY = /^(equity|cash|value|available|price|last|bid|ask|open|high|low|close|prevClose|marketCap|mcap|cap|volume|turnover|notional|realized|pnl|dayPnL|fees|nav|startCash|longValue|shortValue|shortCapacity|amount|balance|budget|debt|revenue|profit|eps|dividends|paid|total|sum|fundValue|derivValue)$/;
  const TINY = /(^pct$|Pct$|^share$|^stake$|^weight$|^ratio$|^yield$|^rate$)/;
  const seen = new WeakSet();
  const walk = (o, depth = 0) => {
    if (!o || typeof o !== 'object' || seen.has(o) || depth > 12) return o;
    seen.add(o);
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === 'string' && NAME.test(k) && v.length > 1 && v.length < 50 && !/^[a-z]+$/.test(v)) o[k] = v + LONG;
      else if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
        if (MONEY.test(k)) o[k] = v * 12345.6789;
        else if (TINY.test(k)) o[k] = v * 0.000123;
      } else if (v && typeof v === 'object') walk(v, depth + 1);
    }
    return o;
  };
  window.__stress = walk;
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    addEventListener(type, fn, ...r) {
      if (type !== 'message') return super.addEventListener(type, fn, ...r);
      return super.addEventListener(type, (ev) => {
        let data = ev.data;
        try { data = JSON.stringify(walk(JSON.parse(ev.data))); } catch { /* unverändert */ }
        fn.call(this, new MessageEvent('message', { data }));
      }, ...r);
    }
  };
  const f = window.fetch;
  window.fetch = async (...args) => {
    const r = await f(...args);
    if (!(r.headers.get('content-type') ?? '').includes('json')) return r;
    try { const j = walk(await r.clone().json()); return new Response(JSON.stringify(j), { status: r.status, statusText: r.statusText, headers: r.headers }); } catch { return r; }
  };
}

// ---------------------------------------------------------------- im Browser: Funde suchen
function scan(where) {
  const out = [];
  const px = (v) => parseFloat(v) || 0;
  const SKIP = '.sr, svg, canvas, script, style, .tk-track, .tk-viewport, .spl-run, .logo-sprite, .toasts, [aria-hidden="true"]';
  const sig = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 4; e = e.parentElement, i++) {
      parts.unshift(e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${[...e.classList].slice(0, 2).map((c) => `.${c}`).join('')}`);
      if (e.id) break;
    }
    return parts.join(' > ');
  };
  const isBox = (cs) => px(cs.borderLeftWidth) + px(cs.borderRightWidth) > 0 || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none';
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) out.push({ where, kind: 'seite', sel: 'html', over: doc.scrollWidth - doc.clientWidth, text: '' });

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const range = document.createRange();
  const done = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP) || p.closest('[hidden]') || !visible(p)) continue;
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) continue;
    const L = Math.min(...rects.map((r) => r.left)), R = Math.max(...rects.map((r) => r.right));
    // Vorfahren hoch: gewolltes Scrollen → ok; Abschneiden → prüfen; erster sichtbarer Kasten → Innenkante prüfen
    for (let e = p; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      // absichtlich versetzte Schilder (Zähler am Glockensymbol u. ä.) sind kein Überlauf
      if (cs.position === 'absolute' || cs.position === 'fixed') break;
      const ox = cs.overflowX;
      if (ox === 'auto' || ox === 'scroll') break;
      const box = e.getBoundingClientRect();
      if (ox === 'hidden' || ox === 'clip') {
        const ell = getComputedStyle(p).textOverflow === 'ellipsis' || cs.textOverflow === 'ellipsis';
        if (!ell && (R > box.right + 1 || L < box.left - 1)) {
          const k = `cut|${sig(e)}`;
          if (!done.has(k)) { done.add(k); out.push({ where, kind: 'abgeschnitten', sel: sig(e), over: Math.round(Math.max(R - box.right, box.left - L)), text: n.data.trim().slice(0, 60) }); }
        }
        break;
      }
      const pd = e.parentElement ? getComputedStyle(e.parentElement).display : '';
      const cell = e.tagName === 'TD' || e.tagName === 'TH' || /grid|flex/.test(pd);   // Zelle: Nachbarn stehen direkt daneben
      if ((e !== p && isBox(cs)) || cell || /\b(card|tile|chip|badge|kpi|modal|btn)\b/.test(e.className)) {
        const inR = box.right - px(cs.paddingRight) - px(cs.borderRightWidth), inL = box.left + px(cs.paddingLeft) + px(cs.borderLeftWidth);
        const over = Math.max(R - inR, inL - L);
        // 1 px Spielraum für Rundung; Kästen ohne Innenabstand: gegen die Außenkante
        if (over > 1.5 && (R > box.right + 0.5 || L < box.left - 0.5 || px(cs.paddingRight) + px(cs.paddingLeft) > 0)) {
          const k = `box|${sig(e)}|${sig(p)}`;
          if (!done.has(k)) { done.add(k); out.push({ where, kind: cell && !isBox(cs) ? 'über Zelle' : 'über Kasten', sel: `${sig(e)}  ⟵  ${sig(p)}`, over: Math.round(over), text: n.data.trim().slice(0, 60) }); }
        }
        break;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- Ablauf
async function login() {
  const r = await fetch(`${a.base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: a.base }, body: JSON.stringify({ name: a.user, password: a.pass }) });
  const j = await r.json().catch(() => ({}));
  if (!j.token) { console.error(`Anmeldung fehlgeschlagen: ${j.error ?? r.status}`); process.exit(2); }
  return j.token;
}
const settle = (page, ms = 700) => page.waitForTimeout(ms);
const cleanUi = (page) => page.evaluate(() => document.querySelectorAll('.modal-bg, .tour, #splash, .cel-wrap, .toasts > *').forEach((m) => m.remove())).catch(() => {});

async function tabsIn(page, root) {
  return page.evaluate((root) => {
    const r = document.querySelector(root) ?? document;
    return [...r.querySelectorAll('[role="tab"], [data-subtab], [data-setcat]')].filter((b) => b.offsetParent !== null).map((b, i) => i);
  }, root);
}
async function clickTab(page, root, i) {
  return page.evaluate(([root, i]) => {
    const r = document.querySelector(root) ?? document;
    const b = [...r.querySelectorAll('[role="tab"], [data-subtab], [data-setcat]')].filter((x) => x.offsetParent !== null)[i];
    if (!b) return null; b.click(); return (b.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
  }, [root, i]);
}

const token = await login();
const browser = await chromium.launch();
const finds = [];
for (const [dk, dopt] of devs) {
  const ctx = await browser.newContext({ ...dopt, bypassCSP: true });
  await ctx.addInitScript(([t, theme]) => {
    localStorage.setItem('wibo.token', t); localStorage.setItem('wibo.visited', '1'); localStorage.setItem('wibo.simpleChosen', '1');
    if (theme) localStorage.setItem('wibo.theme', JSON.stringify(theme));
  }, [token, a.theme]);
  if (!a['no-stress']) await ctx.addInitScript(stressInit);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.warn(`[${dk}] Seitenfehler: ${e.message}`));
  const shot = async (name) => { if (a.shots) { mkdirSync(a.shots, { recursive: true }); await page.screenshot({ path: `${a.shots}/${dk}-${name}.png`, fullPage: true }).catch(() => {}); } };

  await page.goto(`${a.base}/`); await settle(page, 2500); await cleanUi(page);
  for (const v of views) {
    const ok = await page.evaluate((v) => { const b = document.querySelector(`[data-act="view"][data-view="${v}"]`); if (b) b.click(); return !!b; }, v);
    if (!ok) continue;
    await settle(page, 1200); await cleanUi(page);
    finds.push(...await page.evaluate(scan, `${dk}/${v}`));
    await shot(v);
    const root = `#v-${v}`;
    const tabs = await tabsIn(page, root);
    for (const i of tabs.slice(1)) {
      const name = await clickTab(page, root, i);
      if (!name) continue;
      await settle(page); await cleanUi(page);
      finds.push(...await page.evaluate(scan, `${dk}/${v}/${name}`));
    }
    if (tabs.length) await clickTab(page, root, 0);
  }
  if (a.admin) {
    await page.goto(`${a.base}/admin.html`); await settle(page, 2000); await cleanUi(page);
    for (const s of ADMIN_SECS) {
      const ok = await page.evaluate((s) => { const b = document.querySelector(`#aNav [data-sec="${s}"]`); if (b) b.click(); return !!b; }, s);
      if (!ok) continue;
      await settle(page, 1500);
      finds.push(...await page.evaluate(scan, `${dk}/admin/${s}`));
      await shot(`admin-${s}`);
      const root = `#sec-${s}`;
      for (const i of (await tabsIn(page, root)).slice(1)) {
        const name = await clickTab(page, root, i);
        if (!name) continue;
        await settle(page);
        finds.push(...await page.evaluate(scan, `${dk}/admin/${s}/${name}`));
      }
    }
  }
  await ctx.close();
}
await browser.close();

// gleiche Stelle in mehreren Ansichten nur einmal melden
const by = new Map();
for (const f of finds) {
  const k = `${f.kind}|${f.sel}`;
  const e = by.get(k);
  if (e) { e.where.add(f.where); e.over = Math.max(e.over, f.over); } else by.set(k, { ...f, where: new Set([f.where]) });
}
const list = [...by.values()].sort((x, y) => y.over - x.over);
for (const f of list) console.log(`${String(f.over).padStart(4)} px  ${f.kind.padEnd(13)} ${f.sel}\n         „${f.text}“  [${[...f.where].slice(0, 4).join(', ')}${f.where.size > 4 ? ' …' : ''}]`);
console.log(`\n${list.length} Fund(e)${a['no-stress'] ? '' : ' (mit langen Testwerten)'}.`);
if (a.out) writeFileSync(a.out, JSON.stringify(list.map((f) => ({ ...f, where: [...f.where] })), null, 2));
process.exit(list.length ? 1 : 0);
