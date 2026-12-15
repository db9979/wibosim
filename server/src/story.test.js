// Firmengeschichte (story.js): abwechslungsreiche, deterministische Vorlage, einmaliges Speichern, strenge Prüfung der
// KI-Fassung (echte Namen, Zahlen, Empfehlungen, Toleranz), Sperre nach Ablehnung, gedrosseltes Nachschreiben im
// Hintergrund, Börsengang mit Kurzprospekt, Abspaltung, nicht mehr notierte Firma, MCP, Leitstand, Admin, Einstellungen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sty-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { SECTORS } = await import('./world.js');
const { templateStory, prospectus, checkStory, mergeStories, storyText, P_STORY, STORY_RETRY_MS, STORY_TOL_PCT } = await import('./story.js');
const { mergeMeta } = await import('./prehistory.js');
const { TOOL_MAP } = await import('./mcptools.js');

Object.assign(settings.game, { dayMs: 20_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, spinoffEveryDays: 0, recallsEnabled: false });
settings.news.enabled = false;
const DEFAULTS = { styEnabled: true, styLlm: true, styPerHour: 12, styEverySec: 60 };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const YEAR = new Date().getFullYear();

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sty-'))) {
  Object.assign(settings.game, DEFAULTS);
  const g = new Game({ store: new Store(dir) });
  let t = Date.now();
  g.story.now = () => t;
  return { g, dir, clock: { get t() { return t; }, set t(v) { t = v; } } };
}
const settle = async (pred) => { for (let i = 0; i < 400 && !pred(); i++) await new Promise((r) => setImmediate(r)); };

/** Ersatzmodell: baut aus den Fakten der Anfrage eine gültige Geschichte (oder was fn daraus macht) */
function storyFrom(messages) {
  const f = JSON.parse(String(messages.at(-1).content).split('Daten: ')[1].split('\n')[0]);
  const [lo, hi] = String(f.jahreErlaubt).split(' bis ').map(Number);
  return {
    kurz: `${f.firma} ist ein erzählerisch beschriebenes Unternehmen aus ${f.sitz}.`,
    geschaeftsmodell: 'Verdient an Aufträgen von Betrieben und an laufenden Wartungsverträgen.',
    produkte: ['Eisvogel – ein Werkzeug für Werkstätten', 'Kranich – ein Dienst für Behörden'],
    gruendung: `Gegründet wurde ${f.firma} ${f.gruendungsjahr} in ${f.sitz}. Anfangs arbeiteten nur wenige Leute in einer Werkstatt. Später kamen Kunden aus ganz Wiborien dazu. Heute sind es rund ${f.mitarbeiter} Beschäftigte.`,
    meilensteine: [{ jahr: lo, text: 'Gründung in einer Werkstatt' }, { jahr: Math.round((lo + hi) / 2), text: 'Neue Halle am Stadtrand' }, { jahr: hi, text: 'Neue Marke Kranich' }],
    chancen: ['Viele Betriebe suchen verlässliche Partner.', 'Neue Dienste bringen laufende Einnahmen.'],
    risiken: ['Fachkräfte sind knapp.', 'Größere Wettbewerber drücken die Preise.'],
  };
}
const backend = (fn = storyFrom, calls = { n: 0 }) => ({ stats: { lastError: null }, calls, chat: async (m, o) => { calls.n++; return fn(m, o); } });

