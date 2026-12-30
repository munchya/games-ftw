import { BUILDINGS } from '../data/buildings';
import { CROWD } from '../data/guests';
import { TRAIL_GRADES, type TrailColor } from '../data/trail';
import { LIFTS } from '../data/lifts';
import type { Meeting } from '../sim/nightlife';
import type { Resort } from '../sim/resort';
import { distance, type Point } from '../sim/terrain';
import { el, euros } from './dom';
import { type Pic, photo, slopePic } from './pics';
import { fullness } from '../sim/crowding';
import { crowd, feel, percent, spotName } from './words';

export interface Peek {
  title: string;
  text: string;
  facts: string[];
  pic?: Pic;
  /** Whether clicking shows more. */
  more: boolean;
}

/** What the pointer is on: something the player built, or part of the old village. */
export type Hovered = { id: number } | { at: Point; radius: number; what: 'square' | 'house' | 'church' } | { at: Point; radius: number; what: 'meeting'; kind: Meeting['what']; here: number };

const MEETINGS: Partial<Record<Meeting['what'], [string, string]>> = {
  rink: ['Ice rink', 'Locals and guests skate here.'],
  stand: ['Drinks hut', 'Hot chocolate and mulled wine.'],
  market: ['Small market', 'Hot drinks and something to eat.'],
  snowman: ['Snowman', 'Children from the houses nearby built it.'],
  tag: ['Playground', 'Children play tag in the snow.'],
};

/** The village square and the houses that were here before, if the spot is on one of them. */
export function villageThing(resort: Resort, p: Point): Hovered | null {
  if (distance(p, resort.village) < 34) return { at: resort.village, radius: 36, what: 'square' };
  const house = resort.land?.houseNear(p, 3, resort.gone);
  return house ? { at: { x: house.x, z: house.z }, radius: Math.max(house.w, house.d) * 0.6 + 4, what: house.church ? 'church' : 'house' } : null;
}

const people = (skiers: number): string => (skiers * CROWD.each).toLocaleString('en');

/** `out` is how many people are out in the village, and how many are at dinner in each restaurant; by day `dinner` is null. */
export function peekAt(resort: Resort, hovered: Hovered, out: { all: number; dinner: Map<number, number> | null } | null = null): Peek | null {
  if ('what' in hovered) {
    if (hovered.what === 'square') return { title: 'Village square', text: 'Day guests arrive and go home here. Lifts and slopes nearby are joined to it.', facts: out ? [`${people(out.all)} people are out in the village now`] : [], more: false };
    if (hovered.what === 'meeting') {
      const [title, text] = MEETINGS[hovered.kind] ?? ['Meeting place', 'People meet here.'];
      return { title, text: `${text} It makes room if you build here.`, facts: [hovered.here > 0 ? `${people(hovered.here)} people here now` : 'Nobody here right now'], more: false };
    }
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
    const spot = resort.spotOf(id);
    const wait = (building.opens ?? 0) - resort.business.weeks;
    const state = wait > 0 ? [`Opens in ${wait} ${wait === 1 ? 'week' : 'weeks'}`] : out?.dinner && (building.type === 'restaurant' || building.type === 'fine') ? [`${people(out.dinner.get(id) ?? 0)} people at dinner`] : room ? [`${people(building.guests)} of ${people(room)} guests now`] : [];
    return { title: building.name, text: `${hint}.`.replace('..', '.'), facts: [...state, ...money, ...(spot && spot.by !== 0 ? [`${spotName(spot.by)}: ${percent(spot.by)}`] : [])], pic: building.type, more: true };
  }
  const lift = resort.lifts.find(l => l.id === id);
  if (lift) {
    const { name, capacity } = LIFTS[lift.type];
    const queue = lift.broken !== null ? (lift.crew ? 'Stopped. The repair crew is on its way.' : 'It has stopped! Click it to send the repair crew.') : resort.closing ? 'Closed for the night' : lift.queue.length > 0 ? `${people(lift.queue.length)} people waiting` : 'No queue';
    return { title: `${lift.name}, ${name.toLowerCase()}`, text: problem ?? `Takes ${capacity.toLocaleString('en')} people an hour, ${Math.round(lift.rise)} m up.`, facts: [queue], pic: lift.type, more: true };
  }
  const trail = resort.trails.find(t => t.id === id);
  if (trail) {
    const condition = resort.condition(trail);
    return {
      title: `${trail.name}, ${TRAIL_GRADES[trail.color as TrailColor].name.toLowerCase()}`,
      text: `${(trail.length / 1000).toFixed(1)} km for cross-country skiers, climbs ${Math.round(trail.climb)} m.`,
      facts: [`${feel(condition)}, ${Math.round(condition * 100)}%`, `${people(trail.skiers)} people on it, ${crowd(fullness(trail))}`],
      pic: slopePic(trail),
      more: true,
    };
  }
  const street = resort.streets.find(s => s.id === id);
  if (street) return { title: street.name, text: 'Buildings line up along it.', facts: [`${Math.round(street.length)} m long`], pic: 'street', more: true };
  const slope = resort.slopes.find(s => s.id === id);
  if (!slope) return null;
  const condition = resort.condition(slope);
  return {
    title: `${slope.name}, ${slope.color}`,
    text: slope.closed > 0 ? 'Closed because of avalanche danger, until ski patrol makes it safe.' : problem ?? `${(slope.length / 1000).toFixed(1)} km long, ${Math.round(slope.steepest * 100)}% at its steepest.`,
    facts: [`${feel(condition)}, ${Math.round(condition * 100)}%`, `${people(slope.skiers)} people on it, ${crowd(fullness(slope))}`],
    pic: slopePic(slope),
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
      const { title, text, facts, pic, more } = peek;
      this.node.classList.toggle('plain', !pic);
      this.node.replaceChildren(...(pic ? [photo(pic)] : []), el('strong', '', title), el('span', '', text), ...facts.map(f => el('b', '', f)), ...(more ? [el('small', '', 'Click for more')] : []));
    }
    const { offsetWidth, offsetHeight } = this.node;
    const x = cursor.x + 20 + offsetWidth > room.clientWidth - 8 ? cursor.x - offsetWidth - 14 : cursor.x + 20;
    const y = Math.max(8, Math.min(cursor.y + 16, room.clientHeight - offsetHeight - 104));
    this.node.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }
}
