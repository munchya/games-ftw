import * as THREE from 'three';
import { TOWERS } from '../data/towers';
import type { Enemy, Game, Tower } from '../sim/game';
import { canBuild, pathLength, positionAt, ROUTE_NAMES } from '../sim/path';
import { statsAt } from '../sim/stats';
import type { EnemyKind, Point, Route, TowerKind } from '../sim/types';
import { FluidSource } from './fluid';
import { BAR_HEIGHT, enemyModel, icyMaterial, material, towerModel } from './models';

export interface Selection {
  tile: Point | null;
  /** Tower kind being considered for the selected tile. */
  preview: TowerKind | null;
}

const RECOIL_SECONDS = 0.16;
/** How long an entrance stays lit once its wave starts. */
const ENTRANCE_SECONDS = 5;
/** Tiles a bug walks while it climbs out of the goo at the start of its trail. */
const EMERGE = 0.85;
/** How far below the counter a bug starts, so it rises out of the goo. */
const EMERGE_DEPTH = 0.45;
/** Limb swings per tile walked, small bugs scurry. */
const STRIDE: Record<EnemyKind, number> = { normal: 16, fast: 18, armored: 13, swarm: 0, boss: 7 };

interface TowerView {
  model: THREE.Group;
  head: THREE.Object3D;
  kind: TowerKind;
  level: number;
}

interface EnemyView {
  model: THREE.Group;
  parts: THREE.Mesh[];
  bar: HealthBar;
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

/** Keeps the 3D models in step with the game. */
export class World {
  private readonly root = new THREE.Group();
  private readonly towers = new Map<number, TowerView>();
  private readonly enemies = new Map<number, EnemyView>();
  private readonly marker = marker();
  private readonly range = rangeRing();
  private readonly arrows: Record<Route, THREE.Object3D> = { top: entranceArrows('top'), bottom: entranceArrows('bottom') };
  /** The goo pools the bugs crawl out of, at the left end of each trail. */
  private readonly fluids: Record<Route, FluidSource> = {
    top: new FluidSource(positionAt(0, 'top')),
    bottom: new FluidSource(positionAt(0, 'bottom')),
  };
  private game: Game | null = null;
  private time = 0;

  constructor(scene: THREE.Scene) {
    scene.add(
      this.root, this.marker, this.range, this.arrows.top, this.arrows.bottom,
      this.fluids.top.group, this.fluids.bottom.group,
    );
  }

  /** `timeSeconds` is game time, so that everything stands still while paused. */
  sync(game: Game, sel: Selection, timeSeconds: number): void {
    if (game !== this.game) this.clear();
    this.game = game;
    const dt = Math.max(0, timeSeconds - this.time);
    this.time = timeSeconds;
    this.syncTowers(game);
    this.syncEnemies(game, timeSeconds);
    this.syncSelection(game, sel);
    this.syncArrows(game);
    for (const fluid of Object.values(this.fluids)) fluid.update(timeSeconds, dt);
  }

  private clear(): void {
    this.root.clear();
    this.towers.clear();
    this.enemies.clear();
  }

  private syncTowers(game: Game): void {
    const alive = new Set(game.towers.map(t => t.id));
    for (const [id, view] of this.towers) {
      if (alive.has(id)) continue;
      this.root.remove(view.model);
      this.towers.delete(id);
    }
    for (const tower of game.towers) this.poseTower(this.towerView(tower), tower);
  }

  private towerView(tower: Tower): TowerView {
    const old = this.towers.get(tower.id);
    if (old && old.level === tower.level) return old;
    const model = towerModel(tower.kind, tower.level);
    const view = { model, head: model.getObjectByName('head')!, kind: tower.kind, level: tower.level };
    if (old) {
      view.head.rotation.y = old.head.rotation.y;
      this.root.remove(old.model);
    }
    this.root.add(model);
    this.towers.set(tower.id, view);
    return view;
  }

  private poseTower(view: TowerView, tower: Tower): void {
    view.model.position.set(tower.x, 0, tower.y);
    if (tower.aim) view.head.rotation.y = Math.atan2(tower.aim.x - tower.x, tower.aim.y - tower.y);
    const sinceShot = TOWERS[tower.kind][tower.level].cooldown - tower.cooldown;
    const kick = tower.aim && !this.game?.over ? THREE.MathUtils.clamp(1 - sinceShot / RECOIL_SECONDS, 0, 1) : 0;
    view.head.scale.set(1 + kick * 0.12, 1 + kick * 0.12, 1 - kick * 0.22);
  }

