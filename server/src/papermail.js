// Börsenzeitung „Die Schlussglocke“ per E-Mail an Spieler, die sie abonniert haben (Profil → E-Mail-Benachrichtigungen).
// Versand erst, wenn die Modelltexte da sind – höchstens aber nach einer Wartezeit; dann mit den Vorlagentexten.
// Nie im Spieltakt: läuft als Hintergrund-Promise, nacheinander, Fehler werden nur protokolliert.
import { settings } from './settings.js';
import { mailEnabled, sendMail } from './mailer.js';
import { pct, eur } from './mailtpl.js';

const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Mail-Inhalt (für renderMail) aus einer Ausgabe */
export function paperMailContent(issue, player = null) {
  const x = issue;
  const sec = (s) => (s?.text ? { type: 'text', text: s.title ? `${s.title}: ${plain(s.text)}` : plain(s.text) } : null);
  const mv = (m, up) => [up ? '▲' : '▼', m.name, eur(m.last), { html: `<span style="color:${up ? '#19c37d' : '#ff5d5d'}">${pct(m.change)}</span>`, text: pct(m.change) }];
  return {
    kicker: `Die Schlussglocke · Nr. ${x.nr}`,
    title: plain(x.lead?.title) || 'Neue Ausgabe',
    preheader: plain(x.lead?.text).slice(0, 140),
    greeting: player ? `Hallo ${player.name},` : undefined,
    blocks: [
      { type: 'kpis', items: [
        { label: 'WIBO-10', value: Number.isFinite(x.index?.value) ? x.index.value.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '–', sub: Number.isFinite(x.index?.change) ? pct(x.index.change) : '' },
        { label: 'Im Plus', value: String(x.breadth?.up ?? 0) },
        { label: 'Im Minus', value: String(x.breadth?.down ?? 0) },
      ] },
      { type: 'text', text: plain(x.lead?.text) },
      sec(x.market),
      (x.movers?.up?.length || x.movers?.down?.length) ? { type: 'table', title: 'Gewinner und Verlierer', head: ['', 'Wert', 'Schluss', 'Heute'], align: ['l', 'l', 'r', 'r'],
        rows: [...(x.movers.up ?? []).map((m) => mv(m, true)), ...(x.movers.down ?? []).map((m) => mv(m, false))] } : null,
      x.briefs?.length ? { type: 'list', title: 'Aus den Unternehmen', items: x.briefs.map((b) => plain(b.title)) } : null,
      sec(x.politics),
      x.players ? sec(x.players) : null,
      x.events ? sec(x.events) : null,
      x.budget ? sec(x.budget) : null,
      x.letters?.length ? { type: 'list', title: 'Leserbriefe', items: x.letters.map((l) => `${plain(l.text)} – ${plain(l.name)}`) } : null,
      x.comment?.text ? { type: 'note', title: `Kommentar: ${plain(x.comment.title)}`, text: plain(x.comment.text) } : null,
    ].filter(Boolean),
    cta: { label: 'Ganze Ausgabe im Spiel lesen', url: settings.smtp.baseUrl },
    footer: 'Du erhältst diese Mail, weil du die Börsenzeitung per E-Mail abonniert hast – abbestellen im Spiel unter Profil → E-Mail-Benachrichtigungen.',
  };
}

/**
 * Ausgabe an alle Abonnenten schicken. ready: Promise, das erfüllt ist, wenn die Modelltexte da sind.
 * @returns {Promise<number>} Zahl der versendeten Mails
 */
export async function mailPaper(g, issue, ready, { waitMs = Math.max(0, Number(g.cfg?.pressPaperMailWaitSec ?? 180)) * 1000, send = sendMail, enabled = mailEnabled } = {}) {
  if (!enabled()) return 0;
  const subs = [...g.players.values()].filter((p) => !p.banned && p.email && p.notify?.paper && p.paperMailed !== issue.id);
  if (!subs.length) return 0;
  let timer;
  await Promise.race([Promise.resolve(ready).catch(() => {}), new Promise((r) => { timer = setTimeout(r, waitMs); })]);
  clearTimeout(timer);
  if (g.press?.issues?.[0]?.id !== issue.id) return 0;   // inzwischen ersetzt (neue Ausgabe desselben Tags)
  let n = 0;
  const subject = `Die Schlussglocke Nr. ${issue.nr}: ${plain(issue.lead?.title).slice(0, 80)}`;
  for (const p of subs) {
    if (p.paperMailed === issue.id || !p.notify?.paper || !p.email) continue;
    p.paperMailed = issue.id;
    g.markDirty?.(p);
    try { if (await send(p.email, subject, '', { mail: paperMailContent(issue, p) })) n++; } catch (e) { console.warn('[zeitung-mail]', e.message); }
  }
  return n;
}
