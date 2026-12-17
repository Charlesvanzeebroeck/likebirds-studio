/**
 * Tool 1 Living Talk Poster: canvas renderer.
 *
 * Composition (editorial, one big image and one big title carry the sheet):
 *   wordmark  — small, top left (logo asset, or the name in the display face)
 *   image     — engraved bird (Intaglio, Lamp) or one photograph edge to edge (Folio)
 *   headline  — the programme format (or title), fitted large; lines rise from behind a clip while
 *               the tracking tightens into place
 *   info      — two quiet lines: when (accent), where · guests. No labels, rules or tables.
 *
 * Choreography (motion spec, likebirds-motion-tools.md, Tool 1):
 *   Intaglio — 18 stepped letterpress frames at 12 fps: darkest strokes press in first, hatching follows,
 *              8 fps registration micro-shift while it prints, soft angled daylight.
 *   Folio    — architectural left-to-right curtain reveal of the image, vertical book-page wipe on exit.
 *   Lamp     — type-led; window-mullion daylight gobo drifting across, 2.5D parallax between bird and headline.
 *   All      — clean exit in the final 14% of the loop so the Instagram loop is seamless (first frame = last frame).
 *
 * Every colour, face, size and easing comes from the resolved direction tokens.
 */
import { pressed, keyPlate, register } from './press';
import {
  type Tok, type Img, type TypeStyle, typeStyle, setType, wrap, natural, fitRect, placeholderBox,
  presetOf, beat, len, inkBite, windowLight, cubicBezier,
} from './render-kit';

export type PosterMode = 'intaglio' | 'folio' | 'lamp';
export type PosterFormat = 'story' | 'post' | 'a3';

export const MODES: { id: PosterMode; label: string; preset: string; uses: string }[] = [
  { id: 'intaglio', label: 'Intaglio', preset: 'intaglio-ink-bite', uses: 'engraving' },
  { id: 'folio', label: 'Folio', preset: 'library-slip-pull', uses: 'photo' },
  { id: 'lamp', label: 'Lamp', preset: 'daylight-drift', uses: 'type' },
];

export type PosterText = {
  format: string;
  title: string | null;
  summary: string;
  when: string;
  host: string;
  location: string;
  guests: string | null;
  trial: string;
};

export type PosterInput = {
  tok: Tok;
  mode: PosterMode;
  format: PosterFormat;
  text: PosterText;
  bird: Img | null;
  photo: Img | null;
  logo: Img;
  loopMs: number;
  reduced?: boolean;
};

export type PosterFrame = { w: number; h: number; bleed: number };

export function liveBox(tok: Tok, format: PosterFormat, frame: PosterFrame) {
  const f = tok.formats[format];
  const tx = frame.bleed, ty = frame.bleed, tw = frame.w - 2 * frame.bleed, th = frame.h - 2 * frame.bleed;
  if (format === 'a3') {
    const m = len(`${f.marginMm}mm`, { dpi: f.dpi });
    return { trim: { x: tx, y: ty, w: tw, h: th }, x: tx + m, y: ty + m, w: tw - 2 * m, h: th - 2 * m };
  }
  return { trim: { x: tx, y: ty, w: tw, h: th }, x: tx + f.safeSide, y: ty + f.safeTop, w: tw - 2 * f.safeSide, h: th - f.safeTop - f.safeBottom };
}

// ---------------------------------------------------------------- timing

const EXIT = 0.14; // final share of the loop used for the exit

type Clock = { t: number; L: number; reduced: boolean };

/** Entrance progress of a beat (0..1), with the shared exit applied: everything returns to 0 by the loop end. */
function enter(c: Clock, startMs: number, durMs: number, easeFn: (x: number) => number) {
  if (c.reduced) return 1;
  const exitStart = c.L * (1 - EXIT);
  const inP = easeFn(beat(c.t, startMs, durMs));
  if (c.t < exitStart) return inP;
  const outP = cubicBezier('cubic-bezier(0.55, 0, 0.75, 0.2)')(beat(c.t, exitStart, c.L * EXIT * 0.85));
  return inP * (1 - outP);
}

/** Exit progress 0..1 (0 before the exit window). */
const exitP = (c: Clock) => (c.reduced ? 0 : beat(c.t, c.L * (1 - EXIT), c.L * EXIT * 0.85));

