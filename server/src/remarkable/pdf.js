// Satz der Papier-Ausgaben für den reMarkable als PDF (pdfkit): „Wiborischer Kurier“ (Morgenausgabe) und „Wochenplan“.
//
// Format: Die Seite hat die physische Größe des Bildschirms (Pixel ÷ ppi), damit 1 pt auf dem Gerät 1 pt ist und nichts
// skaliert wird – Paper Pro Move 954 × 1696 px bei 264 ppi (≈ 260 × 463 pt), Paper Pro 1620 × 2160 bei 229 ppi,
// reMarkable 2 1404 × 1872 bei 226 ppi. Der Move bekommt zwei Spalten, die großen Geräte drei.
// Satz: eigener Spaltenfluss (Layout) mit Flattersatz, einfacher deutscher Silbentrennung nur für lange Wörter, Überschriften
// bleiben bei ihrem Text (keepWithNext), Bilder in Spaltenbreite, der Aufmacher über die ganze Breite. Echter Text mit
// eingebetteten Teilschriften (Inter, eink/fonts, OFL) – durchsuchbar und kopierbar. Ein Probelauf ohne Zeichnen ermittelt
// die Seitenzahlen für „In dieser Ausgabe“, danach wird gezeichnet. Lesezeichen (PDF-Gliederung) je Rubrik.
// Farbe sparsam: Schwarz, ein dunkles Rot für Rubriken und Verluste, ein dunkles Grün für Gewinne, helles Grau als Fläche –
// auf Farb-E-Ink gut sichtbar, auf dem reMarkable 2 werden daraus Grautöne.
// Bilder: farbige JPEGs aus dem Zeichner (sceneart.js sceneJpeg) in der Auflösung des Geräts; fehlt ein Bild, steht der Text
// ohne Bild da. Hat der Aufmacher ein Foto vom Bildmodell (imagegen.js), steht an seiner Stelle das Foto – in Graustufen mit
// angehobenem Kontrast (einkPhoto), im selben Rahmen wie das gezeichnete Bild.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { FONT_DIR } from '../eink/fontmetrics.js';

/** Geräte: Bildschirm in Pixeln, Auflösung, Farbe; Satzwerte je Gerät */
export const DEVICES = Object.freeze({
  move: { label: 'reMarkable Paper Pro Move', px: [954, 1696], ppi: 264, color: true, cols: 2, m: 13, gap: 9, s: 1 },
  pro: { label: 'reMarkable Paper Pro', px: [1620, 2160], ppi: 229, color: true, cols: 3, m: 24, gap: 12, s: 1.12 },
  rm2: { label: 'reMarkable 2', px: [1404, 1872], ppi: 226, color: false, cols: 3, m: 22, gap: 11, s: 1.06 },
});
export const DEVICE_IDS = Object.keys(DEVICES);
export const pageSize = (dev) => { const d = DEVICES[dev] ?? DEVICES.move; return [d.px[0] / d.ppi * 72, d.px[1] / d.ppi * 72]; };
/** Bildpixel für eine Breite in pt auf dem Gerät */
export const pxFor = (dev, pt) => Math.round(pt * (DEVICES[dev] ?? DEVICES.move).ppi / 72);

export const C = { ink: '#141414', grey: '#585858', light: '#8a8a8a', rule: '#9a9a9a', tint: '#ececec', accent: '#9e1b1b', up: '#1d6a34', down: '#9e1b1b' };
export const F = { r: 'Inter', sb: 'InterSemi', b: 'InterBold', d: 'InterDisplay' };
const MINUS = '−', NBSP = ' ', THIN = ' ';

// ---------------------------------------------------------------- Zahlen
export const de = (x, d = 0) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const eur = (x, d = 0) => `${x < 0 ? MINUS : ''}${de(Math.abs(x), d)}${NBSP}€`;
export const pct = (x, d = 2) => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), d)}${THIN}%` : '–');
export const sgnEur = (x) => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), 0)}${NBSP}€`;
export const dirColor = (x) => (x > 0.004 ? C.up : x < -0.004 ? C.down : C.grey);

