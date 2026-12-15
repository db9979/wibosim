// Prüfbericht zu einem Diagnose-Export (deutsch, mit Ampel): genutzt von scripts/diagnose.mjs (Entwickler) und von der
// „Kurzfassung kopieren“ im Admin-Menü. Ziele kommen aus diagtargets.js (dieselbe Quelle wie im Export).
import { BALANCE_TARGETS, rate } from './diagtargets.js';
import { plural } from './util.js';

const MARK = { gruen: '[GRÜN]', gelb: '[GELB]', rot: '[ROT] ', offen: '[ –  ]' };
const n = (x, d = 1) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? '–' : Number(x).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const pct = (x, d = 1) => (x === null || x === undefined ? '–' : `${n(x * 100, d)} %`);
const worst = (list) => (list.includes('rot') ? 'rot' : list.includes('gelb') ? 'gelb' : list.length ? 'gruen' : 'offen');

/** Schlagwörter für die Plausibilitätsprüfung der Stimmung (Heuristik, bewusst grob) */
const NEG_WORDS = /\b(crash|absturz|einbruch|pleite|insolvenz|krieg|angriff|rezession|verlust|gewinnwarnung|streik|krise|sanktion|kollaps|entlass|stellenabbau|downgrade|herabgestuft|fällt|fallen|sinkt|einbr|bankrott|zoll)/i;
const POS_WORDS = /\b(rekord|gewinnsprung|übertrifft|aufschwung|wachstum|erholung|einigung|steigt|hochgestuft|upgrade|boom|rally|kräftig zu|zuwachs|durchbruch|friedens)/i;

/**
 * Prüfbericht. → {ampel, punkte: [{bereich, ampel, text}], text}
 * @param {any} d Export (JSON)
 */
