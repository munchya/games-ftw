import { CAMPAIGN, type Level, LOAN_STEP, type Mode, type ModeName, MODES, PRICES, RESCUE, RUNNING, SERVICE, WEEK, WEEKS_IN_WINTER } from '../data/money';

export const INCOME = ['passes', 'rooms', 'food', 'rental', 'lessons', 'leisure', 'events'] as const;
export const COSTS = ['wages', 'electricity', 'upkeep', 'transport', 'office', 'interest', 'advertising', 'building'] as const;
export type Line = (typeof INCOME)[number] | (typeof COSTS)[number];
export type Books = Record<Line, number>;

/** Something that costs money to run. */
export interface Running {
  id: number;
  staff: number;
  power: number;
  upkeep: number;
  /** Buses, trains and flights. */
  transport?: number;
  /** Pay of somebody in charge, in euros a week. */
  salary?: number;
}

export interface Prices {
  pass: number;
  rooms: Level;
  food: Level;
  service: Level;
}

export interface Item {
  earned: number;
  cost: number;
}

export const emptyBooks = (): Books => Object.fromEntries([...INCOME, ...COSTS].map(line => [line, 0])) as Books;

/** Profit from running the resort, without what was spent on building. */
export const profit = (books: Books): number =>
  INCOME.reduce((sum, line) => sum + books[line], 0) - COSTS.reduce((sum, line) => sum + (line === 'building' ? 0 : books[line]), 0);

export type WeekEnd = 'fine' | 'helped' | 'rescued' | 'closed';

/** Money, prices, loans and the weekly books. */
export class Business {
  /** Wages compared with an average country. */
  wageLevel = 1;
  money: number;
  loan = 0;
  /** What the bank lends in a challenge, or null for what is usual. */
  credit: number | null = null;
  /** What is left of the rescue loan, or null if it was never needed. */
  rescue: number | null = null;
  prices: Prices = { pass: PRICES.pass.start, rooms: 'normal', food: 'normal', service: 'normal' };
  /** Weeks of advertising left. */
  campaign = 0;
  /** Finished weeks. */
  weeks = 0;
  closed = false;
  now = emptyBooks();
  last: Books | null = null;
  /** What each lift and building earned and cost last week. */
  lastItems = new Map<number, Item>();
  /** The same for this week so far. */
  items = new Map<number, Item>();
  /** Seconds of this week that have passed. */
  elapsed = 0;

  constructor(readonly modeName: ModeName) {
    this.money = this.mode.money;
  }

  get mode(): Mode {
    return MODES[this.modeName];
  }

  get winter(): number {
    return Math.floor(this.weeks / WEEKS_IN_WINTER) + 1;
  }

  get week(): number {
    return (this.weeks % WEEKS_IN_WINTER) + 1;
  }

  private item(id: number): Item {
    let item = this.items.get(id);
    if (!item) this.items.set(id, (item = { earned: 0, cost: 0 }));
    return item;
  }

  earn(line: (typeof INCOME)[number], amount: number, id?: number): void {
    this.money += amount;
    this.now[line] += amount;
    if (id !== undefined) this.item(id).earned += amount;
  }

  private spend(line: (typeof COSTS)[number], amount: number, id?: number): void {
    this.money -= amount;
    this.now[line] += amount;
    if (id !== undefined) this.item(id).cost += amount;
  }

  /** Pays for something once; false if there isn't enough money. */
  buy(cost: number): boolean {
    if (cost > this.money) return false;
    this.spend('building', cost);
    return true;
  }

  /** Money back for something removed. */
  refund(amount: number): void {
    this.spend('building', -amount);
  }

  advertise(): boolean {
    if (this.campaign > 0 || this.money < CAMPAIGN.cost) return false;
    this.spend('advertising', CAMPAIGN.cost);
    this.campaign = CAMPAIGN.weeks;
    return true;
  }

  get canBorrow(): boolean {
    return this.loan + LOAN_STEP <= (this.credit ?? this.mode.credit);
  }

  borrow(): boolean {
    if (!this.canBorrow) return false;
    this.loan += LOAN_STEP;
    this.money += LOAN_STEP;
    return true;
  }

  /** The most expensive debt goes first. */
  repay(): boolean {
    const owed = this.rescue || this.loan;
    const amount = Math.min(LOAN_STEP, owed);
    if (amount <= 0 || this.money < amount) return false;
    this.money -= amount;
    if (this.rescue) this.rescue -= amount;
    else this.loan -= amount;
    return true;
  }

  /** Runs the resort for some seconds. Returns how the week ended, or null while it is still going. */
  run(seconds: number, things: Iterable<Running>): WeekEnd | null {
    const part = seconds / WEEK;
    const wage = RUNNING.wage * this.wageLevel * SERVICE[this.prices.service].wages;
    for (const { id, staff, power, upkeep, transport, salary } of things) {
      this.spend('wages', staff * wage * part, id);
      this.spend('electricity', power * RUNNING.perKilowatt * part, id);
      this.spend('upkeep', upkeep * part, id);
      if (salary) this.spend('wages', salary * this.wageLevel * part, id);
      if (transport) this.spend('transport', transport * part, id);
    }
    this.spend('office', RUNNING.office * part);
    this.spend('interest', (this.loan * this.mode.interest + (this.rescue ?? 0) * RESCUE.interest) * part);
    this.elapsed += seconds;
    if (this.elapsed < WEEK - 1e-6) return null;
    this.elapsed = 0;
    this.weeks++;
    this.campaign = Math.max(0, this.campaign - 1);
    this.last = this.now;
    this.now = emptyBooks();
    this.lastItems = this.items;
    this.items = new Map();
    if (this.money >= 0) return 'fine';
    if (!this.mode.canClose) {
      const help = Math.ceil(-this.money / LOAN_STEP + 0.25) * LOAN_STEP;
      this.loan += help;
      this.money += help;
      return 'helped';
    }
    if (this.rescue === null) {
      this.rescue = RESCUE.amount;
      this.money += RESCUE.amount;
      if (this.money >= 0) return 'rescued';
    }
    this.closed = true;
    return 'closed';
  }
}
