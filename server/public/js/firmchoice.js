// Meine Firma: „Entscheidung zum Vergleichen“ – ein Baustein für alle Entscheidungen mit Alternativen (Vorstandsanlass,
// Anfragen und Gegenangebote im Vertrieb, Verträge der Großkunden, Einkauf, Logistik, Krise, Bankgespräch, Liquidität,
// Projektstufen). Zwei bis drei Karten nebeneinander: Titel, Balken für Chance und Ertrag, Kosten und Risiko, ein Knopf;
// die Empfehlung ist markiert, „ohne Entscheidung gilt …“ steht einmal darunter, weitere Möglichkeiten sind aufklappbar.
// Dazu die Liste „Jetzt entscheiden“ (decisions) fürs Cockpit. Nur Darstellung: Beträge und Chancen kommen vom Server,
// die Klicks behandeln dieselben Aktionen wie bisher (firmctl.js, firmdepth.js, firmpaket1.js).
import { esc, int, num } from './util.js';
import { mio, sMio, kEur } from './firmfmt.js';

/** darf der Betrachter im Bereich der Lieferkette entscheiden? (Gründer immer, Mitgründer im zugewiesenen Bereich) */
export const canArea = (f, area) => !!f?.isFounder || (f?.depth?.sc?.mine ?? []).includes(area);

const TOP = 3;
/** so viele Karten ohne „weitere Möglichkeiten“ nebeneinander (vier kurze gehen noch) */
const ALL = 4;
/** Beträge nicht vor der Einheit umbrechen */
export const nb = (t) => String(t).replace(/Depot-€/g, 'Depot\u2011€').replace(/ (Mio\.|Tsd\.|€|%|Depot)/g, '\u00a0$1');
const pc = (p) => `${num(p * 100, 0)} %`;
const inDays = (d) => (d < 0 ? 'überfällig' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} Tagen`);

/** Betrag einer Möglichkeit: unter einer Million in Tausend, damit sich nahe Werte unterscheiden (0,1 und 0,1 Mio. € nicht) */
export const eur = (v, sign = false) => {
  if (!Number.isFinite(v)) return '–';
  if (Math.abs(v) < 500) return '±0 €';
  if (Math.abs(v) >= 999_500) return sign ? sMio(v) : mio(v);
  return `${v < 0 ? '−' : sign ? '+' : ''}${int(Math.abs(v) / 1e3)} Tsd. €`;
};

/** Uhrzeit der Frist („heute 20:00 Uhr“; im Zeitraffer die echte Uhrzeit) */
export function dueTxt(ts) {
  if (!Number.isFinite(ts)) return 'heute Abend';
  const d = new Date(ts), now = new Date();
  const t = `${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
  return d.toDateString() === now.toDateString() ? `heute ${t}` : `${d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })} ${t}`;
}

// ================================================================ Reihenfolge und Merkmale
const best = (list, f) => { let b = null; for (const o of list) { const v = f(o); if (Number.isFinite(v) && (!b || v > b.v + 1e-9)) b = { o, v }; } return b?.o ?? null; };
/** unterscheidet sich ein Wert überhaupt? (sonst ist „höchste Chance“ keine Aussage) */
const varies = (list, f) => new Set(list.map(f).filter(Number.isFinite)).size > 1;
/**
 * Welche Möglichkeiten vorn stehen (rein, testbar): Empfehlung, höchste Chance, höchster Ertrag, dann der beste Rest.
 * Bis zu vier Möglichkeiten bleiben alle sichtbar – in ihrer Reihenfolge, die Empfehlung zuerst.
 * → { top, rest, tags: Map(id → [Texte]) }
 */
export function rankOpts(opts, rec = null) {
  const tags = new Map(opts.map((o) => [o.id, []]));
  const live = opts.filter((o) => !o.off);
  const sure = live.filter((o) => o.sure);   // gibt es eine Antwort ganz ohne Risiko, trägt sie das Merkmal statt „höchste Chance“
  for (const o of sure) if (sure.length < live.length) tags.get(o.id).push('ohne Risiko');
  const pBest = !sure.length && varies(live, (o) => o.p) ? best(live, (o) => o.p) : null;
  const vBest = varies(live, (o) => o.val) ? best(live, (o) => o.val) : null;
  // gleich gute Möglichkeiten bekommen das Merkmal gemeinsam (92 % und 92 %)
  if (pBest) for (const o of live) if (Math.round(o.p * 100) === Math.round(pBest.p * 100)) tags.get(o.id).push('höchste Chance');
  if (vBest) for (const o of live) if (o.val >= vBest.val - 1e-9) tags.get(o.id).push(o.valTag ?? 'höchster Ertrag');
  const r = opts.find((o) => o.id === rec) ?? null;
  if (opts.length <= ALL) return { top: r ? [r, ...opts.filter((o) => o !== r)] : [...opts], rest: [], tags };
  const top = [];
  for (const o of [r, pBest, vBest]) if (o && !top.includes(o)) top.push(o);
  for (const o of opts.filter((x) => !top.includes(x)).sort((a, b) => (b.mean ?? b.val ?? 0) - (a.mean ?? a.val ?? 0))) { if (top.length >= TOP) break; top.push(o); }
  return { top: top.slice(0, TOP), rest: opts.filter((o) => !top.includes(o)), tags };
}