// ---------------------------------------------------------------- type

type Styles = ReturnType<typeof styles>;

function styles(tok: Tok, format: PosterFormat, trimW: number) {
  const print = format === 'a3';
  const scale = print ? 'print' : 'social';
  const dpi = tok.formats.a3?.dpi ?? 300;
  const ts = (role: string, face?: 'display' | 'text' | 'mono') => typeStyle(tok, scale, role, { dpi, face });
  const u = trimW / 1080; // composition unit: 1 = a 1080 px wide social frame
  const sp = (k: string | number) => len(tok.space?.scale?.[k]) * u;
  return {
    display: ts('display'),
    title: ts('title'),
    body: ts('body', 'text'),
    label: { ...ts('label', 'mono'), weight: '500' } as TypeStyle,
    sp, u, print,
    hair: Math.max(1, len(tok.lines?.hairline ?? '0.5px') * 2 * u),
    rule: Math.max(1, len(tok.lines?.rule ?? '1px') * 1.5 * u),
  };
}

const sized = (s: TypeStyle, k: number): TypeStyle => ({ ...s, size: s.size * k, tracking: s.tracking * k });

function lines(ctx: CanvasRenderingContext2D, text: string, s: TypeStyle, w: number) {
  setType(ctx, s);
  return wrap(ctx, text, w);
}

/** Headline lines laid down by the press: the roller's ink mask at progress p (see press.ts). */
function pressLines(ctx: CanvasRenderingContext2D, ls: string[], s: TypeStyle, x: number, y: number, color: string, p: number) {
  const lh = s.size * s.leading;
  pressed(ctx, p, 101, (c) => {
    setType(c, s);
    c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    ls.forEach((line, i) => c.fillText(line, x, y + i * lh + s.size * 0.82));
  });
  return ls.length * lh;
}

function textLine(ctx: CanvasRenderingContext2D, text: string, s: TypeStyle, x: number, y: number, color: string, align: CanvasTextAlign = 'left') {
  setType(ctx, s);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y + s.size * 0.8);
}

/** Engraving with the ink-bite (Intaglio) or fully inked; `shift` adds the 8 fps registration jitter. */
function engraving(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, w: number, h: number, step: number, steps: number, shift: [number, number]) {
  const { tok, bird } = input;
  if (!bird?.el) {
    if (step <= 0) return null;
    ctx.save();
    ctx.globalAlpha = Math.min(1, step / steps * 1.5);
    placeholderBox(ctx, tok, x, y, w, h, bird?.name || 'bird', s.u);
    ctx.restore();
    return null;
  }
  const { w: iw, h: ih } = natural(bird.el);
  const r = fitRect(iw, ih, x, y, w, h, 'contain');
  if (step <= 0) return r;
  const m = ctx.getTransform();
  const sc = Math.hypot(m.a, m.b) || 1;
  const pw = Math.min(r.w * sc, 2400);
  const frame = inkBite(bird.el, pw, pw * (r.h / r.w), tok.imageTreatment?.inkThreshold ?? 0.55, tok.imageTreatment?.inkColor ?? tok.color.ink, step, steps);
  ctx.drawImage(frame, r.x + shift[0], r.y + shift[1], r.w, r.h);
  return r;
}

function photo(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, w: number, h: number) {
  const { tok } = input;
  const img = input.photo;
  if (!img?.el) {
    placeholderBox(ctx, tok, x, y, w, h, `${img?.name || 'photo-…'} · photo, stand-in until the shoot`, s.u);
    return;
  }
  const { w: iw, h: ih } = natural(img.el);
  const r = fitRect(iw, ih, x, y, w, h, 'cover');
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const ft = tok.imageTreatment?.filmGrade;
  if (tok.imageTreatment?.grayscalePhotos) ctx.filter = 'grayscale(1)';
  else if (ft?.enabled) ctx.filter = `sepia(${ft.warmth}) contrast(${ft.contrast}) saturate(${ft.saturation})`;
  ctx.drawImage(img.el, r.x, r.y, r.w, r.h);
  ctx.restore();
}

// ---------------------------------------------------------------- modes

