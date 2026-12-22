import * as THREE from 'three';
import type { SurfaceKind } from './batch.ts';
import type { MaterialName } from './kit.ts';
import { HALVES, LAYERS, METAL, paintTextures, type TextureSet } from './textures.ts';

/**
 * One shader draws every kit material. The material is a layer in a texture
 * array, picked per vertex, so a whole stretch of mountain is a single draw.
 */
const AVERAGE: Record<MaterialName, string> = {
  sandstone: '#cc955f', granite: '#98938c', slate: '#5f6c76', moss: '#6b7d3a', soil: '#5d4433', brick: '#a5583f', plaster: '#ddccb0', wood: '#b88a56', darkwood: '#604430',
  bark: '#69543f', paint: '#e0ddd6', iron: '#585d62', rust: '#8a4e2e', brass: '#caa050', glass: '#d2e9e4', ice: '#86bdd8', snow: '#e8eff6', cloth: '#cfbd9b', leaf: '#96b05c', ceramic: '#3a8a90', gold: '#eab94f',
};

const array = (data: Uint8Array, size: number, layers: number) => {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = size > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = size > 1;
  t.needsUpdate = true;
  return t;
};

const flat = () => {
  const c = new Uint8Array(LAYERS.length * 4), n = new Uint8Array(LAYERS.length * 4);
  LAYERS.forEach((m, i) => { const v = parseInt(AVERAGE[m].slice(1), 16); c.set([v >> 16, (v >> 8) & 255, v & 255, 210], i * 4); n.set([128, 128, 128, 255], i * 4); });
  return [array(c, 1, LAYERS.length), array(n, 1, LAYERS.length)] as const;
};

/**
 * Keeps hues true and rolls off only the brightest light. The stock curves either
 * wash out the warm colours or crush the dark ones.
 */
function installTone() {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/, /* glsl */`vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max( color.r, max( color.g, color.b ) );
  float grey = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color *= mix( 0.9, 1.0, smoothstep( 0.0, 0.16, grey ) );
  if ( peak < 0.62 ) return color;
  float d = 0.38, squeezed = 1.0 - d * d / ( peak + d - 0.62 );
  color *= squeezed / peak;
  return mix( color, vec3( squeezed ), 1.0 - 1.0 / ( 0.22 * ( peak - squeezed ) + 1.0 ) );
}`);
}

