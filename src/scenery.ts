import * as THREE from 'three';
import type { City } from './data';
import { addBuilding } from './buildings';
import { Builder, LAYER } from './facades';
import { Landmarks } from './landmarks';
import { env } from './sky';
import { bakeLamps, grey, groundMaterial, leafMaterial, propMaterial, wallMaterial } from './materials';
import { Painter } from './paint';
import { Trees } from './trees';
import { leafTexture, leafyTree, Props } from './props';
import type { World } from './world';

export interface Quality { phone: boolean; view: number; near: number; hiTex: number; loTex: number; trees: number[]; treeMax: number[]; shadows: boolean; rich: boolean }
interface Square { i: number; j: number; ground: THREE.Mesh; buildings?: THREE.Mesh; cars?: THREE.InstancedMesh | null; still?: THREE.Mesh | null; tex: number; busy: boolean; detail: number }

/** Loads and drops 256 m squares of the city around the visitor. */
export class Scenery {
  readonly group = new THREE.Group();
  private squares = new Map<number, Square>();
  private painter: Painter;
  private wallMat: THREE.Material;
  private crownMat = leafMaterial(null);
  private leafMat = leafMaterial(leafTexture());
  private carMat = propMaterial(0.28, 0.25);
  private propMat = propMaterial(0.7);
  private props: Props;
  private blankPhoto = grey('#7d8a63');
  private blankMask = grey('#000');
  private byBuilding: number[][] = [];
  private treeAt: number[] = [];
  private marks: Landmarks;
  readonly trees: Trees;
  ready = false;

  constructor(private city: City, private world: World, private q: Quality, private anisotropy: number) {
    this.painter = new Painter(city);
    this.wallMat = wallMaterial(anisotropy, q.rich);
    this.props = new Props(city, world); this.blankPhoto.colorSpace = THREE.SRGBColorSpace;
    bakeLamps(city, (x, z) => world.ground(x, z));
    const n = city.nx * city.nz;
    for (let i = 0; i < n; i++) this.byBuilding.push([]);
    city.buildings.forEach((b, k) => {
      const i = Math.floor((b.p[0] / 10 - city.x0) / city.chunk), j = Math.floor((b.p[1] / 10 - city.z0) / city.chunk);
      if (i >= 0 && j >= 0 && i < city.nx && j < city.nz) this.byBuilding[j * city.nx + i].push(k);
    });
    // trees.bin is sorted by square
    const t = city.trees; let p = 0;
    for (let s = 0; s < n; s++) { this.treeAt.push(p); while (p < t.length / 3 && Math.floor(t[p * 3 + 1] / 10 / city.chunk) * city.nx + Math.floor(t[p * 3] / 10 / city.chunk) === s) p++; }
    this.treeAt.push(p);
    this.marks = new Landmarks(city, world, this.wallMat, q.shadows, q.view, env.night);
    this.group.add(this.fixed(), this.marks.group);
    this.trees = new Trees(city, world, this.treeAt, [leafyTree(), treeGeometry(4), treeGeometry(1)], [this.leafMat, this.crownMat, this.crownMat], q.trees, q.treeMax, q.shadows);
    this.group.add(this.trees.group);
  }

