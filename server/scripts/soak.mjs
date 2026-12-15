// Langlauf der Prüf-Simulation (Invarianten): `npm run soak -- --days 60 --seed 7 [--players 12] [--check day|tick] [--news flut|mix]`
// Läuft ein Spiel im Zeitraffer mit allen Ereignisarten (siehe test/soak-run.js) und prüft nach jedem Takt bzw. Tag
// Geldmenge, Stückzahlen, Orderbuch, Verweise auf eingestellte Aktien, Indizes, Logo-Pool und Neustarts. Dazu
// Marktprüfungen (test/soak-run.js MARKET_LIMITS): Indexrendite, Index-Tagesschwankung, Unterbrechungen je Tag, Abstand
// zum inneren Wert, Bestand des Market Makers – Warnung außerhalb des Rahmens, Verstoß bei grobem Ausreißer. --news flut
// (Standard): Stressprobe mit nächtlichen Fluten schlechter Meldungen, die Indexrendite ist dort nur ein Hinweis; --news mix:
// gute und schlechte Meldungen zu gleichen Teilen, alle Marktprüfungen hart. Gleicher Seed = gleicher Lauf (Uhr des Laufs).
// Exit-Code 1 bei Verstößen.
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({
  options: {
    days: { type: 'string', default: '40' }, seed: { type: 'string', default: String(Date.now() % 100000) },
    players: { type: 'string', default: '10' }, check: { type: 'string', default: 'tick' },
    restart: { type: 'string', default: '4' }, crash: { type: 'string', default: '7' }, season: { type: 'string', default: '' },
    quiet: { type: 'boolean', default: false }, json: { type: 'boolean', default: false }, news: { type: 'string', default: 'flut' },
  },
});
const days = Number(a.days);
const { runSoak } = await import('../test/soak-run.js');
if (!['flut', 'mix'].includes(a.news)) { console.error('--news flut|mix'); process.exit(2); }
console.log(`Prüf-Simulation: ${days} Handelstage, Seed ${a.seed}, ${a.players} Spieler, Prüfung je ${a.check === 'day' ? 'Tag' : 'Takt'}, Nachrichten ${a.news === 'mix' ? 'normaler Mix' : 'Stressprobe (Meldungsflut)'}`);
let rep;
try {
  rep = await runSoak({
    days, seed: Number(a.seed), players: Number(a.players), news: a.news, checkEvery: a.check, restartEvery: Number(a.restart), crashEvery: Number(a.crash),
    seasonAt: a.season === '' ? Math.floor(days * 0.7) : Number(a.season), log: a.quiet ? () => {} : (t) => console.log(t),
  });
} catch (e) {
  console.error(`\nINVARIANTE VERLETZT (Seed ${a.seed}): ${e.message}`);
  if (process.env.SOAK_STACK) console.error(e.stack);
  process.exit(1);
}
if (a.json) console.log(JSON.stringify(rep, null, 2));
else {
  console.log('\nEreignisse:', rep.events);
  console.log('Buchungsarten:', rep.kinds);
  console.log('Geldflüsse (Quellen +, Senken −):', rep.flows);
  console.log('Abgelehnte Aktionen (häufigste):', Object.fromEntries(Object.entries(rep.errors).sort((x, y) => y[1] - x[1]).slice(0, 12)));
  const last = rep.meta.at(-1);
  console.log(`Meta-Snapshot zuletzt ${(last.bytes / 1024).toFixed(0)} kB, Wachstum ${rep.metaGrowthPerDay ? `${(rep.metaGrowthPerDay / 1024).toFixed(1)} kB/Tag` : '–'}, größter Spieler ${(last.maxPlayer / 1024).toFixed(0)} kB`);
  console.log('Meta-Snapshot nach Teilen (kB):', rep.metaParts);
  if (rep.market) { console.log('Marktprüfungen:'); for (const b of rep.market.befunde) console.log(`  [${{ ok: 'OK', hinweis: 'HINWEIS', warn: 'WARNUNG' }[b.stufe] ?? 'VERSTOSS'}] ${b.name}: ${b.text}`); }
  if (rep.gap) console.log(`Eröffnungslücken geprüft: ${rep.gap.n}, größte WIBO-10-Lücke ${rep.gap.maxGap.toFixed(2)} %, größter Nachrichtenanteil ${rep.gap.maxNews.toFixed(2)} % (Grenze ${rep.gap.limit.toFixed(2)} %)`);
  console.log(`${rep.steps} Takte, ${rep.fills} Buchungen, ${rep.restarts} Neustarts, ${rep.crashes} Abstürze, ${rep.ipos} Börsengänge, ${rep.delisted} Rückzüge, ${rep.listed} gelistete Aktien, ${rep.rivals} Rivalen, ${rep.seconds.toFixed(1)} s`);
}
for (const w of rep.notes ?? []) console.log(`HINWEIS ${w}`);
for (const w of rep.warnings) console.log(`WARNUNG ${w}`);
if (rep.fails.length) { console.error(`\n${rep.fails.length} Verstöße (Seed ${a.seed}):`); for (const f of rep.fails.slice(0, 30)) console.error(` - ${f}`); process.exit(1); }
console.log('\nAlle Invarianten erfüllt.');
