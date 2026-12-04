#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Nachbildung der Mac-App Taby (MCP, Streamable HTTP) für Tests der WiBoSim-Taby-Brücke.

Verhält sich wie das Original in den Punkten, auf die es ankommt: lehnt jede Anfrage mit Origin-Header ab (403),
prüft das Bearer-Token (401), vergibt eine Mcp-Session-Id und antwortet auf tools/call als text/event-stream.
Alle empfangenen Werkzeug-Aufrufe landen in `calls` (und auf Wunsch zeilenweise als JSON in einer Datei);
GET /_calls (ohne Origin) liefert sie für Tests aus einem anderen Prozess.

    python3 mock_taby.py --port 43199 --token test-token [--log calls.jsonl]
"""
import argparse
import json
import secrets
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ANIMATIONS = [
    {'id': 'anim-confetti', 'name': 'Konfetti', 'description': 'Feier, Erfolg'},
    {'id': 'anim-sad', 'name': 'Traurig', 'description': 'Fehler, Verlust'},
    {'id': 'anim-trophy', 'name': 'Pokal', 'description': 'Sieg, Aufstieg'},
    {'id': 'anim-wave', 'name': 'Winken', 'description': 'Hallo'},
]


def schema(props, required=()):
    return {'type': 'object', 'properties': props, 'required': list(required)}


TOOLS = [
    {'name': 'reminders_create', 'description': 'Erinnerung anlegen', 'inputSchema': schema({
        'title': {'type': 'string'}, 'notes': {'type': 'string'}, 'due': {'type': 'string', 'format': 'date-time'}}, ['title'])},
    {'name': 'schedule_create', 'description': 'Termin anlegen', 'inputSchema': schema({'title': {'type': 'string'}, 'start': {'type': 'string'}})},
    {'name': 'notes_create', 'description': 'Notiz anlegen', 'inputSchema': schema({'title': {'type': 'string'}, 'body': {'type': 'string'}}, ['title', 'body'])},
    {'name': 'tasks_create', 'description': 'Aufgabe anlegen', 'inputSchema': schema({'title': {'type': 'string'}})},
    {'name': 'animations_list', 'description': 'Animationen auflisten', 'inputSchema': schema({})},
    {'name': 'animations_play', 'description': 'Animation abspielen', 'inputSchema': schema({'animation_id': {'type': 'string'}}, ['animation_id'])},
    {'name': 'device_status', 'description': 'Gerätestatus', 'inputSchema': schema({})},
    {'name': 'time_context', 'description': 'Zeit und Zeitzone', 'inputSchema': schema({})},
    {'name': 'agenda_query', 'description': 'Agenda lesen', 'inputSchema': schema({'days': {'type': 'integer'}})},
    # nicht freigegeben – die Brücke muss sie ausblenden und sperren
    {'name': 'reminders_delete', 'description': 'Erinnerung löschen', 'inputSchema': schema({'id': {'type': 'string'}})},
    {'name': 'focus_start', 'description': 'Fokus steuern', 'inputSchema': schema({})},
    {'name': 'apps_block', 'description': 'Apps blockieren', 'inputSchema': schema({})},
]


def tool_result(name, args):
    if name == 'animations_list':
        return {'content': [{'type': 'text', 'text': json.dumps({'animations': ANIMATIONS})}], 'structuredContent': {'animations': ANIMATIONS}}
    if name == 'device_status':
        st = {'connected': True, 'device': 'Taby (Testgerät)', 'battery': 87}
        return {'content': [{'type': 'text', 'text': json.dumps(st)}], 'structuredContent': st}
    if name == 'time_context':
        st = {'timezone': 'Europe/Berlin', 'now': '2026-12-04T10:00:00+01:00'}
        return {'content': [{'type': 'text', 'text': json.dumps(st)}], 'structuredContent': st}
    return {'content': [{'type': 'text', 'text': f'{name} ausgeführt'}]}


class MockState:
    def __init__(self, token, log=None, sse=True):
        self.token, self.log, self.sse = token, log, sse
        self.sessions = set()
        self.calls = []        # [{method, name, arguments, session, headers}]
        self.lock = threading.Lock()

    def record(self, entry):
        with self.lock:
            self.calls.append(entry)
            if self.log:
                with open(self.log, 'a', encoding='utf-8') as f:
                    f.write(json.dumps(entry, ensure_ascii=False) + '\n')


class MockHandler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    @property
    def st(self):
        return self.server.state

    def _json(self, status, obj, extra=None):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _sse(self, obj, extra=None):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        # erst eine Fortschritts-Benachrichtigung, dann die Antwort (data über zwei Zeilen verteilt)
        note = json.dumps({'jsonrpc': '2.0', 'method': 'notifications/progress', 'params': {'progress': 1}})
        self.wfile.write(f': ping\n\nevent: message\ndata: {note}\n\n'.encode())
        txt = json.dumps(obj, indent=1).split('\n')
        self.wfile.write(('event: message\n' + ''.join(f'data: {ln}\n' for ln in txt) + '\n').encode())
        self.wfile.flush()

    def _gate(self):
        if self.headers.get('Origin'):
            self._json(403, {'error': 'Origin nicht erlaubt'})
            return False
        if self.headers.get('Authorization') != f'Bearer {self.st.token}':
            self._json(401, {'error': 'unauthorized'})
            return False
        return True

    def do_GET(self):
        if self.path == '/_calls' and not self.headers.get('Origin'):
            with self.st.lock:
                self._json(200, {'calls': list(self.st.calls)})
            return
        if not self._gate():
            return
        self._json(405, {'error': 'GET nicht unterstützt'})

    def do_DELETE(self):
        if not self._gate():
            return
        self.st.sessions.discard(self.headers.get('Mcp-Session-Id'))
        self._json(200, {'ok': True})

    def do_POST(self):
        if not self._gate():
            return
        n = int(self.headers.get('Content-Length') or 0)
        msg = json.loads(self.rfile.read(n) or b'{}')
        method, rid = msg.get('method'), msg.get('id')
        sid = self.headers.get('Mcp-Session-Id')
        if method == 'initialize':
            new = secrets.token_hex(8)
            self.st.sessions.add(new)
            self.st.record({'method': method, 'session': new})
            self._json(200, {'jsonrpc': '2.0', 'id': rid, 'result': {
                'protocolVersion': '2025-06-18', 'capabilities': {'tools': {}},
                'serverInfo': {'name': 'Taby', 'version': '9.9-mock'}}}, {'Mcp-Session-Id': new})
            return
        if sid not in self.st.sessions:
            self._json(404, {'jsonrpc': '2.0', 'id': rid, 'error': {'code': -32000, 'message': 'Unbekannte Sitzung'}})
            return
        if method == 'notifications/initialized':
            self.st.record({'method': method, 'session': sid})
            self.send_response(202)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if method == 'ping':
            self._json(200, {'jsonrpc': '2.0', 'id': rid, 'result': {}})
            return
        if method == 'tools/list':
            res = {'jsonrpc': '2.0', 'id': rid, 'result': {'tools': TOOLS}}
            return self._sse(res) if self.st.sse else self._json(200, res)
        if method == 'tools/call':
            p = msg.get('params') or {}
            self.st.record({'method': method, 'name': p.get('name'), 'arguments': p.get('arguments'), 'session': sid})
            res = {'jsonrpc': '2.0', 'id': rid, 'result': tool_result(p.get('name'), p.get('arguments') or {})}
            return self._sse(res) if self.st.sse else self._json(200, res)
        self._json(200, {'jsonrpc': '2.0', 'id': rid, 'error': {'code': -32601, 'message': 'Methode unbekannt'}})


class MockTaby(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, port, token, log=None, sse=True):
        self.state = MockState(token, log, sse)
        super().__init__(('127.0.0.1', port), MockHandler)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=43127)
    ap.add_argument('--token', required=True)
    ap.add_argument('--log')
    ap.add_argument('--json', action='store_true', help='tools/* als JSON statt SSE beantworten')
    a = ap.parse_args()
    srv = MockTaby(a.port, a.token, a.log, sse=not a.json)
    print(f'Mock-Taby auf http://127.0.0.1:{srv.server_address[1]}/mcp', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
