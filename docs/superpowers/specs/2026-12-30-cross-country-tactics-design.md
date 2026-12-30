# Racing with tactics on cross-country trails: design

Status: approved in conversation, 2026-12-30.

**Why:** cross-country gets boring, because it is only ← and →, with ↑ now and then. A lap should always have a decision to make,
not just more keys to press.

## What the player gets

- **Flow.** Good strokes in a row make the skier a bit faster. A mistimed one costs most of it.
- **Tracks.** A and D move one pair of tracks to the left or right, so the player does the passing. Running into someone costs speed.
- **Drafting.** Close behind someone, in the same tracks, there is less wind and strokes cost less. What was gained lasts a moment
  after swinging out, so downhill that shoots the skier past.
- **Sprint.** Space gives a few quick, strong seconds that burn a lot of energy.
- **Uphill** the rhythm is quicker, with shorter steps.
- **Sharp bends.** Tap the inside leg to step around at speed. Without that the skier brakes, as before, and slides wide.
- **Races** against eight real rivals who start together with the player. Some go out too fast and fade, some follow and sprint at the end.
- **Free skiing** has small challenges, such as passing five skiers or climbing a hill without a break.
- **Phones:** swipe to change tracks, and a button for the sprint.
- **Relaxed:** whoever never touches A or D is steered as before.

**Not in this version:** biathlon, relays, prizes for challenges.

**It fails if** a calm lap is no longer possible, if one trick (always sprinting, always drafting) wins every time, if rivals are
unfair in a way one can see, if hammering the keys pays, or if old saved resorts and best times no longer open.

## Approaches

1. **Tactics against real rivals (chosen).** Most work, but decisions come from other people, so no two laps are the same.
2. Skill and flow: jumps, gates and combos, like an arcade game. Quick fun, but it leaves the realistic look behind.
3. Biathlon: skiing and shooting. A strong idea of its own, better as a later step on top of this one.

## Left to the builder

Numbers, how rivals think, words on the screen. Rivals are simple: they ski at the speed of a clean run at that place, times how
good they are and what their plan says. Their live order is the ranking. The player's best time stays as a split time, not as a ghost.

## Plan

1. `sim/stride.ts`: flow, rhythm uphill, tracks, draft, bumps, sprint, bends. Tests in `tests/tactics.test.ts`.
2. `sim/rivals.ts`: rivals, their plans and the live table. Tests in `tests/rivals.test.ts`.
3. `sim/dares.ts`: challenges. Tests in `tests/dares.test.ts`.
4. `ui`: keys, swipes, sprint button, card, cues and place. `view/rivals.ts`: rivals as people.
5. `main.ts`: put together. Then check in the browser, on a phone-sized screen, and update README and guide.
