// Wochenzeitung „Firmen der Woche“ (BALANCING.md Abschnitt 52): eigene Ausgabe der „Schlussglocke“ am Sonntag
// (pressPaperFirmen, pressPaperFirmenAt) mit den Firmengeschichten der Woche – Vorstandswechsel, Wenden (Niedergang →
// Erneuerung) und Abstiege, Aktivisten (Einstieg, Erfolg, Scheitern), Prognosen angehoben oder gesenkt, Produkte mit
// Erfolg oder Misserfolg, Übernahmen und Fusionen, Strategiewechsel, Umbau-Stufen – dazu die besten und schwächsten
// Vorstandszeugnisse, wenn welche erschienen sind.
//
// Fortsetzungen: je Firma ein Erzählfaden über die Wochen (Zustand in press.fw, Meta-Stand). Hatte eine Firma letzte
// Woche eine Geschichte und diese Woche wieder, steht „Fortsetzung von letzter Woche“ darüber (mit der Zahl der Wochen);
// Firmen von letzter Woche ohne neue Ereignisse erscheinen kurz unter „Was wurde aus …?“ mit ihrem Stand.
//
// Texte: Vorlage sofort aus den Daten; das Sprachmodell formuliert Aufmacher, Geschichten und Kommentar nach (press.js
// #improve, gleiche Prüfung wie alle Zeitungstexte: jede Zahl aus den Daten, keine fremden Firmen, keine echte Welt).
// Nur lesen: ändert nichts am Spiel.
import { tzParts, zonedTs, isoDate } from './calendar.js';
import { cleanText } from './llmhub.js';
import { offRender } from './offtext/index.js';
import { exLast } from './offex.js';
import { SECTORS } from './world.js';

export const FW_KIND = 'firmen';
export const FW_MAX = 6;
const THREAD_KEEP = 6;      // Wochen ohne Geschichte, bis ein Faden vergessen wird
const FOLLOW_MAX = 4;
const STORY_KEYS = Array.from({ length: FW_MAX }, (_, i) => `s${i + 1}`);
export const FW_STORY_KEYS = STORY_KEYS;
const HOUR = 3_600_000;
const hmOf = (s, d) => { const m = /^(\d{2}):(\d{2})$/.exec(String(s ?? '')); return m ? [Number(m[1]), Number(m[2])] : d; };
const nf = (x, d = 1) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x, d = 1) => `${x >= 0 ? '+' : '−'}${nf(Math.abs(x), d)} %`;
const eur = (x) => `${nf(x, 2)} €`;

/** Aufgaben des Modells (press.js jobsOf): Aufmacher, bis zu sechs Geschichten, Kommentar */
export const FW_JOBS = {
  lead: ['Schreibe den Text zum Aufmacher der Wochenzeitung „Firmen der Woche“ in drei Sätzen: die wichtigsten Firmengeschichten der Woche im Überblick.', 'Aufmacher'],
  ...Object.fromEntries(STORY_KEYS.map((k, i) => [k, [`Schreibe den Artikel zur Geschichte Nummer ${i + 1} (Daten: geschichten, Eintrag mit nr ${i + 1}) in zwei bis drei Sätzen. Ist der Eintrag als Fortsetzung markiert, knüpfe ausdrücklich an die letzte Woche an. Nenne nur die Firma dieser Geschichte und Personen, die in ihren Daten stehen.`, `Geschichte ${i + 1}`]])),
  comment: ['Schreibe einen kurzen Kommentar der Redaktion (drei Sätze) zu den Firmengeschichten der Woche: Was sagen Vorstandswechsel, Wenden und Prognosen über die Lage der Unternehmen? Keine Kauf- oder Verkaufsempfehlung.', 'Kommentar'],
};

/**
 * Erscheint „Firmen der Woche“ zu `now`? Sonntags ab pressPaperFirmenAt (Vorgabe 11:00) höchstens 4 Stunden lang; im Turbo
 * und bei abgeschalteter Zeitung nie.
 * @returns {{kind: string, date: string, at: number}|null}
 */
