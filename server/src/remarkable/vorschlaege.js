// Vorschläge aus ausgefüllten Formularen (Rückkanal vom reMarkable). Grundsatz: Aus einem Formular wird nie direkt
// gehandelt. Erkannte Zeilen werden zu Vorschlägen; ausgeführt wird erst, wenn der Spieler im Spiel bestätigt (einzeln
// oder „alle bestätigen“) – mit aktuellem Kurs, Kosten und Warnungen vorher.
//
// - build(form, decisions): Vorschläge je Zeile (Order, Zeichnung, Tipp, Stimmen). Unklare Teile (zwei Kreuze, knapp am
//   Rand, Stückzahl fehlt …) werden nicht geraten: Der Vorschlag ist „unklar“ und nennt die Möglichkeiten; der Spieler
//   entscheidet beim Bestätigen.
// - merge(form, list): idempotent – gleiche Erkennung (Prüfsumme h) ergibt keinen neuen Vorschlag; ein noch offener
//   Vorschlag wird bei geänderter Erkennung aktualisiert; nach einer Entscheidung entsteht eine neue Fassung (rev).
// - live(g, p, prop): Kurs, Kosten, Warnungen zum Zeitpunkt der Ansicht.
// - execute(g, p, prop, values): erst jetzt wird gehandelt (game.placeOrder, ipo.subscribe, predict.tip, agm.vote).
// - Beschlussbogen (Hebel der eigenen Firma): Bildung, Ansicht und Ausführung in beschluss.js.
import crypto from 'node:crypto';
import { LIMIT_STEPS, VALID_OPTS, CONF_OPTS, VOTE_OPTS } from './formulare.js';
import { roundTick } from '../orderbook.js';
import { buildLevers, summaryLever, liveLever, resolveLever, executeLever } from './beschluss.js';

const DAY = 86_400_000;
const SIDE = { buy: 'Kauf', sell: 'Verkauf' };
const LIM = Object.fromEntries(LIMIT_STEPS.map((x) => [x.v, x]));
const VAL = Object.fromEntries(VALID_OPTS.map((x) => [x.v, x.l]));
const CONF = Object.fromEntries(CONF_OPTS.map((x) => [x.v, x.l]));
const VOTE = Object.fromEntries(VOTE_OPTS.map((x) => [x.v, x.l]));
const fmt = (x, d = 2) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const OPEN_STATES = new Set(['offen', 'unklar']);

const hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 16);

/** Stückzahl aus Ziffergruppen: {qty} oder {unklar} oder {leer} */
function digitsOf(d, row) {
  let qty = 0, any = false;
  for (const q of ['q3', 'q2', 'q1', 'q0']) {
    const x = d[`${row}.${q}`];
    if (!x) continue;
    if (x.state === 'unklar') return { unklar: true, why: x.why };
    if (x.state === 'ok') { any = true; qty += Number(x.value) * 10 ** Number(q[1]); }
  }
  return any ? { qty } : { leer: true };
}
/**
 * Stückzahl einer Zeile: Fassung 2 eine Gruppe „qty“ mit festen Mengen („alle“ = ganzer Bestand, „0“ = Zeichnung
 * streichen), Fassung 1 die Ziffernzeilen. {qty} | {all} | {unklar, why, cands} | {leer}
 */
function qtyOf(d, row) {
  const x = d[`${row}.qty`];
  if (!x) return digitsOf(d, row);
  if (x.state === 'unklar') return { unklar: true, why: x.why, cands: x.cands ?? [] };
  if (x.state !== 'ok') return { leer: true };
  return x.value === 'alle' ? { all: true } : { qty: Number(x.value) };
}
/** Angekreuzte Mengen als Vorschlag für die Eingabe (Zahlen; „alle“ = Bestand der Zeile) */
const qtyCands = (q, held = 0) => [...new Set((q.cands ?? []).map((c) => (c === 'alle' ? held : Number(c))).filter((n) => Number.isInteger(n) && n >= 0))];
const qtyWhy = (q) => (q.cands?.length > 1 ? `${q.why}: ${q.cands.map((c) => (c === 'alle' ? 'alle' : c === '0' ? 'streichen' : c)).join(', ')}` : q.why);
const anyKorr = (d, row) => Object.entries(d).some(([k, v]) => k.startsWith(`${row}.`) && v.korr?.length);

