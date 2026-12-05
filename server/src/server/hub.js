// Verbindungen und Versand: alle offenen WebSocket-Verbindungen (clients), Zähler für /metrics und die Sendewege,
// die Spiel und Gateway gemeinsam nutzen (an einen Client, an einen Spieler, an alle).

/** Laufzeitzustand des Gateways: Verbindungen, Zähler und Sendefunktionen */
export function createHub() {
  /** @type {Map<import('ws').WebSocket, {playerId: string|null, symbol: string|null, spectate: string|null, bucket: number, last: number, alive: boolean, ip: string}>} */
  const clients = new Map();
  const metrics = { wsMessages: 0, wsRejected: 0, httpRequests: 0, tickMs: 0, ticks: 0, tickErrors: 0 };

  const sendRaw = (ws, str, essential = true) => {
    if (ws.readyState !== 1) return false;
    if (!essential && ws.bufferedAmount > 1_000_000) return false;  // langsamer Client: Marktdaten auslassen
    // Buffer: einmal kodierte Takt-Nachricht für alle Clients, als Textnachricht gesendet (spart je Client das Kodieren)
    if (typeof str === 'string') ws.send(str); else ws.send(str, { binary: false });
    return true;
  };
  const send = (ws, msg, essential = true) => sendRaw(ws, JSON.stringify(msg), essential);
  const broadcast = (msg) => { const s = JSON.stringify(msg); for (const ws of clients.keys()) sendRaw(ws, s); };
  const sendTo = (pid, msg) => {
    if (!pid) return;
    let s = null;
    for (const [ws, c] of clients) if (c.playerId === pid) sendRaw(ws, (s ??= JSON.stringify(msg)));
  };
  const isOnline = (pid) => { for (const c of clients.values()) if (c.playerId === pid) return true; return false; };
  const kick = (pid, text) => {
    for (const [ws, c] of clients) if (c.playerId === pid) { send(ws, { type: 'kicked', text }); c.playerId = null; ws.close(4001, 'kicked'); }
  };
  return { clients, metrics, sendRaw, send, broadcast, sendTo, isOnline, kick };
}
