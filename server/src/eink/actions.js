// Aktionen per Taste (ab Firmware 1.5.0, docs/INFOMONITOR.md „Ab Firmware 1.5.0: Aktionen per Taste“).
//
// Der Server schreibt zu jedem Seitenbild, welche Aktionen auf dieser Seite gerade möglich sind (Kopfzeile X-Act, im
// Sammelabruf ein Feld je Seite): „<nonce>/<n>/<p>/<e>“ – n = „Weiter“ 1 s, p = „Zurück“ 1 s, e = „Zurück“ 3 s, je eine
// kurze Aktions-ID oder „-“. Das Gerät schickt beim Druck POST /api/device/act {page, act, nonce} und lädt danach neu.
//   – Morgen-Briefing: WIBO-10-Tagestipp des Prognose-Tippspiels (predict.js): steigt (up) / fällt (dn)
//   – Seite „Abstimmungen“ (abstimmung): offene Hauptversammlungen (agm.js, auch Aktionärsanträge) und laufende
//     Aktionärskampagnen (playeractivist.js) des Spielers – dafür (yes) / dagegen (no) / Enthaltung (abs)
//   – Battle-Einladungen, Tippspiel und „Order freigeben“ (actpages.js)
// Keine freie Ordereingabe vom Gerät: nur eine im Spiel vorbereitete Order lässt sich mit doppeltem Druck freigeben.
//
// Sicherheit: Die nonce hängt am Gerät, an der Seite und am Zustand, den das Bild zeigt (Frage bzw. Punkt und eigene
// Stimme). Ändert sich etwas (Tipp im Spiel abgegeben, Punkt erledigt, anderes Gerät), passt sie nicht mehr: Eine veraltete
// Anzeige löst nichts aus. Dazu Frist (Tippschluss, Versammlungsende), Doppelabgabe (gleiche Wahl noch einmal) und eine
// Grenze je Gerät (ACT_RATE). Die Bestätigung („Tipp: steigt – gespeichert“) steht danach kurz im Band der Seite.
// Ältere Firmware (ohne X-Firmware ≥ 1.5.0 oder X-Cap: act) bekommt weder Kopfzeile noch Tastenhinweise im Bild.
import { effSize } from './textstyle.js';
import { createHash } from 'node:crypto';
import { cmpVersion } from './firmware.js';
import { fit, wrap, textWidth } from './fontmetrics.js';
import { K, D, L, WH, PX, RX, CW, hm, wd, sameDay, T, R, Ln, lh } from './pages.js';
import { ACT2_PAGES, ACT2_CHOICE, NAV_ACTS, act2State, act2Apply, act2Text } from './actpages.js';

export const ACT_FW = '1.5.0';
export const ACT_PAGE = 'abstimmung';
export const ACT_HEAD = 'Abstimmungen';
/** so lange steht die Bestätigung im Band der Seite (Gerätezeit) */
export const ACK_MS = 3 * 60_000;
/** höchstens so viele Aktionen je Gerät im Zeitfenster */
export const ACT_RATE = Object.freeze({ n: 8, ms: 10 * 60_000 });
/** Tasten je Platz (Text im Bild) */
export const SLOT_KEYS = Object.freeze({ n: 'Weiter 1 s', p: 'Zurück 1 s', e: 'Zurück 3 s' });
export const ACT_RE = /^[a-z]{2,3}$/;
const VOTE_MAX = 6;

/** Kann das Gerät Aktionen? Firmware ab 1.5.0 oder ausdrücklich gemeldet (X-Cap: act) */
export function actCapable(d, cap = '') {
  if (/(^|[\s,;])act($|[\s,;])/.test(String(cap ?? ''))) return true;
  return !!d?.fw && cmpVersion(d.fw, ACT_FW) >= 0;
}

/** nonce eines Seitenbilds: Gerät, Seite und gezeigter Zustand (12 Hex-Zeichen) */
export const actNonce = (d, id, key) => createHash('sha256').update(`wibo-act|${d?.id ?? ''}|${id}|${key}`).digest('hex').slice(0, 12);

const until = (ts, now, tz) => (Number.isFinite(ts) ? `bis ${sameDay(ts, now, tz) ? hm(ts, tz) : `${wd(ts, tz)} ${hm(ts, tz)}`}` : '');

