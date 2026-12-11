// Offline-Textmaschine (Einstieg): Texte ohne Sprachmodell aus Grammatik-Vorlagen, deterministisch und mit
// Wiederholungsschutz. Jedes Gebiet (A Presse, B Politik & Volk, C Spieler & Märkte, D Spielerfirma & Admin) meldet
// seine Zwecke in einer eigenen Datei an (corpus/<gebiet>/index.js); hier wird nur gesammelt.
//
// Schnittstelle für die Module:
//   g.offtext.render('popWeek', daten, { day, key, now }) → { text, title?, …felder, by: 'offline' } oder null
//   offRender(g, id, daten, ctx) – dasselbe, ohne dass g.offtext existieren muss (Tests mit Attrappen)
// null heißt: kein Text bestand die Prüfung → das Modul nimmt seine alte Notvorlage.
//
// Ablauf je Text: Variablen (vars des Zwecks) → Regel „text“ (und „titel“, Felder) → Feinschliff (de.js) →
// Prüfung (check.js) → Wiederholungsschutz (gleiche bzw. sehr ähnliche Sätze wie zuletzt → neuer Versuch).
// Nach der Annahme wandern die gewählten Alternativen und Sätze ins Gedächtnis (Memory, persistiert in meta.offtext).
import { Memory, Session, fnv, rng, stable, repeatScore, feinschliff, compile, SIMILAR } from './engine.js';
import { textIssue } from './check.js';
import * as de from './de.js';
import { AREAS, SHARED } from './corpus/index.js';
import { Gedaechtnis, kontextFuer, KONTEXT_ZWECKE, stilAlts, figurById } from './kontext.js';   // Kontext (kx): Gedächtnis, Figuren, Stimmung, Lokales

const TRIES = 8;

/** Alle Zwecke aller Gebiete: id → {def, area} (doppelte Ids sind ein Fehler) */
export const REGISTRY = new Map();
for (const [key, area] of Object.entries(AREAS)) {
  for (const [id, def] of Object.entries(area?.zwecke ?? {})) {
    if (REGISTRY.has(id)) throw new Error(`offtext: Zweck „${id}“ doppelt (Gebiet ${key})`);
    REGISTRY.set(id, { id, def, area, areaKey: key });
  }
}
/** Zweck des Sprachmodells zu einem Offline-Zweck („stagePolitics.rede“ → „stagePolitics“, oder def.llm) */
export const llmPurposeOf = (id) => REGISTRY.get(id)?.def.llm ?? String(id).split('.')[0];
export const purposes = () => [...REGISTRY.keys()];

/** Tageszeit-Merkmale aus der Uhrzeit (Zeitzone des Spiels) */
export function timeVars(now, tz = 'Europe/Berlin') {
  if (!Number.isFinite(now)) return {};
  let h = 12;
  try { h = Number(new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).formatToParts(new Date(now)).find((x) => x.type === 'hour')?.value); } catch { h = NaN; }
  if (!Number.isFinite(h)) h = new Date(now).getUTCHours();
  const tageszeit = h < 5 ? 'nachts' : h < 11 ? 'morgens' : h < 14 ? 'mittags' : h < 18 ? 'nachmittags' : h < 23 ? 'abends' : 'nachts';
  return { stunde: h, tageszeit, [tageszeit]: true };
}

// Werkstatt (werkstatt.js, optional): zusätzliche Alternativen aus der Werkstatt (eigene und gelernte Bausteine),
// Gewichtsfaktoren aus Bewertungen, abgeschaltete Varianten, Spur der gewählten Alternativen und Beobachtung der Texte.
// Schnittstelle: rules(id, name, base) → Alternativen · tune(stelle, i) → Faktor · anhang(id, def) → Prozent für '<lernbar>' am Ende ·
// observe({id, data, ctx, out, v, picks} | {id, fail, ctx}). OffText.werk gilt vor der gemeinsamen (setWerk).
let WERK = null;
export function setWerk(w) { WERK = w ?? null; }
/** Leere Regel für die Stelle <lernbar> (freigegebene Bausteine kommen aus der Werkstatt) */
const LERNBAR = [''];

