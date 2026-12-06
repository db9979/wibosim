// Akku-Auswertung je Infomonitor (Spiel: Einstellungen › Infomonitor › Diagnose, „Akku“):
//   - Verlauf d.bh: ein Punkt je Abruf, ausgedünnt auf höchstens einen je BATT_STEP_MIN Minuten, BATT_DAYS Tage
//     ([Minute, Prozent] bzw. [Minute, Prozent, 1], wenn das Gerät dabei lud – X-Diag ch/us)
//   - gemessener Verbrauch in %/Tag und mAh/Tag: nur Entladezeiten zählen; Ladezeiten (Anstieg um mehr als 1 Punkt oder
//     Ladekennung) und lange Funkpausen (Gerät aus) fallen aus der Steigung heraus. Daraus die Prognose mit Datum.
//   - Was kostet am meisten Strom? d.use zählt die Weckabrufe je angezeigter Seite samt Takt, die Tastendrücke und die
//     gemeldeten Zeiten (X-Diag wm/fm/dm/am: WLAN, Abruf, Zeichnen, wach). Die Anteile sind eine Schätzung mit
//     Datenblattwerten (WLAN ≈ 90 mA, Zeichnen ≈ 25 mA, Warten ≈ 15 mA, Tiefschlaf ≈ 0,05 mA; docs/INFOMONITOR.md).
// Gespeichert in eink_devices (Felder bh und use); der Verlauf geht nur ausgedünnt an den Browser des Besitzers.

/** Akku-Verlauf je Gerät: höchstens ein Punkt je Stunde, 30 Tage */
export const BATT_STEP_MIN = 60, BATT_DAYS = 30;
/** Nennkapazität für die Umrechnung von % in mAh (Schätzung, docs/INFOMONITOR.md) */
export const BATT_MAH = 650;
/** Ströme in mA (Schätzung aus Datenblattwerten) */
export const CURRENT_MA = Object.freeze({ wifi: 90, draw: 25, wait: 15, sleep: 0.05 });
/** Zeiten je Aufwachen ohne Meldung des Geräts (ms; Firmware vor 1.3.0): Wecker 3 s wach, Taste 30 s */
const DEFAULT_MS = Object.freeze({ timer: { wifi: 4200, fetch: 1200, draw: 1500, awake: 9000 }, button: { wifi: 4200, fetch: 1200, draw: 3000, awake: 36000 } });
/** Zählwerk: älter als so viele Tage → halbieren (jüngere Gewohnheiten zählen mehr) */
const USE_WINDOW_DAYS = 14;
/** Pause ohne Punkt, die nicht als Entladen zählt (Gerät aus, ohne WLAN) */
const GAP_MIN = 36 * 60;
const MIN_PER_DAY = 1440;

const clean = (hist) => (Array.isArray(hist) ? hist.filter((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1])) : []);

/**
 * Akkustand eines Abrufs in den Verlauf: höchstens ein Punkt je BATT_STEP_MIN Minuten, begrenzt auf BATT_DAYS Tage
 * (und BATT_DAYS · 24 + 2 Punkte). charging = das Gerät lädt gerade (Punkt bekommt die Ladekennung).
 * @returns {boolean} Punkt gespeichert
 */
export function recordBattery(d, pct, now, charging = false) {
  if (!Number.isFinite(pct)) return false;
  const m = Math.floor(now / 60_000);
  const h = Array.isArray(d.bh) ? d.bh : (d.bh = []);
  if (h.length && m - h.at(-1)[0] < BATT_STEP_MIN) return false;
  h.push(charging ? [m, pct, 1] : [m, pct]);
  while (h.length && m - h[0][0] > BATT_DAYS * MIN_PER_DAY) h.shift();
  if (h.length > BATT_DAYS * 24 + 2) h.splice(0, h.length - BATT_DAYS * 24 - 2);
  return true;
}

