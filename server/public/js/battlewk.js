// Battles: Battle-Uhr (pausiert, wenn nicht gehandelt werden kann), Hinweis bei leerem Battle-Depot und die
// Wochenend-Modi ohne Handel – Montags-Tipp (Eröffnungskurse tippen) und Wochenend-Portfolio (Zielgewichte).
import { S, changed } from './state.js';
import { request } from './net.js';
import { toast } from './ui.js';
import { esc, $, int, num, chg, countdown, now, when } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';

const tag = (s) => `<span class="sym-tag">${logo(s, { size: 18 })}${esc(s)}</span>`;

/** Wertung einer Seite: Rendite bzw. beim Montags-Tipp die mittlere Abweichung (vor der Eröffnung: offen) */
export function retHtml(bt, side) {
  const v = side === 'a' ? bt.aReturn : bt.bReturn;
  if (bt.wkKind === 'tip') {
    const done = bt.status === 'done' || bt.wk?.done;
    return done ? `<span title="Mittlere Abweichung der Tipps vom Eröffnungskurs – weniger ist besser">Ø ${num(-(v ?? 0))} %<small class="block muted">Abweichung</small></span>` : '<span class="muted">Tipp läuft</span>';
  }
  if (bt.wkKind === 'pf' && bt.status === 'running' && !bt.wk?.locked) return '<span class="muted">Abgabe läuft</span>';
  return chg(v ?? 0);
}

/** Zeile zur Battle-Uhr: läuft (Ende, Restzeit), pausiert (bis wann), Wochenend-Modus (Abgabeschluss, Wertung) */
export function clockHtml(bt) {
  const cd = `<span class="cd" data-until="${bt.endsAt}">${countdown(bt.endsAt - now())}</span>`;
  if (bt.wkKind && bt.wk) return `Abgabeschluss <b>${when(bt.wk.lockAt)}</b> · Wertung ${bt.wkKind === 'tip' ? 'nach der Eröffnungsauktion' : ''} ${when(bt.wk.evalAt)}`;
  if (bt.paused) {
    return `<span class="bt-paused">${icon('hourglass', { size: 15 })} Battle-Uhr pausiert${bt.resumeAt ? ` bis ${when(bt.resumeAt)}` : ''}</span> · Restzeit <b>${countdown(bt.remainMs ?? 0)}</b> · Ende voraussichtlich ${when(bt.endsAt)}`;
  }
  const later = bt.clock === 'market' && Number.isFinite(bt.remainMs) && bt.endsAt - now() > bt.remainMs + 60_000;
  return `Endet ${later ? 'voraussichtlich ' : ''}${when(bt.endsAt)} · noch <b>${cd}</b>${later ? ` <span class="muted">(davon ${countdown(bt.remainMs)} Battle-Zeit, die Uhr ruht ohne Handel)</span>` : ''}${bt.clock === 'always' ? ' · Uhr läuft rund um die Uhr' : ''}`;
}

/** Leeres Battle-Depot: deutlicher Hinweis mit Knopf direkt zum Handel (Battle-Depot und Werteliste vorgewählt) */
export function emptyDepotHint(bp, bt = null) {
  if (!bp || bp.kind === 'main' || (bp.positions?.length ?? 0) > 0 || (bp.trades ?? 0) > 0 || (bp.orders?.length ?? 0) > 0) return '';
  const only = bp.rules?.symbols ? ` Erlaubt: ${esc(bp.rules.label ?? bp.rules.symbols.join(', '))}.` : '';
  const pause = bt?.paused ? ` Die Battle-Uhr ruht gerade${bt.resumeAt ? ` bis ${when(bt.resumeAt)}` : ''} – Orders für die Eröffnung kannst du schon jetzt aufgeben.` : '';
  return `<div class="banner-in bt-empty" role="note"><p><b>Du hast noch nichts gekauft – im Battle zählt nur dieses Depot.</b> Mit nur Bargeld bleibt es bei ±0,00 %.${only}${pause}</p>
    <button type="button" class="btn small" data-act="battleTicket">${icon('cart', { size: 16 })} Jetzt im Battle-Depot kaufen</button></div>`;
}

