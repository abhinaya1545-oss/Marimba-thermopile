# Marimba Thermopile

A small, self-contained browser puzzle about routing ember and cooling nodes
through a thermopile network to power auxiliary doors.

## Play

Open `index.html` in a modern browser. Level 1 is a single-screen introduction
with acoustic dampeners inactive. Select a cooling node and move it beside an
ember on Rail A or B to harvest heat and power the auxiliary doors.

Use pointer clicks or focus the same node/slot with `Tab` and activate it with
`Enter` or `Space`. Held key state is cleared when the window loses focus.
Level 1 is untimed and has no failure state. Retry anytime with the button or
`R`; either resets the score and node positions to the opening arrangement.
Valid node positions are autosaved in this browser and restored on reload,
including heat progress and powered doors.

## Interaction tests

Run `npm install`, `npx playwright install chromium`, then `npm test`. The
Playwright tests click at the center of rendered object bounds and assert the
score, collector, door, node state, and local save/resume behavior for routes,
near misses, and held-key repeat input.
