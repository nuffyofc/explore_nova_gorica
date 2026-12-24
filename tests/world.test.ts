import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeCity } from '../src/data';
import { along, World } from '../src/world';

const raw = (f: string) => { const b = readFileSync(`public/data/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const json = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));
const city = makeCity(json('city.json'), raw('heights.bin'), raw('trees.bin'), json('places.json'));
const w = new World(city);
const picks = city.places.filter((p) => p.cat !== 'stop');

describe('city', () => {
  it('taxi gets close to every place and back, without jumps', () => {
    const start = w.nearestTaxi(0, 0), far: string[] = [];
    for (const p of picks) {
      const n = w.nearestTaxi(p.x, p.z), there = w.route(start, n), back = w.route(n, start);
      expect(there, p.id).not.toBeNull(); expect(back, p.id).not.toBeNull();
      const t = w.track(there!);
      for (let i = 1; i < t.x.length; i++) {
        expect(t.d[i] - t.d[i - 1], p.id).toBeLessThan(5);
        expect(Math.abs(t.y[i] - t.y[i - 1]), `${p.id} step ${i}`).toBeLessThan(1.2);
      }
      const d = Math.hypot(w.nx(n) - p.x, w.nz(n) - p.z);
      if (d > 150) far.push(`${p.id} ${Math.round(d)} m`);
    }
    console.log('more than 150 m from a street:', far);
    expect(far.length).toBeLessThan(4);
  });
  it('visitor always arrives outdoors, near the place', () => {
    for (const p of picks) {
      const [x, z] = w.standNear(p.x, p.z);
      expect(w.insideBuilding(x, z), p.id).toBe(false);
      expect(Math.hypot(x - p.x, z - p.z), p.id).toBeLessThan(160);
    }
  });
  it('nobody walks through a wall', () => {
    let seed = 7, walks = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const p of picks) for (let k = 0; k < 12; k++) {
      let [x, z] = w.standNear(p.x, p.z);
      const a = rnd() * 6.283;
      for (let i = 0; i < 250; i++) { [x, z] = w.slide(x, z, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.45); if (w.insideBuilding(x, z)) throw new Error(`${p.id} inside a building`); }
      walks++;
    }
    expect(walks).toBeGreaterThan(300);
  });
  it('bridge decks are level with the banks and high above the Soča', () => {
    const high = Math.max(...w.decks.map((d) => (d.ay + d.by) / 2 - w.ground((d.ax + d.bx) / 2, (d.az + d.bz) / 2)));
    expect(high).toBeGreaterThan(20); expect(high).toBeLessThan(60);
  });
  it('position along a track is continuous', () => {
    const t = w.track(w.route(w.nearestTaxi(0, 0), w.nearestTaxi(-800, 100))!);
    let last = along(t, 0);
    for (let s = 0.5; s < t.length; s += 0.5) { const p = along(t, s); expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(0.7); last = p; }
  });
  it('taxi never has to steer tighter than a car can', () => {
    for (const [i, a] of picks.entries()) for (const b of picks.filter((_, j) => j !== i && (i + j) % 3 === 0)) {
      const t = w.track(w.route(w.nearestTaxi(a.x, a.z), w.nearestTaxi(b.x, b.z))!);
      for (let k = 2; k < t.x.length - 2; k++) {
        const d = Math.atan2(t.z[k + 2] - t.z[k], t.x[k + 2] - t.x[k]) - Math.atan2(t.z[k] - t.z[k - 2], t.x[k] - t.x[k - 2]);
        if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.7) throw new Error(`${a.id} to ${b.id}: kink at ${t.x[k].toFixed(0)}, ${t.z[k].toFixed(0)}`);
      }
      expect(Math.min(...t.v)).toBeGreaterThan(0);
    }
  });
  it('chosen viewpoints are outdoors', () => { for (const p of picks) if (p.view) expect(w.insideBuilding(p.view[0], p.view[1]), p.id).toBe(false); });
});
