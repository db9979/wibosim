// Lebenszyklus des Servers: geordnetes Beenden (Spielstand sichern, Spieler vorwarnen) und Zeitgeber für Nebenaufgaben.

/** Laufende Zeitgeber der Nebenaufgaben: werden beim Beenden vor dem Schließen der Datenbank angehalten */
export const timers = new Set();
/** Zeitgeber vormerken (zum Anhalten beim Beenden); gibt ihn zurück */
export const track = (t) => { timers.add(t); return t; };

/** Zeitgeber, dessen Fehler nur protokolliert werden: ein Fehler in einer Nebenaufgabe darf den Server nicht beenden */
export const every = (ms, label, fn) => track(setInterval(() => { try { fn(); } catch (e) { console.error(`[${label}]`, e); } }, ms));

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
    try { ctx.devices?.flush(); } catch { /* Infomonitore noch nicht angelegt */ }
    // Takt und Zeitgeber anhalten: nach store.close() darf nichts mehr in die Datenbank schreiben
    try { ctx.net?.stop(); } catch { /* egal */ }
    for (const t of timers) clearInterval(t);
    timers.clear();
    for (const f of [ctx.news?.feed, ctx.energyFeed, ctx.updateCheck]) { try { f?.stop?.(); } catch { /* egal */ } }
    // verzögert gespeicherte Texte (Firmengeschichte, Porträt) jetzt schreiben – ihr Zeitgeber käme nach dem Schließen
    for (const sv of [game?.story?.saver, game?.portrait?.saver, game?.coach?.saver, game?.mwhy?.saver]) { try { sv?.saveNow(); } catch (e) { console.warn('[state]', e.message); } }
    try { keys.flush(); game.flush(true); store.close(); console.log('[state] gespeichert, beende.'); } catch (e) { console.error('[state] Speichern fehlgeschlagen', e); }
    // kurz warten, damit die Nachricht noch rausgeht (Spielstand ist bereits gespeichert)
    setTimeout(() => process.exit(code), 300);
  }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => shutdown(0));
  process.on('uncaughtException', (e) => { console.error('[fatal]', e); shutdown(1); });
  process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
  return shutdown;
}
