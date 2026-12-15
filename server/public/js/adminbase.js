// Admin-Bereich, gemeinsame Teile: Zustand, den mehrere Bereiche lesen oder setzen (A), Admin-Aktion mit
// Rückmeldung, Neuzeichnen des gewählten Bereichs (render) und kleine Formatierer.
import { api } from './net.js';
import { toast } from './ui.js';
import { esc } from './util.js';
import { dayLbl } from './days.js';
import { loadOverview } from './adminoverview.js';

/** Zustand, den mehrere Bereiche lesen oder setzen (früher Modulvariablen in admin.js) */
export const A = {
  att: null,   // Lage für die Statusköpfe (adminhead.js → loadAttention)
  dmReports: null,   // aus adminmod.js
  filter: '',
  folds: {},   // gemerkter Zustand der Faltbereiche (data-fold), solange die Seite offen ist
  more: {},   // gekürzte Listen, die ganz angezeigt werden („Alle anzeigen“)
  ph: null,   // Neu aufsetzen: Status (admincontrol.js)
  pView: 'all',   // Spielerliste: Auswahl (Alle, Menschen, Online …)
  inv: null,   // Einladungen: {stats, codes}
  ov: null,   // Übersicht
  sec: 'overview',
  set: null,   // {values, schema, calendar, feeds}
  setCat: localStorage.getItem('wibo.admin.setCat') || 'time',   // aus adminsettings.js
  setQuery: '',   // aus adminsettings.js
  tours: null,   // Turniere (über die öffentliche Aktion „tournaments“)
};

/** Gewählten Bereich neu zeichnen – die Umsetzung (renderSection) setzt admin.js beim Start */
let renderImpl = async () => {};
export const setRender = (fn) => { renderImpl = fn; };
export function render() { return renderImpl(); }

/** Handelstag als Datum (im Turbo-Modus „Tag N“) */
export const dl = (d) => (Number.isFinite(Number(d)) ? esc(dayLbl(Number(d))) : '–');

export async function action(actionName, body = {}, okMsg) {
  try {
    const r = await api('/api/admin/action', { method: 'POST', body: { action: actionName, ...body } });
    toast(okMsg ?? 'Gespeichert.', 'ok');
    await loadOverview();
    return r;
  } catch (e) {
    toast(/Kein passender Bieter/.test(e.message) ? `${e.message}: Für dieses Ziel gibt es kein deutlich größeres Unternehmen derselben oder einer benachbarten Branche – bitte einen Bieter auswählen.` : e.message, 'err');
    return null;
  }
}
