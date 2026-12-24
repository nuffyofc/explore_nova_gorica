import * as THREE from 'three';
import type { City } from './data';
import { Builder, LAYER } from './facades';
import { tube } from './props';
import type { World } from './world';

/** The best-known buildings, modelled by hand from photos on the real footprints. */
type P2 = [number, number];
interface Band { wall?: string; layer?: number; tile?: number; depth?: number; frame?: string; bars?: number; cross?: number[]; rim?: string; sill?: boolean; glass?: number; blind?: number; arch?: boolean; pediment?: boolean }
const rnd = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** One side of a building. a runs along it, d points outwards, y is height. */
class Side {
  readonly L: number; private u: P2; private n: P2;
  constructor(readonly b: Builder, readonly A: P2, B: P2, inside: P2) {
    this.L = Math.hypot(B[0] - A[0], B[1] - A[1]); this.u = [(B[0] - A[0]) / this.L, (B[1] - A[1]) / this.L]; this.n = [-this.u[1], this.u[0]];
    if ((inside[0] - A[0]) * this.n[0] + (inside[1] - A[1]) * this.n[1] > 0) this.n = [this.u[1], -this.u[0]];
  }
  p(a: number, y: number, d = 0) { return [this.A[0] + this.u[0] * a + this.n[0] * d, y, this.A[1] + this.u[1] * a + this.n[1] * d]; }
  xz(a: number, d = 0): P2 { const q = this.p(a, 0, d); return [q[0], q[2]]; }
  /** Lettering reads left to right for someone standing in front. */
  get flips() { return this.u[0] * this.n[1] - this.u[1] * this.n[0] < 0; }
  get turn() { return Math.atan2(this.u[1], this.u[0]); }
  /** Upright panel. dir 1 faces out, -1 faces in. */
  face(a0: number, a1: number, y0: number, y1: number, d: number, color: string | THREE.Color, layer: number = LAYER.plain, tile = 1, dir = 1) {
    if (a1 - a0 < 1e-3 || y1 - y0 < 1e-3) return; const n = [this.n[0] * dir, 0, this.n[1] * dir], q = [this.p(a0, y0, d), this.p(a1, y0, d), this.p(a1, y1, d), this.p(a0, y1, d)], uv = [[a0 / tile, y0 / tile], [a1 / tile, y0 / tile], [a1 / tile, y1 / tile], [a0 / tile, y1 / tile]];
    this.b.tri(q[0], q[1], q[2], n, [uv[0], uv[1], uv[2]], layer, color); this.b.tri(q[0], q[2], q[3], n, [uv[0], uv[2], uv[3]], layer, color);
  }
  /** Pane whose picture is stretched over it: cu by cv cells, starting at a seed so every room differs. */
  pane(a0: number, a1: number, y0: number, y1: number, d: number, layer: number = LAYER.glass, cu = 1, cv = 1, seed = 0) {
    const n = [this.n[0], 0, this.n[1]], q = [this.p(a0, y0, d), this.p(a1, y0, d), this.p(a1, y1, d), this.p(a0, y1, d)], s = Math.floor(seed) % 97, uv = [[s, s], [s + cu, s], [s + cu, s + cv], [s, s + cv]];
    this.b.tri(q[0], q[1], q[2], n, [uv[0], uv[1], uv[2]], layer, '#fff'); this.b.tri(q[0], q[2], q[3], n, [uv[0], uv[2], uv[3]], layer, '#fff');
  }
  /** Panel across the side, facing along it (s = 1 towards the far end). */
  cheek(a: number, y0: number, y1: number, d0: number, d1: number, s: number, color: string, layer: number = LAYER.plain, tile = 1) {
    this.b.quad(this.p(a, y0, d0), this.p(a, y0, d1), this.p(a, y1, d1), this.p(a, y1, d0), [this.u[0] * s, 0, this.u[1] * s], Math.abs(d1 - d0) / tile, (y1 - y0) / tile, layer, color);
  }
  level(a0: number, a1: number, d0: number, d1: number, y: number, up: number, color: string) { this.b.quad(this.p(a0, y, d0), this.p(a1, y, d0), this.p(a1, y, d1), this.p(a0, y, d1), [0, up, 0], 1, 1, LAYER.plain, color); }
  box(a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, color: string, layer: number = LAYER.plain, tile = 1, back = false) {
    this.face(a0, a1, y0, y1, d1, color, layer, tile); if (back) this.face(a0, a1, y0, y1, d0, color, layer, tile, -1);
    this.cheek(a0, y0, y1, d0, d1, -1, color, layer, tile); this.cheek(a1, y0, y1, d0, d1, 1, color, layer, tile); this.level(a0, a1, d0, d1, y1, 1, color); this.level(a0, a1, d0, d1, y0, -1, color);
  }
  /** A strip of wall with real openings: reveals, glass set back, bars, surrounds. */
  band(a0: number, a1: number, y0: number, y1: number, holes: P2[], lo: number, hi: number, o: Band = {}) {
    const { wall = '#eee', layer = LAYER.plain, tile = 1, depth = 0.22, frame = '#f1eee7', bars = 1, cross = [], glass = LAYER.glass } = o, dark = '#8f8a80';
    this.face(a0, a1, y0, lo, 0, wall, layer, tile); this.face(a0, a1, hi, y1, 0, wall, layer, tile);
    let x = a0;
    holes.forEach(([l, r], k) => {
      this.face(x, l, lo, hi, 0, wall, layer, tile); x = r; const m = (l + r) / 2, R = (r - l) / 2, top = o.arch ? hi - R : hi;
      this.cheek(l, lo, top, -depth, 0, 1, dark); this.cheek(r, lo, top, -depth, 0, -1, dark); this.level(l, r, -depth, 0, lo, 1, '#cfc9bd');
      if (o.arch) for (let i = 0; i < 8; i++) { // round top, cut out of the wall
        const e = Math.PI - (i / 8) * Math.PI, f = Math.PI - ((i + 1) / 8) * Math.PI, ax = m + Math.cos(e) * R, ay = top + Math.sin(e) * R, bx = m + Math.cos(f) * R, by = top + Math.sin(f) * R;
        this.b.quad(this.p(ax, ay), this.p(bx, by), this.p(bx, hi), this.p(ax, hi), [this.n[0], 0, this.n[1]], 1, 1, LAYER.plain, wall);
        this.b.quad(this.p(ax, ay, -depth), this.p(bx, by, -depth), this.p(bx, by), this.p(ax, ay), [0, -1, 0], 1, 1, LAYER.plain, dark);
        if (o.rim) this.b.quad(this.p(m + Math.cos(e) * R, top + Math.sin(e) * R, 0.07), this.p(m + Math.cos(f) * R, top + Math.sin(f) * R, 0.07), this.p(m + Math.cos(f) * (R + 0.2), top + Math.sin(f) * (R + 0.2), 0.07), this.p(m + Math.cos(e) * (R + 0.2), top + Math.sin(e) * (R + 0.2), 0.07), [this.n[0], 0, this.n[1]], 1, 1, LAYER.plain, o.rim);
      } else this.level(l, r, -depth, 0, hi, -1, dark);
      const seed = this.A[0] * 3 + l * 7.3 + lo * 13.7; this.pane(l, r, lo, hi, -depth, glass, 1, 1, Math.abs(seed));
      const t = 0.045; for (let i = 0; i <= bars + 1; i++) { const c = l + ((r - l) * i) / (bars + 1); this.face(Math.max(l, c - t), Math.min(r, c + t), lo, top, -depth + 0.05, frame); }
      for (const c of [0, ...cross, 1]) { const y = lo + (top - lo) * c; this.face(l, r, Math.max(lo, y - t), Math.min(hi, y + t), -depth + 0.055, frame); }
      if (o.blind && rnd(seed) < o.blind) { const y = hi - (hi - lo) * (0.3 + rnd(seed, 2) * 0.6); this.b.quad(this.p(l, y, 0.12), this.p(r, y, 0.12), this.p(r, hi, -0.05), this.p(l, hi, -0.05), [this.n[0], 0.1, this.n[1]], 1, 1, LAYER.plain, rnd(seed, 3) < 0.6 ? '#c98f3e' : '#b9a27c'); }
      if (o.rim) { const w = 0.16; this.box(l - w, l, lo, top, 0, 0.07, o.rim); this.box(r, r + w, lo, top, 0, 0.07, o.rim); if (!o.arch) this.box(l - w, r + w, hi, hi + w, 0, 0.09, o.rim); }
      if (o.sill !== false) this.box(l - 0.2, r + 0.2, lo - 0.14, lo, 0, 0.17, o.rim ?? '#d8d2c5');
      if (o.pediment) { this.box(l - 0.35, r + 0.35, hi + 0.28, hi + 0.42, 0, 0.32, o.rim ?? '#e6dcc6'); if (k % 2 === 0) this.gable(l - 0.35, r + 0.35, hi + 0.42, 0.42, 0.26, o.rim ?? '#e6dcc6'); }
    });
    this.face(x, a1, lo, hi, 0, wall, layer, tile);
  }
  gable(a0: number, a1: number, y: number, rise: number, d: number, color: string) {
    const m = (a0 + a1) / 2; this.b.tri(this.p(a0, y, d), this.p(a1, y, d), this.p(m, y + rise, d), [this.n[0], 0, this.n[1]], [[0, 0], [1, 0], [0.5, 1]], LAYER.plain, color);
    for (const [e, s] of [[a0, -1], [a1, 1]]) this.b.quad(this.p(e, y, 0), this.p(e, y, d), this.p(m, y + rise, d), this.p(m, y + rise, 0), [this.u[0] * s * 0.5, 0.86, this.u[1] * s * 0.5], 1, 1, LAYER.plain, color);
  }
  /** Evenly spaced openings. */
  bays(a0: number, a1: number, n: number, w: number, skip?: (i: number) => boolean): P2[] { const s = (a1 - a0) / n, r: P2[] = []; for (let i = 0; i < n; i++) if (!skip?.(i)) r.push([a0 + (i + 0.5) * s - w / 2, a0 + (i + 0.5) * s + w / 2]); return r; }
}

