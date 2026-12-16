/**
 * Tool 1 Living Talk Poster: canvas renderer.
 *
 * Composition (all three modes share it so a series reads as one system):
 *   masthead  — wordmark (logo asset, or the name set in the display face) + place, hairline rule drawing in
 *   image     — engraving (Intaglio, Lamp) or photo (Folio)
 *   headline  — the programme format (or title) in the display face; lines rise from behind a clip while
 *               the tracking tightens into place
 *   summary   — the real format description
 *   details   — When / Host / Where rows on hairlines
 *   foot      — free trial day line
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
    sp, u,
    hair: Math.max(1, len(tok.lines?.hairline ?? '0.5px') * 2 * u),
    rule: Math.max(1, len(tok.lines?.rule ?? '1px') * 1.5 * u),
  };
}

const sized = (s: TypeStyle, k: number): TypeStyle => ({ ...s, size: s.size * k, tracking: s.tracking * k });

function lines(ctx: CanvasRenderingContext2D, text: string, s: TypeStyle, w: number) {
  setType(ctx, s);
  return wrap(ctx, text, w);
}

/** Fit a display headline into a height and line budget by stepping its size down. */
function fitDisplay(ctx: CanvasRenderingContext2D, text: string, base: TypeStyle, w: number, maxLines: number, maxH: number) {
  let s = base;
  for (let i = 0; i < 7; i++) {
    const ls = lines(ctx, text, s, w);
    const h = ls.length * s.size * s.leading;
    if (ls.length <= maxLines && h <= maxH) return { s, ls, h };
    s = { ...s, size: s.size * 0.9 };
  }
  const ls = lines(ctx, text, s, w);
  return { s, ls, h: ls.length * s.size * s.leading };
}

/**
 * Headline that rises line by line from behind a clip; tracking tightens from +4% to the token value.
 * Returns the block height.
 */
