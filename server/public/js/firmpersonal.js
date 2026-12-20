// Meine Firma, Paket 5 „Personal und Führung in Euro“: Personalplan, Weiterbildung und Mitbestimmung (Bereich Personal,
// Reiter „Belegschaft“), Aufsichtsrat ab der Gründung und Geschäftsordnung (Bereich Vorstand & Aufsicht, Reiter
// „Aufsicht“). Regeln auf dem Server (firmrules.js Abschnitt 7b, firmlabor.js, firmgov.js); hier nur Darstellung und Rückfragen.
import { ask } from './ui.js';
import { esc, int, num, frac } from './util.js';
import { mio, card, help } from './firmfmt.js';

const pc = (x, d = 0) => frac(x, d);
/** Beträge unter 1 Mio. € in Tsd. € (Löhne, Abfindungen, Vergütungen unterscheiden sich oft nur um Tausende) */
const tsd = (x) => (Number.isFinite(x) && Math.abs(x) >= 1000 && Math.abs(x) < 1e6 ? `${x < 0 ? '−' : ''}${num(Math.abs(x) / 1000, 0)} Tsd. €` : mio(x));
const sTsd = (x) => (Number.isFinite(x) && x > 0 ? `+${tsd(x)}` : Number.isFinite(x) && Math.abs(x) < 0.5 ? '±0 €' : tsd(x));
const dis = (f) => (f.isFounder ? '' : ' disabled');
const founderNote = (f) => (f.isFounder ? '' : '<p class="note small">Entscheidungen trifft der Gründer (Vorstand); Mitgründer sehen alles mit.</p>');
const pts = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x) * 100, 0)} Prozentpunkte`;

// ================================================================ Personal / Belegschaft
/** Personalplan, Weiterbildung, Mitbestimmung (f.plus.hr) */
export function hrCardHtml(f) {
  const h = f.plus?.hr;
  if (!h) return '';
  const plans = h.plans.map((x) => `<li class="fpl-opt${x.cur ? ' cur' : ''}"><div><b>${esc(x.label)}</b>${x.cur ? ' <span class="badge-s">gilt</span>' : ''}<small class="block muted">${esc(x.short)} · Auslastung ${pc(x.util)} · Stimmung ${x.mood > 0 ? '+' : x.mood < 0 ? '−' : '±'}${int(Math.abs(x.mood))} · Fluktuation ${pts(x.turn)}</small>
      ${x.cur ? '' : `<small class="block">${x.heads < 0 ? `${int(-x.heads)} Stellen weniger, Abfindungen ${tsd(x.once)}${x.soz ? ' (Sozialplan)' : ''}` : x.heads > 0 ? `${int(x.heads)} Leute mehr, Einarbeitung ${tsd(x.once)}` : 'keine Änderung der Köpfe'} · Lohn ${sTsd(x.wageQ)} je Quartal</small>`}</div>
    ${x.cur ? '' : `<button type="button" class="btn small" data-act="fhrPlan" data-plan="${esc(x.id)}" data-label="${esc(x.label)}" data-heads="${x.heads}" data-once="${esc(tsd(x.once))}" data-wage="${esc(sTsd(x.wageQ))}" data-soz="${x.soz ? '1' : ''}"${h.planUsed ? ' disabled title="In diesem Quartal schon geändert"' : dis(f)}>Umstellen</button>`}</li>`).join('');
  const trains = h.trains.map((x) => `<li class="fpl-opt${x.cur ? ' cur' : ''}"><div><b>${esc(x.label)}</b>${x.cur ? ' <span class="badge-s">gilt</span>' : ''}<small class="block muted">${esc(x.short)}${x.eur ? ` · bei ${int(h.N)} Beschäftigten ${tsd(x.perQ)} je Quartal` : ''}${x.turn ? ` · Fluktuation ${pts(x.turn)}` : ''}${x.dp ? ` · Projektstufen ${pts(x.dp)} Erfolgschance` : ''}</small></div>
    ${x.cur ? '' : `<button type="button" class="btn small ghost" data-act="fhrTrain" data-train="${esc(x.id)}" data-label="${esc(x.label)}" data-cost="${esc(tsd(x.perQ))}"${h.trainUsed ? ' disabled title="In diesem Quartal schon geändert"' : dis(f)}>Wählen</button>`}</li>`).join('');
  const mb = h.mb;
  return card('fhrPlan', 'Personalplan und Weiterbildung', `
    <div class="kpis"><div><small>Beschäftigte</small><b>${int(h.N)}</b><small>${h.est ? 'geschätzt' : 'laut Hauptbuch'}</small></div><div><small>Auslastung</small><b>${pc(h.util)}</b><small>Bedarf je Kopf</small></div><div><small>Lohn je Quartal</small><b>${mio(h.lohnQ)}</b><small>etwa ${tsd(h.wage)} je Kopf und Jahr</small></div><div><small>Mitbestimmung</small><b>${mb.emp ? `${int(mb.emp)} von ${int(mb.seats)}` : 'keine'}</b><small>${mb.next ? `Sitze der Belegschaft ab ${int(mb.next)} Beschäftigten` : 'paritätisch'}</small></div></div>
    <h3 class="h4">Personalplan</h3><ul class="plain fpl-opts" id="fhrPlans">${plans}</ul>
    <h3 class="h4">Weiterbildung</h3><ul class="plain fpl-opts" id="fhrTrains">${trains}</ul>
    ${h.trainPaid ? `<p class="small muted">Für Weiterbildung bisher ausgegeben: ${tsd(h.trainPaid)}.</p>` : ''}
    ${h.log?.length ? `<details><summary class="small">Verlauf</summary><ul class="small firm-dec">${h.log.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.text)}</li>`).join('')}</ul></details>` : ''}
    ${help(`Der <b>Personalplan</b> legt fest, wie viele Leute ihr gegenüber dem Bedarf beschäftigt. Schlank spart Lohn, aber Überstunden und Ausschuss fressen einen Großteil davon wieder auf, die Stimmung leidet und mehr Leute kündigen. Mit Puffer kostet es Lohn, dafür ist die Stimmung besser. Abbau kostet Abfindungen (${pc(h.sever)} eines Jahreslohns je Kopf, mit Mitbestimmung als Sozialplan ${num(h.soz, 2)}-mal so viel), Aufbau Einarbeitung (${pc(h.ramp)} eines Jahreslohns je Kopf). <b>Weiterbildung</b> kostet je Kopf und Jahr und senkt die Fluktuation; die Belegschaft arbeitet besser, Projekte gelingen eher. <b>Mitbestimmung:</b> ab 500 Beschäftigten wählt die Belegschaft ein Drittel des Aufsichtsrats, ab 2.000 die Hälfte. Beide Einstellungen ändern sich höchstens einmal je Quartal.`)}
    ${founderNote(f)}`);
}