export function firmenSlot(cfg, now, turbo = cfg?.timeMode === 'turbo') {
  if (turbo || !cfg || cfg.pressPaper === false || cfg.pressPaperFirmen === false) return null;
  const tz = cfg.timezone || 'Europe/Berlin';
  const p = tzParts(now, tz);
  if (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() !== 0) return null;
  const [h, mi] = hmOf(cfg.pressPaperFirmenAt, [11, 0]);
  const at = zonedTs(p.y, p.m, p.d, h, mi, tz);
  return now >= at && now < at + 4 * HOUR ? { kind: FW_KIND, date: isoDate(p.y, p.m, p.d), at } : null;
}

const PHASE = { jung: 'jung', wachstum: 'Wachstum', reif: 'reif', niedergang: 'Niedergang', erneuerung: 'Erneuerung' };
const STRAT = { wachstum: 'Wachstum', sparen: 'Sparkurs', zukauf: 'Zukäufe', dividende: 'Dividende', umbau: 'Umbau' };
const TOPIC = { ceo: 'Vorstandswechsel', wende: 'Wende', abstieg: 'Niedergang', phase: 'Lebenszyklus', aktivist: 'Aktivist', prognose: 'Prognose', produkt: 'Produkt', uebernahme: 'Übernahme', strategie: 'Strategie', umbau: 'Umbau' };

