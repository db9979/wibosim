// „Vom reMarkable“: Rückkanal vom Stift ins Spiel. Formulare zum Ankreuzen senden (Ordermappe, Zeichnungsschein,
// Tipp-Bogen, Stimmzettel, Tagebuch-Vorlage; auf Wunsch täglich mit der Morgenausgabe), ausgefüllte Formulare abholen
// (auch automatisch zu festen Zeiten), Vorschläge prüfen und bestätigen, Tagebuch ansehen. Gehandelt wird nur nach Bestätigung hier – je Vorschlag oder „alle klaren bestätigen“; davor stehen aktueller
// Kurs, Kosten und Warnungen. Unklares (zwei Kreuze, Kreuz am Rand, zwei Mengen, Stückzahl fehlt) entscheidet der Spieler.
// Geöffnet über data-act="rmBack" (Posteingang, Einstellungen → reMarkable). Server: src/remarkable/service.js backView.
// Analystenmappe: deren Ankreuzseite (Merkliste, Kursalarm, „morgen in die Ordermappe“) liefert ebenfalls Vorschläge.
// Tagebuch als Liste (neueste zuerst, Suche nach Datum) oder je Woche (rmweek.js).
import { api } from './net.js';
import { weekHtml } from './rmweek.js';
import { toast, ask, openModal } from './ui.js';
import { esc, ago } from './util.js';
import { icon } from './icons.js';

const SIDE = { buy: 'Kauf', sell: 'Verkauf' };
const LIM = { markt: 'Markt', 1: '1 %', 2: '2 %', 5: '5 %' };
const VAL = { heute: 'heute', woche: '1 Woche' };
const CONF = { 1: 'vorsichtig', 2: 'normal', 3: 'sicher' };
const VOTE = { yes: 'Ja', no: 'Nein', abstain: 'Enthaltung' };
const STATE = { wartet: 'wird übertragen', offen: 'offen', verfallen: 'verfallen', fehler: 'nicht übertragen', erledigt: 'erledigt' };
const PSTATE = { offen: 'zu bestätigen', unklar: 'unklar – bitte entscheiden', bestaetigt: 'bestätigt', verworfen: 'verworfen', verfallen: 'verfallen' };
const FORM_HINT = {
  ordermappe: 'Werte aus Depot und Merkliste: Kauf/Verkauf, feste Menge (1 bis 1000, „alle“ beim Verkauf), Limit, Gültigkeit',
  zeichnung: 'offene Börsengänge: feste Menge zeichnen oder streichen',
  tippbogen: 'offene Fragen des Prognose-Tippspiels',
  stimmzettel: 'Hauptversammlungen deiner Depotwerte: Ja, Nein, Enthaltung',
  tagebuch: 'Seiten mit Datum für die nächsten 20 Handelstage zum Schreiben',
  beschluss: 'Hebel deiner Firma, die du gerade ändern darfst: feste Stufen, „jetzt“ und „empfohlen“ markiert – vertraulich, gilt erst nach Bestätigung',
};
const fmt = (x, d = 2) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const OPEN = new Set(['offen', 'unklar']);

/** Wert einer Wahl lesbar */
function label(p, field, v) {
  if (field === 'side') return SIDE[v] ?? v;
  if (field === 'limit') return LIM[v] ?? v;
  if (field === 'valid') return VAL[v] ?? v;
  if (field === 'conf') return CONF[v] ?? v;
  if (field === 'choice') return p.values?.labels?.[v] ?? v;
  if (field.startsWith('vote.')) return VOTE[v] ?? v;
  if (field.startsWith('lever.')) return p.values?.labels?.[field.slice(6)]?.[v] ?? v;
  if (field === 'pct') return `${v} %`;
  if (field === 'go') return v === 'ja' ? 'ja, so gemeint' : v;
  return v;
}

