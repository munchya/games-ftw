# Peak Season

A ski resort tycoon on real mountains. This is stage 1: Kopaonik, lifts, slopes and guests. Money, the village,
transport, seasons, saved games and three more mountains come later
([design](../../docs/superpowers/specs/2026-12-26-ski-resort-design.md)).

## How to play

- Pick a lift and click its two ends. The first one has to start in the orange circle around the village.
- Pick **Slope** and click your way down from the top of a lift. Its steepest part gives it a color: green, blue, red or
  black. Purple is too steep. Going around makes it easier.
- Ends snap to lifts and slopes nearby. Slopes can also join, cross or branch off each other.
- Beginners need green or blue slopes. Everyone dislikes long queues and wants variety.
- Click a lift, a slope or a guest to learn more.

Drag to move, right-drag to turn, scroll to zoom. Space pauses, Escape cancels, Backspace undoes a point, Enter
finishes a slope.

## Code

- `src/data`: every number, and the height files
- `src/sim`: the rules, in meters, with no drawing or browser code
- `src/view`: the 3D mountain and everything on it
- `src/ui`: tools, popups and snapping
- `tools/fetch-terrain.mjs`: makes the height files

## Credits

Kopaonik's heights come from EU-DEM, produced using Copernicus data and information funded by the European Union, through
Mapzen's terrain tiles. The heights were smoothed and made smaller. This game is not connected to the real resort.
