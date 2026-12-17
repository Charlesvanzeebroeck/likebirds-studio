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

/** Same rule as build-tokens: a registered ink font (family.ink) becomes the display face. */
function withInkDisplay(t: Tok): Tok {
  // LikeBirds Ink is decorative: it is the hero face (big titles only). display stays the plain
  // serif for secondary titles. Tools pick hero automatically from type.heroFrom (see kit/render-kit).
  const fam = t?.type?.family;
  if (!fam) return t;
  const display = fam['display-base'] ?? fam.display;
  return { ...t, type: { ...t.type, family: { ...fam, display, hero: fam.ink ?? display } } };
}

/** Tokens resolved for the active direction, as generated at build time. */
export const initialTokens = (): Tok => active;

/** Fresh tokens from disk (after `lb:tokens-updated`): shared merged with the active direction. */
export async function fetchTokens(): Promise<Tok> {
  const t = await (await fetch('/api/tokens', { cache: 'no-store' })).json();
  const id = t.meta.activeDirection;
  const { label, status, note, contrastPairs, ...overrides } = t.directions[id] ?? {};
  return withInkDisplay(merge(t.shared, overrides));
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

export type TypeStyle = { family: string; size: number; leading: number; tracking: number; weight: string; hero?: string; heroFrom?: number };

/** Sizes at or above this share of the sheet width are big titles and set in the hero face (LikeBirds Ink). */
export const heroFrom = (tok: Tok) => Number(tok.type?.heroFrom ?? 0.09) || 0.09;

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
    hero: face === 'display' ? tok.type?.family?.hero : undefined,
    heroFrom: heroFrom(tok),
    size,
    leading: parseFloat(r.leading ?? '1.2') || 1.2,
    tracking: len(r.tracking ?? '0', { em: size }),
    weight: String(r.weight ?? '400'),
  };
}

export function setType(ctx: CanvasRenderingContext2D, s: TypeStyle) {
  const family = s.hero && s.size >= (s.heroFrom ?? 0.09) * ctx.canvas.width ? s.hero : s.family;
  ctx.font = `${s.weight} ${s.size}px ${family}`;
  // Canvas letter-spacing switches off contextual alternates, and LikeBirds Ink needs calt to rotate
  // its four cuts of each letter. So the ink face is set with no tracking; other faces keep theirs.
  (ctx as any).letterSpacing = /ink/i.test(family) ? '0px' : `${s.tracking}px`;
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

export type Img = { name: string; el: HTMLImageElement | null; url: string | null; isSvg: boolean; credit?: string };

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
  return { name, el: await loadImage(url), url, isSvg: a.mime === 'image/svg+xml' || a.file.endsWith('.svg'), credit: a.credit };
}

export const natural = (im: HTMLImageElement) => ({ w: im.naturalWidth || im.width || 1000, h: im.naturalHeight || im.height || 1000 });

/** Rect of an image fitted into a box. */
export function fitRect(iw: number, ih: number, x: number, y: number, w: number, h: number, mode: 'contain' | 'cover') {
  const s = mode === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const dw = iw * s, dh = ih * s;
  return { x: x + (w - dw) / 2, y: y + (h - dh) / 2, w: dw, h: dh };
}

/**
 * Missing asset, drawn as an engraving plate: paper-alt ground, fine ink hatching, a plate mark,
 * crop marks. Quiet and unlabelled (Charles: no bracketed placeholders in designs); the tools'
 * panels say which asset is missing.
 */
export function placeholderBox(ctx: CanvasRenderingContext2D, tok: Tok, x: number, y: number, w: number, h: number, name: string, unit = 1) {
  const ink = tok.color?.ink ?? '#1a1a1a';
  const muted = tok.color?.['ink-muted'] ?? '#5c5c5c';
  const u = Math.max(0.5, unit);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = tok.color?.['paper-alt'] ?? '#e8e8e8';
  ctx.fillRect(x, y, w, h);
  // Hatching: 45° lines, denser toward the lower left like a worn tint plate.
  const gap = 7 * u;
  ctx.lineWidth = Math.max(0.5, 0.9 * u);
  for (let k = -h; k < w; k += gap) {
    const t = (k + h) / (w + h);
    ctx.globalAlpha = 0.05 + 0.13 * (1 - t);
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.moveTo(x + k, y + h);
    ctx.lineTo(x + k + h, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Plate mark.
  const inset = Math.min(w, h) * 0.06;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = Math.max(0.5, 1.2 * u);
  ctx.strokeRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset);
  ctx.globalAlpha = 1;
  // Crop marks.
  const cm = 18 * u, co = inset * 0.45;
  ctx.strokeStyle = muted;
  ctx.lineWidth = Math.max(0.5, 1 * u);
  for (const [cx, cy, sx, sy] of [[x + co, y + co, 1, 1], [x + w - co, y + co, -1, 1], [x + co, y + h - co, 1, -1], [x + w - co, y + h - co, -1, -1]] as const) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * cm); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * cm, cy);
    ctx.stroke();
  }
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

