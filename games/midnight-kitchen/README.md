# Midnight Kitchen

A small 3D tower defense game for the browser. It is midnight, and bugs are following a trail of
spilled syrup to the last slice of cake. They also turn up at a picnic and inside the fridge. Stop them with toothpicks, popcorn, ice and chili.

**Play it: https://munchya.github.io/games-ftw/midnight-kitchen/**

## How to play

- Pick a map and a difficulty. Each map keeps its own best result for each difficulty.
- Pick a tower from the bar and click an outlined tile, or click a tile first and pick a tower there. Click a tower to upgrade or sell it.
- Each bug that reaches the cake eats one of its 20 bites, one bite at a time off the slice. The rat
  eats five.
- Bugs crawl out of the goo at the start of each trail.
- Bugs come down either of two trails, or both, at random. The entrance lights up when a wave starts.
- Some tiles are special; see the table below. Nothing can stand in a puddle.
- Bugs stopped before the trails meet drop 50% more crumbs.
- After every fifth wave you pick one of three recipes, which help for the rest of the game.
- Survive 20 waves, then stop there or keep going in endless mode. The board at the top shows your crumbs (money), the cake left, and the wave.
- Start a wave early for bonus crumbs.
- The game is saved in your browser after every wave. Close the tab during a wave and you start that
  wave again. There is one saved game at a time.
- While the game is paused you can look around, but not build, upgrade, sell, start a wave or use a power.
- Three powers unlock on the way. Pick one, then click the counter; Sugar Rush works at once. They cost crumbs and take time to
  come back, so save them for bugs that get close to the cake.

## Stars and the pantry

Each map has three stars on each difficulty, 27 in all: one for winning, one for having 15 bites left (10 on
hard), and one for keeping to the house rule. The three can come from different games. Stars buy things in
the pantry that are there in every new game, and you can take them back at any time.

| Map | House rule |
|---|---|
| Midnight Kitchen | Never build an Ice Cube Tray |
| Sunset Picnic | Never use a power |
| Inside the Fridge | Never have more than 12 towers at once |

| Pantry | Stars | Per level |
|---|---|---|
| Fuller jar | 1, 1, 2 | 25 more crumbs at the start |
| Bulk prices | 1, 2 | Powers cost 10% less |
| Second kettle | 1, 2 | Powers come back 10% faster |
| Good as new | 1, 2 | Selling returns 10% more |
| Early bird | 1, 3 | 1 more crumb a second for starting early |
| Pepper Mill | 4 | A tower that hits every bug close to it at once |
| Coffee Pot | 6 | A tower that makes the towers around it fire faster |

## Recipes

Each can be picked once in a game, and those not offered before come first. Only recipes that are of use are
offered: burning butter needs a Popcorn Popper, for example.

| Recipe | Does |
|---|---|
| Burning butter | Popcorn leaves a burning patch |
| Split toothpicks | Toothpicks also hit a second bug |
| Brittle | Slowed and frozen bugs take 20% more damage |
| Slow burn | Chili burns on for 3 seconds |
| Bigger kettle | Deep Freeze and Boiling Kettle reach 25% wider |
| Sweet tooth | Sugar Rush lasts 3 seconds longer |
| Tip jar | 20% more crumbs from bugs |
| Another slice | 4 bites of cake back |
| Long arms | 8% more range |
| Sharp knives | 10% more damage |

## Maps, towers and bugs

| Map | Trails | Special tiles |
|---|---|---|
| Midnight Kitchen | Meet in the middle | Wooden board, hot stove |
| Sunset Picnic | Stay apart for long | Open book, hot grill, spilled sugar |
| Inside the Fridge | Meet early | Egg box, frosty patch |

| Tile | Does |
|---|---|
| Board, book, egg box | 20% more range |
| Stove, grill | 25% more damage, but melts ice |
| Sugar | Fires 25% faster |
| Frost | Ice hits 50% harder, but too cold for chili |

| Tower | Good at |
|---|---|
| Toothpick Launcher | Cheap, quick damage. Weak against beetles |
| Popcorn Popper | Hitting groups |
| Ice Cube Tray | Slowing bugs down |
| Chili Blowgun | Long range, ignores armor |

| Bug | Watch out for |
|---|---|
| Ant, cockroach, beetle, fruit fly | Numbers, speed, a hard shell, clouds of them |
| Moth | Ice does not slow or freeze it |
| Snail | Heals the bugs around it |
| Spider | Ties up a tower for 3 seconds |
| Rat | Takes a lot, and five bites |
| Queen Ant | Endless only, waves 25, 35 and so on. Drops ants as she walks |
| Raccoon | Endless only, waves 30, 40 and so on. Ignores ice and eats ten bites |

| Power | Unlocks after | Does |
|---|---|---|
| Deep Freeze | Wave 3 | Freezes every bug in a circle for 3.5 seconds, a rat for half that |
| Boiling Kettle | Wave 6 | Scalds every bug in a circle, right through shells |
| Sugar Rush | Wave 9 | All towers fire twice as fast for 6 seconds |

Drag to turn the camera and scroll to zoom. Space pauses, 1 to 3 pick a power, and a
right click or Escape cancels building and clears the selection.

## Code

See the [main README](../../README.md) for how to run, test and build.

- `src/data`: every balance number, wave and name
- `src/sim`: the rules, with no drawing or browser code
- `src/view`: the 3D maps, models and effects. `places/` has one file per map, and `textures.ts` paints
  the wood, cloth, grass and glass in code
- `src/ui`: menu, pantry, recipes, timing, board, popup, sound, music and saving
