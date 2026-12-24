import * as THREE from 'three';

/** Shared by every material, so the whole city changes together. */
export const env = {
  night: { value: 0 }, wet: { value: 0 }, time: { value: 0 }, day: { value: new THREE.Color(1, 1, 1) },
};
export interface Weather { hour: number; clouds: number; rain: number; fog: number }

const LAT = (45.956 * Math.PI) / 180, DECL = (3 * Math.PI) / 180, NOON = 13.1; // mid September, summer time
/** Unit vector to the sun. x east, y up, z south. */
export function sunAt(hour: number) {
  const h = ((hour - NOON) * 15 * Math.PI) / 180;
  return new THREE.Vector3(-Math.cos(DECL) * Math.sin(h), Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(h), -(Math.cos(LAT) * Math.sin(DECL) - Math.sin(LAT) * Math.cos(DECL) * Math.cos(h)));
}

type Stop = [number, string, string, string, number]; // sun height in degrees, top of sky, horizon, sunlight, brightness of the sky
const STOPS: Stop[] = [
  [-14, '#060a16', '#101a2c', '#9db4e0', 0.10], [-6, '#16264c', '#4a4666', '#9db4e0', 0.24], [-1, '#355788', '#d98f68', '#ff6a2a', 0.55],
  [5, '#4a7fb8', '#ecc398', '#ffa860', 0.85], [14, '#4384c6', '#d3dbd8', '#ffdcaf', 1.0], [35, '#3478c4', '#bfd8ea', '#fff2e0', 1.08],
];
const a = new THREE.Color(), b = new THREE.Color();
function at(deg: number, k: 1 | 2 | 3, out: THREE.Color) {
  let i = 0; while (i < STOPS.length - 2 && deg > STOPS[i + 1][0]) i++;
  const t = THREE.MathUtils.clamp((deg - STOPS[i][0]) / (STOPS[i + 1][0] - STOPS[i][0]), 0, 1);
  return { c: out.copy(a.set(STOPS[i][k])).lerp(b.set(STOPS[i + 1][k]), t), l: STOPS[i][4] + t * (STOPS[i + 1][4] - STOPS[i][4]) };
}

