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
      upFromBelow: s({ down: 40, canExpand: true, speed: -0.9 }),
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
    upFromBelow: "rest", // pulled below rest and flicked back: rest, not a jump to full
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

test("phone: ✕ when asked for; on a wider screen out of sight until focused", async () => {
  const page = await fixture(PHONE, { query: "?close" });
  await page.tap("#open-short");
  assert.ok(await page.locator("#short .sheet-close").isVisible());
  assert.equal(await page.getAttribute("#short .sheet-close", "aria-label"), "Close");
  await page.tap("#short .sheet-close");
  assert.equal(await isOpen(page, "short"), false);
  await page.close();
  const wide = await fixture(DESKTOP, { query: "?close" });
  await wide.click("#open-short");
  const w = await wide.locator("#short .sheet-close").evaluate((b) => b.getBoundingClientRect().width);
  assert.ok(w <= 1, `out of sight for a pointer (${w}px)`);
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

// --- Found in review (each fails without its fix) ---

test("phone with detents: pulled up, the sheet grows under the finger, not only on release", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-long");
  const s = await rect(page, "#long");
  const cdp = await page.context().newCDPSession(page);
  const x = 195;
  const y = s.top + 120;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 15 * i }] });
    await page.waitForTimeout(16);
  }
  const mid = await rect(page, "#long");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  assert.ok(mid.height > s.height + 100, `taller mid-drag (${s.height} → ${mid.height})`);
  await page.close();
});

test("desktop: a popover follows its control when the page scrolls under it", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    document.querySelector("header").style.cssText = "position:absolute;top:200px;left:0;right:0";
  });
  await page.click("#open-short");
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(200);
  const b = await rect(page, "#open-short");
  const s = await rect(page, "#short");
  assert.ok(Math.abs(s.top - (b.bottom + 8)) <= 1, `still under the button (${s.top} vs ${b.bottom + 8})`);
  await page.close();
});

test("a reopening during the exit leaves one size observer, not one per opening", async () => {
  const page = await fixture(PHONE, { motion: true });
  await page.evaluate(() => {
    window.live = 0;
    const RO = window.ResizeObserver;
    window.ResizeObserver = class extends RO {
      constructor(fn) {
        super(fn);
        window.live++;
      }
      disconnect() {
        window.live--;
        super.disconnect();
      }
    };
  });
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => sheets.short.open());
    await page.waitForTimeout(50);
    await page.evaluate(() => sheets.short.close());
    await page.waitForTimeout(30);
  }
  await page.evaluate(() => sheets.short.open());
  assert.equal(await page.evaluate(() => live), 1);
  await page.close();
});

test("returnFocus decides where focus goes after closing", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    sheets.short.destroy();
    sheets.short = SheetCore.create(document.getElementById("short"), {
      opener: document.getElementById("open-short"),
      returnFocus: () => document.getElementById("open-long"),
    });
  });
  await page.click("#open-short");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.id), "open-long");
  await page.close();
});

test("with motion: a colour transition ending does not cut the exit short", async () => {
  const page = await fixture(DESKTOP, { motion: true });
  await page.evaluate(() => {
    const d = document.getElementById("short");
    d.style.transition = "translate .16s, opacity .3s, background-color 20ms";
  });
  await page.click("#open-short");
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    sheets.short.close();
    document.getElementById("short").style.backgroundColor = "pink";
  });
  await page.waitForTimeout(100);
  assert.ok(await isOpen(page, "short"), "still leaving at 100ms");
  await page.waitForFunction(() => !document.getElementById("short").open);
  await page.close();
});

// This one does not fell the code before its fix: the stale settle timer did clear the cap, but
// the body's ResizeObserver re-placed the popover a frame later. The timer is tracked anyway, and
// this guards the end state, not the mechanism.
test("a drag settling as the window widens does not undo the popover's height cap", async () => {
  const page = await fixture(PHONE, { motion: true }); // with motion, so the settle takes time
  await page.waitForTimeout(50);
  await page.tap("#open-long");
  await page.waitForTimeout(400);
  const s = await rect(page, "#long");
  await swipe(page, 195, s.top + 10, 30);
  await page.setViewportSize({ width: 1000, height: 300 });
  await page.waitForTimeout(400);
  const after = await rect(page, "#long");
  assert.ok(after.bottom <= 300, `inside the window (${after.bottom})`);
  await page.close();
});

