import { CAMPAIGN, type Level, LOAN_STEP, PRICES, RESCUE } from '../data/money';
import { type Books, COSTS, INCOME, type Line, profit } from '../sim/business';
import type { Resort } from '../sim/resort';
import { button, el, euros, setText } from './dom';

const LINES: Record<Line, string> = {
  passes: 'Ski passes', rooms: 'Hotel rooms', food: 'Food', rental: 'Ski rental', lessons: 'Lessons', events: 'Events',
  wages: 'Wages', electricity: 'Electricity', upkeep: 'Upkeep', transport: 'Buses, trains, flights', office: 'Office', interest: 'Loan interest', advertising: 'Advertising', building: 'Building',
};
const CHOICES: { key: 'rooms' | 'food' | 'service'; name: string; levels: Record<Level, string>; hint: string }[] = [
  { key: 'rooms', name: 'Room prices', levels: { low: 'Low', normal: 'Normal', high: 'High' }, hint: 'High prices earn more from each guest, but fill fewer beds' },
  { key: 'food', name: 'Food prices', levels: { low: 'Low', normal: 'Normal', high: 'High' }, hint: 'High prices earn more, but guests like them less' },
  { key: 'service', name: 'Service', levels: { low: 'Basic', normal: 'Normal', high: 'Great' }, hint: 'Better service costs more wages and makes guests happier' },
];

/** The money window: prices, the books, loans and advertising. */
export class MoneyPanel {
  readonly node = el('section', 'money');
  private readonly pass = el('strong');
  private readonly fair = el('small');
  private readonly levels: [HTMLButtonElement, () => boolean][] = [];
  private readonly rows = new Map<Line | 'profit', [HTMLElement, HTMLElement]>();
  private readonly table = el('table');
  private readonly debt = el('p');
  private readonly borrow: HTMLButtonElement;
  private readonly repay: HTMLButtonElement;
  private readonly advertise: HTMLButtonElement;
  private readonly limits = el('p');

  constructor(
    private readonly resort: Resort,
    close: () => void,
  ) {
    const { business } = resort;
    const { node } = this;
    node.hidden = true;
    const shut = button('×', close, 'close');
    shut.setAttribute('aria-label', 'Close');
    node.append(shut, el('h2', '', 'Money'));

    const { min, max, step } = PRICES.pass;
    const change = (by: number) => () => {
      business.prices.pass = Math.min(max, Math.max(min, business.prices.pass + by));
    };
    const [less, more] = [button('−', change(-step)), button('+', change(step))];
    less.setAttribute('aria-label', 'Cheaper ski pass');
    more.setAttribute('aria-label', 'More expensive ski pass');
    const passRow = el('div', 'choice');
    const stepper = el('div', 'levels');
    stepper.append(less, this.pass, more);
    passRow.append(el('span', '', 'Ski pass'), stepper);
    node.append(passRow, this.fair);
    for (const { key, name, levels, hint } of CHOICES) {
      const row = el('div', 'choice');
      row.title = hint;
      const group = el('div', 'levels');
      for (const level of ['low', 'normal', 'high'] as const) {
        const pick = button(levels[level], () => {
          business.prices[key] = level;
        });
        this.levels.push([pick, () => business.prices[key] === level]);
        group.append(pick);
      }
      row.append(el('span', '', name), group);
      node.append(row);
    }

    const { table } = this;
    const head = el('tr');
    head.append(el('th'), el('th', '', 'Last week'), el('th', '', 'This week'));
    table.append(head);
    const addRow = (key: Line | 'profit', name: string, className = '') => {
      const row = el('tr', className);
      const cells: [HTMLElement, HTMLElement] = [el('td'), el('td')];
      row.append(el('th', '', name), ...cells);
      this.rows.set(key, cells);
      table.append(row);
    };
    for (const line of INCOME) addRow(line, LINES[line]);
    for (const line of COSTS) if (line !== 'building') addRow(line, LINES[line], 'cost');
    addRow('profit', 'Profit', 'total');
    addRow('building', LINES.building, 'cost');
    node.append(table);

    this.borrow = button(`Borrow ${euros(LOAN_STEP)}`, () => business.borrow());
    this.repay = button(`Pay back ${euros(LOAN_STEP)}`, () => business.repay());
    this.advertise = button('', () => business.advertise());
    const actions = el('div', 'actions');
    actions.append(this.borrow, this.repay, this.advertise);
    node.append(this.debt, actions, this.limits);
  }

  update(): void {
    if (this.node.hidden) return;
    const { resort } = this;
    const { business } = resort;
    setText(this.pass, `€${business.prices.pass}`);
    const fair = Math.round(resort.fairPass);
    const { pass } = business.prices;
    // Until people can ski there is nothing to compare the price with.
    const open = resort.network.places.length > 1;
    const dear = open && pass > fair * 1.2;
    const verdict = dear ? ' Yours scares them away.' : pass < fair * 0.8 ? ' You could ask for more.' : '';
    setText(this.fair, open ? `Guests find about €${fair} fair.${verdict}` : 'More lifts and slopes make a pass worth more.');
    this.fair.classList.toggle('warn', dear);
    for (const [pick, on] of this.levels) pick.setAttribute('aria-pressed', `${on()}`);
    const { last, now } = business;
    const show = (books: Books | null, key: Line | 'profit'): string => {
      if (!books) return '–';
      if (key === 'profit') return euros(profit(books));
      const cost = (COSTS as readonly string[]).includes(key);
      return euros(cost ? -books[key] : books[key]);
    };
    for (const [key, [before, current]] of this.rows) {
      // Only lines with something on them.
      before.parentElement!.hidden = key !== 'profit' && !now[key] && !last?.[key];
      setText(before, show(last, key));
      setText(current, show(now, key));
    }
    const { credit, interest } = business.mode;
    const parts: string[] = [];
    if (credit > 0) parts.push(`Loan: ${euros(business.loan)} of ${euros(credit)}, ${interest * 100}% interest a week.`);
    else if (business.loan > 0) parts.push(`You owe the bank ${euros(business.loan)}, without interest.`);
    if (business.rescue) parts.push(`Rescue loan: ${euros(business.rescue)}, ${RESCUE.interest * 100}% a week. There won’t be another.`);
    setText(this.debt, parts.join(' '));
    this.debt.hidden = parts.length === 0;
    this.borrow.hidden = credit === 0;
    this.borrow.disabled = !business.canBorrow;
    const owed = business.rescue || business.loan;
    this.repay.hidden = owed <= 0;
    this.repay.disabled = business.money < Math.min(LOAN_STEP, owed);
    setText(this.advertise, business.campaign > 0 ? `Advertising: ${business.campaign} weeks left` : `Advertise ${CAMPAIGN.weeks} weeks, ${euros(CAMPAIGN.cost)}`);
    this.advertise.disabled = business.campaign > 0 || business.money < CAMPAIGN.cost;
    const { staff, power } = resort;
    setText(this.limits, `Staff ${staff.used} of ${staff.room}. Electricity ${power.used} of ${power.room} kW.`);
  }
}

