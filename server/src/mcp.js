// MCP-Schnittstelle (Model Context Protocol, Transport „Streamable HTTP“) für KI-Agenten: POST /mcp mit JSON-RPC 2.0,
// Antworten als application/json (kein SSE nötig, GET → 405), Sitzung über den Header Mcp-Session-Id, DELETE beendet sie.
// Schlank selbst umgesetzt (keine Abhängigkeit): initialize, notifications/initialized, ping, tools/list, tools/call.
//
// Zugang nur mit persönlichem Schlüssel (Authorization: Bearer wbs_…, apikeys.js) – normale Sitzungstokens gelten hier
// nicht. Gesperrte Spieler kommen nicht herein. Schutz: Rate-Limit je Schlüssel (Aufrufe und Orders je Minute), Größen-
// limit für den Body (index.js), Origin-Prüfung gegen DNS-Rebinding (fremde Browser-Origins nur, wenn freigegeben),
// keine Stacktraces in Antworten. Handeln nur über die Aktions-Pipeline des Spiels (run → index.js), siehe mcptools.js.
import { randomUUID } from 'node:crypto';
import { TOOLS, TOOL_MAP, checkArgs } from './mcptools.js';

/** unterstützte Protokollversionen, neueste zuerst */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SESSION_IDLE_MS = 60 * 60_000;
const SESSIONS_PER_KEY = 10;
const SESSIONS_MAX = 1000;
const REPLAY_KEEP = 100;
const MAX_BATCH = 20;
const MINUTE = 60_000;

const INSTRUCTIONS = 'WiBoSim ist ein Börsenspiel mit Spielgeld in der fiktiven Volkswirtschaft Wiborien (alle Unternehmen sind erfunden). '
  + 'Mit den Lesewerkzeugen erfährst du Marktlage, Kurse, Unternehmensdaten, Nachrichten, Termine und dein Depot. '
  + 'Handeln (place_order, cancel_order) geht nur mit einem Schlüssel „Lesen + Handeln“ und folgt exakt den Spielregeln: '
  + 'Handelszeiten mit Eröffnungs- und Schlussauktion, Limitspanne ±20 %, Gebühren, Margin für Leerverkäufe, Abgeltungsteuer und Börsenaufsicht. '
  + 'Spieler mit Handelsschlüssel tragen in der Rangliste das Kennzeichen „Agent“. Beträge in Euro, Prozentangaben als Prozentpunkte.';

const rpcError = (id, code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });
/** Fehlermeldung für den Agenten: nur deutsche Spielmeldungen (plain Error), nie interne Details oder Stacktraces */
function safeMessage(e) {
  if (e instanceof Error && e.constructor === Error && e.message) return e.message.slice(0, 500);
  console.error('[mcp]', e);
  return 'Interner Fehler – bitte später erneut versuchen';
}

export class McpServer {
  /**
   * @param {{ game: any, keys: import('./apikeys.js').ApiKeys, cfg: () => any, run: (p: any, name: string, m: any) => any,
   *   allowed: (pid: string) => boolean, audit: (actor: string, action: string, detail: any) => void, version: string, badKeys?: (v: any) => boolean, now?: () => number }} o
   */
  constructor({ game, keys, cfg, run, allowed, audit, version, badKeys = () => false, now = () => Date.now() }) {
    Object.assign(this, { game, keys, cfg, runAction: run, allowed, audit, version, badKeys, now });
    /** @type {Map<string, {id: string, keyId: string, pid: string, created: number, last: number, version: string, initialized: boolean, client: string, replies: Map<string, any>}>} */
    this.sessions = new Map();
    /** @type {Map<string, {calls: number[], orders: number[]}>} */
    this.hits = new Map();
  }