/** Ereignisse der NPC-Firmen zwischen from und to (Handelstage, einschließlich) – je Ereignis Gewicht, Richtung, Satz */
export function collectEvents(g, from, to) {
  const ev = [];
  const name = (sym) => g.stocks.get(sym)?.name ?? sym;
  const inW = (d) => Number.isFinite(d) && d >= from && d <= to;
  const add = (sym, topic, w, pol, title, sentence, facts = {}) => { if (g.stocks.get(sym)?.kind === 'stock') ev.push({ sym, topic, w, pol, title: cleanText(title, 160), sentence: cleanText(sentence, 400), facts }); };
  for (const e of g.npcStrat?.log ?? []) {
    if (!inW(e.day)) continue;
    const n = name(e.sym);
    if (e.type === 'ceo') add(e.sym, 'ceo', 3, 0, `${n}: ${e.to} übernimmt den Vorstand`, `Bei ${n} folgt ${e.to} auf ${e.from || 'die bisherige Führung'}${e.why ? ` – Anlass: ${e.why}` : ''}.`, { vorstand_neu: e.to, vorstand_alt: e.from || null, anlass: e.why || null });
    else if (e.type === 'phase') {
      if (e.from === 'niedergang' && e.to === 'erneuerung') add(e.sym, 'wende', 4, 1, `${n}: Die Wende ist geschafft`, `${n} verlässt den Niedergang und ist in der Erneuerung angekommen.`, { phase_von: PHASE[e.from], phase_nach: PHASE[e.to] });
      else if (e.to === 'niedergang') add(e.sym, 'abstieg', 2.5, -1, `${n} rutscht in den Niedergang`, `${n} ist vom Lebenszyklus „${PHASE[e.from] ?? e.from}“ in den Niedergang gerutscht.`, { phase_von: PHASE[e.from] ?? e.from, phase_nach: PHASE[e.to] });
      else add(e.sym, 'phase', 1.2, e.to === 'wachstum' ? 1 : 0, `${n}: neue Phase ${PHASE[e.to] ?? e.to}`, `${n} wechselt im Lebenszyklus von „${PHASE[e.from] ?? e.from}“ zu „${PHASE[e.to] ?? e.to}“.`, { phase_von: PHASE[e.from] ?? e.from, phase_nach: PHASE[e.to] ?? e.to });
    } else if (e.type === 'strat') add(e.sym, e.to === 'umbau' ? 'umbau' : 'strategie', e.to === 'umbau' ? 2 : 1.5, 0, `${n} setzt auf ${STRAT[e.to] ?? e.to}`, `${n} wechselt die Strategie von ${STRAT[e.from] ?? e.from ?? '–'} zu ${STRAT[e.to] ?? e.to}${e.why ? ` – ${e.why}` : ''}.`, { strategie_von: STRAT[e.from] ?? e.from ?? null, strategie_nach: STRAT[e.to] ?? e.to });
  }
  // Umbau: Zwischenstand oder Ergebnis in dieser Woche
  for (const s of g.stocks.values()) {
    const ub = s.strat?.ub;
    if (!ub || s.firm || s.delisted) continue;
    if (inW(ub.resDay)) add(s.symbol, 'umbau', 3, ub.eff >= 0 ? 1 : -1, `${s.name}: Umbau ${ub.eff >= 0 ? 'zahlt sich aus' : 'enttäuscht'}`, `Der Umbau bei ${s.name} ist abgeschlossen und ${ub.eff >= 0 ? 'zahlt sich aus' : 'enttäuscht'}: Gewinnerwartung ${pct((ub.eff ?? 0) * 100)}.`, { umbau: ub.eff >= 0 ? 'erfolgreich' : 'enttäuschend', gewinnerwartung: pct((ub.eff ?? 0) * 100) });
    else if (inW(ub.midDay)) add(s.symbol, 'umbau', 1.8, ub.mid === 'plan' ? 1 : ub.mid === 'hinter' ? -1 : 0, `${s.name}: Umbau ${ub.mid === 'plan' ? 'im Plan' : ub.mid === 'hinter' ? 'hinter dem Plan' : 'mit gemischtem Bild'}`, `Beim Umbau von ${s.name} zeigt sich eine erste Wirkung: ${ub.mid === 'plan' ? 'er liegt im Plan' : ub.mid === 'hinter' ? 'er liegt hinter dem Plan' : 'das Bild ist gemischt'}.`, { umbau_zwischenstand: ub.mid });
  }
  // Aktivisten (npcactivist.js): Einstieg, Erfolg, Scheitern
  for (const c of [...(g.npcAct?.list ?? []), ...(g.npcAct?.done ?? [])]) {
    const n = name(c.sym);
    const stake = Number.isFinite(c.stake) ? Math.round(c.stake * 1000) / 10 : null;
    if (inW(c.endDay) && (c.status === 'erfolg' || c.status === 'gescheitert')) {
      const ok = c.status === 'erfolg';
      add(c.sym, 'aktivist', 3.2, ok ? 1 : -1, `${n}: ${c.fund} ${ok ? 'setzt sich durch' : 'scheitert'}`, `Der Fonds ${c.fund} ${ok ? 'hat sich bei' : 'ist bei'} ${n} ${ok ? 'durchgesetzt' : 'gescheitert'}${c.result ? `: ${c.result}` : ''}.`, { fonds: c.fund, anteil: stake !== null ? `${nf(stake)} %` : null, ergebnis: ok ? 'Erfolg' : 'gescheitert' });
    } else if (inW(c.day)) add(c.sym, 'aktivist', 3, 0, `${c.fund} steigt bei ${n} ein`, `Der Fonds ${c.fund} meldet einen Anteil${stake !== null ? ` von ${nf(stake)} %` : ''} an ${n} und fordert ${c.demand === 'umbau' ? 'einen Umbau' : 'mehr Ausschüttung'}.`, { fonds: c.fund, anteil: stake !== null ? `${nf(stake)} %` : null, forderung: STRAT[c.demand] ?? c.demand });
  }
  // Prognosen (npcguide.js)
  for (const e of g.npcGuide?.log ?? []) {
    if (!inW(e.day) || (e.type !== 'angehoben' && e.type !== 'gesenkt')) continue;
    const n = name(e.sym), up = e.type === 'angehoben';
    const ch = Number.isFinite(e.chg) ? e.chg * 100 : null;
    add(e.sym, 'prognose', 2 + Math.min(2, Math.abs(e.chg ?? 0) * 10), up ? 1 : -1, `${n} ${up ? 'hebt' : 'senkt'} die Jahresprognose`, `${n} ${up ? 'hebt' : 'senkt'} die Prognose für den Jahresgewinn${ch !== null ? ` um ${nf(Math.abs(ch))} %` : ''}${e.neuerVorstand ? ' – unter neuem Vorstand' : ''}.`, { prognose: up ? 'angehoben' : 'gesenkt', aenderung: ch !== null ? `${nf(Math.abs(ch))} %` : null });
  }
  // Produkte (npcproducts.js)
  for (const h of g.npcProd?.state?.history ?? []) {
    if (!inW(h.day) || !h.symbol) continue;
    const n = name(h.symbol);
    add(h.symbol, 'produkt', 1.5 + Math.min(2, Math.abs(h.eff ?? 0) * 20), h.ok ? 1 : -1, cleanText(h.title ?? `${n}: „${h.name}“ ${h.ok ? 'gelingt' : 'scheitert'}`, 160), `${n}: „${h.name}“ ${h.ok ? 'ist ein Erfolg' : 'ist ein Misserfolg'}${Number.isFinite(h.eff) ? ` (Gewinnniveau ${pct(h.eff * 100)})` : ''}.`, { produkt: h.name, ergebnis: h.ok ? 'Erfolg' : 'Misserfolg' });
  }
  // Übernahmen und Fusionen (merger.js, corporate.js)
  for (const d of g.merger?.deals ?? []) if (inW(d.announcedDay)) add(d.target, 'uebernahme', 4, 0, `${d.buyerName} will ${d.targetName} übernehmen`, `${d.buyerName} bietet für ${d.targetName} eine Fusion an: je Aktie ${nf(d.ratio, 2)} eigene Aktien.`, { kaeufer: d.buyerName, ziel: d.targetName, umtausch: nf(d.ratio, 2) });
  for (const h of g.merger?.state?.history ?? []) {
    if (!inW(h.day)) continue;
    const done = h.status === 'done';
    add(done ? h.buyer : h.target, 'uebernahme', 4, done ? 1 : -1, done ? `${h.targetName} geht in ${h.buyerName} auf` : `Fusion von ${h.buyerName} und ${h.targetName} geplatzt`, done ? `Die Fusion ist vollzogen: ${h.targetName} geht in ${h.buyerName} auf.` : `Die Fusion von ${h.buyerName} und ${h.targetName} ist gescheitert${h.why ? `: ${h.why}` : ''}.`, { kaeufer: h.buyerName, ziel: h.targetName, ergebnis: done ? 'vollzogen' : 'gescheitert' });
  }
  for (const o of g.corp?.offers ?? []) {
    if (!inW(o.startDay)) continue;
    const t = g.stocks.get(o.target), b = g.stocks.get(o.bidder);
    if (!t || !b) continue;
    add(o.target, 'uebernahme', 3.8, 0, `${b.name} bietet für ${t.name}`, `${b.name} legt ein Übernahmeangebot für ${t.name} vor: ${eur(o.price)} je Aktie${Number.isFinite(o.premium) ? ` (Aufschlag ${nf(o.premium * 100)} %)` : ''}.`, { bieter: b.name, ziel: t.name, preis: eur(o.price) });
  }
  return ev;
}

