// Stufen: Funktionen schrittweise freischalten, damit neue Spieler nicht überfordert werden.
//
// Die Tabelle (Funktion → Bedingung, Erklärtext) steht in public/js/unlocks.js und gilt im Browser genauso.
// Hier: Stand je Spieler (p.unl), Prüfung bei den Befehlen (runAction im Gateway ruft check() auf), Freischalten mit
// Hinweis (Kategorie „Erfolge & Fortschritt“), Eintrag „Als Nächstes freischalten“ in „Mein Tag“, Opt-out im Profil.
//
// Regeln:
// - Nur neue Konten starten gestuft (start() bei der Registrierung). Wer kein p.unl hat, ist Bestandsspieler: Er
//   bekommt beim ersten Zugriff p.unl = {legacy: true, all: true} – ihm wird nie etwas weggenommen.
// - Rivalen (Bots) sind nie gesperrt. KI-Agenten (MCP, Handelsschlüssel) handeln im Namen ihres Spielers und folgen
//   deshalb dessen Stufen (Vorgabe unlAgents = an) – sonst ließe sich jede Sperre mit einem Schlüssel umgehen. Der
//   Schlüssel selbst bleibt von Anfang an verfügbar (Lesen, Aktienhandel). Abschalten kann es nur der Admin.
// - Firma gründen (firm) hängt an derselben Tabelle (Stufe 8); Bestandsspieler, Opt-out und die Admin-Freigabe
//   „Firma vorzeitig freigeben“ (p.firmEarly) sind frei.
// - Einmal Freigeschaltetes bleibt frei (p.unl.got), auch wenn Trades zum Saisonende auf 0 gehen.
// - Gesperrt wird nur das Eröffnen: Verkaufen, Streichen, Austreten, Zurückgeben und Andienen bleiben immer möglich.
// - Battle- und Fondsdepots folgen den Regeln des Battles bzw. Clans (die selbst freigeschaltet sein müssen).
import { registerTodo } from './todo.js';
import { levelOf, xpForLevel } from './progress.js';
import { OFFER_AT } from './holdings.js';
import {
  UNL_FEATURES, UNL_BY_ID, UNL_ADV_TYPES, UNL_MAX_LEVEL, unlReq, unlMet, unlReqText, unlMissText, unlLockedText, unlKindFeature, unlStages,
} from '../public/js/unlocks.js';

/** Befehle, die eine Funktion eröffnen (Austreten, Ablehnen, Verkaufen usw. sind nicht dabei) */
const ACTION_FEATURE = {
  challenge: 'battles', tourJoin: 'battles', firmFound: 'firm',
  clanCreate: 'clans', clanJoin: 'clans', fundOpen: 'clans', fundInvest: 'clans',
  partyFound: 'politics', partyJoin: 'politics', propose: 'politics', cosign: 'politics', lobby: 'politics',
  squeezeOut: 'takeover',
};

export class Unlocks {
  constructor(g) { this.g = g; }
  get cfg() { return this.g.cfg; }

