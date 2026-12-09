// Börsenzeitung „Die Schlussglocke“ per E-Mail an Spieler, die sie abonniert haben (Profil → E-Mail-Benachrichtigungen)
// – je Ausgabe (Abend, Wochenende, Sonntag, Feiertag, Morgen) nur, wenn der Spieler diese Art abonniert hat
// (Benachrichtigungen → Zeitung, notifycore.js PAPER_KINDS).
// Versand erst, wenn die Modelltexte da sind – höchstens aber nach einer Wartezeit; dann mit den Vorlagentexten.
// Nie im Spieltakt: läuft als Hintergrund-Promise, nacheinander, Fehler werden nur protokolliert.
import { settings } from './settings.js';
import { mailEnabled, sendMail } from './mailer.js';
import { pct, eur, move } from './mailtpl.js';
import { paperSubOf } from './notifyprefs.js';

const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Textteile der Ausgaben (Reihenfolge in der Mail); Abend: market, politics …; weitere Arten: eigene Rubriken */
const TEXT_KEYS = ['week', 'review', 'night', 'market', 'weekend', 'monday', 'politics', 'players', 'events', 'budget', 'feature', 'next'];
const KIND_LABEL = { abend: 'Abendausgabe', vorab: 'Vorabausgabe', wochenende: 'Wochenendausgabe', sonntag: 'Sonntagsausgabe', feiertag: 'Feiertagsausgabe', morgen: 'Morgenausgabe', firmen: 'Firmen der Woche' };
/** Bezeichnung der Ausgabe („Wochenendausgabe“) – gespeichert an der Ausgabe, ältere nach Art */
export const editionOf = (x) => x?.edition ?? KIND_LABEL[x?.kind] ?? 'Abendausgabe';

/** Mail-Inhalt (für renderMail) aus einer Ausgabe */
export function paperMailContent(issue, player = null) {
  const x = issue;
  const sec = (s) => (s?.text ? { type: 'text', text: s.title ? `${s.title}: ${plain(s.text)}` : plain(s.text) } : null);
  const mv = (m) => [m.name, eur(m.last), { html: move(m.change), text: pct(m.change) }];
  const ml = x.moversLabel ?? {};
  const daily = !x.kind || x.kind === 'abend' || x.kind === 'vorab';
  return {
    kicker: `Die Schlussglocke · ${editionOf(x)} · Nr. ${x.nr}`,
    title: plain(x.lead?.title) || 'Neue Ausgabe',
    preheader: plain(x.lead?.text).slice(0, 140),
    greeting: player ? `Hallo ${player.name},` : undefined,
    blocks: [
      { type: 'kpis', items: [
        { label: x.indexLabel ?? 'WIBO-10', value: Number.isFinite(x.index?.value) ? x.index.value.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '–', sub: Number.isFinite(x.index?.change) ? pct(x.index.change) : '', subDir: x.index?.change },
        ...(x.breadth ? [{ label: 'Im Plus', value: String(x.breadth?.up ?? 0) }, { label: 'Im Minus', value: String(x.breadth?.down ?? 0) }] : []),
      ] },
      { type: 'text', text: plain(x.lead?.text) },
      ...TEXT_KEYS.filter((k) => k !== 'politics' && k !== 'players' && k !== 'events' && k !== 'budget' && k !== 'feature' && k !== 'next').map((k) => sec(x[k])),
      // Firmen der Woche (firmweek.js): Geschichten mit Fortsetzungen, Zeugnisse, „Was wurde aus …?“
      ...(x.storyKeys ?? []).map((k) => (x[k]?.text ? { type: 'text', text: `${x[k].cont ? `Fortsetzung (Woche ${x[k].cont.weeks}) – ` : ''}${plain(x[k].title)}: ${plain(x[k].text)}` } : null)),
      x.grades ? { type: 'list', title: 'Vorstandszeugnisse der Woche', items: [...x.grades.best.map((r) => `Beste: ${plain(r.name)} – Note ${r.grade} (${plain(r.label)})`), ...x.grades.worst.map((r) => `Schwächste: ${plain(r.name)} – Note ${r.grade} (${plain(r.label)})`)] } : null,
      x.follow?.length ? { type: 'list', title: 'Was wurde aus …?', items: x.follow.map((f) => `${plain(f.name)} (letzte Woche: ${plain(f.prevTitle)}): ${plain(f.text)}`) } : null,
      x.indices?.length ? { type: 'table', title: x.indicesTitle ?? 'Indizes', head: ['Index', 'Stand', ml.col ?? 'Woche'], align: ['l', 'r', 'r'],
        rows: x.indices.map((i) => [i.name, Number.isFinite(i.value) ? i.value.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '–', { html: move(i.change), text: pct(i.change) }]) } : null,
      (x.movers?.up?.length || x.movers?.down?.length) ? { type: 'table', title: ml.title ?? 'Gewinner und Verlierer', head: ['Wert', ml.price ?? 'Schluss', ml.col ?? 'Heute'], align: ['l', 'r', 'r'],
        rows: [...(x.movers.up ?? []), ...(x.movers.down ?? [])].map(mv) } : null,
      x.assets?.length ? { type: 'table', title: 'Rohstoffe und WiboCoin', head: ['Wert', 'Kurs', 'seit Schluss'], align: ['l', 'r', 'r'], rows: x.assets.map(mv) } : null,
      x.briefs?.length ? { type: 'list', title: daily ? 'Aus den Unternehmen' : 'Meldungen', items: x.briefs.map((b) => plain(b.title)) } : null,
      x.agenda?.items?.length ? { type: 'list', title: x.agenda.title ?? 'Termine', items: x.agenda.items.map((i) => `${plain(i.when)}: ${plain(i.title)}${i.detail ? ` (${plain(i.detail)})` : ''}`) } : null,
      ...['politics', 'players', 'events', 'budget', 'feature', 'next'].map((k) => sec(x[k])),
      x.letters?.length ? { type: 'list', title: 'Leserbriefe', items: x.letters.map((l) => `${plain(l.text)} – ${plain(l.name)}`) } : null,
      x.comment?.text ? { type: 'note', title: `Kommentar: ${plain(x.comment.title)}`, text: plain(x.comment.text) } : null,
    ].filter(Boolean),
    cta: { label: 'Ganze Ausgabe im Spiel lesen', url: settings.smtp.baseUrl },
    footer: `Du erhältst diese Mail, weil du die Börsenzeitung per E-Mail abonniert hast (${editionOf(x)}; welche Ausgaben, wählst du unter Benachrichtigungen → Zeitung).`, unsub: true,
  };
}

