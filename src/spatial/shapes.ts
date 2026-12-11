// Four solids, one per language group, so colour is never the only clue.
import { IcosahedronGeometry, LatheGeometry, SphereGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Group } from '../data';

export interface Solid {
  geometry: () => BufferGeometry;
  /** Collision radius and resting height at size 1. */
  collide: number;
  base: number;
  /** Directions that can face up when the solid rests. */
  faces: Vector3[];
  /** Flat drawing of the same solid for the legend and the text. */
  icon: string;
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z).normalize();

/** A softened octahedron: the surface |x|^p + |y|^p + |z|^p = size^p. */
function gem(p: number, size: number) {
  const geometry = new IcosahedronGeometry(1, 20);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const length = (Math.abs(point.x) ** p + Math.abs(point.y) ** p + Math.abs(point.z) ** p) ** (1 / p);
    point.multiplyScalar(size / length);
    position.setXYZ(i, point.x, point.y, point.z);
    const slope = (a: number) => Math.sign(a) * Math.abs(a) ** (p - 1);
    const n = new Vector3(slope(point.x), slope(point.y), slope(point.z)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** A short cylinder with soft edges. */
function drum(radius: number, half: number, round: number) {
  const profile: Vector2[] = [new Vector2(0, -half)];
  for (const [cx, cy, from] of [
    [radius - round, -half + round, -Math.PI / 2],
    [radius - round, half - round, 0],
  ]) {
    for (let i = 0; i <= 10; i++) {
      const a = from + (i / 10) * (Math.PI / 2);
      profile.push(new Vector2(cx + Math.cos(a) * round, cy + Math.sin(a) * round));
    }
  }
  profile.push(new Vector2(0, half));
  return new LatheGeometry(profile, 56);
}

const svg = (body: string) => `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">${body}</svg>`;

export const SOLIDS: Record<Group, Solid> = {
  js: {
    geometry: () => new SphereGeometry(1, 48, 32),
    collide: 1,
    base: 1,
    faces: [],
    icon: svg('<circle cx="10" cy="10" r="8"/><ellipse class="lit" cx="7.4" cy="7" rx="3" ry="2.4"/>'),
  },
  ts: {
    geometry: () => new RoundedBoxGeometry(1.68, 1.68, 1.68, 5, 0.34),
    collide: 1.04,
    base: 0.84,
    faces: [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)],
    icon: svg('<path d="M10 1.5 17.5 5.5v9L10 18.500 2.500 14.500v-9Z" stroke-linejoin="round"/><path class="lit" d="M10 2.500 16.500 6 10 9.500 3.500 6Z"/>'),
  },
  vue: {
    geometry: () => gem(1.34, 1.28),
    collide: 1.06,
    base: 0.98,
    faces: [v(1, 1, 1), v(1, 1, -1), v(1, -1, 1), v(1, -1, -1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, 1), v(-1, -1, -1)],
    icon: svg('<path d="M10 1 19 10l-9 9-9-9Z" stroke-linejoin="round"/><path class="lit" d="M10 2.500 10 10 2.500 10Z"/>'),
  },
  other: {
    geometry: () => drum(0.98, 0.76, 0.28),
    collide: 1,
    base: 0.76,
    faces: [v(0, 1, 0), v(0, -1, 0)],
    icon: svg('<path d="M2 6c0-6 16-6 16 0v8c0 6-16 6-16 0Z"/><ellipse class="lit" cx="10" cy="6" rx="7" ry="3.3"/>'),
  },
};
