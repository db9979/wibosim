// Lesehilfe „Zwischen den Zeilen“ zu den Mitteilungen der Computerfirmen (firmpress.js): kurze, feste Hinweise, wie man
// eine Mitteilung liest – Ad-hoc gegen Pressemitteilung, was der Ton über Lage und Vorstand verrät und was beschönigende
// Wendungen im Klartext heißen. Rein aus Stufe, Art, Ton und dem Wortlaut (kein Sprachmodell, kein Zufall, keine
// verborgenen Werte: der Ton folgt ohnehin öffentlich aus Lage und Stil, siehe toneOf). Nur eine Lernhilfe.
// Wer sie sieht, entscheidet der Client (Einsteiger-Stufen oder Wahl unter Profil & Einstellungen, notifycore.js aidOn).

/** Beschönigende Wendungen → Klartext (Reihenfolge = Vorrang; höchstens zwei je Mitteilung) */
export const PHRASES = [
  [/passt (?:die|ihre) Prognose an|angepasste Prognose/i, '„Passt die Prognose an“ heißt hier: Die Firma senkt ihre Prognose – sie erwartet weniger Gewinn als bisher.'],
  [/Klarheit in der Bilanz/i, '„Schafft Klarheit in der Bilanz“ heißt: Sonderbelastungen und Abschreibungen drücken den Gewinn.'],
  [/justiert den Umbau nach/i, '„Justiert den Umbau nach“ heißt: Der Umbau bringt nicht, was er bringen sollte.'],
  [/ordnet die Produktpalette neu/i, '„Ordnet die Produktpalette neu“ heißt: Ein Produkt hat die Ziele verfehlt.'],
  [/Serviceaktion/i, '„Serviceaktion“ heißt: Die Firma ruft Produkte zurück.'],
  [/Geordneter Abschluss der Geschäftstätigkeit/i, '„Geordneter Abschluss der Geschäftstätigkeit“ heißt: Die Firma wird abgewickelt – für Aktionäre bleibt meist nichts.'],
  [/ordnet die Finanzierung neu/i, '„Ordnet die Finanzierung neu“ heißt: Die Firma kann ihre Schulden nicht bedienen, Gläubiger werden Aktionäre.'],
  [/schärft das Profil/i, '„Schärft das Profil“ heißt: Die Firma wechselt die Strategie.'],
  [/Konsolidierung|Neuaufstellung/i, '„Konsolidierung“ und „Neuaufstellung“ beschreiben meist eine Firma, die schrumpft oder umbauen muss.'],
  [/Fokussierung|fokussier|Konzentration auf das (?:Wesentliche|Kerngeschäft)/i, '„Fokussierung“ und „Konzentration auf das Kerngeschäft“ heißen oft: Geschäft wird aufgegeben oder verkleinert.'],
  [/tragfähige Grundlage/i, '„Auf eine tragfähige Grundlage stellen“ heißt: Die bisherige Grundlage trägt nicht mehr.'],
];
const LEVEL = {
  adhoc: 'Ad-hoc-Mitteilung: Pflichtmitteilung zu einer kursrelevanten Nachricht – kurz, nüchtern, sofort. Was drinsteht, ist meist schon im Kurs; entscheidend ist die Zahl (etwa die Änderung der Gewinnerwartung).',
  pm: 'Pressemitteilung: freiwillig, die Firma stellt sich selbst dar. Zitat und Ausblick sind Eigenwerbung – zählen tun die Fakten im ersten Absatz.',
};
const TONE = {
  euphemistisch: 'Beschönigender Ton: Wer viel von Fokussierung und Neuausrichtung spricht, steckt meist im Niedergang oder in der Krise.',
  zuversichtlich: 'Selbstbewusster Ton: typisch für Firmen im Aufbau oder Wachstum oder mit visionärem Vorstand. Optimismus im Zitat ist keine Zahl.',
  nuechtern: 'Nüchterner Ton in einer Pressemitteilung: oft ein Sanierer an der Spitze oder eine Firma in der Sanierung, die Probleme offen benennt.',
  gemessen: 'Sachlicher, ruhiger Ton: typisch für reife Firmen ohne besondere Lage.',
};
/** Hinweis je Art (was für Aktionäre zählt) */
const KIND = {
  warning: 'Gewinnwarnung: Die Firma senkt ihre eigene Erwartung vor den Quartalszahlen. Wichtig ist, um wie viel.',
  takeover_offer: 'Übernahmeangebot: Für Aktionäre des Ziels zählen Preis, Aufschlag und Frist; für den Bieter, ob er zu viel zahlt.',
  ceo: 'Vorstandswechsel: Neue Chefs ändern oft die Strategie und räumen die Bilanz auf (Kassensturz).',
  strategy: 'Strategiewechsel: Wachstum kostet zunächst Gewinn, Sparkurs bringt kurzfristig mehr – die Wirkung zeigt sich über Quartale.',
  kasse: 'Kassensturz: Ein Quartal wird belastet, die Gewinnbasis danach bleibt meist unberührt.',
  recall: 'Rückruf: Kosten und Ansehen – entscheidend ist die Größe im Verhältnis zum Unternehmen.',
  rating: 'Rating: Eine neue Bonitätsnote verändert vor allem die Zinskosten der Firma.',
};

/**
 * Hinweise zu einer Mitteilung. r: {level|lvl, kind, tone, title, paras}. Liefert {tone, items[]} (2 bis 5 kurze Sätze).
 */
export function readAid(r) {
  if (!r) return null;
  const level = (r.level ?? r.lvl) === 'pm' ? 'pm' : 'adhoc';
  const items = [LEVEL[level]];
  const tone = r.tone && TONE[r.tone] ? r.tone : null;
  if (level === 'pm' && tone) items.push(TONE[tone]);
  const text = [r.title, ...(r.paras ?? [])].join(' ');
  let n = 0;
  for (const [re, t] of PHRASES) { if (n >= 2) break; if (re.test(text)) { items.push(t); n++; } }
  if (KIND[r.kind]) items.push(KIND[r.kind]);
  return { tone, items: items.slice(0, 5) };
}
