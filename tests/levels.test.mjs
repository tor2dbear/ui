// Levels: a step into a sheet of its own (Margin: Settings → Statistics), with a way back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, fixture, PHONE, DESKTOP } from "./browser.mjs";

useBrowser();

const state = (page) =>
  page.evaluate(() => {
    const m = document.getElementById("menu");
    const d = document.getElementById("deeper");
    const back = d.querySelector(".sheet-back");
    return {
      menu: m.open,
      deeper: d.open,
      back: back.hidden ? null : back.getAttribute("aria-label"),
      expanded: document.getElementById("open-menu").getAttribute("aria-expanded"),
      level: sheets.deeper.level,
      current: SheetCore.current === sheets.deeper ? "deeper" : SheetCore.current === sheets.menu ? "menu" : null,
      log: log.slice(),
    };
  });

// A finger along a path of points, through the browser's own touch input.
async function trace(page, points, { delay = 16, pause = 0, cancel = false } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [points[0]] });
  for (const p of points.slice(1)) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [p] });
    if (delay) await page.waitForTimeout(delay);
  }
  if (pause) await page.waitForTimeout(pause);
  await cdp.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
  await cdp.detach();
}
const across = (x, y, dx, steps = 12) => Array.from({ length: steps + 1 }, (_, i) => ({ x: x + (dx * i) / steps, y }));

async function down(page) {
  await page.click("#open-menu");
  // Everything the control and focus go through on the way, not only where they end up.
  await page.evaluate(() => {
    const b = document.getElementById("open-menu");
    window.trail = [];
    // Every value it held, not where it ended: two changes in one task come as one callback.
    new MutationObserver((records) => records.forEach((r) => trail.push("expanded:" + r.oldValue))).observe(b, {
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["aria-expanded"],
    });
  });
  await page.locator("#menu-body").evaluate((b) => (b.scrollTop = 0));
  await page.click("#go-deeper");
  await page.waitForFunction(() => document.getElementById("deeper").open);
}

test("phone: a level down has a way back named after the level above; the control stays expanded throughout", async () => {
  const page = await fixture(PHONE);
  await down(page);
  const s = await state(page);
  assert.equal(s.menu, false);
  assert.equal(s.deeper, true);
  assert.equal(s.back, "Back to Menu");
  assert.equal(s.expanded, "true", "a step in is not a way out");
  assert.equal(s.level, "down");
  assert.equal(s.current, "deeper");
  // and the level above, closing for the step, does not ask where focus should go back to
  assert.deepEqual(s.log, ["menu:level", "deeper:open:down:true"], "onOpen already sees the level and its way back");
  assert.ok(await page.evaluate(() => document.activeElement === document.getElementById("deeper")), "focus on the level, not the control");
  await page.click("#deeper .sheet-back");
  const b = await state(page);
  assert.ok(
    (await page.evaluate(() => trail)).every((t) => t === "expanded:true"),
    "neither step collapses the control on the way: " + (await page.evaluate(() => trail)),
  );
  assert.equal(b.menu, true);
  assert.equal(b.deeper, false);
  assert.equal(b.expanded, "true");
  assert.equal(await page.locator("#menu .sheet-back").evaluate((x) => x.hidden), true, "the top level has no way back");
  await page.close();
});

test("phone: back returns to where the level above was scrolled, and the sheet keeps its height both ways", async () => {
  const page = await fixture(PHONE);
  await page.click("#open-menu");
  const menuH = await page.locator("#menu").evaluate((d) => d.offsetHeight);
  // Scrolled, with the way down still in reach.
  await page.locator("#menu-body").evaluate((b) => {
    b.prepend(document.getElementById("go-deeper"));
    b.scrollTop = 0;
  });
  await page.locator("#menu-body").evaluate((b) => {
    const go = document.getElementById("go-deeper");
    b.appendChild(go); // at the end, so reaching it means scrolling
    go.scrollIntoView();
  });
  const top = await page.locator("#menu-body").evaluate((b) => b.scrollTop);
  assert.ok(top > 100);
  await page.click("#go-deeper");
  const deeperH = await page.locator("#deeper").evaluate((d) => d.offsetHeight);
  assert.ok(Math.abs(deeperH - menuH) <= 1, `a shorter level is not lower: ${deeperH} vs ${menuH}`);
  await page.click("#deeper .sheet-back");
  assert.equal(await page.locator("#menu-body").evaluate((b) => b.scrollTop), top);
  await page.close();
});

test("closed from a level, the whole sheet is gone: the control collapses and takes focus back", async () => {
  const page = await fixture(PHONE);
  await down(page);
  await page.click("#deeper .sheet-close");
  const s = await state(page);
  assert.equal(s.deeper, false);
  assert.equal(s.menu, false);
  assert.equal(s.expanded, "false");
  assert.ok(await page.evaluate(() => document.activeElement === document.getElementById("open-menu")));
  assert.equal(await page.evaluate(() => document.querySelectorAll(".sheet-scrim:not([hidden])").length), 0);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("sheet-core-locked")), false);
  await page.close();
});

