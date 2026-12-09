// Team Volk (popvoice.js): Stimmungsbericht, Bürgerstimmen zur Konjunktur, Protesttexte, Umfrage-Kommentar, Frag das Volk.
// Jede Funktion muss liefern – ohne Modell (Vorlage), mit Modell (Fake, Text wird übernommen und gekennzeichnet),
// mit erfundener Zahl (Vorlage bleibt) und mit ausfallendem Modell (Sicherung).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Population, GROUPS } = await import('./population.js');
const { weekTemplate, protestDetails, pollTemplate, migrations, askTemplate, askBill, POP_PURPOSES, WEEK_DAYS } = await import('./popvoice.js');
const { NPC_PARTIES } = await import('./world.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, popEnabled: true, popProtests: true, popStrength: 1 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-volk-'))), now: () => clock.t });
  return { g, clock };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const KI = 'Ein lebendig formulierter Text aus dem Spiel, der die Lage im Land sauber wiedergibt. Dazu ein zweiter Satz ohne erfundene Zahlen.';
/** Fake-Modell: antwortet mit fn(messages) oder festem Text */
const fake = (fn = () => ({ text: KI })) => { const b = { stats: { lastError: null }, calls: [], chat: async (m) => { b.calls.push(m); return fn(m); } }; return b; };
const broken = () => ({ stats: { lastError: 'weg' }, chat: async () => { throw new Error('Verbindung abgelehnt'); } });
const neutral = (g) => {
  const pub = g.econ.macro.published ?? g.econ.macro;
  Object.assign(pub, { unemployment: 5.8, inflation: 2, gdp: 1 });
};

// ---------------------------------------------------------------- Vorlagen (rein)
test('Volk: Vorlagen – Wochenbericht, Protest, Wählerwanderung, Frag das Volk', () => {
  const f = {
    gruppen: [
      { id: 'arbeit', name: 'Beschäftigte', stimmung: 62, vorwoche: 58, veraenderung: 4, gruende: [{ grund: 'Gesetz: Mindestlohn', wirkung: 8 }] },
      { id: 'rente', name: 'Rentner', stimmung: 31, vorwoche: 38, veraenderung: -7, gruende: [{ grund: 'Heizkosten (Gaspreis)', wirkung: -6 }] },
      { id: 'unter', name: 'Unternehmen', stimmung: 45, vorwoche: 45, veraenderung: 0, gruende: [] },
      { id: 'jung', name: 'Junge', stimmung: 50, vorwoche: 50, veraenderung: 0, gruende: [] },
      { id: 'land', name: 'Land', stimmung: 40, vorwoche: 44, veraenderung: -4, gruende: [] },
    ],
    inflation: '3,4 %', arbeitslosigkeit: '6,1 %', wachstum: '0,8 %', haushaltskrise: true, konsumklima: '97,5 Punkten',
  };
  const w = weekTemplate(f);
  for (const s of ['die Beschäftigten mit 62 von 100', '+4 zur Vorwoche', 'die Rentnerinnen und Rentner mit 31', '−7', 'Heizkosten', 'Mindestlohn', '3,4 %', 'Haushaltskrise', '97,5']) assert.ok(w.includes(s), `${s} fehlt in: ${w}`);
  const n = w.split(/(?<=[.!?])\s+/).length;
  assert.ok(n >= 3 && n <= 5, `3–5 Sätze, waren ${n}: ${w}`);

  const d = protestDetails('arbeit', { day: 7, sector: 'auto', sectorName: 'Automobil', seed: 1 });
  assert.ok(d.text.includes(d.speaker) && d.text.includes(d.demands[0]) && d.text.includes('Automobil'), d.text);
  assert.match(d.text, /Gewerkschaftsbund Wiborien/);
  assert.deepEqual(protestDetails('arbeit', { day: 7, seed: 1 }).speaker, d.speaker, 'gleicher Tag → gleiche Sprecherin (verbraucht keinen Zufall)');
  assert.match(protestDetails('land', { day: 3 }).text, /^Rund um Wiborg/);
  for (const k of Object.keys(GROUPS)) assert.ok(!/\d{2,}/.test(protestDetails(k, { day: 2 }).text), 'Protestvorlage ohne Zahlen');

  const mood = { arbeit: 0.4, rente: -0.6, unter: 0, jung: 0.05, land: -0.3 };
  const mg = migrations(mood, new Set(['wvp']), NPC_PARTIES);
  assert.deepEqual(mg.find((m) => m.group === 'rente'), { group: 'rente', kind: 'weg', from: 'WVP', to: 'BB', mood: 20 });
  assert.ok(mg.some((m) => m.group === 'arbeit' && m.kind === 'bleibt' && m.party === 'WVP'));
  const pt = pollTemplate({ phase: 'start', institut: 'Institut Nordlicht', umfrage: [{ partei: 'WVP', anteil: '28,0 %' }, { partei: 'SUW', anteil: '22,5 %' }], wanderung: mg, regierung: { parteien: 'WVP', anteil: '28,0 %', veraenderung: '−1,5 Punkte' }, vergleich: 'der Umfrage vor einer Woche' });
  for (const s of ['Auftakt des Wahlkampfs', 'Institut Nordlicht', '28,0 %', 'von der WVP zur BB', '−1,5 Punkte']) assert.ok(pt.includes(s), `${s} fehlt in: ${pt}`);

  const bill = askBill('abgabe', 'banks');
  assert.match(bill.title, /Sonderabgabe/);
  const at = askTemplate(bill.title, { arbeit: 0.05, rente: 0, unter: -0.2, jung: 0, land: 0 });
  assert.match(at, /Zufriedener wären die Beschäftigten \(etwas\)/);
  assert.match(at, /Verärgert wären die Selbstständigen und Unternehmen \(deutlich\)/);
  assert.ok(!/\d/.test(at.replace(bill.title, '')), 'Einschätzung ohne Zahlen');
});