test("destroy on a closed sheet announces nothing and puts the dialog back", async () => {
  const page = await fixture(DESKTOP);
  const r = await page.evaluate(() => {
    const d = document.getElementById("short");
    const ev = [];
    d.addEventListener("sheet:close", () => ev.push("close"));
    sheets.short.destroy();
    const after = { ev: ev.slice(), head: !!d.querySelector(".sheet-head"), title: d.querySelector(":scope > .sheet-title")?.textContent, cls: d.className, log: window.log.slice() };
    const again = SheetCore.create(d, { opener: document.getElementById("open-short") });
    again.open();
    after.named = document.getElementById(d.getAttribute("aria-labelledby"))?.textContent;
    after.heads = d.querySelectorAll(".sheet-head").length;
    return after;
  });
  assert.deepEqual(r.ev, []);
  assert.deepEqual(r.log, []);
  assert.equal(r.head, false);
  assert.equal(r.title, "Short");
  assert.equal(r.cls, "");
  assert.equal(r.named, "Short");
  assert.equal(r.heads, 1);
  await page.close();
});

test("phone: something the page puts in the open dialog (a toast) is pressable and starts no drag", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  await page.evaluate(() => {
    const t = document.createElement("button");
    t.id = "toast";
    t.textContent = "Toast";
    t.setAttribute("popover", "manual");
    // touch-action: none, like a toast with a swipe of its own (portfolio's): the browser does not
    // take the gesture, so only the sheet's own rule keeps it from becoming a drag.
    t.style.cssText = "position:fixed;inset:auto;top:440px;left:20px;margin:0;width:200px;height:40px;touch-action:none";
    t.onclick = () => (window.toasted = true);
    SheetCore.current.el.appendChild(t);
    t.showPopover();
  });
  // Slow: a fast one leaves the browser a fling to stop, and the next tap only stops it. 200px is past
  // a quarter of the sheet, so a drag it started would close the sheet at any speed.
  await swipe(page, 120, 460, 200, { delay: 40 });
  await page.waitForTimeout(300);
  assert.ok(await isOpen(page, "short"), "a swipe on it did not pull the sheet away");
  await page.tap("#toast");
  assert.ok(await page.evaluate(() => window.toasted), "pressable");
  assert.ok(await isOpen(page, "short"), "and pressing it did not close the sheet");
  await page.close();
});

test("phone: ✕ is pressable when the title is visually hidden and the head is shorter than it", async () => {
  const page = await fixture(PHONE, { query: "?close&hidden-title" });
  await page.tap("#open-short");
  const hit = await page.locator("#short .sheet-close").evaluate((b) => {
    const r = b.getBoundingClientRect();
    return b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3));
  });
  assert.ok(hit, "the ✕'s lower edge is the ✕'s, not the body's");
  await page.tap("#short .sheet-close");
  assert.equal(await isOpen(page, "short"), false);
  await page.close();
});

// --- Found by the outside review (Codex) ---

test("with motion: another sheet opened during an exit stands alone, and keeps the page locked", async () => {
  const page = await fixture(PHONE, { motion: true });
  await page.tap("#open-short");
  await page.waitForTimeout(400);
  await page.evaluate(() => sheets.short.close());
  await page.waitForTimeout(50);
  await page.evaluate(() => sheets.long.open());
  const now = await page.evaluate(() => ({
    short: document.getElementById("short").open,
    long: document.getElementById("long").open,
  }));
  assert.deepEqual(now, { short: false, long: true }, "the old one is gone at once");
  await page.waitForTimeout(700);
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("sheet-core-locked")), "still locked");
  await page.close();
});

