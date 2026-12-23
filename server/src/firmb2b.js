// Lieferkette der Spielerfirmen, Stufe 4: Handel zwischen Spielerfirmen (docs/LIEFERKETTE.md Abschnitt 7.6, 7.7).
//
// Eine Spielerfirma liefert einer anderen ein Vorprodukt ihrer Branche (z. B. Chemie → „Chemie und Kunststoffe“) oder fährt
// als Logistikfirma einen Teil ihrer Fracht. Beide Seiten müssen zustimmen (Vorschlag und Annahme, jeweils der Gründer oder
// der Zuständige des Bereichs: Lieferant über den Vertrieb, Abnehmer über Einkauf bzw. Lager und Logistik).
//
// Grundsätze (Abschnitt 1, 2.6, 7.6) – keine Geldmaschine:
//  – Preis immer Index: Abgerechnet wird zum Einkaufspreis, den der Abnehmer ohnehin zahlt (Index bzw. Rahmenpreis), dazu ein
//    Auf- oder Abschlag aus R.SUPPLY_PRICE (−2/0/+2 %). Die Menge ist kein Zusatzgeschäft (der Lieferant verkauft sie sonst an
//    den Markt), deshalb fließt zwischen den Firmen nur dieser Auf-/Abschlag – genau gleich groß auf beiden Seiten, also eine
//    reine Umverteilung, gedeckelt über das Volumen (Anteil ≤ firmScB2bShare des Bedarfs, ≤ firmScB2bVolE × E der kleineren
//    Firma). Freunde und Clan nur zum Index (0 %), gleicher Anschluss verboten (Befund an die Börsenaufsicht).
//  – Keine Kreisgeschäfte: zwischen zwei Firmen nur eine Lieferrichtung, kein Kreis über Dritte mit demselben Vorprodukt,
//    nicht in derselben Branche, höchstens R.PARTNER_MAX Verträge je Firma, nach einem Ende zwei Quartale Pause für das Paar.
//  – Lieferfähigkeit echt, aber ohne Ketten: Der Anteil des Lieferanten kommt mit dessen Verfügbarkeit vom Vortag
//    (Versorgung seiner eigenen Vorprodukte, ohne Vorprodukte, die er selbst von Spielerfirmen bezieht – höchstens eine Stufe).
//    Fehlmengen schließt der Abnehmer wie sonst (Bestand, Zweitlieferant, Spotmarkt); der Lieferant zahlt eine
//    Vertragsstrafe von firmScB2bPen der Fehlmenge, höchstens netDefaultCapPct seines Eigenkapitals je Quartal.
//  – Spediteur: Zuverlässigkeit (Lieferquote der Logistikfirma) zählt anteilig wie ein Spediteurwechsel (firmlog
//    setB2bCarrier, strukturell über C.level); Ausfälle der Logistikfirma kosten den Abnehmer einen Ersatzspediteur.
//  – Kein Kurseffekt: Wirkung nur über die Kasse (Abweichungsrechnung je Quartal) und – beim Spediteur – das Gewinnniveau.
//    Insider: Neue Verträge nur, wenn keine der beiden Firmen eine unveröffentlichte Insiderinformation hat.
//  – Fester Zufall ist nicht nötig: Alles folgt aus dem Zustand der Firmen. Ausstieg: Laufzeit 2/4/6 Quartale, vorzeitig
//    mit Ablöse von einem Quartal Auf-/Abschlag an die Seite, die ihren Vorteil verliert.
import * as SC from './firmsc.js';
import * as SR from './scrules.js';
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as SCL from './firmlog.js';
import { registerTodo } from './todo.js';
import { registerStage } from './scstages.js';   // nicht über SC: Importkreis
import { clamp, uid } from './util.js';

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const qdOf = (F) => Math.max(1, Number(F.cfg.quarterDays ?? 21));
/** Was eine Branche anderen Spielerfirmen liefern kann (Index der Einkaufsindizes; fracht = Spediteur) */
export const SELL = {
  industry: ['teile', 'stahl'], auto: ['teile', 'zellen'], materials: ['chemie', 'stahl'], pharma: ['wirkstoff'], health: ['wirkstoff'],
  tech: ['chips', 'lizenz', 'rechen'], media: ['lizenz', 'papier'], telecom: ['rechen'], consumer: ['papier'], defense: ['teile'],
  realestate: ['bau'], logistics: ['fracht'], utilities: [], energy: [], banks: [],
};
export const SHARES = [0.1, 0.2, 0.3];
/** Pause für ein Firmenpaar nach dem Ende eines Vertrags (Quartale) */
export const COOL_Q = 2;
const fmtE = (v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio. €` : `${Math.round(v).toLocaleString('de-DE')} €`);
const pctS = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(Math.round(x * 1000) / 10).toLocaleString('de-DE')} %`;
const lbl = (i) => (i === 'fracht' ? 'Transporte (Spediteur)' : SR.INDICES[i]?.label ?? i);

/** Handel aktiv: Stufe 4, firmScB2b, Partnerschaften an */
export const b2bOn = (F) => SC.stage(F) >= 4 && F.cfg.firmScB2b !== false && F.cfg.firmPartners !== false;
const getF = (F, id) => (F.get ? F.get(id) : (F.list ?? []).find((y) => y.id === id) ?? null);
const actives = (F) => (F.active ? F.active() : F.list ?? []).filter((y) => y.status !== 'closed');
const minTier = (F) => clamp(Math.round(Number(F.cfg.firmScB2bMinTier ?? 1)), 0, 2);
const shareMax = (F) => clamp(Number(F.cfg.firmScB2bShare ?? 0.3), 0, 1);
const volE = (F) => clamp(Number(F.cfg.firmScB2bVolE ?? 0.08), 0, 1);
const penK = (F) => clamp(Number(F.cfg.firmScB2bPen ?? 0.05), 0, 0.5);

// ====================================================================== Zustand
/** spielweite Verträge in F.sc.b2b (gespeichert mit meta:firm), je Firma Posteingang, Abrechnung, Verfügbarkeit */
function list(F) { F.sc.b2b ??= []; return F.sc.b2b; }
function ensureB2b(F, pf) {
  const x = SC.ensure(F, pf);
  x.b2b ??= { inbox: [], acc: {}, al: null, done: [], cool: {} };
  x.b2b.acc ??= {}; x.b2b.inbox ??= []; x.b2b.done ??= []; x.b2b.cool ??= {};
  return x.b2b;
}
const accOf = (F, pf, area) => (ensureB2b(F, pf).acc[area] ??= { fee: 0, pen: 0, extra: 0 });
const mineC = (F, pf) => list(F).filter((c) => c.sup === pf.id || c.buy === pf.id);
const buyArea = (kind) => (kind === 'fracht' ? 'logistik' : 'einkauf');

// ====================================================================== Regeln (rein)
/** Nähe der Gründer: gleicher Anschluss (verboten), Freunde/Clan (nur Indexpreis) – wie firmmarket.closeness */
export function closeness(F, a, b) {
  const g = F.g, pa = g?.players?.get?.(a.owner), pb = g?.players?.get?.(b.owner);
  const ip = !!g?.sharedIp?.(a.owner, b.owner);
  const friends = !!pa && !!pb && ((pa.follows ?? []).includes(pb.id) || (pb.follows ?? []).includes(pa.id));
  const cl = g?.clubs?.clubOf?.(a.owner);
  const clan = !!cl && !!g.clubs.isMember?.(b.owner, cl.id);
  return { ip, near: friends || clan };
}
/** Kreis: Gibt es schon einen Weg buy → … → sup über Verträge mit demselben Vorprodukt (oder irgendeine Gegenrichtung)? */
export function cycleOf(contracts, sup, buy, input) {
  if (contracts.some((c) => (c.sup === buy && c.buy === sup))) return 'gegen';
  const seen = new Set([buy]);
  const stack = [buy];
  while (stack.length) {
    const v = stack.pop();
    for (const c of contracts) {
      if (c.in !== input || c.sup !== v) continue;
      if (c.buy === sup) return 'kreis';
      if (!seen.has(c.buy)) { seen.add(c.buy); stack.push(c.buy); }
    }
  }
  return null;
}
/**
 * Volumen je Quartal (€): Anteil des Bedarfs des Abnehmers, höchstens volE × E der kleineren Firma, geteilt durch die Zahl
 * der Verträge der beteiligten Firma mit den meisten Verträgen (n) – so bleiben alle Verträge einer Firma zusammen
 * unter volE × E und der Vorteil aus dem Preisband unter 2 % × volE je Quartal.
 */
export function volumeOf({ need, share, Ebuy, Esup, volEK, n = 1 }) {
  const cap = (volEK * Math.max(0, Math.min(Ebuy, Esup))) / Math.max(1, n);
  return Math.max(0, Math.min(share * Math.max(0, need), cap));
}
/** unveröffentlichte Insiderinformation (wie firmgov.insidePending) */
const insidePending = (pf) => (pf.inside ?? []).some((i) => i.report === pf.reports && !i.published);
/** Bedarf des Abnehmers je Quartal (€): Vorprodukt aus dem Einkaufsplan bzw. Fracht aus dem Logistikplan */
function needOf(pf, input) {
  const x = pf.sc;
  if (input === 'fracht') return fin(x?.lplan?.fr);
  return fin(x?.plan?.need?.[input]);
}

/**
 * Prüfung eines Vertrags (Vorschlag und Annahme): Rollen, Branchen, Vorprodukt, Preisband, Nähe, Grenzen, Kreis, Insider.
 * Wirft mit verständlicher Meldung; meldet gleichen Anschluss an die Börsenaufsicht.
 */
function check(F, sup, buy, o) {
  if (!b2bOn(F)) throw new Error('Handel zwischen Spielerfirmen (Lieferkette Stufe 4) ist derzeit abgeschaltet');
  for (const q of [sup, buy]) if (!q || q.status === 'closed' || q.status === 'ipo') throw new Error('Beide Firmen müssen aktiv sein (nicht in der Zeichnung)');
  if (sup === buy || sup.owner === buy.owner) throw new Error('Mit der eigenen Firma geht das nicht');
  const cl = closeness(F, sup, buy);
  if (cl.ip) {
    F.g?.findings?.([{ owner: sup.owner, kind: 'multiaccount', detail: `Liefervertrag Lieferkette ${sup.name} → ${buy.name} vom selben Anschluss` }]);
    throw new Error('Börsenaufsicht: Verträge zwischen Konten vom selben Anschluss sind nicht erlaubt');
  }
  if (sup.sector === buy.sector) throw new Error('Nicht in derselben Branche – dort herrscht Wettbewerb');
  const t = minTier(F);
  if ((sup.growth?.tier ?? 0) < t || (buy.growth?.tier ?? 0) < t) throw new Error('Handel zwischen Spielerfirmen erst ab dem Mittelstand (beide Firmen)');
  const input = String(o.in ?? '');
  if (!(SELL[sup.sector] ?? []).includes(input)) throw new Error(`${sup.name} kann ${lbl(input)} nicht liefern (Branche passt nicht)`);
  if (input === 'fracht') {
    if (!buy.sc?.lplan || !(needOf(buy, 'fracht') > 0)) throw new Error(`${buy.name} hat keine Transporte, die ein Spediteur fahren könnte`);
    if (buy.sc.fleet) throw new Error(`${buy.name} fährt mit eigenem Fuhrpark`);
  } else if (!(needOf(buy, input) > 0) || SR.INDICES[input]?.via) throw new Error(`${buy.name} kauft ${lbl(input)} nicht ein`);
  const price = Number(o.price ?? 0);
  if (!R.SUPPLY_PRICE.includes(price)) throw new Error('Preis: Index oder höchstens 2 % Auf- oder Abschlag');
  if (price !== 0 && cl.near) throw new Error('Börsenaufsicht: Zwischen Freunden und Clan-Mitgliedern gilt der Indexpreis (keine Vermögensverschiebung)');
  const share = Number(o.share);
  if (!SHARES.includes(share) || share > shareMax(F) + 1e-9) throw new Error(`Anteil 10, 20 oder 30 % des Bedarfs (höchstens ${Math.round(shareMax(F) * 100)} %)`);
  const quarters = Number(o.quarters ?? 4);
  if (!R.SUPPLY_Q.includes(quarters)) throw new Error('Laufzeit 2, 4 oder 6 Quartale');
  const cs = list(F);
  if (cs.some((c) => c.sup === sup.id && c.buy === buy.id && c.in === input)) throw new Error('Diesen Vertrag gibt es schon');
  const cyc = cycleOf(cs, sup.id, buy.id, input);
  if (cyc) throw new Error(cyc === 'gegen' ? 'Kein Kreisgeschäft: Zwischen zwei Firmen gibt es nur eine Lieferrichtung' : 'Kein Kreisgeschäft: Die Ware käme über andere Firmen zurück');
  const shareNow = cs.filter((c) => c.buy === buy.id && c.in === input).reduce((a, c) => a + c.share, 0);
  if (shareNow + share > shareMax(F) + 1e-9) throw new Error(`Höchstens ${Math.round(shareMax(F) * 100)} % eines Vorprodukts von Spielerfirmen`);
  for (const q of [sup, buy]) {
    if (mineC(F, q).length >= R.PARTNER_MAX) throw new Error(`Höchstens ${R.PARTNER_MAX} Verträge der Lieferkette je Firma (${q.name})`);
  }
  const cool = Math.max(fin(ensureB2b(F, sup).cool[buy.id], -1e9), fin(ensureB2b(F, buy).cool[sup.id], -1e9));
  if (F.g.day < cool) throw new Error(`Nach einem Vertragsende pausiert das Firmenpaar bis Handelstag ${cool}`);
  if ((sup.status === 'listed' && insidePending(sup)) || (buy.status === 'listed' && insidePending(buy))) throw new Error('Solange eine der Firmen eine unveröffentlichte Insiderinformation hat, keine neuen Verträge');
  return { input, price, share, quarters, near: cl.near };
}
function partnerOf(F, pf, to) {
  const t = String(to ?? '').trim().toLowerCase();
  const q = actives(F).find((y) => y.symbol?.toLowerCase() === t || y.name?.toLowerCase() === t || y.id === to);
  if (!q || q === pf) throw new Error('Unbekannte Spielerfirma');
  return q;
}

// ====================================================================== Spieler-Aktion firmScB2b
/**
 * {op: 'propose', to, role: 'liefert'|'bezieht', in, share, price, quarters} · {op: 'accept'|'decline', id} · {op: 'end', id}
 * Berechtigung je Rolle: Lieferant über den Vertrieb, Abnehmer über Einkauf (Fracht: Lager und Logistik).
 */
export function trade(F, p, o = {}) {
  if (!b2bOn(F)) throw new Error('Handel zwischen Spielerfirmen (Lieferkette Stufe 4) ist derzeit abgeschaltet');
  const op = String(o.op ?? '');
  const g = F.g;
  if (op === 'propose') {
    const roleMe = o.role === 'liefert' ? 'liefert' : 'bezieht';
    const input = String(o.in ?? '');
    const pf = SC.areaFirm(F, p, roleMe === 'liefert' ? 'vertrieb' : buyArea(input === 'fracht' ? 'fracht' : 'ware'));
    const q = partnerOf(F, pf, o.to);
    const sup = roleMe === 'liefert' ? pf : q, buy = roleMe === 'liefert' ? q : pf;
    const c = check(F, sup, buy, o);
    const bq = ensureB2b(F, q);
    if (bq.inbox.some((y) => y.from === pf.id)) throw new Error('Es liegt schon ein Vorschlag bei dieser Firma');
    const days = Math.max(1, Math.round(Number(F.cfg.firmScDays ?? 5))) * 2;
    bq.inbox.push({ id: uid(4), from: pf.id, fromName: pf.name, sup: sup.id, buy: buy.id, in: c.input, share: c.share, price: c.price, quarters: c.quarters, day: g.day, due: g.day + days });
    const area = q === sup ? 'vertrieb' : buyArea(c.input === 'fracht' ? 'fracht' : 'ware');
    tellArea(F, q, area, `Liefervertrag: Vorschlag von ${pf.name}`, `${sup.name} liefert ${buy.name} ${lbl(c.input)}: ${Math.round(c.share * 100)} % des Bedarfs für ${c.quarters} Quartale, Preis Index ${c.price ? pctS(c.price) : '(ohne Auf- oder Abschlag)'}. Annehmen oder ablehnen unter „Geschäft → Lage & Partner“.`);
    SC.logEntry(F, pf, roleMe === 'liefert' ? 'vertrieb' : buyArea(c.input === 'fracht' ? 'fracht' : 'ware'), 'b2b', `Vorschlag an ${q.name}: ${lbl(c.input)}, ${Math.round(c.share * 100)} %, ${c.quarters} Quartale, Index ${pctS(c.price)}`);
    F.logDecision?.(pf, { kind: 'partner', text: `Liefervertrag (Lieferkette) an ${q.name} vorgeschlagen` });
  } else if (op === 'accept' || op === 'decline') {
    const own = F.firmOf ? F.firmOf(p.id) : F.founderFirm(p);
    if (!own) throw new Error('Du hast keine Firma');
    const bx = ensureB2b(F, own);
    const pr = bx.inbox.find((y) => y.id === String(o.id ?? ''));
    if (!pr) throw new Error('Unbekannter Vorschlag');
    const pf = SC.areaFirm(F, p, own.id === pr.sup ? 'vertrieb' : buyArea(pr.in === 'fracht' ? 'fracht' : 'ware'));
    bx.inbox = bx.inbox.filter((y) => y !== pr);
    const from = getF(F, pr.from);
    if (op === 'decline' || !from) {
      if (from) F.tell?.(from, 'Liefervertrag abgelehnt', `${pf.name} hat den Vorschlag (${lbl(pr.in)}) abgelehnt.`);
      F.touch?.();
      return F.view(p);
    }
    const sup = getF(F, pr.sup), buy = getF(F, pr.buy);
    const c = check(F, sup, buy, pr);
    start(F, sup, buy, c);
  } else if (op === 'end') {
    const own = F.firmOf ? F.firmOf(p.id) : F.founderFirm(p);
    if (!own) throw new Error('Du hast keine Firma');
    const c = list(F).find((y) => y.id === String(o.id ?? '') && (y.sup === own.id || y.buy === own.id));
    if (!c) throw new Error('Unbekannter Vertrag');
    const pf = SC.areaFirm(F, p, own.id === c.sup ? 'vertrieb' : buyArea(c.kind));
    // Ablöse: ein Quartal Auf-/Abschlag an die Seite, die ihren Vorteil verliert (zwischen Freunden 0)
    const sup = getF(F, c.sup), buy = getF(F, c.buy);
    let fee = 0;
    if (c.price > 0 && pf === buy) fee = c.price * fin(c.V);
    if (c.price < 0 && pf === sup) fee = -c.price * fin(c.V);
    if (fee >= 1) {
      const other = pf === sup ? buy : sup;
      bookNow(F, pf, pf === sup ? 'vertrieb' : buyArea(c.kind), -fee);
      bookNow(F, other, other === sup ? 'vertrieb' : buyArea(c.kind), fee);
    }
    end(F, c, `vorzeitig gekündigt von ${pf.name}${fee >= 1 ? ` (Ablöse ${fmtE(fee)})` : ''}`);
  } else throw new Error('Unbekannte Aktion');
  F.touch?.();
  return F.view(p);
}
function tellArea(F, pf, area, title, text) {
  const pid = SC.areaPid(F, pf, area);
  if (pid) F.g?.notify?.(pid, { kind: 'firm', title, text, action: { view: 'gruender', area: 'geschaeft/partner' } });
  F.tell?.(pf, title, text);
}
function bookNow(F, pf, area, v) {
  const s = F.stockOf?.(pf);
  if (!s?.fund || !Number.isFinite(v) || Math.abs(v) < 1) return;
  // Buchhaltung Stufe 4b: Auf-/Abschlag und Vertragsstrafe als laufende Abweichung – beim Lieferanten im Erlös der
  // Lieferungen an Partner, beim Abnehmer im Material bzw. in der Fracht (sonst wie bisher als Einmalposten)
  if (C.acc4b(F, pf, s)) C.mut(F, pf, s, () => C.bookRun(F, pf, s, v, { konto: area === 'vertrieb' ? 'ERL.b2b' : area === 'logistik' ? 'LOG' : 'MAT' }), area);
  else C.mut(F, pf, s, () => C.book(F, pf, s, v), area);
  pf.sc.ledger[area] = Math.round((pf.sc.ledger[area] ?? 0) + v);
}
/** Vertrag beginnen: Spediteur strukturell beim Abnehmer, für den Lieferanten ein Abschluss im Vertrieb */
function start(F, sup, buy, c) {
  const k = c.input === 'fracht' ? 'fracht' : 'ware';
  const ct = { id: uid(4), sup: sup.id, buy: buy.id, supName: sup.name, buyName: buy.name, kind: k, in: c.input, share: c.share, price: c.price, left: c.quarters, q: c.quarters, day: F.g.day, V: 0, al: { n: 0, a: 0 }, sum: { fee: 0, pen: 0 } };
  list(F).push(ct);
  ct.V = Math.round(volOf(F, ct));
  if (k === 'fracht') carrier(F, buy, ct);
  for (const [q, area] of [[sup, 'vertrieb'], [buy, buyArea(k)]]) SC.logEntry(F, q, area, 'b2b', `Liefervertrag: ${sup.name} liefert ${buy.name} ${lbl(c.input)} (${Math.round(c.share * 100)} %, ${c.quarters} Quartale, Index ${pctS(c.price)})`);
  const sx = sup.sc?.sales;
  if (sx) sx.ev.b2b = (sx.ev.b2b ?? 0) + 1;   // für den Lieferanten ein Abschluss im Vertrieb (Weg direkt, Abschnitt 7.7)
  F.tell?.(sup, 'Liefervertrag geschlossen', `${sup.name} liefert ${buy.name} ${lbl(c.input)} für ${c.quarters} Quartale.`);
  F.tell?.(buy, 'Liefervertrag geschlossen', `${sup.name} liefert euch ${lbl(c.input)} für ${c.quarters} Quartale (${Math.round(c.share * 100)} % des Bedarfs).`);
  F.touch?.();
  return ct;
}
/** Vertrag beenden: Spediteur zurück, Pause für das Paar; offene Abrechnungen bucht jede Firma mit ihrem nächsten Bericht */
function end(F, c, why, { quiet = false } = {}) {
  F.sc.b2b = list(F).filter((y) => y !== c);
  const sup = getF(F, c.sup), buy = getF(F, c.buy);
  if (c.kind === 'fracht' && buy && buy.status !== 'closed') { const s = F.stockOf?.(buy); if (s?.fund) SCL.setB2bCarrier(F, buy, s, null); }
  const cool = F.g.day + COOL_Q * qdOf(F);
  for (const [q, o] of [[sup, buy], [buy, sup]]) {
    if (!q || q.status === 'closed') continue;
    const b = ensureB2b(F, q);
    if (o) b.cool[o.id] = cool;
    b.done = [{ id: c.id, partner: q === sup ? c.buyName : c.supName, role: q === sup ? 'liefert' : 'bezieht', in: c.in, day: c.day, end: F.g.day, why, fee: Math.round(q === sup ? c.sum.fee : -c.sum.fee), pen: Math.round(q === sup ? -c.sum.pen : c.sum.pen) }, ...b.done].slice(0, 6);
    SC.logEntry(F, q, q === sup ? 'vertrieb' : buyArea(c.kind), 'b2b', `Liefervertrag ${c.supName} → ${c.buyName} (${lbl(c.in)}) beendet: ${why}`);
    if (!quiet) F.tell?.(q, 'Liefervertrag beendet', `${c.supName} → ${c.buyName} (${lbl(c.in)}): ${why}.`);
  }
  F.touch?.();
}
/** Spediteur: Zuverlässigkeit der Logistikfirma (ihre Lieferquote) anteilig wie ein Spediteurwechsel */
function carrier(F, buy, c) {
  const s = F.stockOf?.(buy);
  if (!s?.fund) return;
  const sup = getF(F, c.sup);
  const phi = list(F).filter((y) => y.buy === buy.id && y.kind === 'fracht').reduce((a, y) => a + y.share, 0);
  const rel = clamp(fin(sup?.sc?.otif?.q, 95), 60, 98);
  SCL.setB2bCarrier(F, buy, s, phi > 0 ? { phi, rel } : null);
}
function volOf(F, c) {
  const sup = getF(F, c.sup), buy = getF(F, c.buy);
  const ss = sup && F.stockOf?.(sup), sb = buy && F.stockOf?.(buy);
  if (!ss?.fund || !sb?.fund) return 0;
  const n = Math.max(mineC(F, sup).length, mineC(F, buy).length);
  return volumeOf({ need: needOf(buy, c.in), share: c.share, Ebuy: C.qE(sb), Esup: C.qE(ss), volEK: volE(F), n });
}

// ====================================================================== Verfügbarkeit (höchstens eine Stufe)
/** eigene Verfügbarkeit einer Firma heute: schwächstes eigenes Vorprodukt, ohne Vorprodukte von Spielerfirmen */
function alphaNow(F, pf) {
  const av = pf.sc?.buy?.av ?? {};
  const inB2b = new Set(list(F).filter((c) => c.buy === pf.id).map((c) => c.in));
  let a = 1;
  for (const [i, v] of Object.entries(av)) if (!inB2b.has(i)) a = Math.min(a, fin(v, 1));
  return clamp(a, 0, 1);
}
/** Verfügbarkeit des Lieferanten für den Abnehmer: Wert vom Vortag (unabhängig von der Reihenfolge der Firmen) */
function alphaOf(F, sup) {
  const al = sup?.sc?.b2b?.al;
  if (!sup || sup.status === 'closed') return 0;
  if (!al) return 1;
  return al.cur && al.cur.day < F.g.day ? fin(al.cur.a, 1) : fin(al.prev, 1);
}
/** Haken für firmsc.buyDay: Anteil und Verfügbarkeit der liefernden Spielerfirmen für ein Vorprodukt */
function b2bIn(F, pf, i) {
  if (!b2bOn(F)) return null;
  const cs = list(F).filter((c) => c.buy === pf.id && c.in === i && c.kind === 'ware');
  if (!cs.length) return null;
  let phi = 0, a = 0;
  for (const c of cs) { const al = alphaOf(F, getF(F, c.sup)); phi += c.share; a += c.share * al; }
  return phi > 0 ? { phi, alpha: a / phi } : null;
}

// ====================================================================== Takt
function b2bDay(F, pf, s) {
  const b = pf.sc?.b2b;
  if (!b2bOn(F)) {
    // Rückstufung unter Stufe 4: alle Verträge enden ohne Ablöse, Spediteur zurück; Abrechnung mit dem nächsten Bericht
    for (const c of mineC(F, pf)) end(F, c, 'Handel zwischen Spielerfirmen abgeschaltet', { quiet: true });
    if (b?.inbox?.length) b.inbox = [];
    if (pf.sc?.net?.b2b && s?.fund) SCL.setB2bCarrier(F, pf, s, null);
    return;
  }
  const x = ensureB2b(F, pf);
  const g = F.g, qd = qdOf(F);
  // eigene Verfügbarkeit des Tages festhalten (Lieferant für andere)
  const a = alphaNow(F, pf);
  x.al = { prev: x.al?.cur && x.al.cur.day < g.day ? x.al.cur.a : fin(x.al?.prev, 1), cur: { day: g.day, a: r4(a) } };
  x.inbox = x.inbox.filter((y) => y.due >= g.day && getF(F, y.from)?.status !== 'closed');
  // als Abnehmer: Auf-/Abschlag und Vertragsstrafe je Handelstag (beide Seiten gleich groß)
  for (const c of mineC(F, pf).filter((y) => y.buy === pf.id)) {
    const sup = getF(F, c.sup);
    if (!sup || sup.status === 'closed') { end(F, c, 'Lieferant beendet'); continue; }
    c.V = Math.round(volOf(F, c));
    const al = alphaOf(F, sup);
    c.al.n++; c.al.a += al;
    const vd = c.V / qd;
    const fee = c.price * vd;
    const ab = accOf(F, pf, buyArea(c.kind)), as = accOf(F, sup, 'vertrieb');
    ab.fee -= fee; as.fee += fee; c.sum.fee += fee;
    const miss = (1 - al) * vd;
    if (miss > 0) {
      const ssup = F.stockOf?.(sup);
      const cap = (Number(F.cfg.netDefaultCapPct ?? 1) / 100) * Math.max(0, fin(ssup?.fund?.bs?.eq));
      const pen = Math.max(0, Math.min(penK(F) * miss, cap + as.pen));   // as.pen ist ≤ 0
      ab.pen += pen; as.pen -= pen; c.sum.pen += pen;
      // Spediteur fällt aus: Ersatzspediteur zum Spotaufschlag (Ware: schließt firmsc.buyDay über Bestand und Spotmarkt)
      if (c.kind === 'fracht') ab.extra += miss * Number(F.cfg.firmScSpotPrem ?? 0.3);
    }
  }
}
/** Quartalsbericht der Firma: Abrechnung buchen (Abweichung, nicht gedeckelt – sie ist über das Volumen begrenzt); Laufzeit */
function b2bQuarter(F, pf, s, entry) {
  const x = pf.sc?.b2b;
  if (x?.acc) {
    for (const [area, a] of Object.entries(x.acc)) {
      const v = a.fee + a.pen - a.extra;
      if (Math.abs(v) >= 1) {
        bookNow(F, pf, area, v);
        entry.ab[area] = Math.round((entry.ab[area] ?? 0) + v);
        entry.posten = [...(entry.posten ?? []), { k: 'b2b', area, plan: 0, ist: Math.round(-v), ab: Math.round(v), fee: Math.round(a.fee), pen: Math.round(a.pen), extra: Math.round(a.extra) }];
      }
    }
    x.acc = {};
  }
  if (!b2bOn(F)) return;
  for (const c of mineC(F, pf).filter((y) => y.buy === pf.id)) {
    c.left--;
    if (c.left <= 0) { end(F, c, 'Laufzeit erfüllt'); continue; }
    if (c.kind === 'fracht') carrier(F, pf, c);   // Lieferquote des Spediteurs aus seinem letzten Bericht
  }
}

// ====================================================================== Ansichten
function b2bView(F, pf, p) {
  if (!b2bOn(F) || !pf) return null;
  const x = ensureB2b(F, pf);
  const mine = p ? SC.areasOf(F, pf, p.id) : [];
  const tierOk = (pf.growth?.tier ?? 0) >= minTier(F);
  const sell = SELL[pf.sector] ?? [];
  const buyIns = Object.entries(pf.sc?.plan?.need ?? {}).filter(([i, v]) => v > 0 && !SR.INDICES[i]?.via).map(([i]) => i);
  const fr = pf.sc?.lplan && needOf(pf, 'fracht') > 0 && !pf.sc.fleet;
  const out = [];
  for (const q of actives(F)) for (const y of q.sc?.b2b?.inbox ?? []) if (y.from === pf.id) out.push({ id: y.id, to: q.name, in: y.in, inLabel: lbl(y.in), share: y.share, price: y.price, quarters: y.quarters, due: y.due, role: y.sup === pf.id ? 'liefert' : 'bezieht' });
  return {
    b2b: {
      tierOk, minTier: minTier(F), sell: sell.map((i) => ({ id: i, label: lbl(i) })), buy: [...buyIns.map((i) => ({ id: i, label: lbl(i) })), ...(fr ? [{ id: 'fracht', label: lbl('fracht') }] : [])],
      can: { liefert: mine.includes('vertrieb'), einkauf: mine.includes('einkauf'), logistik: mine.includes('logistik') },
      contracts: mineC(F, pf).map((c) => ({ id: c.id, role: c.sup === pf.id ? 'liefert' : 'bezieht', kind: c.kind, in: c.in, inLabel: lbl(c.in), partner: c.sup === pf.id ? c.buyName : c.supName, share: c.share, price: c.price, left: c.left, q: c.q, V: c.V,
        quote: c.al.n ? r4(c.al.a / c.al.n) : null, fee: Math.round(c.sup === pf.id ? c.sum.fee : -c.sum.fee), pen: Math.round(c.sup === pf.id ? -c.sum.pen : c.sum.pen) })),
      inbox: x.inbox.map((y) => ({ id: y.id, from: y.fromName, role: y.sup === pf.id ? 'liefert' : 'bezieht', in: y.in, inLabel: lbl(y.in), share: y.share, price: y.price, quarters: y.quarters, due: y.due })),
      out, done: x.done.slice(0, 4),
      partners: actives(F).filter((q) => q !== pf && q.owner !== pf.owner && q.status !== 'ipo').map((q) => ({ symbol: q.symbol, name: q.name, sector: q.sector, near: closeness(F, pf, q).near,
        sell: (SELL[q.sector] ?? []).filter((i) => i === 'fracht' ? fr : buyIns.includes(i)), canBuy: sell.filter((i) => (i === 'fracht' ? !!q.sc?.lplan && !q.sc.fleet : (q.sc?.plan?.need?.[i] ?? 0) > 0)) })).filter((q) => q.sector !== pf.sector),
      limits: { max: R.PARTNER_MAX, share: shareMax(F), volE: volE(F), pen: penK(F) }, prices: R.SUPPLY_PRICE, quarters: R.SUPPLY_Q, shares: SHARES.filter((v) => v <= shareMax(F) + 1e-9),
    },
  };
}
function adminRowB2b(F, pf) {
  const cs = mineC(F, pf);
  if (!cs.length && !pf.sc?.b2b?.inbox?.length) return null;
  return { b2b: cs.map((c) => `${c.supName} → ${c.buyName}: ${c.in} ${Math.round(c.share * 100)} %, ${pctS(c.price)}, noch ${c.left} Q., ${fmtE(c.V)} je Q.`), b2bVorschlaege: pf.sc?.b2b?.inbox?.length ?? 0 };
}
function diagB2b(F) {
  if (!b2bOn(F)) return null;
  const cs = list(F);
  const per = {};
  for (const c of cs) per[c.in] = (per[c.in] ?? 0) + 1;
  const flow = cs.reduce((a, c) => a + Math.abs(c.sum.fee), 0), pen = cs.reduce((a, c) => a + c.sum.pen, 0);
  return { handel: { vertraege: cs.length, jeVorprodukt: per, aufschlagSumme: Math.round(flow), strafenSumme: Math.round(pen), mitAufschlag: cs.filter((c) => c.price !== 0).length,
    lieferquote: cs.length ? r4(cs.reduce((a, c) => a + (c.al.n ? c.al.a / c.al.n : 1), 0) / cs.length) : null } };
}

registerStage({
  day: (F, pf, s) => b2bDay(F, pf, s),
  quarter: (F, pf, s, entry) => b2bQuarter(F, pf, s, entry),
  b2bIn: (F, pf, i) => b2bIn(F, pf, i),
  shift(pf, d) {
    const x = pf.sc?.b2b;
    if (!x) return;
    for (const y of x.inbox ?? []) { if (Number.isFinite(y.day)) y.day += d; if (Number.isFinite(y.due)) y.due += d; }
    for (const y of x.done ?? []) { if (Number.isFinite(y.day)) y.day += d; if (Number.isFinite(y.end)) y.end += d; }
    for (const k of Object.keys(x.cool ?? {})) x.cool[k] += d;
    if (x.al?.cur && Number.isFinite(x.al.cur.day)) x.al.cur.day += d;
  },
  view: (F, pf, p) => b2bView(F, pf, p),
  adminRow: (F, pf) => adminRowB2b(F, pf),
  diag: (F) => diagB2b(F),
  close(F, pf) {
    for (const c of mineC(F, pf)) end(F, c, `${pf.name} besteht nicht mehr`);
    for (const q of actives(F)) if (q.sc?.b2b?.inbox) q.sc.b2b.inbox = q.sc.b2b.inbox.filter((y) => y.from !== pf.id);
  },
});
/** Verträge spielweit verschieben (Neuaufsetzen der Börse): firmsc.shiftDays ruft shift je Firma, hier die Verträge */
export function shiftAll(F, d) { for (const c of F.sc?.b2b ?? []) if (Number.isFinite(c.day)) c.day += d; }
/** Spielleitung: Vertrag beenden (ohne Ablöse) */
export function adminEnd(F, id) {
  const c = list(F).find((y) => y.id === String(id ?? ''));
  if (!c) throw new Error('Unbekannter Vertrag');
  end(F, c, 'von der Spielleitung beendet');
  return { id: c.id, sup: c.supName, buy: c.buyName };
}
/** Messlauf und Tests: Vertrag direkt schließen (nach denselben Prüfungen wie die Annahme) */
export function startDirect(F, sup, buy, o) { return start(F, sup, buy, check(F, sup, buy, o)); }
export const contracts = (F) => list(F);

// ====================================================================== „Mein Tag“: Vorschläge anderer Firmen (heute)
registerTodo('firmscB2b', (g, p) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  const x = pf?.sc?.b2b;
  if (!x?.inbox?.length || pf.status === 'closed' || !b2bOn(F)) return [];
  return x.inbox.filter((y) => SC.todoOwner(F, pf, p, y.sup === pf.id ? 'vertrieb' : buyArea(y.in === 'fracht' ? 'fracht' : 'ware'))).slice(0, 2).map((y) => ({
    id: `firm-sc-b2b-${y.id}`, group: 'today', icon: 'alarm', title: `${pf.name}: Liefervertrag von ${y.fromName}`,
    detail: `${y.sup === pf.id ? 'Ihr liefert' : 'Ihr bezieht'} ${lbl(y.in)}, ${Math.round(y.share * 100)} % des Bedarfs, ${y.quarters} Quartale, Index ${pctS(y.price)}. Gilt bis Handelstag ${y.due}.`,
    target: { view: 'gruender', area: 'geschaeft/partner' } }));
});
