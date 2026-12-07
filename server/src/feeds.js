// Katalog öffentlicher, deutschsprachiger RSS-Feeds für die echten Nachrichten.
//
// – Verwendet werden nur Überschrift, Anrisstext (für die Auswertung, nicht gespeichert) und Link; die Quelle wird
//   bei jeder Meldung angezeigt. Volltexte werden weder abgerufen noch gespeichert.
// – Die Adressen sind nach bestem Wissen zusammengestellt und gelten als unbestätigt, bis „Feeds prüfen“ im
//   Admin-Menü (Einstellungen → Nachrichtenquellen) sie vom Server aus erfolgreich abgerufen hat. Feeds ändern
//   gelegentlich ihre Adresse – dann den Eintrag abschalten oder eine eigene Adresse eintragen.
// – Gewicht (0,5–1): Glaubwürdigkeit und Wirtschaftsbezug der Quelle. Es skaliert die Kurswirkung einer Meldung
//   (economy.js → newsImpact); allgemeine Nachrichtenfeeds liefern viel ohne Börsenbezug und wiegen weniger.
// – on: gehört zur empfohlenen Auswahl für neue Installationen. Bestehende Installationen behalten ihre Liste
//   (settings.news.feeds); der Katalog erscheint im Admin-Menü als wählbare Ergänzung.
// – Standardregion (inland|europa|usa|asien|welt, optional): gilt für eine Meldung nur, wenn weder das Schlagwortlexikon
//   (Überschrift, dann Anrisstext) noch das Sprachmodell eine Region liefert (newsanalysis.js toHome). Auslandsdienste
//   → welt, österreichische und Schweizer Medien → europa, deutsche Wirtschaftsredaktionen und Statistik → inland;
//   gemischte Ressorts (Finanzen, Unternehmen, allgemeine Nachrichten) ohne Angabe. Eigene Feeds der Spielleitung:
//   settings.news.feedRegions (Admin-Menü, je eigenem Feed).

export const FEED_CATEGORIES = {
  wirtschaft: 'Wirtschaft Deutschland',
  welt: 'Weltwirtschaft',
  finanzen: 'Finanzen & Börse',
  ausland: 'Ausland & Geopolitik',
  technik: 'Technologie',
  statistik: 'Notenbanken & Statistik',
  allgemein: 'Allgemeine Nachrichten',
};

