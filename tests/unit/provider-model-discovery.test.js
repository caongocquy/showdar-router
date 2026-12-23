import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

import { FILTERS } from "../../src/app/api/providers/suggested-models/filters.js";
import { createModelDiscovery } from "../../src/app/api/providers/suggested-models/service.js";
import { GET } from "../../src/app/api/providers/suggested-models/route.js";
import { fetchSuggestedModels, filterSuggestedModelsByContext } from "../../src/shared/utils/providerModelsFetcher.js";

const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { "content-type": "application/json" },
});

const registry = [
  { id: "openrouter", modelsFetcher: { url: "https://openrouter.ai/api/v1/models", type: "openrouter-free" } },
  { id: "opencode", modelsFetcher: { url: "https://opencode.ai/zen/v1/models", type: "opencode-free" } },
  { id: "mimo-free", modelsFetcher: { url: "https://models.dev/api.json", type: "mimo-free" } },
  { id: "without-models", category: "apikey" },
];

const textOutput = { output_modalities: ["text"] };
const openCodeChat = {type: "chat", modalities: {output: ["text"]}, cost: {text: {input: {price: 0}, output: {price: 0}}}};
const openRouterModels = [
  { id: "small", name: "Small", context_length: 199999, architecture: textOutput, pricing: { prompt: "0", completion: "0" } },
  { id: "prompt-paid", name: "Prompt paid", context_length: 500000, architecture: textOutput, pricing: { prompt: "0.1", completion: "0" } },
  { id: "completion-paid", name: "Completion paid", context_length: 500000, architecture: textOutput, pricing: { prompt: "0", completion: "0.1" } },
  { id: "large", name: "Large", context_length: 1000000, architecture: textOutput, pricing: { prompt: "0", completion: "0" } },
  { id: "minimum", name: "Minimum", context_length: 200000, architecture: textOutput, pricing: { prompt: "0", completion: "0" } },
];

