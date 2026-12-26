# Midnight Kitchen

A small 3D tower defense game for the browser. It is midnight, and bugs are following a trail of
spilled syrup to the last slice of cake. Stop them with toothpicks, popcorn, ice and chili.

**Play it: https://munchya.github.io/games-ftw/**

## How to play

- Click a free tile beside the syrup and pick a tower. Click a tower to upgrade or sell it.
- Each bug that reaches the cake eats one of its 20 bites. The rat eats five.
- Bugs come down either of two trails, or both, at random. The entrance lights up when a wave starts.
- The wooden board gives towers 20% more range. The hot stove gives 25% more damage but melts ice.
  Nothing can stand in the puddle.
- Bugs stopped before the trails meet drop 50% more crumbs.
- Survive 20 waves. The board at the top shows your crumbs (money), the cake left, and the wave.
- Start a wave early for bonus crumbs.

| Tower | Good at |
|---|---|
| Toothpick Launcher | Cheap, quick damage. Weak against beetles |
| Popcorn Popper | Hitting groups |
| Ice Cube Tray | Slowing bugs down |
| Chili Blowgun | Long range, ignores armor |

Drag to turn the camera and scroll to zoom. Space pauses, Escape clears the selection.

## Development

Needs Node 20.19 or newer in the 20 line, or 22.12 or newer.

```sh
npm install
npm run dev      # play at the address it prints
npm test         # rules, balance and logic tests
npm run build    # type check, then build into dist/
```

- `src/data`: every balance number, wave and name
- `src/sim`: the rules, with no drawing or browser code
- `src/view`: the 3D kitchen, models and effects
- `src/ui`: timing, board, popup, sound and saving

Every push to `main` is tested, built and published to GitHub Pages.
