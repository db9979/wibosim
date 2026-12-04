// Verfügbare Modelle eines Sprachmodell-Servers abfragen (für die Auswahl im Admin-Menü).
// Unterstützt OpenAI-kompatible Endpunkte (GET …/v1/models) und Ollama (GET /api/tags) – Ollama wird auch erkannt,
// wenn als Endpunkt die /v1-Adresse eingetragen ist.

const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');

async function getJson(url, apiKey, timeoutMs) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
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
