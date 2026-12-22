import { METRES_PER_PIXEL } from '../shared/config.ts';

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
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('pointermove', (e) => this.move(e));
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
    document.addEventListener('pointerlockchange', () => this.onLockChange(this.locked));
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
      if (this.touch?.id !== e.pointerId) return;
      this.px += e.clientX - this.touch.x;
      this.py += e.clientY - this.touch.y;
      this.touch.x = e.clientX;
      this.touch.y = e.clientY;
      return;
    }
    this.px += e.movementX;
    this.py += e.movementY;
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
