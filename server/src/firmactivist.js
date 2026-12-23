// Spielerfirmen: Aktivistische Aktionäre (Paket 1). Wer mindestens firmActMinPct (5 %) einer notierten Spielerfirma im
// Hauptdepot hält (Long-Bestand; Leerverkäufe zählen nicht) und das seit firmActHoldDays Handelstagen, kann für die
// nächste Hauptversammlung einen Antrag stellen:
//   dividende   – Dividendenquote eine Stufe höher (M.PAYOUTS)
//   rueckkauf   – Aktienrückkauf im Rahmen der Bilanz (wie der Vorstandsbeschluss, 75-%-Grenze der Gründergruppe)
//   abspaltung  – Nachbarsparte (Expansion) bzw. Tochterfirma abspalten – nur wenn es eine gibt (sonst ausgeblendet)
//   verguetung  – Vorstandsvergütung kürzen: der Vergütungspunkt dieser Versammlung fällt, nächste Saison halbe Obergrenze
//   misstrauen  – Misstrauensantrag: der Vorstand verliert ein Quartal lang Ausgabenrechte („rechte“: keine neuen
//                 Ausgaben aus dem Quartalsbudget) oder muss ein Sparprogramm annehmen („spar“: halber Budgetrahmen, kein
//                 Überziehen); dazu sinkt das Vertrauen. Die Firma selbst bleibt immer beim Gründer.
// Abstimmung auf der Hauptversammlung (agm.js) mit den Beständen zum Stichtag (Antragsfrist bzw. Einladung): später
// gekaufte Aktien zählen nicht. Die Gründergruppe stimmt gegen Aktionärsanträge (bei Vergütung und Misstrauen nur die
// Mitgründer). Andere Aktionäre schließen sich an (Bündnis) und stimmen automatisch dafür.
// Missbrauch: Gründergruppe und Konten vom selben Anschluss können keine Anträge gegen die eigene Firma stellen, ein
// Antrag je Aktionär und Versammlung, je Art nur einer (sonst anschließen), höchstens ACT.max je Versammlung, Haltefrist,
// Stichtag vor der Frist, Antragsteller unter der Schwelle → Antrag verfällt; Aufsicht: kein Antrag mit Leerverkauf.
import * as M from './firmmodel.js';
import * as G from './firmgov.js';
import * as C from './firmops.js';
import { SECTORS } from './world.js';
import { LINK_RE } from './messages.js';
import { clamp, cleanText, fmt, r2, uid } from './util.js';

export const ACT = { max: 3, statement: 280, spinCash: 0.5, spinLevel: -0.02, restrictTrust: 0.5 };
export const KINDS = {
  dividende: { title: 'Aktionärsantrag: höhere Dividende', short: 'Dividendenquote eine Stufe höher' },
  rueckkauf: { title: 'Aktionärsantrag: Aktienrückkauf', short: 'Rückkauf im Rahmen der Bilanz' },
  abspaltung: { title: 'Aktionärsantrag: Sparte abspalten', short: 'Nachbarsparte bzw. Tochter abspalten' },
  verguetung: { title: 'Aktionärsantrag: Vorstandsvergütung kürzen', short: 'Vergütung fällt, nächste Saison halbe Obergrenze', conflict: true },
  misstrauen: { title: 'Aktionärsantrag: Misstrauen gegen den Vorstand', short: 'ein Quartal eingeschränkte Ausgabenrechte oder Sparprogramm', conflict: true },
};
export const CONSEQ = { rechte: 'ein Quartal keine neuen Ausgaben aus dem Quartalsbudget', spar: 'ein Quartal Sparprogramm (halber Budgetrahmen, kein Überziehen)' };
/** weitere Abspaltungs-Kandidaten (z. B. Tochterfirmen aus einem anderen Modul): {list(F, pf) → [{id, name}], spin(F, pf, id)} */
export const SPIN_PROVIDERS = [];

