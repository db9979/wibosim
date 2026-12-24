// Werkzeuge der MCP-Schnittstelle (mcp.js): lesen (Markt, Wertpapiere, Depot, Ranglisten, Termine) und handeln
// (Order platzieren/streichen). Handeln läuft ausschließlich über die Aktions-Pipeline des Spiels (ctx.run → index.js →
// ACTIONS.order → Game.placeOrder): dieselben Regeln, Prüfungen und Meldungen wie im Browser – keine zweite Orderlogik.
// Jedes Werkzeug liefert { text, data }: text ist die kompakte deutsche Antwort, data die maschinenlesbare Fassung.
import { ASSET_CLASSES } from './assets.js';
import { SECTORS } from './world.js';
import { SEGMENTS } from './indices.js';
import { tickDec, tickOf, tickText, tickBandText, ceilTick, floorTick } from '../public/js/ticksize.js';
import { fmtEps, plural } from './util.js';

// ---------------------------------------------------------------- Formatierung (deutsch, kompakt)
const nf = (d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const NF = [0, 1, 2, 3].map(nf);
const num = (x, d = 2) => (Number.isFinite(x) ? NF[d].format(Math.round(x * 10 ** d) / 10 ** d || 0) : '–');
const eur = (x, d = 2) => (Number.isFinite(x) ? `${num(x, d)} €` : '–');
/** Kurs mit den Nachkommastellen seines Kursrasters */
const kurs = (x) => eur(x, tickDec(x));
const mio = (x, d = 1) => (Number.isFinite(x) ? `${num(x / 1e6, d)} Mio. €` : '–');
const pct = (x, d = 2) => (Number.isFinite(x) ? `${Math.round(x * 10 ** d) > 0 ? '+' : ''}${num(x, d)} %` : '–');
const r = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const when = (ts, tz) => (Number.isFinite(ts) ? new Date(ts).toLocaleString('de-DE', { timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–');
const iso = (ts) => (Number.isFinite(ts) ? new Date(ts).toISOString() : null);
const SIDE = { buy: 'Kauf', sell: 'Verkauf' };
const TYPE = { market: 'Market', limit: 'Limit', stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };
const MKT = { continuous: 'fortlaufender Handel', call: 'Auktion (Orders werden gesammelt)', closed: 'geschlossen (Orders warten auf die Eröffnungsauktion)', vola: 'Volatilitätsunterbrechung (Auktion)' };
const days = (n) => `${n} Handelstag${n === 1 ? '' : 'en'}`;
const STATUS = { open: 'offen', partial: 'teilweise ausgeführt', filled: 'ausgeführt', queued: 'für die Auktion vorgemerkt', cancelled: 'gestrichen', expired: 'verfallen' };

const sym = (s) => String(s ?? '').trim().toUpperCase().slice(0, 16);
function stockOf(game, symbol) {
  const s = game.stocks.get(sym(symbol));
  if (!s) throw new Error(`Unbekanntes Wertpapier „${sym(symbol)}“ – list_instruments zeigt alle Symbole`);
  return s;
}
const kindName = (t) => (t.kind === 'stock' ? SECTORS[t.sector]?.name ?? t.sector : ASSET_CLASSES[t.kind] ?? t.kind);

// ---------------------------------------------------------------- Schemas
const S = {
  symbol: { type: 'string', description: 'Symbol des Wertpapiers, z. B. „NVLT“ (Großschreibung egal)', minLength: 1, maxLength: 16 },
  limitN: (def, max) => ({ type: 'integer', description: `Höchstzahl der Einträge (Standard ${def}, höchstens ${max})`, minimum: 1, maximum: max }),
  account: { type: 'string', enum: ['main', 'battle'], description: 'Depot: „main“ = Hauptdepot (Standard), „battle“ = laufendes Battle-Depot' },
};
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

// ---------------------------------------------------------------- Werkzeuge
/** @type {Array<{name: string, title: string, description: string, inputSchema: any, annotations: any, trade?: boolean, run: (ctx: any, a: any) => {text: string, data?: any}}>} */
/** Spielerfirmen: grobe Gewinnbrücke und Pressemitteilungen (firminfo.publicView) */
function infoLines(x) {
  if (!x) return [];
  const mio = (v) => `${v >= 0 ? '+' : '−'}${num(Math.abs(v) / 1e6, 1)} Mio. €`;
  return [
    x.bridge ? `Gewinnbrücke ${x.bridge.prevLabel} → ${x.bridge.label}: ${num(x.bridge.from / 1e6, 1)} → ${num(x.bridge.to / 1e6, 1)} Mio. € (${x.bridge.rows.map((r) => `${r.label} ${mio(r.v)}`).join(', ')})` : '',
    x.press?.length ? `Pressemitteilungen (ohne Kurswirkung): ${x.press.slice(0, 3).map((m) => `Tag ${m.day} „${m.title}“`).join('; ')}` : '',
  ];
}
/** Spielerfirmen Schritt C: öffentliche Angaben als Textzeilen (list_player_firms) */
function ctlLines(c) {
  if (!c) return [];
  return [
    `Projekte: ${c.projects?.length ? c.projects.map((x) => `${x.name} (${x.stage}${x.jv ? ', Joint Venture' : ''})`).join(', ') : 'keine laufenden'}${c.launches ? ` · ${c.launches} ${plural(c.launches, 'Produkt', 'Produkte')} eingeführt` : ''}`,
    c.crises?.length ? `Krisen: ${c.crises.map((x) => `Tag ${x.day} ${x.title}: ${x.choice}${x.auto ? ' (Frist verpasst)' : ''}`).join('; ')}` : '',
    `Belegschaft: Stimmung ${c.staffMood}${c.strikes ? `, ${c.strikes} ${plural(c.strikes, 'Streik', 'Streiks')}` : ''} · Standorte: ${(c.sites ?? []).join(', ')} · Marke ${c.brand} (${c.ads})`,
    c.subsidy ? `Förderung: ${c.subsidy}` : '',
    c.contracts?.length ? `Staatsauftrag: ${c.contracts.map((x) => `${x.title}, noch ${x.left} ${plural(x.left, 'Quartal', 'Quartale')}`).join('; ')}` : '',
    c.supply?.length ? `Lieferverträge: ${c.supply.map((x) => `${x.role === 'liefert' ? 'liefert an' : 'bezieht von'} ${x.partner}`).join('; ')}` : '',
    c.board?.length ? `Aufsichtsrat: ${c.board.map((x) => `${x.name} (${num(x.pct * 100, 1)} %)`).join(', ')}${c.boardReq ? ` · offener Antrag: ${c.boardReq.label} (${c.boardReq.text})` : ''}` : '',
    c.bonds?.length ? `Anleihen: ${c.bonds.map((x) => `${x.name} (${x.status === 'live' ? `fällig Tag ${x.matDay}` : x.status === 'default' ? `ausgefallen, Quote ${num((x.recovery ?? 0) * 100, 0)} %` : 'zurückgezahlt'})`).join('; ')}` : '',
    c.iday ? `Investorentag Tag ${c.iday.day}: Aktionärsbrief (${c.iday.tone}) „${c.iday.letter}“${c.iday.report ? ` · Börsenzeitung: ${c.iday.report.text}` : ` · ${c.iday.questions.length} ${plural(c.iday.questions.length, 'Frage', 'Fragen')}`}` : '',
  ];
}

export const TOOLS = [
  {
    name: 'market_overview', title: 'Marktüberblick',
    description: 'Überblick über die Börse von Wiborien: Handelsphase, Handelstag, Indizes, größte Gewinner und Verlierer, Hinweise (Abendhandel, Berichtssaison, Wartung, Szenario) und die nächsten Termine.',
    inputSchema: obj({ top: { type: 'integer', description: 'Anzahl Gewinner/Verlierer (Standard 5, höchstens 15)', minimum: 1, maximum: 15 } }),
    annotations: RO,
    run({ game }, a) {
      const n = a.top ?? 5;
      const mv = game.marketView();
      const tz = game.cfg.timezone;
      const st = mv.tickers.filter((t) => t.kind === 'stock' && Number.isFinite(t.change));
      const pick = (t) => ({ symbol: t.symbol, name: t.name, last: t.last, change: t.change });
      const up = [...st].sort((x, y) => y.change - x.change).slice(0, n).map(pick);
      const down = [...st].sort((x, y) => x.change - y.change).slice(0, n).map(pick);
      const hints = [];
      if (game.maintenance) hints.push(`Wartung: ${game.maintenance.text} – Orders werden derzeit abgelehnt.`);
      if (mv.after) hints.push(`${mv.after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'}: Orders mit venue „evening“ gehen sofort an den Market Maker; normale Orders warten auf die Eröffnungsauktion.`);
      else if (mv.phase !== 'continuous') hints.push(`Kein fortlaufender Handel (${mv.label}): Orders werden für die nächste Auktion gesammelt.`);
      if (mv.marketHaltLevel) hints.push(`Marktweite Handelsunterbrechung aktiv (Stufe ${mv.marketHaltLevel}).`);
      if (mv.reportingSeason) hints.push('Berichtssaison: Viele Unternehmen legen in den nächsten Tagen Zahlen vor.');
      if (mv.season?.scenario) hints.push(`Szenario der Saison: ${mv.season.scenario.title}.`);
      const offers = mv.tickers.filter((t) => t.corp === 'offer').map((t) => t.symbol);
      if (offers.length) hints.push(`Übernahmeangebote laufen für: ${offers.join(', ')}.`);
      const cal = game.calendar(null).items.filter((i) => i.ts >= Date.now()).slice(0, 4);
      const lines = [
        `Handelstag ${mv.day} · ${mv.label}${mv.endsAt ? ` bis ${when(mv.endsAt, tz)}` : ''} · Saison ${mv.season?.n ?? '–'} (endet ${when(mv.season?.endsAt, tz)})`,
        `Indizes: ${mv.indices.map((i) => `${i.name} ${num(i.value)} (${pct(i.change)})`).join(' · ')}${mv.index?.ind ? ` · WIBO-10 vorbörslich ${num(mv.index.ind.value)} (${pct(mv.index.ind.change)})` : ''}`,
        `Gewinner: ${up.map((t) => `${t.symbol} ${pct(t.change)}`).join(', ') || '–'}`,
        `Verlierer: ${down.map((t) => `${t.symbol} ${pct(t.change)}`).join(', ') || '–'}`,
        `Konjunktur: Leitzins ${num(mv.macro?.rate)} % · Inflation ${num(mv.macro?.inflation, 1)} % · BIP ${pct(mv.macro?.gdp, 1)}`,
        ...hints.map((h) => `Hinweis: ${h}`),
        ...(cal.length ? [`Nächste Termine: ${cal.map((i) => `${when(i.ts, tz)} ${i.title}`).join(' · ')}`] : []),
      ];
      return {
        text: lines.join('\n'),
        data: {
          day: mv.day, phase: mv.phase, phaseLabel: mv.label, endsAt: iso(mv.endsAt), after: mv.after ?? null, maintenance: !!game.maintenance,
          season: mv.season?.n ?? null, seasonEndsAt: iso(mv.season?.endsAt), indices: mv.indices, gainers: up, losers: down,
          macro: { rate: mv.macro?.rate, inflation: mv.macro?.inflation, gdp: mv.macro?.gdp, unemployment: mv.macro?.unemployment },
          hints, upcoming: cal.map((i) => ({ at: iso(i.ts), kind: i.kind, title: i.title, symbol: i.symbol ?? null })),
        },
      };
    },
  },
  {
    name: 'list_instruments', title: 'Wertpapiere auflisten',
    description: 'Wertpapiere mit Kurs und Tagesveränderung, filterbar nach Segment (Leitindex/Mid/Small), Branche, Anlageklasse, nur ETFs und Suchbegriff.',
    inputSchema: obj({
      segment: { type: 'string', enum: Object.keys(SEGMENTS), description: `Segment der Aktie: ${Object.entries(SEGMENTS).map(([k, v]) => `„${k}“ = ${v.name}`).join(', ')}` },
      sector: { type: 'string', description: `Branche (Schlüssel oder Name), z. B. ${Object.entries(SECTORS).slice(0, 4).map(([k, v]) => `„${k}“ (${v.name})`).join(', ')}`, maxLength: 40 },
      kind: { type: 'string', enum: Object.keys(ASSET_CLASSES), description: `Anlageklasse: ${Object.entries(ASSET_CLASSES).map(([k, v]) => `„${k}“ = ${v}`).join(', ')}` },
      etf: { type: 'boolean', description: 'true = nur ETFs' },
      search: { type: 'string', description: 'Suchbegriff in Symbol oder Name', maxLength: 40 },
      limit: S.limitN(50, 100),
    }),
    annotations: RO,
    run({ game }, a) {
      let list = game.tickers();
      if (a.etf) list = list.filter((t) => t.kind === 'etf');
      if (a.kind) list = list.filter((t) => t.kind === a.kind);
      if (a.segment) list = list.filter((t) => t.seg === a.segment);
      if (a.sector) {
        const q = a.sector.trim().toLowerCase();
        const keys = Object.entries(SECTORS).filter(([k, v]) => k.toLowerCase() === q || v.name.toLowerCase().includes(q)).map(([k]) => k);
        list = list.filter((t) => t.kind === 'stock' && keys.includes(t.sector));
      }
      if (a.search) { const q = a.search.trim().toLowerCase(); list = list.filter((t) => t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)); }
      const total = list.length;
      const items = list.slice(0, a.limit ?? 50).map((t) => ({ symbol: t.symbol, name: t.name, kind: t.kind, sector: t.kind === 'stock' ? t.sector : null, segment: t.seg ?? null, last: t.last, change: t.change, bid: t.bid, ask: t.ask }));
      const text = total
        ? [`${total} Wertpapier${total === 1 ? '' : 'e'}${total > items.length ? ` (die ersten ${items.length})` : ''}:`, ...items.map((t) => `${t.symbol} · ${t.name} · ${eur(t.last)} (${pct(t.change)}) · ${kindName(t)}${t.segment ? ` · ${SEGMENTS[t.segment]?.short ?? t.segment}` : ''}`)].join('\n')
        : 'Keine Wertpapiere zu diesem Filter.';
      return { text, data: { total, items } };
    },
  },
  {
    name: 'get_quote', title: 'Kurs abfragen',
    description: 'Aktueller Kurs eines Wertpapiers: Geld/Brief, letzter Kurs, Veränderung zum Vortag, Tagesspanne, Handelsstatus, Orderbuch (beste Stufen) und die erlaubte Limitspanne (±20 % zum letzten Kurs).',
    inputSchema: obj({ symbol: S.symbol }, ['symbol']),
    annotations: RO,
    run({ game }, a) {
      const s = stockOf(game, a.symbol);
      const t = game.tickers().find((x) => x.symbol === s.symbol);
      const d = s.book.depth(3);
      const lo = ceilTick(s.last * 0.8), hi = floorTick(s.last * 1.2);
      const lines = [
        `${t.symbol} · ${t.name} (${kindName(t)})`,
        `Letzter Kurs ${kurs(t.last)} (${pct(t.change)} ggü. Vortag ${kurs(t.prevClose)}) · Geld ${kurs(t.bid)} / Brief ${kurs(t.ask)}`,
        `Tag: Eröffnung ${eur(t.open)} · Hoch ${eur(t.high)} · Tief ${eur(t.low)} · Umsatz ${num(t.volume, 0)} Stück`,
        `Status: ${MKT[t.status] ?? t.status}${t.indicative?.price ? ` · indikativer Auktionspreis ${eur(t.indicative.price)}` : ''}`,
        `Limitspanne für Orders: ${kurs(lo)} bis ${kurs(hi)} (±20 %) · Kursraster ${tickText(t.last)} (${tickBandText(t.last)})`,
        ...(t.ah ? [`Außerbörslich (${t.ah.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'}): letzter Kurs ${eur(t.ah.price)} (${pct(t.ah.change)} ggü. Schlusskurs ${eur(t.ah.close)})`] : []),
        ...(t.ind ? [`Vorbörsliche Indikation ${eur(t.ind.price)} (${pct(t.ind.change)}) – ohne Handel bleibt der Kurs stehen, die Indikation wird mit der Eröffnungsauktion zum Kurs`] : []),
        ...(t.eve ? [`${t.eve.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} (Market Maker): Geld ${eur(t.eve.bid)} / Brief ${eur(t.eve.ask)}, höchstens ${num(t.eve.maxQty, 0)} Stück je Order`] : []),
        `Orderbuch Kauf: ${d.bids.map((x) => `${num(x.qty, 0)} @ ${num(x.price, tickDec(x.price))}`).join(', ') || '–'} · Verkauf: ${d.asks.map((x) => `${num(x.qty, 0)} @ ${num(x.price, tickDec(x.price))}`).join(', ') || '–'}`,
      ];
      return {
        text: lines.join('\n'),
        data: {
          symbol: t.symbol, name: t.name, kind: t.kind, last: t.last, prevClose: t.prevClose, change: t.change, bid: t.bid, ask: t.ask,
          open: t.open, high: t.high, low: t.low, volume: t.volume, status: t.status, indicative: t.indicative?.price ?? null,
          limitRange: { min: lo, max: hi }, tick: tickOf(t.last), evening: t.eve ?? null, book: { bids: d.bids, asks: d.asks },
          indication: t.ind ?? null, offExchange: t.ah ?? null, close: t.close ?? null,
        },
      };
    },
  },
  {
    name: 'get_company', title: 'Unternehmen / Wertpapier im Detail',
    description: 'Kennzahlen eines Wertpapiers: bei Aktien KGV, Gewinn je Aktie, Dividende, Analysten, Rating, Bilanz-Historie der letzten Stichtage, Aktionärsstruktur und eigener Anteil; bei ETFs NAV, Kosten und die größten Bestandteile; bei Anleihen und anderen Anlageklassen die wichtigsten Daten.',
    inputSchema: obj({ symbol: S.symbol }, ['symbol']),
    annotations: RO,
    run({ game, p }, a) {
      const s = stockOf(game, a.symbol);
      const c = game.company(s.symbol, p.id);
      if (s.kind === 'etf') {
        const e = c.etf ?? {};
        const top = (e.members ?? []).slice(0, 15).map((m) => ({ symbol: m.symbol, name: m.name, weight: r(m.weight * 100, 2) }));
        const text = [`${c.name} (${c.symbol}) – ETF${e.indexName ? ` auf ${e.indexName}` : ''}`, `Kurs ${eur(c.last)} · NAV ${eur(e.nav)} · Auf-/Abschlag ${pct(Number.isFinite(e.premium) ? e.premium * 100 : null)} · laufende Kosten ${num(Number.isFinite(e.ter) ? e.ter * 100 : NaN)} % p. a.`,
          `${e.distribution ?? ''}`, `Größte Bestandteile: ${top.map((m) => `${m.symbol} ${num(m.weight, 1)} %`).join(', ') || '–'}`].filter(Boolean).join('\n');
        return { text, data: { symbol: c.symbol, name: c.name, kind: 'etf', last: c.last, nav: e.nav ?? null, premium: e.premium ?? null, ter: e.ter ?? null, index: e.indexName ?? null, members: top, sectors: (e.sectorWeights ?? []).map((x) => ({ name: x.name, weight: r(x.weight * 100, 2) })) } };
      }
      if (s.kind !== 'stock') {
        const info = c.info ?? {};
        const fb = c.fixedBond, w = c.wheat;   // Team Märkte: Anleihe mit fester Fälligkeit, Weizen
        const text = [`${c.name} (${c.symbol}) – ${c.kindName}`, c.desc ? String(c.desc).slice(0, 300) : '', `Kurs ${eur(c.last)} · Vortag ${eur(c.prevClose)}${Number.isFinite(info.yield) ? ` · Rendite ${num(info.yield, 2)} %` : ''}${Number.isFinite(info.duration) ? ` · Duration ${num(info.duration, 1)}` : ''}`,
          c.credit ? `Emittent: ${c.credit.issuerName ?? c.credit.issuer ?? ''} · Rating ${c.credit.rating ?? '–'} · Risikoaufschlag ${num((c.credit.spread ?? 0) * 100, 0)} Bp. ggü. Staatsanleihen` : '',
          Number.isFinite(info.coupon) && info.kind === 'bond' ? `Kupon ${num(info.coupon, 3)} % p. a. · Restlaufzeit ${num(info.maturity, 2)} Jahre${fb ? ` · fällig in ${days(fb.matIn)} (Rückzahlung zu 100 €) · Status ${fb.status}` : ' (konstant)'}` : '',
          w ? `Weizen: ${w.month} (${w.stage}) · Saisonanteil am Spotmarkt ${pct(w.season * 100, 1)} (im Kurs eingepreist) · Ernteprognose ${pct(w.forecast * 100, 1)} ggü. Mittel · Weltmarkt ${pct(w.world * 100, 1)} · nächster Erntebericht in ${days(w.nextHarvestIn)}${w.exportStop ? ' · Exportstopp gilt' : ''}${w.reserve ? ' · Getreidereserve gilt' : ''}` : ''].filter(Boolean).join('\n');
        return {
          text,
          data: {
            symbol: c.symbol, name: c.name, kind: c.kind, last: c.last, prevClose: c.prevClose, yield: info.yield ?? null, duration: info.duration ?? null,
            ...(info.kind === 'bond' ? { coupon: info.coupon ?? null, maturity: r(info.maturity, 3), fixed: !!info.fixed, matIn: fb?.matIn ?? null, status: fb?.status ?? null } : {}),
            ...(c.credit ? { issuer: c.credit.issuer, rating: c.credit.rating ?? null, spread: r(c.credit.spread, 3), govYield: r(fb?.govYield ?? c.credit.govYield, 3) } : {}),
            ...(w ? { wheat: { month: w.month, stage: w.stage, season: r(w.season, 4), forecast: r(w.forecast, 4), world: r(w.world, 4), nextHarvestIn: w.nextHarvestIn, exportStop: w.exportStop, reserve: w.reserve } } : {}),
          },
        };
      }
      const cr = c.credit;
      const bsHist = (cr?.qhist ?? []).slice(0, 8).map((h) => ({ day: h.day, label: h.label, eps: h.eps ?? null, revenue: h.revenue ?? null, equity: h.eq ?? null, debt: h.debt ?? null, netDebt: h.nd ?? null, roe: h.roe ?? null, leverage: h.lev ?? null, rating: h.rating ?? null }));
      const st = c.structure;
      const an = c.analysts;
      const lines = [
        `${c.name} (${c.symbol}) · ${c.sectorName}${c.seg ? ` · ${SEGMENTS[c.seg]?.name ?? c.seg}` : ''}`,
        c.desc ? String(c.desc).slice(0, 300) : '',
        `Kurs ${eur(c.last)} · Börsenwert ${mio(c.mcap)} · KGV ${num(c.pe, 1)} (Branche ${num(c.sectorPe, 1)}) · Gewinn je Aktie (12 Monate) ${eur(c.epsTTM)} · Dividendenrendite ${num(c.divYield * 100)} %`,
        `Nächste Zahlen ${c.earningsIn > 0 ? `in ${days(c.earningsIn)}` : 'heute'} (Konsens ${fmtEps(c.consensus)} € je Aktie)${c.exDivIn !== null && c.exDivIn >= 0 ? ` · ex Dividende in ${days(c.exDivIn)} (${eur(c.pendingDividend)})` : ''}`,
        an ? `Analysten: ${an.buy} Kaufen / ${an.hold} Halten / ${an.sell} Verkaufen · Kursziel ${eur(an.target)} (${eur(an.low)}–${eur(an.high)})` : '',
        cr ? `Rating ${cr.rating} (Ausblick ${cr.outlook}) · Eigenkapital ${mio(cr.equity, 0)} · Schulden ${mio(cr.debt, 0)}${cr.lev !== null ? ` · Nettoverschuldung/EBITDA ${num(cr.lev, 2)}` : ''} · EK-Rendite ${num(cr.roe * 100, 1)} % · KBV ${num(cr.pb, 2)}` : '',
        bsHist.length ? `Bilanz-Historie: ${bsHist.slice(0, 4).map((h) => `${h.label ?? `Tag ${h.day}`}: EPS ${Number.isFinite(h.eps) ? fmtEps(h.eps) : '–'} · ${h.rating ?? '–'}`).join(' | ')}` : '',
        st ? `Aktionäre: Streubesitz ${num(st.freeFloat, 1)} % · Spieler gesamt ${num(st.playersPct, 2)} %${st.major.length ? ` · Großaktionäre: ${st.major.map((m) => `${m.name} ${num(m.pct, 2)} %`).join(', ')}` : ''}${st.control ? ` · kontrolliert von ${st.control.name}` : ''}` : '',
        c.stake?.qty ? `Dein Anteil: ${num(c.stake.qty, 0)} Stück = ${num(c.stake.pct, 3)} %${c.stake.next ? ` (nächste Meldeschwelle ${c.stake.next} % in ${num(c.stake.nextQty, 0)} Stück)` : ''}` : '',
      ].filter(Boolean);
      return {
        text: lines.join('\n'),
        data: {
          symbol: c.symbol, name: c.name, sector: c.sector, sectorName: c.sectorName, segment: c.seg ?? null, last: c.last, mcap: r(c.mcap, 0), shares: c.shares,
          pe: r(c.pe, 2), sectorPe: c.sectorPe, epsTTM: r(c.epsTTM, 3), divYield: r(c.divYield, 5), growth: r(c.growth, 4), earningsIn: c.earningsIn, consensus: r(c.consensus, 3),
          exDivIn: c.exDivIn, pendingDividend: c.pendingDividend ?? null,
          analysts: an ? { buy: an.buy, hold: an.hold, sell: an.sell, target: r(an.target), low: r(an.low), high: r(an.high) } : null,
          rating: cr ? { rating: cr.rating, outlook: cr.outlook, equity: r(cr.equity, 0), debt: r(cr.debt, 0), netDebt: r(cr.netDebt, 0), roe: r(cr.roe, 4), leverage: r(cr.lev, 2), pb: r(cr.pb, 2) } : null,
          bsHist,
          shareholders: st ? { freeFloat: r(st.freeFloat, 3), playersPct: r(st.playersPct, 3), major: st.major.map((m) => ({ name: m.name, pct: r(m.pct, 3), rival: m.rival })), control: st.control } : null,
          stake: c.stake ? { qty: c.stake.qty, pct: r(c.stake.pct, 4), next: c.stake.next, nextQty: c.stake.nextQty, offerQty: c.stake.offerQty } : null,
        },
      };
    },
  },
  {
    name: 'list_bonds', title: 'Unternehmensanleihen',
    description: 'Alle handelbaren Unternehmensanleihen mit Emittent, Rating, Kupon, Rendite, Risikoaufschlag gegenüber Staatsanleihen und Restlaufzeit (konstant oder mit festem Fälligkeitstag), dazu die letzten Emissionen, Rückzahlungen und Ausfälle.',
    inputSchema: obj({}),
    annotations: RO,
    run({ game }) {
      const list = game.mktBonds?.overview() ?? [];
      const hist = game.mktBonds?.history?.slice(0, 8) ?? [];
      const lines = [
        list.length ? `${list.length} Unternehmensanleihen (nach Risikoaufschlag sortiert):` : 'Keine Unternehmensanleihen im Handel.',
        ...list.map((b) => `${b.symbol} ${b.name} · ${b.rating ?? '–'} · Kurs ${eur(b.last)} · Kupon ${num(b.coupon, 3)} % · Rendite ${num(b.yield, 2)} % · Aufschlag ${num(b.spread * 100, 0)} Bp. · ${b.fixed ? `fällig in ${days(b.matIn)}` : `Laufzeit ${num(b.maturity, 0)} Jahre (konstant)`}`),
        hist.length ? `Zuletzt: ${hist.map((h) => h.text).join(' | ')}` : '',
      ].filter(Boolean);
      return { text: lines.join('\n'), data: { bonds: list.map((b) => ({ ...b, yield: r(b.yield, 3), spread: r(b.spread, 3), maturity: r(b.maturity, 3) })), history: hist } };
    },
  },
  {
    name: 'get_chart', title: 'Kursverlauf',
    description: 'Kursverlauf eines Wertpapiers für einen Zeitraum (1T, 1W, 1M, 1Q, 1J, Max), auf höchstens „points“ Kerzen verdichtet (Eröffnung, Hoch, Tief, Schluss, Umsatz).',
    inputSchema: obj({
      symbol: S.symbol,
      range: { type: 'string', enum: ['1T', '1W', '1M', '1Q', '1J', 'Max'], description: 'Zeitraum (Standard 1M)' },
      points: { type: 'integer', description: 'Höchstzahl Kerzen (Standard 30, höchstens 120)', minimum: 5, maximum: 120 },
    }, ['symbol']),
    annotations: RO,
    run({ game }, a) {
      const s = stockOf(game, a.symbol);
      const range = a.range ?? '1M';
      const ch = game.chartRange(s.symbol, range);
      const bars = (ch.bars ?? []).filter((b) => Number.isFinite(b.c));
      const max = a.points ?? 30;
      const step = Math.max(1, Math.ceil(bars.length / max));
      const out = [];
      for (let i = 0; i < bars.length; i += step) {
        const g = bars.slice(i, i + step);
        out.push({ t: iso(g[0].ts ?? g[0].t) ?? null, day: g[0].day ?? null, o: r(g[0].o), h: r(Math.max(...g.map((b) => b.h ?? b.c))), l: r(Math.min(...g.map((b) => b.l ?? b.c))), c: r(g.at(-1).c), v: g.reduce((x, b) => x + (b.v ?? 0), 0) });
      }
      if (!out.length) return { text: `${s.symbol} ${range}: noch keine Kursdaten.`, data: { symbol: s.symbol, range, bars: [] } };
      const first = ch.base ?? out[0].o, last = out.at(-1).c;
      const hi = Math.max(...out.map((b) => b.h)), lo = Math.min(...out.map((b) => b.l));
      const tz = game.cfg.timezone;
      const label = (b) => (ch.level === 'minute' ? when(Date.parse(b.t), tz) : `Tag ${b.day ?? '?'}`);
      const text = [`${s.symbol} ${range}: ${eur(first)} → ${eur(last)} (${pct(first ? (last / first - 1) * 100 : null)}) · Hoch ${eur(hi)} · Tief ${eur(lo)} · ${out.length} Kerzen${step > 1 ? ` (je ${step} zusammengefasst)` : ''}`,
        ...out.map((b) => `${label(b)}: ${num(b.o)} / ${num(b.h)} / ${num(b.l)} / ${num(b.c)}`)].join('\n');
      return { text, data: { symbol: s.symbol, range, level: ch.level, base: r(first), bars: out } };
    },
  },
  {
    name: 'get_news', title: 'Nachrichten',
    description: 'Neueste Meldungen (auf Wiborien übertragenes Weltgeschehen und Spielereignisse) mit Stimmung und betroffenen Branchen bzw. Wertpapieren, optional nur zu einem Symbol.',
    inputSchema: obj({ symbol: { ...S.symbol, description: 'Nur Meldungen zu diesem Wertpapier (optional)' }, limit: S.limitN(10, 30) }),
    annotations: RO,
    run({ game }, a) {
      let list = game.news;
      if (a.symbol) {
        const s = stockOf(game, a.symbol);
        list = list.filter((n) => n.symbol === s.symbol || n.affected?.includes(s.symbol) || (s.kind === 'stock' && n.sectors?.includes(s.sector)));
      }
      const tz = game.cfg.timezone;
      const items = list.slice(0, a.limit ?? 10).map((n) => ({ at: iso(n.ts), title: n.title, source: n.source ?? null, sentiment: r(n.sentiment ?? 0, 2), symbol: n.symbol ?? null, sectors: n.sectors ?? [], affected: n.affected ?? [] }));
      const mood = (x) => (x > 0.15 ? 'positiv' : x < -0.15 ? 'negativ' : 'neutral');
      const text = items.length ? items.map((n) => `${when(Date.parse(n.at), tz)} · ${n.title}${n.source ? ` (${n.source})` : ''} · ${mood(n.sentiment)}${n.symbol ? ` · ${n.symbol}` : ''}`).join('\n') : 'Keine Meldungen.';
      return { text, data: { items } };
    },
  },
  {
    name: 'get_portfolio', title: 'Depot',
    description: 'Eigenes Depot: Positionen mit Einstand, Kurs, Gewinn/Verlust, Bargeld, verfügbare Kaufkraft, Depotwert, Rendite, Tagesergebnis, Margin (Leerverkauf) und Steuerkarte (Abgeltungsteuer, Freibetrag, Verlusttöpfe).',
    inputSchema: obj({ account: S.account }),
    annotations: RO,
    run({ game, p }, a) {
      const pf = game.portfolio(game.resolveAccount(p, a.account ?? 'main'));
      const tx = pf.tax ?? {};
      const pos = pf.positions.map((x) => ({ symbol: x.symbol, qty: x.qty, avgCost: r(x.avgCost, 4), last: x.last, value: r(x.value), pnl: r(x.pnl), pnlPct: r(x.pnlPct), dayChange: r(x.dayChange), short: x.short }));
      const lines = [
        `Depotwert ${eur(pf.equity)} · Rendite ${pct(pf.returnPct)} (Start ${eur(pf.startCash, 0)}) · heute ${eur(pf.dayPnL)} (${pct(pf.dayPnLPct)})`,
        `Bargeld ${eur(pf.cash)} · verfügbar ${eur(pf.available)} · Trades ${pf.trades}${pf.rank ? ` · Rang ${pf.rank.rank} von ${pf.rank.of}` : ''}`,
        pf.kaufkraft ? `Inflation: Preise seit Start ${pct(pf.kaufkraft.priceChangePct)} · reale Rendite ${pct(pf.kaufkraft.realReturnPct)} · Kaufkraftverlust des Bargelds seit Start ${eur(pf.kaufkraft.cashLossStart)}, auf ein Spieljahr ${eur(pf.kaufkraft.cashLossYear)}` : '',
        `Margin: Long ${eur(pf.longValue)} · Short ${eur(pf.shortValue)} · Auslastung ${num(Number.isFinite(pf.marginUsage) ? pf.marginUsage * 100 : NaN, 1)} %${pf.locked ? ' · GESPERRT (Margin Call)' : ''}`,
        pf.crypto?.on ? `Krypto-Grenze: höchstens ${num(pf.crypto.pct, 0)} % des Depotwerts (${eur(pf.crypto.cap)}) · gehalten ${eur(pf.crypto.held)} · offene Kauforders ${eur(pf.crypto.pending)} · Spielraum ${eur(pf.crypto.room)}` : '',
        tx.on ? `Steuer: gezahlt ${eur(tx.paid)} · Freibetrag übrig ${eur(tx.allowanceLeft)} · Verlusttopf Aktien ${eur(tx.stockLossPot)} / allgemein ${eur(tx.generalLossPot)} · latent ${eur(tx.latent)}` : `Steuer: ${tx.exempt ? 'dieses Depot ist steuerfrei' : tx.nextSeason ? 'ab nächster Saison aktiv' : 'aus'}`,
        pos.length ? 'Positionen:' : 'Keine Positionen.',
        ...pos.map((x) => `${x.symbol}: ${num(x.qty, 0)} Stück${x.short ? ' (leerverkauft)' : ''} · Einstand ${eur(x.avgCost)} · Kurs ${eur(x.last)} · Wert ${eur(x.value)} · G/V ${eur(x.pnl)} (${pct(x.pnlPct)})`),
        pf.orders.length + pf.cond.length ? `Offene Orders: ${pf.orders.length + pf.cond.length} (list_orders zeigt sie)` : '',
      ].filter(Boolean);
      return {
        text: lines.join('\n'),
        data: {
          account: pf.kind, cash: r(pf.cash), available: r(pf.available), equity: r(pf.equity), startCash: pf.startCash, returnPct: r(pf.returnPct, 3), dayPnL: r(pf.dayPnL), trades: pf.trades,
          rank: pf.rank, margin: { long: r(pf.longValue), short: r(pf.shortValue), shortCapacity: r(pf.shortCapacity), usage: r(pf.marginUsage, 4), locked: pf.locked },
          tax: tx.on ? { paid: r(tx.paid), allowanceLeft: r(tx.allowanceLeft), stockLossPot: r(tx.stockLossPot), generalLossPot: r(tx.generalLossPot), latent: r(tx.latent), rate: tx.fullRate ?? tx.rate } : { on: false },
          positions: pos, openOrders: pf.orders.length + pf.cond.length,
          crypto: pf.crypto?.on ? { maxPct: pf.crypto.pct, cap: r(pf.crypto.cap), held: r(pf.crypto.held), pending: r(pf.crypto.pending), room: r(pf.crypto.room) } : { on: false },
          ...(pf.kaufkraft ? { kaufkraft: { priceChangePct: r(pf.kaufkraft.priceChangePct, 4), realReturnPct: r(pf.kaufkraft.realReturnPct, 3), inflationPct: pf.kaufkraft.inflationPct, cashLossStart: r(pf.kaufkraft.cashLossStart), cashLossYear: r(pf.kaufkraft.cashLossYear), yearBasis: pf.kaufkraft.yearBasis } } : {}),
        },
      };
    },
  },
  {
    name: 'list_orders', title: 'Offene Orders',
    description: 'Offene Orders des Depots: Limit- und Market-Orders im Buch (auch für die Auktion vorgemerkte) sowie bedingte Orders (Stop-Loss, Stop-Limit, Take-Profit, Trailing-Stop) mit ID zum Streichen.',
    inputSchema: obj({ account: S.account }),
    annotations: RO,
    run({ game, p }, a) {
      const pf = game.portfolio(game.resolveAccount(p, a.account ?? 'main'));
      const orders = pf.orders.map((o) => ({ id: String(o.id), symbol: o.symbol, side: o.side, type: o.type, qty: o.qty, filled: o.filled, limit: o.price, status: o.status, tif: o.tif }));
      const cond = pf.cond.map((c) => ({ id: String(c.id), symbol: c.symbol, side: c.side, type: c.type, qty: c.qty, trigger: r(c.trigger), limit: c.price ?? null, label: c.label }));
      const lines = [
        ...orders.map((o) => `#${o.id} ${SIDE[o.side]} ${num(o.qty, 0)} ${o.symbol} · ${TYPE[o.type] ?? o.type}${o.limit ? ` ${eur(o.limit)}` : ''} · ${STATUS[o.status] ?? o.status}${o.filled ? ` (${num(o.filled, 0)} ausgeführt)` : ''}`),
        ...cond.map((c) => `#${c.id} ${SIDE[c.side]} ${num(c.qty, 0)} ${c.symbol} · ${c.label} bei ${eur(c.trigger)}${c.limit ? ` · Limit ${eur(c.limit)}` : ''}`),
      ];
      return { text: lines.length ? lines.join('\n') : 'Keine offenen Orders.', data: { orders, conditional: cond } };
    },
  },
  {
    name: 'get_leaderboard', title: 'Rangliste',
    description: 'Rangliste der laufenden Saison nach Depotwert (nur Spieler mit Mindestzahl an Trades), mit eigenem Rang. Kennzeichen: KI = computergesteuerter Rivale, Agent = Spieler handelt per MCP-Schlüssel.',
    inputSchema: obj({ limit: S.limitN(20, 50) }),
    annotations: RO,
    run({ game, p }, a) {
      const b = game.prog.leaderboard();
      const own = game.prog.rankOf(p.id);
      const items = b.equity.slice(0, a.limit ?? 20).map((x) => ({ rank: x.rank, name: x.name, returnPct: r(x.returnPct, 3), realPct: r(x.realPct, 3), equity: r(x.equity, 0), trades: x.trades, rival: !!x.bot, agent: !!x.agent }));
      const text = [`Saison ${b.season?.n ?? '–'} · ${own ? `dein Rang: ${own.rank} von ${own.of}` : `du bist noch nicht in der Wertung (mind. ${b.minTrades} Trades)`}`,
        ...items.map((x) => `${x.rank ?? 'a. K.'}. ${x.name}${x.rival ? ' [KI]' : ''}${x.agent ? ' [Agent]' : ''} · ${pct(x.returnPct)} · ${eur(x.equity, 0)} · ${x.trades} Trades`)].join('\n');
      return { text, data: { season: b.season?.n ?? null, minTrades: b.minTrades, own, items } };
    },
  },
  {
    name: 'get_calendar', title: 'Termine',
    description: 'Kommende Termine: Quartalszahlen, Ex-Dividende, Konjunkturdaten, Zinsentscheid, Abstimmungen, Hauptversammlungen, Auktionen, Fälligkeiten eigener Hebelprodukte, Saisonende.',
    inputSchema: obj({ symbol: { ...S.symbol, description: 'Nur Termine zu diesem Wertpapier (optional)' }, limit: S.limitN(15, 60) }),
    annotations: RO,
    run({ game, p }, a) {
      let items = game.calendar(p).items;
      if (a.symbol) { const s = stockOf(game, a.symbol); items = items.filter((i) => i.symbol === s.symbol); }
      const tz = game.cfg.timezone;
      const list = items.slice(0, a.limit ?? 15).map((i) => ({ at: iso(i.ts), dayIn: i.dayIn ?? null, kind: i.kind, symbol: i.symbol ?? null, title: i.title, detail: i.detail ?? null }));
      const text = list.length ? list.map((i) => `${when(Date.parse(i.at), tz)}${i.dayIn > 0 ? ` (in ${days(i.dayIn)})` : ''} · ${i.title}${i.detail ? ` – ${i.detail}` : ''}`).join('\n') : 'Keine Termine.';
      return { text, data: { items: list } };
    },
  },
  {
    name: 'get_budget', title: 'Staatshaushalt',
    description: 'Staatshaushalt Wiboriens (nur lesen): Schulden, Defizit, Rating, Risikoaufschlag, Einnahmen nach Art und Ausgaben nach Bereich in % des BIP und Mrd. €, Vergleich zum Vorjahr und die Abgeltungsteuer, die alle Spieler zusammen gezahlt haben.',
    inputSchema: obj(),
    annotations: RO,
    run({ game }) {
      const gv = game.gov;
      const bv = gv.budgetView();
      const b = gv.budget;
      const mrd = (x) => `${num(x, x >= 10 ? 0 : 1)} Mrd. €`;
      const line = (x) => `${x.label}: ${num(x.pct, 2)} % (${mrd(x.mrd)})${Number.isFinite(x.prev) ? ` · Vorjahr ${num(x.prev, 2)} %` : ''}`;
      const text = [
        `Haushaltsjahr ${bv.year} · nominales BIP ${num(bv.gdpNom, 0)} Mrd. € · Schulden ${num(b.debt, 1)} % (${num(bv.debtMrd, 0)} Mrd. €) · Defizit ${num(b.deficit, 2)} % (${mrd(bv.deficitMrd)}) · Rating ${b.rating} · Risikoaufschlag ${num(gv.riskPremium(), 2)} Pp.`,
        `Einnahmen ${num(bv.totalRev, 2)} % des BIP:`, ...bv.rev.map((x) => `  ${line(x)}`),
        `Ausgaben ${num(bv.totalExp, 2)} % des BIP:`, ...bv.exp.map((x) => `  ${line(x)}`),
        `Defizit = strukturell ${num(bv.split.structural, 2)} + konjunkturell ${num(bv.split.cyclical, 2)} + Zinsen ${num(bv.split.interest, 2)} (Prozentpunkte)`,
        `Abgeltungsteuer der Spieler: ${eur(bv.playerTax.season)} in dieser Saison, ${eur(bv.playerTax.total)} insgesamt`,
      ].join('\n');
      return { text, data: { debt: r(b.debt, 2), deficit: r(b.deficit, 3), rating: b.rating, riskPremium: r(gv.riskPremium(), 3), crisis: !!b.crisis, ...bv } };
    },
  },
  {
    name: 'get_profile', title: 'Eigenes Profil',
    description: 'Eigener Spieler: Name, Stufe, Liga, Battle-Elo, Erfolge, Aufsichtsstatus und die Rechte des verwendeten Schlüssels.',
    inputSchema: obj(),
    annotations: RO,
    run({ game, p, key, cfg }) {
      const pr = game.profile(p);
      const trade = key.scope === 'trade' && cfg.mcpTrade;
      const text = [`${pr.name} · Stufe ${pr.level} · Liga ${pr.tier} · Elo ${pr.elo} · ${pr.achievements.length} Erfolge`,
        `Aufsicht: ${pr.compliance?.warnings ?? 0} Verwarnungen, ${pr.compliance?.fines ?? 0} Bußgelder`,
        `Schlüssel „${key.name}“: ${trade ? 'Lesen + Handeln' : key.scope === 'trade' ? 'Lesen (Handeln ist von der Spielleitung abgeschaltet)' : 'Nur lesen'} · höchstens ${cfg.mcpRateLimit} Aufrufe und ${cfg.mcpOrderLimit} Orders pro Minute`].join('\n');
      const car = pr.career;
      return { text: car ? `${text}\nKarriere: ${car.title} · ${car.points} Karrierepunkte (Details: get_career)` : text, data: { name: pr.name, level: pr.level, tier: pr.tier, elo: pr.elo, xp: pr.xp, achievements: pr.achievements.length, career: car ?? null, compliance: pr.compliance, key: { name: key.name, scope: key.scope, canTrade: trade }, limits: { callsPerMin: cfg.mcpRateLimit, ordersPerMin: cfg.mcpOrderLimit } } };
    },
  },
  {
    name: 'get_career', title: 'Karriere über alle Saisons',
    description: 'Karriere (nur lesen): Karrierepunkte gesamt und Karriererang, Punkte je Saison mit Begründung je Baustein, Trophäen, Ø-Perzentil der letzten vier Saisons, Jahreswertung, eigener Platz in der ewigen Rangliste und der Zwischenstand der laufenden Saison. Optional ein anderer Spieler (öffentliche Angaben). Karrierepunkte bringen nur Ansehen, keine Spielwerte.',
    inputSchema: obj({ name: { type: 'string', description: 'Anderer Spieler (optional, nur öffentliche Angaben)', minLength: 3, maxLength: 20 }, seasons: S.limitN(8, 40) }),
    annotations: RO,
    run({ game, p }, a) {
      const other = a.name ? game.byName(String(a.name)) : null;
      if (a.name && (!other || other.banned)) throw new Error(`Spieler „${String(a.name).slice(0, 20)}“ nicht gefunden`);
      const who = other ?? p;
      if (who.rival) throw new Error('Computergesteuerte Rivalen haben keine Karriere');
      const v = other && other.id !== p.id ? game.career.publicView(who) : game.career.view(who);
      const b = game.career.board(who);
      const list = v.archive.slice(0, a.seasons ?? 8);
      const lines = [
        `${who.name}: ${v.title} · ${v.points} Karrierepunkte${v.rank.next ? ` (nächster Rang „${v.rank.next.title}“ ab ${v.rank.next.min})` : ' (höchster Rang)'}`,
        `Alle Saisons: ${b.me?.eternal ? `Platz ${b.me.eternal.rank} von ${b.me.eternal.of}` : 'noch nicht platziert'} · Jahreswertung ${v.year.n} (Saisons ${v.year.from}–${v.year.to}): ${v.year.pts} Punkte${b.me?.year ? `, Platz ${b.me.year.rank}` : ''} · Ø-Perzentil letzte 4 Saisons: ${v.avgPct ?? '–'}`,
        ...list.map((e) => `Saison ${e.n}: ${e.pts} Punkte · ${e.rank ? `Platz ${e.rank} von ${e.of}` : 'nicht gewertet'} · ${pct(e.returnPct)}${Number.isFinite(e.indexPct) ? ` (Index ${pct(e.indexPct)})` : ''}${e.tier ? ` · Liga ${e.tier}${e.leagueChange ? ` (${e.leagueChange})` : ''}` : ''}${e.trophy ? ` · Trophäe: ${e.trophy.label}` : ''}${e.firm ? ` · Firma ${e.firm.name}${e.firm.rank ? ` Platz ${e.firm.rank}` : ''}` : ''}${e.est ? ' · aus Altdaten' : ''}`),
      ];
      if (v.details) for (const e of list.slice(0, 1)) { const d = v.details[e.n]; if (d) lines.push(`So kamen die Punkte in Saison ${e.n} zustande: ${d.parts.map((x) => `${x.label} ${x.pts} (${x.why})`).join('; ')}${d.capped ? ` – gedeckelt auf ${v.cap}` : ''}`); }
      if (v.preview) lines.push(`Laufende Saison ${v.preview.season} (Zwischenstand): voraussichtlich ${v.preview.pts} Punkte`);
      return { text: lines.join('\n'), data: { name: who.name, points: v.points, title: v.title, rank: v.rank, avgPct: v.avgPct, year: v.year, yearWins: v.yearWins, eternal: b.me?.eternal ?? null, yearRank: b.me?.year ?? null, seasons: list, preview: v.preview ?? null } };
    },
  },
  {
    name: 'get_company_portrait', title: 'Firmenporträt',
    description: 'Firmenporträt einer Aktie (auch nicht mehr notierter Firmen): Kopfdaten, Firmengeschichte mit Geschäftsmodell, Produkten, Meilensteinen, Chancen und Risiken, Kennzahlen über die Quartale, Kursvergleich mit Index und Branche, Aktionäre und Leihe, Chronik, Anleihen, Wettbewerber und ein Analystenfazit ohne Empfehlung.',
    inputSchema: obj({ symbol: S.symbol }, ['symbol']),
    annotations: RO,
    run({ game }, a) {
      const s = stockOf(game, a.symbol);
      const v = game.portrait.view(s.symbol);
      const h = v.head, k = v.kpi ?? {}, cq = v.price.cmp.find((c) => c.key === 'q');
      const text = [
        `${h.name} (${h.symbol}) · ${h.sectorName}${h.listed ? ` · ${h.index}` : ' · nicht mehr notiert'} · Kurs ${eur(h.last)}${h.listed ? ` (${pct(h.change)})` : ''} · Börsenwert ${mio(h.mcap, 0)} · Bonität ${h.rating ?? '–'}`,
        `KGV ${num(k.pe, 1)} (Branche ${num(k.sectorPe, 0)}) · Nettomarge ${num(Number.isFinite(k.margin) ? k.margin * 100 : NaN, 1)} % · Dividendenrendite ${num(Number.isFinite(k.divYield) ? k.divYield * 100 : NaN, 2)} %`,
        cq ? `Quartal: Aktie ${pct(cq.stock, 1)} · ${v.price.indexName} ${pct(cq.index, 1)} · Branche ${pct(cq.sector, 1)}` : '',
        v.peers.length ? `Wettbewerber: ${v.peers.slice(0, 5).map((x) => `${x.symbol} KGV ${num(x.pe, 1)}`).join(', ')}` : '',
        v.fazit ? `Fazit (${v.fazit.by === 'ki' ? 'KI' : 'Vorlage'}): ${v.fazit.text}` : '',
        v.story ? `Geschichte (${v.story.by === 'ki' ? 'KI' : 'Vorlage'}): ${v.story.short} Geschäftsmodell: ${v.story.model} Produkte: ${(v.story.products ?? []).join('; ')}. ${v.story.founding} Meilensteine: ${(v.story.milestones ?? []).map((m) => `${m.year} ${m.text}`).join('; ')}. Chancen: ${(v.story.chances ?? []).join(' ')} Risiken: ${(v.story.risks ?? []).join(' ')}` : '',
      ].filter(Boolean).join('\n');
      return { text, data: v };
    },
  },
  {
    name: 'list_player_firms', title: 'Spielerfirmen',
    description: 'Von Spielern gegründete Firmen (nur lesen): Name, Kürzel, Branche, Stand (nicht notiert, Zeichnung, an der Börse), Gründer. Mit symbol die öffentlichen Angaben einer Gründerfirma: Gründergruppe, Haltefrist, Strategie, Glaubwürdigkeit des Vorstands, gemeldete Eigengeschäfte (Directors\' Dealings), Ad-hoc-Meldungen, Hinweise der Börsenaufsicht, Lobbyregister, letzte Hauptversammlung, Analysten mit Kursziel und Platz in der Unternehmer-Rangliste; dazu Projekte, öffentliche Krisen, Belegschaft, Standorte, Marke, Förderung, Staatsauftrag, Lieferverträge, Aufsichtsrat, Anleihen und Investorentag, grobe Gewinnbrücke (Grundgeschäft und Sondereffekte) und Pressemitteilungen.',
    inputSchema: obj({ symbol: { ...S.symbol, description: 'Kürzel einer Spielerfirma für die Detailangaben (optional)' } }),
    annotations: RO,
    run({ game, p }, a) {
      const STATUS = { startup: 'nicht notiert', ipo: 'Zeichnung läuft', listed: 'an der Börse', closed: 'beendet' };
      const ADHOC_ST = { open: 'offen', covered: 'gedeckt', uncovered: 'nicht gedeckt', void: 'gegenstandslos' };
      if (a.symbol) {
        const info = game.firm.publicInfo(sym(a.symbol), p ?? null);
        if (!info) throw new Error(`„${sym(a.symbol)}“ ist keine Spielerfirma`);
        const text = [
          `${info.name} · Gründer ${info.founder} · ${STATUS[info.status] ?? info.status}${Number.isFinite(info.groupPct) ? ` · Gründergruppe ${num(info.groupPct * 100, 1)} %` : ''}${info.lockUntil ? ` · Haltefrist bis Handelstag ${info.lockUntil}` : ''}`,
          `Strategie: ${Object.values(info.levers ?? {}).join(' · ')}`,
          `Glaubwürdigkeit: ${info.credibility.text}${info.credibility.misses ? ` (${info.credibility.misses} verfehlte Prognosen)` : ''}`,
          info.dd.length ? `Eigengeschäfte: ${info.dd.slice(0, 5).map((d) => `Tag ${d.day} ${d.name} (${d.role}) ${d.side === 'sell' ? 'verkauft' : 'kauft'} ${num(d.qty, 0)} zu ${eur(d.price)}`).join('; ')}` : 'Keine Eigengeschäfte gemeldet.',
          info.adhoc?.length ? `Ad-hoc-Meldungen: ${info.adhoc.slice(0, 4).map((x) => `Tag ${x.day} ${x.label} (${x.sizeLabel}) ${ADHOC_ST[x.status] ?? x.status}`).join('; ')}` : '',
          info.notices?.length ? `Börsenaufsicht: ${info.notices.slice(0, 3).map((x) => `Tag ${x.day} ${x.text}${x.fine ? ` (Bußgeld ${eur(x.fine)})` : ''}`).join('; ')}` : '',
          info.lobby?.length ? `Lobbyregister: ${info.lobby.map((x) => `${x.title} (${x.dir > 0 ? 'dafür' : 'dagegen'})`).join('; ')}${info.scandals ? ` · ${info.scandals} ${plural(info.scandals, 'Skandal', 'Skandale')}` : ''}` : '',
          info.lastAgm ? `Hauptversammlung Tag ${info.lastAgm.day}: ${info.lastAgm.results.map((r) => `${r.title} ${r.ok ? 'angenommen' : 'abgelehnt'}`).join(', ')}` : '',
          info.coverage?.list?.length ? `Analysten: ${info.coverage.list.map((x) => `${x.by} ${x.rating} (Kursziel ${eur(x.target)})`).join('; ')}` : '',
          info.rank ? `Unternehmer-Rangliste: Platz ${info.rank.rank} von ${info.rank.of} (${info.rank.score} Punkte)` : '',
          info.ended ? `Beendet an Handelstag ${info.ended.day} (${info.ended.reason})` : '',
          ...ctlLines(info.ctl),
          ...infoLines(info.info),
        ].filter(Boolean).join('\n');
        return { text, data: info };
      }
      const list = game.firm.view(p).firms;
      const text = list.length ? list.map((x) => `${x.symbol} · ${x.name} · ${x.sectorName ?? x.sector} · ${STATUS[x.status] ?? x.status} · Gründer ${x.founder}`).join('\n') : 'Noch keine Spielerfirmen.';
      return { text, data: { items: list } };
    },
  },
  {
    name: 'player_firm_market', title: 'Staatsaufträge und Firmenanleihen',
    description: 'Markt rund um die Spielerfirmen (nur lesen): offene Ausschreibungen des Beschaffungsamts Wiborien und die letzten Vergaben mit allen Angeboten (Marge, Wertung), dazu alle Firmenanleihen im Handel mit Kupon, Note, Geld- und Briefkurs, Rendite und freiem Volumen.',
    inputSchema: obj({}),
    annotations: RO,
    run({ game, p }) {
      const t = game.firm.tendersList();
      const b = game.firm.bondsList(p ?? null);
      const text = [
        t.open.length ? `Offene Ausschreibungen: ${t.open.map((x) => `${x.title} (${x.sectorName}, ${num(x.volume / 1e6, 1)} Mio. €, Angebote bis Tag ${x.due})`).join('; ')}` : 'Keine offene Ausschreibung.',
        t.done.length ? `Letzte Vergaben: ${t.done.map((x) => `${x.title} → ${x.winner?.name ?? 'niemand'} (${(Array.isArray(x.bids) ? x.bids : []).map((y) => `${y.name} ${num(y.m * 100, 0)} %${y.out ? ' ausgeschlossen' : ''}`).join(', ')})`).join('; ')}` : '',
        b.length ? `Firmenanleihen: ${b.map((x) => `${x.name} · Note ${x.rating ?? '–'} · Geld ${num(x.bid)} / Brief ${num(x.ask)} · Rendite ${num(x.y)} % · frei ${eur(x.free)}${x.mine ? ` · du hältst ${eur(x.mine)}` : ''}`).join('; ')}` : 'Keine Firmenanleihe im Handel.',
      ].filter(Boolean).join('\n');
      return { text, data: { tenders: t, bonds: b } };
    },
  },
  {
    name: 'player_firm_ranking', title: 'Unternehmer der Saison',
    description: 'Rangliste der notierten Spielerfirmen (nur lesen): Wertsteigerung je Aktie seit dem Börsengang mit Dividenden, Zahl der Ausschüttungen, Rating und Punkte; dazu die Ruhmeshalle der vergangenen Saisons.',
    inputSchema: obj({}),
    annotations: RO,
    run({ game }) {
      const v = game.firm.rankingView();
      const text = [
        v.rows.length ? v.rows.slice(0, 15).map((r) => `${r.rank}. ${r.name} (${r.symbol}) · Gründer ${r.founder}${r.rival ? ' (Rivale)' : ''} · ${pct(r.tsr * 100, 1)} seit Börsengang · ${r.dividends} Dividenden · Rating ${r.rating ?? '–'} · ${r.score} Punkte`).join('\n') : 'Noch keine Spielerfirma an der Börse.',
        v.fame.length ? `Ruhmeshalle: ${v.fame.map((e) => `Saison ${e.season}: ${e.top.map((t) => `${t.rank}. ${t.founder} (${t.name})`).join(', ')}`).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
      return { text, data: v };
    },
  },
  {
    name: 'player_firm_depth', title: 'Spielerfirma: Produkte, Marktanteil, Meilensteine',
    description: 'Öffentliche Tiefe einer Spielerfirma (nur lesen): Produkte mit Phase im Lebenszyklus (Anlauf, Wachstum, Reife, Rückgang), Marktanteil in der Branche mit Verlauf je Quartal und den größten Anbietern, Führungskräfte (Schlüsselpersonen), erreichte Meilensteine mit Ranglistenpunkten sowie laufende und frühere Zukäufe.',
    inputSchema: obj({ symbol: { ...S.symbol, description: 'Kürzel der Spielerfirma' } }, ['symbol']),
    annotations: RO,
    run({ game, p }, a) {
      const info = game.firm.publicInfo(sym(a.symbol), p ?? null);
      if (!info) throw new Error(`„${sym(a.symbol)}“ ist keine Spielerfirma`);
      const d = info.depth;
      if (!d) return { text: `${info.name}: keine Angaben (Steuerung abgeschaltet oder Zeichnungsfrist).`, data: null };
      const top = (() => { try { return game.firm.shareRows(game.firm.bySymbol(sym(a.symbol))?.sector).rows.slice(0, 6); } catch { return []; } })();
      const text = [
        `${info.name} · Produkte: ${d.products.length ? d.products.map((x) => `${x.name} (${x.phase})`).join(', ') : 'keine'}${d.prodOld.length ? ` · früher: ${d.prodOld.map((x) => `${x.name} (${x.how})`).join(', ')}` : ''}`,
        d.share ? `Marktanteil: ${num(d.share.now * 100, 2)} %${d.share.rank ? `, Platz ${d.share.rank} von ${d.share.n}` : ''}${d.share.hist.length ? ` · Verlauf: ${d.share.hist.map((h) => `Tag ${h.day} ${num(h.share * 100, 1)} %`).join(', ')}` : ''}` : '',
        top.length ? `Größte Anbieter der Branche: ${top.map((r) => `${r.name} ${num(r.share * 100, 1)} %${r.player ? ' (Spielerfirma)' : ''}`).join(', ')}` : '',
        d.keys.length ? `Führung: ${d.keys.map((k) => `${k.name} (${k.title}, Stärke ${k.str})`).join(', ')}` : 'Keine Schlüsselpersonen.',
        d.miles.length ? `Meilensteine: ${d.miles.map((m) => `${m.label} (Tag ${m.day})`).join(', ')} · ${d.milePts} Ranglistenpunkte` : 'Noch keine Meilensteine.',
        d.buy?.pending ? `Laufender Zukauf: ${d.buy.pending.name} für ${num(d.buy.pending.total / 1e6, 1)} Mio. € (${d.buy.pending.status})` : '',
        d.buy?.done?.length ? `Zukäufe: ${d.buy.done.map((x) => `${x.name} (Tag ${x.day}, ${num(x.total / 1e6, 1)} Mio. €)`).join(', ')}` : '',
      ].filter(Boolean).join('\n');
      return { text, data: { ...d, sectorTop: top } };
    },
  },
  // ---------------------------------------------------------------- Handeln
  {
    name: 'place_order', title: 'Order platzieren', trade: true,
    description: 'Order platzieren – mit denselben Regeln wie im Spiel (Handelszeiten, Auktionen, Limitspanne ±20 %, Margin, Gebühren, Steuer, Börsenaufsicht). side: buy = kaufen, sell = verkaufen, short = leerverkaufen, cover = Leerverkauf eindecken. Außerhalb des fortlaufenden Handels werden Orders für die nächste Auktion gesammelt; im Abendhandel mit venue „evening“ sofort gegen den Market Maker. Verlangt die Antwort eine Bestätigung (z. B. Pflichtangebot ab 30 %), dieselbe Order mit ack: true erneut senden.',
    inputSchema: obj({
      symbol: S.symbol,
      side: { type: 'string', enum: ['buy', 'sell', 'short', 'cover'], description: 'buy = kaufen, sell = verkaufen, short = leerverkaufen, cover = Leerverkauf zurückkaufen' },
      type: { type: 'string', enum: Object.keys(TYPE), description: 'Ordertyp: market, limit, stop (Stop-Loss), stoplimit, takeprofit, trailing (Trailing-Stop)' },
      qty: { type: 'integer', description: 'Stückzahl', minimum: 1, maximum: 1_000_000 },
      limit: { type: 'number', description: 'Limitpreis in € (für limit und stoplimit; im Abendhandel optional). Muss auf dem Kursraster liegen: unter 10 € Schritte von 0,001 €, 10 bis unter 50 € Schritte von 0,005 €, ab 50 € Schritte von 0,01 € (get_quote nennt das Raster)', exclusiveMinimum: 0 },
      trigger: { type: 'number', description: 'Auslösekurs in € (für stop, stoplimit, takeprofit; wird aufs Kursraster gerundet)', exclusiveMinimum: 0 },
      trail_pct: { type: 'number', description: 'Abstand in % für trailing (0,5–30)', minimum: 0.5, maximum: 30 },
      tif: { type: 'string', enum: ['day', 'gtc', 'gtd', 'ioc', 'fok'], description: 'Gültigkeit: day (Standard), gtc (bis auf Widerruf), gtd (bis Datum), ioc, fok' },
      expire_date: { type: 'string', description: 'Datum für tif gtd im Format JJJJ-MM-TT', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      account: S.account,
      venue: { type: 'string', enum: ['exchange', 'evening'], description: 'exchange = Börse (Standard), evening = Abend-/Wochenendhandel sofort beim Market Maker (nur market/limit)' },
      ack: { type: 'boolean', description: 'Bestätigung, wenn die Order eine Pflicht auslöst (Pflichtangebot ab 30 %)' },
      client_id: { type: 'string', description: 'Eigene eindeutige ID (8–64 Zeichen A–Z, a–z, 0–9, _ -): Wird dieselbe Order wiederholt gesendet, führt der Server sie nicht doppelt aus', pattern: '^[A-Za-z0-9_-]{8,64}$' },
    }, ['symbol', 'side', 'type', 'qty']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run({ game, p, run }, a) {
      const s = stockOf(game, a.symbol);
      const acc = game.resolveAccount(p, a.account ?? 'main');
      const have = acc.positions?.[s.symbol]?.qty ?? 0;
      if (a.side === 'cover' && have >= 0) throw new Error(`Keine Leerverkaufsposition in ${s.symbol} – zum Kaufen side „buy“ verwenden`);
      if (a.side === 'cover' && a.qty > -have) throw new Error(`Nur ${-have} Stück ${s.symbol} leerverkauft – höchstens so viele eindecken`);
      if (a.side === 'short' && have > 0) throw new Error(`Du hältst ${have} Stück ${s.symbol} – erst mit side „sell“ verkaufen, dann leerverkaufen`);
      const side = a.side === 'short' ? 'sell' : a.side === 'cover' ? 'buy' : a.side;
      const m = {
        symbol: s.symbol, side, orderType: a.type, qty: a.qty, account: a.account ?? 'main',
        ...(a.limit !== undefined ? { price: a.limit } : {}), ...(a.trigger !== undefined ? { trigger: a.trigger } : {}),
        ...(a.trail_pct !== undefined ? { trailPct: a.trail_pct } : {}), ...(a.tif ? { tif: a.tif } : {}), ...(a.expire_date ? { expireAt: a.expire_date } : {}),
        ...(a.venue === 'evening' ? { venue: 'evening' } : {}), ...(a.ack === true ? { ackOffer: true, ack: true } : {}), ...(a.client_id ? { clientId: a.client_id } : {}),
      };
      const o = { ...(run('order', m).order ?? {}) };
      const words = `${a.side === 'short' ? 'Leerverkauf' : a.side === 'cover' ? 'Eindecken' : SIDE[side]} ${num(a.qty, 0)} ${s.symbol} · ${TYPE[a.type]}${a.limit ? ` ${kurs(a.limit)}` : ''}${a.trigger ? ` · Auslöser ${kurs(a.trigger)}` : ''}`;
      const pf = game.portfolio(acc);
      const filled = o.filled ?? (o.status === 'filled' ? o.qty : 0);
      if (o.status === 'open' && !game.ex.isContinuous(s) && a.venue !== 'evening') o.status = 'queued';
      const status = o.duplicate ? 'bereits empfangen (gleiche client_id) – nicht erneut ausgeführt' : STATUS[o.status] ?? o.status ?? 'angenommen';
      const text = [`Order angenommen: ${words}`, `Order-ID ${o.id ?? '–'} · Status: ${status}${filled ? ` · ${num(filled, 0)} Stück ausgeführt` : ''}${o.avgPrice ? ` zu Ø ${eur(o.avgPrice)}` : ''}`,
        `Bargeld danach ${eur(pf.cash)} · verfügbar ${eur(pf.available)}`].join('\n');
      return { text, data: { order: { id: o.id !== undefined ? String(o.id) : null, symbol: s.symbol, side, type: o.type ?? a.type, qty: o.qty ?? a.qty, filled, limit: o.price ?? a.limit ?? null, status: o.status ?? null, duplicate: !!o.duplicate }, cash: r(pf.cash), available: r(pf.available) } };
    },
  },
  {
    name: 'cancel_order', title: 'Order streichen', trade: true,
    description: 'Offene Order (auch bedingte Order) anhand ihrer ID aus list_orders streichen.',
    inputSchema: obj({ order_id: { type: 'string', description: 'ID der Order (aus list_orders)', minLength: 1, maxLength: 40 } }, ['order_id']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run({ run }, a) {
      const id = String(a.order_id).replace(/^#/, '');
      run('cancel', { orderId: id });
      return { text: `Order ${id} gestrichen.`, data: { cancelled: id } };
    },
  },
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

// ---------------------------------------------------------------- Eingaben prüfen (schlanker JSON-Schema-Prüfer für obige Schemas)
/** @returns {string|null} deutsche Fehlermeldung oder null */
export function checkArgs(schema, args) {
  if (args === undefined || args === null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) return 'Argumente müssen ein Objekt sein';
  for (const k of schema.required ?? []) if (args[k] === undefined || args[k] === null || args[k] === '') return `Pflichtfeld „${k}“ fehlt`;
  for (const [k, v] of Object.entries(args)) {
    const d = schema.properties?.[k];
    if (!d) { if (schema.additionalProperties === false) return `Unbekanntes Feld „${k}“`; continue; }
    if (v === undefined || v === null) continue;
    if (d.type === 'string') {
      if (typeof v !== 'string') return `„${k}“ muss Text sein`;
      if (d.minLength && v.length < d.minLength) return `„${k}“ ist zu kurz`;
      if (d.maxLength && v.length > d.maxLength) return `„${k}“ ist zu lang (höchstens ${d.maxLength} Zeichen)`;
      if (d.pattern && !new RegExp(d.pattern).test(v)) return `„${k}“ hat ein ungültiges Format`;
    } else if (d.type === 'integer' || d.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v) || (d.type === 'integer' && !Number.isInteger(v))) return `„${k}“ muss eine ${d.type === 'integer' ? 'ganze ' : ''}Zahl sein`;
      if (d.minimum !== undefined && v < d.minimum) return `„${k}“ muss mindestens ${d.minimum} sein`;
      if (d.maximum !== undefined && v > d.maximum) return `„${k}“ darf höchstens ${d.maximum} sein`;
      if (d.exclusiveMinimum !== undefined && v <= d.exclusiveMinimum) return `„${k}“ muss größer als ${d.exclusiveMinimum} sein`;
    } else if (d.type === 'boolean' && typeof v !== 'boolean') return `„${k}“ muss true oder false sein`;
    if (d.enum && !d.enum.includes(v)) return `„${k}“: erlaubt sind ${d.enum.map((x) => `„${x}“`).join(', ')}`;
  }
  return null;
}
