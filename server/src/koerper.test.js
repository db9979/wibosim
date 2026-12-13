// Figuren-Skelett (public/js/art/v3/koerper.js): Kopf und Rumpf schauen in dieselbe Richtung, gehobene Arme ohne
// spitzen Knick, Fotografen von hinten mit seitlich sichtbarer Kamera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planScene } from '../public/js/art/index.js';
import { renderV3 } from '../public/js/art/v3/index.js';
import { POSE, solve, UA, FA, SH, SY } from '../public/js/art/v3/koerper.js';

const ROOMS = ['boerse:parkett', 'politik:presse', 'politik:plenarsaal', 'gesundheit:labor', 'technik:chip', 'technik:quanten', 'boerse:tresor'];

test('Innenräume: Kopfansicht kommt immer aus derselben Ausrichtung wie der Rumpf (kein Hinterkopf auf Brust, kein Gesicht auf Rücken)', () => {
  let n = 0;
  for (const ref of ROOMS) for (const seed of ['k1', 'k2']) for (const framing of ['wide', 'close', 'high']) for (const mood of [-0.7, 0.7]) {
    const [category, motif] = ref.split(':');
    const p = planScene({ seed, category, motif, tod: 'day', framing, bg: 'skyline', w: 320, h: 180, mood });
    const figs = [];
    renderV3(p, { detail: 'big', figs, label: false });
    for (const f of figs[0]) {
      n++;
      assert.equal(f.head, f.torso, `${ref}/${seed}/${framing}/${mood}: Kopf ${f.head}, Rumpf ${f.torso} bei ${Math.round(f.x)},${Math.round(f.y)}`);
      assert.equal(f.face, f.torso === 'front');
    }
  }
  assert.ok(n > 500, `nur ${n} Figuren geprüft`);
});

test('Haltungen: gehobene Arme sind gestreckt oder nur leicht gebeugt (Winkel am Ellbogen mindestens 165°)', () => {
  const names = ['handy', 'handy2', 'melden', 'jubel', 'faust', 'kolben', 'zeigen', 'zeigen-sitz', 'kopf', 'zurueck', 'foto', 'telefon', 'stirn', 'kinn'];
  for (const name of names) for (const view of ['front', 'back']) for (const m of [1, -1]) {
    POSE(name, m, view).arms.forEach((a, i) => {
      const side = i === 0 ? -1 : 1, S = [side * SH, SY];
      if (a.e || a.el !== 'out' || a.w[1] < SY + 15) return;
      const [e, w] = solve(S, a.w, UA * a.k1, FA * a.k2, a.el, side);
      const v1 = [S[0] - e[0], S[1] - e[1]], v2 = [w[0] - e[0], w[1] - e[1]];
      const deg = (Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / Math.hypot(...v1) / Math.hypot(...v2)) * 180) / Math.PI;
      assert.ok(deg >= 165, `${name}/${view}/${m}: Ellbogen ${deg.toFixed(0)}°`);
    });
  }
});

test('Fotografen von hinten: Ellbogen höher als die Schultern und seitlich, Hände auf Ohrhöhe', () => {
  for (const m of [1, -1]) {
    const arms = POSE('foto', m, 'back').arms;
    for (const a of arms) {
      assert.ok(a.e[1] > SY, 'Ellbogen über der Schulter');
      assert.ok(Math.abs(a.e[0]) > SH + 5, 'Ellbogen seitlich abgespreizt');
      assert.ok(a.w[1] > 90 && a.w[1] < 97, 'Hand auf Ohrhöhe');
    }
  }
});
