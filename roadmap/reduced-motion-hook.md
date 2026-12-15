---
title: "Sheet: honour a site's own reduced-motion switch"
status: later
updated: 2026-12-15
tags: [sheet, motion]
---

sheet-core asks `prefers-reduced-motion` only. Portfolio has its own switch
(`data-effect-reduced-motion`, `style.css:942`), which the core does not see: the exit still
ends through its fallback, but a drag's settle animates. A `reducedMotion: () => boolean`
option, or reading a documented attribute, would cover it.