/**
 * Gemessener Verbrauch aus dem Verlauf. Ladezeiten (Anstieg um mehr als 1 Punkt, Ladekennung an einem der beiden Punkte)
 * und Pausen über GAP_MIN zählen nicht; Schwankungen um einen Punkt gleichen sich über die Zeit aus.
 * @returns {{perDay: number|null, mahDay: number|null, days: number|null, until: number|null, measured: number, drop: number,
 *   charges: number, charging: boolean, text: string}}
 */
export function batteryUse(hist, now = Date.now(), { capacity = BATT_MAH } = {}) {
  const h = clean(hist);
  const out = { perDay: null, mahDay: null, days: null, until: null, measured: 0, drop: 0, charges: 0, charging: false, text: 'Prognose nach ein paar Tagen' };
  if (!h.length) return out;
  let mins = 0, drop = 0, inCharge = false;
  for (let i = 1; i < h.length; i++) {
    const a = h[i - 1], b = h[i];
    const dt = b[0] - a[0];
    const chg = b[1] > a[1] + 1 || a[2] === 1 || b[2] === 1;
    if (chg) { if (!inCharge) out.charges++; inCharge = true; continue; }
    inCharge = false;
    if (dt <= 0 || dt > GAP_MIN) continue;
    mins += dt;
    drop += a[1] - b[1];
  }
  const last = h.at(-1);
  out.measured = Math.round((mins / MIN_PER_DAY) * 10) / 10;
  out.drop = Math.round(drop);
  out.charging = last[2] === 1 || (h.length >= 2 && last[1] > h.at(-2)[1] + 1 && Math.floor(now / 60_000) - last[0] < 3 * 60);
  if (out.charging) { out.text = 'wird geladen'; }
  const days = mins / MIN_PER_DAY;
  if (days < 2) return out;
  if (drop < 2) { if (days >= 7) { out.perDay = 0; out.mahDay = 0; out.days = Infinity; if (!out.charging) out.text = 'reicht noch viele Monate'; } return out; }
  const perDay = drop / days;
  out.perDay = Math.round(perDay * 100) / 100;
  out.mahDay = Math.round((perDay / 100) * capacity * 10) / 10;
  const left = last[1] / perDay;
  out.days = Math.round(left * 10) / 10;
  out.until = now + left * 86_400_000;
  if (!out.charging) out.text = `reicht noch ${fmtSpan(left)}`;
  return out;
}
function fmtSpan(days) {
  if (days < 1.5) return 'etwa 1 Tag';
  if (days < 13) return `etwa ${Math.round(days)} Tage`;
  if (days < 56) return `etwa ${Math.round(days / 7)} Wochen`;
  return `etwa ${Math.max(2, Math.round(days / 30))} Monate`;
}

/**
 * Abruf zählen (devices.js frame, nicht bei Vorab-/Sammelabrufen): angezeigte Seite und Takt beim Wecker, sonst Tastendruck.
 * Die Zeiten aus X-Diag beschreiben den vorigen Durchgang – sie zählen einmal je Meldung für dessen Weckgrund.
 */
export function noteUse(d, { id, wake = '', refresh = 0, now = Date.now() } = {}) {
  let u = d.use;
  if (!u || typeof u !== 'object') u = d.use = { since: now, n: 0, keys: 0, pages: {}, t: {} };
  if (now - u.since > USE_WINDOW_DAYS * 86_400_000) {
    const half = (o) => { for (const k of Object.keys(o)) if (typeof o[k] === 'number') o[k] /= 2; };
    half(u);
    u.since = now - (USE_WINDOW_DAYS / 2) * 86_400_000;
    for (const x of Object.values(u.pages)) half(x);
    for (const x of Object.values(u.t)) half(x);
  }
  const kv = d.kv;
  if (kv && kv.at === d.lastSeen && kv.at !== u.kvAt && (Number.isFinite(kv.wm) || Number.isFinite(kv.am))) {
    const typ = u.last === 'button' ? 'button' : 'timer';
    const t = (u.t[typ] ??= { n: 0, wifi: 0, fetch: 0, draw: 0, awake: 0 });
    t.n++; t.wifi += kv.wm ?? 0; t.fetch += kv.fm ?? 0; t.draw += kv.dm ?? 0; t.awake += kv.am ?? 0;
    u.kvAt = kv.at;
  }
  const w = wake === 'button' ? 'button' : 'timer';   // ohne X-Wake (Firmware vor 1.2.0) wie ein Wecker
  if (w === 'button') u.keys++;
  else {
    const pg = (u.pages[String(id).slice(0, 24)] ??= { n: 0, secs: 0 });
    pg.n++;
    pg.secs += Math.max(0, Number(refresh) || 0);
  }
  u.n++;
  u.last = w;
}

