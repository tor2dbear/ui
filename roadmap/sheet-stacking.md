---
title: "Sheet: a layer above a sheet (roadmap's palette and help)"
status: later
updated: 2026-12-15
tags: [sheet]
---

sheet-core is one-at-a-time, which every project's stacked sheets were a bug in. But roadmap
opens its palette (⌘K) over a sheet and help over the palette on purpose, with its own inert
layer stack (`app.js:2871-2937`). Before roadmap can move onto sheet-core: a way for a second
modal dialog to stand above the sheet without closing it — or the palette and help as plain
modal dialogs, which the top layer already stacks.
