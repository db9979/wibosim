// Aufgaben, Ligen & Ranglisten → „Unternehmer“: Rangliste der notierten Spielerfirmen, Ruhmeshalle und die Liste aller
// Spielerfirmen (früher unter „Meine Firma“; dort jetzt nur noch als Hinweis). Dazu die Unternehmer-Liga über vier Saisons
// (Jahrestabelle mit Zwischenstand, Unternehmer des Jahres) und der Vorkaufsvorsprung (Server: firmleague.js).
import { S } from './state.js';
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { laudHtml } from './playerai.js';
import { esc, int, player } from './util.js';
import { logo, markSvg } from './logos.js';
import { emptyArt } from './art.js';
import { sPct } from './firmfmt.js';
import { councilHtml } from './firmnet.js';   // Wirtschaftsrat von Wiborien
const eurDe = (x) => `${Number(x ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 0 })} €`;

const STATUS = { startup: 'nicht notiert', ipo: 'Zeichnung läuft', listed: 'an der Börse', closed: 'beendet' };
const markTile = (sym, name, o, size = 24) => `<svg class="tlogo firm-logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${markSvg(sym, name, o)}</svg>`;

/** Abstand zum nächsten Platz (Punkte), damit sichtbar wird, was fehlt */
const gapTxt = (rows, i) => {
  if (i === 0 || !rows[i - 1]) return '';
  const d = Math.max(0, (rows[i - 1].score ?? 0) - (rows[i].score ?? 0));
  return `<small class="muted fl-gap">${d ? `${int(d)} bis Platz ${int(rows[i - 1].rank)}` : `gleichauf mit Platz ${int(rows[i - 1].rank)}`}</small>`;
};

export async function loadFirmLeague() {
  try { S.firmRanking = (await request('firmRanking')).firmRanking; } catch { /* bleibt leer */ }
}

