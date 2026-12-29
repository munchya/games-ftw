import { Group, Vector3 } from 'three';
import { ClickTracker } from '../../shared/clicks';
import { Loop } from '../../shared/loop';
import { BUILDINGS } from './data/buildings';
import { LIFTS } from './data/lifts';
import { profit } from './sim/business';
import { along } from './sim/slope';
import { WEEKS_IN_WINTER } from './data/money';
import { FILES } from './data/files';
import { MAP_SIDE, type Mountain, type MountainId, MOUNTAINS } from './data/mountains';
import { describeGround, Land, type MapFile, pointsOf } from './sim/land';
import { closest } from './sim/network';
import { Night } from './sim/night';
import { Resort, type Saved, type SlopeState, STEP, villageOf } from './sim/resort';
import { CROWD } from './data/guests';
import { RIDE } from './data/ride';
import { BOARDS, SKIS } from './data/brands';
import { COUNTDOWN, type RaceKind, RACES, START } from './data/race';
import { raceKind, raceSlope } from './sim/events';
import { clean, courseOn, gridOf, type InTheWay, Race, standings, startHill } from './sim/race';
import { type Push, Start } from './sim/start';
import { Company } from './sim/company';
import { decodeHeights, distance, type Point, Terrain } from './sim/terrain';
import { Hud, type Selected } from './ui/hud';
import { closedScreen, startScreen } from './ui/screens';
import { type Hovered, peekAt, villageThing } from './ui/peek';
import { markPlaying, readGear, readMountain, readSave, wasPlaying, writeGear, writeMountain, writeSave } from './ui/storage';
import { el } from './ui/dom';
import { Sound } from './ui/sound';
import { Tools } from './ui/tools';
import { EventView } from './view/events';
import { UseView } from './view/use';
import { GroomerViews } from './view/groomers';
import { HazardView } from './view/hazards';
import { LiftViews } from './view/lifts';
import { MarkView } from './view/marks';
import { MountainView } from './view/mountain';
import { PowderView } from './view/powder';
import { createStage, type Stage } from './view/scene';
import { NightlifeView } from './view/nightlife';
import { TownlifeView } from './view/townlife';
import { type Before, type CloseUp, glide, SkierViews } from './view/skiers';
import { dayPart, daylight, smooth } from './view/sky';
import { parkSpots, SlopeViews } from './view/slopes';
import { TravelView } from './view/travel';
import { VillageView } from './view/village';
import { WeatherView } from './view/weather';
import { CLOSE, type Gear, RideView, TrailView, TREES } from './view/ride';
import { mark, Solids } from './view/solids';
import { dispose, nightGlow, SCALE } from './view/world';
import { cap } from './view/grain';
import { finished, Ride, rideWorld, startOf } from './sim/ride';
import { place, RidePanel } from './ui/ride';
import { CourseView } from './view/course';
import { player } from './view/riders';

const root = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

/** How near a click has to be, in pixels. */
const CLICK_REACH = 16;
/** Seconds between two saves. */
const SAVE_EVERY = 5;

type Pixel = { x: number; y: number };
const storage = () => window.localStorage;
const tab = () => window.sessionStorage;
const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** A race of the player: `wait` counts down to the start, and `par` is a clean run by the computer. */
interface Contest {
  race: Race;
  view: CourseView;
  wait: number;
  start: Start;
  /** Whether a push waits for its turn. */
  pressed: boolean;
  par: number | null;
}

/** One resort being played, with everything that draws and controls it. */
class Session {
  readonly loop: Loop;
  readonly tools: Tools;
  readonly hud: Hud;
  readonly night: Night;
  private readonly groomers: GroomerViews;
  private readonly travel: TravelView;
  private readonly weather: WeatherView;
  /** Names on the map: the highest and lowest places and the village. */
  private readonly places: { node: HTMLElement; at: Vector3 }[];
  private readonly hazards: HazardView;
  private readonly powder: PowderView;
  private readonly events: EventView;
  private readonly use: UseView;
  /** Signs above lifts that stopped and slopes that are closed. */
  private readonly signs = new Map<string, HTMLElement>();
  /** Until when the view comes closer to the guest it follows. */
  private closing = 0;
  private pointed: Point | null = null;
  private readonly marks: MarkView;
  /** What the mouse is on while no tool is chosen. */
  private hovered: Hovered | null = null;
  private looked = 0;
  private last = 0;
  private heard: { news: object | null; weeks: number; night: boolean };
  private readonly group = new Group();
  private readonly lifts: LiftViews;
  private readonly slopes: SlopeViews;
  private readonly skiers: SkierViews;
  private readonly village: VillageView;
  private readonly nightlife: NightlifeView;
  private readonly townlife: TownlifeView;
  /** The player's own way down a slope. */
  private riding: { ride: Ride; view: RideView; panel: RidePanel; slope: number; gear: Gear; before: { speed: number; paused: boolean }; done: boolean; airborne: boolean; falls: number; close: CloseUp; contest: Contest | null; lost?: boolean } | null = null;
  private readonly trail: TrailView;
  private readonly solids: Solids;
  private liked = readGear(storage, SKIS.length, BOARDS.length);
  /** Clean runs by the computer, which take a moment to work out. */
  private readonly pars = new Map<string, number | null>();
  /** False for the resort shown behind the start screen, which must not be saved. */
  playing = false;
  private version = -1;
  private saved = 0;

