import * as THREE from 'three';
import type { City } from './data';
import { Builder, LAYER } from './facades';
import type { World } from './world';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const GLOW = new THREE.Color(4, 4, 4); // brighter than any paint: the material lights these parts at night
const PAINT = ['#f2f2f0', '#e4e5e6', '#b9bdc0', '#8b9094', '#4d5357', '#23272a', '#1a1c1e', '#8f1d22', '#20406e', '#31597a', '#5d6b58', '#a48f73'];

/** Splits a flat [x, z, heading, ...] list into city squares, in metres. */
export function bySquare(c: City, list: number[], n: number) {
  const out: number[][] = Array.from({ length: c.nx * c.nz }, () => []);
  for (let i = 0; i < list.length; i += n) {
    const x = list[i] / 10, z = list[i + 1] / 10, a = Math.floor((x - c.x0) / c.chunk), b = Math.floor((z - c.z0) / c.chunk);
    if (a >= 0 && b >= 0 && a < c.nx && b < c.nz) out[b * c.nx + a].push(x, z, ...list.slice(i + 2, i + n));
  }
  return out;
}

export class Props {
  private at: Record<keyof City['props'], number[][]>;
  private car = carGeometry();
  constructor(city: City, private world: World) {
    this.at = Object.fromEntries(Object.entries(city.props).map(([k, v]) => [k, bySquare(city, v, k === 'lamps' ? 4 : 3)])) as Props['at'];
  }