export const on = (F) => C.on(F) && F.cfg.firmActivists !== false;
const minPct = (F) => clamp(Number(F.cfg.firmActMinPct ?? 5), 1, 50) / 100;
const holdDays = (F) => Math.max(0, Math.round(Number(F.cfg.firmActHoldDays ?? 5)));
const deadlineDays = (F) => Math.max(1, Math.round(Number(F.cfg.firmActDeadline ?? 2)));
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export function ensure(pf) {
  pf.act ??= { hold: {}, props: [], record: null, restrict: null, payCut: null, hist: [] };
  const x = pf.act;
  x.hold ??= {}; x.props ??= []; x.hist ??= [];
  return x;
}
const qtyOf = (p, sym) => Math.max(0, p?.positions?.[sym]?.qty ?? 0);
export const stakeOf = (s, p) => (s?.shares > 0 ? qtyOf(p, s.symbol) / s.shares : 0);

/** Saison, für deren Hauptversammlung ein neuer Antrag gilt (Antragsfrist: firmActDeadline Tage vor dem Termin) */
export function targetSeason(F, pf) {
  const g = F.g, n = g.season.n;
  if (g.agm?.state?.held?.[pf.symbol] === n || g.agm?.open?.some((m) => m.symbol === pf.symbol)) return n + 1;
  if (pf.agmDueSeason === n && Number.isFinite(pf.agmDue) && g.day > pf.agmDue - deadlineDays(F)) return n + 1;
  return n;
}
function spinTargets(F, pf) {
  const out = [];
  if (pf.expanded) out.push({ id: 'expansion', name: `Sparte ${SECTORS[pf.expanded]?.name ?? pf.expanded}` });
  for (const pr of SPIN_PROVIDERS) { try { out.push(...(pr.list(F, pf) ?? []).map((y) => ({ ...y, prov: SPIN_PROVIDERS.indexOf(pr) }))); } catch { /* Modul fehlt */ } }
  return out;
}
/** verfügbare Antragsarten (Abspaltung nur, wenn es etwas abzuspalten gibt) */
export function kindsFor(F, pf) {
  const out = [];
  for (const [k, v] of Object.entries(KINDS)) {
    if (k === 'abspaltung' && !spinTargets(F, pf).length) continue;
    if (k === 'dividende' && (pf.levers?.payout ?? 0) >= M.PAYOUTS.at(-1)) continue;
    out.push({ k, ...v });
  }
  return out;
}

/** Warum p keinen Antrag stellen kann (leer = darf) */
export function whyNot(F, pf, s, p) {
  if (!on(F)) return 'Aktionärsanträge sind derzeit abgeschaltet';
  if (pf.status !== 'listed' || !s || s.delisted) return 'Nur bei notierten Spielerfirmen';
  if (!p) return 'Bitte anmelden';
  if (pf.holders?.[p.id]) return 'Die Gründergruppe stellt keine Aktionärsanträge gegen die eigene Firma';
  for (const pid of Object.keys(pf.holders ?? {})) if (F.g.sharedIp?.(p.id, pid)) return 'Börsenaufsicht: Konten vom selben Anschluss wie die Gründergruppe stellen keine Anträge';
  if ((p.positions?.[s.symbol]?.qty ?? 0) < 0) return 'Börsenaufsicht: Mit einem Leerverkauf in der Aktie ist kein Antrag möglich';
  const st = stakeOf(s, p);
  if (st < minPct(F)) return `Anträge ab ${pctS(minPct(F))} der Aktien im Hauptdepot (du hältst ${pctS(st, 2)})`;
  const x = ensure(pf);
  const since = x.hold[p.id];
  if (since == null || F.g.day - since < holdDays(F)) return `Haltefrist: mindestens ${holdDays(F)} Handelstage über der Schwelle (${since == null ? 'ab heute' : `seit Tag ${since}`})`;
  return '';
}

