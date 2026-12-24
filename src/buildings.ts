import * as THREE from 'three';
import type { Building } from './data';
import { Builder, LAYER } from './facades';

const UPPER = [LAYER.house, LAYER.block, LAYER.office, LAYER.industrial, LAYER.plain, LAYER.church, LAYER.plain, LAYER.civic];
const roofTint = new THREE.Color();

export function addBuilding(out: Builder, b: Building) {
  const y0 = b.b / 10, top = b.t / 10, H = top - y0;
  const roof = roofTint.set(b.r).clone().multiplyScalar(1.25);
  const tint = parseInt(b.r.slice(1), 16), tiled = b.q && b.y && !([1, 2, 3, 7].includes(b.k) && areaOf(b.p) > 350 && (tint >> 16) - (tint & 255) < 28); // big blocks with grey roofs are flat, whatever the scan suggests
  const rings = [b.p, ...(b.h ?? [])];
  if (b.k === 6) { // open canopy: slab on posts
    slab(out, b, top - 0.35, top, roof);
    const every = Math.max(2, Math.ceil(b.p.length / 2 / 8) * 2);
    for (let i = 0; i < b.p.length; i += every) out.box(b.p[i] / 10, y0, b.p[i + 1] / 10, 0.1, top - 0.35, 0.1, 0, '#8b8f8f');
    return;
  }
  const split = (b.f === 1 || b.k === 1 || b.k === 2) && H > 3.4, shopTop = y0 + 0.6 + 3.2;
  const floor = b.k === 5 ? Math.max(6, H) : b.k === 3 ? Math.max(4, H / Math.max(1, Math.round(H / 6))) : b.k === 7 ? 4.3 : 3;
  rings.forEach((r, ri) => {
    let area = 0;
    for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; area += r[i] * r[o + 1] - r[o] * r[i + 1]; }
    const out_ = (area > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < r.length; i += 2) {
      const o = (i + 2) % r.length, ax = r[i] / 10, az = r[i + 1] / 10, bx = r[o] / 10, bz = r[o + 1] / 10, L = Math.hypot(bx - ax, bz - az);
      if (L < 0.1) continue;
      const n = [((bz - az) / L) * out_, 0, (-(bx - ax) / L) * out_], bays = Math.max(1, Math.round(L / (b.k === 5 ? 5 : b.k === 3 ? 6 : 3.3)));
      const wall = (lo: number, hi: number, layer: number, floors: number) => out.quad([ax, lo, az], [bx, lo, bz], [bx, hi, bz], [ax, hi, az], n, bays, floors, layer, b.w);
      const small = L < 1.8;
      if (split && !small) {
        wall(y0, shopTop, b.f ? LAYER.shop : UPPER[b.k], 1);
        if (top - shopTop > 1.2) wall(shopTop, top, UPPER[b.k], Math.max(1, Math.round((top - shopTop) / floor)));
        else if (top > shopTop) wall(shopTop, top, LAYER.plain, 1);
        if (b.k === 1 && L > 9) balconies(out, [ax, az], [bx, bz], n, bays, shopTop, top, Math.max(1, Math.round((top - shopTop) / floor)));
      } else wall(y0, top, small ? LAYER.plain : UPPER[b.k], Math.max(1, Math.round(H / floor)));
    }
  });
  slab(out, b, top, top, roof);
  if (!tiled && b.k !== 4 && b.k !== 5) flatRoof(out, b, top, y0);
  if (tiled) pitched(out, b.q!.map((v) => v / 10), top, b.y! / 10, roof, b.w);
}

const areaOf = (r: number[]) => { let a = 0; for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; a += r[i] * r[o + 1] - r[o] * r[i + 1]; } return Math.abs(a) / 200; };