  cars(square: number, mat: THREE.Material) {
    const l = this.at.cars[square], n = l.length / 3;
    if (!n) return null;
    const m = new THREE.InstancedMesh(this.car, mat, n), M = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = l[i * 3], z = l[i * 3 + 1], h = (l[i * 3 + 2] * Math.PI) / 180, r = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1, sx = Math.sin(h), sz = -Math.cos(h);
      const f = this.world.ground(x + sx * 1.5, z + sz * 1.5), b = this.world.ground(x - sx * 1.5, z - sz * 1.5);
      e.set(Math.atan2(f - b, 3), -h, 0); p.set(x, (f + b) / 2 + 0.02, z); const k = 0.94 + r * 0.1; s.set(k, k * (r > 0.75 ? 1.12 : 1), k * (r < 0.3 ? 0.9 : 1.02));
      m.setMatrixAt(i, M.compose(p, q.setFromEuler(e), s)); m.setColorAt(i, c.set(PAINT[Math.floor(r * 997) % PAINT.length]));
    }
    m.computeBoundingSphere();
    return m;
  }

  /** Lamps, benches, bins, racks: few and small, so one mesh per square. */
  still(square: number) {
    const b = new Builder(), each = (k: keyof City['props'], n: number, f: (x: number, y: number, z: number, turn: number, extra: number) => void) => {
      const l = this.at[k][square]; for (let i = 0; i < l.length; i += n) f(l[i], this.world.ground(l[i], l[i + 1]), l[i + 1], (l[i + 2] * Math.PI) / 180, l[i + 3]);
    };
    each('lamps', 4, (x, y, z, h, foot) => {
      const u = Math.sin(h), v = -Math.cos(h);
      if (foot) { tube(b, x, z, y, y + 3.9, 0.06, '#3c4347'); tube(b, x, z, y + 3.9, y + 4.25, 0.17, GLOW); tube(b, x, z, y + 4.25, y + 4.33, 0.3, '#3c4347'); return; }
      tube(b, x, z, y, y + 0.9, 0.11, '#7e8587'); tube(b, x, z, y + 0.9, y + 7.4, 0.07, '#7e8587');
      b.box(x + u * 0.7, y + 7.3, z + v * 0.7, 0.04, y + 7.4, 0.75, h, '#7e8587'); b.box(x + u * 1.6, y + 7.27, z + v * 1.6, 0.15, y + 7.42, 0.38, h, '#5c6265');
      const P = (s: number, t: number) => [x + u * (1.6 + t) + v * s, y + 7.26, z + v * (1.6 + t) - u * s];
      b.quad(P(-0.12, -0.3), P(0.12, -0.3), P(0.12, 0.3), P(-0.12, 0.3), [0, -1, 0], 1, 1, LAYER.plain, GLOW);
    });
    each('bench', 3, (x, y, z, h) => {
      const at = (s: number, f: number): [number, number] => [x + Math.cos(h) * s + Math.sin(h) * f, z + Math.sin(h) * s - Math.cos(h) * f];
      for (const s of [-0.65, 0.65]) { const [a, c] = at(s, 0); b.box(a, y, c, 0.04, y + 0.42, 0.2, h, '#3f4548'); const [d, e] = at(s, -0.22); b.box(d, y, e, 0.03, y + 0.85, 0.03, h, '#3f4548'); }
      for (const f of [-0.14, 0, 0.14]) { const [a, c] = at(0, f); b.box(a, y + 0.42, c, 0.85, y + 0.46, 0.055, h, '#8a5f3a'); }
      for (const k of [0.58, 0.74]) { const [a, c] = at(0, -0.2); b.box(a, y + k, c, 0.85, y + k + 0.1, 0.02, h, '#8a5f3a'); }
    });
    each('waste_basket', 3, (x, y, z) => { tube(b, x, z, y + 0.2, y + 0.85, 0.2, '#3f5a49'); tube(b, x, z, y, y + 0.2, 0.05, '#3c4347'); tube(b, x, z, y + 0.85, y + 0.9, 0.23, '#2c3a33'); });
    each('recycling', 3, (x, y, z, h) => ['#2f6db0', '#d9b21f', '#3c7d48'].forEach((c, i) => { const s = (i - 1) * 1.45, a = x + Math.cos(h) * s, d = z + Math.sin(h) * s; b.box(a, y + 0.1, d, 0.62, y + 1.2, 0.5, h, '#6d7477'); b.box(a, y + 1.2, d, 0.65, y + 1.34, 0.53, h, c); }));
    for (const k of ['bicycle_parking', 'bicycle_rental'] as const) each(k, 3, (x, y, z, h) => {
      for (let i = -2; i <= 2; i++) { const a = x + Math.cos(h) * i * 0.8, c = z + Math.sin(h) * i * 0.8, u = Math.sin(h) * 0.35, v = -Math.cos(h) * 0.35; tube(b, a - u, c - v, y, y + 0.8, 0.025, '#9aa1a4'); tube(b, a + u, c + v, y, y + 0.8, 0.025, '#9aa1a4'); b.box(a, y + 0.77, c, 0.025, y + 0.82, 0.37, h, '#9aa1a4'); }
      if (k === 'bicycle_rental') { const a = x + Math.cos(h) * 2.6, c = z + Math.sin(h) * 2.6; b.box(a, y, c, 0.28, y + 1.9, 0.1, h, '#2a6f58'); b.box(a, y + 1.1, c, 0.2, y + 1.7, 0.11, h, '#eef0ec'); }
    });
    each('fountain', 3, (x, y, z) => { tube(b, x, z, y, y + 0.5, 2.6, '#c9c3b6', 20); tube(b, x, z, y + 0.4, y + 0.51, 2.3, '#3b6d74', 20); tube(b, x, z, y, y + 1.3, 0.3, '#c9c3b6', 10); tube(b, x, z, y + 1.3, y + 1.45, 0.8, '#c9c3b6', 12); });
    return b.pos.length ? b.geometry() : null;
  }
}

export function tube(b: Builder, x: number, z: number, lo: number, hi: number, r: number, color: string | THREE.Color, sides = 7, top = r, layer: number = LAYER.plain) {
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * 6.28319, e = ((i + 1) / sides) * 6.28319, m = (a + e) / 2, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), s = (r - top) / Math.max(0.01, hi - lo), l = Math.hypot(1, s);
    b.quad([x + ca * r, lo, z + sa * r], [x + ce * r, lo, z + se * r], [x + ce * top, hi, z + se * top], [x + ca * top, hi, z + sa * top], [Math.cos(m) / l, s / l, Math.sin(m) / l], 1, 1, layer, color);
    if (top > 0.02) b.tri([x, hi, z], [x + ca * top, hi, z + sa * top], [x + ce * top, hi, z + se * top], [0, 1, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, color);
  }
}

