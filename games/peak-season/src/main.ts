import { Vector3 } from 'three';
import { ClickTracker } from '../../shared/clicks';
import { Loop } from '../../shared/loop';
import { KOPAONIK, MAP_SIDE } from './data/mountains';
import heightsUrl from './data/terrain/kopaonik.bin?url';
import { Resort } from './sim/resort';
import { decodeHeights, type Point, Terrain } from './sim/terrain';
import { Hud, type Selected } from './ui/hud';
import { Tools } from './ui/tools';
import { LiftViews } from './view/lifts';
import { MountainView } from './view/mountain';
import { createStage, type Stage } from './view/scene';
import { SkierViews } from './view/skiers';
import { SlopeViews } from './view/slopes';
import { villageModel } from './view/village';
import { SCALE } from './view/world';

const root = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

/** How near a click has to be, in pixels. */
const CLICK_REACH = 16;

function start(stage: Stage, terrain: Terrain): void {
  const resort = new Resort(terrain, KOPAONIK.village, Math.floor(Math.random() * 2 ** 32));
  const mountain = new MountainView(terrain, KOPAONIK);
  const lifts = new LiftViews(terrain);
  const slopes = new SlopeViews(terrain);
  const skiers = new SkierViews();
  const loop = new Loop(() => resort.step());
  const tools = new Tools(resort, id => {
    hud.select(resort.lifts.some(l => l.id === id) ? { lift: id } : { slope: id });
  });
  const hud = new Hud(root, KOPAONIK, resort, loop, tools, stage.resetCamera);
  const village = villageModel(terrain, resort.village);
  stage.scene.add(mountain.group, lifts.group, slopes.group, skiers.group, village.group, tools.preview);

  const world = (p: Point, above = 0): Vector3 => new Vector3(p.x * SCALE, (terrain.height(p.x, p.z) + above) * SCALE, p.z * SCALE);

  /** The guest, lift or slope drawn nearest to a click. */
  const pick = (x: number, y: number): Selected => {
    let best: Selected = null;
    let away = CLICK_REACH;
    const consider = (at: Vector3, selected: Selected, bonus = 0) => {
      const s = stage.toScreen(at);
      const d = Math.hypot(s.x - x, s.y - y) + bonus;
      if (d < away) [best, away] = [selected, d];
    };
    for (const [id, at] of skiers.drawn) consider(at, { guest: id });
    for (const lift of resort.lifts) {
      const towers = lifts.models.get(lift.id)?.towers ?? [];
      const top = (i: number) => new Vector3(towers[i].x, towers[i].y, towers[i].z).multiplyScalar(SCALE);
      for (let i = 1; i < towers.length; i++) {
        for (let f = 0; f <= 1; f += 0.1) consider(top(i - 1).lerp(top(i), f), { lift: lift.id }, 4);
      }
      consider(world(lift.bottom, 10), { lift: lift.id }, -6);
      consider(world(lift.top, 10), { lift: lift.id }, -6);
    }
    for (const slope of resort.slopes) for (const p of slope.path) consider(world(p), { slope: slope.id }, 6);
    return best;
  };

  /** Where the popup points. */
  const anchor = (): Vector3 | null => {
    const { selected } = hud;
    if (!selected) return null;
    if ('guest' in selected) {
      const guest = resort.guests.find(g => g.id === selected.guest);
      return skiers.drawn.get(selected.guest) ?? (guest ? world(guest.at, 10) : null);
    }
    if ('lift' in selected) {
      const lift = resort.lifts.find(l => l.id === selected.lift);
      return lift ? world({ x: (lift.bottom.x + lift.top.x) / 2, z: (lift.bottom.z + lift.top.z) / 2 }, 14) : null;
    }
    const slope = resort.slopes.find(s => s.id === selected.slope);
    return slope ? world(slope.path[Math.floor(slope.path.length / 2)]) : null;
  };

  const clicks = new ClickTracker();
  let cursor: { x: number; y: number } | null = null;
  const local = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) clicks.down(local(event));
  });
  canvas.addEventListener('pointermove', event => {
    if (!event.isPrimary) return;
    cursor = local(event);
    clicks.move(cursor);
    if (tools.active) tools.move(stage.groundAt(cursor.x, cursor.y));
  });
  canvas.addEventListener('pointerleave', () => {
    cursor = null;
    tools.move(null);
  });
  canvas.addEventListener('pointerup', event => {
    if (!event.isPrimary || event.button !== 0 || !clicks.up(local(event))) return;
    const { x, y } = local(event);
    if (!tools.active) {
      hud.select(pick(x, y));
      return;
    }
    const ground = stage.groundAt(x, y);
    if (ground) tools.click(ground);
  });
  document.addEventListener('keydown', event => {
    if (event.target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')) return;
    if (event.key === 'Escape') {
      if (tools.active) tools.choose(null);
      else hud.select(null);
    } else if (event.key === 'Enter') tools.finish();
    else if (event.key === 'Backspace') tools.undo();
    else if (event.key === ' ') {
      event.preventDefault();
      loop.paused = !loop.paused;
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loop.paused = true;
  });

  new ResizeObserver(() => stage.resize(root.clientWidth, root.clientHeight)).observe(root);
  stage.resize(root.clientWidth, root.clientHeight);
  stage.resetCamera();

  let version = -1;
  const frame = (now: number) => {
    loop.frame(now);
    if (version !== resort.version) {
      version = resort.version;
      lifts.sync(resort.lifts);
      slopes.sync(resort.slopes);
      mountain.clearFor(resort);
      village.clearFor(resort);
      stage.refreshShadows();
    }
    tools.update();
    root.classList.toggle('building', tools.active !== null);
    // Colors help most while choosing where a slope goes.
    mountain.showSteepness(hud.steepness || tools.active === 'slope');
    lifts.update(resort.time);
    const far = stage.camera.position.distanceTo(stage.controls.target);
    // Drawn larger from far away, so the crowds stay visible.
    skiers.update(resort, lifts, resort.time, Math.min(3.6, Math.max(1, far / 11)));
    stage.render();
    const at = anchor();
    hud.update(at && stage.toScreen(at), cursor);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) Object.assign(window, { peakDebug: { resort, loop, stage, tools, hud, world } });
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
