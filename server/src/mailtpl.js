// HTML-Vorlage für alle E-Mails im Stil eines Börsenbriefs, im Look des Farbschemas „Börse“
// (Nachtblau, Lichtkante Blau→Grün, abgerundete Karten). Verläufe sind nur Zugabe: jede Fläche hat
// eine feste Hintergrundfarbe, damit Outlook & Co. sauber bleiben.
// Nur Tabellen und Inline-Stile (Outlook, Apple Mail, Gmail), keine externen Bilder oder Schriften.
// Jede Mail hat zusätzlich eine reine Textfassung.

const C = {
  bg: '#070b13', card: '#111a2c', card2: '#0b1220', line: '#223150', text: '#e8edf6', muted: '#8d9ab1', head: '#b7c3da',
  accent: '#4c8dff', accent2: '#2f6fe4', up: '#2bd36b', down: '#ff5c5c', link: '#7fb0ff', warn: '#f5b942',
};
const EDGE = `linear-gradient(90deg,${C.accent},${C.up})`;
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const de = (x, d = 2) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
/** Prozent mit Vorzeichen (x in Prozentpunkten) */
export const pct = (x, d = 2) => (Number.isFinite(x) ? `${x > 0 ? '+' : x < 0 ? '−' : '±'}${de(Math.abs(x), d)} %` : '–');
export const eur = (x, d = 2) => (Number.isFinite(x) ? `${x < 0 ? '−' : ''}${de(Math.abs(x), d)} €` : '–');
export const num = de;
const dirColor = (d) => (d > 0 ? C.up : d < 0 ? C.down : C.muted);
const arrow = (d) => (d > 0 ? '▲' : d < 0 ? '▼' : '■');
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

/** Kursbewegung als farbiges Stück HTML */
export const move = (x, d = 2) => `<span style="color:${dirColor(x)};font-family:${MONO};white-space:nowrap">${arrow(x)}&nbsp;${esc(pct(x, d))}</span>`;

// ------------------------------------------------------------------ Bausteine
function tickerHtml(items) {
  if (!items?.length) return '';
  const cells = items.slice(0, 6).map((t) => `<span style="display:inline-block;padding:3px 14px 3px 0;white-space:nowrap;font-family:${MONO};font-size:12px;color:${C.text}"><b>${esc(t.symbol)}</b>&nbsp;${esc(de(t.last))}&nbsp;<span style="color:${dirColor(t.change)}">${arrow(t.change)}&nbsp;${esc(pct(t.change))}</span></span>`).join(' ');
  return `<tr><td style="background:${C.card2};border-bottom:1px solid ${C.line};padding:7px 24px;line-height:1.6">${cells}</td></tr>`;
}

function kpisHtml(list) {
  const w = Math.floor(100 / list.length);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px"><tr>${list.map((k, i) => `
    <td class="kpi" width="${w}%" valign="top" style="padding:12px 14px;background:${C.card2};border:1px solid ${C.line};${i ? 'border-left:0;' : 'border-radius:12px 0 0 12px;'}${i === list.length - 1 ? 'border-radius:0 12px 12px 0;' : ''}${list.length === 1 ? 'border-radius:12px;' : ''}">
      <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${C.muted}">${esc(k.label)}</div>
      <div style="font-family:${MONO};font-size:19px;font-weight:700;color:${k.dir === undefined ? C.text : dirColor(k.dir)};padding-top:4px;white-space:nowrap">${esc(k.value)}</div>
      ${k.sub ? `<div style="font-size:12px;color:${k.subDir === undefined ? C.muted : dirColor(k.subDir)};padding-top:2px;font-family:${MONO}">${esc(k.sub)}</div>` : ''}
    </td>`).join('')}</tr></table>`;
}

function sectionTitle(t) {
  return `<div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:${C.head};font-weight:700;padding:6px 0 8px;border-bottom:1px solid ${C.line};margin-bottom:6px">${esc(t)}</div>`;
}

function tableHtml(b) {
  const al = (i) => (b.align?.[i] === 'r' ? 'right' : 'left');
  const head = b.head ? `<tr>${b.head.map((h, i) => `<td style="padding:6px 8px;font-size:11px;color:${C.muted};text-transform:uppercase;letter-spacing:.6px;text-align:${al(i)}">${esc(h)}</td>`).join('')}</tr>` : '';
  const rows = b.rows.map((r) => `<tr>${r.map((c, i) => `<td style="padding:8px;border-top:1px solid ${C.line};font-size:13px;color:${C.text};text-align:${al(i)};${b.align?.[i] === 'r' ? `font-family:${MONO};white-space:nowrap;` : ''}">${typeof c === 'object' && c?.html ? c.html : esc(c)}</td>`).join('')}</tr>`).join('');
  return `${b.title ? sectionTitle(b.title) : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px">${head}${rows}</table>`;
}

