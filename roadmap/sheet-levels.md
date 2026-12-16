---
title: "Sheet: levels with a way back"
status: done
updated: 2026-12-16
tags: [sheet]
---

Margin steps from Settings into Statistics and back, with swipe-back, the parent's scroll
restored and the height held across levels; roadmap re-titles one surface in place, with the
dialog's name following the level. Neither is in sheet-core yet. Bring it in when the second
project that needs it moves over, merging the two: one surface whose content is pushed, the name
following (roadmap), the height held and the scroll restored (Margin).

## Delivered

Margin's model, as Margin moves onto sheet-core: `openFrom(parent)` opens another sheet one level
down, hung from the same control and kept expanded, at the height the sheet had (`--sheet-held`,
clamped to `--sheet-rest`), without rising again; `.sheet-back` and a swipe right return to the
level above where it was scrolled (`tests/levels.test.mjs`, each rule sabotage-checked).

Left out on purpose: roadmap's model — one surface re-titled in place — is not merged in. It comes
when roadmap moves over, and needs `sheet-stacking` first; the two may then share the way back
and the swipe.
