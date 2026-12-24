// Seiten des E-Ink-Infomonitors: Daten aus dem Spiel sammeln (Modell) und als SVG im Format 528 × 792 zeichnen.
// Nur fiktive Spieldaten (keine echten Nachrichtenfeeds, keine E-Mail-Adressen oder anderen Personendaten außer
// Spielernamen). Das Modell enthält alles, was auf dem Bild steht – sein Hash ist das ETag (eink/devices.js); die
// Uhrzeit „Stand“ gehört nicht dazu, damit ein unverändertes Bild nicht neu übertragen wird.
import { labelsSvg, bottomLeft } from './keylabels.js';
import { tzParts, isTradingDate } from '../calendar.js';
import { newsCat, NEWS_CATS } from '../../public/js/newscat.js';
import { qrMatrix } from '../../public/js/qr.js';
import { W, H, LEVELS } from './render.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { effSize, effWeight, crispText, SMALL, withFont, fontKey, minFont } from './textstyle.js';
import { indication, indexIndication, preMarket, dayBase, afterView } from '../offex.js';
import { INDEX_SYMBOLS } from '../world.js';
import { stakeTotal } from '../firmvalue.js';
import { noteState } from './notes.js';
import { catOf } from '../../public/js/notifycore.js';
import { liveModel, LIVE_PAGE_IDS, LIVE_RIGHT, LIVE_BODY, qrLink, qrBlock, viewPrefs, badge } from './livepages.js';
import { bizModel, BIZ_PAGE_IDS, BIZ_RIGHT, BIZ_BODY } from './bizpages.js';
import { moreModel, MORE_PAGE_IDS, MORE_HEAD, MORE_RIGHT, MORE_BODY, FAZIT_PAGE, AWARD_PAGE, nightPageOf } from './morepages.js';
import { LESE_PAGES } from './lesepages.js';
import { LAGE_PAGES } from './lagepages.js';
import { ZUSATZ_PAGES } from './zusatzpages.js';
import { AKT_PAGES } from './actpages.js';
/** Lese-, Lage-, Zusatz- und Aktionsseiten (lesepages.js, lagepages.js, zusatzpages.js, actpages.js): je Seite {title, head, model, right, body}; erst beim Aufruf nachschlagen (Kreisimport) */
const readPage = (id) => (Object.hasOwn(LESE_PAGES, id) ? LESE_PAGES[id] : Object.hasOwn(LAGE_PAGES, id) ? LAGE_PAGES[id] : Object.hasOwn(ZUSATZ_PAGES, id) ? ZUSATZ_PAGES[id] : Object.hasOwn(AKT_PAGES, id) ? AKT_PAGES[id] : null);
import { eventModel, EVENT_PAGE_IDS, EVENT_HEAD, EVENT_RIGHT, EVENT_BODY } from './eventpages.js';
import { actState, actHints, tipSvg, votesBody, votesRight, ACT_PAGE, ACT_HEAD } from './actions.js';
import { shadeDefs, areaPath, halo, shadeOf } from './shade.js';
import { LAND_PAGES, landSvg } from './landpages.js';

/**
 * Alle wählbaren Seiten. Die Reihenfolge ist die Standardreihenfolge auf dem Gerät und die Liste im Spiel (zuschaltbare Seiten
 * nach Themen). Eine entfernte Seite bleibt in PAGE_MOVED (devices.js) auf ihre Nachfolgerin abgebildet.
 */
export const PAGES = [
  // ab Werk eingeschaltet (DEFAULT_PAGES), in dieser Reihenfolge: Überblick zuerst, die oft leere Firmenseite zuletzt
  { id: 'markt', title: 'Markt & Depot' },
  { id: 'merkliste', title: 'Merkliste' },
  { id: 'meldungen', title: 'Meldungen & Termine' },
  { id: 'aufgaben', title: 'Aufgaben & Ligen' },
  { id: 'firma', title: 'Meine Firma & Clan' },
  // zuschaltbar – Börse & Depot
  { id: 'kurse', title: 'Kurse' },                            // Kursbilder der größten Depotwerte und der Merkliste (livepages.js)
  { id: 'gross', title: 'Großanzeige' },                      // ein Wert riesig: Depotwert oder ein Kürzel
  { id: 'depotdetail', title: 'Depot im Detail' },            // alle Positionen mit Einstand, G/V und Gewichtung (morepages.js)
  { id: 'orders', title: 'Orders & Risiko' },                 // offene Orders, Margin, Knock-out-Abstand (eventpages.js)
  { id: 'briefing', title: 'Morgen-Briefing' },               // vor der Eröffnung; in der Nachtruhe immer das Nachtbild
  { id: 'abendhandel', title: 'Abend- & Wochenendhandel' },   // nur außerhalb der Börsenzeit
  { id: 'abend', title: 'Abendbilanz' },                      // dein Tag nach Börsenschluss
  { id: 'woche', title: 'Wochenrückblick' },                  // nur nach Freitagsschluss bis zur Vorbörse (morepages.js)
  { id: 'saison', title: 'Saisonkurve' },                     // Depotwert der Saison gegen WIBO-10 und Nachbarn (zusatzpages.js)
  // Nachrichten & Termine
  { id: 'benachrichtigungen', title: 'Benachrichtigungen' },   // eigene Benachrichtigungen (unten, „Benachrichtigungen“)
  { id: 'boersennews', title: 'Börsennachrichten' },          // börsenrelevante Meldungen, eigene Werte zuerst (bizpages.js)
  { id: 'termine', title: 'Termine' },                        // Heute / Morgen / Diese Woche, eigene Werte zuerst (morepages.js)
  { id: 'berichtssaison', title: 'Berichtssaison' },          // nur in der Woche der Quartalszahlen (eventpages.js)
  { id: 'zeitung', title: 'Zeitung lesen' },                  // Schlussglocke und Firmen der Woche, Seiten als Unterseiten (lesepages.js)
  { id: 'bilder', title: 'Bilder des Tages' },                // Illustrationen des Tages groß, Diashow am Netzteil (bildpages.js)
  { id: 'steckbrief', title: 'Firmen-Steckbrief' },           // gewähltes Kürzel oder reihum Depot/Merkliste (lesepages.js)
  // Spiel & Gemeinschaft
  { id: 'rangliste', title: 'Rangliste & Liga' },             // Platz, Nachbarn mit Abstand, Top 3, Clan (morepages.js)
  { id: 'battle', title: 'Battle live' },                     // nur während eines laufenden Battles
  { id: 'chef', title: 'Chefbüro (Meine Firma)' },            // die eigene Spielerfirma; nur mit Firma (bizpages.js)
  { id: 'freunde', title: 'Clan & Freunde' },                 // Clan-Pinnwand und eigene Nachrichten, nur lesen (zusatzpages.js)
  { id: 'kampagne', title: 'Kampagne & HV live' },            // nur solange Kampagne oder Bieterkampf läuft (eventpages.js)
  { id: 'abstimmung', title: 'Abstimmungen (HV, Kampagnen)' }, // offene Abstimmungen, ab Firmware 1.5.0 per Taste (actions.js)
  { id: 'einladung', title: 'Battle-Einladungen' },           // annehmen/ablehnen per Taste (actpages.js)
  { id: 'tipps', title: 'Tippspiel' },                        // Prognose-Tippspiel und Montags-Tipp per Taste (actpages.js)
  { id: 'freigabe', title: 'Order freigeben' },               // im Spiel vorbereitete Order mit doppeltem Druck senden (actpages.js)
  { id: 'countdown', title: 'Countdown' },                    // nächste Eröffnung, Schlussauktion, Battle-Ende groß (actpages.js)
  // Wiborien
  { id: 'politik', title: 'Politik & Volk' },                 // Regierung, Umfragen, Abstimmungen, Volksstimmung (lagepages.js)
  { id: 'konjunktur', title: 'Konjunktur & Energie' },        // Leitzins, Inflation, Strom/Gas, Rohstoffe (lagepages.js)
  { id: 'karte', title: 'Karte von Wiborien' },               // Regionen, Sitze der Depot- und Merklistenwerte, Wetter (zusatzpages.js)
  // Wissen & Gerät
  { id: 'begriff', title: 'Begriff des Tages' },              // ein Glossarbegriff je Tag mit Beispiel am eigenen Depot (zusatzpages.js)
  { id: 'bedienung', title: 'Bedienung: Tasten' },   // Kurzanleitung zum Gerät, ändert sich nie
  { id: 'gesten', title: 'Bedienung: Gesten & Tipps' },   // zweiter Teil der Kurzanleitung
];
export const PAGE_IDS = PAGES.map((p) => p.id);
export const NOTE_PAGE = 'benachrichtigungen';
/** Seiten, die man selbst zuschaltet (ab Werk aus, kommen auch zu bestehenden Auswahlen nicht von selbst dazu) */
export const OPTIONAL_PAGES = [NOTE_PAGE, 'briefing', 'abend', 'kurse', 'gross', 'battle', 'abendhandel', 'bedienung', 'gesten', 'boersennews', 'chef', 'termine', 'rangliste', 'depotdetail', 'woche',
  'zeitung', 'steckbrief', 'politik', 'konjunktur', 'berichtssaison', 'orders', 'kampagne', 'abstimmung', 'karte', 'saison', 'freunde', 'begriff', 'bilder', 'einladung', 'tipps', 'freigabe', 'countdown'];
/** Nachtbild in der Nachtruhe (Tagesfazit oder Morgen-Briefing mit „Nachtruhe bis …“, morepages.js nightPageOf); keine wählbare Seite */
export const NIGHT_PAGE = 'nacht';
const HEAD = { markt: 'Markt & Depot', meldungen: 'Meldungen', firma: 'Meine Firma', aufgaben: 'Aufgaben & Ligen', merkliste: 'Merkliste', briefing: 'Morgen-Briefing', abend: 'Abendbilanz', kurse: 'Kurse', gross: 'Großanzeige', battle: 'Battle live', abendhandel: 'Außerbörslich', bedienung: 'Bedienung', gesten: 'Bedienung', boersennews: 'Börsennachrichten', chef: 'Chefbüro' };

const [K, D, L, WH] = LEVELS;   // Schwarz, Dunkelgrau, Hellgrau, Weiß
const PX = 26, RX = W - PX, CW = W - 2 * PX;   // Rand links/rechts, nutzbare Breite

