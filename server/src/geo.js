// Karte von Wiborien (Aktion „geo“, nur lesen): Firmensitze aller notierten Firmen und Spielerfirmen mit Region,
// Börsenwert, Branche und Stufe für die Gebäude-Illustration, dazu je Region die geschätzte Stimmung (aus der
// Gruppenstimmung und der Bevölkerungsmischung), Proteste und Streiks der letzten Wochen, das Wahlergebnis (Landes-
// ergebnis bzw. Umfrage, regional nach Parteinähe der Gruppen verteilt), Energie (Kostenfaktor der Region, Landesindex)
// und das erfundene Wetter des Tages (offtext/kontext.js), dazu die Ortsbilder vom Bildmodell (places). Geografie: public/js/art/geodata.js (gemeinsam mit dem Browser).
import { REGIONS, REGION_IDS, regionOfHq, regionOfLabel, regionMood, regionVotes } from '../public/js/art/geodata.js';
import { REGIONS as SITE_REGIONS } from './firmrules.js';
import { GROUPS } from './population.js';
import { INDEX_SYMBOLS } from './world.js';
import { kalender, wetter } from './offtext/kontext.js';
import { tierOf } from './firmgrowth.js';

const safe = (fn, d = null) => { try { return fn(); } catch { return d; } };
const r2 = (x) => Math.round(x * 100) / 100;
/** Stufe der Gebäude-Illustration (0 kleiner Betrieb … 4 Campus; Computerfirmen ab 1) einer Computerfirma aus Mitarbeitenden und Börsenwert */
export function npcStage(s, mcap) {
  if (INDEX_SYMBOLS.has(s.symbol)) return 4;
  const e = s.employees ?? 0;
  if (e >= 20_000 || mcap >= 2e10) return 4;
  if (e >= 6000 || mcap >= 5e9) return 3;
  if (e >= 1500 || mcap >= 1e9) return 2;
  return 1;
}
/**
 * Stufe einer Spielerfirma, wie die Firmenstufe (firmgrowth.TIERS): Kleiner Mittelstand – der übernommene Betrieb (Bild
 * Stufe 0), Mittelstand 2, Konzern 3, Indexkandidat 4. Bis Paket 8 sah Stufe 0 nur eine nicht notierte Firma unter 60
 * Beschäftigten; die übernommene Firma hat mehr und zeigte als „Kleinbetrieb“ das Bild Stufe 1 (Paket 9). Stufe 1
 * („Kleines Büro“) bleibt den Computerfirmen.
 */
export function firmStage(F, pf, s) {   // s: Aufrufer wie bisher (bis Paket 8: Beschäftigte)
  const t = safe(() => tierOf(F, pf), 0) ?? 0;
  return t === 0 ? 0 : Math.min(4, t + 1);
}

/**
 * Firmensitze aller notierten Firmen und Spielerfirmen (ohne Fotos): sym, name, sector, mcap, region, hq, stage, crisis,
 * build, player – auch für die Firmensitz-Fotos (imagegen.js, Art „Firmensitze“)
 */
export function geoFirms(g) {
  const firms = [];
  const F = g.firm;
  const pfBySym = new Map((F?.list ?? []).filter((x) => x.status !== 'closed').map((x) => [x.symbol, x]));
  for (const s of g.stocks?.values?.() ?? []) {
    if (s.kind !== 'stock' || s.delisted || !s.name) continue;
    const px = Number.isFinite(s.last) ? s.last : s.price;
    const mcap = Number.isFinite(px) && s.shares ? px * s.shares : 0;
    const pf = s.firm ? pfBySym.get(s.symbol) : null;
    if (pf) continue;   // Spielerfirmen unten (mit Standorten)
    const ph = s.strat?.phase ?? null;
    firms.push({ sym: s.symbol, name: s.name, sector: s.sector, mcap: Math.round(mcap), region: regionOfHq(s.hq, s.sector), hq: s.hq ?? null,
      stage: npcStage(s, mcap), crisis: ph === 'niedergang', build: ph === 'wachstum' || ph === 'erneuerung', player: false });
  }
  for (const pf of pfBySym.values()) {
    const s = safe(() => F.stockOf(pf));
    const px = s ? (Number.isFinite(s.last) ? s.last : s.price) : null;
    const mcap = pf.status === 'listed' && px && s?.shares ? px * s.shares : Math.max(0, s?.fund?.bs?.eq ?? 0);
    const sites = (pf.sites ?? []).filter((x) => SITE_REGIONS[x.region]).map((x) => ({ region: x.region, main: !!x.main }));
    const main = sites.find((x) => x.main)?.region ?? regionOfLabel(pf.region) ?? regionOfHq(pf.hq, pf.sector);
    firms.push({ sym: pf.symbol, name: pf.name, sector: pf.sector, mcap: Math.round(mcap || 0), region: main, hq: pf.hq ?? null, sites,
      stage: firmStage(F, pf, s), crisis: !!pf.crisis, build: (pf.projects?.length ?? 0) > 0 || (pf.growth?.long ?? []).some((x) => x.status === 'laeuft'),
      player: true, status: pf.status, mark: safe(() => g.marks?.of?.(pf.symbol)) ?? pf.mark ?? null,
      // Lieferkette Stufe 2: Werk und Lager sind öffentlich (Art und Region), Verträge und Bestände nicht
      ...(Number(F.cfg?.firmScStage ?? 0) >= 2 && pf.sc?.wh?.length ? { wh: pf.sc.wh.filter((h) => SITE_REGIONS[h.region]).map((h) => ({ kind: h.kind, region: h.region })) } : {}) });
  }
  return firms;
}

