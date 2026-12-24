import '@fontsource-variable/familjen-grotesk/wght.css';
import './style.css';
import * as THREE from 'three';
import { loadCity, type City, type Place } from './data';
import { t } from './i18n';
import { loadSurfaces } from './materials';
import { Finish } from './post';
import { Scenery, type Quality } from './scenery';
import { env, Rain, Sky } from './sky';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { Taxi } from './taxi';
import { UI, type SkyState } from './ui';
import { World } from './world';

const touch = matchMedia('(pointer: coarse)').matches;
const phone = touch || Math.min(screen.width, screen.height) < 600;
const Q: Quality = phone
  ? { phone, view: 560, near: 30, hiTex: 1024, loTex: 128, trees: [16, 150, 480], treeMax: [60, 420, 1600], shadows: false, rich: false }
  : { phone, view: 1050, near: 90, hiTex: 2048, loTex: 256, trees: [70, 260, 900], treeMax: [360, 1500, 6000], shadows: true, rich: true };
const EYE = 1.68;

async function boot() {
  const bar = document.querySelector<HTMLElement>('#load i')!, text = document.querySelector<HTMLElement>('#load p')!;
  text.textContent = t('loading');
  try { start(await loadCity((s) => { bar.style.scale = `${s} 1`; })); document.getElementById('load')!.remove(); }
  catch (e) {
    console.error(e); text.textContent = t('failed'); bar.parentElement!.remove();
    const b = document.createElement('button'); b.textContent = t('retry'); b.onclick = () => location.reload(); text.after(b);
  }
}