// ---------------------------------------------------------------- Tagestipp (Morgen-Briefing)
const TIP_LABEL = { up: 'steigt', down: 'fällt' };
const TIP_Q = { index_open: 'Eröffnet der WIBO-10 höher als die Indikation?', index_close: 'Schließt der WIBO-10 am nächsten Handelstag höher?' };
/** offene WIBO-10-Frage des Tippspiels (Eröffnung zuerst, sonst Schluss), Tippschluss in der Zukunft; null = keine */
export function tipQuestion(g, now) {
  const qs = (g.predict?.qs ?? []).filter((q) => q && TIP_Q[q.kind] && q.status === 'open' && q.lockAt > now);
  qs.sort((a, b) => (a.kind === 'index_open' ? 0 : 1) - (b.kind === 'index_open' ? 0 : 1) || a.lockAt - b.lockAt);
  return qs[0] ?? null;
}
function tipState(g, p, now) {
  const q = tipQuestion(g, now);
  if (!q) return null;
  const mine = q.answers?.[p.id] ?? null;
  const slots = {};
  if (mine !== 'up') slots.n = { id: 'up', label: TIP_LABEL.up };
  if (mine !== 'down') slots.p = { id: 'dn', label: TIP_LABEL.down };
  return {
    kind: 'tipp', ref: q.id, key: `t:${q.id}:${mine ?? '-'}`, mine, until: q.lockAt, slots,
    view: { q: TIP_Q[q.kind], mine: mine ? TIP_LABEL[mine] ?? mine : null, until: until(q.lockAt, now, g.cfg.timezone) },
  };
}

// ---------------------------------------------------------------- Abstimmungen (Hauptversammlung, Kampagne)
const VOTE_LABEL = { yes: 'dafür', no: 'dagegen', abstain: 'Enthaltung' };
const ACT_CHOICE = { yes: 'yes', no: 'no', abs: 'abstain', up: 'up', dn: 'down' };
/** offene Punkte des Spielers: Hauptversammlungen (stimmberechtigt) und Kampagnen zu eigenen Aktien, nach Frist */
export function openVotes(g, p, now) {
  const out = [];
  let agm = null;
  try { agm = g.agm?.view?.(p) ?? null; } catch { agm = null; }
  for (const m of agm?.open ?? []) {
    if (!m.canVote || !(m.endsAt > now)) continue;
    for (const it of m.items ?? []) {
      out.push({ kind: 'hv', ref: m.id, key: it.key, sym: m.symbol, name: String(m.name ?? '').slice(0, 60), title: String(it.title ?? '').slice(0, 90),
        desc: String(it.desc ?? '').slice(0, 200), advice: it.advice === 'yes' || it.advice === 'no' ? it.advice : null, counter: !!it.counter, until: m.endsAt, mine: m.mine?.[it.key] ?? null });
    }
  }
  const pa = g.pAct;
  if (pa?.on?.()) {
    const abst = Array.isArray(p.eink?.cab) ? p.eink.cab : [];
    for (const c of pa.list ?? []) {
      if (c?.status !== 'aktiv') continue;
      let v = null;
      try { v = pa.stockView(c.sym, p.id); } catch { v = null; }
      if (!v?.canPledge || !v.campaign) continue;
      const mine = v.myPledge === 'pro' ? 'yes' : v.myPledge === 'contra' ? 'no' : abst.includes(c.id) ? 'abstain' : null;
      out.push({ kind: 'kampagne', ref: c.id, key: 'pledge', sym: c.sym, name: String(c.name ?? g.stocks.get(c.sym)?.name ?? '').slice(0, 60),
        title: `Kampagne: ${v.campaign.demandLabel}`.slice(0, 90), desc: `${v.campaign.by} verlangt ${v.campaign.demandText}`.slice(0, 200), advice: null, counter: false, until: null, mine });
    }
  }
  return out.sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity) || a.sym.localeCompare(b.sym));
}
function voteState(g, p, now) {
  const items = openVotes(g, p, now);
  const cur = items.find((x) => !x.mine) ?? null;
  const tz = g.cfg.timezone;
  const view = {
    n: items.length, open: items.filter((x) => !x.mine).length,
    cur: cur ? { kind: cur.kind, sym: cur.sym, name: cur.name, title: cur.title, desc: cur.desc, advice: cur.advice ? VOTE_LABEL[cur.advice] : null, counter: cur.counter, until: until(cur.until, now, tz),
      pos: items.filter((x) => x.ref === cur.ref).indexOf(cur) + 1, of: items.filter((x) => x.ref === cur.ref).length } : null,
    list: items.slice(0, VOTE_MAX).map((x) => ({ sym: x.sym, title: x.title, mine: x.mine ? VOTE_LABEL[x.mine] : null, cur: x === cur })),
    more: Math.max(0, items.length - VOTE_MAX),
  };
  if (!cur) return { kind: 'vote', ref: null, key: null, slots: {}, view };
  return {
    kind: 'vote', item: cur, ref: `${cur.kind}:${cur.ref}:${cur.key}`, key: `v:${cur.kind}:${cur.ref}:${cur.key}`, until: cur.until, mine: null, view,
    slots: { n: { id: 'yes', label: VOTE_LABEL.yes }, p: { id: 'no', label: VOTE_LABEL.no }, e: { id: 'abs', label: VOTE_LABEL.abstain } },
  };
}

