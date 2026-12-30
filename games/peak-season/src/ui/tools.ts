import { ArrowHelper, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { LIFTS, type LiftType } from '../data/lifts';
import { type BuiltUse, SLOPE_WIDTH, USES, WIDTHS } from '../data/slopes';
import { STREET } from '../data/street';
import { TRAIL_GRADES, type TrailColor } from '../data/trail';
import type { VillageArea } from '../sim/area';
import type { Work } from '../sim/land';
import { joinAt } from '../sim/lanes';
import type { Resort } from '../sim/resort';
import { distance, type Point } from '../sim/terrain';
import { type Way, waysUp } from '../sim/ways';
import { LiftModel } from '../view/lifts';
import { borderOnGround, ringOnGround, slopePreview, streetPreview } from '../view/slopes';
import { trailPreview } from '../view/trails';
import { houseModel } from '../view/village';
import { wayArrow } from '../view/ways';
import { dispose, FORBIDDEN, SCALE, toy } from '../view/world';
import { euros } from './dom';
import { closesLoop, fitLift, snap, stationAt } from './snap';
import { describeWork, percent, roomOn, spotName } from './words';

export type Tool = LiftType | 'slope' | 'street' | BuildingType;

export interface Hint {
  text: string;
  bad: boolean;
  /** What makes the place good or bad, line by line. */
  notes?: { text: string; good: boolean }[];
}

export const isBuilding = (tool: Tool | null): tool is BuildingType => tool !== null && tool in BUILDINGS;

const meters = (m: number): string => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
/** What the price includes because of the land. */
const also = (work: Work | null): string => (describeWork(work) ? ` (${describeWork(work)})` : '');
/** Neighbors whose change is told one by one. */
const TOLD = 3;
const GOOD = 0x35a853;
const POOR = 0xf07a1f;
const tooShort = (problem: string | null) => problem?.startsWith('Too short') ?? false;

/** The building tools: what the next click does, and the preview of it. */
export class Tools {
  active: Tool | null = null;
  readonly preview = new Group();
  /** Arrows to good places for a lift, while one is being built. */
  readonly arrows = new Group();
  ways: readonly Way[] = [];
  private waysFor = '';
  hint: Hint | null = null;
  /** Meters across the next slope. */
  width = SLOPE_WIDTH;
  /** What kind of slope the next one is. */
  use: BuiltUse | 'trail' = 'ski';
  private points: Point[] = [];
  private hover: Point | null = null;
  private stale = true;
  /** The border of the village as it was last drawn. */
  private edge: { area: VillageArea; mesh: Mesh } | null = null;

  constructor(
    private readonly resort: Resort,
    private readonly built: (id: number) => void,
  ) {}

  choose(tool: Tool | null): void {
    this.active = this.active === tool ? null : tool;
    this.points = [];
    this.stale = true;
  }

  get drawing(): boolean {
    return this.points.length > 0;
  }

  get canFinish(): boolean {
    if (this.active === 'street') return this.points.length > 1 && this.resort.planStreet(this.points).problem === null;
    if (this.active === 'slope' && this.use === 'trail') return this.points.length > 2 && this.resort.planTrail(this.points).problem === null;
    return this.active === 'slope' && this.points.length > 1 && this.use !== 'trail' && this.resort.planSlope(this.points, this.width, this.use).problem === null;
  }

  widen(by: number): void {
    this.width = Math.min(WIDTHS.max, Math.max(WIDTHS.min, this.width + by));
    this.stale = true;
  }

  /** Chooses between slope, snow park, sledge run and cross-country trail. */
  make(use: BuiltUse | 'trail'): void {
    // A slope starts at the top and a trail in the village, so one can't go on as the other.
    if ((use === 'trail') !== (this.use === 'trail')) this.points = [];
    this.use = use;
    this.stale = true;
  }

  move(p: Point | null): void {
    this.hover = p;
    this.stale = true;
  }

  undo(): void {
    this.points.pop();
    this.stale = true;
  }

  click(p: Point): void {
    const { active, resort } = this;
    if (!active) return;
    this.hover = p;
    this.stale = true;
    if (isBuilding(active)) {
      if (!resort.addBuilding(active, p).problem) this.finished(resort.buildings);
      return;
    }
    if (active === 'street') return this.addToStreet(p);
    if (active !== 'slope') {
      // Keeps the click itself: the best place beside another station depends on where the lift goes.
      if (this.points.length === 0) {
        this.points = [p];
        return;
      }
      const { a, b } = fitLift(resort, active, this.points[0], p);
      if (!resort.addLift(active, a.at, b.at).problem) this.finished(resort.lifts);
      return;
    }
    const { use } = this;
    if (use === 'trail') return this.addToTrail(p);
    const { at, to } = snap(resort, p);
    if (this.points.length === 0) {
      this.points = [at];
      return;
    }
    if (distance(at, this.points[this.points.length - 1]) < 15) return;
    const next = [...this.points, at];
    const { problem, length } = resort.planSlope(next, this.width, use);
    // A short start is fine, there is more to come. Anything else has to be drawn differently.
    if (problem && !tooShort(problem)) return;
    this.points = next;
    if (to && !problem && length > 250) this.finish();
  }

  private addToStreet(p: Point): void {
    const { points, resort } = this;
    if (points.length === 0) {
      const at = joinAt(p, resort);
      if (at && resort.area.has(at)) this.points = [at];
      return;
    }
    // A second click on the end finishes it.
    if (distance(p, points[points.length - 1]) < STREET.half * 2) return this.finish();
    // It can have bent around something.
    const { problem, points: next } = resort.planStreet([...points, p]);
    if (!problem || tooShort(problem)) this.points = next;
  }

  /** The way back to the start changes with every click, so a problem there can wait until the end. */
  private addToTrail(p: Point): void {
    const { points, resort } = this;
    if (points.length === 0 ? !resort.area.has(p) : !resort.terrain.inside(p)) return;
    if (closesLoop(points, p)) return this.finish();
    if (points.length === 0 || distance(p, points[points.length - 1]) >= 15) this.points = [...points, p];
  }

  finish(): void {
    if (!this.canFinish) return;
    if (this.active === 'street') {
      this.resort.addStreet(this.points);
      this.finished(this.resort.streets);
      return;
    }
    if (this.use === 'trail') {
      this.resort.addTrail(this.points);
      this.finished(this.resort.trails);
      return;
    }
    this.resort.addSlope(this.points, this.width, this.use);
    this.finished(this.resort.slopes);
  }

  private finished(list: readonly { id: number }[]): void {
    this.active = null;
    this.points = [];
    this.stale = true;
    this.built(list[list.length - 1].id);
  }

  /** Redraws the preview if something changed since the last frame. */
  update(): void {
    this.point();
    if (!this.stale) return;
    this.stale = false;
    for (const child of [...this.preview.children]) dispose(child, this.edge?.mesh.geometry);
    this.hint = null;
    if (!this.active) return;
    if (isBuilding(this.active)) this.showBuilding(this.active);
    else if (this.active === 'street') this.showStreet();
    else if (this.active === 'slope' && this.use === 'trail') this.showTrail();
    else this.showLine(this.active, this.use as BuiltUse);
  }

  /** The arrows only change with the tool and with what stands on the mountain. */
  private point(): void {
    const { active, resort } = this;
    const lift = active && active in LIFTS ? (active as LiftType) : null;
    const key = lift ? `${lift}|${resort.version}` : '';
    if (key === this.waysFor) return;
    this.waysFor = key;
    for (const child of [...this.arrows.children]) dispose(child);
    this.ways = lift ? waysUp(resort, lift) : [];
    for (const way of this.ways) this.arrows.add(...wayArrow(resort.terrain, way));
  }

  private border(): Mesh {
    const { area, terrain } = this.resort;
    if (this.edge?.area !== area) {
      this.edge?.mesh.geometry.dispose();
      this.edge = { area, mesh: borderOnGround(terrain, area.outline(), 0xff9f1c) };
    }
    return this.edge.mesh;
  }

  private showBuilding(type: BuildingType): void {
    const { resort, hover } = this;
    const { terrain } = resort;
    const { where, radius, name } = BUILDINGS[type];
    if (where === 'village') this.preview.add(this.border());
    if (!hover) return;
    // Near a street it moves into the row.
    const { problem, at, turn, work } = resort.planBuilding(type, hover);
    const model = new Mesh(houseModel(type, resort.nextStyle(type)).clone(), problem ? new MeshBasicMaterial({ color: FORBIDDEN, transparent: true, opacity: 0.6 }) : toy);
    model.position.set(at.x * SCALE, terrain.height(at.x, at.z) * SCALE, at.z * SCALE);
    model.rotation.y = turn;
    this.preview.add(model);
    if (problem) {
      this.preview.add(ringOnGround(terrain, at, radius, FORBIDDEN));
      this.hint = { text: problem, bad: true };
      return;
    }
    const { spot, nearby } = resort.spotAt(type, at);
    this.ring(at, radius, spot && spot.by < 0 ? POOR : GOOD, spot && spot.by !== 0 ? 5 : 1);
    const notes = spot ? [{ text: spot.by === 0 ? 'Ordinary spot' : `${spotName(spot.by)}: earns ${percent(spot.by)}`, good: spot.by >= 0 }, ...spot.reasons.map(r => ({ text: `${r.text} ${percent(r.by)}`, good: r.by > 0 }))] : [];
    let told = 0;
    const houses = resort.replaces(type, { at, turn });
    if (houses > 0) notes.push({ text: `Replaces ${houses === 1 ? 'a small house' : `${houses} small houses`}, homes for ${houses * STREET.staff} staff`, good: false });
    nearby.sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
    for (const { id, at: next, by } of nearby) {
      const other = resort.buildings.find(b => b.id === id)!;
      this.ring(next, BUILDINGS[other.type].radius, by < 0 ? POOR : GOOD, 5);
      if (told++ < TOLD) notes.push({ text: `The ${other.name.toLowerCase()} nearby then earns ${percent(by)}`, good: by > 0 });
    }
    const [more, less] = [1, -1].map(way => nearby.slice(TOLD).filter(n => n.by * way > 0).length);
    if (more > 0) notes.push({ text: `${more} more ${more === 1 ? 'place earns' : 'places earn'} more`, good: true });
    if (less > 0) notes.push({ text: `${less} more ${less === 1 ? 'place earns' : 'places earn'} less`, good: false });
    this.hint = { text: `${name}, ${euros(resort.buildingCost(type, work))}${also(work)}. Click to build.`, bad: false, notes };
  }

  /** Lines are one pixel wide, so a strong ring is several of them. */
  private ring(at: Point, radius: number, color: number, lines: number): void {
    for (let i = 0; i < lines; i++) this.preview.add(ringOnGround(this.resort.terrain, at, radius + i * 0.8, color));
  }

  private showStreet(): void {
    const { resort, hover, points } = this;
    this.preview.add(this.border());
    for (const p of points) this.preview.add(this.dot(p, 0x1d2b4a));
    if (!hover) return;
    const join = joinAt(hover, resort);
    if (points.length === 0) {
      const good = join !== null && resort.area.has(join);
      this.preview.add(this.dot(join ?? hover, good ? 0xff9f1c : 0x1d2b4a));
      this.hint = good ? { text: 'Click to start a new street here.', bad: false } : { text: join ? 'Start inside the orange line.' : 'Start on a street, a road or the village square.', bad: true };
      return;
    }
    const onEnd = points.length > 1 && distance(hover, points[points.length - 1]) < STREET.half * 2;
    if (!onEnd) this.preview.add(this.dot(join ?? hover, join ? 0xff9f1c : 0x1d2b4a));
    const plan = resort.planStreet(onEnd ? points : [...points, hover]);
    const { path, problem, length, steepest, work, houses, blocker } = plan;
    const short = tooShort(problem);
    if (path.length > 1) this.preview.add(streetPreview(resort.terrain, path, STREET.half, !problem || short));
    if (blocker && !short) this.ring(blocker.at, BUILDINGS[blocker.type].radius, POOR, 5);
    if (!problem) for (const h of houses) this.ring(h, Math.hypot(h.w, h.d) / 2 + 2, 0xff9f1c, 5);
    if (problem) {
      this.hint = { text: `${problem}.`, bad: !short };
      return;
    }
    const next = onEnd ? 'Click to build.' : `${join ? 'It joins the street here. ' : ''}Click, then click the end again to build, or go on.`;
    this.hint = { text: `${meters(length)}, climbs up to ${Math.round(steepest * 100)}%, ${euros(resort.streetCost(plan))}${also(work)}. ${houses.length ? `Buys ${houses.length === 1 ? 'a house' : `${houses.length} houses`} in the way. ` : ''}${next}`, bad: false };
  }

  private showTrail(): void {
    const { resort, hover, points } = this;
    this.preview.add(this.border());
    for (const p of points) this.preview.add(this.dot(p, 0x1d2b4a));
    const closing = hover !== null && closesLoop(points, hover);
    if (hover) this.preview.add(this.dot(closing ? points[0] : hover, closing ? 0xff9f1c : 0x1d2b4a));
    if (!hover) return;
    if (points.length === 0) {
      this.hint = resort.area.has(hover) ? { text: 'Click where the trail starts, inside the village.', bad: false } : { text: 'Start it inside the orange line around the village.', bad: true };
      return;
    }
    const plan = resort.planTrail(closing ? points : [...points, hover]);
    const { path, colors, color, length, climb, work, problem } = plan;
    const last = closing ? points[points.length - 1] : hover;
    // Where the way back to the start begins.
    const back = path.reduce((best, p) => (p.at > length * 0.3 && distance(p, last) < distance(best, last) ? p : best), path[path.length - 1] ?? { ...last, at: 0 }).at;
    if (path.length > 1) this.preview.add(trailPreview(resort.terrain, path, i => colors[i], points.length > 1 || closing ? back : 0));
    const open = problem?.startsWith('A loop needs') || tooShort(problem);
    if (problem && !open) {
      const later = problem.startsWith('Too steep') && path.every((p, i) => p.at > back || colors[i] !== null);
      this.hint = { text: later ? 'The way back to the start is too steep. Go on around.' : `${problem}.`, bad: true };
      return;
    }
    const facts = `${TRAIL_GRADES[color as TrailColor].name}, ${meters(length)}, climbs ${Math.round(climb)} m, ${euros(resort.trailCost(plan))}${also(work)}.`;
    this.hint = { text: `${facts}${open ? ` ${problem}.` : closing ? ' Click to finish.' : points.length > 2 ? ' Click the start to finish.' : ''}`, bad: false };
  }

  private showLine(tool: LiftType | 'slope', use: BuiltUse): void {
    const { resort } = this;
    const { terrain } = resort;
    this.preview.add(this.border());
    const [start] = this.points;
    const fit = tool !== 'slope' && start && this.hover ? fitLift(resort, tool, start, this.hover) : null;
    const spot = fit ? fit.b : this.hover ? (tool === 'slope' ? snap : stationAt)(resort, this.hover) : null;
    if (spot) this.preview.add(this.dot(spot.at, spot.to ? 0xff9f1c : 0x1d2b4a));
    const shown = fit ? [fit.a.at] : tool === 'slope' ? this.points : this.points.map(p => stationAt(resort, p).at);
    for (const p of shown) this.preview.add(this.dot(p, 0x1d2b4a));
    if (!spot) return;
    const height = terrain.height(spot.at.x, spot.at.z);
    if (tool === 'slope' || !start) this.preview.add(this.fall(spot.at, tool === 'slope' ? 1 : -1));
    const last = shown[shown.length - 1];
    const change = last ? Math.round(height - terrain.height(last.x, last.z)) : 0;
    const above = Math.round(height - terrain.height(resort.village.x, resort.village.z));
    const here = ` Here ${Math.round(height).toLocaleString('en')} m${!last && Math.abs(above) > 4 ? `, ${Math.abs(above)} m ${above > 0 ? 'above' : 'below'} the village` : ''}${change ? `, ${Math.abs(change)} m ${change > 0 ? 'higher' : 'lower'} than the last point` : ''}.`;
    const inside = !spot.to && resort.area.has(spot.at);
    const joins = spot.to ? ` Joins ${spot.to}.` : inside ? ' Inside the village.' : '';

    if (this.points.length === 0) {
      const first = tool === 'slope' ? `Click where the ${USES[use].name.toLowerCase()} starts, at the top.` : this.ways.length ? 'Click where the lift starts. The arrows show good ways up.' : 'Click one end of the lift.';
      this.hint = { text: first + joins + here, bad: false };
      return;
    }
    if (tool === 'slope') {
      const plan = resort.planSlope([...this.points, spot.at], this.width, use);
      const bad = plan.problem !== null && !tooShort(plan.problem);
      if (plan.path.length > 1) this.preview.add(slopePreview(terrain, plan.path, i => (bad && plan.drop <= 0 ? null : plan.colors[i]), plan.width));
      const finish = spot.to ? ` Click to finish at ${spot.to}.` : inside && !plan.problem ? ' Inside the village: click, then Finish slope.' : '';
      this.hint = bad
        ? { text: plan.problem! + '.' + here, bad: true }
        : { text: `${use === 'ski' ? '' : `${USES[use].name}, `}${plan.color}, ${meters(plan.length)}, drops ${meters(plan.drop)}, ${plan.width < this.width && use !== 'sledge' ? `only ${plan.width} m wide because of what stands there, ` : ''}room for ${roomOn({ ...plan, use })} people, ${euros(resort.slopeCost(plan, use))}${also(plan.work)}.${here}${finish}`, bad: false };
      return;
    }
    if (!fit) return;
    const { plan } = fit;
    if (plan.length > 60) {
      const { group } = new LiftModel(terrain, plan);
      if (plan.problem) {
        group.traverse(child => {
          if (child instanceof Mesh) child.material = new MeshBasicMaterial({ color: FORBIDDEN });
        });
      }
      this.preview.add(group);
    }
    this.hint = plan.problem
      ? { text: plan.problem, bad: true }
      : { text: `${meters(plan.length)}, climbs ${meters(plan.rise)}, ${LIFTS[tool].capacity} people an hour, ${euros(resort.liftCost(plan))}${also(plan.work)}.${joins}`, bad: false };
  }

  /** An arrow on the ground pointing the way a ball would roll, or with `way` -1 straight up the mountain. */
  private fall({ x, z }: Point, down: 1 | -1): ArrowHelper {
    const { terrain } = this.resort;
    const d = 25;
    const [fallX, fallZ] = [terrain.height(x - d, z) - terrain.height(x + d, z), terrain.height(x, z - d) - terrain.height(x, z + d)];
    const flat = Math.hypot(fallX, fallZ) || 1;
    const grade = flat / (2 * d);
    const way = new Vector3(fallX / flat, -grade, fallZ / flat).normalize().multiplyScalar(down);
    const arrow = new ArrowHelper(way, new Vector3(x * SCALE, (terrain.height(x, z) + 7) * SCALE, z * SCALE), 0.5 + Math.min(0.9, grade * 2), 0x1d2b4a, 0.28, 0.2);
    return arrow;
  }

  private dot(p: Point, hex: number): Mesh {
    const mesh = new Mesh(new SphereGeometry(0.09, 12, 8), new MeshBasicMaterial({ color: hex, depthTest: false }));
    mesh.renderOrder = 5;
    mesh.position.set(p.x * SCALE, (this.resort.terrain.height(p.x, p.z) + 5) * SCALE, p.z * SCALE);
    return mesh;
  }
}