/**
 * Vorschläge aus den Entscheidungen je Gruppe (rueck.js evaluate) bauen.
 * @returns {Array<{row: string, type: string, values: any, open: any[], note: string}>}
 */
export function build(form, d) {
  // Beschlussbogen: eigene Regeln (Vorstandssitzung = ein Vorschlag), beschluss.js
  if ((form.rows ?? []).some((r) => r.type === 'lever')) return buildLevers(form, d);
  const out = [];
  for (const row of form.rows ?? []) {
    const k = row.key, open = [];
    const g = (name) => d[`${k}.${name}`] ?? { state: 'leer' };
    let values = null;
    if (row.type === 'order') {
      const side = g('side'), lim = g('lim'), val = g('val'), q = qtyOf(d, k);
      if (side.state === 'leer' && q.leer && lim.state === 'leer' && val.state === 'leer') continue;
      values = { symbol: row.symbol, name: row.name, ref: row.ref, side: side.state === 'ok' ? side.value : null, qty: q.qty ?? null, limit: lim.state === 'ok' ? lim.value : lim.state === 'leer' ? 'markt' : null, valid: val.state === 'ok' ? val.value : val.state === 'leer' ? 'heute' : null };
      if (side.state === 'unklar') open.push({ field: 'side', label: 'Kauf oder Verkauf', cands: side.cands, why: side.why });
      else if (side.state === 'leer') open.push({ field: 'side', label: 'Kauf oder Verkauf', cands: ['buy', 'sell'], why: 'nicht angekreuzt' });
      if (q.unklar) open.push({ field: 'qty', label: 'Stückzahl', cands: qtyCands(q, row.held ?? 0).filter((n) => n > 0), why: qtyWhy(q) });
      else if (q.all) {
        // „alle“ = ganzer Bestand, nur beim Verkauf eindeutig; die Stückzahl gilt beim Bestätigen (aktueller Bestand)
        if (values.side === 'sell') { values.all = true; values.qty = Math.max(0, Math.floor(row.held ?? 0)) || null; }
        else open.push({ field: 'qty', label: 'Stückzahl', cands: [], why: values.side === 'buy' ? '„alle“ gilt nur beim Verkauf' : '„alle“ angekreuzt, Kauf oder Verkauf offen' });
      } else if (!q.qty) { values.qty = null; open.push({ field: 'qty', label: 'Stückzahl', cands: [], why: 'keine Stückzahl angekreuzt' }); }
      if (lim.state === 'unklar') open.push({ field: 'limit', label: 'Limit', cands: lim.cands, why: lim.why });
      if (val.state === 'unklar') open.push({ field: 'valid', label: 'Gültig', cands: val.cands, why: val.why });
    } else if (row.type === 'ipo') {
      const del = g('del'), q = qtyOf(d, k);
      if (del.state === 'leer' && q.leer) continue;
      values = { ipoId: row.ipoId, symbol: row.symbol, name: row.name, hi: row.hi, qty: del.state === 'ok' && (q.leer || q.qty === 0) ? 0 : q.qty ?? null };
      if (q.unklar || del.state === 'unklar' || (del.state === 'ok' && q.qty > 0)) { values.qty = null; open.push({ field: 'qty', label: 'Stückzahl', cands: q.unklar ? qtyCands(q) : [], why: del.state === 'ok' ? 'Stückzahl und „streichen“ zugleich angekreuzt' : q.unklar ? qtyWhy(q) : 'Kreuz undeutlich' }); }
      else if (q.qty === 0 && del.state !== 'ok' && !d[`${k}.qty`]) { values.qty = null; open.push({ field: 'qty', label: 'Stückzahl', cands: [], why: 'Stückzahl 0 – zum Streichen „Zeichnung streichen“ ankreuzen' }); }
    } else if (row.type === 'tip') {
      const opt = g('opt'), conf = g('conf');
      if (opt.state === 'leer' && conf.state === 'leer') continue;
      values = { qid: row.qid, text: row.text, choice: opt.state === 'ok' ? opt.value : null, conf: conf.state === 'ok' ? conf.value : conf.state === 'leer' ? '2' : null, labels: Object.fromEntries(row.options.map((o) => [o.v, o.l])) };
      if (opt.state !== 'ok') open.push({ field: 'choice', label: 'Tipp', cands: opt.state === 'unklar' ? opt.cands : row.options.map((o) => o.v), why: opt.state === 'unklar' ? opt.why : 'kein Tipp angekreuzt' });
      if (conf.state === 'unklar') open.push({ field: 'conf', label: 'Sicherheit', cands: conf.cands, why: conf.why });
    } else if (row.type === 'agm') {
      const choices = {}, items = {};
      let any = false;
      for (const it of row.items) {
        const x = g(it.key);
        items[it.key] = it.title;
        if (x.state === 'leer') continue;
        any = true;
        if (x.state === 'ok') choices[it.key] = x.value;
        else open.push({ field: `vote.${it.key}`, label: `${it.n}. ${it.title}`, cands: x.cands, why: x.why });
      }
      if (!any) continue;
      values = { agmId: row.agmId, symbol: row.symbol, name: row.name, choices, items };
    } else if (row.type === 'mappe') {
      out.push(...buildMappe(row, d));
      continue;
    }
    if (values) out.push({ row: k, type: row.type, values, open, note: anyKorr(d, k) ? 'Ausgemalte Kästchen wurden als Korrektur nicht gezählt.' : '' });
  }
  return out;
}

