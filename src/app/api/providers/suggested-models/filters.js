// Free OpenCode models that don't use the "-free" id suffix
const KNOWN_FREE_OPENCODE_MODELS = ["big-pickle"];

// Upstream returns "Model is unavailable" for this id (2026-09-02) — re-enable when fixed
const DEAD_FREE_OPENCODE_MODELS = new Set(["deepseek-v4-flash-free"]);

function contextLength(model) {
  const raw = model.context_length ?? model.contextLength;
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+$/.test(raw.trim()))) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function hasCatalogModelId(model) {
  return typeof model?.id === "string" && model.id.trim().length > 0;
}

function item(model) {
  if (!hasCatalogModelId(model)) return null;
  const name = typeof model.name === "string" && model.name.trim() ? model.name : model.id;
  const result = { id: model.id, name };
  const context = contextLength(model);
  if (context !== undefined) result.contextLength = context;
  return result;
}

function isZeroPrice(value) {
  return value === 0 || (typeof value === "string" && /^0+(?:\.0+)?(?:e[+-]?\d+)?$/i.test(value));
}

function isFreeOpenRouterChatModel(model) {
  const output = model?.architecture?.output_modalities;
  const pricing = model?.pricing;
  // Suggested models are added as LLMs. Non-text outputs may have prices not
  // represented by the catalog's prompt and completion rates.
  return Array.isArray(output) && output.length === 1 && output[0] === "text" &&
    isZeroPrice(pricing?.prompt) && isZeroPrice(pricing?.completion) &&
    Object.values(pricing).every(isZeroPrice);
}

export const FILTERS = {
  "openrouter-free": (models) =>
    models
      .filter(isFreeOpenRouterChatModel)
      .map(item)
      .filter(Boolean)
      .sort((a, b) => (b.contextLength ?? 0) - (a.contextLength ?? 0)),

  "opencode-free": (models) =>
    models
      .filter((m) => typeof m?.id === "string" &&
        (m.id.endsWith("-free") || KNOWN_FREE_OPENCODE_MODELS.includes(m.id)) && !DEAD_FREE_OPENCODE_MODELS.has(m.id))
      .map(item)
      .filter(Boolean),

  // models.dev returns a large catalog; keep only mimo models
  "mimo-free": (models) =>
    (Array.isArray(models) ? models : [])
      .filter((m) => (typeof m?.id === "string" && m.id.startsWith("mimo")) ||
        (typeof m?.name === "string" && m.name.toLowerCase().includes("mimo")))
      .map(item)
      .filter(Boolean),
};