// ---------------------------------------------------------------- Silbentrennung (einfach, nur für lange Wörter)
const VOW = /[aeiouäöüyAEIOUÄÖÜY]/;
/** Buchstabenpaare, die nicht getrennt werden (ch, ck …), und Silbenanfänge aus zwei Konsonanten (pr, tr, bl …) */
const KEEP = new Set(['ch', 'ck', 'ph', 'th', 'qu', 'sc', 'ie', 'ei', 'eu', 'au', 'äu', 'ai']);
const ONSET = new Set(['bl', 'br', 'dr', 'fl', 'fr', 'gl', 'gr', 'kl', 'kn', 'kr', 'pf', 'pl', 'pr', 'sp', 'st', 'tr', 'zw', 'wr', 'schl', 'schm', 'schn', 'schr', 'schw']);
/** häufige Wortanfänge zusammengesetzter Wörter: davor wird bevorzugt getrennt (Kapital-erhöhung, Jahres-prognose) */
const HEADS = ['erhöh', 'prognos', 'ergebnis', 'entscheid', 'versamml', 'gewinn', 'verlust', 'zahlen', 'markt', 'börse', 'aktie', 'anleih', 'unterneh', 'regier', 'bericht', 'wachstum', 'umsatz', 'ausblick', 'dividend', 'konjunktur', 'inflation', 'warnung', 'senkung', 'steiger', 'abstimm', 'parlament', 'investor', 'zentralbank', 'handel', 'kapital', 'gesetz', 'verkauf', 'einkauf', 'zusammen', 'wasserstoff', 'energie', 'industrie', 'software', 'pharma', 'medien', 'logistik', 'telekom', 'stadtwerk', 'werk', 'stimm', 'fassung', 'verband', 'tag', 'jahr', 'woche', 'quartal'];
/** mögliche Trennstellen (Index vor dem ein Strich stehen darf) – deutsch-ähnliche Regeln, lieber zu wenig als falsch */
export function breakPoints(word) {
  const w = String(word);
  const lw = w.toLowerCase();
  const out = new Set();
  // Fugen vor bekannten Wortteilen (nicht ganz am Anfang)
  for (const h of HEADS) {
    let at = lw.indexOf(h, 3);
    while (at > 0) { if (at <= w.length - 3) out.add(at); at = lw.indexOf(h, at + 1); }
  }
  for (let i = 3; i <= w.length - 3; i++) {
    const a = lw[i - 1], b = lw[i], c = lw[i + 1] ?? '';
    if (!/\p{L}/u.test(w[i - 1]) || !/\p{L}/u.test(w[i])) continue;
    if (/\p{Lu}/u.test(w[i]) && /\p{Ll}/u.test(w[i - 1])) { out.add(i); continue; }   // Binnenmajuskel
    const av = VOW.test(a), bv = VOW.test(b), cv = VOW.test(c);
    if (KEEP.has(`${a}${b}`)) continue;
    // Ba-na-ne: Vokal | Konsonant Vokal (nicht vor x, nicht mitten in sch)
    if (av && !bv && cv && b !== 'x' && !(a === 'c' && lw[i - 2] === 's')) { out.add(i); continue; }
    // Kon-takt, Jah-res: zwischen zwei Konsonanten, außer der zweite beginnt mit dem ersten eine Silbe (pr, st …)
    if (!av && !bv && cv && !ONSET.has(`${a}${b}`) && !(a === 's' && b === 'c') && !(lw[i - 2] === 's' && a === 'c' && b === 'h')) { out.add(i); continue; }
    // Jahres-pro: Konsonant | Silbenanfang aus zwei Konsonanten und Vokal
    if (!av && !bv && !cv && ONSET.has(`${b}${c}`) && VOW.test(lw[i + 2] ?? '') && !KEEP.has(`${a}${b}`)) out.add(i);
  }
  // nie direkt hinter einem Vokal, wenn danach ein Konsonant + „er“ + Konsonant folgt (Kapita-lerhöhung)
  return [...out].filter((i) => !(VOW.test(lw[i - 1]) && /^[^aeiouäöüy]er[^aeiouäöüy]/.test(lw.slice(i)) && !HEADS.some((h) => lw.startsWith(h, i)))).sort((x, y) => x - y);
}
/** Zahl und Einheit nicht trennen: „12,5 %“, „8,24 €“, „3 Mio.“ */
const SUBS = '₀₁₂₃₄₅₆₇₈₉';
/** zum Zeichnen/Messen: geschützte Leerzeichen als normale (pdfkit setzt sie sonst zu breit), tiefgestellte Ziffern normal */
const plain = (t) => String(t).replace(/[\u00a0\u202f]/g, ' ').replace(/[₀-₉]/g, (c) => String(SUBS.indexOf(c)));
export const bindUnits = (t) => String(t ?? '').replace(/(\d) (%|€|Prozent|Punkte|Punkten|Pp\.|Mio\.|Mrd\.|Bp\.|Stück|Uhr)(?=[\s).,;:!?“"]|$)/g, `$1${'\u00a0'}$2`).replace(/ ([–-]) /g, `${'\u00a0'}$1 `);

// ---------------------------------------------------------------- Schriften
let fontCache = null;
function fonts() {
  fontCache ??= {
    [F.r]: fs.readFileSync(path.join(FONT_DIR, 'Inter-Regular.otf')),
    [F.sb]: fs.readFileSync(path.join(FONT_DIR, 'Inter-SemiBold.otf')),
    [F.b]: fs.readFileSync(path.join(FONT_DIR, 'Inter-Bold.otf')),
    [F.d]: fs.readFileSync(path.join(FONT_DIR, 'InterDisplay-Bold.otf')),
  };
  return fontCache;
}

// ---------------------------------------------------------------- Spaltenfluss
/**
 * Seiten mit Spalten füllen. dry = nur messen (Seitenzahlen der Rubriken). Koordinaten in pt, y = Oberkante.
 */
export class Layout {
  constructor(doc, dev, { dry = false, head = '', foot = '', cols = null, rail = 0, back = null } = {}) {
    const d = DEVICES[dev] ?? DEVICES.move;
    this.doc = doc; this.d = d; this.dev = DEVICES[dev] ? dev : 'move'; this.dry = dry; this.head = head; this.foot = foot;
    // Rücksprung im Seitenkopf (Handbuch): {dest, label} – Antippen springt zum benannten Ziel, z. B. zum Inhalt
    this.back = back && back.dest ? { dest: String(back.dest), label: String(back.label ?? 'Inhalt') } : null;
    [this.W, this.H] = pageSize(dev);
    this.s = d.s;
    this.M = d.m;
    this.cols = cols ?? d.cols; this.gap = d.gap;
    // Notizrand rechts (Analystenmappe): Anteil der Satzbreite, der jeder Seite als linierte Fläche bleibt
    this.railW = rail > 0 ? Math.round((this.W - 2 * this.M) * rail) : 0;
    this.fullW = this.W - 2 * this.M - (this.railW ? this.railW + this.gap : 0);
    this.colW = (this.fullW - (this.cols - 1) * this.gap) / this.cols;
    this.pitch = this.colW + this.gap;   // Abstand der Spalten (bleibt, wenn ein Kasten die Breite verringert)
    this.dx = 0;                         // Einzug im Kasten
    this.bottom = this.H - this.M - 11 * this.s;
    this.pageNo = 0;
    this.marks = {};          // Rubrik → Seite
  }
  z(x) { return x * this.s; }
  x(col = this.col) { return this.M + col * this.pitch + this.dx; }

  // --- Zeichnen (im Probelauf nichts)
  font(f, size) { this.doc.font(f).fontSize(size); return this; }
  // Zeichen ohne Glyphe in Inter (tiefgestellte Ziffern) durch normale ersetzen
  width(text, f, size, features) { this.doc.font(f).fontSize(size); return this.doc.widthOfString(plain(text), features ? { features } : undefined); }
  text(t, x, y, f, size, color = C.ink, o = {}) {
    if (this.dry || !t) return;
    // geschütztes Leerzeichen nur für den Umbruch: gezeichnet wird ein normales (sonst setzt pdfkit es zu breit)
    this.doc.font(f).fontSize(size).fillColor(color).text(plain(t), x, y, { lineBreak: false, ...o });
  }
  rule(x1, y, x2, w = 0.5, color = C.rule) {
    if (this.dry) return;
    this.doc.save().moveTo(x1, y).lineTo(x2, y).lineWidth(w).strokeColor(color).stroke().restore();
  }
  box(x, y, w, h, color = C.tint) {
    if (this.dry) return;
    this.doc.save().rect(x, y, w, h).fillColor(color).fill().restore();
  }

  // --- Seiten und Spalten
  newPage() {
    this.doc.addPage({ size: [this.W, this.H], margin: 0 });
    this.pageNo++;
    this.col = 0;
    this.top = this.M;
    // Kopf, Fuß und Notizrand gehören nicht zu einer Spalte (inSpan: für die Prüfung des Satzspiegels in den Tests)
    this.inSpan = true;
    if (this.pageNo > 1 && this.head) {
      const s = this.z(6.4);
      const r = `Seite ${this.pageNo}`;
      const rw = this.width(r, F.r, s);
      // Rücksprung: Dreieck nach oben und „Inhalt“ vor der Seitenzahl, Tippfläche vom Seitenrand bis unter die Kopflinie
      let bw = 0;
      if (this.back) {
        const lw = this.width(this.back.label, F.b, s), tri = s * 0.7, pad = this.z(4);
        bw = tri + this.z(2.5) + lw + pad * 2;
        const bx = this.W - this.M - rw - this.z(6) - bw;
        if (!this.dry) {
          const tx = bx + pad, ty = this.M + s * 0.12;
          this.doc.save().polygon([tx, ty + tri], [tx + tri / 2, ty], [tx + tri, ty + tri]).fillColor(C.ink).fill().restore();
          this.doc.save().roundedRect(bx, this.M - this.z(2), bw, s + this.z(4), this.z(2)).lineWidth(0.7).strokeColor(C.ink).stroke().restore();
          const tapX = bx - this.z(4), tapW = this.W - tapX;
          this.doc.goTo(tapX, 0, tapW, this.M + s + 8, this.back.dest);
        }
        this.text(this.back.label, bx + pad + tri + this.z(2.5), this.M, F.b, s, C.ink);
        bw += this.z(6);
      }
      // lange Firmennamen: Kopfzeile mit Auslassung kürzen, damit sie nicht in die Seitenzahl läuft
      this.text(fitText(this, this.head.toUpperCase(), F.b, s, this.W - 2 * this.M - rw - bw - this.z(8), 0.5), this.M, this.M, F.b, s, C.ink, { characterSpacing: 0.5 });
      this.text(r, this.W - this.M - rw, this.M, F.r, s, C.grey);
      this.rule(this.M, this.M + s + 3, this.W - this.M, 0.8, C.ink);
      this.top = this.M + s + 9;
    }
    if (this.railW) this.drawRail();
    if (this.foot) {
      const s = this.z(5.6);
      const y = this.H - this.M - s + 2;
      const r = this.pageNo === 1 ? 'Seite 1' : '';
      const rw = r ? this.width(r, F.r, s) + this.z(6) : 0;
      this.text(fitText(this, this.foot, F.r, s, this.W - 2 * this.M - rw), this.M, y, F.r, s, C.light);
      if (r) this.text(r, this.W - this.M - this.width(r, F.r, s), y, F.r, s, C.light);
    }
    this.inSpan = false;
    this.y = this.top;
  }
  /** Notizrand: senkrechte Linie, Überschrift, feine Linien bis zur Fußzeile (auf jeder Seite gleich) */
  drawRail() {
    if (this.dry) return;
    const x0 = this.W - this.M - this.railW, x1 = this.W - this.M;
    const top = this.top, step = this.z(17);
    this.doc.save().moveTo(x0 - this.gap / 2, top).lineTo(x0 - this.gap / 2, this.bottom).lineWidth(0.5).strokeColor('#b4b4b4').stroke().restore();
    this.text('NOTIZEN', x0, top, F.b, this.z(5.6), C.light, { characterSpacing: 0.45 });
    for (let y = top + this.z(8) + step; y <= this.bottom; y += step) this.rule(x0, y, x1, 0.35, '#c4c4c4');
  }
  nextCol() {
    if (this.col + 1 < this.cols) { this.col++; this.y = this.top; return; }
    this.newPage();
  }
  /** Platz für h in der laufenden Spalte, sonst nächste Spalte (bzw. Seite) */
  need(h) { if (this.y + h > this.bottom && this.y > this.top + 0.5) this.nextCol(); }
  /**
   * Block zusammenhalten, ohne viel Platz zu verschenken: passt er nicht mehr in den Rest der Spalte, wohl aber in eine
   * ganze, springt er nur dann in die nächste Spalte, wenn der Rest klein ist (unter share der Spaltenhöhe). Sonst beginnt
   * er hier und bricht um (Rückgabe true = umbrechen; der Block sorgt selbst für seine Mindestzeilen).
   */
  keepTogether(h, share = 0.3) {
    const room = this.bottom - this.y, colH = this.bottom - this.top;
    if (h <= room) return false;
    if (h <= colH && room < colH * share) { this.nextCol(); return false; }
    return true;
  }
  /** Block über die ganze Breite: nur ganz oben in der ersten Spalte bzw. unter ihrem Inhalt, sonst neue Seite */
  span(h, draw) {
    if (this.col !== 0 || this.y + h > this.bottom) this.newPage();
    this.inSpan = true;
    draw(this.M, this.y, this.fullW);
    this.inSpan = false;
    this.y += h;
    this.top = this.y;
  }
  mark(key, title, level = 0) {
    if (!this.dry) { if (level === 0) this.doc.outline.addItem(title); }
    this.marks[key] ??= this.pageNo;
  }

  // --- Text
  /** Zeilen umbrechen (Flattersatz, Trennung langer Wörter) */
  wrap(text, f, size, width, { hyph = true } = {}) {
    const words = bindUnits(String(text ?? '').replace(/[ \t\r\n]+/g, ' ').trim()).split(' ').filter(Boolean);
    const lines = [];
    let cur = '';
    const sp = this.width(' ', f, size);
    let curW = 0;
    for (let k = 0; k < words.length; k++) {
      let w = words[k];
      let ww = this.width(w, f, size);
      if (!cur) { cur = w; curW = ww; } else if (curW + sp + ww <= width) { cur += ` ${w}`; curW += sp + ww; continue; } else {
        // Wort trennen, wenn es lang ist und die Zeile sonst sehr kurz bliebe
        const room = width - curW - sp;
        if (hyph && w.length >= 10 && room > width * 0.25) {
          const cut = this.cut(w, f, size, room);
          if (cut) { lines.push(`${cur} ${cut[0]}`); w = cut[1]; ww = this.width(w, f, size); cur = w; curW = ww; } else { lines.push(cur); cur = w; curW = ww; }
        } else { lines.push(cur); cur = w; curW = ww; }
      }
      // überlanges Einzelwort: hart trennen
      while (curW > width && cur.length > 4) {
        const cut = this.cut(cur, f, size, width, true) ?? this.hard(cur, f, size, width);
        lines.push(cut[0]);
        cur = cut[1]; curW = this.width(cur, f, size);
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  cut(word, f, size, room, any = true) {
    const m = /^([„"(]*)(.*?)([.,;:!?“")]*)$/u.exec(word);
    const core = m ? m[2] : word;
    const off = m ? m[1].length : 0;
    // vorhandener Bindestrich zuerst
    const hy = [...word.matchAll(/[-/]/g)].map((x) => x.index + 1).filter((i) => i >= 3 && i <= word.length - 3).reverse();
    for (const i of hy) if (this.width(word.slice(0, i), f, size) <= room) return [word.slice(0, i), word.slice(i)];
    const pts = breakPoints(core).map((i) => i + off).reverse();
    for (const i of pts) {
      const a = `${word.slice(0, i)}-`;
      if (this.width(a, f, size) <= room) return [a, word.slice(i)];
    }
    return null;
  }
  hard(word, f, size, width) {
    let i = word.length - 1;
    while (i > 2 && this.width(`${word.slice(0, i)}-`, f, size) > width) i--;
    return [`${word.slice(0, i)}-`, word.slice(i)];
  }

  /** Absatz in der Spalte; o: {f, size, color, lead (Zeilenabstand), indent, after, maxLines, first (erste Zeile fett: [text, f])} */
  para(text, o = {}) {
    const f = o.f ?? F.r, size = o.size ?? this.z(8.1), lead = o.lead ?? size * 1.36, ind = o.indent ?? 0;
    let lines = this.wrap(text, f, size, this.colW - ind);
    if (o.maxLines && lines.length > o.maxLines) { lines = lines.slice(0, o.maxLines); lines[lines.length - 1] = `${lines.at(-1).replace(/[\s,;:.-]+$/, '')} …`; }
    if (!lines.length) return;
    this.need(Math.min(lines.length, 2) * lead);
    for (let i = 0; i < lines.length; i++) {
      // keine einzelne letzte Zeile oben in der nächsten Spalte (Hurenkind): dann zwei Zeilen mitnehmen
      if (this.y + lead > this.bottom || (i === lines.length - 2 && lines.length > 3 && this.y + 2 * lead > this.bottom)) this.nextCol();
      this.text(lines[i], this.x() + ind, this.y, f, size, o.color ?? C.ink);
      this.y += lead;
    }
    this.y += o.after ?? size * 0.55;
  }
  /** Überschrift; keep = Platz, der danach noch in der Spalte sein muss */
  heading(text, o = {}) {
    const f = o.f ?? F.d, size = o.size ?? this.z(11), lead = o.lead ?? size * 1.18;
    const lines = this.wrap(text, f, size, this.colW, { hyph: false });
    this.need(lines.length * lead + (o.keep ?? this.z(30)));
    for (const l of lines) { this.text(l, this.x(), this.y, f, size, o.color ?? C.ink); this.y += lead; }
    this.y += o.after ?? size * 0.3;
  }
  kicker(text, o = {}) {
    const size = o.size ?? this.z(6.2);
    this.need(size * 1.6 + (o.keep ?? this.z(40)));
    this.text(fitText(this, String(text).toUpperCase(), F.b, size, this.colW, 0.45), this.x(), this.y, F.b, size, o.color ?? C.accent, { characterSpacing: 0.45 });
    this.y += size * 1.55;
  }
  /** Rubrikkopf: Linie, Rubrik, Unterzeile */
  section(key, title, sub = '', { keep = this.z(56) } = {}) {
    const size = this.z(12.5), ss = this.z(6.4);
    const tl = this.wrap(title, F.d, size, this.colW, { hyph: false });
    const sl = sub ? this.wrap(sub, F.r, ss, this.colW) : [];
    const h = this.z(6) + tl.length * size * 1.14 + sl.length * ss * 1.35 + keep;
    this.need(h);
    if (this.y > this.top + 1) this.y += this.z(4);
    this.mark(key, title);
    this.rule(this.x(), this.y, this.x() + this.colW, 1.6, C.accent);
    this.y += this.z(4.5);
    for (const l of tl) { this.text(l, this.x(), this.y, F.d, size, C.ink); this.y += size * 1.14; }
    this.y += this.z(1);
    for (const l of sl) { this.text(l, this.x(), this.y, F.r, ss, C.grey); this.y += ss * 1.35; }
    this.y += this.z(3);
  }
  gapY(h) { this.y += h; }
  hr(color = C.rule) { this.need(this.z(6)); this.rule(this.x(), this.y + this.z(2), this.x() + this.colW, 0.4, color); this.y += this.z(6); }
  /** Bild in Spaltenbreite (Seitenverhältnis wh = Breite/Höhe) mit Bildzeile */
  image(buf, wh, caption = '') {
    const w = this.colW, h = w / wh;
    const cs = this.z(5.8);
    let capLines = caption ? this.wrap(caption, F.r, cs, w) : [];
    if (capLines.length > 2) capLines = [capLines[0], fitText(this, `${capLines[1]} …`, F.r, cs, w)];
    this.need(h + capLines.length * cs * 1.3 + this.z(30));
    if (!this.dry) this.doc.image(buf, this.x(), this.y, { width: w, height: h });
    this.y += h + this.z(2.5);
    for (const l of capLines) { this.text(l, this.x(), this.y, F.r, cs, C.grey); this.y += cs * 1.3; }
    this.y += this.z(3);
  }
  /** Zeile mit Text links (bis zwei Zeilen) und rechts (farbig), darunter klein sub (Text oder Liste); atomar */
  row(left, right, o = {}) {
    const size = o.size ?? this.z(7.6), ss = this.z(6.2), lf = o.lf ?? F.sb;
    const rw = right ? this.width(right, F.sb, size, ['tnum']) : 0;
    const lw = this.colW - (rw ? rw + this.z(5) : 0);
    let ll = this.wrap(left, lf, size, lw, { hyph: false });
    const maxL = o.lines ?? 3;
    if (ll.length > maxL) { ll = ll.slice(0, maxL); ll[ll.length - 1] = fitText(this, `${ll.at(-1)} …`, lf, size, lw); }
    // Unterzeilen vollständig (höchstens acht je Eintrag, dann mit Auslassung) – nie stillschweigend abschneiden
    const subs = (Array.isArray(o.sub) ? o.sub : [o.sub]).filter(Boolean).flatMap((x) => {
      const sl = this.wrap(x, F.r, ss, this.colW);
      if (sl.length > 8) { sl.length = 8; sl[7] = fitText(this, `${sl[7]} …`, F.r, ss, this.colW); }
      return sl;
    });
    const h = ll.length * size * 1.28 + subs.length * ss * 1.32 + this.z(3);
    this.need(h);
    ll.forEach((l, i) => this.text(l, this.x(), this.y + i * size * 1.28, lf, size, C.ink));
    if (right) this.text(right, this.x() + this.colW - rw, this.y, F.sb, size, o.rc ?? C.ink, { features: ['tnum'] });
    this.y += ll.length * size * 1.28;
    // ohne Tabellenziffern: umbrochen wurde mit normaler Laufweite (Tabellenziffern sind breiter und liefen über den Rand)
    for (const sline of subs) { this.text(sline, this.x(), this.y, F.r, ss, C.grey); this.y += ss * 1.32; }
    this.y += this.z(3);
    if (o.line !== false) this.rule(this.x(), this.y - this.z(1.8), this.x() + this.colW, 0.3, '#c8c8c8');
  }
  /** Kasten mit grauer Fläche (atomar; zu groß für eine Spalte: ohne Fläche) */
  /** Höhe eines Kastens messen: ohne Zeichnen und ohne Spaltenwechsel */
  boxHeight(fill) {
    const pad = this.z(5);
    const save = { y: this.y, col: this.col, dry: this.dry, marks: { ...this.marks }, bottom: this.bottom, dx: this.dx, colW: this.colW };
    Object.assign(this, { dry: true, bottom: Infinity, dx: this.dx + pad, colW: this.colW - 2 * pad });
    this.y += 2 * pad;
    fill();
    const h = this.y - save.y;
    Object.assign(this, save);
    return h;
  }
  tintBox(fill) {
    const pad = this.z(5);
    const h = this.boxHeight(fill);
    const dx0 = this.dx, colW0 = this.colW;
    if (h > this.bottom - this.M - this.z(24)) { fill(); return; }   // zu groß für eine Spalte: ohne Fläche
    // passt er nicht mehr, bliebe beim Sprung aber mehr als die halbe Spalte leer: hier ohne Fläche weiterfließen
    if (this.y + h > this.bottom && this.bottom - this.y > (this.bottom - this.top) * 0.5) { fill(); this.y += this.z(3); return; }
    if (this.y + h > this.bottom) this.nextCol();   // auch ganz oben in der Spalte: der Kasten darf nicht in die Fußzeile ragen
    this.box(this.x(), this.y, this.colW, h - this.z(1), C.tint);
    Object.assign(this, { dx: dx0 + pad, colW: colW0 - 2 * pad });
    this.y += pad;
    const bottom = this.bottom;
    this.bottom = Infinity;
    fill();
    Object.assign(this, { dx: dx0, colW: colW0, bottom });
    this.y += pad + this.z(4);
  }
  // --- Diagramme (Vektor: Linien und Balken, E-Ink-tauglich – kräftige Striche, Farbe plus Strichart für Graustufen)
  /**
   * Liniendiagramm in Spaltenbreite (atomar). series: [{label, pts: [[x, y]…], color, dash?, width?}], o: {h, title,
   * yFmt, xLabels: [links, rechts], zero (Nulllinie bei y = 0), note}. Achsen aus allen Punkten, 4 Hilfslinien.
   */
  lineChart(series, o = {}) {
    const ser = (series ?? []).map((x) => ({ ...x, pts: (x.pts ?? []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) })).filter((x) => x.pts.length >= 2);
    if (!ser.length) return false;
    const z = (v) => this.z(v);
    const ts = z(6.2), ls = z(5.6);
    const h = o.h ?? Math.min(this.colW * 0.5, z(130));
    const legendRows = Math.ceil(ser.length / 2);
    const total = (o.title ? ts * 1.6 : 0) + h + ls * 1.6 + legendRows * ls * 1.5 + z(6);
    this.need(total);
    let y = this.y;
    const x = this.x(), w = this.colW;
    if (o.title) { this.text(String(o.title).toUpperCase(), x, y, F.b, ts, C.ink, { characterSpacing: 0.4 }); y += ts * 1.6; }
    const all = ser.flatMap((s) => s.pts);
    let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
    let y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
    if (o.zero) { y0 = Math.min(y0, 0); y1 = Math.max(y1, 0); }
    if (x1 === x0) x1 = x0 + 1;
    if (y1 - y0 < 1e-9) { y1 += 1; y0 -= 1; }
    const pad = (y1 - y0) * 0.08; y0 -= pad; y1 += pad;
    const fmt = o.yFmt ?? ((v) => de(v, Math.abs(y1 - y0) < 10 ? 1 : 0));
    const labW = Math.max(...[0, 1, 2, 3].map((k) => this.width(fmt(y0 + (y1 - y0) * k / 3), F.r, ls))) + z(3);
    const px = x + labW, pw = w - labW, py = y + ls * 0.6, ph = h - ls * 0.6;
    const X = (v) => px + (v - x0) / (x1 - x0) * pw, Y = (v) => py + ph - (v - y0) / (y1 - y0) * ph;
    if (!this.dry) {
      const d = this.doc;
      for (let k = 0; k <= 3; k++) {
        const v = y0 + (y1 - y0) * k / 3, yy = Y(v);
        d.save().moveTo(px, yy).lineTo(px + pw, yy).lineWidth(0.3).strokeColor('#c8c8c8').stroke().restore();
        this.text(fmt(v), x, yy - ls * 0.55, F.r, ls, C.grey, { features: ['tnum'] });
      }
      if (o.zero && y0 < 0 && y1 > 0) d.save().moveTo(px, Y(0)).lineTo(px + pw, Y(0)).lineWidth(0.7).strokeColor(C.grey).stroke().restore();
      d.save().moveTo(px, py + ph).lineTo(px + pw, py + ph).lineWidth(0.6).strokeColor(C.ink).stroke().restore();
      for (const s of ser) {
        d.save();
        s.pts.forEach((p, i) => (i ? d.lineTo(X(p[0]), Y(p[1])) : d.moveTo(X(p[0]), Y(p[1]))));
        d.lineWidth(s.width ?? 1.4).lineJoin('round').lineCap('round').strokeColor(this.d.color ? s.color ?? C.ink : s.grey ?? s.color ?? C.ink);
        if (s.dash) d.dash(s.dash[0], { space: s.dash[1] });
        d.stroke().undash().restore();
        const last = s.pts.at(-1);
        d.save().circle(X(last[0]), Y(last[1]), 1.6).fillColor(this.d.color ? s.color ?? C.ink : s.grey ?? s.color ?? C.ink).fill().restore();
      }
    }
    y = py + ph + z(2);
    if (o.xLabels) {
      const [a, b] = o.xLabels;
      if (a) this.text(a, px, y, F.r, ls, C.grey);
      if (b) this.text(b, px + pw - this.width(b, F.r, ls), y, F.r, ls, C.grey);
      y += ls * 1.6;
    }
    // Legende: Strichprobe in Farbe und Strichart, je Zeile zwei Einträge
    const colW2 = w / 2;
    ser.forEach((s, i) => {
      const lx = x + (i % 2) * colW2, ly = y + Math.floor(i / 2) * ls * 1.5;
      if (!this.dry) {
        const d = this.doc;
        d.save().moveTo(lx, ly + ls * 0.5).lineTo(lx + z(12), ly + ls * 0.5).lineWidth(s.width ?? 1.4).strokeColor(this.d.color ? s.color ?? C.ink : s.grey ?? s.color ?? C.ink);
        if (s.dash) d.dash(s.dash[0], { space: s.dash[1] });
        d.stroke().undash().restore();
      }
      this.text(fitText(this, s.label, F.r, ls, colW2 - z(16)), lx + z(15), ly, F.r, ls, C.ink);
    });
    this.y = y + legendRows * ls * 1.5 + z(4);
    return true;
  }

  /**
   * Waagerechte Balken um eine Nulllinie (zusammen, wenn es ohne viel Leerraum geht, sonst mit Fortsetzung in der nächsten Spalte): rows [{label, v, text?, mark?}], o: {title, fmt}. Grün
   * für positive, Rot für negative Werte; auf Graustufen-Geräten negative Balken schraffiert.
   */
  barChart(rows, o = {}) {
    const list = (rows ?? []).filter((r) => Number.isFinite(r.v));
    if (!list.length) return false;
    const z = (v) => this.z(v);
    const ts = z(6.2), ls = z(6.2), bh = z(7.4), rowH = z(11.5), ll = ls * 1.2;
    const fmt = o.fmt ?? ((v) => pct(v, 1));
    const title = o.title ? ts * 1.6 : 0;
    const w = this.colW;
    const labW = Math.min(w * 0.42, Math.max(...list.map((q) => this.width(q.label, F.r, ls))) + z(4));
    const valW = Math.max(...list.map((q) => this.width(q.text ?? fmt(q.v), F.sb, ls, ['tnum']))) + z(3);
    // lange Beschriftungen auf bis zu drei Zeilen statt abgeschnitten (danach erst Auslassung)
    const labs = list.map((r) => {
      const f = r.mark ? F.sb : F.r;
      let l = this.wrap(r.label, f, ls, labW - z(3), { hyph: false });
      if (l.length > 3) l = [l[0], l[1], fitText(this, `${l[2]} …`, f, ls, labW - z(3))];
      return l;
    });
    const hs = labs.map((l) => Math.max(rowH, l.length * ll + z(4.1)));
    const drawTitle = (more) => { if (o.title) { this.text(`${String(o.title).toUpperCase()}${more ? ' (FORTSETZUNG)' : ''}`, this.x(), this.y, F.b, ts, C.ink, { characterSpacing: 0.4 }); this.y += title; } };
    // ganz zusammen, wenn es in eine Spalte passt und dafür nicht viel Platz frei bliebe; sonst hier beginnen (mindestens drei Balken)
    const whole = title + hs.reduce((a, b) => a + b, 0) + z(4);
    if (this.keepTogether(whole, 0.3)) this.need(title + hs.slice(0, 3).reduce((a, b) => a + b, 0) + z(4));
    drawTitle(false);
    const max = Math.max(...list.map((r) => Math.abs(r.v)), 1e-9);
    const anyNeg = list.some((r) => r.v < 0), anyPos = list.some((r) => r.v > 0);
    list.forEach((r, i) => {
      const rh = hs[i];
      if (this.y + rh > this.bottom && this.y > this.top + 0.5) { this.nextCol(); drawTitle(true); }
      const x = this.x();
      const bx = x + labW, bw = w - labW - valW;
      const zero = anyNeg && anyPos ? bx + bw / 2 : anyNeg ? bx + bw : bx;
      const span = anyNeg && anyPos ? bw / 2 : bw;
      const len = Math.max(0.8, Math.abs(r.v) / max * span);
      const y = this.y + (rh - rowH) / 2;
      const f = r.mark ? F.sb : F.r;
      labs[i].forEach((l, k) => this.text(l, x, y + (bh - ls) / 2 + (k - (labs[i].length - 1) / 2) * ll, f, ls, C.ink));
      if (!this.dry) {
        const d = this.doc;
        const bx0 = r.v >= 0 ? zero : zero - len;
        const col = this.d.color ? (r.v >= 0 ? C.up : C.down) : (r.v >= 0 ? '#3a3a3a' : '#8a8a8a');
        d.save().rect(bx0, y, len, bh).fillColor(col).fill().restore();
        d.save().moveTo(zero, y - z(1.5)).lineTo(zero, y + bh + z(1.5)).lineWidth(0.6).strokeColor(C.ink).stroke().restore();
      }
      const t = r.text ?? fmt(r.v);
      this.text(t, x + w - this.width(t, F.sb, ls, ['tnum']), y + (bh - ls) / 2, F.sb, ls, dirColor(r.v), { features: ['tnum'] });
      this.y += rh;
    });
    this.y += z(3);
    return true;
  }

  /** linierte Fläche für Notizen bis zum Spaltenende (mindestens lines Zeilen) */
  notes(title, lines = 6, { optional = false } = {}) {
    const step = this.z(17);
    // optional: nur den Rest der Spalte nutzen, keine eigene Seite dafür anfangen
    if (optional && this.y + this.z(16) + lines * step > this.bottom) return;
    this.need(this.z(16) + lines * step);
    this.text(title.toUpperCase(), this.x(), this.y, F.b, this.z(6.2), C.grey, { characterSpacing: 0.45 });
    this.y += this.z(10);
    while (this.y + step <= this.bottom) { this.y += step; this.rule(this.x(), this.y, this.x() + this.colW, 0.4, '#b4b4b4'); }
  }
}

/** pdfkit laden (fehlt das Paket, ist die Funktion aus – das Spiel läuft weiter) */
let PDFDocument = null;
export async function pdfReady() {
  if (PDFDocument) return true;
  try { PDFDocument = (await import('pdfkit')).default; return true; } catch { return false; }
}

export function newDoc(info) {
  const doc = new PDFDocument({ autoFirstPage: false, compress: true, pdfVersion: '1.7', lang: 'de-DE', displayTitle: true, info: { Creator: 'WiBoSim', Producer: 'WiBoSim', ...info } });
  for (const [k, buf] of Object.entries(fonts())) doc.registerFont(k, buf);
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
  return { doc, done };
}

/** Zeichner, der im Probelauf nur misst: liefert die Seitenzahlen; dann Echtlauf */
export async function twoPass(info, dev, opts, body) {
  // Probelauf: Seiten werden angelegt (nötig für die Messung), das Dokument wird verworfen
  const probe = newDoc(info);
  const L0 = new Layout(probe.doc, dev, { ...opts, dry: true });
  body(L0, {});
  probe.doc.end();
  await probe.done;
  const { doc, done } = newDoc(info);
  const L = new Layout(doc, dev, opts);
  body(L, L0.marks);
  doc.end();
  return { pdf: await done, pages: L.pageNo };
}

// ================================================================ Wiborischer Kurier
/** Seitenverhältnisse der Bilder */
/** Seitenverhältnis des Aufmacherbilds: auf breiten Seiten flacher, damit Text und Inhalt noch auf Seite 1 passen */
export const leadWH = (dev) => ((DEVICES[dev] ?? DEVICES.move).cols > 2 ? 2.1 : 1.75);
export const STORY_WH = 1.6;
/** benötigte Bilder (Plan, Pixel) für eine Ausgabe – vor dem Satz zeichnen lassen */
export function kurierImages(m, dev) {
  const d = DEVICES[dev] ?? DEVICES.move;
  const full = (pageSize(dev)[0] - 2 * d.m);
  const col = (full - (d.cols - 1) * d.gap) / d.cols;
  const out = [];
  if (m.lead?.plan || m.lead?.photo) out.push({ key: 'lead', plan: m.lead.plan ?? null, photo: m.lead.photo ?? null, w: pxFor(dev, full), h: Math.round(pxFor(dev, full) / leadWH(dev)) });
  m.stories.forEach((s, i) => { if (s.plan) out.push({ key: `s${i}`, plan: s.plan, w: pxFor(dev, col), h: Math.round(pxFor(dev, col) / STORY_WH) }); });
  return out;
}

const require = createRequire(import.meta.url);
let jpegLib = null;
/**
 * Foto vom Bildmodell (JPEG) für E-Ink: mittig auf das Seitenverhältnis w : h zugeschnitten, höchstens w Pixel breit (nie
 * vergrößert, pdfkit skaliert), Graustufen (Luminanz), Kontrast gestreckt (1 %- bis 99 %-Perzentil) und Mitteltöne leicht
 * aufgehellt – E-Ink zeigt dunkle Töne sonst zu flach. → JPEG (Qualität 85)
 */
export function einkPhoto(buf, w, h) {
  jpegLib ??= require('jpeg-js');
  const src = jpegLib.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 24, maxMemoryUsageInMB: 256 });
  const sw = src.width, sh = src.height, sp = src.data;
  const ar = w / h;
  let cw = sw, ch = Math.round(sw / ar);
  if (ch > sh) { ch = sh; cw = Math.round(sh * ar); }
  const ox = (sw - cw) >> 1, oy = (sh - ch) >> 1;
  const ow = Math.max(1, Math.min(Math.round(w), cw)), oh = Math.max(1, Math.round(ow / ar));
  const gray = new Float32Array(ow * oh);
  const hist = new Uint32Array(256);
  for (let y = 0; y < oh; y++) {
    const y0 = oy + Math.floor((y * ch) / oh), y1 = Math.max(y0 + 1, oy + Math.floor(((y + 1) * ch) / oh));
    for (let x = 0; x < ow; x++) {
      const x0 = ox + Math.floor((x * cw) / ow), x1 = Math.max(x0 + 1, ox + Math.floor(((x + 1) * cw) / ow));
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) { const o = (yy * sw + xx) * 4; sum += 0.2126 * sp[o] + 0.7152 * sp[o + 1] + 0.0722 * sp[o + 2]; n++; }
      }
      const v = sum / n;
      gray[y * ow + x] = v;
      hist[Math.min(255, Math.round(v))]++;
    }
  }
  const pick = (q) => { let acc = 0; const t = q * ow * oh; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= t) return i; } return 255; };
  let lo = pick(0.01), hi = pick(0.99);
  if (hi - lo < 24) { lo = Math.max(0, lo - 12); hi = Math.min(255, hi + 12); }
  const out = Buffer.alloc(ow * oh * 4);
  for (let i = 0; i < ow * oh; i++) {
    const t = Math.max(0, Math.min(1, (gray[i] - lo) / (hi - lo)));
    const v = Math.round(255 * t ** 0.85);
    out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
  }
  return Buffer.from(jpegLib.encode({ data: out, width: ow, height: oh }, 85).data);
}