/**
 * Vorschläge ins Formular übernehmen (idempotent). Gibt {added, changed, dropped} zurück.
 */
export function merge(form, list, now = Date.now()) {
  const props = (form.proposals ??= []);
  let added = 0, changed = 0, dropped = 0;
  const seen = new Set();
  for (const x of list) {
    seen.add(x.row);
    const h = hash({ v: x.values, o: x.open.map((o) => [o.field, o.cands]) });
    const cur = props.filter((p) => p.row === x.row).sort((a, b) => b.rev - a.rev)[0];
    const status = x.open.length ? 'unklar' : 'offen';
    if (!cur) {
      props.push({ id: `${form.id}.${x.row}.1`, form: form.id, row: x.row, rev: 1, type: x.type, h, status, values: x.values, open: x.open, note: x.note, created: now, updated: now });
      added++;
    } else if (cur.h === h) {
      continue;
    } else if (OPEN_STATES.has(cur.status)) {
      Object.assign(cur, { h, status, values: x.values, open: x.open, note: [x.note, 'Auf dem Gerät geändert.'].filter(Boolean).join(' '), updated: now });
      changed++;
    } else {
      const rev = cur.rev + 1;
      props.push({ id: `${form.id}.${x.row}.${rev}`, form: form.id, row: x.row, rev, type: x.type, h, status, values: x.values, open: x.open, note: [x.note, 'Nach deiner Entscheidung auf dem Gerät geändert.'].filter(Boolean).join(' '), created: now, updated: now });
      added++;
    }
  }
  // Zeile auf dem Gerät wieder leer gemacht: offener Vorschlag entfällt
  for (const p of props) {
    if (OPEN_STATES.has(p.status) && !seen.has(p.row)) { p.status = 'verworfen'; p.note = 'Auf dem Gerät wieder entfernt.'; p.updated = now; dropped++; }
  }
  return { added, changed, dropped };
}

// ================================================================ Ansicht
/** Limitpreis zu einer Stufe (Kauf unter, Verkauf über dem Kurs), auf das Kursraster gerundet */
export function limitPrice(last, side, step) {
  const pct = LIM[step]?.pct ?? 0;
  if (!pct || !(last > 0)) return null;
  return roundTick(last * (side === 'sell' ? 1 + pct / 100 : 1 - pct / 100));
}

