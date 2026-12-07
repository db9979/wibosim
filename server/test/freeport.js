// Freier TCP-Port für Tests, die einen eigenen Server-Prozess starten (nur Tests).
// Vorher wurde der Port zufällig aus einem festen Bereich gewürfelt (z. B. 20.000–22.000). Laufen mehrere Testdateien
// oder mehrere Testläufe gleichzeitig, kann derselbe Port zweimal fallen: Der zweite Server startet dann nicht, und der
// Test spricht unbemerkt mit dem Server eines anderen Tests. Hier vergibt das Betriebssystem den Port.
//   const PORT = await freePort();
import net from 'node:net';

export function freePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, host, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}
