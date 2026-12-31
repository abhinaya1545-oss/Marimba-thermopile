# Marimba Thermopile

A small, self-contained browser puzzle about routing ember and cooling nodes
through a thermopile network to power auxiliary doors.

## Play

Open `index.html` in a modern browser. Level 1 is a single-screen introduction
with acoustic dampeners inactive. Pair an 80 C ember with a 20 C cooling node:
the 60 C gradient integrates four heat into the collector. Each door charge is
spent once and remains spent if nodes are moved afterward.

Use pointer clicks or focus the same node/slot with `Tab` and activate it with
`Enter` or `Space`. Held key state is cleared when the window loses focus.
Level 1 is untimed and has no failure state. Retry anytime with the button or
`R`; either resets the score and node positions to the opening arrangement.
Valid node positions are autosaved in this browser and restored on reload,
including integrated heat and spent door charges.

After the tutorial win, **Next level** unlocks Level 2: route six nodes across
four rails to power three doors. Its acoustic dampeners block moves except
during a timed recovery window. Each cycle gives a 2.2-second warning, a
3-second active dampener interval, then a 1.8-second recovery window that
allows one move. The visible meter counts down each phase; a successful move
ends recovery immediately. Level and node positions autosave, while phase and
selection reset on reload. Shared placement controls and the one-charge-per-
rail rule are unchanged. The **Retry level** button or `R` restarts only the
current stage; **Play again** returns to the Level 1 opening.

Short, original Web Audio cues distinguish a valid move, a dampener warning,
and stage completion. Sound starts only after user input. **Sound on/off**
mutes gameplay cues; the collector animation, warning light/meter, success
outline, and result panel keep each event visible when muted. Reduced-motion
preferences suppress the traveling energy animation.

Level 1 completion exposes **Next level**; clearing Level 2 shows the final
victory. Level 2's **Check final clearance** button shows a loss panel with the
first unmet condition. Buttons support pointer and keyboard activation.
**Retry level** or `R` restores the current-stage opening, while **Play again**
resets both stages to the original Level 1 layout.

## Interaction tests

Run `npm install`, `npx playwright install chromium`, then `npm test`. The
Playwright tests click at the center of rendered object bounds and assert the
score, collector, doors, node state, level progression, warning/active/recovery
timing boundaries, incomplete and completed final clearance, retry behavior,
audio cue separation and a fully muted two-stage run, one-time door charges,
local save/resume, routes, near misses, and held-key repeat input.

The latest recorded run is available in [TEST_RESULTS.md](TEST_RESULTS.md).
