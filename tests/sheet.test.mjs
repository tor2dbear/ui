import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, fixture, swipe, PHONE, DESKTOP } from "./browser.mjs";

useBrowser();

const isOpen = (page, id) => page.evaluate((id) => document.getElementById(id).open, id);
const rect = (page, sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().toJSON());
const log = (page) => page.evaluate(() => window.log);

// --- The pure parts ---

test("settle: pulled past a quarter or flung, it goes; flicked back, it stays", async () => {
  const page = await fixture();
  const r = await page.evaluate(() => {
    const s = (m) => SheetCore.settle({ height: 400, down: 0, rest: 400, full: 640, canExpand: false, speed: 0, ...m });
    return {
      far: s({ down: 101 }),
      short: s({ down: 60 }),
      fling: s({ down: 30, speed: 0.8 }),
      changedMind: s({ down: 200, speed: -0.5 }),
      capped: SheetCore.settle({ height: 900, down: 121, rest: 900, full: 1000, canExpand: false, speed: 0 }),
      up: s({ height: 530, canExpand: true }),
      upShort: s({ height: 500, canExpand: true }),
      flickUp: s({ height: 420, canExpand: true, speed: -0.8 }),
      noRoom: s({ height: 600, canExpand: false }),
    };
  });
  assert.deepEqual(r, {
    far: "dismiss",
    short: "rest",
    fling: "dismiss",
    changedMind: "rest",
    capped: "dismiss", // a tall sheet does not need a quarter of itself: 120px is enough
    up: "expand",
    upShort: "rest",
    flickUp: "expand",
    noRoom: "rest", // nothing more to show: no near-empty full screen
  });
  await page.close();
});

// --- Shell, focus, names ---

test("desktop: opens as a popover under its button, named by its title, focus on the sheet and back", async () => {
  const page = await fixture(DESKTOP);
  await page.click("#open-short");
  assert.ok(await isOpen(page, "short"));
  const d = await page.locator("#short").evaluate((d) => ({
    cls: d.className,
    label: document.getElementById(d.getAttribute("aria-labelledby"))?.textContent,
    focus: document.activeElement === d,
    expanded: document.getElementById("open-short").getAttribute("aria-expanded"),
    modal: d.matches(":modal"),
  }));
  assert.match(d.cls, /is-pop/);
  assert.equal(d.label, "Short");
  assert.ok(d.focus, "focus is on the sheet, not on its first control");
  assert.equal(d.expanded, "true");
  assert.ok(d.modal, "the page behind is inert");
  const b = await rect(page, "#open-short");
  const s = await rect(page, "#short");
  assert.ok(Math.abs(s.top - (b.bottom + 8)) <= 1, `under the button (${s.top} vs ${b.bottom})`);
  await page.keyboard.press("Escape");
  assert.equal(await isOpen(page, "short"), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), "open-short", "focus is back on the button");
  assert.equal(await page.getAttribute("#open-short", "aria-expanded"), "false");
  assert.deepEqual(await log(page), ["short:escape"]);
  await page.close();
});

test("desktop: a popover stays inside the window, and flips above a control low in it", async () => {
  const page = await fixture({ viewport: { width: 1000, height: 420 } });
  await page.click("#low");
  const s = await rect(page, "#low-sheet");
  const b = await rect(page, "#low");
  assert.ok(s.bottom <= b.top - 7, `above the button (${s.bottom} vs ${b.top})`);
  assert.ok(s.top >= 8 && s.left >= 8, "inside the window");
  assert.match(await page.getAttribute("#low-sheet", "class"), /is-flipped/);
  await page.close();
});

test("a tap outside closes; a tap inside, in the padding, does not", async () => {
  const page = await fixture(DESKTOP);
  await page.click("#open-short");
  const s = await rect(page, "#short");
  await page.mouse.click(s.left + 3, s.bottom - 3);
  assert.ok(await isOpen(page, "short"), "a tap on the sheet's own edge");
  await page.mouse.click(20, 650);
  assert.equal(await isOpen(page, "short"), false);
  assert.deepEqual(await log(page), ["short:scrim"]);
  await page.close();
});

