/**
 * Contact sheet for the climber. Not part of the game.
 *
 *   preview.html                      every pose in a grid
 *   preview.html?only=angle           cells whose name contains "angle"
 *   preview.html?only=falling&cam=face&w=900&h=700&cols=1
 *
 *   preview.html?stress               twelve climbers in one scene, with timings and a leak check
 *
 * Cameras: full, body, face, hands, steel, pot, side, back, game (the real framing).
 */
import * as THREE from 'three';
import { FEEL } from '../../shared/config.ts';
import type { Pose } from '../../shared/types.ts';
import { Climber, type ClimberOptions } from './climber.ts';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
type Cam = 'full' | 'body' | 'face' | 'hands' | 'steel' | 'pot' | 'side' | 'back' | 'game' | 'legs';

interface Cell { name: string; look?: Partial<ClimberOptions>; cam?: Cam; also?: { look: ClimberOptions; pose: Pose }; run(c: Climber): Pose }
const pose = (o: Partial<Pose> = {}): Pose => ({ x: 0, y: 0, a: 0, h: 0.6, r: 1.1, ...o });
const settle = (c: Climber, p: Pose, seconds = 1.2) => { for (let t = 0; t < seconds; t += 1 / 60) c.setPose(p, 1 / 60); return p; };

const cells: Cell[] = [];
for (let i = 0; i < 12; i++) {
  const deg = i * 30;
  cells.push({ name: `angle ${deg}`, look: { color: i % 8 }, run: (c) => settle(c, pose({ h: (deg * Math.PI) / 180, r: 1.25 })) });
}
for (const [n, h] of [['right', 0], ['up right', 0.8], ['up', 1.57], ['up left', 2.4], ['down', -1.57], ['down left', -2.3]] as const) {
  cells.push({ name: `short ${n}`, run: (c) => settle(c, pose({ h, r: n === 'down' ? 0.5 : 0.36 })) });
  cells.push({ name: `long ${n}`, run: (c) => settle(c, pose({ h, r: 1.85 })) });
}
cells.push(
  { name: 'tilted left', run: (c) => settle(c, pose({ a: 0.5, h: 1.2, r: 1.4 })) },
  { name: 'tilted right', run: (c) => settle(c, pose({ a: -0.45, h: 2.6, r: 1.2 })) },
  { name: 'strain', run(c) {
    settle(c, pose({ h: 1.1, r: 1.5 }));
    c.react({ type: 'hit', part: 'head', speed: 1, x: 0, y: 0, surface: 'stone', pieceId: '' });
    let p = pose();
    for (let i = 0; i < 50; i++) { const y = i * 0.016; p = pose({ y, h: Math.atan2(1.34 - y, 0.68), r: Math.hypot(1.34 - y, 0.68) }); c.setPose(p, 1 / 60); }
    return p;
  } },
  { name: 'falling', run(c) {
    settle(c, pose({ y: 12, h: 2.2, r: 1.0 }));
    let p = pose();
    for (let i = 0, y = 12, v = 0; i < 50; i++) { v -= 16 / 60; y += v / 60; p = pose({ x: i * 0.01, y, a: 0.12, h: 2.2 - i * 0.004, r: 1.0 }); c.setPose(p, 1 / 60); }
    return p;
  } },
  { name: 'landing', run(c) {
    let p = pose();
    for (let i = 0, y = 4, v = -8; i < 24; i++) { v -= 16 / 60; y += v / 60; p = pose({ y, h: 0.4 }); c.setPose(p, 1 / 60); }
    c.react({ type: 'hit', part: 'pot', speed: 13, x: 0, y: 0, surface: 'stone', pieceId: '' });
    for (let i = 0; i < 7; i++) c.setPose(p, 1 / 60);
    return p;
  } },
  { name: 'idle', run: (c) => settle(c, pose({ h: 0.5, r: 1.0 }), 14) },
  { name: 'friend', look: { color: 1, name: 'Marguerite', remote: true }, also: { look: { color: 0 }, pose: pose({ x: -0.45, h: 2.5, r: 1.3 }) }, run: (c) => settle(c, pose({ x: 0.25, h: 0.7, r: 1.2 })) },
  { name: 'wins 0', look: { wins: 0 }, cam: 'pot', run: (c) => settle(c, pose()) },
  { name: 'wins 5', look: { wins: 5 }, cam: 'pot', run: (c) => settle(c, pose()) },
  { name: 'wins 10', look: { wins: 10 }, cam: 'pot', run: (c) => settle(c, pose()) },
);
// The hammer thrown over his head and back under the pot, frame by frame.
for (const [name, from, to] of [['over', 0.9, 2.3], ['under', -0.8, -2.4]] as const) for (let f = 0; f < 6; f++) {
  cells.push({ name: `${name} ${f}`, run(c) {
    settle(c, pose({ h: from, r: 1.2 }));
    const n = 4 + f * 4;
    let p = pose();
    for (let i = 1; i <= n; i++) { p = pose({ h: from + (to - from) * Math.min(1, i / 16), r: 1.2 }); c.setPose(p, 1 / 60); }
    return p;
  } });
}
for (const t of [1.7, 6]) cells.push({ name: `left ending ${t}s`, look: { color: 4 }, run(c) {
  const p = pose({ h: 2.3, r: 1.1 });
  settle(c, p);
  void c.breakPot();
  return settle(c, p, t);
} });
for (const t of [0.9, 1.6, 2.2, 3, 3.8, 4.6, 5.4, 7]) {
  cells.push({ name: `ending ${t}s`, look: { wins: 1 }, run(c) {
    settle(c, pose({ h: 1.1, r: 1.3 }));
    void c.breakPot();
    return settle(c, pose({ h: 1.1, r: 1.3 }), t);
  } });
}