/** Kurztext eines Vorschlags */
export function summary(prop) {
  if (prop.type === 'beschluss') return summaryLever(prop);
  if (MAPPE_TYPES.has(prop.type)) return summaryMappe(prop);
  const v = prop.values ?? {};
  if (prop.type === 'order') return `${v.side ? SIDE[v.side] : 'Kauf/Verkauf?'} ${v.all ? `alle (${v.qty ?? '?'})` : v.qty ?? '?'} × ${v.symbol} · ${v.limit === 'markt' ? 'Markt' : v.limit ? `Limit ${LIM[v.limit]?.l}` : 'Limit?'} · ${v.valid ? VAL[v.valid] : 'Gültig?'}`;
  if (prop.type === 'ipo') return v.qty === 0 ? `Zeichnung ${v.symbol} streichen` : `Zeichnen ${v.qty ?? '?'} × ${v.symbol}`;
  if (prop.type === 'tip') return `Tipp: ${v.choice ? v.labels?.[v.choice] ?? v.choice : '?'} (${v.conf ? CONF[v.conf] : '?'})`;
  if (prop.type === 'agm') return `HV ${v.symbol}: ${Object.entries(v.choices ?? {}).map(([k, c]) => `${k} ${VOTE[c]}`).join(', ') || 'Stimmen offen'}`;
  return '';
}

/**
 * Kurs, Kosten und Warnungen zum jetzigen Zeitpunkt.
 * @returns {{text: string, price: number|null, limit: number|null, cost: number|null, warn: string[], err: string}}
 */
