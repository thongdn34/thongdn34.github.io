// A small rigid-body solver for the studio. Bodies are position-based spheres
// (stable when stacked or crowded) that carry an orientation for the eye.
//
// Each step: apply gravity or a spring towards the body's target, move, push
// overlaps apart, then read the velocity back from how far the body really went.
// When everything is still, the world reports that it is asleep and the render
// loop stops.
import { Plane, Quaternion, Vector3 } from 'three';

export const STEP = 1 / 120;
const GRAVITY = 26;
const MAX_SPEED = 22;
/** Largest overlap removed per solver pass, so deep overlaps never explode. */
const MAX_PUSH = 0.03;
const ITERATIONS = 4;
const UP = new Vector3(0, 1, 0);

export class Body {
  readonly p = new Vector3();
  readonly v = new Vector3();
  readonly target = new Vector3();
  readonly q = new Quaternion();
  readonly w = new Vector3();

  size = 1;
  sizeTarget = 1;
  private sizeVelocity = 0;

  /** Floating bodies spring to their target in all three axes; others rest on the floor. */
  float = false;
  stiffness = 24;
  damping = 8;
  /** Dragged by the pointer. */
  held = false;
  /** Presented bodies shrug off their neighbours. */
  heavy = false;
  /** Seconds left of free flight after a throw, before the spring takes over again. */
  flight = 0;
  /** Seconds left of passing through neighbours, to reach a slot in a crowded column. */
  ghost = 0;
  /** How often this body has had to get past whatever blocked it. */
  hops = 0;
  grounded = false;
  /** Pressed against a neighbour in this step. */
  touching = false;

  private readonly previous = new Vector3();
  private readonly before = new Vector3();

  constructor(
    /** Collision radius and resting height of the centre, both for size 1. */
    private readonly collide: number,
    private readonly base: number,
    /** Local directions that may point up at rest. Empty for a sphere, which rolls. */
    readonly faces: Vector3[],
  ) {}

  get radius() {
    return this.size * this.collide;
  }

  get floorY() {
    return this.size * this.base;
  }

  /** Jump straight to the target, at rest. */
  place() {
    this.size = this.sizeTarget;
    this.sizeVelocity = 0;
    this.p.copy(this.target);
    if (!this.float) this.p.y = this.floorY;
    this.v.set(0, 0, 0);
    this.w.set(0, 0, 0);
    this.flight = 0;
    this.ghost = 0;
  }

  integrate(dt: number) {
    this.ghost = Math.max(0, this.ghost - dt);
    this.sizeVelocity += (190 * (this.sizeTarget - this.size) - 21 * this.sizeVelocity) * dt;
    this.size += this.sizeVelocity * dt;

    const { p, v, target } = this;
    if (this.held) {
      v.x += (700 * (target.x - p.x) - 52 * v.x) * dt;
      v.y += (700 * (target.y - p.y) - 52 * v.y) * dt;
      v.z += (700 * (target.z - p.z) - 52 * v.z) * dt;
    } else {
      this.flight = Math.max(0, this.flight - dt);
      const pull = Math.max(0, 1 - this.flight / 0.5);
      const k = this.stiffness * pull;
      const c = this.damping * pull + 0.15;
      v.x += (k * (target.x - p.x) - c * v.x) * dt;
      v.z += (k * (target.z - p.z) - c * v.z) * dt;
      const lift = this.float ? pull : 0;
      v.y += (lift * (this.stiffness * (target.y - p.y) - this.damping * v.y) - (1 - lift) * GRAVITY) * dt;
    }
    v.clampLength(0, MAX_SPEED);
    this.previous.copy(p);
    this.before.copy(v);
    p.addScaledVector(v, dt);
    this.grounded = false;
    this.touching = false;
  }

  /** Velocity from the distance actually covered, with a little bounce and friction. */
  finish(dt: number, walls: Plane[]) {
    const { p, v, before } = this;
    v.subVectors(p, this.previous).divideScalar(dt);

    if (this.grounded && before.y < -2.4) v.y = -before.y * 0.28;
    for (const wall of walls) {
      const into = before.dot(wall.normal);
      if (into < -2 && wall.distanceToPoint(p) < this.radius + 0.001) {
        v.addScaledVector(wall.normal, -into * 0.45 - v.dot(wall.normal));
      }
    }
    if (this.grounded) {
      v.x *= 1 - 1.4 * dt;
      v.z *= 1 - 1.4 * dt;
    }
    // Take the shimmer out of nearly-still contacts, without slowing free movement.
    if (!this.held && v.lengthSq() < (this.touching ? 0.09 : 0.004)) v.multiplyScalar(0.96);
    v.clampLength(0, MAX_SPEED);
  }

  spin(dt: number) {
    const { w } = this;
    const resting = !this.held && (this.grounded || (this.float && this.flight === 0));
    if (this.faces.length === 0) {
      if (this.grounded) w.set(this.v.z, 0, -this.v.x).divideScalar(this.radius);
      else w.multiplyScalar(1 - 2 * dt);
    } else if (resting) {
      // Gravity rights the solid onto whichever face is already closest to down.
      let best = -2;
      for (const face of this.faces) {
        direction.copy(face).applyQuaternion(this.q);
        if (direction.y > best) {
          best = direction.y;
          nearest.copy(direction);
        }
      }
      const angle = Math.acos(Math.min(1, best));
      axis.crossVectors(nearest, UP).setLength(angle);
      w.multiplyScalar(1 - 11 * dt).addScaledVector(axis, 90 * dt);
    } else {
      w.multiplyScalar(1 - 0.6 * dt);
    }
    const speed = w.length();
    if (speed < 1e-4) return;
    turn.setFromAxisAngle(axis.copy(w).divideScalar(speed), speed * dt);
    this.q.premultiply(turn).normalize();
  }

