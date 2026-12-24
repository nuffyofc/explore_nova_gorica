import type { City, Way } from './data';

export interface Deck { ax: number; ay: number; az: number; bx: number; by: number; bz: number; w: number; rail: boolean; foot: boolean }
const CELL = 16;
const key = (i: number, j: number) => i * 4096 + j;

/** Everything that is about where things are, with no drawing: heights, walls, bridges, street names, taxi routes. */
export class World {
  decks: Deck[] = [];
  private walls = new Map<number, number[]>();
  private inCell = new Map<number, number[]>();
  private deckCell = new Map<number, Deck[]>();
  private nameCell = new Map<number, [number, number, number, number, string][]>();
  private adj = new Map<number, [number, number, boolean][]>();
  private lane = new Map<number, { side: number; limit: number; name: string }>();
  nodeY = new Map<number, number>();
  taxi: Set<number>;

  constructor(readonly city: City) {
    this.taxi = new Set(city.taxi);
    this.buildWalls();
    this.buildDecks();
    this.buildStreets();
  }
  nx(i: number) { return this.city.nodes[i * 2] / 10; }
  nz(i: number) { return this.city.nodes[i * 2 + 1] / 10; }
  get x1() { return this.city.x0 + this.city.nx * this.city.chunk; }
  get z1() { return this.city.z0 + this.city.nz * this.city.chunk; }

  gridHeight(i: number, j: number) { return this.city.heights[j * this.city.cols + i] * 0.02; }

  /** Ground height, on exactly the triangles that are drawn. */
  ground(x: number, z: number) {
    const c = this.city;
    const fx = Math.min(Math.max((x - c.x0) / c.step, 0), c.cols - 1.001), fz = Math.min(Math.max((z - c.z0) / c.step, 0), c.rows - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = this.gridHeight(i, j), b = this.gridHeight(i + 1, j), d = this.gridHeight(i, j + 1), e = this.gridHeight(i + 1, j + 1);
    return u + v <= 1 ? a + u * (b - a) + v * (d - a) : e + (1 - u) * (d - e) + (1 - v) * (b - e);
  }

  private cells(ax: number, az: number, bx: number, bz: number, pad: number, f: (k: number) => void) {
    const c = this.city;
    for (let i = Math.floor((Math.min(ax, bx) - pad - c.x0) / CELL); i <= Math.floor((Math.max(ax, bx) + pad - c.x0) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - pad - c.z0) / CELL); j <= Math.floor((Math.max(az, bz) + pad - c.z0) / CELL); j++) f(key(i, j));
  }
  private cellOf(x: number, z: number) { return key(Math.floor((x - this.city.x0) / CELL), Math.floor((z - this.city.z0) / CELL)); }

