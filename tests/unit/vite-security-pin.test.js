import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const fixedVersion = "8.2.6";

describe("Vite security pin (GHSA-p4f5-76q4-ffq7)", () => {
  it("pins the published patched version for developer installs and all release workflows", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    expect(manifest.devDependencies.vite).toBe(fixedVersion);
    for (const file of ["ci.yml", "release-artifacts-dryrun.yml", "release-artifacts.yml", "release.yml", "windows-track-b.yml"]) {
      const workflow = readFileSync(`.github/workflows/${file}`, "utf8");
      const pins = [...workflow.matchAll(/\bvite@(\d+\.\d+\.\d+)\b/g)].map(match => match[1]);
      expect(pins.length, file).toBeGreaterThan(0);
      expect(pins.every(version => version === fixedVersion), file).toBe(true);
    }
    expect(require("vite/package.json").version).toBe(fixedVersion);
    expect(manifest.devDependencies.vitest).toBe("5.0.3");
    expect(require("vitest/package.json").version).toBe("5.0.3");
    expect(require("@vitest/mocker/package.json").version).toBe("5.0.3");
  });
});
