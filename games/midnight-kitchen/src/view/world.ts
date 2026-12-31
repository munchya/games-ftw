import * as THREE from 'three';
import { BOSSES } from '../data/enemies';
import { COLS, ROWS } from '../data/maps';
import type { Enemy, Game, Tower } from '../sim/game';
import { ROUTE_NAMES, type Track } from '../sim/path';
import type { AimedPower, EnemyKind, MapId, Point, Route, TowerKind } from '../sim/types';
import { FluidSource } from './fluid';
import { bake, cached, hdr, hitMaterial, icyMaterial, material, type Part, solid } from './bake';
import { BAR_HEIGHT, enemyModel, FLIES, iceCube } from './models';
import { type TowerRig, towerRig } from './towers';

export interface Selection {
  tile: Point | null;
  /** Tower kind being considered for the selected tile. */
  preview: TowerKind | null;
  /** Tower chosen from the bar, to be placed with the next click. */
  build: TowerKind | null;
  /** Power about to be used, and the spot under the pointer. */
  power: AimedPower | null;
  aim: Point | null;
}

/** How quickly a tower turns to its target. */
const TURN_SPEED = 13;
/** A bug this little outside the range is worth turning to. */
const LOOK_AHEAD = 1.2;
/** How long a new or upgraded tower takes to settle. */
const SETTLE_SECONDS = 0.45;
const FLASH_SECONDS = 0.07;
const DEATH_SECONDS = 0.32;
/** How long an entrance stays lit once its wave starts. */
const ENTRANCE_SECONDS = 5;
/** Tiles a bug walks while it climbs out of the goo at the start of its trail. */
const EMERGE = 0.85;
/** How far below the counter a bug starts, so it rises out of the goo. */
const EMERGE_DEPTH = 0.45;
/** Limb swings per tile walked, small bugs scurry. */
const STRIDE: Record<EnemyKind, number> = { normal: 16, fast: 18, armored: 13, swarm: 0, moth: 0, snail: 4, spider: 15, boss: 7, queen: 8, raccoon: 6 };
/** Wing beats of the fliers, in radians per second. */
const FLAP: Partial<Record<EnemyKind, number>> = { swarm: 55, moth: 24 };

interface TowerView {
  rig: TowerRig;
  /** Lit while the tower is on a Sugar Rush. */
  sugar: THREE.Mesh;
  /** Lit while a coffee pot speeds the tower up. */
  coffee: THREE.Mesh;
  /** Over the tower while a spider has it tied up. */
  web: THREE.Mesh;
  level: number;
  /** Way the head faces. */
  yaw: number;
  age: number;
}

interface EnemyView {
  model: THREE.Group;
  parts: THREE.Mesh[];
  cube: THREE.Mesh;
  bar: HealthBar;
  enemy: Enemy;
  /** Health when last drawn, to notice hits. */
  hp: number;
  flash: number;
}

interface Dying {
  model: THREE.Group;
  age: number;
  /** Which way it tumbles. */
  roll: number;
}

class HealthBar {
  private static readonly back = new THREE.SpriteMaterial({ color: 0x1a1020, depthTest: false });
  private static readonly fills = [0xff4d4d, 0xffc23d, 0x6fe06a].map(
    color => new THREE.SpriteMaterial({ color, depthTest: false }),
  );
  readonly group = new THREE.Group();
  private readonly fill = new THREE.Sprite(HealthBar.fills[2]);

  constructor(private readonly width: number) {
    const back = new THREE.Sprite(HealthBar.back);
    back.scale.set(width + 0.06, 0.15, 1);
    back.renderOrder = 10;
    this.fill.renderOrder = 11;
    this.group.add(back, this.fill);
  }

  set(ratio: number): void {
    this.group.visible = ratio < 1;
    const shown = Math.max(0.02, ratio);
    this.fill.scale.set(this.width * shown, 0.09, 1);
    // Keeps the left end in place while the bar shortens.
    this.fill.center.set(0.5 / shown, 0.5);
    this.fill.material = HealthBar.fills[ratio > 0.6 ? 2 : ratio > 0.3 ? 1 : 0];
  }
}

/** What belongs to the trails of one map. */
interface Ways {
  group: THREE.Group;
  arrows: Record<Route, THREE.Object3D>;
  /** The goo pools the bugs crawl out of, at the start of each trail. */
  fluids: Record<Route, FluidSource>;
}

function waysOf(track: Track): Ways {
  const arrows = { top: entranceArrows(track, 'top'), bottom: entranceArrows(track, 'bottom') };
  const fluids = { top: new FluidSource(track.positionAt(0, 'top')), bottom: new FluidSource(track.positionAt(0, 'bottom')) };
  const group = new THREE.Group().add(arrows.top, arrows.bottom, fluids.top.group, fluids.bottom.group);
  return { group, arrows, fluids };
}

