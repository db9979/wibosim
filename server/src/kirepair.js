// Bereinigung gespeicherter KI-Texte (einmalig beim Laden, Merker g.repairs.kiTexts – game/persist.js).
//
// Seit 0.105.0 prüft kisprache.js jede neue Modellantwort (fremde Schriften, englische Wörter und Bruchstücke,
// zusammengeklebte Wörter, Dezimalpunkt, typische Fehlbildungen; textcheck.js). Texte, die vorher gespeichert wurden,
// blieben aber sichtbar („Werte投资eige“, „EnergieOur long-Position“, „selling pressure“, „reserves Kapital“).
// Hier laufen alle gespeicherten KI-Texte einmal durch dieselbe Prüfung (kiTextIssue). Fällt ein Text durch, kommt
// der Vorlagentext zurück, wenn es einen gibt oder er sich aus den gespeicherten Daten neu bauen lässt – sonst wird
// der Text ausgeblendet bzw. entfernt.
//
// Nur KI-Texte: Jede Ablage erkennt die Quelle eindeutig (by: 'ki', Verfasser ist ein Rivale, Titel „<Rivale> schreibt
// dir“). Von Menschen geschriebene Texte (Kommentare, Analysen, Nachrichten, Leserbriefe) werden nie angefasst.
//
// Dazu (3): Ereignistexte aus der Zeit vor 0.105.0 mit englischem Prozentformat „(-6.17 %)“ → „(−6,17 %)“.
import { kiTextIssue } from './kisprache.js';
import { NPC_PARTIES } from './world.js';
import { billSpeechTemplate, moreSpeechTemplate, debateNewsText, declarationTemplate, pledgeTemplate } from './stagepolitics.js';
import { interviewTemplate } from './stageinterview.js';
import { reviewStoryTemplate } from './stagereview.js';
import { CHARACTERS } from './rivals.js';
import { paperFallback, PAPER_TEXT_KEYS } from './press.js';
import { cleanText } from './llmhub.js';
import { pctDe } from './util.js';

const bad = (t) => kiTextIssue(t);
const kiBad = (o, field = 'text') => !!(o && o.by === 'ki' && typeof o[field] === 'string' && bad(o[field]));

/** Rivalen (KI-Spieler) nach Kennung */
const rivalsOf = (g) => [...(g.players?.values?.() ?? [])].filter((p) => p.rival);

// ---------------------------------------------------------------- (a) Kommentare der Rivalen (Werte und Vorlagen)
/** Kommentare (Tabelle comments) von Rivalen mit Sprachfehlern ausblenden (gelöscht markiert). Spieler: nie. */
export function repairComments(g) {
  const ids = rivalsOf(g).map((p) => p.id);
  const db = g.store?.db;
  if (!ids.length || !db) return 0;
  const rows = db.prepare(`SELECT id, text FROM comments WHERE deleted = 0 AND player IN (${ids.map(() => '?').join(',')})`).all(...ids);
  let n = 0;
  for (const r of rows) if (bad(r.text)) { g.store.deleteComment(r.id); n++; }
  return n;
}

// ---------------------------------------------------------------- (b) Battle-Nachrichten der Rivalen im Posteingang
const NEUTRAL_SAY = 'Gutes Battle – gerne wieder!';
/** fester Spruch des Charakters: Hat der Empfänger gewonnen, hat der Rivale verloren */
function battleLine(char, receiverWon) {
  const say = CHARACTERS[char]?.say;
  const list = receiverWon ? say?.battleLose : say?.battleWin;
  return list?.[0] ?? NEUTRAL_SAY;
}

/** Sprüche von KI-Gegnern im Posteingang („<Rivale> schreibt dir“, älter: „<Rivale>: „…““) durch den festen Spruch ersetzen */
export function repairInbox(g) {
  const rivals = new Map(rivalsOf(g).map((p) => [p.name, p.rival?.char ?? null]));
  let n = 0;
  for (const p of g.players?.values?.() ?? []) {
    if (p.rival || !Array.isArray(p.inbox)) continue;
    let hit = false;
    for (const it of p.inbox) {
      if (it?.kind !== 'battle' || typeof it.title !== 'string') continue;
      const name = it.title.endsWith(' schreibt dir') ? it.title.slice(0, -' schreibt dir'.length) : null;
      if (name && (rivals.has(name) || name === 'Dein Battle-Gegner')) {
        const m = String(it.text ?? '').match(/^„([\s\S]*?)“\s*([\s\S]*)$/);
        if (!m || !bad(m[1])) continue;
        const won = /^Du hast\b/.test(m[2]);
        it.text = cleanText(`„${battleLine(rivals.get(name), won)}“ ${m[2]}`, 500);
        hit = true; n++;
        continue;
      }
      // Format bis 0.6x: Titel „Name: „Spruch““, Text „Nachricht deines Battle-Gegners.“
      const o = it.title.match(/^(.+?): „([\s\S]*)“$/);
      if (o && rivals.has(o[1]) && it.text === 'Nachricht deines Battle-Gegners.' && bad(o[2])) {
        it.title = cleanText(`${o[1]}: „${NEUTRAL_SAY}“`, 120);
        hit = true; n++;
      }
    }
    if (hit) g.markDirty?.(p);
  }
  return n;
}

