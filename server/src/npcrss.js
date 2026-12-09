// Firmenmeldungen aus echten Nachrichten: Eine echte RSS-Schlagzeile über ein einzelnes Unternehmen (Produktstart,
// Chefwechsel oder Rücktritt, Umbau und Sparprogramm, Gewinnwarnung, Zukauf, Rückruf, Großauftrag, Zulassung) wird
// erkannt und als passendes Ereignis bei GENAU EINER fiktiven Firma derselben Branche in Wiborien nachgespielt – wie
// ipo.js aus echten Börsengängen fiktive macht. Das echte Unternehmen und echte Personen erscheinen nie im Spieltext:
// Die Meldung im Spiel wird ausschließlich aus Vorlagen mit dem Namen der fiktiven Firma gebaut. Die Original-Schlagzeile
// sieht nur die Spielleitung (Admin: Zuordnung Schlagzeile → platziertes Ereignis).
//
// Erkennung: Wortregeln (classifyHeadline). Die Branche kommt aus der Auswertung der Meldung (Regelwerk oder, falls
// eingerichtet und im Budget, Sprachmodell – news.js evaluate); ohne Branche wird nichts platziert.
// Auswahl der Firma: deterministisch aus der Schlagzeile, gewichtet nach Passung (Chefwechsel: lange im Amt oder schwach;
// Gewinnwarnung und Umbau: schwach; Produkt und Auftrag: Wachstumsstrategie, junge Firma; Zukauf: Käufer mit starker Bilanz).
// Begrenzung: Folgemeldungen derselben Geschichte zählen nicht, Wirkungsbudget (newsbudget.js, eigener Kanal je Branche),
// höchstens cfg.npcRssPerDay Platzierungen je Handelstag, Sperrfrist je Firma und je Firma und Art, Zukäufe höchstens
// einmal je cfg.npcRssTakeoverDays.
//
// Wirkung je Art: Produkt → angekündigte Markteinführung (npcproducts.js, mit Termin); Zulassung, Rückruf, Auftrag →
// sofortige Überraschung (npcproducts.js); Gewinnwarnung → gesenkter Ausblick (npchooks.addOutlookShock) und Meldung;
// Chefwechsel → npchooks.triggerCeoChange; Umbau/Sparprogramm → npchooks.requestStrategyChange; Zukauf → Übernahmeangebot
// (corporate.js). Ohne Strategiemodul (npcstrat.js) werden Chefwechsel und Strategiewechsel nicht platziert (Admin-Log
// zeigt den Grund).
import { analyze } from './newsanalysis.js';
import { hash32, hrand } from './npcproducts.js';
import { acquirerScore, weakness, stratOf, phaseOf, ceoTenure, addOutlookShock, triggerCeoChange, requestStrategyChange } from './npchooks.js';
import { clamp, r2 } from './util.js';

const LOG_MAX = 60;
const H = 3_600_000;

// ---------------------------------------------------------------- Erkennung
/** Muster mit Wortgrenzen auch für Umlaute */
const W = (src) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})`, 'iu');
/** dasselbe mit Wortende */
const WE = (src) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})(?![\\p{L}\\p{N}])`, 'iu');

// Chef-Wörter, die keine Firmenchefs sind (Notenbank, Politik, Sport …)
const NOT_FIRM_CHEF = /^(fed|ezb|notenbank|zentralbank|bundesbank|regierungs|partei|staats|fraktions|nato|uno|un|iwf|imf|kreml|polizei|geheimdienst|minister|bundestags|landes|kanzleramts|armee|militär|generalstabs|verfassungsschutz|bundes|grünen|spd|cdu|csu|fdp|afd|linken|bsw|weltbank|opec|who|fifa|uefa|dfb|ioc|gewerkschafts|verdi|igmetall|kirchen|chefarzt|chefin|chefs|küchen|sterne|ober|chefredakteur|chefökonom|chefvolkswirt|chefankläger|chefunterhändler|chefdiplomat|chefstratege|chefberater|chefideologe|chefaufseher)$/;
const CHEF_TOKEN = /(?<![\p{L}\p{N}])([\p{L}]*?)-?(chef(?:in)?|ceo)(?![\p{L}])/giu;
const FIRM_WORDS = WE('\\p{L}*(konzern|hersteller|unternehmen|händler|zulieferer|anbieter|versicherer|reederei|riese|gigant|autobauer|maschinenbauer|flugzeugbauer|anlagenbauer)\\p{L}*|firma|firmen\\p{L}*|vorstand\\p{L}*|aufsichtsrat\\p{L}*|ag|se|gmbh|holding|tochter\\p{L}*|\\p{L}*aktie|\\p{L}*aktien|börsennotiert\\p{L}*|airline|fluggesellschaft|bank|start-?up');