/** Largest headline size (<= max) whose lines fit the width in at most `maxLines` lines. */
function fitHead(ctx: CanvasRenderingContext2D, text: string, base: TypeStyle, max: number, w: number, maxLines: number) {
  let st = { ...base, size: max, tracking: base.tracking * (max / base.size) };
  for (let i = 0; i < 40; i++) {
    setType(ctx, st);
    const ls = wrap(ctx, text, w);
    if (ls.length <= maxLines && ls.every((l) => ctx.measureText(l).width <= w)) return { st, ls };
    st = sized(st, 0.95);
  }
  setType(ctx, st);
  return { st, ls: wrap(ctx, text, w) };
}

/** Small wordmark: the logo asset, or the name in the display face. */
function wordmark(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, color: string, alpha: number) {
  if (alpha <= 0) return;
  const h = s.title.size * 0.55;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (input.logo.el) {
    const { w: iw, h: ih } = natural(input.logo.el);
    const r = fitRect(iw, ih, x, y, h * 6, h, 'contain');
    ctx.drawImage(input.logo.el, x, r.y, r.w, r.h);
  } else textLine(ctx, 'LikeBirds', { ...s.title, size: h }, x, y, color);
  ctx.restore();
}

/** When, then where: two quiet lines, no labels. Returns the block height. */
const infoStyle = (s: Styles) => sized(s.body, s.print ? 1.35 : 0.9);
function infoHeight(s: Styles) { const b = infoStyle(s); return b.size * b.leading * 2; }
function info(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, bottom: number, color: string, accent: string, alpha: number) {
  if (alpha <= 0) return;
  const b = infoStyle(s);
  const lh = b.size * b.leading;
  const t = input.text;
  const where = [t.location, t.guests].filter(Boolean).join(' · ');
  ctx.save();
  ctx.globalAlpha = alpha;
  if (t.when) textLine(ctx, t.when, b, x, bottom - 2 * lh, accent);
  textLine(ctx, where, b, x, bottom - lh, color);
  ctx.restore();
}

