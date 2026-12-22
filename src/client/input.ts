import { FEEL, METRES_PER_PIXEL } from '../shared/config.ts';

/** A jump bigger than this many pixels just after the mouse is taken comes from the browser, not the hand. */
const LOCK_JUMP = 100, LOCK_SETTLE = 150;

/**
 * Reads how far a mouse or pen moved, in pixels. Safari on iPad has no movementX, so there it is worked out from
 * the position, as long as the last event was recent.
 */
export function pointerTravel() {
  let x = 0, y = 0, at = -Infinity;
  return (e: PointerEvent): [number, number] => {
    const near = e.timeStamp - at < 200;
    const dx = e.movementX ?? (near ? e.clientX - x : 0), dy = e.movementY ?? (near ? e.clientY - y : 0);
    x = e.clientX;
    y = e.clientY;
    at = e.timeStamp;
    return [dx, dy];
  };
}

/**
 * Turns pointer movement into hammer movement. This is the only way anything
 * outside the physics can move the climber.
 */
export class Input {
  sensitivity = 1;
  /** While false, movement is ignored (menus). */
  enabled = false;
  onLockChange: (locked: boolean) => void = () => {};
  private px = 0;
  private py = 0;
  private touch: { id: number; x: number; y: number } | null = null;
  private readonly travel = pointerTravel();
  private lockedAt = -Infinity;
  private enteredAt = -Infinity;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerenter', (e) => { this.enteredAt = e.timeStamp; });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); }
      else if (this.enabled) this.lock();
    });
    const lift = (e: PointerEvent) => { if (this.touch?.id === e.pointerId) this.touch = null; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Two-finger trackpad scrolling must not scroll or zoom the page.
    window.addEventListener('wheel', (e) => { if (this.enabled) e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) this.lockedAt = performance.now();
      this.onLockChange(this.locked);
    });
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  /** Must be called from a click. Falls back to plain movement if the browser refuses. */
  lock() {
    if (this.locked || !this.canvas.requestPointerLock) return;
    try {
      void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
    } catch { /* unlocked play still works */ }
  }

  unlock() {
    if (this.locked) document.exitPointerLock();
  }

  private move(e: PointerEvent) {
    if (!this.enabled) return;
    if (e.pointerType === 'touch') {
      // When the finger in charge lifts, another one that is still down takes over from where it is.
      this.touch ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (this.touch.id !== e.pointerId) return;
      this.add(e.clientX - this.touch.x, e.clientY - this.touch.y);
      this.touch.x = e.clientX;
      this.touch.y = e.clientY;
      return;
    }
    const [dx, dy] = this.travel(e);
    // A mouse that left the window and came back elsewhere did not cross the space between.
    if (e.timeStamp === this.enteredAt && !this.locked) return;
    if (Math.hypot(dx, dy) > LOCK_JUMP && performance.now() - this.lockedAt < LOCK_SETTLE) return;
    this.add(dx, dy);
  }

  private add(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    this.px += dx;
    this.py += dy;
    // This much already takes the cursor right across its circle. More would only hold it against the edge.
    const far = (Math.hypot(this.px, this.py) * METRES_PER_PIXEL * this.sensitivity) / (2 * FEEL.reachMax);
    if (far > 1) { this.px /= far; this.py /= far; }
  }

  /** Takes a share of the waiting movement, in world metres with y up. */
  take(share: number): [number, number] {
    const x = this.px * share, y = this.py * share;
    this.px -= x;
    this.py -= y;
    const k = METRES_PER_PIXEL * this.sensitivity;
    return [x * k, -y * k];
  }

  clear() {
    this.px = this.py = 0;
  }
}
