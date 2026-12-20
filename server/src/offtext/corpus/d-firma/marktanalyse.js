// Gebiet D – Marktanalyse für die Spielleitung (marketwhy.js, Karte „Marktanalyse“ im Leitstand): kurze Einschätzung,
// warum sich der Markt heute bewegt – Ampel, Hauptgrund, stärkste Indexbeiträge und eine vorsichtige Vermutung.
// Alle Zahlen und die Ampel entscheiden die Regeln in marketwhy.js; hier wird nur formuliert. Kontonamen kommen nie vor
// (Konzentration nur als Anteil und Wert).
import { dice, firmName } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';

const MINUS = '−';
const de = (x, d = 1) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const sg = (x, d = 1, u = ' %') => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), d)}${u}`;
const J = (x) => JSON.stringify(x);
/** wörtlich zitierte Texte der Marktdaten (Meldungstitel, Ursache eines Einzelwerts, Szenario) – für check.zitat */
export const zitateMarkt = (d) => [d?.grundMeldung, d?.wert?.ursache, d?.szenario];

/** Hauptgrund als Nominalgruppe (nom, dat) und Numerus, aus Gruppe, Szenario und Meldung */
export function grundFormen(gruppe, szenario = '', meldung = '') {
  const G = {
    szenario: szenario ? { nom: `das Szenario „${szenario}“`, dat: `dem Szenario „${szenario}“` } : { nom: 'das Szenario-Drehbuch', dat: 'dem Szenario-Drehbuch' },
    zentralbank: { nom: 'der Zinsentscheid der Zentralbank', dat: 'dem Zinsentscheid der Zentralbank', akk: 'den Zinsentscheid der Zentralbank' },
    konjunktur: { nom: 'neue Konjunkturdaten', dat: 'neuen Konjunkturdaten', pl: true },
    politik: { nom: 'die Politik', dat: 'der Politik' },
    nachrichten: meldung ? { nom: `die Meldung „${meldung}“`, dat: `der Meldung „${meldung}“` } : { nom: 'aktuelle Meldungen', dat: 'aktuellen Meldungen', pl: true },
    unternehmen: { nom: 'Quartalszahlen und Firmenmeldungen', dat: 'Quartalszahlen und Firmenmeldungen', pl: true },
    rohstoffe: { nom: 'die Rohstoffpreise', dat: 'den Rohstoffpreisen', pl: true },
    sonstige: { nom: 'sonstige Ereignisse', dat: 'sonstigen Ereignissen', pl: true },
  };
  const f = G[gruppe] ?? null;
  return f ? { nom: f.nom, dat: f.dat, akk: f.akk ?? f.nom, pl: !!f.pl } : null;
}

const PHASE = { continuous: 'im laufenden Handel', closing: 'in der Schlussauktion', closed: 'zum Handelsschluss', opening: 'zur Eröffnung', preopen: 'vor der Eröffnung' };

/** Gemeinsame Variablen für Admin- und Spielertext (auch c-spieler/marktwarum.js) */
export function marktVars(d) {
  const w = d.werte ?? [];
  const g = grundFormen(d.grundGruppe, d.szenario, d.grundMeldung);
  const v = {
    ix: 'WIBO-10', A_gruen: d.ampel === 'gruen', A_gelb: d.ampel === 'gelb', A_rot: d.ampel === 'rot',
    w0: w[0] ?? null, w1: w[1] ?? null, w2: w[2] ?? null, zwei: w.length >= 2, drei: w.length >= 3,
    g, hatGrund: !!g, gpl: !!g?.pl, r0: d.rot?.[0] ?? null, r1: d.rot?.[1] ?? null, zweiRot: (d.rot ?? []).length >= 2,
    wert: d.wert ?? null, szen: !!d.szenario, hatKonz: (d.konz ?? 0) > 0, phaseTxt: PHASE[d.phase] ?? '',
    viel: (d.erklaertWert ?? 0) >= 75, wenig: (d.erklaertWert ?? 0) < 25, flach: !d.auf && !d.ab,
    hoch: d.auf, runter: d.ab, gross: !!d.gross, handelGleich: !!d.handelGleich, grundGleich: !!d.grundGleich,
  };
  const dat = (x) => String(x ?? '').replace(/Prozentpunkte$/, 'Prozentpunkten');
  for (const k of ['w0', 'w1', 'w2']) if (v[k]) v[k] = { ...v[k], ppd: dat(v[k].pp) };
  v.grundPpd = dat(d.grundPp); v.handelPpd = dat(d.handelPp);
  // Muster, die einen Anlass nennen, brauchen einen Hauptgrund; sonst Orderfluss
  const hyp = d.hyp ?? 'orderfluss';
  v[`H_${!g && !['szenario', 'unternehmen', 'zentralbank', 'einzelwert', 'seitwaerts', 'ohneEreignis', 'marktschwung', 'branche'].includes(hyp) ? 'orderfluss' : hyp}`] = true;
  v.grundWirkt = v.hatGrund && !!d.grundPp;
  // Faktormodell (aus den Kursen geschätzt): Marktschwung, Branche; Phase aus der Tagesreihe des Leitindex
  v.mkt = !!d.marktPp; v.br = !!(d.branchePp && d.brancheName); v.unruhig = !!d.unruhig; v.ruhigePhase = !!d.ruhigePhase;
  if (v.H_branche && !v.br) { v.H_branche = false; v.H_orderfluss = true; }
  if (v.H_marktschwung && !v.mkt) { v.H_marktschwung = false; v.H_orderfluss = true; }
  return v;
}

const RULES = {
  text: [
    '<lage> <grund> <hyp>[?unruhig: <phase>][?hatKonz: <konz>]',
    '<lage> <grund> <hyp>[?hatKonz: <konz>][?unruhig: <phase>]',
    { if: '!A_rot', t: ['<lage_kurz> <grund_lang> <hyp>[?hatKonz: <konz>]'] },
  ],
  // unruhige Phase: Tagesbewegungen der letzten zwei Wochen deutlich größer als im Schnitt der letzten Monate
  phase: [
    '[Einordnung|Zur Einordnung|Hintergrund]: Die letzten zwei Wochen waren deutlich unruhiger als der Schnitt[?w0:, auch {w0.name} schwankt entsprechend stärker][?!w0: im {ix}].',
    '[Der Markt ist seit Tagen unruhig|Die Schwankungen im {ix} sind seit Tagen erhöht|Es ist eine unruhige Phase][?w0:, Ausschläge wie bei {w0.name} sind dann häufiger][?!w0:, größere Ausschläge sind dann normal].',
  ],
  // ------------------------------------------------------------------ Ampel und Indexbewegung
  bewegung: [
    { if: 'hoch', t: ['[steigt|klettert] um {idxAbs}', 'legt um {idxAbs} zu', '[gewinnt|schafft] {idxAbs}', 'liegt mit {idxCh} im Plus', 'steht {idxAbs} höher', 'zieht um {idxAbs} an'] },
    { if: 'runter', t: ['[fällt|sinkt|rutscht] um {idxAbs}', '[verliert|büßt] {idxAbs}[ ein|]', 'liegt mit {idxCh} im Minus', 'steht {idxAbs} tiefer', 'gibt um {idxAbs} nach'] },
    { if: 'flach', t: ['tritt auf der Stelle', 'bewegt sich kaum', 'kommt nicht vom Fleck'] },
  ],
  stand: ['auf {idx} Punkte', 'bei {idx} Punkten', '({idx} Punkte)', 'und hält {idx} Punkte', '– Stand {idx} Punkte'],
  ampelkopf: [
    { if: 'A_gruen & gross', t: ['Ampel grün', 'Grüne Ampel', 'Erklärbare Bewegung', 'Grün trotz großer Bewegung', 'Kein Grund zur Sorge'] },
    { if: 'A_gruen & !gross', t: ['Ampel grün', 'Ruhiger Markt', 'Grün und ruhig', 'Nichts Auffälliges', 'Unaufgeregter Handel'] },
    { if: 'A_gelb', t: ['Ampel gelb', 'Gelbe Ampel', 'Achtung, schwer erklärbar', 'Nur teilweise erklärt', 'Gelb: Lücke in der Erklärung'] },
    { if: 'A_rot', t: ['Ampel rot', 'Rote Ampel', 'Alarm in der Marktanalyse', 'Rot: Bewegung ohne Ereignis', 'Verdachtsfall'] },
  ],
  lage: [
    { if: '!A_rot & w0', t: [
      '<ampelkopf>: Der {ix} <bewegung>[ und steht bei {idx} Punkten|], [den größten Beitrag liefert|am stärksten zieht|vorne im Index steht|das meiste Gewicht bringt] {w0.name} mit {w0.ppd}.',
      '<ampelkopf> {phaseTxt}: Der {ix} <bewegung>, [allen voran|angeführt von|getragen von|vor allem wegen] {w0.name} ({w0.ch}, {w0.pp} im Index).',
      '{w0.name} [prägt den Tag|gibt den Ton an|bewegt den Index am stärksten] ({w0.pp}), der {ix} <bewegung>; <ampel_satz>.',
      '[Mit {idxCh}|Bei {idxCh}] [schließt|steht|liegt] der {ix} {phaseTxt} [bei {idx} Punkten|auf {idx} Zählern], [den Ausschlag gibt|am meisten bewegt ihn|vorne liegt] {w0.name} ({w0.pp}) – <ampel_satz>.',
      '[Marktanalyse|Lagebild Markt|Zur Marktlage] {phaseTxt}: {w0.name} ({w0.ch}) [führt|prägt|treibt] den {ix}, und der Index <bewegung>; <ampel_satz>.',
      '[Die Ampel steht auf|Die Marktanalyse zeigt|Leitstand-Ampel:] [?A_gruen:Grün][?A_gelb:Gelb]. Der {ix} <bewegung>[ auf {idx} Punkte|], und {w0.name} [steuert {w0.pp} bei|hat den größten Anteil ({w0.pp})].',
    ] },
    { if: 'A_rot & r0', t: [
      '<ampelkopf>: {r0.name} [bewegt sich um|springt um|macht einen Satz um|kommt auf] {r0.ch}, [ohne dass ein Ereignis erfasst ist|obwohl keine Meldung und keine Zahlen vorliegen|ganz ohne erfasste Ursache][?zweiRot:; auch {r1.name} ({r1.ch}) hat keinen Anlass].',
      '{r0.name} [mit|bei] {r0.ch} [ohne jedes erfasste Ereignis|ohne Meldung, Zahlen oder Szenario-Schritt] – das bringt die rote Ampel im Leitstand[?zweiRot:, dazu {r1.name} mit {r1.ch}].',
      '[Auffällig|Verdächtig|Nicht erklärbar] ist {r0.name} mit {r0.ch}[ an einem Tag|], [und keine einzige Ursache ist erfasst|ohne erfasstes Ereignis][?zweiRot:; dasselbe gilt für {r1.name} ({r1.ch})].',
      '[Rote Ampel wegen|Die Ampel springt auf Rot wegen|Rot leuchtet wegen] {r0.name} ({r0.ch}), [aber kein Ereignis steht in den Kursursachen|aber nichts steht in den Kursursachen|und die Kursursachen sind leer][?zweiRot:; {r1.name} ({r1.ch}) ebenso].',
    ] },
  ],
  lage_kurz: [
    { if: 'w0', t: [
      '<ampelkopf>: {ix} {idxCh}, {w0.name} [mit {w0.ppd} vorn|liefert {w0.pp}|bringt {w0.pp}].',
      '{w0.name} ({w0.pp}) [bewegt den {ix} am stärksten|steht vorne im {ix}|prägt den {ix}], der Index <bewegung> – <ampel_satz>.',
      '[Heute|Zum Tag] {idxCh} im {ix}[ {phaseTxt}|], [am stärksten wirkt|vorne liegt|tonangebend ist] {w0.name} ({w0.pp}); <ampel_satz>.',
    ] },
    { if: '!w0', t: ['<ampelkopf>: Der {ix} <bewegung> und steht bei {idx} Punkten.'] },
  ],
  ampel_satz: [
    { if: 'A_gruen & gross', t: ['die Ampel bleibt grün, weil {erklaert} durch Ereignisse erklärt sind', 'zu {erklaert} erklärt, also grün', 'erklärt sind {erklaert}, also grün', 'Ereignisse decken {erklaert} der Bewegung, daher grün'] },
    { if: 'A_gruen & !gross', t: ['ein ruhiger Tag mit grüner Ampel', 'grün, die Bewegung bleibt klein', 'kein Anlass zur Sorge, die Ampel ist grün', 'grün bei kleiner Bewegung'] },
    { if: 'A_gelb', t: ['gelb, denn nur {erklaert} sind durch Ereignisse erklärt', 'nur {erklaert} erklärt, daher gelb', 'die Ampel steht auf Gelb, erklärt sind nur {erklaert}', 'gelb, weil Ereignisse nur {erklaert} decken'] },
  ],
  // ------------------------------------------------------------------ Hauptgrund
  grund: [
    { if: 'grundWirkt & !A_rot', t: [
      '[Den größten Anteil hat|Am meisten trägt|Hauptgrund ist|Wichtigster Treiber ist] {g.nom} mit {grundPpd}[?zwei:; danach folgt {w1.name} ({w1.pp})][?!zwei: im Index].',
      '{g.nom|cap} [{g|num:bringt:bringen}|{g|num:liefert:liefern}|{g|num:trägt:tragen}] {grundPp} [zur Indexbewegung bei|zum Index bei|zur Bewegung bei][?zwei:, unter den Einzelwerten folgt {w1.name} mit {w1.ppd}].',
      '[Laut den Kursursachen|In den Kursursachen|Nach den Kursursachen] {g|num:steht:stehen} {g.nom} [vorn|an erster Stelle|ganz oben] ({grundPp})[?zwei:, als zweiter Einzelwert zählt {w1.name} ({w1.pp})].',
      '{grundPp} [gehen auf {g.akk} zurück|entfallen auf {g.akk}|stammen aus {g.dat}][?zwei:; {w1.name} ({w1.ch}) [ergänzt|folgt mit] {w1.pp}][?!zwei:, der Rest ist Handel].',
    ] },
    { if: '!grundWirkt & !A_rot', t: [
      '[Erfasste Ereignisse gibt es kaum|Die Kursursachen sind fast leer|Meldungen und Zahlen spielen kaum eine Rolle][?zwei:; hinter {w0.name} folgt {w1.name} ({w1.pp})][?!zwei:; Handel und Orderfluss tragen {handelPp}].',
      '[Ohne nennenswerte Ereignisse|Fast ohne erfasste Ursache|Mangels Meldungen] [entfallen|bleiben] {handelPp} auf Handel und Orderfluss[?zwei:, {w1.name} steuert {w1.pp} bei][?!zwei: und damit fast alles].',
    ] },
    { if: 'A_rot', t: [
      '[Der {ix} selbst|Der Leitindex|Im Index] <bewegung>[ <stand>|][?w0:, [stärkster Beitrag|größter Einfluss] {w0.name} ({w0.pp})].',
      '[Für den {ix}|Beim {ix}|Im Leitindex] [heißt das|bedeutet das|ergibt sich] {idxCh}[?w0:, [vorne|am stärksten|zuoberst] {w0.name} mit {w0.ppd}][?!w0: bei {idx} Punkten].',
    ] },
  ],
  grund_lang: [
    { if: 'grundWirkt', t: [
      '[Zu {erklaert} erklären die Kursursachen den Tag|Ereignisse erklären {erklaert} der Bewegung|Erklärt sind {erklaert}], [vor allem durch|in erster Linie durch|allen voran durch] {g.akk}[ ({grundPp})|] – [?drei:{w1.name} und {w2.name} folgen][?!drei:[?zwei:{w1.name} folgt][?!zwei:der Rest ist Handel]].',
      '{g.nom|cap} {g|num:erklärt:erklären} {grundPp} der Bewegung; [insgesamt|zusammen|alles in allem] [sind|bleiben] {erklaert} erklärt[?zwei:, {w1.name} ({w1.pp}) kommt dazu].',
    ] },
    { if: '!grundWirkt', t: [
      '[Nur {erklaert} sind erklärt|Erklärt ist nur {erklaert}|Gerade {erklaert} decken Ereignisse], den Rest von {handelPpd} [tragen Handel und Orderfluss|macht der Handel|liefern Orders ohne Anlass][?zwei:; {w1.name} folgt mit {w1.ppd}].',
    ] },
  ],
  // ------------------------------------------------------------------ Vermutung (nur aus den Fakten)
  vermutung: ['Wahrscheinlich', 'Vermutlich', 'Mutmaßlich', 'Offenbar', 'Allem Anschein nach'],
  vermutung_np: ['Wahrscheinlich', 'Vermutlich', 'Vieles spricht für', 'Naheliegend ist', 'Die Daten deuten auf', 'Mutmaßlich', 'Am ehesten passt'],
  hyp: [
    { if: 'H_ueberreaktion', t: [
      '<vermutung_np> eine Überreaktion auf {g.akk} – Handel und Orderfluss legen noch {handelPp} [obendrauf|nach|in dieselbe Richtung drauf][?w0:, [sichtbar|deutlich] bei {w0.name}].',
      '[Das Muster spricht für eine Überreaktion|Nach einer Überreaktion sieht es aus|Es wirkt wie eine Überreaktion]: {g.nom} {g|num:gibt:geben} den Anstoß ({grundPp}), der Handel verstärkt um {handelPp}[?w0:, [besonders|vor allem] bei {w0.name}].',
      '[Hier schaukelt sich etwas auf|Der Handel übertreibt wohl|Die Bewegung läuft dem Anlass davon]: Auf {grundPp} aus {g.dat} kommen {handelPp} aus dem Orderfluss[?w0: – am deutlichsten bei {w0.name}].',
    ] },
    { if: 'H_szenario', t: [
      '<vermutung> wirkt das Szenario[?szen: „{szenario}“] wie geplant[?w0:; {w0.name} [reagiert am stärksten|zeigt das am deutlichsten|ist der sichtbarste Fall]].',
      '[Das passt zum Drehbuch|So ist das Drehbuch angelegt|Das Szenario greift][?szen: („{szenario}“)][?w0:, und {w0.name} [zeigt es am deutlichsten|zieht am stärksten mit]] – [kein Eingriff nötig|nichts zu tun|kein Handlungsbedarf].',
    ] },
    { if: 'H_zentralbank', t: [
      '<vermutung> [verarbeitet der Markt den Zinsentscheid|wirkt der Zinsentscheid nach|preist der Markt den neuen Leitzins ein][?w0:, {w0.name} [reagiert am stärksten|zieht am deutlichsten mit]].',
      '[Der Zinsentscheid erklärt den Tag|Die Zentralbank setzt den Ton|Am Zinsentscheid hängt der Tag][?w0: – {w0.name} [reagiert am stärksten|folgt am deutlichsten]]; [eine normale Reaktion|ein erwartbares Bild|nichts Ungewöhnliches].',
    ] },
    { if: 'H_nachrichten | H_politik | H_konjunktur | H_rohstoffe | H_sonstige', t: [
      '<vermutung_np> eine [nachvollziehbare|gewöhnliche|plausible] Reaktion auf {g.akk}[?w0:, am deutlichsten bei {w0.name}].',
      '[Die Bewegung folgt dem Anlass|Der Markt reagiert auf den Anlass|Anlass und Reaktion passen zusammen][?w0: – {w0.name} [zeigt das am klarsten|reagiert am stärksten]]; [das wirkt plausibel|das ist erwartbar|nichts deutet auf einen Fehler].',
    ] },
    { if: 'H_unternehmen', t: [
      '<vermutung> [treiben|bewegen] Quartalszahlen und Firmenmeldungen den Tag[?w0:, allen voran bei {w0.name}].',
      '[Firmennachrichten bestimmen den Tag|Die Berichtssaison prägt den Markt|Zahlen der Firmen geben den Ton an][?w0: – {w0.name} [vorneweg|als stärkster Fall|am deutlichsten]]; [das ist plausibel|das passt zusammen|kein Fehler erkennbar].',
    ] },
    { if: 'H_orderfluss', t: [
      '<vermutung> [handeln große Orders oder Rivalen|drücken Orders ohne Anlass|treiben Orders ohne Meldung] den Markt[?w0:, besonders {w0.name}] – [ein Blick auf die Konten lohnt|die Handelsanteile unten zeigen, wer|die Konzentration unten hilft weiter].',
      '[Ohne Anlass bewegt sich hier vor allem der Orderfluss|Das ist vor allem Orderfluss|Der Handel allein trägt den Tag] ({handelPp})[?w0:, sichtbar bei {w0.name}]; [die Handelsanteile zeigen, wer dahintersteht|ein Blick auf die Konten lohnt|die Konzentration verrät mehr].',
    ] },
    { if: 'H_einzelwert', t: [
      '<vermutung> [hängt|liegt] die Indexbewegung [vor allem|fast ganz] an {w0.name} ({w0.pp}) – [der Rest des Index ist ruhig|die übrigen Werte bewegen wenig|breit ist die Bewegung nicht].',
      '[Mehr als die Hälfte der Bewegung kommt von|Über die Hälfte liefert|Den Großteil trägt] {w0.name} ({w0.pp}); [kein breiter Markttrend|eher ein Einzelfall|der übrige Index bewegt sich wenig].',
    ] },
    { if: 'H_gegenlaeufig', t: [
      '[Auffällig|Bemerkenswert|Eigenartig]: {g.nom} {g|num:zieht:ziehen} mit {grundPpd} in die Gegenrichtung, [doch der Handel überstimmt das|der Orderfluss setzt sich durch|die Orders laufen dagegen] ({handelPp})[?w0:, [am deutlichsten|sichtbar] bei {w0.name}][?!w0: im {ix}].',
      '<vermutung> [übertönt der Orderfluss|überstimmt der Handel|überlagert der Handel] {g.akk} im {ix}: {grundPp} [gegen|entgegen] {handelPp} aus dem Orderfluss[?w0:, sichtbar bei {w0.name}].',
    ] },
    { if: 'H_marktschwung', t: [
      '<vermutung> ein breiter Marktschwung ohne einzelne Meldung: {marktPp} entfallen auf den Gleichlauf aller Aktien[?w0:, {w0.name} zieht nach seinem Beta mit][?!w0: im {ix}].',
      '[Fast alle Aktien laufen in dieselbe Richtung|Der ganze Markt bewegt sich gemeinsam|Hier wirkt der Marktfaktor] ({marktPp} im {ix})[?w0:, auch {w0.name}]; [ein Ereignis steckt nicht dahinter|eine Meldung fehlt|das ist Stimmung, kein Anlass] – [im Modell vorgesehen, solange es nicht täglich passiert|kein Fehler, solange es selten bleibt|kein Eingriff nötig, solange es selten bleibt].',
    ] },
    { if: 'H_branche', t: [
      '<vermutung> bewegt sich die Branche {brancheName} geschlossen ({branchePp} im {ix}), ohne dass eine Meldung dahintersteht[?w0:; {w0.name} gehört zu den sichtbarsten Werten].',
      '[Auffällig ist der Gleichlauf in der Branche {brancheName}|Die Branche {brancheName} zieht geschlossen|Hier bewegt sich die Branche {brancheName} als Block] ({branchePp})[?w0:, sichtbar bei {w0.name}]; [ein Branchenfaktor ohne Anlass|Stimmung in der Branche, keine Meldung|das kommt aus dem Branchenfaktor des Kursmodells].',
    ] },
    { if: 'H_seitwaerts', t: [
      '<vermutung_np> ein [ganz normaler|unspektakulärer|gewöhnlicher] Handelstag[?w0:; selbst {w0.name} bewegt den {ix} nur um {w0.pp}][?!w0: im {ix}].',
      '[Ein Seitwärtstag im {ix}|Ruhe im {ix}|Kaum Bewegung im {ix}][?w0:, und {w0.name} bleibt mit {w0.ppd} der größte Einfluss][?!w0: ohne nennenswerten Anlass]; [für die Spielleitung gibt es nichts zu tun|ein Eingriff ist nicht nötig|das liegt im Rahmen].',
    ] },
    { if: 'H_ohneEreignis', t: [
      '<vermutung_np> [einen Fehler im Modell|eine falsche Zuordnung der Ursachen|gezielte Orders eines Kontos] – bei {r0.name} [die Konten und das Orderbuch prüfen|die Handelsanteile und die Konten ansehen|lohnt der Blick in die Konten].',
      '[Das spricht für einen Fehler oder für Manipulation|Ein Modellfehler oder gezielte Orders liegen nahe|Fehler oder Absicht – beides ist möglich]: {r0.name} [braucht einen Prüffall|gehört in die Aufsicht|sollte geprüft werden].',
    ] },
  ],
  // ------------------------------------------------------------------ Konzentration (nur Anteil, nie ein Name)
  konz: [
    '[Dazu kommt|Hinzu kommt|Außerdem auffällig]: Ein einzelnes Konto stellt {konzAnteil} des Volumens in {konzWert}[?konzMehr: (insgesamt {konz} Werte mit Konzentration)].',
    '{konzWert} [hat einen Großaktionär im Orderbuch|zeigt Konzentration|fällt bei den Konten auf]: {konzAnteil} des Volumens kommen von einem Konto[?konzMehr:, auffällig sind {konz} Werte].',
    '[Bei den Konten fällt|In der Konzentration fällt|Im Handelsbild fällt] {konzWert} auf – ein Konto [handelt|stellt|bewegt] {konzAnteil} des Volumens.',
  ],
};

/** Beispiel-Meldungen (Wiborien) */
const MELDUNGEN = ['Hafen Wiborg meldet Rekordumschlag', 'Stromnetz im Norden überlastet', 'Regierung plant Entlastung für Pendler', 'Werftenverband erwartet volle Auftragsbücher',
  'Dürre im Süden bedroht Ernte', 'Großauftrag für Schienenfahrzeuge', 'Bauzinsen erreichen Jahreshoch', 'Streik an den Flughäfen angekündigt', 'Neue Förderung für Wärmepumpen',
  'Chipfabrik in Brückstedt eröffnet', 'Kliniken klagen über Fachkräftemangel', 'Exportkammer senkt Prognose', 'Windpark vor Möwenhafen genehmigt', 'Containerstau vor der Küste'];
const SZENARIEN = ['Ölkrise', 'Zinswende', 'Bauboom', 'Techblase', 'Rezession', 'Aufschwung'];
const GRUPPEN = ['szenario', 'zentralbank', 'konjunktur', 'politik', 'nachrichten', 'nachrichten', 'unternehmen', 'rohstoffe', 'sonstige'];
const HYP = ['ueberreaktion', 'szenario', 'zentralbank', 'nachrichten', 'unternehmen', 'orderfluss', 'einzelwert', 'gegenlaeufig', 'politik', 'rohstoffe', 'konjunktur', 'marktschwung', 'branche'];
const BRANCHEN_BSP = ['Technologie', 'Banken', 'Energie', 'Automobil', 'Pharma', 'Konsum', 'Industrie', 'Immobilien', 'Versorger', 'Logistik', 'Chemie & Rohstoffe'];

/** Beispieldaten wie aus marketwhy.textData (Admin) */
export function marktBeispiel(d, { admin = true, namen = () => firmName(d).replace(/ (AG|SE)$/, '') } = {}) {
  const ampel = d.r() < 0.12 ? 'rot' : d.r() < 0.3 ? 'gelb' : 'gruen';
  const ch = (d.r() < 0.5 ? -1 : 1) * (ampel === 'gruen' && d.r() < 0.4 ? d.int(1, 28) / 10 : d.int(30, 90) / 10);
  let hyp = ampel === 'rot' ? 'ohneEreignis' : Math.abs(ch) < 0.3 ? 'seitwaerts' : d.one(HYP);
  // passend zum Muster: nennt das Muster eine Gruppe, ist sie auch der Hauptgrund
  const gruppe = GRUPPEN.includes(hyp) ? hyp : d.one(GRUPPEN);
  if (gruppe === 'szenario' && d.r() < 0.6) hyp = 'szenario';
  const names = [];
  while (names.length < 5) { const n = namen(); if (!names.includes(n)) names.push(n); }
  const nw = d.int(1, 3);
  const werte = names.slice(0, nw).map((name, k) => { const pp = (ch / (k + 1.6)) * (d.r() < 0.85 ? 1 : -1); return { name, ch: sg(pp * d.int(5, 14) / 1.4), pp: sg(pp, 1, ' Prozentpunkte'), up: pp > 0 }; });
  const hasG = d.r() < 0.88 && !['orderfluss', 'marktschwung', 'branche'].includes(hyp);
  const mpp = hyp === 'marktschwung' || d.r() < 0.5 ? Math.sign(ch || 1) * d.int(4, 40) / 10 : 0;
  const bpp = hyp === 'branche' || d.r() < 0.3 ? Math.sign(ch || 1) * d.int(2, 25) / 10 : 0;
  const ew = !hasG ? d.int(0, 18) : ampel === 'gelb' ? d.int(5, 45) : ampel === 'rot' ? d.int(0, 60) : d.int(52, 100);
  const gpp = hasG ? (hyp === 'gegenlaeufig' ? -1 : 1) * Math.sign(ch || 1) * d.int(3, 30) / 10 : 0;
  const out = {
    tag: d.int(1, 60), phase: d.one(['continuous', 'continuous', 'closed', 'closing']), ampel, gross: Math.abs(ch) >= 3, idx: de(d.int(5200, 14200), 0), idxCh: sg(ch), idxAbs: `${de(Math.abs(ch))} %`, idxPkt: sg(ch * 80, 0, ' Punkte'), auf: ch > 0, ab: ch < 0,
    erklaert: `${ew} %`, erklaertWert: ew, szenario: gruppe === 'szenario' || d.r() < 0.3 ? d.one(SZENARIEN) : '',
    grundGruppe: hasG ? gruppe : '', grundMeldung: hasG && gruppe === 'nachrichten' && d.r() < 0.7 ? d.one(MELDUNGEN) : '', grundPp: hasG ? sg(gpp, 1, ' Prozentpunkte') : '', grundGleich: gpp * ch > 0,
    handelPp: sg((ch - gpp) || 0.1, 1, ' Prozentpunkte'), handelGleich: (ch - gpp) * ch > 0, werte, top: werte[0] ? { name: werte[0].name, ch: werte[0].ch, pp: werte[0].pp } : null,
    einzelwert: hyp === 'einzelwert', rot: ampel === 'rot' ? names.slice(3, 3 + d.int(1, 2)).map((name) => ({ name, ch: sg((d.r() < 0.5 ? -1 : 1) * d.int(105, 240) / 10) })) : [],
    wert: d.r() < 0.6 ? { name: names[0], ch: werte[0]?.ch ?? '+1,0 %', ursache: hasG && gruppe === 'nachrichten' ? `Meldung „${d.one(MELDUNGEN)}“` : 'Quartalszahlen & Unternehmensdaten', upct: sg(d.int(5, 60) / 10), rest: sg(d.int(-30, 30) / 10) } : null,
    hyp, marktPp: mpp ? sg(mpp, 1, ' Prozentpunkte') : '', branchePp: bpp ? sg(bpp, 1, ' Prozentpunkte') : '', brancheName: bpp ? d.one(BRANCHEN_BSP) : '',
    unruhig: d.r() < 0.2, ruhigePhase: false,
  };
  if (admin) {
    const k = d.r() < 0.25 ? d.int(1, 3) : 0;
    Object.assign(out, { konz: k, konzWert: k ? names[4] : '', konzAnteil: k ? `${d.int(36, 80)} %` : '', grenze: '50 %' });
  }
  return out;
}

export const MARKTANALYSE = {
  // ==================================================================== Marktanalyse für die Spielleitung
  /**
   * Daten (marketwhy.textData, Admin): {tag, phase, ampel: gruen|gelb|rot, gross, idx, idxCh, idxPkt, auf, ab, erklaert („78 %“),
   * erklaertWert, szenario, grundGruppe, grundMeldung, grundPp, grundGleich, handelPp, handelGleich, werte: [{name, ch, pp, up}],
   * top, einzelwert, rot: [{name, ch}], wert, hyp (Muster), konz (Zahl der Werte mit Konzentration), konzWert, konzAnteil, grenze}
   */
  marktAnalyse: {
    label: 'Marktanalyse: Einschätzung für die Spielleitung', len: [80, 900],
    // Meldungstitel und Ursachen stehen wörtlich im Text („… hebt Kursziel …“, „Großaktionär kauft zu“): Wortlaut der Quelle,
    // keine Empfehlung des Bestands – sonst scheiterte jeder Versuch und der Text fiel auf die feste Vorlage zurück
    check: { facts: (d, v) => J({ ...d, ...(v ?? {}) }), forbid: [...ADVICE, /\bhttps?:/i], zitat: zitateMarkt },
    vars: (d) => { const v = marktVars(d); v.konzMehr = (d.konz ?? 0) > 1; return v; },
    rules: RULES,
    beispiel(i) { return marktBeispiel(dice(i, 'mw')); },
  },
};