export function live(g, p, prop, ctx = {}) {
  if (prop.type === 'beschluss') return liveLever(g, p, prop, ctx);   // ctx.ahead: frühere offene Absicherungs-Vorschläge
  if (MAPPE_TYPES.has(prop.type)) return liveMappe(g, p, prop);
  const v = prop.values ?? {};
  const warn = [];
  let err = '', price = null, limit = null, cost = null;
  try {
    if (prop.type === 'order') {
      const s = g.stocks.get(v.symbol);
      if (!s || s.delisted) return { text: summary(prop), price, limit, cost, warn, err: 'Das Wertpapier wird nicht mehr gehandelt.' };
      price = s.last;
      const side = v.side ?? 'buy';
      // „alle“: es gilt der Bestand beim Bestätigen
      const qty = v.all ? Math.max(0, Math.floor(p.positions?.[v.symbol]?.qty ?? 0)) : v.qty;
      if (v.all && !qty) return { text: summary(prop), price, limit, cost, warn, err: 'Kein Bestand mehr im Depot – „alle“ ergibt 0 Stück.' };
      if (v.all && qty !== v.qty) warn.push(`„alle“ heißt jetzt ${qty} Stück (beim Formular ${v.qty ?? '?'}).`);
      limit = v.limit && v.limit !== 'markt' ? limitPrice(s.last, side, v.limit) : null;
      const px = limit ?? (side === 'buy' ? s.book?.bestAsk?.() ?? s.last : s.book?.bestBid?.() ?? s.last);
      if (qty > 0) {
        const fee = qty * px * (g.cfg?.feeRate ?? 0) + (g.cfg?.fixedFee ?? 0);
        cost = Math.round((qty * px + (side === 'buy' ? fee : -fee)) * 100) / 100;
        if (side === 'buy') {
          const free = g.freeCash(p);
          if (cost > free + 1e-6) warn.push(`Zu wenig Geld: frei sind ${fmt(Math.max(0, free))} €, nötig etwa ${fmt(cost)} €.`);
          const eq = g.equity?.(p) ?? 0;
          if (eq > 0 && cost / eq > 0.3) warn.push(`Große Order: etwa ${Math.round(cost / eq * 100)} % deines Depotwerts.`);
        } else {
          const held = Math.max(0, p.positions?.[v.symbol]?.qty ?? 0);
          if (qty > held) warn.push(held ? `Mehr als im Depot (${held} Stück) – der Rest wäre ein Leerverkauf.` : 'Nicht im Depot – das wäre ein Leerverkauf.');
        }
      }
      if (LIM[v.limit]?.pct >= 5) warn.push(`Limit ${LIM[v.limit].l} vom Kurs entfernt – Ausführung heute eher unwahrscheinlich.`);
      if (v.ref > 0 && Math.abs(s.last / v.ref - 1) > 0.03) warn.push(`Kurs seit dem Formular ${s.last > v.ref ? 'gestiegen' : 'gefallen'}: ${fmt(v.ref)} → ${fmt(s.last)} € (${fmt((s.last / v.ref - 1) * 100, 1)} %).`);
      try { if (g.ex && !s.allDay && !g.ex.isContinuous(s)) warn.push('Die Börse handelt gerade nicht fortlaufend – die Order wird für die Eröffnung vorgemerkt.'); } catch { /* ohne Börse */ }
    } else if (prop.type === 'ipo') {
      const x = (g.ipo?.pending ?? []).find((i) => i.id === v.ipoId);
      if (!x || x.status !== 'signup') return { text: summary(prop), price, limit, cost, warn, err: 'Die Zeichnungsfrist ist vorbei.' };
      price = x.hi;
      if (v.qty > 0) {
        cost = Math.round(v.qty * x.hi * (1 + (g.cfg?.feeRate ?? 0)) * 100) / 100;
        const prev = x.orders?.[p.id] ?? 0;
        if (cost - prev * x.hi > g.freeCash(p) + 1e-6) warn.push(`Zu wenig Kaufkraft: reserviert wird der Höchstpreis ${fmt(x.hi)} € je Aktie.`);
        const cap = g.ipo.capOf?.(p, x.id);
        if (cap && v.qty > prev && v.qty * x.hi > cap.free + 1e-6) warn.push(`Zu viel: Zeichnen kannst du höchstens ${fmt(cap.pct)} % deines Depotwerts, hier bis zu ${Math.floor(cap.free / x.hi)} Aktien.`);
        if (prev) warn.push(`Ersetzt deine bisherige Zeichnung über ${prev} Stück.`);
      }
    } else if (prop.type === 'tip') {
      const q = (g.predict?.qs ?? []).find((x) => x.id === v.qid);
      if (!q || q.status !== 'open' || (g.clock?.now?.() ?? Date.now()) >= q.lockAt) return { text: summary(prop), price, limit, cost, warn, err: 'Die Frage ist schon geschlossen.' };
      if (q.answers?.[p.id]) warn.push(`Ersetzt deinen bisherigen Tipp (${v.labels?.[q.answers[p.id]] ?? q.answers[p.id]}).`);
    } else if (prop.type === 'agm') {
      const m = (g.agm?.open ?? []).find((x) => x.id === v.agmId);
      if (!m || (g.clock?.now?.() ?? Date.now()) >= m.endsAt) return { text: summary(prop), price, limit, cost, warn, err: 'Die Abstimmung ist geschlossen.' };
      if (!(p.positions?.[m.symbol]?.qty > 0)) warn.push('Du hältst gerade keine Aktien dieser Firma.');
    }
  } catch (e) { err = String(e?.message ?? 'Nicht prüfbar').slice(0, 160); }
  return { text: summary(prop), price, limit, cost, warn, err };
}

// ================================================================ Ausführen (nur nach Bestätigung)
const bad = (t) => Object.assign(new Error(t), { status: 400 });
/** offene Teile mit den Angaben des Spielers füllen (nur erlaubte Werte) */
export function resolve(prop, input = {}) {
  if (prop.type === 'beschluss') return resolveLever(prop, input);
  const v = structuredClone(prop.values ?? {});
  const inp = input && typeof input === 'object' ? input : {};
  for (const o of prop.open ?? []) {
    const x = inp[o.field];
    if (x === undefined || x === null || x === '') throw bad(`Bitte „${o.label}“ wählen.`);
    if (o.field === 'qty') {
      const n = Number(x);
      if (!Number.isInteger(n) || n < (prop.type === 'ipo' ? 0 : 1) || n > 9999) throw bad('Stückzahl: ganze Zahl von 1 bis 9999');
      v.qty = n;
      delete v.all;
    } else if (o.field.startsWith('vote.')) {
      if (!VOTE[x]) throw bad('Ungültige Stimme');
      v.choices = { ...(v.choices ?? {}), [o.field.slice(5)]: String(x) };
    } else {
      const allowed = o.field === 'side' ? ['buy', 'sell'] : o.field === 'limit' ? Object.keys(LIM) : o.field === 'valid' ? Object.keys(VAL) : o.field === 'conf' ? Object.keys(CONF) : o.field === 'choice' ? Object.keys(v.labels ?? {}) : [];
      if (!allowed.includes(String(x))) throw bad(`Ungültige Angabe für „${o.label}“`);
      v[o.field] = String(x);
    }
  }
  return v;
}

