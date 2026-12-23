// Konto und öffentliche Daten: Registrieren, Anmelden, Profil ändern, Version/Changelog, Spielinfo, Marktdaten für
// Skripte und der generische Aktionsaufruf POST /api/action/:name (gleiche Aktionen wie über den WebSocket).
import { settings } from '../settings.js';
import { VERSION, CHANGELOG, versionLabel } from '../version.js';
import { mailEnabled } from '../mailer.js';
import { tokenHash } from '../auth.js';
import { SECTORS, MINISTRIES, BILL_TEMPLATES, SECTOR_PHRASE } from '../world.js';
import { ACHIEVEMENTS } from '../achievements.js';
import { BATTLE_MODES } from '../battles.js';
import { VIOLATIONS } from '../regulator.js';
import { ASSET_CLASSES } from '../assets.js';
import { scenarioList } from '../scenarios.js';
import { SEGMENTS, INDEX_DEFS } from '../indices.js';
import { wrap } from '../server/security.js';
import { opsOnly } from './ops.js';

export function installAccount(app, ctx) {
  const { game, hub: { clients }, limits: { authLimit, registerLimit, apiLimit }, tokenOf, optAuth, auth, playerAllowed,
    actions: { ACTIONS, maintBlocked, runAction } } = ctx;
  app.post('/api/register', authLimit, registerLimit, wrap(async (req) => {
    const { player, token, invite } = await game.register(req.body ?? {}, req.ip);
    return { token, profile: game.profile(player), invite: invite ?? null };
  }));
  app.post('/api/login', authLimit, wrap(async (req) => {
    const { player, token } = await game.login(req.body?.name, req.body?.password, req.ip);
    return { token, profile: game.profile(player) };
  }));
  app.post('/api/logout', wrap((req) => { game.logout(tokenOf(req)); }));
  // Passwortwechsel: gleiche Bremse je Adresse wie beim Anmelden (andere Einstellungen speichern oft und bleiben frei)
  const pwLimit = (req, res, next) => (req.body?.password ? authLimit(req, res, next) : next());
  app.put('/api/me', auth, pwLimit, wrap(async (req) => {
    const r = await game.updateProfile(req.player, req.body ?? {}, req.ip);
    if (r.token) {
      // Passwort geändert: Verbindungen dieser Sitzung (alle Tabs dieses Browsers) gehen mit dem neuen Token weiter,
      // alle übrigen Verbindungen des Spielers (andere Geräte) werden sofort getrennt
      const was = tokenHash(tokenOf(req)), now = tokenHash(r.token);
      for (const c of clients.values()) if (c.playerId === req.player.id && c.tok === was) c.tok = now;
      ctx.dropEndedSessions();
      // KI-Agenten (Sicherheitsprüfung L1): laufende MCP-Sitzungen immer beenden, Zugangsschlüssel standardmäßig widerrufen
      r.revokedKeys = 0;
      if (req.body?.revokeKeys !== false) {
        for (const k of ctx.keys.active(req.player.id)) {
          const v = ctx.keys.revoke(req.player.id, k.id);
          ctx.mcp?.endKey(v.id);
          ctx.store.audit(req.player.name, 'mcpKeyRevoke', { id: v.id, name: v.name, scope: v.scope, reason: 'Passwortwechsel' });
          r.revokedKeys++;
        }
      }
      ctx.mcp?.endPlayer(req.player.id);
    }
    return r;
  }));
  app.get('/api/version', (req, res) => res.json({ ...VERSION, label: versionLabel() }));
  app.get('/api/changelog', (req, res) => res.json({ version: VERSION, changelog: CHANGELOG }));
  app.get('/api/info', wrap(() => ({
    version: { ...VERSION, label: versionLabel() }, rivals: game.rivals.names(),
    sectors: SECTORS, achievements: ACHIEVEMENTS, battleModes: BATTLE_MODES, violations: VIOLATIONS,
    motd: settings.game.motd, startCash: settings.game.startCash, mailEnabled: mailEnabled(), offRate: settings.news.offRatePlayers !== false,
    invites: { enabled: settings.game.invitesEnabled, inviteOnly: settings.game.inviteOnly, registrationOpen: settings.game.registrationOpen, setupOpen: !!game.setupCode },
    fees: { taker: settings.game.feeRate, maker: settings.game.makerFeeRate, fixed: settings.game.fixedFee },
    assetClasses: ASSET_CLASSES, scenarios: scenarioList(), ministries: MINISTRIES,
    segments: SEGMENTS, indexDefs: INDEX_DEFS.map(({ id, name, desc }) => ({ id, name, desc })),
    billTemplates: Object.fromEntries(Object.entries(BILL_TEMPLATES).map(([k, v]) => [k, { label: v.label, title: v.title, axis: v.axis, eff: v.eff, cost: v.cost, legal: v.legal }])), sectorPhrase: SECTOR_PHRASE,
  })));
  app.get('/api/market', wrap(() => game.marketView()));
  app.get('/api/energy', wrap(() => game.energy.publicView()));
  app.get('/api/index/:id', wrap((req) => game.indices.detail(String(req.params.id))));
  app.get('/api/news', wrap(() => game.news));
  app.get('/api/events', wrap(() => game.events.slice(0, 100)));
  app.get('/api/players/online', opsOnly, wrap(() => [...new Set([...clients.values()].map((c) => c.playerId).filter(Boolean))].map((id) => game.players.get(id)?.name).filter(Boolean)));

  // generischer Aufruf aller Aktionen per REST (z. B. für Skripte/Tests): POST /api/action/:name
  app.post('/api/action/:name', apiLimit, optAuth, wrap((req) => {
    if (!Object.hasOwn(ACTIONS, req.params.name)) throw new Error('Unbekannte Aktion');
    if (maintBlocked(req.params.name)) throw new Error(game.maintenance.text);
    if (req.player && !playerAllowed(req.player.id)) throw new Error('Zu viele Anfragen – bitte langsamer');
    return runAction(req.player ?? null, req.params.name, req.body ?? {}, { via: 'rest' });
  }));
}
