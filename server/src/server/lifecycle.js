// Lebenszyklus des Servers: geordnetes Beenden (Spielstand sichern, Spieler vorwarnen) und Zeitgeber für Nebenaufgaben.

/** Zeitgeber, dessen Fehler nur protokolliert werden: ein Fehler in einer Nebenaufgabe darf den Server nicht beenden */
export const every = (ms, label, fn) => setInterval(() => { try { fn(); } catch (e) { console.error(`[${label}]`, e); } }, ms);

/**
 * Signale und Absturz-Handler anmelden. ctx wird erst beim Beenden gelesen: Leitstand (ops), Wache (watch) und
 * Statistik (dat) entstehen später beim Start – fehlen sie noch, wird der Schritt übersprungen.
 */
export function installShutdown(ctx) {
  let shuttingDown = false;
  function shutdown(code) {
    if (shuttingDown) return;
    shuttingDown = true;
    const { game, keys, store } = ctx;
    // Spieler vorwarnen: der Client zeigt „Server startet neu“ und verbindet sich danach selbst wieder (bei neuer Version: neu laden)
    try { game.broadcast({ type: 'restart', reason: code === 0 ? 'update' : 'error' }); } catch { /* egal */ }
    try { ctx.ops.saveNow(); } catch { /* Leitstand noch nicht angelegt */ }
    try { ctx.watch.flush(); } catch { /* Wache noch nicht angelegt */ }
    try { ctx.dat.flush(); } catch { /* Statistik noch nicht angelegt */ }
    try { keys.flush(); game.flush(true); store.close(); console.log('[state] gespeichert, beende.'); } catch (e) { console.error('[state] Speichern fehlgeschlagen', e); }
    // kurz warten, damit die Nachricht noch rausgeht (Spielstand ist bereits gespeichert)
    setTimeout(() => process.exit(code), 300);
  }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => shutdown(0));
  process.on('uncaughtException', (e) => { console.error('[fatal]', e); shutdown(1); });
  process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
  return shutdown;
}
