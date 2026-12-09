// Farbige, runde Abzeichen je Meldungs- oder Terminart: Posteingang, Vorschau, Toasts und Ereigniskalender
// nutzen dieselbe Zuordnung, damit eine Art überall gleich aussieht. Farben stehen als Ton-Klassen in style.css (.bt-*).
import { icon } from './icons.js';
import { logo } from './logos.js';

/** Art → [Icon, Ton, Beschriftung] */
const B = {
  // Posteingang
  quest: ['check', 'green', 'Aufgabe erledigt'],
  digest: ['bell', 'blue', 'Sammelmeldung'],
  achievement: ['medal', 'gold', 'Erfolg'],
  level: ['star', 'violet', 'Stufe'],
  welcome: ['sparkles', 'blue', 'Willkommen'],
  dm: ['chat', 'blue', 'Nachricht'],
  social: ['users', 'blue', 'Soziales'],
  analysis: ['chat', 'sky', 'Analyse'],
  margin: ['warn', 'red', 'Margin'],
  regulator: ['scales', 'violet', 'Börsenaufsicht'],
  admin: ['shield', 'violet', 'Spielleitung'],
  alert: ['bell', 'orange', 'Kursalarm'],
  dividend: ['euro', 'gold', 'Dividende'],
  coupon: ['euro', 'gold', 'Kupon'],
  battle: ['swords', 'crimson', 'Battle'],
  tournament: ['trophy', 'gold', 'Turnier'],
  clan: ['clan', 'teal', 'Clan'],
  season: ['flag', 'pink', 'Saison'],
  weekly: ['news', 'sky', 'Wochenrückblick'],
  report: ['news', 'sky', 'Bericht'],
  politics: ['parliament', 'amber', 'Politik'],
  interview: ['chat', 'sky', 'Interview'],
  paper: ['news', 'sky', 'Zeitung'],
  coach: ['cap', 'teal', 'Coach'],
  corporate: ['handshake', 'orange', 'Unternehmen'],
  agm: ['ballot', 'indigo', 'Hauptversammlung'],
  ipo: ['rocket', 'pink', 'Börsengang'],
  order: ['exchange', 'green', 'Order'],
  buy: ['trade', 'green', 'Kauf'],
  sell: ['trade', 'red', 'Verkauf'],
  deriv: ['bolt', 'yellow', 'Hebelprodukt'],
  version: ['sparkles', 'grey', 'Neue Version'],
  info: ['info', 'grey', 'Hinweis'],
  // Ereigniskalender
  earnings: ['bars', 'blue', 'Quartalszahlen'],
  exdiv: ['euro', 'gold', 'Ex-Dividende'],
  macro: ['chart-up', 'sky', 'Konjunktur'],
  cb: ['bank', 'indigo', 'Zentralbank'],
  bill: ['parliament', 'amber', 'Parlament'],
  law: ['doc', 'amber', 'Gesetz'],
  auction: ['timer', 'grey', 'Auktion'],
  election: ['ballot', 'violet', 'Wahl'],
  rating: ['scales', 'orange', 'Rating'],
  split: ['pie', 'violet', 'Aktiensplit'],
  expiry: ['hourglass', 'red', 'Fälligkeit'],
  // Seitenköpfe (Termine & Briefing)
  calendar: ['calendar', 'red', 'Termine'],
  briefing: ['news', 'sky', 'Morgenbriefing'],
  predict: ['target', 'violet', 'Tippspiel'],
  watch: ['star', 'gold', 'Merkliste'],
  plan: ['check-circle', 'green', 'Plan'],
};
const FALLBACK = ['info', 'grey', 'Meldung'];

/** [Icon, Ton, Beschriftung] einer Art */
export const badgeOf = (kind) => B[kind] ?? FALLBACK;

/**
 * Rundes, farbiges Abzeichen.
 * @param {string} kind Art (z. B. quest, alert, margin, earnings)
 * @param {{size?: number, cls?: string, label?: string|boolean, ic?: string}} [o] size: Durchmesser in px (Standard 28);
 *   label: true = Artbeschriftung vorlesen, Text = eigene Beschriftung, sonst dekorativ; ic: anderes Icon
 */
export function badge(kind, { size = 28, cls = '', label, ic } = {}) {
  const [name, tone, lbl] = badgeOf(kind);
  const a11y = label ? ` role="img" aria-label="${String(label === true ? lbl : label).replace(/"/g, '&quot;')}"` : ' aria-hidden="true"';
  return `<span class="bdg bt-${tone}${cls ? ` ${cls}` : ''}" style="--bs:${size}px"${a11y}>${icon(ic ?? name, { size: Math.round(size * 0.56) })}</span>`;
}

/** Kleiner, getönter Text-Chip in der Farbe der Art (z. B. „Quartalszahlen“) */
export function kindChip(kind, text) {
  const [, tone, lbl] = badgeOf(kind);
  return `<span class="kchip bt-${tone}">${String(text ?? lbl).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}</span>`;
}

/** Firmenlogo mit kleinem Art-Abzeichen in der Ecke (z. B. Kursalarm auf dem Logo) */
export function logoBadge(sym, kind, { size = 28, cls = '' } = {}) {
  return `<span class="bdg-logo${cls ? ` ${cls}` : ''}" style="--bs:${size}px">${logo(sym, { size })}${badge(kind, { size: Math.max(13, Math.round(size * 0.52)), cls: 'bdg-mini' })}</span>`;
}

/** Abzeichen für eine Meldung des Posteingangs: mit Wertpapier → Logo + Abzeichen, sonst Abzeichen */
export function itemBadge(i, size = 28) {
  const kind = itemKind(i);
  return i?.action?.symbol ? logoBadge(i.action.symbol, kind, { size }) : badge(kind, { size });
}

/** Meldungsart verfeinern: Dividenden/Kupons, Versionshinweise, Ausführungen */
export function itemKind(i) {
  const k = i?.kind ?? 'info', t = i?.title ?? '';
  if ((k === 'info' || k === 'corporate' || k === 'order') && /Dividende/.test(t)) return 'dividend';
  if (/Kupon/.test(t)) return 'coupon';
  if (k === 'info' && /Version|Neu in/.test(t)) return 'version';
  return B[k] ? k : 'info';
}