// ====================================================================== Aktionen der Aktionäre
export function act(F, p, o = {}) {
  const g = F.g;
  const sym = String(o.symbol ?? '').toUpperCase();
  const pf = F.bySymbol(sym);
  if (!pf) throw new Error('Unbekannte Spielerfirma');
  const s = g.stocks.get(pf.symbol);
  const x = ensure(pf);
  const op = String(o.op ?? '');
  const season = targetSeason(F, pf);
  if (op === 'file') {
    const why = whyNot(F, pf, s, p);
    if (why) throw new Error(why);
    const kind = String(o.kind ?? '');
    if (!kindsFor(F, pf).some((k) => k.k === kind)) throw new Error('Diese Antragsart gibt es für die Firma nicht');
    const open = x.props.filter((y) => y.status === 'offen' && y.season === season);
    if (open.some((y) => y.pid === p.id || y.allies.some((a) => a.pid === p.id))) throw new Error('Je Aktionär ein Antrag je Hauptversammlung (du bist schon beteiligt)');
    if (open.some((y) => y.kind === kind)) throw new Error('Diesen Antrag gibt es schon – du kannst dich ihm anschließen');
    if (open.length >= ACT.max) throw new Error(`Höchstens ${ACT.max} Aktionärsanträge je Hauptversammlung`);
    const prop = { id: uid(3), pid: p.id, name: p.name, kind, day: g.day, season, allies: [], status: 'offen', stmt: null };
    if (kind === 'misstrauen') { const c = String(o.conseq ?? 'spar'); if (!CONSEQ[c]) throw new Error('Folge wählen: Ausgabenrechte oder Sparprogramm'); prop.conseq = c; }
    if (kind === 'abspaltung') {
      const t = spinTargets(F, pf);
      const pick = t.find((y) => y.id === String(o.target ?? '')) ?? t[0];
      prop.target = { id: pick.id, name: pick.name, prov: pick.prov ?? null };
    }
    x.props.push(prop);
    const txt = `${p.name} beantragt für die Hauptversammlung von ${pf.name}: ${KINDS[kind].short}${prop.target ? ` (${prop.target.name})` : ''}${prop.conseq ? ` – Folge bei Annahme: ${CONSEQ[prop.conseq]}` : ''}`;
    g.addNews({ id: `firmact-${pf.id}-${prop.id}`, title: txt, source: 'Unternehmensmeldung', real: false, sentiment: kind === 'misstrauen' ? -0.15 : 0.05, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'agm', title: KINDS[kind].title, text: txt });
    notifyGroup(F, pf, `Aktionärsantrag: ${KINDS[kind].title.replace('Aktionärsantrag: ', '')}`, `${txt}. Unter „Vorstand & Aufsicht → Sitzung & Hauptversammlung“ siehst du die Prognose und kannst eine Stellungnahme abgeben.`);
    F.logDecision(pf, { kind: 'agm', text: `Aktionärsantrag von ${p.name}: ${KINDS[kind].short}` });
  } else if (op === 'join') {
    const prop = x.props.find((y) => y.id === String(o.id ?? '') && y.status === 'offen');
    if (!prop) throw new Error('Unbekannter oder schon entschiedener Antrag');
    if (pf.holders?.[p.id]) throw new Error('Die Gründergruppe schließt sich keinen Aktionärsanträgen an');
    if (prop.pid === p.id || prop.allies.some((a) => a.pid === p.id)) throw new Error('Du bist schon dabei');
    if (x.props.some((y) => y.status === 'offen' && y.season === prop.season && y !== prop && (y.pid === p.id || y.allies.some((a) => a.pid === p.id)))) throw new Error('Je Aktionär ein Antrag je Hauptversammlung');
    if (!(qtyOf(p, pf.symbol) > 0)) throw new Error('Anschließen können nur Aktionäre (Bestand im Hauptdepot)');
    for (const pid of Object.keys(pf.holders ?? {})) if (g.sharedIp?.(p.id, pid)) throw new Error('Börsenaufsicht: Konten vom selben Anschluss wie die Gründergruppe schließen sich nicht an');
    prop.allies.push({ pid: p.id, name: p.name, day: g.day });
    const filer = g.players.get(prop.pid);
    if (filer && !filer.rival) g.notify(filer.id, { kind: 'firmact', title: `${p.name} unterstützt deinen Antrag`, text: `${pf.name}: ${KINDS[prop.kind].short}.`, action: { symbol: pf.symbol } });
  } else if (op === 'withdraw') {
    const prop = x.props.find((y) => y.id === String(o.id ?? '') && y.status === 'offen' && y.pid === p.id);
    if (!prop) throw new Error('Kein eigener offener Antrag');
    prop.status = 'zurueckgezogen';
    closeProp(F, pf, prop, 'zurückgezogen');
  } else throw new Error('Unbekannte Aktion');
  F.touch();
  return { firmInfo: F.publicInfo(pf.symbol, p) };
}
/** Stellungnahme des Vorstands (geprüfter Text, ohne Wirkung auf die Abstimmung) */
export function statement(F, p, o = {}) {
  const pf = F.founderFirm(p);
  const x = ensure(pf);
  const prop = x.props.find((y) => y.id === String(o.id ?? '') && y.status === 'offen');
  if (!prop) throw new Error('Unbekannter oder schon entschiedener Antrag');
  const t = cleanText(String(o.text ?? '').replace(/\s+/g, ' ').trim(), ACT.statement);
  if (t.length < 10) throw new Error('Stellungnahme bitte in einem ganzen Satz (mindestens 10 Zeichen)');
  if (LINK_RE.test(t)) throw new Error('Links und Webadressen sind nicht erlaubt');
  if (/\d/.test(t)) throw new Error('Bitte ohne Zahlen – die Stellungnahme ist keine Prognose');
  prop.stmt = { text: t, day: F.g.day };
  F.logDecision(pf, { kind: 'agm', text: `Stellungnahme zum Aktionärsantrag von ${prop.name}` });
  F.touch();
  return F.view(p);
}
function notifyGroup(F, pf, title, text) {
  for (const pid of Object.keys(pf.holders ?? {})) {
    const q = F.g.players.get(pid);
    if (q && !q.rival) F.g.notify(pid, { kind: 'firmact', title, text, action: { view: 'gruender' } });
  }
}
function closeProp(F, pf, prop, how) {
  const x = ensure(pf);
  x.hist = [{ kind: prop.kind, name: prop.name, day: F.g.day, how, share: prop.share ?? null }, ...x.hist].slice(0, 8);
  x.props = x.props.filter((y) => y.status === 'offen' || y.status === 'hv');
}