test("only one at a time: opening another closes the first", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => sheets.short.open());
  await page.evaluate(() => sheets.long.open());
  assert.equal(await isOpen(page, "short"), false);
  assert.ok(await isOpen(page, "long"));
  assert.deepEqual(await log(page), ["short:replaced"]);
  assert.equal(await page.evaluate(() => SheetCore.current.el.id), "long");
  await page.evaluate(() => SheetCore.closeAll());
  assert.equal(await isOpen(page, "long"), false);
  await page.close();
});

test("events: sheet:open and sheet:close carry the reason", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    window.ev = [];
    const d = document.getElementById("short");
    d.addEventListener("sheet:open", () => ev.push("open"));
    d.addEventListener("sheet:close", (e) => ev.push("close:" + e.detail.reason));
  });
  await page.click("#open-short");
  await page.evaluate(() => sheets.short.close());
  assert.deepEqual(await page.evaluate(() => ev), ["open", "close:api"]);
  await page.close();
});

// --- Phone ---

test("phone: a sheet along the bottom, the page locked behind it, a scrim that is a real element", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  const s = await rect(page, "#short");
  assert.ok(Math.abs(s.bottom - 664) <= 1 && s.left === 0 && s.width === 390, JSON.stringify(s));
  assert.match(await page.getAttribute("#short", "class"), /is-sheet/);
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("sheet-core-locked")));
  const scrim = await page.evaluate(() => {
    const s = document.querySelector(".sheet-scrim:not([hidden])");
    return s && s.parentNode === document.body;
  });
  assert.ok(scrim);
  await page.evaluate(() => sheets.short.close());
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("sheet-core-locked")), false);
  await page.close();
});

test("phone: ✕ when asked for, on a phone only", async () => {
  const page = await fixture(PHONE, { query: "?close" });
  await page.tap("#open-short");
  assert.ok(await page.locator("#short .sheet-close").isVisible());
  assert.equal(await page.getAttribute("#short .sheet-close", "aria-label"), "Close");
  await page.tap("#short .sheet-close");
  assert.equal(await isOpen(page, "short"), false);
  await page.close();
  const wide = await fixture(DESKTOP, { query: "?close" });
  await wide.click("#open-short");
  assert.equal(await wide.locator("#short .sheet-close").isVisible(), false);
  await wide.close();
});

test("phone: pulled down from the head past the threshold, it closes; a short pull springs back", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  let s = await rect(page, "#short");
  await swipe(page, 195, s.top + 10, 30);
  await page.waitForTimeout(300);
  assert.ok(await isOpen(page, "short"), "a short pull");
  s = await rect(page, "#short");
  assert.ok(Math.abs(s.bottom - 664) <= 1, "back in place");
  await swipe(page, 195, s.top + 10, 160);
  await page.waitForFunction(() => !document.getElementById("short").open);
  assert.deepEqual(await log(page), ["short:drag"]);
  await page.close();
});

test("phone: a quick flick closes even when short; a pause before lifting throws nothing", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  let s = await rect(page, "#short");
  await swipe(page, 195, s.top + 10, 50, { steps: 4, delay: 8, pause: 150 });
  await page.waitForTimeout(300);
  assert.ok(await isOpen(page, "short"), "paused: not a throw");
  s = await rect(page, "#short");
  await swipe(page, 195, s.top + 10, 50, { steps: 4, delay: 8 });
  await page.waitForFunction(() => !document.getElementById("short").open);
  await page.close();
});

test("phone: a slider keeps its own gesture", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  const r = await rect(page, "#slider");
  await swipe(page, r.left + r.width / 2, r.top + r.height / 2, 200);
  await page.waitForTimeout(300);
  assert.ok(await isOpen(page, "short"));
  await page.close();
});

