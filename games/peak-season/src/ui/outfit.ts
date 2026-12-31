import { Color } from 'three';
import { SHELLS, SUITS } from '../data/suits';
import { type Look, player } from '../people/looks';
import type { Gear } from '../view/ride';
import { putOn } from '../view/suits';
import type { Liked } from './storage';

/** What the player wears, with everything they chose. On skis that is a race suit, unless they like the jacket better. */
export function dressed({ ski, board, nordic, suit, shell }: Liked, gear: Gear, more: { bib?: number; long?: number } = {}): Look {
  const trail = gear === 'nordic';
  const race = gear === 'skis' ? SUITS[suit] : undefined;
  if (race) putOn(race);
  const { color, glitter } = SHELLS[shell];
  return player({
    ski: trail ? nordic : ski, board, nordic: trail, helmet: new Color(trail ? 0xf7f9fc : color), style: glitter && !trail ? 10 : 0,
    // The number would cover the picture on the suit.
    ...(race ? { race: true, long: more.long, pole: new Color(0x1a1c22) } : more),
  });
}