/** mittlere Zeiten je Aufwachen (gemeldet, sonst Vorgabe) und daraus mAh je Aufwachen samt Anteilen */
function wakeCost(t, typ) {
  const def = DEFAULT_MS[typ];
  const ok = t && t.n >= 3;
  const avg = (k) => (ok ? t[k] / t.n : def[k]);
  const wifi = avg('wifi') + avg('fetch'), draw = avg('draw'), wait = Math.max(0, avg('awake') - wifi - draw);
  const part = { wifi: (wifi * CURRENT_MA.wifi) / 3.6e6, draw: (draw * CURRENT_MA.draw) / 3.6e6, wait: (wait * CURRENT_MA.wait) / 3.6e6 };
  return { ...part, mah: part.wifi + part.draw + part.wait, measured: !!ok, ms: { wifi: Math.round(wifi), draw: Math.round(draw), wait: Math.round(wait) } };
}
/** „5-Minuten-Takt“ aus der mittleren Zeit bis zum nächsten Abruf */
export function paceText(secs) {
  if (!(secs > 0)) return '';
  if (secs < 90) return `${Math.max(1, Math.round(secs))}-Sekunden-Takt`;
  const nice = [1, 2, 5, 10, 15, 20, 30, 45, 60];
  const m = secs / 60;
  if (m < 75) { const x = nice.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a)); return x === 60 ? 'Stunden-Takt' : `${x}-Minuten-Takt`; }
  const h = Math.round(m / 60);
  return h <= 1 ? 'Stunden-Takt' : `${h}-Stunden-Takt`;
}

/**
 * Was kostet am meisten Strom? Anteile am geschätzten Verbrauch seit d.use.since: je Seite (Weckabrufe × mAh je Wecker),
 * Tastendrücke (× mAh je Bedienung), Ruhestrom im Tiefschlaf; dazu die Aufteilung nach WLAN-Zeit, Zeichenzeit, Wachzeit.
 * titleOf(id) → Anzeigename der Seite.
 */
export function useCosts(d, now = Date.now(), titleOf = (id) => id) {
  const u = d?.use;
  if (!u || !(u.n > 0)) return null;
  const days = Math.max(1 / 24, (now - u.since) / 86_400_000);
  const ct = wakeCost(u.t?.timer, 'timer'), cb = wakeCost(u.t?.button, 'button');
  const parts = [];
  for (const [id, x] of Object.entries(u.pages ?? {})) {
    if (!(x.n > 0)) continue;
    const pace = paceText(x.secs / x.n);
    parts.push({ key: `seite:${id}`, label: `Seite ${titleOf(id)}${pace ? ` im ${pace}` : ''}`, mah: x.n * ct.mah });
  }
  if (u.keys > 0) parts.push({ key: 'tasten', label: `Tastendrücke (${Math.round(u.keys)}× geweckt)`, mah: u.keys * cb.mah });
  parts.push({ key: 'schlaf', label: 'Tiefschlaf (Ruhestrom)', mah: days * 24 * CURRENT_MA.sleep });
  const total = parts.reduce((a, x) => a + x.mah, 0);
  if (!(total > 0)) return null;
  const nT = Object.values(u.pages ?? {}).reduce((a, x) => a + (x.n ?? 0), 0), nB = u.keys ?? 0;
  const wifi = nT * ct.wifi + nB * cb.wifi, draw = nT * ct.draw + nB * cb.draw, wait = nT * ct.wait + nB * cb.wait;
  const share = (x) => Math.round((x / total) * 100);
  const list = parts.sort((a, b) => b.mah - a.mah).map((x) => ({ key: x.key, label: x.label, pct: share(x.mah) })).filter((x) => x.pct > 0 || x.key === 'schlaf');
  const top = list[0];
  return {
    days: Math.round(days * 10) / 10, mahDay: Math.round((total / days) * 10) / 10, measured: ct.measured || cb.measured,
    parts: list.slice(0, 6), split: { wifi: share(wifi), draw: share(draw), wait: share(wait), sleep: share(days * 24 * CURRENT_MA.sleep) },
    perWake: { timer: ct.ms, button: cb.ms },
    hint: top ? `${top.label}: ca. ${top.pct} % des Verbrauchs` : '',
  };
}

