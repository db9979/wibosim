// Satzbau der Wiborien-Fassung (wibonews.js): aus einem Fall {sub, dir, dom, rc …} und den Satzbausteinen entstehen eine
// Schlagzeile und ein kurzer Meldungstext (zwei bis drei Sätze). Deterministisch: Zufall nur aus der Originalschlagzeile;
// das Gedächtnis (memory.js) bestraft Schlagzeilen und Bausteine der letzten Tage, sodass sich nichts wiederholt.
//
// Schlagzeilenformen: A Kern · B „Kern: Folge“ · C „Kern – Folge“ · D „Folge: Kern“ · E Frage · F „Stimme: Aussage“ ·
// G „Fortsetzung: Kern“ (Folgemeldung). Meldungstext: Satz 1 was passiert ist (allgemein), Satz 2 was das für Wiborien
// bedeutet, Satz 3 betroffene Werte (oder bei Folgemeldungen der Hinweis auf die Fortsetzung).
import { liveClaim } from './closed.js';
import { SUBS } from './themen.js';
import { BRANCHEN } from './bausteine-branchen.js';
import { EREIGNISSE, WETTER, POLITIK, MAERKTE } from './bausteine-ereignisse.js';
import { MAKRO } from './bausteine-makro.js';
import { FOLGE, WERTE, SPRECHER, AUSSAGE, FORT, LAGE, LAGE_WORT, LAGE_TEXT, LAGE_DAT, BRANCHE_ALLG, STIMMUNG } from './bausteine-rahmen.js';
import { FIRM_SHORT, BRANCHE, ORT } from './names.js';
import { headKey, hashKey } from './memory.js';

export const HEAD_MAX = 110;
export const HEAD_MIN = 20;

/** {in} je Ortsklasse */
export const IN = { heim: 'in Wiborien', nachbar: 'in den Nachbarländern', uebersee: 'in Übersee', fernost: 'in Fernost', welt: 'weltweit', raum: 'im Währungsraum' };

