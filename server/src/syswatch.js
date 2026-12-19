// Team Wache – Verdrahtung im Server: Wiederherstellungsprobe (restoreprobe.js), Ausfall-Meldungen (sysalerts.js),
// Mehrfachkonten (multiacct.js) und /healthz für externe Wächter (Docker-Healthcheck, Cron auf Pi/NAS).
// Eigene Datei, damit index.js nur einen Aufruf braucht.
import { RestoreProbe } from './restoreprobe.js';
import { track } from './server/lifecycle.js';
import { SysAlerts } from './sysalerts.js';
import { MultiGuard } from './multiacct.js';
import { plural } from './util.js';

const OPEN = new Set(['opening', 'continuous', 'closing']);

/** Ist die Börse gerade ruhig genug für Hintergrundarbeit? (geschlossen, kein Abendhandel-Hochbetrieb nötig) */
export const marketQuiet = (phase) => !OPEN.has(phase);

/**
 * @param {{app: any, admin: any, wrap: any, game: any, store: any, backupSync: any, settings: any, dataDir: string,
 *   sendTo: (pid: string, msg: any) => void, sendMail: Function, mailEnabled: () => boolean, adminMails: () => string[],
 *   tick: () => {lastTickAt: number, tickMs: number, tickErrors: number}, staleAfterMs: () => number}} o
 */