const only = q.get('only'), shown = only ? cells.filter((c) => only.split(',').some((o) => (o.startsWith('=') ? c.name === o.slice(1) : c.name.includes(o)))) : cells;
const cols = num('cols', Math.min(6, shown.length)), w = num('w', 300), h = num('h', 300), rows = Math.ceil(shown.length / cols);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!, renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(num('dpr', 1));
renderer.setSize(cols * w, rows * h);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setScissorTest(true);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = num('exposure', 1.05);

const night = q.has('night');
shown.forEach((cell, i) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(night ? '#1d2748' : '#e7b48f');
  scene.add(new THREE.HemisphereLight(night ? '#6f86c9' : '#ffe6cc', night ? '#1a1c33' : '#6b5560', night ? 1.1 : 1.3));
  const sun = new THREE.DirectionalLight(night ? '#a9c0ff' : '#fff0d8', night ? 1.1 : 3);
  sun.position.set(-4, 9, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.8, bottom: -2.4, near: 1, far: 30 });
  sun.shadow.normalBias = 0.015;
  scene.add(sun, sun.target);
  const me = new Climber({ color: 0, ...cell.look }), p = cell.run(me);
  scene.add(me.group);
  if (cell.also) { const o = new Climber(cell.also.look); settle(o, cell.also.pose); scene.add(o.group); }
  sun.position.add(new THREE.Vector3(p.x, p.y, 0));
  sun.target.position.set(p.x, p.y + 0.5, 0);
  if (!cell.name.startsWith('falling')) {
    const ground = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 2.4), new THREE.MeshStandardMaterial({ color: '#c98d5a', roughness: 0.9 }));
    ground.position.set(p.x, p.y - 0.92, 0);
    ground.receiveShadow = true;
    if (!cell.name.includes('down')) scene.add(ground);
  }
  const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 100), name = (q.get('cam') as Cam | null) ?? cell.cam ?? 'full';
  const sh = new THREE.Vector3(p.x - Math.sin(p.a) * FEEL.shoulderY, p.y + Math.cos(p.a) * FEEL.shoulderY, 0);
  const at = (x: number, y: number, z: number, dist: number, from: THREE.Vector3 = new THREE.Vector3(0, 0.08, 1)) => {
    cam.position.set(x, y, z).addScaledVector(from.normalize(), dist);
    cam.lookAt(x, y, z);
  };
  if (name === 'full') at(p.x + Math.cos(p.h) * 0.45, p.y + 0.4 + Math.sin(p.h) * 0.45, 0, 7.6 + Math.max(0, p.r - 1.25) * 2.4);
  if (name === 'body') at(p.x, p.y + 0.42, 0, 4.2);
  if (name === 'face') at(sh.x, sh.y + 0.3, 0.1, 1.55, new THREE.Vector3(num('from', 0), 0.05, 1));
  if (name === 'hands') at(sh.x + Math.cos(p.h) * 0.22, sh.y + Math.sin(p.h) * 0.22, 0.2, 2.1);
  if (name === 'steel') at(sh.x + Math.cos(p.h) * p.r, sh.y + Math.sin(p.h) * p.r, 0.1, 1.5, new THREE.Vector3(num('from', 0.3), 0.3, 1));
  if (name === 'pot') at(p.x, p.y + 0.05, 0, 2.6);
  if (name === 'legs') at(p.x, p.y + 0.35, 0, 4.4);
  if (name === 'side') at(p.x, p.y + 0.5, 0, 6.5, new THREE.Vector3(1, 0.08, 0.05));
  if (name === 'back') at(p.x, p.y + 0.5, 0, 5, new THREE.Vector3(0.4, 0.2, -1));
  if (name === 'game') { cam.position.set(p.x, p.y + 1.5, 15.6); cam.lookAt(p.x, p.y + 0.9, 0); }
  if (q.has('truth')) {
    // Collision shapes drawn over the picture at z = 0, to check the silhouettes against.
    const line = (pts: [number, number][]) => { const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((v) => new THREE.Vector3(v[0], v[1], 0))), new THREE.LineBasicMaterial({ color: '#ff00c8', depthTest: false })); l.renderOrder = 99; scene.add(l); };
    void import('../../shared/sim.ts').then(({ POT_OUTLINE, HEAD_CIRCLE }) => {
      const turn = (x: number, y: number): [number, number] => [p.x + x * Math.cos(p.a) - y * Math.sin(p.a), p.y + x * Math.sin(p.a) + y * Math.cos(p.a)];
      line(POT_OUTLINE.map((v) => turn(v[0], v[1])));
      line(Array.from({ length: 32 }, (_, k) => turn(HEAD_CIRCLE[0] + Math.cos(k * 0.19635) * HEAD_CIRCLE[2], HEAD_CIRCLE[1] + Math.sin(k * 0.19635) * HEAD_CIRCLE[2])));
      const A = FEEL.headAlong, B = FEEL.headAcross, b = 0.035, co = Math.cos(p.h), si = Math.sin(p.h);
      line(([[-A, -B + b], [-A + b, -B], [A - b, -B], [A, -B + b], [A, B - b], [A - b, B], [-A + b, B], [-A, B - b]] as const).map(([x, y]) => [sh.x + co * (p.r + x) - si * y, sh.y + si * (p.r + x) + co * y]));
      draw();
    });
  }
  const x = (i % cols) * w, y = Math.floor(i / cols) * h;
  const draw = () => { renderer.setViewport(x, (rows * h) - y - h, w, h); renderer.setScissor(x, (rows * h) - y - h, w, h); renderer.render(scene, cam); };
  draw();
  const label = document.createElement('span');
  label.textContent = cell.name;
  label.style.cssText = `left:${x}px;top:${y}px`;
  document.querySelector('#labels')!.append(label);
});
const info = renderer.info;
let stress: unknown;
if (q.has('stress')) {
  renderer.setScissorTest(false);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 16 / 9, 0.5, 100), sun = new THREE.DirectionalLight('#fff', 3);
  sun.position.set(-4, 9, 8);
  scene.add(sun, new THREE.HemisphereLight('#fff', '#555', 1.2));
  cam.position.set(0, 1.5, 15.6);
  const before = { ...info.memory }, t0 = performance.now();
  const all = Array.from({ length: 12 }, (_, i) => new Climber({ color: i, name: i ? `Friend ${i}` : undefined, remote: i > 0 }));
  const built = performance.now() - t0;
  for (const c of all) scene.add(c.group);
  const t1 = performance.now(), N = 300;
  for (let f = 0; f < N; f++) all.forEach((c, i) => c.setPose(pose({ x: (i - 6) * 0.9, h: f * 0.05 + i, r: 1.2 + 0.5 * Math.sin(f * 0.03 + i) }), 1 / 60));
  const perFrame = (performance.now() - t1) / N;
  renderer.render(scene, cam);
  const during = { ...info.memory }, calls = info.render.calls;
  for (const c of all) c.dispose();
  scene.clear();
  renderer.render(scene, cam);
  stress = { buildTwelveMs: +built.toFixed(1), poseTwelveMs: +perFrame.toFixed(2), calls, before, during, after: { ...info.memory } };
}
(window as unknown as { __ready: unknown }).__ready = { triangles: info.render.triangles, calls: info.render.calls, programs: info.programs?.length, stress };
