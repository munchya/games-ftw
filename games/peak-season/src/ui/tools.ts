import { Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { LIFTS, type LiftType } from '../data/lifts';
import { VILLAGE_JOIN } from '../data/slopes';
import { planLift } from '../sim/lift';
import type { Resort } from '../sim/resort';
import { planSlope } from '../sim/slope';
import { distance, type Point } from '../sim/terrain';
import { LiftModel } from '../view/lifts';
import { ringOnGround, slopeMesh } from '../view/slopes';
import { dispose, FORBIDDEN, SCALE } from '../view/world';
import { snap } from './snap';

export type Tool = LiftType | 'slope';

export interface Hint {
  text: string;
  bad: boolean;
}

const meters = (m: number): string => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);

/** The lift and slope tools: what the next click does, and the preview of it. */
export class Tools {
  active: Tool | null = null;
  readonly preview = new Group();
  hint: Hint | null = null;
  private points: Point[] = [];
  private hover: Point | null = null;
  private stale = true;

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
    return this.active === 'slope' && this.points.length > 1 && planSlope(this.resort.terrain, this.points).problem === null;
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
    if (!this.active) return;
    this.hover = p;
    this.stale = true;
    const { resort } = this;
    const { at, to } = snap(resort, p);
    if (this.points.length === 0) {
      this.points = [at];
      return;
    }
    if (this.active !== 'slope') {
      const { problem } = resort.addLift(this.active, this.points[0], at);
      if (!problem) this.finished(resort.lifts[resort.lifts.length - 1].id);
      return;
    }
    if (distance(at, this.points[this.points.length - 1]) < 15) return;
    const next = [...this.points, at];
    const { problem, length } = planSlope(resort.terrain, next);
    // A short start is fine, there is more to come. Anything else has to be drawn differently.
    if (problem && !problem.startsWith('Too short')) return;
    this.points = next;
    if (to && !problem && length > 250) this.finish();
  }

  finish(): void {
    if (!this.canFinish) return;
    this.resort.addSlope(this.points);
    this.finished(this.resort.slopes[this.resort.slopes.length - 1].id);
  }

  private finished(id: number): void {
    this.active = null;
    this.points = [];
    this.stale = true;
    this.built(id);
  }

  /** Redraws the preview if something changed since the last frame. */
  update(): void {
    if (!this.stale) return;
    this.stale = false;
    for (const child of [...this.preview.children]) dispose(child);
    this.hint = null;
    if (!this.active) return;

    const { terrain, village } = this.resort;
    this.preview.add(ringOnGround(terrain, village, VILLAGE_JOIN, 0xff9f1c));
    const spot = this.hover ? snap(this.resort, this.hover) : null;
    if (spot) this.preview.add(this.dot(spot.at, spot.to ? 0xff9f1c : 0x1d2b4a));
    for (const p of this.points) this.preview.add(this.dot(p, 0x1d2b4a));
    if (!spot) return;
    const joins = spot.to ? ` Joins ${spot.to}.` : '';

    if (this.points.length === 0) {
      const first = this.active === 'slope' ? 'Click where the slope starts, at the top.' : 'Click one end of the lift.';
      this.hint = { text: first + joins, bad: false };
      return;
    }
    if (this.active === 'slope') {
      const plan = planSlope(terrain, [...this.points, spot.at]);
      const short = plan.problem?.startsWith('Too short');
      if (plan.path.length > 1) {
        const bad = plan.problem !== null && !short;
        this.preview.add(slopeMesh(terrain, plan.path, i => (bad && plan.drop <= 0 ? null : plan.colors[i])));
      }
      this.hint =
        plan.problem && !short
          ? { text: plan.problem, bad: true }
          : { text: `${plan.color}, ${meters(plan.length)}, drops ${meters(plan.drop)}.${spot.to ? ` Click to finish at ${spot.to}.` : ''}`, bad: false };
      return;
    }
    const plan = planLift(terrain, this.active, this.points[0], spot.at);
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
      : { text: `${meters(plan.length)}, climbs ${meters(plan.rise)}, ${LIFTS[this.active].capacity} people an hour.${joins}`, bad: false };
  }

  private dot(p: Point, hex: number): Mesh {
    const mesh = new Mesh(new SphereGeometry(0.09, 12, 8), new MeshBasicMaterial({ color: hex, depthTest: false }));
    mesh.renderOrder = 2;
    mesh.position.set(p.x * SCALE, (this.resort.terrain.height(p.x, p.z) + 5) * SCALE, p.z * SCALE);
    return mesh;
  }
}
