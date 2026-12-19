// Meine Firma, Reiter „Geld“: Gewinn- und Verlustrechnung (Plan des laufenden Quartals, letztes Quartal und Vorquartal),
// Bilanz (Aktiva und Passiva mit Vorquartal) und Kapitalfluss (laufende Geschäftstätigkeit, Investitionen, Finanzierung)
// aus dem Hauptbuch der Firma (Server: src/firmacc.js view, docs/FIRMA-BUCHHALTUNG.md).
// Nur Darstellung; alle Beträge in Firmen-€.
import { esc } from './util.js';
import { mio, sMio, card, help } from './firmfmt.js';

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
    ${rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${mio(r.now)} ${delta(r.now, r.prev)}</td><td class="num muted">${r.prev == null ? '–' : mio(r.prev)}</td></tr>`).join('')}
    <tr class="fb-total"><td><b>Summe</b></td><td class="num"><b>${mio(total)}</b></td><td class="num muted">${prevTotal == null ? '–' : mio(prevTotal)}</td></tr>
  </tbody></table>`;
}

// Zeilen der GuV: [Schlüssel, Bezeichnung, Art] – Art 'e' Ertrag, 'a' Aufwand (mit Minus angezeigt), 's' Zwischensumme,
// 't' Ergebnis. Zeilen ohne Betrag in allen Spalten entfallen.
const GUV = [
  ['ERL', 'Umsatzerlöse', 'e'], ['MAT', 'Material', 'a'], ['PERS', 'Personal', 'a'], ['ENER', 'Energie', 'a'], ['LOG', 'Fracht und Lager', 'a'],
  ['FUE', 'Forschung und Entwicklung', 'a'], ['MKT', 'Werbung und Vertrieb', 'a'], ['STO', 'Standorte', 'a'], ['SBA', 'Sonstige Aufwendungen', 'a'],
  ['KAL', 'Übrige Betriebskosten', 'a'], ['SBE', 'Sonstige Erträge', 'e'], ['ebitda', 'Ergebnis vor Abschreibungen (EBITDA)', 's'],
  ['AFA', 'Abschreibungen', 'a'], ['ebit', 'Betriebsergebnis (EBIT)', 's'], ['FIN_E', 'Zinserträge', 'e'], ['FIN_A', 'Zinsaufwand und Kupons', 'a'],
  ['ebt', 'Ergebnis vor Steuern', 's'], ['STEU', 'Ertragsteuern', 'a'], ['ni', 'Quartalsergebnis', 't'],
];
const guvCell = (g, k, art) => {
  if (!g) return '<td class="num muted">–</td>';
  const v = g[k] ?? 0;
  const shown = art === 'a' ? -v : v;
  return `<td class="num${art === 't' ? ` ${tone(v)}` : ''}">${art === 's' || art === 't' ? `<b>${mio(shown)}</b>` : mio(shown)}</td>`;
};

