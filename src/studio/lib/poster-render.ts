/**
 * Tool 1 Living Talk Poster: pure canvas renderer.
 *
 * `renderPoster(ctx, input, frame, tMs)` draws one frame in output pixels (the caller scales the context for the
 * preview). Modes are layout + motion families, neutral until Charles's poster layout arrives:
 *   - Intaglio: engraving-led. The bird is revealed with the Intaglio Ink-Bite move (luma threshold sweeps from
 *     light to dark on stepped frames at the preset fps, in imageTreatment.inkColor).
 *   - Folio: photo-led. Photo in a ruled frame; the info card comes out of its slip (Library-Slip Pull).
 *   - Lamp: type-led. Daylight Drift: a soft light band crosses the poster over the loop.
 * Every value (colour, type, space, motion) comes from the resolved tokens.
 */
import {
  type Tok, type Img, type TypeStyle, typeStyle, setType, textBlock, measureBlock, drawImageOr, placeholderBox,
  inkFrame, natural, fitRect, presetOf, beat, stepped, daylight, len,
} from './render-kit';

export type PosterMode = 'intaglio' | 'folio' | 'lamp';
export type PosterFormat = 'story' | 'post' | 'a3';

export const MODES: { id: PosterMode; label: string; preset: string; uses: string }[] = [
  { id: 'intaglio', label: 'Intaglio', preset: 'intaglio-ink-bite', uses: 'engraving' },
  { id: 'folio', label: 'Folio', preset: 'library-slip-pull', uses: 'photo' },
  { id: 'lamp', label: 'Lamp', preset: 'daylight-drift', uses: 'type' },
];

export type PosterText = {
  format: string;          // programme format label, e.g. "Let's talk about"
  title: string | null;    // only when it differs from the format
  summary: string;
  when: string;            // "Fri 12 Feb · 12:30" or "[placeholder] date · [placeholder] time"
  host: string;
  location: string;
  guests: string | null;   // "Guests welcome" when openToExternals
  trial: string;           // copy 'trial-day'
};

export type PosterInput = {
  tok: Tok;
  mode: PosterMode;
  format: PosterFormat;
  text: PosterText;
  bird: Img | null;        // null = none picked
  photo: Img | null;
  logo: Img;
  loopMs: number;
  reduced?: boolean;       // reduced motion: every move is in its end state
};

/** Region drawn: full canvas w x h; the trim area is inset by `bleed` on every side (A3 PDF only). */
export type PosterFrame = { w: number; h: number; bleed: number };

/** Box of the live area inside the trim, from format tokens. */
export function liveBox(tok: Tok, format: PosterFormat, frame: PosterFrame) {
  const f = tok.formats[format];
  const tx = frame.bleed, ty = frame.bleed, tw = frame.w - 2 * frame.bleed, th = frame.h - 2 * frame.bleed;
  if (format === 'a3') {
    const m = len(`${f.marginMm}mm`, { dpi: f.dpi });
    return { trim: { x: tx, y: ty, w: tw, h: th }, x: tx + m, y: ty + m, w: tw - 2 * m, h: th - 2 * m };
  }
  return { trim: { x: tx, y: ty, w: tw, h: th }, x: tx + f.safeSide, y: ty + f.safeTop, w: tw - 2 * f.safeSide, h: th - f.safeTop - f.safeBottom };
}

function styles(tok: Tok, format: PosterFormat) {
  const print = format === 'a3';
  const scale = print ? 'print' : 'social';
  const dpi = tok.formats.a3?.dpi ?? 300;
  const ts = (role: string, face?: 'display' | 'text') => typeStyle(tok, scale, role, { dpi, face });
  // Space tokens are web px; on A3 they scale with the page width relative to the 1080 px social width.
  const u = print ? tok.formats.a3.width / tok.formats.post.width : 1;
  const sp = (k: string | number) => len(tok.space?.scale?.[k]) * u;
  return { display: ts('display'), title: ts('title'), body: ts('body', 'text'), label: ts('label', 'text'), sp, u };
}

function textHeight(ctx: CanvasRenderingContext2D, s: ReturnType<typeof styles>, text: PosterText, head: TypeStyle, w: number) {
  let h = 0;
  if (text.title) h += measureBlock(ctx, text.format, s.label, w) + s.sp(4);
  h += measureBlock(ctx, text.title ?? text.format, head, w) + s.sp(6);
  h += measureBlock(ctx, text.summary, s.body, w) + s.sp(6);
  h += detailsHeight(ctx, s, text, w);
  return h;
}

function detailLines(text: PosterText) {
  return [text.when, text.host, text.location, text.guests].filter(Boolean) as string[];
}

