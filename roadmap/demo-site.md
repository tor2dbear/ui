---
title: "Demo site: a page per core, at ui.tor2dbear.com"
status: done
updated: 2027-01-01
tags: [demo, site]
---

The cores were tried on a phone only after they were released and vendored: the toast's flicker as
a sheet closed was found on an iPhone in portfolio, with the PR in two projects already open. A page
per core, served from this repository, gives every branch a preview to try first – and shows a
stranger what the cores do without reading a test.

Not Storybook: no build, no framework, a second toolchain to keep for two cores. The demo is plain
pages on the cores as they are, in the demo's own look.

## Delivered

- `index.html` and `demo/sheet.html`, `demo/toast.html`, with `demo/demo.css` as the demo's look
  (light and dark).
- Served from the repository root by a static-assets Worker (`wrangler.jsonc`, `ui.tor2dbear.com`),
  with `scripts/check-served.mjs` holding what may be published.
- `tests/demo.test.mjs`: what is served, and each page driven on phone and desktop.
- Left to Torbjörn: connecting the repository to Workers Builds in Cloudflare (build command
  `npm run build`, deploy command `npm run deploy`, branch builds `npm run versions:upload`).
