# Two Trails Map: Design

Status: approved in conversation, 2026-12-25. Replaces the single-trail map. Built directly from this page.

**Why:** with one trail, stacking towers anywhere works. The player should have to weigh where to build.

```
 ....................
A#######.............    # syrup trail    . free tile
 ......#......#####..
 ......#......#HHH#..    H hot stove
 ......#####WW#HHH#..    W wooden board
 ..........#WW#HHH#..    ~ water puddle
 ..........####...#..
 ...#####..#......#..
 ...#~~~#..#......#..
 ...#~~~####......###  -> cake
B####................
 ....................
```

- **Trails:** bugs enter at A (top) or B (bottom). The trails merge in the middle and share the rest.
- **Wooden board:** towers get 20% more range.
- **Hot stove:** towers get 25% more damage; Ice Cube Trays cannot be built.
- **Puddle:** nothing can be built.
- **Waves:** each wave comes from A, from B, or splits, at random and different every game. The board names
  the bugs beforehand but not the entrance. The entrance lights up when the wave starts.
- **Early catch (added while building):** bugs stopped before the merge drop 50% more crumbs. Without it,
  building only after the merge was always best and the entrances did not matter.
- **Balance:** checked over many random games: a mix wins most of them, a single tower type does not.
- **Saving:** the best result starts fresh.

**Approaches:** seeded randomness inside the rules (chosen: games can be replayed in tests); or random choice in
the browser code (tests could not reproduce it).

**Calls made while building:** "furthest along" now means closest to the cake, because the trails differ in length.
