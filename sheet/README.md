# sheet-core

One surface, two presentations: an anchored popover on a wide screen, a bottom sheet on a phone.
Built on a modal `<dialog>`, which gives the focus trap, an inert page, the top layer and Escape
for free.

```html
<link rel="stylesheet" href="sheet-core.css">
<dialog id="settings">
  <h2 class="sheet-title">Settings</h2>      <!-- names the dialog; visually hide it if you like -->
  <div class="sheet-body">…</div>            <!-- optional: otherwise the content is wrapped -->
</dialog>
<script src="sheet-core.js"></script>
```

```js
var sheet = SheetCore.create(document.getElementById("settings"), {
  opener: button,                 // aria-expanded/aria-haspopup, toggles on click; null = opened by code
  wireOpener: true,               // false: the project wires the click itself
  phone: "(max-width: 640px)",    // the project's own breakpoint; JS sets .is-sheet / .is-pop
  place: "below-end",             // or "below-start": which end lines up with the opener
  detents: false,                 // true: rests at --sheet-rest, pulls up to --sheet-full
  scrim: true,                    // or an element of your own, or false
  lockScroll: true,               // phone only; or function (on) {} for a page whose scroller is not <html>
  closeButton: false,             // ✕ in the head: shown on a phone; in a popover, out of sight until focused
  strings: { close: "Close", back: function (title) { return "Back to " + title; } },
  returnFocus: null,              // function (opener) → element; default: the opener
  onOpen: function () {},         // before it shows: draw or refresh the content
  onClose: function (reason) {},  // escape | scrim | drag | button | opener | scrolled | api | replaced | level | destroy
});
sheet.open(); sheet.close(); sheet.isOpen; sheet.refit();
sheet.openFrom(parent);           // one level down from the open sheet `parent` (see Levels)
sheet.back(); sheet.level;        // back up; "down" or "top"
sheet.destroy();                  // undoes create(): listeners, head, scrim, classes
SheetCore.closeAll(); SheetCore.current;
```

The dialog also fires `sheet:open` and `sheet:close` (`event.detail.reason`), for a page whose
other parts need to know.

## Styling

Structure is in `sheet-core.css`; everything visible is a custom property on the dialog:
`--sheet-bg`, `--sheet-fg`, `--sheet-line`, `--sheet-shadow`, `--sheet-radius`,
`--sheet-radius-bottom`, `--sheet-width`, `--sheet-gap`, `--sheet-rest`, `--sheet-full`,
`--sheet-scrim`, `--sheet-duration`, `--sheet-ease`. The scrim's opacity follows a drag through
`--sheet-drag` (0 in place, 1 gone). State classes: `.is-sheet`, `.is-pop`, `.is-expanded`,
`.is-flipped`, `.is-dragging`, `.is-settling`, `.is-closing`, `.is-pulling`, `.scrolled`; a step
between levels sets `[data-level="down" | "back"]`, and the way back is `.sheet-back` in the head.

`--sheet-rest` and `--sheet-full` live only in the stylesheet: the script resolves them where
they apply, so `dvh`, `rem` and `calc()` all work and the numbers are never written twice.

## Decisions, and where they came from

Each one was paid for on a device in one of the projects. Those marked *(untested)* have no
test in `tests/sheet.test.mjs` yet; every other one does.

