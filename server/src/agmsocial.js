// Hauptversammlungen als Ort echter, gemeinsamer Entscheidungen (Spieltiefe Runde 2, Teil B; BALANCING.md Abschn. 41).
// agm.js ruft die Funktionen hier auf; der Zustand liegt in agm.state (proxies, pacts) bzw. an der Versammlung
// (m.counter, m.record, m.cutAt, m.avw).
//
// Ablauf einer Versammlung (Echtzeit): Einladung zur Vorbörse → Antragsfrist und Stichtag mit Beginn des Abendhandels
// (m.cutAt, etwa 17:35; wer um 12:30 spielt, kann Gegenanträge stellen und Pakte schließen, wer um 20:00 spielt, stimmt
// über alles ab) → Abstimmung bis zur Vorbörse des nächsten Handelstags (m.endsAt).
//
// 1. Stimmrechtsvollmachten: für eine Versammlung oder bis auf Widerruf (eine Aktie oder alle) an einen Mitspieler, den
//    eigenen Clan (es stimmt der Clan-Gründer) oder die Aktionärsvereinigung Wiborien; für eine einzelne Versammlung mit
//    Weisungen je Punkt (zustimmen, ablehnen, enthalten, nach Ermessen). Gezählt wird der Bestand des Vollmachtgebers zum
//    Stichtag, höchstens der Bestand bei Versammlungsende. Eine eigene Stimme zu einem Punkt geht der Vollmacht vor.
//    Widerruf bis zum Ende der Abstimmung; danach erfährt der Vollmachtgeber, wie seine Stimmen genutzt wurden.
//    Nicht übertragbar (der Vertreter stimmt nur mit seiner eigenen Wahl), keine Vollmacht an Konten vom selben Anschluss.
// 2. Aktionärsvereinigung Wiborien (fiktiv): vertritt die Kleinaktionäre (Stimmen = agmAvwShare × Fondsstimmen) und alle
//    Vollmachten, die ihr Spieler geben. Sie stimmt nach einer Leitlinie ab, die mit der Einladung veröffentlicht wird –
//    wer anders abstimmen will, sammelt selbst Vollmachten.
// 3. Gegenanträge: Aktionäre ab agmCmMinPct % der Aktien oder agmCmMinValue € Kurswert stellen bis zur Antragsfrist einen
//    Gegenantrag (andere Sonderdividende innerhalb ±agmCmDivRange % und der Ausschüttungsfähigkeit, Entlastung verweigern,
//    bei Spielerfirmen ein Gegenkandidat für den Aufsichtsrat). Er steht als eigener Punkt auf der Tagesordnung; Fonds
//    stimmen nach Bewertung (Abstand zum inneren Wert) und Kennzahlen. Wirkungen begrenzt und umgesetzt (siehe agm.js).
// 4. Stimmpakte mit Kaution: Mitglieder sagen für einen Punkt eine Richtung und eine Stückzahl zu und hinterlegen eine
//    Kaution (Kaufkraft wird reserviert, kein Geld bewegt). Bruch (Gegenstimme, Bestand unter der Zusage zum Stichtag oder
//    bei Versammlungsende) → Kaution verfällt: agmPactForfeitShare % an die treuen Mitglieder (je höchstens ihre eigene
//    Kaution), der Rest an den Anlegerschutzfonds der Aktionärsvereinigung (Senke). Buchungsart 'pact' (Betrag in cash).
//    Sonst wird die Kaution nach der Versammlung freigegeben. Pakte sehen nur Mitglieder; öffentlich nur „Stimmpakt mit
//    X % der Stimmen“ ab agmPactDisclosePct %.
import { LINK_RE } from './messages.js';
import { clamp, cleanText, fmt, r2, uid, plural } from './util.js';
import { KINDS as STRAT_KINDS } from './npcstrat.js';

export const AVW = 'Aktionärsvereinigung Wiborien';
export const CM_KINDS = {
  dividende: { title: 'Gegenantrag: andere Sonderdividende', short: 'Sonderdividende in anderer Höhe' },
  entlastung: { title: 'Gegenantrag: Entlastung verweigern', short: 'dem Vorstand die Entlastung verweigern' },
  aufsichtsrat: { title: 'Gegenantrag: Gegenkandidat für den Aufsichtsrat', short: 'Gegenkandidat für einen Sitz im Aufsichtsrat', firmOnly: true },
  // NPC-Firmen (npcstrat.js): der Vorstand soll eine andere Strategie verfolgen
  strategie: { title: 'Gegenantrag: Strategiewechsel', short: 'einen Strategiewechsel verlangen', npcOnly: true },
};
export const INSTR = { yes: 'zustimmen', no: 'ablehnen', abstain: 'enthalten', free: 'nach Ermessen' };
const CHOICE = { yes: 'Ja', no: 'Nein', abstain: 'Enthaltung' };
const MAX_PROXIES = 20, MAX_INVITES = 20, REASON = 200;

const qtyOf = (p, sym) => Math.max(0, p?.positions?.[sym]?.qty ?? 0);
const onOff = (A, k) => A.cfg[k] !== false;
const num = (A, k, d, lo, hi) => clamp(Number.isFinite(Number(A.cfg[k])) ? Number(A.cfg[k]) : d, lo, hi);
const pctS = (x, d = 1) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

export function ensure(A) {
  A.state.proxies ??= [];
  A.state.pacts ??= [];
  return A.state;
}
const openMeeting = (A, id) => {
  const m = A.open.find((x) => x.id === String(id ?? ''));
  if (!m) throw new Error('Diese Hauptversammlung ist beendet oder unbekannt');
  if (A.g.clock.now() >= m.endsAt) throw new Error('Die Abstimmung ist bereits geschlossen');
  return m;
};
const beforeCut = (A, m, what) => {
  if (m.cut || A.g.clock.now() >= (m.cutAt ?? 0)) throw new Error(`${what} sind nur bis zur Antragsfrist möglich (Stichtag mit Beginn des Abendhandels)`);
};
const firmOf = (A, sym) => (A.g.stocks.get(sym)?.firm ? A.g.firm?.bySymbol?.(sym) ?? null : null);
const human = (p) => !!p && !p.rival && !p.banned;

// ====================================================================== Frist
/** Antragsfrist und Stichtag: Beginn des nächsten Abend- bzw. Wochenendhandels, mindestens 30 % der Laufzeit nach der Einladung */
export function cutoffAt(A, now, endsAt) {
  const c = A.g.clock;
  const span = Math.max(1, endsAt - now);
  const step = c.turbo ? Math.max(500, A.cfg.dayMs / 80) : 5 * 60_000;
  let at = null;
  for (let t = now; t < endsAt; t += step) { if (c.state(t).after) { at = t; break; } }
  return Math.round(Math.min(endsAt - span * 0.2, Math.max(at ?? now + span * 0.4, now + span * 0.3)));
}