// ================================================================ Darstellung
const bar = (label, val, w, cls = '', from = 0) => `<div class="fo-bar"><span class="fo-bar-l">${esc(label)}</span><b>${val}</b><span class="fo-track" aria-hidden="true"><i class="${cls}" style="left:${from.toFixed(1)}%;width:${Math.max(0, w).toFixed(1)}%"></i></span></div>`;
/** Balken eines Betrags: gemeinsame Skala aller Möglichkeiten; Nulllinie in der Mitte, wenn Gewinne und Verluste vorkommen */
function valBar(o, scale) {
  const v = o.val, neg = scale.mixed;
  const w = scale.max > 0 ? (Math.abs(v) / scale.max) * (neg ? 50 : 100) : 0;
  return bar(o.valLbl ?? 'Ertrag', nb(eur(v, neg || v < 0)), w, v < 0 ? 'neg' : 'pos', neg ? (v < 0 ? 50 - w : 50) : 0).replace('fo-track"', neg ? 'fo-track mid"' : 'fo-track"');
}
function optHtml(o, c, scale, tags, lead) {
  const isRec = o.id === c.rec;
  const data = Object.entries({ ...c.data, ...o.data }).filter(([, v]) => v != null).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const facts = (o.facts ?? []).filter(Boolean);
  const marks = [...(isRec ? ['<span class="fo-tag rec">Empfehlung</span>'] : []), ...tags.map((t) => `<span class="fo-tag">${esc(t)}</span>`)];
  return `<li class="fo-card${isRec ? ' rec' : ''}${o.off ? ' off' : ''}">
    <div class="fo-h"><h4>${esc(o.label)}</h4>${marks.length ? `<p class="fo-tags">${marks.join('')}</p>` : ''}</div>
    ${o.text ? `<p class="fo-t">${esc(nb(o.text))}</p>` : ''}
    ${Number.isFinite(o.p) || Number.isFinite(o.val) ? `<div class="fo-bars">${Number.isFinite(o.p) ? bar(o.pLbl ?? 'Chance', o.p >= 0.9995 ? 'sicher' : pc(o.p), Math.min(1, o.p) * 100, 'p') : ''}${Number.isFinite(o.val) ? valBar(o, scale) : ''}</div>` : ''}
    ${facts.length ? `<dl class="fo-facts">${facts.map(([k, v, cls]) => `<div><dt>${esc(k)}</dt><dd${cls ? ` class="${cls}"` : ''}>${esc(nb(v))}</dd></div>`).join('')}</dl>` : ''}
    <button type="button" class="btn${isRec && lead ? '' : ' ghost'} fo-go" data-act="${esc(c.act)}" data-label="${esc(o.label)}"${data}${o.off || c.disabled ? ' disabled' : ''} aria-label="${esc(`${o.label} wählen`)}">${o.off ? esc(o.off) : 'Wählen'}</button></li>`;
}
/**
 * Baustein: c = { act (data-act), data (gemeinsame data-Attribute), opts: [{id, label, text, p, pLbl, val, valLbl, valTag,
 * mean, facts: [[Name, Wert, Klasse]], off (Grund), data}], rec, fall (Satz „ohne Entscheidung …“), disabled, who, more }
 * lead: false → auch die Empfehlung mit ruhigem Knopf (eine zweite Entscheidung auf derselben Seite)
 */
