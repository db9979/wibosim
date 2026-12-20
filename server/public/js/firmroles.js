// Meine Firma, Lieferkette Stufe 4 (docs/LIEFERKETTE.md Abschnitt 7): Zuständigkeiten im Gründerteam (Karte im Bereich
// Team), Lieferverträge zwischen Spielerfirmen (Karte im Reiter Partner) samt Kachel. Rechte prüft der Server
// (firmsc.areaFirm, firmroles.js, firmb2b.js); hier nur Darstellung, Formulare und Rückfragen.
import { ask } from './ui.js';
import { esc, $, int, num, plural } from './util.js';
import { mio, sMio, help, levelE } from './firmfmt.js';

const LABEL = { einkauf: 'Einkauf', logistik: 'Lager & Logistik', vertrieb: 'Vertrieb' };
const pctS = (x) => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x) * 100, Math.abs(x) < 0.1 ? 1 : 0)} %` : '–');
const pc = (x) => `${int(Math.round(x * 100))} %`;

/** darf der Betrachter im Bereich entscheiden? (Gründer immer, Mitgründer im zugewiesenen Bereich) */
export function canArea(f, area) {
  if (f?.isFounder) return true;
  return (f?.depth?.sc?.mine ?? []).includes(area);
}
export const areaDis = (f, area) => (canArea(f, area) ? '' : ' disabled');
/** Hinweis am Reiterende: wer entscheidet hier */
export function areaNote(f, area) {
  const r = f?.depth?.sc?.roles?.areas?.find((x) => x.id === area);
  const who = r?.pid ? `${esc(r.name)} (Mitgründer)` : 'der Gründer (Vorstand)';
  if (canArea(f, area)) return r?.pid ? `<p class="note small">Zuständig für ${esc(LABEL[area])}: <b>${who}</b>${f.isFounder ? ' – ihr als Vorstand könnt weiter eingreifen.' : ' – das bist du.'}</p>` : '';
  return `<p class="note small">Hier entscheidet ${who}${r ? '' : '; Mitgründer sehen alles mit'}. ${r && !r.pid ? 'Der Vorstand kann einem Mitgründer die Zuständigkeit geben (Personal, Reiter „Führung“).' : ''}</p>`;
}

// ================================================================ Zuständigkeiten (Bereich Team)
export function rolesCardHtml(f) {
  const R = f?.depth?.sc?.roles;
  if (!R) return '';
  const opts = (a) => R.cofounders.filter((c) => c.areas.length < R.max || c.areas.includes(a.id)).map((c) => `<option value="${esc(c.pid)}"${c.pid === a.pid ? ' selected' : ''}>${esc(c.name)}${c.areas.length ? ` (${c.areas.map((x) => LABEL[x]).join(', ')})` : ''}</option>`).join('');
  const rows = R.areas.map((a) => {
    const who = a.pid ? `<b>${esc(a.name)}</b> <small class="muted">seit Tag ${int(a.since)} · ${int(a.n)} ${plural(a.n, 'Entscheidung', 'Entscheidungen')}${a.missed ? ` · <span class="${a.missed >= R.warn ? 'down' : ''}">${int(a.missed)} Fristen verpasst</span>` : ''}</small>` : `<span class="muted">Vorstand (${esc(R.founder ?? 'Gründer')})</span>`;
    const ctl = R.canAssign && R.cofounders.length
      ? `<div class="sc-chips"><select class="rl-pick" data-area="${esc(a.id)}" aria-label="Zuständig für ${esc(a.label)}"><option value="">Vorstand</option>${opts(a)}</select>
          <button type="button" class="chip" data-act="firmRole" data-area="${esc(a.id)}" data-label="${esc(a.label)}">Übernehmen</button></div>`
      : a.pid && a.pid === R.me ? `<div class="sc-chips"><button type="button" class="chip" data-act="firmRoleRelease" data-area="${esc(a.id)}" data-label="${esc(a.label)}">Abgeben</button></div>` : '';
    return `<li class="rl-row"><div class="sc-in-h"><b>${esc(a.label)}</b>${a.open ? ` <span class="badge-s">${int(a.open)} offen</span>` : ''}${a.mode === 'ruhe' ? ' <small class="muted">Autopilot in Ruhe</small>' : ''}</div>
      <p class="small">${who}${a.deputy ? ` <small class="muted">· Stellvertretung: ${esc(a.deputy)}</small>` : ''}</p>${ctl}</li>`;
  }).join('');
  return `<div class="card" id="firmRoles"><h2 class="card-h">Zuständigkeiten <span class="muted small">${int(R.areas.filter((a) => a.pid).length)} von ${int(R.areas.length)} vergeben</span></h2><div class="body">
      <ul class="sc-ins rl-list">${rows}</ul>
      ${!R.cofounders.length ? '<p class="small muted">Noch keine Mitgründer – alle Entscheidungen der Lieferkette liegen beim Vorstand. Mitgründer ladet ihr im Firmenkopf ein.</p>' : ''}
      ${help(`Der Vorstand (Gründer) gibt Mitgründern Bereiche der Lieferkette: Einkauf, Lager & Logistik, Vertrieb – höchstens ${int(R.max)} je Person. Wer zuständig ist, bekommt die Entscheidungen des Bereichs mit Frist in „Mein Tag“ und entscheidet; der Vorstand sieht alles und kann jederzeit selbst eingreifen. Läuft eine Frist ab, setzt der Autopilot wie bisher die Empfehlung um. Nach ${int(R.warn)} verpassten Fristen fragt „Mein Tag“ den Vorstand, nach ${int(R.missMax)} geht der Bereich von selbst zurück. Zuständigkeit ändert keine Zahlen – sie regelt nur, wer entscheiden darf.`)}
    </div></div>`;
}

// ================================================================ Lieferverträge zwischen Spielerfirmen (Reiter Partner)
function contractHtml(f, b, c) {
  const can = c.role === 'liefert' ? b.can.liefert : c.kind === 'fracht' ? b.can.logistik : b.can.einkauf;
  const txt = c.role === 'liefert' ? `Ihr liefert ${esc(c.inLabel)} an <b>${esc(c.partner)}</b>` : `Ihr bezieht ${esc(c.inLabel)} von <b>${esc(c.partner)}</b>`;
  return `<li class="sc-sup"><div class="sc-in-h"><span>${txt}</span><small class="muted">noch ${int(c.left)} ${plural(c.left, 'Quartal', 'Quartale')}</small></div>
      <p class="small muted">${pc(c.share)} des Bedarfs · rund ${mio(c.V)} je Quartal · Aufschlag ${c.price && c.V ? `${sMio((c.role === 'liefert' ? 1 : -1) * c.V * c.price)} je Quartal für euch (${pctS(c.price)})` : c.price ? pctS(c.price) : '±0 % (Index)'}${c.quote != null ? ` · Lieferquote ${int(Math.round(c.quote * 100))} %` : ''}</p>
      <p class="small">Bisher: Aufschlag ${c.fee >= 0 ? '+' : '−'}${mio(Math.abs(c.fee))}${c.pen ? `, Vertragsstrafen ${c.pen >= 0 ? '+' : '−'}${mio(Math.abs(c.pen))}` : ''}</p>
      ${can ? `<div class="sc-chips"><button type="button" class="chip" data-act="firmB2b" data-op="end" data-id="${esc(c.id)}" data-name="${esc(c.partner)}">Vorzeitig beenden</button></div>` : ''}</li>`;
}
export function b2bCardHtml(f) {
  const b = f?.depth?.sc?.b2b;
  if (!b) return '';
  const inbox = b.inbox.map((y) => {
    const can = y.role === 'liefert' ? b.can.liefert : y.in === 'fracht' ? b.can.logistik : b.can.einkauf;
    return `<li class="sc-dec"><b>${esc(y.from)}</b>: ${y.role === 'liefert' ? `ihr liefert ${esc(y.inLabel)}` : `ihr bezieht ${esc(y.inLabel)}`}, ${pc(y.share)} des Bedarfs, ${int(y.quarters)} Quartale, Aufschlag ${y.price ? pctS(y.price) : '±0 %'} <span class="muted small">bis Tag ${int(y.due)}</span>
      ${can ? `<div class="sc-chips"><button type="button" class="chip" data-act="firmB2b" data-op="accept" data-id="${esc(y.id)}" data-name="${esc(y.from)}">Annehmen</button><button type="button" class="chip" data-act="firmB2b" data-op="decline" data-id="${esc(y.id)}" data-name="${esc(y.from)}">Ablehnen</button></div>` : '<p class="small muted">Annehmen kann der Vorstand oder wer für den Bereich zuständig ist.</p>'}</li>`;
  }).join('');
  const out = b.out.map((y) => `<li>An ${esc(y.to)}: ${y.role === 'liefert' ? 'ihr liefert' : 'ihr bezieht'} ${esc(y.inLabel)}, ${pc(y.share)}, ${int(y.quarters)} Q., ${y.price ? pctS(y.price) : '±0 %'} <span class="muted">– wartet bis Tag ${int(y.due)}</span></li>`).join('');
  const anyCan = b.can.liefert || b.can.einkauf || b.can.logistik;
  const parts = b.partners.filter((q) => q.sell.length || q.canBuy.length);
  // schon bestehende Verträge und offene eigene Vorschläge nicht noch einmal anbieten
  const have = new Set([...b.contracts.map((c) => `${c.partner}|${c.role}|${c.in}`), ...b.out.map((y) => `${y.to}|${y.role}|${y.in}`)]);
  const pick = parts.flatMap((q) => [
    ...q.sell.filter((i) => !have.has(`${q.name}|bezieht|${i}`)).map((i) => `<option value="${esc(q.symbol)}|bezieht|${esc(i)}"${(i === 'fracht' ? b.can.logistik : b.can.einkauf) ? '' : ' disabled'}>${esc(q.name)} liefert euch ${esc(b.buy.find((x) => x.id === i)?.label ?? i)}${q.near ? ' (befreundet: nur ±0 %)' : ''}</option>`),
    ...q.canBuy.filter((i) => !have.has(`${q.name}|liefert|${i}`)).map((i) => `<option value="${esc(q.symbol)}|liefert|${esc(i)}"${b.can.liefert ? '' : ' disabled'}>ihr liefert ${esc(q.name)} ${esc(b.sell.find((x) => x.id === i)?.label ?? i)}${q.near ? ' (befreundet: nur ±0 %)' : ''}</option>`),
  ]).join('');
  const form = !b.tierOk ? `<p class="small muted">Lieferverträge mit anderen Spielerfirmen gibt es ab ${b.minTier >= 2 ? 'Großunternehmen' : 'Mittelstand'}.</p>`
    : !anyCan ? '' : !pick ? '<p class="small muted">Gerade passt keine andere Spielerfirma: Eine Seite muss liefern können, was die andere einkauft (andere Branche, anderer Eigentümer).</p>'
    : `<form id="firmB2bForm" class="firm-form">
      <div class="field"><label for="fbbPick">Vertrag</label><select id="fbbPick">${pick}</select></div>
      <div class="row2"><div class="field"><label for="fbbShare">Anteil am Bedarf</label><select id="fbbShare">${b.shares.map((x) => `<option value="${x}"${x === b.shares[0] ? ' selected' : ''}>${pc(x)}</option>`).join('')}</select></div>
        <div class="field"><label for="fbbPrice">Aufschlag auf den Einkaufspreis</label><select id="fbbPrice">${b.prices.map((x) => `<option value="${x}"${x === 0 ? ' selected' : ''}>${x ? pctS(x) : '±0 % (Index)'}</option>`).join('')}</select></div></div>
      <div class="field"><label for="fbbQ">Laufzeit</label><select id="fbbQ">${b.quarters.map((x) => `<option value="${x}"${x === 4 ? ' selected' : ''}>${int(x)} Quartale</option>`).join('')}</select></div>
      <div class="row-actions"><button type="submit" class="btn">Vorschlagen</button></div></form>`;
  return `<div class="card" id="firmB2b"><h2 class="card-h">Handel mit Spielerfirmen <span class="muted small">${int(b.contracts.length)} von ${int(b.limits.max)} Verträgen</span></h2><div class="body">
      ${inbox ? `<h3 class="h4">Vorschläge an euch</h3><ul class="sc-decs">${inbox}</ul>` : ''}
      ${b.contracts.length ? `<ul class="sc-ins">${b.contracts.map((c) => contractHtml(f, b, c)).join('')}</ul>` : '<p class="small muted">Noch kein Liefervertrag mit einer anderen Spielerfirma.</p>'}
      ${out ? `<h3 class="h4">Eure Vorschläge</h3><ul class="small firm-dec">${out}</ul>` : ''}
      ${form}
      ${b.done.length ? `<details><summary class="small">Beendete Verträge (${int(b.done.length)})</summary><ul class="small firm-dec">${b.done.map((d) => `<li>Tag ${int(d.end)}: ${d.role === 'liefert' ? 'an' : 'von'} ${esc(d.partner)} – ${esc(d.why)}${d.fee ? `, Aufschlag ${d.fee >= 0 ? '+' : '−'}${mio(Math.abs(d.fee))}` : ''}</li>`).join('')}</ul></details>` : ''}
      ${help(`Eine Spielerfirma liefert euch einen Teil (${b.shares.map(pc).join(', ')}) eines Vorprodukts, das ihre Branche herstellt – oder, als Logistikfirma, eure Transporte. Der Preis hängt am Einkaufsindex: Ihr zahlt euren üblichen Einkaufspreis, dazu einen Aufschlag im Band ${b.prices.map((x) => (x ? pctS(x) : '±0 %')).join(' / ')}; zwischen Freunden und Clan-Mitgliedern nur ±0 %, zwischen Konten vom selben Anschluss gar nicht (Börsenaufsicht). Fließt Geld, dann nur der Aufschlag – was die eine Firma mehr einnimmt, zahlt die andere; alle Verträge einer Firma zusammen umfassen höchstens ${levelE() ? `${mio(b.limits.volE * levelE())} je Quartal (${num(b.limits.volE * 100, 0)} % des Quartalsgewinns)` : `${num(b.limits.volE * 100, 0)} % des Quartalsgewinns`}. Liefert der Partner nicht, kauft ihr am Spotmarkt nach und erhaltet eine Vertragsstrafe (${num(b.limits.pen * 100, 0)} % der Lücke). Beide Seiten müssen zustimmen; Gegenrichtung und Kreisgeschäfte sind ausgeschlossen. Vorzeitig beenden kostet eine Ablöse von einem Quartal Aufschlag, danach zwei Quartale Pause mit diesem Partner. Börsennotierte Firmen mit offener Ad-hoc-Pflicht schließen keine neuen Verträge.`)}
    </div></div>`;
}
/** Kachel „Handel“: Verträge und offene Vorschläge */
export function b2bTileHtml(f) {
  const b = f?.depth?.sc?.b2b;
  if (!b || (!b.contracts.length && !b.inbox.length)) return '';
  return `<button type="button" class="firm-tile${b.inbox.length ? ' alert' : ''}" data-act="firmTab" data-tab="geschaeft/partner"><small>Handel</small><b>${int(b.contracts.length)}</b><span>${b.inbox.length ? `${int(b.inbox.length)} ${plural(b.inbox.length, 'Vorschlag', 'Vorschläge')} offen` : `${plural(b.contracts.length, 'Liefervertrag', 'Lieferverträge')} mit Spielerfirmen`}</span></button>`;
}

// ================================================================ Ereignisse
export function initFirmRoles({ run }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'firmRole') {
      const sel = a.closest('li')?.querySelector('select.rl-pick');
      const pid = sel?.value ?? '';
      const who = sel?.selectedOptions?.[0]?.textContent ?? '';
      if (!pid) { if (await ask({ title: `${a.dataset.label} zurück an den Vorstand?`, text: 'Die Entscheidungen des Bereichs liegen dann wieder beim Gründer.', ok: 'Zurücknehmen', cancel: 'Abbrechen' })) run('firmRole', { op: 'release', role: a.dataset.area }, `${a.dataset.label}: wieder beim Vorstand.`); return; }
      if (await ask({ title: `${who} für ${a.dataset.label} zuständig machen?`, text: 'Die Person bekommt die Entscheidungen des Bereichs mit Frist und darf dort entscheiden. Ihr als Vorstand könnt weiter eingreifen.', ok: 'Zuständig machen', cancel: 'Abbrechen' })) run('firmRole', { op: 'assign', role: a.dataset.area, pid }, `${a.dataset.label}: zuständig ist jetzt ${who}.`);
    } else if (act === 'firmRoleRelease') {
      if (await ask({ title: `${a.dataset.label} abgeben?`, text: 'Die Entscheidungen des Bereichs gehen zurück an den Vorstand.', ok: 'Abgeben', cancel: 'Abbrechen' })) run('firmRole', { op: 'release', role: a.dataset.area }, `${a.dataset.label} abgegeben.`);
    } else if (act === 'firmB2b') {
      const { op, id, name } = a.dataset;
      if (op === 'decline') run('firmScB2b', { op, id }, 'Vorschlag abgelehnt.');
      else if (op === 'accept') { if (await ask({ title: `Liefervertrag mit ${name} annehmen?`, text: 'Der Vertrag gilt ab sofort für die vereinbarte Laufzeit. Abgerechnet wird mit dem Quartalsbericht.', ok: 'Annehmen', cancel: 'Abbrechen' })) run('firmScB2b', { op, id }, 'Liefervertrag geschlossen.'); }
      else if (op === 'end') { if (await ask({ title: `Vertrag mit ${name} vorzeitig beenden?`, text: 'Die Ablöse (ein Quartal Aufschlag) geht an die Seite, die den Vorteil verliert; danach zwei Quartale Pause mit diesem Partner.', ok: 'Beenden', danger: true, cancel: 'Abbrechen' })) run('firmScB2b', { op, id }, 'Vertrag beendet.'); }
    }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    if (t.id !== 'firmB2bForm') return;
    e.preventDefault();
    const v = $('#fbbPick')?.value ?? '';
    const label = $('#fbbPick')?.selectedOptions?.[0]?.textContent ?? '';
    const share = Number($('#fbbShare')?.value ?? 0.1), price = Number($('#fbbPrice')?.value ?? 0), quarters = Number($('#fbbQ')?.value ?? 4);
    if (!v) return;
    const [to, role, input] = v.split('|');
    if (await ask({ title: 'Liefervertrag vorschlagen?', text: `${label}: ${pc(share)} des Bedarfs, ${int(quarters)} Quartale, Aufschlag ${price ? pctS(price) : '±0 %'}. Die andere Firma muss zustimmen.`, ok: 'Vorschlagen', cancel: 'Abbrechen' })) run('firmScB2b', { op: 'propose', to, role, in: input, share, price, quarters }, 'Vorschlag gesendet.');
  });
}
