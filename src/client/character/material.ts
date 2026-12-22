import * as THREE from 'three';

/** Per-climber values. Everything else about the material is shared through one compiled program. */
export interface LookUniforms {
  uGlaze: { value: THREE.Color };
  uHat: { value: THREE.Color };
  /** Share of shards that are solid gold, 0 to 1. */
  uGild: { value: number };
  /** Light inside the cracks during the ending. */
  uGlow: { value: number };
  /** How far a friend fades toward the haze. */
  uWash: { value: number };
}

const PARS = /* glsl */ `
varying vec4 vSurf;
varying vec2 vKnit;
varying vec3 vObj;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uGlaze;
uniform vec3 uHat;
uniform float uGild;
uniform float uGlow;
uniform float uWash;
float cHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cHash(i), cHash(i + vec2(1, 0)), f.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), f.x), f.y);
}
// Small painted studio for reflections: bright horizon, a soft window up and to the left, dark ground.
vec3 cStudio(vec3 r, float rough) {
  float soft = 0.08 + rough * 0.7;
  vec3 sky = mix(vec3(1.05, 0.95, 0.84), vec3(0.62, 0.78, 1.0), smoothstep(0.0, 0.9, r.y));
  vec3 c = mix(vec3(0.24, 0.19, 0.17), sky, smoothstep(-soft, soft, r.y));
  float w = smoothstep(0.80 - rough * 0.5, 0.93, dot(r, normalize(vec3(-0.5, 0.62, 0.6))));
  return c + w * 2.6 * (1.0 - rough * 0.8);
}
`;

const SURFACE = /* glsl */ `
#include <color_fragment>
float cRough = vSurf.x, cMetal = vSurf.y, cGloss = 1.0;
vec3 cGlow = vec3(0.0);
int cTint = int(vSurf.z + 0.5);
if (cTint == 0) cGlow = diffuseColor.rgb * vSurf.w;
if (cTint == 2) diffuseColor.rgb *= uHat;
if (cTint == 1 || cTint == 3) {
  float ang = atan(vObj.x, vObj.z);
  if (cTint == 3 || vSurf.w < uGild) {
    // Gold leaf, a little uneven, with a slightly different tone on every shard.
    float n = cNoise(vec2(ang * 16.0, vObj.y * 44.0)) * 0.6 + cNoise(vec2(ang * 5.0, vObj.y * 12.0)) * 0.4;
    diffuseColor.rgb = mix(vec3(0.78, 0.36, 0.045), vec3(1.0, 0.60, 0.13), n) * pow(diffuseColor.r, 3.0);
    if (cTint == 3) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.68, 0.24), 0.6);
    cRough = 0.2 + 0.1 * n;
    cMetal = 0.95;
    if (cTint == 3) cGlow = vec3(1.0, 0.62, 0.2) * uGlow;
  } else {
    // Second glaze poured from the rim, running down in lobes, over a darker pooled body.
    float n = cNoise(vec2(ang * 5.0, vObj.y * 9.0) + 7.0);
    float run = 0.115 + 0.075 * abs(sin(ang * 2.5 + 0.9)) + 0.05 * abs(sin(ang * 5.5 + 0.2)) + 0.02 * n;
    float edge = vObj.y - (0.38 - run);
    float aa = fwidth(edge) + 0.002;
    vec3 body = uGlaze * diffuseColor.rgb * mix(0.62, 1.08, smoothstep(-0.44, 0.12, vObj.y)) * (0.9 + 0.2 * n);
    vec3 milk = mix(uGlaze * 1.25, vec3(0.86, 0.78, 0.64), 0.55) * (0.92 + 0.16 * n);
    float bead = smoothstep(0.028, 0.0, abs(edge - 0.008));
    vec3 g = mix(body, milk, smoothstep(-aa, aa, edge));
    g *= 1.0 - 0.28 * bead * step(edge, 0.006);
    vec2 cell = vec2(ang * 13.0, vObj.y * 37.0), id = floor(cell);
    vec2 off = vec2(cHash(id + 1.3), cHash(id + 8.1)) * 0.7 - 0.35;
    float size = 0.05 + 0.13 * cHash(id + 5.9);
    float speck = smoothstep(size, size * 0.5, length(fract(cell) - 0.5 - off)) * step(0.55, cHash(id + 3.7));
    speck *= smoothstep(0.5, 0.2, fwidth(cell.y));
    g = mix(g, g * 0.35, speck * 0.7);
    // The glaze runs thin over the lip and shows the clay.
    g = mix(g, vec3(0.36, 0.17, 0.08), smoothstep(0.366, 0.384, vObj.y) * 0.75);
    diffuseColor.rgb = g;
    cGloss = 2.6;
  }
}
if (vKnit.x != 0.0) {
  // V stitches. They fade out before they get small enough to shimmer.
  float col = abs(fract(vKnit.x) - 0.5) * 2.0;
  float row = fract(vKnit.y + col * 0.55);
  float stitch = smoothstep(0.0, 0.3, row) * smoothstep(1.0, 0.7, row) * smoothstep(1.0, 0.75, col);
  float fade = smoothstep(0.55, 0.16, max(fwidth(vKnit.x), fwidth(vKnit.y)));
  diffuseColor.rgb *= mix(1.0, 0.62 + 0.5 * stitch, fade);
}
`;

const LIGHT = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
  vec3 cLevel = irradiance * RECIPROCAL_PI + directionalLights[0].color * 0.1;
#else
  vec3 cLevel = irradiance * RECIPROCAL_PI;
#endif
#if !( defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM ) )
  radiance += cStudio(transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix), material.roughness) * cLevel * cGloss;
#endif
#include <lights_fragment_end>
`;

const FINISH = /* glsl */ `
float cRim = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);
outgoingLight += cRim * 0.42 * cLevel * mix(diffuseColor.rgb, vec3(1.0), 0.3);
outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11))) * 0.75 + cLevel * 0.3, uWash);
#include <opaque_fragment>
`;

/** One material for skin, wool, wood, steel, glaze and gold. The vertices say which is which. */
export function climberMaterial(u: LookUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aSurf;\nattribute vec2 aKnit;\n${PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vKnit = aKnit; vObj = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}${FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += cGlow;')
      .replace('#include <lights_fragment_end>', LIGHT)
      .replace('#include <opaque_fragment>', FINISH);
  };
  m.customProgramCacheKey = () => 'climber';
  return m;
}