/**
 * Aktionen einer Seite: {kind, ref, key, slots: {n, p, e}, until, view} oder null (Seite ohne Aktionen). now = Spielzeit.
 * view gehört ins Seitenmodell (ändert sich mit dem Zustand, also auch das Bild und damit die nonce).
 */
export function actState(g, p, id, now) {
  if (id === 'briefing') return tipState(g, p, now);
  if (id === ACT_PAGE) return voteState(g, p, now);
  if (ACT2_PAGES.includes(id)) return act2State(g, p, id, now);
  return null;
}
/** Hinweise im Bild (nur für fähige Geräte): [{key: 'Weiter 1 s', label: 'steigt'}] */
export function actHints(st) {
  if (!st) return null;
  const out = Object.entries(st.slots ?? {}).map(([k, v]) => ({ key: SLOT_KEYS[k], label: v.label }));
  return out.length ? out : null;
}
/** Kopfzeile X-Act bzw. Feld im Sammelabruf: „nonce/n/p/e“ ('' = keine Aktion) */
export function actToken(d, id, st) {
  if (!st?.key || !Object.keys(st.slots ?? {}).length) return '';
  const s = st.slots;
  return `${actNonce(d, id, st.key)}/${s.n?.id ?? '-'}/${s.p?.id ?? '-'}/${s.e?.id ?? '-'}`;
}

/**
 * Aktion ausführen (nach geprüfter nonce). Wirft mit deutscher Meldung, wenn das Spiel ablehnt.
 * ctx.device = Gerät (Audit-Log der Orderfreigabe).
 * @returns {string} Bestätigung für das Band
 */
export function applyAct(g, p, st, act, ctx = {}) {
  if (st.page2) return act2Apply(g, p, st, act, ctx);
  const choice = ACT_CHOICE[act];
  if (st.kind === 'tipp') {
    g.predict.tip(p, st.ref, choice, 2);
    return `Tipp: ${TIP_LABEL[choice]} – gespeichert`;
  }
  const it = st.item;
  if (it.kind === 'hv') {
    g.agm.vote(p, it.ref, { [it.key]: choice });
    return `Stimme ${it.sym} ${fit(it.title, 18, 220)}: ${VOTE_LABEL[choice]} – gespeichert`;
  }
  // Kampagne: dafür = anschließen, dagegen = dagegenstellen, Enthaltung = keine Zusage (gemerkt, damit der Punkt erledigt ist)
  const cab = (Array.isArray(p.eink?.cab) ? p.eink.cab : []).filter((x) => x !== it.ref);
  if (choice === 'abstain') {
    g.pAct.pledge(p, { id: it.ref, side: 'none' });
    cab.push(it.ref);
  } else g.pAct.pledge(p, { id: it.ref, side: choice === 'yes' ? 'pro' : 'contra' });
  p.eink = { ...(p.eink ?? {}), cab: cab.slice(-20) };
  g.markDirty?.(p);
  return `Kampagne ${it.sym}: ${VOTE_LABEL[choice]} – gespeichert`;
}
/** Text der Wahl (für „schon abgegeben“) */
export const choiceText = (act) => TIP_LABEL[ACT_CHOICE[act]] ?? VOTE_LABEL[ACT_CHOICE[act]] ?? (ACT2_CHOICE[act] ? act2Text(ACT2_CHOICE[act]) : act);
export const choiceOf = (act) => ACT_CHOICE[act] ?? ACT2_CHOICE[act] ?? null;
/** Blättern innerhalb einer Seite (Auswahl, nächste Frage, Freigabe vorbereiten/abbrechen): eigene Grenze ACT_NAV_RATE */
export const isNavAct = (act) => NAV_ACTS.has(act);
export const ACT_NAV_RATE = Object.freeze({ n: 40, ms: 10 * 60_000 });