/**
 * Morgenausgabe als PDF. imgs: { lead: Buffer, s0: Buffer, … } (JPEG, fehlende Bilder: ohne Bild).
 * @returns {Promise<{pdf: Buffer, pages: number}>}
 */
export async function kurierPdf(m, { dev = 'move', imgs = {} } = {}) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  const info = { Title: `${m.name} – ${m.date}`, Author: 'WiBoSim', Subject: `Persönliche Morgenausgabe für ${m.player} · Spieltag ${m.day}`, Keywords: 'WiBoSim, Wiborien, Börse, Morgenausgabe' };
  const opts = { head: `${m.name} · ${m.date}`, foot: 'WiBoSim · fiktive Spielwelt Wiborien – alle Firmen, Personen und Meldungen sind erfunden' };
  return twoPass(info, dev, opts, (L, marks) => drawKurier(L, m, imgs, marks));
}

function drawKurier(L, m, imgs, marks) {
  const z = (x) => L.z(x);
  L.newPage();
  // ---- Titelkopf
  L.span(z(66), (x, y, w) => {
    L.rule(x, y, x + w, 2.2, C.ink);
    const ks = z(5.8);
    L.text(`${m.edition} · Spieltag ${m.day}${m.season ? ` · Saison ${m.season}` : ''}`.toUpperCase(), x, y + z(4.5), F.b, ks, C.accent, { characterSpacing: 0.5 });
    const r = `für ${m.player}`;
    L.text(r, x + w - L.width(r, F.r, ks), y + z(4.5), F.r, ks, C.grey);
    let ns = z(27);
    while (L.width(m.name, F.d, ns) > w && ns > 12) ns -= 0.5;
    L.text(m.name, x + (w - L.width(m.name, F.d, ns)) / 2, y + z(14), F.d, ns, C.ink);
    const dl = m.date;
    const ds = z(7);
    L.text(dl, x + (w - L.width(dl, F.sb, ds)) / 2, y + z(14) + ns * 1.12, F.sb, ds, C.ink);
    L.rule(x, y + z(59), x + w, 0.6, C.ink);
    L.rule(x, y + z(61), x + w, 0.6, C.ink);
  });
  // ---- Marktleiste
  const strip = [];
  if (m.index) strip.push([`WIBO-10 ${de(m.index.value)}`, pct(m.index.change), m.index.tag === 'Ind.' ? ' vorbörslich' : m.index.tag === 'Schluss' ? ' Schluss' : '']);
  if (m.open?.title) strip.push([m.open.title, '', m.open.countdown ? ` · ${m.open.countdown}` : '']);
  if (m.macro) strip.push([`Stimmung ${m.macro.mood}`, '', '']);
  L.span(z(15), (x, y, w) => {
    let cx = x;
    const s = z(6.8);
    strip.forEach(([a, b, c], i) => {
      if (i) { L.text('·', cx, y, F.r, s, C.light); cx += L.width('· ', F.r, s); }
      L.text(a, cx, y, F.sb, s); cx += L.width(`${a} `, F.sb, s);
      if (b) { L.text(b, cx, y, F.sb, s, dirColor(m.index.change)); cx += L.width(b, F.sb, s); }
      if (c) { L.text(c, cx, y, F.r, s, C.grey); cx += L.width(c, F.r, s); }
      cx += L.width('  ', F.r, s);
    });
    L.rule(x, y + z(10.5), x + w, 0.4, C.rule);
  });

  // ---- In dieser Ausgabe: Inhalt (Seitenzahlen aus dem Probelauf); steht auf Seite 1 neben bzw. unter dem Aufmacher
  const has = { depot: !!m.depot, news: !!(m.stories.length || m.more.length), why: !!m.why, paper: !!m.articles.length, dates: !!(m.termine?.groups?.some((x) => x.items?.length) || m.termine?.later?.length), coach: !!m.tips?.length, macro: !!m.macro };
  const toc = [['depot', 'Depot und Merkliste'], ['news', 'Top-Meldungen'], ['why', 'Kursursachen'], ['paper', 'Schlussglocke'], ['dates', 'Termine'], ['coach', 'Coach-Tipp'], ['macro', 'Konjunktur']]
    .filter(([k]) => has[k]);
  const tocFill = (withDepot) => () => {
    L.kicker('In dieser Ausgabe', { color: C.ink, keep: 0 });
    for (const [k, t] of toc) L.row(t, `Seite ${marks[k] ?? 1}`, { size: z(6.6), lf: F.r, line: false });
    if (withDepot && m.depot) {
      L.gapY(z(2));
      L.para(`Depotwert ${eur(m.depot.equity)} · heute ${sgnEur(m.depot.dayEur)} (${pct(m.depot.dayPct)})`, { f: F.sb, size: z(7), after: 0 });
    }
  };

  // ---- Aufmacher
  const lead = m.lead;
  if (lead) {
    L.mark('lead', 'Aufmacher');
    const img = imgs.lead;
    if (img) {
      const ih = L.fullW / leadWH(L.dev);
      const cap = lead.caption ? `${lead.photo ? 'KI-Bild' : 'Bild'}: ${lead.caption}` : lead.photo ? 'KI-Bild' : '';
      const cs = z(5.8);
      const capH = cap ? cs * 1.35 : 0;
      L.span(ih + capH + z(5), (x, y, w) => {
        if (!L.dry) L.doc.image(img, x, y, { width: w, height: ih });
        if (cap) L.text(fitText(L, cap, F.r, cs, w), x, y + ih + z(2.2), F.r, cs, C.grey);
      });
    }
    const ts = z(17.5);
    const tl = L.wrap(lead.title, F.d, ts, L.fullW).slice(0, 4);
    const ks = z(6.2);
    L.span(ks * 1.6 + tl.length * ts * 1.1 + z(6), (x, y) => {
      L.text(`${lead.kicker}${lead.when ? ` · ${lead.when}` : ''}`.toUpperCase(), x, y, F.b, ks, C.accent, { characterSpacing: 0.45 });
      tl.forEach((l, i) => L.text(l, x, y + ks * 1.6 + i * ts * 1.1, F.d, ts));
    });
    if (lead.stock) L.para(`${lead.stock.name} (${lead.stock.symbol}): ${de(lead.stock.px, 2)} € ${pct(lead.stock.ch)}${lead.stock.tag ? ` (${lead.stock.tag})` : ''}`, { f: F.sb, size: z(7.2), color: dirColor(lead.stock.ch) });
    if (lead.text) {
      // Text höchstens bis zur vorletzten Spalte, damit das Inhaltsverzeichnis noch auf Seite 1 passt
      const size = z(8.4), ld = size * 1.38;
      let maxLines;
      if (L.cols > 1) {
        maxLines = Math.floor((L.bottom - L.y) / ld) - 1;
        for (let c = L.col + 1; c < L.cols - 1; c++) maxLines += Math.floor((L.bottom - L.top) / ld) - 1;
      }
      L.para(lead.text, { size, lead: ld, maxLines: maxLines > 2 ? maxLines : undefined });
    }
  }

  {
    const room = L.bottom - L.y, nextRoom = L.col + 1 < L.cols ? L.bottom - L.top : 0;
    const fits = (h) => h <= room || h <= nextRoom;
    // passt der Kasten mit Depotwert nicht mehr auf Seite 1, dann ohne (der Depotwert steht ohnehin auf Seite 2)
    const fill = fits(L.boxHeight(tocFill(true))) || !fits(L.boxHeight(tocFill(false))) ? tocFill(true) : tocFill(false);
    L.tintBox(fill);
  }

  // ---- Depot
  if (m.depot) {
    const dp = m.depot;
    const npos = dp.rows.length + dp.more;
    L.section('depot', 'Dein Depot', `${npos ? `${npos} Position${npos === 1 ? '' : 'en'}` : 'keine Positionen'}${dp.rank ? ` · Platz ${dp.rank}${dp.rankOf ? ` von ${dp.rankOf}` : ''} in der Saison` : ''}`);
    L.heading(eur(dp.equity), { f: F.d, size: z(16), keep: z(24) });
    L.para(`heute ${sgnEur(dp.dayEur)} (${pct(dp.dayPct)}) · seit Saisonstart ${pct(dp.ret)} · Bargeld ${eur(dp.cash)}`, { f: F.sb, size: z(7), color: dirColor(dp.dayPct) });
    for (const r of dp.rows) {
      L.row(`${r.sym}  ${r.name}`, pct(r.ch), { rc: dirColor(r.ch), lines: 1, sub: [`${de(r.qty)} Stück zu ${de(r.px, 2)} €${r.tag ? ` (${r.tag})` : ''}`, `Wert ${eur(r.value)} · seit Kauf ${pct(r.pnlPct, 1)}`] });
    }
    if (dp.more) L.para(`… und ${dp.more} weitere Positionen im Spiel`, { size: z(6.6), color: C.grey });
    if (!dp.rows.length) L.para('Noch keine Positionen. Im Spiel unter „Handel“ kaufst du deine ersten Aktien.', { color: C.grey });
  }
  if (m.watch?.length) {
    L.gapY(z(4));
    L.kicker('Merkliste', { color: C.ink });
    for (const r of m.watch) L.row(`${r.sym}  ${r.name}`, pct(r.ch), { rc: dirColor(r.ch), lines: 1, sub: `${de(r.px, 2)} €${r.tag ? ` (${r.tag})` : ''}${r.held ? ' · im Depot' : ''}` });
  }

  // ---- Top-Meldungen
  if (m.stories.length || m.more.length) {
    // Schlagzeile teilen (Zusätze nach „ · “ und lange Klammerzusätze am Ende darunter); need = Bild + Dachzeile + Schlagzeile
    const storyHead = (s, i) => {
      let [head, ...rest] = s.title.split(' · ');
      if (head.length > 70 && head.endsWith(')')) {
        let depth = 0, k = head.length - 1;
        for (; k >= 0; k--) { if (head[k] === ')') depth++; else if (head[k] === '(' && --depth === 0) break; }
        const before = head.slice(0, k);
        const open = (before.match(/„/g) ?? []).length === (before.match(/“/g) ?? []).length;
        if (k > 25 && open && head[k - 1] === ' ') { rest = [head.slice(k + 1, -1), ...rest]; head = before.trim(); }
      }
      const hs = z(head.length > 90 ? 8.4 : 9.4);
      const headH = L.wrap(head, F.d, hs, L.colW, { hyph: false }).length * hs * 1.18;
      const imgH = imgs[`s${i}`] ? L.colW / STORY_WH + z(18) : 0;
      return { head, rest, hs, imgH, need: imgH + z(12) + headH + z(10) };
    };
    // Rubrikkopf nicht allein am Spaltenende: Platz für das erste Bild mit Schlagzeile
    L.section('news', 'Top-Meldungen', 'Die stärksten Meldungen aus Wiborien der letzten 24 Stunden', { keep: m.stories.length ? storyHead(m.stories[0], 0).need : z(56) });
    m.stories.forEach((s, i) => {
      const img = imgs[`s${i}`];
      const { head, rest, hs, imgH, need } = storyHead(s, i);
      // passt die Meldung mit Bild nicht mehr, aber ohne – und bliebe sonst viel Platz leer –, dann ohne Bild
      const room = L.bottom - L.y;
      const withImg = img && (need <= room || need - imgH > room || room < (L.bottom - L.top) * 0.3);
      L.need(withImg ? need : need - imgH);
      if (withImg) L.image(img, STORY_WH, s.caption ? `Bild: ${s.caption}` : '');
      L.kicker(`${s.kicker}${s.when ? ` · ${s.when}` : ''}`, { keep: need - imgH - z(12) });
      L.heading(head, { f: F.d, size: hs, keep: z(6) });
      if (rest.length) L.para(rest.join(' · '), { size: z(7), color: C.grey, after: z(2) });
      if (s.stock) L.para(`${s.stock.name}: ${de(s.stock.px, 2)} € ${pct(s.stock.ch)}${s.stock.tag ? ` (${s.stock.tag})` : ''}`, { f: F.sb, size: z(7), color: dirColor(s.stock.ch) });
      if (s.text) L.para(s.text);
      L.gapY(z(3));
    });
    if (m.more.length) {
      L.kicker('Weitere Meldungen', { color: C.ink });
      for (const n of m.more) L.para(`${n.when}${n.mine ? ` · ${n.mine}` : ''} – ${n.title}`, { size: z(7.3), after: z(3.5) });
    }
  }

  // ---- Kursursachen
  if (m.why) {
    const w = m.why;
    L.section('why', 'Warum sich die Kurse bewegten', w.from === 'Vortag' ? 'Rückblick auf den letzten Handelstag' : 'Stand des laufenden Handelstags');
    L.para(`${w.index.name} ${de(w.index.value)} Punkte, ${pct(w.index.change)}`, { f: F.sb, size: z(7.6), color: dirColor(w.index.change) });
    if (w.text) L.para(w.text);
    if (w.contrib?.length) L.para(`Stärkste Beiträge zum Index: ${w.contrib.map((c) => `${c.name} ${pct(c.change, 1)}`).join(', ')}.`, { size: z(7.3), color: C.grey });
    for (const s of w.stocks) {
      L.heading(`${s.name} ${pct(s.change)}`, { f: F.b, size: z(8), keep: z(20), after: z(1.5), color: C.ink });
      if (s.mine) L.para(s.mine === 'Depot' ? 'in deinem Depot' : 'auf deiner Merkliste', { size: z(6.2), color: C.accent, after: z(1) });
      L.para(s.text);
    }
  }

  // ---- Schlussglocke
  if (m.articles.length) {
    L.section('paper', 'Aus der Schlussglocke', 'Die Abendzeitung der Börse Wiborien');
    for (const a of m.articles) {
      L.kicker(a.kicker, { keep: z(30) });
      L.heading(a.title, { f: F.d, size: z(9.6), keep: z(14) });
      L.para(a.text);
    }
  }

  // ---- Termine
  const t = m.termine;
  if (has.dates) {
    L.section('dates', 'Termine', 'Heute, morgen und diese Woche – eigene Werte markiert');
    for (const gr of t.groups ?? []) {
      if (!gr.items?.length) continue;
      L.kicker(gr.label, { color: C.ink, keep: z(18) });
      for (const it of gr.items) L.row(`${it.when}  ${it.title}`, '', { size: z(7.1), lf: F.r, sub: [it.tag, it.mark].filter(Boolean).join(' · ') });
      if (gr.total > gr.items.length) L.para(`und ${gr.total - gr.items.length} weitere`, { size: z(6.4), color: C.grey });
    }
    if (t.later?.length) {
      L.kicker('Später', { color: C.ink, keep: z(18) });
      for (const it of t.later) L.row(it.title, '', { size: z(7.1), lf: F.r, sub: it.date ?? '' });
    }
  }

  // ---- Coach
  if (m.tips?.length) {
    L.section('coach', 'Coach-Tipp', 'Hinweise zu deinem Depot – keine Anlageberatung');
    for (const tp of m.tips) {
      L.tintBox(() => {
        L.heading(tp.title, { f: F.b, size: z(8.2), keep: z(12), after: z(2) });
        L.para(tp.text, { after: 0 });
      });
    }
  }

  // ---- Konjunktur
  if (m.macro) {
    const x = m.macro;
    L.section('macro', 'Konjunktur und Stimmung', 'Zahlen des Statistikamts und der Zentralbank Wiboriens');
    const cons = (k) => (Number.isFinite(x.consensus?.[k]) ? `Erwartung ${de(x.consensus[k], 1)} %` : '');
    L.row('Leitzins', `${de(x.rate, 2)} %`, { lf: F.r });
    L.row('Inflation', `${de(x.inflation, 1)} %`, { lf: F.r, sub: cons('inflation') });
    L.row('Wachstum', `${de(x.gdp, 1)} %`, { lf: F.r, sub: cons('gdp') });
    L.row('Arbeitslosigkeit', `${de(x.unemployment, 1)} %`, { lf: F.r, sub: cons('unemployment') });
    L.row('Börsenstimmung', x.mood, { lf: F.r });
    if (m.coalition?.length) L.para(`Regierung: ${m.coalition.join(', ')}`, { size: z(6.8), color: C.grey });
  }

  // ---- Notizen bis zum Ende der Spalte
  L.gapY(z(6));
  L.notes('Notizen', 4, { optional: true });
}

