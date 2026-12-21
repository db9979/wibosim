// Meine Firma – eine Zahl je Größe (Expertenrunde „Meine Firma“, Paket 1; nur Anzeige, keine Spielwirkung).
//
// Begriffe, überall gleich (Client: public/js/firmfmt.js LBL):
//   – Umsatz laut Bericht: q.revenue (Mio. €), der veröffentlichte Umsatz des Quartalsberichts. Er stammt noch aus Gewinn
//     und Marge (margins.deriveRevenue); Ranglisten, Firmenstufen und die öffentliche Ansicht rechnen damit.
//   – Umsatzerlöse gebucht: q.revLed bzw. das Konto ERL der GuV, die Erlöse im Hauptbuch (Stufe 4). Bis zur Umstellung
//     (Einstellung firmAccRevLedger) stehen beide Zahlen nebeneinander, mit Erklärung.
//   – Bereinigtes Ergebnis: q.op = Gewinn je Aktie × Aktien beim Bericht. Daran messen Konsens, Überraschung und Bewertung.
//   – Quartalsergebnis (berichtet): mit Hauptbuch (ab Stufe 3) das Ergebnis der GuV nach Steuern (q.ni); ohne Hauptbuch
//     bereinigtes Ergebnis plus Buchungen der Steuerung (q.op + q.sp, wie bisher).
//   – Sondereffekte: berichtet minus bereinigt – genau ein Wert je Quartal, in Kopf, Gewinnbrücke und GuV gleich.
//   – Buchungen der Steuerung: q.sp bzw. bk der Gewinnbrücke, Geld aus Entscheidungen zwischen zwei Berichten (Kasse).
//     Mit Hauptbuch ist das nicht dasselbe wie die Sondereffekte: Investitionen stehen in der Bilanz, Steuern mindern
//     die Wirkung, und was im Bericht selbst gebucht wird, zählt in der GuV erst zum nächsten Quartal.
//   – Mitarbeitende: auf Stufe 4 die Beschäftigten des Hauptbuchs (Euro-Treiber), sonst die Schätzung aus Umsatz und Branche.
import * as ACC from './firmacc.js';
import * as R from './accrules.js';

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
/**
 * Firmenbetrag in € wie in der Anzeige (public/js/firmfmt.js mio): ab 50 Tsd. € in Mio. € (eine Nachkommastelle, ab
 * 100 Mio. € ganze), darunter in Tsd. €, unter 1 Tsd. € in € – für Meldungen und Briefe, damit dieselbe Zahl gleich aussieht.
 */
export function mioTxt(x) {
  if (!fin(x)) return '–';
  const a = Math.abs(x), s = x < 0 ? '−' : '';
  const de = (v, d) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (a >= 50_000) return `${s}${de(a / 1e6, a >= 1e8 ? 0 : 1)} Mio. €`;
  if (a >= 1000) return `${s}${de(a / 1000, 0)} Tsd. €`;
  return `${s}${de(a, 0)} €`;
}

/**
 * Zahlen eines berichteten Quartals in den festen Begriffen. q: Quartalseintrag (fund.quarters), op: bereinigtes Ergebnis
 * in € (firm.quarterOp), bk: Buchungen der Steuerung in € (q.sp, null wenn unbekannt).
 */
export function quarterFig(q, op, bk = fin(q?.sp) ? q.sp : null) {
  const ledger = fin(q?.ni);
  const rep = ledger ? Math.round(q.ni) : Math.round(op + (bk ?? 0));
  return {
    rev: fin(q?.revenue) ? q.revenue : null, revLed: fin(q?.revLed) ? q.revLed : null,
    adj: Math.round(op), rep, sp: rep - Math.round(op), bk: bk == null ? null : Math.round(bk), ledger,
  };
}

/**
 * Mitarbeitende für die Anzeige: auf Stufe 4 die Beschäftigten des Hauptbuchs (Lohn je Einheit × Absatz ÷ Jahreslohn,
 * dieselbe Rechnung wie die Karte „Euro-Treiber“), sonst s.employees (Umsatz und Branche). Ändert nichts am Spielstand.
 */
export function staffOf(F, pf, s = F?.stockOf?.(pf)) {
  const est = fin(s?.employees) ? s.employees : null;
  try {
    if (!pf?.acc?.drv || !ACC.plan4Of(F, pf, s)) return est;
    const drv = pf.acc.drv, p = R.planGuv(drv);
    const N = Math.round(((p.PV ?? 0) * 4) / Math.max(1, (drv.staff?.wage ?? 60_000) * (drv.staff?.regionK ?? 1)));
    return N > 0 ? N : est;
  } catch { return est; }
}

/**
 * Personal laut Hauptbuch (Stufe 4) für Team und Hilfe: Beschäftigte, Lohn der Belegschaft je Quartal (Plan), Personal
 * der Plan-GuV (mit Führungskräften) und die Zeile Personal des letzten Abschlusses. Ohne Stufe 4 null.
 */
export function staffCost(F, pf, s = F?.stockOf?.(pf)) {
  try {
    if (!pf?.acc?.drv || !ACC.plan4Of(F, pf, s)) return null;
    const drv = pf.acc.drv, p = R.planGuv(drv), wage = (drv.staff?.wage ?? 60_000) * (drv.staff?.regionK ?? 1);
    const last = pf.acc.hist?.at(-1);
    return {
      N: Math.round(((p.PV ?? 0) * 4) / Math.max(1, wage)), lohnQ: Math.round(p.PV ?? 0), persQ: Math.round(p.PERS ?? 0), wage: Math.round(wage),
      last: fin(last?.guv?.PERS) ? Math.round(last.guv.PERS) : null, lastLabel: last?.label ?? null,
    };
  } catch { return null; }
}

