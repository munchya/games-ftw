import * as THREE from 'three';
import type { PowderLine } from '../sim/powder';
import type { Terrain } from '../sim/terrain';
import { onGround, strip } from './strips';
import { dispose } from './world';

/** Tracks in the new snow, where groups left the slopes. */
export class PowderView {
  readonly group = new THREE.Group();
  private shown: readonly PowderLine[] = [];
  private models: { line: PowderLine; tracks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; steps: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null }[] = [];

  constructor(
    private readonly terrain: Terrain,
    private readonly map: THREE.Texture,
  ) {}

  update(lines: readonly PowderLine[], touring: ReadonlySet<number>): void {
    if (lines !== this.shown && (lines.length > 0 || this.shown.length > 0)) {
      this.shown = lines;
      this.clear();
      const white = new THREE.Color(0xffffff);
      const blue = new THREE.Color(0x7f98c4);
      const material = (map: THREE.Texture | null) => new THREE.MeshStandardMaterial({ ...onGround, map, roughness: 0.9, opacity: 0 });
      this.models = lines.map(line => {
        const rails = [-17, -10, 10, 17].map((offset, i) => ({ offset: () => offset, color: white, opacity: i % 3 === 0 ? 0 : 1 }));
        const tracks = new THREE.Mesh(strip(this.terrain, line.path, { rails, above: 1.2, fade: 60, texture: [40, 95] }), material(this.map));
        // Two thin lines where the group walks up, beside the way down.
        const steps = line.tour ? new THREE.Mesh(strip(this.terrain, line.path, { rails: [21, 23.5].map(offset => ({ offset: () => offset, color: blue, opacity: 0.8 })), above: 1.4, fade: 20 }), material(null)) : null;
        this.group.add(tracks, ...(steps ? [steps] : []));
        return { line, tracks, steps };
      });
    }
    for (const { line, tracks, steps } of this.models) {
      tracks.material.opacity = Math.min(0.9, line.tracks * 3);
      tracks.visible = line.tracks > 0.005;
      if (!steps) continue;
      steps.material.opacity = touring.has(line.id) ? 0.85 : Math.min(0.6, line.tracks * 3);
      steps.visible = steps.material.opacity > 0.01;
    }
  }

  clear(): void {
    for (const { tracks, steps } of this.models) {
      for (const mesh of [tracks, ...(steps ? [steps] : [])]) {
        mesh.material.dispose();
        dispose(mesh);
      }
    }
    this.models = [];
  }
}
