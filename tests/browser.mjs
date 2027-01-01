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

export async function fixture(device = DESKTOP, { query = "", motion = false, file = "fixture.html", ready = "window.sheets", init } = {}) {
  const page = await browser.newPage({ ...device, reducedMotion: motion ? "no-preference" : "reduce" });
  if (init) await page.addInitScript(init);
  await page.goto(`${origin}/tests/${file}${query}`);
  await page.waitForFunction(ready);
  return page;
}

// A finger, through the browser's own touch input: what it scrolls is the browser's decision.
// Each event carries the time it would have at this pace (CDP's `timestamp`, which becomes the
// event's timeStamp), so a drag's speed is the test's and not the machine's: under load, real
// gaps between events grew past the 80ms that counts as a pause, and a flick read as a stop.
export async function swipe(page, x, y, dy, { steps = 10, delay = 16, pause = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const t0 = Date.now() / 1000;
  let t = t0;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }], timestamp: t });
  for (let i = 1; i <= steps; i++) {
    t = t0 + (i * Math.max(delay, 1)) / 1000;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * i) / steps }], timestamp: t });
    if (delay) await page.waitForTimeout(delay);
  }
  if (pause) await page.waitForTimeout(pause);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: t + pause / 1000 });
  await cdp.detach();
}