  get still() {
    // A rolling sphere's spin follows from its speed, so only the speed is checked.
    const turned = this.faces.length === 0 || this.w.lengthSq() < 0.02;
    return !this.held && turned && this.v.lengthSq() < 0.0025 && Math.abs(this.size - this.sizeTarget) < 0.004 && this.flight === 0;
  }
}

const direction = new Vector3();
const nearest = new Vector3();
const axis = new Vector3();
const turn = new Quaternion();
const normal = new Vector3();
const relative = new Vector3();

export class World {
  asleep = false;
  private quiet = 0;
  private awakeFor = 0;
  private nextHop = 0;
  private impacts: [Body, Body, number, number, number, number][] = [];

  /** Planes whose normals point into the room: the edges of the visible frame. */
  walls: Plane[] = [];
  back = -3;
  front = 1.5;

  constructor(readonly bodies: Body[]) {}

  wake() {
    this.asleep = false;
    this.quiet = 0;
    this.awakeFor = 0;
    this.nextHop = 1.8;
  }

  step(dt: number) {
    if (this.asleep) return;
    const bodies = this.bodies;
    for (const body of bodies) body.integrate(dt);

    this.impacts.length = 0;
    for (let pass = 0; pass < ITERATIONS; pass++) {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) this.separate(bodies[i], bodies[j], pass === 0);
      }
      for (const body of bodies) this.contain(body);
    }

    for (const body of bodies) body.finish(dt, this.walls);
    // Momentum carried through hard hits.
    for (const [a, b, nx, ny, nz, speed] of this.impacts) {
      normal.set(nx, ny, nz);
      const now = relative.subVectors(b.v, a.v).dot(normal);
      const change = -speed * 0.35 - now;
      if (change <= 0) continue;
      const wa = inverseMass(a);
      const wb = inverseMass(b);
      if (wa + wb === 0) continue;
      a.v.addScaledVector(normal, (-change * wa) / (wa + wb));
      b.v.addScaledVector(normal, (change * wb) / (wa + wb));
    }
    for (const body of bodies) body.spin(dt);

    this.rest(dt);
  }

  /** Run until still, without drawing. Used when motion is turned off. */
  settle() {
    this.wake();
    for (let i = 0; i < 1800 && !this.asleep; i++) this.step(STEP);
    this.asleep = true;
  }

  private rest(dt: number) {
    this.awakeFor += dt;
    const held = this.bodies.some((b) => b.held);
    // A pile that is still murmuring after a few seconds is damped until it stops.
    if (this.awakeFor > 5 && !held) {
      for (const body of this.bodies) {
        body.v.multiplyScalar(0.94);
        body.w.multiplyScalar(0.94);
      }
    }
    this.quiet = this.bodies.every((b) => b.still) ? this.quiet + 1 : 0;

    // Anything stuck behind a neighbour jumps over it, or, in mid-air, slips past it.
    const asleepSoon = this.quiet >= 30;
    if (!held && (asleepSoon || this.awakeFor > this.nextHop)) {
      this.nextHop = this.awakeFor + 1;
      let jumped = false;
      for (const body of this.bodies) {
        const { p, target, float } = body;
        if (body.heavy || body.flight > 0 || body.hops >= 4 || !(float || body.grounded)) continue;
        const off = Math.hypot(target.x - p.x, target.z - p.z, float ? target.y - p.y : 0);
        if (off <= (float ? 0.2 : Math.max(0.3, body.radius))) continue;
        body.hops++;
        if (float) body.ghost = 0.6;
        else body.v.y = 6.5;
        jumped = true;
      }
      if (jumped) {
        this.quiet = 0;
        return;
      }
    }
    if (!asleepSoon) return;
    for (const body of this.bodies) {
      body.v.set(0, 0, 0);
      body.w.set(0, 0, 0);
    }
    this.asleep = true;
  }

  private separate(a: Body, b: Body, first: boolean) {
    if (a.ghost > 0 || b.ghost > 0) return;
    const reach = a.radius + b.radius;
    const dx = b.p.x - a.p.x;
    const dy = b.p.y - a.p.y;
    const dz = b.p.z - a.p.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= reach * reach || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const nz = dz / d;
    const wa = inverseMass(a);
    const wb = inverseMass(b);
    if (wa + wb === 0) return;
    a.touching = b.touching = true;
    if (first) {
      const speed = (b.v.x - a.v.x) * nx + (b.v.y - a.v.y) * ny + (b.v.z - a.v.z) * nz;
      if (speed < -2) this.impacts.push([a, b, nx, ny, nz, speed]);
    }
    const push = Math.min(reach - d, MAX_PUSH) / (wa + wb);
    a.p.x -= nx * push * wa;
    a.p.y -= ny * push * wa;
    a.p.z -= nz * push * wa;
    b.p.x += nx * push * wb;
    b.p.y += ny * push * wb;
    b.p.z += nz * push * wb;
  }

  /** Floor, back and front of the stage, and the edges of the frame. Nothing escapes. */
  private contain(body: Body) {
    const { p } = body;
    const r = body.radius;
    for (const wall of this.walls) {
      const gap = wall.distanceToPoint(p) - r;
      if (gap < 0) p.addScaledVector(wall.normal, -gap);
    }
    p.z = Math.min(this.front, Math.max(this.back, p.z));
    // The tolerance is for resting bodies only: it would pin one whose spring lifts it.
    if (p.y <= body.floorY + (body.float ? 0 : 0.001)) {
      p.y = body.floorY;
      body.grounded = true;
    }
  }
}

function inverseMass(body: Body) {
  if (body.held) return 0;
  const m = body.size ** 3;
  return 1 / (body.heavy ? m * 40 : m);
}
