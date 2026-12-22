import * as THREE from 'three';
import { SKY_GLSL, type Uniforms } from './surfaces.ts';
import { LAYERS } from './textures.ts';

export const WATER_Y = -0.42;

/** The pond behind the garden: slow ripples, sky on top, dark hills upside down near the far bank. */
export function createWater(u: Uniforms): THREE.Mesh {
  const g = new THREE.PlaneGeometry(190, 56, 1, 1);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uNormalMap;
varying vec3 vW;
${SKY_GLSL}
void main() {
  vec3 v = normalize(vW - cameraPosition);
  float dist = length(vW - cameraPosition), calm = clamp(14.0 / dist, 0.12, 1.0);
  vec2 p = vW.xz;
  vec2 a = texture(uNormalMap, vec3(p * vec2(0.11, 0.2) + vec2(uTime * 0.012, uTime * 0.02), ${LAYERS.indexOf('snow')}.0)).xy;
  vec2 b = texture(uNormalMap, vec3(p * vec2(0.31, 0.47) + vec2(-uTime * 0.021, uTime * 0.016), ${LAYERS.indexOf('snow')}.0)).xy;
  vec2 rip = (a + b - 1.0) * 1.5;
  rip += 0.05 * vec2(sin(p.x * 2.1 + p.y * 3.0 + uTime * 1.1), sin(p.y * 5.0 - p.x * 1.3 + uTime * 1.6));
  vec3 n = normalize(vec3(rip.x * calm, 1.0, rip.y * calm)), r = reflect(v, n);
  r.y = abs(r.y);
  float up = r.y / max(0.2, length(r.xz)), fres = 0.06 + 0.94 * pow(1.0 - max(dot(-v, n), 0.0), 4.0);
  // The bank and the hills stand in the reflection up to a few degrees.
  vec3 hills = mix(uShade * 0.62, uSkyLow, 0.25);
  vec3 sky = mix(hills, skyColor(0.12 + up * 1.7), smoothstep(0.075, 0.17, up + rip.x * 0.12));
  vec3 deep = mix(uShade, vec3(0.05, 0.17, 0.16), 0.6) * (0.35 + 0.65 * uSkyLow);
  vec3 c = mix(deep, sky, clamp(fres * 0.95 + 0.1, 0.0, 1.0));
  vec3 glint = normalize(vec3(-0.34, 0.16, -1.0));
  c += uSunCol * pow(max(dot(r, glint), 0.0), 220.0) * 0.55 + uSunCol * pow(max(dot(r, glint), 0.0), 18.0) * 0.05;
  c = mix(c, mix(uSkyLow, uSkyMid, 0.3), 1.0 - exp(-max(0.0, dist - 22.0) * 0.012));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  }));
  m.position.set(-10, WATER_Y, -30);
  m.renderOrder = 10;
  m.updateMatrixWorld();
  m.matrixAutoUpdate = false;
  return m;
}