/** Handelnde einer Branche ohne eigenes Unterthema (Firmenname der echten Welt nur mit Branche) */
const AKT_SEK = {
  industry: ['Industriekonzern', 'm', 'Industriekonzerne'], tech: ['Technologiekonzern', 'm', 'Technologiekonzerne'], energy: ['Energiekonzern', 'm', 'Energiekonzerne'],
  auto: ['Autobauer', 'm', 'Autobauer'], banks: ['Geldhaus', 'n', 'Geldhäuser'], pharma: ['Pharmakonzern', 'm', 'Pharmakonzerne'], consumer: ['Handelskonzern', 'm', 'Handelskonzerne'],
  defense: ['Rüstungskonzern', 'm', 'Rüstungskonzerne'], realestate: ['Immobilienkonzern', 'm', 'Immobilienkonzerne'], utilities: ['Energieversorger', 'm', 'Energieversorger'],
  telecom: ['Netzbetreiber', 'm', 'Netzbetreiber'], logistics: ['Logistikkonzern', 'm', 'Logistikkonzerne'], media: ['Medienkonzern', 'm', 'Medienkonzerne'],
  materials: ['Chemiekonzern', 'm', 'Chemiekonzerne'], health: ['Klinikbetreiber', 'm', 'Klinikbetreiber'],
};
const AKT_NONE = ['Unternehmen', 'n', 'Unternehmen'];
/** Dativ Mehrzahl: „den Autobauern“, aber „den Unternehmen“, „den Fluggesellschaften“ */
export const datPl = (w) => (/[ns]$/.test(w) ? w : `${w}n`);
const cap1 = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Kontext der Platzhalter für einen Fall */
export function slots(c, firm = null, firmaBy = null) {
  const domS = SUBS[c.dom] ?? null;
  const subS = SUBS[c.sub] ?? null;
  const sek = c.sek ?? domS?.sek ?? subS?.sek ?? c.sector ?? null;
  const b = BRANCHE[sek] ?? null;
  const reg = domS?.reg ?? subS?.reg ?? b?.reg ?? 'wiborg';
  const o = ORT[reg] ?? ORT.wiborg;
  const [sg, gen, pl] = (subS?.art === 'ereignis' ? domS?.akteur : (subS?.akteur ?? domS?.akteur)) ?? AKT_SEK[sek] ?? AKT_NONE;
  const ein = { m: 'ein', f: 'eine', n: 'ein' }[gen];
  const gross = { m: 'großer', f: 'große', n: 'großes' }[gen];
  const einen = { m: 'einen großen', f: 'eine große', n: 'ein großes' }[gen];
  const beiEinem = { m: 'bei einem großen', f: 'bei einer großen', n: 'bei einem großen' }[gen];
  const dat = b?.dat ?? 'der Wirtschaft';
  const werte = domS?.werte ?? subS?.werte ?? b?.werte ?? 'heimische Werte';
  return {
    in: IN[c.rc] ?? 'im Ausland',
    wer: domS?.wer ?? subS?.wer ?? b?.wer ?? 'Firmen', werte, werteDat: datPl(werte), branche: b?.nom ?? 'die Wirtschaft', brancheAkk: b?.akk ?? b?.nom ?? 'die Wirtschaft', brancheDat: dat,
    inBranche: dat.startsWith('dem ') ? `im ${dat.slice(4)}` : `in ${dat}`,
    ort: o.haupt, ortAdj: o.adj, ortDat: o.dat,
    firma: firm ? FIRM_SHORT[firm] : '', firmaBy: firmaBy ?? {},
    akteur: sg, akteure: pl, akteurenDat: datPl(pl), einAkteur: `${ein} ${sg}`, einGrosser: `${ein} ${gross} ${sg}`, einenGrossen: `${einen} ${sg}`,
    beiEinem: `${beiEinem} ${sg}`, beiDen: `bei den ${datPl(pl)}`,
    l: c.lWort ?? 'Unruhe', lDat: LAGE_DAT[c.lWort] ?? 'der Unruhe',
  };
}

/** Platzhalter füllen; {Gross} = groß geschrieben. Unbekannte Platzhalter bleiben stehen (Prüfung findet sie). */
export function fill(tpl, ctx) {
  return String(tpl).replace(/\{(\w+)(?::(\w+))?\}/g, (m, k, arg) => {
    const lower = k.charAt(0).toLowerCase() + k.slice(1);
    if (arg) return lower === 'firma' && ctx.firmaBy?.[arg] ? FIRM_SHORT[ctx.firmaBy[arg]] : m;
    if (!(lower in ctx)) return m;
    return k !== lower ? cap1(ctx[lower]) : ctx[lower];
  }).replace(/\s+/g, ' ').replace(/\s+([,.:?])/g, '$1').trim();
}

// ---------------------------------------------------------------- Zufall (deterministisch)
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const pickIdx = (r, n) => Math.floor(r() * n) % n;

// ---------------------------------------------------------------- Bausteine je Fall
const WETTER_OF = { agrar: 'ernte', lebensmittel: 'ernte', tourismus: 'ernte', strom: 'energie', erneuerbare: 'energie', chemie: 'energie', schifffahrt: 'fluss', bahn: 'fluss' };
/** Bausteine {k, w, b, q, f, v, petrolia …} eines Falls oder null */
export function bankFor(c) {
  const S = SUBS[c.sub];
  if (!S) return null;
  const d = c.dir;
  if (c.sub === 'wetter') return WETTER[WETTER_OF[c.dom] ?? 'ernte']?.[d] ?? null;
  if (c.sub === 'usd') return MAERKTE.waehrung[d];
  if (S.art === 'branche') return BRANCHEN[c.sub]?.[d] ?? null;
  if (S.art === 'ereignis') return EREIGNISSE[c.sub]?.[d] ?? null;
  if (S.art === 'politik') return POLITIK[c.sub]?.[d] ?? null;
  if (S.art === 'markt') return (MAERKTE[c.sub] ?? MAKRO[c.sub])?.[d] ?? null;
  return MAKRO[c.sub]?.[d] ?? null;
}

