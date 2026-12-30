import { BUILDINGS, type BuildingType } from '../data/buildings';
import { GROUP_IDS, type GroupId, GROUPS, LEAST, type Need, RUMOR } from '../data/groups';
import type { Resort } from './resort';

export interface SavedGroups {
  here: GroupId[];
  /** Whether everything was ever perfect. */
  legend: boolean;
  /** The week in which the last one came. */
  since?: number;
}

export interface NeedState {
  text: string;
  ok: boolean;
}

/** Which kinds of guests know the resort, and what they need. */
export class Groups {
  private count = 1;
  private since = 0;
  /** Celebrities had all they need, at least once. */
  legend = false;
  /** Part of their needs that each group has, as of the last look. */
  private readonly met = new Map<GroupId, number>();

  constructor(private readonly resort: Resort) {}

  /** Challenges are too short for this. After one, the game goes on as usual. */
  get active(): boolean {
    const { challenge } = this.resort;
    return !challenge || challenge.stars !== null;
  }

  get here(): readonly GroupId[] {
    return GROUP_IDS.slice(0, this.count);
  }

  has(id: GroupId): boolean {
    return id === 'nordic' ? this.resort.trails.length > 0 : GROUP_IDS.slice(0, this.count).includes(id);
  }

  /** The group that has to come before this can be built, or null. */
  lockedBy(type: BuildingType): GroupId | null {
    if (this.resort.challenge) return null;
    return GROUP_IDS.find(id => !this.has(id) && GROUPS[id].brings.includes(type)) ?? null;
  }

  private stars(least: number): number {
    return Math.max(1, least - this.resort.business.mode.easier);
  }

  private ok(need: Need): boolean {
    const { resort } = this;
    const slopes = resort.slopes.filter(s => !resort.network.problems.has(s.id));
    switch (need.what) {
      case 'building': return resort.buildings.some(b => need.types.includes(b.type));
      case 'slope': return slopes.some(s => s.use !== 'sledge' && (need.colors.includes(s.color) || (need.park === true && s.use === 'park')));
      case 'sledge': return slopes.some(s => s.use === 'sledge');
      case 'trail': return resort.trails.length > 0;
      case 'wide': return slopes.some(s => s.width >= need.least);
      case 'flights': return resort.contracts.plane > 0;
      case 'fastLift': return resort.lifts.some(l => (l.type === 'fast' || l.type === 'gondola') && !resort.network.problems.has(l.id));
      case 'stars': return (resort.stars ?? 0) >= this.stars(need.least);
    }
  }

  needs(id: GroupId): NeedState[] {
    return GROUPS[id].needs.map(need => ({ text: need.what === 'stars' ? `${this.stars(need.least).toFixed(1)} stars` : need.name, ok: this.ok(need) }));
  }

  /** Cross-country skiers who would like to come. They also come during challenges. */
  get nordic(): number {
    if (!this.has('nordic')) return 0;
    const needs = this.needs('nordic');
    return GROUPS.nordic.size * (LEAST + (1 - LEAST) * (needs.filter(n => n.ok).length / needs.length));
  }

  /** Skiers of a group who would like to come. */
  size(id: GroupId): number {
    if (id === 'nordic') return this.nordic;
    if (!this.active || !this.has(id)) return 0;
    return id === 'weekend' ? GROUPS.weekend.size : GROUPS[id].size * (LEAST + (1 - LEAST) * (this.met.get(id) ?? 0));
  }
  /** Those who come on top of the weekenders. */
  get extra(): number {
    return this.here.reduce((sum, id) => sum + (id === 'weekend' ? 0 : this.size(id)), 0);
  }

  /** Weeks until word has got around, so that the next group can come. Nobody waits for the first new one, or after the last. */
  get wait(): number {
    return this.count === 1 || this.next === null ? 0 : Math.max(0, this.since + RUMOR - this.resort.business.weeks);
  }
  /** The next group to come, or null after the last. */
  get next(): GroupId | null {
    return GROUP_IDS[this.count] ?? null;
  }

  /** Looks at what everyone needs. The next group comes once the last one has it all. */
  look(): void {
    if (!this.active) return;
    for (const id of this.here) {
      const needs = this.needs(id);
      this.met.set(id, needs.filter(n => n.ok).length / needs.length);
    }
    if (this.met.get(GROUP_IDS[this.count - 1]) !== 1 || this.wait > 0) return;
    if (this.count === GROUP_IDS.length) {
      if (!this.legend) this.resort.tell('Even the celebrities have all they need. The whole world knows your resort!', 'goal');
      this.legend = true;
      return;
    }
    const next = GROUPS[GROUP_IDS[this.count++]];
    this.since = this.resort.business.weeks;
    this.resort.tell(`${next.name} heard about your resort! You can now build: ${next.brings.map(t => BUILDINGS[t].name.toLowerCase()).join(', ')}.`, 'goal');
  }

  save(): SavedGroups {
    return { here: [...this.here], legend: this.legend, since: this.since };
  }

  /** Whoever a building belongs to has come already, also in saves from before there were groups. */
  restore(saved?: SavedGroups): void {
    const known = saved && Array.isArray(saved.here) ? saved.here : [];
    this.legend = saved?.legend === true;
    this.since = Number.isFinite(saved?.since) ? saved!.since! : 0;
    GROUP_IDS.forEach((id, i) => {
      if (known.includes(id) || this.resort.buildings.some(b => GROUPS[id].brings.includes(b.type))) this.count = Math.max(this.count, i + 1);
    });
  }
}
