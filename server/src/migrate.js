// Übernahme eines alten Spielstands (state.json aus Phase 1/2) in die SQLite-Datenbank.
// Übernommen werden Spieler (inkl. Passwort-Hash, Depot, Erfolge), Saison, Ruhmeshalle, Ereignisse und
// Anmeldungen (alte Tokens werden gehasht übernommen). Kurse und Unternehmensdaten starten neu.
import fs from 'node:fs';
import path from 'node:path';
import { tokenHash } from './auth.js';

export function migrateLegacy(store, dataDir) {
  const file = path.join(dataDir, 'state.json');
  if (!fs.existsSync(file) || !store.isEmpty()) return false;
  let st;
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.warn(`[migrate] state.json nicht lesbar: ${e.message}`); return false; }
  const players = [];
  const sessions = [];
  const now = Date.now();
  for (const p of Object.values(st.players ?? {})) {
    const { token, ...rest } = p;
    if (token) sessions.push({ hash: tokenHash(token), player: p.id, created: now, expires: now + 30 * 86_400_000 });
    players.push({ ...rest, locked: false, recalls: [] });
  }
  store.write({
    players, sessions,
    meta: {
      core: {
        day: st.day ?? 1, season: st.season, events: (st.events ?? []).slice(0, 100), news: (st.news ?? []).slice(0, 50),
        cases: st.cases ?? [], market: { phase: 'closed', date: null, openUncrossAt: 0, closeUncrossAt: 0, lastCloseAt: 0 },
      },
      prog: { hallOfFame: st.hallOfFame ?? [] },
    },
  });
  fs.renameSync(file, `${file}.imported`);
  console.log(`[migrate] alter Spielstand übernommen: ${players.length} Spieler (Datei umbenannt in state.json.imported)`);
  return true;
}