// ---------------------------------------------------------------- Formatierung
const NF = [0, 1, 2].map((d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
const num = (x, d = 2) => (Number.isFinite(x) ? NF[d].format(x).replace('-', '−') : '–');
const sgn = (x, d = 2) => (Number.isFinite(x) ? `${Math.round(x * 10 ** d) > 0 ? '+' : Math.round(x * 10 ** d) < 0 ? '−' : '±'}${NF[d].format(Math.abs(x))}` : '–');
const pct = (x, d = 2) => (Number.isFinite(x) ? `${sgn(x, d)} %` : '–');
/** Veränderung, die gerundet null ist („±0,00 %“): außerhalb der Handelszeit ohne Aussage, wird dort weggelassen */
const flat = (x, d = 2) => Number.isFinite(x) && Math.round(x * 10 ** d) === 0;
const eur = (x, d = 0) => (Number.isFinite(x) ? `${num(x, d)} €` : '–');
const mio = (x) => (Number.isFinite(x) ? (Math.abs(x) >= 1e9 ? `${num(x / 1e9, 1)} Mrd.` : Math.abs(x) >= 1e6 ? `${num(x / 1e6, 1)} Mio.` : `${num(x / 1e3, 0)} Tsd.`) : '–');
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const hm = (ts, tz) => { const p = tzParts(ts, tz); return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`; };
const wd = (ts, tz) => { const p = tzParts(ts, tz); return WD[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()]; };
const sameDay = (a, b, tz) => { const x = tzParts(a, tz), y = tzParts(b, tz); return x.y === y.y && x.m === y.m && x.d === y.d; };
const when = (ts, now, tz) => (sameDay(ts, now, tz) ? hm(ts, tz) : `${wd(ts, tz)} ${hm(ts, tz)}`);
const dir = (x) => (x > 0.004 ? 1 : x < -0.004 ? -1 : 0);

// ---------------------------------------------------------------- Börsenstatus
export function marketStatus(g, now = Date.now()) {
  const tz = g.cfg.timezone;
  if (g.maintenance) return 'Wartung';
  const pv = g.phaseView();
  const ph = g.market.phase;
  if (pv.after) return `${pv.after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} bis ${hm(pv.afterEndsAt, tz)}`;
  if (ph === 'continuous') return `Handel bis ${hm(pv.closeAt, tz)}`;
  if (ph === 'preopen' || ph === 'opening') return `Vorbörse · Start ${hm(pv.openAt, tz)}`;
  if (ph === 'closing') return 'Schlussauktion';
  if (ph === 'vola') return 'Handelsunterbrechung';
  const open = pv.openAt;
  return Number.isFinite(open) ? `Börse zu · öffnet ${sameDay(open, now, tz) ? '' : `${wd(open, tz)} `}${hm(open, tz)}` : 'Börse geschlossen';
}

// ---------------------------------------------------------------- Modelle
function marketModel(g, p) {
  const idx = g.indices?.view?.().find((i) => i.id === 'WIBO10');
  const value = idx?.value ?? g.index().value, change = idx?.change ?? g.index().change;
  let line = (idx?.spark ?? []).filter(Number.isFinite);
  let ref = line[0] ?? null;
  let lineLabel = 'heute';
  if (line.length < 4) {
    const hist = g.indices?.detail?.('WIBO10')?.hist ?? [];
    line = hist.slice(-30).map((h) => h.v).filter(Number.isFinite);
    ref = null;
    lineLabel = line.length ? `${line.length} Handelstage` : '';
  }
  // höchstens 60 Punkte (Bildbreite), gerundet: ändert sich nur, wenn sich der Verlauf sichtbar ändert
  const step = Math.max(1, Math.ceil(line.length / 60));
  const pts = line.filter((_, i) => i % step === 0 || i === line.length - 1).map((v) => Math.round(v));
  const pf = g.portfolio(p);
  const own = pf.positions.filter((x) => Number.isFinite(x.dayChange)).sort((a, b) => Math.abs(b.dayChange) - Math.abs(a.dayChange));
  const names = new Map(g.listed().map((s) => [s.symbol, s.name]));
  let movers, moversOwn = false;
  if (own.length >= 2) { moversOwn = true; movers = own.slice(0, 4).map((x) => ({ sym: x.symbol, name: names.get(x.symbol) ?? '', ch: Math.round(x.dayChange * 10) / 10 })); }
  else {
    movers = g.tickers().filter((t) => t.kind === 'stock' && Number.isFinite(t.change)).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 4)
      .map((t) => ({ sym: t.symbol, name: t.name, ch: Math.round(t.change * 10) / 10 }));
  }
  return {
    status: marketStatus(g), value: Math.round(value), change: Math.round(change * 100) / 100, line: pts, ref: ref === null ? null : Math.round(ref), lineLabel,
    equity: Math.round(pf.equity), dayPct: Math.round(pf.dayPnLPct * 100) / 100, dayEur: Math.round(pf.dayPnL), movers, moversOwn,
  };
}

const CAL_TAG = { earnings: 'Zahlen', exdiv: 'Dividende', macro: 'Konjunktur', cb: 'Zinsen', bill: 'Abstimmung', politics: 'Politik', election: 'Wahl', law: 'Gesetz', auction: 'Auktion', season: 'Saison', expiry: 'Fälligkeit', agm: 'HV', split: 'Split', merger: 'Fusion', spinoff: 'Abspaltung', takeover: 'Übernahme', rating: 'Rating', bond: 'Anleihe', corporate: 'Firma', ipo: 'Börsengang' };
const BIG_KINDS = new Set(['cb', 'election', 'bill', 'earnings', 'agm', 'law', 'macro', 'season', 'merger', 'takeover', 'politics']);

/** Werte im Depot (long und short) und die eigene Firma */
function heldSet(g, p) {
  const held = new Set(Object.entries(p.positions ?? {}).filter(([, x]) => x && x.qty !== 0).map(([s]) => s));
  let firm = null;
  try { firm = g.firm?.firmOf?.(p.id); } catch { firm = null; }
  if (firm?.symbol) held.add(firm.symbol);
  return held;
}
/** Zahlungsschwierigkeiten einer Firma (npcdistress.js): bei eigenen Werten immer zuerst */
const isDistress = (n) => /^distress-\d/.test(String(n.id ?? ''));
/** Mehrere Eigengeschäfte von Vorständen (Directors' Dealings, npcdeals.js) zu einer Schlagzeile bündeln, je Kürzel einmal */
function foldDealings(items, held) {
  const dd = items.filter((n) => /^Directors' Dealings:/.test(n.title) && n.symbol);
  if (dd.length < 2) return items;
  const syms = new Map();
  for (const n of dd) {
    const e = syms.get(n.symbol) ?? { buy: false, sell: false, held: held.has(n.symbol) };
    if (/ kauft /.test(n.title)) e.buy = true; else e.sell = true;
    syms.set(n.symbol, e);
  }
  const list = [...syms].sort((a, b) => b[1].held - a[1].held);
  const names = (f) => { const x = list.filter(([, e]) => f(e)).map(([s]) => s); return x.length > 4 ? `${x.slice(0, 3).join(', ')} und ${x.length - 3} weitere` : x.join(', '); };
  const buy = names((e) => e.buy), sell = names((e) => e.sell);
  const one = { ...dd[0], symbol: list[0][0], affected: [], title: `Vorstände handeln eigene Aktien: ${[buy ? `Käufe bei ${buy}` : '', sell ? `Verkäufe bei ${sell}` : ''].filter(Boolean).join(', ')}` };
  const rest = items.filter((n) => !dd.includes(n));
  rest.splice(items.indexOf(dd[0]), 0, one);
  return rest;
}
/** Schlagzeilen nach Wichtigkeit: Zahlungsschwierigkeiten eigener Werte, Ad-hoc zu eigenen Werten, eigene Werte, Ad-hoc, Rest (sonst neueste zuerst) */
function rankNews(items0, held, tz, k) {
  const items = foldDealings(items0, held);
  const mine = (n) => (n.symbol && held.has(n.symbol)) || (n.affected ?? []).some((s) => held.has(s));
  const adhoc = (n) => /Ad-hoc/i.test(String(n.source ?? ''));
  const over = new Set(items.filter((n) => /^distress-ok-/.test(String(n.id ?? ''))).map((n) => n.symbol));   // schon gerettet
  const score = (n) => (isDistress(n) && mine(n) && !over.has(n.symbol) ? 4 : adhoc(n) && mine(n) ? 3 : mine(n) ? 2 : adhoc(n) ? 1 : 0);
  return items.map((n, i) => ({ n, i })).sort((a, b) => score(b.n) - score(a.n) || a.i - b.i).slice(0, k).map(({ n }) => {
    const tags = [hm(n.ts, tz)];
    if (adhoc(n)) tags.push('Ad-hoc');
    tags.push(mine(n) ? 'eigener Wert' : NEWS_CATS[newsCat(n)]?.label ?? 'Spielwelt');
    return { meta: tags.join(' · '), title: String(n.title).slice(0, 160) };
  });
}

function newsModel(g, p, now) {
  const tz = g.cfg.timezone;
  const held = heldSet(g, p);
  const items = (g.news ?? []).filter((n) => n && n.real !== true && n.title && Number.isFinite(n.ts) && now - n.ts < 3 * 86_400_000).slice(0, 80);
  const top = rankNews(items, held, tz, 3);
  const cal = g.calendar(p).items.filter((i) => i.ts >= now - 60_000);
  const nextIdx = cal.findIndex((i) => BIG_KINDS.has(i.kind) && (i.kind !== 'earnings' || held.has(i.symbol)));
  const nx = nextIdx >= 0 ? cal[nextIdx] : cal[0] ?? null;
  const week = cal.filter((i) => i !== nx && i.ts < now + 7 * 86_400_000 && i.kind !== 'auction')
    .sort((a, b) => (held.has(b.symbol) ? 1 : 0) - (held.has(a.symbol) ? 1 : 0) || a.ts - b.ts).slice(0, 5).sort((a, b) => a.ts - b.ts)
    .map((i) => ({ when: when(i.ts, now, tz), title: String(i.title).slice(0, 90), tag: CAL_TAG[i.kind] ?? '' }));
  return {
    // Kopfzeile: Datum statt Uhrzeit (die Uhrzeit des Stands steht in der Fußzeile)
    clock: dmy(now, tz),
    next: nx ? { when: `${wd(nx.ts, tz).toUpperCase()} ${hm(nx.ts, tz)}`, title: String(nx.title).slice(0, 120), detail: String(nx.detail ?? '').slice(0, 120) } : null,
    news: top, week,
  };
}

const STATUS_LBL = { startup: 'Start-up', ipo: 'im Börsengang', listed: 'Börsennotiert', closed: 'geschlossen' };
function firmModel(g, p) {
  const out = { day: g.day, firm: null, clan: null };
  let pf = null;
  try { pf = g.firm?.firmOf?.(p.id) ?? null; } catch { pf = null; }
  if (pf) {
    const s = g.firm.stockOf(pf);
    const f = s?.fund;
    const listed = pf.status === 'listed';
    const qs = f?.quarters ?? [];   // Umsatz der Quartalszahlen in Mio. €
    const q1 = qs.at(-1), q0 = qs.at(-2);
    let rank = null, of = 0, gap = null;
    if (listed) {
      try {
        const rows = g.firm.ranking();
        of = rows.length;
        const i = rows.findIndex((r) => r.id === pf.id);
        if (i >= 0) { rank = rows[i].rank ?? i + 1; if (i > 0 && Number.isFinite(rows[i - 1].score) && Number.isFinite(rows[i].score)) gap = rows[i - 1].score - rows[i].score; }
      } catch { /* Rangliste nicht verfügbar */ }
    }
    const qd = Number(g.cfg.quarterDays) || 63;
    const left = f ? Math.max(0, f.nextEarningsDay - g.day) : null;
    let rating = null;
    try { rating = f?.cr ? g.credit?.ratingOf?.(pf.symbol) ?? null : null; } catch { rating = null; }
    let val = null;
    if (!listed && s) { try { val = stakeTotal(g.firm, pf, s); } catch { val = null; } }   // wie im Depot (firmvalue.js)
    out.firm = {
      name: pf.name, symbol: pf.symbol, status: STATUS_LBL[pf.status] ?? pf.status, rating: rating ?? (f?.cr ? '–' : null), rank, of, gap: Number.isFinite(gap) ? Math.round(gap * 10) / 10 : null,
      price: listed && s ? s.last : null, priceCh: listed && s ? Math.round((s.last / s.prevClose - 1) * 1000) / 10 : null, valuation: Number.isFinite(val) ? Math.round(val) : null,
      revenue: Number.isFinite(q1?.revenue) ? q1.revenue * 1e6 : null, revCh: q1?.revenue && q0?.revenue ? Math.round((q1.revenue / q0.revenue - 1) * 100) : null,
      trust: Number.isFinite(pf.trust) ? Math.round(pf.trust * 100) : null, misses: pf.misses ?? 0,
      qDay: left === null ? null : Math.max(0, Math.min(qd, qd - left)), qd, left,
      board: g.firm.boardOpen?.(pf) ? 'Vorstandssitzung offen – Entscheidung fällig' : 'Vorstand: nächste Sitzung nach dem Bericht',
    };
  }
  const c = g.clubs?.clubOf?.(p.id);
  if (c) {
    const rk = g.clubs.ranking();
    const me = rk.find((x) => x.id === c.id);
    const acc = g.clubs.fundAcc(c);
    const nav = acc ? g.clubs.nav(acc) : null;
    out.clan = {
      name: c.name, tag: c.tag, members: c.members.length, rank: me?.rank ?? null, of: rk.filter((x) => x.rank).length,
      nav: Number.isFinite(nav) ? Math.round(nav * 100) / 100 : null, navPct: Number.isFinite(nav) ? Math.round((nav / 100 - 1) * 1000) / 10 : null,
      ret: Number.isFinite(me?.scorePct ?? me?.returnPct) ? Math.round((me.scorePct ?? me.returnPct) * 10) / 10 : null,
    };
  }
  return out;
}

function tasksModel(g, p, now, memo) {
  const tz = g.cfg.timezone;
  const lg = g.prog.league(p);
  const me = lg.table.find((r) => r.me);
  const pos = me?.pos ?? null;
  // Platz vom Vortag (eink/devices.js merkt ihn sich je Spieler und Handelstag)
  const prev = memo?.(pos) ?? null;
  const q = g.prog.quests(p);
  const bt = g.bat?.active?.(p.id);
  let battle = null;
  if (bt) {
    const v = g.bat.view(bt, p.id);
    const meA = bt.a === p.id;
    const oppId = meA ? bt.b : bt.a;
    const opp = g.players.get(oppId)?.name ?? 'Rivale';
    const mine = meA ? v.aReturn : v.bReturn, theirs = meA ? v.bReturn : v.aReturn;
    battle = { opp: String(opp).slice(0, 24), mine: Math.round(mine * 10) / 10, theirs: Math.round(theirs * 10) / 10, ends: Number.isFinite(v.endsAt) ? when(v.endsAt, now, tz) : '' };
  }
  return {
    level: q.level, tier: lg.tier, pos, n: lg.rated, promote: lg.promote, change: pos && prev ? prev - pos : null,
    minTrades: g.cfg.minTradesRanked,
    quests: q.daily.slice(0, 4).map((x) => ({ text: String(x.text).slice(0, 80), n: x.n ?? 1, progress: Math.min(x.n ?? 1, x.progress ?? 0), done: !!x.done, xp: x.xp ?? 0 })),
    battle,
  };
}

// Merkliste: WATCH_ROWS Zeilen je Seite (Groß und Sehr groß weniger, rowsFor); mehr Werte stehen auf Folgeseiten (Unterseiten
// „2/3“, subpages.js), statt „+N weitere“ – nur hinter der letzten Folgeseite (PART_MAX) bleibt der Hinweis
export const WATCH_ROWS = 6;
/** höchstens so viele Seiten einer Liste (Übersicht und Folgeseiten; Platz im Flash des Geräts, subpages.js SUB_MAX + 1) */
export const PART_MAX = 6;
/** Zeilen je Seite nach Schriftgröße: Normal base, Groß eine weniger, Sehr groß zwei weniger (mindestens 3) */
export const rowsFor = (base, font) => Math.max(3, base - (font === 'sehrgross' ? 2 : font === 'gross' ? 1 : 0));
/** Ausschnitt einer Liste für Seite part (0 = Übersicht): {list, part: {k, n}} – n = Anzahl der Seiten (höchstens PART_MAX) */
export function partOf(all, per, part = 0) {
  const n = Math.max(1, Math.min(PART_MAX, Math.ceil(all.length / per)));
  const k = Math.max(0, Math.min(n - 1, part | 0));
  return { list: all.slice(k * per, (k + 1) * per), part: { k: k + 1, n }, rest: k === n - 1 ? Math.max(0, all.length - n * per) : 0 };
}
const LIVE_PHASES = ['opening', 'continuous', 'closing', 'vola'];
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
/** Tagesverlauf aus den Minutenkerzen der letzten Sitzung (Eröffnung bis Schluss), höchstens 28 Punkte */
function dayLine(g, s) {
  if (s.allDay) {   // rund um die Uhr (WiboCoin): die letzten 24 Stunden statt der Börsensitzung
    const all = (s.candles ?? []).filter((c) => Number.isFinite(c.c));
    const end = all.at(-1)?.t ?? 0;
    const cs = all.filter((c) => c.t >= end - 86_400_000);
    if (cs.length < 3) return [];
    const step = Math.max(1, Math.ceil(cs.length / 28));
    return cs.filter((_, i) => i % step === 0 || i === cs.length - 1).map((c) => r2(c.c));
  }
  const from = (g.market?.openedAt || 0) - (Number(g.cfg?.candleMs) || 0), close = g.market?.lastCloseAt || 0;   // Kerzen sind auf candleMs abgerundet
  const to = close > from ? close + 60_000 : Infinity;
  const cs = (s.candles ?? []).filter((c) => c.t >= from && c.t <= to && Number.isFinite(c.c));
  if (cs.length < 3) return [];
  const step = Math.max(1, Math.ceil(cs.length / 28));
  return cs.filter((_, i) => i % step === 0 || i === cs.length - 1).map((c) => r2(c.c));
}
function watchModel(g, p, ctx = {}) {
  const syms = (p.watch ?? []).filter((x) => { const s = g.stocks.get(x); return s && !s.delisted; });
  const live = LIVE_PHASES.includes(g.market?.phase);
  const pre = !live && preMarket(g);
  const pt = partOf(syms, rowsFor(WATCH_ROWS, ctx.font), ctx.part);
  let anyInd = false, anyClose = false, anyAh = '';
  const items = pt.list.map((sym) => {
    const s = g.stocks.get(sym);
    const qty = p.positions?.[sym]?.qty ?? 0;
    let px = s.last, ch = s.prevClose > 0 ? (s.last / s.prevClose - 1) * 100 : null, tag = '';
    // außerhalb des Handels: außerbörslicher Kurs wie auf „Kurse“ (gekennzeichnet), sonst die Indikation (Platz: „Ind.“)
    const ah = pre && !s.allDay ? afterView(s) : null;
    if (ah) { px = ah.price; ch = ah.change; tag = 'außerb.'; anyAh = ah.venue === 'weekend' ? 'Wo.-Ende' : 'abends'; }
    else if (pre && !s.allDay) {
      const ind = indication(g, s);
      if (ind) { px = ind.price; ch = ind.change; tag = 'Ind.'; anyInd = true; }
      else { px = s.close > 0 ? s.close : s.last; ch = s.prevClose > 0 ? (px / s.prevClose - 1) * 100 : null; tag = 'Schluss'; anyClose = true; }
    }
    return {
      sym, name: String(s.name ?? '').slice(0, 60), px: r2(px), ch: Number.isFinite(ch) ? Math.round(ch * 100) / 100 : null, tag,
      unit: s.kind === 'bond' ? '' : '€', held: qty > 0 ? 'Depot' : qty < 0 ? 'Short' : '',
      line: dayLine(g, s), ref: live && s.prevClose > 0 ? r2(s.prevClose) : null,
    };
  });
  const note = !syms.length ? '' : live ? 'Kurse und Veränderung heute'
    : anyInd ? (anyAh ? `Ind. = vorauss. Eröffnung · außerb. = ${anyAh}` : 'Ind. = voraussichtliche Eröffnung (Indikation)') : anyAh ? 'Außerbörsliche Kurse zum Schlusskurs' : anyClose ? 'Schlusskurse · Veränderung zum Vortag' : 'Letzte Kurse';
  return { status: marketStatus(g), total: syms.length, more: pt.rest, part: pt.part, from: (pt.part.k - 1) * rowsFor(WATCH_ROWS, ctx.font) + 1, note, items };
}

// ---------------------------------------------------------------- Morgen-Briefing (auch Nachtbild) und Abendbilanz
const HOUR = 3_600_000;
export const BRIEF_ROWS = 5;
const dmy = (ts, tz) => { const p = tzParts(ts, tz); return `${wd(ts, tz)} ${p.d}.${p.m}.`; };
/** „in 9 Std. 20 Min.“ – über einer Stunde auf 10 Minuten gerundet (weniger neue Bilder) */
function countdown(ms) {
  if (!(ms > 0)) return '';
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `in ${min} Min.`;
  if (min >= 48 * 60) return `in ${Math.round(min / 1440)} Tagen`;
  const r = Math.round(min / 10) * 10, h = Math.floor(r / 60), m = r % 60;
  return `in ${h} Std.${m ? ` ${m} Min.` : ''}`;
}
/** Kurszeile: im Handel Kurs und Tagesveränderung, sonst vorbörsliche Indikation (Ind.) bzw. Schlusskurs */
function quoteRow(g, p, sym, live) {
  const s = g.stocks.get(sym);
  const qty = p.positions?.[sym]?.qty ?? 0;
  let px = s.last, ch = s.prevClose > 0 ? (s.last / s.prevClose - 1) * 100 : null, tag = '';
  if (!live && !s.allDay) {
    const ind = indication(g, s);
    if (ind) { px = ind.price; ch = ind.change; tag = 'Ind.'; }
    else { px = s.close > 0 ? s.close : s.last; ch = s.prevClose > 0 ? (px / s.prevClose - 1) * 100 : null; tag = 'Schluss'; }
  }
  return {
    sym, name: String(s.name ?? '').slice(0, 60), px: r2(px), ch: Number.isFinite(ch) ? Math.round(ch * 100) / 100 : null, tag,
    unit: s.kind === 'bond' ? '' : '€', held: qty > 0 ? 'Depot' : qty < 0 ? 'Short' : '',
  };
}

/**
 * Morgen-Briefing: vorbörsliche Indikation der Depot- und Merklistenwerte, wichtigste Meldung seit Börsenschluss, Termine des
 * (nächsten) Handelstags für eigene Werte sowie Konjunktur und Zentralbank, Countdown bis zur Eröffnung. In der Nachtruhe ist
 * es das Nachtbild (rest = „Nachtruhe bis 7:00“).
 */
function briefingModel(g, p, now, rest) {
  const tz = g.cfg.timezone;
  const ph = g.market?.phase;
  const live = LIVE_PHASES.includes(ph);
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  const held = heldSet(g, p);
  const ok = (sym) => { const s = g.stocks?.get(sym); return !!s && !s.delisted; };
  const val = (sym) => Math.abs((p.positions?.[sym]?.qty ?? 0) * (g.stocks.get(sym)?.last ?? 0));
  const depot = Object.entries(p.positions ?? {}).filter(([sym, x]) => x && x.qty !== 0 && ok(sym)).map(([sym]) => sym).sort((a, b) => val(b) - val(a));
  const syms = [...new Set([...depot, ...(p.watch ?? []).filter(ok)])];
  const rows = syms.slice(0, BRIEF_ROWS).map((sym) => quoteRow(g, p, sym, live));
  let idx = null;
  try {
    const base = g.index();
    const r = live ? null : indexIndication(g, [...INDEX_SYMBOLS].map((x) => g.stocks.get(x)).filter((s) => s && s.kind === 'stock'));
    if (Number.isFinite(base?.value)) idx = { value: Math.round(r ? base.value * r.factor : base.value), idxCh: Math.round((r ? r.change : base.change) * 100) / 100, tag: r ? 'Ind.' : live ? 'heute' : 'Schluss' };
  } catch { idx = null; }
  // wichtigste Meldung seit Börsenschluss (eigene Werte und Ad-hoc zuerst)
  const since = !live && g.market?.lastCloseAt ? Math.min(g.market.lastCloseAt, now) : now - 16 * HOUR;
  const fresh = (g.news ?? []).filter((n) => n && n.real !== true && n.title && Number.isFinite(n.ts) && n.ts >= since && n.ts <= now).slice(0, 80);
  const news = rankNews(fresh, held, tz, 1)[0] ?? null;
  // Termine des Handelstags, für den das Briefing gilt
  const dayTs = live || ph === 'preopen' || !Number.isFinite(pv.openAt) ? now : pv.openAt;
  const watch = new Set(p.watch ?? []);
  const mine = (i) => !!i.symbol && (held.has(i.symbol) || watch.has(i.symbol));
  let cal = [];
  try { cal = g.calendar?.(p)?.items ?? []; } catch { cal = []; }
  const dates = cal.filter((i) => Number.isFinite(i.ts) && i.ts >= now - HOUR && sameDay(i.ts, dayTs, tz) && i.kind !== 'auction' && (mine(i) || i.kind === 'macro' || i.kind === 'cb'))
    .sort((a, b) => (mine(b) ? 1 : 0) - (mine(a) ? 1 : 0) || a.ts - b.ts).slice(0, 4).sort((a, b) => a.ts - b.ts)
    .map((i) => ({ when: hm(i.ts, tz), title: String(i.title).slice(0, 90), tag: CAL_TAG[i.kind] ?? '', mine: mine(i) }));
  let open;
  if (live) open = { title: marketStatus(g, now), countdown: '' };
  else if (Number.isFinite(pv.openAt) && pv.openAt > now) open = { title: `Eröffnung ${sameDay(pv.openAt, now, tz) ? 'heute' : wd(pv.openAt, tz)} ${hm(pv.openAt, tz)}`, countdown: countdown(pv.openAt - now), at: pv.openAt };
  else open = { title: marketStatus(g, now), countdown: '' };
  return { rest: rest ?? null, day: dmy(dayTs, tz), live, open, idx, rows, more: syms.length - rows.length, news, dates };
}

/**
 * Abendbilanz: dein Tag (Depot ±, Rendite), beste und schlechteste Position, erledigte Tagesaufgaben mit XP und die
 * Veränderung des Ligaplatzes. Während des Handels als Zwischenstand, am Wochenende für den letzten Handelstag.
 */
function eveningModel(g, p, now, memo) {
  const tz = g.cfg.timezone;
  const ph = g.market?.phase;
  const live = LIVE_PHASES.includes(ph) || ph === 'preopen';
  const tp = tzParts(now, tz);
  const today = isTradingDate(tp.y, tp.m, tp.d) && tp.hh >= 12;
  const pf = g.portfolio(p);
  const pos = pf.positions.filter((x) => Number.isFinite(x.dayChange)).map((x) => {
    const s = g.stocks.get(x.symbol);
    return { sym: x.symbol, name: String(s?.name ?? '').slice(0, 60), ch: Math.round(x.dayChange * 100) / 100, eur: Math.round(x.qty * ((s?.last ?? 0) - (s ? dayBase(s) : 0))) };   // gleiche Basis wie dayChange (offex.js)
  }).sort((a, b) => b.eur - a.eur);
  let quests = null, level = null;
  try {
    const q = g.prog.quests(p);
    const done = q.daily.filter((x) => x.done);
    quests = { done: done.length, of: q.daily.length, xp: done.reduce((a, x) => a + (x.xp ?? 0), 0) };
    level = q.level;
  } catch { quests = null; }
  let league = null;
  try {
    const lg = g.prog.league(p);
    const posn = lg.table.find((r) => r.me)?.pos ?? null;
    const prev = memo?.(posn) ?? null;
    league = { tier: lg.tier, pos: posn, n: lg.rated, change: posn && prev ? prev - posn : null };
  } catch { league = null; }
  let idxCh = null;
  try { idxCh = Math.round(g.index().change * 100) / 100; } catch { idxCh = null; }
  return {
    label: live ? 'Zwischenstand' : today ? dmy(now, tz) : 'Letzter Handelstag', live,
    equity: Math.round(pf.equity), dayEur: Math.round(pf.dayPnL), dayPct: Math.round(pf.dayPnLPct * 100) / 100, ret: Math.round(pf.returnPct * 100) / 100,
    best: pos[0] ?? null, worst: pos.length > 1 ? pos.at(-1) : null, positions: pos.length, quests, level, league, idxCh,
  };
}

/**
 * Aktionen per Taste (ab Firmware 1.5.0, actions.js): sichtbarer Zustand der Seite; ctx.act = Gerät kann Aktionen
 * (dann Tastenhinweise im Bild). Fristen nach der Spieluhr.
 */
function actModel(g, p, id, ctx) {
  const st = actState(g, p, id, g.clock?.now?.() ?? ctx.now ?? Date.now());
  if (!st) return id === ACT_PAGE ? { n: 0, open: 0, cur: null, list: [], more: 0, hints: null } : null;
  return { ...st.view, hints: ctx.act ? actHints(st) : null };
}

/**
 * Modell einer Seite. ctx: { index, count, battery, wifi (Text), update (Text zur Firmware), memo(pos) → Vortagsplatz }.
 * @returns {{id: string, head: string, data: any, foot: {index: number, count: number, battery: number|null}}}
 */
export function buildModel(g, p, id, ctx = {}) {
  const vp = viewPrefs(p);
  const m = withFont(vp.font, () => buildModelIn(g, p, id, { ...ctx, font: vp.font, part: ctx.part ?? 0 }));
  // Schriftgröße und Querformat gehören zum Bild (Hash = ETag): eine Änderung lädt alle Seiten neu
  if (vp.font !== 'normal') m.font = vp.font;
  if (vp.land !== 'aus' && LAND_PAGES.includes(id)) m.land = vp.land;
  return m;
}
function buildModelIn(g, p, id, ctx) {
  const now = ctx.now ?? Date.now();
  const data = id === 'markt' ? marketModel(g, p) : id === 'meldungen' ? newsModel(g, p, now) : id === 'firma' ? firmModel(g, p)
    : id === 'merkliste' ? watchModel(g, p, ctx) : id === 'briefing' ? briefingModel(g, p, now, ctx.rest) : id === 'abend' ? eveningModel(g, p, now, ctx.memo)
      : LIVE_PAGE_IDS.includes(id) ? liveModel(g, p, id, now) : BIZ_PAGE_IDS.includes(id) ? bizModel(g, p, id, now, ctx)
        : EVENT_PAGE_IDS.includes(id) ? eventModel(g, p, id, now) : MORE_PAGE_IDS.includes(id) || id === FAZIT_PAGE || id === AWARD_PAGE ? moreModel(g, p, id, now, ctx) : readPage(id) ? readPage(id).model(g, p, now, ctx) : id === ACT_PAGE ? actModel(g, p, id, ctx) : id === 'bedienung' || id === 'gesten' ? { v: 1 } : tasksModel(g, p, now, ctx.memo);
  // Morgen-Briefing (auch als Nachtbild): Tagestipp des Prognose-Tippspiels; Tastenhinweise nur für fähige Geräte (actions.js)
  if (id === 'briefing') data.tip = actModel(g, p, id, ctx);
  return { id, head: HEAD[id] ?? MORE_HEAD[id] ?? readPage(id)?.head ?? EVENT_HEAD[id] ?? (id === ACT_PAGE ? ACT_HEAD : undefined), data, foot: { index: ctx.index ?? 1, count: ctx.count ?? PAGES.length, battery: Number.isFinite(ctx.battery) ? Math.round(ctx.battery / 5) * 5 : null, wifi: ctx.wifi ?? null, update: ctx.update ?? null, ...(ctx.sleep && !bottomLeft(ctx.keys) ? { sleep: true } : {}), ...(ctx.keys ? { keys: ctx.keys } : {}) } };
}

// ---------------------------------------------------------------- SVG-Bausteine
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * Text. Regeln für kleine Schrift (textstyle.js): nie unter der Mindestgröße der Einstellung „Schriftgröße“, klein angelegte
 * Texte halbfett und schwarz (Hellgrau gibt es für Text nicht: auf dunklem Grund wird es Weiß), bis 20 px ohne
 * Kantenglättung und auf ganzen Pixeln.
 */
let edge = { l: 0, r: 0 };   // Ränder für T (0 = Seitenränder PX/RX; Querformat setzt eigene, withEdges)
/** fn mit anderen Rändern für T ausführen (Querformat, landpages.js) */
export function withEdges(l, r, fn) {
  const prev = edge;
  edge = { l, r };
  try { return fn(); } finally { edge = prev; }
}
function T(x, y, s0, { size = 16, w = 400, c = K, a = 'start', fam = 'Inter', ls = 0 } = {}) {
  const fs = effSize(size), small = size < SMALL;
  // Sicherheitsnetz für größere Schrift: Text, der über den Seitenrand liefe, wird gekürzt (nur links-/rechtsbündig)
  let s = s0;
  const el = edge.l || PX - 4, er = edge.r || RX + 4;
  const opt = { family: fam, weight: w, spacing: ls };
  if (a === 'start' && Number(x) < er && textWidth(s, size, opt) > er - Number(x)) s = fit(s, size, er - Number(x), opt);
  else if (a === 'end' && Number(x) > el && textWidth(s, size, opt) > Number(x) - el) s = fit(s, size, Number(x) - el, opt);
  const fw = fam === 'Inter' ? effWeight(size, w) : w;
  const fc = c === L ? WH : small && c === D ? K : c;
  const crisp = crispText(fs);
  const px = crisp ? Math.round(Number(x)) : x, py = crisp ? Math.round(Number(y)) : y;
  return `<text x="${px}" y="${py}" font-family="${fam}" font-size="${fs}" font-weight="${fw}" fill="${fc}"${a !== 'start' ? ` text-anchor="${a}"` : ''}${ls ? ` letter-spacing="${ls}"` : ''}${crisp ? ' text-rendering="optimizeSpeed"' : ''}>${esc(s)}</text>`;
}
/** Abschnittsüberschrift links (Versalien) und Zusatz rechts; der Zusatz wird gekürzt bzw. entfällt, wenn der Platz fehlt */
function headPair(o, y, text, right = '', { x0 = PX, x1 = RX } = {}) {
  const left = text.toUpperCase();
  o.push(T(x0, y, fit(left, 14, x1 - x0, { weight: 700, spacing: 0.6 }), { size: 14, w: 700, ls: 0.6 }));
  const room = x1 - x0 - textWidth(left, 14, { weight: 700, spacing: 0.6 }) - 16;
  if (right && room >= 50) o.push(T(x1, y, fit(right, 14, room, { weight: 600 }), { size: 14, w: 600, a: 'end' }));
}
/** Zeilenabstand für umbrochenen Text der Größe size (angelegt n), mit größerer Mindestschrift entsprechend weiter */
const lh = (size, n) => Math.max(n, effSize(size) + 5);
const R = (x, y, w, h, { fill = 'none', stroke = 'none', sw = 0, r = 0 } = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${sw ? ` stroke="${stroke}" stroke-width="${sw}"` : ''}/>`;
const Ln = (x1, y1, x2, y2, c = K, sw = 1, dash = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
/** Dreieck ▲/▼ (Grundlinie y, Größe s) */
function tri(x, y, s, up, c = K) {
  const h = s * 0.8;
  return up ? `<path d="M${x} ${y} L${x + s} ${y} L${x + s / 2} ${y - h} Z" fill="${c}"/>` : `<path d="M${x} ${y - h} L${x + s} ${y - h} L${x + s / 2} ${y} Z" fill="${c}"/>`;
}
/** Veränderung mit Dreieck; liefert {svg, w} */
function delta(x, y, value, text, size, { w = 700, c = K, a = 'start' } = {}) {
  const d = dir(value);
  const ts = Math.round(size * 0.62), gap = Math.round(size * 0.3);
  const tw = textWidth(text, size, { weight: w });
  const total = (d ? ts + gap : 0) + tw;
  const x0 = a === 'end' ? x - total : x;
  return { svg: `${d ? tri(x0, y - size * 0.08, ts, d > 0, c) : ''}${T(x0 + (d ? ts + gap : 0), y, text, { size, w, c })}`, w: total };
}
function checkbox(x, y, s, done) {
  return done
    ? `${R(x, y, s, s, { fill: K, r: 5 })}<path d="M${x + s * 0.24} ${y + s * 0.52} L${x + s * 0.43} ${y + s * 0.72} L${x + s * 0.78} ${y + s * 0.3}" fill="none" stroke="${WH}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
    : R(x + 1.5, y + 1.5, s - 3, s - 3, { stroke: K, sw: 3, r: 5 });
}
function bar(x, y, w, h, frac, fill = K) {
  const f = Math.max(0, Math.min(1, frac || 0));
  return `${R(x + 1, y + 1, w - 2, h - 2, { stroke: K, sw: 2, r: h / 2 })}${f > 0 ? R(x + 3, y + 3, Math.max(h - 6, (w - 6) * f), h - 6, { fill, r: (h - 6) / 2 }) : ''}`;
}

/** Untere Kante des QR-Codes (unten rechts; darunter Ruhezone bis zum Rand) */
const QR_BOTTOM = 780;
/**
 * Seiteninhalt (gezeichnet ab y = 56) in den Bereich y0…bottom: verschoben, nie verkleinert (verkleinerte Schrift wäre
 * kleiner als die Mindestgröße, textstyle.js), und auf den Bereich beschnitten – die Seiten bekommen die verfügbare
 * Unterkante (bottom − Versatz) und lassen weg, was nicht mehr passt.
 */
function placeBody(body, y0, bottom) {
  const dy = Math.round(y0 - 56);
  const clip = `<clipPath id="ek-body"><rect x="0" y="${y0}" width="${W}" height="${Math.max(0, bottom - y0)}"/></clipPath>`;
  return `<defs>${clip}</defs><g clip-path="url(#ek-body)">${dy ? `<g transform="translate(0 ${dy})">${body}</g>` : body}</g>`;
}
/**
 * Felder, die die Firmware ab 1.6.0 ohne WLAN selbst weiterzählt (X-Field, nur für Geräte mit X-Cap „clk“ und eingeschalteter
 * Teilaktualisierung): Uhrzeit oben rechts auf „Meldungen“ (wh = Wochentag und Uhrzeit) und der Countdown bis zur Eröffnung
 * im Morgen-Briefing (cd, nur unter einer Stunde; darüber bleibt der Text des Servers stehen). Koordinaten im Hochformat
 * (528 × 792) wie SLEEP_FIELD; s = Schriftgröße der eingebauten Schrift (2 = 12 × 16 Pixel je Zeichen), f = Bits
 * (1 weiß auf Schwarz, 2 rechtsbündig), t = Ziel in Sekunden seit 1970 (cd) bzw. Zeitzonen-Versatz in Sekunden (wh).
 * Dazu ns = kein Zustandsfeld auf diesem Bild (Tastenschild unten links, keylabels.js).
 * Nur ohne Band und ohne QR-Code: dann ist der Seiteninhalt nicht verkleinert und die Lage fest.
 * @returns {{k: string, x: number, y: number, w: number, h: number, s: number, f: number, t: number}[]}
 */
export function fieldsOf(m, now, tzOffsetS) {
  if (!m) return [];
  // Tastenschild unten links (keylabels.js): dort kein Zustandsfeld – die Firmware zeichnet „Tasten bereit“ dann nicht
  // Querformat (landpages.js): kein Zustandsfeld und keine Uhr-Felder – ihre Lage gilt nur im Hochformat
  if (m.land && LAND_PAGES.includes(m.id)) return [{ k: 'ns', x: 0, y: 0, w: 0, h: 0, s: 0, f: 0, t: 0 }];
  const out = bottomLeft(m.foot?.keys) ? [{ k: 'ns', x: 0, y: 0, w: 0, h: 0, s: 0, f: 0, t: 0 }] : [];
  if (m.band || m.foot?.qr) return out;
  if (m.id === 'meldungen' && m.data?.clock) out.push({ k: 'wh', x: RX - 110, y: 26, w: 110, h: 22, s: 2, f: 2, t: tzOffsetS });
  const o = m.id === 'briefing' ? m.data?.open : null;
  if (o?.countdown && Number.isFinite(o.at) && o.at > now) {
    const w = Math.max(132, Math.ceil(textWidth(o.countdown, 18, { weight: 600 })) + 4);
    out.push({ k: 'cd', x: RX - 12 - w, y: 82, w, h: 34, s: 2, f: 3, t: Math.floor(o.at / 1000) });
  }
  if (readPage(m.id)?.fields) out.push(...readPage(m.id).fields(m, now));   // Countdown (actpages.js): Feld „cg“ ab Firmware 1.8.0
  return out;
}
/** X-Field: Felder als „k:x:y:w:h:s:f:t“, mehrere mit „+“ verbunden (leer = keine) */
export const fieldHeader = (list) => list.map((x) => [x.k, x.x, x.y, x.w, x.h, x.s, x.f, x.t].join(':')).join('+');
/**
 * Zustandsfeld (ab Firmware 1.3.2, foot.sleep): fester Bereich unten links unter „Stand“ (x 20…229, y 775…791 im Hochformat,
 * SLEEP_FIELD). Der Server zeichnet dort immer „Schläft · Einschaltknopf“ mit einem Mond (Vektor) – so zeigt das Bild im
 * Tiefschlaf den richtigen Zustand. Ist am Gerät die Teilaktualisierung an, überschreibt die Firmware nur dieses Feld mit
 * „Tasten bereit“, solange sie wach ist, und stellt es vor dem Tiefschlaf wieder her (Teilfenster, kein Vollbild).
 */
export const SLEEP_FIELD = Object.freeze({ x: 20, y: 775, w: 210, h: 17 });
function sleepSvg() {
  const { x, y, h } = SLEEP_FIELD, cy = y + h / 2;
  return `<circle cx="${x + 7}" cy="${cy}" r="6.5" fill="${K}"/><circle cx="${x + 10.5}" cy="${cy - 2.5}" r="5.5" fill="${WH}"/>${T(x + 18, y + 13, 'Schläft · Einschaltknopf', { size: 17, w: 600, ls: -0.3 })}`;
}/** Unterkante des Seiteninhalts über der Fußzeile; mit Hinweiszeile (Update, schwaches WLAN) darüber etwas höher */
const FOOT_TOP = 744, NOTE_TOP = 726;
/** Hinweise über der Fußzeile: Firmware-Update immer, WLAN nur, wenn es schwach ist */
const footNotes = (f) => ({ update: f?.update ?? '', wifi: /schwach/i.test(String(f?.wifi ?? '')) ? f.wifi : '' });
/** Akku in der Fußzeile nur, wenn er knapp wird */
export const AKKU_SHOW_BELOW = 30;
/**
 * Rahmen: Kopfzeile, Inhalt, Fußzeile (Stand groß links, Seitenpunkte bzw. „3 / 12“, Akku nur unter 30 %). lay.qr = QR-Code
 * unten rechts (livepages.js qrBlock): Fußzeile rückt links daneben, der Inhalt endet über dem Code (lay.bottom).
 * body: SVG (ab y = 56 gezeichnet) oder Funktion (Unterkante) → SVG; mit Meldungsband rückt der Inhalt darunter und
 * bekommt entsprechend weniger Höhe (placeBody).
 */
function frame(m, body, stand, lay = { qr: null, bottom: FOOT_TOP }) {
  const head = minFont() >= 20 ? m.head : `WiBoSim · ${m.head}`;   // große Schrift: ohne Spielnamen (Platz)
  const right = m.right ?? '';
  const rw = right ? textWidth(right, 17, { weight: 600 }) : 0;
  const f = m.foot;
  const qr = lay.qr;
  const fr = qr ? qr.x - 16 : RX;   // rechte Kante der Fußzeile
  const notes = footNotes(f);
  const bottom = Math.min(lay.bottom ?? FOOT_TOP, notes.update || notes.wifi ? NOTE_TOP : FOOT_TOP);
  const band = m.band ? bandSvg(m.band) : null;
  const y0 = band ? band.bottom : 56;
  const inner = typeof body === 'function' ? body(bottom - (y0 - 56)) : body;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${R(0, 0, W, H, { fill: WH })}
    ${T(PX, 42, fit(head, 17, CW - rw - 16, { weight: 600 }), { size: 17, w: 600 })}${right ? T(RX, 42, right, { size: 17, w: 600, c: D, a: 'end' }) : ''}
    ${Ln(PX, 53, RX, 53, K, 2)}
    ${band ? band.svg : ''}${placeBody(inner, y0, bottom)}
    ${notes.update ? T(PX, 744, fit(notes.update, 17, fr - PX - (notes.wifi ? 130 : 0), { weight: 600 }), { size: 17, w: 600 }) : ''}${notes.wifi ? T(fr, 744, notes.wifi, { size: 17, a: 'end' }) : ''}
    ${footSvg(f, stand, PX, fr)}
    ${qr ? qr.svg : ''}${f.sleep ? sleepSvg() : ''}${f.keys ? labelsSvg(f.keys, { K, WH }) : ''}
  </svg>`;
}
/**
 * Fußzeile von x0 bis x1 (Grundlinie 767): „Stand 10:12“ groß und halbfett, Akku nur unter AKKU_SHOW_BELOW, dazwischen die
 * Seitenpunkte (gefüllt = diese Seite); passen sie nicht lesbar hinein, steht dort „3 / 17“.
 */
function footSvg(f, stand, x0, x1, base = 767) {
  const standTxt = stand ? `Stand ${stand}` : '';
  const akku = Number.isFinite(f.battery) && f.battery < AKKU_SHOW_BELOW ? `Akku ${f.battery} %` : '';
  const o = [];
  if (standTxt) o.push(T(x0, base, standTxt, { size: 20, w: 700 }));
  if (akku) o.push(T(x1, base, akku, { size: 20, w: 700, a: 'end' }));
  const l = x0 + (standTxt ? textWidth(standTxt, 20, { weight: 700 }) + 16 : 0), r = x1 - (akku ? textWidth(akku, 20, { weight: 700 }) + 16 : 0);
  const n = f.count ?? 0;
  if (n > 1) {
    const dx = Math.min(26, (r - l) / n);
    if (dx >= 17) {
      const cx0 = (l + r) / 2 - ((n - 1) * dx) / 2, cy = base - 7;
      for (let i = 0; i < n; i++) {
        const cx = Math.round(cx0 + i * dx);
        o.push(i + 1 === f.index ? `<circle cx="${cx}" cy="${cy}" r="7.5" fill="${K}"/>` : `<circle cx="${cx}" cy="${cy}" r="5.5" fill="none" stroke="${K}" stroke-width="2.5"/>`);
      }
    } else o.push(T(Math.round((l + r) / 2), base, `${f.index} / ${n}`, { size: 20, w: 700, a: 'middle' }));
  }
  return o.join('');
}

// ---------------------------------------------------------------- Seiten
// Kurzanleitung auf zwei Seiten: „bedienung“ (Tasten im Alltag) und „gesten“ (Gesten beim Einschalten, Tipps) – eine
// Seite allein lief unten in Fußzeile und QR-Code
const KEY_GUIDE = [
  { h: 'Aufwecken', rows: [
    [['Einschaltknopf'], 'kurz: aufwecken, danach 30 s Tasten bereit'],
    [['Einschaltknopf 2 ×'], 'Lieblingsseite (Schnellwahl, ab Firmware 1.4.0)'],
  ] },
  { h: 'Wenn das Gerät wach ist', rows: [
    [['Weiter / Zurück'], 'Seite vor bzw. zurück; auf Kurse, Nachrichten & Co. Eintrag für Eintrag'],
    [['Weiter / Zurück 1 s'], 'gleich die nächste Seite statt des nächsten Eintrags'],
    [['Zurück 5 s'], 'Selbsttest (Bericht im Spiel unter Gerät)'],
    [['Einschaltknopf 1 s'], 'alle Seiten sofort neu laden'],
    [['Einschaltknopf 3 s'], 'ausschalten'],
  ] },
];
const GESTURE_GUIDE = [
  { h: 'Beim Einschalten (Geste)', rows: [
    [['Zurück halten', '+ Einschaltknopf'], 'Zurück danach noch 3 s halten: WLANs verwalten und weitere hinzufügen'],
    [['Weiter halten', '+ Einschaltknopf'], 'Weiter danach noch 10 s halten: alles zurücksetzen'],
  ] },
];
const GUIDE_TIPS = [
  ['Seitentasten wecken nicht', 'Das Gerät schläft zwischen den Abrufen. Erst der Einschaltknopf weckt es, dann gelten die Tasten 30 Sekunden.'],
  ['Mond unten links', 'Das Gerät schläft. Ohne Mond ist es wach und nimmt Tasten an.'],
  ['Im Spiel einstellen', 'Seiten, Takt, Lieblingsseite, WLANs und Updates: Infomonitor im Spiel (QR-Code unten rechts).'],
];
/** Tastenliste: links die Tasten (schwarze Schilder, untereinander), rechts die Wirkung; gibt die neue y-Position zurück */
function keyRows(o, guide, y, B = 744) {
  const longest = Math.max(...guide.flatMap((sec) => sec.rows.flatMap(([keys]) => keys.map((k) => textWidth(k.replace(/^\+ /, ''), 15, { weight: 700 }) + (k.startsWith('+ ') ? 28 : 14)))));
  const KW = Math.min(260, Math.max(168, Math.ceil(longest))), TX = PX + KW + 12, TW = RX - TX;
  const kh = effSize(15) + 9;
  for (const sec of guide) {
    o.push(T(PX, y + 20, sec.h.toUpperCase(), { size: 14, w: 700, c: D, ls: 1.2 }));
    y += 30;
    for (const [keys, text] of sec.rows) {
      const lines = wrap(text, 16, TW, 3);
      const lh = effSize(16) + 4;
      const rh = Math.max(14 + keys.length * (kh + 4), 12 + lines.length * lh) + 6;
      if (y + rh > B) return B + 1;
      o.push(Ln(PX, y, RX, y, L, 1));
      keys.forEach((k, i) => {
        const plus = k.startsWith('+ ');
        const t = plus ? k.slice(2) : k;
        const yy = y + 7 + i * (kh + 4);
        if (plus) o.push(T(PX, yy + kh - 6, '+', { size: 15, w: 700, c: D }));
        const x = PX + (plus ? 14 : 0);
        const w = Math.min(KW - (plus ? 14 : 0), textWidth(t, 15, { weight: 700 }) + 14);
        o.push(R(x, yy, w, kh, { fill: K, r: 6 }));
        o.push(T(x + 7, yy + kh - 7, fit(t, 15, w - 12, { weight: 700 }), { size: 15, w: 700, c: WH }));
      });
      lines.forEach((l, i) => o.push(T(TX, y + 25 + i * lh, l, { size: 16 })));
      y += rh;
    }
    y += 8;
  }
  return y;
}
function svgBedienung(d, B = 744) {
  const o = [];
  const y = keyRows(o, KEY_GUIDE, 64, B);
  if (y + 40 <= B) {
    o.push(R(PX, y, CW, 36, { fill: L, r: 10 }));
    o.push(T(PX + 14, y + 24, fit('Gesten beim Einschalten: nächste Seite', 15, CW - 28, { weight: 600 }), { size: 15, w: 600 }));
  }
  return o.join('');
}
function svgGesten(d, B = 744) {
  const o = [];
  let y = keyRows(o, GESTURE_GUIDE, 64, B);
  o.push(T(PX, y + 20, 'GUT ZU WISSEN', { size: 14, w: 700, c: D, ls: 1.2 }));
  y += 30;
  for (const [h, text] of GUIDE_TIPS) {
    const lines = wrap(text, 16, CW, 3);
    const lh = effSize(16) + 4;
    if (y + 40 + lines.length * lh > B) break;
    o.push(Ln(PX, y, RX, y, L, 1));
    o.push(T(PX, y + 26, fit(h, 17, CW, { weight: 700 }), { size: 17, w: 700 }));
    lines.forEach((l, i) => o.push(T(PX, y + 50 + i * lh, l, { size: 16 })));
    y += 40 + lines.length * lh + 8;
  }
  return o.join('');
}

function svgMarkt(d, B = 744) {
  const o = [];
  o.push(T(PX, 92, 'WIBO-10', { size: 20, w: 600, c: D, ls: 1.6 }));
  const vs = num(d.value, 0);
  let big = 92;
  const dt = pct(d.change);
  while (big > 56 && textWidth(vs, big, { family: 'Inter Display', weight: 700 }) + 20 + textWidth(dt, 30, { weight: 700 }) + 26 > CW) big -= 4;
  o.push(T(PX - 3, 176, vs, { size: big, w: 700, fam: 'Inter Display' }));
  o.push(delta(PX + textWidth(vs, big, { family: 'Inter Display', weight: 700 }) + 18, 176, d.change, dt, 30).svg);
  // Verlauf
  const top = 198, h = 84;
  if (d.line.length >= 2) {
    const vals = d.ref !== null ? [...d.line, d.ref] : d.line;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < hi * 0.002) { lo -= hi * 0.001; hi += hi * 0.001; }
    const y = (v) => top + 4 + (1 - (v - lo) / (hi - lo)) * (h - 8);
    const x = (i) => PX + (i / (d.line.length - 1)) * CW;
    if (d.ref !== null) o.push(Ln(PX, y(d.ref).toFixed(1), RX, y(d.ref).toFixed(1), D, 1.5, '4 5'));
    o.push(`<polyline points="${d.line.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${K}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`);
    o.push(Ln(PX, top + h, RX, top + h, L, 2));
    if (d.lineLabel) o.push(T(RX, top + h + 18, d.lineLabel, { size: 14, c: D, a: 'end' }));
  } else o.push(T(PX, top + 50, fit(`Verlauf ab Handelsbeginn · ${d.status}`, 18, CW, { weight: 600 }), { size: 18, w: 600 }));
  // Depot
  const by = 316;
  o.push(R(PX, by, CW, 86, { fill: L, r: 12 }));
  o.push(T(PX + 18, by + 30, 'Mein Depot', { size: 17, w: 600 }));
  o.push(T(PX + 16, by + 72, fit(eur(d.equity), 40, 280, { family: 'Inter Display', weight: 700 }), { size: 40, w: 700, fam: 'Inter Display' }));
  o.push(delta(RX - 18, by + 54, d.dayPct, pct(d.dayPct), 26, { a: 'end' }).svg);
  o.push(T(RX - 18, by + 76, `heute ${sgn(d.dayEur, 0)} €`, { size: 15, w: 600, a: 'end' }));
  // Bewegungen
  let y = 440;
  o.push(T(PX, y, d.moversOwn ? 'Deine Werte heute' : 'Größte Bewegungen heute', { size: 17, w: 600, c: D }));
  y += 12;
  for (const m of d.movers) {
    if (y + 50 > B) break;
    o.push(Ln(PX, y, RX, y, D, 1));
    const dl = delta(RX, y + 33, m.ch, pct(m.ch, 1), 23, { a: 'end' });
    const sw = textWidth(m.sym, 23, { weight: 700 });
    o.push(T(PX, y + 33, m.sym, { size: 23, w: 700 }));
    o.push(T(PX + sw + 10, y + 33, fit(m.name, 21, CW - sw - 10 - dl.w - 16), { size: 21 }));
    o.push(dl.svg);
    y += 50;
  }
  if (d.movers.length) o.push(Ln(PX, y, RX, y, D, 1));
  return o.join('');
}

function svgMeldungen(d, B = 744) {
  const o = [];
  let y = 72;
  if (d.next) {
    const lines = wrap(d.next.title, 29, CW - 36, 2, { family: 'Inter Display', weight: 700 });
    const detail = d.next.detail ? fit(d.next.detail, 18, CW - 36) : '';
    const hgt = 44 + lines.length * 34 + (detail ? 28 : 0) + 8;
    o.push(R(PX, y, CW, hgt, { fill: K, r: 12 }));
    o.push(T(PX + 18, y + 30, `NÄCHSTER TERMIN · ${d.next.when}`, { size: 16, w: 600, c: WH, ls: 1.2 }));
    lines.forEach((l, i) => o.push(T(PX + 18, y + 66 + i * 34, l, { size: 29, w: 700, c: WH, fam: 'Inter Display' })));
    if (detail) o.push(T(PX + 18, y + 66 + lines.length * 34 - 4 + 4, detail, { size: 18, c: L }));
    y += hgt + 30;
  }
  o.push(T(PX, y, 'Schlagzeilen', { size: 17, w: 600, c: D }));
  y += 10;
  if (!d.news.length) { o.push(Ln(PX, y, RX, y, D, 1)); o.push(T(PX, y + 32, 'Keine neuen Meldungen.', { size: 19, c: D })); y += 50; }
  for (const n of d.news) {
    const lines = wrap(n.title, 21, CW, 2, { weight: 600 });
    if (y + 34 + lines.length * lh(21, 26) > 600) break;
    o.push(Ln(PX, y, RX, y, D, 1));
    o.push(T(PX, y + 24, fit(n.meta, 15, CW), { size: 15, c: D }));
    lines.forEach((l, i) => o.push(T(PX, y + 50 + i * lh(21, 26), l, { size: 21, w: 600 })));
    y += 34 + lines.length * lh(21, 26) + 12;
  }
  o.push(Ln(PX, y, RX, y, D, 1));
  y += 34;
  if (d.week.length && y < 700) {
    o.push(T(PX, y, 'Diese Woche', { size: 17, w: 600, c: D }));
    y += 30;
    for (const w of d.week) {
      if (y + 6 > B) break;
      const tw = w.tag ? textWidth(w.tag, 17) + 12 : 0;
      o.push(T(PX, y, fit(`${w.when} · ${w.title}`, 19, CW - tw), { size: 19 }));
      if (w.tag) o.push(T(RX, y, w.tag, { size: 17, c: D, a: 'end' }));
      y += 28;
    }
  }
  return o.join('');
}

function svgFirma(d) {
  const o = [];
  let y = 76;
  const f = d.firm;
  if (f) {
    const box = 116;
    o.push(R(PX + 1.5, y + 1.5, box - 3, box - 3, { stroke: K, sw: 3, r: 14 }));
    o.push(T(PX + box / 2, y + 28, f.rating ? 'Rating' : 'Status', { size: 15, w: 600, c: D, a: 'middle' }));
    const big = f.rating ?? (f.status === 'Start-up' ? 'Start' : '–');
    let bs = 54;
    while (bs > 26 && textWidth(big, bs, { family: 'Inter Display', weight: 700 }) > box - 14) bs -= 2;
    o.push(T(PX + box / 2, y + 74 + bs * 0.12, big, { size: bs, w: 700, fam: 'Inter Display', a: 'middle' }));
    const nx = PX + box + 18, nw = RX - nx;
    const nl = wrap(f.name, 29, nw, 2, { family: 'Inter Display', weight: 700 });
    nl.forEach((l, i) => o.push(T(nx, y + 36 + i * 32, l, { size: 29, w: 700, fam: 'Inter Display' })));
    const st = [f.status, f.rank ? `Platz ${f.rank}${f.of ? ` von ${f.of}` : ''}` : null].filter(Boolean).join(' · ');
    o.push(T(nx, y + 36 + nl.length * 32 + 4, fit(st, 19, nw), { size: 19, c: D }));
    if (f.gap) o.push(T(nx, y + 36 + nl.length * 32 + 30, fit(`${num(f.gap, 1)} Pkt. bis Platz ${f.rank - 1}`, 17, nw), { size: 17, c: D }));
    y += box + 22;
    // Kacheln
    const tw = (CW - 20) / 3;
    const tiles = [
      f.price !== null ? { k: 'Aktie', v: `${num(f.price, 2)} €`, s: pct(f.priceCh, 1), d: f.priceCh } : { k: 'Firmenwert', v: f.valuation !== null ? mio(f.valuation) : '–', s: 'vor Börsengang', d: 0 },
      { k: 'Umsatz Q', v: f.revenue !== null ? mio(f.revenue) : '–', s: f.revCh !== null ? `${sgn(f.revCh, 0)} %` : 'ohne Bericht', d: f.revCh ?? 0 },
      { k: 'Vertrauen', v: f.trust !== null ? `${f.trust}/100` : '–', s: f.misses ? `${f.misses}× verfehlt` : 'stabil', d: 0 },
    ];
    tiles.forEach((t, i) => {
      const x = PX + i * (tw + 10);
      o.push(R(x, y, tw, 96, { fill: L, r: 10 }));
      o.push(T(x + 12, y + 24, t.k, { size: 15, w: 600 }));
      o.push(T(x + 12, y + 56, fit(t.v, 25, tw - 20, { weight: 700 }), { size: 25, w: 700 }));
      o.push(t.d ? delta(x + 12, y + 82, t.d, t.s, 17, { w: 600 }).svg : T(x + 12, y + 82, fit(t.s, 17, tw - 20), { size: 17, w: 600 }));
    });
    y += 96 + 34;
    if (f.qDay !== null) {
      o.push(T(PX, y, 'Quartal', { size: 18, w: 600 }));
      o.push(T(RX, y, `Tag ${f.qDay} von ${f.qd}`, { size: 18, a: 'end' }));
      o.push(bar(PX, y + 10, CW, 18, f.qDay / f.qd));
      o.push(T(PX, y + 54, fit(`Nächster Bericht in ${f.left} Handelstag${f.left === 1 ? '' : 'en'}`, 17, CW), { size: 17, c: D }));
      o.push(T(PX, y + 78, fit(f.board, 17, CW), { size: 17, c: D }));
      y += 100;
    }
  } else {
    o.push(R(PX + 1, y + 1, CW - 2, 150, { stroke: D, sw: 2, r: 14 }));
    o.push(T(PX + 20, y + 46, 'Noch keine eigene Firma', { size: 26, w: 700, fam: 'Inter Display' }));
    o.push(T(PX + 20, y + 80, 'Gründe im Spiel unter „Meine Firma“ ein', { size: 18, c: D }));
    o.push(T(PX + 20, y + 104, 'eigenes Unternehmen – oder steig bei', { size: 18, c: D }));
    o.push(T(PX + 20, y + 128, 'einer Firma deiner Freunde ein.', { size: 18, c: D }));
    y += 180;
  }
  // Clan
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 34;
  const c = d.clan;
  if (c) {
    const mem = `${c.members} Mitglied${c.members === 1 ? '' : 'er'}`;
    o.push(T(PX, y, fit(`Clan ${c.tag ? `[${c.tag}] ` : ''}${c.name}${c.nav !== null ? ' · Fonds' : ''}`, 18, CW - textWidth(mem, 17) - 16, { weight: 600 }), { size: 18, w: 600 }));
    o.push(T(RX, y, mem, { size: 17, c: D, a: 'end' }));
    y += 24;
    if (c.nav !== null) {
      o.push(T(PX, y + 16, 'Anteilswert', { size: 15, c: D }));
      o.push(T(PX - 1, y + 56, `${num(c.nav, 2)} €`, { size: 38, w: 700, fam: 'Inter Display' }));
      o.push(delta(RX, y + 26, c.navPct, `${pct(c.navPct, 1)} seit Auflage`, 20, { a: 'end' }).svg);
      o.push(T(RX, y + 54, c.rank ? `Clan-Rang ${c.rank} von ${c.of}` : 'noch ohne Clan-Rang', { size: 17, c: D, a: 'end' }));
    } else {
      o.push(T(PX, y + 30, c.rank ? `Clan-Rang ${c.rank} von ${c.of}` : 'Noch ohne Clan-Rang', { size: 24, w: 700 }));
      o.push(T(PX, y + 58, c.ret !== null ? `Ø Rendite der Mitglieder ${pct(c.ret, 1)}` : 'Noch kein Clan-Fonds aufgelegt', { size: 17, c: D }));
    }
  } else {
    o.push(T(PX, y, 'Kein Clan', { size: 22, w: 700 }));
    o.push(T(PX, y + 28, 'Tritt im Spiel einem Clan bei – gemeinsam', { size: 17, c: D }));
    o.push(T(PX, y + 50, 'handeln, Fonds auflegen, Ränge sammeln.', { size: 17, c: D }));
  }
  return o.join('');
}

function svgAufgaben(d, B = 744) {
  const o = [];
  o.push(T(PX, 90, `Liga ${d.tier} · Platz`, { size: 18, w: 600, c: D }));
  o.push(T(PX - 3, 172, d.pos ? String(d.pos) : '–', { size: 86, w: 700, fam: 'Inter Display' }));
  const rl = [];
  if (d.pos) {
    const ch = d.change;
    rl.push(ch ? delta(RX, 104, ch, `${Math.abs(ch)} seit gestern`, 19, { a: 'end' }).svg : T(RX, 104, 'wie gestern', { size: 19, w: 700, a: 'end' }));
    rl.push(T(RX, 132, d.promote ? (d.pos <= d.promote ? `in der Aufstiegszone (bis ${d.promote})` : `Aufstieg bis Platz ${d.promote}`) : `${d.n} in der Gruppe`, { size: 19, c: D, a: 'end' }));
  } else rl.push(T(RX, 104, `Wertung ab ${d.minTrades} Trades`, { size: 19, c: D, a: 'end' }));
  // die Stufe steht in der Kopfzeile
  o.push(rl.join(''));
  let y = 222;
  o.push(T(PX, y, 'Tagesaufgaben', { size: 17, w: 600, c: D }));
  y += 10;
  for (const q of d.quests) {
    const xp = `+${q.xp} XP`;
    const xw = textWidth(xp, 18, { weight: 700 });
    const multi = q.n > 1 && !q.done;
    const text = multi ? `${q.text} (${q.progress} von ${q.n})` : q.text;
    const lines = wrap(text, 21, CW - 40 - xw - 14, 2);
    const rowH = 22 + lines.length * lh(21, 26) + (multi ? 20 : 0);
    o.push(Ln(PX, y, RX, y, D, 1));
    o.push(checkbox(PX, y + 14, 26, q.done));
    lines.forEach((l, i) => o.push(T(PX + 40, y + 34 + i * lh(21, 26), l, { size: 21, c: q.done ? D : K })));
    o.push(T(RX, y + 34, xp, { size: 18, w: 700, a: 'end' }));
    if (multi) o.push(bar(PX + 40, y + 22 + lines.length * lh(21, 26), CW - 40, 12, q.progress / q.n, D));
    y += rowH + 4;
  }
  if (!d.quests.length) { o.push(Ln(PX, y, RX, y, D, 1)); o.push(T(PX, y + 32, 'Heute keine Aufgaben.', { size: 19, c: D })); y += 46; }
  o.push(Ln(PX, y, RX, y, D, 1));
  y += 26;
  const b = d.battle;
  if (y + (b ? 104 : 70) <= B) {
    if (b) {
      o.push(R(PX, y, CW, 104, { fill: L, r: 12 }));
      o.push(T(PX + 16, y + 28, fit(`LAUFENDES BATTLE${b.ends ? ` · ENDET ${b.ends.toUpperCase()}` : ''}`, 16, CW - 32, { weight: 600 }), { size: 16, w: 600, ls: 0.8 }));
      const score = `${pct(b.mine, 1)} : ${pct(b.theirs, 1)}`;
      const sw = textWidth(score, 22, { weight: 700 });
      o.push(T(PX + 16, y + 60, fit(`Du gegen ${b.opp}`, 22, CW - 48 - sw, { weight: 700 }), { size: 22, w: 700 }));
      o.push(T(RX - 16, y + 60, score, { size: 22, w: 700, a: 'end' }));
      const lead = Math.round((b.mine - b.theirs) * 10) / 10;
      o.push(T(PX + 16, y + 88, lead > 0 ? `Du führst mit ${num(lead, 1)} Punkten` : lead < 0 ? `Du liegst ${num(-lead, 1)} Punkte zurück` : 'Gleichstand', { size: 17 }));
    } else {
      o.push(R(PX + 1, y + 1, CW - 2, 70, { stroke: D, sw: 2, r: 12 }));
      o.push(T(PX + 16, y + 30, 'Kein laufendes Battle', { size: 19, w: 700 }));
      o.push(T(PX + 16, y + 54, 'Fordere im Spiel jemanden heraus.', { size: 17, c: D }));
    }
  }
  return o.join('');
}

/** Fünfzackiger Stern (Mitte cx/cy, Außenradius r) */
function star(cx, cy, r, { fill = 'none', stroke = K, sw = 3 } = {}) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"${sw ? ` stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"` : ''}/>`;
}

/** Hinweis auf die Folgeseiten einer Liste („Weiter: Seite 2 von 3“) bzw. auf Werte hinter der letzten Folgeseite */
function partHint(part, rest, what) {
  if (part && part.k < part.n) return `Weiter-Taste: Seite ${part.k + 1} von ${part.n}`;
  return rest > 0 ? `+${rest} ${what} – im Spiel` : '';
}
/** Rechts in der Kopfzeile: Seite k/n einer Liste mit Folgeseiten */
const partTag = (part) => (part && part.n > 1 ? ` · ${part.k}/${part.n}` : '');

function svgMerkliste(d, B = 744) {
  const o = [];
  if (!d.items.length) {
    const y = 96;
    o.push(R(PX + 1, y + 1, CW - 2, 214, { stroke: D, sw: 2, r: 14 }));
    o.push(star(PX + 52, y + 54, 28));
    o.push(T(PX + 98, y + 64, 'Merkliste ist leer', { size: 26, w: 700, fam: 'Inter Display' }));
    wrap('Im Spiel unter Handel den Stern bei einem Wert antippen – gemerkte Werte erscheinen dann hier mit Kurs, Veränderung und Tagesverlauf.', 19, CW - 40, 4)
      .forEach((l, i) => o.push(T(PX + 20, y + 118 + i * lh(19, 26), l, { size: 19, c: D })));
    return o.join('');
  }
  const big = minFont() >= 20;   // Groß/Sehr groß: ohne Firmennamen, größere Zahlen
  const last = (d.from ?? 1) + d.items.length - 1;
  const cnt = d.part?.n > 1 ? `${d.from}–${last} von ${d.total}` : `${d.total} ${d.total === 1 ? 'Wert' : 'Werte'}`;
  o.push(T(PX, 86, fit(d.note, 17, CW - textWidth(cnt, 17, { weight: 600 }) - 16, { weight: 600 }), { size: 17, w: 600 }));
  o.push(T(RX, 86, cnt, { size: 17, w: 600, a: 'end' }));
  const rh = 84;
  const sx = big ? 200 : 236, sw = 90;   // Tagesverlauf
  const shade = shadeOf(d, null);
  o.push(shadeDefs(shade));
  let y = 98;
  const ss = big ? 30 : 25, ps = big ? 27 : 23, cs = big ? 22 : 19;
  for (const it of d.items) {
    if (y + rh > B) break;
    o.push(Ln(PX, y, RX, y, D, 1));
    const top = y;
    // links: Kürzel, Markierung, Name (Normal)
    const symW = textWidth(it.sym, ss, { weight: 700 });
    o.push(T(PX, top + (big ? 46 : 33), fit(it.sym, ss, sx - PX - 12, { weight: 700 }), { size: ss, w: 700 }));
    if (!big) {
      const bd = it.held ? badge(PX + symW + 8, top + 13, it.held) : null;
      if (bd && PX + symW + 8 + bd.w < sx - 8) o.push(bd.svg);
      o.push(T(PX, top + 62, fit(it.name, 17, sx - PX - 12), { size: 17 }));
    } else if (it.held) o.push(T(PX, top + 72, it.held, { size: 17, w: 700 }));
    // Mitte: Tagesverlauf
    if (it.line.length >= 2) {
      const vals = it.ref !== null ? [...it.line, it.ref] : it.line;
      let lo = Math.min(...vals), hi = Math.max(...vals);
      if (hi - lo < hi * 0.002) { lo -= hi * 0.001 || 0.01; hi += hi * 0.001 || 0.01; }
      const ly = (v) => top + 16 + (1 - (v - lo) / (hi - lo)) * 50;
      const lx = (i) => sx + (i / (it.line.length - 1)) * sw;
      const pts = it.line.map((v, i) => `${lx(i).toFixed(1)},${ly(v).toFixed(1)}`);
      o.push(areaPath(pts, top + 68, shade));   // Fläche unter dem Tagesverlauf (eink/shade.js)
      if (it.ref !== null) o.push(Ln(sx, ly(it.ref).toFixed(1), sx + sw, ly(it.ref).toFixed(1), D, 1.2, '3 4'));
      o.push(`${halo(pts, 2.4, shade)}<polyline points="${pts.join(' ')}" fill="none" stroke="${K}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
    // rechts: Kurs (mit Kennzeichnung Indikation/Schluss) und Veränderung
    const price = Number.isFinite(it.px) ? `${num(it.px, 2)}${it.unit ? ` ${it.unit}` : ''}` : '–';
    o.push(T(RX, top + 34, fit(price, ps, RX - sx - sw - 14, { weight: 700 }), { size: ps, w: 700, a: 'end' }));
    const dl = it.ch === null ? { svg: T(RX, top + 66, '–', { size: cs, a: 'end' }), w: textWidth('–', cs) } : it.tag && flat(it.ch) ? { svg: '', w: 0 } : delta(RX, top + 66, it.ch, pct(it.ch), cs, { a: 'end' });
    o.push(dl.svg);
    if (it.tag && RX - dl.w - 8 - textWidth(it.tag, 17, { weight: 600 }) >= sx + sw + 6) o.push(T(RX - dl.w - 8, top + 66, it.tag, { size: 17, w: 600, a: 'end' }));
    y += rh;
  }
  o.push(Ln(PX, y, RX, y, D, 1));
  const hint = partHint(d.part, d.more, 'weitere auf der Merkliste');
  if (hint && y + 34 <= B) o.push(T(PX, y + 30, hint, { size: 18, w: 600 }));
  return o.join('');
}

/** Zeile mit Kürzel, Markierung und Kurs (oben), Name und Veränderung (unten) – Morgen-Briefing */
function quoteLine(it, y) {
  const o = [Ln(PX, y, RX, y, D, 1)];
  const big = minFont() >= 20;
  const symW = textWidth(it.sym, 21, { weight: 700 });
  const price = Number.isFinite(it.px) ? `${num(it.px, 2)}${it.unit ? ` ${it.unit}` : ''}` : '–';
  o.push(T(PX, y + 25, it.sym, { size: 21, w: 700 }));
  if (it.held) o.push(badge(PX + symW + 8, y + 6, it.held).svg);
  o.push(T(RX, y + 25, price, { size: 20, w: 700, a: 'end' }));
  const dl = it.ch === null ? { svg: T(RX, y + 50, '–', { size: 18, a: 'end' }), w: textWidth('–', 18) } : it.tag && flat(it.ch) ? { svg: '', w: 0 } : delta(RX, y + 50, it.ch, pct(it.ch), 18, { a: 'end' });
  // Kennzeichnung (Ind./Schluss) links neben der Veränderung; Firmenname nur in normaler Schrift
  const tag = it.tag ? `${it.tag} ` : '';
  const tw = tag ? textWidth(tag, 17, { weight: 600 }) + 4 : 0;
  if (tag) o.push(T(RX - dl.w - 6, y + 50, tag.trim(), { size: 17, w: 600, a: 'end' }));
  if (!big) o.push(T(PX, y + 50, fit(it.name, 17, CW - dl.w - tw - 22), { size: 17 }));
  o.push(dl.svg);
  return o.join('');
}

function svgBriefing(d, B = 724) {
  const o = [];
  let y = 70;
  // Eröffnung mit Countdown (schwarzer Kasten)
  const bh = 58;
  const cw = d.open.countdown ? textWidth(d.open.countdown, 18, { weight: 600 }) + 12 : 0;
  o.push(R(PX, y, CW, bh, { fill: K, r: 12 }));
  o.push(T(PX + 16, y + 38, fit(d.open.title, 26, CW - 32 - cw, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, c: WH, fam: 'Inter Display' }));
  if (d.open.countdown) o.push(T(RX - 16, y + 37, d.open.countdown, { size: 18, w: 600, c: L, a: 'end' }));
  y += bh + 30;
  // WIBO-10
  if (d.idx) {
    o.push(T(PX, y, 'WIBO-10', { size: 19, w: 700 }));
    o.push(T(PX + textWidth('WIBO-10', 19, { weight: 700 }) + 12, y, `${num(d.idx.value, 0)}${d.idx.tag ? ` · ${d.idx.tag}` : ''}`, { size: 18, c: D }));
    o.push(delta(RX, y, d.idx.idxCh, pct(d.idx.idxCh), 20, { a: 'end' }).svg);
    y += 22;
  }
  // Tagestipp WIBO-10 (Prognose-Tippspiel; ab Firmware 1.5.0 per Taste, actions.js) – dafür eine Wertzeile weniger
  const rows = d.tip ? d.rows.slice(0, BRIEF_ROWS - 1) : d.rows;
  const more = (d.more ?? 0) + d.rows.length - rows.length;
  if (d.tip) { y += 6; o.push(Ln(PX, y, RX, y, D, 1)); y += 4 + tipSvg(o, d.tip, y + 4); }
  // Werte
  y += d.tip ? 20 : 10;
  o.push(T(PX, y, d.live ? 'Deine Werte heute' : 'Deine Werte vorbörslich', { size: 17, w: 600, c: D }));
  if (more > 0) o.push(T(RX, y, `+${more} weitere`, { size: 15, c: D, a: 'end' }));
  y += 8;
  const rh = 56;
  if (!rows.length) {
    o.push(Ln(PX, y, RX, y, D, 1));
    o.push(T(PX, y + 32, 'Noch nichts im Depot oder auf der Merkliste.', { size: 18, c: D }));
    y += 48;
  }
  for (const it of rows) { o.push(quoteLine(it, y)); y += rh; }
  o.push(Ln(PX, y, RX, y, D, 1));
  y += 30;
  // Meldung seit Börsenschluss
  o.push(T(PX, y, d.live ? 'Wichtigste Meldung' : 'Seit Börsenschluss', { size: 17, w: 600, c: D }));
  y += 8;
  if (d.news) {
    const lines = wrap(d.news.title, 20, CW, 2, { weight: 600 });
    o.push(T(PX, y + 20, fit(d.news.meta, 15, CW), { size: 15, c: D }));
    lines.forEach((l, i) => o.push(T(PX, y + 46 + i * lh(20, 25), l, { size: 20, w: 600 })));
    y += 46 + lines.length * lh(20, 25) + 2;
  } else { o.push(T(PX, y + 26, 'Keine neuen Meldungen.', { size: 18, c: D })); y += 40; }
  // Termine
  if (y + 60 <= B) {   // nur mit Platz für mindestens eine Zeile unter der Überschrift
    o.push(Ln(PX, y, RX, y, D, 1));
    y += 28;
    o.push(T(PX, y, `Termine ${d.day}`, { size: 17, w: 600, c: D }));
    y += 26;
    if (!d.dates.length) o.push(T(PX, y, 'Keine wichtigen Termine.', { size: 18, c: D }));
    for (const t of d.dates) {
      if (y + 6 > B) break;   // nur ganze Zeilen über der Unterkante
      const tw = t.tag ? textWidth(t.tag, 16) + 12 : 0;
      o.push(T(PX, y, fit(`${t.when} · ${t.title}`, 18, CW - tw, { weight: t.mine ? 700 : 400 }), { size: 18, w: t.mine ? 700 : 400 }));
      if (t.tag) o.push(T(RX, y, t.tag, { size: 16, c: D, a: 'end' }));
      y += 27;
    }
  }
  return o.join('');
}

function svgAbend(d, B = 744) {
  const o = [];
  o.push(T(PX, 90, d.live ? 'Dein Tag bisher' : 'Dein Tag', { size: 18, w: 600, c: D }));
  const big = `${sgn(d.dayEur, 0)} €`;
  let bs = 64;
  while (bs > 40 && textWidth(big, bs, { family: 'Inter Display', weight: 700 }) > CW - 170) bs -= 4;
  o.push(T(PX - 2, 160, big, { size: bs, w: 700, fam: 'Inter Display' }));
  o.push(delta(RX, 140, d.dayPct, pct(d.dayPct), 28, { a: 'end' }).svg);
  o.push(T(RX, 166, 'heute', { size: 16, c: D, a: 'end' }));
  o.push(T(PX, 200, fit(`Depot ${eur(d.equity)} · Saison ${pct(d.ret)}`, 19, CW), { size: 19 }));
  let y = 226;
  // beste und schlechteste Position
  const boxH = d.best ? (d.worst ? 140 : 84) : 70;
  o.push(R(PX, y, CW, boxH, { fill: L, r: 12 }));
  if (!d.best) o.push(T(PX + 18, y + 42, 'Heute keine Positionen im Depot.', { size: 19 }));
  const posRow = (lbl, x, yy) => {
    o.push(T(PX + 18, yy, lbl, { size: 14, w: 700, ls: 1 }));
    const ev = `${sgn(x.eur, 0)} €`;
    const dl = delta(RX - 18, yy + 30, x.ch, pct(x.ch, 1), 20, { a: 'end' });
    const ew = textWidth(ev, 20, { weight: 700 });
    o.push(T(PX + 18, yy + 30, x.sym, { size: 22, w: 700 }));
    const sw = textWidth(x.sym, 22, { weight: 700 });
    o.push(T(PX + 28 + sw, yy + 30, fit(x.name, 17, CW - 36 - sw - dl.w - ew - 34), { size: 17, c: D }));
    o.push(T(RX - 18 - dl.w - 14, yy + 30, ev, { size: 20, w: 700, a: 'end' }));
    o.push(dl.svg);
  };
  if (d.best) posRow(d.worst ? 'BESTE POSITION' : 'DEINE POSITION', d.best, y + 26);
  if (d.worst) posRow('SCHWÄCHSTE POSITION', d.worst, y + 84);
  y += boxH + 36;
  // Aufgaben
  if (d.quests) {
    o.push(T(PX, y, 'Tagesaufgaben', { size: 18, w: 600 }));
    o.push(T(RX, y, `+${d.quests.xp} XP`, { size: 20, w: 700, a: 'end' }));
    o.push(bar(PX, y + 12, CW, 18, d.quests.of ? d.quests.done / d.quests.of : 0));
    o.push(T(PX, y + 56, d.quests.of ? `${d.quests.done} von ${d.quests.of} erledigt${d.level ? ` · Stufe ${d.level}` : ''}` : 'Heute keine Aufgaben', { size: 18, c: D }));
    y += 92;
  }
  // Liga
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 36;
  const lg = d.league;
  if (y + 70 > B) return o.join('');
  if (lg && lg.pos) {
    o.push(T(PX, y, `Liga ${lg.tier}`, { size: 18, w: 600, c: D }));
    o.push(T(PX - 2, y + 58, `Platz ${lg.pos}`, { size: 46, w: 700, fam: 'Inter Display' }));
    o.push(lg.change ? delta(RX, y + 26, lg.change, `${Math.abs(lg.change)} seit gestern`, 22, { a: 'end' }).svg : T(RX, y + 26, 'wie gestern', { size: 22, w: 700, a: 'end' }));
    o.push(T(RX, y + 56, `${lg.n} in der Gruppe`, { size: 17, c: D, a: 'end' }));
    y += 84;
  } else {
    o.push(T(PX, y, lg ? `Liga ${lg.tier}` : 'Liga', { size: 18, w: 600, c: D }));
    o.push(T(PX, y + 32, 'Noch ohne Platz – Wertung ab einigen Trades.', { size: 19 }));
    y += 56;
  }
  if (Number.isFinite(d.idxCh) && y < 720) {
    o.push(Ln(PX, y, RX, y, D, 1));
    o.push(T(PX, y + 30, 'Markt: WIBO-10', { size: 18, c: D }));
    o.push(delta(RX, y + 30, d.idxCh, pct(d.idxCh), 20, { a: 'end' }).svg);
  }
  return o.join('');
}

const RIGHT = {
  markt: (d) => d.status,
  meldungen: (d) => d.clock,
  firma: (d) => `Handelstag ${d.day}`,
  aufgaben: (d) => `Stufe ${d.level}`,
  merkliste: (d) => `${d.status}${partTag(d.part)}`,
  briefing: (d) => d.rest ?? d.day,
  abend: (d) => d.label,
  bedienung: () => 'Tasten',
  gesten: () => 'Gesten & Tipps',
};
const BODY = { markt: svgMarkt, meldungen: svgMeldungen, firma: svgFirma, aufgaben: svgAufgaben, merkliste: svgMerkliste, briefing: svgBriefing, abend: svgAbend, bedienung: svgBedienung, gesten: svgGesten };

/** SVG einer Seite; stand = Uhrzeit der letzten inhaltlichen Änderung („08:24“). Mindestschrift nach m.font (textstyle.js) */
export function pageSvg(m, stand) {
  return withFont(m.font, () => pageSvgIn(m, stand));
}
function pageSvgIn(m, stand) {
  const qr = qrBlock(m.foot?.qr, RX, QR_BOTTOM);
  const lay = { qr, bottom: qr ? Math.min(FOOT_TOP, qr.y - 10) : FOOT_TOP };
  if (m.land && LAND_PAGES.includes(m.id)) return landSvg(m, stand);
  const rt = (txt) => fit(txt, 17, 250, { weight: 600 });
  const page = (right, body) => frame({ ...m, right: rt(right) }, body, stand, lay);
  if (m.id === NOTE_PAGE) return page(m.data.fresh ? `${m.data.fresh} neu` : 'nichts Neues', (b) => svgNotes(m.data, b));
  if (LIVE_PAGE_IDS.includes(m.id)) return page(LIVE_RIGHT[m.id](m.data), (b) => LIVE_BODY[m.id](m.data, b));
  if (BIZ_PAGE_IDS.includes(m.id)) return page(BIZ_RIGHT[m.id](m.data), (b) => BIZ_BODY[m.id](m.data, b));
  const rp = readPage(m.id);
  if (rp) return page(rp.right(m.data), (b) => rp.body(m.data, Math.min(b, 724)));
  if (EVENT_BODY[m.id]) return page(EVENT_RIGHT[m.id](m.data), (b) => EVENT_BODY[m.id](m.data, b));
  if (m.id === ACT_PAGE) return page(votesRight(m.data), (b) => votesBody(m.data, b));
  if (MORE_BODY[m.id]) return page(MORE_RIGHT[m.id](m.data), (b) => MORE_BODY[m.id](m.data, b));
  return page(RIGHT[m.id](m.data), (b) => BODY[m.id](m.data, b));
}

// ---------------------------------------------------------------- Benachrichtigungen (Weg „Infomonitor“, eink/notes.js)
const NOTE_TAG = {
  alert: 'Kursalarm', orders: 'Order', margin: 'Margin', adhoc: 'Ad-hoc', deriv: 'Hebelprodukt', regulator: 'Börsenaufsicht', admin: 'Spielleitung',
  season: 'Saison', firmdue: 'Frist', corporate: 'Firmenmeldung', battle: 'Battle', clan: 'Clan', politics: 'Politik', interview: 'Interview',
  paper: 'Zeitung', weekletter: 'Wochenbrief', coach: 'Coach', achievement: 'Erfolg', social: 'Freunde',
};
/** Seiten mit Kursbildern bzw. Depotlinien, deren Flächen hinterlegt werden (eink/shade.js) */
// Seiten mit Kursbildern bzw. Depotlinien (Funktion: FAZIT_PAGE kommt aus morepages.js, das pages.js zirkulär importiert)
const shadeIds = () => ['kurse', 'gross', 'merkliste', 'woche', FAZIT_PAGE];
const noteTag = (cat) => NOTE_TAG[cat] ?? catOf(cat)?.label ?? 'Hinweis';

/**
 * Modell einer Seite samt Benachrichtigungen: auf jeder Seite das Band mit der neuesten ungezeigten Meldung, dazu die
 * eigene Seite „Benachrichtigungen“. Band und Liste gehören zum Modell – neue Meldungen ändern also Bildhash und ETag.
 */
export function withNotes(g, p, id, ctx = {}) {
  const now = ctx.now ?? Date.now();
  const tz = g.cfg.timezone;
  const st = noteState(p, now);
  if (id === NOTE_PAGE) {
    const open = new Set(st.open.map((x) => x.id));
    const items = st.live.slice(0, 8).map((x) => ({ id: x.id, when: when(x.ts, now, tz), tag: noteTag(x.cat), title: x.title, text: x.text, fresh: open.has(x.id), urgent: !!x.urgent }));
    const nf = viewPrefs(p).font;
    const nm = {
      id, head: 'Benachrichtigungen', ...(nf !== 'normal' ? { font: nf } : {}), data: { fresh: st.open.length, items, older: Math.max(0, st.live.length - items.length) },
      foot: { index: ctx.index ?? 1, count: ctx.count ?? 4, battery: Number.isFinite(ctx.battery) ? Math.round(ctx.battery / 5) * 5 : null, wifi: ctx.wifi ?? null, update: ctx.update ?? null, ...(ctx.sleep && !bottomLeft(ctx.keys) ? { sleep: true } : {}), ...(ctx.keys ? { keys: ctx.keys } : {}) },
    };
    const q = qrLink(p, id, nm.data);
    if (q) nm.foot.qr = q;
    return nm;
  }
  // Nachtbild: Tagesfazit oder Morgen-Briefing mit „Nachtruhe bis …“ (ctx.rest; Anzeige-Einstellung night)
  const m = id === NIGHT_PAGE ? buildModel(g, p, nightPageOf(p), { ...ctx, rest: ctx.rest ?? 'Nachtruhe' }) : buildModel(g, p, id, ctx);
  // Kein Meldungsband mehr über den Seiten (störte beim Lesen): Meldungen stehen nur noch auf der Seite „Benachrichtigungen“
  // Bestätigung einer Aktion per Taste (ab Firmware 1.5.0, actions.js): kurz im Band dieser Seite, vor der Meldung
  if (ctx.ack) m.band = { id: '', ack: true, when: hm(ctx.ack.at ?? now, tz), tag: 'Am Gerät', title: ctx.ack.text, text: ctx.ack.ok === false ? 'nicht gespeichert' : '', more: 0 };
  // Flächen in Kursbildern und Depotlinien (Anzeige › „Flächen hinterlegen“): Raster im Schwarzweißbild, echtes Hellgrau nur,
  // wenn das Gerät Graustufen zeigt (ctx.gray, Format planes/gray2)
  if (shadeIds().includes(m.id) && m.data && typeof m.data === 'object') m.data.shade = viewPrefs(p).fill ? (ctx.gray ? 'gray' : 'raster') : null;
  // QR-Code zum passenden Bereich im Spiel (Teil der Fußzeile: ein- oder ausgeschaltet zählt als wesentliche Änderung)
  const q = qrLink(p, id, m.data);
  if (q) m.foot.qr = q;
  return m;
}

/** IDs der Meldungen, die dieses Bild zeigt (gelten nach einer Weile als gezeigt) */
export function noteIdsOf(m) {
  if (m?.band) return m.band.ack ? [] : [m.band.id];
  if (m?.id === NOTE_PAGE) return (m.data?.items ?? []).map((x) => x.id);
  return [];
}

/** Meldungsband unter der Kopfzeile (invertiert: weiße Schrift auf Schwarz); der Seiteninhalt rückt darunter (bottom) */
function bandSvg(b) {
  const top = 62, pad = 14, iw = CW - 2 * pad;
  const more = b.more > 0 ? `+${b.more} weitere` : '';
  const mw = more ? textWidth(more, 17, { weight: 700 }) + 12 : 0;
  const lines = wrap(b.title, 22, iw, 2, { weight: 700 });
  const sub = lines.length < 2 && b.text ? fit(b.text, 20, iw) : '';
  const n = lines.length + (sub ? 1 : 0);
  const h = pad + 20 + 8 + n * 27 + 6;
  const o = [R(PX, top, CW, h, { fill: K, r: 10 })];
  o.push(T(PX + pad, top + pad + 15, fit(`${b.when} · ${b.tag}`.toUpperCase(), 17, iw - mw, { weight: 700 }), { size: 17, w: 700, c: WH, ls: 0.6 }));
  if (more) o.push(T(RX - pad, top + pad + 15, more, { size: 17, w: 700, c: WH, a: 'end' }));
  lines.forEach((l, i) => o.push(T(PX + pad, top + pad + 20 + 8 + 20 + i * lh(22, 27), l, { size: 22, w: 700, c: WH })));
  if (sub) o.push(T(PX + pad, top + pad + 20 + 8 + 20 + lines.length * 27, sub, { size: 20, c: WH }));
  return { svg: o.join(''), bottom: top + h + 6 };
}

function svgNotes(d) {
  const o = [];
  let y = 72;
  if (!d.items.length) {
    o.push(R(PX + 1, y + 1, CW - 2, 170, { stroke: D, sw: 2, r: 14 }));
    o.push(T(PX + 20, y + 48, 'Keine Benachrichtigungen', { size: 26, w: 700, fam: 'Inter Display' }));
    wrap('Was hier erscheint, wählst du im Spiel unter Profil & Einstellungen › Benachrichtigungen in der Spalte „Infomonitor“.', 18, CW - 40, 4)
      .forEach((l, i) => o.push(T(PX + 20, y + 84 + i * lh(18, 24), l, { size: 18, c: D })));
    return o.join('');
  }
  for (const x of d.items) {
    const lines = wrap(x.title, 21, CW, 2, { weight: 700 });
    const text = x.text ? fit(x.text, 17, CW) : '';
    // Grundlinien nach der gezeichneten Schriftgröße (große Schrift: Kopfzeile des Eintrags höher, nichts überlappt)
    const hy = y + 7 + effSize(15), ty = hy + 7 + effSize(21);
    const rowH = (ty - y) - 22 + lines.length * lh(21, 26) + (text ? lh(17, 24) : 0) + 10;
    if (y + rowH > 738) break;
    o.push(Ln(PX, y, RX, y, x.fresh ? K : D, x.fresh ? 2 : 1));
    let mx = PX;
    if (x.fresh) {
      const b = badge(PX, y + 8, 'Neu');
      o.push(b.svg);
      mx += b.w + 8;
    }
    o.push(T(mx, hy, fit(`${x.when} · ${x.tag}`, 15, RX - mx, { weight: 600 }), { size: 15, w: 600, c: x.fresh ? K : D }));
    lines.forEach((l, i) => o.push(T(PX, ty + i * lh(21, 26), l, { size: 21, w: x.fresh ? 700 : 600, c: x.fresh ? K : D })));
    if (text) o.push(T(PX, ty + lines.length * lh(21, 26) - 2, text, { size: 17, c: D }));
    y += rowH;
  }
  o.push(Ln(PX, y, RX, y, D, 1));
  if (d.older && y < 712) o.push(T(PX, y + 28, `${d.older} ältere Meldung${d.older === 1 ? '' : 'en'} (letzte 24 Stunden)`, { size: 16, c: D }));
  return o.join('');
}

// ---------------------------------------------------------------- Einrichtung (Kopplungscode)
/** Bildschirm „Einrichtung“: Code groß, QR-Code zum Spiel (öffnet die Kopplung mit eingetragenem Code) */
export function setupSvg({ code, url, fw = '', battery = null }) {
  const o = [];
  const x = 30;
  o.push(T(x, 54, 'WIBOSIM INFOMONITOR', { size: 17, w: 600, c: D, ls: 1.4 }));
  o.push(T(x, 98, 'Fast geschafft', { size: 36, w: 700, fam: 'Inter Display' }));
  const step = (n, y, done) => (done
    ? `<circle cx="${x + 20}" cy="${y}" r="20" fill="${K}"/><path d="M${x + 11} ${y + 1} L${x + 18} ${y + 8} L${x + 30} ${y - 7}" fill="none" stroke="${WH}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<circle cx="${x + 20}" cy="${y}" r="20" fill="${K}"/>${T(x + 20, y + 8, String(n), { size: 22, w: 700, c: WH, a: 'middle' })}`);
  o.push(step(1, 150, true));
  o.push(T(x + 56, 146, 'WLAN verbunden', { size: 22, w: 700 }));
  o.push(T(x + 56, 172, 'Das Gerät hat den Server erreicht.', { size: 19, c: D }));
  o.push(step(2, 228, false));
  o.push(T(x + 56, 224, 'Im Spiel koppeln', { size: 22, w: 700 }));
  o.push(T(x + 56, 250, 'Einstellungen › Infomonitor › Gerät', { size: 19, c: D }));
  o.push(T(x + 56, 274, 'koppeln, diesen Code eingeben:', { size: 19, c: D }));
  const cx = x + 56, cw = W - cx - 30;
  o.push(R(cx + 1.5, 298, cw - 3, 100, { stroke: K, sw: 3, r: 14 }));
  const shown = `${String(code).slice(0, 3)} ${String(code).slice(3)}`;
  o.push(T(cx + cw / 2, 372, shown, { size: 64, w: 700, fam: 'Inter Display', a: 'middle', ls: 6 }));
  o.push(T(cx, 428, 'Der Code gilt 10 Minuten.', { size: 16, c: D }));
  if (url) {
    let m = null;
    try { m = qrMatrix(url).modules; } catch { m = null; }
    if (m) {
      // ganzzahlige Modulgröße (scharfe Kanten), Ruhezone durch den weißen Hintergrund
      const n = m.length, mod = Math.max(3, Math.floor(176 / n)), qs = mod * n;
      const qx = cx, qy = 462;
      let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${qx + c * mod} ${qy + r * mod}h${mod}v${mod}h-${mod}z`;
      o.push(`<path d="${d}" fill="${K}" shape-rendering="crispEdges"/>`);
      const tx = qx + qs + 18, tw2 = W - tx - 30;
      wrap('Oder mit dem Handy scannen: öffnet das Spiel mit eingetragenem Code.', 17, tw2, 5).forEach((l, i) => o.push(T(tx, qy + 24 + i * lh(17, 24), l, { size: 17, c: D })));
    }
  }
  o.push(Ln(x, 742, W - 30, 742, D, 1));
  o.push(T(x, 770, `WLAN verbunden${fw ? ` · Firmware ${fw}` : ''}`, { size: 16, c: D }));
  if (Number.isFinite(battery)) o.push(T(W - 30, 770, `Akku ${Math.round(battery / 5) * 5} %`, { size: 16, c: D, a: 'end' }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${R(0, 0, W, H, { fill: WH })}${o.join('')}</svg>`;
}

// Bausteine für die weiteren Seiten (eink/livepages.js: Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel)
export { frame as pageFrame, footSvg, headPair, partHint, lh, K, D, L, WH, PX, RX, CW, num, sgn, pct, flat, eur, hm, wd, sameDay, when, dir, heldSet, LIVE_PHASES, r2, countdown, esc, T, R, Ln, tri, delta, bar };
