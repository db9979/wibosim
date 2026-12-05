import test from 'node:test';
import assert from 'node:assert/strict';
import { mailPaper, paperMailContent } from './papermail.js';
import { renderMail } from './mailtpl.js';

const issue = { id: '1-5', nr: 3, day: 5, index: { value: 8086.2, change: -3.42 }, breadth: { up: 4, down: 20 },
  lead: { title: 'Ausverkauf an der Börse Wiborien', text: 'Der Leitindex fiel deutlich.' }, market: { title: 'Marktbericht', text: 'Viele Verlierer.' },
  movers: { up: [{ name: 'Helion', last: 25.78, change: 1.9 }], down: [{ name: 'Novalith', last: 98.33, change: -7.19 }] },
  briefs: [{ title: 'Novalith senkt Prognose' }], politics: { title: 'Aus dem Parlament', text: 'Ruhig.' }, comment: { title: 'Kühlen Kopf bewahren', text: 'Nicht verkaufen.' } };

test('Zeitung als Mail: nur Abonnenten, einmal je Ausgabe, wartet auf Modelltexte', async () => {
  const players = [
    { id: 1, name: 'Anna', email: 'a@x.test', notify: { paper: true } },
    { id: 2, name: 'Bert', email: 'b@x.test', notify: { paper: false } },
    { id: 3, name: 'Cem', email: '', notify: { paper: true } },
    { id: 4, name: 'Dora', email: 'd@x.test', notify: { paper: true }, banned: true },
  ];
  const g = { players: new Map(players.map((p) => [p.id, p])), press: { issues: [issue] }, markDirty() {} };
  const sent = [];
  let release; const ready = new Promise((r) => { release = r; });
  const run = mailPaper(g, issue, ready, { waitMs: 60_000, enabled: () => true, send: async (to, subj, t, o) => { sent.push({ to, subj, o }); return true; } });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, 0, 'wartet auf die Modelltexte');
  issue.lead.title = 'Ausverkauf an der Börse Wiborien (KI)';
  release();
  assert.equal(await run, 1);
  assert.equal(sent[0].to, 'a@x.test');
  assert.match(sent[0].subj, /Schlussglocke Nr\. 3: Ausverkauf .*\(KI\)/);
  assert.equal(await mailPaper(g, issue, null, { waitMs: 0, enabled: () => true, send: async () => true }), 0, 'nicht doppelt');
  assert.equal(await mailPaper(g, { ...issue, id: 'x' }, null, { waitMs: 0, enabled: () => false }), 0, 'ohne Mailserver nichts');
  const { html, text } = renderMail({ subject: 's', ...paperMailContent(issue, players[0]) });
  assert.match(html, /Novalith/); assert.match(text, /Kühlen Kopf bewahren/);
});

test('Zeitung als Mail: Wartezeit abgelaufen → Versand mit Vorlagen; ersetzte Ausgabe wird nicht verschickt', async () => {
  const p = { id: 1, name: 'Anna', email: 'a@x.test', notify: { paper: true } };
  const g = { players: new Map([[1, p]]), press: { issues: [issue] } };
  let n = 0;
  assert.equal(await mailPaper(g, issue, new Promise(() => {}), { waitMs: 10, enabled: () => true, send: async () => { n++; return true; } }), 1);
  const g2 = { players: new Map([[1, { ...p, paperMailed: null }]]), press: { issues: [{ id: 'neu' }] } };
  assert.equal(await mailPaper(g2, issue, null, { waitMs: 0, enabled: () => true, send: async () => true }), 0);
});
