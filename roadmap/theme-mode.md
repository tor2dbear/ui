---
title: "Theme mode: pre-paint, auto, theme-color, the iOS status bar"
status: later
updated: 2026-12-15
tags: [theme]
---

A ~60-line core, not portfolio's theme system: the head snippet that sets the mode before
paint, auto against `prefers-color-scheme`, the `theme-color` meta, and the device findings now
in one project each — Safari's top layer inherits from `:root` (portfolio `theme.js:88`), iOS
re-reads the status bar only when a fixed band moves (margin `statusbar.js`). Roadmap applies
its stored theme from `app.js` at the end of `<body>`, so a dark choice may flash (unverified).
Palettes, typography and attribute names stay per project.