// ================================================================ Vorstand & Aufsicht / Aufsicht
/** Aufsichtsrat ab der Gründung (f.ar): Mitglieder, Vergütung, Mitbestimmung */
export function arCardHtml(f) {
  const a = f.ar;
  if (!a) return '';
  const rows = a.rows.map((r) => `<li><b>${esc(r.name)}</b>${r.chair ? ' <span class="badge-s">Vorsitz</span>' : ''} <small class="muted">${r.human ? `Aktionär, ${pc(r.pct, 1)} der Aktien${r.elected ? ', von der Hauptversammlung gewählt' : ''}` : r.side === 'arbeit' ? `für die Belegschaft · ${esc(r.past ?? '')}` : `für die Anteilseigner · ${esc(r.past ?? '')}`}</small>${r.human ? '' : `<small class="block muted">Vergütung ${tsd(r.pay)} im Jahr</small>`}</li>`).join('');
  return card('farBoard', `Aufsichtsrat <span class="muted small">${int(a.rows.length)} Mitglieder</span>`, `
    <ul class="firm-dec" id="farRows">${rows}</ul>
    <div class="kpis"><div><small>Vergütung im Jahr</small><b>${tsd(a.eurYear)}</b><small>${esc(a.band)}</small></div><div><small>bisher gezahlt</small><b>${tsd(a.paid)}</b></div><div><small>Mitbestimmung</small><b>${a.mb.emp ? `${int(a.mb.emp)} von ${int(a.mb.seats)} Sitzen` : 'keine'}</b><small>${esc(a.mb.label)}</small></div></div>
    ${a.npcLog?.length ? `<ul class="small firm-dec">${a.npcLog.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.text)} – <span class="up">genehmigt</span></li>`).join('')}</ul>` : ''}
    ${a.migr ? '<p class="small muted">Die Vergütung steckte bei eurer Firma schon im Gewinnniveau; Änderungen (Umsatzklasse, Sitze der Belegschaft) wirken ab jetzt.</p>' : ''}
    ${help(`Jede Aktiengesellschaft hat einen Aufsichtsrat aus mindestens drei Mitgliedern. Bis zum Börsengang (und solange kein Aktionär genug Anteile hat) sitzen dort erfahrene Leute, die die Firma bezahlt; sie genehmigen Großprojekte, Anleihen, Joint Ventures und neue Standorte sofort. Nach dem Börsengang übernehmen die größten Aktionäre außerhalb der Gründergruppe deren Sitze und stimmen selbst ab – sie bekommen keine Vergütung. Die Vergütung richtet sich nach der Umsatzklasse (Vorsitz ${pc(0.3)} mehr) und mindert laufend den Gewinn (Personal).`)}`);
}
/** Vertretung in Worten: besetzte Rollen mit Namen, unbesetzte zusammengefasst, zuletzt der Vorsitz */
function repTxt(reps, chair) {
  const on = reps.filter((r) => r.name), off = reps.filter((r) => !r.name);
  if (!on.length && !chair) return '';
  const parts = [...on.map((r) => `${esc(r.name)} (${esc(r.title)})`)];
  if (off.length) parts.push(`${off.map((r) => esc(r.title)).join(', ')} ${off.length === 1 ? 'ist' : 'sind'} unbesetzt`);
  return `Vertretung: ${parts.join('; ')}${chair ? `; sonst ${esc(chair)} (Vorsitz)` : on.length ? '' : ' – es entscheidet die Vorgabe allein'}`;
}
/** Geschäftsordnung (f.go): Vorgabe je Art von Anlass, wenn der Vorstand die Frist verpasst */
export function goCardHtml(f) {
  const g = f.go;
  if (!g) return '';
  const rows = g.cats.map((c) => `<li class="fgo-row"><div><b>${esc(c.label)}</b><small class="block muted">${esc(c.short)}</small>
      ${repTxt(c.reps, g.chair) ? `<small class="block">${repTxt(c.reps, g.chair)}</small>` : ''}</div>
    <div class="seg" role="group" aria-label="Vorgabe ${esc(c.label)}">${[{ id: '', label: 'keine' }, ...g.styles].map((s) => `<button type="button" aria-pressed="${(c.style ?? '') === s.id}" data-act="fgoSet" data-cat="${esc(c.id)}" data-style="${esc(s.id)}" data-label="${esc(c.label)}" data-slabel="${esc(s.label)}"${s.short ? ` title="${esc(s.short)}"` : ''}${dis(f)}>${esc(s.label)}</button>`).join('')}</div></li>`).join('');
  return card('fgoCard', 'Geschäftsordnung', `
    <ul class="plain fgo-list">${rows}</ul>
    ${!g.chair && g.cats.every((c) => !c.reps.some((r) => r.name)) ? '<p class="small muted">Noch ist keine zuständige Führungskraft und kein Vorsitz besetzt – bei einer verpassten Frist entscheidet die Vorgabe allein.</p>' : ''}
    ${g.log?.length ? `<details><summary class="small">Nach Geschäftsordnung entschieden</summary><ul class="small firm-dec">${g.log.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.title)} – „${esc(x.choice)}“${x.by ? ` (vertreten durch ${esc(x.by)})` : ''}</li>`).join('')}</ul></details>` : ''}
    ${help(`Die Geschäftsordnung legt fest, was gilt, wenn der Vorstand eine Frist verpasst: <b>vorsichtig</b> nimmt die sichere, meist teurere Antwort, <b>ausgewogen</b> die mittlere (bei Vorstandsanlässen die Standardantwort), <b>mutig</b> die günstigste und riskanteste. Ohne Vorgabe bleibt es wie bisher (Krise: schlechteste Antwort, Anlass: Standardantwort, Projektstufe: wie geplant, Tarifrunde: Zwangsschlichtung), und eine verpasste Krisenfrist zählt in der Quartalsnote. Mit Vorgabe zählt sie nicht als verpasst – aber auch nicht als gelöst, und für den Meilenstein „Krisenfest“ zählen nur selbst entschiedene Krisen. Ist die zuständige Führungskraft besetzt, vertritt sie den Vorstand und drückt die Sofortkosten etwas (${pc(g.repK, 0)} je Stärkestufe). Selbst entscheiden lohnt sich trotzdem: Ihr könnt jede Antwort wählen, und nur eine selbst gelöste Krise zählt in der Quartalsnote positiv.`)}
    ${founderNote(f)}`);
}

