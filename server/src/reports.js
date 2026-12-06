// E-Mail-Berichte (nur wer sie im Profil abonniert hat): Morgenbriefing zur Vorbörse, Tagesbericht nach Handelsschluss.
import { sendMail, mailEnabled } from './mailer.js';
import { settings } from './settings.js';
import { pct, eur, num, move } from './mailtpl.js';
import { GROUPS } from './todo.js';

const UNSUB = (what) => `Du erhältst den ${what}, weil du ihn im Profil abonniert hast – abbestellen unter Profil → Benachrichtigungen.`;
// Mails: farbiger Punkt je Terminart statt Icon (SVG/Emojis werden in Mailprogrammen uneinheitlich dargestellt)
const CAL_DOT = { earnings: '#6ea8ff', exdiv: '#19c37d', macro: '#a78bfa', cb: '#d6ad4c', agm: '#f472b6', ipo: '#22d3ee' };
const timeOf = (ts, tz) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: tz });

/** Größte Gewinner/Verlierer unter den Aktien */
function movers(g, n = 3) {
  const st = g.tickers().filter((t) => t.kind === 'stock' && Number.isFinite(t.change)).sort((a, b) => b.change - a.change);
  return { top: st.slice(0, n).filter((t) => t.change > 0), flop: st.slice(-n).reverse().filter((t) => t.change < 0) };
}

/** Frist eines Eintrags aus „Mein Tag“ für die Mail: Uhrzeit (heute) bzw. Wochentag und Uhrzeit */
function deadlineText(ts, now, tz) {
  if (!ts) return '';
  const day = (t) => new Date(t).toLocaleDateString('de-DE', { timeZone: tz });
  if (day(ts) === day(now)) return `bis ${timeOf(ts, tz)} Uhr`;
  return `bis ${new Date(ts).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz })} Uhr`;
}

/** Block „Heute für dich zu tun“: dieselben Einträge wie „Mein Tag“ im Spiel (höchstens 8, mit Frist) */
export function todoBlock(g, p, max = 8) {
  const tz = g.cfg.timezone;
  const now = g.clock.now();
  const items = (g.todo?.items(p) ?? []).slice(0, max);
  return {
    type: 'list', title: 'Heute für dich zu tun', empty: 'Nichts Dringendes – alles erledigt. Ein guter Tag, um in Ruhe den Markt zu sichten.',
    items: items.map((it) => ({
      icon: '●', dot: GROUPS[it.group].color, text: it.title,
      meta: [GROUPS[it.group].label, deadlineText(it.deadline, now, tz)].filter(Boolean).join(' · '),
    })),
  };
}

/** Inhalt des Morgenbriefings für einen Spieler (auch für Vorschau/Tests) */
export function morningMail(g, p) {
  const b = g.briefing(p);
  const tz = g.cfg.timezone;
  const idx = b.index;
  const m = b.macro ?? {};
  const hold = b.holdings;
  const lead = b.news[0];
  return {
    kicker: `Morgenbriefing · Handelstag ${g.day}`,
    title: lead ? lead.title : 'Ruhige Nacht an den Märkten',
    preheader: `${b.phaseText} · WIBO-10 ${num(idx.value)} · ${b.today.length} Termine heute`,
    greeting: `Guten Morgen ${p.name},`,
    blocks: [
      { type: 'text', text: `${b.phaseText}. ${b.news.length ? `Seit Handelsschluss ${b.news.length === 1 ? 'kam eine Meldung' : `kamen ${b.news.length} Meldungen`} – die wichtigste steht oben.` : 'Seit Handelsschluss gab es keine marktbewegenden Meldungen.'} ${b.today.length ? `Heute ${b.today.length === 1 ? 'steht ein Termin' : `stehen ${b.today.length} Termine`} im Kalender.` : ''}`.trim() },
      { type: 'kpis', items: [
        { label: 'WIBO-10 (Schluss)', value: num(idx.value), sub: pct(idx.change), subDir: idx.change },
        ...(idx.ind ? [{ label: 'WIBO-10 vorbörslich', value: num(idx.ind.value), sub: `Indikation ${pct(idx.ind.change)}`, subDir: idx.ind.change }] : []),
        { label: 'Inflation', value: Number.isFinite(m.inflation) ? `${num(m.inflation, 1)} %` : '–' },
        { label: 'Arbeitslosigkeit', value: Number.isFinite(m.unemployment) ? `${num(m.unemployment, 1)} %` : '–' },
        { label: 'Leitzins', value: Number.isFinite(m.rate) ? `${num(m.rate, 2)} %` : '–' },
      ] },
      todoBlock(g, p),
      { type: 'list', title: 'Heute im Kalender', empty: 'Keine Termine – ein Tag für Chartleser.',
        items: b.today.slice(0, 8).map((e) => ({ icon: '●', dot: CAL_DOT[e.kind] ?? '#8d9ab1', text: e.title, meta: [e.ts ? timeOf(e.ts, tz) : '', e.detail].filter(Boolean).join(' · ') })) },
      { type: 'list', title: 'Nachrichtenlage seit Handelsschluss', empty: 'Keine neuen Meldungen.',
        items: b.news.slice(0, 6).map((n) => ({ icon: (n.sentiment ?? 0) > 0.1 ? '▲' : (n.sentiment ?? 0) < -0.1 ? '▼' : '■', dot: (n.sentiment ?? 0) > 0.1 ? '#19c37d' : (n.sentiment ?? 0) < -0.1 ? '#ff5d5d' : '#8d9ab1', text: n.title, meta: n.source })) },
      b.indMoves?.length ? { type: 'table', title: 'Vorbörsliche Indikationen', head: ['Wert', 'Schluss', 'Indikation'], align: ['l', 'r', 'r'],
        rows: b.indMoves.map((x) => [`${x.symbol} · ${x.name}`, eur(x.last), { html: `${eur(x.ind)}<br>${move(x.change)}`, text: `${eur(x.ind)} (${pct(x.change)})` }]) } : null,
      hold.length ? { type: 'table', title: 'Dein Depot vor der Eröffnung', head: ['Wert', 'Stück', 'Schluss', 'Vorbörslich'], align: ['l', 'r', 'r', 'r'],
        rows: hold.map((h) => [h.symbol, num(h.qty, 0), eur(h.prevClose), h.indicative ? { html: `${eur(h.indicative)}<br>${move((h.indicative / h.prevClose - 1) * 100)}`, text: `${eur(h.indicative)} (${pct((h.indicative / h.prevClose - 1) * 100)})` } : '–']) }
        : { type: 'note', text: 'Noch keine Positionen im Depot. Die Eröffnungsauktion ist ein guter Moment für den ersten Kauf.' },
    ],
    cta: { label: 'Zur Vorbörse', url: settings.smtp.baseUrl },
    footer: UNSUB('Morgenbriefing'),
  };
}

