// Seite „Bilder des Tages“ des E-Ink-Infomonitors (zuschaltbar): die Illustrationen des Tages groß – das Titelbild der
// neuesten Schlussglocke und die Szenen der stärksten Meldungen aus Wiborien (sceneart.js, Stufe 3 wie im Spiel).
//
//  - Am Akku zeigt die Seite das beste Bild des Tages und bleibt stehen (kein neues Bild, solange sich die Auswahl nicht
//    ändert – das spart Strom).
//  - Diashow am Netzteil (Geräte-Einstellung „Diashow am Netzteil“, Gerät lädt; devices.js reicht das als ctx.slide durch):
//    alle ROT_MIN Minuten das nächste Bild der Auswahl. Der Takt am Netzteil (devices.js CHARGE_SECS, Stufe „mittel“) holt
//    die Seite oft genug neu.
//  - Hochformat: Bild 476 × 436, darunter Rubrik, Überschrift und Bildbeschreibung. Querformat (Anzeige › Querformat,
//    landpages.js): Bild 740 × 330 über die ganze Breite, darunter Rubrik und Überschrift.
//  - Ist ein Bild noch nicht gezeichnet, steht dieselbe Seite als Text da (Überschrift, Bildbeschreibung, die weiteren
//    Bilder); das Bild ist beim nächsten Abruf da.
//  - Nur Meldungen aus Wiborien (keine echten Feed-Meldungen): Überschriften erscheinen als Bildunterschrift, nie im Bild.
// Wichtig: Dieses Modul wird (über lesepages.js) aus pages.js geladen und importiert pages.js – Werte von dort nur in
// Funktionen benutzen.
import { fit, wrap } from './fontmetrics.js';
import { T, R, Ln, K, D, L, PX, RX, CW, lh, when, sameDay } from './pages.js';
import { viewPrefs } from './livepages.js';
import { pictureRef, isPhoto, sceneImage, newsScenePlan, sceneCaption, planRef, planOf } from './sceneart.js';
import { leadPlan } from './lesepages.js';

export const BILDER_ID = 'bilder';
/** höchstens so viele Bilder in der Auswahl */
export const BILDER_MAX = 6;
/** Diashow: Minuten je Bild */
export const ROT_MIN = 5;
/** Bildgrößen (Gerätepixel) */
export const BILD_PORTRAIT = Object.freeze({ w: 476, h: 436 });   // Breite = CW (pages.js; fest wegen des Kreisimports)
export const BILD_LAND = Object.freeze({ w: 740, h: 330 });
/** Fotos vom Bildmodell sind 16 : 9 und stehen hochkant ganz auf der Seite, statt links und rechts beschnitten zu werden */
export const FOTO_PORTRAIT = Object.freeze({ w: 476, h: 268 });
const HOUR = 3_600_000;
const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const strength = (n) => Math.abs(Number(n.sentiment) || 0) + (/Ad-hoc/i.test(String(n.source ?? '')) ? 0.5 : 0) + Math.min(1, Number(n.analysis?.strength) || 0) * 0.5;

/** Foto vom Bildmodell zu Meldung oder Artikel (imagegen.js), falls da: {gimg} – für die Papier-Ausgaben (remarkable/kurier.js) */
const gimgOf = (x) => (isPhoto(x?.gimg) ? { gimg: x.gimg } : {});
/**
 * Auswahl des Tages: Titelbild der neuesten Ausgabe (höchstens 36 Stunden alt), dann die stärksten Meldungen der letzten
 * 24 Stunden aus Wiborien – je Motiv nur einmal. [{ref, kicker, title, when, gimg?}]
 */
