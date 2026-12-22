import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from '../src/client/input.ts';
import { FEEL, METRES_PER_PIXEL } from '../src/shared/config.ts';

type Fake = EventTarget & { requestPointerLock: () => Promise<void>; setPointerCapture: () => void };
let canvas: Fake, page: EventTarget & { pointerLockElement: unknown; exitPointerLock: () => void }, input: Input, clock = 0;

beforeEach(() => {
  clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  page = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, exitPointerLock: () => hold(false) });
  canvas = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve(), setPointerCapture: () => {} });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', new EventTarget());
  input = new Input(canvas as unknown as HTMLCanvasElement);
  input.enabled = true;
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function hold(on: boolean) {
  page.pointerLockElement = on ? canvas : null;
  page.dispatchEvent(new Event('pointerlockchange'));
}
function send(type: string, fields: object) {
  const e = new Event(type, { cancelable: true });
  Object.defineProperty(e, 'timeStamp', { value: clock });
  canvas.dispatchEvent(Object.assign(e, { pointerType: 'mouse', pointerId: 1, clientX: 0, clientY: 0, movementX: 0, movementY: 0 }, fields));
}
/** Pixels of hammer movement waiting, taken all at once. */
const taken = () => input.take(1).map((v) => Math.round(v / METRES_PER_PIXEL) + 0);

describe('mouse', () => {
  it('adds up events and turns y upward, however many there are', () => {
    for (let i = 0; i < 40; i++) send('pointermove', { movementX: 1, movementY: 2 });
    expect(taken()).toEqual([40, -80]);
    expect(taken()).toEqual([0, 0]);
  });

  it('shares movement out over the ticks of a frame without losing any', () => {
    send('pointermove', { movementX: 120 });
    const parts = [4, 3, 2, 1].map((left) => input.take(1 / left)[0] / METRES_PER_PIXEL);
    for (const p of parts) expect(p).toBeCloseTo(30);
  });

  it('drops the jump some browsers send just after the mouse is taken, but not a flick later', () => {
    hold(true);
    clock += 20;
    send('pointermove', { movementX: -700, movementY: 350 });
    send('pointermove', { movementX: 12 });
    expect(taken()).toEqual([12, 0]);
    clock += 400;
    send('pointermove', { movementX: 300 });
    expect(taken()).toEqual([300, 0]);
  });

  it('ignores the gap when a free mouse leaves the window and returns elsewhere', () => {
    send('pointermove', { movementX: 10 });
    clock += 500;
    send('pointerenter', { movementX: 0 });
    send('pointermove', { movementX: 490, movementY: 100 });
    clock += 8;
    send('pointermove', { movementX: -5 });
    expect(taken()).toEqual([5, 0]);
  });

  it('never queues more than one trip across the cursor circle', () => {
    for (const speed of [0.2, 1, 4]) {
      input.sensitivity = speed;
      send('pointermove', { movementX: 1e8, movementY: -1e8 });
      const [x, y] = input.take(1);
      expect(Math.hypot(x, y)).toBeCloseTo(2 * FEEL.reachMax);
    }
  });

  it('works without movementX, and lets no broken number through', () => {
    const none = { movementX: undefined, movementY: undefined };
    send('pointermove', { ...none, clientX: 100, clientY: 50 });
    clock += 16;
    send('pointermove', { ...none, clientX: 90, clientY: 56 });
    expect(taken()).toEqual([-10, -6]);
    clock += 5000;
    send('pointermove', { ...none, clientX: 400, clientY: 56 });
    send('pointermove', { movementX: NaN, movementY: 3 });
    expect(taken()).toEqual([0, 0]);
  });

  it('does nothing while a menu is open', () => {
    input.enabled = false;
    send('pointermove', { movementX: 50 });
    expect(taken()).toEqual([0, 0]);
  });
});

describe('touch', () => {
  const finger = (type: string, pointerId: number, clientX: number) => send(type, { pointerType: 'touch', pointerId, clientX, movementX: undefined, movementY: undefined });
  it('follows a drag', () => {
    finger('pointerdown', 1, 100);
    finger('pointermove', 1, 130);
    expect(taken()).toEqual([30, 0]);
  });
  it('goes back to the first finger after a second one taps', () => {
    finger('pointerdown', 1, 100);
    finger('pointerdown', 2, 300);
    finger('pointermove', 1, 110);
    finger('pointerup', 2, 300);
    finger('pointermove', 1, 120);
    finger('pointermove', 1, 90);
    expect(taken()).toEqual([-30, 0]);
  });
});
