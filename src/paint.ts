import type { Area, City, Way } from './data';
import { photoUrl } from './data';
import { bySquare } from './props';

/** Ground texture of one square: aerial photo below, crisp streets on top. */
export class Painter {
  private ways: Way[][] = [];
  private areas: Area[][] = [];
  private bays: number[][];
  private photos = new Map<string, Promise<HTMLImageElement | null>>();
  constructor(private city: City) {
    const c = city, n = c.nx * c.nz;
    for (let i = 0; i < n; i++) { this.ways.push([]); this.areas.push([]); }
    const spread = <T>(xs: Iterable<[number, number]>, item: T, to: T[][], pad: number) => {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const [x, z] of xs) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let i = Math.max(0, Math.floor((x0 - pad - c.x0) / c.chunk)); i <= Math.min(c.nx - 1, Math.floor((x1 + pad - c.x0) / c.chunk)); i++)
        for (let j = Math.max(0, Math.floor((z0 - pad - c.z0) / c.chunk)); j <= Math.min(c.nz - 1, Math.floor((z1 + pad - c.z0) / c.chunk)); j++) to[j * c.nx + i].push(item);
    };
    const flat = (p: number[]) => { const o: [number, number][] = []; for (let i = 0; i < p.length; i += 2) o.push([p[i] / 10, p[i + 1] / 10]); return o; };
    for (const w of c.ways) if (!w.b) spread(w.i.map((i) => [c.nodes[i * 2] / 10, c.nodes[i * 2 + 1] / 10] as [number, number]), w, this.ways, 12);
    for (const a of c.areas) spread(flat(a.p), a, this.areas, 1);
    this.bays = bySquare(c, c.props.bays, 3);
  }

  private photo(i: number, j: number) {
    const k = `${i}_${j}`;
    let p = this.photos.get(k);
    if (!p) {
      const im = new Image(); im.src = photoUrl(i, j);
      p = im.decode().then(() => im, () => null);
      this.photos.set(k, p);
    }
    return p;
  }

  /** Photo of the land, and a mask. Red asphalt, green paving, red+green gravel, blue water; blue on top of a surface is paint, kerb or sleepers. */
  async paint(i: number, j: number, size: number) {
    const im = await this.photo(i, j), c = this.city, x0 = c.x0 + i * c.chunk, z0 = c.z0 + j * c.chunk, n = j * c.nx + i;
    const sheet = (px: number) => { const cv = document.createElement('canvas'); cv.width = cv.height = px; return cv.getContext('2d')!; };
    const small = Math.min(1024, Math.max(128, size / 2)), k = small / c.chunk, h = sheet(small), g = sheet(size), m = size / c.chunk;
    h.fillStyle = '#707a5c'; h.fillRect(0, 0, small, small); h.imageSmoothingQuality = 'high';
    if (im) h.drawImage(im, -k, -k, small + 2 * k, small + 2 * k);
    h.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.setTransform(m, 0, 0, m, -x0 * m, -z0 * m); g.lineJoin = g.lineCap = 'round';

    const ring = (q: CanvasRenderingContext2D, p: number[]) => { for (let t = 0; t < p.length; t += 2) t ? q.lineTo(p[t] / 10, p[t + 1] / 10) : q.moveTo(p[t] / 10, p[t + 1] / 10); q.closePath(); };
    const area = (q: CanvasRenderingContext2D, a: Area, col: string) => { q.beginPath(); ring(q, a.p); a.h.forEach((r) => ring(q, r)); q.fillStyle = col; q.fill('evenodd'); };
    const MASK: Record<string, string> = { water: '#00f', plaza: '#0f0', parking: '#f00', track: '#000', pitch: '#000', pool: '#00f' }, LAND: Record<string, string> = { track: '#b0543e', pitch: '#66904a' };
    for (const t of ['water', 'plaza', 'parking', 'track', 'pitch', 'pool']) for (const a of this.areas[n]) if (a.k === t) { area(g, a, MASK[t]); if (LAND[t]) area(h, a, LAND[t]); }

    const line = (w: Way) => { w.i.forEach((q, s) => { const x = c.nodes[q * 2] / 10, z = c.nodes[q * 2 + 1] / 10; s ? g.lineTo(x, z) : g.moveTo(x, z); }); };
    const stroke = (test: (k: string, w: Way) => number, color: string, dash: number[] = [], cap: CanvasLineCap = 'round') => {
      g.strokeStyle = color; g.setLineDash(dash); g.lineCap = cap;
      for (const w of this.ways[n]) { const t = test(c.kinds[w.k], w); if (t > 0) { g.lineWidth = t; g.beginPath(); line(w); g.stroke(); } }
      g.setLineDash([]); g.lineCap = 'round';
    };
    const W = (w: Way) => w.w / 10, big = /primary|secondary|tertiary|trunk/, street = /primary|secondary|tertiary|trunk|residential|unclassified|living_street|service|busway/;
    const ASPH = '#f00', PAINT = '#f0f', PAVE = '#0f0', KERB = '#0ff', GRAVEL = '#ff0', WOOD = '#fff';
    stroke((q) => (q === 'rail' ? 4 : 0), GRAVEL); if (m >= 2) stroke((q) => (q === 'rail' ? 2.6 : 0), WOOD, [0.26, 0.38], 'butt');
    stroke((q, w) => (q === 'track' || q === 'path' ? W(w) : 0), GRAVEL);
    stroke((q, w) => (q === 'footway' || q === 'steps' || q === 'pedestrian' ? W(w) + 0.24 : 0), KERB); stroke((q, w) => (q === 'footway' || q === 'steps' || q === 'pedestrian' ? W(w) : 0), PAVE);
    stroke((q) => (q === 'steps' ? 2 : 0), KERB, [0.12, 0.28], 'butt');
    stroke((q, w) => (q === 'cycleway' ? W(w) : 0), ASPH);
    stroke((q, w) => (big.test(q) || q === 'residential' ? W(w) + 3 : 0), PAVE);
    stroke((q, w) => (street.test(q) ? W(w) + 0.34 : 0), KERB); stroke((q, w) => (street.test(q) ? W(w) : 0), ASPH);
    if (m >= 2) {
      g.strokeStyle = PAINT; g.lineWidth = 0.12; g.beginPath(); // parking bays
      for (let t = 0; t < this.bays[n].length; t += 3) { const [x, z, d] = this.bays[n].slice(t, t + 3), a = (d * Math.PI) / 180, u = Math.sin(a) * 2.45, v = -Math.cos(a) * 2.45; for (const e of [-1.27, 1.27]) { const px = x + Math.cos(a) * e, pz = z + Math.sin(a) * e; g.moveTo(px - u, pz - v); g.lineTo(px + u, pz + v); } }
      g.stroke();
      stroke((q, w) => (big.test(q) && W(w) >= 6 ? W(w) - 0.5 : 0), PAINT); stroke((q, w) => (big.test(q) && W(w) >= 6 ? W(w) - 0.76 : 0), ASPH); // edge lines
      stroke((q, w) => (street.test(q) && !(big.test(q) && W(w) >= 6) ? W(w) - 0.05 : 0), ASPH); // side streets stay open at junctions
      stroke((q, w) => (big.test(q) && !w.o && W(w) >= 6 ? 0.15 : 0), PAINT, [3, 3], 'butt');
      stroke((_, w) => (w.z ? 3.2 : 0), ASPH, [], 'butt'); stroke((_, w) => (w.z ? 3 : 0), PAINT, [0.5, 0.5], 'butt');
    }
    return { photo: h.canvas, mask: g.canvas };
  }
}
