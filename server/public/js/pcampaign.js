// Aktionärskampagnen der Spieler (Server: src/playeractivist.js) und Bieterkampf bei Übernahmen (src/corporate.js) –
// Kästen auf der Aktienseite und Aktionen (starten, anschließen, dagegenstellen). Darstellung und Formular.
import { gl } from './ui.js';
import { esc, int, eur, frac, num, plural } from './util.js';
import { dayLbl } from './days.js';

const pc2 = (x, d = 2) => (Number.isFinite(x) ? `${num(x, d)} %` : '–');

/** Bieterkampf: beide Angebote, Chancen, Andienungen, Hinweise; Andienen bei Bieter B (Bieter A im üblichen Kasten) */
export function bidWarHtml(c, o, { own = 0, logged = false } = {}) {
  const w = o?.war;
  if (!w) return '';
  const target = o.role === 'target';
  const mineB = w.myTender ?? 0, mineA = o.myTender ?? 0;
  const row = (name, sym, price, prob, odds, tendered, acc, lead, tag) => `<tr${lead ? ' class="lead"' : ''}>
      <th scope="row">${esc(name)} <small class="muted">${esc(sym)}</small>${tag ? ` <span class="badge-s">${esc(tag)}</span>` : ''}${lead ? ' <span class="badge-s up">vorn</span>' : ''}</th>
      <td class="num"><b>${eur(price)}</b></td><td class="num">${frac(prob, 0)}</td><td class="num">${frac(odds, 0)}</td><td class="num">${int(tendered)} St. <small class="muted">(${frac(acc, 0)})</small></td></tr>`;
  const form = target && logged ? (own > 0 || mineB ? `<div class="inline-form"><label class="sr" for="tenderQtyB">Stückzahl bei ${esc(w.bidderName)} andienen (0 = zurückziehen)</label>
      <input id="tenderQtyB" data-k="tenderQtyB" type="number" inputmode="numeric" min="0" max="${own}" step="1" value="${mineB || own}">
      <button type="button" class="btn" data-act="tender" data-side="b" data-sym="${esc(c.symbol)}">Bei ${esc(w.bidderName)} andienen</button>
      ${mineB ? `<button type="button" class="btn ghost" data-act="tender" data-side="b" data-zero="1" data-sym="${esc(c.symbol)}">Zurückziehen</button>` : ''}</div>
      <p class="small">Deine Andienung: bei ${esc(o.bidderName)} <b>${int(mineA)} St.</b> · bei ${esc(w.bidderName)} <b>${int(mineB)} St.</b></p>` : '') : '';
  return `<div class="corp-box offer bidwar">
    <h3 class="h4">${gl('Bieterkampf')}: zwei Angebote für ${esc(o.targetName)}</h3>
    <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>Bieter</th><th class="num">Preis je Aktie</th><th class="num">eigene Chance</th><th class="num">gewinnt mit</th><th class="num">angedient (Spieler)</th></tr></thead><tbody>
      ${row(o.bidderName, o.bidder, o.price, o.probability, w.oddsA, o.tenderedTotal, w.acceptA, w.lead === 'a', o.raisedFrom ? 'nachgebessert' : o.hostile ? 'feindlich' : '')}
      ${row(w.bidderName, w.bidder, w.price, w.probability, w.oddsB, w.tenderedTotal, w.acceptB, w.lead === 'b', w.knight ? 'weißer Ritter' : 'Gegenangebot')}
    </tbody></table></div>
    <div class="kpis">
      <div><small>Erwarteter Wert</small><b>${eur(w.expected)}</b><small>nach Chancen gewichtet</small></div>
      <div><small>Keiner gewinnt</small><b>${frac(w.oddsNone, 0)}</b></div>
      <div><small>Annahmefrist</small><b>${o.daysLeft <= 0 ? 'endet heute' : `${int(o.daysLeft)} ${plural(o.daysLeft, 'Handelstag', 'Handelstage')}`}</b></div>
      ${target ? `<div><small>Kurs → erwarteter Wert</small><b>${pc2((w.expected / c.last - 1) * 100, 1)}</b></div>` : ''}
    </div>
    <ul class="small plain">${(w.hints ?? []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
    ${w.authority ? `<p class="small muted">Beim Gegenangebot prüft das ${esc(w.authority)} (gleiche Branche).</p>` : ''}
    ${form}
  </div>`;
}