/** Karte „Gewinn- und Verlustrechnung“: Plan des laufenden Quartals (Stufe 3), letztes Quartal und Vorquartal in € */
export function guvHtml(f) {
  const v = f.acc?.guv;
  if (!v) return '';
  const cols = [];
  if (v.plan) cols.push({ head: 'Plan', sub: 'laufendes Quartal', g: v.plan });
  if (v.last) cols.push({ head: v.last.label ?? 'Quartal', sub: 'letztes Quartal', g: v.last.g, x: v.last });
  if (v.prev) cols.push({ head: v.prev.label ?? 'Vorquartal', sub: 'Vorquartal', g: v.prev.g, x: v.prev });
  if (!cols.length) return '';
  const rows = GUV.filter(([k, , art]) => art !== 'e' && art !== 'a' ? true : cols.some((c) => Math.round(c.g?.[k] ?? 0) !== 0));
  const extra = cols.some((c) => c.x && c.x.adj != null) ? `
    <tr class="fg-sep"><td>davon Einmaleffekte (vor Steuern)</td>${cols.map((c) => `<td class="num muted">${c.x && c.x.once != null ? sMio(c.x.once) : '–'}</td>`).join('')}</tr>
    <tr><td>Bereinigtes Ergebnis (Konsens und Bewertung)</td>${cols.map((c) => `<td class="num">${c.x && c.x.adj != null ? mio(c.x.adj) : c.x ? '–' : mio(c.g.ni)}</td>`).join('')}</tr>` : '';
  const eps = v.eps ? `<p class="small">Gewinn je Aktie ${esc(v.eps.label ?? '')}: bereinigt ${esc(String(v.eps.adj.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })))} €, berichtet ${esc(String(v.eps.rep.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })))} €.</p>` : '';
  const ev = v.ev?.length ? `<details class="fb-why"><summary class="small">Entscheidungen im Plan</summary><dl class="fi-cash">${v.ev.map((e) => `<div><dt>${esc(e.what || 'Entscheidung')}${e.cost ? ` (${mio(e.cost)})` : ''}</dt><dd class="num ${tone(e.dNi)}">${sMio(e.dNi)} je Quartal</dd></div>`).join('')}</dl></details>` : '';
  const br = v.br ? `<p class="small muted">Die Überleitung der Note aus der Umstellung schmilzt ab: ${esc(String(v.br.n))} von ${esc(String(v.br.of))} Quartalen.</p>` : '';
  return card('firmGuv', 'Gewinn- und Verlustrechnung', `<div class="fg-wrap"><table class="fg-t"><thead><tr><th></th>${cols.map((c) => `<th class="num">${esc(c.head)}<small class="muted">${esc(c.sub)}</small></th>`).join('')}</tr></thead><tbody>
      ${rows.map(([k, label, art]) => `<tr class="${art === 's' ? 'fg-sum' : art === 't' ? 'fg-tot' : ''}"><td>${esc(label)}</td>${cols.map((c) => guvCell(c.g, k, art)).join('')}</tr>`).join('')}
      ${extra}
    </tbody></table></div>
    ${eps}${ev}${br}
    ${v.stage3 ? '' : '<p class="small muted">Die Gewinnerwartung folgt noch dem alten Modell; die GuV verteilt den Quartalsgewinn auf die Konten.</p>'}
    ${help(`Die GuV zeigt, wie das Quartalsergebnis entsteht: Umsatz minus Material, Personal, Energie, Logistik und übrige Kosten ergibt das EBITDA; nach Abschreibungen, Zinsen und Steuern bleibt das Quartalsergebnis.${v.stage3 ? ' Der Plan des laufenden Quartals ist die Grundlage der Gewinnerwartung (Konsens): Investitionen in Standorte, Lager, Fuhrpark und Langzeitprojekte senken ihn über die Abschreibungen, Kredite für solche Projekte über die Zinsen. Was der Markt sonst an Erwartung ändert, zeigt sich als Nachfrage.' : ''} Das bereinigte Ergebnis ohne Einmaleffekte (z. B. Krisenkosten, Förderungen, Anlagenabgänge) ist der Quartalsgewinn, an dem Analysten und Bewertung messen; berichtet wird das Ergebnis mit allen Posten und den Steuern. Einmaleffekte ändern den Wert der Aktie über die Kasse, nicht über die Gewinnerwartung. Übrige Betriebskosten sind ein Übergangsposten, bis alle Kosten einzeln in Euro geführt werden.`)}`, { cls: 'fb-card' });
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
    ${a.anl?.length ? `<details class="fb-anl"><summary class="small">Anlagenspiegel (größte Posten)</summary><table class="firm-t"><thead><tr><th>Anlage</th><th class="num">Buchwert</th><th class="num">Restdauer</th></tr></thead><tbody>${a.anl.map((x) => `<tr><td>${esc(x.what)}</td><td class="num">${mio(x.book)}</td><td class="num">${esc(String(x.left))} von ${esc(String(x.life))} Quartalen</td></tr>`).join('')}</tbody></table></details>` : ''}
    ${help('Aktiva zeigen, was die Firma besitzt (Anlagen, Vorräte, Forderungen, Kasse), Passiva, woher das Geld kommt (Eigenkapital, Kredite, Anleihen, Lieferanten). Beide Seiten sind immer gleich groß. Investitionen in Standorte, Lager, Fuhrpark und Langzeitprojekte stehen als Anlagen in der Bilanz und werden über ihre Nutzungsdauer abgeschrieben; der Hebel „Verschuldung“ nimmt echte Kredite auf, die der Autopilot investiert oder als Kasse hält.')}`, { cls: 'fb-card' });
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

/** Karten untereinander: GuV, Bilanz in voller Breite, Kapitalfluss (leer ohne Hauptbuch) */
export function accHtml(f) {
  if (!f?.acc) return '';
  return `${guvHtml(f)}${bilanzHtml(f)}${kapitalflussHtml(f)}`;
}
