// Gebiet D – Börsenzeitung über Spielerfirmen (firmai.paperTpl): kurze, sachliche Artikel aus öffentlichen Fakten.
// Arten: meilenstein, abwerbung, boersengang, verantwortung, presse, zukauf, tarif, ausland, tochter. Kein Kursausblick,
// keine Bewertung der Aktie; Zahlen nur aus den Daten.
import { firmaN, branche, sektorName } from './branchen.js';
import { dice, firmName, firmaMitBranche, personName, mio, SEKTOREN } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: laufende Fäden, Rückbezüge, Regionalzeitungen

/** „zu“ mit Dativ der Firma, zusammengezogen: „zur Kiesel AG“, „zum Kontor Nord“ */
const zuDat = (n) => { const t = String(n?.dat ?? n ?? ''); return /^der /.test(t) ? `zur ${t.slice(4)}` : /^dem /.test(t) ? `zum ${t.slice(4)}` : `zu ${t}`; };
const facts = (d) => JSON.stringify(d);
/** Meilensteine (firmrules MILESTONES, nach Bezeichnung) → eigener Satz statt des Standardtexts */
const MS = { 'Erstes Produkt': 'produkt', 'Erste Dividende': 'dividende', 'Erster Staatsauftrag': 'staat', 'Börsengang': 'boerse', 'Börsenwert über 100 Mio. €': 'wert', 'Vier Quartale Gewinnsteigerung': 'serie', 'Starke Marke': 'marke', 'Krisenfest': 'krise', 'Drei Produkte am Markt': 'portfolio', 'Volle Führungsmannschaft': 'team', 'Erster Firmenkauf': 'zukauf' };
const ARTEN = ['meilenstein', 'abwerbung', 'boersengang', 'verantwortung', 'presse', 'zukauf', 'tarif', 'ausland', 'tochter'];