export function choiceHtml(c, { lead = true } = {}) {
  if (!c?.opts?.length) return '';
  const { top, rest, tags } = rankOpts(c.opts, c.rec);
  const vals = c.opts.map((o) => o.val).filter(Number.isFinite);
  const scale = { max: Math.max(0, ...vals.map(Math.abs)), mixed: vals.some((v) => v < 0) && vals.some((v) => v > 0) };
  const li = (o) => optHtml(o, c, scale, tags.get(o.id) ?? [], lead);
  // am Handy steht zuerst nur die Empfehlung; die übrigen holt eine Zeile darunter (Stil .fo-all, am PC unsichtbar)
  const fold = c.rec != null && top[0]?.id === c.rec && top.length > 1;
  return `<div class="fo">
    <ul class="fo-list plain n${top.length}">${top.map(li).join('')}</ul>
    ${fold ? `<details class="tm-fold fo-all" data-k="fa-${esc(c.key ?? c.act)}"><summary>Mit ${int(c.opts.length - 1)} anderen vergleichen</summary></details>` : ''}
    ${rest.length ? `<details class="tm-fold fo-more" data-k="fo-${esc(c.key ?? c.act)}"><summary>${esc(c.more ?? 'Alle Möglichkeiten')} <small class="muted">(${int(rest.length)} weitere)</small></summary><div class="tm-fold-b"><ul class="fo-list plain n${Math.min(TOP, rest.length)}">${rest.map(li).join('')}</ul></div></details>` : ''}
    ${c.fall || c.who ? `<p class="fo-fall">${c.fall ? esc(nb(c.fall)) : ''}${c.who ? ` <b>${esc(c.who)}</b>` : ''}</p>` : ''}
  </div>`;
}

// ================================================================ Entscheidungen in dieses Muster bringen
const FOUNDER = 'Entscheiden kann nur der Gründer.';
const who = (f) => (f.isFounder ? {} : { disabled: true, who: FOUNDER });
const perQ = (k) => kEur(k, { plain: true, pct: false });

