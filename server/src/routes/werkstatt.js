// Text-Werkstatt der Offline-Texte (offtext/werkstatt.js): Admin-Routen unter /api/admin/werkstatt und die
// Bewertung von Texten ohne Sprachmodell durch Spieler (POST /api/texte/bewertung). Alle Eingaben sind begrenzt;
// die Regel-Syntax wird nur geparst (engine.js), nie als Code ausgeführt.
import { settings } from '../settings.js';
import { wrap } from '../server/security.js';

const ID_RE = /^[\p{L}\d_.]{1,60}$/u;
const str = (x, max) => String(x ?? '').slice(0, max);
const zweckOf = (x) => { const id = str(x, 80); if (!ID_RE.test(id)) throw new Error('Ungültiger Zweck'); return id; };

export function installWerkstatt(app, ctx) {
  const { game, store, admin, auth } = ctx;
  const W = () => { if (!game.offwerk) throw new Error('Werkstatt nicht bereit'); return game.offwerk; };
  const audit = (req, action, detail) => { try { store.audit(req.player.name, action, detail); } catch { /* Protokoll darf nie stören */ } };

  app.get('/api/admin/werkstatt', admin, wrap(() => W().overview()));
  app.get('/api/admin/werkstatt/zweck/:id', admin, wrap((req) => W().detail(zweckOf(req.params.id))));
  app.post('/api/admin/werkstatt/zweck/:id/vorschau', admin, wrap((req) => {
    const b = req.body ?? {};
    if (b.t != null && String(b.t).length > 600) throw new Error('Text zu lang (höchstens 600 Zeichen)');
    return W().preview(zweckOf(req.params.id), { n: Number(b.n) || 5, t: b.t == null ? null : str(b.t, 600), regel: str(b.regel ?? 'text', 40) });
  }));
  app.post('/api/admin/werkstatt/variante', admin, wrap((req) => {
    const b = req.body ?? {};
    if (String(b.t ?? '').length > 600) throw new Error('Text zu lang (höchstens 600 Zeichen)');
    const e = W().addVariant({ zweck: zweckOf(b.zweck), regel: str(b.regel ?? 'text', 40), t: str(b.t, 600), w: b.w }, req.player.name);
    audit(req, 'werkVariante', { zweck: e.z, regel: e.r });
    return { eigen: e, detail: W().detail(e.z) };
  }));
  app.delete('/api/admin/werkstatt/variante/:vid', admin, wrap((req) => {
    const e = W().removeVariant(str(req.params.vid, 40));
    audit(req, 'werkVarianteWeg', { zweck: e.z, regel: e.r });
    return { detail: W().detail(e.z) };
  }));
  app.post('/api/admin/werkstatt/kandidat/:kid', admin, wrap((req) => {
    const b = req.body ?? {};
    if (!['frei', 'weg'].includes(b.aktion)) throw new Error('Aktion muss „frei“ oder „weg“ sein');
    if (b.t != null && String(b.t).length > 600) throw new Error('Text zu lang (höchstens 600 Zeichen)');
    const r = W().decide(str(req.params.kid, 40), { aktion: b.aktion, regel: b.regel == null ? undefined : str(b.regel, 40), t: b.t == null ? undefined : str(b.t, 600) }, req.player.name);
    audit(req, b.aktion === 'frei' ? 'werkFreigabe' : 'werkVerworfen', { zweck: r.kand.z });
    return { ...r, detail: W().detail(r.kand.z) };
  }));
  app.post('/api/admin/werkstatt/aus', admin, wrap((req) => {
    const b = req.body ?? {};
    const r = W().setAus(str(b.key, 200), b.aus !== false);
    audit(req, 'werkAus', r);
    return r;
  }));
  app.post('/api/admin/werkstatt/bewertung', admin, wrap((req) => {
    const b = req.body ?? {};
    return W().vote({ pid: `admin:${req.player.id}`, text: str(b.text, 4000), gut: b.gut, admin: true });
  }));
  app.post('/api/admin/werkstatt/varianz', admin, wrap((req) => {
    const b = req.body ?? {};
    const ids = Array.isArray(b.zwecke) ? b.zwecke.slice(0, 400).map((x) => str(x, 80)) : null;
    const r = W().startVarianz({ ids, n: Number(b.beispiele) || 200 });
    audit(req, 'werkVarianz', { zwecke: r.gesamt });
    return r;
  }));
  app.get('/api/admin/werkstatt/auswertung', admin, wrap((req) => W().report(Number(req.query.tage) || 7)));
  app.get('/api/admin/werkstatt/export', admin, wrap((req) => { audit(req, 'werkExport', {}); return W().exportData(); }));
  app.post('/api/admin/werkstatt/import', admin, wrap((req) => {
    const b = req.body ?? {};
    const r = W().importData(b.daten, { ersetzen: b.ersetzen === true, von: req.player.name });
    audit(req, 'werkImport', { neu: r.neu, uebersprungen: r.uebersprungen, ersetzen: b.ersetzen === true });
    return { ...r, uebersicht: W().overview() };
  }));

  // Spieler: Daumen hoch/runter für Texte ohne Sprachmodell (Zeitung, Firmenmitteilungen, Coach, Hilfe-Chat, Berichte,
  // Politik …); abschaltbar
  app.post('/api/texte/bewertung', auth, wrap((req) => {
    if (settings.news.offRatePlayers === false) throw new Error('Bewertungen sind abgeschaltet');
    const b = req.body ?? {};
    const text = str(b.text, 4000);
    // id: Kennung des Textes (offId aus der Antwort des Servers); ohne sie wird der Text selbst gesucht
    const id = b.id == null ? null : str(b.id, 12);
    if (text.trim().length < 12 && !id) throw new Error('Text fehlt');
    const r = W().vote({ pid: req.player.id, text, id, gut: b.gut });
    return { ok: true, varianten: r.varianten };
  }));
}