// ====================================================================== Leitlinie der Aktionärsvereinigung
/** Abstimmungsleitlinie je Punkt: {choice, why} – vorab veröffentlicht, vorhersagbar */
export function avwGuide(A, s, it) {
  const f = s?.fund;
  const growth = f?.g ?? s?.growth ?? 0.05;
  const cheap = s?.fv > 0 ? s.last < s.fv : false;
  if (it.counter) {
    if (it.cmKind === 'dividende') return it.amount > (it.base ?? 0) ? { choice: 'yes', why: 'Mehr Ausschüttung, solange die Bilanz sie trägt' } : { choice: 'no', why: 'Keine Kürzung der Ausschüttung an Kleinaktionäre' };
    if (it.cmKind === 'entlastung') return (it.bad ?? false) ? { choice: 'yes', why: 'Schwache Entwicklung: keine Entlastung' } : { choice: 'no', why: 'Kein Anlass, die Entlastung zu verweigern' };
    if (it.cmKind === 'strategie') return A.g.npcStrat?.avwChoice?.(s, it.target) ?? { choice: 'abstain', why: 'Strategiefragen überlässt sie dem Vorstand' };
    return { choice: 'abstain', why: 'Personalfragen überlässt sie den Großaktionären' };
  }
  switch (it.key) {
    case 'dividend': return { choice: 'yes', why: 'Ausschüttungen kommen allen Aktionären zugute' };
    case 'buyback': return cheap ? { choice: 'yes', why: 'Rückkauf unter dem inneren Wert' } : { choice: 'no', why: 'Rückkauf über dem inneren Wert' };
    case 'capital': return growth > 0.25 ? { choice: 'yes', why: 'Starkes Wachstum rechtfertigt neues Kapital' } : { choice: 'no', why: 'Verwässerung der Kleinaktionäre' };
    case 'pay': return it.rich || it.advice === 'no' ? { choice: 'no', why: 'Vergütung zu hoch bzw. nicht an Leistung gebunden' } : { choice: 'yes', why: 'Vergütung an langfristige Ziele gebunden' };
    case 'split': return { choice: 'yes', why: 'Kleinere Stückelung hilft Kleinaktionären' };
    case 'discharge': return (it.score ?? 0) >= 0 ? { choice: 'yes', why: 'Ordentliche Arbeit des Vorstands' } : { choice: 'no', why: 'Verfehlte Ziele und Hinweise der Aufsicht' };
    default: return it.advice === 'yes' ? { choice: 'yes', why: 'Folgt der Stimmrechtsberatung' } : { choice: 'no', why: 'Folgt der Stimmrechtsberatung' };
  }
}
/** Stimmen der Kleinaktionäre, die die Vereinigung von sich aus vertritt */
export const avwBase = (A, inst) => Math.round(inst * num(A, 'agmAvwShare', 0.2, 0, 2));

// ====================================================================== Vollmachten
/** wirksame Vollmacht eines Aktionärs für die Versammlung m: einzelne HV vor dieser Aktie vor allen Aktien */
export function proxyFor(A, m, pid) {
  if (!onOff(A, 'agmProxies')) return null;
  let best = null, rank = 0;
  for (const x of ensure(A).proxies) {
    if (x.status !== 'aktiv' || x.from !== pid) continue;
    const r = x.scope === 'agm' ? (x.agm === m.id ? 3 : 0) : x.symbol === m.symbol ? 2 : x.symbol === '*' ? 1 : 0;
    if (r > rank && usable(A, x)) { best = x; rank = r; }
  }
  return best;
}
/** Ist der Vertreter (noch) da? Clan: der Vollmachtgeber muss Mitglied sein */
function usable(A, x) {
  const g = A.g;
  if (x.to.type === 'avw') return true;
  if (x.to.type === 'player') return human(g.players.get(x.to.id));
  if (x.to.type === 'clan') return !!g.clubs?.get?.(x.to.id) && !!g.clubs.isMember?.(x.from, x.to.id);
  return false;
}
/** Wer stimmt für die Vollmacht ab (Spieler-ID), null = Aktionärsvereinigung */
export function voterOf(A, x) {
  if (x.to.type === 'player') return x.to.id;
  if (x.to.type === 'clan') return A.g.clubs?.get?.(x.to.id)?.founder ?? null;
  return null;
}
/** Stimme zum Punkt key nach Weisung bzw. Wahl des Vertreters (undefined = keine) */
export function proxyChoice(A, m, x, key) {
  const w = x.instr?.[key];
  if (w === 'yes' || w === 'no' || w === 'abstain') return w;
  if (x.to.type === 'avw') return m.avw?.[key]?.choice;
  const v = voterOf(A, x);
  return v ? m.votes[v]?.choices?.[key] : undefined;
}
/** Vollmachten, mit denen p in der Versammlung m abstimmt (als Spieler oder Clan-Gründer) */
export function proxiesHeld(A, m, p) {
  if (!p || !onOff(A, 'agmProxies')) return [];
  const out = [];
  const seen = new Set();
  for (const x of ensure(A).proxies) {
    if (x.status !== 'aktiv' || seen.has(x.from) || x.to.type === 'avw') continue;
    const best = proxyFor(A, m, x.from);
    if (best && voterOf(A, best) === p.id) { seen.add(x.from); out.push(best); }
  }
  return out;
}

export function proxyOp(A, p, o = {}) {
  const g = A.g;
  if (!onOff(A, 'agmProxies')) throw new Error('Stimmrechtsvollmachten sind derzeit abgeschaltet');
  if (!human(p)) throw new Error('Nur Mitspieler erteilen Vollmachten');
  const st = ensure(A);
  const op = String(o.op ?? '');
  if (op === 'grant') {
    const scope = o.scope === 'standing' ? 'standing' : 'agm';
    let m = null, symbol;
    if (scope === 'agm') { m = openMeeting(A, o.id); symbol = m.symbol; } else {
      symbol = String(o.symbol ?? '*').toUpperCase();
      if (symbol !== '*' && g.stocks.get(symbol)?.kind !== 'stock') throw new Error('Vollmacht bis auf Widerruf nur für eine Aktie oder für alle Aktien');
    }
    const to = resolveTo(A, p, o.to ?? {});
    // Stimmpakt: wer seine Stimmen zugesagt hat, gibt sie nicht zusätzlich weiter
    const busy = st.pacts.find((x) => live(A, x) && x.members.some((y) => y.pid === p.id && y.status === 'aktiv') && (m ? x.agm === m.id : symbol === '*' || x.symbol === symbol));
    if (busy) throw new Error(`Du bist im Stimmpakt zur Hauptversammlung ${busy.mName} – dort sind deine Stimmen zugesagt, eine Vollmacht ist nicht möglich`);
    const instr = {};
    if (m) for (const it of m.items) { const w = o.instr?.[it.key]; if (w && w !== 'free') { if (!INSTR[w]) throw new Error('Ungültige Weisung'); instr[it.key] = w; } }
    const key = (x) => (x.scope === 'agm' ? `agm:${x.agm}` : `sym:${x.symbol}`);
    const k = scope === 'agm' ? `agm:${m.id}` : `sym:${symbol}`;
    for (const x of st.proxies) if (x.from === p.id && x.status === 'aktiv' && key(x) === k) x.status = 'ersetzt';
    if (st.proxies.filter((x) => x.from === p.id && x.status === 'aktiv').length >= MAX_PROXIES) throw new Error(`Höchstens ${MAX_PROXIES} Vollmachten gleichzeitig`);
    const x = { id: uid(4), from: p.id, fromName: p.name, to, scope, agm: m?.id ?? null, symbol, mName: m?.name ?? null, instr, ts: g.clock.now(), day: g.day, status: 'aktiv', uses: [] };
    st.proxies.push(x);
    const what = m ? `für die Hauptversammlung ${m.name}` : symbol === '*' ? 'bis auf Widerruf für alle Aktien' : `bis auf Widerruf für ${symbol}`;
    const voter = voterOf(A, x);
    if (voter && voter !== p.id) g.notify(voter, { kind: 'agm', title: `Stimmrechtsvollmacht von ${p.name}`, text: `${p.name} hat ${to.type === 'clan' ? `eurem Clan ${to.name}` : 'dir'} eine Vollmacht ${what} erteilt${Object.keys(instr).length ? ' (mit Weisungen zu einzelnen Punkten)' : ''}. Deine Stimme gilt dann auch für diese Aktien.`, action: { view: 'termine' } });
    g.log?.('corporate', `${p.name} erteilt eine Stimmrechtsvollmacht an ${to.name} ${what}`);
  } else if (op === 'revoke') {
    const x = st.proxies.find((y) => y.id === String(o.pid ?? o.proxy ?? '') && y.from === p.id && y.status === 'aktiv');
    if (!x) throw new Error('Keine aktive Vollmacht');
    x.status = 'widerrufen';
    x.endTs = g.clock.now();
  } else if (op === 'decline') {
    const x = st.proxies.find((y) => y.id === String(o.pid ?? o.proxy ?? '') && y.status === 'aktiv' && voterOf(A, y) === p.id);
    if (!x) throw new Error('Keine Vollmacht an dich');
    x.status = 'abgelehnt';
    x.endTs = g.clock.now();
    g.notify(x.from, { kind: 'agm', title: 'Vollmacht abgelehnt', text: `${p.name} nimmt deine Vollmacht${x.mName ? ` für ${x.mName}` : ''} nicht an – stimme selbst ab oder erteile sie jemand anderem.`, action: { view: 'termine' } });
  } else throw new Error('Unbekannte Aktion');
  prune(A);
  g.metaDirty = true;
}
function resolveTo(A, p, to) {
  const g = A.g;
  const type = String(to.type ?? '');
  if (type === 'avw') return { type, id: 'avw', name: AVW };
  if (type === 'clan') {
    const c = g.clubs?.clubOf?.(p.id);
    if (!c) throw new Error('Du bist in keinem Clan');
    return { type, id: c.id, name: `[${c.tag}] ${c.name}` };
  }
  if (type === 'player') {
    const q = g.byName?.(String(to.name ?? ''));
    if (!q || q.banned) throw new Error('Spieler nicht gefunden');
    if (q.id === p.id) throw new Error('Eine Vollmacht an dich selbst ist nicht nötig');
    if (q.rival) throw new Error('Vollmachten nur an Mitspieler, den eigenen Clan oder die Aktionärsvereinigung');
    if (g.sharedIp?.(p.id, q.id)) throw new Error('Börsenaufsicht: keine Vollmacht an Konten vom selben Anschluss');
    return { type, id: q.id, name: q.name };
  }
  throw new Error('Bitte einen Vertreter wählen: Mitspieler, eigener Clan oder Aktionärsvereinigung');
}
/** erledigte Vollmachten aufräumen (aktive bleiben, je Spieler die letzten erledigten) */
export function prune(A) {
  const st = ensure(A);
  const done = st.proxies.filter((x) => x.status !== 'aktiv').sort((a, b) => (b.endTs ?? b.ts) - (a.endTs ?? a.ts));
  const keep = new Set(), per = {};
  for (const x of done) { per[x.from] = (per[x.from] ?? 0) + 1; if (per[x.from] <= 5) keep.add(x); }
  st.proxies = st.proxies.filter((x) => x.status === 'aktiv' || keep.has(x));
  const doneP = st.pacts.filter((x) => !['offen', 'gebunden'].includes(x.status)).sort((a, b) => b.ts - a.ts);
  const keepP = new Set(doneP.slice(0, 30));
  st.pacts = st.pacts.filter((x) => ['offen', 'gebunden'].includes(x.status) || keepP.has(x));
}

