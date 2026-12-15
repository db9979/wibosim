// Geheimnisse verschlüsselt ablegen (AES-256-GCM) – für Zugangsdaten zu fremden Diensten, die der Server selbst benutzen
// muss und darum nicht nur als Hash speichern kann (z. B. das Geräte-Token der reMarkable-Cloud, remarkable.js).
//
// Schlüssel: Umgebungsvariable WIBOSIM_SECRET_KEY (mindestens 32 Zeichen, z. B. `openssl rand -hex 32`, in .env auf dem
// Pi). Er liegt bewusst NICHT im Datenverzeichnis: Eine Sicherung oder ein Datenbank-Auszug allein verrät die Geheimnisse
// nicht. Je Verwendungszweck wird ein eigener Schlüssel abgeleitet (HKDF-SHA-256 mit dem Zweck als info), die Kennung des
// Besitzers (z. B. Spieler-ID) ist zusätzliche authentifizierte Angabe (AAD): ein Geheimnis lässt sich nicht unbemerkt
// einem anderen Spieler unterschieben. Fehlt der Schlüssel, ist der Speicher „nicht eingerichtet“ – nichts wird im Klartext
// abgelegt. Wird der Schlüssel gewechselt, lassen sich alte Einträge nicht mehr öffnen (Spieler koppeln neu).
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

export const KEY_ENV = 'WIBOSIM_SECRET_KEY';
export const KEY_MIN = 32;
const VERSION = 1;

/** Rohschlüssel aus der Umgebung oder null */
function master(env = process.env) {
  const s = String(env[KEY_ENV] ?? '').trim();
  return s.length >= KEY_MIN ? Buffer.from(s, 'utf8') : null;
}

/** Ist ein Schlüssel eingerichtet? (ohne ihn preiszugeben) */
export function secretReady(env = process.env) { return !!master(env); }

/** kurzer Fingerabdruck des Schlüssels (8 Zeichen) – zeigt nach einem Wechsel, welche Einträge nicht mehr passen */
export function keyId(env = process.env) {
  const m = master(env);
  return m ? createHash('sha256').update('wibo-secretbox-id').update(m).digest('hex').slice(0, 8) : null;
}

function derive(purpose, env) {
  const m = master(env);
  if (!m) throw new Error('Verschlüsselung nicht eingerichtet');
  return Buffer.from(hkdfSync('sha256', m, Buffer.from('wibo-secretbox-v1'), Buffer.from(String(purpose)), 32));
}

/**
 * Text verschlüsseln. purpose: Verwendungszweck (eigener Schlüssel), owner: Besitzer als AAD.
 * @returns {{v: number, k: string, iv: string, ct: string, tag: string}}
 */
export function seal(purpose, owner, plain, env = process.env) {
  const key = derive(purpose, env);
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(`${purpose}|${owner}`));
  const ct = Buffer.concat([c.update(Buffer.from(String(plain), 'utf8')), c.final()]);
  return { v: VERSION, k: keyId(env), iv: iv.toString('base64url'), ct: ct.toString('base64url'), tag: c.getAuthTag().toString('base64url') };
}

/** Text entschlüsseln; null, wenn der Eintrag fehlt, beschädigt ist oder zu einem anderen Schlüssel/Besitzer gehört */
export function open(purpose, owner, box, env = process.env) {
  if (!box || box.v !== VERSION || typeof box.ct !== 'string') return null;
  try {
    const key = derive(purpose, env);
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(String(box.iv), 'base64url'));
    d.setAAD(Buffer.from(`${purpose}|${owner}`));
    d.setAuthTag(Buffer.from(String(box.tag), 'base64url'));
    return Buffer.concat([d.update(Buffer.from(box.ct, 'base64url')), d.final()]).toString('utf8');
  } catch { return null; }
}