function listHtml(b) {
  const items = b.items.length ? b.items : [{ text: b.empty ?? '–', muted: true }];
  return `${b.title ? sectionTitle(b.title) : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px">${items.map((it) => {
    const x = typeof it === 'string' ? { text: it } : it;
    return `<tr><td width="18" valign="top" style="padding:6px 0;color:${x.dot ?? C.accent};font-size:13px">${x.icon ? esc(x.icon) : '›'}</td>
      <td style="padding:6px 0;font-size:14px;line-height:1.45;color:${x.muted ? C.muted : C.text}">${x.html ?? esc(x.text)}${x.meta ? ` <span style="color:${C.muted};font-size:12px">· ${esc(x.meta)}</span>` : ''}</td></tr>`;
  }).join('')}</table>`;
}

function textHtml(t) {
  return String(t ?? '').split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:${C.text}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}

function noteHtml(b) {
  const col = b.tone === 'bad' ? C.down : b.tone === 'good' ? C.up : b.tone === 'warn' ? C.warn : C.accent;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px"><tr>
    <td style="border-left:3px solid ${col};background:${C.card2};border-radius:0 10px 10px 0;padding:12px 14px;font-size:14px;line-height:1.5;color:${C.text}">${b.title ? `<b style="color:${col}">${esc(b.title)}</b><br>` : ''}${esc(b.text)}</td></tr></table>`;
}

function blockHtml(b) {
  if (!b) return '';
  if (b.type === 'kpis') return kpisHtml(b.items);
  if (b.type === 'table') return tableHtml(b);
  if (b.type === 'list') return listHtml(b);
  if (b.type === 'note') return noteHtml(b);
  if (b.type === 'pre') return `${b.title ? sectionTitle(b.title) : ''}<pre style="white-space:pre-wrap;word-break:break-word;font-family:${MONO};font-size:12px;line-height:1.5;color:${C.text};background:${C.card2};border:1px solid ${C.line};border-radius:10px;padding:12px;margin:0 0 18px">${esc(b.text)}</pre>`;
  return textHtml(b.text);
}

// ------------------------------------------------------------------ Textfassung
function blockText(b) {
  if (!b) return '';
  if (b.type === 'kpis') return b.items.map((k) => `${k.label}: ${k.value}${k.sub ? ` (${k.sub})` : ''}`).join('\n');
  if (b.type === 'table') return [b.title ? `${b.title.toUpperCase()}` : '', ...b.rows.map((r) => `  • ${r.map((c) => (typeof c === 'object' && c ? c.text ?? '' : c)).join('  ')}`)].filter(Boolean).join('\n');
  if (b.type === 'list') return [b.title ? b.title.toUpperCase() : '', ...(b.items.length ? b.items.map((x) => `  • ${typeof x === 'string' ? x : x.text}${x.meta ? ` (${x.meta})` : ''}`) : [`  ${b.empty ?? '–'}`])].filter(Boolean).join('\n');
  if (b.type === 'note') return `${b.title ? `${b.title}: ` : ''}${b.text}`;
  return String(b.text ?? '');
}

/**
 * @param {{subject:string, kicker?:string, title:string, preheader?:string, greeting?:string, blocks?:object[],
 *   cta?:{label:string, url:string}, ticker?:object[], baseUrl?:string, footer?:string, footerLink?:{label:string, url:string}, dateLine?:string}} m
 * @returns {{html:string, text:string}}
 */
export function renderMail(m) {
  const base = safeUrl(m.baseUrl);
  const cta = m.cta && safeUrl(m.cta.url);
  const footLink = m.footerLink && safeUrl(m.footerLink.url);
  const blocks = (m.blocks ?? []).filter(Boolean);
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"><title>${esc(m.subject)}</title>
<style>@media only screen and (max-width:520px){ .kpi{display:block!important;width:auto!important;border-left:1px solid ${C.line}!important;border-top:0!important} .kpi:first-child{border-top:1px solid ${C.line}!important} .kpi{border-radius:0!important} .kpi:first-child{border-radius:12px 12px 0 0!important} .kpi:last-child{border-radius:0 0 12px 12px!important} .kpi:only-child{border-radius:12px!important} .hide-s{display:none!important} .pad{padding-left:16px!important;padding-right:16px!important} }</style></head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${esc(m.preheader ?? m.title)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background-color:${C.bg};background-image:radial-gradient(700px 360px at 85% 0%,rgba(76,141,255,.16),transparent 70%),radial-gradient(600px 320px at 0% 100%,rgba(43,211,107,.08),transparent 70%)"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.card}" style="width:100%;max-width:640px;background-color:${C.card};background-image:linear-gradient(180deg,#141d31,#0c1322);border:1px solid ${C.line};border-radius:16px;overflow:hidden;font-family:${SANS}">
  <tr><td style="padding:18px 24px;background-color:#0b111e">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td width="40" valign="middle" style="padding-right:10px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="32" height="32" align="center" valign="middle" bgcolor="${C.accent2}" style="width:32px;height:32px;border-radius:9px;background-color:${C.accent2};background-image:linear-gradient(135deg,${C.accent},${C.accent2});font-size:19px;font-weight:900;color:#ffffff;line-height:32px">W</td></tr></table></td>
      <td valign="middle" style="font-size:22px;font-weight:800;letter-spacing:.3px;color:${C.text}">Wi<span style="color:${C.accent}">Bo</span>Sim <span class="hide-s" style="font-size:11px;font-weight:600;letter-spacing:1.6px;color:${C.muted};text-transform:uppercase">&nbsp;Börsenbrief</span></td>
      <td align="right" valign="middle" style="font-size:12px;color:${C.muted};font-family:${MONO};white-space:nowrap">${esc(m.dateLine ?? '')}</td>
    </tr></table></td></tr>
  <tr><td height="2" bgcolor="${C.accent}" style="height:2px;line-height:2px;font-size:0;background-color:${C.accent};background-image:${EDGE}">&nbsp;</td></tr>
  ${tickerHtml(m.ticker)}
  <tr><td class="pad" style="padding:26px 24px 8px">
    ${m.kicker ? `<div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:${C.accent};font-weight:700;padding-bottom:6px">${esc(m.kicker)}</div>` : ''}
    <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:${C.text};font-weight:800">${esc(m.title)}</h1>
    ${m.greeting ? `<p style="margin:0 0 14px;font-size:15px;color:${C.text}">${esc(m.greeting)}</p>` : ''}
    ${blocks.map(blockHtml).join('\n')}
    ${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px"><tr><td bgcolor="${C.accent2}" style="background-color:${C.accent2};background-image:linear-gradient(135deg,${C.accent},${C.accent2});border-radius:10px">
      <a href="${esc(cta)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;letter-spacing:.3px">${esc(m.cta.label)} &rarr;</a></td></tr></table>` : ''}
  </td></tr>
  <tr><td style="padding:16px 24px 20px;border-top:1px solid ${C.line};background:${C.card2};font-size:12px;line-height:1.5;color:${C.muted}">
    ${m.footer ? `${esc(m.footer)}<br>` : ''}${footLink ? `<a href="${esc(footLink)}" style="color:${C.link};text-decoration:underline">${esc(m.footerLink.label)}</a><br>` : ''}WiBoSim ist ein Börsenspiel mit Spielgeld – alle Unternehmen, Kurse und Institutionen sind erfunden. Keine Anlageberatung.
    ${base ? `<br><a href="${esc(base)}" style="color:${C.link};text-decoration:none">${esc(base.replace(/\/$/, ''))}</a>` : ''}
  </td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    `WIBOSIM BÖRSENBRIEF${m.dateLine ? ` · ${m.dateLine}` : ''}`,
    m.ticker?.length ? m.ticker.slice(0, 6).map((t) => `${t.symbol} ${de(t.last)} ${pct(t.change)}`).join(' | ') : '',
    '', m.kicker ? m.kicker.toUpperCase() : '', m.title, '',
    m.greeting ?? '',
    ...blocks.map((b) => `${blockText(b)}\n`),
    cta ? `${m.cta.label}: ${cta}` : '',
    '', '—', m.footer ?? '', footLink ? `${m.footerLink.label}: ${footLink}` : '', 'WiBoSim – Börsenspiel mit Spielgeld, alle Unternehmen und Kurse sind erfunden.', base,
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim();
  return { html, text };
}
