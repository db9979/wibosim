// Spielerfirmen: Quartals-Telefonkonferenz (Paket 1). Nach den Quartalszahlen einer notierten Spielerfirma stellen
// Analysten drei Fragen (Vorlage mit den echten Zahlen, Krisen, Großkunden, Patenten; KI-Fassung über firmai.js). Der
// Gründer antwortet je Frage offen, vorsichtig oder ausweichend (dazu optional ein kurzer freier Satz ohne Wirkung) bis
// zum Ende des nächsten Handelstags (firmCallDays), sonst gilt „vorsichtig“.
//
// Wirkung nur auf Glaubwürdigkeit und Streuung der Analystenschätzungen, nie direkt auf den Kurs:
//  – Problemfrage offen: kurzfristig sinkt der Konsens etwas (wie eine kleine Ad-hoc-Meldung, mit dem Vertrauen
//    gewichtet; die nächsten Zahlen holen es wieder auf), das Vertrauen steigt, die Streuung sinkt;
//  – Problemfrage ausweichend: Glaubwürdigkeit sinkt (credPenalty), die Streuung steigt;
//  – gute Nachricht offen (optimistisch): wird an den nächsten Zahlen gemessen – verfehlt (Überraschung < −2 %) kostet
//    das Glaubwürdigkeit wie eine verfehlte Prognose, sonst etwas Vertrauen;
//  – vorsichtig: neutral (Vorgabe).
// Streuung → kleiner Bewertungsabschlag (höchstens 1 %, wie der Glaubwürdigkeitsabschlag), klingt je Bericht ab.
// Das Protokoll erscheint als Marktdokument „Telefonkonferenz zu den Quartalszahlen“ (mktai.js, feste Abschnitte).
import * as M from './firmmodel.js';
import * as C from './firmops.js';
import * as A from './firmai.js';
import { LINK_RE } from './messages.js';
import { SECTORS } from './world.js';
import { clamp, cleanText, fmt, fmtEps, r2, uid } from './util.js';
import { offRender } from './offtext/index.js';   // Wortlaut ohne Modell (Gebiet D)
import { effNd } from './fundamentals.js';   // Nettoschulden mit Überleitung (Hauptbuch, Stufe 2)

A.extend('call', 'firmcallfragen', 'firmAiCall', 'Spielerfirmen: Fragen der Telefonkonferenz');