/** Eingaben für unklare Teile eines Vorschlags */
function openInputs(p) {
  return (p.open ?? []).map((o, i) => {
    const id = `rmb-${esc(p.id).replace(/[^\w-]/g, '_')}-${i}`;
    if (o.field === 'qty') {
      // angekreuzte Mengen als Auswahl, frei überschreibbar
      const nums = (o.cands ?? []).filter((c) => Number.isInteger(c));
      return `<div class="rmb-open"><label for="${id}">${esc(o.label)} <span class="muted small">(${esc(o.why)})</span></label>
        <input id="${id}" type="number" min="${p.type === 'ipo' ? 0 : 1}" max="99999" step="1" inputmode="numeric" data-rmf="${esc(o.field)}" placeholder="Stück"${nums.length ? ` list="${id}-l"` : ''}>${nums.length ? `<datalist id="${id}-l">${nums.map((n) => `<option value="${n}"></option>`).join('')}</datalist>` : ''}</div>`;
    }
    const cands = o.cands?.length ? o.cands : [];
    return `<fieldset class="rmb-open"><legend>${esc(o.label)} <span class="muted small">(${esc(o.why)})</span></legend>
      ${cands.map((c) => `<label class="check"><input type="radio" name="${id}" value="${esc(c)}" data-rmf="${esc(o.field)}"> ${esc(label(p, o.field, c))}</label>`).join(' ')}</fieldset>`;
  }).join('');
}

/** Karte eines Vorschlags */
export function proposalHtml(p) {
  const lv = p.live;
  const open = OPEN.has(p.status) && lv;
  const facts = [];
  if (lv?.price) facts.push(`Kurs <b>${fmt(lv.price)} €</b>`);
  if (lv?.limit) facts.push(`Limit <b>${fmt(lv.limit)} €</b>`);
  if (lv?.cost) facts.push(`${lv.costLabel ?? (p.values?.side === 'sell' ? 'Erlös' : 'Kosten')} ${lv.exact ? '' : 'ca. '}<b>${fmt(lv.cost)} €</b>`);
  if (lv?.alarm) facts.push(`Alarm bei <b>${fmt(lv.alarm)} €</b>`);
  const agm = p.type === 'agm' ? `<ul class="rmb-votes small">${Object.entries(p.values?.choices ?? {}).map(([k, c]) => `<li>${esc(p.values?.items?.[k] ?? k)}: <b>${esc(VOTE[c] ?? c)}</b></li>`).join('')}</ul>` : '';
  const tip = p.type === 'tip' ? `<p class="small muted">${esc(p.values?.text ?? '')}</p>` : '';
  // Beschlussbogen: je Hebel alt und neu
  const lev = p.type === 'beschluss' ? `<ul class="rmb-votes small">${Object.entries(p.values?.changes ?? {}).map(([k, v]) => `<li>${esc(p.values?.titles?.[k] ?? k)}: ${esc(p.values?.labels?.[k]?.[p.values?.cur?.[k]] ?? p.values?.cur?.[k] ?? '')} → <b>${esc(p.values?.labels?.[k]?.[v] ?? v)}</b></li>`).join('')}</ul>` : '';
  return `<li class="rmb-prop rmb-${esc(p.status)}" data-id="${esc(p.id)}">
    <div class="rmb-head"><b>${esc(p.text)}</b><span class="rmb-st small">${esc(PSTATE[p.status] ?? p.status)}</span></div>
    <p class="small muted">Formular ${esc(p.form)}${p.rev > 1 ? ` · Fassung ${p.rev}` : ''} · ${esc(ago(p.updated))}</p>
    ${tip}${agm}${lev}
    ${facts.length ? `<p class="small rmb-facts">${facts.join(' · ')}</p>` : ''}
    ${lv?.err ? `<p class="small down">${icon('warn')} ${esc(lv.err)}</p>` : ''}
    ${(lv?.warn ?? []).map((w) => `<p class="small warn">${icon('warn')} ${esc(w)}</p>`).join('')}
    ${p.note ? `<p class="small muted">${esc(p.note)}</p>` : ''}
    ${open && p.open?.length ? openInputs(p) : ''}
    ${p.result ? `<p class="small up">${icon('check')} ${esc(p.result)}</p>` : ''}
    ${open ? `<div class="rmb-btns"><button type="button" class="btn small" data-rmb="ok" ${lv?.err ? 'disabled' : ''}>${icon('check')} Bestätigen</button>
      <button type="button" class="btn ghost small" data-rmb="nein">Verwerfen</button></div>` : ''}
  </li>`;
}