/** Vorstandsanlass: keine Empfehlung (jede Antwort hat ihren Preis); Chance = günstiger Ausgang, Balken = Mittelwert */
export function anlassChoice(f) {
  const a = f.anlass?.cur;
  if (!a) return null;
  const opts = a.options.map((o) => {
    const later = [...(o.later ?? [])].sort((x, y) => (y.v - x.v) || (y.level - x.level));
    const good = later[0], bad = later.length > 1 ? later.at(-1) : null;
    const out = (l) => (l.v ? eur(l.v, true) : l.level ? `Gewinn ${perQ(l.level)}` : null);
    return { id: o.id, label: o.label, text: o.short, p: bad ? good.p : null, sure: !bad, pLbl: 'Chance auf guten Ausgang', val: o.ev, valLbl: 'Im Mittel', valTag: 'im Mittel am besten', data: { opt: o.id },
      facts: [['Kosten sofort', o.cost ? eur(o.cost) : 'keine'],
        good && out(good) ? ['Geht es gut', out(good), 'up'] : null,
        bad ? [`Sonst (${pc(bad.p)})`, out(bad) ?? (o.cost ? 'Einsatz verloren' : 'kein Ertrag'), 'down'] : null,
        o.level ? ['Gewinn dauerhaft', perQ(o.level), o.level > 0 ? 'up' : 'down'] : null,
        o.mood ? ['Stimmung im Team', `${o.mood > 0 ? '+' : '−'}${num(Math.abs(o.mood), 0)}`, o.mood > 0 ? 'up' : 'down'] : null] };
  });
  const def = a.options.find((o) => o.def);
  return { key: 'anlass', act: 'firmAnlassOpt', opts, rec: null, fall: `${def ? `Ohne Entscheidung bis ${dueTxt(a.dueAt)} gilt „${def.label}“.` : ''}${a.budget ? ' Der Einsatz kommt aus dem Quartalsbudget.' : ''} Spätere Folgen zeigen sich mit dem nächsten Bericht.`.trim(), ...who(f) };
}
/** Entscheidung der Lieferkette (Einkauf, Logistik, Vertrieb): p = Chance, ev = erwarteter Deckungsbeitrag, falls vorhanden */
export function scChoice(f, d) {
  const offers = d.opts.some((o) => Number.isFinite(o.p) && Number.isFinite(o.ev));
  const opts = d.opts.map((o) => {
    const has = Number.isFinite(o.p) && Number.isFinite(o.ev) && o.p > 0;
    return { id: o.id, label: o.label, data: { opt: o.id }, text: has ? String(o.short ?? '').split(/ · | – /)[0] : o.short,
      ...(has ? { p: o.p, val: o.ev / o.p, mean: o.ev, valLbl: 'Ertrag bei Abschluss', facts: [['Im Mittel', eur(o.ev)]] } : {}) };
  });
  const rec = d.opts.find((o) => o.id === d.rec);
  const free = canArea(f, d.area);
  return { key: `sc-${d.id}`, act: 'firmScDecide', data: { id: d.id }, opts, rec: d.rec, more: offers ? 'Alle Angebote' : 'Alle Möglichkeiten',
    fall: rec ? `Ohne Entscheidung gilt nach der Frist (${Number.isFinite(d.left) ? inDays(d.left) : `Handelstag ${int(d.due)}`}) die Empfehlung „${rec.label}“.` : '', ...(free ? {} : { disabled: true, who: FOUNDER }) };
}
/** Verlängerung eines Großkundenvertrags: halten, Rabatt, Zusatzleistung */
export function clientChoice(f, c) {
  const r = c?.renew;
  if (!r) return null;
  const rab = r.rabattE != null ? `${eur(r.rabattE)} je Quartal` : `${num(r.rabatt * 100, 2)} % Marge`;
  const [q0, q1] = r.termQ ?? [2, 6];
  const opts = [
    { id: 'halten', label: 'Halten', text: 'Zu den bisherigen Bedingungen weiter', p: r.p.halten, facts: [['Kosten', 'keine']] },
    { id: 'rabatt', label: 'Rabatt', text: 'Weniger Marge, solange der neue Vertrag läuft', p: r.p.rabatt, facts: [['Kosten', rab], ['Laufzeit', `${int(q0)} bis ${int(q1)} Quartale`], r.rabattE != null ? ['Zusammen', `${eur(r.rabattE * q0)} bis ${eur(r.rabattE * q1)}`] : null] },
    { id: 'service', label: 'Zusatzleistung', text: 'Einmal investieren, die Zufriedenheit steigt', p: r.p.service, facts: [['Kosten', `einmalig ${eur(r.service)}`], ['Woher', 'Quartalsbudget']] },
  ].map((o) => ({ ...o, pLbl: 'Chance auf Verlängerung', data: { choice: o.id } }));
  return { key: `client-${c.id}`, act: 'p1Client', data: { id: c.id }, opts, rec: null, fall: `Ohne Entscheidung gilt „Halten“.${c.lossE ? ` Geht der Kunde, fehlen etwa ${eur(c.lossE)} Gewinn je Quartal.` : ''}`, ...who(f) };
}
/** Krise: sofortige Kosten und Folgen im Mittel */
export function crisisChoice(f) {
  const k = f.ctl?.crisis;
  if (!k) return null;
  const opts = k.options.map((o) => ({ id: o.id, label: o.label, text: o.short, val: -o.exp, valLbl: 'Im Mittel insgesamt', valTag: 'im Mittel am günstigsten', data: { opt: o.id, cost: mio(o.cost) }, facts: [['Kosten sofort', o.cost ? eur(o.cost) : 'keine']] }));
  const worst = k.options.find((o) => o.worst);
  return { key: 'crisis', act: 'firmCrisisOpt', opts, rec: null, fall: worst ? `Ohne Entscheidung bis Handelstag ${int(k.due)} gilt „${worst.label}“.` : '', ...who(f) };
}
/** Bankgespräch und drohende Zahlungsunfähigkeit: Text, Kosten, Grund für nicht mögliche Antworten */
const plainChoice = (f, key, act, list, fall) => ({ key, act, opts: list.map((o) => ({ id: o.id, label: o.label, text: o.off ? `${o.text}. Nicht möglich: ${o.off}` : o.text, off: o.off ? 'Nicht möglich' : null, data: { opt: o.id }, facts: [['Kosten', o.cost ? eur(o.cost) : 'keine']] })), rec: null, fall, ...who(f) });
export const bankChoice = (f) => (f.risk?.talk ? plainChoice(f, 'bank', 'firmBankOpt', f.risk.talk.options, 'Ohne Antwort kündigt die Bank den Kredit.') : null);
export const liqChoice = (f) => (f.acc?.liq?.case ? plainChoice(f, 'liq', 'firmLiqOpt', f.acc.liq.case.options, 'Ohne Abhilfe ist die Firma zur Frist zahlungsunfähig.') : null);
/** Stufenentscheidung eines Projekts */
export function stageChoice(f, x) {
  const k = x.pick;
  if (!k) return null;
  const opts = k.options.map((o) => ({ id: o.id, label: o.label, text: o.short, data: { opt: o.id }, ...(o.id === 'stopp'
    ? { facts: [['Bisher ausgegeben', `${eur(o.spent)}, verloren`, 'down'], ['Weitere Kosten', 'keine']] }
    : { p: o.p, pLbl: 'Chance der Stufe', facts: [['Kosten', eur(o.cost)], ['Dauer', `etwa ${int(o.days)} Handelstage`]] }) }));
  return { key: `stage-${x.id}`, act: 'firmStageOpt', data: { id: x.id }, opts, rec: null, fall: 'Ohne Entscheidung geht es weiter wie geplant.', ...who(f) };
}