test('Vorlage: deterministisch je Kürzel, abwechslungsreich innerhalb jeder Branche, besteht die eigene Prüfung', () => {
  const base = { name: 'Testwerk AG', hq: 'Mittelweiden', founded: 2001, employees: 1230, kind: 'ipo' };
  for (const sector of Object.keys(SECTORS)) {
    const a = templateStory({ ...base, symbol: 'TSTA', sector }), b = templateStory({ ...base, symbol: 'TSTA', sector });
    delete a.at; delete b.at;
    assert.deepEqual(a, b, `gleiche Firma, gleicher Text (${sector})`);
    const many = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE', 'FFFF', 'GGGG', 'HHHH'].map((symbol, i) => templateStory({ ...base, symbol, sector, name: `Firma${i} AG` }));
    for (const k of ['short', 'model', 'founding']) {
      const texts = new Set(many.map((s) => s[k].replace(/Firma\d AG/g, 'X')));
      assert.ok(texts.size >= 2, `${sector}: ${k} nicht für alle Firmen gleich`);
    }
    assert.ok(new Set(many.map((s) => s.products.join('|'))).size >= 6, `${sector}: Produkte verschieden`);
    assert.ok(new Set(many.map((s) => s.chances.join('|'))).size >= 2 && new Set(many.map((s) => s.risks.join('|'))).size >= 2, `${sector}: Chancen und Risiken verschieden`);
    for (const s of many) {
      assert.ok(s.products.length >= 2 && s.products.length <= 3);
      assert.ok(s.milestones.length >= 3 && s.milestones.length <= 4);
      assert.ok(s.milestones.every((m) => m.year >= 2001 && m.year <= YEAR), 'Jahre zwischen Gründung und heute');
      assert.ok(s.milestones.every((m, i, l) => i === 0 || l[i - 1].year <= m.year), 'aufsteigend');
      assert.equal(s.chances.length, 2); assert.equal(s.risks.length, 2);
      assert.equal(s.by, 'vorlage');
      const obj = { kurz: s.short, geschaeftsmodell: s.model, produkte: s.products, gruendung: s.founding, meilensteine: s.milestones.map((m) => ({ jahr: m.year, text: m.text })), chancen: s.chances, risiken: s.risks };
      const facts = JSON.stringify({ gruendungsjahr: 2001, mitarbeiter: '1.230' });
      const why = [];
      assert.ok(checkStory(obj, { minYear: 2001, maxYear: YEAR, facts, forbid: [] }, (r) => { why.push(r); return null; }), `Vorlage besteht die Prüfung (${sector}): ${why[0]}`);
    }
  }
  // rev (Admin „neu schreiben“) wählt andere Varianten
  const r0 = templateStory({ ...base, symbol: 'TSTA', sector: 'tech' }), r1 = templateStory({ ...base, symbol: 'TSTA', sector: 'tech', rev: 1 });
  assert.notEqual(storyText(r0), storyText(r1));
});

test('Spielstart: jede Aktie hat sofort eine Vorlage; Stammwerte behalten ihre handgeschriebene Kurzbeschreibung', () => {
  const { g } = setup();
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock') continue;
    const v = g.story.view(s.symbol);
    assert.ok(v, `${s.symbol} hat eine Geschichte`);
    assert.equal(v.by, 'vorlage');
    assert.equal(v.short, s.desc, 'Kurzbeschreibung bleibt die handgeschriebene');
    assert.ok(v.founding.includes(s.name) || v.founding.includes(String(s.founded)));
  }
  const c = g.company('NVLT', null);
  assert.equal(c.story.short, g.stocks.get('NVLT').desc, 'Reiter „Unternehmen“ bekommt die Geschichte');
  // verschiedene Firmen derselben Branche: verschiedene Gründungstexte
  const tech = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.sector === 'tech').map((s) => g.story.view(s.symbol).founding);
  assert.equal(new Set(tech).size, tech.length);
});

test('Einmal speichern: kein Neuschreiben beim Ansehen oder Neustart, KI-Fassung bleibt', async () => {
  const { g, dir } = setup();
  const first = g.story.get('NVLT');
  g.story.view('NVLT'); g.story.ensureAll();
  assert.equal(g.story.get('NVLT'), first, 'gleiches Objekt, nicht neu erzeugt');
  g.story.by.NVLT = { ...first, by: 'ki', short: 'Von Hand gesetzte KI-Fassung für den Test.' };
  g.story.saver.mark(); g.story.saver.saveNow();
  g.flush(true);
  const g2 = new Game({ store: g.store });
  assert.equal(g2.story.get('NVLT').by, 'ki');
  assert.equal(g2.story.get('NVLT').short, 'Von Hand gesetzte KI-Fassung für den Test.');
  assert.equal(g2.story.get('HLIO').founding, g.story.get('HLIO').founding);
  assert.ok(dir);
});

