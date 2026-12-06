// Betrieb: /api/health (Spieltakt läuft? für Updates und Wächter) und /metrics (Prometheus-Format).
// /metrics und /api/players/online nur aus dem Container selbst (127.0.0.1 ohne Proxy-Kopf) oder mit OPS_TOKEN
// (Kopfzeile x-ops-token oder Authorization: Bearer) – sie verraten Auslastung bzw. wer gerade online ist.
import { getHeapStatistics } from 'node:v8';
import { settings } from '../settings.js';
import { opsAllowed } from '../updgate.js';

const heapLimit = getHeapStatistics().heap_size_limit;   // Obergrenze des JS-Heaps (NODE_OPTIONS=--max-old-space-size, docker-compose.yml)

/** Middleware: nur lokal oder mit OPS_TOKEN */
export const opsOnly = (req, res, next) => (opsAllowed(req) ? next() : res.status(403).json({ error: 'Nur lokal oder mit OPS_TOKEN' }));

export function installOps(app, ctx) {
  const { game, net, hub: { clients, metrics } } = ctx;
  app.get('/api/health', (req, res) => {
    const lastTickAt = net.lastTickAt;
    const stale = Date.now() - lastTickAt > Math.max(30_000, settings.game.tickClosedMs * 3);
    res.status(stale ? 503 : 200).json({
      ok: !stale, lastTickAt, players: game.players.size, online: clients.size, day: game.day, season: game.season.n,
      phase: game.market.phase, timeMode: settings.game.timeMode, uptimeSec: Math.round(process.uptime()),
      // Neuaufsetzen läuft (Simulation, Vorschau oder Übernahme): das automatische Update wartet, damit nichts abbricht
      busy: ['running', 'ready', 'applying'].includes(ctx.prehistory?.state) ? 'neuaufsetzen' : null,
    });
  });


  app.get('/metrics', opsOnly, (req, res) => {
    const mem = process.memoryUsage();
    const lines = [
      '# TYPE wibosim_players gauge', `wibosim_players ${game.players.size - game.rivals.all().length}`,
      '# TYPE wibosim_rivals gauge', `wibosim_rivals ${game.rivals.active().length}`,
      '# TYPE wibosim_online gauge', `wibosim_online ${clients.size}`,
      '# TYPE wibosim_tick_ms gauge', `wibosim_tick_ms ${metrics.tickMs.toFixed(2)}`,
      '# TYPE wibosim_ticks_total counter', `wibosim_ticks_total ${metrics.ticks}`,
      ...net.sysTickLines(),
      '# TYPE wibosim_tick_errors_total counter', `wibosim_tick_errors_total ${metrics.tickErrors}`,
      '# TYPE wibosim_ws_messages_total counter', `wibosim_ws_messages_total ${metrics.wsMessages}`,
      '# TYPE wibosim_ws_rejected_total counter', `wibosim_ws_rejected_total ${metrics.wsRejected}`,
      '# TYPE wibosim_http_requests_total counter', `wibosim_http_requests_total ${metrics.httpRequests}`,
      '# TYPE wibosim_rss_bytes gauge', `wibosim_rss_bytes ${mem.rss}`,
      '# TYPE wibosim_heap_used_bytes gauge', `wibosim_heap_used_bytes ${mem.heapUsed}`,
      '# TYPE wibosim_heap_limit_bytes gauge', `wibosim_heap_limit_bytes ${heapLimit}`,
      ...(ctx.playerSearch ? ['# TYPE wibosim_player_search_total counter', ...Object.entries(ctx.playerSearch.stats).map(([k, v]) => `wibosim_player_search_total{kind="${k}"} ${v}`)] : []),
      '# TYPE wibosim_day gauge', `wibosim_day ${game.day}`,
      '# TYPE wibosim_index gauge', `wibosim_index ${game.index().value.toFixed(2)}`,
    ];
    res.type('text/plain; version=0.0.4').send(`${lines.join('\n')}\n`);
  });
}