test("opened again of its own, a former level is a top level: no way back, its own height", async () => {
  const page = await fixture(PHONE);
  await down(page);
  await page.keyboard.press("Escape");
  await page.evaluate(() => sheets.deeper.open());
  const r = await page.locator("#deeper").evaluate((d) => ({
    back: d.querySelector(".sheet-back").hidden,
    held: d.style.getPropertyValue("--sheet-held"),
    level: d.getAttribute("data-level"),
  }));
  assert.deepEqual(r, { back: true, held: "", level: null });
  assert.equal(await page.evaluate(() => sheets.deeper.level), "top");
  await page.close();
});

test("desktop: a level down hangs under the same control, not in the middle of the window", async () => {
  const page = await fixture(DESKTOP);
  await page.click("#open-menu");
  const menu = await page.locator("#menu").evaluate((d) => d.getBoundingClientRect().toJSON());
  await page.click("#go-deeper");
  const deeper = await page.locator("#deeper").evaluate((d) => d.getBoundingClientRect().toJSON());
  assert.equal(Math.round(deeper.top), Math.round(menu.top));
  assert.equal(Math.round(deeper.right), Math.round(menu.right));
  // and the way back is there on a desktop too
  await page.click("#deeper .sheet-back");
  assert.equal((await state(page)).menu, true);
  await page.close();
});

test("phone: swiped right one level down, it goes back; a short swipe springs back; the top level has nowhere to go", async () => {
  const page = await fixture(PHONE);
  await down(page);
  const box = await page.locator("#deeper .sheet-body .row:nth-child(2)").boundingBox();
  const y = box.y + box.height / 2;
  // Short and slow: springs back, the content is where it was.
  await trace(page, across(40, y, 50), { delay: 30, pause: 120 });
  await page.waitForTimeout(250);
  assert.equal((await state(page)).deeper, true);
  assert.equal(await page.locator("#deeper .sheet-body").evaluate((b) => b.style.translate), "");
  // Far: back to the level above.
  await trace(page, across(40, y, 260));
  await page.waitForFunction(() => document.getElementById("menu").open);
  const s = await state(page);
  assert.equal(s.deeper, false);
  assert.equal(await page.locator("#menu .sheet-body").evaluate((b) => b.style.translate), "");
  // At the top level a swipe right is nobody's: the sheet stays.
  const mb = await page.locator("#menu .sheet-body .row:nth-child(3)").boundingBox();
  await trace(page, across(40, mb.y + 10, 260));
  await page.waitForTimeout(250);
  assert.equal((await state(page)).menu, true);
  await page.close();
});

test("phone: a row that scrolls sideways keeps a sideways swipe", async () => {
  const page = await fixture(PHONE);
  await down(page);
  const box = await page.locator("#wide").boundingBox();
  await trace(page, across(300, box.y + box.height / 2, -200));
  await page.waitForTimeout(100);
  const sl = await page.locator("#wide").evaluate((w) => w.scrollLeft);
  assert.ok(sl > 0, "the row scrolled");
  await trace(page, across(40, box.y + box.height / 2, 260));
  await page.waitForTimeout(250);
  assert.equal((await state(page)).deeper, true, "a swipe that starts on the scrolling row is the row's");
  await page.close();
});

test("phone: a second finger during a swipe back cancels it: the content springs back and nothing throws", async () => {
  const page = await fixture(PHONE);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await down(page);
  const box = await page.locator("#deeper .sheet-body .row:nth-child(2)").boundingBox();
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 40, y, id: 1 }] });
  for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 40 + i * 20, y, id: 1 }] });
  assert.notEqual(await page.locator("#deeper .sheet-body").evaluate((b) => b.style.translate), "", "the content followed the finger");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 160, y, id: 1 }, { x: 200, y: y + 60, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 300, y, id: 1 }, { x: 320, y: y + 60, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(300);
  assert.equal((await state(page)).deeper, true);
  assert.equal(await page.locator("#deeper .sheet-body").evaluate((b) => b.style.translate), "");
  assert.deepEqual(errors, []);
  await page.close();
});

test("phone: a level held at its parent's height, turned on its side, keeps its ✕ on the screen", async () => {
  const page = await fixture(PHONE, { query: "?phone=(max-width:%20900px)" });
  await page.click("#open-menu");
  await page.click("#go-deeper");
  await page.setViewportSize({ width: 664, height: 390 });
  await page.waitForTimeout(100);
  const r = await page.locator("#deeper .sheet-close").evaluate((b) => b.getBoundingClientRect().toJSON());
  assert.ok(r.top >= 0, `✕ at ${r.top}`);
  await page.close();
});

