/** The part of the world each map shows: two tiles of the map grid wide, around a middle. */
export const ZOOM = 13;
export const TILE = 256;
/** Pixels along one side of a map before it is made smaller. */
export const SIDE = TILE * 2;
/** Height points along one side. */
export const OUT = 256;

const pixels = TILE * 2 ** ZOOM;
export const pixelX = lon => ((lon + 180) / 360) * pixels;
export const pixelY = lat => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * pixels;
export const lonAt = x => (x / pixels) * 360 - 180;
export const latAt = y => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / pixels))) * 180) / Math.PI;

function place(lat, lon, village, snap = 1) {
  const left = Math.round(pixelX(lon) / snap) * snap - TILE;
  const top = Math.round(pixelY(lat) / snap) * snap - TILE;
  /** Width of the map in meters, between its outermost height points. */
  const size = (40075016.7 * Math.cos((lat * Math.PI) / 180) * 2 * (OUT - 1)) / pixels;
  const meters = size / (2 * (OUT - 1));
  return {
    left, top, size,
    /** Where the game's village stands. The same as in src/data/mountains.ts. */
    village,
    /** Meters from the north-west corner. */
    at: ({ lat, lon }) => [(pixelX(lon) - left - 1) * meters, (pixelY(lat) - top - 1) * meters],
  };
}

export const PLACES = {
  // Kopaonik's map starts exactly at a tile, as it always has, so saved resorts still fit.
  // `older` is OLD_VILLAGE in src/data/mountains.ts.
  kopaonik: { ...place(43.285, 20.815, [2200, 3900], TILE), older: [2003, 3005] },
  stmoritz: place(46.507, 9.823, [3800, 4300]),
  arosa: place(46.778, 9.658, [3400, 3400]),
  niseko: place(42.862, 140.68, [5500, 3300]),
};
