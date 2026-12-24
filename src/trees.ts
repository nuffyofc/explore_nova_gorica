import * as THREE from 'three';
import type { City } from './data';
import type { World } from './world';

/** Every tree of one city square, ready to copy into the pictures. */
interface Patch { m: Float32Array; c: Float32Array; x: Float32Array; z: Float32Array; n: number }

/**
 * Draws only the trees ahead of the visitor, in three levels of detail.
 * Forest outside the town keeps one tree in three, a little wider, so hills stay green for a third of the work.
 */
export class Trees {
  readonly group = new THREE.Group();
  private patches = new Map<number, Patch>();
  private levels: { mesh: THREE.InstancedMesh; to: number; max: number }[];
  private town: Uint8Array;
  private seen = { x: 1e9, z: 1e9, yaw: 9, n: -1 };
  constructor(private city: City, private world: World, private at: number[], geo: THREE.BufferGeometry[], mat: THREE.Material[], ranges: number[], max: number[], shadows: boolean) {
    this.levels = geo.map((g, i) => {
      const mesh = new THREE.InstancedMesh(g, mat[i], max[i]); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = shadows && i < 2; mesh.receiveShadow = shadows && i < 2;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max[i] * 3), 3); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); this.group.add(mesh);
      return { mesh, to: ranges[i], max: max[i] };
    });
    // which 32 m cells are near a house
    const W = (city.nx * city.chunk) / 32, H = (city.nz * city.chunk) / 32; this.town = new Uint8Array(W * H);
    for (const b of city.buildings) { const i = Math.floor((b.p[0] / 10 - city.x0) / 32), j = Math.floor((b.p[1] / 10 - city.z0) / 32); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (i + a >= 0 && j + c >= 0 && i + a < W && j + c < H) this.town[(j + c) * W + i + a] = 1; }
  }
  add(k: number) {
    const c = this.city, W = (c.nx * c.chunk) / 32, from = this.at[k], n = this.at[k + 1] - from, M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const out: Patch = { m: new Float32Array(n * 16), c: new Float32Array(n * 3), x: new Float32Array(n), z: new Float32Array(n), n: 0 };
    for (let o = 0; o < n; o++) {
      const a = (from + o) * 3, tx = c.trees[a] / 10, tz = c.trees[a + 1] / 10, home = this.town[Math.floor(tz / 32) * W + Math.floor(tx / 32)];
      if (!home && (o * 2654435761) >>> 0 > 0x55555555) continue;
      const x = tx + c.x0 + ((o * 37) % 10) / 10, z = tz + c.z0 + ((o * 53) % 10) / 10, h = c.trees[a + 2] / 10, w = Math.min(h * 0.62, 3 + h * 0.28) * (home ? 1 : 1.45);
      if ((home && this.world.insideBuilding(x, z)) || this.blocks(x, z)) continue;
      p.set(x, this.world.ground(x, z) - 0.2, z); s.set(w, h, w); q.setFromAxisAngle(up, o * 1.7); M.compose(p, q, s).toArray(out.m, out.n * 16);
      col.setHSL(0.24 + ((o * 29) % 17) / 260, 0.36 + ((o * 13) % 11) / 90, 0.33 + ((o * 7) % 13) / 90).toArray(out.c, out.n * 3); out.x[out.n] = x; out.z[out.n] = z; out.n++;
    }
    this.patches.set(k, out); this.seen.n = -1;
  }
  /** Trees standing between a viewpoint and its sight are left out, so the sight can be seen. */
  private blocks(x: number, z: number) {
    for (const p of this.city.places) if (p.view) {
      const [vx, vz] = p.view, dx = p.x - vx, dz = p.z - vz, L = Math.hypot(dx, dz), a = ((x - vx) * dx + (z - vz) * dz) / L, off = Math.abs((x - vx) * dz - (z - vz) * dx) / L;
      if (a > -4 && a < Math.min(L, 75) && off < 5 + a * 0.16) return true;
    }
    return false;
  }
  has(k: number) { return this.patches.has(k); }
  drop(k: number) { if (this.patches.delete(k)) this.seen.n = -1; }
  /** Refills when the visitor has moved or turned enough to matter. */
  update(x: number, z: number, yaw: number, half: number, reach: number) {
    const s = this.seen, turn = Math.abs(Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)));
    if (s.n === this.patches.size && Math.hypot(x - s.x, z - s.z) < 5 && turn < 0.16) return;
    Object.assign(s, { x, z, yaw, n: this.patches.size });
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), cos = Math.cos(Math.min(3.1, half + 0.26)), count = this.levels.map(() => 0), c = this.city;
    for (const [k, p] of this.patches) {
      const mx = c.x0 + ((k % c.nx) + 0.5) * c.chunk - x, mz = c.z0 + (Math.floor(k / c.nx) + 0.5) * c.chunk - z, md = Math.hypot(mx, mz);
      if (md > reach + 190 || (md > 330 && mx * fx + mz * fz < cos * md - 185)) continue; // the whole square is out of sight
      for (let i = 0; i < p.n; i++) {
        const dx = p.x[i] - x, dz = p.z[i] - z, d = Math.hypot(dx, dz);
        if (d > reach || (d > 45 && dx * fx + dz * fz < cos * d)) continue; // close ones stay: their shadows reach into view
        let l = 0; while (l < this.levels.length - 1 && (d > this.levels[l].to || count[l] >= this.levels[l].max)) l++;
        const L = this.levels[l], q = count[l]; if (q >= L.max) continue;
        (L.mesh.instanceMatrix.array as Float32Array).set(p.m.subarray(i * 16, i * 16 + 16), q * 16); (L.mesh.instanceColor!.array as Float32Array).set(p.c.subarray(i * 3, i * 3 + 3), q * 3); count[l]++;
      }
    }
    this.levels.forEach((L, l) => { L.mesh.count = count[l]; for (const [b, n] of [[L.mesh.instanceMatrix, 16], [L.mesh.instanceColor!, 3]] as const) { b.clearUpdateRanges(); b.addUpdateRange(0, count[l] * n); b.needsUpdate = true; } });
  }
  get drawn() { return this.levels.map((l) => l.mesh.count); }
}
