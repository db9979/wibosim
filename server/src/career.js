// Karriere über alle Saisons: Karrierepunkte je Saison (gedeckelt, mit Begründung je Baustein), ewige Rangliste,
// Jahreswertung über vier Saisons (Jahresmeister in die Ruhmeshalle), Karriererang mit Titel, Saison-Trophäen und
// Archiv aller eigenen Saisons. Nur Prestige: Karrierepunkte geben nie Startgeld oder andere Spielwerte – freigeschaltet
// werden ausschließlich Rahmen am Avatar und Profil-Titel.
//
// Abgrenzung zur Stufe (progress.js, p.xp/levelOf): Die Stufe misst Aktivität (Aufgaben, Erfolge, Abstimmungen) und
// schaltet Funktionen frei. Der Karriererang misst Leistung über Saisons (Platzierung, Rendite gegen den Index, Liga,
// Firma) und schaltet nur Kosmetik frei. Deshalb zwei getrennte Leitern mit eigenen Namen: „Stufe“ und „Karriererang“.
//
// Ablauf: closeSeasonAccounts (game/day.js) ruft nach Wertung und Rückblick-Snapshots seasonEnd(recaps, rows) – vor dem
// Zurücksetzen der Depots und vor firm.onSeason (die Unternehmer-Rangliste der alten Saison gilt noch). Bestehende
// Spieler werden beim Laden einmalig aus vorhandenen Daten (Saisonrückblicke, letzter Rückblick, bestReturn,
// seasonsPlayed) nachgezogen (migrateAll).
import { TIERS } from './progress.js';
import { registerTodo } from './todo.js';
import { cleanText, clamp } from './util.js';
import { seasonMs } from './game/consts.js';
import { mentorIpos, mentorPoints } from './firmnet.js';
import { thesisInput, thesisSeasonEnd, thesisView } from './thesis.js';

/** Größter Abzug im Baustein „Rendite gegen WIBO-10“ (Punkte) */
export const ALPHA_FLOOR = 10;

/** Saisons je Karrierejahr (Jahreswertung) */
export const YEAR_SEASONS = 4;
export const yearOf = (n) => Math.max(1, Math.ceil(Number(n) / YEAR_SEASONS));
export const yearSpan = (y) => ({ from: (y - 1) * YEAR_SEASONS + 1, to: y * YEAR_SEASONS });

/** Karriereränge (fiktive Titel) nach Karrierepunkten gesamt */
export const CAREER_RANKS = [
  { min: 0, title: 'Praktikant' },
  { min: 50, title: 'Junior-Händler' },
  { min: 120, title: 'Händler' },
  { min: 220, title: 'Senior-Händler' },
  { min: 360, title: 'Portfoliomanager' },
  { min: 540, title: 'Fondsmanager' },
  { min: 780, title: 'Chefstratege' },
  { min: 1080, title: 'Vorstand Kapitalmarkt' },
  { min: 1500, title: 'Börsenlegende' },
];

/** Rang zu Punkten: Index, Titel, nächste Stufe und Fortschritt (0–1) */
export function careerRank(points) {
  const pts = Math.max(0, Number(points) || 0);
  let i = 0;
  while (i + 1 < CAREER_RANKS.length && pts >= CAREER_RANKS[i + 1].min) i++;
  const cur = CAREER_RANKS[i], nx = CAREER_RANKS[i + 1] ?? null;
  return { i, title: cur.title, min: cur.min, next: nx ? { title: nx.title, min: nx.min } : null, progress: nx ? (pts - cur.min) / (nx.min - cur.min) : 1 };
}

/** Rahmen am Avatar (nur Kosmetik). rank: ab Karriererang-Index; special: eigene Bedingung */
export const FRAMES = {
  bronze: { label: 'Bronzerahmen', need: `ab Karriererang „${CAREER_RANKS[2].title}“`, rank: 2 },
  silber: { label: 'Silberrahmen', need: `ab Karriererang „${CAREER_RANKS[4].title}“`, rank: 4 },
  gold: { label: 'Goldrahmen', need: `ab Karriererang „${CAREER_RANKS[6].title}“`, rank: 6 },
  legende: { label: 'Legendenrahmen', need: `ab Karriererang „${CAREER_RANKS[8].title}“`, rank: 8 },
  sieger: { label: 'Siegerkranz', need: 'einmal Saisonsieger (Platz 1 der Gesamtwertung)', special: 'sieger' },
  meister: { label: 'Meisterrahmen', need: 'einmal Jahresmeister', special: 'meister' },
  unternehmer: { label: 'Unternehmerrahmen', need: 'einmal Unternehmer des Jahres (Unternehmer-Liga)', special: 'unternehmer' },
};
/** Sondertitel neben den Rängen */
const SPECIAL_TITLES = { sieger: 'Saisonsieger', meister: 'Jahresmeister', unternehmer: 'Unternehmer des Jahres', profi: 'Börsenprofi', serie: 'Serienunternehmer', these: 'Vordenker' };   // serie: firmlegacy.js, unternehmer: firmleague.js, these: thesis.js
/** Bedingung der Sondertitel ohne eigenen Rahmen */
const TITLE_NEED = { profi: 'Stufe 10 erreicht (Abschluss der Freischaltungen)', serie: 'zwei eigene Firmen verkauft (Nachfolge zum Saisonende)', these: 'Saisonthese in zwei Saisons nacheinander getroffen (nicht nur mit dem Markt)' };

/** Gewichte (Prozent, 100 = normal) und Deckel aus den Einstellungen */
export function careerWeights(cfg = {}) {
  const w = (k) => clamp(Number(cfg[k] ?? 100) || 0, 0, 300);
  return {
    cap: clamp(Number(cfg.careerCap ?? 150) || 0, 10, 1000),
    rank: w('careerWRank'), league: w('careerWLeague'), alpha: w('careerWAlpha'),
    goals: w('careerWGoals'), battle: w('careerWBattle'), firm: w('careerWFirm'), thesis: w('careerWThesis'),
  };
}

