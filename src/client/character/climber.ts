import * as THREE from 'three';
import { FEEL } from '../../shared/config.ts';
import { POT_OUTLINE } from '../../shared/sim.ts';
import type { Pose, SimEvent } from '../../shared/types.ts';

export interface ClimberOptions {
  /** Index into GLAZES. */
  color: number;
  /** Friends get a name tag and a slightly faded look. */
  name?: string;
  remote?: boolean;
  /** Finished climbs so far; each one adds gold to the pot. */
  wins?: number;
}

/** Pot glaze colours, picked per player. */
export const GLAZES = ['#2f7f86', '#b4472f', '#d9a02b', '#4b5fa8', '#6f8f3a', '#8a4a86', '#e6e0d2', '#2e2f36'];

/** The person in the pot. Position it with `setPose`; it does its own animation. */
export class Climber {
  readonly group = new THREE.Group();
  private readonly pot = new THREE.Group();
  private readonly hammer = new THREE.Group();

  constructor(o: ClimberOptions) {
    const m = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
    const pts = POT_OUTLINE.filter((p) => p[0] > 0).map((p) => new THREE.Vector2(p[0], p[1]));
    this.pot.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, -0.42), ...pts], 24), m(GLAZES[o.color % GLAZES.length]!)));
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.25, 4, 12), m('#c9b49a')); torso.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), m('#e0a884')); head.position.y = 0.97;
    this.pot.add(torso, head);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.5, 8), m('#c98a3d')); handle.rotation.z = Math.PI / 2; handle.position.x = -0.75;
    this.hammer.add(handle, new THREE.Mesh(new THREE.BoxGeometry(FEEL.headAlong * 2, FEEL.headAcross * 2, 0.18), m('#7b8087')));
    this.group.add(this.pot, this.hammer);
  }

  setPose(p: Pose, _dt: number) {
    this.pot.position.set(p.x, p.y, 0);
    this.pot.rotation.z = p.a;
    const sx = p.x - Math.sin(p.a) * FEEL.shoulderY, sy = p.y + Math.cos(p.a) * FEEL.shoulderY;
    this.hammer.position.set(sx + Math.cos(p.h) * p.r, sy + Math.sin(p.h) * p.r, 0.3);
    this.hammer.rotation.z = p.h;
  }

  /** Grunts, squash, hammer sparks: anything the body does in response to a hit. */
  react(_e: SimEvent) {}

  /** Ending: the pot breaks and the climber stands up. Resolves when the animation is over. */
  async breakPot(): Promise<void> {}

  dispose() {
    this.group.removeFromParent();
  }
}