export function dayScenes(g, now = Date.now()) {
  const out = [], seen = new Set();
  const add = (plan, x) => {
    if (!plan) return;
    const k = `${plan.cat}:${plan.motif}`;
    if (seen.has(k) || out.length >= BILDER_MAX) return;
    seen.add(k);
    out.push({ ref: planRef(plan), ...x });
  };
  const issue = (g.press?.issues ?? []).find((x) => x && x.kind !== 'firmen' && x.lead?.title);
  if (issue && Number.isFinite(issue.ts) && now - issue.ts < 36 * HOUR) {
    add(leadPlan(g, issue), { kicker: `${plain(issue.name) || 'Die Schlussglocke'} · Aufmacher`, title: plain(issue.lead.title).slice(0, 160), ts: issue.ts, ...gimgOf(issue.lead) });
  }
  const news = (g.news ?? []).filter((n) => n && n.title && n.real !== true && Number.isFinite(n.ts) && n.ts <= now + 60_000 && now - n.ts < 24 * HOUR).slice(0, 80)
    .map((n, i) => ({ n, i, s: strength(n) })).sort((a, b) => b.s - a.s || b.n.ts - a.n.ts || a.i - b.i);
  for (const { n } of news) {
    if (out.length >= BILDER_MAX) break;
    add(newsScenePlan(g, n), { kicker: n.symbol ? `Meldung · ${n.symbol}` : 'Meldung', title: plain(n.title).slice(0, 160), ts: n.ts, ...gimgOf(n) });
  }
  return out;
}

function model(g, p, now, ctx = {}) {
  const tz = g.cfg.timezone;
  const list = dayScenes(g, now);
  if (!list.length) return { empty: true };
  const land = viewPrefs(p).land !== 'aus';
  const pic = (x, prio) => { const box = land ? BILD_LAND : isPhoto(x.gimg) ? FOTO_PORTRAIT : BILD_PORTRAIT; return pictureRef(g, { photo: x.gimg, plan: planOf(x.ref) }, box.w, box.h, mode, { prio, pos: 0.4 }); };
  const mode = ctx.gray ? 'gray' : 'bw';
  const probe = !ctx.warm && !Number.isFinite(ctx.index);   // Leer-Prüfung (livepages.js): nichts bestellen
  // Diashow am Netzteil: Bild nach Zeitfenster; sonst das beste Bild des Tages
  const slot = ctx.slide ? Math.floor(now / (ROT_MIN * 60_000)) : 0;
  const i = slot % list.length;
  const cur = list[i];
  const plan = planOf(cur.ref);
  const art = probe ? null : pic(cur, !ctx.warm);
  // die übrigen Bilder vorausbestellen (Diashow), ohne sie ins Modell zu nehmen
  if (!probe) for (const x of list) if (x !== cur) pic(x, false);
  return {
    i: i + 1, n: list.length, slide: !!ctx.slide, land,
    kicker: cur.kicker, title: cur.title, when: Number.isFinite(cur.ts) ? (sameDay(cur.ts, now, tz) ? `heute ${when(cur.ts, now, tz)}` : when(cur.ts, now, tz)) : '',
    desc: plan ? sceneCaption(plan).slice(0, 200) : '',
    ...(art ? { art } : {}),
    more: art && (land || art.h > FOTO_PORTRAIT.h) ? [] : list.filter((x) => x !== cur).slice(0, 4).map((x) => x.title),
  };
}

const right = (d) => (d.empty ? 'heute' : `Bild ${d.i} von ${d.n}${d.slide ? ' · Diashow' : ''}`);

function emptySvg(x, y, w) {
  const o = [T(x, y + 40, 'Noch keine Bilder heute', { size: 26, w: 700, fam: 'Inter Display' })];
  wrap('Hier erscheinen die Illustrationen des Tages: das Titelbild der Schlussglocke und Szenen zu den stärksten Meldungen aus Wiborien. Am Netzteil mit eingeschalteter Diashow wechseln sie alle paar Minuten.', 19, w, 6)
    .forEach((l, i) => o.push(T(x, y + 80 + i * lh(19, 26), l, { size: 19, c: D })));
  return o.join('');
}

