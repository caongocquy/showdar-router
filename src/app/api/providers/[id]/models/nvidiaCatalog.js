const SOURCE = "https://integrate.api.nvidia.com/v1/models";
const MAX_BYTES = 1024 * 1024;

async function readListing(response) {
  if (!response.ok) {
    response.body?.cancel().catch(() => {});
    throw new Error("Unavailable catalog");
  }
  if (!response.body) throw new Error("Unavailable catalog");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let json = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BYTES) throw new Error("Oversized catalog");
      json += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }

  const models = JSON.parse(json + decoder.decode())?.data;
  if (!Array.isArray(models)) throw new Error("Invalid catalog");
  const ids = new Set();
  for (const model of models) {
    const id = model?.id;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_.:/-]{1,200}$/.test(id)) {
      throw new Error("Invalid model ID");
    }
    ids.add(id);
  }
  return [...ids].map((id) => ({ id, name: id }));
}

export async function getNvidiaConnectionCatalog(connection) {
  const headers = { "Cache-Control": "no-store" };
  if (!connection.apiKey) return Response.json({ error: "No valid token found" }, { status: 401, headers });
  try {
    const response = await fetch(SOURCE, {
      method: "GET",
      headers: { Authorization: `Bearer ${connection.apiKey}` },
      signal: AbortSignal.timeout(10000),
      redirect: "error",
      cache: "no-store",
    });
    const models = await readListing(response);
    return Response.json({
      provider: "nvidia",
      connectionId: connection.id,
      models,
      // A response authenticated with a saved key still does not prove that
      // individual models can be invoked or that any usage is free.
      catalog: { source: SOURCE, fetchedAt: new Date().toISOString(), accountAccess: "unverified", pricing: "unverified", quota: "unverified" },
    }, { headers });
  } catch {
    return Response.json({ error: "NVIDIA model catalog unavailable" }, { status: 502, headers });
  }
}
