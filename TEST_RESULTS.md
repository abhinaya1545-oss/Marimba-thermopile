# G1421 Stage Verification

Run date: 2026-12-31
Command: `npm test`
Environment: Playwright Chromium, desktop viewport plus 390x844 mobile viewport, fake dampener clock

## Actual results

- 11 Playwright tests passed.
- Level 1 starts in its original single-screen opening layout.
- Pointer and keyboard placement completed Level 1 and unlocked Level 2.
- Level 1 reset by `R`, the Retry button, and Play again restored the tutorial layout and stage state.
- Level 2 opened only after the tutorial win.
- Dampener warning and active boundaries blocked pointer/keyboard placement.
- Recovery-window placement moved Cooling III and Ember III onto powered rails.
- Identically charged Rail A/Collision cases were rejected without credit.
- Near-miss pointer clicks outside rendered sprite bounds did not move or credit nodes.
- Held Enter did not repeat a placement or double-credit a move.
- The loss result showed the exact stranded-node reason and remained a single result panel.
- Level 2 Retry restored the opening layout and kept Level 1 cleared.
- Final victory restored by Play again: the Level 1 layout, idle state, and both stage flags returned to their opening values.
- Muted and reduced-motion runs retained visible success, warning, and completion feedback.
- Three restart paths were exercised: `R`, the Reset/Retry button, and result-panel Play again.

## Unrun checks

- Real-device/touch hardware testing was not run.
- Screen-reader/assistive-technology testing was not run.
- Safari, Firefox, and other browser engines were not run.
- Physical speaker/audio-output quality was not assessed.
