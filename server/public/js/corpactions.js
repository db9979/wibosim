// Aktienseite: Karten „Laufende Abspaltung“ und „Laufende Fusion“ (Server: spinoff.js, merger.js über company().corporate).
// Zeigen Stichtag bzw. Termine als kleine Zeitleiste, das Verhältnis, den Wert der Tochter bzw. den Umtauschwert gegenüber dem
// aktuellen Kurs (Spanne) und was mit dem eigenen Bestand passiert.
import { loggedIn } from './state.js';
import { esc, num, int, eur, pct, frac, dirCls, tdIn } from './util.js';
import { gl } from './ui.js';
import { art } from './art.js';
import { logo } from './logos.js';
import { dayLbl } from './days.js';

const link = (sym, label = sym) => `<button type="button" class="linkish" data-act="sym" data-sym="${esc(sym)}">${esc(label)}</button>`;
const inDays = (k) => (k <= 0 ? 'heute' : k === 1 ? 'morgen' : tdIn(k));
const ratioTxt = (r) => num(r, r < 1 ? 3 : 2).replace(/,?0+$/, '');

/** Zeitleiste: [{label, day, state: 'done'|'now'|'next'|'fail'}] */
function steps(list) {
  return `<ol class="ca-steps">${list.map((s) => `<li class="ca-step ca-${s.state}"><span class="ca-dot" aria-hidden="true"></span><span class="ca-lbl">${esc(s.label)}</span><small>${s.day !== undefined ? esc(dayLbl(s.day)) : ''}${s.note ? ` · ${esc(s.note)}` : ''}</small>${s.state === 'done' ? '<span class="sr">erledigt</span>' : s.state === 'now' ? '<span class="sr">als Nächstes</span>' : ''}</li>`).join('')}</ol>`;
}

function head(kind, kicker, title, sub, sym = null) {
  return `<div class="ca-head">${art(kind, { cls: 'ca-art' })}<div class="ca-ttl"><span class="ca-kicker">${esc(kicker)}</span><h3 class="h4">${title}</h3>${sub ? `<p class="small muted">${sub}</p>` : ''}</div>${sym ? `<span class="ca-logo">${logo(sym, { size: 40 })}</span>` : ''}</div>`;
}

