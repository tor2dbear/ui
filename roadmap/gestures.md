---
title: "Gestures: one drag tracker for sheets, swipe-back and swipe-to-dismiss"
status: later
updated: 2026-12-15
tags: [gestures]
---

`dragSpeed`/`flung` are in sheet-core and copied verbatim in margin (`public/js/sheet.js:398`,
used by `swipe.js`); roadmap has its own smoothing (`app.js:2362`); portfolio's three swipes
(lightbox, toast, language panel) use no speed at all. The device rules are scattered: the iOS
left-edge exclusion, the second-finger cancel, `touchcancel`, "zoomed in, a sideways drag is
the browser's" and "a cancelable touchmove listener before any touch" live only in margin.

Core: an axis-deciding drag tracker with those guards that reports speed and `flung`; the
project supplies what moves and what done means. When: margin's swipe-back or roadmap's sheet
moves onto ui.
