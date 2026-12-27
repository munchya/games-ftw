import { CROWD } from '../data/guests';
import { COLORS } from '../data/slopes';
import type { Resort, SlopeState } from '../sim/resort';
import { busiest, byColor, imbalance, ridden } from '../sim/usage';
import { button, el, setText } from './dom';
import { busyColor } from './words';

const percent = (part: number): string => `${Math.round(part * 100)}%`;
/** Each skier drawn stands for several people. */
const runs = (count: number): string => (count * CROWD.each).toLocaleString('en');

interface Row {
  slope: SlopeState | null;
  node: HTMLElement;
  dot: HTMLElement;
  count: HTMLElement;
  bar: HTMLElement;
}

/** The stats window: how much of each color there is, how much each is skied, and the busiest slopes. */
export class UsagePanel {
  readonly node = el('section', 'money usage');
  pointed: number | null = null;
  private readonly built = el('div', 'split');
  private readonly skied = el('div', 'split');
  private readonly cells = new Map<string, HTMLElement[]>();
  private readonly advice = el('p');
  private readonly empty = el('p', '', 'Nobody has skied yet. Build a lift and a slope back to the village.');
  private readonly list = el('div', 'ranking');
  private readonly rows = new Map<number, Row>();

  constructor(
    private readonly resort: Resort,
    close: () => void,
    private readonly go: (slope: SlopeState) => void,
  ) {
    this.node.hidden = true;
    const shut = button('×', close, 'close');
    shut.setAttribute('aria-label', 'Close');
    const table = el('table');
    const head = el('tr');
    head.append(...['Color', 'Slopes', 'Length', 'Skied'].map(name => el('th', '', name)));
    table.append(head);
    for (const color of COLORS) {
      for (const bar of [this.built, this.skied]) bar.append(el('i', color));
      const name = el('th');
      name.append(el('i', `dot ${color}`), `${color[0].toUpperCase()}${color.slice(1)}`);
      const cells = [el('td'), el('td'), el('td')];
      this.cells.set(color, cells);
      const row = el('tr');
      row.append(name, ...cells);
      table.append(row);
    }
    const line = (name: string, bar: HTMLElement) => {
      const box = el('div', 'share');
      // The table below says the same in numbers.
      bar.setAttribute('aria-hidden', 'true');
      box.append(el('span', '', name), bar);
      return box;
    };
    const scale = el('small', 'scale');
    const ramp = el('i');
    ramp.style.background = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map(busyColor).join(', ')})`;
    scale.append('On the map: quiet', ramp, 'busy');
    this.list.addEventListener('pointerleave', () => (this.pointed = null));
    this.node.append(shut, el('h2', '', 'Slopes'), line('Built', this.built), line('Skied', this.skied), table, this.advice, el('h3', '', 'Most used, last 4 weeks'), scale, this.empty, this.list);
  }

  update(): void {
    if (this.node.hidden) {
      this.pointed = null;
      return;
    }
    const { resort } = this;
    const shares = byColor(resort.slopes);
    shares.forEach(({ color, slopes, length, built, skied }, i) => {
      for (const [bar, part, what] of [[this.built, built, 'of the length'], [this.skied, skied, 'of all runs']] as const) {
        const piece = bar.children[i] as HTMLElement;
        piece.style.flexGrow = `${part}`;
        piece.hidden = part === 0;
        piece.title = `${color}: ${percent(part)} ${what}`;
      }
      const [count, km, used] = this.cells.get(color)!;
      setText(count, `${slopes}`);
      setText(km, slopes === 0 ? '–' : `${(length / 1000).toFixed(1)} km, ${percent(built)}`);
      setText(used, slopes === 0 ? '–' : percent(skied));
    });
    const uneven = imbalance(shares);
    this.advice.hidden = !uneven;
    if (uneven) setText(this.advice, `${uneven.color[0].toUpperCase()}${uneven.color.slice(1)} slopes are ${percent(uneven.built)} of the length but get ${percent(uneven.skied)} of the skiing. Another one would spread people out.`);

    const off = resort.offRuns.reduce((sum, n) => sum + n, 0);
    const ranked: { slope: SlopeState | null; count: number }[] = busiest(resort.slopes).map(slope => ({ slope, count: ridden(slope) }));
    if (off > 0) ranked.push({ slope: null, count: off });
    ranked.sort((a, b) => b.count - a.count);
    const most = Math.max(1, ranked[0]?.count ?? 0);
    this.empty.hidden = ranked.some(r => r.count > 0);
    const keep = new Set(ranked.map(r => r.slope?.id ?? 0));
    for (const [id, row] of this.rows) {
      if (keep.has(id)) continue;
      row.node.remove();
      this.rows.delete(id);
    }
    ranked.forEach(({ slope, count }, i) => {
      const row = this.rows.get(slope?.id ?? 0) ?? this.row(slope);
      row.dot.className = `dot ${slope?.color ?? 'off'}`;
      setText(row.count, `${runs(count)} runs`);
      row.bar.style.width = percent(count / most);
      row.bar.style.background = busyColor(count / most);
      if (this.list.children[i] !== row.node) this.list.insertBefore(row.node, this.list.children[i] ?? null);
    });
  }

  private row(slope: SlopeState | null): Row {
    const node = slope ? button('', () => this.go(slope)) : el('div');
    const [dot, count, bar, track] = [el('i'), el('span'), el('i'), el('div', 'track')];
    track.append(bar);
    const name = el('strong');
    name.append(dot, slope?.name ?? 'Off the slopes');
    node.append(name, count, track);
    const point = () => (this.pointed = slope?.id ?? null);
    node.addEventListener('pointerenter', point);
    node.addEventListener('focus', point);
    node.addEventListener('blur', () => (this.pointed = null));
    if (slope) node.title = 'Show it on the mountain';
    const row = { slope, node, dot, count, bar };
    this.rows.set(slope?.id ?? 0, row);
    return row;
  }
}