// ================================================================ Abspaltung
function spinoffHtml(c, x) {
  if (x.role === 'child' || x.role === 'done') {
    const child = x.role === 'child';
    return `<div class="corp-box ca-box ca-spin ca-past">
      ${head('spinoff', child ? 'Abspaltung' : 'Abspaltung vollzogen', child ? `Abgespalten von ${link(x.parent, x.parentName)}` : `${esc(x.name)} (${link(x.symbol)}) ist abgespalten`,
        `${esc(dayLbl(x.day))} · je ${int(x.ratio)} ${esc(x.parent)}-Aktie${x.ratio === 1 ? '' : 'n'} 1 ${esc(x.symbol)}-Aktie`, child ? null : x.symbol)}
      <div class="kpis">
        <div><small>Startkurs ${esc(x.symbol)}</small><b>${eur(x.price)}</b></div>
        <div><small>${esc(x.parent)} vorher → nachher</small><b>${eur(x.parentBefore)} → ${eur(x.parentAfter)}</b></div>
        <div><small>Anteil am alten Konzern</small><b>${frac(x.alpha, 0)}</b></div>
      </div></div>`;
  }
  const mine = x.mine;
  const share = Math.max(0.03, Math.min(0.6, x.alpha));
  const own = !loggedIn() ? '' : mine
    ? `<p class="ca-mine">${mine.qty > 0
      ? `Dein Bestand: <b>${int(mine.qty)} ${esc(c.symbol)}</b> → am Stichtag <b>${int(mine.child)} ${esc(x.child)}</b>${mine.cash ? ` und etwa <b>${eur(mine.cash)}</b> für den Bruchteil` : ''}.`
      : `Dein Leerverkauf über <b>${int(-mine.qty)} ${esc(c.symbol)}</b>: Du lieferst die Tochter mit – am Stichtag kommt ein Leerverkauf über <b>${int(-mine.child)} ${esc(x.child)}</b> dazu${mine.cash ? `, den Bruchteil (etwa <b>${eur(-mine.cash)}</b>) zahlst du bar` : ''}.`}</p>`
    : '<p class="ca-mine muted">Du hältst keine Aktien dieses Konzerns im Hauptdepot.</p>';
  return `<div class="corp-box ca-box ca-spin">
    ${head('spinoff', 'Laufende Abspaltung', `${esc(x.childName)} <span class="muted">(${esc(x.child)})</span> geht an die Börse`, `${esc(x.unit)}-Sparte · ${esc(x.sectorName)} · Stichtag ${esc(inDays(x.daysLeft))}`, x.child)}
    ${steps([
      { label: 'Ankündigung', day: x.announcedDay, state: 'done' },
      { label: 'Stichtag: Einbuchung', day: x.recordDay, state: 'now', note: x.daysLeft <= 0 ? 'zur Vorbörse' : inDays(x.daysLeft) },
      { label: 'Erster Handel', day: x.recordDay, state: 'next' },
    ])}
    <div class="kpis">
      <div><small>${gl('Bezugsverhältnis', 'Bezugsverhältnis')}</small><b>${int(x.ratio)} : 1</b><small>je ${int(x.ratio)} ${esc(c.symbol)} 1 ${esc(x.child)}</small></div>
      <div><small>Wert der Tochter heute</small><b>≈ ${eur(x.estPrice)}</b><small>je ${esc(x.child)}-Aktie</small></div>
      <div><small>${esc(c.symbol)} nach dem Stichtag</small><b>≈ ${eur(x.parentAfter)}</b><small>Kurs fällt um ${eur(x.estPrice / x.ratio)}</small></div>
    </div>
    <div class="ca-split" role="img" aria-label="Wertaufteilung: ${Math.round((1 - x.alpha) * 100)} Prozent bleiben bei ${esc(c.symbol)}, ${Math.round(x.alpha * 100)} Prozent gehen an ${esc(x.child)}">
      <span class="ca-split-a" style="flex-grow:${(1 - share).toFixed(3)}">${esc(c.symbol)} ${frac(1 - x.alpha, 0)}</span><span class="ca-split-b" style="flex-grow:${share.toFixed(3)}">${esc(x.child)} ${frac(x.alpha, 0)}</span>
    </div>
    ${own}
    <p class="muted small">Am Stichtag sinkt der Kurs von ${esc(c.symbol)} genau um den Wert der Tochter – zusammen bleibt der Wert gleich. Der Einstand wird nach dem Wertverhältnis aufgeteilt, die Einbuchung ist steuerfrei. Ruhende Orders auf ${esc(c.symbol)} werden am Stichtag gelöscht, Stopps, Kursalarme und Hebelprodukte angepasst.</p>
  </div>`;
}