export function checkReport(d) {
  const P = [];
  const add = (bereich, ampel, text) => P.push({ bereich, ampel, text });
  const meta = d.meta ?? {};
  // Invarianten
  const inv = d.invarianten;
  if (!inv) add('Invarianten', 'offen', 'keine Angaben im Export');
  else {
    const bad = (inv.checks ?? []).filter((c) => c.ok === false);
    add('Invarianten', bad.length ? 'rot' : 'gruen', bad.length ? `${bad.length} ${plural(bad.length, 'Prüfung', 'Prüfungen')} verletzt: ${bad.map((c) => `${c.name} – ${c.detail}`).join(' | ')}` : `alle ${(inv.checks ?? []).filter((c) => c.ok).length} Live-Prüfungen in Ordnung (${(inv.checks ?? []).filter((c) => c.ok === null).length} nur in der Prüf-Simulation)`);
  }
  // Kennzahlen gegen Ziele
  const K = d.ziele?.kennzahlen ?? {};
  // „seit Tag …“ aus dem Kurzbefund des Exports (Tagesreihe der Kennzahlen, diagseries.js)
  const since = Object.fromEntries([...(d.kurzbefund?.rot ?? []), ...(d.kurzbefund?.gelb ?? [])].filter((x) => x.kennzahl && x.seitTag !== null && x.seitTag !== undefined).map((x) => [x.kennzahl, x]));
  for (const [key, t] of Object.entries(BALANCE_TARGETS)) {
    const v = K[key]?.wert ?? null;
    const a = K[key]?.ampel ?? rate(key, v);   // der Export kennt den Saisonfortschritt (frühe Hochrechnungen: offen)
    const s = since[key] && a !== 'gruen' && a !== 'offen' ? `; seit Tag ${since[key].seitMindestens ? 'spätestens ' : ''}${since[key].seitTag}` : '';
    add('Balancing', a, `${t.label}: ${n(v, 2)} ${t.unit} (Ziel ${n(t.ok[0], 2)}–${n(t.ok[1], 2)}${a === 'gruen' || a === 'offen' ? '' : `; ${t.why}`}${s})`);
  }
  if (d.ziele?.hinweis) add('Balancing', 'offen', d.ziele.hinweis);
  // Auffällige Werte: Vola weit über Ziel
  const hot = (d.maerkte?.werte ?? []).filter((w) => w.volVerh > 3).sort((a, b) => b.volVerh - a.volVerh).slice(0, 6);
  if (hot.length) add('Märkte', 'gelb', `Vola > 3 × Ziel: ${hot.map((w) => `${w.sym} ${n(w.volVerh, 1)}×`).join(', ')}`);
  const misb = (d.maerkte?.werte ?? []).filter((w) => Math.abs(w.fehlbewertung ?? 0) > 0.35).slice(0, 6);
  if (misb.length) add('Märkte', 'gelb', `Kurs weit weg vom inneren Wert (> 35 %): ${misb.map((w) => `${w.sym} ${pct(w.fehlbewertung, 0)}`).join(', ')}`);
  // Spieler: Ausreißer, Hebel
  const S = d.spieler;
  if (S) {
    const r = S.verteilung?.rendite ?? {};
    add('Spieler', 'offen', `${S.anzahl?.gesamt ?? 0} Spieler, aktiv (7 Tage) ${S.anzahl?.aktiv7 ?? 0}, mit Trades ${S.anzahl?.mitTrades ?? 0}; Rendite Median ${pct(r.p50)}, p90 ${pct(r.p90)}, max ${pct(r.max)}`);
    const out = (S.liste ?? []).filter((x) => x.rendite !== null && r.p90 !== undefined && x.rendite > Math.max(0.5, 3 * Math.abs(r.p90 ?? 0)));
    if (out.length) add('Spieler', 'gelb', `Ausreißer nach oben: ${out.slice(0, 5).map((x) => `${x.id} ${pct(x.rendite, 0)} (${x.trades} Trades, Hebel ${n(x.hebel, 1)})`).join(', ')}`);
    const lev = (S.liste ?? []).filter((x) => x.hebel > 3);
    if (lev.length) add('Risiko', lev.length > 3 ? 'gelb' : 'offen', `${lev.length} Spieler mit Hebel > 3 (max ${n(Math.max(...lev.map((x) => x.hebel)), 1)})`);
  }
  // Geldströme: Inflation des Vermögens
  const G = d.geldstroeme;
  if (G?.vermoegen?.spieler) {
    const per = G.vermoegen.jeSpielerDepot / (G.vermoegen.startkapital || 1) - 1;
    add('Geldströme', per > 0.4 ? 'gelb' : 'gruen', `Depot je Spieler ${pct(per)} gegenüber Startkapital; Netto-Zufluss Spieler ${n(G.nettoSpieler, 0)} €`);
  }
  // Fehler
  const B = d.betrieb ?? {};
  const errs = (B.protokoll?.letzte ?? []).filter((l) => l.stufe === 'error').length;
  const kinds = Object.entries(B.protokoll?.nachArt ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  add('Fehler', errs > 20 ? 'rot' : errs > 3 ? 'gelb' : 'gruen', `Server-Protokoll: ${B.protokoll?.anzahl ?? 0} Warnungen/Fehler (davon ${errs} Fehler); häufigste: ${kinds.map(([k, c]) => `${k} ×${c}`).join(', ') || '–'}`);
  if (B.takt?.fehler) add('Fehler', B.takt.fehler > 10 ? 'rot' : 'gelb', `Fehler im Spieltakt: ${B.takt.fehler}`);
  const ce = Object.entries(B.clientFehler ?? {}).sort((a, b) => b[1].n - a[1].n);
  if (ce.length) add('Fehler', sumN(ce) > 50 ? 'gelb' : 'offen', `Browser-Fehler: ${sumN(ce)} (häufigste: ${ce.slice(0, 3).map(([k, v]) => `${k} ×${v.n}`).join(' | ')})`);
  const slow = (B.http ?? []).filter((h) => h.mittelMs > 300 && h.n >= 5);
  if (slow.length) add('Betrieb', 'gelb', `langsame Endpunkte (Ø > 300 ms): ${slow.slice(0, 5).map((h) => `${h.route} ${n(h.mittelMs, 0)} ms`).join(', ')}`);
  if (d.fehler?.length) add('Export', 'gelb', `Abschnitte mit Fehler: ${d.fehler.map((f) => `${f.abschnitt} (${f.fehler})`).join(', ')}`);
  // KI
  const ki = d.ki;
  if (ki?.eingerichtet) add('KI', rate('llmFallbackPct', (ki.rueckfallQuote ?? 0) * 100), `Rückfallquote ${pct(ki.rueckfallQuote)}; Sicherung ${ki.sicherung?.offen ? 'OFFEN' : 'geschlossen'}${ki.sicherung?.letzterFehler ? ` (letzter Fehler: ${ki.sicherung.letzterFehler})` : ''}`);
  else if (ki) add('KI', 'offen', 'kein Sprachmodell eingerichtet – Regelwerk und Vorlagen');
  // Nachrichten / Feeds
  for (const x of feedFindings(d.nachrichten)) add('Nachrichten', x.ampel, x.text);
  // Missbrauch
  const M = d.missbrauch;
  if (M) {
    const mv = M.mehrfachkonten;
    if (mv?.verdachtsfaelle) add('Missbrauch', mv.offen ? 'gelb' : 'offen', `Mehrfachkonten: ${mv.verdachtsfaelle} Verdachtsfälle (${mv.offen} offen)`);
    if (M.spielerpaare?.mehrAls20) add('Missbrauch', 'gelb', `${M.spielerpaare.mehrAls20} Spielerpaare mit mehr als 20 Geschäften untereinander`);
  }
  const ampel = worst(P.map((p) => p.ampel).filter((a) => a !== 'offen'));
  const head = `WiBoSim-Prüfbericht · Version ${meta.label ?? meta.version?.version ?? '?'} · Saison ${meta.saison?.n ?? '?'}, Tag ${meta.saison?.tag ?? '?'} (${pct(meta.saison?.fortschritt, 0)} der Saison) · erstellt ${d.erstellt ?? '?'}`;
  const text = [head, `Gesamt: ${MARK[ampel].trim()} (${P.filter((p) => p.ampel === 'rot').length} rot, ${P.filter((p) => p.ampel === 'gelb').length} gelb, ${P.filter((p) => p.ampel === 'gruen').length} grün)`, '', ...P.map((p) => `${MARK[p.ampel]} ${p.bereich}: ${p.text}`)].join('\n');
  return { ampel, punkte: P, text };
}
const sumN = (list) => list.reduce((a, [, v]) => a + (v.n ?? 0), 0);

/** Feeds und Nachrichtenwirkung: Dauerfehler, Feeds ohne neue Einträge, Übergewicht, starke Einzelwirkungen, Fehleinordnungen */
export function feedFindings(N) {
  const out = [];
  if (!N) return out;
  const now = Date.now();
  const feeds = (N.feeds ?? []).filter((f) => f.aktiv);
  const broken = feeds.filter((f) => (f.fehlerInFolge ?? 0) >= 3);
  if (broken.length) out.push({ ampel: 'gelb', text: `Feeds mit Dauerfehler: ${broken.map((f) => `${f.name} (${f.fehlerInFolge}× in Folge: ${f.letzterFehler ?? '?'})`).join(', ')}` });
  const stale = feeds.filter((f) => f.abrufe > 5 && (!f.letzteNeue || now - f.letzteNeue > 3 * 86_400_000) && !(f.fehlerInFolge >= 3));
  if (stale.length) out.push({ ampel: 'offen', text: `Feeds ohne neue Einträge seit 3 Tagen: ${stale.map((f) => f.name).join(', ')}` });
  if (!feeds.length && N.an) out.push({ ampel: 'gelb', text: 'Nachrichten an, aber kein aktiver Feed mit Statistik' });
  const A = N.auswertung ?? {};
  const src = Object.entries(A.nachQuelle ?? {}).sort((a, b) => b[1] - a[1]);
  const srcAll = src.reduce((a, [, v]) => a + v, 0);
  if (srcAll >= 30 && src[0][1] / srcAll > 0.4) out.push({ ampel: 'gelb', text: `Übergewicht einer Quelle: ${src[0][0]} liefert ${pct(src[0][1] / srcAll, 0)} der echten Meldungen` });
  const top = Object.entries(A.themen ?? {}).sort((a, b) => b[1] - a[1]);
  const topAll = top.reduce((a, [, v]) => a + v, 0);
  if (topAll >= 30 && top[0][1] / topAll > 0.45) out.push({ ampel: 'offen', text: `Thema dominiert: ${top[0][0]} (${pct(top[0][1] / topAll, 0)} der Themen-Treffer)` });
  out.push({ ampel: 'offen', text: `${A.gesamt ?? 0} Meldungen (echt ${A.echt ?? 0}, KI-Anteil ${pct(A.anteilKi, 0)}), mit Kurswirkung ${pct(A.anteilMitWirkung, 0)}, gedämpft ${A.gedaempft ?? 0}, Deckel erreicht ${A.deckelErreicht ?? 0}, Wirkung Ø ${n(A.wirkungMittelPct, 2)} % / max ${n(A.wirkungMaxPct, 2)} %` });
  const strong = (N.stichprobe ?? []).filter((x) => x.impMaxPct > 4).slice(0, 5);
  if (strong.length) out.push({ ampel: 'gelb', text: `auffällig starke Einzelwirkung (> 4 % am inneren Wert): ${strong.map((x) => `„${(x.title ?? '[Spielertext]').slice(0, 60)}“ ${n(x.impMaxPct, 1)} %`).join(' | ')}` });
  const wrong = (N.stichprobe ?? []).filter((x) => x.title && x.real && ((x.sent > 0.2 && NEG_WORDS.test(x.title) && !POS_WORDS.test(x.title)) || (x.sent < -0.2 && POS_WORDS.test(x.title) && !NEG_WORDS.test(x.title))));
  if (wrong.length) out.push({ ampel: wrong.length > 5 ? 'gelb' : 'offen', text: `mögliche Fehleinordnungen (Stimmung gegen Schlagwörter): ${wrong.length} – z. B. ${wrong.slice(0, 3).map((x) => `„${x.title.slice(0, 60)}“ (${x.by}, Stimmung ${n(x.sent, 2)})`).join(' | ')}` });
  return out;
}

/** Zwei Exporte vergleichen (a = älter, b = neuer) */
export function compareReport(a, b) {
  const L = [`Vergleich: ${a.erstellt ?? '?'} (Saison ${a.meta?.saison?.n}, Tag ${a.meta?.saison?.tag}) → ${b.erstellt ?? '?'} (Saison ${b.meta?.saison?.n}, Tag ${b.meta?.saison?.tag})`, ''];
  const ka = a.ziele?.kennzahlen ?? {}, kb = b.ziele?.kennzahlen ?? {};
  for (const [key, t] of Object.entries(BALANCE_TARGETS)) {
    const va = ka[key]?.wert ?? null, vb = kb[key]?.wert ?? null;
    L.push(`${MARK[rate(key, vb)]} ${t.label}: ${n(va, 2)} → ${n(vb, 2)} ${t.unit}`);
  }
  const ra = a.spieler?.verteilung?.rendite ?? {}, rb = b.spieler?.verteilung?.rendite ?? {};
  L.push('', `Spieler: ${a.spieler?.anzahl?.gesamt ?? '–'} → ${b.spieler?.anzahl?.gesamt ?? '–'} (aktiv 7 Tage ${a.spieler?.anzahl?.aktiv7 ?? '–'} → ${b.spieler?.anzahl?.aktiv7 ?? '–'}); Rendite Median ${pct(ra.p50)} → ${pct(rb.p50)}`);
  const ia = a.invarianten?.ok, ib = b.invarianten?.ok;
  L.push(`Invarianten: ${ia === undefined ? '–' : ia ? 'ok' : 'VERLETZT'} → ${ib === undefined ? '–' : ib ? 'ok' : 'VERLETZT'}`);
  const fa = a.geldstroeme?.nettoSpieler, fb = b.geldstroeme?.nettoSpieler;
  L.push(`Netto-Geldzufluss Spieler: ${n(fa, 0)} € → ${n(fb, 0)} €`);
  const ea = a.betrieb?.protokoll?.anzahl, eb = b.betrieb?.protokoll?.anzahl;
  L.push(`Server-Warnungen/Fehler im Puffer: ${n(ea, 0)} → ${n(eb, 0)}`);
  return L.join('\n');
}

/** Kurzfassung für den Chat (≤ maxBytes, Standard 15 KB) */
export function shortText(d, maxBytes = 15_000) {
  const r = checkReport(d);
  const K = d.ziele?.kennzahlen ?? {};
  const lines = [r.text, '', 'Kennzahlen (JSON):', JSON.stringify(Object.fromEntries(Object.entries(K).map(([k, v]) => [k, v.wert])))];
  let s = lines.join('\n');
  while (Buffer.byteLength(s) > maxBytes) s = `${s.slice(0, Math.floor(s.length * 0.9))}\n…(gekürzt)`;
  return s;
}