/** Inhalt des Dialogs (auch für Bildschirmfotos ohne Server nutzbar) */
export function backHtml(st, tab = 'vorschlaege', diary = null, week = null, view = 'liste') {
  if (!st) return '<p class="muted small">Lade …</p>';
  if (!st.paired) return `<p class="small">${icon('lock')} Erst unter Profil &amp; Einstellungen → „reMarkable koppeln“ dein Gerät verbinden.</p>`;
  const f = st.fetch ?? {};
  const head = `<div class="rmb-bar">
    <p class="small muted">${f.at ? `Zuletzt abgeholt ${esc(ago(f.at))}` : 'Noch nicht abgeholt'}${f.queued ? ' · wird gerade abgeholt …' : f.next ? ` · automatisch wieder ${f.next > (st.now ?? 0) ? `in etwa ${Math.max(1, Math.round((f.next - st.now) / 60_000))} Min.` : 'in Kürze'}` : ''}</p>
    <button type="button" class="btn small" data-rmb="abholen" ${f.queued || st.state === 'abgelaufen' ? 'disabled' : ''}>${icon('refresh')} Formulare abholen</button></div>`;
  const tabs = [['vorschlaege', `Vorschläge${st.openCount ? ` (${st.openCount})` : ''}`], ['formulare', 'Formulare'], ['tagebuch', `Tagebuch${st.diary ? ` (${st.diary})` : ''}`]];
  const tl = `<div class="tabs rmb-tabs" role="tablist" aria-label="Vom reMarkable">${tabs.map(([k, t]) => `<button type="button" role="tab" class="tab ${tab === k ? 'on' : ''}" aria-selected="${tab === k}" data-rmb="tab" data-tab="${k}">${esc(t)}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'vorschlaege') {
    const open = st.proposals.filter((p) => OPEN.has(p.status) && p.live);
    const clear = open.filter((p) => p.status === 'offen' && !p.live?.err);
    const done = st.proposals.filter((p) => !(OPEN.has(p.status) && p.live)).slice(0, 20);
    body = `<p class="small">Aus deinen ausgefüllten Formularen werden <b>Vorschläge</b>. Ausgeführt wird erst, wenn du bestätigst – vorher siehst du Kurs, Kosten und Warnungen. Unklare Kreuze entscheidest du selbst.</p>
      ${clear.length > 1 ? `<div class="rmb-btns"><button type="button" class="btn small" data-rmb="alle">${icon('check')} Alle klaren bestätigen (${clear.length})</button></div>` : ''}
      ${open.length ? `<ul class="rmb-list" role="list">${open.map(proposalHtml).join('')}</ul>` : '<p class="muted small">Keine offenen Vorschläge. Fülle ein Formular auf dem reMarkable aus und drücke „Formulare abholen“.</p>'}
      ${done.length ? `<details class="rmb-done"><summary>Erledigt und verfallen (${done.length})</summary><ul class="rmb-list" role="list">${done.map(proposalHtml).join('')}</ul></details>` : ''}`;
  } else if (tab === 'formulare') {
    const fo = st.folders ?? { formulare: 'WiBoSim/Formulare', erledigt: 'WiBoSim/Formulare/Erledigt' };
    const au = st.auto ?? {};
    body = `<p class="small">Formulare kommen in den Ordner „${esc(fo.formulare)}“ auf deinem reMarkable; die Analystenmappe (mit Ankreuzseite für Merkliste, Kursalarm und Ordermappe) liegt in „WiBoSim/Mappen“ und wird dort abgeholt (gilt 3 Handelstage, bleibt dort liegen). Ordermappe, Zeichnungsschein und Beschlussbogen gelten <b>3 Handelstage</b>, der Stimmzettel höchstens bis zum Ende der Abstimmung, der Tipp-Bogen bis zum Tippschluss seiner letzten Frage – je Frage steht die Frist auf dem Bogen. Verfallene und abgelöste Formulare ${au.expired === 'verschieben' ? `wandern nach „${esc(fo.erledigt)}“` : 'verschwinden gleich vom Gerät'}; erkannte Kreuze bleiben hier bestätigbar, solange das Formular gilt.</p>
      <p class="small">Ein Kreuz je Frage, deutlich ins Kästchen. Mengen gibt es fest (1, 5, 10, 25, 50, 100, 250, 500, 1000; „alle“ nur beim Verkauf ganzer Bestände) – zwei angekreuzte Mengen sind unklar. Verschrieben? Kästchen ganz ausmalen, dann zählt es nicht.</p>
      <p class="muted small">${au.on ? `Täglich mit der Morgenausgabe${au.time ? ` (${esc(au.time)})` : ''}: alle Formulare mit Inhalt, zusammen eine Sendung.` : 'Täglich mit der Morgenausgabe: aus – einschalten unter Profil &amp; Einstellungen → reMarkable.'}${au.slots?.length ? ` Solange Formulare offen sind, holt WiBoSim sie alle 15 Minuten bis 2 Stunden ab, an Handelstagen zusätzlich um ${esc(au.slots.join(', '))} Uhr und ${esc(au.beforeLock ?? 15)} Minuten vor jedem Tippschluss eines offenen Tipp-Bogens.` : ''}${au.start ? ` Um ${esc(au.start)} (nach Börsenstart) kommt ein kurzer Tipp-Bogen mit den Fragen der Tagesrunde.` : ''}${au.evening ? ` Abends um ${esc(au.evening)} kommt ein Tipp-Bogen mit den neuen Fragen der Abendrunde.` : ''}</p>
      <ul class="rmb-send" role="list">${(st.kinds ?? []).map((k) => `<li><button type="button" class="btn ghost small" data-rmb="senden" data-kind="${esc(k.id)}" ${st.state === 'abgelaufen' ? 'disabled' : ''}>${icon(k.id === 'tagebuch' ? 'book' : 'doc')} ${esc(k.label)} senden</button> <span class="muted small">${esc(FORM_HINT[k.id] ?? '')}</span></li>`).join('')}</ul>
      <p class="muted small">Heute ${st.daily?.used ?? 0} von ${st.daily?.max ?? '?'} Sendungen. Abholen zählt nicht mit.</p>
      ${st.forms.length ? `<table class="rmb-forms small"><thead><tr><th scope="col">Formular</th><th scope="col">Zustand</th><th scope="col">gültig bis</th></tr></thead><tbody>${st.forms.map((x) => `<tr><td>${esc(x.title)} <span class="muted">${esc(x.id)}</span>${x.err ? `<br><span class="down">${esc(x.err)}</span>` : ''}${x.missing && x.state === 'offen' ? '<br><span class="warn">auf dem Gerät nicht gefunden (umbenannt oder gelöscht?)</span>' : ''}${x.alt ? '<br><span class="warn">Lage nicht eindeutig – Kreuze prüfen</span>' : ''}</td><td>${esc(STATE[x.state] ?? x.state)}${x.open ? ` · ${x.open} offen` : ''}${x.auto ? '<br><span class="muted">mit der Morgenausgabe</span>' : ''}${x.dir ? `<br><span class="muted">Ordner ${esc(x.dir)}</span>` : ''}${x.fetchedAt ? `<br><span class="muted">abgeholt ${esc(ago(x.fetchedAt))}</span>` : ''}</td><td>${x.kind === 'tagebuch' ? '–' : esc(new Date(x.expires).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Noch kein Formular gesendet.</p>'}`;
  } else {
    const d = diary;
    const sw = `<div class="tabs rmb-view" role="group" aria-label="Ansicht"><button type="button" class="tab ${view === 'woche' ? '' : 'on'}" aria-pressed="${view !== 'woche'}" data-rmb="ansicht" data-view="liste">Liste</button><button type="button" class="tab ${view === 'woche' ? 'on' : ''}" aria-pressed="${view === 'woche'}" data-rmb="ansicht" data-view="woche">Woche</button></div>`;
    body = `<p class="small">Schreib in die Vorlage „WiBoSim Tagebuch“ (je Seite ein Handelstag) oder lege eigene Notizbücher in den Ordner „WiBoSim/Tagebuch“. Neue und geänderte Seiten kommen beim Abholen als Bild hierher. Ohne Texterkennung – gesucht wird nach Datum.</p>${sw}
      ${view === 'woche' ? weekHtml(week, week?.today ?? '') : `<div class="inline-form"><label for="rmbQ">Datum</label><input id="rmbQ" type="search" placeholder="JJJJ-MM oder JJJJ-MM-TT" value="${esc(d?.q ?? '')}" maxlength="10" pattern="\\d{4}(-\\d{2}(-\\d{2})?)?"><button type="button" class="btn ghost small" data-rmb="suche">${icon('search')} Suchen</button></div>
      ${!d ? '<p class="muted small">Lade …</p>' : d.pages.length ? `<ul class="rmb-diary" role="list">${d.pages.map((pg) => `<li><figure><img alt="Tagebuchseite ${esc(pg.date ?? '')}${pg.label ? `: ${esc(pg.label)}` : ''}" loading="lazy" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(pg.svg)}"><figcaption class="small"><b>${esc(pg.date ?? '')}</b> · ${esc(pg.doc)} S. ${esc(pg.page ?? '')} <span class="muted">· ${esc(ago(pg.changed))}</span></figcaption></figure></li>`).join('')}</ul>` : '<p class="muted small">Noch keine Seiten. Tagebuch-Vorlage unter „Formulare“ senden, schreiben, dann „Formulare abholen“.</p>'}`}`;
  }
  return `<h2>${icon('reader')} Vom reMarkable</h2>${head}${tl}<div class="rmb-body">${body}</div>`;
}

/** Dialog öffnen */
export async function openRmBack(tab = 'vorschlaege') {
  let st = null, diary = null, cur = tab, week = null, view = 'liste';
  const m = openModal('<div class="rmb"><p class="muted small">Lade …</p></div>', { wide: true, cls: 'rmb-dlg', label: 'Vom reMarkable' });
  const box = m.el.querySelector('.rmb');
  const paint = () => { if (box.isConnected) box.innerHTML = backHtml(st, cur, diary, week, view); };
  const load = async () => {
    try { st = await api('/api/remarkable/vorschlaege', { feedback: false }); } catch (e) { box.innerHTML = `<p class="err-line">${esc(e.message)}</p>`; return; }
    paint();
  };
  const loadDiary = async (q = '') => {
    try { diary = await api(`/api/remarkable/tagebuch?q=${encodeURIComponent(q)}`, { feedback: false }); } catch (e) { diary = { q, pages: [] }; toast(e.message, 'err'); }
    paint();
  };
  const loadWeek = async (key = '') => {
    try { week = await api(`/api/remarkable/tagebuch?woche=${encodeURIComponent(key)}`, { feedback: false }); } catch (e) { toast(e.message, 'err'); }
    paint();
  };
  let poll = null;
  const follow = () => {
    clearTimeout(poll);
    let n = 0;
    const step = async () => { if (!box.isConnected || ++n > 30) return; await load(); if (st?.fetch?.queued) poll = setTimeout(step, 3000); else if (cur === 'tagebuch') { if (view === 'woche') loadWeek(week?.week?.from ?? ''); else loadDiary(diary?.q ?? ''); } };
    poll = setTimeout(step, 2500);
  };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rmb]');
    if (!b) return;
    const a = b.dataset.rmb;
    const li = b.closest('.rmb-prop');
    if (a === 'tab') { cur = b.dataset.tab; paint(); if (cur === 'tagebuch' && !diary) loadDiary(); return; }
    if (a === 'abholen') {
      b.disabled = true;
      try { st = await api('/api/remarkable/abholen', { method: 'POST' }); paint(); toast('Wird abgeholt – das dauert meist unter einer Minute.', 'ok'); follow(); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'senden') {
      b.disabled = true;
      try { st = await api('/api/remarkable/formular', { method: 'POST', body: { kind: b.dataset.kind } }); paint(); toast('Formular wird übertragen.', 'ok'); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
    } else if (a === 'ansicht') {
      view = b.dataset.view === 'woche' ? 'woche' : 'liste';
      paint();
      if (view === 'woche' && !week) loadWeek();
    } else if (a === 'woche') {
      if (b.dataset.week) loadWeek(b.dataset.week);
    } else if (a === 'suche') {
      loadDiary(String(box.querySelector('#rmbQ')?.value ?? '').trim());
    } else {
      const ns = await proposalAct(a, b, li, st);
      if (ns) { st = ns; paint(); }
    }
  });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'rmbQ') { e.preventDefault(); box.querySelector('[data-rmb="suche"]')?.click(); } });
  await load();
  if (cur === 'tagebuch') loadDiary();
}

