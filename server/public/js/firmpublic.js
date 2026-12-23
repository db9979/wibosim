// Öffentliche Ansicht einer Firma: gemeinsame Bausteine für das Firmenporträt (portrait.js), den Reiter „Unternehmen“ der
// Aktienseite (trade.js) und den Dialog einer Spielerfirma (firmpub.js). Aufbau wie „Meine Firma“ (firmcockpit.js,
// firmfold.js): Kopf mit Bild und Kennzahlen, je Seite ein Satz mit Zahl und ein Diagramm, alles Weitere in Klappen, deren
// Zeile schon den Stand nennt. Bildregel: Foto des Firmensitzes oder ruhige Fläche in Firmenfarbe mit Logo, nie eine
// Zeichnung; Personen mit Foto oder Initialen. Nur Darstellung öffentlicher Daten.
import { esc, num, int, pct, compact, epsNum, plural } from './util.js';
import { fold, group, dueGroup, lead, columns } from './firmfold.js';
import { heroShell, kpiTile, deltaHtml, sparkHtml, flowSentence, flowChart } from './firmcockpit.js';
import { hqFigHtml } from './karte.js';
import { firmMark } from './firmscene.js';
import { noteMark } from './logos.js';

/** Betrag in € mit einer Skala für kleine und große Firmen („0,5 Mio. €“, „39,2 Mrd. €“) */
export const geld = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e8 && Math.abs(x) < 1e9 ? `${num(x / 1e6, 0)}\u00a0Mio.\u00a0€` : Math.abs(x) >= 5e4 ? `${num(x / (Math.abs(x) >= 1e9 ? 1e9 : 1e6), 1)}\u00a0${Math.abs(x) >= 1e9 ? 'Mrd.' : 'Mio.'}\u00a0€` : `${compact(x)}\u00a0€`);
/** „heute“, „morgen“, „in 5 Tagen“ (Handelstage) */
export const inT = (d) => (!Number.isFinite(d) ? '–' : d <= 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} Tagen`);
export const nOf = (n, one, many) => `${int(n)} ${plural(n, one, many)}`;
/** den ersten Betrag eines Satzes hervorheben (Text ist noch nicht maskiert) */
export const bold1 = (s) => esc(s).replace(/^(\D{0,12}?[−\d][\d.,]*(?:\s(?:Tsd\.|Mio\.|Mrd\.))?(?:\s[€%])?)/, '<b>$1</b>');

// ================================================================ Kopf
/**
 * Kopf einer Firma. x: {symbol, name, sector, sectorName, mark, hq, employees, listed, player, founder, desc, badges [Text,
 * Klasse, Titel], sites, build, tier, w10, mcap, kpis (HTML)}; h: Überschriftenebene; at: Fläche (Kennung der Karte im Bild)
 */
export function pubHeroHtml(x, { h = 'h2', id = '', at = 'cf' } = {}) {
  if (x.mark) noteMark(x.symbol, x.mark, x.sector);   // dasselbe Pool-Logo wie unter „Meine Firma“
  const pic = hqFigHtml({ sym: x.symbol, name: x.name, sector: x.sector, hq: x.hq, mark: x.mark ?? undefined, employees: x.employees ?? 0, mcap: x.mcap, w10: x.w10, tier: x.tier, status: x.status, player: !!x.player, sites: x.sites, ...(x.build === undefined ? {} : { build: x.build }), pub: true, cls: `pub-${at}` });
  return heroShell({ id, cls: 'pub-hero', pic, h, name: x.name, kpis: `<div class="ck-kpis">${x.kpis.join('')}</div>`,
    logo: firmMark({ ...x, status: x.listed ? 'listed' : 'startup' }, 56),
    facts: [x.sectorName, x.hq, x.employees > 0 ? `${int(x.employees)} Mitarbeitende` : ''].filter(Boolean),
    more: x.desc ? `<p class="pub-desc">${x.desc}</p>` : '',
    badges: (x.badges ?? []).filter(Boolean).map(([t, c = '', ti = '']) => `<span class="badge-s${c ? ` ${c}` : ''}"${ti ? ` title="${esc(ti)}"` : ''}>${esc(t)}</span>`).join('') });
}
const d0 = (txt) => (txt ? `<span class="ck-d">${esc(txt)}</span>` : '');
/** Kacheln am Kopfbild; go: Attribute des Ziels je Kachel (nur wo es eines gibt) */
export const KPI = {
  price: (last, chgPct, o = {}) => kpiTile(o.listed === false ? 'Letzter Kurs' : 'Kurs', `${num(last)} €`, o.listed === false || !Number.isFinite(chgPct) ? d0(o.sub ?? '') : deltaHtml(chgPct, pct(chgPct, 2), 'heute'), o.spark?.length ? sparkHtml(o.spark, `Kurs der letzten ${o.spark.length} Handelstage`) : '', o.go),
  mcap: (v, sub, o = {}) => kpiTile('Börsenwert', geld(v), d0(sub), '', o.go),
  /** Umsatz je Quartal in Mio. € (alt → neu) */
  revenue: (q, o = {}) => { const a = q.at(-1), b = q.at(-2), ok = Number.isFinite(a?.revenue) && b?.revenue > 0, d = ok ? (a.revenue / b.revenue - 1) * 100 : NaN; return kpiTile(`${o.label ?? 'Umsatz'}${a ? ` ${a.label}` : ''}`, a?.revenue != null ? geld(a.revenue * 1e6) : 'noch offen', ok ? deltaHtml(d, pct(d, 1), `zu ${b.label}`) : d0(a ? '' : o.none), sparkHtml(q.map((x) => x.revenue), `${o.label ?? 'Umsatz'} der letzten ${q.length} Quartale`), o.go); },
  /** Ergebnis je Quartal in € (alt → neu) */
  profit: (q, o = {}) => { const a = q.at(-1), b = q.at(-2), d = a && b ? a.profit - b.profit : NaN; return kpiTile(`${o.label ?? 'Ergebnis'}${a ? ` ${a.label}` : ''}`, a && Number.isFinite(a.profit) ? geld(a.profit) : 'noch offen', Number.isFinite(d) ? deltaHtml(d, `${d > 0 ? '+' : ''}${geld(d)}`, `zu ${b.label}`) : d0(a ? '' : o.none), sparkHtml(q.map((x) => x.profit), `Ergebnis der letzten ${q.length} Quartale`), o.go); },
  eps: (q, o = {}) => { const a = q.at(-1), s = a?.surprise * 100; return kpiTile(`Gewinn je Aktie${a ? ` ${a.label}` : ''}`, a ? `${epsNum(a.eps)} €` : 'noch offen', Number.isFinite(s) ? deltaHtml(s, pct(s, 1), 'zur Erwartung') : d0(''), sparkHtml(q.map((x) => x.eps), `Gewinn je Aktie der letzten ${q.length} Quartale`), o.go); },
  rating: (r, outlook, o = {}) => kpiTile('Bonität', r ?? '–', d0(outlook ? `Ausblick ${outlook}` : r ? '' : 'keine Bewertung'), '', o.go),
  text: (label, val, sub, o = {}) => kpiTile(label, val, d0(sub), '', o.go),
};

// ================================================================ Klappen
/** Klappenbauer mit eigener Kennung je Fläche (Porträt, Aktienseite, Dialog): f(key, title, body, {st, alert}) */
export const folder = (pre) => (key, title, body, o = {}) => fold(`${pre}-${key}`, body, { title, id: `${pre}-${key}`, ...o });
/** Gruppen von Klappen; was gerade zu tun ist, steht als eigene Gruppe davor. groups: [[Überschrift, Klappen]] */
export function foldsHtml(groups, { due = 'pubDue' } = {}) {
  const l = groups.map(([t, x]) => [t, x.flat().filter(Boolean)]);
  return `${l.some(([, x]) => x.some((y) => y.on)) ? dueGroup(l.map(([, x]) => x), { id: due }) : ''}${l.map(([t, x]) => group(t, x)).join('')}`;
}

// ================================================================ Satz und Diagramm
/** Verlauf von Umsatz und Ergebnis; q: [{label, revenue (Mio. €), profit (€)}]; word: Name des Gewinns */
export function flowLead(q, { rev = 'Umsatz', word = 'Gewinn', sub = '', facts = [], none = 'nach dem ersten Quartal', act = '' } = {}) {
  const l = q.filter((x) => Number.isFinite(x.profit)), a = l.at(-1);
  const say = a ? bold1(flowSentence({ quarters: l }, { fmt: geld, near: Math.max(5e4, Math.abs(a.profit) * 0.01), word })) : `Die ersten Quartalszahlen kommen ${esc(none)}.`;
  return lead({ say, sub, facts, act, id: '', pic: l.length > 1 ? flowChart(l, { rev }) : '' });
}
/** Gewinn je Aktie gegen die Erwartung (rein, testbar) */
export function epsSentence(q) {
  const a = q.at(-1);
  if (!a) return 'Diese Firma hat noch keine Quartalszahlen vorgelegt.';
  const s = Number.isFinite(a.surprise) ? a.surprise * 100 : NaN, head = `${epsNum(Math.abs(a.eps))} € ${a.eps >= 0 ? 'Gewinn' : 'Verlust'} je Aktie in ${a.label}`;
  if (!Number.isFinite(s)) return `${head}.`;
  return `${head}, ${Math.abs(s) < 0.5 ? 'wie erwartet' : `${num(Math.abs(s), 1)} % ${s > 0 ? 'mehr' : 'weniger'} als erwartet`}.`;
}
/** Säulen: Gewinn je Aktie, rot = Erwartung verfehlt; next: Erwartung für das nächste Quartal */
export function epsColumns(q, next = null, { max = 6 } = {}) {
  const l = q.slice(-max).map((x) => ({ l: x.label, v: x.eps, t: num(x.eps), cls: Number.isFinite(x.est) && x.eps < x.est ? 'miss' : '' }));
  if (Number.isFinite(next) && l.length) l.push({ l: 'erw.', v: next, t: num(next), cls: 'soon' });
  return columns(l, { label: 'Gewinn je Aktie', cap: `Gewinn je Aktie in €${l.some((x) => x.cls === 'miss') ? ', rot: unter der Erwartung' : ''}${Number.isFinite(next) ? '; erw. = Erwartung für das nächste Quartal' : ''}` });
}
/** wie oft die Firma die Erwartung erreicht hat */
export const beats = (q) => { const l = q.filter((x) => Number.isFinite(x.surprise)); return [l.filter((x) => x.surprise >= 0).length, l.length]; };
