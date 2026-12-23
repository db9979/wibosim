// Hauptversammlungen: Stimmrechtsvollmachten, Aktionärsvereinigung, Gegenanträge und Stimmpakte (Server: agmsocial.js).
// Wird in der Karte „Hauptversammlungen“ unter „Termine“ je Versammlung eingeblendet (info.js agmHtml).
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { esc, int, num, eur, when, plural } from './util.js';

const CH = { yes: 'Ja', no: 'Nein', abstain: 'Enthaltung' };
const INSTR = { free: 'nach Ermessen', yes: 'zustimmen', no: 'ablehnen', abstain: 'enthalten' };
const PSTAT = { aktiv: 'treu', gebrochen: 'gebrochen', ausgetreten: 'ausgetreten' };
const XSTAT = { offen: 'offen', gebunden: 'gebunden', 'erfüllt': 'abgerechnet', 'aufgelöst': 'aufgelöst' };
const scopeTxt = (x) => (x.scope === 'agm' ? `nur ${x.mName ? `HV ${x.mName}` : 'diese Versammlung'}` : x.symbol === '*' ? 'bis auf Widerruf, alle Aktien' : `bis auf Widerruf, ${x.symbol}`);

/** Block je Versammlung: Frist, Leitlinie, Vollmacht, Gegenanträge, Stimmpakte */
export function agmSocialHtml(m, v) {
  if (!m.cutAt) return '';
  const on = v?.me?.on ?? { proxies: true, counter: true, pacts: true };
  const items = Object.fromEntries(m.items.map((it) => [it.key, it]));
  const guide = `<h4 class="h5">Leitlinie der ${esc(v?.avw ?? 'Aktionärsvereinigung')}</h4>
    <ul class="plain small">${m.items.map((it) => `<li>${esc(it.title)}: <b>${CH[it.avw] ?? '–'}</b>${it.avwWhy ? ` <span class="muted">– ${esc(it.avwWhy)}</span>` : ''}</li>`).join('')}</ul>
    <p class="muted small">Sie vertritt Kleinaktionäre und alle Vollmachten, die man ihr gibt, und stimmt genau so ab. Wer anders entscheiden will, sammelt selbst Vollmachten.</p>`;
  // Vollmacht
  let proxy = '';
  if (on.proxies) {
    const mine = m.myProxy ? `<p class="small">Deine Vollmacht: an <b>${esc(m.myProxy.to)}</b> (${esc(scopeTxt({ ...m.myProxy, mName: null }))})${Object.keys(m.myProxy.instr ?? {}).length ? ` mit Weisungen: ${Object.entries(m.myProxy.instr).map(([k, w]) => `${esc(items[k]?.title ?? k)} ${INSTR[w]}`).join(', ')}` : ''}. <button type="button" class="btn ghost small" data-act="agmRevoke" data-pid="${esc(m.myProxy.id)}">Widerrufen</button></p><p class="muted small">Stimmst du selbst zu einem Punkt ab, gilt dort deine eigene Stimme.</p>` : '';
    const held = m.held ? `<p class="small">Du vertrittst <b>${int(m.held.n)}</b> Aktionär${m.held.n === 1 ? '' : 'e'} mit etwa <b>${int(m.held.votes)}</b> Stimmen – deine Stimme gilt auch für sie, Weisungen gehen vor: ${m.held.from.map((f) => `${esc(f.name)}${f.clan ? ' (Clan)' : ''}${f.instr ? ' (mit Weisung)' : ''} <button type="button" class="btn ghost small" data-act="agmDecline" data-pid="${esc(f.id)}">ablehnen</button>`).join(', ')}</p>` : '';
    const form = !m.myProxy && m.myQty > 0 ? `<form class="agm-proxy" data-id="${esc(m.id)}" data-sym="${esc(m.symbol)}">
      <div class="row-actions"><label class="small">Vertreter <select name="to"><option value="player">Mitspieler</option><option value="clan">Mein Clan (der Gründer stimmt)</option><option value="avw">${esc(v?.avw ?? 'Aktionärsvereinigung')}</option></select></label>
      <label class="small">Name <input name="name" maxlength="24" placeholder="nur bei Mitspieler" autocomplete="off"></label>
      <label class="small">Gültig <select name="scope"><option value="agm">nur diese Versammlung</option><option value="sym">bis auf Widerruf für ${esc(m.symbol)}</option><option value="all">bis auf Widerruf für alle Aktien</option></select></label></div>
      <details><summary class="small">Weisungen je Punkt (nur für diese Versammlung)</summary>${m.items.map((it) => `<label class="small">${esc(it.title)} <select name="i-${esc(it.key)}">${Object.entries(INSTR).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>`).join(' ')}</details>
      <div class="btn-row"><button type="submit" class="btn ghost small">Vollmacht erteilen</button></div>
      <p class="muted small">Gezählt wird dein Bestand zum Stichtag (höchstens der bei Versammlungsende). Widerruf bis zum Ende der Abstimmung; danach siehst du, wie deine Stimmen genutzt wurden.</p></form>` : '';
    proxy = `<h4 class="h5">Stimmrechtsvollmacht</h4>${mine}${held}${form || (!mine && !held ? '<p class="muted small">Vollmachten erteilen Aktionäre; Vertreter brauchen selbst keine Aktien.</p>' : '')}`;
  }
  // Gegenanträge
  let cm = '';
  if (on.counter) {
    const list = (m.counter ?? []).map((c) => `<li>${esc(items[c.key]?.title ?? 'Gegenantrag')} von <b>${esc(c.name)}</b>${c.amount ? `: ${eur(c.amount)} je Aktie` : ''}${c.cand ? `: ${esc(c.cand)}` : ''}${c.target ? `: ${esc(c.target)}` : ''}${c.stance ? ` <span class="badge-s">Vorstand ${c.stance === 'yes' ? 'dafür' : 'dagegen'}</span>` : ''}
      ${c.mine && !m.cut ? ` <button type="button" class="btn ghost small" data-act="agmCmWithdraw" data-id="${esc(m.id)}" data-cid="${esc(c.id)}">zurückziehen</button>` : ''}
      ${m.isFounder && c.kind === 'dividende' ? ` <button type="button" class="btn ghost small" data-act="agmStance" data-id="${esc(m.id)}" data-cid="${esc(c.id)}" data-yes="1">Vorstand dafür</button> <button type="button" class="btn ghost small" data-act="agmStance" data-id="${esc(m.id)}" data-cid="${esc(c.id)}" data-yes="0">dagegen</button>` : ''}</li>`).join('');
    const r = m.divRange;
    const form = m.cmKinds?.length ? `<form class="agm-counter" data-id="${esc(m.id)}">
      <div class="row-actions"><label class="small">Art <select name="kind">${m.cmKinds.map((k) => `<option value="${esc(k.k)}">${esc(k.short)}</option>`).join('')}</select></label>
      ${r ? `<label class="small">Betrag je Aktie <input name="amount" type="number" step="0.01" min="${r.lo}" max="${r.hi}" value="${r.hi > r.base ? r.hi : r.lo}"> <span class="muted">(${eur(r.lo)} bis ${eur(r.hi)}, Vorstand ${eur(r.base)})</span></label>` : ''}
      ${m.cmKinds.some((k) => k.k === 'aufsichtsrat') ? '<label class="small">Kandidat <input name="cand" maxlength="24" placeholder="leer = du selbst" autocomplete="off"></label>' : ''}
      ${m.stratTargets?.length ? `<label class="small">Neue Strategie (nur bei Strategiewechsel) <select name="target">${m.stratTargets.map((x) => `<option value="${esc(x.k)}">${esc(x.label)}</option>`).join('')}</select></label>` : ''}</div>
      <label class="small">Begründung (optional) <input name="reason" maxlength="200" autocomplete="off"></label>
      <div class="btn-row"><button type="submit" class="btn ghost small">Gegenantrag stellen</button></div></form>` : `<p class="muted small">${esc(m.cmWhy || 'Keine weiteren Gegenanträge möglich.')}</p>`;
    cm = `<h4 class="h5">Gegenanträge</h4>${list ? `<ul class="plain small">${list}</ul>` : ''}${form}`;
  }
  // Stimmpakte
  let pact = '';
  if (on.pacts) {
    const pub = (m.pacts ?? []).map((x) => `<li>Stimmpakt mit ${num(x.pct, 1)} % der Stimmen</li>`).join('');
    const mp = m.myPact;
    const mine = mp ? `<div class="small"><p>Dein Stimmpakt: <b>${esc(mp.itemTitle)}</b> – ${CH[mp.choice]} (${esc(XSTAT[mp.status] ?? mp.status)})</p>
      <table><thead><tr><th>Mitglied</th><th class="num">Stimmen</th><th class="num">Kaution</th><th>Status</th></tr></thead><tbody>${mp.members.map((y) => `<tr><td>${esc(y.name)}${y.me ? ' (du)' : ''}</td><td class="num">${int(y.qty)}</td><td class="num">${eur(y.kaution)}</td><td>${esc(PSTAT[y.status] ?? y.status)}${y.why ? ` – ${esc(y.why)}` : ''}</td></tr>`).join('')}</tbody></table>
      ${mp.invites.length ? `<p class="muted">Eingeladen: ${mp.invites.map(esc).join(', ')}</p>` : ''}
      ${!m.cut ? `<form class="agm-invite row-actions" data-pact="${esc(mp.id)}"><input name="name" maxlength="24" placeholder="Mitspieler einladen" autocomplete="off"><button type="submit" class="btn ghost small">Einladen</button><button type="button" class="btn ghost small" data-act="agmPactLeave" data-pact="${esc(mp.id)}">Austreten</button></form>` : '<p class="muted">Gebunden: Eine Gegenstimme oder ein Verkauf unter die Zusage kostet die Kaution.</p>'}</div>` : '';
    const inv = (m.invites ?? []).map((x) => `<form class="agm-join small" data-pact="${esc(x.id)}">Einladung von <b>${esc(x.by)}</b>: ${esc(x.itemTitle)} – ${CH[x.choice]}. <label>Stimmen <input name="qty" type="number" min="1" max="${m.myQty}" value="${m.myQty}" style="width:7em"></label> <button type="submit" class="btn ghost small">Beitreten</button> <button type="button" class="btn ghost small" data-act="agmPactDecline" data-pact="${esc(x.id)}">Ablehnen</button></form>`).join('');
    const form = !mp && m.myQty > 0 && !m.cut ? `<form class="agm-pact" data-id="${esc(m.id)}">
      <div class="row-actions"><label class="small">Punkt <select name="item">${m.items.map((it) => `<option value="${esc(it.key)}">${esc(it.title)}</option>`).join('')}</select></label>
      <label class="small">Richtung <select name="choice"><option value="yes">Ja</option><option value="no">Nein</option></select></label>
      <label class="small">Stimmen <input name="qty" type="number" min="1" max="${m.myQty}" value="${m.myQty}" style="width:7em"></label>
      <label class="small">Einladen <input name="invite" maxlength="120" placeholder="Namen, mit Komma getrennt" autocomplete="off"></label></div>
      <div class="btn-row"><button type="submit" class="btn ghost small">Stimmpakt gründen</button></div>
      <p class="muted small">Kaution ${num(m.kautionPct, 0)} % des Kurswerts der zugesagten Stimmen, mindestens ${eur(m.kautionMin, 0)} (Kaufkraft wird reserviert). Wer bricht, verliert sie – die Treuen bekommen einen Teil, höchstens ihre eigene Kaution. Pakte sehen nur die Mitglieder; öffentlich steht nur der Anteil an den Stimmen.</p></form>` : '';
    pact = `<h4 class="h5">Stimmpakte</h4>${pub ? `<ul class="plain small">${pub}</ul>` : ''}${mine}${inv}${form || (!mine && !inv && !pub ? '<p class="muted small">Kein öffentlich gemeldeter Stimmpakt.</p>' : '')}`;
  }
  return `<details class="agm-more"><summary>Vollmacht, Gegenanträge und Stimmpakte</summary>
    <p class="small">${m.cut ? 'Antragsfrist und Stichtag sind vorbei – abstimmen und Vollmachten ändern geht bis zum Ende.' : `Antragsfrist und Stichtag: <b>${when(m.cutAt)}</b> (Gegenanträge, Stimmpakte, Bestand für Vollmachten).`}</p>
    ${guide}${proxy}${cm}${pact}</details>`;
}

/** persönliche Übersicht: Vollmachten (erteilt, erhalten) und Stimmpakte mit Ergebnis */
export function agmMineHtml(v) {
  const me = v?.me;
  if (!me || (!me.given.length && !me.got.length && !me.pacts.length)) return '';
  const given = me.given.map((x) => `<li><b>${esc(x.to)}</b> (${esc(scopeTxt(x))}) – ${esc(x.status)}${x.status === 'aktiv' ? ` <button type="button" class="btn ghost small" data-act="agmRevoke" data-pid="${esc(x.id)}">Widerrufen</button>` : ''}
    ${x.uses.length ? `<ul class="plain muted">${x.uses.map((u) => `<li>${esc(u.name)}: ${u.w ? `${int(u.w)} ${plural(u.w, 'Stimme', 'Stimmen')} durch ${esc(u.by)} – ${u.items.map((i) => `${esc(i.title)} ${CH[i.c]}${i.instr ? ' (Weisung)' : ''}${i.ok === null ? '' : i.ok ? ' (angenommen)' : ' (abgelehnt)'}`).join(' · ')}` : `nicht genutzt (${esc(u.by)} hat nicht abgestimmt)`}</li>`).join('')}</ul>` : ''}</li>`).join('');
  const got = me.got.map((x) => `<li>von <b>${esc(x.from)}</b>${x.clan ? ' an euren Clan' : ''} (${esc(scopeTxt(x))})${x.instr ? `, ${int(x.instr)} Weisung${x.instr === 1 ? '' : 'en'}` : ''} <button type="button" class="btn ghost small" data-act="agmDecline" data-pid="${esc(x.id)}">ablehnen</button></li>`).join('');
  const pacts = me.pacts.map((x) => {
    const y = x.members.find((z) => z.me);
    const res = x.result ? ` – Beschluss ${x.result.ok ? 'angenommen' : 'abgelehnt'} (${num(x.result.share, 1)} %)` : '';
    const money = y?.lost ? `, Kaution verloren: ${eur(y.lost)}` : y?.won ? `, Anteil an verfallener Kaution: ${eur(y.won)}` : '';
    return `<li>${esc(x.mName)}: ${esc(x.itemTitle)} – ${CH[x.choice]} (${esc(XSTAT[x.status] ?? x.status)}${x.note ? `: ${esc(x.note)}` : ''})${res}${money}</li>`;
  }).join('');
  return `<h3 class="h4">Deine Vollmachten und Stimmpakte</h3>
    ${given ? `<p class="small">Erteilt:</p><ul class="plain small">${given}</ul>` : ''}
    ${got ? `<p class="small">Du vertrittst:</p><ul class="plain small">${got}</ul>` : ''}
    ${pacts ? `<p class="small">Stimmpakte:</p><ul class="plain small">${pacts}</ul>` : ''}`;
}

/** Abstimmen mit Rückfrage, wenn die Stimme einen Stimmpakt bricht */
export async function agmVoteAck(id, choices) {
  try { await request('agmVote', { id, choices }); return true; } catch (err) {
    if (!/bestätigen/.test(err.message)) throw err;
    if (!(await ask({ title: 'Stimmpakt brechen?', text: err.message, ok: 'Trotzdem so abstimmen', danger: true }))) return false;
    await request('agmVote', { id, choices, ack: true });
    return true;
  }
}

export function initAgmSocial(reload) {
  const run = async (type, data, ok) => {
    try { await request(type, data); if (ok) toast(ok, 'ok', { title: 'Hauptversammlung' }); } catch (err) { toast(err.message, 'err'); }
    reload();
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const d = a.dataset;
    if (d.act === 'agmRevoke') run('agmProxy', { op: 'revoke', pid: d.pid }, 'Vollmacht widerrufen.');
    else if (d.act === 'agmDecline') run('agmProxy', { op: 'decline', pid: d.pid }, 'Vollmacht abgelehnt.');
    else if (d.act === 'agmCmWithdraw') run('agmCounter', { op: 'withdraw', id: d.id, cid: d.cid }, 'Gegenantrag zurückgezogen.');
    else if (d.act === 'agmStance') run('agmCounter', { op: 'stance', id: d.id, cid: d.cid, yes: d.yes === '1' }, 'Stellung genommen – die Gründergruppe stimmt entsprechend.');
    else if (d.act === 'agmPactLeave') run('agmPact', { op: 'leave', pact: d.pact }, 'Ausgetreten – die Kaution ist frei.');
    else if (d.act === 'agmPactDecline') run('agmPact', { op: 'decline', pact: d.pact }, 'Einladung abgelehnt.');
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('.agm-proxy, .agm-counter, .agm-pact, .agm-join, .agm-invite');
    if (!f) return;
    e.preventDefault();
    const v = (n) => f.elements[n]?.value ?? '';
    if (f.classList.contains('agm-proxy')) {
      const sc = v('scope');
      const instr = {};
      if (sc === 'agm') for (const el of f.querySelectorAll('select[name^="i-"]')) if (el.value !== 'free') instr[el.name.slice(2)] = el.value;
      run('agmProxy', { op: 'grant', id: f.dataset.id, scope: sc === 'agm' ? 'agm' : 'standing', symbol: sc === 'all' ? '*' : f.dataset.sym, to: { type: v('to'), name: v('name').trim() }, instr }, 'Vollmacht erteilt.');
    } else if (f.classList.contains('agm-counter')) {
      run('agmCounter', { op: 'file', id: f.dataset.id, kind: v('kind'), amount: Number(v('amount')) || null, cand: v('cand').trim() || null, target: v('target') || null, reason: v('reason').trim() || null }, 'Gegenantrag gestellt – er steht jetzt auf der Tagesordnung.');
    } else if (f.classList.contains('agm-pact')) {
      run('agmPact', { op: 'create', id: f.dataset.id, item: v('item'), choice: v('choice'), qty: Math.floor(Number(v('qty'))), invite: v('invite') }, 'Stimmpakt gegründet – Kaution reserviert.');
    } else if (f.classList.contains('agm-join')) {
      run('agmPact', { op: 'join', pact: f.dataset.pact, qty: Math.floor(Number(v('qty'))) }, 'Beigetreten – deine Stimmen sind zugesagt, die Kaution ist reserviert.');
    } else {
      run('agmPact', { op: 'invite', pact: f.dataset.pact, name: v('name').trim() }, 'Einladung verschickt.');
    }
  });
}
