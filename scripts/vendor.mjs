// Copies a component into a project, and checks that a copy there is still the one released.
//
//   node scripts/vendor.mjs sheet <dir>      write <dir>/sheet-core.{js,css,mjs} + MANIFEST.json
//   node <dir>/check.mjs                     in the project's gate: the copy is untouched
//   node scripts/vendor.mjs --self-check     here: every component's files exist
//
// The model is the shared rules' `.shared/`: one source, a vendored copy per project, a release
// arriving as a pull request of its own, and a gate that fails a copy edited in place. A change
// that one project needs is made here, or it is an option, never a local patch.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const COMPONENTS = {
  sheet: ["sheet/sheet-core.js", "sheet/sheet-core.css", "sheet/sheet-core.mjs"],
  toast: ["toast/toast-core.js", "toast/toast-core.css", "toast/toast-core.mjs"],
};
const sha256 = (buf) => createHash("sha256").update(buf.toString("utf8").replace(/\r\n/g, "\n")).digest("hex");
const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;

// The check a project runs, written next to the copy so it needs nothing from this repo. The
// files it expects are written into it, not read from the manifest: a manifest with an entry
// taken out would otherwise wave through the file it no longer names.
const check = (files) => `// Written by tor2dbear/ui's scripts/vendor.mjs. Fails when a vendored file differs from the
// release named in MANIFEST.json: change it in tor2dbear/ui, not here.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url));
const m = JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8"));
const EXPECTED = ${JSON.stringify(files)};
const listed = Object.keys(m.files).sort().join(",");
if (listed !== EXPECTED.slice().sort().join(",")) {
  console.error("MANIFEST.json lists " + listed + "; expected " + EXPECTED.join(","));
  process.exit(1);
}
const sha = (b) => createHash("sha256").update(b.toString("utf8").replace(/\\r\\n/g, "\\n")).digest("hex");
const bad = Object.entries(m.files).filter(([f, h]) => {
  try { return sha(readFileSync(join(dir, f))) !== h; } catch { return true; }
});
if (bad.length) {
  console.error("Vendored " + m.source + " " + m.version + " has been changed here: " + bad.map(([f]) => f).join(", "));
  console.error("Change it in " + m.source + " and vendor a release instead.");
  process.exit(1);
}
console.log("Vendored " + m.source + " " + m.version + " (" + m.commit.slice(0, 7) + "): unchanged.");
`;

const args = process.argv.slice(2);
if (args[0] === "--self-check") {
  const missing = Object.values(COMPONENTS).flat().filter((f) => !existsSync(join(ROOT, f)));
  if (missing.length) {
    console.error("Missing: " + missing.join(", "));
    process.exit(1);
  }
  console.log("Components complete.");
} else {
  const [name, dir] = args.filter((a) => !a.startsWith("--"));
  if (!COMPONENTS[name] || !dir) {
    console.error("usage: node scripts/vendor.mjs <" + Object.keys(COMPONENTS).join("|") + "> <dir>");
    process.exit(2);
  }
  // Only what is committed here can be named: a copy from a dirty tree has no commit to point to.
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
  const dirty = git("status", "--porcelain", "--", ...COMPONENTS[name]);
  if (dirty && !args.includes("--allow-dirty")) {
    console.error("Uncommitted changes in " + name + "; commit first (or --allow-dirty to try it out).");
    process.exit(1);
  }
  const commit = dirty ? "uncommitted" : git("rev-parse", "HEAD");
  const out = resolve(dir);
  mkdirSync(out, { recursive: true });
  const files = {};
  for (const f of COMPONENTS[name]) {
    const base = f.split("/").pop();
    copyFileSync(join(ROOT, f), join(out, base));
    files[base] = sha256(readFileSync(join(out, base)));
  }
  const names = [...COMPONENTS[name].map((f) => f.split("/").pop()), "check.mjs"];
  const CHECK = check(names);
  writeFileSync(join(out, "check.mjs"), CHECK);
  files["check.mjs"] = sha256(Buffer.from(CHECK));
  const manifest = { source: "tor2dbear/ui", component: name, version, commit, files };
  writeFileSync(join(out, "MANIFEST.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log("Vendored " + name + " " + version + " into " + out);
}