/** Anzeigename einer Umsatzlinie: Kennungen „p_…“ abgelöster Produkte → Produktname bzw. „Früheres Produkt“ */
export function lineLabel(pf, id, label) {
  if (typeof id !== 'string' || !id.startsWith('p_') || (label && label !== id)) return label ?? id;
  const pid = id.slice(2);
  const hit = [...(pf?.products ?? []), ...(pf?.prodOld ?? [])].find((x) => x?.id === pid);
  return hit?.name ? `Produkt ${hit.name}` : 'Früheres Produkt';
}

/**
 * Gewinnbrücke in den festen Begriffen. x: gespeicherte Brücke (firminfo.reportEnd: Ergebnis = bereinigt + Buchungen),
 * qs: Quartale nach Bezeichnung, lbl: Bezeichnung je Ursache. Mit Hauptbuch (q.ni bekannt) führt die Brücke vom
 * berichteten Ergebnis des Vorquartals zum berichteten Ergebnis: die Veränderung des bereinigten Ergebnisses je Ursache,
 * dann die Veränderung der Sondereffekte (GuV). Die Buchungen der Steuerung stehen getrennt (book, bookRows).
 * Ohne Hauptbuch bleibt die Brücke, wie sie war (Ergebnis = bereinigt + Buchungen = berichtet).
 */
export function bridgeView(x, qs, lbl = {}) {
  if (!x) return x;
  const q = qs.get(x.label), pq = qs.get(x.prevLabel);
  const bookRows = Object.entries(x.bk ?? {}).filter(([, v]) => Math.round(v) !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .map(([k, v]) => ({ k, label: lbl[k] ?? 'Sonstiges', v: Math.round(v) }));
  if (!fin(q?.ni) || !fin(x.op)) return { ...x, ledger: false, book: fin(x.special) ? x.special : null, bookRows };
  const prevOp = fin(x.prevOp) ? x.prevOp : 0;
  const from = fin(pq?.ni) ? Math.round(pq.ni) : Math.round(x.from ?? prevOp);
  const to = Math.round(q.ni);
  const sp = to - Math.round(x.op), prevSp = from - Math.round(prevOp);
  // Veränderung des bereinigten Ergebnisses je Ursache: Zeilen der Brücke ohne die Veränderung der Buchungen
  const rows = [];
  if (x.bk) {
    for (const r of x.rows ?? []) {
      if (r.k === 'sonst') continue;
      const v = Math.round(r.v - ((x.bk?.[r.k] ?? 0) - (x.prevBk?.[r.k] ?? 0)));
      if (v) rows.push({ k: r.k, label: r.label, v });
    }
  } else rows.push({ k: 'markt', label: lbl.markt ?? 'Grundgeschäft und Markt', v: Math.round(x.op - prevOp) });
  // Paket 7: Wertminderung des Firmenwerts (ohne Steuerwirkung) als eigene Zeile, der Rest der Sondereffekte wie bisher
  const wm = fin(q?.wm) ? q.wm : 0, pwm = fin(pq?.wm) ? pq.wm : 0;
  if (Math.round(wm - pwm)) rows.push({ k: 'wertminderung', label: 'Wertminderung Firmenwert', v: -Math.round(wm - pwm) });
  if (Math.round(sp - prevSp + (wm - pwm))) rows.push({ k: 'sonder', label: 'Sondereffekte (laut GuV, nach Steuern)', v: Math.round(sp - prevSp + (wm - pwm)) });
  // Rundungsreste (wenige €) dem größten Posten zuschlagen; größere Reste als eigene Zeile
  const rest = to - from - rows.reduce((a, r) => a + r.v, 0);
  const big = rows.reduce((m, r) => (!m || Math.abs(r.v) > Math.abs(m.v) ? r : m), null);
  if (rest && big && Math.abs(rest) < 5) big.v += rest;
  else if (rest) rows.push({ k: 'sonst', label: lbl.sonst ?? 'Sonstiges und Rundung', v: rest });
  return { ...x, from, to, rows, special: sp, prevSpecial: prevSp, ledger: true, book: fin(x.special) ? x.special : null, bookRows };
}

/** öffentliche, grobe Fassung einer Brücke (bridgeView): Grundgeschäft (bereinigt) und Sondereffekte */
export function coarseView(x) {
  if (!x) return null;
  if (!x.ledger) {
    const base = x.rows.find((r) => r.k === 'markt')?.v ?? 0;
    return { label: x.label, prevLabel: x.prevLabel, day: x.day, from: x.from, to: x.to, rows: [{ k: 'markt', label: 'Grundgeschäft', v: base }, { k: 'sonder', label: 'Sondereffekte', v: x.to - x.from - base }] };
  }
  const base = Math.round(x.op - (x.prevOp ?? 0));
  // Paket 7: Wertminderung Firmenwert öffentlich als eigene Zeile (notierte Firmen melden sie)
  const wm = x.rows?.find((r) => r.k === 'wertminderung')?.v ?? 0;
  return { label: x.label, prevLabel: x.prevLabel, day: x.day, from: x.from, to: x.to, ledger: true, rows: [{ k: 'markt', label: 'Grundgeschäft (bereinigt)', v: base }, ...(wm ? [{ k: 'wertminderung', label: 'Wertminderung Firmenwert', v: wm }] : []), { k: 'sonder', label: 'Sondereffekte', v: x.to - x.from - base - wm }] };
}