// ---------- intaglio ink-bite (stepped, darkest strokes first, diagonal press, paper noise) ----------

type BiteSource = { w: number; h: number; order: Float32Array; ink: Float32Array };
const biteSources = new Map<string, BiteSource>();
const biteFrames = new Map<string, HTMLCanvasElement>();

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * The engraving at ink-bite step `step` of `steps` (0 = blank paper, steps = fully inked).
 * Each ink pixel gets an order value: its luma (darkest first) plus a diagonal press term (top-left
 * to bottom-right, like a roller) and a little paper noise, so fine hatching blooms after the heavy strokes.
 */
export function inkBite(im: HTMLImageElement, w: number, h: number, threshold: number, inkColor: string, step: number, steps: number): HTMLCanvasElement {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (!imgIds.has(im)) imgIds.set(im, ++inkId);
  const id = imgIds.get(im)!;
  const skey = `${id}|${w}x${h}|${threshold.toFixed(3)}`;
  let src = biteSources.get(skey);
  if (!src) {
    const base = inkSource(im, w, h);
    const order = new Float32Array(w * h), ink = new Float32Array(w * h);
    const soft = 0.05;
    for (let y = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, p++) {
        const a = Math.min(1, Math.max(0, (threshold - base.luma[p]) / soft)) * base.alpha[p];
        ink[p] = a;
        const diag = (x / w + y / h) / 2;
        const noise = hash(x >> 1, y >> 1);
        order[p] = (base.luma[p] / Math.max(0.05, threshold)) * 0.62 + diag * 0.26 + noise * 0.12;
      }
    }
    src = { w, h, order, ink };
    if (biteSources.size > 8) biteSources.delete(biteSources.keys().next().value!);
    biteSources.set(skey, src);
  }
  const k = Math.max(0, Math.min(steps, step));
  const fkey = `${skey}|${inkColor}|${k}/${steps}`;
  const hit = biteFrames.get(fkey);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d')!;
  const out = cx.createImageData(w, h);
  const [r, g, b] = parseHex(inkColor);
  const cut = k / steps; // order values below the cut are pressed
  const band = 0.06;
  for (let p = 0, i = 0; p < src.ink.length; p++, i += 4) {
    if (src.ink[p] <= 0) continue;
    const pressed = k >= steps ? 1 : Math.min(1, Math.max(0, (cut - src.order[p]) / band + 0.5));
    if (pressed <= 0) continue;
    out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = src.ink[p] * pressed * 255;
  }
  cx.putImageData(out, 0, 0);
  if (biteFrames.size > 48) biteFrames.delete(biteFrames.keys().next().value!);
  biteFrames.set(fkey, c);
  return c;
}

/**
 * Window-mullion daylight (Lamp mode, teaser): a slanted shaft of warm light broken into panes by
 * the Eskimofabriek's industrial window bars. `p` 0..1 drifts it across the surface.
 */
export function windowLight(ctx: CanvasRenderingContext2D, tok: Tok, x: number, y: number, w: number, h: number, p: number, opts: { cols?: number; rows?: number; strength?: number } = {}) {
  const sun = tok.color?.sun;
  if (!sun) return;
  const cols = opts.cols ?? 3, rows = opts.rows ?? 4;
  const [r, g, b] = parseHex(sun);
  const aMatch = sun.match(/[\d.]+\)\s*$/);
  const baseA = aMatch ? parseFloat(aMatch[0]) : 0.5;
  const strength = opts.strength ?? 1;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const winW = w * 0.95, winH = h * 1.25;
  const cx = x - winW * 0.9 + p * (w + winW * 1.3);
  ctx.translate(cx, y - h * 0.1);
  ctx.transform(1, 0, -0.42, 1, 0, 0); // slant, like late afternoon light
  ctx.filter = `blur(${Math.round(w * 0.012)}px)`;
  const bar = winW * 0.035;
  const pw = (winW - bar * (cols - 1)) / cols, ph = (winH - bar * (rows - 1)) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const px = i * (pw + bar), py = j * (ph + bar);
      const gr = ctx.createLinearGradient(px, py, px + pw, py + ph);
      gr.addColorStop(0, `rgba(${r},${g},${b},${baseA * 0.55 * strength})`);
      gr.addColorStop(1, `rgba(${r},${g},${b},${baseA * strength})`);
      ctx.fillStyle = gr;
      ctx.fillRect(px, py, pw, ph);
    }
  }
  ctx.restore();
}
