import { Group, Vector3 } from 'three';
import { ClickTracker } from '../../shared/clicks';
import { Loop } from '../../shared/loop';
import { BUILDINGS } from './data/buildings';
import { LIFTS } from './data/lifts';
import { loadBodies } from './people/bodies';
import { NORDIC } from './people/gear';
import { profit } from './sim/business';
import { along } from './sim/slope';
import { WEEKS_IN_WINTER } from './data/money';
import { FILES } from './data/files';
import { MAP_SIDE, type Mountain, type MountainId, MOUNTAINS } from './data/mountains';
import { describeGround, Land, type MapFile, pointsOf } from './sim/land';
import { closest, slopeAt } from './sim/network';
import { parkThings } from './sim/park';
import { Night } from './sim/night';
import { Resort, type LiftState, type Saved, type SlopeState, STEP, villageOf } from './sim/resort';
import { CROWD } from './data/guests';
import { RIDE } from './data/ride';
import { BOARDS, NORDIC_SKIS, SKIS } from './data/brands';
import { STRIDE } from './data/trail';
import { Dares, climbs } from './sim/dares';
import { Rivals } from './sim/rivals';
import { setOff, type Stroke, Strider } from './sim/stride';
import { COUNTDOWN, GATHERINGS, LEVEL_NAMES, type LevelName, LEVELS, type RaceKind, RACES, RUNOUT, START } from './data/race';
import { raceKind, raceSlope } from './sim/events';
import { cleanRun, courseOn, gridOf, type InTheWay, type Pacing, type Placed, Race, rivalFor, standings, startHill, trailCourse } from './sim/race';
import { type Tip, Scout } from './sim/scout';
import { filmOf, type Recorder, type Track } from './sim/track';
import { medalFor, medalPoints, Show, trickOf } from './sim/tricks';
import { WIDTHS } from './data/slopes';
import { type Push, Start } from './sim/start';
import { Company } from './sim/company';
import { decodeHeights, distance, type Point, Terrain } from './sim/terrain';
import type { Way } from './sim/ways';
import { Hud, type Selected } from './ui/hud';
import { challengeScreen, closedScreen, reviewScreen, startScreen } from './ui/screens';
import { guideScreen } from './ui/guide';
import { CHALLENGE_IDS, CHALLENGES, type ChallengeId } from './data/challenges';
import { aimsOf, mountainFor, setUp } from './sim/challenge';
import { type Hovered, peekAt, villageThing } from './ui/peek';
import { markPlaying, readGear, readGhost, readGraphics, readMountain, readSave, readWon, slotOf, wasPlaying, writeGear, writeGhost, writeGraphics, writeMountain, writeSave, writeWon } from './ui/storage';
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
import { aboard, type Before, type CloseUp, glide, SkierViews } from './view/skiers';
import { dayPart, daylight, smooth } from './view/sky';
import { SlopeViews } from './view/slopes';
import { TravelView } from './view/travel';
import { VillageView } from './view/village';
import { WeatherView } from './view/weather';
import { CLOSE, type Gear, RideView, TrailView, TREES } from './view/ride';
import { snowAt } from './view/ride';
import { mark, Solids } from './view/solids';
import { TrailViews } from './view/trails';
import { dispose, nightGlow, SCALE } from './view/world';
import { cap } from './view/grain';
import { loadBranches } from './view/trees';
import { Arena } from './sim/runout';
import { finished, type Input, Ride, rideWorld, startOf } from './sim/ride';
import { LoadingScreen, Settling } from './ui/loading';
import { slopePic } from './ui/pics';
import { place, RidePanel } from './ui/ride';
import { Roam } from './sim/roam';
import { GlideIn, liftPace, pilot, wayIn, wayOut, wayText } from './sim/boarding';
import { ENTRY, type LiftLine } from './sim/liftline';
import { Swing } from './view/swing';
import { CourseView } from './view/course';
import { RaceDay } from './view/raceday';
import { clothesFor, nordic, type Stance } from './view/riders';
import { dressed } from './ui/outfit';
import { Ghost } from './view/ghost';
import { RivalView, spotOf, suitOf } from './view/rivals';
import { ceremonySite } from './sim/ceremony';
import { Podium, type Winner } from './view/podium';
import type { Look } from './view/riders';
import type { Choice, Compare } from './ui/ride';

const root = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

/** How near a click has to be, in pixels. */
const CLICK_REACH = 16;
/** The same for people, lifts and other slopes when a slope is under the pointer. */
const SLOPE_REACH = 10;
/** What a record of the player does. */
const TALK = 'Everybody talks about it: more guests will come for two weeks.';
const CHEER: Record<LevelName, string> = {
  village: TALK,
  national: 'The whole country talks about it: many more guests will come for three weeks.',
  world: 'The whole world talks about it: far more guests will come for five weeks.',
};
/** Seconds between two saves. */
const SAVE_EVERY = 5;

type Pixel = { x: number; y: number };
const storage = () => window.localStorage;
const tab = () => window.sessionStorage;
const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** Meters from the end of a slope to a lift that is worth taking, and from the top of a lift to a slope. */
const NEAR_LIFT = 350;
/** Seconds before they stand where the chair comes at which the camera goes to their side. */
const ASIDE = 2.1;
/** Meters to the entrance of a lift from which on the way there is told. */
const SHOWN = 70;
/** Seconds from the finish to the podium: at least, and at most if the skier is still moving. */
const CEREMONY = { least: 5, most: 9 };
/** Meters behind the finish of a trail where racers come to a stop, and how hard they brake for it, in meters per second squared. */
const GLIDE = { long: 30, brake: 14 };
/** Changes whenever courses are laid differently, so that nobody races a ghost from another one. */
const LAID = '-2';
/** The part of the day with the clearest light. */
const NOON = 0.45;
/** The country of each mountain, as on lists of results. */
const HOME: Record<MountainId, string> = { kopaonik: 'SRB', stmoritz: 'SUI', arosa: 'SUI', niseko: 'JPN' };

/** A race of the player: `wait` counts down to the start, and `par` is a clean run by the computer. */
interface Contest {
  race: Race;
  view: CourseView;
  /** Nets and people along the slope. Trails have none. */
  day: RaceDay | null;
  wait: number;
  start: Start;
  /** Whether a push waits for its turn. */
  pressed: boolean;
  par: Track | null;
  level: LevelName;
  /** Everybody else's times. */
  field: Placed[];
  ghosts: Ghost[];
  compare: Compare | null;
  film: Recorder;
  /** Everyone who races on a trail at the same time, and how they look. */
  rivals: Rivals | null;
  crowd: RivalView | null;
  /** Seconds since the start, which go on after the finish. */
  clock: number;
  /** Seconds since the finish. */
  home: number;
  /** Whether the racer has come to a stop behind it. */
  stopped: boolean;
  /** Who will stand on the podium, once it is there. */
  winners: Winner[] | null;
  /** The room behind the finish of a slope, and whether its cushions or nets have caught the racer. */
  arena: Arena | null;
  caught: boolean;
  podium: Podium | null;
}

/** Colors of the signs at the top of a lift. */
const SIGN = { green: 0x1f9d55, blue: 0x1f62c9, red: 0xd8392b, black: 0x20242c, other: 0xff8412 };

