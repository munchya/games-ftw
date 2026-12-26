import { Group, Vector3 } from 'three';
import { ClickTracker } from '../../shared/clicks';
import { Loop } from '../../shared/loop';
import { BUILDINGS } from './data/buildings';
import { LIFTS } from './data/lifts';
import { profit } from './sim/business';
import { along } from './sim/slope';
import { WEEKS_IN_WINTER } from './data/money';
import { KOPAONIK, MAP_SIDE } from './data/mountains';
import heightsUrl from './data/terrain/kopaonik.bin?url';
import { Night } from './sim/night';
import { Resort, STEP } from './sim/resort';
import { decodeHeights, type Point, Terrain } from './sim/terrain';
import { Hud, type Selected } from './ui/hud';
import { closedScreen, startScreen } from './ui/screens';
import { markPlaying, readSave, wasPlaying, writeSave } from './ui/storage';
import { el } from './ui/dom';
import { Sound } from './ui/sound';
import { Tools } from './ui/tools';
import { GroomerViews } from './view/groomers';
import { LiftViews } from './view/lifts';
import { MountainView } from './view/mountain';
import { createStage, type Stage } from './view/scene';
import { SkierViews } from './view/skiers';
import { SlopeViews } from './view/slopes';
import { TravelView } from './view/travel';
import { VillageView } from './view/village';
import { WeatherView } from './view/weather';
import { dispose, nightGlow, SCALE } from './view/world';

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

