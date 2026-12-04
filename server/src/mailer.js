// E-Mail-Versand über SMTP (Einstellungen im Admin-Menü).
import nodemailer from 'nodemailer';
import { settings } from './settings.js';

let cachedKey = '';
let transport = null;

/** Verschlüsselung aus der Einstellung ableiten (auto: Port 465 = SSL, sonst STARTTLS, falls angeboten) */
export function tlsOptions(s = settings.smtp) {
  const mode = s.tls === 'auto' || !s.tls ? (Number(s.port) === 465 ? 'ssl' : 'auto') : s.tls;
  if (mode === 'ssl') return { secure: true };
  if (mode === 'starttls') return { secure: false, requireTLS: true };
  if (mode === 'none') return { secure: false, ignoreTLS: true };
  return { secure: false };                 // auto: STARTTLS, wenn der Server es anbietet
}

/** Absender: leer oder Platzhalter (*.local) → Benutzername; viele Anbieter (iCloud, Gmail) verlangen die eigene Adresse */
export function fromAddress(s = settings.smtp) {
  const f = String(s.from ?? '').trim();
  const user = String(s.user ?? '').trim();
  if ((!f || /\.local>?$/i.test(f)) && user.includes('@')) return `WiBoSim <${user}>`;
  return f || 'WiBoSim <noreply@wibosim.local>';
}

function getTransport() {
  const s = settings.smtp;
  if (!s.host) return null;
  const key = JSON.stringify([s.host, s.port, s.tls, s.user, s.pass]);
  if (key !== cachedKey) {
    transport = nodemailer.createTransport({
      host: s.host, port: s.port, ...tlsOptions(s),
      auth: s.user ? { user: s.user, pass: s.pass } : undefined,
      connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
    });
    cachedKey = key;
  }
  return transport;
}

export const mailEnabled = () => !!settings.smtp.host;

/** Verständliche Erklärung für typische SMTP-Fehler (ohne Zugangsdaten) */
export function explainMailError(e) {
  const raw = String(e?.response || e?.message || e || '').replace(/\s+/g, ' ').slice(0, 200);
  const code = e?.code ?? '';
  const rc = Number(e?.responseCode) || 0;
  let hint;
  if (code === 'EAUTH' || rc === 535 || rc === 534) {
    hint = 'Anmeldung abgelehnt. Benutzer ist die vollständige E-Mail-Adresse. Bei iCloud, Gmail, GMX usw. mit Zwei-Faktor-Schutz brauchst du ein app-spezifisches Passwort (iCloud: account.apple.com → Anmelden und Sicherheit → App-spezifische Passwörter), nicht dein normales Passwort.';
  } else if (/wrong version number|ssl3_get_record|tls_validate_record_header|EPROTO/i.test(raw) || code === 'EPROTO') {
    hint = 'Verschlüsselung passt nicht zum Port: Port 587 = STARTTLS, Port 465 = SSL/TLS.';
  } else if (/self.signed|certificate|CERT_/i.test(raw)) {
    hint = 'Das Zertifikat des Servers wird nicht anerkannt. Servernamen prüfen (genau wie vom Anbieter angegeben).';
  } else if (['ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ESOCKET', 'ECONNECTION', 'EDNS'].includes(code)) {
    hint = 'Server nicht erreichbar. Servernamen, Port und Internetverbindung des Servers (bzw. Docker-Netzwerk/Firewall) prüfen.';
  } else if (code === 'ETLS' || /STARTTLS/i.test(raw)) {
    hint = 'Der Server bietet kein STARTTLS an. Anderen Port oder „SSL/TLS (Port 465)“ wählen.';
  } else if (rc === 553 || rc === 550 || rc === 554 || /sender|from address|not permitted|not owned/i.test(raw)) {
    hint = 'Absender oder Empfänger abgelehnt. Als Absender muss deine eigene Adresse (bzw. ein Alias davon) stehen – Feld „Absender“ leer lassen, dann wird der Benutzer verwendet.';
  } else if (code === 'EENVELOPE') {
    hint = 'Empfängeradresse ungültig.';
  }
  return { hint: hint ?? 'Unbekannter Fehler – Details siehe unten und im Server-Log.', detail: raw.replace(String(settings.smtp.pass || '\u0000'), '•••') };
}

async function deliver(to, subject, text, extra = {}) {
  const t = getTransport();
  if (!t) throw Object.assign(new Error('Kein SMTP-Server eingetragen'), { code: 'NOHOST' });
  await t.sendMail({ from: fromAddress(), to, subject: `[WiBoSim] ${subject}`, text: `${text}\n\n— WiBoSim\n${settings.smtp.baseUrl}`, attachments: extra.attachments });
}

export async function sendMail(to, subject, text, extra = {}) {
  if (!getTransport() || !to) return false;
  try {
    await deliver(to, subject, text, extra);
    return true;
  } catch (e) {
    console.warn(`[mail] Versand an ${to} fehlgeschlagen: ${e.message}`);
    return false;
  }
}

/** Testmail mit Verbindungsprüfung; liefert {ok} oder {error, hint, detail} */
export async function testMail(to) {
  if (!settings.smtp.host) return { error: 'Kein SMTP-Server eingetragen.', hint: 'Unter Einstellungen → E-Mail Server, Port, Benutzer und Passwort eintragen und speichern.' };
  if (!to) return { error: 'Kein Empfänger.', hint: 'Empfänger eintragen oder beim Admin-Konto eine E-Mail-Adresse hinterlegen.' };
  try {
    await getTransport().verify();
  } catch (e) {
    console.warn(`[mail] Verbindungstest fehlgeschlagen: ${e.message}`);
    return { error: 'Verbindung/Anmeldung fehlgeschlagen.', ...explainMailError(e) };
  }
  try {
    await deliver(to, 'Testmail', 'Die SMTP-Einstellungen funktionieren.');
    return { ok: true, from: fromAddress() };
  } catch (e) {
    console.warn(`[mail] Testmail fehlgeschlagen: ${e.message}`);
    return { error: 'Anmeldung klappt, aber der Versand wurde abgelehnt.', ...explainMailError(e) };
  }
}

/** Benachrichtigt einen Spieler, falls er die Kategorie aktiviert hat. */
export function notify(player, category, subject, text) {
  if (!player?.email || !player.notify?.[category]) return;
  sendMail(player.email, subject, text);
}
