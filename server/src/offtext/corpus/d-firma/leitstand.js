// Gebiet D – Admin-Leitstand (opsdesk.js): Tageszusammenfassung aus den Kennzahlen (collectFacts) und Entwürfe für
// Durchsagen der Spielleitung. Ohne Sprachmodell, nur aus Kennzahlen und Bausteinen.
//
// Zusammenfassung: Absätze nach Wichtigkeit – Lage in einem Satz, dann alle Warnungen in der Reihenfolge Alarm vor
// Achtung (je mit nächstem Schritt im Admin-Bereich), danach Spieler & Handel, Markt & Wirtschaft und zuletzt
// Technik, KI, Feeds und Infomonitore. Was oben schon als Warnung steht, kommt unten nicht noch einmal.
// Welche Punkte Warnungen sind, entscheiden die Regeln in opsdesk.js (summaryPoints) – hier wird nur formuliert.
import { dice, firmName, spielerName } from './beispiele.js';

const MINUS = '−';
const INDEX = 'WIBO-10';
const de = (x, d = 1) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const sig = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), d)}`;
const num = (x, d = 1) => `${x < 0 ? MINUS : ''}${de(Math.abs(x), d)}`;
const euro = (x) => (Math.abs(x) >= 1e6 ? `${de(x / 1e6, 1)} Mio. €` : `${de(Math.round(x), 0)} €`);
const PHASE = { preopen: 'vor Handelsbeginn', continuous: 'der Handel läuft', closed: 'nach Handelsschluss', closing: 'in der Schlussauktion', auction: 'in der Auktion' };
/** Bereiche, die eine Warnung haben können (Schlüssel aus opsdesk.summaryPoints) */
const AREA = {
  takt: 'Spieltakt', last: 'Serverlast', speicher: 'Speicher', bots: 'Bot-Erkennung', bugs: 'Fehlerberichte', aufsicht: 'Börsenaufsicht',
  markt: 'Markt', wirtschaft: 'Wirtschaft', fehler: 'Fehlermeldungen', ki: 'Sprachmodell', feeds: 'Feeds', eink: 'Infomonitore',
};
const AREA_ART = {
  takt: 'der Spieltakt', last: 'die Serverlast', speicher: 'der Speicher', bots: 'die Bot-Erkennung', bugs: 'die Fehlerberichte', aufsicht: 'die Börsenaufsicht',
  markt: 'der Leitindex', wirtschaft: 'die Konjunktur', fehler: 'die Fehlermeldungen', ki: 'das Sprachmodell', feeds: 'die Nachrichten-Feeds', eink: 'die Infomonitore',
};
/** Grenzwerte, die im Text genannt werden (gleiche Werte wie in opsdesk.js summaryPoints) */
const GRENZE = { ms: 250, mb: 450, infl: 6, alq: 9, gdp: -1, index: 3, faelle: 5 };

/** Alle Zahlen des Textes stammen aus Daten oder den daraus formatierten Variablen */
const facts = (d, v) => JSON.stringify(v ?? d);

function summaryVars(d) {
  const p = d.players ?? {}, m = d.market ?? {}, mc = d.macro ?? {}, b = d.bots ?? {}, bg = d.bugs ?? {}, cs = d.cases ?? {}, t = d.tech ?? {};
  const tr = d.trade ?? null, fd = d.feeds ?? null, ek = d.eink ?? null, er = d.errors ?? null, llm = t.llm ?? null, off = t.offline ?? null;
  const warn = (d.warn ?? []).filter((k) => Object.hasOwn(AREA, k));
  const W = Object.fromEntries(warn.map((k) => [`W_${k}`, true]));
  const v = { ...W, warn, nWarn: warn.length, hatWarn: warn.length > 0, alarm: !!(d.alarm ?? []).length, nAlarm: (d.alarm ?? []).length };
  warn.slice(0, 9).forEach((k, i) => { v[`w${i}`] = k; });
  v.w0Art = warn.length ? AREA_ART[warn[0]] : '';
  v.w1Art = warn.length > 1 ? AREA_ART[warn[1]] : '';
  v.w0Cap = v.w0Art.charAt(0).toUpperCase() + v.w0Art.slice(1);
  // Bereiche im Plural („die Fehlerberichte verlangen …“)
  v.w0Pl = ['bugs', 'fehler', 'feeds', 'eink'].includes(warn[0]);
  v.w0Akk = v.w0Art.replace(/^der /, 'den ');
  v.w1Akk = v.w1Art.replace(/^der /, 'den ');
  v.mehrWarn = warn.length > 1;
  v.restWarn = Math.max(0, warn.length - 1);
  v.phaseTxt = PHASE[d.phase] ?? '';
  v.szen = d.scenario && d.scenario !== 'Normal' ? d.scenario : '';
  v.grenze = GRENZE;
  v.ix = INDEX;
  // Spieler & Handel
  v.menschen = p.humans ?? 0; v.aktiv = p.active24 ?? 0; v.online = p.online ?? 0; v.neu = p.new24 ?? 0; v.rivalen = p.rivals ?? 0; v.gesperrt = p.banned ?? 0;
  v.keineSpieler = !v.menschen;
  v.keinerAktiv = v.menschen > 0 && !v.aktiv;
  v.alleAktiv = v.menschen > 0 && v.aktiv === v.menschen;
  v.fills = tr?.fills ?? 0; v.volP = euro(tr?.volPlayers ?? 0); v.volT = euro(tr?.volTotal ?? 0);
  v.hatHandel = !!tr; v.handelLeer = !!tr && !v.fills; v.hatVolT = !!tr && (tr.volTotal ?? 0) > (tr.volPlayers ?? 0);
  v.botN = b.suspectCount ?? 0; v.botListe = (b.suspects ?? []).map((s) => `${s.name} (${s.score} Punkte)`); v.botErster = b.suspects?.[0]?.name ?? ''; v.botEins = v.botN === 1;
  v.auffaellig = b.notable ?? 0;
  v.bugsOpen = bg.open ?? 0; v.bugsNew = bg.new24 ?? 0; v.bugArten = bg.kinds ?? []; v.hatBugArten = (bg.kinds ?? []).length > 0;
  v.faelle = cs.day ?? 0; v.bussgeld = cs.fines ? euro(cs.fines) : ''; v.hatBuss = !!cs.fines;
  // Markt & Wirtschaft
  const i = m.index ?? null;
  v.hatIdx = !!i; v.idx = i ? de(i.value, 0) : ''; v.idxCh = i ? `${sig(i.change)} %` : ''; v.idxAbs = i ? `${de(Math.abs(i.change))} %` : '';
  v.idxUp = !!i && i.change > 0; v.idxDown = !!i && i.change < 0;
  const top = m.gainers?.[0], low = m.losers?.[0];
  v.top = top?.name ?? ''; v.topCh = top ? `${sig(top.change)} %` : ''; v.low = low?.name ?? ''; v.lowCh = low ? `${sig(low.change)} %` : '';
  v.listed = m.listed ?? 0;
  v.hatMacro = Number.isFinite(mc.inflation);
  if (v.hatMacro) {
    v.zins = de(mc.rate, 2); v.infl = num(mc.inflation); v.gdp = num(mc.gdp); v.alq = num(mc.unemployment);
    const hot = [];
    if (mc.inflation > GRENZE.infl) hot.push(`eine Inflation von ${num(mc.inflation)} %`);
    if (mc.unemployment > GRENZE.alq) hot.push(`eine Arbeitslosigkeit von ${num(mc.unemployment)} %`);
    if (mc.gdp < GRENZE.gdp) hot.push(`ein Wachstum von ${num(mc.gdp)} %`);
    v.heiss = hot; v.heissGdp = mc.gdp < GRENZE.gdp; v.heissAlq = mc.unemployment > GRENZE.alq;
    v.gdpMinus = mc.gdp < 0;
  }
  // Technik, KI, Feeds, Infomonitore
  v.tickMs = de(t.tickMs ?? 0); v.taktLangsam = (t.tickMs ?? 0) >= 150; v.mem = t.memoryMb ?? 0; v.tickErr = t.tickErrors ?? 0;
  v.techWarn = !!(W.W_takt || W.W_last || W.W_speicher);
  v.llmConf = !!llm?.configured; v.llmOk = llm?.ok ?? 0; v.llmFb = llm?.fallback ?? 0; v.llmBekannt = !!llm;
  v.offN = off?.n ?? 0; v.offFail = off?.fail ?? 0; v.hatOff = !!off && off.n > 0;
  v.feedsN = fd?.n ?? 0; v.feedsFail = fd?.failing ?? 0; v.feedsStale = fd?.stale ?? 0; v.hatFeeds = !!fd && fd.n > 0;
  v.einkN = ek?.devices ?? 0; v.einkAktiv = ek?.active24 ?? 0; v.einkGesperrt = ek?.blocked ?? 0; v.akku = ek?.akkuTage ? de(ek.akkuTage, 0) : ''; v.hatEink = !!ek && ek.devices > 0;
  v.clientErr = er?.client24 ?? 0; v.http5 = er?.http5xx ?? 0; v.hatFehler = !!er && (er.client24 > 0 || er.http5xx > 0);
  // Absätze: welche Teilsätze in welcher Reihenfolge (Warnungen stehen schon oben)
  const sp = ['spieler'];
  if (v.hatHandel) sp.push('handel');
  if (!W.W_bots) sp.push('bots');
  if (!W.W_bugs) sp.push('bugs');
  if (v.faelle && !W.W_aufsicht) sp.push('aufsicht');
  const mk = [];
  if (v.hatIdx && !W.W_markt) mk.push('markt');
  if (v.hatMacro && !W.W_wirtschaft) mk.push('wirtschaft');
  const tk = [];
  if (!v.techWarn) tk.push('server');
  if (v.llmBekannt && !W.W_ki) tk.push('ki');
  if (v.hatFeeds && !W.W_feeds) tk.push('feeds');
  if (v.hatEink && !W.W_eink) tk.push('eink');
  if (v.hatFehler && !W.W_fehler) tk.push('fehler');
  if (!tk.length) tk.push('server_kurz');
  for (const [pre, a] of [['a', sp], ['b', mk], ['c', tk]]) a.forEach((k, j) => { v[`${pre}${j}`] = k; });
  v.hatB = mk.length > 0;
  return v;
}

const SUMMARY_RULES = {
  text: ['<p_lage>\n\n<p_warn>\n\n<kopf_a> <p_a>\n\n[?hatB:<kopf_b> <p_b>]\n\n<kopf_c> <p_c>'],
  // ------------------------------------------------------------------ Lage in einem Satz
  p_lage: [
    '[Lagebild|Tageslage|Überblick|Stand] für Handelstag {day} der Saison {season}[?phaseTxt:, {phaseTxt}]: <lage_kern>[?szen:; im Spiel läuft das Szenario „{szen}“].',
    'Handelstag {day}, Saison {season}[?phaseTxt: – {phaseTxt}][?szen:, Szenario „{szen}“]: <lage_kern>.',
    'Saison {season}, Tag {day}[?phaseTxt: ({phaseTxt})]: <lage_kern>[?szen:; Szenario „{szen}“ aktiv].',
    'Zum Handelstag {day} der Saison {season}[?phaseTxt: ({phaseTxt})] meldet der Leitstand: <lage_kern>[?szen:; Szenario „{szen}“ läuft].',
    'Kurz zur Lage an Tag {day} der Saison {season}[?phaseTxt:, {phaseTxt}]: <lage_kern>[?szen:; im Spiel läuft „{szen}“].',
    'Ein Blick auf den Leitstand an Handelstag {day} (Saison {season}[?phaseTxt:, {phaseTxt}]): <lage_kern>[?szen:; Szenario „{szen}“ aktiv].',
    'Die Zusammenfassung für Tag {day} der Saison {season}[?phaseTxt: – {phaseTxt}][?szen:, Szenario „{szen}“]: <lage_kern>.',
    'Was der Leitstand an Tag {day} sieht[?phaseTxt: ({phaseTxt}, Saison {season})][?!phaseTxt: (Saison {season})]: <lage_kern>[?szen:; Szenario „{szen}“ läuft mit].',
    'Heute ist Handelstag {day} der Saison {season}[?phaseTxt:, {phaseTxt}][?szen:, mit dem Szenario „{szen}“]: <lage_kern>.',
    'Aus dem Leitstand, Saison {season}, Handelstag {day}[?phaseTxt: ({phaseTxt})]: <lage_kern>[?szen:; Szenario „{szen}“ aktiv].',
    'Lage zum Tag {day}[?phaseTxt: ({phaseTxt})] in Saison {season}: <lage_kern>[?szen:; das Szenario „{szen}“ läuft].',
  ],
  lage_kern: [
    { if: 'alarm', t: [
      '[es gibt einen Alarm|der Leitstand meldet einen Alarm|heute steht ein Alarm an][?mehrWarn:, insgesamt {nWarn} Warnungen[ – zuerst {w0Art}| – {w0Art} hat Vorrang| – vorneweg {w0Art}]][?!mehrWarn: – es geht um {w0Art}]',
      '{w0Cap} [?w0Pl:[schlagen Alarm|melden einen Alarm|brauchen sofort einen Blick]][?!w0Pl:[schlägt Alarm|meldet einen Alarm|braucht sofort einen Blick]][?mehrWarn:, dazu [kommen|gibt es] {restWarn|stueck:weiterer Punkt:weitere Punkte}]',
    ] },
    { if: '!alarm & hatWarn', t: [
      '{nWarn} {nWarn|num:Punkt verlangt:Punkte verlangen} [Aufmerksamkeit|einen Blick|eine Prüfung][?mehrWarn:[, allen voran {w0Art}|, vorneweg {w0Art}| – zuerst {w0Art}]][?!mehrWarn: – es geht um {w0Art}]',
      '[es gibt {nWarn|stueck:Warnung:Warnungen:eine}|offen [?mehrWarn:sind][?!mehrWarn:ist] {nWarn|stueck:Warnung:Warnungen:eine}|auf der Liste [?mehrWarn:stehen][?!mehrWarn:steht] {nWarn|stueck:Warnung:Warnungen:eine}][?mehrWarn:, die wichtigsten betreffen {w0Akk} und {w1Akk}][?!mehrWarn: – sie betrifft {w0Akk}]',
      '{w0Cap} [?w0Pl:[verlangen Aufmerksamkeit|fallen auf|brauchen einen Blick]][?!w0Pl:[verlangt Aufmerksamkeit|fällt auf|braucht einen Blick]][?mehrWarn:, [außerdem|dazu|daneben] {restWarn|stueck:weiterer Punkt:weitere Punkte}][?!mehrWarn:, sonst ist es [ruhig|unauffällig]]',
    ] },
    { if: '!hatWarn', t: [
      '[nichts Auffälliges|keine Warnungen|alles im grünen Bereich|keine Punkte, die Eingreifen verlangen][, die Kennzahlen sind [unauffällig|im Rahmen|ruhig]|; der Leitstand meldet [nur Hinweise|keine Warnung]|]',
      '[ein ruhiger Tag|ein Tag ohne Warnungen|ruhige Lage][ – kein Eingriff nötig| – nichts zu tun außer Beobachten|, die Spielleitung kann sich zurücklehnen|]',
    ] },
  ],
  // ------------------------------------------------------------------ Warnungen (Reihenfolge aus opsdesk.js)
  p_warn: [
    { if: '!hatWarn', t: [''] },
    { if: 'hatWarn', t: ['<w_{w0}>[?w1: <w_{w1}>][?w2: <w_{w2}>][?w3: <w_{w3}>][?w4: <w_{w4}>][?w5: <w_{w5}>][?w6: <w_{w6}>][?w7: <w_{w7}>][?w8: <w_{w8}>]'] },
  ],
  w_takt: [
    '[Alarm im Spieltakt|Der Spieltakt meldet Fehler|Vorrang hat der Spieltakt|Fehler im Spieltakt|Der Takt stolpert] – {tickErr} [Fehler|{tickErr|num:Ausfall:Ausfälle}|{tickErr|num:Fehlschlag:Fehlschläge}] [seit dem Start des Servers|seit dem letzten Neustart|seit Serverstart]; <takt_tun>[, <takt_wann>|].',
    '[Gezählt wurden|Im Protokoll stehen|Der Server meldet] {tickErr} [Fehler im Spieltakt|Taktfehler|Fehler im Spieltakt des Servers] [seit dem Start|seit dem letzten Neustart] – [das ist ein Alarm|das hat Vorrang|das geht vor allem anderen|das ist der dringendste Punkt]; <takt_tun>[, <takt_wann>|].',
  ],
  takt_tun: ['bitte das Serverprotokoll prüfen', 'die Ursache steht im Protokoll unter Diagnose', 'ein Blick ins Protokoll zeigt, welches Modul hängt', 'das Protokoll klärt, ob ein Modul wiederholt ausfällt', 'zuerst das Serverprotokoll lesen', 'unter Diagnose nachsehen, welcher Schritt im Takt scheitert'],
  takt_wann: ['bevor die nächste Handelsphase beginnt', 'je früher, desto besser', 'notfalls den Server neu starten', 'am besten sofort', 'noch vor dem nächsten Handelsschluss'],
  w_last: [
    '[Der Spieltakt braucht im Schnitt|Ein Spieltakt dauert derzeit im Mittel|Für einen Takt braucht der Server gerade|Im Mittel dauert ein Spieltakt] {tickMs} ms[ – deutlich über den üblichen {grenze.ms} ms|, mehr als die Grenze von {grenze.ms} ms| – der Server ist stark belastet| – das ist zäh]; <last_tun>.',
    '[Serverlast hoch|Der Server ist stark belastet|Last auf dem Server|Der Server ächzt|Hohe Taktzeit]: [{tickMs} ms je Takt im Schnitt|im Mittel {tickMs} ms pro Spieltakt|{tickMs} ms pro Takt][, die Grenze liegt bei {grenze.ms} ms|, über {grenze.ms} ms wird es zäh|] – <last_tun>.',
  ],
  last_tun: ['Turbo-Modus und Zahl der Rivalen prüfen', 'ein Blick auf Turbo-Modus und Rivalen lohnt', 'weniger Rivalen oder ein langsamerer Turbo helfen', 'Turbo-Modus und Rivalen sind die üblichen Stellschrauben', 'unter Diagnose zeigt die Taktzeit, wo die Zeit bleibt', 'die Diagnose nennt die langsamsten Schritte im Takt'],
  w_speicher: [
    '[Speicherbedarf|Der Speicher liegt bei|Belegter Arbeitsspeicher:|Arbeitsspeicher belegt:] {mem} MB[ – auf dem Raspberry Pi wird das knapp| – über der Marke von {grenze.mb} MB| – mehr als die {grenze.mb} MB, die der Pi gut verkraftet| – eng für den Pi]; <mem_tun>.',
    '[Der Server belegt|Belegt sind|Im Speicher stehen] {mem} MB[ Arbeitsspeicher|][, das ist viel für den Raspberry Pi|, die Grenze liegt bei {grenze.mb} MB|, mehr als gut ist] – <mem_tun>.',
  ],
  mem_tun: ['nach dem nächsten Handelsschluss neu starten', 'einen Neustart nach Handelsschluss einplanen', 'unter Diagnose prüfen, was wächst', 'ein Neustart nach Handelsschluss schafft Luft', 'unter Diagnose steht, welcher Teil wächst', 'bis zum Abend beobachten, notfalls neu starten'],
  bot_tun: ['bitte unter Bot-Erkennung die Order-Muster ansehen', 'im Admin-Bereich unter Bot-Erkennung prüfen und erst dann entscheiden', 'vor einer Sperre die Order-Muster unter Bot-Erkennung vergleichen', 'die Order-Zeiten unter Bot-Erkennung geben den Ausschlag', 'die Bot-Erkennung zeigt Order-Abstände und Muster', 'eine Entscheidung erst nach Blick auf die Order-Zeiten'],
  w_bots: [
    { if: 'botEins', t: ['[Verdacht auf Skripthandel|Bot-Verdacht|Auffälliges Handelsmuster|Die Bot-Erkennung schlägt an] bei {botListe|liste}; <bot_tun>.'] },
    { if: '!botEins', t: [
      '[Verdacht|Bot-Verdacht|Auffälliges Handelsmuster] [zuerst bei {botErster}|vor allem bei {botErster}] – insgesamt {botN} Konten: {botListe|liste}; <bot_tun>.',
      '[Bot-Verdacht bei|Die Bot-Erkennung schlägt an bei|Verdacht auf Skripthandel bei] {botN} Konten: {botListe|liste}; <bot_tun>.',
    ] },
  ],
  bug_tun: ['bitte unter Fehlerberichte sichten', 'die neuen zuerst ansehen und beantworten', 'unter Fehlerberichte nach Dubletten schauen', 'die Liste unter Fehlerberichte wartet', 'wer meldet, freut sich über eine Antwort', 'ein kurzer Blick in die Fehlerberichte lohnt'],
  w_bugs: [
    '[{bugsOpen|num:Offen ist:Offen sind} {bugsOpen} {bugsOpen|num:Fehlerbericht:Fehlerberichte}|Im Fehlerbericht {bugsOpen|num:liegt:liegen} {bugsOpen} offene {bugsOpen|num:Meldung:Meldungen}][, davon {bugsNew} neu in den letzten 24 Stunden|, {bugsNew} davon von heute| – {bugsNew} {bugsNew|num:kam:kamen} in den letzten 24 Stunden dazu][?hatBugArten: ({bugArten|liste})]; <bug_tun>.',
    '[Neue Fehlerberichte|Frische Fehlermeldungen von Spielern|Neue Meldungen im Fehlerbericht|Post im Fehlerbericht]: {bugsNew} in 24 Stunden, offen insgesamt {bugsOpen}[?hatBugArten: (Art: {bugArten|liste})] – <bug_tun>.',
  ],
  aufs_tun: ['ab {grenze.faelle} Fällen lohnt ein Blick, ob sich ein Muster zeigt', 'unter Börsenaufsicht prüfen, ob dieselben Konten betroffen sind', 'bitte die Fälle auf Häufungen ansehen', 'die Liste der Fälle zeigt, wer betroffen ist', 'ein Blick in die Fälle klärt, ob Regeln missverstanden werden', 'wenn immer dieselben Konten auffallen, hilft eine Durchsage'],
  w_aufsicht: [
    '[Die Börsenaufsicht meldet|Viel Arbeit für die Börsenaufsicht:|Aufsichtsfälle gehäuft:|Die Aufsicht hat zu tun:] {faelle} Fälle in 24 Stunden[?hatBuss:, Bußgelder zusammen {bussgeld}]; <aufs_tun>.',
    '[Gezählt wurden|Die Börsenaufsicht zählt|Gemeldet sind] {faelle} Aufsichtsfälle [an einem Tag|in den letzten 24 Stunden|seit gestern][?hatBuss: mit {bussgeld} Bußgeld] – <aufs_tun>.',
  ],
  markt_tun: ['prüfen, ob Meldungen oder ein Szenario dahinterstehen', 'bitte nachsehen, ob eine Meldung oder ein Ereignis die Bewegung erklärt', 'ab {grenze.index} % lohnt ein Blick in die Kursursachen', 'ob Meldungen oder ein Szenario dahinterstehen, zeigen die Kursursachen', 'eine Bewegung von mehr als {grenze.index} % sollte erklärbar sein'],
  w_markt: [
    '[Kräftige Bewegung im Leitindex|Der {ix} hat sich stark bewegt|Großer Ausschlag beim {ix}]: {idxCh} auf {idx} Punkte[?top:, stärkster Wert {top} ({topCh})][?low:, schwächster {low} ({lowCh})]; <markt_tun>.',
    '[Der {ix} steht bei {idx} Punkten, {idxCh}|Mit {idxCh} schließt der {ix} bei {idx} Punkten|Leitindex {idx} Punkte, Veränderung {idxCh}][?top: – vorne {top} mit {topCh}][?low:, hinten {low} mit {lowCh}]; <markt_tun>.',
  ],
  wirt_tun: ['prüfen, ob das zum laufenden Szenario passt', 'ein Blick in die Konjunkturdaten lohnt', 'vielleicht eine Durchsage zur Lage vorbereiten', 'eine Durchsage zur Lage könnte helfen', 'die Konjunkturdaten zeigen, wohin es geht'],
  w_wirtschaft: [
    '[Die Konjunktur ist angespannt|Die Wirtschaftslage ist angespannt|Angespannte Lage in Wiborien]: {heiss|liste}[ bei einem Leitzins von {zins} %|, Leitzins {zins} %|][?szen: – Szenario „{szen}“]; <wirt_tun>.',
    '[Konjunktur unter Druck|Wirtschaft mit Warnzeichen|Schwierige Lage]: [die Kennzahlen zeigen|es gibt|der Leitstand sieht|der Leitstand meldet] {heiss|liste}[?!heissGdp:; Leitzins {zins} %, Wachstum {gdp} %][?heissGdp & !heissAlq:; dazu Leitzins {zins} % und Arbeitslosigkeit {alq} %][?heissGdp & heissAlq:; Leitzins {zins} %] – <wirt_tun>.',
  ],
  fehler_tun: ['unter Diagnose die häufigsten Meldungen ansehen', 'die Diagnose zeigt, welche Seite betroffen ist', 'ein Blick in die Diagnose lohnt vor dem Abend', 'bitte unter Diagnose nachsehen', 'vermutlich hängt es an einer Seite, die Diagnose verrät welche', 'die Diagnose nennt die betroffenen Seiten'],
  w_fehler: [
    '[Gehäufte Fehlermeldungen|Viele Fehler im Browser|Die Fehlerprotokolle füllen sich|Auffällig viele Browserfehler]: {clientErr} verschiedene [Browserfehler|Fehlerarten] [in 24 Stunden|seit gestern][?http5:, dazu {http5} Serverantworten mit Fehlercode in dieser Saison]; <fehler_tun>.',
    '[Gemeldet wurden|Im Protokoll stehen|Die Browser melden] {clientErr} [Arten von Browserfehlern|verschiedene Fehler im Browser|unterschiedliche Browserfehler] [seit gestern|in den letzten 24 Stunden][?http5: und {http5} Serverfehler in der Saison] – <fehler_tun>.',
  ],
  ki_tun: ['unter KI-Leitstand den Verbindungstest starten', 'der Verbindungstest zeigt, ob das Modell wieder antwortet', 'Zugang und Zeitlimit prüfen', 'der Verbindungstest im KI-Leitstand klärt die Lage', 'Zeitlimit und Budget im KI-Leitstand ansehen'],
  w_ki: [
    '[Die Sicherung des Sprachmodells ist ausgelöst|Das Sprachmodell ist abgeschaltet, die Sicherung hat ausgelöst|Sicherung beim Sprachmodell ausgelöst][ – alle Texte kommen gerade aus der Offline-Textmaschine| – Texte entstehen gerade ohne Modell|; das Spiel läuft mit Vorlagen weiter]; <ki_tun>.',
    '[Kein Modelltext seit der Sicherung|Sprachmodell pausiert|Die KI-Sicherung greift][: bisher {llmOk} Modelltexte und {llmFb} Vorlagen|, {llmFb} Vorlagen gegen {llmOk} Modelltexte] – <ki_tun>.',
  ],
  feed_tun: ['unter Diagnose die Fehlerart ansehen', 'die Adressen in den Einstellungen prüfen', 'einen anderen Feed zuschalten, falls einer dauerhaft ausfällt', 'die Diagnose nennt den Fehler', 'ohne Feeds fehlen Meldungen aus dem Ausland', 'bitte die Feed-Adressen prüfen'],
  w_feeds: [
    '[Feeds mit Störung|Nachrichten-Feeds hängen|Störung bei den Feeds|Die Feeds stocken]: {feedsFail} von {feedsN} Feeds {feedsFail|num:liefert:liefern} seit mehreren Abrufen nichts; <feed_tun>.',
    '[Bei den Feeds hakt es|Ärger mit den Feeds|Feeds gestört]: {feedsFail} [{feedsFail|num:Feed:Feeds}|{feedsFail|num:Nachrichtenquelle:Nachrichtenquellen}] [{feedsFail|num:fällt:fallen} wiederholt aus|{feedsFail|num:antwortet:antworten} nicht|{feedsFail|num:liefert:liefern} seit mehreren Abrufen nichts][, aktiv sind {feedsN}| (von {feedsN})] – <feed_tun>.',
  ],
  eink_tun: ['unter Infomonitore prüfen, ob die Sperre noch nötig ist', 'die Geräteliste zeigt den Grund', 'die Sperre unter Infomonitore prüfen', 'vielleicht ist das Gerät ersetzt worden – die Geräteliste hilft'],
  w_eink: [
    '[Infomonitore gesperrt|Gesperrte Infomonitore|Bei den Infomonitoren hakt es]: {einkGesperrt} von {einkN} Geräten [{einkGesperrt|num:ist:sind} gesperrt|{einkGesperrt|num:darf:dürfen} nicht abrufen]; <eink_tun>.',
  ],
  // ------------------------------------------------------------------ Absatzköpfe
  kopf_a: ['Spieler und Handel:', 'Bei den Spielern:', 'Spieler & Handel:', 'Spielerseite:'],
  kopf_b: ['Markt und Wirtschaft:', 'Markt & Konjunktur:', 'Zur Marktlage:', 'Markt und Konjunktur:'],
  kopf_c: ['Technik, KI und Feeds:', 'Server & Dienste:', 'Technik:', 'Betrieb:'],
  p_a: ['<S_{a0}>[?a1:; <s_{a1}>][?a2:; <s_{a2}>][?a3:; <s_{a3}>][?a4:; <s_{a4}>].'],
  p_b: ['<S_{b0}>[?b1:; <s_{b1}>].'],
  p_c: ['<S_{c0}>[?c1:; <s_{c1}>][?c2:; <s_{c2}>][?c3:; <s_{c3}>][?c4:; <s_{c4}>].'],
  // ------------------------------------------------------------------ Teilsätze (unauffällig)
  s_spieler: [
    { if: 'keineSpieler', t: ['noch keine menschlichen Spieler angemeldet[?rivalen:, nur {rivalen} {rivalen|num:Rivale:Rivalen} im Spiel]', '[bisher|noch] hat sich niemand angemeldet[?rivalen: – {rivalen} {rivalen|num:Rivale handelt:Rivalen handeln} allein]'] },
    { if: 'keinerAktiv', t: ['[keiner der {menschen} Spieler war|von {menschen} Spielern war niemand] in den letzten 24 Stunden [da|aktiv|im Spiel][?neu:, aber {neu} {neu|num:Neuanmeldung:Neuanmeldungen}]'] },
    { if: '!keineSpieler & !keinerAktiv', t: [
      '[{aktiv} von {menschen} Spielern {aktiv|num:war:waren} in den letzten 24 Stunden aktiv|in den letzten 24 Stunden aktiv: {aktiv} von {menschen} Spielern|{aktiv} der {menschen} Spieler {aktiv|num:hat:haben} in den letzten 24 Stunden vorbeigeschaut|aktiv seit gestern: {aktiv} von {menschen}][, {online} gerade online|, online sind gerade {online}|, {online} im Moment eingeloggt|][?neu:, {neu} {neu|num:Neuanmeldung:Neuanmeldungen}][?gesperrt:, {gesperrt} gesperrt]',
      '[gerade online: {online}|im Moment {online|num:ist:sind} {online|stueck:Spieler:Spieler} eingeloggt|{online|stueck:Spieler:Spieler} {online|num:ist:sind} gerade im Spiel], [in 24 Stunden aktiv waren {aktiv} von {menschen}|aktiv in den letzten 24 Stunden {aktiv} von {menschen}|seit gestern {aktiv} von {menschen} aktiv][?neu:; [neu dabei|frisch angemeldet]: {neu}][?rivalen:, dazu {rivalen} {rivalen|num:Rivale:Rivalen}]',
    ] },
  ],
  s_handel: [
    { if: 'handelLeer', t: ['[heute noch kein Handel von Spielern|Spieler haben heute noch nichts gehandelt|im Orderbuch heute noch keine Ausführung von Spielern][?hatVolT: – der Umsatz von {volT} kommt von Rivalen und Marktmachern]'] },
    { if: '!handelLeer', t: [
      '[{fills} {fills|num:Ausführung:Ausführungen} von Spielern heute|heute {fills} {fills|num:Ausführung:Ausführungen} von Spielern|die Spieler kommen heute auf {fills} {fills|num:Ausführung:Ausführungen}][, Umsatz {volP}| mit {volP} Umsatz|, zusammen {volP}][?hatVolT: von {volT} am ganzen Markt]',
      '[gehandelt haben die Spieler heute für {volP}|Spielerumsatz heute: {volP}|der Spielerhandel bringt heute {volP}][ in {fills} {fills|num:Ausführung:Ausführungen}|, verteilt auf {fills} {fills|num:Ausführung:Ausführungen}][?hatVolT:, der ganze Markt {volT}]',
    ] },
  ],
  s_bots: [
    { if: 'auffaellig', t: ['[kein Bot-Verdacht|die Bot-Erkennung meldet keinen Verdacht], [aber|nur] {auffaellig} {auffaellig|num:Konto ist:Konten sind} leicht auffällig', '{auffaellig} {auffaellig|num:Konto:Konten} [leicht auffällig|mit leichten Auffälligkeiten], [ein Verdacht besteht nicht|kein Verdacht]'] },
    { if: '!auffaellig', t: ['[kein Bot-Verdacht|die Bot-Erkennung ist ruhig|keine Auffälligkeiten bei der Bot-Erkennung|keine Hinweise auf Skripthandel]'] },
  ],
  s_bugs: [
    { if: 'bugsOpen', t: ['{bugsOpen} {bugsOpen|num:Fehlerbericht ist:Fehlerberichte sind} [noch offen|unbearbeitet][?hatBugArten: ({bugArten|liste})][?!bugsNew:, neu ist [keiner|nichts] dazugekommen]', '[offen|unbearbeitet] [{bugsOpen|num:ist noch:sind noch}|{bugsOpen|num:bleibt:bleiben}] {bugsOpen|stueck:Fehlerbericht:Fehlerberichte}[?!bugsNew:, aber nichts Neues seit gestern]'] },
    { if: '!bugsOpen', t: ['[keine offenen Fehlerberichte|der Fehlerbericht ist leer|alle Fehlerberichte sind erledigt]'] },
  ],
  s_aufsicht: [
    '[die Börsenaufsicht zählt|bei der Börsenaufsicht:|Aufsicht:] {faelle} {faelle|num:Fall:Fälle} in 24 Stunden[?hatBuss:, Bußgelder {bussgeld}]',
    '{faelle} {faelle|num:Aufsichtsfall:Aufsichtsfälle} [seit gestern|in 24 Stunden][?hatBuss: mit zusammen {bussgeld} Bußgeld]',
  ],
  s_markt: [
    '[der {ix} steht bei {idx} Punkten ({idxCh})|der {ix} notiert bei {idx} Punkten, {idxCh}|Leitindex {ix}: {idx} Punkte, {idxCh}|der Leitindex liegt bei {idx} Punkten ({idxCh})][?top:, [stärkster Wert|vorne|am stärksten] {top} {topCh}][?low:, [schwächster|hinten|am schwächsten] {low} {lowCh}]',
    { if: 'top & low', t: ['[gefragt ist|vorne liegt|am meisten gewinnt] {top} ({topCh}), [unter Druck steht|hinten liegt|am meisten verliert] {low} ({lowCh}) – [der {ix} steht bei {idx} Punkten, {idxCh}|der Leitindex hält {idx} Punkte ({idxCh})]'] },
  ],
  s_wirtschaft: [
    '[Leitzins {zins} %, Inflation {infl} %, Wachstum {gdp} %, Arbeitslosigkeit {alq} %|die Zentralbank hält den Leitzins bei {zins} %, die Inflation liegt bei {infl} %, das Wachstum bei {gdp} %|Inflation {infl} %, Arbeitslosigkeit {alq} %, Leitzins {zins} %][?szen:, Szenario „{szen}“]',
    // „unauffällig“ nur ohne schrumpfende Wirtschaft
    { if: '!gdpMinus', t: '[die Konjunktur ist im Rahmen|keine Warnzeichen in der Konjunktur|die Wirtschaft ist unauffällig][: |, ][Inflation {infl} %, Wachstum {gdp} %|Wachstum {gdp} %, Arbeitslosigkeit {alq} %|Leitzins {zins} %, Inflation {infl} %]' },
    { if: 'gdpMinus', t: '[die Wirtschaft schrumpft leicht|das Wachstum ist knapp im Minus] ({gdp} %), die Warnschwelle ist aber nicht erreicht; Inflation {infl} %, Leitzins {zins} %' },
  ],
  s_server: [
    // „läuft ruhig“ nur bei schnellem Takt; ab 150 ms nüchtern mit Blick auf die Grenze
    { if: '!taktLangsam', t: ['[der Server läuft ruhig|der Server ist entspannt|kein technisches Problem|die Technik ist unauffällig] ([Takt {tickMs} ms, {mem} MB|{tickMs} ms je Takt, {mem} MB Speicher|Spieltakt {tickMs} ms, Speicher {mem} MB])',
      '[Spieltakt im Mittel {tickMs} ms|{tickMs} ms je Spieltakt], [Speicher {mem} MB|{mem} MB belegt][ – alles im Rahmen| – kein Grund zur Sorge|, ohne Fehler im Takt]'] },
    { if: 'taktLangsam', t: ['[Spieltakt im Mittel {tickMs} ms|{tickMs} ms je Spieltakt] – noch unter der Grenze von {grenze.ms} ms, aber im Auge behalten; [Speicher {mem} MB|{mem} MB belegt]'] },
  ],
  s_server_kurz: ['[die übrigen Dienste sind unauffällig|sonst keine Auffälligkeiten im Betrieb|der Rest des Betriebs läuft]'],
  s_ki: [
    { if: '!llmConf', t: [
      '[kein Sprachmodell eingerichtet|ohne Sprachmodell|ein Sprachmodell ist nicht eingerichtet] – [alle Texte kommen aus der Offline-Textmaschine|Texte entstehen offline aus Bausteinen|die Offline-Textmaschine schreibt alle Texte][?hatOff: ({offN} Texte bisher[?offFail:, {offFail|stueck:Fehlschlag:Fehlschläge:ein} mit Notvorlage])]',
      '[die Offline-Textmaschine|die Textmaschine ohne Modell] [schreibt alle Texte|übernimmt alle Texte|liefert die Texte][?hatOff:, bisher {offN}][?offFail: bei {offFail|stueck:Fehlschlag:Fehlschlägen:einem}], [ein Sprachmodell ist nicht eingerichtet|ein Modell ist nicht angebunden]',
    ] },
    { if: 'llmConf', t: [
      '[das Sprachmodell antwortet|das Sprachmodell ist erreichbar|die KI läuft] ({llmOk} Modelltexte, {llmFb} Vorlagen)[?hatOff:, die Offline-Textmaschine hat {offN} Texte beigesteuert]',
      '[Modelltexte: {llmOk}, Vorlagen: {llmFb}|{llmOk} Texte vom Modell, {llmFb} aus Vorlagen] – [die Sicherung ist nicht ausgelöst|das Sprachmodell arbeitet normal|keine Störung beim Sprachmodell]',
    ] },
  ],
  s_feeds: [
    '{feedsN} {feedsN|num:Nachrichten-Feed liefert:Nachrichten-Feeds liefern} [regelmäßig|ohne Ausfall|zuverlässig][?feedsStale:, {feedsStale} davon seit einem Tag ohne neue Meldung]',
    '[Feeds:|bei den Feeds:|Nachrichtenquellen:] {feedsN} aktiv[, keine Ausfälle|, ohne Störung][?feedsStale:, {feedsStale} ohne frische Meldung seit gestern]',
  ],
  s_eink: [
    '{einkN} {einkN|num:Infomonitor:Infomonitore} [angemeldet|in Betrieb|eingerichtet], [?einkAktiv:{einkAktiv} davon in 24 Stunden [abgerufen|aktiv]][?!einkAktiv:in den letzten 24 Stunden hat keiner abgerufen][?akku:, Akku reicht im Mittel noch {akku} Tage][?einkGesperrt:, {einkGesperrt} gesperrt]',
    '[Infomonitore:|bei den Infomonitoren:] {einkAktiv} von {einkN} [haben in 24 Stunden abgerufen|waren in 24 Stunden aktiv][?akku: – Akkuprognose im Mittel {akku} Tage]',
  ],
  s_fehler: [
    '[im Browser|in den Browsern der Spieler] [?clientErr:[traten in 24 Stunden {clientErr|stueck:Fehlerart:Fehlerarten:eine} auf|{clientErr|num:wurde:wurden} in 24 Stunden {clientErr|stueck:Fehlerart:Fehlerarten:eine} gemeldet]][?!clientErr:[traten in 24 Stunden keine Fehler auf|wurden in 24 Stunden keine Fehler gemeldet]][?http5:, dazu {http5} Serverfehler in der Saison]',
    '[?clientErr:{clientErr|stueck:Browserfehler:Browserfehler}][?!clientErr:keine Browserfehler] [seit gestern|in 24 Stunden][?http5: und {http5} Serverantworten mit Fehlercode in der Saison][, nichts Dramatisches|, im üblichen Rahmen|]',
  ],
};

// ====================================================================== Durchsagen
/** Daten: {kind: wartung|saison|markt|neuerung|frei, note, season, ende (Datum als Text), idx, idxCh, top, topCh, low, lowCh} */
const DRAFT_RULES = {
  text: ['<d_{k}>'],
  danke: ['danke für eure Geduld', 'danke fürs Verständnis', 'wir beeilen uns', 'bis gleich', 'gleich geht es weiter', 'danke, dass ihr mitspielt'],
  ordern: ['bitte in dieser Zeit keine Orders aufgeben', 'neue Orders bitte erst danach', 'plant eure Orders bitte davor oder danach', 'offene Orders gelten weiter, neue bitte erst danach', 'gebt in der Pause bitte keine Orders auf'],
  d_wartung: [
    { if: 'note', t: [
      '[Kurze Wartungspause|Wartung angekündigt|Gleich kurze Pause|Hinweis zur Wartung|Achtung, Wartung|Wartungsfenster|Technik-Hinweis]: {note} – <ordern>[, <danke>|][!|.]',
      '{note}: [Das Spiel ist dann kurz nicht erreichbar|Der Server macht kurz Pause|Für ein paar Minuten ist Wiborien offline|Wiborien ist dann kurz nicht erreichbar|Die Börse ist dann kurz offline] – <ordern>[, <danke>|][!|.]',
      '[Wartungshinweis der Spielleitung|Kurz zur Technik|Bitte vormerken|Kleine Pause angekündigt]: {note}. [Danach geht es wie gewohnt weiter|Eure Depots bleiben unverändert|Alles bleibt, wie es ist|Kurse und Depots bleiben erhalten], <ordern>[ – <danke>|][!|.]',
    ] },
    { if: '!note', t: [
      '[Kurze Wartungspause|Gleich kurze Pause|Wartung angekündigt|Hinweis zur Wartung|Achtung, Wartung|Wartungsfenster]: [Der Server wird gleich für wenige Minuten neu gestartet|Der Server startet in Kürze neu|Für ein paar Minuten ist das Spiel nicht erreichbar|Wiborien macht gleich kurz Pause|Die Börse ist gleich für einige Minuten offline] – <ordern>[, <danke>|][!|.]',
    ] },
  ],
  saison_vorn: ['Endspurt in Wiborien', 'Die letzten Handelstage laufen', 'Countdown zum Saisonende', 'Achtung, Saisonende', 'Letzte Chance auf der Rangliste', 'Noch einmal alles geben', 'Bald ist Kassensturz', 'Die Zielgerade ist erreicht'],
  saison_nach: ['danach gibt es für alle einen persönlichen Rückblick und frisches Startkapital', 'danach bekommt jeder einen Rückblick und frisches Startkapital', 'anschließend gibt es Rückblick, Ehrungen und frisches Startkapital', 'danach starten alle neu mit frischem Kapital und einem Rückblick auf die Saison', 'jeder bekommt danach einen Rückblick auf seine Saison, dann geht es mit frischem Kapital weiter'],
  saison_gruss: ['viel Erfolg auf den letzten Metern', 'holt noch raus, was geht', 'viel Glück im Endspurt', 'nutzt die letzten Handelstage', 'wir sehen uns in der Rangliste', 'macht das Beste draus'],
  d_saison: [
    '<saison_vorn>[?note: ({note})][:|;] Saison {season} endet [?ende:am {ende}][?!ende:bald] – <saison_nach>[, <saison_gruss>!|!|.]',
    '<saison_vorn>[?note: ({note})]: Saison {season} endet [?ende:am {ende}][?!ende:bald], <saison_nach> – <saison_gruss>!',
  ],
  markt_kopf: ['Marktlage', 'Kurz zur Marktlage', 'Blick auf den Markt', 'Der Markt heute', 'Was den Markt bewegt', 'Marktbericht der Spielleitung'],
  markt_idx: ['der {ix} steht bei {idx} Punkten ({idxCh})', 'der {ix} notiert bei {idx} Punkten, {idxCh}', 'Leitindex {ix} bei {idx} Punkten, {idxCh}', 'der {ix} kommt auf {idx} Punkte ({idxCh})'],
  markt_spiel: ['alles nur im Spiel, keine echte Anlageberatung', 'wie immer nur im Spiel und keine echte Anlageberatung', 'gilt nur im Spiel, keine echte Anlageberatung', 'nur im Spiel, keine echte Anlageberatung', 'alles nur im Spiel und ausdrücklich keine Anlageberatung'],
  d_markt: [
    { if: 'beide', t: [
      '<markt_kopf>: <markt_idx>[, gefragt ist|; vorne liegt|, am stärksten zeigt sich|; gesucht ist] {top} ({topCh})[, unter Druck steht|, hinten liegt|, schwächer ist|, Federn lässt] {low} ({lowCh})[?note:; {note}] – <markt_spiel>.',
      '<markt_kopf>: [{top} führt mit {topCh}|vorne {top} mit {topCh}|{top} legt {topCh} zu], [{low} verliert {lowCh}|hinten {low} mit {lowCh}|{low} gibt {lowCh} nach] – <markt_idx>[?note:; {note}]; <markt_spiel>.',
    ] },
    { if: '!beide', t: [
      '<markt_kopf>: [?idx:<markt_idx>][?!idx:der {ix} steht heute im Blick][?top:, gefragt ist {top} ({topCh})][?low:, unter Druck steht {low} ({lowCh})][?note:; {note}] – <markt_spiel>.',
    ] },
  ],
  neu_kopf: ['Neu im Spiel', 'Frisch eingebaut', 'Neu in Wiborien', 'Gerade erschienen', 'Es gibt etwas Neues', 'Kleine Neuerung', 'Neuigkeit von der Spielleitung'],
  neu_spass: ['viel Spaß beim Ausprobieren', 'probiert es gleich aus', 'schaut es euch an', 'wir sind gespannt, wie es euch gefällt', 'viel Freude damit'],
  neu_rueck: ['Rückmeldungen gern über den Fehlerbericht', 'Lob und Kritik gern über den Fehlerbericht', 'was hakt, bitte über den Fehlerbericht melden', 'Ideen gern über den Fehlerbericht', 'sagt uns über den Fehlerbericht, wie es euch gefällt'],
  d_neuerung: [
    { if: 'note', t: ['<neu_kopf>: {note} – <neu_spass>[; <neu_rueck>|, <neu_rueck>|][!|.]', '<neu_kopf>: {note}; <neu_rueck> – <neu_spass>!'] },
    { if: '!note', t: ['<neu_kopf>: [Eine kleine Verbesserung ist da|Eine frische Verbesserung ist online|Ein paar Feinheiten sind neu] – <neu_spass>[; <neu_rueck>|, <neu_rueck>][!|.]'] },
  ],
  frei_kopf: ['Hinweis der Spielleitung', 'Von der Spielleitung', 'Kurz notiert', 'Durchsage der Spielleitung', 'Liebe Spielerinnen und Spieler, eine kurze Nachricht', 'Hallo zusammen, kurz zur Info', 'Bitte beachten'],
  frei_gruss: ['danke, dass ihr dabei seid', 'viel Erfolg beim Handeln', 'eure Spielleitung', 'gute Geschäfte in Wiborien', 'viel Spaß weiterhin'],
  d_frei: [
    { if: 'note', t: ['<frei_kopf>: {note}[ – <frei_gruss>| – <frei_gruss>|][!|.]'] },
    { if: '!note', t: ['<frei_kopf>: [Danke, dass ihr dabei seid|Schön, dass ihr mitspielt|Toll, wie viel in Wiborien gehandelt wird] – [viel Erfolg beim Handeln in Wiborien|gute Geschäfte in Wiborien|weiter so|bis bald an der Börse][!|.]'] },
  ],
};

const NOTES = ['Neustart um 20 Uhr', 'Der Server wird um 22 Uhr für zehn Minuten neu gestartet', 'Die Börsenzeitung zeigt jetzt Firmenporträts', 'Ab morgen gibt es Wochenendhandel', 'Das Turnier startet am Montag',
  'Die Rangliste wird heute Abend neu berechnet', 'Neue Seite für die Unternehmerliga', 'Infomonitore zeigen jetzt die Termine', 'Um 18 Uhr gibt es eine kurze Pause', 'Die Hauptversammlungen finden jetzt am Abend statt',
  'Fehler bei der Dividende behoben', 'Neue Rivalen sind im Markt', 'Kalender-Abo jetzt für alle', 'Bitte meldet Fehler im Orderbuch', 'Die Saison wird um zwei Tage verlängert'];

/** Erste Stelle im Absatz: dieselben Teilsätze, aber groß beginnend (S_name aus s_name) */
function capAlt(t) {
  if (typeof t !== 'string') return t;
  if (t.startsWith('[') && !t.startsWith('[?')) {
    let depth = 0, out = '', up = true;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === '{') { const j = t.indexOf('}', i); out += t.slice(i, j + 1); i = j; up = false; continue; }
      if (c === '[') depth++;
      else if (c === ']') { depth--; if (depth === 0) return out + t.slice(i); }
      else if (c === '|' && depth === 1) up = true;
      else if (up && /\p{L}/u.test(c)) { out += c.toUpperCase(); up = false; continue; }
      else if (up && /[{<\d]/.test(c)) up = false;
      out += c;
    }
    return out;
  }
  const i = t.search(/\S/);
  return /\p{Ll}/u.test(t[i] ?? '') ? t.slice(0, i) + t[i].toUpperCase() + t.slice(i + 1) : t;
}
SUMMARY_RULES.lage_kern = SUMMARY_RULES.lage_kern.map((a) => ({ ...a, t: a.t.map(capAlt) }));
for (const [k, alts] of Object.entries(SUMMARY_RULES)) {
  if (!k.startsWith('s_')) continue;
  SUMMARY_RULES[`S_${k.slice(2)}`] = alts.map((a) => (typeof a === 'string' ? capAlt(a) : { ...a, t: Array.isArray(a.t) ? a.t.map(capAlt) : capAlt(a.t) }));
}

export const LEITSTAND = {
  // ==================================================================== Tageszusammenfassung für den Admin
  /**
   * Daten: Kennzahlen aus opsdesk.collectFacts (players, market, macro, bots, bugs, cases, tech mit llm und offline,
   * trade, feeds, eink, errors) und dazu warn (Bereiche mit Warnung, wichtigste zuerst) und alarm (Bereiche mit Alarm).
   */
  opsSummary: {
    label: 'Leitstand: Tageszusammenfassung', len: [120, 2600],
    check: { facts, forbid: [/\bhttps?:/i] },
    vars: (d) => summaryVars(d),
    rules: SUMMARY_RULES,
    beispiel(i) {
      const d = dice(i, 'ops');
      const humans = d.int(0, 60), active = humans ? d.int(0, humans) : 0;
      const ch = d.int(-60, 60) / 10;
      const st = [...new Map(Array.from({ length: 6 }, () => ({ name: firmName(d).replace(/ (AG|SE)$/, ''), change: d.int(-90, 90) / 10 })).map((s) => [s.name, s])).values()].sort((a, b) => b.change - a.change);
      const sus = d.r() < 0.3 ? Array.from({ length: d.int(1, 3) }, () => ({ name: spielerName(d), score: d.int(60, 99) })).sort((a, b) => b.score - a.score) : [];
      const f = {
        at: Date.UTC(2026, 2, 1 + (i % 28), 18), day: d.int(1, 60), season: d.int(1, 9), phase: d.one(['closed', 'continuous', 'preopen']), scenario: d.one(['Normal', 'Normal', 'Ölkrise', 'Bauboom', 'Zinswende']),
        players: { humans, rivals: d.int(0, 12), online: Math.min(active, d.int(0, 15)), active24: active, new24: d.int(0, 4), banned: d.int(0, 2) },
        market: { index: d.r() < 0.92 ? { value: d.int(6000, 14000), change: ch } : null, gainers: st.filter((s) => s.change > 0).slice(0, 3), losers: st.filter((s) => s.change < 0).reverse().slice(0, 3), listed: d.int(20, 40) },
        macro: d.r() < 0.9 ? { rate: d.int(0, 80) / 10, inflation: d.int(0, 75) / 10, gdp: d.int(-15, 40) / 10, unemployment: d.int(30, 100) / 10 } : {},
        bots: { suspects: sus, suspectCount: sus.length, notable: d.r() < 0.3 ? d.int(1, 4) : 0 },
        bugs: { open: d.int(0, 6), new24: d.r() < 0.3 ? d.int(1, 2) : 0, kinds: d.some(['Fehler', 'Idee', 'Darstellung', 'Frage'], d.int(0, 2)) },
        cases: { day: d.r() < 0.5 ? (d.r() < 0.2 ? d.int(5, 9) : d.int(0, 4)) : 0, fines: d.r() < 0.5 ? d.int(0, 40) * 250 : 0 },
        tech: { tickMs: (d.r() < 0.1 ? d.int(2510, 4000) : d.int(20, 2400)) / 10, tickErrors: d.r() < 0.07 ? d.int(1, 9) : 0, memoryMb: d.r() < 0.08 ? d.int(451, 600) : d.int(90, 440),
          llm: { configured: d.r() < 0.5, breakerOpen: d.r() < 0.1, ok: d.int(0, 300), fallback: d.int(0, 80) }, offline: { n: d.int(0, 900), fail: d.int(0, 3) } },
        trade: humans && d.r() < 0.9 ? { fills: d.int(0, 400), volPlayers: d.int(0, 4e6), volTotal: d.int(4e6, 9e7) } : null,
        feeds: d.r() < 0.8 ? { n: d.int(2, 12), failing: d.r() < 0.2 ? d.int(1, 2) : 0, stale: d.int(0, 2) } : null,
        eink: d.r() < 0.5 ? { devices: d.int(1, 9), active24: d.int(0, 1), blocked: d.r() < 0.1 ? 1 : 0, akkuTage: d.r() < 0.7 ? d.int(5, 90) : null } : null,
        errors: d.r() < 0.7 ? { client24: d.r() < 0.15 ? d.int(10, 30) : d.int(0, 9), http5xx: d.int(0, 20) } : null,
      };
      if (f.eink) f.eink.active24 = Math.min(f.eink.devices, d.int(0, f.eink.devices));
      // Warnungen wie in opsdesk.summaryPoints (vereinfacht)
      const w = [];
      if (f.tech.tickErrors) w.push('takt');
      if (f.tech.tickMs > 250) w.push('last');
      if (f.tech.memoryMb > 450) w.push('speicher');
      if (f.tech.llm.configured && f.tech.llm.breakerOpen) w.push('ki');
      if (sus.length) w.push('bots');
      if (f.bugs.open && f.bugs.new24) w.push('bugs');
      if (f.cases.day >= 5) w.push('aufsicht');
      if (f.market.index && Math.abs(ch) >= 3) w.push('markt');
      const mc = f.macro;
      if (Number.isFinite(mc.inflation) && (mc.inflation > 6 || mc.unemployment > 9 || mc.gdp < -1)) w.push('wirtschaft');
      if (f.errors && f.errors.client24 >= 10) w.push('fehler');
      if (f.feeds?.failing) w.push('feeds');
      if (f.eink?.blocked) w.push('eink');
      return { ...f, warn: w, alarm: f.tech.tickErrors ? ['takt'] : [] };
    },
  },

  // ==================================================================== Durchsage der Spielleitung (Entwurf)
  opsDraft: {
    label: 'Leitstand: Ankündigungsentwurf', len: [30, 300],
    check: { facts, forbid: [/\bhttps?:/i] },
    vars: (d) => ({ k: ['wartung', 'saison', 'markt', 'neuerung', 'frei'].includes(d.kind) ? d.kind : 'frei', note: String(d.note ?? '').trim().replace(/[.!?\s]+$/, ''), ende: d.ende ?? '', idx: d.idx ?? '', beide: !!(d.top && d.low), ix: INDEX }),
    rules: DRAFT_RULES,
    beispiel(i) {
      const d = dice(i, 'draft');
      const kind = d.one(['wartung', 'saison', 'markt', 'neuerung', 'frei']);
      const sg = (x) => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x))} %`;
      const has = d.r() < 0.9;
      const top = firmName(d).replace(/ (AG|SE)$/, '');
      let low = firmName(d).replace(/ (AG|SE)$/, '');
      while (low === top) low = firmName(d).replace(/ (AG|SE)$/, '');
      return { kind, note: d.r() < 0.75 ? d.one(NOTES) : '', season: d.int(1, 9), ende: d.r() < 0.8 ? `${d.int(1, 28)}. ${d.one(['März', 'April', 'Mai', 'Juni', 'Oktober'])}` : '',
        idx: has ? de(d.int(6000, 14000), 0) : '', idxCh: sg(d.int(-40, 40) / 10), top: has ? top : '', topCh: sg(d.int(1, 90) / 10), low: has ? low : '', lowCh: sg(-d.int(1, 90) / 10) };
    },
  },
};
