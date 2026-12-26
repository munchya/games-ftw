import type { MountainId } from './mountains';
import arosa from './terrain/arosa.bin?url';
import arosaLand from './terrain/arosa-land.bin?url';
import arosaMap from './terrain/arosa-map.json?url';
import kopaonik from './terrain/kopaonik.bin?url';
import kopaonikLand from './terrain/kopaonik-land.bin?url';
import kopaonikMap from './terrain/kopaonik-map.json?url';
import niseko from './terrain/niseko.bin?url';
import nisekoLand from './terrain/niseko-land.bin?url';
import nisekoMap from './terrain/niseko-map.json?url';
import stmoritz from './terrain/stmoritz.bin?url';
import stmoritzLand from './terrain/stmoritz-land.bin?url';
import stmoritzMap from './terrain/stmoritz-map.json?url';

/** Where the browser finds each mountain. Only the one being played is loaded. */
export const FILES: Record<MountainId, { heights: string; land: string; map: string }> = {
  kopaonik: { heights: kopaonik, land: kopaonikLand, map: kopaonikMap },
  stmoritz: { heights: stmoritz, land: stmoritzLand, map: stmoritzMap },
  arosa: { heights: arosa, land: arosaLand, map: arosaMap },
  niseko: { heights: niseko, land: nisekoLand, map: nisekoMap },
};
