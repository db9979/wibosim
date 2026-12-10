// Offline-Texte, Gebiet C – Spieler, Coach, Erlebnis, Märkte, Rivalen (coach.js, away.js, playerai.js, portrait.js,
// mktai.js, stage.js Rückblick/Interview, rivalmind.js …). Noch leer: hier meldet das Gebiet seine Zwecke an.
// Aufbau, Regel-Syntax, Daten-Platzhalter, Tests und Zielwerte: docs/OFFLINE-TEXTE.md (Vorbild: ../b-politik/).
// Nur Dateien in diesem Ordner gehören zum Gebiet – gemeinsame Bausteine liegen in ../gemeinsam/ (dort nur ergänzen).
export default {
  gebiet: 'C',
  name: 'Spieler, Coach, Erlebnis, Märkte, Rivalen',
  /** Zweck-Id → Definition {label, llm?, len, vars, rules, felder?, check?, beispiel} */
  zwecke: {},
  /** Regeln, die alle Zwecke dieses Gebiets nutzen dürfen */
  regeln: {},
};