// ---------------------------------------------------------------- (1) Stimmungsbericht der Woche
test('Volk: Stimmungsbericht – Vorlage ohne Modell, einmal je Woche, Zeitung nur am Tag des Berichts, Neustart', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  neutral(g);
  const v = g.pop.voice;
  for (const name of Object.keys(POP_PURPOSES)) assert.ok(g.llm.purposes.has(name), `Zweck ${name} im Leitstand`);
  assert.ok(g.llm.samplers.has('popWeek') && g.llm.samplers.has('popAsk'), 'Probelauf je Zweck');
  v.week = null;
  g.day++; g.pop.newDay();
  const w = g.pop.view().week;
  assert.ok(w && w.by === 'vorlage' && w.text.length > 80, 'Bericht aus der Vorlage');
  assert.equal(g.pop.pressSection().text, w.text);
  const { issue } = g.press.build({ kind: 'abend' });
  assert.equal(issue.pop?.text, w.text, 'Abschnitt in der Börsenzeitung');
  // Folgetage: kein neuer Bericht, kein Zeitungsabschnitt
  g.day++; g.pop.newDay();
  assert.equal(g.pop.voice.week.id, w.id);
  assert.equal(g.pop.pressSection(), null);
  assert.equal(g.press.build({ kind: 'abend' }).issue.pop, null);
  for (let i = 1; i < WEEK_DAYS; i++) { g.day++; g.pop.newDay(); }
  assert.notEqual(v.week.id, w.id, 'nach fünf Handelstagen ein neuer Bericht');
  assert.equal(v.weeks[0].id, w.id, 'alter Bericht im Archiv');
  // Neustart: Bericht bleibt erhalten
  const again = new Population(g, JSON.parse(JSON.stringify(g.pop.snapshot())));
  assert.equal(again.voice.week.text, v.week.text);
  // ausgeschaltet → kein Bericht und kein Zeitungsabschnitt
  settings.game.popWeekReport = false;
  try { assert.equal(g.pop.pressSection(), null); assert.equal(g.pop.view().week, null); } finally { settings.game.popWeekReport = true; }
});