/**
 * Ausgabe an alle Abonnenten schicken. ready: Promise, das erfüllt ist, wenn die Modelltexte da sind.
 * @returns {Promise<number>} Zahl der versendeten Mails
 */
export async function mailPaper(g, issue, ready, { waitMs = Math.max(0, Number(g.cfg?.pressPaperMailWaitSec ?? 180)) * 1000, send = sendMail, enabled = mailEnabled } = {}) {
  if (!enabled()) return 0;
  const want = (p) => !p.banned && p.email && p.notify?.paper && paperSubOf(p, issue.kind);   // E-Mail an und diese Ausgabe abonniert
  const subs = [...g.players.values()].filter((p) => want(p) && p.paperMailed !== issue.id);
  if (!subs.length) return 0;
  let timer;
  await Promise.race([Promise.resolve(ready).catch(() => {}), new Promise((r) => { timer = setTimeout(r, waitMs); })]);
  clearTimeout(timer);
  if (!(g.press?.issues ?? []).includes(issue)) return 0;   // inzwischen ersetzt (neue Ausgabe derselben Art und desselben Tags) oder aus dem Archiv
  let n = 0;
  const subject = `Die Schlussglocke Nr. ${issue.nr}${issue.kind && issue.kind !== 'abend' && issue.kind !== 'vorab' ? ` (${editionOf(issue)})` : ''}: ${plain(issue.lead?.title).slice(0, 80)}`;
  for (const p of subs) {
    if (p.paperMailed === issue.id || !want(p)) continue;
    p.paperMailed = issue.id;
    g.markDirty?.(p);
    try { if (await send(p.email, subject, '', { mail: paperMailContent(issue, p) })) n++; } catch (e) { console.warn('[zeitung-mail]', e.message); }
  }
  return n;
}
