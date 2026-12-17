/**
 * The press run: the one motion language of the studio's canvas tools.
 *
 * Every sheet comes into being the way a print does. A roller travels down the sheet and the
 * ink bites where it passes: first speckles where the plate holds the most ink, then solid.
 * Two passes, like a two-plate print:
 *   pass 1, the key plate: all type, engravings and a monotone ink version of each photograph;
 *   pass 2, the colour plate: the photographs in colour, landing slightly off register and
 *   settling into place.
 * Before the ink, pass 0 lays the stock: coloured sheets slide onto the bed and settle, like
 * cards dealt onto the press.
 * There is one sweep per pass for the whole sheet (not one fade per element), so the sheet
 * reads as printed in a single run.
 *
 * Everything here is pure canvas 2D and deterministic in time, so the same frames export to video.
 */
import type { Tok } from './render-kit';

// ------------------------------------------------------------------ timing

/** Default run, in ms. Pass 2 starts before pass 1 ends, like a second unit on the same press. */
export const RUN = { pass0: [0, 700], pass1: [380, 1900], pass2: [1750, 1400], rest: 3200, video: 4600 } as const;

export type Press = { /** stock: coloured sheets land */ p0: number; p1: number; p2: number; /** element counter, varies the ink noise */ n: number };

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Press state at time `t` ms; null once the sheet is fully printed (draw at rest). */
export function pressAt(t: number, speed = 1): Press | null {
  const s = t * speed;
  if (s >= RUN.rest) return null;
  const p0 = clamp01((s - RUN.pass0[0]) / RUN.pass0[1]);
  const p1 = smooth(clamp01((s - RUN.pass1[0]) / RUN.pass1[1]));
  const p2 = smooth(clamp01((s - RUN.pass2[0]) / RUN.pass2[1]));
  return { p0, p1, p2, n: 0 };
}

// ------------------------------------------------------------------ noise

function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x: number, y: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}

/** Mask resolution: one mask pixel per `MS` canvas pixels; upscaling with smoothing gives soft ink edges. */
const MS = 2;

type Order = { w: number; h: number; order: Float32Array };
const orders = new Map<string, Order>();

/**
 * Per-pixel order in which ink arrives (0 first .. 1 last): the roller front (top to bottom,
 * slightly skewed) plus blotchy plate noise plus fine grain, so ink blooms from speckles.
 */
const FRONT = 0.6;

function orderField(W: number, H: number, seed: number): Order {
  const w = Math.max(2, Math.ceil(W / MS)), h = Math.max(2, Math.ceil(H / MS));
  const k = `${w}x${h}|${seed}`;
  const hit = orders.get(k);
  if (hit) return hit;
  const order = new Float32Array(w * h);
  const big = Math.max(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const front = y / h * 0.86 + (x / w) * 0.14;
      const blot = valueNoise((x / big) * 9, (y / big) * 9, seed) * 0.6 + valueNoise((x / big) * 23, (y / big) * 23, seed + 7) * 0.4;
      const grain = hash(x, y, seed + 13);
      order[i] = front * FRONT + blot * 0.26 + grain * 0.14;
    }
  }
  if (orders.size > 24) orders.delete(orders.keys().next().value!);
  const o = { w, h, order };
  orders.set(k, o);
  return o;
}

const masks = new Map<string, { c: HTMLCanvasElement; d: ImageData; key: string }>();

/**
 * Mask canvas (alpha = ink) for progress p of one pass. Nearly binary: ink is on the paper or
 * not, so a half-printed letter shows speckle and solid patches, never a translucent fade.
 * One mask per pass and frame, shared by every element on the sheet (one roller, one sweep).
 */
function mask(W: number, H: number, seed: number, p: number, span?: [number, number]): HTMLCanvasElement {
  const o = orderField(W, H, seed);
  const key = `${o.w}x${o.h}|${seed}|${p.toFixed(4)}|${span ?? ''}`;
  let m = masks.get(String(seed));
  if (m?.key === key) return m.c;
  if (!m || m.c.width !== o.w || m.c.height !== o.h) {
    const c = document.createElement('canvas');
    c.width = o.w; c.height = o.h;
    m = { c, d: c.getContext('2d')!.createImageData(o.w, o.h), key: '' };
    masks.set(String(seed), m);
  }
  const band = 0.035;
  // Over the whole sheet the cut runs 0..1; with a span it runs only over the orders that occur in
  // that strip, so an element prints fully within its own progress (the roller crossing it).
  const lo = span ? FRONT * (span[0] / H) : 0, hi = span ? FRONT * (span[1] / H) + (1 - FRONT) : 1;
  const cut = lo - band + p * (hi - lo + band * 2);
  const d = m.d.data;
  for (let i = 0, j = 3; i < o.order.length; i++, j += 4) {
    const a = (cut - o.order[i]) / band + 0.5;
    d[j] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255;
  }
  m.c.getContext('2d')!.putImageData(m.d, 0, 0);
  m.key = key;
  return m.c;
}

// ------------------------------------------------------------------ layers

const pool: HTMLCanvasElement[] = [];
let depth = 0;

/**
 * Draw `draw` into an off-sheet layer, then lay it onto `ctx` through the press mask for progress `p`.
 * The layer gets the caller's transform; the clip and alpha of `ctx` apply when it is laid down.
 * `offset` (px) shifts the laid layer: the off-register landing of the colour plate.
 * `span` (canvas px, top and bottom) makes p local to that strip, for elements with their own timing.
 */
