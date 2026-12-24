// Meine Firma, Reiter „Geld“: Gewinn- und Verlustrechnung (Plan des laufenden Quartals, letztes Quartal und Vorquartal),
// Bilanz (Aktiva und Passiva mit Vorquartal) und Kapitalfluss (laufende Geschäftstätigkeit, Investitionen, Finanzierung)
// aus dem Hauptbuch der Firma (Server: src/firmacc.js view, docs/FIRMA-BUCHHALTUNG.md). Ab Stufe 5 zuerst die Karte
// „Liquidität“: Kasse, Kreditlinie, Forderungen und Verbindlichkeiten, Frist und Antworten bei drohender Zahlungsunfähigkeit.
// Nur Darstellung; alle Beträge in Firmen-€.
import { esc } from './util.js';
import { mio, sMio, card, help, LBL, softNote } from './firmfmt.js';

const CF_LBL = { lfd: 'Laufende Geschäftstätigkeit', inv: 'Investitionen', fin: 'Finanzierung' };
const WHY_LBL = {
  markt: 'Laufendes Geschäft (Umsatz minus Kosten)', steuern: 'Steuern', zinsen: 'Zinsen und Kupons', investition: 'Investitionen in Anlagen',
  treasury: 'Kredite (Aufnahme und Tilgung)', umlauf: 'Umlaufvermögen', dividende: 'Dividende', ausschuettung: 'Ausschüttungen',
  kapital: 'Einlagen und Kapitalerhöhungen', ipo: 'Erlös aus dem Börsengang', rueckkauf: 'Aktienrückkauf', anleihe: 'Anleihen',
  gruendung: 'Gründungsinvestition', beteiligung: 'Beteiligungen', zukauf: 'Zukäufe', standorte: 'Standorte', projekte: 'Projekte',
  logistik: 'Lager und Logistik', personal: 'Personal', verguetung: 'Vergütung des Vorstands', sonst: 'Sonstiges',
};
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'muted');
const delta = (now, prev) => (prev == null ? '' : `<small class="muted">${sMio(now - prev)}</small>`);

