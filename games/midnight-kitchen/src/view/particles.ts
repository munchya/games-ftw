import * as THREE from 'three';

const GRAVITY = 9;

export interface Glow {
  at: THREE.Vector3;
  velocity?: THREE.Vector3;
  /** Values above 1 bloom. */
  color: THREE.Color;
  /** Fades to this on the way; the same color if left out. */
  toColor?: THREE.Color;
  /** Width in tiles, at the start and at the end. */
  size: [from: number, to: number];
  life: number;
  alpha?: number;
  /** Share of normal gravity; below zero it rises. */
  gravity?: number;
  /** How quickly it slows down. */
  drag?: number;
  /** 0 adds light, like fire; 1 covers what is behind it, like smoke. */
  solid?: number;
}

type LiveGlow = Required<Glow> & { age: number };

/** Soft round particles, all in one draw call: light, fire, steam and sparks. */
export class Glows {
  static readonly MAX = 1500;
  private live: LiveGlow[] = [];
  private readonly geometry = new THREE.BufferGeometry();
  private readonly spots = new Float32Array(Glows.MAX * 3);
  private readonly colors = new Float32Array(Glows.MAX * 4);
  private readonly shapes = new Float32Array(Glows.MAX * 2);
  readonly object: THREE.Points;

  constructor() {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.spots, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('tint', new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('shape', new THREE.BufferAttribute(this.shapes, 2).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    const pixels = { value: 1 };
    const look = new THREE.ShaderMaterial({
      uniforms: { pixels },
      vertexShader: `
        attribute vec4 tint;
        attribute vec2 shape;
        uniform float pixels;
        varying vec4 vTint;
        varying float vSolid;
        void main() {
          vTint = tint;
          vSolid = shape.y;
          vec4 seen = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * seen;
          gl_PointSize = shape.x * projectionMatrix[1][1] * pixels * 0.5 / -seen.z;
        }`,
      fragmentShader: `
        varying vec4 vTint;
        varying float vSolid;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.0, 1.0, d);
          // Light has a hot middle, smoke is even.
          a = mix(a * a, a, vSolid) * vTint.a;
          gl_FragColor = vec4(vTint.rgb * a, a * vSolid);
        }`,
      transparent: true,
      depthWrite: false,
      // The color already holds its alpha, so light and smoke can share one draw call.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.object = new THREE.Points(this.geometry, look);
    this.object.frustumCulled = false;
    this.object.renderOrder = 5;
    const size = new THREE.Vector2();
    this.object.onBeforeRender = renderer => {
      pixels.value = renderer.getDrawingBufferSize(size).y;
    };
  }

  get count(): number {
    return this.live.length;
  }

  add(glow: Glow): void {
    if (this.live.length >= Glows.MAX) this.live.shift();
    const { color } = glow;
    this.live.push({ velocity: new THREE.Vector3(), toColor: color, alpha: 1, gravity: 0, drag: 0, solid: 0, ...glow, at: glow.at.clone(), age: 0 });
  }

  clear(): void {
    this.live = [];
  }

  update(dt: number): void {
    this.live = this.live.filter(g => (g.age += dt) < g.life);
    const tint = new THREE.Color();
    this.live.forEach((g, i) => {
      const t = g.age / g.life;
      g.velocity.y -= GRAVITY * g.gravity * dt;
      g.velocity.multiplyScalar(Math.exp(-g.drag * dt));
      g.at.addScaledVector(g.velocity, dt);
      if (g.at.y < 0.06) {
        g.at.y = 0.06;
        g.velocity.y *= -0.35;
      }
      g.at.toArray(this.spots, i * 3);
      tint.lerpColors(g.color, g.toColor, t).toArray(this.colors, i * 4);
      // In quickly, out slowly.
      this.colors[i * 4 + 3] = g.alpha * Math.min(1, t * 12) * (1 - t) ** (g.solid > 0.5 ? 1.2 : 0.8);
      this.shapes[i * 2] = THREE.MathUtils.lerp(g.size[0], g.size[1], 1 - (1 - t) ** 2);
      this.shapes[i * 2 + 1] = g.solid;
    });
    this.geometry.setDrawRange(0, this.live.length);
    for (const name of ['position', 'tint', 'shape']) this.geometry.getAttribute(name).needsUpdate = true;
  }
}

interface Chunk {
  at: THREE.Vector3;
  velocity: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  size: number;
  age: number;
  life: number;
  color: THREE.Color;
}

/** Solid bits that fly, bounce on the counter and shrink away. */
export class Chunks {
  private live: Chunk[] = [];
  readonly object: THREE.InstancedMesh;

  constructor(
    geometry: THREE.BufferGeometry,
    look: THREE.Material,
    readonly max: number,
    private readonly bounce = 0.4,
  ) {
    this.object = new THREE.InstancedMesh(geometry, look, max);
    this.object.count = 0;
    this.object.frustumCulled = false;
    this.object.setColorAt(0, new THREE.Color());
  }

  get count(): number {
    return this.live.length;
  }

  /** Throws `count` of them up and outward from a point. */
  burst(at: THREE.Vector3, count: number, { color = 0xffffff, power = 1, size = 0.08, life = 0.5 } = {}): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.8 + Math.random() * 1.8) * power;
      this.live.push({
        at: at.clone(),
        velocity: new THREE.Vector3(Math.cos(angle) * speed, (1.5 + Math.random() * 2) * power, Math.sin(angle) * speed),
        axis: new THREE.Vector3().randomDirection(),
        spin: 6 + Math.random() * 12,
        size: size * (0.7 + Math.random() * 0.6),
        age: 0,
        life: life * (0.75 + Math.random() * 0.5),
        color: new THREE.Color(color),
      });
    }
    const extra = this.live.length - this.max;
    if (extra > 0) this.live.splice(0, extra);
  }

  clear(): void {
    this.live = [];
  }

  update(dt: number): void {
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    this.live = this.live.filter(c => (c.age += dt) < c.life);
    this.live.forEach((c, i) => {
      c.velocity.y -= GRAVITY * dt;
      c.at.addScaledVector(c.velocity, dt);
      const floor = 0.05 + c.size * 0.5;
      if (c.at.y < floor) {
        c.at.y = floor;
        c.velocity.y = Math.abs(c.velocity.y) * this.bounce;
        c.velocity.x *= 0.7;
        c.velocity.z *= 0.7;
        c.spin *= 0.6;
      }
      // Full size for most of its life, then gone quickly.
      const left = 1 - c.age / c.life;
      matrix.compose(c.at, turn.setFromAxisAngle(c.axis, c.age * c.spin), scale.setScalar(c.size * Math.min(1, left * 3)));
      this.object.setMatrixAt(i, matrix);
      this.object.setColorAt(i, c.color);
    });
    this.object.count = this.live.length;
    this.object.instanceMatrix.needsUpdate = true;
    this.object.instanceColor!.needsUpdate = true;
  }
}
