// Meine Firma, Tiefe: Produkte mit Lebenszyklus, Marktanteil (Diagramm), Schlüsselpersonen, Meilensteine und Zukäufe.
// Die Regeln stehen auf dem Server (firmrules.js Abschnitt 9, firmdepth.js, firmbuy.js); hier nur Darstellung und
// Formulare. Reiter „Produkte“ und „Zukäufe“, Karten in „Personal & Standorte“ und „Marke“, Kacheln und Meilensteine
// auf der Übersicht, öffentlicher Teil in der Unternehmensansicht und im Firmenporträt.
import { S } from './state.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, frac, plural } from './util.js';
import { paint, lineChart } from './charts.js';
import { burstFrom } from './celebrate.js';
import { art } from './art.js';
import { pplPic, orgChartHtml } from './art/pplui.js';   // Porträts der Bewerber und Organigramm
import { productPicHtml } from './firmscene.js';   // großes Bild je Produkt
import { prodBadgesHtml, prodScHtml, prodScHelp, relaunchClsHtml, scDecHtml } from './firmsc.js';   // Lieferkette: Stückrechnung, Preisklasse, Qualität

/** Beträge: gemeinsame Skala (firmfmt.js) – ab 50 Tsd. € in Mio. €, darunter Tsd. € bzw. € */
import { mio, help, tidy, fold } from './firmfmt.js';   // eine Skala für alle Firmenbeträge; Erklärungen aufklappbar am Kartenende
const sgnMio = (x) => (Number.isFinite(x) && x > 0 ? `+${mio(x)}` : mio(x));
const pc = (x, d = 1) => frac(x, d);
const card = (title, body, extra = '') => `<div class="card"${extra}><h2 class="card-h">${title}</h2><div class="body">${tidy(body)}</div></div>`;
const onlyFounder = (f) => (f.isFounder ? '' : '<p class="note small">Entscheidungen trifft der Gründer (Vorstand); Mitgründer sehen alles mit.</p>');
const PHASE_CLS = { anlauf: 'ph-a', wachstum: 'ph-w', reife: 'ph-r', rueckgang: 'ph-d' };
const PHASE_ORDER = ['anlauf', 'wachstum', 'reife', 'rueckgang'];
const PHASE_LBL = { anlauf: 'Anlauf', wachstum: 'Wachstum', reife: 'Reife', rueckgang: 'Rückgang' };

// ================================================================ Übersicht
/** zusätzliche Kacheln für die Übersicht (in die Kachelreihe von firmctl.js) */
export function depthTilesHtml(f) {
  const d = f.depth;
  if (!d) return '';
  const t = (k, label, big, small, cls = '') => `<button type="button" class="firm-tile${cls ? ` ${cls}` : ''}" data-act="firmTab" data-tab="${k}"><small>${esc(label)}</small><b>${big}</b><span>${small}</span></button>`;
  const ph = PHASE_ORDER.map((p) => [p, d.products.filter((x) => x.phase === p).length]).filter(([, n]) => n);
  const care = d.products.some((x) => x.canCare && x.phase === 'rueckgang');
  const b = f.buy;
  const inb = b?.inbound;
  const sh = d.share;
  return `${t('geschaeft/produkte', 'Produkte & Marktanteil', `${int(d.products.length)} / ${int(d.prodMax)}`, `${ph.length ? ph.map(([p, n]) => `${int(n)} ${PHASE_LBL[p]}`).join(' · ') : 'noch keins'} · Anteil ${pc(sh.now)}${sh.rank ? ` (Platz ${int(sh.rank)})` : ''}`, care ? 'alert' : '')}
    ${b ? t('zukaeufe', 'Zukäufe', inb ? 'Angebot!' : b.pending ? esc(b.pending.name) : int(b.done.length), inb ? `${esc(inb.fromName)} bietet ${mio(inb.total)}` : b.pending ? esc(b.pending.statusText) : b.listed ? `${int(b.used)} von ${int(b.perSeason)} je Saison` : 'nach dem Börsengang', inb ? 'alert' : '') : ''}`;
}
/** Karte „Meilensteine“ (Übersicht) */
export function milesCardHtml(f) {
  const d = f.depth;
  if (!d) return '';
  const done = d.miles.filter((m) => m.done).length;
  return card(`Meilensteine <span class="muted small">${int(done)} von ${int(d.miles.length)} · ${int(d.milePts)} Ranglistenpunkte</span>`, `
    <ul class="fd-miles" aria-label="Meilensteine der Firma">${d.miles.map((m) => `<li class="fd-mile${m.done ? ' done' : ''}" title="${esc(m.text)}">${art(m.art, { cls: 'fd-mile-art', label: m.done ? `${m.label} erreicht` : `${m.label} offen` })}<b>${esc(m.label)}</b><small>${m.done ? `Tag ${int(m.day)} · +${int(m.pts)}` : `+${int(m.pts)} Punkte`}</small></li>`).join('')}</ul>
    <p class="small muted">Abzeichen erscheinen im Firmenporträt. Jeder Meilenstein bringt Punkte in der Unternehmer-Rangliste – zusammen höchstens 25, damit Wertsteigerung und Dividenden das Wichtigste bleiben.</p>`, ' id="firmMilesCard"');
}
/** Hinweis auf ein eingehendes Kaufangebot (Übersicht eines Startups) */
export function inboundHtml(f) {
  const x = f.buy?.inbound;
  if (!x) return '';
  return `<div class="card fd-inbound" id="firmBuyInbound"><h2 class="card-h">Kaufangebot von ${esc(x.fromName)}</h2><div class="body">
    <p><b>${mio(x.total)}</b> für die ganze Firma – ${num(x.price)} € je Aktie, ${pc(x.prem, 0)} über dem fairen Wert (${mio(x.fair)}). Antwort bis Handelstag ${int(x.due)} (noch ${int(Math.max(0, x.left))} T.).</p>
    <p class="small">Nehmt ihr an, prüft die Börsenaufsicht den Kauf; danach erhalten alle Inhaber Bargeld im Verhältnis ihrer Anteile, und eure Firma geht in der Käuferin auf (Produkte, Standorte und freie Führungsposten gehen mit).</p>
    ${f.isFounder ? '<div class="row-actions"><button type="button" class="btn buy" data-act="firmBuyAns" data-op="accept">Annehmen …</button> <button type="button" class="btn ghost" data-act="firmBuyAns" data-op="decline">Ablehnen</button></div>' : onlyFounder(f)}
  </div></div>`;
}