/** Shared by the mountain, water, sky and backdrop. The stage writes these each frame. */
export function createUniforms() {
  installTone();
  const [color, normal] = flat();
  return {
    uColorMap: { value: color as THREE.Texture }, uNormalMap: { value: normal as THREE.Texture },
    uTime: { value: 0 }, uWind: { value: 1 },
    uSkyTop: { value: new THREE.Color() }, uSkyMid: { value: new THREE.Color() }, uSkyLow: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
    uShade: { value: new THREE.Color() }, uHaze: { value: 0.16 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  };
}
export type Uniforms = ReturnType<typeof createUniforms>;

const SIZE = 512;

/** Fills the texture arrays off the main thread, half in each of two workers, and swaps them in when both are ready. */
export function loadTextures(u: Uniforms, anisotropy: number, done: () => void): () => void {
  const each = SIZE * SIZE * 4, color = new Uint8Array(each * LAYERS.length), normal = new Uint8Array(color.length), workers: Worker[] = [];
  let left = HALVES.length;
  const use = (t: TextureSet) => {
    t.layers.forEach((l, i) => { color.set(t.color.subarray(i * each, (i + 1) * each), l * each); normal.set(t.normal.subarray(i * each, (i + 1) * each), l * each); });
    if (--left) return;
    const old = [u.uColorMap.value, u.uNormalMap.value];
    u.uColorMap.value = array(color, SIZE, LAYERS.length);
    u.uNormalMap.value = array(normal, SIZE, LAYERS.length);
    u.uColorMap.value.anisotropy = u.uNormalMap.value.anisotropy = anisotropy;
    for (const o of old) o.dispose();
    done();
  };
  for (const half of HALVES) {
    try {
      const w = new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module' });
      workers.push(w);
      w.onmessage = (e: MessageEvent<TextureSet>) => { w.terminate(); use(e.data); };
      w.onerror = () => { w.terminate(); use(paintTextures(SIZE, half)); };
      w.postMessage({ size: SIZE, layers: half });
    } catch { setTimeout(() => use(paintTextures(SIZE, half))); }
  }
  return () => workers.forEach((w) => w.terminate());
}

/** Sky colour along a direction. The dome, reflections and water all use it so they agree. */
export const SKY_GLSL = /* glsl */`
uniform vec3 uSkyTop, uSkyMid, uSkyLow, uGround, uShade, uSunDir, uSunCol;
uniform float uTime, uHaze, uWind;
vec3 skyColor(float h) {
  vec3 c = mix(uSkyLow, uSkyMid, smoothstep(-0.02, 0.2, h));
  return mix(c, uSkyTop, smoothstep(0.14, 0.62, h));
}
vec3 skyMirror(vec3 d, float rough) {
  float blur = 0.08 + rough * 0.5;
  vec3 c = mix(uGround, skyColor(max(d.y, 0.0)), smoothstep(-blur, blur, d.y));
  float s = max(dot(d, uSunDir), 0.0);
  return c + uSunCol * (pow(s, mix(180.0, 6.0, rough)) * mix(1.2, 0.12, rough));
}
`;

/** Same light as the stock code, but lamps out of reach and shadows on faces turned from the sun are skipped, which costs nothing visible. */
const lights = () => THREE.ShaderChunk.lights_fragment_begin
  .replace('RE_Direct( directLight', 'if ( directLight.visible ) RE_Direct( directLight')
  .replace(/\( directLight\.visible && receiveShadow \) \? getShadow\( directional/, '( receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directional');

const METALS = LAYERS.map((m) => METAL[m].toFixed(2)).join(', ');
const ICE = LAYERS.indexOf('ice').toFixed(1), SNOW = LAYERS.indexOf('snow').toFixed(1), PLASTER = LAYERS.indexOf('plaster').toFixed(1), LEAF = LAYERS.indexOf('leaf').toFixed(1);

/** `detail` off drops relief and the extra texture reads, for slow machines. */
export function createSurface(kind: SurfaceKind, u: Uniforms, detail: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ side: kind === 'solid' ? THREE.FrontSide : THREE.DoubleSide, transparent: kind === 'glass', depthWrite: kind !== 'glass', fog: false });
  m.name = `surface:${kind}`;
  // Panes are sorted back to front when they are merged, so three need not draw every batch twice.
  m.forceSinglePass = true;
  m.shadowSide = kind === 'solid' ? THREE.FrontSide : THREE.DoubleSide;
  m.customProgramCacheKey = () => `surface-${kind}-${detail}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
attribute vec4 aTint;
attribute vec4 aSurf;
uniform float uTime, uWind;
varying vec2 vSt;
varying vec4 vTint;
varying vec3 vWorld;
varying vec3 vUp;
varying float vCover;
flat varying vec3 vSurf;
const float METALS[${LAYERS.length}] = float[${LAYERS.length}](${METALS});`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
vSt = uv;
vTint = vec4(aTint.rgb * aTint.rgb * 2.0, aTint.a);
vSurf = vec3(aSurf.x, METALS[int(aSurf.x + 0.5)], aSurf.z);
vCover = aSurf.y / 255.0;
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vUp = normalize(mat3(modelMatrix) * objectNormal);
${kind === 'soft' ? `
float bend = aSurf.w / 255.0;
if (bend > 0.0) {
  float gust = sin(uTime * 1.7 + vWorld.x * 0.9 + vWorld.y * 0.6) + 0.45 * sin(uTime * 4.3 + vWorld.x * 3.1 + vWorld.z * 2.0);
  transformed.x += gust * bend * bend * 0.16 * uWind;
  transformed.y -= abs(gust) * bend * bend * 0.03 * uWind;
}` : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uColorMap, uNormalMap;
varying vec2 vSt;
varying vec4 vTint;
varying vec3 vWorld;
varying vec3 vUp;
varying float vCover;
flat varying vec3 vSurf;
${SKY_GLSL}
vec3 toLinear(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
vec3 relief(vec3 N, vec2 n, vec2 st) {
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 a = dFdx(st), b = dFdy(st);
  vec3 u = cross(q1, N), v = cross(N, q0), T = u * a.x + v * b.x, B = u * a.y + v * b.y;
  float k = max(dot(T, T), dot(B, B));
  return normalize((T * n.x + B * n.y) * (k == 0.0 ? 0.0 : inversesqrt(k)) + N * sqrt(max(0.05, 1.0 - dot(n, n))));
}`)
      .replace('#include <map_fragment>', /* glsl */`
// Reading blurrier copies of the texture stands in for depth of field.
float soft = clamp((-vWorld.z - 2.6) * 1.5, 0.0, 3.6);
vec4 tex = texture(uColorMap, vec3(vSt, vSurf.x), soft);
vec3 albedo = toLinear(tex.rgb) * vTint.rgb;
float rough = tex.a, metal = vSurf.y;
${detail ? `vec4 bump = texture(uNormalMap, vec3(vSt, vSurf.x), soft);
vec2 slope = bump.xy * 2.0 - 1.0;
float mottle = texture(uNormalMap, vec3(vWorld.xy * 0.085 + vWorld.z * 0.05, ${PLASTER})).b;
albedo *= 0.74 + 0.52 * mottle;` : 'vec4 bump = vec4(0.5); vec2 slope = vec2(0.0); float mottle = tex.g;'}
vec3 side = abs(vUp);
vec2 cst = (side.y > 0.62 ? vWorld.xz : side.x > side.z ? vWorld.zy : vWorld.xy) * 0.72, cdx = dFdx(cst), cdy = dFdy(cst);
if (vCover > 0.004) {
  float c = smoothstep(0.42, 0.56, vCover + (bump.b - 0.5) * 0.22 + (mottle - 0.5) * 0.42);
  if (c > 0.0) {
    vec4 top = textureGrad(uColorMap, vec3(cst, vSurf.z), cdx, cdy);
    albedo = mix(albedo, toLinear(top.rgb) * (0.7 + 0.6 * mottle), c);
    rough = mix(rough, top.a, c);
    metal *= 1.0 - c;
    ${detail ? 'slope = mix(slope, (textureGrad(uNormalMap, vec3(cst, vSurf.z), cdx, cdy).xy * 2.0 - 1.0) * 0.8, c);' : ''}
  }
}
diffuseColor.rgb = albedo;`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `${kind === 'soft' ? `// Leaves carry the normal of the whole bush, so both sides share it.\nif (vSurf.x == ${LEAF}) normal = normalize(vNormal);\n` : ''}${detail ? 'normal = relief(normal, slope, vSt);' : ''}`)
      .replace('#include <lights_fragment_begin>', lights())
      .replace('#include <lights_fragment_end>', /* glsl */`
irradiance *= vTint.a;
#include <lights_fragment_end>
{
  float open = mix(1.0, vTint.a, 0.45);
  reflectedLight.directDiffuse *= open;
  reflectedLight.directSpecular *= open;
  vec3 mirror = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
  float nv = saturate(dot(normal, geometryViewDir)), gloss = 1.0 - rough;
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 fres = f0 + (max(vec3(gloss * gloss), f0) - f0) * pow(1.0 - nv, 5.0);
  reflectedLight.indirectSpecular += skyMirror(mirror, rough) * fres * vTint.a * mix(0.55, 1.0, gloss);
  float ice = step(abs(vSurf.x - ${ICE}), 0.5), snow = step(abs(vSurf.x - ${SNOW}), 0.5);
  // Light that gets inside and comes back out.
  reflectedLight.indirectDiffuse += albedo * mix(uSkyMid, uSkyTop, 0.4) * (ice * (0.24 + 0.5 * pow(1.0 - nv, 2.0)) + snow * 0.1) * vTint.a;
  ${kind === 'soft' ? `vec3 L = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  reflectedLight.directDiffuse += albedo * uSunCol * (0.16 * max(0.0, 0.35 - dot(normal, L))) * vTint.a;` : ''}
}`)
      .replace('#include <opaque_fragment>', /* glsl */`
{
  float away = max(0.0, -vWorld.z - 1.7), f = 1.0 - exp(-away * uHaze * 1.9);
  outgoingLight = mix(outgoingLight, uShade * (0.8 + 0.4 * mottle), f);
}
${kind === 'glass' ? `float rim = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.0);
diffuseColor.a = clamp(0.2 + rim * 0.5 + rough * 0.35, 0.0, 0.9);` : ''}
#include <opaque_fragment>`);
  };
  return m;
}