  /** Call every frame. Does at most one heavy job per call. */
  update(x: number, z: number, yaw: number, half: number) {
    this.trees.update(x, z, yaw, half, this.q.view * 0.85);
    this.marks.update(x, z, env.time.value);
    const c = this.city, R = this.q.view, want: [number, number, number, number][] = [], fx = Math.sin(yaw), fz = -Math.cos(yaw);
    for (let i = 0; i < c.nx; i++) for (let j = 0; j < c.nz; j++) {
      const x0 = c.x0 + i * c.chunk, z0 = c.z0 + j * c.chunk, dx = Math.max(x0 - x, 0, x - x0 - c.chunk), dz = Math.max(z0 - z, 0, z - z0 - c.chunk), d = Math.hypot(dx, dz);
      if (d < R) { // what lies ahead is loaded first
        const mx = x0 + c.chunk / 2 - x, mz = z0 + c.chunk / 2 - z, ahead = (mx * fx + mz * fz) / (Math.hypot(mx, mz) || 1); want.push([d, i, j, d * (ahead > 0.3 ? 1 : 2.2) + (ahead > 0.3 ? 0 : 60)]);
      }
      else if (d > R + 120) this.drop(j * c.nx + i);
    }
    want.sort((a, b) => a[3] - b[3]);
    let budget = 1, missing = 0;
    for (const [d, i, j] of want) {
      const k = j * c.nx + i; let s = this.squares.get(k);
      const detail = d < 420 ? 1 : 4;
      if (!s) {
        if (d < 200) missing++;
        if (!budget) continue;
        budget--; s = this.makeSquare(i, j, detail); this.squares.set(k, s);
      } else if (s.detail !== detail && budget) { budget--; s.ground.geometry.dispose(); s.ground.geometry = this.terrain(i, j, detail); s.detail = detail; }
      if (!s.buildings && budget) { budget--; this.makeBuildings(s); }
      if (budget && !this.trees.has(k) && d < R * 0.85) { budget--; this.trees.add(k); }
      const small = d < (this.q.phone ? 90 : 260);
      if (small && s.cars === undefined && budget) { budget--; this.makeProps(s); }
      if (s.cars) s.cars.visible = small; if (s.still) s.still.visible = small;
      const tex = d < this.q.near ? this.q.hiTex : d < 420 ? 512 : this.q.loTex;
      if (s.tex === 0 && d < 200) missing++;
      if (!s.busy && (s.tex < tex || s.tex > tex * 2)) this.repaint(s, tex);
    }
    if (!missing) this.ready = true;
  }

  private painting = 0;
  private async repaint(s: Square, size: number) {
    if (this.painting > 1) return;
    this.painting++; s.busy = true;
    try {
      const made = await this.painter.paint(s.i, s.j, size), tex = (cv: HTMLCanvasElement) => {
        const t = new THREE.CanvasTexture(cv); t.anisotropy = this.anisotropy;
        t.onUpdate = () => { cv.width = cv.height = 0; t.onUpdate = null; }; // the graphics card has it now; free the copy
        return t;
      };
      const m = s.ground.material as THREE.MeshStandardMaterial, photo = tex(made.photo), mask = tex(made.mask);
      photo.colorSpace = THREE.SRGBColorSpace;
      this.clear(m); m.map = photo; m.userData.mask.value = mask; s.tex = size;
    } finally { this.painting--; s.busy = false; }
  }