export class OffText {
  /** @param {object} sv gespeicherter Stand (snapshot) */
  constructor(sv = null) {
    this.memo = new Memory(sv?.memo);
    this.count = { ...(sv?.count ?? {}) };    // Zweck → Zahl der Texte (Teil des Startwerts)
    this.st = { ...(sv?.st ?? {}) };          // Zweck → {n, rep, sim, extra, fail, issues{}, at}
    this.kontext = new Gedaechtnis(sv?.kontext);   // Geschichte, Serien, Marotten der Figuren (kontext.js)
  }
  snapshot() { return { v: 1, memo: this.memo.snapshot(), count: this.count, st: this.st, kontext: this.kontext.snapshot() }; }

  has(id) { return REGISTRY.has(id); }

  /**
   * Text für einen Zweck erzeugen. ctx: {day, key (eigener Schlüssel statt der Daten), seed (fester Startwert, ohne
   * Zähler), now, tz, memo: false (ohne Gedächtnis, rein), tries}. Liefert {text, title?, …felder, by} oder null.
   */
  render(id, data = {}, ctx = {}) {
    const reg = REGISTRY.get(id);
    if (!reg) return null;
    const { def, area } = reg;
    const memo = ctx.memo === false ? null : this.memo;
    const n = this.count[id] ?? 0;
    // Kontext (kontext.js): Marotte der Figur mit Sperrzeit wählen; Stilmarken der Alternativen nach der Figur gewichten
    const mar = marotte(this.kontext, data?.kx, `${id}|${ctx.key ?? ''}|${ctx.day ?? ''}|${n}`);
    if (mar) data = { ...data, kx: { ...data.kx, marotte: mar.t } };
    const stil = data?.kx?.autor ? `${data.kx.autor.haltung}|${data.kx.autor.satz}` : '';
    const base = fnv(`${id}|${ctx.seed ?? ctx.key ?? stable(data)}|${ctx.day ?? ''}|${ctx.seed != null || !memo ? '' : n}`);
    const wk = ctx.werk === false ? null : this.werk ?? WERK;
    // Stilmarken nach der Figur gewichten (kontext.js); die Länge der Liste bleibt, Werkstatt-Bausteine hängen dahinter
    const baseRule = (name) => stilAlts(def.rules?.[name] ?? area.regeln?.[name] ?? SHARED[name] ?? (name === 'lernbar' ? LERNBAR : undefined), stil);
    const rules = wk ? (name) => wk.rules(id, name, baseRule(name)) : baseRule;
    const tune = wk ? (site, i) => wk.tune(site, i) : null;
    const st = memo ? (this.st[id] ??= { n: 0, rep: 0, sim: 0, extra: 0, fail: 0, issues: {}, at: 0 }) : null;
    const [min, max] = def.len ?? [0, 0];
    const tries = Math.max(1, ctx.tries ?? def.tries ?? TRIES);
    let best = null;
    for (let a = 0; a < tries; a++) {
      const rand = rng(base + a * 7919);
      const s = new Session({ rules, v: {}, rand, memo, where: id, tune });
      let out;
      try {
        const h = helpers(s, id);
        s.v = { ...timeVars(ctx.now, ctx.tz), ...data, ...(def.vars ? def.vars(data, h, ctx) : {}) };
        for (const f of def.vorab ?? []) s.v[f] = feinschliff(s.rule(f));   // vorab gerenderte Teile ({zitat} im Text)
        let raw = s.rule('text');
        // freigegebene Lern-Bausteine: Zwecke ohne eigene Stelle <lernbar> bekommen sie manchmal als Schlusssatz
        const lp = wk?.anhang?.(id, def) ?? 0;   // Wahrscheinlichkeit in Prozent (0 = kein Anhang)
        if (lp > 0) raw = `${raw} ${s.seq(compile(`[?${Math.min(100, Math.round(lp))}:<lernbar>]`, `${id}/+lernbar`))}`;
        out = { text: feinschliff(raw) };
        if (def.rules?.titel) out.title = feinschliff(s.rule('titel'));
        for (const f of def.felder ?? []) out[f] = feinschliff(s.rule(f));
      } catch (e) {
        if (st) note(st, `Regelfehler: ${String(e.message).slice(0, 80)}`);
        continue;
      }
      const chk = { min, max, forbid: def.check?.forbid, noDigits: def.check?.noDigits, real: def.check?.real, allow: def.check?.allow,
        facts: def.check?.facts === false ? null : def.check?.facts ? def.check.facts(data, s.v) : null };
      let issue = textIssue(out.text, chk);
      if (!issue && out.title != null) issue = textIssue(out.title, { forbid: chk.forbid, real: chk.real, allow: chk.allow, max: def.titleMax ?? 160 });
      for (const f of def.felder ?? []) if (!issue) issue = textIssue(out[f], { forbid: chk.forbid, real: chk.real, allow: chk.allow, max: def.fieldMax?.[f] ?? 400 });
      if (issue) { if (st) note(st, issue); continue; }
      const all = [out.text, ...(def.felder ?? []).filter((f) => def.repeatFields?.includes(f)).map((f) => out[f])].join('\n');
      const rep = repeatScore(all, memo, id);
      // gleiche Sätze wie in den letzten Texten wiegen schwer, ältere Wiederholungen und sehr ähnliche Sätze leichter
      const score = rep.exact * 10 + rep.older * 2 + Math.max(0, rep.maxSim - SIMILAR + 0.001) * 5;
      if (!best || score < best.score) best = { out, s, rep, score, a };
      if (score === 0) break;
    }
    if (!best) {
      if (st) { st.fail++; st.at = ctx.now ?? st.at; }
      try { wk?.observe?.({ id, fail: true, ctx }); } catch { /* Werkstatt darf nie stören */ }
      return null;
    }
    if (memo && data?.kx?.autor?.id) this.kontext.figurText(data.kx.autor.id, mar && best.out.text.includes(mar.t) ? mar.i : -1);
    if (memo) {
      for (const p of best.s.picks) memo.pick(p.site, p.i, p.keep);
      memo.addSentences(id, best.rep.sents, ctx.day);
      this.count[id] = n + 1;
      st.n++; st.extra += best.a;
      if (best.rep.exact) st.rep++;
      if (best.rep.maxSim >= SIMILAR) st.sim++;
      st.at = Number.isFinite(ctx.now) ? ctx.now : st.at;
    }
    const res = { ...best.out, ...(def.ausgabe ? def.ausgabe(best.s.v) : {}), ...(data?.kx?.autor ? { autor: data.kx.autor.byline } : {}), by: 'offline' };
    // Spur: gewählte Alternativen (Stelle#Index) – nicht aufzählbar, landet also nie im Spielstand oder beim Client
    Object.defineProperty(res, 'spur', { value: best.s.picks.filter((p) => !p.o).map((p) => `${p.site}#${p.i}`), enumerable: false });
    try { wk?.observe?.({ id, data, ctx, out: res, v: best.s.v, memo: !!memo }); } catch { /* Werkstatt darf nie stören */ }
    return res;
  }

