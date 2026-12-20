// Offline-Textmaschine (Einstieg): Texte ohne Sprachmodell aus Grammatik-Vorlagen, deterministisch und mit
// Wiederholungsschutz. Jedes Gebiet (A Presse, B Politik & Volk, C Spieler & Märkte, D Spielerfirma & Admin) meldet
// seine Zwecke in einer eigenen Datei an (corpus/<gebiet>/index.js); hier wird nur gesammelt.
//
// Schnittstelle für die Module:
//   g.offtext.render('popWeek', daten, { day, key, now }) → { text, title?, …felder, by: 'offline' } oder null
//   offRender(g, id, daten, ctx) – dasselbe, ohne dass g.offtext existieren muss (Tests mit Attrappen)
// null heißt: kein Text bestand die Prüfung → das Modul nimmt seine alte Notvorlage.
//
// Zahlen erzählen: daten.reihen = {name: Zeitreihe} (vom Modul oder über def.reihen(g, daten) hier angereichert) ergibt
// v.fakten.name = {hochTage, tiefTage, serie, abstandRekord, vergleichVorperiode, …} (de.js reihenFakten); der Bestand
// fragt sie wie jede Variable ab ({fakten.wibo.hochTage|tage}, Bedingung `fakten.wibo.serie>=3`).
// Persönliche Texte: ctx.player (Spieler-Id) – das Gedächtnis je Spieler meidet Sätze und Eröffnungen, die er schon las.
//
// Ablauf je Text: Variablen (vars des Zwecks) → Regel „text“ (und „titel“, Felder) → Feinschliff (de.js) →
// Prüfung (check.js) → Wiederholungsschutz (gleiche bzw. sehr ähnliche Sätze wie zuletzt → neuer Versuch).
// Nach der Annahme wandern die gewählten Alternativen und Sätze ins Gedächtnis (Memory, persistiert in meta.offtext).
import { Memory, PlayerMemory, Session, fnv, rng, stable, repeatScore, feinschliff, compile, openHash, SIMILAR } from './engine.js';
import { textIssue } from './check.js';
import * as de from './de.js';
import { strichSchliff, minusSchliff, doppelpunktSchliff } from './de.js';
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
/** Modell-Zweck → Gebiet (Buchstabe a–d) des ersten Offline-Zwecks dazu */
const GEBIET_VON_LLM = new Map();
for (const [id, r] of REGISTRY) if (!GEBIET_VON_LLM.has(llmPurposeOf(id))) GEBIET_VON_LLM.set(llmPurposeOf(id), r.areaKey);
/** Gebiet eines Offline-Zwecks oder Modell-Zwecks: {key: 'a'…'d' | 'ohne', name} (Diagnose „Ersatztexte je Bereich“) */
export function gebietVon(zweck) {
  const k = REGISTRY.get(zweck)?.areaKey ?? GEBIET_VON_LLM.get(zweck) ?? GEBIET_VON_LLM.get(String(zweck).split('.')[0]) ?? 'ohne';
  return { key: k, name: k === 'ohne' ? 'ohne Offline-Bestand' : AREAS[k]?.name ?? k };
}
/**
 * Ersatztexte je Bereich aus Zeilen {zweck, ersatz, modell, rueckfall?} (zweck: Offline- oder Modell-Zweck): Summen je
 * Gebiet mit Anteil der Ersatztexte (ersatz / (ersatz + modell)), sortiert nach Gebiet.
 */
export function jeGebiet(rows) {
  const m = new Map();
  for (const r of rows) {
    const g = gebietVon(r.zweck);
    const x = m.get(g.key) ?? { gebiet: g.key, name: g.name, ersatz: 0, modell: 0, rueckfall: 0 };
    x.ersatz += r.ersatz ?? 0; x.modell += r.modell ?? 0; x.rueckfall += r.rueckfall ?? 0;
    m.set(g.key, x);
  }
  return [...m.values()].map((x) => ({ ...x, anteilErsatz: x.ersatz + x.modell ? Math.round((x.ersatz / (x.ersatz + x.modell)) * 1000) / 1000 : null }))
    .sort((a, b) => a.gebiet.localeCompare(b.gebiet));
}

