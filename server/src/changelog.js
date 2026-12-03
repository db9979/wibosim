// Änderungsprotokoll für Spieler („Was ist neu?“). Neueste Version zuerst.
// Beim Veröffentlichen einer neuen Version: Eintrag oben ergänzen und package.json-Version anheben.
// type: neu | besser | fix
export const CHANGELOG = [
  {
    version: '0.9.0', date: '2026-12-03', title: 'Politik, neue Anlageklassen und klügere Nachrichten',
    items: [
      { type: 'neu', text: 'Politik: Parteien gründen, wählen, Koalitionen, Ministerien, Misstrauensvotum, Lobbyregister und Staatshaushalt mit Rating.' },
      { type: 'neu', text: 'Gesetzgebung in Stufen: Lesung, Ausschuss, Abstimmung, Länderkammer und Verfassungsgericht – der Markt preist jede Stufe ein. Eigene Vorlagen mit Mitzeichnern.' },
      { type: 'neu', text: 'Neue Anlageklassen: Staatsanleihen (2 und 10 Jahre) mit Zinskurve und Kupon, Rohöl, Gold und US-Dollar.' },
      { type: 'neu', text: 'Unternehmensereignisse: Übernahmeangebote zum Andienen, Kapitalerhöhungen, Aktienrückkäufe und Pharmastudien.' },
      { type: 'neu', text: 'Szenario-Saisons: Zinswende, KI-Blase, Energiekrise, Rezession, Schuldenkrise.' },
      { type: 'neu', text: 'Frühindikatoren (Einkaufsmanagerindex, Klimaindex) und Lieferketten: Schocks springen auf andere Branchen über.' },
      { type: 'neu', text: 'Clans mit gemeinsamen Fonds und K.-o.-Turniere.' },
      { type: 'besser', text: 'Nachrichten werden viel genauer ausgewertet: Themen wie Ölpreis, Zinsen, Inflation, Dollar, Gold, Zölle und Krisen wirken direkt auf die passenden Märkte. Verneinungen („keine Rezession“) werden erkannt, doppelte Meldungen wirken schwächer. Unter jeder Meldung zeigt „Warum?“ die Begründung.' },
      { type: 'neu', text: 'Optional bewertet ein Sprachmodell die Meldungen (falls vom Betreiber eingerichtet).' },
      { type: 'neu', text: 'Hell- und Dunkelmodus (oder automatisch nach Systemeinstellung).' },
      { type: 'neu', text: 'Versionsnummer und dieses Änderungsprotokoll; das Spiel lädt sich nach einem Update selbst neu.' },
      { type: 'besser', text: 'Ordermaske: Gebührenschätzung unterscheidet Maker und Taker; bedingte Orders außerhalb des Handels werden als „vorgemerkt“ angezeigt.' },
    ],
  },
  {
    version: '0.3.0', date: '2026-12-03', title: 'Echtzeit-Börse',
    items: [
      { type: 'neu', text: 'Echter Handelstag mit Vorbörse, Eröffnungs- und Schlussauktion sowie Volatilitätsunterbrechungen.' },
      { type: 'neu', text: 'Neue Ordertypen: Stop, Stop-Limit, Trailing Stop, OCO und zeitlich begrenzte Orders.' },
      { type: 'neu', text: 'Parlament mit Abstimmungen über Gesetze, die Branchen bewegen.' },
      { type: 'neu', text: 'Battles gegen andere Spieler, Ligen, Erfolge, Community-Funktionen und Ereigniskalender.' },
    ],
  },
  {
    version: '0.2.0', date: '2026-12-03', title: 'Leerverkauf und Quartalszahlen',
    items: [
      { type: 'neu', text: 'Leerverkauf mit Margin, Quartalszahlen der Unternehmen, Handelsunterbrechungen und Börsenaufsicht.' },
      { type: 'besser', text: 'Bessere Darstellung auf dem Handy.' },
    ],
  },
  {
    version: '0.1.0', date: '2026-12-03', title: 'Erste spielbare Version',
    items: [{ type: 'neu', text: 'Börsenspiel mit Orderbuch, Wirtschaft, Zentralbank und echten Nachrichten.' }],
  },
];
