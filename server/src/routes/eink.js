// E-Ink-Infomonitor (eink/devices.js): Geräte-API, Spieler-API, Admin und Firmware für den Web-Flasher.
//
// Gerät (ohne Sitzung; Lese-Schlüssel „wbd_…“ als Bearer, gilt NUR für /api/device/*):
//   POST /api/device/pair/start    {model, fw} → {id, secret, code, expiresIn, poll}     (gedrosselt je Adresse)
//   POST /api/device/pair/poll     {id, secret} → {status: waiting|paired|expired|…, key?}
//   POST /api/device/pair/screen   {id, secret, fmt, rot} → Einrichtungsbild mit Code
//   GET  /api/device/frame?page=&fmt=planes|bw|gray2|png&rot=cw|ccw|none
//        Kopf: If-None-Match, X-Battery (%), X-RSSI (dBm), X-Firmware,
//              X-Wake (ab Firmware 1.2.0: "timer" = von selbst aufgewacht, "button" = Taste/Einschaltknopf/Start; fehlt bei älterer),
//              X-Prefetch: 1 (ab 1.2.0: Seite nur für den Flash-Zwischenspeicher, nicht angezeigt)
//        → Antwort: Bild bzw. 304, ETag, X-Refresh (Sekunden), X-Page, X-Pages, X-Page-Id ("nacht" = Nachtbild),
//        X-Home (Sekunden bis zurück zu Seite 1, 0 = nie), X-Orient (Bits: 1 Spalten, 2 Zeilen umkehren, 4 Farben umkehren),
//        X-Rest (nur in der Nachtruhe: Sekunden bis zu ihrem Ende = X-Refresh; Firmware ab 1.2.0 springt dann nicht vorher zu
//        Seite 1 zurück), X-Page-Set (Kennung der Seitenauswahl samt Reihenfolge; ändert sie sich, verwirft die Firmware ab
//        1.2.0 ihren Seiten-Zwischenspeicher), X-Firmware-Target. Ältere Firmware ignoriert unbekannte Kopfzeilen.
//        Keep-Alive: Die Firmware ab 1.2.0 holt alle Seiten eines Durchgangs über eine Verbindung (Node: 5 s Leerlauf).
//        Ab Firmware 1.3.0 zusätzlich: Kopf X-Diag (Kennwerte), X-Keys (Tastendrücke mit Spannungen), X-Rollback (Version,
//        von der das Gerät zurückgefallen ist) → Antwort X-Config (Geräte-Einstellungen) und X-Note (Meldung im Band)
//        Ab Firmware 1.3.2 zusätzlich: Kopf X-Acts (was aus jedem Tastendruck wurde, devices.js parseActs); X-Refresh je Seite
//        und am Netzteil (pageSecs); Zustandsfeld „Schläft · Einschaltknopf“ in der Fußzeile (pages.js SLEEP_FIELD)
//   GET  /api/device/frames?fmt=bw|planes|gray2&rot=…&skip=N   Sammelabruf (ab Firmware 1.3.2): alle sichtbaren Seiten außer
//        skip in einer Antwort, je Seite bedingt. Kopf X-Have: „2="etag",3="etag"“ (ETags der Kopien im Gerät).
//        Antwort 200 application/octet-stream, je Seite eine Zeile „<seite> <200|304> <länge> <etag> <seiten-id>\n“ und
//        danach <länge> Byte Bild (bei 304: 0); Kopf X-Pages, X-Page-Set, X-Parts. Gilt wie X-Prefetch nicht als angezeigt.
//        Ältere Server antworten 404 – die Firmware holt die Seiten dann wie bisher einzeln.
//        Ab Firmware 1.4.0 zusätzlich (nur für Geräte, die sich mit X-Firmware ≥ 1.4.0 melden; ältere sehen nichts davon):
//        Abfrage sub=k (Unterseite k, 0 = Übersicht) → X-Sub, X-Subs (Anzahl der Unterseiten dieser Seite), X-Fav (Seite der
//        Schnellwahl), X-Home-Page (Seite für „zurück nach …“, Tageszeit-Profil), X-Jump (p = Profil, e = Ereignis: Server hat
//        eine andere Seite geschickt), X-Wifi (offene WLAN-Aufträge → GET /api/device/wifi). Kopf X-Nets: gespeicherte SSIDs.
//        Sammelabruf mit subs=1: Zeilen „<seite> … <seiten-id> <unterseiten>“ und „<seite>.<k> …“ für Unterseiten; X-Have
//        auch mit „P.k="etag"“.
//        Ab Firmware 1.5.0 (oder Kopf X-Cap: act): Antwort X-Act „nonce/n/p/e“ – Aktionen dieser Seite je Taste (n = „Weiter“
//        1 s, p = „Zurück“ 1 s, e = „Zurück“ 3 s; „-“ = keine), eink/actions.js. Sammelabruf mit acts=1: je Zeile zusätzlich
//        „<unterseiten> <act>“ („-“ = keine). Ältere Firmware bekommt weder Kopfzeile noch Tastenhinweise im Bild.
//        Ab Firmware 1.6.0 (Kopf X-Cap mit rle, delta, clk; eink/codec.js): Format bw gepackt (X-Enc: rle) oder als Differenz
//        zur Kopie aus If-None-Match (X-Enc: delta, X-Base: ETag der Basis), X-Img-Crc = CRC-32 der entpackten Ebene; Uhr-Felder
//        X-Field „k:x:y:w:h:s:f:t+…“ („-“ = keine) und X-Now (Sekunden seit 1970). Sammelabruf mit z=1: je Zeile dazu
//        „<enc> <crc> <field>“ („-“ = keine; Basis einer Differenz ist die Kopie aus X-Have). Ohne diese Kennungen wie bisher.
//   GET  /api/device/bundle?page=&sub=&subs=1&acts=1&z=1&fmt=bw&rot=…   Abruf mit Bild (ab Firmware 1.7.0, X-Cap „bundle“):
//        angezeigte Seite und übrige Seiten in EINER Antwort. Kopf wie /frame (If-None-Match, X-Battery, X-Diag, …) und X-Have
//        wie /frames. Antwort 200 mit allen Kopfzeilen von /frame (ETag, X-Refresh, X-Page, X-Config, X-Enc, …) und dazu
//        X-Pages, X-Page-Set, X-Parts; Körper wie /frames mit z=1, die angezeigte Seite als ERSTE Zeile (Status 200 oder 304,
//        Differenz zur Kopie aus If-None-Match). Nachtbild/Nachtruhe: nur diese eine Zeile. Ältere Server antworten 404 – die
//        Firmware holt dann wie bisher /frame und /frames.
//        Ab 1.7.0 außerdem: Kopf X-Spi („20“ bzw. „10/k“: SPI-Takt des Displays in MHz, Grund eines Rückfalls); X-Config
//        trägt ft, fn, fx, sp (schnelles Blättern, SPI-Takt); X-Acts mit 7. Feld (Zeichenart).
//        Ab Firmware 1.8.0 (X-Cap ttl, p20): X-Ttl (Sekunden, so lange gilt die Kopie im Gerät ohne Nachfrage; 0 = nicht
//        speichern; devices.js copyTtl) und mit z=1&ttl=1 je Zeile ein 11. Feld <ttl> („-“ = unbekannt). Mit p20 gelten
//        Sammelabruf, X-Have und Unterseiten für die Plätze 1…20 (sonst 1…12), bis zu 16 Unterseiten je Abruf.
//   POST /api/device/act           {page, act, nonce} Aktion per Taste (ab 1.5.0): Tagestipp, Abstimmung, Battle-Einladung,
//                                  Tippspiel, Freigabe einer im Spiel vorbereiteten Order (nie freie Ordereingabe).
//                                  → 200 {ok, text} | 409 {code: stale|same} | 410 {code: expired} | 429 {code: rate} | 400/422
//   GET  /api/device/wifi          WLAN-Aufträge aus dem Spiel (ab 1.4.0, NUR über HTTPS; Passwort AES-256-GCM mit dem
//                                  Übertragungsschlüssel des Geräts, eink/devices.js wifiFetch)
//   POST /api/device/wifi/ack      {got: [id]} empfangen (Passwort auf dem Server gelöscht) | {res: [{id, ok, why}]} geprüft
//   POST /api/device/status        {battery, rssi, fw}
//   POST /api/device/report        Selbsttest-Bericht (ab 1.3.0, JSON; SSID wird nur gehasht gespeichert)
//   POST /api/device/note/done     {id} Meldung erledigt (ab 1.3.0; nur mit Kennung, seit 0.133.1 ohne Band praktisch ungenutzt)
//   POST /api/device/keycal        Ergebnis „Tasten einmessen“ (ab 1.3.1): {status: ok|abbruch|zeit, keys: [{l, mv, raw}], free, idle}
//                                  → {ok, rev}; X-Config trägt danach kt=… (Tastentabelle) bzw. kc=1 (bitte einmessen)
//   GET  /api/device/firmware      OTA-Abbild (nur App) mit X-Firmware-Version und X-Firmware-Sha256
// Spieler:   (ab 1.4.0: PUT /api/eink/prefs auch {subs, fav, prof, ev}; immer auch {noteAuto}; PATCH devices/:id auch {wifi: {op, …}} | {ptest: true})
//            GET /api/eink · PUT /api/eink/prefs · PUT /api/eink/view · POST /api/eink/pair · PATCH|DELETE /api/eink/devices/:id
//            (PATCH: {name} | {orient} | {opt: Geräte-Einstellungen} | {otaRetry: true}
//             | {keys: {cal} | {act} | {table, free} | {reset}} – Tasten einmessen, Zuordnung, Fern-Schwellen, ab Firmware 1.3.1)
//            GET /api/eink/preview/:page (PNG) · GET /api/eink/preview-setup (PNG)
//            /api/eink/view {qr, fill, range, big, font, land, skip}: Anzeige (QR-Codes, Kursbilder, Großanzeige,
//            Schriftgröße, Querformat, leere Seiten überspringen; eink/livepages.js)
//            PUT /api/eink/risk {ko, margin}: Schwellen der Seite „Orders & Risiko“ für den Ereignis-Sprung (eink/eventpages.js)
//            PUT /api/eink/prep {symbol, side, qty, type, price, tif} | {ttl}: Order zur Freigabe am Gerät vorbereiten bzw.
//            Freigabe-Fenster (Minuten); DELETE /api/eink/prep verwirft sie (Seite „Order freigeben“, eink/actpages.js)
// Admin:     GET /api/admin/eink · POST /api/admin/eink/:id {op: block|unblock|revoke|force|unforce} (force: Update erzwingen, ab 1.4.0)
// Öffentlich: GET /firmware/xteink-x3/manifest.json und die darin genannten .bin (Web-Flasher), /vendor/esptool.js
import path from 'node:path';
import { createRequire } from 'node:module';
import { Devices, FORMATS, parseHave } from '../eink/devices.js';
import { ROTATIONS } from '../eink/render.js';
import { Firmware } from '../eink/firmware.js';
import { markDone } from '../eink/notes.js';
import { rememberBase, viewPrefs, setViewPrefs, viewChoices, CHART_RANGES, NIGHT_IMAGES, FONT_CHOICES, LAND_CHOICES } from '../eink/livepages.js';
import { riskPrefs, setRiskPrefs, RISK_KO_CHOICES, RISK_MARGIN_CHOICES } from '../eink/eventpages.js';
import { setPrep, prepView } from '../eink/actpages.js';
import { DATA_DIR } from '../settings.js';
import { wrap, publicError } from '../server/security.js';
import { warmScenes } from '../eink/scenewarm.js';

