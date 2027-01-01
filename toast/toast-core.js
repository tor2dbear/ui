/*
 * toast-core — one line at the edge that says what was done, now and then with a way back.
 *
 * The core owns the slot (there from load, so a screen reader hears it), where it lives (in the top
 * layer, and inside whatever modal dialog is open, so it is never under one and never inert), its
 * timing (a new message replaces the old and its timer; a pointer or focus on it holds it), one
 * optional action, and a swipe away. The project owns the words, any icon, the placement and the
 * look.
 *
 * A classic script on purpose: it sets window.ToastCore, so it loads in a Hugo concat, from
 * file:// and as a module side effect (toast-core.mjs) alike. See README.md for where each rule
 * came from.
 */
(function (root) {
  "use strict";

  var LEAVE_FALLBACK = 400; // ms: a leave transition whose end never comes still ends
  var SWIPE = 50; // px: a swipe this far, mostly in its direction, sends the toast away

  function reducedMotion() {
    return root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  var POPOVER = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

  // The modal dialog that is open, if any: everything outside it is inert, and under the top layer.
  function modalDialog() {
    var open = document.querySelectorAll("dialog[open]");
    for (var i = open.length - 1; i >= 0; i--) {
      if (open[i].matches(":modal") && !open[i].classList.contains("is-closing")) return open[i];
    }
    return null;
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

    // --- The slot: there from load, a live region, empty and hidden until something is said. ---
    // A region that only appears with its first message is not heard: screen readers announce a
    // change to a region they already know (roadmap's toast was silent for that reason).
    var el = opts.el || document.createElement("div");
    el.classList.add("toast-core");
    if (opts.className) el.classList.add.apply(el.classList, opts.className.split(/\s+/).filter(Boolean));
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.hidden = true;
    // The top layer, where the browser has one: a modal sheet is in it, and a toast with a z-index
    // is still under it. Without the Popover API (Safari before 17) it stays where it is.
    if (POPOVER) el.setAttribute("popover", "manual");
    if (!el.isConnected) document.body.appendChild(el);

    var body = document.createElement("span");
    body.className = "toast-body";
    var action = null;
    var current = null; // the options of the message on show now
    var timer = 0;
    var leaving = 0;
    var generation = 0;

    function popIn() {
      if (!POPOVER) return;
      try {
        // Dropped and added again even when already open: something opened in the top layer since
        // (a sheet) would otherwise stand above it.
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

    // --- Where it lives: inside the open modal dialog, or on <body>. ---
    // Outside a modal dialog the toast can be seen (the top layer) but not pressed, swiped or read
    // out: the page is inert (portfolio, Margin). Without the Popover API it stays on <body>: inside
    // a dialog it would be clipped by it (Margin).
    function host() {
      if (!POPOVER) return;
      var to = modalDialog() || document.body;
      if (el.parentNode === to) return;
      to.appendChild(el);
      // Moving a showing popover hides it: show it again where it now lives.
      if (!el.hidden) popIn();
    }
    // Any dialog opening or closing, once the task that did it is over: a step between levels
    // closes one and opens the next in one task, and is seen as where it ends (Margin).
    var watch = new MutationObserver(host);
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });

    // --- Timing ---
    function arm() {
      clearTimeout(timer);
      if (!current) return;
      timer = setTimeout(function () {
        hide();
      }, current.duration || (current.action ? actionDuration : duration));
    }
    // Held while a pointer or the keyboard is on it: a way back must not leave while you reach
    // for it (Margin).
    on(el, "pointerenter", function () {
      clearTimeout(timer);
    });
    on(el, "focusin", function () {
      clearTimeout(timer);
    });
    on(el, "pointerleave", function () {
      if (!el.contains(document.activeElement)) arm();
    });
    on(el, "focusout", function (e) {
      if (!el.contains(e.relatedTarget)) arm();
    });

    function show(content, o) {
      o = o || {};
      generation++;
      el.classList.remove("is-leaving");
      host();
      el.hidden = false;
      // Revealed before the words are written: a region that is display:none when its text
      // changes is not read out (portfolio).
      popIn();
      if (current && current.className) el.classList.remove.apply(el.classList, current.className.split(/\s+/).filter(Boolean));
      current = o;
      if (o.className) el.classList.add.apply(el.classList, o.className.split(/\s+/).filter(Boolean));
      body.textContent = "";
      if (content && content.nodeType) body.appendChild(content);
      else body.textContent = content == null ? "" : String(content);
      el.textContent = "";
      el.appendChild(body);
      action = null;
      if (o.action && o.action.label) {
        var a = o.action;
        action = document.createElement(a.href ? "a" : "button");
        action.className = "toast-action";
        action.textContent = a.label;
        if (a.href) {
          action.href = a.href;
          action.target = "_blank";
          action.rel = "noopener noreferrer";
        } else action.type = "button";
        action.addEventListener("click", function () {
          // The action goes with the toast. Focus, if it was on it, goes where the project says
          // rather than to the page (Margin: back to the list).
          var had = el.contains(document.activeElement);
          hide(true);
          if (had && opts.returnFocus) {
            var to = opts.returnFocus();
            if (to && to.focus) to.focus({ preventScroll: true });
          }
          if (a.run) a.run();
        });
        el.appendChild(action);
      }
      el.classList.toggle("has-action", !!action);
      arm();
      if (opts.onShow) opts.onShow(content, o);
    }

    function finish() {
      clearTimeout(leaving);
      el.classList.remove("is-leaving");
      el.hidden = true;
      popOut();
      if (current && current.className) el.classList.remove.apply(el.classList, current.className.split(/\s+/).filter(Boolean));
      current = null;
    }

    function hide(now) {
      clearTimeout(timer);
      if (el.hidden) return;
      if (now || reducedMotion()) return finish();
      // Out the way the project's stylesheet says (.is-leaving). A toast with no leave transition
      // goes at once; one whose end never comes goes after the fallback. A show in between wins.
      var gen = generation;
      el.classList.add("is-leaving");
      var running = el.getAnimations ? el.getAnimations({ subtree: false }).length : 0;
      if (!running) return finish();
      var done = function () {
        el.removeEventListener("transitionend", done);
        el.removeEventListener("animationend", done);
        if (gen === generation && el.classList.contains("is-leaving")) finish();
      };
      el.addEventListener("transitionend", done);
      el.addEventListener("animationend", done);
      leaving = setTimeout(done, LEAVE_FALLBACK);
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
        clearTimeout(timer);
        clearTimeout(leaving);
        watch.disconnect();
        ac.abort();
        popOut();
        if (!opts.el) el.remove();
      },
    };
  }

  root.ToastCore = { create: create };
})(window);
