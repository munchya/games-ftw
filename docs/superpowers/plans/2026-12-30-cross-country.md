# Cross-Country Skiing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cross-country trails in Peak Season that guests pay to use and the player can ski and race.

**Architecture:** A trail is a `SlopeState` with `use: 'trail'`, kept in its own list `resort.trails`. Everything that looks at `resort.slopes` (lift network, goals, stats, avalanches) stays as it is, and each place that should know trails opts in. The player's movement is a `Strider` that drives the existing `Ride`, the way `Start` does for race starts.

**Tech Stack:** TypeScript, Three.js, Vite, Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-cross-country-design.md`

All paths below are inside `games/peak-season/`. Run tests from the repository root.

## Global Constraints

- `src/data` holds every number, `src/sim` has no drawing or browser code, `src/view` draws, `src/ui` is menus.
- No new runtime dependency. Resorts saved before this open unchanged.
- The skier leans and glides, and never bobs up and down.
- Everything the keyboard does also works by touch.
- Texts are short, plain English in the tone of the game. Real ski brand names; no copied logos.
- Not in this version: biathlon, relays.
- Before every commit: `npm test` and `npx tsc --noEmit` pass.

## What the maps allow

Measured on the real height files, because it shaped the rules:

- Clean loops of 1.6 to 1.9 km whose steepest 60 m stay under 15% exist at all four villages. Loops of 3 km mostly don't, so the distance race is **several laps**.
- St. Moritz's flat ground is mainly its lake. Trails may therefore **cross frozen lakes**, as real ones there do. Slopes still may not.

## Review Focus

1. A resort with a trail but no lift or slope: guests come, nights fall, trails get groomed. (Task 3)
2. A held key that repeats, or both sides pressed at once: counts as one stride, never as hammering. (Task 8)
3. A trail removed, or the page reloaded, while guests are on it: they go home or continue; nobody gets stuck. (Task 3)
4. Start and finish are the same place, and trails can cross themselves: progress never jumps by a lap, no false "missed". (Tasks 5, 6)
5. Energy at zero at the bottom of the steepest climb: slow, but always upward. (Task 5)

---

### Task 1: Plan a trail

**Files:** Create `src/data/trail.ts`, `src/sim/trail.ts`; modify `src/data/slopes.ts`, `src/sim/land.ts`; test `tests/trail.test.ts`; add `LOOPS` to `tests/trails.ts`

**Interfaces — Produces:**
```ts
// data/slopes.ts: SlopeUse and USES gain
trail: { name: 'Cross-country trail', hint: 'A loop from the village, up and down' }
// data/trail.ts
export const TRAIL = { width: 8, least: 800, most: 6000, sustained: 60, steepest: 0.18, closes: 60, crossing: 0.3, costPerMeter: 45, wear: 0.5 };
export const TRAIL_GRADES = { blue: { name: 'Easy', steepest: 0.06, climb: 25 }, red: { name: 'Medium', steepest: 0.1, climb: 45 }, black: { name: 'Hard', steepest: 0.18, climb: Infinity } }; // climb in meters per km
// sim/trail.ts
export interface TrailPlan extends SlopePlan { climb: number } // drop is highest minus lowest point; color is blue, red or black
export function planTrail(terrain: Terrain, clicked: Point[], inVillage: (p: Point) => boolean, land?: Land | null): TrailPlan;
// sim/land.ts: a last parameter
workAlong(land, path, width, free?, frozen = false) // frozen: water is no problem
```
The toolbar goes through `USES`, so it leaves out `trail` until Task 4 can draw one.
Path: `smoothPath([...points, points[0]])`. The small corner where it closes is the start and finish.

- [ ] **Step 1:** Add `LOOPS: Record<MountainId, [number, number][]>`:
```ts
kopaonik: [[2206,3804],[2165,3616],[2428,3965],[2501,4063],[2476,4268],[2198,4274],[2298,3973],[2202,3930]],
stmoritz: [[3343,4263],[3070,4540],[3287,4083],[3309,3862],[3494,3765],[3400,3889],[3323,4290],[3332,4279]],
arosa: [[3087,3406],[3126,3272],[3332,2875],[3383,2792],[3554,2805],[3558,2987],[3501,2858],[3246,3210]],
niseko: [[5033,4494],[5224,4470],[5182,4548],[4970,4694],[4720,4700],[4598,4848],[4712,4454],[4817,4604]],
```
- [ ] **Step 2: Write the failing tests**
```ts
it('ends where it starts', …)              // distance(first, last) < 1
it('may go up and down', …)                // on ramp(0.05): problem null, climb > 0
it.each(mountains)('has room for a trail on %s', …) // LOOPS: problem null, 1600 < length < 2000
it('is graded by its climbs', …)           // ramp 0.02, 0.05 crosswise, 0.08, 0.15: blue … black, as TRAIL_GRADES says
it('says what is wrong', …)                // exact texts:
// 'Start it inside the orange line around the village' | 'Too steep, try going around' | 'Too short: needs at least 800 m'
// 'Too long: 6 km at most' | 'Part of it runs along itself' | 'That is off the map' | the land's own words
it('crosses a frozen lake, which a slope may not', …) // St. Moritz, a loop around (4950, 4800)
```
"Runs along itself": more than 60 m within `width + 4` of a part that is over 90 m away along the loop. Crossing itself is fine.
- [ ] **Step 3:** Run `npx vitest run peak-season/tests/trail.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4:** Implement. "Too short" and an open loop come after all other problems, as in `planSlope`.
- [ ] **Step 5:** Run again: PASS. Commit "Plan cross-country trails as loops in Peak Season".

