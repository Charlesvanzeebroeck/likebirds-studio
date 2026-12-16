/**
 * Canvas helpers shared by the studio's canvas tools (poster, teaser).
 * All brand values come from the resolved direction tokens (`Tok`), never from here.
 */
import { active } from '../../design-system/generated/tokens';
import { resolveAsset, type Manifest } from '../../lib/assets-core';

export type Tok = Record<string, any>;

// ---------- tokens ----------

function isObj(v: unknown): v is Record<string, any> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function merge(a: Record<string, any>, b: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
  return out;
}

/** Tokens resolved for the active direction, as generated at build time. */
export const initialTokens = (): Tok => active;

/** Fresh tokens from disk (after `lb:tokens-updated`): shared merged with the active direction. */
export async function fetchTokens(): Promise<Tok> {
  const t = await (await fetch('/api/tokens', { cache: 'no-store' })).json();
  const id = t.meta.activeDirection;
  const { label, status, note, contrastPairs, ...overrides } = t.directions[id] ?? {};
  return merge(t.shared, overrides);
}

export async function fetchManifest(): Promise<Manifest> {
  return (await fetch(`/assets/manifest.json?t=${Date.now()}`, { cache: 'no-store' })).json();
}

/** Parse a token length to px. `pt` uses the given dpi (72 = screen points, 300 = print). */
export function len(v: string | number | undefined, opts: { em?: number; dpi?: number } = {}): number {
  if (v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = parseFloat(v);
  if (Number.isNaN(n)) return 0;
  if (v.endsWith('em')) return n * (opts.em ?? 16);
  if (v.endsWith('pt')) return (n * (opts.dpi ?? 96)) / 72;
  if (v.endsWith('mm')) return (n / 25.4) * (opts.dpi ?? 96);
  return n;
}

export const ms = (v: string | number | undefined) => (typeof v === 'number' ? v : parseFloat(v ?? '0') || 0);

export type TypeStyle = { family: string; size: number; leading: number; tracking: number; weight: string };

/**
 * A type role from a token scale (`social` in px, `print` in pt at `dpi`).
 * `face` picks the family token (display for display/title, text otherwise).
 */
export function typeStyle(tok: Tok, scale: 'social' | 'print', role: string, opts: { dpi?: number; face?: 'display' | 'text' | 'mono' } = {}): TypeStyle {
  const r = tok.type?.[scale]?.[role] ?? {};
  const size = len(r.size, { dpi: opts.dpi ?? 300 });
  const face = opts.face ?? (role === 'display' || role === 'title' ? 'display' : 'text');
  return {
    family: tok.type?.family?.[face] || tok.type?.family?.text || 'serif',
    size,
    leading: parseFloat(r.leading ?? '1.2') || 1.2,
    tracking: len(r.tracking ?? '0', { em: size }),
    weight: String(r.weight ?? '400'),
  };
}

export function setType(ctx: CanvasRenderingContext2D, s: TypeStyle) {
  ctx.font = `${s.weight} ${s.size}px ${s.family}`;
  (ctx as any).letterSpacing = `${s.tracking}px`;
}

/** Wait until the token font families are usable on canvas. */
export async function fontsReady(tok: Tok) {
  const fam = tok.type?.family ?? {};
  await Promise.all(Object.values(fam).filter(Boolean).flatMap((f) => ['400', '500'].map((w) => document.fonts.load(`${w} 32px ${f}`).catch(() => []))));
  await document.fonts.ready;
}

// ---------- text ----------

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxWidth) { out.push(line); line = word; }
      else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Draw wrapped text with top-left at (x, y). Returns the height used. */
export function textBlock(ctx: CanvasRenderingContext2D, text: string, s: TypeStyle, x: number, y: number, maxWidth: number, color: string, opts: { maxLines?: number; align?: CanvasTextAlign } = {}): number {
  if (!text) return 0;
  setType(ctx, s);
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = opts.align ?? 'left';
  let lines = wrap(ctx, text, maxWidth);
  if (opts.maxLines && lines.length > opts.maxLines) { lines = lines.slice(0, opts.maxLines); lines[lines.length - 1] += '…'; }
  const lh = s.size * s.leading;
  const ax = opts.align === 'right' ? x + maxWidth : opts.align === 'center' ? x + maxWidth / 2 : x;
  lines.forEach((l, i) => ctx.fillText(l, ax, y + s.size * 0.8 + i * lh));
  return lines.length * lh;
}

