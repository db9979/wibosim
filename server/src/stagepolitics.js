// Politik-Texte (Team Bühne): Debattenbeiträge zu Gesetzesvorlagen (Rede und Gegenrede), Regierungserklärung der
// Koalition und Wahlkampfaussagen der Spitzenkandidaten. Alles erst als regelbasierte Vorlage aus den Spieldaten,
// das Sprachmodell darf nur umformulieren (stage.js tauscht den Text später aus).
// Sprecher sind immer computergesteuerte Figuren (Fraktionen, Ministerien, Regierungssprecher) – nie Spieler:
// Niemandem werden Worte in den Mund gelegt, die er nicht selbst geschrieben hat.
import { NPC_PARTIES, NPC_FIRST, NPC_LAST, SECTORS, MINISTRIES, BILLS } from './world.js';
import { supportOf } from './government.js';
import { offRender } from './offtext/index.js';

/** kleiner, stabiler Hash für reproduzierbare Auswahl (gleiche Vorlage → gleicher Sprecher, gleiche Formulierung) */
export function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pickH = (arr, seed) => arr[hash(seed) % arr.length];
/** Name einer computergesteuerten Politikerin bzw. eines Politikers (fiktiv, aus world.js) */
export const npcName = (seed) => `${pickH(NPC_FIRST, `${seed}|v`)} ${pickH(NPC_LAST, `${seed}|n`)}`;

