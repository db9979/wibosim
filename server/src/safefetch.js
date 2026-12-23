// Weiterleitungen beim Abruf fremder Adressen (RSS-Feeds) selbst verfolgen: Ein fremder Server darf den Spielserver nicht
// auf eine Adresse im Heimnetz umleiten. Die eingetragene Adresse selbst wählt die Spielleitung, sie bleibt frei.
import net from 'node:net';
import { lookup } from 'node:dns/promises';

const MAX_HOPS = 5;
const priv = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) priv.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) priv.addSubnet(a, n, 'ipv6');

/** Adresse aus einem privaten, lokalen oder reservierten Netz (auch IPv4 in IPv6)? */
export function privateAddress(ip) {
  const v = net.isIP(ip);
  if (!v) return false;
  return priv.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

/** Zeigt dieser Rechnername ins eigene Netz? Unbekannte Namen: nein – der Abruf scheitert dann von selbst */
async function privateHost(host) {
  const h = host.replace(/^\[|\]$/g, '');
  if (net.isIP(h)) return privateAddress(h);
  if (/(^|\.)(localhost|local|lan|home|internal|intern|fritz\.box|home\.arpa)$/i.test(h)) return true;
  try { return (await lookup(h, { all: true })).some((x) => privateAddress(x.address)); } catch { return false; }
}

/** fetch mit eigener Weiterleitung: nur http(s), höchstens fünf Schritte, nie von außen ins private Netz */
export async function fetchPublic(url, opts = {}, { fetchFn = fetch } = {}) {
  let at = new URL(url);
  const own = at.host;
  for (let hop = 0; ; hop++) {
    const res = await fetchFn(at.href, { ...opts, redirect: 'manual' });
    const loc = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get('location') : null;
    if (!loc) return res;
    await res.body?.cancel?.().catch(() => {});
    if (hop >= MAX_HOPS) throw new Error('zu viele Weiterleitungen');
    let next;
    try { next = new URL(loc, at); } catch { throw new Error('ungültige Weiterleitung'); }
    if (next.protocol !== 'http:' && next.protocol !== 'https:') throw new Error('Weiterleitung auf eine nicht erlaubte Adresse');
    if (next.host !== own && await privateHost(next.hostname)) throw new Error('Weiterleitung ins private Netz abgelehnt');
    at = next;
  }
}
