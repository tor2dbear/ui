# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A demo site, ui.tor2dbear.com: a page per core to try on a phone and a computer, with a preview of each branch before a release.

## [0.5.0] — 2027-01-01

A toast moved while on screen says so, so it does not flicker as a sheet opens or closes.

### Added

- Toast: `.is-moved` on a toast moved while it is on screen (into a sheet that opens, out of one that closes), so a project can leave out its entrance there instead of playing it again as a flicker.

## [0.4.1] — 2027-01-01

The toast lives in an open sheet in older Safari too.

### Fixed

- Toast: in browsers with dialogs but no Popover API (Safari 15.4–16) a toast shown while a modal sheet is open lives inside it, as it does elsewhere, rather than behind it where it could not be seen, pressed or heard.

## [0.4.0] — 2027-01-01

The toast says when its words are in, so a project can focus its action after a keyboard flow.

### Added

- Toast: `show()` returns a promise that settles `true` once the words and the action are in the page, or `false` if another message or a hide came first – for focusing the action after a keyboard flow, now that the words arrive two frames after a toast comes out.

## [0.3.0] — 2027-01-01

A second core: toast-core, one line at the edge that says what was done, heard by a screen reader and never under a sheet.

### Added

- `toast/`: toast-core, one line at the edge that says what was done. A polite live region from load, so it is heard; in the top layer and inside whatever modal dialog is open, so it is never under a sheet or inert; a new message replaces the old and its timer; held while a pointer or focus is on it; one optional action (a button or a link) with a longer time; swiped away in the direction the project chooses.

## [0.2.1] — 2026-12-16

A sheet that springs back keeps where it was scrolled.

### Fixed

- A sheet dragged a little by its head and let go springs back where its content was scrolled, instead of jumping to the top. Only a sheet with detents brought down from full height starts again from its top.

## [0.2.0] — 2026-12-16

Levels: a step into a sheet of its own with a way back, from Margin, which moves onto the core with this release.

### Added

- Levels in a sheet: `openFrom(parent)` opens a sheet one level down, under the same control and at the same height, with a way back that returns to where the level above was scrolled – a button in the head, or a swipe right on a phone.

## [0.1.0] — 2026-12-15

The first shared core: one surface that is a popover on a wide screen and a bottom sheet on a phone, drawn from the sheets in Margin, portfolio and roadmap. Portfolio's settings panel is its first user.

### Added

- `sheet/`: sheet-core, one surface in two presentations — an anchored popover on a wide screen,
  a bottom sheet on a phone — built on a modal `<dialog>`. Drag to close with speed, optional
  rest/full detents, the one-pull handoff from content to sheet, flip-and-cap placement, focus
  in and back, a real scrim element, and a shape change instead of a close when the window
  crosses the breakpoint.
- `scripts/vendor.mjs`: copies a component into a project with a manifest, and checks that a
  vendored copy is unchanged.

[Unreleased]: https://github.com/tor2dbear/ui/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/tor2dbear/ui/releases/tag/v0.5.0
[0.4.1]: https://github.com/tor2dbear/ui/releases/tag/v0.4.1
[0.4.0]: https://github.com/tor2dbear/ui/releases/tag/v0.4.0
[0.3.0]: https://github.com/tor2dbear/ui/releases/tag/v0.3.0
[0.2.1]: https://github.com/tor2dbear/ui/releases/tag/v0.2.1
[0.2.0]: https://github.com/tor2dbear/ui/releases/tag/v0.2.0
[0.1.0]: https://github.com/tor2dbear/ui/releases/tag/v0.1.0
