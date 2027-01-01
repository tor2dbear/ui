# ui

Shared UI cores for the tor2dbear projects, vendored into each one. Try them at
[ui.tor2dbear.com](https://ui.tor2dbear.com), on a phone too.

| Core | What it is | Used by |
| --- | --- | --- |
| [`sheet/`](sheet/README.md) | One surface, two presentations: an anchored popover on a wide screen, a bottom sheet on a phone. | portfolio, Margin |
| [`toast/`](toast/README.md) | One line at the edge that says what was done: a live region from load, above and inside any open sheet, with one action and a swipe away. | portfolio, Margin |

```bash
npm test                                  # the browser suite
node scripts/vendor.mjs sheet ../portfolio/assets/vendor/sheet
node scripts/vendor.mjs toast ../margin/public/vendor/toast
```

Why this exists, and what it deliberately leaves to each project: [`AGENTS.md`](AGENTS.md).