  // ------------------------------------------------------------------ HTTP
  /** Einstieg für alle Methoden auf /mcp */
  handle(req, res) {
    res.set('Cache-Control', 'no-store');
    const cfg = this.cfg();
    if (!cfg.mcpEnabled) return this.#fail(res, 404, -32000, 'Die MCP-Schnittstelle ist auf diesem Server abgeschaltet.');
    const origin = req.get('origin');
    if (origin !== undefined && !this.originAllowed(origin)) return this.#fail(res, 403, -32000, 'Herkunft (Origin) nicht erlaubt. Browser-Zugriffe auf /mcp muss die Spielleitung freigeben.');
    if (origin) this.#cors(res, origin);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method === 'GET') { res.set('Allow', 'POST, DELETE, OPTIONS'); return this.#fail(res, 405, -32000, 'Kein Ereignisstrom: Anfragen bitte per POST senden.'); }
    if (req.method !== 'POST' && req.method !== 'DELETE') { res.set('Allow', 'POST, DELETE, OPTIONS'); return this.#fail(res, 405, -32000, 'Methode nicht erlaubt'); }
    const auth = this.#auth(req, res);
    if (!auth) return;
    if (req.method === 'DELETE') return this.#delete(req, res, auth);
    return this.#post(req, res, auth, cfg);
  }

  /** fremde Origins nur, wenn in den Einstellungen freigegeben (Schutz gegen DNS-Rebinding und fremde Webseiten) */
  originAllowed(origin) {
    let o;
    try { o = new URL(origin).origin; } catch { return false; }
    if (o === 'null') return false;
    return (this.cfg().mcpOrigins ?? []).some((x) => { try { return new URL(x).origin === o; } catch { return false; } });
  }

  #cors(res, origin) {
    res.set({
      'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Expose-Headers': 'Mcp-Session-Id',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
      'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS', 'Access-Control-Max-Age': '600',
    });
  }

  #fail(res, status, code, message, id = null) { return res.status(status).json(rpcError(id, code, message)); }