// ====================================================================== Einschätzung
/** Sachgerechtigkeit eines Antrags → Empfehlung der Stimmrechtsberatung (wie bei den Vorstandsanträgen) */
export function merits(F, pf, s, kind) {
  const f = s?.fund;
  const cap = F.g.credit?.payoutCapacity?.(s) ?? 0;
  const g = f?.g ?? 0.05;
  if (kind === 'dividende') return cap >= 0.02 && g < 0.15 && (pf.levers?.payout ?? 0) < 0.5;
  if (kind === 'rueckkauf') return cap >= 0.015 && (s.fv > 0 ? s.last < s.fv : true);
  if (kind === 'abspaltung') return (pf.expandX ?? 0) < 0 || (s.fund?.quarters?.at(-1)?.surprise ?? 0) < -0.03;
  if (kind === 'verguetung') return (pf.payTotal ?? 0) > 0 && G.tsrOf(pf, s) < 0;
  if (kind === 'misstrauen') {
    const sc = M.dischargeScore({ credLog: pf.credLog ?? 0, misses: (pf.misses ?? 0) + (pf.adhocMisses ?? 0), notices: (pf.notices ?? []).filter((n) => F.g.day - n.day <= 4 * (F.cfg.quarterDays ?? 21)).length, scandals: pf.scandals ?? 0, tsr: G.tsrOf(pf, s) });
    return sc < -0.2;
  }
  return false;
}
/** Prognose der Zustimmung (Anteil der Stimmen, 0–1) mit Gründergruppe, Bündnis und Empfehlung */
export function forecast(F, pf, s, prop) {
  let group = 0, cof = 0;
  for (const h of Object.values(pf.holders ?? {})) { group += h.shares; if (h.role !== 'founder') cof += h.shares; }
  const sh = Math.max(1, s?.shares ?? 1);
  const grp = (KINDS[prop.kind]?.conflict ? cof : group) / sh;
  const flt = Math.max(0, 1 - group / sh);
  const good = merits(F, pf, s, prop.kind);
  const allies = [prop.pid, ...prop.allies.map((a) => a.pid)].reduce((a, pid) => a + stakeOf(s, F.g.players.get(pid)), 0);
  const inst = good ? 0.66 : 0.36;
  // Streubesitz: Bündnis stimmt dafür, der Rest etwa wie die Fonds
  const fltYes = Math.min(flt, allies) + Math.max(0, flt - allies) * inst;
  const share = (fltYes) / Math.max(1e-9, grp + flt);
  return { share: r2(share * 1000) / 1000, advice: good ? 'yes' : 'no', allies: r2(allies * 1000) / 1000, group: r2(grp * 1000) / 1000 };
}

