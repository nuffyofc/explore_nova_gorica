import type { City, Place } from './data';
import { mapUrl } from './data';
import { Gps } from './gps';
import type { Track, Turn } from './world';
import { addDays, clock, localNow, spansOn, status } from './hours';
import { lang, setLang, t, weekday, type Key, type Lang } from './i18n';

type Child = Node | string | null | false | undefined;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
const icon = (p: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${p}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`; return s; };
const ICON = { list: 'M4 6h16M4 12h16M4 18h10', map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14', x: 'M6 6l12 12M18 6 6 18', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19' };

/** What the sliders change. The scene reads it every frame. */
export interface SkyState { hour: number; clouds: number; rain: number; fog: number; cycle: boolean; dayMinutes: number }
export interface Actions {
  startWalk(): void; startTour(): void; taxi(p: Place): void; jump(p: Place): void; faster(): void; skip(): void; getOut(): void; view(): void; here(): { x: number; z: number; heading: number };
}
export interface Ride { target: Place; minutes: number; boost: number; inside: boolean; tour: boolean }

const NS = 'normalize' in String.prototype;
const plain = (s: string) => (NS ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s).toLowerCase();

export class UI {
  private root = document.getElementById('ui')!;
  private street = el('p', { class: 'street', 'aria-live': 'off' });
  private bar = el('div', { class: 'bar' });
  private ride = el('div', { class: 'ride', hidden: true });
  private caption = el('div', { class: 'caption', role: 'status' });
  private pins = el('div', { class: 'pins' });
  private card = el('section', { class: 'card', hidden: true });
  private dialog = el('dialog', { class: 'sheet' });
  private mini = el('canvas', { class: 'mini', width: 480, height: 480 });
  private miniButton = el('button', { class: 'gpsmap' }, this.mini);
  private gpsKeys = el('div', { class: 'gpskeys' });
  private speedo = el('b', {});
  private banner = el('div', { class: 'turn' });
  private gpsBox = el('section', { class: 'gps' }, this.banner, el('div', { class: 'gpsview' }, this.miniButton, this.gpsKeys), el('div', { class: 'plate' }, this.street, this.speedo));
  private gps: Gps;
  private info = el('section', { class: 'info', role: 'status' });
  private near: Place | null = null;
  private hidden: Place | null = null;
  private skyBox = el('section', { class: 'card skybox', hidden: true });
  private skySync: (() => void) | null = null;
  private labels = new Map<Place, { b: HTMLButtonElement; on: boolean; x: number; y: number }>();
  private route: { x: number[]; z: number[] } | null = null;
  private mapImage = new Image();
  private intro: HTMLElement | null = null;
  private filter = new Set(['sight', 'business', 'stop']);
  private shown: Place | null = null;
  private lastRide: Ride | null = null;
  private captionTimer = 0;
  started = false;

  constructor(private city: City, private act: Actions, private touch: boolean, private sky: SkyState) {
    this.root.append(this.pins, this.bar, this.gpsBox, this.caption, this.info, this.ride, this.card, this.skyBox, this.dialog);
    this.mapImage.src = mapUrl(); this.gps = new Gps(city, this.mini); this.gpsHands();
    this.dialog.addEventListener('click', (e) => { if (e.target === this.dialog) this.dialog.close(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.dialog.open) { this.closeCard(); this.closeSky(); } });
    this.relabel();
  }
  get busy() { return this.dialog.open || !this.started; }

  private relabel() {
    document.documentElement.lang = lang;
    this.bar.replaceChildren(
      el('button', { onclick: () => this.openList() }, icon(ICON.list), t('places')),
      el('button', { onclick: () => this.openMap() }, icon(ICON.map), t('map')),
      el('button', { 'aria-label': t('sky'), title: t('sky'), onclick: () => (this.skyBox.hidden ? this.openSky() : this.closeSky()) }, icon(ICON.sun), el('span', { class: 'skyword' }, t('sky'))),
      this.langs(),
    );
    this.miniButton.setAttribute('aria-label', t('map'));
    const key = (text: string, label: Key, f: () => void) => el('button', { 'aria-label': t(label), title: t(label), onclick: f }, text);
    this.gpsKeys.replaceChildren(key('+', 'zoomIn', () => this.zoomGps(1.35)), key('−', 'zoomOut', () => this.zoomGps(1 / 1.35)), key('3D', 'tilt', () => { this.gps.tilt = this.gps.tilt > 20 ? 0 : 52; this.poseGps(); }), key('N', 'northUp', () => { this.gps.north = !this.gps.north; }));
    if (this.near) this.fillInfo(this.near);
    if (!this.skyBox.hidden) this.openSky();
    if (this.shown) this.openCard(this.shown);
    if (this.lastRide) this.setRide({ ...this.lastRide }, true);
    if (this.intro) this.showIntro();
  }
  private langs() {
    return el('div', { class: 'langs', role: 'group', 'aria-label': t('language') }, ...(['sl', 'it', 'en'] as Lang[]).map((l) =>
      el('button', { lang: l, 'aria-pressed': String(l === lang), onclick: () => { setLang(l); this.relabel(); } }, l.toUpperCase())));
  }

  showIntro() {
    const go = (f: () => void) => () => { this.intro?.remove(); this.intro = null; this.started = true; document.body.classList.add('started'); f(); };
    const n = el('main', { class: 'intro' },
      el('div', { class: 'introtext' }, el('h1', {}, 'Nova Gorica'), el('p', { class: 'tagline' }, t('tagline')),
        el('div', { class: 'go' }, el('button', { class: 'primary', onclick: go(this.act.startWalk) }, t('startWalk')), el('button', { class: 'taxi', onclick: go(this.act.startTour) }, t('startTour'))),
        el('p', { class: 'help' }, t(this.touch ? 'helpTouch' : 'helpKeys')), this.langs(),
        el('p', { class: 'credit' }, `${t('credit')}: © OpenStreetMap contributors (ODbL) · GURS / ARSO (CC BY 4.0) · Mapzen Terrain Tiles`)));
    this.intro ? this.intro.replaceWith(n) : this.root.append(n);
    this.intro = n;
  }

  // ---------- navigation screen ----------
  private zoomGps(k: number) { this.gps.zoom = Math.min(3.2, Math.max(0.55, this.gps.zoom * k)); }
  private poseGps() { this.mini.style.transform = this.gps.tilt > 2 ? `perspective(300px) rotateX(${this.gps.tilt}deg) scale(1.75) translateY(-9%)` : 'none'; }
  /** Wheel zooms, dragging up or down tilts, a tap opens the full map. */
  private gpsHands() {
    let from: { y: number; x: number; tilt: number } | null = null, moved = false; const m = this.miniButton; this.poseGps();
    m.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomGps(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    m.addEventListener('pointerdown', (e) => { m.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, tilt: this.gps.tilt }; moved = false; });
    m.addEventListener('pointermove', (e) => { if (!from) return; const dy = e.clientY - from.y; if (Math.hypot(dy, e.clientX - from.x) > 6) moved = true; if (moved) { this.gps.tilt = Math.min(62, Math.max(0, from.tilt - dy * 0.6)); this.poseGps(); } });
    m.addEventListener('pointerup', () => { from = null; }); m.addEventListener('pointercancel', () => { from = null; });
    m.addEventListener('click', () => { if (!moved) this.openMap(); moved = false; });
  }
  navigate(x: number, z: number, heading: number, dt: number, track?: Track) { this.gps.render(x, z, heading, track, track ? this.lastRide?.target ?? null : null, dt); this.route = track ?? null; }
  /** Street plate, speed, and the next turn while riding. */
  guide(street: string, kmh: number | null, next: (Turn & { away: number }) | null, left: number) {
    if (street && this.street.textContent !== street) this.street.textContent = street;
    this.gpsBox.classList.toggle('named', !!street); const v = kmh === null ? '' : `${Math.round(kmh)} km/h`; if (this.speedo.textContent !== v) this.speedo.textContent = v;
    this.banner.classList.toggle('on', kmh !== null); if (kmh === null) return;
    const end = !next || next.away > left, away = end ? left : next.away, side = end ? 0 : next.angle, dist = away > 950 ? `${(away / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(away / 10) * 10)} m`;
    const word = end ? this.lastRide?.target.name ?? t('arrive') : `${t(Math.abs(side) < 0.75 ? (side < 0 ? 'bearLeft' : 'bearRight') : side < 0 ? 'turnLeft' : 'turnRight')}${next.name ? `, ${next.name}` : ''}`, id = `${dist}|${word}`;
    if (this.banner.dataset.id === id) return; this.banner.dataset.id = id;
    const arrow = icon(end ? 'M12 21s7-6.4 7-11.4A7 7 0 0 0 5 9.600C5 14.600 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5' : Math.abs(side) < 0.75 ? 'M12 21v-8l5-6M17 13V7h-6' : 'M7 21v-8a4 4 0 0 1 4-4h8M14 4l5 5-5 5'); if (side < 0) arrow.style.scale = '-1 1';
    this.banner.replaceChildren(arrow, el('strong', {}, dist), el('span', {}, word));
  }

  // ---------- a sight right here: tells about itself, and leaves by itself ----------
  private fillInfo(p: Place) {
    const s = this.state(p);
    this.info.replaceChildren(el('div', { class: 'infotext' }, el('strong', {}, p.name), s && el('span', { class: s.open ? 'badge on' : 'badge off' }, s.text), p[lang] && el('p', {}, p[lang])),
      el('div', { class: 'infokeys' }, el('button', { onclick: () => this.openCard(p) }, t('more')), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => { this.hidden = p; this.setNear(null); } }, icon(ICON.x))));
  }
  setNear(p: Place | null) {
    if (p !== this.hidden && p) this.hidden = null; if (p === this.hidden) p = null; if (!this.card.hidden || !this.started) p = null;
    if (p === this.near) return; this.near = p; this.info.classList.toggle('on', !!p); if (p) { this.fillInfo(p); this.caption.classList.remove('on'); }
  }

  // ---------- hours ----------
  private state(p: Place) {
    if (!p.hours) return null;
    const s = status(p.hours);
    if (s.open) return { open: true, text: s.until === undefined ? t('always') : `${t('open')} ${t('until')} ${clock(s.until)}` };
    const n = s.next, when = n ? (n.inDays === 0 ? t('today') : weekday(addDays(localNow().date, n.inDays))) : '';
    return { open: false, text: n ? `${t('closed')} · ${t('opens')} ${when} ${clock(n.at)}` : t('closed') };
  }
  private badge(p: Place) { const s = this.state(p); return s && el('span', { class: s.open ? 'badge on' : 'badge off' }, s.text); }
  private line([op, ref]: [string, string]) {
    const c = op === 'si' ? this.city.colours[ref] ?? '#1f6fb5' : '#5b6670';
    return el('span', { class: 'line', style: `background:${c}` }, ref);
  }

  // ---------- card ----------
  openCard(p: Place) {
    this.closeSky(); this.setNear(null);
    this.shown = p;
    const kids: Child[] = [el('header', {}, el('h2', {}, p.name), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.closeCard() }, icon(ICON.x)))];
    if (p.cat === 'stop') kids.push(p.lines?.length ? el('p', { class: 'lines' }, `${t('lines')}: `, ...p.lines.map((l) => this.line(l))) : el('p', { class: 'muted' }, t('noLines')));
    else {
      kids.push(this.badge(p), el('p', {}, p[lang]));
      if (p.hours && p.hours !== '24/7') {
        const d0 = localNow().date;
        kids.push(el('table', {}, el('tbody', {}, ...Array.from({ length: 7 }, (_, i) => {
          const d = addDays(d0, i), s = spansOn(p.hours!, d);
          return el('tr', { class: i ? undefined : 'now' }, el('th', { scope: 'row' }, i ? weekday(d) : `${weekday(d)} (${t('today')})`), el('td', {}, s?.length ? s.map(([a, b]) => `${clock(a)}–${clock(b === 1440 ? 1440 : b % 1440)}`).join(', ') : t('closed')));
        }))));
      }
      kids.push(el('p', { class: 'muted' }, p.hours ? t(p.src === 'official' ? 'srcOfficial' : 'srcOsm') : p.cat === 'business' ? t('noHours') : ''));
    }
    const q = encodeURIComponent(p.cat === 'stop' ? `${p.lat},${p.lon}` : `${p.name} Nova Gorica`);
    kids.push(el('div', { class: 'acts' },
      el('button', { class: 'taxi', onclick: () => { this.closeCard(); this.act.taxi(p); } }, t('taxiHere')),
      el('button', { onclick: () => { this.closeCard(); this.act.jump(p); } }, t('walkHere'))),
      el('p', { class: 'links' }, el('a', { href: `https://www.google.com/maps/search/?api=1&query=${q}`, target: '_blank', rel: 'noopener' }, t(p.cat === 'stop' ? 'googleStop' : 'google')),
        p.link && el('a', { href: p.link, target: '_blank', rel: 'noopener' }, t('site'))));
    this.card.replaceChildren(...kids.filter((k): k is Node | string => !!k));
    this.card.setAttribute('aria-label', p.name);
    this.card.hidden = false;
  }
  closeCard() { this.card.hidden = true; this.shown = null; }

  // ---------- time and weather ----------
  openSky() {
    const s = this.sky, sync: (() => void)[] = [];
    const slide = (label: string, key: 'hour' | 'clouds' | 'rain' | 'fog' | 'dayMinutes', max: number, step: number, show: (v: number) => string, min = 0) => {
      const out = el('output', {}), input = el('input', { type: 'range', min, max, step });
      input.addEventListener('input', () => { s[key] = +input.value; if (key === 'hour') { s.cycle = false; } this.syncSky(); });
      sync.push(() => { input.value = String(s[key]); const text = show(s[key]); if (out.textContent !== text) { out.textContent = text; input.setAttribute('aria-valuetext', text); } input.style.setProperty('--at', `${((s[key] - min) / (max - min)) * 100}%`); });
      return el('label', { class: `slide ${key}` }, el('span', {}, label), out, input);
    };
    const cent = (v: number) => `${Math.round(v * 100)} %`, box = el('input', { type: 'checkbox' }), hhmm = (v: number) => clock((Math.floor((v * 60) / 5) * 5) % 1440);
    box.addEventListener('change', () => { s.cycle = box.checked; this.syncSky(); }); sync.push(() => { box.checked = s.cycle; });
    this.skyBox.replaceChildren(
      el('header', {}, el('h2', {}, t('sky')), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.closeSky() }, icon(ICON.x))),
      slide(t('time'), 'hour', 23.99, 0.01, hhmm),
      el('div', { class: 'row' }, el('label', { class: 'check' }, box, t('cycle')), el('button', { onclick: () => { s.hour = localNow().minute / 60; s.cycle = false; this.syncSky(); } }, t('now'))),
      slide(t('dayLength'), 'dayMinutes', 60, 1, (v) => `${v} ${t('minutes')}`, 1),
      slide(t('clouds'), 'clouds', 1, 0.01, cent), slide(t('rain'), 'rain', 1, 0.01, cent), slide(t('fog'), 'fog', 1, 0.01, cent));
    this.skyBox.setAttribute('aria-label', t('sky')); this.skyBox.hidden = false; this.closeCard();
    this.skySync = () => sync.forEach((f) => f()); this.syncSky();
  }
  closeSky() { this.skyBox.hidden = true; this.skySync = null; }
  syncSky() { this.skySync?.(); }

  // ---------- list ----------
  openList() {
    const here = this.act.here(), list = el('ul', { class: 'list' });
    const input = el('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search') });
    const fill = () => {
      const q = plain(input.value.trim());
      const hits = this.city.places.filter((p) => this.filter.has(p.cat) && plain(p.name).includes(q)).map((p) => ({ p, d: Math.hypot(p.x - here.x, p.z - here.z) })).sort((a, b) => a.d - b.d);
      list.replaceChildren(...(hits.length ? hits.map(({ p, d }) => el('li', {}, el('button', { onclick: () => { this.dialog.close(); this.openCard(p); } },
        el('i', { class: `dot ${p.cat}` }), el('span', { class: 'name' }, p.name, this.badge(p) || (p.lines?.length ? el('span', { class: 'lines' }, ...p.lines.map((l) => this.line(l))) : null)),
        el('span', { class: 'dist' }, d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(1)} km`)))) : [el('li', { class: 'muted' }, t('noMatch'))]));
    };
    input.addEventListener('input', fill);
    const chips = (['sight', 'business', 'stop'] as const).map((k) => {
      const b = el('button', { class: 'chip', 'aria-pressed': String(this.filter.has(k)), onclick: () => { this.filter.has(k) ? this.filter.delete(k) : this.filter.add(k); b.setAttribute('aria-pressed', String(this.filter.has(k))); fill(); } }, el('i', { class: `dot ${k}` }), t(k as Key));
      return b;
    });
    fill();
    this.sheet(t('places'), el('div', { class: 'tools' }, input, el('div', { class: 'chips' }, ...chips), el('button', { class: 'taxi wide', onclick: () => { this.dialog.close(); this.act.startTour(); } }, t('startTour'))), list);
  }
  private sheet(title: string, ...kids: Node[]) {
    this.dialog.replaceChildren(el('header', {}, el('h2', {}, title), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.dialog.close() }, icon(ICON.x))), ...kids);
    this.dialog.setAttribute('aria-label', title);
    if (!this.dialog.open) this.dialog.showModal();
  }

  // ---------- maps ----------
  private pct(x: number, z: number) { const c = this.city; return [((x - c.x0) / (c.nx * c.chunk)) * 100, ((z - c.z0) / (c.nz * c.chunk)) * 100]; }
  openMap() {
    const at = (x: number, z: number) => { const [a, b] = this.pct(x, z); return `left:${a}%;top:${b}%`; }, h = this.act.here(), c = this.city, rank = { sight: 0, business: 1, stop: 2 };
    const pins = [...c.places].sort((a, b) => rank[a.cat] - rank[b.cat]).map((p) => ({ p, b: el('button', { class: `pin ${p.cat}`, style: at(p.x, p.z), 'aria-label': p.name, title: p.name, onclick: () => { this.dialog.close(); this.openCard(p); } }, el('span', {}, p.name)) }));
    const way = this.route && (() => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), l = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'), r = this.route!; s.setAttribute('viewBox', `${c.x0} ${c.z0} ${c.nx * c.chunk} ${c.nz * c.chunk}`); s.setAttribute('class', 'way'); l.setAttribute('points', r.x.filter((_, i) => i % 4 === 0).map((x, i) => `${x.toFixed(0)},${r.z[i * 4].toFixed(0)}`).join(' ')); s.append(l); return s; })();
    const board = el('div', { class: 'board' }, el('img', { src: mapUrl(), alt: '', draggable: 'false' }), way, ...pins.map((q) => q.b).reverse(), el('i', { class: 'me', style: `${at(h.x, h.z)};rotate:${h.heading}rad`, title: t('you') })), scroll = el('div', { class: 'scroll' }, board);
    let zoom = 1; const base = () => Math.max(scroll.clientWidth, 1000);
    /** Names appear when there is room for them, sights first, and fade when there is not. */
    const settle = () => {
      const W = board.offsetWidth, H = (W * c.nz) / c.nx, used: number[][] = [];
      for (const { p, b } of pins) {
        const [a, d] = this.pct(p.x, p.z), x = (a * W) / 100, y = (d * H) / 100, w = p.name.length * 7.3 + 16, show = p.cat !== 'stop' || zoom > 1.7; b.classList.toggle('gone', !show); let name = false;
        if (show && (p.cat === 'sight' || zoom > (p.cat === 'stop' ? 2.6 : 1.35))) for (const side of [1, -1]) { const x0 = side > 0 ? x + 11 : x - 11 - w, box = [x0, y - 11, x0 + w, y + 11]; if (!used.some((u) => u[0] < box[2] && u[2] > box[0] && u[1] < box[3] && u[3] > box[1])) { used.push(box); b.classList.toggle('left', side < 0); name = true; break; } }
        b.classList.toggle('named', name);
      }
    };
    const setZoom = (z: number, cx = scroll.clientWidth / 2, cy = scroll.clientHeight / 2) => { z = Math.min(5, Math.max(1, z)); const k = z / zoom, x = scroll.scrollLeft + cx, y = scroll.scrollTop + cy; zoom = z; board.style.width = `${base() * z}px`; scroll.scrollTo(x * k - cx, y * k - cy); settle(); };
    scroll.addEventListener('wheel', (e) => { e.preventDefault(); const r = scroll.getBoundingClientRect(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const hands = new Map<number, [number, number]>(); let gap = 0;
    scroll.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !(e.target as HTMLElement).closest('.pin')) { scroll.setPointerCapture(e.pointerId); } hands.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; });
    scroll.addEventListener('pointermove', (e) => {
      const o = hands.get(e.pointerId); if (!o) return; if (e.pointerType === 'mouse') scroll.scrollBy(o[0] - e.clientX, o[1] - e.clientY); hands.set(e.pointerId, [e.clientX, e.clientY]);
      if (hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = scroll.getBoundingClientRect(); if (gap) setZoom((zoom * d) / gap, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); gap = d; }
    });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave'] as const) scroll.addEventListener(n, (e) => { hands.delete(e.pointerId); gap = 0; });
    this.sheet(t('map'), el('div', { class: 'mapwrap' }, scroll, el('div', { class: 'gpskeys mapkeys' }, el('button', { 'aria-label': t('zoomIn'), onclick: () => setZoom(zoom * 1.5) }, '+'), el('button', { 'aria-label': t('zoomOut'), onclick: () => setZoom(zoom / 1.5) }, '−'))));
    setZoom(1.6); const [a, b] = this.pct(h.x, h.z), H = (board.offsetWidth * c.nz) / c.nx;
    scroll.scrollTo((board.offsetWidth * a) / 100 - scroll.clientWidth / 2, (H * b) / 100 - scroll.clientHeight / 2);
  }

  /** Name labels floating in the scene. They keep their place while they fit, and fade in and out. */
  setPins(items: { p: Place; x: number; y: number; d: number; fade: number }[]) {
    const used: { x: number; y: number; w: number; h?: number }[] = [], keep = new Set<Place>(), most = innerWidth < 640 ? 4 : 7;
    for (const b of [this.caption, this.gpsBox, this.ride, this.info]) if (b.classList.contains('on') || (!b.hidden && (b === this.ride || b === this.gpsBox))) { const r = b.getBoundingClientRect(); used.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 + 18, w: r.width, h: r.height + 30 }); } // panels stay free of labels
    const order = [...items].sort((a, b) => a.d * (this.labels.get(a.p)?.on ? 0.75 : 1) - b.d * (this.labels.get(b.p)?.on ? 0.75 : 1));
    for (const i of order) {
      const w = Math.min(230, i.p.name.length * 7.6 + 74), was = this.labels.get(i.p)?.on ? 0.88 : 1.08; // a little stubborn, so labels do not flicker
      if (keep.size < most && i.fade > 0.02 && !used.some((u) => Math.abs(u.x - i.x) < ((u.w + w) / 2) * was && Math.abs(u.y - i.y) < (u.h ? u.h / 2 : 38 * was))) { used.push({ x: i.x, y: i.y, w }); keep.add(i.p); }
    }
    for (const i of items) {
      let l = this.labels.get(i.p);
      if (!l) { if (!keep.has(i.p)) continue; const b = el('button', { class: `label ${i.p.cat}`, onclick: () => this.openCard(i.p) }, el('i', { class: `dot ${i.p.cat}` }), el('span', {}, i.p.name), el('small', {})); this.pins.append(b); l = { b, on: false, x: i.x, y: i.y }; this.labels.set(i.p, l); void b.offsetWidth; }
      l.x = i.x; l.y = i.y; l.b.style.transform = `translate(-50%,-100%) translate(${i.x.toFixed(1)}px,${i.y.toFixed(1)}px) scale(${(1.04 - Math.min(0.24, i.d / 1700)).toFixed(3)})`; l.b.style.setProperty('--fade', i.fade.toFixed(2));
      const m = l.b.lastElementChild!, far = `${Math.max(10, Math.round(i.d / 10) * 10)} m`; if (m.textContent !== far) m.textContent = far;
    }
    const here = new Set(items.map((i) => i.p));
    for (const [p, l] of this.labels) { const on = keep.has(p); if (l.on !== on) { l.on = on; l.b.classList.toggle('on', on); l.b.tabIndex = on ? 0 : -1; } if (!on && !here.has(p) && getComputedStyle(l.b).opacity === '0') { l.b.remove(); this.labels.delete(p); } }
  }

  // ---------- taxi ----------
  setRide(r: Ride | null, force = false) {
    const o = this.lastRide;
    if (!force && r && o && r.target === o.target && r.minutes === o.minutes && r.boost === o.boost && r.inside === o.inside && r.tour === o.tour) return;
    this.lastRide = r; this.ride.hidden = !r; document.body.classList.toggle('riding', !!r);
    if (!r) return;
    this.ride.replaceChildren(
      el('p', {}, el('span', {}, r.tour ? t('tour') : t('rideTo')), el('strong', {}, r.target.name), el('span', { class: 'eta' }, `${r.minutes} ${t('minutes')}`)),
      el('div', { class: 'acts' }, el('button', { onclick: this.act.faster, 'aria-pressed': String(r.boost > 1) }, `${t('faster')} ${r.boost}×`), el('button', { onclick: this.act.skip }, t('skip')), el('button', { onclick: this.act.view }, t('camera').replace(this.touch ? / \(V\)/ : /$^/, '')), el('button', { onclick: this.act.getOut }, t('getOut'))));
  }
  say(title: string, text = '', seconds = 9) {
    this.caption.replaceChildren(el('strong', {}, title), text && el('span', {}, text) || '');
    this.caption.classList.add('on'); clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => this.caption.classList.remove('on'), seconds * 1000);
  }
}