/**
 * Regeln je Art (Reihenfolge = Vorrang). sign: Richtung für die Firma (+1 gut, −1 schlecht, 0 offen).
 * test(text) liefert true/false; neg (optional) dreht die Richtung (z. B. „verliert Auftrag“).
 */
export const RULES = [
  { kind: 'warning', label: 'Gewinnwarnung', sign: -1, re: W('gewinnwarnung\\p{L}*|umsatzwarnung\\p{L}*|(senkt|senken|kappt|kappen|kassiert|kassieren|kürzt|kürzen|streicht|streichen) (die |seine |ihre |den |das )?(jahres|gewinn|umsatz|ergebnis)?(prognose|ziele?|ausblick)\\p{L}*|prognose (gesenkt|gekappt|kassiert)|(jahres|gewinn)ziele? (gesenkt|verfehlt|kassiert)') },
  { kind: 'recall', label: 'Rückruf', sign: -1, re: W('rückruf\\p{L}*|ruft ([\\p{L}\\p{N}.,-]+ ){0,4}zurück|rufen ([\\p{L}\\p{N}.,-]+ ){0,4}zurück|zurückgerufen') },
  { kind: 'ceo', label: 'Chefwechsel', sign: 0, chef: true, re: W('tritt ([\\p{L}\\p{N}.,-]+ ){0,2}zurück|treten ([\\p{L}\\p{N}.,-]+ ){0,2}zurück|rücktritt\\p{L}*|nachfolger\\p{L}*|nachfolge\\p{L}*|abgelöst|abberufen|muss gehen|müssen gehen|verlässt|verlassen|gefeuert|geschasst|neuer (konzern|vorstands|firmen)?chef|neue (konzern|vorstands|firmen)?chefin|neuer ceo|neue ceo|wechsel an der (konzern)?spitze|spitzenwechsel|chefwechsel|übernimmt (den )?vorsitz|an die spitze') },
  { kind: 'acquisition', label: 'Zukauf', sign: 0, re: W('übernimmt|übernehmen|übernahme\\p{L}*|kauft ([\\p{L}\\p{N}.,-]+ ){0,4}(für|zu) ([\\p{L}\\p{N}.,-]+ ){0,2}(milliard|millionen|mrd|mio)\\p{L}*|zukauf\\p{L}*|schluckt|fusion\\p{L}*|fusionieren|kaufangebot\\p{L}*|übernahmeangebot\\p{L}*|milliardenübernahme\\p{L}*'), not: W('übernimmt (den |die )?(vorsitz|führung|leitung|verantwortung|kosten|mehrheit)|übernahme (der )?(kosten|verantwortung)') },
  { kind: 'strategy', label: 'Umbau', sign: -1, re: W('umbau\\p{L}*|konzernumbau\\p{L}*|restrukturierung\\p{L}*|sanierung\\p{L}*|sparprogramm\\p{L}*|sparkurs\\p{L}*|kostensenkungsprogramm\\p{L}*|neuausrichtung\\p{L}*|strategiewechsel\\p{L}*|stellenabbau\\p{L}*|jobabbau\\p{L}*|(streicht|streichen|baut|bauen) ([\\p{L}\\p{N}.,-]+ ){0,3}(stellen|jobs|arbeitsplätze)|werksschließung\\p{L}*|schließt ([\\p{L}\\p{N}.,-]+ ){0,3}(werk|werke|standort|standorte|filialen)|aufspaltung\\p{L}*|abspaltung\\p{L}*') },
  { kind: 'contract', label: 'Großauftrag', sign: 1, re: W('großauftrag\\p{L}*|milliardenauftrag\\p{L}*|rekordauftrag\\p{L}*|auftrag (über|im wert)|(erhält|erhalten|gewinnt|gewinnen|bekommt|bekommen|ergattert) ([\\p{L}\\p{N}.,-]+ ){0,3}(auftrag|zuschlag|großauftrag|vertrag)|zuschlag für|rahmenvertrag\\p{L}*|liefervertrag\\p{L}*|(verliert|verlieren) ([\\p{L}\\p{N}.,-]+ ){0,3}(auftrag|kunden|großkunden|vertrag)|auftrag (storniert|gekündigt)|storniert\\p{L}*'), neg: W('(verliert|verlieren) ([\\p{L}\\p{N}.,-]+ ){0,3}(auftrag|kunden|großkunden|vertrag)|auftrag (storniert|gekündigt)|storniert\\p{L}*') },
  { kind: 'approval', label: 'Zulassung', sign: 1, re: W('zulassung\\p{L}*|zugelassen|genehmigt|genehmigung\\p{L}*|typgenehmigung\\p{L}*'), neg: W('(zulassung|genehmigung) (verweigert|abgelehnt|versagt|entzogen)|(verweigert|versagt|entzieht|verweigern) ([\\p{L}\\p{N}.,-]+ ){0,3}(zulassung|genehmigung)|keine (zulassung|genehmigung)|nicht zugelassen|nicht genehmigt') },
  { kind: 'product', label: 'Produktstart', sign: 1, re: W('markteinführung\\p{L}*|marktstart\\p{L}*|(bringt|bringen) ([\\p{L}\\p{N}.,-]+ ){0,4}auf den markt|stellt ([\\p{L}\\p{N}.,-]+ ){0,4}vor|stellen ([\\p{L}\\p{N}.,-]+ ){0,4}vor|präsentiert|präsentieren|enthüllt|neues (modell|smartphone|produkt|auto|elektroauto|medikament)|neue (version|generation|plattform|modellreihe)|launcht|startet ([\\p{L}\\p{N}.,-]+ ){0,3}(verkauf|produktion|serienproduktion)|serienstart|produktionsstart') },
];