// ================================================================ „Jetzt entscheiden“ im Cockpit
const RANK = { warn: 0, hint: 1, idea: 2 };
/** Dringlichkeit: Krise, Bank, Liquidität und Ernstes in den nächsten zwei Handelstagen, dann alles nach Frist, Ideen zuletzt */
const urg = (x) => (x.level === 'idea' ? 2 : x.now || (x.level === 'warn' && (x.left ?? 0) <= 2) ? 0 : 1);
/**
 * Alle offenen Entscheidungen der Firma in einer Reihe: { key, level, title, text, due (Text), left (Handelstage), area,
 * mine (darf der Betrachter entscheiden), choice (Baustein oder null) }. Dringlichstes zuerst; bei gleicher Frist vor
 * den übrigen, was sich direkt hier entscheiden lässt. Mitgründer sehen zuerst, was sie selbst entscheiden dürfen.
 */
export function decisions(f) {
  const day = f.info?.day ?? (f.info?.cal?.[0] ? f.info.cal[0].day - f.info.cal[0].in : null);
  const out = [];
  const add = (x) => { if (!out.some((y) => y.key === x.key)) out.push({ choice: null, left: null, ...x, due: x.due ?? (x.left != null ? inDays(x.left) : ''), mine: x.mine ?? !!f.isFounder }); };
  const l = f.acc?.liq?.case, b = f.risk?.talk, k = f.ctl?.crisis, a = f.anlass?.cur;
  if (l) add({ key: 'liq', now: true, level: 'warn', title: 'Zahlungsunfähigkeit droht', text: 'Die Kreditlinie ist überzogen. Bis zur Frist braucht die Firma Geld oder eine Umschuldung.', left: Math.max(0, l.left), area: 'finanzen/kasse', choice: liqChoice(f) });
  if (k) add({ key: 'crisis', now: true, level: 'warn', title: `Krise: ${k.title}`, text: k.story?.text ?? k.text, left: Math.max(0, k.left), area: 'geschaeft/lage', choice: crisisChoice(f) });
  if (b) add({ key: 'bank', now: true, level: 'warn', title: 'Bankgespräch: Kreditauflagen gebrochen', text: `Die Bank verlangt eine Antwort${b.reasons?.length ? `: ${b.reasons.join(', ')}` : ''}.`, left: Math.max(0, b.left), area: 'finanzen/finanzierung', choice: bankChoice(f) });
  if (a) add({ key: 'anlass', level: 'hint', title: a.title, text: a.text, left: 0, due: `bis ${dueTxt(a.dueAt)}`, area: 'geschaeft/lage', choice: anlassChoice(f) });
  for (const t of f.info?.todo ?? []) {
    if ((t.id.startsWith('crisis') && k) || (t.id === 'liq' && l)) continue;
    const x = { key: t.id, level: t.level, title: t.title, text: t.text, left: t.due != null && day != null ? t.due - day : null, area: t.area ?? 'uebersicht', mine: !t.founder || !!f.isFounder };
    if (t.id.startsWith('sc-')) {
      const d = (f.depth?.sc?.dec ?? []).find((y) => `sc-${y.id}` === t.id);
      if (d) Object.assign(x, { text: d.text || t.text, choice: scChoice(f, d), mine: canArea(f, d.area) });
    } else if (t.id.startsWith('client-')) {
      const c = (f.p1?.clients?.list ?? []).find((y) => `client-${y.id}` === t.id);
      if (c?.renew) Object.assign(x, { text: `Der Vertrag läuft aus. ${c.name} steht für ${num(c.share * 100, 0)} % des Umsatzes, Zufriedenheit ${int(c.sat)} von 100.`, choice: clientChoice(f, c) });
    }
    add(x);
  }
  return out.map((x, i) => ({ x, i })).sort((p, q) => (q.x.mine - p.x.mine) || urg(p.x) - urg(q.x)
    || (p.x.left ?? 1e9) - (q.x.left ?? 1e9) || (RANK[p.x.level] ?? 1) - (RANK[q.x.level] ?? 1) || (!!q.x.choice - !!p.x.choice) || p.i - q.i).map((y) => y.x);
}
