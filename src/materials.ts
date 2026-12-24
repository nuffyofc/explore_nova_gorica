import * as THREE from 'three';
import { facadeTextures } from './facades';
import type { City } from './data';
import { env } from './sky';

const NAMES = ['asphalt', 'paving', 'grass', 'gravel', 'plaster', 'roof', 'concrete'];
const blank = (v: number[]) => { const t = new THREE.DataArrayTexture(new Uint8Array(NAMES.flatMap(() => v)), 1, 1, NAMES.length); t.needsUpdate = true; return t; };
const surf = { uL: { value: null as THREE.Texture | null }, uLo: { value: new THREE.Vector4(0, 0, 1, 1) }, uC: { value: blank([128, 128, 128, 255]) }, uN: { value: blank([128, 128, 230, 255]) } };

/** Street light of the whole city in one picture: brightness and ground height every 4 m. Every surface reads it at night. */
export function bakeLamps(c: City, ground: (x: number, z: number) => number) {
  const W = (c.nx * c.chunk) / 4, H = (c.nz * c.chunk) / 4, d = new Float32Array(W * H * 2), out = new Uint16Array(W * H * 2);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) d[(j * W + i) * 2 + 1] = ground(c.x0 + i * 4 + 2, c.z0 + j * 4 + 2);
  const l = c.props.lamps;
  for (let k = 0; k < l.length; k += 4) {
    const a = (l[k + 2] * Math.PI) / 180, foot = l[k + 3], reach = foot ? 0 : 2, R = foot ? 11 : 19, x = (l[k] / 10 + Math.sin(a) * reach - c.x0) / 4 - 0.5, z = (l[k + 1] / 10 - Math.cos(a) * reach - c.z0) / 4 - 0.5, n = Math.ceil(R / 4);
    for (let j = Math.max(0, Math.floor(z) - n); j <= Math.min(H - 1, z + n + 1); j++) for (let i = Math.max(0, Math.floor(x) - n); i <= Math.min(W - 1, x + n + 1); i++) {
      const q = 1 - (Math.hypot(i - x, j - z) * 4) / R; if (q > 0) d[(j * W + i) * 2] += q * q * (foot ? 0.8 : 1.25);
    }
  }
  for (let i = 0; i < d.length; i++) out[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(out, W, H, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  surf.uL.value = t; surf.uLo.value.set(c.x0, c.z0, c.nx * c.chunk, c.nz * c.chunk);
}

/** Baked surfaces arrive after the first picture, so nobody waits for them. */
export async function loadSurfaces(big: boolean, anisotropy: number) {
  const S = big ? 1024 : 512, dir = `${import.meta.env.BASE_URL}tex/${big ? 'hi' : 'lo'}/`;
  const load = async (kind: 'c' | 'n') => {
    const data = new Uint8Array(S * S * 4 * NAMES.length), cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const ims = await Promise.all(NAMES.map((n) => { const im = new Image(); im.src = `${dir}${n}_${kind}.webp`; return im.decode().then(() => im); }));
    ims.forEach((im, i) => { g.drawImage(im, 0, 0, S, S); data.set(g.getImageData(0, 0, S, S).data, i * S * S * 4); });
    const t = new THREE.DataArrayTexture(data, S, S, NAMES.length);
    if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
    return t;
  };
  const [c, n] = await Promise.all([load('c'), load('n')]);
  surf.uC.value = c; surf.uN.value = n;
}

const COMMON = /* glsl */ `
#include <common>
precision highp sampler2DArray;
uniform sampler2D uL; uniform vec4 uLo; uniform sampler2DArray uC, uN; uniform float uNight, uWet, uTime; uniform vec3 uDay; varying vec3 vG;
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
vec3 lamp(vec3 p){ vec2 l = texture2D(uL, (p.xz - uLo.xy) / uLo.zw).rg; return vec3(1., .67, .36) * l.r * uNight * smoothstep(9., 2., p.y - l.g) * 1.15; }
vec3 gNor = vec3(0., 0., 1.); float gRough = .9; vec3 gGlow = vec3(0.);
`;
const uniforms = (s: { uniforms: Record<string, THREE.IUniform> }) => Object.assign(s.uniforms, surf, { uNight: env.night, uWet: env.wet, uTime: env.time, uDay: env.day });
const VERT = (v: string) => v.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vG = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
#else
vG = (modelMatrix * vec4(position, 1.)).xyz;
#endif`);
const LIT = '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * lamp(vG);';

/** Ground: the photo gives the colour of the land, the painted mask says what it is made of, and the surfaces give it grain. */
export function groundMaterial(photo: THREE.Texture | null, mask: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: photo, roughness: 1 });
  const own = { uMask: { value: mask } };
  m.userData.mask = own.uMask;
  m.onBeforeCompile = (s) => {
    uniforms(s); Object.assign(s.uniforms, own);
    s.vertexShader = VERT(s.vertexShader).replace('varying vec3 vG;', 'varying vec3 vG;\nvarying vec2 vM;').replace('#include <begin_vertex>', 'vM = uv;\n#include <begin_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${COMMON}
uniform sampler2D uMask; varying vec2 vM; vec2 vDx, vDy;
vec3 mask(float far){ // smooth (bicubic) enlargement near the eye, so kerbs and lines do not look stepped
  if (far > 45.) return texture2D(uMask, vM).rgb;
  vec2 S = vec2(textureSize(uMask, 0)), st = vM * S - .5, f = fract(st); st -= f; vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3;
  vec2 p = (st - .5 + w1 / a) / S, q = (st + 1.5 + w3 / b) / S;
  return a.y * (a.x * textureLod(uMask, p, 0.).rgb + b.x * textureLod(uMask, vec2(q.x, p.y), 0.).rgb) + b.y * (a.x * textureLod(uMask, vec2(p.x, q.y), 0.).rgb + b.x * textureLod(uMask, q, 0.).rgb);
}
void put(float w, float l, vec2 p, float size, vec3 tint, inout vec3 col, inout vec3 nor, inout float ro){
  if (w < .01) return; vec3 q = vec3(p / size, l); vec2 dx = vDx / size, dy = vDy / size;
  vec3 n = textureGrad(uN, q, dx, dy).rgb; col += w * textureGrad(uC, q, dx, dy).rgb * tint; nor.xy += w * (n.xy * 2. - 1.); ro += w * n.z;
}`)
      .replace('#include <map_fragment>', /* glsl */ `
vDx = dFdx(vG.xz); vDy = dFdy(vG.xz);
vec3 photo = texture2D(map, vMapUv).rgb * vec3(1., 1., .72), // the aerial photo is hazy blue
   mk = smoothstep(.34, .66, mask(length(vG - cameraPosition)));
vec2 P = vG.xz; float far = length(vG - cameraPosition), wide = ns(P * .11) * .6 + ns(P * .6) * .4;
float r = mk.r, g = mk.g, b = mk.b, grav = r * g, asph = r * (1. - g), pave = g * (1. - r), water = b * (1. - r) * (1. - g), land = (1. - r) * (1. - g) * (1. - b);
float lum = dot(photo, vec3(.3, .55, .15)), dark = smoothstep(.11, .04, lum); // dark, hardly coloured land is forest floor in shade
float green = max(smoothstep(-.01, .11, (photo.g - max(photo.r, photo.b)) / (lum + .01) + (ns(P * 2.3) - .5) * .08), dark * .8);
photo = mix(photo, vec3(.075, .105, .03), dark * .75);
vec3 col = vec3(0.), nor = vec3(0., 0., 1.); float ro = 0.;
put(asph, 0., P, 3., vec3(.94), col, nor, ro);
float slab = pave * (1. - b) * max(smoothstep(135., 120., length(P - vec2(-95., -95.))), smoothstep(62., 55., length(P - vec2(-1072., 98.))));
put(pave * (1. - b) * (1. - slab), 1., P, 2.4, vec3(.96), col, nor, ro);
if (slab > .01) { // the renewed squares: long granite slabs, some darker, in rows
  vec2 q = mat2(.968, -.25, .25, .968) * P; float row = floor(q.y / .6); q.x += hs(vec2(row, 3.)) * 1.2; vec2 id = vec2(floor(q.x / 1.2), row); float k = hs(id * 1.7 + 5.);
  vec2 e = vec2(fract(q.x / 1.2) * 1.2, fract(q.y / .6) * .6); float gap = min(min(e.x, 1.2 - e.x), min(e.y, .6 - e.y)), joint = smoothstep(.006 + fwidth(q.x) * .5, .014 + fwidth(q.x), gap);
  vec3 g0 = mix(k > .93 ? vec3(.25, .255, .26) : k > .8 ? vec3(.36, .355, .34) : k > .75 ? vec3(.41, .37, .33) : vec3(.47, .46, .44) * (.94 + k * .14), vec3(.44, .43, .41), smoothstep(12., 70., far) * .75);
  col += slab * g0 * mix(.55, 1., mix(1., joint, smoothstep(40., 14., far))) * (.88 + .24 * ns(P * 34.)); ro += slab * (.62 + k * .15);
}
put(pave * b, 6., P, 2., vec3(.86), col, nor, ro);
put(grav, 3., P, 1.7, vec3(1.), col, nor, ro);
vec3 lc = vec3(0.); float lr = 0.;
put(land * green, 2., P, 2.2, photo * vec3(.86, .95, .6) / vec3(.15, .2, .06), lc, nor, lr);
float soil = smoothstep(.3, .5, (photo.r - photo.b) / (lum + .01)); vec3 bare = mix(photo, lum * vec3(1.04, 1., .93), .8);
put(land * (1. - green) * soil, 3., P, 2.6, mix(photo, bare, .4) / vec3(.27, .235, .165), lc, nor, lr);
put(land * (1. - green) * (1. - soil), 6., P, 2.6, bare / vec3(.6, .59, .56), lc, nor, lr);
photo = mix(bare, photo * vec3(.86, .95, .6), max(green, soil * .6));
col += mix(lc, photo * land, smoothstep(60., 260., far)); ro += lr;
float worn = smoothstep(.25, .6, ns(P * 5.) * .5 + ns(P * 19.) * .5);
col = mix(col, vec3(.74, .73, .69), asph * b * mix(.55, .9, worn)); col = mix(col, vec3(.42, .4, .38), grav * b);
col *= mix(.8, 1.16, wide);
// rain: darker ground, a film of water, and puddles in the low spots
float film = uWet * (asph + pave * .9 + grav * .4 + land * .25), puddle = uWet * (asph + pave * .75) * smoothstep(.56, .66, ns(P * .33) * .62 + ns(P * 1.4) * .28 + uWet * .1);
col *= 1. - film * .42; ro = mix(ro, ro * .42, film); nor.xy *= 1. - film * .4;
col = mix(col, col * .55, puddle); ro = mix(ro, .03, puddle); nor.xy *= 1. - puddle;
float ring = sin(length(fract(P * 1.3) - .5) * 60. - uTime * 11.) * exp(-length(fract(P * 1.3) - .5) * 9.) * step(.5, hs(floor(P * 1.3) + floor(uTime * 1.7)));
nor.x += puddle * ring * .12 * smoothstep(25., 6., far);
vec2 w1 = P * .5 + uTime * vec2(.16, .1), w2 = P * 1.3 - uTime * vec2(.1, .22);
col = mix(col, vec3(.022, .085, .078), water); ro = mix(ro, .07, water);
nor.xy = mix(nor.xy, vec2(ns(w1) - ns(w1 + .7) + (ns(w2) - ns(w2 + .5)) * .5, ns(w1 + 9.) - ns(w1 + 9.6)) * .22 * smoothstep(500., 40., far), water);
gNor = nor; gRough = clamp(ro, .03, 1.); diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gNor.x, 0., -gNor.y, 0.)).xyz * smoothstep(90., 15., length(vG - cameraPosition)) * .8 + (viewMatrix * vec4(gNor.x, 0., -gNor.y, 0.)).xyz * .1);')
      .replace('#include <emissivemap_fragment>', LIT);
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