/** Zeugnisse (npcreview.js), die in der Woche erschienen sind: die drei besten und die drei schwächsten */
export function gradesOf(g, from, to) {
  const all = [];
  for (const [sym, L] of Object.entries(g.npcRev?.last ?? {})) {
    const r = L?.[0];
    if (r && r.day >= from && r.day <= to && Number.isFinite(r.grade)) all.push({ symbol: sym, name: g.stocks.get(sym)?.name ?? r.name ?? sym, ceo: r.ceo ?? null, grade: r.grade, label: r.gradeLabel ?? '' });
  }
  if (!all.length) return null;
  const sorted = [...all].sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name));
  return { n: all.length, best: sorted.slice(0, 3), worst: sorted.slice(-3).reverse().filter((x) => !sorted.slice(0, 3).includes(x)) };
}

/** Stand einer Firma für „Was wurde aus …?“ (ohne neue Ereignisse) */
function statusLine(g, s) {
  const st = s.strat ?? {};
  const parts = [];
  if (st.phase) parts.push(`Phase ${PHASE[st.phase] ?? st.phase}`);
  if (st.kind) parts.push(`Strategie ${STRAT[st.kind] ?? st.kind}`);
  const ub = st.ub;
  if (ub && ub.resDay == null) parts.push(`Umbau ${ub.midDay != null ? 'nach der ersten Wirkung' : ub.chargeDay != null ? 'mit gebuchtem Sonderaufwand' : 'angekündigt'}`);
  const act = g.npcAct?.active?.(s.symbol);
  if (act) parts.push(`Aktivist ${act.fund} an Bord`);
  return parts.join(' · ');
}