const mid = (p: P2[]): P2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
const shrink = (p: P2[], k: number, c = mid(p)): P2[] => p.map(([x, z]) => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k]);
const sides = (b: Builder, p: P2[]) => p.map((q, i) => new Side(b, q, p[(i + 1) % p.length], mid(p)));
function lid(b: Builder, p: P2[], y: number, up: number, color: string) {
  const v = p.map(([x, z]) => new THREE.Vector2(x, z)); for (const t of THREE.ShapeUtils.triangulateShape(v, [])) b.tri([p[t[0]][0], y, p[t[0]][1]], [p[t[1]][0], y, p[t[1]][1]], [p[t[2]][0], y, p[t[2]][1]], [0, up, 0], [[0, 0], [1, 0], [0, 1]], LAYER.plain, color);
}
/** Outline pulled up to a height, with a roof. Outward sides come from the winding, so bent outlines work too. */
function prism(b: Builder, p: P2[], y0: number, y1: number, color: string, layer: number = LAYER.plain, tile = 1, roof: string | null = '#a9a7a2', under = false) {
  const area = p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0), w = area > 0 ? 1 : -1; let run = 0;
  p.forEach((q, i) => { const r = p[(i + 1) % p.length], L = Math.hypot(r[0] - q[0], r[1] - q[1]); if (L < 0.01) return; const n = [((r[1] - q[1]) / L) * w, 0, (-(r[0] - q[0]) / L) * w];
    const uv = [[run / tile, y0 / tile], [(run + L) / tile, y0 / tile], [(run + L) / tile, y1 / tile], [run / tile, y1 / tile]], c = [[q[0], y0, q[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [q[0], y1, q[1]]]; run += L;
    b.tri(c[0], c[1], c[2], n, [uv[0], uv[1], uv[2]], layer, color); b.tri(c[0], c[2], c[3], n, [uv[0], uv[2], uv[3]], layer, color); });
  if (roof) lid(b, p, y1, 1, roof); if (under) lid(b, p, y0, -1, color);
}
const ring = (x: number, z: number, r: number, n = 40, from = 0, to = Math.PI * 2): P2[] => Array.from({ length: to - from > 6.2 ? n : n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
/** Round bar between two points. */
function bar(b: Builder, p: number[], q: number[], r: number, color: string, n = 8, r1 = r) {
  const A = new THREE.Vector3(...p), D = new THREE.Vector3(...q).sub(A).normalize(), U = new THREE.Vector3(Math.abs(D.y) > 0.9 ? 1 : 0, Math.abs(D.y) > 0.9 ? 0 : 1, 0).cross(D).normalize(), V = D.clone().cross(U);
  for (let i = 0; i < n; i++) { const e = (i / n) * 6.28319, f = ((i + 1) / n) * 6.28319, o = (t: number, c: number[], k: number) => [0, 1, 2].map((m) => c[m] + (U.getComponent(m) * Math.cos(t) + V.getComponent(m) * Math.sin(t)) * k), g = (e + f) / 2, N = [0, 1, 2].map((m) => U.getComponent(m) * Math.cos(g) + V.getComponent(m) * Math.sin(g));
    b.quad(o(e, p, r), o(f, p, r), o(f, q, r1), o(e, q, r1), N, 1, 1, LAYER.plain, color); b.tri(p, o(e, p, r), o(f, p, r), [-D.x, -D.y, -D.z], [[0, 0], [0, 0], [0, 0]], LAYER.plain, color); if (r1 > 0.01) b.tri(q, o(e, q, r1), o(f, q, r1), [D.x, D.y, D.z], [[0, 0], [0, 0], [0, 0]], LAYER.plain, color); }
}
/** Hipped roof over a rectangle given by one side: length along it, depth behind it. */
function hip(s: Side, a0: number, a1: number, d0: number, d1: number, y: number, rise: number, color: string, layer: number = LAYER.tiles, ends = true) {
  const W = Math.abs(d1 - d0) / 2, m = (d0 + d1) / 2, e = ends ? W : 0, n = (x: number[], q: number[], r: number[]) => { const A = new THREE.Vector3(...x), v = new THREE.Vector3(...q).sub(A).cross(new THREE.Vector3(...r).sub(A)).normalize(); if (v.y < 0) v.negate(); return v.toArray(); };
  const sl = Math.hypot(W, rise) / 2, R0 = s.p(a0 + e, y + rise, m), R1 = s.p(a1 - e, y + rise, m), L = (a1 - a0) / 2;
  for (const d of [d0, d1]) { const A = s.p(a0, y, d), B = s.p(a1, y, d), N = n(A, B, R1); s.b.tri(A, B, R1, N, [[0, 0], [L, 0], [L - e / 2, sl]], layer, color); s.b.tri(A, R1, R0, N, [[0, 0], [L - e / 2, sl], [e / 2, sl]], layer, color); }
  if (ends) for (const [a, R] of [[a0, R0], [a1, R1]] as [number, number[]][]) { const A = s.p(a, y, d0), B = s.p(a, y, d1); s.b.tri(A, B, R, n(A, B, R), [[0, 0], [W, 0], [W / 2, sl]], layer, color); }
}

// ---------- town hall ----------
function townHall(b: Builder, g: number) {
  const Q: P2[] = [[3.7, -114.3], [95.3, -90.7], [99.8, -108], [8.1, -131.6]], [F, E, B, W] = sides(b, Q), wall = '#e9e0cd', rim = '#f3efe4', stone = '#c9c3b6', n = 25, s = F.L / n, A = 5.2, H = 3.35, top = g + A + 4 * H, floors = [0, 1, 2, 3];
  const win = (S: Side, a0: number, a1: number, k: number, w = 1.42) => { for (const f of floors) { const y = g + A + f * H; S.band(a0, a1, y, y + H, S.bays(a0, a1, k, w), y + 0.9, y + 2.72, { wall, rim, cross: [0.68], blind: 0.24 }); } };
  // arcade of rough stone pillars, walkway behind
  for (let i = 0; i <= n; i++) { const a = Math.min(F.L - 0.58, Math.max(0.58, i * s)); F.box(a - 0.58, a + 0.58, g - 0.6, g + 4.5, -1.1, 0, stone, LAYER.ashlar, 1.5, true); F.box(a - 0.66, a + 0.66, g + 4.2, g + 4.5, -1.15, 0.08, '#d8d2c4'); }
  F.face(0, F.L, g + 4.5, g + A, 0, wall); F.face(0, F.L, g + 4.5, g + A, -1.1, wall, LAYER.plain, 1, -1); F.level(0, F.L, -4.4, 0, g + 4.5, -1, '#d9d1c0'); F.level(0, F.L, -4.4, 0.4, g + 0.03, 1, '#b8b3a8');
  F.b.quad(F.p(0, g + 0.03, 0.4), F.p(F.L, g + 0.03, 0.4), F.p(F.L, g - 0.5, 0.4), F.p(0, g - 0.5, 0.4), [F.p(0, 0, 1)[0] - F.A[0], 0, F.p(0, 0, 1)[2] - F.A[1]], 1, 1, LAYER.plain, '#a9a49a');
  const I = new Side(b, F.xz(0, -4.4), F.xz(F.L, -4.4), [52, -115]); I.band(0, F.L, g - 0.4, g + 4.5, I.bays(0, F.L, n, 2.1), g + 0.75, g + 3.5, { wall: '#ddd3bf', frame: '#4b4038', cross: [0.7], bars: 2 });
  F.box(0, F.L, g + A - 0.12, g + A + 0.12, 0, 0.16, rim);
  // three tall openings behind four stone pilasters, balcony, flags
  const p0 = 11 * s, p1 = 14 * s, ph = g + A + 3 * H - 0.5;
  for (const f of floors) { const y = g + A + f * H; if (f < 3) { F.band(0, p0, y, y + H, F.bays(0, p0, 11, 1.42), y + 0.9, y + 2.72, { wall, rim, cross: [0.68], blind: 0.24 }); F.band(p1, F.L, y, y + H, F.bays(p1, F.L, 11, 1.42), y + 0.9, y + 2.72, { wall, rim, cross: [0.68], blind: 0.24 }); } else win1(F, y); }
  function win1(S: Side, y: number) { S.band(0, S.L, y, y + H, S.bays(0, S.L, n, 1.42), y + 0.9, y + 2.72, { wall, rim, cross: [0.68], blind: 0.24 }); }
  F.face(p0, p1, ph, g + A + 3 * H, 0, wall); F.level(p0, p1, -1, 0, ph, -1, '#8f8a80'); F.cheek(p0, g + A, ph, -1, 0, 1, wall); F.cheek(p1, g + A, ph, -1, 0, -1, wall);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { const y = g + A + 0.1 + k * 3.15; F.pane(p0 + i * s, p0 + (i + 1) * s, y, y + 3.15, -1, LAYER.curtain, 2, 1, i * 3 + k); F.box(p0 + i * s, p0 + (i + 1) * s, y + 2.85, y + 3.25, -1, -0.8, '#3a3f40'); }
  for (let i = 0; i <= 3; i++) { const a = p0 + i * s; F.box(a - 0.48, a + 0.48, g + A, ph + 0.35, -0.9, 0.55, stone, LAYER.ashlar, 1.5); F.box(a - 0.62, a + 0.62, ph + 0.05, ph + 0.4, -0.2, 0.68, '#d8d2c4'); }
  F.box(p0 - 0.9, p1 + 0.9, g + A - 0.3, g + A, 0, 1.7, '#d8d2c4'); for (let a = p0 - 0.8; a <= p1 + 0.8; a += 0.28) F.box(a - 0.02, a + 0.02, g + A, g + A + 1, 1.58, 1.62, '#2f3536'); F.box(p0 - 0.85, p1 + 0.85, g + A + 1, g + A + 1.07, 1.55, 1.65, '#2f3536');
  [['#fff', '#2458a6', '#c8262c'], ['#2458a6', '#2458a6', '#2458a6'], ['#c8262c', '#fff', '#2e7d46']].forEach((c, i) => { const a = p0 + (i + 0.5) * s; bar(b, F.p(a, g + A + 0.9, 1.6), F.p(a, g + A + 4.4, 3), 0.035, '#d9d9d6', 5); c.forEach((q, k) => { const y = g + A + 4.2 - k * 0.62; for (const d of [1, -1]) F.face(a - 0.02 - 0.85, a - 0.02, y - 0.62, y, 2.92 - k * 0.24 + d * 0.004, q, LAYER.plain, 1, d); }); });
  // the other three sides
  for (const [S, k] of [[E, 4], [B, 25], [W, 4]] as [Side, number][]) { S.band(0, S.L, g - 0.6, g + A, S.bays(0, S.L, k, 1.5), g + 1.2, g + 3.6, { wall: '#d9cfbb', rim, cross: [0.7] }); win(S, 0, S.L, k); S.box(0, S.L, g + A - 0.12, g + A + 0.12, 0, 0.16, rim); }
  for (const S of [F, E, B, W]) { S.box(-0.9, S.L + 0.9, top + 0.42, top + 0.72, -0.4, 0.95, rim); S.box(-0.3, S.L + 0.3, top, top + 0.2, 0, 0.3, rim); for (let a = 0.2; a < S.L; a += 0.63) S.box(a, a + 0.26, top + 0.16, top + 0.44, 0, 0.72, '#dcd4c2'); }
  hip(F, -1.05, F.L + 1.05, 1.05, -18.9, top + 0.72, 4.3, '#d0683f');
  for (let i = 1; i < 12; i++) for (const d of [-3.2, -14.6]) { const a = (i * F.L) / 12, y = top + 2.4; F.box(a - 0.5, a + 0.5, y - 0.8, y + 1.05, d - 0.4, d + 0.4, '#d9cdb8', LAYER.plain, 1, true); F.box(a - 0.62, a + 0.62, y + 1.05, y + 1.2, d - 0.52, d + 0.52, '#b9593a', LAYER.plain, 1, true); }
}

// ---------- theatre ----------
function theatre(b: Builder, g: number, sign: Sign) {
  const red = '#cf7152', grey = '#bcb7ad', F = new Side(b, [102.6, -55.6], [93.2, -19.5], [125, -30]), end = 57, top = g + 8.3;
  const body: P2[] = [F.xz(0, -4.6), F.xz(37.3, -4.6), [100, -12], [119.7, -4.3], [148.9, 4.2], [150.6, -27.8], [146.6, -52.7], [130.3, -48.8]];
  prism(b, body, g - 0.5, g + 9.2, '#c5beb2', LAYER.plain, 1, '#8c8a86');
  const G = new Side(b, F.xz(0, -4.55), F.xz(37.3, -4.55), [125, -30]);
  G.pane(0.4, 36.9, g, g + 4, 0, LAYER.vitrine, 13, 1, 3); G.pane(0.4, 36.9, g + 4.5, top, 0, LAYER.curtain, 13, 1, 5);
  // two storeys of brick piers: gallery and roof slab of concrete
  for (let a = 0; a <= end; a += 3.56) { F.box(a - 0.5, a + 0.5, g - 0.6, top, -1, 0, red, LAYER.brick, 1, true); F.box(a - 0.62, a + 0.62, top - 0.5, top, -1.1, 0.12, grey); F.box(a - 0.18, a + 0.18, g + 4.05, g + 4.45, -4.6, -1, grey); }
  F.box(-1, end + 0.8, g + 4, g + 4.45, -4.6, -0.15, grey, LAYER.plain, 1, true); F.box(-1.6, end + 1.4, top, top + 0.95, -4.8, 1.3, '#c9c4ba', LAYER.plain, 1, true); F.box(-1.6, end + 1.4, top + 0.95, top + 1.1, -4.9, 1.45, '#8f8d88', LAYER.plain, 1, true);
  for (const y of [5.4, 4.9]) F.box(-0.5, end, g + y, g + y + 0.06, -0.45, -0.39, '#8a3b2c', LAYER.plain, 1, true);
  for (const k of [0, 1, 2]) F.box(4, 33, g - 0.5 + 0 * k, g + 0.42 - k * 0.14, 0, 0.6 + k * 0.4, '#c2bdb2');
  prism(b, [F.xz(3, -9), F.xz(33, -9), F.xz(33, -34), F.xz(3, -34)], g + 9.2, g + 13.4, grey, LAYER.plain, 1, '#8c8a86'); G.box(3, 33, g + 11.6, g + 12, -5, -4.35, red, LAYER.brick);
  prism(b, [F.xz(7, -13), F.xz(29, -13), F.xz(29, -20), F.xz(7, -20)], g + 13.4, g + 16, grey, LAYER.plain, 1, '#8c8a86');
  // stage tower: concrete frame, bowed brick front
  const T: P2[] = [[140.6, -15.4], [146.5, -32.4], [127.3, -39.1], [121.4, -22.1]], c = mid(T), y1 = 76.4;
  prism(b, shrink(T, 0.94), g + 9, y1 + 1, '#d6d1c7', LAYER.plain, 1, '#8c8a86'); const a0 = Math.atan2(-0.33, -0.94) - 1.05;
  prism(b, ring(c[0] - 2.4, c[1] - 0.8, 10.6, 20, a0 + 0, a0 + 2.1).concat([c]), g + 12.6, y1 - 1, red, LAYER.brick, 1, '#8c8a86'); prism(b, ring(c[0] - 2.4, c[1] - 0.8, 10.8, 20, a0, a0 + 2.1).concat([c]), y1 - 1, y1 + 0.4, '#d6d1c7');
  const m = new Side(b, [c[0] - 11.4, c[1] - 6.4], [c[0] - 13.9, c[1] + 1.2], c); m.box(1.6, 6.4, y1 - 5.6, y1 + 0.2, -1.6, 0.35, '#234a80'); sign(m, 'SNG', '#fff', 4, y1 - 4.6, 4, 1.7, 0.38);
  // round hall
  const x = 106, z = -4.6, r = 13.4, D = (R: number, y0: number, yy: number, col: string, l: number = LAYER.plain, t = 1) => prism(b, ring(x, z, R, 48), y0, yy, col, l, t, null);
  D(r - 0.9, g - 0.5, g + 3.6, '#fff', LAYER.curtain, 3.4); D(r, g + 3.6, g + 5.2, red, LAYER.brick); lid(b, ring(x, z, r, 48), g + 3.6, -1, grey); D(r - 0.25, g + 5.2, g + 7.2, '#fff', LAYER.curtain, 2); D(r, g + 7.2, g + 9.4, red, LAYER.brick); D(r + 0.12, g + 9.1, g + 9.5, grey); D(r - 0.25, g + 9.4, g + 11.3, '#fff', LAYER.curtain, 2); lid(b, ring(x, z, r, 48), g + 9.4, 1, grey); D(r + 0.1, g + 11.3, g + 13, red, LAYER.brick); D(r + 0.6, g + 13, g + 13.7, '#a7a49e'); lid(b, ring(x, z, r + 0.6, 48), g + 13, -1, '#a7a49e');
  for (let i = 0; i < 16; i++) { const e = (i / 16) * 6.2832; b.box(x + Math.cos(e) * r, g + 5, z + Math.sin(e) * r, 0.28, g + 11.4, 0.32, e, red, LAYER.brick); }
  tube(b, x, z, g + 13.7, g + 15, r + 0.6, '#9b9a96', 48, 4.2); tube(b, x, z, g + 15, g + 15.5, 4.2, '#d9d6cf', 24); const N = 12;
  for (let i = 0; i < N; i++) { const e = (i / N) * 6.2832, f = ((i + 1) / N) * 6.2832, A = [x + Math.cos(e) * 3.7, g + 15.5, z + Math.sin(e) * 3.7], B = [x + Math.cos(f) * 3.7, g + 15.5, z + Math.sin(f) * 3.7], C = [x, g + 19.5, z], q = (e + f) / 2; b.tri(A, B, C, [Math.cos(q) * 0.74, 0.67, Math.sin(q) * 0.74], [[i, 0], [i + 1, 0], [i + 0.5, 1]], LAYER.glass, '#fff'); bar(b, A, C, 0.05, '#e4e6e6', 4); }
  sign(F, 'SLOVENSKO NARODNO GLEDALIŠČE', '#5a5148', 18.6, top + 0.2, 17, 0.62, 1.36); sign(F, 'SNG', '#e9e6df', 18.6, top + 1.1, 5.2, 1.9, 1.1);
}

/** Covered walk between library and theatre. */
function walkway(b: Builder, g: number) { const S = new Side(b, [111.5, -86.5], [103.3, -56.6], [125, -70]); S.box(-0.5, S.L + 0.5, g + 4.1, g + 4.75, -4.4, 0.5, '#d8d4ca', LAYER.plain, 1, true); for (let a = 0.6; a < S.L; a += 4.6) for (const d of [-0.4, -3.6]) S.box(a - 0.22, a + 0.22, g - 0.5, g + 4.1, d - 0.22, d + 0.22, '#d8d4ca', LAYER.plain, 1, true); }

// ---------- library ----------
function library(b: Builder, g: number, sign: Sign) {
  const O: P2[] = [[116.1, -104.7], [111.5, -87.8], [191.4, -65.7], [188.9, -77.7], [182.6, -96.7], [173, -114.4], [162, -127.8], [125.2, -102.1]], c: P2 = [150, -92], white = '#f3f2ee', roof = 60.7, hi = 65.2;
  const S = new Side(b, O[1], O[2], c), W = new Side(b, O[0], O[1], c), dark = '#4a4f52';
  lid(b, O, roof, 1, '#5d5f61');
  // long white wall: slots below, a framed cut with glass deep inside above
  S.band(0, 34, g - 0.6, g + 4, S.bays(4, 34, 7, 1.5), g + 1.1, g + 2.6, { wall: white, frame: dark, bars: 0, sill: false, depth: 0.4 });
  S.band(0, 34, g + 4, g + 8, S.bays(2, 34, 8, 1.5, (i) => i === 3 || i === 5), g + 5.2, g + 6.7, { wall: white, frame: dark, bars: 0, sill: false, depth: 0.4 }); S.band(0, 34, g + 8, g + 12, S.bays(2, 34, 8, 2.4, (i) => i === 1 || i === 6), g + 9.2, g + 10.7, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 }); S.band(0, 34, g + 12, hi, S.bays(2, 34, 6, 2.6, (i) => i === 4), g + 13.6, g + 15.1, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 });
  S.band(34, S.L, g - 0.6, g + 4.4, S.bays(36, 80, 9, 3.6), g + 1.5, g + 2.15, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.5 });
  const y0 = g + 7.3, y1 = roof - 0.35, a0 = 37, a1 = S.L - 3.4; S.face(34, S.L, g + 4.4, y0, 0, white); S.face(34, a0, y0, roof + 0.9, 0, white); S.face(a1, S.L, y0, roof + 0.9, 0, white); S.face(a0, a1, y1, roof + 0.9, 0, white);
  S.level(a0, a1, -2.6, 0, y0, 1, '#dcdad4'); S.level(a0, a1, -2.6, 0, y1, -1, '#e4e2dc'); S.cheek(a0, y0, y1, -2.6, 0, 1, white); S.cheek(a1, y0, y1, -2.6, 0, -1, white); S.pane(a0, a1, y0, y1, -2.6, LAYER.curtain, 15, 1, 4); for (let a = a0 + 5; a < a1; a += 5.2) S.box(a - 0.1, a + 0.1, y0, y1, -0.3, 0, white, LAYER.plain, 1, true);
  S.face(34, S.L, roof, roof + 0.9, -0.35, white, LAYER.plain, 1, -1); S.level(34, S.L, -0.35, 0, roof + 0.9, 1, white);
  // entrance block with a deep porch
  const back = new Side(b, [115.7, -103.1], [147.4, -94.3], c), en = new Side(b, [147.4, -94.3], [143.2, -79], [130, -90]); back.face(0, back.L, roof - 1, hi, 0, white); en.face(0, en.L, roof, hi, 0, white); en.pane(3, 13, roof + 1.2, hi - 1.2, 0.03, LAYER.curtain, 4, 1, 9); lid(b, [O[0], O[1], S.xz(32), [147.4, -94.3], [115.7, -103.1]], hi, 1, '#8c8d8e');
  const wl = W.L, q0 = 3.2, q1 = 13.4, py = g + 7.6; W.face(0, q0, g - 0.6, py, 0, white); W.face(q1, wl, g - 0.6, py, 0, white); W.level(q0, q1, -5, 0, py, -1, '#dcdad4'); W.cheek(q0, g - 0.6, py, -5, 0, 1, white); W.cheek(q1, g - 0.6, py, -5, 0, -1, white); W.pane(q0, q1, g, py, -5, LAYER.curtain, 4, 2, 6); for (const a of [6.4, 10]) { const p = W.xz(a, -0.7); tube(b, p[0], p[1], g - 0.4, py, 0.28, '#e8e6e0', 14); }
  W.band(0, wl, py, g + 12.2, W.bays(0, wl, 4, 1.9), g + 9.2, g + 10.8, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 }); W.band(0, wl, g + 12.2, hi, W.bays(0.5, wl - 4, 3, 3.1), g + 13.4, g + 15.2, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 });
  for (const s of [W, S]) { const l = s === W ? wl : 32; s.face(0, l, hi, hi + 0.5, 0, white); s.level(0, l, -0.4, 0, hi + 0.5, 1, white); }
  sign(W, 'Goriška knjižnica', '#4a4f52', wl / 2 + 1.5, py + 0.35, 7.6, 1.1, 0.04); sign(W, 'Franceta Bevka', '#4a4f52', wl / 2 + 1.5, py - 0.6, 5.4, 0.8, 0.04);
  // bent glass side with white fins under a wide roof edge
  for (let i = 2; i < O.length; i++) { const e = new Side(b, O[i], O[(i + 1) % O.length], c), k = Math.max(1, Math.round(e.L / 1.6)); e.pane(0, e.L, g - 0.5, roof - 0.4, 0, LAYER.curtain, k, 3, i * 7); for (let a = 0; a < e.L; a += 2.4) e.box(a - 0.06, a + 0.06, g - 0.5, roof - 0.4, 0, 0.45, white); e.box(-0.3, e.L + 0.3, roof - 0.4, roof + 0.5, -0.5, 1.1, white, LAYER.plain, 1, true); for (const f of [4, 8]) e.box(0, e.L, g + f, g + f + 0.35, -0.05, 0.14, '#d3d3cf'); }
}

