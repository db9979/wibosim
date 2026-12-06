// Spielersuche und Vorschläge für Namensfelder (playersearch.js).
//
//   GET /api/players/search?q=&for=clan|battle|dm|friend|profile
//       angemeldet; q ab 2 Zeichen = Suche, ohne q = Vorschläge passend zum Zweck; höchstens 8 Einträge.
//       Grenzen: je Anschluss (rateLimit) und je Spieler (PlayerSearch, 40/min, 400/h).
import { PlayerSearch } from '../playersearch.js';
import { publicError } from '../server/security.js';

export function installPlayers(app, ctx) {
  const { game, auth, rateLimit, every } = ctx;
  const ps = ctx.playerSearch = game.playerSearch = new PlayerSearch(game);
  const searchLimit = rateLimit(90, 60_000, 'Zu viele Suchanfragen – bitte kurz warten');
  app.get('/api/players/search', searchLimit, auth, (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const purpose = typeof req.query.for === 'string' ? req.query.for : 'profile';
      res.json(ps.search(req.player, { q, for: purpose }));
    } catch (e) { res.status(e.status === 429 ? 429 : 400).json({ error: publicError(e) }); }
  });
  every(3_600_000, 'spielersuche', () => ps.cleanup()).unref?.();
  return ps;
}
