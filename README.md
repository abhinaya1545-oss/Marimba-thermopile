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

After the tutorial win, **Next level** unlocks Level 2: route six nodes across
four rails to power three doors. Its acoustic dampeners block moves except
during the off-beat. Advance the pulse through on-beat and dampener to open a
one-move window; each successful move closes that window. Level and node
positions autosave. The off-beat rule is saved separately from node positions
and applies only to Level 2; pulse phase and selection reset on reload. Shared
placement controls and the one-charge-per-rail rule are unchanged.

## Interaction tests

Run `npm install`, `npx playwright install chromium`, then `npm test`. The
Playwright tests click at the center of rendered object bounds and assert the
score, collector, doors, node state, level progression, dampener windows, and
local save/resume behavior for routes, near misses, and held-key repeat input.