// ---------- tower block and white bank by the lawn ----------
function skyscraper(b: Builder, g: number) {
  const Q: P2[] = [[-28.7, 3.5], [7.2, 11.8], [4.1, 25], [-31.8, 16.7]], S = sides(b, Q), y0 = g + 4.8, y1 = 92.7, n = 14, h = (y1 - y0) / n, brick = '#d98a66';
  prism(b, shrink(Q, 0.93), g - 0.5, y0, '#fff', LAYER.vitrine, 4, null); lid(b, Q, y0, -1, '#cfcac0'); lid(b, Q, y1, 1, '#a9a7a2');
  S.forEach((s, i) => {
    s.box(-0.2, s.L + 0.2, y0 - 0.5, y0 + 0.3, -0.4, i ? 0.25 : 3.2, '#3f4446', LAYER.plain, 1, true); for (let a = 2; a < s.L; a += 5.2) s.box(a - 0.3, a + 0.3, g - 0.5, y0 - 0.5, -0.7, -0.1, '#8d8a84', LAYER.plain, 1, true);
    const k = i % 2 ? 2 : 19, w = s.L / k, g0 = i % 2 ? 1 : 0.76; let x = 0;
    for (let j = 0; j < k; j++) { const l = (j + 0.5) * w - g0 / 2, r = l + g0; s.face(x, l, y0, y1 + 0.9, 0, brick, LAYER.brick); x = r; s.cheek(l, y0, y1, -0.45, 0, 1, brick); s.cheek(r, y0, y1, -0.45, 0, -1, brick); s.face(l, r, y1, y1 + 0.9, 0, brick, LAYER.brick); for (let f = 0; f < n; f++) { const y = y0 + f * h; s.box(l, r, y, y + 1.05, -0.45, -0.12, '#efece4'); s.pane(l, r, y + 1.05, y + h, -0.45, LAYER.glass, 1, 1, j * 5 + f * 3 + i); } }
    s.face(x, s.L, y0, y1 + 0.9, 0, brick, LAYER.brick); s.level(0, s.L, -0.3, 0, y1 + 0.9, 1, '#e8e4da'); s.face(0, s.L, y1, y1 + 0.9, -0.3, '#d8d3c8', LAYER.plain, 1, -1);
  });
  const F = S[0]; for (const [a, l, t] of [[6, 7, 3.4], [16, 5, 2.4], [25, 6, 3.8]]) F.box(a, a + l, y1, y1 + t, -9.5, -3.5, '#eceae4', LAYER.plain, 1, true); for (const a of [9, 27]) { const p = F.xz(a, -6); tube(b, p[0], p[1], y1 + 3, y1 + 9, 0.06, '#9aa1a4', 5); }
}
function bank(b: Builder, g: number) {
  const Q: P2[] = [[21.2, 17.2], [69.8, 28.6], [63.9, 53.7], [15.2, 42.3]], S = sides(b, Q), white = '#efede7', top = 69, n = 14, fh = (top - g) / 6;
  S.forEach((s, i) => {
    const k = i % 2 ? 7 : n, w = s.L / k, s0 = i ? 99 : 4, s1 = 11, y4 = g + 3.6 * fh;
    for (let f = 0; f < 6; f++) { const y = g + f * fh, o: Band = { wall: white, frame: '#5b6063', bars: 0, sill: false, depth: 0.45 };
      if (i || f > 3) s.band(0, s.L, f ? y : g - 0.6, y + fh, s.bays(0, s.L, k, 1.35), y + 1.3, y + 2.65, o);
      else { s.band(0, s0 * w, f ? y : g - 0.6, y + fh, s.bays(0, s0 * w, s0, 1.35), y + 1.3, y + 2.65, o); s.band(s1 * w, s.L, f ? y : g - 0.6, y + fh, s.bays(s1 * w, s.L, n - s1, 1.35), y + 1.3, y + 2.65, o); } }
    if (!i) { for (let j = s0; j < s1; j++) { const a = j * w; s.face(a, a + 0.75, g - 0.6, y4, 0, white); s.cheek(a + 0.75, g - 0.6, y4, -3, 0, 1, white); s.cheek(a + w, g - 0.6, y4, -3, 0, -1, white); s.pane(a + 0.75, a + w, g, y4, -3, LAYER.curtain, 2, 4, j); } s.face(s0 * w, s1 * w, y4, g + 4 * fh, 0, white); s.level(s0 * w, s1 * w, -3, 0, y4, -1, '#d9d6ce'); }
    s.box(-0.1, s.L + 0.1, top, top + 0.8, -0.5, 0.12, white, LAYER.plain, 1, true);
  });
  lid(b, Q, top, 1, '#aeb6bb'); S[0].box(28, 41, top, top + 3, -20, -11, '#e4e2dc', LAYER.plain, 1, true); S[0].box(7, 14, top, top + 2.2, -18, -10, '#dcdad4', LAYER.plain, 1, true);
}

