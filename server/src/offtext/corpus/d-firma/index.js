// Offline-Texte, Gebiet D – Spielerfirma & Admin (firmai.js, firmops.js, firmnet.js, firmlegacy.js, firmleague.js,
// firmcall.js, firmip.js, firmlabor.js, opsdesk.js …). Noch leer: hier meldet das Gebiet seine Zwecke an.
// Aufbau, Regel-Syntax, Daten-Platzhalter, Tests und Zielwerte: docs/OFFLINE-TEXTE.md (Vorbild: ../b-politik/).
// Nur Dateien in diesem Ordner gehören zum Gebiet – gemeinsame Bausteine liegen in ../gemeinsam/ (dort nur ergänzen).
export default {
  gebiet: 'D',
  name: 'Spielerfirma & Admin',
  /** Zweck-Id → Definition {label, llm?, len, vars, rules, felder?, check?, beispiel} */
  zwecke: {},
  /** Regeln, die alle Zwecke dieses Gebiets nutzen dürfen */
  regeln: {},
};