// ====================================================================== Gegenanträge
/** Darf p einen Gegenantrag stellen? '' = ja */
export function cmWhy(A, m, p) {
  const g = A.g, s = g.stocks.get(m.symbol);
  if (!onOff(A, 'agmCounter')) return 'Gegenanträge sind derzeit abgeschaltet';
  if (!p) return 'Bitte anmelden';
  if (m.cut || g.clock.now() >= (m.cutAt ?? 0)) return 'Die Antragsfrist ist abgelaufen';
  if ((p.positions?.[m.symbol]?.qty ?? 0) < 0) return 'Börsenaufsicht: Mit einem Leerverkauf in der Aktie ist kein Gegenantrag möglich';
  const pf = firmOf(A, m.symbol);
  if (pf?.holders?.[p.id]) return 'Die Gründergruppe stellt keine Gegenanträge zu den Vorschlägen des eigenen Vorstands';
  if (pf) for (const pid of Object.keys(pf.holders ?? {})) if (g.sharedIp?.(p.id, pid)) return 'Börsenaufsicht: Konten vom selben Anschluss wie die Gründergruppe stellen keine Gegenanträge';
  if (!eligible(A, s, p)) return `Gegenanträge ab ${pctS(num(A, 'agmCmMinPct', 0.5, 0.01, 10) / 100, 2)} der Aktien oder ${fmt(num(A, 'agmCmMinValue', 10_000, 0, 1e9))} € Kurswert im Hauptdepot`;
  const mine = (m.counter ?? []).some((c) => c.status === 'offen' && c.pid === p.id);
  if (mine) return 'Je Aktionär ein Gegenantrag je Hauptversammlung';
  if ((m.counter ?? []).filter((c) => c.status === 'offen').length >= num(A, 'agmCmMax', 3, 1, 10)) return 'Die Tagesordnung ist voll (Höchstzahl der Gegenanträge erreicht)';
  return '';
}
function eligible(A, s, p) {
  const q = qtyOf(p, s?.symbol);
  if (!s || q <= 0) return false;
  const minPct = num(A, 'agmCmMinPct', 0.5, 0.01, 10) / 100;
  const minVal = num(A, 'agmCmMinValue', 10_000, 0, 1e9);
  return (s.shares > 0 && q / s.shares >= minPct) || q * s.last >= minVal;
}
/** Rahmen für einen Dividenden-Gegenantrag: {base, lo, hi} oder null */
export function divRange(A, m) {
  const it = m.items.find((x) => x.key === 'dividend');
  const s = A.g.stocks.get(m.symbol);
  if (!it || !s || !(it.amount > 0)) return null;
  const k = num(A, 'agmCmDivRange', 50, 10, 100) / 100;
  const cap = (A.g.credit?.payoutCapacity?.(s) ?? 0.03) * s.last;
  const lo = r2(Math.max(0.01, it.amount * (1 - k)));
  const hi = r2(Math.max(it.amount, Math.min(it.amount * (1 + k), cap)));
  return { base: it.amount, lo, hi };
}
/** verfügbare Arten für die Versammlung */
export function cmKinds(A, m) {
  const pf = firmOf(A, m.symbol);
  const open = (m.counter ?? []).filter((c) => c.status === 'offen');
  const out = [];
  for (const [k, v] of Object.entries(CM_KINDS)) {
    if (open.some((c) => c.kind === k)) continue;
    if (v.firmOnly && !pf) continue;
    if (v.npcOnly && (pf || !stratOn(A, m))) continue;
    if (k === 'dividende' && !divRange(A, m)) continue;
    if (k === 'entlastung' && pf && !m.items.some((x) => x.key === 'discharge')) continue;
    out.push({ k, title: v.title, short: v.short });
  }
  return out;
}
/** Gegenantrag „Strategiewechsel“ möglich: NPC-Aktie mit Strategie, Schalter an */
function stratOn(A, m) {
  const s = A.g.stocks.get(m.symbol);
  return !!s && !s.firm && !!s.strat?.kind && A.cfg.npcStrat !== false && A.cfg.npcStratAgm !== false && !!A.g.npcStrat;
}
/** wählbare Ziel-Strategien (alle außer der laufenden) */
export function stratTargets(A, m) {
  if (!stratOn(A, m)) return [];
  const cur = A.g.stocks.get(m.symbol)?.strat?.kind;
  return Object.entries(STRAT_KINDS).filter(([k]) => k !== cur).map(([k, v]) => ({ k, label: v.label }));
}
/** Haltung der Fonds (Zustimmungsanteil) zu einem Gegenantrag: Bewertung und Kennzahlen */
function cmStance(A, m, s, cm, extra) {
  const g = A.g;
  const prem = s?.fv > 0 ? s.last / s.fv - 1 : 0;
  const growth = s?.fund?.g ?? s?.growth ?? 0.05;
  const cap = g.credit?.payoutCapacity?.(s) ?? 0.03;
  const surprise = s?.fund?.quarters?.at?.(-1)?.surprise ?? 0;
  const score = m.items.find((x) => x.key === 'discharge')?.score;
  let inst = 0.4;
  if (cm.kind === 'dividende') {
    const up = cm.amount > extra.base;
    inst = up ? 0.38 + (cap * s.last >= cm.amount ? 0.15 : -0.2) + (growth < 0.15 ? 0.08 : -0.1) - prem * 0.8
      : 0.32 + (growth > 0.15 ? 0.15 : -0.05) + (cap * s.last < extra.base * 1.2 ? 0.15 : -0.05) + prem * 0.5;
  } else if (cm.kind === 'entlastung') {
    inst = 0.18 - prem * 0.8 + (surprise < -0.03 ? 0.15 : 0) + (score != null ? (score < 0 ? 0.25 : 0) + (score < -0.3 ? 0.15 : 0) : 0);
  } else if (cm.kind === 'aufsichtsrat') {
    inst = 0.3 + (score != null && score < 0 ? 0.15 : 0);
  } else if (cm.kind === 'strategie') {
    // Passung der verlangten Strategie zur Lage (npcstrat.fitOf): die Fonds stimmen nur zu, wenn sie besser passt
    inst = g.npcStrat?.agmStance?.(s, cm.target) ?? 0.1;
  }
  return clamp(inst, 0.05, 0.85);
}