function sideHtml(title, rows, total, prevTotal) {
  return `<table class="firm-t fb-side"><thead><tr><th>${esc(title)}</th><th class="num">heute</th><th class="num">Vorquartal</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${mio(r.now)} ${delta(r.now, r.prev)}</td><td class="num muted fb-prev">${r.prev == null ? '–' : mio(r.prev)}</td></tr>`).join('')}
    <tr class="fb-total"><td><b>Summe</b></td><td class="num"><b>${mio(total)}</b></td><td class="num muted fb-prev">${prevTotal == null ? '–' : mio(prevTotal)}</td></tr>
  </tbody></table>`;
}

// Zeilen der GuV: [Schlüssel, Bezeichnung, Art] – Art 'e' Ertrag, 'a' Aufwand (mit Minus angezeigt), 's' Zwischensumme,
// 't' Ergebnis. Zeilen ohne Betrag in allen Spalten entfallen.
const GUV = [
  ['ERL', 'Umsatzerlöse', 'e'], ['MAT', 'Material', 'a'], ['PERS', 'Personal', 'a'], ['ENER', 'Energie', 'a'], ['LOG', 'Fracht und Lager', 'a'],
  ['FUE', 'Forschung und Entwicklung', 'a'], ['MKT', 'Werbung und Vertrieb', 'a'], ['STO', 'Standorte', 'a'], ['SBA', 'Sonstige Aufwendungen', 'a'],
  ['KAL', 'Übrige Betriebskosten', 'a'], ['SBE', 'Sonstige Erträge', 'e'], ['ebitda', 'Ergebnis vor Abschreibungen (EBITDA)', 's'],
  ['AFA', 'Abschreibungen', 'a'], ['WM', 'Wertminderung Firmenwert', 'a'], ['ebit', 'Betriebsergebnis (EBIT)', 's'], ['FIN_E', 'Zinserträge', 'e'], ['FIN_A', 'Zinsaufwand und Kupons', 'a'],
  ['ebt', 'Ergebnis vor Steuern', 's'], ['STEU', 'Ertragsteuern', 'a'], ['ni', LBL.rep, 't'],
];
// Stufe 4, Spalte „Gebucht“: Abschreibungen, Zinsen und Steuern bucht erst der Quartalsbericht
const AFTER_EBITDA = new Set(['AFA', 'WM', 'ebit', 'FIN_E', 'FIN_A', 'ebt', 'STEU', 'ni']);
const guvCell = (g, k, art, now = false) => {
  if (!g || (now && AFTER_EBITDA.has(k))) return '<td class="num muted">–</td>';
  const v = g[k] ?? 0;
  const shown = art === 'a' ? -v : v;
  return `<td class="num${art === 't' ? ` ${tone(v)}` : ''}">${art === 's' || art === 't' ? `<b>${mio(shown)}</b>` : mio(shown)}</td>`;
};

/** Karte „Gewinn- und Verlustrechnung“: Plan des laufenden Quartals (Stufe 3), letztes Quartal und Vorquartal in € */
export function guvHtml(f) {
  const v = f.acc?.guv;
  if (!v) return '';
  const cols = [];
  const s4 = v.stage4 ? v.s4 : null;
  if (v.plan) cols.push({ head: 'Plan', sub: 'laufendes Quartal', g: v.plan });
  if (s4?.now) cols.push({ head: 'Gebucht', sub: `${s4.days} von ${s4.per} Tagen`, g: s4.now, x: { abw: s4.abw, now: true } });
  if (v.last) cols.push({ head: v.last.label ?? 'Quartal', sub: 'letztes Quartal', g: v.last.g, x: v.last });
  if (v.prev && !s4) cols.push({ head: v.prev.label ?? 'Vorquartal', sub: 'Vorquartal', g: v.prev.g, x: v.prev });   // Stufe 4: Platz für „Gebucht“
  if (!cols.length) return '';
  const rows = GUV.filter(([k, , art]) => art !== 'e' && art !== 'a' ? true : cols.some((c) => Math.round(c.g?.[k] ?? 0) !== 0))
    .map(([k, label, art]) => [k, s4 && k === 'KAL' ? 'Leerkosten (Auslastung unter Plan)' : s4 && k === 'SBA' ? 'Verwaltung und sonstige Aufwendungen' : s4 && k === 'ERL' ? `${LBL.revLed} (Hauptbuch)` : label, art]);
  const abwRow = s4 ? `<tr class="fg-sep"><td>davon laufende Abweichungen vom Plan</td>${cols.map((c) => `<td class="num muted">${c.x && c.x.abw != null ? sMio(c.x.abw) : '–'}</td>`).join('')}</tr>` : '';
  const extra = cols.some((c) => c.x && c.x.adj != null) ? `
    <tr class="fg-sep"><td>davon Einmaleffekte (vor Steuern)</td>${cols.map((c) => `<td class="num muted">${c.x && c.x.once != null ? sMio(c.x.once) : '–'}</td>`).join('')}</tr>
    <tr><td>${LBL.sp} (nach Steuern, berichtet − bereinigt)</td>${cols.map((c) => `<td class="num">${c.x && c.x.adj != null && c.g ? sMio(c.g.ni - c.x.adj) : '–'}</td>`).join('')}</tr>
    <tr><td>${LBL.adj} (Konsens und Bewertung)</td>${cols.map((c) => `<td class="num">${c.x && c.x.adj != null ? mio(c.x.adj) : c.x ? '–' : mio(c.g.ni)}</td>`).join('')}</tr>` : '';
  // Umsatz laut Bericht neben den gebuchten Erlösen (bis zur Umstellung zwei Zahlen, mit Erklärung)
  const qa = (f.quarters ?? []).find((q) => q.label === v.last?.label);
  const revNote = s4 && qa?.revenue != null && v.last?.g ? `<p class="small" id="firmRevNote">${LBL.rev} ${esc(qa.label)}: <b>${mio(qa.revenue * 1e6)}</b> · ${LBL.revLed}: <b>${mio(v.last.g.ERL)}</b>. <span class="muted">Der Quartalsbericht leitet den Umsatz aus Gewinn und üblicher Marge ab – mit ihm rechnen Ranglisten, Firmenstufe und die öffentliche Ansicht. Das Hauptbuch bucht die Erlöse aus Menge und Preis je Linie. Beide Zahlen liegen höchstens 20 % auseinander; weicht die Ableitung stärker ab, gilt für den Bericht die Grenze.</span></p>` : '';
  const eps = v.eps ? `<p class="small">Gewinn je Aktie ${esc(v.eps.label ?? '')}: bereinigt ${esc(String(v.eps.adj.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })))} €, berichtet ${esc(String(v.eps.rep.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })))} €.</p>` : '';
  const ev = v.ev?.length ? `<details class="fb-why"><summary class="small">Entscheidungen im Plan</summary><dl class="fi-cash">${v.ev.map((e) => `<div><dt>${esc(e.what || 'Entscheidung')}${e.cost ? ` (${mio(e.cost)})` : ''}</dt><dd class="num ${tone(e.dNi)}">${sMio(e.dNi)} je Quartal</dd></div>`).join('')}</dl></details>` : '';
  const br = v.br ? `<p class="small muted">Die Überleitung der Note aus der Umstellung schmilzt ab: ${esc(String(v.br.n))} von ${esc(String(v.br.of))} Quartalen.</p>` : '';
  return card('firmGuv', 'Gewinn- und Verlustrechnung', `<div class="fg-wrap"><table class="fg-t"><thead><tr><th></th>${cols.map((c) => `<th class="num">${esc(c.head)}<small class="muted">${esc(c.sub)}</small></th>`).join('')}</tr></thead><tbody>
      ${rows.map(([k, label, art]) => `<tr class="${art === 's' ? 'fg-sum' : art === 't' ? 'fg-tot' : ''}"><td>${esc(label)}</td>${cols.map((c) => guvCell(c.g, k, art, !!c.x?.now)).join('')}</tr>`).join('')}
      ${abwRow}${extra}
    </tbody></table></div>
    ${s4?.lines?.length ? `<h3 class="small">Umsatz nach Linien</h3><dl class="fi-cash fb-lines">${s4.lines.map((l) => `<div><dt>${esc(l.label)}</dt><dd class="num">${mio(l.now)} <small class="muted">von ${mio(l.plan)} im Plan${v.last ? ` · ${esc(v.last.label ?? 'Vorquartal')} ${mio(l.last)}` : ''}</small></dd></div>`).join('')}</dl>` : ''}
    ${revNote}${eps}${ev}${br}
    ${v.stage3 ? '' : '<p class="small muted">Die Gewinnerwartung folgt noch dem alten Modell; die GuV verteilt den Quartalsgewinn auf die Konten.</p>'}
    ${s4 ? '<p class="small muted">Umsatz und Kosten werden jeden Handelstag gebucht (Spalte „Gebucht“); Abschreibungen, Zinsen und Steuern kommen mit dem Quartalsbericht, die Abweichung vom Plan geht dann als Menge ins Stammgeschäft.</p>' : ''}
    ${help(`Die GuV zeigt, wie das Quartalsergebnis entsteht: Umsatz minus Material, Personal, Energie, Logistik und übrige Kosten ergibt das EBITDA; nach Abschreibungen, Zinsen und Steuern bleibt das Quartalsergebnis.${v.stage3 ? ' Der Plan des laufenden Quartals ist die Grundlage der Gewinnerwartung (Konsens): Investitionen in Standorte, Lager, Fuhrpark und Langzeitprojekte senken ihn über die Abschreibungen, Kredite für solche Projekte über die Zinsen. Was der Markt sonst an Erwartung ändert, zeigt sich als Nachfrage.' : ''} Das bereinigte Ergebnis ohne Einmaleffekte (z. B. Krisenkosten, Förderungen, Anlagenabgänge) ist der Quartalsgewinn, an dem Analysten und Bewertung messen; berichtet wird das Ergebnis mit allen Posten und den Steuern – dieselbe Zahl wie im Kopf und in der Gewinnbrücke. Sondereffekte sind der Unterschied zwischen beiden, nach Steuern. Einmaleffekte ändern den Wert der Aktie über die Kasse, nicht über die Gewinnerwartung. ${s4 ? 'Laufende Abweichungen vom Plan (Einkauf, Logistik, Vertrieb, Tarif, Energie zum Tagespreis, Wechselkurse) stehen in ihrer Kostenart und wirken wie Einmaleffekte über die Kasse. Leerkosten entstehen, wenn die Nachfrage so tief fällt, dass die Fixkosten nicht mehr gedeckt sind.' : 'Übrige Betriebskosten sind ein Übergangsposten, bis alle Kosten einzeln in Euro geführt werden.'}`)}`, { cls: 'fb-card' });
}

const de = (x, d = 0) => Number(x ?? 0).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
const eur = (x) => `${de(x, Math.abs(x) < 100 ? 2 : 0)} €`;
const ACC_LBL = { PERS: 'Personal', ENER: 'Energie', MAT: 'Material', LOG: 'Fracht', FUE: 'Forschung', MKT: 'Werbung und Vertrieb', STO: 'Standorte', SBA: 'Verwaltung', FIN_A: 'Zinsen' };

/** Abschnitt Stufe 4b: Vorräte aus Einkauf und Verbrauch, Preis und Menge, Anlaufkurve, Lieferungen an Partner */
function b4Html(b) {
  const v = b.inv ?? {};
  const hist = (v.hist ?? []).map((h) => `<p class="small"><b>${esc(h.label ?? '')}</b>: eingekauft ${mio(h.in)} · verbraucht ${mio(h.out)} · Bestand ${mio(h.stock)} (Ziel ${mio(h.T)})</p>`).join('');
  return `<h3 class="small">Vorräte</h3>
    <dl class="fi-cash">
      <div><dt>Bestand heute</dt><dd class="num">${mio(v.stock ?? 0)}</dd></div>
      <div><dt>Zielbestand${v.mode === 'tage' ? ' (Lagertage)' : ''}</dt><dd class="num">${mio(v.T ?? 0)}</dd></div>
      <div><dt>Eingekauft in diesem Quartal</dt><dd class="num">${mio(v.in ?? 0)}</dd></div>
      <div><dt>Verbraucht in diesem Quartal</dt><dd class="num">${mio(v.out ?? 0)}</dd></div>
      ${v.days != null ? `<div><dt>Reichweite</dt><dd class="num">${de(v.days, 1)} Tage</dd></div>` : ''}
    </dl>
    ${hist ? `<details class="fb-anl"><summary class="small">Vorräte der letzten Quartale</summary>${hist}</details>` : ''}
    <h3 class="small">Preis und Menge im Stammgeschäft</h3>
    <p class="small">Stückpreis ${de(b.px * 100)} % des Bezugspreises · Auslastung ${de(b.util * 100)} % (höchstens ${de(b.dMax * 100)} % des Plans)</p>
    ${b.ramp?.e ? `<p class="small">Erweiterungen im Anlauf: ${mio(b.ramp.e)} der neuen Kosten je Quartal sind noch nicht durch zusätzliche Menge gedeckt, voll wirksam in höchstens ${de(b.ramp.n)} ${b.ramp.n === 1 ? 'Quartal' : 'Quartalen'}.</p>` : ''}
    ${b.b2b ? `<p class="small">Lieferungen an Partnerfirmen: ${mio(b.b2b)} je Quartal (eigene Umsatzlinie).</p>` : ''}
    <p class="small muted">Was der Markt an Erwartung ändert, wirkt zur Hälfte über den Preis und zur Hälfte über die Menge; die Menge ist durch die Kapazität begrenzt. Preise und Stückkosten steigen mit dem Kostenindex. Vorräte entstehen aus echtem Einkauf und Verbrauch: Der Einkauf füllt das Lager zum Ziel hin auf, die Produktion verbraucht es.</p>`;
}

/** Karte „Euro-Treiber“ (Buchhaltung Stufe 4): Linien mit Absatz und Stückpreis, Kosten je Einheit, Fixkosten in Euro */
export function driversHtml(f) {
  const d = f.acc?.drivers;
  if (!d) return '';
  const line = (l) => `<div class="fb-drv-l"><b>${esc(l.name)}</b>
    <p class="small">${de(l.Q)} Einheiten zu ${eur(l.P)} = ${mio(l.U)} je Quartal</p>
    <p class="small muted">je Einheit: Material ${eur(l.kmat)} · Energie ${eur(l.ken)} · Fracht ${eur(l.klog)} · Lohn ${eur(l.kpers)}</p>
    <p class="small">Deckungsbeitrag <span class="${tone(l.cm)}">${mio(l.cm)}</span></p></div>`;
  const fixRows = [
    ...(d.pers.keys ? [['Führungskräfte', d.pers.keys]] : []),
    ...d.lev.map((x) => [x.label ?? ACC_LBL[x.acc] ?? x.k, x.v]),
    ...(d.fix.STO ? [['Standorte', d.fix.STO]] : []), ...(d.fix.MKT ? [['Werbung und Vertrieb', d.fix.MKT]] : []), ...(d.fix.FUE ? [['Forschung und Entwicklung', d.fix.FUE]] : []),
    ...(d.fix.SBA ? [['Verwaltung und sonstige Aufwendungen', d.fix.SBA]] : []), ...(d.fix.KAL ? [['Leerkosten (Auslastung unter Plan)', d.fix.KAL]] : []),
  ];
  const bill = d.bill?.length ? `<p class="small muted">Material nach Stückliste: ${d.bill.map((b) => `${esc(b.label)} ${de(b.sh * 100)} %`).join(' · ')}</p>` : '';
  const en = d.energy.cost || d.energy.usd ? `<p class="small muted">Energie zum Tagespreis in diesem Quartal bisher: Mehrkosten ${mio(d.energy.cost)}${d.energy.usd ? `, Dollar ${sMio(d.energy.usd)}` : ''} (laufende Abweichung).</p>` : '';
  return card('firmTreiber', 'Euro-Treiber <span class="muted small">Plan des laufenden Quartals</span>', `<div class="fb-drv">${d.lines.map(line).join('')}</div>
    ${bill}
    <h3 class="small">Personal</h3>
    <p class="small">${de(d.pers.N)} Beschäftigte im Stammgeschäft und in den Produkten, Lohn je Einheit zusammen ${mio(d.pers.var)} je Quartal${d.pers.wage ? ` (Jahreslohn etwa ${de(d.pers.wage)} €)` : ''}.</p>
    <h3 class="small">Fixkosten je Quartal</h3>
    <dl class="fi-cash">${fixRows.map(([l, v]) => `<div><dt>${esc(l)}</dt><dd class="num">${sMio(-v)}</dd></div>`).join('')}</dl>
    ${en}
    ${d.b4 ? b4Html(d.b4) : `<p class="small muted">Nachfrage im Stammgeschäft ${de(d.d * 100)} % des Plans zu Beginn, Kostenindex ${de(d.idx, 3)} (steigt mit der Inflation).</p>`}
    ${help('Umsatz und Kosten sind Treiber in Euro: Jede Linie verkauft eine Menge zu einem Stückpreis; Material, Energie, Fracht und Lohn fallen je Einheit an, die Produkte bringen ihre Stückrechnung aus der Lieferkette mit. Entscheidungen landen in ihrer Kostenart: Werbung, Standorte, Forschung, Ausrichtung und Führungskräfte als Fixkosten, Lohnrunden im Lohn je Einheit, Marke und Projekte in der Menge. Was der Markt an Erwartung ändert, zeigt sich als Nachfrage im Stammgeschäft. Jeder Handelstag bucht seinen Anteil, der Quartalsbericht rechnet ab.')}`, { cls: 'fb-card' });
}

/** Karte „Bilanz“: Aktiva und Passiva des Hauptbuchs mit Vorquartal */
export function bilanzHtml(f) {
  const a = f.acc;
  if (!a) return '';
  const br = a.br && (a.br.cash || a.br.debt) ? `<p class="small muted">Seit der Umstellung auf die echte Bilanz rechnet die Ratingagentur mit einer Überleitung: Kasse ${sMio(a.br.cash)}, Schulden ${sMio(a.br.debt)} gegenüber dem alten Modell – so haben Kurs und Note beim Umstellen nicht gesprungen; nur spätere Änderungen wirken.</p>` : '';
  return card('firmBilanz', `Bilanz${a.label ? ` <span class="muted small">Vorquartal ${esc(a.label)}</span>` : ''}`, `<div class="fb-bal">
      ${sideHtml('Aktiva', a.aktiva, a.sum.aktiva, a.sum.prevAktiva)}
      ${sideHtml('Passiva', a.passiva, a.sum.passiva, a.sum.prevPassiva)}
    </div>
    ${a.ledger ? '' : '<p class="small muted">Die Bilanz läuft noch im Schatten: Maßgeblich für Note und Kurs ist bis zur Umstellung das alte Modell.</p>'}
    ${br}
    ${magHtml(a.mag)}
    ${wmHtml(a.wm)}
    ${a.anl?.length ? `<details class="fb-anl"><summary class="small">Anlagenspiegel (größte Posten)</summary><table class="firm-t"><thead><tr><th>Anlage</th><th class="num">Buchwert</th><th class="num">Restdauer</th></tr></thead><tbody>${a.anl.map((x) => `<tr><td>${esc(x.what)}${x.wm ? `<small class="muted block">nach Wertminderung um ${mio(x.wm)}</small>` : ''}</td><td class="num">${mio(x.book)}</td><td class="num">${x.keep ? 'keine planmäßige Abschreibung, jährlicher Werthaltigkeitstest' : `${esc(String(x.left))} von ${esc(String(x.life))} Quartalen`}</td></tr>`).join('')}</tbody></table></details>` : ''}
    ${help('Aktiva zeigen, was die Firma besitzt (Anlagen, Vorräte, Forderungen, Kasse), Passiva, woher das Geld kommt (Eigenkapital, Kredite, Anleihen, Lieferanten). Beide Seiten sind immer gleich groß. Investitionen in Standorte, Lager, Fuhrpark und Langzeitprojekte stehen als Anlagen in der Bilanz und werden über ihre Nutzungsdauer abgeschrieben; der Hebel „Verschuldung“ nimmt echte Kredite auf, die der Autopilot investiert oder als Kasse hält.')}`, { cls: 'fb-card' });
}

// Paket 7: Werthaltigkeitstest des Geschäfts- oder Firmenwerts aus der Übernahme
const WM_WHY = { jahr: 'zum Jahresabschluss', verluste: 'nach Verlustquartalen in Folge', wert: 'nach einem starken Rückgang des Werts', folge: 'Nachprüfung zum Folgeabschluss' };
function wmHtml(w) {
  if (!w) return '';
  const t = w.last;
  // Paket 9: erzielbarer Betrag mit Nutzungswert (t.viu); ältere Tests ohne
  const rec = t ? Math.max(t.fv, t.avg, t.viu ?? 0) : 0;
  const parts = t ? [['Wert der Firma', t.fv], [`Mittel der letzten ${de(w.n)} Abschlüsse`, t.avg], ...(Number.isFinite(t.viu) && t.viu > 0 ? [['Nutzungswert', t.viu]] : [])] : [];
  const last = t ? `<p class="small">Letzter Test ${esc(t.label ?? '')} (${esc(WM_WHY[t.why] ?? 'außer der Reihe')}): erzielbarer Betrag ${mio(rec)} gegen Buchwert des Eigenkapitals ${mio(t.book)} – ${t.wm > 0 ? `<span class="down">Wertminderung ${mio(t.wm)}</span>` : t.hold ? '<span class="warn">Lücke erstmals festgestellt, wird zum nächsten Quartalsabschluss nachgeprüft</span>' : '<span class="up">werthaltig, keine Abschreibung</span>'}.</p>
    <dl class="fi-cash">${parts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="num">${mio(v)}</dd></div>`).join('')}<div class="tot"><dt>Buchwert des Eigenkapitals</dt><dd class="num">${mio(t.book)}</dd></div></dl>` : '<p class="small muted">Der erste Test steht zum Jahresabschluss (viertes Quartal) an.</p>';
  const hist = (w.hist ?? []).map((h) => `<li>${esc(h.label ?? `Tag ${de(h.day)}`)}: ${mio(h.x)} (${esc(WM_WHY[h.why] ?? '')})</li>`).join('');
  return `<details class="fb-anl" id="firmWm"><summary class="small">Werthaltigkeitstest Firmenwert${w.sum > 0 ? ` <span class="down">Wertminderung bisher ${mio(w.sum)}</span>` : ''}</summary>
    <dl class="fi-cash"><div><dt>Geschäfts- oder Firmenwert heute</dt><dd class="num">${mio(w.gw)}</dd></div>${w.sum > 0 ? `<div><dt>Wertminderungen bisher</dt><dd class="num down">${sMio(-w.sum)}</dd></div>` : ''}</dl>
    ${last}${hist ? `<ul class="small firm-dec">${hist}</ul>` : ''}
    ${w.soft ? `<div class="fb-soft" id="firmWmSoft"><dl class="fi-cash"><div><dt>Buchwert des Eigenkapitals heute</dt><dd class="num">${mio(w.soft.book)}</dd></div><div><dt>noch nicht verteilte Wertminderung</dt><dd class="num">${sMio(w.soft.add)}</dd></div><div class="tot"><dt>Buchwert für den Anteilswert</dt><dd class="num">${mio(w.soft.value)}</dd></div></dl><p class="small muted">${esc(softNote(w.soft))}</p></div>` : ''}
    <p class="small muted">Der Firmenwert aus der Übernahme wird nicht planmäßig abgeschrieben. Einmal im Geschäftsjahr (und außer der Reihe nach ${de(w.lossQ)} Verlustquartalen in Folge oder wenn der Wert der Firma um ${de(w.drop * 100)} % fällt) wird geprüft, ob er noch werthaltig ist: Der Buchwert des Eigenkapitals wird mit dem erzielbaren Betrag verglichen, dem höchsten aus dem Wert der Firma heute, dem Mittel der letzten ${de(w.n)} Quartalsabschlüsse und dem Nutzungswert${w.viu ? ` (Barwert der erwarteten Gewinne über ${de(w.viu.years)} Jahre und danach zum üblichen KGV der Branche, ohne den Aufschlag der eigenen Prognose, gekürzt, wenn die letzten Berichte die Erwartung um mehr als ${de(w.viu.real * 100)} % verfehlt haben, und höchstens das ${de(w.viu.mkt, 1)}-Fache des Werts der Firma heute)` : ''}. Liegt der erzielbare Betrag um mehr als ${de(w.mat * 100)} % darunter, wird der Firmenwert um die Lücke außerplanmäßig abgeschrieben${(w.keep ?? 1) > 1 ? ' – zum Jahresabschluss erst, wenn die Lücke schon zum vorigen Quartalsabschluss bestand (sonst wird sie zum nächsten Abschluss nachgeprüft); nach Verlustquartalen oder einem Einbruch des Werts sofort' : ''}. Die Wertminderung kostet kein Geld, mindert keine Steuern und steht nur im berichteten Ergebnis; eine spätere Zuschreibung gibt es nicht.${w.listed ? '' : ` Vor dem Börsengang geht sie über ${de(w.softQ ?? 8)} Quartalsabschlüsse verteilt in den Anteilswert der Inhaber ein.`}</p></details>`;
}