// ====================================================================== Takt
/** täglich (notierte Firmen): Haltefristen, Stichtag, verfallene Anträge, Bündnis stimmt automatisch */
export function day(F, pf) {
  if (!on(F) || pf.status !== 'listed') return;
  const g = F.g, s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) return;
  const x = ensure(pf);
  const lim = minPct(F);
  for (const p of g.players.values()) {
    const st = stakeOf(s, p);
    if (st >= lim) x.hold[p.id] ??= g.day; else if (x.hold[p.id] != null) delete x.hold[p.id];
  }
  const n = g.season.n;
  const cur = x.props.filter((y) => y.status === 'offen' && y.season <= n);
  // Antragsteller unter der Schwelle: der Antrag verfällt (bis die Tagesordnung steht)
  for (const prop of cur) {
    const p = g.players.get(prop.pid);
    if (stakeOf(s, p) < lim) { prop.status = 'verfallen'; closeProp(F, pf, prop, 'verfallen (Antragsteller unter der Schwelle)'); F.touch(); }
  }
  // Stichtag: Bestände zur Antragsfrist festhalten (später gekaufte Aktien stimmen nicht mit)
  if (pf.agmDueSeason === n && Number.isFinite(pf.agmDue) && g.day >= pf.agmDue - deadlineDays(F) && x.record?.season !== n && x.props.some((y) => y.status === 'offen' && y.season <= n)) snapshot(F, pf, s);
  // laufende Versammlung: Antragsteller und Bündnis stimmen für ihren Antrag
  const m = g.agm?.open?.find((y) => y.symbol === pf.symbol);
  if (m) {
    for (const prop of x.props.filter((y) => y.status === 'hv' && (y.agm == null || y.agm === m.id))) {
      prop.agm = m.id;
      for (const pid of [prop.pid, ...prop.allies.map((a) => a.pid)]) {
        const p = g.players.get(pid);
        if (!p || m.votes[pid]?.choices?.[prop.key]) continue;
        try { g.agm.vote(p, m.id, { [prop.key]: 'yes' }); } catch { /* kein Bestand mehr */ }
      }
    }
  }
}
function snapshot(F, pf, s) {
  const g = F.g, q = {};
  for (const p of g.players.values()) { const v = qtyOf(p, s.symbol); if (v > 0) q[p.id] = v; }
  ensure(pf).record = { season: g.season.n, day: g.day, q };
}