// ---------- Bevkov trg ----------
function square(b: Builder, w: World, sign: Sign, jets: number[][]) {
  const g = (x: number, z: number) => w.ground(x, z), white = '#eeece6', conc = '#c4beb2', brick = '#c98d72', dark = '#2e3436';
  /** Two-storey block of the square: glass ground floor set back under a deep canopy, upper floor, thick white roof edge. */
  const shops = (Q: P2[], y: number, top: number, o: { up: 'brick' | 'screen' | 'ribs' | 'glass' | 'none'; fascia: string; over?: number; bay?: number; tint?: string }) => {
    const over = o.over ?? 2.2, gf = Math.min(4.1, top - y - 1), bay = o.bay ?? 4.2;
    lid(b, Q, top, 1, '#a9a7a2');
    sides(b, Q).forEach((s, i) => {
      const n = Math.max(1, Math.round(s.L / bay)), W = s.L / n; s.pane(0, s.L, y - 0.4, y + gf, 0, LAYER.vitrine, n, 1, i * 11 + Q[0][0]);
      for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.12, Math.max(0.12, k * W)); s.box(a - 0.09, a + 0.09, y - 0.4, y + gf, 0, 0.12, dark); if (over > 1.5) s.box(a - 0.2, a + 0.2, y - 0.5, y + gf, over - 0.65, over - 0.25, conc, LAYER.plain, 1, true); }
      s.box(0, s.L, y + gf - 0.55, y + gf - 0.45, 0, 0.13, dark); s.box(-over, s.L + over, y + gf, y + gf + 0.75, -0.1, over, o.fascia, LAYER.plain, 1, true);
      const u = y + gf + 0.75; if (o.up === 'none' || top - u < 1) { s.box(-0.2, s.L + 0.2, u, top + 0.4, -0.4, 0.2, white, LAYER.plain, 1, true); return; }
      if (o.up === 'brick') { // brick piers, concrete beams, blinds behind long windows
        const lo = u + 1.0, hi = top - 0.9; s.band(0, s.L, u, top, s.bays(0, s.L, n, W - 0.9), lo, hi, { wall: brick, layer: LAYER.brick, frame: '#5a6063', bars: 2, depth: 0.5, sill: false }); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.2, Math.max(0.2, k * W)); s.box(a - 0.2, a + 0.2, u, top + 0.5, 0, 0.55, conc); } s.box(0, s.L, lo - 0.3, lo, 0, 0.3, conc);
      } else if (o.up === 'glass') { s.pane(0, s.L, u, top - 0.4, 0, LAYER.curtain, n * 2, 1, i * 3); }
      else { s.face(0, s.L, u, top, 0.15, o.up === 'screen' && i % 2 ? white : o.tint ?? white, o.up === 'screen' ? (i % 2 ? LAYER.plain : LAYER.screen) : LAYER.ribs, o.up === 'screen' ? 2.4 : 1.6); }
      s.box(-1.1, s.L + 1.1, top - 0.35, top + 0.55, -0.6, 1.1, o.up === 'glass' ? '#4b5356' : white, LAYER.plain, 1, true);
    });
  };
  const E: P2[] = [[-89.4, -126], [-117.1, -18.9], [-102, -15.1], [-74.4, -122.1]]; shops(E, 45.9, 54.4, { up: 'brick', fascia: '#1f63ad', over: 2.6, bay: 4.4 });
  const M: P2[] = [[-81.3, -154.4], [-86.3, -133.3], [-52.3, -130.7], [-49.9, -140.7], [-57.2, -154.4], [-71.6, -157.8]]; shops(M, 45.9, 55.6, { up: 'screen', fascia: white, over: 2.4, tint: '#c23a5d' });
  shops([[-146.8, -123.3], [-152.2, -103], [-113.2, -92.6], [-107.8, -112.9]], 45.4, 51, { up: 'none', fascia: white, over: 2.8 }); shops([[-154.1, -125.2], [-151.1, -136.5], [-137.3, -132.9], [-140.3, -121.6]], 45.3, 51, { up: 'none', fascia: white, over: 1 });
  shops([[-134.9, -93.3], [-110.3, -87.1], [-119.8, -49.9], [-144.3, -56.1]], 46.1, 55.8, { up: 'ribs', fascia: '#3a4144', over: 2.4, tint: '#d9d4c9' });
  shops([[-143.1, -53], [-125.8, -48.3], [-134.9, -14.4], [-152.2, -19]], 46.2, 55.5, { up: 'glass', fascia: white, over: 1.6 });
  const F = new Side(b, E[0], E[1], [-95, -70]), T = new Side(b, M[0], M[1], [-65, -145]), N = new Side(b, [-113.2, -92.6], [-107.8, -112.9], [-130, -108]), D = new Side(b, [-134.9, -93.3], [-110.3, -87.1], [-127, -72]), X = new Side(b, [-125.8, -48.3], [-134.9, -14.4], [-140, -34]);
  for (const [s, t, c, a, y, W, H, d] of [[F, 'Mladinska knjiga', '#fff', 20, 50.08, 8, 0.6, 2.62], [F, 'BEVKOV TRG', '#fff', 52, 50.08, 7, 0.6, 2.62], [F, 'ZADRUGA', '#fff', 78, 50.08, 5, 0.6, 2.62], [T, 'MODNI DOM', '#3a3f41', 10.8, 50.05, 7, 0.62, 2.42], [N, 'FABRIKA', '#c22f2b', 10, 49.62, 5, 0.6, 2.82], [D, 'dm', '#d8262c', 12, 50.25, 3, 0.62, 2.42], [X, 'X CENTER', '#2e3436', 17, 50.35, 6, 0.62, 1.62]] as [Side, string, string, number, number, number, number, number][]) sign(s, t, c, a, y, W, H, d);
  // fountain: pale blocks with low jets between them
  for (const [x, z, a, l, h] of [[-107, -127, 2.3, 0.9, 0.75], [-102, -129.5, 1.7, 0.8, 0.5], [-111, -123, 1.9, 0.7, 0.6], [-104, -122, 2.6, 0.9, 0.95], [-99, -125, 1.2, 1.1, 0.55], [-109, -132, 1.4, 0.9, 0.45]]) { const y = g(x, z); b.box(x, y - 0.2, z, a, y + h, l, 0.25, '#ece7da'); }
  b.box(-105, g(-105, -126) - 0.3, -126, 9.5, g(-105, -126) + 0.035, 6.6, 0.25, '#6f7f80'); for (let i = 0; i < 14; i++) { const x = -112 + (i % 7) * 2.3, z = -129 + Math.floor(i / 7) * 5 + (i % 7) * 0.6; jets.push([x, g(x, z), z, 0.7 + rnd(i) * 0.7]); }
  // cafe parasols and tables, bench islands round trees, lamps, poster columns
  const cafe = (x: number, z: number, col: string) => { const y = g(x, z); tube(b, x, z, y, y + 2.6, 0.035, '#d9d9d6', 5); tube(b, x, z, y + 2.25, y + 2.85, 1.75, col, 8, 0.05); for (const [i, k] of [[-1, -1], [1, 1], [-1, 1]]) { const a = x + i * 0.95, c = z + k * 0.85; tube(b, a, c, y, y + 0.72, 0.04, dark, 5); tube(b, a, c, y + 0.72, y + 0.76, 0.38, '#b98a57', 10); for (const [p, q] of [[0.62, 0], [-0.62, 0]]) { b.box(a + p, y + 0.44, c + q, 0.2, y + 0.48, 0.2, 0, '#7d8a8e'); b.box(a + p * 1.3, y + 0.48, c + q, 0.02, y + 0.9, 0.2, 0, '#7d8a8e'); for (const e of [-0.17, 0.17]) b.box(a + p + e, y, c + e, 0.015, y + 0.44, 0.015, 0, dark); } } };
  for (let i = 0; i < 4; i++) { cafe(-101.5 + i * 0.95, -98 - i * 4.4, i % 2 ? '#c4513f' : '#efe9da'); cafe(-92 + i * 1.1, -137 - i * 4.4, '#efe9da'); }
  const island = (x: number, z: number, t: number) => { const y = g(x, z); b.box(x, y, z, 2.6, y + 0.34, 1.05, t, '#33393b'); for (let i = -4; i <= 4; i++) b.box(x - Math.sin(t) * i * 0.24, y + 0.36, z + Math.cos(t) * i * 0.24, 2.7, y + 0.45, 0.095, t, i % 3 ? '#9a6a42' : '#8a5c38'); };
  for (const [x, z] of [[-84, -165], [-96, -168], [-108, -150], [-122, -40], [-118, -60], [-114, -76]]) island(x, z, 0.25);
  for (const [x, z] of [[-98, -152], [-88, -120], [-117, -138], [-107, -84], [-114, -56], [-121, -30]]) { const y = g(x, z); b.box(x, y, z, 0.09, y + 6.2, 0.09, 0.25, '#2b3032'); b.box(x + 0.5, y + 6.05, z + 0.13, 0.6, y + 6.2, 0.1, 0.25, '#2b3032'); }
  for (const [x, z, c] of [[-93, -160, '#c8a24a'], [-112, -146, '#4d8a9a']] as [number, number, string][]) { const y = g(x, z); tube(b, x, z, y, y + 2.7, 0.62, c, 16); tube(b, x, z, y + 2.7, y + 2.95, 0.74, dark, 16); }
}

