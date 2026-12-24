// Unterseiten des E-Ink-Infomonitors (ab Firmware 1.4.0): Auf Seiten mit mehreren Einträgen (Kurse, Merkliste,
// Börsennachrichten, Benachrichtigungen) blättert ein kurzer Druck auf „Weiter“/„Zurück“ durch die Einträge, ein langer
// wechselt die Seite. Unterseite 0 ist die gewohnte Übersicht, 1…n je ein Eintrag groß:
//   kurse, merkliste            → Großanzeige des Werts (livepages.js, mit dem Kürzel des Eintrags)
//   boersennews                 → Meldung mit Wirkung und betroffenen Werten
//   benachrichtigungen          → Benachrichtigung in voller Länge
//   chef                        → Termine & Projekte, Zahlen & Team (chefpage.js, Art „own“)
//   zeitung, steckbrief         → eigene Seiten (lesepages.js, Art „own“): Zeitungsseiten bzw. Steckbrief des nächsten Werts
//   depotdetail, merkliste      → Folgeseiten der Liste („2/3“, Art „part“): was auf der Übersicht keinen Platz hat (pages.js
//                                 partOf); die Merkliste zuerst je Wert die Großanzeige (falls eingeschaltet), dann Folgeseiten
// Protokoll (eink/devices.js, routes/eink.js): GET /api/device/frame?page=P&sub=k → Kopfzeilen X-Sub (k), X-Subs (Anzahl n
// der Einträge dieser Seite, 0 = keine Unterseiten). Der Sammelabruf liefert Unterseiten nur, wenn die Firmware sie
// ausdrücklich anfordert (subs=1) – ältere Firmware sieht nichts davon.
// Einstellung je Spieler: p.eink.subs {seite: true|false}; fehlt sie, gilt SUB_PAGES[seite].def. Die Merkliste ist ab Werk
// aus: Sie gehört zu den Standardseiten, und ein langer Druck lädt dort weiter alles neu.
import { withNotes, pageFrame, T, R, Ln, K, D, L, WH, PX, RX, CW, delta, pct, lh } from './pages.js';
import { fit, wrap, textWidth } from './fontmetrics.js';
import { withFont } from './textstyle.js';
import { leseSub, leseSubRight, leseSubBody } from './lesepages.js';
import { zusatzSub, zusatzSubRight, zusatzSubBody, ZUSATZ_IDS } from './zusatzpages.js';
import { chefSub, chefSubRight, chefSubBody } from './chefpage.js';
import { pictureRef, photoOf, sceneImage, planOf } from './sceneart.js';

export const SUB_PAGES = Object.freeze({
  kurse: { def: true, label: 'Kurse: je Wert die Großanzeige' },
  merkliste: { def: false, label: 'Merkliste: je Wert die Großanzeige' },
  boersennews: { def: true, label: 'Börsennachrichten: je Meldung eine Seite' },
  benachrichtigungen: { def: true, label: 'Benachrichtigungen: je Meldung eine Seite' },
  zeitung: { def: true, label: 'Zeitung: weiterblättern zu den Artikeln' },
  steckbrief: { def: true, label: 'Firmen-Steckbrief: reihum Depot und Merkliste' },
  depotdetail: { def: true, label: 'Depot im Detail: weitere Positionen auf Folgeseiten' },
  freunde: { def: true, label: 'Clan & Freunde: Pinnwand und je Unterhaltung eine Seite' },
  begriff: { def: true, label: 'Begriff des Tages: ausführlich und verwandte Begriffe' },
  chef: { def: true, label: 'Chefbüro: Termine & Projekte, Zahlen & Team' },
});
/** Seiten mit Folgeseiten (Art „part“); die Merkliste hat sie immer, unabhängig von „je Wert die Großanzeige“ */
export const PART_PAGES = Object.freeze(['depotdetail', 'merkliste']);
/** höchstens so viele Einträge je Seite (Platz im Flash: je Unterseite 52 KB) */
export const SUB_MAX = 5;
/** höchstens so viele Unterseiten in einem Sammelabruf (alle Seiten zusammen) */
export const SUB_BATCH_MAX = 8;
export const SUB_FW = '1.4.0';

/** eingeschaltete Unterseiten je Seite: {kurse: true, …} */
export function subsOn(p) {
  const s = p?.eink?.subs ?? {};
  return Object.fromEntries(Object.entries(SUB_PAGES).map(([id, x]) => [id, typeof s[id] === 'boolean' ? s[id] : x.def]));
}

