// Rubrik einer Meldung aus Quelle, Kennung und Symbol ableiten (für Symbol und Farbe in der Nachrichtenliste).
// Meldungen tragen keine eigene Rubrik – die Spielwelt-Quellen sind fest benannt, echte Feeds gelten als Weltgeschehen.

export const NEWS_CATS = {
  welt: { label: 'Weltgeschehen', icon: 'globe' },
  politik: { label: 'Politik', icon: 'parliament' },
  zentralbank: { label: 'Zentralbank', icon: 'bank' },
  konjunktur: { label: 'Konjunktur', icon: 'chart-up' },
  rating: { label: 'Rating', icon: 'shield-check' },
  energie: { label: 'Energie & Rohstoffe', icon: 'bolt' },
  krypto: { label: 'Krypto', icon: 'network' },
  unternehmen: { label: 'Unternehmen', icon: 'briefcase' },
  boerse: { label: 'Börse', icon: 'market' },
  redaktion: { label: 'Redaktion', icon: 'megaphone' },
  spielwelt: { label: 'Spielwelt', icon: 'news' },
};

const RULES = [
  ['politik', /Parlament|Wahl|Finanzministerium|Regierung/i, /^(bill|pol|wahl|mv|duell|wk|budget)-/],
  ['zentralbank', /Zentralbank/i, /^(cb|fg)-/],
  ['rating', /Ratingagentur/i, /^rating-/],
  ['konjunktur', /Statistikamt|Einkaufsmanager|Wirtschaftsredaktion|Wirtschaftsforschung/i, /^(macro|pmi|chain)-/],
  ['energie', /Netzagentur|Rohstoff|Energie/i, /^(energie|gas|gasrep|oil)-/],
  ['krypto', /Krypto/i, /^crypto-/],
  ['unternehmen', /Unternehmensmeldung|Stimmrecht|Pflichtangebot/i, /^(corp|earn|warn|hv|stake|mand)/],
  ['boerse', /^Börse/i, /^(halt|recall|idx|ipo)-/],
  ['redaktion', /Redaktion \(Admin\)/i, /^admin-/],
];

/** Rubrik-Schlüssel einer Meldung (siehe NEWS_CATS) */
export function newsCat(n) {
  if (!n) return 'spielwelt';
  if (n.real === true) return 'welt';
  const src = String(n.source ?? ''), id = String(n.id ?? '');
  for (const [k, re, idRe] of RULES) if (re.test(src) || idRe.test(id)) return k;
  if (['GAS', 'OEL'].includes(n.symbol)) return 'energie';
  if (n.symbol) return 'unternehmen';
  return 'spielwelt';
}