// [id, Name, Kategorie, Adresse, Gewicht, empfohlen, Standardregion (null = keine)]
const RAW = [
  // Öffentlich-rechtlich
  ['ts-wirtschaft', 'tagesschau – Wirtschaft', 'wirtschaft', 'https://www.tagesschau.de/wirtschaft/index~rss2.xml', 1, true, 'inland'],
  ['ts-ausland', 'tagesschau – Ausland', 'ausland', 'https://www.tagesschau.de/ausland/index~rss2.xml', 0.8, true, 'welt'],
  ['ts-inland', 'tagesschau – Inland', 'allgemein', 'https://www.tagesschau.de/inland/index~rss2.xml', 0.6, false, 'inland'],
  ['ts-welt', 'tagesschau – Weltwirtschaft', 'welt', 'https://www.tagesschau.de/wirtschaft/weltwirtschaft/index~rss2.xml', 1, false, 'welt'],
  ['ts-finanzen', 'tagesschau – Finanzen', 'finanzen', 'https://www.tagesschau.de/wirtschaft/finanzen/index~rss2.xml', 1, false, null],
  ['ts-unternehmen', 'tagesschau – Unternehmen', 'wirtschaft', 'https://www.tagesschau.de/wirtschaft/unternehmen/index~rss2.xml', 0.9, false, null],
  ['ts-konjunktur', 'tagesschau – Konjunktur', 'wirtschaft', 'https://www.tagesschau.de/wirtschaft/konjunktur/index~rss2.xml', 1, false, 'inland'],
  ['ts-technologie', 'tagesschau – Technologie', 'technik', 'https://www.tagesschau.de/wirtschaft/technologie/index~rss2.xml', 0.8, false, null],
  ['dw-wirtschaft', 'DW – Wirtschaft', 'welt', 'https://rss.dw.com/rdf/rss-de-wirtschaft', 1, true, 'welt'],
  ['dw-alle', 'DW – Alle Nachrichten', 'allgemein', 'https://rss.dw.com/rdf/rss-de-all', 0.6, false, 'welt'],
  ['dlf-wirtschaft', 'Deutschlandfunk – Wirtschaft', 'wirtschaft', 'https://www.deutschlandfunk.de/wirtschaft-106.rss', 1, true, 'inland'],
  ['dlf-nachrichten', 'Deutschlandfunk – Nachrichten', 'allgemein', 'https://www.deutschlandfunk.de/nachrichten-100.rss', 0.6, false, null],
  ['zdf-heute', 'ZDFheute – Nachrichten', 'allgemein', 'https://www.zdf.de/rss/zdf/nachrichten', 0.7, true, null],
  ['orf-news', 'ORF – Nachrichten', 'ausland', 'https://rss.orf.at/news.xml', 0.7, true, 'europa'],
  ['srf-wirtschaft', 'SRF – Wirtschaft', 'welt', 'https://www.srf.ch/news/bnf/rss/1926', 0.9, true, 'europa'],
  // Wirtschafts- und Finanzmedien
  ['handelsblatt', 'Handelsblatt – Schlagzeilen', 'finanzen', 'https://www.handelsblatt.com/contentexport/feed/schlagzeilen', 0.9, true, null],
  ['wiwo', 'WirtschaftsWoche – Schlagzeilen', 'wirtschaft', 'https://www.wiwo.de/contentexport/feed/rss/schlagzeilen', 0.8, false, 'inland'],
  ['faz-wirtschaft', 'FAZ – Wirtschaft', 'wirtschaft', 'https://www.faz.net/rss/aktuell/wirtschaft/', 0.9, false, 'inland'],
  ['faz-finanzen', 'FAZ – Finanzen', 'finanzen', 'https://www.faz.net/rss/aktuell/finanzen/', 0.9, false, null],
  ['mm', 'manager magazin', 'finanzen', 'https://www.manager-magazin.de/news/index.rss', 0.7, false, null],
  ['ntv-wirtschaft', 'n-tv – Wirtschaft', 'finanzen', 'https://www.n-tv.de/wirtschaft/rss', 0.7, true, null],
  ['spiegel-wirtschaft', 'SPIEGEL – Wirtschaft', 'wirtschaft', 'https://www.spiegel.de/wirtschaft/index.rss', 0.8, true, 'inland'],
  ['spiegel-ausland', 'SPIEGEL – Ausland', 'ausland', 'https://www.spiegel.de/ausland/index.rss', 0.7, false, 'welt'],
  ['zeit-wirtschaft', 'ZEIT – Wirtschaft', 'wirtschaft', 'https://newsfeed.zeit.de/wirtschaft/index', 0.8, false, 'inland'],
  ['sz-wirtschaft', 'Süddeutsche Zeitung – Wirtschaft', 'wirtschaft', 'https://rss.sueddeutsche.de/rss/Wirtschaft', 0.8, false, 'inland'],
  ['welt-wirtschaft', 'WELT – Wirtschaft', 'wirtschaft', 'https://www.welt.de/feeds/section/wirtschaft.rss', 0.7, false, 'inland'],
  ['standard-wirtschaft', 'Der Standard – Wirtschaft', 'welt', 'https://www.derstandard.at/rss/wirtschaft', 0.8, false, 'europa'],
  ['nzz-wirtschaft', 'NZZ – Wirtschaft', 'welt', 'https://www.nzz.ch/wirtschaft.rss', 0.9, false, 'europa'],
  // Fachthemen
  ['heise', 'heise online – Top-News', 'technik', 'https://www.heise.de/rss/heise-top-atom.xml', 0.7, false, 'inland'],
  ['destatis', 'Statistisches Bundesamt – Pressemitteilungen', 'statistik', 'https://www.destatis.de/SiteGlobals/Functions/RSSFeed/DE/RSSNewsfeed/RSSNewsfeed.xml', 1, false, 'inland'],
  ['bundesbank', 'Deutsche Bundesbank – Presse', 'statistik', 'https://www.bundesbank.de/service/rss/de/633286/feed.rss', 1, false, 'inland'],
];