function slab(out: Builder, b: Building, lo: number, y: number, color: THREE.Color) {
  const pts = (r: number[]) => { const v: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) v.push(new THREE.Vector2(r[i] / 10, r[i + 1] / 10)); return v; };
  const outer = pts(b.p), holes = (b.h ?? []).map(pts), all = [outer, ...holes].flat();
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    const p = [all[i], all[j], all[k]];
    out.tri([p[0].x, y, p[0].y], [p[1].x, y, p[1].y], [p[2].x, y, p[2].y], [0, 1, 0], p.map((q) => [q.x / 6, q.y / 6]), LAYER.plain, color);
    if (lo < y) out.tri([p[0].x, lo, p[0].y], [p[1].x, lo, p[1].y], [p[2].x, lo, p[2].y], [0, -1, 0], p.map((q) => [q.x / 6, q.y / 6]), LAYER.plain, '#9a9a96');
  }
  if (lo < y) for (let i = 0; i < outer.length; i++) {
    const a = outer[i], c = outer[(i + 1) % outer.length], L = Math.hypot(c.x - a.x, c.y - a.y) || 1, cx = (a.x + c.x) / 2, cz = (a.y + c.y) / 2;
    let n = [(c.y - a.y) / L, 0, -(c.x - a.x) / L];
    const mx = outer.reduce((s, q) => s + q.x, 0) / outer.length, mz = outer.reduce((s, q) => s + q.y, 0) / outer.length;
    if ((cx - mx) * n[0] + (cz - mz) * n[2] < 0) n = n.map((v) => -v);
    out.quad([a.x, lo, a.y], [c.x, lo, c.y], [c.x, y, c.y], [a.x, y, a.y], n, 1, 1, LAYER.plain, color);
  }
}

/** Low wall round the edge, and a few plant boxes on large roofs. */
function flatRoof(out: Builder, b: Building, top: number, y0: number) {
  const r = b.p; let area = 0, cx = 0, cz = 0;
  for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; area += r[i] * r[o + 1] - r[o] * r[i + 1]; cx += r[i] / 10; cz += r[i + 1] / 10; }
  const s = area > 0 ? 1 : -1, size = Math.abs(area) / 200, h = 0.45, t = 0.28;
  if (size < 30) return;
  for (let i = 0; i < r.length; i += 2) {
    const o = (i + 2) % r.length, ax = r[i] / 10, az = r[i + 1] / 10, bx = r[o] / 10, bz = r[o + 1] / 10, L = Math.hypot(bx - ax, bz - az);
    if (L < 0.3) continue;
    const nx = ((bz - az) / L) * s, nz = (-(bx - ax) / L) * s;
    out.quad([ax, top, az], [bx, top, bz], [bx, top + h, bz], [ax, top + h, az], [nx, 0, nz], 1, 1, LAYER.plain, b.w);
    out.quad([ax - nx * t, top, az - nz * t], [bx - nx * t, top, bz - nz * t], [bx - nx * t, top + h, bz - nz * t], [ax - nx * t, top + h, az - nz * t], [-nx, 0, -nz], 1, 1, LAYER.plain, b.w);
    out.quad([ax, top + h, az], [bx, top + h, bz], [bx - nx * t, top + h, bz - nz * t], [ax - nx * t, top + h, az - nz * t], [0, 1, 0], 1, 1, LAYER.plain, '#b9b6b0');
  }
  if (size > 220 && top - y0 > 5) {
    const turn = Math.atan2(r[3] - r[1], r[2] - r[0]), n = Math.min(5, 1 + Math.floor(size / 500)); cx /= r.length / 2; cz /= r.length / 2;
    for (let i = 0; i < n; i++) { const d = (i - (n - 1) / 2) * 5; out.box(cx + Math.cos(turn) * d, top, cz + Math.sin(turn) * d, 1.1 + (i % 2) * 0.5, top + 1.1 + (i % 3) * 0.4, 0.9, turn, '#a9aeb0'); }
  }
}

