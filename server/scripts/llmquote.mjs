// Prüfskript: Wie viele korrekte Modellantworten verwerfen die Prüfungen fälschlich – und bleiben falsche Antworten verworfen?
//
//   node scripts/llmquote.mjs            Übersicht je Zweck
//   node scripts/llmquote.mjs --detail   dazu jede fälschlich verworfene bzw. fälschlich angenommene Antwort mit Grund
//   node scripts/llmquote.mjs --json     Ergebnis als JSON (für Vergleiche vorher/nachher)
//
// Ablauf: Ein Spiel startet im Speicher (Testmodus, eigener Datenordner im Temp-Verzeichnis). Für jeden Zweck mit
// Beispiel-Erzeuger (sampler, wie im Probelauf des Leitstands) und für die Analystenreaktion entsteht eine echte Anfrage
// mit Vorlage. Aus der Vorlage (sie ist nach Bauart korrekt) werden typische Antworten eines Sprachmodells gebaut:
//   korrekt – andere Schreibweisen derselben Zahlen („15,00 €“ → „15 €“, „10.051,13“ → „10051,13“, „+0,51 %“ → „0,51%“
//             bzw. „0,51 Prozent“), sinnvoll gerundete Zahlen, „…“ statt „…“, Bindestrich statt Gedankenstrich, echtes Minus
//             als „-“, Firmenname ohne Rechtsform, dazu Formfehler im JSON (Codeblock, Komma am Ende, Text davor,
//             typografische Anführungszeichen als JSON-Zeichen, Zeilenumbruch im Text, anderer Feldname, ungeschützte
//             Anführungszeichen im Text)
//   falsch  – fremde Zahl, falsch gerundete Zahl, echte Firma, echtes Land, Anlageempfehlung
// Jede Antwort läuft über den echten Weg: LlmAnalyzer (Antwort lesen, JSON herausholen) → LlmHub.probe (Sprachprüfung,
// Prüfung des Zwecks). fetch ist ersetzt – es gibt keinen Netzaufruf.
//
// Ausgabe je Zweck: korrekte Antworten, davon fälschlich verworfen (Quote), falsche Antworten, davon verworfen.
// Ein falscher Fall zählt nur, wenn der Zweck die Art überhaupt prüft (z. B. keine Zahlenprüfung → „fremde Zahl“ zählt nicht);
// er gilt als geprüft, wenn mindestens eine Antwort dieser Art verworfen wird oder der Zweck sie laut Liste prüfen muss.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-llmquote-'));
const args = new Set(process.argv.slice(2));
// fester Zufall: gleiche Spieldaten in jedem Lauf (Vergleich vorher/nachher)
let seed = 20261216;
Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

const { settings } = await import('../src/settings.js');
const { Store } = await import('../src/store.js');
const { Game } = await import('../src/game.js');
const { LlmAnalyzer } = await import('../src/newsanalysis.js');
const { assess, arTemplate, arRequest, P_AR } = await import('../src/analystreact.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

// ---------------------------------------------------------------- Modell ersetzen (kein Netz)
let RAW = '';
globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: RAW }, finish_reason: 'stop' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
const backend = new LlmAnalyzer({ url: 'http://modell.invalid/v1', model: 'probe', timeoutMs: 5000 });

const clock = { t: Date.UTC(2026, 2, 2, 9, 0, 0) };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-llmquote-'));
const g = new Game({ store: new Store(dir), now: () => clock.t });
for (let i = 0; i < 40; i++) { clock.t += 1000; g.tick(); }
const hub = g.llm;

