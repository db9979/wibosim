// Verfügbare Modelle eines Sprachmodell-Servers abfragen (für die Auswahl im Admin-Menü).
// Unterstützt OpenAI-kompatible Endpunkte (GET …/v1/models) und Ollama (GET /api/tags) – Ollama wird auch erkannt,
// wenn als Endpunkt die /v1-Adresse eingetragen ist.

const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');

/** Höchstgröße einer Antwort des Sprachmodell-Servers (Modelllisten und Chat-Antworten sind klein) */
export const LLM_MAX_BYTES = 1_000_000;

/**
 * JSON-Antwort begrenzt lesen: mehr als maxBytes → Abbruch mit Fehler (statt den ganzen Körper in den Speicher zu laden).
 * Das Zeitlimit des Abrufs (AbortSignal am fetch) gilt auch fürs Lesen des Körpers.
 */
export async function readJsonCapped(res, maxBytes = LLM_MAX_BYTES) {
  const len = Number(res.headers?.get?.('content-length'));
  if (Number.isFinite(len) && len > maxBytes) { try { await res.body?.cancel(); } catch { /* egal */ } throw new Error('Antwort zu groß'); }
  if (!res.body) return JSON.parse('');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let n = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > maxBytes) { try { await reader.cancel(); } catch { /* egal */ } throw new Error('Antwort zu groß'); }
    text += dec.decode(value, { stream: true });
  }
  text += dec.decode();
  return JSON.parse(text);
}

async function getJson(url, apiKey, timeoutMs) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs), redirect: 'error',
    headers: { accept: 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
  });
  if (!res.ok) { try { await res.body?.cancel(); } catch { /* egal */ } throw new Error(`HTTP ${res.status}`); }
  return readJsonCapped(res);
}

/** Modellnamen aus den Antworten der beiden Schnittstellen (sortiert, ohne Doppelte) */
export function parseModels(openai, ollama) {
  const names = new Set();
  for (const m of openai?.data ?? []) if (m?.id) names.add(String(m.id));
  for (const m of ollama?.models ?? []) if (m?.name || m?.model) names.add(String(m.name ?? m.model));
  return [...names].filter((n) => n.length <= 120).sort((a, b) => a.localeCompare(b, 'de'));
}

/**
 * Modelle abfragen. Liefert { models: [...], via: 'openai'|'ollama' } oder wirft einen verständlichen Fehler.
 * url: der eingetragene Endpunkt (z. B. http://pi:11434/v1 oder https://api.example.com/v1)
 */
export async function listModels({ url, apiKey = '', timeoutMs = 8000 }) {
  const base = clean(url);
  if (!/^https?:\/\/[^\s]+$/i.test(base)) throw new Error('Kein gültiger Endpunkt (http:// oder https://)');
  const errors = [];
  try {
    const models = parseModels(await getJson(`${base}/models`, apiKey, timeoutMs), null);
    if (models.length) return { models, via: 'openai' };
    errors.push('…/models: keine Modelle');
  } catch (e) { errors.push(`…/models: ${e.name === 'TimeoutError' ? 'Zeitüberschreitung' : e.cause?.code ?? e.message}`); }
  // Ollama: Wurzel ohne /v1 → /api/tags
  const root = base.replace(/\/v1$/i, '');
  try {
    const models = parseModels(null, await getJson(`${root}/api/tags`, apiKey, timeoutMs));
    if (models.length) return { models, via: 'ollama' };
    errors.push('/api/tags: keine Modelle installiert');
  } catch (e) { errors.push(`/api/tags: ${e.name === 'TimeoutError' ? 'Zeitüberschreitung' : e.cause?.code ?? e.message}`); }
  throw new Error(`Keine Modelle gefunden (${errors.join(' · ')})`);
}
