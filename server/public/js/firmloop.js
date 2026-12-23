// Meine Firma, Spieltiefe: Quartals-Spielschleife als schmale Phasenleiste (die Entscheidungstage stehen im Cockpit
// unter „Als Nächstes“), Investitionsbudget des Quartals als Balken, „Deine ersten Schritte“, Quartalsnote des
// Vorstands und die Hebel-Vorschau bei der Gründung. Daten: firmView.firm.play (Server: firmplay.js).
import { esc, int } from './util.js';
import { icon } from './icons.js';
import { mio, card, help } from './firmfmt.js';
import { gradesRowHtml } from './firmpub.js';

const GRADE_CLS = (g) => (/^A/.test(g) ? 'g-a' : /^B/.test(g) ? 'g-b' : /^C/.test(g) ? 'g-c' : 'g-d');
const inT = (d) => (d < 0 ? 'überfällig' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} Tagen`);
const NEXT = { bilanz: 'Zahlen und Quartalsnote ansehen, dann die Vorstandssitzung.', vorstand: 'Der Vorstand legt Kurs und Investitionsbudget fest.', initiativen: 'Projekte, Standorte und Marke angehen, im Rahmen des Budgets.', zwischenstand: 'Zwischenstand prüfen, Krisen lösen, Projektstufen entscheiden.', bericht: 'Die Quartalszahlen kommen.' };

/** Quartalsleiste: sechs Schritte in einer schmalen Zeile, heute markiert, daneben was gerade dran ist und bis wann */
export function loopHtml(f) {
  const c = f.play?.cycle;
  if (!c) return '';
  const cur = c.phases.findIndex((p) => p.id === c.phase);
  const go = c.phase === 'vorstand' && f.isFounder ? ['vorstand', 'Zur Vorstandssitzung'] : c.phase === 'bilanz' ? ['berichte', 'Bilanz ansehen'] : null;
  return `<section class="ck-loop" id="firmLoop" aria-label="Ablauf des Quartals">
    <div class="ck-loop-t"><h2>${cur >= 0 ? `Schritt ${int(cur + 1)} von ${int(c.phases.length)}: ${esc(c.phases[cur].label)}` : 'Quartal'}</h2><p><span class="ck-why">${esc(NEXT[c.phase] ?? '')}</span> Quartalszahlen ${inT(c.end - c.day)}.</p></div>
    <ol class="ck-steps">${c.phases.map((p, i) => `<li class="${i === cur ? 'now' : p.done || i < cur ? 'done' : ''}"${i === cur ? ' aria-current="step"' : ''}><i aria-hidden="true"></i><span>${esc(p.label)}${p.grade ? ` <b class="fq-grade sm ${GRADE_CLS(p.grade)}">${esc(p.grade)}</b>` : ''}</span></li>`).join('')}</ol>
    ${go ? `<button type="button" class="btn small ghost" data-act="firmGo" data-area="${go[0]}">${go[1]}</button>` : ''}</section>`;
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

/** „Deine ersten Schritte“: der nächste Schritt groß, die ganze Liste aufklappbar */
export function stepsHtml(f) {
  const s = f.play?.steps;
  if (!s || !f.isFounder) return '';
  const next = s.list.find((x) => !x.done);
  return `<section class="ck-first" id="firmSteps"><div class="ck-first-h"><div><small class="ck-over">Deine ersten Schritte, ${int(s.done)} von ${int(s.n)} erledigt</small><h2>${esc(next ? next.t : 'Alles geschafft')}</h2>${next ? `<p>${esc(next.why)}</p>` : ''}</div>
      ${next ? `<button type="button" class="btn ghost" data-act="firmGo" data-area="${esc(next.area)}" aria-label="${esc(`${next.t}: öffnen`)}">Los</button>` : ''}</div>
    <div class="firm-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${s.n}" aria-valuenow="${s.done}" aria-label="Erste Schritte erledigt"><i style="width:${Math.round((s.done / s.n) * 100)}%"></i></div>
    <details class="tm-fold" data-k="ck-first"><summary>Alle Schritte ansehen</summary><div class="tm-fold-b"><ol class="fs-list plain">${s.list.map((x) => `<li class="${x.done ? 'ok' : ''}${x === next ? ' next' : ''}">${icon(x.done ? 'check-circle' : 'circle', { size: 16, label: x.done ? 'erledigt' : 'offen' })}
      <div><b>${esc(x.t)}</b><small>${esc(x.why)}</small></div>
      ${!x.done ? `<button type="button" class="btn small ghost" data-act="firmGo" data-area="${esc(x.area)}" aria-label="${esc(`${x.t}: öffnen`)}">Los</button>` : ''}</li>`).join('')}</ol></div></details></section>`;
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
