// Gebiet A – Firmen-Nachrichten: Pressemitteilungen und Ad-hoc-Mitteilungen der Computerfirmen (firmpress.js), die kurze
// Reaktion eines Analysehauses (analystreact.js), die Zusammenfassung einer Leerverkäufer-Studie (npcshort.js) und die
// Schlagzeile einer Gewinnwarnung aus echten Nachrichten (npcrss.js).
// Die Kernsätze mit den Fakten (lead, back, adhoc) baut firmpress.js wie bisher (core); hier kommen Zitat, Einordnung,
// Hintergrund und Ausblick dazu – nach Art der Mitteilung, Ton (Phase/Stil) und Stil des Vorstands.
import { firmaVars, stilKey, sp, ap, e2 } from './bausteine.js';
import { wuerfel, firmaBsp, vorstandBsp, HAEUSER, SHORT_HAEUSER, PRODUKTE, STILE } from './beispiele.js';
import { COMPANIES, SECTORS } from '../../../world.js';

const facts = (d, v) => `${JSON.stringify(d)} ${JSON.stringify(v.fx ?? {})}`;
/** Art der Mitteilung → Gruppe für Einordnung und Hintergrund */
export const GRUPPE = {
  strategy: 'strategie', review: 'strategie', phase: 'strategie', investorday: 'strategie', guidance: 'prognose', warning: 'prognose', ceo: 'personal',
  kasse: 'finanz', default: 'finanz', rating: 'finanz', umbau_ok: 'umbau', umbau_fail: 'umbau', product_announce: 'produkt', product_ok: 'produkt',
  product_fail: 'produkt', recall: 'produkt', takeover_offer: 'deal', takeover_done: 'deal', takeover_fail: 'deal', spinoff: 'deal', delist: 'deal',
  shortreply: 'short', other: 'sonst',
};
const TOENE = ['zuversichtlich', 'euphemistisch', 'nuechtern', 'gemessen'];

/** gemeinsame Variablen der Mitteilungen */
function mitVars(d) {
  const pol = Math.sign(Number(d.pol) || 0);
  const st = stilKey(d.stil);
  const chef = d.chef?.name ? d.chef : null;
  return {
    ...firmaVars(d.name), pol, gut: pol > 0, schlecht: pol < 0, neutral: pol === 0, gs: pol < 0 ? 'schlecht' : 'gut',
    gr: GRUPPE[d.art] ?? 'sonst', ton: TOENE.includes(d.ton) ? d.ton : 'gemessen', st, stil: !!st, chef, chefW: chef?.weiblich === true, chefM: chef?.weiblich === false,
    sek: SECTORS[d.sektor] ? d.sektor : '', backFakt: /\d/.test(String(d.back ?? '')), topic: d.topic || 'dieser Schritt', ziel: d.art === 'takeover_offer' && d.rolle === 'target',
  };
}

