import { groomingRoom } from '../sim/grooming';
import { STREET } from '../data/street';
import { SLOPE_WIDTH } from '../data/slopes';
import { SNOW } from '../data/weather';
import { BUILDINGS, type BuildingType, HOTELS } from '../data/buildings';
import { CROWD } from '../data/guests';
import { LIFT_COSTS, RUNNING, SERVICE } from '../data/money';
import { fullness } from '../sim/crowding';
import type { Resort } from '../sim/resort';
import { type Role, ROLE_NAMES, ROLES } from '../data/crew';
import { button, el, euros, setText } from './dom';
import { type Pic, photo } from './pics';
import { windowHead } from './window';

interface Gauge {
  used: number;
  room: number;
  text: string;
  note?: string;
}

interface Spec {
  name: string;
  /** What gives more of it. */
  more: BuildingType;
  /** Whether a full bar is good news. */
  fullIsGood?: boolean;
  read: (resort: Resort) => Gauge;
}

const whole = (n: number): string => Math.round(n).toLocaleString('en');
const people = (skiers: number): string => whole(skiers * CROWD.each);

/** Guests in all buildings of some types, and the room there. */
function filled(resort: Resort, types: BuildingType[], what: string): Gauge {
  const mine = resort.buildings.filter(b => types.includes(b.type));
  const used = mine.reduce((sum, b) => sum + b.guests, 0);
  const room = mine.reduce((sum, b) => sum + BUILDINGS[b.type].room!, 0);
  return { used, room, text: room ? `${people(used)} of ${people(room)} ${what}` : 'None yet' };
}

const SPECS: Spec[] = [
  {
    name: 'Electricity',
    more: 'power',
    read: resort => {
      const { used, room } = resort.power;
      const lifts = resort.lifts.reduce((sum, l) => sum + LIFT_COSTS[l.type].power, 0);
      const cannons = resort.slopes.reduce((sum, s) => sum + (s.cannons ? s.length * SNOW.cannon.powerPerMeter : 0), 0);
      return { used, room, text: `${whole(used)} of ${whole(room)} kW`, note: `Lifts ${whole(lifts)} kW, buildings ${whole(used - lifts - cannons)} kW${cannons ? `, snow cannons ${whole(cannons)} kW` : ''}. Costs ${euros(used * RUNNING.perKilowatt)} a week.` };
    },
  },
  {
    name: 'Staff homes',
    more: 'housing',
    read: resort => {
      const { used, room } = resort.staff;
      const wage = RUNNING.wage * SERVICE[resort.business.prices.service].wages;
      return { used, room, text: `${used} of ${room} taken`, note: `Wages ${euros(used * wage)} a week.${resort.homesUp() > 0 ? ` ${resort.homesUp() * STREET.staff} live in small houses on your streets.` : ''}` };
    },
  },
  {
    name: 'Lifts',
    more: 'patrol',
    fullIsGood: true,
    read: ({ lifts }) => {
      const used = lifts.length ? (1 - lifts.reduce((sum, l) => sum + l.age, 0) / lifts.length) * 100 : 0;
      return { used, room: lifts.length ? 100 : 0, text: lifts.length ? `${Math.round(used)}% new` : 'No lifts yet', note: 'Old lifts stop more often. Click a lift to service it.' };
    },
  },
  { name: 'Hotel beds', more: 'budgetHotel', fullIsGood: true, read: resort => filled(resort, Object.keys(HOTELS) as BuildingType[], 'taken') },
  { name: 'Restaurant tables', more: 'restaurant', read: resort => filled(resort, ['restaurant', 'mountainRestaurant'], 'seats taken') },
  { name: 'Skis and boards', more: 'rental', read: resort => filled(resort, ['rental'], 'rented') },
  { name: 'Ski school', more: 'school', read: resort => filled(resort, ['school'], 'pupils') },
  {
    name: 'Slope condition',
    more: 'groomer',
    fullIsGood: true,
    read: resort => {
      const { slopes } = resort;
      const used = slopes.length ? (slopes.reduce((sum, s) => sum + resort.condition(s), 0) / slopes.length) * 100 : 0;
      return { used, room: slopes.length ? 100 : 0, text: slopes.length ? `${Math.round(used)}%` : 'No slopes yet', note: 'Skiers wear the slopes down until the groomers come at night.' };
    },
  },
  {
    name: 'Fullest slope',
    more: 'groomer',
    read: ({ slopes }) => {
      const [top] = [...slopes].sort((a, b) => fullness(b) - fullness(a));
      return { used: top ? fullness(top) : 0, room: 1, text: top ? `${top.name}, ${Math.round(fullness(top) * 100)}% full` : 'No slopes yet', note: 'Wider slopes hold more people. On full ones guests ski slower and enjoy it less.' };
    },
  },
  {
    name: 'Groomed each night',
    more: 'groomer',
    fullIsGood: true,
    read: resort => {
      const all = resort.groomed.reduce((sum, s) => sum + s.length * (s.width / SLOPE_WIDTH), 0) / 1000;
      const room = groomingRoom(resort) / 1000;
      const used = Math.min(all, room);
      return { used, room: all, text: all ? `${used.toFixed(1)} of ${all.toFixed(1)} km` : 'No slopes yet' };
    },
  },
  {
    name: 'Slopes with ski patrol',
    more: 'patrol',
    fullIsGood: true,
    read: resort => {
      const room = resort.slopes.length;
      const used = Math.min(room, resort.watchedSlopes);
      return { used, room, text: room ? `${used} of ${room}` : 'No slopes yet' };
    },
  },
];