// Wetter: Bausteine, die einer anderen Wetterlage angehören als die Originalschlagzeile, fallen weg
const WX = { hitze: /hitze|dürre|trocken|sonne|sommer/i, kaelte: /kälte|frost|eisig|eis |schnee|winter|mild/i, nass: /regen|hagel|unwetter|sturm|flut|nass/i, pegel: /niedrigwasser|pegel|flüsse|fluss/i };
function wxOf(s) { return Object.keys(WX).filter((k) => WX[k].test(s)); }
function wetterFilter(list, orig) {
  const want = wxOf(orig);
  const ok = list.filter((x) => { const h = wxOf(x); return !h.length || h.some((k) => want.includes(k)); });
  return ok.length ? ok : list.filter((x) => !wxOf(x).length);
}

// Bausteine mit Einzelheiten, die nur passen, wenn die Originalschlagzeile davon spricht (Personal, Börsengang, Datenleck …)
const NEEDS = [
  [/neue Spitze/, /nominier|nachfolge|ernenn|ernannt|neue[rn]? (?:chef|präsident)|wird (?:chef|präsident)|spitze|vorsitz|amtsantritt/i],
  [/Börsengang|an die Börse|Börsendebüt/, /börsengang|börsendebüt|ipo(?![\p{L}])|an die börse|aktienplatzierung/iu],
  [/Übernahme|übernimmt|Fusion|zusammenschließen|Branchenriese|neuer Riese|Bieterkampf|Megadeal|rücken zusammen|Finanzinvestor|Großfusion/, /übernahm|übernimmt|übernommen|übernehmen|fusion|zusammenschluss|kauf|deal|bieter|einstieg|steigt .{0,25} ein|verkauf|beteiligung/i],
  [/Konzernumbau|ordnet sich neu|Neuordnung|stellt sich .{0,30}neu auf/, /spalt|umbau|neu aufstell|trennt sich|neuordnung|verkauf/i],
  [/Werke dicht|Werke und streichen|Werksschließungen|schließen .{0,20}Werke/, /werk|schließ|standort|fabrik/i],
  [/Datenleck|Daten erbeutet/, /daten/i],
  [/Erpresser|Lösegeld/, /erpress|ransom|lösegeld/i],
  [/Kein Stellenabbau|Stellenstreichungen .{0,40}vom Tisch/, /kein|abgesagt|verzicht|vom tisch|gestoppt/i],
  [/[Nn]eues Werk|[Nn]eue Fabrik|baut .{0,20} neues Werk/, /werk|fabrik|ansiedlung/i],
  [/Rückruf|ruft .{0,30}zurück/, /rückruf|ruft .{0,40}zurück/i],
  [/Steuereinnahmen/, /steuer/i],
  [/Impfstoff/, /impf|vakzin/i],
  [/Abnehm/, /abnehm|adipositas|übergewicht|fettleib|ozempic|wegovy|semaglutid/i],
  [/Wettbewerbsbehörde|Kartellbehörde|Kartellwächter|untersagt/, /untersag|verbiet|verbot|kartell|wettbewerb|aufsicht|blockier/i],
  [/Produktion steht still|steht die Produktion|Hacker.{0,40}lahm|Hackerangriff legt|IT-Ausfall|Software lähmt/, /angriff|attacke|lahm|still|ausfall|erpress|hack|störung/i],
  [/Rücken .{0,40}zusammen/, /übernahm|übernimmt|übernommen|übernehmen|fusion|zusammenschluss|kauf|deal|bieter/i],
  [/in der Einigung|Einigung im Haushaltsstreit|haben sich die Regierungsparteien/, /einig|kompromiss|beschlossen|beschließt|sondervermögen|haushalt/i],
];

