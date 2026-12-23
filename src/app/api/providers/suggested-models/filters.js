// Upstream returns "Model is unavailable" for this id (2026-09-02) — re-enable when fixed
const DEAD_FREE_OPENCODE_MODELS = new Set(["deepseek-v4-flash-free"]);

function contextLength(model) {
  const raw = model.context_length ?? model.contextLength ?? model.limit?.context;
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

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const isAdvertisedPrice = value => (typeof value === "number" && Number.isFinite(value) && value >= 0) ||
  (typeof value === "string" && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value));

export function hasOpenCodeCatalogMetadata(model) {
  if (!hasCatalogModelId(model) || typeof model.type !== "string" ||
      !Array.isArray(model.modalities?.output) || model.modalities.output.length === 0 ||
      !isRecord(model.cost) || Object.keys(model.cost).length === 0) return false;
  return model.type !== "chat" || (isAdvertisedPrice(model.cost.text?.input?.price) &&
    isAdvertisedPrice(model.cost.text?.output?.price));
}

function isFreeOpenCodeChatModel(model) {
  if (!hasOpenCodeCatalogMetadata(model) || model.type !== "chat" ||
      model.modalities.output.length !== 1 || model.modalities.output[0] !== "text" ||
      DEAD_FREE_OPENCODE_MODELS.has(model.id)) return false;
  // The provider's expanded catalog prices text input/output and optional cache
  // rates. Other cost dimensions or malformed fields are unverified, not free.
  const cost = model.cost;
  const text = cost.text;
  if (!isRecord(text) || Object.keys(cost).some(key => key !== "text") ||
      Object.keys(text).some(key => key !== "input" && key !== "output")) return false;
  const { input, output } = text;
  return isRecord(input) && isRecord(output) && isZeroPrice(input.price) && isZeroPrice(output.price) &&
    Object.keys(input).every(key => key === "price" || key === "cache") &&
    Object.keys(output).every(key => key === "price") &&
    (input.cache === undefined || (isRecord(input.cache) &&
      Object.entries(input.cache).every(([key, price]) => (key === "read" || key === "write") && isZeroPrice(price))));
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
      .filter(isFreeOpenCodeChatModel)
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
