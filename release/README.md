# Marimba Thermopile Static Release

This folder is the standalone HTML5 Canvas release. It has no build step,
third-party runtime, or network asset dependency. Open `index.html` directly in
a modern browser, or serve this folder as static files. Its stylesheet and
script are referenced with relative paths.

## Objective and controls

Clear both levels in sequence to power five auxiliary doors using cooling
embers in the percussion amphitheaters.

- **Pointer:** click a node, then click an empty slot.
- **Keyboard:** Tab to the scene, use an arrow key to cycle among nodes/empty
  slots, and press Enter to select or place. Escape clears a selection.
- **Retry stage / R:** restore the current stage's opening layout.
- **Next level:** appears after Level 1 is won.
- **Play again:** appears after final victory and restores the Level 1 opening.
- **Sound on/off:** controls the short synthesized game cues.

## Winning steps

Level 1 starts with the Ember I/Cooling I pair on Rail B. Move Cooling I to
Rail A slot 2, then move Cooling II from Rail C slot 1 to Rail B slot 2. Each
60°C gradient integrates four heat and spends one door charge. When both doors
are powered, choose **Next level**.

Level 2 starts with Rail B powered. Wait through the warning and active
dampener phases for a recovery window, move Cooling III from Rail D slot 2 to
Rail A slot 2, wait for the next recovery, then move Ember III from Rail D
slot 1 to Rail C slot 2. This pairs the remaining target rails and wins the
game. The dampeners allow one placement per recovery; same-charge nodes may
not share a rail.

The collector and scene outlines provide visual feedback. Reduced-motion
preferences skip traveling energy particles. The UI remains playable without
audio and while muted.

## QA state interface

`window.MarimbaThermopile.getSnapshot()` returns a read-only copy of stage,
node positions, hit bounds, charge, completion, result, and timer state for
automated checks. There are no visible debug controls or overlays.

## AI assistance and team changes

AI assistance (Copilot SDK in VS Code) was used to implement the standalone
canvas scene, input handling, test coverage, and this release documentation.
No additional contributor or personnel changes were supplied for this release;
no team-member changes are claimed here.

## Test results

See [TEST_RESULTS.md](./TEST_RESULTS.md) for the recorded clean-folder browser
run and checks not performed.