/** Verlauf für die Kurve im Spiel: höchstens max Punkte (Ladepunkte bleiben erhalten), [Minute, Prozent, lädt] */
export function thinHistory(hist, max = 360) {
  const h = clean(hist);
  if (h.length <= max) return h.map((x) => [x[0], x[1], x[2] === 1 ? 1 : 0]);
  const step = Math.ceil(h.length / max);
  return h.filter((x, i) => i % step === 0 || i === h.length - 1 || x[2] === 1).map((x) => [x[0], x[1], x[2] === 1 ? 1 : 0]);
}

/** Akku für den Besitzer (devices.js view): Kurve, gemessener Verbrauch, Prognose, Kostenanteile */
export function akkuView(d, now = Date.now(), titleOf = (id) => id) {
  const h = clean(d?.bh);
  if (!h.length && !d?.use) return null;
  const use = batteryUse(h, now);
  return {
    pts: thinHistory(h), days: BATT_DAYS, capacity: BATT_MAH,
    perDay: use.perDay, mahDay: use.mahDay, left: use.days === Infinity ? 999 : use.days, until: Number.isFinite(use.until) ? Math.round(use.until) : null,
    measured: use.measured, charges: use.charges, charging: use.charging, text: use.text,
    costs: useCosts(d, now, titleOf),
  };
}

/** Kennzahlen für den Diagnose-Export (diagsections.js infomonitorAkku): nur Verteilungen, keine Geräte, keine Spieler */
export function akkuDiag(devices, now = Date.now()) {
  const live = (devices ?? []).filter((d) => d && !d.revoked && d.lastSeen);
  const med = (a) => { const v = a.filter(Number.isFinite).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const uses = live.map((d) => batteryUse(d.bh, now));
  const costs = live.map((d) => useCosts(d, now)).filter(Boolean);
  const topKinds = {};
  for (const c of costs) { const k = c.parts[0]?.key?.split(':')[0] ?? 'keins'; topKinds[k] = (topKinds[k] ?? 0) + 1; }
  return {
    geraete: live.length, mitVerlauf: live.filter((d) => clean(d.bh).length > 1).length, punkteMedian: med(live.map((d) => clean(d.bh).length)),
    gemessen: { geraete: uses.filter((x) => Number.isFinite(x.perDay)).length, prozentJeTagMedian: med(uses.map((x) => x.perDay)), mahJeTagMedian: med(uses.map((x) => x.mahDay)), messtageMedian: med(uses.map((x) => x.measured)), ladevorgaengeMedian: med(uses.map((x) => x.charges)) },
    schaetzung: {
      geraete: costs.length, mitGemeldetenZeiten: costs.filter((c) => c.measured).length, groessterPosten: topKinds,
      anteilWlanMedian: med(costs.map((c) => c.split.wifi)), anteilZeichnenMedian: med(costs.map((c) => c.split.draw)), anteilWachMedian: med(costs.map((c) => c.split.wait)), anteilSchlafMedian: med(costs.map((c) => c.split.sleep)),
    },
  };
}