export function measureBlock(ctx: CanvasRenderingContext2D, text: string, s: TypeStyle, maxWidth: number): number {
  if (!text) return 0;
  setType(ctx, s);
  return wrap(ctx, text, maxWidth).length * s.size * s.leading;
}

// ---------- images ----------

export type Img = { name: string; el: HTMLImageElement | null; url: string | null; isSvg: boolean };

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();

export function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((res) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = url;
    }));
  }
  return imgCache.get(url)!;
}

/** Load a library asset by name (null element when it's not in the library). */
export async function loadAsset(name: string, m: Manifest): Promise<Img> {
  const a = name ? resolveAsset(name, m) : undefined;
  if (!a) return { name, el: null, url: null, isSvg: false };
  const url = `/assets/${a.file}?v=${a.updatedAt}`;
  return { name, el: await loadImage(url), url, isSvg: a.mime === 'image/svg+xml' || a.file.endsWith('.svg') };
}

export const natural = (im: HTMLImageElement) => ({ w: im.naturalWidth || im.width || 1000, h: im.naturalHeight || im.height || 1000 });

/** Rect of an image fitted into a box. */
export function fitRect(iw: number, ih: number, x: number, y: number, w: number, h: number, mode: 'contain' | 'cover') {
  const s = mode === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const dw = iw * s, dh = ih * s;
  return { x: x + (w - dw) / 2, y: y + (h - dh) / 2, w: dw, h: dh };
}

/** Grey box for a missing asset, labelled "[placeholder] <name>" (same look as Asset.astro). */
export function placeholderBox(ctx: CanvasRenderingContext2D, tok: Tok, x: number, y: number, w: number, h: number, name: string, unit = 1) {
  ctx.save();
  ctx.fillStyle = tok.color?.['paper-alt'] ?? '#e8e8e8';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = tok.color?.rule ?? '#c8c8c8';
  ctx.lineWidth = 2 * unit;
  ctx.setLineDash([10 * unit, 8 * unit]);
  ctx.strokeRect(x + unit, y + unit, w - 2 * unit, h - 2 * unit);
  ctx.setLineDash([]);
  const size = Math.max(10, Math.min(28 * unit, w / 18));
  ctx.font = `500 ${size}px ${tok.type?.family?.mono || 'monospace'}`;
  (ctx as any).letterSpacing = '0px';
  ctx.fillStyle = tok.color?.['ink-muted'] ?? '#5c5c5c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, `[placeholder] ${name}`, w - 24 * unit);
  lines.forEach((l, i) => ctx.fillText(l, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * size * 1.3));
  ctx.restore();
}

/** Draw an image (cover/contain) into a box, or a placeholder box if it is missing. */
export function drawImageOr(ctx: CanvasRenderingContext2D, tok: Tok, img: Img | null, x: number, y: number, w: number, h: number, mode: 'contain' | 'cover', fallbackName: string, opts: { photo?: boolean; unit?: number } = {}) {
  if (!img?.el) { placeholderBox(ctx, tok, x, y, w, h, img?.name || fallbackName, opts.unit); return; }
  const { w: iw, h: ih } = natural(img.el);
  const r = fitRect(iw, ih, x, y, w, h, mode);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (opts.photo && tok.imageTreatment?.grayscalePhotos) ctx.filter = 'grayscale(1)';
  ctx.drawImage(img.el, r.x, r.y, r.w, r.h);
  ctx.restore();
}

// ---------- ink bite (Intaglio) ----------

type InkSource = { w: number; h: number; luma: Float32Array; alpha: Float32Array };
const inkSources = new WeakMap<HTMLImageElement, Map<string, InkSource>>();
const inkFrames = new Map<string, HTMLCanvasElement>();

