// HTML-Vorlage für alle E-Mails („Börsenbrief“): ruhiges, helles Layout wie ein sachlicher Finanz-Newsletter.
// Eine Schriftfamilie (Systemschrift, Ziffern tabellarisch), eine Akzentfarbe, dezente Linien statt Verläufe,
// höchstens 600 px breit. Nur Tabellen und Inline-Stile (Outlook, Apple Mail, Gmail), keine externen Bilder
// oder Schriften; das Logo ist eine HTML-Kachel. Mailprogramme mit Dunkelmodus (Apple Mail, iOS, Outlook für Mac)
// bekommen über prefers-color-scheme eine eigene, ebenso ruhige dunkle Fassung; alle anderen zeigen die helle.
// Jede Mail hat zusätzlich eine reine Textfassung.

/** Farben hell / dunkel. Plus/Minus bewusst gedämpft. */
const C = {
  page: '#f3f4f6', card: '#ffffff', band: '#f7f8fa', line: '#e2e5ea', line2: '#eceef2',
  text: '#1a222d', body: '#333d4a', muted: '#6b7482', accent: '#1f4f8f', up: '#1d7a4c', down: '#b42a22', warn: '#9a6a12',
};
const D = {
  page: '#111418', card: '#181c22', band: '#1e232a', line: '#2c323b', text: '#e8ebef', body: '#c9ced6', muted: '#9199a6',
  accent: '#8fb2e6', btn: '#2f5f9e', up: '#62c08f', down: '#ef8a80', warn: '#d9b264',
};
/** Farbtöne für Inhalte (Punkte in Listen, Hinweise); Aufrufer nutzen diese statt eigener Farben */
export const TONE = { good: C.up, up: C.up, bad: C.down, down: C.down, warn: C.warn, info: C.accent, neutral: C.muted };
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const NUM = 'font-variant-numeric:tabular-nums;';
/** Wo Spieler ihre E-Mails abbestellen */
export const MANAGE_PATH = 'Profil & Einstellungen → E-Mail-Benachrichtigungen';
export const DISCLAIMER = 'WiBoSim ist ein Börsenspiel mit Spielgeld. Alle Unternehmen, Kurse und Institutionen sind erfunden. Keine Anlageberatung.';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const de = (x, d = 2) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
/** Prozent mit Vorzeichen (x in Prozentpunkten) */
export const pct = (x, d = 2) => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? '−' : '±'}${de(Math.abs(x), d)} %` : '–');
export const eur = (x, d = 2) => (Number.isFinite(x) ? `${x < 0 ? '−' : ''}${de(Math.abs(x), d)} €` : '–');
export const num = de;
const dirColor = (d) => (d > 0 ? C.up : d < 0 ? C.down : C.muted);
const dirClass = (d) => (d > 0 ? 'w-up' : d < 0 ? 'w-dn' : 'w-mu');
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

/** Beliebiger Text in Plus-/Minus-Farbe (gedämpft) */
export const signed = (dir, text) => `<span class="${dirClass(dir)}" style="color:${dirColor(dir)};white-space:nowrap;${NUM}">${esc(text)}</span>`;
/** Kursbewegung als Prozentangabe in Plus-/Minus-Farbe */
export const move = (x, d = 2) => signed(x, pct(x, d));

// ------------------------------------------------------------------ Bausteine
const TBL = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

/** Kleiner Marktblock: Leitindex und höchstens zwei weitere Werte */
function marketHtml(items) {
  if (!items?.length) return '';
  const list = items.slice(0, 3);
  const w = Math.floor(100 / list.length);
  return `<tr><td class="w-band w-ln pad" style="background-color:${C.band};border-top:1px solid ${C.line};border-bottom:1px solid ${C.line};padding:14px 32px">
    <table ${TBL}><tr>${list.map((t, i) => `
      <td width="${w}%" valign="top" style="${i ? 'padding-left:16px;' : ''}">
        <div class="w-mu" style="font-size:12px;line-height:16px;color:${C.muted};font-weight:600">${esc(t.symbol)}</div>
        <div style="font-size:14px;line-height:20px;white-space:nowrap;${NUM}"><span class="w-tx" style="color:${C.text}">${esc(de(t.last))}</span>&nbsp;&nbsp;${move(t.change)}</div>
      </td>`).join('')}</tr></table></td></tr>`;
}

/** Kennzahlen in Zeilen zu höchstens drei (5 → 3 + 2, 4 → 2 + 2), damit nichts eng umbricht */
function kpisHtml(all) {
  const per = all.length <= 3 ? all.length : Math.ceil(all.length / Math.ceil(all.length / 3));
  const rows = [];
  for (let i = 0; i < all.length; i += per) rows.push(all.slice(i, i + per));
  return rows.map((r, j) => kpiRow(r, per, j === 0, j === rows.length - 1)).join('');
}

function kpiRow(list, per, first, last) {
  const w = Math.floor(100 / per);
  return `<table ${TBL} style="margin:${first ? 4 : 0}px 0 ${last ? 24 : 0}px"><tr>${list.map((k, i) => `
    <td class="kpi w-ln" width="${w}%" valign="top" style="padding:12px ${i === per - 1 ? 0 : 12}px 12px ${i ? 12 : 0}px;${first ? `border-top:1px solid ${C.line};` : ''}border-bottom:1px solid ${C.line};${i ? `border-left:1px solid ${C.line};` : ''}">
      <div class="w-mu" style="font-size:12px;line-height:16px;color:${C.muted}">${esc(k.label)}</div>
      <div class="${k.dir === undefined ? 'w-tx' : dirClass(k.dir)}" style="font-size:18px;line-height:26px;font-weight:600;color:${k.dir === undefined ? C.text : dirColor(k.dir)};white-space:nowrap;${NUM}">${esc(k.value)}</div>
      ${k.sub ? `<div class="${k.subDir === undefined ? 'w-mu' : dirClass(k.subDir)}" style="font-size:13px;line-height:18px;color:${k.subDir === undefined ? C.muted : dirColor(k.subDir)};${NUM}">${esc(k.sub)}</div>` : ''}
    </td>`).join('')}</tr></table>`;
}

function sectionTitle(t) {
  return `<div class="w-mu w-ln" style="font-size:12px;line-height:16px;letter-spacing:.5px;text-transform:uppercase;color:${C.muted};font-weight:600;padding:0 0 8px;border-bottom:1px solid ${C.line};margin:8px 0 2px">${esc(t)}</div>`;
}

const cell = (c) => (typeof c === 'object' && c?.html ? c.html : esc(c));
function tableHtml(b) {
  const right = (i) => b.align?.[i] === 'r';
  const pad = (i, n) => `padding:9px ${i === n - 1 ? 0 : 12}px 9px 0;`;
  const head = b.head ? `<tr>${b.head.map((h, i) => `<td class="w-mu" style="${pad(i, b.head.length)}font-size:12px;line-height:16px;color:${C.muted};text-align:${right(i) ? 'right' : 'left'}">${esc(h)}</td>`).join('')}</tr>` : '';
  if (!b.rows?.length) return '';   // leere Tabelle: Abschnitt entfällt
  const rows = b.rows.map((r, j) => `<tr>${r.map((c, i) => `<td class="w-tx w-ln" style="${pad(i, r.length)}${j || b.head ? `border-top:1px solid ${C.line2};` : ''}font-size:14px;line-height:20px;color:${C.text};text-align:${right(i) ? 'right' : 'left'};${right(i) ? `white-space:nowrap;${NUM}` : ''}">${cell(c)}</td>`).join('')}</tr>`).join('');
  return `${b.title ? sectionTitle(b.title) : ''}<table ${TBL} style="margin-bottom:24px">${head}${rows}</table>`;
}

/** Markierung vor einem Listeneintrag: Zeichen (✓, ✗ …) oder kleiner Punkt in gedämpfter Farbe */
function bullet(x) {
  const col = x.tone ? TONE[x.tone] ?? C.muted : x.dot ?? C.muted;
  if (x.icon && x.icon !== '●') return `<span style="color:${col};font-size:12px">${esc(x.icon)}</span>`;
  return `<span style="display:inline-block;width:6px;height:6px;border-radius:3px;background-color:${col};vertical-align:middle;margin-top:-2px"></span>`;
}

function listHtml(b) {
  const items = b.items.length ? b.items : [{ text: b.empty ?? '–', muted: true }];
  return `${b.title ? sectionTitle(b.title) : ''}<table ${TBL} style="margin-bottom:24px">${items.map((it) => {
    const x = typeof it === 'string' ? { text: it } : it;
    return `<tr><td width="16" valign="top" style="padding:9px 0;line-height:20px">${bullet(x)}</td>
      <td class="${x.muted ? 'w-mu' : 'w-tx'}" style="padding:8px 0;font-size:14px;line-height:21px;color:${x.muted ? C.muted : C.text}">${x.html ?? esc(x.text)}${x.meta ? `<br><span class="w-mu" style="color:${C.muted};font-size:12px;line-height:17px">${esc(x.meta)}</span>` : ''}</td></tr>`;
  }).join('')}</table>`;
}

const para = (t, extra = '') => `<p class="w-bd" style="margin:0 0 16px;font-size:15px;line-height:24px;color:${C.body};${extra}">${esc(t).replace(/\n/g, '<br>')}</p>`;
function textHtml(t) {
  return String(t ?? '').split(/\n{2,}/).filter((p) => p.trim()).map((p) => para(p)).join('');
}

function noteHtml(b) {
  const col = TONE[b.tone] ?? C.accent;
  return `<table ${TBL} style="margin:4px 0 24px"><tr>
    <td class="w-band" style="border-left:3px solid ${col};background-color:${C.band};padding:14px 16px;font-size:14px;line-height:22px;color:${C.text}"><span class="w-tx" style="color:${C.text}">${b.title ? `<b>${esc(b.title)}</b><br>` : ''}${esc(b.text)}</span></td></tr></table>`;
}

function preHtml(b) {
  return `${b.title ? sectionTitle(b.title) : ''}<table ${TBL} style="margin:8px 0 24px"><tr><td class="w-band w-tx" style="background-color:${C.band};padding:12px 14px;font-size:14px;line-height:21px;color:${C.text};white-space:pre-wrap;word-break:break-word">${esc(b.text)}</td></tr></table>`;
}

function blockHtml(b) {
  if (!b) return '';
  if (b.type === 'kpis') return kpisHtml(b.items);
  if (b.type === 'table') return tableHtml(b);
  if (b.type === 'list') return listHtml(b);
  if (b.type === 'note') return noteHtml(b);
  if (b.type === 'pre') return preHtml(b);
  return textHtml(b.text);
}

// ------------------------------------------------------------------ Textfassung
const cellText = (c) => (typeof c === 'object' && c ? c.text ?? '' : String(c ?? ''));
function blockText(b) {
  if (!b) return '';
  const head = (t) => (t ? `${t.toUpperCase()}\n${'-'.repeat(Math.min(60, t.length))}` : '');
  if (b.type === 'kpis') return b.items.map((k) => `${k.label}: ${k.value}${k.sub ? ` (${k.sub})` : ''}`).join('\n');
  if (b.type === 'table') return [head(b.title), ...b.rows.map((r) => `  • ${r.map(cellText).filter(Boolean).join('  ')}`)].filter(Boolean).join('\n');
  if (b.type === 'list') return [head(b.title), ...(b.items.length ? b.items.map((x) => `  • ${typeof x === 'string' ? x : x.text}${x.meta ? ` (${x.meta})` : ''}`) : [`  ${b.empty ?? '–'}`])].filter(Boolean).join('\n');
  if (b.type === 'note') return `${b.title ? `${b.title}: ` : ''}${b.text}`;
  if (b.type === 'pre') return [head(b.title), String(b.text ?? '')].filter(Boolean).join('\n');
  return String(b.text ?? '');
}

const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };

/**
 * @param {{subject:string, kicker?:string, title:string, preheader?:string, greeting?:string, blocks?:object[],
 *   cta?:{label:string, url:string}, ticker?:object[], baseUrl?:string, footer?:string, unsub?:boolean,
 *   footerLink?:{label:string, url:string}, dateLine?:string}} m
 *   unsub: Abbestell-Hinweis mit Link ins Spiel (für alle Mails, die Spieler abonniert haben)
 * @returns {{html:string, text:string}}
 */
export function renderMail(m) {
  const base = safeUrl(m.baseUrl);
  const cta = m.cta && safeUrl(m.cta.url);
  const footLink = m.footerLink && safeUrl(m.footerLink.url);
  const blocks = (m.blocks ?? []).filter(Boolean);
  const market = (m.ticker ?? []).slice(0, 3);
  const link = (href, label) => `<a class="w-ac" href="${esc(href)}" style="color:${C.accent};text-decoration:underline">${esc(label)}</a>`;
  const unsub = m.unsub ? `Abbestellen: ${base ? link(base, 'im Spiel') : 'im Spiel'} unter ${esc(MANAGE_PATH)}.` : '';
  const dark = `@media (prefers-color-scheme: dark){
  .w-page{background-color:${D.page}!important} .w-card{background-color:${D.card}!important;border-color:${D.line}!important}
  .w-band{background-color:${D.band}!important} .w-ln{border-color:${D.line}!important}
  .w-tx{color:${D.text}!important} .w-bd{color:${D.body}!important} .w-mu{color:${D.muted}!important} .w-ac{color:${D.accent}!important}
  .w-up{color:${D.up}!important} .w-dn{color:${D.down}!important} .w-btn{background-color:${D.btn}!important}
  .w-logo{background-color:${D.btn}!important} }`;
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(m.subject)}</title>
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}
${dark}
@media only screen and (max-width:520px){ .kpi{display:block!important;width:auto!important;border-left:0!important;border-top:0!important;padding:10px 0!important} .kpi:first-child{border-top:1px solid ${C.line}!important} .hide-s{display:none!important} .pad{padding-left:20px!important;padding-right:20px!important} }</style></head>
<body class="w-page" style="margin:0;padding:0;background-color:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">${esc(m.preheader ?? m.title)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table class="w-page" ${TBL} bgcolor="${C.page}" style="background-color:${C.page}"><tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:${SANS}">
<tr><td class="w-card w-ln" bgcolor="${C.card}" style="background-color:${C.card};border:1px solid ${C.line};border-radius:8px">
<table ${TBL}>
  <tr><td class="pad" style="padding:22px 32px 18px">
    <table ${TBL}><tr>
      <td width="38" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="w-logo" width="28" height="28" align="center" valign="middle" bgcolor="${C.accent}" style="width:28px;height:28px;border-radius:6px;background-color:${C.accent};font-size:15px;font-weight:700;color:#ffffff;line-height:28px;font-family:${SANS}">W</td></tr></table></td>
      <td valign="middle" style="font-size:16px;line-height:22px;font-family:${SANS}"><span class="w-tx" style="color:${C.text};font-weight:700">WiBoSim</span><span class="w-mu hide-s" style="color:${C.muted}">&nbsp;&nbsp;Börsenbrief</span></td>
      <td align="right" valign="middle" class="w-mu" style="font-size:13px;line-height:18px;color:${C.muted};white-space:nowrap;${NUM}font-family:${SANS}">${esc(m.dateLine ?? '')}</td>
    </tr></table></td></tr>
  ${market.length ? marketHtml(market) : `<tr><td class="w-ln" style="border-top:1px solid ${C.line};font-size:0;line-height:0;height:1px">&nbsp;</td></tr>`}
  <tr><td class="pad" style="padding:30px 32px 10px;font-family:${SANS}">
    ${m.kicker ? `<div class="w-ac" style="font-size:13px;line-height:18px;color:${C.accent};font-weight:600;padding-bottom:8px">${esc(m.kicker)}</div>` : ''}
    <h1 class="w-tx" style="margin:0 0 20px;font-size:24px;line-height:31px;color:${C.text};font-weight:700;letter-spacing:-.2px">${esc(m.title)}</h1>
    ${m.greeting ? para(m.greeting) : ''}
    ${blocks.map(blockHtml).join('\n')}
    ${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px"><tr><td class="w-btn" bgcolor="${C.accent}" style="background-color:${C.accent};border-radius:6px">
      <a href="${esc(cta)}" style="display:inline-block;padding:11px 20px;font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;font-family:${SANS}">${esc(m.cta.label)}</a></td></tr></table>` : ''}
  </td></tr>