// ================================================================ Fusion
function mergerHtml(c, x) {
  if (x.role === 'done') {
    return `<div class="corp-box ca-box ca-merge ca-past">
      ${head('merger', 'Fusion vollzogen', `${esc(x.targetName)} ist in ${esc(c.name)} aufgegangen`, `${esc(dayLbl(x.day))} · ${ratioTxt(x.ratio)} ${esc(x.buyer)} je ${esc(x.target)}-Aktie`)}
      <div class="kpis">
        <div><small>Umtauschwert</small><b>${eur(x.price)}</b></div>
        <div><small>Neue Aktien</small><b>${int(x.newShares)}</b></div>
      </div></div>`;
  }
  const target = x.role === 'target';
  const spread = Number.isFinite(x.spread) ? x.spread * 100 : null;
  const voteDone = x.stage !== 'vote';
  const mine = x.mine;
  const own = !target || !loggedIn() ? '' : mine
    ? `<p class="ca-mine">${mine.qty > 0
      ? `Dein Bestand: <b>${int(mine.qty)} ${esc(x.target)}</b> → bei Vollzug <b>${int(mine.buyerQty)} ${esc(x.buyer)}</b> (heute ${eur(mine.buyerQty * x.buyerLast)}), Bruchteil bar.`
      : `Dein Leerverkauf über <b>${int(-mine.qty)} ${esc(x.target)}</b> wird bei Vollzug zu einem Leerverkauf über <b>${int(-mine.buyerQty)} ${esc(x.buyer)}</b>.`}</p>`
    : '<p class="ca-mine muted">Du hältst keine Aktien des Übernahmeziels im Hauptdepot.</p>';
  // Kursbalken: aktueller Kurs des Ziels gegenüber dem Umtauschwert
  const lo = Math.min(x.targetLast, x.exchangeValue), hi = Math.max(x.targetLast, x.exchangeValue);
  const pos = hi > 0 ? Math.max(4, Math.min(100, (lo / hi) * 100)) : 100;
  return `<div class="corp-box ca-box ca-merge">
    ${head('merger', 'Laufende Fusion', target ? `${link(x.buyer, x.buyerName)} übernimmt ${esc(c.name)} per Aktientausch` : `${esc(c.name)} übernimmt ${link(x.target, x.targetName)} per Aktientausch`,
      `${ratioTxt(x.ratio)} ${esc(x.buyer)}-Aktien je ${esc(x.target)}-Aktie · Aufschlag bei Ankündigung ${frac(x.premium, 0)}`, target ? x.buyer : x.target)}
    ${steps([
      { label: 'Ankündigung', day: x.announcedDay, state: 'done' },
      { label: `Hauptversammlung ${x.target}`, day: x.voteDay, state: voteDone ? 'done' : 'now', note: voteDone ? 'zugestimmt' : `${inDays(x.daysToVote)}${x.maj > 0.5 ? ` · nötig ${frac(x.maj, 0)}` : ''}` },
      { label: x.authority ? 'Kartellprüfung und Vollzug' : 'Vollzug', day: x.endDay, state: voteDone ? 'now' : 'next', note: inDays(x.daysLeft) },
    ])}
    <div class="kpis">
      <div><small>Umtauschwert</small><b>${eur(x.exchangeValue)}</b><small>${ratioTxt(x.ratio)} × ${eur(x.buyerLast)}</small></div>
      <div><small>Kurs ${esc(x.target)}</small><b>${eur(x.targetLast)}</b></div>
      <div><small>${gl('Spanne', 'Spanne')} bis zum Umtauschwert</small><b class="${spread === null ? '' : dirCls(spread)}">${spread === null ? '–' : pct(spread, 1)}</b></div>
      <div><small>Chance auf Vollzug</small><b>${frac(x.probability, 0)}</b><small>${voteDone ? 'nach Zustimmung der HV' : 'HV und Prüfung zusammen'}</small></div>
    </div>
    ${x.why ? `<p class="small">Hintergrund: ${esc(x.why)}.</p>` : ''}
    <div class="ca-spread" aria-hidden="true"><span class="ca-spread-bar" style="width:${pos.toFixed(1)}%"></span><span class="ca-spread-mark"></span></div>
    <div class="ca-spread-lbl small"><span>Kurs ${eur(x.targetLast)}</span><span>Umtauschwert ${eur(x.exchangeValue)}</span></div>
    ${own}
    <p class="muted small">${x.authority ? `Gleiche Branche: Das <b>${esc(x.authority)}</b> prüft den Zusammenschluss und kann ihn untersagen.` : 'Verschiedene Branchen: Die Behörden prüfen nur formal.'} Scheitert die Fusion, fällt der Kurs des Ziels meist auf den eigenen Wert zurück – die Spanne ist die Prämie für dieses Risiko. Bei Vollzug werden Orders auf ${esc(x.target)} gestrichen, Kursalarme und Merkliste auf ${esc(x.buyer)} umgestellt; der Umtausch ist steuerfrei, der Einstand wird übertragen.</p>
  </div>`;
}

/** Karten für die Unternehmensansicht (leer, wenn nichts läuft) */
export function corpActionsHtml(c) {
  const k = c?.corporate;
  if (!k) return '';
  return `${k.merger ? mergerHtml(c, k.merger) : ''}${k.spinoff ? spinoffHtml(c, k.spinoff) : ''}`;
}

/** Abzeichen in der Marktliste */
export function corpActionBadge(t, long = false) {
  if (t.corp === 'spinoff') return `<span class="badge-s offer ca-badge" title="Abspaltung angekündigt">${long ? 'Abspaltung angekündigt' : 'Abspaltung'}</span>`;
  if (t.corp === 'merger') return `<span class="badge-s offer ca-badge" title="Fusion per Aktientausch angekündigt">${long ? 'Fusion angekündigt' : 'Fusion'}</span>`;
  return '';
}

