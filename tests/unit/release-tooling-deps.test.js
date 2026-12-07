import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

let testApi;
try {
  testApi = await import("vitest");
} catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
  testApi = await import("node:test");
}
const { describe, it } = testApi;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workflowPath = path.join(repoRoot, ".github", "workflows", "release-artifacts.yml");

// The manual-backfill path copies a declared set of tooling files from the
// default branch before it builds/smokes a historical tag. If a script in that
// set imports a sibling that is NOT in the set, backfill breaks at run time
// (the historical tag has no such file). This guards the whole closure.
function declaredTooling() {
  const source = fs.readFileSync(workflowPath, "utf8");
  const lists = [...source.matchAll(/^\s*TOOLING:\s*(.+)$/gm)].map((m) => m[1].trim().split(/\s+/));
  assert.ok(lists.length > 0, "release-artifacts.yml must declare a TOOLING list");
  const union = new Set(lists.flat());
  // Every declaration must be a subset of the union used by the build job, so
  // the publish job cannot silently forget a file the build job refreshes.
  for (const list of lists) {
    for (const file of list) assert.ok(union.has(file), `${file} must be in the union of declared tooling`);
  }
  return union;
}

function relativeImports(source) {
  const found = new Set();
  for (const match of source.matchAll(/(?:from\s+|require\()\s*["'](\.[^"']+)["']/g)) {
    found.add(match[1]);
  }
  return found;
}

describe("release backfill tooling closure", () => {
  it("every declared tooling file exists in the repository", () => {
    for (const file of declaredTooling()) {
      assert.ok(fs.existsSync(path.join(repoRoot, file)), `declared tooling missing from repo: ${file}`);
    }
  });

  it("the declared set is closed under relative imports (transitive closure)", () => {
    const tooling = declaredTooling();
    for (const file of tooling) {
      const source = fs.readFileSync(path.join(repoRoot, file), "utf8");
      for (const specifier of relativeImports(source)) {
        const resolved = path.relative(repoRoot, path.resolve(path.dirname(path.join(repoRoot, file)), specifier)).split(path.sep).join("/");
        assert.ok(
          tooling.has(resolved),
          `${file} imports ${resolved}, which the backfill TOOLING list does not restore`,
        );
      }
    }
  });

  it("the build job's list includes package-release-bundle.mjs and its npm helper", () => {
    const tooling = declaredTooling();
    assert.ok(tooling.has("scripts/package-release-bundle.mjs"));
    assert.ok(tooling.has("scripts/lib/npm-invocation.mjs"));
    assert.ok(tooling.has("scripts/release-bundle-smoke.mjs"));
    assert.ok(tooling.has("scripts/verify-release-assets.mjs"));
  });
});

describe("portable Node release pin", () => {
  it("both bundle workflows select and verify the same exact Node pin", () => {
    const pinFile = ".github/bundled-node-version";
    assert.match(fs.readFileSync(path.join(repoRoot, pinFile), "utf8").trim(), /^24\.\d+\.\d+$/);
    for (const workflow of ["release-artifacts.yml", "release-artifacts-dryrun.yml"]) {
      const source = fs.readFileSync(path.join(repoRoot, ".github", "workflows", workflow), "utf8");
      assert.ok(source.includes(`node-version-file: ${pinFile}`), workflow);
      assert.equal(source.split(`--node-version-file "${pinFile}"`).length - 1, 2, workflow);
    }
    assert.ok(declaredTooling().has(pinFile), "manual backfills also need the version pin");
  });

  it("rejects a wrong packaging Node before creating any bundle files", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "router-pin-check-"));
    try {
      const requested = process.version === "v24.23.0" ? "24.22.3" : "24.23.0";
      fs.writeFileSync(path.join(cwd, "version"), requested);
      const result = spawnSync(process.execPath, [
        path.join(repoRoot, "scripts", "package-release-bundle.mjs"),
        "--tool", "fixture", "--bin-name", "fixture", "--package-name", "fixture",
        "--entry", "cli.js", "--version", "0.0.0", "--node-version-file", "version",
      ], { cwd, env: { ...process.env, RELEASE_PLATFORM: process.platform, RELEASE_ARCH: process.arch }, encoding: "utf8" });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Packaging Node version mismatch/);
      assert.equal(fs.existsSync(path.join(cwd, ".release")), false);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("rejects inconsistent bundle metadata or executable before starting the app", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "router-smoke-pin-"));
    try {
      const runtime = path.join(cwd, "runtime", process.platform === "win32" ? "node.exe" : "node");
      fs.mkdirSync(path.dirname(runtime), { recursive: true });
      fs.copyFileSync(process.execPath, runtime);
      const requested = process.version === "v24.23.0" ? "24.22.3" : "24.23.0";
      fs.writeFileSync(path.join(cwd, "version"), requested);
      const command = [
        path.join(repoRoot, "scripts", "release-bundle-smoke.mjs"),
        "--bundle", cwd, "--version", "0.0.0", "--node-version-file", "version",
      ];
      fs.writeFileSync(path.join(cwd, "RELEASE.json"), JSON.stringify({ node: process.version }));
      const metadata = spawnSync(process.execPath, command, { cwd, encoding: "utf8" });
      assert.notEqual(metadata.status, 0);
      assert.match(metadata.stderr, /Bundled Node metadata mismatch/);
      fs.writeFileSync(path.join(cwd, "RELEASE.json"), JSON.stringify({ node: `v${requested}` }));
      const executable = spawnSync(process.execPath, command, { cwd, encoding: "utf8" });
      assert.equal(executable.status, 1);
      assert.match(executable.stderr, /Bundled Node executable version mismatch/);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
});
