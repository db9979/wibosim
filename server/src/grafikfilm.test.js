// Bewegtbild (public/js/art/v3/film.js): renderV3(p, { film: {} }) zeichnet das Grundbild ohne die Akteure und liefert
// sie getrennt (Atlas der Posen, Staffeln mit Vorderplatten, Kamera). Geprüft: gleiche Meldung → gleicher Film, nahtlose
// Schleife (alle Perioden teilen die Schleifendauer), höchstens FILM.maxEl bewegte Elemente, keine Ebene bei reduzierter
// Bewegung, kein Akteur doppelt (im Grundbild und in der Ebene), Verdeckung (Vorderplatten) und gültiges SVG.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { planScene, CATEGORIES } from '../public/js/art/index.js';
import { renderV3, v3Supports } from '../public/js/art/v3/index.js';
import { FILM, filmOn, filmHtml, filmCount, filmSplit } from '../public/js/art/v3/film.js';

const CASES = [
  { seed: 'bw3', category: 'politik', motif: 'platz' },        // Gehende, Autos, Fahnen
  { seed: 'bw2', category: 'handel', motif: 'hafen' },         // Schiff, Kran
  { seed: 'bw6', category: 'proteste', motif: 'demo' },        // Passanten quer durchs Bild, Handkamera
  { seed: 'bw4', category: 'politik', motif: 'presse' },       // Stativ, Stehende
  { seed: 'bw4', category: 'politik', motif: 'fahnen' },
  { seed: 'bw6', category: 'konsum', motif: 'ladenzeile' },    // Regen
];
const plans = CASES.map((o) => planScene({ w: 1280, h: 720, ...o }));
const film = (p) => { const fm = {}; const svg = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: {}, film: fm }); return { svg, fm }; };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const divides = (T, per) => per > 0 && near(T / per, Math.round(T / per));

test('Bewegung nur im großen Bild, nicht bei reduzierter Bewegung oder verstecktem Tab', () => {
  assert.equal(filmOn({ level: 2 }), true);
  assert.equal(filmOn({ level: 1 }), false, 'Listen bleiben dezent');
  assert.equal(filmOn({ level: 0 }), false);
  assert.equal(filmOn({ level: 2, reduced: true }), false, 'Animationen reduzieren');
  assert.equal(filmOn({ level: 2, hidden: true }), false, 'versteckter Tab');
  assert.equal(filmOn({ level: 2, v3: false }), false, 'nur Stufe 3');
  assert.equal(filmHtml(null), '', 'ohne Film keine Ebene');
});

test('gleiche Meldung → gleicher Film; Schleife 8 bis 12 s, alle Perioden teilen sie', () => {
  for (const p of plans) {
    const a = film(p), b = film(p);
    assert.equal(a.svg, b.svg, `${p.key}: Grundbild deterministisch`);
    assert.equal(JSON.stringify(a.fm), JSON.stringify(b.fm), `${p.key}: Merkdaten deterministisch`);
    assert.equal(filmHtml(a.fm, { grain: 'k' }), filmHtml(b.fm, { grain: 'k' }));
    const T = a.fm.T;
    assert.ok(T >= FILM.tMin && T <= FILM.tMax && near(T * 2, Math.round(T * 2)), `${p.key}: T = ${T}`);
    assert.ok(divides(T, FILM.grain), 'Korn läuft in der Schleife');
    if (a.fm.cam.shake) assert.ok(divides(T, a.fm.cam.shake.per));
    for (const m of a.fm.movers) {
      const an = m.anim;
      if (an.per) assert.ok(divides(T, an.per), `${p.key} ${m.kind}: Periode ${an.per}`);
      if (an.cyc && m.n > 1) assert.ok(divides(T, an.cyc), `${p.key} ${m.kind}: Posen ${an.cyc}`);
      // Gehende rücken je Pose um genau ein Schrittstück weiter (Takt der Posen = Takt der Bewegung)
      if (an.t === 'pace' || (an.t === 'cross' && an.steps)) assert.ok(near(an.steps / m.n, Math.round(an.steps / m.n)), `${p.key}: Schritte passen zu den Posen`);
      if (an.t === 'pace') assert.equal((an.steps / m.n) % 2, 0, 'Wende zwischen zwei Doppelschritten');
    }
  }
  // andere Meldung → anderer Film
  const q = planScene({ w: 1280, h: 720, ...CASES[0], seed: 'anders' });
  assert.notEqual(JSON.stringify(film(q).fm.cam), JSON.stringify(film(plans[0]).fm.cam));
});