  constructor(
    readonly resort: Resort,
    private readonly stage: Stage,
    private readonly mountain: MountainView,
    private readonly sound: Sound,
    leave: () => void,
  ) {
    const { terrain } = resort;
    this.weather = new WeatherView(terrain);
    this.lifts = new LiftViews(terrain);
    this.slopes = new SlopeViews(terrain);
    this.skiers = new SkierViews(terrain);
    this.village = new VillageView(terrain, resort);
    this.nightlife = new NightlifeView(resort);
    this.townlife = new TownlifeView(resort, this.nightlife, this.village.cottages);
    this.groomers = new GroomerViews(terrain);
    this.hazards = new HazardView(resort);
    this.powder = new PowderView(terrain, this.slopes.trackMap);
    this.events = new EventView(resort, () => [
      ...[...this.nightlife.spots, ...this.townlife.spots].map(at => ({ at, room: 16 })),
      ...this.village.standing.map(({ at, room }) => ({ at, room: room + 4 })),
    ], () => this.towers());
    this.trail = new TrailView(terrain);
    this.marks = new MarkView(resort);
    this.use = new UseView(resort);
    this.travel = new TravelView(terrain, resort);
    this.heard = { news: resort.news, weeks: resort.business.weeks, night: false };
    this.night = new Night(resort);
    this.loop = new Loop(() => {
      if (this.riding) this.remember();
      if (!this.night.step(STEP)) resort.step();
    });
    this.tools = new Tools(resort, id => {
      const { lifts, slopes } = resort;
      sound.cue('built');
      this.hud.select(lifts.some(l => l.id === id) ? { lift: id } : slopes.some(s => s.id === id) ? { slope: id } : { building: id });
    });
    this.hud = new Hud(resort, this.loop, this.tools, this.night, sound, {
      resetCamera: stage.resetCamera,
      show: ({ x, z }) => stage.follow(new Vector3(x * SCALE, resort.terrain.height(x, z) * SCALE, z * SCALE), 1, false),
      leave,
      ride: (slope, gear, race) => this.startRide(slope, gear, race),
      liked: this.liked,
      like: liked => {
        this.liked = { ...liked };
        writeGear(storage, liked);
      },
    });
    for (const thing of [this.powder.group, this.trail.group, this.weather.group, this.use.group, this.marks.group, this.tools.preview]) mark(thing, 'soft');
    this.solids = new Solids(terrain, () => [this.group, mountain.houses]);
    this.group.add(this.hazards.group, this.powder.group, this.trail.group, this.events.group, this.lifts.group, this.slopes.group, this.skiers.group, this.village.group, this.groomers.group, this.nightlife.group, this.townlife.group, this.travel.group, this.weather.group, this.use.group, this.marks.group, this.tools.preview);
    stage.scene.add(this.group);
    this.places = this.name(terrain);
    this.hud.node.prepend(...this.places.map(p => p.node));
    root.append(this.hud.node);
  }

  /** Down a slope on the player's own skis. The resort goes on around them. */
  startRide(id: number, gear: Gear, kind?: RaceKind): void {
    const { resort, mountain, hud, loop } = this;
    const slope = resort.slopes.find(s => s.id === id);
    if (!slope || slope.closed > 0) return;
    const before = this.riding?.before ?? { speed: loop.speed, paused: loop.paused };
    const panel = this.riding?.panel ?? new RidePanel(slope.name, { again: () => this.startRide(id, gear, kind), end: () => this.endRide() });
    const { skis } = kind ? RACES[kind] : { skis: undefined };
    const view = new RideView(resort.terrain, gear, player({ ...this.liked, ...(skis ? { bib: 0, long: skis.length } : {}) }));
    this.riding?.view.end();
    this.riding?.contest?.view.end();
    this.events.skier = { slope: id, racing: kind !== undefined };
    this.trail.pause();
    this.tools.choose(null);
    hud.select(null);
    hud.node.hidden = true;
    panel.restart();
    root.append(panel.node);
    this.group.add(mark(view.group, 'soft'));
    mountain.resize(TREES);
    this.slopes.closeUp(true, resort.slopes);
    this.trail.closeUp(true);
    this.trail.board = gear === 'board';
    this.marks.show(null, null);
    this.use.update(false, 0);
    root.classList.remove('pointing');
    this.stage.refreshShadows();
    const kickers = resort.slopes.filter(s => s.use === 'park').flatMap(s => parkSpots(s.length).map((at, i) => {
      const [p, a, b] = [along(s.path, at), along(s.path, at - 10), along(s.path, at + 10)];
      const run = distance(a, b) || 1;
      return { x: p.x, z: p.z, dx: (b.x - a.x) / run, dz: (b.z - a.z) / run, rail: i % 3 === 2 };
    }));
    const close: CloseUp = { at: { x: 0, z: 0 }, riders: view.riders, clock: 0, before: this.snapshot(), part: 1, people: [], slope, company: kind ? new Company(slope.length, 0, 0) : this.company(slope), alone: kind !== undefined, spray: () => undefined };
    const towers = this.towers();
    const someone = (p: Point) => {
      const other = close.people.find(o => distance(o, p) < RIDE.person);
      return other ? { x: other.x, z: other.z, r: RIDE.person + 0.3, person: other.id } : null;
    };
    const course = kind ? courseOn(slope, kind, towers) : null;
    if (this.events.sync()) this.version = -1;
    this.slopes.update(0, CLOSE, false, this.night.dark);
    this.solids.forget();
    const gates = course && new CourseView(resort.terrain, course, true);
    if (gates) {
      // Poles bend; the race itself knows who hit them.
      for (const pole of gates.gates) mark(pole, 'soft');
      this.group.add(gates.group);
    }
    const crew = gates?.house.people.map(({ matrix }) => ({ x: matrix.elements[12] / SCALE, z: matrix.elements[14] / SCALE, r: RIDE.person })) ?? [];
    const plain = rideWorld(resort, p => someone(p) ?? crew.find(c => distance(c, p) < c.r) ?? mountain.obstacle(p) ?? this.solids.hit(p), kickers);
    const hill = course && startHill(course, resort.terrain);
    const world = hill ? { ...plain, ramp: (p: Point) => Math.max(plain.ramp(p), hill(p)) } : plain;
    const ride = new Ride(world, ...(course ? gridOf(course) : startOf(slope, p => plain.obstacle(p) !== null)), skis);
    let contest: Contest | null = null;
    if (course && kind && gates) {
      const key = `${id}${kind}${resort.version}`;
      if (!this.pars.has(key)) this.pars.set(key, clean(course, world));
      contest = { race: new Race(course, ride), view: gates, wait: COUNTDOWN, start: new Start(ride), pressed: false, par: this.pars.get(key)! };
      this.sound.cue('beep');
    }
    this.riding = { ride, view, panel, slope: id, gear, before, done: false, airborne: false, falls: 0, close, contest };
    // Everything on the map moves faster than in real life. Next to a skier that would look wrong.
    loop.speed = 1 / CROWD.timeScale;
    loop.paused = false;
  }

