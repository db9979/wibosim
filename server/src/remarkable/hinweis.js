// Hinweis im Spiel auf offene Vorschläge vom reMarkable (Rückkanal, vorschlaege.js): Zahl für das Symbol im Kopf,
// „Stapel“ für die Einblendung unten rechts, Eintrag in „Mein Tag“ (zählt zu „zu tun“) und schmale Abfrage als Rückfall.
//
// - hint(rm, g, p): offene Vorschläge (offen + unklar, Formular gültig) eines gekoppelten Spielers. Ein Stapel („batch“) ist
//   das Ergebnis EINES Abholens: alle Vorschläge, die dabei neu oder geändert wurden, tragen denselben Zeitpunkt
//   (merge(..., now) setzt updated). batch = jüngster Zeitpunkt unter den offenen Vorschlägen – ein neuer Stapel hat
//   immer einen größeren Wert; der Client merkt sich den zuletzt gezeigten und zeigt die Einblendung nur einmal je Stapel.
// - Live: der Eintrag in „Mein Tag“ (registerTodo) reist mit der Nachricht „todo“ über den WebSocket (Gateway, tick.js);
//   GET /api/remarkable/hinweis ist der Rückfall ohne Verbindung.
// - Push: die Posteingangsmeldung nach dem Abholen hat die Art „remarkable“ (Kategorie „reMarkable-Vorschläge“ in
//   notifycore.js, Weg Push abschaltbar). social.notify schickt sie wie jede Meldung an webpush.notice – nur ohne
//   offenen Tab, je Abholen mit neuen Vorschlägen genau eine Meldung, also höchstens ein Push je Stapel.
// - Testhaken (nur NODE_ENV=test, nur Spielleitung): POST /api/remarkable/test/vorschlaege legt eine Kopplung ohne Cloud
//   und ein Formular mit Vorschlägen an (scripts/smoke.mjs). Die reMarkable-Cloud wird dabei nie angesprochen.
import { OPEN_STATES } from './vorschlaege.js';
import { registerTodo } from '../todo.js';
import { wrap } from '../server/security.js';
import { rmPushText } from '../webpush.js';

/** Schwelle: Kurs seit dem Formular um mehr als so viel bewegt → Einblendung hebt es hervor (wie die Warnung in live()) */
export const MOVE_PCT = 3;
const TYPE_WORD = {
  order: ['Order', 'Orders'], tip: ['Tipp', 'Tipps'], ipo: ['Zeichnung', 'Zeichnungen'], agm: ['Stimmzettel', 'Stimmzettel'], beschluss: ['Beschluss', 'Beschlüsse'],
};
const TYPE_ORDER = Object.keys(TYPE_WORD);

/** „2 Orders, 1 Tipp“ */
export function kindsText(kinds = {}) {
  return TYPE_ORDER.filter((k) => kinds[k] > 0).map((k) => `${kinds[k]} ${TYPE_WORD[k][kinds[k] === 1 ? 0 : 1]}`).join(', ');
}
/** „3 Vorschläge“ */
export const propsWord = (n) => `${n} ${n === 1 ? 'Vorschlag' : 'Vorschläge'}`;

/**
 * Offene Vorschläge eines Spielers. null = nicht gekoppelt.
 * @returns {null|{n:number, unklar:number, batch:number, batchN:number, kinds:Record<string,number>, moved:{symbol:string, pct:number}[], due:number|null, text:string}}
 */
export function hint(rm, g, p) {
  const rec = p && rm?.recs?.get(p.id);
  if (!rec?.box) return null;
  const now = rm.now();
  const open = [];
  let due = Infinity;
  for (const f of rm.forms.values()) {
    if (f.pid !== p.id || !(f.state === 'offen' || f.state === 'erledigt') || !(now <= f.expires)) continue;
    for (const pr of f.proposals ?? []) {
      if (!OPEN_STATES.has(pr.status)) continue;
      open.push(pr);
      if (f.expires < due) due = f.expires;
    }
  }
  const batch = open.reduce((a, pr) => Math.max(a, Number(pr.updated) || 0), 0);
  const kinds = {}, moved = [];
  let batchN = 0;
  for (const pr of open) {
    if ((Number(pr.updated) || 0) !== batch) continue;
    batchN++;
    kinds[pr.type] = (kinds[pr.type] ?? 0) + 1;
    const v = pr.values ?? {};
    if (pr.type !== 'order' || !(v.ref > 0)) continue;
    const last = g?.stocks?.get?.(v.symbol)?.last;
    if (!(last > 0)) continue;
    const pct = (last / v.ref - 1) * 100;
    if (Math.abs(pct) > MOVE_PCT) moved.push({ symbol: String(v.symbol), pct: Math.round(pct * 10) / 10 });
  }
  return {
    n: open.length, unklar: open.filter((pr) => pr.status === 'unklar').length, batch, batchN, kinds, moved: moved.slice(0, 5),
    due: Number.isFinite(due) ? due : null, text: kindsText(kinds),
  };
}