const FRAG = /* glsl */ `
uniform vec3 top, low, sunCol, sunDir, moonDir; uniform float clouds, night, time, haze, disc; uniform vec4 peaks[6]; varying vec3 vDir;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i = 0; i < 6; i++){ s += a * n2(p); p = mat2(1.62, 1.22, -1.22, 1.62) * p + 17.; a *= .5; } return s; }
float fb3(vec2 p){ float s = 0., a = .5; for(int i = 0; i < 3; i++){ s += a * n2(p); p = mat2(1.62, 1.22, -1.22, 1.62) * p + 17.; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vDir); float y = max(d.y, 0.);
  float s = max(dot(d, sunDir), 0.), up = clamp(sunDir.y * 4., 0., 1.), clear = 1. - clouds * .85;
  vec3 c = mix(low, mix(low, top, .72), pow(clamp(y * 2.6, 0., 1.), .7)); c = mix(c, top, smoothstep(.12, .75, y)); c = mix(c, top * vec3(.62, .74, .92), smoothstep(.5, 1., y) * .55); // pale, blue, deep blue
  float side = pow(max(dot(normalize(d.xz + 1e-4), normalize(sunDir.xz + 1e-4)) * .5 + .5, 0.), 2.);
  c += sunCol * side * exp(-y * 7.) * (.34 - .24 * up) * clear;                         // warm horizon on the sun's side
  c = mix(c, c * vec3(.93, .86, 1.02), (1. - side) * exp(-y * 5.) * (1. - up) * .6 * (1. - night));
  float g = .8, mie = (1. - g * g) / pow(1. + g * g - 2. * g * s, 1.5);                 // haze lit from behind
  c += sunCol * (mie * .011 + pow(s, 420.) * 1.6 + pow(s, 24.) * .09) * clear;
  float star = step(.9975, h2(floor(d.xz / (y + .35) * 210.))) * smoothstep(.05, .4, y);
  c += star * night * (1. - clouds) * .9 * h2(floor(d.xz / (y + .35) * 210.) + 3.);
  if (disc > 0.) {
    c += sunCol * smoothstep(.99988, .99995, s) * 46. * (1. - smoothstep(.35, .8, clouds));
    float m = dot(d, moonDir); c += vec3(.85, .9, 1.) * smoothstep(.99985, .9999, m) * night * 1.4 * (1. - clouds);
  }
  float hazeUp = smoothstep(.0, .16, d.y);
  { vec2 q = d.xz / (d.y + .2) * .8 + time * .002; float ci = fb3(q * vec2(1.1, 4.2) + fb3(q * 2.) * 1.3); c = mix(c, mix(c, low * 1.12 + sunCol * .14, .75), smoothstep(.46, .82, ci) * hazeUp * .5 * (1. - night * .7) * smoothstep(0., .15, clouds + .1)); } // thin high cloud
  if (d.y > .012 && clouds > .01) { // heaped clouds: density towards the sun decides light and shade
    vec2 p = d.xz / (d.y + .11) * 1.15 + time * .006, warp = vec2(fb3(p * .55), fb3(p * .55 + 9.)) * .9, sd = normalize(sunDir.xz + 1e-4) * .16;
    float lo = 1. - clouds * .9, f = fbm(p + warp) * 1.3 + clouds * .13, cover = smoothstep(lo, lo + .2 + clouds * .12, f), deep = smoothstep(lo, lo + .55, f);
    float ahead = smoothstep(lo, lo + .5, fb3(p + warp + sd) * 1.3 + clouds * .13), shade = clamp(deep * .55 + ahead * .5, 0., 1.);
    vec3 grey3 = vec3(dot(low, vec3(.33))), base = mix(low, grey3, .7), lit = base * 1.28 + sunCol * (.5 * up + .3) * (1. - clouds * .72), dark = mix(base, vec3(dot(top, vec3(.33))), .45) * mix(.78, .5, clouds) + sunCol * .03;
    vec3 cl = mix(lit, dark, pow(shade, 1.35)); cl += sunCol * (pow(s, 12.) * .55 + pow(s, 80.) * 2.2) * (1. - deep) * (1. - clouds * .7); // bright rim near the sun
    c = mix(c, cl, cover * hazeUp * .97);
  }
  { // the real mountains round the town, in the haze
    float h = 0., tall = 0.; for (int i = 0; i < 6; i++) { vec2 e = normalize(d.xz + 1e-5); float a = acos(clamp(dot(e, peaks[i].xy), -1., 1.)) / peaks[i].w, k = peaks[i].z * (exp(-a * a) * .75 + exp(-abs(a) * 1.4) * .25); h = max(h, k); }
    float az = atan(d.x, -d.z); h += (n2(vec2(az * 14., 2.)) * .6 + n2(vec2(az * 47., 5.)) * .25 + n2(vec2(az * 160., 7.)) * .1 - .4) * .022 * smoothstep(.0, .06, h);
    float m = smoothstep(.0015, -.0015, d.y - h), wood = n2(vec2(az * 220., d.y * 700.)) * .5 + n2(vec2(az * 60., d.y * 170.)) * .5;
    vec3 hill = (top * .1 + vec3(.028, .05, .03) * (1. - night * .93)) * (.7 + wood * .6) + sunCol * vec3(.03, .035, .018) * up * wood; c = mix(c, mix(hill, low, clamp(.42 + haze * .6 - d.y * 1.4, .15, 1.)), m);
  }
  c = mix(c, low, haze * (1. - y * .5));
  if (d.y < -.004) c = low * mix(1., .34, smoothstep(0., -.22, d.y));
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** x, z, height above sea, half width in metres: Sabotin, Sveta Gora, Škabrijel, Trnovo plateau, Brda, Karst. */
const PEAKS = [[-1212, -3475, 609, 1500], [538, -4365, 682, 900], [2233, -2246, 646, 1300], [9500, -4200, 1250, 7000], [-7500, -4500, 420, 5000], [1500, 8500, 300, 7000]];

export class Sky {
  readonly dome: THREE.Mesh;
  readonly haze = new THREE.Color();
  readonly sunColor = new THREE.Color();
  readonly lightDir = new THREE.Vector3(0, 1, 0);
  base = 0; sunPower = 0; ambient = 0; fogFar = 1;
  private u = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3(-0.35, 0.62, 0.7).normalize() }, clouds: { value: 0 }, night: env.night, time: env.time, haze: { value: 0 }, disc: { value: 1 }, peaks: { value: PEAKS.map(() => new THREE.Vector4(0, -1, 0, 0.2)) } };
  private soft = { value: new THREE.Color() }; // light from the sky is less blue than the sky looks
  private pmrem: THREE.PMREMGenerator;
  private room = new THREE.Scene();
  private target: THREE.WebGLRenderTarget | null = null;
  private last = ''; private lastAt = -1e9;

  constructor(gl: THREE.WebGLRenderer, private scene: THREE.Scene) {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u, fragmentShader: FRAG, vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }' });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m);
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    const copy = new THREE.Mesh(this.dome.geometry, m.clone()); (copy.material as THREE.ShaderMaterial).uniforms = { ...this.u, disc: { value: 0 }, top: this.soft };
    this.room.add(copy); this.pmrem = new THREE.PMREMGenerator(gl);
  }

  /** Puts the mountains where they stand as seen from here. */
  from(eye: THREE.Vector3) { PEAKS.forEach(([x, z, h, w], i) => { const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz); this.u.peaks.value[i].set(dx / d, dz / d, (h - this.base - eye.y) / d, Math.min(1.2, w / d)); }); }

  set(w: Weather, now: number) {
    const s = sunAt(w.hour), deg = Math.asin(s.y) * 57.3, clouds = Math.max(w.clouds, Math.min(1, w.rain * 1.6)), over = THREE.MathUtils.smoothstep(clouds, 0.35, 0.95), u = this.u;
    const { l } = at(deg, 1, u.top.value); at(deg, 2, u.low.value); at(deg, 3, this.sunColor);
    const grey = (c: THREE.Color, k: number) => { const v = (c.r + c.g + c.b) / 3 * k; c.lerp(a.setRGB(v * 0.96, v, v * 1.05), over * 0.92); };
    u.top.value.multiplyScalar(l); u.low.value.multiplyScalar(l);
    grey(u.top.value, 1.7 - w.rain * 0.8); grey(u.low.value, 0.72 - w.rain * 0.22);
    { const t = u.top.value, v = t.r * 0.3 + t.g * 0.55 + t.b * 0.15; this.soft.value.copy(t).lerp(a.setRGB(v * 1.08, v, v * 0.96), 0.5); }
    env.night.value = THREE.MathUtils.smoothstep(-deg, -3, 7);
    if (over > 0.5 && deg < 12) env.night.value = Math.max(env.night.value, THREE.MathUtils.smoothstep(12 - deg, 0, 12) * over * 0.8);
    env.wet.value = Math.min(1, w.rain * 1.8);
    env.day.value.copy(u.low.value).lerp(u.top.value, 0.4);
    u.sunDir.value.copy(s); u.sunCol.value.copy(this.sunColor).multiplyScalar(THREE.MathUtils.smoothstep(deg, -9, 3) * l); u.clouds.value = clouds; u.haze.value = Math.max(w.fog, w.rain * 0.5);
    const up = THREE.MathUtils.smoothstep(deg, -0.5, 9);
    if (deg > -1.5) { this.lightDir.copy(s); this.lightDir.y = Math.max(this.lightDir.y, 0.06); this.sunPower = up * 4.6 * (1 - over * 0.94) * (1 - w.fog * 0.6); }
    else { this.lightDir.copy(u.moonDir.value); this.sunColor.set('#a9bfec'); this.sunPower = THREE.MathUtils.smoothstep(-deg, 1.5, 8) * 0.22 * (1 - over * 0.9); }
    this.lightDir.normalize();
    this.ambient = 1 + over * 0.15;
    this.haze.copy(u.low.value);
    this.fogFar = Math.min(1, Math.exp(-w.fog * 3.4) * (1 - w.rain * 0.5));
    const key = `${(w.hour * 12) | 0}|${(clouds * 20) | 0}|${(w.rain * 20) | 0}|${(w.fog * 20) | 0}`;
    if (key !== this.last && now - this.lastAt > 250) { // refresh reflections only when the sky really changed
      this.last = key; this.lastAt = now;
      const t = this.pmrem.fromScene(this.room, 0, 0.1, 10); this.target?.dispose(); this.target = t; this.scene.environment = t.texture;
    }
  }
}

/** Streaks in a box that travels with the camera. */
export class Rain {
  readonly mesh: THREE.LineSegments;
  private u = { time: env.time, eye: { value: new THREE.Vector3() }, amount: { value: 0 }, tint: { value: new THREE.Color() } };
  constructor(n: number) {
    const p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const q = [Math.random(), Math.random(), Math.random()]; p.set([...q, ...q], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('tail', new THREE.BufferAttribute(e, 1));
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: 'attribute float tail; uniform float time, amount; uniform vec3 eye; varying float vA; void main(){ vec3 size = vec3(26., 16., 26.); vec3 p = position * size; p.y -= time * (15. + position.x * 5.); p.x += time * 1.4; p = mod(p - eye, size) - size * .5 + eye; p += vec3(-.05, .62, 0.) * tail; vA = (1. - tail * .7) * step(fract(position.x * 91.7 + position.y * 37.3), amount) * smoothstep(13., 7., length(p.xz - eye.xz)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: 'uniform vec3 tint; varying float vA; void main(){ if (vA < .01) discard; gl_FragColor = vec4(tint, vA * .34); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  update(eye: THREE.Vector3, rain: number, light: THREE.Color) { this.mesh.visible = rain > 0.02; this.u.eye.value.copy(eye); this.u.amount.value = 0.12 + rain * 0.88; this.u.tint.value.copy(light).multiplyScalar(1.3).addScalar(0.07); }
}
