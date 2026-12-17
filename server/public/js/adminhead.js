// Admin-Bereich, Statuskopf je Bereich: Kennzahlen (Warnungen zuerst), eine Zeile „Als Nächstes“, wenn etwas zu tun ist,
// und kleine Bausteine für aufgeräumte Bereiche – gekürzte Listen („Alle anzeigen“), Faltbereiche mit gemerktem
// Zustand und die abgesetzte „Gefahrenzone“. Die Lage (Hinweise aus dem KI-Leitstand, gemeldete Nachrichten, Bilder,
// Leserbriefe, Infomonitore) lädt loadAttention() gebündelt und höchstens alle 30 Sekunden.
import { api } from './net.js';
import { esc, $, int, when, ago, plural } from './util.js';
import { icon } from './icons.js';
import { A } from './adminbase.js';
import { bugStats } from './adminmod.js';
import { botStats } from './adminplayers.js';
import { multiOpen } from './syswatch.js';

// ---------------------------------------------------------------- Bausteine
/** Kennzahl-Kachel (gleiches Muster wie „Mein Tag“: .td-kpi) */
export const adKpi = (label, value, sub = '', cls = '') => `<div class="td-kpi ad-kpi${cls ? ` ${cls}` : ''}"><small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;

/** Sprungziel als Attribute: Bereich, optional Unter-Reiter (gosub) oder Einstellungs-Kategorie (gocat) */
const goAttrs = (g) => (g ? `data-goto="${esc(g.sec)}"${g.sub ? ` data-gosub="${esc(g.sub)}"` : ''}${g.cat ? ` data-gocat="${esc(g.cat)}"` : ''}${g.anchor ? ` data-goanchor="${esc(g.anchor)}"` : ''}` : '');

/** „Als Nächstes“: der wichtigste offene Punkt des Bereichs mit einem Knopf */
export function adNext(n) {
  if (!n) return '';
  const btn = n.go || n.attrs ? `<button type="button" class="btn small${n.urgent ? '' : ' ghost'}" ${n.attrs ?? goAttrs(n.go)}>${esc(n.btn ?? 'Öffnen')}</button>` : '';
  return `<div class="td-next ad-next${n.urgent ? ' urgent' : ''}"><span class="td-next-k">${icon(n.urgent ? 'warn' : 'go', { size: 16 })} Als Nächstes</span>
    <span class="td-next-t"><b>${esc(n.title)}</b>${n.text ? `<span class="muted small">${esc(n.text)}</span>` : ''}</span>${btn}</div>`;
}

/** Statuskopf eines Bereichs: Kennzahlen und „Als Nächstes“ */
export function adHead(kpis, next) {
  return `<div class="ad-head"><div class="ad-kpis">${kpis.filter(Boolean).join('')}</div>${adNext(next)}</div>`;
}

/** gekürzte Liste: die ersten n Einträge, der Rest hinter „Alle anzeigen“ (Zustand je Schlüssel in A.more) */
export function capList(key, list, n) {
  const open = !!A.more[key];
  const shown = open || list.length <= n + 1 ? list : list.slice(0, n);
  const btn = list.length > n + 1
    ? `<button type="button" class="td-more ad-more" data-a="adMore" data-k="${esc(key)}" aria-expanded="${open}">${open ? 'Weniger anzeigen' : `Alle ${int(list.length)} anzeigen <span class="muted">(${int(list.length - shown.length)} weitere)</span>`}</button>` : '';
  return { shown, btn };
}

/** Faltbereich mit gemerktem Zustand (A.folds; admin.js merkt sich das Auf- und Zuklappen) */
export function fold(key, summary, inner, { open = false, cls = '' } = {}) {
  const isOpen = A.folds[key] ?? open;
  return `<details class="tm-fold ad-fold${cls ? ` ${cls}` : ''}" data-fold="${esc(key)}"${isOpen ? ' open' : ''}><summary>${summary}</summary><div class="ad-fold-b">${inner}</div></details>`;
}

/** Gefahrenzone: folgenschwere Aktionen abgesetzt und eingeklappt, die Bestätigungen bleiben an den Knöpfen */
export function dangerZone(key, inner, { hint = 'Aktionen, die sich nicht oder nur schwer rückgängig machen lassen', open = false } = {}) {
  return fold(key, `${icon('warn', { size: 15 })} Gefahrenzone <small class="muted">${esc(hint)}</small>`, inner, { open, cls: 'ad-danger' });
}

// ---------------------------------------------------------------- Lage laden
let attAt = 0, attBusy = null;
/** Lage für die Köpfe: KI-Leitstand (Hinweise, Zwecke), gemeldete Nachrichten, Bilder, Leserbriefe, Infomonitore */
export function loadAttention(force = false) {
  if (attBusy) return attBusy;
  if (!force && A.att && Date.now() - attAt < 30_000) return Promise.resolve(A.att);
  const get = (u) => api(u, { feedback: false }).catch(() => null);
  attBusy = Promise.all([get('/api/admin/ops'), get('/api/admin/dmreports'), get('/api/admin/images?list=pending'), get('/api/admin/letters'), get('/api/admin/eink')])
    .then(([ops, dm, img, ltr, eink]) => {
      const now = Date.now();
      const devs = eink?.devices ?? [];
      const bad = devs.filter((d) => d.blocked || d.otaErr || d.wake?.warn || (Number.isFinite(d.battery) && d.battery < 15) || (d.lastSeen && now - d.lastSeen > 86_400_000));
      if (dm?.list) A.dmReports = dm.list;
      A.att = { ops, dm: dm?.list?.length ?? null, img: img?.counts ?? null, letters: ltr ? (ltr.open?.length ?? 0) : null, eink: eink ? { n: devs.length, bad } : null };
      attAt = now;
      const c = $('#modCount');
      const nMod = (A.att.dm ?? 0) + (A.att.img?.pending ?? 0) + (A.att.img?.reported ?? 0);
      if (c) { c.hidden = !nMod; c.textContent = String(nMod); }
      return A.att;
    })
    .finally(() => { attBusy = null; });
  return attBusy;
}

/** Kopf des gewählten Bereichs neu zeichnen, ohne den Bereich anzufassen */
export function refreshHead() {
  const el = $(`#sec-${A.sec} .ad-head`);
  if (el) el.outerHTML = areaHead(A.sec);
  const att = A.sec === 'overview' && $('#ovAtt .body');
  if (att) att.innerHTML = attentionListHtml(attentionItems());
}

