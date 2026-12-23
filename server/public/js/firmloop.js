// Meine Firma, Spieltiefe: Quartals-Spielschleife als Phasenleiste (mit den Entscheidungstagen der Projekte, Krisen
// und der Hauptversammlung), Investitionsbudget des Quartals als Balken, „Deine ersten Schritte“, Quartalsnote des
// Vorstands und die Hebel-Vorschau bei der Gründung. Daten: firmView.firm.play (Server: firmplay.js).
import { esc, int } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { mio, card, help } from './firmfmt.js';
import { gradesRowHtml } from './firmpub.js';

const GRADE_CLS = (g) => (/^A/.test(g) ? 'g-a' : /^B/.test(g) ? 'g-b' : /^C/.test(g) ? 'g-c' : 'g-d');
const MARK_IC = { project: 'bolt', crisis: 'warn', agm: 'users', z: 'bars' };
const inT = (d) => (d < 0 ? 'überfällig' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} T.`);

/** Phasenleiste des Quartals: sechs Schritte, heute markiert, darunter die Entscheidungstage auf derselben Zeitachse */
export function loopHtml(f) {
  const c = f.play?.cycle;
  if (!c) return '';
  const cur = c.phases.findIndex((p) => p.id === c.phase);
  const span = Math.max(1, c.end - c.start);
  const pos = (d) => Math.max(0, Math.min(100, ((d - c.start) / span) * 100));
  const marks = (c.marks ?? []).filter((m) => m.kind !== 'z' && m.day >= c.start && m.day <= c.end + 1);
  const NEXT = { bilanz: 'Zahlen und Quartalsnote ansehen, dann die Vorstandssitzung.', vorstand: 'Der Vorstand legt Kurs und Investitionsbudget für das Quartal fest.', initiativen: 'Projekte, Standorte und Marke angehen – im Rahmen des Budgets.', zwischenstand: 'Zwischenstand prüfen, Krisen lösen, Projektstufen entscheiden.', bericht: 'Die Quartalszahlen kommen.' };
  const act = c.phase === 'vorstand' && f.isFounder ? '<button type="button" class="btn small" data-act="firmGo" data-area="vorstand">Zur Vorstandssitzung</button>'
    : c.phase === 'bilanz' ? '<button type="button" class="btn small ghost" data-act="firmGo" data-area="berichte">Bilanz ansehen</button>' : '';
  return card('firmLoop', `Quartal <span class="muted small">bis zu den Zahlen ${inT(c.end - c.day)}</span>`, `
    <ol class="fl-phases" aria-label="Ablauf des Quartals">${c.phases.map((p, i) => `<li class="${i === cur ? 'now' : p.done || i < cur ? 'done' : ''}"${i === cur ? ' aria-current="step"' : ''}><span class="fl-dot">${p.done || i < cur ? icon('check', { size: 12, label: 'erledigt' }) : int(i + 1)}</span><span class="fl-l">${esc(p.label)}${p.grade ? ` <b class="fq-grade sm ${GRADE_CLS(p.grade)}">${esc(p.grade)}</b>` : ''}</span></li>`).join('')}</ol>
    <div class="fl-axis" role="list" aria-label="Entscheidungstage bis zum nächsten Bericht">
      <i class="fl-today" style="left:${pos(c.day)}%" aria-hidden="true"></i>
      ${marks.map((m) => `<button type="button" role="listitem" class="fl-mark k-${esc(m.kind)}" style="left:${pos(m.day)}%" data-act="firmGo" data-area="${esc(m.area ?? 'uebersicht')}" title="${esc(`${m.label} – ${dayLbl(m.day, { year: false })}`)}" aria-label="${esc(`${m.label}, ${inT(m.day - c.day)}`)}">${icon(MARK_IC[m.kind] ?? 'pin', { size: 12 })}</button>`).join('')}
    </div>
    <div class="fl-axis-l small muted"><span>${esc(dayLbl(c.start, { year: false }))}</span><span class="fl-today-l" style="left:${pos(c.day)}%">heute</span><span>Zahlen ${esc(dayLbl(c.end, { year: false }))}</span></div>
    ${marks.length ? `<ul class="fl-marks plain small">${marks.slice(0, 4).map((m) => `<li>${icon(MARK_IC[m.kind] ?? 'pin', { size: 13 })} ${esc(m.label)} <span class="muted">${inT(m.day - c.day)}</span></li>`).join('')}</ul>` : ''}
    <p class="small fl-next"><b>Jetzt:</b> ${esc(NEXT[c.phase] ?? '')} ${act}</p>`, { cls: 'fl-card' });
}

/** Investitionsbudget des Quartals: Balken (verbraucht, frei, überzogen), Posten, Kostenrahmen */
export function budgetHtml(f, { compact = false } = {}) {
  const b = f.play?.budget;
  if (!b) return '';
  const lim = Math.max(1, b.limit), tot = Math.max(lim, b.used);
  const w = (x) => `${Math.max(0, Math.min(100, (x / tot) * 100)).toFixed(1)}%`;
  const inside = Math.min(b.used, b.limit), over = Math.max(0, b.used - b.limit);
  const share = b.limit > 0 ? b.used / b.limit : 0;
  const tone = over > 0 ? 'over' : share > 0.85 ? 'tight' : 'ok';
  const items = b.items.length ? `<ul class="fb-items plain small">${b.items.map((x) => `<li><span>${esc(x.label)}</span><b class="num">${mio(x.v)}</b></li>`).join('')}</ul>` : '<p class="muted small">In diesem Quartal noch nichts ausgegeben.</p>';
  const bar = `<div class="fb-bar ${tone}" role="meter" aria-valuemin="0" aria-valuemax="${int(b.limit)}" aria-valuenow="${int(b.used)}" aria-label="${esc(`Investitionsbudget: ${mio(b.used)} von ${mio(b.limit)} verbraucht${over ? `, ${mio(over)} überzogen` : ''}`)}">
      <i class="fb-used" style="width:${w(inside)}"></i>${over ? `<i class="fb-over" style="width:${w(over)}"></i>` : ''}${b.used > b.limit ? `<i class="fb-lim" style="left:${w(b.limit)}" aria-hidden="true"></i>` : ''}</div>
    <p class="small fb-sum"><b>${mio(b.used)}</b> von ${mio(b.limit)} verbraucht · ${over ? `<span class="down">${mio(over)} überzogen (Aufschlag ${mio(b.fee)})</span>` : `noch <b>${mio(b.free)}</b> frei`}</p>`;
  if (compact) return `<div class="fb-mini" id="firmBudgetMini">${bar}</div>`;
  return card('firmBudget', `Investitionsbudget <span class="muted small">dieses Quartal</span>`, `${bar}${items}
    <p class="muted small">Richtwerte: Projektstufe ab ${mio(b.costs.project)} · Standort ${mio(b.costs.site)} · Preiskampf ${mio(b.costs.pricewar)}.${b.prev ? ` Letztes Quartal: ${mio(b.prev.used)} von ${mio(b.prev.limit)}${b.prev.over ? `, ${mio(b.prev.over)} überzogen` : ''}.` : ''}</p>
    ${help(`Die Vorstandssitzung legt den Rahmen fest: ein Quartalsgewinn (${mio(b.E)}) plus ein kleiner Teil der Kasse, mal ${String(b.factors.gewinn).replace('.', ',')} („Gewinn mitnehmen“), ${String(b.factors.normal).replace('.', ',')} („normal“) oder ${String(b.factors.offensiv).replace('.', ',')} („offensiv“). Projekte, Standorte, Werbung, Produktpflege und Preiskämpfe zehren davon. Überziehen geht nur mit Begründung: ${Math.round(b.feeK * 100)} % Aufschlag auf den überzogenen Teil (Zwischenfinanzierung), notierte Firmen verlieren zusätzlich etwas Ansehen, und die Quartalsnote sinkt.`, 'Woher kommt das Budget?')}`, { cls: `fb-card fb-${tone}` });
}

/** „Deine ersten Schritte“: Haken, kurzes Warum, Sprung in den Bereich */
export function stepsHtml(f) {
  const s = f.play?.steps;
  if (!s || !f.isFounder) return '';
  const next = s.list.find((x) => !x.done);
  return card('firmSteps', `Deine ersten Schritte <span class="muted small">${int(s.done)} von ${int(s.n)}</span>`, `
    <div class="firm-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${s.n}" aria-valuenow="${s.done}" aria-label="Erste Schritte erledigt"><i style="width:${Math.round((s.done / s.n) * 100)}%"></i></div>
    <ol class="fs-list plain">${s.list.map((x) => `<li class="${x.done ? 'ok' : ''}${x === next ? ' next' : ''}">${icon(x.done ? 'check-circle' : 'circle', { size: 16, label: x.done ? 'erledigt' : 'offen' })}
      <div><b>${esc(x.t)}</b><small>${esc(x.why)}</small></div>
      ${!x.done ? `<button type="button" class="btn small${x === next ? '' : ' ghost'}" data-act="firmGo" data-area="${esc(x.area)}" aria-label="${esc(`${x.t}: öffnen`)}">Los</button>` : ''}</li>`).join('')}</ol>`, { cls: 'fs-card' });
}

/** Quartalsnote des Vorstands: große Note, Gründe, letzte Noten */
export function gradeHtml(f) {
  const g = f.play?.grades ?? [];
  if (!g.length) return '';
  const a = g[0];
  const pos = a.reasons.filter((r) => r.v > 0), neg = a.reasons.filter((r) => r.v < 0);
  return card('firmGrade', `Quartalsnote <span class="muted small">${esc(a.label)}</span>`, `
    <div class="fq-main"><span class="fq-grade lg ${GRADE_CLS(a.grade)}" aria-label="Note ${esc(a.grade)}">${esc(a.grade)}</span>
      <ul class="fq-why plain small">${pos.map((r) => `<li class="up">${icon('check', { size: 13 })} ${esc(r.t)}</li>`).join('')}${neg.map((r) => `<li class="down">${icon('warn', { size: 13 })} ${esc(r.t)}</li>`).join('')}${a.reasons.length ? '' : '<li class="muted">ein ruhiges Quartal ohne besondere Ereignisse</li>'}</ul></div>
    ${g.length > 1 ? `<details class="fi-more"><summary>Frühere Noten</summary>${gradesRowHtml(g.slice(1), { max: 3 })}</details>` : ''}
    ${help('Die Note bewertet den Vorstand: Zahlen gegen Plan bzw. Prognose, Entwicklung des operativen Ergebnisses, gelöste oder verpasste Krisen, eingeführte und gescheiterte Projekte, gedeckte Ad-hoc-Meldungen, Hinweise der Aufsicht und den Umgang mit dem Budget. Sie ist öffentlich und steht in der Meldung zu den Quartalszahlen.', 'Wie entsteht die Note?')}`, { cls: 'fq-card' });
}

/** Hebel-Vorschau bei der Gründung („Premium + offensiv: …“) – kurze Wirkung je Kombination, ohne Zahlenversprechen */
const LEVER_FX = {
  price: { masse: ['mehr Absatz', 'weniger Marge, schwankt mit der Konjunktur'], premium: ['hohe Marge und ruhigeres Geschäft', 'weniger Absatz'] },
  invest: { gewinn: ['kaum Investitionskosten', 'kleines Budget, wenig Wachstum'], normal: ['laufende Forschung', 'normales Budget'], offensiv: ['großes Budget für Projekte', 'teuer und unsicher'] },
  focus: { ausgewogen: ['', ''], wachstum: ['Marktanteile vor Marge', 'der Vorsprung läuft aus, die Kosten bleiben'], effizienz: ['niedrigere Kosten', 'weniger Wachstum'] },
  debt: { netcash: ['kein Zinsrisiko', ''], niedrig: ['solide Bilanz', ''], mittel: ['etwas Hebel', 'Zinsen drücken die Bonität'], hoch: ['viel Hebel', 'riskant für die Bonität'] },
};
export function leverPreview(l, cat) {
  const lbl = (k, id) => cat?.[k]?.find((x) => x.id === id)?.label ?? id;
  const plus = [], minus = [];
  for (const k of ['price', 'invest', 'focus', 'debt']) { const fx = LEVER_FX[k]?.[l[k]]; if (fx?.[0]) plus.push(fx[0]); if (fx?.[1]) minus.push(fx[1]); }
  const budget = { gewinn: 'klein (×0,6)', normal: 'normal (×1)', offensiv: 'groß (×1,5)' }[l.invest] ?? 'normal';
  return `<div class="ff-lever" role="status" aria-live="polite"><p class="small"><b>${esc(lbl('price', l.price))} + ${esc(lbl('invest', l.invest))}</b>${l.focus !== 'ausgewogen' ? ` + ${esc(lbl('focus', l.focus))}` : ''}: ${esc(plus.join(', '))}${minus.length ? ` – dafür ${esc(minus.join(', '))}` : ''}.</p>
    <p class="muted small">Investitionsbudget je Quartal: ${budget}. Jede Wirkung kommt verzögert und mit Zufall; der Wettbewerb holt einen Vorsprung im Wachstum mit der Zeit ein. Nach jedem Quartalsbericht könnt ihr umsteuern.</p></div>`;
}