  /** The towers and stations of the lifts. */
  private towers(): InTheWay[] {
    return this.resort.lifts.flatMap(({ id, type }) => (this.lifts.models.get(id)?.towers ?? []).map((t, i, all) => (i === 0 || i === all.length - 1 ? { x: t.x, z: t.z, r: type === 'button' ? 13 : 24 } : t)));
  }

  /** Who else is on a slope when the player starts. */
  private company(slope: SlopeState): Company {
    const skiing = this.night.active || this.night.closing ? [] : this.resort.guests.filter(g => g.doing === 'skiing' && g.edge?.kind === 'ski');
    return new Company(slope.length, skiing.filter(g => g.edge?.kind === 'ski' && g.edge.slope === slope).length, skiing.length);
  }

  private snapshot(): Before {
    const { guests, lifts, time } = this.resort;
    return { guests: new Map(guests.map(g => [g.id, { done: g.done, edge: g.edge, x: g.at.x, z: g.at.z }])), lifts: new Map(lifts.map(l => [l.id, l.clock])), time };
  }
  private remember(): void {
    const { close } = this.riding!;
    close.before = this.snapshot();
    close.part = Math.max(0, close.part - 1);
  }

  endRide(): void {
    const { riding, loop } = this;
    if (!riding) return;
    this.riding = null;
    this.events.skier = null;
    riding.contest?.view.end();
    riding.view.end();
    riding.panel.node.remove();
    this.trail.pause();
    this.hud.node.hidden = false;
    this.mountain.resize(1);
    this.slopes.closeUp(false, this.resort.slopes);
    this.trail.closeUp(false);
    this.stage.refreshShadows();
    this.stage.ride(null);
    Object.assign(loop, riding.before);
  }

  /** Keys and fingers, while skiing. Returns whether they were used. */
  rideKey(key: string, down: boolean): boolean {
    return this.riding?.panel.key(key, down) ?? false;
  }
  get skis(): RidePanel | null {
    return this.riding?.panel ?? null;
  }

  private ski(seconds: number, dark: number): void {
    const { riding, sound, resort } = this;
    if (!riding) return;
    const { ride, view, panel, contest } = riding;
    const slope = resort.slopes.find(s => s.id === riding.slope);
    const input = panel.input(seconds);
    // Behind the finish racers stop by themselves.
    if (contest?.race.done && !input.tuck && !input.steer) input.brake = true;
    if (contest && contest.wait > 0) {
      const before = Math.ceil(contest.wait);
      contest.wait -= seconds;
      if (contest.wait <= 0) sound.cue('go');
      else if (Math.ceil(contest.wait) < before) sound.cue('beep');
    }
    // Before the signal, pushing only makes the racer crouch. Just before it, it counts as soon as the signal is there.
    const pressed = panel.takePush();
    if (contest && pressed) contest.pressed = contest.wait <= START.eager;
    const holds = panel.pushing;
    let push: Push | null = null;
    if (contest && contest.wait <= 0) {
      push = contest.pressed ? contest.start.push() : null;
      contest.pressed = false;
      push = contest.start.step(seconds, holds) ?? push;
      if (push) sound.cue(contest.start.pushes === 1 ? 'kick' : 'pole');
      if (contest.start.left) contest.view.house.leave();
    } else contest?.start.wait(seconds, holds);
    // The poles have both hands until the start is over.
    if (contest && !contest.start.over) input.tuck = false;
    contest?.view.house.show(contest.wait);
    panel.start(contest?.start ?? null, contest?.wait ?? 0, push);
    const waiting = contest !== null && !contest.start.left;
    this.solids.look(ride);
    // Nobody races on into the lift.
    const slower = riding.done && !input.tuck && !input.steer ? Math.exp(-seconds * 2.2) : 1;
    ride.vx *= slower;
    ride.vz *= slower;
    // Small steps, so nobody passes through a tree between two pictures.
    const steps = Math.max(1, Math.ceil(seconds * 120));
    for (let i = 0; i < steps && !waiting; i++) {
      ride.step({ ...input, jump: input.jump && i === 0 }, seconds / steps);
      contest?.race.step(ride, seconds / steps);
    }
    if (contest && slope) this.judge(contest, slope, riding.done, seconds);
    if (ride.falls > riding.falls) sound.cue('fall');
    else if (ride.air && !riding.airborne && ride.vy > 2) sound.cue('jump');
    else if (!ride.air && riding.airborne && ride.thump > 3) sound.cue('land');
    [riding.airborne, riding.falls] = [ride.air, ride.falls];
    if (ride.met !== null) {
      resort.knock(ride.met);
      riding.close.company.knock(ride.met);
    }
    riding.close.company.step(seconds, !this.night.active && !this.night.closing);
    ride.met = null;
    this.trail.draw(ride);
    this.mountain.surround(ride);
    const { close } = riding;
    close.at = { x: ride.x, z: ride.z };
    close.clock += seconds;
    close.people.length = 0;
    close.spray = (x, z, outX, outZ, strong) => view.other(x, z, outX, outZ, strong, seconds);
    view.update(ride, seconds, dark, () => {
      this.skiers.update(resort, this.lifts, close.clock, CLOSE, close);
      for (const { matrix, stance, clothes } of contest?.view.house.people ?? []) view.riders.add(matrix, { ...stance, time: close.clock }, clothes);
    });
    this.stage.ride(view.camera(ride, seconds));
    if (contest) riding.done = contest.race.done;
    else if (slope && !riding.done && finished(slope, ride)) {
      riding.done = true;
      panel.finish(ride);
    }
    const near = slope && closest(slope.path, ride);
    panel.update(ride, slope && near && near.away < slope.width * 1.5 ? (contest?.race.course.finish ?? slope.length) - near.at : null);
  }