// ---------------------------------------------------------------- Hinweise (Warnungen zuerst)
const KEY_GO = { takt: { sec: 'log', sub: 'ops' }, last: { sec: 'log', sub: 'ops' }, speicher: { sec: 'log', sub: 'ops' }, fehler: { sec: 'log', sub: 'ops' }, eink: { sec: 'log', sub: 'ops' },
  ki: { sec: 'ki' }, bots: { sec: 'bots' }, bugs: { sec: 'bugs' }, aufsicht: { sec: 'moderation' }, feeds: { sec: 'settings', cat: 'news' },
  spieler: { sec: 'players' }, handel: { sec: 'control' }, markt: { sec: 'control', sub: 'econ' }, wirtschaft: { sec: 'control', sub: 'econ' } };
const TONE_RANK = { alert: 0, warn: 1, info: 2, ok: 3 };

/** Alle Hinweise für die Übersicht: Betrieb, KI-Leitstand, Moderation, Infomonitore – nach Ampel sortiert */
export function attentionItems() {
  const out = [];
  for (const w of A.ov?.sysWarnings ?? []) out.push({ tone: w.level === 'bad' ? 'alert' : 'warn', area: 'Betrieb', text: w.text, go: { sec: 'log', sub: 'ops' } });
  const att = A.att ?? {};
  if (att.dm) out.push({ tone: 'warn', area: 'Moderation', text: `${int(att.dm)} gemeldete ${plural(att.dm, 'Nachricht wartet', 'Nachrichten warten')} auf deine Entscheidung.`, go: { sec: 'moderation', anchor: 'modReports' } });
  if (att.img?.reported) out.push({ tone: 'warn', area: 'Bilder', text: `${int(att.img.reported)} ${plural(att.img.reported, 'Bild wurde', 'Bilder wurden')} gemeldet.`, go: { sec: 'moderation', anchor: 'modImages' } });
  if (att.img?.pending) out.push({ tone: 'warn', area: 'Bilder', text: `${int(att.img.pending)} ${plural(att.img.pending, 'Bild wartet', 'Bilder warten')} auf Freigabe.`, go: { sec: 'moderation', anchor: 'modImages' } });
  if (att.letters) out.push({ tone: 'info', area: 'Leserbriefe', text: `${int(att.letters)} ${plural(att.letters, 'Leserbrief ist', 'Leserbriefe sind')} noch nicht geprüft.`, go: { sec: 'moderation', anchor: 'modLetters' } });
  if (att.eink?.bad.length) out.push({ tone: 'warn', area: 'Infomonitore', text: `${int(att.eink.bad.length)} von ${int(att.eink.n)} ${plural(att.eink.n, 'Gerät', 'Geräten')} mit Problemen (gesperrt, Update fehlgeschlagen, Akku schwach oder länger nicht gemeldet).`, go: { sec: 'log', sub: 'ops' } });
  const mu = multiOpen();
  if (mu) out.push({ tone: 'warn', area: 'Mehrfachkonten', text: `${int(mu)} ${plural(mu, 'Kontenpaar ist', 'Kontenpaare sind')} offen.`, go: { sec: 'bots', anchor: 'multiAdmin' } });
  for (const p of att.ops?.summary?.points ?? []) {
    if (p.key === 'eink' && att.eink) continue;   // eigene, genauere Zeile oben
    out.push({ tone: p.tone, area: p.area, text: p.text, go: KEY_GO[p.key] ?? null });
  }
  return out.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]);
}

