import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { COLS, MAP_IDS, ROWS } from '../src/data/maps';
import { trackOf } from '../src/sim/path';
import { PLACES } from '../src/view/places';
import { tilePads } from '../src/view/tiles';

test.each(MAP_IDS)('on %s exactly the tiles that can be built on have a pad', id => {
  const track = trackOf(id);
  const wanted: string[] = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (track.isBuildable(x, y)) wanted.push(`${x},${y}`);
  for (const layer of tilePads(track, PLACES[id].pads)) {
    const found = Array.from({ length: layer.count }, (_, i) => {
      const matrix = new Matrix4();
      layer.getMatrixAt(i, matrix);
      const at = new Vector3().setFromMatrixPosition(matrix);
      return `${at.x},${at.z}`;
    });
    expect(found).toEqual(wanted);
  }
});
