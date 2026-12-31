import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Look } from '../people/looks';
import { Riders } from './riders';
import { SCALE } from './world';

/** Radians a second that it turns by itself, and how long it waits after somebody turned it. */
const TURNS = 0.45;
const RESTS = 2.5;

/** The player's skier in a small picture, slowly turning around. Works only while it is `on`. */
export class Mirror {
  readonly node = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.001, 1);
  private riders: Riders | null = null;
  private frame = 0;
  private turn = Math.PI + 0.55;
  private rest = 0;
  private before = 0;

  constructor(private readonly look: () => Look) {
    this.node.setAttribute('role', 'img');
    this.node.setAttribute('aria-label', 'Your skier');
    this.node.addEventListener('pointerdown', e => this.node.setPointerCapture(e.pointerId));
    this.node.addEventListener('pointermove', e => {
      if (!e.buttons) return;
      this.turn += e.movementX * 0.012;
      this.rest = RESTS;
    });
  }

  /** Whether anybody can see it. */
  set on(on: boolean) {
    if (on === (this.frame > 0)) return;
    if (!on) {
      this.stop();
      return;
    }
    if (!this.renderer) this.start();
    this.before = performance.now();
    this.frame = requestAnimationFrame(this.draw);
  }

  private start(): void {
    const { scene } = this;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas: this.node, antialias: true, alpha: true }));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    const maker = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = maker.fromScene(room, 0.03).texture;
    scene.environmentIntensity = 0.32;
    room.dispose();
    maker.dispose();
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.3);
    sun.position.set(0.03, 0.05, -0.035);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -0.02, right: 0.02, top: 0.025, bottom: -0.02, near: 0.005, far: 0.15 });
    const snow = new THREE.Mesh(new THREE.CircleGeometry(1.35 * SCALE, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xeef4fc, roughness: 0.9 }));
    snow.receiveShadow = true;
    this.riders = new Riders(1);
    scene.add(sun, snow, ...this.riders.all);
    this.camera.position.set(0, 1.7 * SCALE, -5.3 * SCALE);
    this.camera.lookAt(0, 0.82 * SCALE, 0);
  }

  private readonly draw = (now: number): void => {
    if (!this.node.isConnected) return this.stop();
    this.frame = requestAnimationFrame(this.draw);
    const { renderer, riders, node, camera } = this;
    if (!renderer || !riders) return;
    const seconds = Math.min(0.1, (now - this.before) / 1000);
    this.before = now;
    this.rest = Math.max(0, this.rest - seconds);
    if (this.rest === 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.turn += TURNS * seconds;
    const { clientWidth: wide, clientHeight: high } = node;
    if (wide === 0 || high === 0) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(wide, high, false);
    camera.aspect = wide / high;
    camera.updateProjectionMatrix();
    riders.begin();
    riders.add(new THREE.Matrix4().makeRotationY(this.turn).scale(new THREE.Vector3(SCALE, SCALE, SCALE)), { gear: 'skis', low: 0.32, lean: 0, time: now / 2600 }, this.look());
    riders.end();
    renderer.render(this.scene, camera);
  };

  private stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
