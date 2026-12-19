// Meine Firma, Reiter „Geld“: Bilanz (Aktiva und Passiva mit Vorquartal) und Kapitalfluss (laufende Geschäftstätigkeit,
// Investitionen, Finanzierung) aus dem Hauptbuch der Firma (Server: src/firmacc.js view, docs/FIRMA-BUCHHALTUNG.md).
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

/** beide Karten untereinander, die Bilanz in voller Breite (leer ohne Hauptbuch) */
export function accHtml(f) {
  if (!f?.acc) return '';
  return `${bilanzHtml(f)}${kapitalflussHtml(f)}`;
}
