// Admin-Bereich „Spielsteuerung“: Ereignisse und Meldungen, Wirtschaft & Politik, Rivalen, Turniere, Logo-Pool,
// Börse neu aufsetzen (Vorgeschichte) und die Knöpfe der Admin-Aktionen (controlAction).
import { api } from './net.js';
import { toast, ask, openModal } from './ui.js';
import { esc, $, $$, int, num, eur, frac, when, chg, plural } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { glossSvg, MARK_SYMBOLS, POOL_SECTORS } from './logos.js';
import { evtAdminCard } from './adminevt.js';
import { A, action, dl } from './adminbase.js';
import { loadOverview } from './adminoverview.js';
import { goSet } from './adminsettings.js';
import { areaHead, dangerZone, refreshHead } from './adminhead.js';

const T_STATUS = { signup: 'Anmeldung', running: 'läuft', done: 'beendet', cancelled: 'abgesagt' };

/** Lieferkette Stufe 4: Zuständige und Lieferverträge zwischen Spielerfirmen (Admin-Zeile, firmroles.js/firmb2b.js) */
function scRolesTxt(sc) {
  if (!sc) return '';
  const r = Object.entries(sc.roles ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  const b = sc.b2b ?? [];
  return `${r.length ? ` · Zuständig ${esc(r.join(', '))}` : ''}${b.length ? ` · Handel ${esc(b.join('; '))}` : ''}${sc.b2bVorschlaege ? ` · ${int(sc.b2bVorschlaege)} Vorschl.` : ''}`;
}
export const TOPIC_NAMES = { oil: 'Ölpreis', gas: 'Gaspreis', rates: 'Zinsen', inflation: 'Inflation', usd: 'Dollar', gold: 'Gold', risk: 'Krisenrisiko', tariffs: 'Zölle', labor: 'Arbeitsmarkt', growth: 'Konjunktur', supply: 'Lieferketten' };

function newsStatusHtml(st) {
  if (!st) return '';
  if (st.mode !== 'llm') return '<p class="small muted">Auswertung: Regelwerk (kein Sprachmodell eingerichtet).</p>';
  const l = st.llm ?? {};
  return `<p class="small">Auswertung: Sprachmodell <b>${esc(st.model ?? '')}</b> mit Regelwerk als Rückfall · ${int(l.ok ?? 0)} ok · ${int(l.failed ?? 0)} Fehler${l.lastMs ? ` · zuletzt ${num(l.lastMs / 1000, 1)} s` : ''}${l.lastError ? ` · <span class="down">letzter Fehler: ${esc(l.lastError)}</span>` : ''}</p>`;
}
// Region echter Meldungen (newsanalysis.js resolveRegion): Schlagwort > Sprachmodell > Standardregion der Quelle > Inland
const NT_REGIONS = { inland: 'Inland', europa: 'Europa', usa: 'USA', asien: 'Asien', welt: 'Weltmarkt' };
const NT_REGION_BY = { wort: 'Schlagwort', llm: 'Sprachmodell', quelle: 'Standardregion der Quelle', standard: 'kein Hinweis, Inland angenommen' };
const WIBO_KIND = { wirtschaft: 'übertragen', lage: 'Lagemeldung', still: 'unsichtbar' };
/** Wiborien-Fassung der Testschlagzeile (wibonews.js) */
function wiboLine(w) {
  if (!w) return '';
  return `<p class="small"><b>Im Spiel:</b> ${w.title ? `„${esc(w.title)}“ <span class="muted">(${esc(w.source ?? '')})</span>` : '<span class="muted">unsichtbar – wirkt auf die Kurse, erscheint aber nicht als Meldung</span>'} <span class="muted">· ${esc(WIBO_KIND[w.kind] ?? w.kind)}: ${esc(w.why ?? '')}</span></p>${w.text ? `<p class="small muted">${esc(w.text)}</p>` : ''}`;
}
function analysisBox(label, r) {
  const topics = Object.entries(r.topics ?? {}).map(([k, v]) => `${esc(TOPIC_NAMES[k] ?? k)} ${v > 0 ? '▲' : '▼'} ${num(Math.abs(v) * 100, 0)} %`).join(', ') || '–';
  return `<div><h4 class="h4">${esc(label)}</h4><dl class="kv small">
    <dt>Relevant</dt><dd>${r.relevant ? 'ja' : 'nein'}</dd>
    <dt>Stimmung</dt><dd class="${r.sentiment > 0 ? 'up' : r.sentiment < 0 ? 'down' : ''}">${num(r.sentiment, 2)}</dd>
    <dt>Stärke</dt><dd>${num((r.strength ?? 0) * 100, 0)} %</dd>
    <dt>Branchen</dt><dd>${esc((r.sectors ?? []).map((k) => A.ov?.sectors?.[k] ?? k).join(', ') || '–')}</dd>
    <dt>Themen</dt><dd>${topics}</dd>
    ${r.region ? `<dt>Region</dt><dd>${esc(NT_REGIONS[r.region] ?? r.region)} <span class="muted">(${esc(NT_REGION_BY[r.regionBy] ?? r.regionBy ?? '')}${Number.isFinite(r.home) && r.home < 1 ? `, wirkt zu ${num(r.home * 100, 0)} %` : ''})</span></dd>` : ''}</dl>
    ${(r.reasons ?? []).length ? `<ul class="small muted">${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
}

// ================================================================ Spielsteuerung
// Unter-Reiter (z. B. in der Spielsteuerung): alle Bereiche bleiben im DOM, nur der gewählte ist sichtbar
const subtab = { control: localStorage.getItem('wibo.admin.sub.control') || 'events' };
/** Unter-Reiter für einen Bereich; gemerkte Auswahl je Gruppe, ungültige fällt auf den ersten Reiter zurück */
export function subtabsHtml(group, tabs) {
  subtab[group] ??= localStorage.getItem(`wibo.admin.sub.${group}`) || tabs[0][0];
  if (!tabs.some((t) => t[0] === subtab[group])) subtab[group] = tabs[0][0];
  return `<div class="subtabs" role="tablist" aria-label="Bereiche">${tabs.map(([id, label, ic]) => `<button type="button" role="tab" data-group="${group}" data-subtab="${id}" aria-selected="${id === subtab[group]}">${icon(ic)} ${esc(label)}</button>`).join('')}</div>`;
}
export const panel = (group, id, html) => `<div class="subpanel" role="tabpanel" data-group-panel="${group}" data-panel="${id}" ${subtab[group] === id ? '' : 'hidden'}>${html}</div>`;
export function setSubtab(group, id) {
  subtab[group] = id;
  localStorage.setItem(`wibo.admin.sub.${group}`, id);
  for (const b of $$(`[data-group="${group}"][data-subtab]`)) b.setAttribute('aria-selected', String(b.dataset.subtab === id));
  for (const p of $$(`[data-group-panel="${group}"]`)) p.hidden = p.dataset.panel !== id;
}

const CONTROL_TABS = [['events', 'Ereignisse & Meldungen', 'megaphone'], ['econ', 'Wirtschaft & Politik', 'scales'], ['rivals', 'Rivalen', 'swords'], ['tours', 'Turniere', 'trophy'], ['marks', 'Logos', 'image'], ['firms', 'Spielerfirmen', 'rocket'], ['reset', 'Neu aufsetzen', 'refresh']];
export function controlHtml() {
  if (!CONTROL_TABS.some((t) => t[0] === subtab.control)) subtab.control = 'events';
  return `${areaHead('control')}${subtabsHtml('control', CONTROL_TABS)}${panel('control', 'events', eventsHtml())}
    ${panel('control', 'econ', econHtml())}
    ${panel('control', 'rivals', rivalsHtml() || '<p class="muted">Rivalen sind nicht verfügbar.</p>')}
    ${panel('control', 'tours', `<div class="card"><h2 class="card-h">Turniere (K.-o.-System)</h2><div class="body" id="tourAdmin"><p class="muted">Lade …</p></div></div>${evtAdminCard}`)}
    ${panel('control', 'marks', `<div class="card"><h2 class="card-h"><span class="ch-t">${icon('image')} Logo-Pool für Börsenneulinge</span></h2><div class="body" id="marksAdmin"><p class="muted">Lade …</p></div></div>`)}
    ${panel('control', 'firms', `<div class="card"><h2 class="card-h"><span class="ch-t">${icon('rocket')} Spielerfirmen</span></h2><div class="body" id="firmsAdmin"><p class="muted">Lade …</p></div></div>`)}
    ${panel('control', 'reset', `<div class="card"><h2 class="card-h"><span class="ch-t">${icon('refresh')} Börse neu aufsetzen (mit Vorgeschichte)</span></h2><div class="body">
      <p class="small muted">Rechnet ein ganzes Vorjahr durch und startet danach alle Depots neu. Erst eine Vorschau, übernommen wird nur nach Bestätigung (vorher automatische Sicherung).</p>
      ${dangerZone('ph', `<div id="phAdmin">${phHtml()}</div>`, { hint: 'setzt alle Depots zurück', open: ['running', 'applying', 'ready'].includes(ph?.state) })}</div></div>`)}`;
}

// ================================================================ Ereignisse & Meldungen
// Aufbau wie „Wirtschaft & Politik“: je Aktion eine Kachel, gefährliche Aktion (Saisonende) abgesetzt, Lage rechts (nur lesen)
function eventsHtml() {
  const sectors = Object.entries(A.ov.sectors ?? {});
  const m = A.ov.macro ?? {};
  return `<div class="adm-econ">
    <div class="card"><h2 class="card-h">Ereignisse &amp; Meldungen</h2><div class="body">
      <section class="adm-sec"><h3 class="adm-sec-h">Ereignisse auslösen</h3><div class="adm-tiles adm-tiles-s">
        <div class="adm-tile"><h4>Zentralbank</h4><p class="muted small">Zinsentscheid sofort statt zum nächsten Termin.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="centralBank">Jetzt tagen lassen</button></div></div>
        <div class="adm-tile"><h4>Parlament</h4><p class="muted small">Die laufende Abstimmung wird sofort ausgezählt, eine neue Vorlage startet.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="nextBill">Abstimmung beenden</button></div></div>
        <div class="adm-tile"><h4>Quartalszahlen</h4>
          <div class="adm-f"><label for="earnSym">Aktie</label><select id="earnSym">${A.ov.symbols.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
          <p class="muted small">Veröffentlichung zum nächsten Handelstag.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="earnings">Zahlen ansetzen</button></div></div>
        <div class="adm-tile"><h4>Sicherung</h4><p class="muted small">Spielstand sofort sichern (Liste unter Protokoll &amp; Sicherungen).</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="backup">Sicherung erstellen</button></div></div>
      </div></section>
      <section class="adm-sec"><h3 class="adm-sec-h">Meldungen</h3><div class="adm-tiles">
        <div class="adm-tile wide tall"><h4>Eilmeldung in die Spielwelt</h4>
          <div class="adm-f"><label for="nTitle">Schlagzeile (fiktiv, mind. 5 Zeichen)</label><input id="nTitle" maxlength="200" placeholder="z. B. Wiborien beschließt Konjunkturpaket" title="Beispiel: Regierung von Wiborien beschließt Konjunkturpaket"></div>
          <div class="adm-f"><label for="nSent">Stimmung: <b id="nSentV">0,5</b> (−1 negativ … +1 positiv)</label><input id="nSent" type="range" min="-1" max="1" step="0.1" value="0.5"></div>
          <fieldset class="adm-fs"><legend>Betroffene Sektoren</legend><div class="sector-picks">${sectors.map(([k, v]) => `<label class="check"><input type="checkbox" data-sector="${esc(k)}"> ${esc(v)}</label>`).join('')}</div></fieldset>
          <div class="adm-go"><button type="button" class="btn" data-a="news">Meldung senden</button></div></div>
        <div class="adm-tile"><h4>Durchsage an alle Spieler</h4>
          <div class="adm-f"><label for="bcText">Text der Durchsage</label><input id="bcText" maxlength="300" placeholder="z. B. Heute 20 Uhr kurze Wartung"></div>
          <p class="muted small">Erscheint sofort bei allen Spielern, die online sind.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="broadcast">Senden</button></div></div>
        <div class="adm-tile"><h4>Nachrichten-Auswertung testen</h4>
          ${newsStatusHtml(A.ov.newsAnalysis)}
          <div class="adm-f"><label for="ntTitle">Schlagzeile zum Testen</label><input id="ntTitle" maxlength="300" placeholder="z. B. Ölpreis steigt kräftig" title="Beispiel: Ölpreis steigt nach Förderkürzung kräftig"></div>
          <div class="adm-f"><label for="ntSource">Standardregion der Quelle (nur ohne Schlagwort und Modellregion)</label><select id="ntSource"><option value="">keine</option>${Object.entries(NT_REGIONS).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="newsTest">Auswerten</button></div>
          <div id="ntOut" aria-live="polite"></div></div>
        <div class="adm-tile wide"><h4>Echte Meldungen: Original und Wiborien-Fassung</h4>
          <p class="muted small">Spieler sehen nur die Fassung (übertragen oder als Lagemeldung verallgemeinert). Unsichtbare Meldungen wirken auf die Kurse, erscheinen aber nicht als Text.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="wiboNews">Letzte Meldungen laden</button></div>
          <div id="wnOut" aria-live="polite"></div></div>
      </div></section>
      <section class="adm-sec"><h3 class="adm-sec-h">Saison</h3>
        <p class="small">Saison ${int(A.ov.season.n)} endet regulär ${when(A.ov.season.endsAt)}.</p>
        ${dangerZone('endSeason', `<div class="adm-tile wide"><h4>Saison vorzeitig beenden</h4>
          <p class="small">Vorzeitiges Beenden setzt alle Depots zurück und erstellt Rückblicke.</p>
          <div class="adm-danger"><button type="button" class="btn sell" data-a="endSeason">Saison jetzt beenden …</button></div></div>`, { hint: 'setzt alle Depots zurück' })}
      </section>
    </div></div>
    <div class="card"><h2 class="card-h">Lage <span class="muted small">nur lesen</span></h2><div class="body"><dl class="kv">
      <dt>Saison</dt><dd>${int(A.ov.season.n)} · endet ${when(A.ov.season.endsAt)}</dd>
      <dt>Handelstag</dt><dd>${int(A.ov.day)}</dd>
      <dt>Leitzins</dt><dd>${num(m.rate, 2)} %</dd>
      <dt>Inflation</dt><dd>${num(m.inflation, 1)} %</dd>
      <dt>Stimmung</dt><dd>${num((m.sentiment ?? 0) * 100, 0)}</dd>
      <dt>Szenario</dt><dd>${esc(A.ov.scenario?.title ?? '–')}</dd>
      <dt>Auswertung</dt><dd>${A.ov.newsAnalysis?.mode === 'llm' ? 'Sprachmodell + Regelwerk' : 'Regelwerk'}</dd>
    </dl></div></div></div>`;
}

// ================================================================ Rivalen
const MIND_KIND = { view: 'Lagebild', comment: 'Kommentar' };
function mindHtml(r) {
  const m = r.mind;
  if (!m) return '';
  if (!m.on) return `<p class="small"><b>Sprachmodell:</b> aus – ${esc(m.reason ?? 'ausgeschaltet')}. Die Rivalen spielen nach ihren Regeln.</p>`;
  const s = m.stats ?? {};
  return `<h3 class="h4">Sprachmodell</h3>
    <p class="small">Anfragen diese Stunde: <b>${int(m.used)}</b> von ${int(m.limit)} · erfolgreich ${int(s.ok)} · fehlgeschlagen ${int(s.failed)}${s.lastMs ? ` · zuletzt ${int(s.lastMs)} ms` : ''}${s.lastError ? ` · letzter Fehler: <span class="down">${esc(s.lastError)}</span>` : ''}</p>
    ${m.log?.length ? `<details><summary class="small">Letzte Gedanken und Texte (${int(m.log.length)})</summary><ul class="plain small">${m.log.map((l) => `<li><span class="muted">${when(l.ts)} · ${esc(l.name)} · ${esc(MIND_KIND[l.kind] ?? l.kind)}:</span> ${esc(l.text)}</li>`).join('')}</ul></details>` : ''}`;
}
function rivalsHtml() {
  const r = A.ov.rivals;
  if (!r) return '';
  return `<div class="card"><h2 class="card-h">Rivalen (computergesteuert)</h2><div class="body">
    <p class="small">Aktiv: <b>${int(r.list.filter((x) => x.active).length)}</b> · gewünscht: ${int(r.desired)} · Menschen (letzte 7 Tage): ${int(r.humans)}.
      Anzahl, Auffüllen, Ligen und Verhalten stellst du unter <button type="button" class="btn ghost small" data-goto="settings" data-gocat="rivals">Einstellungen → Rivalen</button> ein.</p>
    ${r.list.length ? `<div class="scroll-x"><table><thead><tr><th>Rivale</th><th>Charakter</th><th>Status</th><th class="num">Rendite</th><th class="num">Trades</th><th>Partei</th></tr></thead><tbody>
      ${r.list.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.title)}</td><td>${x.active ? (x.inBattle ? '<span class="badge-s earn">im Battle</span>' : '<span class="online">● aktiv</span>') : '<span class="muted">pausiert</span>'}</td>
        <td class="num">${chg(x.returnPct)}</td><td class="num">${int(x.trades)}</td><td>${esc(x.party ?? '–')}</td></tr>${x.view?.note ? `<tr class="sub-row"><td colspan="6" class="small muted">${icon('chat')} ${esc(x.view.note)} <span class="muted">· Stimmung ${num(x.view.mood, 1)} · Risiko ${num(x.view.risk, 1)}${Object.keys(x.view.sectors ?? {}).length ? ` · ${esc(Object.entries(x.view.sectors).map(([k, v]) => `${A.ov.sectors?.[k] ?? k} ${v > 0 ? '+' : ''}${num(v, 1)}`).join(', '))}` : ''}${Object.keys(x.view.assets ?? {}).length ? ` · ${esc(Object.entries(x.view.assets).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${num(v, 1)}`).join(', '))}` : ''}</span></td></tr>` : ''}`).join('')}</tbody></table></div>` : '<p class="muted">Noch keine Rivalen angelegt.</p>'}
    ${mindHtml(r)}
    ${r.removed?.length ? `<p class="small">${int(r.removed.length)} gelöschte Rivalen werden nicht neu angelegt. <button type="button" class="btn ghost small" data-a="rivalsRestore">Wieder zulassen</button></p>` : ''}
    <p class="muted small">Rivalen löschen, zurücksetzen oder sperren: unter „Spieler“ (Kennzeichen „KI“).</p>
  </div></div>`;
}

/** Laufende und letzte Abspaltungen/Fusionen (Übersicht) */
function corpActionsAdmin(ca) {
  const sp = ca.spinoff ?? {}, mg = ca.merger ?? {};
  const rows = [
    ...(sp.pending ?? []).map((x) => `Abspaltung ${esc(x.parent)} → ${esc(x.name)} (${esc(x.symbol)}), ${int(x.ratio)} : 1, Stichtag ${dl(x.recordDay)}`),
    ...(mg.deals ?? []).map((d) => `Fusion ${esc(d.buyer)} ← ${esc(d.target)}, ${num(d.ratio, 3)} je Aktie, ${d.stage === 'vote' ? `HV ${dl(d.voteDay)}` : 'HV zugestimmt'}, Vollzug ${dl(d.endDay)} (Chance ${Math.round(d.p * 100)} %)`),
  ];
  const past = [...(sp.history ?? []).slice(0, 3).map((h) => `${esc(h.parent)} → ${esc(h.symbol)} (${dl(h.day)}${h.status === 'done' ? '' : ', abgebrochen'})`), ...(mg.history ?? []).slice(0, 3).map((h) => `${esc(h.target)} → ${esc(h.buyer)} (${dl(h.day)}, ${h.status === 'done' ? 'vollzogen' : 'gescheitert'})`)];
  return `${rows.length ? `<ul class="plain small">${rows.map((r) => `<li>${r}</li>`).join('')}</ul>` : '<p class="muted small">Keine Abspaltung oder Fusion angekündigt.</p>'}${past.length ? `<p class="muted small">Zuletzt: ${past.join(' · ')}</p>` : ''}`;
}

// ================================================================ Wirtschaft & Politik
function econHtml() {
  const scs = Object.entries(A.ov.scenarios ?? {});
  const stocks = A.ov.stockSymbols ?? A.ov.symbols ?? [];
  const opts = (list, sel) => list.map((s) => `<option ${s === sel ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const gv = A.ov.government;
  const b = gv?.budget ?? {};
  const short = (id) => gv?.parties?.find((p) => p.id === id)?.short ?? id;
  const offers = A.ov.corporate?.offers ?? [];
  const trials = A.ov.corporate?.trials ?? [];
  return `<div class="adm-econ">
    <div class="card"><h2 class="card-h">Wirtschaft &amp; Politik</h2><div class="body">
      <section class="adm-sec"><h3 class="adm-sec-h">Saison</h3><div class="adm-tiles">
        <div class="adm-tile wide"><h4>Szenario</h4>
          <p class="small">Aktuell: <b>${esc(A.ov.scenario?.title ?? '–')}</b></p>
          <div class="adm-f"><label for="scSel">Neues Szenario</label><select id="scSel">${scs.map(([k, v]) => `<option value="${esc(k)}" ${k === A.ov.scenario?.id ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}</select></div>
          <p class="muted small" id="scDesc">${esc(A.ov.scenarios?.[A.ov.scenario?.id]?.desc ?? scs[0]?.[1]?.desc ?? '')}</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="scenario">Sofort anwenden …</button></div></div>
        <div class="adm-tile"><h4>Parlamentswahl</h4>
          <p class="muted small">Regulär zur Mitte jeder zweiten Saison${gv?.election && !gv.election.done ? ` (nächste: Saison ${gv.election.season ?? '–'}, ${when(gv.election.at)})` : ''}. Eine Wahl jetzt gilt als Neuwahl: Die nächste reguläre Wahl folgt zwei Saisons später.</p>
          <div class="adm-go"><button type="button" class="btn sell" data-a="election">Wahl jetzt abhalten …</button></div></div>
      </div></section>
      <section class="adm-sec"><h3 class="adm-sec-h">Unternehmen</h3>
        <div class="adm-status">${A.ov.corpActions ? corpActionsAdmin(A.ov.corpActions) : ''}
          ${A.ov.splits?.pending?.length ? `<p class="muted small">Angekündigte Splits: ${A.ov.splits.pending.map((x) => `${esc(x.symbol)} ${int(x.num)}:${int(x.den)} (${dl(x.day)})`).join(' · ')}</p>` : ''}
          ${A.ov.delisted?.length ? `<p class="muted small">Zuletzt eingestellt: ${A.ov.delisted.slice(0, 5).map((d) => `${esc(d.symbol)} (${dl(d.day)}, ${esc({ insolvency: 'Insolvenz', takeover: 'Squeeze-out', squeeze: 'Squeeze-out (Spieler)', admin: 'Spielleitung', merger: 'Fusion' }[d.reason] ?? d.reason)}, ${eur(d.price)})`).join(' · ')}</p>` : ''}</div>
        <div class="adm-tiles">
        <div class="adm-tile"><h4>Maßnahme für eine Aktie</h4>
          <div class="adm-f"><label for="corpSym">Aktie</label><select id="corpSym">${opts(stocks)}</select></div>
          <div class="adm-go start"><button type="button" class="btn ghost" data-a="capitalIncrease">Kapitalerhöhung</button>
            <button type="button" class="btn ghost" data-a="buyback">Aktienrückkauf</button>
            <button type="button" class="btn ghost" data-a="trial">Studie ankündigen</button>
            <button type="button" class="btn ghost" data-a="agm">Hauptversammlung einberufen</button></div>
          <div class="adm-danger"><button type="button" class="btn sell" data-a="delist">Von der Börse nehmen …</button></div></div>
        <div class="adm-tile"><h4>Aktiensplit</h4><p class="muted small">Gilt für die Aktie aus „Maßnahme für eine Aktie“.</p>
          <div class="adm-f"><label for="splitRatio">Verhältnis</label><select id="splitRatio"><option value="auto">automatisch (nach Kurs)</option>${['2:1', '3:1', '4:1', '5:1', '10:1', '1:5', '1:10', '1:20'].map((r) => `<option value="${r}">${r}${r.startsWith('1:') ? ' (Zusammenlegung)' : ''}</option>`).join('')}</select></div>
          <div class="adm-f"><label for="splitMode">Zeitpunkt</label><select id="splitMode"><option value="now">sofort (sonst zum nächsten Handelsbeginn)</option><option value="announce">ankündigen (Vorlauf laut Einstellungen)</option></select></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="split">Split jetzt …</button></div></div>
        <div class="adm-tile"><h4>Übernahmeangebot</h4>
          <div class="adm-f"><label for="toTarget">Ziel</label><select id="toTarget">${opts(stocks)}</select></div>
          <div class="adm-f"><label for="toBidder">Bieter</label><select id="toBidder"><option value="">automatisch</option>${opts(stocks)}</select></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="takeover">Angebot auslösen</button></div></div>
        <div class="adm-tile"><h4>Fusion (Aktientausch)</h4>
          <div class="adm-f"><label for="mgTarget">Ziel</label><select id="mgTarget"><option value="">automatisch</option>${opts(stocks)}</select></div>
          <div class="adm-f"><label for="mgBuyer">Käufer</label><select id="mgBuyer"><option value="">automatisch</option>${opts(stocks)}</select></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="merger">Fusion ankündigen</button></div></div>
        <div class="adm-tile"><h4>Abspaltung</h4>
          <div class="adm-f"><label for="spSym">Konzern</label><select id="spSym"><option value="">automatisch</option>${opts(stocks)}</select></div>
          <div class="adm-f2"><div class="adm-f"><label for="spName">Name der Tochter</label><input id="spName" maxlength="40" placeholder="automatisch"></div>
            <div class="adm-f"><label for="spRatio">Verhältnis</label><select id="spRatio"><option value="">automatisch</option>${[1, 2, 3, 4, 5, 8, 10, 20].map((n) => `<option value="${n}">${n} : 1</option>`).join('')}</select></div></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="spinoff">Abspaltung ankündigen</button></div></div>
        <div class="adm-tile"><h4>Börsengang</h4>
          <div class="adm-f"><label for="ipoSector">Branche</label><select id="ipoSector"><option value="">automatisch</option>${Object.entries(A.ov.sectors ?? {}).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select></div>
          <div class="adm-f"><label for="ipoName">Name</label><input id="ipoName" maxlength="40" placeholder="automatisch"></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="ipo">Börsengang ankündigen</button></div></div>
        ${A.ov.stories ? `<div class="adm-tile"><h4>Firmengeschichte</h4>
          <div class="adm-f"><label for="styPick">Firma</label><select id="styPick">${A.ov.stories.list.map((x) => `<option value="${esc(x.symbol)}">${esc(x.symbol)} – ${esc(x.name)} (${x.by === 'ki' ? 'KI' : 'Vorlage'}${x.pending ? ', wird geschrieben' : ''})</option>`).join('')}</select></div>
          <p class="muted small">${int(A.ov.stories.ki)} KI-Fassungen, ${int(A.ov.stories.vorlage)} Vorlagen. Ersetzt sofort durch eine Vorlage; mit Sprachmodell folgt eine KI-Fassung.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="storyRewrite">Geschichte neu schreiben …</button></div></div>` : ''}
      </div></section>
      <section class="adm-sec"><h3 class="adm-sec-h">Rohstoffe &amp; Krypto</h3><div class="adm-tiles">
        <div class="adm-tile"><h4>Ölschock</h4>
          <div class="adm-f"><label for="oilSize">Stärke: <b id="oilSizeV">+0,15</b> <small class="muted">(+ = knapper/teurer, − = mehr Förderung)</small></label><input id="oilSize" type="range" min="-0.5" max="0.5" step="0.05" value="0.15"></div>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="oilShock">Ölschock auslösen</button></div></div>
        <div class="adm-tile"><h4>Weitere Marktereignisse</h4>
          <p class="muted small">Zufälliges Ereignis am jeweiligen Markt.</p>
          <div class="adm-go"><button type="button" class="btn ghost" data-a="gasEvent">Erdgas</button>
            <button type="button" class="btn ghost" data-a="cryptoEvent">WiboCoin</button></div></div>
      </div></section>
    </div></div>
    <div class="card"><h2 class="card-h">Regierung &amp; Haushalt <span class="muted small">nur lesen</span></h2><div class="body">
      ${gv ? `<dl class="kv">
        <dt>Koalition</dt><dd>${gv.coalition ? `${gv.coalition.parties.map((id) => esc(short(id))).join('/')} (${int(gv.coalition.seats)} von ${int(gv.seatsTotal)} Sitzen)` : 'keine Mehrheit'}</dd>
        <dt>Regierungschef/in</dt><dd>${esc(gv.coalition?.head ?? '–')}</dd>
        <dt>Sitze</dt><dd>${gv.parties.filter((p) => p.seats).map((p) => `${esc(p.short)} ${int(p.seats)}`).join(' · ')}</dd>
        <dt>Spielerparteien</dt><dd>${gv.parties.filter((p) => !p.npc).map((p) => `${esc(p.short)} (${int(p.members)})`).join(', ') || 'keine'}</dd>
        <dt>Wahl</dt><dd>${gv.election?.done ? 'abgehalten' : `${when(gv.election?.at)} · ${int(gv.election?.voters)} ${plural(gv.election?.voters, 'Stimme', 'Stimmen')}`}</dd>
        <dt>Misstrauensvotum</dt><dd>${gv.noConfidence ? `läuft bis ${when(gv.noConfidence.endsAt)} (${esc((gv.noConfidence.alt ?? []).join('/'))})` : 'keins'}</dd>
        <dt>Schulden</dt><dd>${num(b.debt, 1)} % des BIP</dd>
        <dt>Defizit</dt><dd>${num(b.deficit, 2)} % (strukturell ${num(b.structural, 2)} %)</dd>
        <dt>Rating</dt><dd>${esc(b.rating ?? '–')}${b.crisis ? ' <span class="badge-s short">Haushaltskrise</span>' : ''}</dd>
        <dt>Risikoaufschlag</dt><dd>${num(b.riskPremium, 2)} Pp.</dd>
        <dt>Lobbyspenden</dt><dd>${int(gv.lobby?.length)} Einträge</dd>
      </dl>` : '<p class="muted">Keine Daten.</p>'}
      <h3 class="h4">Laufende Unternehmensereignisse</h3>
      ${offers.length || trials.length ? `<ul class="plain">${offers.map((o) => `<li>Übernahme ${esc(o.bidder)} → ${esc(o.target)}: ${eur(o.price)} (${frac(o.probability, 0)}, noch ${int(o.daysLeft)} T, ${int(o.tenderedTotal)} St. angedient)</li>`).join('')}
        ${trials.map((t) => `<li>Studie ${esc(t.drug)} (${esc(t.symbol)}): ${dl(t.day)}, ${frac(t.p, 0)}</li>`).join('')}</ul>` : '<p class="muted small">Keine.</p>'}
    </div></div></div>`;
}

// ================================================================ Turniere
const durLabel = (m) => (m >= 1440 ? `${num(m / 1440, m % 1440 ? 1 : 0)} ${plural(num(m / 1440, m % 1440 ? 1 : 0), 'Tag', 'Tage')}` : m >= 60 ? `${num(m / 60, m % 60 ? 1 : 0)} Std.` : `${m} Min.`);
const localInput = (ts) => { const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60_000); return d.toISOString().slice(0, 16); };

export async function loadTours() {
  try { A.tours = (await api('/api/action/tournaments', { method: 'POST', body: {} })).tournaments; } catch (e) { toast(e.message, 'err'); return; }
  if (A.sec === 'control') refreshHead();
  const el = $('#tourAdmin');
  if (!el) return;
  const modes = Object.entries(A.tours.modes ?? {});
  const list = A.tours.list.length ? `<div class="scroll-x"><table><thead><tr><th>Turnier</th><th>Status</th><th class="num">Spieler</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>
      ${A.tours.list.map((t) => `<tr><td><b>${esc(t.name)}</b><small class="block muted">${esc(t.modeName)} · ${esc(durLabel(t.durationMin))}${t.status === 'signup' ? ` · bis ${when(t.signupEndsAt)}` : ''}${t.winnerName ? ` · Sieger ${esc(t.winnerName)}` : ''}</small></td>
        <td>${esc(T_STATUS[t.status] ?? t.status)}${t.status === 'running' ? ` <small class="muted">(${esc(t.rounds[t.round]?.name ?? '')})</small>` : ''}</td><td class="num">${int(t.count)} / ${int(t.size)}</td>
        <td><div class="row-actions">${t.status === 'signup' ? `<button type="button" class="btn ghost small" data-a="tourStart" data-id="${esc(t.id)}" data-name="${esc(t.name)}">Jetzt starten</button>` : ''}${['signup', 'running'].includes(t.status) ? `<button type="button" class="btn sell small" data-a="tourCancel" data-id="${esc(t.id)}" data-name="${esc(t.name)}">Absagen</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Noch keine Turniere.</p>';
  // Liste oben (Status zuerst), darunter das Formular als Kachel: Felder mit Beschriftung oben, kurze Felder nebeneinander
  el.innerHTML = `<section class="adm-sec"><h3 class="adm-sec-h">Turniere</h3>${list}</section>
    <section class="adm-sec"><h3 class="adm-sec-h">Neues Turnier</h3>
    <form id="tourForm" class="adm-tile adm-form">
      <div class="adm-row">
        <div class="adm-f"><label for="tName">Name</label><input id="tName" maxlength="40" required minlength="3" placeholder="z. B. Herbstpokal"></div>
        <div class="adm-f"><label for="tMode">Battle-Modus</label><select id="tMode">${modes.map(([k, m]) => `<option value="${esc(k)}" title="${esc(m.desc)}" ${k === 'arena' ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
      </div>
      <div class="adm-row">
        <div class="adm-f"><label for="tSize">Teilnehmer</label><select id="tSize">${A.tours.sizes.map((n) => `<option value="${n}" ${n === 8 ? 'selected' : ''}>${n} Spieler</option>`).join('')}</select></div>
        <div class="adm-f"><label for="tDur">Rundendauer</label><select id="tDur">${A.tours.durations.map((d, i) => `<option value="${d}" ${i === 1 ? 'selected' : ''}>${esc(durLabel(d))}</option>`).join('')}</select></div>
        <div class="adm-f"><label for="tEnd">Anmeldeschluss</label><input id="tEnd" type="datetime-local" value="${localInput(Date.now() + 3_600_000)}"></div>
      </div>
      <details class="adm-help"><summary>Die Battle-Modi im Überblick</summary><ul class="plain small">${modes.map(([, m]) => `<li><b>${esc(m.name)}</b>: ${esc(m.desc)}</li>`).join('')}</ul></details>
      <div class="adm-go"><span class="muted small adm-go-note">Wöchentliche Turniere lassen sich unter ${goSet('players', 'Einstellungen → Turniere')} automatisch anlegen.</span><button type="submit" class="btn">Turnier anlegen</button></div>
    </form></section>`;
}

// ================================================================ Logo-Pool
let marks = null;       // Übersicht vom Server (markpool.js)
let markN = 0;
const MK_STATUS = { used: 'vergeben', locked: 'gesperrt', free: 'frei', fixed: 'fest' };
/** Logo als Inline-SVG mit eigenem Verweis-Präfix (die Admin-Seite hat kein Logo-Sprite) */
const markPic = (sym, o, size = 40, name = '') => `<svg class="mk-pic" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${glossSvg(sym, name, `mk_g${++markN}_`, o)}</svg>`;
let markFilter = 'all';  // Filter im Pool: all | free | used | locked
const MK_FILTERS = [['all', 'Alle'], ['free', 'Frei'], ['used', 'Vergeben'], ['locked', 'Gesperrt']];
export async function loadMarks() {
  try { marks = await api('/api/admin/marks'); } catch (e) { toast(e.message, 'err'); return; }
  drawMarks();
}
/** Neu zeichnen und dabei aufgeklappte Branchen offen lassen */
function drawMarks(focusFilter = false) {
  const el = $('#marksAdmin');
  if (!el || !marks) return;
  const open = new Set([...el.querySelectorAll('details.mk-sec[open]')].map((d) => d.dataset.sec));
  el.innerHTML = marksHtml(open);
  if (focusFilter) el.querySelector(`[data-a="mkFilter"][data-f="${markFilter}"]`)?.focus();
}
export function setMarkFilter(f) {
  if (!MK_FILTERS.some(([k]) => k === f)) return;
  markFilter = f;
  drawMarks(true);
}
function marksHtml(open = new Set()) {
  const m = marks;
  const used = m.pool.filter((x) => x.status === 'used').length, locked = m.pool.filter((x) => x.status === 'locked').length;
  const cnt = { all: m.pool.length, free: m.pool.length - used - locked, used, locked };
  const firmRows = m.firms.map((f) => `<tr><td>${markPic(f.symbol, { mark: f.mark, sector: f.sector }, 28, f.name)}</td><td><b>${esc(f.name)}</b><small class="block muted">${esc(f.symbol)} · ${esc(f.sectorName)}${f.day ? ` · seit ${dl(f.day)}` : ''}</small></td>
    <td>${f.mark ? `<code>${esc(f.mark)}</code>` : '<span class="badge-s">Generator</span>'}</td>
    <td><button type="button" class="btn ghost small" data-a="markPick" data-sym="${esc(f.symbol)}">Andere Marke …</button></td></tr>`).join('');
  const tile = (pic, label, status, sub, title = '') => `<li class="mk-tile mk-${status}"${title ? ` title="${esc(title)}"` : ''}>${pic}<span class="mk-key">${esc(label)}</span><span class="mk-st">${esc(MK_STATUS[status])}</span>${sub ? `<small>${sub}</small>` : ''}</li>`;
  // Je Branche einklappbar: Kopf mit Zählern und Füllbalken; mit Filter nur passende Marken, Branchen ohne Treffer entfallen
  const bySec = POOL_SECTORS.map((sec) => {
    const all = m.pool.filter((x) => x.sector === sec);
    const list = markFilter === 'all' ? all : all.filter((x) => x.status === markFilter);
    if (!list.length && markFilter !== 'all') return '';
    const info = m.sectors[sec];
    const nUsed = all.filter((x) => x.status === 'used').length, nLocked = all.filter((x) => x.status === 'locked').length;
    const total = Math.max(1, info?.total ?? all.length);
    const isOpen = markFilter !== 'all' || open.has(sec);
    return `<details class="mk-sec" data-sec="${esc(sec)}" ${isOpen ? 'open' : ''}><summary><span class="mk-sec-n">${esc(info?.name ?? sec)}</span>
        <span class="mk-sec-c small"><span class="up">${int(info?.free ?? 0)} frei</span>${nUsed ? ` · <span class="mk-c-used">${int(nUsed)} vergeben</span>` : ''}${nLocked ? ` · <span class="gold-t">${int(nLocked)} gesperrt</span>` : ''} <span class="muted">von ${int(info?.total ?? all.length)}</span></span>
        <span class="mk-sec-bar" aria-hidden="true"><i class="u" style="width:${((nUsed / total) * 100).toFixed(1)}%"></i><i class="l" style="width:${((nLocked / total) * 100).toFixed(1)}%"></i></span></summary>
      <ul class="mk-grid">${list.map((x) => tile(markPic('X', { mark: x.key }, 32), `Nr. ${x.key.split('-').pop()}`, x.status,
        x.status === 'used' ? `an ${esc(x.name)} (${esc(x.symbol)})` : x.status === 'locked' ? `bis ${dl(x.until)}${x.lastName ? ` · zuletzt ${esc(x.lastName)}` : ''}` : x.lastName ? `zuletzt ${esc(x.lastName)}` : '')).join('')}</ul></details>`;
  }).join('');
  const fixed = MARK_SYMBOLS.map((sym) => tile(markPic(sym, {}, 32), sym, 'fixed', '')).join('');
  const filters = MK_FILTERS.map(([k, l]) => `<button type="button" class="btn ghost small" data-a="mkFilter" data-f="${k}" aria-pressed="${k === markFilter}">${esc(l)} <span class="muted">${int(cnt[k])}</span></button>`).join('');
  return `<div class="adm-status"><p class="small">Heute ist ${esc(dayLbl(m.day, { wd: true }))} · <b>${int(cnt.free)}</b> frei · <b>${int(used)}</b> vergeben · <b>${int(locked)}</b> gesperrt (von ${int(m.pool.length)} Marken).</p>
      <details class="adm-help"><summary>So funktioniert der Pool</summary><p class="small">Jeder Börsenneuling bekommt eine freie Marke seiner Branche; zwei gelistete Firmen tragen nie dieselbe. Geht eine Firma von der Börse, ist ihre Marke
      <b>${int(m.lockDays)} Handelstage</b> gesperrt (${goSet('corp', 'Einstellungen → Börsengänge')}). Ist der Pool einer Branche leer, erzeugt das Spiel ein Logo aus Branchenfarbe, Branchensymbol und Anfangsbuchstabe.</p></details></div>
    <section class="adm-sec"><h3 class="adm-sec-h">Börsenneulinge</h3>
    ${m.firms.length ? `<div class="scroll-x"><table class="mk-firms"><thead><tr><th><span class="sr">Logo</span></th><th>Firma</th><th>Marke</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${firmRows}</tbody></table></div>` : '<p class="muted">Noch keine Börsenneulinge.</p>'}</section>
    <section class="adm-sec"><h3 class="adm-sec-h">Pool nach Branche</h3>
      <div class="mk-filter" role="group" aria-label="Marken filtern">${filters}</div>
      <p class="muted small">${markFilter === 'all' ? 'Branche anklicken, um ihre Marken zu sehen.' : `Nur ${esc(MK_FILTERS.find(([k]) => k === markFilter)[1].toLowerCase())}e Marken.`}</p>
      ${bySec || '<p class="muted">Keine Marken mit diesem Status.</p>'}
    <details class="mk-fixed"><summary class="small">Feste Marken der Startfirmen und Anlageklassen (${int(MARK_SYMBOLS.length)})</summary><ul class="mk-grid">${fixed}</ul></details></section>`;
}
/** Andere freie Marke für einen Börsenneuling wählen (eigene Branche zuerst) */
export function markPick(sym) {
  const f = marks?.firms.find((x) => x.symbol === sym);
  if (!f) return;
  const free = marks.pool.filter((x) => x.status === 'free');
  const own = free.filter((x) => x.sector === f.sector), other = free.filter((x) => x.sector !== f.sector);
  const btn = (x) => `<button type="button" class="mk-opt" data-key="${esc(x.key)}" aria-label="Marke ${esc(x.key)} (${esc(marks.sectors[x.sector]?.name ?? x.sector)})">${markPic('X', { mark: x.key }, 44)}<small>${esc(x.key.replace(/^p-/, ''))}</small></button>`;
  const { el, close } = openModal(`<h2>Marke für ${esc(f.name)}</h2>
    <p class="small muted">Aktuell: ${f.mark ? esc(f.mark) : 'Generator-Logo'}. Die bisherige Marke wird sofort wieder frei.</p>
    <h3 class="h4">${esc(f.sectorName)}</h3>${own.length ? `<div class="mk-opts">${own.map(btn).join('')}</div>` : '<p class="muted small">Keine freie Marke in dieser Branche.</p>'}
    ${other.length ? `<details><summary class="small">Andere Branchen (${int(other.length)})</summary><div class="mk-opts">${other.map(btn).join('')}</div></details>` : ''}`, { wide: true, label: `Marke für ${f.name}` });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('.mk-opt');
    if (!b) return;
    close();
    action('mark', { value: { symbol: sym, key: b.dataset.key } }, `${f.name} trägt jetzt ${b.dataset.key}.`);   // lädt Übersicht und Logos neu
  });
}

// ================================================================ Spielerfirmen (firm.js)
let firms = null;
const F_STATUS = { startup: 'nicht notiert', ipo: 'Zeichnung', listed: 'notiert', closed: 'beendet' };
const F_END = {
  aufgeloest: 'aufgelöst', insolvenz: 'insolvent', delisted: 'von der Börse genommen', admin: 'von der Spielleitung beendet',
  uebernahme: 'übernommen', fusion: 'Fusion', rueckzug: 'Rückzug von der Börse', neustart: 'beim Neuaufsetzen aufgelöst',
};
const mioA = (x) => (Number.isFinite(x) ? `${num(x / 1e6, 1)} Mio. €` : '–');
export async function loadFirmsAdmin() {
  try { firms = await api('/api/admin/firms'); } catch (e) { toast(e.message, 'err'); return; }
  const el = $('#firmsAdmin');
  if (el) el.innerHTML = firmsHtml();
}
/** Schattenbuchhaltung (firmacc.js, ab Stufe 1): Hauptbuch gegen heutige Bilanz je Firma */
function accAdmHtml(f) {
  const list = f.firms.filter((x) => x.acc);
  if (!list.length) return f.accStage ? '<p class="muted small">Buchhaltung Stufe ' + int(f.accStage) + ': noch kein Hauptbuch eröffnet (spätestens zum nächsten Handelstag).</p>' : '';
  const pair = (p) => (p ? `${mioA(p[0])}<small class="block muted">heute ${mioA(p[1])}${Math.abs(p[0] - p[1]) >= 1 ? ` · Δ ${mioA(p[0] - p[1])}` : ''}</small>` : '–');
  const rows = list.map((x) => {
    const a = x.acc, c = a.cmp;
    return `<tr><td><b>${esc(x.symbol)}</b><small class="block muted">${esc(x.name)} · seit Tag ${int(a.opened)} · ${int(a.quarters)} ${plural(a.quarters, 'Abschluss', 'Abschlüsse')}</small></td>
      <td class="num">${pair(c.eq)}</td><td class="num">${pair(c.cash ?? c.assets)}</td><td class="num">${pair(c.debt)}</td>
      <td class="num">${mioA(c.av)}</td><td class="num">${mioA(c.nwc)}</td><td class="num">${a.N != null ? int(a.N) : '–'}</td>
      <td class="small">${a.issues.length || a.err ? `<b class="down">${esc([...a.issues, ...(a.err ? [`${a.err} Fehler in Haken`] : [])].join('; '))}</b>` : 'in Ordnung'}${a.last ? `<small class="block muted">${esc(a.last.label ?? '')}: Ergebnis ${mioA(a.last.ni)}, Umsatz ${mioA(a.last.erl)}, Kasse ${mioA(a.last.kasse)}</small>` : ''}</td></tr>`;
  }).join('');
  return `<section class="adm-sec"><h3 class="adm-sec-h">Schattenbuchhaltung (Stufe ${int(f.accStage)})</h3>
    <p class="muted small">Hauptbuch mit doppelter Buchführung neben der heutigen Rechnung – ohne Wirkung auf Kurs, Konsens und Bilanz. Eigenkapital muss gleich sein; Kasse, Schulden, Sachanlagen und Umlaufvermögen zeigen, wie die Firma mit echter Buchführung dastünde (docs/FIRMA-BUCHHALTUNG.md).</p>
    <div class="scroll-x"><table><thead><tr><th>Firma</th><th class="num">Eigenkapital</th><th class="num">Kasse</th><th class="num">Schulden</th><th class="num">Sachanlagen</th><th class="num">Umlauf netto</th><th class="num">Mitarb.</th><th>Prüfung</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}
function firmsHtml() {
  const f = firms;
  const rows = f.firms.map((x) => `<tr><td><b>${esc(x.name)}</b><small class="block muted">${esc(x.symbol)} · ${esc(x.sector)} · gegründet ${(dl(x.foundedDay))}${x.ipoDay ? ` · Börse seit ${(dl(x.ipoDay))}` : ''}</small></td>
    <td>${esc(x.founder)}${x.rival ? ' <span class="badge-s">Rivale</span>' : ''}<small class="block muted">${int(x.holders)} Inhaber${x.bot ? ` · Strategie ${esc(x.bot)}` : ''}</small></td>
    <td>${esc(F_STATUS[x.status] ?? x.status)}${x.ended ? `<small class="block muted">${esc(F_END[x.ended.reason] ?? x.ended.reason)} (${(dl(x.ended.day))})</small>` : ''}</td>
    <td class="num">${eur(x.paid, 0)}</td><td class="num">${eur(x.stake, 0)}</td><td class="num">${x.mcap != null ? mioA(x.mcap) : mioA(x.book)}</td><td>${esc(x.rating ?? '–')}</td>
    <td class="num">${int(x.reports)}</td><td class="num">${num(x.trust, 2)}${x.misses ? `<small class="block muted">${int(x.misses)} verfehlt</small>` : ''}</td><td class="num">${int(x.dd)}${x.adhoc || x.notices || x.scandals ? `<small class="block muted">${int(x.adhoc)} Ad-hoc · ${int(x.notices)} Hinweise${x.scandals ? ` · ${int(x.scandals)} Skandale` : ''}</small>` : ''}</td>
    <td class="small">${x.ctl ? `${int(x.ctl.projects)} Proj. · ${int(x.ctl.launches)} eingef.${x.ctl.crisis ? ` · <b class="down">${esc(x.ctl.crisis)}</b>` : ''}<small class="block muted">Stimmung ${int(x.ctl.mood)} · Marke ${int(x.ctl.brand)} · ${int(x.ctl.sites)} ${plural(x.ctl.sites, 'Standort', 'Standorte')} · ${int(x.ctl.hedges)} Absich.${x.ctl.bonds ? ` · Anleihen ${eur(x.ctl.bonds, 0)}` : ''}${x.ctl.subsidy ? ` · Förderung ${esc(x.ctl.subsidy)}` : ''}${x.ctl.supply || x.ctl.jv ? ` · ${int(x.ctl.supply)} Lieferv. · ${int(x.ctl.jv)} JV` : ''} · Buchungen ${eur(x.ctl.ctlBook, 0)}${x.ctl.depth ? ` · ${int(x.ctl.depth.products)} Produkte · ${int(x.ctl.depth.keys)} Schlüsselp. · ${int(x.ctl.depth.miles)} Meilenst.${x.ctl.depth.share != null ? ` · Marktanteil ${num(x.ctl.depth.share * 100, 1)} %` : ''}${scRolesTxt(x.ctl.depth.sc)}` : ''}</small>` : '–'}</td>
    <td>${x.status === 'startup' || x.status === 'listed' ? `<button type="button" class="btn sell small" data-a="firmClose" data-id="${esc(x.id)}" data-name="${esc(x.name)}" data-listed="${x.status === 'listed' ? '1' : ''}">Beenden …</button>` : ''}</td></tr>`).join('');
  const listed = f.firms.filter((x) => x.status === 'listed');
  const active = f.firms.filter((x) => x.status === 'startup' || x.status === 'listed');
  const tiles = `<section class="adm-sec"><h3 class="adm-sec-h">Notierte Firmen &amp; Rivalen</h3><div class="adm-tiles adm-tiles-s">
      <div class="adm-tile"><h4>Notierte Firma beenden</h4>
        <div class="adm-f"><label for="fcPick">Firma</label><select id="fcPick">${listed.length ? listed.map((x) => `<option value="${esc(x.id)}" data-name="${esc(x.name)}">${esc(x.symbol)} – ${esc(x.name)}</option>`).join('') : '<option value="">keine notierte Firma</option>'}</select></div>
        <p class="muted small">Die Börse nimmt die Aktie zum letzten Kurs vom Markt; die Gründer erhalten ihren Beteiligungswert.</p>
        <div class="adm-go"><button type="button" class="btn ghost adm-danger" data-a="firmCloseListed"${listed.length ? '' : ' disabled'}>Beenden …</button></div></div>
      <div class="adm-tile"><h4>Rivalen als Gründer</h4>
        <p class="small">${int(f.firms.filter((x) => x.rival && x.status !== 'closed').length)} von höchstens ${int(f.rivalMax)} Rivalen-Firmen aktiv.</p>
        <div class="adm-go">${goSet('corp', 'Grenze einstellen')}</div></div>
      <div class="adm-tile"><h4>Krise auslösen</h4>
        <div class="adm-f"><label for="fkPick">Firma</label><select id="fkPick">${active.length ? active.map((x) => `<option value="${esc(x.id)}">${esc(x.symbol)} – ${esc(x.name)}${x.ctl?.crisis ? ' (in Krise)' : ''}</option>`).join('') : '<option value="">keine aktive Firma</option>'}</select></div>
        <div class="adm-f"><label for="fkKind">Art</label><select id="fkKind"><option value="">nach Lage der Firma</option>${(f.crisisKinds ?? []).map((k) => `<option value="${esc(k.id)}">${esc(k.title)}</option>`).join('')}</select></div>
        <p class="muted small">Der Vorstand hat die eingestellte Frist zum Reagieren; sonst gilt automatisch die schlechteste Option.</p>
        <div class="adm-go"><button type="button" class="btn ghost" data-a="firmCrisis"${active.length && f.ctlOn ? '' : ' disabled'}>Auslösen</button></div></div>
      <div class="adm-tile"><h4>Staatsauftrag ausschreiben</h4>
        <p class="small">${int(f.tenders?.open?.length ?? 0)} offen, ${int(f.tenders?.done?.length ?? 0)} vergeben.${f.tenders?.open?.length ? ` ${f.tenders.open.map((t) => `${esc(t.title)} (bis Tag ${int(t.due)})`).join(', ')}` : ''}</p>
        <div class="adm-go"><button type="button" class="btn ghost" data-a="firmTender"${f.ctlOn && active.length ? '' : ' disabled'}>Jetzt ausschreiben</button> ${goSet('corp', 'Einstellungen')}</div></div>
      <div class="adm-tile" id="fbTile"><h4>Firmenkauf prüfen/stoppen</h4>
        ${(f.buys ?? []).length ? `<ul class="small adm-buys">${f.buys.map((x) => `<li><b>${esc(x.buyer)}</b> → ${esc(x.target)} (${x.kind === 'ai' ? 'Computerfirma' : 'nicht notiert'}) · ${esc(mioA(x.total))} · Aufschlag ${esc(num(x.prem * 100, 0))} %${x.near ? ' · <b class="down">Freunde/Clan</b>' : ''}<small class="block muted">${esc(x.status)} · noch ${int(Math.max(0, x.left))} ${plural(Math.max(0, x.left), 'Handelstag', 'Handelstage')}</small></li>`).join('')}</ul>
        <div class="adm-f"><label for="fbPick">Kauf</label><select id="fbPick">${f.buys.map((x) => `<option value="${esc(x.id)}" data-label="${esc(`${x.buyer} → ${x.target}`)}">${esc(x.symbol)} → ${esc(x.target)}</option>`).join('')}</select></div>` : '<p class="muted small">Kein Firmenkauf in Prüfung oder Annahmefrist.</p>'}
        <p class="muted small">Startup-Käufe werden nach der Prüffrist vollzogen, Computerfirmen nach der Annahmefrist der Aktionäre. Stoppen beendet den Vorgang ohne Kosten; angediente Aktien bleiben im Depot.</p>
        <div class="adm-go"><button type="button" class="btn ghost adm-danger" data-a="firmBuyStop"${(f.buys ?? []).length ? '' : ' disabled'}>Stoppen …</button> ${goSet('corp', 'Grenzen')}</div></div>
      <div class="adm-tile"><h4>Fehlerkorrektur</h4>
        ${(() => {
          const items = active.flatMap((x) => (x.ctl?.undo ?? []).map((u) => ({ ...u, firm: x })));
          return `<div class="adm-f"><label for="fuPick">Firmenaktion</label><select id="fuPick">${items.length ? items.map((u) => `<option value="${esc(`${u.firm.id}|${u.kind}|${u.id}`)}" data-label="${esc(`${u.label} – ${u.firm.name}`)}">${esc(u.firm.symbol)} · ${esc(u.label)} · ${u.amount == null ? 'erstattet die Kosten zum heutigen Satz' : `${u.amount < 0 ? 'nimmt zurück' : 'erstattet'} ${Math.abs(u.amount) >= 1e5 ? `${esc(num(Math.abs(u.amount) / 1e6, 1))} Mio. €` : esc(eur(Math.abs(u.amount), 0))}`}</option>`).join('') : '<option value="">nichts Offenes</option>'}</select></div>
        <p class="muted small">Nur nach einem gemeldeten Spielfehler: nimmt eine Absicherung, ein Projekt, einen Standort, eine Schlüsselperson, eine Förderung oder eine Rückforderung zurück und gleicht die Firmenkasse aus (eine Förderung geht zurück an den Staat). Der Gründer wird benachrichtigt und kann die Aktion neu ausführen. Steht im Verlauf und im Audit-Log.</p>
        <div class="adm-go"><button type="button" class="btn ghost adm-danger" data-a="firmUndo"${items.length ? '' : ' disabled'}>Zurücknehmen …</button></div>`;
        })()}</div>
      ${pressAdmHtml(f.press)}
      <div class="adm-tile"><h4>Ruhmeshalle</h4>
        ${f.fame?.length ? `<ul class="small">${f.fame.map((e) => `<li>Saison ${int(e.season)}: ${esc(e.top[0]?.founder ?? '–')} (${esc(e.top[0]?.name ?? '')})</li>`).join('')}</ul>` : '<p class="muted small">Noch keine abgeschlossene Saison mit notierten Spielerfirmen.</p>'}</div>
    </div></section>`;
  return `<p class="small">Spieler gründen ab der eingestellten Stufe eigene Firmen (${goSet('corp', 'Einstellungen → Spielerfirmen')}). Diese Saison ${int(f.seasonUsed)} von ${int(f.maxPerSeason)} Gründungen, höchstens ${int(f.maxActive)} aktive Firmen${f.enabled ? '' : ' · <b>Gründungen abgeschaltet</b>'}.
    Beteiligungswert = Anteile × Kurs (vor dem Börsengang Buchwert) ÷ Maßstab. Beenden zahlt vor dem Börsengang den Buchwert abzüglich 5 % aus; notierte Firmen nimmt die Börse zum letzten Kurs vom Markt, die Gründer erhalten ihren Beteiligungswert.</p>
    ${tiles}
    ${accAdmHtml(f)}
    ${f.firms.length ? `<div class="scroll-x"><table><thead><tr><th>Firma</th><th>Gründer</th><th>Stand</th><th class="num">Einlagen</th><th class="num">Beteiligungen</th><th class="num">Wert</th><th>Note</th><th class="num">Quartale</th><th class="num">Vertrauen</th><th class="num">Eigengesch.</th><th>Steuerung</th><th><span class="sr">Aktionen</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">Noch keine Spielerfirmen.</p>'}
    ${f.log.length ? `<h3 class="h4">Verlauf</h3><ul class="small">${f.log.map((l) => `<li>${(dl(l.day))}: ${esc(l.text)}</li>`).join('')}</ul>` : ''}`;
}
/** Pressemitteilungen der Spielerfirmen moderieren (firminfo.js): gemeldete zuerst, löschen, Meldungen verwerfen, Firma sperren */
function pressAdmHtml(pr) {
  if (!pr) return '';
  const list = pr.list.slice(0, 8);
  return `<div class="adm-tile adm-press"><h4>Pressemitteilungen</h4>
    ${list.length ? `<ul class="small plain">${list.map((x) => `<li><b>${esc(x.symbol)}</b> ${esc(x.title)}${x.reports ? ` <span class="badge-s halt">${int(x.reports)}× gemeldet</span>` : ''}<small class="block muted">${esc(x.text)}</small>${x.ai && x.ai.flag !== 'ok' ? `<small class="block adm-ai-hint" id="fpAi-${esc(x.id)}">KI-Hinweis: <b>${esc(x.ai.label)}</b>${x.ai.why ? ` – ${esc(x.ai.why)}` : ''} <span class="muted">(nur Einschätzung, keine Sperre)</span></small>` : x.ai ? `<small class="block muted">KI-Vorprüfung: unbedenklich</small>` : ''}
      <span class="row-actions"><button type="button" class="btn sell small" data-a="firmPressAdm" data-op="delete" data-id="${esc(x.firm)}" data-pm="${esc(x.id)}" data-label="${esc(x.title)}">Löschen</button>${x.reports ? `<button type="button" class="btn ghost small" data-a="firmPressAdm" data-op="dismiss" data-id="${esc(x.firm)}" data-pm="${esc(x.id)}">Unbedenklich</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="muted small">Noch keine Pressemitteilungen.</p>'}
    <div class="adm-f"><label for="fpLock">Firma sperren</label><select id="fpLock">${pr.firms.length ? pr.firms.map((x) => `<option value="${esc(x.id)}">${esc(x.symbol)} – ${esc(x.name)}${x.lock ? ' (gesperrt)' : ''}</option>`).join('') : '<option value="">keine aktive Firma</option>'}</select></div>
    <p class="muted small">Keine Kurswirkung. Mitspieler können melden; gesperrte Firmen veröffentlichen nichts mehr. ${goSet('corp', 'Abstand einstellen')}</p>
    <div class="adm-go"><button type="button" class="btn ghost" data-a="firmPressAdm" data-op="lock"${pr.firms.length ? '' : ' disabled'}>Sperren</button> <button type="button" class="btn ghost" data-a="firmPressAdm" data-op="unlock"${pr.firms.length ? '' : ' disabled'}>Entsperren</button></div></div>`;
}
export async function firmPressAction(a) {
  const op = a.dataset.op;
  let id = a.dataset.id;
  const pm = a.dataset.pm;
  if (op === 'lock' || op === 'unlock') { id = $('#fpLock')?.value; if (!id) return; }
  if (op === 'delete' && !(await ask({ title: 'Pressemitteilung löschen?', text: `„${a.dataset.label ?? ''}“ verschwindet aus Ticker, Chronik und Firmenporträt. Der Gründer wird benachrichtigt.`, ok: 'Löschen', danger: true }))) return;
  const msg = { delete: 'Pressemitteilung gelöscht.', dismiss: 'Meldungen verworfen.', lock: 'Pressemitteilungen der Firma gesperrt.', unlock: 'Pressemitteilungen wieder erlaubt.' }[op];
  await action('firmPress', { value: { op, id, pm } }, msg);
  loadFirmsAdmin();
}
/** Schritt C: Krise auslösen bzw. Staatsauftrag ausschreiben */
export async function firmCtlAction(act) {
  if (act === 'firmCrisis') {
    const id = $('#fkPick')?.value;
    if (!id) return;
    await action('firmCrisis', { value: { id, kind: $('#fkKind')?.value || null } }, 'Krise ausgelöst – der Vorstand ist benachrichtigt.');
  } else if (act === 'firmTender') await action('firmTender', { value: {} }, 'Ausschreibung gestartet.');
  else if (act === 'firmBuyStop') {
    const o = $('#fbPick')?.selectedOptions?.[0];
    if (!o?.value) return;
    const id = o.value, label = o.dataset.label;
    if (!(await ask({ title: 'Firmenkauf stoppen?', text: `${label}: Der Vorgang endet sofort, beide Seiten werden benachrichtigt.`, ok: 'Stoppen', danger: true }))) return;
    await action('firmBuyStop', { value: { id } }, 'Firmenkauf gestoppt.');
  }
  else if (act === 'firmUndo') {
    const o = $('#fuPick')?.selectedOptions?.[0];
    if (!o?.value) return;
    const [id, kind, item] = o.value.split('|');
    if (!(await ask({ title: 'Firmenaktion zurücknehmen?', text: `${o.dataset.label}. Die Firmenkasse wird ausgeglichen; das lässt sich nicht rückgängig machen.`, ok: 'Zurücknehmen', danger: true }))) return;
    await action('firmUndo', { value: { id, kind, item } }, 'Zurückgenommen – der Gründer ist benachrichtigt.');
  }
  loadFirmsAdmin();
}
export async function firmClose(a) {
  if (a.dataset.a === 'firmCloseListed') {
    const o = $('#fcPick')?.selectedOptions?.[0];
    if (!o?.value) return;
    a = { dataset: { id: o.value, name: o.dataset.name ?? o.textContent, listed: '1' } };
  }
  const text = a.dataset.listed ? 'Die Aktie wird zum letzten Kurs von der Börse genommen (alle Aktionäre werden abgefunden); die Gründer erhalten ihren Beteiligungswert.' : 'Alle Inhaber erhalten den Buchwert ihrer Anteile abzüglich 5 % Abwicklungskosten. Kürzel und Logo werden frei.';
  if (!(await ask({ title: `${a.dataset.name} beenden?`, text, ok: 'Beenden', danger: true }))) return;
  await action('firmClose', { value: { id: a.dataset.id } }, `${a.dataset.name} beendet.`);
  loadFirmsAdmin();
}

// ================================================================ Börse neu aufsetzen (mit Vorgeschichte)
let ph = null;          // Status vom Server (prehistory.js)
let phPoll = null;
const PH_KIND = { cb: 'bank', law: 'parliament', politics: 'ballot', election: 'ballot', scenario: 'flag', macro: 'flame', ipo: 'rocket', corporate: 'handshake', crash: 'chart-down', rally: 'chart-up', halt: 'warn' };
const dateDe = (ts) => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const isoDe = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
const pctS = (x, d = 1) => (x === null || x === undefined ? '–' : `${x >= 0 ? '+' : '−'}${num(Math.abs(x), d)} %`);

export async function loadPrehistory() {
  clearTimeout(phPoll);
  try { ph = await api('/api/admin/prehistory'); } catch (e) { toast(e.message, 'err'); return; }
  const was = A.ph?.state;
  A.ph = ph;   // für den Statuskopf der Spielsteuerung
  if (A.sec === 'control' && was !== ph.state) refreshHead();
  const el = $('#phAdmin');
  if (!el) return;
  // Eingaben beim Neuzeichnen behalten (Polling während der Simulation)
  const typed = $('#phConfirm')?.value ?? '';
  const mood = $('#phMood')?.value;
  el.innerHTML = phHtml();
  if ($('#phConfirm')) $('#phConfirm').value = typed;
  if (mood && $('#phMood')) $('#phMood').value = mood;
  if (ph.state === 'running' || ph.state === 'applying') phPoll = setTimeout(() => { if (A.sec === 'control' && $('#phAdmin')) loadPrehistory(); }, 1000);
}

/** Jahresverlauf als Liniendiagramm (Inline-SVG): alle Indizes auf 100 = erster Tag, WIBO-10 hervorgehoben */
function phChart(series) {
  const W = 720, H = 240, L = 44, R = 12, T = 12, B = 26;
  const all = series.map((s) => ({ ...s, rel: s.points.map(([t, v]) => [t, (v / s.points[0][1]) * 100]) }));
  const ts = all.flatMap((s) => s.rel.map((p) => p[0]));
  const vs = all.flatMap((s) => s.rel.map((p) => p[1]));
  if (!ts.length) return '';
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  let lo = Math.min(...vs, 100), hi = Math.max(...vs, 100);
  const pad = (hi - lo) * 0.08 || 5; lo -= pad; hi += pad;
  const x = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const step = (hi - lo) > 120 ? 40 : (hi - lo) > 60 ? 20 : (hi - lo) > 25 ? 10 : 5;
  const grid = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="ph-grid${v === 100 ? ' base' : ''}"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="ph-ax">${v}</text>`);
  const months = [];
  const d = new Date(t0); d.setDate(1); d.setMonth(d.getMonth() + 1);
  for (; d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) {
    const xx = x(d.getTime()).toFixed(1);
    months.push(`<line x1="${xx}" x2="${xx}" y1="${T}" y2="${H - B}" class="ph-grid"/><text x="${xx}" y="${H - 8}" text-anchor="middle" class="ph-ax">${esc(d.toLocaleDateString('de-DE', { month: 'short' }))}</text>`);
  }
  const lines = all.map((s, i) => `<polyline class="ph-line ph-l${i}${s.id === 'WIBO10' ? ' main' : ''}" points="${s.rel.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).reverse().join('');
  const legend = all.map((s, i) => `<span class="ph-key"><i class="ph-l${i}"></i>${esc(s.name)} ${pctS((s.points[s.points.length - 1][1] / s.points[0][1] - 1) * 100)}</span>`).join('');
  return `<figure class="ph-fig"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Simulierter Jahresverlauf der Indizes (erster Tag = 100)">${grid.join('')}${months.join('')}${lines}</svg>
    <figcaption class="small muted">Indizes, erster Handelstag = 100: ${legend}</figcaption></figure>`;
}

function phPreviewHtml(r) {
  const p = r.preview, st = p.stats;
  const stocks = (list) => list.map((x) => `${esc(x.name)} <span class="${x.chg >= 0 ? 'up' : 'down'}">${pctS(x.chg)}</span>`).join(', ');
  return `<h3 class="h4">${icon('chart-up')} Vorschau: ${esc(p.moodTitle)} · ${int(r.days)} Handelstage (${isoDe(r.startDate)} – ${isoDe(r.endDate)})</h3>
    ${phChart(p.series)}
    <div class="ph-stats">
      <div class="stat"><small>WIBO-10</small><b class="num">${num(st.wiboEnd ?? 0, 0)}</b><span class="${(st.wiboChg ?? 0) >= 0 ? 'up' : 'down'}">${pctS(st.wiboChg)}</span></div>
      <div class="stat"><small>Hoch / Tief</small><b class="num">${num(st.wiboHigh ?? 0, 0)} / ${num(st.wiboLow ?? 0, 0)}</b><span class="down">max. ${pctS(st.maxDrawdown)}</span></div>
      <div class="stat"><small>Leitzins</small><b class="num">${num(st.rate, 2)} %</b><span>${int(st.cbMoves)} Zinsschritte</span></div>
      <div class="stat"><small>Politik</small><b>${int(st.elections)} Wahl${st.elections === 1 ? '' : 'en'}</b><span>${int(st.laws)} Gesetze${st.coalition ? ` · ${esc(st.coalition)}` : ''}</span></div>
      <div class="stat"><small>Unternehmen</small><b class="num">${int(st.quarters)}</b><span>Quartalsberichte · ${int(st.agms)} HV · ${int(st.ipos)} Börsengänge</span></div>
    </div>
    <p class="small">Abschnitte des Jahres: ${p.phases.map((x) => esc(x)).join(' → ')}</p>
    <p class="small">Gewinner: ${stocks(st.best)}<br>Verlierer: ${stocks(st.worst)}</p>
    <details open><summary>Wichtigste Ereignisse (${int(p.events.length)})</summary>
      <ul class="plain ph-events">${p.events.map((e) => `<li><span class="muted num">${dateDe(e.ts)}</span> ${icon(PH_KIND[e.kind] ?? 'news')} <span>${esc(e.text)}</span></li>`).join('')}</ul></details>
    <details><summary>Rückblick in den Nachrichten</summary><ul class="plain small">${r.retro.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>
    <p class="small muted">Gerechnet in ${num(r.ms / 1000, 1)} s · Startwert ${esc(String(r.seed))}</p>`;
}

function phHtml() {
  if (!ph) return '<p class="muted">Lade …</p>';
  const moods = Object.entries(ph.moods ?? {});
  const moodSel = (label) => `<div class="field"><label for="phMood">${label}</label><select id="phMood">${moods.map(([k, m]) => `<option value="${esc(k)}" ${k === ph.mood ? 'selected' : ''} title="${esc(m.desc)}">${esc(m.title)}</option>`).join('')}</select>
      <small class="muted block">${moods.map(([, m]) => `<b>${esc(m.title)}</b>: ${esc(m.desc)}`).join(' · ')}</small></div>`;
  const confirm = `<div class="field"><label for="phConfirm">Zur Bestätigung <b>${esc(ph.confirmText)}</b> eintippen</label><input id="phConfirm" autocomplete="off" spellcheck="false" placeholder="${esc(ph.confirmText)}"></div>`;
  const intro = `<p class="small">Die Engine rechnet die letzten zwölf Monate im Zeitraffer durch – <b>${int(ph.plan.days)} echte Handelstage</b> vom ${isoDe(ph.plan.from)} bis ${isoDe(ph.plan.to)} mit Feiertagen, Konjunktur, Zentralbank, Quartalszahlen, Dividenden, Hauptversammlungen, Börsengängen, Gesetzen und einer Wahl. Erdgas folgt den echten Jahreszeiten, alle Meldungen sind erfunden. Danach startet das Spiel am heutigen Tag mit dieser Lage; Charts, Indizes, Bilanz- und Ratinghistorie haben ein Jahr Verlauf.</p>
    <div class="grid2 small"><div><b>${icon('check')} Bleibt erhalten</b><ul><li>Konten, Passwörter, Sitzungen, Admin-Rechte</li><li>Freunde, Erfahrungspunkte, Stufe, Erfolge</li><li>Clans (Fonds werden ausgezahlt), Einladungen, Rivalen</li><li>Spielerparteien, Analysten-Ruf, Ruhmeshalle</li><li>Spielerfirmen (neu bewertet; auf Wunsch aufgelöst)</li></ul></div>
    <div><b>${icon('refresh')} Startet neu</b><ul><li>Depots mit Startkapital wie zum Saisonstart</li><li>Orders, Hebelprodukte, laufende Battles</li><li>Saison-Wertung: nächste Saison, ohne Rückblick und Ligawertung für die abgebrochene</li><li>Kurse, Unternehmen, Wirtschaft und Politik aus der Simulation</li></ul></div></div>`;
  const last = ph.lastApplied ? `<p class="small muted">Zuletzt neu aufgesetzt ${when(ph.lastApplied.ts)} (Saison ${int(ph.lastApplied.season)}, Sicherung ${esc(ph.lastApplied.backup)}).</p>` : '';
  if (ph.state === 'running' || ph.state === 'applying') {
    const pr = ph.progress ?? { done: 0, total: 1 };
    const pctDone = Math.round((pr.done / Math.max(1, pr.total)) * 100);
    return `${ph.state === 'applying' ? `<p>${icon('hourglass')} <b>Übernehme den neuen Spielstand …</b></p>` : `<p>${icon('hourglass')} <b>Simuliere das Vorjahr</b> (${esc(ph.moods?.[ph.mood]?.title ?? ph.mood)}) – Tag ${int(pr.done)} von ${int(pr.total)}${pr.date ? ` · ${isoDe(pr.date)}` : ''}</p>`}
      <div class="ph-bar" role="progressbar" aria-label="Fortschritt der Simulation" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctDone}"><span style="width:${pctDone}%"></span></div>
      <p class="small muted">${ph.state === 'applying' ? `${icon('lock')} Wartungsmodus: Spieler sehen einen Hinweis, Aufträge werden kurz nicht angenommen.` : `${icon('info')} Das Spiel läuft während der Rechnung normal weiter. Pausiert wird erst beim Übernehmen, für wenige Sekunden.`}</p>
      ${ph.state === 'running' ? '<div class="admin-actions"><button type="button" class="btn ghost" data-a="phDiscard">Abbrechen</button></div>' : ''}`;
  }
  if (ph.state === 'ready' && ph.result) {
    return `${phPreviewHtml(ph.result)}
      <p class="small">${icon('warn')} <b>Übernehmen</b> legt zuerst eine Sicherung an (unter Protokoll → Sicherungen herunterladbar und wiederherstellbar), setzt alle Depots auf Startkapital und lädt bei allen Spielern die Seite neu. Bis dahin läuft das Spiel normal weiter; Aufträge aus dieser Zeit verfallen beim Übernehmen.</p>
      ${confirm}
      <div class="field"><label class="check"><input type="checkbox" id="phDissolve"> Spielerfirmen auflösen (Einlagen zurück) – sonst werden sie übernommen und neu bewertet</label></div>
      <div class="admin-actions"><button type="button" class="btn sell" data-a="phApply">${icon('check')} Übernehmen</button>
        <button type="button" class="btn ghost" data-a="phReroll">${icon('refresh')} Neu würfeln</button>
        <button type="button" class="btn ghost" data-a="phDiscard">Verwerfen</button></div>
      ${moodSel('Stimmung beim Neu würfeln')}`;
  }
  return `${intro}
    ${ph.state === 'error' ? `<p class="down">${icon('warn')} Die Simulation ist fehlgeschlagen: ${esc(ph.error ?? '')}</p>` : ''}
    ${moodSel('Stimmung fürs Jahr')}
    ${confirm}
    <div class="admin-actions"><button type="button" class="btn" data-a="phStart">${icon('chart-up')} Vorjahr simulieren</button></div>
    <p class="small muted">Die ersten Tage werden grob gerechnet (${int(ph.coarseTicks)} Takte im Handel), die letzten ${int(ph.fullDays)} im Minutentakt. Während Simulation und Vorschau läuft das Spiel normal weiter; danach siehst du eine Vorschau und entscheidest.</p>
    ${last}`;
}

export async function phAction(act) {
  const confirm = $('#phConfirm')?.value.trim() ?? '';
  const mood = $('#phMood')?.value;
  const post = (body) => api('/api/admin/prehistory', { method: 'POST', body });
  try {
    if (act === 'phDiscard') {
      if (!await ask({ title: ph?.state === 'running' ? 'Simulation abbrechen?' : 'Vorschau verwerfen?', text: 'Das Spiel läuft unverändert weiter.', ok: 'Verwerfen' })) return;
      ph = await post({ op: 'discard' });
      toast('Verworfen – das Spiel läuft unverändert weiter.', 'ok');
    } else if (act === 'phStart' || act === 'phReroll') {
      if (confirm !== ph.confirmText) { toast(`Bitte „${ph.confirmText}“ eintippen.`, 'err'); $('#phConfirm')?.focus(); return; }
      ph = await post({ op: 'start', confirm, mood });
      toast(act === 'phReroll' ? 'Neu gewürfelt – die Simulation läuft.' : 'Die Simulation läuft. Das Spiel läuft so lange normal weiter.', 'info');
    } else if (act === 'phApply') {
      if (confirm !== ph.confirmText) { toast(`Bitte „${ph.confirmText}“ eintippen.`, 'err'); $('#phConfirm')?.focus(); return; }
      if (!await ask({ title: 'Neues Börsenjahr übernehmen?', text: 'Alle Depots starten mit Startkapital, Kurse und Wirtschaft kommen aus der Vorschau. Vorher wird automatisch gesichert.', ok: 'Übernehmen', danger: true })) return;
      const dissolveFirms = !!$('#phDissolve')?.checked;
      const r = await post({ op: 'apply', confirm, dissolveFirms });
      ph = r;
      toast(`Übernommen – Saison ${r.applied?.season ?? ''} beginnt. Sicherung: ${r.applied?.backup ?? ''}`, 'ok', { ms: 9000 });
      await loadOverview();
      return;
    }
  } catch (e) { toast(e.message, 'err'); }
  await loadPrehistory();
}

export async function tourAction(a, b) {
  if (a === 'tourStart') {
    if (await ask({ title: `„${b.dataset.name}“ jetzt starten?`, text: 'Die Anmeldung wird geschlossen, die Setzliste nach Elo erstellt und die erste Runde gestartet.', ok: 'Starten' })) action('tournament', { value: { op: 'start', id: b.dataset.id } }, 'Turnier gestartet.');
  } else if (a === 'tourCancel') {
    const reason = await ask({ title: `„${b.dataset.name}“ absagen?`, text: 'Laufende Turnier-Battles werden annulliert, alle Teilnehmer benachrichtigt.', input: { label: 'Begründung (optional)', value: 'Von der Spielleitung abgesagt' }, ok: 'Absagen' });
    if (reason !== null) action('tournament', { value: { op: 'cancel', id: b.dataset.id, reason } }, 'Turnier abgesagt.');
  }
}

export async function controlAction(a) {
  if (a === 'centralBank') { if (await ask({ title: 'Zinsentscheid jetzt?', text: 'Die Zentralbank tagt sofort.' })) action('centralBank', {}, 'Zentralbank tagt.'); }
  else if (a === 'nextBill') { if (await ask({ title: 'Abstimmung jetzt beenden?', text: 'Die laufende Abstimmung wird sofort ausgezählt; eine neue Vorlage startet.' })) action('nextBill', {}, 'Abstimmung beendet.'); }
  else if (a === 'rivalsRestore') action('rivalsRestore', {}, 'Gelöschte Rivalen werden wieder angelegt.');
  else if (a === 'backup') { const r = await action('backup', {}, 'Sicherung erstellt.'); if (r?.detail?.file) toast(r.detail.file, 'ok', { title: 'Datei' }); }
  else if (a === 'earnings') { const s = $('#earnSym').value; action('earnings', { value: s }, `${s} veröffentlicht Zahlen zum nächsten Handelstag.`); }
  else if (a === 'scenario') {
    const id = $('#scSel').value;
    const sc = A.ov.scenarios?.[id];
    if (!sc) return;
    if (await ask({ title: `Szenario „${sc.title}“ jetzt anwenden?`, text: `${sc.desc} Ausgangslage (Konjunktur, Stimmung, Haushalt, Sektoren) wird sofort gesetzt; das Drehbuch läuft über den Rest der Saison.`, typed: sc.title, ok: 'Anwenden', danger: true })) action('scenario', { value: id }, `Szenario „${sc.title}“ angewendet.`);
  } else if (a === 'takeover') {
    const target = $('#toTarget').value, bidder = $('#toBidder').value;
    if (bidder && bidder === target) { toast('Ziel und Bieter müssen verschieden sein', 'err'); return; }
    if (await ask({ title: 'Übernahmeangebot auslösen?', text: `${bidder || 'Ein passender Bieter'} bietet für ${target}. Alle Spieler mit ${target}-Aktien werden benachrichtigt.`, ok: 'Auslösen' })) action('takeover', { value: { target, bidder: bidder || undefined } }, `Übernahmeangebot für ${target} veröffentlicht.`);
  } else if (a === 'merger') {
    const target = $('#mgTarget').value, buyer = $('#mgBuyer').value;
    if (buyer && buyer === target) { toast('Ziel und Käufer müssen verschieden sein', 'err'); return; }
    if (await ask({ title: 'Fusion ankündigen?', text: `${buyer || 'Ein passender Käufer'} übernimmt ${target || 'ein passendes Ziel'} per Aktientausch (mit Aufschlag). Hauptversammlung und Vollzug nach den Einstellungen „Abspaltung & Fusion“; die Fusion kann scheitern. Aktionäre beider Seiten werden benachrichtigt.`, ok: 'Ankündigen' })) action('merger', { value: { target: target || undefined, buyer: buyer || undefined } }, 'Fusion angekündigt.');
  } else if (a === 'spinoff') {
    const symbol = $('#spSym').value, name = $('#spName').value.trim(), ratio = Number($('#spRatio').value) || undefined;
    if (await ask({ title: 'Abspaltung ankündigen?', text: `${symbol || 'Ein großer Konzern'} spaltet eine Sparte ab${name ? ` („${name}“)` : ''}. Am Stichtag bekommen alle Aktionäre Aktien der Tochter ins Depot, der Kurs der Mutter sinkt um deren Wert.`, ok: 'Ankündigen' })) {
      if (await action('spinoff', { value: { symbol: symbol || undefined, name: name || undefined, ratio } }, 'Abspaltung angekündigt.')) $('#spName').value = '';
    }
  } else if (a === 'capitalIncrease' || a === 'buyback' || a === 'trial') {
    const sym = $('#corpSym').value;
    const lbl = { capitalIncrease: 'Kapitalerhöhung', buyback: 'Aktienrückkauf', trial: 'Studienankündigung' }[a];
    if (await ask({ title: `${lbl} für ${sym}?`, text: 'Die Meldung wird sofort veröffentlicht und wirkt auf den Kurs.', ok: 'Auslösen' })) action(a, { value: sym }, `${lbl} für ${sym} ausgelöst.`);
  } else if (a === 'oilShock') {
    const v = Number($('#oilSize').value);
    if (!v) { toast('Bitte eine Größe ungleich 0 wählen', 'err'); return; }
    if (await ask({ title: 'Ölschock auslösen?', text: `${v > 0 ? 'Förderkürzung – Öl wird teurer' : 'Förderausweitung – Öl wird billiger'} (Größe ${num(v, 2)}). Wirkt auf Inflation und Energie-, Auto- und Industriewerte.`, ok: 'Auslösen' })) action('oilShock', { value: v }, 'Ölschock ausgelöst.');
  } else if (a === 'delist') {
    const sym = $('#corpSym').value;
    if (await ask({ title: `${sym} von der Börse nehmen?`, text: 'Alle Positionen aller Depots (auch Leerverkäufe, Battle- und Fonds-Depots) werden zum letzten Kurs abgefunden, Orders und Kursalarme gelöscht, Hebelprodukte abgerechnet und die Indizes neu zusammengesetzt. Das lässt sich nicht rückgängig machen.', typed: sym, ok: 'Von der Börse nehmen', danger: true })) action('delist', { value: { symbol: sym } }, `${sym} wurde von der Börse genommen.`);
  } else if (a === 'split') {
    const sym = $('#corpSym').value, ratio = $('#splitRatio').value, mode = $('#splitMode').value;
    const what = ratio === 'auto' ? 'passendes Verhältnis nach Kurs' : `Verhältnis ${ratio}`;
    if (await ask({ title: `Aktiensplit ${sym}?`, text: `${what}. ${mode === 'now' ? 'Bei geschlossener Börse wird sofort umgestellt, während des Handels zum nächsten Handelsbeginn.' : 'Der Split wird angekündigt und wird nach dem Vorlauf wirksam.'} Alle Depots, Orders, Kursalarme, Hebelprodukte und der Kursverlauf werden umgerechnet; der Depotwert bleibt gleich.`, ok: 'Split auslösen' })) action('split', { value: { symbol: sym, ratio, mode } }, `Aktiensplit für ${sym} ${mode === 'now' ? 'ausgelöst' : 'angekündigt'}.`);
  } else if (a === 'agm') {
    const sym = $('#corpSym').value;
    if (await ask({ title: `Hauptversammlung ${sym} einberufen?`, text: 'Die Tagesordnung wird automatisch erstellt; abgestimmt wird bis zum Ende des nächsten Abend- oder Wochenendhandels.', ok: 'Einberufen' })) action('agm', { value: sym }, `Hauptversammlung ${sym} einberufen.`);
  } else if (a === 'gasEvent') {
    if (await ask({ title: 'Gasmarkt-Ereignis auslösen?', text: 'Ein zufälliges fiktives Ereignis (z. B. Kältewelle, Lieferstörung, neues Flüssiggas-Terminal) verschiebt Gaspreis und Speicherfüllstand.', ok: 'Auslösen' })) action('gasEvent', {}, 'Gasmarkt-Ereignis ausgelöst.');
  } else if (a === 'cryptoEvent') {
    if (await ask({ title: 'Krypto-Ereignis auslösen?', text: 'Ein zufälliges fiktives Ereignis (z. B. Hackerangriff, Zulassung, Verbotsdebatte) bewegt WiboCoin deutlich.', ok: 'Auslösen' })) action('cryptoEvent', {}, 'Krypto-Ereignis ausgelöst.');
  } else if (a === 'ipo') {
    const sector = $('#ipoSector').value, name = $('#ipoName').value.trim();
    if (await ask({ title: 'Börsengang ankündigen?', text: `${name || 'Ein neues Unternehmen'} (${sector ? A.ov.sectors?.[sector] ?? sector : 'Branche automatisch'}) kündigt den Börsengang an. Zeichnungsfrist laut Einstellungen.`, ok: 'Ankündigen' })) {
      if (await action('ipo', { value: { sector: sector || undefined, name: name || undefined } }, 'Börsengang angekündigt.')) $('#ipoName').value = '';
    }
  } else if (a === 'storyRewrite') {
    const sym = $('#styPick')?.value;
    if (sym && await ask({ title: `Geschichte von ${sym} neu schreiben?`, text: 'Die bisherige Firmengeschichte wird ersetzt: sofort eine neue Vorlage, mit Sprachmodell danach eine neue KI-Fassung. Die alte Fassung lässt sich nicht wiederherstellen.', ok: 'Neu schreiben' })) action('story', { value: { symbol: sym } }, `Geschichte von ${sym} wird neu geschrieben.`);
  } else if (a === 'election') {
    if (await ask({ title: 'Wahl jetzt abhalten?', text: 'Die Parlamentswahl wird sofort ausgezählt (Umfragen + Spielerstimmen), Sitze neu verteilt und eine Regierung gebildet. Märkte reagieren auf die Überraschung.', typed: 'WAHL', ok: 'Wahl abhalten', danger: true })) action('election', {}, 'Wahl abgehalten.');
  } else if (a === 'endSeason') {
    if (await ask({ title: `Saison ${A.ov.season.n} beenden?`, text: 'Alle Depots werden zurückgesetzt, Battles abgebrochen, Rückblicke und Ruhmeshalle erstellt. Das kann nicht rückgängig gemacht werden.', typed: 'SAISON BEENDEN', ok: 'Saison beenden', danger: true })) action('endSeason', {}, 'Neue Saison gestartet.');
  } else if (a === 'news') {
    const title = $('#nTitle').value.trim();
    if (title.length < 5) { toast('Titel zu kurz', 'err'); return; }
    const sectors = $$('[data-sector]').filter((c) => c.checked).map((c) => c.dataset.sector);
    if (await action('news', { value: { title, sentiment: Number($('#nSent').value), sectors } }, 'Meldung veröffentlicht.')) $('#nTitle').value = '';
  } else if (a === 'updateCheck') {
    try { await api('/api/admin/updatecheck', { method: 'POST' }); await loadOverview(); toast('Update-Prüfung abgeschlossen.', 'ok'); } catch (e) { toast(e.message, 'err'); }
  } else if (a === 'newsTest') {
    const title = $('#ntTitle').value.trim();
    if (!title) return;
    $('#ntOut').innerHTML = '<p class="muted small">Werte aus …</p>';
    try {
      const r = await api('/api/admin/newstest', { method: 'POST', body: { title, source: $('#ntSource')?.value || undefined } });
      $('#ntOut').innerHTML = `${wiboLine(r.wibo)}<div class="grid2">${analysisBox('Regelwerk', r.rules)}${r.llm ? analysisBox(`Sprachmodell (${num(r.llmMs / 1000, 1)} s)`, r.llm) : r.llmError ? `<div><h4 class="h4">Sprachmodell</h4><p class="down small">Fehler: ${esc(r.llmError)} – im Spiel gilt dann das Regelwerk.</p></div>` : `<div><h4 class="h4">Sprachmodell</h4><p class="muted small">Nicht eingerichtet (${goSet('news', 'Einstellungen → KI-Auswertung')}).</p></div>`}</div>`;
    } catch (e) { $('#ntOut').innerHTML = ''; toast(e.message, 'err'); }
  } else if (a === 'wiboNews') {
    $('#wnOut').innerHTML = '<p class="muted small">Lade …</p>';
    try {
      const r = await api('/api/admin/wibonews');
      const st = r.stats ?? {};
      const rows = (r.items ?? []).map((x) => `<tr><td class="small">${esc(when(x.ts))}</td><td class="small">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a>` : esc(x.title)}<br><span class="muted">${esc(x.source)}</span></td><td class="small">${x.wibo ? `${esc(x.wibo)}${x.text ? `<br><span class="muted">${esc(x.text)}</span>` : ''}` : x.merged ? `<span class="muted">zusammengefasst mit „${esc(x.merged)}“</span>` : '<span class="muted">unsichtbar</span>'}<br><span class="muted">${esc(WIBO_KIND[x.kind] ?? x.kind)} · ${esc(x.why ?? '')}${x.by ? ` · ${x.by === 'llm' ? 'Sprachmodell' : 'Vorlage'}` : ''}</span></td></tr>`).join('');
      $('#wnOut').innerHTML = `<p class="small">Bisher ${int(st.wirtschaft ?? 0)} übertragen, ${int(st.lage ?? 0)} als Lagemeldung, ${int(st.still ?? 0)} unsichtbar (davon ${int(st.zusammengefasst ?? 0)} mit einer früheren Meldung zusammengefasst), ${int(st.fortsetzung ?? 0)} als Fortsetzung · ${int(st.llm ?? 0)} Fassungen vom Sprachmodell, ${int(st.regel ?? 0)} aus Vorlagen, ${int(st.verworfen ?? 0)} Modellantworten verworfen${r.reject ? ` (zuletzt: „${esc(r.reject.text)}“ – ${esc(r.reject.why)})` : ''}.</p>
        ${rows ? `<div style="overflow-x:auto"><table class="small"><thead><tr><th>Zeit</th><th>Original</th><th>Wiborien-Fassung</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">Noch keine echten Meldungen.</p>'}`;
    } catch (e) { $('#wnOut').innerHTML = ''; toast(e.message, 'err'); }
  } else if (a === 'broadcast') {
    const text = $('#bcText').value.trim();
    if (!text) return;
    if (await action('broadcast', { value: text }, 'Durchsage gesendet.')) $('#bcText').value = '';
  }
}
