/**
 * Drawing kit for the brand-asset tools (Instagram, Print, Floorplan, Slides).
 *
 * House rules, from Charles's reviews: one big image and one big title carry each piece.
 * No spec-sheet tables, no label rows, no bracketed placeholders, few rules, generous space.
 * Colours, faces and easings come from the Linen tokens; nothing brand-specific is hardcoded here.
 *
 * Units: every template draws in design units. Social and slides use px of a 1080 (or 1920)
 * wide frame, so `u = 1`. Print uses millimetres, so `u` = px per mm at 300 dpi and the canvas
 * includes the bleed on every side (`trim` is the cut size).
 */
import type { Tok, Img } from '../render-kit';
import { pressed, keyPlate, register, paperGrain, inkOnly, type Press } from '../press';
import { wrap, natural, fitRect, windowLight } from '../render-kit';
import type { Category } from '../../../lib/assets-core';

export type Rect = { x: number; y: number; w: number; h: number };

export type Env = {
  ctx: CanvasRenderingContext2D;
  tok: Tok;
  /** Canvas size in px. */
  W: number; H: number;
  /** px per design unit (1 for social/slides, px per mm for print). */
  u: number;
  /** Cut area in px (equals the canvas without bleed). */
  trim: Rect;
  imgs: Record<string, Img | null>;
  /** Time in ms for templates that show a moment of motion (0 = rest). */
  t: number;
  /** The press run in progress (see ../press.ts); undefined = the printed sheet at rest. */
  press?: Press;
};

/** Run `draw` on the key (1) or colour (2) plate of the press run; plain draw at rest. */
export function inked(e: Env, draw: (e: Env) => void, pass: 1 | 2 = 1, offset?: [number, number]) {
  if (!e.press) { draw(e); return; }
  const p = pass === 1 ? e.press.p1 : e.press.p2;
  e.press.n++;
  const seed = pass === 1 ? 101 : 211; // one roller per pass for the whole sheet
  pressed(e.ctx, p, seed, (ctx) => draw({ ...e, ctx, press: undefined }), offset);
}

type FieldBase = { key: string; label: string; value: string; /** same value across the tool's templates */ shared?: boolean; hidden?: boolean };
export type Field =
  | (FieldBase & { kind: 'text' | 'area' })
  | (FieldBase & { kind: 'choice'; options: string[] })
  | (FieldBase & { kind: 'image'; category?: Category | Category[] });

export type Data = Record<string, string>;

export type Template = {
  id: string;
  label: string;
  /** Short note on where it's used (deliverables list), shown under the name. */
  use: string;
  /** Social / slide size in px, or print size in mm (+ bleed). */
  size: { px: [number, number] } | { mm: [number, number]; bleedMm?: number };
  fields: Field[];
  draw(e: Env, d: Data): void;
  /** Optional direct manipulation on the canvas (Floorplan). Coordinates in design units. */
  pick?(e: Env, d: Data, x: number, y: number): string | null;
  /** `start` = data at pointer-down; dx, dy = total drag in design units. */
  drag?(start: Data, handle: string, dx: number, dy: number): Data;
};

export const DPI = 300;
export const pxPerMm = DPI / 25.4;

export function canvasSize(t: Template) {
  if ('px' in t.size) return { W: t.size.px[0], H: t.size.px[1], u: 1, bleed: 0 };
  const b = t.size.bleedMm ?? 3;
  return { W: Math.round((t.size.mm[0] + 2 * b) * pxPerMm), H: Math.round((t.size.mm[1] + 2 * b) * pxPerMm), u: pxPerMm, bleed: b * pxPerMm };
}

// ------------------------------------------------------------------ colour + type

export const col = (e: Env, role: string) => e.tok.color?.[role] ?? '#000';
export const fam = (e: Env, face: 'display' | 'text' | 'mono' | 'hero') => e.tok.type?.family?.[face] || e.tok.type?.family?.display || 'serif';
/** Display text at or above type.heroFrom (share of sheet width) is a big title: hero face (LikeBirds Ink). */
const faceFor = (e: Env, face: TextOpts['face'], px: number, plain?: boolean) =>
  face === 'display' && !plain && px >= (Number(e.tok.type?.heroFrom ?? 0.09) || 0.09) * e.W ? 'hero' : face ?? 'text';