/** Katalog: { id, name, cat, url, weight, on, region } */
export const FEED_CATALOG = RAW.map(([id, name, cat, url, weight, on, region]) => ({ id, name, cat, url, weight, on, region: region ?? null }));

/** Empfohlene Auswahl für neue Installationen */
export const RECOMMENDED_FEEDS = FEED_CATALOG.filter((f) => f.on).map((f) => f.url);

/** Gültige Standardregionen (Schlüssel wie newsanalysis.js REGIONS) */
export const FEED_REGIONS = { inland: 'Inland', europa: 'Europa', usa: 'USA', asien: 'Asien', welt: 'Weltmarkt' };

/** Gewicht eigener (nicht katalogisierter) Feeds */
export const CUSTOM_WEIGHT = 0.6;

// Adressen vergleichen ohne Protokoll, „www.“ und abschließenden Schrägstrich
const norm = (u) => String(u ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
const BY_URL = new Map(FEED_CATALOG.map((f) => [norm(f.url), f]));

/**
 * Eintrag zu einer Adresse: aus dem Katalog oder als eigener Feed (Name = Rechnername). regions: Standardregionen der
 * Spielleitung je Adresse (settings.news.feedRegions) – sie gehen der Katalogangabe vor.
 */
export function feedInfo(url, regions = null) {
  const key = norm(url);
  const f = BY_URL.get(key);
  let own = null;
  if (regions && typeof regions === 'object') {
    for (const [u, r] of Object.entries(regions)) if (norm(u) === key && Object.hasOwn(FEED_REGIONS, r)) { own = r; break; }
  }
  if (f) return { ...f, region: own ?? f.region, custom: false };
  let host = String(url);
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* bleibt */ }
  return { id: null, name: host, cat: null, url, weight: CUSTOM_WEIGHT, on: false, region: own, custom: true };
}

/**
 * Standardregionen eigener Feeds prüfen (Admin-Menü, settings.js): { Adresse: Region }. Nur http(s)-Adressen (isUrl) und
 * bekannte Regionen; leere Region = keine (Eintrag entfällt). Ergebnis nach Adresse sortiert (stabiler Vergleich).
 */
export function cleanFeedRegions(v, { maxItems = 60, isUrl = () => true } = {}) {
  if (v === null || v === undefined || v === '') return {};
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Standardregion eigener Feeds: Zuordnung Adresse → Region erwartet');
  const out = {};
  for (const [k, r] of Object.entries(v)) {
    const url = String(k).trim().slice(0, 500);
    const reg = String(r ?? '').trim();
    if (!url || !reg) continue;
    if (!isUrl(url)) throw new Error('Standardregion eigener Feeds: nur http- oder https-Adressen erlaubt');
    if (!Object.hasOwn(FEED_REGIONS, reg)) throw new Error(`Standardregion eigener Feeds: unbekannte Region „${reg.slice(0, 20)}“`);
    out[url] = reg;
  }
  const keys = Object.keys(out).sort();
  if (keys.length > maxItems) throw new Error(`Standardregion eigener Feeds: höchstens ${maxItems} Einträge`);
  return Object.fromEntries(keys.map((k) => [k, out[k]]));
}

/**
 * Reihenfolge für das gestaffelte Abrufen: Feeds desselben Rechners nicht direkt hintereinander
 * (tagesschau hat mehrere Rubriken) – höflich gegenüber den Anbietern.
 */
export function interleaveByHost(urls) {
  const groups = new Map();
  for (const u of urls) {
    let h = '';
    try { h = new URL(u).hostname; } catch { /* egal */ }
    if (!groups.has(h)) groups.set(h, []);
    groups.get(h).push(u);
  }
  // immer vom Rechner mit den meisten offenen Feeds nehmen, aber nie zweimal derselbe hintereinander
  const out = [];
  const lists = [...groups.values()];
  let last = null;
  while (out.length < urls.length) {
    const open = lists.filter((l) => l.length).sort((a, b) => b.length - a.length);
    const pick = open.find((l) => l !== last) ?? open[0];
    out.push(pick.shift());
    last = pick;
  }
  return out;
}
