---
title: "Toast: one announcer, above any sheet"
status: done
updated: 2027-01-01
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

## Delivered

`toast/`: toast-core, from all three. The slot from load as a polite live region, revealed
before its words; the top layer, shown again on every message; hosted in whatever modal dialog
is open (Margin's observer, not portfolio's `sheet:close`, so it follows any dialog and a level
step); without the Popover API on `<body>`; supersede and a guarded leave; held under a pointer
or focus; one action (button or link) that takes the toast with it and hands focus back; a
swipe in a chosen direction. 19 tests, each rule sabotage-checked.

Since then, in the projects: both live bugs above were fixed in place before this (roadmap #70,
margin #166). Moving the three onto the core is a pull request each. Left out on purpose: safe-area
and placement stay in each project's stylesheet, since the three stand in three different places.

## Sedan dess

2027-01-01: without the Popover API the toast no longer stays on `<body>`. Under an open modal dialog it was
behind it, inert and unheard (Codex on portfolio#339); now it lives inside the dialog as it does with
popovers, and `:modal` is guarded for the Safari versions that lack it (toast/README.md).
