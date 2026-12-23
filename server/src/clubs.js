// Clans & Fonds: Spieler gründen einen Clan (Name, Kürzel), treten bei (offen oder per Einladung), verlassen ihn
// oder werden vom Gründer entfernt. Jeder Clan hat eine Pinnwand (Kommentare mit Ziel `clan:<id>`, nur für Mitglieder)
// und erscheint in der Clan-Rangliste (Ø Wertungsrendite, ab drei gewerteten Mitgliedern).
// Der Gründer kann einen Clan-Fonds auflegen: ein eigenes Konto (wie ein Battle-Depot, kind 'fund', owner = Manager),
// in das Mitglieder Geld aus dem Hauptdepot zum aktuellen Anteilswert (NAV, Start 100) einzahlen. Anteile zählen zum
// Depotwert der Anleger (Ranglisten, Saisonrendite) – Margin und Kaufkraft bleiben beim Hauptdepot.
// Zum Saisonende wird der Fonds zum letzten Kurs aufgelöst und anteilig ausgezahlt.
//
// Mandat, Zugriff und Erfolgsgebühr (docs/BALANCING.md Abschnitt 40):
//  – Mandat (Clanleitung wählt): frei, Dividende, Wachstum oder Absicherung. Beim Kauf prüft die Börse, ob der Wert ins
//    Mandat passt, und die größte Einzelposition (fundMaxPosPct, bei Absicherung zwei Drittel davon).
//  – Zugriff: nur die Clanleitung oder zusätzlich benannte Manager (höchstens fundManagersMax).
//  – Erfolgsgebühr: fundPerfFee % des Fondsgewinns der Saison (Auszahlung minus Einstand der Anleger), höchstens
//    fundPerfFeeCap €, bei der Auflösung an die Manager, die in der Saison für den Fonds gehandelt haben (nach Zahl
//    ihrer Fondsorders).
//  – Vorlaufhandel: Handelt ein Manager im eigenen Depot denselben Wert in dieselbe Richtung und gibt kurz danach
//    (fundFrontMin Handelsminuten) eine Fondsorder auf, wird das gemeldet, der Clan erfährt es, und seine Erfolgsgebühr
//    (als Clanleitung auch die laufende Verwaltungsgebühr) entfällt für diese Saison.
//
// Abstimmungen im Clan-Fonds (docs/BALANCING.md Abschnitt 55): Anleger stimmen nach Anteilen ab (Stand beim Start, höchstens
// die aktuell gehaltenen). Arten: Mandat ändern (Clanleitung schlägt vor), große Order (ein Manager schlägt einen Kauf oder
// Verkauf bis X % des Fondsvermögens vor; angenommen wird sie zum Marktpreis aufgegeben) und Misstrauensvotum (Anleger
// mit Mindestanteil schlägt ein Mitglied als neue Clanleitung und Fondsmanager vor). Gebühren sind Spieleinstellungen,
// keine Fondsregel – darüber wird nicht abgestimmt. Quorum fundVoteQuorum, einfache Mehrheit der abgegebenen Stimmen,
// Laufzeit fundVoteHours Spielstunden oder bis das Ergebnis feststeht, je Art eine offene Abstimmung, danach Wartezeit.
// Fondsorders über fundVoteTradePct % des Fondsvermögens (Käufe je Wert und Handelstag zusammen) lehnt die Börse ohne angenommene Abstimmung ab, sobald andere
// Anleger Anteile halten; mit weiteren Anlegern ändert sich auch das Mandat nur per Abstimmung.
import { cleanText, fmt, r2, uid } from './util.js';
import { equityOf } from './accounts.js';
import { fairPx, offHours } from './offex.js';
import { clanEmblem, parseEmblemInput } from './clanemblem.js';

export const NAV0 = 100;                       // Anteilswert beim Auflegen
/** Mandate des Clan-Fonds: Bezeichnung und erlaubte Werte (Prüfung beim Kauf) */
export const MANDATES = {
  frei: { label: 'frei', desc: 'Alle Werte, die ein Clan-Fonds handeln darf (keine Leerverkäufe, keine Hebelprodukte).' },
  dividende: { label: 'Dividende', desc: 'Aktien mit mindestens 2 % Dividendenrendite, Anleihen und ETFs.' },
  wachstum: { label: 'Wachstum', desc: 'Aktien mit mindestens 8 % erwartetem Gewinnwachstum je Jahr und ETFs.' },
  defensiv: { label: 'Absicherung', desc: 'Anleihen, Gold, ETFs und Aktien aus Pharma, Konsum, Versorgern und Immobilien; kleinere Einzelpositionen.' },
};
const DEFENSIVE = new Set(['pharma', 'consumer', 'utilities', 'realestate']);
const DIV_MIN = 0.02, GROWTH_MIN = 0.08;
const FLAGS_MAX = 20;
/** Länge der Handelssitzung in Minuten (Vorlaufhandel: Fenster in Handelsminuten, auch im Zeitraffer) */
const sessionMin = (cfg) => { const hm = (t) => { const [h, m] = String(t ?? '').split(':').map(Number); return (h || 0) * 60 + (m || 0); }; return Math.max(60, hm(cfg.closeTime ?? '17:30') - hm(cfg.openTime ?? '09:00')); };