  /** neues Konto: gestuft starten */
  start(p) {
    if (!p || p.rival || p.unl) return;
    // d0: Bezug für vergangene Handelstage – der laufende Handelstag zählt erst nach der Schlussauktion (inSession)
    const day = this.g.day ?? 0;
    p.unl = { at: Date.now(), day0: day, d0: day - (this.#inSession() ? 1 : 0), got: {}, all: false, trades: 0, lastTrades: p.trades ?? 0 };
    if (p.quests) delete p.quests.chk;   // schon vergebene Aufgaben beim nächsten Aufruf gegen die Sperren prüfen (progress.js)
    this.g.markDirty(p);
  }

  /** Stand des Spielers; Bestandsspieler ohne p.unl bekommen einmalig „alles frei“ */
  #st(p) {
    if (!p.unl && !p.rival) { p.unl = { legacy: true, all: true, at: Date.now() }; this.g.markDirty(p); }
    return p.unl ?? null;
  }

  /** Gelten für diesen Spieler (und Weg) überhaupt Stufen? */
  gated(p, via = 'ws') {
    if (!p || p.rival || this.cfg.unlAllOpen) return false;
    if (via === 'mcp' && this.cfg.unlAgents === false) return false;
    const st = this.#st(p);
    return !!st && !st.all;
  }

  /** Läuft gerade ein Handelstag (Vorbörse bis Schlussauktion)? Dann ist er noch nicht „vorbei“. */
  #inSession() { const ph = this.g.market?.phase; return !!ph && ph !== 'closed'; }

  /**
   * Vergangene Handelstage seit dem Beitritt. Neue Konten (d0): nur abgeschlossene Handelstage – wer am Sonntag beitritt,
   * hat am Montag während des Handels 0 und nach der Schlussauktion 1 Handelstag. Ältere Stände: Zählung wie bisher.
   */
  daysIn(p) {
    const st = p?.unl ?? {}, day = this.g.day ?? 0;
    if (Number.isFinite(st.d0)) return Math.max(0, day - st.d0 - (this.#inSession() ? 1 : 0));
    return Math.max(0, day - (st.day0 ?? day));
  }

  /** Grenze je Handelstag erreicht? (automatische Freischaltungen; Admin-Freigaben zählen nicht) */
  #capped(p) {
    const max = Math.floor(Number(this.cfg.unlPerDay ?? 1));
    if (!(max > 0)) return false;
    const st = p.unl ?? {};
    return st.cap?.day === (this.g.day ?? 0) && (st.cap?.n ?? 0) >= max;
  }

  /** Kennzahlen für die Bedingungen (Trades über Saisons hinweg gezählt) */
  stats(p) {
    const st = p.unl ?? {};
    const t = p.trades ?? 0;
    if (st.got) {
      if (t > (st.lastTrades ?? 0)) { st.trades = (st.trades ?? 0) + t - (st.lastTrades ?? 0); this.g.markDirty(p); }
      if (t !== st.lastTrades) st.lastTrades = t;
    }
    return {
      level: levelOf(p.xp ?? 0), xp: p.xp ?? 0, trades: Math.max(st.trades ?? 0, t),
      days: this.daysIn(p), onbDone: p.onb?.done ?? {},
    };
  }

  /**
   * Neu erfüllte Bedingungen freischalten (mit Hinweis); liefert die neu freigeschalteten IDs. Höchstens unlPerDay
   * Funktionen je Handelstag (Reihenfolge der Tabelle) – der Rest folgt an den nächsten Handelstagen.
   * withLevel: Aufruf aus dem Stufenaufstieg – die Feier nennt die Funktionen, der Hinweis-Toast entfällt im Browser.
   */
  refresh(p, { withLevel = false } = {}) {
    if (!this.gated(p)) return [];
    const st = p.unl, s = this.stats(p), fresh = [];
    const day = this.g.day ?? 0;
    for (const f of UNL_FEATURES) {
      if (st.got[f.id]) continue;
      if (this.#capped(p)) break;
      if (unlMet(unlReq(f, this.cfg), s).ok) {
        st.got[f.id] = Date.now();
        fresh.push(f.id);
        st.cap = st.cap?.day === day ? { day, n: (st.cap.n ?? 0) + 1 } : { day, n: 1 };
      }
    }
    if (fresh.length) this.#announce(p, fresh, withLevel);
    return fresh;
  }

  #announce(p, ids, withLevel) {
    const g = this.g;
    g.markDirty(p);
    g.todo?.touch(p.id);
    try { g.prog?.addFresh?.(p, ids); } catch (e) { console.warn('[stufen]', e.message); }   // Neu-frei-Aufgaben (progress.js)
    const names = ids.map((id) => UNL_BY_ID[id].short ?? UNL_BY_ID[id].title);
    g.sendTo(p.id, { type: 'unlock', ids, unl: this.view(p), ...(withLevel ? { withLevel: true } : {}) });
    g.notify(p.id, { kind: 'unlock', title: `Neu freigeschaltet: ${names.join(', ')}`.slice(0, 120),
      text: ids.length === 1 ? UNL_BY_ID[ids[0]].text : 'Mehrere neue Funktionen sind frei – unter „Aufgaben & Ligen → Stufen“ steht, was sie können.',
      action: { view: 'fortschritt' } });
  }

  /** Ist die Funktion für p gesperrt? null = frei, sonst {f, req, miss} */
  lockOf(p, id, via = 'ws') {
    const f = UNL_BY_ID[id];
    if (!f || !this.gated(p, via) || p.unl.got[id]) return null;
    if (id === 'firm' && p.firmEarly) return null;   // Admin: „Firma vorzeitig freigeben“
    const req = unlReq(f, this.cfg);
    const r = unlMet(req, this.stats(p));
    if (r.ok) {
      this.refresh(p);
      if (p.unl.got[id]) return null;
      return { f, req, miss: { wait: 1 } };   // erfüllt, aber heute ist schon eine Funktion neu frei geworden
    }
    return { f, req, miss: r.miss };
  }

  #deny(lk, label) {
    const e = new Error(unlLockedText(label ? { ...lk.f, short: label } : lk.f, lk.req, lk.miss));
    e.unl = lk.f.id;
    return e;
  }

  /**
   * Gateway: vor jedem Befehl. Wirft eine deutsche Fehlermeldung, wenn der Befehl eine gesperrte Funktion braucht.
   * Liefert die benötigten (freien) Funktionen – nach erfolgreichem Befehl zählen sie für die Neu-frei-Aufgaben.
   * @returns {string[]}
   */
  check(p, name, m = {}, { via = 'ws' } = {}) {
    let used = [];
    if (this.gated(p, via)) {
      this.refresh(p);
      const needs = this.#needs(p, name, m);
      for (const [id, label] of needs) {
        const lk = this.lockOf(p, id, via);
        if (lk) throw this.#deny(lk, label);
      }
      used = needs.map(([id]) => id);
    }
    // Herausforderung an jemanden, der noch keine Battles spielen darf: gleich hier erklären
    if (name === 'challenge' && m.opponent) {
      const o = this.g.byName?.(String(m.opponent));
      const lk = o && o.id !== p.id ? this.lockOf(o, 'battles') : null;
      if (lk) throw new Error(`${o.name} kann Battles gegen Spieler erst ${unlReqText(lk.req)} spielen – fordere jemand anderen heraus oder starte ein Schnell-Battle.`);
    }
    // Clan-Einladung an jemanden, der Clans noch nicht freigeschaltet hat: er könnte nicht beitreten – gleich erklären
    if (name === 'clanInvite' && m.name) {
      const o = this.g.byName?.(String(m.name));
      const lk = o && o.id !== p.id ? this.lockOf(o, 'clans') : null;
      if (lk) throw new Error(`${o.name} kann Clans erst ab Stufe ${lk.req.level} beitreten – lade ${o.name} später noch einmal ein.`);
    }
    return used;
  }

  /** benötigte Funktionen eines Befehls: [[id, eigene Bezeichnung?], …] */
  #needs(p, name, m) {
    if (ACTION_FEATURE[name]) return [[ACTION_FEATURE[name]]];
    if (name === 'respond') return m.accept ? [['battles']] : [];
    // Warteschlange: mit „gleich gegen den Bot“ reicht das Schnell-Battle, sonst sucht sie Spieler
    if (name === 'queue') return m.bot ? [['battlebot']] : [['battles', 'Battles gegen Spieler (Warteschlange)']];
    if (name === 'rematch') {
      const bt = this.g.bat?.list?.find((b) => b.id === m.battleId);
      return bt && [bt.a, bt.b].includes('bot:index') ? [['battlebot']] : [['battles']];
    }
    if (name === 'derivOrder') return m.side === 'sell' ? [] : [['derivs']];
    if (name === 'order') return this.#orderNeeds(p, m);
    return [];
  }