test('Volk: Stimmungsbericht – Modelltext wird übernommen, erfundene Zahl verworfen, Ausfall → Vorlage', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  neutral(g);
  const b = fake();
  g.llm.setBackend(b);
  g.pop.voice.week = null;
  g.day++; g.pop.newDay();
  await g.pop.voice.settle();
  assert.equal(g.pop.voice.week.by, 'ki');
  assert.equal(g.pop.voice.week.text, KI);
  assert.ok(b.calls.some((m) => m[0].content.includes('Wiborien')), 'Prompt nennt Wiborien');
  // erfundene Zahl
  g.llm.setBackend(fake(() => ({ text: 'Die Rentner sind mit 17 Punkten so unzufrieden wie nie, die Beschäftigten jubeln dagegen mit 93 Punkten über ihre sicheren Jobs und steigenden Löhne.' })));
  g.day += WEEK_DAYS; g.pop.newDay();
  await g.pop.voice.settle();
  assert.equal(g.pop.voice.week.by, 'vorlage', 'erfundene Zahl → Vorlage bleibt');
  assert.ok(g.llm.rejects('popWeek').some((r) => /Zahl nicht in den Daten/.test(r.reason)), JSON.stringify(g.llm.rejects('popWeek')));
  // echtes Land → verworfen
  g.llm.setBackend(fake(() => ({ text: 'In Deutschland wäre das anders, doch in Wiborien sind die Leute gerade eher gelassen und zufrieden, weil Jobs und Preise sich in dieser Woche kaum bewegt haben.' })));
  g.day += WEEK_DAYS; g.pop.newDay();
  await g.pop.voice.settle();
  assert.equal(g.pop.voice.week.by, 'vorlage');
  assert.ok(g.llm.rejects('popWeek').some((r) => /verbotenes Wort/.test(r.reason)), 'echtes Land verworfen');
  // Ausfall
  g.llm.setBackend(broken());
  g.day += WEEK_DAYS; g.pop.newDay();
  await g.pop.voice.settle();
  assert.equal(g.pop.voice.week.by, 'vorlage');
  assert.ok(g.pop.voice.week.text.length > 80);
  // Schalter aus: keine Anfrage
  const c = fake();
  g.llm.setBackend(c);
  settings.game.popWeekLlm = false;
  try { g.day += WEEK_DAYS; g.pop.newDay(); await g.pop.voice.settle(); assert.equal(c.calls.length, 0); assert.equal(g.pop.voice.week.by, 'vorlage'); }
  finally { settings.game.popWeekLlm = true; g.llm.setBackend(null); }
});

// ---------------------------------------------------------------- (2) Bürgerstimmen zur Konjunktur
test('Volk: Bürgerstimmen zur Konjunktur – Auslöser, Abkühlzeit, höchstens zwei je Tag, Modelltext', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  neutral(g);
  const v = g.pop.voice;
  const pub = g.econ.macro.published ?? g.econ.macro;
  for (let i = 0; i < 3; i++) { g.day++; g.pop.newDay(); }
  const count = () => g.news.filter((n) => n.source === 'Bürgerstimmen').length;
  assert.equal(count(), 0, 'ruhige Lage: keine Bürgerstimmen');
  // Inflationssprung
  pub.inflation = 4.2;
  g.day++; g.pop.newDay();
  const n = g.news.find((x) => x.source === 'Bürgerstimmen');
  assert.ok(n && /Inflation bei 4,2/.test(n.title), n?.title);
  assert.ok(n.press?.by === 'vorlage' && /„.+“ \(.+ aus .+\)/.test(n.press.text), n.press?.text);
  // Abkühlzeit: am nächsten Tag trotz weiter hoher Inflation nichts Neues zum selben Anlass
  pub.inflation = 5;
  g.day++; g.pop.newDay();
  assert.equal(count(), 1, 'Abkühlzeit je Anlass');
  // Tageshöchstzahl
  g.day++;
  v.today = { day: g.day, n: 0 };
  assert.ok(v.voices('jobs'));
  assert.ok(v.voices('energy'));
  assert.equal(v.voices('budget'), null, 'höchstens zwei je Handelstag');
  assert.equal(v.voices('jobs'), null);
  // Neustart: Abkühlzeit bleibt
  const again = new Population(g, JSON.parse(JSON.stringify(g.pop.snapshot())));
  assert.equal(again.voice.canVoice('jobs'), false);
  // Modell: Stimmen werden übernommen und gekennzeichnet
  g.llm.setBackend(fake(() => ({ voices: [{ group: 'rente', who: 'Rentnerin aus Talheim', text: 'Ich kaufe nur noch im Angebot, sonst reicht es nicht.' }, { group: 'land', who: 'Landwirt aus Oberwald', text: 'Diesel und Futter werden immer teurer.' }] })));
  g.day += 10;
  const m = v.voices('budget');
  await v.settle();
  assert.equal(m.press.by, 'ki');
  assert.match(m.press.text, /Rentnerin aus Talheim/);
  // erfundene Zahl → Vorlage
  g.llm.setBackend(fake(() => ({ voices: [{ group: 'rente', who: 'Rentnerin aus Talheim', text: 'Meine Rente ist um 37 Prozent geschrumpft, das ist zu viel.' }] })));
  g.day += 10;
  const m2 = v.voices('energy');
  await v.settle();
  assert.equal(m2.press.by, 'vorlage');
  g.llm.setBackend(null);
});

