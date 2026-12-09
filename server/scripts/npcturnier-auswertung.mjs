// Auswertung des Anleger-Turniers (scripts/npcturnier.mjs): node scripts/npcturnier-auswertung.mjs out.json
import fs from 'node:fs';
const { A, raw } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const q = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
const f = (x, d = 1) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const pc = (x, d = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${f(Math.abs(x) * 100, d)} %` : '–');
const LABEL = {
  cash: 'Nur Bargeld', index: 'Kaufen & Halten (Index)', gleich: 'Kaufen & Halten (gleichgewichtet)', momentum: 'Trendfolger (Top 3, 5 Tage)', random: 'Zufallshändler',
  aktivist: 'Aktivist-Mitläufer (stimmt mit Ja)', aktivist0: 'Aktivist-Mitläufer ohne Stimme', wende: 'Wende-Wetter (Niedergang mit Umbau/neuem Vorstand)', wende_naiv: 'Wende-Wetter naiv (jeder Niedergang)', prognose: 'Prognose-Händler (Anhebung, „Kaufen“)',
  prognose_k: 'Prognose-Gegenläufer (Senkung)', produkt: 'Produkt-Termin-Spieler (≥ 70 %, 5 Tage vorher)', produkt_alle: 'Produkt-Termin, jeder Termin ab Ankündigung',
};
const rows = [];
for (const r of raw) for (const s of r.seasons) {
  const idx = s.rows.find((x) => x.strat === 'index')?.ret ?? s.idx;
  for (const x of s.rows) rows.push({ ...x, seed: r.seed, n: s.n, idxRet: idx });
}
const STR = Object.keys(LABEL).filter((k) => rows.some((x) => x.strat === k));
const out = [];
const P = (s) => out.push(s);
const row = (c) => P(`| ${c.join(' | ')} |`);
const head = (c) => { row(c); row(c.map(() => '---')); };
P(`${raw.length} Seeds × ${A.seasons} Saisons (je Saison zurückgesetzt), ${rows.length} Saisonergebnisse. Einstellungen: ${JSON.stringify(A.overrides)}`);
P('');
head(['Strategie', 'n', 'Ø Rendite', 'SD', 'Median', 'P(Verlust)', 'Ø gegen Index', 'Ø investiert', 'Ø Rendite − investiert × Index', 'Einstiege je Saison', 'Ø je Trade', 'Treffer']);
const res = {};
for (const k of STR) {
  const a = rows.filter((x) => x.strat === k);
  const rets = a.map((x) => x.ret);
  const ex = a.map((x) => x.ret - x.idxRet);
  const alpha = a.map((x) => x.ret - x.expo * x.idxRet);
  const trades = raw.flatMap((r) => r.counts.wins?.[k] ?? []);
  const entries = raw.reduce((s, r) => s + (r.counts.entries?.[k] ?? 0), 0) / Math.max(1, a.length);
  res[k] = { mean: mean(rets), sd: sd(rets), ploss: rets.filter((x) => x < 0).length / a.length };
  row([LABEL[k], a.length, pc(mean(rets)), f(sd(rets) * 100, 1), pc(q(rets, 0.5)), `${f(res[k].ploss * 100, 0)} %`, pc(mean(ex)), `${f(mean(a.map((x) => x.expo)) * 100, 0)} %`, `${pc(mean(alpha))} ± ${f(sd(alpha) / Math.sqrt(a.length) * 100, 1)}`, f(entries, 1), trades.length ? `${pc(mean(trades), 2)} (n=${trades.length})` : '–', trades.length ? `${f(trades.filter((x) => x > 0).length / trades.length * 100, 0)} %` : '–']);
}
P('');
const sum = (k) => raw.reduce((s, r) => s + (r.counts[k] ?? 0), 0);
P(`Signale gesamt: Aktivisten-Einstiege ${sum('act')} (Stimmen ${sum('actVote')}), Niedergang-Käufe ${sum('niedergang')} (Ausstieg in Erneuerung ${sum('wendeOk')}), Anhebungen ${sum('raise')}, Hochstufungen „Kaufen“ ${sum('arBuy')}, Senkungen ${sum('cut')}, Produkttermine ≥ 70 % ${sum('prodAnn')}.`);
const npcSum = (grp, k) => raw.reduce((s, r) => s + (r.npc?.[grp]?.[k] ?? 0), 0) / raw.length;
P(`Je Lauf (Ø): Kampagnen ${f(npcSum('act', 'start'))} (Erfolg ${f(npcSum('act', 'erfolg'))}, gescheitert ${f(npcSum('act', 'gescheitert'))}), Prognose angehoben ${f(npcSum('guide', 'angehoben'))} / gesenkt ${f(npcSum('guide', 'gesenkt'))}, Produkttermine ${f(npcSum('prod', 'announced'))} (entschieden ${f(npcSum('prod', 'resolved'))}, Überraschungen ${f(npcSum('prod', 'surprise'))}), Phasenwechsel ${f(npcSum('strat', 'phase'))}.`);
const evAll = raw.flatMap((r) => r.events ?? []);
if (evAll.length) {
  P('');
  P('Ereignisstudie (Kurs gegen den gleichgewichteten Durchschnitt aller Computerfirmen ab der ersten Handelsgelegenheit nach dem Ereignis; Mittel ± Standardfehler, Median bei +20):');
  P('');
  head(['Ereignis', 'n', '+1 Tag', '+5 Tage', '+10 Tage', '+20 Tage', 'Median +20']);
  const types = [...new Set(evAll.map((e) => e.type))].sort();
  for (const t of types) {
    const a = evAll.filter((e) => e.type === t);
    const cell = (h) => { const v = a.map((e) => e.r[h]).filter(Number.isFinite); return v.length ? `${pc(mean(v), 2)} ± ${f(sd(v) / Math.sqrt(v.length) * 100, 2)}` : '–'; };
    row([t, a.length, cell(1), cell(5), cell(10), cell(20), pc(q(a.map((e) => e.r[20]).filter(Number.isFinite), 0.5), 2)]);
  }
}
const ph = {};
for (const r of raw) for (const [k, v] of Object.entries(r.phases ?? {})) ph[k] = (ph[k] ?? 0) + v;
if (Object.keys(ph).length) P(`\nPhasenwechsel gesamt (${raw.length} Läufe): ${JSON.stringify(ph)}`);
const errs = {};
for (const r of raw) for (const [k, v] of Object.entries(r.errors ?? {})) errs[k] = (errs[k] ?? 0) + v;
if (Object.keys(errs).length) P(`Fehler: ${JSON.stringify(errs).slice(0, 800)}`);
console.log(out.join('\n'));
