// Spielkern: hält den Zustand, verbindet die Module (Börse, Ökonomie, Politik, Aufsicht, Battles, Fortschritt,
// Soziales), steuert den Handelstag (Vorbörse → Eröffnungsauktion → fortlaufender Handel → Schlussauktion)
// und schreibt geänderte Daten pro Takt in EINER Transaktion in die Datenbank.
// Größere Blöcke liegen in src/game/ und arbeiten auf derselben Instanz (Parameter g): persist.js (Laden, Meta-Stand,
// Speichern), day.js (Handelstag, Tagesabschluss, Saison), views.js (Ansichten), admin.js (Admin-Aktionen),
// players.js (Spielerdaten). Die Methoden hier leiten nur weiter – die öffentliche Schnittstelle von Game bleibt gleich.
import { LlmHub } from './llmhub.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { settings } from './settings.js';
import { Clock } from './calendar.js';
import { OrderBook } from './orderbook.js';
import { COMPANIES, SECTORS, INDEX_SYMBOLS } from './world.js';
import { TOPICS, REGIONS, fingerprint, similarity, einordnung } from './newsanalysis.js';
import { echoFactor } from './newsbudget.js';
import { wiboId, applyWibo, enrichNews, STILL_LABEL } from './wibonews.js';
import { styleFor } from './kistyle.js';
import { ARCHETYPES } from './bots.js';
import { equityOf, marginInfo } from './accounts.js';
import { VIOLATIONS } from './regulator.js';
import { wrapSendTo, setPrefs as setNotifyPrefs } from './notifyprefs.js';
import { noteNews } from './eink/notes.js';
import { hashPw, checkPw } from './auth.js';
import { ACHIEVEMENTS, achievementText } from './achievements.js';
import { clamp, fmt, uid, cleanText, safeUrl } from './util.js';
import * as loadSave from './game/persist.js';      // Laden, Meta-Stand, Speichern
import { migratePlayer, freshAccount } from './game/players.js';
import * as dayFlow from './game/day.js';
import { exLast, markPrice, marginPrice } from './offex.js';         // Handelstag, Tagesabschluss, Saison
import { QUOTE_PAUSE_MS } from './economy.js';   // Quote-Basis: gleitender Übergang nach Neustart/Pause
import * as views from './game/views.js';         // Ansichten für Client und Admin
import * as adminOps from './game/admin.js';      // Admin-Aktionen
import { Faults } from './faults.js';
import { FineCandles } from './finecandles.js';
import { PriceWatch } from './pricewatch.js';     // Kurs-Wächter: Kursänderung ohne Handel bei geschlossener Börse melden     // 5-Sekunden-Kerzen der letzten Stunde (nur im Speicher)

const NAME_RE = /^[\p{L}\p{N} _.-]{3,20}$/u;
const MAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const IP_SALT = uid(8);
const noop = () => {};
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CLIENT_ID_TTL = 10 * 60_000;     // so lange erkennt der Server eine wiederholte Order (gleiche clientId) wieder
const CLIENT_ID_KEEP = 50;             // höchstens so viele clientIds je Spieler

/** Auswertung einer Meldung bereinigen (kommt teils von außen bzw. aus dem Sprachmodell) */
function cleanAnalysis(a) {
  const out = { by: a?.by === 'llm' ? 'llm' : 'regeln', topics: {}, sectorImpact: {}, strength: 0.6, reasons: [] };
  if (!a) return out;
  const n1 = (x) => Math.max(-1, Math.min(1, Number(x) || 0));
  for (const k of Object.keys(TOPICS)) if (a.topics?.[k]) out.topics[k] = n1(a.topics[k]);
  for (const [k, v] of Object.entries(a.sectorImpact ?? {})) if (SECTORS[k]) out.sectorImpact[k] = n1(v);
  if (Number.isFinite(Number(a.strength))) out.strength = Math.max(0, Math.min(1, Number(a.strength)));
  out.reasons = [].concat(a.reasons ?? []).slice(0, 6).map((r) => cleanText(r, 160));
  if (a.relevant === false) out.relevant = false;
  if (a.lead === true && out.reasons.length) out.lead = true;   // reasons[0] ist der Einordnungssatz (newsanalysis.js analyze)
  // Region und Übertragungsfaktor auf Wiborien (newsanalysis.js toHome) – nur echte Meldungen
  if (REGIONS[a.region]) {
    out.region = a.region;
    out.regionBy = ['wort', 'llm', 'quelle', 'standard'].includes(a.regionBy) ? a.regionBy : 'wort';
    if (Number.isFinite(Number(a.home))) out.home = Math.max(0, Math.min(1, Number(a.home)));
  }
  return out;
}

/**
 * Buchungen, deren Gegenseite im Weltstand liegt (Firmenkasse, Firmenanleihe, Partei, Hauptversammlung …). Ohne gemeinsames
 * Speichern wäre das Geld nach einem Stromausfall weg oder doppelt da. Clan-Fonds sind eigene Konten und werden ohnehin mit
 * dem Spieler zusammen gespeichert.
 */
const WORLD_MONEY = new Set(['firm', 'firmbond', 'pact', 'campaign', 'party', 'lobby', 'tender']);
const worldMoney = (f) => WORLD_MONEY.has(f.kind) || !!f.firm || String(f.symbol).endsWith('-ANL');

export class Game {
  /**
   * @param {{store: import('./store.js').Store, broadcast?: Function, sendTo?: Function, isOnline?: Function, kick?: Function, now?: () => number}} opt
   */
  constructor({ store, broadcast, sendTo, isOnline, kick, now } = {}) {
    this.store = store;
    this.broadcast = broadcast ?? noop;
    this.sendTo = wrapSendTo(this, sendTo ?? noop);   // Live-Hinweise bringen die erlaubten Wege mit (notifyprefs.js)
    this.isOnline = isOnline ?? (() => false);
    this.kick = kick ?? noop;
    this.clock = new Clock(() => settings.game, now ?? Date.now);
    /** Wartung (Neuaufsetzen der Börse, prehistory.js): {text, since} – solange gesetzt, nimmt der Server keine Aufträge an */
    this.maintenance = null;
    /** Sprachmodell (llmhub.js): Warteschlange, Sicherung, Budgets. Ohne Modell liefert jede Anfrage null → Vorlage */
    this.llm = new LlmHub(() => settings.news, () => Date.now());
    this.llm.styler = (purpose) => styleFor(settings.game, purpose);
    this.llm.offStats = (purpose) => this.offtext?.stats(purpose) ?? null;   // Offline-Texte je Zweck (offtext/index.js)   // Ton und Länge je KI-Funktion (kistyle.js)
    this.llm.purpose('rivalen', { label: 'Rivalen (Lagebild, Notizen)', perHour: () => settings.game.rivalsLlmPerHour ?? 60 });
    this.llm.purpose('bevoelkerung', { label: 'Bevölkerung (Gesetzesreaktionen)', perHour: () => settings.game.popLlmPerHour ?? 20 });
    this.faults = new Faults();   // Fehler von Nebenmodulen und nicht endliche Zahlen (faults.js)
    this.fine = new FineCandles();
    this.repairs = { offHoursLast: Date.now(), kiTexts: Date.now(), reviewIdxStart: Date.now(), taxPots: Date.now(), weekRecap: Date.now() };   // neue Welt: einmalige Reparaturen (game/persist.js) nicht nötig
    this.pw = new PriceWatch(this);
    loadSave.load(this);
  }