// ====================================================================== Hauptversammlung (über firm.js agmItems/agmWeights/agmApply)
export function agmItems(F, s, items) {
  const pf = F.bySymbol(s.symbol);
  if (!on(F) || !pf) return items;
  const x = ensure(pf);
  const n = F.g.season.n;
  const props = x.props.filter((y) => y.status === 'offen' && y.season <= n);
  if (!props.length) return items;
  if (x.record?.season !== n) snapshot(F, pf, s);
  const m = F.g.agm?.open?.find((y) => y.symbol === pf.symbol);
  for (const prop of props) {
    const good = merits(F, pf, s, prop.kind);
    const key = `akt_${prop.id}`;
    const inst = clamp((good ? 0.66 : 0.36) + (Math.random() - 0.5) * 0.24, 0.1, 0.9);
    items.push({
      key, title: KINDS[prop.kind].title, icon: 'flag', impact: 0, firm: true, against: true, conflict: !!KINDS[prop.kind].conflict, act: prop.id,
      desc: `${KINDS[prop.kind].short}${prop.target ? ` (${prop.target.name})` : ''}${prop.conseq ? ` – Folge: ${CONSEQ[prop.conseq]}` : ''}. Antrag von ${prop.name}${prop.allies.length ? ` mit ${prop.allies.length} Unterstützer${prop.allies.length === 1 ? '' : 'n'}` : ''}.${prop.stmt ? ` Stellungnahme des Vorstands: „${prop.stmt.text}“` : ''} Abgestimmt wird mit den Beständen zum Stichtag; die Gründergruppe stimmt dagegen.`,
      advice: good ? 'yes' : 'no', inst, p: r2(clamp(0.5 + (inst - 0.5) * 2.2, 0.08, 0.92)),
    });
    prop.status = 'hv'; prop.key = key; prop.agm = m?.id ?? null;
  }
  F.touch();
  return items;
}
/** Stimmgewichte: Stichtagsbestände (Spieler stimmen höchstens mit dem Bestand zum Stichtag) */
export function agmWeights(F, s) {
  const pf = F.bySymbol(s.symbol);
  const x = pf?.act;
  if (!x?.record || x.record.season !== F.g.season.n) return {};
  return { record: x.record.q };
}
/** Beschlüsse der Aktionärsanträge umsetzen (vor den Vorstandsanträgen: eine gekürzte Vergütung fällt) */
export function agmApply(F, m, s, results) {
  const pf = F.bySymbol(s.symbol);
  if (!pf?.act) return;
  const g = F.g, x = pf.act;
  for (const it of m.items.filter((y) => y.act)) {
    const prop = x.props.find((y) => y.id === it.act);
    if (!prop) continue;
    prop.agm ??= m.id;
    const r = results.find((y) => y.key === it.key);
    prop.share = r?.share ?? null;
    prop.status = r?.ok ? 'angenommen' : 'abgelehnt';
    if (r?.ok) { try { apply(F, pf, s, prop, results); } catch (e) { F.adminNote(`Aktionärsantrag ${pf.name}: ${e.message}`, pf.id); prop.note = e.message; } }
    const how = `${r?.ok ? 'angenommen' : 'abgelehnt'} (${String(r?.share ?? 0).replace('.', ',')} %)${prop.note ? ` – ${prop.note}` : ''}`;
    for (const pid of [prop.pid, ...prop.allies.map((a) => a.pid)]) {
      const p = g.players.get(pid);
      if (!p || p.rival) continue;
      const own = pid === prop.pid;
      const vote = m.votes?.[pid]?.choices?.[it.key];
      g.notify(pid, {
        kind: 'firmact', title: `${own ? 'Dein Antrag' : 'Antrag'} bei ${pf.name}: ${r?.ok ? 'angenommen' : 'abgelehnt'}`,
        text: `${KINDS[prop.kind].title} (${own ? 'von dir' : `von ${prop.name ?? 'einem Mitstreiter'}, du hast ihn unterstützt`}): ${how}. ${r?.ok ? (prop.note ? 'Der Beschluss konnte nicht vollständig umgesetzt werden.' : `Folge: ${KINDS[prop.kind].short}.`) : 'Der Vorstand macht weiter wie bisher.'}`,
        facts: [
          ['Ergebnis', `${r?.ok ? 'angenommen' : 'abgelehnt'} mit ${String(r?.share ?? 0).replace('.', ',')} % Ja`, r?.ok ? 'pos' : 'neg'],
          vote && ['Deine Stimme', vote === 'yes' ? 'Ja' : vote === 'no' ? 'Nein' : 'Enthaltung'],
          r?.ok && ['Folge', prop.note ? `nicht umgesetzt: ${prop.note}` : KINDS[prop.kind].short],
        ],
        action: { symbol: pf.symbol },
      });
    }
    closeProp(F, pf, prop, how);
  }
  x.record = null;
}
function apply(F, pf, s, prop, results) {
  const g = F.g;
  if (prop.kind === 'dividende') {
    const i = M.PAYOUTS.indexOf(pf.levers.payout);
    const next = M.PAYOUTS[Math.min(M.PAYOUTS.length - 1, (i < 0 ? 0 : i) + 1)];
    F.actLever(pf, s, 'payout', next);
    F.logDecision(pf, { kind: 'agm', text: `Hauptversammlung beschließt höhere Dividendenquote: ${pctS(next)} (Aktionärsantrag)` });
  } else if (prop.kind === 'rueckkauf') {
    const k = F.actLever(pf, s, 'buyback');
    F.logDecision(pf, { kind: 'agm', text: `Hauptversammlung beschließt Aktienrückkauf über ${pctS(k, 1)} (Aktionärsantrag)` });
  } else if (prop.kind === 'abspaltung') {
    const t = prop.target ?? {};
    if (t.id === 'expansion') {
      if (!pf.expanded) throw new Error('keine Sparte mehr vorhanden');
      const name = SECTORS[pf.expanded]?.name ?? pf.expanded;
      const E = C.qE(s);
      C.mut(F, pf, s, () => { C.book(F, pf, s, ACT.spinCash * E); C.level(s, ACT.spinLevel); }, 'sonst');
      F.actLever(pf, s, 'spin');
      F.logDecision(pf, { kind: 'agm', text: `Sparte ${name} abgespalten und verkauft (Aktionärsantrag)` });
    } else if (t.prov != null && SPIN_PROVIDERS[t.prov]) SPIN_PROVIDERS[t.prov].spin(F, pf, t.id);
  } else if (prop.kind === 'verguetung') {
    const pay = results.find((y) => y.key === 'pay');
    if (pay?.ok) { pay.ok = false; pay.cut = true; }
    pf.act.payCut = g.season.n + 1;
    F.logDecision(pf, { kind: 'agm', text: 'Vorstandsvergütung gekürzt: Vergütungspunkt entfällt, nächste Saison halbe Obergrenze (Aktionärsantrag)' });
  } else if (prop.kind === 'misstrauen') {
    const qd = Math.max(3, F.cfg.quarterDays ?? 21);
    const c = M.credPenalty(pf, ACT.restrictTrust);
    g.econ.revalue(() => { pf.trust = c.trust; pf.credLog = c.credLog; s.fund.credLog = c.credLog; });
    pf.act.restrict = { kind: prop.conseq ?? 'spar', until: g.day + qd, day: g.day, text: prop.conseq === 'rechte' ? `Misstrauensvotum: Bis Handelstag ${g.day + qd} darf der Vorstand keine neuen Ausgaben aus dem Quartalsbudget beschließen` : `Sparprogramm nach Misstrauensvotum: Bis Handelstag ${g.day + qd} gilt der halbe Budgetrahmen, Überziehen ist nicht erlaubt` };
    g.chronicle?.add?.(pf.symbol, { kind: 'agm', title: 'Misstrauensantrag angenommen', text: pf.act.restrict.text });
    F.logDecision(pf, { kind: 'agm', text: `Misstrauensantrag angenommen: ${CONSEQ[prop.conseq ?? 'spar']}` });
  }
}
/** Einschränkung aus einem Misstrauensvotum für firmplay.gate (null = keine) */
export function restriction(F, pf) {
  const r = pf.act?.restrict;
  return r && F.g.day < r.until ? r : null;
}
/** Vorstandsvergütung nach gekürzter Vergütung: halbe Obergrenze (firm.js agmPlan) */
export function agmPlanCheck(F, p, o = {}) {
  const pf = F.founderFirm(p);
  if (pf.act?.payCut !== F.g.season.n || !(Number(o.pay) > 0)) return;
  const cap = G.payCap(F, pf, F.g.stocks.get(pf.symbol)) / 2;
  if (Number(o.pay) > cap) throw new Error(`Die Hauptversammlung hat die Vergütung gekürzt: in dieser Saison höchstens ${fmt(cap)} Depot-€ (halbe Obergrenze)`);
}

