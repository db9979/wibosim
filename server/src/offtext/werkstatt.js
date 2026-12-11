// Text-Werkstatt der Offline-Texte: zusätzliche Bausteine (eigene der Spielleitung, gelernte aus Modelltexten),
// Bewertungen je Variante, abgeschaltete Varianten, Schattenmodus und Auswertung der echten Texte.
//
// Alles, was die Spielleitung hier ändert, liegt NICHT im Repo-Korpus, sondern im Spielstand (Meta-Eintrag „offwerk“)
// und lässt sich als JSON exportieren und wieder einlesen – gute Varianten können so später in den Korpus wandern.
//
// Haken in die Textmaschine (index.js, OffText.werk bzw. setWerk):
//   rules(id, name, base)  freigegebene Bausteine als weitere Alternativen der Regel (am Ende angehängt, Index stabil)
//   tune(stelle, i)        Gewichtsfaktor: abgeschaltet → 0, schlecht bewertet → bis 0,3, gut bewertet → bis 1,6
//   anhang(id, def)        Zwecke ohne eigene Stelle <lernbar> bekommen freigegebene Lern-Bausteine als Schlusssatz
//   observe(…)             Spur der gewählten Alternativen (für Bewertungen) und Auswertung der Texte
// Haken ins Sprachmodell (llmhub.js): offCtx(purpose) liefert die Daten des passenden Offline-Texts, onText(…) bekommt
// jeden geprüften Modelltext (Lernen, Schattenmodus, Auswertung).
import { Worker } from 'node:worker_threads';
import { REGISTRY, llmPurposeOf, OffText, offDaten } from './index.js';
import { AREAS, SHARED } from './corpus/index.js';
import { Session, compile, rng, fnv, norm } from './engine.js';
import { feinschliff, saetze } from './de.js';
import { textIssue } from './check.js';
import { extract, bausteinKey } from './lernen.js';
import { FORBID as FORBID_C } from './corpus/c-spieler/forbid.js';
import { eroeffnung } from './messung.js';

export const LIMITS = {
  kand: 800, kandProZweck: 40, eigen: 400, eigenProZweck: 60, aus: 2000, votes: 6000, voters: 3000, spuren: 6000,
  proben: 8, probenZwecke: 80, evalTage: 7, evalHash: 80, evalOpen: 20, textLen: 600, rateMax: 20, rateMs: 3_600_000, byText: 600,
};
/** Gewicht einer Admin-Stimme gegenüber einer Spielerstimme */
export const ADMIN_VOTE = 3;
const REGEL_RE = /^[\p{L}\d_]{1,40}$/u;
const clip = (s, n) => (s == null ? null : String(s).slice(0, n));
const h36 = (s) => fnv(s).toString(36);
/** Schlüssel eines Texts für die Paarung Vorlage und Offline-Daten: Leerraum vereinheitlicht, Hash statt Volltext */
const textKey = (t) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length >= 12 ? `${s.length}:${h36(s)}` : null; };

/** Faktor aus Stimmen: nie 0 (abschalten nur von Hand), schlecht bis 0,3, gut bis 1,6 */
export function voteFactor(up = 0, down = 0) {
  return Math.max(0.3, Math.min(1.6, (up + 3) / (down + 3)));
}

/** Enthält der Korpus des Zwecks eine eigene Stelle <lernbar>? (dann kein Anhang) */
const lernbarCache = new WeakMap();
function usesLernbar(def) {
  let r = lernbarCache.get(def);
  if (r == null) {
    let n = 0;
    const scan = (x) => {
      if (++n > 5000 || r) return;
      if (typeof x === 'string') { if (x.includes('<lernbar>')) r = true; return; }
      if (Array.isArray(x)) { x.forEach(scan); return; }
      if (x && typeof x === 'object') for (const k of Object.keys(x)) scan(x[k]);
    };
    r = false;
    scan(def.rules ?? {});
    lernbarCache.set(def, r);
  }
  return r;
}

/** Regeltext (für Vorschau und Anzeige) einer Alternative */
function altText(a) {
  if (typeof a === 'string') return a;
  if (Array.isArray(a)) return `[${a.length} Unteralternativen]`;
  if (a && typeof a === 'object') return Array.isArray(a.t) ? `[${a.t.length} Unteralternativen]` : String(a.t ?? '');
  return '';
}