export function counterOp(A, p, o = {}) {
  const g = A.g;
  const op = String(o.op ?? '');
  const m = openMeeting(A, o.id);
  const s = g.stocks.get(m.symbol);
  m.counter ??= [];
  if (op === 'file') {
    if (!human(p) && !o._rival) throw new Error('Nur Mitspieler');
    const why = cmWhy(A, m, p);
    if (why) throw new Error(why);
    const kind = String(o.kind ?? '');
    if (!cmKinds(A, m).some((k) => k.k === kind)) throw new Error('Diesen Gegenantrag gibt es schon oder er passt nicht zur Tagesordnung');
    const cm = { id: uid(3), pid: p.id, name: p.name, kind, status: 'offen', ts: g.clock.now(), day: g.day, reason: null, stance: null };
    const pf = firmOf(A, m.symbol);
    let extra = {};
    if (kind === 'dividende') {
      const r = divRange(A, m);
      const a = r2(Number(o.amount));
      if (!(a >= r.lo && a <= r.hi)) throw new Error(`Gegenvorschlag zur Sonderdividende: zwischen ${fmt(r.lo)} € und ${fmt(r.hi)} € je Aktie (Vorstand: ${fmt(r.base)} €; Rahmen aus Ausschüttungsfähigkeit und ±${num(A, 'agmCmDivRange', 50, 10, 100)} %)`);
      if (Math.abs(a - r.base) < Math.max(0.01, r.base * 0.05)) throw new Error('Der Gegenvorschlag muss mindestens 5 % vom Vorschlag des Vorstands abweichen');
      cm.amount = a; extra = { base: r.base };
    } else if (kind === 'aufsichtsrat') {
      const c = o.cand ? g.byName?.(String(o.cand)) : p;
      if (!human(c)) throw new Error('Kandidat nicht gefunden (nur Mitspieler)');
      if (pf?.holders?.[c.id]) throw new Error('Die Gründergruppe kann nicht für den Aufsichtsrat kandidieren');
      if (qtyOf(c, m.symbol) <= 0) throw new Error(`${c.name} hält keine Aktien von ${m.symbol} im Hauptdepot`);
      cm.cand = { pid: c.id, name: c.name };
    } else if (kind === 'strategie') {
      const tg = String(o.target ?? '');
      if (!stratTargets(A, m).some((x) => x.k === tg)) throw new Error(`Bitte eine andere Strategie wählen: ${stratTargets(A, m).map((x) => x.label).join(', ')}`);
      cm.target = tg;
      cm.from = s.strat.kind;
    }
    if (o.reason) {
      const t = cleanText(String(o.reason).replace(/\s+/g, ' '), REASON);
      if (LINK_RE.test(t)) throw new Error('Links und Webadressen sind in der Begründung nicht erlaubt');
      if (t.length >= 5) cm.reason = t;
    }
    m.counter.push(cm);
    const it = counterItem(A, m, s, cm, extra, pf);
    m.items.push(it);
    cm.key = it.key;
    const txt = `Gegenantrag zur Hauptversammlung ${m.name}: ${p.name} beantragt ${cmText(cm, extra)}`;
    g.addNews?.({ id: `hv-g-${m.id}-${cm.id}`, title: txt, source: 'Unternehmensmeldung', real: false, sentiment: kind === 'entlastung' ? -0.1 : 0, sectors: s ? [s.sector] : [], symbol: m.symbol, ts: Date.now() }, false);
    g.chronicle?.add?.(m.symbol, { kind: 'agm', title: CM_KINDS[kind].title, text: txt });
    for (const pid of Object.keys(m.votes)) { const q = g.players.get(pid); if (human(q) && pid !== p.id) g.notify(pid, { kind: 'agm', title: `Neuer Punkt: ${CM_KINDS[kind].title}`, text: `${txt}. Du kannst bis zum Ende der Abstimmung auch darüber abstimmen.`, action: { view: 'termine' } }); }
    if (pf) for (const pid of Object.keys(pf.holders ?? {})) { const q = g.players.get(pid); if (human(q)) g.notify(pid, { kind: 'agm', title: `Gegenantrag zur Hauptversammlung ${pf.name}`, text: `${txt}. Der Vorstand kann sich unter „Termine → Hauptversammlungen“ dafür oder dagegen aussprechen (die Gründergruppe stimmt dann entsprechend).`, action: { view: 'termine' } }); }
  } else if (op === 'withdraw') {
    const cm = m.counter.find((c) => c.id === String(o.cid ?? '') && c.pid === p.id && c.status === 'offen');
    if (!cm) throw new Error('Kein eigener offener Gegenantrag');
    beforeCut(A, m, 'Rücknahmen');
    dropCounter(A, m, cm, 'zurückgezogen');
  } else if (op === 'stance') {
    const pf = firmOf(A, m.symbol);
    if (!pf || pf.owner !== p.id) throw new Error('Nur der Vorstand der Spielerfirma nimmt Stellung');
    const cm = m.counter.find((c) => c.id === String(o.cid ?? '') && c.status === 'offen');
    if (!cm) throw new Error('Unbekannter Gegenantrag');
    if (cm.kind !== 'dividende') throw new Error('Bei Entlastung und Aufsichtsrat stimmen nur die Mitgründer – der Vorstand ist befangen');
    cm.stance = o.yes === true ? 'yes' : 'no';
    const it = m.items.find((x) => x.key === cm.key);
    if (it) it.against = cm.stance !== 'yes';
  } else throw new Error('Unbekannte Aktion');
  g.metaDirty = true;
  g.broadcast?.({ type: 'agm', agm: { id: m.id, symbol: m.symbol, status: 'open' } });
}
/**
 * Gegenantrag „Strategiewechsel“ eines fiktiven Großaktionärs ohne Spielerkonto (aktivistischer Fonds, npcactivist.js).
 * o: {name, target, stake (Anteil 0..1), voteK (Stimmgewicht des Anteils im Verhältnis zu den Fondsstimmen), reason}.
 * Der Anteil stimmt mit Ja (it.fundShare × Fondsstimmen, agm.js); Spieler schließen sich mit ihren Stimmen an oder stimmen
 * dagegen. Liefert den Gegenantrag oder null (Frist vorbei, Tagesordnung voll, Ziel unpassend, Gegenanträge aus).
 */
