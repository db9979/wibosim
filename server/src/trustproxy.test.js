// TRUST_PROXY: Auslegung des Werts (sicherer Standard, Liste, Hop-Zahl, ungültige Einträge) und dieselbe Adresse für
// REST (req.ip bei Express) und WebSocket (clientIp) – beide speisen Ratenbegrenzung, Login-Bremse und Mehrfachkonten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { parseTrustProxy, clientIp } from './server/security.js';

const appWith = (raw) => {
  const app = express();
  app.set('trust proxy', parseTrustProxy(raw).value);
  return app;
};
/** req.ip wie Express es für eine Anfrage vom Absender remote mit X-Forwarded-For xff berechnet */
function expressIp(app, remote, xff) {
  const req = Object.create(app.request);
  req.app = app;
  req.socket = { remoteAddress: remote };
  req.connection = req.socket;
  req.headers = xff ? { 'x-forwarded-for': xff } : {};
  return req.ip;
}

test('TRUST_PROXY: ohne Wert, „false“, „0“ → niemandem vertrauen (Absender zählt)', () => {
  for (const raw of [undefined, '', '  ', 'false', 'off', '0', 'FALSE']) {
    const r = parseTrustProxy(raw);
    assert.equal(r.value, false, String(raw));
    assert.deepEqual(r.warn, []);
    const app = appWith(raw);
    assert.equal(expressIp(app, '127.0.0.1', '203.0.113.9'), '127.0.0.1');
    assert.equal(clientIp(app.get('trust proxy fn'), '127.0.0.1', '203.0.113.9'), '127.0.0.1');
  }
});

test('TRUST_PROXY: loopback bzw. Adresse des Proxys → weitergeleitete Adresse, aber nur vom Proxy', () => {
  const app = appWith('loopback');
  assert.equal(expressIp(app, '127.0.0.1', '203.0.113.9'), '203.0.113.9');
  assert.equal(expressIp(app, '192.168.178.50', '203.0.113.9'), '192.168.178.50', 'direkter Absender im LAN: Kopf zählt nicht');
  // gefälschter linker Teil der Kette wird nicht übernommen
  assert.equal(expressIp(app, '127.0.0.1', '6.6.6.6, 203.0.113.9'), '203.0.113.9');

  const caddy = appWith('10.86.86.10');
  assert.equal(expressIp(caddy, '10.86.86.10', '198.51.100.4'), '198.51.100.4');
  assert.equal(expressIp(caddy, '10.86.86.11', '198.51.100.4'), '10.86.86.11');
  const net = appWith(' 10.86.86.0/28 , loopback ');
  assert.deepEqual(parseTrustProxy(' 10.86.86.0/28 , loopback ').value, ['10.86.86.0/28', 'loopback']);
  assert.equal(expressIp(net, '10.86.86.3', '198.51.100.4'), '198.51.100.4');
  assert.equal(expressIp(net, '::ffff:127.0.0.1', '198.51.100.4'), '198.51.100.4');
});

test('TRUST_PROXY: Hop-Zahl wirkt (mit Warnung), „true“ mit Warnung', () => {
  const one = parseTrustProxy('1');
  assert.equal(one.value, 1);
  assert.match(one.warn[0], /Hop-Zahl.*WIBOSIM_BIND=127\.0\.0\.1/);
  const app = appWith('1');
  assert.equal(expressIp(app, '172.18.0.5', '6.6.6.6, 203.0.113.9'), '203.0.113.9', 'eine Station vertraut');
  const two = appWith('2');
  assert.equal(expressIp(two, '172.18.0.5', '6.6.6.6, 10.0.0.2, 203.0.113.9'), '10.0.0.2', 'zwei Stationen vertraut');
  assert.equal(parseTrustProxy('true').value, true);
  assert.match(parseTrustProxy('true').warn[0], /vertraut jedem Absender/);
});

test('TRUST_PROXY: ungültige Einträge brechen den Start nicht ab, sondern werden gemeldet', () => {
  const r = parseTrustProxy('loopback, caddy-host, 10.0.0.0/99, 1.2.3');
  assert.deepEqual(r.value, ['loopback']);
  assert.match(r.warn[0], /„caddy-host“, „10\.0\.0\.0\/99“, „1\.2\.3“ ungültig/);
  assert.equal(parseTrustProxy('quatsch').value, false);
  assert.doesNotThrow(() => appWith('quatsch, auch quatsch'));
  assert.deepEqual(parseTrustProxy('fd00::1/64, 192.168.0.0/255.255.0.0').value, ['fd00::1/64', '192.168.0.0/255.255.0.0']);
});

test('TRUST_PROXY: WebSocket-Adresse gleich req.ip für dieselbe Anfrage', () => {
  const cases = [
    ['', '127.0.0.1', '203.0.113.9'], ['loopback', '127.0.0.1', '203.0.113.9'], ['loopback', '10.0.0.7', '203.0.113.9'],
    ['loopback', '127.0.0.1', '1.1.1.1, 127.0.0.1, 203.0.113.9'], ['1', '172.18.0.5', '9.9.9.9, 203.0.113.9'],
    ['2', '172.18.0.5', '9.9.9.9, 10.0.0.2, 203.0.113.9'], ['10.86.86.10', '10.86.86.10', ''], ['true', '10.0.0.1', '5.5.5.5, 6.6.6.6'],
  ];
  for (const [raw, remote, xff] of cases) {
    const app = appWith(raw);
    assert.equal(clientIp(app.get('trust proxy fn'), remote, xff), expressIp(app, remote, xff), `${raw} ${remote} ${xff}`);
  }
});