  private buildWalls() {
    this.city.buildings.forEach((b, n) => {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const r of [b.p, ...(b.h ?? [])])
        for (let i = 0; i < r.length; i += 2) {
          const o = (i + 2) % r.length, ax = r[i] / 10, az = r[i + 1] / 10, bx = r[o] / 10, bz = r[o + 1] / 10;
          x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); z0 = Math.min(z0, az); z1 = Math.max(z1, az);
          if (b.k !== 6) this.cells(ax, az, bx, bz, 1, (k) => { const l = this.walls.get(k); l ? l.push(ax, az, bx, bz) : this.walls.set(k, [ax, az, bx, bz]); });
        }
      this.cells(x0, z0, x1, z1, 0, (k) => { const l = this.inCell.get(k); l ? l.push(n) : this.inCell.set(k, [n]); });
    });
  }

  /** Canopies count only when asked: you may walk under them, but should not arrive there. */
  insideBuilding(x: number, z: number, canopies = false) {
    const hit = (r: number[]) => {
      let on = false;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const zi = r[i + 1] / 10, zj = r[j + 1] / 10;
        if (zi > z !== zj > z && x < ((r[j] / 10 - r[i] / 10) * (z - zi)) / (zj - zi) + r[i] / 10) on = !on;
      }
      return on;
    };
    return (this.inCell.get(this.cellOf(x, z)) ?? []).some((n) => { const b = this.city.buildings[n]; return (canopies || b.k !== 6) && hit(b.p) && !(b.h ?? []).some(hit); });
  }

  /** Move a walker of radius r, sliding along walls. Long moves are cut up so nobody tunnels through. */
  slide(x: number, z: number, dx: number, dz: number, r: number): [number, number] {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.8)));
    for (let s = 0; s < n; s++) {
      const px = x, pz = z;
      x += dx / n; z += dz / n;
      let clear = false;
      for (let pass = 0; pass < 4 && !clear; pass++) {
        clear = true;
        const l = this.walls.get(this.cellOf(x, z));
        if (!l) break;
        for (let i = 0; i < l.length; i += 4) {
          const ex = l[i + 2] - l[i], ez = l[i + 3] - l[i + 1], t = Math.min(1, Math.max(0, ((x - l[i]) * ex + (z - l[i + 1]) * ez) / (ex * ex + ez * ez || 1)));
          const ox = x - l[i] - t * ex, oz = z - l[i + 1] - t * ez, d = Math.hypot(ox, oz);
          if (d < r - 1e-3) { const k = d > 1e-6 ? (r - d) / d : 0; x += ox * k; z += oz * k; clear = false; }
        }
      }
      if (this.insideBuilding(x, z)) return [px, pz];
      if (!clear) { const l = this.walls.get(this.cellOf(x, z)); if (l && this.wallDistance(l, x, z) < r * 0.6) return [px, pz]; }
    }
    return [Math.min(Math.max(x, this.city.x0 + 20), this.x1 - 20), Math.min(Math.max(z, this.city.z0 + 20), this.z1 - 20)];
  }
  private wallDistance(l: number[], x: number, z: number) {
    let m = 1e9;
    for (let i = 0; i < l.length; i += 4) {
      const ex = l[i + 2] - l[i], ez = l[i + 3] - l[i + 1], t = Math.min(1, Math.max(0, ((x - l[i]) * ex + (z - l[i + 1]) * ez) / (ex * ex + ez * ez || 1)));
      m = Math.min(m, Math.hypot(x - l[i] - t * ex, z - l[i + 1] - t * ez));
    }
    return m;
  }

  /** The laser scan has no bridges. Give each bridge node a height between the two banks. */
  private buildDecks() {
    const c = this.city, bridges = c.ways.filter((w) => w.b), land = new Set<number>();
    for (const w of c.ways) if (!w.b) for (const i of w.i) land.add(i);
    const link = new Map<number, [number, number][]>();
    for (const w of bridges) for (let s = 1; s < w.i.length; s++) {
      const a = w.i[s - 1], b = w.i[s], d = Math.max(0.1, Math.hypot(this.nx(a) - this.nx(b), this.nz(a) - this.nz(b)));
      for (const [p, q] of [[a, b], [b, a]]) { const l = link.get(p); l ? l.push([q, d]) : link.set(p, [[q, d]]); }
    }
    const free: number[] = [];
    for (const [n, l] of link) {
      this.nodeY.set(n, this.ground(this.nx(n), this.nz(n)));
      if (!land.has(n) && l.length > 1) free.push(n);
    }
    for (let pass = 0; pass < 400; pass++) for (const n of free) {
      let s = 0, k = 0;
      for (const [q, d] of link.get(n)!) { s += this.nodeY.get(q)! / d; k += 1 / d; }
      this.nodeY.set(n, s / k);
    }
    const foot = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian'].map((k) => c.kinds.indexOf(k)));
    for (const w of bridges) for (let s = 1; s < w.i.length; s++) {
      const a = w.i[s - 1], b = w.i[s], rail = c.kinds[w.k] === 'rail';
      const d: Deck = { ax: this.nx(a), ay: this.nodeY.get(a)!, az: this.nz(a), bx: this.nx(b), by: this.nodeY.get(b)!, bz: this.nz(b), w: rail ? 5 : w.w / 10 + 1, rail, foot: foot.has(w.k) };
      this.decks.push(d);
      this.cells(d.ax, d.az, d.bx, d.bz, d.w / 2 + 1, (k) => { const l = this.deckCell.get(k); l ? l.push(d) : this.deckCell.set(k, [d]); });
    }
  }

  /** Height to stand on: a bridge deck if we are already about level with it, else the ground. */
  floor(x: number, z: number, y: number) {
    let h = this.ground(x, z);
    for (const d of this.deckCell.get(this.cellOf(x, z)) ?? []) {
      const ex = d.bx - d.ax, ez = d.bz - d.az, t = Math.min(1, Math.max(0, ((x - d.ax) * ex + (z - d.az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - d.ax - t * ex, z - d.az - t * ez) > d.w / 2 + 0.2) continue;
      const dy = d.ay + t * (d.by - d.ay);
      if (dy > h && dy < y + 1.6) h = dy;
    }
    return h;
  }

  // ---------- streets ----------
  private speed(w: Way) {
    const k = this.city.kinds[w.k];
    return /primary|trunk/.test(k) ? 14 : /secondary/.test(k) ? 13 : /tertiary/.test(k) ? 12 : k === 'service' ? 5 : k === 'living_street' ? 4 : 9;
  }
  private buildStreets() {
    for (const w of this.city.ways) {
      for (let s = 1; s < w.i.length; s++) {
        const a = w.i[s - 1], b = w.i[s], ax = this.nx(a), az = this.nz(a), bx = this.nx(b), bz = this.nz(b);
        if (w.n) this.cells(ax, az, bx, bz, 12, (k) => { const l = this.nameCell.get(k), v: [number, number, number, number, string] = [ax, az, bx, bz, this.city.names[w.n!]]; l ? l.push(v) : this.nameCell.set(k, [v]); });
        if (!w.d) continue;
        const cost = Math.hypot(ax - bx, az - bz) / this.speed(w), add = (p: number, q: number) => { const l = this.adj.get(p), v: [number, number, boolean] = [q, cost, !!w.b]; l ? l.push(v) : this.adj.set(p, [v]); };
        const v = this.speed(w), info = { side: w.o ? 0 : Math.min(1.75, Math.max(0.9, w.w / 40)), limit: v >= 12 ? 12.5 : v >= 9 ? 9.5 : 5.5, name: w.n ? this.city.names[w.n] : '' }; this.lane.set(a * 1e6 + b, info); this.lane.set(b * 1e6 + a, info);
        if ((w.o ?? 0) >= 0) add(a, b);
        if ((w.o ?? 0) <= 0) add(b, a);
      }
    }
  }
  streetName(x: number, z: number) {
    let best = 18, name = '';
    for (const [ax, az, bx, bz, n] of this.nameCell.get(this.cellOf(x, z)) ?? []) {
      const ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      const d = Math.hypot(x - ax - t * ex, z - az - t * ez);
      if (d < best) { best = d; name = n; }
    }
    return name;
  }
  nearestTaxi(x: number, z: number) {
    let best = 1e18, n = this.city.taxi[0];
    for (const i of this.city.taxi) { const d = (this.nx(i) - x) ** 2 + (this.nz(i) - z) ** 2; if (d < best) { best = d; n = i; } }
    return n;
  }
  /** Closest spot on a path or street that is outdoors, with elbow room and some distance to look at the place. */
  standNear(x: number, z: number): [number, number] {
    const rail = this.city.kinds.indexOf('rail');
    for (const [room, back] of [[5, 14], [2.5, 6], [1, 2], [0, 0]]) {
      let best = 90 * 90, r: [number, number] | null = null;
      for (const w of this.city.ways) {
        if (w.b || w.k === rail) continue;
        for (const i of w.i) {
          const px = this.nx(i), pz = this.nz(i), d = (px - x) ** 2 + (pz - z) ** 2;
          if (d < best && d >= back * back && this.clearance(px, pz) >= room && !this.insideBuilding(px, pz, true)) { best = d; r = [px, pz]; }
        }
      }
      if (r) return r;
    }
    const n = this.nearestTaxi(x, z);
    return [this.nx(n), this.nz(n)];
  }
  /** Where a visitor first sees a sight: a street or path far enough back to take it in, with nothing in between. */
  viewOf(x: number, z: number, size: number): [number, number] {
    const rail = this.city.kinds.indexOf('rail'), want = Math.min(48, Math.max(24, size * 1.3)); let best = 1e9, r: [number, number] | null = null;
    for (const w of this.city.ways) {
      if (w.b || w.k === rail) continue;
      for (let s = 1; s < w.i.length; s++) for (const t of [0, 0.5]) {
        const a = w.i[s - 1], b = w.i[s], px = this.nx(a) + t * (this.nx(b) - this.nx(a)), pz = this.nz(a) + t * (this.nz(b) - this.nz(a)), d = Math.hypot(px - x, pz - z);
        if (d < want * 0.7 || d > want * 2) continue;
        const score = Math.abs(d - want) + Math.max(0, this.ground(x, z) - this.ground(px, pz) - 3) * 3;
        if (score < best && this.clearance(px, pz) >= 3 && !this.insideBuilding(px, pz, true) && this.sees(px, pz, x, z, size * 0.75)) { best = score; r = [px, pz]; }
      }
    }
    return r ?? this.standNear(x, z);
  }
  sees(ax: number, az: number, bx: number, bz: number, near: number) {
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 2; s < L - near; s += 2) if (this.insideBuilding(ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L)) return false;
    return true;
  }
  /** Rough width of the building at a place, or a default for squares and parks. */
  sizeAt(x: number, z: number) {
    for (const n of this.inCell.get(this.cellOf(x, z)) ?? []) { const p = this.city.buildings[n].p; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } if (x * 10 >= x0 && x * 10 <= x1 && z * 10 >= z0 && z * 10 <= z1) return Math.max(x1 - x0, z1 - z0) / 10; }
    return 0;
  }
  private clearance(x: number, z: number) {
    let m = 99;
    for (const dx of [-6, 0, 6]) for (const dz of [-6, 0, 6]) { const l = this.walls.get(this.cellOf(x + dx, z + dz)); if (l) m = Math.min(m, this.wallDistance(l, x, z)); }
    return m;
  }

  /** Quickest legal drive, as street nodes. */
  route(from: number, to: number, heading?: number): number[] | null {
    const g = new Map([[from, 0]]), prev = new Map<number, number>(), closed = new Set<number>();
    const est = (n: number) => Math.hypot(this.nx(n) - this.nx(to), this.nz(n) - this.nz(to)) / 14;
    const heap: [number, number][] = [[est(from), from]];
    const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) { heap[0] = last; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } }
      return top;
    };
    while (heap.length) {
      const [, n] = pop();
      if (n === to) { const out = [n]; let p = n; while (prev.has(p)) out.push(p = prev.get(p)!); return out.reverse(); }
      if (closed.has(n)) continue;
      closed.add(n);
      const o = prev.get(n), ax = o === undefined ? 0 : this.nx(n) - this.nx(o), az = o === undefined ? 0 : this.nz(n) - this.nz(o);
      for (const [q, c] of this.adj.get(n) ?? []) {
        let v = g.get(n)! + c;
        if (o !== undefined) { const bx = this.nx(q) - this.nx(n), bz = this.nz(q) - this.nz(n), turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); v += turn > 2.1 ? 14 : turn > 1 ? 2.5 : 0; } // drivers avoid hairpins and needless corners
        if (n === from && heading !== undefined && Math.sin(heading) * (this.nx(q) - this.nx(n)) - Math.cos(heading) * (this.nz(q) - this.nz(n)) < 0) v += 25; // rather drive round the block than turn on the spot
        if (v < (g.get(q) ?? 1e18)) { g.set(q, v); prev.set(q, n); push([v + est(q), q]); }
      }
    }
    return null;
  }

  /** Turn street nodes into a drive: right-hand lane, rounded corners, a point every metre, and a speed that suits each bend. */
  track(route: number[]): Track {
    // 1. street nodes without doubles, each stretch with its lane
    type Leg = { ux: number; uz: number; L: number; side: number; limit: number; name: string; bridge: boolean; a: number; b: number };
    const legs: Leg[] = [], nodes: number[] = [];
    for (const n of route) { if (nodes.length && Math.hypot(this.nx(n) - this.nx(nodes[nodes.length - 1]), this.nz(n) - this.nz(nodes[nodes.length - 1])) < 0.6) continue; nodes.push(n); }
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i], dx = this.nx(b) - this.nx(a), dz = this.nz(b) - this.nz(a), L = Math.hypot(dx, dz), l = this.lane.get(a * 1e6 + b);
      legs.push({ ux: dx / L, uz: dz / L, L, side: l?.side ?? 1.4, limit: l?.limit ?? 8, name: l?.name ?? '', bridge: (this.adj.get(a) ?? []).some(([q, , br]) => q === b && br), a, b });
    }
    if (!legs.length) { const x = this.nx(route[0]), z = this.nz(route[0]); return { x: [x], y: [this.ground(x, z)], z: [z], d: [0], v: [0.6], length: 0, turns: [] }; }
    // 2. corners of the lane: where the shifted stretches meet
    const P: number[][] = legs.map((l, i) => {
      const x = this.nx(l.a), z = this.nz(l.a), p = legs[i - 1]; if (!p) return [x - l.uz * l.side, z + l.ux * l.side];
      let mx = -(p.uz + l.uz), mz = p.ux + l.ux; const m = Math.hypot(mx, mz), s = (p.side + l.side) / 2; if (m < 0.35) return [x - l.uz * s, z + l.ux * s];
      mx /= m; mz /= m; const k = Math.min(s * 1.8, s / Math.max(0.3, m / 2)); return [x + mx * k, z + mz * k];
    });
    const e = legs[legs.length - 1]; P.push([this.nx(e.b) - e.uz * e.side, this.nz(e.b) + e.ux * e.side]);
    // 3. round every corner with a curve that uses up to half of the shorter side
    const X0: number[] = [P[0][0]], Z0: number[] = [P[0][1]], of: number[] = [0]; // of = leg each point belongs to
    for (let i = 1; i < P.length - 1; i++) {
      const [ax, az] = P[i - 1], [bx, bz] = P[i], [cx, cz] = P[i + 1], l = Math.hypot(ax - bx, az - bz), r = Math.hypot(cx - bx, cz - bz); if (l < 0.05 || r < 0.05) continue;
      const cos = ((bx - ax) * (cx - bx) + (bz - az) * (cz - bz)) / (l * r), angle = Math.acos(Math.min(1, Math.max(-1, cos))), T = Math.min(l * 0.5, r * 0.5, 3 + angle * 6.5), n = Math.max(2, Math.ceil(T * 1.2));
      const sx = bx + ((ax - bx) / l) * T, sz = bz + ((az - bz) / l) * T, ex = bx + ((cx - bx) / r) * T, ez = bz + ((cz - bz) / r) * T;
      for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; X0.push(u * u * sx + 2 * u * t * bx + t * t * ex); Z0.push(u * u * sz + 2 * u * t * bz + t * t * ez); of.push(t < 0.5 ? i - 1 : i); }
    }
    X0.push(P[P.length - 1][0]); Z0.push(P[P.length - 1][1]); of.push(legs.length - 1);
    // 4. one point per metre, gently smoothed
    let X: number[] = [], Z: number[] = []; const leg: number[] = []; let carry = 0;
    for (let i = 1; i < X0.length; i++) { const dx = X0[i] - X0[i - 1], dz = Z0[i] - Z0[i - 1], L = Math.hypot(dx, dz); let s = carry; for (; s < L; s += 1) { X.push(X0[i - 1] + (dx * s) / L); Z.push(Z0[i - 1] + (dz * s) / L); leg.push(of[i]); } carry = s - L; }
    X.push(X0[X0.length - 1]); Z.push(Z0[Z0.length - 1]); leg.push(legs.length - 1);
    const smooth = (v: number[], r: number) => v.map((_, i) => { const k = Math.min(r, i, v.length - 1 - i); let s = 0; for (let j = i - k; j <= i + k; j++) s += v[j]; return s / (2 * k + 1); }); // ends stay where they are
    X = smooth(smooth(X, 3), 3); Z = smooth(smooth(Z, 3), 3);
    // open up bends tighter than a car can steer
    for (let pass = 0; pass < 60; pass++) {
      let tight = false; const nx = X.slice(), nz = Z.slice();
      for (let i = 2; i < X.length - 2; i++) {
        const t = Math.atan2(Z[i + 2] - Z[i], X[i + 2] - X[i]) - Math.atan2(Z[i] - Z[i - 2], X[i] - X[i - 2]); if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) < 0.62) continue;
        tight = true; for (let j = Math.max(1, i - 3); j <= Math.min(X.length - 2, i + 3); j++) { nx[j] = (X[j - 1] + X[j] + X[j + 1]) / 3; nz[j] = (Z[j - 1] + Z[j] + Z[j + 1]) / 3; }
      }
      if (!tight) break; X = nx; Z = nz;
    }
    const n = X.length, Y = smooth(smooth(X.map((x, i) => { const l = legs[leg[i]]; if (!l.bridge) return this.ground(x, Z[i]); const t = Math.min(1, Math.max(0, ((x - this.nx(l.a)) * l.ux + (Z[i] - this.nz(l.a)) * l.uz) / l.L)); return this.nodeY.get(l.a)! + t * (this.nodeY.get(l.b)! - this.nodeY.get(l.a)!); }), 4), 3);
    const D = [0]; for (let i = 1; i < n; i++) D.push(D[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]));
    // 5. speed: street limit, comfortable in bends, soft starts and stops
    const V = X.map((_, i) => {
      const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3), top = legs[leg[i]].limit; if (a === i || b === i) return top;
      let t = Math.atan2(Z[b] - Z[i], X[b] - X[i]) - Math.atan2(Z[i] - Z[a], X[i] - X[a]); t = Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
      return Math.min(top, Math.max(2.4, Math.sqrt(1.9 / Math.max(1e-4, t / Math.max(1, (D[b] - D[a]) / 2)))));
    });
    V[0] = 0.8; V[n - 1] = 0.5;
    for (let i = 1; i < n; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] ** 2 + 2 * 1.6 * (D[i] - D[i - 1])));
    for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 2 * 1.7 * (D[i + 1] - D[i])));
    // 6. turns worth announcing
    const turns: Turn[] = []; let from = 0;
    for (let i = 1; i < legs.length; i++) {
      const p = legs[i - 1], l = legs[i], w = legs[Math.min(legs.length - 1, i + 1)], q = legs[Math.max(0, i - 2)], first = p.L > 6 ? p : q, then = l.L > 6 ? l : w, angle = Math.atan2(first.ux * then.uz - first.uz * then.ux, first.ux * then.ux + first.uz * then.uz);
      while (from < n && leg[from] < i) from++;
      const s = D[Math.min(from, n - 1)], out = this.adj.get(l.a)?.length ?? 0, last = turns[turns.length - 1];
      if (out > 1 && (Math.abs(angle) > 0.6 || (l.name && p.name && l.name !== p.name && Math.abs(angle) > 0.35)) && (!last || s - last.s > 14)) turns.push({ s, angle, name: l.name || then.name });
    }
    return { x: X, y: Y, z: Z, d: D, v: V, length: D[n - 1], turns };
  }
}
export interface Turn { s: number; angle: number; name: string }
export interface Track { x: number[]; y: number[]; z: number[]; d: number[]; v: number[]; length: number; turns: Turn[] }

export function along(t: Track, s: number) {
  let a = 0, b = t.d.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; t.d[m] <= s ? (a = m) : (b = m); }
  const f = b === a ? 0 : Math.min(1, Math.max(0, (s - t.d[a]) / (t.d[b] - t.d[a] || 1))), mix = (v: number[]) => v[a] + f * (v[b] - v[a]);
  return { x: mix(t.x), y: mix(t.y), z: mix(t.z), v: mix(t.v) };
}