  private syncEnemies(game: Game, time: number): void {
    const alive = new Set(game.enemies.map(e => e.id));
    for (const [id, view] of this.enemies) {
      if (alive.has(id)) continue;
      this.root.remove(view.model, view.bar.group);
      this.enemies.delete(id);
    }
    for (const enemy of game.enemies) this.poseEnemy(this.enemyView(enemy), enemy, time);
  }

  private enemyView(enemy: Enemy): EnemyView {
    const old = this.enemies.get(enemy.id);
    if (old) return old;
    const model = enemyModel(enemy.kind);
    const view = {
      model,
      parts: model.children as THREE.Mesh[],
      bar: new HealthBar(enemy.kind === 'boss' ? 1.6 : enemy.kind === 'swarm' ? 0.45 : 0.75),
    };
    this.root.add(model, view.bar.group);
    this.enemies.set(enemy.id, view);
    // A bug that just appeared came out of the goo at the start of its trail.
    this.fluids[enemy.route].splash();
    return view;
  }

  private poseEnemy({ model, parts, bar }: EnemyView, enemy: Enemy, time: number): void {
    const at = positionAt(enemy.distance, enemy.route);
    const behind = positionAt(enemy.distance - 0.2, enemy.route);
    const ahead = positionAt(Math.min(pathLength(enemy.route), enemy.distance + 0.2), enemy.route);
    model.position.set(at.x, 0.05, at.y);
    model.rotation.y = Math.atan2(ahead.x - behind.x, ahead.y - behind.y);

    const [, limbsA, limbsB] = parts;
    let height = 0.05;
    if (enemy.kind === 'swarm') {
      const flap = Math.sin(time * 55 + enemy.id) * 0.7;
      limbsA.rotation.z = -flap;
      limbsB.rotation.z = flap;
      height += Math.sin(time * 5 + enemy.id * 1.7) * 0.1;
    } else {
      const phase = enemy.distance * STRIDE[enemy.kind] + enemy.id;
      const swing = Math.sin(phase);
      if (enemy.kind === 'boss') {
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

    const wanted = enemy.slowFactor < 1 ? icyMaterial : material;
    if (parts[0].material !== wanted) for (const p of parts) p.material = wanted;
    bar.set(enemy.hp / enemy.maxHp);
    if (rise < 1) bar.group.visible = false;
    bar.group.position.set(at.x, BAR_HEIGHT[enemy.kind], at.y);
  }

  /** Lights up the entrances the new wave comes through. */
  private syncArrows(game: Game): void {
    const lit = game.phase === 'wave' && game.waveTime < ENTRANCE_SECONDS;
    for (const route of ROUTE_NAMES) {
      const group = this.arrows[route];
      group.visible = lit && game.entrances.includes(route);
      if (!group.visible) continue;
      group.children.forEach((arrow, i) => {
        const pulse = 0.5 + 0.5 * Math.sin(game.waveTime * 9 - i * 1.1);
        ((arrow as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.75 * pulse;
      });
    }
  }

  private syncSelection(game: Game, { tile, preview }: Selection): void {
    this.marker.visible = tile !== null;
    this.range.visible = false;
    if (!tile) return;
    this.marker.position.set(tile.x, 0.08, tile.y);
    const tower = game.towerAt(tile.x, tile.y);
    const stats = tower
      ? statsAt(tower.kind, tower.level, tile.x, tile.y)
      : preview && canBuild(preview, tile.x, tile.y)
        ? statsAt(preview, 0, tile.x, tile.y)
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

/** Three arrowheads pointing along the start of a trail. */
function entranceArrows(route: Route): THREE.Object3D {
  const group = new THREE.Group();
  const shape = new THREE.Shape([
    new THREE.Vector2(-0.25, 0.38), new THREE.Vector2(0.02, 0.38), new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.02, -0.38), new THREE.Vector2(-0.25, -0.38), new THREE.Vector2(0.05, 0),
  ]);
  // Past the pool of goo the bugs crawl out of.
  for (const distance of [1.5, 2.2, 2.9]) {
    const arrow = flat(new THREE.ShapeGeometry(shape), 0xfff3a0, 1);
    const at = positionAt(distance, route);
    arrow.position.set(at.x, 0.13, at.y);
    group.add(arrow);
  }
  group.visible = false;
  return group;
}

/** Radius 1; scaled to the range. */
function rangeRing(): THREE.Object3D {
  const group = new THREE.Group();
  group.add(flat(new THREE.CircleGeometry(1, 64), 0x9fe3ff, 0.12), flat(new THREE.RingGeometry(0.975, 1, 96), 0xcdf2ff, 0.9));
  group.visible = false;
  return group;
}
