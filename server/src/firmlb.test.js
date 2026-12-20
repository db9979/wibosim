// Vorsprung aus dem Geschäft (firmmodel.js LB, syncLb, fadeLb; docs/FIRMA-BUCHHALTUNG.md, Abschnitt 20)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from './firmmodel.js';
import { growthPrem } from './fundamentals.js';

const GIERIG = { price: 'masse', invest: 'offensiv', focus: 'wachstum', debt: 'hoch', payout: 0 };
const EHRLICH = { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig', payout: 0 };

test('Vorsprung: Änderungen wirken sofort, danach läuft er bis auf den gehaltenen Anteil aus', () => {
  const st = {};
  const b = M.opBoostOf(GIERIG);
  assert.equal(M.syncLb(st, b), b, 'ohne Stand: heutiger Wert, kein Sprung');
  M.fadeLb(st);
  const t = M.LB.keep * b;
  assert.ok(Math.abs(st.lb - (t + (b - t) * (1 - M.LB.fade))) < 1e-6);
  for (let i = 0; i < 80; i++) M.fadeLb(st);
  assert.ok(Math.abs(st.lb - t) < 1e-4, 'nach 20 Jahren bleibt nur der gehaltene Anteil');
  // Hebel zurück: der volle Beitrag fällt sofort weg (symmetrisch zum Einschalten), danach Rückkehr zum neuen Ziel
  const e = M.opBoostOf(EHRLICH), before = st.lb;
  const lb = M.syncLb(st, e);
  assert.ok(Math.abs(lb - (before + e - b)) < 1e-6);
  for (let i = 0; i < 120; i++) M.fadeLb(st);
  assert.ok(Math.abs(st.lb - M.LB.keep * e) < 1e-4);
});

test('Vorsprung: abnehmender Ertrag über LB.cap, Finanzierung läuft nicht aus', () => {
  const raw = M.PRICE.masse.boost + M.INVEST.offensiv.boost + M.FOCUS.wachstum.boost;
  assert.ok(raw > M.LB.cap);
  assert.ok(Math.abs(M.opBoostOf(GIERIG) - (M.LB.cap + (raw - M.LB.cap) * M.LB.over)) < 1e-12);
  assert.ok(Math.abs(M.boostOf(GIERIG) - M.opBoostOf(GIERIG) - M.finBoostOf(GIERIG)) < 1e-12);
  assert.equal(M.finBoostOf(GIERIG), M.DEBT.hoch.boost + M.PAYOUT_BOOST * 0.4);
});

test('Hebel des Wachstums kosten etwa, was ihr Vorsprung im KGV wert ist (kein Gratiswert beim Beschluss)', () => {
  // Wert beim Beschluss: Gewinnniveau × Wachstumsprämie; Grundwachstum 5 % plus Finanzierung wie bei Ehrlich
  const g0 = 0.05 + M.finBoostOf(EHRLICH);
  const val = (l) => M.levelOf(l) * growthPrem(g0 + M.opBoostOf(l));
  const ref = val({ ...EHRLICH, invest: 'gewinn', price: 'premium' });
  for (const [k, ids] of [['invest', ['normal', 'offensiv']], ['focus', ['wachstum', 'effizienz']], ['price', ['masse']]]) {
    for (const id of ids) {
      const l = { ...EHRLICH, invest: 'gewinn', [k]: id };
      const d = Math.log(val(l) / ref);
      assert.ok(Math.abs(d) < 0.02, `${k} ${id}: ${(d * 100).toFixed(1)} % Wert beim Beschluss`);
    }
  }
  // alles auf Wachstum: über der Grenze der Organisation weniger wert als ehrliches Spiel
  assert.ok(val(GIERIG) < val(EHRLICH) * 1.02, `Gierig ${(Math.log(val(GIERIG) / val(EHRLICH)) * 100).toFixed(1)} %`);
  // Masse kostet Marge (Kostenart „Ausrichtung“ zusammen mit der Ausrichtung)
  assert.ok(Math.abs(M.alignCost({ price: 'masse', focus: 'wachstum' }) - (1 - 0.975 * 0.965)) < 1e-12);
  assert.equal(M.alignCost({ price: 'premium', focus: 'ausgewogen' }), 0);
});
