// Hinweis auf Vorschläge vom reMarkable: reine Funktionen ohne DOM (rmhint.js zeichnet, Tests in src/rmhint.test.js).
// Daten: der Eintrag „rm-vorschlaege“ in „Mein Tag“ (Server: src/remarkable/hinweis.js) mit rm = {n, unklar, batch, batchN,
// kinds, moved, due, text}.
import { esc } from './util.js';
import { icon } from './icons.js';

/** Hinweis aus dem Stand von „Mein Tag“ (oder null) */
export function hintOf(todo) {
  const it = (todo?.items ?? []).find((x) => x?.area === 'remarkable' && x.rm);
  return it?.rm?.n > 0 ? it.rm : null;
}

const fmtPct = (x) => `${x > 0 ? '+' : '−'}${Math.abs(Number(x) || 0).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0%`;
const props = (n) => `${n} ${n === 1 ? 'Vorschlag' : 'Vorschläge'}`;

/** Beschriftung des Symbols im Kopf */
export const badgeLabel = (n) => `Vom reMarkable: ${props(n)} zu bestätigen`;
/** Zahl im Symbol */
export const badgeNum = (n) => (n > 99 ? '99+' : String(n));

/** Einblendung zeigen? Nur für einen Stapel, der jünger ist als der zuletzt gezeigte bzw. weggeklickte */
export const wantToast = (h, seen) => !!h && h.batchN > 0 && h.batch > (Number(seen) || 0);

/** Kopfzeile der Einblendung: „Vom reMarkable: 3 Vorschläge – 2 Orders, 1 Tipp“ */
export function toastTitle(h) {
  return `Vom reMarkable: ${props(h.batchN)}${h.text ? ` – ${h.text}` : ''}`;
}

/** Einblendung unten rechts (bleibt, bis „Jetzt prüfen“ oder „Später“ gedrückt wird) */
export function toastHtml(h) {
  const moved = (h.moved ?? []).map((m) => `${esc(m.symbol)} ${fmtPct(m.pct)}`).join(', ');
  const others = h.n > h.batchN ? `<span class="rmh-t-sub muted">Insgesamt ${props(h.n)} offen.</span>` : '';
  return `<span class="rmh-t-ic">${icon('reader', { size: 22 })}</span><div class="rmh-t-main">
    <b class="rmh-t-title">${esc(toastTitle(h))}</b>${others}
    ${moved ? `<span class="rmh-t-warn">${icon('warn', { size: 14 })} Kurs seit dem Formular bewegt: ${moved}</span>` : ''}
    <span class="rmh-t-sub muted">Ausgeführt wird erst, wenn du bestätigst.</span>
    <div class="rmh-t-btns"><button type="button" class="btn small" data-rmh="jetzt">Jetzt prüfen</button><button type="button" class="btn ghost small" data-rmh="spaeter">Später</button></div></div>`;
}

/** Kopf der Seitenleiste über der Liste */
export function drawerHeadHtml(st) {
  const open = (st?.proposals ?? []).filter((p) => (p.status === 'offen' || p.status === 'unklar') && p.live);
  const clear = open.filter((p) => p.status === 'offen' && !p.live?.err);
  const unklar = open.filter((p) => p.status === 'unklar').length;
  return `<p class="small rmh-d-lead">${open.length ? `<b>${props(open.length)}</b> offen${unklar ? `, davon ${unklar} unklar – dort bitte selbst wählen` : ''}. ` : ''}Ausgeführt wird erst, wenn du bestätigst – vorher siehst du Kurs, Kosten und Warnungen.</p>
    ${clear.length > 1 ? `<div class="rmb-btns"><button type="button" class="btn small" data-rmb="alle">${icon('check')} Alle klaren bestätigen (${clear.length})</button></div>` : ''}`;
}