// ---------------------------------------------------------------- (c) Politik: Debatte, Regierungserklärung, Wahlkampf
/** Debattenbeiträge der Fraktionen (stage.js) und die Meldung zur Debatte auf die Vorlage zurücksetzen */
export function repairPolitics(g) {
  let n = 0;
  for (const e of g.pol?.pipeline ?? []) {
    const d = e?.debate;
    if (!d || !e.bill) continue;
    let changed = false;
    for (const side of ['pro', 'contra']) {
      if (kiBad(d[side])) { d[side].text = billSpeechTemplate(e, side); d[side].by = 'vorlage'; changed = true; n++; }
    }
    for (const sp of d.more ?? []) {
      if (kiBad(sp)) { sp.text = moreSpeechTemplate(e, sp); sp.by = 'vorlage'; changed = true; n++; }
    }
    const news = changed && g.news?.find?.((x) => x.id === `deb-${e.id}`);
    if (news?.press) news.press = { text: debateNewsText(d), by: 'vorlage' };
  }
  const gov = g.gov;
  const decl = gov?.coalition?.declaration;
  if (kiBad(decl)) { decl.text = declarationTemplate(g); decl.by = 'vorlage'; n++; }
  for (const [pid, pl] of Object.entries(gov?.election?.pledges ?? {})) {
    const party = NPC_PARTIES.find((x) => x.id === pid);
    if (party && kiBad(pl)) { pl.text = pledgeTemplate(g, party); pl.by = 'vorlage'; n++; }
  }
  return n;
}

// ---------------------------------------------------------------- (d) Rivalen: Interviews und Lagebild-Notiz
export function repairRivals(g) {
  let n = 0;
  for (const it of g.rivals?.state?.interviews ?? []) {
    if (!kiBad(it, 'a')) continue;
    const top = it.symbol ? { name: g.stocks?.get?.(it.symbol)?.name ?? it.symbol } : null;
    it.a = it.aVorlage ?? interviewTemplate({ id: it.id, char: it.char, name: it.name, title: it.title ?? '', dir: it.dir, pct: it.pct ?? 0, top }).a;
    it.by = 'vorlage';
    n++;
  }
  for (const p of rivalsOf(g)) {
    const v = p.rival?.mem?.view;
    if (v?.note && bad(v.note)) { v.note = null; g.markDirty?.(p); n++; }
  }
  return n;
}

// ---------------------------------------------------------------- (e) Meldungstexte (Firmen, Bürgerstimmen, Proteste, Politik)
/** Meldungstexte des Modells (n.press, by 'ki') an Nachrichten: ohne Vorlage ausblenden – die Schlagzeile bleibt */
export function repairNews(g) {
  let n = 0;
  for (const x of g.news ?? []) {
    if (!kiBad(x?.press)) continue;
    const deb = String(x.id ?? '').startsWith('deb-') && g.pol?.pipeline?.find?.((e) => `deb-${e.id}` === x.id)?.debate;
    if (deb) x.press = { text: debateNewsText(deb), by: 'vorlage' };
    else delete x.press;
    n++;
  }
  return n;
}

// ---------------------------------------------------------------- (f) Börsenzeitung „Die Schlussglocke“
const PAPER_KEYS = PAPER_TEXT_KEYS;   // alle Ausgaben (Abend, Wochenende, Sonntag, Feiertag, Morgen)
/** betroffene Teile gespeicherter Ausgaben: Vorlage zurück bzw. aus den Daten der Ausgabe neu gebaut (press.js) */
export function repairPaper(g) {
  let n = 0;
  for (const issue of g.press?.issues ?? []) {
    let hit = false;
    for (const key of PAPER_KEYS) {
      if (!kiBad(issue[key])) continue;
      issue[key] = paperFallback(issue, key);
      hit = true; n++;
    }
    if (hit) issue.by = PAPER_KEYS.some((k) => issue[k]?.by === 'ki') ? 'ki' : 'vorlage';
  }
  return n;
}