// ---------------------------------------------------------------- Bausteine der Pressemitteilung
const PM = {
  text: ['<p1>\n\n<p2>\n\n<p3>\n\n<p4>'],
  p1: ['{lead}[?exp: <exp>] <einord>'],
  // ---- Einordnung nach Gruppe und Tendenz (ohne neue Zahlen)
  einord: [
    { if: 'gr=="strategie"', t: ['[Mit dem Schritt|Damit|Auf diese Weise] [will|möchte] {k} [die Weichen für die kommenden Jahre stellen|das Geschäft klarer ausrichten|die eigenen Stärken besser nutzen].', '{k} [reagiert damit auf|antwortet damit auf] [die Lage in der Branche {branche}|ein Umfeld, das sich spürbar verändert hat|die Erwartungen der Aktionäre|den Wandel im eigenen Markt].'] },
    { if: 'gr=="prognose" & schlecht', t: ['[Grund sind|Ausschlaggebend sind|Belastend wirken] [eine schwächere Nachfrage und höhere Kosten|ein zäheres Geschäft und teurere Vorprodukte|Kosten, die schneller steigen als die Erlöse] – [ein Muster, das {k} nicht allein trifft|eine Entwicklung, die {k} früh erkannt haben will|wie in weiten Teilen der Branche {branche}].'] },
    { if: 'gr=="prognose" & !schlecht', t: ['{k} [stützt sich dabei auf|verweist dabei auf|beruft sich dabei auf] [die Planung für die kommenden Quartale|den bisherigen Geschäftsverlauf|die Auftragslage].', '[Mit dem Ausblick|Mit der Prognose] [gibt|setzt] {k} [einen Rahmen für das Jahr|den Maßstab, an dem sich der Vorstand messen lassen will|eine klare Marke].'] },
    { if: 'gr=="personal"', t: ['[Der Wechsel kommt|Die Entscheidung fällt|Der Schritt erfolgt] [in einer Phase, in der {k} die Weichen neu stellt|zu einem wichtigen Zeitpunkt für {k}|nach intensiven Beratungen im Aufsichtsrat von {k}].', 'Für {k} [beginnt damit ein neuer Abschnitt|endet damit eine Ära|ist das ein Neuanfang an der Spitze].'] },
    { if: 'gr=="finanz" & schlecht', t: ['[Für die Bilanz von {k}|Für {k}] ist das [ein schwerer Einschnitt|eine deutliche Belastung|ein Schritt, der wehtut].'] },
    { if: 'gr=="finanz" & schlecht & art!="rating"', t: ['{k} [zieht damit einen Strich unter die Altlasten der vergangenen Jahre|räumt damit mit den Altlasten der vergangenen Jahre auf|stellt sich damit den Problemen in der Bilanz|stellt sich damit offen einer schwierigen Lage].'] },
    { if: 'gr=="finanz" & !schlecht', t: ['[Für die Finanzierung von {k}|Für {k}] ist das [eine gute Nachricht|ein Vertrauensbeweis|ein Schritt in die richtige Richtung].', '{k} [sieht darin|wertet das als] [eine Bestätigung des Kurses|ein Zeichen solider Arbeit|Rückenwind für die nächsten Schritte].'] },
    { if: 'gr=="umbau" & gut', t: ['[Damit|Mit diesem Schritt] [ist|wird] {k} [schlanker und schneller|effizienter aufgestellt|besser gerüstet für den Wettbewerb in der Branche {branche}].'] },
    { if: 'gr=="umbau" & !gut', t: ['[Damit|Mit diesem Eingeständnis] [muss|will] {k} [nachsteuern|die Pläne überarbeiten|einzelne Maßnahmen neu ordnen].'] },
    { if: 'gr=="produkt" & gut', t: ['[Das Produkt|Die Neuheit|Das Angebot] [soll|kann] {k} [neue Kundschaft bringen|in der Branche {branche} stärken|ein zusätzliches Standbein geben].', '{k} [setzt|baut] [große Hoffnungen|viel] auf [das Geschäft mit der Neuheit|den Erfolg im Markt|die Resonanz der Kundschaft].'] },
    { if: 'gr=="produkt" & !gut', t: ['[Für {k}|Für das Produktgeschäft von {k}] ist das [ein Rückschlag|ein Dämpfer|eine unangenehme Nachricht].', '{k} [muss nun|will nun] [Vertrauen zurückgewinnen|die Ursachen gründlich aufarbeiten|die Kundschaft überzeugen].'] },
    { if: 'gr=="deal" & gut', t: ['[Mit dem Schritt|Damit] [verändert sich|verschiebt sich] [das Kräfteverhältnis in der Branche {branche}|die Aufstellung von {k}|das Profil von {k}].', '{k} [verspricht sich davon|erwartet davon|sieht darin] [mehr Größe und Schlagkraft|Vorteile bei Einkauf und Vertrieb|einen klareren Zuschnitt].'] },
    { if: 'gr=="deal" & !gut', t: ['[Für {k}|Für die Aktionäre von {k}] [ändert sich damit einiges|ist damit eine wichtige Frage entschieden|beginnt damit ein neues Kapitel].', '[Der Vorstand von {k}|{k}] [hat den Schritt sorgfältig abgewogen|ordnet die Lage nun neu|prüft die nächsten Schritte].'] },
    { if: 'gr=="short" | gr=="sonst"', t: ['{k} [informiert damit|unterrichtet damit] [die Aktionäre|den Kapitalmarkt|die Öffentlichkeit] [über eine Entscheidung des Vorstands|über den Stand der Dinge|frühzeitig].'] },
  ],
  // ---- Zitat
  p2: ['„<q1>[;| –] {zwei|lc1}[?stil:. <stil_{st}_{gs}>]“, <wer>.'],
  q1: [
    { if: 'ton=="zuversichtlich" & gut', t: ['{topic|cap} ist für uns der Beginn eines neuen Kapitels', '{topic|cap} [gibt uns Rückenwind|zeigt, was in diesem Unternehmen steckt|ist ein starkes Signal]', '{topic|cap} [macht uns stolz|freut uns sehr|ist ein großer Moment für uns]'] },
    { if: 'ton=="zuversichtlich" & schlecht', t: ['{topic|cap} ist ein Rückschlag, aber kein Richtungswechsel', '{topic|cap} [bremst uns kurz|ist ärgerlich], [aber das ändert nichts an unserem Ziel|doch das wirft uns nicht zurück]', 'Natürlich hätten wir uns [ein anderes Ergebnis|einen anderen Verlauf] gewünscht'] },
    { if: 'ton=="zuversichtlich" & neutral', t: ['{topic|cap} gibt uns zusätzlichen Schwung', '{topic|cap} [öffnet uns neue Möglichkeiten|passt genau zu unseren Plänen|ist der nächste Schritt auf unserem Weg]', '{topic|cap} [bringt uns voran|bringt uns einen großen Schritt weiter]'] },
    { if: 'ton=="euphemistisch" & gut', t: ['{topic|cap} zeigt, dass sich unsere Konzentration auf das Wesentliche auszahlt', '{topic|cap} [bestätigt unseren Weg der Fokussierung|ist ein Ergebnis konsequenter Arbeit]'] },
    { if: 'ton=="euphemistisch" & schlecht', t: ['{topic|cap} ist für uns Anlass, das Geschäft weiter zu fokussieren', '{topic|cap} [verstehen wir als Auftrag|nehmen wir zum Anlass], [unsere Basis weiter zu stärken|das Unternehmen noch konsequenter auszurichten]', '{topic|cap} ist eine Gelegenheit zur [Neuausrichtung|Fokussierung|Schärfung unseres Profils]'] },
    { if: 'ton=="euphemistisch" & neutral', t: ['{topic|cap} ist ein folgerichtiger Schritt auf unserem Weg', '{topic|cap} [passt zu unserer Fokussierung|ist Teil einer konsequenten Neuausrichtung]'] },
    { if: 'ton=="nuechtern" & gut', t: ['{topic|cap} ist ein Fortschritt, mehr nicht', '{topic|cap} [ist erfreulich|hilft uns], [aber es ist nur ein Schritt|doch der Weg ist noch weit]'] },
    { if: 'ton=="nuechtern" & schlecht', t: ['Die Lage ist ernst, und wir sagen das offen', '{topic|cap} ist [eine schlechte Nachricht|ein Rückschlag], [da gibt es nichts zu beschönigen|und wir benennen das klar]', 'Wir [machen uns nichts vor|reden nicht drum herum]: {topic} [wiegt schwer|ist bitter]'] },
    { if: 'ton=="nuechtern" & neutral', t: ['{topic|cap} ist notwendig', '{topic|cap} [war fällig|ist eine sachliche Entscheidung|folgt einer klaren Abwägung]'] },
    { if: 'ton=="gemessen" & gut', t: ['{topic|cap} ist ein wichtiger Schritt für unser Unternehmen', '{topic|cap} [stärkt unser Unternehmen|ist ein gutes Ergebnis für alle Beteiligten|bestätigt unsere Arbeit]'] },
    { if: 'ton=="gemessen" & schlecht', t: ['{topic|cap} ist enttäuschend', '{topic|cap} [entspricht nicht unseren Ansprüchen|ist nicht das, was wir uns vorgenommen hatten]'] },
    { if: 'ton=="gemessen" & neutral', t: ['{topic|cap} ist ein durchdachter Schritt', '{topic|cap} [haben wir sorgfältig vorbereitet|ist gut abgewogen|folgt einem klaren Plan]'] },
  ],
  zwei: [
    { if: 'ton=="zuversichtlich" & !schlecht', t: ['Wir wachsen[, und wir wollen schneller wachsen als der Markt|, und wir haben noch viel vor|, und das ist erst der Anfang]', 'Wir sehen in unserem Markt [mehr Chancen als je zuvor|noch viel Raum|große Möglichkeiten]', '[Unsere Teams|Unsere Leute|Alle bei {k}] [haben dafür hart gearbeitet|ziehen an einem Strang|brennen für diese Aufgabe]'] },
    { if: 'ton=="zuversichtlich" & schlecht', t: ['Unsere Wachstumsziele bleiben', '[Wir lernen daraus|Wir ziehen unsere Lehren daraus] und [gehen gestärkt weiter|kommen zurück|machen weiter]', 'Die Chancen in unserem Markt sind [unverändert groß|nicht kleiner geworden]'] },
    { if: 'ton=="euphemistisch"', t: ['Wir stellen {k} auf eine tragfähige Grundlage', 'dabei [bleiben Effizienz und Kostendisziplin unser Maßstab|steht die Konzentration auf das Kerngeschäft im Mittelpunkt|ist ein schlankeres Unternehmen unser Ziel]', 'Am Ende [entsteht|steht] ein [schlankeres, fokussiertes|robusteres|klarer aufgestelltes] Unternehmen'] },
    { if: 'ton=="nuechtern" & !schlecht', t: ['Entscheidend sind die nächsten Quartalszahlen', 'Wir messen uns an Zahlen, nicht an Ankündigungen', '[Ob es trägt|Was es wert ist], zeigt sich [in den Zahlen|im Geschäft|in den nächsten Quartalen]'] },
    { if: 'ton=="nuechtern" & schlecht', t: ['Wir arbeiten die Probleme Schritt für Schritt ab', '[Jetzt geht es um|Es zählt jetzt] [saubere Arbeit|Ehrlichkeit und Tempo|jeden einzelnen Posten]', 'Wir legen mit den nächsten Zahlen Rechenschaft ab'] },
    { if: 'ton=="gemessen" & gut', t: ['Wir gehen diesen Weg mit Sorgfalt und mit klarem Blick auf unsere Aktionäre', '[Wir danken|Unser Dank gilt] [allen, die daran mitgewirkt haben|unseren Mitarbeiterinnen und Mitarbeitern|dem ganzen Team]', 'Wir werden [die Chancen mit Augenmaß nutzen|diesen Weg mit Augenmaß weitergehen]'] },
    { if: 'ton=="gemessen" & schlecht', t: ['Wir analysieren die Ursachen genau und ziehen die nötigen Schlüsse', '[Wir nehmen das ernst|Das nehmen wir sehr ernst] und [handeln entsprechend|werden gegensteuern]', 'Unsere Aktionäre [dürfen|können] von uns [Klarheit|Offenheit|eine sorgfältige Aufarbeitung] erwarten'] },
    { if: 'ton=="gemessen" & neutral', t: ['Wir werden das mit Augenmaß umsetzen', '[Die Umsetzung|Der nächste Schritt] [erfolgt|kommt] [mit Sorgfalt|in Ruhe|planvoll]', 'Wir halten [unsere Aktionäre|den Kapitalmarkt] auf dem Laufenden'] },
  ],
  wer: [
    { if: 'chef & chefW', t: ['[sagt|betont|erklärt|ergänzt] {chef.name}, [Vorstandsvorsitzende|Chefin des Vorstands] von {name}', '[sagt|betont|erklärt|unterstreicht] Vorstandschefin {chef.name}'] },
    { if: 'chef & chefM', t: ['[sagt|betont|erklärt|ergänzt] {chef.name}, [Vorstandsvorsitzender|Chef des Vorstands] von {name}', '[sagt|betont|erklärt|unterstreicht] Vorstandschef {chef.name}'] },
    { if: 'chef & !chefW & !chefM', t: ['[sagt|betont|erklärt] {chef.name}, an der Spitze des Vorstands von {name}'] },
    { if: '!chef', t: ['heißt es aus dem Vorstand von {name}', '[heißt es aus der Führung von|so der Vorstand von] {name}', 'heißt es [in der Mitteilung|aus der Konzernzentrale] von {name}'] },
  ],
  // ---- Hintergrund
  p3: ['[?qIn:<qin> ][?backFakt:{back} ]<hinter>'],
  hinter: [
    { if: 'gr=="strategie"', t: ['[Die Neuordnung|Der Kurs|Die Ausrichtung] betrifft [das gesamte Geschäft|alle Sparten|den ganzen Konzern] von {k} – <bz_{sek}>.', '<taetig>; [die Pläne|die Ziele] [hat der Vorstand mit dem Aufsichtsrat abgestimmt|sollen in den kommenden Quartalen greifen|werden regelmäßig überprüft].'] },
    { if: 'gr=="prognose"', t: ['<taetig>; [jede Planung steht unter Vorbehalt|Prognosen bleiben ein Balanceakt|das macht Vorhersagen schwierig].', '[Der Vorstand von {k}|{k}] [prüft die Planung laufend|beobachtet die Märkte genau] – <bz_{sek}>.'] },
    { if: 'gr=="personal"', t: ['Der Aufsichtsrat von {k} hat den Wechsel beschlossen; [die Übergabe soll geordnet verlaufen|die Amtsgeschäfte laufen ohne Unterbrechung weiter|die Einarbeitung beginnt sofort].', '<taetig>; [an der Strategie|am Tagesgeschäft] ändert sich [zunächst nichts|vorerst wenig].'] },
    { if: 'gr=="finanz"', t: ['<taetig>; [Banken und Anleihegläubiger|Geldgeber|Kreditgeber] [schauen entsprechend genau hin|achten besonders auf die Bilanz|prüfen jede Zahl].', '[Das laufende Geschäft|Der Betrieb|Das Tagesgeschäft] von {k} [läuft weiter|ist davon nicht unmittelbar betroffen|geht ohne Unterbrechung weiter].'] },
    { if: 'gr=="umbau" & gut', t: ['[Abläufe wurden gestrafft|Doppelstrukturen wurden abgebaut|Standorte wurden gebündelt], [Entscheidungswege|Wege] sind [kürzer geworden|schneller geworden] ; <taetig>.'] },
    { if: 'gr=="umbau" & !gut', t: ['Der Vorstand von {k} prüft, [welche Teile des Programms angepasst werden|wo nachgesteuert werden muss|welche Maßnahmen verschärft werden]; <taetig_es>.'] },
    { if: 'gr=="produkt" & gut', t: ['[Das Produkt|Die Neuheit] [soll das Angebot von {k} erweitern|ergänzt das bestehende Sortiment von {k}|rundet das Angebot von {k} ab]; <taetig_es>.', '<taetig>; [die Nachfrage|das Echo der Kundschaft|der Vertrieb] [entscheidet über den Erfolg|wird zeigen, wie gut das Produkt ankommt].'] },
    { if: 'gr=="produkt" & !gut', t: ['{k} [informiert Kundinnen und Kunden direkt|prüft, wie es mit dem Produkt weitergeht|arbeitet die Ursachen mit Hochdruck auf]; <taetig_es>.'] },
    { if: 'gr=="deal"', t: ['<taetig>; [die Behörden|Wettbewerbshüter|die Gremien] [müssen|werden] [den Schritt noch prüfen|ihr Wort sprechen], [bevor alles wirksam wird|ehe alles abgeschlossen ist].', '[Für die Kundschaft und die Belegschaft|Im Tagesgeschäft] von {k} ändert sich [vorerst wenig|zunächst nichts]; <taetig_es>.'] },
    { if: 'gr=="short" | gr=="sonst"', t: ['<taetig>; [weitere Einzelheiten nennt die Mitteilung nicht|mehr will der Vorstand derzeit nicht sagen|Nachfragen beantwortet die Pressestelle].'] },
  ],
  taetig: ['[{k} ist in der Branche {branche} tätig|{k} arbeitet in der Branche {branche}|{k} gehört zur Branche {branche}] – <bz_{sek}>'],
  taetig_es: ['[das Unternehmen|die Firma] [ist in der Branche {branche} tätig|arbeitet in der Branche {branche}] – <bz_{sek}>'],
  // ---- Ausblick nach Ton
  p4: ['<ausblick>'],
  ausblick: [
    { if: 'ton=="zuversichtlich"', t: ['Der Vorstand von {k} blickt zuversichtlich auf die kommenden Quartale und hält an seinen Wachstumszielen fest.', '{k} sieht sich gut aufgestellt, um [weiter Marktanteile zu gewinnen|weiter zu wachsen|neue Märkte zu erschließen]; [die Wachstumsziele bleiben bestehen|der Kurs steht].', '[Für die kommenden Quartale|Für das weitere Jahr] [rechnet {k} mit weiterem Wachstum|rechnet {k} mit steigender Nachfrage|setzt {k} auf neue Aufträge|setzt {k} auf weiteres Wachstum] und [hält an den Wachstumszielen fest|bleibt bei der eingeschlagenen Linie].'] },
    { if: 'ton=="euphemistisch"', t: ['{k} setzt den eingeschlagenen Weg der Fokussierung konsequent fort und prüft weitere Schritte zur Stärkung der Basis.', 'Im Mittelpunkt stehen bei {k} weiterhin [Effizienz, Kostendisziplin und die Konzentration auf das Kerngeschäft|ein schlankes Portfolio und klare Prioritäten|die Stärkung der Basis].', '[In den kommenden Monaten|Im weiteren Jahresverlauf] [will|wird] {k} [das Profil weiter schärfen|das Portfolio weiter bereinigen|die Fokussierung vorantreiben].'] },
    { if: 'ton=="nuechtern"', t: ['Über die Fortschritte berichtet der Vorstand von {k} mit den nächsten Quartalszahlen; eine weitergehende Prognose gibt er derzeit nicht ab.', '{k} richtet die Maßnahmen an messbaren Zielen aus und misst sich an den nächsten Zahlen.', '[Konkrete Ziele|Neue Zahlen|Weitere Angaben] [nennt|veröffentlicht] {k} [mit dem nächsten Quartalsbericht|erst, wenn sie belastbar sind|zum nächsten Berichtstermin].'] },
    { if: 'ton=="gemessen"', t: ['Der Vorstand von {k} wird den Kapitalmarkt über weitere Schritte informieren.', 'Weitere Einzelheiten [nennt|veröffentlicht] {k} mit den nächsten Quartalszahlen.', '[Über den Fortgang|Über die nächsten Schritte|Über den weiteren Verlauf] [unterrichtet|informiert] {k} [zeitnah|zu gegebener Zeit|mit dem nächsten Bericht].'] },
  ],
};

