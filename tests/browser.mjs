// A real browser, because the questions are about what one does: the top layer, touch-action,
// what a finger scrolls. Pages ask for reduced motion unless a test is about the motion.
import { before, after } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css" };

let server, browser;
export let origin = "";

export function useBrowser() {
  before(async () => {
    server = createServer(async (req, res) => {
      const path = new URL(req.url, "http://x").pathname;
      const file = normalize(join(ROOT, path === "/" ? "tests/fixture.html" : path));
      if (!file.startsWith(ROOT)) return res.writeHead(403).end();
      try {
        res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
        res.end(await readFile(file));
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise((r) => server.listen(0, r));
    origin = `http://localhost:${server.address().port}`;
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    server?.close();
  });
}

export const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true };
export const DESKTOP = { viewport: { width: 1000, height: 700 } };

export async function fixture(device = DESKTOP, { query = "", motion = false } = {}) {
  const page = await browser.newPage({ ...device, reducedMotion: motion ? "no-preference" : "reduce" });
  await page.goto(`${origin}/tests/fixture.html${query}`);
  await page.waitForFunction(() => window.sheets);
  return page;
}

// A finger, through the browser's own touch input: what it scrolls is the browser's decision.
export async function swipe(page, x, y, dy, { steps = 10, delay = 16, pause = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * i) / steps }] });
    if (delay) await page.waitForTimeout(delay);
  }
  if (pause) await page.waitForTimeout(pause);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
