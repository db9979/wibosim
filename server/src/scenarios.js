// Szenario-Saisons: geben einer Saison eine Ausgangslage und ein Drehbuch (Ereignisse zu einem Anteil der Saison).
// Alles bleibt Spielmechanik – die Kurse entstehen weiterhin im Orderbuch, das Drehbuch setzt nur Anstöße.
import { SECTORS, MOOD_MAX } from './world.js';
import { clamp } from './util.js';

export const SCENARIOS = {
  normal: { title: 'Normale Saison', desc: 'Keine besondere Ausgangslage – Wirtschaft, Politik und Märkte entwickeln sich frei.' },
  zinswende: {
    title: 'Zinswende', desc: 'Die Inflation ist hartnäckig, die Zentralbank liegt mit dem Leitzins weit hinter der Kurve und muss kräftig anheben. Lange Anleihen und Wachstumswerte stehen unter Druck, Banken profitieren.',
    macro: { inflation: 4.6, rate: 1.75 }, eqShift: { inflation: 1.0 }, cbBias: 0.6,
    script: [
      { at: 0.1, news: 'Notenbank-Präsidentin: „Wir werden tun, was nötig ist, um die Inflation zu besiegen“', sentiment: -0.3 },
      { at: 0.5, news: 'Inflation fällt erstmals seit Monaten – Hoffnung auf ein Ende der Zinserhöhungen', sentiment: 0.4, eqShift: { inflation: -0.6 } },
    ],
  },
  kiblase: {
    title: 'KI-Blase', desc: 'Euphorie um künstliche Intelligenz: Technologiewerte notieren weit über ihrem inneren Wert. Wer rechtzeitig aussteigt, gewinnt – doch wann platzt die Blase?',
    mis: { tech: 0.35 }, sectorMood: { tech: 0.7 }, sentiment: 0.4,
    script: [
      { at: 0.25, news: 'Rechenzentren-Boom: Bestellungen für KI-Chips auf Rekordniveau', sentiment: 0.5, sectors: ['tech'], mis: { tech: 0.1 } },
      { at: 0.6, news: 'KI-Ernüchterung: Großkunden kürzen Investitionen in Rechenzentren drastisch', sentiment: -0.9, sectors: ['tech'], mis: { tech: -0.45 }, shock: { tech: -0.12 } },
    ],
  },
  energiekrise: {
    title: 'Energiekrise', desc: 'Lieferausfälle treiben Öl- und Gaspreis, die Inflation steigt, energieintensive Branchen leiden. Die Politik ringt um Entlastungen.',
    macro: { inflation: 3.9, gdp: 0.3 }, oil: 0.35, gas: 0.2, gasGap: -0.06, sectorMood: { energy: 0.4, industry: -0.4, auto: -0.3 },
    script: [
      { at: 0.3, oil: 0.2, gas: 0.12, news: 'Pipeline-Störung: Öl- und Gaspreis klettern auf ein Mehrjahreshoch' },
      { at: 0.7, oil: -0.3, gas: -0.25, gasGap: 0.04, news: 'Neue Förderquellen und Flüssiggas-Terminals erschlossen – Energiepreise entspannen sich', sentiment: 0.3 },
    ],
  },
  rezession: {
    title: 'Rezession', desc: 'Die Wirtschaft schrumpft, die Arbeitslosigkeit steigt. Defensive Werte sind gefragt, die Zentralbank senkt die Zinsen – und die Regierung gerät unter Druck.',
    macro: { gdp: -0.8, unemployment: 7.2 }, regime: 'recession', sentiment: -0.4, cbBias: -0.3,
    script: [
      { at: 0.4, news: 'Konjunkturpaket im Gespräch: Regierung kündigt Investitionsoffensive an', sentiment: 0.3 },
    ],
  },
  schuldenkrise: {
    title: 'Schuldenkrise', desc: 'Wiborien ist hoch verschuldet, die Ratingagenturen werden nervös. Risikoaufschläge steigen, Banken und lange Anleihen wackeln – gelingt die Konsolidierung?',
    budget: { debt: 112, structural: 2.6 }, sentiment: -0.2, sectorMood: { banks: -0.4 },
    script: [
      { at: 0.3, news: 'Ratingagentur Meridian setzt Wiborien auf die Beobachtungsliste', sentiment: -0.4, sectors: ['banks'] },
      { at: 0.65, news: 'Regierung legt Sparpaket vor – Anleger fassen wieder Vertrauen', sentiment: 0.4, budget: { structural: -1.5 } },
    ],
  },
};

