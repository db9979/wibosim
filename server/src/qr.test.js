import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix, qrSvg, rsEncode, dataCodewords, formatBits, versionFor, penalty } from '../public/js/qr.js';

// Referenzmatrizen (Byte-Modus, Fehlerkorrektur M, feste Maske) aus einer unabhängigen Implementierung
// (QR-Code-Generator von Kazuhiko Arase); je Zeile ein Hex-Wert, höchstes Bit = linkes Modul.
const REFS = [
  {"text":"Hi","version":1,"mask":0,"rows":["1fcc7f","105441","17455d","174b5d","17535d","104241","1fd57f","400","154112","932af","bfaef","bfba","1e5ae4","1c46","1fc913","104c47","175555","174eaa","1756ed","104fba","1fd2ef"]},
  {"text":"http://192.168.178.21:8086/e/ABCD2345","version":3,"mask":5,"rows":["1fca917f","10584441","1755765d","17584e5d","174f825d","1040d541","1fd5557f","17a400","105a7dce","14a07b96","12db2430","172a6650","11cce6c1","a32e2d7","4f2e8c4","d0dc665","19646e84","1e161e5f","1f5be321","10986050","16cf2bf7","118718","1fc0e35c","1046a112","1740b7f1","17401f21","174a3a5a","10485275","1fdd200c"]},
  {"text":"https://wibosim.example.org/e/K7M2P9QX","version":4,"mask":2,"rows":["1fc48f27f","104df8441","1752bc35d","175571c5d","1757ac15d","1054f1841","1fd55557f","1564d00","17c16947c","13b417a6f","756358d4","1e9c51e5e","186906beb","1b1bf1427","12ed82fe2","1e3ad3efc","18778e3bd","1c15cf2ec","1869f9536","188a1c3bf","11fdb1c0a","13032c185","16e439486","162fe49e5","1340e85fa","1057917","1fc964b54","105040f1f","1755e69f9","175279f91","17568ac6c","1046d3ddc","1fd51b66e"]},
  {"text":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","version":5,"mask":6,"rows":["1fd250007f","1056b71c41","1750d6db5d","174adaaa5d","175992495d","10465c7141","1fd555557f","271c00","13fde92497","4155aaab2","19707db699","d271c71df","1964200042","f0af8e396","57136db2f","1a1e55554d","15e9424966","1cb1038e20","aff9fffbd","1913371c69","ec8c924d0","a926aaab2","4ed2db699","1ca35c71df","19c5800042","1a2148e396","1af626db2f","109b95554d","104f3249f7","1d238f10","1fdabffd5d","105b071f19","175c5527f0","17500ea9e3","174d8db739","10436c728f","1fdf4001e1"]},
  {"text":"WiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWiBoSimWi","version":6,"mask":3,"rows":["1fdc318777f","1055c8fd041","1749e70a65d","1753c67cb5d","17472e1f05d","10472bcc341","1fd5555557f","191a42c00","16e73e9d44b","d0c5d0d7b8","1aeb38f548a","1d92e63d592","c5572ec905","15bef875049","56bbcd0753","b902386359","64147caf8c","112ad9f2d2c","19d9298e568","634b152fde","1c5a454ceec","1ca2ad07730","846f43900a","1226170e231","b50627cb04","c122e1f041","94a9bcc333","5b897f413b","1a4fd4e0fa4","e2caaf6163","105b65438fc","399ad63fbf","cf73635ffe","1db743f1f","1fdc58fdd5e","105c74dd512","1745f4fc1fa","1756fe9f6b1","175b9319d23","104370e418a","1fd01e61fe2"]},
];

const toRows = (modules) => modules.map((row) => BigInt(`0b${row.map((b) => (b ? 1 : 0)).join('')}`).toString(16));

test('QR: Reed-Solomon und Datencodewörter wie im Beispiel der Norm (ISO/IEC 18004, „01234567“, 1-M)', () => {
  const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11];
  assert.deepEqual(rsEncode(data, 10), [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
  // Byte-Modus: Modus 0100, Länge 8 Bit, Daten, Terminator, Füllbytes EC/11
  assert.deepEqual(dataCodewords([0x48, 0x69], 1), [0x40, 0x24, 0x86, 0x90, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11]);
  // Formatinformation laut Tabelle der Norm (Fehlerkorrektur M, Masken 0, 5 und 7)
  assert.equal(formatBits(0), 0b101010000010010);
  assert.equal(formatBits(5), 0b100000011001110);
  assert.equal(formatBits(7), 0b100101010100000);
});

test('QR: Version nach Länge (Kapazität M: 14/26/42/62/84/106 Byte)', () => {
  assert.equal(versionFor(14), 1); assert.equal(versionFor(15), 2);
  assert.equal(versionFor(42), 3); assert.equal(versionFor(43), 4);
  assert.equal(versionFor(84), 5); assert.equal(versionFor(106), 6);
  assert.equal(versionFor(107), 0);
  assert.throws(() => qrMatrix('x'.repeat(107)), /zu lang/);
});

test('QR: Matrizen stimmen mit den Referenzen überein (Versionen 1, 3, 4, 5, 6)', () => {
  for (const r of REFS) {
    const q = qrMatrix(r.text, { version: r.version, mask: r.mask });
    assert.equal(q.size, r.version * 4 + 17);
    assert.deepEqual(toRows(q.modules), r.rows, `${r.text.slice(0, 20)} V${r.version} Maske ${r.mask}`);
  }
});

test('QR: automatische Maske hat die wenigsten Strafpunkte, SVG enthält Ruhezone', () => {
  const t = 'http://192.168.178.21:8086/e/ABCD2345';
  const auto = qrMatrix(t);
  assert.equal(auto.version, 3);
  for (let k = 0; k < 8; k++) assert.ok(penalty(auto.modules) <= penalty(qrMatrix(t, { mask: k }).modules));
  const svg = qrSvg(t, { label: 'Einladung' });
  assert.match(svg, /^<svg [^>]*viewBox="0 0 37 37"/);
  assert.match(svg, /aria-label="Einladung"/);
  // UTF-8 im Byte-Modus
  assert.equal(qrMatrix('Grüße').version, 1);
});