function balconies(out: Builder, a: number[], b: number[], n: number[], bays: number, lo: number, hi: number, floors: number) {
  const ux = (b[0] - a[0]) / bays, uz = (b[1] - a[1]) / bays, fh = (hi - lo) / floors, D = 1.25, P = (t: number, d: number, y: number) => [a[0] + ux * t + n[0] * d, y, a[1] + uz * t + n[2] * d];
  const L = Math.hypot(ux, uz), sx = [ux / L, 0, uz / L], back = sx.map((v) => -v), inn = n.map((v) => -v);
  for (let i = 1; i < bays - 0.5; i += 2) for (let f = 0; f < floors; f++) {
    const y = lo + f * fh + 0.12, l = i + 0.42, r = i + 1.0, rail = y + 1.0;
    out.quad(P(l, 0, y), P(r, 0, y), P(r, D, y), P(l, D, y), [0, 1, 0], 1, 1, LAYER.plain, '#bdb9b1');
    out.quad(P(l, 0, y - 0.16), P(r, 0, y - 0.16), P(r, D, y - 0.16), P(l, D, y - 0.16), [0, -1, 0], 1, 1, LAYER.plain, '#c9c5bd');
    out.quad(P(l, D, y - 0.16), P(r, D, y - 0.16), P(r, D, rail), P(l, D, rail), n, 1, 1, LAYER.plain, '#d8d3c8');
    out.quad(P(l, D - 0.06, y), P(r, D - 0.06, y), P(r, D - 0.06, rail), P(l, D - 0.06, rail), inn, 1, 1, LAYER.plain, '#c9c4b9');
    for (const [t, m] of [[l, back], [r, sx]] as [number, number[]][]) for (const s of [1, -1]) out.quad(P(t, 0, y - 0.16), P(t, D, y - 0.16), P(t, D, rail), P(t, 0, rail), m.map((v) => v * s), 1, 1, LAYER.plain, '#d0cbc0');
  }
}

/** Gable roof on the building's rectangle; near-square houses get a hipped one. */
function pitched(out: Builder, q: number[], eave: number, ridge: number, color: THREE.Color, wall: string) {
  const P = [0, 1, 2, 3].map((i) => [q[i * 2], q[i * 2 + 1]]), d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (d(P[0], P[1]) < d(P[1], P[2])) P.push(P.shift()!); // P0-P1 is now a long side
  const L = d(P[0], P[1]), W = d(P[1], P[2]), o = 0.45, hip = L / W < 1.25, rise = ridge - eave;
  const u = [(P[1][0] - P[0][0]) / L, (P[1][1] - P[0][1]) / L], v = [(P[2][0] - P[1][0]) / W, (P[2][1] - P[1][1]) / W], c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2];
  const at = (a: number, b: number, y: number) => [c[0] + u[0] * a + v[0] * b, y, c[1] + u[1] * a + v[1] * b];
  const drop = (rise * o) / (W / 2), low = eave - drop, el = L / 2 + (hip ? o : 0.3), ew = W / 2 + o, rl = hip ? Math.max(0.3, (L - W) / 2 + 0.8) : el, slope = Math.hypot(rise, W / 2);
  for (const s of [-1, 1]) {
    const n = [(v[0] * s * rise) / slope, W / 2 / slope, (v[1] * s * rise) / slope];
    out.quad(at(-el, s * ew, low), at(el, s * ew, low), at(rl, 0, ridge), at(-rl, 0, ridge), n, el, slope / 2, LAYER.tiles, color);
    if (hip) {
      const run = el - rl, sl = Math.hypot(rise, run);
      out.tri(at(s * el, -ew, low), at(s * el, ew, low), at(s * rl, 0, ridge), [(u[0] * s * rise) / sl, run / sl, (u[1] * s * rise) / sl], [[0, 0], [ew, 0], [ew / 2, sl / 2]], LAYER.tiles, color);
    } else out.tri(at((s * L) / 2, -W / 2, eave), at((s * L) / 2, W / 2, eave), at((s * L) / 2, 0, ridge - 0.05), [u[0] * s, 0, u[1] * s], [[0, 0], [1, 0], [0.5, 1]], LAYER.plain, wall);
    out.quad(at(-el, s * ew, low - 0.02), at(el, s * ew, low - 0.02), at(el, (s * W) / 2, low - 0.02), at(-el, (s * W) / 2, low - 0.02), [0, -1, 0], 1, 1, LAYER.plain, '#8d7f70');
  }
  if (L > 7 && W > 5) { // chimney
    const p = at(L * 0.22, W * 0.14, 0), turn = Math.atan2(u[1], u[0]); out.box(p[0], ridge - rise * 0.5, p[2], 0.42, ridge + 0.75, 0.32, turn, '#c9b8a4'); out.box(p[0], ridge + 0.75, p[2], 0.52, ridge + 0.87, 0.42, turn, '#8f7a68');
  }
}