const sign = (x, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

/**
 * Karrierepunkte einer Saison (rein, testbar). Jeder Baustein mit Begründung; die Summe ist je Saison gedeckelt.
 * @param {{ranked?: boolean, rank?: number|null, of?: number, percentile?: number|null, trades?: number,
 *   tierIndex?: number|null, leaguePos?: number|null, leagueN?: number|null, leagueChange?: string|null,
 *   returnPct?: number, indexPct?: number|null, goalsHit?: number, goalsN?: number, battleWins?: number,
 *   tourWins?: number, firmRank?: number|null, firmOf?: number, firmName?: string|null, firmMiles?: number, est?: boolean,
 *   mentorIpos?: number, mentorPts?: number}} x
 * @param {ReturnType<typeof careerWeights>} [w]
 */
export function seasonPoints(x, w = careerWeights()) {
  const parts = [];
  // neg: Baustein darf Punkte kosten (nur Rendite gegen den Index, gedeckelt)
  const add = (id, label, base, why, wk, neg = false) => { const b = neg ? base : Math.max(0, base); parts.push({ id, label, pts: Math.round(b * (w[wk] ?? 100) / 100), base: b, why }); };
  const ranked = !!x.ranked && Number.isFinite(x.rank);
  const played = ranked || (x.trades ?? 0) > 0;
  // 1. Gesamtwertung: Perzentil (bis 40) und Podest (15/10/6)
  if (ranked) {
    const pct = Number.isFinite(x.percentile) ? x.percentile : Math.round((1 - (x.rank - 1) / Math.max(1, x.of ?? 1)) * 100);
    const pod = x.rank === 1 ? 15 : x.rank === 2 ? 10 : x.rank === 3 ? 6 : 0;
    add('rank', 'Gesamtwertung', Math.round(pct * 0.4) + pod, `Platz ${x.rank} von ${x.of} (Perzentil ${pct})${Number.isFinite(x.scorePct) ? `, Wertungsrendite ${sign(x.scorePct, 2)} %` : ''}${pod ? ` – Podest +${pod}` : ''}`, 'rank');
    add('play', 'Saison gewertet', 5, 'Mindestzahl an Trades erreicht', 'rank');
  } else add('rank', 'Gesamtwertung', 0, played ? 'Nicht in der Wertung (zu wenige Trades)' : 'Diese Saison nicht gehandelt', 'rank');
  // 2. Liga: Stufe (4 je Stufe), Platz in der Gruppe (bis 10), Aufstieg (+8)
  if (ranked && Number.isFinite(x.tierIndex)) {
    const t = clamp(x.tierIndex, 0, TIERS.length - 1);
    const n = x.leagueN ?? 0, pos = x.leaguePos;
    const posPts = Number.isFinite(pos) && n > 1 ? Math.round(10 * (1 - (pos - 1) / (n - 1))) : Number.isFinite(pos) ? 10 : 0;
    const up = x.leagueChange === 'Aufstieg' ? 8 : 0;
    add('league', 'Liga', t * 4 + posPts + up, `${TIERS[t]}${Number.isFinite(pos) ? `, Platz ${pos} von ${n} in der Gruppe` : x.est ? ' (Ligaplatz aus Altdaten unbekannt)' : ''}${x.leagueChange ? ` – ${x.leagueChange}` : ''}`, 'league');
  } else add('league', 'Liga', 0, 'Nur mit gewerteter Saison', 'league');
  // 3. Rendite gegen den Leitindex in beide Richtungen: je Prozentpunkt Vorsprung +1 (bis +20), je Prozentpunkt
  //    Rückstand −1 (bis −ALPHA_FLOOR); Plus am Ende +5. Verluste gegen den Markt kosten also Punkte – sonst wäre
  //    maximale Streuung (Hebel) ohne Nachteil.
  if (played) {
    const r = Number(x.returnPct) || 0;
    const hasIdx = Number.isFinite(x.indexPct);
    const alpha = hasIdx ? r - x.indexPct : null;
    const a = hasIdx ? clamp(Math.round(alpha), -ALPHA_FLOOR, 20) : 0;
    add('alpha', 'Rendite gegen WIBO-10', a + (r > 0 ? 5 : 0), `${sign(r, 2)} % Rendite${hasIdx ? `, ${sign(alpha, 1)} Pp. gegen den Index${a < 0 ? ` (Abzug höchstens ${ALPHA_FLOOR})` : ''}` : ' (Indexvergleich aus Altdaten nicht verfügbar)'}`, 'alpha', true);
  } else add('alpha', 'Rendite gegen WIBO-10', 0, 'Diese Saison nicht gehandelt', 'alpha');
  // 4. Saisonziele: 6 je erreichtem Ziel
  const gh = Math.max(0, x.goalsHit ?? 0);
  add('goals', 'Saisonziele', gh * 6, x.goalsN ? `${gh} von ${x.goalsN} erreicht` : 'Keine Saisonziele gewählt', 'goals');
  // 5. Battles (2 je Sieg, bis 10) und Turniere (8 je Turniersieg, bis 16), zusammen bis 20
  const bw = Math.max(0, x.battleWins ?? 0), tw = Math.max(0, x.tourWins ?? 0);
  add('battle', 'Battles & Turniere', Math.min(20, Math.min(10, bw * 2) + Math.min(16, tw * 8)), bw || tw ? `${bw} Battle-Sieg${bw === 1 ? '' : 'e'}${tw ? `, ${tw} Turniersieg${tw === 1 ? '' : 'e'}` : ''}` : 'Keine Siege in Battles oder Turnieren', 'battle');
  // 6. Firma: Unternehmer-Rangliste (15/10/7, sonst 3 für eine notierte Firma) und neue Meilensteine (2 je, bis 10)
  const fr = Number.isFinite(x.firmRank) ? x.firmRank : null;
  const fm = Math.max(0, x.firmMiles ?? 0);
  const frPts = fr === 1 ? 15 : fr === 2 ? 10 : fr === 3 ? 7 : fr ? 3 : 0;
  add('firm', 'Deine Firma', Math.min(20, frPts + Math.min(10, fm * 2)), x.firmName
    ? `${x.firmName}: ${fr ? `Platz ${fr} von ${x.firmOf} der Unternehmer-Rangliste` : 'nicht in der Unternehmer-Rangliste'}${fm ? `, ${fm} neue${fm === 1 ? 'r' : ''} Meilenstein${fm === 1 ? '' : 'e'}` : ''}`
    : 'Keine eigene Firma', 'firm');
  // 7. Firmenverkauf (firmlegacy.js): eigener Baustein, schon dort gedeckelt; nur wenn in dieser Saison übergeben
  if (x.firmSale?.pts > 0) parts.push({ id: 'sale', label: 'Firmenverkauf', pts: Math.round(x.firmSale.pts), base: x.firmSale.pts, why: x.firmSale.why ?? 'Firma übergeben' });
  // 7. Mentor (firmnet.js): Börsengänge betreuter Startups – nur wenn es welche gab, Punkte schon gedeckelt (settings.js)
  const mi = Math.max(0, x.mentorIpos ?? 0);
  if (mi > 0) add('mentor', 'Mentor', Math.max(0, x.mentorPts ?? 0), `${mi} betreute${mi === 1 ? 's' : ''} Startup${mi === 1 ? '' : 's'} an die Börse gebracht`, 'firm');
  // 8. Saisonthese (thesis.js): nur wenn abgegeben; Treffer bringen, Fehlschläge kosten Punkte (schon gedeckelt)
  if (x.thesis) add('these', 'Saisonthese', Number(x.thesis.pts) || 0, x.thesis.why ?? '', 'thesis', true);
  const raw = parts.reduce((a, p) => a + p.pts, 0);
  const total = clamp(raw, 0, w.cap);   // eine Saison kostet nie Karrierepunkte aus früheren Saisons
  return { parts, raw, total, cap: w.cap, capped: raw > w.cap };
}

/** Trophäe einer Saison (rein): Podest > Aufstieg > Indexbezwinger > oberes Viertel > gewertet; Metall nach Punkten */
export function trophyOf(e) {
  if (!e) return null;
  const metalPts = e.pts >= 90 ? 'gold' : e.pts >= 60 ? 'silber' : e.pts >= 30 ? 'bronze' : 'stahl';
  if (e.rank && e.rank <= 3) return { kind: 'podest', metal: ['gold', 'silber', 'bronze'][e.rank - 1], label: `Platz ${e.rank} der Gesamtwertung` };
  if (e.leagueChange === 'Aufstieg') return { kind: 'aufstieg', metal: metalPts, label: `Aufstieg in die Liga ${e.newTier ?? ''}`.trim() };
  if (Number.isFinite(e.indexPct) && e.returnPct - e.indexPct >= 5) return { kind: 'index', metal: metalPts, label: 'Indexbezwinger' };
  if (e.rank && Number.isFinite(e.percentile) && e.percentile >= 75) return { kind: 'viertel', metal: metalPts, label: 'Oberes Viertel' };
  if (e.rank) return { kind: 'gewertet', metal: metalPts, label: 'Saison gewertet' };
  return null;
}

/** Durchschnittliches Perzentil der letzten (bis zu) vier gewerteten Saisons */
export function avgPercentile(seasons) {
  const list = (seasons ?? []).filter((s) => Number.isFinite(s.percentile) && s.n).slice(-YEAR_SEASONS);
  return list.length ? Math.round(list.reduce((a, s) => a + s.percentile, 0) / list.length) : null;
}

const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const freshCareer = (p) => ({ v: 1, points: 0, best: 0, seasons: [], adj: [], yearWins: [], bs0: { ...(p.battleStats ?? { w: 0, l: 0, d: 0 }) }, style: { frame: null, title: null } });

export class Career {
  constructor(g, saved) {
    this.g = g;
    this.hall = Array.isArray(saved?.hall) ? saved.hall : [];     // Jahresmeister (neueste zuerst)
    this.hinted = saved?.hinted ?? 0;                               // Saison, für die der Saisonende-Hinweis verschickt wurde
    // gewertete Saisons (Saisonende mit Wertung); ohne Wertung beendete – Neuaufsetzen der Börse – fehlen hier.
    // Ältere Spielstände ohne Liste: aus den Karriere-Einträgen der Spieler abgeleitet (#scoredSet)
    this.scored = Array.isArray(saved?.scored) ? saved.scored : null;
  }
  snapshot() { return { hall: this.hall.slice(0, 30), hinted: this.hinted, ...(this.scored ? { scored: this.scored.slice(-40) } : {}) }; }
  /** Menge der gewerteten Saisons */
  #scoredSet() {
    const s = new Set(this.scored ?? []);
    if (!this.scored) for (const p of this.#players()) for (const e of p.career.seasons ?? []) if (e.n) s.add(e.n);
    return s;
  }
  get cfg() { return this.g.cfg; }
  get on() { return this.cfg.careerOn !== false; }
  weights() { return careerWeights(this.cfg); }

  // ================================================================ Bestand
  /** Karriere eines Spielers (legt sie bei Bedarf an; Rivalen haben keine) */
  ensure(p) {
    if (!p || p.rival) return null;
    if (!p.career) { p.career = this.#migrate(p); this.g.markDirty?.(p); }
    return p.career;
  }

  /** Beim Laden: alle Spieler ohne Karriere aus vorhandenen Daten nachziehen */
  migrateAll() {
    let n = 0;
    for (const p of this.g.players.values()) if (!p.rival && !p.career) { this.ensure(p); n++; }
    return n;
  }

  /** Altdaten: gespeicherte Saisonrückblicke, sonst letzter Rückblick (p.recap); übrige Saisons pauschal geschätzt */
  #migrate(p) {
    const c = freshCareer(p);
    const done = Math.max(0, (p.seasonsPlayed ?? 1) - 1);
    if (!done) { c.bs0 = { w: 0, l: 0, d: 0 }; return c; }   // erste Saison: alle Battle-Siege zählen
    const w = this.weights();
    let list = [];
    try { list = this.g.store.seasonReviewList(p.id).map((x) => x.season).sort((a, b) => a - b); } catch { /* keine Datenbank */ }
    const seen = new Set();
    for (const n of list) {
      if (n >= this.g.season.n) continue;
      let d = null;
      try { d = this.g.store.seasonReview(p.id, n); } catch { d = null; }
      if (!d) continue;
      seen.add(n);
      this.#push(c, this.#entry(n, {
        ranked: Number.isFinite(d.rank), rank: d.rank ?? null, of: d.of ?? 0, percentile: d.percentile ?? null, trades: d.trades ?? d.fills ?? 0,
        tierIndex: d.tier ? Math.max(0, TIERS.indexOf(d.tier)) : null, leaguePos: null, leagueN: null, leagueChange: d.leagueChange ?? null,
        returnPct: d.returnPct ?? 0, indexPct: Number.isFinite(d.indexPct) ? d.indexPct : null, goalsHit: d.goals?.final ? d.goals.hits ?? 0 : 0, goalsN: d.goals?.final ? d.goals.list?.length ?? 0 : 0, est: true,
      }, w, { newTier: d.newTier ?? null, best: d.best, worst: d.worst }));
    }
    const rc = p.recap;
    if (rc && Number.isFinite(rc.season) && !seen.has(rc.season) && rc.season < this.g.season.n) {
      seen.add(rc.season);
      this.#push(c, this.#entry(rc.season, {
        ranked: Number.isFinite(rc.rank), rank: rc.rank ?? null, of: rc.of ?? 0, percentile: rc.percentile ?? null, trades: rc.trades ?? 0,
        tierIndex: rc.tier ? Math.max(0, TIERS.indexOf(rc.tier)) : null, leagueChange: rc.leagueChange ?? null, returnPct: rc.returnPct ?? 0, indexPct: null, est: true,
      }, w, { newTier: rc.newTier ?? null }));
    }
    const rest = done - seen.size;
    if (rest > 0) {
      // ohne Rückblick: 10 Punkte je gespielter Saison, dazu die beste Saisonrendite (bis 20), falls nichts anderes bekannt ist
      const bonus = seen.size ? 0 : clamp(Math.round(p.bestReturn ?? 0), 0, 20);
      const pts = rest * 10 + bonus;
      c.seasons.unshift({
        n: null, legacy: rest, pts, raw: pts, est: true, ts: Date.now(),
        parts: [{ id: 'legacy', label: 'Frühere Saisons', pts, why: `${rest} Saison${rest === 1 ? '' : 's'} ohne gespeicherten Rückblick: je 10 Punkte${bonus ? `, beste Saisonrendite +${bonus}` : ''} (geschätzt aus Altdaten)` }],
      });
    }
    this.#recount(c);
    c.migrated = Date.now();
    return c;
  }

  /** Eintrag im Archiv aus den Eingaben bauen */
  #entry(n, x, w, extra = {}) {
    const res = seasonPoints(x, w);
    const e = {
      n, pts: res.total, raw: res.raw, capped: res.capped || undefined, parts: res.parts.map(({ id, label, pts, why }) => ({ id, label, pts, why })),
      rank: x.ranked ? x.rank : null, of: x.of ?? null, percentile: x.ranked ? (Number.isFinite(x.percentile) ? x.percentile : null) : null,
      tier: Number.isFinite(x.tierIndex) ? TIERS[x.tierIndex] : null, newTier: extra.newTier ?? null, leagueChange: x.leagueChange ?? null,
      returnPct: r2(x.returnPct ?? 0), indexPct: Number.isFinite(x.indexPct) ? r2(x.indexPct) : null, ...(Number.isFinite(x.scorePct) ? { scorePct: r2(x.scorePct) } : {}),
      best: extra.best ? { name: extra.best.name, symbol: extra.best.symbol, pnl: r2(extra.best.pnl), pct: r2(extra.best.pct) } : null,
      worst: extra.worst ? { name: extra.worst.name, symbol: extra.worst.symbol, pnl: r2(extra.worst.pnl), pct: r2(extra.worst.pct) } : null,
      firm: extra.firm ?? null, ts: Date.now(), ...(x.est ? { est: true } : {}),
    };
    e.trophy = trophyOf(e);
    return e;
  }
  #push(c, e) {
    c.seasons = c.seasons.filter((s) => s.n !== e.n || e.n === null);
    c.seasons.push(e);
    c.seasons.sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
    if (c.seasons.length > 200) c.seasons.splice(0, c.seasons.length - 200);
  }
  #recount(c) {
    const s = c.seasons.reduce((a, e) => a + (e.pts ?? 0), 0);
    const adj = (c.adj ?? []).reduce((a, x) => a + (x.delta ?? 0), 0);
    c.points = Math.max(0, s + adj);
    c.best = c.seasons.reduce((a, e) => (e.n ? Math.max(a, e.pts ?? 0) : a), 0);
  }

  // ================================================================ Eingaben aus dem Spiel
  /** Firma des Spielers mit Platz der Unternehmer-Rangliste und Meilensteinen dieser Saison */
  #firmInput(p, n, ranking) {
    const F = this.g.firm;
    if (!F) return null;
    let pf = null;
    try { pf = F.firmOf(p.id); } catch { pf = null; }
    if (!pf) return null;
    const row = ranking.find((r) => r.id === pf.id) ?? null;
    const miles = Object.values(pf.miles ?? {}).filter((m) => m?.season === n).length;
    return { id: pf.id, name: pf.name, symbol: pf.symbol ?? null, status: pf.status ?? null, rank: row?.rank ?? null, of: ranking.length, miles, founder: pf.owner === p.id };
  }
  /** Börsengänge betreuter Startups in dieser Saison (firmnet.js) und die gedeckelten Punkte dafür */
  #mentorInput(p, n) {
    const F = this.g.firm;
    if (!F?.net) return {};
    const k = mentorIpos(F, p.id, n);
    return k ? { mentorIpos: k, mentorPts: mentorPoints(this.g.cfg, k) } : {};
  }
  #tourWins(p, n) { return (this.g.tour?.hall ?? []).filter((t) => t.season === n && t.winner === p.name).length; }

  /** Eingaben für seasonPoints aus Rückblick-Wertung (recap), Snapshot (data) und Spielzustand */
  #inputs(p, rc, d, n, ranking) {
    const c = p.career;
    const f = this.#firmInput(p, n, ranking);
    const goals = this.g.exp?.goals?.reviewPart?.(p, n) ?? d?.goals ?? null;
    return {
      x: {
        ranked: Number.isFinite(rc?.rank), rank: rc?.rank ?? null, of: rc?.of ?? 0, percentile: rc?.percentile ?? null, trades: rc?.trades ?? p.trades ?? 0,
        tierIndex: Number.isFinite(rc?.tierIndex) ? rc.tierIndex : rc?.tier ? Math.max(0, TIERS.indexOf(rc.tier)) : p.league?.tier ?? 0,
        leaguePos: rc?.leaguePos ?? null, leagueN: rc?.leagueN ?? null, leagueChange: rc?.leagueChange ?? null,
        returnPct: rc?.returnPct ?? d?.returnPct ?? 0, indexPct: Number.isFinite(d?.indexPct) ? d.indexPct : null,
        ...(rc?.riskOn && Number.isFinite(rc?.scorePct) ? { scorePct: rc.scorePct } : {}),
        goalsHit: goals?.final !== false ? goals?.hits ?? 0 : 0, goalsN: goals?.list?.length ?? 0,
        battleWins: Math.max(0, (p.battleStats?.w ?? 0) - (c?.bs0?.w ?? 0)), tourWins: this.#tourWins(p, n),
        firmRank: f?.rank ?? null, firmOf: f?.of ?? 0, firmName: f?.name ?? null, firmMiles: f?.miles ?? 0,
        firmSale: null,   // [Vermächtnis] Firmenverkauf erst nach vollzogener Übergabe (bookFirmSale, firm.onSeason)
        ...this.#mentorInput(p, n),
        thesis: thesisInput(this.g, p, n),
      },
      firm: f ? { name: f.name, symbol: f.symbol, rank: f.rank, of: f.of, miles: f.miles, founder: f.founder } : null,
    };
  }

  // ================================================================ Saisonende
  /**
   * Nach Wertung (progress.seasonEnd), Saisonzielen und Rückblick-Snapshots, vor dem Zurücksetzen der Depots.
   * Ergänzt recaps (pid → Wertung) um rc.career und die Snapshots um data.career.
   */
  seasonEnd(recaps, rows = []) {
    const g = this.g;
    const n = g.season.n;
    this.scored = [...new Set([...this.#scoredSet(), n])].sort((a, b) => a - b).slice(-40);
    if (!this.on) return null;
    const w = this.weights();
    let ranking = [];
    try { ranking = g.firm?.ranking?.() ?? []; } catch { ranking = []; }
    const byPlayer = new Map((rows ?? []).map((r) => [r.player, r]));
    let framesChanged = false;
    for (const p of g.players.values()) {
      if (p.banned || p.rival) continue;
      const c = this.ensure(p);
      const rc = recaps.get(p.id) ?? null;
      const row = byPlayer.get(p.id);
      const { x, firm } = this.#inputs(p, rc, row?.data, n, ranking);
      const before = careerRank(c.points).i;
      const played = x.ranked || x.trades > 0 || x.battleWins > 0 || x.tourWins > 0 || !!x.firmRank || x.firmMiles > 0 || !!x.firmSale || (x.mentorIpos ?? 0) > 0 || !!x.thesis;
      c.bs0 = { ...(p.battleStats ?? { w: 0, l: 0, d: 0 }) };
      if (!played) { g.markDirty(p); continue; }
      const e = this.#entry(n, x, w, { newTier: rc?.newTier ?? null, best: row?.data?.best, worst: row?.data?.worst, firm });
      this.#push(c, e);
      this.#recount(c);
      if (thesisSeasonEnd(g, p, c, x.thesis, n)) {
        g.social?.notify?.(p.id, { kind: 'season', title: 'Titel „Vordenker“ freigeschaltet', text: 'Deine Saisonthese hat zwei Saisons nacheinander getroffen. Den Titel kannst du unter „Karriere“ im Profil zeigen – nur Ansehen, kein Geld.', action: { view: 'fortschritt', tab: 'career' } });
      }
      const rk = careerRank(c.points);
      const info = { season: n, pts: e.pts, raw: e.raw, cap: w.cap, capped: !!e.capped, parts: e.parts, total: c.points, title: rk.title, rankUp: rk.i > before, trophy: e.trophy };
      if (rc) rc.career = { pts: e.pts, total: c.points, title: rk.title, rankUp: rk.i > before };
      if (row?.data) row.data.career = info;
      if (rk.i > before) {
        const fr = Object.entries(FRAMES).find(([, f]) => f.rank === rk.i);
        if (fr) framesChanged = true;
        g.social?.notify?.(p.id, { kind: 'season', title: `Neuer Karriererang: ${rk.title}`, text: `${c.points} Karrierepunkte insgesamt.${fr ? ` Freigeschaltet: ${fr[1].label} für deinen Avatar.` : ''} Karrierepunkte bringen nur Ansehen – kein Startgeld.`, action: { view: 'fortschritt', tab: 'career' } });
      }
      if (e.rank === 1) framesChanged = true;
      g.markDirty(p);
    }
    if (n % YEAR_SEASONS === 0) this.#yearEnd(yearOf(n));
    if (rows?.length) { try { g.store.saveSeasonReviews(rows); } catch (err) { console.warn('[karriere] rückblick', err.message); } }
    if (framesChanged) this.broadcastFrames();
    g.metaDirty = true;
    return true;
  }

  /** Jahreswertung abschließen: Jahresmeister in die Ruhmeshalle */
  #yearEnd(y) {
    const g = this.g;
    const st = this.yearStandings(y);
    if (!st.rows.length || st.rows[0].pts <= 0) return null;
    const top = st.rows.slice(0, 3).map((r) => ({ rank: r.rank, name: r.name, pts: r.pts, avgPct: r.avgPct }));
    const entry = { year: y, from: st.from, to: st.to, ts: Date.now(), top };
    this.hall = [entry, ...this.hall.filter((h) => h.year !== y)].slice(0, 30);
    try { g.pai?.laudYear(entry); } catch (e) { console.warn('[laudatio]', e.message); }   // Laudatio (playerai.js)
    const champ = g.byName?.(top[0].name);
    if (champ?.career) {
      champ.career.yearWins = [...new Set([...(champ.career.yearWins ?? []), y])];
      g.markDirty(champ);
      g.social?.notify?.(champ.id, { kind: 'season', title: `Jahresmeister ${y}!`, text: `Mit ${top[0].pts} Karrierepunkten aus den Saisons ${st.from} bis ${st.to} stehst du in der Ruhmeshalle. Freigeschaltet: Meisterrahmen und Titel „Jahresmeister“.`, action: { view: 'fortschritt', tab: 'career' } });
    }
    try { g.addNews({ id: `career-year-${y}`, title: `Jahresmeister ${y}: ${top[0].name} mit ${top[0].pts} Karrierepunkten aus den Saisons ${st.from} bis ${st.to}`, source: 'Börse Wiborien', real: false, sentiment: 0.1, sectors: [], ts: Date.now() }, false); } catch { /* egal */ }
    return entry;
  }

  // ================================================================ Ranglisten
  #players() { return [...this.g.players.values()].filter((p) => !p.banned && !p.rival && p.career); }

  /** Ewige Rangliste (Karrierepunkte gesamt) */
  eternal(limit = 50) {
    const rows = this.#players().map((p) => {
      const c = p.career;
      return { name: p.name, pts: c.points, title: careerRank(c.points).title, rankI: careerRank(c.points).i, seasons: c.seasons.reduce((a, e) => a + (e.n ? 1 : e.legacy ?? 0), 0), best: c.best, avgPct: avgPercentile(c.seasons), frame: c.style?.frame ?? null, yearWins: (c.yearWins ?? []).length };
    }).filter((r) => r.pts > 0).sort((a, b) => b.pts - a.pts || (b.avgPct ?? 0) - (a.avgPct ?? 0) || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return { rows: rows.slice(0, limit), all: rows };
  }

  /** Jahreswertung: Summe der Saisonpunkte im Karrierejahr y (nur abgeschlossene Saisons) */
  yearStandings(y = yearOf(this.g.season.n)) {
    const { from, to } = yearSpan(y);
    const cur = this.g.season.n;
    const rows = this.#players().map((p) => {
      const list = p.career.seasons.filter((e) => e.n && e.n >= from && e.n <= to);
      return { name: p.name, pts: list.reduce((a, e) => a + (e.pts ?? 0), 0), seasons: list.length, avgPct: avgPercentile(list), frame: p.career.style?.frame ?? null };
    }).filter((r) => r.pts > 0).sort((a, b) => b.pts - a.pts || (b.avgPct ?? 0) - (a.avgPct ?? 0) || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.rank = i + 1; });
    // „abgeschlossen“ heißt gewertet: eine beim Neuaufsetzen der Börse abgebrochene Saison zählt nicht (sonst stünde
    // „1 von 4 abgeschlossen“ über „noch keine Saison abgeschlossen“)
    const scored = this.#scoredSet();
    const past = [];
    for (let k = from; k <= Math.min(to, cur - 1); k++) past.push(k);
    return { year: y, from, to, done: past.filter((k) => scored.has(k)).length, skipped: past.filter((k) => !scored.has(k)), rows };
  }

  /** Ranglisten-Ansicht (ewig, Jahr, Jahresmeister) mit eigener Position */
  board(p = null) {
    const et = this.eternal(50);
    const y = yearOf(this.g.season.n);
    const yr = this.yearStandings(y);
    const strip = (r) => ({ rank: r.rank, name: r.name, pts: r.pts, title: r.title, seasons: r.seasons, best: r.best, avgPct: r.avgPct, frame: r.frame, yearWins: r.yearWins });
    const mineE = p ? et.all.find((r) => r.name === p.name) ?? null : null;
    const mineY = p ? yr.rows.find((r) => r.name === p.name) ?? null : null;
    return {
      season: this.g.season.n, eternal: et.rows.map(strip), year: { ...yr, rows: yr.rows.slice(0, 50) }, hall: this.hall.slice(0, 12),
      me: p ? { eternal: mineE ? { rank: mineE.rank, pts: mineE.pts, of: et.all.length } : null, year: mineY ? { rank: mineY.rank, pts: mineY.pts, of: yr.rows.length } : null } : null,
    };
  }

  // ================================================================ Ansichten
  #titleOf(c) {
    const st = c.style?.title;
    if (!st) return careerRank(c.points).title;
    if (SPECIAL_TITLES[st] && this.#special(c, st)) return SPECIAL_TITLES[st];
    const m = /^r(\d+)$/.exec(st);
    if (m && Number(m[1]) <= careerRank(c.points).i) return CAREER_RANKS[Number(m[1])].title;
    return careerRank(c.points).title;
  }
  #special(c, id) { return id === 'sieger' ? c.seasons.some((e) => e.rank === 1) : id === 'meister' ? (c.yearWins ?? []).length > 0 : id === 'unternehmer' ? (c.entWins ?? []).length > 0 : id === 'profi' ? !!c.profi : id === 'serie' ? (c.firmSales ?? []).length >= 2 : id === 'these' ? !!c.thesisTitle : false; }

  /** Unternehmer des Jahres (firmleague.js): Unternehmerrahmen und Titel freischalten – nur Kosmetik */
  grantEntrepreneur(p, year) {
    const c = this.ensure(p);
    if (!c) return false;
    c.entWins = [...new Set([...(c.entWins ?? []), Number(year)])].sort((a, b) => a - b);
    this.g.markDirty?.(p);
    this.broadcastFrames();
    return true;
  }

  /** Stufe 10 erreicht (progress.js): Profiltitel „Börsenprofi“ freischalten */
  grantProfi(p) {
    const c = this.ensure(p);
    if (!c || c.profi) return;
    c.profi = Date.now();
    this.g.markDirty(p);
  }
  #frameOk(c, id) {
    const f = FRAMES[id];
    if (!f) return false;
    return f.special ? this.#special(c, f.special) : careerRank(c.points).i >= f.rank;
  }
  #frameOf(c) { const f = c.style?.frame; return f && this.#frameOk(c, f) ? f : null; }

  /** Öffentliche Karriere (Spielerprofil) */
  publicView(p) {
    const c = this.ensure(p);
    if (!c) return null;
    const rk = careerRank(c.points);
    const y = yearOf(this.g.season.n);
    const yPts = c.seasons.filter((e) => e.n && yearOf(e.n) === y).reduce((a, e) => a + e.pts, 0);
    const archive = c.seasons.filter((e) => e.n).slice(-40).reverse().map((e) => ({
      n: e.n, pts: e.pts, rank: e.rank, of: e.of, percentile: e.percentile, tier: e.tier, newTier: e.newTier, leagueChange: e.leagueChange,
      returnPct: e.returnPct, indexPct: e.indexPct, best: e.best, worst: e.worst, firm: e.firm, trophy: e.trophy, est: !!e.est,
    }));
    const legacy = c.seasons.find((e) => !e.n);
    return {
      points: c.points, rank: rk, ranks: CAREER_RANKS.map((r) => r.title), best: c.best, avgPct: avgPercentile(c.seasons),
      seasons: archive.length + (legacy?.legacy ?? 0), legacy: legacy ? { seasons: legacy.legacy, pts: legacy.pts } : null,
      year: { n: y, ...yearSpan(y), pts: yPts }, yearWins: c.yearWins ?? [], entWins: c.entWins ?? [], title: this.#titleOf(c), frame: this.#frameOf(c), archive, firmSales: (c.firmSales ?? []).length,
      thesis: (() => { try { return thesisView(this.g, p, null); } catch { return null; } })(),   // ab der Saisonmitte öffentlich
    };
  }

  /** Eigene Karriere: öffentlicher Teil, Punkte je Baustein, Korrekturen, Kosmetik, Zwischenstand, Saisonwechsel */
  view(p) {
    const c = this.ensure(p);
    if (!c) throw new Error('Computergesteuerte Rivalen haben keine Karriere');
    const pub = this.publicView(p);
    const details = Object.fromEntries(c.seasons.map((e) => [e.n ?? 0, { parts: e.parts, raw: e.raw, capped: !!e.capped }]));
    const rk = careerRank(c.points);
    let preview = null;
    try { preview = this.preview(p); } catch { preview = null; }
    const firm = (() => { try { const pf = this.g.firm?.firmOf(p.id); return pf ? { name: pf.name, symbol: pf.symbol ?? null } : null; } catch { return null; } })();
    return {
      ...pub, details, adj: (c.adj ?? []).slice(-20).reverse().map((a) => ({ ts: a.ts, delta: a.delta, why: a.why, season: a.season })),
      cap: this.weights().cap, on: this.on, preview, firm, thesis: thesisView(this.g, p, p),
      style: {
        frame: this.#frameOf(c), title: c.style?.title ?? null,
        frames: Object.entries(FRAMES).map(([id, f]) => ({ id, label: f.label, need: f.need, ok: this.#frameOk(c, id) })),
        titles: [...CAREER_RANKS.map((r, i) => ({ id: `r${i}`, label: r.title, ok: i <= rk.i, need: `${r.min} Karrierepunkte` })),
          ...Object.entries(SPECIAL_TITLES).map(([id, label]) => ({ id, label, ok: this.#special(c, id), need: FRAMES[id]?.need ?? TITLE_NEED[id] ?? '' }))],
      },
      seasonEnd: { n: this.g.season.n, endsAt: this.g.season.endsAt, hintDays: this.cfg.careerHintDays ?? 3 },
    };
  }

  /** Zwischenstand der laufenden Saison (voraussichtliche Punkte, wenn die Saison jetzt endete) */
  preview(p, review = null) {
    const g = this.g;
    const c = this.ensure(p);
    if (!c) return null;
    const n = g.season.n;
    const r = g.prog.rankOf(p.id);
    let lg = null;
    try { lg = g.prog.league(p); } catch { lg = null; }
    const me = lg?.table?.find((x) => x.me) ?? null;
    const lc = me ? (me.pos <= (lg.promote ?? 0) ? 'Aufstieg' : me.pos > lg.table.length - (lg.relegate ?? 0) ? 'Abstieg' : 'Klassenerhalt') : null;
    let rv = review;
    if (!rv) { try { rv = g.review.build(p, { live: true }); } catch { rv = null; } }
    let ranking = [];
    try { ranking = g.firm?.ranking?.() ?? []; } catch { ranking = []; }
    const rc = r ? { rank: r.rank, of: r.of, percentile: Math.round((1 - (r.rank - 1) / Math.max(1, r.of)) * 100), trades: p.trades ?? 0, tierIndex: lg?.tierIndex ?? p.league?.tier ?? 0, leaguePos: me?.pos ?? null, leagueN: lg?.table?.length ?? null, leagueChange: lc, returnPct: rv?.returnPct ?? 0 }
      : { rank: null, trades: p.trades ?? 0, returnPct: rv?.returnPct ?? 0 };
    const sc = g.prog.scoreOf?.(p.id);
    if (sc) Object.assign(rc, { scorePct: sc.scorePct, riskOn: !!g.prog.riskOn?.() });
    const { x } = this.#inputs(p, rc, rv, n, ranking);
    // laufende Saisonziele: nur, was gerade erreicht ist
    const gp = g.exp?.goals?.reviewPart?.(p, n);
    if (gp) { x.goalsHit = gp.hits ?? 0; x.goalsN = gp.list?.length ?? 0; }
    const res = seasonPoints(x, this.weights());
    return { season: n, pts: res.total, raw: res.raw, cap: res.cap, capped: res.capped, parts: res.parts.map(({ id, label, pts, why }) => ({ id, label, pts, why })) };
  }

  /** Kosmetik wählen: Rahmen und Profil-Titel (nur freigeschaltete) */
  setStyle(p, { frame, title } = {}) {
    const c = this.ensure(p);
    if (!c) throw new Error('Computergesteuerte Rivalen haben keine Karriere');
    c.style ??= { frame: null, title: null };
    if (frame !== undefined) {
      const f = frame === null || frame === '' ? null : String(frame);
      if (f && !this.#frameOk(c, f)) throw new Error('Dieser Rahmen ist noch nicht freigeschaltet');
      c.style.frame = f;
    }
    if (title !== undefined) {
      const t = title === null || title === '' ? null : String(title);
      if (t) {
        const m = /^r(\d+)$/.exec(t);
        const ok = m ? Number(m[1]) < CAREER_RANKS.length && Number(m[1]) <= careerRank(c.points).i : SPECIAL_TITLES[t] ? this.#special(c, t) : false;
        if (!ok) throw new Error('Dieser Titel ist noch nicht freigeschaltet');
      }
      c.style.title = t;
    }
    this.g.markDirty(p);
    this.broadcastFrames();
    return this.view(p);
  }

  /** Name → Rahmen für alle Avatare (nur gewählte, freigeschaltete Rahmen) */
  frames() {
    const out = {};
    for (const p of this.#players()) { const f = this.#frameOf(p.career); if (f) out[p.name] = f; }
    return out;
  }
  broadcastFrames() { try { this.g.broadcast?.({ type: 'frames', frames: this.frames() }); } catch { /* egal */ } }

  /** Kurzangaben für Ranglisten und Spielerliste */
  brief(p) {
    const c = p?.career;
    if (!c) return null;
    return { points: c.points, title: this.#titleOf(c), rank: careerRank(c.points).i };
  }

  // ================================================================ Spielleitung
  adminView(p) {
    if (!p) throw new Error('Spieler nicht gefunden');
    if (p.rival) throw new Error('Computergesteuerte Rivalen haben keine Karriere');
    const v = this.view(p);
    return { name: p.name, ...v, adj: (p.career.adj ?? []).slice().reverse(), weights: this.weights(), seasonsPlayed: p.seasonsPlayed ?? 1, bestReturn: p.bestReturn ?? 0 };
  }

  /**
   * Firmenverkauf nachbuchen (firmlegacy.js transfer): Die Übergabe läuft beim Saisonwechsel nach seasonEnd. Erst wenn
   * sie vollzogen ist, kommt der Baustein „Firmenverkauf“ in den Eintrag der Saison n (Deckel und Trophäe neu).
   */
  bookFirmSale(p, n, { pts = 0, why = '' } = {}) {
    if (!this.on || !(pts > 0)) return null;
    const c = this.ensure(p);
    if (!c) return null;
    const w = this.weights();
    const sale = { pts: Math.round(pts), why: why || 'Firma übergeben' };
    let e = c.seasons.find((x) => x.n === n);
    if (!e) {
      e = this.#entry(n, { firmSale: sale }, w);
      this.#push(c, e);
    } else {
      e.parts = [...(e.parts ?? []).filter((x) => x.id !== 'sale'), { id: 'sale', label: 'Firmenverkauf', pts: sale.pts, why: sale.why }];
      e.raw = e.parts.reduce((a, x) => a + (x.pts ?? 0), 0);
      e.pts = Math.min(w.cap, e.raw);
      e.capped = e.raw > w.cap || undefined;
      e.trophy = trophyOf(e);
    }
    this.#recount(c);
    this.g.markDirty?.(p);
    return e;
  }

  /** Fehlerkorrektur: Punkte nachträglich anpassen (mit Grund; Audit-Log über adminAction) */
  adjust(p, { delta, why } = {}, actor = 'Spielleitung') {
    if (!p) throw new Error('Spieler nicht gefunden');
    const c = this.ensure(p);
    if (!c) throw new Error('Computergesteuerte Rivalen haben keine Karriere');
    const d = Math.trunc(Number(delta));
    if (!Number.isFinite(d) || d === 0 || Math.abs(d) > 1000) throw new Error('Korrektur: ganze Zahl zwischen −1000 und 1000 (nicht 0)');
    const reason = cleanText(why, 200);
    if (reason.length < 3) throw new Error('Bitte einen Grund angeben (mindestens 3 Zeichen)');
    c.adj ??= [];
    c.adj.push({ ts: Date.now(), by: String(actor ?? ''), delta: d, why: reason, season: this.g.season.n });
    if (c.adj.length > 100) c.adj.shift();
    const before = c.points;
    this.#recount(c);
    this.g.markDirty(p);
    this.g.social?.notify?.(p.id, { kind: 'admin', title: 'Karrierepunkte korrigiert', text: `${d > 0 ? '+' : ''}${d} Punkte durch die Spielleitung: ${reason}. Neuer Stand: ${c.points}.`, action: { view: 'fortschritt', tab: 'career' } });
    return { player: p.name, delta: d, why: reason, before, after: c.points };
  }

  // ================================================================ Saisonwechsel erklären
  /** Länge eines Saisontags in ms (Echtzeit: Kalendertag, Turbo: Handelstag) */
  #dayLen() { return seasonMs(this.cfg) / Math.max(1, this.cfg.seasonDays ?? 1); }
  /** Tage bis Saisonende, wenn das Hinweisfenster offen ist (sonst null) */
  hintLeft(now = Date.now()) {
    const days = Number(this.cfg.careerHintDays ?? 3);
    if (!this.on || !(days > 0)) return null;
    const left = (this.g.season.endsAt ?? 0) - now;
    if (!(left > 0) || left > days * this.#dayLen()) return null;
    return Math.max(1, Math.ceil(left / this.#dayLen()));
  }

  /** Handelsschluss: einmal je Saison der Hinweis, was beim Saisonwechsel bleibt und was zurückgesetzt wird */
  dayClose(now = Date.now()) {
    const g = this.g;
    const left = this.hintLeft(now);
    if (left === null || this.hinted === g.season.n) return false;
    this.hinted = g.season.n;
    g.metaDirty = true;
    for (const p of g.players.values()) {
      if (p.banned || p.rival) continue;
      g.social?.notify?.(p.id, { kind: 'season', title: `Saison ${g.season.n} endet in ${left} Tag${left === 1 ? '' : 'en'}`, text: seasonChangeText(g, p), action: { view: 'fortschritt', tab: 'career' } });
    }
    return true;
  }
}

/** Erklärtext Saisonwechsel: was bleibt, was zurückgesetzt wird (Hinweis vor Saisonende) */
export function seasonChangeText(g, p) {
  let firm = false;
  try { firm = !!g.firm?.firmOf?.(p.id); } catch { firm = false; }
  const cash = (g.cfg.startCash ?? 100_000).toLocaleString('de-DE');
  return `Zurückgesetzt wird nur das Depot: alle starten wieder mit ${cash} € (Positionen, Orders, Hebelprodukte und Clan-Fonds werden zum Saisonende ausgebucht). `
    + `Es bleiben: Stufe und Erfahrung, Liga (mit Auf- oder Abstieg), Erfolge, Karrierepunkte, Trophäen und Archiv${firm ? '. Deine Firma und deine Gründerbeteiligung bleiben ebenfalls' : ', eine eigene Firma samt Gründerbeteiligung'}. Am Saisonende gibt es Karrierepunkte für Platzierung, Rendite gegen den WIBO-10, Liga, Saisonziele, Battles und Firma.`;
}

// „Mein Tag“: Hinweis in den letzten Tagen der Saison
registerTodo('career', (g, p) => {
  const left = g.career?.hintLeft?.();
  if (left === null || left === undefined || p.rival) return [];
  return [{ id: `career-season-${g.season.n}`, group: 'watch', icon: 'flag', title: `Saisonende in ${left} Tag${left === 1 ? '' : 'en'}: was bleibt, was neu startet`,
    detail: seasonChangeText(g, p), target: { view: 'fortschritt', tab: 'career' }, btn: 'Karriere ansehen' }];
});
