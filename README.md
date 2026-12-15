# ui

Shared UI cores for the tor2dbear projects, vendored into each one.

| Core | What it is | Used by |
| --- | --- | --- |
| [`sheet/`](sheet/README.md) | One surface, two presentations: an anchored popover on a wide screen, a bottom sheet on a phone. | portfolio (first) |

```bash
npm test                                  # the browser suite
node scripts/vendor.mjs sheet ../portfolio/assets/vendor/sheet
```

Why this exists, and what it deliberately leaves to each project: [`AGENTS.md`](AGENTS.md).
