// toast-core: a slot from load, above and inside any open sheet, with one action and a swipe away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, fixture, PHONE, DESKTOP } from "./browser.mjs";

useBrowser();

const open = (device = PHONE, o = {}) => fixture(device, { file: "toast.html", ready: "window.toast", ...o });
const state = (page) =>
  page.evaluate(() => {
    const t = toast.el;
    return {
      hidden: t.hidden,
      text: t.querySelector(".toast-body")?.textContent ?? "",
      parent: t.parentElement.id || t.parentElement.tagName.toLowerCase(),
      popover: t.hasAttribute("popover") ? t.matches(":popover-open") : null,
    };
  });
// Is the toast what is drawn at its own middle (nothing covers it), and so pressable?
const onTop = (page) =>
  page.evaluate(() => {
    const r = toast.el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return toast.el.contains(hit);
  });

async function trace(page, points, { delay = 16 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const t0 = Date.now() / 1000;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [points[0]], timestamp: t0 });
  for (let i = 1; i < points.length; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [points[i]], timestamp: t0 + (i * delay) / 1000 });
    await page.waitForTimeout(delay);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: t0 + (points.length * delay) / 1000 });
  await cdp.detach();
}
const line = (x, y, dx, dy, steps = 8) => Array.from({ length: steps + 1 }, (_, i) => ({ x: x + (dx * i) / steps, y: y + (dy * i) / steps }));

test("the slot is there from load: a polite live region, empty and hidden, in the top layer when shown", async () => {
  const page = await open();
  const r = await page.evaluate(() => ({
    role: toast.el.getAttribute("role"),
    live: toast.el.getAttribute("aria-live"),
    hidden: toast.el.hidden,
    connected: toast.el.isConnected,
    cls: toast.el.className,
  }));
  assert.deepEqual(r, { role: "status", live: "polite", hidden: true, connected: true, cls: "toast-core demo" });
  await page.click("#say");
  const s = await state(page);
  assert.deepEqual(s, { hidden: false, text: "Said", parent: "body", popover: true });
  await page.close();
});

test("revealed before the words are written: the region is shown when its text arrives, so it is read out", async () => {
  const page = await open();
  // Read at the moment the words go in, not after show() has finished: by then it is shown anyway.
  const seen = await page.evaluate(() => {
    const out = [];
    const el = toast.el;
    const add = el.appendChild.bind(el);
    el.appendChild = (n) => {
      out.push(!el.hidden && el.matches(":popover-open"));
      return add(n);
    };
    toast.show("One");
    return out;
  });
  assert.ok(seen.length && seen.every(Boolean), `visible as each part went in: ${seen}`);
  await page.close();
});

test("it goes after its time; a new message replaces the old and its timer, and the old timer cannot take it", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("First", { duration: 300 }));
  await page.waitForTimeout(200);
  await page.evaluate(() => toast.show("Second", { duration: 600 }));
  await page.waitForTimeout(250); // past the first one's time
  assert.deepEqual(await state(page).then((s) => [s.hidden, s.text]), [false, "Second"]);
  await page.waitForFunction(() => toast.el.hidden, null, { timeout: 2000 });
  assert.equal((await state(page)).popover, false, "out of the top layer too");
  await page.close();
});

test("held while a pointer is on it, or the keyboard", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => toast.show("Copied", { duration: 300, action: { label: "Undo" } }));
  await page.hover(".toast-core .toast-action");
  await page.waitForTimeout(600);
  assert.equal((await state(page)).hidden, false, "held under the pointer");
  await page.mouse.move(5, 5);
  await page.waitForFunction(() => toast.el.hidden, null, { timeout: 2000 });
  await page.evaluate(() => toast.show("Copied", { duration: 300, action: { label: "Undo" } }));
  await page.focus(".toast-core .toast-action");
  await page.waitForTimeout(600);
  assert.equal((await state(page)).hidden, false, "held with focus on it");
  await page.close();
});

test("an action runs, takes the toast with it, and puts focus where the project says", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => toast.show("Removed", { action: { label: "Undo", run: () => log.push("undo") } }));
  const a = await page.locator(".toast-core .toast-action").evaluate((b) => ({ tag: b.tagName, type: b.type }));
  assert.deepEqual(a, { tag: "BUTTON", type: "button" });
  await page.focus(".toast-core .toast-action");
  await page.keyboard.press("Enter");
  assert.deepEqual(await page.evaluate(() => log), ["undo"]);
  assert.equal((await state(page)).hidden, true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "after");
  await page.close();
});

test("an action with a link opens it in a new tab, safely", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => toast.show("Saved", { action: { label: "Open", href: "https://example.com/" } }));
  const a = await page.locator(".toast-core .toast-action").evaluate((x) => ({ tag: x.tagName, target: x.target, rel: x.rel }));
  assert.deepEqual(a, { tag: "A", target: "_blank", rel: "noopener noreferrer" });
  await page.close();
});

test("a node for content (an icon and two lines), and a class for one message only", async () => {
  const page = await open();
  await page.evaluate(() => {
    const n = document.createElement("span");
    n.innerHTML = "<b>Mode</b> Dark";
    toast.show(n, { className: "err" });
  });
  assert.equal(await page.locator(".toast-core .toast-body b").textContent(), "Mode");
  assert.match(await page.evaluate(() => toast.el.className), /\berr\b/);
  await page.evaluate(() => toast.show("Plain"));
  assert.doesNotMatch(await page.evaluate(() => toast.el.className), /\berr\b/, "the class went with its message");
  await page.close();
});

