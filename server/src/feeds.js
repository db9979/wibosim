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

export const FEED_CATEGORIES = {
  wirtschaft: 'Wirtschaft Deutschland',
  welt: 'Weltwirtschaft',
  finanzen: 'Finanzen & Börse',
  ausland: 'Ausland & Geopolitik',
  technik: 'Technologie',
  statistik: 'Notenbanken & Statistik',
  allgemein: 'Allgemeine Nachrichten',
};

// [id, Name, Kategorie, Adresse, Gewicht, empfohlen]
const RAW = [
  // Öffentlich-rechtlich
  ['ts-wirtschaft', 'tagesschau – Wirtschaft', 'wirtschaft', 'https://www.tagesschau.de/wirtschaft/index~rss2.xml', 1, true],
  ['ts-ausland', 'tagesschau – Ausland', 'ausland', 'https://www.tagesschau.de/ausland/index~rss2.xml', 0.8, true],
  ['ts-inland', 'tagesschau – Inland', 'allgemein', 'https://www.tagesschau.de/inland/index~rss2.xml', 0.6, false],
  ['ts-welt', 'tagesschau – Weltwirtschaft', 'welt', 'https://www.tagesschau.de/wirtschaft/weltwirtschaft/index~rss2.xml', 1, false],
  ['ts-finanzen', 'tagesschau – Finanzen', 'finanzen', 'https://www.tagesschau.de/wirtschaft/finanzen/index~rss2.xml', 1, false],
  ['ts-unternehmen', 'tagesschau – Unternehmen', 'wirtschaft', 'https://www.tagesschau.de/wirtschaft/unternehmen/index~rss2.xml', 0.9, false],
  ['ts-konjunktur', 'tagesschau – Konjunktur', 'wirtschaft', 'https://www.tagesschau.de/wirtschaft/konjunktur/index~rss2.xml', 1, false],
  ['ts-technologie', 'tagesschau – Technologie', 'technik', 'https://www.tagesschau.de/wirtschaft/technologie/index~rss2.xml', 0.8, false],
  ['dw-wirtschaft', 'DW – Wirtschaft', 'welt', 'https://rss.dw.com/rdf/rss-de-wirtschaft', 1, true],
  ['dw-alle', 'DW – Alle Nachrichten', 'allgemein', 'https://rss.dw.com/rdf/rss-de-all', 0.6, false],
  ['dlf-wirtschaft', 'Deutschlandfunk – Wirtschaft', 'wirtschaft', 'https://www.deutschlandfunk.de/wirtschaft-106.rss', 1, true],
  ['dlf-nachrichten', 'Deutschlandfunk – Nachrichten', 'allgemein', 'https://www.deutschlandfunk.de/nachrichten-100.rss', 0.6, false],
  ['zdf-heute', 'ZDFheute – Nachrichten', 'allgemein', 'https://www.zdf.de/rss/zdf/nachrichten', 0.7, true],
  ['orf-news', 'ORF – Nachrichten', 'ausland', 'https://rss.orf.at/news.xml', 0.7, true],
  ['srf-wirtschaft', 'SRF – Wirtschaft', 'welt', 'https://www.srf.ch/news/bnf/rss/1926', 0.9, true],
  // Wirtschafts- und Finanzmedien
  ['handelsblatt', 'Handelsblatt – Schlagzeilen', 'finanzen', 'https://www.handelsblatt.com/contentexport/feed/schlagzeilen', 0.9, true],
  ['wiwo', 'WirtschaftsWoche – Schlagzeilen', 'wirtschaft', 'https://www.wiwo.de/contentexport/feed/rss/schlagzeilen', 0.8, false],
  ['faz-wirtschaft', 'FAZ – Wirtschaft', 'wirtschaft', 'https://www.faz.net/rss/aktuell/wirtschaft/', 0.9, false],
  ['faz-finanzen', 'FAZ – Finanzen', 'finanzen', 'https://www.faz.net/rss/aktuell/finanzen/', 0.9, false],
  ['mm', 'manager magazin', 'finanzen', 'https://www.manager-magazin.de/news/index.rss', 0.7, false],
  ['ntv-wirtschaft', 'n-tv – Wirtschaft', 'finanzen', 'https://www.n-tv.de/wirtschaft/rss', 0.7, true],
  ['spiegel-wirtschaft', 'SPIEGEL – Wirtschaft', 'wirtschaft', 'https://www.spiegel.de/wirtschaft/index.rss', 0.8, true],
  ['spiegel-ausland', 'SPIEGEL – Ausland', 'ausland', 'https://www.spiegel.de/ausland/index.rss', 0.7, false],
  ['zeit-wirtschaft', 'ZEIT – Wirtschaft', 'wirtschaft', 'https://newsfeed.zeit.de/wirtschaft/index', 0.8, false],
  ['sz-wirtschaft', 'Süddeutsche Zeitung – Wirtschaft', 'wirtschaft', 'https://rss.sueddeutsche.de/rss/Wirtschaft', 0.8, false],
  ['welt-wirtschaft', 'WELT – Wirtschaft', 'wirtschaft', 'https://www.welt.de/feeds/section/wirtschaft.rss', 0.7, false],
  ['standard-wirtschaft', 'Der Standard – Wirtschaft', 'welt', 'https://www.derstandard.at/rss/wirtschaft', 0.8, false],
  ['nzz-wirtschaft', 'NZZ – Wirtschaft', 'welt', 'https://www.nzz.ch/wirtschaft.rss', 0.9, false],
  // Fachthemen
  ['heise', 'heise online – Top-News', 'technik', 'https://www.heise.de/rss/heise-top-atom.xml', 0.7, false],
  ['destatis', 'Statistisches Bundesamt – Pressemitteilungen', 'statistik', 'https://www.destatis.de/SiteGlobals/Functions/RSSFeed/DE/RSSNewsfeed/RSSNewsfeed.xml', 1, false],
  ['bundesbank', 'Deutsche Bundesbank – Presse', 'statistik', 'https://www.bundesbank.de/service/rss/de/633286/feed.rss', 1, false],
];

/** Katalog: { id, name, cat, url, weight, on } */
export const FEED_CATALOG = RAW.map(([id, name, cat, url, weight, on]) => ({ id, name, cat, url, weight, on }));

/** Empfohlene Auswahl für neue Installationen */
export const RECOMMENDED_FEEDS = FEED_CATALOG.filter((f) => f.on).map((f) => f.url);

/** Gewicht eigener (nicht katalogisierter) Feeds */
export const CUSTOM_WEIGHT = 0.6;

// Adressen vergleichen ohne Protokoll, „www.“ und abschließenden Schrägstrich
const norm = (u) => String(u ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
const BY_URL = new Map(FEED_CATALOG.map((f) => [norm(f.url), f]));

/** Eintrag zu einer Adresse: aus dem Katalog oder als eigener Feed (Name = Rechnername) */
export function feedInfo(url) {
  const f = BY_URL.get(norm(url));
  if (f) return { ...f, custom: false };
  let host = String(url);
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* bleibt */ }
  return { id: null, name: host, cat: null, url, weight: CUSTOM_WEIGHT, on: false, custom: true };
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