/** Passt der Wert ins Mandat? null = ja, sonst Grund (rein, testbar) */
export function mandateReject(kind, s) {
  if (!s) return 'Unbekanntes Wertpapier';
  const m = MANDATES[kind] ? kind : 'frei';
  if (m === 'frei') return null;
  const f = s.fund;
  if (m === 'dividende') {
    if (s.kind === 'bond' || s.kind === 'etf') return null;
    const y = s.kind === 'stock' && s.last > 0 ? (4 * Math.max(0, f?.lastDividend ?? 0)) / s.last : 0;
    return s.kind === 'stock' && y >= DIV_MIN ? null : `Mandat „Dividende“: ${s.symbol} passt nicht (${s.kind === 'stock' ? `Dividendenrendite ${fmt(y * 100)} %, verlangt mindestens ${fmt(DIV_MIN * 100)} %` : 'nur Aktien mit Dividende, Anleihen und ETFs'})`;
  }
  if (m === 'wachstum') {
    if (s.kind === 'etf') return null;
    const gr = s.kind === 'stock' ? Number(f?.g ?? s.growth ?? 0) : 0;
    return s.kind === 'stock' && gr >= GROWTH_MIN ? null : `Mandat „Wachstum“: ${s.symbol} passt nicht (${s.kind === 'stock' ? `Wachstum ${fmt(gr * 100)} % je Jahr, verlangt mindestens ${fmt(GROWTH_MIN * 100)} %` : 'nur Wachstumsaktien und ETFs'})`;
  }
  // Absicherung
  if (s.kind === 'bond' || s.kind === 'etf' || s.symbol === 'GOLD') return null;
  return s.kind === 'stock' && DEFENSIVE.has(s.sector) ? null : `Mandat „Absicherung“: ${s.symbol} passt nicht (nur Anleihen, Gold, ETFs und Aktien aus Pharma, Konsum, Versorgern und Immobilien)`;
}
const NAME_RE = /^[\p{L}\p{N} _.&'-]{3,24}$/u;
const TAG_RE = /^[A-ZÄÖÜ]{2,4}$/;
const INVITE_MS = 7 * 86_400_000;
const EPS = 1e-9;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const sumUnits = (acc) => r4(Object.values(acc.units ?? {}).reduce((a, u) => a + u, 0));
/** Arten der Abstimmung im Clan-Fonds */
export const VOTE_TYPES = {
  mandate: { label: 'Mandat ändern', who: 'Clanleitung' },
  trade: { label: 'Große Order', who: 'Fondsmanager' },
  manager: { label: 'Misstrauensvotum', who: 'Anleger mit Mindestanteil' },
};
const VOTES_KEEP = 12;   // beendete Abstimmungen je Clan
/** Prozent ohne überflüssige Nachkommastellen: 10 statt 10,00 */
const pc = (x) => fmt(x).replace(/,00$/, '');

/** Buchungsarten, mit denen ein Fonds über die Börse kauft */
const FUND_BUYS = new Set(['trade', 'auction', 'evening']);
/** So viele gewertete Mitglieder braucht ein Clan für einen Platz in der Clan-Rangliste */
export const CLAN_MIN_RANKED = 3;

export class Clubs {
  constructor(g, saved) {
    this.g = g;
    /** @type {Map<string, any>} */
    this.clubs = new Map((saved?.list ?? []).map((c) => [c.id, c]));
    this.feeDay = saved?.feeDay ?? null;
    /** @type {Map<string, Array<{sym: string, side: string, ts: number, qty: number, flagged?: boolean}>>} eigene Ausführungen der Manager (Vorlaufhandel; mit dem Spielstand gespeichert, damit ein Neustart das Fenster nicht löscht) */
    this.own = new Map();
    for (const [pid, list] of Object.entries(saved?.own ?? {})) {
      const ok = Array.isArray(list) ? list.filter((x) => x && typeof x.sym === 'string' && (x.side === 'buy' || x.side === 'sell') && Number.isFinite(x.ts)).slice(-50) : [];
      if (ok.length) this.own.set(pid, ok.map((x) => ({ sym: x.sym, side: x.side, ts: x.ts, qty: Number(x.qty) || 0, ...(x.flagged ? { flagged: true } : {}) })));
    }
    // Konsistenz nach dem Laden: Fonds-Konto muss existieren, verwaiste Fonds-Konten werden entfernt
    for (const c of this.clubs.values()) if (c.fundId && !g.battleAccounts.get(c.fundId)) c.fundId = null;
    for (const acc of [...g.battleAccounts.values()]) {
      if (acc.kind === 'fund' && ![...this.clubs.values()].some((c) => c.fundId === acc.id)) {
        g.battleAccounts.delete(acc.id); g.deletedAccounts.add(acc.id);
      }
    }
  }
  snapshot() { return { list: [...this.clubs.values()], feeDay: this.feeDay, own: this.#ownSnap() }; }
  /** Ausführungen der Manager, die noch im Fenster für Vorlaufhandel liegen (ältere zählen ohnehin nicht mehr) */
  #ownSnap() {
    const frac = this.#frontFrac();
    if (!(frac > 0) || !this.own.size) return {};
    const now = this.g.clock.now();
    const out = {};
    for (const [pid, list] of this.own) {
      const keep = list.filter((x) => this.g.clock.dayFraction(Math.max(0, now - x.ts)) <= frac);
      if (keep.length) out[pid] = keep;
    }
    return out;
  }
  #dirty() { this.g.metaDirty = true; }

  // ================================================================ Abfragen
  get cfg() { return this.g.cfg; }
  get(id) { return this.clubs.get(String(id ?? '')) ?? null; }
  clubOf(pid) { for (const c of this.clubs.values()) if (c.members.some((m) => m.id === pid)) return c; return null; }
  isMember(pid, clubId) { return !!this.get(clubId)?.members.some((m) => m.id === pid); }
  fundAcc(c) { return c?.fundId ? this.g.battleAccounts.get(c.fundId) ?? null : null; }
  funds() { return [...this.clubs.values()].map((c) => this.fundAcc(c)).filter(Boolean); }

  /** Anteilswert (NAV) je Anteil */
  nav(acc) {
    const t = acc.totalUnits ?? 0;
    return t > EPS ? Math.max(0, this.g.equity(acc)) / t : NAV0;
  }

  /**
   * Ausgabe- und Rücknahmepreis je Anteil (Einzahlen, Rückgabe): Fondsvermögen zu den Kursen, zu denen die Werte gerade
   * handelbar wären (offex.js fairPx). Im Börsenhandel und im Abendhandel gleich dem Anteilswert (nav). Nachts, in der
   * Vorbörse und in der Eröffnungsauktion zählen die vorbörslichen Indikationen statt der Schlusskurse: Wer nach einer
   * Nachtmeldung ein- oder auszahlt, handelt nicht mehr zum veralteten Anteilswert zulasten der übrigen Anleger
   * (Late Trading). Hebelprodukte sind im Fonds nicht erlaubt.
   */
  tradeNav(acc) {
    const t = acc.totalUnits ?? 0;
    if (!(t > EPS)) return NAV0;
    const g = this.g;
    if (!offHours(g) || g.markClose) return this.nav(acc);
    const eq = equityOf(acc, (sym) => fairPx(g, g.stocks.get(sym))) + (g.derivs?.value(acc) ?? 0);
    return Math.max(0, eq) / t;
  }

  /** Wert aller Fondsanteile eines Spielers (zählt zum Depotwert des Hauptdepots) */
  unitsValue(pid) {
    let v = 0;
    for (const c of this.clubs.values()) {
      if (!c.fundId) continue;
      const acc = this.g.battleAccounts.get(c.fundId);
      const u = acc?.units?.[pid];
      if (u) v += u * this.nav(acc);
    }
    return v;
  }

  /** frei verfügbare Liquidität des Fonds (Kaufkraft abzüglich offener Kauforders) */
  freeCash(acc) { return Math.max(0, this.g.margin(acc).buyingPower - this.g.ex.reserved(acc).cash); }

  /** Darf pid für den Fonds des Clans handeln? Clanleitung immer, benannte Manager bei Zugriff „Manager“ */
  canManage(c, pid) {
    if (!c || !pid) return false;
    if (c.founder === pid) return true;
    return c.fundAccess === 'manager' && (c.fundManagers ?? []).includes(pid) && c.members.some((m) => m.id === pid);
  }

  /** Fondskonto, das der Spieler verwaltet (für das Orderticket, account 'fund') */
  managedFund(p) {
    const c = this.clubOf(p.id);
    const acc = c && this.canManage(c, p.id) ? this.fundAcc(c) : null;
    if (!acc) throw new Error('Du verwaltest keinen Clan-Fonds');
    return acc;
  }

  fundPortfolioFor(pid) {
    const c = this.clubOf(pid);
    const acc = c && this.canManage(c, pid) ? this.fundAcc(c) : null;
    if (!acc) return null;
    const nav = this.nav(acc);
    // Tagesergebnis über den Anteilswert: Ein- und Auszahlungen verfälschen es so nicht, und ohne Tagesstart gilt der aktuelle NAV
    const units = acc.totalUnits ?? 0;
    const dayNav = acc.dayNav > 0 ? acc.dayNav : nav;
    return {
      ...this.g.portfolio(acc), kind: 'fund', name: `${c.name} (Fonds)`, clubId: c.id, nav, totalUnits: units, returnPct: (nav / NAV0 - 1) * 100, rank: null,
      startCash: units * NAV0, dayPnL: (nav - dayNav) * units, dayPnLPct: (nav / dayNav - 1) * 100,
    };
  }

  #founderOnly(p) {
    const c = this.clubOf(p.id);
    if (!c) throw new Error('Du bist in keinem Clan');
    if (c.founder !== p.id) throw new Error('Nur der Gründer darf das');
    return c;
  }

  #name(pid) { return this.g.players.get(pid)?.name ?? '?'; }

  #notifyMembers(c, n, except = null) { for (const m of c.members) if (m.id !== except) this.g.notify(m.id, { kind: 'clan', action: { tab: 'clans' }, ...n }); }

  // ================================================================ Clan
  create(p, { name, tag, open = true } = {}) {
    if (this.clubOf(p.id)) throw new Error('Du bist bereits in einem Clan');
    name = cleanText(name, 24);
    if (!NAME_RE.test(name)) throw new Error('Clan-Name: 3–24 Zeichen (Buchstaben, Ziffern, Leerzeichen, _ . & \' -)');
    tag = cleanText(tag, 4).toUpperCase();
    if (!TAG_RE.test(tag)) throw new Error('Kürzel: 2–4 Großbuchstaben');
    for (const c of this.clubs.values()) {
      if (c.tag === tag) throw new Error('Kürzel ist bereits vergeben');
      if (c.name.toLowerCase() === name.toLowerCase()) throw new Error('Clan-Name ist bereits vergeben');
    }
    const c = { id: uid(4), name, tag, founder: p.id, open: !!open, createdAt: Date.now(), members: [{ id: p.id, joinedAt: Date.now() }], invites: [], fundId: null };
    this.clubs.set(c.id, c);
    for (const o of this.clubs.values()) o.invites = o.invites.filter((i) => i.pid !== p.id);
    this.#dirty();
    this.g.log('clan', `${p.name} gründet den Clan „${name}“ [${tag}]`);
    return c;
  }

  setOpen(p, open) {
    const c = this.#founderOnly(p);
    c.open = !!open;
    this.#dirty();
    return c;
  }

  /** Clan-Wappen setzen (nur Clanleitung); null = Standardwappen aus der Clan-ID (clanemblem.js) */
  setEmblem(p, raw) {
    const c = this.#founderOnly(p);
    const { emblem } = parseEmblemInput(raw);
    if (emblem) c.emblem = emblem; else delete c.emblem;
    this.#dirty();
    return c;
  }

  /** Wappen aller Clans und wer wo Mitglied ist (Battles, Turnierbaum, Community) */
  marks() {
    const c = {}, p = {};
    for (const x of this.clubs.values()) {
      c[x.id] = { t: x.tag, n: x.name, e: clanEmblem(x) };
      for (const m of x.members) { const n = this.g.players.get(m.id)?.name; if (n) p[n] = x.id; }
    }
    return { c, p };
  }

  invite(p, name) {
    const c = this.#founderOnly(p);
    const o = this.g.byName(name);
    if (!o || o.banned) throw new Error('Spieler nicht gefunden');
    if (o.id === p.id) throw new Error('Du bist schon Mitglied');
    if (this.clubOf(o.id)) throw new Error(`${o.name} ist bereits in einem Clan`);
    if (c.members.length >= this.cfg.clanMaxMembers) throw new Error(`Der Clan ist voll (max. ${this.cfg.clanMaxMembers} Mitglieder)`);
    c.invites = c.invites.filter((i) => i.pid !== o.id && Date.now() - i.ts < INVITE_MS);
    if (c.invites.length >= 20) throw new Error('Zu viele offene Einladungen');
    c.invites.push({ pid: o.id, name: o.name, ts: Date.now() });
    this.#dirty();
    this.g.notify(o.id, { kind: 'clan', title: `Einladung in den Clan „${c.name}“ [${c.tag}]`, text: `${p.name} lädt dich ein. Annehmen unter „Clans & Fonds“.`, action: { tab: 'clans' } });
    return c;
  }

  join(p, clubId) {
    const c = this.get(clubId);
    if (!c) throw new Error('Clan nicht gefunden');
    if (this.clubOf(p.id)) throw new Error('Du bist bereits in einem Clan – verlasse ihn zuerst');
    const inv = c.invites.find((i) => i.pid === p.id && Date.now() - i.ts < INVITE_MS);
    if (!c.open && !inv) throw new Error('Beitritt nur auf Einladung');
    if (c.members.length >= this.cfg.clanMaxMembers) throw new Error(`Der Clan ist voll (max. ${this.cfg.clanMaxMembers} Mitglieder)`);
    c.members.push({ id: p.id, joinedAt: Date.now() });
    c.invites = c.invites.filter((i) => i.pid !== p.id);
    for (const o of this.clubs.values()) o.invites = o.invites.filter((i) => i.pid !== p.id);
    this.#dirty();
    this.#notifyMembers(c, { title: `${p.name} ist dem Clan beigetreten`, text: `Euer Clan [${c.tag}] hat jetzt ${c.members.length} Mitglieder.` }, p.id);
    return c;
  }

  decline(p, clubId) {
    const c = this.get(clubId);
    if (c) { c.invites = c.invites.filter((i) => i.pid !== p.id); this.#dirty(); }
  }

  leave(p) {
    const c = this.clubOf(p.id);
    if (!c) throw new Error('Du bist in keinem Clan');
    this.#removeMember(c, p.id, `${p.name} hat den Clan verlassen`);
  }

  kick(p, name) {
    const c = this.#founderOnly(p);
    const o = this.g.byName(name);
    if (!o || !c.members.some((m) => m.id === o.id)) throw new Error('Kein Mitglied dieses Clans');
    if (o.id === p.id) throw new Error('Als Gründer verlässt du den Clan über „Clan verlassen“');
    this.#removeMember(c, o.id, `${o.name} wurde aus dem Clan entfernt`);
    this.g.notify(o.id, { kind: 'clan', title: `Du wurdest aus „${c.name}“ entfernt`, text: 'Deine Fondsanteile bleiben erhalten und können jederzeit zurückgegeben werden.', action: { tab: 'clans' } });
  }

  /** Mitglied entfernen; geht der Gründer, übernimmt das dienstälteste Mitglied – ist niemand mehr da, wird aufgelöst */
  #removeMember(c, pid, text) {
    c.members = c.members.filter((m) => m.id !== pid);
    this.#dirty();
    if (!c.members.length) { this.#dissolve(c); return; }
    if (c.founder === pid) {
      const next = [...c.members].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      c.founder = next.id;
      const acc = this.fundAcc(c);
      if (acc) {
        this.g.ex.cancelAll(acc.id);               // Orders gehören zur Gruppe des alten Managers
        acc.owner = next.id;
        this.g.markDirty(acc);
      }
      this.#notifyMembers(c, { title: `${this.#name(next.id)} führt jetzt den Clan`, text: `${text}. ${acc ? 'Die Verwaltung des Fonds geht ebenfalls über; offene Fondsorders wurden gestrichen.' : ''}` });
    } else this.#notifyMembers(c, { title: text, text: `[${c.tag}] hat jetzt ${c.members.length} Mitglieder.` });
  }

  #dissolve(c) {
    const acc = this.fundAcc(c);
    if (acc) {
      this.liquidate(c, 'Clan aufgelöst');
      this.g.ex.cancelAll(acc.id);
      this.g.battleAccounts.delete(acc.id);
      this.g.deletedAccounts.add(acc.id);
    }
    this.clubs.delete(c.id);
    this.#dirty();
    this.g.log('clan', `Clan „${c.name}“ [${c.tag}] wurde aufgelöst`);
  }

  // ================================================================ Mandat, Zugriff, Vorlaufhandel
  /** Mandat setzen (nur Clanleitung); gilt für neue Kauforders */
  setMandate(p, kind) {
    const c = this.#founderOnly(p);
    if (!MANDATES[kind]) throw new Error('Mandat wählen: frei, Dividende, Wachstum oder Absicherung');
    if ((c.mandate?.kind ?? 'frei') === kind) return c;
    const acc = this.fundAcc(c);
    if (acc && this.#othersHold(acc, p.id)) throw new Error('Andere Anleger halten Anteile: Das Mandat ändert sich nur per Abstimmung. Starte sie im Clan-Fonds unter „Abstimmungen“.');
    this.#applyMandate(c, kind, p.id, `${p.name} hat das Mandat des Clan-Fonds geändert.`);
    return c;
  }

  #applyMandate(c, kind, by, why) {
    c.mandate = { kind, since: Date.now(), by };
    this.#dirty();
    this.#log(c, `Mandat jetzt „${MANDATES[kind].label}“`);
    this.#notifyMembers(c, { title: `Fondsmandat: ${MANDATES[kind].label}`, text: `${why} ${MANDATES[kind].desc} Bestehende Positionen bleiben, neue Käufe werden geprüft.` }, by);
  }

  /** Zugriff setzen (nur Clanleitung): 'leitung' oder 'manager' mit Namen der Manager (Mitglieder) */
  setAccess(p, access, names = []) {
    const c = this.#founderOnly(p);
    if (!['leitung', 'manager'].includes(access)) throw new Error('Zugriff wählen: nur Clanleitung oder benannte Manager');
    const max = Math.max(0, Number(this.cfg.fundManagersMax ?? 3));
    const ids = [];
    if (access === 'manager') {
      for (const n of (Array.isArray(names) ? names : []).map((x) => cleanText(x, 24)).filter(Boolean)) {
        const o = this.g.byName(n);
        if (!o || !c.members.some((m) => m.id === o.id)) throw new Error(`${n} ist kein Mitglied des Clans`);
        if (o.id !== c.founder && !ids.includes(o.id)) ids.push(o.id);
      }
      if (ids.length > max) throw new Error(`Höchstens ${max} benannte Manager`);
    }
    const before = new Set(this.#managers(c));
    c.fundAccess = access;
    c.fundManagers = ids;
    this.#dirty();
    const after = this.#managers(c);
    for (const pid of after) if (!before.has(pid) && pid !== c.founder) this.g.notify(pid, { kind: 'clan', title: `Du handelst jetzt für den Fonds „${c.name}“`, text: 'Die Clanleitung hat dich als Fondsmanager benannt. Im Orderticket steht dafür das Konto „Clan-Fonds“. Eigener Handel im selben Wert kurz vor einer Fondsorder wird als Vorlaufhandel gemeldet.', action: { tab: 'clans' } });
    this.#log(c, access === 'manager' && ids.length ? `Handeln dürfen: Clanleitung und ${ids.map((x) => this.#name(x)).join(', ')}` : 'Handeln darf nur die Clanleitung');
    return c;
  }

  /** alle, die für den Fonds handeln dürfen */
  #managers(c) { return [c.founder, ...(c.fundAccess === 'manager' ? (c.fundManagers ?? []) : [])].filter((pid, i, a) => a.indexOf(pid) === i && c.members.some((m) => m.id === pid)); }
  #log(c, text) { c.fundLog = [{ ts: Date.now(), text }, ...(c.fundLog ?? [])].slice(0, 20); }

  /** Fenster für Vorlaufhandel in ms Spielzeit-Anteil: Anteil eines Handelstags */
  #frontFrac() { const m = Number(this.cfg.fundFrontMin ?? 30); return m > 0 ? m / sessionMin(this.cfg) : 0; }

  /** Ausführung im eigenen Hauptdepot (game.recordFill): für die Prüfung auf Vorlaufhandel merken, nur bei Fondsmanagern */
  noteFill(f) {
    if (f && f.account !== f.owner && f.side === 'buy') this.#noteFundBuy(f);
    if (!f || f.account !== f.owner || (f.side !== 'buy' && f.side !== 'sell') || !this.g.stocks.has(f.symbol)) return;
    if (!(this.#frontFrac() > 0)) return;
    const c = this.clubOf(f.owner);
    if (!c || !c.fundId || !this.canManage(c, f.owner)) return;
    const now = this.g.clock.now();
    const list = (this.own.get(f.owner) ?? []).filter((x) => this.g.clock.dayFraction(Math.max(0, now - x.ts)) <= this.#frontFrac());
    // Teilausführungen derselben Order (gleicher Augenblick) zählen als eine Ausführung: volle Stückzahl, nur eine Meldung
    const last = list.at(-1);
    if (last && !last.flagged && last.sym === f.symbol && last.side === f.side && now - last.ts <= 1000) last.qty += f.qty ?? 0;
    else list.push({ sym: f.symbol, side: f.side, ts: now, qty: f.qty ?? 0 });
    this.own.set(f.owner, list.slice(-50));
    if (this.own.size > 2000) this.own.clear();
  }

  /** Fondsorder prüfen (exchange.js, vor dem Platzieren): Zugriff, Mandat und größte Einzelposition (nur Käufe, nicht beim Mandat „frei“) */
  checkFundOrder(p, acc, s, side, qty, px) {
    const g = this.g;
    const c = this.get(acc.clubId) ?? [...this.clubs.values()].find((x) => x.fundId === acc.id);
    if (!c) return;
    if (!this.canManage(c, p.id)) throw new Error('Du darfst für diesen Fonds nicht handeln');
    const kind = c.mandate?.kind ?? 'frei';
    const held = acc.positions?.[s.symbol]?.qty ?? 0;
    if (side === 'buy' && held >= 0) {
      const why = mandateReject(kind, s);
      if (why) throw new Error(why);
      const eq = Math.max(0, g.equity(acc));
      const maxPct = Number(this.cfg.fundMaxPosPct ?? 25) / 100 * (kind === 'defensiv' ? 2 / 3 : 1);
      const after = (held + qty) * (px > 0 ? px : s.last);
      if (kind !== 'frei' && eq > 0 && maxPct < 1 && after > maxPct * eq + 1e-6) {
        const n = Math.max(0, Math.floor((maxPct * eq) / Math.max(1e-9, px > 0 ? px : s.last)) - held);
        throw new Error(`Mandat: höchstens ${fmt(maxPct * 100)} % des Fondsvermögens in einem Wert (${fmt(maxPct * eq)} €). ${n > 0 ? `Möglich sind noch ${n} Stück.` : 'Die Position ist schon so groß.'}`);
      }
    }
    // Große Order: über fundVoteTradePct % des Fondsvermögens nur mit angenommener Abstimmung (die führt sie selbst aus)
    const lim = this.#voteCfg().tradePct / 100;
    const ap = this.#approved;
    if (lim > 0 && !(ap && ap.acc === acc.id && ap.symbol === s.symbol && ap.side === side && qty <= ap.qty) && this.#othersHold(acc, p.id)) {
      const fundEq = Math.max(0, g.equity(acc));
      const unit = px > 0 ? px : s.last;
      const value = qty * unit;
      // Käufe desselben Werts am selben Handelstag zählen zusammen (samt offener Orders), sonst ließe sich die Abstimmung durch
      // Stückeln umgehen. Verkäufe zählen je Order: Aus einem fallenden Wert muss der Fonds jederzeit herauskommen.
      const prior = side === 'buy' ? this.fundBuysToday(acc, s) : 0;
      if (prior > 0 && fundEq > 0 && value + prior > lim * fundEq + 1e-6) {
        const n = Math.max(0, Math.floor((lim * fundEq - prior) / Math.max(1e-9, unit)));
        throw new Error(`Große Fondsorder: Mit den heutigen Käufen und offenen Kauforders in ${s.symbol} (${fmt(prior)} €) wären es ${fmt(value + prior)} €, das sind ${fmt(((value + prior) / fundEq) * 100)} % des Fondsvermögens. Über ${pc(lim * 100)} % je Wert und Handelstag (${fmt(lim * fundEq)} €) entscheiden die Anleger – starte im Clan-Fonds eine Abstimmung „Große Order“${n > 0 ? ` oder ordere höchstens ${n} Stück` : ''}.`);
      }
      if (fundEq > 0 && value > lim * fundEq + 1e-6) {
        const n = Math.floor((lim * fundEq) / Math.max(1e-9, unit));
        throw new Error(`Große Fondsorder: ${fmt(value)} € sind ${fmt((value / fundEq) * 100)} % des Fondsvermögens. Über ${pc(lim * 100)} % (${fmt(lim * fundEq)} €) entscheiden die Anleger – starte im Clan-Fonds eine Abstimmung „Große Order“${n > 0 ? ` oder ordere höchstens ${n} Stück` : ''}.`);
      }
    }
    return c;
  }

  /**
   * Käufe eines Fonds in einem Wert am laufenden Handelstag in €: ausgeführt (acc.dayBuys) plus offene Kauforders. Was die
   * Anleger beschlossen haben (acc.votedQty, Stück), zählt nicht mit.
   */
  fundBuysToday(acc, s) {
    let qty = 0, val = 0;
    const cond = new Map();   // OCO: nur eines der Beine wird ausgeführt
    const add = (n, px) => { qty += n; val += n * (px > 0 ? px : s.last); };
    for (const o of s.book.openOrdersOf(acc.id)) if (o.side === 'buy') add(o.qty - o.filled, o.price);
    for (const c of this.g.ex.condOrders) {
      if (c.accountId !== acc.id || c.symbol !== s.symbol || c.side !== 'buy') continue;
      const x = { n: c.qty, px: this.g.ex.condTrigger(c) }, k = c.oco ?? c.id, was = cond.get(k);
      if (!was || x.n * x.px > was.n * was.px) cond.set(k, x);
    }
    for (const x of cond.values()) add(x.n, x.px);
    const voted = Math.min(qty, acc.votedQty?.[s.symbol] ?? 0);
    if (voted > 0) val -= val * (voted / qty);
    else if (acc.votedQty?.[s.symbol]) delete acc.votedQty[s.symbol];   // beschlossene Order nicht mehr offen
    return val + (acc.dayBuys?.day === this.g.day ? acc.dayBuys.by[s.symbol] ?? 0 : 0);
  }

  /** Ausgeführter Fondskauf (game.recordFill): Tagessumme je Wert für die 20-%-Abstimmung */
  #noteFundBuy(f) {
    const acc = this.g.battleAccounts.get(f.account);
    if (acc?.kind !== 'fund' || !FUND_BUYS.has(f.kind)) return;
    let n = f.qty;
    const voted = acc.votedQty?.[f.symbol] ?? 0;
    if (voted > 0) {
      const k = Math.min(voted, n);
      n -= k;
      if (voted - k > 0) acc.votedQty[f.symbol] = voted - k; else delete acc.votedQty[f.symbol];
    }
    if (!(n > 0)) return;
    if (acc.dayBuys?.day !== this.g.day) acc.dayBuys = { day: this.g.day, by: {} };
    acc.dayBuys.by[f.symbol] = r2((acc.dayBuys.by[f.symbol] ?? 0) + n * f.price);
  }

  /** Nach dem Platzieren einer Fondsorder: Vorlaufhandel prüfen (melden, nicht ablehnen), Fondsorders je Manager zählen */
  noteFundOrder(p, acc, s, side, qty) {
    const g = this.g;
    const c = this.get(acc.clubId) ?? [...this.clubs.values()].find((x) => x.fundId === acc.id);
    if (!c) return null;
    // Vorlaufhandel: eigener Handel im selben Wert und in dieselbe Richtung kurz vor dieser Fondsorder
    const frac = this.#frontFrac();
    const now = g.clock.now();
    const hit = frac > 0 ? (this.own.get(p.id) ?? []).find((x) => !x.flagged && x.sym === s.symbol && x.side === side && g.clock.dayFraction(Math.max(0, now - x.ts)) <= frac) : null;
    if (hit) {
      hit.flagged = true;
      const n = g.season.n;
      c.feeForfeit = { ...(c.feeForfeit ?? {}), [p.id]: n };
      const mins = Math.max(1, Math.round(g.clock.dayFraction(Math.max(0, now - hit.ts)) * sessionMin(this.cfg)));
      const flag = { ts: now, season: n, pid: p.id, name: p.name, symbol: s.symbol, side, ownQty: hit.qty, fundQty: qty, mins };
      c.fundFlags = [flag, ...(c.fundFlags ?? [])].slice(0, FLAGS_MAX);
      const verb = side === 'buy' ? 'gekauft' : 'verkauft';
      const text = `${p.name} hat ${hit.qty} ${s.symbol} im eigenen Depot ${verb} und etwa ${mins} Handelsminuten später für den Fonds dieselbe Richtung geordert (${qty} Stück). Die Erfolgsgebühr von ${p.name}${c.founder === p.id ? ' und die laufende Verwaltungsgebühr' : ''} entfällt für Saison ${n}.`;
      this.#log(c, `Vorlaufhandel gemeldet: ${p.name}, ${s.symbol}`);
      this.#notifyMembers(c, { title: `Vorlaufhandel im Clan-Fonds: ${s.symbol}`, text });
      g.log('clan', `Vorlaufhandel im Fonds „${c.name}“: ${text}`, { symbol: s.symbol });
    }
    const season = g.season.n;
    if (c.fundTraders?.season !== season) c.fundTraders = { season, by: {} };
    c.fundTraders.by[p.id] = (c.fundTraders.by[p.id] ?? 0) + 1;
    this.#dirty();
    return hit ? { flagged: true } : null;
  }

  /** Erfolgsgebühr der Saison: Anteil am Gewinn (Kasse nach Glattstellung minus Einstand), gedeckelt */
  perfFee(c, acc, cash = acc.cash) {
    const rate = Math.max(0, Number(this.cfg.fundPerfFee ?? 0)) / 100;
    const cap = Math.max(0, Number(this.cfg.fundPerfFeeCap ?? 0));
    // Einstand aller Anteile, auch verfallener (gelöschte Konten): ihr Wert ist kein Handelsgewinn
    const units = Object.entries(acc.units ?? {}).filter(([, u]) => u > EPS);
    const cost = units.reduce((a, [pid, u]) => a + (acc.unitCost?.[pid] ?? u * NAV0), 0) + Math.max(0, acc.forfeitCost ?? 0);
    const gain = Math.max(0, cash - cost);
    const fee = rate > 0 && cap > 0 ? Math.min(cap, gain * rate) : 0;
    const season = this.g.season.n;
    const by = c.fundTraders?.season === season ? c.fundTraders.by : {};
    const total = Object.values(by).reduce((a, x) => a + x, 0);
    const shares = Object.entries(by).filter(([pid]) => this.g.players.has(pid)).map(([pid, k]) => {
      const out = c.feeForfeit?.[pid] === season;
      return { pid, name: this.#name(pid), orders: k, share: total ? k / total : 0, fee: total ? r2(fee * k / total) : 0, forfeited: out };
    });
    return { rate, cap, gain: r2(gain), fee: r2(fee), shares };
  }

  /** Erfolgsgebühr auszahlen (bei der Auflösung, nach der Glattstellung, vor der Auszahlung an die Anleger) */
  #payPerfFee(c, acc) {
    const g = this.g;
    const pf = this.perfFee(c, acc);
    if (!(pf.fee >= 0.01)) return pf;
    for (const sh of pf.shares) {
      if (sh.forfeited || !(sh.fee >= 0.01)) continue;
      const mgr = g.players.get(sh.pid);
      if (!mgr) continue;
      const pay = Math.min(sh.fee, Math.max(0, acc.cash));
      if (!(pay >= 0.01)) continue;
      acc.cash -= pay; acc.fees = (acc.fees ?? 0) + pay; acc.realized = (acc.realized ?? 0) - pay; acc.feesPaid = (acc.feesPaid ?? 0) + pay;
      mgr.cash += pay;
      g.recordFill({ ts: Date.now(), owner: mgr.id, account: acc.id, symbol: '-', side: 'fee', qty: 0, price: 0, fee: pay, realized: -pay, kind: 'fundfee' });
      g.markDirty(mgr);
      g.notify(mgr.id, { kind: 'clan', title: `Erfolgsgebühr aus dem Fonds „${c.name}“`, text: `${fmt(pay)} € für deine ${sh.orders} Fondsorder${sh.orders === 1 ? '' : 's'} in dieser Saison (${fmt(pf.rate * 100)} % vom Fondsgewinn ${fmt(pf.gain)} €, höchstens ${fmt(pf.cap)} €).`, action: { tab: 'clans' } });
    }
    g.markDirty(acc);
    return pf;
  }

  // ================================================================ Abstimmungen im Clan-Fonds
  /** Freigabe für die Order einer angenommenen Abstimmung (nur während #execTrade gesetzt) */
  #approved = null;

  #voteCfg() {
    const c = this.cfg;
    const n = (x, d) => (Number.isFinite(Number(x)) ? Number(x) : d);
    return {
      tradePct: Math.max(0, n(c.fundVoteTradePct, 20)),
      quorum: Math.min(1, Math.max(0.01, n(c.fundVoteQuorum, 50) / 100)),
      hours: Math.max(1, n(c.fundVoteHours, 24)),
      coolH: Math.max(0, n(c.fundVoteCooldownH, 12)),
      minStake: Math.max(0, n(c.fundVoteMinStakePct, 10)),
    };
  }
  /** eine Spielstunde in ms (Zeitraffer: ein Vierundzwanzigstel des Handelstags) */
  #hourMs() { return (this.g.clock.turbo ? Number(this.cfg.dayMs) || 86_400_000 : 86_400_000) / 24; }
  /** halten andere als pid Anteile am Fonds? */
  #othersHold(acc, pid) { return Object.entries(acc?.units ?? {}).some(([k, u]) => k !== pid && u > EPS); }
  #openVotes(c) { return (c.votes ?? []).filter((v) => v.status === 'open'); }

  /** Warum pid jetzt keine Abstimmung dieser Art starten kann (null = möglich; ohne Prüfung der Antragsdaten) */
  #voteBlock(c, acc, pid, type) {
    if (!acc) return 'Dein Clan hat keinen Fonds';
    if (!VOTE_TYPES[type]) return 'Unbekannte Art der Abstimmung';
    if (!(acc.totalUnits > EPS)) return 'Noch keine Anteile im Umlauf – ohne Anleger keine Abstimmung';
    if (type === 'mandate' && c.founder !== pid) return 'Eine Mandatsänderung schlägt die Clanleitung vor';
    if (type === 'trade' && !this.canManage(c, pid)) return 'Eine große Order schlagen nur die Fondsmanager vor';
    if (type === 'manager') {
      const vc = this.#voteCfg();
      const share = (acc.units?.[pid] ?? 0) / acc.totalUnits;
      if (!(share > EPS) || share * 100 < vc.minStake - 1e-9) return `Für ein Misstrauensvotum brauchst du mindestens ${pc(vc.minStake)} % der Fondsanteile (du hältst ${pc(share * 100)} %)`;
      if (!c.members.some((m) => m.id !== c.founder)) return 'Kein anderes Mitglied, das den Fonds übernehmen könnte';
    }
    if (this.#openVotes(c).some((v) => v.type === type)) return `Zu „${VOTE_TYPES[type].label}“ läuft schon eine Abstimmung`;
    const last = c.voteCool?.[type];
    const wait = last ? last + this.#voteCfg().coolH * this.#hourMs() - this.g.clock.now() : 0;
    if (wait > 0) return `„${VOTE_TYPES[type].label}“ kann erst in ${Math.ceil(wait / this.#hourMs())} Spielstunden wieder abgestimmt werden`;
    return null;
  }

  /**
   * Abstimmung starten. o: { type, mandate? | symbol?, side?, pct? | candidate? }. Stimmberechtigt sind alle, die jetzt
   * Anteile halten (auch frühere Mitglieder), gewichtet nach Anteilen.
   */
  proposeVote(p, clanId, o = {}) {
    const g = this.g;
    const c = (clanId ? this.get(clanId) : null) ?? this.clubOf(p.id);
    if (!c) throw new Error('Du bist in keinem Clan');
    const acc = this.fundAcc(c);
    if (!c.members.some((m) => m.id === p.id) && !(acc?.units?.[p.id] > EPS)) throw new Error('Nur Mitglieder und Anleger des Fonds');
    const type = String(o.type ?? '');
    const block = this.#voteBlock(c, acc, p.id, type);
    if (block) throw new Error(block);
    const params = {};
    let question;
    if (type === 'mandate') {
      const kind = String(o.mandate ?? '');
      if (!MANDATES[kind]) throw new Error('Mandat wählen: frei, Dividende, Wachstum oder Absicherung');
      const cur = c.mandate?.kind ?? 'frei';
      if (kind === cur) throw new Error(`Das Mandat ist schon „${MANDATES[kind].label}“`);
      params.mandate = kind;
      question = `Mandat von „${MANDATES[cur].label}“ auf „${MANDATES[kind].label}“ ändern?`;
    } else if (type === 'trade') {
      const s = g.stocks.get(String(o.symbol ?? '').trim().toUpperCase());
      if (!s) throw new Error('Unbekanntes Wertpapier');
      if (s.delisted) throw new Error(`${s.symbol} wird nicht mehr gehandelt`);
      const side = o.side === 'sell' ? 'sell' : o.side === 'buy' ? 'buy' : null;
      if (!side) throw new Error('Kaufen oder Verkaufen wählen');
      const pct = Math.round(Number(o.pct) * 10) / 10;
      if (!(pct >= 1 && pct <= 100)) throw new Error('Anteil am Fondsvermögen: 1 bis 100 %');
      if (side === 'buy') { const why = mandateReject(c.mandate?.kind ?? 'frei', s); if (why) throw new Error(why); }
      if (side === 'sell' && !((acc.positions?.[s.symbol]?.qty ?? 0) > 0)) throw new Error(`Der Fonds hält keine ${s.symbol}`);
      Object.assign(params, { symbol: s.symbol, side, pct });
      const eq = Math.max(0, g.equity(acc));
      question = `${side === 'buy' ? 'Kaufen' : 'Verkaufen'}: ${s.symbol} für bis zu ${pc(pct)} % des Fondsvermögens (jetzt etwa ${fmt(eq * pct / 100)} €) zum Marktpreis?`;
    } else {
      const cand = this.g.byName(cleanText(o.candidate, 24));
      if (!cand || !c.members.some((m) => m.id === cand.id)) throw new Error('Kandidat muss Mitglied des Clans sein');
      if (cand.id === c.founder) throw new Error(`${cand.name} führt den Fonds bereits`);
      params.candidate = cand.id;
      params.candidateName = cand.name;
      question = `${cand.name} statt ${this.#name(c.founder)} als Clanleitung und Fondsmanager?`;
    }
    const weights = Object.fromEntries(Object.entries(acc.units).filter(([pid, u]) => u > EPS && g.players.has(pid)));
    const total = r4(Object.values(weights).reduce((a, u) => a + u, 0));
    if (!(total > EPS)) throw new Error('Noch keine Anteile im Umlauf – ohne Anleger keine Abstimmung');
    const vc = this.#voteCfg();
    const now = g.clock.now();
    const v = { id: uid(4), type, params, question, by: p.id, byName: p.name, createdAt: now, endsAt: now + vc.hours * this.#hourMs(), quorum: vc.quorum, weights, total, ballots: {}, status: 'open' };
    c.votes = [v, ...(c.votes ?? [])];
    this.#dirty();
    this.#log(c, `Abstimmung gestartet (${p.name}): ${question}`);
    g.log('clan', `Clan-Fonds „${c.name}“: Abstimmung „${VOTE_TYPES[type].label}“ gestartet – ${question}`);
    for (const pid of Object.keys(weights)) {
      if (pid === p.id) continue;
      this.g.notify(pid, { kind: 'fund', title: `Abstimmung im Clan-Fonds „${c.name}“`, text: `${p.name} fragt: ${question} Du stimmst mit ${pc((weights[pid] / total) * 100)} % der Anteile ab – Quorum ${pc(vc.quorum * 100)} %, Laufzeit ${pc(vc.hours)} Spielstunden.`, action: { tab: 'clans' } });
    }
    return v;
  }

  /** Stimme abgeben oder ändern (bis das Ergebnis feststeht): choice 'yes' | 'no' */
  castVote(p, clanId, voteId, choice) {
    const c = (clanId ? this.get(clanId) : null) ?? this.clubOf(p.id);
    const v = c ? this.#openVotes(c).find((x) => x.id === String(voteId ?? '')) : null;
    if (!v) throw new Error('Abstimmung nicht gefunden oder schon beendet');
    if (!(v.weights[p.id] > EPS)) throw new Error('Abstimmen dürfen nur Anleger, die beim Start Anteile hielten');
    if (choice !== 'yes' && choice !== 'no') throw new Error('Ja oder Nein wählen');
    if (!(this.#eff(c, v, p.id) > EPS)) throw new Error('Du hältst keine Anteile mehr – deine Stimme zählt nicht');
    v.ballots[p.id] = choice;
    this.#dirty();
    this.#decide(c, v, false);
    return v;
  }

  /** zählendes Gewicht: Anteile beim Start, höchstens die jetzt gehaltenen (wer zurückgibt, verliert Gewicht) */
  #eff(c, v, pid) { return Math.min(v.weights[pid] ?? 0, this.fundAcc(c)?.units?.[pid] ?? 0); }

  #tally(c, v) {
    let yes = 0, no = 0, pend = 0;
    for (const pid of Object.keys(v.weights)) {
      const w = this.#eff(c, v, pid);
      if (v.ballots[pid] === 'yes') yes += w; else if (v.ballots[pid] === 'no') no += w; else pend += w;
    }
    return { yes, no, pend, voted: yes + no };
  }

  /** Ergebnis feststellen: vorzeitig, sobald es sich nicht mehr ändern kann, sonst zum Ablauf */
  #decide(c, v, expired) {
    const t = this.#tally(c, v);
    const q = v.quorum * v.total - 1e-9;
    if (expired) {
      if (t.voted < q) return this.#closeVote(c, v, 'abgelehnt', `Quorum verfehlt (${fmt((t.voted / v.total) * 100)} % der Anteile abgestimmt, nötig ${pc(v.quorum * 100)} %)`, t);
      return t.yes > t.no + EPS ? this.#closeVote(c, v, 'angenommen', null, t) : this.#closeVote(c, v, 'abgelehnt', 'keine Mehrheit dafür', t);
    }
    if (t.voted >= q && t.yes > t.no + t.pend + EPS) return this.#closeVote(c, v, 'angenommen', null, t);
    if (t.yes + t.pend <= t.no + EPS) return this.#closeVote(c, v, 'abgelehnt', 'Mehrheit dagegen', t);
    if (t.voted + t.pend < q) return this.#closeVote(c, v, 'abgelehnt', 'Quorum nicht mehr erreichbar', t);
    return null;
  }

  #closeVote(c, v, status, why, t = this.#tally(c, v)) {
    const g = this.g;
    v.status = status;
    v.decidedAt = g.clock.now();
    v.final = { yes: t.yes, no: t.no, voted: t.voted };
    let result = why ?? '';
    if (status === 'angenommen') {
      try { result = this.#applyVote(c, v); } catch (e) { result = `nicht umgesetzt: ${e.message}`; v.failed = true; }
    }
    v.result = result;
    (c.voteCool ??= {})[v.type] = v.decidedAt;
    // beendete Abstimmungen begrenzen
    let closed = 0;
    c.votes = (c.votes ?? []).filter((x) => x.status === 'open' || ++closed <= VOTES_KEEP);
    this.#dirty();
    const head = `${status === 'angenommen' ? 'Angenommen' : status === 'abgelehnt' ? 'Abgelehnt' : 'Abgebrochen'}: ${v.question}`;
    const share = (x) => `${pc((x / v.total) * 100)} %`;
    const counts = status === 'abgebrochen' ? '' : ` Ja ${share(t.yes)}, Nein ${share(t.no)} der Anteile.`;
    this.#log(c, `${head}${result ? ` – ${result}` : ''}`);
    g.log('clan', `Clan-Fonds „${c.name}“: ${head}${result ? ` – ${result}` : ''}`);
    for (const pid of Object.keys(v.weights)) {
      if (!g.players.has(pid)) continue;
      const b = v.ballots?.[pid];
      const ok = status === 'angenommen';
      const right = b && status !== 'abgebrochen' ? (b === 'yes') === ok : null;
      const mine = b ? ` Du hast mit ${b === 'yes' ? 'Ja' : 'Nein'} gestimmt${right === null ? '' : right ? ' – so ist es auch gekommen' : ' – du wurdest überstimmt'}.` : ' Du hast nicht abgestimmt.';
      g.notify(pid, {
        kind: 'fund', title: `Abstimmung im Clan-Fonds „${c.name}“ ${status}`,
        text: `${v.question}${counts}${result ? ` ${result.charAt(0).toUpperCase()}${result.slice(1)}.` : ''}${mine}`,
        facts: [
          status !== 'abgebrochen' && ['Ergebnis', `${status}: Ja ${share(t.yes)} · Nein ${share(t.no)}`, ok ? 'pos' : 'neg'],
          ['Beteiligung', `${share(t.voted)} der Anteile (Quorum ${pc(v.quorum * 100)} %)`],
          ['Deine Stimme', b ? `${b === 'yes' ? 'Ja' : 'Nein'}${right === null ? '' : right ? ' – wie entschieden' : ' – überstimmt'} (${share(v.weights[pid] ?? 0)} der Anteile)` : 'nicht abgestimmt', right === null ? null : right ? 'pos' : 'neg'],
          result && ['Umsetzung', result.charAt(0).toUpperCase() + result.slice(1)],
        ],
        action: { tab: 'clans' },
      });
    }
    return v;
  }

  /** angenommenes Ergebnis umsetzen; liefert den Ergebnistext */
  #applyVote(c, v) {
    const g = this.g;
    if (v.type === 'mandate') {
      const kind = v.params.mandate;
      if (!MANDATES[kind]) throw new Error('unbekanntes Mandat');
      if ((c.mandate?.kind ?? 'frei') !== kind) this.#applyMandate(c, kind, null, 'Die Anleger haben per Abstimmung ein neues Mandat beschlossen.');
      return `Mandat jetzt „${MANDATES[kind].label}“`;
    }
    if (v.type === 'manager') {
      const pid = v.params.candidate;
      const name = this.#name(pid);
      if (!g.players.has(pid) || !c.members.some((m) => m.id === pid)) throw new Error(`${v.params.candidateName ?? name} ist kein Mitglied mehr`);
      if (c.founder === pid) return `${name} führt den Fonds bereits`;
      const old = c.founder;
      c.founder = pid;
      c.fundManagers = (c.fundManagers ?? []).filter((x) => x !== pid);
      const acc = this.fundAcc(c);
      if (acc) { g.ex.cancelAll(acc.id); acc.owner = pid; g.markDirty(acc); }
      this.#dirty();
      this.#notifyMembers(c, { title: `${name} führt jetzt den Clan und den Fonds`, text: `Misstrauensvotum angenommen: ${this.#name(old)} gibt Clanleitung und Fondsverwaltung ab. Offene Fondsorders wurden gestrichen.` });
      return `${name} ist jetzt Clanleitung und Fondsmanager`;
    }
    return this.#execTrade(c, v);
  }

  /** große Order einer angenommenen Abstimmung zum Marktpreis aufgeben (über den normalen Orderweg, mit allen Prüfungen) */
  #execTrade(c, v) {
    const g = this.g;
    const acc = this.fundAcc(c);
    const s = g.stocks.get(v.params.symbol);
    if (!acc || !s) throw new Error('Wertpapier oder Fonds nicht mehr vorhanden');
    if (s.delisted) throw new Error(`${s.symbol} wird nicht mehr gehandelt`);
    const pid = this.canManage(c, v.by) ? v.by : c.founder;
    const p = g.players.get(pid);
    if (!p) throw new Error('kein Fondsmanager');
    const side = v.params.side;
    const px = (side === 'buy' ? s.book.bestAsk() : s.book.bestBid()) ?? s.last;
    if (!(px > 0)) throw new Error('kein Kurs');
    const budget = (Math.max(0, g.equity(acc)) * v.params.pct) / 100;
    let qty = Math.floor((side === 'buy' ? Math.min(budget, this.freeCash(acc) * 0.98) : budget) / px);
    if (side === 'sell') qty = Math.min(qty, Math.max(0, Math.floor(acc.positions?.[s.symbol]?.qty ?? 0)));
    if (!(qty >= 1)) throw new Error(side === 'buy' ? 'zu wenig freie Liquidität' : `der Fonds hält keine ${s.symbol} mehr`);
    this.#approved = { acc: acc.id, symbol: s.symbol, side, qty };
    if (side === 'buy') (acc.votedQty ??= {})[s.symbol] = (acc.votedQty?.[s.symbol] ?? 0) + qty;   // zählt nicht zur Tagessumme (fundBuysToday)
    try {
      g.placeOrder(p, { symbol: s.symbol, side, type: 'market', qty, account: 'fund' });
    } finally { this.#approved = null; }
    return `Market-Order über ${qty} ${s.symbol} (${side === 'buy' ? 'Kauf' : 'Verkauf'}, etwa ${fmt(qty * px)} €) aufgegeben${g.ex.isContinuous(s) ? '' : ' – sie wartet auf die nächste Auktion'}`;
  }

  /** Ansicht einer Abstimmung für viewerId (Anteile als Bruchteil der stimmberechtigten Anteile) */
  #voteView(c, v, viewerId) {
    const open = v.status === 'open';
    const t = open ? this.#tally(c, v) : (v.final ?? { yes: 0, no: 0, voted: 0 });
    const tot = v.total || 1;
    const myW = open ? this.#eff(c, v, viewerId) : (v.weights[viewerId] ?? 0);
    return {
      id: v.id, type: v.type, label: VOTE_TYPES[v.type]?.label ?? v.type, question: v.question, by: v.byName, createdAt: v.createdAt, endsAt: v.endsAt,
      status: v.status, result: v.result ?? null, failed: !!v.failed, decidedAt: v.decidedAt ?? null, quorum: v.quorum,
      yes: t.yes / tot, no: t.no / tot, voted: t.voted / tot, eligible: Object.keys(v.weights).length, ballots: Object.keys(v.ballots).length,
      my: v.ballots[viewerId] ?? null, myWeight: myW / tot, canVote: open && myW > EPS,
      params: { ...v.params, candidate: undefined, mandateLabel: v.params.mandate ? MANDATES[v.params.mandate]?.label : undefined },
    };
  }

  /** Abstimmungsteil der Fondsansicht */
  #votesView(c, acc, viewerId) {
    const vc = this.#voteCfg();
    const can = {};
    for (const type of Object.keys(VOTE_TYPES)) can[type] = viewerId ? this.#voteBlock(c, acc, viewerId, type) : 'Bitte anmelden';
    return {
      open: this.#openVotes(c).map((v) => this.#voteView(c, v, viewerId)),
      past: (c.votes ?? []).filter((v) => v.status !== 'open').slice(0, 8).map((v) => this.#voteView(c, v, viewerId)),
      can,   // je Art: null = darf starten, sonst Grund
      types: Object.entries(VOTE_TYPES).map(([key, x]) => ({ key, label: x.label, who: x.who })),
      candidates: c.members.filter((m) => m.id !== c.founder).map((m) => this.#name(m.id)),
      rules: { tradePct: vc.tradePct, quorum: vc.quorum, hours: vc.hours, coolH: vc.coolH, minStake: vc.minStake },
      directMandate: !this.#othersHold(acc, c.founder),
    };
  }

  // ================================================================ Fonds
  openFund(p) {
    const c = this.#founderOnly(p);
    if (c.fundId) throw new Error('Der Clan hat bereits einen Fonds');
    const acc = {
      id: `f:${c.id}`, owner: p.id, kind: 'fund', clubId: c.id, name: `${c.name} (Fonds)`,
      cash: 0, positions: {}, realized: 0, fees: 0, trades: 0, rules: { noShort: true }, locked: false,
      recalls: [], borrowAccrued: 0, units: {}, totalUnits: 0, feeOwed: 0, feesPaid: 0, openedAt: Date.now(),
    };
    this.g.battleAccounts.set(acc.id, acc);
    this.g.markDirty(acc);
    c.fundId = acc.id;
    this.#dirty();
    this.g.log('clan', `Clan „${c.name}“ legt einen Fonds auf`);
    this.#notifyMembers(c, { title: `Clan-Fonds „${c.name}“ aufgelegt`, text: `Anteile zu ${fmt(NAV0)} € – einzahlen unter „Clans & Fonds“.` }, p.id);
    return acc;
  }

  invest(p, amount) {
    const c = this.clubOf(p.id);
    const acc = this.fundAcc(c);
    if (!acc) throw new Error('Dein Clan hat keinen Fonds');
    amount = r2(Number(amount));
    if (!Number.isFinite(amount) || amount < this.cfg.fundMinInvest) throw new Error(`Mindestbetrag ${fmt(this.cfg.fundMinInvest)} €`);
    if (p.locked) throw new Error('Depot gesperrt – keine Einzahlung möglich');
    const avail = this.g.margin(p).buyingPower - this.g.ex.reserved(p).cash;
    if (amount > avail + 1e-6) throw new Error(`Nicht genug Kaufkraft im Hauptdepot (verfügbar ${fmt(Math.max(0, avail))} €)`);
    const nav = this.tradeNav(acc);   // außerhalb der Börsenzeit zu den Indikationen (kein Late Trading)
    // Totalverlust (Eigenkapital 0 bei ausgegebenen Anteilen): amount / 0 ergäbe unendlich viele Anteile
    if (!(nav >= 0.01 && Number.isFinite(nav))) throw new Error('Einzahlung nicht möglich: der Anteilswert des Fonds ist 0');
    const held = (acc.units[p.id] ?? 0) * nav;
    const cap = this.cfg.fundMaxInvest;
    if (cap > 0 && held + amount > cap + 1e-6) throw new Error(`Höchstens ${fmt(cap)} € je Spieler im Fonds (bisher ${fmt(held)} €)`);
    const units = r4(amount / nav);
    if (!(units > 0)) throw new Error('Betrag zu klein');
    p.cash -= amount;
    acc.cash += amount;
    acc.units[p.id] = r4((acc.units[p.id] ?? 0) + units);
    acc.totalUnits = sumUnits(acc);
    (acc.unitCost ??= {})[p.id] = r2((acc.unitCost[p.id] ?? 0) + amount);   // Einstand je Anleger (für die Steuer bei Rückgabe)
    this.#book(p, acc, 'invest', units, nav, amount);
    return { units, nav, amount };
  }

  redeem(p, clubId, units) {
    const c = this.get(clubId) ?? this.clubOf(p.id);
    const acc = this.fundAcc(c);
    if (!acc) throw new Error('Fonds nicht gefunden');
    const have = acc.units[p.id] ?? 0;
    if (have <= EPS) throw new Error('Du hältst keine Anteile an diesem Fonds');
    let u = units === 'all' ? have : r4(Number(units));
    if (!(u > 0)) throw new Error('Ungültige Anzahl Anteile');
    if (u > have + 1e-6) throw new Error(`Du hältst nur ${fmt(have)} Anteile`);
    u = Math.min(u, have);
    const nav = this.tradeNav(acc);   // außerhalb der Börsenzeit zu den Indikationen (kein Late Trading)
    const last = Math.abs((acc.totalUnits ?? 0) - u) < 1e-6 && !Object.keys(acc.positions).length;
    let value = last ? r2(acc.cash) : r2(u * nav);
    const free = this.freeCash(acc);
    // Rundung: der Betrag ist auf Cent gerundet, die freie Liquidität nicht – unter einem Cent Unterschied nicht ablehnen
    if (value > free && value - free < 0.01) value = Math.floor(free * 100) / 100;
    if (value > free + 0.005) {
      throw new Error(`Nicht genug freie Liquidität im Fonds (frei ${fmt(free)} €, benötigt ${fmt(value)} €). Bitte den Fondsmanager, zuerst Positionen zu verkaufen.`);
    }
    acc.cash -= value;
    p.cash += value;
    const cost = this.#takeCost(acc, p.id, u / have);
    acc.units[p.id] = r4(have - u);
    if (acc.units[p.id] <= EPS) delete acc.units[p.id];
    acc.totalUnits = sumUnits(acc);
    this.#book(p, acc, 'redeem', u, nav, value, cost === null ? 0 : r2(value - cost));
    return { units: u, nav, amount: value };
  }

  /** Anteil des Einstands eines Anlegers ausbuchen (null: alter Spielstand ohne Einstand → Gewinn unbekannt, steuerfrei) */
  #takeCost(acc, pid, share) {
    const c = acc.unitCost?.[pid];
    if (c === undefined) return null;
    const part = r2(c * Math.min(1, share));
    if (share >= 1 - 1e-9) delete acc.unitCost[pid]; else acc.unitCost[pid] = r2(c - part);
    return part;
  }

  #book(p, acc, side, units, nav, amount, gain = 0) {
    const g = this.g;
    // realized: Gewinn/Verlust der Rückgabe (Anteilswert minus Einstand) – wird beim Anleger versteuert (tax.js)
    g.recordFill({ ts: Date.now(), owner: p.id, account: p.id, symbol: acc.id, side, qty: units, price: nav, fee: 0, realized: gain, kind: 'fund' });
    g.markDirty(p);
    g.markDirty(acc);
    this.#dirty();
    if (p.id !== acc.owner) g.sendTo(acc.owner, { type: 'fund', text: `${p.name} ${side === 'invest' ? 'zahlt' : 'entnimmt'} ${fmt(amount)} € (${fmt(units)} Anteile zu ${fmt(nav)} €)` });
  }

  /** Fonds auflösen: Orders streichen, Positionen zum letzten Kurs schließen, Cash anteilig auszahlen */
  liquidate(c, reason = 'Saisonende', { perfFee = false } = {}) {
    const g = this.g;
    const acc = this.fundAcc(c);
    if (!acc) return;
    for (const v of this.#openVotes(c)) this.#closeVote(c, v, 'abgebrochen', `Fonds aufgelöst (${reason})`);
    g.ex.cancelAll(acc.id);
    const now = Date.now();
    for (const [sym, pos] of Object.entries(acc.positions)) {
      const px = g.priceOf(sym);
      const realized = (px - pos.avgCost) * pos.qty;
      acc.cash += pos.qty * px;
      acc.realized = (acc.realized ?? 0) + realized;
      g.recordFill({ ts: now, owner: acc.owner, account: acc.id, symbol: sym, side: pos.qty > 0 ? 'sell' : 'buy', qty: Math.abs(pos.qty), price: px, fee: 0, realized, kind: 'fundclose' });
    }
    acc.positions = {};
    if (perfFee) { try { this.#payPerfFee(c, acc); } catch (e) { console.warn('[fonds/erfolgsgebühr]', e.message); } }   // nur zum Saisonende (seasonEnd)
    c.fundTraders = null;
    c.feeForfeit = {};
    const holders = Object.entries(acc.units ?? {}).filter(([pid, u]) => u > EPS && g.players.has(pid));   // gelöschte Konten: Anteil an die übrigen
    const total = holders.reduce((a, [, u]) => a + u, 0);
    const base = Math.max(0, acc.cash);
    let rest = base;
    const nav = total > EPS ? base / total : NAV0;
    holders.forEach(([pid, u], i) => {
      const pay = i === holders.length - 1 ? r2(rest) : r2((base * u) / total);
      rest -= pay;
      const p = g.players.get(pid);
      if (!p) return;
      p.cash += pay;
      const cost = this.#takeCost(acc, pid, 1);
      g.recordFill({ ts: now, owner: pid, account: pid, symbol: acc.id, side: 'redeem', qty: u, price: nav, fee: 0, realized: cost === null ? 0 : r2(pay - cost), kind: 'fund' });
      g.markDirty(p);
      g.notify(pid, { kind: 'clan', title: `Fonds „${c.name}“ ausgezahlt`, text: `${reason}: ${fmt(u)} Anteile zu ${fmt(nav)} € = ${fmt(pay)} € gutgeschrieben.`, action: { tab: 'clans' } });
    });
    Object.assign(acc, { cash: 0, units: {}, totalUnits: 0, feeOwed: 0, locked: false, unitCost: {}, forfeitCost: 0 });
    g.markDirty(acc);
    this.#dirty();
  }

  /**
   * Spieler wird gelöscht (game.js, VOR dem Entfernen aus g.players): Mitgliedschaft beenden und Fondsanteile sofort
   * zurücknehmen. Ist der Spieler einziger Anleger, wird der Fonds aufgelöst; sonst werden die Anteile aus freier
   * Liquidität ausgezahlt – reicht die nicht, verfallen sie zugunsten der übrigen Anleger. So bleibt kein Fondsvermögen
   * ohne Eigentümer zurück, und eine spätere Auflösung zahlt nicht an ein Konto, das es nicht mehr gibt.
   */
  dropPlayer(pid) {
    const p = this.g.players.get(pid);
    const mine = this.clubOf(pid);
    if (mine) this.#removeMember(mine, pid, `${p?.name ?? 'Ein Mitglied'} hat den Clan verlassen (Konto gelöscht)`);
    for (const c of [...this.clubs.values()]) {
      const acc = this.fundAcc(c);
      const u = acc?.units?.[pid];
      if (!(u > EPS)) continue;
      if (Object.keys(acc.units).every((k) => k === pid || !(acc.units[k] > EPS))) { this.liquidate(c, 'Konto gelöscht'); continue; }
      if (p) { try { this.redeem(p, c.id, 'all'); continue; } catch { /* zu wenig freie Liquidität */ } }
      // verfallener Einstand: geht nicht als „Gewinn“ in die Erfolgsgebühr ein
      acc.forfeitCost = r2((acc.forfeitCost ?? 0) + (acc.unitCost?.[pid] ?? u * NAV0));
      delete acc.units[pid];
      if (acc.unitCost) delete acc.unitCost[pid];
      acc.totalUnits = sumUnits(acc);
      this.g.markDirty(acc); this.#dirty();
    }
    for (const c of this.clubs.values()) {
      const n = c.invites.length;
      c.invites = c.invites.filter((i) => i.pid !== pid);
      if (n !== c.invites.length) this.#dirty();
    }
  }

  // ================================================================ Takt & Saison
  tick() {
    const g = this.g;
    if (g.tickCount % 10 !== 0) return;
    // Mitglieder, die es nicht mehr gibt (gelöscht), entfernen – ihre Anteile verfallen zugunsten der übrigen Anleger
    for (const c of [...this.clubs.values()]) {
      for (const m of [...c.members]) if (!g.players.has(m.id)) this.#removeMember(c, m.id, 'Ein gelöschtes Konto hat den Clan verlassen');
      if (!this.clubs.has(c.id)) continue;
      const acc = this.fundAcc(c);
      if (acc) {
        for (const pid of Object.keys(acc.units)) {
          if (g.players.has(pid)) continue;
          delete acc.units[pid];
          acc.totalUnits = sumUnits(acc);
          g.markDirty(acc); this.#dirty();
        }
      }
      const n = c.invites.length;
      c.invites = c.invites.filter((i) => Date.now() - i.ts < INVITE_MS);
      if (n !== c.invites.length) this.#dirty();
      // Abstimmungen: abgelaufene auszählen, ohne Fonds abbrechen
      for (const v of this.#openVotes(c)) {
        try {
          if (!acc) this.#closeVote(c, v, 'abgebrochen', 'Der Fonds besteht nicht mehr');
          else this.#decide(c, v, g.clock.now() >= v.endsAt);   // auch vorzeitig: Rückgaben können das Ergebnis festlegen
        } catch (e) { console.warn('[fonds/abstimmung]', e.message); }
      }
    }
    // Verwaltungsgebühr: einmal je Handelstag, anteilig aus dem Jahressatz, an den Manager
    if (this.feeDay === null) { this.feeDay = g.day; this.#dirty(); return; }
    if (g.day === this.feeDay) return;
    const days = Math.min(5, Math.max(1, g.day - this.feeDay));
    this.feeDay = g.day;
    this.#dirty();
    for (const acc of this.funds()) { acc.dayNav = this.nav(acc); g.markDirty(acc); }   // Tagesstart für „Heute“ im Fondsdepot
    const rate = this.cfg.fundFeeRate;
    if (!(rate > 0)) return;
    for (const acc of this.funds()) {
      if (!(acc.totalUnits > 0)) continue;
      // Vorlaufhandel der Clanleitung: keine Verwaltungsgebühr für den Rest der Saison
      const club = this.get(acc.clubId);
      if (club?.feeForfeit?.[acc.owner] === g.season.n) { acc.feeOwed = 0; continue; }
      acc.feeOwed = (acc.feeOwed ?? 0) + (Math.max(0, g.equity(acc)) * rate * days) / g.cfg.daysPerYear;
      const pay = r2(Math.min(acc.feeOwed, this.freeCash(acc)));
      const mgr = g.players.get(acc.owner);
      if (pay < 0.01 || !mgr) continue;
      acc.feeOwed -= pay;
      acc.cash -= pay; acc.fees = (acc.fees ?? 0) + pay; acc.realized = (acc.realized ?? 0) - pay; acc.feesPaid = (acc.feesPaid ?? 0) + pay;
      mgr.cash += pay;
      g.recordFill({ ts: Date.now(), owner: mgr.id, account: acc.id, symbol: '-', side: 'fee', qty: 0, price: 0, fee: pay, realized: -pay, kind: 'fundfee' });
      g.markDirty(acc); g.markDirty(mgr);
    }
  }

  /** Saisonende: alle Fonds auflösen und auszahlen, BEVOR die Depots zurückgesetzt werden */
  seasonEnd(reason = null) {
    // Clan-Chronik und Abschlussbrief des Fondsmanagers (playerai.js) – nur zur gewerteten Saison, vor der Auflösung
    if (!reason) {
      for (const c of this.clubs.values()) {
        try { this.g.pai?.chronicle(c); } catch (e) { console.warn('[clan-chronik]', e.message); }
        try { if (c.fundId) this.g.pai?.fundLetter(c, 'abschluss'); } catch (e) { console.warn('[fondsbrief]', e.message); }
      }
    }
    for (const c of this.clubs.values()) if (c.fundId) this.liquidate(c, reason ?? `Saisonende ${this.g.season.n}`, { perfFee: true });
  }

  // ================================================================ Ansichten
  /**
   * Clan-Rangliste: Mittel der gewerteten Mitglieder (mind. minTradesRanked Trades). Gereiht wird wie Spieler und Ligen nach
   * der Wertungsrendite, und erst ab CLAN_MIN_RANKED gewerteten Mitgliedern – sonst führt ein Ein-Personen-Clan mit Hebel.
   * Laufende Spielstände: ab der nächsten Saison (progress.rules2On), bis dahin die Rendite ab einem Mitglied.
   */
  ranking(rows = this.g.prog.rows ?? []) {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out = [];
    const neu = this.g.prog.rules2On(), score = neu && this.g.prog.riskOn();
    const avg = (list, k) => (list.length ? list.reduce((a, r) => a + r[k], 0) / list.length : null);
    for (const c of this.clubs.values()) {
      const ranked = c.members.map((m) => byId.get(m.id)).filter((r) => r?.ranked);
      const acc = this.fundAcc(c);
      out.push({
        id: c.id, name: c.name, tag: c.tag, emblem: clanEmblem(c), members: c.members.length, ranked: ranked.length, open: c.open,
        returnPct: avg(ranked, 'returnPct'), scorePct: score ? avg(ranked, 'scorePct') : null,
        nav: acc ? this.nav(acc) : null,
      });
    }
    const rated = (x) => x.ranked >= (neu ? CLAN_MIN_RANKED : 1);
    const val = (x) => x.scorePct ?? x.returnPct;
    const withRet = out.filter(rated).sort((a, b) => val(b) - val(a) || b.returnPct - a.returnPct);
    withRet.forEach((x, i) => { x.rank = i + 1; });
    return [...withRet, ...out.filter((x) => !rated(x)).sort((a, b) => b.members - a.members)];
  }

  /** Suche + Rangliste für die Clan-Ansicht */
  list(q = '') {
    const s = cleanText(q, 30).toLowerCase();
    const all = this.ranking();
    return {
      ranking: all.filter((x) => x.rank).slice(0, 50),
      results: all.filter((x) => !s || x.name.toLowerCase().includes(s) || x.tag.toLowerCase().includes(s)).slice(0, 30),
      maxMembers: this.cfg.clanMaxMembers, minTrades: this.cfg.minTradesRanked, minRanked: this.g.prog.rules2On() ? CLAN_MIN_RANKED : 1,
    };
  }

  /** Ausgabe-/Rücknahmepreis für die Anzeige, wenn er vom Anteilswert abweicht (nachts: Indikationen statt Schlusskurse) */
  #tradeNavView(acc, nav) {
    const t = this.tradeNav(acc);
    return Math.abs(t - nav) > 1e-6 ? { tradeNav: t } : {};
  }

  #fundView(c, acc, viewerId) {
    const g = this.g;
    const nav = this.nav(acc);
    const eq = Math.max(0, g.equity(acc));
    const isManager = this.canManage(c, viewerId);
    const mk = c.mandate?.kind ?? 'frei';
    let perf = null;
    try { perf = this.perfFee(c, acc, Math.max(0, g.equity(acc))); } catch { perf = null; }
    return {
      mandate: { kind: mk, label: MANDATES[mk].label, desc: MANDATES[mk].desc, since: c.mandate?.since ?? null, maxPosPct: Number(this.cfg.fundMaxPosPct ?? 25) * (mk === 'defensiv' ? 2 / 3 : 1) },
      mandates: Object.entries(MANDATES).map(([k, v]) => ({ key: k, label: v.label, desc: v.desc })),
      access: c.fundAccess ?? 'leitung', managers: this.#managers(c).map((pid) => ({ name: this.#name(pid), lead: pid === c.founder })), managersMax: Number(this.cfg.fundManagersMax ?? 3),
      frontMin: Number(this.cfg.fundFrontMin ?? 30),
      perf: perf ? { rate: perf.rate, cap: perf.cap, gain: perf.gain, fee: perf.fee, shares: perf.shares.map(({ pid, ...x }) => x) } : null,
      flags: (c.fundFlags ?? []).slice(0, 10).map(({ pid, ...f }) => f), log: (c.fundLog ?? []).slice(0, 8),
      id: acc.id, nav, ...this.#tradeNavView(acc, nav), returnPct: (nav / NAV0 - 1) * 100, totalUnits: acc.totalUnits ?? 0, equity: eq, cash: acc.cash,
      free: this.freeCash(acc), openedAt: acc.openedAt, manager: this.#name(acc.owner), isManager, trades: acc.trades ?? 0,
      feeRate: this.cfg.fundFeeRate, feesPaid: acc.feesPaid ?? 0, maxInvest: this.cfg.fundMaxInvest, minInvest: this.cfg.fundMinInvest,
      positions: Object.entries(acc.positions).filter(([, x]) => x.qty !== 0).map(([sym, x]) => {
        const last = g.stocks.get(sym)?.last ?? 0, px = g.priceOf(sym);   // Bewertung wie der Anteilswert (offex.js markPrice)
        return { symbol: sym, qty: x.qty, avgCost: x.avgCost, last, ...(px !== last ? { mark: px } : {}), value: x.qty * px, pnlPct: x.avgCost ? (px / x.avgCost - 1) * 100 : 0, weight: eq ? (x.qty * px) / eq : 0 };
      }),
      holders: Object.entries(acc.units).filter(([, u]) => u > EPS).map(([pid, u]) => ({ name: this.#name(pid), units: u, value: u * nav, share: acc.totalUnits ? u / acc.totalUnits : 0 })).sort((a, b) => b.units - a.units),
      myUnits: acc.units[viewerId] ?? 0, myValue: (acc.units[viewerId] ?? 0) * nav,
      votes: this.#votesView(c, acc, viewerId),
    };
  }

  /** Clan-Detail; Mitglieder sehen alles (Fonds, Einladungen), andere eine öffentliche Kurzfassung */
  #detail(c, p) {
    const g = this.g;
    const rows = new Map((g.prog.rows ?? []).map((r) => [r.id, r]));
    const member = !!p && c.members.some((m) => m.id === p.id);
    const rank = this.ranking().find((x) => x.id === c.id);
    const acc = this.fundAcc(c);
    return {
      id: c.id, name: c.name, tag: c.tag, emblem: clanEmblem(c), emblemCustom: !!c.emblem, open: c.open, founder: this.#name(c.founder), isFounder: !!p && c.founder === p.id,
      createdAt: c.createdAt, member, rank: rank?.rank ?? null, returnPct: rank?.returnPct ?? null, scorePct: rank?.scorePct ?? null, ranked: rank?.ranked ?? 0, minRanked: g.prog.rules2On() ? CLAN_MIN_RANKED : 1,
      maxMembers: this.cfg.clanMaxMembers, minTrades: this.cfg.minTradesRanked,
      members: c.members.map((m) => {
        const r = rows.get(m.id);
        return { name: this.#name(m.id), joinedAt: m.joinedAt, founder: m.id === c.founder, returnPct: r?.returnPct ?? 0, trades: r?.trades ?? 0, ranked: !!r?.ranked, level: r?.level ?? 1, online: g.isOnline(m.id) };
      }).sort((a, b) => b.returnPct - a.returnPct),
      invites: member && c.founder === p.id ? c.invites.map((i) => ({ name: i.name, ts: i.ts })) : [],
      wall: member ? `clan:${c.id}` : null,
      chronicle: (c.chronicle ?? []).slice(0, 8).map((e) => ({ season: e.season, text: e.text, by: e.by })),   // Clan-Chronik (öffentlich, playerai.js)
      // Briefe des Fondsmanagers: für Mitglieder und Anteilseigner
      fundLetters: member || (acc && acc.units?.[p?.id]) ? (c.fundLetters ?? []).slice(0, 4).map(({ nav, ...l }) => l) : [],
      fund: acc ? (member || acc.units[p?.id] ? this.#fundView(c, acc, p?.id) : { nav: this.nav(acc), returnPct: (this.nav(acc) / NAV0 - 1) * 100, totalUnits: acc.totalUnits ?? 0, equity: Math.max(0, g.equity(acc)) }) : null,
    };
  }

  /** eigene Sicht: mein Clan, Einladungen, Fondsanteile (auch an Fonds fremder Clans nach Austritt) */
  view(p, clubId = null) {
    if (clubId) {
      const c = this.get(clubId);
      if (!c) throw new Error('Clan nicht gefunden');
      return { club: this.#detail(c, p) };
    }
    if (!p) throw new Error('Bitte anmelden');
    const mine = this.clubOf(p.id);
    const invites = [];
    for (const c of this.clubs.values()) for (const i of c.invites) if (i.pid === p.id && Date.now() - i.ts < INVITE_MS) invites.push({ clubId: c.id, name: c.name, tag: c.tag, emblem: clanEmblem(c), members: c.members.length, ts: i.ts });
    const holdings = [];
    for (const c of this.clubs.values()) {
      const acc = this.fundAcc(c);
      const u = acc?.units?.[p.id];
      if (!u) continue;
      const nav = this.nav(acc);
      const member = c.members.some((m) => m.id === p.id);
      // Anleger ohne Mitgliedschaft stimmen hier ab (die Fondskarte sehen nur Mitglieder)
      const votes = member ? [] : this.#openVotes(c).filter((v) => v.weights[p.id] > EPS).map((v) => this.#voteView(c, v, p.id));
      holdings.push({ clubId: c.id, name: c.name, tag: c.tag, units: u, nav, ...this.#tradeNavView(acc, nav), value: u * nav, free: this.freeCash(acc), member, votes });
    }
    return { club: mine ? this.#detail(mine, p) : null, invites, holdings, fundValue: holdings.reduce((a, h) => a + h.value, 0) };
  }
}

/** Aktionen für das Gateway (WebSocket & REST) */
export function clubActions(g, need) {
  const me = (p) => ({ clan: g.clubs.view(p) });
  return {
    clans: (p, m) => ({ clans: g.clubs.list(m.q) }),
    clan: (p, m) => (m.clanId ? { clan: g.clubs.view(p, m.clanId) } : me(need(p))),
    clanCreate: (p, m) => { g.clubs.create(need(p), m); return me(p); },
    clanJoin: (p, m) => { g.clubs.join(need(p), m.clanId); return me(p); },
    clanDecline: (p, m) => { g.clubs.decline(need(p), m.clanId); return me(p); },
    clanLeave: (p) => { g.clubs.leave(need(p)); return me(p); },
    clanKick: (p, m) => { g.clubs.kick(need(p), m.name); return me(p); },
    clanInvite: (p, m) => { g.clubs.invite(need(p), m.name); return me(p); },
    clanSettings: (p, m) => { g.clubs.setOpen(need(p), !!m.open); return me(p); },
    clanEmblem: (p, m) => { g.clubs.setEmblem(need(p), m.emblem ?? null); return me(p); },
    clanMarks: () => ({ marks: g.clubs.marks() }),
    fundOpen: (p) => { g.clubs.openFund(need(p)); return me(p); },
    fundMandate: (p, m) => { g.clubs.setMandate(need(p), String(m.mandate ?? '')); return me(p); },
    fundAccess: (p, m) => { g.clubs.setAccess(need(p), String(m.access ?? ''), m.managers); return me(p); },
    fundInvest: (p, m) => ({ result: g.clubs.invest(need(p), m.amount), ...me(p) }),
    fundRedeem: (p, m) => ({ result: g.clubs.redeem(need(p), m.clanId, m.all ? 'all' : m.units), ...me(p) }),
    fundVoteStart: (p, m) => ({ vote: { id: g.clubs.proposeVote(need(p), m.clanId, m).id }, ...me(p) }),
    fundVote: (p, m) => { const v = g.clubs.castVote(need(p), m.clanId, m.voteId, m.choice); return { vote: { id: v.id, status: v.status, result: v.result ?? null }, ...me(p) }; },
  };
}