</table></td></tr>
<tr><td class="pad w-mu" style="padding:20px 32px 8px;font-size:12px;line-height:18px;color:${C.muted};font-family:${SANS}">
  ${m.footer || unsub ? `<p style="margin:0 0 10px">${m.footer ? esc(m.footer) : ''}${m.footer && unsub ? ' ' : ''}${unsub}</p>` : ''}
  ${footLink ? `<p style="margin:0 0 10px">${link(footLink, m.footerLink.label)}</p>` : ''}
  <p style="margin:0 0 10px">${esc(DISCLAIMER)}</p>
  ${base ? `<p style="margin:0">WiBoSim · ${link(base, hostOf(base))}</p>` : ''}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [
    `WiBoSim Börsenbrief${m.dateLine ? ` · ${m.dateLine}` : ''}`,
    market.length ? `Markt: ${market.map((t) => `${t.symbol} ${de(t.last)} (${pct(t.change)})`).join(' · ')}` : '',
    '', m.kicker ?? '', m.title, '='.repeat(Math.min(60, String(m.title ?? '').length)), '',
    ...(m.greeting ? [m.greeting, ''] : []),
    ...blocks.map((b) => `${blockText(b)}\n`),
    cta ? `${m.cta.label}: ${cta}` : '',
    '', '--',
    m.footer ?? '',
    m.unsub ? `Abbestellen: im Spiel unter ${MANAGE_PATH}${base ? ` (${base})` : ''}.` : '',
    footLink ? `${m.footerLink.label}: ${footLink}` : '',
    DISCLAIMER,
    base ? `WiBoSim · ${base}` : '',
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim();
  return { html, text };
}
