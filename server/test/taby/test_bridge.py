# -*- coding: utf-8 -*-
"""Tests der WiBoSim-Taby-Brücke gegen eine Taby-Nachbildung (nur Standardbibliothek).

    python3 -m unittest discover -s server/test/taby -v
"""
import sys
sys.dont_write_bytecode = True  # kein __pycache__ neben der Brücke in public/tools
import http.client
import importlib.util
import io
import json
import os
import plistlib
import stat
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stderr
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from mock_taby import MockTaby  # noqa: E402

_spec = importlib.util.spec_from_file_location('taby_bridge', HERE.parent.parent / 'public' / 'tools' / 'taby-bridge.py')
tb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tb)

TOKEN = 'geheim-test-token-123'
ORIGIN = 'https://wibosim.metaluna9.i234.me'


def start(srv):
    t = threading.Thread(target=srv.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    t.start()
    return srv


class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.taby = start(MockTaby(0, TOKEN))
        self.make_bridge()

    def make_bridge(self, token=TOKEN, rate=30, taby_url=None):
        if getattr(self, 'srv', None):
            self.srv.shutdown()
            self.srv.server_close()
        url = taby_url or f'http://127.0.0.1:{self.taby.server_address[1]}/mcp'
        self.bridge = tb.Bridge(token, 'ABCD2345', list(tb.DEFAULT_ORIGINS), url, 0, rate, 5.0, quiet=True)
        self.srv = tb.BridgeServer(self.bridge)
        self.bridge.port = self.srv.server_address[1]
        start(self.srv)

    def tearDown(self):
        for s in (self.srv, self.taby):
            s.shutdown()
            s.server_close()

    def req(self, method, path, body=None, origin=ORIGIN, pair='abcd-2345', headers=None, host=None):
        c = http.client.HTTPConnection('127.0.0.1', self.bridge.port, timeout=10)
        h = {}
        if host is not None:
            c.putrequest(method, path, skip_host=True)
        if origin:
            h['Origin'] = origin
        if pair:
            h['X-Wibo-Pair'] = pair
        data = None
        if body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            h['Content-Type'] = 'application/json'
        h.update(headers or {})
        if host is not None:
            h['Host'] = host
            h['Content-Length'] = str(len(data or b''))
            for k, v in h.items():
                c.putheader(k, v)
            c.endheaders(data)
        else:
            c.request(method, path, body=data, headers=h)
        r = c.getresponse()
        raw = r.read()
        c.close()
        return r.status, dict((k.lower(), v) for k, v in r.getheaders()), (json.loads(raw) if raw else None)

    def rpc(self, method, params=None, rid=1, **kw):
        msg = {'jsonrpc': '2.0', 'method': method}
        if rid is not None:
            msg['id'] = rid
        if params is not None:
            msg['params'] = params
        return self.req('POST', '/mcp', msg, **kw)

    def session(self):
        st, h, body = self.rpc('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}})
        self.assertEqual(st, 200, body)
        sid = h.get('mcp-session-id')
        self.assertTrue(sid)
        st, _, _ = self.rpc('notifications/initialized', rid=None, headers={'Mcp-Session-Id': sid})
        self.assertEqual(st, 202)
        return sid

    # ---------------------------------------------------------------- Herkunft & Kopplung
    def test_ohne_origin_abgelehnt(self):
        st, _, body = self.rpc('ping', origin=None)
        self.assertEqual(st, 403)
        self.assertIn('Origin', body['error']['message'])

    def test_fremde_origin_abgelehnt(self):
        st, h, _ = self.rpc('ping', origin='https://boese.example')
        self.assertEqual(st, 403)
        self.assertNotIn('access-control-allow-origin', h)

    def test_falscher_host_abgelehnt(self):
        st, _, _ = self.rpc('ping', host='evil.example:43128')
        self.assertEqual(st, 403)

    def test_preflight(self):
        st, h, _ = self.req('OPTIONS', '/mcp', pair=None, headers={
            'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-wibo-pair',
            'Access-Control-Request-Private-Network': 'true'})
        self.assertEqual(st, 204)
        self.assertEqual(h['access-control-allow-origin'], ORIGIN)
        self.assertEqual(h['access-control-allow-private-network'], 'true')
        self.assertIn('X-Wibo-Pair', h['access-control-allow-headers'])
        self.assertIn('POST', h['access-control-allow-methods'])
        st, h, _ = self.req('OPTIONS', '/mcp', pair=None, origin='https://boese.example')
        self.assertEqual(st, 403)

    def test_zweite_standard_origin(self):
        st, _, _ = self.rpc('initialize', {'protocolVersion': '2025-06-18'}, origin='http://192.168.178.21:8080')
        self.assertEqual(st, 200)

    def test_kopplungscode_noetig(self):
        st, _, body = self.rpc('ping', pair=None)
        self.assertEqual(st, 401)
        self.assertIn('Kopplungscode', body['error']['message'])
        st, _, _ = self.rpc('ping', pair='FALSCH99')
        self.assertEqual(st, 401)
        self.assertEqual(self.taby.state.calls, [])

    # ---------------------------------------------------------------- Weiterleitung
    def test_initialize_ohne_origin_mit_token(self):
        sid = self.session()
        self.assertIn(sid, self.taby.state.sessions)   # Taby hat angenommen: also ohne Origin und mit Token

    def test_tools_list_gefiltert_aus_sse(self):
        sid = self.session()
        st, _, body = self.rpc('tools/list', {}, headers={'Mcp-Session-Id': sid})
        self.assertEqual(st, 200)
        names = {t['name'] for t in body['result']['tools']}
        self.assertEqual(names, set(tb.ALLOWED_TOOLS))
        self.assertNotIn('reminders_delete', names)

    def test_tools_call_erlaubt(self):
        sid = self.session()
        st, h, body = self.rpc('tools/call', {'name': 'reminders_create', 'arguments': {'title': 'Kursalarm NVLT 142,50 €'}}, rid=7,
                               headers={'Mcp-Session-Id': sid})
        self.assertEqual(st, 200)
        self.assertEqual(body['id'], 7)
        self.assertIn('reminders_create', body['result']['content'][0]['text'])
        self.assertIn('application/json', h['content-type'])
        call = [c for c in self.taby.state.calls if c['method'] == 'tools/call'][-1]
        self.assertEqual(call['name'], 'reminders_create')
        self.assertEqual(call['arguments']['title'], 'Kursalarm NVLT 142,50 €')

    def test_tools_call_json_antwort(self):
        self.taby.state.sse = False
        sid = self.session()
        st, _, body = self.rpc('tools/call', {'name': 'device_status', 'arguments': {}}, headers={'Mcp-Session-Id': sid})
        self.assertEqual(st, 200)
        self.assertTrue(body['result']['structuredContent']['connected'])

    def test_nicht_erlaubtes_werkzeug(self):
        sid = self.session()
        for name in ('reminders_delete', 'focus_start', 'apps_block', None, 42):
            st, _, body = self.rpc('tools/call', {'name': name, 'arguments': {}}, headers={'Mcp-Session-Id': sid})
            self.assertEqual(st, 403, name)
            self.assertEqual(body['error']['code'], tb.E_FORBIDDEN)
            self.assertIn('nicht freigegeben', body['error']['message'])
        self.assertFalse([c for c in self.taby.state.calls if c['method'] == 'tools/call'])

    def test_nicht_erlaubte_methode(self):
        for m in ('resources/list', 'prompts/get', 'tools/delete', 'sampling/createMessage'):
            st, _, body = self.rpc(m, {})
            self.assertEqual(st, 403, m)
            self.assertEqual(body['error']['code'], tb.E_METHOD)

    def test_ungueltige_anfragen(self):
        self.assertEqual(self.req('POST', '/mcp', b'{kein json')[0], 400)
        self.assertEqual(self.req('POST', '/mcp', [{'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}])[0], 400)
        self.assertEqual(self.req('POST', '/mcp', {'id': 1, 'method': 'ping'})[0], 400)
        self.assertEqual(self.req('POST', '/anderes', {'jsonrpc': '2.0', 'id': 1, 'method': 'ping'})[0], 404)
        st, _, _ = self.req('POST', '/mcp', b'x' * (tb.MAX_BODY + 1))
        self.assertEqual(st, 413)

    def test_rate_limit(self):
        self.make_bridge(rate=3)
        sid = self.session()
        codes = [self.rpc('tools/call', {'name': 'time_context', 'arguments': {}}, headers={'Mcp-Session-Id': sid})[0] for _ in range(4)]
        self.assertEqual(codes, [200, 200, 200, 429])

    def test_abgelaufene_sitzung(self):
        st, _, body = self.rpc('tools/call', {'name': 'time_context', 'arguments': {}}, headers={'Mcp-Session-Id': 'gibtsnicht'})
        self.assertEqual(st, 404)
        self.assertIn('Sitzung', body['error']['message'])

    # ---------------------------------------------------------------- Status & Fehler
    def test_status(self):
        st, _, body = self.req('GET', '/status')
        self.assertEqual(st, 200)
        self.assertTrue(body['taby']['connected'])
        self.assertEqual(body['taby']['version'], '9.9-mock')
        self.assertEqual(body['bridge'], tb.VERSION)
        self.assertEqual(self.req('GET', '/status', pair=None)[0], 401)

    def test_falsches_token(self):
        self.make_bridge(token='falsch')
        st, _, body = self.req('GET', '/status')
        self.assertEqual(st, 200)
        self.assertFalse(body['taby']['connected'])
        self.assertIn('Token', body['taby']['error'])
        st, _, body = self.rpc('initialize', {})
        self.assertEqual(st, 502)
        self.assertEqual(body['error']['code'], tb.E_AUTH)

    def test_taby_nicht_erreichbar(self):
        self.make_bridge(taby_url='http://127.0.0.1:9/mcp')
        st, _, body = self.rpc('initialize', {})
        self.assertEqual(st, 502)
        self.assertIn('nicht erreichbar', body['error']['message'])

    def test_token_nie_sichtbar(self):
        err = io.StringIO()
        self.bridge.quiet = False
        with redirect_stderr(err):
            sid = self.session()
            st, h, body = self.rpc('tools/call', {'name': 'time_context', 'arguments': {}}, headers={'Mcp-Session-Id': sid})
            st2, h2, body2 = self.req('GET', '/status')
        for blob in (err.getvalue(), json.dumps(body), json.dumps(h), json.dumps(body2), json.dumps(h2), repr(self.bridge)):
            self.assertNotIn(TOKEN, blob)


class HelperTest(unittest.TestCase):
    def test_parse_sse(self):
        lines = [b': kommentar\n', b'\n', b'event: message\n', b'data: {"jsonrpc":"2.0","method":"notifications/progress"}\n', b'\n',
                 b'data: {"jsonrpc":"2.0","id":2,\n', b'data: "result":{"x":1}}\n', b'\n',
                 b'data: {"jsonrpc":"2.0","id":3,"result":{"x":2}}\r\n', b'\r\n']
        self.assertEqual(tb.parse_sse(iter(lines), want_id=3)['result'], {'x': 2})
        self.assertEqual(tb.parse_sse(iter(lines))['result'], {'x': 1})
        self.assertEqual(tb.parse_sse(iter(lines), want_id=99)['id'], 3)   # Notlösung: letzte Antwort
        self.assertIsNone(tb.parse_sse(iter([b'data: kaputt\n', b'\n'])))
        self.assertEqual(tb.parse_sse(iter([b'data: {"jsonrpc":"2.0","id":1,"result":{}}']))['id'], 1)   # ohne Leerzeile am Ende

    def test_pair_datei(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'cfg'
            code, created = tb.load_pair(p)
            self.assertTrue(created)
            self.assertEqual(len(code), 8)
            self.assertTrue(all(c in tb.PAIR_ALPHABET for c in code))
            self.assertEqual(stat.S_IMODE(os.stat(p / 'pair').st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(os.stat(p).st_mode), 0o700)
            self.assertEqual(tb.load_pair(p), (code, False))
            code2, created2 = tb.load_pair(p, renew=True)
            self.assertTrue(created2)
            self.assertEqual(tb.load_pair(p)[0], code2)

    def test_normalize_pair(self):
        self.assertEqual(tb.normalize_pair(' abcd-2345 '), 'ABCD2345')
        self.assertEqual(tb.normalize_pair(None), '')

    def test_token_aus_umgebung(self):
        old = os.environ.get('TABY_TOKEN')
        os.environ['TABY_TOKEN'] = ' abc '
        try:
            self.assertEqual(tb.load_token()[0], 'abc')
        finally:
            if old is None:
                del os.environ['TABY_TOKEN']
            else:
                os.environ['TABY_TOKEN'] = old

    def test_rate_limit_fenster(self):
        t = [0.0]
        rl = tb.RateLimit(2, 60, clock=lambda: t[0])
        self.assertEqual([rl.allow(), rl.allow(), rl.allow()], [True, True, False])
        t[0] = 61
        self.assertTrue(rl.allow())

    def test_launchagent(self):
        xml = tb.launch_agent_plist('/Users/x/taby-bridge.py', '/usr/bin/python3', ['--quiet'])
        pl = plistlib.loads(xml.encode())
        self.assertEqual(pl['Label'], tb.LAUNCH_LABEL)
        self.assertEqual(pl['ProgramArguments'], ['/usr/bin/python3', '/Users/x/taby-bridge.py', '--quiet'])
        self.assertTrue(pl['RunAtLoad'])

    def test_origin_option(self):
        class A:
            allow_origin = ['http://127.0.0.1:18996/']
        os.environ['WIBOSIM_TABY_ORIGINS'] = 'http://localhost:8086'
        try:
            o = tb.origin_list(A)
        finally:
            del os.environ['WIBOSIM_TABY_ORIGINS']
        self.assertIn('http://127.0.0.1:18996', o)
        self.assertIn('http://localhost:8086', o)
        self.assertIn(tb.DEFAULT_ORIGINS[0], o)
        A.allow_origin = ['javascript:alert(1)']
        with self.assertRaises(SystemExit):
            tb.origin_list(A)

    def test_filter_tools(self):
        r = tb.filter_tools({'tools': [{'name': 'notes_create'}, {'name': 'focus_start'}, 'kaputt'], 'nextCursor': 'x'})
        self.assertEqual(r, {'tools': [{'name': 'notes_create'}]})


if __name__ == '__main__':
    unittest.main()