  #orderNeeds(p, m) {
    const g = this.g, out = [];
    const s = g.stocks.get(String(m.symbol ?? ''));
    if (!s) return out;
    let acc;
    try { acc = g.resolveAccount(p, m.account); } catch { return out; }
    if (acc !== p) return out;   // Battle- und Fondsdepot: Regeln des Battles bzw. Clans
    const type = m.orderType ?? m.type;
    if (UNL_ADV_TYPES.has(type) || m.bracket || m.oco) out.push(['advorders']);
    const qty = Math.floor(Number(m.qty));
    if (!(qty >= 1)) return out;
    const pos = acc.positions?.[s.symbol]?.qty ?? 0;
    if (m.side === 'sell') {
      if (qty > Math.max(0, pos)) out.push(['short', 'Leerverkauf (Verkauf ohne Bestand)']);
      return out;
    }
    if (m.side !== 'buy' || pos < 0) return out;   // Eindecken ist immer erlaubt
    const kf = unlKindFeature(s.kind);
    if (kf) out.push([kf]);
    // Kredit für Käufe gibt es nicht (Kaufkraft = Guthaben); Margin betrifft nur Leerverkäufe (oben)
    try {
      if (s.kind === 'stock' && s.shares > 0 && g.holdings) {
        const have = g.holdings.stake(p.id, s.symbol)?.qty ?? 0;
        if (have + qty >= (s.shares * OFFER_AT) / 100) out.push(['takeover', `Übernahme (ab ${OFFER_AT} % Pflichtangebot)`]);
      }
    } catch { /* Schätzung fehlgeschlagen: die Börse prüft selbst */ }
    return out;
  }

  /**
   * Admin: einzelne Funktionen vorzeitig freischalten (z. B. Krypto vor Stufe 4). Wirkt wie regulär freigeschaltet
   * (p.unl.got) – mit Hinweis an den Spieler; bleibt frei. Rücknahme nur für Freigaben, die der Admin selbst gegeben hat.
   * @returns {{granted: string[], revoked: string[]}}
   */
  adminGrant(p, ids, on = true) {
    if (!p || p.rival) throw new Error('Nicht möglich für computergesteuerte Rivalen');
    const list = (Array.isArray(ids) ? ids : [ids]).map(String).filter((id) => UNL_BY_ID[id]);
    if (!list.length) throw new Error('Unbekannte Funktion');
    const st = this.#st(p);
    const out = { granted: [], revoked: [] };
    if (!st || st.all) return out;   // Bestandsspieler/Opt-out: ohnehin alles frei
    st.got ??= {}; st.early ??= {};
    for (const id of list) {
      if (on && !st.got[id]) { st.got[id] = Date.now(); st.early[id] = st.got[id]; out.granted.push(id); }
      else if (!on && st.early[id]) { delete st.got[id]; delete st.early[id]; out.revoked.push(id); }
    }
    if (out.granted.length) this.#announce(p, out.granted, false);
    else if (out.revoked.length) { this.g.markDirty(p); this.g.todo?.touch(p.id); this.g.sendTo(p.id, { type: 'unlock', ids: [], unl: this.view(p) }); }
    return out;
  }

  /** Admin-Übersicht: gesperrte Funktionen und vom Admin vorzeitig gegebene */
  adminView(p) {
    if (!p || p.rival || !this.gated(p)) return null;
    const v = this.view(p);
    return { locked: v.features.filter((x) => !x.open).map((x) => x.id), early: Object.keys(p.unl.early ?? {}) };
  }

  /** „Alle Funktionen sofort freischalten“ (Profil) – mit Bestätigung, nicht umkehrbar */
  optOut(p, confirm) {
    if (confirm !== true) throw new Error('Bitte bestätigen: Alle Funktionen sofort freischalten');
    const st = this.#st(p);
    if (!st) throw new Error('Nicht möglich');
    if (!st.all) { st.all = true; st.allAt = Date.now(); this.g.markDirty(p); this.g.todo?.touch(p.id); }
    return this.view(p);
  }

  /** Stand für den Client (steht im Profil als „unl“) */
  view(p) {
    if (!p) return null;
    const gated = this.gated(p);
    const st = p.unl ?? {};
    const s = this.stats(p);
    const capped = gated && this.#capped(p);
    const features = UNL_FEATURES.map((f) => {
      const req = unlReq(f, this.cfg);
      const at = st.got?.[f.id] ?? null;
      const r = unlMet(req, s);
      const wait = !!gated && !at && r.ok && capped;   // erfüllt, kommt am nächsten Handelstag
      return { id: f.id, req, open: !gated || !!at || (r.ok && !wait), at, miss: !gated || at || (r.ok && !wait) ? {} : wait ? { wait: 1 } : r.miss };
    });
    const next = features.find((x) => !x.open) ?? null;
    return {
      on: gated, all: !!st.all, legacy: !!st.legacy, optOut: !!st.all && !st.legacy, allOpen: !!this.cfg.unlAllOpen,
      level: s.level, xp: s.xp, levelXp: xpForLevel(s.level), nextXp: xpForLevel(s.level + 1), trades: s.trades, days: s.days,
      features, next: next?.id ?? null, maxLevel: UNL_MAX_LEVEL, stages: unlStages(this.cfg),
      nOpen: features.filter((x) => x.open).length, nAll: features.length,
    };
  }
}

/** Aktionen für das Gateway (WebSocket & REST) */
export function unlActions(g, need) {
  return {
    unlView: (p) => ({ unl: g.unl.view(need(p)) }),
    unlOptOut: (p, m) => ({ unl: g.unl.optOut(need(p), m.confirm === true) }),
  };
}

// „Mein Tag“ → „Erste Schritte“: was als Nächstes frei wird und was dafür fehlt
registerTodo('unlock', (g, p) => {
  if (!g.unl?.gated(p)) return [];
  g.unl.refresh(p);
  const v = g.unl.view(p);
  const nx = v.features.find((x) => !x.open);
  if (!nx) return [];
  const f = UNL_BY_ID[nx.id];
  const left = unlMissText(nx.miss);
  return [{ id: `unlock-${nx.id}`, group: 'start', icon: 'lock', title: `Als Nächstes freischalten: ${f.short ?? f.title}`,
    detail: `${unlReqText(nx.req)}${left ? ` – ${left}` : ''}. Du bist auf Stufe ${v.level}, ${v.nOpen} von ${v.nAll} Funktionen frei. ${f.text}`, target: { view: 'fortschritt', tab: 'unlocks' }, btn: 'Alle Stufen' }];
});