/** Inhalt des Tagesberichts für einen Spieler */
export function dailyMail(g, p) {
  const idx = g.index();
  const eq = g.equity(p);
  const day = (eq / Math.max(1, p.dayStartEquity ?? g.cfg.startCash) - 1) * 100;
  const season = (eq / g.cfg.startCash - 1) * 100;
  const rank = g.prog.rankOf(p.id);
  const mv = movers(g);
  const pos = Object.entries(p.positions ?? {}).filter(([, x]) => x.qty).map(([sym, x]) => {
    const s = g.stocks.get(sym);
    return s ? { sym, qty: x.qty, last: s.last, chg: (s.last / s.prevClose - 1) * 100, pl: x.qty * (s.last - (x.avgCost ?? s.last)) } : null;
  }).filter(Boolean).sort((a, b) => Math.abs(b.qty * b.last) - Math.abs(a.qty * a.last));
  const mood = idx.change > 0.8 ? 'Kräftige Gewinne' : idx.change > 0.1 ? 'Freundlicher Handel' : idx.change < -0.8 ? 'Deutliche Verluste' : idx.change < -0.1 ? 'Leichte Abgaben' : 'Seitwärts';
  return {
    kicker: `Tagesbericht · Handelsschluss Tag ${g.day}`,
    title: `${mood}: WIBO-10 schließt ${pct(idx.change)} bei ${num(idx.value)} Punkten`,
    preheader: `Dein Depot ${pct(day)} heute · ${eur(eq)}`,
    greeting: `Hallo ${p.name},`,
    blocks: [
      { type: 'kpis', items: [
        { label: 'Depotwert', value: eur(eq, 0), sub: `${pct(day)} heute`, subDir: day },
        { label: 'Saison', value: pct(season), dir: season },
        { label: 'Rang', value: rank ? `${rank.rank} / ${rank.of}` : '–', sub: rank ? null : `ab ${g.cfg.minTradesRanked} Trades` },
      ] },
      { type: 'table', title: 'Gewinner und Verlierer des Tages', align: ['l', 'l', 'r', 'r'],
        rows: [...mv.top.map((t) => ['▲', `${t.symbol} · ${t.name}`, eur(t.last), { html: move(t.change), text: pct(t.change) }]),
          ...mv.flop.map((t) => ['▼', `${t.symbol} · ${t.name}`, eur(t.last), { html: move(t.change), text: pct(t.change) }])] },
      pos.length ? { type: 'table', title: 'Deine Positionen', head: ['Wert', 'Stück', 'Schluss', 'Heute', 'G/V gesamt'], align: ['l', 'r', 'r', 'r', 'r'],
        rows: pos.slice(0, 10).map((x) => [x.sym, num(x.qty, 0), eur(x.last), { html: move(x.chg), text: pct(x.chg) }, { html: `<span style="color:${x.pl >= 0 ? '#19c37d' : '#ff5d5d'}">${eur(x.pl, 0)}</span>`, text: eur(x.pl, 0) }]) } : null,
    ],
    cta: { label: 'Depot ansehen', url: settings.smtp.baseUrl },
    footer: UNSUB('Tagesbericht'),
  };
}

export function morning(g) {
  if (!mailEnabled()) return;
  for (const p of g.players.values()) {
    if (p.banned || !p.email || !p.notify?.morning) continue;
    const mail = morningMail(g, p);
    sendMail(p.email, `Morgenbriefing Handelstag ${g.day}`, '', { mail });
  }
}

export function daily(g) {
  if (!mailEnabled()) return;
  for (const p of g.players.values()) {
    if (p.banned || !p.email || !p.notify?.daily) continue;
    sendMail(p.email, `Tagesbericht Handelstag ${g.day}`, '', { mail: dailyMail(g, p) });
  }
}