/** Hinweise auf allgemeine Lage statt einer einzelnen Firma (Notenbank, Politik, Statistik, Länder, Forschung, Kultur) */
const GENERAL = WE('branche|branchen|konjunktur\\p{L}*|regierung\\p{L}*|bundesregierung|minister\\p{L}*|ministerium|kanzler\\p{L}*|parlament|bundestag|bundesrat|eu-kommission|kommission|statistik\\p{L}*|statistisches|inflation|leitzins\\p{L}*|notenbank\\p{L}*|zentralbank\\p{L}*|ezb|fed|bundesbank|iwf|oecd|opec\\p{L}*|ifo|institut\\p{L}*|ökonomen|wirtschaftsweise\\p{L}*|wahl|wahlen|krieg|gipfel|streik\\p{L}*|deutschland|china|usa|frankreich|italien|japan|russland|großbritannien|indien|eurozone|euroraum|forscher\\p{L}*|wissenschaftler\\p{L}*|studie|umfrage|museum|ausstellung|film|buch|polizei|gericht\\p{L}*|haushalt|trainer|verein|mannschaft|bundesliga|papst|kirche');

/** Chef eines Unternehmens erwähnt (nicht Notenbank, Politik, Sport …) */
export function mentionsFirmChef(text) {
  for (const m of String(text ?? '').matchAll(CHEF_TOKEN)) {
    const pre = (m[1] ?? '').toLowerCase();
    if (m[2].toLowerCase() === 'ceo') return true;
    if (!pre) continue;                                // bloßes „Chef“ (zu allgemein)
    if (NOT_FIRM_CHEF.test(pre)) continue;
    return true;                                       // „Konzernchef“, „Vorstandschefin“, „VW-Chef“
  }
  return /(?<![\p{L}])(vorstandsvorsitzende[rn]?|vorstandsvorsitz|firmengründer\p{L}*)(?![\p{L}])/iu.test(text);
}

/**
 * Schlagzeile einordnen → { kind, label, sign } oder null. Nur Meldungen über ein einzelnes Unternehmen: Bei
 * Chefwechseln muss ein Firmenchef genannt sein; Meldungen mit Lage- oder Politikwörtern (Notenbank, Regierung, Länder,
 * Statistik, Forschung …) zählen nur mit Firmenhinweis (Konzern, Hersteller, AG, Konzernchef …).
 */
