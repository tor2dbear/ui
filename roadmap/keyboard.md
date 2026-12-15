---
title: "Keyboard: the typing guard, chords and a help list from one table"
status: later
updated: 2026-12-15
tags: [keyboard, a11y]
---

The "typing in a field" guard exists three times (roadmap `isTyping`, portfolio
`isTypingTarget`, margin's `closest(...)`); none checks `e.isComposing`, so IME input can fire
commands (unverified). Chords exist in portfolio (900ms) and roadmap (1200ms); help from a table
in roadmap. Core: the guard (typing, IME, repeat, modifiers, an open sheet), chord prefix with
timeout, a help list rendered from the bindings. When: margin gets `?` help.