/** Aktionärskampagne: laufende Kampagne mit Anschließen/Dagegen, sonst Startformular (wenn möglich) */
export function campaignBoxHtml(c, x, { logged = false } = {}) {
  if (!x?.on && !x?.campaign) return '';
  const k = x.campaign;
  if (k) {
    const sup = k.support;
    const active = k.status === 'aktiv';
    const btns = active && logged && x.canPledge ? `<div class="btn-row">
        <button type="button" class="btn${x.myPledge === 'pro' ? '' : ' ghost'}" data-act="campPledge" data-side="pro" data-id="${esc(k.id)}">${x.myPledge === 'pro' ? 'Angeschlossen' : 'Anschließen'}</button>
        <button type="button" class="btn${x.myPledge === 'contra' ? '' : ' ghost'}" data-act="campPledge" data-side="contra" data-id="${esc(k.id)}">${x.myPledge === 'contra' ? 'Dagegen' : 'Dagegenstellen'}</button>
        ${x.myPledge ? `<button type="button" class="btn ghost" data-act="campPledge" data-side="none" data-id="${esc(k.id)}">Zusage zurückziehen</button>` : ''}</div>
        <p class="muted small">Zusagen sind öffentlich. Es zählt nur, was du tatsächlich hältst – auf der Hauptversammlung dein Bestand zum Stichtag (eine eigene Stimme geht vor), beim Vorstand dein Bestand am Entscheidungstag.</p>` : '';
    return `<div class="corp-box campaign">
      <h3 class="h4">${gl('Aktionärskampagne')}: ${esc(k.demandLabel)}</h3>
      <p><b>${esc(k.by)}</b>${k.startPct != null ? ` (${pc2(k.startPct)} der Aktien)` : ''} verlangt ${esc(k.demandText)} – seit ${esc(dayLbl(k.since))}.${k.reason ? ` <i>„${esc(k.reason)}“</i>` : ''}</p>
      <p class="small">${esc(k.statusText)}.</p>
      ${sup ? `<div class="kpis"><div><small>Dafür</small><b>${pc2(sup.proPct)}</b></div><div><small>Dagegen</small><b>${pc2(sup.contraPct)}</b></div><div><small>Unterstützung</small><b>${frac(sup.score, 0)}</b><small>${int(sup.n)} Zusagen</small></div>${x.chance != null ? `<div><small>Chance beim Vorstand</small><b>${frac(x.chance, 0)}</b></div>` : ''}</div>` : ''}
      ${(k.pledges ?? []).length ? `<p class="small muted">Zusagen: ${k.pledges.map((p) => `${esc(p.name)} (${p.side === 'pro' ? 'dafür' : 'dagegen'})`).join(', ')}</p>` : ''}
      ${x.mine && active ? `<p class="small">Deine Kampagne: halte mindestens <b>${int(x.lockQty)}</b> Aktien – sonst endet sie sofort.</p>` : ''}
      ${btns}
    </div>`;
  }
  const L = x.launch;
  if (!L || !logged) return x.sale ? '<div class="corp-box"><p class="small">Verkaufsprozess: Der Vorstand sucht nach einer Aktionärskampagne gezielt nach Käufern.</p></div>' : '';
  if (!L.ok && !L.clanOk) return '';   // nur zeigen, wer starten kann (Gründe stehen in der Hilfe)
  return `<div class="corp-box campaign">
    <h3 class="h4">${gl('Aktionärskampagne')} starten</h3>
    <p class="small">Du hältst genug Aktien, um öffentlich eine Forderung zu stellen. Kampagnenkosten <b>${eur(L.fee)}</b> (nicht erstattet). Halte während der Kampagne mindestens <b>${int(L.lockQty)}</b> Aktien${L.ok ? '' : ' (Clan zusammen)'} – sonst endet sie.</p>
    <form class="inline-form" data-form="campLaunch" data-sym="${esc(c.symbol)}">
      <label>Forderung <select name="demand">${L.demands.map((d) => `<option value="${esc(d.k)}">${esc(d.label)}</option>`).join('')}</select></label>
      <label>Begründung <input name="reason" type="text" maxlength="160" placeholder="optional"></label>
      ${L.clanOk ? `<label><input type="checkbox" name="clan"${L.ok ? '' : ' checked disabled'}> für den Clan</label>` : ''}
      <button type="button" class="btn" data-act="campLaunch" data-sym="${esc(c.symbol)}">Kampagne starten</button>
    </form>
    <p class="muted small">Umbau, Dividende und Vorstandswechsel kommen als Gegenantrag auf die nächste Hauptversammlung (falls sie noch aussteht), sonst und beim Verkauf antwortet der Vorstand. Je Spieler eine Kampagne gleichzeitig, danach eine Wartezeit.</p>
  </div>`;
}

/** Klicks: starten und Zusagen. ctx: {request, toast, ask, reload} */
export async function campaignAct(btn, ctx) {
  const { request, toast, ask, reload } = ctx;
  try {
    if (btn.dataset.act === 'campLaunch') {
      const f = btn.closest('form');
      const demand = f?.querySelector('[name="demand"]')?.value ?? '';
      const reason = f?.querySelector('[name="reason"]')?.value?.trim() || null;
      const cb = f?.querySelector('[name="clan"]');
      const clan = !!cb?.checked;
      const label = f?.querySelector('[name="demand"]')?.selectedOptions?.[0]?.textContent ?? demand;
      const ok = await ask({ title: 'Aktionärskampagne starten?', html: `<p>Forderung: <b>${esc(label)}</b>${clan ? ' (für den Clan)' : ''}.</p><p class="muted small">Die Kampagnenkosten werden sofort gebucht und nicht erstattet. Verkaufst du unter die Schwelle, endet die Kampagne.</p>`, ok: 'Starten' });
      if (!ok) return;
      await request('campaignLaunch', { symbol: btn.dataset.sym, demand, clan, reason });
      toast('Kampagne gestartet – sie ist jetzt öffentlich.', 'ok', { title: 'Aktionärskampagne' });
    } else if (btn.dataset.act === 'campPledge') {
      const side = btn.dataset.side;
      await request('campaignPledge', { id: btn.dataset.id, side });
      toast(side === 'pro' ? 'Du unterstützt die Kampagne.' : side === 'contra' ? 'Du stellst dich gegen die Kampagne.' : 'Zusage zurückgezogen.', 'ok', { title: 'Aktionärskampagne' });
    }
    await reload?.();
  } catch (err) { toast(err.message, 'err'); }
}