export function scenarioList() { return Object.fromEntries(Object.entries(SCENARIOS).map(([k, v]) => [k, { title: v.title, desc: v.desc }])); }

export function pickScenario(setting) {
  if (setting === 'zufall') {
    const keys = Object.keys(SCENARIOS);
    return keys[Math.floor(Math.random() * keys.length)];
  }
  return SCENARIOS[setting] ? setting : 'normal';
}

/** Ausgangslage anwenden (bei Saisonstart oder per Admin) */
export function applyScenario(g, id) {
  if (!SCENARIOS[id]) id = 'normal';
  // Dasselbe Szenario ein zweites Mal würde Fehlbewertung, Stimmung und Ölschock verdoppeln und das Drehbuch neu starten
  if (g.season.scenario?.id === id && id !== 'normal') throw new Error('Dieses Szenario ist in dieser Saison bereits aktiv');
  const sc = SCENARIOS[id];
  const m = g.macro;
  g.season.scenario = { id, title: sc.title, desc: sc.desc, done: [] };
  g.causes?.set(`Szenario: ${sc.title}`);
  m.cbBias = sc.cbBias ?? 0;
  g.econ.revalue(() => {
    Object.assign(m, sc.macro ?? {});
    if (sc.macro) m.published = { ...m.published, ...sc.macro, ts: Date.now() };
    if (sc.regime) m.regime = sc.regime;
  });
  step(g, sc);
  g.log('season', `Szenario dieser Saison: ${sc.title} – ${sc.desc}`);
}

/** Ein Schritt (Ausgangslage oder Drehbuch-Ereignis) */
function step(g, ev) {
  const m = g.macro;
  for (const [k, v] of Object.entries(ev.eqShift ?? {})) if (k in m.eqShift) m.eqShift[k] += v;
  if (ev.sentiment) m.sentiment = clamp(m.sentiment + ev.sentiment, -MOOD_MAX, MOOD_MAX);
  for (const [k, v] of Object.entries(ev.sectorMood ?? {})) if (SECTORS[k]) m.sectorMood[k] = clamp(m.sectorMood[k] + v, -1, 1);
  for (const [sec, v] of Object.entries(ev.mis ?? {})) for (const s of g.stocks.values()) if (s.sector === sec) s.mis = (s.mis ?? 0) + v;
  for (const [sec, v] of Object.entries(ev.shock ?? {})) for (const s of g.stocks.values()) if (s.sector === sec) { g.econ.shiftFair(s, 1 + v); g.econ.bumpVol(s, 2.5); }
  if (ev.oil) g.assets.oilShock(ev.oil, ev.news);
  // Gas: eigene Meldung nur, wenn das Ereignis nicht schon als Ölschock gemeldet wurde
  if (ev.gas) g.assets.gasShock(ev.gas, ev.news, ev.gasGap ?? 0, !ev.oil);
  if (ev.budget && g.gov) {
    const b = g.gov.budget;
    if (ev.budget.debt !== undefined) b.debt = ev.budget.debt;
    if (ev.budget.structural !== undefined) b.structural = ev === SCENARIOS[g.season.scenario?.id] ? ev.budget.structural : b.structural + ev.budget.structural;
  }
}