test('Prüfung: echte Firmen, andere Spielfirmen, Geld- und Prozentzahlen, Empfehlungen, Personen, Jahre außerhalb', () => {
  const ok = storyFrom([{ role: 'user', content: `Daten: ${JSON.stringify({ firma: 'Testwerk AG', sitz: 'Mittelweiden', gruendungsjahr: 2001, mitarbeiter: '4.280', jahreErlaubt: `2001 bis ${YEAR}` })}` }]);
  const ctx = { minYear: 2001, maxYear: YEAR, facts: JSON.stringify({ gruendungsjahr: 2001, mitarbeiter: '4.280' }), forbid: ['Novalith AG'] };
  const why = (list) => (r) => { list.push(r); return null; };
  assert.ok(checkStory(ok, ctx), 'gültige Fassung');
  const bad = (patch, re) => {
    const r = [];
    assert.equal(checkStory({ ...ok, ...patch }, ctx, why(r)), null, JSON.stringify(patch));
    assert.match(r[0], re);
  };
  bad({ kurz: 'Testwerk AG liefert Teile an Siemens und andere Kunden.' }, /echte Firma/);
  bad({ kurz: 'Testwerk AG ist der kleine Bruder der Novalith AG.' }, /fremder Name/);
  bad({ kurz: 'Testwerk AG ist das beste Werk in ganz Deutschland.' }, /echter Ort/);
  bad({ geschaeftsmodell: 'Der Umsatz lag zuletzt bei 120 Mio. € pro Jahr.' }, /Geld- oder Kurszahl/);
  bad({ geschaeftsmodell: 'Rund 35 % der Aufträge kommen von Behörden des Landes.' }, /Geld- oder Kurszahl/);
  bad({ chancen: ['Wir empfehlen die Aktie allen Anlegern.', 'Gute Aussichten.'] }, /Empfehlung/);
  bad({ risiken: ['Das Kursziel ist ehrgeizig gewählt.', 'Fachkräfte sind knapp.'] }, /Empfehlung/);
  bad({ gruendung: `${ok.gruendung} Bis heute leitet Frau Müller die Geschäfte.` }, /Person/);
  bad({ meilensteine: [{ jahr: 1950, text: 'Viel zu früh' }, ...ok.meilensteine.slice(1)] }, /Jahr außerhalb/);
  bad({ gruendung: `${ok.gruendung} Schon 1960 gab es erste Pläne.` }, /Jahr außerhalb/);
  bad({ gruendung: `${ok.gruendung} Sie betreibt 37 Standorte.` }, /Zahl nicht in den Daten/);
  bad({ produkte: ['Nur eins'] }, /Produkte/);
  bad({ meilensteine: ok.meilensteine.slice(0, 2) }, /Meilensteine/);
  assert.equal(checkStory('kein Objekt', ctx), null);
  // robust: Meilensteine als Text „Jahr: Ereignis“, Produkte als Objekte, Felder mit Umlaut
  const alt = { ...ok, meilensteine: ok.meilensteine.map((m) => `${m.jahr}: ${m.text}`), produkte: [{ name: 'Eisvogel', text: 'Werkzeug' }, { name: 'Kranich', text: 'Dienst' }] };
  const r = checkStory(alt, ctx);
  assert.ok(r && r.milestones[0].year === 2001 && r.products[0] === 'Eisvogel – Werkzeug');
});

test('Prüfung robust: Chancen als Fließtext, Hüllobjekt, große Schlüssel, Ergänzung aus der Vorlage', () => {
  const ok = storyFrom([{ role: 'user', content: `Daten: ${JSON.stringify({ firma: 'Testwerk AG', sitz: 'Mittelweiden', gruendungsjahr: 2001, mitarbeiter: '4.280', jahreErlaubt: `2001 bis ${YEAR}` })}` }]);
  const ctx = { minYear: 2001, maxYear: YEAR, facts: JSON.stringify({ gruendungsjahr: 2001, mitarbeiter: '4.280' }), forbid: [] };
  const r1 = checkStory({ ...ok, chancen: 'Neue Kunden im Norden kommen hinzu. Die Wartung bringt stetige Aufträge.' }, ctx);
  assert.equal(r1?.chances.length, 2, 'zwei Sätze als zwei Chancen');
  const { chancen, risiken, ...rest } = ok;
  const r2 = checkStory({ firmengeschichte: { ...rest, Chancen: chancen, Risiken: risiken } }, ctx);
  assert.ok(r2 && r2.risks.length === 2, 'Hüllobjekt und große Schlüssel');
  const why = [];
  assert.equal(checkStory({ ...rest, chancen: [chancen[0]] }, ctx, (x) => { why.push(x); return null; }), null);
  assert.match(why[0], /Chancen und Risiken/);
  const fb = { short: 'Testwerk AG baut robuste Pumpen für Stadtwerke.', chances: ['Vorlage-Chance eins für den Test.', 'Vorlage-Chance zwei für den Test.'], risks: ['Vorlage-Risiko eins für den Test.', 'Vorlage-Risiko zwei für den Test.'] };
  const r3 = checkStory({ ...rest, kurz: '', chancen: [chancen[0]] }, { ...ctx, fallback: fb });
  assert.ok(r3, 'mit Vorlage ergänzt');
  assert.equal(r3.short, fb.short);
  assert.deepEqual(r3.chances, [chancen[0], fb.chances[0]]);
  assert.deepEqual(r3.risks, fb.risks);
});