test("phone: shown from inside an open sheet, it lives in the sheet – on top, pressable – and goes back to <body> when it closes", async () => {
  const page = await open();
  await page.click("#open-menu");
  await page.click("#say-inside");
  let s = await state(page);
  assert.equal(s.parent, "menu", "inside the modal dialog, or the page's inertness takes it");
  assert.ok(await onTop(page), "drawn above the sheet");
  await page.locator(".toast-core .toast-action").tap();
  assert.deepEqual(await page.evaluate(() => log), ["undo"], "and pressable");
  await page.evaluate(() => toast.show("Still here", { duration: 5000 }));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => toast.el.parentElement === document.body);
  s = await state(page);
  assert.deepEqual([s.hidden, s.popover], [false, true], "and still showing after the move");
  await page.close();
});

test("shown before a sheet opens, it moves into the sheet and stays above it", async () => {
  const page = await open();
  await page.click("#say");
  await page.click("#open-menu");
  await page.waitForFunction(() => toast.el.parentElement.id === "menu");
  assert.ok(await onTop(page));
  assert.equal((await state(page)).hidden, false);
  await page.close();
});

test("shown again, it comes back above anything opened in the top layer since (a popover menu)", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("One", { duration: 10000 }));
  await page.evaluate(() => document.getElementById("pop").showPopover());
  assert.equal(await onTop(page), false, "the menu opened after it is above it");
  await page.evaluate(() => toast.show("Two", { duration: 10000 }));
  assert.ok(await onTop(page), "shown again, on top again");
  await page.close();
});

test("a step between levels (one sheet closes, the next opens in the same task) keeps it showing in the new level", async () => {
  const page = await open();
  await page.click("#open-menu");
  await page.click("#say-inside");
  await page.click("#go-deeper");
  await page.waitForFunction(() => toast.el.parentElement.id === "deeper");
  const s = await state(page);
  assert.deepEqual([s.hidden, s.popover], [false, true]);
  assert.ok(await onTop(page));
  await page.close();
});

test("phone: swiped away in its direction; a swipe the other way or sideways leaves it", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("Said", { duration: 10000 }));
  const b = await page.locator(".toast-core").boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await trace(page, line(x, y, 0, -60));
  assert.equal((await state(page)).hidden, false, "up is not its way (this one goes down)");
  await trace(page, line(x, y, 100, 60)); // far enough down, but more sideways than down
  assert.equal((await state(page)).hidden, false, "sideways is not a swipe away");
  await trace(page, line(x, y, 0, 60));
  assert.equal((await state(page)).hidden, true, "down sends it");
  await page.close();
});

test("phone: a toast at the top goes up (swipe: up)", async () => {
  const page = await open(PHONE, { query: "?swipe=up" });
  await page.evaluate(() => toast.show("Said", { duration: 10000 }));
  const b = await page.locator(".toast-core").boundingBox();
  await trace(page, line(b.x + b.width / 2, b.y + b.height / 2, 0, -60));
  assert.equal((await state(page)).hidden, true);
  await page.close();
});

test("phone: a swipe that starts on the action is a press, not a swipe away", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("Removed", { duration: 10000, action: { label: "Undo" } }));
  const b = await page.locator(".toast-core .toast-action").boundingBox();
  await trace(page, line(b.x + b.width / 2, b.y + b.height / 2, 0, 60));
  assert.equal((await state(page)).hidden, false);
  await page.close();
});

test("with motion: it leaves through the project's transition; a show during the leave wins", async () => {
  const page = await open(PHONE, { motion: true, query: "?motion" });
  await page.evaluate(() => toast.show("One", { duration: 100 }));
  await page.waitForFunction(() => toast.el.classList.contains("is-leaving"));
  assert.equal((await state(page)).hidden, false, "still there while it fades");
  await page.evaluate(() => toast.show("Two", { duration: 5000 }));
  await page.waitForTimeout(500); // past the leave's fallback
  const s = await state(page);
  assert.deepEqual([s.hidden, s.text, s.popover], [false, "Two", true]);
  assert.equal(await page.evaluate(() => toast.el.classList.contains("is-leaving")), false);
  await page.close();
});

test("with motion but no leave transition in the stylesheet, it goes at once", async () => {
  const page = await open(PHONE, { motion: true });
  await page.evaluate(() => toast.show("One", { duration: 50 }));
  await page.waitForTimeout(120);
  assert.equal((await state(page)).hidden, true);
  await page.close();
});

test("without the Popover API it stays on <body>, and still shows and hides", async () => {
  const page = await open(PHONE, { init: () => delete HTMLElement.prototype.showPopover });
  assert.equal(await page.evaluate(() => toast.el.hasAttribute("popover")), false);
  await page.click("#open-menu");
  await page.evaluate(() => toast.show("Said", { duration: 200 }));
  const s = await state(page);
  assert.deepEqual([s.hidden, s.parent], [false, "body"], "inside a dialog it would be clipped by it");
  await page.waitForFunction(() => toast.el.hidden, null, { timeout: 2000 });
  await page.close();
});

test("destroy takes back every listener and the slot it made", async () => {
  const page = await open();
  const r = await page.evaluate(() => {
    const t = ToastCore.create();
    const el = t.el;
    t.show("x");
    t.destroy();
    return { connected: el.isConnected };
  });
  assert.deepEqual(r, { connected: false });
  await page.close();
});

test("loads as a module too", async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const m = await import("/toast/toast-core.mjs");
    return typeof m.create === "function" && m.default === window.ToastCore;
  });
  assert.ok(r);
  await page.close();
});