// ---------- Eda ----------
function eda(b: Builder, w: World, sign: Sign) {
  const g = 45, pod: P2[] = [[-195.3, -45], [-215.7, 24], [-174, 8.5], [-171.5, -2], [-161.4, -12.2], [-155.9, -34.6], [-179.1, -40.2]], y1 = 55.1, white = '#f1f1ee', c = mid(pod);
  pod.forEach((q, i) => { const s = new Side(b, q, pod[(i + 1) % pod.length], [-185, -10]), n = Math.max(1, Math.round(s.L / 3)); s.pane(0, s.L, g - 0.5, y1 - 1.6, 0, LAYER.vitrine, n, 2, i * 9); for (let k = 0; k <= n; k++) s.box((k * s.L) / n - 0.05, (k * s.L) / n + 0.05, g - 0.5, y1 - 1.6, 0, 0.14, '#8a9294'); s.box(-0.3, s.L + 0.3, y1 - 1.6, y1 + 0.3, -0.5, 0.8, white, LAYER.plain, 1, true); s.box(0, s.L, g + 4.2, g + 4.7, -0.1, 0.3, white); });
  lid(b, pod, y1, 1, '#c9c7c1');
  // broad white stair up to the terrace
  const S = new Side(b, [-151.5, 0.1], [-215.7, 24], [-160, -20]), n = 30, run = 24 / n; for (let i = 0; i < n; i++) S.box(i * run, 24, g - 0.4 + ((i ? i : 0) * 10) / n, g + ((i + 1) * 10) / n, -11.5, -0.35, i % 10 === 9 ? '#d5d3cc' : '#e3e1da');
  for (const [d0, d1] of [[-0.35, 0], [-11.9, -11.5]]) for (const d of [d0, d1]) b.quad(S.p(-0.4, g - 0.5, d), S.p(24, g - 0.5, d), S.p(24, y1 + 1, d), S.p(-0.4, g + 1.1, d), [S.p(0, 0, 1)[0] - S.A[0], 0, S.p(0, 0, 1)[2] - S.A[1]].map((v) => v * (d === d1 && d0 > -1 ? 1 : d === d0 && d0 > -1 ? -1 : d === d1 ? 1 : -1)), 1, 1, LAYER.plain, white); for (const d of [-0.35, -11.9]) b.quad(S.p(-0.4, g + 1.1, d), S.p(24, y1 + 1, d), S.p(24, y1 + 1, d + 0.38), S.p(-0.4, g + 1.1, d + 0.38), [0, 1, 0], 1, 1, LAYER.plain, white);
  // printed-glass tower leaning in slightly, four floors of flats on top behind white slabs
  const T: P2[] = [[-214.8, 21.2], [-210.6, 22.4], [-192, 15.5], [-175.8, -39.3], [-195.3, -45]], tc = mid(T), fl = 11, h = 3.45, k = (y: number) => 1 - ((y - y1) / 53) * 0.13; prism(b, shrink(T, 0.93, tc), y1, y1 + 3.2, '#fff', LAYER.curtain, 3.2, null); let y = y1 + 3.2; lid(b, shrink(T, k(y), tc), y, -1, white);
  for (let f = 0; f < fl; f++, y += h) { const A = shrink(T, k(y), tc), B = shrink(T, k(y + h), tc); A.forEach((q, i) => { const j = (i + 1) % A.length, L = Math.hypot(A[j][0] - q[0], A[j][1] - q[1]), s = new Side(b, q, A[j], tc), N = [s.p(0, 0, 1)[0] - q[0], 0, s.p(0, 0, 1)[2] - q[1]], m = Math.max(1, Math.round(L / 3)), v = f * 3 + i * 17; b.tri([q[0], y, q[1]], [A[j][0], y, A[j][1]], [B[j][0], y + h, B[j][1]], N, [[v, f], [v + m, f], [v + m, f + 1]], LAYER.frit, '#fff'); b.tri([q[0], y, q[1]], [B[j][0], y + h, B[j][1]], [B[i][0], y + h, B[i][1]], N, [[v, f], [v + m, f + 1], [v, f + 1]], LAYER.frit, '#fff'); }); }
  for (let f = 0; f < 4; f++, y += 3.1) { const O = shrink(T, k(y) + 0.012, tc); prism(b, O, y, y + 0.32, white, LAYER.plain, 1, '#d9d7d0', true); prism(b, shrink(T, k(y) - 0.11, tc), y + 0.32, y + 3.1, '#fff', LAYER.curtain, 2.8, null); O.forEach((q, i) => { const s = new Side(b, q, O[(i + 1) % O.length], tc); s.box(0, s.L, y + 1.25, y + 1.32, -0.12, -0.06, '#b9bfc1', LAYER.plain, 1, true); for (let a = 0; a < s.L; a += 5.5) s.box(a, a + 0.18, y + 0.3, y + 3.1, -1.6, -0.1, white, LAYER.plain, 1, true); }); }
  prism(b, shrink(T, k(y) + 0.02, tc), y, y + 0.5, white, LAYER.plain, 1, '#b9b7b1', true); prism(b, shrink(T, 0.4, tc), y + 0.5, y + 3, '#c9cccd'); void c;
  sign(S, 'EDA CENTER', '#4a5255', 34, y1 - 1.15, 6, 0.9, 0.83);
  // Ikarus, the monument to Edvard Rusjan: two tall folded wings and a low one
  const ix = -142.1, iz = -5.5, iy = w.ground(ix, iz); for (const [dx, H, r] of [[-1.35, 8.2, 0.75], [1.35, 8.6, 0.75], [0, 3.1, 0.7]]) { const x = ix + dx, m = H * 0.36; tube(b, x, iz, iy, iy + m, 0.16, '#efeee9', 4, r); tube(b, x, iz, iy + m, iy + H, r, '#efeee9', 4, H > 4 ? 0.03 : 0.3); }
  for (const s of [-1, 1]) b.box(ix + s * 0.7, iy + 2.2, iz, 0.75, iy + 2.75, 0.22, 0, '#efeee9');
  const X = new Side(b, [-139, 4], [-130.5, 6.5], [-137, -5]); X.box(0, 8.6, iy - 0.2, iy + 0.22, -0.9, 0.5, '#6c7476', LAYER.plain, 1, true); sign(X, 'GO! 2025', '#25b5ad', 4.3, iy + 0.2, 8.2, 2, -0.1); sign(X, 'GO! 2025', '#25b5ad', 4.3, iy + 0.2, 8.2, 2, -0.22);
}

// ---------- Perla ----------
function perla(b: Builder, sign: Sign) {
  const g = 47, white = '#dcd3ca', wing = (Q: P2[], n: number, cut: number, far: 0 | 1) => { // long bands; each floor a little shorter at the far end
    const [A, B, C, D] = Q, mix = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; for (let f = 0; f < n; f++) { const y = g + f * 3.55, t = 1 - Math.max(0, f - 2) * cut, R: P2[] = far ? [A, mix(A, B, t), mix(D, C, t), D] : [mix(B, A, t), B, C, mix(C, D, t)], c = mid(R);
      if (f < 2) { prism(b, shrink(R, 0.985, c), y - (f ? 0 : 0.5), y + 3.05, '#fff', LAYER.vitrine, 3.4, null); prism(b, R, y + 3.05, y + 3.55, white, LAYER.plain, 1, '#aaa59c', true); }
      else { prism(b, R, y, y + 1.45, white, LAYER.plain, 1, '#aaa59c', true); prism(b, shrink(R, 0.975, c), y + 1.45, y + 3.55, '#fff', LAYER.curtain, 2.3, '#aaa59c'); } if (f === n - 1) prism(b, R, y + 3.55, y + 4.2, white, LAYER.plain, 1, '#98948b', true); } };
  wing([[67.5, -325.9], [56, -283.4], [71.7, -279.1], [82.7, -322.5]], 7, 0.075, 0); wing([[49.8, -262.6], [156.3, -234.9], [161.2, -254.6], [56, -283.4]], 8, 0.07, 1);
  // dark glass blade between the wings, highest at its edge
  const tip: P2 = [42.5, -276.2], l: P2 = [61, -292], r: P2 = [58, -258.5], bk: P2 = [70, -271.5], hy = (p: P2) => 86 - Math.hypot(p[0] - tip[0], p[1] - tip[1]) * 0.42;
  const glass = (p: P2, q: P2) => { const s = new Side(b, p, q, [60, -273]), n = Math.round(s.L / 1.5), N = [s.p(0, 0, 1)[0] - p[0], 0, s.p(0, 0, 1)[2] - p[1]]; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, A = s.xz(t0 * s.L), B = s.xz(t1 * s.L), y = hy([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]), m = (y - g) / 3.2; b.tri([A[0], g - 0.5, A[1]], [B[0], g - 0.5, B[1]], [B[0], y, B[1]], N, [[i, 0], [i + 1, 0], [i + 1, m]], LAYER.curtain, '#fff'); b.tri([A[0], g - 0.5, A[1]], [B[0], y, B[1]], [A[0], y, A[1]], N, [[i, 0], [i + 1, m], [i, m]], LAYER.curtain, '#fff'); s.box(t0 * s.L - 0.04, t0 * s.L + 0.04, g, y, 0, 0.14, '#2f3b45'); } };
  glass(tip, l); glass(tip, r); glass(l, bk); glass(r, bk); lid(b, [tip, l, bk, r], 72, 1, '#6c757b');
  // round canopy with a timber underside
  const C: P2[] = [[57.2, -354.6], [54.3, -348.2], [53.3, -342.3], [55.5, -331.8], [51.4, -313.2], [47.1, -316.4], [42.4, -316.2], [38.2, -309.3], [38, -303.9], [41.6, -296.4], [46.6, -294.1], [41.1, -285.3], [40, -280.9], [43.7, -272.2], [42.4, -267], [47.4, -259.6], [53.4, -258.2], [62, -262], [58, -283.4], [67.5, -325.9], [73.5, -350.3]];
  lid(b, C, g + 5.1, -1, '#b0713f'); prism(b, C, g + 5.1, g + 5.9, '#9a6040', LAYER.plain, 1, '#8d8a84'); for (const i of [1, 4, 6, 8, 10, 12, 14]) { const q = C[i], m: P2 = [q[0] * 0.8 + 57 * 0.2, q[1] * 0.8 - 300 * 0.2]; bar(b, [m[0], g - 0.4, m[1]], [q[0] * 0.92 + 57 * 0.08, g + 5.1, q[1] * 0.92 - 300 * 0.08], 0.16, '#c9ccce', 8); }
  const S = new Side(b, tip, l, [60, -273]); sign(S, 'PERLA', '#e9eef2', 13, g + 6.4, 7, 1.6, 0.3); const E = new Side(b, [49.8, -262.6], [156.3, -234.9], [105, -260]); sign(E, 'PERLA CASINÒ & HOTEL', '#f3efe6', 30, g + 7.35, 15, 1.1, 0.2);
}