test('höchstens FILM.maxEl bewegte Elemente je Bild, gültiges SVG, kompakte Ebene', () => {
  let n = 0, kinds = new Set();
  for (let s = 0; s < 70; s++) {
    const p = planScene({ seed: `fm${s}`, category: CATEGORIES[s % CATEGORIES.length], w: 320, h: 180 });
    if (!v3Supports(p)) continue;
    const { svg, fm } = film(p);
    const html = filmHtml(fm, { grain: 'blob:x' });
    const k = filmCount(html);
    assert.ok(k <= FILM.maxEl, `${p.key}: ${k} Elemente`);
    assert.ok(html.length < 9000, `${p.key}: Ebene ${html.length} Zeichen`);
    assert.ok(!svg.includes('<!--mv'), `${p.key}: keine Marken im Grundbild`);
    assert.equal(XMLValidator.validate(svg), true, `${p.key}: Grundbild gültig`);
    if (fm.atlas) assert.equal(XMLValidator.validate(fm.atlas.svg), true, `${p.key}: Atlas gültig`);
    for (const b of fm.bands) if (b.svg) assert.equal(XMLValidator.validate(b.svg), true, `${p.key}: Vorderplatte gültig`);
    for (const m of fm.movers) { kinds.add(m.kind); assert.ok(m.n * (m.cell[2] + 4) <= FILM.strip + 8 || m.n === 1, `${p.key}: Streifen ${m.n} × ${m.cell[2]}`); }
    n++;
  }
  assert.ok(n > 30);
  for (const k of ['walk', 'car', 'sway']) assert.ok(kinds.has(k), `kommt vor: ${k}`);
});

test('kein Akteur doppelt: nicht im Grundbild, Figuren des stehenden Bildes genau einmal', () => {
  for (const p of plans) {
    const mk = [], mk2 = [];
    const still = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: {}, mark: mk });
    const fm = {}, base = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: {}, film: fm, mark: mk2 });
    assert.ok(fm.movers.length > 0, `${p.key}: es bewegt sich etwas`);
    // Posen stehen nicht im Grundbild
    for (const fr of fm.frames) for (const f of fr) if (f.length > 80) assert.ok(!base.includes(f), `${p.key}: Pose im Grundbild`);
    // jede Figur des stehenden Bildes: im Grundbild oder als Akteur (src 'fig'), nicht beides, nicht keins
    const figs = fm.movers.filter((m) => m.src === 'fig').length;
    assert.equal(mk2[0].figs.length + figs, mk[0].figs.length, `${p.key}: Figuren ${mk2[0].figs.length} + ${figs} ≠ ${mk[0].figs.length}`);
    const plain = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: {} }), plainF = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: {}, film: {} });
    assert.ok(plainF.length < plain.length, `${p.key}: Grundbild ohne Akteure kleiner`);
    assert.ok(still && base);
  }
});

test('Verdeckung: Vorderplatte über ihrer Staffel, Rest des Auftrags hinter einem Akteur verdeckt ihn', () => {
  // filmSplit: was im selben Auftrag nach dem Akteur kommt (samt offenen Gruppen), wird seine Verdeckung
  const c = { film: { } };
  const out = filmSplit(c, ['<g transform="t"><path d="hinten"/><!--mv0--><path d="davor"/></g>', '<rect/>', '<g><!--mv1--></g>']);
  assert.deepEqual(out, ['<g transform="t"><path d="hinten"/><path d="davor"/></g>', '<rect/>', '<g></g>']);
  assert.equal(c.film.rest.get(0), '<g transform="t"><path d="davor"/></g>');
  assert.equal(c.film.rest.has(1), false, 'nichts danach: keine Verdeckung');
  assert.equal(c.film.pre.get(0), true);
  assert.equal(c.film.post.get(1), false);
  for (const p of plans) {
    const { fm } = film(p);
    const html = filmHtml(fm, { grain: 'k' });
    fm.bands.forEach((b, bi) => {
      const at = html.indexOf(`data-c="p${bi}"`);
      if (!b.svg) { assert.equal(at, -1); return; }
      fm.movers.forEach((m, i) => {
        const mi = html.indexOf(`data-c="s${i}"`);
        if (m.band === bi) assert.ok(mi < at, `${p.key}: Akteur ${i} unter seiner Platte`);
        else if (m.band > bi) assert.ok(mi > at, `${p.key}: Akteur ${i} einer näheren Staffel über der Platte ${bi}`);
      });
      assert.ok(b.rect[2] > b.rect[0] && b.rect[3] > b.rect[1]);
    });
  }
  // Platz: die Fahne hinter dem Haus steht in einer eigenen Staffel, jede Staffel hat ihre Vorderplatte
  const { fm } = film(plans[0]);
  assert.ok(fm.bands.length >= 2 && fm.bands.every((b) => b.svg), 'Staffeln mit Vorderplatten');
});

