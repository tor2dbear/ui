---
title: "Hide the bars on scroll"
status: later
updated: 2026-12-15
tags: [scroll, a11y]
---

margin `public/js/bars.js:33-60` (7 tests) and portfolio `assets/js/header-hide.js`. Margin's
is the mature one: focus reaching a hidden bar brings it back (portfolio lets a keyboard user
tab into a hidden header), the bottom rubber band and a dialog re-flowing content are not
scrolling, and the listener is passive. Core: `armHidingBars(scroller, { onChange })`. Small.