// ================================================================ Rückfragen
export function initFirmPersonal({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act^="fhr"], [data-act="fgoSet"]');
    if (!a || a.disabled) return;
    const d = a.dataset;
    if (d.act === 'fhrPlan') {
      const h = Number(d.heads);
      const text = `${h < 0 ? `${-h} Stellen fallen weg; Abfindungen ${d.once}${d.soz ? ' (Sozialplan mit dem Betriebsrat)' : ''} aus dem Quartalsbudget, die Stimmung sinkt zunächst.` : h > 0 ? `${h} Leute kommen dazu; Einarbeitung ${d.once} aus dem Quartalsbudget.` : 'Die Zahl der Köpfe ändert sich nicht.'} Lohn ${d.wage} je Quartal, dauerhaft. Danach erst im nächsten Quartal wieder änderbar.`;
      if (await ask({ title: `Personalplan „${d.label}“?`, text, ok: 'Umstellen', danger: h < 0 })) run('firmPersonal', { op: 'plan', plan: d.plan }, `Personalplan: ${d.label}.`);
    } else if (d.act === 'fhrTrain') {
      if (await ask({ title: `Weiterbildung „${d.label}“?`, text: `Kostet ab dem nächsten Quartalsbericht etwa ${d.cost} je Quartal (laufend, Personal). Danach erst im nächsten Quartal wieder änderbar.`, ok: 'Wählen' })) run('firmPersonal', { op: 'train', train: d.train }, `Weiterbildung: ${d.label}.`);
    } else if (d.act === 'fgoSet') {
      if (a.getAttribute('aria-pressed') === 'true') return;
      run('firmGo', { cat: d.cat, style: d.style }, d.style ? `Geschäftsordnung, ${d.label}: ${d.slabel}.` : `Geschäftsordnung, ${d.label}: keine Vorgabe.`);
    }
  });
}