/** Walls, roofs, bridges. `rooms` draws a room behind every window by tracing the view into a box (interior mapping). */
export function wallMaterial(anisotropy: number, rooms: boolean) {
  const f = facadeTextures(anisotropy), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  m.onBeforeCompile = (s) => {
    uniforms(s); Object.assign(s.uniforms, { uF: { value: f.colour }, uFN: { value: f.normal } });
    s.vertexShader = VERT(s.vertexShader).replace('varying vec3 vG;', 'varying vec3 vG; attribute vec3 wall; varying vec3 vWall; varying vec3 vNw;').replace('#include <begin_vertex>', 'vWall = wall; vNw = normal;\n#include <begin_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${COMMON}
uniform sampler2DArray uF, uFN; varying vec3 vWall, vNw; vec3 gT, gB; float gMetal = 0.;`)
      .replace('#include <color_fragment>', /* glsl */ `
float L = floor(vWall.z + .5); vec3 N0 = normalize(vNw), V = normalize(vG - cameraPosition); float far = length(vG - cameraPosition);
vec3 p1 = dFdx(vG), p2 = dFdy(vG); vec2 u1 = dFdx(vWall.xy), u2 = dFdy(vWall.xy); float det = u1.x * u2.y - u1.y * u2.x;
vec3 T = abs(det) > 1e-12 ? (p1 * u2.y - p2 * u1.y) / det : vec3(1., 0., 0.), B = abs(det) > 1e-12 ? (p2 * u1.x - p1 * u2.x) / det : vec3(0., 1., 0.);
bool flat_ = abs(N0.y) > .75 && L < 4.5;
gT = normalize(T + 1e-6); gB = normalize(B + 1e-6);
vec4 fc = texture(uF, vec3(vWall.xy, L)), fn = texture(uFN, vec3(vWall.xy, L));
float glass = 1. - fc.a, tile = step(6.5, L) * step(L, 7.5);
vec2 dq = flat_ ? vG.xz * .5 : tile > .5 ? vWall.xy : vec2(dot(vG, normalize(vec3(-N0.z, 0., N0.x) + 1e-5)), vG.y) * .5;
float layer = tile > .5 ? 5. : flat_ ? 6. : 4.;
vec3 dc = texture(uC, vec3(dq, layer)).rgb, dn = texture(uN, vec3(dq, layer)).rgb;
vec3 col = vColor.rgb * fc.rgb * dc * (tile > .5 ? 1.75 : flat_ ? 1.4 : 1.18);
float grime = ns(vec2(dot(vG.xz, vec2(1.7)), vG.y * .35)) * .6 + ns(vG.xz * .5 + vG.y) * .4; col *= mix(.82, 1.06, grime);
gNor = vec3((fn.xy * 2. - 1.) * 1.1 + (dn.xy * 2. - 1.) * (tile > .5 ? 1. : .55) * (1. - glass), 1.) ; gRough = mix(dn.z, .06 + fn.z * .1, glass);
float open = max(N0.y, 0.); gRough = mix(gRough, gRough * .4, uWet * open); col *= 1. - uWet * (.12 + open * .28);
if (glass > .02) {
  vec2 cell = floor(vWall.xy); float id = hs(cell + floor(vNw.xz * 7.) * 13. + floor(vColor.rg * 91.));
  bool shop = (L > 5.5 && L < 6.5) || (L > 9.5 && L < 10.5); float on = step(1. - (shop ? .8 : .46), id) * uNight;
  vec3 warm = mix(vec3(1., .62, .3), vec3(.95, .9, .78), step(.72, hs(cell + 4.1)));
  vec3 room = vec3(.3, .27, .24);
  ${rooms ? /* glsl */ `
  if (far < 130.) {
    vec3 o = vec3(fract(vWall.xy), 0.), d = vec3(dot(V, gT) / max(length(T), .3), dot(V, gB) / max(length(B), .3), max(-dot(V, N0), .02) / 4.);
    d.xy = mix(vec2(-1.), vec2(1.), step(0., d.xy)) * max(abs(d.xy), 1e-3);
    vec3 t3 = vec3((step(0., d.xy) - o.xy) / d.xy, 1. / d.z);
    float t = min(t3.x, min(t3.y, t3.z)); vec3 h = o + d * t; vec3 paint = mix(vec3(.62, .55, .46), vec3(.5, .56, .58), hs(cell + 9.));
    room = t == t3.y ? (d.y > 0. ? vec3(.75) : vec3(.3, .2, .12)) : t == t3.x ? paint * .8 : paint;
    if (t == t3.z) room = mix(room, vec3(.16, .13, .1), step(abs(h.x - .3 - hs(cell) * .4), .16) * step(h.y, .5 + hs(cell + 2.) * .3));
    if (shop) room = mix(room, vec3(.3 + hs(floor(h.xy * vec2(9., 7.))), .3 + hs(floor(h.xy * vec2(9., 7.)) + 5.), .4), step(.5, h.z) * .5);
    room *= mix(1.1, .45, h.z);
  }` : ''}
  float cur = shop ? 0. : step(abs(fract(vWall.x) - .5) , .5) * step(.55, hs(cell + 7.)) * smoothstep(.02, .0, abs(abs(fract(vWall.x) - .5) - .19) - .055);
  room = mix(room, vec3(.8, .77, .7), cur * .8);
  gGlow = glass * room * (warm * on * (shop ? 1.5 : 1.15) + uDay * .16);
  float coat = step(12.5, L) * step(L, 13.5) + step(15.5, L); // coated office glass mirrors the sky
  gMetal = glass * coat * .62; gGlow *= 1. - coat * .5; col = mix(col, mix(vec3(.012), vec3(.42, .52, .6), coat), glass);
}
col = mix(vec3(dot(col, vec3(.3, .55, .15))), col, .74);
diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough, .04, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gT * gNor.x + gB * gNor.y, 0.)).xyz * faceDirection * smoothstep(160., 30., far));')
      .replace('#include <emissivemap_fragment>', `${LIT}
totalEmissiveRadiance += gGlow;`);
  };
  m.customProgramCacheKey = () => `wall${rooms}`;
  return m;
}

