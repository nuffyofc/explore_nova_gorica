import * as THREE from 'three';

/** Drawn (not photographed) wall patterns. One 128 px tile = one window bay, one floor. */
export const LAYER = { house: 0, block: 1, office: 2, industrial: 3, plain: 4, church: 5, shop: 6, tiles: 7, civic: 8, glass: 9, vitrine: 10, brick: 11, ashlar: 12, frit: 13, screen: 14, ribs: 15, curtain: 16 } as const;
const S = 256, K = S / 128;

/** Draws colour and height side by side. Glass is remembered separately so it can reflect and show rooms. */
function draw(layer: number, c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, m: CanvasRenderingContext2D) {
  const fill = (g: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, d: number) => { g.fillStyle = col; g.fillRect(x * K, y * K, w * K, d * K); };
  const box = (col: string, x: number, y: number, w: number, d: number, z = 0) => { fill(c, col, x, y, w, d); const v = 128 + z * 12; fill(h, `rgb(${v},${v},${v})`, x, y, w, d); fill(m, '#000', x, y, w, d); };
  const glass = (x: number, y: number, w: number, d: number) => { fill(c, '#8a9aa2', x, y, w, d); fill(h, 'rgb(74,74,74)', x, y, w, d); fill(m, '#fff', x, y, w, d); };
  const shade = (x: number, y: number, w: number, d: number, k = 0.4) => { c.fillStyle = `rgba(20,18,16,${k})`; c.fillRect(x * K, y * K, w * K, d * K); };
  box('#fff', 0, 0, 128, 128);
  const window_ = (x: number, y: number, w: number, d: number, bars: number[], frame = '#f4f1ea') => {
    shade(x - 3, y - 4, w + 6, 4, 0.25); box(frame, x - 3, y - 3, w + 6, d + 5, -1); glass(x, y, w, d);
    for (const b of bars) box(frame, x + b - 1.5, y, 3, d, -2);
    box('#d6cfc1', x - 6, y + d + 1, w + 12, 4, 3); shade(x - 5, y + d + 5, w + 10, 3, 0.3);
  };
  switch (layer) {
    case LAYER.house:
      window_(44, 34, 40, 54, [20]); box('#f4f1ea', 44, 52, 40, 2.4, -2);
      for (const x of [22, 88]) { box('#7a6048', x, 31, 18, 60, 2); for (let y = 35; y < 88; y += 4) { box('#5d4835', x + 2, y, 14, 1.6, 1); } } break;
    case LAYER.block:
      box('#ece7de', 0, 0, 128, 5, 2); shade(0, 5, 128, 2, 0.25); window_(16, 30, 40, 52, [20]); window_(72, 26, 38, 86, [19]); box('#cfc8bb', 72, 78, 38, 2, -1); break;
    case LAYER.office:
      box('#dbd6cc', 0, 0, 128, 18, 1); glass(0, 30, 128, 70); for (let x = 0; x < 128; x += 32) box('#b9bcbc', x, 28, 3, 74, 1); box('#b9bcbc', 0, 27, 128, 3, 1); box('#b9bcbc', 0, 52, 128, 2, 0); box('#c5c0b5', 0, 100, 128, 5, 3); shade(0, 105, 128, 3, 0.3); break;
    case LAYER.civic:
      box('#e6e1d7', 0, 0, 128, 4, 2); window_(30, 30, 68, 66, [22, 45]); box('#f0ede6', 30, 50, 68, 2.4, -2); break;
    case LAYER.industrial:
      for (let x = 0; x < 128; x += 8) { box('#eceae6', x, 0, 4, 128, 2); box('#d5d3ce', x + 4, 0, 4, 128, 0); }
      box('#b7bbbb', 0, 24, 128, 28, 1); for (let x = 2; x < 128; x += 21) glass(x, 27, 18, 22); break;
    case LAYER.church:
      box('#e9e3d6', 45, 10, 38, 88, 2); glass(50, 28, 28, 66);
      for (const [g, col] of [[c, '#8a9aa2'], [h, 'rgb(74,74,74)'], [m, '#fff']] as const) { g.beginPath(); g.arc(64 * K, 30 * K, 14 * K, Math.PI, 0); g.fillStyle = col; g.fill(); }
      box('#cfc8b9', 63, 16, 2, 78, -1); for (let y = 38; y < 92; y += 11) box('#cfc8b9', 50, y, 28, 1.4, -1); break;
    case LAYER.shop:
      box('#4f5557', 0, 0, 128, 28, 4); shade(0, 28, 128, 6, 0.55); glass(3, 34, 57, 84); glass(68, 34, 57, 84); box('#33393b', 60, 28, 8, 100, 1); box('#33393b', 0, 28, 3, 100, 1); box('#33393b', 125, 28, 3, 100, 1); box('#55585a', 0, 118, 128, 10, 1); break;
    case LAYER.glass: case LAYER.vitrine: glass(0, 0, 128, 128); break;
    case LAYER.brick: // one square metre: 4 bricks by 12 courses
      box('#fff', 0, 0, 128, 128, 0);
      for (let r = 0; r < 12; r++) for (let i = -1; i < 4; i++) { const v = 212 + ((i + 4) * 37 + r * 53) % 42, w = 32, h0 = 128 / 12, x = i * w + (r % 2) * 16 + 1; for (const o of [0, 128]) box(`rgb(${v},${v - 8},${v - 12})`, x + o, r * h0 + 0.8, w - 1.8, h0 - 1.7, 2); } break;
    case LAYER.ashlar: // rough stone blocks, two metres square
      box('#8f8b84', 0, 0, 128, 128, -3);
      for (let r = 0; r < 4; r++) for (let i = -1; i < 2; i++) { const v = 205 + ((i + 3) * 41 + r * 29) % 50; for (const o of [0, 128]) { box(`rgb(${v},${v - 3},${v - 8})`, i * 64 + (r % 2) * 32 + 1.5 + o, r * 32 + 1.5, 61, 29, 3); for (let k = 0; k < 14; k++) { const a = i * 64 + (r % 2) * 32 + 6 + o + (k * 23) % 50, d = r * 32 + 5 + (k * 17) % 20; box(`rgb(${v - 14},${v - 16},${v - 20})`, a, d, 5, 3, 1 + (k % 3)); } } } break;
    case LAYER.frit: // printed glass: staggered white dashes, open at eye height
      glass(0, 0, 128, 128); for (let y = 4; y < 124; y += 11) for (let x = -20; x < 128; x += 42) if (y < 44 || y > 82) box('#eef3f4', x + ((y * 7) % 31), y, 30, 5, 1); box('#e3e8ea', 0, 0, 128, 4, 2); box('#9fa9ad', 0, 0, 2, 128, 1); box('#9fa9ad', 64, 0, 2, 128, 1); break;
    case LAYER.screen: // red perforated screen of diamonds
      box('#5a1830', 0, 0, 128, 128, -4); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { box('#fff', x * 32, y * 32, 32, 5, 2); box('#fff', x * 32, y * 32, 5, 32, 2); box('#f0dfe4', x * 32 + 12, y * 32 + 12, 12, 12, 1); } break;
    case LAYER.ribs: for (let x = 0; x < 128; x += 16) { box('#fff', x, 0, 10, 128, 4); box('#c9c5bd', x + 10, 0, 6, 128, -3); } break;
    case LAYER.curtain: glass(0, 0, 128, 128); box('#59646b', 0, 0, 128, 4, 3); box('#59646b', 0, 0, 4, 128, 3); box('#59646b', 62, 0, 3, 128, 2); break;
    default: break; // plain and roof tiles take everything from the baked surfaces
  }
}