export function classifyHeadline(title, desc = '') {
  const t = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (t.length < 12) return null;
  const firmish = FIRM_WORDS.test(t) || mentionsFirmChef(t);
  // allgemeine Lage („Branche baut Stellen ab“, „Regierung genehmigt …“, „EZB senkt Prognose“) ohne Firmenhinweis überspringen
  if (!firmish && GENERAL.test(t)) return null;
  for (const r of RULES) {
    if (!r.re.test(t)) continue;
    if (r.not?.test(t) && !r.re.test(t.replace(new RegExp(r.not.source, 'giu'), ' '))) continue;
    if (r.chef && !mentionsFirmChef(t)) continue;
    const sign = r.neg?.test(t) ? -(r.sign || 1) : r.sign;
    return { kind: r.kind, label: r.label, sign };
  }
  void desc;
  return null;
}

/** Arten mit Bezeichnung (Admin, Hilfe) */
export const RSS_KINDS = Object.fromEntries(RULES.map((r) => [r.kind, r.label]));

// ---------------------------------------------------------------- Passung
const mcap = (s) => (s.last > 0 && s.shares > 0 ? s.last * s.shares : 0);

/** Gewicht einer Firma für eine Art (≥ 0) */
export function fitWeight(g, s, kind, sign = 0) {
  const weak = weakness(s), strat = stratOf(s), phase = phaseOf(s);
  const grow = (strat === 'wachstum' || strat === 'umbau' ? 1.6 : strat === 'sparen' ? 0.6 : 1) * (phase === 'jung' ? 1.5 : phase === 'wachstum' ? 1.25 : phase === 'niedergang' ? 0.7 : 1);
  switch (kind) {
    case 'ceo': {
      const ten = ceoTenure(g, s);
      const long = Number.isFinite(ten) ? clamp(ten / Math.max(1, (g.cfg.daysPerYear ?? 252) * 5), 0, 2) : 0.5;
      return 0.2 + 1.2 * weak + long + (phase === 'niedergang' ? 0.6 : 0);
    }
    case 'warning': return 0.15 + 2 * weak + (phase === 'niedergang' ? 0.5 : 0);
    case 'strategy': return 0.2 + 1.5 * weak + (phase === 'reif' || phase === 'niedergang' ? 0.6 : 0) + (strat === 'sparen' || strat === 'umbau' ? -0.1 : 0);
    case 'acquisition': return acquirerScore(s);
    case 'recall': return 0.5 + 0.5 * Math.sqrt(clamp(mcap(s) / 1e10, 0.05, 4));
    case 'contract': case 'approval': case 'product': return sign < 0 ? 0.3 + 1.5 * weak : 0.3 + grow * (1 - 0.5 * weak);
    default: return 1;
  }
}

