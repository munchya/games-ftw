import type { BuildingType } from '../data/buildings';
import { CROWD } from '../data/guests';
import { TRAIN, type Way } from '../data/travel';
import type { Resort } from '../sim/resort';
import { button, el, euros, setText } from './dom';
import { icon } from './icons';
import { windowHead } from './window';

const people = (skiers: number): string => Math.round(skiers * CROWD.each).toLocaleString('en');

interface Row {
  way: Way;
  name: string;
  text: HTMLElement;
  bar: HTMLElement;
  note: HTMLElement;
  more: HTMLButtonElement;
  less: HTMLButtonElement | null;
}

/** The window about how guests get to the resort. */
export class TravelPanel {
  readonly node = el('section', 'money travel');
  private readonly summary = el('p');
  private readonly rows: Row[] = [];

  constructor(
    private readonly resort: Resort,
    close: () => void,
    build: (type: BuildingType) => void,
  ) {
    this.node.hidden = true;
    this.node.append(windowHead('Getting here', 'station', close), this.summary);
    const add = (way: Way, name: string, more: () => void, less: (() => void) | null) => {
      const row = el('div', 'gauge pictured');
      const text = el('span');
      const bar = el('i');
      const track = el('div', 'track');
      track.append(bar);
      const note = el('small');
      const actions = el('div', 'actions');
      const moreButton = button('', more);
      const lessButton = less && button('Cancel', less);
      actions.append(moreButton, ...(lessButton ? [lessButton] : []));
      row.append(icon(way), el('strong', '', name), text, track, note, actions);
      this.rows.push({ way, name, text, bar, note, more: moreButton, less: lessButton });
      this.node.append(row);
    };
    const change = (way: 'bus' | 'plane', by: number) => () => {
      resort.setContract(way, resort.contracts[way] + by);
    };
    add('car', 'Car', () => build('parking'), null);
    add('bus', 'Bus', change('bus', 1), change('bus', -1));
    add('train', 'Train', () => build('station'), null);
    add('plane', 'Plane', change('plane', 1), change('plane', -1));
  }

  update(): void {
    if (this.node.hidden) return;
    const { resort } = this;
    const { rooms, came, business, stranded } = resort;
    setText(
      this.summary,
      stranded > 1
        ? `${people(resort.demand)} people would like to be here, but ${people(stranded)} of them find no way to come.`
        : 'Everyone who wants to come finds a way.',
    );
    this.summary.classList.toggle('warn', stranded > 1);
    for (const { way, text, bar, note, more, less } of this.rows) {
      setText(text, rooms[way] ? `${people(came[way])} of ${people(rooms[way])} here` : 'Not yet');
      bar.style.width = `${Math.min(100, (came[way] / Math.max(1, rooms[way])) * 100)}%`;
      if (way === 'car') {
        setText(note, 'Limited by parking.');
        setText(more, `Build a car park, ${euros(resort.buildingCost('parking'))}`);
      } else if (way === 'train') {
        const station = resort.buildings.find(b => b.type === 'station');
        const wait = station ? (station.opens ?? 0) - business.weeks : 0;
        setText(
          note,
          !station ? `${resort.mountain.railNear ? 'Joins the railway nearby, with room' : 'A railway'} for ${people(TRAIN.room)} guests. Takes ${TRAIN.buildWeeks} weeks, then ${euros(TRAIN.weeklyCost)} a week.`
            : wait > 0 ? `Under construction, opens in ${wait} ${wait === 1 ? 'week' : 'weeks'}.`
              : `Trains are running. ${euros(TRAIN.weeklyCost)} a week.`,
        );
        more.hidden = station !== undefined;
        setText(more, `Build a station, ${euros(resort.buildingCost('station'))}`);
      } else {
        const level = resort.contracts[way];
        const [now, next] = [resort.mountain.contracts[way][level - 1], resort.mountain.contracts[way][level]];
        setText(note, now ? `${now.name}, ${euros(now.weekly)} a week.` : next.hint);
        more.hidden = !next;
        if (next) {
          const cost = resort.contractCost(way, level + 1);
          setText(more, `${next.name}, ${euros(cost)}`);
          more.title = `${next.hint}. Room for ${people(next.room)} guests, ${euros(next.weekly)} a week.`;
          more.disabled = cost > business.money;
        }
        less!.hidden = level === 0;
        setText(less!, level > 1 ? 'One level down' : 'Cancel');
      }
    }
  }
}
