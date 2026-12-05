// Kursalarme verwalten: neu setzen, Kurs und Notiz ändern, löschen – in einem Dialog.
// Geöffnet von der Seite eines Werts („Kursalarm“, nur Alarme dieses Werts) und aus „Dein Plan“ (alle Alarme).
import { emptyArt } from './art.js';
import { S } from './state.js';
import { request } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, num } from './util.js';
import { logo } from './logos.js';
import { isPctAlert, alertLabel, fmtPct, PCT_MIN, PCT_MAX } from './pctalertcore.js';

const MAX_NOTE = 120;
const tk = (sym) => S.tickerMap?.get(sym) ?? null;
const parse = (v) => Number(String(v ?? '').trim().replace(/\./g, (m, i, all) => (all.includes(',') ? '' : m)).replace(',', '.'));
const fmtIn = (x) => (Number.isFinite(x) ? x.toFixed(2).replace('.', ',') : '');

/** Abstand zum aktuellen Kurs als Klartext */
function distance(price, last) {
  if (!(price > 0) || !(last > 0)) return '';
  const d = (price / last - 1) * 100;
  if (Math.abs(d) < 0.1) return 'liegt praktisch beim Kurs';
  return `meldet sich, wenn der Kurs noch ${num(Math.abs(d), 1)} % ${d > 0 ? 'steigt' : 'fällt'} (jetzt ${num(last)} €)`;
}

/** eigene Position im Hauptdepot (für Alarme „seit Kauf“) */
const posOf = (sym) => S.portfolio?.positions?.find((x) => x.symbol === sym) ?? null;
const DIR_OPTS = [['both', 'steigt oder fällt'], ['above', 'steigt'], ['below', 'fällt']];

/** Klartext zu einem Prozent-Alarm: wo er sich meldet */
function pctInfo(mode, pct, dir, sym) {
  if (!(pct >= PCT_MIN && pct <= PCT_MAX)) return `Bitte ${fmtPct(PCT_MIN)} bis ${fmtPct(PCT_MAX)} % angeben.`;
  const t = tk(sym);
  if (mode === 'day') {
    const mv = t?.last && t.prevClose ? (t.last / t.prevClose - 1) * 100 : null;
    return `Meldet sich, sobald ${sym} an einem Handelstag mehr als ${fmtPct(pct)} % gegenüber dem Vortagesschluss steigt oder fällt – höchstens einmal je Tag, der Alarm bleibt bestehen.${mv !== null ? ` Heute bisher ${mv >= 0 ? '+' : '−'}${num(Math.abs(mv), 1)} %.` : ''}`;
  }
  const pos = posOf(sym);
  if (!pos) return 'Dafür brauchst du eine Position in diesem Wert (Hauptdepot).';
  const up = pos.avgCost * (1 + pct / 100), dn = pos.avgCost * (1 - pct / 100);
  const where = dir === 'above' ? `bei ${num(up)} €` : dir === 'below' ? `bei ${num(dn)} €` : `bei ${num(up)} € oder ${num(dn)} €`;
  return `Dein Einstand: ${num(pos.avgCost)} € → meldet sich ${where} (jetzt ${num(t?.last)} €). Einmalig, danach wird der Alarm gelöscht.`;
}

