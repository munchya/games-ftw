# Peak Season: streets you build yourself

**Why:** new buildings line up along the streets, but the streets never get longer, so a growing village runs out of good places.

**Goals:** the player draws a street from any street, road or the square; buildings line up along it like along the old ones; it looks alive.
**Not now:** a village square as a building of its own; naming or widening streets.

**Approaches:** a street tool (picked by the player: full control, works in small villages and real towns), streets that grow by
themselves (no control over where), a square that brings its own streets (needs much flat ground).

**How it works**
- Buildings, new shelf "Streets", card "Street". First click on a street, road or the square, then along the way. Clicking the end again,
  Enter or "Finish street" builds it. If the end is on another street, they join.
- 60 to 500 m long, at most 22% steep. Price by the meter, plus what the land needs.
- Not across slopes, trails, lifts, railways, the player's buildings, houses of the map or the church. The old cottages of the village make way,
  as they do for buildings.
- The village's border grows around it. Lamps, benches and lights over the street come at once.
- Small houses move in beside it over four weeks, two of every three places. They make way for buildings, for free.
- Locals live in the new houses, and people on foot and ski buses use the street.
- Click a street to see its numbers and remove it for half its price, unless a building or another street depends on it.

**Technical:** `resort.streets` holds what was built; `resort.layout` is the old plan plus these, so everything that reads the layout (rows of
buildings, walking, night life, trees) follows. Rules in `src/sim/lanes.ts`, numbers in `src/data/street.ts`. Older saves have no streets.
