import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STUFF } from '../src/people/cloth';
import { lookFor } from '../src/people/looks';
import { solve } from '../src/people/pose';
import { detailAt, dress, Persons } from '../src/people/persons';
import { everyone } from './people';

const joints = solve({ gear: 'skis', low: 0.2, lean: 0 });
const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0).scale(new THREE.Vector3(0.01, 0.01, 0.01));

describe('Persons', () => {
  it('give everyone the same looks each time, and there is a mix of people', () => {
    const ids = Array.from({ length: 200 }, (_, i) => i);
    expect(lookFor(7)).toEqual(lookFor(7));
    expect(new Set(ids.map(i => lookFor(i).skin)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(ids.map(i => lookFor(i).style)).size).toBe(3);
    expect(new Set(ids.map(i => lookFor(i).body)).size).toBe(2);
    // Those who come together have ids next to each other, and still look different.
    expect(new Set([0, 1, 2].map(i => lookFor(i).jacket.getHex())).size).toBe(3);
  });

  it('do not flicker between details', () => {
    expect(detailAt(44, undefined)).toBe('near');
    expect(detailAt(47, 'near')).toBe('near');
    expect(detailAt(51, 'near')).toBe('middle');
    expect(detailAt(43, 'middle')).toBe('middle');
    expect(detailAt(39, 'middle')).toBe('near');
    // Everything is smaller than a pixel anyway.
    expect(detailAt(175, undefined)).toBe('map');
    expect(detailAt(165, 'map')).toBe('map');
    expect(detailAt(175, 'middle')).toBe('middle');
    expect(detailAt(145, 'map')).toBe('middle');
  });

  it('wear boots, a coat and a hat in winter, but no skis', () => {
    for (const detail of ['near', 'middle', 'map'] as const) {
      const { paint, index, position } = dress(everyone, 'woman', 'winter', detail);
      const stuffs = new Set(Array.from({ length: paint.length / 4 }, (_, i) => paint[i * 4 + 3]));
      for (const stuff of ['coat', 'hat', 'boot', 'scarf'] as const) expect(stuffs.has(STUFF[stuff])).toBe(true);
      expect(stuffs.has(STUFF.ski)).toBe(false);
      expect(index.length / 3).toBeLessThan({ near: 7000, middle: 2500, map: 900 }[detail]);
      expect(position.every(Number.isFinite)).toBe(true);
    }
  });

  it('race in a tight suit with a helmet, and without a jacket', () => {
    const { paint, index } = dress(everyone, 'man', 'race', 'you');
    const stuffs = new Set(Array.from({ length: paint.length / 4 }, (_, i) => paint[i * 4 + 3]));
    for (const stuff of ['raceTop', 'raceLegs', 'raceGloves', 'helmet', 'lens', 'boot', 'ski', 'pole'] as const) expect(stuffs.has(STUFF[stuff])).toBe(true);
    for (const stuff of ['jacket', 'trousers', 'suit', 'gloves', 'hat'] as const) expect(stuffs.has(STUFF[stuff])).toBe(false);
    expect(index.length / 3).toBeLessThan(60_000);
  });

  it('are as detailed as they look large', () => {
    // On the map people are drawn much larger, so they look as if they were closer.
    const persons = new Persons(everyone, 4, { outfit: 'winter' });
    persons.begin(new THREE.Vector3());
    persons.add(new THREE.Matrix4().makeTranslation(1, 0, 0).scale(new THREE.Vector3(0.06, 0.06, 0.06)), joints, lookFor(1));
    persons.end();
    const triangles = persons.meshes.filter(m => m.visible)[0].geometry.index!.count / 3;
    expect(triangles).toBeGreaterThan(2500);
  });

  it('keep the closest when there are too many', () => {
    const persons = new Persons(everyone, 90);
    persons.begin(new THREE.Vector3());
    // The farthest come first.
    for (let i = 99; i >= 0; i--) persons.add(at(i * 0.02), joints, lookFor(i));
    persons.end();
    expect([...persons.drawn].sort((a, b) => a - b)).toEqual(Array.from({ length: 90 }, (_, i) => i));
  });

  it('do not let people at the edge of the crowd come and go', () => {
    const persons = new Persons(everyone, 20);
    let before = new Set<number>();
    let changes = 0;
    for (let t = 0; t < 120; t++) {
      persons.begin(new THREE.Vector3());
      // All of them sway a little, the ones at the edge past each other.
      for (let i = 0; i < 26; i++) persons.add(at(0.6 + i * 0.01 + Math.sin(t * 0.4 + i * 2.1) * 0.02), joints, lookFor(i));
      persons.end();
      const now = new Set(persons.drawn);
      if (t) changes += [...now].filter(id => !before.has(id)).length;
      before = now;
    }
    expect(changes).toBe(0);
  });

  it('draw each person once, and nobody from the picture before', () => {
    const persons = new Persons(everyone, 10);
    const many = () => persons.meshes.reduce((sum, m) => sum + (m.visible ? (m.geometry as THREE.InstancedBufferGeometry).instanceCount : 0), 0);
    for (const count of [6, 2, 0]) {
      persons.begin(new THREE.Vector3());
      for (let i = 0; i < count; i++) persons.add(at(i * 0.3), joints, lookFor(i));
      persons.end();
      expect(many()).toBe(count);
    }
  });
});