/** Erwartungsänderung (expLine in firmpress.js) und Termin der Quartalszahlen – für Pressemitteilung und Ad-hoc */
const FAKT = {
  exp: [
    'Die Gewinnerwartung [von {k}|für {k}] ändert sich dadurch um {exp.chg}[?exp.eps: auf {exp.eps} je Aktie].',
    '{k} [beziffert|veranschlagt] die Änderung der Gewinnerwartung auf {exp.chg}[?exp.eps:; erwartet werden nun {exp.eps} je Aktie].',
    '[Für die Gewinnerwartung von {k}|Für den erwarteten Gewinn von {k}] bedeutet das [eine Änderung um|eine Verschiebung um] {exp.chg}[?exp.eps: auf {exp.eps} je Aktie].',
  ],
  qin: [
    'Die Quartalszahlen [legt {k} in {qIn} vor|veröffentlicht {k} in {qIn}].',
    '[Den nächsten Quartalsbericht|Das nächste Zahlenwerk] [legt {k} in {qIn} vor|veröffentlicht {k} in {qIn}].',
    'In {qIn} [folgen die Quartalszahlen von {k}|legt {k} die Quartalszahlen vor|öffnet {k} die Bücher].',
  ],
};
Object.assign(PM, FAKT);

// ---------------------------------------------------------------- Beispiele der Mitteilungen (Kernsätze wie firmpress.js core)
const ARTEN = Object.keys(GRUPPE);
function kernBsp(d, art, f, chef) {
  const id = `${f.name} (${f.symbol})`;
  const p = d.one(PRODUKTE), partner = d.one(COMPANIES.filter((c) => c.name !== f.name)).name;
  const m = d.int(5, 900), pc = d.int(1, 40);
  const K = {
    strategy: ['die neue Strategie', `${id} ändert die strategische Ausrichtung: Künftig gilt „Wachstum durch Zukäufe“.`],
    review: ['die Überprüfung durch den Aufsichtsrat', `Nach der Hauptversammlung, auf der die Zustimmung bei ${pc + 50} % lag, hat der Aufsichtsrat von ${id} die Strategie überprüft.`],
    phase: ['die neue Phase', `${id} sieht sich in einer neuen Phase der Unternehmensentwicklung: Wachstum.`],
    investorday: ['unser Plan für die kommenden Jahre', `${id} hat am Investorentag die Ziele für die kommenden Jahre vorgestellt: ein Gewinnwachstum von ${pc} % je Jahr.`],
    guidance: ['die Prognose', `${id} erwartet für das Geschäftsjahr ${2026 + d.int(0, 3)} einen Gewinn je Aktie von ${e2(d.num(1, 3))} bis ${e2(d.num(3, 6))}.`],
    warning: ['die gesenkte Prognose', `${id} erwartet für das laufende Quartal ein schwächeres Ergebnis als bisher angenommen und rechnet nun mit ${e2(d.num(0.5, 2))} Gewinn je Aktie statt ${e2(d.num(2, 4))}.`],
    ceo: ['der Wechsel an der Spitze', `${id} ordnet die Führung neu: ${chef?.name ?? 'eine neue Spitze'} übernimmt den Vorsitz des Vorstands.`],
    kasse: ['die Bestandsaufnahme', `Nach einer Prüfung aller Geschäftsbereiche verbucht ${id} Sonderbelastungen von ${m} Mio. €.`],
    default: ['die Neuordnung der Finanzen', `${id} kann die Zinsen auf die eigenen Anleihen nicht mehr bedienen; die Anleihen werden zu ${pc + 30} % des Nennwerts abgewickelt.`],
    rating: ['die neue Note', `Die Ratingagentur hat die Note von ${id} von BBB auf A angehoben.`],
    umbau_ok: ['der abgeschlossene Umbau', `${id} hat den Umbau abgeschlossen und spart damit ${m} Mio. € je Jahr.`],
    umbau_fail: ['der Stand des Umbaus', `Der Umbau von ${id} bringt nicht die erhofften Ergebnisse; die Kosten liegen bei ${m} Mio. €.`],
    product_announce: ['das neue Produkt', `${id} kündigt „${p}“ an; die Markteinführung ist in ${d.int(5, 40)} Handelstagen geplant.`],
    product_ok: ['der Markterfolg', `${id} meldet einen erfolgreichen Start für „${p}“ mit einem Umsatz von ${m} Mio. €.`],
    product_fail: ['das Ergebnis', `„${p}“ von ${id} bleibt hinter den Erwartungen zurück; die Abschreibung beträgt ${m} Mio. €.`],
    recall: ['der Rückruf', `${id} ruft „${p}“ zurück (${d.int(1000, 90000)} Stück); die Kosten schätzt das Unternehmen auf ${m} Mio. €.`],
    takeover_offer: ['das Angebot', `${id} bietet den Aktionären von ${partner} ${e2(d.num(10, 200))} je Aktie, ein Aufschlag von ${pc} %.`],
    takeover_done: ['der Abschluss der Übernahme', `${id} hat die Übernahme von ${partner} abgeschlossen.`],
    takeover_fail: ['das Scheitern der Übernahme', `Die Übernahme von ${partner} durch ${id} kommt nicht zustande.`],
    spinoff: ['die Abspaltung', `${id} spaltet die Sparte Service ab und bringt sie als ${f.name.split(' ')[0]} Service AG an die Börse.`],
    delist: ['der Abschied von der Börse', `Die Aktie von ${id} wird nicht mehr an der Börse Wiborien gehandelt.`],
    shortreply: ['die Stellungnahme', `${id}: Der Vorstand weist die Vorwürfe von ${d.one(SHORT_HAEUSER)} entschieden zurück.`],
    other: ['die Entscheidung', `${id} informiert über eine Entscheidung des Vorstands.`],
  }[art];
  const exp = d.chance(0.4) ? { chg: sp(d.num(-12, 12), 1), eps: d.chance(0.5) ? e2(d.num(0.5, 6)) : null } : null;
  return { topic: K[0], lead: K[1], back: 'Weitere Einzelheiten folgen.', exp, qIn: art === 'warning' && d.chance(0.6) ? `${d.int(2, 30)} Handelstagen` : null };
}
const POL = { kasse: -1, umbau_ok: 1, umbau_fail: -1, product_announce: 1, product_ok: 1, product_fail: -1, recall: -1, takeover_done: 1, takeover_fail: -1, warning: -1, default: -1, spinoff: 1 };

