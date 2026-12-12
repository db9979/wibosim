// „Mein Tag“: alles, was für einen Spieler gerade zu tun ist – aus allen Spielbereichen an einer Stelle.
//
// Jeder Bereich meldet seine Einträge über eine Funktion (g, p, ctx) → [{ id, group, icon, title, detail, deadline?, target, count?, claim? }]
// (siehe registerTodo). Neue Spielfunktionen hängen sich einfach mit einem weiteren registerTodo(...) an.
//
//   group   urgent (Sofort handeln) · today (Heute fällig) · claim (Erledigt – XP gutgeschrieben) · watch (Im Blick behalten) · start (Erste Schritte)
//   target  wohin der Knopf springt: { view, tab?, symbol?, stab?, anchor?, act? } – act öffnet einen Dialog (z. B. „recap“)
//   claim   true: der Knopf „Gesehen“ quittiert den Eintrag (todoClaim) – Erfahrungspunkte sind bereits gutgeschrieben, nichts verfällt
//
// Erledigtes verschwindet von selbst, weil die Einträge bei jeder Abfrage aus dem Spielstand neu berechnet werden.
// „Für heute ausblenden“ merkt sich die ID je Spieler bis 0 Uhr (Kalendertag der Börse) – derselbe Tageswechsel wie bei
// den Tagesaufgaben (progress.js), auch am Wochenende und an Feiertagen.
import { fmt } from './util.js';
import { ACHIEVEMENTS } from './achievements.js';
import { questDef } from './progress.js';
import { decideItems, decide, planItems, savePlan } from './decide.js';

export const GROUPS = {
  urgent: { label: 'Sofort handeln', icon: 'urgent', color: '#ff5d5d' },
  today: { label: 'Heute fällig', icon: 'alarm', color: '#f0b429' },
  claim: { label: 'Erledigt – XP gutgeschrieben', icon: 'gift', color: '#19c37d' },
  watch: { label: 'Im Blick behalten', icon: 'eye', color: '#8d9ab1' },
  start: { label: 'Erste Schritte', icon: 'go', color: '#5b9dff' },
};
export const GROUP_ORDER = Object.keys(GROUPS);
/** Diese Gruppen zählen als „zu tun“ (Zähler im Kopf und an den Menüpunkten) */
export const COUNTED = new Set(['urgent', 'today', 'claim']);

/** @type {{name: string, fn: (g: any, p: any, ctx: any) => any[]}[]} */
const PROVIDERS = [];
/** Bereich anmelden: fn(g, p, ctx) liefert die Einträge dieses Bereichs für Spieler p */
export function registerTodo(name, fn) {
  const i = PROVIDERS.findIndex((x) => x.name === name);
  if (i >= 0) PROVIDERS[i] = { name, fn }; else PROVIDERS.push({ name, fn });
}
export const todoProviders = () => PROVIDERS.map((x) => x.name);