export function renderPoster(ctx: CanvasRenderingContext2D, input: PosterInput, frame: PosterFrame, tMs: number) {
  const { tok, mode, format, text } = input;
  const box = liveBox(tok, format, frame);
  const T = box.trim;
  const s = styles(tok, format, T.w);
  const L = Math.max(1000, input.loopMs);
  const c: Clock = { t: input.reduced ? L * 0.6 : ((tMs % L) + L) % L, L, reduced: !!input.reduced };
  if (!input.reduced && tMs >= L) c.t = 0; // the exported last frame equals the first
  const paper = cubicBezier(tok.motion?.easing?.paper ?? 'cubic-bezier(0.22, 1, 0.36, 1)');
  const headText = text.title ?? text.format;
  const ink = tok.color.ink, accent = tok.color.accent;
  const tall = T.h / T.w > 1.5;
  const infoH = infoHeight(s);
  // The press run: pass 1 lays the key plate (type, engraving, photo monotone), pass 2 the colour plate.
  const run = cubicBezier('cubic-bezier(0.45, 0, 0.55, 1)');
  const p1 = enter(c, L * 0.03, 2000, run);
  const p2 = enter(c, L * 0.03 + 1600, 1500, run);
  const press = (p: number, draw: (k: CanvasRenderingContext2D) => void, off?: [number, number]) => pressed(ctx, p, p === p2 ? 211 : 101, draw, off);

  ctx.save();
  // Folio sits on the pink sheet (four-colour palette, 17 Dec); the other modes stay on paper.
  ctx.fillStyle = mode === 'folio' ? (tok.color.pop ?? tok.color.paper) : tok.color.paper;
  ctx.fillRect(0, 0, frame.w, frame.h);

  if (mode === 'intaglio') {
    // The engraved bird fills the upper sheet and runs off the right edge; the title carries the foot.
    const { st, ls } = fitHead(ctx, headText, s.display, s.display.size * (tall ? 2.1 : 1.7), box.w, 3);
    const headH = ls.length * st.size * st.leading;
    const infoTop = box.y + box.h - infoH;
    const headTop = infoTop - s.sp(7) - headH;
    const birdTop = T.y + (tall ? box.y - T.y : 0) + s.sp(9);
    const birdH = headTop - birdTop + st.size * 0.35;
    const birdW = T.w * 0.95;
    const pr = presetOf(tok, 'intaglio-ink-bite');
    const steps = Number(tok.motion?.presets?.['intaglio-ink-bite']?.steps ?? 18);
    const stepMs = 1000 / (pr.fps || 12);
    let step = c.reduced ? steps : Math.min(steps, Math.max(0, Math.floor((c.t - L * 0.06) / stepMs) + 1));
    const ex = exitP(c);
    if (ex > 0) step = Math.min(step, Math.max(0, Math.round(steps * (1 - ex))));
    const printing = !c.reduced && step > 0 && step < steps;
    const f8 = Math.floor(c.t / 125);
    const shift: [number, number] = printing ? [((f8 * 37) % 5 - 2) * 0.6 * s.u, ((f8 * 53) % 5 - 2) * 0.6 * s.u] : [0, 0];
    engraving(ctx, input, s, T.x + T.w - birdW + T.w * 0.12, birdTop, birdW, birdH, step, steps, shift);
    press(p1, (k) => wordmark(k, input, s, box.x, box.y, ink, 1));
    pressLines(ctx, ls, st, box.x, headTop, ink, p1);
    press(p1, (k) => info(k, input, s, box.x, box.y + box.h, ink, accent, 1));
    windowLight(ctx, tok, 0, 0, frame.w, frame.h, 0.42 + 0.08 * Math.sin((c.t / L) * Math.PI * 2), { strength: 0.5 });
  } else if (mode === 'folio') {
    // One big photograph, edge to edge, then the title and two lines.
    const imgH = T.h * (tall ? 0.6 : 0.56);
    const cur = p1;
    const px = T.x - frame.bleed, py = T.y - frame.bleed, pw = T.w + 2 * frame.bleed, ph = imgH + frame.bleed;
    ctx.save();
    ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
    if (input.photo?.el) {
      // Key plate (ink monotone), then the colour plate lands off register and settles.
      if (p2 < 1) {
        const { w: iw, h: ih } = natural(input.photo.el);
        const r = fitRect(iw, ih, px, py, pw, ph, 'cover');
        const sc = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
        const key = keyPlate(input.photo.el, Math.min(r.w * sc, 2400), Math.min(r.w * sc, 2400) * (r.h / r.w), ink, tok.color.paper);
        press(p1, (k) => k.drawImage(key, r.x, r.y, r.w, r.h));
      }
      press(p2, (k) => photo(k, input, s, px, py, pw, ph), register(p2, frame.w));
    } else if (input.photo) photo(ctx, input, s, px, py, pw, ph);
    else {
      ctx.fillStyle = tok.color['paper-alt'];
      ctx.fillRect(0, 0, frame.w, T.y + imgH);
      engraving(ctx, input, s, box.x, T.y + imgH * 0.12, box.w, imgH * 0.8, 1, 1, [0, 0]);
    }
    ctx.restore();
    if (input.photo?.el) { // a soft top shade keeps the wordmark legible on any photo
      const g = ctx.createLinearGradient(0, T.y, 0, box.y + s.title.size * 2);
      g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.globalAlpha = cur; ctx.fillStyle = g; ctx.fillRect(0, 0, frame.w, box.y + s.title.size * 2); ctx.restore();
    }
    press(p1, (k) => wordmark(k, input, s, box.x, box.y, input.photo?.el ? tok.color['accent-ink'] : ink, 1));
    const infoTop = box.y + box.h - infoH;
    const room = infoTop - (T.y + imgH);
    let { st, ls } = fitHead(ctx, headText, s.display, s.display.size * (tall ? 2.1 : 1.6), box.w, 3);
    while (ls.length * st.size * st.leading > room - s.sp(9) && st.size > s.display.size * 0.5) ({ st, ls } = fitHead(ctx, headText, s.display, st.size * 0.94, box.w, 3));
    const headH = ls.length * st.size * st.leading;
    const headTop = T.y + imgH + Math.max(s.sp(6), (room - headH) * 0.38);
    pressLines(ctx, ls, st, box.x, headTop, ink, p1);
    press(p1, (k) => info(k, input, s, box.x, box.y + box.h, ink, accent, 1));
    const exw = exitP(c);
    if (exw > 0) {
      const e = cubicBezier('cubic-bezier(0.65, 0, 0.35, 1)')(exw);
      ctx.fillStyle = tok.color.paper;
      ctx.fillRect(0, 0, frame.w, frame.h * e);
    }
  } else {
    // Lamp: the title fills the sheet; the bird perches on its first line; daylight drifts across.
    const { st, ls } = fitHead(ctx, headText, s.display, s.display.size * (tall ? 3.2 : 2.6), box.w, 4);
    const headH = ls.length * st.size * st.leading;
    const infoTop = box.y + box.h - infoH;
    const headTop = infoTop - s.sp(8) - headH;
    const drift = (c.t / L) * 2 - 1;
    const ar = input.bird?.el ? natural(input.bird.el).h / natural(input.bird.el).w : 0.96;
    const birdW = Math.min(box.w * 0.55, (headTop - box.y - s.sp(8)) / ar), birdH = birdW * ar;
    if (birdH > s.sp(8)) {
      const a = p1;
      ctx.save();
      // Feet land on the cap height of the first line.
      if (a > 0) press(p1, (k) => engraving(k, input, s, box.x + box.w - birdW + drift * 14 * s.u, headTop + st.size * 0.12 - birdH + drift * -6 * s.u, birdW, birdH, a > 0 ? 1 : 0, 1, [0, 0]));
      ctx.restore();
    }
    press(p1, (k) => wordmark(k, input, s, box.x, box.y, ink, 1));
    ctx.save();
    ctx.translate(drift * 5 * s.u, 0);
    pressLines(ctx, ls, st, box.x, headTop, ink, p1);
    ctx.restore();
    press(p1, (k) => info(k, input, s, box.x, box.y + box.h, ink, accent, 1));
    windowLight(ctx, tok, 0, 0, frame.w, frame.h, c.reduced ? 0.45 : c.t / L, { strength: 0.6 });
  }
  ctx.restore();
}