  private terrain(i: number, j: number, stride: number) {
    const c = this.city, n = c.chunk / c.step / stride, W = n + 1, step = c.step * stride, x0 = c.x0 + i * c.chunk, z0 = c.z0 + j * c.chunk;
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    const H = (a: number, b: number) => this.world.gridHeight(Math.min(Math.max(a, 0), c.cols - 1), Math.min(Math.max(b, 0), c.rows - 1));
    const gi = (i * c.chunk) / c.step, gj = (j * c.chunk) / c.step;
    const put = (a: number, b: number, drop: number) => {
      const p = gi + a * stride, q = gj + b * stride, nx = H(p - 1, q) - H(p + 1, q), nz = H(p, q - 1) - H(p, q + 1), l = Math.hypot(nx, 2 * c.step, nz);
      pos.push(x0 + a * step, H(p, q) - drop, z0 + b * step); nor.push(nx / l, (2 * c.step) / l, nz / l); uv.push(a / n, 1 - b / n);
    };
    for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) put(a, b, 0);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * W + a; idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); }
    const edge = (f: (t: number) => [number, number], flip: boolean) => { // skirt hides cracks between detail levels
      const s = pos.length / 3;
      for (let t = 0; t <= n; t++) { const [a, b] = f(t); put(a, b, 0); put(a, b, 6); }
      for (let t = 0; t < n; t++) { const k = s + t * 2; flip ? idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) : idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); }
    };
    edge((t) => [t, 0], false); edge((t) => [t, n], true); edge((t) => [0, t], true); edge((t) => [n, t], false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }

  private makeSquare(i: number, j: number, detail: number): Square {
    const ground = new THREE.Mesh(this.terrain(i, j, detail), groundMaterial(this.blankPhoto, this.blankMask));
    ground.receiveShadow = this.q.shadows;
    this.group.add(ground);
    return { i, j, ground, tex: 0, busy: false, detail };
  }
  private clear(m: THREE.MeshStandardMaterial) {
    if (m.map !== this.blankPhoto) m.map?.dispose();
    if (m.userData.mask.value !== this.blankMask) m.userData.mask.value.dispose();
  }
  private makeProps(s: Square) {
    const k = s.j * this.city.nx + s.i, g = this.props.still(k);
    s.cars = this.props.cars(k, this.carMat); s.still = g && new THREE.Mesh(g, this.propMat);
    for (const m of [s.cars, s.still]) if (m) { m.castShadow = m.receiveShadow = this.q.shadows; this.group.add(m); }
  }
  private makeBuildings(s: Square) {
    const b = new Builder();
    for (const k of this.byBuilding[s.j * this.city.nx + s.i]) if (!this.marks.skip.has(k)) addBuilding(b, this.city.buildings[k]);
    s.buildings = new THREE.Mesh(b.geometry(), this.wallMat);
    s.buildings.visible = b.pos.length > 0; s.buildings.castShadow = s.buildings.receiveShadow = this.q.shadows;
    this.group.add(s.buildings);
  }
  private drop(k: number) {
    const s = this.squares.get(k);
    if (!s || s.busy) return;
    const m = s.ground.material as THREE.MeshStandardMaterial;
    this.group.remove(s.ground); s.ground.geometry.dispose(); this.clear(m); m.dispose();
    if (s.cars) { this.group.remove(s.cars); s.cars.dispose(); }
    if (s.still) { this.group.remove(s.still); s.still.geometry.dispose(); }
    if (s.buildings) { this.group.remove(s.buildings); s.buildings.geometry.dispose(); }
    this.trees.drop(k);
    this.squares.delete(k);
  }

  /** Bridges, bus stops and hand-made landmarks. Small enough to keep loaded. */
  private fixed() {
    const b = new Builder(), w = this.world, c = this.city;
    for (const d of w.decks) {
      const L = Math.hypot(d.bx - d.ax, d.bz - d.az); if (L < 0.2) continue;
      const nx = -(d.bz - d.az) / L, nz = (d.bx - d.ax) / L, hw = d.w / 2, th = d.foot ? 0.4 : 0.9, P = (e: 0 | 1, s: number, y: number) => [(e ? d.bx : d.ax) + nx * s, (e ? d.by : d.ay) + y, (e ? d.bz : d.az) + nz * s];
      b.quad(P(0, -hw, 0.02), P(1, -hw, 0.02), P(1, hw, 0.02), P(0, hw, 0.02), [0, 1, 0], 1, L / 4, LAYER.plain, d.rail ? '#8a8178' : d.foot ? '#b5aca0' : '#66696d');
      b.quad(P(0, -hw, -th), P(1, -hw, -th), P(1, hw, -th), P(0, hw, -th), [0, -1, 0], 1, 1, LAYER.plain, '#a9a49b');
      for (const s of [-1, 1]) for (const f of [-1, 1]) b.quad(P(0, s * hw, -th), P(1, s * hw, -th), P(1, s * hw, 0.95), P(0, s * hw, 0.95), [nx * s * f, 0, nz * s * f], L / 3, 1, LAYER.plain, '#bdb7ac');
    }
    for (const s of c.stops) {
      const x = s.x / 10, z = s.z / 10, y = w.ground(x, z);
      b.box(x, y, z, 0.05, y + 2.7, 0.05, 0, '#6d7275'); b.box(x, y + 2.1, z, 0.32, y + 2.75, 0.04, 0.4, '#1f6fb5'); b.box(x, y + 2.25, z, 0.2, y + 2.6, 0.05, 0.4, '#ffffff');
    }
    this.solkanBridge(b);
    for (const l of c.walls) for (let i = 2; i < l.p.length; i += 2) {
      const ax = l.p[i - 2] / 10, az = l.p[i - 1] / 10, bx = l.p[i] / 10, bz = l.p[i + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < 0.2) continue;
      const x = (ax + bx) / 2, z = (az + bz) / 2, y = Math.min(w.ground(ax, az), w.ground(bx, bz)); b.box(x, y - 0.4, z, L / 2, Math.max(w.ground(ax, az), w.ground(bx, bz)) + l.h, 0.15, Math.atan2(bz - az, bx - ax), '#cfc8bb');
    }
    for (const l of c.border) for (let i = 2; i < l.length; i += 2) { // the border, as dashes on the ground
      const ax = l[i - 2] / 10, az = l[i - 1] / 10, dx = l[i] / 10 - ax, dz = l[i + 1] / 10 - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
      for (let s = 0; s + 1.4 < L; s += 2.3) { const P = (t: number, o: number) => { const x = ax + ux * t - uz * o, z = az + uz * t + ux * o; return [x, w.ground(x, z) + 0.035, z]; }; b.quad(P(s, -0.17), P(s + 1.4, -0.17), P(s + 1.4, 0.17), P(s, 0.17), [0, 1, 0], 1, 1, LAYER.plain, '#c2355a'); }
    }
    // Trg Evrope: round border marker in the middle of the square
    const { x: mx, z: mz } = c.places.find((q) => q.id === 'trg-evrope')!;
    let bx = mx, bz = mz, best = 1e9;
    for (const l of c.border) for (let i = 2; i < l.length; i += 2) for (let t = 0; t <= 1; t += 0.1) { const x = (l[i - 2] + t * (l[i] - l[i - 2])) / 10, z = (l[i - 1] + t * (l[i + 1] - l[i - 1])) / 10, d = Math.hypot(x - mx, z - mz); if (d < best) { best = d; bx = x; bz = z; } }
    const y = w.ground(bx, bz) + 0.05;
    for (const [r, col, h] of [[2.4, '#8f8a82', 0], [2.1, '#d9d2c4', 0.02], [0.9, '#c2355a', 0.04], [0.6, '#d9d2c4', 0.06]] as const)
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, e = ((i + 1) / 24) * 6.2832; b.tri([bx, y + h, bz], [bx + r * Math.cos(a), y + h, bz + r * Math.sin(a)], [bx + r * Math.cos(e), y + h, bz + r * Math.sin(e)], [0, 1, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, col); }
    const m = new THREE.Mesh(b.geometry(), this.wallMat);
    m.castShadow = m.receiveShadow = this.q.shadows;
    return m;
  }

  /** The 85 m stone arch, with smaller arches on both banks. */
  private solkanBridge(b: Builder) {
    const w = this.world, rail = w.decks.filter((d) => d.rail).sort((p, q) => q.ay - w.ground(q.ax, q.az) - (p.ay - w.ground(p.ax, p.az)))[0];
    if (!rail) return;
    const chain = w.decks.filter((d) => d.rail && Math.hypot(d.ax - rail.ax, d.az - rail.az) < 260), pts = chain.flatMap((d) => [[d.ax, d.ay, d.az], [d.bx, d.by, d.bz]]);
    let A = pts[0], B = pts[0], far = 0;
    for (const p of pts) for (const q of pts) { const d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (d > far) { far = d; A = p; B = q; } }
    const N = Math.round(far);
    /** Nearest spot on the slightly bent track to a point on the straight line A-B. */
    const at = (s: number) => {
      const sx = A[0] + ((B[0] - A[0]) * s) / far, sz = A[2] + ((B[2] - A[2]) * s) / far;
      let best = 1e9, r = { x: sx, z: sz, y: A[1] };
      for (const d of chain) {
        const ex = d.bx - d.ax, ez = d.bz - d.az, t = Math.min(1, Math.max(0, ((sx - d.ax) * ex + (sz - d.az) * ez) / (ex * ex + ez * ez || 1)));
        const x = d.ax + t * ex, z = d.az + t * ez, e = Math.hypot(x - sx, z - sz);
        if (e < best) { best = e; r = { x, z, y: d.ay + t * (d.by - d.ay) }; }
      }
      return r;
    };
    const line = Array.from({ length: N + 1 }, (_, s) => { const p = at(s); return { ...p, g: w.ground(p.x, p.z) }; });
    const low = Math.min(...line.map((p) => p.g)), river = line.map((p, s) => [p.g, s]).filter(([g]) => g < low + 1.5).map(([, s]) => s), mid = river.reduce((a, s) => a + s, 0) / river.length;
    const under = (s: number) => { // lowest stone at this point along the bridge
      const p = line[s], top = p.y - 0.9, d = Math.abs(s - mid);
      if (d < 42.5) { const R = (42.5 ** 2 + 21.8 ** 2) / (2 * 21.8); return top - 2.4 - (R - Math.sqrt(R * R - d * d)); }
      const u = ((d - 45) % 17) - 7.5; // 15 m opening, 2 m pier
      if (d > 45 && Math.abs(u) < 7 && top - p.g > 9) return top - 1.6 - (7 - Math.sqrt(49 - u * u));
      return p.g - 2;
    };
    const ux = (B[0] - A[0]) / far, uz = (B[2] - A[2]) / far, nx = -uz, nz = ux, hw = 3, stone = '#cfc6b4';
    for (let s = 0; s < N; s++) {
      const p = line[s], q = line[s + 1], a = under(s), e = under(s + 1), step = Math.abs(a - e) > 6, lo0 = step ? Math.max(a, e) : a, lo1 = step ? Math.max(a, e) : e;
      for (const k of [-1, 1]) b.quad([p.x + nx * hw * k, lo0, p.z + nz * hw * k], [q.x + nx * hw * k, lo1, q.z + nz * hw * k], [q.x + nx * hw * k, q.y, q.z + nz * hw * k], [p.x + nx * hw * k, p.y, p.z + nz * hw * k], [nx * k, 0, nz * k], 0.25, 2, LAYER.plain, stone);
      if (!step) b.quad([p.x - nx * hw, a, p.z - nz * hw], [q.x - nx * hw, e, q.z - nz * hw], [q.x + nx * hw, e, q.z + nz * hw], [p.x + nx * hw, a, p.z + nz * hw], [0, -1, 0], 1, 1, LAYER.plain, '#b3aa99');
      else for (const f of [-1, 1]) b.quad([p.x - nx * hw, Math.min(a, e), p.z - nz * hw], [p.x + nx * hw, Math.min(a, e), p.z + nz * hw], [p.x + nx * hw, Math.max(a, e), p.z + nz * hw], [p.x - nx * hw, Math.max(a, e), p.z - nz * hw], [ux * f, 0, uz * f], 1, 6, LAYER.plain, stone);
    }
  }
}

