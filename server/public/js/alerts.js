// Kursalarme verwalten: neu setzen, Kurs und Notiz ändern, löschen – in einem Dialog.
// Geöffnet von der Seite eines Werts („Kursalarm“, nur Alarme dieses Werts) und aus „Dein Plan“ (alle Alarme).
import { emptyArt } from './art.js';
import { S } from './state.js';
import { request } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, num } from './util.js';
import { logo } from './logos.js';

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

function rowHtml(a) {
  const t = tk(a.symbol);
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
  return `<form class="al-new" novalidate>
    <h3 class="h4">Neuer Alarm für ${esc(sym)}</h3>
    <p class="muted small">Aktuell ${t ? `${num(t.last)} €` : '–'}. Liegt der Alarmkurs darüber, meldet er sich beim Steigen, sonst beim Fallen – auch im Abend- und Wochenendhandel.</p>
    <div class="al-edit">
      <div class="field"><label for="alNewP">Alarmkurs (€)</label><input id="alNewP" inputmode="decimal" value="${esc(fmtIn(sug))}" autocomplete="off"></div>
      <div class="field al-note-f"><label for="alNewN">Notiz (optional)</label><input id="alNewN" maxlength="${MAX_NOTE}" placeholder="z. B. Gewinne mitnehmen" autocomplete="off"></div>
    </div>
    <div class="al-quick">${[-10, -5, -2, 2, 5, 10].map((p) => `<button type="button" class="btn ghost small" data-alq="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)} %</button>`).join('')}</div>
    <p class="muted small al-new-dist" aria-live="polite"></p>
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
  el.addEventListener('input', (e) => {
    const row = e.target.closest('.al-row');
    if (row) {
      const a = all().find((x) => x.id === row.dataset.id);
      if (!a) return;
      const p = parse(row.querySelector('.al-price').value), n = row.querySelector('.al-note').value.trim();
      row.querySelector('[data-al="save"]').disabled = !((p > 0 && Math.abs(p - a.price) >= 0.005) || n !== (a.note ?? ''));
      row.querySelector('.al-dist').textContent = distance(p, tk(a.symbol)?.last);
      return;
    }
    if (e.target.id === 'alNewP') el.querySelector('.al-new-dist').textContent = distance(parse(e.target.value), tk(symbol)?.last);
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    const row = e.target.closest('.al-row');
    if (row) { e.preventDefault(); row.querySelector('[data-al="save"]')?.click(); }
  });

  el.addEventListener('click', async (e) => {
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
