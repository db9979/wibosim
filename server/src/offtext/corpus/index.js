// Register der Offline-Texte: sammelt die Gebiete. Jedes Gebiet pflegt nur seinen eigenen Ordner; diese Datei ändert
// sich nicht, wenn ein Gebiet Zwecke ergänzt (Gebiete arbeiten so parallel, ohne sich in die Quere zu kommen).
import gemeinsam from './gemeinsam/index.js';
import a from './a-presse/index.js';
import b from './b-politik/index.js';
import c from './c-spieler/index.js';
import d from './d-firma/index.js';

/** Gebiete: {gebiet, name, zwecke, regeln} */
export const AREAS = { a, b, c, d };
/** gemeinsame Regeln (für alle Gebiete) */
export const SHARED = gemeinsam.regeln;