/** Drehbuch: fällige Ereignisse auslösen (zur Vorbörse) */
export function runScript(g) {
  const sc = SCENARIOS[g.season.scenario?.id];
  if (!sc?.script) return;
  const prog = (Date.now() - g.season.startedAt) / Math.max(1, g.season.endsAt - g.season.startedAt);
  const done = (g.season.scenario.done ??= []);
  sc.script.forEach((ev, i) => {
    if (done.includes(i) || prog < ev.at) return;
    done.push(i);
    // Kursursachen (causes.js): Drehbuch-Schritte zählen als Szenario, nicht als Konjunkturdaten der Vorbörse
    if (g.causes?.with) g.causes.with(`Szenario: ${sc.title}`, () => step(g, ev)); else step(g, ev);
    if (ev.news && !ev.oil && !ev.gas) g.addNews({ id: `scn-${Date.now()}-${i}`, title: ev.news, source: 'Wirtschaftsredaktion', real: false, sentiment: ev.sentiment ?? 0, sectors: ev.sectors ?? [], ts: Date.now() }, !ev.shock);
    g.metaDirty = true;
  });
}

/**
 * Stimmung für ein simuliertes Vorjahr (Neuaufsetzen der Börse, prehistory.js): Das Jahr wird in vier Abschnitte
 * geteilt, jeder Abschnitt ist eine Saison mit einem Szenario aus SCENARIOS. `start` setzt die Ausgangslage
 * (gleiche Bausteine wie ein Drehbuch-Ereignis), `drift` gibt der Börsenstimmung eine Grundrichtung.
 */
export const YEAR_MOODS = {
  gemischt: { title: 'Gemischt (Zufall)', desc: 'Jedes Quartal bekommt zufällig eine Lage – mal ruhig, mal mit Krise oder Blase.', phases: ['zufall', 'zufall', 'zufall', 'zufall'] },
  ruhig: { title: 'Ruhiges Jahr', desc: 'Keine besonderen Krisen: Konjunktur, Zinsen und Politik entwickeln sich frei.', phases: ['normal', 'normal', 'normal', 'normal'], start: { sentiment: 0.05 } },
  boom: {
    title: 'Boomjahr', desc: 'Kräftiges Wachstum, gute Stimmung, Technologiewerte gefragt – mit einer Überhitzung im Herbst.',
    phases: ['normal', 'normal', 'kiblase', 'normal'],
    start: { macro: { gdp: 2.6, unemployment: 4.4 }, sentiment: 0.35, sectorMood: { tech: 0.3, industry: 0.2, consumer: 0.2, banks: 0.15 } }, drift: 0.25,
  },
  krise: {
    title: 'Krisenjahr', desc: 'Energieschock, Rezession und eine Schuldenkrise – erst gegen Jahresende stabilisiert sich die Lage.',
    phases: ['energiekrise', 'rezession', 'schuldenkrise', 'normal'], start: { sentiment: -0.2 }, drift: -0.15,
  },
};

export function moodList() { return Object.fromEntries(Object.entries(YEAR_MOODS).map(([k, v]) => [k, { title: v.title, desc: v.desc }])); }

/** Szenario des Abschnitts k (0–3) einer Jahresstimmung */
export function moodPhase(moodId, k) {
  const m = YEAR_MOODS[moodId] ?? YEAR_MOODS.gemischt;
  return pickScenario(m.phases[Math.min(k, m.phases.length - 1)]);
}

/** Ausgangslage einer Jahresstimmung anwenden (zu Beginn der Simulation) */
export function applyMoodStart(g, moodId) {
  const sc = YEAR_MOODS[moodId]?.start;
  if (!sc) return;
  g.econ.revalue(() => { Object.assign(g.macro, sc.macro ?? {}); });
  step(g, sc);
}

/** Grundrichtung der Börsenstimmung einer Jahresstimmung halten (zur Vorbörse, sanft) */
export function moodDrift(g, moodId) {
  const d = YEAR_MOODS[moodId]?.drift;
  if (!d) return;
  g.macro.sentiment = clamp(g.macro.sentiment + (d - g.macro.sentiment) * 0.05, -MOOD_MAX, MOOD_MAX);
}