function inkSource(im: HTMLImageElement, w: number, h: number): InkSource {
  const key = `${w}x${h}`;
  let per = inkSources.get(im);
  if (!per) { per = new Map(); inkSources.set(im, per); }
  const hit = per.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(im, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h).data;
  const luma = new Float32Array(w * h), alpha = new Float32Array(w * h);
  for (let i = 0, p = 0; p < luma.length; i += 4, p++) {
    luma[p] = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    alpha[p] = d[i + 3] / 255;
  }
  const src = { w, h, luma, alpha };
  per.set(key, src);
  return src;
}

function parseHex(c: string): [number, number, number] {
  const m = c.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  // Fall back to the browser's parser for rgb()/named colours.
  const cx = document.createElement('canvas').getContext('2d')!;
  cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

let inkId = 0;
const imgIds = new WeakMap<HTMLImageElement, number>();

/**
 * The engraving inked up to luma threshold `t` (0..1) in `inkColor`: pixels darker than t get ink.
 * Frames are cached (stepped animation uses a handful of thresholds).
 */
export function inkFrame(im: HTMLImageElement, w: number, h: number, t: number, inkColor: string): HTMLCanvasElement {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (!imgIds.has(im)) imgIds.set(im, ++inkId);
  const key = `${imgIds.get(im)}|${w}x${h}|${t.toFixed(4)}|${inkColor}`;
  const hit = inkFrames.get(key);
  if (hit) return hit;
  const src = inkSource(im, w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d')!;
  const out = cx.createImageData(w, h);
  const [r, g, b] = parseHex(inkColor);
  const soft = 0.04;
  for (let p = 0, i = 0; p < src.luma.length; p++, i += 4) {
    const a = Math.min(1, Math.max(0, (t - src.luma[p]) / soft)) * src.alpha[p];
    out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = a * 255;
  }
  cx.putImageData(out, 0, 0);
  if (inkFrames.size > 64) inkFrames.delete(inkFrames.keys().next().value!);
  inkFrames.set(key, c);
  return c;
}

// ---------- motion ----------

export function cubicBezier(css: string): (t: number) => number {
  if (!css || css === 'linear') return (t) => t;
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

/** Easing by token name (paper, ink, snap, drift) from the given tokens. */
export const ease = (tok: Tok, name: string) => cubicBezier(tok.motion?.easing?.[name] ?? 'linear');

/** Progress of a beat at time t (clamped 0..1). */
export const beat = (t: number, start: number, dur: number) => (dur <= 0 ? (t >= start ? 1 : 0) : Math.min(1, Math.max(0, (t - start) / dur)));

/** Quantise progress to a frame rate (0 = continuous). */
export function stepped(p: number, fps: number, durMs: number) {
  if (!fps) return p;
  const frames = Math.max(1, Math.round((durMs / 1000) * fps));
  return Math.min(1, Math.floor(p * frames + 1e-9) / frames);
}

export function presetOf(tok: Tok, id: string) {
  const p = tok.motion?.presets?.[id] ?? {};
  return { ...p, durationMs: ms(p.duration), ease: ease(tok, p.easing ?? 'linear'), fps: Number(p.fps ?? 0) };
}

/**
 * Daylight Drift: a soft light band crossing the surface. `p` 0..1 moves it from off-left to off-right.
 * Colour = token color.sun; it is drawn with the 'soft-light' feel by plain alpha (the sun token carries alpha).
 */
export function daylight(ctx: CanvasRenderingContext2D, tok: Tok, x: number, y: number, w: number, h: number, p: number) {
  const sun = tok.color?.sun;
  if (!sun) return;
  const band = Math.max(w, h) * 0.9;
  const cx = x - band + p * (w + 2 * band);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  // Slanted like window light: rotate the gradient a little.
  ctx.translate(cx, y + h / 2);
  ctx.rotate(-0.35);
  const g = ctx.createLinearGradient(-band / 2, 0, band / 2, 0);
  const [r, gg, b] = parseHex(sun);
  const clear = `rgba(${r},${gg},${b},0)`;
  g.addColorStop(0, clear);
  g.addColorStop(0.5, sun);
  g.addColorStop(1, clear);
  ctx.fillStyle = g;
  ctx.fillRect(-band / 2, -h * 2, band, h * 4);
  ctx.restore();
}
