import type { BuildingType } from '../data/buildings';
import { BUZZ, type EventKind, EVENT_KINDS, EVENTS, FAME, GROWS, RACE } from '../data/events';
import type { SlopeRace } from '../data/race';
import type { Resort, SlopeState } from './resort';

export interface Planned {
  kind: EventKind;
  /** The week it takes place, counted from the very first. */
  week: number;
  accepted: boolean;
  /** Which wishes were ready when it began, or null before that. */
  ready: boolean[] | null;
}

export interface SavedEvents {
  next: Planned | null;
  fame: number;
  fireworks: number | null;
  buzz?: number;
  loud?: number;
}

/** Something that has to be ready when an event begins. */
export interface Wish {
  text: string;
  ok: boolean;
}

/** The slope a race would take place on: red or black, the longest first. */
export function raceSlope({ slopes }: Pick<Resort, 'slopes'>): SlopeState | undefined {
  return slopes.filter(s => (s.color === 'red' || s.color === 'black') && s.use === 'ski' && s.length >= RACE.length).sort((a, b) => b.length - a.length)[0];
}

/** One winter it is a downhill, the next a slalom. */
export const raceKind = ({ business }: Pick<Resort, 'business'>): SlopeRace => (business.winter % 2 ? 'downhill' : 'slalom');

/** Invitations to a concert, a race and a TV visit each winter, and what comes of them. */
export class Events {
  next: Planned | null = null;
  /** Weeks in which more guests come because of a good event. */
  fame = 0;
  /** The week whose night has fireworks. */
  fireworks: number | null = null;
  /** Weeks in which people talk about something the player did on skis. */
  buzz = 0;
  /** How many times as many guests come because of it. */
  loud = BUZZ.draw;

  constructor(private readonly resort: Resort) {}

  /** The event going on right now. */
  get now(): EventKind | null {
    return this.next?.ready ? this.next.kind : null;
  }

  get draw(): number {
    return (this.fame > 0 ? FAME : 1) * (this.buzz > 0 ? this.loud : 1);
  }

  private size(): number {
    const { winter } = this.resort.business;
    return Math.min(GROWS.most, 1 + (winter - 1) * GROWS.each) * this.resort.mountain.wealth;
  }

  cost(kind: EventKind): number {
    return Math.round((EVENTS[kind].cost * this.size()) / 1000) * 1000;
  }

  /** What it pays if everything is ready. */
  reward(kind: EventKind): number {
    return Math.round((EVENTS[kind].reward * this.size()) / 1000) * 1000;
  }

  wishes(kind: EventKind): Wish[] {
    const { resort } = this;
    const count = (...types: BuildingType[]) => resort.buildings.filter(b => types.includes(b.type)).length;
    const slopes = resort.slopes.map(s => resort.condition(s));
    const average = slopes.reduce((sum, c) => sum + c, 0) / Math.max(1, slopes.length);
    switch (kind) {
      case 'concert':
        return [
          { text: 'Two restaurants', ok: count('restaurant') >= 2 },
          { text: 'A hotel', ok: count('budgetHotel', 'familyHotel', 'luxuryHotel') >= 1 },
          { text: '2.5 stars', ok: (resort.stars ?? 0) >= 2.5 },
        ];
      case 'race': {
        const slope = raceSlope(resort);
        return [
          { text: `A red or black slope of ${RACE.length} m`, ok: slope !== undefined },
          { text: slope ? `${slope.name} open and at least ${RACE.condition * 100}% good` : `It is at least ${RACE.condition * 100}% good`, ok: slope !== undefined && slope.closed === 0 && resort.condition(slope) >= RACE.condition },
          { text: 'Ski patrol for every slope', ok: resort.slopes.length > 0 && resort.patrolled >= 1 },
        ];
      }
      case 'tv':
        return [
          { text: '3 stars', ok: (resort.stars ?? 0) >= 3 },
          { text: 'Every lift running', ok: resort.lifts.length > 0 && resort.lifts.every(l => l.broken === null) },
          { text: 'Slopes at least 55% good', ok: slopes.length > 0 && average >= 0.55 },
        ];
    }
  }