test('Toleranz: gerundete Mitarbeiterzahl erlaubt, deutlich abweichende nicht', () => {
  const base = storyFrom([{ role: 'user', content: `Daten: ${JSON.stringify({ firma: 'Testwerk AG', sitz: 'Mittelweiden', gruendungsjahr: 2001, mitarbeiter: '4.280', jahreErlaubt: `2001 bis ${YEAR}` })}` }]);
  const ctx = { minYear: 2001, maxYear: YEAR, facts: JSON.stringify({ gruendungsjahr: 2001, mitarbeiter: '4.280' }), forbid: [] };
  const with_ = (n) => ({ ...base, gruendung: base.gruendung.replace('rund 4.280', `rund ${n}`) });
  assert.ok(STORY_TOL_PCT > 0 && STORY_TOL_PCT <= 5);
  assert.ok(checkStory(with_('4.300'), ctx), '4.300 rundet 4.280');
  assert.ok(checkStory(with_('4.280'), ctx), 'genau');
  assert.equal(checkStory(with_('5.000'), ctx), null, '5.000 ist zu weit weg');
  assert.equal(checkStory(with_('4.400'), ctx), null, 'keine korrekte Rundung');
});

test('KI-Fassung im Hintergrund: gedrosselt (eine Firma je Abstand), ersetzt die Vorlage einmalig', async () => {
  const { g, clock } = setup();
  const calls = { n: 0 };
  g.llm.setBackend(backend(storyFrom, calls));
  assert.equal(g.story.tick(), true, 'erste Anfrage');
  assert.equal(g.story.tick(), false, 'gleich danach: keine zweite');
  await settle(() => !g.story.pending.size);
  assert.equal(calls.n, 1);
  const firstSym = Object.entries(g.story.by).find(([, s]) => s.by === 'ki')?.[0];
  assert.ok(firstSym, 'eine Firma hat ihre KI-Fassung');
  const kiText = g.story.get(firstSym).founding;
  clock.t += 30_000;
  assert.equal(g.story.tick(), false, 'vor Ablauf des Abstands nichts');
  clock.t += 31_000;
  assert.equal(g.story.tick(), true);
  await settle(() => !g.story.pending.size);
  assert.equal(calls.n, 2);
  assert.equal(Object.values(g.story.by).filter((s) => s.by === 'ki').length, 2);
  assert.equal(g.story.get(firstSym).founding, kiText, 'KI-Fassung wird nicht neu geschrieben');
  // Spieltakt: nur alle paar Takte eine Zeitprüfung – viele Takte bestellen höchstens eine weitere
  for (let i = 0; i < 40; i++) g.tick();
  await settle(() => !g.story.pending.size);
  assert.ok(calls.n <= 3, `höchstens eine weitere Anfrage, waren ${calls.n}`);
  // Leitstand: Probelauf für den Zweck
  const pr = await g.llm.probe(P_STORY, { backend: backend() });
  assert.equal(pr.ok, true, pr.reason ?? pr.error);
  assert.match(pr.prompt.system, /Firmengeschichte/);
  assert.ok(pr.template.includes('Geschäftsmodell'));
});

