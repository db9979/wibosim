// Datenschutz-Grundlagen (Team Daten): Konto löschen (selbst oder durch den Admin), Datenexport als JSON,
// Datenschutzhinweis-Seite und Aufbewahrung der Fehlerberichte.
//
// Konto löschen baut auf der bestehenden Admin-Löschung auf (game.adminAction 'delete': offene Orders storniert,
// Battles beendet, Clan/Fonds/Partei/Vorschläge abgewickelt, Sitzungen und Zugangsschlüssel entfernt) und räumt danach
// gründlich auf:
//   – Journal (Fills), private Nachrichten und Coach-Notizen des Kontos werden gelöscht,
//   – Kommentare und Analysen bleiben stehen, tragen aber den Platzhalternamen,
//   – in Historien (Ruhmeshalle, Turniere, Ereignisse, Meldungen, Zeitung, Posteingänge anderer, …) wird der Name durch
//     den Platzhalter ersetzt, Einträge unter der Spieler-ID (Punkte, Stimmen, Likes, …) entfernt,
//   – Fehlerberichte verlieren den Bezug zum Konto, der Audit-Eintrag nennt keinen Namen.
// Die Geld- und Bestandsinvarianten bleiben erhalten (siehe test/simkit.js: gelöschte Konten sind eine Senke).
import fs from 'node:fs';
import path from 'node:path';
import { checkPw } from './auth.js';
import { pushPolicyLi } from './webpush.js';   // Team App: Absatz zu Push-Benachrichtigungen

/** Betreiber-Angabe: Komma (wie im Admin beschrieben) oder Zeilenumbruch trennt die Zeilen */
export function operatorLines(v) {
  return String(v ?? '').split(/\s*[,\n]\s*/).map((x) => x.trim()).filter(Boolean).join('\n');
}

export const DELETED_NAME = '(gelöschtes Konto)';   // Klammern sind in Spielernamen nicht erlaubt: niemand kann so heißen
const TEXT_KEYS = new Set(['text', 'title', 'msg', 'desc', 'headline', 'body', 'lead', 'note', 'summary', 'quote', 'story', 'line', 'teaser', 'label', 'kicker', 'detail', 'sub', 'reason', 'caption']);
const SKIP_KEYS = new Set(['symbol', 'sector', 'id', 'tag', 'kind', 'type', 'status', 'pw', 'stocks', 'macro', 'derivs', 'indices', 'energy', 'candles']);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Namen und Spieler-ID aus einem Zustandsbaum entfernen (in place): Strings gleich dem Namen → Platzhalter, Name als Wort
 * in Textfeldern → Platzhalter, Objekt-Schlüssel gleich der ID → entfernt, ID in Listen aus Strings → entfernt.
 * @returns {number} Anzahl Änderungen
 */
export function scrubTree(root, { name, pid, placeholder = DELETED_NAME, maxDepth = 9 }) {
  const word = name && name.length >= 3 ? new RegExp(`(^|[^\\p{L}\\p{N}_])${escRe(name)}(?=$|[^\\p{L}\\p{N}_])`, 'gu') : null;
  const seen = new WeakSet();
  let n = 0;
  const fix = (v, key) => {
    if (typeof v !== 'string') return v;
    if (name && v === name) { n++; return placeholder; }
    if (word && TEXT_KEYS.has(key) && v.includes(name)) { const r = v.replace(word, (m, pre) => `${pre}${placeholder}`); if (r !== v) { n++; return r; } }
    return v;
  };
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > maxDepth || seen.has(o)) return;
    seen.add(o);
    if (o instanceof Map) {
      if (pid && o.delete(pid)) n++;
      for (const [k, v] of o) { if (typeof v === 'string') { const r = fix(v, k); if (r !== v) o.set(k, r); } else walk(v, depth + 1); }
      return;
    }
    if (o instanceof Set) { if (pid && o.delete(pid)) n++; return; }
    if (Array.isArray(o)) {
      if (pid && o.some((x) => x === pid)) { for (let i = o.length - 1; i >= 0; i--) if (o[i] === pid) { o.splice(i, 1); n++; } }
      for (let i = 0; i < o.length; i++) { if (typeof o[i] === 'string') o[i] = fix(o[i], ''); else walk(o[i], depth + 1); }
      return;
    }
    for (const k of Object.keys(o)) {
      if (pid && k === pid) { delete o[k]; n++; continue; }
      if (SKIP_KEYS.has(k)) continue;
      const v = o[k];
      if (typeof v === 'string') o[k] = fix(v, k);
      else walk(v, depth + 1);
    }
  };
  walk(root, 0);
  return n;
}

