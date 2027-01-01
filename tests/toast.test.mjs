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
// The words arrive two frames after a toast comes out where it was not showing.
const said = (page, text) => page.waitForFunction((t) => toast.el.querySelector(".toast-body")?.textContent === t, text);
// What the accessibility tree says about the slot, right now.
async function ax(page) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".toast-core" });
  const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
  await cdp.detach();
  const n = nodes[0];
  return { ignored: n.ignored, role: n.role?.value, reasons: (n.ignoredReasons || []).map((r) => r.name) };
}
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
  await said(page, "Said");
  const s = await state(page);
  assert.deepEqual(s, { hidden: false, text: "Said", parent: "body", popover: true });
  await page.close();
});

test("the words go into a region the accessibility tree already has: shown empty first, written once rendered", async () => {
  const page = await open();
  const first = await page.evaluate(() => {
    toast.show("One");
    return toast.el.querySelector(".toast-body")?.textContent ?? "";
  });
  assert.equal(first, "", "nothing written in the task that reveals it");
  const a = await ax(page);
  assert.deepEqual([a.ignored, a.role], [false, "status"], `a live region before the words: ${JSON.stringify(a)}`);
  await said(page, "One");
  // Showing already, where it stands: a new message is written at once, into the same region.
  const next = await page.evaluate(() => {
    toast.show("Two");
    return toast.el.querySelector(".toast-body").textContent;
  });
  assert.equal(next, "Two");
  await page.close();
});

test("it goes after its time; a new message replaces the old and its timer, and the old timer cannot take it", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("First", { duration: 300 }));
  await said(page, "First");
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
  await said(page, "Removed");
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
  await page.waitForSelector(".toast-core .toast-body b");
  assert.equal(await page.locator(".toast-core .toast-body b").textContent(), "Mode");
  assert.match(await page.evaluate(() => toast.el.className), /\berr\b/);
  await page.evaluate(() => toast.show("Plain"));
  await said(page, "Plain");
  assert.doesNotMatch(await page.evaluate(() => toast.el.className), /\berr\b/, "the class went with its message");
  await page.close();
});

test("phone: shown from inside an open sheet, it lives in the sheet – on top, pressable – and goes back to <body> when it closes", async () => {
  const page = await open();
  await page.click("#open-menu");
  await page.click("#say-inside");
  await said(page, "Copied");
  let s = await state(page);
  assert.equal(s.parent, "menu", "inside the modal dialog, or the page's inertness takes it");
  assert.ok(await onTop(page), "drawn above the sheet");
  await page.locator(".toast-core .toast-action").tap();
  assert.deepEqual(await page.evaluate(() => log), ["undo"], "and pressable");
  await page.evaluate(() => toast.show("Still here", { duration: 5000 }));
  await said(page, "Still here");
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
  await said(page, "One");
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
  await said(page, "Said");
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
  await said(page, "Said");
  const b = await page.locator(".toast-core").boundingBox();
  await trace(page, line(b.x + b.width / 2, b.y + b.height / 2, 0, -60));
  assert.equal((await state(page)).hidden, true);
  await page.close();
});

test("phone: a swipe that starts on the action is a press, not a swipe away", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("Removed", { duration: 10000, action: { label: "Undo" } }));
  await said(page, "Removed");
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
  await page.waitForTimeout(500); // past the leave's end
  const s = await state(page);
  assert.deepEqual([s.hidden, s.text, s.popover], [false, "Two", true]);
  assert.equal(await page.evaluate(() => toast.el.classList.contains("is-leaving")), false);
  await page.close();
});

test("with motion but no leave transition in the stylesheet, it goes at once", async () => {
  const page = await open(PHONE, { motion: true });
  await page.evaluate(() => toast.show("One", { duration: 50 }));
  await said(page, "One");
  await page.waitForTimeout(120);
  assert.equal((await state(page)).hidden, true);
  await page.close();
});

