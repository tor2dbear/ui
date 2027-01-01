#!/usr/bin/env node
// Would the Worker publish anything but the demo? The served bundle is the repository root, and
// .assetsignore names what to leave out – an exclusion list, which fails in the direction nobody
// notices: a file nobody thought about is published (it happened in etapp-site: node_modules was
// live). So every tracked file must be either served on purpose, below, or excluded. Runs before
// every deploy (predeploy, preversions:upload) and in the gate. Node builtins only.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// What is served on purpose: the pages, and the cores' files – not their READMEs or tests.
export const SERVED = [
  /^index\.html$/,
  /^demo\/[\w-]+\.(html|css|js)$/,
  /^(sheet|toast)\/[\w-]+-core\.(js|mjs|css)$/,
];

export const lines = (text) => text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

// .assetsignore is gitignore-style. This list uses only plain names, which match a file or a folder
// at any depth; a pattern with a slash or a wildcard is refused, so what is checked is what is meant.
export function excluded(path, patterns) {
  const parts = path.split("/");
  return patterns.some((p) => parts.includes(p));
}

export function check(files, patterns) {
  const problems = [];
  for (const p of patterns) if (/[/*?[\]!]/.test(p)) problems.push(`.assetsignore: "${p}" is not a plain name; this check cannot read it`);
  for (const f of files) {
    if (excluded(f, patterns)) continue;
    if (!SERVED.some((re) => re.test(f))) problems.push(`${f} would be served – serve it on purpose (SERVED) or add it to .assetsignore`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" })
    .split("\n").filter(Boolean);
  const problems = check(files, lines(readFileSync(new URL("../.assetsignore", import.meta.url), "utf8")));
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`Served: ${files.filter((f) => SERVED.some((re) => re.test(f))).length} files, nothing else.`);
}