function detailsHeight(ctx: CanvasRenderingContext2D, s: ReturnType<typeof styles>, text: PosterText, w: number) {
  return detailLines(text).reduce((acc, l) => acc + measureBlock(ctx, l, s.body, w), 0);
}

/** Headline, summary and details stacked from (x, y). Returns the bottom y. */
function drawInfo(ctx: CanvasRenderingContext2D, tok: Tok, s: ReturnType<typeof styles>, text: PosterText, head: TypeStyle, x: number, y: number, w: number) {
  const ink = tok.color.ink, muted = tok.color['ink-muted'];
  if (text.title) { y += textBlock(ctx, text.format, s.label, x, y, w, muted) + s.sp(4); }
  y += textBlock(ctx, text.title ?? text.format, head, x, y, w, ink) + s.sp(6);
  y += textBlock(ctx, text.summary, s.body, x, y, w, ink) + s.sp(6);
  for (const l of detailLines(text)) y += textBlock(ctx, l, s.body, x, y, w, muted);
  return y;
}

/** Bottom row: trial-day line on the left, logo wordmark on the right. Returns its height. */
function footHeight(ctx: CanvasRenderingContext2D, s: ReturnType<typeof styles>, text: PosterText, w: number) {
  const logoH = s.label.size * 2.4;
  return Math.max(logoH, measureBlock(ctx, text.trial, s.label, w * 0.55));
}

function drawFoot(ctx: CanvasRenderingContext2D, tok: Tok, s: ReturnType<typeof styles>, input: PosterInput, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.strokeStyle = tok.color.rule;
  ctx.lineWidth = Math.max(1, len(tok.lines?.rule) * s.u);
  ctx.beginPath(); ctx.moveTo(x, y - s.sp(5)); ctx.lineTo(x + w, y - s.sp(5)); ctx.stroke();
  ctx.restore();
  textBlock(ctx, input.text.trial, s.label, x, y, w * 0.55, tok.color['ink-muted']);
  const lw = w * 0.36, lh = s.label.size * 2.4;
  const lx = x + w - lw, ly = y + h - lh;
  if (input.logo.el) {
    const { w: iw, h: ih } = natural(input.logo.el);
    const r = fitRect(iw, ih, lx, ly, lw, lh, 'contain');
    ctx.drawImage(input.logo.el, lx + lw - r.w, r.y, r.w, r.h); // right-aligned
  } else {
    placeholderBox(ctx, tok, lx, ly, lw, lh, 'logo-wordmark', s.u);
  }
}

/** Draw the bird engraving inked to threshold `ink` (0..1 of the token inkThreshold). */
function drawBird(ctx: CanvasRenderingContext2D, tok: Tok, bird: Img | null, x: number, y: number, w: number, h: number, ink: number, u: number) {
  if (!bird || !bird.el) { placeholderBox(ctx, tok, x, y, w, h, bird?.name || 'bird-…', u); return; }
  const { w: iw, h: ih } = natural(bird.el);
  const r = fitRect(iw, ih, x, y, w, h, 'contain');
  if (ink <= 0) return;
  const it = tok.imageTreatment ?? {};
  const thr = (it.inkThreshold ?? 0.5) * ink;
  // Work at the drawn pixel size (incl. the context scale) so stills stay sharp and the preview stays fast.
  const m = ctx.getTransform();
  const sx = Math.hypot(m.a, m.b) || 1;
  const pw = Math.min(r.w * sx, 3200);
  const frame = inkFrame(bird.el, pw, pw * (r.h / r.w), thr, it.inkColor ?? tok.color.ink);
  ctx.drawImage(frame, r.x, r.y, r.w, r.h);
}