const pct = (x, d = 1) => `${(Math.round(x * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: d })} %`;
const secName = (k) => SECTORS[k]?.name ?? k;
const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a.at(-1)}`);

/** Gewinner und Verlierer einer Vorlage (Branchen nach Wirkung) */
export function billSides(bill) {
  const eff = Object.entries(bill.effects ?? {}).sort((a, b) => b[1] - a[1]);
  return { winners: eff.filter(([, v]) => v > 0).slice(0, 3).map(([k]) => secName(k)), losers: eff.filter(([, v]) => v < 0).reverse().slice(0, 3).map(([k]) => secName(k)) };
}

/** Wer spricht für, wer gegen die Vorlage? Fraktionen im Parlament nach Zustimmung (nur computergesteuerte Parteien) */
export function billSpeakers(g, e) {
  const gov = g.gov;
  const coal = new Set(gov?.coalition?.parties ?? []);
  const agenda = !!gov?.coalition?.agenda?.includes(e.bill.id);
  const seated = NPC_PARTIES.filter((p) => (gov?.seats?.[p.id] ?? 0) > 0);
  const pool = seated.length >= 2 ? seated : NPC_PARTIES;
  const ranked = pool.map((p) => ({ p, s: supportOf(p, e.bill, { gov: coal.has(p.id), agenda }) })).sort((a, b) => b.s - a.s);
  const proP = ranked[0].p, conP = ranked.at(-1).p === proP ? ranked[1].p : ranked.at(-1).p;
  let pro = { name: npcName(`${e.id}|${proP.id}`), party: proP.id, short: proP.short, role: `${proP.short}-Fraktion` };
  // Vorhaben aus dem Koalitionsvertrag: das zuständige Ministerium spricht (sofern nicht von einem Spieler geführt)
  if (agenda && gov?.ministers?.length) {
    const secs = Object.keys(e.bill.effects ?? {});
    const m = gov.ministers.find((x) => !x.pid && MINISTRIES.find((y) => y.id === x.ministry)?.sectors.some((s) => secs.includes(s)));
    const party = m && NPC_PARTIES.find((p) => p.id === m.partyId);
    if (m && party) pro = { name: m.name, party: party.id, short: party.short, role: MINISTRIES.find((y) => y.id === m.ministry).name };
  }
  const contra = { name: npcName(`${e.id}|${conP.id}`), party: conP.id, short: conP.short, role: `${conP.short}-Fraktion` };
  return { pro, contra };
}

const PRO_AXIS = {
  markt: ['Wer Wachstum will, muss Unternehmen Luft zum Atmen lassen.', 'Wiborien braucht weniger Bremsen und mehr Tempo.', 'Freie Märkte schaffen Arbeitsplätze – nicht Formulare.'],
  staat: ['Ein starker Staat lässt niemanden zurück.', 'Gute Politik investiert dort, wo der Markt allein nicht hinkommt.', 'Wir übernehmen Verantwortung für das ganze Land.'],
  oeko: ['Klimaschutz ist die Wirtschaftspolitik der Zukunft.', 'Wer heute in saubere Technik investiert, gewinnt morgen.', 'Unsere Kinder sollen ein lebenswertes Wiborien erben.'],
};
const CON_AXIS = {
  markt: ['Diese Vorlage hilft wenigen und belastet viele.', 'Der Markt regelt nicht alles – schon gar nicht gerecht.', 'Deregulierung um jeden Preis ist kein Konzept.'],
  staat: ['Noch mehr Staat macht Wiborien nicht reicher, nur langsamer.', 'Wieder einmal soll der Staat es richten – auf Kosten der Steuerzahler.', 'Gut gemeint ist noch lange nicht gut gemacht.'],
  oeko: ['Klimaschutz ja – aber nicht mit dem Holzhammer.', 'Diese Vorlage gefährdet Arbeitsplätze in der Industrie.', 'Wer die Wirtschaft überfordert, hilft am Ende auch dem Klima nicht.'],
};

/** Vorlage für Rede (pro) oder Gegenrede (contra) – nur Fakten aus der Vorlage */
export function billSpeechTemplate(e, side, variant = '') {
  const b = e.bill;
  const seed = `${e.id}|${side}${variant ? `|${variant}` : ''}`;
  const { winners, losers } = billSides(b);
  const repeal = !!b.repeals;
  const cost = Number(b.cost) || 0;
  const t = [];
  if (side === 'pro') {
    t.push(repeal ? `Dieses Gesetz hat seinen Zweck nicht erfüllt – die ${b.title} ist der ehrliche Schritt.` : `„${b.title}“ ist überfällig.`);
    t.push(pickH(PRO_AXIS[b.axis] ?? PRO_AXIS.staat, seed));
    if (winners.length) t.push(`Gewinnen werden vor allem ${list(winners)}.`);
    if (cost > 0) t.push(`Die Kosten von ${pct(cost, 2)} des BIP im Jahr sind gut angelegtes Geld.`);
    else if (cost < 0) t.push('Und ganz nebenbei entlastet die Vorlage den Haushalt.');
    t.push(pickH(['Ich bitte um Ihre Zustimmung.', 'Stimmen Sie mit Ja.', 'Lassen Sie uns das jetzt beschließen.'], `${seed}|end`));
  } else {
    t.push(pickH(CON_AXIS[b.axis] ?? CON_AXIS.staat, seed));
    if (losers.length) t.push(`Die Rechnung zahlen ${list(losers)}.`);
    else if (winners.length) t.push(`Profitieren würden nur ${list(winners)} – wo bleibt der Rest des Landes?`);
    if (cost > 0) t.push(`Und wer bezahlt ${pct(cost, 2)} des BIP – Jahr für Jahr?`);
    if ((b.legal ?? 0) >= 0.3) t.push('Verfassungsrechtlich steht die Vorlage zudem auf wackligen Beinen.');
    t.push(pickH(['Wir stimmen dagegen.', 'Meine Fraktion lehnt das ab.', 'So nicht – wir sagen Nein.'], `${seed}|end`));
  }
  return t.join(' ');
}

/** Datenblock zur Vorlage für das Sprachmodell (nur Spieldaten) */
export function billFacts(e) {
  const b = e.bill;
  const eff = Object.entries(b.effects ?? {}).map(([k, v]) => `${secName(k)} ${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} % Gewinnwirkung`).join(', ') || 'keine direkte Branchenwirkung';
  const macro = Object.entries(b.macro ?? {}).filter(([, v]) => v).map(([k, v]) => `${{ gdp: 'Wachstum', inflation: 'Inflation', unemployment: 'Arbeitslosigkeit' }[k] ?? k} ${v > 0 ? '+' : ''}${v} Pkt.`).join(', ') || 'keine';
  return `Vorlage: „${b.title}“${b.repeals ? ' (Aufhebung eines geltenden Gesetzes)' : ''}