describe("provider model discovery", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("normalizes and filters OpenRouter free models", () => {
    expect(FILTERS["openrouter-free"](openRouterModels)).toEqual([
      { id: "large", name: "Large", contextLength: 1000000 },
      { id: "minimum", name: "Minimum", contextLength: 200000 },
      { id: "small", name: "Small", contextLength: 199999 },
    ]);
  });

  it("does not recommend paid or unverified OpenRouter catalog entries as free", () => {
    const pricing = { prompt: "0", completion: "0" };
    const model = { id: "fixture", context_length: 1000000, architecture: textOutput, pricing };
    expect(FILTERS["openrouter-free"]([
      { ...model, id: "music", architecture: { output_modalities: ["text", "audio"] } },
      { ...model, id: "missing-output", architecture: undefined },
      { ...model, id: "paid-image", pricing: { ...pricing, image: "0.01" } },
      { ...model, id: "paid-song", pricing: { ...pricing, song: "0.08" } },
      { ...model, id: "paid-override", pricing: { ...pricing, overrides: [{ min_prompt_tokens: 200000, prompt: "0.1" }] } },
      { ...model, id: "missing-price:free", pricing: null },
      { ...model, id: "unknown-request-price", pricing: { ...pricing, request: null } },
      { ...model, id: "tiny-but-paid", pricing: { ...pricing, request: "1e-999" } },
      { ...model, id: "verified", pricing: { prompt: "0.000", completion: "0e-8", image: 0 } },
    ])).toEqual([{ id: "verified", name: "verified", contextLength: 1000000 }]);
  });

  it("uses documented OpenCode catalog type, text price and nested context instead of free suffix", () => {
    expect(FILTERS["opencode-free"]([
      { ...openCodeChat, id: "foo-free", name: "Foo", limit: { context: 300000 } },
      { ...openCodeChat, id: "big-pickle", name: "Big Pickle" },
      { ...openCodeChat, id: "zero-price-no-suffix", limit: { context: 64000 } },
      { ...openCodeChat, id: "deepseek-v4-flash-free", name: "Dead" },
      { ...openCodeChat, id: "jev-1.13-free", type: "decision", modalities: {output: ["decision"]} },
      { ...openCodeChat, id: "speech-free", type: "speech", modalities: {output: ["audio"]} },
      { ...openCodeChat, id: "paid-free", cost: {text: {input: {price: 1}, output: {price: 0}}} },
      { ...openCodeChat, id: "cache-paid-free", cost: {text: {input: {price: 0, cache: {read: 0.01}}, output: {price: 0}}} },
      { ...openCodeChat, id: "image-paid-free", cost: {...openCodeChat.cost, image: {input: {price: 0.1}}} },
      { ...openCodeChat, id: "uncertain-free", cost: {text: {input: {price: 0}, output: {price: null}}} },
      { id: "legacy-free", name: "Unverified" },
    ])).toEqual([
      { id: "foo-free", name: "Foo", contextLength: 300000 },
      { id: "big-pickle", name: "Big Pickle" },
      { id: "zero-price-no-suffix", name: "zero-price-no-suffix", contextLength: 64000 },
    ]);
  });

  it("does not cache a temporarily metadata-less OpenCode model list as verified empty", async () => {
    const fetchImpl=vi.fn().mockResolvedValueOnce(jsonResponse({data:[{id:"legacy-free"},{...openCodeChat,id:"empty-cost-free",cost:{}},{...openCodeChat,id:"unknown-price-free",cost:{text:{input:{price:0},output:{price:null}}}}]}))
      .mockResolvedValueOnce(jsonResponse({data:[{...openCodeChat,id:"valid-free",limit:{context:200000}}]}));
    const discovery=createModelDiscovery({registry,fetchImpl});
    await expect(discovery.discover("opencode")).resolves.toMatchObject({data:[],catalogStatus:"unavailable",fetchedAt:null});
    await expect(discovery.discover("opencode")).resolves.toMatchObject({data:[{id:"valid-free",name:"valid-free",contextLength:200000}],catalogStatus:"ok"});
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("keeps MiMo inclusion behavior while normalizing models", () => {
    expect(FILTERS["mimo-free"]([
      { id: "mimo-v1", name: "MiMo V1", context_length: "128000" },
      { id: "other", name: "MiMo Compatible" },
      { id: "unrelated", name: "Other" },
    ])).toEqual([
      { id: "mimo-v1", name: "MiMo V1", contextLength: 128000 },
      { id: "other", name: "MiMo Compatible" },
    ]);
  });

  it("keeps valid suggestions when neighboring rows contain invalid metadata", async () => {
    const pricing = { prompt: "0", completion: "0" };
    const openrouter = { architecture: textOutput, pricing };
    const payloads = {
      "openrouter.ai": [
        null,
        { ...openrouter, id: "  " },
        { ...openrouter, id: "typed", name: { label: "Typed" }, context_length: true },
        { ...openrouter, id: "normal", name: "Normal", context_length: "32000" },
        { ...openrouter, id: "paid", name: 123, pricing: { ...pricing, prompt: "1" } },
      ],
      "opencode.ai": [null, { id: 12 }, { ...openCodeChat, id: "valid-free", name: "OpenCode", context_length: "" }],
      "models.dev": [null, { id: {}, name: ["MiMo"] }, { id: "mimo-v1", name: null, contextLength: "128000" }],
    };
    const discovery = createModelDiscovery({ registry, fetchImpl: async url =>
      jsonResponse({ data: payloads[new URL(url).hostname] }),
    });
    await expect(discovery.discover("openrouter")).resolves.toMatchObject({
      catalogStatus: "ok", data: [{ id: "normal", name: "Normal", contextLength: 32000 }, { id: "typed", name: "typed" }],
    });
    await expect(discovery.discover("opencode")).resolves.toMatchObject({
      catalogStatus: "ok", data: [{ id: "valid-free", name: "OpenCode" }],
    });
    await expect(discovery.discover("mimo-free")).resolves.toMatchObject({
      catalogStatus: "ok", data: [{ id: "mimo-v1", name: "mimo-v1", contextLength: 128000 }],
    });
  });

  it("does not cache an entirely malformed catalog as a verified empty result", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: [null, { id: 12 }, { id: "  " }] }))
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "normal-paid", pricing: { prompt: "1" } }] }));
    const discovery = createModelDiscovery({ registry, fetchImpl });
    await expect(discovery.discover("openrouter")).resolves.toMatchObject({
      data: [], catalogStatus: "unavailable", fetchedAt: null,
    });
    await expect(discovery.discover("openrouter")).resolves.toMatchObject({
      data: [], catalogStatus: "ok",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("resolves the exact registry URL and ignores arbitrary url/type input", async () => {
    const fetchImpl = vi.fn(async (url) => jsonResponse({ data: openRouterModels }));
    const discovery = createModelDiscovery({ registry, fetchImpl });

    const result = await discovery.discover("openrouter", {
      url: "https://attacker.example/steal",
      type: "opencode-free",
    });
    expect(result.catalogStatus).toBe("ok");
    expect(result.data.map(({ id }) => id)).toEqual(["large", "minimum", "small"]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://openrouter.ai/api/v1/models",
      expect.objectContaining({ signal: expect.any(AbortSignal), redirect: "error" })
    );
    expect(fetchImpl.mock.calls[0][0]).not.toContain("attacker.example");
  });

  it("keeps a verified empty catalog distinct from failure and preserves its refresh timestamp", async () => {
    let now = 1000;
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: [] }))
      .mockResolvedValueOnce(jsonResponse({ unexpected: [] }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));
    const discovery = createModelDiscovery({ registry, fetchImpl, now: () => now, cacheTtlMs: 50 });
    await expect(discovery.discover("openrouter")).resolves.toEqual({
      data: [], catalogStatus: "ok", source: "openrouter.ai", fetchedAt: "1970-01-01T00:00:01.000Z",
    });
    now = 1025;
    expect((await discovery.discover("openrouter")).fetchedAt).toBe("1970-01-01T00:00:01.000Z");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now = 1050;
    await expect(discovery.discover("openrouter")).resolves.toEqual({
      data: [], catalogStatus: "unavailable", source: "openrouter.ai", fetchedAt: null,
    });
    expect((await discovery.discover("openrouter")).catalogStatus).toBe("ok");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("lets the dashboard distinguish an unavailable catalog from an empty catalog", async () => {
    const empty = { data: [], catalogStatus: "ok", source: "openrouter.ai", fetchedAt: "2026-12-03T00:00:00.000Z" };
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse(empty))
      .mockRejectedValueOnce(new Error("connection unavailable"));
    vi.stubGlobal("fetch", fetchImpl);
    await expect(fetchSuggestedModels("openrouter")).resolves.toEqual(empty);
    await expect(fetchSuggestedModels("openrouter")).resolves.toMatchObject({
      data: [], catalogStatus: "unavailable", fetchedAt: null,
    });
    expect(fetchImpl).toHaveBeenCalledWith("/api/providers/suggested-models?providerId=openrouter");
  });

  it("does not fetch unknown or no-fetcher providers", async () => {
    const fetchImpl = vi.fn();
    const discovery = createModelDiscovery({ registry, fetchImpl });

    await expect(discovery.discover("unknown")).rejects.toMatchObject({ status: 404 });
    await expect(discovery.discover("without-models")).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns controlled 4xx responses without fetching a client URL", async () => {
    const missing = await GET(new Request("http://localhost/api/providers/suggested-models?url=https://attacker.example"));
    const unknown = await GET(new Request("http://localhost/api/providers/suggested-models?providerId=unknown&url=https://attacker.example&type=openrouter-free"));
    expect(missing.status).toBe(400);
    expect(unknown.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "Missing providerId" });
    expect(await unknown.json()).toEqual({ error: "Unknown provider" });
  });

  it("rejects malformed trusted URLs before fetching", async () => {
    const fetchImpl = vi.fn();
    const discovery = createModelDiscovery({
      registry: [{ id: "bad", modelsFetcher: { url: "file:///etc/passwd", type: "openrouter-free" } }],
      fetchImpl,
    });

    await expect(discovery.discover("bad")).rejects.toMatchObject({ status: 500 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("aborts an upstream discovery after ten seconds", async () => {
    vi.useFakeTimers();
    let signal;
    const fetchImpl = vi.fn((_url, options) => {
      signal = options.signal;
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(Object.assign(new Error("timeout"), { name: "AbortError" }))));
    });
    const discovery = createModelDiscovery({ registry, fetchImpl });
    const pending = discovery.discover("openrouter");
    await vi.advanceTimersByTimeAsync(10000);
    await expect(pending).resolves.toMatchObject({ catalogStatus: "unavailable", data: [] });
    expect(signal.aborted).toBe(true);
  });

  it("caches successful results for ten minutes and refetches after expiry", async () => {
    let now = 0;
    const fetchImpl = vi.fn(async () => jsonResponse({ data: openRouterModels }));
    const discovery = createModelDiscovery({ registry, fetchImpl, now: () => now });

    await discovery.discover("openrouter");
    await discovery.discover("openrouter");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now = 10 * 60 * 1000 + 1;
    await discovery.discover("openrouter");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not cache failures and coalesces concurrent misses per provider", async () => {
    let resolveFetch;
    const fetchImpl = vi.fn((url) => url.includes("opencode.ai")
      ? Promise.resolve(jsonResponse({ data: [] }))
      : new Promise((resolve) => { resolveFetch = resolve; }));
    const discovery = createModelDiscovery({ registry, fetchImpl });
    const first = discovery.discover("openrouter");
    const second = discovery.discover("openrouter");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    resolveFetch(jsonResponse({ data: openRouterModels }));
    await Promise.all([first, second]);
    await discovery.discover("opencode");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not let a failed request replace a valid cache entry", async () => {
    let now = 0;
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: openRouterModels }))
      .mockResolvedValueOnce(new Response("upstream down", { status: 503 }));
    const discovery = createModelDiscovery({ registry, fetchImpl, now: () => now });

    const first = await discovery.discover("openrouter");
    now = 10 * 60 * 1000 + 1;
    expect(await discovery.discover("openrouter")).toMatchObject({ catalogStatus: "unavailable", data: [] });
    now = 10 * 60 * 1000 + 2;
    expect(await discovery.discover("openrouter")).toMatchObject({ catalogStatus: "unavailable", data: [] });
    expect(first.data).toHaveLength(3);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("cancels an oversized catalog stream and retries rather than caching an apparent empty result", async () => {
    const encode = new TextEncoder();
    const payload = encode.encode(JSON.stringify({ data: [], extra: "x".repeat(600) }));
    const cancel = vi.fn();
    let position = 0;
    const stream = new ReadableStream({
      pull(controller) {
        if (position >= payload.length) { controller.close(); return; }
        controller.enqueue(payload.subarray(position, position + 320));
        position += 320;
      },
      cancel,
    }, { highWaterMark: 0 });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(stream, { headers: { "Content-Length": "50" } }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));
    const discovery = createModelDiscovery({ registry, fetchImpl, maxBodyBytes: 512 });

    expect(await discovery.discover("openrouter")).toEqual({
      data: [], catalogStatus: "unavailable", source: "openrouter.ai", fetchedAt: null,
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(await discovery.discover("openrouter")).toMatchObject({ catalogStatus: "ok", data: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("accepts an exact byte limit and decodes UTF-8 split across stream chunks", async () => {
    const first = new TextEncoder().encode('{"data":[],"extra":"');
    const rest = new TextEncoder().encode('é"}');
    const body = () => new ReadableStream({ start(controller) {
      controller.enqueue(Uint8Array.from([...first, rest[0]]));
      controller.enqueue(rest.subarray(1));
      controller.close();
    } });
    const exact = first.length + rest.length;
    const fetchImpl = vi.fn(async () => new Response(body()));
    const accepted = createModelDiscovery({ registry, fetchImpl, maxBodyBytes: exact });
    const rejected = createModelDiscovery({ registry, fetchImpl, maxBodyBytes: exact - 1 });
    expect(await accepted.discover("openrouter")).toMatchObject({ catalogStatus: "ok" });
    expect(await rejected.discover("openrouter")).toMatchObject({ catalogStatus: "unavailable" });
  });

  it("cancels unsuccessful catalog responses without reading provider error bodies", async () => {
    const cancel = vi.fn();
    const fetchImpl = vi.fn(async () => new Response(new ReadableStream({ cancel }), { status: 500 }));
    const discovery = createModelDiscovery({ registry, fetchImpl });
    expect(await discovery.discover("openrouter")).toMatchObject({ catalogStatus: "unavailable" });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("lets users opt into an inclusive minimum without dropping unknown contexts by default", () => {
    const models = [
      { id: "short", contextLength: 199999 },
      { id: "boundary", contextLength: 200000 },
      { id: "long", contextLength: 1000000 },
      { id: "unknown" },
      { id: "invalid", contextLength: "300000" },
    ];
    expect(filterSuggestedModelsByContext(models, 0)).toEqual(models);
    expect(filterSuggestedModelsByContext(models, 200000)).toEqual(models.slice(1, 3));
    expect(filterSuggestedModelsByContext(models, 2000000)).toEqual([]);
    expect(models).toHaveLength(5);
  });

  it("applies context choice only to the suggested models, without a new provider request", () => {
    const page = fs.readFileSync("src/app/(dashboard)/dashboard/providers/[id]/page.js", "utf8");
    expect(page).toContain("setMinSuggestedContext(0)");
    expect(page).toContain("filterSuggestedModelsByContext(notAdded, minSuggestedContext)");
    expect(page).toContain("Any context length");
    expect(page).toContain("No suggestions match this context filter.");
    expect(page).not.toContain("fetchSuggestedModels(providerId,");
  });

  it("uses providerId-only client requests and corrected UI copy", () => {
    const client = fs.readFileSync("src/shared/utils/providerModelsFetcher.js", "utf8");
    const page = fs.readFileSync("src/app/(dashboard)/dashboard/providers/[id]/page.js", "utf8");
    expect(client).toContain("fetchSuggestedModels(providerId)");
    expect(client).toContain("providerId");
    expect(client).not.toContain("searchParams = new URLSearchParams({ url:");
    expect(client).not.toContain("const cache = new Map");
    expect(client).not.toContain("CACHE_TTL_MS");
    expect(page).toContain("fetchSuggestedModels(providerId)");
    expect(page).toContain("if (!providerInfo?.modelsFetcher)");
    expect(page).toContain("setSuggestedCatalog(null)");
    expect(page).toContain("Suggested free models:");
    expect(page).not.toContain("Suggested free models (≥200k context):");
  });
});

it("marks native OpenCode free catalog read-only rather than recommending unsupported Router access", () => {
 const page=fs.readFileSync("src/app/(dashboard)/dashboard/providers/[id]/page.js","utf8");
 expect(page).toContain("Free-tier chat is restricted to the native OpenCode client");
 expect(page).toContain("https://opencode.ai/docs/console/api/inference/");
 expect(page).toContain('disabled={providerId === "opencode"}');
});