/**
 * Bausteinlisten eines Falls, gefiltert: f:/h: nach Ort, {firma} nur mit Firma, Wetterlage. Jede Liste als [{s, id}].
 */
export function partsFor(c, firm, orig = '', firmaBy = {}) {
  const home = c.rc === 'heim';
  const B = c.kind === 'lage' ? null : bankFor(c);
  const tag = c.sub ?? c.what ?? 'allg';
  const prep = (list, part) => (list ?? []).map((s, i) => ({ s, id: `${tag}|${c.dir}|${part}${i}` }))
    .filter((x) => !(x.s.startsWith('f:') && home) && !(x.s.startsWith('h:') && !home))
    .map((x) => ({ ...x, s: x.s.replace(/^[fh]:/, '') }))
    .filter((x) => firm || (!x.s.includes('{firma}') && !x.s.includes('{Firma}')))
    .filter((x) => [...x.s.matchAll(/\{firma:(\w+)\}/g)].every((m) => firmaBy[m[1]]))
    .filter((x) => NEEDS.every(([frag, need]) => !frag.test(x.s) || need.test(orig)));
  const wx = (l) => (c.sub === 'wetter' ? l.filter((x) => wetterFilter(l.map((y) => y.s), orig).includes(x.s)) : l);
  const stance = c.stance;
  const branchy = c.good != null && (c.sek || SUBS[c.dom]?.sek || SUBS[c.sub]?.sek || c.sector);
  if (!B) {
    // Rückfall: nur Branche oder nur Stimmung
    const R = c.sector && BRANCHE[c.sector] ? BRANCHE_ALLG[stance] : STIMMUNG[stance];
    return { k: prep(R.k, 'k'), w: prep(R.w, 'w'), b: prep(R.b, 'b'), q: [], f: prep(c.sector ? FOLGE[stance] : [], 'F'), v: prep(R.v ?? (c.sector ? WERTE[stance] : []), 'v'),
      s: prep(SPRECHER[c.sector] ?? SPRECHER.allgemein, 's'), a: prep([...AUSSAGE[stance], ...(c.sector ? AUSSAGE[`${stance}Branche`] : [])], 'a') };
  }
  let k = B.k, w = B.w;
  if (c.cue?.petrolia && B.petrolia) { k = B.petrolia; w = [...(B.petrolia_w ?? []), ...B.w]; }
  else if (c.cue?.union && B.union) { k = B.union; w = B.union_w ?? B.w; }
  const sek = c.sek ?? SUBS[c.dom]?.sek ?? SUBS[c.sub]?.sek ?? c.sector;
  return {
    k: wx(prep(k, 'k')), w: wx(prep(w, 'w')), b: wx(prep(B.b, 'b')), q: wx(prep(B.q, 'q')),
    f: [...prep(B.f, 'f'), ...(branchy ? prep(FOLGE[stance], 'F') : [])],
    v: B.v ? prep(B.v, 'v') : branchy ? prep(WERTE[stance], 'V') : [],
    s: prep(SPRECHER[c.sub] ?? SPRECHER[c.dom] ?? SPRECHER[sek] ?? SPRECHER.allgemein, 's'),
    a: prep([...AUSSAGE[stance], ...(branchy ? AUSSAGE[`${stance}Branche`] : [])], 'a'),
  };
}

// ---------------------------------------------------------------- Firmen
/** Spielfirmen, die zu einem Fall passen (Reihenfolge = Vorrang) */
export function firmsFor(c) {
  const out = [];
  const add = (l) => { for (const s of l ?? []) if (FIRM_SHORT[s] && !out.includes(s)) out.push(s); };
  add(SUBS[c.dom]?.firmen);
  add(SUBS[c.sub]?.firmen);
  if (!out.length) add(BRANCHE[c.sek ?? SUBS[c.dom]?.sek ?? SUBS[c.sub]?.sek ?? c.sector]?.firmen);
  return out;
}

