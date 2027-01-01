/*
 * toast-core — one line at the edge that says what was done, now and then with a way back.
 *
 * The core owns the slot (a live region a screen reader already knows when the words arrive),
 * where it lives (in the top layer, and inside whichever modal dialog is on top, so it is never
 * under one and never inert), its timing (a new message replaces the old and its timer; a pointer
 * or focus on it holds it), one optional action, and a swipe away. The project owns the words,
 * any icon, the placement and the look.
 *
 * A classic script on purpose: it sets window.ToastCore, so it loads in a Hugo concat, from
 * file:// and as a module side effect (toast-core.mjs) alike. See README.md for where each rule
 * came from.
 */
(function (root) {
  "use strict";

  var SWIPE = 50; // px: a swipe this far, mostly in its direction, sends the toast away
  var POPOVER = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

  function reducedMotion() {
    return root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function classes(s) {
    return (s || "").split(/\s+/).filter(Boolean);
  }
  // Only a link a toast should open: the web, or somewhere on this site.
  function safeHref(href) {
    try {
      var u = new URL(href, document.baseURI);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  function create(opts) {
    opts = opts || {};
    var duration = opts.duration || 5000;
    var actionDuration = opts.actionDuration || 8000;
    var swipe = opts.swipe === undefined ? "down" : opts.swipe; // "up" | "down" | false
    var ac = new AbortController();
    function on(target, type, fn, o) {
      var opt = typeof o === "object" ? Object.assign({}, o) : { capture: !!o };
      opt.signal = ac.signal;
      target.addEventListener(type, fn, opt);
    }

    // --- The slot ---
    var own = !opts.el;
    var el = opts.el || document.createElement("div");
    var found = {
      parent: el.parentNode,
      next: el.nextSibling,
      popover: el.getAttribute("popover"),
      role: el.getAttribute("role"),
      live: el.getAttribute("aria-live"),
      hidden: el.hidden,
    };
    var permanent = ["toast-core"].concat(classes(opts.className));
    el.classList.add.apply(el.classList, permanent);
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.hidden = true;
    // The top layer, where the browser has one: a modal sheet is in it, and a toast with a z-index
    // is still under it. Without the Popover API (Safari before 17) it has none, and lives inside the
    // open modal dialog instead (host).
    if (POPOVER) el.setAttribute("popover", "manual");
    if (!el.isConnected) document.body.appendChild(el);

    var body = document.createElement("span");
    body.className = "toast-body";
    var action = null;
    var current = null; // the options of the message on show now
    var timer = 0;
    var leaving = 0;
    var writing = 0;
    var generation = 0;
    // Rendered where it stands, in a frame since it was revealed or moved: only then may words go in
    // at once. Not "not hidden": two shows in one task would otherwise write the second before the
    // first reveal was ever drawn.
    var rendered = false;
    var held = { pointer: false, focus: false };

    function popIn() {
      if (!POPOVER) return;
      try {
        // Dropped and added again even when already open: something opened in the top layer since
        // (a popover menu) would otherwise stand above it (portfolio).
        if (el.matches(":popover-open")) el.hidePopover();
        el.showPopover();
      } catch (e) {
        /* not connected, or a race with a closing dialog */
      }
    }
    function popOut() {
      if (!POPOVER) return;
      try {
        if (el.matches(":popover-open")) el.hidePopover();
      } catch (e) {
        /* already closed */
      }
    }

    // --- Where it lives: inside the modal dialog on top, or on <body>. ---
    // Outside a modal dialog the toast can be seen (the top layer) but not pressed, swiped or read
    // out: the page is inert (portfolio, Margin). That holds for a sheet on its way out too, which
    // is still open and modal until its exit ends (sheet-core's .is-closing): a toast confirming a
    // choice made in the sheet is shown in that very moment. Which modal dialog is on top is the
    // one opened last, not the last in the document, so the order they opened in is kept.
    var order = []; // open modal dialogs, oldest first
    // :modal came after dialogs (Safari 15.6, not 15.4): where asking for it throws, an open dialog
    // is taken as modal – a sheet is.
    function isModal(d) {
      // Only a dialog: an open <details> carries the same attribute, and the observer sees it.
      if (d.localName !== "dialog") return false;
      try {
        return d.matches(":modal");
      } catch (e) {
        return d.open;
      }
    }
    function modalDialog() {
      order = order.filter(function (d) {
        return d.isConnected && d.open && isModal(d);
      });
      document.querySelectorAll("dialog[open]").forEach(function (d) {
        if (order.indexOf(d) < 0 && isModal(d)) order.push(d);
      });
      return order[order.length - 1] || null;
    }
    // Without the Popover API (Safari 15.4–16: dialogs, no popovers) too: on <body> under an open
    // modal dialog it is behind it, inert and unheard. Inside, it is in the dialog's own layer – seen,
    // pressed, read out – though placed against the dialog if that has a transform (portfolio).
    function host() {
      var to = modalDialog() || document.body;
      if (el.parentNode === to) return;
      to.appendChild(el);
      rendered = false;
      if (el.hidden) return;
      // Put back in the page, it would play its entrance again – a toast already on screen
      // flickering as the sheet it lived in closes (portfolio, on an iPhone). .is-moved says it has
      // been seen: the project leaves its entrance out for it, until it is hidden.
      el.classList.add("is-moved");
      // Moving a showing popover hides it: show it again where it now lives.
      popIn();
    }
    // Any dialog opening or closing, once the task that did it is over: a step between levels
    // closes one and opens the next in one task, and is seen as where it ends (Margin). And a
    // dialog taken out of the page with the toast in it: the toast is not taken with it.
    var watch = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === "attributes") {
          var d = r.target;
          var at = order.indexOf(d);
          if (at >= 0) order.splice(at, 1);
          if (d.open && d.matches && isModal(d)) order.push(d);
        }
      }
      if (!el.isConnected || records.some(function (r) { return r.type === "attributes"; })) host();
    });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });

    // --- Timing ---
    function arm() {
      clearTimeout(timer);
      // Held while a pointer or the keyboard is on it: a way back must not leave while you reach
      // for it (Margin), and a new message under the pointer is held too.
      if (!current || held.pointer || held.focus) return;
      timer = setTimeout(function () {
        hide();
      }, current.duration || (current.action ? actionDuration : duration));
    }
    on(el, "pointerenter", function () {
      held.pointer = true;
      clearTimeout(timer);
    });
    on(el, "pointerleave", function () {
      held.pointer = false;
      arm();
    });
    on(el, "focusin", function () {
      held.focus = true;
      clearTimeout(timer);
    });
    on(el, "focusout", function (e) {
      if (el.contains(e.relatedTarget)) return;
      held.focus = false;
      arm();
    });

    // Where focus goes when the action it was on goes: where the project says, or the modal
    // dialog it lives in (sheet-core makes its dialog focusable), never out to the inert page.
    function focusAway() {
      var dialog = modalDialog();
      var to = opts.returnFocus ? opts.returnFocus() : null;
      // The project's place only if it can take focus now: outside an open modal dialog it is inert.
      if (!to || (dialog && !dialog.contains(to))) to = dialog;
      if (to && to.focus) to.focus({ preventScroll: true });
    }

    function write(content, o) {
      var had = !!(action && el.contains(document.activeElement));
      body.textContent = "";
      if (content && content.nodeType) body.appendChild(content);
      else body.textContent = content == null ? "" : String(content);
      if (body.parentNode !== el) el.insertBefore(body, el.firstChild);
      if (action) action.remove();
      action = null;
      var a = o.action;
      var href = a && a.href ? safeHref(a.href) : null;
      if (a && a.label && (href || !a.href)) {
        action = document.createElement(href ? "a" : "button");
        action.className = "toast-action";
        action.textContent = a.label;
        if (href) {
          action.href = href;
          action.target = "_blank";
          action.rel = "noopener noreferrer";
        } else action.type = "button";
        action.addEventListener("click", function () {
          // The action goes with the toast, and focus, if it was on it, with it.
          var on = el.contains(document.activeElement);
          hide(true);
          if (on) focusAway();
          if (a.run) a.run();
        });
        el.appendChild(action);
      }
      el.classList.toggle("has-action", !!action);
      // Focus was on the old action: it goes to the new one, or away, not to the page (Margin's
      // undo after undo).
      if (had) {
        if (action) action.focus({ preventScroll: true });
        else focusAway();
      }
      // A focused action taken out fires no focusout: the hold is read again from where focus is,
      // or the message that replaced it would never go.
      held.focus = el.contains(document.activeElement);
    }

    // The message waiting for its words, and what settles the promise show() gave for it.
    var pending = null;
    function settle(written) {
      var p = pending;
      pending = null;
      if (p) p(written);
    }

    // → a promise: true once the words (and the action) are in the page, false if another message
    // or a hide came first. Something to do with the action – focus it after a keyboard flow – waits
    // for it (Margin).
    function show(content, o) {
      o = o || {};
      settle(false);
      var gen = ++generation;
      clearTimeout(timer);
      clearTimeout(leaving);
      cancelAnimationFrame(writing);
      el.classList.remove("is-leaving");
      var wasShown = rendered && !el.hidden && el.isConnected;
      var from = el.parentNode;
      host();
      if (current && current.className) {
        el.classList.remove.apply(el.classList, classes(current.className).filter(function (c) {
          return permanent.indexOf(c) < 0;
        }));
      }
      current = o;
      el.classList.add.apply(el.classList, classes(o.className));
      el.hidden = false;
      popIn();
      // The words go into a region a screen reader already has. A region that is display:none, or
      // new to the page, when its words arrive is not read out: it appears with them (roadmap's
      // toast was silent for that reason). So a toast that was not showing where it stands now is
      // shown empty first, and written once it has been rendered – two frames on.
      if (wasShown && from === el.parentNode) {
        write(content, o);
        arm();
        return Promise.resolve(true);
      }
      var shown = new Promise(function (resolve) {
        pending = resolve;
      });
      body.textContent = "";
      if (action) action.remove();
      action = null;
      writing = requestAnimationFrame(function () {
        writing = requestAnimationFrame(function () {
          if (gen !== generation) return;
          rendered = true;
          write(content, o);
          arm();
          settle(true);
        });
      });
      return shown;
    }

    function finish() {
      settle(false);
      clearTimeout(timer);
      clearTimeout(leaving);
      cancelAnimationFrame(writing);
      el.classList.remove("is-leaving", "is-moved");
      el.hidden = true;
      rendered = false;
      popOut();
      if (current && current.className) {
        el.classList.remove.apply(el.classList, classes(current.className).filter(function (c) {
          return permanent.indexOf(c) < 0;
        }));
      }
      current = null;
      held.pointer = held.focus = false;
    }

    function hide(now) {
      clearTimeout(timer);
      if (el.hidden) return;
      if (now || reducedMotion()) return finish();
      // Out the way the project's stylesheet says (.is-leaving). A toast with no leave animation
      // goes at once; one whose end never comes goes when it should have ended. A show in between
      // wins. Only the toast's own animations count, not one on something inside it.
      var gen = generation;
      el.classList.add("is-leaving");
      // A message still waiting for its words is not written into a toast on its way out.
      cancelAnimationFrame(writing);
      settle(false);
      var anims = el.getAnimations ? el.getAnimations() : [];
      if (!anims.length) return finish();
      var end = 0;
      anims.forEach(function (a) {
        var t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : 0;
        if (isFinite(t)) end = Math.max(end, t);
      });
      var done = function (e) {
        if (e && e.target !== el) return;
        // All of its own, not the first to end: opacity may be done while translate is not.
        if (e && el.getAnimations().some(function (a) { return a.playState === "running"; })) return;
        el.removeEventListener("transitionend", done);
        el.removeEventListener("animationend", done);
        if (gen === generation && el.classList.contains("is-leaving")) finish();
      };
      el.addEventListener("transitionend", done);
      el.addEventListener("animationend", done);
      clearTimeout(leaving);
      leaving = setTimeout(done, end + 100);
    }

    // --- Swiped away (portfolio): in its direction, more than sideways. ---
    var start = null;
    on(
      el,
      "touchstart",
      function (e) {
        if (!swipe || el.hidden || e.touches.length > 1) return (start = null);
        if (e.target.closest && e.target.closest(".toast-action")) return (start = null);
        var t = e.touches[0];
        start = { x: t.clientX, y: t.clientY };
      },
      { passive: true }
    );
    on(
      el,
      "touchmove",
      function (e) {
        if (!start) return;
        var t = e.touches[0];
        var dy = t.clientY - start.y;
        var dx = t.clientX - start.x;
        // Its own gesture from here: the page under it does not scroll or refresh.
        if ((swipe === "up" ? dy < 0 : dy > 0) && Math.abs(dy) > Math.abs(dx) && e.cancelable) e.preventDefault();
      },
      { passive: false }
    );
    function touchEnd(e) {
      if (!start) return;
      var t = e.changedTouches && e.changedTouches[0];
      var s = start;
      start = null;
      if (!t || e.type === "touchcancel") return;
      var dy = t.clientY - s.y;
      var dx = t.clientX - s.x;
      var far = swipe === "up" ? dy <= -SWIPE : dy >= SWIPE;
      if (far && Math.abs(dy) > Math.abs(dx)) hide();
    }
    on(el, "touchend", touchEnd, { passive: true });
    on(el, "touchcancel", touchEnd, { passive: true });

    return {
      el: el,
      show: show,
      hide: function () {
        hide(false);
      },
      get isShowing() {
        return !el.hidden;
      },
      destroy: function () {
        finish();
        watch.disconnect();
        ac.abort();
        if (own) return el.remove();
        // A slot of the project's own goes back as it was found, where it was found.
        body.remove();
        if (action) action.remove();
        el.classList.remove.apply(el.classList, permanent);
        el.classList.remove("has-action");
        [["role", found.role], ["aria-live", found.live], ["popover", found.popover]].forEach(function (p) {
          if (p[1] == null) el.removeAttribute(p[0]);
          else el.setAttribute(p[0], p[1]);
        });
        el.hidden = found.hidden;
        if (found.parent && found.parent.isConnected) found.parent.insertBefore(el, found.next && found.next.parentNode === found.parent ? found.next : null);
      },
    };
  }

  root.ToastCore = { create: create };
})(window);
