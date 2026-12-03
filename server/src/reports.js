// E-Mail-Berichte (nur wer sie im Profil abonniert hat): Morgenbriefing zur Vorbörse, Tagesbericht nach Handelsschluss.
import { sendMail, mailEnabled } from './mailer.js';
import { fmt } from './util.js';

const pct = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(2).replace('.', ',')} %`;

export function morning(g) {
  if (!mailEnabled()) return;
  for (const p of g.players.values()) {
    if (p.banned || !p.email || !p.notify?.morning) continue;
    const b = g.briefing(p);
    const lines = [
      `Guten Morgen ${p.name},`, '',
      `Handelstag ${g.day} – ${b.phaseText}`, '',
      'Heute im Kalender:', ...(b.today.length ? b.today.map((e) => `  • ${e.title}`) : ['  (keine Termine)']), '',
      'Wichtige Nachrichten seit Handelsschluss:', ...(b.news.length ? b.news.slice(0, 6).map((n) => `  • ${n.title}`) : ['  (keine)']), '',
      'Deine Positionen:', ...(b.holdings.length ? b.holdings.map((h) => `  • ${h.symbol}: ${h.qty} Stück, Schluss ${fmt(h.prevClose)} €${h.indicative ? `, vorbörslich ${fmt(h.indicative)} €` : ''}`) : ['  (keine)']),
    ];
    sendMail(p.email, `Morgenbriefing Handelstag ${g.day}`, lines.join('\n'));
  }
}

export function daily(g) {
  if (!mailEnabled()) return;
  const idx = g.index();
  for (const p of g.players.values()) {
    if (p.banned || !p.email || !p.notify?.daily) continue;
    const eq = g.equity(p);
    const day = eq / Math.max(1, p.dayStartEquity ?? g.cfg.startCash) - 1;
    const rank = g.prog.rankOf(p.id);
    const lines = [
      `Hallo ${p.name},`, '',
      `Handelsschluss Tag ${g.day}: WIBO-10 ${fmt(idx.value)} (${pct(idx.change)})`,
      `Dein Depot: ${fmt(eq)} € (${pct(day * 100)} heute, ${pct((eq / g.cfg.startCash - 1) * 100)} in der Saison)`,
      rank ? `Rang ${rank.rank} von ${rank.of}` : `Noch nicht in der Wertung (mind. ${g.cfg.minTradesRanked} Trades)`,
    ];
    sendMail(p.email, `Tagesbericht Handelstag ${g.day}`, lines.join('\n'));
  }
}
