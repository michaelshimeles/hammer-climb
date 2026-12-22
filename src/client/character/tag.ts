import * as THREE from 'three';

const TAN = Math.tan(THREE.MathUtils.degToRad(13));
/** Tag height as a share of the view height. */
const TALL = 0.042;
/** Metres in front of the camera that friends stand, near enough, to turn tag size into metres. */
const AWAY = 15.6;
const shown: NameTag[] = [];

/**
 * Name above a friend's head. It keeps the same size on screen at any distance
 * and is drawn at the exact pixel size it will be shown, so it stays sharp.
 */
export class NameTag {
  readonly sprite: THREE.Sprite;
  private readonly canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private readonly name: string;
  private readonly color: string;
  private drawn = 0;

  constructor(name: string, color: string) {
    this.name = name.length > 18 ? `${name.slice(0, 17)}…` : name;
    this.color = color;
    shown.push(this);
    this.texture = this.wrap();
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, sizeAttenuation: false, depthTest: false, depthWrite: false, fog: false, toneMapped: false, transparent: true }));
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 50;
    this.draw(44);
    const size = new THREE.Vector2();
    this.sprite.onBeforeRender = (r) => {
      const px = Math.round(r.getDrawingBufferSize(size).y * TALL);
      if (Math.abs(px - this.drawn) > 1) this.draw(px);
    };
  }

  /** Puts the tag over a head, or above the tags of friends who are already there. */
  place(x: number, y: number) {
    const s = this.sprite, tall = s.scale.y * AWAY * 1.12;
    for (const o of shown) {
      if (o === this) break;
      const p = o.sprite.position;
      if (o.sprite.parent?.visible && Math.abs(p.x - x) < ((s.scale.x + o.sprite.scale.x) / 2) * AWAY && Math.abs(p.y - y) < tall) y = p.y + tall;
    }
    s.position.set(x, y, 0.2);
  }

  private wrap() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    return t;
  }

  private draw(px: number) {
    this.drawn = px;
    const c = this.canvas, h = Math.max(16, px), g = c.getContext('2d')!, font = `600 ${Math.round(h * 0.56)}px "Alegreya Sans", "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
    g.font = font;
    const dot = h * 0.3, pad = h * 0.36, text = Math.ceil(g.measureText(this.name).width);
    c.width = Math.ceil(text + dot + pad * 2 + h * 0.2);
    c.height = h;
    g.font = font;
    g.fillStyle = 'rgba(28, 22, 26, 0.72)';
    g.beginPath();
    g.roundRect(0.5, 0.5, c.width - 1, h - 1, h * 0.5);
    g.fill();
    g.fillStyle = this.color;
    g.strokeStyle = 'rgba(255, 244, 224, 0.85)';
    g.lineWidth = Math.max(1, h * 0.045);
    g.beginPath();
    g.arc(pad + dot / 2, h / 2, dot / 2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff6e6';
    g.textBaseline = 'middle';
    g.fillText(this.name, pad + dot + h * 0.2, h * 0.53);
    // The canvas changed size, so the old GPU texture cannot be reused.
    this.texture.dispose();
    this.texture.needsUpdate = true;
    const tall = TALL * 2 * TAN;
    this.sprite.scale.set((tall * c.width) / h, tall, 1);
  }

  dispose() {
    shown.splice(shown.indexOf(this), 1);
    this.texture.dispose();
    this.sprite.material.dispose();
    this.sprite.removeFromParent();
  }
}
