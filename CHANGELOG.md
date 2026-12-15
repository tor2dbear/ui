# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `sheet/`: sheet-core, one surface in two presentations — an anchored popover on a wide screen,
  a bottom sheet on a phone — built on a modal `<dialog>`. Drag to close with speed, optional
  rest/full detents, the one-pull handoff from content to sheet, flip-and-cap placement, focus
  in and back, a real scrim element, and a shape change instead of a close when the window
  crosses the breakpoint.
- `scripts/vendor.mjs`: copies a component into a project with a manifest, and checks that a
  vendored copy is unchanged.

[Unreleased]: https://github.com/tor2dbear/ui/commits/main