/** On the way back up. */
interface Up {
  lift: number;
  /** How far the lift had turned when the player sat down, and how far up that was. */
  clock: number;
  from: number;
  /** Which way the player looks, and seconds without moving. */
  look: number;
  stood: number;
  last: number;
  /** Seconds since they sat down. */
  since: number;
  sat: boolean;
  /** Which way the camera turns to by itself once they sit, until the player looks around. */
  face: number | null;
  /** Pushes with the poles on the way to the chair, and how much they are in that pose, lean, and look back for the chair, 0 to 1. */
  pushes: number;
  /** Which way the camera behind them looks, and whether it still follows them. */
  way: number;
  follows: boolean;
  poling: number;
  back: number;
  /** The way to the spot where the chair comes, for whoever skied there. */
  glide: GlideIn | null;
  /** Whether they can ski on at the top with the gear they have. */
  free: boolean;
  /** At the top, choosing a slope. */
  there: boolean;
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
  private readonly wayNodes: HTMLElement[] = [];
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
  private readonly trails: TrailViews;
  private readonly skiers: SkierViews;
  private readonly village: VillageView;
  private readonly nightlife: NightlifeView;
  private readonly townlife: TownlifeView;
  /** The player's own way down a slope. */
  private riding: { ride: Ride; view: RideView; panel: RidePanel; slope: number; gear: Gear; before: { speed: number; paused: boolean }; done: boolean; airborne: boolean; falls: number; close: CloseUp; contest: Contest | null; lost?: boolean; up: Up | null; scout: Scout; roam: Roam; dares: Dares | null; news: { text: string; left: number }; bumps: number;
    /** Leads the camera between the slope and a lift. */
    swing: Swing;
    /** The lift they ski to after a run, seconds without a key and without getting ahead, and seconds until a lift may take them again. */
    to: number | null; idle: number; stuck: number; rest: number;
    /** Just off a lift: the slopes that begin there, and seconds until the signs go away. */
    away: { slopes: SlopeState[]; left: number; line: LiftLine } | null;
    /** On a cross-country trail: who moves the skis, and how many meters along it the lap ends. */
    strider: Strider | null; goal: number; show: Show | null; again(): void } | null = null;
  /** Covers the screen until a ride is ready. */
  private loading: { screen: LoadingScreen; settling: Settling } | null = null;
  /** Ways to ski that were ready before, each with its gear and kind of race. */
  private readonly ridden = new Set<string>();
  private readonly trail: TrailView;
  private readonly solids: Solids;
  private liked = readGear(storage, SKIS.length, BOARDS.length, NORDIC_SKIS.length);
  /** Clean runs by the computer, which take a moment to work out. */
  private readonly pars = new Map<string, { track: Track | null; pacing: Pacing }>();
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
    /** Shows the review of the last winter. */
    private readonly reviewLast: () => void,
    private readonly learn: () => void,
  ) {
    const { terrain } = resort;
    this.weather = new WeatherView(terrain);
    this.lifts = new LiftViews(terrain);
    this.slopes = new SlopeViews(terrain);
    this.trails = new TrailViews(terrain);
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
      const { lifts } = resort;
      sound.cue('built');
      this.hud.select(lifts.some(l => l.id === id) ? { lift: id } : resort.runOf(id) ? { slope: id } : resort.streets.some(s => s.id === id) ? { street: id } : { building: id });
    });
    this.hud = new Hud(resort, this.loop, this.tools, this.night, sound, {
      resetCamera: stage.resetCamera,
      show: ({ x, z }) => stage.follow(new Vector3(x * SCALE, resort.terrain.height(x, z) * SCALE, z * SCALE), 1, false),
      leave,
      look: () => this.reviewLast(),
      learn: () => this.learn(),
      ride: (slope, gear, race, level) => this.startRide(slope, gear, race, level),
      get graphics() { return stage.graphics; },
      set graphics(next) {
        stage.graphics = next;
        writeGraphics(storage, next);
      },
      liked: this.liked,
      like: liked => {
        this.liked = { ...liked };
        writeGear(storage, liked);
      },
    });
    for (const thing of [this.powder.group, this.trail.group, this.weather.group, this.use.group, this.marks.group, this.tools.preview, this.tools.arrows]) mark(thing, 'soft');
    this.solids = new Solids(terrain, () => [this.group, mountain.houses]);
    this.group.add(this.hazards.group, this.powder.group, this.trail.group, this.events.group, this.lifts.group, this.slopes.group, this.trails.group, this.skiers.group, this.village.group, this.groomers.group, this.nightlife.group, this.townlife.group, this.travel.group, this.weather.group, this.use.group, this.marks.group, this.tools.preview, this.tools.arrows);
    stage.scene.add(this.group);
    this.places = this.name(terrain);
    this.hud.node.prepend(...this.places.map(p => p.node));
    root.append(this.hud.node);
  }

  /** What the player wears, with the skis they like. */
  private wears(gear: Gear, more: { bib?: number; long?: number } = {}): Look {
    return dressed(this.liked, gear, more);
  }

  /** Down a slope or around a trail on the player's own skis. What takes long to get ready does so behind a loading screen. */
  startRide(id: number, gear: Gear, kind?: RaceKind, level: LevelName = [...LEVEL_NAMES].reverse().find(l => this.resort.unlocked(l))!): void {
    const slope = this.canRide(id, kind);
    if (!slope || this.loading) return;
    const way = `${gear} ${kind ?? ''}`;
    // Another try is there at once.
    if (this.riding && this.ridden.has(way)) return void this.setOut(id, gear, kind, level);
    const screen = new LoadingScreen(kind ? `${RACES[kind].name}, ${slope.name}` : slope.name, kind && slope.use !== 'trail' ? 'racer' : slopePic(slope));
    const loading = (this.loading = { screen, settling: new Settling() });
    root.append(screen.node);
    void screen.shown().then(() => {
      // Something else may have come up in the meantime.
      if (this.loading !== loading) return;
      let ready = false;
      try {
        ready = this.setOut(id, gear, kind, level);
        if (ready) this.ridden.add(way);
      } finally {
        if (!ready) this.loaded();
      }
    });
  }

  /** The slope or trail, if the player can ski there now. */
  private canRide(id: number, kind?: RaceKind): SlopeState | null {
    const slope = this.resort.runOf(id);
    // Groomers are out at night.
    return !slope || slope.closed > 0 || (kind && !this.night.day) ? null : slope;
  }

  private loaded(): void {
    this.loading?.screen.leave();
    this.loading = null;
  }

  /** Puts the player on the snow. The resort goes on around them. Returns whether that worked. */
  private setOut(id: number, gear: Gear, kind: RaceKind | undefined, level: LevelName): boolean {
    const { resort, mountain, hud, loop } = this;
    const slope = this.canRide(id, kind);
    if (!slope) return false;
    const trail = slope.use === 'trail';
    const before = this.riding?.before ?? { speed: loop.speed, paused: loop.paused };
    const panel = this.riding?.panel ?? new RidePanel(slope.name, { again: () => this.riding?.again(), end: () => this.endRide(), skip: () => this.arrive() });
    const { skis } = kind ? RACES[kind] : { skis: undefined };
    const view = new RideView(resort.terrain, gear, this.wears(gear, skis ? { bib: 0, long: skis.length } : {}));
    this.riding?.view.end();
    this.endContest();
    this.night.held = kind !== undefined;
    this.events.skier = { slope: id, racing: kind !== undefined };
    resort.patrol.race(kind ? id : null);
    if (kind) resort.school.race(id);
    this.trail.pause();
    this.tools.choose(null);
    hud.select(null);
    hud.node.hidden = true;
    panel.restart(slope.name, trail);
    root.append(panel.node);
    this.group.add(mark(view.group, 'soft'));
    mountain.resize(TREES);
    this.slopes.closeUp(true, resort.slopes, kind ? id : null);
    this.trails.closeUp(true, resort.trails, resort.slopes);
    this.closeUp(true);
    this.trail.closeUp(true);
    this.trail.board = gear === 'board';
    this.trail.long = skis?.length ?? (gear === 'nordic' ? NORDIC : gear === 'board' ? 1.58 : 1.72);
    this.marks.show(null, null);
    this.use.update(false, 0);
    root.classList.remove('pointing');
    this.stage.refreshShadows();
    const kickers = resort.slopes.filter(s => s.use === 'park').flatMap(s => parkThings(s.path, resort.terrain));
    const close: CloseUp = { at: { x: 0, z: 0 }, riders: view.riders, clock: 0, before: this.snapshot(), part: 1, people: [], slope, company: kind ? new Company(slope.length, 0, 0) : this.company(slope), alone: kind !== undefined, spray: () => undefined };
    const towers = this.towers();
    const someone = (p: Point) => {
      // On a trail skiers mind each other themselves.
      const other = !trail && close.people.find(o => distance(o, p) < RIDE.person);
      return other ? { x: other.x, z: other.z, r: RIDE.person + 0.3, person: other.id } : null;
    };
    const course = kind === 'slalom' || kind === 'downhill' ? courseOn(slope, kind, towers) : kind ? trailCourse(slope, kind) : null;
    if (this.events.sync()) this.version = -1;
    this.slopes.update(0, CLOSE, false, this.night.dark);
    this.trails.update(0, CLOSE, false, this.night.dark);
    this.solids.forget();
    const gates = course && new CourseView(resort.terrain, course, true);
    if (gates) {
      // Poles bend; the race itself knows who hit them.
      for (const pole of gates.gates) mark(pole, 'soft');
      // So do nets and cushions, in a way of their own.
      if (gates.runout) mark(gates.runout.group, 'soft');
      this.group.add(gates.group);
    }
    const day = course && !trail ? new RaceDay(resort.terrain, slope, resort.slopes, course, towers) : null;
    if (day) this.group.add(day.group);
    const crew = gates?.house?.people.map(({ matrix }) => ({ x: matrix.elements[12] / SCALE, z: matrix.elements[14] / SCALE, r: RIDE.person })) ?? [];
    // The stations at both ends stand too far from a trail to matter.
    const posts = trail ? resort.lifts.flatMap(({ id }) => this.lifts.models.get(id)?.real?.line.towers ?? []) : [];
    // Nets beside the lifts hold people back without hurting them.
    const lines = trail ? [] : resort.lifts.flatMap(({ id }) => this.lifts.models.get(id)?.real?.line ?? []);
    const fence = (p: Point) => {
      for (const line of lines) {
        const out = line.caught(p);
        if (out) return { x: p.x, z: p.z, r: 0, nx: out.x, nz: out.z, soft: true };
      }
      return null;
    };
    const plain = { ...rideWorld(resort, p => someone(p) ?? crew.find(c => distance(c, p) < c.r) ?? mountain.obstacle(p) ?? this.solids.hit(p) ?? fence(p), kickers), towers: posts };
    const hill = course && !trail && startHill(course, resort.terrain);
    const arena = course?.runout ? new Arena(course.path, course.runout) : null;
    const fenced = arena?.into(plain) ?? plain;
    const world = hill ? { ...fenced, ramp: (p: Point) => Math.max(plain.ramp(p), hill(p)) } : fenced;
    this.lifts.lay(p => snowAt(plain.surface(p)), id => {
      const lift = resort.lifts.find(l => l.id === id);
      return { name: lift?.name ?? '', runs: lift ? this.slopesFrom(lift.top).slice(0, 4).map(s => ({ name: s.name, color: SIGN[s.use === 'sledge' || s.use === 'park' ? 'other' : s.color] })) : [] };
    });
    const blocked = (p: Point) => plain.obstacle(p) !== null;
    const [from, toward, at] = course ? [...gridOf(course), course.start] as const : trail ? setOff(slope.path, blocked) : [...startOf(slope, blocked), 0] as const;
    const ride = new Ride(world, from, toward, skis ?? (trail ? STRIDE.skis : { turn: 1, drag: 1, edging: 1, carves: gear !== 'sledge', relaxed: true, climbs: gear === 'skis' }));
    const strider = trail ? new Strider(ride, course?.path ?? slope.path, at) : null;
    view.strider = strider;
    let contest: Contest | null = null;
    const again = () => this.startRide(id, gear, kind, level);
    if (course && kind && gates) {
      const key = `${id}${kind}${resort.version}`;
      if (!this.pars.has(key)) {
        const pacing: Pacing = { speed: [], climb: [] };
        this.pars.set(key, { track: cleanRun(course, world, pacing), pacing });
      }
      const { track: par, pacing } = this.pars.get(key)!;
      const best = slope.best?.[kind] ?? null;
      const field = par ? standings(id, par.time, null, level, kind) : [];
      const rival = rivalFor(field, best?.time ?? null);
      const own = best && readGhost(storage, this.slot, `${id}-${kind}${LAID}`, best.time);
      const rivals = trail && par ? new Rivals(course, pacing, field, par.time) : null;
      // Real rivals are company enough.
      const ghosts = trail ? [] : [
        ...(own ? [new Ghost(resort.terrain, 'Your best', own, own.time, 0x1f8fe8)] : []),
        ...(rival && par ? [new Ghost(resort.terrain, rival.name, par, rival.time, 0x0fa35c)] : []),
      ];
      for (const ghost of ghosts) this.group.add(ghost.group);
      const compare = own ? { gates: own.gates, whose: 'your best' } : !best && !trail && rival && par ? { gates: par.gates.map(t => (t * rival.time) / par.time), whose: rival.name.replace(/^The /, 'the ') } : null;
      contest = { race: new Race(course, ride, strider && (() => strider.at)), view: gates, day, arena, caught: false, wait: COUNTDOWN, start: new Start(ride), pressed: false, par, level, field, ghosts, compare, film: filmOf(kind), rivals, crowd: rivals && new RivalView(resort.terrain, course.path, new Map(rivals.all.map((r, i) => [r.id, suitOf(r.name, i)]))), clock: 0, home: 0, stopped: false, winners: null, podium: null };
      // Behind a loading screen the countdown has not begun.
      if (!this.loading) this.sound.cue('beep');
    }
    this.riding = { ride, view, panel, slope: id, gear, before, done: false, airborne: false, falls: 0, close, contest, up: null, strider, goal: slope.length, scout: new Scout(), roam: new Roam(), show: slope.use === 'park' ? new Show() : null, again, dares: strider && !contest ? this.dares(slope) : null, news: { text: '', left: 0 }, bumps: 0, swing: new Swing(), to: null, idle: 0, stuck: 0, rest: 0, away: null };
    // Everything on the map moves faster than in real life. Next to a skier that would look wrong.
    loop.speed = 1 / CROWD.timeScale;
    loop.paused = false;
    return true;
  }

  /** Things to try on a lap without a race. */
  private dares({ path, length }: SlopeState): Dares {
    const each = 5;
    const count = Math.max(1, Math.round(length / each));
    const rise = climbs(Array.from({ length: count }, (_, i) => {
      const { x, z } = along(path, (i / count) * length);
      return this.resort.terrain.height(x, z);
    }));
    return new Dares(length, at => rise[Math.floor(((at % length) / length) * count) % count]);
  }

  /** The village and the lift stations have their real size next to someone on skis. */
  private closeUp(on: boolean): void {
    for (const view of [this.village, this.nightlife, this.townlife]) view.closeUp(on);
    this.lifts.update(this.resort.lifts, on ? CLOSE : 1, 0, 0);
  }

  private endContest(): void {
    const contest = this.riding?.contest;
    if (!contest) return;
    contest.view.end();
    contest.day?.end();
    for (const ghost of contest.ghosts) ghost.end();
    contest.podium?.end();
    this.riding!.ride.gentle = false;
    this.riding!.contest = null;
    this.night.held = false;
    this.resort.patrol.race(null);
  }

  /** Where this resort is saved. */
  get slot() {
    return slotOf(this.resort.mountain.id, this.resort.challenge?.id);
  }

  /** Slopes that begin where a lift ends. */
  private slopesFrom(top: Point): SlopeState[] {
    return this.resort.slopes.filter(s => s.closed <= 0 && distance(s.path[0], top) < NEAR_LIFT).sort((a, b) => distance(a.path[0], top) - distance(b.path[0], top));
  }

  /** What can be done after a run: up again, or back. */
  private ways(slope: SlopeState): Choice[] {
    const { resort, night } = this;
    if (slope.use === 'trail') {
      const on = () => {
        const { riding } = this;
        // After a race the others are there again, so it begins anew.
        if (!riding || riding.contest || !riding.strider) return this.startRide(slope.id, 'nordic');
        riding.goal = (Math.floor(riding.strider.at / slope.length) + 1) * slope.length;
        riding.done = false;
        riding.falls = riding.ride.falls = riding.ride.time = riding.ride.top = 0;
        riding.panel.restart(slope.name, true);
      };
      return [{ text: 'Another lap', go: on, main: true }, { text: 'Back to the resort', go: () => this.endRide() }];
    }
    const end = slope.path[slope.path.length - 1];
    const lifts = night.active || night.closing ? [] : resort.lifts
      .filter(l => l.broken === null && distance(l.bottom, end) < NEAR_LIFT && this.slopesFrom(l.top).length > 0)
      .sort((a, b) => distance(a.bottom, end) - distance(b.bottom, end)).slice(0, 2);
    return [
      ...lifts.map((l, i) => ({ text: `Take ${l.name} up`, go: () => this.goUp(l.id), main: i === 0 })),
      { text: 'Skip to the top', go: () => this.riding?.again(), main: lifts.length === 0 },
      { text: 'Back to the resort', go: () => this.endRide() },
    ];
  }

  /** Lifts that take someone with this gear up to a slope for it, now. */
  private liftsFor(gear: Gear): LiftState[] {
    const { resort, night } = this;
    if (night.active || night.closing || gear === 'nordic') return [];
    return resort.lifts.filter(l => l.broken === null && this.downFrom(l, gear).length > 0);
  }
  /** Why the lift right here doesn't take them, if they look like they want to get on. */
  private shut(ride: Ride, open: readonly LiftState[]): string {
    const { night } = this;
    for (const lift of this.resort.lifts) {
      const line = this.lifts.models.get(lift.id)?.real?.line;
      if (!line || distance(line.entry, ride) > 16 || ride.air || ride.fallen > 0) continue;
      if (open.includes(lift)) return line.takes({ x: ride.x, z: ride.z, speed: 0 }) && ride.speed > ENTRY.speed ? 'Too fast for the lift. Brake with ↓' : '';
      if (night.active || night.closing) return `${lift.name} is closed for the night`;
      if (lift.broken !== null) return `${lift.name} has stopped and needs a repair`;
      return this.slopesFrom(lift.top).length > 0 ? `No run for your gear starts at the top of ${lift.name}` : `No open slope starts at the top of ${lift.name}`;
    }
    return '';
  }
  /** Where they can ski from the top of a lift without changing their gear. */
  private downFrom(lift: LiftState, gear: Gear): SlopeState[] {
    return this.slopesFrom(lift.top).filter(s => (s.use === 'sledge') === (gear === 'sledge'));
  }

  /** Takes a lift without skiing there: the next chair picks the player up. */
  goUp(id: number): void {
    const { riding, resort } = this;
    const lift = resort.lifts.find(l => l.id === id);
    if (!riding || !lift) return;
    const raced = riding.contest !== null;
    this.endContest();
    riding.view.hidden = false;
    riding.panel.restart(riding.panel.title);
    this.board(lift, false, raced);
  }

  /** Gets on a lift. Whoever skied there glides to the spot where the chair comes; it runs faster than usual, so nobody has to wait for long. */
  private board(lift: LiftState, glides: boolean, raced = false): void {
    const { riding, loop } = this;
    const real = this.lifts.models.get(lift.id)?.real;
    if (!riding || !real) return;
    const { ride, close, panel, gear, swing } = riding;
    this.trail.pause();
    panel.untag();
    panel.hint('');
    if (this.events.skier) this.events.skier = { ...this.events.skier, racing: false };
    Object.assign(close, { slope: null, alone: false, taken: new Map() });
    const clock = glide(close, lift);
    const from = real.next(clock);
    const spot = this.lifts.models.get(lift.id)!.seat(from, false, clock, new Map()).at;
    const to = { x: spot.x / SCALE, z: spot.z / SCALE };
    real.enters = glides;
    if (glides) swing.begin(1, this.world(ride, 1.1));
    // Race skis and sledges are changed at the top.
    // From their side nothing hides them when the chair comes. Later they are seen from the front.
    riding.up = { lift: lift.id, clock, from, look: glides ? 1.6 : 2.35, face: glides ? 2.35 : null, pushes: 0, poling: 0, back: 0, way: ride.heading, follows: false, stood: 0, last: -Infinity, since: 0, there: false, free: !raced && gear !== 'sledge' && this.downFrom(lift, gear).length > 0, glide: glides ? new GlideIn(ride, to, real.line.angle, real.line.outside(ride) ? real.line.gate : null) : null, sat: false };
    Object.assign(riding, { to: null, away: null });
    if (glides) this.sound.cue('glide');
    loop.paused = false;
  }

  private rise(up: Up, seconds: number, dark: number): void {
    const { resort, loop, stage } = this;
    const { panel, view, close, gear, swing } = this.riding!;
    const { terrain } = resort;
    const lift = resort.lifts.find(l => l.id === up.lift);
    const model = this.lifts.models.get(up.lift);
    const real = model?.real;
    if (!lift || !model || !real) return this.arrive();
    const { speed } = LIFTS[lift.type];
    const input = panel.input(seconds);
    up.look -= input.steer * seconds * 1.7;
    if (input.steer) up.face = null;
    else if (up.face !== null && up.since > 0.8) up.look += (up.face - up.look) * (1 - Math.exp(-(seconds * Math.min(1, (up.since - 0.8) / 2)) * 1.1));
    close.part = Math.min(1, close.part);
    close.clock += seconds;
    const clock = glide(close, lift);
    const even = up.there ? lift.length : up.from + (clock - up.clock) * speed * CROWD.timeScale;
    const { toLoad, toEnd } = real.place(even);
    if (toLoad <= 0) up.since += seconds;
    const pace = liftPace(lift.type, lift.length, speed, { toLoad, toEnd, wait: up.glide && up.glide.left > 0 ? up.glide.left + 1.4 : 0, since: up.since }, input.tuck && panel.hasKeys ? 2 : 1);
    loop.speed = up.there ? 1 / CROWD.timeScale : pace / (speed * CROWD.timeScale);
    up.stood = even > up.last + 0.0005 ? 0 : up.stood + seconds;
    up.last = even;
    close.taken = new Map();
    const seat = model.seat(even, false, clock, close.taken);
    const { angle } = real.line;
    let at = { x: seat.at.x / SCALE, z: seat.at.z / SCALE };
    let { turn } = seat;
    if (up.glide && toLoad > 0) {
      at = up.glide.step(seconds);
      ({ turn } = up.glide);
      [seat.at.x, seat.at.z] = [at.x * SCALE, at.z * SCALE];
    }
    if (toLoad <= 0 && !up.sat) {
      up.sat = true;
      real.enters = false;
      this.sound.cue('land');
      // What they would have read at the end of the slope, if they had waited there.
      panel.reveal(true);
      panel.offer([{ text: 'Close', go: () => panel.hold(), main: true }]);
    }
    close.at = at;
    this.mountain.surround(at);
    const sit = seat.sit ?? 0;
    const floor = real.floor(at);
    const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
    const steep = Math.atan2(terrain.height(at.x + dx, at.z + dz) - terrain.height(at.x - dx, at.z - dz), 2);
    const cabin = lift.type === 'gondola';
    // On the way there they lean into the curve, push when they are slow, and brake at the end. Then they look back for the chair and bend their knees for it.
    const skis = toLoad > 0 && up.glide ? up.glide : null;
    const soon = toLoad > 0 && !cabin ? 1 - smooth(0, 4, toLoad) : 0;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-seconds * rate));
    up.poling = ease(up.poling, skis?.pushing && gear === 'skis' ? 1 : 0, 6);
    if (up.poling > 0.05) up.pushes += seconds / RIDE.climb.beat;
    up.back = ease(up.back, toLoad > 0 && (skis?.left ?? 0) < 1.1 && sit === 0 ? 1 : 0, 5);
    const beat = (up.pushes % 1) * 2;
    const pull = skis?.pull ?? 0;
    const stance: Stance = {
      gear: gear === 'board' ? 'board' : 'skis', low: 0.05 + Math.min(1, Math.abs(pull) * 2) * 0.14 + soon * 0.3 * (1 - sit) + Math.sin(sit * Math.PI) * 0.4, lean: -Math.atan(pull) * 0.75,
      wedge: skis && !skis.pushing ? Math.min(0.6, Math.max(0, 1 - skis.left / 1.4)) * Math.min(1, skis.speed / 1.5) : 0, glance: up.back * (cabin ? 0.9 : 1.15),
      ...(up.poling > 0.02 ? { poling: up.poling, stroke: beat < 1 ? 1 - (1 - beat) ** 1.7 : (1 + Math.cos((beat - 1) * Math.PI)) / 2, push: { phase: beat, count: 2 + Math.floor(up.pushes), wind: 0, tips: 0.5 }, climb: { wide: 0.3, steep: 0 } } : {}),  time: close.clock, sit, rest: seat.rest, ...(seat.inside && sit > 0.4 ? { lost: [true, true] } : {}),
    };
    const matrix = aboard({ ...seat, turn }, floor, steep);
    const middle = new Vector3().setFromMatrixPosition(matrix);
    middle.y += (1.1 - 0.5 * sit) * SCALE;
    view.aboard(up.there || gear === 'sledge' ? null : { matrix, stance }, seconds, dark, () => this.skiers.update(resort, this.lifts, close.clock, CLOSE, close));
    if (up.there) up.look += seconds * 0.12;
    const away = up.there ? 48 : cabin ? 4.4 + 2.2 * sit : 4.4;
    const way = angle + up.look;
    const eye = middle.clone().add(new Vector3(-Math.sin(way) * away, up.there ? 20 : 0.95, -Math.cos(way) * away).multiplyScalar(SCALE));
    eye.y = Math.max(eye.y, (terrain.height(eye.x / SCALE, eye.z / SCALE) + 1.6) * SCALE);
    const aim = middle.clone().add(new Vector3(Math.sin(way) * 5, up.there || cabin ? 0 : 0.25, Math.cos(way) * 5).multiplyScalar(SCALE));
    let shot = { eye, aim, roll: 0, wide: 62 };
    if (skis && skis.left > ASIDE) {
      // Through the gates the camera follows them, over the beam that holds the gates. Then it goes to their side.
      up.way += Math.atan2(Math.sin(turn - up.way), Math.cos(turn - up.way)) * (1 - Math.exp(-seconds * 2.6));
      const [fx, fz] = [Math.sin(up.way), Math.cos(up.way)];
      const back = middle.clone().add(new Vector3(-fx * 5.6, 2.5, -fz * 5.6).multiplyScalar(SCALE));
      back.y = Math.max(back.y, (terrain.height(back.x / SCALE, back.z / SCALE) + 3.5) * SCALE);
      shot = { ...shot, eye: back, aim: middle.clone().add(new Vector3(fx * 4, -0.1, fz * 4).multiplyScalar(SCALE)) };
      up.follows = true;
    } else if (up.follows) {
      up.follows = false;
      swing.begin(2.2, middle);
    }
    stage.ride(swing.step(shot, middle, seconds));
    if (up.there) return;
    panel.riding(lift.name, Math.max(0, toEnd), up.stood > 1.2, up.stood > 1.2 ? 0 : (toLoad > 0 ? (up.glide?.speed ?? 0) : speed) * 3.6, panel.showsCard);
    // In the evening nobody has to spend the night up there.
    if (toEnd <= 0 || (up.stood > 1.2 && (this.night.active || this.night.closing))) this.arrive();
  }

  /** At the top: off the chair and on by ski, or a choice for whoever needs other gear. */
  arrive(): void {
    const { riding, resort } = this;
    const { up } = riding ?? {};
    if (!riding || !up || up.there) return;
    const lift = resort.lifts.find(l => l.id === up.lift);
    const fit = lift && up.free ? this.downFrom(lift, riding.gear) : [];
    if (lift && fit.length > 0) return this.getOff(lift, fit);
    const slopes = lift ? this.slopesFrom(lift.top) : [];
    const gearOn = (s: SlopeState): Gear => (s.use === 'sledge' ? 'sledge' : riding.gear === 'sledge' ? 'skis' : riding.gear);
    if (slopes.length === 0) return riding.again();
    if (slopes.length === 1) return this.startRide(slopes[0].id, gearOn(slopes[0]));
    up.there = true;
    riding.panel.riding(lift!.name, 0, false, 0);
    riding.panel.ask('Which way down?', `${lift!.name} ends here.`, [
      ...slopes.slice(0, 5).map((s, i) => ({ text: `${s.name} (${s.use === 'park' ? 'snow park' : s.use === 'sledge' ? 'sledge run' : s.color})`, go: () => this.startRide(s.id, gearOn(s)), main: i === 0 })),
      { text: 'Back to the resort', go: () => this.endRide() },
    ]);
  }

  /** Stands up at the top and glides away from the chair. With one slope there they ski to it by themselves, with more of them signs show the ways. */
  private getOff(lift: LiftState, slopes: SlopeState[]): void {
    const riding = this.riding!;
    const { ride, view, swing } = riding;
    const { line } = this.lifts.models.get(lift.id)!.real!;
    // Whoever skips the ride is at the top at once.
    const skipped = (riding.up!.last ?? 0) < lift.length - 60;
    riding.up = null;
    this.loop.speed = 1 / CROWD.timeScale;
    ride.from(line.leaving, line.angle, 3);
    view.anew();
    if (!skipped) swing.begin(2.4, this.world(ride, 1.1));
    this.cross(slopes[0]);
    riding.falls = 0;
    riding.airborne = false;
    Object.assign(riding, { rest: 9, to: null, idle: 1, stuck: 0, away: { slopes, left: 25, line } });
  }

  /** What the skier does by itself while no key is pressed: to the lift after a run, and from the lift to the slope. */
  private guide(input: Input, seconds: number): void {
    const riding = this.riding!;
    const { ride, panel, gear } = riding;
    riding.rest = Math.max(0, riding.rest - seconds);
    const busy = input.steer !== 0 || input.brake || input.jump || input.climb || (input.tuck && panel.hasKeys);
    riding.idle = busy ? 0 : riding.idle + seconds;
    const blocked = (p: Point) => ride.world.obstacle(p) !== null;
    const { away } = riding;
    if (away) {
      away.left -= seconds;
      // The chair gives them a push, even where it goes on uphill, so the next one doesn't reach them.
      if (away.left > 23 && ride.speed < 4.2 && ride.fallen <= 0) ride.shove(Math.min(4.2 - ride.speed, seconds * 3));
      const ends = away.slopes.map(s => ({ s, at: along(s.path, 45) }));
      const near = Math.min(...ends.map(({ at }) => distance(at, ride)));
      const over = away.left <= 0 || near < 14 || (busy && away.slopes.length === 1);
      for (const { s, at } of away.slopes.length > 1 ? ends : []) panel.tag(s.name, SIGN[s.use === 'sledge' || s.use === 'park' ? 'other' : s.color], over ? null : this.stage.toScreen(this.world(at, 3)));
      if (over) {
        riding.away = null;
        panel.hint('');
      } else if (away.slopes.length > 1) {
        // They stop a few meters beside the lift and wait for the player to choose.
        panel.hint('Ski to the slope you like');
        const { line } = away;
        if (riding.idle > 0.5) {
          if (line.where(ride).right < line.size.half + 8 && away.left > 18) Object.assign(input, pilot(ride, line.at(line.size.half + 13, line.plan.length - 7), 4, blocked), { tuck: false });
          else input.brake = true;
          away.left = Math.max(away.left, 5);
        }
      } else Object.assign(input, pilot(ride, wayOut(away.line, ride, ends[0].at), 7, blocked), { tuck: false });
      return;
    }
    const lifts = this.liftsFor(gear);
    /** The closest lift, whose way in is shown. */
    let close: { line: LiftLine; far: number } | null = null;
    // A gate that takes nobody says why.
    const shut = this.shut(ride, lifts);
    for (const lift of lifts) {
      const line = this.lifts.models.get(lift.id)?.real?.line;
      if (!line) continue;
      const far = distance(line.entry, ride);
      if (far < SHOWN && far < (close?.far ?? Infinity)) close = { line, far };
      panel.tag(`${lift.name}: get on here`, 0x1f62c9, far < 90 || lift.id === riding.to ? this.stage.toScreen(this.world(line.entry, 7.4)) : null);
      if (riding.rest <= 0 && !ride.air && ride.fallen <= 0 && line.takes(ride) && (ride.speed < 1 || !line.outside(ride) || new GlideIn(ride, line.boarding, line.angle, line.gate).winds < 3.9)) return this.board(lift, true);
    }
    const line = lifts.some(l => l.id === riding.to) ? this.lifts.models.get(riding.to!)?.real?.line : null;
    if (riding.to === null) {
      // Whoever still has the speed of a run is not looking for a lift.
      if (!panel.showsCard) panel.hint(shut || panel.climbing(ride, close && ride.speed < 14 ? wayText(close.line, ride) : ''));
      return;
    }
    riding.stuck = ride.speed < 0.8 ? riding.stuck + seconds : 0;
    // Whoever stands still, or whose lift has stopped, reads how the run was and chooses.
    if (!line || riding.stuck > 2.5) {
      riding.to = null;
      panel.hint('');
      panel.untag();
      panel.reveal();
      const slope = this.resort.runOf(riding.slope);
      if (slope) panel.offer(this.ways(slope));
      return;
    }
    panel.hint(riding.idle > 0.6 ? 'On to the lift' : panel.climbing(ride, wayText(line, ride)));
    if (riding.idle > 0.6) Object.assign(input, pilot(ride, wayIn(line, ride), 5, blocked), { tuck: false, climb: true });
  }

  /** The towers and stations of the lifts. */
  private towers(): InTheWay[] {
    return this.resort.lifts.flatMap(({ id, type }) => (this.lifts.models.get(id)?.towers ?? []).map((t, i, all) => (i === 0 || i === all.length - 1 ? { x: t.x, z: t.z, r: type === 'button' ? 13 : 24 } : t)));
  }

  /** Who else is on a slope when the player starts. */
  private company(slope: SlopeState): Company {
    const trail = slope.use === 'trail';
    const skiing = this.night.active || this.night.closing ? [] : this.resort.guests.filter(g => g.doing === 'skiing' && g.edge?.kind === 'ski' && (g.edge.slope.use === 'trail') === trail);
    return new Company(slope.length, skiing.filter(g => g.edge?.kind === 'ski' && g.edge.slope === slope).length, skiing.length, Math.random, trail);
  }

  private snapshot(): Before {
    const { guests, patrol, school, lifts, time } = this.resort;
    return { guests: new Map(guests.map(g => [g.id, { done: g.done, edge: g.edge, x: g.at.x, z: g.at.z }])), patrol: new Map(patrol.pairs.map(p => [p.id, { done: p.done, edge: p.edge, x: p.at.x, z: p.at.z }])), lessons: new Map(school.lessons.map(l => [l.id, l.covered])), lifts: new Map(lifts.map(l => [l.id, l.clock])), time };
  }
  private remember(): void {
    const { close } = this.riding!;
    close.before = this.snapshot();
    close.part = Math.max(0, close.part - 1);
  }

  endRide(): void {
    this.loaded();
    const { riding, loop } = this;
    if (!riding) return;
    this.endContest();
    this.riding = null;
    this.events.skier = null;
    riding.view.end();
    riding.panel.node.remove();
    this.trail.pause();
    this.hud.node.hidden = false;
    this.mountain.resize(1);
    this.slopes.closeUp(false, this.resort.slopes);
    this.trails.closeUp(false, this.resort.trails, this.resort.slopes);
    this.closeUp(false);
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
    if (riding.up) return this.rise(riding.up, seconds, dark);
    const { ride, view, panel, contest, show, strider } = riding;
    // First the skier glides out behind the finish. Only then, somewhere they no longer are, comes the podium.
    if (contest?.winners && !contest.podium && contest.home > CEREMONY.least && (contest.stopped || contest.home > CEREMONY.most)) {
      const { mountain } = resort;
      const taken = [...this.village.shapes, ...this.nightlife.rooms, ...this.townlife.rooms];
      contest.podium = new Podium(resort.terrain, ceremonySite(resort, taken, GATHERINGS[contest.level].room), contest.winners, GATHERINGS[contest.level], `${LEVELS[contest.level].name} ${RACES[contest.race.course.kind].name}`, mountain.name);
      panel.cut();
      this.group.add(mark(contest.podium.group, 'soft'));
    }
    const party = contest?.podium ?? null;
    if (!contest && !strider) {
      const other = riding.roam.step(resort.slopes, riding.slope, ride, seconds);
      if (other) this.cross(other);
    }
    // Whoever climbs back up after a run skis that slope once more.
    const again = !contest && !strider && riding.done && ride.climbing ? resort.slopes.find(s => s.id === riding.slope) : null;
    if (again && closest(again.path, ride).at < again.length - RIDE.finish - 60) {
      this.cross(again);
      ride.time = ride.top = ride.falls = riding.falls = 0;
      Object.assign(riding, { to: null, stuck: 0 });
    }
    const stroke = ride.climbing?.count ?? 0;
    const slope = resort.runOf(riding.slope);
    const input = panel.input(seconds);
    if (!contest && !strider) {
      this.guide(input, seconds);
      if (riding.up) return this.rise(riding.up, 0, dark);
    }
    const legs = panel.takeStroke(seconds);
    const moves = panel.takeMoves();
    // Behind the finish racers stop by themselves.
    if (party || (contest?.stopped && (contest.winners || (!input.tuck && !input.steer)))) input.brake = true;
    else if (contest?.race.done && !contest.stopped) {
      const { path, finish, runout } = contest.race.course;
      const { to, brake } = runout ? { to: runout.end - RUNOUT.stop, brake: RUNOUT.brake } : { to: finish + GLIDE.long, brake: GLIDE.brake };
      const left = to - (strider?.at ?? closest(path, ride).at);
      legs.left = legs.right = moves.sprint = false;
      input.tuck = false;
      // Once they are slow they stay where they are.
      input.brake ||= ride.speed ** 2 / (2 * brake) >= left || (contest.home > 2 && ride.speed < 5);
      contest.stopped = contest.home > 1 && ride.speed < 0.5;
    }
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
      if (contest.start.left) contest.view.house?.leave();
    } else contest?.start.wait(seconds, holds);
    // The poles have both hands until the start is over.
    if (contest && !contest.start.over) input.tuck = false;
    contest?.view.house?.show(contest.wait);
    panel.start(contest?.start ?? null, contest?.wait ?? 0, push);
    const waiting = contest !== null && !contest.start.left;
    // They glide out, and only skate on if they want to once they stood.
    if (contest?.arena && contest.race.done) ride.gentle = !(contest.stopped && input.tuck);
    this.solids.look(ride);
    // Nobody races on into the lift.
    const slower = riding.done && riding.to === null && !contest && !input.tuck && !input.steer && (!strider || strider.style === 'glide') ? Math.exp(-seconds * 2.2) : 1;
    ride.vx *= slower;
    ride.vz *= slower;
    // Small steps, so nobody passes through a tree between two pictures.
    const steps = Math.max(1, Math.ceil(seconds * 120));
    const rivals = contest?.rivals ?? null;
    if (rivals && contest && strider && contest.wait <= 0) {
      // They leave at the signal, and so does the clock.
      if (waiting) {
        contest.race.time += seconds;
        contest.clock += seconds;
        contest.film.note(ride, contest.race.time);
      }
      const parts = Math.max(1, Math.ceil(seconds * 60));
      for (let i = 0; i < parts; i++) rivals.step(seconds / parts, { at: strider.at, aside: strider.aside, goal: strider.track, speed: ride.speed });
    }
    const { news } = riding;
    news.left = Math.max(0, news.left - seconds);
    if (strider) {
      strider.others = rivals && contest ? rivals.all.map(r => ({ ...spotOf(contest.race.course.path, r), at: r.at, aside: r.aside, speed: r.speed })) : riding.close.people;
      if (!waiting && !riding.done) {
        for (const way of moves.tracks) strider.shift(way);
        if (moves.sprint) {
          if (strider.sprint()) sound.cue('kick');
          else if (strider.sprinting <= 0) riding.news = { text: strider.style === 'tuck' ? 'No sprint while you crouch' : 'Too tired to sprint', left: 1.6 };
        }
      }
    }
    let last: Stroke | null = null;
    for (let i = 0; i < steps && !waiting; i++) {
      if (strider) {
        const stroke = strider.step({ left: legs.left && i === 0, right: legs.right && i === 0, pole: input.tuck, brake: input.brake, ago: legs.ago }, seconds / steps);
        last = stroke ?? last;
        if (stroke) sound.cue(stroke === 'pole' ? 'pole' : stroke === 'good' || stroke === 'late' || stroke === 'step' ? 'glide' : 'scrape');
      } else ride.step({ ...input, jump: input.jump && i === 0 }, seconds / steps);
      contest?.race.step(ride, seconds / steps);
      if (contest && !contest.race.done) contest.film.note(ride, contest.race.time);
    }
    if (ride.climbing && ride.climbing.count !== stroke) sound.cue('pole');
    if (contest && !waiting) contest.clock += seconds;
    if (strider && strider.bumps > riding.bumps) {
      riding.bumps = strider.bumps;
      riding.news = { text: 'Too close! That cost speed', left: 1.4 };
      sound.cue('scrape');
    }
    const dared = strider && !riding.done ? riding.dares?.step(strider, riding.close.people, last, seconds) : null;
    if (dared) {
      panel.dared(dared);
      sound.cue('trick');
    }
    if (contest?.race.done) contest.home += seconds;
    if (contest?.arena) {
      const spot = contest.arena.where(ride);
      const deep = contest.arena.deep(ride);
      contest.view.runout?.update(seconds, deep, spot?.aside ?? 0);
      if (deep > 0 && !contest.caught) sound.cue('land');
      contest.caught = deep > 0;
    }
    if (contest && slope) this.judge(contest, slope, riding.done, seconds);
    if (ride.landed) {
      const trick = show && trickOf(ride.landed, riding.gear === 'board');
      ride.landed = null;
      if (trick && show && !riding.done) {
        panel.landed(show.land(trick));
        sound.cue('trick');
      }
    }
    if (ride.falls > riding.falls) show?.fall();
    show?.step(seconds);
    riding.scout.step(ride, ride.met !== null, seconds);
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
    this.trail.draw(ride, view.aside, strider?.held ? 0.12 : 1);
    const here = party?.site ?? ride;
    this.mountain.surround(here);
    const { close } = riding;
    close.at = { x: here.x, z: here.z };
    close.clock += seconds;
    close.me = !strider || rivals ? null : { at: strider.at % (slope?.length ?? 1), speed: ride.speed, aside: strider.aside };
    close.people.length = 0;
    close.spray = (x, z, outX, outZ, strong) => view.other(x, z, outX, outZ, strong, seconds);
    view.hidden = party !== null;
    const gate = contest && !contest.race.done ? contest.race.course.gates[contest.race.next] : null;
    view.gate = gate && !gate.finish ? Math.max(0, (gate.x - ride.x) * gate.fx + (gate.z - ride.z) * gate.fz) : Infinity;
    party?.update(seconds, this.stage.camera.position);
    contest?.day?.update(ride, close.clock);
    view.update(ride, seconds, dark, () => {
      party?.add(view.riders);
      if (rivals && !party) contest!.crowd!.draw(view.riders, rivals.all, close.clock, seconds);
      this.skiers.update(resort, this.lifts, close.clock, CLOSE, close);
      for (const { matrix, stance, clothes } of contest?.view.house?.people ?? []) view.riders.add(matrix, { ...stance, time: close.clock }, clothes);
    });
    const from = view.camera(ride, seconds);
    this.stage.ride(party?.camera(this.stage.camera.aspect) ?? { ...from, ...riding.swing.step(from, this.world(ride, 1.1), seconds) });
    for (const ghost of contest?.ghosts ?? []) {
      const at = ghost.update(party ? 0 : contest!.clock, ride, seconds);
      panel.tag(ghost.name, ghost.tint, at && this.stage.toScreen(at));
    }
    if (rivals && strider) {
      // The next ones ahead have names, close enough to read.
      const ahead = rivals.all.filter(r => r.at > strider.at + 2 && r.at < strider.at + 70 && r.time === null && !party).sort((a, b) => a.at - b.at).slice(0, 3);
      for (const r of rivals.all) {
        const at = ahead.includes(r) ? spotOf(contest!.race.course.path, r) : null;
        panel.tag(r.name, 0xff8412, at && this.stage.toScreen(this.world(at, 2.7)));
      }
    }
    if (contest) riding.done = contest.race.done;
    else if (slope && !riding.done && (strider ? strider.at >= riding.goal : finished(slope, ride))) {
      riding.done = true;
      this.wrapUp(slope);
    }
    if (show) panel.showing(show, seconds, slope ? medalPoints(slope.length) : null);
    const near = slope && closest(slope.path, ride);
    const left = strider ? (contest?.race.course.finish ?? riding.goal) - strider.at : slope && near && near.away < slope.width * 1.5 ? (contest?.race.course.finish ?? slope.length) - near.at : null;
    panel.update(ride, left, show !== null, strider, seconds);
    if (slope && !strider && !party && !panel.showsCard) panel.map.show(resort, ride, slope, contest?.race.course ?? null, contest?.race.next ?? 0, seconds);
    else panel.map.node.hidden = true;
    if (strider) panel.tell(strider, riding.news.left > 0 ? riding.news.text : '', riding.done ? null : riding.dares?.now ?? null);
  }

  /** Someone who skis freely has come to another slope, and that is now the one they ski. */
  private cross(slope: SlopeState): void {
    const riding = this.riding!;
    riding.slope = slope.id;
    riding.done = false;
    riding.scout = new Scout();
    riding.show = slope.use === 'park' ? new Show() : null;
    riding.again = () => this.startRide(slope.id, riding.gear);
    riding.panel.cross(slope.name);
    const company = this.company(slope);
    // Nobody appears out of nowhere next to the player.
    const { at } = closest(slope.path, riding.ride);
    for (let i = company.people.length - 1; i >= 0; i--) if (Math.abs(company.people[i].done - at) < 220) company.people.splice(i, 1);
    Object.assign(riding.close, { slope, company });
    this.events.skier = { slope: slope.id, racing: false };
  }

  /** The end of a run that was no race: points, what the player noticed, and where to go next. */
  private wrapUp(slope: SlopeState): void {
    const { resort, sound } = this;
    const { panel, ride, show, scout, dares } = this.riding!;
    const old = slope.show?.score ?? 0;
    let news = '';
    if (show && show.score > old) {
      slope.show = { score: show.score, trick: show.best!.name };
      if (resort.record()) news = TALK;
      this.save();
    } else if (!show && resort.greet()) news = 'Guests liked to meet the boss on the slope.';
    const rank = show ? medalFor(show.score, slope.length) : 0;
    const prize = rank ? resort.awardPark(slope, rank) : 0;
    if (prize) this.save();
    if (rank) sound.cue('goal');
    const famous = rank === 1 && prize > 0;
    panel.finish(ride, show, old, { news: famous ? 'Your park is famous: more good skiers and snowboarders come until the winter ends.' : news, rank, prize, points: medalPoints(slope.length), extra: dares?.count ? `${dares.count} ${dares.count === 1 ? 'challenge' : 'challenges'} done.` : '' });
    const tips = scout.tips(resort, slope);
    panel.notes(show ? tips.filter(t => t.fix).slice(0, 1) : tips, tip => this.fix(slope, tip));
    panel.offer(this.ways(slope));
    // With a lift near they ski on to it, and the card waits until they sit there.
    const end = slope.path[slope.path.length - 1];
    const [next] = this.riding!.contest || this.riding!.strider || slope.use === 'sledge' ? [] : this.liftsFor(this.riding!.gear).filter(l => distance(l.bottom, end) < NEAR_LIFT).sort((a, b) => distance(a.bottom, end) - distance(b.bottom, end));
    if (next) {
      panel.hold();
      Object.assign(this.riding!, { to: next.id, stuck: 0 });
    }
  }

  private fix(slope: SlopeState, { fix }: Tip): string | null {
    const { resort } = this;
    const problem = fix === 'groom' ? resort.groomNow(slope.id) : fix === 'cannons' ? resort.addCannons(slope.id) : resort.setWidth(slope.id, slope.width + WIDTHS.step);
    if (!problem) this.sound.cue('built');
    return problem;
  }

  /** Gates that were hit or missed, and the result at the end. */
  private judge(contest: Contest, slope: SlopeState, over: boolean, seconds: number): void {
    const { race, view, wait, level, rivals } = contest;
    // On a trail everyone is ranked as they came in.
    const field = rivals && race.done && !over ? rivals.table(null) : contest.field;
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
      const table = field.length && counts ? [...field, { name: 'You', from: '', time: race.time, you: true }].sort((a, b) => a.time - b.time) : field;
      let news = '';
      if (record) {
        writeGhost(storage, this.slot, `${slope.id}-${kind}${LAID}`, contest.film.done(ride, race.time, race.passed));
        if (resort.record()) news = TALK;
        slope.best = { ...slope.best, [kind]: { time: race.time, splits: [...race.splits] } };
      }
      if (counts) sound.cue('goal');
      const rank = table.findIndex(p => p.you) + 1;
      const medal = rank > 0 && rank < 4;
      const prize = medal ? resort.award(slope, kind, level, rank) : 0;
      if (medal && resort.cheer(level)) news = CHEER[level];
      if (record || medal) this.save();
      if (rank && resort.events.now === 'race' && raceSlope(resort) === slope && raceKind(resort) === kind) resort.tell(`You came ${place(rank)} of ${table.length} in the ${RACES[kind].name.toLowerCase()} on ${slope.name}!`, rank < 4 ? 'goal' : 'info');
      panel.raced({ race, best: old, record, table, level, prize, news }, ride);
      const next = medal ? LEVEL_NAMES[LEVEL_NAMES.indexOf(level) + 1] : undefined;
      const [again, ...others] = [{ text: 'Race again', go: () => this.riding?.again(), main: !next }, ...this.ways(slope).filter(w => w.text !== 'Skip to the top').map(w => ({ ...w, main: false }))];
      panel.offer([...(next ? [{ text: `On to the ${LEVELS[next].name}`, go: () => this.startRide(slope.id, this.riding!.gear, kind, next), main: true }] : []), again, ...others]);
      if (medal) {
        const { gear } = this.riding!;
        const wears = (name: string, i: number) => {
          const known = rivals?.all.findIndex(r => r.name === name) ?? -1;
          if (known >= 0) return suitOf(name, known);
          const usual = clothesFor([...name].reduce((sum, c) => sum * 31 + c.charCodeAt(0), i) % 997);
          return { ...(gear === 'nordic' ? nordic(usual) : usual), bib: (i + 1) % 3 };
        };
        // Whoever has no country of their own in the list is from here.
        contest.winners = table.slice(0, 3).map((p, i) => ({ look: p.you ? this.wears(gear, { bib: 0, long: RACES[kind].skis.length }) : { ...wears(p.name, i), long: RACES[kind].skis.length }, nation: p.from || HOME[resort.mountain.id] }));
        panel.stepAside();
      }
    }
    const { strider } = this.riding!;
    panel.racing(race, contest.compare, old, wait, level, rivals && strider && { place: rivals.place(strider.at), of: rivals.all.length + 1 });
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
    const home = terrain.height(village.x, village.z);
    const tall = (text: string, p: Point) => {
      const h = terrain.height(p.x, p.z);
      const more = Math.round(h - home);
      return label(`${text} ${Math.round(h).toLocaleString('en')} m${more ? ` (${more > 0 ? '+' : '−'}${Math.abs(more)})` : ''}`, p);
    };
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
    if (this.playing && !this.resort.business.closed) writeSave(storage, this.slot, this.resort.save());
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
    for (const part of [this.lifts.group, this.slopes.group, this.trails.group, this.tools.preview, this.tools.arrows]) dispose(part);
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
    // Anywhere on a slope or trail counts, so people and cables above it have to be hit well.
    const ground = stage.groundAt(x, y);
    const slope = ground && slopeAt(resort.groomed, ground);
    const street = ground && !slope && resort.streets.find(s => closest(s.path, ground).away < s.half + 1);
    if (slope) [best, away] = [{ slope: slope.id }, SLOPE_REACH];
    else if (street) [best, away] = [{ street: street.id }, SLOPE_REACH];
    if (guests) for (const [id, at] of this.skiers.drawn) consider(at, { guest: id });
    if (guests) for (const [id, at] of this.skiers.patrol.drawn) consider(at, { patrol: id });
    if (guests) for (const [id, at] of this.skiers.school.drawn) consider(at, { lesson: id });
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
    if (!slope) for (const slope of resort.groomed) for (const p of slope.path) consider(this.world(p), { slope: slope.id }, 6);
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
    if ('patrol' in selected) {
      const pair = resort.patrol.pairs.find(p => p.id === selected.patrol);
      return pair ? (this.skiers.patrol.drawn.get(pair.id) ?? this.world(pair.at, 10)) : null;
    }
    if ('lesson' in selected) return this.skiers.school.drawn.get(selected.lesson) ?? null;
    if ('lift' in selected) {
      const lift = resort.lifts.find(l => l.id === selected.lift);
      return lift ? this.world({ x: (lift.bottom.x + lift.top.x) / 2, z: (lift.bottom.z + lift.top.z) / 2 }, 14) : null;
    }
    if ('building' in selected) {
      const building = resort.buildings.find(b => b.id === selected.building);
      return building ? this.world(building.at, 20) : null;
    }
    if ('street' in selected) {
      const path = resort.streets.find(s => s.id === selected.street)?.path;
      return path ? this.world(path[Math.floor(path.length / 2)], 4) : null;
    }
    const slope = resort.runOf(selected.slope);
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
    if (found && !('guest' in found) && !('patrol' in found) && !('lesson' in found)) return { id: 'lift' in found ? found.lift : 'slope' in found ? found.slope : 'street' in found ? found.street : found.building };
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
      this.trails.sync(resort.trails, resort.slopes);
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
    if (this.loading && this.riding && this.loading.settling.step(now)) {
      this.loaded();
      if (this.riding.contest) this.sound.cue('beep');
    }
    // Nobody skis off, and no clock runs, before the player can see it.
    this.ski(this.loading ? Math.min(seconds, 0.001) : seconds, this.night.dark);
    const { riding } = this;
    tools.update();
    root.classList.toggle('building', tools.active !== null);
    const lining = tools.active === 'slope';
    const { help } = hud;
    mountain.showColors(riding ? null : help, resort.terrain.height(resort.village.x, resort.village.z));
    const heights = help !== null;
    mountain.showLines(heights);
    mountain.showBlocked(heights || tools.active !== null);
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
    // Pink mornings and golden evenings would color the help colors, too.
    const day = daylight(heights && !riding ? NOON : dayPart(resort.business, night.hour));
    stage.setLight(day, { dark, gray: weather.gray, thick: Math.max(0, weather.falling - 0.15) * 0.9, fog: Math.min(0.88, weather.fog + day.dawn * 0.7), time: clock });
    mountain.cull();
    const sunny = (1 - weather.gray * 0.8) * (1 - dark);
    root.style.setProperty('--dawn', (day.dawn * sunny).toFixed(3));
    root.style.setProperty('--dusk', (day.dusk * sunny).toFixed(3));
    root.style.setProperty('--gray', weather.gray.toFixed(3));
    nightGlow.value = dark;
    root.style.setProperty('--night', dark.toFixed(3));
    this.slopes.update(far, size, lining, dark);
    this.slopes.showWear(resort, now);
    this.trails.update(far, size, lining, dark);
    this.trails.showWear(resort, now);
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
    this.showWays(taken);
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

  /** The end of an arrow, or the last part of it that can be seen. */
  private nearEnd({ from, to }: Way): Vector3 {
    let at = this.world(to, 14);
    for (let f = 1; f >= 0.2; f -= 0.05) {
      at = this.world({ x: from.x + (to.x - from.x) * f, z: from.z + (to.z - from.z) * f }, 14);
      const { x, y } = this.stage.toScreen(at);
      const wide = root.clientWidth > 700;
      if (x > 105 && x < root.clientWidth - 105 && y > (wide ? 110 : 250) && y < root.clientHeight - 180 && !(wide && x < 390 && y < 310)) break;
    }
    return at;
  }

  /** What waits at the end of each arrow. When a slope gets drawn, the tops of lifts are marked instead. */
  private showWays(taken: Pixel[]): void {
    const { tools, stage, resort, wayNodes } = this;
    const signs =
      tools.active === 'slope' && !tools.drawing
        ? tools.use === 'trail' ? [] : resort.lifts.map(l => ({ text: `▲ Top of ${l.name}`, at: this.world(l.top, 22) }))
        : tools.ways.map(w => ({ text: `↑ ${Math.round(w.rise / 10) * 10} m up, ${w.color} slope back`, at: this.nearEnd(w) }));
    while (wayNodes.length < signs.length) {
      const node = el('div', 'place way');
      wayNodes.push(node);
      this.hud.node.prepend(node);
    }
    wayNodes.forEach((node, i) => {
      const sign = signs[i];
      const { x, y } = sign ? stage.toScreen(sign.at) : { x: -1, y: -1 };
      node.hidden = !sign || x < 0 || y < 60 || x > root.clientWidth || y > root.clientHeight - 70;
      if (node.hidden) return;
      taken.push({ x, y });
      if (node.textContent !== sign.text) node.textContent = sign.text;
      node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    });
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
      ...resort.patrol.accidents.flatMap(a => {
        const at = a.state !== 'sled' && this.skiers.drawn.get(a.guest);
        return at ? [[`hurt${a.guest}`, { text: a.state === 'helped' ? '✚ Ski patrol is there' : a.pair === null ? '✚ Hurt, nobody free yet' : '✚ Hurt, help is coming', at: at.clone().setY(at.y + 0.22) }] as const] : [];
      }),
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
    // Softer while they ski, so the snow can be heard.
    sound.play(riding ? 0.65 : 1, night.active);
    sound.surround(
      {
        edges: riding && !riding.ride.air && riding.ride.fallen <= 0 ? Math.min(1, 0.06 + riding.ride.speed * 0.008 + riding.ride.skid * 0.14 + riding.ride.slip * 0.5 + riding.ride.load * riding.ride.cut * 0.3 + Math.abs(riding.ride.edge) * riding.ride.speed * 0.016) : 0,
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
  /** Whether the end of the challenge has been shown. */
  let judged = false;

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
    stage.show(place.terrain, resort.village, place.mountain.id);
    session = new Session(resort, stage, view, sound, menu, () => resort.winters.length && review(), () => pauseFor(guideScreen));
    session.playing = playing;
    // What was over before it was saved has been seen.
    judged = resort.challenge?.stars != null;
  };
  const open = (resort: Resort) => {
    begin(resort, true);
    markPlaying(tab, session!.slot);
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
    markPlaying(tab, null);
    const saves = Object.fromEntries(Object.values(MOUNTAINS).map(m => [m.id, readSave(storage, m.id)])) as Record<MountainId, Saved | null>;
    // Checked here, so Continue never leads to a broken resort.
    const saved = saves[place.mountain.id];
    if (!load(saved)) saves[place.mountain.id] = null;
    show(
      startScreen(place.mountain, saves, travel, () => open(load(saved)!), mode => {
        open(fresh(mode));
        stage.resetCamera();
      }, () => {
        open(load(saved)!);
        session!.hud.open('skiing');
      }, () => {
        // On top of the start screen, which stays as it is.
        const below = overlay!;
        below.inert = true;
        const guide = guideScreen(() => {
          guide.remove();
          below.inert = false;
        });
        root.append(guide);
      }, { won: readWon(storage), saved: new Set(CHALLENGE_IDS.filter(id => readSave(storage, `challenge-${id}`))), go: (id, again) => void challenge(id, again) }),
    );
  };
  /** Starts a challenge, or goes on with it. */
  const challenge = async (id: ChallengeId, again: boolean) => {
    const { mountain, mode } = CHALLENGES[id];
    if (place.mountain.id !== mountain) {
      await travel(mountain);
      if (place.mountain.id !== mountain) return;
    }
    const saved = again ? null : load(readSave(storage, `challenge-${id}`));
    const resort = saved ?? new Resort(place.terrain, place.mountain.village, newSeed(), mode, { ...place, mountain: mountainFor(place.mountain, id) });
    if (!saved) setUp(resort, id);
    open(resort);
    session!.save();
    if (!saved) {
      stage.resetCamera();
      session!.hud.open('challenge');
    }
  };
  /** A look back at the last winter. The game waits. */
  const review = () => {
    const { resort } = session!;
    const [before, now] = [resort.winters.at(-2) ?? null, resort.winters.at(-1)!];
    pauseFor(done => reviewScreen(resort.mountain.name, now, before, done));
  };
  /** Something to read in the middle of the game, which goes on afterward as it was. */
  const pauseFor = (screen: (done: () => void) => HTMLElement) => {
    const { loop } = session!;
    session!.endRide();
    const { paused } = loop;
    show(screen(() => {
      show(null);
      loop.paused = paused;
    }));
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
    skis.pointer(event.pointerId, down ? (local(event).x < root.clientWidth / 2 ? 'left' : 'right') : null, event.pointerType === 'touch', local(event).x);
    return true;
  };
  canvas.addEventListener('pointercancel', event => steer(event, false));
  canvas.addEventListener('pointerdown', event => {
    if (steer(event, true)) return;
    pressed = local(event);
    if (event.isPrimary && event.button === 0) clicks.down(pressed);
  });
  const moved = (event: PointerEvent) => {
    session?.skis?.slide(event.pointerId, local(event).x);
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
  const slot = wasPlaying(tab, place.mountain.id);
  const again = slot && load(readSave(storage, slot));
  if (again) open(again);
  else menu();

  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (!session) return;
    session.frame(now, overlay ? null : cursor, mouse);
    const { resort } = session;
    if (overlay || !session.playing) return;
    const { challenge: task } = resort;
    // While the player skis, news can wait.
    if (task && task.stars !== null && !judged && !session.skis) {
      judged = true;
      const { stars } = task;
      if (stars) writeWon(storage, task.id, stars);
      session.save();
      if (stars) sound.cue('goal');
      pauseFor(done => challengeScreen(task.id, stars, resort.business.weeks, aimsOf(resort), resort.business.closed ? null : done, () => void challenge(task.id, true), menu));
      return;
    }
    if (resort.over && !session.skis) {
      resort.over = null;
      return review();
    }
    if (resort.business.closed) {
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
  const [place] = await Promise.all([fetchPlace(readMountain(storage)), loadBodies(), loadBranches()]);
  let stage: Stage;
  try {
    stage = createStage(canvas, place.terrain, place.mountain.village, place.mountain.id, readGraphics(storage));
  } catch (error) {
    console.error(error);
    say('This game needs 3D graphics (WebGL), which this browser has turned off.');
    return;
  }
  start(stage, place);
}

open().catch(error => {
  console.error(error);
  say('The game could not be loaded. Check your connection and reload the page.');
});
