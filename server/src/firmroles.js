// Lieferkette der Spielerfirmen, Stufe 4: Zuständigkeiten im Gründerteam (docs/LIEFERKETTE.md Abschnitt 7.1–7.5).
//
// Der Gründer kann Mitgründern die Bereiche Einkauf, Lager und Logistik sowie Vertrieb übertragen (höchstens zwei je
// Mitgründer). Der Zuständige entscheidet dann selbst – Entscheidungen, Autopilot und Aktionen des Bereichs (firmsc.js
// areaFirm) –, „Mein Tag“ zeigt ihm die Einträge, dem Gründer nur noch im Blick. Der Gründer kann als Vorstand jederzeit
// selbst entscheiden; der Zuständige erfährt davon. Verpasste Fristen entscheidet der Autopilot wie bisher (by 'auto') und
// zählen hoch; ab ROLE_WARN schlägt „Mein Tag“ dem Gründer vor, die Rolle zurückzunehmen, ab firmScRoleMissMax wird sie
// frei. Steigt ein Mitgründer aus (oder wird Gründer), wird seine Rolle frei.
//
// Grundsätze: Rollen ändern nichts an Kasse, Gewinnniveau oder Kurs – sie verteilen nur, wer entscheidet. Der Autopilot
// bleibt die Bezugspolitik; ohne Zuweisung ist alles wie in Stufe 3. Rollen gibt es nur für Mitgründer (Gründergruppe,
// gebunden an Handelsfenster und Insidersperren); ein Spieler ist höchstens an einer Firma beteiligt.
import * as SC from './firmsc.js';
import * as R from './firmrules.js';
import { registerTodo } from './todo.js';
import { registerStage } from './scstages.js';   // nicht über SC: Importkreis
import { clamp } from './util.js';

/** Stand des Zustands mit Stufe 4 (pf.sc.v): 4 = Stufe 3 (salesrules.SALES_V) */
export const ROLES_V = 5;
export const ROLE_AREAS = ['einkauf', 'logistik', 'vertrieb'];
/** höchstens so viele Bereiche je Mitgründer */
export const ROLE_MAX = 2;
/** ab so vielen verpassten Fristen in Folge schlägt „Mein Tag“ dem Gründer die Rücknahme vor */
export const ROLE_WARN = 3;
const LABEL = { einkauf: 'Einkauf', logistik: 'Lager und Logistik', vertrieb: 'Vertrieb' };
const TAB = { einkauf: 'geschaeft/einkauf', logistik: 'geschaeft/logistik', vertrieb: 'geschaeft/vertrieb' };
const missMax = (F) => clamp(Math.round(Number(F.cfg.firmScRoleMissMax ?? 6)), 2, 20);
const fresh = () => ({ pid: null, name: null, since: null, missed: 0, n: 0 });

// ====================================================================== Zustand und Migration (Abschnitt 7.8)
/** pf.roles anlegen (Migration v4 → 5): alle Bereiche ohne Zuständigen – es entscheidet wie bisher der Gründer bzw. der Autopilot */
export function ensureRoles(F, pf) {
  if (!SC.rolesOn(F) || !pf) return null;
  pf.roles ??= {};
  for (const a of ROLE_AREAS) pf.roles[a] = { ...fresh(), ...(pf.roles[a] ?? {}) };
  if (pf.sc) pf.sc.v = Math.max(pf.sc.v ?? 1, ROLES_V);
  return pf.roles;
}
/** Bereiche eines Mitgründers */
const areasOfPid = (pf, pid) => ROLE_AREAS.filter((a) => pf.roles?.[a]?.pid === pid);
const tellOne = (F, pid, title, text, area = 'personal/fuehrung') => F.g?.notify?.(pid, { kind: 'firm', title, text, action: { view: 'gruender', area } });

function free(F, pf, area, why, { tellFounder = true, tellPid = true } = {}) {
  const r = pf.roles?.[area];
  if (!r?.pid) return;
  const pid = r.pid, name = r.name ?? pf.holders?.[pid]?.name ?? 'Mitgründer';
  pf.roles[area] = fresh();
  SC.logEntry(F, pf, area, 'rolle', `${name} ist nicht mehr für ${LABEL[area]} zuständig (${why})`);
  F.logDecision?.(pf, { kind: 'depth', text: `Zuständigkeit ${LABEL[area]}: ${name} – ${why}` });
  if (tellPid && pf.holders?.[pid]) tellOne(F, pid, `${pf.name}: ${LABEL[area]} abgegeben`, `Du bist nicht mehr für ${LABEL[area]} zuständig (${why}). Es entscheidet wieder der Vorstand bzw. der Autopilot.`);
  if (tellFounder && pf.owner && pf.owner !== pid) tellOne(F, pf.owner, `${pf.name}: ${LABEL[area]} wieder beim Vorstand`, `${name} ist nicht mehr zuständig (${why}).`);
  F.touch?.();
}