/** Datenbankzeilen des Kontos löschen bzw. anonymisieren (eine Transaktion) */
function scrubDb(db, pid, placeholder) {
  const out = {};
  const run = (label, sql, ...args) => {
    try { out[label] = Number(db.prepare(sql).run(...args).changes); } catch (e) { if (!/no such table/.test(e.message)) throw e; }
  };
  db.exec('BEGIN');
  try {
    run('fills', 'DELETE FROM fills WHERE owner = ?', pid);
    run('dms', 'DELETE FROM dms WHERE sender = ? OR recipient = ?', pid, pid);
    run('dmReports', "UPDATE dm_reports SET reporter = 'geloescht' WHERE reporter = ?", pid);
    run('images', 'DELETE FROM images WHERE owner = ?', pid);
    run('imageReports', "UPDATE image_reports SET reporter = 'geloescht' WHERE reporter = ?", pid);
    run('comments', "UPDATE comments SET player = 'geloescht', name = ? WHERE player = ?", placeholder, pid);
    run('reviews', 'DELETE FROM season_reviews WHERE player = ?', pid);
    run('keys', 'DELETE FROM api_keys WHERE player = ?', pid);
    run('einkDevices', 'DELETE FROM eink_devices WHERE player = ?', pid);   // Infomonitore (eink/devices.js)
    run('sessions', 'DELETE FROM sessions WHERE player = ?', pid);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return out;
}

/** Fehlerberichte: Bezug zum Konto entfernen */
function scrubBugs(dir, pid, placeholder) {
  let n = 0;
  if (!dir || !fs.existsSync(dir)) return 0;
  for (const d of fs.readdirSync(dir)) {
    const f = path.join(dir, d, 'report.json');
    try {
      const r = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (r.player?.id !== pid) continue;
      r.player = { id: null, name: placeholder };
      fs.writeFileSync(f, JSON.stringify(r, null, 2));
      n++;
    } catch { /* kein Bericht */ }
  }
  return n;
}

/** Fehlerberichte älter als `days` Tage löschen (0 = nie) */
export function purgeBugs(dir, days, now = Date.now()) {
  if (!(days > 0) || !dir || !fs.existsSync(dir)) return 0;
  let n = 0;
  for (const d of fs.readdirSync(dir)) {
    const base = path.join(dir, d);
    try {
      const r = JSON.parse(fs.readFileSync(path.join(base, 'report.json'), 'utf8'));
      if (now - Number(r.ts) > days * 86_400_000) { fs.rmSync(base, { recursive: true, force: true }); n++; }
    } catch { /* unlesbar: liegen lassen */ }
  }
  return n;
}

/** Prüfungen vor dem Löschen (eigenes Konto) – wirft mit verständlicher Meldung */
export async function checkSelfDelete(game, p, { password, confirm }) {
  if (game.cfg.datSelfDelete === false) throw new Error('Das Löschen des eigenen Kontos ist derzeit abgeschaltet – bitte wende dich an die Spielleitung.');
  if (!p || p.rival) throw new Error('Konto nicht gefunden');
  if (String(confirm ?? '').trim() !== p.name) throw new Error('Bitte gib zur Bestätigung deinen Spielernamen genau ein.');
  if (!(await checkPw(String(password ?? ''), p.pw))) throw new Error('Passwort falsch');
  if (p.isAdmin && ![...game.players.values()].some((q) => q.isAdmin && q.id !== p.id && !q.rival)) {
    throw new Error('Du bist der einzige Admin. Ernenne zuerst einen anderen Admin, dann kannst du dein Konto löschen.');
  }
}

/**
 * Konto vollständig löschen. by: wer löscht (Admin-Name oder null = der Spieler selbst).
 * @returns {{ok: true, removed: Record<string, number>}}
 */
export function deleteAccount(game, p, { by = null, bugDir = null } = {}) {
  if (!p || !game.players.has(p.id)) throw new Error('Spieler nicht gefunden');
  if (p.rival) throw new Error('Rivalen werden über die Spielsteuerung verwaltet');
  const pid = p.id, name = p.name;
  const placeholder = game.cfg.datDeletedName || DELETED_NAME;
  // vorhandene Admin-Löschung: Orders, Battles, Clan/Fonds, Partei, Vorschläge, Andienungen, Sitzungen, Spielerliste
  const actor = { id: 'datenschutz', name: by ?? 'Datenschutz', isAdmin: true };
  game.adminAction(actor, 'delete', { id: pid });
  return { ok: true, removed: scrubAfterDelete(game, { pid, name, placeholder, bugDir, self: !by }) };
}

/**
 * Aufräumen nach dem Entfernen aus game.players (auch nach einer Löschung über die Spielerliste im Admin-Bereich).
 */
export function scrubAfterDelete(game, { pid, name, placeholder = DELETED_NAME, bugDir = null, self = false }) {
  // noch nicht geschriebene Buchungen dieses Kontos verwerfen (Journal wird gelöscht)
  game.pendingFills = (game.pendingFills ?? []).filter((f) => f.owner !== pid);
  const removed = {};
  // Zustand der Module: Historien, Ranglisten, Stimmen, Likes, Coach-Notizen, Zwischenspeicher
  let n = 0;
  const snap = game.metaSnapshot();
  for (const [k, v] of Object.entries(snap)) if (!['stocks', 'macro', 'derivs', 'indices', 'energy'].includes(k)) n += scrubTree(v, { name, pid, placeholder });
  for (const mod of [game.coach, game.tradeJournal, game.todo, game.onb, game.msgs, game.social, game.invites]) {
    if (!mod) continue;
    for (const v of Object.values(mod)) if (v instanceof Map && v.delete(pid)) n++;
  }
  game.coach?.saver?.mark?.();
  if (game.offtext?.forgetPlayer?.(pid)) n++;   // Gedächtnis der Offline-Texte für persönliche Texte (offtext/index.js)
  for (const q of game.players.values()) {
    const c = scrubTree(q.inbox ?? [], { name, pid, placeholder }) + scrubTree(q.dm ?? {}, { name: null, pid }) + scrubTree(q.dms ?? {}, { name: null, pid });
    if (c) { n += c; game.markDirty(q); }
  }
  n += scrubTree(game.events, { name, pid, placeholder }) + scrubTree(game.news, { name, pid, placeholder });
  removed.state = n;
  game.metaDirty = true;
  // Datenbank
  Object.assign(removed, scrubDb(game.store.db, pid, placeholder));
  try { game.images?.touch(); } catch { /* egal */ }   // eigene Bilder: Zuordnung ohne das gelöschte Konto verteilen
  // Audit: Löschung festhalten, aber ohne Namen
  try {
    game.store.db.prepare("UPDATE audit SET detail = ? WHERE id = (SELECT MAX(id) FROM audit WHERE action = 'delete')").run(JSON.stringify({ player: placeholder, self }));
  } catch { /* egal */ }
  if (bugDir) removed.bugs = scrubBugs(bugDir, pid, placeholder);
  try { game.flush(true); } catch (e) { console.warn('[datenschutz] Speichern nach dem Löschen', e.message); }
  return removed;
}

// ---------------------------------------------------------------- Datenexport
const OMIT = new Set(['pw', 'token']);

/** Alle Daten zum Konto als ein JSON-Objekt (ohne Passwort-Hash) */
export function exportData(game, p, { bugDir = null } = {}) {
  const db = game.store.db;
  const pid = p.id;
  const all = (sql, ...a) => { try { return db.prepare(sql).all(...a); } catch { return []; } };
  const account = Object.fromEntries(Object.entries(p).filter(([k]) => !OMIT.has(k)));
  const battleAccounts = [...game.battleAccounts.values()].filter((a) => a.owner === pid);
  const orders = [pid, ...battleAccounts.map((a) => a.id)].flatMap((id) => { try { return game.ex.ordersOf(id); } catch { return []; } });
  const names = new Map([...game.players.values()].map((q) => [q.id, q.name]));
  const who = (id) => (id === pid ? p.name : names.get(id) ?? DELETED_NAME);
  const bugs = [];
  if (bugDir && fs.existsSync(bugDir)) {
    for (const d of fs.readdirSync(bugDir)) {
      try { const r = JSON.parse(fs.readFileSync(path.join(bugDir, d, 'report.json'), 'utf8')); if (r.player?.id === pid) bugs.push({ id: r.id, ts: r.ts, kind: r.kind, text: r.text, expected: r.expected }); } catch { /* egal */ }
    }
  }
  const surveyDone = (() => { try { return game.datSurvey?.done(pid, game.season.n - 1) ?? null; } catch { return null; } })();
  return {
    format: 'WiBoSim-Datenexport', version: 1, created: new Date().toISOString(),
    hinweis: 'Alle Daten, die WiBoSim zu deinem Konto speichert. Das Passwort liegt nur als scrypt-Hash vor und ist nicht enthalten. '
      + 'Die Nutzungsstatistik ist anonym (nur Tageszähler) und Umfrage-Antworten stehen ohne Bezug zu deinem Konto – beides lässt sich dir nicht zuordnen.',
    konto: account,
    depot: { cash: p.cash, positions: p.positions, derivs: p.derivs ?? {}, realized: p.realized, fees: p.fees, trades: p.trades },
    battleKonten: battleAccounts,
    offeneOrders: orders,
    journal: all('SELECT ts, account, season, symbol, side, qty, price, fee, realized, kind FROM fills WHERE owner = ? ORDER BY id', pid),
    nachrichten: all('SELECT id, ts, sender, recipient, text FROM dms WHERE (sender = ? OR recipient = ?) AND deleted = 0 ORDER BY id', pid, pid)
      .map((m) => ({ id: m.id, ts: m.ts, von: who(m.sender), an: who(m.recipient), text: m.text })),
    kommentare: all('SELECT id, target, ts, text FROM comments WHERE player = ? AND deleted = 0 ORDER BY id', pid),
    analysen: (game.analyses?.state?.list ?? []).filter((a) => a.author === pid),
    saisonrueckblicke: all('SELECT season, ts, data FROM season_reviews WHERE player = ? ORDER BY season', pid).map((r) => ({ season: r.season, ts: r.ts, data: JSON.parse(r.data) })),
    zugangsschluessel: all('SELECT id, name, scope, prefix, created, last_used, calls, orders, revoked FROM api_keys WHERE player = ?', pid),
    coach: { notiz: game.coach?.notes?.get(pid) ?? null, antworten: game.coach?.answers?.get(pid) ?? [] },
    bilder: (() => { try { return game.images?.exportFor(pid) ?? []; } catch { return []; } })(),
    fehlerberichte: bugs,
    umfrage: { teilgenommenLetzteSaison: surveyDone },
    anschlussFreigabe: (() => { try { return game.multi?.exportFor?.(pid) ?? null; } catch { return null; } })(),
  };
}

// ---------------------------------------------------------------- Datenschutzhinweis
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|[a-z0-9-]+\.local$|[a-z0-9-]+$)/i;

