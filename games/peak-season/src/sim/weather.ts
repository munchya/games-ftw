import { seeded } from '../../../shared/random';
import type { ModeName } from '../data/money';
import { AVALANCHE, POWDER } from '../data/hazards';
import { CLIMATE, SKIES, type Sky, SNOW } from '../data/weather';

export interface SavedWeather {
  sky: Sky;
  left: number;
  snow: number;
  luck: number;
  fresh?: number;
  loose?: number;
}

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

export class Weather {
  sky: Sky = 'sunny';
  /** Snow on the ground in centimeters, around the middle of the resort. */
  snow = 0;
  /** Centimeters of new snow that is still good to ski off the slopes. */
  fresh = 0;
  /** Centimeters of new snow that hasn't settled and could slide. */
  loose = 0;
  /** Seconds until the weather changes. */
  private left = 25;
  private luck = 1;
  private readonly random: () => number;

  constructor(
    private readonly mode: ModeName,
    seed: number,
    /** Meters above the sea where `snow` is measured. */
    readonly level: number,
    /** Snowfall compared with an average mountain, and how much warmer or colder it is. */
    private readonly climate = { snow: 1, degrees: 0 },
  ) {
    this.random = seeded(seed + 77);
    this.startWinter();
  }

  startWinter(): void {
    const [low, high] = CLIMATE[this.mode].luck;
    this.luck = (low + this.random() * (high - low)) * this.climate.snow;
    this.snow = SNOW.start * this.luck;
    this.fresh = this.loose = 0;
  }

  /** Danger of avalanches, 1 to 5. */
  get danger(): number {
    return 1 + AVALANCHE.levels.filter(cm => this.loose >= cm).length;
  }

  get cold(): boolean {
    return this.degreesAt(this.level) < 0;
  }

  /** Colder higher up: about 0.65 degrees for each 100 m. */
  degreesAt(height: number): number {
    return SKIES[this.sky].degrees + this.climate.degrees - ((height - this.level) / 100) * 0.65;
  }

  /** There is more snow higher up. */
  depthAt(height: number): number {
    return this.snow * clamp(1 + (height - this.level) / 700, 0.3, 1.8);
  }

  /** Returns the new weather when it changes. */
  step(seconds: number): Sky | null {
    const { snow } = SKIES[this.sky];
    this.snow = clamp(this.snow + (snow > 0 ? snow * this.luck : snow) * seconds, 4, 240);
    const fallen = Math.max(0, snow) * this.luck * seconds;
    // Warm air ruins new snow quickly.
    this.fresh = (this.fresh + fallen) * Math.exp((-seconds * (this.sky === 'warm' ? 6 : 1)) / POWDER.lasts);
    // Where it always snows a lot, patrols know how to live with it.
    this.loose = (this.loose + fallen / this.climate.snow) * Math.exp((-seconds * (snow > 0 ? 0.4 : 1)) / AVALANCHE.settles);
    this.left -= seconds;
    if (this.left > 0) return null;
    const { chance } = CLIMATE[this.mode];
    // Never the same twice in a row, and no thaw right after a storm.
    const next = (Object.keys(chance) as Sky[]).filter(s => s !== this.sky && !(this.sky === 'storm' && s === 'warm'));
    let pick = this.random() * next.reduce((sum, s) => sum + chance[s], 0);
    this.sky = next.find(s => (pick -= chance[s]) < 0) ?? 'sunny';
    this.left = this.sky === 'storm' ? 9 + this.random() * 5 : 12 + this.random() * 14;
    return this.sky;
  }

  save(): SavedWeather {
    const { sky, left, snow, luck, fresh, loose } = this;
    return { sky, left, snow, luck, fresh, loose };
  }

  restore({ sky, left, snow, luck, fresh = 0, loose = 0 }: SavedWeather): void {
    if (!SKIES[sky] || ![left, snow, luck, fresh, loose].every(Number.isFinite)) throw new Error('Broken weather in the save');
    Object.assign(this, { sky, left, snow, luck, fresh, loose });
  }
}