test("without the Popover API it lives inside the open modal dialog too – on <body> it would be inert behind it – and still shows and hides", async () => {
  for (const device of [PHONE, DESKTOP]) {
    const page = await open(device, { init: () => delete HTMLElement.prototype.showPopover });
    assert.equal(await page.evaluate(() => toast.el.hasAttribute("popover")), false);
    await page.evaluate(() => toast.show("Before", { duration: 10000 }));
    await said(page, "Before");
    assert.equal((await state(page)).parent, "body");
    await page.click("#open-menu");
    await page.waitForFunction(() => toast.el.parentElement.id === "menu");
    await page.evaluate(() => toast.show("Said", { duration: 300 }));
    await said(page, "Said");
    const r = await page.evaluate(() => {
      const b = toast.el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { parent: toast.el.parentElement.id, reached: toast.el.contains(hit), inView: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth };
    });
    assert.deepEqual(r, { parent: "menu", reached: true, inView: true }, "seen and pressed inside the dialog");
    assert.equal((await ax(page)).ignored, false, "and a screen reader has it");
    await page.waitForFunction(() => toast.el.hidden, null, { timeout: 2000 });
    await page.evaluate(() => document.getElementById("menu").close());
    await page.waitForFunction(() => toast.el.parentElement === document.body);
    await page.close();
  }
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

test("with motion: shown while a sheet is on its way out, it goes into that sheet – still the one that is not inert – and is read out", async () => {
  const page = await open(PHONE, { motion: true });
  await page.click("#open-menu");
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    sheets.menu.close();
    toast.show("Saved", { duration: 10000 });
  });
  const during = await page.evaluate(() => ({
    closing: document.getElementById("menu").classList.contains("is-closing"),
    parent: toast.el.parentElement.id,
  }));
  assert.deepEqual(during, { closing: true, parent: "menu" });
  await said(page, "Saved");
  const a = await ax(page);
  assert.equal(a.ignored, false, `not inert: ${JSON.stringify(a)}`);
  await page.waitForFunction(() => toast.el.parentElement === document.body, null, { timeout: 3000 });
  assert.equal((await state(page)).hidden, false, "and still there once the sheet has gone");
  await page.close();
});

test("two modal dialogs: it goes into the one opened last, not the last in the document", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => {
    document.getElementById("late").showModal();
    document.getElementById("early").showModal();
    toast.show("Removed", { duration: 10000, action: { label: "Undo", run: () => log.push("undo") } });
  });
  await said(page, "Removed");
  assert.equal((await state(page)).parent, "early");
  await page.click(".toast-core .toast-action");
  assert.deepEqual(await page.evaluate(() => log), ["undo"], "pressable");
  await page.close();
});

test("a dialog taken out of the page with the toast in it does not take the toast along", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => {
    document.getElementById("late").showModal();
    toast.show("Said", { duration: 10000 });
  });
  await said(page, "Said");
  await page.evaluate(() => document.getElementById("late").remove());
  await page.waitForFunction(() => toast.el.isConnected && toast.el.parentElement === document.body);
  const s = await state(page);
  assert.deepEqual([s.hidden, s.popover], [false, true]);
  await page.close();
});

test("focus on the action stays on an action when a new message comes, and otherwise goes to the dialog it lives in", async () => {
  const page = await open(DESKTOP);
  await page.click("#open-menu");
  await page.evaluate(() => toast.show("Removed", { duration: 10000, action: { label: "Undo" } }));
  await said(page, "Removed");
  await page.focus(".toast-core .toast-action");
  await page.evaluate(() => toast.show("Removed two", { duration: 10000, action: { label: "Undo (2)" } }));
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Undo (2)");
  await page.evaluate(() => toast.show("Plain", { duration: 10000 }));
  assert.equal(await page.evaluate(() => document.activeElement.id), "menu", "not out to the inert page");
  await page.close();
});

test("a new message under the pointer is held too", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => toast.show("One", { duration: 10000 }));
  await said(page, "One");
  await page.hover(".toast-core");
  await page.evaluate(() => toast.show("Two", { duration: 200 }));
  await page.waitForTimeout(500);
  assert.equal((await state(page)).hidden, false);
  await page.close();
});

test("a one-off class that is also a permanent one stays", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("One", { className: "demo" }));
  await said(page, "One");
  await page.evaluate(() => toast.show("Two"));
  assert.match(await page.evaluate(() => toast.el.className), /\bdemo\b/);
  await page.close();
});

test("only a web link is a link: another scheme gives no action at all", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("Saved", { duration: 10000, action: { label: "Open", href: "javascript:alert(1)" } }));
  await said(page, "Saved");
  assert.equal(await page.locator(".toast-core .toast-action").count(), 0);
  await page.evaluate(() => toast.show("Saved", { duration: 10000, action: { label: "Open", href: "/feed" } }));
  assert.match(await page.locator(".toast-core .toast-action").getAttribute("href"), /^http:\/\/localhost:\d+\/feed$/);
  await page.close();
});

test("the project's own rules win whatever order the stylesheets load in", async () => {
  const page = await open();
  await page.evaluate(() => toast.show("One"));
  await said(page, "One");
  // .demo { margin: 7px } is in a <style> before toast-core.css
  assert.equal(await page.evaluate(() => getComputedStyle(toast.el).marginTop), "7px");
  await page.close();
});

