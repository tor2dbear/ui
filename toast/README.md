# toast-core

One line at the edge that says what was done, now and then with a way back. The core owns where
it lives and when it goes; the project owns the words, any icon, where it stands and how it looks.

```html
<link rel="stylesheet" href="toast-core.css">
<script src="toast-core.js"></script>
```

```js
var toast = ToastCore.create({
  el: null,                 // an element of your own for the slot; default: one made and put on <body>
  className: "toast",       // added to the slot
  duration: 5000,           // ms a message stands
  actionDuration: 8000,     // ms a message with an action stands
  swipe: "down",            // "up" for a toast at the top; false for none
  returnFocus: null,        // function () → element: where focus goes after the action, if it was on it;
                            // default, and whenever that element is inert: the open modal dialog
});
toast.show("Copied");                                   // text
toast.show(node, { className: "err", duration: 6000 }); // a node (an icon and two lines), one-off class
toast.show("Removed", { action: { label: "Undo", run: fn } });
toast.show("Saved", { action: { label: "Open", href: url } });   // a link, in a new tab
toast.show("Added", { action: { label: "Show", run: fn } })      // → a promise: true once written,
  .then(function (written) { if (written) toast.el.querySelector(".toast-action").focus(); }); // false if superseded
toast.hide(); toast.isShowing; toast.el; toast.destroy();
```

The slot is `.toast-core` with `.toast-body` (the content) and, with an action, `.toast-action`
(`.has-action` on the slot). Position it in the project's stylesheet; the core's rules are all
inside `:where()`, so the project's win in any load order – all but one: a hidden toast is
`display: none !important`, since a `display` on the project's class would otherwise keep it on
screen. Give `.is-leaving` a transition or an
animation for it to go out rather than vanish; with none, it goes at once. A toast on screen that
is moved (into a sheet that opens, back to `<body>` when it closes) is put back in the page, which
plays its entrance again; it carries `.is-moved` until it is hidden, so give `.is-moved` no entrance
(`animation: none`, or `transition: none` where `@starting-style` does it).

A toast that was not already showing where it stands is shown empty and written two frames
later, so `show()` does not put the words in the page at once (see below); what needs them – focus
on the action after a keyboard flow – waits for the promise it returns. In a tab in the
background no frame comes, so the words and the promise wait until it is in front again. A message while one
is showing is written at once. An action's `href` must be `http(s)` or relative; anything else
gives no action.

## Decisions, and where they came from

Every one has a test in `tests/toast.test.mjs`.

- **The words go into a region the accessibility tree already has.** A region that appears with
  its words in it – created with them (roadmap's toast, silent to screen readers), or revealed and
  written in one task (portfolio's) – is not reliably read out. So a toast that was not showing
  where it stands is revealed empty and written two frames later; the test asks the browser's
  accessibility tree, not the DOM. *(What VoiceOver and NVDA say is not verified here.)*
- **In the top layer** (`popover="manual"`), because a modal sheet is, and no z-index is above
  it. Shown again on every message, so something opened in the top layer since (a popover menu)
  does not stand over it (portfolio).
- **Inside the modal dialog on top.** Outside it the toast can be seen but not pressed, swiped or
  read out, since the page is inert (portfolio, Margin: "Sync link copied" from Settings). That
  includes a sheet on its way out, which is still modal until its exit ends: the commonest toast
  confirms a choice made in the very sheet that is closing. On top means opened last, not last in
  the document. It follows dialogs as they open and close, once the task that did it is over, so
  a step between sheet levels (one closes, the next opens in the same task) is seen as where it
  ends (Margin); and a dialog removed from the page with the toast in it does not take it along.
  Moving a showing popover hides it, so it is shown again where it now lives.
- **Without the Popover API** (Safari 15.4–16, with dialogs but no popovers) it still moves into the
  open modal dialog: on `<body>` it would be behind it, inert and unheard. Inside it is in the
  dialog's own layer: seen, pressed and read out while the dialog is at rest. While the dialog moves
  – opening, closing, dragged – its transform makes it the toast's containing block, so the toast
  moves and is clipped with it, and can be off screen for that moment (as it was, behind the sheet,
  before). Where `:modal` is missing too (Safari 15.4–15.5) an open dialog is taken as modal.
  Portfolio's toast hosted this way; Margin's kept to `<body>` and was unseen under an open sheet.
- **A new message replaces the old and its timer**, and a leave in progress cannot take the new
  one (portfolio's stale-hide bug).
- **Held while a pointer or focus is on it**, a new message too: a way back must not leave while
  you reach for it (Margin).
- **The action goes with the toast.** Focus, if it was on it, goes where the project says
  (Margin: back to the list), or to the open dialog – never out to an inert page. On a new
  message it moves to the new action (Margin's undo after undo).
- **Moved while on screen, it says so** (`.is-moved`): a node put back in the page starts its CSS
  animations and `@starting-style` over, so the toast flickered as the sheet it lived in closed
  (portfolio on an iPhone; Margin the same).
- **A leave ends on the toast's own animations**, not one on something inside it, and at the
  latest when they should have ended.
- **Swiped away in its direction, more than sideways**, but not from the action, where a swipe is
  a press (portfolio).

## Left to each project

Wording (and anything to say instead), icons, placement above its own bars, error colours,
a toast kept for the next page load (portfolio's `pending-toast`), and folding several undos into
one (Margin).