export class Werkstatt {
  /**
   * @param {object} sv gespeicherter Stand (snapshot)
   * @param {{cfg?: () => object, day?: () => number}} o cfg liefert settings.news (offShadow, offLearn, offRatePlayers)
   */
  constructor(sv = null, { cfg = () => ({}), day = () => 0 } = {}) {
    this.cfg = cfg;
    this.day = day;
    this.kand = Array.isArray(sv?.kand) ? sv.kand.slice(0, LIMITS.kand) : [];          // Lern-Vorschläge
    this.eigen = Array.isArray(sv?.eigen) ? sv.eigen.slice(0, LIMITS.eigen) : [];       // freigegebene und eigene Bausteine
    this.aus = new Map(Object.entries(sv?.aus ?? {}));                                   // Stelle#i → abgeschaltet seit
    this.votes = new Map(Object.entries(sv?.votes ?? {}));                               // Stelle#i → [hoch, runter]
    this.voters = new Set(Array.isArray(sv?.voters) ? sv.voters : []);                   // „Spieler|Texthash“
    this.proben = sv?.proben && typeof sv.proben === 'object' ? sv.proben : {};          // Schattenmodus: Zweck → Paare
    this.eval = sv?.eval && typeof sv.eval === 'object' ? sv.eval : {};                  // Auswertung je Zweck und Tag
    this.lern = sv?.lern && typeof sv.lern === 'object' ? sv.lern : {};                  // Zweck → [übernommen, verworfen]
    this.vr = sv?.vr ?? null;                                                            // letzte Varianz-Messung
    // nur im Speicher
    this.spuren = new Map();      // Texthash bzw. Satzhash → {h, z, k}
    this.last = new Map();        // Modell-Zweck → {id, data, v, at} (letzter Offline-Text, für offCtx)
    this.lastData = new Map();    // Offline-Zweck → {data, v, at}
    this.byText = new Map();      // Offline-Text (Leerraum vereinheitlicht) → {id, data, v, at}: Paarung über die Vorlage einer Anfrage
    this.rate = new Map();        // Spieler → Zeitpunkte der Bewertungen
    this.override = null;         // Vorschau: {id, regel, t}
    this.job = null;              // laufende Varianz-Messung
    this.g = null;
    this.dirty = false;
    this.#index();
  }

  snapshot() {
    return {
      v: 1, kand: this.kand, eigen: this.eigen, aus: Object.fromEntries(this.aus), votes: Object.fromEntries(this.votes),
      voters: [...this.voters], proben: this.proben, eval: this.eval, lern: this.lern, vr: this.vr,
    };
  }
  /** Was der Varianz-Worker braucht, um mit denselben Bausteinen zu messen */
  layerState() { return { eigen: this.eigen, aus: Object.fromEntries(this.aus), votes: Object.fromEntries(this.votes) }; }

  /** An ein Spiel hängen: Haken in Offline-Textmaschine und Sprachmodell */
  attach(g) {
    this.g = g;
    if (g.offtext) g.offtext.werk = this;
    if (g.llm) {
      g.llm.offCtx = (purpose) => this.offCtx(purpose);
      g.llm.offByText = (text) => this.offFor(text);
      g.llm.onText = (purpose, text, info) => this.onText(purpose, text, info);
    }
    return this;
  }
  #touch() { this.dirty = true; if (this.g) this.g.metaDirty = true; }