export function fileFundCounter(A, m, o = {}) {
  const g = A.g;
  if (!onOff(A, 'agmCounter') || !m || m.status !== 'open') return null;
  if (m.cut || g.clock.now() >= (m.cutAt ?? 0)) return null;
  m.counter ??= [];
  if (!cmKinds(A, m).some((k) => k.k === 'strategie')) return null;
  if ((m.counter ?? []).filter((c) => c.status === 'offen').length >= num(A, 'agmCmMax', 3, 1, 10)) return null;
  const tg = String(o.target ?? '');
  if (!stratTargets(A, m).some((x) => x.k === tg)) return null;
  const s = g.stocks.get(m.symbol);
  const stake = clamp(Number(o.stake) || 0, 0, 0.3);
  const cm = { id: uid(3), pid: null, fund: true, name: cleanText(String(o.name ?? 'Großaktionär'), 60), kind: 'strategie', status: 'offen', ts: g.clock.now(), day: g.day, reason: o.reason ? cleanText(String(o.reason), REASON) : null, stance: null, target: tg, from: s.strat.kind, stake: r2(stake * 1000) / 10 };
  m.counter.push(cm);
  const it = counterItem(A, m, s, cm, {}, null);
  // Stimmen des Anteils (als Anteil an den Fondsstimmen) und erwartete Annahme neu
  it.fundShare = r2(clamp(stake * clamp(Number(o.voteK) || 4, 0, 10), 0, 0.6) * 1000) / 1000;
  const eff = (it.inst + it.fundShare) / (1 + it.fundShare);
  it.p = r2(clamp(0.5 + (eff - 0.5) * 2.2, 0.08, 0.92));
  it.desc += ` ${cm.name} hält etwa ${pctS(stake)} der Aktien und stimmt mit diesem Anteil dafür.`;
  m.items.push(it);
  cm.key = it.key;
  const txt = `Gegenantrag zur Hauptversammlung ${m.name}: Großaktionär ${cm.name} (${pctS(stake)}) beantragt ${cmText(cm, {})}`;
  g.addNews?.({ id: `hv-g-${m.id}-${cm.id}`, title: txt, source: 'Unternehmensmeldung', real: false, sentiment: 0, sectors: s ? [s.sector] : [], symbol: m.symbol, ts: Date.now() }, false);
  g.chronicle?.add?.(m.symbol, { kind: 'agm', title: CM_KINDS.strategie.title, text: txt });
  for (const p of g.players.values()) {
    if (!human(p) || qtyOf(p, m.symbol) <= 0) continue;
    g.notify(p.id, { kind: 'agm', title: `Aktivist auf der Hauptversammlung ${m.name}`, text: `${txt}. Du kannst dich mit deinen Stimmen anschließen oder dagegen stimmen.`, action: { view: 'termine' } });
  }
  g.metaDirty = true;
  g.broadcast?.({ type: 'agm', agm: { id: m.id, symbol: m.symbol, status: 'open' } });
  return cm;
}
/**
 * Gegenantrag einer Aktionärskampagne von Spielern (playeractivist.js): „Strategiewechsel“ (target) oder „Entlastung
 * verweigern“ (Vorstandswechsel). o: {kind, target, pid, name, reason, campaign}. Ohne Stimmgewicht eines Fonds – die
 * Initiatoren und Unterstützer stimmen mit ihren eigenen Aktien (Stichtagsbestand, playeractivist.onAgmCut). Liefert den
 * Gegenantrag oder null (Frist vorbei, Tagesordnung voll, Art schon belegt, Gegenanträge aus).
 */
export function fileCampaignCounter(A, m, o = {}) {
  const g = A.g;
  if (!onOff(A, 'agmCounter') || !m || m.status !== 'open') return null;
  if (m.cut || g.clock.now() >= (m.cutAt ?? 0)) return null;
  m.counter ??= [];
  const kind = o.kind === 'entlastung' ? 'entlastung' : 'strategie';
  if (!cmKinds(A, m).some((k) => k.k === kind)) return null;
  if ((m.counter ?? []).filter((c) => c.status === 'offen').length >= num(A, 'agmCmMax', 3, 1, 10)) return null;
  const s = g.stocks.get(m.symbol);
  const tg = String(o.target ?? '');
  if (kind === 'strategie' && !stratTargets(A, m).some((x) => x.k === tg)) return null;
  const cm = { id: uid(3), pid: o.pid ?? null, campaign: String(o.campaign ?? ''), name: cleanText(String(o.name ?? 'Aktionärskampagne'), 60), kind, status: 'offen', ts: g.clock.now(), day: g.day, reason: o.reason ? cleanText(String(o.reason), REASON) : null, stance: null,
    ...(kind === 'strategie' ? { target: tg, from: s.strat.kind } : {}) };
  m.counter.push(cm);
  const it = counterItem(A, m, s, cm, {}, null);
  it.desc += ' Gestellt von einer Aktionärskampagne: Initiatoren und Unterstützer stimmen mit ihrem Bestand zum Stichtag dafür.';
  m.items.push(it);
  cm.key = it.key;
  const txt = `Gegenantrag zur Hauptversammlung ${m.name}: Aktionärskampagne von ${cm.name} beantragt ${cmText(cm, {})}`;
  g.addNews?.({ id: `hv-g-${m.id}-${cm.id}`, title: txt, source: 'Unternehmensmeldung', real: false, sentiment: kind === 'entlastung' ? -0.1 : 0, sectors: s ? [s.sector] : [], symbol: m.symbol, ts: Date.now() }, false);
  g.chronicle?.add?.(m.symbol, { kind: 'agm', title: CM_KINDS[kind].title, text: txt });
  g.metaDirty = true;
  g.broadcast?.({ type: 'agm', agm: { id: m.id, symbol: m.symbol, status: 'open' } });
  return cm;
}
/** Gegenantrag einer Kampagne zurückziehen (Kampagne beendet); nach der Antragsfrist bleibt er stehen */
export function dropCampaignCounter(A, m, cid, how = 'zurückgezogen') {
  const cm = (m?.counter ?? []).find((c) => c.id === cid && c.status === 'offen');
  if (!cm || m.cut || A.g.clock.now() >= (m.cutAt ?? 0)) return false;
  dropCounter(A, m, cm, how);
  A.g.metaDirty = true;
  return true;
}
function cmText(cm, extra) {
  if (cm.kind === 'dividende') return `eine Sonderdividende von ${fmt(cm.amount)} € statt ${fmt(extra.base)} € je Aktie`;
  if (cm.kind === 'aufsichtsrat') return `${cm.cand?.name ?? cm.name} als Gegenkandidat für einen Sitz im Aufsichtsrat`;
  if (cm.kind === 'strategie') return `einen Strategiewechsel zu „${STRAT_KINDS[cm.target]?.label ?? cm.target}“ (bisher „${STRAT_KINDS[cm.from]?.label ?? cm.from ?? '–'}“)`;
  return 'dem Vorstand die Entlastung zu verweigern';
}
function counterItem(A, m, s, cm, extra, pf) {
  const inst = cmStance(A, m, s, cm, extra);
  const prem = s?.fv > 0 ? s.last / s.fv - 1 : 0;
  const score = m.items.find((x) => x.key === 'discharge')?.score;
  const it = {
    key: `gg_${cm.id}`, title: CM_KINDS[cm.kind].title, icon: 'flag', impact: 0, counter: cm.id, cmKind: cm.kind,
    desc: `${cmText(cm, extra).replace(/^./, (c) => c.toUpperCase())}. Antrag von ${cm.name}${cm.reason ? `: „${cm.reason}“` : ''}.${cm.kind === 'dividende' ? ' Wird er angenommen, gilt dieser Betrag statt des Vorschlags des Vorstands.' : cm.kind === 'entlastung' ? ' Wird er angenommen, ist die Entlastung verweigert.' : cm.kind === 'strategie' ? ' Wird er angenommen, muss der Vorstand die Strategie wechseln (ohne Sperrfrist).' : ' Wird er angenommen, bekommt der Kandidat für diese und die nächste Saison einen Sitz.'}`,
    advice: inst >= 0.5 ? 'yes' : 'no', inst, p: r2(clamp(0.5 + (inst - 0.5) * 2.2, 0.08, 0.92)),
    amount: cm.amount ?? null, base: extra.base ?? null, ...(cm.target ? { target: cm.target } : {}), bad: cm.kind === 'entlastung' ? prem < -0.1 || (score != null && score < 0) : false,
  };
  if (pf) Object.assign(it, { firm: true, against: true, conflict: cm.kind !== 'dividende' });
  m.avw ??= {};
  m.avw[it.key] = avwGuide(A, s, it);
  return it;
}
/** Antragsfrist: Antragsteller unter der Schwelle → der Gegenantrag verfällt */
export function countersAtCut(A, m) {
  const s = A.g.stocks.get(m.symbol);
  for (const cm of (m.counter ?? []).filter((c) => c.status === 'offen')) {
    if (cm.fund || cm.campaign) continue;   // Großaktionär ohne Spielerkonto (npcactivist.js) bzw. Kampagne (Sperrfrist in playeractivist.js)
    if (!eligible(A, s, A.g.players.get(cm.pid))) {
      dropCounter(A, m, cm, 'verfallen');
      if (!A.g.players.get(cm.pid)?.rival) A.g.notify(cm.pid, { kind: 'agm', title: `Gegenantrag verfallen: ${m.name}`, text: 'Zum Stichtag lag dein Bestand unter der Schwelle für Gegenanträge.', action: { view: 'termine' } });
    }
  }
}
function dropCounter(A, m, cm, how) {
  cm.status = how;
  m.items = m.items.filter((x) => x.key !== cm.key);
  for (const v of Object.values(m.votes)) if (v.choices) delete v.choices[cm.key];
  for (const x of ensure(A).pacts) if (x.agm === m.id && x.item === cm.key && ['offen', 'gebunden'].includes(x.status)) { x.status = 'aufgelöst'; x.note = `Gegenantrag ${how}`; tellPact(A, x, 'Stimmpakt aufgelöst', `Der Gegenantrag wurde ${how} – die Kaution ist wieder frei.`); }
  if (m.avw) delete m.avw[cm.key];
}

