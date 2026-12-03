// „Nächster Schritt“: schmale Leiste unter der Kopfzeile, die neuen Spielern genau eine sinnvolle nächste Aktion
// vorschlägt (erste Order, Abstimmung, Stop-Loss, Battle, Ranglisten-Wertung). Jeder Vorschlag lässt sich ausblenden.
import { S, sub, loggedIn } from './state.js';
import { esc, int, store, patch } from './util.js';

const HIDDEN_KEY = 'nextHidden';
const VIEWS = new Set(['markt', 'handeln', 'depot', 'mehr', 'termine']);
let el = null;

/** Vorschläge in Reihenfolge der Wichtigkeit; der erste nicht ausgeblendete wird gezeigt */
function steps() {
  const p = S.portfolio, m = S.market;
  if (!p || !m) return [];
  const out = [];
  const auction = m.phase !== 'continuous';
  const trades = p.trades ?? 0;
  const openOrders = (p.orders?.length ?? 0) + (p.cond?.length ?? 0);
  const minTrades = S.leaderboard?.minTrades ?? 5;
  if (!trades && !openOrders && !p.positions?.length) {
    out.push({ id: 'firstTrade', view: 'handeln', btn: 'Zum Orderticket',
      text: `<b>Dein erster Schritt:</b> Kaufe ein paar Aktien, z. B. 10 Stück eines Werts aus dem Markt.${auction ? ' Gerade ist keine fortlaufende Börse – deine Order wird für die nächste Auktion gesammelt.' : ''}` });
  }
  const pa = S.parliament;
  if (pa?.id && pa.bill && (pa.myVote === undefined || pa.myVote === null)) {
    out.push({ id: `vote-${pa.id}`, view: 'parlament', btn: 'Abstimmen',
      text: `<b>Im Parlament wird abgestimmt:</b> „${esc(pa.bill.title)}“ – deine Stimme kann Kurse bewegen und bringt XP.` });
  }
  if (p.positions?.some((x) => x.qty > 0) && !p.cond?.length) {
    out.push({ id: 'stop', view: 'depot', btn: 'Zum Depot',
      text: '<b>Absichern:</b> Lege für eine Position einen Stop-Loss an („Handeln“ → Ordertyp Stop-Loss) – das ist auch eine Tagesaufgabe.' });
  }
  if (trades > 0 && trades < minTrades) {
    out.push({ id: `rank-${Math.min(trades, minTrades)}`, view: 'handeln', btn: 'Weiter handeln',
      text: `<b>Noch ${int(minTrades - trades)} Trade${minTrades - trades === 1 ? '' : 's'}</b> bis zur Wertung in der Rangliste (mind. ${int(minTrades)}).` });
  }
  const b = S.battles;
  if (b && !b.active && !S.battle && !b.history?.length && trades > 0) {
    out.push({ id: 'battle', view: 'battles', btn: 'Zu den Battles',
      text: '<b>Lust auf ein Duell?</b> Ein Schnell-Battle gegen den Index-Bot dauert nur ein paar Minuten.' });
  }
  return out;
}

function render() {
  if (!el) return;
  const hidden = new Set(store.get(HIDDEN_KEY, []));
  const st = loggedIn() && !S.profile?.novice && VIEWS.has(S.view) ? steps().find((x) => !hidden.has(x.id)) : null;
  el.hidden = !st;
  if (!st) { patch(el, ''); return; }
  patch(el, `<span class="ns-ic" aria-hidden="true">👉</span><span class="ns-txt">${st.text}</span>
    <span class="ns-acts"><button type="button" class="btn small" data-act="view" data-view="${esc(st.view)}">${esc(st.btn)}</button><button type="button" class="linkish" data-act="nextHide" data-id="${esc(st.id)}">Ausblenden</button></span>`);
}

export function initNextStep() {
  el = document.getElementById('nextStep');
  if (!el) return;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="nextHide"]');
    if (!b) return;
    const list = store.get(HIDDEN_KEY, []);
    list.push(b.dataset.id);
    store.set(HIDDEN_KEY, list.slice(-50));
    render();
  });
  sub('portfolio parliament battles profile leaderboard view', render);
  let lastPhase = null;
  sub('market', () => { if (S.market?.phase !== lastPhase) { lastPhase = S.market?.phase; render(); } });
}

export const renderNextStep = render;
