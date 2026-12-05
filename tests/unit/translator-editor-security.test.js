import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pagePath = path.join(
  __dirname,
  "..",
  "..",
  "src",
  "app",
  "(dashboard)",
  "dashboard",
  "translator",
  "page.js",
);
const page = fs.readFileSync(pagePath, "utf8");

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8"));

// Keep translator inputs and provider responses in native text controls. The
// old Monaco loader shipped a separate browser sanitizer from the npm app.
describe("translator editor keeps untrusted payloads out of HTML sinks", () => {
  it("uses a labelled text field for each step's payload", () => {
    expect(page).toContain("<textarea");
    expect(page).toContain("aria-label={step.label}");
    expect(page).toContain("value={content}");
    expect(page).toContain("const value = event.target.value;");
    expect(page).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML\s*=/);
  });

  it("does not ship or load the editor or its sanitizer bundle", () => {
    expect(manifest.dependencies).not.toHaveProperty("monaco-editor");
    expect(manifest.dependencies).not.toHaveProperty("@monaco-editor/react");
    expect(page).not.toMatch(/monaco|loader\.config|cdn\.jsdelivr/i);
  });
});
