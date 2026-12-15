// Text aus einem PDF für Tests (remarkable.test.js, remarkable2.test.js): je Seite der durchsuchbare Text.
import zlib from 'node:zlib';

/** Text aus einem PDF (pdfkit: Schriften mit ToUnicode, Inhalte FlateDecode, Text als Hex in TJ/Tj) */
export function pdfText(buf) {
  const s = buf.toString('latin1');
  const objs = new Map();
  for (const m of s.matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) {
    let body = m[2], stream = null;
    const sm = /stream\r?\n/.exec(body);
    if (sm) {
      const dict = body.slice(0, sm.index);
      const len = Number(/\/Length (\d+)/.exec(dict)?.[1]);
      const start = m.index + m[0].indexOf(m[2]) + sm.index + sm[0].length;
      let raw = buf.subarray(start, start + len);
      if (/FlateDecode/.test(dict)) raw = zlib.inflateSync(raw);
      stream = raw.toString('latin1'); body = dict;
    }
    objs.set(m[1], { dict: body, stream });
  }
  const hex = (h) => { let o = ''; for (let i = 0; i < h.length; i += 4) o += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return o; };
  const cmap = (id) => {
    const t = objs.get(id)?.stream ?? '';
    const map = new Map();
    for (const b of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const x of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(x[1], 16), hex(x[2]));
    for (const b of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const x of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g)) {
        const lo = parseInt(x[1], 16), hi = parseInt(x[2], 16);
        if (x[3].startsWith('[')) [...x[3].matchAll(/<([0-9a-fA-F]+)>/g)].forEach((y, i) => map.set(lo + i, hex(y[1])));
        else { const b0 = parseInt(x[3].slice(1, -1), 16); for (let c = lo; c <= hi; c++) map.set(c, String.fromCodePoint(b0 + c - lo)); }
      }
    }
    return map;
  };
  const pages = [];
  for (const [, o] of objs) {
    if (!/\/Type \/Page\b/.test(o.dict)) continue;
    let res = o.dict;
    const rr = /\/Resources (\d+) 0 R/.exec(res);
    if (rr) res = objs.get(rr[1]).dict;
    const fonts = {};
    for (const f of (/\/Font\s*<<([\s\S]*?)>>/.exec(res)?.[1] ?? '').matchAll(/\/([\w-]+) (\d+) 0 R/g)) {
      const tu = /\/ToUnicode (\d+) 0 R/.exec(objs.get(f[2])?.dict ?? '')?.[1];
      fonts[f[1]] = tu ? cmap(tu) : new Map();
    }
    let text = '', cur = null;
    const st = objs.get(/\/Contents (\d+) 0 R/.exec(o.dict)?.[1])?.stream ?? '';
    for (const t of st.matchAll(/\/([\w-]+) [\d.]+ Tf|\[([^\]]*)\] TJ|<([0-9a-fA-F]*)> Tj|(ET)/g)) {
      if (t[1]) cur = fonts[t[1]];
      else if (t[4]) text += '\n';
      else {
        const parts = t[2] !== undefined ? [...t[2].matchAll(/<([0-9a-fA-F]*)>|(-?[\d.]+)/g)] : [[null, t[3]]];
        for (const h of parts) {
          if (h[1] === undefined) { if (h[2] && Number(h[2]) < -200) text += ' '; continue; }
          for (let i = 0; i < h[1].length; i += 4) text += cur?.get(parseInt(h[1].slice(i, i + 4), 16)) ?? '?';
        }
      }
    }
    pages.push(text);
  }
  return pages;
}
