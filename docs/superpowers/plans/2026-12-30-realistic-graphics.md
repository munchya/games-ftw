# Realistic Graphics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real people, equipment, turning motion, light and surroundings for the whole of Peak Season.

**Architecture:** A script turns MakeHuman's CC0 body into dressed bodies at three levels of detail. The pose math now inside
`Riders.add` becomes a pure function from `Stance` to joints; joints become bone matrices, and one instanced, skinned mesh per
garment draws a whole crowd from a texture of bones. A new pure module turns steering into natural carving. Physics is untouched.

**Tech Stack:** TypeScript, Three.js 0.188 with `WebGLRenderer`, Vite, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-realistic-graphics-design.md`

## Global Constraints

- No new runtime dependency, no server. `src/sim/ride.ts` and `src/data/ride.ts` do not change.
- Body files together at most 1.6 MB as downloaded. Triangles per person: player 60,000; within 45 m 7,000; to 170 m 2,500; map 900.
- 60 pictures a second on an Apple M5 at 1440 × 900 with 90 people close by; at least 30 on `simple` on a phone.
- Real brand names stay (`src/data/brands.ts`). Bodies only from MakeHuman's CC0 files, named in the game's credits.
- Paths below are relative to `games/peak-season/`. Code style as around it: English comments that say why, small modules.
- Work in a new worktree on branch `realistic-graphics` from `ski-resort`. The test skier in `../games-ftw-real-skier` is
  uncommitted reference material: read it, don't merge it, don't delete it. Commit only named files.
- Every task ends with `npm test` and `npx tsc --noEmit` clean, then a commit.

## Review Focus

- The body files fail to load: the game says so and can be reloaded; nobody skis without a body. (Task 1)
- Quickly tapping left and right, or holding both keys: the body stays smooth, with no jump between two pictures. (Task 5)
- A very long frame, or coming back to a hidden tab: springs never overshoot into broken poses. (Task 5)
- More people nearby than there is room for: the closest are drawn, nobody flickers. (Task 3)
- Slalom gates: feet that swing out never appear to pass a pole on the wrong side. (Task 5)

## Files

| File | Job |
|---|---|
| `tools/make-people.mjs` | builds the body files from the MakeHuman folder |
| `src/people/bodies.ts`, `src/people/*.bin` | loading, and geometry for each body, garment and detail |
| `src/people/pose.ts` | `Stance` to joints, no drawing |
| `src/people/bones.ts` | joints to bone matrices |
| `src/people/cloth.ts` | clothes, skin and helmet materials |
| `src/people/persons.ts` | draws many people from one bone texture |
| `src/people/gear.ts` | boots, skis, boards, bindings, poles |
| `src/people/carving.ts` | steering to natural movement |
| `src/people/walking.ts` | walking, sitting, skating, talking |
| `src/view/light.ts` | light from the sky, contact shadows, the final picture |
| `src/view/riders.ts`, `figures.ts`, `people.ts` | keep their public methods, draw through `src/people` |

---

# Stage 1: people, equipment, motion, light

### Task 1: Bodies for everyone

**Files:** Create `tools/make-people.mjs`, `src/people/bodies.ts`, `src/people/people.bin`, `src/people/people.json`; modify `src/main.ts` (`open`), `src/ui/screens.ts` (credits); test `tests/bodies.test.ts`

**Interfaces:**
- Produces:
```ts
export type BodyName = 'woman' | 'man';
export type Detail = 'you' | 'near' | 'middle' | 'map';
export type Garment = 'jacket' | 'trousers' | 'gloves' | 'coat' | 'winterTrousers' | 'hat' | 'face' | 'helmet' | 'goggles' | 'collar';
export const BONES: readonly string[]; // 15: hips spine chest neck head, then arm fore hand thigh shin + L|R
export interface Bodies { shape(body: BodyName, garment: Garment, detail: Detail): THREE.BufferGeometry; rest(body: BodyName): Record<string, THREE.Vector3> }
export function readBodies(buffer: ArrayBuffer, info: BodyInfo): Bodies;
export function loadBodies(): Promise<Bodies>; // one request, shared
```

- [ ] **Step 1: Write the failing tests**, reading the files with `node:fs`:
```ts
it('keeps the files small', () => expect(gzipSync(bin).length).toBeLessThan(1_600_000));
it.each([['you', 60_000], ['near', 7_000], ['middle', 2_500], ['map', 900]])('%s stays within its triangles', (detail, most) => /* all garments a skier wears, both bodies */ expect(triangles).toBeLessThanOrEqual(most * 0.75)); // the rest is for equipment
it('ties every corner to bones', () => /* each corner */ expect(sumOfWeights).toBe(255));
it('has no holes between sleeve and glove, or jacket and trousers', () => /* overlap along the limb */ expect(overlap).toBeGreaterThan(0.02));
it('asks again after a failed download', async () => { fetchFails(); await expect(loadBodies()).rejects.toThrow(); fetchWorks(); await expect(loadBodies()).resolves.toBeDefined(); });
```
- [ ] **Step 2:** Run `npx vitest run games/peak-season/tests/bodies.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Write the script** from `tools/spike-body.mjs` of the test skier. Changes: also `caucasian`, `african` and `asian` faces blended equally into each body, `woman` from the matching female targets; a knee-length `coat` and a knitted `hat` for the village; `near`, `middle` and `map` by merging the closest corners until the budget is met, keeping rims and weights; positions as 16-bit numbers within each garment's box, normals as 8-bit.
- [ ] **Step 4:** Implement `bodies.ts`. `open()` in `main.ts` awaits `loadBodies()` together with `fetchPlace`, so a failure shows the existing "could not be loaded" message.
- [ ] **Step 5:** Run the tests. Expected: PASS. Add "People: MakeHuman, CC0" to the credits. Commit.

