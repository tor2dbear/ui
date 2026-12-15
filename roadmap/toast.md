---
title: "Toast: one announcer, above any sheet"
status: next
updated: 2026-12-15
tags: [toast, a11y]
---

Three projects show toasts, each its own way, and two have live bugs portfolio has already
solved:

- **roadmap** creates its toast lazily with no `role="status"` / `aria-live`
  (`app.js:10968`), so a screen reader never hears "Synced" or a commit receipt; its
  `bottom: 22px` ignores the home indicator (`styles.css:1415`).
- **margin**'s `#toast` sits on `<body>` after the dialogs (`public/app/index.html:360`), so
  a toast fired from inside a sheet ("sync link copied", "code copied") is likely under the
  top layer and inert — the bug portfolio fixed by hosting the toast in `SheetCore.current.el`.

Core: a slot that exists from load with `role=status`; a host that follows the open sheet;
top-layer promotion; supersede/timer logic; one optional action (margin's link or button, with
a longer timeout); width (`max-content`, roadmap's "half the viewport" fix), balance and
safe-area through custom properties. Stays per project: wording, icons, error styling.
Most mature today: portfolio `assets/js/toast.js`.