// ---------- railway station ----------
function station(b: Builder, w: World, sign: Sign) {
  const A: P2 = [-1031, 57.7], B: P2 = [-1048.6, 125.5], inn: P2 = [-1033, 94], c = '#ffd98f', pale = '#fbe9c4', rough = '#f7cd86', rim = '#fbeed0', F = new Side(b, A, B, inn), g = Math.min(w.ground(-1032, 60), w.ground(-1049, 122)) , L = F.L, D = 13.2, m = L / 2, y1 = g + 5.1, y2 = y1 + 4.9, y3 = y2 + 4.1;
  /** Three storeys: rusticated arches, tall windows with pediments, small ones between round plaques. */
  const front = (s: Side, a0: number, a1: number, n: number, high: number, door = false) => {
    s.band(a0, a1, g - 0.6, y1, s.bays(a0, a1, n, door ? 1.75 : 1.25), door ? g + 0.05 : g + 1.1, g + (door ? 3.9 : 3.7), { wall: rough, layer: LAYER.ashlar, tile: 1.7, rim: pale, arch: true, sill: !door, frame: door ? '#3a2a20' : '#efe6d6', cross: [0.98], depth: 0.35 }); s.box(a0, a1, y1 - 0.18, y1 + 0.14, 0, 0.24, rim);
    s.band(a0, a1, y1, y2, s.bays(a0, a1, n, 1.25), y1 + 1.15, y1 + 3.35, { wall: c, rim, cross: [0.66], pediment: true, frame: '#6f5138', blind: 0.25 }); s.box(a0, a1, y2 - 0.12, y2 + 0.16, 0, 0.26, rim); if (high < 3) return;
    s.band(a0, a1, y2, y3, s.bays(a0, a1, n, 1.2), y2 + 1.1, y2 + 2.75, { wall: c, rim, cross: [], frame: '#6f5138', blind: 0.25 });
    const W = (a1 - a0) / n; for (let i = 1; i < n; i++) { const p = s.p(a0 + i * W, y2 + 1.95, 0), q = s.p(a0 + i * W, y2 + 1.95, 0.1); bar(b, p, q, 0.46, rim, 12); bar(b, p, s.p(a0 + i * W, y2 + 1.95, 0.13), 0.28, c, 12); }
  };
  const cornice = (s: Side, a0: number, a1: number, y: number) => { s.box(a0 - 0.7, a1 + 0.7, y + 0.35, y + 0.75, -0.3, 0.8, rim); s.box(a0, a1, y, y + 0.35, 0, 0.3, rim); for (let a = a0 + 0.3; a < a1; a += 0.8) s.box(a, a + 0.3, y + 0.08, y + 0.36, 0, 0.62, pale); };
  const p = 14.6, r = 6.6; front(F, 0, m - p, 6, 3); front(F, m + p, L, 6, 3);
  const M = new Side(b, F.xz(0, 0.8), F.xz(L, 0.8), inn), R = new Side(b, F.xz(0, 1.7), F.xz(L, 1.7), inn); front(M, m - p + r, m + p - r, 5, 3, true); front(R, m - p, m - p + r, 1, 3); front(R, m + p - r, m + p, 1, 3);
  for (const a of [m - p, m - p + r, m + p - r, m + p]) for (const s of [-1, 1]) F.cheek(a, g - 0.6, y3 + 0.4, 0, 1.7, s, c);
  for (const a of [m - p + 0.45, m - p + r - 0.45, m + p - r + 0.45, m + p - 0.45]) R.box(a - 0.38, a + 0.38, y1 + 0.1, y3 - 0.1, 0, 0.22, pale);
  const K = new Side(b, F.xz(0, -D), F.xz(L, -D), inn), a = new Side(b, F.xz(0), F.xz(0, -D), inn), e = new Side(b, F.xz(L), F.xz(L, -D), inn); front(K, 0, L, 17, 3); front(a, 0, D, 3, 3); front(e, 0, D, 3, 3);
  cornice(F, 0, m - p, y3); cornice(F, m + p, L, y3); cornice(M, m - p + r, m + p - r, y3); cornice(R, m - p, m - p + r, y3); cornice(R, m + p - r, m + p, y3); for (const s of [K, a, e]) cornice(s, 0, s.L, y3);
  const slate = '#6b7078', ry = y3 + 0.75; hip(F, -0.8, L + 0.8, 0.8, -D - 0.8, ry, 3.6, slate, LAYER.tiles); for (const q of [m - p + r / 2, m + p - r / 2]) { hip(F, q - r / 2 - 0.5, q + r / 2 + 0.5, 2.4, -D / 2, ry, 2.2, slate, LAYER.tiles); const T = new Side(b, F.xz(0, 1.75), F.xz(L, 1.75), inn); T.box(q - 2.5, q + 2.5, ry, ry + 1.3, -1, 0, pale, LAYER.plain, 1, true); bar(b, T.p(q, ry + 1.35, -1), T.p(q, ry + 1.35, 0.04), 1.2, pale, 18); bar(b, T.p(q, ry + 1.35, -1), T.p(q, ry + 1.35, 0.1), 0.6, '#3a4247', 16); T.box(q - 3, q + 3, ry - 0.1, ry + 0.15, -1, 0.3, rim); bar(b, T.p(q, ry + 2.4, -0.7), T.p(q, ry + 8, -0.7), 0.05, '#8a8f91', 5); }
  for (let i = 0; i < 14; i++) for (const d of [-3.6, -9.6]) { const q = 3 + i * ((L - 6) / 13) + rnd(i, d) * 1.2, t = rnd(i, d + 1); F.box(q - 0.45, q + 0.45, ry + 1.2, ry + 3.9 + t * 0.7, d - 0.35, d + 0.35, '#c46a50', LAYER.brick, 1, true); F.box(q - 0.55, q + 0.55, ry + 3.9 + t * 0.7, ry + 4.1 + t * 0.7, d - 0.45, d + 0.45, '#7d3d2f', LAYER.plain, 1, true); }
  // balcony on green ironwork over the doors
  M.box(m - 6.6, m + 6.6, y1 - 0.05, y1 + 0.12, 0, 1.9, '#2f5a4a', LAYER.plain, 1, true); for (let q = m - 6.5; q <= m + 6.5; q += 0.26) M.box(q - 0.015, q + 0.015, y1 + 0.1, y1 + 1.05, 1.82, 1.86, '#2f5a4a'); M.box(m - 6.6, m + 6.6, y1 + 1.05, y1 + 1.12, 1.79, 1.89, '#2f5a4a'); for (const q of [m - 6, m - 2.1, m + 2.1, m + 6]) bar(b, M.p(q, y1 - 0.1, 1.7), M.p(q, y1 - 1.2, 0.05), 0.05, '#2f5a4a', 5);
  sign(M, 'NOVA GORICA', '#3c2f22', m, y1 + 0.2, 5, 0.62, 1.92); sign(M, 'E.U. NOVA GORICA', '#f0ece0', m, y1 - 0.72, 4, 0.5, 0.3);
  // lower wings
  for (const [q0, q1] of [[-25, 0], [L, L + 26]]) { const s = new Side(b, F.xz(q0, -1.2), F.xz(q1, -1.2), inn), k = new Side(b, F.xz(q0, -11), F.xz(q1, -11), inn), x = q0 < 0 ? q0 : q1, o = new Side(b, F.xz(x, -1.2), F.xz(x, -11), F.xz((q0 + q1) / 2, -6)); front(s, 0, s.L, 6, 2); front(k, 0, k.L, 6, 2); front(o, 0, o.L, 2, 2); for (const t of [s, k, o]) cornice(t, 0, t.L, y2); hip(F, q0 - 0.6, q1 + 0.6, -0.5, -11.7, y2 + 0.75, 2.3, slate); for (const i of [0.25, 0.6]) { const v = q0 + (q1 - q0) * i; F.box(v - 0.4, v + 0.4, y2 + 1.4, y2 + 4, -6.5, -5.8, '#c46a50', LAYER.brick, 1, true); } }
  // platform roof on green columns
  const U = new Side(b, [-1042.2, 151.5], [-1007.2, 16.5], [-1040, 70]), uy = w.ground(-1008, 60); U.box(0, U.L, uy + 4.6, uy + 4.75, -0.3, 6.6, '#7d8487', LAYER.plain, 1, true); U.box(0, U.L, uy + 4.35, uy + 4.75, 6.4, 6.6, '#2f6b57', LAYER.plain, 1, true); for (let q = 3; q < U.L; q += 6.4) { const x = U.xz(q, 4.6); tube(b, x[0], x[1], uy - 0.4, uy + 4.6, 0.11, '#2f6b57', 8); tube(b, x[0], x[1], uy - 0.4, uy + 0.9, 0.2, '#2f6b57', 8); bar(b, U.p(q, uy + 3.2, 4.6), U.p(q, uy + 4.5, 6.2), 0.05, '#2f6b57', 5); bar(b, U.p(q, uy + 3.2, 4.6), U.p(q, uy + 4.5, 2.6), 0.05, '#2f6b57', 5); }
}

