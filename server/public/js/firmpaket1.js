// Meine Firma, Paket 1: Patente und Lizenzen, Großkunden (Bereich Geschäft), Telefonkonferenz und Aktionärsanträge
// (Bereich Kapitalmarkt) sowie der öffentliche Teil in der Unternehmensansicht (Patente, Großkunden mit Klumpenrisiko,
// Aktionärsanträge mit „Antrag stellen“, Protokoll der Telefonkonferenz). Regeln stehen auf dem Server (firmpaket1.js).
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { esc, int, num, plural } from './util.js';
import { dayLbl } from './days.js';
import { mio, pct, card, help, kEur, levelE } from './firmfmt.js';

const pc = (x, d = 0) => pct(x, d);
const dis = (f) => (f.isFounder ? '' : ' disabled');
const sel = (name, list, cur = null, label = '') => `<select name="${esc(name)}"${label ? ` aria-label="${esc(label)}"` : ''}>${list.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const TONE = { offen: 'offen', vorsichtig: 'vorsichtig', ausweichend: 'ausweichend' };
const SUIT_ST = { frist: 'Frist läuft', gericht: 'vor Gericht', erledigt: 'erledigt' };
const SAT = (v) => (v >= 70 ? ['zufrieden', 'up'] : v >= 45 ? ['neutral', ''] : ['unzufrieden', 'down']);

// ================================================================ Kacheln (Cockpit)
export function p1TilesHtml(f) {
  const x = f.p1;
  if (!x) return '';
  const t = (k, label, big, small, cls = '') => `<button type="button" class="firm-tile${cls ? ` ${cls}` : ''}" data-act="firmTab" data-tab="${k}"><small>${esc(label)}</small><b>${big}</b><span>${small}</span></button>`;
  const ip = x.ip, cl = x.clients;
  const suits = (ip?.suits ?? []).filter((c) => c.status !== 'erledigt');
  const renew = (cl?.list ?? []).filter((c) => c.renew).length;
  return `${ip ? t('geschaeft/patente', 'Patente', int(ip.list.length), suits.length ? `${int(suits.length)} Patentstreit` : ip.offers.length ? `${int(ip.offers.length)} ${plural(ip.offers.length, 'Angebot', 'Angebote')}` : `${int(ip.inLic.length)} ${plural(ip.inLic.length, 'Lizenz', 'Lizenzen')} genommen`, suits.some((c) => c.role === 'beklagt' && c.status === 'frist') ? 'alert' : '') : ''}
    ${cl ? t('geschaeft/kunden', 'Großkunden', int(cl.list.length), renew ? `${int(renew)} zu verlängern` : cl.cluster ? `Klumpenrisiko ${pc(cl.top)}` : `größter ${pc(cl.top)} des Umsatzes`, renew || cl.cluster ? 'alert' : '') : ''}`;
}

// ================================================================ Geschäft → Patente
export function patentsTabHtml(f) {
  const x = f.p1?.ip;
  if (!x) return card('firmPatents', 'Patente &amp; Lizenzen', '<p class="muted small">Patente sind derzeit abgeschaltet.</p>');
  const partners = x.partners ?? [];
  const pOpts = partners.map((q) => [q.symbol, `${q.name} (${q.symbol})`]);
  const list = x.list.length ? `<ul class="p1-list plain">${x.list.map((p) => `<li class="p1-item" id="p1pat-${esc(p.id)}">
      <div class="p1-row"><b>${esc(p.name)}</b><span class="badge-s">Stärke ${pc(p.str)}</span><span class="badge-s">noch ${int(p.left)} Q.</span>${p.suit ? '<span class="badge-s halt">Streit</span>' : ''}</div>
      <p class="small muted">aus ${esc(p.prodName ?? 'Produkt')}${p.from ? ` · gekauft von ${esc(p.from)}` : ''} · Gewinn aus Eigennutzung ${p.bonus ? kEur(p.bonus, { d: 2 }) : '–'} · fairer Wert ${mio(p.fair)}</p>
      ${p.lic.length ? `<p class="small">Lizenzen: ${p.lic.map((l) => `${esc(l.toName)} (${pc(l.fee, 2)} je Quartal, noch ${int(l.left)} Q., bisher ${mio(l.paid)})`).join(' · ')}</p>` : ''}
      ${f.isFounder && pOpts.length ? `<details class="p1-more"><summary>Lizenzieren, verkaufen, klagen</summary>
        <form class="p1-form row-actions" data-op="license" data-id="${esc(p.id)}">${sel('to', pOpts, null, 'Lizenznehmer')}${sel('fee', Object.entries(p.feeLv ?? {}).map(([k, v]) => [k, `${k}: ${pc(v, 2)} je Quartal`]), 'mittel', 'Gebühr')}${sel('quarters', x.licQ.filter((q) => q <= p.left).map((q) => [String(q), `${q} Quartale`]), null, 'Laufzeit')}<button class="btn" type="submit">Lizenz anbieten</button></form>
        ${p.lic.length ? '' : `<form class="p1-form row-actions" data-op="sell" data-id="${esc(p.id)}">${sel('to', pOpts, null, 'Käufer')}${sel('k', x.priceK.map((k) => [String(k), `${int(k * 100)} % des fairen Werts (${mio(k * p.fair)})`]), '1', 'Preis')}<button class="btn" type="submit">Zum Kauf anbieten</button></form>`}
        ${p.sueTo.length && !p.suit ? `<form class="p1-form row-actions" data-op="sue" data-id="${esc(p.id)}">${sel('to', p.sueTo.map((q) => [q.symbol, `${q.name}: Chance etwa ${pc(q.p)}`]), null, 'Beklagte')}<button class="btn danger" type="submit">Verklagen</button></form>` : '<p class="small muted">Klage nur gegen Firmen derselben Branche, die seit der Erteilung ein Produkt eingeführt haben und keine Lizenz halten.</p>'}
      </details>` : ''}
    </li>`).join('')}</ul>` : '<p class="muted small">Noch kein Patent. Erfolgreich eingeführte Produkte bringen mit etwas Glück eines (Pharma und Technik eher).</p>';
  const offers = x.offers.length ? `<h3 class="small">Angebote an euch</h3><ul class="p1-list plain">${x.offers.map((o) => `<li class="p1-item"><div class="p1-row"><b>${esc(o.name)}</b><span class="muted small">von ${esc(o.fromName)}</span></div>
      <p class="small">${o.kind === 'license' ? `Lizenz: Gebühr etwa ${kEur(o.fee, { sign: false, d: 2 })} (${pc(o.fee, 2)} eures Quartalsgewinns), ${int(o.quarters)} Quartale – Nutzen etwa ${kEur(o.gain)}${levelE() ? `, netto ${kEur(o.gain - o.fee, { pct: false })}` : ''}` : `Kauf für ${mio(o.price)} – noch ${int(o.left)} Quartale, Gewinn etwa ${kEur(o.gain)}`} · bis ${esc(dayLbl(o.until, { year: false }))}</p>
      <p class="row-actions"><button type="button" class="btn" data-act="p1Ip" data-op="accept" data-id="${esc(o.id)}"${dis(f)}>Annehmen</button><button type="button" class="btn ghost" data-act="p1Ip" data-op="decline" data-id="${esc(o.id)}"${dis(f)}>Ablehnen</button></p></li>`).join('')}</ul>` : '';
  const suits = x.suits.length ? `<h3 class="small">Patentstreit</h3><ul class="p1-list plain">${x.suits.map((c) => `<li class="p1-item"><div class="p1-row"><b>${esc(c.name)}</b><span class="badge-s${c.status === 'frist' && c.role === 'beklagt' ? ' halt' : ''}">${esc(SUIT_ST[c.status] ?? c.status)}</span></div>
      <p class="small">${c.role === 'klaeger' ? `Ihr klagt gegen ${esc(c.other)}` : `${esc(c.other)} klagt gegen euch`}${c.how ? ` – ${esc(c.how)}` : c.status === 'gericht' ? ` · Urteil um ${esc(dayLbl(c.verdict, { year: false }))}` : ''}</p>
      ${c.role === 'beklagt' && c.status === 'frist' ? `<p class="small muted">Vergleich: ${mio(c.settle)} sofort. Gericht: Kosten etwa ${mio(c.cost)} je Quartal (1–2 Quartale), Chance der Klägerin etwa ${pc(c.p)}, Schadensersatz dann etwa ${mio(c.dmg)}. Ohne Entscheidung bis ${esc(dayLbl(c.due, { year: false }))} geht es vor Gericht.</p>
        <p class="row-actions"><button type="button" class="btn" data-act="p1Ip" data-op="settle" data-suit="${esc(c.id)}"${dis(f)}>Vergleich zahlen</button><button type="button" class="btn ghost" data-act="p1Ip" data-op="court" data-suit="${esc(c.id)}"${dis(f)}>Vor Gericht</button></p>` : ''}</li>`).join('')}</ul>` : '';
  const inLic = x.inLic.length ? `<h3 class="small">Lizenzen, die ihr nutzt</h3><ul class="p1-list plain">${x.inLic.map((l) => `<li class="p1-item"><div class="p1-row"><b>${esc(l.name)}</b><span class="muted small">von ${esc(l.fromName)}</span></div><p class="small">Gebühr etwa ${kEur(l.fee, { sign: false, d: 2 })}, noch ${int(l.left)} Q. · Nutzen ${kEur(l.gain)} · bisher bezahlt ${mio(l.paid)} <button type="button" class="btn ghost small" data-act="p1Ip" data-op="lic-end" data-lic="${esc(l.id)}"${dis(f)}>Kündigen</button></p></li>`).join('')}</ul>` : '';
  const hist = x.hist.length ? `<h3 class="small">Verlauf</h3><ul class="small firm-dec">${x.hist.map((h) => `<li><span class="muted">${esc(dayLbl(h.day, { year: false }))}</span> ${esc(h.name)}: ${esc(h.how)}</li>`).join('')}</ul>` : '';
  return `<div class="grid2">${card('firmPatents', `Patente &amp; Lizenzen <small class="muted">${int(x.list.length)} / ${int(x.maxPat)}</small>`, `${list}${help(`Ein Patent bringt bei Eigennutzung etwa ${levelE() ? `${mio(x.own * levelE())} je Quartal` : `${num(x.own * 100, 1)} % des Gewinns`} × Stärke (${num(x.own * 100, 1)} % des Quartalsgewinns). Lizenznehmer bekommen etwa ${num(x.licGain * 100, 0)} % ihres Quartalsgewinns × Stärke und zahlen je Quartal einen Anteil ihres Quartalsgewinns – höchstens ${int(x.feeMax)} % und höchstens 80 % ihres Nutzens. Keine Lizenzen, Verkäufe oder Klagen zwischen Firmen mit gemeinsamen Inhabern, Freunden oder Clan-Mitgliedern; keine Unterlizenzen; ein gekauftes Patent erst nach zwei Quartalen weiterverkaufen.`)}`)}
    ${offers || suits || inLic || hist ? card('firmPatentDeals', 'Angebote, Streit und Lizenzen', `${offers}${suits}${inLic}${hist}`) : ''}</div>`;
}

// ================================================================ Geschäft → Großkunden
export function clientsTabHtml(f) {
  const x = f.p1?.clients;
  if (!x) return card('firmClients', 'Großkunden', '<p class="muted small">Großkunden sind derzeit abgeschaltet.</p>');
  const rows = x.list.map((c) => {
    const [st, cls] = SAT(c.sat);
    const r = c.renew;
    return `<li class="p1-item${r ? ' p1-due' : ''}" id="p1cl-${esc(c.id)}"><div class="p1-row"><b>${esc(c.name)}</b><span class="badge-s">${c.rev != null ? `${mio(c.rev)} Umsatz je Quartal <small>(${pc(c.share)})</small>` : `${pc(c.share)} Umsatz`}</span></div>
      <div class="p1-sat" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${int(c.sat)}" aria-label="Zufriedenheit ${int(c.sat)} von 100"><i class="${cls}" style="width:${Math.max(2, c.sat)}%"></i></div>
      <p class="small muted">Zufriedenheit ${int(c.sat)} (<span class="${cls}">${st}</span>) · Vertrag noch ${int(c.left)} Q.${c.disc ? ` · Rabatt ${c.discE != null ? `kostet ${mio(c.discE)} Gewinn je Quartal` : `−${num(c.disc * 100, 2)} % Marge`}` : ''}${c.lossE ? ` · Verlust des Kunden kostet etwa ${mio(c.lossE)} Gewinn je Quartal` : ''}</p>
      ${r ? `<p class="small"><b>Verlängerung bis ${esc(dayLbl(r.due, { year: false }))}</b> – Chance: halten ${pc(r.p.halten)}, Rabatt ${pc(r.p.rabatt)} (kostet ${r.rabattE != null ? `etwa ${mio(r.rabattE)} Gewinn je Quartal, über die Laufzeit von ${int(r.termQ?.[0] ?? 2)} bis ${int(r.termQ?.[1] ?? 6)} Quartalen ${mio(r.rabattE * (r.termQ?.[0] ?? 2))} bis ${mio(r.rabattE * (r.termQ?.[1] ?? 6))}` : `${num(r.rabatt * 100, 2)} % Marge für die Laufzeit`}), Zusatzleistung ${pc(r.p.service)} (einmalig ${mio(r.service)} aus dem Budget).</p>
        <p class="row-actions"><button type="button" class="btn" data-act="p1Client" data-id="${esc(c.id)}" data-choice="halten"${dis(f)}>Halten</button><button type="button" class="btn ghost" data-act="p1Client" data-id="${esc(c.id)}" data-choice="rabatt"${dis(f)}>Rabatt</button><button type="button" class="btn ghost" data-act="p1Client" data-id="${esc(c.id)}" data-choice="service"${dis(f)}>Zusatzleistung</button></p>` : ''}</li>`;
  }).join('');
  const cluster = x.cluster ? `<p class="note small down" role="note"><b>Klumpenrisiko:</b> Der größte Kunde steht für ${pc(x.top)} des Umsatzes (über ${pc(x.limit)}). Analysten rechnen einen Abschlag von etwa ${num(x.risk * 100, 1)} % ein, bis die Abhängigkeit sinkt.</p>` : '';
  const moves = [...x.won.map((w) => ({ ...w, t: `gewonnen: ${w.name} (${pc(w.share)}, ${w.why})`, up: true })), ...x.lost.map((l) => ({ ...l, t: `verloren: ${l.name} (${pc(l.share)}) – ${l.how}`, up: false }))].sort((a, b) => b.day - a.day).slice(0, 6);
  return `<div class="grid2">${card('firmClients', `Großkunden <small class="muted">${x.revQ ? `${mio(x.total * x.revQ)} je Quartal, ` : ''}${pc(x.total)} des Umsatzes</small>`, `${cluster}<ul class="p1-list plain">${rows}</ul>${help(`Zufriedenheit folgt Marke, Stimmung der Belegschaft, Preisstrategie, Krisen, Preissenkungen und neuen Produkten. Läuft ein Vertrag aus, entscheidest du binnen weniger Handelstage (sonst „halten“). Ein verlorener Kunde kostet etwa ${num(x.lossK * 100, 0)} % seines Umsatzanteils als Gewinn (bei jedem Kunden oben in € genannt) – bei notierten Firmen ist das bis zur Ad-hoc-Meldung Insiderinformation. Neukunden kommen über gewonnene Ausschreibungen, Marke und Vertrieb.`)}`)}
    ${moves.length ? card('firmClientMoves', 'Kunden gewonnen und verloren', `<ul class="small firm-dec">${moves.map((m) => `<li><span class="muted">${esc(dayLbl(m.day, { year: false }))}</span> <span class="${m.up ? 'up' : 'down'}">${esc(m.t)}</span></li>`).join('')}</ul>`) : ''}</div>`;
}

// ================================================================ Kapitalmarkt → Telefonkonferenz, Aktionärsanträge
export function callCardHtml(f) {
  const x = f.p1?.call;
  if (!x) return '';
  const cur = x.cur;
  const body = cur ? `<p class="small">Zu den Zahlen ${esc(cur.label)} – Antwort bis ${esc(dayLbl(cur.due, { year: false }))}, sonst „vorsichtig“.</p>
    <form id="p1CallForm" class="p1-call">${cur.qs.map((q) => `<fieldset class="p1-q"><legend><span class="muted small">${esc(q.who)}${q.bad ? ' · heikel' : ''}</span><br>${esc(q.text)}</legend>
      <div class="p1-tones" role="radiogroup" aria-label="Ton der Antwort">${Object.keys(TONE).map((t) => `<label><input type="radio" name="${esc(q.id)}" value="${t}"${(q.answer?.tone ?? '') === t ? ' checked' : ''}${q.answer || !f.isFounder ? ' disabled' : ''}> ${esc(TONE[t])}</label>`).join('')}</div>
      ${q.answer ? `<p class="small muted">beantwortet: ${esc(q.answer.tone)}${q.answer.text ? ` – „${esc(q.answer.text)}“` : ''}</p>` : `<input type="text" name="${esc(q.id)}-t" maxlength="200" placeholder="optional ein Satz (ohne Zahlen, ohne Wirkung)" aria-label="Eigener Satz"${dis(f)}>`}</fieldset>`).join('')}
      ${f.isFounder ? '<p class="row-actions"><button class="btn" type="submit">Antworten</button></p>' : ''}</form>`
    : x.last ? `<p class="small">Letzte Konferenz ${esc(x.last.label)}: ${x.last.qs.map((q) => `${esc(TONE[q.tone] ?? q.tone)}${q.auto ? ' (Frist)' : ''}`).join(' · ')}</p>` : '<p class="muted small">Nach den nächsten Quartalszahlen stellen Analysten drei Fragen.</p>';
  return card('firmCall', 'Telefonkonferenz', `${body}
    <p class="small muted">Streuung der Analystenschätzungen: <b>${esc(x.dispLabel)}</b>${x.risk ? ` (Abschlag ${num(x.risk * 100, 2)} %)` : ''}${x.checks.length ? ` · zuversichtliche Aussage zu ${esc(x.checks.join(', '))} wird an den nächsten Zahlen gemessen` : ''}</p>
    ${help('Offen bei schlechten Nachrichten senkt kurz die Erwartung der Analysten (die nächsten Zahlen holen das auf) und stärkt das Vertrauen. Ausweichen bei Problemen kostet Glaubwürdigkeit und erhöht die Streuung. Zuversicht bei guten Nachrichten wird an den nächsten Zahlen gemessen – verfehlt kostet sie Glaubwürdigkeit. Vorsichtig ist neutral. Der Kurs selbst wird nie direkt bewegt; das Protokoll erscheint beim Wert unter den Marktdokumenten.')}`);
}
export function actCardHtml(f) {
  const x = f.p1?.act;
  if (!x) return '';
  const props = x.props.filter((p) => p.status === 'offen' || p.status === 'hv');
  const body = props.length ? `<ul class="p1-list plain">${props.map((p) => `<li class="p1-item"><div class="p1-row"><b>${esc(p.title)}</b><span class="badge-s${p.fc?.share > 0.5 ? ' halt' : ''}">Prognose ${pc(p.fc?.share ?? 0)} Ja</span></div>
      <p class="small">${esc(p.short)}${p.target ? ` (${esc(p.target)})` : ''}${p.conseq ? ` – Folge: ${esc(p.conseq)}` : ''} · von ${esc(p.name)}${p.allies.length ? ` mit ${esc(p.allies.join(', '))}` : ''} · Empfehlung der Stimmrechtsberatung: ${p.fc?.advice === 'yes' ? 'Zustimmung' : 'Ablehnung'}</p>
      ${p.stmt ? `<p class="small muted">Eure Stellungnahme: „${esc(p.stmt)}“</p>` : f.isFounder && p.status === 'offen' ? `<form class="p1-stmt row-actions" data-id="${esc(p.id)}"><input type="text" maxlength="280" placeholder="Stellungnahme des Vorstands (ohne Zahlen)" aria-label="Stellungnahme" required><button class="btn ghost" type="submit">Veröffentlichen</button></form>` : ''}</li>`).join('')}</ul>`
    : '<p class="muted small">Keine Anträge von Aktionären. Großaktionäre ab ' + pc(x.min) + ' können für die nächste Hauptversammlung Anträge stellen.</p>';
  const rs = x.restrict ? `<p class="note small down" role="note"><b>${esc(x.restrict.text)}</b></p>` : '';
  const hist = x.hist.length ? `<ul class="small firm-dec">${x.hist.map((h) => `<li><span class="muted">${esc(dayLbl(h.day, { year: false }))}</span> ${esc(h.kind)} von ${esc(h.name)}: ${esc(h.how)}</li>`).join('')}</ul>` : '';
  return card('firmActivists', 'Aktionärsanträge', `${rs}${body}${x.payCut ? '<p class="small down">Die Hauptversammlung hat die Vergütung gekürzt: in dieser Saison höchstens die halbe Obergrenze.</p>' : ''}${hist}
    ${help('Aktionäre mit mindestens 5 % im Hauptdepot (seit einigen Handelstagen) können Anträge stellen: höhere Dividende, Rückkauf, Abspaltung einer Sparte, Vergütung kürzen, Misstrauen. Abgestimmt wird auf der Hauptversammlung mit den Beständen zum Stichtag; die Gründergruppe stimmt dagegen (bei Vergütung und Misstrauen nur die Mitgründer). Ein Misstrauensvotum kostet höchstens ein Quartal Ausgabenrechte bzw. ein Sparprogramm und etwas Vertrauen – die Firma bleibt immer bei dir. Die Stellungnahme erscheint in der Tagesordnung, ändert aber keine Stimmen.')}`);
}

// ================================================================ Öffentlich (Unternehmensansicht)
const sec = (id, title, body) => (body ? `<section class="fpb-sec" id="fpb-${esc(id)}" aria-labelledby="fpb-${esc(id)}-h"><h3 class="fpb-h" id="fpb-${esc(id)}-h">${title}</h3>${body}</section>` : '');
export function publicP1Html(f, sym) {
  const x = f?.p1;
  if (!x) return '';
  const ip = x.ip, cl = x.clients, act = x.act, call = x.call;
  const pat = ip ? `${ip.list.length ? `<ul class="fpb-list plain">${ip.list.map((p) => `<li><b>${esc(p.name)}</b> <span class="muted small">Stärke ${pc(p.str)} · noch ${int(p.left)} Q.${p.lic ? ` · ${int(p.lic)} ${plural(p.lic, 'Lizenz', 'Lizenzen')}` : ''}${p.suit ? ' · Streit' : ''}</span></li>`).join('')}</ul>` : ''}
    ${ip.inLic.length ? `<p class="small muted">Lizenziert: ${ip.inLic.map((l) => `${esc(l.name)} (von ${esc(l.fromName)})`).join(', ')}</p>` : ''}
    ${ip.suits.length ? `<p class="small">${ip.suits.map((c) => `Patentstreit ${c.role === 'klaeger' ? `gegen ${esc(c.other)}` : `mit ${esc(c.other)}`}: ${esc(c.how ?? SUIT_ST[c.status] ?? c.status)}`).join(' · ')}</p>` : ''}` : '';
  const cli = cl ? `${cl.cluster ? `<p class="note small down" role="note"><b>Klumpenrisiko:</b> größter Kunde ${pc(cl.top)} des Umsatzes</p>` : ''}<ul class="fpb-list plain">${cl.list.map((c) => `<li><b>${esc(c.name)}</b> <span class="muted small">${pc(c.share)} des Umsatzes · ${esc(c.mood)}</span></li>`).join('')}</ul>
    ${cl.lost.length ? `<p class="small muted">Zuletzt verloren: ${cl.lost.map((l) => `${esc(l.name)} (${pc(l.share)})`).join(', ')}</p>` : ''}` : '';
  let ak = '';
  if (act) {
    const props = act.props.filter((p) => p.status === 'offen' || p.status === 'hv');
    const list = props.length ? `<ul class="p1-list plain">${props.map((p) => `<li class="p1-item"><div class="p1-row"><b>${esc(p.title)}</b><span class="badge-s">Prognose ${pc(p.fc?.share ?? 0)} Ja</span></div>
        <p class="small">${esc(p.short)}${p.target ? ` (${esc(p.target)})` : ''}${p.conseq ? ` – Folge: ${esc(p.conseq)}` : ''} · von ${esc(p.name)}${p.allies.length ? `, unterstützt von ${esc(p.allies.join(', '))}` : ''}</p>
        ${p.stmt ? `<p class="small muted">Stellungnahme des Vorstands: „${esc(p.stmt)}“</p>` : ''}
        ${p.mine && p.status === 'offen' ? `<button type="button" class="btn ghost small" data-act="p1Act" data-op="withdraw" data-sym="${esc(sym)}" data-id="${esc(p.id)}">Zurückziehen</button>` : act.canJoin && !p.joined && p.status === 'offen' ? `<button type="button" class="btn small" data-act="p1Act" data-op="join" data-sym="${esc(sym)}" data-id="${esc(p.id)}">Anschließen</button>` : p.joined ? '<span class="badge-s">unterstützt</span>' : ''}</li>`).join('')}</ul>` : '<p class="muted small">Keine offenen Anträge.</p>';
    const form = act.can ? `<form class="p1-file" data-sym="${esc(sym)}"><div class="row-actions">${sel('kind', act.kinds.map((k) => [k.k, k.title.replace('Aktionärsantrag: ', '')]), null, 'Antrag')}
        <span class="p1-conseq"${act.kinds[0]?.k === 'misstrauen' ? '' : ' hidden'}>${sel('conseq', Object.entries(act.conseq).map(([k, v]) => [k, `Folge: ${v}`]), 'spar', 'Folge bei Misstrauen')}</span>
        ${act.spin.length ? sel('target', act.spin.map((s) => [s.id, s.name]), null, 'Sparte') : ''}<button class="btn" type="submit">Antrag stellen</button></div>
        <p class="small muted">Gilt für die ${esc(act.season)} Hauptversammlung${act.agmDue ? ` (Termin ${esc(dayLbl(act.agmDue, { year: false }))}, Antragsfrist ${int(act.deadline)} Handelstage vorher)` : ''}. Du hältst ${pc(act.stake, 1)}.</p></form>`
      : `<p class="small muted">Anträge ab ${pc(act.min)} im Hauptdepot, Haltefrist ${int(act.holdDays)} Handelstage.${act.why ? ` ${esc(act.why)}.` : ''}</p>`;
    ak = `${act.restrict ? `<p class="note small down" role="note">${esc(act.restrict)}</p>` : ''}${list}${form}${act.hist.length ? `<ul class="small firm-dec">${act.hist.map((h) => `<li><span class="muted">${esc(dayLbl(h.day, { year: false }))}</span> ${esc(h.kind)} (${esc(h.name)}): ${esc(h.how)}</li>`).join('')}</ul>` : ''}`;
  }
  const tel = call?.last ? `<p class="small muted">Zu den Zahlen ${esc(call.last.label)} · Streuung der Schätzungen ${esc(call.dispLabel)}</p><dl class="p1-proto">${call.last.qs.map((q) => `<dt>${esc(q.who)}</dt><dd>${esc(q.text)}</dd><dt>Vorstand <span class="badge-s">${esc(TONE[q.tone] ?? q.tone ?? '')}</span></dt><dd>${esc(q.answer)}</dd>`).join('')}</dl>` : '';
  return `${sec('pat', 'Patente und Lizenzen', pat.trim())}${sec('cli', 'Großkunden', cli.trim())}${f.status === 'listed' ? sec('akt', 'Aktionärsanträge', ak) : ''}${sec('tel', 'Telefonkonferenz', tel)}`;
}

// ================================================================ Ereignisse
let inited = false;
export function initFirmP1({ run, reloadCompany }) {
  if (inited) return;
  inited = true;
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'p1Ip') {
      const op = a.dataset.op;
      if (op === 'court' && !(await ask({ title: 'Vor Gericht gehen?', text: 'Das Verfahren dauert ein bis zwei Quartale und kostet beide Seiten sofort. Verliert ihr, zahlt ihr Schadensersatz.', ok: 'Vor Gericht', cancel: 'Noch nicht' }))) return;
      run('firmPatent', { op, offer: a.dataset.id, suit: a.dataset.suit, lic: a.dataset.lic }, { accept: 'Angebot angenommen.', decline: 'Angebot abgelehnt.', settle: 'Vergleich gezahlt.', court: 'Der Streit geht vor Gericht.', 'lic-end': 'Lizenz gekündigt.' }[op] ?? 'Erledigt.');
    } else if (act === 'p1Client') {
      run('firmClient', { id: a.dataset.id, choice: a.dataset.choice }, (r) => {
        const c = r?.firm?.firm?.p1?.clients;
        return c && !c.list.some((y) => y.id === a.dataset.id) ? 'Der Kunde verlängert nicht.' : 'Vertrag verlängert.';
      });
    } else if (act === 'p1Act') {
      try { await request('firmActivist', { op: a.dataset.op, symbol: a.dataset.sym, id: a.dataset.id }); toast(a.dataset.op === 'join' ? 'Du unterstützt den Antrag.' : 'Antrag zurückgezogen.', 'ok'); reloadCompany?.(a.dataset.sym); } catch (err) { toast(err.message, 'err'); }
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'kind' && t.form?.classList.contains('p1-file')) t.form.querySelector('.p1-conseq')?.toggleAttribute('hidden', t.value !== 'misstrauen');
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.classList.contains('p1-form')) {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(t));
      const op = t.dataset.op;
      if (op === 'sue' && !(await ask({ title: 'Patentklage einreichen?', text: 'Die Beklagte wählt Vergleich oder Gericht. Vor Gericht zahlen beide Seiten Prozesskosten; eine verlorene Klage kann das Patent kosten.', ok: 'Klagen', cancel: 'Lieber nicht', danger: true }))) return;
      run('firmPatent', { op, id: t.dataset.id, to: fd.to, fee: fd.fee, quarters: Number(fd.quarters), k: Number(fd.k) }, { license: 'Lizenz angeboten.', sell: 'Patent zum Kauf angeboten.', sue: 'Klage eingereicht.' }[op], t);
    } else if (t.id === 'p1CallForm') {
      e.preventDefault();
      const answers = {}, texts = {};
      for (const el of t.querySelectorAll('input[type=radio]:checked')) if (!el.disabled) answers[el.name] = el.value;
      for (const el of t.querySelectorAll('input[type=text]')) if (el.value.trim()) texts[el.name.replace(/-t$/, '')] = el.value.trim();
      if (!Object.keys(answers).length) { toast('Bitte je Frage offen, vorsichtig oder ausweichend wählen.', 'err'); return; }
      run('firmCallAnswer', { answers, texts }, 'Antworten gegeben – das Protokoll erscheint, sobald alle Fragen beantwortet sind.', t);
    } else if (t.classList.contains('p1-stmt')) {
      e.preventDefault();
      run('firmActStatement', { id: t.dataset.id, text: t.querySelector('input').value.trim() }, 'Stellungnahme veröffentlicht.', t);
    } else if (t.classList.contains('p1-file')) {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(t));
      if (!(await ask({ title: 'Antrag stellen?', text: 'Der Antrag wird veröffentlicht und steht auf der nächsten Hauptversammlung zur Abstimmung. Je Hauptversammlung ein Antrag.', ok: 'Antrag stellen', cancel: 'Abbrechen' }))) return;
      try { await request('firmActivist', { op: 'file', symbol: t.dataset.sym, kind: fd.kind, conseq: fd.conseq, target: fd.target }); toast('Antrag gestellt.', 'ok'); reloadCompany?.(t.dataset.sym); } catch (err) { toast(err.message, 'err'); }
    }
  });
}