/**
 * Bestätigen, Verwerfen, „Alle klaren bestätigen“ – gemeinsam für den Dialog und die Seitenleiste (rmhint.js).
 * a: data-rmb des Knopfs, b: Knopf, li: Karte des Vorschlags, st: aktueller Stand. Liefert den neuen Stand oder null.
 * Nach jeder Entscheidung meldet „wibo:rmback“ den neuen Stand (Zähler im Kopf sofort aktuell).
 */
export async function proposalAct(a, b, li, st) {
  const done = (v) => { try { document.dispatchEvent(new CustomEvent('wibo:rmback', { detail: v })); } catch { /* ohne DOM */ } return v; };
  if (a === 'ok' && li) {
    const values = {};
    for (const inp of li.querySelectorAll('[data-rmf]')) {
      if (inp.type === 'radio') { if (inp.checked) values[inp.dataset.rmf] = inp.value; } else if (inp.value !== '') values[inp.dataset.rmf] = Number(inp.value);
    }
    b.disabled = true;
    try { const r = await api(`/api/remarkable/vorschlaege/${encodeURIComponent(li.dataset.id)}/ok`, { method: 'POST', body: { values } }); toast(r.text, 'ok'); return done(r.view); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
  } else if (a === 'nein' && li) {
    try { return done(await api(`/api/remarkable/vorschlaege/${encodeURIComponent(li.dataset.id)}/nein`, { method: 'POST' })); } catch (ex) { toast(ex.message, 'err'); }
  } else if (a === 'alle') {
    const list = st.proposals.filter((p) => p.status === 'offen' && p.live && !p.live.err);
    const html = `<p>Diese Vorschläge werden jetzt ausgeführt:</p><ul>${list.map((p) => `<li>${esc(p.text)}${p.live?.cost ? ` – ${p.live.exact ? '' : 'ca. '}${fmt(p.live.cost)} €` : ''}${(p.live?.warn ?? []).map((w) => `<br><span class="warn small">${esc(w)}</span>`).join('')}</li>`).join('')}</ul><p class="muted small">Unklare Vorschläge bleiben stehen.</p>`;
    if (!(await ask({ title: `${list.length} Vorschläge bestätigen?`, html, ok: 'Alle bestätigen' }))) return null;
    try {
      const r = await api('/api/remarkable/vorschlaege/alle', { method: 'POST' });
      const ok = r.results.filter((x) => x.ok).length, bad = r.results.filter((x) => !x.ok);
      toast(`${ok} bestätigt${bad.length ? ` · ${bad.length} nicht möglich: ${bad[0].text}` : ''}`, bad.length ? 'warn' : 'ok');
      return done(r.view);
    } catch (ex) { toast(ex.message, 'err'); }
  }
  return null;
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('[data-act="rmBack"]');
    if (!a) return;
    openRmBack(a.dataset.tab || 'vorschlaege');
  });
}