// ---------- churches ----------
function kostanjevica(b: Builder, w: World) {
  const Q: P2[] = [[-974, 654.4], [-990, 650.2], [-983, 621.9], [-966.5, 626]], g = Math.min(...Q.map((q) => w.ground(q[0], q[1]))), [F, W, N, E] = sides(b, Q), white = '#f4f1e9', grey = '#b9b6ae', top = 104.1, L = F.L, m = L / 2, h = 4.7;
  for (const S of [W, E]) { S.band(0, S.L, g - 1, top - 5.2, S.bays(0, S.L, 5, 1.1), top - 9.6, top - 7.6, { wall: white, rim: grey, cross: [0.5] }); S.band(0, S.L, top - 5.2, top, S.bays(0, S.L, 4, 2.2), top - 3.8, top - 1.6, { wall: white, rim: grey, arch: true, sill: false }); S.box(0, S.L, top - 0.1, top + 0.3, -0.2, 0.5, grey); }
  N.face(0, N.L, g - 1, top, 0, white); N.gable(0, N.L, top, 4.6, 0, white);
  // front: raised middle with lunette, niche, pediment and spikes
  F.band(0, m - h, g - 1, top - 1.6, F.bays(0, m - h, 1, 1.05), top - 9, top - 6.8, { wall: white, rim: grey, cross: [0.5] }); F.band(m + h, L, g - 1, top - 1.6, F.bays(m + h, L, 1, 1.05), top - 9, top - 6.8, { wall: white, rim: grey, cross: [0.5] });
  const C = new Side(b, F.xz(0, 0.5), F.xz(L, 0.5), [-980, 637]); C.band(m - h, m + h, g - 1, g + 5.4, [[m - 1.15, m + 1.15]], g + 0.1, g + 3.7, { wall: white, rim: grey, frame: '#4c3526', sill: false }); C.band(m - h, m + h, g + 5.4, top - 5, C.bays(m - h, m + h, 3, 1.1), top - 9, top - 6.6, { wall: white, rim: grey, cross: [0.5] }); C.band(m - h, m + h, top - 5, top + 1.6, [[m - 2.4, m + 2.4]], top - 3.9, top - 0.3, { wall: white, rim: grey, arch: true, bars: 2, cross: [0.95], sill: true });
  for (const s of [-1, 1]) { C.cheek(m + s * h, g - 1, top + 1.6, -0.5, 0, s, white); C.cheek(m + s * h, top - 2, top + 1.6, -3, 0, s, white); C.box(m + s * h - 0.35, m + s * h + 0.35, g, top + 1.4, 0, 0.14, grey); C.box(m + s * (h - 2.9) - 0.25, m + s * (h - 2.9) + 0.25, g + 5.4, top - 5, 0, 0.1, grey); bar(b, C.p(m + s * (h - 0.4), top + 2.1, -0.3), C.p(m + s * (h - 0.4), top + 4.2, -0.3), 0.26, grey, 8, 0.03); }
  for (const y of [g + 5.4, top - 5, top + 1.6]) C.box(m - h - 0.3, m + h + 0.3, y - 0.15, y + 0.25, 0, 0.4, grey); C.gable(m - h - 0.3, m + h + 0.3, top + 1.85, 2.4, 0.1, white); for (const [d, n] of [[0.5, 1]] as const) for (const s of [-1, 1]) bar(b, C.p(m + s * (h + 0.3), top + 1.9, d * 0.5), C.p(m, top + 4.35, d * 0.5 * n), 0.17, grey, 5); bar(b, C.p(m, top + 4.3, 0), C.p(m, top + 5.8, 0), 0.05, '#4b4b48', 5); bar(b, C.p(m - 0.4, top + 5.3, 0), C.p(m + 0.4, top + 5.3, 0), 0.05, '#4b4b48', 5);
  for (const [x0, x1] of [[0, m - h], [m + h, L]]) F.box(x0 - 0.3, x1 + 0.3, top - 1.6, top - 1.2, -0.2, 0.45, grey); hip(E, -0.4, E.L, 0.6, -17.1, top + 0.3, 4.6, '#b9624a', LAYER.tiles, false);
  // bell tower beside it
  const x = -972.3, z = 647.9, T: P2[] = [[-973.9, 645.6], [-970, 646.6], [-970.9, 650.2], [-974.8, 649.2]], ty = 109.6; prism(b, T, g - 1, ty, white, LAYER.plain, 1, grey); for (const y of [g + 9, top + 1]) prism(b, shrink(T, 1.09), y, y + 0.3, grey, LAYER.plain, 1, grey, true);
  for (const s of sides(b, T)) s.band(0, s.L, ty, ty + 4, s.bays(0, s.L, 1, 1.5), ty + 0.5, ty + 3.4, { wall: white, rim: grey, arch: true, depth: 0.5, bars: 0, frame: '#3a3a38', glass: LAYER.plain }); prism(b, shrink(T, 1.14), ty + 4, ty + 4.45, grey, LAYER.plain, 1, grey, true);
  tube(b, x, z, ty + 4.45, ty + 6.4, 1.5, white, 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + 0.39; b.box(x + Math.cos(a) * 1.42, ty + 4.7, z + Math.sin(a) * 1.42, 0.06, ty + 6.1, 0.34, a, '#3a3a38'); } tube(b, x, z, ty + 6.4, ty + 6.7, 1.75, grey, 8); tube(b, x, z, ty + 6.7, ty + 7.9, 1.6, '#b9624a', 8, 0.1); bar(b, [x, ty + 7.8, z], [x, ty + 9.6, z], 0.05, '#4b4b48', 5); bar(b, [x - 0.4, ty + 9, z], [x + 0.4, ty + 9, z], 0.05, '#4b4b48', 5);
}
function solkan(b: Builder, w: World) {
  const Q: P2[] = [[116.6, -1835.8], [113.7, -1823.8], [146.3, -1815.4], [149.4, -1827.6]], g = Math.min(...Q.map((q) => w.ground(q[0], q[1]))), [F, S, E, N] = sides(b, Q), stone = '#cfcac0', rim = '#e4e0d6', top = g + 11.2, L = F.L, m = L / 2, A = { layer: LAYER.ashlar, tile: 1.8 };
  for (const s of [S, N]) { s.band(0, s.L, g - 1, top, s.bays(2, s.L - 4, 4, 2), top - 4.6, top - 2, { wall: '#eeeae0', rim, arch: true, bars: 2 }); s.box(0, s.L, top - 0.1, top + 0.25, -0.2, 0.45, rim); } E.face(0, E.L, g - 1, top, 0, '#eeeae0'); E.gable(0, E.L, top, 3.6, 0, '#eeeae0');
  F.band(0, L, g - 1, g + 5, [[m - 1.05, m + 1.05]], g + 0.2, g + 3.7, { wall: stone, ...A, rim, frame: '#7a2f22', sill: false, glass: LAYER.plain, depth: 0.3 }); F.face(m - 1, m + 1, g + 0.2, g + 3.7, -0.26, '#8a3a2a'); F.band(0, L, g + 5, top, [[m - 2, m + 2]], top - 3.6, top - 0.8, { wall: stone, ...A, rim, arch: true, bars: 2, cross: [0.9] }); F.gable(0, L, top, 3.6, 0.12, '#c6c0b4'); for (const s of [-1, 1]) bar(b, F.p(m + s * m, top + 0.05, 0.12), F.p(m, top + 3.75, 0.12), 0.2, rim, 5); F.box(-0.2, L + 0.2, top - 0.15, top + 0.12, 0, 0.35, rim); F.box(m - 1.7, m + 1.7, g + 4, g + 4.35, 0, 0.5, rim); F.gable(m - 1.7, m + 1.7, g + 4.35, 0.8, 0.4, rim);
  for (const a of [0.4, L - 0.4]) F.box(a - 0.4, a + 0.4, g - 1, top, 0, 0.18, stone, LAYER.ashlar, 1.8); bar(b, F.p(m, top + 3.6, 0), F.p(m, top + 5, 0), 0.05, '#4b4b48', 5); hip(S, -0.3, S.L + 0.3, 0.6, -13, top + 0.25, 3.7, '#bd6a4e', LAYER.tiles, false);
  // stone bell tower with a red pyramid
  const T: P2[] = [[139.2, -1831.4], [143.8, -1830.3], [142.8, -1826.6], [138.2, -1827.7]], ty = g + 19.4; prism(b, T, g - 1, ty, stone, LAYER.ashlar, 1.8, rim); for (const s of sides(b, T)) s.band(0, s.L, ty, ty + 4.2, s.bays(0.4, s.L - 0.4, 2, 0.95), ty + 0.7, ty + 3.3, { wall: stone, rim, arch: true, bars: 0, frame: '#33322f', depth: 0.45, glass: LAYER.plain }); prism(b, shrink(T, 1.12), ty + 4.2, ty + 4.6, rim, LAYER.plain, 1, rim, true); const c = mid(T), R = shrink(T, 1.06), y = ty + 4.6; R.forEach((q, i) => { const r = R[(i + 1) % 4], n = [(q[0] + r[0]) / 2 - c[0], 0.9, (q[1] + r[1]) / 2 - c[1]], l = Math.hypot(...(n as [number, number, number])); b.tri([q[0], y, q[1]], [r[0], y, r[1]], [c[0], y + 5, c[1]], n.map((v) => v / l), [[0, 0], [2.4, 0], [1.2, 2.7]], LAYER.tiles, '#b5563f'); }); bar(b, [c[0], y + 4.9, c[1]], [c[0], y + 6.6, c[1]], 0.05, '#4b4b48', 5);
}

// ---------- Vila Rafut ----------
function rafut(b: Builder, w: World) {
  const Q: P2[] = [[-769.7, 899.1], [-752.7, 903.9], [-758.2, 923.7], [-767.8, 921], [-766.9, 917.7], [-771.4, 916.5], [-769.5, 909.5], [-772.4, 908.7]], g = Math.min(...Q.map((q) => w.ground(q[0], q[1]))), brick = '#d59a7e', wood = '#5c4636', stone = '#d8cdb8', top = 83.8, c = mid(Q);
  Q.forEach((q, i) => { const s = new Side(b, q, Q[(i + 1) % Q.length], [-763, 911]), n = Math.max(1, Math.round(s.L / 3.8)), o: Band = { wall: brick, layer: LAYER.brick, rim: stone, arch: true, frame: '#4b3a2d', depth: 0.3 };
    s.box(0, s.L, g - 1, g + 1.1, -0.1, 0.16, stone, LAYER.ashlar, 1.6); s.band(0, s.L, g + 1.1, g + 6, s.bays(0, s.L, n, 1.15), g + 2, g + 4.7, o); s.box(0, s.L, g + 5.9, g + 6.15, 0, 0.12, stone); s.band(0, s.L, g + 6, top, s.bays(0, s.L, n, 1.05), g + 7, g + 9.6, o);
    s.box(-0.9, s.L + 0.9, top, top + 0.22, -0.5, 1.15, wood, LAYER.plain, 1, true); for (let a = 0; a < s.L; a += 0.42) { s.box(a, a + 0.2, top - 0.42, top, 1.02, 1.12, wood); if (a % 1.26 < 0.42) bar(b, s.p(a, top - 1.1, 0.03), s.p(a, top - 0.05, 0.95), 0.05, wood, 4); }
    if (s.L > 8 && n > 2) { const a = s.L * 0.62; s.box(a - 1.5, a + 1.5, g + 6.3, g + 6.5, 0, 1.3, wood, LAYER.plain, 1, true); for (let t = a - 1.5; t <= a + 1.5; t += 0.25) s.box(t - 0.02, t + 0.02, g + 6.5, g + 7.4, 1.24, 1.28, wood, LAYER.plain, 1, true); s.box(a - 1.5, a + 1.5, g + 7.4, g + 7.48, 1.2, 1.32, wood, LAYER.plain, 1, true); } });
  lid(b, Q, top + 0.2, 1, '#a5523a'); const S = new Side(b, Q[1], Q[2], c); hip(S, -0.9, S.L + 0.9, 1, -12.5, top + 0.22, 3, '#b0573d'); for (const [a, d] of [[3, -11], [13, -12.5]]) { const p = S.xz(a, d); b.box(p[0], top, p[1], 1.5, top + 4.4, 1.5, 0.27, brick, LAYER.brick); for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) b.box(p[0] + i * 1.25, top + 4.4, p[1] + k * 1.25, 0.26, top + 5.1, 0.26, 0.27, brick, LAYER.brick); }
  // the tower: pale stone below, wooden eight-sided gallery, dome like a minaret
  const x = -768, z = 902.4, y = 90; tube(b, x, z, g - 1, y, 2.7, stone, 8, 2.35); prism(b, ring(x, z, 2.55, 8), y - 4, y - 3.6, brick, LAYER.brick, 1, null); tube(b, x, z, y - 0.9, y, 2.35, wood, 8, 3.4); tube(b, x, z, y, y + 0.95, 3.4, '#8f6b50', 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; bar(b, [x + Math.cos(a) * 3.3, y, z + Math.sin(a) * 3.3], [x + Math.cos(a) * 3.3, y + 2.9, z + Math.sin(a) * 3.3], 0.09, wood, 5); const e = a + 0.39; b.box(x + Math.cos(e) * 1.93, y + 0.5, z + Math.sin(e) * 1.93, 0.05, y + 2.4, 0.4, e, '#33291f'); } tube(b, x, z, y, y + 3, 2, '#c98f6f', 8); tube(b, x, z, y + 2.8, y + 3.1, 3.9, wood, 8); tube(b, x, z, y + 3.1, y + 3.9, 3.9, '#9a5a42', 8, 1.7); tube(b, x, z, y + 3.9, y + 5, 1.6, stone, 12);
  let r = 1.7; for (let i = 0; i < 7; i++) { const n = 1.7 * Math.cos(((i + 1) / 7) * 1.53); tube(b, x, z, y + 5 + Math.sin((i / 7) * 1.53) * 2.1, y + 5 + Math.sin(((i + 1) / 7) * 1.53) * 2.1, r, '#cdbfa6', 16, n); r = n; } bar(b, [x, y + 7, z], [x, y + 8.6, z], 0.06, '#8a7a55', 5, 0.02);
}

