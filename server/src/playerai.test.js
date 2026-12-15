// Spieler: KI-Texte (playerai.js) – Rückfall ohne Sprachmodell je Punkt, Datenschutz (nur eigene Daten, nur für den
// Spieler selbst sichtbar), Limits (Kommentator, Glossar-Kontingent, Stundenbudget), Zwischenspeicher, Zahlen- und
// Empfehlungsprüfung, Vorprüfung gemeldeter Nachrichten (nur Hinweis, nie Sperre).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.LLM_URL = '';
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pai-'));
process.env.DATA_DIR = ROOT;
after(() => { try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch { /* egal */ } });
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const A = await import('./playerai.js');
const { setPrefs } = await import('./notifyprefs.js');
const { NOTIF_CATS } = await import('../public/js/notifycore.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, battlePauseClosed: false });
settings.news.enabled = false;
const DEF = { paiPerHour: 20, paiCommentMin: 10, paiCommentMax: 6, paiExamplePerDay: 8, paiCertRarePct: 10 };

let n = 0;
const dir = () => fs.mkdtempSync(path.join(ROOT, `g${++n}-`));
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
/** Sprachmodell-Attrappe: answer(system, user) → Text; zählt die Aufrufe */
function stub(g, answer) {
  const calls = [];
  g.llm.setBackend({ stats: {}, chat: async (messages) => { const sys = messages[0].content, user = messages.at(-1).content; calls.push({ sys, user }); return { text: answer(sys, user) }; } });
  return calls;
}
async function world(names = ['Anna', 'Bernd', 'Clara', 'Dora', 'Emil']) {
  Object.assign(settings.game, DEF);
  const g = new Game({ store: new Store(dir()) });
  const ps = [];
  for (const nm of names) ps.push(await player(g, nm));
  return { g, ps, stock: [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted) };
}
/** Depot mit einer Position und zwei geschlossenen Trades in der Woche */
function trades(g, p, s) {
  const px = s.last;
  p.positions[s.symbol] = { qty: 100, avgCost: px * 0.9 };
  p.cash -= 100 * px * 0.9;
  const t = Date.now() - 3600_000;
  g.recordFill({ ts: t, owner: p.id, account: p.id, symbol: s.symbol, side: 'buy', qty: 10, price: px * 0.95, fee: 2, realized: 0, kind: 'trade' });
  g.recordFill({ ts: t + 600_000, owner: p.id, account: p.id, symbol: s.symbol, side: 'sell', qty: 10, price: px, fee: 2, realized: 10 * px * 0.05 - 2, kind: 'trade' });
  g.flush(true);
}

test('Einstellungen, Zwecke und Hinweis-Kategorie sind angemeldet', async () => {
  const { g } = await world(['Ida']);
  for (const [k, set] of Object.entries(A.SETTINGS)) {
    assert.ok(set in settings.game, `Einstellung ${set}`);
    assert.ok(g.llm.purposes.has(A.P[k]), `Zweck ${A.P[k]}`);
  }
  assert.ok(NOTIF_CATS.some((c) => c.k === 'weekletter' && c.kinds.includes('weekletter')), 'Wochenbrief abschaltbar');
  assert.ok(A.ADVICE2_RE.test('Du solltest die Aktie jetzt kaufen'));
  assert.ok(A.ADVICE2_RE.test('Der Kurs dürfte weiter steigen'));
  assert.ok(!A.ADVICE2_RE.test('Die Aktie stieg um zwei Prozent'));
});

test('Ohne Sprachmodell: jeder Punkt hat eine Vorlage, das Spiel läuft gleich', async () => {
  const { g, ps, stock } = await world();
  const [a, b, c, d, e] = ps;
  // 8. Wochenbrief: Posteingang, nur beim Spieler selbst
  trades(g, a, stock);
  const wl = g.pai.weekLetter(a, { pct: 1.25, index: 0.5, rank: 1, of: 5, week: 's1|w1' }, 0);
  assert.equal(wl.by, 'vorlage');
  // Vorlage = Offline-Text (erlebnis.js spWochenbrief): wechselnde Fassungen, Zahlen genau aus den Daten
  assert.match(wl.text, /\+1,25 %/);
  assert.match(wl.text, /\+0,50 %/);
  assert.match(wl.text, /1 von 5/);
  assert.ok(!A.ADVICE2_RE.test(wl.text), 'keine Empfehlung in der Vorlage');
  assert.equal(a.inbox[0].kind, 'weekletter');
  assert.equal(a.inbox[0].text, wl.text);
  assert.ok(!b.inbox.some((i) => i.kind === 'weekletter'), 'nur der eigene Posteingang');
  // 9. Kommentator: Führungswechsel mit Abstand, höchstens paiCommentMax Zeilen
  const bt = g.bat.start(a, b, 'classic', g.bat.durations()[2]);
  const t0 = Date.now();
  assert.equal(g.pai.battleTick(bt, { aReturn: 1, bReturn: 0 }, t0), null, 'erste Führung: noch kein Kommentar');
  const l1 = g.pai.battleTick(bt, { aReturn: 0, bReturn: 1.2 }, t0 + 15 * 60_000);
  assert.equal(l1.kind, 'wechsel');
  assert.match(l1.text, /Bernd/);
  assert.equal(g.pai.battleTick(bt, { aReturn: 2, bReturn: 0 }, t0 + 15 * 60_000 + 1000), null, 'Abstand zwischen zwei Zeilen');
  settings.game.paiCommentMax = 1;
  assert.equal(g.pai.battleTick(bt, { aReturn: 0, bReturn: 2 }, t0 + 60 * 60_000), null, 'höchstens paiCommentMax Zeilen');
  settings.game.paiCommentMax = 6;
  assert.equal(bt.comments.length, 1);
  // Spielbericht nach dem Ende (Hook): Anna gewinnt
  a.cash += 5000;
  bt.endsAt = Date.now() - 1;
  g.bat.tick();
  assert.equal(bt.status, 'done');
  assert.equal(bt.report.by, 'vorlage');
  assert.match(bt.report.text, /Anna/);
  assert.match(bt.report.text, /Bernd/);
  // Turnierbericht
  const t = { id: 'tx', name: 'Herbstpokal', modeName: 'Klassisch', totalRounds: 2, seeds: [{}, {}, {}, {}], winnerName: 'Clara', runnerUpName: 'Dora',
    rounds: [[{ aName: 'Clara', bName: 'Emil', winnerName: 'Clara', aReturn: 1.5, bReturn: -0.5 }, { aName: 'Dora', bName: 'Anna', winnerName: 'Dora', aReturn: 0.4, bReturn: 0.1 }], [{ aName: 'Clara', bName: 'Dora', winnerName: 'Clara', aReturn: 2, bReturn: 1 }]] };
  g.tour.hall.unshift({ id: 'tx', name: 'Herbstpokal', winner: 'Clara' });
  const tr = g.pai.tourReport(t);
  assert.match(tr.text, /Clara/);
  assert.match(tr.text, /Herbstpokal/);
  assert.match(tr.text, /Dora/);
  assert.match(tr.text, /\+2,00 % zu \+1,00 %/);
  assert.match(tr.text, /Emil \(Halbfinale\)/);
  assert.equal(g.tour.hall[0].report, t.report, 'Bericht auch in der Ruhmeshalle der Turniere');
  // 10. Fondsbrief und Clan-Chronik
  g.clubs.create(c, { name: 'Nordlicht', tag: 'NL' });
  const club = g.clubs.clubOf(c.id);
  g.clubs.openFund(c);
  g.clubs.invest(c, 5000);
  const fl = g.pai.fundLetter(club, 'quartal');
  assert.equal(fl.by, 'vorlage');
  assert.match(fl.text, /^Liebe /);
  assert.match(fl.text, /100,00 €/);
  assert.ok(c.inbox.some((i) => i.kind === 'fund' && /Fondsbrief/.test(i.title)));
  assert.equal(g.clubs.view(c).club.fundLetters.length, 1, 'Mitglieder sehen den Brief');
  assert.equal(g.clubs.view(d, club.id).club.fundLetters.length, 0, 'Fremde sehen ihn nicht');
  g.prog.refresh();
  const ch = g.pai.chronicle(club);
  assert.match(ch.text, /Saison 1\b/);
  assert.match(ch.text, /Nordlicht/);
  assert.equal(g.clubs.view(d, club.id).club.chronicle.length, 1, 'Chronik ist öffentlich');
  assert.equal(g.pai.chronicle(club), null, 'eine Chronik je Saison');
  // 11. Laudatio
  const h = { season: 1, top: [{ name: 'Clara', returnPct: 12.5 }, { name: 'Anna', returnPct: 8 }, { name: 'Bernd', returnPct: 3.25 }] };
  g.pai.laudSeason(h, 5);
  assert.match(h.laud.text, /Clara/);
  assert.match(h.laud.text, /\+12,50 %/);
  assert.match(h.laud.text, /Anna.*\+8,00 %/);
  const y = { year: 1, from: 1, to: 4, top: [{ name: 'Dora', pts: 410 }, { name: 'Emil', pts: 300 }] };
  g.pai.laudYear(y);
  assert.match(y.laud.text, /Dora/);
  assert.match(y.laud.text, /410 Karrierepunkte/);
  assert.match(y.laud.text, /Saisons 1 bis 4/);
  // 12. Urkunde: der Erste mit einem Erfolg (5 Spieler) – nur beim Spieler selbst
  g.unlock(e, 'tournament_win');
  assert.equal(e.certs?.length, 1);
  assert.equal(e.certs[0].by, 'vorlage');
  assert.match(e.certs[0].text, /Erste|niemand/i);
  assert.equal(g.pai.certs(d).certs.length, 0, 'fremde Urkunden nicht sichtbar');
  g.unlock(d, 'tournament_win');
  assert.ok(!d.certs?.length, 'zweiter von fünf (40 %) ist nicht selten');
  // 13. Glossar-Beispiel: aus den Spieldaten bzw. das feste Beispiel
  const ex = g.pai.example(a, { term: 'Spread', symbol: stock.symbol }).ex;
  const bid = stock.book.bestBid(), ask = stock.book.bestAsk();
  if (bid && ask && ask > bid) { assert.equal(ex.by, 'spiel'); assert.match(ex.text, new RegExp(stock.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); } else assert.equal(ex.by, 'vorlage');
  assert.equal(ex.pending, false, 'ohne Modell nichts offen');
  const kg = g.pai.example(a, { term: 'Kaufkraft' }).ex;
  assert.equal(kg.by, 'spiel');
  assert.match(kg.text, /Kaufkraft/);
  assert.match(g.pai.example(a, { term: 'Abgeltungsteuer' }).ex.text, /26,375 %/, 'festes Beispiel aus dem Glossar');
  assert.throws(() => g.pai.example(a, { term: '<script>' }), /Unbekannter Begriff/);
  // 14. Vorprüfung ohne Modell: Hinweis der festen Musterprüfung (Wortlaut offline), nie „unbedenklich“
  assert.equal(g.pai.reportCheck(1, { text: 'Hallo' }), true);
  const h1 = g.pai.hint(1);
  assert.equal(h1.flag, 'offen');
  assert.equal(h1.by, 'offline');
  assert.equal(h1.label, 'ohne festen Befund');
  assert.ok(h1.why && !/unbedenklich/i.test(h1.why), h1.why);
  assert.equal(g.pai.reportCheck(2, { text: 'Du Vollidiot, verpiss dich', reason: 'Beleidigung' }), true);
  assert.equal(g.pai.hint(2).flag, 'anstoessig');
  assert.match(g.pai.hint(2).why, /anstößig/);
});

test('Hinweis-Einstellung: abgeschalteter Wochenbrief entsteht nicht und fragt das Modell nicht', async () => {
  const { g, ps, stock } = await world(['Hanna', 'Ivo']);
  const calls = stub(g, () => 'Text');
  trades(g, ps[0], stock);
  setPrefs(ps[0], { c: { weekletter: { toast: false, inbox: false, push: false } } });
  assert.equal(g.pai.weekLetter(ps[0], { pct: 1, rank: 1, of: 2, week: 'w' }, 0), null);
  await g.pai.settle();
  assert.equal(calls.length, 0);
  assert.ok(!ps[0].weekLetters?.length);
});

test('Mit Sprachmodell: Texte ersetzt, nur eigene Daten im Prompt, fremde Zahlen und Empfehlungen verworfen', async () => {
  const { g, ps, stock } = await world();
  const [a, b, c] = ps;
  g.pai.resetTries();
  let mode = 'gut';
  const calls = stub(g, (sys) => {
    if (mode === 'zahl') return 'Diese Woche hast du 999 Euro gewonnen und alles richtig gemacht. Das Depot wirkt aufgeräumt, die Gebühren blieben im Rahmen.';
    if (mode === 'rat') return 'Deine Woche war stark. Du solltest die Aktie jetzt kaufen, der Kurs dürfte steigen und alles wird gut.';
    if (/Wochenbrief/.test(sys)) return 'Deine Woche lief gut: Das Depot legte zu, die Gebühren blieben klein, und die größte Position trägt ein spürbares Gewicht. Eine ruhige Woche mit klarer Linie.';
    if (/Live-Kommentator/.test(sys)) return 'Was für eine Wende – Bernd übernimmt die Spitze im Duell!';
    if (/Spielbericht/.test(sys)) return 'Anna setzt sich im Duell durch und gibt die Führung bis zum Schluss nicht mehr ab, ein souveräner Auftritt.';
    if (/Urkunde/.test(sys)) return 'Herzlichen Glückwunsch, Emil! Als Erster in Wiborien hast du den Turniersieg geholt – eine seltene Leistung.';
    if (/Laudatio/.test(sys)) return 'Wir ehren Clara, die mit Ausdauer und klarem Kopf die Saison gewonnen hat – Glückwunsch auch an Anna und Bernd.';
    if (/an einem Beispiel/.test(sys)) return 'Stell dir vor, du kaufst gerade jetzt: Der Abstand zwischen Geld und Brief ist das, was dich der sofortige Handel kostet.';
    if (/Spielleitung/.test(sys)) return 'belaestigung: Der Absender droht wiederholt.';
    return 'Ein kurzer, sachlicher Text ohne Zahlen für dieses Spiel in Wiborien.';
  });
  // Wochenbrief: Modelltext ersetzt Brief und Posteingang; Prompt nur mit eigenen Daten
  trades(g, a, stock);
  b.positions[stock.symbol] = { qty: 777, avgCost: 1 };
  const wl = g.pai.weekLetter(a, { pct: 2, index: 1, rank: 1, of: 5, week: 'w1' }, 0);
  await g.pai.settle(); await wait();
  assert.equal(a.weekLetters[0].by, 'ki');
  assert.match(a.inbox.find((i) => i.id === wl.item).text, /^Deine Woche lief gut/);
  const wc = calls.find((x) => /Wochenbrief/.test(x.sys));
  assert.ok(wc && !/Bernd|Clara|777/.test(wc.user), 'keine fremden Namen oder Bestände im Prompt');
  // erfundene Zahl und Empfehlung werden verworfen – Vorlage bleibt
  mode = 'zahl';
  const wl2 = g.pai.weekLetter(a, { pct: 2, index: 1, rank: 1, of: 5, week: 'w2' }, 0);
  await g.pai.settle(); await wait();
  assert.equal(a.weekLetters.find((x) => x.id === wl2.id).by, 'vorlage');
  assert.ok(g.llm.rejects(A.P.week).some((r) => /Zahl nicht in den Daten/.test(r.reason)), JSON.stringify(g.llm.rejects(A.P.week)));
  mode = 'rat';
  const wl3 = g.pai.weekLetter(a, { pct: 2, index: 1, rank: 1, of: 5, week: 'w3' }, 0);
  await g.pai.settle(); await wait();
  assert.equal(a.weekLetters.find((x) => x.id === wl3.id).by, 'vorlage');
  mode = 'gut';
  // Kommentator und Spielbericht
  const bt = g.bat.start(a, b, 'classic', g.bat.durations()[2]);
  const t0 = Date.now();
  g.pai.battleTick(bt, { aReturn: 1, bReturn: 0 }, t0);
  g.pai.battleTick(bt, { aReturn: 0, bReturn: 1 }, t0 + 15 * 60_000);
  await g.pai.settle();
  assert.equal(bt.comments[0].by, 'ki');
  a.cash += 5000;
  bt.endsAt = Date.now() - 1;
  g.bat.tick();
  await g.pai.settle();
  assert.equal(bt.report.by, 'ki');
  // Urkunde: nur eigene Angaben im Prompt
  g.unlock(ps[4], 'tournament_win');
  await g.pai.settle();
  assert.equal(ps[4].certs[0].by, 'ki');
  const cc = calls.find((x) => /Urkunde/.test(x.sys) && /"name":"Emil"/.test(x.user));
  assert.ok(!/Anna|Bernd|Clara|Dora/.test(cc.user), cc.user);
  // Glossar: Kontingent je Spieler und Handelstag, Zwischenspeicher für dieselbe Lage
  settings.game.paiExamplePerDay = 2;
  const e1 = g.pai.example(c, { term: 'Spread', symbol: stock.symbol });
  assert.equal(e1.ex.pending, true);
  await g.pai.settle();
  const n0 = calls.length;
  const e1b = g.pai.example(c, { term: 'Spread', symbol: stock.symbol });
  assert.equal(e1b.ex.by, 'ki', 'gleiche Lage aus dem Zwischenspeicher');
  assert.equal(calls.length, n0, 'keine neue Anfrage');
  const eOther = g.pai.example(b, { term: 'Spread', symbol: stock.symbol });
  assert.notEqual(eOther.ex.by, 'ki', 'Zwischenspeicher gilt nur für denselben Spieler (Daten aus dem eigenen Depot)');
  g.pai.example(c, { term: 'KGV', symbol: stock.symbol });
  const e3 = g.pai.example(c, { term: 'Margin', symbol: stock.symbol });
  assert.equal(e3.ex.limited, true, 'Kontingent aufgebraucht');
  assert.equal(e3.quota.left, 0);
  assert.equal(g.pai.example(b, { term: 'Margin', symbol: stock.symbol }).ex.pending, true, 'Kontingent gilt je Spieler (b hat eins verbraucht)');
  await g.pai.settle();
  settings.game.paiExamplePerDay = DEF.paiExamplePerDay;
  // Vorprüfung gemeldeter Nachrichten: Hinweis in der Moderation, keine Sperre
  g.msgs.setPolicy(b, 'all');
  g.msgs.lastSent.clear();
  const m = g.msgs.send(a, { to: 'Bernd', text: 'Ich finde dich, pass bloß auf.' });
  g.msgs.report(b, m.msg.id, 'Drohung');
  await g.pai.settle();
  const rep = g.msgs.adminReports()[0];
  assert.equal(rep.ai.flag, 'belaestigung');
  assert.equal(rep.ai.label, 'Belästigung');
  assert.equal(rep.senderMuted, false, 'nie automatische Sperre');
  assert.equal(rep.done, false, 'Meldung bleibt offen');
  // Speichern und Laden: Hinweise bleiben
  const snap = g.pai.snapshot();
  assert.ok(Object.values(snap.hints).some((x) => x.flag === 'belaestigung'));
});

test('Stundenbudget je Zweck und abgeschalteter Punkt: dann bleibt die Vorlage', async () => {
  const { g } = await world(['Jan', 'Kim']);
  const calls = stub(g, () => 'Eine feierliche Rede auf die Siegerin dieser Saison, mit herzlichem Dank an alle anderen, die bis zum letzten Handelstag mitgekämpft haben.');
  settings.game.paiPerHour = 1;
  const h1 = { season: 7, top: [{ name: 'Jan', returnPct: 5 }] }, h2 = { season: 8, top: [{ name: 'Kim', returnPct: 4 }] };
  g.pai.laudSeason(h1);
  g.pai.laudSeason(h2);
  await g.pai.settle();
  assert.equal(calls.length, 1, 'zweite Anfrage über dem Stundenlimit');
  assert.equal(h1.laud.by, 'ki');
  assert.equal(h2.laud.by, 'vorlage');
  settings.game.paiPerHour = 20;
  settings.game.paiLaud = false;
  const h3 = { season: 9, top: [{ name: 'Jan', returnPct: 1 }] };
  g.pai.laudSeason(h3);
  await g.pai.settle();
  assert.equal(calls.length, 1);
  assert.equal(h3.laud.by, 'vorlage');
  settings.game.paiLaud = true;
  // fertiger Text wird nicht neu bestellt
  assert.equal(g.pai.laudSeason(h1).by, 'ki');
  await g.pai.settle();
  assert.equal(calls.length, 1);
});

test('Saisonende: Laudatio am Eintrag der Ruhmeshalle, Clan-Chronik und Abschlussbrief vor der Auflösung', async () => {
  const { g, ps } = await world(['Lea', 'Max', 'Nia']);
  g.clubs.create(ps[0], { name: 'Hafenkante', tag: 'HK' });
  const club = g.clubs.clubOf(ps[0].id);
  g.clubs.openFund(ps[0]);
  g.clubs.invest(ps[0], 4000);
  ps[0].trades = 10; ps[0].cash += 3000;
  g.endSeason();
  const h = g.prog.hallOfFame[0];
  assert.ok(h.laud?.text, 'Laudatio im Eintrag');
  assert.equal(club.chronicle[0].season, 1);
  assert.ok(club.fundLetters.some((l) => l.kind === 'abschluss'), 'Abschlussbrief vor der Auflösung');
});

test('Vorprüfung ohne Sprachmodell: feste Musterprüfung, Wortlaut passt immer zur Einordnung; abgeschaltet kein Hinweis', async () => {
  const { msgScan, reasonKind } = A;
  const { EINORDNUNG_RE } = await import('./offtext/corpus/c-spieler/meldung.js');
  // Einordnung: Belästigung vor anstößig vor Spam; sonst „offen“
  assert.equal(msgScan('Ich weiß wo du wohnst, du Idiot.').flag, 'belaestigung');
  assert.equal(msgScan('Warum antwortest du nicht? Antworte endlich!').flag, 'belaestigung');
  assert.equal(msgScan('Du Trottel, schau mal auf www.beispielseite.xyz').flag, 'anstoessig');
  assert.equal(msgScan('Gratis Aktien unter www.beispielseite.xyz').flag, 'spam');
  assert.equal(msgScan('kauf jetzt', '', ['kauf jetzt', 'hallo']).wiederholt, 1);
  assert.equal(msgScan('kauf jetzt', '', ['kauf jetzt']).flag, 'spam');
  assert.equal(msgScan('aaaaaaaaaaaaaaaa').flag, 'spam');
  assert.equal(msgScan('Gutes Battle gestern, Glückwunsch!').flag, 'offen');
  assert.equal(msgScan('DAS IST JA UNGLAUBLICH GUT GELAUFEN').laut, true);
  assert.equal(reasonKind(''), null);
  assert.equal(reasonKind('Er bedroht mich'), 'belaestigung');
  assert.equal(reasonKind('Beschimpfung'), 'anstoessig');
  assert.equal(reasonKind('Werbung mit Link'), 'spam');
  assert.equal(reasonKind('nervt'), 'sonstig');
  // Wortlaut je Befund: nennt genau die eigene Einordnung, keine andere, nie „unbedenklich“
  const { g } = await world(['Lea', 'Max']);
  const faelle = [
    ['Ich mach dich fertig, warte nur ab.', 'Bedrohung'], ['Antworte sofort, ich höre nicht auf!', ''], ['Du Hohlkopf und Blödmann', 'Spam'],
    ['Geheimtipp: www.schnellgeld.xyz kostenlos', 'Beleidigung'], ['Guten Morgen, wie läuft es?', 'Belästigung'], ['Hallo', ''], ['GEWONNEN!!! KLICK HIER www.a-b.xyz', 'Werbung'],
  ];
  let id = 100;
  for (const [text, reason] of faelle) {
    for (let k = 0; k < 6; k++) {
      id++;
      const before = k % 2 ? ['Hallo', text] : [];
      g.pai.reportCheck(id, { text, reason, before });
      const h = g.pai.hint(id);
      const scan = msgScan(text, reason, before);
      assert.equal(h.flag, scan.flag, text);
      assert.equal(h.by, 'offline');
      assert.ok(h.why, `${text}: Wortlaut`);
      assert.match(h.why, EINORDNUNG_RE[scan.flag], `${text}: ${h.why}`);
      for (const [f, re] of Object.entries(EINORDNUNG_RE)) if (f !== scan.flag && f !== 'offen') assert.doesNotMatch(h.why, re, `${text}: fremde Einordnung in „${h.why}“`);
      assert.doesNotMatch(h.why, /unbedenklich/i);
      assert.ok(!h.why.includes(text.slice(0, 12)), 'kein Zitat aus der Nachricht');
    }
  }
  // abgeschaltet: kein Hinweis
  settings.game.paiMsgCheck = false;
  try {
    assert.equal(g.pai.reportCheck(999, { text: 'Du Idiot' }), false);
    assert.equal(g.pai.hint(999), null);
  } finally { settings.game.paiMsgCheck = true; }
});