// ---------------------------------------------------------------- Zeichnen
/** Kasten mit Tastenhinweisen (zwei Spalten bzw. eine Zeile je Taste); liefert die Höhe */
export function hintsSvg(o, hints, x, y, w, { size = 16 } = {}) {
  if (!hints?.length) return 0;
  const lh = size + 8;
  const h = hints.length * lh + 10;
  o.push(R(x, y, w, h, { stroke: K, sw: 2, r: 8 }));
  hints.forEach((hnt, i) => {
    const ty = y + 5 + (i + 1) * lh - 7;
    const kw = textWidth(hnt.key, size - 2, { weight: 700 }) + 12;
    o.push(R(x + 8, ty - size + 2, kw, size + 4, { fill: K, r: 4 }));
    o.push(T(x + 14, ty, hnt.key, { size: size - 2, w: 700, c: WH }));
    o.push(T(x + 8 + kw + 10, ty, fit(hnt.label, size, w - kw - 30, { weight: 600 }), { size, w: 600 }));
  });
  return h;
}

/** Tagestipp im Morgen-Briefing: Frage, eigener Tipp, Frist, bei fähigen Geräten die Tasten; liefert die Höhe */
export function tipSvg(o, t, y) {
  if (!t) return 0;
  const hints = t.hints ?? null;
  const top = y;
  o.push(T(PX, y + 18, 'Tagestipp', { size: 17, w: 700 }));
  o.push(T(RX, y + 18, t.until, { size: 16, w: 600, c: D, a: 'end' }));
  y += 26;
  const mine = t.mine ? `Dein Tipp: ${t.mine}` : 'Noch kein Tipp';
  // Zeile 1: Überschrift, eigener Tipp, Frist – Zeile 2: die ganze Frage
  const hx = PX + textWidth('Tagestipp', 17, { weight: 700 }) + 12;
  const room = RX - hx - textWidth(t.until ?? '', 16, { weight: 600 }) - 12;
  const mt = [mine, t.mine ? String(t.mine) : 'offen'].find((s) => textWidth(s, 16, { weight: 700 }) + 16 <= room);
  if (mt) {
    const mw = textWidth(mt, 16, { weight: 700 }) + 16, mh = effSize(16) + 8;
    o.push(R(hx, top + 12 - mh / 2, mw, mh, { fill: t.mine ? K : WH, stroke: K, sw: t.mine ? 0 : 2, r: 6 }));
    o.push(T(hx + mw / 2, top + 18, mt, { size: 16, w: 700, c: t.mine ? WH : K, a: 'middle' }));
  }
  const extra = effSize(17) - 17;
  o.push(T(PX, y + 20 + extra, fit(t.q, 17, CW), { size: 17 }));
  y += 32 + extra;
  if (hints) {
    // eine Zeile: „Weiter 1 s steigt · Zurück 1 s fällt“
    let x = PX;
    for (const h of hints) {
      const kw = textWidth(h.key, 13, { weight: 700 }) + 10;
      o.push(R(x, y, kw, 19, { fill: K, r: 4 }), T(x + 5, y + 14, h.key, { size: 13, w: 700, c: WH }));
      x += kw + 6;
      o.push(T(x, y + 15, h.label, { size: 16, w: 600 }));
      x += textWidth(h.label, 16, { weight: 600 }) + 18;
    }
    y += 32;
  }
  return y - top;
}