function rowHtml(a) {
  const t = tk(a.symbol);
  if (isPctAlert(a)) {
    return `<li class="al-row al-pct" data-id="${esc(a.id)}">
    <div class="al-head">${logo(a.symbol, { size: 18 })}<b>${esc(a.symbol)}</b><span class="al-dir ${a.mode === 'day' ? '' : a.dir === 'above' ? 'up' : a.dir === 'below' ? 'down' : ''}">${esc(alertLabel(a))}</span>
      <span class="muted small al-dist">${a.mode === 'day' && a.firedDay === S.market?.day ? 'heute schon gemeldet' : a.mode === 'cost' && !posOf(a.symbol) ? 'wartet – keine Position' : ''}</span></div>
    <div class="al-edit">
      <div class="field"><label for="alp-${esc(a.id)}">Prozent</label><input id="alp-${esc(a.id)}" class="al-pctv" inputmode="decimal" value="${esc(fmtPct(a.pct))}" autocomplete="off"></div>
      ${a.mode === 'cost' ? `<div class="field"><label for="ald-${esc(a.id)}">Richtung</label><select id="ald-${esc(a.id)}" class="al-dirv">${DIR_OPTS.map(([k, l]) => `<option value="${k}"${a.dir === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      <div class="field al-note-f"><label for="aln-${esc(a.id)}">Notiz (optional)</label><input id="aln-${esc(a.id)}" class="al-note" maxlength="${MAX_NOTE}" value="${esc(a.note ?? '')}" autocomplete="off"></div>
    </div>
    <div class="al-btns"><button type="button" class="btn small" data-al="save" disabled>Speichern</button><button type="button" class="btn ghost small" data-al="del">Löschen</button></div>
  </li>`;
  }
  return `<li class="al-row" data-id="${esc(a.id)}">
    <div class="al-head">${logo(a.symbol, { size: 18 })}<b>${esc(a.symbol)}</b><span class="al-dir ${a.dir === 'above' ? 'up' : 'down'}">${a.dir === 'above' ? '≥ steigt auf' : '≤ fällt auf'}</span>
      <span class="muted small al-dist">${esc(distance(a.price, t?.last))}</span></div>
    <div class="al-edit">
      <div class="field"><label for="alp-${esc(a.id)}">Alarmkurs (€)</label><input id="alp-${esc(a.id)}" class="al-price" inputmode="decimal" value="${esc(fmtIn(a.price))}" autocomplete="off"></div>
      <div class="field al-note-f"><label for="aln-${esc(a.id)}">Notiz (optional)</label><input id="aln-${esc(a.id)}" class="al-note" maxlength="${MAX_NOTE}" value="${esc(a.note ?? '')}" placeholder="z. B. Nachkaufen, Stop nachziehen" autocomplete="off"></div>
    </div>
    <div class="al-btns"><button type="button" class="btn small" data-al="save" disabled>Speichern</button><button type="button" class="btn ghost small" data-al="del">Löschen</button></div>
  </li>`;
}

function newHtml(sym) {
  const t = tk(sym);
  const sug = t?.last ? Math.round(t.last * 1.05 * 100) / 100 : '';
  const pos = posOf(sym);
  return `<form class="al-new" novalidate>
    <h3 class="h4">Neuer Alarm für ${esc(sym)}</h3>
    <div class="seg w-auto al-mode" role="group" aria-label="Art des Alarms">
      <button type="button" data-almode="price" aria-pressed="true">Kurs in €</button><button type="button" data-almode="cost" aria-pressed="false"${pos ? '' : ' disabled title="Nur mit einer Position in diesem Wert"'}>Seit Kauf in %</button><button type="button" data-almode="day" aria-pressed="false">Tagesbewegung</button></div>
    <div class="al-pane-pct" hidden>
      <div class="al-edit">
        <div class="field"><label for="alNewPct">Bewegung (%)</label><input id="alNewPct" inputmode="decimal" value="5" autocomplete="off" aria-describedby="alPctInfo"></div>
        <div class="field al-dir-f"><label for="alNewDir">Richtung</label><select id="alNewDir">${DIR_OPTS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      </div>
      <div class="al-quick">${[2, 3, 5, 10, 20].map((p) => `<button type="button" class="btn ghost small" data-alpq="${p}">${p} %</button>`).join('')}</div>
      <p class="muted small al-pct-info" id="alPctInfo" aria-live="polite"></p>
    </div>
    <div class="al-pane-price">
    <p class="muted small">Aktuell ${t ? `${num(t.last)} €` : '–'}. Liegt der Alarmkurs darüber, meldet er sich beim Steigen, sonst beim Fallen – auch im Abend- und Wochenendhandel.</p>
    <div class="al-edit">
      <div class="field"><label for="alNewP">Alarmkurs (€)</label><input id="alNewP" inputmode="decimal" value="${esc(fmtIn(sug))}" autocomplete="off"></div>
    </div>
    <div class="al-quick">${[-10, -5, -2, 2, 5, 10].map((p) => `<button type="button" class="btn ghost small" data-alq="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)} %</button>`).join('')}</div>
    <p class="muted small al-new-dist" aria-live="polite"></p>
    </div>
    <div class="field al-note-f"><label for="alNewN">Notiz (optional)</label><input id="alNewN" maxlength="${MAX_NOTE}" placeholder="z. B. Gewinne mitnehmen" autocomplete="off"></div>
    <div class="al-btns"><button type="submit" class="btn">Alarm setzen</button></div>
  </form>`;
}

/**
 * Dialog „Kursalarme“ öffnen.
 * @param {{symbol?: string|null, onChange?: Function}} [o] mit symbol: nur dessen Alarme + „Neuer Alarm“
 */
export function openAlerts({ symbol = null, onChange } = {}) {
  const all = () => (S.portfolio?.alerts ?? []).filter((a) => !symbol || a.symbol === symbol);
  const { el } = openModal(`<h2>Kursalarme${symbol ? ` ${esc(symbol)}` : ''}</h2>
    ${symbol ? newHtml(symbol) : ''}
    <h3 class="h4 al-list-h"></h3><ul class="plain al-list"></ul>
    <p class="muted small">Ein Alarm handelt nicht – er meldet sich nur (im Spiel, per Benachrichtigung und, falls verbunden, bei Taby). Ausgelöste Alarme verschwinden aus der Liste. Höchstens 20 Alarme.</p>`,
  { label: 'Kursalarme', cls: 'al-modal' });

  const changedOut = (alerts) => {
    if (S.portfolio && alerts) S.portfolio.alerts = alerts;
    document.dispatchEvent(new CustomEvent('wibo:alerts'));
    onChange?.();
  };
  const renderList = () => {
    const list = all();
    el.querySelector('.al-list-h').textContent = list.length ? (symbol ? 'Aktive Alarme' : `Aktive Alarme (${list.length})`) : '';
    el.querySelector('.al-list').innerHTML = list.length ? list.map(rowHtml).join('') : `<li>${emptyArt('bell', symbol ? 'Noch kein Alarm für diesen Wert. Lege oben einen an – du wirst benachrichtigt, sobald der Kurs die Marke erreicht.' : 'Keine Kursalarme – lege sie über „Kursalarm“ auf der Seite eines Werts an.', { size: 'sm' })}</li>`;
  };
  renderList();

  // Änderungen erkennen → „Speichern“ freigeben, Abstand live zeigen
  let mode = 'price';
  const newForm = el.querySelector('.al-new');
  const syncPct = () => {
    if (!newForm || mode === 'price') return;
    newForm.querySelector('.al-pct-info').textContent = pctInfo(mode, parse(newForm.querySelector('#alNewPct').value), newForm.querySelector('#alNewDir').value, symbol);
  };
  const setMode = (m) => {
    mode = m;
    for (const b of newForm.querySelectorAll('[data-almode]')) b.setAttribute('aria-pressed', String(b.dataset.almode === m));
    newForm.querySelector('.al-pane-price').hidden = m !== 'price';
    newForm.querySelector('.al-pane-pct').hidden = m === 'price';
    newForm.querySelector('.al-dir-f').hidden = m !== 'cost';
    syncPct();
  };
  const rowDirty = (row, a) => {
    const n = row.querySelector('.al-note').value.trim();
    if (isPctAlert(a)) {
      const p = parse(row.querySelector('.al-pctv').value), d = row.querySelector('.al-dirv')?.value ?? a.dir;
      return (p >= PCT_MIN && p <= PCT_MAX && Math.abs(p - a.pct) >= 0.005) || (a.mode === 'cost' && d !== a.dir) || n !== (a.note ?? '');
    }
    const p = parse(row.querySelector('.al-price').value);
    return (p > 0 && Math.abs(p - a.price) >= 0.005) || n !== (a.note ?? '');
  };
  el.addEventListener('change', (e) => {
    const row = e.target.closest('.al-row');
    if (row) { const a = all().find((x) => x.id === row.dataset.id); if (a) row.querySelector('[data-al="save"]').disabled = !rowDirty(row, a); return; }
    if (e.target.id === 'alNewDir') syncPct();
  });
  el.addEventListener('input', (e) => {
    const row = e.target.closest('.al-row');
    if (row) {
      const a = all().find((x) => x.id === row.dataset.id);
      if (!a) return;
      if (isPctAlert(a)) { row.querySelector('[data-al="save"]').disabled = !rowDirty(row, a); return; }
      const p = parse(row.querySelector('.al-price').value), n = row.querySelector('.al-note').value.trim();
      row.querySelector('[data-al="save"]').disabled = !((p > 0 && Math.abs(p - a.price) >= 0.005) || n !== (a.note ?? ''));
      row.querySelector('.al-dist').textContent = distance(p, tk(a.symbol)?.last);
      return;
    }
    if (e.target.id === 'alNewP') el.querySelector('.al-new-dist').textContent = distance(parse(e.target.value), tk(symbol)?.last);
    if (e.target.id === 'alNewPct') syncPct();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    const row = e.target.closest('.al-row');
    if (row) { e.preventDefault(); row.querySelector('[data-al="save"]')?.click(); }
  });

  el.addEventListener('click', async (e) => {
    const mb = e.target.closest('[data-almode]');
    if (mb) { setMode(mb.dataset.almode); return; }
    const pq = e.target.closest('[data-alpq]');
    if (pq) { newForm.querySelector('#alNewPct').value = pq.dataset.alpq; syncPct(); return; }
    const q = e.target.closest('[data-alq]');
    if (q) {
      const last = tk(symbol)?.last;
      if (last) { const inp = el.querySelector('#alNewP'); inp.value = fmtIn(Math.round(last * (1 + Number(q.dataset.alq) / 100) * 100) / 100); inp.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    const b = e.target.closest('[data-al]');
    if (!b) return;
    const row = b.closest('.al-row');
    const a = all().find((x) => x.id === row?.dataset.id);
    if (!a) { renderList(); return; }
    b.disabled = true;
    try {
      if (b.dataset.al === 'del') {
        const r = await request('alertDel', { id: a.id });
        toast(`Kursalarm ${a.symbol} gelöscht.`, 'ok');
        changedOut(r.alerts);
      } else if (isPctAlert(a)) {
        const p = parse(row.querySelector('.al-pctv').value), n = row.querySelector('.al-note').value.trim();
        const r = await request('alertEdit', { id: a.id, pct: Math.abs(p - a.pct) >= 0.005 ? p : undefined, dir: row.querySelector('.al-dirv')?.value, note: n });
        const x = (r.alerts ?? []).find((y) => y.id === a.id);
        toast(`Kursalarm ${a.symbol} geändert${x ? `: ${alertLabel(x)}` : ''}.`, 'ok');
        changedOut(r.alerts);
      } else {
        const p = parse(row.querySelector('.al-price').value), n = row.querySelector('.al-note').value.trim();
        const r = await request('alertEdit', { id: a.id, price: Math.abs(p - a.price) >= 0.005 ? p : undefined, note: n });
        const x = (r.alerts ?? []).find((y) => y.id === a.id);
        toast(`Kursalarm ${a.symbol} geändert${x ? `: ${x.dir === 'above' ? '≥' : '≤'} ${num(x.price)} €` : ''}.`, 'ok');
        changedOut(r.alerts);
      }
      renderList();
    } catch (err) { toast(err.message, 'err'); b.disabled = false; }
  });

  el.querySelector('.al-new')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget, btn = f.querySelector('[type="submit"]');
    const price = parse(f.querySelector('#alNewP').value), note = f.querySelector('#alNewN').value.trim();
    btn.disabled = true;
    try {
      if (mode !== 'price') {
        const r = await request('alertAdd', { symbol, mode, pct: parse(f.querySelector('#alNewPct').value), dir: f.querySelector('#alNewDir').value, note });
        const a = (r.alerts ?? []).at(-1);
        toast(`Kursalarm ${symbol}: ${a ? alertLabel(a) : 'gesetzt'}.`, 'ok');
        changedOut(r.alerts);
        f.querySelector('#alNewN').value = '';
        renderList();
        btn.disabled = false;
        return;
      }
      const r = await request('alertAdd', { symbol, price, note });
      const a = (r.alerts ?? []).find((x) => x.symbol === symbol && Math.abs(x.price - price) < 0.005);
      toast(`Kursalarm ${symbol} ${a ? `${a.dir === 'above' ? '≥' : '≤'} ` : 'bei '}${num(a?.price ?? price)} € gesetzt.`, 'ok');
      changedOut(r.alerts);
      f.querySelector('#alNewN').value = '';
      renderList();
    } catch (err) { toast(err.message, 'err'); }
    btn.disabled = false;
  });
}