const nextOf = (it) => (it ? { title: `${it.area}: ${it.text}`, urgent: it.tone === 'alert' || it.tone === 'warn', go: it.go, btn: 'Ansehen' } : null);
const TONE_DE = { alert: 'Alarm', warn: 'Achtung', info: 'Info', ok: 'in Ordnung' };
/** Liste der Hinweise (Übersicht): Warnungen sichtbar, der Rest gekürzt */
export function attentionListHtml(items) {
  if (!items.length) return '<p class="muted small">Lage wird geladen …</p>';
  const { shown, btn } = capList('att', items, 5);
  return `<ul class="ad-att">${shown.map((it) => `<li class="t-${it.tone}"><span class="ops-dot" aria-hidden="true"></span><span class="sr">${TONE_DE[it.tone]}: </span><span class="ad-att-t"><b>${esc(it.area)}</b> ${esc(it.text)}</span>${it.go ? `<button type="button" class="btn ghost small" ${goAttrs(it.go)}>Öffnen</button>` : ''}</li>`).join('')}</ul>${btn}`;
}

// ---------------------------------------------------------------- Kopf je Bereich
const llmState = (h) => (!h ? ['–', ''] : h.offline ? ['nur Offline-Texte', ''] : !h.configured ? ['nicht eingerichtet', ''] : h.breaker?.open ? ['Sicherung ausgelöst', 'urgent'] : h.breaker?.fails ? ['unzuverlässig', 'urgent'] : ['bereit', '']);
const lastBackup = () => { const l = A.ov?.backupList ?? []; return l.length ? Math.max(...l.map((b) => b.ts)) : 0; };
const purposeStats = () => {
  const ps = A.att?.ops?.status?.purposes ?? [];
  return { n: ps.length, failed: ps.filter((p) => p.failed || p.off?.fehlschlag).length, repeat: ps.filter((p) => (p.off?.quote ?? 0) > 0.1).length, offN: ps.reduce((a, p) => a + (p.off?.n ?? 0), 0), noText: ps.reduce((a, p) => a + (p.off?.fehlschlag ?? 0), 0) };
};