/** Vorschlag ausführen – NUR aus der Bestätigung im Spiel aufrufen. Wirft bei Fehlern (Vorschlag bleibt offen). */
export function execute(g, p, prop, input = {}, ctx = {}) {
  if (prop.type === 'beschluss') return executeLever(g, p, prop, input);   // firm.decide / staff / brand wie die Oberfläche
  if (MAPPE_TYPES.has(prop.type)) return executeMappe(g, p, prop, input, ctx);
  const v = resolve(prop, input);
  const cid = `rm${crypto.createHash('sha1').update(`${p.id}:${prop.id}`).digest('hex').slice(0, 24)}`;
  if (prop.type === 'order') {
    const s = g.stocks.get(v.symbol);
    if (!s) throw bad('Unbekanntes Wertpapier');
    if (v.all) {
      v.qty = Math.max(0, Math.floor(p.positions?.[v.symbol]?.qty ?? 0));
      if (v.qty < 1) throw bad('Kein Bestand mehr im Depot – „alle“ ergibt 0 Stück.');
    }
    if (!['buy', 'sell'].includes(v.side) || !(v.qty >= 1)) throw bad('Order unvollständig');
    const price = v.limit && v.limit !== 'markt' ? limitPrice(s.last, v.side, v.limit) : null;
    const o = { symbol: v.symbol, side: v.side, qty: v.qty, type: price ? 'limit' : 'market', ...(price ? { price } : {}), tif: v.valid === 'woche' ? 'gtd' : 'day', clientId: cid };
    if (v.valid === 'woche') o.expireAt = (g.clock?.now?.() ?? Date.now()) + 7 * DAY;
    const order = g.placeOrder(p, o);
    return { text: `${SIDE[v.side]} ${v.qty} × ${v.symbol} ${price ? `Limit ${fmt(price)} €` : 'Markt'} – Order ${order?.status === 'filled' ? 'ausgeführt' : 'aufgegeben'}.`, values: v };
  }
  if (prop.type === 'ipo') {
    g.ipo.subscribe(p, v.ipoId, v.qty);
    return { text: v.qty ? `Zeichnung ${v.symbol}: ${v.qty} Stück.` : `Zeichnung ${v.symbol} gestrichen.`, values: v };
  }
  if (prop.type === 'tip') {
    g.predict.tip(p, v.qid, v.choice, Number(v.conf ?? 2));
    return { text: `Tipp abgegeben: ${v.labels?.[v.choice] ?? v.choice}.`, values: v };
  }
  if (prop.type === 'agm') {
    if (!Object.keys(v.choices ?? {}).length) throw bad('Keine Stimme angekreuzt');
    g.agm.vote(p, v.agmId, v.choices);
    return { text: `Stimmen zur HV ${v.symbol} abgegeben.`, values: v };
  }
  throw bad('Unbekannter Vorschlag');
}

// ================================================================ Analystenmappe (Ankreuzseite)
// Je angekreuzter Gruppe ein eigener Vorschlag (Zeile „r0.watch“, „r0.up“ …), damit der Spieler einzeln bestätigt oder
// verwirft. Ausgeführt wird über dieselben Spielfunktionen wie in der Oberfläche: Merkliste game.after.toggleWatch,
// Kursalarm game.after.addAlert (gleiche Prüfungen: Abstand zum Kurs, Höchstzahl, nicht notiert). „Morgen in die
// Ordermappe“ merkt die Aktie beim reMarkable-Dienst vor (ctx.includeOrder) – die nächste Ordermappe nimmt sie zuerst auf.
export const MAPPE_TYPES = new Set(['merkliste', 'kursalarm', 'vormerken']);
const ALERT_NOTE = 'aus der Analystenmappe';

