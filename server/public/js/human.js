// Menschen-Bestätigung: Hat die Bot-Erkennung ein Konto markiert, bittet der Server um einen kurzen Klick.
// Der Knopf erscheint an zufälliger Stelle; gezählt wird nur ein echter Klick (kein per Skript ausgelöster).
import { art } from './art.js';
import { request, on } from './net.js';
import { openModal, toast } from './ui.js';
import { icon } from './icons.js';

let open = null;

export function showHumanCheck(nonce) {
  if (!nonce || open) return;
  const x = 8 + Math.floor(Math.random() * 60), y = 10 + Math.floor(Math.random() * 50);
  const m = openModal(`<div class="dlg-art">${art('robot', { cls: 'dlg-art-i' })}</div><h2>Kurze Bestätigung</h2>
    <p>Dein Konto hat sehr maschinenartig gehandelt – zum Beispiel sehr schnell, sehr gleichmäßig oder ohne Maus- und Tastatureingaben.
    Bitte bestätige, dass du selbst spielst. Danach geht es normal weiter.</p>
    <div class="hc-area"><button type="button" class="btn buy hc-btn" style="left:${x}%;top:${y}%">Ich spiele selbst</button></div>
    <p class="muted small">Automatisierte Steuerung (Skripte, Bots, ferngesteuerte Browser) ist im Spiel nicht erlaubt. Fehlalarm? Melde dich über den Käfer-Knopf ${icon('bug')}.</p>`,
  { label: 'Menschen-Bestätigung', cls: 'human-check' });
  open = m;
  const t0 = performance.now();
  m.el.querySelector('.hc-btn').addEventListener('click', async (e) => {
    const ms = Math.round(performance.now() - t0);
    try {
      const r = await request('humanCheck', { nonce, ms, trusted: e.isTrusted === true });
      m.close(); open = null;
      if (r.passed) toast('Danke! Du kannst weiterspielen – bitte wiederhole deine letzte Aktion.', 'ok', { title: 'Bestätigt' });
      else if (r.check) { toast('Das hat nicht geklappt – bitte noch einmal.', 'err'); showHumanCheck(r.check); }
    } catch (err) { toast(err.message, 'err'); }
  });
  const obs = new MutationObserver(() => { if (!m.el.isConnected) { open = null; obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });
}

export function initHuman() {
  on('humanCheck', (m) => { if (m.nonce) showHumanCheck(m.nonce); });
}

/** Nach der Anmeldung: Client meldet sich, ggf. steht schon eine Bestätigung aus */
export async function announceClient(authReply) {
  try {
    const r = await request('clientEnv', { wd: navigator.webdriver === true });
    showHumanCheck(authReply?.humanCheck || r?.check);
  } catch { /* egal */ }
}