// ================================================================ Wochenend-Modi: Abgabe
/** Eingabe bzw. Anzeige der Abgabe (eigener Kasten, wird nur bei Änderungen neu gezeichnet – Eingaben bleiben) */
export function wkFormHtml(bt) {
  const w = bt?.wk;
  if (!w) return '';
  const meA = bt.aName === S.profile?.name;
  const oppName = meA ? bt.bName : bt.aName;
  const opp = w.locked ? (meA ? w.b : w.a) : null;
  const head = `<p class="small">${w.locked ? `${icon('lock', { size: 15 })} Abgabeschluss war ${when(w.lockAt)} – die Abgaben stehen fest.` : `Abgabe bis <b>${when(w.lockAt)}</b> (noch <span class="cd" data-until="${w.lockAt}">${countdown(w.lockAt - now())}</span>) – bis dahin jederzeit änderbar. ${w.oppDone ? `${esc(oppName)} hat schon abgegeben.` : `${esc(oppName)} hat noch nicht abgegeben.`}`}</p>`;
  if (w.kind === 'tip') {
    const mine = w.mine?.tip ?? {};
    const rows = w.tip.map((x) => {
      const my = mine[x.symbol];
      const dev = (t) => (x.open && t ? ` <small class="muted">(${num(Math.abs(t / x.open - 1) * 100)} %)</small>` : '');
      const input = w.locked ? (my ? `${num(my)}${dev(my)}` : '<span class="muted">kein Tipp</span>')
        : `<input type="number" name="${esc(x.symbol)}" step="0.01" min="${(x.ref * 0.5).toFixed(2)}" max="${(x.ref * 1.5).toFixed(2)}" inputmode="decimal" value="${my ?? ''}" placeholder="${num(x.ref)}" aria-label="Tipp Eröffnungskurs ${esc(x.symbol)}" data-k="wk-${esc(x.symbol)}">`;
      const oppTip = opp ? (opp.bot ? `${num(x.ref)}${dev(x.ref)}` : opp.tip?.[x.symbol] ? `${num(opp.tip[x.symbol])}${dev(opp.tip[x.symbol])}` : '<span class="muted">–</span>') : null;
      return `<tr><td>${tag(x.symbol)}<small class="block muted">${esc(x.name)}</small></td><td class="num">${num(x.ref)}</td><td class="num">${input}</td>${opp ? `<td class="num">${oppTip}</td>` : ''}${x.open ? `<td class="num"><b>${num(x.open)}</b></td>` : ''}</tr>`;
    }).join('');
    const hasOpen = w.tip.some((x) => x.open);
    return `<div class="card"><h2 class="card-h"><span class="ch-t">${icon('calendar')} Montags-Tipp: Eröffnungskurse</span></h2><div class="body">${head}
      <form id="wkForm" data-kind="tip"><div class="scroll-x"><table><thead><tr><th>Aktie</th><th class="num">Letzter Schluss</th><th class="num">Dein Tipp (€)</th>${opp ? `<th class="num">${esc(oppName)}</th>` : ''}${hasOpen ? '<th class="num">Eröffnung</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
      ${w.locked ? '' : '<div class="row-actions"><button type="submit" class="btn">Tipps speichern</button></div>'}</form>
      <p class="muted small">Gewertet wird die mittlere Abweichung deiner Tipps vom Eröffnungskurs nach der Eröffnungsauktion – weniger ist besser. Ein fehlender Tipp zählt mit ${int(w.miss)} % Abweichung.${bt.bot ? ' Der Index-Bot tippt „unverändert“ (letzter Schluss).' : ''}</p></div></div>`;
  }
  // Wochenend-Portfolio
  const mine = Object.entries(w.mine?.pf ?? {});
  const stocks = (S.tickers ?? []).filter((t) => (t.kind ?? 'stock') === 'stock' && !t.allDay);
  const rows = [];
  for (let i = 0; i < w.pfMax; i++) {
    const [sym, wt] = mine[i] ?? ['', ''];
    rows.push(`<tr><td><input name="sym${i}" list="wkSyms" value="${esc(sym)}" autocomplete="off" maxlength="8" placeholder="${i ? '' : 'z. B. NVLT'}" aria-label="Wert ${i + 1}" data-k="wks-${i}"></td><td><input name="w${i}" type="number" min="0" max="100" step="1" inputmode="numeric" value="${wt}" aria-label="Gewicht ${i + 1} in Prozent" data-k="wkw-${i}"></td></tr>`);
  }
  const pfList = (pf, lockPx) => Object.entries(pf ?? {}).map(([sym, wt]) => {
    const t = S.tickerMap?.get(sym);
    const r = lockPx?.[sym] && t?.last ? (t.last / lockPx[sym] - 1) * 100 : null;
    return `<li>${tag(sym)} ${int(wt)} %${r !== null ? ` <small>${chg(r)}</small>` : ''}</li>`;
  }).join('') || '<li class="muted">nur Bargeld</li>';
  const body = w.locked
    ? `<div class="grid2"><div><h3 class="h4">Dein Portfolio</h3><ul class="plain">${pfList(w.mine?.pf, w.lockPx)}</ul></div><div><h3 class="h4">${esc(oppName)}</h3><ul class="plain">${opp?.bot ? '<li>WIBO-10 (Index-Bot)</li>' : pfList(opp?.pf, w.lockPx)}</ul></div></div>`
    : `<form id="wkForm" data-kind="pf"><datalist id="wkSyms">${stocks.map((t) => `<option value="${esc(t.symbol)}">${esc(t.name)}</option>`).join('')}</datalist>
      <div class="scroll-x"><table class="wk-pf"><thead><tr><th>Aktie</th><th class="num">Gewicht (%)</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
      <p class="small" id="wkSum" aria-live="polite"></p>
      <div class="row-actions"><button type="submit" class="btn">Portfolio speichern</button></div></form>`;
  return `<div class="card"><h2 class="card-h"><span class="ch-t">${icon('briefcase')} Wochenend-Portfolio</span></h2><div class="body">${head}${body}
    <p class="muted small">Bis zu ${int(w.pfMax)} Aktien, ganze Prozent, zusammen höchstens 100 % – der Rest bleibt Bargeld (0 %). Gewertet wird die Entwicklung vom Abgabeschluss bis ${when(w.evalAt)}: Nachrichten vom Wochenende wirken erst am Handelstag auf die Kurse.${bt.bot ? ' Der Index-Bot hält den WIBO-10.' : ''}</p></div></div>`;
}