export type TextOpts = {
  face?: 'display' | 'text' | 'mono';
  size: number;            // design units
  leading?: number;
  tracking?: number;       // em
  weight?: string | number;
  color?: string;
  align?: CanvasTextAlign;
  italic?: boolean;
  caps?: boolean;
  maxLines?: number;
  plain?: boolean;         // display face, never the hero (Ink) face: quotes, names
};

function font(e: Env, o: TextOpts) {
  const px = o.size * e.u;
  const face = faceFor(e, o.face, px, o.plain);
  e.ctx.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 400} ${px}px ${fam(e, face)}`;
  // No tracking on the hero face: canvas letter-spacing switches off calt, which rotates the Ink cuts.
  (e.ctx as any).letterSpacing = face === 'hero' ? '0px' : `${(o.tracking ?? (face === 'display' ? -0.01 : 0)) * px}px`;
  return px;
}

/** Wrapped text, top-left at (x, y) in design units. Returns the height used (design units). */
export function text(e: Env, s: string, x: number, y: number, w: number, o: TextOpts): number {
  if (!s) return 0;
  if (e.press) { let h = 0; inked(e, (q) => { h = text(q, s, x, y, w, o); }); return h || measure(e, s, w, o); }
  const { ctx } = e;
  ctx.save();
  const px = font(e, o);
  const str = o.caps ? s.toUpperCase() : s;
  let ls = wrap(ctx, str, w * e.u);
  if (o.maxLines && ls.length > o.maxLines) { ls = ls.slice(0, o.maxLines); ls[ls.length - 1] = ls[ls.length - 1].replace(/\s*\S*$/, '') + '…'; }
  const lh = px * (o.leading ?? (o.face === 'display' ? 1.0 : 1.4));
  ctx.fillStyle = o.color ?? col(e, 'ink');
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = o.align ?? 'left';
  const ax = o.align === 'right' ? (x + w) * e.u : o.align === 'center' ? (x + w / 2) * e.u : x * e.u;
  ls.forEach((l, i) => ctx.fillText(l, ax, y * e.u + px * 0.82 + i * lh));
  ctx.restore();
  return (ls.length * lh) / e.u;
}

export function measure(e: Env, s: string, w: number, o: TextOpts): number {
  if (!s) return 0;
  e.ctx.save();
  const px = font(e, o);
  const n = wrap(e.ctx, o.caps ? s.toUpperCase() : s, w * e.u).length;
  e.ctx.restore();
  return (n * px * (o.leading ?? (o.face === 'display' ? 1.0 : 1.4))) / e.u;
}

/** Largest display size <= max that fits `w` in at most `maxLines` lines and, if given, `maxH`. */
export function fit(e: Env, s: string, w: number, max: number, o: Partial<TextOpts> & { maxLines?: number; maxH?: number } = {}): TextOpts {
  let size = max;
  const lines = o.maxLines ?? 3;
  for (let i = 0; i < 60; i++) {
    const t: TextOpts = { face: 'display', leading: 0.98, ...o, size, maxLines: undefined };
    e.ctx.save();
    font(e, t);
    const ls = wrap(e.ctx, s, w * e.u);
    const ok = ls.length <= lines && ls.every((l) => e.ctx.measureText(l).width <= w * e.u) && (!o.maxH || (ls.length * size * (t.leading ?? 1)) <= o.maxH);
    e.ctx.restore();
    if (ok) return t;
    size *= 0.95;
  }
  return { face: 'display', leading: 0.98, ...o, size, maxLines: undefined };
}

/** Like `fit`, but keeps a short title on one line when it can stay at least `minShare` of `max`. */
export function fitTitle(e: Env, s: string, w: number, max: number, o: Partial<TextOpts> & { maxLines?: number; maxH?: number } = {}, minShare = 0.62): TextOpts {
  const one = fit(e, s, w, max, { ...o, maxLines: 1 });
  return one.size >= max * minShare ? one : fit(e, s, w, max, o);
}

// ------------------------------------------------------------------ surfaces

/**
 * A sheet of coloured stock: the whole page (no rect) or a block. In the press run it is dealt
 * onto the bed first (pass 0): it slides in from below with a small turn and settles.
 * `order` staggers several sheets on one page.
 */
export function stock(e: Env, role: string, r?: Rect, order = 0) {
  const color = col(e, role);
  if (!e.press || e.press.p0 >= 1) {
    if (r) fill(e, color, r); else { fill(e, color); paperGrain(e.ctx, e.tok, e.W, e.H, 0.07); }
    return;
  }
  const p = Math.min(1, Math.max(0, e.press.p0 * 1.35 - order * 0.18));
  if (!r) fill(e, col(e, 'paper'));
  if (p <= 0) return;
  const q = 1 - Math.pow(1 - p, 3);
  const box = r ? { x: r.x * e.u, y: r.y * e.u, w: r.w * e.u, h: r.h * e.u } : { x: 0, y: 0, w: e.W, h: e.H };
  const { ctx } = e;
  ctx.save();
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  ctx.translate(cx + (1 - q) * e.W * 0.08 * (order % 2 ? -1 : 1), cy + (1 - q) * e.H * 0.55);
  ctx.rotate((1 - q) * (order % 2 ? 0.09 : -0.07));
  ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 40 * (1 - q) * (e.W / 1080); ctx.shadowOffsetY = 20 * (1 - q) * (e.W / 1080);
  ctx.fillStyle = color;
  ctx.fillRect(-box.w / 2, -box.h / 2, box.w, box.h);
  ctx.restore();
}

/** Fine graph paper (specimen sheets): `step` in design units. */
export function grid(e: Env, step: number, color = col(e, 'rule'), alpha = 0.55, r?: Rect) {
  const { ctx } = e;
  const b = r ?? { x: 0, y: 0, w: e.W / e.u, h: e.H / e.u };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const lw = Math.max(1, e.u * 1.2 * (e.W / 1080) / e.u);
  for (let x = b.x; x <= b.x + b.w + 0.01; x += step) ctx.fillRect(x * e.u, b.y * e.u, lw, b.h * e.u);
  for (let y = b.y; y <= b.y + b.h + 0.01; y += step) ctx.fillRect(b.x * e.u, y * e.u, b.w * e.u, lw);
  ctx.restore();
}

export function fill(e: Env, color: string, r?: Rect) {
  e.ctx.fillStyle = color;
  if (r) e.ctx.fillRect(r.x * e.u, r.y * e.u, r.w * e.u, r.h * e.u);
  else e.ctx.fillRect(0, 0, e.W, e.H);
}

/** Paper ground over the whole canvas (bleed included), with soft window light. */
export function paper(e: Env, role = 'paper', light = 0.35) {
  fill(e, col(e, role));
  paperGrain(e.ctx, e.tok, e.W, e.H, role === 'paper' || role === 'paper-alt' ? 0.06 : 0.1);
  if (light > 0) windowLight(e.ctx, e.tok, 0, 0, e.W, e.H, 0.38, { strength: light });
}

/** Design units of the trim box. */
export const trim = (e: Env): Rect => ({ x: e.trim.x / e.u, y: e.trim.y / e.u, w: e.trim.w / e.u, h: e.trim.h / e.u });

export function hair(e: Env, x: number, y: number, w: number, color = col(e, 'rule'), weight = 0.35) {
  e.ctx.fillStyle = color;
  e.ctx.fillRect(x * e.u, y * e.u, w * e.u, Math.max(1, weight * (e.u > 2 ? e.u * 0.5 : 1.5)));
}

// ------------------------------------------------------------------ images

/** A missing image: paper-alt plate with fine hatching. Quiet, never labelled. */
function plate(e: Env, r: Rect) {
  const { ctx } = e;
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x * e.u, r.y * e.u, r.w * e.u, r.h * e.u); ctx.clip();
  fill(e, col(e, 'paper-alt'), r);
  ctx.strokeStyle = col(e, 'ink');
  ctx.globalAlpha = 0.06;
  ctx.lineWidth = Math.max(1, e.W / 900);
  const gap = Math.max(6, e.W / 160);
  for (let k = -r.h * e.u; k < r.w * e.u; k += gap) {
    ctx.beginPath(); ctx.moveTo(r.x * e.u + k, (r.y + r.h) * e.u); ctx.lineTo(r.x * e.u + k + r.h * e.u, r.y * e.u); ctx.stroke();
  }
  ctx.restore();
}

/** Photo, cover-cropped, with the token film grade. `focus` shifts the crop (0..1). */
export function photo(e: Env, img: Img | null | undefined, r: Rect, focus: [number, number] = [0.5, 0.5]) {
  if (!img?.el) { plate(e, r); return; }
  if (e.press) {
    // Key plate: the photo as an ink monotone; then the colour plate lands off register and settles.
    const { w: iw0, h: ih0 } = natural(img.el);
    const s0 = Math.max((r.w * e.u) / iw0, (r.h * e.u) / ih0);
    const key = keyPlate(img.el, iw0 * s0, ih0 * s0, col(e, 'ink'), col(e, 'paper'));
    const dx0 = r.x * e.u + (r.w * e.u - iw0 * s0) * focus[0], dy0 = r.y * e.u + (r.h * e.u - ih0 * s0) * focus[1];
    const clip = (q: Env) => { q.ctx.beginPath(); q.ctx.rect(r.x * e.u, r.y * e.u, r.w * e.u, r.h * e.u); q.ctx.clip(); };
    if (e.press.p2 < 1) inked(e, (q) => { q.ctx.save(); clip(q); q.ctx.drawImage(key, dx0, dy0); q.ctx.restore(); });
    else e.press.n++;
    inked(e, (q) => { q.ctx.save(); clip(q); photo(q, img, r, focus); q.ctx.restore(); }, 2, register(e.press.p2, e.W));
    return;
  }
  const { ctx } = e;
  const { w: iw, h: ih } = natural(img.el);
  const s = Math.max((r.w * e.u) / iw, (r.h * e.u) / ih);
  const dw = iw * s, dh = ih * s;
  const dx = r.x * e.u + (r.w * e.u - dw) * focus[0], dy = r.y * e.u + (r.h * e.u - dh) * focus[1];
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x * e.u, r.y * e.u, r.w * e.u, r.h * e.u); ctx.clip();
  const ft = e.tok.imageTreatment?.filmGrade;
  if (ft?.enabled) ctx.filter = `sepia(${ft.warmth}) contrast(${ft.contrast}) saturate(${ft.saturation})`;
  ctx.drawImage(img.el, dx, dy, dw, dh);
  ctx.restore();
}

/** Cut-out engraving, contained in the rect; `anchor` places it (0..1 on each axis). Returns the drawn rect. */
export function cutout(e: Env, img: Img | null | undefined, r: Rect, anchor: [number, number] = [0.5, 1], opts: { flip?: boolean; alpha?: number } = {}): Rect | null {
  if (!img?.el) return null;
  const el = img.el;
  const { w: iw, h: ih } = natural(el);
  const s = Math.min(r.w / iw, r.h / ih);
  const w = iw * s, h = ih * s;
  const x = r.x + (r.w - w) * anchor[0], y = r.y + (r.h - h) * anchor[1];
  inked(e, ({ ctx }) => {
    ctx.save();
    ctx.globalAlpha = opts.alpha ?? 1;
    if (opts.flip) { ctx.translate((x + w) * e.u, y * e.u); ctx.scale(-1, 1); ctx.drawImage(el, 0, 0, w * e.u, h * e.u); }
    else ctx.drawImage(el, x * e.u, y * e.u, w * e.u, h * e.u);
    ctx.restore();
  });
  return { x, y, w, h };
}

/**
 * An engraving printed in one ink colour (see press.ts inkOnly): paper drops out, lines take `color`.
 * Contained in `r`, placed by `anchor`. Returns the drawn rect.
 */
export function engraved(e: Env, img: Img | null | undefined, r: Rect, color: string, anchor: [number, number] = [0.5, 1], opts: { flip?: boolean } = {}): Rect | null {
  if (!img?.el) return null;
  const el = img.el;
  const { w: iw, h: ih } = natural(el);
  const s = Math.min(r.w / iw, r.h / ih);
  const w = iw * s, h = ih * s;
  const x = r.x + (r.w - w) * anchor[0], y = r.y + (r.h - h) * anchor[1];
  const plate = inkOnly(el, Math.min(w * e.u, 2600), Math.min(w * e.u, 2600) * (h / w), color);
  inked(e, ({ ctx }) => {
    ctx.save();
    if (opts.flip) { ctx.translate((x + w) * e.u, y * e.u); ctx.scale(-1, 1); ctx.drawImage(plate, 0, 0, w * e.u, h * e.u); }
    else ctx.drawImage(plate, x * e.u, y * e.u, w * e.u, h * e.u);
    ctx.restore();
  });
  return { x, y, w, h };
}

const masks = new Map<string, HTMLCanvasElement>();
/**
 * The bird window: a photograph seen through the silhouette of a cut-out bird (its alpha), like a
 * dove cut out of a page. The bird is contained in `r`; returns the silhouette rect.
 */
export function birdWindow(e: Env, bird: Img | null | undefined, pic: Img | null | undefined, r: Rect, anchor: [number, number] = [0.5, 0.5], opts: { flip?: boolean; focus?: [number, number] } = {}): Rect | null {
  if (!bird?.el) { photo(e, pic, r, opts.focus); return r; }
  const el = bird.el;
  const { w: iw, h: ih } = natural(el);
  const s = Math.min(r.w / iw, r.h / ih);
  const w = iw * s, h = ih * s;
  const x = r.x + (r.w - w) * anchor[0], y = r.y + (r.h - h) * anchor[1];
  const W = Math.round(w * e.u), H = Math.round(h * e.u);
  const k = `${(bird.url ?? '') + bird.name}|${W}x${H}|${opts.flip ? 1 : 0}`;
  let m = masks.get(k);
  if (!m) {
    m = document.createElement('canvas'); m.width = W; m.height = H;
    const mc = m.getContext('2d')!;
    if (opts.flip) { mc.translate(W, 0); mc.scale(-1, 1); }
    mc.drawImage(el, 0, 0, W, H);
    if (masks.size > 8) masks.delete(masks.keys().next().value!);
    masks.set(k, m);
  }
  const L = document.createElement('canvas'); L.width = W; L.height = H;
  const lc = L.getContext('2d')!;
  const sub: Env = { ...e, ctx: lc, W, H, press: undefined };
  lc.translate(-x * e.u, -y * e.u);
  photo(sub, pic, { x: x - w * 0.05, y: y - h * 0.05, w: w * 1.1, h: h * 1.1 }, opts.focus);
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalCompositeOperation = 'destination-in';
  lc.drawImage(m, 0, 0);
  inked(e, ({ ctx }) => ctx.drawImage(L, x * e.u, y * e.u), 2);
  return { x, y, w, h };
}

/** The wordmark: logo asset when there is one, else the name in the display face. */
export function wordmark(e: Env, x: number, y: number, size: number, color = col(e, 'ink'), align: CanvasTextAlign = 'left') {
  const logo = e.imgs['logo'];
  if (logo?.el) {
    const { w: iw, h: ih } = natural(logo.el);
    const h = size, w = (iw / ih) * h;
    const lx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    e.ctx.drawImage(logo.el, lx * e.u, y * e.u, w * e.u, h * e.u);
    return;
  }
  const w = 2000;
  text(e, 'LikeBirds', align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y - size * 0.1, w, { face: 'display', size: size * 1.15, color, align, leading: 1 });
}

/** A rounded-corner clip for avatars and highlight covers. */
export function circleClip(e: Env, cx: number, cy: number, r: number) {
  e.ctx.beginPath();
  e.ctx.arc(cx * e.u, cy * e.u, r * e.u, 0, Math.PI * 2);
  e.ctx.clip();
}

export { fitRect };