test("phone with detents and neither height set: the defaults are measured, so it grows under the finger", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => {
    const d = document.getElementById("long");
    d.style.setProperty("--sheet-rest", "initial");
    d.style.setProperty("--sheet-full", "initial");
  });
  await page.tap("#open-long");
  const s = await rect(page, "#long");
  // Mid-drag, not after the lift: a flick at release reaches full height either way, which is
  // how a full height measured as 0 hid.
  const cdp = await page.context().newCDPSession(page);
  const x = 195;
  const y = s.top + 60;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 10 * i }] });
    await page.waitForTimeout(16);
  }
  const mid = await rect(page, "#long");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  // The defaults leave 32px between rest (100dvh - 56px) and full (100dvh - 24px).
  assert.ok(mid.height > s.height + 20, `taller mid-drag (${s.height} → ${mid.height})`);
  await page.close();
});

test("a sheet closed natively and replaced in the same task is still cleaned up", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  await page.evaluate(() => {
    sheets.short.el.close();
    sheets.long.open();
  });
  await page.evaluate(() => sheets.long.close("api", true));
  const r = await page.evaluate(() => ({
    expanded: document.getElementById("open-short").getAttribute("aria-expanded"),
    scrims: [...document.querySelectorAll(".sheet-scrim")].filter((s) => !s.hidden).length,
  }));
  assert.equal(r.expanded, "false", "the first opener is no longer expanded");
  assert.equal(r.scrims, 0, "no scrim left showing");
  await page.evaluate(() => sheets.short.open());
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("sheet-core-locked")), "reopened, it locks the page again");
  await page.close();
});

test("a --sheet-scrim set on the dialog colours its scrim", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => document.getElementById("short").style.setProperty("--sheet-scrim", "rgb(255, 0, 0)"));
  await page.tap("#open-short");
  const bg = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet-scrim")].find((x) => !x.hidden);
    return getComputedStyle(s).backgroundColor;
  });
  assert.equal(bg, "rgb(255, 0, 0)");
  await page.close();
});

test("closed natively and destroyed in the same task, a sheet still unlocks the page", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-short");
  await page.evaluate(() => {
    sheets.short.el.close();
    sheets.short.destroy();
  });
  const r = await page.evaluate(() => ({
    locked: document.documentElement.classList.contains("sheet-core-locked"),
    expanded: document.getElementById("open-short").getAttribute("aria-expanded"),
  }));
  assert.deepEqual(r, { locked: false, expanded: "false" });
  await page.close();
});

test("a theme change while a sheet is open reaches its scrim", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => document.documentElement.style.setProperty("--sheet-scrim", "rgb(0, 0, 255)"));
  await page.tap("#open-short");
  const colour = () =>
    page.evaluate(() => getComputedStyle([...document.querySelectorAll(".sheet-scrim")].find((x) => !x.hidden)).backgroundColor);
  assert.equal(await colour(), "rgb(0, 0, 255)");
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--sheet-scrim", "rgb(0, 128, 0)");
    document.documentElement.dataset.theme = "other"; // what a theme switch does: an attribute on <html>
  });
  await page.waitForTimeout(50);
  assert.equal(await colour(), "rgb(0, 128, 0)", "the new theme, not the one it opened in");
  await page.close();
});

test("desktop: the popover's ✕ is reachable by keyboard and switch, out of sight for a pointer", async () => {
  const page = await fixture(DESKTOP, { query: "?close" });
  await page.click("#open-short");
  const close = page.locator("#short .sheet-close");
  const before = await close.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return { w: r.width, display: getComputedStyle(b).display };
  });
  assert.notEqual(before.display, "none", "in the accessibility tree and the tab order");
  assert.ok(before.w <= 1, "out of sight until focused");
  // The sheet itself has focus on open; the first Tab reaches the ✕, first in the head.
  await page.keyboard.press("Tab");
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains("sheet-close")), "first stop in the popover");
  const w = await close.evaluate((b) => b.getBoundingClientRect().width);
  assert.ok(w > 20, `visible once it has keyboard focus (${w})`);
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(page, "short"), false, "and it closes the popover");
  await page.close();
});

test("a sheet whose close opens another, replaced by a third, leaves only the third open", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    sheets.short.el.addEventListener("sheet:close", function once() {
      sheets.short.el.removeEventListener("sheet:close", once);
      sheets.low.open();
    });
    sheets.short.open();
    sheets.long.open();
  });
  const open = await page.evaluate(() => [...document.querySelectorAll("dialog")].filter((d) => d.open).map((d) => d.id));
  assert.deepEqual(open, ["long"]);
  assert.equal(await page.evaluate(() => SheetCore.current.el.id), "long");
  await page.close();
});