const CLAIM_DONE = { erfolgreich: 'earn', abgewehrt: '', abgelaufen: '', gescheitert: '', entfallen: '' };
const pctDe = (x, d = 1) => `${Number(x ?? 0).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;

/** Vorkaufsvorsprung: eigener Anspruch (Angebot) bzw. Anspruch gegen die eigene Firma (Abwehr) */
function claimHtml(c) {
  if (!c?.on) return '';
  const out = [];
  const m = c.mine, a = c.against;
  if (m) {
    const open = m.status === 'offen';
    const preOk = m.pre && !m.preWhy?.length;
    out.push(`<div class="note"><b>Dein Vorkaufsvorsprung auf ${esc(m.name)}</b> <span class="badge-s ${CLAIM_DONE[m.status] ?? 'warn'}">${esc(m.statusText)}</span>
      <p class="small">Zum Saisonende warst du größter Aktionär außerhalb der Gründer mit ${eurDe(m.val)} (nach Kapitalerhöhungen ${eurDe(m.effVal)}). ${open ? `Bis Handelstag ${int(m.untilDay)} kann deine notierte Firma dem Streubesitz ein Teilangebot mit mindestens ${pctDe(m.prem, 0)} Aufschlag machen, frühestens ab Handelstag ${int(m.bidFrom)}: gekauft wird höchstens bis knapp unter ${pctDe(m.maxPct ?? 30, 0)} des Grundkapitals (kein Pflichtangebot), bei Überzeichnung anteilig. Die Gründergruppe behält die Mehrheit; deine Firma bekommt einen Sitz im Aufsichtsrat und eine Stimme auf der Hauptversammlung.` : ''}</p>
      ${open && m.why?.length ? `<p class="small muted">Noch nicht möglich: ${esc(m.why[0])}</p>` : ''}
      ${open ? `<button type="button" class="btn small" data-act="flBid" data-min="${esc(m.prem)}"${m.why?.length ? ' disabled' : ''}>Teilangebot abgeben</button>` : ''}
      ${m.pre ? `<p class="small">Vorkaufsrecht in dieser Saison: Vereinbart der Gründer eine Nachfolge, kannst du zu denselben Bedingungen an die Stelle des Käufers treten.${m.preWhy?.length ? ` <span class="muted">Jetzt nicht möglich: ${esc(m.preWhy[0])}</span>` : ''}</p>
        <button type="button" class="btn small ghost" data-act="flPreempt"${preOk ? '' : ' disabled'}>Vorkaufsrecht ausüben</button>` : ''}</div>`);
  }
  if (c.stakes?.length) {
    out.push(`<div class="note"><b>Beteiligungen deiner Firma an Spielerfirmen</b><ul class="small">${c.stakes.map((x) => `<li>${esc(x.target)}: ${int(x.qty)} Aktien (${pctDe(x.pct, 2)}), Wert ${eurDe(x.value)}, Kaufpreis ${eurDe(x.cost)} – Sitz im Aufsichtsrat und Stimme auf der HV${c.boss ? ` <button type="button" class="btn small ghost" data-act="flStakeSell" data-id="${esc(x.id)}">Paket abgeben</button>` : ''}</li>`).join('')}</ul>
      <p class="small muted">Das Paket wird zum Kurs mit kleinem Paketabschlag abgegeben; der Erlös senkt die Nettoschulden deiner Firma.</p></div>`);
  }
  if (c.holders?.length) out.push(`<p class="small muted">Beteiligte Firmen an deiner Firma: ${c.holders.map((x) => `${esc(x.firm)} (${esc(x.name)}, ${pctDe(x.pct, 2)})`).join(', ')} – je ein Sitz im Aufsichtsrat und Stimmgewicht auf der Hauptversammlung.</p>`);
  if (a) {
    const open = a.status === 'offen';
    out.push(`<div class="note warn"><b>Vorkaufsvorsprung auf deine Firma ${esc(a.name)}</b> <span class="badge-s ${CLAIM_DONE[a.status] ?? 'warn'}">${esc(a.statusText)}</span>
      <p class="small">${esc(a.holder)} war zum Saisonende euer größter Aktionär außerhalb der Gründergruppe mit ${eurDe(a.val)} (heute gerechnet ${eurDe(a.effVal)}, Schwelle ${eurDe(a.min)}). ${open ? `Teilangebot an euren Streubesitz (bis knapp unter 30 %) möglich ab Handelstag ${int(a.bidFrom)} bis Handelstag ${int(a.untilDay)}. Eure Mehrheit bleibt unberührt.` : ''}${a.pre ? ' In dieser Saison hat er außerdem ein Vorkaufsrecht, falls du eine Nachfolge vereinbarst.' : ''}${a.knight ? ` Weißer Ritter: ${esc(a.knight)}.` : ''}</p>
      ${open ? `<p class="small">Abwehr: Kapitalerhöhung mit Bezugsrecht – die Gründergruppe zeichnet bis zu ${pctDe(a.ciPct, 0)} neue Aktien zum Kurs aus deinem Depot, ihr Anteil steigt, die Quote des Herausforderers sinkt; fällt sie unter die Schwelle, erlischt der Vorsprung. Ein weißer Ritter (Rivale) beendet Vorsprung und Vorkaufsrecht sofort und kostet die Firma ${pctDe(a.knightPct)} ihres Werts.</p>
        <p><button type="button" class="btn small ghost" data-act="flDefend" data-kind="kapital"${a.def.includes('kapital') ? ' disabled' : ''}>Kapitalerhöhung</button>
        <button type="button" class="btn small ghost" data-act="flDefend" data-kind="ritter">Weißer Ritter</button></p>` : ''}</div>`);
  }
  return out.join('');
}

/** Unternehmer-Liga: Jahrestabelle mit Zwischenstand, Vorjahressieger */
function leagueHtml(L) {
  if (!L?.on) return '';
  const rows = L.rows ?? [];
  const table = rows.length ? `<div class="scroll-x"><table class="firm-t"><thead><tr><th class="num">#</th><th>Gründer</th><th>Firma</th><th class="num">Saisons</th><th class="num">Punkte</th><th class="num">laufend</th><th class="num">gesamt</th></tr></thead><tbody>
      ${rows.slice(0, 10).map((x) => `<tr${x.name === S.profile?.name ? ' class="me"' : ''}><td data-l="#" class="num">${int(x.rank)}</td><td data-l="Gründer">${player(x.name)}</td><td data-l="Firma">${esc(x.firm ?? '–')}</td><td data-l="Saisons" class="num">${int(x.seasons)}</td><td data-l="Punkte" class="num">${int(x.pts)}</td><td data-l="laufend" class="num muted">${x.live ? `+${int(x.live)}` : '–'}</td><td data-l="gesamt" class="num"><b>${int(x.total)}</b></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted small">Noch keine Ligapunkte in diesem Jahr.</p>';
  const hall = (L.hall ?? []).length ? `<h4 class="h5">Unternehmer des Jahres</h4><ol class="hof">${L.hall.map((h) => `<li><b>Jahr ${int(h.year)}:</b> ${player(h.top[0].name, { av: 22 })} mit der ${esc(h.top[0].firm)} – ${int(h.top[0].pts)} Ligapunkte <span class="muted small">Saisons ${int(h.from)}–${int(h.to)}${h.top[1] ? ` · vor ${esc(h.top[1].name)}${h.top[2] ? ` und ${esc(h.top[2].name)}` : ''}` : ''}</span>${laudHtml(h.laud)}</li>`).join('')}</ol>` : '';
  return `<h3 class="h4">Unternehmer-Liga ${int(L.year)} <span class="muted small">Saisons ${int(L.from)} bis ${int(L.to)} · ${int(L.done)} von ${int(L.per)} gewertet</span></h3>${table}
    <p class="muted small">Ligapunkte je Saison: Platz 1 bis 10 der Unternehmer-Rangliste ${esc((L.pts?.rank ?? []).join('/'))}, jede weitere notierte Firma ${int(L.pts?.rest)}, dazu ${int(L.pts?.mile)} je Meilenstein (höchstens ${int(L.pts?.mileCap)}). „laufend“ ist der Zwischenstand der aktuellen Saison. Nach der vierten Saison wird der Unternehmer des Jahres gekürt – Unternehmerrahmen und Titel, nur Kosmetik.</p>${hall}`;
}

/** Klick auf Angebot oder Abwehr (aus progress.js); liefert true, wenn neu gezeichnet werden soll */
export async function firmLeagueClick(a) {
  const act = a.dataset.act;
  if (act === 'flBid') {
    const min = Number(a.dataset.min) || 10;
    const v = await ask({ title: 'Teilangebot mit Vorkaufsvorsprung', text: 'Deine notierte Firma bietet dem Streubesitz der Zielfirma einen Aufschlag auf den letzten Kurs – für Aktien bis knapp unter 30 % des Grundkapitals, bei Überzeichnung anteilig. Je höher der Aufschlag, desto mehr Aktionäre dienen an. Der Kaufpreis läuft über den Kredit deiner Firma; die Gründergruppe dient nicht an und behält die Mehrheit.', input: { label: `Aufschlag in % (mindestens ${min})`, type: 'number', value: min, min, max: 60, step: 1 }, ok: 'Angebot abgeben' });
    if (v === null || v === false) return false;
    try { S.firmRanking = (await request('firmLeague', { op: 'bid', prem: Number(v) })).firmRanking; toast('Teilangebot abgegeben.', 'ok'); } catch (e) { toast(e.message, 'err'); }
    return true;
  }
  if (act === 'flPreempt' || act === 'flStakeSell') {
    const pre = act === 'flPreempt';
    const ok = await ask({ title: pre ? 'Vorkaufsrecht ausüben?' : 'Paket abgeben?', text: pre ? 'Du trittst zu denselben Bedingungen an die Stelle des vereinbarten Käufers und übernimmst die Firma zum Saisonende. Eine eigene Firma darfst du dann nicht mehr führen.' : 'Deine Firma verkauft die Beteiligung zum Kurs mit kleinem Paketabschlag; Sitz im Aufsichtsrat und Stimme auf der Hauptversammlung entfallen.', ok: pre ? 'Ausüben' : 'Abgeben', danger: !pre });
    if (!ok) return false;
    try { S.firmRanking = (await request('firmLeague', pre ? { op: 'preempt' } : { op: 'stakeSell', id: a.dataset.id })).firmRanking; toast(pre ? 'Vorkaufsrecht ausgeübt.' : 'Paket abgegeben.', 'ok'); } catch (e) { toast(e.message, 'err'); }
    return true;
  }
  if (act === 'flDefend') {
    const kind = a.dataset.kind;
    const ok = await ask({ title: kind === 'kapital' ? 'Kapitalerhöhung zur Abwehr?' : 'Weißen Ritter holen?', text: kind === 'kapital' ? 'Kapitalerhöhung mit Bezugsrecht: Die Gründergruppe zeichnet die neuen Aktien zum Kurs, bezahlt aus deinem Depot. Ihr Anteil steigt, die Quote des Herausforderers sinkt. Nur einmal je Vorkaufsvorsprung.' : 'Ein Rivale nimmt eine Sperrposition; Vorkaufsvorsprung und Vorkaufsrecht erlöschen sofort. Das kostet die Firma einen Teil ihres Werts.', ok: 'Ausführen', danger: true });
    if (!ok) return false;
    try { S.firmRanking = (await request('firmLeague', { op: 'defend', kind })).firmRanking; toast('Abwehr ausgeführt.', 'ok'); } catch (e) { toast(e.message, 'err'); }
    return true;
  }
  return false;
}

export function firmLeagueHtml() {
  const r = S.firmRanking;
  if (!r) return '<p class="muted">Lade …</p>';
  const rows = (r.rows ?? []).slice(0, 10);
  const L = r.firms ?? [];
  const live = r.league?.live ?? {};
  const rank = rows.length ? `<div class="scroll-x"><table class="firm-t"><thead><tr><th class="num">#</th><th>Firma</th><th>Gründer</th><th class="num">Rendite</th><th class="num">Dividenden</th><th>Rating</th><th class="num">Punkte</th><th class="num">Liga</th></tr></thead><tbody>
      ${rows.map((x, i) => `<tr${x.founder && x.founder === S.profile?.name ? ' class="me"' : ''}><td data-l="#" class="num">${int(x.rank)}</td><td data-l="Firma"><button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 20, name: x.name })}<b>${esc(x.name)}</b></button></td><td data-l="Gründer">${player(x.founder)}${x.rival ? ' <span class="badge-s">Rivale</span>' : ''}</td><td data-l="Rendite" class="num">${sPct(x.tsr, 0)}</td><td data-l="Dividenden" class="num">${int(x.dividends)}</td><td data-l="Rating">${esc(x.rating ?? '–')}</td><td data-l="Punkte" class="num"><b>${int(x.score)}</b>${gapTxt(rows, i)}</td><td data-l="Liga" class="num muted">${live[x.symbol] ? `+${int(live[x.symbol])}` : '–'}</td></tr>`).join('')}
    </tbody></table></div><p class="muted small">Punkte aus der Gesamtrendite je Aktie in dieser Saison (Kursgewinn plus Dividenden; der Kurs wird um Prognose- und Ad-hoc-Effekte bereinigt), Rating und Meilensteinen (höchstens 25). Ausschüttungen zählen nur über die Rendite – eigene Punkte gibt es dafür nicht mehr. Zum Saisonende kommen die drei Besten in die Ruhmeshalle. „Liga“: Ligapunkte, wenn die Saison jetzt endete (Zwischenstand).</p>`
    : emptyArt('trophy', 'Noch keine Spielerfirma an der Börse – die Rangliste beginnt mit dem ersten Börsengang.', { size: 'sm' });
  const fame = (r.fame ?? []).length ? `<h3 class="h4">Ruhmeshalle</h3><ul class="small firm-dec">${r.fame.map((e) => `<li><b>Saison ${int(e.season)}:</b> ${e.top.map((t) => `${int(t.rank)}. ${esc(t.founder)} (${esc(t.name)}, ${int(t.score)} Punkte)`).join(' · ')}</li>`).join('')}</ul>` : '';
  const list = L.length ? `<div class="scroll-x"><table class="firm-t"><thead><tr><th>Firma</th><th>Branche</th><th>Stand</th><th>Gründer</th></tr></thead><tbody>
    ${L.map((x) => `<tr><td data-l="Firma">${x.status === 'listed' ? `<button type="button" class="sym-btn has-logo" data-act="sym" data-sym="${esc(x.symbol)}">${logo(x.symbol, { size: 24, name: x.name })}<b>${esc(x.name)}</b></button>` : `<button type="button" class="sym-btn has-logo" data-act="firmPub" data-sym="${esc(x.symbol)}" aria-label="${esc(`${x.name}: öffentliche Ansicht`)}">${markTile(x.symbol, x.name, { mark: x.mark, sector: x.sector })} <b>${esc(x.name)}</b></button>`}</td>
      <td data-l="Branche">${esc(x.sectorName ?? x.sector)}</td><td data-l="Stand"><span class="badge-s${x.status === 'listed' ? ' earn' : ''}">${esc(STATUS[x.status] ?? x.status)}</span></td><td data-l="Gründer">${player(x.founder)}</td></tr>`).join('')}
  </tbody></table></div>` : '<p class="muted">Noch keine Spielerfirma – sei die erste Gründerin oder der erste Gründer!</p>';
  return `${claimHtml(r.league?.claim)}<h3 class="h4">Unternehmer der Saison</h3>${rank}${fame}${councilHtml(r)}${leagueHtml(r.league)}
    <h3 class="h4">Alle Spielerfirmen <span class="muted small">${int(L.length)} aktiv</span></h3>${list}
    <p><button type="button" class="btn ghost small" data-act="view" data-view="gruender">Zu „Meine Firma“</button></p>`;
}
