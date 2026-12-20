// Offline-Texte, Gebiet D – Spielerfirma & Admin.
//   branchen.js  Branchen-Eigenheiten (Produkte, Kundschaft, Orte, Großkunden, Lieferanten, Berufe), Banken, Beratungen
//   vorstand.js  Vorstandsbrief (intern und öffentlich)
//   kapital.js   Gründer-Coach, Investorentag (Antworten, Aktionärsbrief, Bericht), Telefonkonferenz
//   betrieb.js   Krisenlage, Projekt- und Produktbeschreibung, Patenttitel, Vorstandsanlässe
//   personal.js  Werdegänge der Bewerbungen, Erklärung der Gewerkschaft
//   zeitung.js   Börsenzeitung über Spielerfirmen
//   netz.js      Wirtschaftsrat, Mentoring, Saisonrückblick, Unternehmer-Liga
//   leitstand.js Admin-Leitstand: Tageszusammenfassung aus Kennzahlen, Durchsagen der Spielleitung
//   marktanalyse.js Marktanalyse im Leitstand: Einschätzung, warum sich der Markt bewegt (marketwhy.js)
//   pruefung.js  Vorprüfung der Pressemitteilungen ohne Sprachmodell (firmai.js pressScan, Zweck firmpressecheck)
//   firmtexte.js Paket 4: Brief an die Aktionäre, Quartalsausblick, Personalmeldungen, Krisenerklärungen, Produktstart,
//                Fragen der Analysten mit Antworten, Rede zur Hauptversammlung (firmtexte.js im Server)
//   gemeinsam.js gemeinsame Muster und Regeln des Gebiets
//   beispiele.js Beispieldaten (Prüfwerkzeug und Tests)
// Aufbau, Regel-Syntax, Tests und Zielwerte: docs/OFFLINE-TEXTE.md (Abschnitt Gebiet D).
import { REGELN } from './gemeinsam.js';
import { VORSTAND } from './vorstand.js';
import { KAPITAL } from './kapital.js';
import { BETRIEB } from './betrieb.js';
import { PERSONAL } from './personal.js';
import { ZEITUNG } from './zeitung.js';
import { NETZ } from './netz.js';
import { LEITSTAND } from './leitstand.js';
import { PRUEFUNG } from './pruefung.js';
import { MARKTANALYSE } from './marktanalyse.js';
import { FIRMTEXTE } from './firmtexte.js';

export default {
  gebiet: 'D',
  name: 'Spielerfirma & Admin',
  zwecke: { ...VORSTAND, ...KAPITAL, ...BETRIEB, ...PERSONAL, ...ZEITUNG, ...NETZ, ...LEITSTAND, ...PRUEFUNG, ...MARKTANALYSE, ...FIRMTEXTE },
  regeln: REGELN,
};
