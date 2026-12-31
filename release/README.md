# Marimba Thermopile — Static Release

This release is a self-contained, dependency-free HTML5 Canvas game. Keep
`index.html`, `style.css`, and `game.js` together; the page references both
assets by relative path, so the complete `release` folder can be copied to any
location and opened from `index.html`. No build step or network access is
required.

## Controls

- Pointer: click a thermal node to select it, then click an empty slot.
- Keyboard: focus the canvas, use arrow keys to highlight an object, then press
  Enter or Space to select/place. Tab to the buttons for Next level, Retry,
  Check final clearance, and Play again.
- `R`: restart only the current level. Level 2 retry preserves the tutorial
  clear. Play again resets both levels.
- Sound on/off: mute the short original action, warning, and completion cues.
  Audio starts after the first user gesture; visual feedback remains available
  while muted.

## Winning steps

1. Level 1: move Cooling I from Rail B to the empty lower slot on Rail A.
   Move Cooling II from Rail C to the lower slot on Rail B. This charges both
   tutorial doors and reveals Next level.
2. Level 2: wait for a recovery window. Move Cooling III from Rail D to the
   lower slot on Rail A. In the next recovery window, move Ember III from Rail D
   to the lower slot on Rail C. B has its pair at the opening. The final board
   powers A, B, and C without a duplicate charge on a rail.
3. Level 2 repeats the 2.2s warning, 3s active, 1.8s recovery cycle. It allows
   one successful move per recovery; invalid moves do not consume the window.

The scene is rendered by Canvas 2D. Sprite hit rectangles and empty-slot hit
rectangles are the same geometry used for painting; invalid collisions are
rejected and shown in the HUD/scene. State, score/heat, selection, collision
rules, dampener phase, and stage results are explicit JavaScript variables.
Progress autosaves in browser localStorage.

## Verification

From the repository root, install the development dependencies and Chromium
once, then run `npm test`. The release interaction tests open
`release/index.html` directly, clear local storage, and exercise the copied
folder without root-page asset dependencies.

## AI assistance and team changes

AI assistance (Copilot) was used to draft implementation and test changes.
The game requirements and review direction came from the user; test results
below are from the actual local Playwright run. No external team/member changes
or team-specific integrations were supplied or are claimed by this release.

## Open issues / unrun checks

- Touch and other physical-device input have not been tested on hardware.
- Screen-reader and other assistive-technology testing remains open; keyboard
  controls and live status text are included, but Canvas scene semantics are
  limited.
- Only Chromium is covered by the local automated run; Firefox and Safari are
  untested.
- Audio synthesis was exercised in browser automation, but speaker quality and
  device-specific audio policy were not assessed.