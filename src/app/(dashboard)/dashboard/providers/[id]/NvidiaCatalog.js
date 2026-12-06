"use client";

import { useState } from "react";
import { translate } from "@/i18n/runtime";

function ConnectionCatalog({ connectionId }) {
  const [loading, setLoading] = useState(false);
  const [listing, setListing] = useState(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    setLoading(true);
    setFailed(false);
    setListing(null);
    try {
      const response = await fetch(`/api/providers/${encodeURIComponent(connectionId)}/models?view=nvidia-catalog`, { cache: "no-store" });
      if (!response.ok) throw new Error("Catalog unavailable");
      const data = await response.json();
      if (data.provider !== "nvidia" || data.connectionId !== connectionId ||
          !data.catalog?.fetchedAt || !Array.isArray(data.models)) throw new Error("Invalid catalog");
      setListing(data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button type="button" disabled={loading} onClick={load}
        className="min-h-11 rounded-lg border border-border px-3 text-xs text-text-main focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50">
        {translate(loading ? "Loading NVIDIA catalog…" : "Load NVIDIA catalog")}
      </button>
      {failed && <p role="status" className="text-xs text-text-muted">{translate("NVIDIA model catalog unavailable.")}</p>}
      {listing && (
        <div className="space-y-2">
          <p className="text-xs text-text-muted">
            {translate("Source: NVIDIA /v1/models")} ·{" "}
            <time dateTime={listing.catalog.fetchedAt}>{new Date(listing.catalog.fetchedAt).toLocaleString()}</time>
          </p>
          {listing.models.length === 0
            ? <p role="status" className="text-xs text-text-muted">{translate("NVIDIA returned no model listings.")}</p>
            : <ul className="max-h-44 overflow-auto space-y-1 text-xs text-text-main" aria-label={translate("Listed by NVIDIA")}>
                {listing.models.map((model) => <li key={model.id}><code className="break-all">{model.id}</code></li>)}
              </ul>}
        </div>
      )}
    </>
  );
}

export default function NvidiaCatalog({ connections }) {
  const [selectedId, setSelectedId] = useState("");
  const active = connections.filter((connection) => connection.provider === "nvidia" && connection.isActive !== false);
  const connectionId = active.some(({ id }) => id === selectedId) ? selectedId : active[0]?.id;
  return (
    <section className="mb-3 space-y-2" aria-label={translate("Listed by NVIDIA")}>
      <p className="text-sm font-medium text-text-main">{translate("Listed by NVIDIA")}</p>
      <p className="text-xs text-text-muted">{translate("Account access, pricing, and quota are not verified.")}</p>
      <a href="https://build.nvidia.com/models" target="_blank" rel="noopener noreferrer"
        className="inline-block text-xs text-primary underline focus-visible:ring-2 focus-visible:ring-primary">
        {translate("Browse NVIDIA's catalog for Free Endpoints")}
      </a>
      {connectionId ? (
        <>
          <label className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
            {translate("NVIDIA connection")}
            <select value={connectionId} onChange={(event) => setSelectedId(event.target.value)}
              className="min-h-11 rounded-lg border border-border bg-surface-2 px-2 text-text-main focus-visible:ring-2 focus-visible:ring-primary">
              {active.map((connection, index) => (
                <option key={connection.id} value={connection.id}>
                  {connection.name || connection.email || `${translate("Connection")} ${index + 1}`}
                </option>
              ))}
            </select>
          </label>
          <ConnectionCatalog key={connectionId} connectionId={connectionId} />
        </>
      ) : <p className="text-xs text-text-muted">{translate("Add an active NVIDIA connection to see its listing.")}</p>}
    </section>
  );
}