test("with motion: an animation on something inside it does not end its leave early", async () => {
  const page = await open(PHONE, { motion: true, query: "?slow" });
  await page.evaluate(() => toast.show("One", { duration: 50 }));
  await said(page, "One");
  await page.waitForFunction(() => toast.el.classList.contains("is-leaving"));
  await page.waitForTimeout(300); // the inner colour change is long over; the 1s fade is not
  assert.equal((await state(page)).hidden, false);
  await page.waitForFunction(() => toast.el.hidden, null, { timeout: 3000 });
  await page.close();
});

test("destroy puts a slot of the project's own back as it was found", async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const mine = document.createElement("div");
    mine.id = "mine";
    mine.className = "mine";
    document.querySelector("header").appendChild(mine);
    const t = ToastCore.create({ el: mine, className: "x" });
    document.getElementById("late").showModal();
    t.show("hi", { duration: 10000 });
    await new Promise((r) => setTimeout(r, 100));
    const inDialog = mine.parentElement.id;
    t.destroy();
    return {
      inDialog,
      parent: mine.parentElement.tagName,
      cls: mine.className,
      role: mine.getAttribute("role"),
      popover: mine.getAttribute("popover"),
      text: mine.textContent,
    };
  });
  assert.deepEqual(r, { inDialog: "late", parent: "HEADER", cls: "mine", role: null, popover: null, text: "" });
  await page.close();
});

test("a focused action replaced by a message without one lets that message go on time", async () => {
  const page = await open(DESKTOP);
  // No returnFocus and no dialog: focus has nowhere to go. Chromium fires focusout when a focused
  // element is removed; not every browser does, so the test takes it away before the toast sees it.
  await page.evaluate(() => {
    addEventListener("focusout", (e) => e.target.classList?.contains("toast-action") && e.stopImmediatePropagation(), true);
    toast.destroy();
    window.toast = ToastCore.create({ className: "demo" });
    toast.show("Removed", { duration: 10000, action: { label: "Undo" } });
  });
  await said(page, "Removed");
  await page.focus(".toast-core .toast-action");
  await page.evaluate(() => toast.show("Plain", { duration: 300 }));
  await page.waitForFunction(() => toast.el.hidden, null, { timeout: 2000 });
  await page.close();
});

test("with motion: a leave of two transitions ends with the longer one, not the first to finish", async () => {
  const page = await open(PHONE, { motion: true, query: "?two" });
  await page.evaluate(() => toast.show("One", { duration: 50 }));
  await said(page, "One");
  await page.waitForFunction(() => toast.el.classList.contains("is-leaving"));
  await page.waitForTimeout(450); // opacity (0.2s) is done; translate (0.8s) is not
  assert.equal((await state(page)).hidden, false);
  await page.waitForFunction(() => toast.el.hidden, null, { timeout: 3000 });
  await page.close();
});

for (const [name, init] of [
  ["in the top layer", undefined],
  ["without the Popover API", () => delete HTMLElement.prototype.showPopover],
]) {
  test(`hidden means hidden, ${name}, whatever display the project gives its toast`, async () => {
    const page = await open(PHONE, { init });
    await page.evaluate(() => toast.show("One", { duration: 100 }));
    await said(page, "One");
    await page.waitForFunction(() => toast.el.hidden, null, { timeout: 2000 });
    const r = await page.evaluate(() => ({ display: getComputedStyle(toast.el).display, box: toast.el.getBoundingClientRect().height }));
    assert.deepEqual(r, { display: "none", box: 0 });
    await page.close();
  });
}

test("two messages in one task: the second waits for the region too, rather than arriving before it is drawn", async () => {
  const page = await open();
  const first = await page.evaluate(() => {
    toast.show("One");
    toast.show("Two");
    return toast.el.querySelector(".toast-body")?.textContent ?? "";
  });
  assert.equal(first, "", "nothing written in the task that reveals it");
  const a = await ax(page);
  assert.equal(a.ignored, false);
  await said(page, "Two");
  await page.close();
});

test("moved into a dialog that just opened, the next message waits for the region to be drawn there", async () => {
  const page = await open(DESKTOP);
  await page.evaluate(() => toast.show("One", { duration: 10000 }));
  await said(page, "One");
  const text = await page.evaluate(
    () =>
      new Promise((r) => {
        document.getElementById("late").showModal();
        // After the observer has moved it (its callback was queued first), before any frame.
        queueMicrotask(() => {
          toast.show("Two", { duration: 10000 });
          r({ parent: toast.el.parentElement.id, text: toast.el.querySelector(".toast-body").textContent });
        });
      })
  );
  assert.deepEqual(text, { parent: "late", text: "" });
  await said(page, "Two");
  await page.close();
});