// Inhaltswörter zweier Teile einer Schlagzeile dürfen sich nicht wiederholen („Anleger …: Anleger …“, „… in Wiborien: … in Wiborien“)
const STOP = new Set(['dürften', 'könnten', 'werden', 'wieder', 'deutlich', 'kräftig']);
const content = (s) => new Set(s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 5 && !STOP.has(w)).map((w) => w.slice(0, 6)));
export function overlaps(a, b) { const x = content(a); for (const w of content(b)) if (x.has(w)) return true; return false; }

// Strafpunkte je Baustein (Gedächtnis): gleiche Schlagzeile praktisch nie, gleicher Kern selten, der Rest nach Möglichkeit
const PEN = { h: 1000, k: 20, q: 20, s: 15, a: 6, w: 8, b: 8, f: 6, v: 5, firm: 3, pat: 1 };

/**
 * Schlagzeile und Meldungstext eines Falls. o: {mem (SentenceMemory), now, avail (Set der Symbole im Spiel oder null), orig
 * (Originalschlagzeile, nur für den Zufall und die Wetterlage), fort (Folgemeldung)} → {title, text, keys, firm, form}
 */
export function compose(c, { mem = null, now = 0, avail = null, orig = '', fort = false, closed = false } = {}) {
  const r = rng(Number.parseInt(hashKey(`${orig}|${c.sub ?? c.what}|${c.dir}|${c.kind}`), 36));
  const pen = (key, w) => (mem ? mem.penalty(key, w, now) : 0);
  // Firma: passende Spielfirma, die im Spiel gehandelt wird; die zuletzt genannten werden gemieden
  const pool = firmsFor(c).filter((s) => !avail || avail.has(s));
  let firm = null;
  if (pool.length) {
    const start = pickIdx(r, pool.length);
    let best = Infinity;
    for (let i = 0; i < pool.length; i++) { const s = pool[(start + i) % pool.length]; const p = pen(`firm:${s}`, PEN.firm); if (p < best) { best = p; firm = s; } }
  }
  if (c.kind === 'lage') return composeLage(c, { r, pen, firm, mem, now });
  // Firmen bestimmter Branchen für Bausteine wie „Logistikwerte wie {firma:logistics}“
  const firmaBy = {};
  for (const [sek, b] of Object.entries(BRANCHE)) {
    const l = b.firmen.filter((s) => FIRM_SHORT[s] && (!avail || avail.has(s)));
    if (!l.length) continue;
    const pref = firm && l.includes(firm) ? firm : null;
    if (pref) { firmaBy[sek] = pref; continue; }
    const st = (Number.parseInt(hashKey(`${orig}|${sek}`), 36) || 0) % l.length;
    let best = Infinity;
    for (let i = 0; i < l.length; i++) { const s = l[(st + i) % l.length]; const p = pen(`firm:${s}`, PEN.firm); if (p < best) { best = p; firmaBy[sek] = s; } }
  }
  const P = partsFor(c, firm, orig, firmaBy);
  const ctx = slots(c, firm, firmaBy);
  const F = (x) => fill(x.s, ctx);
  const good = c.stance === 'gut';
  const forms = [['A', 22], ['B', 22], ['C', 18], ['D', 8], ['E', P.q.length ? 6 : 0], ['F', P.s.length ? 6 : 0], ['G', fort ? 40 : 0]];
  const total = forms.reduce((s, f) => s + f[1], 0);
  const pickForm = () => { let x = r() * total; for (const [f, w] of forms) { if ((x -= w) < 0) return f; } return 'A'; };
  const one = (l) => (l.length ? l[pickIdx(r, l.length)] : null);
  const cands = [];
  for (let i = 0; i < 36 && P.k.length; i++) {
    const form = pickForm();
    const k = one(P.k), f = one(P.f), q = one(P.q), s = one(P.s), a = one(P.a);
    let title = null; const used = [];
    const plain = (x) => !/[:–?]/.test(x);
    if (form === 'A') { title = F(k); used.push(['k', k]); }
    else if ((form === 'B' || form === 'C' || form === 'D') && f) {
      const ks = F(k), fs = F(f);
      if (!plain(ks) || !plain(fs) || overlaps(ks, fs)) { title = ks; used.push(['k', k]); }
      else { title = form === 'B' ? `${ks}: ${fs}` : form === 'C' ? `${ks} – ${fs}` : `${fs}: ${ks}`; used.push(['k', k], ['f', f]); }
    } else if (form === 'E' && q) { title = F(q); used.push(['q', q]); }
    else if (form === 'F' && s && a) { title = `${F(s)}: ${F(a)}`; used.push(['s', s], ['a', a]); }
    else if (form === 'G') {
      const fk = FORT[good ? 'gut' : 'schlecht'].k;
      const pre = fk[pickIdx(r, fk.length)];
      const ks = F(k);
      title = plain(ks) && !overlaps(pre, ks) ? `${pre}: ${ks}` : ks; used.push(['k', k]);
    } else { title = F(k); used.push(['k', k]); }
    title = cap1(title);
    if (title.length < HEAD_MIN || title.length > HEAD_MAX || /\{\w+\}/.test(title)) continue;
    // Börse geschlossen: keine Schlagzeile, die eine laufende Kursbewegung in Wiborien behauptet (closed.js)
    if (closed && liveClaim(title)) continue;
    let score = pen(headKey(title), PEN.h) + pen(`pat:${form}`, PEN.pat) + (title.length > 95 ? 4 : 0) + (form === 'F' ? 4 : 0);
    for (const [part, x] of used) score += pen(x.id, PEN[part] ?? 5);
    for (const s of new Set([firm, ...Object.values(firmaBy)])) if (s && title.includes(FIRM_SHORT[s])) score += pen(`firm:${s}`, PEN.firm);
    cands.push({ title, used, form, score, i });
  }
  if (!cands.length) return closed ? compose(c, { mem, now, avail, orig, fort, closed: false }) : null;
  cands.sort((x, y) => x.score - y.score || x.i - y.i);
  const best = cands[0];
  // Meldungstext
  // not: harte Ausschlüsse; soft: nur wenn es nicht anders geht (Wortwiederholung zwischen zwei Sätzen)
  const pickLeast = (l, part, not = null, soft = null) => {
    if (!l.length) return null;
    const start = pickIdx(r, l.length);
    let b = null, bs = Infinity;
    for (let i = 0; i < l.length; i++) {
      const x = l[(start + i) % l.length];
      if (not && not(x)) continue;
      const p = pen(x.id, PEN[part] ?? 5) + (soft && soft(x) ? 50 : 0);
      if (p < bs) { bs = p; b = x; }
    }
    return b ?? l[start];
  };
  const firmNames = [...new Set([firm, ...Object.values(firmaBy)])].filter(Boolean).map((s) => FIRM_SHORT[s]);
  const inTitle = firmNames.filter((nm) => best.title.includes(nm));
  // Satz 1 soll nicht die Schlagzeile wiederholen, Satz 2 und 3 nicht dasselbe sagen (Werte, Börse, gleicher Satzanfang)
  const start2 = (s) => s.split(' ').slice(0, 2).join(' ').toLowerCase();
  const w = pickLeast(P.w, 'w', (x) => F(x).replace(/\.$/, '') === best.title);
  const ws = w ? F(w) : '';
  const lastW = (s) => (s.toLowerCase().match(/(\p{L}+)[^\p{L}]*$/u)?.[1] ?? '');
  const firstW = (s) => (s.toLowerCase().match(/^(\p{L}+)/u)?.[1] ?? '');
  const b = pickLeast(P.b, 'b', (x) => start2(F(x)) === start2(ws) || firstW(F(x)) === lastW(ws), (x) => overlaps(F(x), ws));
  const bs = b ? F(b) : '';
  const boerseSaid = /Börse Wiborien/.test(bs) || bs.includes(ctx.werte);
  let v = null, fortText = null;
  if (fort) {
    const ft = FORT[good ? 'gut' : 'schlecht'].t;
    fortText = ft[pickIdx(r, ft.length)];
  } else {
    const okV = (x) => { const s = F(x); return !(inTitle.some((nm) => s.includes(nm)) || start2(s) === start2(bs) || start2(s) === start2(ws) || firstW(s) === lastW(bs) || (boerseSaid && (/Börse Wiborien/.test(s) || s.includes(ctx.werte)))); };
    const vl = P.v.filter(okV);
    v = vl.length ? pickLeast(vl, 'v', null, (x) => overlaps(F(x), bs)) : null;
  }
  const sentences = [ws, bs, fortText ?? (v && F(v))].filter(Boolean).map(cap1);
  const text = sentences.join(' ');
  const keys = [headKey(best.title), `pat:${best.form}`, ...best.used.map(([, x]) => x.id), ...[w, b, v].filter(Boolean).map((x) => x.id)];
  const used = [...new Set([firm, ...Object.values(firmaBy)])].filter((s) => s && (best.title.includes(FIRM_SHORT[s]) || text.includes(FIRM_SHORT[s])));
  for (const s of used) keys.push(`firm:${s}`);
  return { title: best.title, text, keys, firm: used[0] ?? null, firms: used, form: best.form };
}