  /** Gates that were hit or missed, and the result at the end. */
  private judge({ race, view, wait, par }: Contest, slope: SlopeState, over: boolean, seconds: number): void {
    const { sound, resort } = this;
    const { panel, ride } = this.riding!;
    const { kind } = race.course;
    for (const { gate, pole } of race.touched) {
      view.hit(gate, pole);
      sound.cue('gate');
    }
    race.touched.length = 0;
    view.update(seconds);
    const old = slope.best?.[kind] ?? null;
    if (race.missed !== null && this.riding!.lost !== true) {
      this.riding!.lost = true;
      sound.cue('miss');
    }
    if (race.done && !over) {
      const counts = race.missed === null;
      const record = counts && (!old || race.time < old.time);
      const table = par ? standings(slope.id, par, counts ? race.time : null) : [];
      if (record) {
        slope.best = { ...slope.best, [kind]: { time: race.time, splits: [...race.splits] } };
        this.save();
      }
      if (counts) sound.cue('goal');
      const rank = table.findIndex(p => p.you) + 1;
      if (rank && resort.events.now === 'race' && raceSlope(resort) === slope && raceKind(resort) === kind) resort.tell(`You came ${place(rank)} of ${table.length} in the ${RACES[kind].name.toLowerCase()} on ${slope.name}!`, rank < 4 ? 'goal' : 'info');
      panel.raced({ race, best: old, record, table }, ride);
    }
    panel.racing(race, old, wait);
  }

  /** The most important first: names that would cover an earlier one stay hidden. */
  private name(terrain: Terrain): { node: HTMLElement; at: Vector3 }[] {
    const { heights, side, cell } = terrain;
    const { land, village } = this.resort;
    let [high, low] = [0, 0];
    heights.forEach((h, i) => {
      if (h > heights[high]) high = i;
      if (h < heights[low]) low = i;
    });
    const spot = (i: number): Point => ({ x: (i % side) * cell, z: Math.floor(i / side) * cell });
    const label = (text: string, p: Point, kind = '') => ({ node: el('div', `place ${kind}`, text), at: this.world(p, 25) });
    const tall = (text: string, p: Point) => label(`${text} ${Math.round(terrain.height(p.x, p.z)).toLocaleString('en')} m`, p);
    const peaks = (land?.map.peaks ?? []).map(([name, x, z]) => ({ name, x, z })).sort((a, b) => terrain.height(b.x, b.z) - terrain.height(a.x, a.z));
    return [
      tall('Village', village),
      ...(peaks.some(p => distance(p, spot(high)) < 250) ? [] : [tall('▲ Highest', spot(high))]),
      ...peaks.slice(0, 10).map(p => tall(`▲ ${p.name}`, p)),
      tall('▼ Lowest', spot(low)),
      ...(land?.map.lakes ?? []).slice(0, 6).map(([name, x, z]) => label(name, { x, z }, 'lake')),
      ...pointsOf(land?.map.wild ?? []).map(p => label('Wildlife area', p, 'wild')),
    ];
  }

  save(): void {
    // A closed resort is not worth coming back to; the last good week stays saved.
    if (this.playing && !this.resort.business.closed) writeSave(storage, this.resort.mountain.id, this.resort.save());
  }

  end(): void {
    this.endRide();
    this.trail.end();
    this.hud.node.remove();
    this.group.removeFromParent();
    this.marks.dispose();
    this.use.dispose();
    this.nightlife.end();
    this.townlife.end();
    this.events.end();
    this.powder.clear();
    // Models of buildings are shared between sessions, so only what belongs to this one goes.
    for (const part of [this.lifts.group, this.slopes.group, this.tools.preview]) dispose(part);
  }

  private world({ x, z }: Point, above = 0): Vector3 {
    return new Vector3(x * SCALE, (this.resort.terrain.height(x, z) + above) * SCALE, z * SCALE);
  }