### Task 2: Poses without drawing

**Files:** Create `src/people/pose.ts`, `src/people/bones.ts`; modify `src/view/riders.ts`; test `tests/pose.test.ts`

**Interfaces:**
- Consumes: `BONES`, `Bodies.rest`
- Produces:
```ts
export interface Joints { hip; body; curl; sockets; knees; ankles; shoulders; elbows; hands; grips; head; look; feet: { at: THREE.Vector3; turn: THREE.Quaternion }[] }
export function solve(stance: Stance): Joints;                       // Stance moves here from riders.ts, which re-exports it
export function writeBones(j: Joints, rest: Record<string, THREE.Vector3>, into: Float32Array, at: number): void; // 15 × 12 numbers
```

- [ ] **Step 1: Write the failing tests** for skis, board, tuck, air, grab, sit, cheer, poling and flail stances:
```ts
it('keeps arms and legs the same length in every pose', () => expect(Math.abs(thigh - 0.45)).toBeLessThan(0.01)); // also arm 0.30, forearm 0.29
it('never turns a joint inside out', () => /* each bone matrix */ expect(determinant).toBeGreaterThan(0));
it('puts each fist around its pole', () => expect(distanceFromFistToGrip).toBeLessThan(0.02));
it('has no broken numbers for extreme stances', () => expect(all.every(Number.isFinite)).toBe(true));
```
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Move the math of `Riders.add` into `solve` unchanged, and that of the test skier's `RealSkier.pose` into `writeBones`. `Riders.add` calls `solve` and still draws the old parts, so nothing looks different yet.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit.

### Task 3: Draw everyone on skis and boards