// ====================================================================== Stimmpakte
const live = (A, x) => ['offen', 'gebunden'].includes(x.status) && A.open.some((m) => m.id === x.agm);
/** reservierte Kautionen eines Kontos (exchange.reserved): nur Hauptdepot, nur laufende Pakte */
export function hold(A, acc) {
  let sum = 0;
  for (const x of A.state.pacts ?? []) {
    if (!['offen', 'gebunden'].includes(x.status)) continue;
    for (const y of x.members) if (y.pid === acc.id && (y.status === 'aktiv' || y.status === 'gebrochen')) sum += y.kaution;
  }
  return sum;
}
export function kautionFor(A, s, qty) {
  return r2(Math.max(num(A, 'agmPactKautionMin', 250, 0, 1e9), qty * s.last * num(A, 'agmPactKautionPct', 5, 1, 50) / 100));
}
function pactOf(A, m, pid) { return ensure(A).pacts.find((x) => x.agm === m.id && ['offen', 'gebunden'].includes(x.status) && x.members.some((y) => y.pid === pid && y.status !== 'ausgetreten')); }
export const pactFor = pactOf;

function memberAdd(A, x, m, s, p, qtyIn) {
  const g = A.g;
  const qty = Math.floor(Number(qtyIn));
  const have = qtyOf(p, m.symbol);
  if (!(qty >= 1)) throw new Error('Bitte die Zahl der zugesagten Stimmen angeben');
  if (qty > have) throw new Error(`Du hältst nur ${have} Aktien von ${m.symbol} im Hauptdepot`);
  if (pactOf(A, m, p.id)) throw new Error('Je Hauptversammlung ein Stimmpakt');
  if (proxyFor(A, m, p.id)) throw new Error('Du hast für diese Hauptversammlung eine Vollmacht erteilt – widerrufe sie zuerst');
  const k = kautionFor(A, s, qty);
  if ((g.freeCash?.(p) ?? p.cash) < k) throw new Error(`Für die Kaution von ${fmt(k)} € fehlt freie Kaufkraft`);
  x.members.push({ pid: p.id, name: p.name, qty, kaution: k, status: 'aktiv', ts: g.clock.now() });
  // Zusage gleich als Stimme eintragen (änderbar – eine Gegenstimme bricht den Pakt)
  A.castInternal(p, m, { [x.item]: x.choice });
  return k;
}

export function pactOp(A, p, o = {}) {
  const g = A.g;
  if (!onOff(A, 'agmPacts')) throw new Error('Stimmpakte sind derzeit abgeschaltet');
  if (!human(p)) throw new Error('Nur Mitspieler schließen Stimmpakte');
  const st = ensure(A);
  const op = String(o.op ?? '');
  const maxM = Math.round(num(A, 'agmPactMaxMembers', 8, 2, 50));
  if (op === 'create') {
    const m = openMeeting(A, o.id);
    const s = g.stocks.get(m.symbol);
    beforeCut(A, m, 'Stimmpakte');
    const it = m.items.find((y) => y.key === String(o.item ?? ''));
    if (!it) throw new Error('Unbekannter Tagesordnungspunkt');
    const choice = o.choice === 'yes' ? 'yes' : o.choice === 'no' ? 'no' : null;
    if (!choice) throw new Error('Richtung wählen: Ja oder Nein');
    const x = { id: uid(4), agm: m.id, symbol: m.symbol, mName: m.name, item: it.key, itemTitle: it.title, choice, founder: p.id, members: [], invites: [], status: 'offen', ts: g.clock.now(), day: g.day };
    const k = memberAdd(A, x, m, s, p, o.qty);
    st.pacts.push(x);
    for (const n of (Array.isArray(o.invite) ? o.invite : String(o.invite ?? '').split(/[,;]/)).map((y) => String(y).trim()).filter(Boolean).slice(0, MAX_INVITES)) {
      try { invite(A, x, p, n); } catch { /* Name unbekannt: übergehen */ }
    }
    g.notify(p.id, { kind: 'agm', title: `Stimmpakt gegründet: ${m.name}`, text: `${it.title}: ${CHOICE[choice]} mit ${x.members[0].qty} ${plural(x.members[0].qty, 'Stimme', 'Stimmen')}, Kaution ${fmt(k)} € (Kaufkraft reserviert bis nach der Versammlung).`, action: { view: 'termine' } });
  } else {
    const x = st.pacts.find((y) => y.id === String(o.pact ?? ''));
    if (!x || !live(A, x)) throw new Error('Unbekannter oder beendeter Stimmpakt');
    const m = openMeeting(A, x.agm);
    const s = g.stocks.get(m.symbol);
    const me = x.members.find((y) => y.pid === p.id && y.status !== 'ausgetreten');
    if (op === 'invite') {
      if (!me) throw new Error('Nur Mitglieder laden ein');
      beforeCut(A, m, 'Einladungen');
      invite(A, x, p, String(o.name ?? ''));
    } else if (op === 'join') {
      beforeCut(A, m, 'Beitritte');
      if (me) throw new Error('Du bist schon dabei');
      if (!x.invites.includes(p.id)) throw new Error('Beitritt nur auf Einladung eines Mitglieds');
      if (x.members.filter((y) => y.status === 'aktiv').length >= maxM) throw new Error(`Höchstens ${maxM} Mitglieder je Stimmpakt`);
      for (const y of x.members) if (g.sharedIp?.(p.id, y.pid)) throw new Error('Börsenaufsicht: Konten vom selben Anschluss treten keinem gemeinsamen Stimmpakt bei');
      const k = memberAdd(A, x, m, s, p, o.qty);
      x.invites = x.invites.filter((y) => y !== p.id);
      tellPact(A, x, `${p.name} tritt dem Stimmpakt bei`, `${x.itemTitle}: ${CHOICE[x.choice]} – jetzt ${x.members.filter((y) => y.status === 'aktiv').reduce((a, y) => a + y.qty, 0)} zugesagte Stimmen (Kaution ${fmt(k)} €).`, p.id);
    } else if (op === 'leave') {
      if (!me) throw new Error('Du bist kein Mitglied');
      beforeCut(A, m, 'Austritte ohne Verlust der Kaution');
      me.status = 'ausgetreten';
      const rest = x.members.filter((y) => y.status === 'aktiv');
      if (!rest.length) { x.status = 'aufgelöst'; x.note = 'alle Mitglieder ausgetreten'; } else if (x.founder === p.id) x.founder = rest[0].pid;
      tellPact(A, x, `${p.name} verlässt den Stimmpakt`, `${x.itemTitle}: Die Kaution von ${p.name} ist wieder frei.`, p.id);
    } else if (op === 'decline') {
      x.invites = x.invites.filter((y) => y !== p.id);
    } else throw new Error('Unbekannte Aktion');
  }
  prune(A);
  g.metaDirty = true;
}
function invite(A, x, p, name) {
  const g = A.g;
  const q = g.byName?.(name);
  if (!human(q)) throw new Error('Spieler nicht gefunden');
  if (x.members.some((y) => y.pid === q.id && y.status !== 'ausgetreten')) throw new Error(`${q.name} ist schon dabei`);
  if (x.invites.length >= MAX_INVITES) throw new Error('Zu viele offene Einladungen');
  if (!x.invites.includes(q.id)) x.invites.push(q.id);
  g.notify(q.id, { kind: 'agm', title: `Einladung in einen Stimmpakt: ${x.mName}`, text: `${p.name} lädt dich ein: ${x.itemTitle} – gemeinsam mit ${CHOICE[x.choice]} stimmen. Wer beitritt, sagt Stimmen zu und hinterlegt eine Kaution; wer bricht, verliert sie an die Treuen. Beitreten unter „Termine → Hauptversammlungen“.`, action: { view: 'termine' } });
}
function tellPact(A, x, title, text, except = null) {
  for (const y of x.members) if (y.pid !== except && y.status !== 'ausgetreten') A.g.notify(y.pid, { kind: 'agm', title, text, action: { view: 'termine' } });
}
function breach(x, y, why) { if (y.status === 'aktiv') { y.status = 'gebrochen'; y.why = why; } }