/** Overlays for the preview only (never exported). */
export function renderOverlays(ctx: CanvasRenderingContext2D, tok: Tok, format: PosterFormat, frame: PosterFrame, o: { safe: boolean; bleed: boolean; reference: HTMLImageElement | null; referenceOpacity: number }, unit: number) {
  const box = liveBox(tok, format, frame);
  ctx.save();
  if (o.reference) {
    ctx.globalAlpha = o.referenceOpacity;
    ctx.drawImage(o.reference, box.trim.x, box.trim.y, box.trim.w, box.trim.h);
    ctx.globalAlpha = 1;
  }
  const lw = 1.5 * unit;
  if (o.safe && format !== 'a3') {
    const f = tok.formats[format];
    ctx.fillStyle = 'rgba(47, 98, 232, 0.08)';
    ctx.fillRect(0, 0, frame.w, f.safeTop);
    ctx.fillRect(0, frame.h - f.safeBottom, frame.w, f.safeBottom);
    ctx.strokeStyle = 'rgba(47, 98, 232, 0.6)'; ctx.lineWidth = lw; ctx.setLineDash([8 * unit, 6 * unit]);
    ctx.strokeRect(box.x, box.y, box.w, box.h);
  }
  if (o.bleed && format === 'a3') {
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(47, 98, 232, 0.8)'; ctx.lineWidth = lw;
    ctx.strokeRect(box.trim.x, box.trim.y, box.trim.w, box.trim.h);
    ctx.setLineDash([8 * unit, 6 * unit]);
    ctx.strokeStyle = 'rgba(47, 98, 232, 0.5)';
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    if (frame.bleed > 0) {
      ctx.fillStyle = 'rgba(47, 98, 232, 0.1)';
      ctx.fillRect(0, 0, frame.w, frame.bleed); ctx.fillRect(0, frame.h - frame.bleed, frame.w, frame.bleed);
      ctx.fillRect(0, frame.bleed, frame.bleed, frame.h - 2 * frame.bleed); ctx.fillRect(frame.w - frame.bleed, frame.bleed, frame.bleed, frame.h - 2 * frame.bleed);
    }
  }
  ctx.restore();
}

export { setType };