// ====================================================================== Spieler-Aktion firmRole
/**
 * {op: 'assign', role, pid} – nur der Gründer, nur an Mitgründer, höchstens ROLE_MAX Bereiche je Mitgründer.
 * {op: 'release', role} – der Gründer oder der Zuständige selbst.
 */
export function role(F, p, o = {}) {
  if (!SC.rolesOn(F)) throw new Error('Zuständigkeiten (Lieferkette Stufe 4) sind derzeit abgeschaltet');
  const op = String(o.op ?? ''), area = String(o.role ?? '');
  if (!ROLE_AREAS.includes(area)) throw new Error('Bereich: Einkauf, Logistik oder Vertrieb');
  if (op === 'assign') {
    const pf = F.founderFirm(p);
    if (pf.status === 'ipo' || pf.status === 'closed') throw new Error('Während der Zeichnung werden keine Zuständigkeiten vergeben');
    ensureRoles(F, pf);
    const pid = String(o.pid ?? '');
    const h = pf.holders?.[pid];
    if (!h || h.role !== 'cofounder') throw new Error('Zuständig werden nur Mitgründer dieser Firma');
    if (pf.roles[area].pid === pid) throw new Error(`${h.name} ist schon zuständig`);
    if (areasOfPid(pf, pid).length >= ROLE_MAX) throw new Error(`Höchstens ${ROLE_MAX} Bereiche je Mitgründer`);
    const prev = pf.roles[area].pid;
    if (prev) free(F, pf, area, `${h.name} übernimmt`, { tellFounder: false });
    pf.roles[area] = { ...fresh(), pid, name: h.name, since: F.g.day };
    SC.logEntry(F, pf, area, 'rolle', `${h.name} ist jetzt für ${LABEL[area]} zuständig`);
    F.logDecision?.(pf, { kind: 'depth', text: `Zuständigkeit ${LABEL[area]}: ${h.name}` });
    tellOne(F, pid, `${pf.name}: Du bist für ${LABEL[area]} zuständig`, `${pf.ownerName ?? 'Der Gründer'} überträgt dir ${LABEL[area]}. Entscheidungen des Bereichs erscheinen jetzt in deinem „Mein Tag“; nach Ablauf der Frist gilt die Empfehlung des Autopiloten.`, TAB[area]);
  } else if (op === 'release') {
    const pf = F.firmOf ? F.firmOf(p.id) : F.founderFirm(p);
    if (!pf) throw new Error('Du hast keine Firma');
    ensureRoles(F, pf);
    const r = pf.roles[area];
    if (!r.pid) throw new Error('Für diesen Bereich ist niemand zuständig');
    if (pf.owner !== p.id && r.pid !== p.id) throw new Error('Das darf nur der Gründer oder der Zuständige selbst');
    free(F, pf, area, pf.owner === p.id ? 'vom Vorstand zurückgenommen' : 'selbst abgegeben', { tellPid: pf.owner === p.id, tellFounder: pf.owner !== p.id });
  } else throw new Error('Unbekannte Aktion (assign oder release)');
  F.touch?.();
  return F.view(p);
}

// ====================================================================== Takt und Entscheidungen
/** täglich: Rollen ungültig gewordener Mitgründer freigeben (Ausstieg, Gründerwechsel) */
export function prune(F, pf) {
  if (!pf?.roles) return;
  for (const a of ROLE_AREAS) {
    const pid = pf.roles[a]?.pid;
    if (pid && pf.holders?.[pid]?.role !== 'cofounder') free(F, pf, a, pf.holders?.[pid] ? 'jetzt Gründer' : 'nicht mehr beteiligt', { tellPid: false });
  }
}
function rolesDay(F, pf) {
  if (pf.status === 'closed') return;
  if (SC.rolesOn(F)) ensureRoles(F, pf);
  prune(F, pf);   // auch ruhend (Stufe < 4): Zuständigkeiten Ausgestiegener nicht mitschleppen
}
/** nach jeder Entscheidung (firmsc.resolve): eigene Entscheidung zählt, verpasste Frist zählt hoch, Vorstand informiert */
function resolved(F, pf, d, by, quiet) {
  const pid = SC.areaPid(F, pf, d.area);
  if (!pid) return;
  const r = pf.roles[d.area];
  if (by === pid) { r.n = (r.n ?? 0) + 1; r.missed = 0; return; }
  if (by === 'auto') {
    if (quiet) return;   // Ruhemodus und Überlastungsschutz sind keine verpasste Frist
    r.missed = (r.missed ?? 0) + 1;
    if (r.missed >= missMax(F)) free(F, pf, d.area, `${r.missed} Fristen in Folge verpasst`);
    return;
  }
  if (by === pf.owner) tellOne(F, pid, `${pf.name}: Der Vorstand hat entschieden`, `${d.title}: ${d.opts?.find((o) => o.id === d.opt)?.label ?? '–'} (${LABEL[d.area]}).`, TAB[d.area]);
}