/** Stichtag: Pakte binden, zu geringer Bestand bricht den Pakt */
export function pactsAtCut(A, m) {
  for (const x of ensure(A).pacts) {
    if (x.agm !== m.id || x.status !== 'offen') continue;
    x.status = 'gebunden';
    for (const y of x.members) if (y.status === 'aktiv' && (m.record?.[y.pid] ?? 0) < y.qty) breach(x, y, 'Bestand zum Stichtag unter der Zusage');
    tellPact(A, x, `Stimmpakt gebunden: ${x.mName}`, `${x.itemTitle}: ${CHOICE[x.choice]}. Ab jetzt gilt die Zusage – eine Gegenstimme oder ein Verkauf unter die zugesagte Stückzahl kostet die Kaution.`);
  }
}
/** vor der Auszählung: Bruch feststellen, fehlende Stimmen der treuen Mitglieder eintragen */
export function pactsBeforeTally(A, m) {
  const g = A.g;
  for (const x of ensure(A).pacts) {
    if (x.agm !== m.id || !['offen', 'gebunden'].includes(x.status)) continue;
    if (!m.items.some((it) => it.key === x.item)) { x.status = 'aufgelöst'; continue; }
    for (const y of x.members) {
      if (y.status !== 'aktiv') continue;
      const p = g.players.get(y.pid);
      const c = m.votes[y.pid]?.choices?.[x.item];
      if (!p) breach(x, y, 'Konto gelöscht');
      else if (c && c !== x.choice) breach(x, y, 'gegen den Pakt gestimmt');
      else if (qtyOf(p, m.symbol) < y.qty) breach(x, y, 'Aktien vor Versammlungsende verkauft');
      else if (!c) A.castInternal(p, m, { [x.item]: x.choice });
    }
  }
}
/** nach der Auszählung: Kautionen abrechnen (Buchungsart 'pact') */
export function pactsSettle(A, m) {
  const g = A.g;
  const share = num(A, 'agmPactForfeitShare', 50, 0, 100) / 100;
  for (const x of ensure(A).pacts) {
    if (x.agm !== m.id || !['offen', 'gebunden'].includes(x.status)) continue;
    const bad = x.members.filter((y) => y.status === 'gebrochen');
    const good = x.members.filter((y) => y.status === 'aktiv');
    let pool = 0;
    for (const y of bad) {
      const p = g.players.get(y.pid);
      const amt = p ? r2(Math.min(y.kaution, Math.max(0, p.cash))) : 0;
      if (amt > 0) {
        p.cash -= amt;
        g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: x.symbol, side: 'pact', qty: 0, price: 0, fee: 0, realized: -amt, cash: -amt, kind: 'pact' });
        g.markDirty(p);
      }
      y.lost = amt; pool += amt;
    }
    const tot = good.reduce((a, y) => a + y.kaution, 0);
    let paid = 0;
    for (const y of good) {
      const p = g.players.get(y.pid);
      const amt = p && tot > 0 ? Math.floor(Math.min(y.kaution, pool * share * y.kaution / tot) * 100) / 100 : 0;
      if (amt > 0) {
        p.cash += amt;
        g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: x.symbol, side: 'pact', qty: 0, price: 0, fee: 0, realized: amt, cash: amt, kind: 'pact' });
        g.markDirty(p);
      }
      y.won = amt; paid += amt;
    }
    x.status = 'erfüllt';
    x.result = m.results?.find((r) => r.key === x.item) ? { ok: m.results.find((r) => r.key === x.item).ok, share: m.results.find((r) => r.key === x.item).share } : null;
    x.forfeit = r2(pool); x.paid = r2(paid); x.sink = r2(pool - paid);
    for (const y of x.members) {
      if (y.status === 'ausgetreten') continue;
      const p = g.players.get(y.pid);
      if (!human(p)) continue;
      const res = x.result ? `Beschluss: ${x.result.ok ? 'angenommen' : 'abgelehnt'} (${String(x.result.share).replace('.', ',')} %). ` : '';
      const text = y.status === 'gebrochen' ? `${res}Du hast den Pakt gebrochen (${y.why}) – ${fmt(y.lost ?? 0)} € Kaution verfallen.`
        : `${res}${bad.length ? `${bad.length} Mitglied${bad.length === 1 ? '' : 'er'} hat den Pakt gebrochen; dein Anteil an der verfallenen Kaution: ${fmt(y.won ?? 0)} €. ` : 'Alle haben Wort gehalten. '}Deine Kaution ist wieder frei.`;
      g.notify(y.pid, { kind: 'agm', title: `Stimmpakt ${x.mName}: ${x.itemTitle}`, text, action: { view: 'termine' } });
    }
  }
}
/** Versammlung abgesagt bzw. verschwunden: Pakte ohne Geldwirkung auflösen, Vollmachten für die Versammlung erledigt */
export function release(A, m, why) {
  for (const x of ensure(A).pacts) if ((!m || x.agm === m.id) && ['offen', 'gebunden'].includes(x.status)) { x.status = 'aufgelöst'; x.note = why; tellPact(A, x, `Stimmpakt aufgelöst: ${x.mName}`, `${why} – die Kaution ist wieder frei.`); }
  for (const x of A.state.proxies) if (x.status === 'aktiv' && x.scope === 'agm' && (!m || x.agm === m.id)) { x.status = 'erledigt'; x.endTs = A.g.clock.now(); }
}
/** im Takt: Pakte, deren Versammlung nicht mehr läuft (z. B. Rückzug von der Börse), auflösen */
export function sweep(A) {
  const st = ensure(A);
  const openIds = new Set(A.open.map((m) => m.id));
  let n = 0;
  for (const x of st.pacts) if (['offen', 'gebunden'].includes(x.status) && !openIds.has(x.agm)) { x.status = 'aufgelöst'; x.note = 'Versammlung entfallen'; n++; }
  for (const x of st.proxies) if (x.status === 'aktiv' && x.scope === 'agm' && !openIds.has(x.agm)) { x.status = 'erledigt'; x.endTs = A.g.clock.now(); n++; }
  return n;
}
/** Stimmgewicht eines Pakts für die Veröffentlichung (Anteil an allen Stimmen) */
export function pactWeight(A, m, x, totalVotes) {
  const s = A.g.stocks.get(m.symbol);
  const q = x.members.filter((y) => y.status === 'aktiv').reduce((a, y) => a + y.qty, 0);
  if (s?.firm && s.shares > 0) return q / s.shares;
  return totalVotes > 0 ? q / totalVotes : 0;
}