  /** Zählung je Zweck des Sprachmodells (Leitstand/Diagnose): {n, wiederholt, aehnlich, quote, fehlschlag, zwecke} */
  stats(llmName = null) {
    const rows = Object.entries(this.st).filter(([id]) => !llmName || llmPurposeOf(id) === llmName);
    if (!rows.length) return null;
    const sum = rows.reduce((a, [, x]) => ({ n: a.n + x.n, rep: a.rep + x.rep, sim: a.sim + x.sim, fail: a.fail + x.fail, extra: a.extra + x.extra }), { n: 0, rep: 0, sim: 0, fail: 0, extra: 0 });
    return { n: sum.n, wiederholt: sum.rep, aehnlich: sum.sim, quote: sum.n ? Math.round((sum.rep / sum.n) * 1000) / 1000 : null, fehlschlag: sum.fail, neuversuche: sum.extra };
  }
  /** Diagnose: je Offline-Zweck Zahl, Wiederholungen, Prüfgründe */
  diag() {
    return Object.entries(this.st).map(([id, x]) => ({
      zweck: id, ki: llmPurposeOf(id), texte: x.n, wiederholt: x.rep, aehnlich: x.sim, quote: x.n ? Math.round((x.rep / x.n) * 1000) / 1000 : null,
      neuversuche: x.extra, fehlschlag: x.fail, pruefgruende: Object.entries(x.issues ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([grund, n]) => ({ grund, n })),
    })).sort((a, b) => a.zweck.localeCompare(b.zweck));
  }
}