function start(city: City) {
  const world = new World(city), canvas = document.getElementById('view') as HTMLCanvasElement;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: phone, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
  gl.setPixelRatio(ratio); gl.shadowMap.enabled = Q.shadows; gl.shadowMap.type = THREE.PCFShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, 0.15, 3000), fog = new THREE.Fog('#fff', 1, 2);
  cam.rotation.order = 'YXZ'; scene.fog = fog;
  const air: SkyState = { hour: 10.5, clouds: 0.25, rain: 0, fog: 0, cycle: true, dayMinutes: 24 };
  const sky = new Sky(gl, scene), rain = new Rain(phone ? 2500 : 7000), sun = new SunLight('#fff', 3);
  if (Q.shadows) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.far = 260; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; }
  const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy()), scenery = new Scenery(city, world, Q, aniso), taxi = new Taxi(world);
  sky.base = city.base ?? 0;
  scene.add(sky.dome, sun, rain.mesh, scenery.group, taxi.car);
  loadSurfaces(!phone, aniso).catch((e) => console.error('surfaces', e)); // the city still works without them
  let finish: Finish | null = phone ? null : new Finish(gl, scene, cam);

  // ---------- visitor ----------
  const me = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const VIEWS = ['seat', 'close', 'far', 'top'] as const; let shot = 0, zoomOut = 1;
  let mode: 'walk' | 'taxi' = 'walk', inside = true, lookYaw = 0, lookPitch = -0.04, wait = 0, idleLook = 0;
  let tour: Place[] = [];
  const told = new Set<string>();
  let settle = true; // the outside camera starts in place, then follows softly
  const byId = (id: string) => city.places.find((p) => p.id === id)!;

  let talking: Place | null = null; // the sight whose text is on screen
  const stand = (p: Place) => {
    if (p.cat !== 'stop') talking = p;
    const size = p.cat === 'stop' ? 0 : world.sizeAt(p.x, p.z);
    [me.x, me.z] = p.view ?? (size ? world.viewOf(p.x, p.z, size) : world.standNear(p.x, p.z));
    me.y = world.floor(me.x, me.z, world.ground(me.x, me.z)); me.yaw = Math.atan2(p.x - me.x, -(p.z - me.z)); me.pitch = Math.min(0.42, Math.max(-0.1, Math.atan2(world.ground(p.x, p.z) - me.y, Math.hypot(p.x - me.x, p.z - me.z)) + (size ? 0.09 : 0.03)));
  };
  const leave = (p?: Place) => {
    if (mode !== 'taxi') return;
    const c = taxi.car.position, h = taxi.heading;
    mode = 'walk'; taxi.stop(); ui.setRide(null);
    if (p) stand(p);
    else { [me.x, me.z] = world.standNear(c.x + Math.cos(h) * 3, c.z + Math.sin(h) * 3); me.y = world.floor(me.x, me.z, c.y); me.yaw = h + lookYaw; me.pitch = 0; }
  };
  const ride = (p: Place) => {
    const from = mode === 'taxi' ? taxi.car.position : me;
    if (!taxi.go(from.x, from.z, p)) { ui.say(t('noRoute')); return false; }
    mode = 'taxi'; lookYaw = 0; lookPitch = -0.04; wait = 0; taxi.seat(inside); ui.closeCard();
    return true;
  };
  const nextView = () => { shot = (shot + 1) % VIEWS.length; inside = !shot; taxi.seat(inside); lookYaw = 0; lookPitch = -0.04; settle = true; };
  const nextStop = () => {
    const c = taxi.car.position;
    tour.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    while (tour.length) if (ride(tour.shift()!)) return;
    ui.say(t('tourDone')); leave();
  };

  const ui = new UI(city, {
    startWalk: () => {},
    startTour: () => { told.clear(); tour = city.places.filter((p) => p.cat === 'sight'); if (mode === 'walk') taxi.car.position.set(me.x, me.y, me.z); nextStop(); },
    taxi: (p) => { tour = []; ride(p); },
    jump: (p) => { tour = []; if (mode === 'taxi') leave(); stand(p); },
    faster: () => { taxi.boost = taxi.boost === 1 ? 2 : taxi.boost === 2 ? 4 : 1; },
    skip: () => { wait = Math.min(wait, 0.1); taxi.skip(); },
    getOut: () => { tour = []; leave(); },
    view: () => nextView(),
    here: () => (mode === 'taxi' ? { x: taxi.car.position.x, z: taxi.car.position.z, heading: taxi.heading + lookYaw } : { x: me.x, z: me.z, heading: me.yaw }),
  }, touch, air);
  const asked = new URLSearchParams(location.search).get('place');
  stand(byId(city.places.some((p) => p.id === asked) ? asked! : 'bevkov-trg'));
  ui.showIntro();

  // ---------- controls ----------
  const keys = new Set<string>(), stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 }, knob = document.getElementById('stick')!;
  addEventListener('keydown', (e) => { const f = (e.target as HTMLElement).closest('input'); if (!f || (f.type !== 'search' && !e.code.startsWith('Arrow'))) { keys.add(e.code); if (e.code.startsWith('Arrow') && !ui.busy) e.preventDefault(); } });
  addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && mode === 'taxi' && !ui.busy && !(e.target as HTMLElement).closest('input')) nextView(); });
  canvas.addEventListener('wheel', (e) => { if (mode === 'taxi' && !inside) zoomOut = Math.min(2.6, Math.max(0.6, zoomOut * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); }, { passive: true });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); release(); });
  const drags = new Map<number, [number, number]>();
  const release = () => { stick.id = -1; stick.x = stick.y = 0; knob.classList.remove('on'); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && mode === 'walk' && stick.id < 0 && e.clientX < innerWidth * 0.45) {
      Object.assign(stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
      knob.style.left = `${e.clientX}px`; knob.style.top = `${e.clientY}px`; knob.classList.add('on'); knob.style.setProperty('--x', '0px'); knob.style.setProperty('--y', '0px');
    } else drags.set(e.pointerId, [e.clientX, e.clientY]);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      let x = (e.clientX - stick.x0) / 48, y = (e.clientY - stick.y0) / 48; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      stick.x = x; stick.y = y; knob.style.setProperty('--x', `${x * 40}px`); knob.style.setProperty('--y', `${y * 40}px`); return;
    }
    const d = drags.get(e.pointerId); if (!d) return;
    const k = e.pointerType === 'touch' ? 0.0058 : 0.0042, dx = (e.clientX - d[0]) * k, dy = (e.clientY - d[1]) * k;
    drags.set(e.pointerId, [e.clientX, e.clientY]);
    if (mode === 'walk') { me.yaw += dx; me.pitch = Math.min(1.3, Math.max(-1.2, me.pitch - dy)); }
    else { lookYaw += dx; lookPitch = Math.min(0.9, Math.max(-0.8, lookPitch - dy)); idleLook = 0; }
  });
  const up = (e: PointerEvent) => { drags.delete(e.pointerId); if (e.pointerId === stick.id) release(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  const resize = () => { gl.setSize(innerWidth, innerHeight, false); finish?.size(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 0.8 ? 78 : 66; cam.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // ---------- each frame ----------
  let last = performance.now(), slow = 0, frames = 0, bob = 0, tick = 0;
  const v = new THREE.Vector3(), chase = new THREE.Vector3(), aimAt = new THREE.Vector3(), clear = new Map<Place, boolean>(); let turnCheck = 0;
  const pins = () => {
    if (!ui.started) return ui.setPins([]);
    const c = cam.position, out: { p: Place; x: number; y: number; d: number; fade: number }[] = [], riding = mode === 'taxi';
    for (const p of city.places) {
      const d = Math.hypot(p.x - c.x, p.z - c.z), reach = p.cat === 'stop' ? 90 : p.cat === 'sight' ? 480 : 320, close = p.cat === 'stop' ? 3 : 20;
      if (d > reach || d < 3) continue;
      v.set(p.x, world.ground(p.x, p.z) + (p.cat === 'stop' ? 3.1 : 7 + d * 0.03), p.z).project(cam);
      if (v.z >= 1 || Math.abs(v.x) > 1.05 || v.y < -0.85) continue;
      const edge = Math.min(1, (1.05 - Math.abs(v.x)) / 0.16), away = Math.min(1, (reach - d) / (reach * 0.22)), here = Math.min(1, Math.max(0, (d - close) / 10)), hid = p.cat !== 'stop' && d > 130 && clear.get(p) === false ? 0 : 1;
      out.push({ p, d, x: (v.x * 0.5 + 0.5) * innerWidth, y: Math.max(116, (-v.y * 0.5 + 0.5) * innerHeight), fade: edge * away * here * hid * (riding && p.cat === 'stop' ? 0 : 1) });
    }
    ui.setPins(out);
    const p = city.places[turnCheck++ % city.places.length]; if (p.cat !== 'stop' && Math.hypot(p.x - c.x, p.z - c.z) < 480) clear.set(p, world.sees(c.x, c.z, p.x, p.z, Math.max(30, world.sizeAt(p.x, p.z)))); // one line of sight per frame
  };
  /** The sight or shop the visitor stands at, if any. It keeps talking until they are clearly past it. */
  const nearby = () => {
    if (mode === 'taxi') { talking = null; return ui.setNear(null); }
    const reach = (p: Place) => (p.view ? Math.hypot(p.x - p.view[0], p.z - p.view[1]) + 8 : 0) || Math.min(70, 26 + world.sizeAt(p.x, p.z) * 0.75), off = (p: Place) => Math.hypot(p.x - me.x, p.z - me.z);
    if (talking && off(talking) > reach(talking) * 1.2) talking = null;
    let best = talking ? off(talking) / reach(talking) - 0.25 : 1;
    for (const p of city.places) { if (p.cat === 'stop' || p === talking) continue; const d = off(p), k = d / Math.min(90, reach(p)), facing = d < 14 || Math.cos(Math.atan2(p.x - me.x, -(p.z - me.z)) - me.yaw) > 0.5; if (k < best && facing) { best = k; talking = p; } }
    ui.setNear(talking);
  };

  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000), real = now - last; last = now; tick++;
    if (mode === 'walk') {
      let fx = 0, fz = 0;
      if (!ui.busy) {
        if (keys.has('KeyW') || keys.has('ArrowUp')) fz++; if (keys.has('KeyS') || keys.has('ArrowDown')) fz--; if (keys.has('KeyD')) fx++; if (keys.has('KeyA')) fx--;
        if (keys.has('ArrowLeft')) me.yaw -= 1.8 * dt; if (keys.has('ArrowRight')) me.yaw += 1.8 * dt;
        const l = Math.hypot(fx, fz); if (l > 1) { fx /= l; fz /= l; }
        fx += stick.x; fz -= stick.y;
      }
      const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.97, sp = (run ? 7.5 : 3.6) * Math.min(dt, 0.05), s = Math.sin(me.yaw), k = Math.cos(me.yaw);
      if (fx || fz) { [me.x, me.z] = world.slide(me.x, me.z, (s * fz + k * fx) * sp, (-k * fz + s * fx) * sp, 0.42); bob += sp * 1.9; }
      const y = world.floor(me.x, me.z, me.y); me.y += (y - me.y) * Math.min(1, dt * 14);
      cam.position.set(me.x, me.y + EYE + Math.sin(bob) * 0.025, me.z); cam.rotation.set(me.pitch, -me.yaw, 0);
    } else {
      taxi.update(dt);
      const c = taxi.car.position, h = taxi.heading;
      if (!drags.size && (idleLook += dt) > 3.5) { const a = Math.atan2(Math.sin(lookYaw), Math.cos(lookYaw)), k = Math.exp(-dt * 1.2); lookYaw = a * k; lookPitch = -0.04 + (lookPitch + 0.04) * k; } // the view eases forward again by itself
      if (inside) { cam.position.set(c.x + Math.sin(h) * 0.15, c.y + 1.5, c.z - Math.cos(h) * 0.15); settle = true; cam.rotation.set(lookPitch + taxi.car.rotation.x * 0.6, -(h + lookYaw), 0); }
      else {
        const top = shot === 3, a = h + lookYaw, r = [0, 6.8, 12, 34][shot] * zoomOut, p = Math.min(1.45, Math.max(0.05, [0, 0.2, 0.3, 1.1][shot] - lookPitch - 0.04)), k = settle ? 1 : 1 - Math.exp(-dt * (top ? 3 : 5.5) * taxi.boost);
        chase.set(c.x - Math.sin(a) * r * Math.cos(p), c.y + 1.3 + r * Math.sin(p), c.z + Math.cos(a) * r * Math.cos(p));
        const wasX = cam.position.x, wasY = cam.position.y, wasZ = cam.position.z; chase.set(wasX + (chase.x - wasX) * k, wasY + (chase.y - wasY) * k, wasZ + (chase.z - wasZ) * k);
        // keep an even distance, whatever the speed
        const dx = chase.x - c.x, dz = chase.z - c.z, l = Math.hypot(dx, dz) || 1, flat = r * Math.cos(p); if (Math.abs(l - flat) > flat * 0.18) { const q = l > flat ? flat * 1.18 : flat * 0.82; chase.x = c.x + (dx / l) * q; chase.z = c.z + (dz / l) * q; }
        // never inside a house: come closer until the car is in sight
        for (let i = 0; i < 9 && !top && (world.insideBuilding(chase.x, chase.z) || !world.sees(c.x, c.z, chase.x, chase.z, 1)); i++) { chase.x += (c.x - chase.x) * 0.16; chase.z += (c.z - chase.z) * 0.16; chase.y += 0.25; }
        chase.y = Math.max(chase.y, world.ground(chase.x, chase.z) + 0.7); cam.position.copy(chase); aimAt.set(c.x + Math.sin(h) * 2.2, c.y + 1.3, c.z - Math.cos(h) * 2.2); cam.lookAt(aimAt); settle = false;
      }
      for (const p of city.places) if (p.cat === 'sight' && p !== taxi.target && !told.has(p.id) && Math.hypot(p.x - c.x, p.z - c.z) < 110) { told.add(p.id); ui.say(p.name, p[document.documentElement.lang as 'sl']); break; }
      if (taxi.arrived) {
        const p = taxi.target!;
        if (!tour.length && !wait) { const wasTour = told.has('tour'); told.delete('tour'); if (wasTour) ui.say(t('tourDone')); leave(p); }
        else if (!wait) { wait = 9; told.add(p.id); told.add('tour'); ui.say(p.name, p[document.documentElement.lang as 'sl'], 8.5); }
        else if ((wait -= dt * taxi.boost) <= 0) { wait = 0; nextStop(); }
      }
      if (mode === 'taxi' && taxi.target) ui.setRide({ target: taxi.target, minutes: taxi.minutesLeft, boost: taxi.boost, inside, tour: tour.length > 0 || told.has('tour') });
    }
    const P = cam.position;
    if (air.cycle) air.hour = (air.hour + (dt * 24) / (air.dayMinutes * 60)) % 24;
    env.time.value = (now / 1000) % 3600; sky.from(P); sky.set(air, now); taxi.lights(env.night.value);
    sun.position.copy(sky.lightDir); sun.color.copy(sky.sunColor); sun.intensity = sky.sunPower; scene.environmentIntensity = sky.ambient;
    fog.color.copy(sky.haze); fog.far = Math.max(45, Q.view * 1.02 * sky.fogFar); fog.near = fog.far * 0.35 * sky.fogFar;
    gl.toneMappingExposure = 0.92 + env.night.value * 0.5; rain.update(P, air.rain, sky.haze);
    cam.getWorldDirection(v); const face = Math.atan2(v.x, -v.z), half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, cam.aspect)) + Math.abs(cam.rotation.x) * 0.5;
    scenery.update(P.x, P.z, face, Math.abs(v.y) > 0.8 ? 3.1 : half);
    if (finish) finish.render(dt, gl.toneMappingExposure); else gl.render(scene, cam);
    pins();
    if (ui.started) {
      const riding = mode === 'taxi', q = riding ? taxi.car.position : me, h = riding ? taxi.heading : me.yaw; if (!phone || tick % 2 === 0) ui.navigate(q.x, q.z, h, phone ? dt * 2 : dt, riding ? taxi.track ?? undefined : undefined);
      if (tick % 10 === 0) { ui.guide(world.streetName(q.x, q.z), riding ? taxi.speed * 3.6 : null, riding ? taxi.next : null, taxi.track ? taxi.track.length - taxi.s : 0); nearby(); }
    }
    if (tick % 8 === 0 && air.cycle) ui.syncSky();
    // lower the resolution on devices that cannot keep up
    if (scenery.ready && document.visibilityState === 'visible') { slow += real; if (++frames === 90) { const ms = slow / 90; if (ms > 21 && ms < 400 && Q.view > (phone ? 380 : 620)) Q.view *= 0.85; else if (ms > 30 && ms < 400 && finish) { finish.dispose(); finish = null; } else if (ms > 30 && ms < 400 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.82); gl.setPixelRatio(ratio); resize(); } slow = frames = 0; } }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (location.search.includes('debug')) Object.assign(window, { ng: { me, air, env, sky, fog, finish: () => finish, drawn: () => ({ ...gl.info.render }), world, taxi, ui, gl, scenery, cam, city, stand, ride, mode: () => mode, byId, look: (yaw: number, pitch = 0) => { me.yaw = yaw; me.pitch = pitch; } } });
}
boot();