export const CALL = {
  dip: 0.006, trustUp: 0.03, trustOk: 0.02, evade: 0.15, miss: 0.25, missAt: -0.02,
  disp: { open: -0.1, evade: 0.15, careful: 0.03, evadeGood: 0.05, decay: 0.7, max: 1 }, riskK: 0.01, text: 200,
};
export const TONES = { offen: 'offen', vorsichtig: 'vorsichtig', ausweichend: 'ausweichend' };
export const on = (F) => C.on(F) && F.cfg.firmCall !== false;
const pctS = (x, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const HOUSES = ['Ein Analysehaus', 'Ein Research-Team', 'Ein Fondsanalyst'];

export function ensure(pf) {
  pf.call ??= { cur: null, hist: [], disp: 0, checks: [] };
  pf.call.hist ??= []; pf.call.checks ??= [];
  return pf.call;
}
/** Bewertungsabschlag (log.) aus der Streuung */
export const riskOf = (disp) => r2(clamp(disp, 0, CALL.disp.max) * CALL.riskK * 1e4) / 1e4;
export const dispLabel = (d) => (d >= 0.5 ? 'hoch' : d >= 0.2 ? 'erhöht' : 'gering');

// ====================================================================== Fragen
/** Themen mit Daten (rein, getestet): {topic, bad, facts, text} – Zahlen nur aus den Unternehmenszahlen */
export function topics(F, pf, s, q) {
  const g = F.g, qd = Math.max(3, F.cfg.quarterDays ?? 21);
  const out = [];
  const sur = q?.surprise ?? 0;
  out.push({ topic: 'zahlen', bad: sur < -0.02, facts: { eps: q?.eps, konsens: q?.est }, text: `Ihr Gewinn je Aktie lag mit ${fmtEps(q?.eps ?? 0)} € ${sur < -0.005 ? 'unter' : sur > 0.005 ? 'über' : 'auf'} dem Konsens von ${fmtEps(q?.est ?? 0)} €. ${sur < -0.02 ? 'Was ist schiefgelaufen, und ist das einmalig?' : 'Was hat getragen, und ist das wiederholbar?'}` });
  const cr = (pf.crises ?? []).find((c) => g.day - c.day <= qd + 3);
  if (cr || pf.crisis) out.push({ topic: 'krise', bad: true, facts: {}, text: `Im Quartal gab es die Krise „${cr?.title ?? 'im Betrieb'}“. Wie viel davon steckt noch im nächsten Quartal?` });
  const cl = pf.clients;
  const lost = cl?.lost?.find((l) => g.day - l.day <= qd + 3);
  const top = cl ? cl.list.reduce((a, c) => Math.max(a, c.share), 0) : 0;
  if (lost) out.push({ topic: 'kunden', bad: true, facts: { anteil: Math.round(lost.share * 100) }, text: `Mit ${lost.name} ist ein Großkunde mit etwa ${Math.round(lost.share * 100)} Prozent des Umsatzes weggefallen. Wie wollen Sie das ersetzen?` });
  else if (cl?.cluster) out.push({ topic: 'kunden', bad: true, facts: { anteil: Math.round(top * 100) }, text: `Ihr größter Kunde steht für etwa ${Math.round(top * 100)} Prozent des Umsatzes. Wie gehen Sie mit dieser Abhängigkeit um?` });
  const suit = pf.ip?.suits?.find((c) => c.status !== 'erledigt');
  const pat = pf.ip?.list?.find((p) => g.day - p.day <= qd + 3);
  if (suit) out.push({ topic: 'patente', bad: suit.role === 'beklagt', facts: {}, text: suit.role === 'beklagt' ? `Gegen Sie läuft ein Patentstreit wegen „${suit.name}“. Welche Risiken sehen Sie?` : `Sie klagen wegen Ihres Patents „${suit.name}“. Was erwarten Sie davon?` });
  else if (pat) out.push({ topic: 'patente', bad: false, facts: {}, text: `Sie haben das Patent „${pat.name}“ erhalten. Wollen Sie es selbst nutzen oder lizenzieren?` });
  const pd = (pf.projDone ?? []).find((x) => g.day - x.day <= qd + 3);
  if (pd) out.push({ topic: 'projekte', bad: !/erfolgreich/.test(pd.how ?? ''), facts: {}, text: /erfolgreich/.test(pd.how ?? '') ? `Das Projekt ${pd.name} ist am Markt. Wann sehen wir das in den Zahlen?` : `Das Projekt ${pd.name} ist ${pd.how}. Was bedeutet das für Ihre Forschung?` });
  const lev = s?.fund?.bs && !s.fund.bs.bank ? effNd(s.fund.bs) / Math.max(1, (s.fund.bs.ebitdaQ ?? []).reduce((a, x) => a + x, 0)) : 0;
  if (lev > 2.5) out.push({ topic: 'verschuldung', bad: true, facts: { faktor: r2(lev) }, text: `Die Nettoverschuldung liegt beim ${r2(lev).toLocaleString('de-DE')}-fachen des operativen Ergebnisses. Planen Sie, Schulden abzubauen?` });
  const war = pf.lastWar != null && pf.reports - pf.lastWar <= 1;
  out.push({ topic: 'markt', bad: war, facts: {}, text: war ? 'Sie haben die Preise gesenkt. Wie lange halten Sie das durch, und was kostet es die Marge?' : `Wie entwickelt sich der Wettbewerb in der Branche ${SECTORS[pf.sector]?.name ?? ''}?`.replace(' ?', '?') });
  out.push({ topic: 'investitionen', bad: false, facts: {}, text: 'Wofür setzen Sie das Investitionsbudget im nächsten Quartal vor allem ein?' });
  out.push({ topic: 'prognose', bad: false, facts: {}, text: pf.levers?.guidance === 'optimistisch' ? 'Ihre Prognose ist ehrgeizig. Bleiben Sie dabei?' : 'Wie sehen Sie das nächste Quartal?' });
  return out;
}
/**
 * Daten der Offline-Frage (firmcallfragen) aus Thema und Lage – dieselben Fakten wie die Vorlage in topics().
 * Liefert den Fragetext oder null (dann bleibt die Vorlage); out.off bekommt {id, data} für die Werkstatt (Modellanfrage).
 */
export function offQuestion(F, pf, s, q, t, haus, key, out = null) {
  const g = F.g, qd = Math.max(3, F.cfg.quarterDays ?? 21);
  const sur = q?.surprise ?? 0;
  const d = { thema: t.topic, firma: pf.name, branche: pf.sector, haus, eps: fmtEps(q?.eps ?? 0), konsens: fmtEps(q?.est ?? 0), lage: sur < -0.005 ? 'unter' : sur > 0.005 ? 'ueber' : 'auf' };
  if (t.topic === 'krise') d.krise = (pf.crises ?? []).find((c) => g.day - c.day <= qd + 3)?.title ?? 'im Betrieb';
  if (t.topic === 'kunden') {
    const lost = pf.clients?.lost?.find((l) => g.day - l.day <= qd + 3);
    d.verloren = !!lost; d.kunde = lost?.name ?? ''; d.anteil = t.facts?.anteil ?? 0;
  }
  if (t.topic === 'patente') {
    const suit = pf.ip?.suits?.find((c) => c.status !== 'erledigt');
    const pat = pf.ip?.list?.find((p) => g.day - p.day <= qd + 3);
    d.klage = !!suit; d.beklagt = suit?.role === 'beklagt'; d.patent = suit?.name ?? pat?.name ?? '';
  }
  if (t.topic === 'projekte') {
    const pd = (pf.projDone ?? []).find((x) => g.day - x.day <= qd + 3);
    d.projekt = pd?.name ?? ''; d.erfolg = /erfolgreich/.test(pd?.how ?? ''); d.wie = pd?.how ?? '';
  }
  if (t.topic === 'verschuldung') d.faktor = Number(t.facts?.faktor ?? 0).toLocaleString('de-DE');
  if (t.topic === 'markt') d.preiskampf = !!t.bad;
  if (t.topic === 'prognose') d.optimistisch = pf.levers?.guidance === 'optimistisch';
  if (out) out.off = { id: 'firmcallfragen', data: d };
  const o = offRender(g, 'firmcallfragen', d, { key })?.text?.trim();
  return o && /\?$/.test(o) ? cleanText(o, 320) : null;
}
/** drei Fragen: die Zahlen, dann Problemthemen zuerst */
export function pick(list) {
  const [first, ...rest] = list;
  rest.sort((a, b) => Number(b.bad) - Number(a.bad));
  const seen = new Set([first.topic]);
  const out = [first];
  for (const t of rest) { if (out.length >= 3) break; if (seen.has(t.topic)) continue; seen.add(t.topic); out.push(t); }
  return out;
}

// ====================================================================== Ablauf
/** nach dem Quartalsbericht (notiert): alte Konferenz schließen, Aussagen prüfen, neue Fragen stellen */
export function quarter(F, pf, s, q) {
  if (!on(F) || pf.status !== 'listed' || !s?.fund) return;
  const x = ensure(pf);
  if (x.cur && !x.cur.done) resolve(F, pf, true);
  // optimistische Aussagen an den neuen Zahlen messen
  for (const c of x.checks.filter((y) => y.report < pf.reports)) {
    const miss = (q?.surprise ?? 0) < CALL.missAt;
    if (miss) {
      const cr = M.credPenalty(pf, CALL.miss);
      pf.trust = cr.trust; pf.credLog = cr.credLog; s.fund.credLog = cr.credLog;
      F.tell(pf, 'Telefonkonferenz: Aussage nicht gedeckt', `Ihr wart in der Telefonkonferenz zu ${c.label} zuversichtlich – die neuen Zahlen liegen darunter. Die Glaubwürdigkeit sinkt.`);
    } else pf.trust = r2(Math.min(1, (pf.trust ?? 0.8) + CALL.trustOk) * 1000) / 1000;
    const h = x.hist.find((y) => y.label === c.label);
    if (h) h.check = miss ? 'verfehlt' : 'gedeckt';
  }
  x.checks = x.checks.filter((y) => y.report >= pf.reports);
  x.disp = r2(x.disp * CALL.disp.decay * 1000) / 1000;
  const qs = pick(topics(F, pf, s, q));
  const houses = (s.fund?.analysts?.ratings ?? []).map((r) => r.firm);
  const days = Math.max(1, Math.round(Number(F.cfg.firmCallDays ?? 1)));
  const offs = [];   // Daten der Offline-Fragen je Frage (Werkstatt: Paarung mit dem Modelltext)
  x.cur = { id: uid(3), report: pf.reports, label: q?.label ?? `Q${pf.reports}`, day: F.g.day, due: F.g.day + days, done: false, answers: {},
    qs: qs.map((t, i) => {
      const who = houses.length ? houses[(pf.reports * 3 + i) % houses.length] : HOUSES[i];
      const od = {};
      const text = offQuestion(F, pf, s, q, t, houses.length ? who : '', `call|${pf.id}|${pf.reports}|${i}`, od) ?? t.text;
      offs.push(od.off ?? null);
      return { id: `q${i + 1}`, topic: t.topic, bad: t.bad, by: 'vorlage', who, text, facts: t.facts };
    }) };
  x.cur.qs.forEach((qq, i) => askText(F, pf, x.cur, qq, offs[i]));
  F.tell(pf, `Telefonkonferenz zu ${x.cur.label}: drei Analystenfragen`, `Antworte bis Handelstag ${x.cur.due} je Frage offen, vorsichtig oder ausweichend (sonst „vorsichtig“). Offenheit bei Problemen kostet kurz Erwartung, stärkt aber das Vertrauen; Ausweichen kostet Glaubwürdigkeit. Unter „Vorstand & Aufsicht → Aufsicht & Kapitalmarkt“.`);
}
function askText(F, pf, cur, qq, off = null) {
  A.ask(F, {
    key: 'call', id: `call|${pf.id}|${cur.report}|${qq.id}`, facts: qq.facts, minLen: 40, maxLen: 260, maxTokens: 160, template: qq.text, off,
    system: 'Du formulierst die Frage einer Analystin bzw. eines Analysten in der Telefonkonferenz einer fiktiven Firma zu den Quartalszahlen: höflich, knapp, ein bis zwei Sätze, als Frage. Nur Zahlen aus den Daten, keine Aussagen zum Aktienkurs, keine Empfehlung.',
    user: `Firma: ${pf.name}\nThema: ${qq.topic}\nVorlage: ${qq.text}\nDaten: ${JSON.stringify(qq.facts)}`,
    validate: (t, why) => (/\?\s*$/.test(t.trim()) ? t : why('keine Frage')),
  }, (t) => { if (!cur.done) { qq.text = cleanText(t.trim(), 260); qq.by = 'ki'; } });
}
/** Antwort des Gründers: o.answers {q1: 'offen'|'vorsichtig'|'ausweichend'}, o.texts {q1: '...'} */
export function answer(F, p, o = {}) {
  if (!on(F)) throw new Error('Die Telefonkonferenz ist derzeit abgeschaltet');
  const pf = F.founderFirm(p);
  const x = ensure(pf);
  const cur = x.cur;
  if (!cur || cur.done) throw new Error('Gerade läuft keine Telefonkonferenz');
  const ans = o.answers ?? {};
  let n = 0;
  for (const qq of cur.qs) {
    const tone = ans[qq.id];
    if (tone == null || tone === '') continue;
    if (!TONES[tone]) throw new Error('Bitte offen, vorsichtig oder ausweichend wählen');
    let text = String(o.texts?.[qq.id] ?? '').replace(/\s+/g, ' ').trim();
    if (text) {
      text = cleanText(text, CALL.text);
      if (LINK_RE.test(text)) throw new Error('Links und Webadressen sind nicht erlaubt');
      if (/\d/.test(text)) throw new Error('Bitte ohne Zahlen – Zahlen gehören in Prognose und Ad-hoc-Meldung');
    }
    cur.answers[qq.id] = { tone, text: text || null };
    n++;
  }
  if (!n) throw new Error('Bitte mindestens eine Frage beantworten');
  if (cur.qs.every((qq) => cur.answers[qq.id])) resolve(F, pf, false);
  F.touch();
  return F.view(p);
}
/** täglich: Frist abgelaufen → Vorgabe „vorsichtig“ */
export function day(F, pf) {
  const x = pf.call;
  if (x?.cur && !x.cur.done && F.g.day > x.cur.due) resolve(F, pf, true);
}
/** Konferenz abschließen: Wirkungen, Protokoll als Marktdokument */
function resolve(F, pf, auto) {
  const g = F.g, x = ensure(pf), cur = x.cur;
  const s = g.stocks.get(pf.symbol);
  if (!cur || cur.done) return;
  cur.done = true;
  const f = s?.fund;
  let dip = 0, pen = 0, up = 0, d = 0, opt = false;
  for (const qq of cur.qs) {
    const a = cur.answers[qq.id] ?? (cur.answers[qq.id] = { tone: 'vorsichtig', text: null, auto: true });
    if (qq.bad) {
      if (a.tone === 'offen') { dip += CALL.dip * clamp(pf.trust ?? 0.8, 0.2, 1); up += CALL.trustUp; d += CALL.disp.open; }
      else if (a.tone === 'ausweichend') { pen += CALL.evade; d += CALL.disp.evade; }
      else d += CALL.disp.careful;
    } else if (a.tone === 'offen' && qq.topic !== 'patente') opt = true;
    else if (a.tone === 'ausweichend') d += CALL.disp.evadeGood;
  }
  if (f && !s.delisted) {
    const apply = () => {
      if (dip > 0) { F.shiftBias(pf, f, 1 - dip); pf.qAdj = r2((pf.qAdj ?? 1) * (1 - dip) * 1e4) / 1e4; }
      if (pen > 0) { const c = M.credPenalty(pf, pen); pf.trust = c.trust; pf.credLog = c.credLog; f.credLog = c.credLog; }
      if (up > 0) pf.trust = r2(Math.min(1, (pf.trust ?? 0.8) + up) * 1000) / 1000;
    };
    if ((dip > 0 || pen > 0) && F.inRep !== pf.symbol) g.econ.revalue(apply); else apply();
  }
  x.disp = r2(clamp(x.disp + d, 0, CALL.disp.max) * 1000) / 1000;
  if (opt) x.checks.push({ report: cur.report, label: cur.label });
  const tones = cur.qs.map((qq) => cur.answers[qq.id].tone);
  x.hist = [{ label: cur.label, day: g.day, tones, auto: !!auto, check: opt ? 'offen' : null, dip: r2(dip * 1e4) / 1e4, pen }, ...x.hist].slice(0, 8);
  F.logDecision(pf, { kind: 'call', text: `Telefonkonferenz ${cur.label}: ${tones.join(', ')}${auto ? ' (teils ohne Antwort: vorsichtig)' : ''}` });
  // Protokoll: Fragen und Antworten stehen fest (Vorlage bzw. Wortlaut des Gründers)
  try {
    const parts = [];
    for (const qq of cur.qs) {
      const a = cur.answers[qq.id];
      parts.push({ who: qq.who, text: qq.text });
      parts.push({ who: `${pf.ownerName} (Vorstand)`, text: [answerTpl(qq, a.tone), a.text].filter(Boolean).join(' ') });
    }
    g.mktai?.firmCall?.(s, { title: `${pf.name}: Telefonkonferenz zu den Zahlen ${cur.label}`, parts, meta: { quarter: cur.label, tones } });
  } catch (e) { console.warn('[firma/telko]', e.message); }
  F.touch();
}
const ANS = {
  offen: { bad: 'Wir sehen das Problem klar und sprechen es offen an. Es belastet uns, und wir arbeiten an konkreten Gegenmaßnahmen.', good: 'Wir sind zuversichtlich: Die Entwicklung trägt, und wir erwarten, dass sie sich fortsetzt.' },
  vorsichtig: { bad: 'Wir beobachten das genau und wollen uns erst festlegen, wenn wir die Lage sicher beurteilen können.', good: 'Wir freuen uns über die Entwicklung, bleiben aber vorsichtig und versprechen nichts.' },
  ausweichend: { bad: 'Dazu möchten wir uns heute nicht im Einzelnen äußern.', good: 'Dazu sagen wir heute nichts Näheres.' },
};
export const answerTpl = (qq, tone) => ANS[tone]?.[qq.bad ? 'bad' : 'good'] ?? ANS.vorsichtig.bad;

// ====================================================================== Rivalen und Strategien
/** Rivalen antworten automatisch: Probleme offen ansprechen, gute Nachrichten vorsichtig (Strategie „ausweicher“: ausweichen) */
export function bot(F, pf, p, strat, tryDo) {
  const cur = pf.call?.cur;
  if (!on(F) || !cur || cur.done) return;
  const answers = {};
  for (const qq of cur.qs) answers[qq.id] = ['ausweicher', 'pump', 'adhocpump'].includes(strat) ? (qq.bad ? 'ausweichend' : 'offen') : qq.bad ? 'offen' : 'vorsichtig';
  tryDo('call', () => answer(F, p, { answers }));
}

// ====================================================================== Ansichten
export function view(F, pf) {
  if (!on(F) || pf.status !== 'listed') return null;
  const x = ensure(pf);
  const cur = x.cur && !x.cur.done ? x.cur : null;
  return {
    cur: cur ? { label: cur.label, due: cur.due, qs: cur.qs.map((qq) => ({ id: qq.id, topic: qq.topic, bad: qq.bad, who: qq.who, text: qq.text, by: qq.by, answer: cur.answers[qq.id] ?? null })) } : null,
    last: x.cur?.done ? { label: x.cur.label, qs: x.cur.qs.map((qq) => ({ who: qq.who, text: qq.text, tone: x.cur.answers[qq.id]?.tone, own: x.cur.answers[qq.id]?.text ?? null, auto: !!x.cur.answers[qq.id]?.auto })) } : null,
    hist: x.hist.slice(0, 4), disp: x.disp, dispLabel: dispLabel(x.disp), risk: riskOf(x.disp), checks: x.checks.map((c) => c.label),
  };
}
export function publicView(F, pf) {
  if (!on(F) || pf.status !== 'listed') return null;
  const x = ensure(pf);
  const last = x.cur?.done ? x.cur : null;
  return {
    disp: x.disp, dispLabel: dispLabel(x.disp), open: !!(x.cur && !x.cur.done),
    last: last ? { label: last.label, qs: last.qs.map((qq) => ({ who: qq.who, text: qq.text, answer: [answerTpl(qq, last.answers[qq.id]?.tone), last.answers[qq.id]?.text].filter(Boolean).join(' '), tone: last.answers[qq.id]?.tone })) } : null,
    hist: x.hist.slice(0, 4).map((h) => ({ label: h.label, tones: h.tones, check: h.check })),
  };
}
export function shiftDays(pf, d) {
  const x = pf.call;
  if (!x) return;
  if (x.cur) for (const k of ['day', 'due']) if (Number.isFinite(x.cur[k])) x.cur[k] += d;
  for (const h of x.hist ?? []) if (Number.isFinite(h.day)) h.day += d;
}