// ================================================================ Reiter „Produkte“
function productsCard(f) {
  const d = f.depth;
  const row = (x) => { const pic = productPicHtml(f, x); return `<li class="fd-prod ${PHASE_CLS[x.phase] ?? ''}${pic ? ' pic' : ''}" id="fdProd-${esc(x.id)}">${pic}<div class="fd-prod-b">
      <div class="fd-prod-h"><b>${esc(x.name)}</b>${x.jv ? ' <span class="badge-s">Joint Venture</span>' : ''}${x.start ? ' <span class="badge-s" title="Aus dem Stammgeschäft der Gründung">Startprodukt</span>' : ''}${prodBadgesHtml(x)} <span class="fd-phase">${esc(x.phaseLabel)}</span></div>
      ${x.desc || x.code ? `<p class="small fd-prod-desc">${x.desc ? esc(x.desc) : ''}${x.code && !x.start ? ` <span class="muted">(aus dem Projekt ${esc(x.code)})</span>` : ''}</p>` : ''}
      <div class="fd-curve" role="img" aria-label="Lebenszyklus: ${esc(x.phaseLabel)}, ${int(x.age)} Quartale am Markt">${PHASE_ORDER.map((p) => `<span class="${p === x.phase ? 'on' : ''}">${esc(PHASE_LBL[p])}</span>`).join('')}</div>
      <p class="small muted">${int(x.age)} ${plural(x.age, 'Quartal', 'Quartale')} am Markt · Beitrag <b>${mio(x.eur ?? 0)}</b> je Quartal (Höchstwert ${mio(x.eurPeak ?? 0)})${x.phase === 'reife' && x.left != null ? ` · Reife noch ${int(x.left)} ${plural(x.left, 'Quartal', 'Quartale')}` : ''}${x.care ? ` · ${int(x.care)} Relaunch(es)` : ''}</p>
      ${x.start ? '<p class="small muted fd-start">Startprodukt aus dem Stammgeschäft: Sein Lebenszyklus ist im Gewinnniveau schon eingeplant – das Stammgeschäft fängt den Rückgang auf. Ein Relaunch oder ein Nachfolgeprojekt bringt Gewinn über diesem Plan.</p>' : ''}
      ${prodScHtml(x)}
      ${f.isFounder && (x.phase === 'reife' || x.phase === 'rueckgang') ? `${relaunchClsHtml(x)}<button type="button" class="btn small${x.phase === 'rueckgang' ? '' : ' ghost'}" data-act="firmProdCare" data-id="${esc(x.id)}" data-name="${esc(x.name)}" data-cost="${esc(mio(x.careCost))}"${x.canCare ? '' : ' disabled'}>Relaunch (${mio(x.careCost)})</button>` : ''}
      ${f.isFounder ? `<button type="button" class="btn small ghost" data-act="firmProdRename" data-id="${esc(x.id)}" data-name="${esc(x.name)}">Umbenennen …</button>` : ''}
    </div></li>`; };
  return card(`Produkte <span class="muted small">${int(d.products.length)} von höchstens ${int(d.prodMax)}</span>`, `
    ${d.products.length ? `<ul class="fd-prods">${d.products.map(row).join('')}</ul>` : '<p class="muted">Noch kein Produkt am Markt. Ein erfolgreich abgeschlossenes Projekt (Abschnitt „Projekte“ weiter unten) wird zum Produkt.</p>'}
    ${scDecHtml(f)}
    ${d.products.some((x) => x.cls) ? prodScHelp() : ''}
    <p class="small">Jedes Produkt durchläuft <b>Anlauf → Wachstum → Reife → Rückgang</b>. Seine Wirkung auf das Gewinnniveau folgt der Kurve und wird mit jedem Quartalsbericht nachgeführt. Ein <b>Relaunch</b> kostet Geld aus der Firmenkasse und verlängert die Reife (höchstens zweimal je Produkt, im Rückgang zurück in die Reife). Bei mehr als ${int(d.prodMax)} Produkten nimmt die Firma das älteste vom Markt.${d.products.some((x) => x.start) ? ' <b>Startprodukte</b> bringt die Firma von der Gründung mit; sie zählen nicht zur Marktsättigung neuer Projekte und nicht für die Meilensteine.' : ''}</p>
    ${d.prodOld.length ? `<details><summary class="small">Frühere Produkte (${int(d.prodOld.length)})</summary><ul class="small firm-dec">${d.prodOld.map((x) => `<li>${esc(x.name)} – ${esc(x.how)} (Tag ${int(x.day)})</li>`).join('')}</ul></details>` : ''}
    ${onlyFounder(f)}`, ' id="firmProductsCard"');
}
function shareCard(f, { chart = true } = {}) {
  const s = f.depth.share;
  const dl = s.delta != null && Math.abs(s.delta) >= 0.0005 ? ` <span class="${s.delta > 0 ? 'up' : 'down'}">${s.delta > 0 ? '+' : '−'}${num(Math.abs(s.delta) * 100, 1)} Pkt.</span>` : '';
  return card('Marktanteil in der Branche', `
    <div class="kpis"><div><small>Anteil am Branchenumsatz</small><b>${pc(s.now)}</b><small>Umsatz ${mio(s.rev)} von ${mio(s.total)} (erwartet, je Jahr) · seit dem letzten Bericht${dl || ' unverändert'}</small></div><div><small>Platz</small><b>${s.rank ? int(s.rank) : '–'}</b><small>von ${int(s.n)} Anbietern</small></div><div><small>Jahresumsatz</small><b>${mio(s.year ?? s.rev)}</b><small>${s.yearN >= 4 ? 'Summe der letzten vier Quartale' : s.yearN > 0 ? `hochgerechnet aus ${int(s.yearN)} ${plural(s.yearN, 'Quartal', 'Quartalen')}` : 'erwartet, noch keine Quartalszahlen'}</small></div></div>
    ${chart ? `<div class="chart-wrap fd-chart"><canvas id="fdShareChart" role="img" aria-label="Marktanteil je Quartal"></canvas></div>` : ''}
    <div class="scroll-x"><table class="mini-t"><thead><tr><th>Anbieter</th><th class="num">Anteil</th></tr></thead><tbody>
      ${s.top.map((r) => `<tr${r.me ? ' class="me"' : ''}><td>${esc(r.name)}${r.player && !r.me ? ' <span class="badge-s">Spielerfirma</span>' : ''}</td><td class="num">${pc(r.share)}</td></tr>`).join('')}</tbody></table></div>
    <p class="small muted">Aus den Umsätzen der Branche abgeleitet (Computerfirmen, Rivalen und Mitspieler). Massenpreise, eine starke Marke, Vertriebsleitung und ein Preiskampf verschieben den Anteil; neue Produkte heben den Umsatz.</p>`, ' id="firmShareCard"');
}
export function productsTabHtml(f) {
  if (!f.depth) return '';
  return `${productsCard(f)}${shareCard(f)}`;
}