  /** Bearer-Schlüssel prüfen → {key, p} oder Antwort 401/403 */
  #auth(req, res) {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(req.get('authorization') ?? '');
    const key = m ? this.keys.verify(m[1]) : null;
    const p = key && this.game.players.get(key.player);
    if (!key || !p) {
      res.set('WWW-Authenticate', 'Bearer realm="WiBoSim MCP", error="invalid_token"');
      return void this.#fail(res, 401, -32001, 'Ungültiger oder widerrufener Schlüssel. Einen Zugangsschlüssel (wbs_…) erzeugst du im Spiel unter Profil & Einstellungen → KI-Agenten (MCP).');
    }
    if (p.banned) return void this.#fail(res, 403, -32001, 'Dieses Konto ist gesperrt.');
    return { key, p };
  }

  /** gleitendes Fenster je Schlüssel; true = erlaubt (und gezählt) */
  #take(keyId, kind, max) {
    const now = this.now();
    const h = this.hits.get(keyId) ?? this.hits.set(keyId, { calls: [], orders: [] }).get(keyId);
    h[kind] = h[kind].filter((t) => now - t < MINUTE);
    if (h[kind].length >= max) return false;
    h[kind].push(now);
    return true;
  }

  #delete(req, res, { key }) {
    const sid = req.get('mcp-session-id');
    const s = sid && this.sessions.get(sid);
    if (!s || s.keyId !== key.id) return this.#fail(res, 404, -32000, 'Sitzung unbekannt oder bereits beendet');
    this.sessions.delete(sid);
    return res.status(204).end();
  }

  #post(req, res, { key, p }, cfg) {
    const body = req.body;
    if (body === undefined || body === null || typeof body !== 'object') return this.#fail(res, 400, -32700, 'Ungültiges JSON (Content-Type: application/json erwartet)');
    if (this.badKeys(body)) return this.#fail(res, 400, -32600, 'Ungültige Anfrage');
    const batch = Array.isArray(body);
    const msgs = batch ? body : [body];
    if (!msgs.length || msgs.length > MAX_BATCH) return this.#fail(res, 400, -32600, `Ungültige Anfrage (1–${MAX_BATCH} Nachrichten)`);
    // Rate-Limit je Schlüssel: jede JSON-RPC-Anfrage zählt
    const requests = msgs.filter((m) => m && typeof m === 'object' && typeof m.method === 'string' && m.id !== undefined).length;
    for (let i = 0; i < requests; i++) {
      if (!this.#take(key.id, 'calls', cfg.mcpRateLimit)) {
        res.set('Retry-After', '60');
        return this.#fail(res, 429, -32002, `Zu viele Aufrufe: höchstens ${cfg.mcpRateLimit} pro Minute je Schlüssel – bitte kurz warten.`, batch ? null : body.id);
      }
    }
    const init = msgs.find((m) => m?.method === 'initialize');
    let session = null, created = false;
    if (init) {
      if (msgs.length > 1) return this.#fail(res, 400, -32600, 'initialize darf nicht mit anderen Nachrichten gebündelt werden');
      session = this.#newSession(key, p, init.params ?? {});
      created = true;
    } else {
      const sid = req.get('mcp-session-id');
      if (!sid) return this.#fail(res, 400, -32000, 'Header Mcp-Session-Id fehlt – bitte zuerst initialize senden');
      session = this.sessions.get(sid);
      if (!session || session.keyId !== key.id || session.pid !== p.id) return this.#fail(res, 404, -32001, 'Sitzung unbekannt oder abgelaufen – bitte neu initialisieren');
      const pv = req.get('mcp-protocol-version');
      if (pv && !PROTOCOL_VERSIONS.includes(pv)) return this.#fail(res, 400, -32000, `Nicht unterstützte Protokollversion ${String(pv).slice(0, 20)} (unterstützt: ${PROTOCOL_VERSIONS.join(', ')})`);
      session.last = this.now();
    }
    const ctx = { key, p, session, cfg };
    const out = [];
    for (const m of msgs) { const r = this.#message(m, ctx); if (r) out.push(r); }
    if (created) res.set('Mcp-Session-Id', session.id);
    if (!out.length) return res.status(202).end();
    return res.status(200).json(batch ? out : out[0]);
  }

  #newSession(key, p, params) {
    const now = this.now();
    const mine = [...this.sessions.values()].filter((s) => s.keyId === key.id).sort((a, b) => a.last - b.last);
    while (mine.length >= SESSIONS_PER_KEY) this.sessions.delete(mine.shift().id);
    if (this.sessions.size >= SESSIONS_MAX) this.sessions.delete([...this.sessions.values()].sort((a, b) => a.last - b.last)[0].id);
    const want = String(params.protocolVersion ?? '');
    const client = params.clientInfo && typeof params.clientInfo === 'object' ? String(params.clientInfo.name ?? '').slice(0, 60) : '';
    const s = { id: randomUUID(), keyId: key.id, pid: p.id, created: now, last: now, version: PROTOCOL_VERSIONS.includes(want) ? want : PROTOCOL_VERSIONS[0], initialized: false, client, replies: new Map() };
    this.sessions.set(s.id, s);
    return s;
  }

  // ------------------------------------------------------------------ JSON-RPC
  #message(m, ctx) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return rpcError(null, -32600, 'Ungültige Anfrage');
    const hasId = m.id !== undefined;
    if (m.jsonrpc !== '2.0') return hasId ? rpcError(m.id, -32600, 'jsonrpc muss "2.0" sein') : null;
    if (typeof m.method !== 'string') return null;   // Antwort des Clients auf eine Server-Anfrage – gibt es hier nicht
    if (!hasId) {                                      // Benachrichtigung: keine Antwort
      if (m.method === 'notifications/initialized') ctx.session.initialized = true;
      return null;
    }
    if (!(typeof m.id === 'string' || (typeof m.id === 'number' && Number.isFinite(m.id)))) return rpcError(null, -32600, 'Ungültige id');
    const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result });
    try {
      switch (m.method) {
        case 'initialize':
          return ok({
            protocolVersion: ctx.session.version,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'wibosim', title: 'WiBoSim', version: this.version },
            instructions: INSTRUCTIONS,
          });
        case 'ping': return ok({});
        case 'tools/list': return ok({ tools: this.#visibleTools(ctx).map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })) });
        case 'tools/call': return this.#call(m, ctx, ok);
        default: return rpcError(m.id, -32601, `Methode nicht unterstützt: ${String(m.method).slice(0, 60)}`);
      }
    } catch (e) {
      return rpcError(m.id, -32603, safeMessage(e));
    }
  }

  /** Handelswerkzeuge nur, wenn Schlüssel und Server es erlauben */
  #visibleTools({ key, cfg }) { return TOOLS.filter((t) => !t.trade || (key.scope === 'trade' && cfg.mcpTrade)); }

  #call(m, ctx, ok) {
    const { key, p, session, cfg } = ctx;
    const params = m.params && typeof m.params === 'object' ? m.params : {};
    const tool = typeof params.name === 'string' ? TOOL_MAP.get(params.name) : null;
    if (!tool) return rpcError(m.id, -32602, `Unbekanntes Werkzeug: ${String(params.name ?? '').slice(0, 60)}`);
    const fail = (text, data) => ok({ content: [{ type: 'text', text }], isError: true, ...(data ? { structuredContent: data } : {}) });
    const args = params.arguments ?? {};
    const bad = checkArgs(tool.inputSchema, args);
    if (bad) return fail(`Ungültige Eingabe: ${bad}.`);
    if (tool.trade) {
      if (!cfg.mcpTrade) return fail('Handeln über MCP ist auf diesem Server von der Spielleitung abgeschaltet. Lesen geht weiterhin.');
      if (key.scope !== 'trade') return fail('Dieser Schlüssel darf nur lesen. Für Orders im Profil einen Schlüssel mit „Lesen + Handeln“ erzeugen.');
      // dieselbe Anfrage (gleiche JSON-RPC-id in derselben Sitzung) nicht doppelt ausführen – wie die reqId im WebSocket
      const replayKey = `${tool.name}|${typeof m.id}:${m.id}`;
      if (session.replies.has(replayKey)) return { ...session.replies.get(replayKey), id: m.id };
      if (!this.#take(key.id, 'orders', cfg.mcpOrderLimit)) return fail(`Zu viele Orders: höchstens ${cfg.mcpOrderLimit} Orders und Streichungen pro Minute je Schlüssel.`);
      const res = this.#run(tool, args, ctx, ok, fail);
      session.replies.set(replayKey, res);
      if (session.replies.size > REPLAY_KEEP) session.replies.delete(session.replies.keys().next().value);
      return res;
    }
    return this.#run(tool, args, ctx, ok, fail);
  }

  #run(tool, args, { key, p, cfg }, ok, fail) {
    if (!this.allowed(p.id)) return fail('Zu viele Anfragen für dieses Konto – bitte langsamer.');
    const season = this.game.season?.n ?? null;
    this.keys.touch(key, { order: !!tool.trade, season });
    const run = (name, msg) => this.runAction(p, name, msg);
    try {
      const r = tool.run({ game: this.game, p, key, cfg, run }, args);
      if (tool.trade) {
        p.mcpSeason = season;
        this.game.markDirty(p);
        this.audit(p.name, tool.name === 'place_order' ? 'mcpOrder' : 'mcpCancel', { key: key.name, ok: true, ...auditArgs(args), ...(r.data?.order ? { id: r.data.order.id, status: r.data.order.status } : {}) });
      }
      return ok({ content: [{ type: 'text', text: r.text }], ...(r.data ? { structuredContent: r.data } : {}), isError: false });
    } catch (e) {
      const msg = safeMessage(e);
      if (tool.trade) this.audit(p.name, tool.name === 'place_order' ? 'mcpOrder' : 'mcpCancel', { key: key.name, ok: false, ...auditArgs(args), error: msg.slice(0, 200) });
      if (e?.needAck) return fail(`${msg}\nZum Bestätigen dieselbe Order mit ack: true erneut senden.`, { error: msg, needAck: e.needAck });
      return fail(`Abgelehnt: ${msg}`, { error: msg });
    }
  }

  // ------------------------------------------------------------------ Verwaltung
  /** Sitzungen eines widerrufenen Schlüssels beenden */
  endKey(keyId) {
    for (const [id, s] of this.sessions) if (s.keyId === keyId) this.sessions.delete(id);
    this.hits.delete(keyId);
  }
  /** Sitzungen eines Spielers beenden (Sperre) */
  endPlayer(pid) { for (const [id, s] of this.sessions) if (s.pid === pid) this.sessions.delete(id); }
  sessionCount(keyId) { let n = 0; for (const s of this.sessions.values()) if (s.keyId === keyId) n++; return n; }
  cleanup() {
    const now = this.now();
    for (const [id, s] of this.sessions) if (now - s.last > SESSION_IDLE_MS) this.sessions.delete(id);
    for (const [k, h] of this.hits) if (!h.calls.some((t) => now - t < MINUTE) && !h.orders.some((t) => now - t < MINUTE)) this.hits.delete(k);
  }
}

/** kompakte, unkritische Angaben einer Order fürs Protokoll */
function auditArgs(a) {
  const out = {};
  for (const k of ['symbol', 'side', 'type', 'qty', 'limit', 'trigger', 'account', 'venue', 'order_id']) if (a[k] !== undefined) out[k] = typeof a[k] === 'string' ? a[k].slice(0, 40) : a[k];
  return out;
}
