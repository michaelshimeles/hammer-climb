import { chromium } from 'playwright';
import { FEEL } from '../src/shared/config.ts';
import { POT_OUTLINE } from '../src/shared/sim.ts';
import type { Piece, Pose, Vec2 } from '../src/shared/types.ts';

export interface Frame extends Pose { cx: number; cy: number; label?: string }

/** Draws the solid outlines plus a series of poses as one SVG. */
export function filmSvg(pieces: Piece[], frames: Frame[], view: { x0: number; y0: number; x1: number; y1: number }, px = 110, route: Vec2[] = []): string {
  const W = (view.x1 - view.x0) * px, H = (view.y1 - view.y0) * px;
  const X = (x: number) => ((x - view.x0) * px).toFixed(1), Y = (y: number) => ((view.y1 - y) * px).toFixed(1);
  const poly = (pts: Vec2[], fill: string, stroke: string, o = 1) => `<polygon points="${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" opacity="${o}"/>`;
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="background:#f4f1ea;font:11px sans-serif">`];
  for (let y = Math.ceil(view.y0); y <= view.y1; y++) out.push(`<line x1="0" x2="${W}" y1="${Y(y)}" y2="${Y(y)}" stroke="#ddd"/><text x="2" y="${Y(y)}" fill="#999">${y}</text>`);
  for (let x = Math.ceil(view.x0); x <= view.x1; x++) out.push(`<line y1="0" y2="${H}" x1="${X(x)}" x2="${X(x)}" stroke="#e8e4da"/><text x="${X(x)}" y="${H - 3}" fill="#999">${x}</text>`);
  for (const p of pieces) {
    if (!p.pts.some((q) => q[0] > view.x0 - 5 && q[0] < view.x1 + 5 && q[1] > view.y0 - 5 && q[1] < view.y1 + 5)) continue;
    out.push(poly(p.pts, p.surface === 'ice' || p.surface === 'glass' ? '#b9d9e8' : p.surface === 'wood' ? '#c8a677' : '#b9b2a3', '#665'));
    const c = p.pts.reduce((a, q) => [a[0] + q[0] / p.pts.length, a[1] + q[1] / p.pts.length], [0, 0]);
    out.push(`<text x="${X(c[0]!)}" y="${Y(c[1]!)}" fill="#554" text-anchor="middle">${p.id}</text>`);
  }
  route.forEach((r, i) => out.push(`<circle cx="${X(r[0])}" cy="${Y(r[1])}" r="5" fill="none" stroke="#c0f"/><text x="${X(r[0])}" y="${Y(r[1])}" dx="7" fill="#c0f">${i}</text>`));
  frames.forEach((f, i) => {
    const t = frames.length > 1 ? i / (frames.length - 1) : 1;
    const col = `hsl(${(240 - 240 * t).toFixed(0)} 80% 45%)`;
    const c = Math.cos(f.a), s = Math.sin(f.a);
    const rot = (p: Vec2): Vec2 => [f.x + p[0] * c - p[1] * s, f.y + p[0] * s + p[1] * c];
    out.push(poly(POT_OUTLINE.map(rot), col, col, frames.length > 1 ? 0.18 : 0.6));
    const sh = rot([0, FEEL.shoulderY]);
    const hc = Math.cos(f.h), hs = Math.sin(f.h);
    const hx = sh[0] + hc * f.r, hy = sh[1] + hs * f.r;
    out.push(`<line x1="${X(sh[0])}" y1="${Y(sh[1])}" x2="${X(hx)}" y2="${Y(hy)}" stroke="${col}" stroke-width="2"/>`);
    const A = FEEL.headAlong, C = FEEL.headAcross;
    out.push(poly(([[-A, -C], [A, -C], [A, C], [-A, C]] as Vec2[]).map((p): Vec2 => [hx + p[0] * hc - p[1] * hs, hy + p[0] * hs + p[1] * hc]), col, '#000', 0.7));
    out.push(`<circle cx="${X(sh[0] + f.cx)}" cy="${Y(sh[1] + f.cy)}" r="3" fill="none" stroke="${col}"/>`);
    out.push(`<text x="${X(f.x)}" y="${Y(f.y)}" fill="#000" text-anchor="middle">${f.label ?? i}</text>`);
  });
  return out.join('\n') + '</svg>';
}

export async function savePng(svgs: string[], file: string) {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1800, height: 900 } });
  await page.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap;gap:8px">${svgs.join('')}</body>`);
  await page.screenshot({ path: file, fullPage: true });
  await b.close();
}