export const ZEITUNG = {
  /**
   * Daten: {kind, firma, branche, gruender?, label?, text? (Meilenstein/Meldung), person?, role?, from?, to?, rating?,
   * luecke?, title? (Pressemitteilung), ziel?, preis?, fairerWert?, integration?, abschluss?, forderung?, land?, waehrung?, ausgabepreis?}
   */
  firmzeitung: {
    label: 'Börsenzeitung: Artikel über eine Spielerfirma', len: [70, 700],
    check: { facts, forbid: [...ADVICE, /\bprognose\b/i] },
    vars(d, h) {
      const b = branche(d.branche);
      const txt = (x) => String(x ?? '').trim().replace(/\s+/g, ' ');
      const t = txt(d.text);
      return { k: ARTEN.includes(d.kind) ? d.kind : 'sonst', f: firmaN(d.firma), sektor: sektorName(d.branche), kunden: h.pick(b.kunden, 'kunden'), ort: h.pick(b.ort, 'ort'), stolz: h.pick(b.stolz, 'stolz'),
        meldung: t ? (/[.!?]$/.test(t) ? t : `${t}.`) : '', hatText: !!t, hatGruender: !!d.gruender, hatPreis: !!d.ausgabepreis, hatRating: !!d.rating, hatLuecke: !!d.luecke, hatHead: !!d.headline, hatKpreis: !!d.preis, hatFair: !!d.fairerWert, hatInteg: !!d.integration, hatTitle: !!d.title, fromN: firmaN(d.from ?? ''), toN: firmaN(d.to ?? ''), toZu: zuDat(firmaN(d.to ?? '')),
        // „nach Valdoria“, aber „auf die Südmeer-Inseln“
        landNach: /Inseln$/.test(d.land ?? '') ? `auf die ${d.land}` : `nach ${d.land ?? ''}`, landIn: /Inseln$/.test(d.land ?? '') ? `auf den ${d.land}` : `in ${d.land ?? ''}`, ms: MS[d.label] ?? 'sonst', tarifF: !!(d.abschluss && d.forderung), auslF: !!(d.land && d.waehrung), tochF: !!(d.tochter && d.kaeufer && d.preis), hatBeschr: !!d.beschreibung,
        quelle: h.pick(['aus Firmenkreisen', 'nach Angaben der Firma', 'laut Mitteilung', 'wie die Firma bestätigte'], 'quelle') };
    },
    rules: {
      text: [
        '<a_{k}>',
        // Kontext: laufender Faden bzw. Rückbezug zur eigenen Firma, sonst gelegentlich die Stimme einer Regionalzeitung
        { if: 'kx.faden | kx.bezug | kx.lokal.zeitung', t: '<a_{k}> [?kx.faden:<kx_faden>][?kx.bezug & !kx.faden:<kx_bezug>][?kx.lokal.zeitung & !kx.faden & !kx.bezug:<kx_zeitung_firma>]' },
      ],
      // Fall nach der Präposition: „von/zu“ verlangen den Dativ, „auf/über“ den Akkusativ
      kx_zeitung_firma: ['{kx.lokal.zeitung.nom|cap} [kommentiert|schreibt|meint] [zur Nachricht von {f|dat}|mit Blick auf {f|akk}|über {f|akk}]: „<kx_schlagzeile>“.', '{kx.lokal.zeitung.im|cap} [steht über {f|akk}|liest man über {f|akk}]: „<kx_schlagzeile>“.'],
      neutral: ['[Die Redaktion|Die Börsenzeitung] gibt die Angaben {f|gen} ohne eigene Bewertung wieder.', 'Eine Bewertung der Aktie {f|gen} ist damit nicht verbunden[ – die Redaktion berichtet nur|].', 'Was das für das Geschäft {f|gen} bedeutet, [lässt sich noch nicht beziffern|wird sich erst zeigen|bleibt abzuwarten].', '[In der Branche {sektor}|Bei {kunden|datpl}] wird die Nachricht [aufmerksam|genau|mit Interesse] verfolgt[ – eine Bewertung der Aktie ist damit nicht verbunden|].'],
      a_meilenstein: [
        '{f|nom} (Branche {sektor}) hat einen Meilenstein erreicht: {label}. <ms_{ms}> [Für das Firmenporträt gibt es dafür ein Abzeichen|Im Firmenporträt steht dafür jetzt ein Abzeichen][ – ein Erfolg, auf den man {ort} stolz ist|].',
        '[Meilenstein|Erfolg|Abzeichen] für {f|akk}: [„{label}“ ist erreicht|die Firma hakt „{label}“ ab]. <ms_{ms}> [In der Branche {sektor} wird so etwas aufmerksam registriert|Für die Belegschaft {ort} ein Grund zum Feiern|Das Abzeichen steht ab sofort im Firmenporträt].',
        '[„{label}“ – das hat {f|nom} jetzt geschafft|Mit „{label}“ setzt {f|nom} ein Zeichen in der Branche {sektor}|{f|nom} meldet einen Meilenstein: „{label}“]. <ms_{ms}> <neutral>',
      ],
      ms_produkt: ['[Das erste eigene Produkt ist am Markt|Das erste eigene Produkt ist im Verkauf|Aus dem ersten Projekt ist ein Produkt geworden][ – gedacht für {kunden}| – entwickelt {ort}|].'],
      ms_dividende: ['[Die Firma hat zum ersten Mal Gewinn ausgeschüttet|Zum ersten Mal fließt Gewinn an die Aktionäre|Erstmals schüttet {f|nom} Gewinn aus][ – ein Zeichen, dass das Geschäft trägt| – für die Gründergruppe ein besonderer Moment|].'],
      ms_staat: ['[Das Beschaffungsamt Wiborien hat der Firma einen Auftrag erteilt|Der erste Staatsauftrag ist unterschrieben|Erstmals kauft das Beschaffungsamt Wiborien bei {f|dat}][ – ein Ritterschlag für die Arbeit {ort}| – Behörden gelten als anspruchsvolle Kunden|].'],
      ms_boerse: ['[Die Aktie ist an der Börse Wiborien notiert|Die Firma ist jetzt eine Börsenfirma|Seit dem Börsengang wird die Aktie gehandelt][ – ein großer Schritt für die Gründergruppe|].'],
      ms_wert: ['[Der Börsenwert hat 100 Mio. € überschritten|Die Firma ist an der Börse inzwischen mehr als 100 Mio. € wert|Über 100 Mio. € Börsenwert – diese Marke ist geknackt][ – vor nicht allzu langer Zeit ein Gründerprojekt|].'],
      ms_serie: ['[Vier Quartale in Folge mehr Gewinn je Aktie|Viermal hintereinander stieg der Gewinn je Aktie|Eine Serie von vier Quartalen mit steigendem Gewinn je Aktie][ – Beständigkeit, die man {ort} gern sieht|].'],
      ms_marke: ['[Der Markenwert liegt über 70|Die Marke {f|gen} gehört jetzt zu den starken im Land|Der Markenwert hat die Marke von 70 überschritten][ – {kunden} kennen den Namen| – die Werbung hat sich ausgezahlt|].'],
      ms_krise: ['[Drei Krisen gemeistert, keine Frist verpasst|Drei Krisen überstanden, jede Frist eingehalten|Dreimal hat es gebrannt, dreimal hat der Vorstand rechtzeitig entschieden][ – das spricht für den Vorstand|].'],
      ms_portfolio: ['[Drei eigene Produkte gleichzeitig im Verkauf|Gleich drei eigene Produkte sind am Markt|Mit drei Produkten im Verkauf steht die Firma breiter da][ – für {kunden} ein breiteres Angebot|].'],
      ms_team: ['[Technik, Finanzen und Vertrieb sind besetzt|Die Führungsmannschaft ist vollständig|Alle drei Vorstandsposten sind besetzt][ – {f|nom} ist jetzt komplett aufgestellt|].'],
      ms_zukauf: ['[Die Firma hat ein anderes Unternehmen übernommen|Der erste Firmenkauf ist abgeschlossen|Erstmals hat {f|nom} eine andere Firma gekauft][ – Wachstum durch Zukauf|].'],
      ms_sonst: ['{meldung}'],
      a_abwerbung: [
        '{person} wechselt als {role} von {fromN|dat} {toZu}. [Die abgebende Firma erhält eine Ablöse|Für den Wechsel fließt eine Ablöse], die Stelle dort ist wieder frei. [Solche Wechsel zeigen, wie hart die Firmen in Wiborien um Führungskräfte ringen|Der Markt für Führungskräfte in Wiborien bleibt umkämpft|Wechsel dieser Art sind in der Branche {sektor} keine Seltenheit mehr].',
        '[Personalwechsel|Wechsel im Vorstand|Neue Aufgabe]: {person}, bisher {role} bei {fromN|dat}, [geht|wechselt] {toZu}. [{fromN|nom} erhält eine Ablöse und sucht nun Ersatz|Bei {fromN|dat} ist die Stelle wieder frei; eine Ablöse fließt]. <neutral>',
        '{toN|nom} [holt|gewinnt|wirbt] {person} von {fromN|dat} ab: [die Führungskraft|der Neuzugang|die neue Kraft] übernimmt dort die Aufgabe als {role}. [Für {fromN|akk} bedeutet das eine Lücke im Vorstand, aber auch eine Ablöse|{fromN|nom} muss die Stelle neu besetzen und bekommt eine Ablöse][ – das Ringen um gute Leute in Wiborien geht weiter|].',
      ],
      a_boersengang: [
        '{f|nom} aus der Branche {sektor} ist seit heute an der Börse Wiborien notiert[?hatPreis: – Ausgabepreis {ausgabepreis}]. {gruender} führt die Firma weiter als Vorstand; für die Gründergruppe gilt zunächst eine Haltefrist.',
        '[Neu an der Börse Wiborien|Glockenschlag an der Börse Wiborien|Premiere auf dem Parkett]: {f|nom} [aus der Branche {sektor}|] [ist notiert|wird gehandelt][?hatPreis:, ausgegeben zu {ausgabepreis}]. [An der Spitze bleibt {gruender}|{gruender} bleibt Vorstand]; [die Gründergruppe hält ihre Aktien zunächst fest|für die Gründer gilt eine Haltefrist]. <neutral>',
        '[Vom Gründerprojekt zur Börsenfirma|Der Schritt aufs Parkett ist getan|Börsengang geschafft]: {f|nom} läutet die Glocke[?hatPreis: – zum Ausgabepreis von {ausgabepreis}]. {gruender} [sprach von einem besonderen Tag für das Team {ort}|dankte der Belegschaft {ort}|will die Firma weiter selbst führen]; [eine Haltefrist bindet die Gründergruppe|die Gründergruppe darf zunächst nicht verkaufen].',
      ],
      a_verantwortung: [
        '[?hatHead:{headline}. ][?!hatHead:{f|nom} in der Kritik. ]Die Angaben im Nachhaltigkeitsbericht {f|gen} (Branche {sektor}) passen nicht zum Verantwortungs-Rating[?hatRating: {rating}][?hatLuecke: – die Lücke beträgt {luecke}]. [Die Redaktion hat bei der Firma nachgefragt|Eine Stellungnahme der Firma steht noch aus|Die Firma hat eine Prüfung angekündigt].',
        '[Fragen zum Nachhaltigkeitsbericht|Zweifel an schönen Worten|Bericht und Rating passen nicht zusammen]: [bei {f|dat}|im Bericht {f|gen}] [klafft|zeigt sich] eine Lücke zwischen Darstellung und Verantwortungs-Rating[?hatRating: {rating}][?hatLuecke: ({luecke})]. [Umweltverbände und {kunden} schauen genau hin|In der Branche {sektor} ist das Thema heikel]. <neutral>',
      ],
      a_presse: [
        '{f|nom} hat eine Pressemitteilung veröffentlicht: „{title}“. {meldung} [Die Redaktion gibt die Mitteilung {f|gen} ohne eigene Bewertung wieder|Die Angaben stammen von {f|dat} selbst|Eine eigene Bewertung der Redaktion ist damit nicht verbunden][ – Branche {sektor}|].',
        '[In einer Mitteilung|In einer Pressemitteilung|Per Mitteilung] [meldet {f|nom}|verkündet {f|nom}|teilt {f|nom} mit]: „{title}“. {meldung} <neutral>',
        '„{title}“ – [so überschreibt|unter diesem Titel veröffentlicht|mit dieser Zeile meldet sich] {f|nom} [ihre neueste Mitteilung|eine Pressemitteilung|zu Wort]. {meldung} <neutral>',
      ],
      a_zukauf: [
        '{f|nom} übernimmt {ziel}[?hatKpreis: für {preis}].[?hatFair: [Den fairen Wert von {ziel} beziffert {f|nom} auf {fairerWert}|Als fairen Wert nennt {f|nom} {fairerWert}|Der faire Wert von {ziel} lag laut Firma bei {fairerWert}][ – {kunden} dürften den Schritt genau verfolgen| – die Teams {ort} sind gespannt|].][?hatInteg: [Für die Eingliederung sind {integration} eingeplant|Die Eingliederung soll {integration} kosten|Für die Integration veranschlagt {f|nom} {integration}][ – {ziel} bleibt zunächst eigenständig| – die Teams {ort} bereiten sich vor|].] <neutral>',
        '[Zukauf|Übernahme|Einkaufstour] in der Branche {sektor}: {f|nom} [kauft|übernimmt|schluckt] {ziel}[?hatKpreis: – Kaufpreis {preis}].[?hatInteg: [Die Eingliederung von {ziel} soll {integration} kosten|Für die Integration von {ziel} rechnet {f|nom} mit {integration}][ – ein überschaubarer Betrag|].] [Bei {kunden|datpl} dürfte man das genau beobachten|Die Belegschaft {ort} erwartet neue Kolleginnen und Kollegen|].',
      ],
      a_tarif: [
        { if: 'tarifF', t: [
          '[Tarifabschluss|Einigung im Lohnstreit|Tarifrunde beendet] bei {f|dat}: [die Löhne steigen um {abschluss}|ein Plus von {abschluss} für die Beschäftigten|{abschluss} mehr Lohn][, gefordert waren {forderung}| bei einer Forderung von {forderung}| – die Gewerkschaft hatte {forderung} verlangt][?wie: ({wie})]. [Gewerkschaft und Vorstand zeigten sich erleichtert|Beide Seiten sprechen von einem tragfähigen Kompromiss|Die Belegschaft {ort} kann planen|In der Branche {sektor} wird der Abschluss genau beobachtet].',
          '{f|nom} und die Gewerkschaft haben sich [geeinigt|verständigt|auf einen Abschluss geeinigt]: [{abschluss} mehr Lohn|Löhne plus {abschluss}|ein Lohnplus von {abschluss}] [statt der geforderten {forderung}|nach einer Forderung von {forderung}|– verlangt waren {forderung}]. [Damit ist die Tarifrunde abgeschlossen|Im Betrieb {ort} dürfte nun Ruhe einkehren|Ob andere Firmen der Branche {sektor} nachziehen, bleibt abzuwarten].',
        ] },
        { if: '!tarifF', t: ['{meldung} [Die Einigung beendet die Tarifrunde bei {f|dat}|Damit ist die Tarifrunde {f|gen} abgeschlossen]. <neutral>'] },
      ],
      a_ausland: [
        { if: 'auslF', t: [
          '[Auslandsgeschäft|Neuer Markt|Schritt über die Grenze|Expansion]: {f|nom} [tritt in den Markt {land} ein|geht {landNach}|wagt den Sprung {landNach}][?hatBeschr: – {beschreibung}]. [Bis das Geschäft dort voll läuft, vergehen zwei Quartale|Der Anlauf dauert zwei Quartale|Volle Wirkung erwartet die Firma nach zwei Quartalen][; der Kurs der Währung {waehrung} verschiebt den Auslandsgewinn|, und die Währung {waehrung} entscheidet mit über den Gewinn dort|; Schwankungen der Währung {waehrung} inklusive].',
          '{f|nom} aus der Branche {sektor} [expandiert {landNach}|setzt auf den Markt {land}|baut ein Geschäft {landIn} auf][?hatBeschr: ({beschreibung})]. [Gerechnet wird in {waehrung}|Abgerechnet wird dort in {waehrung}|Die Erlöse fallen in {waehrung} an] – [Schwankungen schlagen also auf das Ergebnis durch|der Wechselkurs spielt mit|ein Risiko, das die Firma kennt]. [Das Team {ort} bereitet den Start vor|Zwei Quartale Anlauf sind eingeplant|In der Branche {sektor} ist das ein mutiger Schritt].',
        ] },
        { if: '!auslF', t: ['{meldung} [Damit wagt sich {f|nom} ins Ausland|Die Firma aus der Branche {sektor} wird damit international]. <neutral>'] },
      ],
      a_tochter: [
        { if: 'tochF', t: [
          '{f|nom} [verkauft die Tochter|trennt sich von der Tochter] {tochter}[ an {kaeufer}|]: [der Preis von {preis} fließt in die Firmenkasse|{kaeufer} zahlt {preis}|für {preis} wechselt die Firma den Besitzer]. [Die Firma konzentriert sich damit auf ihr Kerngeschäft|Damit wird {f|nom} schlanker|Der Verkauf war schon länger erwartet worden|Für die Belegschaft von {tochter} beginnt ein neues Kapitel].',
          '[Verkauf einer Tochter|Abschied von einer Tochterfirma|Neuordnung bei {f|dat}]: {tochter} geht für {preis} an {kaeufer}. [In der Branche {sektor} wird der Schritt als Konzentration aufs Wesentliche gelesen|Das Geld stärkt die Kasse {f|gen}|Das Segment fällt damit aus den Konzernzahlen]. <neutral>',
        ] },
        { if: '!tochF', t: ['{meldung} [Die Firma konzentriert sich damit auf ihr Kerngeschäft|Damit wird {f|nom} schlanker]. <neutral>'] },
      ],
      a_sonst: ['[?hatTitle:{f|nom}: {title}. ]{meldung} <neutral>', '[Aus der Branche {sektor}|Neues von {f|dat}]: {meldung} <neutral>'],
    },
    beispiel: mitKontext('firmzeitung', (i) => {
      const d = dice(i, 'zeit');
      const kind = d.one(ARTEN);
      const { firma, branche } = firmaMitBranche(d);
      const base = { kind, firma, branche, gruender: personName(d) };
      const ms = d.one([['Erstes Produkt', 'Das erste eigene Produkt ist am Markt.'], ['Erste Dividende', 'Die Firma hat zum ersten Mal Gewinn ausgeschüttet.'], ['Erster Staatsauftrag', 'Das Beschaffungsamt Wiborien hat der Firma einen Auftrag erteilt.'], ['Starke Marke', 'Der Markenwert liegt über 70.'], ['Krisenfest', 'Drei Krisen gemeistert, keine Frist verpasst.'], ['Volle Führungsmannschaft', 'Technik, Finanzen und Vertrieb sind besetzt.']]);
      if (kind === 'meilenstein') return { ...base, label: ms[0], text: ms[1] };
      if (kind === 'abwerbung') return { ...base, person: personName(d), role: d.one(['Technikvorstand', 'Finanzvorstand', 'Vertriebsvorstand']), from: firma, to: firmName(d) };
      if (kind === 'boersengang') return { ...base, ausgabepreis: d.r() < 0.7 ? `${d.int(8, 60)},${d.int(10, 90)} €` : undefined };
      if (kind === 'verantwortung') return { ...base, headline: `${firma}: Bericht und Rating passen nicht zusammen`, rating: d.one(['B', 'C', 'D']), luecke: `${d.int(8, 30)} Punkte` };
      if (kind === 'presse') return { ...base, title: `${d.one(['Neues Werk', 'Mehr Personal', 'Längerer Vertrag', 'Neue Produktlinie', 'Vorstand komplett', 'Umbau der Fertigung', 'Neue Kundschaft'])} ${d.one(['im Mittelland', 'an der Küste', 'für die Region', 'zum Jahresstart', 'nach langer Planung', 'mit Partnern'])}`, text: `${d.one(['Die Firma baut ihre Fertigung aus', 'Der Vertrag läuft weiter', 'Die neue Linie soll den Handel ansprechen', 'Die Führung ist vollständig', 'Die Belegschaft wächst', 'Ein Großkunde bleibt an Bord', 'Die Fertigung wird leiser und sparsamer'])} – ${d.one(['das freut das ganze Team', 'mehr dazu beim Investorentag', 'der Vorstand ist zufrieden', 'Bewerbungen sind willkommen', 'weitere Schritte folgen', 'gemeinsam mit der Belegschaft'])}.` };
      if (kind === 'zukauf') return { ...base, ziel: firmName(d), preis: mio(d.int(5, 90) * 1e6), fairerWert: mio(d.int(5, 90) * 1e6), integration: mio(d.int(1, 9) * 1e5) };
      if (kind === 'tarif') { const w = d.int(20, 60) / 10, r = w + d.int(5, 25) / 10; const f1 = (x) => `${x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`; const wie = d.one(['Einigung', 'Abschluss zum harten Angebot', 'Schlichterspruch', 'Einigung nach Streik']); return { ...base, text: `${firma} und die Gewerkschaft haben sich geeinigt: ${wie}, Löhne +${f1(w)} bei einer Forderung von ${f1(r)}.`, abschluss: f1(w), forderung: f1(r), wie }; }
      if (kind === 'ausland') { const c = d.one([['Nordmark', 'Nordmark-Krone', 'reifer Markt im Norden, stabile Krone, wenig Zollstreit'], ['Valdoria', 'Valdorischer Gulden', 'großer Binnenmarkt im Westen, Gulden schwankt wenig'], ['Ostravien', 'Ostravischer Taler', 'schnell wachsend im Osten, Taler schwankt kräftig, Zollrisiko'], ['Südmeer-Inseln', 'Südmeer-Dollar', 'kleiner, sehr dynamischer Inselmarkt']]); return { ...base, text: `${firma} tritt in den Markt ${c[0]} ein (${c[2]}). Bis das Geschäft dort voll läuft, vergehen zwei Quartale; der Kurs der Währung ${c[1]} verschiebt den Auslandsgewinn.`, land: c[0], waehrung: c[1], beschreibung: c[2] }; }
      const preis = mio(d.int(2, 40) * 1e6), tochter = d.one(['Kesselbach Service', 'Talheim Wartung', 'Nordhafen Logistik', 'Oberwald Energiedienste', 'Mittelland Prüftechnik']), kaeufer = d.one(['Beteiligungshaus Overbeck', 'Kontorgruppe Haberland', 'Industrieholding Fernstedt', 'Mittelstandsfonds Talheim']);
      return { ...base, text: `${firma} trennt sich von der Tochter ${tochter}. Käufer ist ${kaeufer}; der Preis von ${preis} fließt in die Firmenkasse.`, preis, tochter, kaeufer };
    }),
  },
};