// ---------- small things worth a look ----------
function monuments(b: Builder, w: World) {
  const g = (x: number, z: number) => w.ground(x, z); // standing stones on the lawn
  for (const [x, z, a, h, t, c] of [[-74.2, -29.7, 1.05, 3.4, 0.35, '#b5b1a8'], [-71.4, -31.2, 0.95, 3.2, 0.42, '#6f716f'], [-73.2, -26.6, 0.8, 2.6, 0.4, '#c9c3b6']] as [number, number, number, number, number, string][]) { const y = g(x, z); b.box(x, y - 0.3, z, a, y + h, t, 0.35, c, LAYER.ashlar); }
  for (let i = 0; i < 12; i++) { const x = 34 + i * 3.1, z = -84.5 + i * 0.8, y = g(x, z); b.box(x, y, z, 1.5, y + 0.14, 0.55, 0.25, '#6a4a34'); for (let k = 0; k < 6; k++) tube(b, x - 1.2 + k * 0.48, z + (k % 2 ? 0.2 : -0.2), y + 0.1, y + 0.42, 0.2, k % 3 ? '#c22f3a' : '#4f7a3a', 5, 0.06); }
  // steam engine 118-005 outside the station
  const x0 = -985.4, z0 = -50.1, y = g(x0, z0), u: P2 = [0.25, -0.968], v: P2 = [0.968, 0.25], P = (l: number, h: number, s = 0) => [x0 + u[0] * l + v[0] * s, y + h, z0 + u[1] * l + v[1] * s], black = '#24282a', red = '#b32a2c', B = (l0: number, l1: number, h0: number, h1: number, hw: number, c: string) => { const p = P((l0 + l1) / 2, 0); b.box(p[0], y + h0, p[2], (l1 - l0) / 2, y + h1, hw, Math.atan2(u[1], u[0]), c); };
  B(-7, 7, 0, 0.3, 1.5, '#8b857a'); for (const s of [-0.75, 0.75]) bar(b, P(-7.4, 0.42, s), P(7.4, 0.42, s), 0.06, '#7a5a48', 4); B(-5.9, 5.9, 1.35, 1.6, 1.35, red); bar(b, P(-1.5, 2.75), P(5.3, 2.75), 0.92, black, 18); bar(b, P(5.3, 2.75), P(5.5, 2.75), 0.84, '#30363a', 18); B(-5.6, -2.3, 1.6, 4, 1.42, black); B(-5.8, -2.1, 4, 4.18, 1.55, '#30363a'); for (const s of [1.43, -1.43]) { const p = P(-3.4, 0, s); b.box(p[0], y + 2.9, p[2], 0.42, y + 3.6, 0.02, Math.atan2(u[1], u[0]), '#9fb0b8'); } B(-2.2, 3.2, 1.6, 2.7, 1.42, black); tube(b, P(4.5, 0)[0], P(4.5, 0)[2], y + 3.5, y + 4.5, 0.26, black, 12); tube(b, P(4.5, 0)[0], P(4.5, 0)[2], y + 4.4, y + 4.62, 0.33, '#b99a4d', 12); tube(b, P(1.8, 0)[0], P(1.8, 0)[2], y + 3.5, y + 4.1, 0.45, black, 12, 0.3);
  for (const s of [-1, 1]) { for (const [l, r] of [[-5, 0.42], [-2.7, 0.68], [-1.1, 0.68], [0.5, 0.68], [2.1, 0.68], [4.6, 0.42]]) { bar(b, P(l, 0.42 + r, s * 0.72), P(l, 0.42 + r, s * 0.86), r, '#d9d9d4', 18); bar(b, P(l, 0.42 + r, s * 0.72), P(l, 0.42 + r, s * 0.9), r * 0.86, red, 18); } bar(b, P(-2.7, 1.1, s * 1), P(2.1, 1.1, s * 1), 0.07, '#d5d8d8', 5); bar(b, P(3, 1.05, s * 1.12), P(4.2, 1.05, s * 1.12), 0.36, black, 12); for (const l of [-6.3, 6.3]) bar(b, P(l * 0.93, 1.15, s * 0.85), P(l, 1.15, s * 0.85), 0.24, '#30363a', 12); }
}

type Sign = (s: Side, text: string, color: string, a: number, y: number, w: number, h: number, d: number) => void;

export class Landmarks {
  readonly group = new THREE.Group();
  /** Generic buildings that are replaced here. Their walls still stop the visitor. */
  readonly skip = new Set<number>();
  private spots: { mesh: THREE.Mesh; x: number; z: number; r: number }[] = [];
  private jets: THREE.Points | null = null;
  constructor(city: City, world: World, wall: THREE.Material, shadows: boolean, private view: number, night: { value: number }) {
    const at = city.buildings.map((b) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); } return [(x0 + x1) / 20, (z0 + z1) / 20]; });
    /** Leaves out every scanned building whose middle is near one of these points. */
    const drop = (...p: [number, number, number?][]) => { for (const [x, z, r = 4] of p) at.forEach(([a, c], i) => { if (Math.hypot(a - x, c - z) < r) this.skip.add(i); }); };
    const words: { text: string; color: string; q: number[][] }[] = [], sign: Sign = (s, text, color, a, y, w, h, d) => { const k = s.flips ? -w / 2 : w / 2; words.push({ text, color, q: [s.p(a - k, y, d), s.p(a + k, y, d), s.p(a + k, y + h, d), s.p(a - k, y + h, d)] }); };
    const jets: number[][] = [];
    const add = (x: number, z: number, r: number, make: (b: Builder) => void) => { const b = new Builder(); make(b); const mesh = new THREE.Mesh(b.geometry(), wall); mesh.castShadow = mesh.receiveShadow = shadows; this.spots.push({ mesh, x, z, r }); this.group.add(mesh); };
    drop([51.8, -111.2]); add(52, -111, 50, (b) => townHall(b, 46.9));
    drop([121.4, -23], [134, -27.3], [109.8, -70.9]); add(120, -25, 40, (b) => { theatre(b, 48.4, sign); walkway(b, 48.3); });
    drop([151.5, -96.8, 6], [129.5, -91]); add(150, -95, 45, (b) => library(b, 48.3, sign));
    drop([-12.3, 14.3]); add(-12, 14, 20, (b) => skyscraper(b, 47.4)); drop([42.5, 35.5]); add(42, 35, 30, (b) => bank(b, 47));
    drop([-95.8, -70.6], [-68.1, -144.2], [-131, -114.6], [-127.3, -71.6], [-139, -33.7], [-134, -52]); add(-105, -80, 80, (b) => square(b, world, sign, jets));
    drop([-182.5, -10.5], [-195.3, -11.3]); add(-185, -10, 45, (b) => eda(b, world, sign));
    drop([69.3, -302.5], [67.2, -293.8], [105.3, -259.2], [92.4, -262.5], [55.7, -304.3]); add(90, -280, 80, (b) => perla(b, sign));
    drop([-1034.3, 92.8], [-1033.9, 93.5], [-1021.5, 84.8]); add(-1034, 93, 70, (b) => station(b, world, sign));
    drop([-978.3, 638.2], [-972.4, 647.5]); add(-978, 640, 25, (b) => kostanjevica(b, world)); drop([131.5, -1824.8]); add(131, -1825, 25, (b) => solkan(b, world));
    drop([-762.5, 911.4], [-768, 902.4]); add(-762, 911, 20, (b) => rafut(b, world)); add(-74, -30, 12, (b) => monuments(b, world)); this.spots.at(-1)!.r = 1200;
    this.group.add(this.letters(words, night)); this.jets = this.water(jets); this.group.add(this.jets);
  }
  /** All names in one picture on one mesh. Bright at night. */
  private letters(w: { text: string; color: string; q: number[][] }[], night: { value: number }) {
    const H = 64, W = 1024, cv = document.createElement('canvas'), N = Math.max(1, w.length); cv.width = W; cv.height = H * N; const g = cv.getContext('2d')!, pos: number[] = [], uv: number[] = [];
    g.font = "700 50px 'Familjen Grotesk Variable', 'Segoe UI', Arial, sans-serif"; g.textBaseline = 'middle';
    w.forEach((s, i) => { const k = Math.min(W - 8, g.measureText(s.text).width); g.fillStyle = s.color; g.fillText(s.text, 4, H * (i + 0.54), W - 8); const u = (k + 8) / W, v0 = 1 - (i + 1) / N, v1 = 1 - i / N, t = [[0, v0], [u, v0], [u, v1], [0, v1]]; for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...s.q[j]); uv.push(...t[j]); } });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0 }), mesh = new THREE.Mesh(geo, m); mesh.onBeforeRender = () => { m.emissiveIntensity = night.value * 1.6; };
    return mesh;
  }
  private water(j: number[][]) {
    const pos: number[] = [], up: number[] = []; for (const [x, y, z, h] of j) for (let i = 0; i < 26; i++) { pos.push(x, y, z); up.push(i / 26, h, rnd(i, x)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('up', new THREE.Float32BufferAttribute(up, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 } }, vertexShader: 'attribute vec3 up; uniform float time; varying float vA; void main(){ float t = fract(up.x + time * 1.1); vec3 p = position; p.y += up.y * 4. * t * (1. - t); p.xz += (fract(vec2(up.z * 7.1, up.z * 13.3)) - .5) * .3 * t; vA = 1. - t * .6; vec4 v = modelViewMatrix * vec4(p, 1.); gl_PointSize = 34. / max(.5, -v.z) + 1.; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(.86, .92, .95), vA * .5 * smoothstep(.5, .1, r)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
  }
  update(x: number, z: number, time: number) {
    for (const s of this.spots) s.mesh.visible = Math.hypot(s.x - x, s.z - z) - s.r < this.view;
    if (this.jets) { this.jets.visible = Math.hypot(x + 105, z + 126) < 90; (this.jets.material as THREE.ShaderMaterial).uniforms.time.value = time; }
  }
}