/** Eintrag für „Mein Tag“ (Gruppe „Heute fällig“, zählt zu „zu tun“; der Knopf öffnet die Bestätigungsliste) */
export function todoItems(rm, g, p) {
  const h = hint(rm, g, p);
  if (!h?.n) return [];
  const all = {};
  for (const f of rm.forms.values()) {
    if (f.pid !== p.id) continue;
    for (const pr of f.proposals ?? []) if (OPEN_STATES.has(pr.status)) all[pr.type] = (all[pr.type] ?? 0) + 1;
  }
  const parts = [kindsText(all), h.unklar ? `${h.unklar} unklar – bitte entscheiden` : ''].filter(Boolean).join(' · ');
  return [{
    id: 'rm-vorschlaege', group: 'today', icon: 'reader', title: `Vom reMarkable: ${propsWord(h.n)} bestätigen`,
    detail: `${parts ? `${parts}. ` : ''}Ausgeführt wird erst, wenn du bestätigst.`, count: h.n, deadline: h.due ?? undefined,
    target: { act: 'rmback' }, btn: 'Prüfen', nohide: true, rm: h,
  }];
}

/** Eintrag in „Mein Tag“ für diesen Dienst anmelden (ersetzt eine frühere Anmeldung gleichen Namens) */
export function registerHintTodo(rm) { registerTodo('remarkable', (g, p) => todoItems(rm, g, p)); }

/** Text der Push-Meldung zu einem Stapel (webpush.js) */
export { rmPushText as pushText };

/**
 * Einhängen (routes/remarkable.js, VOR den Routen des Rückkanals): Eintrag in „Mein Tag“, Rückfall-Abfrage, nach jeder
 * Entscheidung den Stand von „Mein Tag“ sofort neu senden, Testhaken.
 */
export function installHint(app, { game, auth, admin, apiLimit }, rm, env = process.env) {
  registerHintTodo(rm);
  // Bestätigen, Verwerfen, Abholen: Zähler gleich neu berechnen (sonst spätestens im nächsten Sammeldurchgang)
  app.use('/api/remarkable', (req, res, next) => {
    if (req.method !== 'GET') res.on('finish', () => { try { if (req.player?.id) game.todo?.touch(req.player.id); } catch { /* egal */ } });
    next();
  });
  app.get('/api/remarkable/hinweis', apiLimit, auth, wrap((req) => hint(rm, game, req.player) ?? { n: 0, paired: false }));
  if (env.NODE_ENV === 'test') app.post('/api/remarkable/test/vorschlaege', admin, wrap((req) => testProposals(rm, game, req.player, req.body ?? {})));
}

/**
 * Testhaken: Kopplung ohne Cloud (nur im Speicher) und ein Formular mit Vorschlägen – eine Order mit seit dem Formular
 * um mehr als 3 % bewegtem Kurs, eine klare Order und, wenn eine Tippfrage offen ist, ein unklarer Tipp.
 */
export function testProposals(rm, g, p, { moved = true } = {}) {
  if (!p) throw Object.assign(new Error('Kein Spieler'), { status: 401 });
  if (!rm.recs.get(p.id)?.box) rm.recs.set(p.id, { box: 'test', state: 'ok', prefs: {}, back: { gap: 3_600_000, at: rm.now() } });
  const now = rm.now();
  const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.last > 0).slice(0, 2);
  if (!stocks.length) throw Object.assign(new Error('Keine Aktie'), { status: 409 });
  const id = `T${String(now).slice(-6)}${Math.floor(Math.random() * 1e3)}`;
  const props = [];
  const add = (row, type, values, open = []) => props.push({ id: `${id}.${row}.1`, form: id, row, rev: 1, type, h: row, status: open.length ? 'unklar' : 'offen', values, open, note: '', created: now, updated: now });
  stocks.forEach((s, i) => add(`r${i}`, 'order', { symbol: s.symbol, name: s.name, ref: i === 0 && moved ? s.last / 1.05 : s.last, side: 'buy', qty: 1, limit: 'markt', valid: 'heute' }));
  const q = (g.predict?.qs ?? []).find((x) => x.status === 'open' && now < x.lockAt);
  if (q) {
    const labels = Object.fromEntries((q.options ?? []).slice(0, 12).map(([k, l]) => [String(k), String(l)]));
    add('r9', 'tip', { qid: q.id, text: String(q.text ?? ''), choice: null, conf: '2', labels }, [{ field: 'choice', label: 'Tipp', cands: Object.keys(labels).slice(0, 2), why: 'zwei Kreuze' }]);
  }
  const f = { id, pid: p.id, kind: 'ordermappe', name: `Ordermappe Test ${id}`, dev: 'move', created: now, expires: now + 30 * 86_400_000, state: 'erledigt', model: { id, rows: [] }, layout: null, proposals: props };
  rm.forms.set(id, f);
  g.todo?.touch(p.id);
  return hint(rm, g, p);
}