// ---------------------------------------------------------------- Zwecke
export const FIRMEN = {
  // ==================================================================== Pressemitteilung (vier Absätze)
  /**
   * Daten: {name, symbol, branche, sektor, art (KINDS in firmpress.js), pol (−1/0/1), ton (toneOf), stil|null, chef: {name, weiblich}|null,
   *   topic (Nominativ, z. B. „die neue Strategie“), lead (Kernsatz mit Fakten), back (Hintergrund aus core; nur mit Zahlen verwendet),
   *   exp: {chg: „+3,5 %“, eps: „1,23 €“|null}|null (Änderung der Gewinnerwartung), qIn: „12 Handelstagen“|null (Quartalszahlen), rolle ('target'|'bidder')}
   * Ausgabe: vier Absätze, durch Leerzeilen getrennt. Zahlen nur aus lead/back.
   */
  'firmPress.pm': {
    llm: 'firmPress', label: 'Pressemitteilung einer Firma', len: [300, 1600],
    check: { facts },
    vars: (d) => mitVars(d),
    vorab: ['zwei'],
    rules: PM,
    beispiel(i) {
      const d = wuerfel(i, 'fpm');
      const f = firmaBsp(d);
      const art = d.one(ARTEN);
      const chef = d.chance(0.75) ? vorstandBsp(d) : null;
      const k = kernBsp(d, art, f, chef);
      const pol = POL[art] ?? d.one([-1, 0, 1]);
      // die Richtung der neuen Note passt zur Tonlage der Mitteilung
      if (art === 'rating') k.lead = `Die Ratingagentur hat die Note von ${f.name} (${f.symbol}) ${pol > 0 ? 'von BBB auf A angehoben' : pol < 0 ? 'von A auf BBB gesenkt' : 'bei A bestätigt'}.`;
      return { name: f.name, symbol: f.symbol, branche: f.branche, sektor: f.sector, art, pol, ton: d.one(TOENE), stil: chef?.stil ?? null,
        chef: chef ? { name: chef.name, weiblich: chef.weiblich } : null, topic: k.topic, lead: k.lead, back: k.back, exp: k.exp, qIn: k.qIn, rolle: d.chance(0.3) ? 'target' : 'bidder' };
    },
  },

  // ==================================================================== Ad-hoc-Mitteilung (ein Absatz)
  /** Daten: {name, symbol, branche, sektor, art, pol, adhoc (Kernsatz mit Fakten), exp: {chg, eps|null}|null} */
  'firmPress.adhoc': {
    llm: 'firmPress', label: 'Ad-hoc-Mitteilung einer Firma', len: [100, 650],
    check: { facts },
    vars: (d) => mitVars(d),
    rules: {
      ...FAKT,
      text: ['{adhoc}[?exp: <exp>] <adz>', '{adhoc}[?exp: <exp>] <adz> <adz2>'],
      adz: [
        { if: 'gr=="prognose" | gr=="finanz"', t: ['[Der Vorstand von {k}|{k}] [wird den Kapitalmarkt über den weiteren Verlauf informieren|legt die Einzelheiten mit den nächsten Quartalszahlen vor|nennt weitere Einzelheiten zum nächsten Berichtstermin].', '[Die Auswirkungen auf das Ergebnis|Die Folgen für die Bilanz] von {k} [werden im nächsten Quartalsbericht erläutert|sind in den genannten Werten berücksichtigt|beziffert der Vorstand mit den nächsten Zahlen genauer].'] },
        { if: 'gr=="personal" | gr=="strategie"', t: ['[Der Aufsichtsrat von {k}|Das Kontrollgremium von {k}] hat [der Entscheidung zugestimmt|die Entscheidung mitgetragen|den Schritt gebilligt].', '[Weitere Einzelheiten|Nähere Angaben] [veröffentlicht|nennt] {k} [zu gegebener Zeit|in einer gesonderten Mitteilung|mit den nächsten Quartalszahlen].'] },
        { if: 'gr=="produkt" | gr=="umbau"', t: ['[Über die Folgen für das Geschäft|Über den weiteren Fortgang|Über die nächsten Schritte] [informiert|unterrichtet] {k} [zeitnah|mit den nächsten Quartalszahlen|in gesonderten Mitteilungen].', '{k} [prüft|bewertet] [die Folgen für das laufende Geschäftsjahr|die Auswirkungen auf die Planung] und [informiert|berichtet], sobald [belastbare Zahlen vorliegen|die Prüfung abgeschlossen ist].'] },
        { if: 'gr=="deal"', t: ['[Weitere Einzelheiten|Die Bedingungen im Einzelnen|Die Unterlagen] [veröffentlicht|stellt] {k} [zu gegebener Zeit|in den kommenden Tagen|fristgerecht][ bereit|].', '[Der Vorstand|Der Aufsichtsrat] von {k} [wird eine begründete Stellungnahme abgeben|prüft die Lage sorgfältig|informiert über jeden weiteren Schritt].'] },
        { if: 'gr=="short" | gr=="sonst"', t: ['[Weitere Angaben|Mehr] will {k} [derzeit|vorerst|zu diesem Zeitpunkt] nicht [mitteilen|sagen].', '{k} [legt|wird] [mit den nächsten Quartalszahlen Rechenschaft ab|den Kapitalmarkt auf dem Laufenden halten|weitere Einzelheiten nachreichen].'] },
      ],
      adz2: ['[Die Mitteilung|Diese Mitteilung] von {k} erfolgt [als Pflichtveröffentlichung|nach den Regeln der Börse Wiborien|wegen möglicher Kursrelevanz].', '[Ansprechpartner ist|Rückfragen beantwortet|Fragen beantwortet] [die Abteilung für Investorenbeziehungen|die Pressestelle|das Team für Investorenbeziehungen] von {k}[| unter den bekannten Kontaktdaten].'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'fad');
      const f = firmaBsp(d);
      const art = d.one(ARTEN);
      const k = kernBsp(d, art, f, null);
      return { name: f.name, symbol: f.symbol, branche: f.branche, sektor: f.sector, art, pol: POL[art] ?? 0, adhoc: k.lead, exp: k.exp };
    },
  },

  // ==================================================================== Analystenreaktion (zwei Sätze)
  /** Daten: analystreact.js assess() – {house, name, rating, prevRating, target, prevTarget, chgPct, viewPct, last, phase, cred, why, offer} */
  analystReact: {
    llm: 'analystReact', label: 'Reaktion eines Analysehauses', len: [120, 420],
    check: { facts },
    vars(d) {
      const RANK = { Verkaufen: 0, Halten: 1, Kaufen: 2 };
      const c = Number(d.chgPct) || 0;
      const nb = (x) => String(x).replace(/ /g, ' ');
      return { ...firmaVars(d.name), runter: !d.offer && c <= -0.5, rauf: !d.offer && c >= 0.5, gleich: !d.offer && Math.abs(c) < 0.5, offerRauf: !!d.offer && c > 0, offerGleich: !!d.offer && c <= 0,
        same: d.rating === d.prevRating, besser: RANK[d.rating] > RANK[d.prevRating], ueber: (Number(d.viewPct) || 0) >= 0,
        misstrauen: d.cred != null && d.cred < 0.5, krise: !(d.cred != null && d.cred < 0.5) && (d.phase === 'krise' || d.phase === 'niedergang') && d.rating === 'Halten',
        wachstum: !(d.cred != null && d.cred < 0.5) && d.phase === 'wachstum' && d.rating === 'Kaufen' && c >= 0,
        fx: { t: nb(e2(d.target)), pt: nb(e2(d.prevTarget)), c: nb(sp(c, 1)), v: nb(ap(d.viewPct, 1)), last: nb(e2(d.last)) } };
    },
    rules: {
      text: ['<s1> <s2>.'],
      s1: [
        { if: 'runter', t: ['{house} senkt das Kursziel für {name} {why} von {fx.pt} auf {fx.t} ({fx.c}).', '{house} [nimmt|schraubt] das Kursziel für {name} {why} [zurück|herunter]: [von {fx.pt} auf {fx.t}|{fx.t} statt bisher {fx.pt}] ({fx.c}).', '[Weniger Zutrauen|Gedämpfte Erwartungen] {why}: {house} [kappt|senkt] das Kursziel für {name} auf {fx.t} (bisher {fx.pt}, {fx.c}).'] },
        { if: 'rauf', t: ['{house} hebt das Kursziel für {name} {why} von {fx.pt} auf {fx.t} an ({fx.c}).', '{house} [traut {name} {why} mehr zu|zeigt sich {why} zuversichtlicher für {name}] und [setzt das Kursziel auf {fx.t} herauf|hebt das Kursziel von {fx.pt} auf {fx.t} an] ({fx.c}).', '[Mehr Zutrauen|Höhere Erwartungen] {why}: {house} [erhöht|hebt] das Kursziel für {name} auf {fx.t} (bisher {fx.pt}, {fx.c}).'] },
        { if: 'gleich', t: ['{house} bestätigt {why} das Kursziel von {fx.t} für {name}.', '{house} [bleibt {why} beim Kursziel von {fx.t} für {name}|hält {why} für {name} am Kursziel von {fx.t} fest].', { if: 'same', t: '[Keine Änderung|Alles beim Alten] {why}: {house} [sieht|belässt] das Kursziel für {name} [weiter bei|bei] {fx.t}.' }] },
        { if: 'offerRauf', t: ['{house} setzt das Kursziel für {name} auf {fx.t} herauf {why}: Der gebotene Preis bildet nun die Untergrenze.', '{why|cap} [hebt|setzt] {house} das Kursziel für {name} auf {fx.t} – [der gebotene Preis gilt als Untergrenze|unter den Angebotspreis dürfte die Aktie kaum fallen].'] },
        { if: 'offerGleich', t: ['{house} belässt das Kursziel für {name} {why} bei {fx.t}: Der gebotene Preis bildet nun die Untergrenze.', '{why|cap} [belässt|sieht] {house} das Kursziel für {name} bei {fx.t} – [der gebotene Preis gilt als Untergrenze|das Angebot setzt den Rahmen].'] },
      ],
      s2: ['<einst>: <abstand><notiz>'],
      einst: [
        { if: 'same', t: ['[Die Einstufung|Die Empfehlung|Das Votum] bleibt [bei|unverändert bei] „{rating}“', '[Das Haus|{house}] bleibt bei „{rating}“', '[An der Einstufung|An der Empfehlung|Am Votum] „{rating}“ [ändert sich nichts|hält das Haus fest|rüttelt das Haus nicht]', 'Die Empfehlung lautet weiter „{rating}“'] },
        { if: '!same & besser', t: ['Die Einstufung steigt von „{prevRating}“ auf „{rating}“', '[Das Haus|{house}] [stuft die Aktie von „{prevRating}“ auf „{rating}“ herauf|hebt die Aktie von „{prevRating}“ auf „{rating}“ an]'] },
        { if: '!same & !besser', t: ['Die Einstufung sinkt von „{prevRating}“ auf „{rating}“', '[Das Haus|{house}] stuft die Aktie von „{prevRating}“ auf „{rating}“ [herab|zurück]'] },
      ],
      abstand: [
        { if: 'ueber', t: ['Das neue Kursziel liegt {fx.v} über dem Kurs von {fx.last}', '[Das Ziel|Das Kursziel] liegt {fx.v} über dem [aktuellen|letzten] Kurs von {fx.last}', 'Bis zum Kursziel [fehlen|sind es] {fx.v} [vom|ab dem] Kurs von {fx.last}', '[Gegenüber dem|Vom] [letzten|aktuellen] Kurs von {fx.last} [sieht das Haus|bleibt] {fx.v} Luft nach oben'] },
        { if: '!ueber', t: ['Das neue Kursziel liegt {fx.v} unter dem Kurs von {fx.last}', 'Das Kursziel liegt {fx.v} unter dem [aktuellen|letzten] Kurs von {fx.last}', 'Der Kurs von {fx.last} liegt [damit|somit] {fx.v} über dem Kursziel', '[Vom|Gegenüber dem] [letzten|aktuellen] Kurs von {fx.last} sieht das Haus {fx.v} Rückschlagspotenzial'] },
      ],
      notiz: [
        { if: 'misstrauen', t: ['; den Zusagen des Vorstands traut das Haus nach verfehlten Prognosen nur bedingt', '; [nach verfehlten Prognosen|nach mehreren Enttäuschungen] [bleibt das Haus bei Zusagen des Vorstands skeptisch|traut das Haus dem Vorstand nur bedingt]'] },
        { if: 'krise', t: ['; wegen der schwierigen Lage bleibt das Haus vorsichtig', '; [die schwierige Lage der Firma|die angespannte Lage] [mahnt zur Vorsicht|hält das Haus vorsichtig]'] },
        { if: 'wachstum', t: ['; das Wachstum der Firma spricht aus Sicht des Hauses für die Aktie', '; [das Wachstum|der Wachstumskurs] [spricht aus Sicht des Hauses für die Aktie|überzeugt das Haus]'] },
        { if: '!misstrauen & !krise & !wachstum', t: ['', '', '; [das Haus verweist auf|als Grund nennt das Haus] [die Lage in der Branche|die jüngste Mitteilung|die Aussichten für die kommenden Quartale|die Bewertung im Branchenvergleich|die jüngsten Quartalszahlen]'] },
      ],
    },
    beispiel(i) {
      const d = wuerfel(i, 'ar');
      const f = firmaBsp(d);
      const R = ['Verkaufen', 'Halten', 'Kaufen'];
      // stimmige Werte: Abstand zum Kurs passt zur Einstufung, die alte Einstufung liegt höchstens eine Stufe daneben
      const prev = d.num(5, 320), chg = d.one([d.num(-25, -0.5, 1), d.num(0.5, 25, 1), 0]);
      const target = Math.round(prev * (1 + chg / 100) * 100) / 100;
      const ri = d.int(0, 2), rating = R[ri], prevRating = R[Math.max(0, Math.min(2, ri + d.one([-1, 0, 0, 1])))];
      const view = [d.num(-30, -3), d.num(-8, 12), d.num(5, 40)][ri];
      const last = Math.round(target / (1 + view / 100) * 100) / 100;
      return { house: d.one(HAEUSER), name: f.name, rating, prevRating, target, prevTarget: prev, chgPct: chg, viewPct: Math.round((target / last - 1) * 1000) / 10, last,
        phase: d.one(['wachstum', 'reife', 'krise', 'niedergang', 'start']), cred: d.chance(0.3) ? d.num(0.2, 0.9) : null,
        ...(() => { const offer = d.chance(0.1); return { offer, why: offer ? 'nach dem Übernahmeangebot' : chg > 0 ? d.one(['nach dem Produkterfolg', 'nach dem Wechsel an der Spitze', 'nach der neuen Bonitätsnote']) : chg < 0 ? d.one(['nach der Gewinnwarnung', 'nach dem Kassensturz', 'nach der neuen Bonitätsnote']) : d.one(['nach dem Wechsel an der Spitze', 'nach der neuen Bonitätsnote', 'nach dem Kassensturz']) }; })() };
    },
  },

  // ==================================================================== Leerverkäufer-Studie (Zusammenfassung)
  /** Daten: {house, name, kind ('bilanz'|'produkt'|'schulden'), these, punkte: [{k, text}] (npcshort #points), abschlag (%)} – ohne verborgene Wahrheit */
  'npcShort.studie': {
    llm: 'npcShort', label: 'Leerverkäufer-Studie (Zusammenfassung)', len: [160, 900],
    check: { facts },
    vars(d) {
      const P = Object.fromEntries((d.punkte ?? []).map((p) => [p.k, String(p.text)]));
      const ev = [];
      if (P.rating) ev.push(`eine Bonität von ${P.rating}`);
      if (P.lev) ev.push(`eine Nettoverschuldung vom ${P.lev}en des operativen Ergebnisses`);
      if (P.pe) ev.push(`ein KGV von ${P.pe.replace(/ \((.*)\)$/, ' bei $1 in der Branche')}`);
      if (P.cred) ev.push(`eine Glaubwürdigkeit des Vorstands von ${P.cred}`);
      if (P.umbau) ev.push('einen noch nicht abgeschlossenen Umbau');
      if (P.phase) ev.push('ein Geschäft im Niedergang');
      return { ...firmaVars(d.name), belege: ev, hatBelege: ev.length > 0, art: ['bilanz', 'produkt', 'schulden'].includes(d.kind) ? d.kind : 'bilanz' };
    },
    rules: {
      text: ['<these> <beleg> <schluss>', '<these> <beleg> <zweifel> <schluss>'],
      these: [
        { if: 'art=="bilanz"', t: ['{house} bezweifelt, dass die Zahlen von {name} die Lage richtig wiedergeben.', '{house} wirft {name} vor, die Lage in der Bilanz [zu freundlich|zu rosig|geschönt] darzustellen.', '[Schwere Vorwürfe|Harte Kritik|Ein frontaler Angriff] von {house}: [Die Bilanz von {name} zeige ein zu rosiges Bild|Die Zahlen von {name} hielten einer genauen Prüfung nicht stand].'] },
        { if: 'art=="produkt"', t: ['{house} hält das Produktgeschäft von {name} für schwächer, als der Markt annimmt.', '{house} [zweifelt an [dem Erfolg der Produkte|der Zugkraft des Produktgeschäfts] von {name}|stellt [den Erfolg der Produkte|die Zugkraft des Produktgeschäfts] von {name} infrage].', '[Schwere Vorwürfe|Harte Kritik|Ein frontaler Angriff] von {house}: [Das Produktgeschäft von {name} sei überschätzt|Die Produkte von {name} verkauften sich schlechter als dargestellt].'] },
        { if: 'art=="schulden"', t: ['{house} sieht {name} durch die Schulden stärker belastet, als es die Bewertung zeigt.', '{house} [hält|sieht] die Schuldenlast von {name} [für unterschätzt|als das eigentliche Risiko].', '[Schwere Vorwürfe|Harte Kritik|Ein frontaler Angriff] von {house}: [Die Schulden von {name} würden unterschätzt|{name} stehe finanziell schwächer da, als die Bewertung zeigt].'] },
      ],
      beleg: [
        { if: 'hatBelege', t: ['Die Studie [verweist|stützt sich] [bei {name}|im Fall von {name}] auf {belege|liste}.', '[Als Belege nennt {house}|Gestützt wird die These von {house} auf|{house} führt an:] {belege|liste}.', '[Bei {name}|Im Fall von {name}] nennt das Haus [als Warnzeichen|als Belege] {belege|liste}.'] },
        { if: '!hatBelege', t: ['Belastbare Kennzahlen nennt die Studie von {house} kaum; sie stützt sich vor allem auf Gespräche mit Branchenkennern.', '[Harte Zahlen|Belastbare Belege] [liefert die Studie kaum|bleibt das Haus weitgehend schuldig]; sie beruft sich auf [Gespräche in der Branche|Hinweise aus dem Umfeld der Firma|eigene Recherchen].'] },
      ],
      zweifel: ['[Ob die Vorwürfe gegen {name} zutreffen|Ob {house} mit der Kritik an {name} recht behält|Wie stichhaltig die Studie zu {name} ist], [werden die nächsten Quartalszahlen zeigen|lässt sich von außen kaum prüfen|ist offen|muss sich erst erweisen].'],
      schluss: [
        { if: 'art=="bilanz"', t: ['[Das Haus|{house}] erwartet, dass die nächsten Quartalszahlen von {name} hinter den Erwartungen zurückbleiben, und [hält eine Position auf fallende Kurse|setzt auf fallende Kurse|ist entsprechend auf fallende Kurse positioniert].', '{house} rechnet [bei {name}|für {name}] mit [einer Enttäuschung|schwachen Zahlen|einem Rückschlag] [im nächsten Quartal|beim nächsten Bericht|in den kommenden Quartalen] und setzt auf fallende Kurse.'] },
        { if: 'art=="produkt"', t: ['[Das Haus|{house}] rechnet bei {name} mit [enttäuschenden Quartalen|schwachen Verkaufszahlen|sinkenden Erlösen] und [hält eine Position auf fallende Kurse|setzt auf fallende Kurse|ist entsprechend auf fallende Kurse positioniert].', '{house} erwartet [bei {name}|für {name}] [schwächere Erlöse|einen Rückschlag im Produktgeschäft|enttäuschende Verkaufszahlen] und [hält|hat] eine Position auf fallende Kurse.'] },
        { if: 'art=="schulden"', t: ['[Das Haus|{house}] rechnet damit, dass Zinsen und Tilgung [die nächsten Quartale von {name} belasten|bei {name} das Ergebnis drücken], und [hält eine Position auf fallende Kurse|setzt auf fallende Kurse|ist entsprechend auf fallende Kurse positioniert].', '{house} [erwartet|rechnet damit], dass [die Zinslast das Ergebnis von {name} drückt|Zinsen und Tilgung das Ergebnis von {name} belasten|die Finanzierung {name} teurer zu stehen kommt als gedacht], und setzt auf fallende Kurse.'] },
      ],
    },
    beispiel(i) {
      const d = wuerfel(i, 'sr');
      const f = firmaBsp(d);
      const pts = [];
      if (d.chance(0.6)) pts.push({ k: 'rating', text: d.one(['BBB', 'BB', 'B', 'A']) });
      if (d.chance(0.6)) pts.push({ k: 'lev', text: `${String(d.num(1, 6, 1)).replace('.', ',')}-fach` });
      if (d.chance(0.5)) pts.push({ k: 'pe', text: `${String(d.num(8, 40, 1)).replace('.', ',')} (${d.int(10, 25)})` });
      if (d.chance(0.5)) pts.push({ k: 'cred', text: `${d.int(20, 90)} von 100` });
      if (d.chance(0.2)) pts.push({ k: 'umbau', text: 'Umbau läuft' });
      if (d.chance(0.15)) pts.push({ k: 'phase', text: 'Niedergang' });
      return { house: d.one(SHORT_HAEUSER), name: f.name, kind: d.one(['bilanz', 'produkt', 'schulden']), these: 'These', punkte: pts, abschlag: d.num(2, 10, 1) };
    },
  },

  // ==================================================================== Schlagzeile: Gewinnwarnung aus der Branchenlage
  /** Daten: {firma, branche, sektor} – Schlagzeile ohne Zahlen */
  'npcRss.warnung': {
    label: 'Schlagzeile: gesenkter Ausblick (Branchenlage)', len: [40, 150],
    check: { facts: (d) => JSON.stringify(d) },
    vars: (d) => ({ ...firmaVars(d.firma) }),
    rules: {
      text: [
        '{firma} senkt den Ausblick: [Das Management|Der Vorstand|Die Führung] erwartet ein langsameres Wachstum als bisher',
        '{firma} [nimmt den Ausblick zurück|wird vorsichtiger|dämpft die Erwartungen]: [Die Lage in der Branche {branche} belastet|Gegenwind aus der Branche {branche}|Die Branche {branche} schwächelt]',
        '[Gegenwind für|Dämpfer bei|Vorsicht bei] {firma}: [Wachstumsziele gesenkt|Ausblick zurückgenommen|langsameres Wachstum erwartet]',
        '{firma} [rechnet mit weniger Wachstum|rechnet mit einem zäheren Geschäft|erwartet schwächere Quartale] – [die Branche {branche} kühlt ab|Grund ist die Lage in der Branche {branche}]',
      ],
    },
    beispiel(i) { const d = wuerfel(i, 'rssw'); const f = firmaBsp(d); return { firma: f.name, branche: f.branche, sektor: f.sector }; },
  },
};