  /**
   * Spielstand nach dem Neuaufsetzen oder Wiederherstellen einer Sicherung neu aus der Datenbank laden. Das Objekt
   * bleibt dasselbe (Gateway, Aktionen und Bot-Erkennung halten Verweise darauf), alle Module werden neu erzeugt.
   */
  reload() {
    this.pw?.disarm();
    this.pw = new PriceWatch(this);
    this.fine = new FineCandles();
    loadSave.load(this);
    this.phaseInfo = null;
  }

  get cfg() { return settings.game; }

  // ================================================================ Persistenz
  markDirty(obj) {
    if (!obj) return;
    if (this.players.get(obj.id) === obj) { this.dirtyPlayers.add(obj.id); this.changedOwners.add(obj.id); }
    else if (this.battleAccounts.get(obj.id) === obj) { this.dirtyAccounts.add(obj.id); this.changedOwners.add(obj.owner); }
  }

  recordFill(f) {
    this.pendingFills.push({ ...f, season: this.season.n });
    if (worldMoney(f)) this.metaNow = true;   // Gegenseite steht im Weltstand: beides in derselben Transaktion speichern (game/persist.js)
    this.tax?.onFill(f);          // Abgeltungsteuer einbehalten/erstatten (setzt f.tax)
    this.holdings?.noteFill(f);   // Meldeschwellen am Ende des Takts prüfen
    this.exp?.goals.noteFill(f);  // Saisonziele (seasongoals.js)
    this.diag?.onFill(f);         // Geldströme je Buchungsart (diaglog.js)
    this.clubs?.noteFill(f);      // Vorlaufhandel: eigene Ausführungen der Fondsmanager (clubs.js)
    try { this.npcStrat?.noteFill?.(f); } catch (e) { console.warn('[strategie]', e.message); }   // Wette auf die Wende: Kauf im Niedergang (npcstrat.js)
    try { this.pAct?.noteFill?.(f); } catch (e) { console.warn('[kampagne]', e.message); }       // Sperre einer Aktionärskampagne (playeractivist.js)
  }

  metaSnapshot(opts) { return loadSave.metaSnapshot(this, opts); }

  /** Eine Transaktion mit allen Änderungen seit dem letzten Takt */
  flush(force = false) { return loadSave.flush(this, force); }

  drainChanged() { const out = [...this.changedOwners]; this.changedOwners.clear(); return out; }

  // ================================================================ Spieler & Anmeldung
  #ipHash(ip) { return createHash('sha256').update(`${IP_SALT}|${ip}`).digest('hex').slice(0, 16); }

  noteIp(p, ip) {
    if (!ip) return;
    const h = this.#ipHash(ip);
    p.ips = [h, ...(p.ips ?? []).filter((x) => x !== h)].slice(0, 5);
    p.lastSeen = Date.now();
    this.markDirty(p);
    this.multi?.noteIp(p, ip);   // Mehrfachkonten (multiacct.js): Hash mit eigenem, dauerhaftem Salz
  }

  /**
   * Spielen zwei Konten vom selben Anschluss? Grundlage aller Sperren wegen gleichen Anschlusses (Einladungs-Bonus,
   * Börsenaufsicht „multiaccount“, Firmenverträge, Aktionärsanträge, Abwerben). Hat die Spielleitung den Anschluss des
   * Paars freigegeben (multiacct.js: Paar oder ganzer Anschluss), gilt er hier nicht mehr als gemeinsam.
   */
  sharedIp(a, b) {
    return this.sharedIpRaw(a, b) && !this.multi?.ipCleared?.(a, b);
  }

  /** gleicher Anschluss ohne Rücksicht auf Freigaben */
  sharedIpRaw(a, b) {
    const pa = this.players.get(a), pb = this.players.get(b);
    return !!pa && !!pb && (pa.ips ?? []).some((h) => (pb.ips ?? []).includes(h));
  }

  async register({ name, password, email, invite } = {}, ip = null) {
    if (!this.cfg.registrationOpen) throw new Error('Registrierung ist derzeit geschlossen');
    name = cleanText(name, 20);
    if (!NAME_RE.test(name)) throw new Error('Name: 3–20 Zeichen (Buchstaben, Ziffern, Leerzeichen, _ . -)');
    if (String(password ?? '').length < 8) throw new Error('Passwort: mindestens 8 Zeichen');
    email = cleanText(email, 120);
    if (email && !MAIL_RE.test(email)) throw new Error('Ungültige E-Mail-Adresse');
    if (this.byName(name)) throw new Error('Name ist bereits vergeben');
    this.invites.beforeRegister(invite);             // „nur mit Einladung“: ohne gültigen Code abgelehnt
    const pw = await hashPw(String(password));
    if (this.byName(name)) throw new Error('Name ist bereits vergeben');
    const inv = this.invites.beforeRegister(invite);  // nach dem Hashen erneut (Code kann inzwischen aufgebraucht sein)
    const p = {
      id: `p:${uid(6)}`, name, pw, email, isAdmin: false, banned: false, joined: Date.now(), lastSeen: Date.now(),
      elo: 1000, battleStats: { w: 0, l: 0, d: 0 }, achievements: [], seasonsPlayed: 1, bestReturn: 0,
      ...freshAccount(this),
    };
    this.players.set(p.id, p);
    migratePlayer(this, p);
    this.onb.start(p);
    this.unl.start(p);   // neue Konten starten gestuft (unlocks.js)
    this.noteIp(p, ip);
    this.markDirty(p);
    this.log('player', `${name} ist dem Markt beigetreten`);
    this.social.notify(p.id, { kind: 'welcome', title: 'Willkommen bei WiBoSim!', text: `Du startest mit ${fmt(this.cfg.startCash)} €. Der kurze Rundgang zeigt dir mit vier Karten das Wichtigste.`, action: { tutorial: true } });
    const invited = this.invites.afterRegister(p, inv);
    return { player: p, token: this.sessions.create(p.id), invite: invited };
  }

