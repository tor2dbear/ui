// The vendored copy's check: it passes an untouched copy and fails every way of changing one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function vendored() {
  const dir = mkdtempSync(join(tmpdir(), "ui-vendor-"));
  execFileSync("node", [join(ROOT, "scripts/vendor.mjs"), "sheet", dir, "--allow-dirty"]);
  return dir;
}
const check = (dir) => spawnSync("node", [join(dir, "check.mjs")], { encoding: "utf8" }).status;

test("an untouched copy passes", () => {
  assert.equal(check(vendored()), 0);
});

test("an edited file fails", () => {
  const dir = vendored();
  appendFileSync(join(dir, "sheet-core.js"), "\n// patched here\n");
  assert.equal(check(dir), 1);
});

test("a manifest with the edited file taken out of it fails too", () => {
  const dir = vendored();
  appendFileSync(join(dir, "sheet-core.js"), "\n// patched here\n");
  const m = JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8"));
  delete m.files["sheet-core.js"];
  writeFileSync(join(dir, "MANIFEST.json"), JSON.stringify(m));
  assert.equal(check(dir), 1);
});

test("the manifest names the commit it came from", () => {
  const m = JSON.parse(readFileSync(join(vendored(), "MANIFEST.json"), "utf8"));
  assert.ok(m.commit, "commit recorded");
});