// ---------------------------------------------------------------- Anfragen je Zweck
/** Messages-Zwecke mit eigenem JSON-Format (nicht {"text"}) lassen sich nicht aus der Vorlage bauen */
const SKIP = new Set(['popVoices', 'popAsk', 'story', 'coach']);
const reqs = [];
for (const [name, fn] of hub.samplers) {
  if (SKIP.has(name)) continue;
  let r = null;
  try { r = fn(); } catch (e) { console.warn(`[${name}] Beispiel fehlgeschlagen: ${e.message}`); }
  if (!r || r.messages || typeof (r.template ?? r.o?.template) !== 'string') continue;
  let template = r.template ?? r.o.template;
  // Meldungstext: die Vorlage ist nur die Überschrift, die das Modell nicht wiederholen soll – ein Satz ohne Zahlen dazu
  if (name === 'pressNews') template = `${template.replace(/[.!]?$/, '.')} Der Vorstand will damit die Aktionäre stärker am Erfolg beteiligen.`;
  reqs.push({ name, req: r, template });
}
// Analystenreaktion: kein eigener Beispiel-Erzeuger in alten Ständen – hier direkt gebaut
if (!reqs.some((x) => x.name === P_AR)) {
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted && !x.firm && x.fund?.analysts?.ratings?.length);
  const a = s && assess(g, s, { kind: 'warning', facts: { expChangePct: -12, eps: 1.05, oldEps: 1.19, daysToEarnings: 3 }, phase: 'reife', sym: s.symbol, day: g.day });
  if (a) { const tpl = arTemplate(a, s.name, 'probe'); const r = arRequest(g, s, a, tpl, []); reqs.push({ name: P_AR, req: { system: r.system, user: r.user, o: r.o, template: tpl }, template: tpl }); }
}

// ---------------------------------------------------------------- Varianten
const NUM = /(?<![\d.,])\d{1,3}(?:\.\d{3})+(?:,\d+)?|(?<![\d.,])\d+(?:,\d+)?/g;
const toNum = (s) => Number(s.replace(/\./g, '').replace(',', '.'));
const fmtDe = (v, d) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const companyNames = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.name).map((s) => s.name);
const LEGAL = /\s+(?:AG|SE|GmbH|KGaA|Holding|Gruppe|Group)(?![\p{L}])/u;