/** Tageszeit-Merkmale aus der Uhrzeit (Zeitzone des Spiels) */
const STUNDE_FMT = new Map();   // Zeitzone → Formatierer (das Anlegen ist teuer)
export function timeVars(now, tz = 'Europe/Berlin') {
  if (!Number.isFinite(now)) return {};
  let h = 12;
  try {
    let f = STUNDE_FMT.get(tz);
    if (!f) { f = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }); if (STUNDE_FMT.size < 20) STUNDE_FMT.set(tz, f); }
    h = Number(f.formatToParts(new Date(now)).find((x) => x.type === 'hour')?.value);
  } catch { h = NaN; }
  if (!Number.isFinite(h)) h = new Date(now).getUTCHours();
  const tageszeit = h < 5 ? 'nachts' : h < 11 ? 'morgens' : h < 14 ? 'mittags' : h < 18 ? 'nachmittags' : h < 23 ? 'abends' : 'nachts';
  return { stunde: h, tageszeit, [tageszeit]: true };
}

// Werkstatt (werkstatt.js, optional): zusätzliche Alternativen aus der Werkstatt (eigene und gelernte Bausteine),
// Gewichtsfaktoren aus Bewertungen, abgeschaltete Varianten, Spur der gewählten Alternativen und Beobachtung der Texte.
// Schnittstelle: rules(id, name, base) → Alternativen · tune(stelle, i, kennung) → Faktor · anhang(id, def) → Prozent für '<lernbar>' am Ende ·
// observe({id, data, ctx, out, v, picks} | {id, fail, ctx}). OffText.werk gilt vor der gemeinsamen (setWerk).
let WERK = null;
export function setWerk(w) { WERK = w ?? null; }
/** Leere Regel für die Stelle <lernbar> (freigegebene Bausteine kommen aus der Werkstatt) */
const LERNBAR = [''];

export class OffText {
  /** @param {object} sv gespeicherter Stand (snapshot) */
  constructor(sv = null) {
    this.memo = new Memory(sv?.memo);
    this.players = new PlayerMemory(sv?.pl);  // Spieler-Id → gelesene Sätze und Eröffnungen (persönliche Texte)
    this.count = { ...(sv?.count ?? {}) };    // Zweck → Zahl der Texte (Teil des Startwerts)
    this.st = { ...(sv?.st ?? {}) };          // Zweck → {n, rep, sim, extra, fail, issues{}, at}
    this.kontext = new Gedaechtnis(sv?.kontext);   // Geschichte, Serien, Marotten der Figuren (kontext.js)
  }
  snapshot() { return { v: 1, memo: this.memo.snapshot(), count: this.count, st: this.st, kontext: this.kontext.snapshot(), pl: this.players.snapshot() }; }
  /** Gedächtnis eines gelöschten Spielers entfernen (privacy.js scrubAfterDelete) */
  forgetPlayer(id) { return this.players.forget(id); }

  has(id) { return REGISTRY.has(id); }