// ---------------------------------------------------------------- (g) Börsencoach: Tagesnotizen und Antworten
/** Tagesnotiz verwerfen (die nächste Anfrage baut sofort die Vorlage neu); Modellantworten mit Fehlern entfernen */
export function repairCoach(g) {
  const c = g.coach;
  if (!c?.notes) return 0;
  let n = 0;
  for (const [pid, note] of [...c.notes]) if (kiBad(note)) { c.notes.delete(pid); n++; }
  for (const [pid, list] of [...(c.answers ?? [])]) {
    const keep = list.filter((a) => !kiBad(a));
    if (keep.length === list.length) continue;
    n += list.length - keep.length;
    if (keep.length) c.answers.set(pid, keep); else c.answers.delete(pid);
  }
  if (n) c.saver?.mark?.();
  return n;
}

// ---------------------------------------------------------------- (h) Saisonrückblick (Erzähltext)
/** gespeicherte Rückblicke (Tabelle season_reviews) und Zwischenstände im Speicher: Erzähltext auf die Vorlage */
export function repairReviews(g) {
  let n = 0;
  const db = g.store?.db;
  if (db) {
    const upd = db.prepare('UPDATE season_reviews SET data = ? WHERE player = ? AND season = ?');
    for (const r of db.prepare('SELECT player, season, data FROM season_reviews').all()) {
      let d;
      try { d = JSON.parse(r.data); } catch { continue; }
      if (!kiBad(d?.story)) continue;
      d.story = { text: reviewStoryTemplate(d), by: 'vorlage' };
      upd.run(JSON.stringify(d), r.player, r.season);
      n++;
    }
  }
  for (const [k, s] of [...(g.stage?.stories ?? [])]) if (kiBad(s)) { g.stage.stories.delete(k); n++; }
  return n;
}

// ---------------------------------------------------------------- (i) Battles: Live-Kommentar und Bericht
export function repairBattles(g) {
  let n = 0;
  for (const bt of g.bat?.list ?? []) {
    if (Array.isArray(bt.comments)) {
      const keep = bt.comments.filter((l) => !kiBad(l));
      if (keep.length !== bt.comments.length) { n += bt.comments.length - keep.length; bt.comments = keep; }
    }
    if (kiBad(bt.report)) { bt.report = null; n++; }
  }
  return n;
}

// ---------------------------------------------------------------- (3) Ereignisse: deutsches Prozentformat
/** „(-6.17 %)“, „(0.00 %)“, „(3.45 %)“ → „(−6,17 %)“, „(0,00 %)“, „(+3,45 %)“ – nur Zahlen mit genau zwei Nachkommastellen */
export function dePercent(text) {
  return String(text).replace(/(?<![\d.,])([+-]?)(\d+)\.(\d{2})(?=\s?%)\s?%/g, (_, s, a, b) => pctDe(Number(`${s === '-' ? '-' : ''}${a}.${b}`)));
}
export function repairEvents(g) {
  let n = 0;
  for (const e of g.events ?? []) {
    if (typeof e?.text !== 'string') continue;
    const t = dePercent(e.text);
    if (t !== e.text) { e.text = t; n++; }
  }
  return n;
}

const STEPS = [['kommentare', repairComments], ['posteingang', repairInbox], ['politik', repairPolitics], ['rivalen', repairRivals],
  ['meldungen', repairNews], ['zeitung', repairPaper], ['coach', repairCoach], ['rueckblick', repairReviews], ['battles', repairBattles],
  ['ereignisse', repairEvents]];

/** Alle Ablagen bereinigen; Ergebnis: Zahl der geänderten Texte je Ablage */
export function cleanKiTexts(g) {
  const out = {};
  for (const [k, fn] of STEPS) {
    try { out[k] = fn(g); } catch (e) { out[k] = 0; console.warn('[ki-texte] Bereinigung', k, e.message); }
  }
  return out;
}

/** Einmalige Reparatur beim Laden (0.105.x): Merker g.repairs.kiTexts */
export function repairKiTexts(g) {
  if (g.repairs?.kiTexts) return null;
  g.repairs ??= {};
  g.repairs.kiTexts = Date.now();
  const out = cleanKiTexts(g);
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  if (sum) {
    g.metaDirty = true;
    const list = Object.entries(out).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`[ki-texte] gespeicherte Texte bereinigt: ${list}`);
  }
  return out;
}
