# Alpine village: plan

Spec: `docs/superpowers/specs/2026-12-30-alpine-village-design.md`. Built natively, in one session.

1. `src/sim/layout.ts`: `layoutOf(terrain, village, road, land): Layout` with `streets`, `lots`, `church`. Tests on all four
   mountains: streets avoid houses and water, lots keep apart from streets, road and each other, always the same result.
2. `src/sim/building.ts`: snapping into the row; `BuildingPlan.at` is where it will stand. `resort.addBuilding` and the
   preview use it. Tests: lines up, faces the street, slides past neighbors, free far away.
3. `src/sim/nightlife.ts`, `townlife.ts`: no fires; spots along the streets; walkers use the streets.
4. `src/view/houses.ts`: the alpine style, shops, huts, pagoda, gate, light strings.
5. `src/view/village.ts`: paving, rows, lamps, garlands, plaza, light. Trees make room.
6. Look at all mountains by day, at night and on skis; measure speed; retake building photos; whole test suite and build.