  /** nach zu vielen Fehlversuchen (auth.js) ablehnen */
  #checkLoginLock(name, ip) {
    const wait = this.sessions.lockedFor(name, ip);
    if (wait > 0) { const n = wait > 90_000 ? Math.ceil(wait / 60_000) : Math.ceil(wait / 1000); throw new Error(`Zu viele Fehlversuche – bitte ${n} ${wait > 90_000 ? 'Minuten' : n === 1 ? 'Sekunde' : 'Sekunden'} warten`); }
  }

  async login(name, password, ip = null) {
    this.#checkLoginLock(name, ip);
    const p = this.byName(name);
    const ok = p ? await checkPw(password, p.pw) : await checkPw(password, 'x:00').catch(() => false);
    if (p?.rival) { this.sessions.failed(name, ip); throw new Error('Name oder Passwort falsch'); }
    if (!p || !ok) { this.sessions.failed(name, ip); throw new Error('Name oder Passwort falsch'); }
    if (p.banned) throw new Error('Dieses Konto ist gesperrt');
    this.sessions.succeeded(name, ip);
    this.noteIp(p, ip);
    return { player: p, token: this.sessions.create(p.id) };
  }

  /** Laufzeitobjekt eines Wertpapiers (feste Werte, Börsengänge); sv = gespeicherter Stand */
  makeStock(c, sv = null) {
    const price = sv?.last ?? c.price;
    // Aktiensplits (splits.js): Gesamtfaktor seit der Erstnotiz – Ausgangskurs, Ausgangszahl und Ausgabepreis bereinigen
    const F = sv?.splitF > 0 ? sv.splitF : 1;
    return {
      ...c,
      ...(F !== 1 ? { price: c.price / F, ...(c.ipo ? { ipo: { ...c.ipo, price: c.ipo.price / F, rawPrice: c.ipo.price } } : {}) } : {}),
      splitF: F,
      fair: sv?.fair ?? price, last: price, prevClose: sv?.prevClose ?? price, close: sv?.close ?? price,
      open: sv?.open ?? price, high: sv?.high ?? price, low: sv?.low ?? price,
      volume: sv?.volume ?? 0, turnover: sv?.turnover ?? 0, turnoverAvg: sv?.turnoverAvg ?? 1e6,
      candles: sv?.candles ?? [], book: new OrderBook(c.symbol), tape: Array.isArray(sv?.tape) ? sv.tape.map(({ player, ...t }) => t) : [],   // ältere Spielstände: Spielerkennzeichen entfernen
      // Orderfluss des laufenden Tags und letzte Umsätze (mitgespeichert, game/persist.js); fehlende Arten mit 0
      flow: Object.fromEntries(Object.keys(ARCHETYPES).map((k) => [k, Number(sv?.flow?.[k]) || 0])), playerFlow: Number(sv?.playerFlow) || 0, flowPrev: sv?.flowPrev ?? null,
      instJob: null, mmInv: sv?.mmInv ?? 0, imp: sv?.imp ?? 0, toxic: 0, hDay: sv?.hDay ?? 1, ...(Number.isFinite(sv?.hx) ? { hx: sv.hx } : {}), mis: sv?.mis ?? 0,
      fv: null, fund: sv?.fund ?? null, refAuction: sv?.refAuction ?? price, volaEndsAt: sv?.volaEndsAt ?? 0, indicative: null,
      lastAuction: sv?.lastAuction ?? null, lend: sv?.lend ?? { recalled: 0 }, shortUsed: 0,
      shares: sv?.shares ?? c.shares, baseShares: c.shares * F, asset: sv?.asset ?? null, control: sv?.control ?? null, seeded: !!sv,
      eveImp: Number.isFinite(sv?.eveImp) ? sv.eveImp : 0,
      qd: Number.isFinite(sv?.qd) ? sv.qd : 0,   // Quote-Basis: noch nicht nachvollzogene Modellbewegung (economy.stepQuotes)
      ah: sv?.ah?.venue ? { venue: sv.ah.venue, ts: sv.ah.ts ?? 0 } : null,   // außerbörslicher Kurs (offex.js)
      // Nachrichtendeckel der laufenden Schließzeit (economy.#closedNews, Schlüssel = letzter Handelsschluss)
      ...(sv?.closedNews?.key ? { closedNews: { key: sv.closedNews.key, sum: Number(sv.closedNews.sum) || 0, closed: Number(sv.closedNews.closed) || 0 } } : {}),
      ...(sv?.mmState?.mid > 0 ? { mmState: { mid: sv.mmState.mid, half: sv.mmState.half ?? 0, ticks: 0 } } : {}),
      delisted: sv?.delisted ?? null,   // von der Börse genommen (delist.js): bleibt für Journal und Historie auflösbar
      ...(sv?.strat?.kind ? { strat: sv.strat } : {}),   // Strategie, Vorstand, Lebenszyklus der NPC-Firma (npcstrat.js)
    };
  }

  /** computergesteuerten Rivalen anlegen (rivals.js) – gleiches Startkapital, gleiche Regeln */
  createRival({ name, pw, rival }) {
    const p = {
      id: `r:${rival.char}:${uid(3)}`, name, pw, email: '', isAdmin: false, banned: false, joined: Date.now(), lastSeen: Date.now(),
      elo: 1000, battleStats: { w: 0, l: 0, d: 0 }, achievements: [], seasonsPlayed: 1, bestReturn: 0, rival,
      ...freshAccount(this),
    };
    this.players.set(p.id, p);
    migratePlayer(this, p);
    p.notify = Object.fromEntries(Object.keys(p.notify).map((k) => [k, false]));
    this.markDirty(p);
    return p;
  }

  logout(token) { this.sessions.revoke(token); }

  byName(name) {
    const n = String(name ?? '').trim().toLowerCase();
    if (!n) return null;
    for (const p of this.players.values()) if (p.name.toLowerCase() === n) return p;
    return null;
  }

  byToken(token) {
    const id = this.sessions.resolve(token);
    const p = id && this.players.get(id);
    return p && !p.banned ? p : null;
  }

  async updateProfile(p, { email, notify: nt, notifyPrefs, password, oldPassword, novice } = {}, ip = null) {
    let token = null;
    if (email !== undefined) {
      const e = cleanText(email, 120);
      if (e && !MAIL_RE.test(e)) throw new Error('Ungültige E-Mail-Adresse');
      p.email = e;
    }
    if (nt && typeof nt === 'object') for (const k of Object.keys(p.notify)) if (k in nt) p.notify[k] = !!nt[k];
    if (novice !== undefined) p.novice = !!novice;
    if (notifyPrefs !== undefined) setNotifyPrefs(p, notifyPrefs);
    if (password) {
      // Fehlversuche zählen wie beim Anmelden: Mit einer gestohlenen Sitzung ließe sich das Passwort sonst durchprobieren.
      // Eigener Zähler: Fremde Anmeldeversuche auf den Namen sperren den Angemeldeten nicht aus
      const key = `pw:${p.id}`;
      this.#checkLoginLock(key, ip);
      if (!(await checkPw(oldPassword, p.pw))) { this.sessions.failed(key, ip); throw new Error('Altes Passwort falsch'); }
      this.sessions.succeeded(key, ip);
      if (String(password).length < 8) throw new Error('Passwort: mindestens 8 Zeichen');
      p.pw = await hashPw(String(password));
      this.sessions.revokeAll(p.id);          // alle anderen Sitzungen abmelden
      token = this.sessions.create(p.id);
    }
    this.markDirty(p);
    return { profile: this.profile(p), token };
  }

  claimAdmin(p, code) {
    if (!this.setupCode) throw new Error('Es gibt bereits einen Admin');
    // Raten erschweren: höchstens 5 Fehlversuche je Spieler in 15 Minuten
    this.claimFails ??= new Map();
    const f = this.claimFails.get(p.id);
    if (f && f.n >= 5 && Date.now() - f.ts < 15 * 60_000) throw new Error('Zu viele Fehlversuche – bitte 15 Minuten warten');
    const a = Buffer.from(String(code ?? '').trim()), b = Buffer.from(this.setupCode);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      const n = f && Date.now() - f.ts < 15 * 60_000 ? f.n + 1 : 1;
      this.claimFails.set(p.id, { n, ts: Date.now() });
      throw new Error('Einrichtungscode falsch');
    }
    this.claimFails.delete(p.id);
    p.isAdmin = true;
    this.setupCode = null;
    this.markDirty(p);
    this.store.audit(p.name, 'claimAdmin', 'Admin per Einrichtungscode');
    this.log('admin', `${p.name} ist jetzt Admin`);
    return this.profile(p);
  }

  profile(p) { return views.profile(this, p); }

  unlock(p, id) {
    if (!p || !this.players.has(p.id) || p.achievements.includes(id) || !ACHIEVEMENTS[id]) return;
    p.achievements.push(id);
    if (p.seasonAch?.n !== this.season.n) p.seasonAch = { n: this.season.n, ids: [] };
    p.seasonAch.ids.push(id);   // Erfolge dieser Saison (Saisonrückblick)
    if (!p.rival) (p.achNew ??= []).push(id);   // für „Mein Tag“ (Abholen), bis der Spieler ihn quittiert
    const a = ACHIEVEMENTS[id];
    this.markDirty(p);
    this.sendTo(p.id, { type: 'achievement', achievement: { id, ...a } });
    this.log('achievement', `${p.name} erhält „${a.title}“`);
    this.prog.addXp(p, 25);
    this.social.notify(p.id, { kind: 'achievement', title: `Neuer Erfolg: ${a.title}`, text: achievementText(a), email: 'achievements' });
    try { this.pai?.certificate(p, id); } catch (e) { console.warn('[urkunde]', e.message); }   // Urkunde bei seltenen Erfolgen (playerai.js)
  }

  notify(pid, n) { this.social.notify(pid, n); }

  // ================================================================ Konten
  /** Bewertungskurs (offex.js markPrice): im Abend-/Wochenendhandel die Mitte des Market Makers statt des letzten Abschlusses */
  priceOf = (sym) => markPrice(this, this.stocks.get(sym));
  /** Kurs für Margin und Kaufkraft (offex.js marginPrice): nie günstiger als der letzte Kurs */
  marginPriceOf = (sym, qty) => marginPrice(this, this.stocks.get(sym), qty);
  account(id) { return this.players.get(id) ?? this.battleAccounts.get(id) ?? null; }
  ownerOf(acc) { return acc.owner ?? acc.id; }
  allAccounts() { return [...this.players.values(), ...this.battleAccounts.values()]; }
  /** Depotwert; beim Hauptdepot zählen Clan-Fondsanteile mit (Ranglisten, Saisonrendite) – Margin nicht */
  equity(acc) { return equityOf(acc, this.priceOf) + (this.derivs?.value(acc) ?? 0) + (acc.owner ? 0 : (this.clubs?.unitsValue(acc.id) ?? 0) + (this.firm?.equityOf(acc.id) ?? 0)); }
  /**
   * Wertungs-Depotwert (Saisonrangliste, Ligen, Clan-Rangliste, klassische Battles): Depotwert minus latenter Steuer
   * (tax.latent). Wer Gewinne realisiert, hat die Steuer schon bezahlt; wer sie liegen lässt, bekommt sie hier fiktiv
   * abgezogen. Battle-Depots und Clan-Fonds sind steuerfrei (latent = 0), ebenso Saisons ohne Steuer.
   */
  rankEquity(acc) { return this.equity(acc) - (this.tax?.latent(acc) ?? 0); }
  /** Margin: Hebelprodukte zählen zum Eigenkapital (zum Geldkurs), aber nicht als Sicherheit für Leerverkäufe */
  margin(acc) {
    const m = marginInfo(acc, this.marginPriceOf, this.cfg);
    const dv = acc.derivs && this.derivs ? this.derivs.value(acc) : 0;
    if (dv) { m.equity += dv; m.derivValue = dv; }
    return m;
  }
  /** frei verfügbares Geld: Kaufkraft (ohne gebundene Leerverkaufserlöse) abzüglich offener Kauforders */
  freeCash(acc) { return this.margin(acc).buyingPower - this.ex.reserved(acc).cash; }

  /**
   * 'main' | 'battle' | 'fund' → Kontoobjekt des Spielers. Mit `accountId` (Konto, das das Orderticket gezeigt hat)
   * wird geprüft, dass es noch dasselbe Konto ist: Ist das Battle inzwischen beendet oder ein neues gestartet, wird die
   * Order abgelehnt – nie still in ein anderes Depot umgeleitet.
   */
  resolveAccount(p, which, accountId = null) {
    let acc;
    if (!which || which === 'main') acc = p;
    else if (which === 'fund') acc = this.clubs.managedFund(p);
    else {   // 'battle' (ältere Aufrufer übergeben auch die Konto-ID des Battle-Depots)
      const bt = this.bat.active(p.id);
      const accId = bt && (bt.a === p.id ? bt.aAcc : bt.bAcc);
      acc = accId && this.battleAccounts.get(accId);
      if (!acc) throw new Error(accountId ? 'Das Battle ist beendet – das Battle-Depot gibt es nicht mehr. Die Order wurde nicht ausgeführt (auch nicht im Hauptdepot).' : 'Kein aktives Battle-Depot');
    }
    if (accountId != null && accountId !== '' && String(accountId) !== String(acc.id)) {
      throw new Error(which === 'battle' ? 'Das Battle-Depot im Orderticket gehört zu einem beendeten Battle. Die Order wurde nicht ausgeführt – bitte das Konto im Ticket prüfen.'
        : 'Das Konto im Orderticket ist nicht mehr aktuell. Die Order wurde nicht ausgeführt – bitte das Konto im Ticket prüfen.');
    }
    return acc;
  }

  portfolio(acc) { return views.portfolio(this, acc); }

  /**
   * Order platzieren. Mit `clientId` (vom Client je Order erzeugt) wird eine Wiederholung derselben Order –
   * z. B. nach Verbindungsabbruch ohne Antwort – erkannt: Statt erneut zu platzieren, kommt die gespeicherte
   * Antwort (mit `duplicate: true`) zurück. Abgelehnte Orders werden nicht gespeichert und dürfen erneut versucht werden.
   */
  placeOrder(p, o) { return this.#dedup(p, o, () => this.ex.place(p, o)); }
  /** Hebelprodukt beim Emittenten kaufen/verkaufen – mit derselben clientId-Erkennung wie Orders */
  placeDeriv(p, o) { return this.#dedup(p, o, () => this.derivs.order(p, o), 'd:'); }

  #dedup(p, o, run, ns = '') {
    if (p.banned) throw new Error('Konto gesperrt');
    if (this.maintenance) throw new Error(this.maintenance.text);
    const cid = typeof o?.clientId === 'string' && CLIENT_ID_RE.test(o.clientId) ? ns + o.clientId : null;
    if (!cid) return run();
    const t = this.clock.now();
    let seen = this.orderClientIds.get(p.id);
    if (!seen) { seen = new Map(); this.orderClientIds.set(p.id, seen); }
    for (const [k, e] of seen) { if (t - e.ts > CLIENT_ID_TTL) seen.delete(k); else break; }   // Einfügereihenfolge = zeitlich
    const hit = seen.get(cid);
    if (hit) return { ...hit.order, duplicate: true };
    const order = run();
    seen.set(cid, { ts: t, order });
    while (seen.size > CLIENT_ID_KEEP) seen.delete(seen.keys().next().value);
    return order;
  }

  cancelOrder(p, id) { return this.ex.cancel(p, id); }

  // ================================================================ Aufsicht
  findings(list) {
    if (!this.cfg.regulatorEnabled) return;
    for (const f of list ?? []) {
      const p = this.players.get(f.owner);
      if (!p) continue;
      if (this.cases.find((c) => c.owner === p.id && c.kind === f.kind && Date.now() - c.ts < 60_000)) continue;
      p.compliance.cases++;
      let fine = 0;
      if (p.compliance.cases === 1) p.compliance.warnings++;
      else {
        fine = Math.round(Math.max(0, this.equity(p)) * this.cfg.fineRate * Math.min(5, p.compliance.cases - 1));
        p.cash -= fine; p.realized -= fine;
        p.compliance.fines++; p.compliance.finedTotal += fine;
        if (fine) this.recordFill({ ts: Date.now(), owner: p.id, account: p.id, symbol: '-', side: 'fee', qty: 0, price: 0, fee: fine, realized: -fine, kind: 'fine' });
      }
      const c = { id: uid(4), ts: Date.now(), owner: p.id, name: p.name, kind: f.kind, text: VIOLATIONS[f.kind], detail: f.detail, fine };
      this.cases.unshift(c);
      if (this.cases.length > 300) this.cases.pop();
      this.markDirty(p);
      this.metaDirty = true;
      const txt = `Aufsicht: ${fine ? `Bußgeld ${fmt(fine)} € gegen` : 'Verwarnung für'} ${p.name} – ${VIOLATIONS[f.kind]}`;
      this.log('regulator', txt);
      this.sendTo(p.id, { type: 'regulator', case: c, text: txt });
      this.social.notify(p.id, { kind: 'regulator', title: fine ? `Bußgeld ${fmt(fine)} €` : 'Verwarnung der Börsenaufsicht', text: `${VIOLATIONS[f.kind]}: ${f.detail}` });
      if (f.kind === 'battle') this.bat.annul(this.bat.active(p.id), 'Handel zwischen den Gegnern');
    }
  }

  // ================================================================ Takt & Handelstag
  /** Ein Takt. Gespeichert wird auch dann, wenn ein Schritt scheitert: Der Fehler geht danach weiter an server/tick.js. */
  tick() {
    let err = null;
    try { this.#steps(); } catch (e) { err = e; }
    try { this.flush(); } catch (e) { if (!err) throw e; console.error('[speichern]', e.message); }
    if (err) throw err;
  }

  /**
   * Schritte eines Takts. Kernschritte (Tagesablauf, Kursmodell, Börse, Saisonende) melden Fehler laut: Sie brechen den Takt
   * ab, denn ohne sie wäre der Handel falsch. Nebenmodule laufen einzeln abgesichert (faults.js).
   */
  #steps() {
    const now = this.clock.now();
    const dt = this.lastTickAt ? clamp(now - this.lastTickAt, 0, this.maxTickDtMs ?? 60_000) : this.cfg.tickMs;
    // Erster Takt nach dem Start (Neustart) oder nach einer Pause des Takts: Quoten ziehen gleitend nach (economy.stepQuotes)
    if (!this.lastTickAt || now - this.lastTickAt > Math.max(QUOTE_PAUSE_MS, 3 * this.cfg.tickClosedMs)) this.econ.startGlide();
    this.lastTickAt = now;
    this.tickCount++;
    this.causes.set(null);
    dayFlow.phaseMachine(this, now);
    // Meldungen aus Feeds und Admin kommen zwischen den Takten an: Ihre Kurswirkung gilt erst hier, am Taktanfang vor dem
    // Handel der Market Maker (ex.tick) – so stellen sie ihre Quotes im selben Takt neu, und niemand kann zwischen
    // Neubewertung und neuer Quote zum alten Kurs handeln (Latenzfenster). Gesendet wird die Meldung erst danach.
    this.faults.run('meldungen', () => this.drainNews());
    this.causes.set(null);
    try { this.press?.tick(now); } catch (e) { console.warn('[presse]', e.message); }   // Zeitung nach Kalender: Wochenende, Sonntag, Feiertag, Morgen (press.js)
    try { this.pw.tick(); } catch (e) { console.warn('[kurswächter]', e.message); }
    this.econ.step(dt, this.market.phase === 'continuous', this.afterHours());
    this.econ.stepQuotes(dt);
    try { this.energy.tick(dt, this.market.phase === 'continuous'); } catch (e) { console.warn('[energie]', e.message); }
    // Gasspeicher: echter Messwert, wenn vorhanden – das Spielmodell läuft im Handel schrittweise darauf zu (assets.js)
    if (this.market.phase === 'continuous') { try { this.assets.syncStorage(this.clock.dayFraction(dt)); } catch (e) { console.warn('[gasspeicher]', e.message); } }
    try { this.merger.tick(); } catch (e) { console.warn('[fusion]', e.message); }
    // Abstimmungsende, gebündelte Neubewertung nach Spielerstimmen und Beschlüsse der Hauptversammlung verschieben faire
    // Kurse: vor dem Handel der Market Maker, damit Quotes und Hebelprodukte im selben Takt folgen (früher einen Takt später)
    this.faults.run('regierung', () => this.gov.tick());
    this.faults.run('politik', () => this.pol.tick());
    this.faults.run('hv', () => this.agm.tick());
    this.causes.set(null);
    this.ex.tick(dt);
    try { this.health?.tick(now); } catch (e) { console.warn('[marktgesundheit]', e.message); }   // nur messen (markthealth.js)
    try { this.derivs.tick(); } catch (e) { console.warn('[hebel]', e.message); }
    this.faults.run('battle', () => this.bat.tick());
    this.faults.run('tipps', () => this.predict.tick());
    this.faults.run('feierabend', () => this.after.tick(dt));
    try { this.draw?.tick(); } catch (e) { console.warn('[linienalarm]', e.message); }
    this.faults.run('clans', () => this.clubs.tick());
    this.faults.run('turnier', () => this.tour.tick());
    this.faults.run('ereignisse', () => this.evt.tick());
    this.faults.run('rivalen', () => this.rivals.tick());
    this.faults.run('bühne', () => this.stage.tick());
    if (this.tickCount % 10 === 0) this.faults.run('fortschritt', () => dayFlow.periodic(this));
    if (this.tickCount % 10 === 5) { try { this.story.tick(); } catch (e) { console.warn('[geschichte]', e.message); } }
    if (this.tickCount % 5 === 0) this.faults.run('rangliste', () => this.prog.refresh());
    if (this.tickCount % 30 === 0) this.faults.run('aufsicht', () => this.reg.cleanup());
    if (this.tickCount % 300 === 0) this.faults.run('abwesenheit', () => this.exp?.away?.mark());   // „Während du weg warst“: Zwischenstand gegen Absturz (away.js)
    this.faults.run('beteiligungen', () => this.holdings.flush());
    try { this.bundle?.tick(now); } catch (e) { console.warn('[sammelmeldung]', e.message); }
    if (this.market.phase === 'closed' && now >= this.season.endsAt) this.endSeason();
  }

  // ================================================================ Saison
  endSeason() { return dayFlow.endSeason(this); }

  /**
   * Neuaufsetzen der Börse (prehistory.js): alle Depots wie zu einem Saisonstart zurücksetzen – Hebelprodukte und
   * Clan-Fonds ausbuchen, Orders und Battles beenden –, aber ohne Rückblick und Ligawertung der abgebrochenen Saison.
   */
  resetAccountsForRestart() { return dayFlow.resetAccountsForRestart(this); }

  // ================================================================ Nachrichten & Ereignisse
  /**
   * Meldung von außerhalb des Takts (Nachrichtenfeed, simulierte Meldungen, Admin): vormerken, addNews läuft am Anfang des
   * nächsten Takts (drainNews) – Kurswirkung und Versand also erst, wenn die Market Maker im selben Takt nachziehen.
   */
  queueNews(n) {
    if (!n) return;
    (this.newsQueue ??= []).push(n);
    if (this.newsQueue.length > 300) this.newsQueue.splice(0, this.newsQueue.length - 300);
  }
  /** vorgemerkte Meldungen einspielen (game.tick, vor dem Handel der Market Maker) */
  drainNews() {
    const q = this.newsQueue;
    if (!q?.length) return 0;
    this.newsQueue = [];
    for (const n of q) { try { this.addNews(n); } catch (e) { console.warn('[nachricht]', e.message); } }
    return q.length;
  }

  addNews(n, applyImpact = true) {
    // echte Meldungen: eigene Kennung ohne Link und Schlagzeile (wibonews.js) – das Original bleibt im Server
    if (n.real) n.id = wiboId(n.id ?? n.title);
    // erster Abruf eines Feeds (Start, Neustart): nur anzeigen, nie Kurse bewegen (news.js newsItem quiet)
    if (n.real && n.quiet) applyImpact = false;
    if (this.news.some((x) => x.id === n.id) || (n.real && this.wibo?.knows(n.id))) return;
    n.title = cleanText(n.title, 300);
    n.source = cleanText(n.source, 80);
    n.url = safeUrl(n.url);
    n.sectors = (n.sectors ?? []).filter((x) => SECTORS[x]);
    n.analysis = cleanAnalysis(n.analysis);
    // Dieselbe Geschichte aus mehreren Quellen: Folgemeldungen wirken deutlich schwächer
    let storyId = null;
    if (n.real) {
      n.weight = Math.max(0.3, Math.min(1, Number(n.weight) || 1));
      if (this.cfg.newsBudget) {
        const st = this.newsBudget.story(n, Date.now());
        storyId = st.first;
        if (st.echo > 0) { n.analysis.followUp = true; n.analysis.echo = st.echo; n.analysis.sources = st.sources; }
      } else {
        const fp = fingerprint(n.title);
        const since = Date.now() - 12 * 3_600_000;
        const origOf = (x) => (x.wibo ? this.wibo?.log.find((l) => l.id === x.id)?.title ?? x.title : x.title);
        const first = this.news.findLast((x) => x.real && x.ts >= since && similarity(fp, fingerprint(origOf(x))) >= 0.45);
        if (first) n.analysis.followUp = true;
        storyId = first ? first.id : n.id;
      }
    } else delete n.weight;
    // Folgemeldung: nie mehr Werte und nie stärker als die erste Meldung, Richtung der Geschichte bleibt (#alignFollowUp)
    const fx = this.storyFx ??= new Map();
    const orig = n.real && n.analysis.followUp ? fx.get(storyId) ?? null : null;
    if (n.real && n.analysis.followUp) this.#alignFollowUp(n, orig);
    // klares Unterthema ohne Wirkung der Auswertung („Lufthansa streicht Flüge“): kleine Wirkung auf Stimmung und Branche (wibonews.js)
    if (n.real && !n.quiet && !n.analysis.followUp && this.wibo) enrichNews(n);
    const topical = Object.keys(n.analysis.topics ?? {}).length > 0;
    // Wirkungsbudget: je Thema, Branche und Börsenstimmung sättigt die Wirkung über 6 h (mehr Quellen ≠ mehr Ausschläge)
    if (applyImpact && n.real && this.cfg.newsBudget && (n.sentiment || topical)) n.analysis.damp = this.#newsDamp(n);
    const record = n.real && !n.analysis.followUp ? {} : null;
    // Wiborien-Fassung (wibonews.js): übertragen, als Lagemeldung verallgemeinert oder unsichtbar („still“)
    const raw = n.real ? { title: n.title, source: n.source, url: n.url } : null;
    const wb = raw && this.wibo ? this.wibo.convert(n, { followUp: !!n.analysis.followUp }) : null;
    delete n.wiboDraft;
    if (applyImpact && (n.sentiment || topical)) {
      const opts = { record, cap: n.real && n.analysis.followUp ? orig?.impacts ?? {} : null, reframed: !!n.analysis.reframed };
      const cause = wb ? (wb.merged?.title ?? (wb.kind === 'still' ? STILL_LABEL : wb.title)) : n.title;
      n.affected = this.causes.with(`Nachricht: ${cause}`, () => this.econ.newsImpact(n, opts));
      if (opts.cap) n.affected = n.affected.filter((sym) => orig?.affected?.includes(sym));
    }
    if (record && storyId) {
      const now = Date.now();
      for (const [k, v] of fx) if (v.ts < now - 12 * 3_600_000) fx.delete(k);
      if (fx.size > 500) fx.delete(fx.keys().next().value);
      fx.set(storyId, { ts: now, sentiment: n.sentiment ?? 0, topics: { ...n.analysis.topics }, sectors: [...n.sectors], sectorImpact: { ...n.analysis.sectorImpact },
        impacts: record, affected: [...(n.affected ?? [])] });
    }
    // Einordnungssatz: nur eine Branche nennen, deren Werte die Meldung tatsächlich bewegt hat
    if (n.analysis.lead && n.analysis.by === 'regeln') this.#leadSentence(n);
    if (wb) {
      // Original nur für die Auswertung im Server (Firmenmeldungen, Börsengänge, Diagnose) und das Admin-Protokoll
      this.wibo.note(n.id, raw, wb, n.ts ?? Date.now());
      const rawView = { ...n, title: raw.title, source: raw.source, url: raw.url };
      try { this.npcRss?.onNews(rawView); } catch (e) { console.warn('[firmenmeldung]', e.message); }   // echte Firmenmeldung → fiktive Firma (npcrss.js)
      if (wb.kind === 'still') {
        this.metaDirty = true;
        this.ipo?.onNews(rawView, null);   // Börsengang nach echtem Vorbild auch ohne eigene Meldung (ohne Schlagzeile)
        try { this.diag?.onNews({ ...n, title: STILL_LABEL, source: raw.source }); } catch (e) { console.warn('[diagnose]', e.message); }
        return;
      }
      applyWibo(n, wb, raw);
      this.ipo?.onNews(rawView, n.title);
    }
    if (n.real) this.pol.noteNews(n.title);
    try { this.firmPress?.onNews?.(n); } catch (e) { console.warn('[firmenpresse]', e.message); }   // Verweis auf die Mitteilung der Firma (firmpress.js)
    this.news.unshift(n);
    if (this.news.length > 100) this.news.pop();
    this.metaDirty = true;
    this.broadcast({ type: 'news', news: n });
    try { this.imagegen?.onNews(n); } catch (e) { console.warn('[bildmodell]', e.message); }   // Foto vom Bildmodell bestellen (imagegen.js; sonst gezeichnetes Bild)
    this.rivals.onNews(n);
    if (!wb) {
      this.ipo?.onNews(n);
      try { this.npcRss?.onNews(n); } catch (e) { console.warn('[firmenmeldung]', e.message); }   // echte Firmenmeldung → fiktive Firma (npcrss.js)
    }
    try { this.press?.onNews(n); } catch (e) { console.warn('[presse]', e.message); }
    try { this.diag?.onNews(raw ? { ...n, source: raw.source } : n); } catch (e) { console.warn('[diagnose]', e.message); }   // Nachrichtenwirkung (diaglog.js)
    try { noteNews(this, n); } catch (e) { console.warn('[infomonitor]', e.message); }   // Ad-hoc eigener Werte → Infomonitor (eink/notes.js)
  }

  /**
   * Folgemeldung an die Geschichte anpassen (orig: Wirkung der ersten Meldung oder null, wenn sie nicht mehr bekannt ist):
   * Branchen und Themen nur, soweit die erste Meldung sie hatte, und in deren Richtung. Widerspricht die Folgemeldung
   * deutlich und eindeutig (starke Stimmung, keine widersprüchlichen Themen), bleibt ihre Richtung – schwach und
   * gekennzeichnet („Folgemeldung mit anderer Einordnung“, a.reframed). Die Kursbewegung deckelt economy.newsImpact (cap).
   */
  #alignFollowUp(n, orig) {
    const a = n.analysis;
    const r2 = (x) => Math.round(x * 100) / 100;
    if (!orig) return;   // erste Meldung nicht mehr bekannt: die Auswertung bleibt, bewegt wird nichts (cap leer)
    const s0 = Math.sign(orig.sentiment), s1 = Math.sign(n.sentiment ?? 0);
    const topicsAgainst = Object.entries(a.topics ?? {}).filter(([k, v]) => orig.topics[k] && Math.sign(orig.topics[k]) !== Math.sign(v));
    const topicsWith = Object.entries(a.topics ?? {}).filter(([k, v]) => orig.topics[k] && Math.sign(orig.topics[k]) === Math.sign(v));
    const clear = Math.abs(n.sentiment ?? 0) >= 0.35 && (a.strength ?? 0) >= 0.6 && !topicsWith.length;
    const against = (s0 && s1 && s0 !== s1) || topicsAgainst.length > 0;
    if (against && clear) {
      a.reframed = true;
      n.sentiment = r2((n.sentiment ?? 0) * 0.5);
    } else if (against) {
      a.aligned = true;
      n.sentiment = r2(s0 * Math.min(Math.abs(n.sentiment ?? 0), Math.abs(orig.sentiment)));
    } else if (Math.abs(n.sentiment ?? 0) > Math.abs(orig.sentiment)) n.sentiment = r2(orig.sentiment);
    const topics = {};
    for (const [k, v] of Object.entries(a.topics ?? {})) {
      const o = orig.topics[k];
      if (!o) continue;   // kein neues Thema durch eine Folgemeldung
      if (Math.sign(o) === Math.sign(v)) topics[k] = Math.sign(v) * Math.min(Math.abs(v), Math.abs(o));
      else if (a.reframed) topics[k] = r2(v * 0.5);
      else topics[k] = Math.sign(o) * Math.min(Math.abs(v), Math.abs(o));
    }
    const dropped = Object.keys(a.topics ?? {}).filter((k) => !topics[k] || Math.sign(topics[k]) !== Math.sign(a.topics[k]));
    a.topics = topics;
    // Fundstellen zu weggefallenen oder umgedrehten Themen passen nicht mehr
    if (dropped.length) a.reasons = a.reasons.filter((r, i) => (i === 0 && a.lead) || !dropped.some((k) => r.startsWith(`${TOPICS[k]} `)));
    n.sectors = (n.sectors ?? []).filter((sec) => orig.sectors.includes(sec));
    const si = {};
    for (const sec of n.sectors) {
      const v = a.sectorImpact?.[sec], o = orig.sectorImpact?.[sec];
      if (v === undefined) continue;
      if (o === undefined) si[sec] = Math.sign(n.sentiment || 0) * Math.min(Math.abs(v), Math.abs(n.sentiment ?? 0));
      else si[sec] = a.reframed || Math.sign(o) === Math.sign(v) ? Math.sign(v) * Math.min(Math.abs(v), Math.abs(o)) : Math.sign(o) * Math.min(Math.abs(v), Math.abs(o));
    }
    a.sectorImpact = si;
  }

  /** Einordnungssatz neu bilden: Branche nur, wenn Werte dieser Branche bewegt wurden (sonst keine) */
  #leadSentence(n) {
    const a = n.analysis;
    const moved = new Set((n.affected ?? []).map((sym) => this.stocks.get(sym)).filter((s) => s && s.kind === 'stock').map((s) => s.sector));
    const sectors = (n.sectors ?? []).filter((sec) => moved.has(sec));
    const satz = einordnung({ sentiment: n.sentiment ?? 0, topics: a.topics, sectors, moved: true, home: a.home, region: a.region }, n.title);
    if (satz) a.reasons[0] = cleanText(satz, 160);
  }

  /** Last einer echten Meldung je Kanal buchen und Dämpfung bestimmen (newsbudget.js) */
  #newsDamp(n) {
    const a = n.analysis;
    const base = (0.5 + 0.5 * (a.strength ?? 0.6)) * echoFactor(a.echo ?? (a.followUp ? 1 : 0)) * n.weight;
    const loads = { mood: (n.sentiment ?? 0) * base };
    for (const [k, v] of Object.entries(a.topics ?? {})) loads[`topic:${k}`] = v * base;
    for (const sec of n.sectors) loads[`sector:${sec}`] = (a.sectorImpact?.[sec] ?? n.sentiment ?? 0) * base;
    this.newsBudget.toneHalfLifeMs = Math.max(0, Number(this.cfg.newsToneDays ?? 14)) * 86_400_000;   // Grundton (newsbudget.js)
    const f = this.newsBudget.take(loads, Date.now());
    const r2 = (x) => Math.round(x * 100) / 100;
    const damp = { mood: r2(f.mood ?? 1), topics: {}, sectors: {}, min: 1 };
    for (const [key, v] of Object.entries(f)) {
      if (key.startsWith('topic:')) damp.topics[key.slice(6)] = r2(v);
      else if (key.startsWith('sector:')) damp.sectors[key.slice(7)] = r2(v);
      if (loads[key]) damp.min = Math.min(damp.min, r2(v));
    }
    return damp;
  }

  log(kind, text, extra = {}) {
    this.diag?.count('ereignis', kind);
    this.events.unshift({ kind, text, ts: Date.now(), ...extra });
    if (this.events.length > 200) this.events.pop();
    this.broadcast({ type: 'event', event: this.events[0] });
  }

  // ================================================================ Ansichten
  index() {
    // Gewichte fest nach Ausgangszahl der Aktien (Kapitalmaßnahmen verschieben den Index nicht)
    const base = this.indexBase();
    let now = 0, prev = 0;
    // nur börsliche Kurse: außerbörsliche Abendkurse zählen nicht, dort gilt der Schlusskurs (offex.js)
    for (const sym of INDEX_SYMBOLS) { const s = this.stocks.get(sym); if (!s || s.kind !== 'stock') continue; now += exLast(s) * s.baseShares; prev += s.prevClose * s.baseShares; }
    return { value: (now / base) * 10_000, change: (now / prev - 1) * 100 };
  }

  /** Basis des WIBO-10: Ausgangswert, nach einem Nachrücker (Börsenrückzug) verkettet (indices.js) */
  indexBase() { return this.indices?.w10Base() ?? COMPANIES.filter((c) => INDEX_SYMBOLS.has(c.symbol)).reduce((a, c) => a + c.price * c.shares, 0); }

  /** gelistete (handelbare) Wertpapiere – von der Börse genommene bleiben in this.stocks, zählen hier aber nicht */
  listed() { return [...this.stocks.values()].filter((s) => !s.delisted); }

  /** Abend- oder Wochenendhandel gerade offen? → 'evening' | 'weekend' | null */
  afterHours() {
    if (this.market.phase !== 'closed') return null;
    const a = (this.phaseInfo ?? this.clock.state()).after;
    return (a === 'evening' && this.cfg.eveningTrading) || (a === 'weekend' && this.cfg.weekendTrading) ? a : null;
  }

  phaseView() { return views.phaseView(this); }

  tickers() { return views.tickers(this); }

  reportingSeason() { return views.reportingSeason(this); }

  marketView() { return views.marketView(this); }

  /** Kursverlauf eines Wertpapiers für einen Zeitraum (1T · 1W · 1M · 1Q · 1J · Max), siehe chartrange.js */
  chartRange(symbol, range = '1M', opt = {}) { return views.chartRange(this, symbol, range, opt); }

  company(symbol, pid = null) { return views.company(this, symbol, pid); }
  /** Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien einer NPC-Aktie (Aktion npcDesk) */
  deskView(symbol, p = null, opt = {}) { return views.deskView(this, symbol, p, opt); }

  /**
   * „Ehemalige Firmen“: alle von der Börse genommenen Aktien (neueste zuerst) mit Grund, Abfindung, letztem Kurs,
   * Kurs beim Börsengang bzw. Ausgangskurs (beide splitbereinigt) und einer kleinen Verlaufslinie der letzten Tagesschlüsse.
   */
  formerCompanies() { return views.formerCompanies(this); }

  /**
   * Datum je Handelstag (für Achsen und Listen statt „Tag 123“): vergangene Tage aus den gespeicherten Tagesbalken,
   * Lücken rückwärts über den Börsenkalender, künftige Tage aus dem Kalender. Im Turbo-Modus gibt es keine Daten.
   * Zwischengespeichert je Handelstag und Phase.
   */
  dayDates() { return views.dayDates(this); }

  /** Ereigniskalender: Zahlen, Ex-Tage, Konjunkturdaten, Zinsentscheid, Abstimmungsende, Saisonende */
  calendar(p = null, opt = {}) { return views.calendar(this, p, opt); }

  /** Morgenbriefing: Nachrichten seit Handelsschluss, Termine des Tages, Lage der eigenen Positionen */
  briefing(p) { return views.briefing(this, p); }

  seasonReview(p, season) { return this.review.view(p, season); }
  /**
   * Journal: Ausführungen der Saison und Kennzahlen (wie die Auswertung, tradejournal.js). Außerbörsliche Ausführungen
   * an Tagen ohne Handel bekommen venue 'weekend' (Client: „Wochenendhandel“ statt „Abendhandel“).
   */
  journal(p) {
    const rows = this.store.journal(p.id, this.season.n).map((r) => {
      if (r.kind !== 'evening') return r;
      let after = null;
      try { after = this.clock.state(r.ts).after ?? null; } catch { after = null; }
      return after === 'weekend' ? { ...r, venue: 'weekend' } : r;
    });
    return { rows, stats: this.tradeJournal.stats(p) };
  }

  // ================================================================ Admin
  adminPlayers() { return views.adminPlayers(this); }

  adminAction(actor, action, opts) { return adminOps.adminAction(this, actor, action, opts); }
}
