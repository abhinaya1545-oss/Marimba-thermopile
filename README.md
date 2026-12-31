# Marimba Thermopile

A small, self-contained browser puzzle about routing ember and cooling nodes
through a thermopile network to power auxiliary doors.

## Play

Open `index.html` in a modern browser. Select a node, advance the acoustic
pulse to the off-beat, then move it to an empty rail slot. Each move spends
that off-beat; two identically charged nodes cannot share a rail. Pair ember
and cooling nodes on rails A and B to fill the thermal collector.

Use pointer clicks or focus the same node/slot with `Tab` and activate it with
`Enter` or `Space`. Those keys also operate the pulse and reset controls. Held
key state is cleared when the window loses focus. Use **Reset layout** to
restore the opening arrangement.

## Interaction tests

Run `npm install`, `npx playwright install chromium`, then `npm test`. The
Playwright tests click at the center of rendered object bounds and assert the
collector, door, and node state attributes for successful routes, near misses,
and held-key repeat input.