// ------------------------------------------------------------------ Hilfen
const held = (acc, sym) => acc.positions?.[sym]?.qty ?? 0;
const pctTxt = (x) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x)).replace(/,00$/, '')} %`;
function battleAccountsOf(g, pid) {
  const out = [];
  for (const a of g.battleAccounts.values()) if (a.owner === pid) out.push(a);
  return out;
}

// ------------------------------------------------------------------ Sofort handeln
registerTodo('margin', (g, p) => {
  const out = [];
  for (const acc of [p, ...battleAccountsOf(g, p.id)]) {
    const battle = acc !== p;
    const where = battle ? ' (Battle-Depot)' : '';
    if (acc.locked) {
      out.push({ id: `locked-${acc.id}`, group: 'urgent', icon: 'lock', title: `Depot gesperrt${where}`,
        detail: 'Das Eigenkapital ist negativ – neue Positionen sind gesperrt, bis das Konto wieder ausgeglichen ist.', target: { view: 'depot' } });
    }
    const hasShort = Object.values(acc.positions ?? {}).some((x) => x.qty < 0);
    if (!hasShort) continue;
    const m = g.margin(acc);
    if (m.usage >= 0.8) {
      const u = Math.round(m.usage * 100);
      out.push({ id: `margin-${acc.id}`, group: 'urgent', icon: 'warn', title: `Margin-Auslastung ${u} %${where}`,
        detail: u >= 100 ? 'Margin Call: Short-Positionen werden zwangsweise eingedeckt, sobald gehandelt wird.' : 'Ab 100 % deckt die Börse Short-Positionen zwangsweise ein – Shorts reduzieren.',
        target: { view: 'depot' } });
    }
  }
  return out;
});

registerTodo('recalls', (g, p) => {
  const out = [];
  for (const acc of [p, ...battleAccountsOf(g, p.id)]) {
    for (const r of acc.recalls ?? []) {
      const q = -held(acc, r.symbol);
      if (q <= r.targetShort) continue;
      out.push({ id: `recall-${acc.id}-${r.symbol}`, group: 'urgent', icon: 'phone', title: `Rückruf ${r.symbol}: Short auf ${r.targetShort} Stück reduzieren`,
        detail: `Der Leihgeber will Aktien zurück (du bist ${q} Stück short${acc !== p ? ', Battle-Depot' : ''}). Danach deckt die Börse zwangsweise ein.`,
        deadline: r.deadline, target: { view: 'handeln', symbol: r.symbol } });
    }
  }
  return out;
});

registerTodo('takeover', (g, p, ctx) => {
  const out = [];
  for (const o of g.corp?.offers ?? []) {
    const qty = held(p, o.target);
    if (qty <= 0 || (o.tenders?.[p.id] ?? 0) + (o.rival?.tenders?.[p.id] ?? 0) >= qty || (o.mandatory && o.bidder === p.id)) continue;
    const s = g.stocks.get(o.target), b = g.stocks.get(o.bidder);
    const left = o.endDay - g.day;
    const rb = o.rival ? g.stocks.get(o.rival.bidder) : null;
    out.push({ id: `tender-${o.id}`, group: 'urgent', icon: 'handshake', title: o.rival ? `Bieterkampf um ${s?.name ?? o.target}: ${fmt(o.price)} € oder ${fmt(o.rival.price)} € je Aktie` : `${o.mandatory ? 'Pflichtangebot' : 'Übernahmeangebot'} für ${s?.name ?? o.target}: ${fmt(o.price)} € je Aktie`,
      detail: `${o.mandatory ? o.bidderName : b?.name ?? o.bidder}${rb ? ` und ${rb.name}` : ''} ${rb ? 'bieten' : 'bietet'} für deine ${qty} Aktien. ${rb ? 'Bei einem der beiden andienen' : 'Andienen'} oder bewusst behalten – Annahmefrist ${left <= 0 ? 'endet heute' : `noch ${left} Handelstag${left === 1 ? '' : 'e'}`}.`,
      deadline: ctx.dayStart(left), target: { view: 'handeln', symbol: o.target, stab: 'company', anchor: 'tenderQty' } });
  }
  return out;
});

// ------------------------------------------------------------------ Heute fällig
registerTodo('parliament', (g, p, ctx) => {
  const out = [];
  const e = g.pol?.cur;
  if (e && ctx.now < e.endsAt && !(p.id in (e.votes ?? {}))) {
    out.push({ id: `bill-${e.id}`, group: 'today', icon: 'parliament', title: `Abstimmung im Parlament: ${e.bill.title}`,
      detail: 'Deine Stimme kann Kurse bewegen und zählt für Tages- und Wochenaufgaben.', deadline: e.endsAt, target: { view: 'parlament', tab: 'gesetz', anchor: 'plVote' } });
  }
  const nc = g.gov?.noConf;
  if (nc && ctx.now < nc.endsAt && !(p.id in nc.votes)) {
    out.push({ id: `noconf-${nc.id}`, group: 'today', icon: 'ballot', title: 'Misstrauensvotum: deine Stimme fehlt',
      detail: `${nc.alt.parties.map((id) => g.gov.party(id)?.short ?? id).join('/')} wollen die Regierung ablösen.`, deadline: nc.endsAt, target: { view: 'parlament', tab: 'parteien', anchor: 'plNoConf' } });
  }
  const el = g.gov?.election;
  if (el && !el.done && !(p.id in el.votes) && g.gov.inCampaign()) {
    const soon = el.at - ctx.now < ctx.dayLen;
    out.push({ id: `election-${g.season.n}`, group: soon ? 'today' : 'watch', icon: 'ballot', title: 'Parlamentswahl: noch nicht gewählt',
      detail: 'Der Wahlkampf läuft – deine Stimme verschiebt das Ergebnis und damit die Regierung.', deadline: el.at, target: { view: 'parlament', tab: 'parteien' } });
  }
  return out;
});

registerTodo('agm', (g, p, ctx) => (g.agm?.open ?? [])
  .filter((m) => ctx.now < m.endsAt && held(p, m.symbol) > 0 && !m.votes?.[p.id])
  .map((m) => ({ id: `agm-${m.id}`, group: 'today', icon: 'ballot', symbol: m.symbol, title: `Hauptversammlung ${m.name}`,
    detail: `Du hältst ${held(p, m.symbol)} Aktien – stimme über ${m.items.length} Tagesordnungspunkte ab.`, deadline: m.endsAt, target: { view: 'termine', anchor: 'agmCard' } })));

registerTodo('ipo', (g, p, ctx) => (g.ipo?.pending ?? [])
  .filter((x) => x.status === 'signup' && !x.orders?.[p.id])
  .map((x) => {
    const left = x.closeDay - g.day;
    return { id: `ipo-${x.id}`, group: left <= 1 ? 'today' : 'watch', icon: 'rocket', symbol: x.symbol, title: `Börsengang ${x.name}: Zeichnungsfrist`,
      detail: `Preisspanne ${fmt(x.lo)}–${fmt(x.hi)} €. Zeichnen reserviert Kaufkraft bis zur Zuteilung.`, deadline: ctx.dayStart(left), target: { view: 'termine', anchor: 'ipoCard' } };
  }));

registerTodo('predict', (g, p, ctx) => {
  const open = (g.predict?.qs ?? []).filter((q) => q.status === 'open' && ctx.now < q.lockAt && !q.answers?.[p.id]);
  if (!open.length) return [];
  return [{ id: 'tips', group: 'today', icon: 'target', title: `${open.length} Prognose-Tipp${open.length === 1 ? '' : 's'} offen`,
    detail: 'Tippen bringt Punkte im Tippspiel und zählt für Aufgaben.', count: open.length,
    deadline: Math.min(...open.map((q) => q.lockAt)), target: { view: 'termine', anchor: 'tipCard' } }];
});

registerTodo('battles', (g, p, ctx) => [...(g.bat?.invites?.values() ?? [])]
  .filter((i) => i.to === p.id && ctx.wall < i.expiresAt)
  .map((i) => ({ id: `binv-${i.id}`, group: 'today', icon: 'swords', title: `Battle-Einladung von ${i.fromName}`,
    detail: `${i.modeName}, ${i.durationMin} Minuten – annehmen oder ablehnen.`, deadline: i.expiresAt, target: { view: 'battles', anchor: 'btLists' } })));

registerTodo('tournaments', (g, p, ctx) => (g.unl?.lockOf(p, 'battles') ? [] : g.tour?.list ?? [])   // Stufen: erst mit Battles
  .filter((t) => t.status === 'signup' && ctx.wall < t.signupEndsAt && t.signupEndsAt - ctx.wall < 2 * ctx.dayLen
    && t.players.length < t.size && !t.players.some((x) => x.id === p.id))
  .map((t) => ({ id: `tour-${t.id}`, group: 'today', icon: 'trophy', title: `Turnier-Anmeldung: ${t.name}`,
    detail: `${t.players.length} von ${t.size} Plätzen belegt · ${t.modeName}.`, deadline: t.signupEndsAt, target: { view: 'battles', anchor: 'btTourCard' } })));

registerTodo('clans', (g, p) => {
  if (!g.clubs) return [];
  // Stufen: ältere Einladungen an Spieler, die Clans noch nicht freigeschaltet haben – mit Schloss statt „beitreten“
  const lk = g.unl?.lockOf(p, 'clans');
  return g.clubs.view(p).invites.map((i) => (lk
    ? { id: `clan-${i.clubId}`, group: 'watch', icon: 'lock', title: `Clan-Einladung: [${i.tag}] ${i.name}`,
      detail: `Beitreten kannst du ab Stufe ${lk.req.level} – bis dahin kannst du ablehnen oder die Einladung liegen lassen.`, target: { view: 'clans', anchor: 'clMain' }, btn: 'Ansehen' }
    : { id: `clan-${i.clubId}`, group: 'today', icon: 'clan', title: `Clan-Einladung: [${i.tag}] ${i.name}`,
      detail: `${i.members} Mitglied${i.members === 1 ? '' : 'er'} – beitreten oder ablehnen.`, target: { view: 'clans', anchor: 'clMain' } }));
});

// Abstimmungen im Clan-Fonds: offen und noch ohne eigene Stimme (Anleger, auch nach dem Austritt aus dem Clan)
registerTodo('fundVotes', (g, p) => {
  if (!g.clubs) return [];
  const out = [];
  for (const c of g.clubs.clubs.values()) {
    for (const v of c.votes ?? []) {
      if (v.status !== 'open' || !(v.weights?.[p.id] > 0) || v.ballots?.[p.id]) continue;
      if (!((g.clubs.fundAcc(c)?.units?.[p.id] ?? 0) > 0)) continue;
      const member = c.members.some((m) => m.id === p.id);
      out.push({ id: `fvote-${v.id}`, group: 'today', icon: 'clan', title: 'Abstimmung im Clan-Fonds offen',
        detail: `[${c.tag}] ${v.question} Du stimmst mit ${fmt((Math.min(v.weights[p.id], g.clubs.fundAcc(c).units[p.id]) / v.total) * 100)} % der Anteile ab.`,
        deadline: v.endsAt, target: { view: 'clans', anchor: member ? 'clVotes' : 'clHold' }, btn: 'Abstimmen' });
    }
  }
  return out;
});

// ------------------------------------------------------------------ Abholen
registerTodo('quests', (g, p) => {
  const q = p.quests;
  if (!q) return [];
  const list = g.prog.quests(p);
  const done = [...list.daily, ...list.weekly, ...(list.fresh ?? [])].filter((x) => x.done && !x.claimed);
  if (!done.length) return [];
  const xp = done.reduce((a, x) => a + (x.xp ?? 0), 0);
  return [{ id: 'quests', group: 'claim', icon: 'check-circle', title: `${done.length === 1 ? 'Aufgabe' : `${done.length} Aufgaben`} erledigt: +${xp} XP gutgeschrieben`,
    detail: done.map((x) => x.text).join(' · '), count: done.length, claim: true, target: { view: 'fortschritt', tab: 'quests' } }];
});

registerTodo('achievements', (g, p) => {
  const ids = (p.achNew ?? []).filter((id) => p.achievements.includes(id));
  if (!ids.length) return [];
  const name = (id) => ACHIEVEMENTS[id]?.title ?? id;
  return [{ id: 'achievements', group: 'claim', icon: 'medal', title: ids.length === 1 ? `Neuer Erfolg: ${name(ids[0])}` : `${ids.length} neue Erfolge`,
    detail: ids.length === 1 ? (ACHIEVEMENTS[ids[0]]?.desc ?? '') : ids.map(name).join(' · '), count: ids.length, claim: true, target: { view: 'fortschritt', tab: 'achievements' } }];
});

registerTodo('recap', (g, p) => {
  const out = [];
  if (p.recap && p.recapSeen !== p.recap.season) {
    out.push({ id: 'recap', group: 'claim', icon: 'flag', title: `Saisonrückblick ${p.recap.season}: ${pctTxt(p.recap.returnPct)}`,
      detail: p.recap.rank ? `Rang ${p.recap.rank} von ${p.recap.of}` : 'Sieh dir an, wie deine Saison gelaufen ist.', claim: true, target: { act: 'recap' } });
  }
  const w = p.weekRecap;
  if (w && p.weekRecapSeen !== w.week) {
    out.push({ id: 'weekRecap', group: 'claim', icon: 'news', title: `Wochenrückblick: ${pctTxt(w.pct)}`,
      detail: `Platz ${w.rank} von ${w.of} in dieser Woche.`, claim: true, target: { view: 'termine', anchor: 'planCard' } });
  }
  return out;
});

// ------------------------------------------------------------------ Im Blick behalten
// Börsenzeitung: neueste Ausgabe direkt aus „Mein Tag“ öffnen; ungelesen unter „Heute“, gelesen unter „Im Blick“
registerTodo('paper', (g, p) => {
  const x = g.press?.issues?.[0];
  if (!x || g.press.cfg?.pressPaper === false) return [];
  const seen = p.paperSeen === x.id;
  return [{ id: `paper-${x.id}`, group: seen ? 'watch' : 'today', icon: 'news', title: `Die Schlussglocke Nr. ${x.nr}: ${x.lead?.title ?? 'Neue Ausgabe'}`,
    detail: seen ? 'Aktuelle Ausgabe der Börsenzeitung – schon gelesen.' : 'Die neue Ausgabe der Börsenzeitung ist da.', target: { act: 'paper' }, btn: 'Lesen' }];
});

// Eigene Werte: Ad-hoc-Meldung, Zahlen, Ex-Tag → Entscheidungskarte „Halten, nachkaufen oder absichern?“ (decide.js);
// Leerverkäufe und schon entschiedene Werte bleiben ein Hinweis unter „Im Blick“
registerTodo('holdings', (g, p, ctx) => {
  const out = decideItems(g, p, ctx);
  const carded = new Set(out.filter((x) => x.decide).map((x) => x.symbol));
  for (const [sym, pos] of Object.entries(p.positions ?? {})) {
    if (!pos.qty || carded.has(sym)) continue;
    const s = g.stocks.get(sym);
    if (!s || s.kind !== 'stock' || !s.fund) continue;
    const f = s.fund;
    const last = f.quarters?.at(-1);
    if (last && last.day === g.day) {
      out.push({ id: `earn-${sym}-${g.day}`, group: 'watch', icon: 'bars', title: `${s.name}: Quartalszahlen heute`,
        detail: `Gewinn je Aktie ${fmt(last.eps)} € (Konsens ${fmt(last.est)} €, ${pctTxt(last.surprise * 100)}).`, target: { view: 'handeln', symbol: sym, stab: 'company' } });
    } else if (f.nextEarningsDay - g.day === 1) {
      out.push({ id: `earn-${sym}-${f.nextEarningsDay}`, group: 'watch', icon: 'bars', title: `${s.name}: Quartalszahlen zum nächsten Handelstag`,
        detail: `Konsens ${fmt(f.consensus)} € je Aktie – du hältst ${pos.qty} Stück.`, deadline: ctx.dayStart(1), target: { view: 'handeln', symbol: sym, stab: 'company' } });
    }
    if (f.exDivDay && f.exDivDay - g.day === 1 && f.pendingDividend > 0) {
      out.push({ id: `exdiv-${sym}-${f.exDivDay}`, group: 'watch', icon: 'euro', title: `${sym} ex Dividende zum nächsten Handelstag`,
        detail: `${fmt(f.pendingDividend)} € je Aktie${pos.qty < 0 ? ' – als Leerverkäufer zahlst du sie' : ''}. Ruhende Orders in ${sym} werden am Ex-Tag gelöscht.`,
        deadline: ctx.dayStart(1), target: { view: 'handeln', symbol: sym, stab: 'company' } });
    }
  }
  return out;
});

// Wochenende/Feiertag: „Plan für Montag“ mit Rückmeldung nach der Eröffnung (decide.js)
registerTodo('plan', (g, p, ctx) => planItems(g, p, ctx));

registerTodo('alerts', (g, p) => (p.alertHits ?? []).filter((a) => a.day === g.day)
  .map((a) => ({ id: `alert-${a.id}`, group: 'watch', icon: 'bell', title: `Kursalarm ${a.symbol}: ${fmt(a.price)} €`,
    detail: a.text ?? `${a.dir === 'above' ? 'Über' : 'Unter'} deine Marke von ${fmt(a.target)} € ${a.dir === 'above' ? 'gestiegen' : 'gefallen'}.`, target: { view: 'handeln', symbol: a.symbol } })));

registerTodo('orders', (g, p, ctx) => {
  let n = 0;
  for (const s of g.stocks.values()) {
    for (const o of s.book.openOrdersOf(p.id)) if (o.tif === 'day' || (o.expireAt && o.expireAt <= ctx.closeAt)) n++;
  }
  if (!n) return [];
  return [{ id: 'orders-day', group: 'watch', icon: 'hourglass', title: `${n} Order${n === 1 ? '' : 's'} ${n === 1 ? 'verfällt' : 'verfallen'} bei Handelsschluss`,
    detail: 'Tagesgültige Orders werden nach der Schlussauktion gelöscht – bei Bedarf neu aufgeben oder länger gültig machen.', count: n, deadline: ctx.closeAt, target: { view: 'depot' } }];
});

registerTodo('strikes', (g, p) => {
  const strikes = (g.pop?.strikes ?? []).filter((x) => !x.silent && x.until > g.day);
  if (!strikes.length) return [];
  const out = [];
  for (const st of strikes) {
    const mine = Object.entries(p.positions ?? {}).filter(([sym, x]) => x.qty && g.stocks.get(sym)?.sector === st.sector).map(([sym]) => sym);
    if (!mine.length) continue;
    out.push({ id: `strike-${st.sector}-${st.until}`, group: 'watch', icon: 'sign', title: `Streik in deiner Branche: ${mine.join(', ')}`,
      detail: 'Streiks drücken die Kurse der Branche, bis es eine Einigung gibt.', target: { view: 'parlament', tab: 'volk' } });
  }
  return out;
});

// ------------------------------------------------------------------ Erste Schritte (früher die Leiste „Nächster Schritt“)
/** Zusatz zum ersten Kauf, wenn gerade kein fortlaufender Handel läuft (gleiche Wege wie im Orderticket) */
function firstTradeHint(g) {
  const ph = g.market.phase;
  if (ph === 'continuous') return '';
  if (ph === 'preopen' || ph === 'opening') return ' Gerade läuft die Vorbörse – die Order kommt in die Eröffnungsauktion.';
  const after = (g.phaseInfo ?? g.clock.state()).after;
  if (after) return ` Die Börse ist zu, aber der ${after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} läuft: sofort beim Market Maker kaufen oder „Für Eröffnung vormerken“.`;
  return ' Die Börse ist gerade zu – mit „Für Eröffnung vormerken“ wartet die Order auf die Eröffnungsauktion.';
}
registerTodo('start', (g, p) => {
  const out = [];
  if (p.rival) return out;
  const trades = p.trades ?? 0;
  const positions = Object.values(p.positions ?? {}).filter((x) => x.qty);
  const orders = [...g.stocks.values()].reduce((a, s) => a + s.book.openOrdersOf(p.id).length, 0);
  const cond = g.ex.condOrders.filter((c) => c.accountId === p.id).length;
  const min = g.cfg.minTradesRanked ?? 5;
  const onb = !!g.onb?.active(p);   // geführter Einstieg (onboarding.js) zeigt Kauf und Stopp schon als Aufgabe
  if (p.novice) out.push({ id: 'tutorial', group: 'start', icon: 'cap', title: 'Einführung ansehen', detail: 'Kurzer Rundgang mit vier Karten: Ziel, Börsenuhr, Order und Mein Tag.', target: { act: 'tutorial' }, btn: 'Starten' });
  if (!onb && !trades && !orders && !positions.length) {
    out.push({ id: 'firstTrade', group: 'start', icon: 'cart', title: 'Dein erster Kauf',
      detail: `Kaufe ein paar Aktien, z. B. 10 Stück eines Werts aus dem Markt.${firstTradeHint(g)}`,
      target: { view: 'handeln' }, btn: 'Zum Orderticket' });
  }
  // Absichern: nicht mehr, sobald heute schon abgesichert wurde (Tagesaufgabe erledigt – der Stopp kann seitdem
  // ausgelöst haben); den Hinweis auf die Tagesaufgabe nur, wenn sie heute wirklich ansteht
  const stopQuest = (p.quests?.daily ?? []).find((e) => e.id === 'd_stop');
  if (!onb && positions.some((x) => x.qty > 0) && !cond && !stopQuest?.done) {
    out.push({ id: 'stop', group: 'start', icon: 'shield-check', title: 'Position absichern',
      detail: `Lege einen Stop-Loss an (Handeln → Ordertyp Stop-Loss)${stopQuest ? ' – das ist heute auch eine Tagesaufgabe' : ''}.`, target: { view: 'depot' }, btn: 'Zum Depot' });
  }
  if (trades > 0 && trades < min) {
    out.push({ id: 'rank', group: 'start', icon: 'flag', title: `Noch ${min - trades} Trade${min - trades === 1 ? '' : 's'} bis zur Rangliste`,
      detail: `In die Wertung kommt, wer mindestens ${min} Trades hat.`, target: { view: 'handeln' }, btn: 'Weiter handeln' });
  }
  const b = g.bat;
  if (b && trades > 0 && !g.unl?.lockOf(p, 'battlebot') && !b.active(p.id) && !b.list.some((x) => x.a === p.id || x.b === p.id)) {
    out.push({ id: 'battle', group: 'start', icon: 'swords', title: 'Lust auf ein Duell?',
      detail: 'Ein Schnell-Battle gegen den Index-Bot dauert nur ein paar Minuten.', target: { view: 'battles' }, btn: 'Zu den Battles' });
  }
  return out;
});

// ------------------------------------------------------------------ Verwaltung
export class Todos {
  constructor(g) {
    this.g = g;
    this.hashes = new Map();      // pid → zuletzt gesendeter Stand
    this.touched = new Set();     // Spieler, deren Stand sich sicher geändert hat (Aktion, Benachrichtigung)
  }

  #ctx() {
    const g = this.g;
    const now = g.clock.now();
    const st = g.phaseInfo ?? g.clock.state(now);
    // Echtzeit: nach Handelsschluss zeigt die Uhr schon auf den nächsten Handelstag, der Spieltag zählt erst zur Vorbörse hoch.
    // Im Turbo-Modus zählt tradingDayStart dagegen vom laufenden Turbo-Tag aus – dort keine Verschiebung.
    const off = !g.clock.turbo && g.market.phase === 'closed' && g.market.date && st.date !== g.market.date ? 1 : 0;
    return {
      now, wall: Date.now(), closeAt: st.closeAt, dayLen: g.clock.turbo ? g.cfg.dayMs : 86_400_000,
      dayStart: (k) => g.clock.tradingDayStart(Math.max(0, k - off), now),
    };
  }

  /** Alle Einträge (sortiert, ohne ausgeblendete) */
  items(p, { withHidden = false } = {}) {
    if (!p) return [];
    const ctx = this.#ctx();
    const hidden = this.hiddenIds(p);
    const out = [];
    for (const { name, fn } of PROVIDERS) {
      let list;
      try { list = fn(this.g, p, ctx) ?? []; } catch (e) { console.warn(`[todo:${name}]`, e.message); continue; }
      for (const it of list) {
        if (!GROUPS[it.group]) continue;
        const h = hidden.has(it.id);
        if (h && !withHidden) continue;
        out.push({ ...it, area: name, hidden: h || undefined });
      }
    }
    const rank = (g) => GROUP_ORDER.indexOf(g);
    out.sort((a, b) => rank(a.group) - rank(b.group) || (a.deadline ?? Infinity) - (b.deadline ?? Infinity));   // stabil: sonst Reihenfolge der Bereiche
    return out;
  }

  /** Ansicht für den Client: Einträge, Zähler je Gruppe und je Menüpunkt */
  view(p) {
    const items = this.items(p);
    const groups = Object.fromEntries(GROUP_ORDER.map((k) => [k, 0]));
    const views = {};
    let total = 0;
    for (const it of items) {
      groups[it.group]++;
      if (!COUNTED.has(it.group)) continue;
      total++;
      const v = it.target?.view ?? (it.target?.act === 'recap' ? 'fortschritt' : null);
      if (v) views[v] = (views[v] ?? 0) + 1;
    }
    // Tagesaufgaben (progress.js): „nichts fällig“ heißt nicht „alles erledigt“, solange davon noch welche offen sind
    const daily = p.quests?.daily ?? [];
    const quests = daily.length ? { done: daily.filter((e) => e.done).length, n: daily.length } : null;
    return { items, total, groups, views, quests, hidden: this.hiddenIds(p).size, day: this.g.day, labels: Object.fromEntries(GROUP_ORDER.map((k) => [k, GROUPS[k].label])) };
  }

  /** Tag für „Für heute ausblenden“: Kalendertag der Börse (wie die Tagesaufgaben), Wechsel um 0 Uhr */
  #hideDay() { return this.g.clock.localDay().day; }

  /** IDs, die der Spieler für heute ausgeblendet hat */
  hiddenIds(p) {
    const h = p.todoHide;
    return new Set(h && h.day === this.#hideDay() ? h.ids : []);
  }

  hide(p, id) {
    id = String(id ?? '').slice(0, 80);
    if (!id) throw new Error('Eintrag fehlt');
    if (!this.items(p, { withHidden: true }).some((x) => x.id === id)) throw new Error('Eintrag nicht gefunden – vielleicht schon erledigt');
    const ids = [...this.hiddenIds(p)];
    if (!ids.includes(id)) ids.push(id);
    p.todoHide = { day: this.#hideDay(), ids: ids.slice(-100) };
    this.g.markDirty(p);
    this.touch(p.id);
    return this.view(p);
  }

  unhide(p) {
    p.todoHide = null;
    this.g.markDirty(p);
    this.touch(p.id);
    return this.view(p);
  }

  /** „Gesehen“: quittiert erledigte Aufgaben (XP sind schon gutgeschrieben), neue Erfolge und Rückblicke */
  claim(p, id) {
    id = String(id ?? '');
    const it = this.items(p, { withHidden: true }).find((x) => x.id === id);
    if (!it || !it.claim) throw new Error('Schon erledigt – nichts mehr zu bestätigen');
    let result = {};
    if (id === 'quests') {
      let xp = 0, n = 0;
      for (const e of [...p.quests.daily, ...p.quests.weekly, ...(p.quests.fresh ?? [])]) if (e.done && !e.claimed) { e.claimed = true; n++; xp += questDef(e.id)?.xp ?? 0; }
      result = { xp, n };
    } else if (id === 'achievements') { result = { n: (p.achNew ?? []).length }; p.achNew = []; }
    else if (id === 'recap') p.recapSeen = p.recap?.season ?? null;
    else if (id === 'weekRecap') p.weekRecapSeen = p.weekRecap?.week ?? null;
    this.g.markDirty(p);
    this.touch(p.id);
    return { ...this.view(p), claimed: { id, ...result } };
  }

  /** Entscheidungskarte beantworten (decide.js): liefert die Vorbelegung fürs Orderticket bei Nachkaufen/Absichern */
  decide(p, id, k) {
    id = String(id ?? '');
    const it = this.items(p, { withHidden: true }).find((x) => x.id === id);
    if (!it?.decide) throw new Error('Die Entscheidung ist schon gefallen oder die Frist ist um');
    const prefill = decide(this.g, p, it, String(k ?? ''));
    this.touch(p.id);
    return { todo: this.view(p), prefill };
  }

  /** „Plan für Montag“ speichern (decide.js) */
  plan(p, notes) {
    const plan = savePlan(this.g, p, notes);
    this.touch(p.id);
    return { todo: this.view(p), plan };
  }

  touch(pid) { if (pid) this.touched.add(pid); }

  /**
   * Für das Gateway: neue Stände der übergebenen (online) Spieler, aber nur, wenn sich etwas geändert hat.
   * @param {Iterable<string>} pids @param {boolean} all alle prüfen (sonst nur berührte/geänderte)
   * @param {Set<string>} [changed] zusätzlich geänderte Spieler (Depot)
   * @returns {Map<string, any>} pid → view
   */
  diff(pids, all = false, changed = new Set()) {
    const out = new Map();
    for (const pid of pids) {
      if (!all && !this.touched.has(pid) && !changed.has(pid)) continue;
      const p = this.g.players.get(pid);
      if (!p) continue;
      const v = this.view(p);
      const h = JSON.stringify(v);
      if (this.hashes.get(pid) === h) continue;
      this.hashes.set(pid, h);
      out.set(pid, v);
    }
    this.touched.clear();
    if (this.hashes.size > 5000) this.hashes.clear();
    return out;
  }

  /** Nach dem Senden beim Anmelden: aktuellen Stand als gesendet merken */
  sent(pid, v) { this.hashes.set(pid, JSON.stringify(v)); }
}