/** A crown of round lumps on a trunk. Far trees get a single one. */
function treeGeometry(lumps: number) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  // four overlapping lumps, shaded as one round crown
  for (const [cx, cy, cz, r, ry] of [[0, 0.76, 0, 0.36, 0.24], [0.2, 0.55, 0.08, 0.34, 0.23], [-0.18, 0.52, 0.14, 0.34, 0.22], [-0.02, 0.5, -0.2, 0.36, 0.24]].slice(0, lumps).map((l) => (lumps === 1 ? [0, 0.6, 0, 0.48, 0.42] : l))) {
    const p = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = cx + p.getX(i) * r, y = cy + p.getY(i) * ry, z = cz + p.getZ(i) * r, n = new THREE.Vector3(x, (y - 0.5) * 1.6, z).normalize(), s = 0.27 + 0.4 * Math.min(1, Math.max(0, (y - 0.28) / 0.6)) + 0.06 * Math.sin(i * 5.3 + cx * 40);
      pos.push(x, y, z); nor.push(n.x, n.y, n.z); col.push(s, s, s);
    }
  }
  if (lumps > 1) for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.2832, b = ((i + 1) / 5) * 6.2832, r = 0.035, q = [[a, 0], [b, 0.4], [b, 0], [a, 0], [a, 0.4], [b, 0.4]];
    for (const [t, y] of q) { pos.push(Math.cos(t) * r, y, Math.sin(t) * r); nor.push(Math.cos(t), 0, Math.sin(t)); col.push(0.55, 0.27, 0.5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