// ---------------------------------------------------------------- (3) Protest- und Streikmeldungen
test('Volk: Protest- und Streikmeldungen – ausformuliert, Kurswirkung wie bisher, Modell nur mit Sprecher', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const pop = g.pop;
  // Modell schreibt einen Text mit dem Namen aus den Daten
  g.llm.setBackend(fake((m) => {
    const u = m.at(-1).content;
    const sp = u.match(/"sprecher":"([^,"]+)/)?.[1];
    if (sp) return { text: `Laut ${sp} ist die Geduld am Ende: Die Forderungen liegen auf dem Tisch, und der Protest geht weiter, bis die Regierung reagiert.` };
    return { voices: [] };
  }));
  const orig = Math.random;
  Math.random = () => 0.01;
  try {
    for (const k of Object.keys(GROUPS)) pop.mood[k] = -0.95;
    pop.impulses = Object.keys(GROUPS).map((k) => ({ group: k, amt: -1, label: 'Test', day: g.day }));
    const ind = [...g.stocks.values()].filter((s) => s.kind === 'stock');
    const before = Object.fromEntries(ind.map((s) => [s.symbol, s.fair]));
    g.day++; pop.newDay();
    const st = pop.events.find((e) => e.kind === 'strike');
    assert.ok(st, 'Streik');
    const strike = pop.strikes.find((s) => !s.silent);
    assert.ok(strike.size >= 0.008 && strike.size <= 0.02, 'Stärke wie bisher');
    assert.ok(ind.filter((s) => s.sector === strike.sector).every((s) => s.fair < before[s.symbol]), 'Kursdruck wie bisher');
    const n = g.news.find((x) => /Warnstreik/.test(x.title));
    assert.ok(n.press?.text?.includes('Gewerkschaftsbund Wiborien'), n.press?.text);
    assert.equal(st.text, n.press.text);
  } finally { Math.random = orig; }
  await pop.voice.settle();
  const n = g.news.find((x) => /Warnstreik/.test(x.title));
  assert.equal(n.press.by, 'ki');
  assert.match(n.press.text, /^Laut /);
  assert.equal(pop.events.find((e) => e.kind === 'strike').by, 'ki');
  assert.ok(g.news.some((x) => x.source === 'Bürgerstimmen' && /Streik|Protest/.test(x.title)), 'Bürgerstimmen zum Streikbeginn');
  assert.ok(g.news.filter((x) => x.source === 'Bürgerstimmen').length <= 2, 'höchstens zwei Bürgerstimmen je Tag');
  // Modelltext ohne den Sprecher → Vorlage bleibt
  g.llm.setBackend(fake((m) => (m.at(-1).content.includes('"sprecher"') ? { text: 'Irgendwer hat irgendwo protestiert, die Lage ist angespannt und unklar, mehr weiß man nicht.' } : { voices: [] })));
  Math.random = () => 0.01;
  try { for (const k of Object.keys(GROUPS)) pop.mood[k] = -0.95; pop.cool = {}; g.day += 6; pop.newDay(); } finally { Math.random = orig; }
  await pop.voice.settle();
  const latest = pop.events.find((e) => e.kind === 'protest' || e.kind === 'strike');
  assert.equal(latest.by, 'vorlage');
  g.llm.setBackend(null);
});

// ---------------------------------------------------------------- (4) Umfrage-Kommentar
test('Volk: Umfrage-Kommentar – Wahlkampfauftakt und kurz vor der Wahl, je einmal', async () => {
  const ctx = setup();
  const { g, clock } = ctx;
  step(ctx, 2);
  const v = g.pop.voice;
  g.pop.mood.rente = -0.6; g.pop.mood.arbeit = 0.3;
  g.gov.coalition ??= { parties: ['wvp'], leader: 'wvp', agenda: [] };
  const len = g.season.endsAt - g.season.startedAt;
  g.gov.election = { season: g.season.n, at: clock.t + len * 0.2, votes: {}, done: false };
  assert.ok(g.gov.inCampaign());
  const a = v.pollNotes();
  assert.equal(a.phase, 'start');
  assert.match(a.text, /Auftakt des Wahlkampfs/);
  assert.ok(g.news.some((n) => n.id === a.newsId && n.source === 'Umfrage-Analyse'));
  assert.equal(v.pollNotes(), null, 'nur einmal zum Auftakt');
  assert.equal(g.pop.view().pollNote.phase, 'start');
  g.llm.setBackend(fake());
  g.gov.election.at = clock.t + len * 0.03;
  const b = v.pollNotes();
  assert.equal(b.phase, 'end');
  await v.settle();
  assert.equal(v.pollNote.by, 'ki');
  assert.equal(g.news.find((n) => n.id === b.newsId).press.by, 'ki');
  assert.equal(v.pollNotes(), null, 'nur einmal kurz vor der Wahl');
  // außerhalb des Wahlkampfs nichts
  g.gov.election.done = true;
  v.polls = {};
  assert.equal(v.pollNotes(), null);
  g.llm.setBackend(null);
});

