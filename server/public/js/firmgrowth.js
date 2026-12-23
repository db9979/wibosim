// Meine Firma: Wachstum über Saisons – Firmenstufe und Weg in den WIBO-10, Saisonthema mit Branchenschwerpunkt,
// Langzeitprojekte (Bereich Strategie → Wachstum und als Zeitleiste unter Geschäft → Projekte), dazu eine Kachel im
// Cockpit und ein Abschnitt im öffentlichen Firmenporträt. Regeln auf dem Server (firmgrowth.js); hier nur Darstellung.
import { ask } from './ui.js';
import { esc, int, frac } from './util.js';
import { dayLbl } from './days.js';
import { icon } from './icons.js';
import { mio, card, help, kEur, levelE } from './firmfmt.js';

const pc = (x, d = 0) => frac(x, d);
const dis = (f) => (f.isFounder ? '' : ' disabled');
const founderNote = (f) => (f.isFounder ? '' : '<p class="note small">Entscheidungen trifft der Gründer (Vorstand); Mitgründer sehen alles mit.</p>');
const ST = { laeuft: 'läuft', fertig: 'fertig – geht mit dem nächsten Quartalsbericht in Betrieb', aktiv: 'in Betrieb', abgebrochen: 'abgebrochen' };
const okMark = (ok) => (ok ? `<span class="up">${icon('check', { size: 13, label: 'erfüllt' })}</span>` : `<span class="down" aria-label="offen">–</span>`);
const checkVal = (c) => (c.have == null ? '' : ['mcap', 'turn'].includes(c.id) ? ` (jetzt ${mio(c.have)})` : c.id === 'float' ? ` (jetzt ${pc(c.have)})` : ['rev', 'val'].includes(c.id) ? ` (jetzt ${esc(String(c.have).replace('.', ','))} Mio. €)` : ` (jetzt ${int(c.have)})`);
const checksHtml = (cs, id) => `<ul class="plain small fgr-checks" id="${esc(id)}">${cs.map((c) => `<li>${okMark(c.ok)} ${esc(c.label)}${checkVal(c)}</li>`).join('')}</ul>`;

// ================================================================ Cockpit-Kachel
export function growthTileHtml(f) {
  const x = f.growth;
  if (!x?.on) return '';
  const run = x.long?.list?.length ?? 0;
  return `<button type="button" class="firm-tile" data-act="firmTab" data-tab="berichte/wachstum"><small>Wachstum</small><b>${esc(x.label)}</b><span>${x.index?.member ? 'im WIBO-10' : run ? `${int(run)} Langzeitprojekt${run === 1 ? '' : 'e'}` : x.theme?.fitNow ? 'passt zum Saisonthema' : 'Stufe der Firma'}</span></button>`;
}