/** Seite „Abstimmungen“; B = untere Kante des freien Bereichs */
export function votesBody(d, B) {
  const o = [];
  let y = 70;
  if (!d.n) {
    o.push(R(PX + 1, y + 1, CW - 2, 170, { stroke: D, sw: 2, r: 14 }));
    o.push(T(PX + 20, y + 48, 'Keine offenen Abstimmungen', { size: 26, w: 700, fam: 'Inter Display' }));
    wrap('Hier erscheinen Hauptversammlungen deiner Aktien und Aktionärskampagnen, bei denen du abstimmen kannst.', 18, CW - 40, 4)
      .forEach((l, i) => o.push(T(PX + 20, y + 84 + i * lh(18, 24), l, { size: 18, c: D })));
    return o.join('');
  }
  const c = d.cur;
  if (c) {
    const head = `${c.kind === 'hv' ? 'Hauptversammlung' : 'Aktionärskampagne'} ${c.sym}${c.of > 1 ? ` · Punkt ${c.pos} von ${c.of}` : ''}`;
    o.push(T(PX, y + 18, fit(head.toUpperCase(), 15, CW - 150, { weight: 700 }), { size: 15, w: 700, c: D, ls: 0.8 }));
    if (c.until) o.push(T(RX, y + 18, c.until, { size: 16, w: 600, c: D, a: 'end' }));
    y += 28;
    const title = wrap(c.title, 26, CW, 2, { weight: 700, family: 'Inter Display' });
    title.forEach((l, i) => o.push(T(PX, y + 26 + i * 32, l, { size: 26, w: 700, fam: 'Inter Display' })));
    y += 26 + title.length * 32;
    o.push(T(PX, y, fit(c.name, 17, CW), { size: 17, c: D }));
    y += 8;
    if (c.desc) {
      const ls = wrap(c.desc, 18, CW, 3);
      ls.forEach((l, i) => o.push(T(PX, y + 22 + i * lh(18, 24), l, { size: 18 })));
      y += 22 + ls.length * lh(18, 24);
    }
    if (c.advice || c.counter) {
      const t = [c.counter ? 'Gegenantrag von Aktionären' : '', c.advice ? `Empfehlung des Stimmrechtsberaters: ${c.advice}` : ''].filter(Boolean).join(' · ');
      o.push(T(PX, y + 22, fit(t, 16, CW), { size: 16, w: 600, c: D }));
      y += 26;
    }
    y += 12;
    if (d.hints) y += hintsSvg(o, d.hints, PX, y, CW, { size: 18 }) + 14;
    else { o.push(T(PX, y + 18, 'Abstimmen im Spiel (QR-Code) oder ab Firmware 1.5.0 per Taste', { size: 16, c: D })); y += 30; }
  } else {
    o.push(R(PX, y, CW, 56, { fill: K, r: 10 }));
    o.push(T(PX + 16, y + 37, 'Alles abgestimmt', { size: 24, w: 700, c: WH, fam: 'Inter Display' }));
    y += 72;
  }
  // Liste aller offenen Punkte mit eigener Stimme
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 4;
  for (const it of d.list) {
    if (y + 34 > B) break;
    const mine = it.mine ?? (it.cur ? 'jetzt' : 'offen');
    const mw = textWidth(mine, 16, { weight: 700 }) + 14;
    if (it.cur) o.push(R(PX, y + 4, CW, 30, { fill: L, r: 4 }));
    o.push(T(PX + 6, y + 25, fit(`${it.sym} · ${it.title}`, 17, CW - mw - 20, { weight: it.mine ? 400 : 700 }), { size: 17, w: it.mine ? 400 : 700, c: it.mine ? D : K }));
    o.push(R(RX - mw, y + 8, mw, 22, { fill: it.mine ? WH : K, stroke: K, sw: it.mine ? 1.5 : 0, r: 4 }));
    o.push(T(RX - mw / 2, y + 24, mine, { size: 16, w: 700, c: it.mine ? K : WH, a: 'middle' }));
    y += 36;
  }
  if (d.more > 0 && y + 24 <= B) o.push(T(PX, y + 22, `+${d.more} weitere im Spiel`, { size: 16, c: D }));
  return o.join('');
}
export const votesRight = (d) => (d.n ? `${d.open} offen` : 'keine');