/** Parked car, nose towards -z. White parts take the paint colour. */
function carGeometry() {
  const b = new Builder(), W = '#ffffff', G = '#1c2327', K = '#17191a';
  const flip = (p: number[]) => [-p[0], p[1], p[2]];
  const both = (a: number[], c: number[], d: number[], e: number[], n: number[], col: string) => { b.quad(a, c, d, e, n, 1, 1, LAYER.plain, col); b.quad(flip(a), flip(c), flip(d), flip(e), [-n[0], n[1], n[2]], 1, 1, LAYER.plain, col); };
  const st = [[-2.12, 0.6, 0.7], [-1.95, 0.8, 0.82], [-1.05, 0.93, 0.88], [1.5, 0.98, 0.88], [1.98, 0.92, 0.84], [2.12, 0.62, 0.74]]; // z, bonnet height, half width
  for (let i = 0; i < st.length - 1; i++) {
    const [z0, y0, w0] = st[i], [z1, y1, w1] = st[i + 1], L = Math.hypot(z1 - z0, y1 - y0), n = [0, (z1 - z0) / L, -(y1 - y0) / L], out = [0.97, 0.1, ((w0 - w1) / (z1 - z0)) * 0.9];
    both([w0, 0.24, z0], [w1, 0.24, z1], [w1, 0.58, z1], [w0, 0.58, z0], [0.98, -0.12, out[2]], W);
    both([w0, 0.58, z0], [w1, 0.58, z1], [w1 * 0.93, y1, z1], [w0 * 0.93, y0, z0], [0.95, 0.3, out[2]], W);
    b.quad([-w0 * 0.93, y0, z0], [w0 * 0.93, y0, z0], [w1 * 0.93, y1, z1], [-w1 * 0.93, y1, z1], n, 1, 1, LAYER.plain, W);
  }
  for (const [z, w, y, s] of [[-2.12, 0.7, 0.6, -1], [2.12, 0.74, 0.62, 1]]) {
    b.quad([-w, 0.24, z], [w, 0.24, z], [w, y, z], [-w, y, z], [0, 0, s], 1, 1, LAYER.plain, W);
    b.quad([-0.45, 0.27, z + s * 0.01], [0.45, 0.27, z + s * 0.01], [0.45, 0.42, z + s * 0.01], [-0.45, 0.42, z + s * 0.01], [0, 0, s], 1, 1, LAYER.plain, K);
    both([0.42, 0.5, z + s * 0.01], [w - 0.02, 0.5, z + s * 0.01], [w - 0.02, y - 0.01, z + s * 0.01], [0.42, y - 0.01, z + s * 0.01], [0, 0, s], s < 0 ? '#e8edf0' : '#8c1518');
  }
  // glasshouse: windows with painted pillars and roof
  const f0 = [0.76, 0.93, -1.02], f1 = [0.6, 1.4, -0.22], r1 = [0.6, 1.42, 1.0], r0 = [0.76, 0.97, 1.72];
  const mid = (p: number[], q: number[], t: number) => p.map((v, i) => v + (q[i] - v) * t);
  both(f0, r0, r1, f1, [0.94, 0.33, 0], G);
  const c0 = mid(f0, r0, 0.5), c1 = mid(f1, r1, 0.42), o = (p: number[], z: number) => [p[0] + 0.012, p[1], p[2] + z];
  both(o(c0, -0.05), o(c0, 0.05), o(c1, 0.05), o(c1, -0.05), [0.94, 0.33, 0], K); both(o(f0, 0), o(f0, 0.1), o(f1, 0.1), o(f1, 0), [0.94, 0.33, 0], W); both(o(r0, -0.3), o(r0, 0), o(r1, 0), o(r1, -0.16), [0.94, 0.33, 0], W);
  b.quad(flip(f0), f0, f1, flip(f1), [0, 0.86, -0.5], 1, 1, LAYER.plain, G); b.quad(flip(r0), r0, r1, flip(r1), [0, 0.85, 0.52], 1, 1, LAYER.plain, G);
  b.quad(flip(f1), f1, [0.57, 1.47, 0.4], [-0.57, 1.47, 0.4], [0, 1, -0.1], 1, 1, LAYER.plain, W); b.quad(flip(r1), r1, [0.57, 1.47, 0.4], [-0.57, 1.47, 0.4], [0, 1, 0.08], 1, 1, LAYER.plain, W);
  both(f1, r1, [0.57, 1.47, 0.4], [0.57, 1.47, 0.4], [0.7, 0.7, 0], W);
  for (const x of [-1, 1]) for (const z of [-1.32, 1.32]) for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.28319, e = ((i + 1) / 10) * 6.28319, P = (t: number, r: number, q: number) => [x * q, 0.32 + Math.sin(t) * r, z + Math.cos(t) * r];
    b.tri(P(0, 0, 0.9), P(a, 0.32, 0.9), P(e, 0.32, 0.9), [x, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, K); b.tri(P(0, 0, 0.91), P(a, 0.2, 0.91), P(e, 0.2, 0.91), [x, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, i % 2 ? '#8d9294' : '#565b5e');
    b.quad(P(a, 0.32, 0.9), P(e, 0.32, 0.9), P(e, 0.32, 0.7), P(a, 0.32, 0.7), [0, Math.sin(a), Math.cos(a)], 1, 1, LAYER.plain, K);
  }
  b.quad([-0.8, 0.24, -2], [0.8, 0.24, -2], [0.8, 0.24, 2], [-0.8, 0.24, 2], [0, -1, 0], 1, 1, LAYER.plain, K);
  const g = toCreasedNormals(b.geometry(), 0.75); g.computeBoundingSphere();
  return g;
}

/** Leaf clusters on flat cards, lit as one round crown. Cheap enough for whole avenues. */
export function leafyTree() {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], n = 34;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996, k = i % 3 === 0 ? 0.55 : 0.86, c = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const o = new THREE.Vector3(c.x * 0.36 * k, 0.62 + c.y * 0.27 * k, c.z * 0.36 * k), face = c.clone().add(new THREE.Vector3(Math.sin(i * 7.1), Math.sin(i * 3.7) * 0.6, Math.cos(i * 5.3)).multiplyScalar(0.7)).normalize();
    const u = new THREE.Vector3(0, 1, 0).cross(face).normalize(), v = face.clone().cross(u), s = 0.25 + 0.05 * Math.sin(i * 9.1);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [p, t] of q) {
      const w = o.clone().addScaledVector(u, p * s).addScaledVector(v, t * s * 0.8), m = w.clone().sub(new THREE.Vector3(0, 0.55, 0)); m.y *= 1.3; m.normalize();
      const shade = (0.42 + 0.58 * Math.min(1, Math.max(0, (w.y - 0.3) / 0.55))) * (k < 0.6 ? 0.6 : 1);
      pos.push(w.x, w.y, w.z); nor.push(m.x, m.y, m.z); col.push(shade, shade, shade); uv.push(0.1 + 0.45 * (p + 1), 0.1 + 0.45 * (t + 1));
    }
  }
  const trunk = (x0: number, z0: number, y0: number, x1: number, z1: number, y1: number, r0: number, r1: number) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832;
      for (const [t, e] of [[a, 0], [b, 1], [b, 0], [a, 0], [a, 1], [b, 1]]) { const r = e ? r1 : r0; pos.push((e ? x1 : x0) + Math.cos(t) * r, e ? y1 : y0, (e ? z1 : z0) + Math.sin(t) * r); nor.push(Math.cos(t), 0, Math.sin(t)); col.push(1.05, 0.52, 1.0); uv.push(0.02, 0.02); }
    }
  };
  trunk(0, 0, 0, 0.01, 0, 0.45, 0.042, 0.026); trunk(0.01, 0, 0.36, 0.16, 0.06, 0.62, 0.02, 0.008); trunk(0, 0, 0.4, -0.14, 0.09, 0.66, 0.02, 0.008); trunk(0.01, 0, 0.42, 0.02, -0.15, 0.7, 0.02, 0.008);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
export function leafTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!; let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, S, S); g.clearRect(0, 0, S, S - 24); g.clearRect(24, 0, S, S);
  for (let i = 0; i < 190; i++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 92, l = 9 + rnd() * 8, v = 130 + (i / 190) * 100 + rnd() * 25;
    g.save(); g.translate(141 + Math.cos(a) * d, 115 + Math.sin(a) * d); g.rotate(rnd() * 6.283); g.fillStyle = `rgb(${v},${v},${v * 0.86})`;
    g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.75, l, 0); g.quadraticCurveTo(0, l * 0.75, -l, 0); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