  /** The guest, building, lift or slope drawn nearest to a click. */
  private pick({ x, y }: Pixel, guests = true): Selected {
    const { resort, stage } = this;
    let best: Selected = null;
    let away = CLICK_REACH;
    const consider = (at: Vector3, selected: Selected, bonus = 0) => {
      const s = stage.toScreen(at);
      const d = Math.hypot(s.x - x, s.y - y) + bonus;
      if (d < away) [best, away] = [selected, d];
    };
    if (guests) for (const [id, at] of this.skiers.drawn) consider(at, { guest: id });
    for (const b of resort.buildings) {
      const middle = this.world(b.at, 14);
      // Buildings are big, so anywhere on them counts.
      const edge = stage.toScreen(middle.clone().add(stage.sideways().multiplyScalar(BUILDINGS[b.type].radius * SCALE * 0.8)));
      const s = stage.toScreen(middle);
      const size = Math.hypot(edge.x - s.x, edge.y - s.y);
      consider(middle, { building: b.id }, -Math.max(4, size));
    }
    for (const lift of resort.lifts) {
      const towers = this.lifts.models.get(lift.id)?.towers ?? [];
      const top = (i: number) => new Vector3(towers[i].x, towers[i].y, towers[i].z).multiplyScalar(SCALE);
      for (let i = 1; i < towers.length; i++) {
        for (let f = 0; f <= 1; f += 0.1) consider(top(i - 1).lerp(top(i), f), { lift: lift.id }, 4);
      }
      consider(this.world(lift.bottom, 10), { lift: lift.id }, -6);
      consider(this.world(lift.top, 10), { lift: lift.id }, -6);
    }
    for (const slope of resort.slopes) for (const p of slope.path) consider(this.world(p), { slope: slope.id }, 6);
    return best;
  }

  /** Where the popup points. */
  private anchor(): Vector3 | null {
    const { resort, hud } = this;
    const { selected } = hud;
    if (!selected) return null;
    if ('guest' in selected) {
      const guest = resort.guests.find(g => g.id === selected.guest);
      if (!guest) return null;
      return this.skiers.drawn.get(selected.guest) ?? this.world(guest.at, 10);
    }
    if ('lift' in selected) {
      const lift = resort.lifts.find(l => l.id === selected.lift);
      return lift ? this.world({ x: (lift.bottom.x + lift.top.x) / 2, z: (lift.bottom.z + lift.top.z) / 2 }, 14) : null;
    }
    if ('building' in selected) {
      const building = resort.buildings.find(b => b.id === selected.building);
      return building ? this.world(building.at, 20) : null;
    }
    const slope = resort.slopes.find(s => s.id === selected.slope);
    return slope ? this.world(slope.path[Math.floor(slope.path.length / 2)]) : null;
  }

  click(at: Pixel): void {
    if (!this.tools.active) {
      this.hud.select(this.pick(at));
      return;
    }
    const ground = this.stage.groundAt(at.x, at.y);
    if (ground) this.tools.click(ground);
  }

  move(at: Pixel | null): void {
    this.pointed = at && this.stage.groundAt(at.x, at.y);
    if (this.tools.active) this.tools.move(this.pointed);
  }

  /** What a mouse resting on the map is on. */
  private look(cursor: Pixel | null): Hovered | null {
    if (!cursor || this.tools.active) return null;
    const found = this.pick(cursor, false);
    if (found && !('guest' in found)) return { id: 'lift' in found ? found.lift : 'slope' in found ? found.slope : found.building };
    return this.pointed && (this.townlife.placeAt(this.pointed) ?? villageThing(this.resort, this.pointed));
  }

  key(key: string): void {
    if (key === 'Escape') this.hud.escape();
    else if (key === 'Enter') this.tools.finish();
    else if (key === 'Backspace') this.tools.undo();
    else if (key === ' ') this.loop.paused = !this.loop.paused;
    else this.hud.key(key);
  }

