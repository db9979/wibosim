// Saisonrückblick als Erzähltext (Team Bühne): ein persönlicher Absatz zur Saison eines Spielers.
// Vorlage = regelbasierter Text aus den Kennzahlen des Rückblicks (seasonreview.js); das Sprachmodell formuliert ihn
// auf Wunsch lebendiger, bekommt aber nur dieselben Zahlen und Namen (stage.js).
import { hash } from './stagepolitics.js';

const n1 = (x, d = 1) => (Math.round(Math.abs(Number(x) || 0) * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const sp = (x, d = 1) => `${Number(x) >= 0 ? '+' : '−'}${n1(x, d)} %`;
const eur = (x) => `${Math.round(Math.abs(Number(x) || 0)).toLocaleString('de-DE')} €`;
const pick = (arr, seed) => arr[hash(seed) % arr.length];

/** Erzähltext aus den Kennzahlen (rein, testbar). r = Ergebnis von SeasonReview.build() */
export function reviewStoryTemplate(r) {
  const seed = `${r.name}|${r.season}|${r.live ? 'l' : 'e'}`;
  const t = [];
  const done = r.live ? 'steht' : 'stand';
  if (!r.orders && !r.fills) {
    t.push(r.live
      ? `Saison ${r.season} läuft – und ${r.name} schaut bisher nur zu. Der ${r.indexName} ${done} bei ${sp(r.indexPct)}.`
      : `Saison ${r.season} hat ${r.name} von der Tribüne verfolgt: kein einziger Trade, während der ${r.indexName} ${sp(r.indexPct)} schaffte.`);
    t.push(r.live ? 'Noch ist genug Zeit für den ersten Auftrag.' : 'Die nächste Saison wartet – mit frischem Startkapital.');
    return t.join(' ');
  }
  const beat = r.alpha >= 0.05, even = Math.abs(r.alpha) < 0.05;
  const opener = r.returnPct >= 10 ? ['Was für eine Saison', 'Eine Saison zum Einrahmen', 'Das war ein Ausrufezeichen']
    : r.returnPct >= 0 ? ['Eine solide Saison', 'Saison mit Plus', 'Unterm Strich ein Gewinn']
      : r.returnPct > -10 ? ['Eine zähe Saison', 'Nicht jede Saison ist ein Fest', 'Ein Lehrjahr mit kleinem Minus'] : ['Eine Saison zum Vergessen', 'Harte Wochen an der Börse', 'Das tat weh'];
  t.push(`${pick(opener, seed)}: ${r.name} ${r.live ? 'liegt' : 'beendet'} Saison ${r.season} ${r.live ? 'bisher ' : ''}bei ${sp(r.returnPct, 2)}${even ? `, fast genau wie der ${r.indexName}` : beat ? ` und damit ${n1(r.alpha)} Prozentpunkte vor dem ${r.indexName}` : `, ${n1(r.alpha)} Prozentpunkte hinter dem ${r.indexName}`}.`);
  if (r.rank) t.push(r.live ? `Aktuell reicht das für Platz ${r.rank} von ${r.of}${r.bestRank && r.bestRank < r.rank ? ` – zwischenzeitlich war es sogar Platz ${r.bestRank}` : ''}.`
    : `Am Ende steht Platz ${r.rank} von ${r.of}${r.bestRank && r.bestRank < r.rank ? `, bester Zwischenstand war Platz ${r.bestRank}` : ''}${r.leagueChange ? ` (${r.leagueChange})` : ''}.`);
  if (r.best) t.push(`Der beste Griff: ${r.best.name} mit ${eur(r.best.pnl)} ${r.best.kind === 'open' ? 'Buchgewinn' : 'Gewinn'}${r.best.pct !== null && r.best.pct !== undefined ? ` (${sp(r.best.pct)})` : ''}.`);
  if (r.worst) t.push(`${pick(['Weniger glücklich lief', 'Daneben ging', 'Teuer wurde'], `${seed}|w`)} ${r.worst.name} mit ${eur(r.worst.pnl)} Verlust.`);
  if (r.bestOpen) t.push(`Noch offen: ${r.bestOpen.name} mit ${eur(r.bestOpen.pnl)} Buchgewinn${r.bestOpen.pct !== null && r.bestOpen.pct !== undefined ? ` (${sp(r.bestOpen.pct)})` : ''}${r.live ? ' – realisiert ist das noch nicht' : ', zum Saisonende bewertet'}.`);
  if (r.top && r.top.fills >= 3 && (!r.best || r.top.symbol !== r.best.symbol)) t.push(`Am häufigsten gehandelt: ${r.top.name} (${r.top.fills} Ausführungen).`);
  if (r.maxDrawdown >= 10 && r.returnPct > 0) t.push(`Zwischendurch ging es um ${n1(r.maxDrawdown)} % vom Höchststand abwärts – die Nerven haben gehalten.`);
  const title = r.titles?.[0];
  if (title && title.id !== 'solide') t.push(`Der Titel der Saison: „${title.title}“.`);
  if (r.achievements?.length) t.push(`Dazu ${r.achievements.length === 1 ? 'ein neuer Erfolg' : `${r.achievements.length} neue Erfolge`}.`);
  return t.join(' ');
}

/** Daten für den Offline-Text 'stageReview' (offtext/corpus/c-spieler/erlebnis.js): dieselben Kennzahlen wie die Vorlage */
export function reviewStoryData(r) {
  const op = (x) => x.pct !== null && x.pct !== undefined;
  const best = r.best ? { name: r.best.name, pnlT: eur(r.best.pnl), pctT: op(r.best) ? sp(r.best.pct) : null, offen: r.best.kind === 'open' } : null;
  const title = r.titles?.[0];
  return {
    name: r.name, season: r.season, live: !!r.live, days: r.days ?? null, indexName: r.indexName, indexT: sp(r.indexPct, 2), retT: sp(r.returnPct, 2), ret: r.returnPct,
    alphaT: n1(r.alpha), beat: r.alpha >= 0.05, even: Math.abs(r.alpha) < 0.05,
    rank: r.rank ?? null, of: r.of ?? null, bestRank: r.bestRank ?? null, leagueChange: r.live ? null : r.leagueChange ?? null,
    best, worst: r.worst ? { name: r.worst.name, pnlT: eur(r.worst.pnl) } : null,
    bestOpen: r.bestOpen ? { name: r.bestOpen.name, pnlT: eur(r.bestOpen.pnl), pctT: op(r.bestOpen) ? sp(r.bestOpen.pct) : null } : null,
    top: r.top && r.top.fills >= 3 && (!r.best || r.top.symbol !== r.best.symbol) ? { name: r.top.name, fills: r.top.fills } : null,
    ddT: r.maxDrawdown >= 10 && r.returnPct > 0 ? `${n1(r.maxDrawdown)} %` : null,
    titel: title && title.id !== 'solide' ? title.title : null, erfolge: r.achievements?.length ?? 0, ohneTrade: !r.orders && !r.fills,
  };
}

/** Datenblock für das Sprachmodell (nur Kennzahlen und Namen aus dem Rückblick) */
export function reviewFacts(r) {
  const tr = (x, lbl) => (x ? `${lbl}: ${x.name}, ${x.pnl >= 0 ? '+' : '−'}${eur(x.pnl)}${x.pct !== null && x.pct !== undefined ? ` (${sp(x.pct)})` : ''}${x.kind === 'open' ? ', offene Position' : ''}` : `${lbl}: keiner`);
  return `Spielername: ${r.name}
Saison: ${r.season} (${r.live ? `läuft noch, ${r.days} Handelstage bisher` : `beendet, ${r.days} Handelstage`})
Rendite: ${sp(r.returnPct, 2)} · Leitindex ${r.indexName}: ${sp(r.indexPct, 2)} · Abstand: ${r.alpha >= 0 ? '+' : '−'}${n1(r.alpha)} Prozentpunkte
Platz: ${r.rank ? `${r.rank} von ${r.of}${r.bestRank ? `, bester Platz ${r.bestRank}` : ''}` : 'nicht in der Wertung'}${r.leagueChange ? ` · Liga: ${r.leagueChange}` : ''}
${tr(r.best, 'Bester Trade')}
${tr(r.worst, 'Größter Fehlgriff')}
${tr(r.bestOpen, 'Größter Buchgewinn (offen)')}
${tr(r.worstOpen, 'Größter Buchverlust (offen)')}
Meistgehandelt: ${r.top ? `${r.top.name} (${r.top.fills} Ausführungen)` : 'keine'}
Orders: ${r.orders} · Trefferquote: ${r.closed ? `${Math.round(r.winRate * 100)} %` : '–'} · Größter Rückgang: ${n1(r.maxDrawdown)} %
Dividenden: ${eur(r.dividends)} · Gebühren: ${eur(r.fees)} · Steuern: ${eur(r.taxes)}
Titel: ${(r.titles ?? []).map((x) => x.title).join(', ') || 'keine'}
Erfolge: ${(r.achievements ?? []).map((a) => a.title).slice(0, 6).join(', ') || 'keine'}`;
}
