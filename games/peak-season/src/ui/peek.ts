import { BUILDINGS } from '../data/buildings';
import { CROWD } from '../data/guests';
import { LIFTS } from '../data/lifts';
import type { Resort } from '../sim/resort';
import { distance, type Point } from '../sim/terrain';
import { el, euros } from './dom';
import { feel } from './words';

export interface Peek {
  title: string;
  text: string;
  facts: string[];
  /** Whether clicking shows more. */
  more: boolean;
}

/** What the pointer is on: something the player built, or part of the old village. */
export type Hovered = { id: number } | { at: Point; radius: number; what: 'square' | 'house' | 'church' | 'rink' };

/** The village square and the houses that were here before, if the spot is on one of them. */
export function villageThing(resort: Resort, p: Point): Hovered | null {
  if (distance(p, resort.village) < 34) return { at: resort.village, radius: 36, what: 'square' };
  const house = resort.land?.houseNear(p, 3);
  return house ? { at: { x: house.x, z: house.z }, radius: Math.max(house.w, house.d) * 0.6 + 4, what: house.church ? 'church' : 'house' } : null;
}

const people = (skiers: number): string => (skiers * CROWD.each).toLocaleString('en');

/** `out` is how many people are out at night, and how many of them at each building; null by day. */
export function peekAt(resort: Resort, hovered: Hovered, out: { all: number; at: Map<number, number>; ice: number } | null = null): Peek | null {
  if ('what' in hovered) {
    if (hovered.what === 'square') return { title: 'Village square', text: 'Day guests arrive and go home here. Lifts and slopes nearby are joined to it.', facts: out ? [`${people(out.all)} people are out tonight`] : [], more: false };
    if (hovered.what === 'rink') return { title: 'Ice rink', text: 'Guests and locals skate here at night. It moves if you build on it.', facts: out ? [`${people(out.ice)} people on the ice`] : [], more: false };
    if (hovered.what === 'church') return { title: 'Church', text: 'It has stood here for a long time, and it stays.', facts: [], more: false };
    return { title: 'Village house', text: 'People live here, so you can’t build on it.', facts: [], more: false };
  }
  const { id } = hovered;
  const earned = resort.business.lastItems.get(id)?.earned ?? 0;
  const money = earned > 0 ? [`Earned ${euros(earned)} last week`] : [];
  const problem = resort.network.problems.get(id);
  const building = resort.buildings.find(b => b.id === id);
  if (building) {
    const { hint, room } = BUILDINGS[building.type];
    const wait = (building.opens ?? 0) - resort.business.weeks;
    const state = wait > 0 ? [`Opens in ${wait} ${wait === 1 ? 'week' : 'weeks'}`] : out && building.type === 'restaurant' ? [`${people(out.at.get(id) ?? 0)} people at dinner`] : room ? [`${people(building.guests)} of ${people(room)} guests now`] : [];
    return { title: building.name, text: `${hint}.`.replace('..', '.'), facts: [...state, ...money], more: true };
  }
  const lift = resort.lifts.find(l => l.id === id);
  if (lift) {
    const { name, capacity } = LIFTS[lift.type];
    const queue = resort.closing ? 'Closed for the night' : lift.queue.length > 0 ? `${people(lift.queue.length)} people waiting` : 'No queue';
    return { title: `${lift.name}, ${name.toLowerCase()}`, text: problem ?? `Takes ${capacity.toLocaleString('en')} people an hour, ${Math.round(lift.rise)} m up.`, facts: [queue], more: true };
  }
  const slope = resort.slopes.find(s => s.id === id);
  if (!slope) return null;
  const condition = resort.condition(slope);
  return {
    title: `${slope.name}, ${slope.color}`,
    text: problem ?? `${(slope.length / 1000).toFixed(1)} km long, ${Math.round(slope.steepest * 100)}% at its steepest.`,
    facts: [`${feel(condition)}, ${Math.round(condition * 100)}%`, `${people(slope.skiers)} people on it`],
    more: true,
  };
}

/** The small window next to the pointer. */
export class PeekView {
  readonly node = el('div', 'peek');
  private shown = '';

  update(peek: Peek | null, cursor: { x: number; y: number } | null, room: HTMLElement): void {
    this.node.hidden = !peek || !cursor;
    if (!peek || !cursor) return;
    const key = JSON.stringify(peek);
    if (key !== this.shown) {
      this.shown = key;
      const { title, text, facts, more } = peek;
      this.node.replaceChildren(el('strong', '', title), el('span', '', text), ...facts.map(f => el('b', '', f)), ...(more ? [el('small', '', 'Click for more')] : []));
    }
    const { offsetWidth, offsetHeight } = this.node;
    const x = cursor.x + 20 + offsetWidth > room.clientWidth - 8 ? cursor.x - offsetWidth - 14 : cursor.x + 20;
    const y = Math.max(8, Math.min(cursor.y + 16, room.clientHeight - offsetHeight - 84));
    this.node.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }
}