Politische Richtung: ${{ markt: 'Markt & Wirtschaft', staat: 'Staat & Soziales', oeko: 'Ökologie' }[b.axis] ?? b.axis}
Wirkung auf Branchen: ${eff}
Makrowirkung: ${macro}
Haushalt: ${b.cost ? `${b.cost > 0 ? 'kostet' : 'bringt'} ${Math.abs(b.cost)} % des BIP pro Jahr` : 'haushaltsneutral'}
Rechtliches Risiko: ${Math.round((b.legal ?? 0) * 100)} %
Herkunft: ${{ agenda: 'Koalitionsvertrag', player: 'von Spielern eingebracht', news: 'aktuelles Thema in den Nachrichten', catalog: 'Parlamentsinitiative' }[e.source] ?? 'Parlament'}`;
}

/**
 * Weitere Fraktionen (bis zu zwei, nach Sitzen): Haltung nach supportOf – so hat die Debatte drei bis vier Beiträge.
 * used: Parteien, die schon sprechen.
 */
export function billMoreSpeakers(g, e, used) {
  const gov = g.gov;
  const coal = new Set(gov?.coalition?.parties ?? []);
  const agenda = !!gov?.coalition?.agenda?.includes(e.bill.id);
  return NPC_PARTIES.filter((p) => (gov?.seats?.[p.id] ?? 0) > 0 && !used.has(p.id))
    .sort((a, b) => (gov.seats[b.id] ?? 0) - (gov.seats[a.id] ?? 0) || a.id.localeCompare(b.id)).slice(0, 2)
    .map((p) => {
      const s = supportOf(p, e.bill, { gov: coal.has(p.id), agenda });
      return { name: npcName(`${e.id}|${p.id}`), party: p.id, short: p.short, role: `${p.short}-Fraktion`, side: s >= 0.5 ? 'pro' : 'contra', support: Math.round(s * 100) / 100 };
    });
}
const LEAD = {
  pro: [[0.75, 'Wir tragen diese Vorlage aus voller Überzeugung mit.'], [0, 'Wir stimmen zu – auch wenn uns nicht jedes Detail gefällt.']],
  contra: [[0.25, 'Im Grundsatz verstehen wir das Anliegen, aber so geht es nicht.'], [0, 'Diese Vorlage lehnen wir entschieden ab.']],
};
/** Beitrag einer weiteren Fraktion: Einstieg nach Stärke der Haltung, dann Rede bzw. Gegenrede mit eigener Formulierung */
export function moreSpeechTemplate(e, sp) {
  const lead = sp.side === 'pro' ? LEAD.pro.find(([min]) => sp.support >= min)[1] : LEAD.contra.find(([min]) => sp.support >= min)[1];
  const body = billSpeechTemplate(e, sp.side, sp.party).split(/(?<=[.!?])\s+/);
  return [lead, ...body.slice(1)].join(' ');
}

/** Rede aus dem Offline-Bestand (offtext/, Gebiet B) – null, wenn nichts Passendes entsteht (dann gilt die Vorlage) */
export function offSpeech(g, e, side, { support, key = side, partei } = {}) {
  const b = e.bill;
  const { winners, losers } = billSides(b);
  return offRender(g, 'stagePolitics.rede', { seite: side, titel: b.title, aufhebung: !!b.repeals, achse: b.axis, gewinner: winners, verlierer: losers, kosten: Number(b.cost) || 0, rechtlich: (b.legal ?? 0) >= 0.3, ...(Number.isFinite(support) ? { support } : {}), ...(partei ? { partei } : {}) }, { key: `${e.id}|${key}` })?.text ?? null;
}
/** Regierungserklärung aus dem Offline-Bestand (null = Vorlage) */
export function offDeclaration(g) {
  const gov = g.gov, c = gov?.coalition;
  if (!c) return null;
  const bud = gov.budget ?? {};
  return offRender(g, 'stagePolitics.erklaerung', { parteien: c.parties.map((id) => gov.party(id)?.short ?? id), achse: Object.entries(c.pos ?? {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]?.[0] ?? 'staat',
    vorhaben: (c.agenda ?? []).map((id) => BILLS.find((b) => b.id === id)?.title).filter(Boolean), ...(Number.isFinite(bud.debt) ? { schulden: Math.round(bud.debt) } : {}), ...(bud.rating ? { rating: bud.rating } : {}) }, { key: `decl|${c.formedAt}` })?.text ?? null;
}
/** Wahlaufruf aus dem Offline-Bestand (null = Vorlage) */
export function offPledge(g, party) {
  const ax = Object.entries(party.pos ?? {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0] ?? ['staat', 0.5];
  const m = g.econ?.publicMacro?.() ?? {};
  return offRender(g, 'stagePolitics.wahlaufruf', { short: party.short, achse: ax[0], pos: ax[1] >= 0, inflation: Number(m.inflation) || 0, arbeitslosigkeit: Number(m.unemployment) || 0, flaute: Number(m.gdp) < 0.5 }, { key: `pledge|${party.id}|${g.season?.n}` })?.text ?? null;
}

/** Debatte zu einer Vorlage anlegen (Vorlagen sofort, Sprecher fest): Rede, Gegenrede und bis zu zwei weitere Fraktionen */
export function billDebate(g, e) {
  const sp = billSpeakers(g, e);
  const more = billMoreSpeakers(g, e, new Set([sp.pro.party, sp.contra.party]));
  return {
    pro: { ...sp.pro, text: offSpeech(g, e, 'pro', { partei: sp.pro.short }) ?? billSpeechTemplate(e, 'pro'), by: 'vorlage' },
    contra: { ...sp.contra, text: offSpeech(g, e, 'contra', { partei: sp.contra.short }) ?? billSpeechTemplate(e, 'contra'), by: 'vorlage' },
    more: more.map((x) => ({ ...x, text: offSpeech(g, e, x.side, { support: x.support, key: x.party, partei: x.short }) ?? moreSpeechTemplate(e, x), by: 'vorlage' })),
  };
}
/** alle Beiträge in Redereihenfolge (ältere Debatten ohne „more“ eingeschlossen) */
export const debateSpeeches = (d) => [d?.pro, d?.contra, ...(d?.more ?? [])].filter((x) => x?.text);
/** Meldungstext zur Debatte: je Beitrag Sprecher, Fraktion und Rede */
export function debateNewsText(d) {
  return debateSpeeches(d).map((x) => `${x.name} (${x.short ?? x.role}): „${x.text}“`).join(' ');
}

// ---------------------------------------------------------------- Regierungserklärung
const POS_LINE = {
  markt: ['Wir entlasten Unternehmen und schaffen Raum für Investitionen.', 'Wir setzen auf Wettbewerb und solide Finanzen.'],
  staat: ['Wir stärken den sozialen Zusammenhalt und investieren in das ganze Land.', 'Niemand soll den Wandel allein schultern müssen.'],
  oeko: ['Wir machen Wiborien zum Vorreiter beim Klimaschutz.', 'Saubere Energie wird zum Standortvorteil.'],
};

export function declarationSpeaker(g) {
  const c = g.gov?.coalition;
  if (!c) return null;
  // Regierungschef/in ist ein Spieler: dann spricht die Regierungssprecherin bzw. der Regierungssprecher
  if (c.headPid) return { name: npcName(`decl|${c.formedAt}`), role: `Regierungssprecher/in (im Auftrag von ${c.head})`, party: c.leader, short: g.gov.party(c.leader)?.short ?? null };
  return { name: c.head, role: 'Regierungschef/in', party: c.leader, short: g.gov.party(c.leader)?.short ?? null };
}

export function declarationTemplate(g) {
  const gov = g.gov, c = gov.coalition;
  const names = c.parties.map((id) => gov.party(id)?.short ?? id);
  const agenda = (c.agenda ?? []).map((id) => BILLS.find((b) => b.id === id)?.title).filter(Boolean);
  const axis = Object.entries(c.pos ?? {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]?.[0] ?? 'staat';
  const bud = gov.budget ?? {};
  const t = [];
  t.push(`${names.length > 1 ? `Die Koalition aus ${list(names)}` : `Die Regierung der ${names[0]}`} übernimmt Verantwortung für Wiborien.`);
  t.push(pickH(POS_LINE[axis] ?? POS_LINE.staat, `decl|${c.formedAt}`));
  if (agenda.length) t.push(`Unsere Vorhaben für diese Legislatur: ${list(agenda.map((x) => `„${x}“`))}.`);
  if (Number.isFinite(bud.debt)) t.push(`Dabei behalten wir den Haushalt im Blick: Die Schulden liegen bei ${pct(bud.debt, 0)} des BIP${bud.rating ? `, die Bonität bei ${bud.rating}` : ''}.`);
  t.push('An die Arbeit.');
  return t.join(' ');
}

export function declarationFacts(g) {
  const gov = g.gov, c = gov.coalition;
  const parties = c.parties.map((id) => { const p = gov.party(id); return `${p?.name ?? id} (${p?.short ?? id}, ${gov.seats?.[id] ?? 0} Sitze)`; }).join(', ');
  const agenda = (c.agenda ?? []).map((id) => BILLS.find((b) => b.id === id)?.title).filter(Boolean).join('; ');
  const m = g.econ?.publicMacro?.() ?? {};
  const b = gov.budget ?? {};
  return `Koalition: ${parties}