/** Lagemeldung (Unglück, Krieg, Verbrechen im Ausland): Schlagzeile mit „im Ausland“, Text ohne Ort, Zahl und Beteiligte */
function composeLage(c, { r, pen }) {
  const L = LAGE[c.lageKey] ?? LAGE.mood;
  const words = LAGE_WORT[c.harm] ?? ['Unruhe'];
  const cands = [];
  for (let i = 0; i < 16; i++) {
    const lw = words[pickIdx(r, words.length)];
    const list = L[c.dir] ?? L.down;
    const j = pickIdx(r, list.length);
    const ctx = slots({ ...c, lWort: lw }, null);
    const title = cap1(fill(list[j], ctx));
    if (title.length < HEAD_MIN || title.length > HEAD_MAX) continue;
    cands.push({ title, id: `lage|${c.lageKey}|${c.dir}|k${j}`, ctx, score: pen(headKey(title), PEN.h) + pen(`lage|${c.lageKey}|${c.dir}|k${j}`, PEN.k), i });
  }
  if (!cands.length) return null;
  cands.sort((x, y) => x.score - y.score || x.i - y.i);
  const best = cands[0];
  const t1 = LAGE_TEXT[c.harm] ?? LAGE_TEXT.krieg;
  const t2 = L.t?.[c.dir] ?? L.t?.down ?? [];
  const s1 = t1[pickIdx(r, t1.length)];
  const s2 = t2.length ? fill(t2[pickIdx(r, t2.length)], best.ctx) : null;
  const text = [s1, s2].filter(Boolean).join(' ');
  return { title: best.title, text, keys: [headKey(best.title), best.id, `lt|${hashKey(s1)}`], firm: null, form: 'L' };
}

/** Anzahl der Satzbausteine (für Bericht und Tests) */
export function countBausteine() {
  let n = 0;
  const walk = (x) => { if (typeof x === 'string') n++; else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk([BRANCHEN, EREIGNISSE, WETTER, POLITIK, MAERKTE, MAKRO, FOLGE, WERTE, AUSSAGE, FORT, LAGE, LAGE_TEXT, BRANCHE_ALLG, STIMMUNG]);
  return n;
}
