#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WiBoSim-Taby-Brücke

Kleiner lokaler Vermittler zwischen dem Browser-Spiel WiBoSim und der Mac-App „Taby“ (MCP-Server, Streamable HTTP).
Taby lehnt Anfragen mit Origin-Header ab – Browser schicken aber immer einen. Die Brücke nimmt die Anfragen des
Spiels auf 127.0.0.1 entgegen, prüft Herkunft (CORS), Kopplungscode und eine feste Erlaubnisliste von Taby-Werkzeugen
und leitet sie ohne Origin, aber mit dem Taby-Token weiter. Antworten (JSON oder text/event-stream) gehen als
schlichtes JSON an den Browser zurück.

Nur Python-Standardbibliothek. Start:    python3 taby-bridge.py
Hilfe zu allen Optionen:                 python3 taby-bridge.py --help

Das Token wird aus dem macOS-Schlüsselbund gelesen (Dienst „wibosim-taby“) oder aus der Umgebungsvariable TABY_TOKEN.
Ablegen im Schlüsselbund (fragt das Token verdeckt ab):
    security add-generic-password -U -s wibosim-taby -a taby -w
Die Brücke schreibt das Token nirgends hin, protokolliert es nicht und gibt es nie an den Browser weiter.
"""

import argparse
import hmac
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = '1.0.0'
DEFAULT_PORT = 43128
DEFAULT_TABY_URL = 'http://127.0.0.1:43127/mcp'
DEFAULT_ORIGINS = ('https://wibosim.metaluna9.i234.me', 'http://192.168.178.21:8080')
KEYCHAIN_SERVICE = 'wibosim-taby'
PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'   # ohne leicht verwechselbare Zeichen (0/O, 1/I)
PAIR_LEN = 8
PROTOCOL_VERSION = '2025-06-18'
MAX_BODY = 64 * 1024            # Anfrage vom Browser
MAX_UPSTREAM = 2 * 1024 * 1024  # Antwort von Taby
LOOPBACK_HOSTS = ('127.0.0.1', 'localhost', '::1')

# Das Spiel darf nur anlegen, abspielen und lesen – nie löschen, blockieren oder den Fokus steuern.
ALLOWED_TOOLS = frozenset({
    'reminders_create', 'schedule_create', 'notes_create', 'tasks_create',
    'animations_list', 'animations_play', 'device_status', 'time_context', 'agenda_query',
})
ALLOWED_METHODS = frozenset({'initialize', 'notifications/initialized', 'ping', 'tools/list', 'tools/call'})

# JSON-RPC-Fehlercodes der Brücke
E_PARSE, E_INVALID, E_METHOD, E_PARAMS = -32700, -32600, -32601, -32602
E_FORBIDDEN, E_RATE, E_UPSTREAM, E_AUTH = -32001, -32002, -32003, -32004


# ---------------------------------------------------------------------------------------------- Hilfsfunktionen
def normalize_pair(code):
    """Kopplungscode vergleichbar machen: Großbuchstaben, ohne Leer- und Trennzeichen."""
    return ''.join(ch for ch in str(code or '').upper() if ch.isalnum())


def new_pair_code():
    return ''.join(secrets.choice(PAIR_ALPHABET) for _ in range(PAIR_LEN))


def pretty_pair(code):
    return f'{code[:4]}-{code[4:]}' if len(code) == 8 else code


def load_pair(config_dir, renew=False):
    """Kopplungscode aus <config_dir>/pair lesen oder neu erzeugen (Datei mit Rechten 600, Ordner 700)."""
    d = Path(config_dir).expanduser()
    d.mkdir(parents=True, exist_ok=True)
    os.chmod(d, 0o700)
    f = d / 'pair'
    if not renew and f.exists():
        code = normalize_pair(f.read_text(encoding='utf-8'))
        if len(code) >= 6:
            os.chmod(f, 0o600)
            return code, False
    code = new_pair_code()
    fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as fh:
        fh.write(code + '\n')
    os.chmod(f, 0o600)
    return code, True


def load_token(service=KEYCHAIN_SERVICE):
    """Token aus TABY_TOKEN oder dem macOS-Schlüsselbund. Liefert (token, quelle) oder (None, None)."""
    t = os.environ.get('TABY_TOKEN', '').strip()
    if t:
        return t, 'Umgebungsvariable TABY_TOKEN'
    sec = '/usr/bin/security' if os.path.exists('/usr/bin/security') else shutil.which('security')
    if sec:
        try:
            r = subprocess.run([sec, 'find-generic-password', '-s', service, '-w'],
                               capture_output=True, text=True, timeout=15, check=False)
            if r.returncode == 0 and r.stdout.strip():
                return r.stdout.strip(), f'macOS-Schlüsselbund (Dienst „{service}“)'
        except (OSError, subprocess.SubprocessError):
            pass
    return None, None


def parse_sse(lines, want_id=None, limit=MAX_UPSTREAM):
    """text/event-stream → JSON-RPC-Antwort.

    `lines` liefert Byte-Zeilen. Gesucht wird die erste Nachricht mit result/error (und passender id, falls
    angegeben). Mehrzeilige data-Felder werden nach SSE-Regel mit Zeilenumbruch verbunden. Liefert das Objekt oder None.
    """
    data, seen, last = [], 0, None

    def flush():
        nonlocal data, last
        if not data:
            return None
        raw = '\n'.join(data)
        data = []
        try:
            obj = json.loads(raw)
        except ValueError:
            return None
        if isinstance(obj, dict) and ('result' in obj or 'error' in obj):
            if want_id is None or obj.get('id') == want_id:
                return obj
            last = obj
        return None

    for raw in lines:
        seen += len(raw)
        if seen > limit:
            break
        line = raw.decode('utf-8', 'replace').rstrip('\r\n') if isinstance(raw, bytes) else str(raw).rstrip('\r\n')
        if line == '':
            hit = flush()
            if hit is not None:
                return hit
            continue
        if line.startswith(':'):
            continue
        field, _, value = line.partition(':')
        if value.startswith(' '):
            value = value[1:]
        if field == 'data':
            data.append(value)
    hit = flush()
    return hit if hit is not None else last


def rpc_error(rid, code, message):
    return {'jsonrpc': '2.0', 'id': rid, 'error': {'code': code, 'message': message}}


def filter_tools(result):
    """tools/list-Ergebnis auf die Erlaubnisliste kürzen."""
    if isinstance(result, dict) and isinstance(result.get('tools'), list):
        result = dict(result)
        result['tools'] = [t for t in result['tools'] if isinstance(t, dict) and t.get('name') in ALLOWED_TOOLS]
        result.pop('nextCursor', None)
    return result


class RateLimit:
    """Gleitendes Fenster: höchstens `n` Ereignisse je `window` Sekunden."""

    def __init__(self, n, window=60.0, clock=time.monotonic):
        self.n, self.window, self.clock = n, window, clock
        self.hits = deque()
        self.lock = threading.Lock()

    def allow(self):
        with self.lock:
            now = self.clock()
            while self.hits and now - self.hits[0] >= self.window:
                self.hits.popleft()
            if len(self.hits) >= self.n:
                return False
            self.hits.append(now)
            return True


class UpstreamError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


# ---------------------------------------------------------------------------------------------- Brücke
class Bridge:
    def __init__(self, token, pair, origins, taby_url=DEFAULT_TABY_URL, port=DEFAULT_PORT, rate=30, timeout=15.0, quiet=False):
        if not token:
            raise ValueError('Kein Token')
        self._token = token
        self.pair = normalize_pair(pair)
        self.origins = frozenset(o.rstrip('/') for o in origins if o)
        self.taby_url = taby_url
        self.port = port
        self.timeout = timeout
        self.quiet = quiet
        self.calls = RateLimit(rate)            # tools/call
        self.requests = RateLimit(max(60, rate * 4))   # alle Anfragen
        self.pair_fail = RateLimit(10)          # Fehlversuche beim Kopplungscode
        # ohne Proxy: Taby läuft lokal; ein System-Proxy darf das Token nie sehen
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def __repr__(self):   # das Token taucht nie in Ausgaben auf
        return f'<Bridge port={self.port} taby={self.taby_url}>'

    # -------------------------------------------------------------- Taby
    def upstream(self, message, session_id=None, protocol=None):
        """JSON-RPC-Nachricht an Taby. Liefert (http_status, antwort_oder_None, session_id)."""
        body = json.dumps(message, ensure_ascii=False).encode('utf-8')
        headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json, text/event-stream',
            'Authorization': f'Bearer {self._token}',
            'User-Agent': f'wibosim-taby-bridge/{VERSION}',
        }
        if session_id:
            headers['Mcp-Session-Id'] = session_id
        headers['MCP-Protocol-Version'] = protocol or PROTOCOL_VERSION
        req = urllib.request.Request(self.taby_url, data=body, headers=headers, method='POST')
        want = message.get('id')
        try:
            resp = self.opener.open(req, timeout=self.timeout)
        except urllib.error.HTTPError as e:
            resp = e
        except socket.timeout:
            raise UpstreamError(504, E_UPSTREAM, 'Taby antwortet nicht rechtzeitig.')
        except urllib.error.URLError as e:
            if isinstance(getattr(e, 'reason', None), socket.timeout):
                raise UpstreamError(504, E_UPSTREAM, 'Taby antwortet nicht rechtzeitig.')
            raise UpstreamError(502, E_UPSTREAM, 'Taby ist nicht erreichbar – läuft die App auf diesem Mac?')
        except (ConnectionError, OSError):
            raise UpstreamError(502, E_UPSTREAM, 'Taby ist nicht erreichbar – läuft die App auf diesem Mac?')
        try:
            status = resp.status if hasattr(resp, 'status') else resp.code
            sid = resp.headers.get('Mcp-Session-Id')
            ctype = (resp.headers.get('Content-Type') or '').split(';')[0].strip().lower()
            if status == 401:
                raise UpstreamError(502, E_AUTH, 'Taby hat das Token abgelehnt. Bitte das Token im Schlüsselbund prüfen und die Brücke neu starten.')
            if status == 403:
                raise UpstreamError(502, E_AUTH, 'Taby hat die Anfrage abgelehnt (403).')
            obj = None
            if ctype == 'text/event-stream':
                deadline = time.monotonic() + self.timeout

                def lines():
                    while time.monotonic() < deadline:
                        ln = resp.readline(MAX_UPSTREAM)
                        if not ln:
                            return
                        yield ln
                obj = parse_sse(lines(), want_id=want)
            else:
                raw = resp.read(MAX_UPSTREAM + 1)
                if len(raw) > MAX_UPSTREAM:
                    raise UpstreamError(502, E_UPSTREAM, 'Antwort von Taby ist zu groß.')
                if raw.strip():
                    try:
                        obj = json.loads(raw.decode('utf-8'))
                    except ValueError:
                        obj = None
            if status == 404 and session_id:
                raise UpstreamError(404, E_UPSTREAM, 'Taby-Sitzung abgelaufen – bitte neu verbinden.')
            if status >= 400 and not (isinstance(obj, dict) and 'error' in obj):
                raise UpstreamError(502, E_UPSTREAM, f'Taby meldet einen Fehler (HTTP {status}).')
            if want is not None and obj is None and status < 400:
                raise UpstreamError(502, E_UPSTREAM, 'Taby hat keine verwertbare Antwort geschickt.')
            return status, obj, sid
        except (socket.timeout, TimeoutError):
            raise UpstreamError(504, E_UPSTREAM, 'Taby antwortet nicht rechtzeitig.')
        finally:
            try:
                resp.close()
            except Exception:   # noqa: BLE001 – Aufräumen darf nie stören
                pass

    def probe(self):
        """Verbindung zu Taby prüfen (eigene, kurzlebige Sitzung)."""
        msg = {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {
            'protocolVersion': PROTOCOL_VERSION, 'capabilities': {},
            'clientInfo': {'name': 'wibosim-taby-bridge', 'version': VERSION}}}
        try:
            _, obj, sid = self.upstream(msg)
        except UpstreamError as e:
            return {'connected': False, 'error': e.message}
        if not isinstance(obj, dict) or 'result' not in obj:
            err = (obj or {}).get('error', {}) if isinstance(obj, dict) else {}
            return {'connected': False, 'error': str(err.get('message') or 'Unerwartete Antwort von Taby.')[:200]}
        info = obj['result'].get('serverInfo') or {}
        if sid:   # Sitzung wieder freigeben (best effort)
            try:
                req = urllib.request.Request(self.taby_url, method='DELETE', headers={
                    'Authorization': f'Bearer {self._token}', 'Mcp-Session-Id': sid})
                self.opener.open(req, timeout=3).close()
            except Exception:   # noqa: BLE001
                pass
        return {'connected': True, 'name': str(info.get('name', 'Taby'))[:80], 'version': str(info.get('version', ''))[:40],
                'protocolVersion': str(obj['result'].get('protocolVersion', ''))[:20]}


# ---------------------------------------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = 'wibosim-taby-bridge'
    sys_version = ''
    timeout = 20   # gegen hängende Verbindungen

    @property
    def bridge(self):
        return self.server.bridge

    def log_message(self, fmt, *args):   # nur Methode, Pfad, Status – nie Kopfzeilen oder Inhalte
        if not self.bridge.quiet:
            sys.stderr.write(f'[{time.strftime("%H:%M:%S")}] {fmt % args}\n')

    # -------------------------------------------------------------- Antworten
    def _cors(self, origin):
        return {'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
                'Access-Control-Expose-Headers': 'Mcp-Session-Id'}

    def _send(self, status, obj=None, origin=None, extra=None):
        body = b'' if obj is None else json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}
        if obj is not None:
            headers['Content-Type'] = 'application/json; charset=utf-8'
        if origin:
            headers.update(self._cors(origin))
        headers.update(extra or {})
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if body and self.command != 'HEAD':
            self.wfile.write(body)

    def _fail(self, status, message, origin=None, rid=None, code=E_INVALID):
        self._send(status, rpc_error(rid, code, message), origin)

    # -------------------------------------------------------------- Prüfungen
    def _host_ok(self):
        host = (self.headers.get('Host') or '').strip().lower()
        p = self.bridge.port
        return host in (f'127.0.0.1:{p}', f'localhost:{p}', f'[::1]:{p}')

    def _origin(self):
        """Erlaubte Origin oder None (Antwort ist dann schon gesendet)."""
        if not self._host_ok():
            self._fail(403, 'Unerwarteter Host – die Brücke ist nur über 127.0.0.1 erreichbar.')
            return None
        origin = (self.headers.get('Origin') or '').strip().rstrip('/')
        if not origin:
            self._fail(403, 'Die Brücke nimmt nur Anfragen aus dem Browser-Spiel an (Origin fehlt).')
            return None
        if origin not in self.bridge.origins:
            self._fail(403, f'Diese Seite ({origin[:80]}) ist für die Brücke nicht freigegeben. Start mit --allow-origin {origin[:80]}')
            return None
        return origin

    def _paired(self, origin):
        given = normalize_pair(self.headers.get('X-Wibo-Pair'))
        if given and hmac.compare_digest(given.encode(), self.bridge.pair.encode()):
            return True
        if not self.bridge.pair_fail.allow():
            self._fail(429, 'Zu viele falsche Kopplungscodes – bitte eine Minute warten.', origin, code=E_RATE)
        else:
            self._fail(401, 'Kopplungscode fehlt oder ist falsch. Den Code zeigt die Brücke beim Start an.', origin, code=E_AUTH)
        return False

    # -------------------------------------------------------------- Methoden
    def do_OPTIONS(self):
        origin = self._origin()
        if not origin:
            return
        extra = {
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, X-Wibo-Pair, Mcp-Session-Id, MCP-Protocol-Version',
            'Access-Control-Max-Age': '600',
            # Chrome: Private/Local Network Access – öffentliche Seite → 127.0.0.1
            'Access-Control-Allow-Private-Network': 'true',
        }
        self._send(204, None, origin, extra)

    def do_GET(self):
        origin = self._origin()
        if not origin:
            return
        path = urllib.parse.urlsplit(self.path).path
        if path != '/status':
            self._fail(404, 'Unbekannter Pfad. Erlaubt: POST /mcp, GET /status.', origin)
            return
        if not self._paired(origin):
            return
        if not self.bridge.requests.allow():
            self._fail(429, 'Zu viele Anfragen – bitte kurz warten.', origin, code=E_RATE)
            return
        self._send(200, {'ok': True, 'bridge': VERSION, 'taby': self.bridge.probe(), 'tools': sorted(ALLOWED_TOOLS)}, origin)

    def do_POST(self):
        origin = self._origin()
        if not origin:
            return
        if urllib.parse.urlsplit(self.path).path != '/mcp':
            self._fail(404, 'Unbekannter Pfad. Erlaubt: POST /mcp, GET /status.', origin)
            return
        if not self._paired(origin):
            return
        if not self.bridge.requests.allow():
            self._fail(429, 'Zu viele Anfragen – bitte kurz warten.', origin, code=E_RATE)
            return
        try:
            n = int(self.headers.get('Content-Length') or '-1')
        except ValueError:
            n = -1
        if n < 0:
            self._fail(411, 'Content-Length fehlt.', origin)
            return
        if n > MAX_BODY:
            self._fail(413, f'Anfrage zu groß (höchstens {MAX_BODY // 1024} KB).', origin)
            self.close_connection = True
            return
        try:
            msg = json.loads(self.rfile.read(n).decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            self._fail(400, 'Ungültiges JSON.', origin, code=E_PARSE)
            return
        if isinstance(msg, list):
            self._fail(400, 'Sammelanfragen (Batch) werden nicht unterstützt.', origin)
            return
        if not isinstance(msg, dict) or msg.get('jsonrpc') != '2.0' or not isinstance(msg.get('method'), str):
            self._fail(400, 'Keine gültige JSON-RPC-2.0-Nachricht.', origin)
            return
        rid = msg.get('id')
        if rid is not None and not isinstance(rid, (str, int)):
            self._fail(400, 'Ungültige id.', origin)
            return
        method = msg['method']
        if method not in ALLOWED_METHODS:
            self._fail(403, f'Methode „{method[:60]}“ ist für WiBoSim nicht freigegeben.', origin, rid, E_METHOD)
            return
        params = msg.get('params')
        if params is not None and not isinstance(params, dict):
            self._fail(400, 'params muss ein Objekt sein.', origin, rid, E_PARAMS)
            return
        if method == 'tools/call':
            name = (params or {}).get('name')
            if not isinstance(name, str) or name not in ALLOWED_TOOLS:
                self._fail(403, f'Werkzeug „{str(name)[:60]}“ ist für WiBoSim nicht freigegeben.', origin, rid, E_FORBIDDEN)
                return
            if not isinstance((params or {}).get('arguments', {}), dict):
                self._fail(400, 'arguments muss ein Objekt sein.', origin, rid, E_PARAMS)
                return
            if not self.bridge.calls.allow():
                self._fail(429, 'Zu viele Taby-Aufrufe – höchstens %d pro Minute.' % self.bridge.calls.n, origin, rid, E_RATE)
                return
        # nur bekannte Felder weiterreichen
        out = {'jsonrpc': '2.0', 'method': method}
        if rid is not None:
            out['id'] = rid
        if params is not None:
            out['params'] = params
        sid = (self.headers.get('Mcp-Session-Id') or '').strip()
        if sid and (len(sid) > 200 or not all(33 <= ord(c) <= 126 for c in sid)):
            self._fail(400, 'Ungültige Sitzungs-ID.', origin, rid)
            return
        proto = (self.headers.get('MCP-Protocol-Version') or '').strip()[:20] or None
        try:
            status, obj, new_sid = self.bridge.upstream(out, sid or None, proto)
        except UpstreamError as e:
            self._fail(e.status, e.message, origin, rid, e.code)
            return
        extra = {'Mcp-Session-Id': new_sid} if new_sid else {}
        if rid is None:   # Benachrichtigung: keine JSON-RPC-Antwort
            self._send(202, {'ok': True}, origin, extra)
            return
        if method == 'tools/list' and isinstance(obj, dict) and 'result' in obj:
            obj = dict(obj)
            obj['result'] = filter_tools(obj['result'])
        self._send(200 if status < 400 else status, obj, origin, extra)


class BridgeServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, bridge):
        self.bridge = bridge
        super().__init__(('127.0.0.1', bridge.port), Handler)


# ---------------------------------------------------------------------------------------------- Kommandozeile
LAUNCH_LABEL = 'de.wibosim.taby-bridge'


def launch_agent_plist(script, python, args):
    def x(s):
        return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    prog = ''.join(f'\n    <string>{x(a)}</string>' for a in [python, script, *args])
    log = Path('~/Library/Logs/wibosim-taby-bridge.log').expanduser()
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LAUNCH_LABEL}</string>
  <key>ProgramArguments</key>
  <array>{prog}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>{x(log)}</string>
  <key>StandardErrorPath</key>
  <string>{x(log)}</string>
</dict>
</plist>
'''


def origin_list(args):
    out = list(DEFAULT_ORIGINS)
    env = os.environ.get('WIBOSIM_TABY_ORIGINS', '')
    for o in [*env.split(','), *(args.allow_origin or [])]:
        o = o.strip().rstrip('/')
        if not o:
            continue
        u = urllib.parse.urlsplit(o)
        if u.scheme not in ('http', 'https') or not u.netloc or u.path or u.query:
            raise SystemExit(f'Ungültige Origin „{o}“ – erwartet z. B. https://spiel.example.org')
        if o not in out:
            out.append(o)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description='WiBoSim-Taby-Brücke: verbindet das Browser-Spiel mit der Mac-App Taby (nur lokal).')
    ap.add_argument('--port', type=int, default=int(os.environ.get('WIBOSIM_TABY_PORT', DEFAULT_PORT)), help=f'Port auf 127.0.0.1 (Standard {DEFAULT_PORT})')
    ap.add_argument('--taby-url', default=os.environ.get('TABY_URL', DEFAULT_TABY_URL), help=f'MCP-Adresse von Taby (Standard {DEFAULT_TABY_URL})')
    ap.add_argument('--allow-origin', action='append', metavar='ORIGIN', help='weitere erlaubte Spiel-Adresse (mehrfach möglich; auch WIBOSIM_TABY_ORIGINS, kommagetrennt)')
    ap.add_argument('--config-dir', default=os.environ.get('WIBOSIM_TABY_DIR', '~/.config/wibosim-taby'), help='Ordner für den Kopplungscode')
    ap.add_argument('--new-pair', action='store_true', help='neuen Kopplungscode erzeugen (alte Kopplungen werden ungültig)')
    ap.add_argument('--show-pair', action='store_true', help='Kopplungscode anzeigen und beenden')
    ap.add_argument('--keychain-service', default=KEYCHAIN_SERVICE, help=f'Dienstname im Schlüsselbund (Standard {KEYCHAIN_SERVICE})')
    ap.add_argument('--rate', type=int, default=30, help='höchstens so viele Taby-Aufrufe pro Minute (Standard 30)')
    ap.add_argument('--timeout', type=float, default=15.0, help='Zeitlimit für Taby in Sekunden (Standard 15)')
    ap.add_argument('--print-launchagent', action='store_true', help='LaunchAgent-plist für den Autostart ausgeben (installiert nichts)')
    ap.add_argument('--quiet', action='store_true', help='keine Zugriffsprotokollzeilen')
    ap.add_argument('--version', action='version', version=f'WiBoSim-Taby-Brücke {VERSION}')
    args = ap.parse_args(argv)

    if args.print_launchagent:
        extra = []
        if args.port != DEFAULT_PORT:
            extra += ['--port', str(args.port)]
        for o in args.allow_origin or []:
            extra += ['--allow-origin', o]
        extra.append('--quiet')
        sys.stdout.write(launch_agent_plist(str(Path(__file__).resolve()), sys.executable, extra))
        return 0

    u = urllib.parse.urlsplit(args.taby_url)
    if u.scheme not in ('http', 'https') or u.hostname not in LOOPBACK_HOSTS:
        print('Die Taby-Adresse muss auf diesem Rechner liegen (127.0.0.1 oder localhost) – das Token verlässt den Mac nie.', file=sys.stderr)
        return 2
    if not (1 <= args.port <= 65535):
        print('Ungültiger Port.', file=sys.stderr)
        return 2
    origins = origin_list(args)
    pair, created = load_pair(args.config_dir, renew=args.new_pair)
    if args.show_pair:
        print(f'Kopplungscode: {pretty_pair(pair)}')
        return 0
    token, source = load_token(args.keychain_service)
    if not token:
        print('Kein Taby-Token gefunden.\n'
              'Bitte einmalig im Schlüsselbund ablegen (das Token wird verdeckt abgefragt):\n'
              f'    security add-generic-password -U -s {args.keychain_service} -a taby -w\n'
              'oder für einen Versuch: TABY_TOKEN=… python3 taby-bridge.py', file=sys.stderr)
        return 2
    bridge = Bridge(token, pair, origins, args.taby_url, args.port, args.rate, args.timeout, args.quiet)
    try:
        srv = BridgeServer(bridge)
    except OSError as e:
        print(f'Port {args.port} ist nicht frei ({e.strerror}). Läuft die Brücke schon? Sonst mit --port einen anderen wählen.', file=sys.stderr)
        return 1
    print(f'WiBoSim-Taby-Brücke {VERSION} läuft auf http://127.0.0.1:{args.port}')
    print(f'  Taby:            {args.taby_url}')
    print(f'  Token aus:       {source}')
    print(f'  Erlaubte Seiten: {", ".join(origins)}')
    print(f'  Kopplungscode:   {pretty_pair(pair)}{"  (neu erzeugt)" if created else ""}')
    print('  Im Spiel unter Profil & Einstellungen → Taby eintragen. Beenden mit Strg+C.')
    sys.stdout.flush()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nBrücke beendet.')
    finally:
        srv.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