  /**
   * Text für einen Zweck erzeugen. ctx: {day, key (eigener Schlüssel statt der Daten), seed (fester Startwert, ohne
   * Zähler), now, tz, memo: false (ohne Gedächtnis, rein), tries, player (Spieler-Id bei Texten, die ein Spieler selbst
   * liest: meidet, was er schon gelesen hat)}. Liefert {text, title?, …felder, by} oder null.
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
    const tune = wk ? (site, i, key) => wk.tune(site, i, key) : null;
    const st = memo ? (this.st[id] ??= { n: 0, rep: 0, sim: 0, extra: 0, fail: 0, issues: {}, at: 0 }) : null;
    const [min, max] = def.len ?? [0, 0];
    // Lektorat (check.js leseIssue, de.js strichSchliff): Gebiet oder Zweck schaltet es mit `lesen: true` ein
    const lesen = !!(def.lesen ?? area.lesen);
    const tries = Math.max(1, ctx.tries ?? def.tries ?? TRIES);
    const pid0 = ctx.player ?? ctx.spieler;   // Spieler-Id (beide Namen sind gleichwertig)
    const pid = memo && pid0 != null && pid0 !== '' ? String(pid0) : null;
    const player = pid ? { mem: this.players, id: pid } : null;
    // zuletzt verwendete Eröffnungen: je Zweck und (persönliche Texte) je Spieler
    const opens = memo ? new Set([...memo.openings(id), ...(pid ? this.players.openings(pid) : [])]) : null;
    let best = null;
    const zeit = timeVars(ctx.now, ctx.tz);
    for (let a = 0; a < tries; a++) {
      const rand = rng(base + a * 7919);
      const s = new Session({ rules, v: {}, rand, memo, where: id, tune, opens });
      let out;
      try {
        const h = helpers(s, id);
        s.v = { ...zeit, ...data, fakten: faktenAus(data.reihen), ...(def.vars ? def.vars(data, h, ctx) : {}) };
        for (const f of def.vorab ?? []) s.v[f] = feinschliff(s.rule(f));   // vorab gerenderte Teile ({zitat} im Text)
        s.track = true;   // Eröffnungs-Schutz: nur der Haupttext zählt
        let raw = s.rule('text');
        s.track = false;
        // freigegebene Lern-Bausteine: Zwecke ohne eigene Stelle <lernbar> bekommen sie manchmal als Schlusssatz
        const lp = wk?.anhang?.(id, def) ?? 0;   // Wahrscheinlichkeit in Prozent (0 = kein Anhang)
        if (lp > 0) raw = `${raw} ${s.seq(compile(`[?${Math.min(100, Math.round(lp))}:<lernbar>]`, `${id}/+lernbar`))}`;
        out = { text: feinschliff(raw) };
        if (lesen) out.text = strichSchliff(doppelpunktSchliff(minusSchliff(out.text)));   // Lektorat (de.js): Minus, ein Doppelpunkt je Satz, ein Gedankenstrich je Satzteil
        // Firmenname nur einmal (lange Texte: einmal je einmalAbstand Sätze), danach „die Firma“, „unser Haus“ …
        if (def.einmal) out.text = einmalNennen(out.text, def.einmal(data), { wir: !!def.einmalWir, abstand: def.einmalAbstand ?? Infinity });
        if (def.rules?.titel) out.title = feinschliff(s.rule('titel'));
        for (const f of def.felder ?? []) out[f] = feinschliff(s.rule(f));
      } catch (e) {
        if (st) note(st, `Regelfehler: ${String(e.message).slice(0, 80)}`);
        continue;
      }
      const chk = { lesen, min, max, forbid: def.check?.forbid, noDigits: def.check?.noDigits, real: def.check?.real, allow: erlaubtAus(def, data), zitat: zitatOf(def, data),
        facts: def.check?.facts === false ? null : def.check?.facts ? `${def.check.facts(data, s.v)} ${zahlenAus(s.v.fakten)} ${s.derived.join(' ')}` : null };
      let issue = textIssue(out.text, chk);
      if (!issue && out.title != null) issue = textIssue(out.title, { forbid: chk.forbid, real: chk.real, allow: chk.allow, max: def.titleMax ?? 160 });
      for (const f of def.felder ?? []) if (!issue) issue = textIssue(out[f], { forbid: chk.forbid, real: chk.real, allow: chk.allow, max: def.fieldMax?.[f] ?? 400 });
      if (issue) { if (st) note(st, issue); continue; }
      const all = [out.text, ...(def.felder ?? []).filter((f) => def.repeatFields?.includes(f)).map((f) => out[f])].join('\n');
      const rep = repeatScore(all, memo, id, player);
      const open = openHash(out.text);
      const openRep = !!(opens && open && opens.has(open));
      // gleiche Sätze wie in den letzten Texten wiegen schwer, schon vom Spieler gelesene und ältere Wiederholungen und sehr
      // ähnliche Sätze leichter; eine wiederholte Eröffnung kostet wenig (höchstens ein zusätzlicher Versuch)
      const score = rep.exact * 10 + rep.spieler * 4 + rep.older * 2 + Math.max(0, rep.maxSim - SIMILAR + 0.001) * 5 + (openRep ? 0.5 : 0);
      if (!best || score < best.score) best = { out, s, rep, score, a, open };
      if (score === 0 || (a >= 1 && score < 1)) break;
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
      memo.addOpening(id, best.open);
      if (pid) this.players.add(pid, best.rep.sents, best.open);
      this.count[id] = n + 1;
      st.n++; st.extra += best.a;
      if (best.rep.exact) st.rep++;
      if (best.rep.maxSim >= SIMILAR) st.sim++;
      st.at = Number.isFinite(ctx.now) ? ctx.now : st.at;
    }
    const res = { ...best.out, ...(def.ausgabe ? def.ausgabe(best.s.v) : {}), ...(data?.kx?.autor ? { autor: data.kx.autor.byline } : {}), by: 'offline' };
    // Spur: gewählte Alternativen (Stelle#Index) – nicht aufzählbar, landet also nie im Spielstand oder beim Client
    // (stabile Kennung „Zweck/Regel~Prüfsumme“, sonst Stelle#Index)
    Object.defineProperty(res, 'spur', { value: best.s.picks.filter((p) => !p.o).map((p) => p.id ?? `${p.site}#${p.i}`), enumerable: false });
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

/** Fakten je Zeitreihe (de.js reihenFakten): daten.reihen = {name: [Werte, älteste zuerst]} → v.fakten.name */
function faktenAus(reihen) {
  if (!reihen || typeof reihen !== 'object') return {};
  return Object.fromEntries(Object.entries(reihen).map(([k, r]) => [k, de.reihenFakten(r)]));
}
/**
 * Firmenname höchstens einmal je Text: die erste Nennung bleibt („die Kranichfeld Technik AG“), jede weitere wird zu einer
 * Wendung mit demselben Artikel – „die/der Firma“, „die/der Gesellschaft“ (Rechtsform AG, SE …) bzw. „das/des/dem
 * Unternehmen(s)“ –, so bleibt der Fall richtig, auch wo Genitiv und Dativ gleich aussehen. Spricht der Vorstand (def.einmalWir),
 * wird aus Nominativ/Akkusativ („die … AG“) auch „unser Haus“.
 */
export function einmalNennen(text, name, { wir = false, abstand = Infinity } = {}) {
  const n = String(name ?? '').trim();
  if (n.length < 4) return text;
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const h = fnv(`einmal|${n}`);
  const t0 = String(text);
  let i = 0, last = -1;
  // lange Texte (Brief, Rede): der volle Name darf nach mindestens `abstand` Sätzen wieder stehen (ein Absatz je Nennung)
  const frei = (off) => {
    if (last < 0) { last = off; return true; }
    const n2 = (t0.slice(last, off).match(/[.!?](?=\s+\p{Lu})/gu) ?? []).length;
    if (n2 >= abstand) { last = off; return true; }
    return false;
  };
  if (/\b(?:AG|SE|GmbH|KGaA|Holding|Gruppe|Group|Genossenschaft|eG|Bank|Werft|Brauerei|Reederei|Kontor-AG)$/.test(n)) {
    const ers = /\bAG$/.test(n) ? ['Firma', 'Gesellschaft', 'Aktiengesellschaft'] : ['Firma', 'Gesellschaft'];
    return t0.replace(new RegExp(`\\b([Dd])(ie|er) ${esc}(?![\\p{L}\\d-])`, 'gu'), (m, d, e, off) => {
      const k = i++;
      if (frei(off)) return m;
      // Nominativ und Akkusativ sehen gleich aus: im Mund des Vorstands „unser Haus“
      if (wir && e === 'ie' && (h + k) % 2 === 0) return d === 'D' ? 'Unser Haus' : 'unser Haus';
      return `${d}${e} ${ers[(h + k) % ers.length]}`;
    });
  }
  if (/\bWerke$/.test(n)) return text;
  return t0.replace(new RegExp(`\\b([Dd])(as|es|em) (Unternehmens?) ${esc}(?![\\p{L}\\d-])`, 'gu'), (m, d, e, u, off) => {
    const k = i++;
    if (frei(off)) return m;
    if (wir && e === 'as' && (h + k) % 2 === 0) return d === 'D' ? 'Unser Haus' : 'unser Haus';
    return `${d}${e} ${u}`;
  });
}

/**
 * Erlaubte Namen für die Prüfung auf die echte Welt: def.check.allow und die Börsenkürzel aus den Daten (Feld symbol/sym,
 * „(PRAG)“, „PRAX-Aktien“). Kürzel neuer Firmen (Abspaltung, Börsengang) entstehen im Spiel aus dem Namen – „PRAG“ aus
 * „Praxisverbund Medizintechnik AG“ ist kein Hinweis auf die Stadt.
 */
function erlaubtAus(def, data) {
  const out = Array.isArray(def.check?.allow) ? [...def.check.allow] : [];
  const seen = new Set();
  const walk = (x, key, depth) => {
    if (x == null || depth > 4 || seen.has(x)) return;
    if (typeof x === 'string') {
      if ((key === 'symbol' || key === 'sym') && /^[A-Z0-9]{2,6}$/.test(x)) out.push(x);
      for (const m of x.matchAll(/\(([A-Z][A-Z0-9]{1,5})\)|\b([A-Z][A-Z0-9]{1,5})-Aktie/g)) out.push(m[1] ?? m[2]);
      return;
    }
    if (typeof x !== 'object') return;
    seen.add(x);
    for (const [k, v] of Object.entries(x)) walk(v, k, depth + 1);
  };
  try { walk(data, '', 0); } catch { /* nur Komfort */ }
  return out.length ? [...new Set(out)] : def.check?.allow;
}
/** Wörtlich zitierte Texte aus den Daten (def.check.zitat(daten) liefert eine Liste), für die Wortprüfung ausgeblendet */
function zitatOf(def, data) {
  if (typeof def.check?.zitat !== 'function') return null;
  try { const z = def.check.zitat(data ?? {}); return Array.isArray(z) ? z.filter((x) => typeof x === 'string') : null; } catch { return null; }
}
/** Zahlen der Fakten als Text für die Zahlenprüfung */
const zahlenAus = (f) => (f && Object.keys(f).length ? JSON.stringify(f).replace(/\./g, ',') + JSON.stringify(f) : '');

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
/**
 * Daten eines Zwecks so anreichern, wie offRender es tut: Zeitreihen aus dem Spielstand (def.reihen), wenn die Daten keine
 * mitbringen, und Kontext kx für Zwecke mit Kontext. Für Aufrufer, die die Daten selbst weitergeben (Lern- und
 * Schattenmodus der Werkstatt, deterministische Berichte ohne Gedächtnis). Optionen: kx (Kontext mischen), ctx (wie offRender).
 */
export function offDaten(g, id, data, { kx = true, ctx = {} } = {}) {
  if (!data || typeof data !== 'object') return data;
  const def = REGISTRY.get(id)?.def;
  if (g && def?.reihen && !data.reihen) {
    try { const r = def.reihen(g, data); if (r && Object.keys(r).length) data = { ...data, reihen: r }; } catch { /* ohne Reihen */ }
  }
  if (kx && KONTEXT_ZWECKE[id] && data.kx === undefined) {
    let k = null;
    const c = { day: g?.day, now: g?.clock?.now?.() ?? undefined, tz: g?.cfg?.timezone, ...ctx };
    try { k = kontextFuer(g, g?.offtext?.kontext ?? null, id, data, c); } catch (e) { console.warn('[offtext/kontext]', id, e.message); }
    if (k) data = { ...data, kx: k };
  }
  return data;
}

/** Text über g.offtext (falls vorhanden) – sonst über die gemeinsame Instanz */
export function offRender(g, id, data, ctx = {}) {
  try {
    const ot = g?.offtext ?? shared;
    const c = { day: g?.day, now: g?.clock?.now?.() ?? undefined, tz: g?.cfg?.timezone, ...ctx };
    // Spieler-Id: ctx.player (Gedächtnis je Spieler) und ctx.spieler (Kontext, persönlicher Bezug) meinen dasselbe
    const pid = ctx.player ?? ctx.spieler;
    if (pid != null) { c.player = pid; c.spieler = pid; }
    // Datenanreicherung: Zeitreihen aus dem Spielstand (Kurse, Indizes, Konjunktur), wenn der Zweck sie anfordert, und
    // Kontext (kontext.js) – nur für Zwecke mit Kontext und nur, wenn die Daten keinen mitbringen
    data = offDaten(g, id, data, { ctx: c });
    return ot.render(id, data, c);
  } catch (e) {
    console.warn('[offtext]', id, e.message);
    return null;
  }
}
export { feinschliff, de };