function risingLines(ctx: CanvasRenderingContext2D, ls: string[], s: TypeStyle, x: number, y: number, color: string, c: Clock, startMs: number, staggerMs: number, durMs: number, easeFn: (t: number) => number) {
  const lh = s.size * s.leading;
  ls.forEach((line, i) => {
    const p = enter(c, startMs + i * staggerMs, durMs, easeFn);
    if (p <= 0) return;
    const top = y + i * lh;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - s.size, top - s.size * 0.12, 100000, lh + s.size * 0.2);
    ctx.clip();
    const loose = s.size * 0.04 * (1 - p);
    setType(ctx, { ...s, tracking: s.tracking + loose });
    ctx.fillStyle = color;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(line, x, top + s.size * 0.82 + (1 - p) * lh * 1.05);
    ctx.restore();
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

function hline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, lw: number, color: string, p = 1) {
  if (p <= 0) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.fillRect(x, y - lw / 2, w * p, lw);
  ctx.restore();
}

// ---------------------------------------------------------------- blocks

function masthead(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, box: { x: number; y: number; w: number }, c: Clock, paper: (x: number) => number) {
  const { tok } = input;
  const h = s.title.size * 0.9;
  const a = enter(c, c.L * 0.02, 700, paper);
  ctx.save();
  ctx.globalAlpha = a;
  if (input.logo.el) {
    const { w: iw, h: ih } = natural(input.logo.el);
    const r = fitRect(iw, ih, box.x, box.y, box.w * 0.4, h, 'contain');
    ctx.drawImage(input.logo.el, box.x, r.y, r.w, r.h);
  } else {
    textLine(ctx, 'LikeBirds', sized(s.title, 0.62), box.x, box.y + h * 0.08, tok.color.ink);
  }
  textLine(ctx, input.text.location.toUpperCase(), s.label, box.x + box.w, box.y + h * 0.3, tok.color['ink-muted'], 'right');
  ctx.restore();
  const ruleY = box.y + h + s.sp(4);
  hline(ctx, box.x, ruleY, box.w, s.hair, tok.color.ink, enter(c, c.L * 0.03, 900, paper));
  return ruleY - box.y;
}

function detailRows(input: PosterInput) {
  const t = input.text;
  const rows: [string, string][] = [['When', t.when], ['Host', t.host], ['Where', t.location]];
  if (t.guests) rows.push(['Guests', t.guests.replace(/^\[placeholder\] /, '[placeholder] ')]);
  return rows;
}

function detailsHeight(s: Styles, input: PosterInput) {
  const rowH = s.body.size * 1.2 + s.sp(4) * 2;
  return detailRows(input).length * rowH;
}

/** When / Host / Where on hairlines; rows rise one after the other. */
function details(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, w: number, c: Clock, startMs: number, paper: (x: number) => number) {
  const { tok } = input;
  const rowH = s.body.size * 1.2 + s.sp(4) * 2;
  const body = sized(s.body, 0.86);
  const labelW = w * 0.24;
  detailRows(input).forEach(([k, v], i) => {
    const p = enter(c, startMs + i * 90, 700, paper);
    const top = y + i * rowH;
    hline(ctx, x, top, w, s.hair, tok.color.rule, p);
    if (p <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, top + s.hair, w, rowH); ctx.clip();
    const dy = (1 - p) * rowH * 0.6;
    textLine(ctx, k.toUpperCase(), s.label, x, top + s.sp(4) + (body.size - s.label.size) * 0.55 + dy, tok.color['ink-muted']);
    textLine(ctx, v, body, x + labelW, top + s.sp(4) + dy, tok.color.ink);
    ctx.restore();
  });
  const end = detailRows(input).length * rowH;
  hline(ctx, x, y + end, w, s.hair, tok.color.rule, enter(c, startMs + detailRows(input).length * 90, 700, paper));
  return end;
}

function summary(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, w: number, c: Clock, startMs: number, paper: (x: number) => number) {
  const body = s.body;
  const ls = lines(ctx, input.text.summary, body, w);
  return risingLines(ctx, ls, body, x, y, input.tok.color.ink, c, startMs, 70, 800, paper);
}

function summaryHeight(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, w: number) {
  return lines(ctx, input.text.summary, s.body, w).length * s.body.size * s.body.leading;
}

function footTop(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, box: { y: number; w: number; h: number }) {
  const body = sized(s.body, 0.78);
  const n = lines(ctx, input.text.trial, body, box.w * 0.62).length;
  return box.y + box.h - (s.label.size * 1.6 + n * body.size * body.leading);
}

function foot(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, box: { x: number; y: number; w: number; h: number }, c: Clock, paper: (x: number) => number) {
  const { tok } = input;
  const body = sized(s.body, 0.78);
  const ls = lines(ctx, input.text.trial, body, box.w * 0.62);
  const lh = body.size * body.leading;
  const blockH = s.label.size * 1.6 + ls.length * lh;
  const top = box.y + box.h - blockH;
  const p = enter(c, c.L * 0.3, 800, paper);
  hline(ctx, box.x, top - s.sp(3), box.w, s.hair, tok.color.rule, enter(c, c.L * 0.27, 800, paper));
  ctx.save();
  ctx.globalAlpha = Math.min(1, p * 1.4);
  textLine(ctx, 'FREE TRIAL DAY', s.label, box.x, top, tok.color.accent);
  ls.forEach((l, i) => textLine(ctx, l, body, box.x, top + s.label.size * 1.6 + i * lh, tok.color.ink));
  ctx.restore();
  return blockH;
}

/** Engraving with the ink-bite (Intaglio) or fully inked; `shift` adds the 8 fps registration jitter. */
function engraving(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, w: number, h: number, step: number, steps: number, shift: [number, number]) {
  const { tok, bird } = input;
  if (!bird?.el) {
    if (step <= 0) return null;
    ctx.save();
    ctx.globalAlpha = Math.min(1, step / steps * 1.5);
    placeholderBox(ctx, tok, x, y, w, h, `${bird?.name || 'bird-…'} · Bewick engraving, drop in Library`, s.u);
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

function credit(ctx: CanvasRenderingContext2D, input: PosterInput, s: Styles, x: number, y: number, w: number, alpha: number) {
  const cr = input.bird?.credit;
  if (!cr || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const small = sized(s.label, 0.78);
  setType(ctx, small);
  const ls = wrap(ctx, cr, w);
  ls.slice(0, 2).forEach((l, i) => textLine(ctx, l, small, x, y + i * small.size * 1.3, input.tok.color['ink-muted']));
  ctx.restore();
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

export function renderPoster(ctx: CanvasRenderingContext2D, input: PosterInput, frame: PosterFrame, tMs: number) {
  const { tok, mode, format, text } = input;
  const box = liveBox(tok, format, frame);
  const s = styles(tok, format, box.trim.w);
  const L = Math.max(1000, input.loopMs);
  const c: Clock = { t: input.reduced ? L * 0.6 : ((tMs % L) + L) % L, L, reduced: !!input.reduced };
  if (!input.reduced && tMs >= L) c.t = 0; // the exported last frame equals the first
  const paper = cubicBezier(tok.motion?.easing?.paper ?? 'cubic-bezier(0.22, 1, 0.36, 1)');
  const headText = text.title ?? text.format;

  ctx.save();
  ctx.fillStyle = tok.color.paper;
  ctx.fillRect(0, 0, frame.w, frame.h);

  const mastH = masthead(ctx, input, s, box, c, paper);
  let y = box.y + mastH + s.sp(7);
  const footBox = { x: box.x, y: box.y, w: box.w, h: box.h };

  if (mode === 'intaglio') {
    const detH = detailsHeight(s, input);
    const sumH = summaryHeight(ctx, input, s, box.w * 0.86);
    const bottom = footTop(ctx, input, s, footBox) - s.sp(8);
    const baseHead = sized(s.display, format === 'post' ? 0.95 : 1.12);
    const head = fitDisplay(ctx, headText, baseHead, box.w, 2, Math.max(baseHead.size, (bottom - y) * 0.42));
    const headLines = head.ls;
    const headH = head.h;
    const textH = headH + s.sp(5) + sumH + s.sp(7) + detH;
    const textTop = bottom - textH;
    const imgH = Math.max(box.h * 0.12, textTop - s.sp(6) - y);
    // Intaglio ink-bite: 18 steps at 12 fps, then it lifts in reverse steps during the exit.
    const pr = presetOf(tok, 'intaglio-ink-bite');
    const steps = Number(tok.motion?.presets?.['intaglio-ink-bite']?.steps ?? 18);
    const start = L * 0.06;
    const stepMs = 1000 / (pr.fps || 12);
    let step = c.reduced ? steps : Math.min(steps, Math.max(0, Math.floor((c.t - start) / stepMs) + 1));
    const ex = exitP(c);
    if (ex > 0) step = Math.min(step, Math.max(0, Math.round(steps * (1 - ex))));
    const printing = !c.reduced && step > 0 && step < steps;
    // 8 fps registration micro-shift while printing.
    const f8 = Math.floor(c.t / 125);
    const shift: [number, number] = printing ? [((f8 * 37) % 5 - 2) * 0.6 * s.u, ((f8 * 53) % 5 - 2) * 0.6 * s.u] : [0, 0];
    const capH = input.bird?.credit ? s.label.size * 2.4 : 0;
    engraving(ctx, input, s, box.x, y, box.w, imgH - capH, step, steps, shift);
    credit(ctx, input, s, box.x, y + imgH - capH + s.sp(2), box.w, step / steps);
    y = textTop;
    y += risingLines(ctx, headLines, head.s, box.x, y, tok.color.ink, c, L * 0.16, 110, 950, paper) + s.sp(5);
    y += summary(ctx, input, s, box.x, y, box.w * 0.86, c, L * 0.24, paper) + s.sp(7);
    details(ctx, input, s, box.x, y, box.w, c, L * 0.3, paper);
    foot(ctx, input, s, footBox, c, paper);
    // Soft angled daylight resting on the sheet.
    windowLight(ctx, tok, 0, 0, frame.w, frame.h, 0.42 + 0.08 * Math.sin((c.t / L) * Math.PI * 2), { strength: 0.55 });
  } else if (mode === 'folio') {
    const sumH = summaryHeight(ctx, input, s, box.w * 0.86);
    const detH = detailsHeight(s, input);
    const bottom = footTop(ctx, input, s, footBox) - s.sp(8);
    y = box.y + mastH + s.sp(4);
    const baseHead = sized(s.display, format === 'post' ? 0.9 : 1.02);
    const head = fitDisplay(ctx, headText, baseHead, box.w, 2, Math.max(baseHead.size, (bottom - y) * 0.4));
    const headLines = head.ls;
    const headH = head.h;
    const textTop = bottom - (headH + s.sp(5) + sumH + s.sp(7) + detH);
    const imgH = Math.max(box.h * 0.14, textTop - s.sp(7) - y);
    // Curtain reveal left to right (architectural, paper easing).
    const cur = enter(c, L * 0.04, 1100, paper);
    ctx.save();
    ctx.beginPath(); ctx.rect(box.trim.x, y, box.trim.w * cur, imgH); ctx.clip();
    if (input.photo) photo(ctx, input, s, box.trim.x, y, box.trim.w, imgH);
    else {
      ctx.fillStyle = tok.color['paper-alt'];
      ctx.fillRect(box.trim.x, y, box.trim.w, imgH);
      engraving(ctx, input, s, box.x + box.w * 0.1, y + imgH * 0.08, box.w * 0.8, imgH * 0.84, 1, 1, [0, 0]);
    }
    ctx.restore();
    y = textTop;
    y += risingLines(ctx, headLines, head.s, box.x, y, tok.color.ink, c, L * 0.14, 110, 950, paper) + s.sp(5);
    y += summary(ctx, input, s, box.x, y, box.w * 0.86, c, L * 0.22, paper) + s.sp(7);
    details(ctx, input, s, box.x, y, box.w, c, L * 0.28, paper);
    foot(ctx, input, s, footBox, c, paper);
    // Exit: a vertical book-page wipe in paper colour, top to bottom.
    const ex = exitP(c);
    if (ex > 0) {
      const e = cubicBezier('cubic-bezier(0.65, 0, 0.35, 1)')(ex);
      ctx.fillStyle = tok.color.paper;
      ctx.fillRect(0, 0, frame.w, frame.h * e);
      hline(ctx, 0, frame.h * e, frame.w, s.rule, tok.color.ink, e < 1 ? 1 : 0);
    }
  } else {
    // Lamp: type-led. A huge headline, the bird perched small, window-mullion light drifting across.
    const sumH = summaryHeight(ctx, input, s, box.w * 0.8);
    const detH = detailsHeight(s, input);
    const bottom = footTop(ctx, input, s, box) - s.sp(8);
    const baseHead = sized(s.display, format === 'post' ? 1.25 : 1.6);
    const head = fitDisplay(ctx, headText, baseHead, box.w, 3, Math.max(baseHead.size, (bottom - y) * 0.6));
    const headLines = head.ls;
    const headH = head.h;
    const blockH = headH + s.sp(6) + sumH + s.sp(7) + detH;
    let ty = Math.max(y + box.h * 0.12, bottom - blockH);
    // 2.5D parallax: the bird drifts a little faster than the type.
    const drift = (c.t / L) * 2 - 1;
    const birdW = box.w * 0.5, birdH = Math.min(box.h * 0.3, ty - y - s.sp(6));
    if (birdH > s.sp(8)) {
      ctx.save();
      const a = enter(c, L * 0.08, 900, paper);
      ctx.globalAlpha = a;
      engraving(ctx, input, s, box.x + box.w - birdW + drift * 14 * s.u, y + drift * -8 * s.u, birdW, birdH, a > 0 ? 1 : 0, 1, [0, 0]);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(drift * 5 * s.u, 0);
    ty += risingLines(ctx, headLines, head.s, box.x, ty, tok.color.ink, c, L * 0.1, 120, 1000, paper) + s.sp(6);
    ctx.restore();
    ty += summary(ctx, input, s, box.x, ty, box.w * 0.8, c, L * 0.2, paper) + s.sp(7);
    details(ctx, input, s, box.x, ty, box.w, c, L * 0.26, paper);
    foot(ctx, input, s, footBox, c, paper);
    const p = c.reduced ? 0.45 : c.t / L;
    windowLight(ctx, tok, 0, 0, frame.w, frame.h, p, { strength: 1 });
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
