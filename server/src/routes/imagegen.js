// Bildmodell (imagegen.js): Auslieferung der erzeugten Fotos, Admin-Bereich „Bildmodell“ und Takt des Nachholens (tick, jede Minute).
//
//   GET  /img/gen/<sha256>.jpg            Foto (fester Typ image/jpeg, nosniff, eigene CSP, lange zwischenspeicherbar; verworfen → 404)
//        ?g=klein                         kleine Fassung (800 × 450) der Firmenbilder; hat ein Foto keine, das Foto selbst
//   GET  /api/admin/imagegen              Status (Sicherung, Warteschlange, Budget, Zahlen, Firmensitze und Orte mit Foto) und Galerie der
//                                         letzten Bilder (?kind=news|zeitung|firmen|orte: nur diese Art)
//   GET  /api/personimg                   Porträtfotos erfundener Figuren: {persons: {<Kennung>: {ernst, freundlich?, besorgt?}}}
//   POST /api/admin/imagegen/test         Testbild aus neutraler Beschreibung → {ok, file, ms, error}
//   POST /api/admin/imagegen/:id          {op: reject|regen, reason}
//   GET  /api/sceneimg                    Fotos der Szenen der Bevölkerung {on, map: {Kennung: Datei}} (imagescene.js; Rundruf sceneImg)
//   GET  /api/motifimg                    Motivfotos {on, map: {<Kategorie>:<Motiv>: Datei}} (imagemotif.js; Rundruf motifImg)
//   GET  /api/firmimg[?sym=]              Firmenbilder {on, model, hq, map: {Kennung: Datei}, w: {Datei: Breite}, scenes?: {Motiv: [Kennungen]},
//                                         products?: {Produkt: {refs, label}}} (imagefirm.js; Rundruf firmSceneImg)
// Der API-Schlüssel des Bildmodells steht in keiner Antwort (Einstellungen maskiert, settings.js).
import { ImageGen, NIGHT_TICK } from '../imagegen.js';
import { settings } from '../settings.js';
import { wrap } from '../server/security.js';

export function installImageGen(app, ctx) {
  const { game, admin, hub, every } = ctx;
  const gen = ctx.imagegen = game.imagegen = new ImageGen({ game, cfg: () => settings.news, broadcast: hub.broadcast, tz: () => settings.game?.timezone });

  app.get('/img/gen/:file', (req, res) => {
    let data = null;
    try { data = gen.file(req.params.file, { small: req.query.g === 'klein' }); } catch (e) { console.warn('[bildmodell]', e.message); }
    if (!data) return res.status(404).set('Cache-Control', 'no-store').type('text/plain').send('Nicht gefunden');
    res.set({
      'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline; filename="bild.jpg"',
      'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin',
      // Inhalt hängt am Hash; nach dem Verwerfen kommt 404 (der Browser fällt dann aufs gezeichnete Bild zurück)
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    res.end(data);
  });
  // Porträtfotos (imageperson.js): Karte Kennung → {ernst, freundlich?, besorgt?}, nur vorhandene Fotos; ohne Anmeldung (nur Dateinamen)
  app.get('/api/personimg', (req, res) => {
    let persons = {};
    try { persons = gen.person.view(); } catch (e) { console.warn('[bildmodell]', e.message); }
    res.set('Cache-Control', 'no-cache').json({ persons });
  });
  app.get('/api/sceneimg', wrap(() => gen.scn.view()));
  app.get('/api/motifimg', wrap(() => gen.mot.view()));
  app.get('/api/firmimg', wrap((req) => gen.fsc.view(typeof req.query.sym === 'string' && /^[A-Za-z0-9.]{1,12}$/.test(req.query.sym) ? req.query.sym : null)));
  app.get('/api/admin/imagegen', admin, wrap((req) => gen.adminView(Number(req.query.limit) || 60, typeof req.query.kind === 'string' ? req.query.kind : null)));
  app.post('/api/admin/imagegen/test', admin, wrap(() => gen.test()));
  app.post('/api/admin/imagegen/backfill', admin, wrap(() => gen.backfill({ force: true })));   // Nachholen sofort (auch wenn es in den Einstellungen aus ist)
  app.post('/api/admin/imagegen/:id', admin, wrap((req) => gen.adminAct(req.player, req.params.id, String(req.body?.op ?? ''), String(req.body?.reason ?? ''))));

  // Nachholen: Meldungen, Zeitungsartikel, Firmensitze und Orte ohne Foto bekommen nach und nach eins, sobald das Bildmodell erreichbar ist
  // Nachholen alle 5 Minuten, im Nachtlauf (bildNachtVon bis bildNachtBis) jede Minute ohne Stundengrenze (imagegen.js tick)
  every(NIGHT_TICK, 'bildmodell-nachholen', () => { try { gen.tick(); } catch (e) { console.warn('[bildmodell]', e.message); } }).unref?.();
  every(3_600_000, 'bildmodell-pflege', () => { try { gen.cleanup(); } catch (e) { console.warn('[bildmodell]', e.message); } }).unref?.();
  return gen;
}