export function mountWatch({ app, admin, wrap, game, store, backupSync, settings, dataDir, sendTo, sendMail, mailEnabled, adminMails, tick, staleAfterMs }) {
  // ---------------------------------------------------------------- /healthz: kurz und ohne Anmeldung
  // 200 „ok“, solange der Spieltakt läuft; 503, wenn er hängt. Für Docker-Healthcheck und externe Wächter.
  app.get('/healthz', (req, res) => {
    const t = tick();
    const stale = !t.lastTickAt || Date.now() - t.lastTickAt > staleAfterMs();
    res.set('cache-control', 'no-store').status(stale ? 503 : 200).type('text/plain').send(stale ? 'spieltakt steht\n' : 'ok\n');
  });

  // ---------------------------------------------------------------- Wiederherstellungsprobe
  const probe = new RestoreProbe({ store, backupSync, cfg: () => settings.upkeep, dataDir, quiet: () => marketQuiet(game.market?.phase) });
  backupSync.probe = probe;   // Warnungen und Status erscheinen in der Karte „Sicherung außer Haus“
  track(setInterval(() => { try { probe.maybeRun(); } catch (e) { console.warn('[wiederherstellungsprobe]', e.message); } }, 10 * 60_000)).unref();
  app.post('/api/admin/restoreprobe/run', admin, wrap(async (req) => ({ run: await probe.run({ by: req.player.name }), view: backupSync.view() })));

  // ---------------------------------------------------------------- Ausfall-Meldungen
  const admins = () => [...game.players.values()].filter((p) => p.isAdmin && !p.banned);
  async function deliver({ kind, key, title, text }) {
    const c = settings.upkeep, out = {};
    const subject = title;
    // Posteingang der Admins: immer (Pflichtmeldung der Spielleitung)
    for (const a of admins()) game.notify(a.id, { kind: 'admin', title: subject, text: `${text} Details im Admin-Menü unter „Protokoll“.` });
    out.posteingang = `${admins().length} ${plural(admins().length, 'Admin', 'Admins')}`;
    if (!c.sysAlertMail) out.mail = 'aus';
    else if (!mailEnabled()) out.mail = 'nicht eingerichtet';
    else {
      const to = adminMails();
      let ok = 0;
      for (const r of to) {
        if (await sendMail(r, subject, text, { mail: {
          kicker: 'Spielleitung · Betrieb', title: subject,
          blocks: [{ type: 'note', tone: kind === 'alarm' ? 'bad' : kind === 'ok' ? 'good' : 'info', text }],
          cta: { label: 'Admin-Menü öffnen', url: `${String(settings.smtp.baseUrl).replace(/\/$/, '')}/admin.html` },
          footer: 'Diese Mail geht an die Spielleitung. Einstellbar unter Einstellungen → Datenpflege → Ausfall-Meldungen.',
        } })) ok++;
      }
      out.mail = to.length ? `${ok} von ${to.length} ${plural(to.length, 'Empfänger', 'Empfängern')}` : 'kein Empfänger (Fehlerberichte-Adresse oder Admin-E-Mail fehlt)';
    }
    if (!c.sysAlertTaby) out.taby = 'aus';
    else {
      // an die Browser der angemeldeten Admins; dort geht es – falls Taby verbunden ist – als Erinnerung weiter
      const list = admins();
      for (const a of list) sendTo(a.id, { type: 'sysAlert', kind, key, id: `${key}:${kind}:${Date.now()}`, title: `WiBoSim: ${title}`, text });
      out.taby = `an ${list.length} Admin-Browser übergeben (nur mit verbundenem Taby)`;
    }
    return out;
  }
  const alerts = new SysAlerts({
    store, cfg: () => settings.upkeep, deliver,
    facts: () => {
      const t = tick();
      const llm = game.llm?.status?.() ?? null;
      const bs = backupSync.state ?? {};
      return {
        backupConfigured: !!String(settings.upkeep.sysBackupDir ?? '').trim(),
        backupLast: bs.last ?? null,
        backupProblem: String(settings.upkeep.sysBackupDir ?? '').trim() ? backupSync.problem() : null,
        probeLast: probe.state.last,
        disk: backupSync.warnings().filter((w) => w.text.startsWith('Wenig Speicher')).map((w) => w.text),
        llm: llm ? { configured: !!llm.configured, bad: !!llm.breaker?.open || (llm.breaker?.fails ?? 0) > 0, lastError: llm.breaker?.lastError ?? null } : null,
        tickErrors: t.tickErrors, tickMs: t.tickMs, staleMs: t.lastTickAt ? Date.now() - t.lastTickAt : 0,
      };
    },
  });
  track(setInterval(() => { alerts.check().catch((e) => console.warn('[ausfall-meldung]', e.message)); }, 60_000)).unref();
  app.get('/api/admin/sysalerts', admin, wrap(() => alerts.view()));
  app.post('/api/admin/sysalerts/test', admin, wrap(async (req) => ({ result: await alerts.test(req.player.name), view: alerts.view() })));

  // ---------------------------------------------------------------- Mehrfachkonten
  const multi = new MultiGuard({
    store, cfg: () => settings.game, players: () => game.players,
    battles: () => game.bat?.list ?? [],
    // Ein- und Auszahlungen in Clan-Fonds (Journal); jedes Mal neu vorbereitet – nach „Wiederherstellen“ ist die Datenbank neu geöffnet
    fundFlows: (since) => store.db.prepare("SELECT ts, owner, symbol, side, qty, price, realized FROM fills WHERE kind = 'fund' AND ts > ? ORDER BY ts DESC LIMIT 5000").all(since),
    fundManager: (accId) => game.battleAccounts.get(accId)?.owner ?? null,
    // Anschluss-Freigabe: Meldungen an die Spielleitung (Posteingang, je nach Einstellung des Admins auch Push) und an Spieler
    notifyAdmins: (title, text) => { for (const a of admins()) game.notify(a.id, { kind: 'admin', title, text }); },
    notifyPlayer: (pid, n) => game.notify(pid, n),
    season: () => game.season,
  });
  game.multi = multi;   // Anmeldungen (game.noteIp), Geschäfte zwischen Spielern (exchange.js) und Freigaben (game.sharedIp)
  track(setInterval(() => { try { multi.check(); multi.flush(); } catch (e) { console.warn('[mehrfachkonten]', e.message); } }, 60_000)).unref();
  track(setInterval(() => { try { multi.prune(); multi.flush(); } catch (e) { console.warn('[mehrfachkonten]', e.message); } }, 6 * 3_600_000)).unref();
  app.get('/api/admin/multi', admin, wrap(() => multi.view()));
  app.post('/api/admin/multi/mark', admin, wrap((req) => {
    const m = req.body?.mark;
    multi.mark(String(req.body?.key ?? ''), m === null || m === '' || m === undefined ? null : String(m), req.player.name);
    return multi.view();
  }));
  // Anschluss-Freigabe: Paar (key) oder ganzer Anschluss (group) freigeben, ablehnen, aufheben
  app.post('/api/admin/multi/allow', admin, wrap((req) => {
    const b = req.body ?? {};
    if (b.group) multi.allowGroup(String(b.group), { label: b.label, until: String(b.until ?? '') }, req.player.name);
    else multi.allow(String(b.key ?? ''), String(b.until ?? ''), req.player.name);
    return multi.view();
  }));
  app.post('/api/admin/multi/reject', admin, wrap((req) => { multi.reject(String(req.body?.key ?? ''), req.body?.why, req.player.name); return multi.view(); }));
  app.post('/api/admin/multi/revoke', admin, wrap((req) => {
    if (req.body?.group) multi.unallowGroup(String(req.body.group), req.player.name);
    else multi.unallow(String(req.body?.key ?? ''), req.player.name);
    return multi.view();
  }));

  return { probe, alerts, multi, flush: () => multi.flush() };
}