const require = createRequire(import.meta.url);

export function installEink(app, ctx) {
  const { game, auth, admin, rateLimit, every, store } = ctx;
  const firmware = ctx.firmware = new Firmware({ dataDir: DATA_DIR });
  const devices = ctx.devices = game.eink = new Devices({ game, firmware });

  const startLimit = rateLimit(12, 3_600_000, 'Zu viele Kopplungsversuche von diesem Anschluss – bitte später erneut versuchen');
  const pollLimit = rateLimit(240, 600_000, 'Zu viele Anfragen');
  const deviceLimit = rateLimit(120, 600_000, 'Zu viele Anfragen');
  const pairLimit = rateLimit(20, 600_000, 'Zu viele Versuche, bitte warten');
  // Vorschaubilder eigens begrenzt: eine Einstellungsseite lädt rund 40 auf einmal und soll das Speichern nicht blockieren
  const previewLimit = rateLimit(600, 600_000, 'Zu viele Vorschauen, bitte kurz warten');
  const noStore = (res) => res.set('Cache-Control', 'no-store');
  const fail = (res, status, error, code) => noStore(res).status(status).json({ error, code });
  const tokenOf = (req) => req.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const pick = (v, list, def) => (list.includes(String(v ?? '')) ? String(v) : def);
  /** eigene Adresse für den QR-Code im Einrichtungsbild (Host der Anfrage des Geräts) */
  const baseOf = (req) => {
    const host = String(req.get('host') ?? '').replace(/[^A-Za-z0-9.:[\]-]/g, '');
    return host ? `${req.protocol}://${host}` : '';
  };
  const sendBin = (res, buf, fmt) => {
    res.set({ 'Content-Type': fmt === 'png' ? 'image/png' : 'application/octet-stream', 'Content-Length': String(buf.length), 'X-Content-Type-Options': 'nosniff' });
    res.end(buf);
  };

  /** Geräteschlüssel prüfen (nie eine Sitzung, nie ein MCP-Schlüssel) */
  const device = (req, res, next) => {
    const v = devices.verify(tokenOf(req));
    if (!v.device) return fail(res, v.status, v.error, v.code);
    req.device = v.device; req.owner = v.player;
    devices.report(v.device, { battery: req.get('x-battery'), rssi: req.get('x-rssi'), fw: req.get('x-firmware'), diag: req.get('x-diag'), keys: req.get('x-keys'), rollback: req.get('x-rollback'), acts: req.get('x-acts'), wake: req.get('x-wake'), nets: req.get('x-nets'), spi: req.get('x-spi') });
    next();
  };

  // ---------------------------------------------------------------- Gerät
  app.post('/api/device/pair/start', startLimit, (req, res) => {
    try { noStore(res).json(devices.start({ model: req.body?.model, fw: req.body?.fw })); } catch (e) { fail(res, 429, publicError(e), 'busy'); }
  });
  app.post('/api/device/pair/poll', pollLimit, (req, res) => {
    const r = devices.poll(req.body?.id, req.body?.secret);
    noStore(res).status(r.status === 'unknown' ? 404 : r.status === 'expired' ? 410 : 200).json(r);
  });
  app.post('/api/device/pair/screen', pollLimit, (req, res) => {
    const fmt = pick(req.body?.fmt, FORMATS, 'bw');
    const buf = devices.setupFrame(req.body?.id, req.body?.secret, { fmt, rot: pick(req.body?.rot, ROTATIONS, 'cw'), url: baseOf(req) });
    if (!buf) return fail(res, 404, 'Keine offene Kopplung', 'unknown');
    sendBin(noStore(res), buf, fmt);
  });
  /** Kopfzeilen einer angezeigten Seite (GET /frame, ab 1.7.0 auch GET /bundle) */
  const frameHeaders = (f) => ({
    'Cache-Control': 'no-cache', ETag: f.etag, 'X-Refresh': String(f.refresh), 'X-Page': String(f.page), 'X-Pages': String(f.pages), 'X-Page-Id': f.pageId, 'X-Page-Set': f.pageSet,
    'X-Orient': String(f.orient), 'X-Home': String(f.home), ...(f.rest ? { 'X-Rest': String(f.rest) } : {}),
    ...(f.firmware ? { 'X-Firmware-Target': f.firmware, ...(f.updNow ? { 'X-Update-Now': '1' } : {}) } : {}), 'X-Config': f.config, ...(f.note ? { 'X-Note': f.note } : {}),
    // ab Firmware 1.4.0
    ...(f.sub !== undefined ? { 'X-Sub': String(f.sub), 'X-Subs': String(f.subs), 'X-Fav': String(f.fav), 'X-Home-Page': String(f.homePage), 'X-Wifi': String(f.wifi), ...(f.jump ? { 'X-Jump': f.jump } : {}) } : {}),
    // ab 1.5.0: Aktionen per Taste auf dieser Seite
    ...(f.act ? { 'X-Act': f.act } : {}),
    // ab 1.6.0 (nur mit X-Cap rle/delta/clk): Art der Daten, Prüfsumme der entpackten Ebene, Basis der Differenz, Uhr-Felder, Uhrzeit
    ...(f.enc ? { 'X-Enc': f.enc, 'X-Img-Crc': f.crc } : {}), ...(f.base ? { 'X-Base': f.base } : {}),
    ...(f.field !== undefined ? { 'X-Field': f.field || '-', 'X-Now': String(f.now) } : {}),
    // ab 1.8.0 (X-Cap ttl): so viele Sekunden gilt die Kopie im Gerät ohne Nachfrage (0 = nicht zwischenspeichern)
    ...(f.ttl !== undefined ? { 'X-Ttl': String(f.ttl) } : {}),
  });
  /** Zeile eines Teils im Sammelabruf bzw. Abruf mit Bild */
  // ab 1.8.0 mit z=1&ttl=1 zusätzlich das 11. Feld: Gültigkeit der Kopie in Sekunden („-“ = unbekannt)
  const partLine = (x, { subs, acts, z, ttl }) => (z ? `${x.page}${x.sub ? `.${x.sub}` : ''} ${x.status} ${x.body ? x.body.length : 0} ${x.etag} ${x.pageId} ${x.subs} ${x.act || '-'} ${x.enc || '-'} ${x.crc || '-'} ${x.field || '-'}${ttl ? ` ${Number.isFinite(x.ttl) ? x.ttl : '-'}` : ''}`
    : subs || acts ? `${x.page}${x.sub ? `.${x.sub}` : ''} ${x.status} ${x.body ? x.body.length : 0} ${x.etag} ${x.pageId} ${x.subs}${acts ? ` ${x.act || '-'}` : ''}` : `${x.page} ${x.status} ${x.body ? x.body.length : 0} ${x.etag} ${x.pageId}`);
  const partsBody = (parts, o) => {
    const out = [];
    for (const x of parts) {
      out.push(Buffer.from(`${partLine(x, o)}\n`, 'latin1'));
      if (x.body) out.push(x.body);
    }
    return Buffer.concat(out);
  };
  app.get('/api/device/frame', deviceLimit, device, (req, res) => {
    const fmt = pick(req.query.fmt, FORMATS, 'planes');
    try {
      rememberBase(req.owner.id, baseOf(req));   // QR-Codes auf den Seiten: so, wie das Gerät das Spiel erreicht
      const f = devices.frame(req.device, req.owner, { page: req.query.page, sub: req.query.sub, fmt, rot: pick(req.query.rot, ROTATIONS, 'cw'), etag: req.get('if-none-match'), wake: pick(req.get('x-wake'), ['timer', 'button'], ''), prefetch: req.get('x-prefetch') === '1', cap: req.get('x-cap') ?? '' });
      res.set(frameHeaders(f));
      if (!f.body) return res.status(304).end();
      sendBin(res, f.body, fmt);
    } catch (e) {
      req.device.errors++;
      devices.stats.errors++;
      console.warn('[infomonitor] Bild fehlgeschlagen:', e.message);
      fail(res, 500, 'Bild konnte nicht erzeugt werden', 'render');
    }
  });
  // Sammelabruf (ab Firmware 1.3.2): übrige Seiten in einer Antwort, unveränderte nur als Kopfzeile
  app.get('/api/device/frames', deviceLimit, device, async (req, res) => {
    const fmt = pick(req.query.fmt, ['bw', 'planes', 'gray2'], 'bw');
    try {
      rememberBase(req.owner.id, baseOf(req));
      const subs = req.query.subs === '1';   // ab 1.4.0: nur auf ausdrücklichen Wunsch (ältere Firmware liest 5 Felder je Zeile)
      const acts = req.query.acts === '1';   // ab 1.5.0: dazu je Zeile die Aktionen der Seite (7. Feld, „-“ = keine)
      // ab 1.6.0: z=1 → je Zeile dazu Art der Daten, Prüfsumme und Uhr-Felder („-“ = keine); gepackt nur mit z=1
      const z = req.query.z === '1';
      const caps = String(req.get('x-cap') ?? '');
      const r = await devices.frames(req.device, req.owner, { fmt, rot: pick(req.query.rot, ROTATIONS, 'cw'), have: parseHave(req.get('x-have')), skip: Math.floor(Number(req.query.skip)) || 0, subs, cap: [acts ? 'act' : '', z ? caps : caps.replace(/\b(rle|delta)\b/gi, '')].join(',') });
      res.set({ 'Cache-Control': 'no-cache', 'X-Pages': String(r.pages), 'X-Page-Set': r.pageSet, 'X-Parts': String(r.parts.length) });
      sendBin(res, partsBody(r.parts, { subs, acts, z, ttl: z && req.query.ttl === '1' }), fmt);
    } catch (e) {
      req.device.errors++;
      devices.stats.errors++;
      console.warn('[infomonitor] Sammelabruf fehlgeschlagen:', e.message);
      if (!res.headersSent) fail(res, 500, 'Bilder konnten nicht erzeugt werden', 'render');
    }
  });
  // Abruf mit Bild (ab Firmware 1.7.0): angezeigte Seite samt Kopfzeilen und die übrigen Seiten in einer Antwort
  app.get('/api/device/bundle', deviceLimit, device, async (req, res) => {
    const fmt = pick(req.query.fmt, ['bw', 'planes', 'gray2'], 'bw');
    try {
      rememberBase(req.owner.id, baseOf(req));
      const subs = req.query.subs === '1', acts = req.query.acts === '1', z = req.query.z === '1';
      const caps = String(req.get('x-cap') ?? '');
      const r = await devices.bundle(req.device, req.owner, {
        page: req.query.page, sub: req.query.sub, fmt, rot: pick(req.query.rot, ROTATIONS, 'cw'), etag: req.get('if-none-match'), wake: pick(req.get('x-wake'), ['timer', 'button'], ''),
        have: parseHave(req.get('x-have')), subs, cap: [acts ? 'act' : '', z ? caps : caps.replace(/\b(rle|delta)\b/gi, '')].join(','),
      });
      res.set({ ...frameHeaders(r.frame), 'Cache-Control': 'no-cache', 'X-Pages': String(r.pages), 'X-Page-Set': r.pageSet, 'X-Parts': String(r.parts.length) });
      sendBin(res, partsBody(r.parts, { subs, acts, z, ttl: z && req.query.ttl === '1' }), fmt);
    } catch (e) {
      req.device.errors++;
      devices.stats.errors++;
      console.warn('[infomonitor] Abruf mit Bild fehlgeschlagen:', e.message);
      if (!res.headersSent) fail(res, 500, 'Bilder konnten nicht erzeugt werden', 'render');
    }
  });
  app.post('/api/device/status', deviceLimit, (req, res, next) => { req.headers['x-battery'] ??= req.body?.battery; req.headers['x-rssi'] ??= req.body?.rssi; req.headers['x-firmware'] ??= req.body?.fw; next(); },
    device, (req, res) => noStore(res).json({ ok: true, name: req.device.name, firmware: firmware.info()?.version ?? null }));
  app.post('/api/device/report', deviceLimit, device, (req, res) => {
    const r = devices.saveReport(req.device, req.body);
    noStore(res).json({ ok: true, at: r.at });
  });
  app.post('/api/device/keycal', deviceLimit, device, (req, res) => {
    const r = devices.saveKeyCal(req.device, req.body);
    // auch eine ungültige Tabelle mit 200 beantworten (rev 0): sonst schickte das Gerät sie bei jedem Abruf erneut
    noStore(res).json(r.ok ? r : { ...r, code: 'invalid' });
  });
  app.post('/api/device/note/done', deviceLimit, device, (req, res) => {
    const r = markDone(game, req.owner, req.body?.id);
    if (r.ok) devices.stats.notesDone++;
    noStore(res).status(r.ok ? 200 : 404).json(r.ok ? r : { ...r, error: 'Keine offene Meldung', code: 'none' });
  });
  // Aktionen per Taste (ab 1.5.0): Tagestipp und Abstimmungen – nie Orders; eigene, enge Grenze je Gerät in devices.act
  app.post('/api/device/act', deviceLimit, device, (req, res) => {
    const b = req.body ?? {};
    const r = devices.act(req.device, req.owner, { page: b.page, act: b.act, nonce: b.nonce });
    noStore(res).status(r.status).json(r.body);
  });
  // WLANs aus dem Spiel (ab 1.4.0): nur über HTTPS, eigene Antwort (nie in Kopfzeilen); Passwörter für die Übertragung mit dem
  // Schlüssel des Geräts verschlüsselt. Keine Protokollzeile mit SSID oder Passwort.
  app.get('/api/device/wifi', deviceLimit, device, (req, res) => {
    if (!req.secure) return fail(res, 403, 'Nur über HTTPS', 'https');
    noStore(res).json(devices.wifiFetch(req.device, tokenOf(req)));
  });
  app.post('/api/device/wifi/ack', deviceLimit, device, (req, res) => noStore(res).json(devices.wifiAck(req.device, req.body)));
  app.get('/api/device/firmware', deviceLimit, device, (req, res) => {
    const info = firmware.info();
    const f = info?.ota ? firmware.file(info.ota.file) : null;
    if (!f) return fail(res, 404, 'Keine Firmware auf dem Server', 'none');
    devices.stats.ota++;
    devices.otaServed(req.device, info.version);
    res.set({ 'X-Firmware-Version': info.version, 'X-Firmware-Sha256': f.sha256, 'Cache-Control': 'no-store' });
    res.sendFile(f.path, { dotfiles: 'allow', headers: { 'Content-Type': 'application/octet-stream' } });
  });
  app.use('/api/device', (req, res) => fail(res, 404, 'Nicht gefunden', 'unknown'));

  // ---------------------------------------------------------------- Spieler
  const viewState = (p) => ({ view: viewPrefs(p), viewChoices: viewChoices(game, p), ranges: CHART_RANGES, nightImages: NIGHT_IMAGES, fonts: FONT_CHOICES, lands: LAND_CHOICES });
  // Schwellen der Seite „Orders & Risiko“ für den Ereignis-Sprung (eink/eventpages.js)
  const riskState = (p) => ({ risk: riskPrefs(p), riskChoices: { ko: RISK_KO_CHOICES, margin: RISK_MARGIN_CHOICES } });
  app.get('/api/eink', auth, wrap((req) => ({ ...devices.state(req.player), ...viewState(req.player), ...riskState(req.player), ...prepView(game, req.player) })));
  // vorbereitete Order für „Order freigeben“: nur im Spiel anzulegen, am Gerät nur freizugeben oder zu verwerfen
  app.put('/api/eink/prep', ctx.limits.apiLimit, auth, wrap((req) => {
    const b = req.body ?? {};
    const out = setPrep(game, req.player, b.symbol ? { symbol: b.symbol, side: b.side, qty: b.qty, type: b.type ?? b.orderType, price: b.price, tif: b.tif, account: b.account, venue: b.venue, bracket: b.bracket, oco: b.oco, peak: b.peak, trigger: b.trigger } : { ttl: b.ttl });
    devices.invalidate(req.player.id);
    return out;
  }));
  app.delete('/api/eink/prep', ctx.limits.apiLimit, auth, wrap((req) => {
    setPrep(game, req.player, null);
    devices.invalidate(req.player.id);
    return prepView(game, req.player);
  }));
  app.put('/api/eink/view', ctx.limits.apiLimit, auth, wrap((req) => {
    setViewPrefs(game, req.player, { qr: req.body?.qr, fill: req.body?.fill, range: req.body?.range, big: req.body?.big, night: req.body?.night, award: req.body?.award, card: req.body?.card, font: req.body?.font, land: req.body?.land, skip: req.body?.skip });
    devices.invalidate(req.player.id);   // Bilder neu zeichnen (Zwischenspeicher je Spieler)
    return viewState(req.player);
  }));
  app.put('/api/eink/risk', ctx.limits.apiLimit, auth, wrap((req) => {
    setRiskPrefs(game, req.player, { ko: req.body?.ko, margin: req.body?.margin });
    devices.invalidate(req.player.id);
    return riskState(req.player);
  }));
  app.put('/api/eink/prefs', ctx.limits.apiLimit, auth, wrap((req) => devices.setPrefs(req.player, { pages: req.body?.pages, mode: req.body?.mode, home: req.body?.home, night: req.body?.night, subs: req.body?.subs, fav: req.body?.fav, prof: req.body?.prof, ev: req.body?.ev, noteAuto: req.body?.noteAuto })));
  app.post('/api/eink/pair', pairLimit, auth, wrap((req) => devices.pair(req.player, req.body?.code)));
  app.patch('/api/eink/devices/:id', ctx.limits.apiLimit, auth, wrap((req) => {
    const b = req.body ?? {};
    if (b.name !== undefined) return devices.rename(req.player, req.params.id, b.name);
    if (b.opt !== undefined) return devices.setOpt(req.player, req.params.id, b.opt);
    if (b.keys !== undefined) return devices.setKeys(req.player, req.params.id, b.keys);
    if (b.otaRetry === true) return devices.retryOta(req.player, req.params.id);
    if (b.orient !== undefined) return devices.setOrient(req.player, req.params.id, b.orient);
    if (b.wifi !== undefined) { devices.setWifi(req.player, req.params.id, b.wifi); return devices.ownView(devices.mine(req.player.id).find((x) => x.id === req.params.id)); }
    if (b.ptest === true) return devices.partialTest(req.player, req.params.id);
    return devices.rename(req.player, req.params.id, b.name);
  }));
  app.delete('/api/eink/devices/:id', ctx.limits.apiLimit, auth, wrap((req) => devices.revoke(req.player.id, req.params.id)));
  app.get('/api/eink/preview/:page', previewLimit, auth, (req, res) => {
    try {
      rememberBase(req.player.id, baseOf(req), { weak: true });   // QR-Code der Vorschau, solange kein Gerät abgerufen hat
      const r = devices.preview(req.player, String(req.params.page));
      res.set({ 'Cache-Control': 'private, no-cache', ETag: r.etag });
      if (req.get('if-none-match') === r.etag) return res.status(304).end();
      sendBin(res, r.png, 'png');
    } catch (e) { res.status(400).json({ error: publicError(e) }); }
  });
  app.get('/api/eink/preview-setup', previewLimit, auth, (req, res) => sendBin(res.set('Cache-Control', 'private, max-age=3600'), devices.setupPreview(baseOf(req)), 'png'));

  // ---------------------------------------------------------------- Spielleitung
  app.get('/api/admin/eink', admin, wrap(() => devices.adminList()));
  app.post('/api/admin/eink/:id', admin, wrap((req) => {
    const op = String(req.body?.op ?? '');
    const v = op === 'revoke' ? devices.revoke(null, req.params.id) : op === 'block' || op === 'unblock' ? devices.setBlocked(req.params.id, op === 'block')
      : op === 'force' || op === 'unforce' ? devices.forceOta(req.params.id, op === 'force') : null;
    if (!v) throw new Error('Unbekannte Aktion');
    store.audit(req.player.name, `infomonitor-${op}`, { device: v.id, name: v.name });
    return devices.adminList();
  }));

  // ---------------------------------------------------------------- Firmware und Flasher (öffentlich, keine Geheimnisse)
  app.get('/firmware/xteink-x3/manifest.json', (req, res) => {
    const info = firmware.info();
    if (!info) return fail(res, 404, 'Firmware noch nicht auf dem Server', 'none');
    noStore(res).json(info);
  });
  app.get('/firmware/xteink-x3/:file', (req, res) => {
    const f = firmware.file(String(req.params.file));
    if (!f) return res.status(404).type('text/plain').send('Nicht gefunden');
    res.set({ 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(f.path, { dotfiles: 'allow', headers: { 'Content-Type': 'application/octet-stream' } });
  });
  // esptool-js (Apache-2.0, npm) für den Web-Flasher – vom eigenen Server, kein CDN
  let esptool = null;
  try { esptool = path.join(path.dirname(require.resolve('esptool-js/package.json')), 'bundle.js'); } catch { esptool = null; }
  app.get('/vendor/esptool.js', (req, res) => {
    if (!esptool) return res.status(404).type('text/plain').send('Nicht gefunden');
    res.set({ 'Cache-Control': 'public, max-age=86400' });
    res.sendFile(esptool, { dotfiles: 'allow', headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
  });

  every(60_000, 'infomonitor', () => {
    try { devices.flush(); devices.purge(); } catch (e) { console.warn('[infomonitor]', e.message); }
    // Szenenbilder der Zeitung und der Meldungen vorausberechnen (eink/scenewarm.js; gezeichnet wird im Kindprozess)
    try { warmScenes(game, devices); } catch (e) { console.warn('[szenenbild]', e.message); }
  }).unref?.();
  return devices;
}
