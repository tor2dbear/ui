---
title: "Roving focus for menus, tabs and listboxes"
status: later
updated: 2026-12-15
tags: [a11y, keyboard]
---

margin's jump menu has `role=menu`, menuitems and arrows/Home/End (`app.js:4589`). roadmap's
workspace menu has `role="menu"` with plain buttons and no arrows (`app.js:11224`); portfolio
`tabs.js` and roadmap's detail tabs have no arrow keys, `aria-controls` or `tabpanel`. One APG
keyboard helper would serve all three. When: a second project's menu or tabs get fixed.
