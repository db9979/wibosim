// Offline-Texte, Gebiet A – Presse & Firmen-Nachrichten (press.js, firmpress.js, firmweek.js, npcrss.js, npccall.js,
// npcshort.js, npcreview.js, story.js, analystreact.js …). Noch leer: hier meldet das Gebiet seine Zwecke an.
// Aufbau, Regel-Syntax, Daten-Platzhalter, Tests und Zielwerte: docs/OFFLINE-TEXTE.md (Vorbild: ../b-politik/).
// Nur Dateien in diesem Ordner gehören zum Gebiet – gemeinsame Bausteine liegen in ../gemeinsam/ (dort nur ergänzen).
export default {
  gebiet: 'A',
  name: 'Presse & Firmen-Nachrichten',
  /** Zweck-Id → Definition {label, llm?, len, vars, rules, felder?, check?, beispiel} */
  zwecke: {},
  /** Regeln, die alle Zwecke dieses Gebiets nutzen dürfen */
  regeln: {},
};