test("with motion, a step between levels does not rise again; what it holds comes in from the side", async () => {
  const page = await fixture(PHONE, { motion: true });
  await page.click("#open-menu");
  await page.waitForTimeout(400);
  await page.click("#go-deeper");
  const r = await page.evaluate(() => {
    const d = document.getElementById("deeper");
    const props = (el) => el.getAnimations().map((a) => a.transitionProperty);
    return { dialog: props(d), body: props(d.querySelector(".sheet-body")), level: d.getAttribute("data-level") };
  });
  assert.equal(r.level, "down");
  assert.ok(!r.dialog.includes("translate"), `the sheet does not rise again: ${r.dialog}`);
  assert.ok(r.body.includes("translate"), `the content comes in: ${r.body}`);
  await page.waitForTimeout(400);
  await page.click("#deeper .sheet-back");
  const b = await page.evaluate(() => {
    const m = document.getElementById("menu");
    return { level: m.getAttribute("data-level"), dialog: m.getAnimations().map((a) => a.transitionProperty) };
  });
  assert.equal(b.level, "back");
  assert.ok(!b.dialog.includes("translate"));
  await page.close();
});

test("with motion, desktop: a step between levels does not fade or drop in again", async () => {
  const page = await fixture(DESKTOP, { motion: true });
  await page.click("#open-menu");
  await page.waitForTimeout(300);
  await page.click("#go-deeper");
  const props = await page.evaluate(() => document.getElementById("deeper").getAnimations().map((a) => a.transitionProperty));
  assert.ok(!props.includes("translate") && !props.includes("opacity"), `the popover stays put: ${props}`);
  await page.close();
});

test("openFrom a sheet that is not open is an ordinary opening", async () => {
  const page = await fixture(PHONE);
  await page.evaluate(() => sheets.deeper.openFrom(sheets.menu));
  const s = await state(page);
  assert.equal(s.deeper, true);
  assert.equal(s.back, null);
  assert.deepEqual(s.log, ["deeper:open:top:false"]);
  await page.close();
});

test("closed, a level is not a level any more: it says top, and keeps nothing of the one above", async () => {
  const page = await fixture(PHONE);
  for (const how of ["escape", "back"]) {
    await down(page);
    if (how === "escape") await page.keyboard.press("Escape");
    else await page.click("#deeper .sheet-back");
    const r = await page.locator("#deeper").evaluate((d) => ({
      level: sheets.deeper.level,
      attr: d.getAttribute("data-level"),
      held: d.style.getPropertyValue("--sheet-held"),
      back: d.querySelector(".sheet-back").hidden,
    }));
    assert.deepEqual(r, { level: "top", attr: null, held: "", back: true }, how);
    await page.evaluate(() => SheetCore.closeAll());
  }
  await page.close();
});

test("the level above destroyed, the way back is a way out: nothing broken comes back, the page is not left locked", async () => {
  const page = await fixture(PHONE);
  await down(page);
  await page.evaluate(() => sheets.menu.destroy());
  await page.click("#deeper .sheet-back");
  const r = await page.evaluate(() => ({
    menu: document.getElementById("menu").open,
    deeper: document.getElementById("deeper").open,
    locked: document.documentElement.classList.contains("sheet-core-locked"),
    current: SheetCore.current,
    expanded: document.getElementById("open-menu").getAttribute("aria-expanded"),
  }));
  assert.deepEqual(r, { menu: false, deeper: false, locked: false, current: null, expanded: "false" });
  await page.close();
});

test("with motion: back pressed while the level is closing does not turn the close into a step back", async () => {
  const page = await fixture(PHONE, { motion: true });
  await page.click("#open-menu");
  await page.waitForTimeout(350);
  await page.click("#go-deeper");
  await page.waitForTimeout(350);
  await page.keyboard.press("Escape");
  await page.evaluate(() => sheets.deeper.back());
  await page.waitForTimeout(600);
  const s = await state(page);
  assert.equal(s.menu, false, "the level above does not come back");
  assert.equal(s.expanded, "false");
  assert.ok(s.log.includes("deeper:escape"), s.log.join());
  await page.close();
});

test("with motion: a level's scrim does not fade in again, but fades out with the level", async () => {
  const page = await fixture(PHONE, { motion: true });
  await page.click("#open-menu");
  await page.waitForTimeout(400);
  await page.click("#go-deeper");
  await page.waitForTimeout(50);
  const scrim = () =>
    page.evaluate(() => {
      const s = [...document.querySelectorAll(".sheet-scrim")].find((x) => !x.hidden);
      return s && { opacity: getComputedStyle(s).opacity, running: s.getAnimations().map((a) => a.transitionProperty) };
    });
  const opened = await scrim();
  assert.equal(opened.opacity, "1", "the dim is there at once");
  assert.deepEqual(opened.running, [], "and does not fade in again");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(30);
  assert.deepEqual((await scrim()).running, ["opacity"], "closing, it fades with the sheet");
  await page.close();
});

test("phone: turned across the breakpoint during a swipe back, nothing throws and the content is put back", async () => {
  const page = await fixture(PHONE);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await down(page);
  const box = await page.locator("#deeper .sheet-body .row:nth-child(2)").boundingBox();
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 40, y }] });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 40 + i * 20, y }] });
  await page.setViewportSize({ width: 900, height: 664 });
  await page.waitForTimeout(100);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 180, y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(300);
  assert.deepEqual(errors, []);
  assert.equal(await page.locator("#deeper .sheet-body").evaluate((b) => b.style.translate + b.style.opacity), "");
  await page.close();
});
