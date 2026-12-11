// Marktliste: Suche, Filter (Segment, Merkliste, Branche) und Sortierung – ohne DOM, damit es auch im Test läuft.

/** Auswahl „Segment“: Alle, Merkliste, Aktiensegmente, übrige Anlageklassen */
// Kurze Beschriftungen: die drei Auswahlfelder stehen in der schmalen Marktspalte nebeneinander
export const SEG_OPTIONS = [
  ['all', 'Alle Werte'],
  ['watch', 'Merkliste'],
  ['held', 'Im Depot'],
  ['stocks', 'Alle Aktien'],
  ['large', 'Leitindex'],
  ['mid', 'Mid Caps'],
  ['small', 'Small Caps'],
  ['etf', 'ETFs (Indexfonds)'],
  ['other', 'Sonstige (Anleihen, Rohstoffe, Devisen, Krypto)'],
];
export const SORT_OPTIONS = [
  ['std', 'Standard'],
  ['name', 'Name A–Z'],
  ['chgDesc', 'Gewinner'],
  ['chgAsc', 'Verlierer'],
  ['turnover', 'Umsatz'],
  ['mcap', 'Börsenwert'],
];
export const DEFAULT_FILTER = { q: '', seg: 'all', sector: '', sort: 'std' };

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
const isStock = (t) => (t.kind ?? 'stock') === 'stock';

/** Ist irgendein Filter aktiv (dann flache Liste statt Gruppen)? */
export const filterActive = (f) => !!(f.q?.trim() || (f.seg && f.seg !== 'all') || f.sector || (f.sort && f.sort !== 'std'));

/**
 * Liste filtern. ctx: { watch: Set|Array der gemerkten Symbole, held: Set|Array der Symbole im Depot, sectorName: (key) => Anzeigename }
 * Suche: Kürzel, Name und Branche; mehrere Wörter müssen alle vorkommen.
 */
export function filterTickers(list, f = DEFAULT_FILTER, ctx = {}) {
  const watch = ctx.watch instanceof Set ? ctx.watch : new Set(ctx.watch ?? []);
  const held = ctx.held instanceof Set ? ctx.held : new Set(ctx.held ?? []);
  const words = norm(f.q).split(/\s+/).filter(Boolean);
  return list.filter((t) => {
    switch (f.seg) {
      case 'watch': if (!watch.has(t.symbol)) return false; break;
      case 'held': if (!held.has(t.symbol)) return false; break;
      case 'stocks': if (!isStock(t)) return false; break;
      case 'large': case 'mid': case 'small': if (!isStock(t) || (t.seg ?? 'large') !== f.seg) return false; break;
      case 'etf': if (t.kind !== 'etf') return false; break;
      case 'other': if (isStock(t) || t.kind === 'etf') return false; break;
      default: break;
    }
    if (f.sector && t.sector !== f.sector) return false;
    if (words.length) {
      const hay = `${norm(t.symbol)} ${norm(t.name)} ${norm(ctx.sectorName?.(t.sector) ?? '')}`;
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Umsatz in € (Aktien: Tagesumsatz, sonst Stück × Kurs) */
const turnoverOf = (t) => t.turnover ?? (t.volume ?? 0) * (t.last ?? 0);

/** Sortieren (stabil; „std“ lässt die Serverreihenfolge) */
export function sortTickers(list, sort = 'std') {
  const a = [...list];
  const by = {
    name: (x, y) => String(x.name).localeCompare(String(y.name), 'de'),
    chgDesc: (x, y) => (y.change ?? 0) - (x.change ?? 0),
    chgAsc: (x, y) => (x.change ?? 0) - (y.change ?? 0),
    turnover: (x, y) => turnoverOf(y) - turnoverOf(x),
    mcap: (x, y) => (y.mcap ?? -1) - (x.mcap ?? -1),
  }[sort];
  return by ? a.sort(by) : a;
}

/** Gespeicherten Filter prüfen (localStorage kann alles enthalten) */
export function cleanFilter(f) {
  const o = { ...DEFAULT_FILTER, ...(f && typeof f === 'object' ? f : {}) };
  if (!SEG_OPTIONS.some(([k]) => k === o.seg)) o.seg = 'all';
  if (!SORT_OPTIONS.some(([k]) => k === o.sort)) o.sort = 'std';
  o.q = String(o.q ?? '').slice(0, 40);
  o.sector = typeof o.sector === 'string' ? o.sector : '';
  return o;
}