/** Text auf eine Breite kürzen */
export function fitText(L, t, f, s, w, spacing = 0) {
  let x = String(t);
  // spacing: Zeichenabstand (characterSpacing), den widthOfString nicht mitzählt
  while (x.length > 3 && L.width(x, f, s) + spacing * x.length > w) x = `${x.slice(0, -2).trimEnd()}…`;
  return x;
}

// ================================================================ Wochenplan
/** Wochenplan als PDF: ein Tag nach dem anderen über die ganze Breite, eigene Termine markiert, Notizlinien je Tag */
export async function wochenplanPdf(m, { dev = 'move' } = {}) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  const info = { Title: `${m.name} KW ${m.week} – ${m.range}`, Author: 'WiBoSim', Subject: `Termine der Woche für ${m.player}`, Keywords: 'WiBoSim, Wiborien, Termine, Wochenplan' };
  const opts = { head: `Wochenplan · KW ${m.week}`, foot: 'WiBoSim · fiktive Spielwelt Wiborien · Termine können sich im Spiel noch ändern' };
  return twoPass(info, dev, opts, (L) => drawWoche(L, m));
}

function drawWoche(L, m) {
  const z = (x) => L.z(x);
  // eine Spalte über die ganze Breite
  L.cols = 1; L.colW = L.fullW;
  L.newPage();
  L.span(z(60), (x, y, w) => {
    L.rule(x, y, x + w, 2.2, C.ink);
    L.text(`KALENDERWOCHE ${m.week}${m.season ? ` · SAISON ${m.season}` : ''}`, x, y + z(4.5), F.b, z(5.8), C.accent, { characterSpacing: 0.5 });
    L.text(m.name, x, y + z(13), F.d, z(24), C.ink);
    L.text(`${m.range} · für ${m.player}`, x, y + z(13) + z(24) * 1.12, F.sb, z(7), C.ink);
    L.rule(x, y + z(54), x + w, 0.6, C.ink);
  });
  for (const d of m.days) {
    L.mark(d.key, d.label);
    const hh = z(13);
    L.need(hh + z(40));
    L.box(L.x(), L.y, L.colW, hh, C.tint);
    L.text(d.label, L.x() + z(4), L.y + z(3.2), F.b, z(7.6), C.ink);
    const tag = d.trading ? 'Handelstag' : 'kein Börsenhandel';
    L.text(tag, L.x() + L.colW - z(4) - L.width(tag, F.r, z(6.2)), L.y + z(4), F.r, z(6.2), C.grey);
    L.y += hh + z(4);
    if (!d.items.length) L.para('Keine Termine zu deinen Werten.', { size: z(7.2), color: C.grey });
    for (const it of d.items) {
      L.row(`${it.when}  ${it.title}`, it.mine ? (it.mine === 'eigen' ? 'eigener Termin' : it.mine) : '', { size: z(7.3), lf: F.r, rc: C.accent, sub: [it.kind, it.detail].filter(Boolean).join(' · ') });
    }
    if (d.other) L.para(`dazu ${d.other} Termine anderer Werte (Zahlen, Dividenden, Hauptversammlungen) – im Spiel unter „Termine“`, { size: z(6.4), color: C.grey });
    // zwei Notizlinien je Tag
    const step = z(16);
    L.need(2 * step + z(4));
    for (let k = 0; k < 2; k++) { L.y += step; L.rule(L.x(), L.y, L.x() + L.colW, 0.4, '#b4b4b4'); }
    L.y += z(10);
  }
  if (m.seasonEnd) L.para(`Saisonende: ${m.seasonEnd}`, { f: F.sb, size: z(7.4) });
  L.gapY(z(4));
  L.notes('Notizen zur Woche', 6);
}