/** Ansicht für die Karte */
export function geoView(g) {
  const firms = geoFirms(g);
  // Fotos des Firmensitzes vom Bildmodell (imagegen.js): himg {day} mit dem Tagfoto zum aktuellen Zustand (keine Nachtfotos seit 0.219), nur vorhandene
  for (const f of firms) { const h = safe(() => g.imagegen?.hqImgFor?.(f)); if (h?.day) f.himg = h; }
  // Ortsbilder vom Bildmodell (imagegen.js, Art „Orte“): je Region bis zu drei Tagesansichten, je Firmensitz-Stadt ein Foto; nur vorhandene
  const places = safe(() => g.imagegen?.placesView?.(firms)) ?? { regions: {}, towns: {} };
  // Stimmung und Proteste
  const pop = safe(() => g.pop?.view?.());
  const mood = pop?.on ? regionMood(pop.groups) : null;
  const day = g.day ?? 0;
  const protests = Object.fromEntries(REGION_IDS.map((k) => [k, []]));
  if (pop?.on) {
    const sectorRegions = {};
    for (const f of firms) (sectorRegions[f.sector] ??= {})[f.region] = ((sectorRegions[f.sector] ?? {})[f.region] ?? 0) + 1;
    for (const e of (pop.events ?? []).filter((x) => ['protest', 'strike'].includes(x.kind) && day - (x.day ?? 0) <= 15).slice(0, 8)) {
      // Streik: Regionen mit den meisten Firmen der Branche; Protest: Regionen mit dem größten Anteil der Gruppe
      let regs;
      if (e.kind === 'strike' && e.sector && sectorRegions[e.sector]) regs = Object.entries(sectorRegions[e.sector]).sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]);
      else regs = [...REGION_IDS].sort((a, b) => (REGIONS[b].mix[e.group] ?? 0) - (REGIONS[a].mix[e.group] ?? 0)).slice(0, e.group === 'rente' ? 1 : 2);
      if (e.group === 'rente' && e.kind === 'protest') regs = ['wiborg'];   // Rentnerverbände demonstrieren vor dem Parlament
      for (const k of regs) protests[k].push({ kind: e.kind, title: e.title, day: e.day, group: e.group ?? null });
    }
  }
  // Wahl
  const gov = g.gov;
  const parties = safe(() => gov.allParties().map((p) => ({ id: p.id, short: p.short, name: p.name, color: p.color })), []) ?? [];
  const last = gov?.lastResult;
  const poll = gov?.polls?.[0]?.shares ?? null;
  const shares = last?.shares && !last.initial ? last.shares : poll ?? last?.shares ?? null;
  const aff = Object.fromEntries(Object.entries(GROUPS).map(([k, v]) => [k, v.parties]));
  const election = shares ? { source: last?.shares && !last.initial ? 'wahl' : 'umfrage', national: shares, regions: regionVotes(shares, aff), parties } : null;
  // Energie und Wetter
  const en = safe(() => g.energy?.publicView?.());
  const kal = safe(() => kalender(g.clock?.now?.() ?? Date.now(), g.cfg?.tz ?? 'Europe/Berlin'));
  const weather = kal ? Object.fromEntries(REGION_IDS.map((k) => { const w = safe(() => wetter(kal.y, kal.m, kal.d, k)); return [k, w ? { art: w.art, adj: w.adj, temp: w.temp } : null]; })) : null;
  const energy = { index: en?.index ?? 100, on: !!en?.on, ren: en?.power?.ren ?? null, gasPct: en?.gasPct ?? 0,
    regions: Object.fromEntries(REGION_IDS.map((k) => [k, { cost: r2(SITE_REGIONS[k]?.cost ?? 1), energy: r2(SITE_REGIONS[k]?.energy ?? 1) }])) };
  return { day, firms, places, mood, protests, election, energy, weather, date: kal?.iso ?? null, season: kal?.jahreszeit ?? null,
    phase: g.market?.phase ?? 'closed', after: g.market?.after ?? null };
}
