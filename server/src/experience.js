// Team Erlebnis: bündelt „Während du weg warst“ (away.js), Leserbriefe (letters.js) und Saisonziele (seasongoals.js).
// Im Spiel als game.exp; Aktionen für WebSocket/REST über expActions, Admin-Routen über expAdminRoutes.
import { Away } from './away.js';
import { Letters } from './letters.js';
import { SeasonGoals } from './seasongoals.js';

export class Experience {
  constructor(g, sv = {}) {
    this.away = new Away(g);
    this.letters = new Letters(g, sv?.letters);
    this.goals = new SeasonGoals(g);
  }
  snapshot() { return { letters: this.letters.snapshot() }; }
}

/** Nur lesende Aktionen dieses Bereichs (für READ_ONLY im Gateway) */
export const EXP_READ = ['goals', 'letterMine'];

/** Aktionen für das Gateway (index.js): need(p) wirft ohne Anmeldung */
export function expActions(g, need) {
  return {
    away: (p) => ({ away: g.exp.away.arrive(need(p)) }),
    awayAck: (p) => g.exp.away.ack(need(p)),
    goals: (p) => ({ goals: g.exp.goals.view(need(p)) }),
    goalsPick: (p, m) => ({ goals: g.exp.goals.pick(need(p), m.ids) }),
    letterSend: (p, m) => g.exp.letters.submit(need(p), m.text),
    letterMine: (p) => ({ letters: g.exp.letters.mine(need(p)) }),
  };
}

/** Admin-Routen: Leserbriefe prüfen, freigeben, verwerfen, Vorauswahl vorschlagen lassen */
export function expAdminRoutes(app, { admin, wrap, game, audit = () => {} }) {
  app.get('/api/admin/letters', admin, wrap(() => game.exp.letters.adminView()));
  app.post('/api/admin/letters/suggest', admin, wrap(async (req) => {
    const r = await game.exp.letters.suggest();
    audit(req.player.name, 'letterSuggest', { by: r.suggestedBy });
    return r;
  }));
  app.post('/api/admin/letters/:id', admin, wrap((req) => {
    const op = String(req.body?.action ?? '');
    const r = game.exp.letters.decide(String(req.params.id), op, req.player.name);
    audit(req.player.name, 'letter', { id: String(req.params.id), action: op });
    return r;
  }));
}