/** Marotte der Figur für diesen Text: etwa jeder dritte Text, nur Wendungen außerhalb der Sperrzeit ({t, i} oder null) */
function marotte(mem, kx, seed) {
  const f = kx?.autor ? figurById(kx.autor.id) : null;
  if (!f?.marotten?.length || kx.marotte !== undefined) return null;
  const h = fnv(`marotte|${seed}`);
  if (h % 100 >= 35) return null;
  const i = mem.marotteFrei(f, h >>> 8);
  return i < 0 ? null : { t: f.marotten[i], i };
}

function note(st, issue) {
  const k = String(issue).replace(/: .*/, '').slice(0, 60);
  st.issues[k] = (st.issues[k] ?? 0) + 1;
  const ks = Object.keys(st.issues);
  if (ks.length > 12) delete st.issues[ks.sort((a, b) => st.issues[a] - st.issues[b])[0]];
}

/** Hilfen für vars(): deterministische Auswahl mit Gedächtnis, Grammatik (de.js) */
function helpers(s, id) {
  const pick = (list, key = 'pick') => {
    const a = Array.isArray(list) ? list : [];
    if (!a.length) return undefined;
    const site = `${id}/$${key}`;
    const ok = a.map((x, i) => ({ i, w: 1, t: '' }));
    // gleiche Logik wie bei Alternativen: zuletzt gewählte meiden
    const recent = new Set([...(s.memo?.recent(site) ?? []), ...s.picks.filter((p) => p.site === site).map((p) => p.i)]);
    const free = ok.filter((x) => !recent.has(x.i));
    const pool = free.length ? free : ok;
    const x = pool[Math.floor(s.rand() * pool.length)];
    s.picks.push({ site, i: x.i, keep: Math.max(1, Math.min(24, Math.floor((a.length - 1) * 0.5))) });
    return a[x.i];
  };
  return { pick, rand: s.rand, de, chance: (p) => s.rand() < p };
}

/** Gemeinsame Instanz ohne Spielstand (Skripte, Attrappen in Tests) */
export const shared = new OffText();
/** Text über g.offtext (falls vorhanden) – sonst über die gemeinsame Instanz */
export function offRender(g, id, data, ctx = {}) {
  try {
    const ot = g?.offtext ?? shared;
    const c = { day: g?.day, now: g?.clock?.now?.() ?? undefined, tz: g?.cfg?.timezone, ...ctx };
    // Kontext (kontext.js) in die Daten mischen – nur für Zwecke mit Kontext und nur, wenn die Daten keinen mitbringen
    if (KONTEXT_ZWECKE[id] && data?.kx === undefined) {
      let kx = null;
      try { kx = kontextFuer(g, g?.offtext?.kontext ?? null, id, data, c); } catch (e) { console.warn('[offtext/kontext]', id, e.message); }
      if (kx) data = { ...data, kx };
    }
    return ot.render(id, data, c);
  } catch (e) {
    console.warn('[offtext]', id, e.message);
    return null;
  }
}
export { feinschliff, de };
