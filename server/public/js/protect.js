// „Absichern“ im Depot: Stop-Loss (oder Trailing-Stop) für eine bestehende Position mit einem Klick – über die
// vorhandene Order-Schnittstelle, für die ganze Stückzahl. Besteht schon ein Stop, wird er ersetzt („Stop ändern“):
// erst der neue gesetzt, dann der alte gestrichen – so ist die Position nie ungeschützt. Rechnung: stopcalc.js.
import { S } from './state.js';
import { request } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, int, num, eur, store } from './util.js';
import { logo } from './logos.js';
import { PROTECT_PCTS, protectPlan, protectOrder, findStop, stopsOf, stopDistance } from './stopcalc.js';

const ACC_LABEL = { main: 'Hauptdepot', battle: 'Battle-Depot', fund: 'Clan-Fonds' };
const bookOf = (acc) => (acc === 'battle' ? S.battlePortfolio : acc === 'fund' ? S.fundPortfolio : S.portfolio);
const TYPE = { stop: 'Stop-Loss', stoplimit: 'Stop-Limit', trailing: 'Trailing-Stop' };

/** Knopf „Absichern“ bzw. „Stop ändern“ für eine Position (Zeile/Karte im Depot) */
export function protectBtnHtml(x, p, acc) {
  const st = findStop(p?.cond, x.symbol, x.qty);
  const lbl = st ? 'Stop ändern' : 'Absichern';
  const aria = st ? `Stop für ${x.symbol} ändern (aktuell ${TYPE[st.order.type] ?? 'Stop'} bei ${num(st.order.trigger)} Euro)` : `Position ${x.symbol} mit Stop absichern`;
  return `<button type="button" class="btn ghost small pr-btn${st ? ' has-stop' : ''}" data-act="posProtect" data-sym="${esc(x.symbol)}" data-acc="${esc(acc)}" aria-label="${esc(aria)}" title="${esc(aria)}">${lbl}</button>`;
}

/** kleines Schild „Stop 12,34“ an der Position (zeigt, dass schon abgesichert ist) */
export function stopChipHtml(x, p) {
  const st = findStop(p?.cond, x.symbol, x.qty);
  if (!st) return '';
  const d = stopDistance(st.order.trigger, x.last);
  return ` <span class="badge-s pr-chip" title="${esc(`${TYPE[st.order.type] ?? 'Stop'} bei ${num(st.order.trigger)} €${d !== null ? `, ${num(d, 1)} % vom Kurs` : ''}`)}">Stop ${num(st.order.trigger)}</span>`;
}

function bodyHtml(x, acc, st, pct, trailing) {
  const plan = protectPlan({ qty: x.qty, avgCost: x.avgCost, last: x.last, pct, trailing, fees: S.info?.fees ?? { taker: 0.0005, fixed: 0.9 } });
  if (!plan) return { html: '<p class="warn">Für diese Position lässt sich gerade kein Stop berechnen (kein Kurs).</p>', plan: null };
  const short = plan.short;
  const res = Number.isFinite(plan.pnl)
    ? `${plan.pnl >= 0 ? `<b class="num up">+${eur(plan.pnl)}</b> gesichert` : `<b class="num down">−${eur(-plan.pnl)}</b> Verlust`} <span class="muted">(${plan.pnlPct >= 0 ? '+' : '−'}${num(Math.abs(plan.pnlPct), 1)} % ab Einstand ${num(x.avgCost)} €, inkl. Gebühr)</span>`
    : '–';
  const rows = [
    ['Auslösekurs', `<b class="num">${num(plan.trigger)} €</b> <span class="muted">(${pct} % ${short ? 'über' : 'unter'} dem Kurs von ${num(x.last)} €)</span>`],
    ['Dann', `${short ? 'Kauf (Eindecken)' : 'Verkauf'} von <b class="num">${int(plan.qty)} St.</b> bestens`],
    ['Ergebnis', res],
  ];
  if (trailing) rows.push(['Nachziehen', `Der Auslöser folgt dem Kurs im Abstand von ${pct} %, sobald er ${short ? 'fällt' : 'steigt'} – zurück geht er nie.`]);
  const old = st ? `<div class="banner-in pr-old"><span><b>Schon abgesichert:</b> ${esc(TYPE[st.order.type] ?? 'Stop')} bei <b class="num">${num(st.order.trigger)} €</b>${st.count > 1 ? ` (und ${st.count - 1} weitere)` : ''}. „Stop ändern“ setzt den neuen und streicht danach diesen.${st.oco ? ' <span class="warn">Der verknüpfte Take-Profit (OCO) wird dabei mit gestrichen.</span>' : ''}</span></div>` : '';
  return { plan, html: `${old}<div class="klartext pr-klar"><span class="klar-h">Klartext</span><dl class="klar-rows">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>` };
}