### Task 2: Trails belong to the resort

**Files:** Modify `src/sim/resort.ts`, `grooming.ts`, `night.ts`, `crowding.ts`, `building.ts`, `nightlife.ts`, `goals.ts`; test `tests/trail.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:**
```ts
export type TrailState = SlopeState & { use: 'trail'; climb: number };
readonly trails: TrailState[];
planTrail(points: Point[]): TrailPlan;  addTrail(points: Point[]): TrailPlan;
trailCost(plan: Pick<TrailPlan, 'length' | 'work'>): number; // roads and streams cost TRAIL.crossing of the usual price
runOf(id: number): SlopeState | undefined;                   // a slope or a trail
Saved.trails?: { id; name; price; points; wear; runs; best?; cups? }[]
```

- [ ] **Step 1: Write the failing tests**
```ts
it('costs less than a slope of the same length', …)       // < 0.5 of slopeCost
it('changes nothing for lifts, slopes and their guests', …) // network, demand and fairPass equal before and after addTrail
it('is saved and comes back', …)                          // wear, runs, best, cups, name, id; load(save()).save() deep-equal
it('opens a resort saved without trails', …)              // delete saved.trails: trails is [], everything else equal
it('is groomed at night, at an eighth to a fifth of the work of a slope', …) // width / SLOPE_WIDTH
it('loses its snow at its lowest point first', …)         // snowOn uses the lowest path point: lower loop < higher loop after a thaw
it('is sold for half its price', …)
it('keeps its place', …)                                  // building on it: 'A trail is in the way'; a slope across it is fine
it('refuses to run along a slope', …)                     // over 60 m within the slope's edge: 'A slope is in the way'
```
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement. `lastCall`, `nightDue`, `snowfall`, `tonight`, `Night.begin`/`groomers`, `remove`, `medals`, `unlocked`, weekly `runs`, `countRunning`, `countGuests`, `unbuilt` and load's `nextId` go over slopes and trails. Trails need no ski patrol, cannons, width or park. In `scrape`, `TRAIL.wear` replaces the weight and width factors. Names count on: "Trail 1". Add a goal `{ id: 'trail', name: 'Open a cross-country trail', reward: 60_000 }` at the end of the easy ones.
- [ ] **Step 4:** Run all tests: PASS, with no change to existing expectations except lists of goals. Commit.

### Task 3: Cross-country skiers

**Files:** Modify `src/data/groups.ts`, `src/data/trail.ts`, `src/sim/groups.ts`, `src/sim/resort.ts`, `src/ui/groups.ts`, `src/ui/words.ts`; test `tests/nordic.test.ts`

**Interfaces — Produces:**
```ts
export type GroupId = (typeof GROUP_IDS)[number] | 'nordic';           // GROUP_IDS stays the ladder of five
export const ALL_GROUPS: readonly GroupId[] = [...GROUP_IDS, 'nordic'];
GROUPS.nordic = { name: 'Cross-country skiers', one: 'cross-country skier', hint: 'They need no lift, only good tracks and a warm meal.',
  needs: [{ what: 'trail', name: 'Cross-country trail' }, { what: 'building', types: ['rental'], name: 'Ski rental' }, { what: 'building', types: ['restaurant'], name: 'Restaurant' }],
  brings: [], size: 20, skill: { beginner: 1, regular: 1.2, expert: 0.8 }, spend: 1, bar: 0, spa: 0 };