/** Hochformat (Rahmen, Kopf und Fußzeile zeichnet pages.js) */
function body(d, B) {
  if (d.empty) return emptySvg(PX, 64, CW);
  const o = [];
  let y = 66;
  const pic = d.art ? sceneImage(d.art, PX, y) : '';
  if (pic) {
    o.push(pic, R(PX - 0.5, y - 0.5, d.art.w + 1, d.art.h + 1, { stroke: K, sw: 1 }));
    y += d.art.h + 14;
  }
  o.push(T(PX, y + 16, fit(`${d.kicker}${d.when ? ` · ${d.when}` : ''}`.toUpperCase(), 14, CW, { weight: 700, spacing: 1 }), { size: 14, w: 700, c: D, ls: 1 }));
  y += 22;
  const big = !pic;
  const ts = big ? 30 : 24, tl = big ? 38 : 30;
  const title = wrap(d.title, ts, CW, big ? 5 : 3, { weight: 700, family: 'Inter Display' });
  title.forEach((l, i) => o.push(T(PX, y + ts + 2 + i * tl, l, { size: ts, w: 700, fam: 'Inter Display' })));
  y += ts + 2 + (title.length - 1) * tl + 10;
  const photo = pic && d.art.h <= FOTO_PORTRAIT.h;   // flaches Foto: darunter ist Platz für die weiteren Bilder
  if (d.desc && !photo) {
    const dl = wrap(`Bild: ${d.desc}`, 17, CW, big ? 4 : Math.max(1, Math.min(3, Math.floor((B - y - 8) / lh(17, 23)))));
    dl.forEach((l, i) => o.push(T(PX, y + 18 + i * lh(17, 23), l, { size: 17, c: D })));
    y += 18 + dl.length * lh(17, 23);
  }
  if ((big || photo) && d.more.length) {
    y += 14;
    if (y + 60 < B) {
      o.push(Ln(PX, y, RX, y, L, 2));
      o.push(T(PX, y + 26, 'WEITERE BILDER DES TAGES', { size: 14, w: 700, c: D, ls: 1 }));
      y += 34;
      for (const m of d.more) {
        if (y + 30 > B) break;
        o.push(R(PX + 2, y + 9, 7, 7, { fill: K }));
        o.push(T(PX + 18, y + 19, fit(m, 18, CW - 18), { size: 18 }));
        y += 28;
      }
    }
  }
  return o.join('');
}

/** Querformat (landpages.js: Inhalt ab y0, Breite 26 … 766, unten bis 470) */
const LX = 26, LCW = 740, LBOT = 470;
export function landBody(d, y0) {
  if (d.empty) return emptySvg(LX, y0, LCW);
  const o = [];
  let y = y0 + 2;
  const pic = d.art ? sceneImage(d.art, LX, y) : '';
  if (pic) {
    o.push(pic, R(LX - 0.5, y - 0.5, d.art.w + 1, d.art.h + 1, { stroke: K, sw: 1 }));
    y += d.art.h + 8;
    o.push(T(LX, y + 17, fit(`${d.kicker}${d.when ? ` · ${d.when}` : ''}`.toUpperCase(), 14, LCW, { weight: 700, spacing: 1 }), { size: 14, w: 700, c: D, ls: 1 }));
    o.push(T(LX, y + 46, fit(d.title, 24, LCW, { weight: 700, family: 'Inter Display' }), { size: 24, w: 700, fam: 'Inter Display' }));
    return o.join('');
  }
  o.push(T(LX, y + 18, fit(`${d.kicker}${d.when ? ` · ${d.when}` : ''}`.toUpperCase(), 14, LCW, { weight: 700, spacing: 1 }), { size: 14, w: 700, c: D, ls: 1 }));
  y += 26;
  const title = wrap(d.title, 30, LCW, 3, { weight: 700, family: 'Inter Display' });
  title.forEach((l, i) => o.push(T(LX, y + 32 + i * 38, l, { size: 30, w: 700, fam: 'Inter Display' })));
  y += 32 + (title.length - 1) * 38 + 14;
  if (d.desc) wrap(`Bild: ${d.desc}`, 18, LCW, 3).forEach((l, i) => { if (y + 20 + i * 25 < LBOT) o.push(T(LX, y + 20 + i * lh(18, 25), l, { size: 18, c: D })); });
  return o.join('');
}
export const landRight = right;

/** Eintrag für LESE_PAGES (lesepages.js) */
export const BILDER_PAGE = Object.freeze({
  id: BILDER_ID,
  page: { title: 'Bilder des Tages', head: 'Bilder des Tages', model, right, body },
});