/** One resort being played, with everything that draws and controls it. */
class Session {
  readonly loop: Loop;
  readonly tools: Tools;
  readonly hud: Hud;
  readonly night: Night;
  private readonly groomers: GroomerViews;
  private readonly travel: TravelView;
  private readonly weather = new WeatherView();
  /** Names on the map: the highest and lowest places and the village. */
  private readonly places: { node: HTMLElement; at: Vector3 }[];
  private pointed: Point | null = null;
  private last = 0;
  private heard: { news: object | null; weeks: number; night: boolean };
  private readonly group = new Group();
  private readonly lifts: LiftViews;
  private readonly slopes: SlopeViews;
  private readonly skiers: SkierViews;
  private readonly village: VillageView;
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
    this.lifts = new LiftViews(terrain);
    this.slopes = new SlopeViews(terrain);
    this.skiers = new SkierViews(terrain);
    this.village = new VillageView(terrain, resort);
    this.groomers = new GroomerViews(terrain);
    this.travel = new TravelView(terrain, resort);
    this.heard = { news: resort.news, weeks: resort.business.weeks, night: false };
    this.night = new Night(resort);
    this.loop = new Loop(() => {
      if (!this.night.step(STEP)) resort.step();
    });
    this.tools = new Tools(resort, id => {
      const { lifts, slopes } = resort;
      sound.cue('built');
      this.hud.select(lifts.some(l => l.id === id) ? { lift: id } : slopes.some(s => s.id === id) ? { slope: id } : { building: id });
    });
    this.hud = new Hud(KOPAONIK, resort, this.loop, this.tools, this.night, sound, { resetCamera: stage.resetCamera, leave });
    this.group.add(this.lifts.group, this.slopes.group, this.skiers.group, this.village.group, this.groomers.group, this.travel.group, this.weather.group, this.tools.preview);
    stage.scene.add(this.group);
    this.places = this.name(terrain);
    this.hud.node.prepend(...this.places.map(p => p.node));
    root.append(this.hud.node);
  }

  private name(terrain: Terrain): { node: HTMLElement; at: Vector3 }[] {
    const { heights, side, cell } = terrain;
    let [high, low] = [0, 0];
    heights.forEach((h, i) => {
      if (h > heights[high]) high = i;
      if (h < heights[low]) low = i;
    });
    const spot = (i: number): Point => ({ x: (i % side) * cell, z: Math.floor(i / side) * cell });
    const label = (text: string, p: Point) => ({
      node: el('div', 'place', `${text} ${Math.round(terrain.height(p.x, p.z)).toLocaleString('en')} m`),
      at: this.world(p, 25),
    });
    return [label('▲ Highest', spot(high)), label('▼ Lowest', spot(low)), label('Village', this.resort.village)];
  }

  save(): void {
    // A closed resort is not worth coming back to; the last good week stays saved.
    if (this.playing && !this.resort.business.closed) writeSave(storage, this.resort.save());
  }

  end(): void {
    this.hud.node.remove();
    this.group.removeFromParent();
    // Models of buildings are shared between sessions, so only what belongs to this one goes.
    for (const part of [this.lifts.group, this.slopes.group, this.tools.preview]) dispose(part);
  }

  private world({ x, z }: Point, above = 0): Vector3 {
    return new Vector3(x * SCALE, (this.resort.terrain.height(x, z) + above) * SCALE, z * SCALE);
  }

  /** The guest, building, lift or slope drawn nearest to a click. */
  private pick({ x, y }: Pixel): Selected {
    const { resort, stage } = this;
    let best: Selected = null;
    let away = CLICK_REACH;
    const consider = (at: Vector3, selected: Selected, bonus = 0) => {
      const s = stage.toScreen(at);
      const d = Math.hypot(s.x - x, s.y - y) + bonus;
      if (d < away) [best, away] = [selected, d];
    };
    for (const [id, at] of this.skiers.drawn) consider(at, { guest: id });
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
      return this.skiers.drawn.get(selected.guest) ?? (guest ? this.world(guest.at, 10) : null);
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

  key(key: string): void {
    if (key === 'Escape') this.hud.escape();
    else if (key === 'Enter') this.tools.finish();
    else if (key === 'Backspace') this.tools.undo();
    else if (key === ' ') this.loop.paused = !this.loop.paused;
    else this.hud.key(key);
  }

  frame(now: number, cursor: Pixel | null): void {
    const { resort, stage, tools, hud, mountain } = this;
    this.loop.frame(now);
    const seconds = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const changed = this.version !== resort.version;
    if (changed) {
      this.version = resort.version;
      this.lifts.sync(resort.lifts);
      this.slopes.sync(resort.slopes);
      this.village.sync();
      this.travel.sync();
      mountain.clearFor(resort);
      stage.refreshShadows();
    }
    if (changed || now - this.saved > SAVE_EVERY * 1000) {
      this.saved = now;
      if (!this.loop.paused || changed) this.save();
    }
    tools.update();
    root.classList.toggle('building', tools.active !== null);
    const lining = tools.active === 'slope';
    // Steepness colors help most while choosing where a slope goes.
    mountain.showSteepness(hud.steepness || lining);
    const heights = hud.steepness || lining || (tools.active !== null && tools.active in LIFTS);
    mountain.showLines(heights);
    mountain.showSnow(resort.weather);
    const far = stage.camera.position.distanceTo(stage.controls.target);
    // Drawn larger from far away, so the crowds stay visible.
    const size = Math.min(3.4, Math.max(1, far / 11));
    this.lifts.update(resort.time);
    const { night } = this;
    const { dark } = night;
    const { weather } = this;
    const { sky, cold } = resort.weather;
    const clock = resort.time + night.total;
    weather.update(sky, this.slopes.cannons, cold, stage.camera, stage.controls.target, clock, this.loop.paused ? 0 : seconds, dark);
    stage.setLight(dark, weather.gray, Math.max(0, weather.falling - 0.15) * 0.9);
    root.style.setProperty('--gray', weather.gray.toFixed(3));
    nightGlow.value = dark;
    root.style.setProperty('--night', dark.toFixed(3));
    this.slopes.update(far, size, lining, dark);
    this.slopes.showWear(resort, now);
    this.travel.update(clock, size);
    this.groomers.update(night, size);
    this.village.update(clock, size, dark);
    // Everyone is indoors at night.
    this.skiers.update(resort, this.lifts, resort.time, size * Math.max(0, 1 - dark * 1.4));
    stage.render();
    const at = this.anchor();
    hud.update(now, at && stage.toScreen(at), cursor, cursor && this.pointed);
    for (const { node, at: place } of this.places) {
      const { x, y } = stage.toScreen(place);
      node.hidden = !heights || x < 0 || y < 60 || x > root.clientWidth || y > root.clientHeight - 70;
      if (!node.hidden) node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
    this.listen(far);
  }

  /** What the player hears: more of whatever is close to the middle of the screen. */
  private listen(far: number): void {
    const { resort, stage, sound, night, heard } = this;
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
        wind: 0.12 + this.weather.wind * 0.3 + far / 300,
        skis: Math.min(1, skiing / 5) * close,
        lifts: still ? 0 : lift * close,
        village: still ? 0 : near(resort.village, 600) * close * Math.min(1, resort.guests.length / 40),
        groomers: this.loop.paused ? 0 : Math.max(0, ...night.groomers.map(g => near(along(g.slope.path, g.at), 900))) * close,
      },
      resort.weather.sky === 'sunny' && !still && far < 40,
    );
  }
}

