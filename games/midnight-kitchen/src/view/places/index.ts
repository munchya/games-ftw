import type { MapId } from '../../sim/types';
import type { Place } from './common';
import { fridge } from './fridge';
import { kitchen } from './kitchen';
import { picnic } from './picnic';

export const PLACES: Record<MapId, Place> = { kitchen, picnic, fridge };