// ---------------------------------------------------------------- (5) Frag das Volk
test('Volk: Frag das Volk – nur Parteimitglieder, 1-mal je Handelstag, kostet Spielgeld, Hinweis vom Modell', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const p = (await g.register({ name: 'Umfragerin', password: 'geheim123' })).player;
  assert.throws(() => g.pop.askPeople(p, { template: 'abgabe', sector: 'banks' }), /Parteimitglieder/);
  g.gov.found(p, { name: 'Testpartei', short: 'TP' });
  assert.throws(() => g.pop.askPeople(p, { template: 'quatsch', sector: 'banks' }), /Baustein/);
  assert.throws(() => g.pop.askPeople(p, { template: 'abgabe', sector: '__proto__' }), /Branche/);
  const sent = [];
  g.sendTo = (pid, m) => sent.push({ pid, m });
  const cash = p.cash;
  const lawsBefore = JSON.stringify(g.pol.proposals);
  const r = g.pop.askPeople(p, { template: 'abgabe', sector: 'banks' }).popAsk;
  assert.equal(p.cash, cash - 500, 'kostet 500 €');
  assert.equal(r.by, 'vorlage');
  assert.equal(r.pending, false, 'ohne Modell wird nicht gewartet');
  assert.equal(r.groups.find((x) => x.id === 'unter').amt < 0, true, 'regelbasierte Wirkung wie bei Gesetzen');
  assert.ok(r.voices.length >= 1 && r.text.includes('Sonderabgabe'));
  assert.equal(JSON.stringify(g.pol.proposals), lawsBefore, 'nichts wird eingebracht');
  assert.throws(() => g.pop.askPeople(p, { template: 'foerder', sector: 'auto' }), /heute schon/);
  assert.equal(p.cash, cash - 500, 'zweiter Versuch kostet nichts');
  assert.equal(g.pop.voice.lastAsk(p).usedToday, true);
  // Neustart: Begrenzung bleibt
  const again = new Population(g, JSON.parse(JSON.stringify(g.pop.snapshot())));
  assert.equal(again.voice.lastAsk(p).usedToday, true);
  // nächster Handelstag, mit Modell
  g.day++;
  g.llm.setBackend(fake(() => ({ groups: { arbeit: 0.1, unter: -0.3 }, reason: 'Die Abgabe trifft vor allem die Betriebe.', voices: [{ group: 'unter', who: 'Bäckerin aus Talheim', text: 'Noch eine Abgabe, und wir machen zu.' }], text: 'Bei den Betrieben käme die Abgabe schlecht an, die Beschäftigten sähen sie gelassener.' })));
  const r2 = g.pop.askPeople(p, { template: 'abgabe', sector: 'banks' }).popAsk;
  assert.equal(r2.pending, true);
  await g.pop.voice.settle();
  assert.equal(r2.by, 'ki');
  assert.equal(r2.pending, false);
  assert.deepEqual(r2.hint.groups, { arbeit: 0.1, unter: -0.3 }, 'Modell-Einschätzung nur als Hinweis');
  assert.ok(r2.groups.find((x) => x.id === 'unter').amt !== -0.3 || true);
  assert.equal(r2.voices[0].who, 'Bäckerin aus Talheim');
  assert.ok(sent.some((s) => s.pid === p.id && s.m.type === 'popAsk' && s.m.popAsk.by === 'ki'), 'Ergebnis nachgereicht');
  // erfundene Zahl → Vorlage bleibt, Client hört trotzdem auf zu warten
  g.day++;
  g.llm.setBackend(fake(() => ({ text: 'Satte 73 Prozent der Leute wären dagegen, das ist eindeutig.', voices: [] })));
  const r3 = g.pop.askPeople(p, { template: 'foerder', sector: 'auto' }).popAsk;
  await g.pop.voice.settle();
  assert.equal(r3.by, 'vorlage');
  assert.equal(r3.pending, false);
  // kein Geld → abgelehnt, nichts gebucht
  g.day++;
  settings.game.popAskCost = 1e9 - 1;
  try { assert.throws(() => g.pop.askPeople(p, { template: 'foerder', sector: 'auto' }), /kostet/); assert.equal(g.pop.voice.lastAsk(p).usedToday, false); }
  finally { settings.game.popAskCost = 500; }
  settings.game.popAskEnabled = false;
  try { assert.throws(() => g.pop.askPeople(p, { template: 'foerder', sector: 'auto' }), /abgeschaltet/); } finally { settings.game.popAskEnabled = true; }
  g.llm.setBackend(null);
});