// ================================================================ Bereich Strategie → Wachstum
export function growthTabHtml(f) {
  const x = f.growth;
  if (!x) return '<p class="muted">Dieser Bereich ist derzeit abgeschaltet.</p>';
  return `<div class="grid2">${tierHtml(x)}${indexHtml(x)}${themeHtml(f, x)}${x.on ? longStartHtml(f, x) : ''}</div>`;
}
function tierHtml(x) {
  const steps = x.tiers.map((t, i) => `<li class="fpt-st ${t.reached ? 'done' : i === x.shown + 1 ? 'now' : 'open'}"><span class="fpt-dot" aria-hidden="true">${t.reached ? icon('check', { size: 12 }) : int(i + 1)}</span><b>${esc(t.label)}</b><small>${esc(t.opens)}</small></li>`).join('');
  const next = x.next ? `<h3 class="h4">Bis zur Stufe ${esc(x.next.label)}</h3>${checksHtml(x.next.checks, 'fgrNext')}` : '';
  return card('fgrTier', `Firmenstufe: ${esc(x.label)}`, `<ol class="fpt-tl" id="fgrTiers" aria-label="Firmenstufen">${steps}</ol>
    <p class="small muted">Jahresumsatz ${x.revN === 0 ? 'noch offen (keine Quartalszahlen)' : `${mio((x.revenue ?? 0) * 1e6)}${x.revN != null && x.revN < 4 ? ` (hochgerechnet aus ${int(x.revN)} ${x.revN === 1 ? 'Quartal' : 'Quartalen'})` : ''}`} · Wert ${mio(x.value)} · ${int(x.seasons)} Saisonwechsel seit der Gründung</p>${next}
    ${help('Die Stufe richtet sich nach Jahresumsatz (letzte vier Quartale), Wert (notiert: Börsenwert, sonst Eigenkapital) und Dauer. Mittelstand und Konzern bleiben erreicht; Indexkandidat ist, wer gerade alle Regeln für den WIBO-10 erfüllt. Jede Stufe schaltet etwas frei – Langzeitprojekte ab Mittelstand, zwei davon, die Auslandsniederlassung und ein zusätzlicher Projektplatz ab Konzern.')}`);
}
function indexHtml(x) {
  const i = x.index;
  if (!i) return '';
  const last = i.last ? `<p class="small muted">Letzte Überprüfung (Saison ${int(i.last.season)}): ${i.last.inName ? `Aufnahme von ${esc(i.last.inName)}` : 'keine Aufnahme'}${i.last.out.length ? `, Herausnahme von ${esc(i.last.out.join(', '))}` : ''}.</p>` : '';
  const state = i.member ? `<p><b class="up">Im WIBO-10</b> – zum Bleiben genügen bei jeder Überprüfung 60 % der Mindestwerte.</p>`
    : `<p>${i.slots ? `Erfüllt bei ${int(i.cand)} von ${int(i.need)} nötigen Überprüfungen in Folge.` : 'Derzeit vergibt die Börse keinen Platz an Spielerfirmen.'}${i.smallest ? ` Kleinster Wert im Index: ${esc(i.smallest.name)} (${mio(i.smallest.mcap)}).` : ''}</p>`;
  return card('fgrIndex', `<span class="ch-t">${icon('trophy', { size: 18 })} Weg in den WIBO-10</span>`, `${state}${checksHtml(i.checks, 'fgrIdxChecks')}${last}
    ${help('Indexüberprüfung zu jedem Saisonwechsel. Aufgenommen wird eine notierte Spielerfirma, die die Regeln bei zwei Überprüfungen in Folge erfüllt (Konzern seit einer Saison, Börsenwert, durchschnittlicher Tagesumsatz an der Börse, mindestens 25 % Streubesitz). Sie ersetzt den kleinsten Wert des Index. Der Indexstand springt dabei nicht (die Basis wird verkettet). Die Index-ETFs nehmen die Aktie in ihren Korb und kaufen über einige Zeit im Orderbuch nach. Fällt die Firma später unter 60 % der Mindestwerte, kehrt der größte Wert außerhalb des Index zurück und die ETFs verkaufen.')}`);
}
function themeHtml(f, x) {
  const t = x.theme;
  if (!t) return '';
  const fitTxt = (v) => (v >= 1 ? '<span class="badge-s up">passt zum Saisonthema</span>' : v > 0 ? '<span class="badge-s up">passt über den Schwerpunkt</span>' : '<span class="badge-s">passt nicht</span>');
  const one = (z, v, lbl) => (z ? `<div class="fgr-theme"><small class="muted">${lbl}</small><p><b>${esc(z.title)}</b> ${fitTxt(v)}</p><p class="small">${esc(z.text)} Begünstigt: ${esc(z.sectors.map((s) => s.name).join(' und '))}.</p></div>` : '');
  const fo = x.focus;
  const form = fo ? `<h3 class="h4">Branchenschwerpunkt</h3><p class="small">Jetzt: <b>${esc(fo.curName ?? 'keiner')}</b>. Ein Schwerpunkt in einer Nachbarbranche bringt den halben Rückenwind, wenn sie zum Thema gehört. Umstellen einmal je Saison, Umbaukosten ${mio(fo.cost)} aus dem Quartalsbudget, Wirkung ab dem nächsten Saisonwechsel.</p>
    ${f.isFounder ? `<form class="inline-form" id="fgrFocusForm"><label class="sr" for="fgrFocus">Schwerpunkt</label><select id="fgrFocus"><option value="">kein Schwerpunkt</option>${fo.options.map((o) => `<option value="${esc(o.id)}"${o.id === fo.cur ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
      <button type="submit" class="btn small"${fo.can ? '' : ' disabled'} data-cost="${esc(mio(fo.cost))}">Umstellen</button></form>${fo.can ? '' : '<p class="small muted">In dieser Saison schon umgestellt.</p>'}` : founderNote(f)}` : '';
  return card('fgrTheme', `<span class="ch-t">${icon('sun', { size: 18 })} Saisonthema</span>`, `${one(t.now, t.fitNow, 'Diese Saison')}${t.next ? one(t.next, t.fitNext, `Angekündigt für Saison ${int(t.next.season)}`) : `<p class="small muted">Das nächste Thema wird eine Woche vor Saisonende angekündigt${t.announceAt ? ` (um den ${esc(new Date(t.announceAt).toLocaleDateString('de-DE'))})` : ''}.</p>`}
    ${form}
    ${help(`Jede Saison begünstigt ein Thema zwei Branchen. Die Branchenstimmung dieser Branchen bekommt Rückenwind bis höchstens ${String(t.cap).replace('.', ',')} (Skala −1 bis 1) – das trifft alle Aktien der Branchen gleich. Spielerfirmen der Branche bekommen dazu für die Saison mehr Gewinn: ${levelE() ? `bei euch etwa ${mio(t.boost * levelE())} je Quartal (${pc(t.boost, 0)} des Quartalsgewinns)` : `${pc(t.boost, 0)} des Quartalsgewinns`}, über einen Schwerpunkt die Hälfte. Mit dem Saisonwechsel fällt der Rückenwind des alten Themas wieder weg.`)}`);
}
function longStartHtml(f, x) {
  const L = x.long;
  const kinds = x.kinds.map((k) => {
    const blocked = k.why;
    const cost = k.abroad ? 'je nach Land' : mio(k.cost);
    const btn = k.abroad
      ? `<form class="inline-form fgr-abroad" data-kind="${esc(k.id)}"><label class="sr" for="fgrLand">Land</label><select id="fgrLand">${x.countries.map((c) => `<option value="${esc(c.id)}"${c.why ? ' disabled' : ''}>${esc(c.name)} – ${mio(c.cost)}${c.why ? ` (${esc(c.why)})` : ''}</option>`).join('')}</select><button type="submit" class="btn small"${blocked || !f.isFounder ? ' disabled' : ''}>Starten</button></form>`
      : `<button type="button" class="btn small" data-act="fgrStart" data-kind="${esc(k.id)}" data-label="${esc(k.label)}" data-cost="${esc(cost)}" data-need="${int(k.need)}"${blocked ? ' disabled' : dis(f)}>Starten</button>${x.credit ? ` <button type="button" class="btn small ghost" data-act="fgrStart" data-credit="1" data-kind="${esc(k.id)}" data-label="${esc(k.label)}" data-cost="${esc(cost)}" data-fee="${esc(mio(k.cost * x.credit.fee))}" data-need="${int(k.need)}"${blocked || x.credit.why ? ' disabled' : dis(f)} title="${esc(x.credit.why ?? `Ohne Quartalsbudget, Gebühr ${pc(x.credit.fee)} der Startkosten`)}">Mit Investitionskredit</button>` : ''}`;
    return `<li class="fgr-kind"><p><b>${esc(k.label)}</b> <span class="muted small">ab ${esc(k.tier)} · ${int(k.need)} Quartale · Start ${cost}, dann etwa ${mio(k.run)} je Quartal${k.k && levelE() ? ` · danach Gewinn ${kEur(k.k, { pct: false })}` : ''} · Verzögerungsrisiko ${pc(k.delay)} je Quartal</span></p>
      <p class="small">${esc(k.text)}</p>${blocked ? `<p class="small muted">${esc(blocked)}</p>` : ''}${btn}</li>`;
  }).join('');
  return card('fgrLong', `Langzeitprojekte <span class="muted small">${int(L?.list?.length ?? 0)} von ${int(L?.max ?? 0)}</span>`, `<p class="small">Große Vorhaben über mehrere Quartale: Die Kosten fallen jetzt an, die volle Wirkung beginnt mit dem Quartal nach der Fertigstellung – dafür dauerhaft. Mit jedem Quartal Fortschritt preist der Markt schon einen Teil ein. Fortschritt gibt es je Quartalsbericht; verzögert sich ein Quartal, laufen die Kosten weiter. Beschleunigen lässt sich nichts.${x.credit ? ` Statt aus dem Quartalsbudget lässt sich der Start über einen Investitionskredit bezahlen (Gebühr ${pc(x.credit.fee)} der Startkosten, erhöht die Schulden; nur bei ordentlicher Bonität)${x.credit.why ? ` – gerade nicht: ${esc(x.credit.why)}` : ''}.` : ''}</p>
    <ul class="plain fgr-kinds">${kinds}</ul>${L ? `<p class="small muted">Dauerhafte Wirkung bisher: Gewinn ${levelE() ? `+${mio(L.k * levelE())} je Quartal (+${pc(L.k, 1)}, höchstens ${mio(L.capK * levelE())} bzw. ${pc(L.capK)})` : `+${pc(L.k, 1)} (höchstens ${pc(L.capK)})`}, Wachstum +${pc(L.g, 1)} je Jahr.</p>` : ''}${founderNote(f)}`);
}

// ================================================================ Geschäft → Projekte: Langzeitprojekte als Zeitleiste
export function longProjHtml(f) {
  const L = f.ctl?.long;
  if (!L || (!L.list.length && !L.done.length)) return '';
  const item = (y) => `<div class="firm-proj" id="fgrProj-${esc(y.id)}"><p><b>${esc(y.name)}</b> <span class="badge-s">${esc(ST[y.status] ?? y.status)}</span> <span class="muted small">seit ${esc(dayLbl(y.day, { year: false }))} · bisher ${mio(y.spent)}${y.delays ? ` · ${int(y.delays)} ${y.delays === 1 ? 'Verzögerung' : 'Verzögerungen'}` : ''}</span></p>
    <ol class="fpt-tl" aria-label="Zeitleiste ${esc(y.name)}">${y.steps.map((s, i) => `<li class="fpt-st ${s}"><span class="fpt-dot" aria-hidden="true">${s === 'done' ? icon('check', { size: 12 }) : int(i + 1)}</span><b>Quartal ${int(i + 1)}</b><small class="fpt-s">${s === 'done' ? 'geschafft' : s === 'now' ? `läuft · Chance ${pc(y.p)}` : 'offen'}</small></li>`).join('')}
      <li class="fpt-st goal"><span class="fpt-dot" aria-hidden="true">${icon('flag', { size: 13 })}</span><b>Betrieb</b><small class="fpt-s">${esc(y.live)}</small></li></ol>
    <p class="small">${icon('hourglass', { size: 14 })} ${y.status === 'laeuft' ? `Fertig ohne weitere Verzögerung um den ${y.eta != null ? `<b>${esc(dayLbl(y.eta, { wd: true, year: false }))}</b>` : '–'}; Wirkung ${esc(y.live)}: ${esc(y.effect)}. Laufende Kosten etwa ${mio(y.run)} je Quartal.` : `Wirkung ${esc(y.live)}: ${esc(y.effect)}.`}</p>
    ${f.isFounder && y.status === 'laeuft' ? `<button type="button" class="btn small ghost" data-act="fgrStop" data-id="${esc(y.id)}" data-name="${esc(y.name)}" data-spent="${esc(mio(y.spent))}">Abbrechen</button>` : ''}</div>`;
  const done = L.done.length ? `<h3 class="h4">Abgeschlossen</h3><ul class="small firm-dec">${L.done.map((y) => `<li>${esc(y.name)}: ${esc(ST[y.status] ?? y.status)}${y.eff ? ` – ${esc(y.eff)}` : ''}${y.endDay != null ? ` (${esc(dayLbl(y.endDay, { year: false }))})` : ''}</li>`).join('')}</ul>` : '';
  return card('fgrLongTl', `Langzeitprojekte <span class="muted small">${int(L.list.length)} von ${int(L.max)}</span>`, `${L.list.map(item).join('') || '<p class="muted small">Gerade läuft kein Langzeitprojekt.</p>'}${done}
    <p class="small"><button type="button" class="linkish" data-act="firmTab" data-tab="berichte/wachstum">Neues Langzeitprojekt im Reiter „Wachstum“</button></p>`);
}

// ================================================================ Öffentliches Firmenporträt
export function growthPubHtml(f, sec) {
  const x = f.growth;
  if (!x) return '';
  const parts = [`<p class="small">Stufe: <b>${esc(x.tier)}</b>${x.w10 ? ' · <b>im WIBO-10</b>' : ''}${x.theme ? ` · Saisonthema ${esc(x.theme)}: ${x.fit >= 1 ? '<span class="badge-s up">passt zum Saisonthema</span>' : x.fit > 0 ? '<span class="badge-s up">passt über den Schwerpunkt</span>' : 'nicht begünstigt'}` : ''}${x.focus ? ` · Schwerpunkt ${esc(x.focus)}` : ''}</p>`];
  if (x.long?.length) parts.push(`<p class="small">Langzeitprojekte: ${x.long.map((y) => `${esc(y.name)} (${y.status === 'fertig' ? 'fertig' : `${int(y.prog)} von ${int(y.need)} Quartalen`})`).join(', ')}</p>`);
  const body = parts.join('');
  return typeof sec === 'function' ? sec('growth', 'Wachstum und Saisonthema', body) : `<div class="fd-pub">${body}</div>`;
}

// ================================================================ Aktionen
export function initFirmGrowth({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="fgr"]');
    if (!a || a.disabled) return;
    const d = a.dataset;
    if (d.act === 'fgrStart') {
      const cr = d.credit === '1';
      if (await ask({ title: `${d.label} starten${cr ? ' (Investitionskredit)' : ''}?`, text: `Kostet jetzt ${d.cost}${cr ? ` über einen Kredit der Bank (Gebühr ${d.fee}, die Schulden steigen)` : ' aus dem Quartalsbudget'}, dazu laufende Kosten je Quartal. ${d.need} Quartale Fortschritt (Verzögerungen möglich); einen Teil der Wirkung preist der Markt mit jedem Fortschritt ein, voll wirkt es ab dem Quartal nach der Fertigstellung.`, ok: 'Starten' })) run('firmGrowth', { op: 'start', kind: d.kind, ...(cr ? { finance: 'kredit' } : {}) }, `${d.label} gestartet.`);
    } else if (d.act === 'fgrStop') {
      if (await ask({ title: `${d.name} abbrechen?`, text: `Die bisherigen Kosten (${d.spent}) sind verloren; eine Wirkung gibt es nicht.`, ok: 'Abbrechen', danger: true })) run('firmGrowth', { op: 'stop', id: d.id }, `${d.name} abgebrochen.`);
    }
  });
  document.addEventListener('submit', async (e) => {
    const fm = e.target;
    if (fm.id === 'fgrFocusForm') {
      e.preventDefault();
      const v = fm.querySelector('#fgrFocus').value;
      const name = fm.querySelector('#fgrFocus').selectedOptions[0]?.textContent ?? '';
      const cost = fm.querySelector('button')?.dataset.cost ?? '';
      if (await ask({ title: 'Branchenschwerpunkt umstellen?', text: `Neuer Schwerpunkt: ${name}. Umbaukosten ${cost}; nur einmal je Saison möglich, Wirkung ab dem nächsten Saisonwechsel.`, ok: 'Umstellen' })) run('firmGrowth', { op: 'focus', focus: v || null }, `Schwerpunkt: ${name}.`);
    } else if (fm.classList?.contains('fgr-abroad')) {
      e.preventDefault();
      const sel = fm.querySelector('select');
      const name = sel.selectedOptions[0]?.textContent ?? '';
      if (await ask({ title: 'Auslandsniederlassung starten?', text: `${name}. Kosten jetzt, dazu laufende Kosten je Quartal; nach der Fertigstellung kommt der Markt mit dem nächsten Quartalsbericht dazu – auch über die Höchstzahl der Auslandsmärkte hinaus.`, ok: 'Starten' })) run('firmGrowth', { op: 'start', kind: 'ausland', country: sel.value }, 'Auslandsniederlassung gestartet.');
    }
  });
}