/**
 * Ausgabe bauen. base = Grunddaten der Ausgabe (press.js buildSpecial), fw = Fadenzustand (press.fw, wird nicht verändert),
 * wk = Wochenbasis der Zeitung (press.wk: Kurse zum Wochenbeginn), weekKey = Kalenderwoche.
 * @returns {{issue: object, facts: object, fw: object}} fw = neuer Fadenzustand
 */
export function buildFirmWeek(g, base, { fw = null, wk = null, weekKey = '' } = {}) {
  const prev = fw && fw.key === weekKey ? (fw.prev ?? { key: null, threads: {} }) : (fw ?? { key: null, threads: {} });
  const threads0 = prev.threads ?? {};
  const to = g.day;
  // Woche ab dem ersten Handelstag der Woche (press.wk), sonst die letzten fünf; nie Tage, die die Vorwoche schon zeigte
  const from0 = wk?.key === weekKey && Number.isFinite(wk.from) ? Math.min(wk.from, to) : Math.max(0, to - 4);
  const from = Number.isFinite(prev.to) && prev.to >= from0 ? Math.min(prev.to + 1, to + 1) : from0;
  const ev = collectEvents(g, from, to);
  // je Firma bündeln: stärkstes Ereignis als Thema, weitere als Sätze
  const by = new Map();
  for (const e of ev) { const a = by.get(e.sym) ?? []; a.push(e); by.set(e.sym, a); }
  const wkChg = (sym) => { const s = g.stocks.get(sym); const b = wk?.key === weekKey ? wk.px?.[sym] : null; return s && b > 0 ? Math.round((exLast(s) / b - 1) * 1000) / 10 : null; };
  const cands = [...by].map(([sym, list]) => {
    list.sort((a, b) => b.w - a.w);
    const top = list[0];
    const t = threads0[sym];
    const cont = !!t && t.last === prev.key && !!prev.key;
    return { sym, list, top, w: list.reduce((a, x, i) => a + (i ? x.w * 0.35 : x.w), 0) + (cont ? 0.6 : 0), cont, t };
  }).sort((a, b) => b.w - a.w || a.sym.localeCompare(b.sym)).slice(0, FW_MAX);
  const stories = cands.map((c, i) => {
    const s = g.stocks.get(c.sym);
    const chg = wkChg(c.sym);
    const pol = Math.sign(c.list.reduce((a, x) => a + x.pol * x.w, 0));
    const weeks = c.cont ? (c.t.weeks ?? 1) + 1 : 1;
    const sentences = c.list.slice(0, 3).map((x) => x.sentence);
    if (chg !== null) sentences.push(`Die Aktie ${chg >= 0 ? 'gewann' : 'verlor'} in der Woche ${nf(Math.abs(chg))} %.`);
    const lead = c.cont ? (c.t.title !== c.top.title ? `Letzte Woche: „${c.t.title}“. ` : 'Die Geschichte geht weiter. ') : '';
    // Artikel aus dem Offline-Bestand (Gebiet A): Ereignissätze mit Einstieg, Fortsetzung, Wochenbilanz und Einordnung
    const off = offRender(g, 'firmWeek.geschichte', { name: s?.name ?? c.sym, topic: c.top.topic, pol, saetze: c.list.slice(0, 3).map((x) => x.sentence), chg,
      cont: c.cont ? { weeks, prevTitle: c.t.title } : null, title: c.top.title }, { key: `${weekKey}|${c.sym}` })?.text;
    return {
      key: STORY_KEYS[i], symbol: c.sym, name: s?.name ?? c.sym, sector: SECTORS[s?.sector]?.name ?? s?.sector ?? '', topic: c.top.topic, topicLabel: TOPIC[c.top.topic] ?? 'Firma',
      title: c.top.title, text: off ?? `${lead}${sentences.join(' ')}`, by: 'vorlage', pol, weekChange: chg,
      cont: c.cont ? { weeks, prevTitle: c.t.title, since: c.t.since } : null,
      facts: { nr: i + 1, firma: s?.name ?? c.sym, kuerzel: c.sym, branche: SECTORS[s?.sector]?.name ?? null, thema: TOPIC[c.top.topic] ?? 'Firma', ueberschrift: c.top.title,
        fortsetzung: c.cont ? { wochen: weeks, letzte_woche: c.t.title } : null, ereignisse: c.list.slice(0, 3).map((x) => ({ thema: TOPIC[x.topic], text: x.sentence, ...x.facts })),
        aktie_woche: chg !== null ? `${chg >= 0 ? '+' : '−'}${nf(Math.abs(chg))} %` : null },
    };
  });
  // Fäden: fortschreiben, neue anlegen, alte vergessen
  const threads = {};
  for (const [sym, t] of Object.entries(threads0)) if (weekIdx(weekKey) - weekIdx(t.last) <= THREAD_KEEP) threads[sym] = t;
  for (const x of stories) threads[x.symbol] = { since: x.cont ? x.cont.since ?? weekKey : weekKey, weeks: x.cont?.weeks ?? 1, last: weekKey, topic: x.topic, title: x.title };
  // „Was wurde aus …?“: Geschichten der Vorwoche ohne Neues
  const follow = Object.entries(threads0).filter(([sym, t]) => t.last === prev.key && prev.key && !stories.some((x) => x.symbol === sym))
    .map(([sym, t]) => ({ sym, t, s: g.stocks.get(sym) })).filter((x) => x.s && !x.s.delisted).slice(0, FOLLOW_MAX)
    .map(({ sym, t, s }) => { const chg = wkChg(sym); return { symbol: sym, name: s.name, prevTitle: t.title, text: `${statusLine(g, s) || 'Keine neuen Meldungen'}${chg !== null ? ` · Aktie ${pct(chg)} in der Woche` : ''}.` }; });
  const grades = gradesOf(g, from, to);
  // Aufmacher und Kommentar
  const nCont = stories.filter((x) => x.cont).length;
  const top = stories[0];
  const tally = (t) => stories.filter((x) => x.topic === t).length;
  const lp = stories.length
    ? [`${stories.length === 1 ? 'Eine Firmengeschichte prägte' : `${stories.length} Firmengeschichten prägten`} die Woche an der Börse in Wiborien.`, `Im Mittelpunkt: ${top.title}.`]
    : ['Eine ruhige Woche in den Vorstandsetagen: Keine Firma meldete einen Wechsel an der Spitze, eine Wende oder eine neue Prognose.'];
  if (nCont) lp.push(`${nCont === 1 ? 'Eine Geschichte geht' : `${nCont} Geschichten gehen`} aus der Vorwoche weiter.`);
  if (grades) lp.push(`Dazu: ${grades.n} Vorstandszeugnisse zum Saisonende.`);
  const lo = offRender(g, 'firmWeek.aufmacher', { n: stories.length, top: top?.title ?? null, topFirma: top?.name ?? null, nCont, zeugnisse: grades?.n ?? null,
    themen: { ceo: tally('ceo'), wende: tally('wende'), prognose: tally('prognose'), uebernahme: tally('uebernahme'), aktivist: tally('aktivist') } }, { key: `${weekKey}|lead` })?.text;
  const lead = { kicker: 'Firmen der Woche', title: top ? top.title : 'Ruhige Woche in den Vorstandsetagen', text: lo ?? lp.join(' '), by: 'vorlage', ...(top ? { symbol: top.symbol } : {}) };
  const pos = stories.filter((x) => x.pol > 0).length, neg = stories.filter((x) => x.pol < 0).length;
  const ko = offRender(g, 'firmWeek.kommentar', { n: stories.length, pos, neg, ceo: tally('ceo'), firmen: stories.slice(0, 2).map((x) => x.name) }, { key: `${weekKey}|kom` });
  const comment = ko ? { title: ko.title, text: ko.text, by: 'vorlage' } : { title: pos > neg ? 'Mehr Licht als Schatten' : neg > pos ? 'Unruhige Vorstandsetagen' : 'Gemischte Bilanz', by: 'vorlage',
    text: stories.length ? `${pos} gute und ${neg} schlechte Nachrichten aus den Firmen in dieser Woche.${tally('ceo') ? ` ${tally('ceo') === 1 ? 'Ein Vorstandswechsel zeigt' : `${tally('ceo')} Vorstandswechsel zeigen`}, wie schnell sich die Führung ändern kann.` : ''} Wer Aktien hält, liest die Mitteilungen der Firmen genau – Prognosen sind nur so viel wert wie die Glaubwürdigkeit des Vorstands.`
      : 'Eine Woche ohne große Firmengeschichten ist keine verlorene Woche: Strategien brauchen Zeit, und nicht jedes Quartal bringt eine Wende.' };
  const idx = g.index?.() ?? { value: 0 };
  const idxBase = wk?.key === weekKey ? wk.idx?.WIBO10 : null;
  const idxChg = idxBase > 0 ? Math.round((idx.value / idxBase - 1) * 1e4) / 100 : Number.isFinite(idx.change) ? Math.round(idx.change * 100) / 100 : 0;
  const issue = { ...base, index: { value: Math.round(idx.value * 100) / 100, change: idxChg }, indexLabel: 'WIBO-10 Woche', lead, comment, follow, grades, week: { from, to, key: weekKey }, storyKeys: stories.map((x) => x.key) };
  for (const x of stories) { const { facts, ...pub } = x; issue[x.key] = pub; }
  const facts = {
    ausgabe: 'Firmen der Woche', woche: `Handelstag ${from} bis ${to}`, wibo10_woche: `${idxChg >= 0 ? '+' : '−'}${nf(Math.abs(idxChg), 2)} %`,
    geschichten: stories.map((x) => x.facts),
    zeugnisse: grades ? { beste: grades.best.map((x) => `${x.name}: Note ${x.grade} (${x.label})`), schwaechste: grades.worst.map((x) => `${x.name}: Note ${x.grade} (${x.label})`) } : null,
    was_wurde_aus: follow.map((x) => `${x.name}: ${x.text}`), gute_nachrichten: pos, schlechte_nachrichten: neg, fortsetzungen: nCont,
  };
  return { issue, facts, fw: { key: weekKey, to, threads, prev: { key: prev.key ?? null, to: Number.isFinite(prev.to) ? prev.to : null, threads: threads0 } } };
}

/** Kalenderwoche „2026-12-07“ → fortlaufende Wochennummer (für das Vergessen alter Fäden) */
function weekIdx(key) {
  const m = /^W(\d+)$/.exec(String(key ?? ''));   // Turbo: „W12“
  if (m) return Number(m[1]);
  const t = Date.parse(String(key ?? ''));
  return Number.isFinite(t) ? Math.floor(t / (7 * 86_400_000)) : 0;
}
