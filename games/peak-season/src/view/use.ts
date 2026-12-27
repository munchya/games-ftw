import * as THREE from 'three';
import type { Resort } from '../sim/resort';
import { ridden } from '../sim/usage';
import { busyColor } from '../ui/words';
import { onGround, strip } from './strips';

/** Paints each slope by how much it is skied, while the stats window is open. */
export class UseView {
  readonly group = new THREE.Group();
  private readonly paint = new THREE.MeshBasicMaterial({ ...onGround });
  private drawn = -Infinity;
  private key = '';

  constructor(private readonly resort: Resort) {}

  update(shown: boolean, now: number): void {
    this.group.visible = shown;
    if (!shown || now - this.drawn < 1000) return;
    this.drawn = now;
    const { slopes, terrain, version } = this.resort;
    const most = Math.max(1, ...slopes.map(ridden));
    // Small steps, so it is only painted again when something can be seen.
    const parts = slopes.map(s => Math.round((ridden(s) / most) * 20) / 20);
    const key = `${version}|${parts.join()}`;
    if (key === this.key) return;
    this.key = key;
    this.clear();
    slopes.forEach((slope, i) => {
      const color = new THREE.Color(busyColor(parts[i]));
      const half = slope.width / 2 - 2;
      const rails = [-half, 0, half].map(offset => ({ offset: () => offset, color, opacity: 0.85 }));
      const mesh = new THREE.Mesh(strip(terrain, slope.path, { rails, above: 2.2 }), this.paint);
      mesh.renderOrder = 3;
      this.group.add(mesh);
    });
  }

  private clear(): void {
    for (const mesh of this.group.children) (mesh as THREE.Mesh).geometry.dispose();
    this.group.clear();
  }

  dispose(): void {
    this.clear();
    this.paint.dispose();
    this.group.removeFromParent();
  }
}