export function facadeTextures(anisotropy: number) {
  const n = Object.keys(LAYER).length, colour = new Uint8Array(S * S * 4 * n), normal = new Uint8Array(S * S * 4 * n);
  const ctx = () => { const cv = document.createElement('canvas'); cv.width = cv.height = S; return cv.getContext('2d', { willReadFrequently: true })!; };
  const c = ctx(), h = ctx(), m = ctx();
  for (let l = 0; l < n; l++) {
    draw(l, c, h, m);
    const C = c.getImageData(0, 0, S, S).data, Hd = h.getImageData(0, 0, S, S).data, M = m.getImageData(0, 0, S, S).data;
    const H = (x: number, y: number) => Hd[(((y + S) % S) * S + ((x + S) % S)) * 4];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const from = (y * S + x) * 4, to = ((l * S + (S - 1 - y)) * S + x) * 4; // v = 0 is the bottom
      colour[to] = C[from]; colour[to + 1] = C[from + 1]; colour[to + 2] = C[from + 2]; colour[to + 3] = 255 - M[from];
      normal[to] = 128 + Math.max(-110, Math.min(110, (H(x - 1, y) - H(x + 1, y)) * 2.2)); normal[to + 1] = 128 + Math.max(-110, Math.min(110, (H(x, y + 1) - H(x, y - 1)) * 2.2)); normal[to + 2] = 128; normal[to + 3] = 255;
    }
  }
  const make = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, S, S, n);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
    return t;
  };
  return { colour: make(colour, true), normal: make(normal, false) };
}

/** Collects triangles, always turned to face the given normal. */
export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; wall: number[] = [];
  private c = new THREE.Color();
  tri(a: number[], b: number[], c: number[], n: number[], uv: number[][], layer: number, color: string | THREE.Color) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const facing = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    this.c.set(color);
    for (const i of facing >= 0 ? [0, 1, 2] : [0, 2, 1]) {
      this.pos.push(...[a, b, c][i]); this.nor.push(...n); this.col.push(this.c.r, this.c.g, this.c.b); this.wall.push(uv[i][0], uv[i][1], layer);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], u: number, v: number, layer: number, color: string | THREE.Color, v0 = 0) {
    this.tri(a, b, c, n, [[0, v0], [u, v0], [u, v]], layer, color); this.tri(a, c, d, n, [[0, v0], [u, v], [0, v]], layer, color);
  }
  /** Upright box from its centre, half sizes and turn. */
  box(x: number, y0: number, z: number, hx: number, y1: number, hz: number, turn: number, color: string, layer: number = LAYER.plain) {
    const s = Math.sin(turn), k = Math.cos(turn), p = (a: number, b: number, y: number) => [x + a * hx * k - b * hz * s, y, z + a * hx * s + b * hz * k];
    const r = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = r[i], [c, d] = r[(i + 1) % 4], nx = (a + c) / 2, nz = (b + d) / 2;
      this.quad(p(a, b, y0), p(c, d, y0), p(c, d, y1), p(a, b, y1), [nx * k - nz * s, 0, nx * s + nz * k], 1, 1, layer, color);
    }
    this.quad(p(-1, -1, y1), p(1, -1, y1), p(1, 1, y1), p(-1, 1, y1), [0, 1, 0], 1, 1, LAYER.plain, color);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('wall', new THREE.Float32BufferAttribute(this.wall, 3));
    g.computeBoundingSphere();
    return g;
  }
}