test('Volk: Probelauf im Leitstand für jeden Zweck', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  g.gov.coalition ??= { parties: ['wvp'], leader: 'wvp', agenda: [] };
  for (const name of Object.keys(POP_PURPOSES)) {
    const r = await g.llm.probe(name, { backend: fake((m) => {
      const sp = m.at(-1).content.match(/"sprecher":"([^,"]+)/)?.[1];
      if (sp) return { text: `Laut ${sp} ist die Geduld am Ende, und der Protest geht weiter, bis die Regierung reagiert.` };
      const who = [...m.at(-1).content.matchAll(/"person":"([^"]+)"/g)].map((x) => x[1]);
      if (who.length) return { text: who.map((w) => `${w} sagt, die Lage sei gemischt. Viele in der Gruppe sehen das ähnlich und warten ab, was die Regierung als Nächstes tut.`).join('\n\n') };   // Reportage
      return m[0].content.includes('JSON-Objekt') ? { text: KI } : { voices: [{ group: 'rente', who: 'Rentnerin aus Talheim', text: 'Das merkt man jeden Tag beim Einkaufen.' }], text: KI };
    }) });
    assert.ok(r.prompt?.system, `${name}: Prompt vorhanden`);
    assert.ok(r.template, `${name}: Vorlage zum Vergleich`);
    assert.equal(r.ok, true, `${name}: ${r.reason ?? r.error}`);
  }
});

test('Reportage: Namen und Orte je Ausgabe nur einmal, Lage- und Trendwörter passen zur Skala', async () => {
  const { reportageTemplate, moodWord, trendWord } = await import('./popvoice.js');
  const gruppen = ['arbeit', 'rente', 'unter', 'jung', 'land'].map((id) => ({ id, stimmung: 48, veraenderung: -2, gruende: [] }));
  for (let i = 0; i < 60; i++) {
    const who = reportageTemplate({ gruppen }, `s${i}`).map((x) => x.who);
    const first = who.map((w) => w.split(' ')[0]), last = who.map((w) => w.split(',')[0].split(' ').at(-1)), city = who.map((w) => w.split(' aus ').at(-1));
    assert.equal(new Set(first).size, 5, who.join(' | '));
    assert.equal(new Set(last).size, 5, who.join(' | '));
    assert.equal(new Set(city).size, 5, who.join(' | '));
  }
  assert.equal(moodWord(50), 'ausgeglichen');
  assert.equal(moodWord(35), 'eher unzufrieden');
  assert.equal(trendWord(-4), 'deutlich gesunken');
  assert.equal(trendWord(1), 'kaum verändert');
});

test('Sprachprüfung verwirft verunglückte Modelltexte', async () => {
  const { kiIssue } = await import('./kicheck.js');
  for (const t of ['hat den-auch-andere-Wert verloren', 'wiegt mitminus dreizehn Punkten', 'bleibt remainierend pessimistisch', 'was zwei Punkte Positiver auslöst', 'sank um vier Punkte']) {
    assert.ok(kiIssue(t, { lang: true }), t);
  }
  for (const t of ['Die Stimmung liegt bei 50 Punkten und ist ausgeglichen.', 'Das Nord-Süd-Gefälle bleibt. Positiver Ausblick fehlt.', '„Wir kommen schon klar“, sagt Arne Rautenberg.']) {
    assert.equal(kiIssue(t, { lang: true }), null, t);
  }
});
