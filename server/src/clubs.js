// Clans & Fonds: Spieler gründen einen Clan (Name, Kürzel), treten bei (offen oder per Einladung), verlassen ihn
// oder werden vom Gründer entfernt. Jeder Clan hat eine Pinnwand (Kommentare mit Ziel `clan:<id>`, nur für Mitglieder)
// und erscheint in der Clan-Rangliste (Ø Saisonrendite der gewerteten Mitglieder).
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
import { cleanText, fmt, r2, uid } from './util.js';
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
    c.mandate = { kind, since: Date.now(), by: p.id };
    this.#dirty();
    this.#log(c, `Mandat jetzt „${MANDATES[kind].label}“`);
    this.#notifyMembers(c, { title: `Fondsmandat: ${MANDATES[kind].label}`, text: `${p.name} hat das Mandat des Clan-Fonds geändert. ${MANDATES[kind].desc} Bestehende Positionen bleiben, neue Käufe werden geprüft.` }, p.id);
    return c;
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
    if (!f || f.account !== f.owner || (f.side !== 'buy' && f.side !== 'sell') || !this.g.stocks.has(f.symbol)) return;
    if (!(this.#frontFrac() > 0)) return;
    const c = this.clubOf(f.owner);
    if (!c || !c.fundId || !this.canManage(c, f.owner)) return;
    const now = this.g.clock.now();
    const list = (this.own.get(f.owner) ?? []).filter((x) => this.g.clock.dayFraction(Math.max(0, now - x.ts)) <= this.#frontFrac());
    list.push({ sym: f.symbol, side: f.side, ts: now, qty: f.qty ?? 0 });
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
    return c;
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
    const nav = this.nav(acc);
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
    const nav = this.nav(acc);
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
  /** Clan-Rangliste: Ø Saisonrendite der Mitglieder mit mind. minTradesRanked Trades */
  ranking(rows = this.g.prog.rows ?? []) {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out = [];
    for (const c of this.clubs.values()) {
      const ranked = c.members.map((m) => byId.get(m.id)).filter((r) => r?.ranked);
      const acc = this.fundAcc(c);
      out.push({
        id: c.id, name: c.name, tag: c.tag, emblem: clanEmblem(c), members: c.members.length, ranked: ranked.length, open: c.open,
        returnPct: ranked.length ? ranked.reduce((a, r) => a + r.returnPct, 0) / ranked.length : null,
        nav: acc ? this.nav(acc) : null,
      });
    }
    const withRet = out.filter((x) => x.returnPct !== null).sort((a, b) => b.returnPct - a.returnPct);
    withRet.forEach((x, i) => { x.rank = i + 1; });
    return [...withRet, ...out.filter((x) => x.returnPct === null).sort((a, b) => b.members - a.members)];
  }

  /** Suche + Rangliste für die Clan-Ansicht */
  list(q = '') {
    const s = cleanText(q, 30).toLowerCase();
    const all = this.ranking();
    return {
      ranking: all.filter((x) => x.rank).slice(0, 50),
      results: all.filter((x) => !s || x.name.toLowerCase().includes(s) || x.tag.toLowerCase().includes(s)).slice(0, 30),
      maxMembers: this.cfg.clanMaxMembers, minTrades: this.cfg.minTradesRanked,
    };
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
      id: acc.id, nav, returnPct: (nav / NAV0 - 1) * 100, totalUnits: acc.totalUnits ?? 0, equity: eq, cash: acc.cash,
      free: this.freeCash(acc), openedAt: acc.openedAt, manager: this.#name(acc.owner), isManager, trades: acc.trades ?? 0,
      feeRate: this.cfg.fundFeeRate, feesPaid: acc.feesPaid ?? 0, maxInvest: this.cfg.fundMaxInvest, minInvest: this.cfg.fundMinInvest,
      positions: Object.entries(acc.positions).filter(([, x]) => x.qty !== 0).map(([sym, x]) => {
        const last = g.stocks.get(sym)?.last ?? 0, px = g.priceOf(sym);   // Bewertung wie der Anteilswert (offex.js markPrice)
        return { symbol: sym, qty: x.qty, avgCost: x.avgCost, last, ...(px !== last ? { mark: px } : {}), value: x.qty * px, pnlPct: x.avgCost ? (px / x.avgCost - 1) * 100 : 0, weight: eq ? (x.qty * px) / eq : 0 };
      }),
      holders: Object.entries(acc.units).filter(([, u]) => u > EPS).map(([pid, u]) => ({ name: this.#name(pid), units: u, value: u * nav, share: acc.totalUnits ? u / acc.totalUnits : 0 })).sort((a, b) => b.units - a.units),
      myUnits: acc.units[viewerId] ?? 0, myValue: (acc.units[viewerId] ?? 0) * nav,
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
      createdAt: c.createdAt, member, rank: rank?.rank ?? null, returnPct: rank?.returnPct ?? null, ranked: rank?.ranked ?? 0,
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
      holdings.push({ clubId: c.id, name: c.name, tag: c.tag, units: u, nav, value: u * nav, free: this.freeCash(acc), member: c.members.some((m) => m.id === p.id) });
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
  };
}