/** Beschreibung der Sprachmodell-Anbindung für den Hinweis */
export function llmInfo(news) {
  if (!news?.llmEnabled || !news.llmUrl) return { on: false };
  let host = '';
  try { host = new URL(news.llmUrl).hostname; } catch { /* egal */ }
  return { on: true, host, local: PRIVATE_HOST.test(host), model: news.llmModel || '' };
}

/**
 * Datenschutzhinweis als vollständige HTML-Seite. Angaben zum Betreiber kommen aus den Einstellungen (Admin-Menü →
 * Datenschutz & Statistik); fehlen sie, stehen gut sichtbare Platzhalter da.
 */
export function policyHtml({ game: g, news, smtp, upkeep, backupKeep = 7, version = '' }) {
  const ph = (v, label) => (String(v ?? '').trim() ? escH(v).replace(/\n/g, '<br>') : `<span class="dat-ph">[${escH(label)} – bitte im Admin-Bereich eintragen]</span>`);
  const llm = llmInfo(news);
  const days = (n, none = 'unbegrenzt') => (Number(n) > 0 ? `${Number(n)} Tagen` : none);
  const mailHost = smtp?.host ? escH(smtp.host) : '';
  const sec = (title, body) => `<section class="card"><h2 class="card-h">${title}</h2><div class="body">${body}</div></section>`;
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0f17"><title>WiBoSim – Datenschutzhinweis</title>
<script src="js/theme-init.js"></script><link rel="stylesheet" href="style.css"><link rel="icon" href="favicon.svg" type="image/svg+xml"></head>
<body class="dat-policy-page"><main class="dat-policy" id="main">
<nav class="dat-policy-bar" aria-label="Navigation"><a class="btn ghost small" href="/">Zurück zum Spiel</a></nav>
<header class="dat-policy-head"><h1>Datenschutzhinweis</h1>
<p class="muted">WiBoSim ist ein privat betriebenes Börsen- und Wirtschaftsspiel mit Spielgeld. Hier steht ehrlich, welche Daten dabei anfallen, wozu und wie lange.</p></header>
${sec('1. Verantwortlich', `<p>${ph(operatorLines(g.datOperator), 'Name und Anschrift des Betreibers')}</p>
  <p><b>Kontakt für Datenschutzfragen:</b> ${ph(g.datContact, 'E-Mail-Adresse')}</p>
  <p class="muted small">Der Server läuft privat auf einem Kleinrechner (Raspberry Pi) in Deutschland. Es gibt keine Werbung, kein Tracking durch Dritte und keine eingebundenen fremden Dienste (Schriften, Skripte, Statistikdienste).</p>`)}
${sec('2. Was gespeichert wird', `<ul class="dat-list">
  <li><b>Konto:</b> Spielername, Passwort (nur als scrypt-Hash, nie im Klartext), Zeitpunkt der Registrierung und des letzten Besuchs, Einstellungen (Benachrichtigungen, Nachrichten-Freigabe, Darstellung).</li>
  <li><b>E-Mail-Adresse</b> – nur, wenn du sie angibst; genutzt für die von dir gewählten Berichte und Benachrichtigungen${mailHost ? ` (Versand über den Mailserver ${mailHost})` : ''}.</li>
  <li><b>Spielstand:</b> Depot, Orders, Journal (alle Ausführungen), Battles, Clan-, Fonds- und Parteimitgliedschaft, Erfolge, Saisonrückblicke.</li>
  <li><b>Inhalte von dir:</b> Kommentare, Analysen, private Nachrichten an andere Spieler, Fehlerberichte (auf Wunsch mit Bildschirmfoto).</li>
  <li><b>Eigene Bilder</b> – nur, wenn du sie hochlädst: dein Profilbild und als Gründer das Firmenlogo. Dein Browser schneidet das Bild zu und speichert es neu (256×256 bzw. 128×128 Pixel); dabei fallen Kameradaten wie Ort und Aufnahmezeit weg. Gespeichert werden das Bild, wann du es hochgeladen hast und die Entscheidung der Spielleitung. Firmenlogos sind erst nach Freigabe sichtbar${g.imgAvatarReview ? ', Profilbilder ebenfalls' : ', Profilbilder sofort; andere Spieler können sie melden'}. Ersetzte Bilder werden gelöscht, abgelehnte sofort unkenntlich gemacht und nach 30 Tagen ganz entfernt. Beim Entfernen oder bei der Kontolöschung verschwinden deine Bilder.</li>
  <li><b>Sicherheit:</b> gekürzte, gesalzene Hashes deiner letzten IP-Adressen (die Adresse selbst wird nicht gespeichert); für die Erkennung von Mehrfachkonten und Bots ebenfalls nur Hashes von Verbindungs- und Gerätemerkmalen. Sitzungen werden als Hash des Anmelde-Tokens gespeichert.</li>
  <li><b>Gemeinsamer Anschluss:</b> Spielt ein anderes Konto vom selben Anschluss (z. B. Familie, WG, Schule), siehst du nur einen Hinweis – nie, wer es ist. Beantragst du eine Freigabe, werden der Hash des Anschlusses, der gewählte Grund und dein kurzer Text gespeichert, solange die Kennungen aufbewahrt werden (${days(g.guardKeepDays ?? 30)}). Gibt die Spielleitung frei, speichert sie das Kontenpaar oder den Anschluss-Hash mit Bezeichnung (z. B. „Schule“) und Frist (bis Saisonende, 30 Tage oder unbefristet) – bis die Frist endet oder die Freigabe aufgehoben wird. Die IP-Adresse selbst wird nie gespeichert.</li>
  <li><b>Im Browser</b> (Local Storage, keine Cookies): dein Anmelde-Token und Anzeige-Einstellungen. Löschen kannst du sie jederzeit durch Abmelden bzw. in den Browser-Einstellungen.</li>
  ${pushPolicyLi(g) /* Team App */}
  </ul>`)}
${sec('3. Nutzungsstatistik', `<p>${g.datStats === false ? 'Die Nutzungsstatistik ist derzeit <b>abgeschaltet</b>.' : 'Damit die Spielleitung sieht, welche Teile des Spiels genutzt werden, zählt der Server <b>anonym je Tag</b>: geöffnete Ansichten und Reiter, genutzte Funktionen, Anzahl aktiver Spieler, Sitzungsdauer in groben Klassen und den Gerätetyp (Handy oder Desktop). Gespeichert werden nur Tageszähler – nie, wer etwas getan hat. Für den Einstiegs-Trichter (Registrierung → erste Order → wiedergekommen → Einstieg abgeschlossen) trägt dein Konto ein kleines Merkfeld, damit jeder Schritt nur einmal zählt.'} Tageszähler werden nach ${days(g.datStatsKeepDays)} gelöscht.</p>`)}
${sec('4. Umfrage am Saisonende', `<p>Freiwillig und höchstens einmal je Saison. Deine Antworten werden <b>ohne Bezug zu deinem Konto</b> gespeichert (nur Saison und Monat). Damit niemand doppelt teilnimmt, wird getrennt davon ein Hash aus Konto und Saison abgelegt, der sich nicht mit den Antworten verbinden lässt. E-Mail-Adressen, Links und Telefonnummern in Freitexten werden automatisch unkenntlich gemacht. Antworten werden nach ${days(g.datSurveyKeepDays)} gelöscht.</p>`)}
${sec('5. Sprachmodell (KI-Funktionen)', llm.on
    ? `<p>Einige Funktionen (Börsencoach und Hilfe-Chat, Saisonrückblick in Worten, Börsenzeitung, Firmenmeldungen, Rivalen und Bevölkerung) lassen Texte von einem Sprachmodell formulieren. Es ist angebunden über <b>${escH(llm.host || 'eine eingestellte Adresse')}</b>${llm.local ? ' – im eigenen Netz des Betreibers, die Daten verlassen den Server-Standort nicht' : ' – <b>ein externer Dienst</b>; dorthin gehen die unten genannten Daten'}.</p>
      <p>Übermittelt werden Spieldaten, die für den jeweiligen Text nötig sind: bei Coach und Hilfe-Chat deine Frage sowie Kennzahlen deines Depots und deiner Trades, beim Saisonrückblick deine Saisonzahlen und dein Spielername, bei Zeitung und Meldungen Markt- und Spielereignisse (darin können Spielernamen vorkommen). Keine E-Mail-Adressen, keine Passwörter, keine privaten Nachrichten.</p>`
    : '<p>Derzeit ist <b>kein Sprachmodell</b> angebunden – alle Texte entstehen nach festen Regeln auf dem Server.</p>')}
${sec('6. Protokolle und Sicherungen', `<ul class="dat-list">
  <li><b>Server-Protokoll:</b> technische Meldungen (Start, Fehler, Datenpflege). Es enthält keine Passwörter; bei Fehlern können Spielernamen vorkommen.</li>
  <li><b>Audit-Log</b> der Spielleitung (z. B. Sperren, Einstellungen): gelöscht nach ${days(upkeep?.auditDays)}.</li>
  <li><b>Fehlerberichte:</b> gelöscht nach ${days(g.datBugDays)}.</li>
  <li><b>Private Nachrichten:</b> ${Number(upkeep?.dmDays) > 0 ? `gelöscht nach ${days(upkeep.dmDays)}` : 'bleiben, bis du oder dein Gegenüber das Konto löscht'}; gelöschte Nachrichten und Kommentare werden nach ${days(upkeep?.deletedDays)} endgültig entfernt.</li>
  <li><b>Sicherungen:</b> täglich eine Kopie der Datenbank, die letzten ${Number(backupKeep) || 7} werden aufbewahrt${upkeep?.sysBackupDir ? ` und zusätzlich auf einen zweiten Datenträger kopiert (dort ${Number(upkeep.sysBackupKeep) || 14} Kopien)` : ''}. Nach einer Kontolöschung verschwinden die Daten aus den Sicherungen, sobald diese turnusmäßig überschrieben werden.</li>
  </ul>`)}
${sec('7. Deine Rechte', `<ul class="dat-list">
  <li><b>Auskunft und Mitnahme:</b> Unter <i>Profil &amp; Einstellungen → Meine Daten</i> lädst du alle Daten zu deinem Konto als JSON-Datei herunter.</li>
  <li><b>Berichtigung:</b> E-Mail-Adresse und Einstellungen änderst du selbst im Profil.</li>
  <li><b>Löschung:</b> ${g.datSelfDelete === false ? 'Schreib der Spielleitung (Kontakt oben) – sie löscht dein Konto.' : 'Unter <i>Profil &amp; Einstellungen → Meine Daten → Konto löschen</i> (mit Passwort). Alternativ löscht die Spielleitung auf Anfrage.'} Dabei werden offene Orders storniert, laufende Battles beendet, Clan-, Fonds- und Parteimitgliedschaften abgewickelt; Journal, private Nachrichten, eigene Bilder und Coach-Notizen werden gelöscht. Kommentare und Analysen bleiben als „${escH(g.datDeletedName || DELETED_NAME)}“ stehen, in Ranglisten und Chroniken ersetzt dieser Platzhalter deinen Namen.</li>
  <li><b>Widerspruch und Beschwerde:</b> Du kannst dich jederzeit an die Spielleitung oder an eine Datenschutz-Aufsichtsbehörde wenden.</li>
  </ul>`)}
${String(g.datPolicyExtra ?? '').trim() ? sec('8. Weitere Hinweise des Betreibers', `<p>${escH(g.datPolicyExtra).replace(/\n/g, '<br>')}</p>`) : ''}
<p class="dat-policy-foot"><a class="btn small" href="/">Zurück zum Spiel</a></p>
<p class="muted small dat-policy-foot">Stand: Version ${escH(version)} · Diese Seite wird aus den aktuellen Einstellungen des Servers erzeugt.</p>
</main></body></html>`;
}