// Menschen in Bewegung auf Straße, Markt und Platz (Gehwege als Bahnen, Teilquerungen hinter Verdeckern, Radfahrer)
const PEOPLE = ['walk', 'cross', 'pass', 'bike'];
test('Straße, Markt und Platz: sichtbare Menschenbewegung im Großbild (Gehende, Teilquerung, Radfahrer)', () => {
  const street = [['konsum', 'markt'], ['konsum', 'ladenzeile'], ['politik', 'platz'], ['verkehr', 'bushaltestelle'], ['proteste', 'demo'], ['konsum', 'wochenmarkt']];
  let n = 0, ok = 0;
  for (const [category, motif] of street) for (let s = 0; s < 4; s++) {
    const p = planScene({ w: 1280, h: 720, seed: `mv${s}`, category, motif });
    if (!v3Supports(p) || p.motif !== motif) continue;
    const { fm } = film(p);
    n++;
    if (fm.movers.some((m) => PEOPLE.includes(m.kind) && m.cell[3] >= 30)) ok++;
  }
  assert.ok(n >= 12, `geprüft: ${n}`);
  assert.ok(ok / n >= 0.75, `mit Menschenbewegung ${ok}/${n}`);
});

test('Teilquerung (Weg zwischen zwei Verdeckern): Schritte passen zu den Posen; Radfahrer mit Kurbel im Takt der Schleife', () => {
  const p = planScene({ w: 1280, h: 720, seed: 'bw1', category: 'proteste', motif: 'demo' });
  const { fm } = film(p);
  const ps = fm.movers.filter((m) => m.kind === 'pass');
  assert.ok(ps.length >= 1, `Teilquerung: ${fm.movers.map((m) => m.kind)}`);
  for (const m of ps) {
    assert.equal(m.anim.t, 'pass');
    assert.ok(Math.abs(m.anim.dx) > 20, 'geht ein Stück');
    assert.ok(near(m.anim.steps / m.n, Math.round(m.anim.steps / m.n)), 'Schritte passen zu den Posen');
    assert.ok(divides(fm.T, m.anim.cyc));
  }
  const html = filmHtml(fm, { grain: 'k' });
  assert.match(html, /steps\(\d+\) infinite/);
  // Radfahrer: irgendwo in den Straßenszenen, Periode und Kurbel teilen T
  let bikes = 0;
  for (let s = 0; s < 8 && !bikes; s++) {
    const q = planScene({ w: 1280, h: 720, seed: `bw${s}`, category: 'konsum', motif: 'ladenzeile' });
    const f = film(q).fm;
    for (const m of f.movers.filter((x) => x.kind === 'bike')) {
      bikes++;
      assert.ok(divides(f.T, m.anim.per) && divides(f.T, m.anim.cyc), `${q.key}: Rad im Takt`);
      assert.ok(m.n >= 6, 'Posen der Kurbel');
    }
  }
  assert.ok(bikes >= 1, 'Radfahrer kommen vor');
});

test('Gebärden: Rednerin und Fotografen der Pressekonferenz, Händler im Handelssaal; Hafen mit Schiff, Bugwelle und Laufkatze', () => {
  const pk = film(planScene({ w: 1280, h: 720, seed: 'bw4', category: 'politik', motif: 'presse' })).fm;
  const g = pk.movers.filter((m) => m.kind === 'gest'), f = pk.movers.filter((m) => m.kind === 'foto');
  assert.ok(g.length >= 1 && f.length >= 2, `Pressekonferenz: ${pk.movers.map((m) => m.kind)}`);
  for (const m of [...g, ...f]) {
    assert.equal(m.anim.t, 'frames');
    assert.ok(m.anim.seq.length >= 8 && m.anim.seq.every((k) => k >= 0 && k < m.n), 'Folge der Posen');
    assert.ok(new Set(m.anim.seq).size >= 2, 'Pose wechselt');
    assert.ok(divides(pk.T, m.anim.cyc));
  }
  assert.match(filmHtml(pk, { grain: 'k' }), /step-end infinite/);
  const hs = film(planScene({ w: 1280, h: 720, seed: 'bw0', category: 'boerse', motif: 'parkett' })).fm;
  assert.ok(hs.movers.some((m) => m.kind === 'gest'), `Handelssaal: ${hs.movers.map((m) => m.kind)}`);
  const hf = film(planScene({ w: 1280, h: 720, seed: 'bw2', category: 'handel', motif: 'hafen' })).fm;
  const kinds = hf.movers.map((m) => m.kind);
  assert.ok(kinds.includes('wave'), `Bugwelle: ${kinds}`);
  assert.ok(hf.movers.some((m) => m.kind === 'ship' && m.cell[2] > 400), 'großes Schiff bewegt sich');
  assert.ok(hf.movers.some((m) => m.kind === 'crane' && m.anim.t === 'lift' && m.anim.dx), 'Laufkatze fährt');
  for (const m of hf.movers) if (m.anim.per) assert.ok(divides(hf.T, m.anim.per));
  assert.ok(filmCount(filmHtml(hf, { grain: 'k' })) <= FILM.maxEl);
});

