import * as THREE from 'three';
import type { Place } from './data';
import { along, type Track, type World } from './world';

/** A taxi that drives itself. The visitor only chooses where. */
export class Taxi {
  readonly car = makeCar();
  private body = this.car.getObjectByName('cabin')!;
  private wheels = this.car.children.filter((c) => c.name === 'wheel');
  track: Track | null = null;
  target: Place | null = null;
  s = 0;
  speed = 0;
  boost = 1;
  heading = 0;
  private lean = 0; private dip = 0; private steer = 0;
  constructor(private world: World) { this.car.visible = false; }

  /** Next turn worth announcing, and how far away it is. */
  get next() { const t = this.track?.turns.find((q) => q.s > this.s + 2); return t ? { ...t, away: t.s - this.s } : null; }

  /** Returns false when no street leads there. */
  go(fromX: number, fromZ: number, to: Place) {
    const w = this.world, moving = this.car.visible, r = w.route(w.nearestTaxi(fromX, fromZ), w.nearestTaxi(to.x, to.z), moving ? this.heading : undefined);
    if (!r) return false;
    this.track = w.track(r); this.target = to; this.s = 0; this.speed = 0; this.lean = this.dip = this.steer = 0; this.car.visible = true;
    this.heading = this.aim(0); this.place();
    return true;
  }
  stop() { this.track = null; this.target = null; this.car.visible = false; this.speed = 0; }
  skip() { if (this.track) { this.s = Math.max(this.s, this.track.length - 40); this.speed = 5; this.heading = this.aim(this.s); this.place(); } }
  get arrived() { return !!this.track && this.s >= this.track.length - 0.15; }
  get minutesLeft() { return this.track ? Math.max(1, Math.ceil((this.track.length - this.s) / (8 * this.boost) / 60)) : 0; }
  lights(night: number) { const [w, r] = this.car.userData.lights as THREE.MeshStandardMaterial[]; w.emissiveIntensity = night * 5; r.emissiveIntensity = night * 3; }
  seat(inside: boolean) { this.body.visible = !inside; }

  update(dt: number) {
    const t = this.track;
    if (!t || this.arrived) { this.speed = 0; return; }
    const want = along(t, this.s).v;
    const before = this.speed; this.speed += Math.min(Math.max(want - this.speed, -4.5 * dt), 2.4 * dt);
    this.speed = Math.max(this.speed, 0.5);
    this.s = Math.min(t.length, this.s + this.speed * this.boost * dt);
    const old = this.heading, turn = this.aim(this.s) - old, ease = (r: number) => 1 - Math.exp(-dt * r);
    this.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease(14 * this.boost);
    // the body leans out of bends and dips when braking; the front wheels point where the car goes
    const rate = Math.atan2(Math.sin(this.heading - old), Math.cos(this.heading - old)) / Math.max(dt, 1e-3) / this.boost, ahead = this.aim(Math.min(t.length, this.s + 2.4)) - this.heading;
    this.lean += (Math.max(-0.05, Math.min(0.05, rate * this.speed * 0.016)) - this.lean) * ease(5); this.dip += (Math.max(-0.03, Math.min(0.03, ((this.speed - before) / Math.max(dt, 1e-3)) * 0.01)) - this.dip) * ease(4); this.steer += (Math.max(-0.55, Math.min(0.55, Math.atan2(Math.sin(ahead), Math.cos(ahead)) * 1.6)) - this.steer) * ease(8);
    this.place();
    for (const w of this.wheels) { w.rotation.x -= (this.speed * this.boost * dt) / 0.32; if (w.position.z < 0) w.rotation.y = -this.steer; }
  }
  /** Heading from the direction of travel a little ahead. 0 is north, clockwise. */
  private aim(s: number) {
    const t = this.track!, a = along(t, Math.max(0, s - 1.35)), b = along(t, Math.min(t.length, s + 1.35)); // back and front axle
    return Math.hypot(b.x - a.x, b.z - a.z) < 0.2 ? this.heading : Math.atan2(b.x - a.x, -(b.z - a.z));
  }
  private place() {
    const t = this.track!, p = along(t, this.s), f = along(t, Math.min(t.length, this.s + 2)), b = along(t, Math.max(0, this.s - 2)), d = Math.hypot(f.x - b.x, f.z - b.z);
    this.car.position.set(p.x, p.y + 0.04, p.z);
    this.car.rotation.set((d > 0.5 ? Math.atan2(f.y - b.y, d) : 0) + this.dip, -this.heading, this.lean, 'YXZ');
  }
}

function makeCar() {
  const g = new THREE.Group(), mat = (c: string, r = 0.35, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.15, emissive: e ? c : '#000', emissiveIntensity: 0 });
  const yellow = mat('#f4b81c'), glass = mat('#141c20', 0.06), black = mat('#24282a', 0.8), white = mat('#fff7df', 0.3, 1), red = mat('#b3262e', 0.3, 1);
  g.userData.lights = [white, red];
  const add = (m: THREE.Material, w: number, h: number, l: number, x: number, y: number, z: number, to: THREE.Object3D = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o; };
  const shape = (pts: number[][], w: number, m: THREE.Material, to: THREE.Object3D) => { // side profile (z forward, y up) pulled across the width
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), e = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), m);
    e.rotation.y = Math.PI / 2; e.position.x = -w / 2; e.castShadow = true; to.add(e);
  };
  shape([[-2.15, 0.35], [2.15, 0.35], [2.2, 0.72], [1.3, 0.9], [-1.95, 0.93], [-2.2, 0.8]], 1.7, yellow, g); // lower body; +z here becomes forward after the turn
  const cabin = new THREE.Group(); cabin.name = 'cabin'; g.add(cabin);
  shape([[-1.75, 0.92], [1.15, 0.9], [0.45, 1.42], [-1.15, 1.42]], 1.5, glass, cabin);
  shape([[-1.2, 1.42], [0.48, 1.42], [0.3, 1.49], [-1.05, 1.49]], 1.42, yellow, cabin);
  add(white, 0.62, 0.17, 0.22, 0, 1.64, 0.35, cabin); add(black, 0.5, 0.05, 0.16, 0, 1.54, 0.35, cabin);
  for (const x of [-0.62, 0.62]) { add(white, 0.36, 0.13, 0.06, x, 0.66, -2.23); add(red, 0.32, 0.12, 0.06, x, 0.72, 2.22); }
  add(black, 1.74, 0.16, 4.2, 0, 0.34, 0);
  for (const x of [-0.84, 0.84]) for (const z of [-1.35, 1.35]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateZ(Math.PI / 2), black), hub = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.1), mat('#c9ccc9'));
    w.name = 'wheel'; w.rotation.order = 'YXZ'; w.position.set(x, 0.33, z); w.add(hub); g.add(w);
  }
  return g;
}