// ====================================================================== Ansichten
const propView = (F, pf, s, y) => ({ id: y.id, kind: y.kind, title: KINDS[y.kind]?.title, short: KINDS[y.kind]?.short, name: y.name, day: y.day, season: y.season, allies: y.allies.map((a) => a.name), status: y.status, stmt: y.stmt?.text ?? null, conseq: y.conseq ? CONSEQ[y.conseq] : null, target: y.target?.name ?? null, fc: s ? forecast(F, pf, s, y) : null });
/** für die Gründergruppe (#detail) */
export function view(F, pf) {
  if (!on(F) || pf.status !== 'listed') return null;
  const s = F.g.stocks.get(pf.symbol);
  const x = ensure(pf);
  const r = restriction(F, pf);
  return { props: x.props.map((y) => propView(F, pf, s, y)), hist: x.hist.slice(0, 5), restrict: r ? { kind: r.kind, until: r.until, text: r.text } : null, payCut: x.payCut === F.g.season.n, min: minPct(F) };
}
/** öffentlich (Unternehmensansicht): Anträge, Prognose, Berechtigung des Betrachters */
export function publicView(F, pf, p) {
  if (!on(F) || pf.status !== 'listed') return null;
  const s = F.g.stocks.get(pf.symbol);
  const x = ensure(pf);
  const why = whyNot(F, pf, s, p);
  const mine = p ? x.props.find((y) => y.status === 'offen' && (y.pid === p.id || y.allies.some((a) => a.pid === p.id))) : null;
  return {
    props: x.props.map((y) => ({ ...propView(F, pf, s, y), mine: !!p && y.pid === p.id, joined: !!p && y.allies.some((a) => a.pid === p.id) })),
    hist: x.hist.slice(0, 4), min: minPct(F), holdDays: holdDays(F), deadline: deadlineDays(F),
    agmDue: pf.agmDueSeason === F.g.season.n ? pf.agmDue ?? null : null, season: targetSeason(F, pf) === F.g.season.n ? 'diese' : 'nächste',
    can: !why && !mine, why: mine ? 'Du bist an einem Antrag beteiligt' : why, kinds: kindsFor(F, pf), conseq: CONSEQ, stake: p ? stakeOf(s, p) : 0,
    canJoin: !!p && !pf.holders?.[p.id] && qtyOf(p, pf.symbol) > 0 && !mine,
    spin: spinTargets(F, pf).map((y) => ({ id: y.id, name: y.name })),
    restrict: restriction(F, pf) ? restriction(F, pf).text : null,
  };
}
export function shiftDays(pf, d) {
  const x = pf.act;
  if (!x) return;
  for (const k of Object.keys(x.hold ?? {})) if (Number.isFinite(x.hold[k])) x.hold[k] += d;
  for (const y of [...(x.props ?? []), ...(x.hist ?? [])]) if (Number.isFinite(y.day)) y.day += d;
  for (const y of x.props ?? []) for (const a of y.allies ?? []) if (Number.isFinite(a.day)) a.day += d;
  if (x.record && Number.isFinite(x.record.day)) x.record.day += d;
  if (x.restrict && Number.isFinite(x.restrict.until)) { x.restrict.until += d; x.restrict.day += d; }
}