/** Folgeseiten einer Liste aus dem Übersichtsmodell: [{kind: 'part', part: 1…n-1}] */
const partItems = (m) => (PART_PAGES.includes(m?.id) && m.data?.part?.n > 1 ? Array.from({ length: m.data.part.n - 1 }, (_, i) => ({ kind: 'part', part: i + 1 })) : []);

/** Einträge einer Seite aus ihrem Übersichtsmodell (withNotes); on = Großanzeige je Wert eingeschaltet (Merkliste) */
export function subItems(m, on = true) {
  const d = m?.data ?? {};
  const list = Array.isArray(d.items) ? d.items : [];
  switch (m?.id) {
    case 'kurse':
      return list.filter((x) => typeof x?.sym === 'string').map((x) => ({ kind: 'sym', sym: x.sym }));
    case 'merkliste':
      return [...(on ? list.filter((x) => typeof x?.sym === 'string').map((x) => ({ kind: 'sym', sym: x.sym })) : []), ...partItems(m)];
    case 'depotdetail':
      return partItems(m);
    case 'boersennews':
      return list.map((x) => ({ kind: 'text', when: x.when, tag: x.tag, title: x.title, text: x.effect ?? '', syms: x.syms ?? [], mark: x.mark ?? '', ...(x.scene ? { scene: x.scene } : {}) }));
    case 'benachrichtigungen':
      return list.map((x) => ({ kind: 'text', when: x.when, tag: x.tag, title: x.title, text: x.text ?? '', syms: [], mark: x.fresh ? 'NEU' : '', urgent: !!x.urgent, id: x.id }));
    default: return Array.isArray(d.subs) ? d.subs.map((x) => ({ kind: 'own', ...x })) : [];
  }
}

/** Anzahl der Unterseiten einer Seite (0 = keine) */
export function subCount(p, m) {
  if (!m) return 0;
  const on = subsOn(p);
  if (m.id === 'merkliste') return Math.min(SUB_MAX, subItems(m, !!on.merkliste).length);
  if (!Object.hasOwn(SUB_PAGES, m.id) || !on[m.id]) return 0;
  return Math.min(SUB_MAX, subItems(m).length);
}

/**
 * Modell der Unterseite k (1…n) einer Seite; overview = Modell der Übersicht. null = Eintrag gibt es nicht (mehr).
 * Wie bei allen Seiten steht alles im Modell, was auf dem Bild steht (Hash = ETag).
 */
export function subModel(g, p, overview, k, ctx = {}) {
  const items = subItems(overview, overview?.id !== 'merkliste' || !!subsOn(p).merkliste).slice(0, SUB_MAX);
  const it = items[k - 1];
  if (!it) return null;
  const sub = { of: overview.id, k, n: items.length };
  if (it.kind === 'part') {
    // Folgeseite der Liste: dieselbe Seite mit dem nächsten Ausschnitt (Modell mit part, eigener Hash)
    const m = withNotes(g, p, overview.id, { ...ctx, part: it.part });
    m.sub = sub;
    return m;
  }
  if (it.kind === 'sym') {
    // Großanzeige mit dem Kürzel des Eintrags (Einstellung des Spielers bleibt unberührt: Kopie mit anderem view.big)
    const q = { ...p, eink: { ...(p.eink ?? {}), view: { ...(p.eink?.view ?? {}), big: it.sym } } };
    const m = withNotes(g, q, 'gross', ctx);
    m.head = `${overview.head} · ${it.sym}`;
    m.sub = sub;
    return m;
  }
  const foot = { ...overview.foot };
  delete foot.qr;
  const font = overview.font ? { font: overview.font } : {};
  if (it.kind === 'own') {
    const data = overview.id === 'chef' ? chefSub(overview, k) : ZUSATZ_IDS.includes(overview.id) ? zusatzSub(g, p, overview.id, k, ctx.now ?? Date.now()) : leseSub(g, p, overview.id, k, ctx.now ?? Date.now());
    if (!data) return null;
    return { id: 'sub', head: overview.head, sub, ...font, data: { own: overview.id, ...data }, ...(overview.band ? { band: overview.band } : {}), foot };
  }
  const data = { ...it, id: undefined };
  // Börsennachricht: Szenenbild unter dem Text, wenn Platz ist und es fertig gezeichnet ist (sceneart.js; sonst Text wie bisher)
  if (data.scene) {
    const h = withFont(overview.font, () => entryArtH(data));
    const art = h ? pictureRef(g, { photo: photoOf(data.scene), plan: planOf(data.scene) }, CW, h, ctx.gray ? 'gray' : 'bw', { prio: !ctx.warm }) : null;
    delete data.scene;
    if (art) data.art = art;
  }
  return { id: 'sub', head: overview.head, sub, ...font, data, ...(overview.band && overview.id !== 'benachrichtigungen' ? { band: overview.band } : {}), foot };
}