  /** `mouse` is false for fingers, which can't hover. */
  frame(now: number, cursor: Pixel | null, mouse: boolean): void {
    const { resort, stage, tools, hud, mountain } = this;
    const seconds = Math.min(0.1, (now - this.last) / 1000);
    if (this.riding) this.riding.close.part += (Math.min(0.25, (now - this.last) / 1000) * this.loop.speed) / STEP;
    this.last = now;
    this.loop.frame(now);
    const changed = this.version !== resort.version;
    if (changed) {
      this.version = resort.version;
      this.lifts.sync(resort.lifts);
      this.slopes.sync(resort.slopes);
      this.village.sync();
      this.travel.sync();
      this.nightlife.sync(this.village);
      this.townlife.sync(this.village);
    }
    // The stage and the TV van look for a place between everything else.
    if (this.events.sync() || changed) {
      mountain.clearFor(resort, this.nightlife.spots, this.townlife.spots, this.events.spots);
      stage.refreshShadows();
      this.solids.forget();
    }
    if (changed || now - this.saved > SAVE_EVERY * 1000) {
      this.saved = now;
      if (!this.loop.paused || changed) this.save();
    }
    this.ski(seconds, this.night.dark);
    const { riding } = this;
    tools.update();
    root.classList.toggle('building', tools.active !== null);
    const lining = tools.active === 'slope';
    // Steepness colors help most while choosing where a slope goes.
    mountain.showSteepness(hud.steepness || lining);
    const heights = hud.steepness || lining || (tools.active !== null && tools.active in LIFTS);
    mountain.showLines(heights);
    mountain.showBlocked(hud.steepness || tools.active !== null);
    mountain.showSnow(resort.weather);
    const far = stage.camera.position.distanceTo(stage.controls.target);
    // Drawn larger from far away, so the crowds stay visible.
    const size = riding ? CLOSE : Math.min(3.4, Math.max(1, far / 11));
    mountain.showDetail(stage.camera.position);
    const { night } = this;
    const { dark } = night;
    const { weather } = this;
    const { sky, cold } = resort.weather;
    const close = riding?.close;
    if (close) close.part = Math.min(1, close.part);
    const clock = (close ? close.before.time + (resort.time - close.before.time) * close.part : resort.time) + night.total;
    this.lifts.update(resort.lifts, size, clock, weather.wind, close && (lift => glide(close, lift)));
    mountain.live(clock, stage.controls.target, far, weather.wind);
    weather.update(sky, this.slopes.cannons, cold, stage.camera, stage.controls.target, clock, this.loop.paused ? 0 : seconds, dark, riding !== null);
    // New snow lies on trees and roofs until it has settled; in a thaw even the old snow goes.
    const melt = 1 - Math.exp(-seconds * 0.5);
    cap.value.x += (smooth(0.5, 9, resort.weather.fresh) - cap.value.x) * melt;
    cap.value.y += (1 - smooth(16, 42, resort.weather.snow) - cap.value.y) * melt;
    this.trail.age(resort.weather.fresh, night.active && night.dark > 0.9);
    const day = daylight(dayPart(resort.business, night.hour));
    stage.setLight(day, { dark, gray: weather.gray, thick: Math.max(0, weather.falling - 0.15) * 0.9, fog: Math.min(0.88, weather.fog + day.dawn * 0.7), time: clock });
    const sunny = (1 - weather.gray * 0.8) * (1 - dark);
    root.style.setProperty('--dawn', (day.dawn * sunny).toFixed(3));
    root.style.setProperty('--dusk', (day.dusk * sunny).toFixed(3));
    root.style.setProperty('--gray', weather.gray.toFixed(3));
    nightGlow.value = dark;
    root.style.setProperty('--night', dark.toFixed(3));
    this.slopes.update(far, size, lining, dark);
    this.slopes.showWear(resort, now);
    this.travel.update(clock, size);
    this.groomers.update(night, size);
    this.village.update(clock, size, dark);
    this.nightlife.update(night, clock, size, dark);
    this.townlife.update(clock, size, dark, !night.active && !night.closing);
    if (!riding) this.skiers.update(resort, this.lifts, resort.time, size);
    this.hazards.update(resort.time, size);
    this.powder.update(resort.knownPowder, new Set(resort.guests.flatMap(g => (g.doing === 'touring' && g.edge?.kind === 'ski' ? [g.edge.slope.id] : []))));
    this.events.update(clock, size, dark, night.active);
    if (riding) {
      stage.render();
      this.listen(far);
      return;
    }
    this.follow(now, seconds);
    this.showSigns();
    if (now - this.looked > 60) {
      this.looked = now;
      this.hovered = this.look(mouse ? cursor : null);
    }
    const { hovered } = this;
    const open = hud.selectedId;
    const spot = hovered && 'what' in hovered ? hovered : null;
    this.marks.show(hovered && 'id' in hovered ? hovered.id : (hud.listed ?? open), spot);
    this.use.update(hud.showsUse, now);
    root.classList.toggle('pointing', hovered !== null && 'id' in hovered);
    stage.render();
    const at = this.anchor();
    // What is open already needs no second window.
    const peek = hovered && !('id' in hovered && hovered.id === open) ? peekAt(resort, hovered, this.out) : null;
    hud.update(now, at && stage.toScreen(at), cursor, cursor && this.pointed, peek);
    const taken: Pixel[] = [];
    // The goal and complaints stand in this corner.
    const covered = (x: number, y: number) => x < 330 && y < 270;
    for (const { node, at: place } of this.places) {
      const { x, y } = stage.toScreen(place);
      node.hidden = !heights || x < 0 || y < 60 || x > root.clientWidth || y > root.clientHeight - 70 || covered(x, y) || taken.some(t => Math.abs(t.x - x) < 130 && Math.abs(t.y - y) < 26);
      if (!node.hidden) taken.push({ x, y });
      if (!node.hidden) node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
    this.listen(far);
  }

  /** Keeps the guest the player follows in the middle. */
  private follow(now: number, seconds: number): void {
    const { hud, stage } = this;
    if (!hud.following) {
      this.closing = 0;
      return;
    }
    this.closing ||= now + 1800;
    const at = this.anchor();
    if (at) stage.follow(at, 1 - Math.exp(-seconds * 5), now < this.closing);
  }

  private showSigns(): void {
    const { resort, stage, signs } = this;
    const now = new Map<string, { text: string; at: Vector3 }>([
      ...resort.lifts.filter(l => l.broken !== null).map(l => [`lift${l.id}`, { text: l.crew ? '⚙ Being repaired' : '⚠ Stopped', at: this.world(l.bottom, 32) }] as const),
      ...resort.slopes.filter(s => s.closed > 0).map(s => [`slope${s.id}`, { text: '⚠ Closed', at: this.world(s.path[0], 28) }] as const),
    ]);
    for (const [key, node] of signs) {
      if (now.has(key)) continue;
      node.remove();
      signs.delete(key);
    }
    for (const [key, { text, at }] of now) {
      let node = signs.get(key);
      if (!node) {
        node = el('div', 'place danger');
        signs.set(key, node);
        this.hud.node.prepend(node);
      }
      if (node.textContent !== text) node.textContent = text;
      const { x, y } = stage.toScreen(at);
      node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  }

  /** How many people are out in the village, and at dinner in each restaurant. */
  private get out(): { all: number; dinner: Map<number, number> | null } {
    const { out } = this.nightlife;
    const dinner = out && new Map([...out.at].flatMap(([m, count]) => (m.what === 'dinner' && m.building !== undefined ? [[m.building, count] as const] : [])));
    return { all: this.townlife.outside + (out?.all ?? 0), dinner };
  }

  /** What the player hears: more of whatever is close to the middle of the screen. */
  private listen(far: number): void {
    const { resort, stage, sound, night, heard, riding } = this;
    const { news, business } = resort;
    if (night.active && !heard.night) sound.cue('night');
    else if (news && news !== heard.news) sound.cue(news.kind === 'info' ? 'news' : news.kind);
    else if (business.weeks !== heard.weeks && business.last && profit(business.last) > 0) sound.cue('week');
    this.heard = { news, weeks: business.weeks, night: night.active };

    const { target } = stage.controls;
    const middle = { x: target.x / SCALE, z: target.z / SCALE };
    const close = Math.max(0, 1 - (far - 5) / 40);
    const near = (p: Point, reach: number) => Math.max(0, 1 - Math.hypot(p.x - middle.x, p.z - middle.z) / reach);
    const still = this.loop.paused || night.dark > 0.5;
    const skiing = still ? 0 : resort.guests.reduce((sum, g) => sum + (g.doing === 'skiing' ? near(g.at, 450) : 0), 0);
    const lift = Math.max(0, ...resort.lifts.map(l => Math.max(near(l.bottom, 500), near(l.top, 500))));
    sound.surround(
      {
        edges: riding && !riding.ride.air && riding.ride.fallen <= 0 ? Math.min(1, 0.06 + riding.ride.speed * 0.008 + riding.ride.skid * 0.14 + Math.abs(riding.ride.edge) * riding.ride.speed * 0.016) : 0,
        rush: riding ? Math.min(1, riding.ride.speed / 38) ** 1.4 : 0,
        wind: 0.12 + this.weather.wind * 0.3 + far / 300,
        skis: Math.min(1, skiing / 5) * close,
        lifts: still || night.closing ? 0 : lift * close,
        village: this.loop.paused ? 0 : Math.max(near(resort.village, 600) * Math.min(1, night.active ? (this.nightlife.out?.all ?? 0) / 30 : resort.guests.length / 40), Math.min(0.7, this.townlife.near(middle, 350) / 35)) * close,
        groomers: this.loop.paused ? 0 : Math.max(0, ...night.groomers.map(g => near(along(g.slope.path, g.at), 900))) * close,
      },
      resort.weather.sky === 'sunny' && !still && far < 40,
    );
  }
}

/** A mountain that has been loaded. */
interface Place {
  mountain: Mountain;
  terrain: Terrain;
  land: Land;
}

const fetched = new Map<MountainId, Promise<Place>>();
function fetchPlace(id: MountainId): Promise<Place> {
  const get = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Mountain file: ${response.status}`);
    return response;
  };
  const load = async (): Promise<Place> => {
    const { heights, land, map } = FILES[id];
    const [h, l, m] = await Promise.all([
      get(heights).then(r => r.arrayBuffer()),
      get(land).then(r => r.arrayBuffer()),
      get(map).then(r => r.json() as Promise<MapFile>),
    ]);
    const mountain = MOUNTAINS[id];
    return { mountain, terrain: new Terrain(decodeHeights(h), MAP_SIDE, mountain.size), land: new Land(new Uint8Array(l), mountain.size, m) };
  };
  let place = fetched.get(id);
  if (!place) {
    fetched.set(id, (place = load()));
    // So the next try asks again.
    place.catch(() => fetched.delete(id));
  }
  return place;
}

function start(stage: Stage, first: Place): void {
  const sound = new Sound(storage);
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, () => sound.unlock());
  let place = first;
  let view = new MountainView(place.terrain, place.mountain, place.land);
  stage.scene.add(view.group);
  let session: Session | undefined;
  let overlay: HTMLElement | null = null;

  const show = (screen: HTMLElement | null) => {
    overlay?.remove();
    overlay = screen;
    if (screen) {
      session?.endRide();
      if (session) session.loop.paused = true;
      root.append(screen);
    }
    if (session) session.hud.node.inert = screen !== null;
  };
  const begin = (resort: Resort, playing: boolean) => {
    session?.end();
    // Older resorts have their village somewhere else.
    stage.show(place.terrain, resort.village);
    session = new Session(resort, stage, view, sound, menu);
    session.playing = playing;
  };
  const open = (resort: Resort) => {
    begin(resort, true);
    markPlaying(tab, true);
    show(null);
  };
  const fresh = (mode: Saved['mode']) => new Resort(place.terrain, place.mountain.village, newSeed(), mode, place);
  const load = (saved: Saved | null): Resort | null => {
    if (!saved) return null;
    try {
      return Resort.load(place.terrain, villageOf(place.mountain, saved), newSeed(), saved, place);
    } catch (error) {
      console.error(error);
      return null;
    }
  };
  const menu = () => {
    session?.save();
    markPlaying(tab, false);
    const saves = Object.fromEntries(Object.values(MOUNTAINS).map(m => [m.id, readSave(storage, m.id)])) as Record<MountainId, Saved | null>;
    // Checked here, so Continue never leads to a broken resort.
    const saved = saves[place.mountain.id];
    if (!load(saved)) saves[place.mountain.id] = null;
    show(
      startScreen(place.mountain, saves, travel, () => open(load(saved)!), mode => {
        open(fresh(mode));
        stage.resetCamera();
      }),
    );
  };
  /** Whatever is saved, or an empty mountain, shows behind the start screen. */
  const settle = () => {
    begin(load(readSave(storage, place.mountain.id)) ?? fresh('bluebird'), false);
    stage.resetCamera();
  };
  const travel = async (id: MountainId) => {
    const screen = overlay;
    if (screen) screen.inert = true;
    screen?.classList.add('busy');
    try {
      place = await fetchPlace(id);
    } catch (error) {
      console.error(error);
      if (screen) screen.inert = false;
      screen?.classList.remove('busy');
      screen?.querySelector('.about')?.replaceChildren('This mountain could not be loaded. Check your connection and try again.');
      return;
    }
    writeMountain(storage, id);
    session?.end();
    session = undefined;
    view.dispose();
    view = new MountainView(place.terrain, place.mountain, place.land);
    stage.scene.add(view.group);
    settle();
    menu();
  };

  const clicks = new ClickTracker();
  let cursor: Pixel | null = null;
  /** Where the button went down. */
  let pressed: Pixel | null = null;
  let mouse = true;
  const local = (event: PointerEvent): Pixel => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  /** While skiing, holding a side of the picture steers. */
  const steer = (event: PointerEvent, down: boolean): boolean => {
    const { skis } = session ?? {};
    if (!skis) return false;
    skis.pointer(event.pointerId, down ? (local(event).x < root.clientWidth / 2 ? 'left' : 'right') : null, event.pointerType === 'touch');
    return true;
  };
  canvas.addEventListener('pointercancel', event => steer(event, false));
  canvas.addEventListener('pointerdown', event => {
    if (steer(event, true)) return;
    pressed = local(event);
    if (event.isPrimary && event.button === 0) clicks.down(pressed);
  });
  const moved = (event: PointerEvent) => {
    if (!event.isPrimary || session?.skis) return;
    cursor = local(event);
    // Dragging the map means looking somewhere else.
    if (event.buttons === 1 && session && pressed && Math.hypot(cursor.x - pressed.x, cursor.y - pressed.y) > 8) session.hud.following = false;
    mouse = event.pointerType !== 'touch';
    clicks.move(cursor);
    session?.move(cursor);
  };
  canvas.addEventListener('pointermove', moved);
  // The first sign of the pointer after a menu closes can be this, without a move.
  canvas.addEventListener('pointerenter', moved);
  canvas.addEventListener('pointerleave', event => {
    steer(event, false);
    cursor = null;
    session?.move(null);
  });
  canvas.addEventListener('pointerup', event => {
    if (steer(event, false)) return;
    if (event.isPrimary && event.button === 0 && clicks.up(local(event))) session?.click(local(event));
  });
  document.addEventListener('keydown', event => {
    if (overlay || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')) return;
    if (session?.rideKey(event.key, true)) {
      event.preventDefault();
      return;
    }
    if (session?.skis) return;
    if (event.key === ' ') event.preventDefault();
    session?.key(event.key);
  });
  document.addEventListener('keyup', event => session?.rideKey(event.key, false));
  window.addEventListener('blur', () => session?.skis?.release());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !overlay) session?.save();
  });
  // Also when the page is closed or reloaded.
  window.addEventListener('pagehide', () => {
    if (!overlay) session?.save();
  });

  new ResizeObserver(() => stage.resize(root.clientWidth, root.clientHeight)).observe(root);
  stage.resize(root.clientWidth, root.clientHeight);
  settle();
  // After a reload in the middle of a game, the game simply goes on.
  const again = wasPlaying(tab) ? load(readSave(storage, place.mountain.id)) : null;
  if (again) open(again);
  else menu();

  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (!session) return;
    session.frame(now, overlay ? null : cursor, mouse);
    const { resort } = session;
    if (resort.business.closed && !overlay) {
      const back = resort.seasonStart!;
      show(closedScreen(Math.floor(back.business.weeks / WEEKS_IN_WINTER) + 1, () => open(load(back) ?? fresh(back.mode)), menu));
    }
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) {
    const world = ({ x, z }: Point) => new Vector3(x * SCALE, place.terrain.height(x, z) * SCALE, z * SCALE);
    Object.assign(window, {
      peakDebug: {
        stage,
        world,
        sound,
        describeGround,
        travel,
        get session() { return session; },
        get resort() { return session!.resort; },
        get loop() { return session!.loop; },
        get tools() { return session!.tools; },
        get hud() { return session!.hud; },
      },
    });
  }
}

function say(text: string): void {
  const message = document.createElement('p');
  message.className = 'message';
  message.textContent = text;
  root.replaceChildren(message);
}

async function open(): Promise<void> {
  const place = await fetchPlace(readMountain(storage));
  let stage: Stage;
  try {
    stage = createStage(canvas, place.terrain, place.mountain.village);
  } catch (error) {
    console.error(error);
    say('This game needs 3D graphics (WebGL), which this browser has turned off.');
    return;
  }
  start(stage, place);
}

open().catch(error => {
  console.error(error);
  say('The mountain could not be loaded. Check your connection and reload the page.');
});