const short = ({ fullIsGood, name }: Spec, { used, room }: Gauge): boolean =>
  // One moment tells little: guests complain if it stays that way.
  name === 'Fullest slope' ? false :
  name === 'Slope condition' || name === 'Lifts' ? room > 0 && used < 35 :
  room > 0 && (fullIsGood ? name !== 'Hotel beds' && used < room - 0.05 : used >= room * 0.92);

/** Whether something is running out, for the mark on the toolbar. */
export const running = (resort: Resort): boolean => SPECS.some(spec => short(spec, spec.read(resort)));

/** The resort window: how much of everything is used. */
export class ResortPanel {
  readonly node = el('section', 'money status');
  private readonly crew = el('div', 'bosses');
  private crewShown = '';
  /** The role somebody is being chosen for. */
  private choosing: Role | null = null;
  private readonly winters: HTMLButtonElement;
  private readonly rows: { spec: Spec; text: HTMLElement; bar: HTMLElement; note: HTMLElement; row: HTMLElement }[] = [];

  constructor(
    private readonly resort: Resort,
    close: () => void,
    build: (type: BuildingType) => void,
    look: () => void,
  ) {
    this.node.hidden = true;
    this.winters = button('Look back at last winter', look);
    this.node.append(windowHead('Resort', 'luxuryHotel', close), this.winters, el('h3', '', 'Who is in charge'), this.crew, el('h3', '', 'What there is'));
    for (const spec of SPECS) {
      const row = el('div', 'gauge pictured');
      const text = el('span');
      const bar = el('i');
      const track = el('div', 'track');
      track.append(bar);
      const note = el('small');
      const add = button('', () => build(spec.more), 'add');
      add.append(photo(spec.more), el('b', '', '+'));
      add.title = `Build: ${BUILDINGS[spec.more].name}`;
      add.setAttribute('aria-label', add.title);
      // A lift is serviced and a slope made wider, not built.
      const plain: Pic | null = spec.name === 'Lifts' ? 'chair' : spec.name === 'Fullest slope' ? 'red' : null;
      row.append(plain ? photo(plain, 'thumb') : add, el('strong', '', spec.name), text, track, note);
      this.rows.push({ spec, text, bar, note, row });
      this.node.append(row);
    }
  }

  update(): void {
    if (this.node.hidden) return;
    this.winters.hidden = this.resort.winters.length === 0;
    this.showCrew();
    for (const { spec, text, bar, note, row } of this.rows) {
      const gauge = spec.read(this.resort);
      setText(text, gauge.text);
      setText(note, gauge.note ?? '');
      note.hidden = !gauge.note;
      bar.style.width = `${Math.min(100, (gauge.used / Math.max(1e-6, gauge.room)) * 100)}%`;
      row.classList.toggle('short', short(spec, gauge));
    }
  }

  /** One line for each role, which opens to the people who want the job. */
  private showCrew(): void {
    const { resort, choosing } = this;
    const key = JSON.stringify([resort.crew, choosing, ROLE_NAMES.map(r => ROLES[r].needs && resort.buildings.some(b => b.type === ROLES[r].needs))]);
    if (key === this.crewShown) return;
    this.crewShown = key;
    this.crew.replaceChildren(...ROLE_NAMES.map(role => {
      const { name, bosses, needs } = ROLES[role];
      const now = bosses.find(b => b.id === resort.crew[role]);
      const missing = needs && !resort.buildings.some(b => b.type === needs);
      const row = el('div', 'boss');
      const change = button(choosing === role ? 'Close' : now ? 'Change' : 'Hire', () => (this.choosing = choosing === role ? null : role));
      change.disabled = Boolean(missing);
      row.append(el('strong', '', now ? now.name : name), el('span', '', now ? `${name}. ${now.does}.` : missing ? `Needs a ${BUILDINGS[needs].name.toLowerCase()}` : 'Nobody yet'), change);
      if (choosing !== role) return row;
      const list = el('div', 'people');
      for (const b of bosses) {
        const pick = button('', () => {
          resort.hire(role, b === now ? null : b.id);
          this.choosing = null;
        });
        pick.setAttribute('aria-pressed', `${b === now}`);
        pick.append(el('strong', '', `${b.name}, ${b.gift.toLowerCase()}`), el('span', '', `${b.does}. ${euros(b.wage)} a week.`));
        if (b === now) pick.append(el('small', '', 'Click to let them go'));
        list.append(pick);
      }
      row.append(list);
      return row;
    }));
  }
}