  /** Returns the problem, or null once the invitation is accepted. */
  accept(): string | null {
    const { next, resort } = this;
    if (!next || next.accepted || next.ready) return 'There is no invitation';
    const cost = this.cost(next.kind);
    if (cost > resort.business.money) return 'Not enough money';
    resort.business.earn('events', -cost);
    next.accepted = true;
    return null;
  }

  decline(): void {
    if (this.next && !this.next.accepted) this.next = null;
  }

  /** Called when a week has ended and the next one begins. */
  weekBegins(): void {
    const { resort } = this;
    const { weeks, week } = resort.business;
    this.fame = Math.max(0, this.fame - 1);
    this.buzz = Math.max(0, this.buzz - 1);
    if (this.buzz === 0) this.loud = BUZZ.draw;
    if (this.next?.ready) this.finish(this.next, this.next.ready);
    if (this.next && this.next.week <= weeks) {
      if (this.next.accepted) {
        const { kind } = this.next;
        this.next.ready = this.wishes(kind).map(w => w.ok);
        if (kind === 'concert') this.fireworks = weeks + 1;
        const missing = this.next.ready.filter(ok => !ok).length;
        resort.tell(`${EVENTS[kind].name}: it begins!${missing ? ` ${missing} of 3 things were not ready.` : ' Everything is ready.'}`, missing ? 'info' : 'goal');
      } else this.next = null;
    }
    const kind = EVENT_KINDS.find(k => EVENTS[k].invited === week);
    if (!this.next && kind && resort.lifts.length > 0 && resort.slopes.length > 0) {
      this.next = { kind, week: weeks + EVENTS[kind].week - week, accepted: false, ready: null };
      resort.tell(`An invitation: ${EVENTS[kind].name}, in ${EVENTS[kind].week - week} weeks. Click it on the left.`, 'goal');
    }
  }

  private finish({ kind }: Planned, ready: boolean[]): void {
    const { resort } = this;
    this.next = null;
    const good = ready.filter(Boolean).length;
    const money = Math.round((this.reward(kind) * [0.1, 0.25, 0.6, 1][good]) / 1000) * 1000;
    resort.business.earn('events', money);
    const thousand = `€${Math.round(money / 1000)}k`;
    const { name, fame } = EVENTS[kind];
    if (good === 3) {
      this.fame = fame;
      resort.reputation(0.04);
      resort.tell(`${name}: a great success! You get ${thousand}, and more guests come for ${fame} weeks.`, 'goal');
    } else if (good === 2) resort.tell(`${name}: it went well, but not everything was ready. You get ${thousand}.`);
    else {
      resort.reputation(-0.03);
      resort.tell(`${name}: it was a mess. You get only ${thousand}, and people talk about it.`);
    }
  }

  save(): SavedEvents {
    return { next: this.next && { ...this.next, ready: this.next.ready && [...this.next.ready] }, fame: this.fame, fireworks: this.fireworks, buzz: this.buzz, loud: this.loud };
  }

  restore({ next, fame, fireworks, buzz, loud }: SavedEvents): void {
    if (next && (!EVENTS[next.kind] || !Number.isFinite(next.week))) throw new Error('Broken event in the save');
    this.next = next ? { ...next } : null;
    this.fame = Number.isFinite(fame) ? fame : 0;
    this.fireworks = fireworks ?? null;
    this.buzz = Number.isFinite(buzz) ? buzz! : 0;
    this.loud = this.buzz > 0 && Number.isFinite(loud) ? loud! : BUZZ.draw;
  }
}

/** Weeks until an event, in words. */
export const inWeeks = (planned: Planned, weeks: number): string => {
  const left = planned.week - weeks;
  return left <= 0 ? 'this week' : left === 1 ? 'next week' : `in ${left} weeks`;
};
