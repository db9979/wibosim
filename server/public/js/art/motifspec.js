// Motive für das Motivfoto (Bildmodell, Art „Motive“, server/src/imagemotif.js): Für Pressemitteilungen, den Lesebereich
// des Posteingangs und das Bild zur Gesetzesvorlage gibt es kein eigenes Foto je Text, sondern je Szenenmotiv eines
// (Kennung „<Kategorie>:<Motiv>“ des Plans). Hier stehen die Artikelangaben dieser drei Stellen an EINER Stelle, damit Spiel
// (ill.js articlePlan) und Server (imagemotif.js) aus denselben Angaben denselben Plan und damit dieselbe Kennung berechnen.
// Ohne DOM nutzbar. Texte wählen nur das Motiv; an das Bildmodell geht nie ein Wort davon (Beschreibung nur aus dem Motiv).

/** Kennung des Motivfotos zu einem Plan */
export const motifKey = (p) => (p?.cat && p?.motif ? `${p.cat}:${p.motif}` : '');

/** Pressemitteilung einer Spielerfirma (firminfo.js pressPic): x = {id, day, title, text}, sym = Kürzel, name = Firmenname */
export function firmPressArticle(x, sym, name) {
  return { a: { kicker: 'Pressemitteilung', title: x?.title, text: x?.text, symbol: sym || null }, seed: `fpr|${sym || name || ''}|${x?.id ?? x?.day}`, category: 'firmen', mood: 0.2 };
}

// Stimmung des Bildes nach der Art der Mitteilung (wie die Polarität in src/firmpress.js, grob)
export const NPC_KIND_MOOD = { kasse: -0.6, umbau_fail: -0.5, product_fail: -0.5, recall: -0.6, takeover_fail: -0.5, warning: -0.7, default: -0.8,
  umbau_ok: 0.4, product_announce: 0.4, product_ok: 0.6, takeover_done: 0.5, spinoff: 0.3 };
/** Ad-hoc- oder Pressemitteilung einer Computerfirma (npcpress.js, öffentliche Form aus firmpress.js pub) */
export function npcPressArticle(r) {
  const mood = r?.kind === 'rating' ? (/herab|gesenkt|abgestuft/i.test(r.title ?? '') ? -0.5 : 0.3) : NPC_KIND_MOOD[r?.kind] ?? 0;
  return { a: { kicker: r?.kindLabel ?? '', title: r?.title, text: (r?.paras ?? []).slice(0, 2).join(' '), symbol: r?.symbol }, seed: `fp|${r?.id}`, category: 'firmen', mood };
}

/**
 * Gesetzesvorlage (politics.js votePic): Bildbezug aus Titel und den zwei am stärksten betroffenen Branchen.
 * id = Kennung der Vorlage, bill = {title, effects}, secName = Branche → Name
 */
export function billArticle(id, bill, secName = (k) => k) {
  const secs = Object.entries(bill?.effects ?? {}).filter(([, v]) => Number.isFinite(v) && v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2).map(([k]) => secName(k));
  return { a: { kicker: 'Gesetz', title: bill?.title, text: secs.join(', ') }, seed: `bill|${id}`, category: 'politik', mood: 0 };
}

// Posteingang (inbox.js picHtml): Bild nur für Meldungen mit Nachrichtencharakter (Zeitung, Interview, Politik,
// Firmenereignisse); Wert = Rubrik, falls der Text kein Motiv trifft
export const INBOX_PIC_KINDS = { paper: 'boerse', interview: 'boerse', politics: 'politik', corporate: 'firmen', ipo: 'firmen' };
const BAD_RE = /gescheitert|abgelehnt|ausgefallen|abgesagt|entfällt|verfallen|verworfen|Rücktritt|Misstrauen/i;
const GOOD_RE = /angenommen|beschlossen|vollzogen|gewählt|Erfolg/i;
/** Meldung des Posteingangs → Artikelangaben oder null (ohne Bild) */
export function inboxArticle(i) {
  const cat = INBOX_PIC_KINDS[i?.kind];
  if (!cat) return null;
  const f = Array.isArray(i.facts) ? i.facts : [];
  const tone = f.some((x) => x?.tone === 'neg') || BAD_RE.test(i.title ?? '') ? -0.4 : f.some((x) => x?.tone === 'pos') || GOOD_RE.test(i.title ?? '') ? 0.4 : 0;
  return { a: { title: i.title, text: i.text ?? '', symbol: i.action?.symbol ?? null }, seed: `ib|${i.id}`, category: cat, mood: tone };
}
