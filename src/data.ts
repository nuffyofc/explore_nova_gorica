export interface Way { k: number; w: number; i: number[]; n?: number; o?: 1 | -1; b?: 1; d?: 1; z?: 1 }
export interface Building { k: number; b: number; t: number; r: string; w: string; p: number[]; q?: number[]; y?: number; h?: number[][]; n?: string; f?: 1 }
export interface Area { k: string; p: number[]; h: number[][] }
export interface Stop { x: number; z: number; n: string; s: number; l: [string, string][]; lat: number; lon: number }
export interface Place {
  id: string; cat: 'sight' | 'business' | 'stop'; name: string; x: number; z: number; lat: number; lon: number;
  hours?: string; src?: 'official' | 'osm'; link?: string; sl: string; it: string; en: string; lines?: [string, string][]; view?: [number, number];
}
interface CityFile {
  base: number; step: number; chunk: number; x0: number; z0: number; nx: number; nz: number; kinds: string[]; names: string[];
  nodes: number[]; taxi: number[]; ways: Way[]; buildings: Building[]; areas: Area[]; stops: Stop[]; border: number[][]; colours: Record<string, string>;
  props: Record<'cars' | 'bays' | 'lamps' | 'bench' | 'waste_basket' | 'bicycle_parking' | 'bicycle_rental' | 'fountain' | 'recycling', number[]>; walls: { p: number[]; h: number }[];
}
export type City = CityFile & { heights: Uint16Array; trees: Uint16Array; places: Place[]; cols: number; rows: number };

const url = (f: string) => `${import.meta.env.BASE_URL}data/${f}`;
async function get(f: string) {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r;
}

export async function loadCity(progress: (share: number) => void): Promise<City> {
  let done = 0;
  const step = <T>(p: Promise<T>) => p.then((v) => { progress(++done / 4); return v; });
  const [c, h, t, places] = await Promise.all([
    step(get('city.json').then((r) => r.json() as Promise<CityFile>)),
    step(get('heights.bin').then((r) => r.arrayBuffer())),
    step(get('trees.bin').then((r) => r.arrayBuffer())),
    step(get('places.json').then((r) => r.json() as Promise<Place[]>)),
  ]);
  return makeCity(c, h, t, places);
}

export function makeCity(c: CityFile, h: ArrayBuffer, t: ArrayBuffer, places: Place[]): City {
  const cols = (c.nx * c.chunk) / c.step + 1, rows = (c.nz * c.chunk) / c.step + 1;
  const stops: Place[] = c.stops.filter((s) => s.n).map((s, i) => ({
    id: `stop-${i}`, cat: 'stop', name: s.n, x: s.x / 10, z: s.z / 10, lat: s.lat, lon: s.lon, lines: s.l, sl: '', it: '', en: '',
  }));
  return { ...c, heights: new Uint16Array(h), trees: new Uint16Array(t), places: [...places, ...stops], cols, rows };
}
export const photoUrl = (i: number, j: number) => url(`g/${i}_${j}.jpg`);
export const mapUrl = () => url('map.jpg');
