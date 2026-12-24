import type { City, Place } from './data';
import type { Track } from './world';

const HALF = 330, RES = 1.7; // drawn window: metres each way, pixels per metre
const ROAD: [RegExp, number, string][] = [[/primary|trunk/, 13, '#f0b54a'], [/secondary|tertiary/, 11, '#ece7da'], [/residential|unclassified|living/, 8, '#c9cdc6'], [/service/, 4.5, '#9aa29c'], [/pedestrian/, 5, '#b7a992'], [/foot|path|cycle|steps/, 1.6, '#8e9a86']];

/** The navigation screen: a drawn map that lies flat ahead of you and turns with you. */
export class Gps {
  zoom = 1; tilt = 52; north = false;
  private sheet = document.createElement('canvas');
  private at = { x: 1e9, z: 1e9 };
  private roads: { x0: number; x1: number; z0: number; z1: number; w: number; c: string; o: number; p: number[] }[] = [];
  private boxes: number[][];
  private turn = 0;
  constructor(private city: City, private view: HTMLCanvasElement) {
    this.sheet.width = this.sheet.height = HALF * 2 * RES;
    for (const w of city.ways) {
      const k = city.kinds[w.k], o = ROAD.findIndex(([r]) => r.test(k)); if (o < 0) continue;
      const p = w.i.flatMap((i) => [city.nodes[i * 2] / 10, city.nodes[i * 2 + 1] / 10]), xs = p.filter((_, i) => !(i % 2)), zs = p.filter((_, i) => i % 2);
      this.roads.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), w: ROAD[o][1], c: ROAD[o][2], o, p });
    }
    this.roads.sort((a, b) => b.o - a.o);
    this.boxes = city.buildings.map((b) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); } return [x0 / 10, x1 / 10, z0 / 10, z1 / 10]; });
  }
  /** Redrawn only every hundred metres or so; in between the finished sheet is just moved and turned. */
  private draw(x: number, z: number) {
    const g = this.sheet.getContext('2d')!, S = this.sheet.width, inn = (x0: number, x1: number, z0: number, z1: number) => x1 > x - HALF && x0 < x + HALF && z1 > z - HALF && z0 < z + HALF, c = this.city;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#3d5344'; g.fillRect(0, 0, S, S); g.setTransform(RES, 0, 0, RES, (HALF - x) * RES, (HALF - z) * RES);
    const poly = (p: number[]) => { g.moveTo(p[0] / 10, p[1] / 10); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] / 10, p[i + 1] / 10); g.closePath(); };
    for (const a of c.areas) if (/water|river/.test(a.k)) { g.fillStyle = '#3f86a3'; g.beginPath(); poly(a.p); a.h.forEach(poly); g.fill('evenodd'); }
    g.lineCap = g.lineJoin = 'round';
    const near = this.roads.filter((r) => inn(r.x0, r.x1, r.z0, r.z1)), line = (r: { p: number[] }) => { g.beginPath(); for (let i = 0; i < r.p.length; i += 2) g.lineTo(r.p[i], r.p[i + 1]); g.stroke(); };
    g.strokeStyle = '#26352c'; for (const r of near) if (r.o < 4) { g.lineWidth = r.w + 3; line(r); } for (const r of near) { g.strokeStyle = r.c; g.lineWidth = r.w; line(r); }
    for (const [dx, col] of [[1.6, '#1f2b25'], [0, '#8b978f']] as const) { g.fillStyle = col; g.beginPath(); this.boxes.forEach((b, i) => { if (inn(b[0], b[1], b[2], b[3])) { g.save(); if (dx) g.translate(dx, dx); poly(c.buildings[i].p); g.restore(); } }); g.fill(); }
    Object.assign(this.at, { x, z });
  }
  render(x: number, z: number, heading: number, route: Track | undefined, target: Place | null, dt: number) {
    if (Math.max(Math.abs(x - this.at.x), Math.abs(z - this.at.z)) > 110) this.draw(x, z);
    const g = this.view.getContext('2d')!, W = this.view.width, H = this.view.height, want = this.north ? 0 : heading, d = Math.atan2(Math.sin(want - this.turn), Math.cos(want - this.turn)); this.turn += d * (1 - Math.exp(-dt * 7));
    const k = (W / 300) * this.zoom, cy = this.tilt > 20 ? H * 0.64 : H / 2, a = this.turn, X = (px: number, pz: number) => { const dx = (px - x) * k, dz = (pz - z) * k; return [W / 2 + dx * Math.cos(a) + dz * Math.sin(a), cy - dx * Math.sin(a) + dz * Math.cos(a)]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#3d5344'; g.fillRect(0, 0, W, H);
    g.setTransform(1, 0, 0, 1, W / 2, cy); g.rotate(-a); g.scale(k, k); g.drawImage(this.sheet, this.at.x - HALF - x, this.at.z - HALF - z, HALF * 2, HALF * 2);
    if (route) { g.lineJoin = g.lineCap = 'round'; for (const [w, c] of [[11, '#5a1c86'], [7, '#c56bff']] as const) { g.strokeStyle = c; g.lineWidth = Math.max(w, (w * 0.7) / k * 2); g.beginPath(); for (let i = 0; i < route.x.length; i += 2) if (Math.abs(route.x[i] - x) < 400 && Math.abs(route.z[i] - z) < 400) g.lineTo(route.x[i] - x, route.z[i] - z); else g.moveTo(route.x[i] - x, route.z[i] - z); g.stroke(); } }
    g.setTransform(1, 0, 0, 1, 0, 0); const R = W / 34;
    for (const p of this.city.places) {
      const [u, v] = X(p.x, p.z), far = Math.hypot(u - W / 2, v - cy); if (p.cat === 'stop' && this.zoom < 1.2) continue; if (u < 0 || v < 0 || u > W || v > H) continue;
      g.globalAlpha = Math.min(1, Math.max(0, (W * 0.62 - far) / (W * 0.12))); g.fillStyle = '#fff'; g.beginPath(); g.arc(u, v, R * 1.35, 0, 7); g.fill(); g.fillStyle = p.cat === 'sight' ? '#c2355a' : p.cat === 'stop' ? '#1f6fb5' : '#1f4d3f'; g.beginPath(); g.arc(u, v, R, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    if (target) { let [u, v] = X(target.x, target.z); u = Math.min(W * 0.9, Math.max(W * 0.1, u)); v = Math.min(H * 0.92, Math.max(H * 0.1, v)); g.fillStyle = '#c56bff'; g.strokeStyle = '#fff'; g.lineWidth = R * 0.5; g.beginPath(); g.arc(u, v, R * 1.7, 0, 7); g.fill(); g.stroke(); }
    g.translate(W / 2, cy); g.rotate(heading - a); g.fillStyle = '#fff'; g.strokeStyle = '#10201a'; g.lineWidth = R * 0.5; g.beginPath(); g.moveTo(0, -R * 2.4); g.lineTo(R * 1.7, R * 1.9); g.lineTo(0, R); g.lineTo(-R * 1.7, R * 1.9); g.closePath(); g.stroke(); g.fill();
  }
}