test("show() returns a promise: true once the words and the action are in, false if superseded or hidden first", async () => {
  const page = await open(DESKTOP);
  const r = await page.evaluate(async () => {
    // A promise that never settles is a failure too, not a test that hangs.
    const within = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r("never"), 2000))]);
    const first = within(toast.show("One", { duration: 10000 }));
    const written = await within(toast.show("Two", { duration: 10000, action: { label: "Undo" } }));
    const hadAction = !!toast.el.querySelector(".toast-action");
    const sync = await within(toast.show("Three", { duration: 10000 })); // showing already: written at once
    toast.hide();
    const hiddenFirst = within(toast.show("Four"));
    toast.hide();
    return { first: await first, written, hadAction, sync, hiddenFirst: await hiddenFirst };
  });
  assert.deepEqual(r, { first: false, written: true, hadAction: true, sync: true, hiddenFirst: false });
  await page.close();
});

test("with motion: hidden while it waits for its words, its promise says false and no words go into the leaving toast", async () => {
  const page = await open(PHONE, { motion: true, query: "?motion" });
  await page.evaluate(() => toast.show("One", { duration: 10000 }).then(() => toast.hide())); // a toast to leave
  const r = await page.evaluate(async () => {
    const within = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r("never"), 2000))]);
    await new Promise((r) => setTimeout(r, 600)); // gone
    const p = toast.show("Two", { duration: 10000, action: { label: "Undo" } });
    toast.hide();
    const v = await within(p);
    return { v, text: toast.el.querySelector(".toast-body")?.textContent ?? "", action: !!toast.el.querySelector(".toast-action") };
  });
  assert.deepEqual(r, { v: false, text: "", action: false });
  await page.close();
});

test("destroyed while it waits for its words, its promise says false", async () => {
  const page = await open();
  const v = await page.evaluate(async () => {
    const t = ToastCore.create();
    const p = t.show("One");
    t.destroy();
    return Promise.race([p, new Promise((r) => setTimeout(() => r("never"), 2000))]);
  });
  assert.equal(v, false);
  await page.close();
});

test("where :modal is not understood either (Safari 15.4), a show with a dialog open does not throw, and lives in the dialog", async () => {
  const page = await open(PHONE, {
    init: () => {
      delete HTMLElement.prototype.showPopover;
      const matches = Element.prototype.matches;
      Element.prototype.matches = function (s) {
        if (/:modal/.test(s)) throw new DOMException("':modal' is not a valid selector", "SyntaxError");
        return matches.call(this, s);
      };
    },
  });
  await page.click("#open-menu");
  const r = await page.evaluate(async () => {
    try {
      toast.show("Said", { duration: 10000 });
    } catch (e) {
      return { threw: e.message };
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { parent: toast.el.parentElement.id };
  });
  assert.deepEqual(r, { parent: "menu" });
  await said(page, "Said");
  // A <details> opened outside it carries the same attribute: it is no dialog to live in.
  await page.evaluate(() => {
    const d = document.body.appendChild(document.createElement("details"));
    d.innerHTML = "<summary>More</summary>More.";
    d.open = true;
  });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
  await page.evaluate(() => toast.show("Again", { duration: 10000 }));
  await said(page, "Again");
  assert.equal(await page.evaluate(() => toast.el.parentElement.id), "menu");
  await page.close();
});

test("moved while on screen it carries .is-moved, in and out of the sheet, until it is hidden – and a toast shown where it already lives does not", async () => {
  const page = await open(DESKTOP);
  const cls = () => page.evaluate(() => ({ parent: toast.el.parentElement.id || toast.el.parentElement.localName, moved: toast.el.classList.contains("is-moved") }));
  await page.evaluate(() => toast.show("On screen", { duration: 10000 }));
  await said(page, "On screen");
  assert.deepEqual(await cls(), { parent: "body", moved: false });
  await page.click("#open-menu");
  await page.waitForFunction(() => toast.el.parentElement.id === "menu");
  assert.deepEqual(await cls(), { parent: "menu", moved: true }, "into the sheet that opened over it");
  await page.evaluate(() => document.getElementById("menu").close());
  await page.waitForFunction(() => toast.el.parentElement === document.body);
  assert.deepEqual(await cls(), { parent: "body", moved: true }, "and out again as it closes");
  await page.evaluate(() => toast.hide(true));
  assert.deepEqual(await cls(), { parent: "body", moved: false }, "gone once hidden");
  await page.click("#open-menu");
  await page.evaluate(() => toast.show("In the sheet", { duration: 10000 }));
  await said(page, "In the sheet");
  assert.deepEqual(await cls(), { parent: "menu", moved: false }, "a hidden toast moved before it shows has not been seen");
  await page.close();
});