export function areaHead(sec) {
  const ov = A.ov;
  if (!ov) return '';
  const att = A.att ?? {};
  const bg = bugStats(), bt = botStats();
  const humans = ov.players.filter((p) => !p.rival);
  const online = ov.players.filter((p) => p.online && !p.rival).length;
  const hub = ov.newsAnalysis?.hub;
  const [llm, llmCls] = llmState(hub);
  const kpiLink = (t, go) => `<button type="button" class="linkish" ${goAttrs(go)}>${esc(t)}</button>`;
  if (sec === 'overview') {
    const items = attentionItems();
    const warn = items.filter((i) => i.tone === 'alert' || i.tone === 'warn');
    const nMod = (att.dm ?? 0) + (att.img?.pending ?? 0) + (att.img?.reported ?? 0);
    const bk = lastBackup();
    return adHead([
      adKpi('Hinweise', A.att ? int(warn.length) : '…', A.att ? (warn.length ? `${plural(warn.length, 'braucht', 'brauchen')} Aufmerksamkeit` : 'alles ruhig') : 'Lage wird geladen', warn.length ? 'urgent' : ''),
      adKpi('Moderation', att.dm == null ? '…' : int(nMod), nMod ? kpiLink('offene Meldungen ansehen', { sec: 'moderation' }) : 'nichts offen', nMod ? 'urgent' : ''),
      adKpi('Fehlerberichte', bg ? int(bg.open) : '…', bg?.open ? kpiLink(`offen${bg.withErrors ? `, ${int(bg.withErrors)} mit Fehlermeldung` : ''}`, { sec: 'bugs' }) : 'keine offenen', bg?.open ? 'urgent' : ''),
      adKpi('Sprachmodell', esc(llm), hub?.totals?.failed ? `${int(hub.totals.failed)} Fehler seit Start` : kpiLink('KI-Leitstand', { sec: 'ki' }), llmCls),
      adKpi('Spieler', int(humans.length), `${int(online)} online · ${int(ov.players.length - humans.length)} Rivalen`),
      adKpi('Letzte Sicherung', bk ? esc(ago(bk)) : 'keine', bk ? esc(when(bk)) : kpiLink('jetzt sichern', { sec: 'log', sub: 'backup' }), bk ? '' : 'urgent'),
    ], nextOf(warn[0]));
  }
  if (sec === 'settings') {
    const feeds = att.ops?.summary?.points?.find((p) => p.key === 'feeds');
    return adHead([
      adKpi('Sprachmodell', esc(llm), kpiLink('KI-Auswertung', { sec: 'settings', cat: 'news' }), llmCls),
      adKpi('E-Mail', ov.mailEnabled ? 'eingerichtet' : 'aus', kpiLink('E-Mail', { sec: 'settings', cat: 'mail' }), ov.mailEnabled ? '' : 'urgent'),
      adKpi('Nachrichtenquellen', feeds ? (feeds.tone === 'warn' ? 'Störung' : 'in Ordnung') : '–', feeds ? esc(feeds.text) : 'noch keine Abrufe', feeds?.tone === 'warn' ? 'urgent' : ''),
      adKpi('Einladungen', ov.invites?.inviteOnly ? 'nur mit Code' : 'offen', kpiLink('Spieler & Gemeinschaft', { sec: 'settings', cat: 'players' })),
    ], feeds?.tone === 'warn' ? { title: 'Nachrichtenquellen liefern nichts', text: feeds.text, urgent: true, go: { sec: 'settings', cat: 'news' }, btn: 'Feeds prüfen' }
      : !ov.mailEnabled ? { title: 'E-Mail ist nicht eingerichtet', text: 'Ohne Mailserver gibt es keine Einladungs-, Passwort- und Ausfall-Mails.', go: { sec: 'settings', cat: 'mail' }, btn: 'Einrichten' } : null);
  }
  if (sec === 'players') {
    const banned = humans.filter((p) => p.banned).length, muted = humans.filter((p) => p.mutedUntil > Date.now()).length;
    const new24 = humans.filter((p) => Date.now() - p.joined < 86_400_000).length;
    const codes = A.inv?.codes?.filter((c) => c.state === 'aktiv').length;
    return adHead([
      adKpi('Spieler', int(humans.length), `${int(new24)} neu in 24 h`),
      adKpi('Online', int(online), `${int(ov.players.filter((p) => p.rival && p.rival.active).length)} Rivalen aktiv`),
      adKpi('Gesperrt', int(banned), muted ? `${int(muted)} stummgeschaltet` : 'niemand stumm', banned || muted ? 'urgent' : ''),
      adKpi('Bot-Verdacht', bt ? int(bt.suspect) : '…', bt?.suspect ? kpiLink('prüfen', { sec: 'bots' }) : 'kein Verdacht', bt?.suspect ? 'urgent' : ''),
      adKpi('Einladungscodes', codes == null ? '…' : int(codes), 'aktiv'),
    ], bt?.suspect ? { title: `Bot-Verdacht bei ${int(bt.suspect)} ${plural(bt.suspect, 'Konto', 'Konten')}`, text: 'Auffälligkeiten ansehen, dann unbedenklich markieren oder sperren.', urgent: true, go: { sec: 'bots' }, btn: 'Prüfen' } : null);
  }
  if (sec === 'control') {
    const ph = A.ph;
    const tours = (A.tours?.list ?? []).filter((t) => t.status === 'running' || t.status === 'signup');
    return adHead([
      adKpi('Saison', int(ov.season.n), `endet ${esc(when(ov.season.endsAt))}`),
      adKpi('Handelstag', int(ov.day), esc(ov.phase.label ?? '')),
      adKpi('Szenario', esc(ov.scenario?.title ?? '–'), `Leitzins ${String(ov.macro?.rate ?? '–').replace('.', ',')} %`),
      adKpi('Turniere', A.tours ? int(tours.length) : '…', 'laufend oder in Anmeldung'),
      adKpi('Rivalen', int(ov.rivals?.list?.filter((r) => r.active).length ?? 0), `gewünscht ${int(ov.rivals?.desired ?? 0)}`),
      adKpi('Neu aufsetzen', ph?.state === 'running' ? 'läuft' : ph?.state === 'ready' ? 'Vorschau bereit' : 'nichts geplant', ph?.state === 'ready' ? 'wartet auf Übernahme' : '', ph?.state === 'ready' ? 'urgent' : ''),
    ], ph?.state === 'ready' ? { title: 'Vorschau des neuen Börsenjahrs wartet', text: 'Übernehmen oder verwerfen – bis dahin läuft das Spiel unverändert.', urgent: true, go: { sec: 'control', sub: 'reset' }, btn: 'Zur Vorschau' } : null);
  }
  if (sec === 'moderation') {
    const cm24 = (ov.comments ?? []).filter((c) => Date.now() - c.ts < 86_400_000).length;
    const cases24 = (ov.cases ?? []).filter((c) => Date.now() - c.ts < 86_400_000).length;
    const first = att.dm ? { title: `${int(att.dm)} gemeldete ${plural(att.dm, 'Nachricht', 'Nachrichten')}`, text: 'Prüfen und entscheiden: unbedenklich, löschen oder stummschalten.', urgent: true, go: { sec: 'moderation', anchor: 'modReports' }, btn: 'Zu den Meldungen' }
      : att.img?.reported || att.img?.pending ? { title: 'Bilder warten auf dich', text: `${int(att.img.pending ?? 0)} zur Freigabe, ${int(att.img.reported ?? 0)} gemeldet.`, urgent: true, go: { sec: 'moderation', anchor: 'modImages' }, btn: 'Zu den Bildern' }
        : att.letters ? { title: `${int(att.letters)} ${plural(att.letters, 'Leserbrief', 'Leserbriefe')} offen`, text: 'Freigeben oder verwerfen – freigegebene erscheinen in der nächsten Ausgabe.', go: { sec: 'moderation', anchor: 'modLetters' }, btn: 'Zu den Leserbriefen' } : null;
    return adHead([
      adKpi('Gemeldete Nachrichten', att.dm == null ? '…' : int(att.dm), att.dm ? 'offen' : 'keine offen', att.dm ? 'urgent' : ''),
      adKpi('Bilder', att.img ? int((att.img.pending ?? 0) + (att.img.reported ?? 0)) : '…', att.img ? `${int(att.img.pending ?? 0)} Freigabe · ${int(att.img.reported ?? 0)} gemeldet` : '', att.img?.pending || att.img?.reported ? 'urgent' : ''),
      adKpi('Leserbriefe', att.letters == null ? '…' : int(att.letters), 'ungeprüft'),
      adKpi('Kommentare', int(cm24), 'in 24 Stunden'),
      adKpi('Aufsichtsfälle', int(cases24), `in 24 Stunden · ${int(ov.cases?.length ?? 0)} gesamt`),
    ], first);
  }
  if (sec === 'bots') {
    const mu = multiOpen();
    return adHead([
      adKpi('Bot-Verdacht', bt ? int(bt.suspect) : '…', bt ? `${int(bt.notable)} auffällig · ${int(bt.total)} beobachtet` : '', bt?.suspect ? 'urgent' : ''),
      adKpi('Mehrfachkonten', int(mu), 'offene Paare', mu ? 'urgent' : ''),
      adKpi('Agenten-Schlüssel', bt?.keys == null ? '–' : int(bt.keys), bt?.keysOn === false ? 'Agenten aus' : 'aktiv'),
      adKpi('Erkennung', bt ? (bt.enabled ? 'an' : 'aus') : '…', kpiLink('Einstellungen', { sec: 'settings', cat: 'safety' }), bt && !bt.enabled ? 'urgent' : ''),
    ], bt?.suspect ? { title: `Bot-Verdacht bei ${int(bt.suspect)} ${plural(bt.suspect, 'Konto', 'Konten')}`, text: 'Liste unten: Auffälligkeiten prüfen, unbedenklich markieren oder sperren.', urgent: true, go: { sec: 'bots', anchor: 'botList' }, btn: 'Zur Liste' }
      : mu ? { title: `${int(mu)} ${plural(mu, 'Kontenpaar', 'Kontenpaare')} unter Mehrfachkonten offen`, urgent: true, go: { sec: 'bots', anchor: 'multiAdmin' }, btn: 'Ansehen' } : null);
  }
  if (sec === 'ki' || sec === 'werkstatt') {
    const ps = purposeStats();
    const st = att.ops?.status;
    const ki = sec === 'ki';
    return adHead([
      adKpi('Sprachmodell', esc(llm), st ? `${int(st.queue)} in der Warteschlange` : '', llmCls),
      adKpi('Fehler', st ? int(st.totals.failed) : '…', st?.breaker?.lastError ? esc(st.breaker.lastError.slice(0, 80)) : 'seit Serverstart', st?.totals?.failed ? 'urgent' : ''),
      adKpi('Zwecke', att.ops ? int(ps.n) : '…', att.ops ? `${int(ps.failed)} mit Fehlern · ${int(ps.repeat)} mit vielen Wiederholungen` : '', ps.failed ? 'urgent' : ''),
      adKpi('Offline-Texte', att.ops ? int(ps.offN) : '…', ps.noText ? `${int(ps.noText)} ohne Text` : 'seit Serverstart', ps.noText ? 'urgent' : ''),
    ], st?.breaker?.open ? { title: 'Sicherung des Sprachmodells ausgelöst', text: 'Alle Texte kommen gerade aus Vorlagen. Verbindung testen und Sicherung zurücksetzen.', urgent: true, go: ki ? null : { sec: 'ki' }, btn: 'KI-Leitstand' }
      : ps.noText ? { title: `${int(ps.noText)} ${plural(ps.noText, 'Text', 'Texte')} ohne Ergebnis aus der Offline-Textmaschine`, text: ki ? 'Betroffene Zwecke stehen oben in der Liste.' : 'Zweck in der Liste wählen und die Vorschau prüfen.', urgent: true, go: ki ? { sec: 'werkstatt' } : null, btn: 'Text-Werkstatt' } : null);
  }
  if (sec === 'bild') {
    const st = A.bild?.status;
    const state = !st ? '…' : !st.configured ? 'nicht eingerichtet' : !st.on ? 'aus' : st.breaker.open ? 'Sicherung ausgelöst' : 'an';
    return adHead([
      adKpi('Bildmodell', esc(state), st?.model ? esc(st.model) : '', st?.breaker?.open ? 'urgent' : ''),
      adKpi('Bilder', st ? int(st.stats.ok) : '…', st ? `${int(st.stats.failed)} Fehler · ${int(st.stats.rejected)} verworfen seit Start` : '', st?.stats?.failed ? 'urgent' : ''),
      adKpi('Diese Stunde', st ? `${int(st.usedHour)} / ${int(st.perHour)}` : '…', st ? `${int(st.queue)} in der Warteschlange` : ''),
    ], st?.breaker?.open ? { title: 'Sicherung des Bildmodells ausgelöst', text: st.stats.lastError ?? 'Das Bildmodell antwortet nicht – bis zum Ablauf bleiben die gezeichneten Bilder.', urgent: true }
      : st && !st.configured ? { title: 'Bildmodell noch nicht eingerichtet', text: 'Endpunkt und Modell unter „Einstellungen“ in diesem Bereich eintragen.' } : null);
  }
  if (sec === 'bugs') {
    return adHead([
      adKpi('Offen', bg ? int(bg.open) : '…', bg ? `${int(bg.total)} gesamt` : '', bg?.open ? 'urgent' : ''),
      adKpi('Neu in 24 h', bg ? int(bg.new24) : '…'),
      adKpi('Mit Fehlermeldung', bg ? int(bg.withErrors) : '…', 'offene Berichte'),
      adKpi('E-Mail', bg ? (bg.mailEnabled ? 'an' : 'aus') : '…', bg?.mailEnabled ? 'neue Berichte per Mail' : 'nur hier sichtbar'),
    ], bg?.oldest ? { title: `Ältester offener Bericht: ${bg.oldest.kindLabel ?? 'Bericht'} von ${bg.oldest.player ?? 'unbekannt'}`, text: bg.oldest.text.slice(0, 120), urgent: bg.open > 0, attrs: `data-a="bugShow" data-id="${esc(bg.oldest.id)}"`, btn: 'Ansehen' } : null);
  }
  if (sec === 'data') {
    const mails = humans.filter((p) => p.email).length;
    return adHead([
      adKpi('Konten', int(humans.length), `${int(mails)} mit E-Mail-Adresse`),
      adKpi('Gesperrt', int(humans.filter((p) => p.banned).length)),
      adKpi('Aktiv 24 h', int(humans.filter((p) => p.lastSeen && Date.now() - p.lastSeen < 86_400_000).length), 'Spieler'),
    ], null);
  }
  if (sec === 'log') {
    const bk = lastBackup();
    const sys = ov.sysWarnings ?? [];
    const ek = att.eink;
    const upd = ov.update;
    return adHead([
      adKpi('Warnungen', int(sys.length), sys.length ? esc(sys[0].text.slice(0, 90)) : 'Betrieb ohne Störung', sys.length ? 'urgent' : ''),
      adKpi('Letzte Sicherung', bk ? esc(ago(bk)) : 'keine', `${int(ov.backupList?.length ?? 0)} auf dem Server`, bk && Date.now() - bk < 2 * 86_400_000 ? '' : 'urgent'),
      adKpi('Version', esc(ov.version?.version ?? '–'), upd?.available ? `neu: ${esc(upd.latest)}` : upd?.latest ? 'aktuell' : 'Prüfung aus', upd?.available ? 'urgent' : ''),
      adKpi('Infomonitore', ek ? int(ek.n) : '…', ek?.bad.length ? `${int(ek.bad.length)} mit Problemen` : 'ohne Probleme', ek?.bad.length ? 'urgent' : ''),
      adKpi('Speicher', `${int(ov.memoryMb)} MB`, `Takt ${String(Math.round(ov.tickMs * 10) / 10).replace('.', ',')} ms`, ov.memoryMb > 450 ? 'urgent' : ''),
    ], sys.length ? { title: sys[0].text, urgent: true, go: { sec: 'log', sub: 'ops' }, btn: 'Betrieb' }
      : !bk ? { title: 'Noch keine Sicherung vorhanden', text: 'Automatisch nach jedem Handelsschluss – oder jetzt von Hand.', urgent: true, go: { sec: 'log', sub: 'backup' }, btn: 'Sicherungen' }
        : ek?.bad.length ? { title: `${int(ek.bad.length)} ${plural(ek.bad.length, 'Infomonitor hat', 'Infomonitore haben')} Probleme`, text: ek.bad.map((d) => d.name).slice(0, 3).join(', '), urgent: true, go: { sec: 'log', sub: 'ops', anchor: 'einkAdmin' }, btn: 'Geräte ansehen' } : null);
  }
  return '';
}