/** Summe der Gewichte anzeigen (beim Tippen) */
function pfSum(form) {
  let sum = 0;
  for (let i = 0; i < 16; i++) { const v = Number(form.elements[`w${i}`]?.value); if (v > 0) sum += Math.round(v); }
  const el = $('#wkSum');
  if (el) el.innerHTML = `Zusammen ${int(sum)} %${sum > 100 ? ' – <span class="down">höchstens 100 %</span>' : sum < 100 ? ` · ${int(100 - sum)} % bleiben Bargeld` : ''}`;
}

export function initBattleWk() {
  document.addEventListener('input', (e) => { const f = e.target.closest?.('#wkForm[data-kind="pf"]'); if (f) pfSum(f); });
  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'wkForm') return;
    e.preventDefault();
    const f = e.target;
    const data = {};
    if (f.dataset.kind === 'tip') {
      const tip = {};
      for (const el of f.querySelectorAll('input[type="number"]')) if (el.value !== '') tip[el.name] = Number(el.value);
      data.tip = tip;
    } else {
      const pf = {};
      for (let i = 0; i < 16; i++) {
        const sym = String(f.elements[`sym${i}`]?.value ?? '').trim().toUpperCase();
        const w = Number(f.elements[`w${i}`]?.value);
        if (sym && w > 0) pf[sym] = (pf[sym] ?? 0) + Math.round(w);
      }
      data.pf = pf;
    }
    try {
      const r = await request('wkEntry', data);
      if (r.battles) { S.battles = r.battles; if (r.battles.active) S.battle = r.battles.active; changed('battles'); }
      toast(f.dataset.kind === 'tip' ? 'Tipps gespeichert – bis zum Abgabeschluss kannst du sie noch ändern.' : 'Portfolio gespeichert – bis zum Abgabeschluss kannst du es noch ändern.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });
}