/** Vorschläge aus der Ankreuzseite der Analystenmappe */
export function buildMappe(row, d) {
  const out = [];
  const k = row.key;
  const base = { symbol: row.symbol, name: row.name, ref: row.ref };
  const note = (x) => (x.korr?.length ? 'Ausgemalte Kästchen wurden als Korrektur nicht gezählt.' : '');
  const one = (name, type, values, label) => {
    const x = d[`${k}.${name}`];
    if (!x || x.state === 'leer') return;
    const open = x.state === 'ok' ? [] : [{ field: 'go', label, cands: ['ja'], why: x.why ?? 'Kreuz undeutlich' }];
    out.push({ row: `${k}.${name}`, type, values: { ...base, ...values }, open, note: note(x) });
  };
  one('watch', 'merkliste', { action: row.watched ? 'remove' : 'add' }, row.watched ? 'Von der Merkliste nehmen?' : 'Auf die Merkliste setzen?');
  for (const dir of ['up', 'down']) {
    const x = d[`${k}.${dir}`];
    if (!x || x.state === 'leer') continue;
    const pct = x.state === 'ok' ? Number(x.value) : null;
    const cands = [...new Set((x.cands ?? []).map(String))].filter((c) => ['5', '10'].includes(c));
    const open = x.state === 'ok' ? [] : [{ field: 'pct', label: `Kursalarm ${dir === 'up' ? 'steigt' : 'fällt'} um`, cands: cands.length ? cands : ['5', '10'], why: x.why ?? 'Kreuz undeutlich' }];
    out.push({ row: `${k}.${dir}`, type: 'kursalarm', values: { ...base, dir, pct }, open, note: note(x) });
  }
  if (row.level) one('lvl', 'kursalarm', { dir: row.level.dir, level: row.level.price, src: row.level.src }, 'Kursalarm an der Marke?');
  one('order', 'vormerken', {}, 'In die nächste Ordermappe?');
  return out;
}

const alertWord = (v) => (v.level ? `${v.dir === 'above' ? 'steigt über' : 'fällt unter'} ${fmt(v.level)} €` : `${v.dir === 'up' ? 'steigt' : 'fällt'} um ${v.pct ?? '?'} %`);
function summaryMappe(prop) {
  const v = prop.values ?? {};
  if (prop.type === 'merkliste') return `${v.symbol} ${v.action === 'remove' ? 'von der Merkliste nehmen' : 'auf die Merkliste setzen'}`;
  if (prop.type === 'kursalarm') return `Kursalarm ${v.symbol}: ${alertWord(v)}`;
  if (prop.type === 'vormerken') return `${v.symbol} morgen in die Ordermappe`;
  return '';
}

/** Alarmkurs: Prozent vom aktuellen Kurs (beim Bestätigen) bzw. die Marke */
export function alertPrice(v, last) {
  if (v.level) return Math.round(v.level * 100) / 100;
  if (!(last > 0) || !(v.pct > 0)) return null;
  return Math.round(last * (v.dir === 'up' ? 1 + v.pct / 100 : 1 - v.pct / 100) * 100) / 100;
}

