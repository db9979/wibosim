// Konto-Kennzeichnung: In welchem Depot handelt man gerade? Hauptdepot, Battle-Depot oder Clan-Fonds bekommen je eine
// eigene Akzentfarbe (--acc-main/--acc-battle/--acc-fund in style.css), ein Symbol und einen Namen. Genutzt von Orderticket,
// Ausführungsmeldungen, Depot-, Battle- und Fondsansicht – Farbe nie allein, immer mit Symbol und Text.
import { S } from './state.js';
import { esc, eur } from './util.js';
import { icon } from './icons.js';

export const ACC_KINDS = {
  main: { short: 'Hauptdepot', icon: 'depot' },
  battle: { short: 'Battle-Depot', icon: 'swords' },
  fund: { short: 'Clan-Fonds', icon: 'clan' },
};

/** Depotdaten eines Kontos ('main' | 'battle' | 'fund'), null wenn es (gerade) keins gibt */
export function accPortfolio(acc) {
  return acc === 'battle' ? S.battlePortfolio ?? null : acc === 'fund' ? S.fundPortfolio ?? null : S.portfolio ?? null;
}

/** Hat der Spieler neben dem Hauptdepot noch ein Konto, aus dem er handeln kann? */
export const multiAcc = () => !!(S.battlePortfolio || S.fundPortfolio);

/** Kurzname: „Hauptdepot“, „Battle-Depot“, „Clan-Fonds“ */
export const accShort = (acc) => (ACC_KINDS[acc] ?? ACC_KINDS.main).short;

/** Gegner im laufenden Battle (oder null) */
function battleOpp() {
  const b = S.battle ?? S.battles?.active;
  const me = S.profile?.name;
  if (!b || !me) return null;
  return b.aName === me ? b.bName : b.bName === me ? b.aName : null;
}

/** Langer Name: „Battle-Depot gegen Bia“, „Clan-Fonds Die Bullen“ */
export function accLong(acc) {
  if (acc === 'battle') { const o = battleOpp(); return o ? `Battle-Depot gegen ${o}` : 'Battle-Depot'; }
  if (acc === 'fund') { const n = String(S.fundPortfolio?.name ?? '').replace(/\s*\(Fonds\)$/, ''); return n ? `Clan-Fonds ${n}` : 'Clan-Fonds'; }
  return 'Hauptdepot';
}

/** CSS-Klasse für Rahmen/Kopf in der Kontofarbe */
export const accCls = (acc) => `acc-k-${ACC_KINDS[acc] ? acc : 'main'}`;

/** Kleines Kontoschild (Symbol + Kurzname) für Überschriften und Listen */
export function accTagHtml(acc, { long = false } = {}) {
  const k = ACC_KINDS[acc] ? acc : 'main';
  return `<span class="acc-tag ${accCls(k)}">${icon(ACC_KINDS[k].icon, { size: 14 })}${esc(long ? accLong(k) : accShort(k))}</span>`;
}

/**
 * Kontoband: „Du handelst im Battle-Depot gegen Bia · Kaufkraft 12.345 €“.
 * lost: Konto gibt es nicht mehr (Battle beendet) – Warnung statt Ausweichen ins Hauptdepot.
 * switchMain: Link „stattdessen im Hauptdepot handeln“; lead: Vorspann (Standard „Du handelst im“).
 */
export function accBandHtml(acc, { lost = false, switchMain = false, lead = 'Du handelst im', kpi = 'Kaufkraft', value } = {}) {
  const k = ACC_KINDS[acc] ? acc : 'main';
  if (lost) {
    const what = k === 'fund' ? 'Der Clan-Fonds ist nicht mehr verfügbar' : 'Das Battle ist beendet';
    return `<div class="acc-band acc-k-lost" role="alert">${icon('warn', { size: 22, cls: 'acc-ic' })}
      <span class="acc-txt"><b>${esc(accShort(k))} nicht mehr verfügbar</b><small>${esc(what)}. Orders werden nicht ins Hauptdepot umgeleitet.</small></span>
      <button type="button" class="btn small acc-go" data-acc="main">Im Hauptdepot weiterhandeln</button></div>`;
  }
  const p = accPortfolio(k);
  const v = value !== undefined ? value : p?.available;
  return `<div class="acc-band ${accCls(k)}">${icon(ACC_KINDS[k].icon, { size: 22, cls: 'acc-ic' })}
    <span class="acc-txt"><small>${esc(lead)}</small><b>${esc(accLong(k))}</b></span>
    ${v !== null && v !== undefined ? `<span class="acc-kpi"><small>${esc(kpi)}</small><b class="num">${eur(v)}</b></span>` : ''}
    ${switchMain && k !== 'main' ? '<button type="button" class="linkish acc-sw" data-acc="main">stattdessen im Hauptdepot handeln</button>' : ''}</div>`;
}
