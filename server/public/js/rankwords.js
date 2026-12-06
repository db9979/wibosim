// Platz in Worten (Saisonrückblick, Meldung zum Saisonende) – geteilt von Client und Server.
// „vor N % der anderen“ zählt nur die Mitspieler: Platz 1 von 1 ist der einzige in der Wertung, nicht „besser als 99 %“.

/** @param {number} rank @param {number} of @returns {string} */
export function rankWords(rank, of) {
  const r = Math.round(Number(rank)), n = Math.round(Number(of));
  if (!(r >= 1) || !(n >= 1)) return '';
  if (n === 1) return 'einziger Spieler in der Wertung';
  const pct = Math.round(((n - Math.min(r, n)) / (n - 1)) * 100);
  if (pct >= 100) return 'vor allen anderen';
  if (pct <= 0) return 'hinter allen anderen';
  return `vor ${pct} % der anderen`;
}
