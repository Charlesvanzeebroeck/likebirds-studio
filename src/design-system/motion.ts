/**
 * Motion presets from tokens.json for tools and site scripts.
 * `stepped(t, fps, duration)` quantises progress for the 8 fps bird / 12 fps ink layers.
 */
import { active } from './generated/tokens';

export type PresetId = 'perch-and-snap' | 'library-slip-pull' | 'making-room' | 'intaglio-ink-bite' | 'daylight-drift';

export const ms = (v: string | number) => (typeof v === 'number' ? v : parseFloat(v));
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function preset(id: PresetId) {
  const p = active.motion.presets[id];
  return { ...p, durationMs: ms(p.duration), easingCss: active.motion.easing[p.easing] as string };
}

/** Cubic-bezier easing as a JS function, parsed from a CSS value. */
export function bezier(css: string): (t: number) => number {
  if (css === 'linear') return (t) => t;
  const m = css.match(/cubic-bezier\(([^)]+)\)/);
  if (!m) return (t) => t;
  const [x1, y1, x2, y2] = m[1].split(',').map(Number);
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dsx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const d = dsx(t); if (Math.abs(d) < 1e-6) break; t -= (sx(t) - x) / d; }
    return sy(Math.min(1, Math.max(0, t)));
  };
}

export const easing = (name: string) => bezier(active.motion.easing[name] ?? name);

/** Quantise a 0..1 progress to a frame rate (0 = continuous). */
export function stepped(progress: number, fps: number, durationMs: number) {
  if (!fps) return progress;
  const frames = Math.max(1, Math.round((durationMs / 1000) * fps));
  return Math.min(1, Math.floor(progress * frames) / frames);
}