/** deterministische gewichtete Auswahl (u ∈ [0,1)) */
export function pickWeighted(list, weights, u) {
  const sum = weights.reduce((a, x) => a + Math.max(0, x), 0);
  if (!(sum > 0)) return null;
  let r = u * sum;
  for (let i = 0; i < list.length; i++) { r -= Math.max(0, weights[i]); if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

// ---------------------------------------------------------------- Modul
export class NpcRss {
  constructor(g, saved) {
    this.g = g;
    const st = saved && typeof saved === 'object' ? saved : {};
    this.state = { log: Array.isArray(st.log) ? st.log : [], cool: st.cool && typeof st.cool === 'object' ? st.cool : {}, perDay: st.perDay ?? { day: -1, n: 0 }, lastTakeoverDay: st.lastTakeoverDay ?? -1e9, stats: { seen: 0, placed: 0, skipped: 0, ...(st.stats ?? {}) } };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { ...this.state, log: this.state.log.slice(0, LOG_MAX) }; }

  #log(e) {
    this.state.log.unshift({ ts: Date.now(), day: this.g.day, ...e });
    if (this.state.log.length > LOG_MAX) this.state.log.length = LOG_MAX;
    if (e.placed) this.state.stats.placed++; else this.state.stats.skipped++;
    this.g.metaDirty = true;
  }

  /** Echte Meldung (game.addNews): erkennen und ggf. platzieren. Liefert den Log-Eintrag oder null. */
  onNews(n) {
    const g = this.g, cfg = this.cfg;
    if (!cfg.npcRssEvents || !n?.real || n.quiet) return null;
    const c = classifyHeadline(n.title);
    if (!c) return null;
    this.state.stats.seen++;
    const head = { headline: String(n.title).slice(0, 200), source: String(n.source ?? '').slice(0, 80), kind: c.kind, label: c.label, sign: c.sign };
    const skip = (why, extra = {}) => this.#log({ ...head, ...extra, placed: null, why });
    if (n.analysis?.followUp) return skip('Folgemeldung derselben Geschichte');
    if (!(g.day >= 1)) return skip('Spiel läuft noch nicht');
    const sector = n.sectors?.[0] ?? analyze(n.title).sectors?.[0] ?? null;
    if (!sector) return skip('keine Branche erkannt');
    const pd = this.state.perDay;
    if (pd.day !== g.day) { pd.day = g.day; pd.n = 0; }
    const maxDay = Number(cfg.npcRssPerDay ?? 2);
    if (pd.n >= maxDay) return skip(`Tageshöchstzahl (${maxDay}) erreicht`, { sector });
    // Wirkungsbudget: eigener Kanal je Branche (sättigt wie eine Branche, 6 h)
    let damp = 1;
    if (cfg.newsBudget && g.newsBudget) damp = g.newsBudget.take({ [`firm:${sector}`]: (c.sign || 1) * (n.weight ?? 1) }, Date.now())[`firm:${sector}`] ?? 1;
    const scale = clamp(damp * (n.weight ?? 1), 0, 1);
    if (scale < 0.3) return skip(`Wirkungsbudget der Branche ausgeschöpft (${Math.round(scale * 100)} %)`, { sector });
    const s = this.#choose(c, sector, n);
    if (!s) return skip('keine passende Firma frei (Sperrfrist, laufende Maßnahme)', { sector });
    const res = this.#place(s, c, scale, n);
    if (!res) return skip(this.lastWhy ?? 'nicht möglich', { sector, symbol: s.symbol, firm: s.name });
    pd.n++;
    const now = Date.now();
    this.state.cool[s.symbol] = now;
    this.state.cool[`${s.symbol}|${c.kind}`] = now;
    return this.#log({ ...head, sector, symbol: s.symbol, firm: s.name, placed: res, scale: r2(scale), why: null });
  }

  /** Kandidaten der Branche, ohne Sperrfrist und laufende Maßnahmen; deterministisch aus der Schlagzeile gewählt */
  #choose(c, sector, n) {
    const g = this.g, now = Date.now();
    const coolFirm = Number(this.cfg.npcRssCoolFirmH ?? 24) * H, coolKind = Number(this.cfg.npcRssCoolKindH ?? 24 * 7) * H;
    const busy = (s) => !!g.merger?.dealOf?.(s.symbol) || !!g.corp?.offers?.some?.((o) => o.target === s.symbol || o.bidder === s.symbol) || (s.control && g.day <= s.control.untilDay);
    const cands = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && !s.allDay && s.sector === sector && s.last > 0 && s.fund
      && !(now - (this.state.cool[s.symbol] ?? -1e15) < coolFirm) && !(now - (this.state.cool[`${s.symbol}|${c.kind}`] ?? -1e15) < coolKind) && !busy(s)
      && (c.kind === 'ceo' || c.kind === 'strategy' || c.kind === 'warning' || c.kind === 'acquisition' || g.npcProd?.eligible?.(s, { ignoreCooldown: true })));
    if (!cands.length) return null;
    const w = cands.map((s) => fitWeight(g, s, c.kind, c.sign));
    return pickWeighted(cands, w, hrand('npcrss', n.id ?? n.title, n.title));
  }

  /** Ereignis bei der gewählten Firma; liefert eine kurze Beschreibung oder null (Grund in this.lastWhy) */
  #place(s, c, scale, n) {
    const g = this.g;
    this.lastWhy = null;
    const key = `rss|${hash32(String(n.id ?? n.title))}`;
    const P = g.npcProd;
    switch (c.kind) {
      case 'product': {
        if (!P) return (this.lastWhy = 'Produktmodul fehlt', null);
        const x = P.spawn(s, { kind: 'launch', key, source: 'rss', scale, lead: Math.max(2, Math.round((this.cfg.quarterDays ?? 63) * 0.15)) });
        return `Markteinführung „${x.name}“ angekündigt (Termin Handelstag ${x.day})`;
      }
      case 'approval': case 'contract': case 'recall': {
        if (!P) return (this.lastWhy = 'Produktmodul fehlt', null);
        const kind = c.kind === 'recall' ? 'recall' : c.kind === 'contract' ? (c.sign < 0 ? 'loss' : 'win') : (c.sign < 0 ? null : 'decision');
        if (!kind) {   // verweigerte Zulassung: angekündigte Entscheidung, die scheitert – als sofortige Panne
          const x = P.spawn(s, { kind: 'recall', key, source: 'rss', scale });
          return `Rückschlag: ${x.name}`;
        }
        if (kind === 'decision') {
          const x = P.spawn(s, { kind: 'decision', key, source: 'rss', scale, lead: 2 });
          return `Entscheidung über „${x.name}“ angekündigt (Handelstag ${x.day})`;
        }
        const x = P.spawn(s, { kind, key, source: 'rss', scale });
        return `${kind === 'win' ? 'Großauftrag' : kind === 'loss' ? 'Kundenverlust' : 'Panne/Rückruf'}: „${x.name}“`;
      }
      case 'warning': {
        const dg = -0.015 * scale;
        g.causes?.set(`Prognose gesenkt: ${s.name}`);
        const got = addOutlookShock(g, s, { dg, quarters: 4, reason: 'Gewinnwarnung (Branchenlage)' });
        if (!got) return (this.lastWhy = 'Ausblick unverändert', null);
        g.econ.bumpVol(s, 1.8);
        const title = `${s.name} senkt den Ausblick: Das Management erwartet ein langsameres Wachstum als bisher`;
        this.#news(s, title, -0.5, 'warning', 'Ausblick gesenkt');
        return `Ausblick gesenkt (Wachstum ${r2(got * 100)} Pp.)`;
      }
      case 'ceo': {
        const ok = triggerCeoChange(g, s, 'Wechsel an der Spitze (Anlass: Branchennachricht)');
        if (!ok) return (this.lastWhy = 'Chefwechsel nicht möglich (Strategiemodul fehlt oder lehnt ab)', null);
        return 'Wechsel an der Spitze';
      }
      case 'strategy': {
        const kind = stratOf(s) === 'sparen' ? 'umbau' : 'sparen';
        const ok = requestStrategyChange(g, s, kind, 'Umbau und Sparprogramm (Anlass: Branchennachricht)');
        if (!ok) return (this.lastWhy = 'Strategiewechsel nicht möglich (Strategiemodul fehlt oder lehnt ab)', null);
        return `Strategiewechsel: ${kind === 'sparen' ? 'Sparprogramm' : 'Umbau'}`;
      }
      case 'acquisition': {
        const q = Math.max(2, this.cfg.quarterDays ?? 63);
        const every = Number(this.cfg.npcRssTakeoverDays ?? q);
        if (!(every > 0)) return (this.lastWhy = 'Zukäufe aus Meldungen abgeschaltet', null);
        if (g.day - this.state.lastTakeoverDay < every) return (this.lastWhy = `Zukauf aus Meldungen höchstens alle ${every} Handelstage`, null);
        if (!this.cfg.corporateEvents || !g.corp || g.corp.offers.length) return (this.lastWhy = 'Übernahmen gerade nicht möglich', null);
        const t = g.corp.pickTargetFor?.(s, hrand(key, 'target'));
        if (!t) return (this.lastWhy = 'kein passendes Übernahmeziel', null);
        let o = null;
        try { o = g.corp.takeover(t.symbol, s.symbol, { source: 'rss' }); } catch (e) { return (this.lastWhy = e.message, null); }
        if (!o) return (this.lastWhy = 'Übernahmeangebot nicht möglich', null);
        this.state.lastTakeoverDay = g.day;
        return `Übernahmeangebot für ${t.name}`;
      }
      default: return (this.lastWhy = 'unbekannte Art', null);
    }
  }

  #news(s, title, sentiment, kind, short) {
    const g = this.g;
    g.addNews({ id: `npcr-${g.day}-${s.symbol}-${kind}`, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.log('corporate', title, { symbol: s.symbol });
    g.corp?.note?.(s, title);
    g.chronicle?.add?.(s.symbol, { kind, title: short, text: title });
    if (kind === 'warning') g.firmPress?.release(s, { kind: 'warning', level: 'adhoc', newsId: `npcr-${g.day}-${s.symbol}-${kind}`, facts: {} });
  }

  /** Admin: Zuordnung Schlagzeile → platziertes Ereignis */
  adminView() { return { log: this.state.log.slice(0, LOG_MAX), stats: this.state.stats, perDay: this.state.perDay, on: !!this.cfg.npcRssEvents }; }
  diag() { return { stats: this.state.stats, arten: this.state.log.reduce((a, e) => ((a[e.kind] = (a[e.kind] ?? 0) + (e.placed ? 1 : 0)), a), {}) }; }
}
