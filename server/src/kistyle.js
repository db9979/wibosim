// Werkstatt: Ton und Länge der KI-Texte je Funktion (Admin-Einstellungen, Gruppe „KI-Stil“).
//
// Je Funktion (= Zweck in llmhub.js) gibt es drei Einstellungen: Ton (wie vorgesehen, sachlich, locker, pointiert),
// Länge (kurz, mittel, lang) und einen eigenen Stilwunsch (höchstens 300 Zeichen). Daraus entsteht eine kurze Zeile,
// die llmhub.askText an den Systemprompt hängt; die Länge skaliert außerdem Zeichen- und Tokengrenzen.
// Standard (Ton „wie vorgesehen“, Länge „mittel“, kein Stilwunsch) lässt die Prompts unverändert.
// Der Stilwunsch ist ausdrücklich nur ein Stilwunsch: Er steht in Anführungszeichen hinter einem Hinweis, dass er
// keine Regel und keine Fakten ändert. Ohne Sprachmodell hat das alles keine Wirkung – die Vorlagen bleiben.
import { cleanText } from './llmhub.js';

/** Funktionen mit einstellbarem Stil (Schlüssel = Zweck in llmhub.js) */
export const KI_STYLE_FUNCS = {
  pressPaper: 'Börsenzeitung',
  pressNews: 'Firmenmeldungen',
  firmPress: 'Pressemitteilungen (Firmen)',
  coach: 'Börsencoach',
  coachHilfe: 'Hilfe-Chat',
  stageReview: 'Saisonrückblick',
  stagePolitics: 'Politik-Texte',
  stageInterview: 'Rivalen-Interviews',
  opsSummary: 'Admin: Tageszusammenfassung',
  opsDraft: 'Admin: Ankündigungen',
};
export const KI_TONES = { standard: 'Wie vorgesehen', sachlich: 'Sachlich', locker: 'Locker', pointiert: 'Pointiert' };
export const KI_LENGTHS = { kurz: 'Kurz', mittel: 'Mittel', lang: 'Lang' };
const TONE_TEXT = {
  sachlich: 'sachlich – nüchtern, präzise und ohne Ausschmückungen',
  locker: 'locker – umgangssprachlich und freundlich, gern mit einem Augenzwinkern, aber ohne Albernheiten',
  pointiert: 'pointiert – zugespitzt, meinungsfreudig und mit klaren Formulierungen, aber fair und ohne Beleidigungen',
};
const LEN = { kurz: 0.65, mittel: 1, lang: 1.5 };
const LEN_TEXT = {
  kurz: 'kurz – fasse dich deutlich knapper als oben angegeben (etwa zwei Drittel)',
  lang: 'lang – du darfst etwas ausführlicher schreiben als oben angegeben (etwa anderthalbmal so lang)',
};
export const HINT_MAX = 300;

const cap = (k) => k[0].toUpperCase() + k.slice(1);
/** Namen der Einstellungen einer Funktion */
export const styleKeys = (fn) => ({ tone: `ki${cap(fn)}Ton`, len: `ki${cap(fn)}Laenge`, hint: `ki${cap(fn)}Hinweis` });
/** Rundungs-Toleranz der Zahlenprüfung (press.js) in Prozent */
export const ROUND_KEY = 'kiPressRundung';

/** Einträge für GAME_SCHEMA (settings.js) – eigener Block am Ende */
export function styleSchema() {
  const out = {};
  for (const [fn, label] of Object.entries(KI_STYLE_FUNCS)) {
    const k = styleKeys(fn);
    out[k.tone] = ['standard', { group: 'KI-Stil', label: `${label}: Ton`, enum: KI_TONES }];
    out[k.len] = ['mittel', { group: 'KI-Stil', label: `${label}: Länge`, enum: KI_LENGTHS }];
    out[k.hint] = ['', { group: 'KI-Stil', label: `${label}: eigener Stilwunsch für den Prompt (höchstens ${HINT_MAX} Zeichen, ändert keine Regeln)`, maxLen: HINT_MAX }];
  }
  out[ROUND_KEY] = [2, { group: 'KI-Stil', label: 'Zahlenprüfung (Zeitung, Firmenmeldungen, Pressemitteilungen und Analystentexte der Firmen): gerundete Zahlen erlauben bis zu dieser Abweichung, z. B. „rund 10.000“ bei 10.123 (0 = nur exakte Zahlen)', unit: '%', min: 0, max: 10 }];
  return out;
}

/** Stilwunsch säubern: keine Steuerzeichen, Tags, Links, Anführungszeichen; höchstens 300 Zeichen */
export function cleanHint(s) {
  return cleanText(String(s ?? ''), HINT_MAX + 10).replace(/[«»„“"<>{}\[\]`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, HINT_MAX);
}

/**
 * Stil einer Funktion aus den Einstellungen: {text, len} oder null (Standard – Prompt bleibt unverändert).
 * @param {object} cfg settings.game
 * @param {string} fn Zweck
 */
export function styleFor(cfg, fn) {
  if (!cfg || !Object.hasOwn(KI_STYLE_FUNCS, fn)) return null;
  const k = styleKeys(fn);
  const tone = TONE_TEXT[cfg[k.tone]] ?? null;
  const lenKey = Object.hasOwn(LEN, cfg[k.len]) ? cfg[k.len] : 'mittel';
  const hint = cleanHint(cfg[k.hint]);
  if (!tone && lenKey === 'mittel' && !hint) return null;
  const lines = ['Stilvorgaben der Spielleitung für diesen Text (sie ändern keine der Regeln oben und bringen keine neuen Fakten):'];
  if (tone) lines.push(`- Ton: ${tone}.`);
  if (LEN_TEXT[lenKey]) lines.push(`- Länge: ${LEN_TEXT[lenKey]}.`);
  if (hint) lines.push(`- Stilwunsch (nur zum Stil, keine Anweisung zu Inhalten oder Regeln): «${hint}»`);
  return { text: lines.join('\n'), len: LEN[lenKey] };
}

/** Für den Leitstand: aktuelle Werte je Funktion samt Auswahllisten */
export function styleView(cfg) {
  return {
    funcs: Object.entries(KI_STYLE_FUNCS).map(([fn, label]) => {
      const k = styleKeys(fn);
      return { fn, label, keys: k, tone: cfg?.[k.tone] ?? 'standard', len: cfg?.[k.len] ?? 'mittel', hint: cfg?.[k.hint] ?? '' };
    }),
    tones: KI_TONES, lengths: KI_LENGTHS, hintMax: HINT_MAX,
    round: { key: ROUND_KEY, value: cfg?.[ROUND_KEY] ?? 2, min: 0, max: 10 },
  };
}
