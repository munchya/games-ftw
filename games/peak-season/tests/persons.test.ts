import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lookFor } from '../src/people/looks';
import { solve } from '../src/people/pose';
import { detailAt, Persons } from '../src/people/persons';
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
  });

  it('keep the closest when there are too many', () => {
    const persons = new Persons(everyone, 90);
    persons.begin(new THREE.Vector3());
    // The farthest come first.
    for (let i = 99; i >= 0; i--) persons.add(at(i * 0.02), joints, lookFor(i));
    persons.end();
    expect([...persons.drawn].sort((a, b) => a - b)).toEqual(Array.from({ length: 90 }, (_, i) => i));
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
