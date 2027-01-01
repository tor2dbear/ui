#!/usr/bin/env node
// Would the Worker publish anything but the demo? The served bundle is the repository root, and
// .assetsignore names what to leave out – an exclusion list, which fails in the direction nobody
// notices: a file nobody thought about is published (it happened in etapp-site: node_modules was
// live). So every tracked file must be either served on purpose, below, or excluded. Runs before
// every deploy (predeploy, preversions:upload) and in the gate. Node builtins only.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

// Every file in the directory, as wrangler reads it – not git's list: wrangler does not know git, so
// a file git ignores (.dev.vars, .env, a log) is uploaded unless .assetsignore names it. An excluded
// folder is not walked. A symlink is reported: wrangler follows it, and would publish its target.
export function walk(root, patterns, rel = "") {
  const out = [];
  for (const name of readdirSync(join(root, rel))) {
    const path = rel ? `${rel}/${name}` : name;
    if (excluded(path, patterns)) continue;
    const st = lstatSync(join(root, path));
    if (st.isSymbolicLink()) out.push({ path, link: true });
    else if (st.isDirectory()) out.push(...walk(root, patterns, path));
    else out.push({ path });
  }
  return out;
}

export function check(files, patterns) {
  const problems = [];
  for (const p of patterns) if (/[/*?[\]!]/.test(p)) problems.push(`.assetsignore: "${p}" is not a plain name; this check cannot read it`);
  for (const entry of files) {
    const f = typeof entry === "string" ? entry : entry.path;
    if (excluded(f, patterns)) continue;
    if (typeof entry === "object" && entry.link === true) {
      problems.push(`${f} is a symlink – wrangler would publish what it points at`);
      continue;
    }
    if (!SERVED.some((re) => re.test(f))) problems.push(`${f} would be served – serve it on purpose (SERVED) or add it to .assetsignore`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const patterns = lines(readFileSync(new URL("../.assetsignore", import.meta.url), "utf8"));
  const files = walk(ROOT, patterns);
  const problems = check(files, patterns);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`Served: ${files.length} files, nothing else.`);
}
