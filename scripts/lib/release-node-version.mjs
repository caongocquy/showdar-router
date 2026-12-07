import fs from "node:fs";
import { spawnSync } from "node:child_process";

export function readPinnedNodeVersion(file) {
  if (!file) throw new Error("Missing --node-version-file");
  const version = fs.readFileSync(file, "utf8").trim();
  if (!/^24\.\d+\.\d+$/.test(version)) {
    throw new Error("Portable runtime requires an exact Node 24 version");
  }
  return `v${version}`;
}

export function verifyBundledNodeExecutable(runtimePath, expected) {
  const result = spawnSync(runtimePath, ["--version"], { encoding: "utf8" });
  if (result.error) throw result.error;
  const actual = (result.stdout ?? "").trim();
  if (result.status !== 0 || actual !== expected) {
    throw new Error(`Bundled Node executable version mismatch: expected ${expected}, got ${actual || "<empty>"} (exit ${result.status})`);
  }
}