// Paket 6: Größenordnungen der Bilanz gegen das übliche Band der Branche
const BAND_TXT = { unter: 'unter dem Üblichen', im: 'wie die Branche', ueber: 'über dem Üblichen' };
const pct1 = (x) => `${de(x * 100, 1)} %`;
function magHtml(m) {
  if (!m?.rows?.length) return '';
  const rows = m.rows.filter((r) => r.v != null).map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${pct1(r.v)}</td><td class="num muted">${r.lo == null ? '–' : `${de(r.lo * 100)} bis ${de(r.hi * 100)} %`}</td><td>${r.band ? `<span class="${r.band === 'im' ? 'up' : 'warn'}">${esc(BAND_TXT[r.band])}</span>` : ''}</td></tr>`).join('');
  return `<details class="fb-anl"><summary class="small">Größenordnungen gegen die Branche</summary><table class="firm-t"><thead><tr><th>Kennzahl</th><th class="num">ihr</th><th class="num">üblich</th><th></th></tr></thead><tbody>${rows}
    ${m.cashDays != null ? `<tr><td>Kasse in Tagen der Kosten</td><td class="num">${de(m.cashDays)}</td><td class="num muted">mindestens ${de(m.cashMin)}</td><td></td></tr>` : ''}</tbody></table>
    <p class="small muted">${m.from ? `Aus den letzten ${de(m.from)} Quartalsberichten, aufs Jahr gerechnet.` : 'Aus dem Plan, bis der erste Quartalsbericht vorliegt.'} Je Umsatz eines Jahres. Die Eigenkapitalquote liegt oft darüber: Das Eigenkapital folgt dem Wert der Firma, Kredite nimmt sie nur nach dem Hebel „Verschuldung“ auf.</p></details>`;
}

function flowRows(x) {
  const sum = x.lfd + x.inv + x.fin;
  return `<dl class="fi-cash"><div class="tot"><dt>Kasse zu Beginn</dt><dd class="num">${mio(x.from)}</dd></div>
    ${['lfd', 'inv', 'fin'].map((k) => `<div><dt>${CF_LBL[k]}</dt><dd class="num ${tone(x[k])}">${sMio(x[k])}</dd></div>`).join('')}
    <div class="tot"><dt>Kasse am Ende</dt><dd class="num">${mio(x.to)}</dd></div></dl>
    ${Math.abs(x.from + sum - x.to) > 1 ? '<p class="small down">Kapitalfluss und Kasse weichen ab.</p>' : ''}`;
}

/** Karte „Kapitalfluss“: laufendes Quartal bis heute und das letzte abgeschlossene Quartal je Ursache */
export function kapitalflussHtml(f) {
  const a = f.acc;
  if (!a?.kf) return '';
  const last = a.kf.last;
  return card('firmKapitalfluss', 'Kapitalfluss', `<div class="fb-flow">
      <div><h3 class="small">Laufendes Quartal bis heute</h3>${flowRows(a.kf.now)}</div>
      ${last ? `<div><h3 class="small">Quartal ${esc(last.label ?? '')}</h3>${flowRows(last)}
        ${last.rows?.length ? `<details class="fb-why"><summary class="small">nach Ursache</summary><dl class="fi-cash">${last.rows.map((r) => `<div><dt>${esc(r.label ?? WHY_LBL[r.k] ?? 'Sonstiges')}</dt><dd class="num ${tone(r.v)}">${sMio(r.v)}</dd></div>`).join('')}</dl></details>` : ''}</div>` : ''}
    </div>
    ${help('Laufende Geschäftstätigkeit: Umsatz minus bezahlte Kosten, Zinsen, Steuern und Veränderung der Bestände. Investitionen: Anlagen gekauft oder verkauft. Finanzierung: Kredite, Anleihen, Einlagen, Dividenden und Rückkäufe. Zusammen ergeben sie genau die Veränderung der Kasse. Abschreibungen mindern den Gewinn, kosten aber kein Geld.')}`, { cls: 'fb-card' });
}

const LIQ_TXT = { ok: 'gesichert', knapp: 'knapp', luecke: 'Kreditlinie überzogen' };
const LIQ_CLS = { ok: 'up', knapp: 'warn', luecke: 'down' };
const days = (n) => `${de(n)} Handelstag${n === 1 ? '' : 'e'}`;
const daysD = (n) => `${de(n)} Handelstag${n === 1 ? '' : 'en'}`;   // Dativ: „von 12 Handelstagen“
/** Paket 6: Warnung „Dividende aus Kreditlinie“ (erklärte Dividende über der Kasse oberhalb der Mindestkasse, oder zuletzt so gezahlt) */
function divWarn(p) {
  if (p?.div?.rcf > 0) return `<p class="note small warn"><b>Dividende aus Kreditlinie:</b> Die erklärte Dividende von ${mio(p.div.due)} übersteigt die Kasse über der Mindestkasse; etwa ${mio(p.div.rcf)} davon zahlt die Kreditlinie. Eine niedrigere Ausschüttung schont die Liquidität.</p>`;
  if (p?.divRcf?.rcf > 0) return `<p class="note small warn"><b>Dividende aus Kreditlinie:</b> Von der zuletzt gezahlten Dividende (${mio(p.divRcf.div)}) trug die Kreditlinie etwa ${mio(p.divRcf.rcf)}.</p>`;
  return '';
}
/** Karte „Liquidität“ (Stufe 5): Reserve, Kreditlinie, Zahlungsziele, Investition nach Kapazität, Fall mit Frist */
export function liqHtml(f) {
  const l = f.acc?.liq;
  if (!l) return '';
  const c = l.case;
  const opts = c ? `<div class="firm-opts">${c.options.map((o) => `<button type="button" class="firm-opt" data-act="firmLiqOpt" data-opt="${esc(o.id)}" data-label="${esc(o.label)}"${o.off || !f.isFounder ? ' disabled' : ''}>
      <b>${esc(o.label)}</b><span>${esc(o.text)}</span><small>${o.off ? esc(o.off) : o.cost ? `Kosten etwa ${mio(o.cost)}` : 'ohne Barkosten'}</small></button>`).join('')}</div>` : '';
  const hist = (l.hist ?? []).map((h) => `<p class="small"><b>${esc(h.label ?? '')}</b>: Bedarf ${mio(h.need)} · Erweiterung geplant ${mio(h.exp ?? 0)} · investiert ${mio(h.inv)} · Zahlungsziel Kundschaft ${de(h.dso)} Tage, Lieferanten ${de(h.dpo)} Tage</p>`).join('');
  return card('firmLiquiditaet', `Liquidität <span class="badge-s ${c ? 'halt' : ''}">${esc(LIQ_TXT[l.state] ?? l.state)}</span>`, `
    ${c ? `<p role="alert"><b>Zahlungsunfähigkeit droht:</b> Die Kreditlinie ist um ${mio(l.gap)} überzogen. Die Bank duldet das bis Handelstag ${de(c.due)} (noch ${days(Math.max(0, c.left))}) gegen ${de(l.pen * 100)} % Überziehungszins${c.ext ? '; die Frist wurde schon einmal verlängert' : `; ist die Lücke zur Frist mindestens halbiert, verlängert sie einmal um ${days(l.ext)}`}. Ohne Abhilfe prüft sie zur Frist die Umschuldung, sonst verkauft sie Anlagen; reicht beides nicht, ist die Firma zahlungsunfähig.</p>${opts}${f.isFounder ? '' : '<p class="note small">Entscheiden kann nur der Gründer.</p>'}` : ''}
    ${divWarn(l.p6)}
    <dl class="fi-cash">
      <div><dt>Kasse</dt><dd class="num">${mio(l.cash)}</dd></div>
      <div><dt>Kreditlinie gezogen</dt><dd class="num">${mio(l.rcf)} <small class="muted">von ${mio(l.max)}</small></dd></div>
      <div class="tot"><dt>Reserve <small class="muted">Kasse und freie Linie</small></dt><dd class="num ${LIQ_CLS[l.state] ?? ''}">${mio(l.reserve)}</dd></div>
      ${l.p6 ? `<div><dt>Mindestkasse <small class="muted">${l.p6.minDays != null ? `Kosten von ${de(l.p6.minDays)} Kalendertagen, ` : ''}übliche Größe der Branche</small></dt><dd class="num ${l.cash + 1 < l.p6.minCash ? 'warn' : ''}">${mio(l.p6.minCash)}</dd></div>` : ''}
      ${l.p6?.res > 0 ? `<div><dt>Reserve aus dem Börsengang <small class="muted">bleibt Kasse</small></dt><dd class="num">${mio(l.p6.res)}</dd></div>` : ''}
      ${l.days != null ? `<div><dt>Reicht für die Kosten von</dt><dd class="num">etwa ${daysD(Math.max(0, l.days))}</dd></div>` : ''}
      <div><dt>Forderungen an Kundschaft</dt><dd class="num">${mio(l.ford)} <small class="muted">${de(l.dso)} Tage Umsatz</small></dd></div>
      <div><dt>Verbindlichkeiten bei Lieferanten</dt><dd class="num">${mio(l.lul)} <small class="muted">${de(l.dpo)} Tage Einkauf</small></dd></div>
      <div><dt>Zahlungseingang / Zahlungen in diesem Quartal</dt><dd class="num">${mio(l.coll)} / ${mio(l.pay)}</dd></div>
    </dl>
    <h3 class="small">Wachstum aus Investitionen</h3>
    <p class="small">${l.inv ? `Letzter Abschluss: Bedarf ${mio(l.inv.need)} (Anlagen wachsen mit der Firma), Erweiterung geplant ${mio(l.inv.exp ?? 0)}, Spielraum bis zum Ziel der Nettoschulden ${mio(l.inv.room)}, investiert ${mio(l.inv.inv)}${l.inv.loan ? `, davon über Investitionskredit ${mio(l.inv.loan)}` : ''}.${l.inv.weak ? ' Die Bank finanziert zurzeit keine weitere Erweiterung: Die Note läge danach unter BB−.' : ''}` : 'Bedarf und Investition stehen nach dem nächsten Quartalsbericht hier.'} Erweiterungskapital ${mio(l.xs ?? 0)}${l.k != null ? ` (${de(l.k, 1)}-faches EBITDA eines Jahres)` : ''}${l.xsD != null ? `, davon von Nettoschulden getragen ${mio(l.xsD)}${l.kD != null ? ` (${de(l.kD, 1)}-faches)` : ''}` : ''}. Wachstumsbeitrag ${de(l.gI * 100, 2)} % je Jahr${l.debtBoost ? ` (beim gewählten Hebel höchstens ${de(l.debtBoost * 100, 2)} %)` : ''}.</p>
    ${hist ? `<details class="fb-anl"><summary class="small">Letzte Quartale</summary>${hist}</details>` : ''}
    ${l.log?.length ? `<ul class="small firm-dec">${l.log.slice(0, 4).map((x) => `<li>Tag ${de(x.day)}: ${esc(x.what)}</li>`).join('')}</ul>` : ''}
    ${help(`Umsatz wird zur Forderung, bis die Kundschaft zahlt; Einkäufe werden zur Verbindlichkeit, bis die Firma ihre Lieferanten bezahlt. Die Kasse bewegt sich darum jeden Handelstag mit den Zahlungen, nicht mit dem Gewinn. Fehlt Geld, zieht die Firma ihre Kreditlinie. Reicht die Linie nicht, ist sie überzogen: Dann droht die Zahlungsunfähigkeit, auch wenn die Firma Gewinn macht. Es gibt eine Warnung, wenn die Reserve nur noch die Kosten von etwa ${daysD(l.warnDays)} deckt, und bei einer Überziehung eine Frist von ${de(l.grace)} Handelstagen mit Überziehungszins. Antworten: umschulden (die Bank macht aus der Überziehung einen Laufzeitkredit, wenn Verschuldung und Note es erlauben), Anlagen verkaufen (mit Abschlag, kostet Kapazität), an der Börse eine Kapitalerhöhung, vor der Börse Geld nachschießen. Der Hebel „Verschuldung“ setzt das Ziel der Nettoschulden (ein Vielfaches des EBITDA) und damit den Rahmen für Erweiterungen und Zukäufe. Eine Erweiterung bezahlt zuerst die freie Kasse, den Rest ein Investitionskredit (die Zinsen stehen im Plan); freie Kasse tilgt Investitionskredite. Die Bank finanziert höchstens bis zum 3,5-fachen EBITDA und nur, solange die Note danach nicht schlechter als BB− ist – darunter drohten ihre Kreditauflagen. Anlagen, die mit der Firma wachsen müssen, bezahlt die Kasse. Wachstum bringen nur Erweiterungen, die gebaut sind und von Nettoschulden getragen werden: Was einbehaltener Gewinn bezahlt, wirkt schon über die Dividende (weniger Ausschüttung, mehr Wachstum). Gebaute Erweiterungen verlieren langsam an Wirkung und wollen erneuert werden.`)}`, { cls: 'fb-card' });
}

/** Karten untereinander: Liquidität (Stufe 5), GuV, Euro-Treiber, Bilanz in voller Breite, Kapitalfluss (leer ohne Hauptbuch) */
export function accHtml(f) {
  if (!f?.acc) return '';
  return `${liqHtml(f)}${guvHtml(f)}${driversHtml(f)}${bilanzHtml(f)}${kapitalflussHtml(f)}`;
}
