import { WIDTHS } from '../data/slopes';
import { WEAR } from '../data/weather';
import { CROWD } from '../data/guests';
import { fullness } from './crowding';
import type { Resort, SlopeState } from './resort';
import type { Ride } from './ride';

/** What can be done about something the player noticed on the way down. */
export type Fix = 'groom' | 'cannons' | 'wider';
export interface Tip {
  text: string;
  fix?: Fix;
  /** What that costs, in euros. */
  cost?: number;
}

/** Remembers how a slope felt under the player's own skis. */
export class Scout {
  private seconds = 0;
  private bumpy = 0;
  private soft = 0;
  private falls = 0;
  private met = 0;

  step({ ground, falls, fallen, air }: Ride, met: boolean, seconds: number): void {
    this.falls = falls;
    if (met) this.met++;
    if (air || fallen > 0) return;
    this.seconds += seconds;
    this.bumpy += ground.bumps * seconds;
    this.soft += (ground.soft > 0.3 ? 1 : 0) * seconds;
  }

  /** The most important things first, at most three. Empty after a ride that was too short to tell. */
  tips(resort: Resort, slope: SlopeState): Tip[] {
    if (this.seconds < 6) return [];
    const tips: Tip[] = [];
    const trail = slope.use === 'trail';
    const bumps = this.bumpy / this.seconds;
    const snow = resort.snowOn(slope);
    if (resort.cover(slope) < 0.8) {
      if (trail) tips.push({ text: `Only ${Math.round(snow)} cm of snow. I saw grass.` });
      else tips.push(slope.cannons ? { text: `Only ${Math.round(snow)} cm of snow at the bottom. The cannons need cold nights.` } : { text: `Only ${Math.round(snow)} cm of snow at the bottom. I saw grass.`, fix: 'cannons', cost: resort.cannonCost(slope) });
    }
    if (bumps > 0.22 && slope.worn > WEAR * 8) tips.push({ text: `Bumpy: ${Math.round(slope.worn * 100)}% of the smooth snow is gone.`, fix: 'groom', cost: resort.groomCost(slope) });
    const full = fullness(slope);
    if (trail && (full > 0.7 || this.met > 0)) tips.push({ text: full > 0.7 ? `Crowded: ${slope.skiers * CROWD.each} people on this trail. Another one would help.` : 'I ran into somebody. There is room to pass in the middle.' });
    else if (full > 0.7 || this.met > 0) {
      const wider = full > 0.4 && slope.use !== 'sledge' && slope.width < WIDTHS.max;
      const lost = wider && (slope.best || slope.show) ? ' On a wider slope your records start again.' : '';
      tips.push({ text: (full > 0.7 ? `Crowded: ${slope.skiers * CROWD.each} people on this slope.` : 'Somebody was in my way. Guests will feel that, too.') + lost, ...(wider ? { fix: 'wider' as const, cost: resort.widthCost(slope, slope.width + WIDTHS.step) } : {}) });
    }
    const end = slope.path[slope.path.length - 1];
    const lift = trail ? undefined : resort.lifts.filter(l => Math.hypot(l.bottom.x - end.x, l.bottom.z - end.z) < 400).sort((a, b) => resort.waitSeconds(b) - resort.waitSeconds(a))[0];
    if (lift?.broken != null) tips.push({ text: `${lift.name} at the bottom has stopped.` });
    else if (lift && resort.waitSeconds(lift) > 14) tips.push({ text: `Long queue at ${lift.name}: ${lift.queue.length * CROWD.each} people. A faster lift would help.` });
    if (this.falls > 0 && resort.patrolled < 1) tips.push({ text: 'I fell, and ski patrol was far away. Not every slope is watched.' });
    if (tips.length === 0 && trail) tips.push({ text: 'Fresh tracks and plenty of room. Nothing to fix here.' });
    if (tips.length === 0) tips.push({ text: this.soft / this.seconds > 0.4 ? 'Deep, fresh snow next to the slope. What a morning!' : 'Smooth snow and plenty of room. Nothing to fix here.' });
    return tips.slice(0, 3);
  }
}
