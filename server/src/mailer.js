// E-Mail-Versand über SMTP (Einstellungen im Admin-Menü).
import nodemailer from 'nodemailer';
import { settings } from './settings.js';

let cachedKey = '';
let transport = null;

function getTransport() {
  const s = settings.smtp;
  if (!s.host) return null;
  const key = JSON.stringify([s.host, s.port, s.secure, s.user, s.pass]);
  if (key !== cachedKey) {
    transport = nodemailer.createTransport({
      host: s.host, port: s.port, secure: s.secure,
      auth: s.user ? { user: s.user, pass: s.pass } : undefined,
    });
    cachedKey = key;
  }
  return transport;
}

export const mailEnabled = () => !!settings.smtp.host;

export async function sendMail(to, subject, text, extra = {}) {
  const t = getTransport();
  if (!t || !to) return false;
  try {
    await t.sendMail({ from: settings.smtp.from, to, subject: `[WiBoSim] ${subject}`, text: `${text}\n\n— WiBoSim\n${settings.smtp.baseUrl}`, attachments: extra.attachments });
    return true;
  } catch (e) {
    console.warn(`[mail] Versand an ${to} fehlgeschlagen: ${e.message}`);
    return false;
  }
}

/** Benachrichtigt einen Spieler, falls er die Kategorie aktiviert hat. */
export function notify(player, category, subject, text) {
  if (!player?.email || !player.notify?.[category]) return;
  sendMail(player.email, subject, text);
}