function start(stage: Stage, terrain: Terrain): void {
  const mountain = new MountainView(terrain, KOPAONIK);
  const sound = new Sound(storage);
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, () => sound.unlock());
  stage.scene.add(mountain.group);
  let session: Session;
  let overlay: HTMLElement | null = null;

  const show = (screen: HTMLElement | null) => {
    overlay?.remove();
    overlay = screen;
    if (screen) {
      session.loop.paused = true;
      root.append(screen);
    }
    session.hud.node.inert = screen !== null;
  };
  const open = (resort: Resort) => {
    session?.end();
    session = new Session(resort, stage, mountain, sound, menu);
    session.playing = true;
    markPlaying(tab, true);
    show(null);
  };
  const load = (saved: Parameters<typeof Resort.load>[3]): Resort | null => {
    try {
      return Resort.load(terrain, KOPAONIK.village, newSeed(), saved);
    } catch (error) {
      console.error(error);
      return null;
    }
  };
  const menu = () => {
    session.save();
    markPlaying(tab, false);
    const saved = readSave(storage);
    // Checked here, so Continue never leads to a broken resort.
    const usable = saved && load(saved) ? saved : null;
    show(
      startScreen(KOPAONIK, usable, () => open(load(usable!)!), mode => {
        open(new Resort(terrain, KOPAONIK.village, newSeed(), mode));
        stage.resetCamera();
      }),
    );
  };

  const clicks = new ClickTracker();
  let cursor: Pixel | null = null;
  const local = (event: PointerEvent): Pixel => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) clicks.down(local(event));
  });
  const moved = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    cursor = local(event);
    clicks.move(cursor);
    session.move(cursor);
  };
  canvas.addEventListener('pointermove', moved);
  // The first sign of the pointer after a menu closes can be this, without a move.
  canvas.addEventListener('pointerenter', moved);
  canvas.addEventListener('pointerleave', () => {
    cursor = null;
    session.move(null);
  });
  canvas.addEventListener('pointerup', event => {
    if (event.isPrimary && event.button === 0 && clicks.up(local(event))) session.click(local(event));
  });
  document.addEventListener('keydown', event => {
    if (overlay || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')) return;
    if (event.key === ' ') event.preventDefault();
    session.key(event.key);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !overlay) session.save();
  });
  // Also when the page is closed or reloaded.
  window.addEventListener('pagehide', () => {
    if (!overlay) session.save();
  });

  new ResizeObserver(() => stage.resize(root.clientWidth, root.clientHeight)).observe(root);
  stage.resize(root.clientWidth, root.clientHeight);
  stage.resetCamera();

  // Whatever is saved, or an empty mountain, shows behind the start screen.
  const saved = readSave(storage);
  const usable = saved && load(saved);
  session = new Session(usable || new Resort(terrain, KOPAONIK.village, newSeed(), 'bluebird'), stage, mountain, sound, menu);
  // After a reload in the middle of a game, the game simply goes on.
  const again = usable && wasPlaying(tab) ? load(saved) : null;
  if (again) open(again);
  else menu();

  const frame = (now: number) => {
    session.frame(now, overlay ? null : cursor);
    const { resort } = session;
    if (resort.business.closed && !overlay) {
      const back = resort.seasonStart!;
      show(
        closedScreen(Math.floor(back.business.weeks / WEEKS_IN_WINTER) + 1, () => open(load(back) ?? new Resort(terrain, KOPAONIK.village, newSeed(), back.mode)), menu),
      );
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) {
    const world = ({ x, z }: Point) => new Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE);
    Object.assign(window, {
      peakDebug: {
        stage,
        world,
        sound,
        get session() { return session; },
        get resort() { return session.resort; },
        get loop() { return session.loop; },
        get tools() { return session.tools; },
        get hud() { return session.hud; },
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
  const response = await fetch(heightsUrl);
  if (!response.ok) throw new Error(`Mountain file: ${response.status}`);
  const terrain = new Terrain(decodeHeights(await response.arrayBuffer()), MAP_SIDE, KOPAONIK.size);
  let stage: Stage;
  try {
    stage = createStage(canvas, terrain, KOPAONIK.village);
  } catch (error) {
    console.error(error);
    say('This game needs 3D graphics (WebGL), which this browser has turned off.');
    return;
  }
  start(stage, terrain);
}

open().catch(error => {
  console.error(error);
  say('The mountain could not be loaded. Check your connection and reload the page.');
});