// ====================================================================== Ansichten
export function meetingView(A, m, viewer, totals) {
  const g = A.g;
  const s = g.stocks.get(m.symbol);
  const pf = firmOf(A, m.symbol);
  const now = g.clock.now();
  const st = ensure(A);
  const out = {
    cutAt: m.cutAt ?? null, cut: !!m.cut || now >= (m.cutAt ?? 0),
    avw: m.items.map((it) => ({ key: it.key, choice: m.avw?.[it.key]?.choice ?? null, why: m.avw?.[it.key]?.why ?? null })),
    counter: (m.counter ?? []).filter((c) => c.status === 'offen').map((c) => ({ id: c.id, key: c.key, kind: c.kind, name: c.name, amount: c.amount ?? null, cand: c.cand?.name ?? null, target: c.target ? STRAT_KINDS[c.target]?.label ?? c.target : null, reason: c.reason, stance: c.stance, mine: viewer?.id === c.pid, ...(c.fund ? { fund: true, stakePct: c.stake ?? null } : {}) })),
    pacts: [],
  };
  const disc = num(A, 'agmPactDisclosePct', 3, 0, 50) / 100;
  for (const x of st.pacts) {
    if (x.agm !== m.id || !['offen', 'gebunden'].includes(x.status)) continue;
    const w = pactWeight(A, m, x, totals?.[x.item] ?? 0);
    if (w >= disc && w > 0) out.pacts.push({ pct: r2(w * 100) });
  }
  if (!viewer) return out;
  const pr = proxyFor(A, m, viewer.id);
  out.myProxy = pr ? { id: pr.id, to: pr.to.name, toType: pr.to.type, scope: pr.scope, symbol: pr.symbol, instr: pr.instr } : null;
  const held = proxiesHeld(A, m, viewer);
  out.held = held.length ? { n: held.length, votes: held.reduce((a, x) => a + Math.min(qtyOf(g.players.get(x.from), m.symbol), m.record?.[x.from] ?? Infinity), 0), from: held.map((x) => ({ id: x.id, name: x.fromName, instr: Object.keys(x.instr ?? {}).length, clan: x.to.type === 'clan' })) } : null;
  out.cmWhy = cmWhy(A, m, viewer);
  out.cmKinds = out.cmWhy ? [] : cmKinds(A, m);
  out.divRange = divRange(A, m);
  out.stratTargets = out.cmKinds.some((k) => k.k === 'strategie') ? stratTargets(A, m) : [];
  out.strategy = (() => { const st = A.g.stocks.get(m.symbol)?.strat; return st?.kind && !pf ? { kind: st.kind, label: STRAT_KINDS[st.kind]?.label ?? st.kind } : null; })();
  out.isFounder = !!pf && pf.owner === viewer.id;
  const mine = pactOf(A, m, viewer.id);
  out.myPact = mine ? pactView(A, mine, viewer) : null;
  out.invites = st.pacts.filter((x) => x.agm === m.id && x.status === 'offen' && x.invites.includes(viewer.id)).map((x) => ({ id: x.id, itemTitle: x.itemTitle, choice: x.choice, by: x.members.find((y) => y.pid === x.founder)?.name ?? '', kaution: s ? kautionFor(A, s, 1) : 0, pct: num(A, 'agmPactKautionPct', 5, 1, 50) }));
  out.kautionPct = num(A, 'agmPactKautionPct', 5, 1, 50);
  out.kautionMin = num(A, 'agmPactKautionMin', 250, 0, 1e9);
  return out;
}
function pactView(A, x, viewer) {
  return {
    id: x.id, item: x.item, itemTitle: x.itemTitle, choice: x.choice, status: x.status, founder: x.founder === viewer?.id,
    members: x.members.filter((y) => y.status !== 'ausgetreten').map((y) => ({ name: y.name, qty: y.qty, kaution: y.kaution, status: y.status, why: y.why ?? null, lost: y.lost ?? null, won: y.won ?? null, me: y.pid === viewer?.id })),
    invites: x.invites.map((pid) => A.g.players.get(pid)?.name).filter(Boolean),
    result: x.result ?? null, forfeit: x.forfeit ?? null, note: x.note ?? null, mName: x.mName, symbol: x.symbol,
  };
}
/** persönliche Übersicht: erteilte und erhaltene Vollmachten, eigene Pakte (auch abgeschlossene) */
export function mineView(A, viewer) {
  if (!viewer) return null;
  const st = ensure(A);
  const given = st.proxies.filter((x) => x.from === viewer.id).sort((a, b) => b.ts - a.ts).slice(0, 12)
    .map((x) => ({ id: x.id, to: x.to.name, toType: x.to.type, scope: x.scope, symbol: x.symbol, mName: x.mName, status: x.status, instr: x.instr, uses: (x.uses ?? []).slice(0, 5) }));
  const got = st.proxies.filter((x) => x.status === 'aktiv' && voterOf(A, x) === viewer.id).map((x) => ({ id: x.id, from: x.fromName, scope: x.scope, symbol: x.symbol, mName: x.mName, clan: x.to.type === 'clan', instr: Object.keys(x.instr ?? {}).length }));
  const pacts = st.pacts.filter((x) => x.members.some((y) => y.pid === viewer.id)).sort((a, b) => b.ts - a.ts).slice(0, 6).map((x) => pactView(A, x, viewer));
  return { given, got, pacts, avw: AVW, on: { proxies: onOff(A, 'agmProxies'), counter: onOff(A, 'agmCounter'), pacts: onOff(A, 'agmPacts') } };
}
export function diag(A) {
  const st = ensure(A);
  const cnt = (arr, f) => arr.reduce((o, x) => { const k = f(x); o[k] = (o[k] ?? 0) + 1; return o; }, {});
  return {
    vollmachten: { aktiv: st.proxies.filter((x) => x.status === 'aktiv').length, nachVertreter: cnt(st.proxies.filter((x) => x.status === 'aktiv'), (x) => x.to.type), nachUmfang: cnt(st.proxies.filter((x) => x.status === 'aktiv'), (x) => x.scope) },
    gegenantraege: A.open.reduce((a, m) => a + (m.counter ?? []).filter((c) => c.status === 'offen').length, 0),
    pakte: { nachStatus: cnt(st.pacts, (x) => x.status), gebrochen: st.pacts.reduce((a, x) => a + x.members.filter((y) => y.status === 'gebrochen').length, 0), verfallen: r2(st.pacts.reduce((a, x) => a + (x.forfeit ?? 0), 0)), anTreue: r2(st.pacts.reduce((a, x) => a + (x.paid ?? 0), 0)) },
  };
}