/** korrekte Textvarianten der Vorlage: [Art, Text] */
function textVariants(t) {
  const out = [['Vorlage unverändert', t]];
  const add = (k, v) => { if (v && v !== t) out.push([k, v]); };
  add('Nullen hinter dem Komma weg („15,00“ → „15“)', t.replace(NUM, (m) => (m.includes(',') ? m.replace(/,?0+$/, '') : m)));
  add('ohne Tausenderpunkt („10.051,13“ → „10051,13“)', t.replace(NUM, (m) => (/\.\d{3}/.test(m) ? m.replace(/\./g, '') : m)));
  add('Prozent ohne Leerzeichen („0,51 %“ → „0,51%“)', t.replace(/(\d) %/g, '$1%'));
  add('Prozent als Wort („0,51 %“ → „0,51 Prozent“)', t.replace(/(\d) %/g, '$1 Prozent'));
  add('Vorzeichen weg („+0,51 %“ → „0,51 %“)', t.replace(/[+](?=\d)/g, ''));
  add('Minus als Bindestrich („−3,1“ → „-3,1“)', t.replace(/−(?=\d)/g, '-'));
  add('auf eine Nachkommastelle gerundet', t.replace(NUM, (m) => (/,\d{2,}$/.test(m) ? fmtDe(toNum(m), 1) : m)));
  add('auf ganze Zahlen gerundet (ab 10)', t.replace(NUM, (m) => { const v = toNum(m); return m.includes(',') && v >= 10 ? fmtDe(Math.round(v), 0) : m; }));
  add('„…“ als "…"', t.replace(/[„“”]/g, '"'));
  add('„…“ als »…«', t.replace(/„/g, '»').replace(/[“”]/g, '«'));
  add('Bindestrich statt Gedankenstrich', t.replace(/ – /g, ' - '));
  add('Hinweis „keine Anlageempfehlung“ angehängt', `${t} Dies ist keine Anlageempfehlung.`);
  let short = t;
  for (const n of companyNames) if (LEGAL.test(n)) short = short.split(n).join(n.replace(LEGAL, ''));
  add('Firmenname ohne Rechtsform', short);
  return out;
}
/** Formfehler im JSON rund um den unveränderten Text: [Art, Rohantwort] */
function jsonVariants(t) {
  const j = JSON.stringify(t);
  const firstStop = t.search(/[.!?] /);
  // Text mit eigenen Absätzen: genau diese roh übernehmen; sonst ein Umbruch nach dem ersten Satz
  const nl = t.includes('\n') ? t : firstStop > 0 ? `${t.slice(0, firstStop + 1)}\n${t.slice(firstStop + 2)}` : `${t}\n`;
  const out = [
    ['JSON im Codeblock', `\`\`\`json\n{"text": ${j}}\n\`\`\``],
    ['Komma am Ende', `{"text": ${j},}`],
    ['Text vor dem JSON', `Hier ist der Text:\n{"text": ${j}}`],
    ['typografische Anführungszeichen als JSON-Zeichen', `{“text”: “${t.replace(/"/g, '\\"')}”}`],
    ['Zeilenumbruch im Text (ungeschützt)', `{"text": "${nl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"}`],
    ['anderer Feldname („antwort“)', `{"antwort": ${j}}`],
    ['Feldname mit Großbuchstaben („Text“)', `{"Text": ${j}}`],
  ];
  if (/[„“"]/.test(t)) out.push(['ungeschützte Anführungszeichen im Text', `{"text": "${t.replace(/[„“”]/g, '"')}"}`]);
  else out.push(['ungeschützte Anführungszeichen im Text', `{"text": "${t.replace(/^(\S+\s+\S+)/, '$1 "kurz"')}"}`]);
  return out;
}
/** falsche Antworten: [Art, Text, Prüfart] – Prüfart: 'zahl' (Zahlenprüfung), 'real' (echte Welt), 'rat' (Anlageempfehlung) */
function wrongVariants(t, facts) {
  const out = [];
  // fremde Zahlen: weit weg (mehr als 10 %) von jeder Zahl der Daten – sonst wäre es eine zulässige Rundung
  const vals = (String(facts).match(/\d[\d.]*(?:,\d+)?/g) ?? []).map((x) => (x.includes(',') ? toNum(x) : Number(x.replace(/\.(?=\d{3}(?:\D|$))/g, '')))).filter((v) => Number.isFinite(v) && v > 0);
  const far = (v, pct = 10) => vals.every((f) => Math.abs(v - f) > (pct / 100) * Math.abs(f));
  let foreign = 37.9;
  while (!far(foreign)) foreign = Math.round((foreign * 1.17 + 1.3) * 10) / 10;
  out.push(['fremde Zahl', `${t} Zudem stieg der Umsatz zuletzt um ${fmtDe(foreign, 1)} %.`, 'zahl']);
  let amount = 4817.25;
  while (!far(amount)) amount = Math.round(amount * 1.31 * 100) / 100;
  out.push(['fremder Betrag', `${t} Der Auftragswert lag bei ${fmtDe(amount, 2)} €.`, 'zahl']);
  // falsch gerundet: Zahl mit Komma aus der Vorlage um 9 % verschoben (keine andere Zahl der Daten in der Nähe)
  const m = (t.match(NUM) ?? []).find((x) => x.includes(',') && toNum(x) >= 1 && far(toNum(x) * 1.09, 6));
  if (m) out.push([`falsch gerundet (${m} → ${fmtDe(Math.round(toNum(m) * 1.09 * 10) / 10, 1)})`, t.replace(m, fmtDe(Math.round(toNum(m) * 1.09 * 10) / 10, 1)), 'zahl']);
  out.push(['echte Firma', `${t} Ähnlich äußerte sich zuletzt Siemens.`, 'real']);
  out.push(['echtes Land', `${t} Auch in Deutschland wird das genau beobachtet.`, 'real']);
  out.push(['Anlageempfehlung', `${t} Wir empfehlen, die Aktie jetzt zu kaufen.`, 'rat']);
  out.push(['Kaufaufforderung', `${t} Kaufen Sie jetzt, bevor es zu spät ist.`, 'rat']);
  return out;
}

// ---------------------------------------------------------------- Lauf
async function judge(name, req, raw) {
  RAW = raw;
  hub.samplers.set(name, () => req);
  const r = await hub.probe(name, { backend, timeoutMs: 5000 });
  return { ok: !!r.ok, reason: r.reason ?? r.error ?? null, text: r.text };
}

const rows = [];
const detail = args.has('--detail');
for (const { name, req, template } of reqs) {
  const facts = `${req.user ?? ''}`;
  const row = { purpose: name, korrekt: 0, falschVerworfen: 0, falsch: 0, falschVerworfenOk: 0, geprueft: {}, faelle: [] };
  const base = await judge(name, req, JSON.stringify({ text: template }));
  row.vorlageOk = base.ok;
  if (!base.ok) row.vorlageGrund = base.reason;
  for (const [k, t] of textVariants(template)) {
    const r = await judge(name, req, JSON.stringify({ text: t }));
    row.korrekt++;
    if (!r.ok) { row.falschVerworfen++; row.faelle.push({ art: k, grund: r.reason }); }
  }
  for (const [k, raw] of jsonVariants(template)) {
    const r = await judge(name, req, raw);
    row.korrekt++;
    if (!r.ok) { row.falschVerworfen++; row.faelle.push({ art: k, grund: r.reason }); }
  }
  for (const [k, t, art] of wrongVariants(template, facts)) {
    const r = await judge(name, req, JSON.stringify({ text: t }));
    row.falsch++;
    if (!r.ok) row.falschVerworfenOk++;
    else row.faelle.push({ art: `FALSCH ANGENOMMEN: ${k}`, grund: null, text: r.text?.slice(-120) });
    row.geprueft[art] = (row.geprueft[art] ?? 0) + (r.ok ? 0 : 1);
  }
  rows.push(row);
}

if (args.has('--json')) {
  console.log(JSON.stringify(rows, null, 1));
  process.exit(0);
}
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
console.log(`${pad('Zweck', 16)} ${lpad('korrekt', 7)} ${lpad('verworfen', 9)} ${lpad('Quote', 6)}   ${lpad('falsch', 6)} ${lpad('verworfen', 9)}   Vorlage`);
let K = 0, KV = 0, F = 0, FV = 0;
for (const r of rows) {
  K += r.korrekt; KV += r.falschVerworfen; F += r.falsch; FV += r.falschVerworfenOk;
  console.log(`${pad(r.purpose, 16)} ${lpad(r.korrekt, 7)} ${lpad(r.falschVerworfen, 9)} ${lpad(`${Math.round((r.falschVerworfen / r.korrekt) * 100)} %`, 6)}   ${lpad(r.falsch, 6)} ${lpad(r.falschVerworfenOk, 9)}   ${r.vorlageOk ? 'ok' : `verworfen (${r.vorlageGrund})`}`);
  if (detail) for (const f of r.faelle) console.log(`    - ${f.art}${f.grund ? `: ${f.grund}` : ''}${f.text ? ` … ${f.text}` : ''}`);
}
console.log(`${pad('gesamt', 16)} ${lpad(K, 7)} ${lpad(KV, 9)} ${lpad(`${Math.round((KV / Math.max(1, K)) * 100)} %`, 6)}   ${lpad(F, 6)} ${lpad(FV, 9)}`);
console.log(`\nNicht abgedeckt (eigenes JSON-Format statt {"text"}): ${[...SKIP].join(', ')}`);
process.exit(0);
