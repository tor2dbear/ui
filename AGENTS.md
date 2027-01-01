# AGENTS.md — ui

> **Shared rules:** this repo follows the tor2dbear shared rules, vendored in
> [`.shared/`](.shared/AGENTS.md). Read `.shared/AGENTS.md` first; this file adds what is
> particular to ui, and `## Local deviations` at the end says where it differs.

Shared UI cores for the tor2dbear projects. Not a design system and not a framework: the
parts of a component that are the same everywhere and hard to get right — the shell, the
physics, the placement — with what is in it, how it looks and what it means to the page left
to each project. Read [`README.md`](README.md) first.

## Principles

- **A core, not a component.** It owns behaviour that a real device decided, and nothing a
  project would style or word differently. Looks come from custom properties, words from
  `strings`, app meaning from events and callbacks.
- **Every option is a cost.** Each one doubles what has to be tested. An option is added when
  two projects need different behaviour, not when one might.
- **A device finding is a test.** A rule in the code that exists because of an iPhone has a
  Playwright test with real touch input (CDP) that fails without it, and a line in the
  component's README saying which device and what it did.
- **Loads everywhere.** A classic script that sets one global (`window.SheetCore`,
  `window.ToastCore`), plus a `.mjs` wrapper. The projects load scripts by Hugo concat, from `file://` and as modules.
- **No build step, no dependencies at run time.** What is in `sheet/` or `toast/` is what is
  vendored. One core may know another by its events and the DOM it leaves (the toast finds an
  open modal dialog), never by requiring it.

## How projects get it

`node scripts/vendor.mjs <sheet|toast> <dir>` copies the committed files with a `MANIFEST.json` (version
and source commit) and a `check.mjs` that knows which files to expect.
The project runs `node <dir>/check.mjs` in its gate, so a copy edited in place fails there. A
release of this repo reaches each project as a pull request of its own, where that project's
tests decide. A change one project needs is made here.

## Releases

A release PR (`Release X.Y.Z`) is tagged and released by CI when it merges: `.github/workflows/check.yml`
calls the shared `release` workflow after the tests, since nothing here is deployed. Then each project
that needs the change vendors it in a pull request of its own.

## Tests

`npm test`: Playwright in Chromium, through `tests/fixture.html`. Touch goes through
`Input.dispatchTouchEvent`, so what scrolls is the browser's decision, not the test's. Pages ask
for reduced motion unless a test is about the motion.

## The demo site

`ui.tor2dbear.com` shows each core at work: `index.html` and a page per core in `demo/`, built on
the cores as they are in this repository – so a branch's preview is the place to try a change on a
phone before it is released. The pages' look is `demo/demo.css`, the demo's own, as a project's
would be. A page that breaks with a core is a core that changed its contract: `tests/demo.test.mjs`
drives each page on phone and desktop. A new core gets a page here and a card on the front page.

What is served is the boundary. The Worker serves the repository root minus `.assetsignore`, and
`scripts/check-served.mjs` requires every file to be served on purpose (`SERVED`) or excluded – in
the gate (`npm run check`) and before every deploy (`predeploy`, `preversions:upload`). A change to
`.assetsignore`, `SERVED`, the check or `wrangler.jsonc` gets a security review.

## Local deviations

- **The product is not what is deployed** (`.shared/rules/cloudflare.md`,
  `.shared/rules/new-project.md`): the cores are files vendored into other repos, and a release
  follows the tests, not a deploy (see Releases). What Cloudflare serves is only the demo site.
  Scaffolded by hand, since `new-project` makes a deployed Vite app.
- **Workers Builds runs `npm run deploy` / `npm run versions:upload`** (`.shared/rules/cloudflare.md`
  says `npx wrangler …`): the npm scripts are how `predeploy` / `preversions:upload` reach the
  served-files check before every deploy, as in etapp-site. The build command is `npm run build`,
  the same check, so a deploy command set to `npx wrangler deploy` by mistake is still guarded.
- **Puck frontmatter** (`.shared/rules/roadmap.md`): not validated in the gate yet.
