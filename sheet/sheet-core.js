/*
 * sheet-core — one surface, two presentations: an anchored popover on a wide screen, a bottom
 * sheet on a phone. The core owns the shell (a modal <dialog>), its life cycle, its physics and
 * its placement. The project owns what is in it, how it looks and what its opening means to the
 * rest of the page.
 *
 * A classic script on purpose: it sets window.SheetCore, so it loads in a Hugo concat, from
 * file:// and as a module side effect (sheet-core.mjs) alike.
 *
 * Where a rule below has a reason, the reason is what a real device did. See README.md for the
 * record of where each came from.
 */
(function (root) {
  "use strict";

  var DRAG_ENGAGE = 6; // px of travel before a press becomes a drag
  var CLOSE_FALLBACK = 450; // ms: an exit whose transitionend never comes still ends
  var EDGE = 8; // px: a popover keeps this far from the window's edge
  var GAP = 8; // px: between a popover and the control it hangs from

  var open = null; // the one handle that is open: there is never a second
  var uid = 0;
  // Per handle, what another handle needs for a step between levels: where it hangs from now, and
  // a way to open it one level down or back up.
  var levels = new WeakMap();

  function reducedMotion() {
    return root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /**
   * A drag's speed in px/ms, smoothed so one jerky frame doesn't decide. A finger that paused
   * more than 80ms before it lifted throws nothing.
   */
  function dragSpeed() {
    var last = { v: 0, t: 0 };
    var speed = 0;
    return {
      start: function (v, t) {
        last = { v: v, t: t };
        speed = 0;
      },
      move: function (v, t) {
        var dt = t - last.t;
        if (dt > 0) speed = 0.6 * ((v - last.v) / dt) + 0.4 * speed;
        last = { v: v, t: t };
      },
      end: function (t) {
        return t - last.t > 80 ? 0 : speed;
      },
    };
  }

  /**
   * Released far enough — past `far`, or a little way at speed — to finish the gesture. A finger
   * moving back the way it came at the lift has changed its mind, however far it got.
   */
  function flung(d, far, speed) {
    return speed > -0.3 && (d > far || (d > 24 && speed > 0.6));
  }

  /**
   * Where a released drag settles, from the sheet's height as the finger left it.
   * `down` is how far below rest it was pulled (0 when above), `speed` px/ms (positive = down).
   * → "dismiss" | "expand" | "rest". Pure, so it is tested without a page.
   */
  function settle(m) {
    // Pulled below rest, it either goes or comes back to rest: a flick up from down there is a
    // change of mind, not a request for full height.
    if (m.down > 0) return flung(m.down, Math.min(120, m.rest * 0.25), m.speed) ? "dismiss" : "rest";
    if (!m.canExpand) return "rest";
    if (m.speed < -0.6) return "expand"; // flicked up
    if (m.speed > 0.6) return "rest"; // flicked down from full
    return m.height >= (m.rest + m.full) / 2 ? "expand" : "rest";
  }

  // A control under the finger keeps its own gesture.
  function keepsGesture(target) {
    return !!(target.closest && target.closest("input, select, textarea, [contenteditable], [data-sheet-keep]"));
  }

  function resolvePx(dialog, prop) {
    // A length from the stylesheet, resolved where it applies: dvh, rem and calc() included. The
    // stylesheet is the only place the number lives.
    var probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;width:0;height:var(" + prop + ")";
    dialog.appendChild(probe);
    var h = probe.getBoundingClientRect().height;
    probe.remove();
    return h;
  }

  function create(dialog, opts) {
    if (!dialog || dialog.tagName !== "DIALOG") throw new Error("SheetCore.create needs a <dialog>");
    opts = opts || {};
    var phoneQuery = root.matchMedia(opts.phone || "(max-width: 640px)");
    var strings = opts.strings || {};
    var opener = opts.opener || null;
    // What this opening hangs from: the opener, or — one level down — whatever the level above hung
    // from. A level down is the same place, under the same control.
    var anchor = opener;
    var back = null; // one level down: { parent, top } — the handle it came from, and its scroll
    var detents = !!opts.detents;
    var id = ++uid;
    // Every listener create() adds goes through on(), so destroy() takes them all back at once.
    var ac = new AbortController();
    function on(target, type, fn, o) {
      var opt = typeof o === "object" ? Object.assign({}, o) : { capture: !!o };
      opt.signal = ac.signal;
      target.addEventListener(type, fn, opt);
    }

    dialog.classList.add("sheet-core");
    dialog.classList.toggle("has-detents", detents);

    // --- Structure: a head that stays (grip, title, ✕) and a body that alone scrolls. ---
    var title = dialog.querySelector(":scope > .sheet-title");
    var body = dialog.querySelector(":scope > .sheet-body");
    if (!body) {
      body = document.createElement("div");
      body.className = "sheet-body";
      Array.prototype.slice.call(dialog.childNodes).forEach(function (n) {
        if (n !== title) body.appendChild(n);
      });
    }
    var head = document.createElement("div");
    head.className = "sheet-head";
    var grip = document.createElement("div");
    grip.className = "sheet-grip";
    grip.setAttribute("aria-hidden", "true");
    head.appendChild(grip);
    // One level down: the way back to the sheet it came from. Hidden at the top level.
    var backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "sheet-back";
    backBtn.hidden = true;
    backBtn.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m9 1.5 -5.5 5.5 5.5 5.5"/></svg>';
    on(backBtn, "click", function () {
      goBack();
    });
    head.appendChild(backBtn);
    if (title) {
      if (!title.id) title.id = "sheet-title-" + id;
      dialog.setAttribute("aria-labelledby", title.id);
      head.appendChild(title);
    }
    var closeBtn = null;
    if (opts.closeButton) {
      closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sheet-close";
      closeBtn.setAttribute("aria-label", strings.close || "Close");
      closeBtn.innerHTML =
        '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m12.5 1.5 -11 11"/><path d="m1.5 1.5 11 11"/></svg>';
      on(closeBtn, "click", function () {
        close("button");
      });
      head.appendChild(closeBtn);
    }
    dialog.insertBefore(head, dialog.firstChild);
    if (body.parentNode !== dialog) dialog.appendChild(body);

    // --- The scrim: a real element, never ::backdrop. ---
    // On iOS a top-layer pseudo-element takes a theme change late, and before 17.4 it did not
    // see custom properties at all. A real element inherits like everything else. It is
    // decoration only: the modal dialog makes it inert, and a tap outside lands on the dialog.
    var scrim = null;
    if (opts.scrim !== false) {
      scrim = opts.scrim && opts.scrim.nodeType === 1 ? opts.scrim : document.createElement("div");
      scrim.classList.add("sheet-scrim");
      scrim.hidden = true;
      if (scrim.parentNode !== document.body) document.body.appendChild(scrim);
    }

    // The scrim lives on <body>, so a --sheet-scrim set on the dialog does not reach it by
    // inheritance. What the dialog has of its own is handed over — only what differs from what the
    // scrim inherits anyway, so a value from :root is never frozen — and again whenever the theme
    // may have changed while the sheet is open (an attribute on <html> or the dialog, the system's
    // light/dark).
    var SCRIM_PROPS = ["--sheet-scrim", "--sheet-duration"];
    var darkQuery = root.matchMedia("(prefers-color-scheme: dark)");
    function syncScrim() {
      if (!scrim) return;
      var own = getComputedStyle(dialog);
      var inherited = getComputedStyle(scrim.parentNode || document.body);
      SCRIM_PROPS.forEach(function (p) {
        var v = own.getPropertyValue(p).trim();
        if (v && v !== inherited.getPropertyValue(p).trim()) scrim.style.setProperty(p, v);
        else scrim.style.removeProperty(p);
      });
    }
    var themeWatch = new MutationObserver(syncScrim);
    var generation = 0; // bumped on every open: a stale timer must not close a newer opening
    var active = false; // opened and not yet finished: what finish() has to undo, however it closed
    var closing = 0;
    var settling = 0; // the timer that hands a settled drag's height back to the stylesheet
    var expanded = false;
    var observer = null;

    function phone() {
      return phoneQuery.matches;
    }

    function present() {
      dialog.classList.toggle("is-sheet", phone());
      dialog.classList.toggle("is-pop", !phone());
    }

    function setDrag(v) {
      // 0 = in place, 1 = gone. The scrim fades with it.
      if (!scrim) return;
      if (v == null) scrim.style.removeProperty("--sheet-drag");
      else scrim.style.setProperty("--sheet-drag", String(v));
    }

    // --- Placement ---
    function place() {
      if (!dialog.open) return;
      if (phone()) {
        // A drag owns the sheet's size: clearing its max-height here (the body's resize fires
        // this on every move) let the stylesheet's --sheet-rest cap a sheet being pulled up.
        if (drag && drag.engaged) return;
        dialog.style.top = dialog.style.left = dialog.style.maxHeight = "";
        return;
      }
      dialog.style.maxHeight = "";
      var w = dialog.offsetWidth;
      var h = dialog.offsetHeight;
      var vw = root.innerWidth;
      var vh = root.innerHeight;
      var at = anchor && anchor.isConnected ? anchor.getBoundingClientRect() : null;
      if (!at) {
        // Not hung from anything: centred, 12vh down, or higher if that keeps a tall one inside.
        dialog.style.top = Math.round(Math.max(EDGE, Math.min(vh * 0.12, vh - h - EDGE))) + "px";
        dialog.style.left = Math.round(Math.max(EDGE, (vw - w) / 2)) + "px";
        if (h > vh - 2 * EDGE) dialog.style.maxHeight = vh - 2 * EDGE + "px";
        return;
      }
      // Which side it hangs from is authored; which end, and whether it fits, is measured.
      var start = opts.place === "below-start";
      var left = start ? at.left : at.right - w;
      left = Math.min(Math.max(EDGE, left), vw - w - EDGE);
      var below = vh - at.bottom - GAP - EDGE;
      var above = at.top - GAP - EDGE;
      // Flip rather than cap to a sliver: a control low in the window has no room below.
      var flip = h > below && above > below;
      var room = flip ? above : below;
      if (room > 0 && h > room) {
        dialog.style.maxHeight = Math.round(room) + "px";
        h = room;
      }
      dialog.classList.toggle("is-flipped", flip);
      dialog.style.top = Math.round(flip ? at.top - GAP - h : at.bottom + GAP) + "px";
      dialog.style.left = Math.round(Math.max(EDGE, left)) + "px";
    }

    // --- Scroll lock (phone only: a popover leaves the page as it is) ---
    var locked = false;
    function lock(on) {
      if (on === locked) return;
      locked = on;
      if (typeof opts.lockScroll === "function") return opts.lockScroll(on);
      if (opts.lockScroll === false) return;
      document.documentElement.classList.toggle("sheet-core-locked", on);
    }

    // --- Open / close ---
    function emit(type, detail) {
      dialog.dispatchEvent(new CustomEvent(type, { detail: detail || {} }));
    }

    // Close whatever else is open. Until nothing is: closing one runs its onClose and sheet:close,
    // and either may open another sheet. Bounded, so sheets that open each other cannot spin.
    function replaceCurrent() {
      for (var n = 0; open && open !== handle && n < 8; n++) open.close("replaced", true);
    }

    // `level`: null for an opening of its own; { dir: "down" | "back", anchor } for a step between
    // levels, which is the same sheet a step further in or out — it does not rise again.
    function openSheet(level) {
      if (dialog.open && !dialog.classList.contains("is-closing")) return;
      replaceCurrent();
      clearTimeout(closing);
      generation++;
      resetDrag();
      anchor = level ? level.anchor : opener;
      if (level) dialog.setAttribute("data-level", level.dir);
      else {
        dialog.removeAttribute("data-level");
        dialog.style.removeProperty("--sheet-held");
        setBack(null);
      }
      dialog.classList.remove("is-closing", "is-expanded", "is-flipped", "scrolled");
      expanded = false;
      dialog.style.transform = dialog.style.height = "";
      present();
      if (opts.onOpen) {
        opts.onOpen();
        replaceCurrent(); // onOpen may itself have opened a sheet: this one is the one that stays
      }
      if (!dialog.open) dialog.showModal();
      // Focus on the sheet, not its first control: otherwise it opens with a focus ring around
      // something nobody chose, and on a phone a field would raise the keyboard.
      dialog.tabIndex = -1;
      dialog.focus({ preventScroll: true });
      body.scrollTop = 0;
      place();
      if (phone()) lock(true);
      if (scrim) {
        setDrag(null);
        syncScrim();
        themeWatch.observe(document.documentElement, { attributes: true });
        themeWatch.observe(dialog, { attributes: true, attributeFilter: ["style", "class"] });
        darkQuery.addEventListener && darkQuery.addEventListener("change", syncScrim);
        scrim.hidden = false;
        scrim.classList.toggle("is-sheet", phone());
        // A step between levels keeps the dim it had: the one above has just taken its own away,
        // and a scrim that comes out of hiding already open has no fade to run.
        if (level) scrim.classList.add("is-open");
        // Next frame, so the fade has a start.
        else
          root.requestAnimationFrame(function () {
            if (dialog.open && !dialog.classList.contains("is-closing")) scrim.classList.add("is-open");
          });
      }
      if (anchor) anchor.setAttribute("aria-expanded", "true");
      if (observer) observer.disconnect(); // a reopening during the exit still has the last one
      observer = new ResizeObserver(function () {
        place();
      });
      observer.observe(body);
      open = handle;
      active = true;
      emit("sheet:open");
    }

    // The end of a close, whichever way it came: the dialog goes, and everything it set is undone.
    function finish(reason) {
      active = false;
      clearTimeout(closing);
      endSwipe();
      if (observer) observer.disconnect();
      observer = null;
      themeWatch.disconnect();
      darkQuery.removeEventListener && darkQuery.removeEventListener("change", syncScrim);
      resetDrag();
      dialog.classList.remove("is-closing", "is-expanded", "is-flipped");
      dialog.style.transform = dialog.style.height = dialog.style.maxHeight = "";
      expanded = false;
      // A step to another level is not a way out: the control stays expanded, and focus goes to
      // the level that opens next. (The browser's own close still hands focus to the control for a
      // moment on the way; returnFocus is not asked.)
      var stepping = reason === "level";
      // Gone for good, a level is a level no more: what it knew about the one above goes with it.
      if (!stepping) forgetLevel();
      // Decided before the dialog closes: closing hands focus back natively, after which focus
      // no longer says whether it was ours to return.
      var a = document.activeElement;
      // Closed natively (el.close(), a form with method=dialog), the browser has already handed
      // focus back to the opener: that is its doing, not someone taking focus elsewhere.
      var native = !dialog.open;
      var ours = !a || a === document.body || dialog.contains(a) || (native && a === anchor);
      if (dialog.open) dialog.close();
      lock(false);
      if (scrim) {
        scrim.classList.remove("is-open");
        scrim.hidden = true;
        setDrag(null);
      }
      if (anchor && !stepping) anchor.setAttribute("aria-expanded", "false");
      if (open === handle) open = null;
      // Focus back where it came from, unless someone else had taken it.
      if (ours && !stepping) {
        var to = opts.returnFocus ? opts.returnFocus(anchor) : anchor;
        if (to && to.isConnected) to.focus({ preventScroll: true });
      }
      if (opts.onClose) opts.onClose(reason);
      emit("sheet:close", { reason: reason });
    }

    function close(reason, now) {
      // Already closed natively (el.close(), a form with method=dialog) but not yet cleaned up:
      // the close event is a task of its own, and another sheet opening first would otherwise
      // leave this one's scrim, aria-expanded and lock behind.
      if (!dialog.open) {
        if (active) finish(reason || "api");
        return;
      }
      // An exit already running ends now when asked to: another sheet opening must not stand
      // beside this one until its animation is over, or have its scroll lock undone by it.
      if (dialog.classList.contains("is-closing")) {
        if (now) finish(reason || "api");
        return;
      }
      reason = reason || "api";
      if (now || reducedMotion()) return finish(reason);
      // Out the way it came in; the scrim fades in step. A stale exit cannot close a reopening.
      var gen = generation;
      dialog.classList.add("is-closing");
      if (scrim) scrim.classList.remove("is-open");
      var done = function () {
        dialog.removeEventListener("transitionend", onEnd);
        if (gen === generation && dialog.classList.contains("is-closing")) finish(reason);
      };
      // Only the exit's own transitions: a height settling or a theme's colour change ending
      // must not end it early.
      var onEnd = function (e) {
        if (e.target === dialog && (e.propertyName === "translate" || e.propertyName === "opacity")) done();
      };
      dialog.addEventListener("transitionend", onEnd);
      closing = setTimeout(done, CLOSE_FALLBACK);
    }

    // Escape: the same exit as every other way out, not the dialog's instant one.
    on(dialog, "cancel", function (e) {
      e.preventDefault();
      close("escape");
    });
    // Closed by something else (a form with method=dialog): clean up all the same.
    on(dialog, "close", function () {
      // Not if it has been opened again since: the close event is a task of its own, and comes
      // after a reopening that was quicker than it.
      if (dialog.open) return;
      if (active) finish("api");
    });
    // A tap outside lands on the dialog itself — and so does a tap in its own padding, so it is
    // the coordinates that decide, not the target.
    on(dialog, "click", function (e) {
      if (e.target !== dialog || (e.clientX === 0 && e.clientY === 0 && e.detail === 0)) return;
      var r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close("scrim");
    });
    on(body, 
      "scroll",
      function () {
        dialog.classList.toggle("scrolled", body.scrollTop > 0);
      },
      { passive: true }
    );
    if (opener && opts.wireOpener !== false) {
      opener.setAttribute("aria-expanded", "false");
      opener.setAttribute("aria-haspopup", "dialog");
      on(opener, "click", function () {
        if (dialog.open && !dialog.classList.contains("is-closing")) close("opener");
        else openSheet();
      });
    }

    // Crossing the breakpoint changes the shape, not the state: a phone turned on its side is
    // wider than the line, and what you were doing in the sheet must survive it.
    function onBreakpoint() {
      present();
      if (!dialog.open) return;
      resetDrag();
      dialog.classList.remove("is-expanded");
      expanded = false;
      dialog.style.transform = dialog.style.height = "";
      if (scrim) scrim.classList.toggle("is-sheet", phone());
      lock(phone());
      place();
    }
    on(phoneQuery, "change", onBreakpoint);
    function onResize() {
      if (dialog.open) place();
    }
    on(root, "resize", onResize);
    // A modal dialog does not stop the page scrolling under a popover: it follows its control.
    on(
      root,
      "scroll",
      function () {
        if (!dialog.open || phone()) return;
        // Scrolled out of the window with its control, a modal popover would be out of reach while
        // the page stays inert: it closes instead, as roadmap's surfaces always have.
        if (anchor && anchor.isConnected) {
          var a = anchor.getBoundingClientRect();
          if (a.bottom < 0 || a.top > root.innerHeight) return close("scrolled", true);
        }
        place();
      },
      { passive: true, capture: true }
    );

    // --- Levels: a step into a sheet of its own, with a way back (Margin: Settings → Statistics) ---
    function forgetLevel() {
      setBack(null);
      dialog.removeAttribute("data-level");
      dialog.style.removeProperty("--sheet-held");
    }
    function setBack(at) {
      back = at;
      backBtn.hidden = !at;
      if (!at) return backBtn.removeAttribute("aria-label");
      var t = at.parent.el.querySelector(".sheet-head > .sheet-title, :scope > .sheet-title");
      var name = t ? t.textContent.trim() : "";
      var label = typeof strings.back === "function" ? strings.back(name) : strings.back || (name ? "Back to " + name : "Back");
      backBtn.setAttribute("aria-label", label);
    }

    // Opened one level down from `parent`, which closes: under the same control, at the height the
    // sheet already had (on a phone, a sheet's height belongs to the sheet, not to the level in it,
    // as a navigation sheet in iOS keeps its height), with a way back to where it was scrolled.
    function openFrom(parent) {
      var p = parent && levels.get(parent);
      if (!p || !parent.isOpen || parent === handle) return openSheet(null);
      var at = { parent: parent, top: parent.body.scrollTop };
      var from = p.anchor();
      var held = parent.el.offsetHeight;
      parent.close("level", true);
      dialog.style.setProperty("--sheet-held", held + "px");
      // Before it opens, so onOpen and sheet:open already see a level with a way back.
      setBack(at);
      openSheet({ dir: "down", anchor: from });
    }

    // Back to the level it came from, scrolled where it was, and no lower than this one.
    function goBack() {
      var at = back;
      // Not while it is on its way out: an Escape or a tap outside already decided it closes.
      if (!at || !dialog.open || dialog.classList.contains("is-closing")) return;
      var up = levels.get(at.parent);
      // The level above was destroyed: there is nothing to go back to, so this is a way out.
      if (!up) return close("api");
      var from = anchor;
      var held = dialog.offsetHeight;
      close("level", true);
      forgetLevel(); // left for the level above: this one is not a level any more
      up.openLevel({ dir: "back", anchor: from }, held, at.top);
    }

    // Swiped right one level down: what the sheet holds follows the finger, the sheet itself stays,
    // as a step back in iOS moves the page and not the frame around it.
    var swiping = false;
    var leaving = 0;
    var xSpeed = dragSpeed();
    function slide(dx, animate) {
      [body, title].forEach(function (el) {
        if (!el) return;
        if (dx === null) {
          el.style.transition = el.style.translate = el.style.opacity = "";
          return;
        }
        el.style.transition = animate ? "translate .18s ease-out, opacity .18s ease-out" : "none";
        el.style.translate = dx ? Math.max(0, dx) + "px 0" : "";
        el.style.opacity = dx ? String(Math.max(0.3, 1 - Math.max(0, dx) / (dialog.offsetWidth || 1))) : "";
      });
    }
    // Whatever a swipe left behind – the content moved, a spring back or a step back on its way.
    function endSwipe() {
      var was = swiping || leaving;
      clearTimeout(leaving);
      leaving = 0;
      swiping = false;
      if (was) slide(null);
    }
    // A box between the finger and the sheet that scrolls sideways keeps a sideways swipe.
    function scrollsSideways(target) {
      for (var el = target; el && el !== dialog; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
      }
      return false;
    }

    // --- The drag (phone only) ---
    // Down past a quarter (or 120px), or flicked: it closes. With detents, up grows it to full.
    // From the head always; from the body when the body has nothing above to scroll back to.
    var drag = null; // { y0, startH, rest, full, canExpand, engaged, via }
    var suppressClick = false;
    var speed = dragSpeed();

    function measure() {
      var h = dialog.getBoundingClientRect().height;
      var full = detents ? resolvePx(dialog, "--_full") : h;
      var rest = expanded ? Math.min(restHeight(), full) : h;
      return { startH: h, rest: rest, full: full };
    }
    function restHeight() {
      // What the sheet would be at rest: its content, up to --sheet-rest.
      var cap = resolvePx(dialog, "--_rest");
      var inner = head.offsetHeight + bodyContent();
      return Math.min(inner, cap);
    }
    function bodyContent() {
      // scrollHeight reports the stretched height of a flex body; the last child does not.
      var last = body.lastElementChild;
      var cs = getComputedStyle(body);
      var pad = parseFloat(cs.paddingBottom) || 0;
      if (!last) return body.scrollHeight;
      return (
        last.getBoundingClientRect().bottom -
        body.getBoundingClientRect().top +
        body.scrollTop +
        (parseFloat(getComputedStyle(last).marginBottom) || 0) +
        pad
      );
    }

    function begin(y, t, via) {
      var m = measure();
      drag = {
        y0: y,
        startH: m.startH,
        rest: m.rest,
        full: m.full,
        canExpand: detents && (expanded || body.scrollHeight > body.clientHeight + 1),
        engaged: false,
        via: via,
        height: m.startH,
        down: 0,
      };
      speed.start(y, t);
    }
    function engage() {
      drag.engaged = true;
      dialog.classList.remove("is-settling");
      dialog.classList.add("is-dragging");
      if (scrim) scrim.classList.add("is-dragging");
      dialog.style.maxHeight = "none";
      dialog.style.height = drag.startH + "px";
    }
    function follow(y, t) {
      speed.move(y, t);
      var proposed = drag.startH - (y - drag.y0);
      var top = drag.canExpand ? drag.full : drag.startH;
      if (proposed >= drag.rest) {
        drag.height = Math.min(proposed, Math.max(top, drag.rest));
        drag.down = 0;
        dialog.style.height = drag.height + "px";
        dialog.style.transform = "";
        setDrag(0);
      } else {
        drag.height = drag.rest;
        drag.down = drag.rest - proposed;
        dialog.style.height = drag.rest + "px";
        dialog.style.transform = "translateY(" + drag.down + "px)";
        setDrag(Math.min(1, drag.down / (drag.rest || 1)));
      }
    }
    function release(t, cancelled) {
      var d = drag;
      resetDrag(true);
      var action = cancelled
        ? "rest"
        : settle({
            height: d.height,
            down: d.down,
            rest: d.rest,
            full: d.full,
            canExpand: d.canExpand,
            speed: speed.end(t),
          });
      dialog.classList.add("is-settling");
      if (action === "dismiss") {
        var gen = generation;
        dialog.style.transform = "translateY(" + (dialog.offsetHeight + 40) + "px)";
        setDrag(1);
        if (scrim) scrim.classList.remove("is-open");
        if (reducedMotion()) return finish("drag");
        dialog.classList.add("is-closing");
        closing = setTimeout(function () {
          if (gen === generation) finish("drag");
        }, 220);
        return;
      }
      dialog.style.transform = "";
      setDrag(0);
      var collapsing = expanded && action !== "expand";
      expanded = action === "expand";
      dialog.classList.toggle("is-expanded", expanded);
      dialog.style.height = (expanded ? d.full : Math.min(restHeight(), d.rest || restHeight())) + "px";
      // Back down to rest from full height, the content starts again from its top: at rest it does
      // not scroll. A sheet that only sprang back keeps where it was scrolled (Margin's Settings).
      if (collapsing) body.scrollTop = 0;
      // Settled: the stylesheet's own height takes over again.
      var gen2 = generation;
      clearTimeout(settling);
      settling = setTimeout(function () {
        if (gen2 !== generation || drag) return;
        dialog.classList.remove("is-settling");
        dialog.style.height = "";
        dialog.style.maxHeight = "";
        setDrag(null);
      }, reducedMotion() ? 0 : 260);
    }
    function resetDrag(keepSettle) {
      if (!keepSettle) clearTimeout(settling);
      if (drag && drag.pointerId != null && dialog.hasPointerCapture && dialog.hasPointerCapture(drag.pointerId)) {
        // A capture left behind rejects every pointerdown after the next opening.
        try {
          dialog.releasePointerCapture(drag.pointerId);
        } catch (e) {
          /* already gone */
        }
      }
      drag = null;
      touch = null;
      endSwipe(); // a turn across the breakpoint, a reopening: no swipe survives what ends a touch
      dialog.classList.remove("is-dragging", "is-pulling");
      if (!keepSettle) dialog.classList.remove("is-settling");
      if (scrim) scrim.classList.remove("is-dragging");
    }

    // Where a press may start a drag: the head always; the body at rest when it has detents (it
    // does not scroll there), otherwise only through the touch handoff below.
    function onHead(e) {
      var hb = head.getBoundingClientRect();
      return e.clientY <= hb.bottom || head.contains(e.target);
    }

    on(dialog, "pointerdown", function (e) {
      if (!phone() || drag || dialog.classList.contains("is-closing")) return;
      // A field keeps its own gesture. Anything else — a link, a button, a label — may start a
      // drag: a press only becomes one after 6px, and the click it would end in is swallowed
      // then. A resting sheet full of links (a menu) must still be pulled down from anywhere.
      if (keepsGesture(e.target)) return;
      // Only the sheet's own parts: something a page put in the dialog to stay pressable above it
      // (a toast, in the top layer, over the head) has gestures of its own.
      if (!head.contains(e.target) && !body.contains(e.target)) return;
      if (e.pointerType === "mouse" && !onHead(e)) return;
      suppressClick = false;
      var bodyRest = detents && !expanded && body.contains(e.target);
      if (!onHead(e) && !bodyRest) return;
      begin(e.clientY, e.timeStamp, "pointer");
      drag.pointerId = e.pointerId;
    });
    on(dialog, "pointermove", function (e) {
      if (!drag || drag.via !== "pointer" || e.pointerId !== drag.pointerId) return;
      if (!drag.engaged) {
        if (Math.abs(e.clientY - drag.y0) < DRAG_ENGAGE) return;
        engage();
        try {
          dialog.setPointerCapture(e.pointerId);
        } catch (err) {
          /* no capture */
        }
      }
      follow(e.clientY, e.timeStamp);
    });
    function pointerEnd(e) {
      if (!drag || drag.via !== "pointer" || e.pointerId !== drag.pointerId) return;
      if (!drag.engaged) return resetDrag();
      // A drag that moved is not a tap: the click it would end in goes nowhere. Only after an up;
      // a cancel synthesises no click to swallow.
      suppressClick = e.type === "pointerup";
      release(e.timeStamp, e.type !== "pointerup");
    }
    on(dialog, "pointerup", pointerEnd);
    on(dialog, "pointercancel", pointerEnd);
    // The system took the gesture (an edge swipe, a call): not a release, it springs back. Only
    // the dialog's own capture: taking it from the element under the finger also fires this.
    on(dialog, "lostpointercapture", function (e) {
      if (e.target !== dialog) return;
      if (drag && drag.via === "pointer" && drag.engaged && e.pointerId === drag.pointerId) release(e.timeStamp, true);
    });
    on(dialog, 
      "click",
      function (e) {
        if (!suppressClick) return;
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true
    );

    // The body, with a finger: the browser scrolls it, and the sheet takes over from the moment
    // the body is at its top and the finger moves down — at the start of the touch or after it
    // has scrolled back up, without lifting (one pull, as in iOS). Once a scroll has begun iOS
    // will not let it be cancelled, but the moves keep coming; with no rubber band on the body
    // (overscroll-behavior: none) the scroll at the top moves nothing, and the sheet follows.
    var touch = null;
    on(dialog, 
      "touchstart",
      function (e) {
        // A second finger during a swipe back is not a way on: the content springs back, and the
        // touch is nobody's until every finger has lifted.
        if (swiping) {
          swiping = false;
          slide(0, !reducedMotion());
          leaving = setTimeout(function () {
            if (!swiping) slide(null);
          }, 200);
        }
        if (!phone() || drag || e.touches.length > 1 || keepsGesture(e.target)) return (touch = null);
        if (!body.contains(e.target)) return (touch = null);
        if (detents && !expanded) return (touch = null); // the pointer path owns the resting body
        var t = e.touches[0];
        touch = { x: t.clientX, y: t.clientY, last: t.clientY, axis: null };
      },
      { passive: true }
    );
    on(dialog, 
      "touchmove",
      function (e) {
        var t = e.touches[0];
        if (swiping) {
          if (e.cancelable) e.preventDefault();
          xSpeed.move(t.clientX, e.timeStamp);
          return slide(t.clientX - touch.x, false);
        }
        if (drag && drag.via === "touch") {
          if (e.cancelable) e.preventDefault();
          return follow(t.clientY, e.timeStamp);
        }
        if (!touch || drag) return;
        if (!touch.axis) {
          var dx = t.clientX - touch.x;
          var dy = t.clientY - touch.y;
          if (Math.abs(dx) < DRAG_ENGAGE && Math.abs(dy) < DRAG_ENGAGE) return;
          // Sideways is not a pull — but rightwards, one level down, it is the way back (unless
          // what is under the finger scrolls sideways itself).
          if (Math.abs(dx) >= Math.abs(dy)) {
            if (dx > 0 && back && !scrollsSideways(e.target)) {
              if (e.cancelable) e.preventDefault();
              clearTimeout(leaving);
              swiping = true;
              xSpeed.start(touch.x, e.timeStamp);
              slide(dx, false);
              return;
            }
            return (touch = null);
          }
          touch.axis = "y";
        }
        if (t.clientY > touch.last && body.scrollTop <= 0) {
          if (e.cancelable) e.preventDefault();
          var from = touch.last;
          touch = null;
          // The body stands still from here: a move the browser may still scroll must not
          // scroll it under a sheet that is following the finger.
          dialog.classList.add("is-pulling");
          begin(from, e.timeStamp, "touch");
          engage();
          follow(t.clientY, e.timeStamp);
          return;
        }
        touch.last = t.clientY;
      },
      { passive: false }
    );
    function touchEnd(e) {
      if (swiping) {
        var x0 = touch.x;
        var t = e.changedTouches && e.changedTouches[0];
        var dx = Math.max(0, (t ? t.clientX : x0) - x0);
        swiping = false;
        touch = null;
        var still = reducedMotion();
        if (e.type === "touchcancel" || !flung(dx, dialog.offsetWidth / 3, xSpeed.end(e.timeStamp))) {
          slide(0, !still);
          leaving = setTimeout(function () {
            if (!swiping) slide(null);
          }, 200);
          return;
        }
        // Out to the right, then the level it came from comes in from the left.
        var gen = generation;
        var done = function () {
          leaving = 0;
          slide(null);
          if (gen === generation) goBack();
        };
        if (still) return done();
        slide(dialog.offsetWidth, true);
        leaving = setTimeout(done, 180);
        return;
      }
      touch = null;
      if (!drag || drag.via !== "touch") return;
      release(e.timeStamp, e.type === "touchcancel");
    }
    on(dialog, "touchend", touchEnd);
    on(dialog, "touchcancel", touchEnd);

    present();

    var handle = {
      el: dialog,
      body: body,
      open: function () {
        openSheet(null);
      },
      openFrom: openFrom,
      back: goBack,
      get level() {
        return back ? "down" : "top";
      },
      close: function (reason, now) {
        close(reason || "api", now);
      },
      refit: place,
      get isOpen() {
        return dialog.open && !dialog.classList.contains("is-closing");
      },
      destroy: function () {
        // Undo create(): close without announcing a close that never was, drop every listener,
        // and put the dialog back as it was found.
        // Closed natively but not yet finished (its close event is still queued, and about to be
        // aborted with every other listener): finish it here, or the page stays locked.
        if (dialog.open || active) finish("destroy");
        levels.delete(handle);
        ac.abort();
        clearTimeout(closing);
        clearTimeout(settling);
        if (title) dialog.insertBefore(title, head);
        head.remove();
        if (scrim && !(opts.scrim && opts.scrim.nodeType === 1)) scrim.remove();
        dialog.classList.remove("sheet-core", "has-detents", "is-sheet", "is-pop");
        if (open === handle) open = null;
      },
    };
    levels.set(handle, {
      anchor: function () {
        return anchor;
      },
      openLevel: function (level, held, top) {
        dialog.style.setProperty("--sheet-held", held + "px");
        openSheet(level);
        body.scrollTop = top;
      },
    });
    return handle;
  }

  root.SheetCore = {
    create: create,
    closeAll: function (reason) {
      if (open) open.close(reason || "api", true);
    },
    get current() {
      return open;
    },
    // The pure parts, for tests and for projects that want the same feel elsewhere.
    dragSpeed: dragSpeed,
    flung: flung,
    settle: settle,
  };
})(window);