/** Keeps the 3D models in step with the game. */
export class World {
  private readonly root = new THREE.Group();
  private readonly towers = new Map<number, TowerView>();
  private readonly enemies = new Map<number, EnemyView>();
  private dying: Dying[] = [];
  private readonly marker = marker();
  private readonly range = rangeRing(0x9fe3ff, 0xcdf2ff);
  private readonly targets: Record<AimedPower, THREE.Object3D> = { freeze: rangeRing(0x5cc4ff, 0xc8f0ff), blast: rangeRing(0xff8a3c, 0xffd9a8) };
  /** The tower about to be placed, shown where it would go. */
  private ghost: { kind: TowerKind; rig: TowerRig } | null = null;
  private readonly refused = refusal();
  /** Kept per map, so going back to one costs nothing. */
  private readonly allWays = new Map<MapId, Ways>();
  private ways!: Ways;
  private game: Game | null = null;
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.root, this.marker, this.refused, this.range, this.targets.freeze, this.targets.blast);
  }

  /** `timeSeconds` is game time, so that everything stands still while paused. */
  sync(game: Game, sel: Selection, timeSeconds: number): void {
    if (game !== this.game) {
      this.clear();
      this.enter(game.track);
    }
    this.game = game;
    const dt = Math.max(0, timeSeconds - this.time);
    this.time = timeSeconds;
    this.syncEnemies(game, timeSeconds, dt);
    this.syncTowers(game, timeSeconds, dt);
    this.syncSelection(game, sel);
    this.syncArrows(game);
    for (const fluid of Object.values(this.ways.fluids)) fluid.update(timeSeconds, dt);
  }

  private enter(track: Track): void {
    let ways = this.allWays.get(track.id);
    if (!ways) {
      this.allWays.set(track.id, (ways = waysOf(track)));
      this.scene.add(ways.group);
    }
    this.ways = ways;
    for (const each of this.allWays.values()) each.group.visible = each === ways;
  }

  private clear(): void {
    this.root.clear();
    for (const { rig } of this.towers.values()) rig.dispose();
    this.towers.clear();
    this.enemies.clear();
    this.dying = [];
  }

  private syncTowers(game: Game, time: number, dt: number): void {
    const alive = new Set(game.towers.map(t => t.id));
    for (const [id, view] of this.towers) {
      if (alive.has(id)) continue;
      this.root.remove(view.rig.model);
      view.rig.dispose();
      this.towers.delete(id);
    }
    // In the order towers pick targets: closest to the cake first.
    const places = game.enemies
      .map(e => ({ left: game.tilesLeft(e), at: game.placeOf(e) }))
      .sort((a, b) => a.left - b.left);
    for (const tower of game.towers) {
      const reach = game.statsOf(tower.kind, tower.level, tower.x, tower.y).range * LOOK_AHEAD;
      const next = places.find(({ at }) => Math.hypot(at.x - tower.x, at.y - tower.y) <= reach);
      this.poseTower(game, this.towerView(tower), tower, tower.kind === 'mill' || tower.kind === 'coffee' ? null : next?.at ?? null, time, dt);
    }
  }

  private towerView(tower: Tower): TowerView {
    const old = this.towers.get(tower.id);
    if (old && old.level === tower.level) return old;
    const rig = towerRig(tower.kind, tower.level);
    const sugar = sugarRing();
    const coffee = coffeeRing();
    const web = webOver();
    rig.model.add(sugar, coffee, web);
    const view: TowerView = { rig, sugar, coffee, web, level: tower.level, yaw: old?.yaw ?? 0, age: 0 };
    if (old) {
      this.root.remove(old.rig.model);
      old.rig.dispose();
    }
    this.root.add(view.rig.model);
    this.towers.set(tower.id, view);
    return view;
  }

  private poseTower(game: Game, view: TowerView, tower: Tower, next: Point | null, time: number, dt: number): void {
    const { rig } = view;
    const { cooldown } = game.statsOf(tower.kind, tower.level, tower.x, tower.y);
    const webbed = tower.webbedLeft > 0;
    const sinceShot = tower.aim ? Math.max(0, cooldown - tower.cooldown) : Infinity;
    // A shot leaves along the head, so right after one it has to point where it went.
    const target = sinceShot < 0.05 && tower.kind !== 'mill' ? tower.aim : webbed ? null : next;
    if (target) {
      const wanted = Math.atan2(target.x - tower.x, target.y - tower.y);
      const turn = Math.atan2(Math.sin(wanted - view.yaw), Math.cos(wanted - view.yaw));
      view.yaw += target === tower.aim ? turn : turn * (1 - Math.exp(-TURN_SPEED * dt));
    }
    rig.head.rotation.y = view.yaw;
    rig.pose({ time: time + tower.id * 0.7, dt, sinceShot, loaded: cooldown > 0 ? Math.min(1, 1 - tower.cooldown / cooldown) : 1 });

    view.web.visible = webbed;
    // Tears away over the last moment.
    view.web.scale.set(1.15, 1.5, 1.15).multiplyScalar(Math.min(1, tower.webbedLeft * 4) + 0.001);

    view.coffee.visible = tower.kind !== 'coffee' && game.boostAt(tower.x, tower.y) > 1;
    const { rushLeft } = game;
    const pulse = Math.sin(time * 14 + tower.id);
    view.sugar.visible = rushLeft > 0;
    // Shrinks away over the last half second.
    view.sugar.scale.setScalar(Math.min(1, rushLeft * 2) * (1 + pulse * 0.05) + 0.001);
    const jitter = rushLeft > 0 ? pulse * 0.035 : 0;

    // Lands with a bounce when built or upgraded.
    view.age += dt;
    const settle = Math.min(1, view.age / SETTLE_SECONDS);
    const bounce = Math.cos(settle * 11) * (1 - settle) ** 2 * 0.28;
    rig.model.position.set(tower.x, 0, tower.y);
    rig.model.scale.set(1 + bounce - jitter, 1 - bounce + jitter, 1 + bounce - jitter);
  }

  private syncEnemies(game: Game, time: number, dt: number): void {
    const alive = new Set(game.enemies.map(e => e.id));
    for (const [id, view] of this.enemies) {
      if (alive.has(id)) continue;
      this.root.remove(view.bar.group);
      // Bugs that reach the cake just vanish into it; the others get knocked over.
      if (view.enemy.hp > 0) this.root.remove(view.model);
      else this.dying.push({ model: view.model, age: 0, roll: id % 2 ? 1 : -1 });
      this.enemies.delete(id);
    }
    for (const enemy of game.enemies) this.poseEnemy(game.track, this.enemyView(enemy), enemy, time, dt);
    this.dying = this.dying.filter(d => {
      d.age += dt;
      const t = d.age / DEATH_SECONDS;
      if (t >= 1) {
        this.root.remove(d.model);
        return false;
      }
      d.model.position.y = 0.05 + Math.sin(t * Math.PI) * 0.55;
      d.model.rotation.z = d.roll * t * 3.4;
      d.model.scale.setScalar(1 - t ** 3);
      return true;
    });
  }

  private enemyView(enemy: Enemy): EnemyView {
    const old = this.enemies.get(enemy.id);
    if (old) return old;
    const model = enemyModel(enemy.kind);
    const parts = [...model.children] as THREE.Mesh[];
    const cube = iceCube(enemy.kind);
    model.add(cube);
    const view: EnemyView = {
      model,
      parts,
      cube,
      enemy,
      hp: enemy.hp,
      flash: 0,
      bar: new HealthBar(BOSSES.has(enemy.kind) ? 1.6 : enemy.kind === 'swarm' ? 0.45 : 0.75),
    };
    this.root.add(model, view.bar.group);
    this.enemies.set(enemy.id, view);
    // A bug that just appeared came out of the goo at the start of its trail.
    this.ways.fluids[enemy.route].splash();
    return view;
  }

  private poseEnemy(track: Track, view: EnemyView, enemy: Enemy, time: number, dt: number): void {
    const { model, parts, cube, bar } = view;
    const frozen = enemy.frozenLeft > 0;
    const at = track.positionAt(enemy.distance, enemy.route);
    const behind = track.positionAt(enemy.distance - 0.2, enemy.route);
    const ahead = track.positionAt(enemy.distance + 0.2, enemy.route);
    model.position.set(at.x, 0.05, at.y);
    model.rotation.y = Math.atan2(ahead.x - behind.x, ahead.y - behind.y);

    const [, limbsA, limbsB] = parts;
    let height = 0.05;
    if (FLIES.has(enemy.kind)) {
      const flap = frozen ? 0.3 : Math.sin(time * FLAP[enemy.kind]! + enemy.id) * 0.7;
      limbsA.rotation.z = -flap;
      limbsB.rotation.z = flap;
      if (!frozen) height += Math.sin(time * 5 + enemy.id * 1.7) * 0.1;
    } else {
      const phase = enemy.distance * STRIDE[enemy.kind] + enemy.id;
      const swing = Math.sin(phase);
      if (enemy.kind === 'boss' || enemy.kind === 'raccoon') {
        limbsA.position.z = swing * 0.16;
        limbsB.position.z = -swing * 0.16;
      } else {
        limbsA.rotation.y = swing * 0.22;
        limbsB.rotation.y = -swing * 0.22;
      }
      height += Math.abs(Math.cos(phase)) * 0.03;
    }

    // Climbs out of the goo instead of popping into being: it starts small and
    // below the counter top, and is at full size by the time it leaves the pool.
    const out = Math.min(1, enemy.distance / EMERGE);
    const rise = out * out * (3 - 2 * out);
    model.position.y = height - (1 - rise) * EMERGE_DEPTH;
    model.scale.setScalar(0.35 + 0.65 * rise);

    // Shakes itself free just before it thaws.
    model.rotation.z = frozen && enemy.frozenLeft < 0.5 ? Math.sin(time * 60) * 0.05 : 0;
    cube.visible = frozen;
    if (enemy.hp < view.hp) view.flash = FLASH_SECONDS;
    view.hp = enemy.hp;
    const wanted = view.flash > 0 || enemy.burnLeft > 0 ? hitMaterial : frozen || enemy.slowFactor < 1 ? icyMaterial : material;
    view.flash = Math.max(0, view.flash - dt);
    if (parts[0].material !== wanted) for (const p of parts) p.material = wanted;
    bar.set(enemy.hp / enemy.maxHp);
    if (rise < 1) bar.group.visible = false;
    bar.group.position.set(at.x, BAR_HEIGHT[enemy.kind], at.y);
  }

  /** Lights up the entrances the new wave comes through. */
  private syncArrows(game: Game): void {
    const lit = game.phase === 'wave' && game.waveTime < ENTRANCE_SECONDS;
    for (const route of ROUTE_NAMES) {
      const group = this.ways.arrows[route];
      group.visible = lit && game.entrances.includes(route);
      if (!group.visible) continue;
      group.children.forEach((arrow, i) => {
        const pulse = 0.5 + 0.5 * Math.sin(game.waveTime * 9 - i * 1.1);
        ((arrow as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.75 * pulse;
      });
    }
  }

  /** Shows the chosen tower on the tile under the pointer, or that it can not go there; returns that tile if it can. */
  private syncGhost(game: Game, { build, aim }: Selection): Point | null {
    const at = build && aim ? { x: Math.round(aim.x), y: Math.round(aim.y) } : null;
    const inside = at !== null && at.x >= 0 && at.x < COLS && at.y >= 0 && at.y < ROWS;
    const free = inside && !game.towerAt(at.x, at.y);
    const fits = free && game.track.canBuild(build!, at.x, at.y);
    this.refused.visible = free && !fits;
    if (this.refused.visible) this.refused.position.set(at!.x, 0.1, at!.y);
    if (this.ghost && this.ghost.kind !== build) {
      this.scene.remove(this.ghost.rig.model);
      this.ghost.rig.dispose();
      this.ghost = null;
    }
    if (build && !this.ghost) {
      this.ghost = { kind: build, rig: towerRig(build, 0) };
      this.scene.add(this.ghost.rig.model);
    }
    if (!this.ghost) return null;
    this.ghost.rig.model.visible = fits;
    if (!fits) return null;
    // Held a little above the tile until it is placed.
    this.ghost.rig.model.position.set(at!.x, 0.14, at!.y);
    return at;
  }

  private syncSelection(game: Game, sel: Selection): void {
    const { preview, power, aim, build } = sel;
    const spot = this.syncGhost(game, sel);
    const tile = spot ?? sel.tile;
    const wanted = spot ? build : preview;
    for (const kind of ['freeze', 'blast'] as const) {
      const target = this.targets[kind];
      target.visible = kind === power && aim !== null;
      if (!target.visible) continue;
      target.position.set(aim!.x, 0.13, aim!.y);
      target.scale.setScalar(game.powerRadius(kind));
    }
    this.marker.visible = tile !== null;
    this.range.visible = false;
    if (!tile) return;
    this.marker.position.set(tile.x, 0.08, tile.y);
    const tower = game.towerAt(tile.x, tile.y);
    const stats = tower
      ? game.statsOf(tower.kind, tower.level, tile.x, tile.y)
      : wanted && game.track.canBuild(wanted, tile.x, tile.y)
        ? game.statsOf(wanted, 0, tile.x, tile.y)
        : null;
    if (!stats) return;
    this.range.visible = true;
    this.range.position.set(tile.x, 0.11, tile.y);
    this.range.scale.setScalar(stats.range);
  }
}

function flat(geometry: THREE.BufferGeometry, color: number, opacity: number): THREE.Mesh {
  geometry.rotateX(-Math.PI / 2);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
}

function marker(): THREE.Object3D {
  const group = new THREE.Group();
  group.add(flat(new THREE.PlaneGeometry(0.96, 0.96), 0xfff0c2, 0.25));
  const frame = flat(new THREE.RingGeometry(0.6, 0.68, 4, 1, Math.PI / 4), 0xfff0c2, 0.95);
  frame.position.y = 0.01;
  group.add(frame);
  group.visible = false;
  return group;
}

/** A red cross over a tile. */
function refusal(): THREE.Object3D {
  const group = new THREE.Group();
  group.add(flat(new THREE.PlaneGeometry(0.94, 0.94), 0xff2a2a, 0.34));
  for (const turn of [1, -1]) {
    const bar = flat(new THREE.PlaneGeometry(0.8, 0.12), 0xfff0f0, 0.95);
    bar.rotation.y = (turn * Math.PI) / 4;
    bar.position.y = 0.01;
    group.add(bar);
  }
  group.visible = false;
  return group;
}

/** Three arrowheads pointing along the start of a trail. */
function entranceArrows(track: Track, route: Route): THREE.Object3D {
  const group = new THREE.Group();
  const shape = new THREE.Shape([
    new THREE.Vector2(-0.25, 0.38), new THREE.Vector2(0.02, 0.38), new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.02, -0.38), new THREE.Vector2(-0.25, -0.38), new THREE.Vector2(0.05, 0),
  ]);
  // Past the pool of goo the bugs crawl out of.
  for (const distance of [1.5, 2.2, 2.9]) {
    const arrow = flat(new THREE.ShapeGeometry(shape), 0xfff3a0, 1);
    const at = track.positionAt(distance, route);
    const next = track.positionAt(distance + 0.1, route);
    arrow.position.set(at.x, 0.13, at.y);
    // The shape points along +x.
    arrow.rotation.y = -Math.atan2(next.y - at.y, next.x - at.x);
    group.add(arrow);
  }
  group.visible = false;
  return group;
}

