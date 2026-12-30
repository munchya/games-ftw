import { SLEDGE, SLOPE_WIDTH } from '../data/slopes';
import { TRAIL } from '../data/trail';
import type { SlopeState } from './resort';

type Sized = Pick<SlopeState, 'length' | 'width' | 'use'>;

/** Meters of a slope of normal width each skier needs to feel free. */
const ROOM = 55;

/** Skiers who fit on a slope before it is full: twice as wide holds twice as many. */
export const fits = ({ length, width, use }: Sized): number => use === 'trail' ? length / TRAIL.room : (length / ROOM) * (width / (use === 'sledge' ? SLEDGE.width : SLOPE_WIDTH));

/** 0 is empty, 1 is full, and more is too crowded. */
export const fullness = (slope: Sized & Pick<SlopeState, 'skiers'>): number => slope.skiers / fits(slope);

/** How much guests mind the others: nothing up to half full, 1 when it is full, and up to 2. */
export const pressure = (slope: Sized & Pick<SlopeState, 'skiers'>): number => Math.min(2, Math.max(0, fullness(slope) * 2 - 1));
