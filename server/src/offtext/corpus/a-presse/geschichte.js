// Gebiet A – Gründungsgeschichte der Computerfirmen (story.js, Feld founding): Anfang, Aufstieg, heute, bei einem
// Börsengang ein Ausblick. Zahlen nur Gründungsjahr und Beschäftigte aus den Daten (story.js checkStory: keine Beträge,
// Jahre nur zwischen Gründung und heute). Gründer und Ursprung wählt story.js aus storydata.js (je Branche).
import { wuerfel, firmaBsp, PRODUKTE } from './beispiele.js';
import { FOUNDERS, SECTOR_STORY } from '../../../storydata.js';

export const GESCHICHTE = {
  /** Daten: {name, hq, year (Gründungsjahr), emp („1.230“), founders (Dativ), origin („als …“), prod (Marke), ipo: bool, branche} */
  'story.gruendung': {
    llm: 'story', label: 'Gründungsgeschichte einer Firma', len: [160, 900],
    check: { facts: (d) => JSON.stringify(d) },
    // Jahreszahl als Text, sonst setzt die Zahlformatierung einen Tausenderpunkt („2.006“)
    vars: (d) => ({ stem: String(d.name ?? '').split(/\s+/)[0], year: d.year == null ? d.year : String(d.year) }),
    rules: {
      text: ['<anfang> <aufstieg> <heute>[?ipo: <boerse>]'],
      anfang: [
        '{name} wurde {year} in {hq} von {founders} gegründet – zunächst {origin}.',
        'Die Geschichte von {name} beginnt {year} in {hq}, wo das Unternehmen von {founders} gegründet wurde, zunächst {origin}.',
        'Am Anfang von {name} stand {year} in {hq} eine Idee von {founders}: ein kleiner Betrieb, zunächst {origin}.',
        'Im Jahr {year} wurde in {hq} der Grundstein für {name} gelegt – von {founders}, damals {origin}.',
        '[Gegründet|Ins Leben gerufen] {year} in {hq} von {founders}, begann {name} [bescheiden|klein|ohne großes Kapital] – zunächst {origin}.',
        'Wer heute auf {name} schaut, ahnt kaum, wie [bescheiden|klein|improvisiert] alles {year} in {hq} begann: Gegründet von {founders}, [startete|begann] das Haus {origin}.',
        'Im Jahr {year} in {hq}: [Hier|Dort] wurde von {founders} der Grundstein für {name} gelegt – zunächst {origin}.',
        'Es war {year}, als {name} in {hq} von {founders} [gegründet|aus der Taufe gehoben] wurde – [anfangs|zunächst|ganz am Anfang] {origin}.',
        '[Bescheiden|Klein|Ohne viel Aufhebens] fing es an: {year} wurde {name} in {hq} von {founders} gegründet, zunächst {origin}.',
        '[Die Wurzeln von {name} liegen|Seinen Ursprung hat {name}] in {hq}, wo das Unternehmen {year} von {founders} [gegründet|ins Leben gerufen] wurde – zunächst {origin}.',
        'Seit {year} gibt es {name}: [Damals|In jenem Jahr] wurde in {hq} von {founders} [ein kleiner Betrieb|ein junges Unternehmen] gegründet, zunächst {origin}.',
        'Aus einer [kleinen|bescheidenen] Gründung in {hq} ist {name} hervorgegangen: {year} wagte man den Schritt, angestoßen von {founders} – zunächst {origin}.',
        'Gründungsjahr {year}, Gründungsort {hq}: [So steht es|So beginnt es] in der Chronik von {name}. Gegründet wurde das Haus von {founders}, zunächst {origin}.',
        'Viel Kapital war nicht da, als {name} {year} in {hq} von {founders} gegründet wurde – zunächst {origin}.',
        'Die Anfänge von {name} reichen ins Jahr {year} zurück: In {hq} wurde das Unternehmen von {founders} gegründet, zunächst {origin}.',
      ],
      aufstieg: ['<a1> <a2>'],
      a1: [
        '[In den folgenden Jahren|In den Jahren danach|Nach und nach] wuchs [{stem}|das Haus aus {hq}|der Betrieb von {founders}] [Schritt für Schritt|stetig|ohne große Sprünge] und gewann Kunden in immer mehr Landesteilen Wiboriens.',
        'Der Durchbruch [kam|gelang {stem}] mit der Marke {prod}, die bis heute [zum Kern des Angebots von {stem} gehört|das Bild des Unternehmens aus {hq} prägt|für {stem} steht].',
        '[Mehrere schwierige Jahre|Manche Krise|Eine lange Durststrecke] überstand {stem}, weil [das Unternehmen|man in {hq}] früh auf [treue Stammkunden|eine vorsichtige Finanzierung|solide Handwerksarbeit] setzte.',
        'Aus [der kleinen Werkstatt|dem kleinen Büro|dem ersten Betrieb] in {hq} wurde mit der Zeit ein Haus mit [eigener Entwicklung, eigener Fertigung und eigenem Vertrieb|eigener Forschung und einem dichten Vertriebsnetz|eigenen Werken und eigener Entwicklung].',
        '[Wichtige Aufträge|Die ersten großen Aufträge|Treue Kunden] aus {hq} und dem Umland gaben [dem jungen Unternehmen|{stem}|der Gründung von {founders}] früh eine sichere Grundlage.',
      ],
      a2: [
        '[Irgendwann|Später|Nach Jahren des Aufbaus] [übernahm eine neue Generation die Führung|rückte eine neue Generation an die Spitze] von {stem} – [mit neuen Ideen|mit frischem Blick|ohne die Wurzeln zu vergessen].',
        'Ein Generationswechsel an der Spitze von {stem} brachte [neue Ideen, ohne die alten Tugenden über Bord zu werfen|frischen Wind, ohne die Wurzeln in {hq} zu vergessen|neuen Schwung und eine klarere Ausrichtung].',
        '[Später|Mit den Jahren|Irgendwann] [kam die Marke {prod} hinzu|folgte die Marke {prod}], [die schnell zum Aushängeschild wurde|mit der {stem} weit über {hq} hinaus bekannt wurde].',
        '[Rückschläge blieben nicht aus|Nicht jede Idee zündete|Es gab auch Fehlschläge], doch [{stem} lernte daraus|{stem} fand immer wieder zurück in die Spur|der Kern des Geschäfts von {stem} blieb stabil].',
        '[Größer|Bekannter] wurde {stem} [vor allem|nicht zuletzt] durch [eigene Entwicklungen|treue Kunden|einen langen Atem][, während der Sitz in {hq} blieb|].',
        'Mit wachsender Größe [kamen bei {stem} eigene Labore und Werkstätten hinzu|wurden die Abläufe bei {stem} professioneller|wuchs auch die Verantwortung von {stem} für die Region um {hq}].',
        '[Den Ruf von {stem}|Das Ansehen des Hauses aus {hq}] [prägten bald Verlässlichkeit und Qualität|machte vor allem die Nähe zu den Kunden aus|begründeten Sorgfalt und ein langer Atem].',
      ],
      heute: [
        'Heute beschäftigt {name} rund {emp} Menschen; [der Sitz ist nach wie vor in {hq}|die Zentrale steht weiter in {hq}|geführt wird das Geschäft noch immer aus {hq}][?50:, und {prod} kennt man [im ganzen Land|weit über die Region hinaus|in vielen Haushalten]].',
        'Mit rund {emp} Beschäftigten ist {name} heute ein [fester Name|bekannter Arbeitgeber|wichtiger Betrieb] in {hq} [und weit darüber hinaus|und in ganz Wiborien|und der Region][?50: – nicht zuletzt dank {prod}].',
        '[Inzwischen|Heute|Mittlerweile] arbeiten rund {emp} Menschen für [das Unternehmen|{stem}], das in {hq} [fest verwurzelt geblieben ist|seine Heimat behalten hat|zu Hause geblieben ist].',
        '[Heute|Inzwischen] [zählt|hat] {name} rund {emp} [Beschäftigte|Mitarbeiterinnen und Mitarbeiter] – [und die Zentrale steht noch immer in {hq}|und {hq} ist die Heimat geblieben].',
      ],
      boerse: ['Mit dem Börsengang will {name} das nächste Kapitel aufschlagen.', 'Der Gang an die Börse soll das weitere Wachstum von {stem} finanzieren.', 'Nun öffnet sich {name} erstmals für Aktionärinnen und Aktionäre.', '[Mit der Notiz an der Börse|Mit dem Schritt aufs Parkett] [beginnt für {stem} ein neuer Abschnitt|sucht {name} Kapital für die nächsten Jahre].'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'sto');
      const f = firmaBsp(d);
      const sec = SECTOR_STORY[f.sector] ?? SECTOR_STORY.industry;
      return { name: f.name, hq: f.hq || 'Wiborien', year: f.founded ?? 1990, emp: Number(f.employees ?? 1000).toLocaleString('de-DE'), founders: d.one(FOUNDERS), origin: d.one(sec.origin),
        prod: d.one(PRODUKTE), ipo: d.chance(0.3), branche: f.branche };
    },
  },
};