/** Plain painted things: street objects, cars, the taxi. Parts coloured above 1 are lamps. */
export function propMaterial(roughness: number, metalness = 0) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    uniforms(s); s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', COMMON)
      .replace('#include <emissivemap_fragment>', 'float bulb = step(1.5, vColor.r); diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.));\n#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * lamp(vG) * (1. - bulb) + bulb * uNight * vec3(1., .72, .4) * 7.;');
  };
  m.customProgramCacheKey = () => 'prop';
  return m;
}

/** Leaves and crowns. Sways a little, and keeps the round shading on both sides of a card. */
export function leafMaterial(map: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map, alphaTest: map ? 0.36 : 0, side: map ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    uniforms(s);
    s.vertexShader = VERT(s.vertexShader).replace('#include <common>', '#include <common>\nuniform float uTime, uWet;')
      .replace('#include <project_vertex>', 'float sw = position.y * position.y * (.004 + uWet * .012); transformed.x += sin(uTime * 1.3 + vG.x * .3 + position.y * 4.) * sw; transformed.z += cos(uTime * 1.1 + vG.z * .3 + position.x * 5.) * sw;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb *= ${map ? '1.' : '.62 + .75 * ns(vG.xz * 2.1 + vG.y * 1.7) * ns(vG.xy * 3.3 + vG.z)'};`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', LIT);
  };
  m.customProgramCacheKey = () => `leaf${!!map}`;
  return m;
}
export const grey = (v: string) => { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d')!; g.fillStyle = v; g.fillRect(0, 0, 1, 1); return new THREE.CanvasTexture(c); };