Regierungschef/in: ${c.head}
Koalitionsvertrag: ${agenda || 'keine Vorhaben'}
Programm (−1…+1): Markt ${(c.pos?.markt ?? 0).toFixed(2)}, Staat ${(c.pos?.staat ?? 0).toFixed(2)}, Öko ${(c.pos?.oeko ?? 0).toFixed(2)}
Wirtschaft: Inflation ${Number(m.inflation ?? 0).toFixed(1)} %, Wachstum ${Number(m.gdp ?? 0).toFixed(1)} %, Arbeitslosigkeit ${Number(m.unemployment ?? 0).toFixed(1)} %, Leitzins ${Number(m.rate ?? 0).toFixed(2)} %
Haushalt: Schulden ${Number(b.debt ?? 0).toFixed(0)} % des BIP, Defizit ${Number(b.deficit ?? 0).toFixed(1)} %, Rating ${b.rating ?? '–'}`;
}

// ---------------------------------------------------------------- Wahlkampf
const PLEDGE = {
  markt: { pos: ['Weniger Bürokratie, mehr Freiheit für alle, die etwas schaffen wollen.', 'Steuern runter, Tempo rauf – Wiborien kann mehr.'], neg: ['Schluss mit dem Ausverkauf: Die Wirtschaft muss den Menschen dienen.', 'Faire Löhne statt schneller Gewinne.'] },
  staat: { pos: ['Ein Staat, der hilft, wenn es darauf ankommt.', 'Gute Schulen, sichere Renten, starke Kommunen.'], neg: ['Weniger Staat, mehr Eigenverantwortung.', 'Jeder Euro Steuergeld gehört zuerst den Bürgern.'] },
  oeko: { pos: ['Klimaschutz mit Verstand – und mit Mut.', 'Saubere Energie made in Wiborien.'], neg: ['Bezahlbare Energie statt teurer Verbote.', 'Arbeitsplätze zuerst – Klimaschutz mit Augenmaß.'] },
};

export function pledgeSpeaker(party, season) {
  return { name: npcName(`pledge|${season}|${party.id}`), role: `Spitzenkandidat/in der ${party.short}`, party: party.id, short: party.short };
}

export function pledgeTemplate(g, party) {
  const ax = Object.entries(party.pos ?? {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0] ?? ['staat', 0.5];
  const lines = PLEDGE[ax[0]] ?? PLEDGE.staat;
  const m = g.econ?.publicMacro?.() ?? {};
  const t = [pickH(ax[1] >= 0 ? lines.pos : lines.neg, `${party.id}|${g.season?.n}`)];
  if (Number(m.inflation) > 3) t.push(`Bei ${pct(Number(m.inflation))} Inflation brauchen die Menschen jetzt Entlastung.`);
  else if (Number(m.unemployment) > 7) t.push(`${pct(Number(m.unemployment))} Arbeitslosigkeit sind ${pct(Number(m.unemployment))} zu viel.`);
  else if (Number(m.gdp) < 0.5) t.push('Die Wirtschaft stottert – wir bringen sie wieder in Schwung.');
  t.push(`Am Wahltag: ${party.short}.`);
  return t.join(' ');
}

export function pledgeFacts(g, party) {
  const m = g.econ?.publicMacro?.() ?? {};
  const poll = g.gov?.polls?.[0]?.shares?.[party.id];
  return `Partei: ${party.name} (${party.short})
Positionen (−1…+1): Markt ${party.pos.markt}, Staat ${party.pos.staat}, Öko ${party.pos.oeko}
Letzte Umfrage: ${Number.isFinite(poll) ? `${(poll * 100).toFixed(1)} %` : 'keine'}
Wirtschaft: Inflation ${Number(m.inflation ?? 0).toFixed(1)} %, Wachstum ${Number(m.gdp ?? 0).toFixed(1)} %, Arbeitslosigkeit ${Number(m.unemployment ?? 0).toFixed(1)} %`;
}