  // ---------------------------------------------------------------- Haken der Textmaschine
  #index() {
    this.extra = new Map();
    for (const e of this.eigen) {
      if (e.st === 'aus') continue;
      const k = `${e.z}\u0001${e.r}`;
      if (!this.extra.has(k)) this.extra.set(k, []);
      this.extra.get(k).push({ t: e.t, w: Number(e.w) > 0 ? Number(e.w) : 1 });
    }
  }
  rules(id, name, base) {
    const o = this.override;
    if (o && o.id === id && o.regel === name) return [o.t];
    const ex = this.extra.get(`${id}\u0001${name}`);
    if (!ex) return base;
    const b = base == null ? [] : Array.isArray(base) ? base : [base];
    if (name === 'lernbar' && b.length === 1 && b[0] === '') return ex;
    return [...b, ...ex];
  }
  tune(site, i) {
    const k = `${site}#${i}`;
    if (this.aus.has(k)) return 0;
    const v = this.votes.get(k);
    return v ? voteFactor(v[0], v[1]) : 1;
  }
  anhang(id, def) {
    const o = this.override;
    if (o && o.id === id && o.regel === 'lernbar') return usesLernbar(def) ? 0 : 100;
    return this.extra.has(`${id}\u0001lernbar`) && !usesLernbar(def) ? 35 : 0;
  }
  observe(e) {
    const day = Number.isFinite(e.ctx?.day) ? e.ctx.day : this.day();
    if (e.fail) { if (!e.ctx?.still) this.#evalNote(`off:${e.id}`, day, { fail: 1 }); return; }
    this.lastV = e.v;
    if (!this.override) this.#spur(e.out.text, e.id, e.out.spur ?? []);
    if (e.ctx?.still) return;
    const now = Date.now();
    this.last.set(llmPurposeOf(e.id), { id: e.id, data: e.data, v: e.v, at: now });
    this.lastData.set(e.id, { data: e.data, v: e.v, at: now });
    const tk = textKey(e.out.text);
    if (tk) {
      this.byText.delete(tk);
      this.byText.set(tk, { id: e.id, data: e.data, v: e.v, at: now });
      while (this.byText.size > LIMITS.byText) this.byText.delete(this.byText.keys().next().value);
    }
    this.#evalText(`off:${e.id}`, e.out.text, day);
  }

  // ---------------------------------------------------------------- Haken des Sprachmodells
  /** Daten des zuletzt erzeugten Offline-Texts zu einem Modell-Zweck (nur, wenn er gerade eben entstand) */
  offCtx(purpose) {
    const x = this.last.get(purpose);
    return x && Date.now() - x.at <= 3000 ? { id: x.id, data: x.data, v: x.v } : null;
  }
  /**
   * Daten des Offline-Texts, der als Vorlage einer Anfrage dient (askText o.template): passt auch, wenn die Anfrage erst
   * später aus einer Warteschlange läuft oder der Text aus einem Zwischenspeicher kommt
   */
  offFor(text) {
    const x = this.byText.get(textKey(text));
    return x ? { id: x.id, data: x.data, v: x.v } : null;
  }
  /** Geprüfter Modelltext: Auswertung, Schattenmodus, Lernen */
  onText(purpose, text, info = {}) {
    const day = this.day();
    const c = this.cfg() ?? {};
    this.#evalText(`ki:${purpose}`, text, day, true);
    if (c.offShadow) this.#shadow(purpose, text, info.off ?? null, day);
    if (c.offLearn !== false && info.off?.id && REGISTRY.has(info.off.id)) this.learn(info.off.id, text, info.off.v ?? info.off.data ?? {});
  }

  // ---------------------------------------------------------------- Lernen
  /** Modelltext in Vorschläge zerlegen und ablegen; liefert das Ergebnis von extract() */
  learn(id, text, v) {
    const reg = REGISTRY.get(id);
    if (!reg) return null;
    const r = extract(text, v, { forbid: reg.def.check?.forbid ?? [] });
    const st = (this.lern[id] ??= [0, 0]);
    st[0] += r.saetze.length; st[1] += r.verworfen.length;
    const add = (t, b, regel) => {
      const key = bausteinKey(t);
      if (!key || this.eigen.some((e) => e.z === id && bausteinKey(e.t) === key)) return;
      const k = this.kand.find((x) => x.z === id && x.key === key);
      if (k) { k.n++; k.at = Date.now(); return; }
      this.kand.push({ id: h36(`${id}|${key}`), z: id, r: regel, t, b: clip(b, 320), key, at: Date.now(), d: this.day(), n: 1, st: 'neu' });
      this.#trimKand(id);
    };
    for (const x of r.saetze) add(x.t, x.b, 'lernbar');
    if (r.ganz && r.ganz.length <= LIMITS.textLen) add(r.ganz, text, 'text');
    this.#touch();
    return r;
  }
  #trimKand(id) {
    const open = this.kand.filter((x) => x.z === id && x.st === 'neu');
    if (open.length > LIMITS.kandProZweck) {
      // die seltensten und ältesten fliegen zuerst
      const drop = open.sort((a, b) => a.n - b.n || a.at - b.at)[0];
      this.kand.splice(this.kand.indexOf(drop), 1);
    }
    while (this.kand.length > LIMITS.kand) {
      const i = this.kand.findIndex((x) => x.st !== 'neu');
      this.kand.splice(i >= 0 ? i : 0, 1);
    }
  }

  // ---------------------------------------------------------------- Bausteine prüfen, freigeben, abschalten
  /** Regeln des Zwecks (für Gültigkeit der Regelnamen und die Vorschau) */
  #ruleFn(id) {
    const { def, area } = REGISTRY.get(id);
    return (name) => this.rules(id, name, def.rules?.[name] ?? area.regeln?.[name] ?? SHARED[name] ?? (name === 'lernbar' ? [''] : undefined));
  }
  /** Eingaben eines Bausteins prüfen (Zweck, Regel, Syntax, Länge) – wirft mit deutscher Meldung */
  validate({ zweck, regel, t, w }) {
    const id = String(zweck ?? '');
    const reg = REGISTRY.get(id);
    if (!reg) throw new Error('Unbekannter Zweck');
    const r = String(regel ?? 'text');
    if (!REGEL_RE.test(r)) throw new Error('Ungültiger Regelname');
    if (r !== 'text' && r !== 'lernbar' && !Object.hasOwn(reg.def.rules ?? {}, r) && !Object.hasOwn(reg.area.regeln ?? {}, r)) throw new Error(`Regel „${r}“ gibt es in diesem Zweck nicht`);
    const src = String(t ?? '').trim();
    if (!src) throw new Error('Text fehlt');
    if (src.length > LIMITS.textLen) throw new Error(`Text zu lang (höchstens ${LIMITS.textLen} Zeichen)`);
    if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(src)) throw new Error('Steuerzeichen im Text');
    try { compile(src, `werkstatt/${id}`); } catch (e) { throw new Error(`Syntaxfehler: ${String(e.message).replace(/^offtext: /, '').slice(0, 160)}`); }
    const wt = w == null || w === '' ? 1 : Number(w);
    if (!Number.isFinite(wt) || wt < 0.1 || wt > 5) throw new Error('Gewicht muss zwischen 0,1 und 5 liegen');
    return { id, reg, r, src, w: Math.round(wt * 100) / 100 };
  }
  /** Variablen eines Zwecks mit aktuellen Daten (letzter echter Text, sonst Beispieldaten) */
  #varsOf(id) {
    const ld = this.lastData.get(id);
    if (ld?.v) return { v: ld.v, data: ld.data, quelle: 'aktuell' };
    const { def } = REGISTRY.get(id);
    let data = {};
    try { data = def.beispiel ? def.beispiel(0) : {}; } catch { data = {}; }
    this.lastV = null;
    const ot = this.g?.offtext ?? new OffText();
    try { ot.render(id, data, { memo: false, still: true, seed: 'werkstatt-vars' }); } catch { /* egal */ }
    return { v: this.lastV ?? data, data, quelle: 'beispiel' };
  }
  /** Baustein allein rendern und prüfen (Prüfung des Zwecks wie jeder Offline-Text, dazu immer das Beratungsverbot): [{text, pruefung}] */
  probe(id, src, n = 3, v = null) {
    const reg = REGISTRY.get(id);
    const vars = v ?? this.#varsOf(id).v;
    const rules = this.#ruleFn(id);
    const out = [];
    for (let i = 0; i < n; i++) {
      let text = '', pruefung = null;
      try {
        const s = new Session({ rules, v: { ...vars }, rand: rng(fnv(`${id}|probe|${i}|${src}`)), where: `${id}/werkstatt` });
        text = feinschliff(s.seq(compile(src, `werkstatt/${id}`)));
        const facts = reg.def.check?.facts === false || !reg.def.check?.facts ? null : (() => { try { return reg.def.check.facts(this.lastData.get(id)?.data ?? {}, vars); } catch { return null; } })();
        pruefung = textIssue(text, { forbid: [...FORBID_C, ...(reg.def.check?.forbid ?? [])], real: reg.def.check?.real, allow: reg.def.check?.allow, noDigits: reg.def.check?.noDigits, facts });
      } catch (e) { pruefung = `Regelfehler: ${String(e.message).slice(0, 120)}`; }
      out.push({ text: clip(text, 1200), pruefung });
    }
    return out;
  }
  /** Eigene Variante anlegen (geprüft) */
  addVariant(input, von = 'admin') {
    const { id, r, src, w } = this.validate(input);
    if (this.eigen.length >= LIMITS.eigen) throw new Error('Zu viele eigene Bausteine – bitte erst aufräumen');
    if (this.eigen.filter((e) => e.z === id).length >= LIMITS.eigenProZweck) throw new Error('Zu viele eigene Bausteine für diesen Zweck');
    const key = bausteinKey(src);
    if (this.eigen.some((e) => e.z === id && e.r === r && bausteinKey(e.t) === key)) throw new Error('Diesen Baustein gibt es schon');
    const pr = this.probe(id, src, 3);
    if (!pr.some((x) => !x.pruefung)) throw new Error(`Baustein besteht die Prüfung nicht: ${pr[0]?.pruefung ?? 'unbekannt'}`);
    const e = { id: h36(`${id}|${r}|${key}|${Date.now()}`), z: id, r, t: src, w, quelle: input.quelle === 'gelernt' ? 'gelernt' : 'admin', von: clip(von, 40), at: Date.now() };
    this.eigen.push(e);
    this.#index();
    this.#touch();
    return e;
  }
  removeVariant(vid) {
    const i = this.eigen.findIndex((e) => e.id === vid);
    if (i < 0) throw new Error('Baustein nicht gefunden');
    const [e] = this.eigen.splice(i, 1);
    this.#index();
    this.#touch();
    return e;
  }
  /** Lern-Vorschlag freigeben (optional mit geändertem Text/Regel) oder verwerfen */
  decide(kid, { aktion, regel, t } = {}, von = 'admin') {
    const k = this.kand.find((x) => x.id === kid);
    if (!k) throw new Error('Vorschlag nicht gefunden');
    if (k.st !== 'neu') throw new Error('Über diesen Vorschlag wurde schon entschieden');
    if (aktion === 'weg') { k.st = 'weg'; k.at = Date.now(); this.#touch(); return { kand: k }; }
    if (aktion !== 'frei') throw new Error('Unbekannte Aktion');
    const e = this.addVariant({ zweck: k.z, regel: regel ?? k.r, t: t ?? k.t, quelle: 'gelernt' }, von);
    k.st = 'frei'; k.at = Date.now();
    this.#touch();
    return { kand: k, eigen: e };
  }
  /** Variante (Stelle#Index) ab- oder wieder einschalten */
  setAus(key, aus) {
    const k = String(key ?? '');
    const id = k.split('/')[0];
    if (!REGISTRY.has(id) || k.length > 200 || !/#\d{1,4}$/.test(k)) throw new Error('Ungültige Variante');
    if (aus) {
      if (!this.aus.has(k) && this.aus.size >= LIMITS.aus) throw new Error('Zu viele abgeschaltete Varianten');
      this.aus.set(k, Date.now());
    } else this.aus.delete(k);
    this.#touch();
    return { key: k, aus: this.aus.has(k) };
  }

  // ---------------------------------------------------------------- Bewertungen
  #spur(text, id, keys) {
    const n = norm(text);
    if (n.length < 12) return;
    const h = h36(n);
    const e = { h, z: id, k: [...new Set(keys.filter((k) => !k.includes('/$')))].slice(0, 80) };
    this.spuren.set(h, e);
    for (const s of saetze(text).slice(0, 6)) { const sn = norm(s); if (sn.length >= 24) this.spuren.set(h36(sn), e); }
    while (this.spuren.size > LIMITS.spuren) this.spuren.delete(this.spuren.keys().next().value);
  }
  /** Spur zu einem angezeigten Text (ganzer Text oder einer seiner Sätze) */
  findSpur(text) {
    const t = String(text ?? '').slice(0, 4000);
    const n = norm(t);
    const hit = this.spuren.get(h36(n));
    if (hit) return hit;
    for (const s of saetze(t)) { const sn = norm(s); if (sn.length >= 24) { const x = this.spuren.get(h36(sn)); if (x) return x; } }
    return null;
  }
  /**
   * Daumen hoch/runter für einen Offline-Text. Eine Stimme je Text und Person, Spieler mit Ratenbegrenzung.
   * Wirkt auf alle Varianten der Spur des Textes. Wirft mit deutscher Meldung.
   */
  vote({ pid, text, gut, admin = false }) {
    if (!pid) throw new Error('Nicht angemeldet');
    if (typeof gut !== 'boolean') throw new Error('Bewertung fehlt');
    if (!admin) {
      const now = Date.now();
      const r = (this.rate.get(pid) ?? []).filter((x) => now - x < LIMITS.rateMs);
      if (r.length >= LIMITS.rateMax) throw new Error('Zu viele Bewertungen – bitte später wieder');
      r.push(now);
      this.rate.set(pid, r);
      if (this.rate.size > 5000) this.rate.delete(this.rate.keys().next().value);
    }
    const sp = this.findSpur(text);
    if (!sp) throw new Error('Dieser Text lässt sich nicht (mehr) bewerten');
    const vk = `${pid}|${sp.h}`;
    if (this.voters.has(vk)) throw new Error('Diesen Text hast du schon bewertet');
    this.voters.add(vk);
    while (this.voters.size > LIMITS.voters) this.voters.delete(this.voters.values().next().value);
    const wt = admin ? ADMIN_VOTE : 1;
    for (const k of sp.k) {
      const v = this.votes.get(k) ?? [0, 0];
      v[gut ? 0 : 1] += wt;
      this.votes.delete(k);
      this.votes.set(k, v);
    }
    while (this.votes.size > LIMITS.votes) this.votes.delete(this.votes.keys().next().value);
    this.#touch();
    return { ok: true, zweck: sp.z, varianten: sp.k.length };
  }

  // ---------------------------------------------------------------- Schattenmodus
  #shadow(purpose, text, off, day) {
    const ids = [...REGISTRY.keys()].filter((id) => llmPurposeOf(id) === purpose);
    let offText = null, grund = null;
    if (!off?.id) grund = ids.length ? 'keine Daten: zu dieser Anfrage entstand vorab kein Offline-Text' : 'kein Offline-Zweck für diese Funktion';
    else {
      try {
        // Daten wie im Spiel anreichern (Zeitreihen, Kontext), falls der Aufrufer sie roh übergibt (askText o.off)
        let data = off.data ?? {};
        try { data = offDaten(this.g ?? null, off.id, data, { ctx: { day } }) ?? data; } catch { /* roh */ }
        const r = (this.g?.offtext ?? new OffText()).render(off.id, data, { memo: false, still: true, seed: `schatten|${Date.now()}`, day });
        offText = r?.text ?? null;
        if (!r) grund = 'Offline-Text abgelehnt (kein Versuch bestand die Prüfung)';
      } catch (e) { grund = `Fehler: ${String(e.message).slice(0, 100)}`; }
    }
    const list = (this.proben[purpose] ??= []);
    list.unshift({ at: Date.now(), d: day, zweck: off?.id ?? null, ki: clip(text, 1500), off: clip(offText, 1500), grund });
    if (list.length > LIMITS.proben) list.length = LIMITS.proben;
    const keys = Object.keys(this.proben);
    if (keys.length > LIMITS.probenZwecke) {
      const old = keys.sort((a, b) => (this.proben[a][0]?.at ?? 0) - (this.proben[b][0]?.at ?? 0))[0];
      delete this.proben[old];
    }
    this.#touch();
  }

  // ---------------------------------------------------------------- Auswertung der echten Texte
  #evalNote(key, day, add) {
    const e = (this.eval[key] ??= { t: {}, h: [], o: [] });
    const d = String(Number.isFinite(day) ? day : 0);
    const row = (e.t[d] ??= [0, 0, 0, 0, 0, 0]);   // Texte, Sätze, neue Sätze, Eröffnung wiederholt, Prüffehler, Ausfall
    row[0] += add.n ?? 0; row[1] += add.s ?? 0; row[2] += add.neu ?? 0; row[3] += add.orep ?? 0; row[4] += add.issue ?? 0; row[5] += add.fail ?? 0;
    for (const k of Object.keys(e.t)) if (Number(k) <= Number(d) - LIMITS.evalTage || Number(k) > Number(d)) delete e.t[k];
    const keys = Object.keys(this.eval);
    if (keys.length > 400) delete this.eval[keys[0]];
    this.#touch();
    return e;
  }
  #evalText(key, text, day, check = false) {
    const ss = saetze(text).map(norm).filter((s) => s.length >= 12);
    const e = (this.eval[key] ??= { t: {}, h: [], o: [] });
    const seen = new Set(e.h);
    let neu = 0;
    for (const s of ss) { const h = h36(s); if (!seen.has(h)) { neu++; seen.add(h); } e.h.push(h); }
    if (e.h.length > LIMITS.evalHash) e.h.splice(0, e.h.length - LIMITS.evalHash);
    const op = h36(eroeffnung(text));
    const orep = e.o.includes(op) ? 1 : 0;
    e.o.push(op);
    if (e.o.length > LIMITS.evalOpen) e.o.splice(0, e.o.length - LIMITS.evalOpen);
    let issue = 0;
    if (check) { try { issue = textIssue(text, {}) ? 1 : 0; } catch { issue = 0; } }
    this.#evalNote(key, day, { n: 1, s: ss.length, neu, orep, issue });
  }
  /**
   * Auswertung der echten Texte der letzten Tage je Zweck (Modell und offline): Varianz (neue Sätze), Wiederholung der
   * Satzanfänge, Prüffehler, Ausfälle (Offline-Text abgelehnt → feste Vorlage als Notfall), Funktionen ohne Offline-Text.
   */
  report(tage = LIMITS.evalTage) {
    const days = Math.max(1, Math.min(LIMITS.evalTage, Math.round(Number(tage) || LIMITS.evalTage)));
    const today = this.day();
    const rows = [];
    for (const [key, e] of Object.entries(this.eval)) {
      const [art, ...rest] = key.split(':');
      const zweck = rest.join(':');
      const sum = [0, 0, 0, 0, 0, 0];
      for (const [d, r] of Object.entries(e.t ?? {})) if (Number(d) > today - days) r.forEach((x, i) => { sum[i] += x; });
      if (!sum[0] && !sum[5]) continue;
      rows.push({
        art: art === 'ki' ? 'sprachmodell' : 'offline', zweck, ki: art === 'ki' ? zweck : llmPurposeOf(zweck), texte: sum[0], saetze: sum[1],
        neueSaetze: sum[1] ? Math.round((sum[2] / sum[1]) * 1000) / 1000 : null, eroeffnungWdh: sum[0] ? Math.round((sum[3] / sum[0]) * 1000) / 1000 : null,
        pruefFehler: sum[4], ausfall: sum[5], vorlageNotfall: art === 'ki' ? null : sum[5],
      });
    }
    rows.sort((a, b) => a.art.localeCompare(b.art) || a.zweck.localeCompare(b.zweck));
    const mapped = new Set([...REGISTRY.keys()].map(llmPurposeOf));
    const hub = this.g?.llm;
    const ohneOffline = hub ? [...hub.purposes].filter(([name]) => !mapped.has(name)).map(([name, p]) => ({ zweck: name, label: p.label, rueckfall: p.fallback, ok: p.ok })) : [];
    const sum = (k, art) => rows.filter((r) => r.art === art).reduce((a, r) => a + (r[k] ?? 0), 0);
    return {
      tage: days, bisTag: today, modus: hub?.offline ? 'nur-offline' : 'mit-sprachmodell', schatten: !!this.cfg()?.offShadow,
      summen: { offlineTexte: sum('texte', 'offline'), modellTexte: sum('texte', 'sprachmodell'), vorlageNotfall: sum('ausfall', 'offline'), pruefFehlerModell: sum('pruefFehler', 'sprachmodell') },
      zwecke: rows, abgelehnt: rows.filter((r) => r.art === 'offline' && r.ausfall > 0).map((r) => ({ zweck: r.zweck, ausfall: r.ausfall })), ohneOffline,
    };
  }

  // ---------------------------------------------------------------- Ansichten
  overview() {
    const vr = new Map((this.vr?.rows ?? []).map((r) => [r.id, r]));
    const zwecke = [...REGISTRY.values()].map(({ id, def, areaKey }) => ({
      id, gebiet: areaKey, label: def.label ?? id, ki: llmPurposeOf(id),
      eigene: this.eigen.filter((e) => e.z === id).length, kandidaten: this.kand.filter((k) => k.z === id && k.st === 'neu').length,
      aus: [...this.aus.keys()].filter((k) => k.startsWith(`${id}/`)).length,
      bewertet: [...this.votes.keys()].filter((k) => k.startsWith(`${id}/`)).length,
      proben: (this.proben[llmPurposeOf(id)] ?? []).length, varianz: vr.get(id) ?? null,
    })).sort((a, b) => a.id.localeCompare(b.id));
    const c = this.cfg() ?? {};
    return {
      zwecke, varianz: { laeuft: !!this.job, fortschritt: this.job ? { fertig: this.job.done, gesamt: this.job.total } : null, at: this.vr?.at ?? null, beispiele: this.vr?.n ?? null },
      einstellungen: { schatten: !!c.offShadow, lernen: c.offLearn !== false, spieler: c.offRatePlayers !== false, nurOffline: !!c.llmOffline },
      summen: { eigene: this.eigen.length, kandidaten: this.kand.filter((k) => k.st === 'neu').length, aus: this.aus.size, bewertet: this.votes.size },
    };
  }
  /** Einzelansicht eines Zwecks: Regeln mit Varianten, eigene Bausteine, Vorschläge, Schattenpaare */
  detail(id) {
    const reg = REGISTRY.get(id);
    if (!reg) throw new Error('Unbekannter Zweck');
    const { def, area } = reg;
    const vote = (k) => this.votes.get(k) ?? [0, 0];
    const regeln = [];
    const names = [...new Set([...Object.keys(def.rules ?? {}), ...this.eigen.filter((e) => e.z === id).map((e) => e.r)])].slice(0, 80);
    const listed = new Set();
    for (const name of names) {
      const base = def.rules?.[name] ?? area.regeln?.[name] ?? SHARED[name] ?? (name === 'lernbar' ? [] : []);
      const b = Array.isArray(base) ? base : [base];
      const ex = this.eigen.filter((e) => e.z === id && e.r === name && e.st !== 'aus');
      const lern = name === 'lernbar' && b.length === 0;
      const vars = [...b.map((a) => ({ text: altText(a), eigen: null })), ...ex.map((e) => ({ text: e.t, eigen: { id: e.id, quelle: e.quelle } }))].slice(0, 80)
        .map((x, i) => {
          const key = `${id}/${name}#${i}`;
          listed.add(key);
          const [up, down] = vote(key);
          return { key, i, text: clip(x.text, 400), eigen: x.eigen, aus: this.aus.has(key), hoch: up, runter: down, faktor: this.aus.has(key) ? 0 : Math.round(voteFactor(up, down) * 100) / 100 };
        });
      regeln.push({ name, varianten: vars, lernbar: lern });
    }
    // bewertete oder abgeschaltete Stellen außerhalb der Regelliste (Alternativen im Satz […|…])
    const weitere = [...new Set([...this.votes.keys(), ...this.aus.keys()])].filter((k) => k.startsWith(`${id}/`) && !listed.has(k)).slice(0, 120)
      .map((k) => { const [up, down] = vote(k); return { key: k, hoch: up, runter: down, aus: this.aus.has(k), faktor: this.aus.has(k) ? 0 : Math.round(voteFactor(up, down) * 100) / 100 }; });
    return {
      id, label: def.label ?? id, gebiet: reg.areaKey, ki: llmPurposeOf(id), len: def.len ?? null, lernbarStelle: usesLernbar(def),
      regeln, weitere, eigene: this.eigen.filter((e) => e.z === id),
      kandidaten: this.kand.filter((k) => k.z === id).sort((a, b) => (a.st === 'neu' ? 0 : 1) - (b.st === 'neu' ? 0 : 1) || b.n - a.n).slice(0, 60).map(({ key, ...k }) => k),
      lernen: this.lern[id] ? { uebernommen: this.lern[id][0], verworfen: this.lern[id][1] } : null,
      proben: this.proben[llmPurposeOf(id)] ?? [], varianz: (this.vr?.rows ?? []).find((r) => r.id === id) ?? null,
      daten: this.lastData.has(id) ? 'aktuell' : 'beispiel',
    };
  }
  /**
   * Vorschau: n Texte mit den aktuellen Daten; mit t (und regel) zusätzlich der Baustein allein (geprüft) und ganze
   * Texte, in denen die Regel nur diesen Baustein hat. Nichts wird gespeichert.
   */
  preview(id, { n = 5, t = null, regel = 'text' } = {}) {
    if (!REGISTRY.has(id)) throw new Error('Unbekannter Zweck');
    const cnt = Math.max(1, Math.min(10, Math.round(Number(n) || 5)));
    const ot = this.g?.offtext ?? new OffText();
    const { data, quelle } = this.#varsOf(id);
    const salt = Date.now().toString(36);
    let baustein = null;
    if (t != null && String(t).trim()) {
      const { r, src } = this.validate({ zweck: id, regel, t });
      baustein = { regel: r, proben: this.probe(id, src, Math.min(cnt, 5)) };
      this.override = { id, regel: r, t: src };
    }
    const texte = [];
    try {
      for (let i = 0; i < cnt; i++) {
        const out = ot.render(id, data ?? {}, { memo: false, still: true, seed: `vorschau|${salt}|${i}`, day: this.day() });
        texte.push(out ? { text: out.text, titel: out.title ?? null } : { text: null, fehler: 'kein Text bestand die Prüfung' });
      }
    } finally { this.override = null; }
    return { id, quelle, texte, baustein };
  }

  // ---------------------------------------------------------------- Varianz (Worker)
  /** Varianz-Messung im Worker starten (ein Lauf gleichzeitig); Ergebnis landet in vr */
  startVarianz({ ids = null, n = 200 } = {}) {
    if (this.job) throw new Error('Es läuft schon eine Messung');
    const list = (Array.isArray(ids) && ids.length ? ids.map(String).filter((id) => REGISTRY.has(id)) : [...REGISTRY.keys()]).slice(0, 400);
    if (!list.length) throw new Error('Keine gültigen Zwecke');
    const cnt = Math.max(20, Math.min(500, Math.round(Number(n) || 200)));
    const job = this.job = { total: list.length, done: 0, rows: [] };
    const finish = (err) => {
      if (this.job !== job) return;
      this.job = null;
      const keep = new Map((this.vr?.rows ?? []).map((r) => [r.id, r]));
      for (const r of job.rows) keep.set(r.id, r);
      this.vr = { at: Date.now(), n: cnt, rows: [...keep.values()].slice(0, 400), fehler: err ? clip(err, 200) : null };
      this.#touch();
    };
    let w;
    try {
      w = new Worker(new URL('./werkstatt-worker.js', import.meta.url), { workerData: { ids: list, n: cnt, layer: this.layerState() } });
    } catch (e) { this.job = null; throw new Error(`Messung konnte nicht starten: ${e.message}`); }
    job.worker = w;
    w.unref();
    w.on('message', (m) => {
      if (m?.row) { job.rows.push(m.row); job.done++; }
      if (m?.done) finish(null);
    });
    w.on('error', (e) => finish(String(e?.message ?? e)));
    w.on('exit', () => finish(job.done < job.total ? 'Messung abgebrochen' : null));
    return { laeuft: true, gesamt: list.length };
  }
  /** Messung abwarten (Tests) */
  async waitVarianz(ms = 60_000) {
    const t0 = Date.now();
    while (this.job && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 50));
    return this.vr;
  }

  // ---------------------------------------------------------------- Export und Import
  exportData() {
    return {
      format: 'wibosim-offtext-werkstatt', formatVersion: 1, erstellt: new Date().toISOString(),
      bausteine: this.eigen.map(({ z, r, t, w, quelle, at }) => ({ zweck: z, regel: r, t, w, quelle, at })),
      aus: [...this.aus.keys()], bewertungen: Object.fromEntries(this.votes),
    };
  }
  /** Export wieder einlesen: ungültige Einträge werden übersprungen (mit Grund); ersetzen = vorher alles leeren */
  importData(x, { ersetzen = false, von = 'admin' } = {}) {
    if (!x || typeof x !== 'object' || x.format !== 'wibosim-offtext-werkstatt') throw new Error('Keine Werkstatt-Datei (format fehlt)');
    const bs = Array.isArray(x.bausteine) ? x.bausteine : [];
    if (bs.length > LIMITS.eigen) throw new Error(`Zu viele Bausteine (höchstens ${LIMITS.eigen})`);
    const aus = Array.isArray(x.aus) ? x.aus : [];
    if (aus.length > LIMITS.aus) throw new Error('Zu viele abgeschaltete Varianten');
    const old = { eigen: this.eigen, aus: this.aus, votes: this.votes };
    if (ersetzen) { this.eigen = []; this.aus = new Map(); this.votes = new Map(); this.#index(); }
    const res = { neu: 0, uebersprungen: 0, fehler: [] };
    try {
      for (const b of bs) {
        try { this.addVariant({ zweck: b?.zweck, regel: b?.regel, t: b?.t, w: b?.w, quelle: b?.quelle === 'gelernt' ? 'gelernt' : 'admin' }, von); res.neu++; }
        catch (e) { res.uebersprungen++; if (res.fehler.length < 10) res.fehler.push(`${String(b?.zweck ?? '?').slice(0, 40)}: ${e.message}`); }
      }
      for (const k of aus) { try { this.setAus(k, true); } catch { res.uebersprungen++; } }
      for (const [k, v] of Object.entries(x.bewertungen ?? {}).slice(0, LIMITS.votes)) {
        if (!REGISTRY.has(String(k).split('/')[0]) || !/#\d{1,4}$/.test(k) || !Array.isArray(v)) continue;
        const up = Math.max(0, Math.min(1e5, Number(v[0]) || 0)), down = Math.max(0, Math.min(1e5, Number(v[1]) || 0));
        this.votes.set(k, [up, down]);
      }
    } catch (e) {
      Object.assign(this, old);
      this.#index();
      throw e;
    }
    this.#index();
    this.#touch();
    return res;
  }

  /** Diagnose-Abschnitt: Zählungen, Auswertung, Schattenpaare (gekürzt) */
  diag() {
    return {
      bausteine: this.eigen.length, gelernt: this.eigen.filter((e) => e.quelle === 'gelernt').length, vorschlaege: this.kand.filter((k) => k.st === 'neu').length,
      verworfen: this.kand.filter((k) => k.st === 'weg').length, abgeschaltet: this.aus.size, bewerteteVarianten: this.votes.size,
      schlechtBewertet: [...this.votes].filter(([, v]) => voteFactor(v[0], v[1]) < 0.7).length,
      lernen: Object.entries(this.lern).map(([zweck, [ok, weg]]) => ({ zweck, uebernommen: ok, verworfen: weg })).slice(0, 200),
      auswertung: this.report(),
      schatten: Object.entries(this.proben).map(([zweck, l]) => ({ zweck, paare: l.length, ohneOffline: l.filter((p) => !p.off).length, letztes: l[0] ? { ki: clip(l[0].ki, 300), off: clip(l[0].off, 300), grund: l[0].grund } : null })),
      varianz: this.vr ? { at: this.vr.at, beispiele: this.vr.n, zwecke: this.vr.rows.length, unterZiel: this.vr.rows.filter((r) => r.distinct < 0.9).map((r) => r.id).slice(0, 60) } : null,
    };
  }
}