test("phone with detents: up grows it to full height, the body then scrolls, and one pull brings it down", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-long");
  let s = await rect(page, "#long");
  assert.ok(Math.abs(s.height - 332) <= 2, `rests at --sheet-rest, 50dvh (${s.height})`);
  const resting = await page.locator("#long-body").evaluate((b) => getComputedStyle(b).touchAction);
  assert.equal(resting, "pinch-zoom", "at rest the body does not pan, but still zooms");
  await swipe(page, 195, s.top + 120, -250);
  await page.waitForTimeout(400);
  s = await rect(page, "#long");
  assert.match(await page.getAttribute("#long", "class"), /is-expanded/);
  assert.ok(Math.abs(s.top - 24) <= 2, `at full height (${s.top})`);
  // Scroll the content, then pull back down without lifting: the content first, then the sheet.
  await page.locator("#long-body").evaluate((b) => (b.scrollTop = 60));
  await swipe(page, 195, 300, 280, { steps: 20 });
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({
    expanded: document.getElementById("long").classList.contains("is-expanded"),
    open: document.getElementById("long").open,
    top: document.getElementById("long-body").scrollTop,
  }));
  assert.equal(after.top, 0);
  assert.ok(!after.expanded || !after.open, "the pull carried on into the sheet");
  await page.close();
});

test("phone with detents: short content has nowhere to expand to", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => {
    const b = document.getElementById("long-body");
    while (b.children.length > 2) b.lastChild.remove();
  });
  await page.tap("#open-long");
  const s = await rect(page, "#long");
  await swipe(page, 195, s.top + 10, -300);
  await page.waitForTimeout(400);
  assert.doesNotMatch(await page.getAttribute("#long", "class"), /is-expanded/);
  await page.close();
});

test("phone with detents: a resting sheet of links is pulled down from a link, and the link is not followed", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-long");
  const r = await rect(page, "#long-body a:nth-child(3)");
  await swipe(page, 195, r.top + 5, 250);
  await page.waitForFunction(() => !document.getElementById("long").open);
  assert.equal(await page.evaluate(() => location.hash), "", "no navigation");
  await page.close();
});

test("a tap on a link in a sheet still follows it", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-long");
  await page.tap("#long-body a:nth-child(2)");
  assert.equal(await page.evaluate(() => location.hash), "#row-2");
  await page.close();
});

test("a drag that moved does not end in a click", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => {
    const b = document.getElementById("long-body");
    b.firstElementChild.innerHTML = '<label><input type="checkbox" id="c2"> tick</label>';
  });
  await page.tap("#open-long");
  const r = await rect(page, "#long-body label");
  await swipe(page, r.left + 40, r.top + 5, -40);
  await page.waitForTimeout(300);
  assert.equal(await page.isChecked("#c2"), false);
  await page.close();
});

// --- Shape changes, races ---

test("turned across the breakpoint, it changes shape and stays open", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  await page.setViewportSize({ width: 900, height: 390 });
  await page.waitForFunction(() => document.getElementById("short").classList.contains("is-pop"));
  assert.ok(await isOpen(page, "short"));
  const s = await rect(page, "#short");
  const b = await rect(page, "#open-short");
  assert.ok(Math.abs(s.top - (b.bottom + 8)) <= 1, "hung from its button now");
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("sheet-core-locked")), false);
  await page.close();
});

test("with motion: the exit is animated, and a reopening during it is not closed by it", async () => {
  const page = await fixture(PHONE, { motion: true });
  await page.tap("#open-short");
  await page.waitForTimeout(400);
  await page.evaluate(() => sheets.short.close());
  assert.ok(await isOpen(page, "short"), "still there while it leaves");
  await page.waitForTimeout(60);
  await page.evaluate(() => sheets.short.open());
  await page.waitForTimeout(700);
  assert.ok(await isOpen(page, "short"), "the old exit did not close the new opening");
  await page.evaluate(() => sheets.short.close());
  await page.waitForFunction(() => !document.getElementById("short").open);
  await page.close();
});

test("loads as a module too", async () => {
  const page = await fixture(DESKTOP);
  const ok = await page.evaluate(async () => {
    const m = await import("/sheet/sheet-core.mjs");
    return typeof m.create === "function" && m.default === window.SheetCore;
  });
  assert.ok(ok);
  await page.close();
});
