# Peak Season: realistic graphics

**Status:** waiting for approval. The look comes from the test skier (worktree `../games-ftw-real-skier`, branch `spike-real-skier`, not committed), which the player liked.

## Why

People are balls and tubes, so the game looks cheap next to its sky, light and real mountains. The player wants a big step
toward realism, in the browser, from a link. After trying the test skier they asked for:

1. All other people redesigned too. Slightly less detail is fine, to save memory, but no stick men.
2. Better boots, skis and poles.
3. Better motion when going left and right, which feels weird.

## What is wrong with the turning

Measured at 30 m/s, going from a full right turn to a full left one:

| | Today | Real skiers |
|---|---|---|
| Body | tips from 43° to -44° in about 0.7 s, as one stiff piece | the legs tip, the upper body stays calm |
| Hips | thrown sideways at up to 4.2 m/s, about 1.1 m in all | travel almost straight |
| Feet | nailed to the middle | swing from side to side under the body |
| Chest | turns with the skis | keeps facing down the hill |
| Height | the same all the time | stand up between turns, sink into them |
| Poles | trail behind | the inside pole touches the snow as a turn starts |

## Goals

- **People:** everyone has a real body with a face, folded clothes, gloves and proportions: guests on slopes, lifts and in
  queues, snowboarders, sledgers, racers, ghosts, the start crew, the podium and people in the village. Women and men,
  children, different skin colors and clothes.
- **Equipment:** boots with shell, cuff, tongue, buckles and sole; skis with sidecut, camber, steel edges and shaped
  bindings; poles with a shaped grip, strap, tapered shaft and basket. Snowboards and their boots match. The real ski brands stay.
- **Motion:** everything in the right column above, for the player and, more simply, for everyone else. The camera is calmer.
- **Light:** the test skier's light for the whole game, with a simpler setting for slow devices.
- **Surroundings:** snow, rock, horizon, trees, houses and lifts that fit the new people.

## Not changing

- Rules, prices, saved resorts, and the skiing physics (`src/sim/ride.ts`, `src/data/ride.ts`): best times, medals and ghosts stay
  valid. If turning still feels wrong when it looks right, the physics is a separate decision.
- No other engine, no new runtime dependency, no server.
- Dogs, cars and the inside of buildings stay as they are.

## Limits

- 60 pictures a second while skiing on an Apple M5 at 1440 × 900 with a full slope; at least 30 on the simple setting on a phone.
- All body files together: at most 1.6 MB as downloaded.
- Triangles for each person: you 60,000; others within 45 m 7,000; up to 170 m 2,500; on the map 900.
- Bodies come from MakeHuman's CC0 files only. Clothes and equipment are our own.

## Approaches

1. **One body, dressed by a script, moved by the game's own joints (chosen).** The test skier proved it. Small files, every
   pose, trick and fall already works, and all people share it.
2. **Ready-made characters with recorded animations.** Good walking, but no skiing, carving or falls that follow the
   player's steering; larger files and mixed licenses.
3. **Pictures of people instead of models for the crowd.** Cheapest to draw, but flat and wrong when the light changes or
   the camera comes close.

For the motion: change only how the body is posed (chosen), or change the physics too. The second would invalidate every best time.

## Order

Three stages, each playable by itself, with a look by the player after each: **1** people, equipment, motion and light;
**2** snow, mountains and trees; **3** houses and lifts.

## Left to the builder

Colors and cut of clothes, how folds are made, exact shapes within the budgets above.
