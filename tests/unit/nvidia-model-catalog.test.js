import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getProviderConnectionById } = vi.hoisted(() => ({ getProviderConnectionById: vi.fn() }));
vi.mock("@/models", () => ({ getProviderConnectionById }));
import { GET } from "../../src/app/api/providers/[id]/models/route.js";

const source = "https://integrate.api.nvidia.com/v1/models";
const conn = { id: "fixture", provider: "nvidia", apiKey: "fake-key", providerSpecificData: { baseUrl: "https://untrusted.example" } };
const load = () => GET(new Request("http://localhost/api/providers/fixture/models?view=nvidia-catalog&url=https://untrusted.example"), { params: { id: "fixture" } });

describe("NVIDIA account model catalog", () => {
  afterEach(() => { vi.unstubAllGlobals(); getProviderConnectionById.mockReset(); });

  it("reads only the official listing with the selected saved key and does not infer pricing, entitlement or quota", async () => {
    getProviderConnectionById.mockResolvedValue(conn);
    const fetch = vi.fn(async () => Response.json({ data: [
      { id: "vendor/model:free", pricing: { prompt: 0 }, available: true, metadata: "do-not-forward" },
      { id: "vendor/model:free" },
    ] }));
    vi.stubGlobal("fetch", fetch);

    const response = await load();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(fetch).toHaveBeenCalledExactlyOnceWith(source, expect.objectContaining({
      method: "GET", headers: { Authorization: "Bearer fake-key" }, redirect: "error", cache: "no-store", signal: expect.any(AbortSignal),
    }));
    expect(await response.json()).toEqual({
      provider: "nvidia", connectionId: "fixture", models: [{ id: "vendor/model:free", name: "vendor/model:free" }],
      catalog: { source, fetchedAt: expect.any(String), accountAccess: "unverified", pricing: "unverified", quota: "unverified" },
    });
  });

  it("returns authoritative empty separately from upstream failure or malformed replies", async () => {
    getProviderConnectionById.mockResolvedValue(conn);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ data: [{ name: "not a model" }] }))
      .mockResolvedValueOnce(new Response("private upstream error", { status: 403 })));
    expect(await (await load()).json()).toMatchObject({ models: [], catalog: { pricing: "unverified" } });
    for (let i = 0; i < 2; i++) {
      const response = await load();
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: "NVIDIA model catalog unavailable" });
    }
  });

  it("rejects oversized bodies and missing keys without falling back to another credential", async () => {
    getProviderConnectionById.mockResolvedValueOnce(conn).mockResolvedValueOnce({ ...conn, apiKey: null, accessToken: "different-token" });
    const fetch = vi.fn(async () => new Response("x".repeat(1024 * 1024 + 1)));
    vi.stubGlobal("fetch", fetch);
    expect((await load()).status).toBe(502);
    expect((await load()).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not change the existing model list or use a non-NVIDIA saved connection", async () => {
    getProviderConnectionById.mockResolvedValueOnce(conn).mockResolvedValueOnce({ ...conn, provider: "openai" });
    const data = [{ id: "vendor/raw", type: "embedding" }];
    const fetch = vi.fn(async () => Response.json({ data }));
    vi.stubGlobal("fetch", fetch);
    const legacy = await GET(new Request("http://localhost/api/providers/fixture/models"), { params: { id: "fixture" } });
    expect(await legacy.json()).toEqual({ provider: "nvidia", connectionId: "fixture", models: data });
    expect((await load()).status).toBe(400);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("never sends a saved key from a disabled connection", async () => {
    getProviderConnectionById.mockResolvedValue({ ...conn, isActive: false });
    const fetch = vi.fn(async () => Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetch);
    expect((await load()).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("cancels an unsuccessful upstream response without reading its body", async () => {
    getProviderConnectionById.mockResolvedValue(conn);
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 503 })));
    expect((await load()).status).toBe(502);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("renders a separate manual NVIDIA listing, never a suggested free-model catalog", () => {
    const page = fs.readFileSync("src/app/(dashboard)/dashboard/providers/[id]/page.js", "utf8");
    const catalog = fs.readFileSync("src/app/(dashboard)/dashboard/providers/[id]/NvidiaCatalog.js", "utf8");
    expect(page).toContain('providerId === "nvidia" && <NvidiaCatalog');
    expect(catalog).toContain("Listed by NVIDIA");
    expect(catalog).toContain("Account access, pricing, and quota are not verified.");
    expect(catalog).toContain('href="https://build.nvidia.com/models"');
    expect(catalog).toContain('target="_blank" rel="noopener noreferrer"');
    expect(catalog).toContain("Browse NVIDIA's catalog for Free Endpoints");
    expect(catalog).not.toContain("Suggested free models");
    expect(catalog).not.toContain("/api/models/custom");
  });
});