test('Ablehnung oder Ausfall: Vorlage bleibt, neuer Versuch erst nach der Sperrzeit', async () => {
  const { g, clock } = setup();
  const calls = { n: 0 };
  g.llm.setBackend(backend((m) => ({ ...storyFrom(m), kurz: 'Wir empfehlen diese Aktie ausdrücklich allen Anlegern.' }), calls));
  settings.game.styEverySec = 10;
  // ohne gezielten zweiten Versuch (Budget knapp): je Firma genau eine Anfrage
  g.llm.remaining = () => 1;
  assert.equal(g.story.tick(), true);
  await settle(() => !g.story.pending.size);
  const sym = Object.entries(g.story.by).find(([, s]) => s.failedAt)?.[0];
  assert.ok(sym, 'Fehlschlag vermerkt');
  assert.equal(g.story.get(sym).by, 'vorlage');
  // die nächsten Takte nehmen andere Firmen, nicht dieselbe wieder
  for (let i = 0; i < 3; i++) { clock.t += 11_000; g.story.tick(); await settle(() => !g.story.pending.size); }
  const failed = Object.values(g.story.by).filter((s) => s.failedAt).length;
  assert.equal(failed, 4, 'jede Firma nur einmal versucht');
  assert.equal(calls.n, 4);
  // gesperrt bleibt gesperrt: Rewrite von Hand ausgenommen, Hintergrund nicht
  const st = g.story.get(sym);
  st.failedAt = clock.t - STORY_RETRY_MS + 60_000;
  const others = Object.entries(g.story.by).filter(([k, s]) => k !== sym && s.kind === 'start');
  for (const [, s] of others) s.failedAt = clock.t;   // alle anderen gerade gesperrt
  clock.t += 11_000;
  assert.equal(g.story.tick(), false, 'noch gesperrt');
  clock.t += 60_000;
  assert.equal(g.story.tick(), true, 'nach der Sperrzeit wieder erlaubt');
  await settle(() => !g.story.pending.size);
  assert.equal(calls.n, 5);
  settings.game.styEverySec = 60;
  // Ausfall (Backend wirft): ebenfalls Vorlage und Sperre
  const { g: h } = setup();
  h.llm.setBackend({ stats: { lastError: 'weg' }, chat: async () => { throw new Error('Verbindung verloren'); } });
  assert.equal(h.story.tick(), true);
  await settle(() => !h.story.pending.size);
  assert.ok(Object.values(h.story.by).some((s) => s.failedAt));
  assert.ok(Object.values(h.story.by).every((s) => s.by === 'vorlage'));
});

test('Börsengang: Vorlage und Kurzprospekt sofort, KI ersetzt nur bis zur Erstnotiz, Absage verwirft', async () => {
  const { g } = setup();
  const x = g.ipo.announce({ sector: 'pharma', name: 'Heilkraut Therapeutics' });
  const st = g.story.get(x.symbol);
  assert.equal(st.kind, 'ipo');
  assert.equal(x.desc, st.short, 'Kurzbeschreibung statt festem Branchensatz');
  const p = x.prospectus;
  assert.equal(p.volLo, Math.round(x.lo * x.offered));
  assert.equal(p.volHi, Math.round(x.hi * x.offered));
  assert.equal(p.uses.reduce((a, u) => a + u.pct, 0), 100);
  assert.match(p.text, /Emissionsvolumen/);
  const news = g.news.find((n) => n.id === `ipo-${x.id}`);
  assert.ok(news.press.text.includes(p.text), 'Prospekt in der Meldung');
  const pv = g.ipo.view(null).pending[0];
  assert.equal(pv.prospectus.text, p.text);
  assert.equal(pv.story.kind, 'ipo');
  assert.ok(pv.story.milestones.at(-1).text.includes('Börsengang'));
  // Modell kommt nach der Ankündigung: ersetzt die Vorlage
  g.llm.setBackend(backend());
  g.story.rewrite(x.symbol);
  await settle(() => !g.story.pending.size);
  assert.equal(g.story.get(x.symbol).by, 'ki');
  assert.equal(x.desc, g.story.get(x.symbol).short);
  assert.ok(g.story.get(x.symbol).prospectus, 'Prospekt bleibt');
  // Antwort kommt erst nach der Erstnotiz: Vorlage bleibt
  let release;
  g.llm.setBackend({ stats: {}, chat: (m) => new Promise((r) => { release = () => r(storyFrom(m)); }) });
  const y = g.ipo.announce({ sector: 'tech', name: 'Spätlicht Systems AG' });
  assert.ok(g.story.pending.has(y.symbol));
  y.fair = y.hi * 2; g.macro.sentiment = 1;
  g.day = y.closeDay;
  g.ipo.newDay();
  assert.ok(g.stocks.get(y.symbol), 'notiert');
  assert.equal(g.stocks.get(y.symbol).desc, g.story.get(y.symbol).short, 'Stammdaten mit der Kurzbeschreibung');
  await settle(() => !!release);
  release();
  await settle(() => !g.story.pending.size);
  assert.equal(g.story.get(y.symbol).by, 'vorlage', 'nach der Erstnotiz kein Austausch');
  // Absage: Geschichte weg
  g.llm.setBackend(null);
  const z = g.ipo.announce({ sector: 'media', name: 'Leiseton Medien AG' });
  assert.ok(g.story.get(z.symbol));
  z.fair = z.lo * 0.2; g.macro.sentiment = -1;
  g.day = z.closeDay;
  g.ipo.newDay();
  assert.equal(z.status, 'cancelled');
  assert.equal(g.story.get(z.symbol), null);
});