export function pressed(ctx: CanvasRenderingContext2D, p: number, seed: number, draw: (c: CanvasRenderingContext2D) => void, offset: [number, number] = [0, 0], span?: [number, number]) {
  if (p <= 0) return;
  if (p >= 1 && !offset[0] && !offset[1]) { draw(ctx); return; }
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const layer = (pool[depth] ??= document.createElement('canvas'));
  if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
  const lc = layer.getContext('2d')!;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalCompositeOperation = 'source-over';
  lc.globalAlpha = 1;
  lc.clearRect(0, 0, W, H);
  lc.setTransform(ctx.getTransform());
  depth++;
  try { draw(lc); } finally { depth--; }
  if (p < 1) {
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'destination-in';
    lc.imageSmoothingEnabled = true;
    lc.drawImage(mask(W, H, seed, p, span), 0, 0, W, H);
    lc.globalCompositeOperation = 'source-over';
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, offset[0], offset[1]);
  ctx.restore();
}

/** Off-register offset of the colour plate for pass-2 progress p (px): lands askew, settles to 0. */
export function register(p: number, W: number): [number, number] {
  const k = Math.pow(1 - p, 3) * W * 0.006;
  return [k, -k * 0.6];
}

// ------------------------------------------------------------------ plates and paper

const keys = new Map<string, HTMLCanvasElement>();
let keyIds = new WeakMap<CanvasImageSource, number>(), keyId = 0;

function rgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '');
  const h = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as [number, number, number];
}

/**
 * The key plate of a photograph: a monotone in the ink colour on paper (dark areas in ink, highlights
 * open to the paper), at the drawn size. Cached per image, size and colours.
 */
export function keyPlate(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number, ink: string, paper: string): HTMLCanvasElement {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (!keyIds.has(img)) keyIds.set(img, ++keyId);
  const k = `${keyIds.get(img)}|${w}x${h}|${ink}|${paper}`;
  const hit = keys.get(k);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, w, h);
  const id = cx.getImageData(0, 0, w, h);
  const [ir, ig, ib] = rgb(ink), [pr, pg, pb] = rgb(paper);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    let l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    l = Math.min(1, Math.max(0, (l - 0.12) / 0.74)); // open the highlights, close the shadows
    l = l * l * (3 - 2 * l);
    d[i] = ir + (pr - ir) * l; d[i + 1] = ig + (pg - ig) * l; d[i + 2] = ib + (pb - ib) * l;
  }
  cx.putImageData(id, 0, 0);
  if (keys.size > 16) keys.delete(keys.keys().next().value!);
  keys.set(k, c);
  return c;
}

const grains = new Map<string, HTMLCanvasElement>();

/**
 * Paper tooth: fine fibre grain laid over the sheet with multiply, so ink and paper read as
 * physical. Very low strength; part of every sheet, at rest and in motion.
 */
export function paperGrain(ctx: CanvasRenderingContext2D, tok: Tok, W: number, H: number, strength = 0.05) {
  const tile = 256;
  const ink = tok.color?.ink ?? '#000';
  const k = `${ink}`;
  let g = grains.get(k);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = tile;
    const gx = g.getContext('2d')!;
    const id = gx.createImageData(tile, tile);
    const [r, gg, b] = rgb(ink);
    for (let y = 0, i = 0; y < tile; y++) {
      for (let x = 0; x < tile; x++, i += 4) {
        // short horizontal fibres plus point grain, tileable via wrapped coordinates
        const fibre = valueNoise((x % tile) / 3, (y % tile) * 1.6, 3) * valueNoise(x / 40, y / 9, 5);
        const v = Math.max(0, fibre * 0.9 + hash(x, y, 9) * 0.45 - 0.35);
        id.data[i] = r; id.data[i + 1] = gg; id.data[i + 2] = b; id.data[i + 3] = Math.min(255, v * 255);
      }
    }
    gx.putImageData(id, 0, 0);
    grains.set(k, g);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = strength;
  const scale = Math.max(1, W / 1400);
  const pat = ctx.createPattern(g, 'repeat')!;
  pat.setTransform(new DOMMatrix().scale(scale));
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ------------------------------------------------------------------ ink-only plates

const inks = new Map<string, HTMLCanvasElement>();
let inkIds = new WeakMap<CanvasImageSource, number>(), inkN = 0;

/**
 * An engraving (or any image) as ink of one colour: dark lines become `color`, paper becomes
 * transparent. Works for cut-outs and for scans on paper alike, so a Bewick plate can sit on a
 * cobalt field in paper-white, or print in cobalt on cream. Cached per image, size and colour.
 */
export function inkOnly(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number, color: string, gain = 1.25): HTMLCanvasElement {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (!inkIds.has(img)) inkIds.set(img, ++inkN);
  const k = `${inkIds.get(img)}|${w}x${h}|${color}|${gain}`;
  const hit = inks.get(k);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, w, h);
  const id = cx.getImageData(0, 0, w, h);
  const [r, g, b] = rgb(color);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const a = Math.min(1, Math.max(0, (0.92 - l) * gain / 0.8)) * (d[i + 3] / 255);
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a * 255;
  }
  cx.putImageData(id, 0, 0);
  if (inks.size > 24) inks.delete(inks.keys().next().value!);
  inks.set(k, c);
  return c;
}
