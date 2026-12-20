// Admin-Aktionen der Spielleitung (POST /api/admin/action): Spieler verwalten, Marktereignisse auslösen,
// Kapitalmaßnahmen, Saison und Sicherung. Jede Aktion landet im Audit-Protokoll.
import { analyze as analyzeNews } from '../newsanalysis.js';
import { SCENARIOS, applyScenario } from '../scenarios.js';
import { parseRatio, splitRatioFor, reverseRatioFor } from '../splits.js';
import { clamp, fmt, cleanText } from '../util.js';
import { freshAccount } from './players.js';

export function adminAction(g, actor, action, { id, value } = {}) {
  const p = id ? g.players.get(id) : null;
  const needs = ['reset', 'ban', 'unban', 'admin', 'delete', 'cash', 'clearCompliance', 'mute', 'unmute', 'firmEarly', 'careerAdjust', 'unlGrant', 'unlRevoke'];
  if (needs.includes(action) && !p) throw new Error('Spieler nicht gefunden');
  if (p?.rival && ['admin', 'mute', 'unmute', 'firmEarly', 'careerAdjust'].includes(action)) throw new Error('Nicht möglich für computergesteuerte Rivalen');
  if (p && p.id === actor.id && ['ban', 'delete', 'admin'].includes(action)) throw new Error('Diese Aktion ist am eigenen Konto nicht möglich');
  let detail = p ? { player: p.name } : {};
  switch (action) {
    case 'reset': g.ex.cancelAll(p.id); g.bat.cancelFor(p.id, 'Depot zurückgesetzt'); Object.assign(p, freshAccount(g)); g.evt.adjust(p.id, null); break;
    case 'ban':
      p.banned = true; g.ex.cancelAll(p.id); g.bat.cancelFor(p.id, 'Spieler gesperrt');
      g.sessions.revokeAll(p.id); g.kick(p.id, 'Dein Konto wurde gesperrt.');
      if (p.pushSubs?.length) p.pushSubs = [];   // Team App: Push-Abos des gesperrten Kontos entfernen
      break;
    case 'unban': p.banned = false; break;
    case 'admin': p.isAdmin = !!value; detail.value = !!value; break;
    case 'cash': {
      const v = Number(value);
      if (!Number.isFinite(v) || Math.abs(v) > 1e9) throw new Error('Ungültiger Betrag');
      p.cash += v; detail.value = v;
      g.evt.adjust(p.id, v);   // Saisonfinale-Woche: Nachschuss zählt nicht als Rendite
      g.recordFill({ ts: Date.now(), owner: p.id, account: p.id, symbol: '-', side: v >= 0 ? 'deposit' : 'withdraw', qty: 0, price: Math.abs(v), fee: 0, realized: 0, kind: 'admin' });   // Betrag im Feld price (Journal, Prüf-Simulation)
      g.social.notify(p.id, { kind: 'admin', title: v >= 0 ? 'Nachschuss gutgeschrieben' : 'Belastung durch die Spielleitung', text: `Die Spielleitung hat deinem Hauptdepot ${fmt(Math.abs(v))} € ${v >= 0 ? 'gutgeschrieben' : 'belastet'}. Dein Bargeld beträgt jetzt ${fmt(p.cash)} €. In der Saisonfinale-Woche zählt das nicht als Rendite.`,
        facts: [[v >= 0 ? 'Gutschrift' : 'Belastung', `${fmt(Math.abs(v))} €`, v >= 0 ? 'pos' : 'neg'], ['Bargeld jetzt', `${fmt(p.cash)} €`]] });
      break;
    }
    case 'clearCompliance': p.compliance = { cases: 0, warnings: 0, fines: 0, finedTotal: 0 }; break;
    case 'mute': {
      const min = clamp(Number(value) || 60, 1, 60 * 24 * 30);
      p.mutedUntil = Date.now() + min * 60_000; detail.minutes = min; break;
    }
    case 'unmute': p.mutedUntil = 0; break;
    // Spielerfirma: Gründung schon vor der eingestellten Mindeststufe erlauben (alle übrigen Bedingungen gelten weiter)
    case 'firmEarly': p.firmEarly = !!value; detail.value = !!value; break;
    // Stufen (unlocks.js): einzelne Funktionen vorzeitig freischalten bzw. die eigene Freigabe zurücknehmen
    case 'unlGrant': case 'unlRevoke': {
      const r = g.unl.adminGrant(p, value, action === 'unlGrant');
      detail.features = action === 'unlGrant' ? r.granted : r.revoked;
      break;
    }
    // Karriere (career.js): Punkte nachträglich korrigieren – mit Grund, steht im Audit-Protokoll
    case 'careerAdjust': detail = g.career.adjust(p, value ?? {}, actor.name); break;
    case 'delete':
      if (p.rival) g.rivals.removed(p);
      g.ex.cancelAll(p.id); g.bat.cancelFor(p.id, 'Spieler gelöscht'); g.sessions.revokeAll(p.id);
      g.kick(p.id, 'Dein Konto wurde gelöscht.');
      g.clubs.dropPlayer(p.id);   // Fondsanteile zurücknehmen, solange das Konto noch existiert
      g.firm?.dropPlayer(p.id);   // Spielerfirma: vor dem Börsengang auflösen, sonst Anteile in den Streubesitz
      g.gov.dropPlayer(p.id); g.pol.dropPlayer(p.id); g.corp.dropPlayer(p.id);
      g.draw?.dropPlayer(p.id);   // Zeichnungen und Linienalarme im Kurschart
      g.players.delete(p.id); g.deletedPlayers.add(p.id); g.orderClientIds.delete(p.id);
      for (const q of g.players.values()) if (q.follows?.includes(p.id)) { q.follows = q.follows.filter((x) => x !== p.id); g.markDirty(q); }
      break;
    case 'deleteAnalysis': g.analyses.remove(value); detail = { analysis: String(value) }; break;
    case 'deleteComment': g.store.deleteComment(value); g.broadcast({ type: 'commentDeleted', id: Number(value) }); detail = { comment: Number(value) }; break;
    case 'endSeason': g.endSeason(); break;
    case 'rivalsRestore': g.rivals.restoreAll(); g.rivals.ensure().catch(() => {}); break;
    case 'centralBank': g.econ.cbAt = g.clock.now(); break;
    case 'nextBill': g.pol.close(); break;
    case 'earnings': {
      const s = g.stocks.get(value);
      if (!s) throw new Error('Unbekanntes Symbol');
      s.fund.nextEarningsDay = g.day + 1; detail = { symbol: value, note: 'Zahlen zum nächsten Handelstag' };
      break;
    }
    case 'news': {
      const v = value ?? {};
      const title = cleanText(v.title, 200);
      if (title.length < 5) throw new Error('Titel zu kurz');
      const an = analyzeNews(title);   // Themen (Öl, Zinsen, …) aus dem Text; Stimmung und Branchen bestimmt der Admin
      g.queueNews({ id: `admin-${Date.now()}`, title, source: 'Redaktion (Admin)', real: false, sentiment: clamp(Number(v.sentiment) || 0, -1, 1), sectors: [].concat(v.sectors ?? []), ts: Date.now(),
        analysis: { by: 'regeln', topics: an.topics, strength: 0.8, reasons: an.reasons } });
      detail = { title };
      break;
    }
    case 'broadcast': {
      const text = cleanText(value, 300);
      g.broadcast({ type: 'announcement', text });
      detail = { text };
      break;
    }
    case 'tournament': detail = g.tour.admin(actor, value ?? {}); break;
    case 'evt': detail = g.evt.admin(actor, value ?? {}); break;
    case 'scenario': {
      if (typeof value !== 'string' || !Object.hasOwn(SCENARIOS, value)) throw new Error('Unbekanntes Szenario');
      applyScenario(g, value); detail = { scenario: value }; break;
    }
    case 'takeover': {
      const o = g.corp.takeover(value?.target ?? value, value?.bidder);
      if (!o) throw new Error('Kein passender Bieter gefunden');
      detail = { target: o.target, bidder: o.bidder, price: o.price }; break;
    }
    case 'capitalIncrease': case 'buyback': case 'trial': {
      const s = g.stocks.get(value);
      if (!s || s.kind !== 'stock') throw new Error('Unbekannte Aktie');
      if (action === 'capitalIncrease') g.corp.capitalIncrease(s);
      else if (action === 'buyback') g.corp.buyback(s);
      else g.corp.announceTrial(s);
      detail = { symbol: value }; break;
    }
    case 'oilShock': {
      const v = clamp(Number(value) || 0.15, -0.5, 0.5);
      g.assets.oilShock(v); detail = { size: v }; break;
    }
    case 'gasEvent': {
      const ev = g.assets.gasEvent();
      if (!ev) throw new Error('Erdgas nicht vorhanden');
      detail = { event: ev.title }; break;
    }
    case 'agm': {
      const m = g.agm.announce(g.stocks.get(String(value ?? '')));
      detail = { agm: m.id, symbol: m.symbol }; break;
    }
    case 'cryptoEvent': {
      const ev = g.assets.cryptoEvent();
      if (!ev) throw new Error('WiboCoin nicht vorhanden');
      detail = { event: ev.title ?? ev.text ?? 'Krypto' }; break;
    }
    case 'delist': {
      // Spielleitung nimmt eine Aktie von der Börse: Abfindung zum letzten Kurs (oder angegebenem Preis)
      const v = typeof value === 'object' && value ? value : { symbol: value };
      const s = g.stocks.get(String(v.symbol ?? ''));
      if (!s || s.kind !== 'stock') throw new Error('Unbekannte Aktie');
      const px = v.price === undefined || v.price === null || v.price === '' ? s.last : Number(v.price);
      if (!(px >= 0) || px > s.last * 3) throw new Error('Ungültiger Abfindungspreis');
      const r = g.delist.delist(s, { reason: 'admin', price: px, why: cleanText(v.why ?? '', 120) || 'durch die Spielleitung' });
      detail = { symbol: s.symbol, price: r.price, accounts: r.accounts, replacement: r.replacement }; break;
    }
    case 'spinoff': {
      // Abspaltung ankündigen (Stichtag nach cfg.spinoffNoticeDays)
      const v = typeof value === 'object' && value ? value : { symbol: value };
      const x = g.spinoff.announce({ symbol: v.symbol || undefined, name: v.name || undefined, ratio: v.ratio, alpha: v.alpha, source: 'admin' });
      detail = { parent: x.parent, child: x.symbol, name: x.name, ratio: x.ratio, alpha: x.alpha, recordDay: x.recordDay }; break;
    }
    case 'merger': {
      // Fusion per Aktientausch ankündigen (Hauptversammlung, Kartellprüfung, Vollzug)
      const v = typeof value === 'object' && value ? value : { target: value };
      const d = g.merger.announce({ target: v.target || undefined, buyer: v.buyer || undefined, source: 'admin' });
      detail = { target: d.target, buyer: d.buyer, ratio: d.ratio, premium: d.premium, endDay: d.endDay }; break;
    }
    case 'split': {
      // Aktiensplit/Zusammenlegung: „jetzt“ = sofort, wenn gerade nicht fortlaufend gehandelt wird (Vorbörse, geschlossen),
      // sonst zum Beginn des nächsten Handelstags; „ankündigen“ = mit der eingestellten Vorlaufzeit
      const v = typeof value === 'object' && value ? value : { symbol: value };
      const s = g.stocks.get(String(v.symbol ?? ''));
      if (!s || s.kind !== 'stock') throw new Error('Unbekannte Aktie');
      if (s.delisted) throw new Error(g.delist.error(s));
      let r = v.ratio && v.ratio !== 'auto' ? parseRatio(v.ratio) : null;
      if (v.ratio && v.ratio !== 'auto' && !r) throw new Error('Ungültiges Verhältnis (erlaubt: 2:1, 3:1, 4:1, 5:1, 10:1 oder 1:5, 1:10, 1:20)');
      if (!r) r = s.last < (g.cfg.reverseSplitBelow || 1) ? { num: 1, den: reverseRatioFor(s.last) } : { num: splitRatioFor(s.last, g.cfg.splitThreshold || 400), den: 1 };
      const quiet = ['closed', 'preopen'].includes(g.market.phase);
      if (v.mode === 'announce') {
        const x = g.splits.announce(s, { ...r, lead: v.lead, by: 'admin' });
        detail = { symbol: s.symbol, ratio: `${x.num}:${x.den}`, effectiveDay: x.day, applied: false }; break;
      }
      if (g.splits.pendingOf(s.symbol)) throw new Error(`Für ${s.symbol} ist bereits ein Split angekündigt`);
      if (quiet) {
        const x = g.splits.apply(s, { ...r, by: 'admin' });
        g.flush(true);   // Tagesbalken sofort bereinigen
        detail = { symbol: s.symbol, ratio: `${x.num}:${x.den}`, applied: true, price: x.price };
      } else {
        const x = g.splits.announce(s, { ...r, lead: 1, by: 'admin' });
        detail = { symbol: s.symbol, ratio: `${x.num}:${x.den}`, effectiveDay: x.day, applied: false };
      }
      break;
    }
    case 'ipo': {
      const v = typeof value === 'object' && value ? value : {};
      const x = g.ipo.announce({ sector: v.sector, name: v.name, source: 'admin' });
      detail = { ipo: x.id, name: x.name, symbol: x.symbol }; break;
    }
    case 'firmClose': {
      // Spielerfirma vor dem Börsengang beenden (Auszahlung zum Buchwert abzüglich Abwicklungskosten)
      const v = typeof value === 'object' && value ? value : { id: value };
      const pf = g.firm.get(v.id);
      g.firm.adminClose(v.id);
      detail = { firm: String(v.id), name: pf?.name ?? null }; break;
    }
    case 'firmCrisis': {
      // Spielerfirma: Krise sofort auslösen (Schritt C, firmops.js); kind leer = nach den Gewichten der Firma
      const v = typeof value === 'object' && value ? value : { id: value };
      const pf = g.firm.get(v.id);
      g.firm.adminCrisis(v.id, v.kind || null);
      detail = { firm: String(v.id), name: pf?.name ?? null, kind: pf?.crisis?.kind ?? null }; break;
    }
    case 'firmScEvent': {
      // Lieferkette Stufe 1: Störung eines Lieferanten auslösen (teil, total, insolvenz, mangel; firmsc.js)
      const v = typeof value === 'object' && value ? value : {};
      detail = { firm: String(v.id ?? ''), ...g.firm.adminScEvent(v.id, v.sup, v.kind) }; break;
    }
    case 'firmScLogEvent': {
      // Lieferkette Stufe 2: Logistikstörung auslösen (streik, spedinsolvenz, brand; firmlog.js)
      const v = typeof value === 'object' && value ? value : {};
      detail = { firm: String(v.id ?? ''), ...g.firm.adminScLogEvent(v.id, v.kind) }; break;
    }
    case 'firmScSalesEvent': {
      // Lieferkette Stufe 3: Vertriebsereignis auslösen (anfrage, grosskunde, ausfall; firmsales.js)
      const v = typeof value === 'object' && value ? value : {};
      detail = { firm: String(v.id ?? ''), ...g.firm.adminScSalesEvent(v.id, v.kind) }; break;
    }
    case 'firmScB2bEnd': {
      // Lieferkette Stufe 4: Liefervertrag zwischen Spielerfirmen beenden (ohne Ablöse; firmb2b.js)
      detail = g.firm.adminScB2bEnd(typeof value === 'object' && value ? value.id : value); break;
    }
    case 'scIndexJump': {
      // Einkaufsindex: Sprung setzen (Testbetrieb; scindex.js), läuft wie ein Engpass bzw. Überangebot ab
      const v = typeof value === 'object' && value ? value : {};
      if (!g.scIndex) throw new Error('Keine Einkaufsindizes');
      detail = g.scIndex.jump(String(v.i ?? ''), v.jump); break;
    }
    case 'firmUndo': {
      // Fehlerkorrektur: Absicherung oder Projekt einer Spielerfirma zurücknehmen, Kosten erstatten (firmops.js)
      const v = typeof value === 'object' && value ? value : {};
      const pf = g.firm.get(v.id);
      const r = g.firm.adminUndo(v.id, v.kind, v.item);
      detail = { firm: String(v.id), name: pf?.name ?? null, kind: r.kind, item: String(v.item ?? ''), label: r.label, refund: r.refund }; break;
    }
    case 'firmPress': {
      // Pressemitteilungen einer Spielerfirma moderieren: löschen, Meldungen verwerfen, Firma sperren/entsperren (firminfo.js)
      const v = typeof value === 'object' && value ? value : {};
      detail = g.firm.adminPress({ op: String(v.op ?? ''), id: v.id, pm: v.pm }); break;
    }
    case 'firmTender': {
      // Staatsauftrag sofort ausschreiben (firmmarket.js); sector leer = Branche einer Spielerfirma
      const v = typeof value === 'object' && value ? value : {};
      detail = g.firm.adminTender(v.sector || null); break;
    }
    case 'firmBuyStop': {
      // Firmenkauf einer Spielerfirma stoppen (Börsenaufsicht, firmbuy.js)
      const v = typeof value === 'object' && value ? value : { id: value };
      const pf = g.firm.get(v.id);
      const r = g.firm.adminBuyStop(v.id);
      detail = { firm: String(v.id), name: pf?.name ?? null, label: r.label }; break;
    }
    case 'story': {
      // Firmengeschichte neu schreiben (story.js): neue Vorlage sofort, KI-Fassung im Hintergrund
      const v = typeof value === 'object' && value ? value : { symbol: value };
      detail = g.story.rewrite(v.symbol); break;
    }
    case 'mark': {
      // Logo-Pool: einem Börsenneuling eine andere freie Marke geben
      const v = typeof value === 'object' && value ? value : {};
      const sym = String(v.symbol ?? ''), key = String(v.key ?? '');
      const old = g.marks.of(sym);
      g.marks.reassign(sym, key);
      detail = { symbol: sym, mark: key, before: old }; break;
    }
    case 'election': g.gov.holdNow(); detail = { seats: g.gov.seats }; break;
    case 'backup': detail = { file: g.store.backup(`manuell-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`) }; break;
    default: throw new Error('Unbekannte Aktion');
  }
  if (p && g.players.has(p.id)) g.markDirty(p);
  g.metaDirty = true;
  g.store.audit(actor.name, action, detail);
  return detail;
}