- **One at a time.** Opening a sheet closes the one that is open. Stacked sheets were a bug in
  every project that had them (roadmap: "S/P/A/L stacks a second sheet on the first, and one
  Escape takes them both").
- **Crossing the breakpoint changes the shape, not the state.** A phone on its side is wider than
  any of the projects' breakpoints; closing would lose what you were doing (Margin re-placed,
  roadmap closed; Margin's is kept).
- **Focus on the sheet, not its first control** — otherwise it opens with a focus ring around
  something nobody chose, and a field raises the keyboard (Margin, roadmap).
- **A tap outside is decided by coordinates**, because a tap in the dialog's own padding also
  targets the dialog (Margin).
- **The scrim is a real element.** `::backdrop` takes a theme change late on iOS (portfolio) and
  saw no custom properties before iOS 17.4 (Margin).
- **Speed counts.** Down past a quarter of the height (at most 120px), or a short flick, closes; a
  finger moving back up at the lift has changed its mind; one that paused 80ms threw nothing
  (Margin; the 120px cap from portfolio).
- **One pull.** At the top of the content, a pull carries on into the sheet without lifting, with
  no rubber band on the body: iOS will not let a begun scroll be cancelled, but its moves keep
  coming (Margin, roadmap).
- **The grip is the whole top band**, not the 5px pill — measured on iOS, the pill left most of
  the band to the page's own pull-to-refresh (roadmap).
- **With detents, the resting body does not pan but still pinch-zooms**, so magnification works
  for those who need it (portfolio). It scrolls once pulled up.
- **A spring back keeps the scroll.** Only a sheet brought down from full height to rest starts its
  content again from the top; a short drag that springs back leaves it where it was (Margin;
  caught by Codex when Margin moved over).
- **No full-height rest for short content** — it would rest as a near-empty full screen
  (portfolio).
- **A drag that moved never ends in a click**; only after a pointer up, since a cancel makes no
  click (portfolio).
- **A pointer capture is released on close**, or every pointerdown after the next opening is
  refused (portfolio) *(untested)*. And only the dialog's own capture loss counts as a cancel:
  taking capture from the element under the finger fires the same event (every drag test fails
  without it).
- **A stale exit cannot close a reopening** (portfolio's `openGeneration`), and the native
  `close` event, which arrives as a task of its own, is ignored once the dialog is open again
  (Margin) *(the second is untested)*. The exit ends on its own transitions only, `translate`
  and `opacity`: a height settling or a theme's colour change must not end it early.
- **A drag owns the sheet's size.** Nothing re-places a sheet while a finger is on it, or the
  stylesheet's rest height caps a sheet being pulled up until the finger lifts.
- **`translate` animates entering and leaving, `transform` belongs to the drag**, so the two
  compose (Margin).
- **The home indicator's room is padding inside the sheet**, not a gap under it (Margin).
- **A popover flips above a control low in the window** rather than being capped to a sliver
  (roadmap). In the top layer nothing clips it but the window, so roadmap's clip-box walk is not
  needed here.

## Levels

A step into something (Margin: Settings → Statistics) is a sheet of its own, opened with
`next.openFrom(parent)`. The level above closes with the reason `level`, and the one below:

- **hangs from the same control** and keeps it expanded: a popover stays where it was, and a
  control that collapsed and expanded again on the way would be announced twice;
- **keeps the sheet's height** on a phone (`--sheet-held`, never past `--sheet-rest`): a height
  belongs to the sheet, not to the level in it, as a navigation sheet in iOS keeps its height. A
  turned phone, whose limit is lower, keeps the ✕ on the screen;
- **does not rise again**: only what it holds comes in, from the side the step went to;
- **has a way back**: `.sheet-back` in the head, named by `strings.back(title)` after the level
  above, which comes back scrolled where it was. On a phone a swipe right does the same: the
  content follows the finger and the frame stays, unless what is under the finger scrolls
  sideways itself; a second finger cancels it (Margin).

Opened on its own (`open()`), a former level is a top level again; closed any way but a step, it
forgets the level above. Not yet with detents: a resting sheet with detents gives its body to the
drag, so it offers no swipe back, and pulled down below its held height it does not follow the
finger all the way. No project has a level with detents. Roadmap re-titles one surface
in place instead of opening another; that model is not here yet.

## What being modal means

The dialog is modal in both presentations, which is what makes the shape change on a turned
phone cheap and gives the focus trap. It also means, while it is open:

- **The rest of the page is inert.** A click on a link behind a popover only closes the popover;
  the control that opened it cannot be pressed again until the exit has finished (about 0.3s).
- **Anything the page shows on top must live inside the dialog** to be pressed or read by a
  screen reader — a toast, for instance. `SheetCore.current.el` is the open dialog to put it in.
- **The page still scrolls under a popover** (a modal dialog does not stop it); the popover
  follows its control. Under a sheet the page is locked.
- **A sheet needs a visible way out** for screen-reader and switch users, whose only other one
  is the system's escape gesture: use `closeButton: true` unless the sheet has its own.

## Not yet

Keyboard avoidance is in roadmap, and comes in when a second project needs it here. So does
roadmap's level model: one surface re-titled in place.