test("phone: the scrim covers positioned page content with a z-index", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => {
    const h = document.querySelector("header");
    h.style.cssText = "position:sticky;top:0;z-index:5;background:#fff";
  });
  await page.tap("#open-short");
  // Hit testing cannot answer (the page behind a modal dialog is inert, scrim and header alike), so
  // the question goes to the pixels: an opaque red scrim, a white header, and what is drawn there.
  await page.evaluate(() => document.getElementById("short").style.setProperty("--sheet-scrim", "rgb(255, 0, 0)"));
  await page.evaluate(() => sheets.short.close("api", true));
  await page.tap("#open-short");
  await page.waitForTimeout(100);
  const png = await page.screenshot({ clip: { x: 200, y: 10, width: 1, height: 1 } });
  const pixel = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, png.toString("base64"));
  assert.ok(pixel[0] > 200 && pixel[1] < 60 && pixel[2] < 60, `the header is under the scrim: rgb(${pixel})`);
  await page.close();
});

test("desktop: a popover whose control scrolls out of the window closes", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    document.querySelector("header").style.cssText = "position:absolute;top:200px;left:0;right:0";
  });
  await page.click("#open-short");
  await page.mouse.wheel(0, 1200);
  await page.waitForFunction(() => !document.getElementById("short").open);
  assert.deepEqual(await log(page), ["short:scrolled"]);
  await page.close();
});

test("returnFocus is honoured when the sheet is closed natively", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    sheets.short.destroy();
    sheets.short = SheetCore.create(document.getElementById("short"), {
      opener: document.getElementById("open-short"),
      returnFocus: () => document.getElementById("open-long"),
    });
  });
  await page.click("#open-short");
  await page.evaluate(() => sheets.short.el.close());
  await page.waitForFunction(() => document.activeElement.id === "open-long");
  await page.close();
});

test("a sheet whose onOpen opens another is the one left open", async () => {
  const page = await fixture(DESKTOP);
  await page.evaluate(() => {
    sheets.short.destroy();
    sheets.short = SheetCore.create(document.getElementById("short"), {
      opener: document.getElementById("open-short"),
      onOpen: () => sheets.low.open(),
    });
    sheets.short.open();
  });
  const open = await page.evaluate(() => [...document.querySelectorAll("dialog")].filter((d) => d.open).map((d) => d.id));
  assert.deepEqual(open, ["short"]);
  assert.equal(await page.evaluate(() => SheetCore.current.el.id), "short");
  await page.close();
});

test("phone: a header drag that springs back keeps where the content was scrolled", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-menu");
  const body = page.locator("#menu-body");
  await body.evaluate((b) => (b.scrollTop = 200));
  const head = await page.locator("#menu .sheet-head").boundingBox();
  const x = head.x + head.width / 2;
  const y = head.y + 8;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(x, y + i * 8);
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.ok(await isOpen(page, "menu"), "a short drag springs back");
  assert.equal(await body.evaluate((b) => b.scrollTop), 200);
  await page.close();
});

test("phone with detents: brought down from full height by its head, the content starts again from its top", async () => {
  const page = await fixture(PHONE);
  await page.tap("#open-long");
  let s = await rect(page, "#long");
  await swipe(page, 195, s.top + 120, -250);
  await page.waitForTimeout(400);
  assert.match(await page.getAttribute("#long", "class"), /is-expanded/);
  await page.locator("#long-body").evaluate((b) => (b.scrollTop = 300));
  const head = await page.locator("#long .sheet-head").boundingBox();
  const x = head.x + head.width / 2;
  const y = head.y + 8;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x, y + i * 20);
  await page.waitForTimeout(120); // a pause: not a flick
  await page.mouse.up();
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => ({
    open: document.getElementById("long").open,
    expanded: document.getElementById("long").classList.contains("is-expanded"),
    top: document.getElementById("long-body").scrollTop,
  }));
  assert.deepEqual(r, { open: true, expanded: false, top: 0 });
  await page.close();
});