**Files:** Create `src/people/persons.ts`, `src/people/cloth.ts`; modify `src/view/riders.ts`, `src/view/figures.ts`; test `tests/persons.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2
- Produces:
```ts
export class Persons {
  constructor(bodies: Bodies, most: number, options?: { tint?: number; outfit?: 'ski' | 'winter' });
  readonly meshes: THREE.Object3D[];
  begin(eye?: THREE.Vector3): void;                     // decides the detail of each person by distance
  add(root: THREE.Matrix4, joints: Joints, look: Look): void;
  end(): void; dispose(): void;
}
export interface Look { body: BodyName; skin: number; clothes: Clothes; size: number } // size 0.68 for children
export function lookFor(id: number): Look;              // always the same for the same person
export function detailAt(meters: number, before: Detail): Detail; // 'near' to 45 m, 'middle' beyond; changes back only 5 m later
```

- [ ] **Step 1: Write the failing tests**
```ts
it('gives everyone the same looks each time, and a mix of people', () => { expect(lookFor(7)).toEqual(lookFor(7)); expect(new Set(ids.map(i => lookFor(i).skin)).size).toBeGreaterThanOrEqual(5); });
it('does not flicker between details', () => { expect(detailAt(47, 'near')).toBe('near'); expect(detailAt(51, 'near')).toBe('middle'); expect(detailAt(43, 'middle')).toBe('middle'); });
it('keeps the closest when there are too many', () => /* 100 people, room for 90 */ expect(drawnIds).toEqual(closest90));
```
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement `Persons`: one `InstancedMesh` per garment and detail; bones of all people in one float `DataTexture`, read in the vertex shader by `gl_InstanceID`; the same for shadows (`customDepthMaterial`). `cloth.ts` takes the test skier's materials, with colors per person and three jacket designs. Small creases only for `you` and `near`.
- [ ] **Step 4:** `Riders` keeps its public methods and draws through `Persons`. Ghosts use `tint`. Race numbers and brand names are painted in the jacket material.
- [ ] **Step 5:** `Crowd` in `figures.ts` keeps `begin`, `add`, `end`; its poses become `map` bodies posed once with `solve` and baked. Sledgers included.
- [ ] **Step 6:** Run the tests. Expected: PASS. In the browser, look at a slope, a queue, a chairlift, a button lift, a race with ghosts, the podium and the map. Measure pictures a second with 90 people close by: at least 60. Commit.

### Task 4: Boots, skis, boards and poles

**Files:** Create `src/people/gear.ts`; modify `src/view/riders.ts`, `src/view/figures.ts`, `src/view/prints.ts`; test `tests/gear.test.ts`

**Interfaces:**
- Produces: `boot(d: Detail)`, `boardBoot(d)`, `ski(d)`, `binding(d)`, `board(d)`, `boardBinding(d)`, `pole(d)`, each `(d: Detail) => THREE.BufferGeometry`, in meters, sole or grip at 0, facing +z

- [ ] **Step 1: Write the failing tests**
```ts
it('makes a ski with a waist, camber and raised tips', () => { expect(waist).toBeCloseTo(0.068, 2); expect(tip).toBeCloseTo(0.122, 2); expect(tail).toBeCloseTo(0.105, 2); expect(tipHeight).toBeGreaterThan(0.06); });
it('fits the boot into the binding and under the trousers', () => { expect(soleLength).toBeCloseTo(0.315, 2); expect(cuffTop).toBeGreaterThan(0.32); });
it('makes poles thin', () => { expect(shaftTop).toBeCloseTo(0.018, 3); expect(shaftBottom).toBeCloseTo(0.01, 3); });
it('stays within the budget', () => expect(kitTriangles('near')).toBeLessThanOrEqual(1750)); // 'middle' 600, 'map' 200
```
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Build each from cross sections joined into one smooth surface, not from stacked boxes. Boot: lower shell, overlapping cuff, tongue, four buckles, power strap, treaded sole. Ski: glossy printed top, white side wall, steel edge, dark base. Pole: shaped grip, webbing strap around the wrist, basket.
- [ ] **Step 4:** Run the tests. Expected: PASS. Check close up that brand names are readable, boots stay inside the trousers when the knee bends, and fists hold the grips. Commit.

### Task 5: Natural turning for the player

**Files:** Create `src/people/carving.ts`; modify `src/people/pose.ts`, `src/view/ride.ts`, `src/main.ts` (tracks in the snow); test `tests/carving.test.ts`

**Interfaces:**
- Produces:
```ts
export interface Carve {
  lean: number;        // legs, radians, positive to the right, at most 0.66
  hips: number;        // meters the hips move from the line of travel
  feet: number;        // meters the feet swing out, opposite to hips, at most 0.35
  upright: number;     // radians the upper body stays straighter than the legs
  counter: number;     // radians the chest stays turned toward the way they go
  flex: number;        // -1 standing tall between turns, 1 deep in the turn
  plant: { side: -1 | 1; part: number } | null; // the inside pole touching the snow
}
export class Carver { step(now: { edge: number; speed: number; drift: number; air: boolean; tucked: boolean; gate: number }, seconds: number): Carve }
```
- `Stance` gains `carve?: Carve`. `drift` is the angle between skis and travel, `gate` the meters to the next gate (`Infinity` without a course).

- [ ] **Step 1: Write the failing tests.** `swap()` skis 5 s at 30 m/s, then full right for 0.8 s, then full left for 0.8 s, at 60 steps a second:
```ts
it('keeps the hips calm while the feet swing', () => { expect(fastestHips).toBeLessThan(1.6); expect(feetTravel).toBeGreaterThan(hipsTravel * 1.5); }); // hips were 4.2
it('tips the legs, not the chest', () => { expect(Math.max(...leans)).toBeLessThanOrEqual(0.66); expect(chestLean).toBeLessThan(legLean * 0.45); });
it('keeps the chest facing the way they go', () => expect(chestVersusTravel).toBeLessThan(skisVersusTravel * 0.5));
it('stands up between turns', () => expect(hipHeightAtCrossing - hipHeightInTurn).toBeGreaterThan(0.08));
it('touches the snow with the inside pole once for each new turn', () => expect(plants).toEqual([1, -1]));
it('stays smooth when keys are tapped', () => /* a new key every 0.08 s for 3 s */ expect(largestLeanStepPerPicture).toBeLessThan(0.06));
it('looks the same at 30 and 120 pictures a second, and survives a pause', () => { expect(Math.abs(at30 - at120)).toBeLessThan(0.03); expect(Number.isFinite(after2sFrame.lean)).toBe(true); });
it('keeps the feet close to the line near a gate', () => { expect(feetNear(5)).toBeLessThanOrEqual(0.12); expect(feetNear(30)).toBeGreaterThan(0.12); });
it('barely leans at walking pace', () => expect(leanAt(3)).toBeLessThan(0.12));
```
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement `Carver` with critically damped springs solved exactly for each step: legs 0.2 s, hips 0.35 s, chest 0.45 s. The way from the hips to the feet is split 35 to 65 between them. Skis go onto their edge before the body follows. A tap gives a short, small turn.
- [ ] **Step 4:** `solve` uses `carve`: outer leg nearly straight, inner leg bent and that ski up to 0.12 m ahead, knees toward the inside, level shoulders, hands quiet in front, head up toward the way they go. Without `carve`, poses stay as they are.
- [ ] **Step 5:** In `ride.ts`, `Carver` replaces the simple `lean`; braking turns the legs across while the chest faces downhill. Tracks and flying snow start at the swung-out feet. On a course, `feet` is at most 0.12 within 6 m of a gate.
- [ ] **Step 6: Calm the camera** in `RideView.camera`: it follows the travel direction with 3.2 instead of 4.5, leans 0.05 instead of 0.12, and looks up to 1.5 m into the turn, so the skier moves a little across the picture.
- [ ] **Step 7:** Run all tests. Expected: PASS. Record single turns, quick swaps, taps, a tuck, braking, jumps and falls frame by frame, and look at each. Commit.

### Task 6: Natural turning for everyone else

**Files:** Modify `src/people/carving.ts`, `src/view/skiers.ts`, `src/view/ghost.ts`; test `tests/carving.test.ts`

**Interfaces:**
- Produces: `carveAt(phase: number, much: number, skill: GuestKind): Carve`, without memory, for people on a fixed path

- [ ] **Step 1: Write the failing tests**
```ts
it('repeats after one left and one right turn', () => expect(carveAt(0.3 + Math.PI * 2, 0.5, 'expert')).toEqual(carveAt(0.3, 0.5, 'expert')));
it('shows skill', () => { expect(most('expert', 'lean')).toBeGreaterThan(most('regular', 'lean')); expect(most('beginner', 'lean')).toBeLessThan(0.15); expect(carveAt(1, 0.5, 'beginner').plant).toBeNull(); });
```
- [ ] **Step 2:** Run (FAIL), implement, use it in `SkierViews.together` instead of `lean`; ghosts use a `Carver`. Beginners stay in a wedge, stiff, with arms out. Snowboarders tip from toes to heels with the back foot steering.
- [ ] **Step 3:** Run the tests. Expected: PASS. Ski behind a beginner, a regular, an expert and a snowboarder and look. Commit.

### Task 7: People in the village

**Files:** Create `src/people/walking.ts`; modify `src/view/people.ts`; test `tests/walking.test.ts`

**Interfaces:**
- Produces: `walk(doing: Pose['doing'], beat: number, meters: number, luck: number): Joints`. `People` keeps `begin`, `add`, `end`, `dispose`.

- [ ] **Step 1: Write the failing tests**
```ts
it('does not slide: the standing foot stays where it is', () => expect(footDrift).toBeLessThan(0.03));
it('swings arms against legs', () => expect(Math.sign(leftArm) * Math.sign(leftLeg)).toBe(-1));
it('sits on the stool, not in it', () => expect(hipHeight).toBeCloseTo(stoolHeight, 1));
```
- [ ] **Step 2:** Run (FAIL), then implement walking, running, skating, sitting, and standing people who talk with their hands. The step length follows the distance they really cover.
- [ ] **Step 3:** `People` draws through `Persons` with `outfit: 'winter'`: coats, jackets, hats, scarves; children 0.68 of the size with a larger head. Dogs stay as they are. The light of lamps and fires at night stays.
- [ ] **Step 4:** Run the tests. Expected: PASS. Look at the market, rink, bonfire and streets, by day and night, from the map and from skis. Commit.

### Task 8: The new light for the whole game

**Files:** Create `src/view/light.ts`; modify `src/view/scene.ts`, `src/view/heaven.ts`, `src/view/ride.ts`, `src/ui/storage.ts`, `src/ui/hud.ts` (menu); test `tests/storage.test.ts`, `tests/light.test.ts`

**Interfaces:**
- Produces: `type Graphics = 'auto' | 'high' | 'simple'`; `readGraphics(storage)`, `writeGraphics(storage, value)`; `class Pace { step(milliseconds: number): 'keep' | 'fewer pixels' | 'simple' }`

- [ ] **Step 1: Write the failing tests**
```ts
it('remembers the setting, and falls back to auto', () => { writeGraphics(s, 'simple'); expect(readGraphics(s)).toBe('simple'); s.setItem(KEY, 'x'); expect(readGraphics(s)).toBe('auto'); });
it('goes to simple only when fewer pixels did not help', () => expect(stepsAt(40)).toEqual(['fewer pixels', 'fewer pixels', 'simple'])); // 40 ms a picture, from 1.5 down to 1
```
- [ ] **Step 2:** Run (FAIL), then move the test skier's `SkyLight`, `Contact` and `Picture` into `light.ts`. `high`: light from the sky, contact shadows, slight glow. `simple`: light from the sky only. The sky's light is taken again only when the sun, clouds or darkness changed visibly.
- [ ] **Step 3:** The map gets the same colors and sky light, without contact shadows. Check slope colors, height colors and the striped areas against today: they must stay as easy to tell apart.
- [ ] **Step 4:** Run the tests. Expected: PASS. Look at morning, noon, evening, night, storm and fog, on the map and on skis; time both settings. Commit.

**Stop: the player tries stage 1 before stage 2 starts.**

---

# Stage 2: snow, mountains and trees

### Task 9: Snow

**Files:** Modify `src/view/grain.ts`, `src/view/slopes.ts`, `src/view/ride.ts` (`TrailView`, `Spray`); test `tests/snow.test.ts`

**Interfaces:** Produces `groove(across: number, edge: number): number`, the depth in meters of a carved track, with its thrown-up rim

- [ ] **Step 1: Write the failing test**
```ts
it('cuts deeper on the edge and piles snow outside', () => { expect(groove(0, 0.9)).toBeLessThan(groove(0, 0.1)); expect(groove(0.09, 0.9)).toBeGreaterThan(0); expect(groove(0.4, 0.9)).toBe(0); });
```
- [ ] **Step 2:** Run (FAIL), then implement: fine sparkle that moves with the eye and only faces the sun; groomed ridges, tracks and bumps with real relief; powder with soft waves; blue light in shadows; carved tracks with depth from `groove`; flying snow lit by the sun, softer where it meets the ground.
- [ ] **Step 3:** Run (PASS). Look at fresh, worn, powder and ice, at noon and in low sun. No shimmer in the distance while moving. Commit.

### Task 10: Rock and horizon

**Files:** Modify `src/view/mountain.ts`, `src/view/heaven.ts`; test `tests/snow.test.ts`

**Interfaces:** Produces `covered(steep: number, high: number): number`, 0 bare rock to 1 snow

- [ ] **Step 1: Write the failing test**
```ts
it('leaves steep faces bare', () => { expect(covered(0.2, 0.5)).toBe(1); expect(covered(1.6, 0.5)).toBeLessThan(0.2); });
```
- [ ] **Step 2:** Run (FAIL), then implement: layered rock with cracks, snow lying on ledges by `covered`, boulders with irregular shapes. The spotted peaks on the horizon become ridges with faces, gullies and blue haze, still drawn in the sky's shader.
- [ ] **Step 3:** Run (PASS). Compare all four mountains at noon and in the evening. Commit.

### Task 11: Trees

**Files:** Modify `src/view/thicket.ts`, `src/view/mountain.ts`; test `tests/trees.test.ts`

**Interfaces:** `spruce(tiers, branches)` and `clump()` keep their signatures; new `fir(kind: 'spruce' | 'pine' | 'larch' | 'birch', detail: Detail): THREE.BufferGeometry`

- [ ] **Step 1: Write the failing test**
```ts
it.each([['near', 1800], ['middle', 350], ['map', 90]])('%s trees stay within %i triangles', (d, most) => expect(triangles(fir('spruce', d))).toBeLessThanOrEqual(most));
```
- [ ] **Step 2:** Run (FAIL), then implement: drooping branches with needle cards drawn in code, bark, snow lying on top of branches, three shapes per kind, slight movement in wind. Spruce and pine on Kopaonik, larch in the Alps, birch and fir in Niseko. Trunks stay where they are, so nothing new is in the way.
- [ ] **Step 3:** Run (PASS). Ski through the forest: 60 pictures a second on `high`, no visible jump between details. Commit.

**Stop: the player tries stage 2.**

---

# Stage 3: houses and lifts

### Task 12: Houses

**Files:** Create `src/view/surfaces.ts`; modify `src/view/houses.ts`, `src/view/town.ts`, `src/view/village.ts`; test `tests/village.test.ts`

**Interfaces:** Produces `surfaced(material, { name })`: wood boards, plaster, stone, shingles and glass, chosen by the color each part is painted in today

- [ ] **Step 1: Write the failing test**
```ts
it('keeps every building the size it was', () => /* each type and style */ expect(boxAfter).toEqual(boxBefore)); // saved sizes in the test
```
- [ ] **Step 2:** Implement: `surfaced` with real scale and relief; windows with frames and a reflection of the sky, warm rooms at night; thick snow with rounded edges and icicles on roofs; overhanging beams, balconies, chimneys. Outlines and footprints don't change, so saved resorts and collisions stay valid.
- [ ] **Step 3:** Run (PASS). Look at every building by day and night, from the map and from skis. Commit.

### Task 13: Lifts, and the last pictures

**Files:** Modify `src/view/liftparts.ts`, `src/view/lifts.ts`, `README.md`, `cover.jpg`, `src/pics/*`; test `tests/lift.test.ts`

- [ ] **Step 1: Write the failing test**
```ts
it('leaves seats, towers and stations where they were', () => expect({ REACH, SEAT, SEATS, boxes }).toEqual(before));
```
- [ ] **Step 2:** Implement: round steel towers with ladders and wheel sets, padded chairs with safety bars, gondolas with curved glass, stations with a machine room and big wheel, a cable that sags between towers.
- [ ] **Step 3:** Run (PASS). Ride each kind of lift. Take the cover and guide photos again in the new look. Commit.

**Stop: the player tries everything. Then remove the test skier's worktree and branch, if they agree.**