test('Abspaltung: Geschichte knüpft an die Mutter an; Tochter behält sie nach dem Stichtag', () => {
  const { g } = setup();
  const parent = g.stocks.get('NVLT');
  const x = g.spinoff.announce({ symbol: 'NVLT', alpha: 0.2, ratio: 4 });
  const st = g.story.get(x.symbol);
  assert.equal(st.kind, 'spinoff');
  assert.equal(st.parent.symbol, 'NVLT');
  assert.equal(st.parent.year, YEAR);
  assert.ok(st.founding.includes(parent.name) && st.founding.includes(String(parent.founded)), 'gemeinsame Wurzeln');
  assert.ok(st.short.includes(x.unit));
  assert.equal(st.milestones[0].year, parent.founded);
  assert.equal(st.milestones.at(-1).year, YEAR);
  // KI-Anfrage nennt die Mutter und erlaubt Jahre ab ihrer Gründung
  const r = g.story.request(x.symbol);
  assert.match(r.messages[1].content, /mutter/);
  assert.match(r.messages[0].content, new RegExp(`Jahreszahlen nur von ${parent.founded} bis ${YEAR}`));
  g.day = x.recordDay;
  g.spinoff.execute(x);
  const child = g.stocks.get(x.symbol);
  assert.ok(child);
  assert.equal(child.founded, YEAR);
  assert.equal(child.desc, st.short);
  assert.equal(g.story.get(x.symbol), st, 'dieselbe Geschichte');
  // Neustart: Tochter wird wieder angelegt, Geschichte bleibt (Name gleich)
  g.story.saver.saveNow(); g.flush(true);
  const g2 = new Game({ store: g.store });
  assert.equal(g2.story.get(x.symbol).founding, st.founding);
  // abgesagte Abspaltung verwirft die Geschichte
  const y = g2.spinoff.announce({ symbol: 'HLIO', alpha: 0.2, ratio: 4 });
  assert.ok(g2.story.get(y.symbol));
  g2.spinoff.abort('HLIO', 'Test');
  assert.equal(g2.story.get(y.symbol), null);
});

test('Nicht mehr notierte Firma behält ihre Geschichte (Porträt, Ansicht)', () => {
  const { g } = setup();
  const before = g.story.get('GRNH');
  g.delist.delist(g.stocks.get('GRNH'), { reason: 'admin' });
  g.story.ensureAll();
  assert.equal(g.story.get('GRNH'), before);
  const v = g.portrait.view('GRNH');
  assert.equal(v.head.listed, false);
  assert.equal(v.story.short, before.short);
  assert.equal(g.company('GRNH', null).story.short, before.short);
});

