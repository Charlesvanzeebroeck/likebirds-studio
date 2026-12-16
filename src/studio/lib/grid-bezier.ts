/**
 * Cubic-bezier curve editor for Tool 3: a canvas with two draggable handles.
 * x is clamped to 0..1 (CSS rule); y may overshoot (-0.5..1.5) for snap-style curves.
 */
export type Curve = [number, number, number, number];

export function parseBezier(css: string): Curve {
  if (css.trim() === 'linear') return [0, 0, 1, 1];
  const m = css.match(/cubic-bezier\(([^)]+)\)/);
  const named: Record<string, Curve> = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
  if (!m) return named[css.trim()] ?? [0, 0, 1, 1];
  const v = m[1].split(',').map((s) => Number(s.trim()));
  return v.length === 4 && v.every(Number.isFinite) ? (v as Curve) : [0, 0, 1, 1];
}

const r = (n: number) => Math.round(n * 100) / 100;
export const bezierCss = (c: Curve) => `cubic-bezier(${c.map(r).join(', ')})`;
export const sameCurve = (a: Curve, b: Curve) => a.every((v, i) => Math.abs(v - b[i]) < 0.005);

const Y_MIN = -0.5, Y_MAX = 1.5;

export class BezierEditor {
  private ctx: CanvasRenderingContext2D;
  private curve: Curve = [0, 0, 1, 1];
  private drag: 0 | 1 | null = null;
  private size = 0;
  private pad = 16;

  constructor(private canvas: HTMLCanvasElement, private onInput: (c: Curve) => void) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', () => (this.drag = null));
    canvas.addEventListener('pointercancel', () => (this.drag = null));
    new ResizeObserver(() => { this.resize(); this.draw(); }).observe(canvas);
  }

  set(c: Curve) { this.curve = [...c] as Curve; this.draw(); }
  get(): Curve { return [...this.curve] as Curve; }

  private resize() {
    const css = this.canvas.clientWidth || 260;
    const dpr = window.devicePixelRatio || 1;
    this.size = css;
    this.canvas.width = css * dpr;
    this.canvas.height = css * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Unit space -> canvas px. The unit square sits in the middle half of the height.
  private px(x: number, y: number): [number, number] {
    const w = this.size - this.pad * 2;
    return [this.pad + x * w, this.pad + ((Y_MAX - y) / (Y_MAX - Y_MIN)) * w];
  }
  private unit(px: number, py: number): [number, number] {
    const w = this.size - this.pad * 2;
    return [(px - this.pad) / w, Y_MAX - ((py - this.pad) / w) * (Y_MAX - Y_MIN)];
  }

  private local(e: PointerEvent): [number, number] {
    const b = this.canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }

  private down(e: PointerEvent) {
    const [mx, my] = this.local(e);
    const c = this.curve;
    const d = [0, 1].map((i) => { const [hx, hy] = this.px(c[i * 2], c[i * 2 + 1]); return Math.hypot(hx - mx, hy - my); });
    this.drag = d[0] <= d[1] ? 0 : 1;
    this.canvas.setPointerCapture(e.pointerId);
    this.move(e);
  }

  private move(e: PointerEvent) {
    if (this.drag === null) return;
    const [mx, my] = this.local(e);
    let [x, y] = this.unit(mx, my);
    x = Math.min(1, Math.max(0, x));
    y = Math.min(Y_MAX, Math.max(Y_MIN, y));
    this.curve[this.drag * 2] = r(x);
    this.curve[this.drag * 2 + 1] = r(y);
    this.draw();
    this.onInput(this.get());
  }

  draw() {
    const { ctx, size } = this;
    const [x1, y1, x2, y2] = this.curve;
    ctx.clearRect(0, 0, size, size);
    // Unit square and baseline guides.
    const [ax, ay] = this.px(0, 0), [bx, by] = this.px(1, 1);
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(ax, by, bx - ax, ay - by);
    ctx.strokeStyle = '#d0d0d0';
    ctx.lineWidth = 1;
    ctx.strokeRect(ax, by, bx - ax, ay - by);
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.setLineDash([]);
    // Handle arms.
    const p1 = this.px(x1, y1), p2 = this.px(x2, y2);
    ctx.strokeStyle = '#888';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(...p1); ctx.moveTo(bx, by); ctx.lineTo(...p2); ctx.stroke();
    // Curve.
    ctx.strokeStyle = '#1d1d1f';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], bx, by); ctx.stroke();
    // Handles.
    for (const [i, p] of [p1, p2].entries()) {
      ctx.fillStyle = this.drag === i ? '#1d1d1f' : '#fff';
      ctx.strokeStyle = '#1d1d1f';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
}