function liveMappe(g, p, prop) {
  const v = prop.values ?? {};
  const warn = [];
  let err = '', price = null, alarm = null;
  try {
    const s = g.stocks?.get(v.symbol);
    if (!s || s.delisted) return { text: summaryMappe(prop), price, limit: null, cost: null, alarm, warn, err: 'Das Wertpapier wird nicht mehr gehandelt.' };
    price = s.last;
    const watched = (p.watch ?? []).includes(v.symbol);
    if (prop.type === 'merkliste') {
      if (v.action === 'add' && watched) warn.push('Steht schon auf deiner Merkliste – es ändert sich nichts.');
      if (v.action === 'remove' && !watched) warn.push('Steht nicht mehr auf deiner Merkliste – es ändert sich nichts.');
    } else if (prop.type === 'kursalarm') {
      alarm = alertPrice(v, s.last);
      if (v.level && ((v.dir === 'above' && s.last >= v.level) || (v.dir === 'below' && s.last <= v.level))) err = `Der Kurs (${fmt(s.last)} €) hat die Marke schon ${v.dir === 'above' ? 'überschritten' : 'unterschritten'}.`;
      if (v.ref > 0 && Math.abs(s.last / v.ref - 1) > 0.03) warn.push(`Kurs seit der Mappe ${s.last > v.ref ? 'gestiegen' : 'gefallen'}: ${fmt(v.ref)} → ${fmt(s.last)} €.`);
      const same = (p.alerts ?? []).find((a) => a.symbol === v.symbol && Number.isFinite(a.price) && alarm && Math.abs(a.price / alarm - 1) < 0.005);
      if (same) warn.push(`Ein Kursalarm bei ${fmt(same.price)} € besteht schon.`);
    } else if (prop.type === 'vormerken') {
      if (p.positions?.[v.symbol]?.qty > 0 || watched) warn.push('Steht schon im Depot bzw. auf der Merkliste und ist ohnehin in der Ordermappe – vorgemerkt wird trotzdem (dann ganz oben).');
    }
  } catch (e) { err = String(e?.message ?? 'Nicht prüfbar').slice(0, 160); }
  return { text: summaryMappe(prop), price, limit: null, cost: null, alarm, warn, err };
}

/** offene Teile füllen: Prozentstufe bzw. „ja“ bei undeutlichem Kreuz */
function resolveMappe(prop, input = {}) {
  const v = structuredClone(prop.values ?? {});
  const inp = input && typeof input === 'object' ? input : {};
  for (const o of prop.open ?? []) {
    const x = inp[o.field];
    if (x === undefined || x === null || x === '') throw bad(`Bitte „${o.label}“ wählen.`);
    if (!(o.cands ?? []).map(String).includes(String(x))) throw bad(`Ungültige Angabe für „${o.label}“`);
    if (o.field === 'pct') v.pct = Number(x);
  }
  return v;
}

/** Ankreuzseite ausführen – NUR aus der Bestätigung im Spiel. ctx.includeOrder(symbol) merkt für die Ordermappe vor. */
export function executeMappe(g, p, prop, input = {}, ctx = {}) {
  const v = resolveMappe(prop, input);
  const s = g.stocks?.get(v.symbol);
  if (!s) throw bad('Unbekanntes Wertpapier');
  if (prop.type === 'merkliste') {
    const on = (p.watch ?? []).includes(v.symbol);
    if (v.action === 'remove' ? !on : on) return { text: `${v.symbol} ${on ? 'steht schon auf' : 'steht nicht auf'} der Merkliste – nichts geändert.`, values: v };
    g.after.toggleWatch(p, v.symbol);
    return { text: `${v.symbol} ${v.action === 'remove' ? 'von der Merkliste genommen' : 'auf die Merkliste gesetzt'}.`, values: v };
  }
  if (prop.type === 'kursalarm') {
    if (v.level && ((v.dir === 'above' && s.last >= v.level) || (v.dir === 'below' && s.last <= v.level))) throw bad('Der Kurs hat die Marke schon erreicht – Kursalarm nicht gesetzt.');
    const price = alertPrice(v, s.last);
    if (!price) throw bad('Kursalarm unvollständig');
    g.after.addAlert(p, { symbol: v.symbol, price, note: ALERT_NOTE });
    return { text: `Kursalarm ${v.symbol} bei ${fmt(price)} € gesetzt.`, values: { ...v, price } };
  }
  if (prop.type === 'vormerken') {
    if (typeof ctx.includeOrder !== 'function') throw bad('Vormerken gerade nicht möglich');
    ctx.includeOrder(v.symbol);
    return { text: `${v.symbol} kommt in die nächste Ordermappe.`, values: v };
  }
  throw bad('Unbekannter Vorschlag');
}