test('Stadion und Baustelle: auch aus großer Höhe gehen Menschen (Ordner, Passanten, Arbeiter), nicht nur Autos', () => {
  const list = [['sport', 'arena'], ['sport', 'anzeigetafel'], ['sport', 'pokal'], ['sport', 'podest'], ['bau', 'rohbau'], ['bau', 'geruest'], ['bau', 'bagger'], ['bau', 'ziegel']];
  for (const [category, motif] of list) {
    let n = 0, ok = 0;
    for (let s = 0; s < 4; s++) {
      const p = planScene({ w: 1280, h: 720, seed: `mv${s}`, category, motif });
      if (!v3Supports(p) || p.motif !== motif) continue;
      const { fm } = film(p);
      n++;
      const walk = fm.movers.filter((m) => m.kind === 'walk' && m.cell[3] >= 30);
      if (walk.length) ok++;
      for (const m of walk) {
        assert.equal(m.anim.t, 'pace', `${p.key}: geht hin und her`);
        assert.ok(near(m.anim.steps / m.n, Math.round(m.anim.steps / m.n)), `${p.key}: Schritte passen zu den Posen`);
        assert.ok(m.foot, `${p.key}: Fuß am Boden`);
      }
    }
    assert.ok(n >= 2, `${motif}: geprüft ${n}`);
    assert.equal(ok, n, `${motif}: Gehende in ${ok}/${n}`);
  }
  // Baustelle von hoch oben: Gehende neben den Autos
  let hi = 0;
  for (let s = 0; s < 30 && hi < 2; s++) {
    const p = planScene({ w: 1280, h: 720, seed: `hb${s}`, category: 'bau', motif: 'rohbau' });
    if (!v3Supports(p) || p.motif !== 'rohbau' || p.framing !== 'high') continue;
    const { fm } = film(p);
    assert.ok(fm.movers.some((m) => m.kind === 'walk'), `${p.key}: Gehende bei hoher Kamera: ${fm.movers.map((m) => m.kind)}`);
    hi++;
  }
  assert.ok(hi >= 1, 'hohe Kamera kommt vor');
});

test('Fotografen: Blitz am Blitzkopf der erhobenen Kamera, nie bei gesenkter Kamera', () => {
  const S = (seq) => seq.length;
  let n = 0;
  for (const seed of ['bw4', 'bw1', 'bw7']) {
    const p = planScene({ w: 1280, h: 720, seed, category: 'politik', motif: 'presse' });
    if (p.motif !== 'presse') continue;
    const { fm } = film(p);
    fm.movers.forEach((m, i) => {
      if (m.kind !== 'foto') return;
      const fl = fm.movers[i + 1];
      assert.equal(fl?.kind, 'flash', `${p.key}: Fotograf ${i} hat seinen Blitz`);
      n++;
      // Blitzkopf je Pose (Kamera am Auge, halb gesenkt, vor der Brust)
      const head = fm.frames[i].map((f) => { const r = f.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#e8eef4"\/>/); return r && [+r[1] + r[3] / 2, +r[2] + r[4] / 2]; });
      assert.ok(head[0], `${p.key}: Blitzkopf in Pose 0`);
      for (let k = 1; k < head.length; k++) if (head[k]) assert.ok(head[k][1] > head[0][1] + 5, `${p.key}: gesenkte Kamera liegt tiefer`);
      // Blitz sitzt am Blitzkopf der erhobenen Kamera
      const c = fm.frames[i + 1][0].match(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/).slice(1).map(Number);
      assert.ok(Math.hypot(c[0] - head[0][0], c[1] - head[0][1]) < 4, `${p.key}: Blitz ${c} am Blitzkopf ${head[0]}`);
      const bx = fl.box;
      assert.ok(head[0][0] > bx[0] && head[0][0] < bx[2] && head[0][1] > bx[1] && head[0][1] < bx[3]);
      // Zeitpunkte: nur mitten in ruhigen Abschnitten mit erhobener Kamera, im Takt der Schleife
      assert.equal(fl.anim.t, 'flash');
      assert.ok(divides(fm.T, fl.anim.per));
      const seq = m.anim.seq, L = S(seq);
      assert.ok(fl.anim.at.length >= 1);
      for (const t of fl.anim.at) {
        const j = Math.floor(t * L);
        for (const d of [-1, 0, 1]) assert.equal(seq[(j + d + L) % L], 0, `${p.key}: Blitz bei ${t} nur mit Kamera am Auge (${seq})`);
      }
    });
    const html = filmHtml(fm, { grain: 'k' });
    assert.ok(filmCount(html) <= FILM.maxEl);
  }
  assert.ok(n >= 4, `Fotografen geprüft: ${n}`);
});