export const NORDIC = { pass: 0.4, laps: [1, 3], speed: { beginner: 3.2, regular: 4.4, expert: 5.8 } };
get nordicDemand(): number;  get nordics(): number; // on Resort: how many want to come, and how many are here
```
Nordic guests stand outside the ladder: `groups.has('nordic')` is true while a trail is open. They are day guests with their own dice (`seeded(seed + 1709)`), like tours, so nothing changes for resorts without trails. `nordicDemand` = size × needs met (`LEAST` applies) × market × snow × price × (0.5 + 0.5 × best condition), at most what the trails have room for. They take parking and bus places last. `demand - everyone.length` in `arrive` leaves them out.

- [ ] **Step 1: Write the failing tests**
```ts
it('come with only a trail, and no lift', …)      // after 60 s nordics > 0; nights come and groom the trail
it('never ride a lift or ski a slope', …)
it('pay 40% of a ski pass', …)                    // books.passes for one skier against one ordinary guest
it('ski one to three laps, eat, and go home', …)
it('come less when tracks are worn or snow is thin', …)
it('climb slower and glide faster', …)            // speed on +8% < flat < −8%
it('go home when their trail is removed', …)      // within 60 s none left, no guest with an edge to it
it('go on after a reload', …)                     // same laps, same place within 1 m
it('changes no number in a resort without trails', …) // same seed, 120 s: money and mood equal to stored values from before this task
```
- [ ] **Step 2:** Take the stored values for the last test from the current code first. Run: FAIL.
- [ ] **Step 3:** Implement with an edge `{ kind: 'ski', slope: trail, start: 0, end: trail.length, from: village, to: village }`; `decide`, `changed` and `resume` treat it apart from the network, as they do powder. The guest window gets a sixth card with its own line "They come as soon as there is a trail." Their activity reads "cross-country skiing".
- [ ] **Step 4:** Run all: PASS. Commit.

### Task 4: Draw, see and click trails

**Files:** Create `src/view/trails.ts`; modify `src/ui/tools.ts`, `snap.ts`, `hud.ts`, `peek.ts`, `pics.ts`, `src/main.ts`, `src/view/mountain.ts`, `town.ts`, `village.ts`, `marks.ts`; test `tests/snap.test.ts`

**Interfaces — Produces:**
```ts
export class TrailViews { readonly group: THREE.Group; sync(trails: readonly TrailState[]): void; closeUp(on: boolean, trails: readonly TrailState[]): void; showWear(resort: Resort, now: number): void; update(distance: number, size: number, building: boolean, dark: number): void }
export function closesLoop(points: readonly Point[], p: Point): boolean; // snap.ts: within TRAIL.closes of the first point, with 3 or more points
```

- [ ] **Step 1: Write the failing tests** for `closesLoop`: true near the first point with 3 points, false with 2, false at 61 m.
- [ ] **Step 2:** Implement, and show the **Cross-country trail** button, with the photo of the green slope until Task 9. Drawing: the first click says "Click where the trail starts, inside the village." The preview always shows the way back to the start; a click on the start, Enter or **Finish** closes it. The mouse text reads like "Medium, 1.8 km, climbs 48 m, €85k".
- [ ] **Step 3:** Draw trails: groomed snow 8 m wide, a pair of pressed tracks at each side and a ribbed skating lane between them, small colored posts every 60 m, a wooden start sign. From far away a dashed line in the trail's color, so it can't be taken for a slope. Tracks fade as they wear. Trees, houses and paths keep clear as for slopes.
- [ ] **Step 4:** Window of a trail: grade, length, climb, condition, runs, **Ski it**, **Sprint**, **Distance**, **Remove**. The two race buttons and **Ski it** stay hidden until Task 8.
- [ ] **Step 5:** `npm run dev`; draw all four `LOOPS` in a browser, look from far and near, by day and at night. Expected: no flicker, no trees on the trail, console empty. Commit.

### Task 5: Striding

**Files:** Create `src/sim/stride.ts`; modify `src/data/trail.ts`, `src/sim/ride.ts`; test `tests/stride.test.ts`

**Interfaces — Produces:**
```ts
// Tune (ride.ts) gains: own?: boolean (no push by itself) and gravity?: number (trails use 9.81; RIDE.gravity is exaggerated)
export interface StrideInput { left: boolean; right: boolean; pole: boolean; brake: boolean } // left/right: pressed just now; pole/brake: held
export type Stroke = 'good' | 'early' | 'late' | 'same' | 'pole';
export class Strider {
  constructor(ride: Ride, path: PathPoint[], at?: number);
  at: number;          // meters along the trail; keeps growing over laps
  energy: number;      // 1 to 0
  style: 'stride' | 'pole' | 'tuck' | 'glide';
  phase: number;       // 0 to 2 through a stroke
  side: -1 | 1;        // the leg that pushed last
  readonly ready: boolean; // now is the right moment for the other side
  step(input: StrideInput, seconds: number): Stroke | null;
}
export function pace(strider: Strider): StrideInput; // how a good racer would move
export const STRIDE = { beat: 0.55, window: 0.14, … };
```
`Strider.step` steers along the trail by itself, because ← → are the legs, and calls `ride.step`. `at` only looks within 40 m of where it was. The same side twice gives nothing. An early stroke gives a third and costs double. Good strokes cost more energy uphill; gliding, tucking and standing give it back. Downhill faster than 9 m/s, `pole` means tuck.

- [ ] **Step 1: Write the failing tests** (these bands are the feel; tune `STRIDE` until they hold)
```ts
it('flat, in rhythm: 7.5 to 9.5 m/s', …)
it('flat, double poling: 6 to 8 m/s, and more tiring than striding', …)
it('hammering every 0.15 s is slower than rhythm after 20 s, and empty before 45 s', …)
it('an 8% climb in rhythm: 3.5 to 5.5 m/s, and faster than double poling', …)
it('climbs 18% with no energy left, at 1.2 m/s or more', …)
it('tucks down 8% at 12 to 17 m/s, and is rested after 40 s', …)
it('stops when nobody does anything, and never slides backwards', …)
it('stays within 4 m of the middle on every mountain', …) // LOOPS, two laps with pace()
it('counts laps', …)                                       // at grows evenly through start and crossings: no step over 1 m
```
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement. **Step 4:** Run, with `ride`, `carving` and `race` tests: PASS, none of them edited. Commit.

### Task 6: Sprint and distance

**Files:** Modify `src/data/race.ts`, `src/sim/race.ts`, `src/sim/track.ts`, `src/view/course.ts`; test `tests/trailrace.test.ts`

**Interfaces — Produces:**
```ts
export type RaceKind = 'slalom' | 'downhill' | 'sprint' | 'distance';  // RACE_KINDS stays the two for slopes
export const TRAIL_KINDS = ['sprint', 'distance'] as const;
RACES.sprint: name 'Sprint', one lap, the last 1200 m at most, needs 800 m. RACES.distance: name 'Distance', ceil(3000 / length) laps
export function trailCourse(trail: TrailState, kind: 'sprint' | 'distance'): Course; // path: the laps one after the other; gates: a checkpoint every 250 m over the whole width, then the finish
export function cleanLap(course: Course, world: RideWorld): Track;                    // moves with pace()
new Race(course, start, progress?: () => number)                                       // instead of the closest point, which is ambiguous on a loop
Track.rate?: number                                                                    // 4 for distance, so ghosts stay small; 8 if missing
```
`LEVELS[…].pace`: 1.2, 1.08 and 1 for both, like the others. Medals, prizes, records and the levels that open work through `award` and `unlocked`.

- [ ] **Step 1: Write the failing tests**
```ts
it.each(mountains)('can be raced on %s', …)   // both kinds: cleanLap done, missed null; sprint 80–240 s, distance 240–600 s
it('counts every lap once, with no false miss', …)
it('has the finish where laps end', …)
it('can be won by rhythm and not by hammering', …) // village cup: pace() with 8% slips gets a medal; hammering doesn't
it('keeps a ghost under 120 kB', …)
it('still reads ghosts from before', …)
it('leaves slalom and downhill courses as they were', …) // raceable() of a trail is false for them, and the other way around
```
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement. `CourseView` draws one lap, and for trails a start line and arch in place of the start house (`house: StartHouse | null`). **Step 4:** Run all: PASS. Commit.

### Task 7: Cross-country skiers look the part

**Files:** Modify `tools/make-people.mjs`, `src/people/bodies.ts`, `gear.ts`, `persons.ts`, `cloth.ts`, `pose.ts`, `looks.ts`, `people.json` and its binary, `src/data/brands.ts`; tests `tests/pose.test.ts`, `tests/gear.test.ts`, `tests/bodies.test.ts`

**Interfaces — Produces:**
```ts
Stance.gear: 'skis' | 'board' | 'nordic';  Stance.stride?: { phase: number; side: -1 | 1; much: number }
Garment gains 'suitTop' | 'suitLegs';  NORDIC_WEAR = ['suitTop', 'suitLegs', 'gloves', 'face', 'hat', 'collar'];  Kit gains 'nordic'
export const NORDIC_SKIS: Design[]; // Fischer Speedmax, Madshus Redline, Salomon S/Lab, Rossignol X-ium, Atomic Redster, Peltonen Supra
```
Skis 1.95 m long and 44 mm wide, low boots held only at the toe, so the heel lifts. Poles 1.42 m from fist to tip.

- [ ] **Step 1: Write the failing tests**
```ts
it('swings the opposite arm and leg', …)
it('lifts the heel behind, never the toe', …)
it('keeps the hips level through a stride', …)          // height changes by less than 2 cm: no bobbing
it('puts pole tips in the snow, never below it', …)     // stride and double poling, flat and with bank
it('keeps arms and legs the same length', …)            // the existing check, now also for 'nordic'
it('has narrower, longer skis than for slopes', …)
it('leaves every other garment exactly as it was', …)   // bytes of the old parts equal
```
- [ ] **Step 2:** Run: FAIL.
- [ ] **Step 3:** Suits come from the `top` and `legs` of `make-people.mjs`, 4 mm off the skin and without folds. It needs MakeHuman's free (CC0) files from GitHub, named at the top of the script; download them into an empty folder outside the repository. Only add the new parts to the binary.
- [ ] **Step 4:** Run: PASS. Look at one skier from all sides through a whole stride and a whole double pole push in the browser. Commit.

### Task 8: Ski it yourself

**Files:** Modify `src/main.ts`, `src/ui/ride.ts`, `src/ui/skiing.ts`, `src/ui/hud.ts`, `src/ui/storage.ts`, `src/ui/sound.ts`, `src/view/ride.ts`, `src/view/skiers.ts`, `src/view/ghost.ts`, `src/style.css`; test `tests/strokes.test.ts`

**Interfaces — Consumes:** Tasks 5 to 7. **Produces:**
```ts
export type Gear = 'skis' | 'board' | 'sledge' | 'nordic';
// ui/strokes.ts, without the browser, used by RidePanel
export class Strokes { press(side: 'left' | 'right'): void; release(side: 'left' | 'right'): void; clear(): void; take(): { left: boolean; right: boolean } }
Liked.nordic: number // 0 if missing in storage
```

- [ ] **Step 1: Write the failing tests** for `Strokes`: a key that repeats counts once; both sides in one frame count as the one that wasn't last; `clear()` when the window loses the keyboard; a side counts again after it was released.
- [ ] **Step 2:** Run: FAIL. Implement, then PASS.
- [ ] **Step 3:** In the game: ← → stride, ↑ held double poles or tucks, ↓ brakes, R and Esc as before; no jumps. On a phone, tap the two halves in turn, with **Double pole** and **Brake** as buttons to hold. An energy bar above the speed turns orange below 25%. A small mark on it lights up on the side whose turn it is. Help text: "← → in turn, in rhythm   ↑ double pole, tuck downhill   ↓ brake   R again   Esc stop". Sounds for a glide and a pole plant.
- [ ] **Step 4:** Races use the countdown and pushes of `Start`, then `Strider`. The clock shows "Lap 2 of 3". Podium, ghosts, medals and prizes as in other races. At the end: **Another lap**, **Race again**, **Back to the resort**.
- [ ] **Step 5:** Ski & race gets a tab **Cross-country** with both races, a plain run and the choice of skis. With no trail it offers **Draw a trail**. Show the buttons hidden in Task 4.
- [ ] **Step 6:** Guests on trails stride one behind the other in the right-hand tracks and double pole on the flat, without the turns of slopes. The player passes them in the skating lane: `Strider` moves aside for someone within 15 m ahead.
- [ ] **Step 7:** In a browser, on all four mountains, with keys and with touch: a plain lap, a sprint, a distance race, a fall-free pass of a guest. Expected: console empty, no jump in the camera at the start line. Commit.

### Task 9: Balance, photos and words

**Files:** Modify `src/ui/guide.ts`, `src/ui/screens.ts`, `README.md`; add `src/pics/trail.webp`, `src/pics/nordic.webp`; test `tests/balance.test.ts`

- [ ] **Step 1: Write the failing test:** on every mountain, both modes, the bot's resort with one trail earns the trail's price back in 6 to 20 weeks, and one with only trails never becomes richer than one with lifts.
- [ ] **Step 2:** Tune `GROUPS.nordic.size` and `NORDIC.pass` until it passes. The existing balance tests stay unedited.
- [ ] **Step 3:** Take both photos in the game, in the style and size of the others. Put trails into the guide, the start screen's line about racing and the README, with its controls and code notes.
- [ ] **Step 4:** `npm test`, then `npm run build`. Expected: both pass. Play the built site once from an old save. Commit.