export function renderPoster(ctx: CanvasRenderingContext2D, input: PosterInput, frame: PosterFrame, tMs: number) {
  const { tok, mode, format, text } = input;
  const s = styles(tok, format);
  const box = liveBox(tok, format, frame);
  const loop = Math.max(1, input.loopMs);
  const t = input.reduced ? loop : Math.min(tMs, loop);

  ctx.save();
  ctx.fillStyle = tok.color.paper;
  ctx.fillRect(0, 0, frame.w, frame.h);

  const footH = footHeight(ctx, s, text, box.w);
  const footY = box.y + box.h - footH;
  const contentBottom = footY - s.sp(7);

  if (mode === 'intaglio') {
    const head = s.title;
    const infoH = textHeight(ctx, s, text, head, box.w);
    const imgH = Math.max(box.h * 0.2, contentBottom - box.y - infoH - s.sp(7));
    const p = presetOf(tok, 'intaglio-ink-bite');
    const start = loop * 0.05;
    const prog = input.reduced ? 1 : stepped(beat(t, start, p.durationMs), p.fps, p.durationMs);
    drawBird(ctx, tok, input.bird, box.x, box.y, box.w, imgH, p.ease(prog), s.u);
    drawInfo(ctx, tok, s, text, head, box.x, box.y + imgH + s.sp(7), box.w);
  } else if (mode === 'folio') {
    const head = s.title;
    const pad = s.sp(6);
    const cardH = textHeight(ctx, s, text, head, box.w - 2 * pad) + 2 * pad;
    const cardY = contentBottom - cardH;
    const photoH = Math.max(box.h * 0.2, cardY - box.y - s.sp(6));
    // Photo in a ruled frame.
    drawImageOr(ctx, tok, input.photo, box.x, box.y, box.w, photoH, 'cover', 'photo-…', { photo: true, unit: s.u });
    ctx.save();
    ctx.strokeStyle = tok.color.ink;
    ctx.lineWidth = Math.max(1, len(tok.lines?.rule) * s.u);
    ctx.strokeRect(box.x, box.y, box.w, photoH);
    ctx.restore();
    // Info card, pulled out of its slip: it rises from below the slip edge (the card's final bottom).
    const p = presetOf(tok, 'library-slip-pull');
    const start = loop * 0.07;
    const raw = beat(t, start, p.durationMs);
    ctx.save();
    if (input.reduced) {
      ctx.globalAlpha = 1;
    } else {
      const e = p.ease(raw);
      ctx.beginPath(); ctx.rect(0, 0, frame.w, cardY + cardH); ctx.clip();
      ctx.translate(0, (1 - e) * (cardH + s.sp(2)));
    }
    ctx.fillStyle = tok.color['paper-alt'];
    ctx.fillRect(box.x, cardY, box.w, cardH);
    drawInfo(ctx, tok, s, text, head, box.x + pad, cardY + pad, box.w - 2 * pad);
    ctx.restore();
  } else {
    const head = s.display;
    let y = box.y;
    const infoH = textHeight(ctx, s, text, head, box.w);
    const spare = contentBottom - box.y - infoH;
    if (input.photo && spare > box.h * 0.18) {
      const ph = Math.min(spare - s.sp(7), box.w * 0.62);
      drawImageOr(ctx, tok, input.photo, box.x, y, box.w, ph, 'cover', 'photo-…', { photo: true, unit: s.u });
      y += ph + s.sp(7);
    }
    drawInfo(ctx, tok, s, text, head, box.x, y, box.w);
  }

  drawFoot(ctx, tok, s, input, box.x, footY, box.w, footH);

  if (mode === 'lamp') {
    // Daylight Drift over the whole sheet (incl. bleed). Loops seamlessly: the band starts and ends off the sheet.
    const p = input.reduced ? 0.4 : (t % loop) / loop;
    daylight(ctx, tok, 0, 0, frame.w, frame.h, p);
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
  const lw = 2 * unit;
  if (o.safe && format !== 'a3') {
    const f = tok.formats[format];
    ctx.fillStyle = 'rgba(220, 0, 90, 0.12)';
    ctx.fillRect(0, 0, frame.w, f.safeTop);
    ctx.fillRect(0, frame.h - f.safeBottom, frame.w, f.safeBottom);
    ctx.fillRect(0, f.safeTop, f.safeSide, frame.h - f.safeTop - f.safeBottom);
    ctx.fillRect(frame.w - f.safeSide, f.safeTop, f.safeSide, frame.h - f.safeTop - f.safeBottom);
    ctx.strokeStyle = 'rgba(220, 0, 90, 0.7)'; ctx.lineWidth = lw; ctx.setLineDash([12 * unit, 8 * unit]);
    ctx.strokeRect(box.x, box.y, box.w, box.h);
  }
  if (o.bleed && format === 'a3') {
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(0, 140, 220, 0.9)'; ctx.lineWidth = lw;
    ctx.strokeRect(box.trim.x, box.trim.y, box.trim.w, box.trim.h);       // trim
    ctx.setLineDash([12 * unit, 8 * unit]);
    ctx.strokeStyle = 'rgba(220, 0, 90, 0.7)';
    ctx.strokeRect(box.x, box.y, box.w, box.h);                            // margin
    if (frame.bleed > 0) {
      ctx.fillStyle = 'rgba(0, 140, 220, 0.12)';
      ctx.fillRect(0, 0, frame.w, frame.bleed); ctx.fillRect(0, frame.h - frame.bleed, frame.w, frame.bleed);
      ctx.fillRect(0, frame.bleed, frame.bleed, frame.h - 2 * frame.bleed); ctx.fillRect(frame.w - frame.bleed, frame.bleed, frame.bleed, frame.h - 2 * frame.bleed);
    }
  }
  ctx.restore();
}

export { setType };
