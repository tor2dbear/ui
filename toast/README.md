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
  returnFocus: null,        // function () → element: where focus goes after the action, if it was on it
});
toast.show("Copied");                                   // text
toast.show(node, { className: "err", duration: 6000 }); // a node (an icon and two lines), one-off class
toast.show("Removed", { action: { label: "Undo", run: fn } });
toast.show("Saved", { action: { label: "Open", href: url } });   // a link, in a new tab
toast.hide(); toast.isShowing; toast.el; toast.destroy();
```

The slot is `.toast-core` with `.toast-body` (the content) and, with an action, `.toast-action`
(`.has-action` on the slot). Position it in the project's stylesheet. Give `.is-leaving` a
transition for it to go out rather than vanish; with none, it goes at once.

## Decisions, and where they came from

Every one has a test in `tests/toast.test.mjs`.

- **The slot is there from load, empty, as a polite live region.** A region that only appears
  with its first message is not heard (roadmap's toast was silent to screen readers for that
  reason).
- **Revealed before the words are written.** A region that is `display: none` when its text
  changes is not read out (portfolio).
- **In the top layer** (`popover="manual"`), because a modal sheet is, and no z-index is above
  it. Shown again on every message, so something opened in the top layer since (a popover menu)
  does not stand over it (portfolio).
- **Inside the open modal dialog.** Outside it the toast can be seen but not pressed, swiped or
  read out, since the page is inert (portfolio, Margin: "Sync link copied" from Settings). It
  follows dialogs as they open and close, once the task that did it is over, so a step between
  sheet levels (one closes, the next opens in the same task) is seen as where it ends (Margin).
  Moving a showing popover hides it, so it is shown again where it now lives.
- **Without the Popover API** (Safari before 17) it stays on `<body>`: inside a dialog it would be
  clipped by it (Margin).
- **A new message replaces the old and its timer**, and a leave in progress cannot take the new
  one (portfolio's stale-hide bug).
- **Held while a pointer or focus is on it**: a way back must not leave while you reach for it
  (Margin).
- **The action goes with the toast.** Focus, if it was on it, goes where the project says
  (Margin: back to the list), not to the page.
- **Swiped away in its direction, more than sideways**, but not from the action, where a swipe is
  a press (portfolio).

## Left to each project

Wording (and anything to say instead), icons, placement above its own bars, error colours,
a toast kept for the next page load (portfolio's `pending-toast`), and folding several undos into
one (Margin).