// ================================================================ Schlüsselpersonen (Reiter „Personal & Standorte“)
const loyCls = (l) => (l >= 55 ? 'up' : l >= 35 ? '' : 'down');
/** Stärke als kleine Leiste aus drei Stufen */
const meter = (n) => `<span class="fd-meter" role="img" aria-label="Stärke ${int(n)} von 3">${[1, 2, 3].map((i) => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;
/** Schwerpunkt als Abzeichen (Farbe je Schwerpunkt, Vor- und Nachteil als Titel) */
const traitBadge = (t) => (t ? `<span class="fd-trait t-${esc(t.id)}" title="${esc(`+ ${t.pro} · − ${t.con}`)}">${esc(t.label)}</span>` : '');
/** Kosten über zwei Jahre (Antrittsgeld, Personalberater, acht Quartalsgehälter): Maßstab für „am günstigsten“ */
const cost2y = (c) => (c.upfront ?? c.fee) + 8 * c.salary;
/** Kartenbetrag: unter 1 Mio. € in Tsd. € (Bewerber unterscheiden sich oft nur um wenige Tausend) */
const fine = (x) => (Number.isFinite(x) && Math.abs(x) >= 1000 && Math.abs(x) < 1e6 ? `${x < 0 ? '−' : ''}${num(Math.abs(x) / 1000, 0)} Tsd. €` : mio(x));
const sFine = (x) => (Number.isFinite(x) && x > 0 ? `+${fine(x)}` : fine(x));
/** eine Bewerbung als Karte zum Vergleichen */
function candCard(f, c, tags) {
  const d = f.depth;
  const canHire = f.isFounder && c.free && !c.hired && d.keys.length < 3;
  const wb = c.talked ? `<b class="${c.wb === 'gering' ? 'up' : c.wb === 'hoch' ? 'down' : ''}">${esc(c.wbLabel ?? '–')}</b>` : '<span class="muted">unbekannt</span>';
  // Gespräch: kostet nichts, eines je Firmenmonat (talksLeft)
  const talkOk = (d.talksLeft ?? 1) > 0;
  const talk = f.isFounder && !c.talked && c.free && !c.hired ? `<button type="button" class="btn small ghost" data-act="firmKeyTalk" data-id="${esc(c.id)}" data-name="${esc(c.name)}"${talkOk ? '' : ' disabled title="Das Gespräch dieses Firmenmonats ist schon geführt"'} aria-label="Gespräch mit ${esc(c.name)} führen, kostenlos, eines je Firmenmonat">Gespräch</button>` : '';
  const hire = c.hired ? '<span class="fd-cc-done">Eingestellt</span>' : !c.free ? '<span class="fd-cc-taken small muted">Stelle besetzt</span>' : `<button type="button" class="btn small${canHire ? ' buy' : ''}" data-act="firmKeyHire" data-id="${esc(c.id)}" data-name="${esc(c.name)}" data-fee="${esc(fine(c.fee))}" data-hunter="${esc(fine(c.hunter ?? 0))}" data-sal="${esc(fine(c.salYear ?? c.salary * 4))}" data-trait="${esc(c.trait?.label ?? '')}"${canHire ? '' : ' disabled'} aria-label="${esc(c.name)} einstellen">Einstellen</button>`;
  return `<article class="fd-cc${c.hired ? ' hired' : !c.free ? ' taken' : ''}${c.trait ? ` t-${esc(c.trait.id)}` : ''}" id="fdCand-${esc(c.id)}" aria-label="${esc(`${c.name}, ${c.title}`)}">
    <header class="fd-cc-h">${pplPic(c.name, { size: 44, role: c.role, mood: c.hired ? 'cheer' : c.talked ? 'smile' : 'neutral', cls: 'fd-pav', plain: true })}<div class="fd-cc-who"><b>${esc(c.name)}</b><small class="muted">${esc(c.past)}</small></div></header>
    <div class="fd-cc-trait">${traitBadge(c.trait)}${meter(c.str)}</div>
    ${c.trait ? `<p class="fd-cc-pc small"><span class="up">+ ${esc(c.trait.pro)}</span><span class="down">− ${esc(c.trait.con)}</span></p>` : ''}
    ${tags.length ? `<div class="fd-cc-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
    <dl class="fd-cc-nums">
      <div><dt>Jahresgehalt</dt><dd>${fine(c.salYear ?? c.salary * 4)}</dd></div>
      <div><dt>Antrittsgeld</dt><dd>${fine(c.fee)}${c.hunter ? `<small class="block muted">+ ${fine(c.hunter)} Personalberater</small>` : ''}</dd></div>
      <div><dt>netto je Quartal</dt><dd class="${c.net > 0 ? 'up' : c.net < 0 ? 'down' : ''}">${sFine(c.net)}</dd></div>
      <div><dt>Wechselbereitschaft</dt><dd>${wb}</dd></div>
    </dl>
    <p class="small fd-cc-eff">${esc(c.effect)}</p>
    ${c.cv?.text ? `<details class="fd-cv-d"><summary class="small">Lebenslauf</summary><p class="small fd-cv">${esc(c.cv.text)}</p></details>` : ''}
    <footer class="fd-cc-f">${talk}${hire}</footer>
  </article>`;
}
/** Bewerbungen des Firmenmonats: je Rolle eine Reihe Karten (mobil zum Wischen) */
export function candsCardHtml(f) {
  const d = f.depth;
  if (!f.isFounder || !d.cands?.length) return '';
  const rows = [...new Set(d.cands.map((c) => c.role))].map((role) => {
    // die eingestellte Person zuerst (mobil sofort sichtbar), sonst Reihenfolge der Liste
    const list = d.cands.filter((c) => c.role === role).sort((x, y) => Number(!!y.hired) - Number(!!x.hired));
    const held = d.keys.find((k) => k.role === role);
    const open = list.filter((c) => !c.hired);
    const pick = (fn) => (open.length > 1 ? open.reduce((a, c) => (fn(c, a) ? c : a)) : null);
    const cheap = pick((c, a) => cost2y(c) < cost2y(a));
    const strong = pick((c, a) => c.pow > a.pow);
    const net = pick((c, a) => c.net > a.net);
    const tags = (c) => (held ? [] : [c === strong ? 'stärkste Wirkung' : null, c === cheap ? 'am günstigsten' : null, c === net && c !== strong && c !== cheap && c.net > 0 ? 'bestes Netto' : null].filter(Boolean));
    const hid = `fdRole-${esc(role)}`;
    return `<section class="fd-role" aria-labelledby="${hid}">
      <div class="fd-role-h"><h3 class="h4" id="${hid}">${esc(list[0].title)}</h3><small class="muted">${esc(list[0].extra ?? '')}</small>
        ${list.length > 1 ? '<small class="fd-swipe muted" aria-hidden="true">zum Vergleichen wischen</small>' : ''}<span class="fd-role-st${held ? ' held' : ''}">${held ? `besetzt: ${esc(held.name)}` : `${int(open.length)} Bewerbung${open.length === 1 ? '' : 'en'}`}</span></div>
      <div class="fd-cc-row" role="list" aria-label="Bewerbungen ${esc(list[0].title)}">${list.map((c) => `<div class="fd-cc-cell" role="listitem">${candCard(f, c, c.hired ? [] : tags(c))}</div>`).join('')}</div>
    </section>`;
  }).join('');
  return card(`Bewerbungen <span class="muted small">je Stelle ${int(d.candsN ?? 3)} in diesem Firmenmonat</span>`, `
    ${help(`Vergleicht Stärke, Schwerpunkt, Gehalt und Wirkung – jeder Schwerpunkt hat einen Vorteil und einen Nachteil. Ein <b>Gespräch</b> kostet nichts, geht aber nur einmal je Firmenmonat; es zeigt, wie wechselbereit jemand ist (wer eher geht, lässt sich leichter abwerben). Ist eine Stelle besetzt, bleiben die übrigen Bewerbungen bis zum nächsten Firmenmonat sichtbar. Das Gehalt richtet sich nach dem Band eurer Umsatzklasse${d.band ? ` (${esc(d.band.label)}: ${fine(d.band.lo)} bis ${fine(d.band.hi)} im Jahr)` : ''}; Antrittsgeld (bis zu einem Jahresgehalt) und Personalberater (${d.band ? pc(d.band.hunterK, 0) : '30 %'} des Jahresgehalts) ziehen beim Einstellen aus dem Quartalsbudget.`)}
    ${rows}`, ' id="firmCandsCard"');
}
export function keysCardHtml(f, { cands = true } = {}) {
  const d = f.depth;
  if (!d) return '';
  if (!d.keysOn) return card('Schlüsselpersonen', '<p class="muted">Schlüsselpersonen sind derzeit abgeschaltet.</p>');
  const keys = d.keys.map((k) => `<li class="fd-key"><div><b>${esc(k.name)}</b> – ${esc(k.title)} ${meter(k.str)}${k.trait ? ` ${traitBadge(k.trait)}` : ''}</div>
      <p class="small muted">${esc(k.past)}${k.from ? ` · von ${esc(k.from)}` : ''} ${k.chair ? ' · <b>Sprecher/in des Vorstands</b>' : ''} · Jahresgehalt ${fine(k.salYear ?? k.salary * 4)} (${fine(k.salary)} je Quartal) · Loyalität <b class="${loyCls(k.loyal)}">${int(k.loyal)}</b> (${esc(k.loyalText)})</p>${k.cv ? `<details class="fd-cv-d"><summary class="small">Werdegang</summary><p class="small">${esc(k.cv)}</p></details>` : ''}
      <p class="small">${esc(k.effect)}</p>
      ${k.poach ? `<p class="note small"><b>${esc(k.poach.fromName)}</b> wirbt um ${esc(k.name)} – Entscheidung bis Handelstag ${int(k.poach.due)} (noch ${int(Math.max(0, k.poach.left))} T.). Ohne Gegenangebot geht die Person mit etwa ${pc(k.poach.leaveP, 0)} Wahrscheinlichkeit; die Ablöse (${mio(k.poach.abl)}) ginge in die Firmenkasse.</p>
        ${f.isFounder ? `<div class="row-actions"><button type="button" class="btn small buy" data-act="firmKeyCounter" data-id="${esc(k.id)}" data-name="${esc(k.name)}" data-cost="${esc(mio(k.poach.counter))}">Gegenangebot (+${mio(k.poach.counter)} je Quartal)</button> <button type="button" class="btn small ghost" data-act="firmKeyRelease" data-id="${esc(k.id)}" data-name="${esc(k.name)}">Ziehen lassen</button></div>` : ''}`
      : f.isFounder ? `<div class="row-actions"><button type="button" class="btn small ghost" data-act="firmKeyChair" data-id="${esc(k.id)}" data-name="${esc(k.name)}" data-on="${k.chair ? '1' : ''}" data-cost="${esc(fine(Math.round((k.salYear ?? 0) * (d.band?.chairK ?? 0.3) / (k.chair ? 1 + (d.band?.chairK ?? 0.3) : 1))))}">${k.chair ? 'Vorsitz abgeben' : 'Zum Sprecher machen'}</button> <button type="button" class="btn small ghost" data-act="firmKeyFire" data-id="${esc(k.id)}" data-name="${esc(k.name)}" data-cost="${esc(fine(k.sever ?? 0))}">Trennen …</button></div>` : ''}</li>`).join('');
  const targets = d.poachTargets.flatMap((q) => q.keys.filter((k) => !k.busy && k.free).map((k) => ({ v: `${q.symbol}|${k.role}`, l: `${k.name} – ${k.title} bei ${q.name} (Stärke ${k.str})` })));
  const out = d.poachOut ? `<p class="note small">Euer Angebot an <b>${esc(d.poachOut.name)}</b> (${esc(d.poachOut.toName)}) läuft bis Handelstag ${int(d.poachOut.due)}; Ablöse ${mio(d.poachOut.abl)}.</p>` : '';
  return `${card(`Schlüsselpersonen <span class="muted small">${int(d.keys.length)} von 3</span>`, `
    ${orgChartHtml(f)}
    ${d.keys.length ? `<ul class="fd-keys">${keys}</ul>` : '<p class="muted small">Noch keine Führungskraft eingestellt.</p>'}
    ${help(`Höchstens drei: <b>Technik</b> (bessere Projektchancen), <b>Finanzen</b> (günstigere Anleihen und Absicherung) und <b>Vertrieb</b> (Marke und Absatz). Gehälter sind Jahresbeträge in Euro nach Umsatzklasse und mindern laufend den Gewinn (Beträge unter „Gehälter und Personalkosten“); wer stark ist, bringt mehr, als er kostet. Eine Person kann <b>Sprecher/in des Vorstands</b> werden (${pc(d.band?.chairK ?? 0.3, 0)} mehr Gehalt): Sie vertritt nach der Geschäftsordnung, wo keine Rolle zuständig ist. Trennung kostet ein halbes Jahresgehalt. Die Loyalität folgt der Stimmung der Belegschaft, dem Gewinn und Gehaltserhöhungen; andere Firmen können abwerben – die Ablöse geht an die Firma, höchstens das gezahlte Antrittsgeld.`)}
    ${out}
    ${f.isFounder && d.poachOn ? `<form id="firmPoachForm" class="firm-form"><div class="field"><label for="fkPoach">Abwerben (einmal je Firmenmonat)</label><select id="fkPoach"${targets.length && !d.poachUsed ? '' : ' disabled'}>${targets.length ? targets.map((x) => `<option value="${esc(x.v)}">${esc(x.l)}</option>`).join('') : '<option value="">niemand für eine freie Stelle</option>'}</select></div>
      <div class="row-actions"><button type="submit" class="btn ghost"${targets.length && !d.poachUsed ? '' : ' disabled'}>Angebot machen</button></div>${d.poachUsed ? '<p class="small muted">In diesem Quartal schon versucht.</p>' : ''}</form>` : ''}
    ${d.keyLog.length ? `<details><summary class="small">Verlauf</summary><ul class="small firm-dec">${d.keyLog.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.text)}</li>`).join('')}</ul></details>` : ''}
    ${onlyFounder(f)}`, ' id="firmKeysCard"')}${cands ? candsCardHtml(f) : ''}`;
}
/** Gehälter und Personalkosten (Reiter „Personal & Standorte“): Führungskräfte, Belegschaft, Bewerber im Vergleich */
export function payCardHtml(f) {
  const d = f.depth;
  if (!d?.keysOn || !d.pay) return '';
  const y = d.pay;
  const stars = (n) => `<span class="fd-str" aria-label="Stärke ${int(n)} von 3">${'●'.repeat(n)}${'○'.repeat(3 - n)}</span>`;
  const cv = (t) => (t ? `<details class="fd-cv-d"><summary class="small">Werdegang</summary><p class="small">${esc(t)}</p></details>` : '');
  const raise = (k) => (k.raiseDay != null ? `Tag ${int(k.raiseDay)}${k.raises > 1 ? ` (${int(k.raises)}×)` : ''}` : k.raises ? `${int(k.raises)}× (vor der Erfassung)` : 'keine');
  const keys = d.keys.length ? `<div class="scroll-x"><table class="mini-t fd-pay" id="fdPayKeys"><caption class="sr">Führungskräfte: Gehalt und Kosten</caption>
      <thead><tr><th scope="col">Führungskraft</th><th scope="col" class="num">Gehalt je Quartal</th><th scope="col" class="num">bisher gezahlt</th><th scope="col" class="num">Antrittsgeld und Berater</th><th scope="col" class="num">Loyalität</th><th scope="col">letzte Erhöhung</th></tr></thead>
      <tbody>${d.keys.map((k) => `<tr id="fdPay-${esc(k.id)}"><th scope="row"><b>${esc(k.name)}</b> <small class="muted">${esc(k.title)}</small> ${stars(k.str)}${cv(k.cv)}</th>
        <td class="num" data-l="Gehalt je Quartal">${mio(k.salary)}</td>
        <td class="num" data-l="bisher gezahlt">${mio(k.paid)}${k.paidSince > k.day ? `<small class="block muted">Gehalt erfasst ab Tag ${int(k.paidSince)}</small>` : ''}</td>
        <td class="num" data-l="Antrittsgeld und Berater">${mio(k.fee)}${k.hunter ? `<small class="block muted">+ ${mio(k.hunter)} Personalberater</small>` : ''}</td>
        <td class="num" data-l="Loyalität"><b class="${loyCls(k.loyal)}">${int(k.loyal)}</b> <small class="muted">${esc(k.loyalText)}</small></td>
        <td data-l="letzte Erhöhung">${raise(k)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Summe Führung</th><td class="num" data-l="Gehalt je Quartal"><b>${mio(y.keys)}</b></td><td class="num" data-l="bisher gezahlt">${mio(y.paid)}</td><td colspan="3" class="fd-pay-empty"></td></tr></tfoot></table></div>`
    : '<p class="muted small">Noch keine Führungskraft – keine Führungsgehälter.</p>';
  const st = y.staff;
  const wage = `<p class="small" id="fdPayStaff"><b>Belegschaft:</b> ${st.employees != null ? `${int(st.employees)} Beschäftigte, ` : ''}Lohnniveau <b>${esc(st.label)}</b> – ${st.extra ? `${st.extra > 0 ? 'kostet' : 'spart'} gegenüber Tarif etwa <b>${mio(Math.abs(st.extra))}</b> je Quartal` : 'keine Abweichung vom Tarif'}.</p>
    ${st.lohnEst === false
    ? `<p class="small" id="fdPayLohn">Lohn der Belegschaft <b>${mio(st.lohnQ)} je Quartal</b> im Plan <span class="muted">(${int(st.employees)} Beschäftigte, Jahreslohn je Kopf etwa ${mio(st.yearWage)})</span>; Personal in der GuV zusammen mit Führungskräften ${mio(st.persQ)} je Quartal${st.last != null ? `, im Quartal ${esc(st.lastLabel ?? '')} gebucht ${mio(st.last)}` : ''}.</p>
    <p class="muted small">Die Lohnsumme steht im Hauptbuch: Zeile „Personal“ der GuV (Finanzen, Reiter „Ergebnis“), Beschäftigte und Lohn je Einheit in der Karte „Euro-Treiber“. Das gewählte Lohnniveau wirkt gegenüber Tarif wie oben angegeben.</p>`
    : `${st.lohnQ != null ? `<p class="small" id="fdPayLohn">Lohnsumme der Belegschaft etwa <b>${mio(st.lohnQ)} je Quartal</b> <span class="muted">(Schätzung: ${int(st.employees)} Beschäftigte × etwa ${mio(st.lohnKopf)} Personalkosten je Kopf und Quartal${st.extra > 0 ? ', dazu der Aufschlag über Tarif' : ''})</span></p>` : ''}
    <p class="muted small">Vor der Buchhaltung mit Euro-Treibern ist die Lohnsumme eine Schätzung; genau gerechnet wird, was das gewählte Lohnniveau gegenüber Tarif ausmacht.</p>`}`;
  const kpi = `<div class="kpis fd-pay-kpis">
      <div><small>Führungsgehälter je Quartal</small><b>${mio(y.keys)}</b><small>${y.shareE != null ? `${pc(y.shareE)} des erwarteten bereinigten Ergebnisses (${mio(y.E)})` : 'Ergebnis noch offen'}</small></div>
      <div><small>Anteil am letzten bereinigten Ergebnis</small><b>${y.shareLast != null ? pc(y.shareLast) : '–'}</b><small>${y.lastE != null ? `${esc(y.lastLabel ?? '')}: ${sgnMio(y.lastE)}` : 'noch kein Quartalsbericht'}</small></div>
      <div><small>Personalkosten über Tarif je Quartal</small><b>${sgnMio(y.total)}</b><small>Führung ${mio(y.keys)} ${y.staff.extra >= 0 ? '+' : '−'} Lohnniveau ${mio(Math.abs(y.staff.extra))}</small></div></div>`;
  const candRow = (c) => `<tr id="fdPayCand-${esc(c.id)}"${c.hired ? ' class="fd-pay-hired"' : ''}><th scope="row"><b>${esc(c.name)}</b> ${stars(c.str)}${c.hired ? ' <span class="badge-s">eingestellt</span>' : ''}${c.cv?.text ? `<small class="block fd-cv">${esc(c.cv.text)}</small>` : ''}</th>
        <td data-l="Schwerpunkt">${traitBadge(c.trait)}${c.trait ? `<small class="block muted">+ ${esc(c.trait.pro)}; − ${esc(c.trait.con)}</small>` : ''}</td>
        <td class="num" data-l="Gehalt je Quartal">${fine(c.salary)}</td>
        <td class="num" data-l="Antrittsgeld">${fine(c.fee)}${c.hunter ? `<small class="block muted">+ ${fine(c.hunter)} Berater</small>` : ''}</td>
        <td class="num" data-l="Wirkung je Quartal">${c.gross ? sFine(c.gross) : '–'}<small class="block muted">${c.gross ? 'plus ' : ''}${esc(c.extra)}</small></td>
        <td class="num ${c.net > 0 ? 'up' : c.net < 0 ? 'down' : ''}" data-l="netto je Quartal"><b>${sFine(c.net)}</b></td>
        <td data-l="Wechselbereitschaft">${c.talked ? esc(c.wbLabel ?? '–') : '<span class="muted">nach Gespräch</span>'}</td>
        <td data-l="Antrittsgeld herein">${c.payback != null ? `nach etwa ${num(c.payback, c.payback < 10 ? 1 : 0)} Quartalen` : c.net > 0 ? 'rechnet sich nicht (über zehn Jahre)' : 'nicht über den Gewinn – nur über die Zusatzwirkung'}</td></tr>`;
  const cands = f.isFounder && d.cands.length ? fold(`Bewerber im Vergleich <small class="muted">${int(d.cands.length)} Bewerbungen, Kosten gegen Wirkung</small>`, `
    <div class="scroll-x"><table class="mini-t fd-pay" id="fdPayCands"><caption class="sr">Bewerber je Stelle: Kosten gegen Wirkung je Quartal</caption>
      <thead><tr><th scope="col">Bewerbung</th><th scope="col">Schwerpunkt</th><th scope="col" class="num">Gehalt je Quartal</th><th scope="col" class="num">Antrittsgeld</th><th scope="col" class="num">Wirkung je Quartal</th><th scope="col" class="num">netto je Quartal</th><th scope="col">Wechsel&shy;bereitschaft</th><th scope="col">Antrittsgeld herein</th></tr></thead>
      ${[...new Set(d.cands.map((c) => c.role))].map((role) => { const l = d.cands.filter((c) => c.role === role); return `<tbody><tr class="fd-pay-grp"><th scope="rowgroup" colspan="8">${esc(l[0].title)}${d.keys.some((k) => k.role === role) ? ' <small class="muted">(besetzt)</small>' : ''}</th></tr>${l.map(candRow).join('')}</tbody>`; }).join('')}</table></div>
    <p class="muted small">Wirkung und Netto in € beim heutigen Gewinnniveau: Gewinnzuwachs minus Gehalt, so wie es beim Einstellen verbucht wird. Der Schwerpunkt verändert Wirkung, Gehalt, Antrittsgeld oder Treue. Projektchancen, Anleihekupon und Marke haben keinen festen €-Wert und stehen als Text dabei.</p>`, { id: 'fdPayCandsFold', cls: 'fd-pay-fold' }) : '';
  const band = d.band ? `<p class="small" id="fdPayBand"><b>Gehaltsband:</b> ${esc(d.band.label)} – Jahresgehalt ${fine(d.band.lo)} (Stärke 1) bis ${fine(d.band.hi)} (Stärke 3), Sprecher/in +${pc(d.band.chairK, 0)}. Wächst der Umsatz in die nächste Klasse, verlangen neue Bewerbungen mehr; wer schon da ist, behält sein Gehalt.</p>` : '';
  return card('Gehälter und Personalkosten', `${kpi}${band}${keys}${wage}${cands}`, ' id="firmPayCard"');
}
/** kompakte Marktanteils-Karte (Reiter „Marke“) */
/** Kurzfassung unter „Marke“ (die Anbieter-Tabelle steht nur einmal: unter „Produkte“) */
export function shareMiniHtml(f) {
  const s = f.depth?.share;
  if (!s) return '';
  return card('Marktanteil', `<div class="kpis"><div><small>Anteil am Branchenumsatz</small><b>${pc(s.now)}</b></div><div><small>Platz</small><b>${s.rank ? int(s.rank) : '–'}</b><small>von ${int(s.n)} Anbietern</small></div></div>
    <p class="small muted">Eine starke Marke verschiebt den Anteil langsam. <button type="button" class="linkish" data-act="firmTab" data-tab="geschaeft/produkte">Alle Anbieter unter „Produkte & Projekte“</button></p>`, ' id="firmShareMini"');
}

// ================================================================ Reiter „Zukäufe“
export function buyTabHtml(f) {
  const b = f.buy;
  if (!b) return '';
  if (!b.on) return `<div class="grid2">${card('Zukäufe', '<p class="muted">Firmenkäufe sind derzeit abgeschaltet.</p>')}</div>`;
  const p = b.pending;
  const status = p ? `<div class="note"><p><b>Laufend:</b> ${esc(p.name)} (${p.kind === 'ai' ? 'Computerfirma' : 'nicht notierte Spielerfirma'}) für ${mio(p.total)} – ${pc(p.prem, 0)} Aufschlag. ${esc(p.statusText)}, noch ${int(Math.max(0, p.left))} ${plural(Math.max(0, p.left), 'Handelstag', 'Handelstage')}.${p.kind === 'ai' ? ` Annahmechance etwa ${pc(p.p, 0)}.` : ''}</p>
    ${f.isFounder ? '<button type="button" class="btn small ghost" data-act="firmBuyCancel">Angebot zurückziehen</button>' : ''}</div>` : '';
  const tgt = b.targets;
  const qt = (t) => t.quotes.map((q) => `<span class="${q.ok ? '' : 'muted'}" title="${esc(q.why ?? '')}">${pc(q.prem, 0)}: ${mio(q.total)}${q.ok ? '' : ' (–)'}</span>`).join(' · ');
  const list = tgt.length ? `<div class="scroll-x"><table class="mini-t fd-targets"><thead><tr><th>Firma</th><th class="num">fairer Wert</th><th class="num">Gewinn/Jahr</th><th>Preis je Aufschlag</th></tr></thead><tbody>
      ${tgt.map((t) => `<tr><td><b>${esc(t.name)}</b> <small class="muted">${esc(t.symbol)} · ${esc(t.sectorName)} · ${t.kind === 'ai' ? `Computerfirma, Börsenwert ${mio(t.mcap)}` : `nicht notierte Spielerfirma von ${esc(t.owner ?? '–')}${t.rival ? ' (Rivale)' : ''}`}${t.near ? ' · <b>Freunde/Clan</b>' : ''}</small>${t.why.length ? `<small class="block down">${esc(t.why[0])}</small>` : ''}</td>
        <td class="num">${mio(t.fair)}</td><td class="num">${mio(t.E * 4)}</td><td class="small">${qt(t)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small">${!b.listed ? 'Zukaufen kann eine Firma erst nach dem Börsengang.' : p ? 'Während ein Kauf läuft, gibt es kein weiteres Angebot.' : b.used >= b.perSeason ? 'In dieser Saison ist der Zukauf schon ausgeschöpft.' : 'Keine nicht notierte Spielerfirma und keine kleine Computerfirma in eurer oder einer benachbarten Branche.'}</p>`;
  const okT = tgt.filter((t) => !t.why.length && t.quotes.some((q) => q.ok));
  const form = f.isFounder && okT.length ? `<form id="firmBuyForm" class="firm-form">
      <div class="row2"><div class="field"><label for="fbTarget">Kaufziel</label><select id="fbTarget">${okT.map((t) => `<option value="${esc(t.symbol)}">${esc(t.name)} (${esc(t.symbol)})</option>`).join('')}</select></div>
      <div class="field"><label for="fbPrem">Aufschlag</label><select id="fbPrem">${[0, 0.1, 0.2, 0.3, 0.4, 0.5].map((x) => `<option value="${x}"${x === 0.2 ? ' selected' : ''}>${int(x * 100)} %</option>`).join('')}</select></div></div>
      ${b.asSubOk ? '<label class="check small"><input type="checkbox" id="fbSub"> als Tochter führen (kaum Integrationskosten, keine Synergien; eigenes Segment im Konzern)</label>' : ''}
      <div class="row-actions"><button type="submit" class="btn">Kaufangebot abgeben …</button></div></form>` : '';
  const done = b.done.length ? `<h3 class="h4">Bisherige Zukäufe</h3><ul class="small firm-dec">${b.done.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.name)} für ${mio(x.total)} (${pc(x.prem ?? 0, 0)} Aufschlag, fairer Wert ${mio(x.fair)})</li>`).join('')}</ul>` : '';
  const integ = b.integ ? `<p class="small">Integration von ${esc(b.integ.name)}: noch ${int(b.integ.left)} ${plural(b.integ.left, 'Quartal', 'Quartale')} Synergien.</p>` : '';
  return `<div class="grid2">${card(`Zukäufe <span class="muted small">${int(b.used)} von ${int(b.perSeason)} je Saison</span>`, `
    ${status || (form ? '' : `<p class="muted small">Kein Kaufangebot offen – Kaufziele und Gründe stehen ${b.listed ? 'daneben' : 'nach dem Börsengang hier'}.</p>`)}
    ${help(`Eine notierte Firma kann eine <b>nicht notierte Spielerfirma</b> (Mitspieler oder Rivale) oder eine <b>kleine Computerfirma</b> (Börsenwert bis ${mio(b.maxMcap)}) derselben oder einer benachbarten Branche kaufen. Der Preis ist ein Aufschlag auf den fairen Wert bzw. den Kurs. Die nicht notierte Firma muss zustimmen, danach prüft die Börsenaufsicht ${int(b.review)} ${plural(b.review, 'Handelstag', 'Handelstage')}; bei einer Computerfirma entscheiden die Aktionäre, die dann Bargeld zum Angebotspreis erhalten.`)}
    ${help(`Bezahlt wird aus der Kasse und mit Krediten: Bonität mindestens BB− (jetzt ${esc(b.rating ?? '–')}), Kaufpreis höchstens ${pc(b.maxPct, 0)} des eigenen Werts (${mio(b.value * b.maxPct)}), Verschuldung danach höchstens ${num(b.maxLev, 1)}-faches EBITDA. Der Aufschlag über dem fairen Wert ist bezahlter Firmenwert – er senkt den Wert eurer Firma; Synergien zeigen sich erst über zwei Quartale. Zwischen Freunden und Clan höchstens ${pc(b.friendMax, 0)} Aufschlag.`)}
    ${form}${integ}${done}${onlyFounder(f)}`, ' id="firmBuyCard"')}
    ${card('Kaufziele', list, ' id="firmBuyTargets"')}</div>`;
}

// ================================================================ Öffentlich: Unternehmensansicht und Porträt
/** Kasten in der Unternehmensansicht (trade.js) */
export function publicDepthHtml(d) {
  if (!d) return '';
  const parts = [];
  if (d.products?.length) parts.push(`<p class="small">Produkte: ${d.products.map((x) => `${esc(x.name)} (${esc([x.phase, x.cls, x.store ? `Lager ${x.store}` : null].filter(Boolean).join(', '))})`).join(', ')}</p>`);
  if (d.share) parts.push(`<p class="small">Marktanteil in der Branche: <b>${pc(d.share.now)}</b>${d.share.rank ? `, Platz ${int(d.share.rank)} von ${int(d.share.n)}` : ''}</p>`);
  if (d.keys?.length) parts.push(`<p class="small muted">Führung: ${d.keys.map((k) => `${esc(k.name)} (${esc(k.title)})`).join(', ')}</p>`);
  if (d.buy?.pending) parts.push(`<p class="small">Zukauf: ${esc(d.buy.pending.name)} für ${mio(d.buy.pending.total)} – ${esc(d.buy.pending.status)}</p>`);
  if (d.miles?.length) parts.push(`<ul class="fd-badges" aria-label="Meilensteine">${d.miles.map((m) => `<li title="${esc(m.label)}">${art(m.art, { cls: 'fd-badge-art', label: m.label })}<span>${esc(m.label)}</span></li>`).join('')}</ul>`);
  return parts.length ? `<div class="fd-pub">${parts.join('')}</div>` : '';
}
/** Abschnitt im Firmenporträt (portrait.js übergibt seine Abschnittsfunktion) */
export function firmDepthSecHtml(d, sec) {
  const x = d?.firmDepth;
  if (!x) return '';
  const prods = x.products?.length ? `<ul class="prt-list">${x.products.map((p) => `<li><b>${esc(p.name)}</b> – ${esc(p.phase)}${p.cls ? ` · Preisklasse ${esc(p.cls)}` : ''}${p.store ? ` · Lager ${esc(p.store)}` : ''}</li>`).join('')}</ul>` : '<p class="muted">Noch kein eigenes Produkt am Markt.</p>';
  const share = x.share ? `<p>Marktanteil in der Branche: <b>${pc(x.share.now)}</b>${x.share.rank ? ` (Platz ${int(x.share.rank)} von ${int(x.share.n)})` : ''}.</p>` : '';
  const keys = x.keys?.length ? `<p class="small">Führung: ${x.keys.map((k) => `${esc(k.name)} (${esc(k.title)})`).join(', ')}.</p>` : '';
  const miles = x.miles?.length ? `<h3 class="prt-h3">Meilensteine</h3><ul class="fd-badges">${x.miles.map((m) => `<li>${art(m.art, { cls: 'fd-badge-art', label: m.label })}<span>${esc(m.label)}</span></li>`).join('')}</ul>` : '';
  const buys = x.buy?.done?.length ? `<p class="small">Zukäufe: ${x.buy.done.map((b) => `${esc(b.name)} (${mio(b.total)})`).join(', ')}.</p>` : '';
  return sec('firm', 'Produkte und Markt', `${prods}${share}${keys}${buys}${miles}`, { sub: 'Spielerfirma' });
}

// ================================================================ Nach dem Zeichnen: Diagramm, Feier
let seenKey = null;
export function afterRender(f) {
  const d = f?.depth;
  if (!d) return;
  const cv = document.getElementById('fdShareChart');
  if (cv) {
    const h = d.share.hist;
    const pts = h.map((x, i) => ({ x: i, y: x.share * 100, day: x.day }));
    if (pts.length) pts.push({ x: pts.length, y: d.share.now * 100, day: null });
    paint(cv, lineChart([{ name: 'Marktanteil', color: 'var(--accent)', points: pts }], {
      yMin: 0, yFmt: (y) => `${num(Math.abs(y) < 0.05 ? 0 : y, 1)} %`, xTicks: pts.length ? [0, pts.length - 1] : undefined,
      xFmt: (i) => (pts[i]?.day != null ? `Tag ${int(pts[i].day)}` : 'jetzt'), hoverFmt: (p) => `${p.day != null ? `Tag ${int(p.day)}` : 'jetzt'}: ${num(p.y, 2)} %`,
      endLabel: pts.length > 1 ? `${num(pts.at(-1).y, 1)} %` : '', empty: 'Verlauf ab dem nächsten Quartalsbericht',
    }));
  }
  celebrateMiles(f);
}
/** neue Meilensteine einmal feiern (je Firma im Browser gemerkt) */
function celebrateMiles(f) {
  const k = `wibo.firmMiles.${f.id}`;
  let seen;
  try { seen = JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { seen = null; }
  const done = f.depth.miles.filter((m) => m.done);
  const today = S.market?.day ?? 0;
  const fresh = done.filter((m) => (seen ? !seen.includes(m.id) : today - (m.day ?? 0) <= 2));
  if (seenKey === k && !fresh.length) return;
  seenKey = k;
  try { localStorage.setItem(k, JSON.stringify(done.map((m) => m.id))); } catch { /* privat */ }
  // ein kurzer Moment statt eines Dialogs: Hinweis mit Bild, dazu ein leichter Funkenregen an der Meldung
  fresh.slice(0, 3).forEach((m, i) => setTimeout(() => {
    const el = toast(`${m.text} +${m.pts} Punkte in der Unternehmer-Rangliste.`, 'ok', { title: `Meilenstein: ${m.label}`, art: m.art, cls: 'firm-mile-toast', ms: 7000 });
    if (el) burstFrom(el, 'sparks', { n: 18, spread: 0.6 });
  }, i * 900));
}

// ================================================================ Ereignisse
export function initFirmDepth({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    const { id, name } = a.dataset;
    if (act === 'firmProdCare') {
      // Lieferkette: Preisklasse nur mit einem Relaunch wechseln (Auswahl neben dem Knopf)
      const sel = document.getElementById(`fdCls-${id}`);
      const cls = sel?.value || null;
      const lbl = cls ? sel.selectedOptions?.[0]?.textContent ?? '' : '';
      if (await ask({ title: `Relaunch von ${name}?`, text: `Kostet ${a.dataset.cost} aus der Firmenkasse und verlängert die Reife.${cls ? ` Preisklasse: ${lbl} – Menge und Marge ändern sich, der Beitrag bleibt.` : ''}`, ok: 'Relaunch' })) run('firmProduct', { op: 'care', id, ...(cls ? { cls } : {}) }, 'Relaunch gestartet.');
    }
    else if (act === 'firmScDecide') { if (await ask({ title: `„${a.dataset.label}“ wählen?`, text: 'Die Entscheidung der Lieferkette lässt sich nicht zurücknehmen.', ok: `„${a.dataset.label}“ wählen`, cancel: 'Noch überlegen' })) run('firmScDecide', { id, opt: a.dataset.opt }, `Lieferkette: „${a.dataset.label}“.`); }
    else if (act === 'firmScAutoSet') {
      // Lieferkette Stufe 1: Autopilot je Bereich (Vorschläge mit Frist oder Ruhe: der Autopilot entscheidet sofort)
      const mode = a.dataset.mode;
      if (a.getAttribute('aria-pressed') === 'true') return;
      const lbl = a.dataset.area === 'logistik' ? 'Logistik' : a.dataset.area === 'vertrieb' ? 'Vertrieb' : 'Einkauf';
      if (mode === 'vorschlag' || await ask({ title: `${lbl} in Ruhe stellen?`, text: `Der Autopilot entscheidet ab jetzt alles ${lbl === 'Logistik' ? 'in der Logistik' : lbl === 'Vertrieb' ? 'im Vertrieb (Angebote und Gegenangebote)' : 'in der Einkaufsabteilung'} sofort nach seiner Empfehlung, auch die offenen Punkte. Ihr könnt jederzeit zurück auf Vorschläge.`, ok: 'Ruhe einschalten', cancel: 'Abbrechen' })) run('firmScAuto', { area: a.dataset.area, mode }, mode === 'ruhe' ? `${lbl}: Autopilot entscheidet.` : `${lbl}: Vorschläge mit Frist.`);
    }
    else if (act === 'firmScSup') {
      // Lieferkette Stufe 1: Vertrag, Zweitlieferant, Sicherheitsbestand, Lieferantenwechsel
      const op = a.dataset.op;
      if (op === 'stock') { if (a.getAttribute('aria-pressed') !== 'true') run('firmScSupplier', { op, in: a.dataset.in, days: Number(a.dataset.days) }, `Sicherheitsbestand: ${a.dataset.days} Tage.`); }
      else if (op === 'second') {
        const on = a.dataset.on === 'true';
        if (await ask({ title: on ? 'Zweitlieferant einrichten?' : 'Zweitlieferant abbestellen?', text: on ? `30 % gehen an einen zweiten Lieferanten (etwas teurer). Die Einrichtung kostet ${a.dataset.cost} aus dem Quartalsbudget; dafür überbrückt er Ausfälle und mildert die Krise „Lieferengpass“.` : 'Der ganze Anteil geht zurück an den Hauptlieferanten. Die Einrichtungskosten sind bezahlt.', ok: on ? 'Einrichten' : 'Abbestellen', cancel: 'Abbrechen' })) run('firmScSupplier', { op, in: a.dataset.in, on }, on ? 'Zweitlieferant eingerichtet.' : 'Zweitlieferant abbestellt.');
      } else if (op === 'contract') {
        const frame = a.dataset.kind === 'rahmen';
        if (await ask({ title: frame ? `Rahmenvertrag mit ${a.dataset.name}?` : `${a.dataset.name} auf Spot?`, text: frame ? `Fester Preis für ${a.dataset.q} Quartale (der erwartete Durchschnittspreis der Laufzeit) und Vorrang bei Engpässen. Die Gebühr für die ganze Laufzeit geht beim Abschluss aus der Kasse.` : `Ab sofort gilt der Tagespreis; die Gebühr des laufenden Vertrags ist bezahlt.${a.dataset.exit ? ` Der Tagespreis liegt inzwischen unter dem festen Preis: Die Ablösung für die Restlaufzeit kostet ${a.dataset.exit} aus der Kasse.` : ''}`, ok: frame ? 'Abschließen' : 'Umstellen', cancel: 'Abbrechen' })) run('firmScSupplier', { op, sup: a.dataset.sup, kind: a.dataset.kind, q: Number(a.dataset.q ?? 2) }, frame ? 'Rahmenvertrag abgeschlossen.' : 'Auf Spot umgestellt.');
      } else if (op === 'switch') {
        if (await ask({ title: `Zu ${a.dataset.name} wechseln?`, text: `Der Wechsel kostet ${a.dataset.cost} aus dem Quartalsbudget. Ein laufender Rahmenvertrag wird für zwei Quartale beim neuen Lieferanten neu abgeschlossen; liegt der feste Preis über dem heutigen Terminpreis, wird der Unterschied für die Restlaufzeit abgelöst.`, ok: 'Wechseln', cancel: 'Abbrechen' })) run('firmScSupplier', { op, sup: a.dataset.sup, offer: a.dataset.offer }, `Gewechselt zu ${a.dataset.name}.`);
      }
    }
    else if (act === 'firmScLog') {
      // Lieferkette Stufe 2: Wege, Spediteur, Fuhrpark, Lager, Zahlungsziele
      const op = a.dataset.op;
      if (a.getAttribute('aria-pressed') === 'true') return;
      if (op === 'mode') { if (await ask({ title: `${a.dataset.leglabel}: ${a.dataset.label}?`, text: `${a.dataset.note ? `${a.dataset.note}. ` : ''}${a.dataset.gain ? `Wirkung auf den Gewinn: ${a.dataset.gain} je Quartal, sofort und dauerhaft;` : 'Der Unterschied der Frachtkosten wirkt sofort und dauerhaft auf den Gewinn;'} längere Wege binden mehr Kapital und können die Lieferquote senken.`, ok: 'Umstellen', cancel: 'Abbrechen' })) run('firmScLogistics', { op, leg: a.dataset.leg, mode: a.dataset.mode }, `${a.dataset.leglabel}: ${a.dataset.label}.`); }
      else if (op === 'carrier') { if (await ask({ title: `Zu ${a.dataset.name} wechseln?`, text: `Der Wechsel kostet ${a.dataset.cost} aus dem Quartalsbudget. Preis und Zuverlässigkeit des neuen Spediteurs gelten ab sofort.`, ok: 'Wechseln', cancel: 'Abbrechen' })) run('firmScLogistics', { op, offer: a.dataset.offer }, `Gewechselt zu ${a.dataset.name}.`); }
      else if (op === 'fleet') {
        const on = a.dataset.on === 'true';
        if (await ask({ title: on ? 'Eigenen Fuhrpark anschaffen?' : 'Fuhrpark abgeben?', text: on ? `Die Anschaffung kostet ${a.dataset.cost} aus dem Quartalsbudget. Danach: Fracht −20 %, Diesel über die Energiepreise, keine Verspätung bei Streiks – aber laufende Kosten und mehr CO₂ als ein großer Spediteur.` : 'Ein Spediteur übernimmt wieder (Kontraktlogistik). Die Anschaffung ist bezahlt.', ok: on ? 'Anschaffen' : 'Abgeben', cancel: 'Abbrechen' })) run('firmScLogistics', { op, on }, on ? 'Eigener Fuhrpark angeschafft.' : 'Fuhrpark abgegeben.');
      } else if (op === 'wh') {
        const region = a.closest('li')?.querySelector('select.lg-reg')?.value ?? '';
        if (await ask({ title: `${a.dataset.label} eröffnen?`, text: `Die Eröffnung kostet ${a.dataset.cost} (Kontraktlager außerhalb eurer Standorte +20 %) aus dem Quartalsbudget, dazu laufende Kosten im Gewinnniveau. Das Lager ist öffentlich auf der Karte zu sehen.`, ok: 'Eröffnen', cancel: 'Abbrechen' })) run('firmScLogistics', { op, kind: a.dataset.kind, region }, `${a.dataset.label} eröffnet.`);
      } else if (op === 'whClose') { if (await ask({ title: `${a.dataset.name} schließen?`, text: 'Die Schließung kostet eine kleine Abschreibung; Sicherheitsbestände über der verbleibenden Kapazität werden gekürzt.', ok: 'Schließen', danger: true, cancel: 'Abbrechen' })) run('firmScLogistics', { op, id: a.dataset.id }, 'Lager geschlossen.'); }
      else if (op === 'pay') { if (await ask({ title: `Zahlungsziel ${a.dataset.days} Tage bei ${a.dataset.name}?`, text: 'Ein längeres Zahlungsziel setzt Kapital frei (die Nettoschulden sinken), kostet aber einen Preisaufschlag und etwas Liefertreue. Ein kürzeres bindet wieder Kapital.', ok: 'Vereinbaren', cancel: 'Abbrechen' })) run('firmScLogistics', { op, sup: a.dataset.sup, days: Number(a.dataset.days) }, `Zahlungsziel ${a.dataset.days} Tage.`); }
    }
    else if (act === 'firmScSales') {
      // Lieferkette Stufe 3: Vertriebswege (Stufe je Weg) und Absicherung der Forderungen – gelten ab dem nächsten Bericht
      if (a.getAttribute('aria-pressed') === 'true') return;
      const op = a.dataset.op;
      if (op === 'chan') {
        const mix = {};
        for (const b of a.closest('.sl-chan')?.querySelectorAll('button[data-op="chan"][aria-pressed="true"]') ?? []) mix[b.dataset.chan] = Number(b.dataset.lv);
        mix[a.dataset.chan] = Number(a.dataset.lv);
        if (await ask({ title: `${a.dataset.label}?`, text: 'Die neue Mischung der Vertriebswege gilt ab dem nächsten Quartalsbericht: Marge, Fracht, Retouren und Zahlungsziel ändern sich dann dauerhaft. Bis dahin lässt sie sich noch ändern.', ok: 'Vormerken', cancel: 'Abbrechen' })) run('firmScSales', { op, mix }, `Vertriebswege vorgemerkt: ${a.dataset.label}.`);
      } else if (op === 'ar') { if (await ask({ title: `${a.dataset.label}?`, text: `${a.dataset.note ? `${a.dataset.note} ` : ''}Gilt ab dem nächsten Quartalsbericht.`, ok: 'Vormerken', cancel: 'Abbrechen' })) run('firmScSales', { op, mode: a.dataset.mode }, `Forderungen: ${a.dataset.label} vorgemerkt.`); }
    }
    else if (act === 'firmProdRename') {
      const v = await ask({ title: `${name} umbenennen`, text: '3 bis 40 Zeichen, ohne Zahlen, Links, echte Marken oder Orte. Der Name erscheint im Firmenporträt.', input: { label: 'Neuer Produktname', value: name }, ok: 'Umbenennen' });
      if (v && String(v).trim() && String(v).trim() !== name) run('firmProduct', { op: 'rename', id, name: String(v).trim() }, 'Produkt umbenannt.');
    }
    else if (act === 'firmKeyHire') { if (await ask({ title: `${name} einstellen?`, text: `${a.dataset.trait ? `Schwerpunkt ${a.dataset.trait}. ` : ''}Antrittsgeld ${a.dataset.fee} und Personalberater ${a.dataset.hunter ?? '–'} aus dem Quartalsbudget; das Jahresgehalt (${a.dataset.sal ?? '–'}) mindert laufend das Gewinnniveau. Die übrigen Bewerbungen für diese Stelle verfallen mit dem nächsten Firmenmonat.`, ok: 'Einstellen' })) run('firmKey', { op: 'hire', id }, `${name} eingestellt.`); }
    else if (act === 'firmKeyTalk') { if (await ask({ title: `Gespräch mit ${name}?`, text: 'Kostet nichts, geht aber nur einmal je Firmenmonat. Das Gespräch zeigt, wie wechselbereit die Person ist.', ok: 'Gespräch führen' })) run('firmKey', { op: 'talk', id }, `Gespräch mit ${name} geführt.`); }
    else if (act === 'firmKeyFire') { if (await ask({ title: `Von ${name} trennen?`, text: `Die Abfindung (ein halbes Jahresgehalt${a.dataset.cost ? `: ${a.dataset.cost}` : ''}) geht aus der Firmenkasse; Wirkung und Gehalt entfallen.`, ok: 'Trennen', danger: true })) run('firmKey', { op: 'fire', id }, 'Getrennt.'); }
    else if (act === 'firmKeyChair') { const on = a.dataset.on === '1'; if (await ask({ title: on ? `${name}: Vorsitz abgeben?` : `${name} zum Sprecher des Vorstands machen?`, text: on ? `Der Aufschlag aufs Gehalt (${a.dataset.cost} im Jahr) entfällt; nach der Geschäftsordnung vertreten dann nur die zuständigen Rollen.` : `Das Gehalt steigt um ${a.dataset.cost} im Jahr. Wer den Vorsitz hat, vertritt nach der Geschäftsordnung bei Anlässen, für die keine Rolle zuständig oder besetzt ist. Gibt es schon jemanden im Vorsitz, gibt diese Person ihn ab.`, ok: on ? 'Abgeben' : 'Vorsitz übertragen' })) run('firmKey', { op: 'chair', id }, on ? 'Vorsitz abgegeben.' : `${name} hat den Vorsitz.`); }
    else if (act === 'firmKeyCounter') { if (await ask({ title: `Gegenangebot an ${name}?`, text: `Das Gehalt steigt um ${a.dataset.cost} je Quartal (ein Viertel mehr); die Loyalität steigt deutlich.`, ok: 'Gegenangebot' })) run('firmKey', { op: 'counter', id }, `${name} bleibt.`); }
    else if (act === 'firmKeyRelease') { if (await ask({ title: `${name} ziehen lassen?`, text: 'Die Person wechselt sofort; die Ablöse geht in die Firmenkasse, die Stelle ist wieder frei.', ok: 'Ziehen lassen', danger: true })) run('firmKey', { op: 'release', id }, 'Gewechselt.'); }
    else if (act === 'firmBuyAns') {
      const op = a.dataset.op;
      if (op === 'decline' || await ask({ title: 'Kaufangebot annehmen?', text: 'Nach der Prüfung durch die Börsenaufsicht wird der Kauf vollzogen: Alle Inhaber erhalten Bargeld, eure Firma geht in der Käuferin auf. Das lässt sich nicht zurücknehmen.', ok: 'Annehmen', danger: true })) run('firmBuy', { op }, op === 'accept' ? 'Angenommen – die Börsenaufsicht prüft.' : 'Abgelehnt.');
    } else if (act === 'firmBuyCancel') { if (await ask({ title: 'Kaufangebot zurückziehen?', text: 'Der Vorgang endet; der Zukauf für diese Saison bleibt frei.', ok: 'Zurückziehen', danger: true })) run('firmBuy', { op: 'cancel' }, 'Angebot zurückgezogen.'); }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id !== 'firmPoachForm' && t.id !== 'firmBuyForm') return;
    e.preventDefault();
    // Werte vor der Rückfrage festhalten (die Seite kann im Hintergrund neu zeichnen)
    if (t.id === 'firmPoachForm') {
      const v = $('#fkPoach')?.value ?? '';
      const label = $('#fkPoach')?.selectedOptions?.[0]?.textContent ?? '';
      if (!v) return;
      const [to, role] = v.split('|');
      if (await ask({ title: 'Abwerbeangebot machen?', text: `${label}. Die andere Firma kann ein Gegenangebot machen; geht die Person, zahlt ihr die Ablöse und ein höheres Gehalt.`, ok: 'Angebot machen' })) run('firmKey', { op: 'poach', to, role }, 'Angebot gesendet.');
    } else {
      const target = $('#fbTarget')?.value ?? '';
      const prem = Number($('#fbPrem')?.value ?? 0);
      const asSub = $('#fbSub')?.checked === true;   // [Paket Strategie] Zukauf als Tochter
      const label = $('#fbTarget')?.selectedOptions?.[0]?.textContent ?? target;
      const tg = S.firmView?.firm?.buy?.targets?.find((x) => x.symbol === target);
      const q = tg?.quotes?.find((x) => Math.abs(x.prem - prem) < 1e-9);
      if (!target) return;
      if (tg && !q) { toast('Dieser Aufschlag ist für dieses Ziel nicht möglich.', 'err'); return; }
      const txt = `${label}: ${q ? `${mio(q.total)} (${num(q.price)} € je Aktie)` : `${int(prem * 100)} % Aufschlag`}. ${tg?.kind === 'ai' ? `Die Aktionäre entscheiden in der Annahmefrist (Chance etwa ${pc(q?.p ?? 0, 0)}).` : 'Die nicht notierte Firma muss zustimmen, dann prüft die Börsenaufsicht.'}${q && !q.ok ? ` Achtung: ${q.why}.` : ''}`;
      if (await ask({ title: 'Kaufangebot abgeben?', text: txt, ok: 'Angebot abgeben' })) run('firmBuy', { op: 'offer', target, prem, asSub }, asSub ? 'Kaufangebot abgegeben – die Firma wird als Tochter geführt.' : 'Kaufangebot abgegeben.');
    }
  });
}
