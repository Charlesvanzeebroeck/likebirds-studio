/**
 * Tool 2 Pitch Teaser: canvas renderer (1920 x 1080, 5 s).
 * Composition: one line of display type under a hairline rule, the engraved Bewick bird
 * perched on the rule (Perch & Snap: 3 discrete 8 fps hop frames, pause, one crisp head tilt),
 * window daylight drifting across the sheet. No floorplan, no logo, no extra labels.
 */
import {
  type Tok, type Img, typeStyle, setType, placeholderBox, natural, fitRect, beat, ease, len, windowLight, inkBite,
} from './render-kit';

export const TEASER_MS = 5000;
export const BEATS = ['daylight', 'rule', 'welcome', 'bird'] as const;
export type BeatId = (typeof BEATS)[number];
export type Beats = Record<BeatId, { start: number; dur: number }>;

export const BEAT_LABELS: Record<BeatId, string> = {
  daylight: 'Daylight Drift', rule: 'Rule', welcome: 'Welcome line', bird: 'Perch & Snap bird',
};

/** Default timing (ms). */
export function defaultBeats(_tok: Tok): Beats {
  return {
    daylight: { start: 0, dur: 5000 },
    rule: { start: 300, dur: 900 },
    welcome: { start: 700, dur: 1100 },
    bird: { start: 1500, dur: 1300 },
  };
}

export type TeaserInput = {
  tok: Tok;
  welcome: string;
  bird: Img;
  beats: Beats;
  reduced?: boolean;
};

function layout(tok: Tok) {
  const f = tok.formats.wide;
  const W = f.width, H = f.height;
  const live = { x: f.safeSide, y: f.safeTop, w: W - 2 * f.safeSide, h: H - f.safeTop - f.safeBottom };
  const gap = len(tok.space?.scale?.['8']) || 64;
  return { W, H, live, gap };
}

const EXIT_START = 4300, EXIT_END = 5000;

export function renderTeaser(ctx: CanvasRenderingContext2D, input: TeaserInput, tMs: number) {
  const { tok, beats } = input;
  const t = input.reduced ? 4000 : ((tMs % TEASER_MS) + TEASER_MS) % TEASER_MS;
  const L = layout(tok);
  const paper = ease(tok, 'paper');
  const b = (id: BeatId) => beat(t, beats[id].start, beats[id].dur);

  ctx.save();
  ctx.fillStyle = tok.color.paper;
  ctx.fillRect(0, 0, L.W, L.H);

  // 1 daylight drifting across the sheet
  const dp = input.reduced ? 0.5 : b('daylight');
  if ((dp > 0 && dp < 1) || input.reduced) {
    const fade = input.reduced ? 1 : Math.min(1, dp * 5, (1 - dp) * 5);
    windowLight(ctx, tok, 0, 0, L.W, L.H, 0.15 + dp * 0.7, { strength: fade * 1.2, cols: 3, rows: 3 });
  }

  // 2 hairline rule across the live width
  const ruleY = L.live.y + L.live.h * 0.58;
  const hair = Math.max(1, (len(tok.lines?.hairline) || 0.5) * 2);
  const rp = input.reduced ? 1 : paper(b('rule'));
  if (rp > 0) {
    ctx.fillStyle = tok.color.ink;
    ctx.fillRect(L.live.x, ruleY - hair / 2, L.live.w * rp, hair);
  }

  // 3 the welcome line: one line, sized to fit the width, masking up from behind the rule
  let disp = typeStyle(tok, 'social', 'display');
  disp = { ...disp, size: disp.size * 1.18, tracking: disp.tracking * 1.18 };
  setType(ctx, disp);
  const measured = ctx.measureText(input.welcome).width;
  if (measured > L.live.w) disp = { ...disp, size: disp.size * (L.live.w / measured) };
  setType(ctx, disp);
  const lh = disp.size * disp.leading;
  const textTop = ruleY + L.gap * 0.55;
  const wp = input.reduced ? 1 : paper(b('welcome'));
  if (wp > 0) {
    const lpz = input.reduced ? 1 : paper(beat(t, beats.welcome.start, beats.welcome.dur));
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.live.x - 20, textTop - disp.size * 0.1, L.live.w + 40, lh + disp.size * 0.15);
    ctx.clip();
    setType(ctx, { ...disp, tracking: disp.tracking + disp.size * 0.04 * (1 - lpz) });
    ctx.fillStyle = tok.color.ink;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(input.welcome, L.live.x, textTop + disp.size * 0.82 + (1 - lpz) * lh);
    ctx.restore();
  }

  // 4 Perch & Snap: 3 discrete hop frames (8 fps) onto the rule, pause, one crisp head tilt
  const birdH = L.live.h * 0.28;
  const birdW = birdH * 1.1;
  const restX = L.live.x + L.live.w - birdW;
  const restY = ruleY - birdH;
  const bt = t - beats.bird.start;
  if (input.reduced || bt >= 0) {
    const frameMs = 125; // 8 fps
    const hop = [
      { dx: birdW * 1.05, dy: -birdH * 0.34, rot: -0.05 },
      { dx: birdW * 0.45, dy: -birdH * 0.2, rot: -0.02 },
      { dx: 0, dy: 0, rot: 0 },
    ];
    let pose = hop[2];
    let rot = 0;
    if (!input.reduced) {
      const f = Math.floor(bt / frameMs);
      if (f < hop.length) pose = hop[f];
      const tiltAt = Math.round((beats.bird.dur * 0.55) / frameMs);
      if (f >= tiltAt && f < tiltAt + 2) rot = -0.12;
    }
    const x = restX + pose.dx, y = restY + pose.dy;
    ctx.save();
    ctx.translate(x + birdW / 2, y + birdH); // pivot at the feet
    ctx.rotate(pose.rot + rot);
    ctx.translate(-(x + birdW / 2), -(y + birdH));
    if (input.bird.el) {
      const { w, h } = natural(input.bird.el);
      const r = fitRect(w, h, x, y, birdW, birdH, 'contain');
      const sc = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
      const pw = Math.min(r.w * sc, 1600);
      const ink = inkBite(input.bird.el, pw, pw * (r.h / r.w), tok.imageTreatment?.inkThreshold ?? 0.55, tok.imageTreatment?.inkColor ?? tok.color.ink, 1, 1);
      ctx.drawImage(ink, r.x, y + birdH - r.h, r.w, r.h);
    } else {
      placeholderBox(ctx, tok, x, y, birdW, birdH, input.bird.name || 'bird-…');
    }
    ctx.restore();
  }

  // 5 settle to paper for a seamless loop
  if (!input.reduced && t > EXIT_START) {
    const e = ease(tok, 'ink')(Math.min(1, (t - EXIT_START) / (EXIT_END - EXIT_START - 100)));
    ctx.globalAlpha = e;
    ctx.fillStyle = tok.color.paper;
    ctx.fillRect(0, 0, L.W, L.H);
  }
  ctx.restore();
}