// ====================================================================== Rivalen als Aktionäre
/** Rivalen mit großer Beteiligung stellen gelegentlich Anträge nach ihrem Stil oder schließen sich an */
export function rivals(F, pf) {
  if (!on(F) || pf.status !== 'listed') return;
  const g = F.g, s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) return;
  const x = ensure(pf);
  for (const p of g.rivals?.active?.() ?? []) {
    if (qtyOf(p, pf.symbol) <= 0 || pf.holders?.[p.id]) continue;
    const style = g.rivals.character(p)?.style ?? 'index';
    const open = x.props.filter((y) => y.status === 'offen' && y.season === targetSeason(F, pf));
    // anschließen, wenn es zum Stil passt
    for (const y of open) {
      if (y.pid === p.id || y.allies.some((a) => a.pid === p.id)) continue;
      const fits = (style === 'income' && y.kind === 'dividende') || (style === 'value' && ['rueckkauf', 'dividende', 'verguetung'].includes(y.kind)) || (style === 'contra' && y.kind === 'misstrauen') || merits(F, pf, s, y.kind);
      if (fits && Math.random() < 0.3) { try { act(F, p, { op: 'join', symbol: pf.symbol, id: y.id }); } catch { /* nicht möglich */ } }
    }
    if (whyNot(F, pf, s, p) || Math.random() > 0.05) continue;
    const want = style === 'income' ? 'dividende' : style === 'value' ? 'rueckkauf' : style === 'contra' ? 'misstrauen' : null;
    if (!want || !merits(F, pf, s, want)) continue;
    try { act(F, p, { op: 'file', symbol: pf.symbol, kind: want, conseq: 'spar' }); } catch { /* nicht möglich */ }
  }
}
export function adminRow(pf) {
  const x = pf.act;
  return x ? { open: x.props.filter((y) => y.status === 'offen' || y.status === 'hv').length, restrict: x.restrict?.kind ?? null, hist: x.hist.length } : null;
}