/** A pink band around a tower's foot. */
function sugarRing(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    cached('sugar ring', () => new THREE.TorusGeometry(0.53, 0.026, 8, 44).rotateX(Math.PI / 2).translate(0, 0.09, 0)),
    cached('sugar look', () => new THREE.MeshBasicMaterial({ color: hdr(0xff4fa8, 2.4) })),
  );
  mesh.name = 'sugar';
  mesh.visible = false;
  return mesh;
}

/** Just inside the pink one, so both can show. */
function coffeeRing(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    cached('coffee ring', () => new THREE.TorusGeometry(0.5, 0.018, 8, 44).rotateX(Math.PI / 2).translate(0, 0.03, 0)),
    cached('coffee look', () => new THREE.MeshBasicMaterial({ color: hdr(0xff9a4a, 1.5) })),
  );
  mesh.name = 'coffee';
  mesh.visible = false;
  return mesh;
}

/** A dome of spider silk, as big as a tower. */
function webOver(): THREE.Mesh {
  const silk = { color: 0xf2f4ff, rough: 0.5, glow: 0.35 };
  const mesh = solid('web', cached('web', () => {
    const point = (turn: number, up: number) =>
      new THREE.Vector3(Math.cos(turn) * Math.cos(up) * 0.56, 0.05 + Math.sin(up) * 1.12, Math.sin(turn) * Math.cos(up) * 0.56);
    const strand = (points: THREE.Vector3[], closed: boolean): Part => ({
      geometry: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), 28, 0.011, 4, closed), ...silk,
    });
    const spokes = Array.from({ length: 5 }, (_, i) => {
      const turn = (i / 5) * Math.PI;
      return strand(Array.from({ length: 9 }, (_, k) => point(turn, (k / 8) * Math.PI)), false);
    });
    const rings = [0.25, 0.6, 0.95, 1.25].map(up => strand(Array.from({ length: 10 }, (_, k) => point((k / 10) * Math.PI * 2, up)), true));
    return bake([...spokes, ...rings]);
  }));
  mesh.castShadow = false;
  mesh.visible = false;
  return mesh;
}

/** Radius 1; scaled to the range. */
function rangeRing(fill: number, edge: number): THREE.Object3D {
  const group = new THREE.Group();
  group.add(flat(new THREE.CircleGeometry(1, 64), fill, 0.14), flat(new THREE.RingGeometry(0.97, 1, 96), edge, 0.9));
  group.visible = false;
  return group;
}
