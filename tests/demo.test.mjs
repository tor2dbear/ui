// The demo site (ui.tor2dbear.com): what it would publish, and that its pages work on the cores as
// they are in this repository – a page that breaks with a core is a core that changed its contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { useBrowser, origin, PHONE, DESKTOP } from "./browser.mjs";
import { SERVED, check, lines, walk } from "../scripts/check-served.mjs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
useBrowser();

test("the Worker serves the pages and the cores' files, nothing else", () => {
  const patterns = lines(readFileSync(new URL("../.assetsignore", import.meta.url), "utf8"));
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean);
  assert.deepEqual(check(files, patterns), []);
  // A file nobody thought of is reported, not published; and a pattern this check cannot read is refused.
  assert.match(check(["notes.txt"], patterns)[0], /notes\.txt would be served/);
  assert.match(check(["sheet/README.md"], ["tests"])[0], /sheet\/README\.md would be served/);
  assert.match(check([], ["*.md"])[0], /not a plain name/);
  // What the shared fleet check asks of every Worker that serves its root.
  for (const f of ["AGENTS.md", "CLAUDE.md", ".shared/AGENTS.md", "package.json", "node_modules/x/index.js"]) {
    assert.deepEqual(check([f], patterns), [], f);
  }
});

test("a file git ignores, or a symlink, is found all the same: wrangler reads the folder, not git", () => {
  const root = mkdtempSync(join(tmpdir(), "served-"));
  try {
    mkdirSync(join(root, "demo"));
    writeFileSync(join(root, "index.html"), "");
    writeFileSync(join(root, ".gitignore"), ".dev.vars\n");
    writeFileSync(join(root, ".dev.vars"), "SECRET=1");
    symlinkSync("../AGENTS.md", join(root, "demo", "x.html"));
    const patterns = [".gitignore"];
    const problems = check(walk(root, patterns), patterns);
    assert.deepEqual(problems.sort(), [
      ".dev.vars would be served – serve it on purpose (SERVED) or add it to .assetsignore",
      "demo/x.html is a symlink – wrangler would publish what it points at",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("and wrangler agrees: a dry run would upload exactly the files the check serves", () => {
  // The check reads .assetsignore its own way; this asks the deploy tool itself, from its debug log
  // (every file read, then those it ignores), so the two cannot come apart unnoticed.
  const log = execFileSync("npx", ["wrangler", "deploy", "--dry-run"], {
    encoding: "utf8", env: { ...process.env, WRANGLER_LOG: "debug", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"],
  });
  const ignored = new Set([...log.matchAll(/Ignoring asset: (\S+)/g)].map((m) => m[1]));
  const kept = log.split("\n").filter((l) => l.startsWith("/")).map((l) => l.slice(1))
    .filter((f) => !ignored.has(f) && existsSync(f) && statSync(f).isFile()).sort();
  const patterns = lines(readFileSync(new URL("../.assetsignore", import.meta.url), "utf8"));
  assert.deepEqual(kept, walk(process.cwd(), patterns).map((e) => e.path).sort());
  assert.ok(kept.includes("index.html") && kept.includes("toast/toast-core.js"));
});

async function page(device, path, motion = false) {
  const b = await chromium.launch();
  const p = await b.newPage({ ...device, reducedMotion: motion ? "no-preference" : "reduce" });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  p.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  // The test server serves the whole repository; production only what is served. A page that asks
  // for anything else works here and breaks there.
  p.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin !== origin) return;
    const path = u.pathname.replace(/^\//, "");
    if (!SERVED.some((re) => re.test(path))) errors.push(`asks for ${u.pathname}, which is not served`);
  });
  await p.goto(origin + path);
  return { p, errors, close: () => b.close() };
}

// A browser of its own per page, closed whatever happens: one left open keeps the run from ending.
async function on(device, path, fn) {
  const it = await page(device, path);
  try {
    await fn(it.p, it.errors);
  } finally {
    await it.close();
  }
}

test("the front page links to a page per core, and loads clean", async () => {
  await on(DESKTOP, "/index.html", async (p, errors) => {
  const links = await p.$$eval(".card", (as) => as.map((a) => a.getAttribute("href")));
  assert.deepEqual(links, ["/demo/sheet.html", "/demo/toast.html"]);
  assert.deepEqual(errors, []);
  });
});

for (const [name, device] of [["phone", PHONE], ["desktop", DESKTOP]]) {
  test(`${name}: the sheet page opens each sheet, and a level down has its way back`, async () => {
    await on(device, "/demo/sheet.html", async (p, errors) => {
    for (const [button, id] of [["#open-short", "short"], ["#open-long", "long"]]) {
      await p.click(button);
      await p.waitForSelector(`#${id}[open]`);
      await p.keyboard.press("Escape");
      await p.waitForFunction((id) => !document.getElementById(id).open, id);
    }
    await p.click("#open-menu");
    await p.waitForSelector("#menu[open]");
    await p.click("#go-deeper");
    await p.waitForSelector("#deeper[open]");
    await p.click("#deeper .sheet-back");
    await p.waitForSelector("#menu[open]");
    assert.deepEqual(errors, []);
    });
  });

  test(`${name}: the toast page says things, runs its Undo, and lives in the sheet over it`, async () => {
    await on(device, "/demo/toast.html", async (p, errors) => {
    const words = () => p.evaluate(() => document.querySelector(".toast .toast-body")?.textContent ?? "");
    await p.click("#say");
    await p.waitForFunction(() => document.querySelector(".toast .toast-body")?.textContent === "Copied");
    await p.click("#undo");
    await p.waitForFunction(() => /Marked as read/.test(document.querySelector(".toast .toast-body")?.textContent));
    await p.click(".toast .toast-action");
    await p.waitForFunction(() => /Undone/.test(document.getElementById("undone").textContent));
    await p.click("#say-then-open");
    await p.waitForSelector("#sheet[open]");
    await p.waitForFunction(() => document.querySelector(".toast").parentElement.id === "sheet");
    assert.equal(await p.evaluate(() => document.querySelector(".toast").classList.contains("is-moved")), true);
    assert.match(await words(), /Opening the sheet/);
    await p.click("#close-after");
    await p.waitForFunction(() => document.querySelector(".toast").parentElement === document.body && !document.getElementById("sheet").open);
    await p.waitForFunction(() => document.querySelector(".toast .toast-body")?.textContent === "Dark mode on");
    // At the top, it is a toast at the top.
    await p.check("input[name=edge][value=top]");
    await p.click("#say");
    await p.waitForFunction(() => document.querySelector(".toast.top .toast-body")?.textContent === "Copied");
    const box = await p.evaluate(() => document.querySelector(".toast").getBoundingClientRect().top);
    assert.ok(box < 80, `at the top: ${box}`);
    assert.deepEqual(errors, []);
    });
  });
}