/** Bildhöhen für Börsennachrichten (die größte, die unter den Text passt); Unterkante des Inhalts wie Zeitungsseiten */
const ENTRY_ART_H = [268, 224, 180];
const ENTRY_BOT = 724;
/** Höhe des Szenenbilds unter einem Eintrag oder 0 (kein Platz) */
function entryArtH(d) {
  const room = ENTRY_BOT - entryParts(d).y - 18;
  return ENTRY_ART_H.find((h) => h <= room) ?? 0;
}

/** Eintrag groß: Kennzeichen, Zeit, Überschrift, Text, betroffene Werte; darunter ggf. das Szenenbild */
function svgEntry(d) {
  const { o, y } = entryParts(d);
  const pic = d.art ? sceneImage(d.art, PX, y + 18) : '';
  if (pic) o.push(pic, R(PX - 0.5, y + 17.5, d.art.w + 1, d.art.h + 1, { stroke: K, sw: 1 }));
  return o.join('');
}
/** Inhalt eines Eintrags und Unterkante (y) – für das Bild und für svgEntry */
function entryParts(d) {
  const o = [];
  let y = 70;
  let x = PX;
  if (d.mark) {
    const w = textWidth(d.mark, 14, { weight: 700 }) + 16;
    o.push(R(x, y, w, 24, { fill: K, r: 5 }));
    o.push(T(x + w / 2, y + 17, d.mark, { size: 14, w: 700, c: WH, a: 'middle', ls: 0.6 }));
    x += w + 10;
  }
  o.push(T(x, y + 18, fit(`${d.when ?? ''} · ${d.tag ?? ''}`.toUpperCase(), 16, RX - x, { weight: 600 }), { size: 16, w: 600, c: D, ls: 0.8 }));
  y += 40;
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 12;
  const title = wrap(d.title ?? '', 30, CW, 6, { weight: 700, family: 'Inter Display' });
  title.forEach((l, i) => o.push(T(PX, y + 30 + i * 38, l, { size: 30, w: 700, fam: 'Inter Display' })));
  y += 30 + title.length * 38;
  if (d.text) {
    const lines = wrap(d.text, 21, CW, Math.max(2, Math.floor((660 - y) / 29)));
    lines.forEach((l, i) => o.push(T(PX, y + 14 + i * lh(21, 29), l, { size: 21, c: D })));
    y += 14 + lines.length * lh(21, 29);
  }
  if (d.syms?.length) {
    y += 18;
    o.push(Ln(PX, y, RX, y, L, 2));
    y += 14;
    let sx = PX;
    for (const s of d.syms) {
      const w = textWidth(s.sym, 22, { weight: 700 });
      if (sx + w + 120 > RX) break;
      o.push(T(sx, y + 24, s.sym, { size: 22, w: 700 }));
      if (Number.isFinite(s.ch)) o.push(delta(sx + w + 10, y + 24, s.ch, pct(s.ch), 20, { w: 600 }).svg);
      sx += w + 140;
    }
    y += 30;
  }
  return { o, y };
}

/** SVG einer Unterseite (Großanzeige über pageSvg, sonst eigener Inhalt im gewohnten Rahmen) */
export function subSvg(m, stand, pageSvg) {
  if (m.id !== 'sub') return pageSvg(m, stand);
  return withFont(m.font, () => subSvgIn(m, stand));
}
function subSvgIn(m, stand) {
  if (m.data?.own && ZUSATZ_IDS.includes(m.data.own)) return pageFrame({ ...m, right: fit(zusatzSubRight(m), 17, 250, { weight: 600 }) }, (b) => zusatzSubBody(m.data, b), stand);
  if (m.data?.own === 'chef') return pageFrame({ ...m, right: fit(chefSubRight(m.data), 17, 250, { weight: 600 }) }, (b) => chefSubBody(m.data, Math.min(b, ENTRY_BOT)), stand);
  if (m.data?.own) return pageFrame({ ...m, right: fit(leseSubRight(m), 17, 250, { weight: 600 }) }, leseSubBody(m.data), stand);
  const right = fit(`Eintrag ${m.sub.k} von ${m.sub.n}`, 17, 250, { weight: 600 });
  return pageFrame({ ...m, right }, svgEntry(m.data), stand);
}