test('MCP: get_company_portrait liefert die Geschichte mit', () => {
  const { g } = setup();
  const t = TOOL_MAP.get('get_company_portrait');
  assert.match(t.description, /Firmengeschichte/);
  const r = t.run({ game: g }, { symbol: 'nvlt' });
  assert.match(r.text, /Geschichte \(Vorlage\): /);
  assert.match(r.text, /Geschäftsmodell: /);
  assert.equal(r.data.story.short, g.stocks.get('NVLT').desc);
  assert.ok(r.data.story.milestones.length >= 3);
});

test('Einstellungen: Modell aus → keine Anfrage; Abschnitt aus → keine Anzeige; Admin schreibt neu', async () => {
  const { g } = setup();
  const calls = { n: 0 };
  g.llm.setBackend(backend(storyFrom, calls));
  settings.game.styLlm = false;
  assert.equal(g.story.tick(), false);
  const x = g.ipo.announce({ sector: 'energy', name: 'Windstille Energie AG' });
  await settle(() => !g.story.pending.size);
  assert.equal(calls.n, 0, 'keine Modellanfrage');
  assert.equal(g.story.get(x.symbol).by, 'vorlage');
  assert.ok(g.llm.status().purposes.find((p) => p.name === P_STORY).perHour === 0, 'Budget 0');
  settings.game.styEnabled = false;
  assert.equal(g.story.view('NVLT'), null);
  assert.equal(g.company('NVLT', null).story, null);
  Object.assign(settings.game, DEFAULTS);
  // Admin: neu schreiben – neue Vorlage (andere Varianten) sofort, KI-Fassung erzwungen
  const old = g.story.get('NVLT');
  const d = g.adminAction({ name: 'admin' }, 'story', { value: { symbol: 'NVLT' } });
  assert.equal(d.symbol, 'NVLT');
  assert.equal(d.ordered, true);
  assert.notEqual(storyText(g.story.get('NVLT')), storyText(old));
  await settle(() => !g.story.pending.size);
  assert.equal(g.story.get('NVLT').by, 'ki');
  assert.throws(() => g.adminAction({ name: 'admin' }, 'story', { value: { symbol: 'XXXX' } }), /Unbekannte Firma/);
  assert.ok(g.story.adminView().ki >= 1);
});

test('Neue Welt: Vorgeschichte übernimmt Vorlagen, behält Geschichten gleichnamiger Firmen', () => {
  const live = { by: { NVLT: { name: 'Novalith AG', by: 'ki', short: 'alt-ki' }, OLDX: { name: 'Weg AG', by: 'ki', short: 'weg' }, NEWY: { name: 'Alt AG', by: 'ki', short: 'anderer Name' } } };
  const sim = { by: { NVLT: { name: 'Novalith AG', by: 'vorlage', short: 'sim' }, NEWY: { name: 'Neu AG', by: 'vorlage', short: 'neu' } } };
  const m = mergeStories(live, sim);
  assert.equal(m.by.NVLT.short, 'alt-ki');
  assert.equal(m.by.NEWY.short, 'neu', 'Kürzel neu vergeben: Geschichte der neuen Firma');
  assert.equal(m.by.NEWY.bg, true, 'darf im Hintergrund die KI-Fassung bekommen');
  const out = mergeMeta({ story: live, core: {} }, { story: sim, core: {} }, { season: 2, now: Date.now(), seasonDays: 28 });
  assert.equal(out.story.by.NVLT.short, 'alt-ki');
  const none = mergeMeta({ core: {} }, { core: {} }, { season: 2, now: Date.now(), seasonDays: 28 });
  assert.ok(!('story' in none));
});

test('Client: Porträt-Abschnitt, Reiter „Unternehmen“, Zeichnung mit Prospekt, Admin-Knopf, CSS', () => {
  const prt = read('public/js/portrait.js'), sty = read('public/js/story.js'), trade = read('public/js/trade.js'), info = read('public/js/info.js'), adm = read('public/js/admincontrol.js'), css = read('public/style.css');
  assert.match(sty, /Geschichte &amp; Geschäftsmodell|Geschichte & Geschäftsmodell/);
  assert.match(prt, /storySectionHtml\(d\.story/);
  assert.match(trade, /storyShortHtml\(c\.story/);
  assert.match(info, /prospectusHtml\(x\.prospectus/);
  assert.match(adm, /data-a="storyRewrite"/);
  assert.match(css, /---------- Firmengeschichte/);
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(sty), 'keine Emojis');
});
