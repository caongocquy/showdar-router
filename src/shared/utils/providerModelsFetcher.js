// Fetch suggested models for providers that expose a public models API
// Fetches via backend proxy to avoid CORS issues

/**
 * Fetch suggested models for a provider through the trusted server registry.
 * @param {string} providerId
 * @returns {Promise<{ data: Array<{ id: string, name: string, contextLength?: number }>, catalogStatus: "ok"|"unavailable", source: string|null, fetchedAt: string|null }>}
 */
export async function fetchSuggestedModels(providerId) {
  const unavailable = { data: [], catalogStatus: "unavailable", source: null, fetchedAt: null };
  if (!providerId) return unavailable;

  try {
    const params = new URLSearchParams({ providerId });
    const res = await fetch(`/api/providers/suggested-models?${params}`);
    if (!res.ok) return unavailable;
    const json = await res.json();
    if (!Array.isArray(json?.data) || !["ok", "unavailable"].includes(json.catalogStatus)) return unavailable;
    return json;
  } catch {
    return unavailable;
  }
}

/** Filter displayed suggestions using only advertised context lengths. */
export function filterSuggestedModelsByContext(models, minimumTokens) {
  if (!minimumTokens) return models;
  return models.filter(({ contextLength }) =>
    Number.isSafeInteger(contextLength) && contextLength >= minimumTokens
  );
}