// ====================================================================== Ansichten
/** Karte „Zuständigkeiten“ (Team) für die Gründergruppe */
function rolesView(F, pf, p) {
  if (!SC.rolesOn(F) || !pf) return null;
  ensureRoles(F, pf);
  const vp = R.keyOf?.(pf, 'vertrieb');
  const cof = Object.entries(pf.holders ?? {}).filter(([, h]) => h.role === 'cofounder').map(([pid, h]) => ({ pid, name: h.name, areas: areasOfPid(pf, pid) }));
  return {
    roles: {
      areas: ROLE_AREAS.map((a) => {
        const r = pf.roles[a];
        const pid = SC.areaPid(F, pf, a);
        return { id: a, label: LABEL[a], pid, name: pid ? r.name ?? pf.holders[pid].name : null, since: pid ? r.since : null, missed: pid ? r.missed ?? 0 : 0, n: pid ? r.n ?? 0 : 0, mode: pf.sc?.auto?.[a] ?? 'vorschlag',
          deputy: a === 'vertrieb' && vp ? `${R.KEY_ROLES.vertrieb?.title ?? 'Vertriebsvorstand'} ${vp.name}` : null, open: (pf.sc?.dec ?? []).filter((y) => y.area === a).length };
      }),
      cofounders: cof, founder: pf.ownerName ?? null, canAssign: !!p && pf.owner === p.id, me: p?.id ?? null,
      max: ROLE_MAX, warn: ROLE_WARN, missMax: missMax(F),
    },
  };
}
function adminRowRoles(F, pf) {
  if (!pf.roles) return null;
  return { roles: Object.fromEntries(ROLE_AREAS.map((a) => [a, pf.roles[a]?.pid ? `${pf.roles[a].name ?? pf.roles[a].pid} (${pf.roles[a].n ?? 0} Entscheidungen, ${pf.roles[a].missed ?? 0} verpasst)` : null])) };
}
function diagRoles(F, list) {
  if (!SC.rolesOn(F)) return null;
  let firms = 0, withRole = 0, n = 0, missed = 0;
  const per = { einkauf: 0, logistik: 0, vertrieb: 0 };
  for (const pf of list) {
    if (!pf.roles) continue;
    firms++;
    let any = false;
    for (const a of ROLE_AREAS) {
      const r = pf.roles[a];
      if (!r?.pid) continue;
      any = true; per[a]++; n += r.n ?? 0; missed += r.missed ?? 0;
    }
    if (any) withRole++;
  }
  return { rollen: { firmen: firms, mitZustaendigen: withRole, jeBereich: per, entscheidungenZustaendige: n, fristenOffenVerpasst: missed } };
}

registerStage({
  day: (F, pf) => rolesDay(F, pf),
  resolved: (F, pf, d, by, quiet) => resolved(F, pf, d, by, quiet),
  shift(pf, d) { for (const a of ROLE_AREAS) { const r = pf.roles?.[a]; if (r && Number.isFinite(r.since)) r.since += d; } },
  view: (F, pf, p) => rolesView(F, pf, p),
  adminRow: (F, pf) => adminRowRoles(F, pf),
  diag: (F, list) => diagRoles(F, list),
});

// ====================================================================== „Mein Tag“: Rolle zurücknehmen? (Gründer, im Blick)
registerTodo('firmscRoles', (g, p) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf?.roles || pf.status === 'closed' || pf.owner !== p.id || !SC.rolesOn(F)) return [];
  const out = [];
  for (const a of ROLE_AREAS) {
    const r = pf.roles[a];
    if (!SC.areaPid(F, pf, a) || (r.missed ?? 0) < ROLE_WARN) continue;
    out.push({ id: `firm-sc-rolle-${pf.id}-${a}`, group: 'watch', icon: 'alarm', title: `${pf.name}: Zuständigkeit ${LABEL[a]} zurücknehmen?`,
      detail: `${r.name} hat ${r.missed} Fristen in Folge verstreichen lassen (es galt jeweils die Empfehlung). Ab ${missMax(F)} wird die Rolle frei.`, target: { view: 'gruender', area: 'personal/fuehrung' } });
  }
  return out;
});