/** Dialog öffnen: Abstand wählen, optional Trailing, Klartext prüfen, bestätigen */
export function openProtect(symbol, acc = 'main') {
  const p = bookOf(acc);
  const x = p?.positions?.find((y) => y.symbol === symbol);
  if (!x) { toast('Diese Position gibt es nicht mehr.', 'err'); return; }
  let pct = PROTECT_PCTS.includes(store.get('trdProtectPct')) ? store.get('trdProtectPct') : 10;
  let trailing = store.get('trdProtectTrail') === true;
  let st = findStop(p.cond, symbol, x.qty);
  const t = S.tickerMap?.get(symbol);
  const { el, close } = openModal(`<h2>${logo(symbol, { size: 26 })} ${esc(symbol)} ${st ? 'Stop ändern' : 'absichern'}</h2>
    <p class="small">${x.short ? 'Short-Position' : 'Position'}: <b class="num">${int(Math.abs(x.qty))} St.</b> · Einstand <span class="num">${num(x.avgCost)} €</span> · Kurs <span class="num">${num(x.last)} €</span>${acc !== 'main' ? ` · ${ACC_LABEL[acc]}` : ''}</p>
    <div class="pr-pick"><span class="pr-lbl" id="prPctLbl">Abstand zum Kurs</span>
      <div class="seg w-auto" role="group" aria-labelledby="prPctLbl">${PROTECT_PCTS.map((n) => `<button type="button" data-prpct="${n}" aria-pressed="${n === pct}">${n} %</button>`).join('')}</div></div>
    <label class="check pr-trail"><input type="checkbox" id="prTrail"${trailing ? ' checked' : ''}><span>Als Trailing-Stop – zieht automatisch nach, wenn der Kurs ${x.short ? 'fällt' : 'steigt'}</span></label>
    <div class="pr-body" aria-live="polite"></div>
    <p class="muted small">Der Stop wird im fortlaufenden Handel überwacht und dann bestens ausgeführt. Bei Kurslücken (z. B. über Nacht) kann der Preis schlechter sein als der Auslösekurs.${t && t.status !== 'continuous' ? ' Gerade läuft kein fortlaufender Handel – der Stop wird vorgemerkt.' : ''}</p>
    <div class="dlg-actions">${st ? `<button type="button" class="btn ghost danger pr-del" data-pr="del">${st.count > 1 ? `Alle ${st.count} Stops löschen` : 'Stop löschen'}</button>` : ''}<button type="button" class="btn ghost" data-pr="no">Abbrechen</button><button type="button" class="btn ${x.short ? 'buy' : 'sell'}" data-pr="ok">${st ? 'Stop ändern' : 'Stop setzen'}</button></div>`,
  { cls: 'pr-modal' });
  let plan = null;
  const draw = () => {
    const cur = bookOf(acc)?.positions?.find((y) => y.symbol === symbol) ?? x;
    const b = bodyHtml(cur, acc, st, pct, trailing);
    plan = b.plan;
    el.querySelector('.pr-body').innerHTML = b.html;
    for (const btn of el.querySelectorAll('[data-prpct]')) btn.setAttribute('aria-pressed', String(Number(btn.dataset.prpct) === pct));
    el.querySelector('[data-pr="ok"]').disabled = !plan;
  };
  draw();
  el.addEventListener('click', async (e) => {
    const pb = e.target.closest('[data-prpct]');
    if (pb) { pct = Number(pb.dataset.prpct); store.set('trdProtectPct', pct); draw(); return; }
    const a = e.target.closest('[data-pr]');
    if (!a) return;
    if (a.dataset.pr === 'no') { close(false); return; }
    if (a.dataset.pr === 'del') {
      // zweistufig: erst nachfragen (im Dialog), dann alle Stops dieser Position streichen
      if (!a.dataset.sure) { a.dataset.sure = '1'; a.textContent = 'Wirklich löschen? Position ist dann ungeschützt'; return; }
      a.disabled = true;
      const cur = bookOf(acc)?.positions?.find((y) => y.symbol === symbol) ?? x;
      const list = stopsOf(bookOf(acc)?.cond, symbol, cur.qty);
      let ok = 0; const errs = [];
      for (const o of list) { try { await request('cancel', { orderId: o.id }); ok++; } catch (err) { errs.push(err.message); } }
      if (errs.length) toast(`${ok} von ${list.length} Stops gelöscht: ${errs[0]}`, 'warn');
      else toast(`${ok > 1 ? `${ok} Stops` : 'Stop'} für ${symbol} gelöscht – die Position ist jetzt ohne Absicherung.`, 'ok', { title: 'Stop gelöscht' });
      close(true);
      return;
    }
    if (!plan) return;
    a.disabled = true;
    const oldId = st?.order.id ?? null;
    try {
      await request('order', protectOrder(plan, symbol, acc));
      if (oldId !== null) {
        try { await request('cancel', { orderId: oldId }); } catch (err) { toast(`Neuer Stop gesetzt, der alte ließ sich nicht streichen: ${err.message}`, 'warn'); }
      }
      close(true);
      toast(`${plan.type === 'trailing' ? 'Trailing-Stop' : 'Stop-Loss'} für ${int(plan.qty)} × ${symbol} ${plan.type === 'trailing' ? `mit ${pct} % Abstand (Start ${num(plan.trigger)} €)` : `bei ${num(plan.trigger)} €`} ${oldId !== null ? 'geändert' : 'gesetzt'}.`, 'ok', { title: oldId !== null ? 'Stop geändert' : 'Position abgesichert' });
    } catch (err) { toast(err.message, 'err', { title: 'Stop nicht gesetzt' }); a.disabled = false; }
  });
  el.querySelector('#prTrail').addEventListener('change', (e) => { trailing = e.target.checked; store.set('trdProtectTrail', trailing); draw(); });
  // neue Kurse: Klartext nachziehen, solange der Dialog offen ist (nur Text, kein Neuaufbau der Knöpfe)
  const timer = setInterval(() => { if (!el.isConnected) { clearInterval(timer); return; } st = findStop(bookOf(acc)?.cond, symbol, x.qty); draw(); }, 2000);
}

let inited = false;
export function initProtect() {
  if (inited) return;
  inited = true;
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="posProtect"]');
    if (a) openProtect(a.dataset.sym, a.dataset.acc || 'main');
  });
}
