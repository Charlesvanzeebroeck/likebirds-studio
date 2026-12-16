/**
 * Tool 2 Pitch Teaser: pure canvas renderer (1920 x 1080, 5 s).
 *
 * Beats (start / duration in ms, defaults from motion tokens):
 *   floorplan  draw-in of floorplan-ground (SVG strokes via dash offset; raster = wipe; missing = labelled frame)
 *   daylight   Daylight Drift light band crossing the frame
 *   rule       a rule drawing across
 *   welcome    the welcome line (copy 'baseline' or one of its alternatives)
 *   bird       Perch & Snap: stepped drop-in onto the rule with the snap easing overshoot
 *   logo       logo-wordmark end frame
 */
import {
  type Tok, type Img, typeStyle, setType, wrap, placeholderBox, natural, fitRect, presetOf, beat, stepped, daylight, ease, len, ms,
} from './render-kit';

export const TEASER_MS = 5000;
export const BEATS = ['floorplan', 'daylight', 'rule', 'welcome', 'bird', 'logo'] as const;
export type BeatId = (typeof BEATS)[number];
export type Beats = Record<BeatId, { start: number; dur: number }>;

export const BEAT_LABELS: Record<BeatId, string> = {
  floorplan: 'Floorplan draw-in', daylight: 'Daylight Drift', rule: 'Rule', welcome: 'Welcome line', bird: 'Perch & Snap bird', logo: 'Logo',
};

/** Default timing from the motion tokens (durations + presets); starts follow the choreography order. */
export function defaultBeats(tok: Tok): Beats {
  const d = tok.motion?.duration ?? {};
  const floor = ms(d.floorplan), reveal = ms(d.reveal), slip = ms(d.slip);
  const perch = presetOf(tok, 'perch-and-snap').durationMs;
  const rule = { start: Math.round(floor * 0.5), dur: reveal };
  const welcome = { start: rule.start + Math.round(reveal * 0.6), dur: reveal };
  const bird = { start: welcome.start + reveal, dur: perch };
  const logo = { start: Math.min(TEASER_MS - slip, bird.start + perch + Math.round(slip / 2)), dur: slip };
  return {
    floorplan: { start: 0, dur: floor },
    // Daylight Drift is a 20 s move; across a 5 s teaser it runs the whole length.
    daylight: { start: 0, dur: TEASER_MS },
    rule, welcome, bird, logo,
  };
}

export type FloorPath = { path: Path2D; len: number; m: DOMMatrix; width: number };
export type Floorplan = { img: Img; vector: { w: number; h: number; paths: FloorPath[] } | null };

export type TeaserInput = {
  tok: Tok;
  welcome: string;
  bird: Img;
  logo: Img;
  floorplan: Floorplan;
  beats: Beats;
  reduced?: boolean;
};

const SHAPES = 'path,line,polyline,polygon,rect,circle,ellipse';

function shapeToD(el: Element): string | null {
  const n = (a: string) => parseFloat(el.getAttribute(a) ?? '0') || 0;
  switch (el.tagName.toLowerCase()) {
    case 'path': return el.getAttribute('d');
    case 'line': return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    case 'polyline': case 'polygon': {
      const pts = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
      if (pts.length < 4) return null;
      let d = `M${pts[0]} ${pts[1]}`;
      for (let i = 2; i + 1 < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`;
      return el.tagName.toLowerCase() === 'polygon' ? d + 'Z' : d;
    }
    case 'rect': { const x = n('x'), y = n('y'), w = n('width'), h = n('height'); return `M${x} ${y}h${w}v${h}h${-w}Z`; }
    case 'circle': { const cx = n('cx'), cy = n('cy'), r = n('r'); return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; }
    case 'ellipse': { const cx = n('cx'), cy = n('cy'), rx = n('rx'), ry = n('ry'); return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`; }
  }
  return null;
}

/** Parse an SVG floorplan into strokable paths with their lengths (needs the DOM for lengths and transforms). */
export async function parseFloorplanSvg(url: string): Promise<Floorplan['vector']> {
  const txt = await (await fetch(url)).text();
  const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
  const src = doc.documentElement;
  if (src.tagName.toLowerCase() !== 'svg') return null;
  const svg = document.importNode(src, true) as unknown as SVGSVGElement;
  const vb = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const w = vb.length === 4 ? vb[2] : parseFloat(svg.getAttribute('width') ?? '1000') || 1000;
  const h = vb.length === 4 ? vb[3] : parseFloat(svg.getAttribute('height') ?? '1000') || 1000;
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  host.appendChild(svg);
  document.body.appendChild(host);
  try {
    const root = svg.getScreenCTM();
    if (!root) return null;
    const inv = root.inverse();
    const paths: FloorPath[] = [];
    for (const el of svg.querySelectorAll<SVGGeometryElement>(SHAPES)) {
      if (el.closest('defs,clipPath,mask,symbol,marker,pattern')) continue;
      const d = shapeToD(el);
      const sc = el.getScreenCTM();
      if (!d || !sc) continue;
      const l = el.getTotalLength();
      if (!(l > 0)) continue;
      const sw = parseFloat(getComputedStyle(el).strokeWidth);
      paths.push({ path: new Path2D(d), len: l, m: inv.multiply(sc), width: Number.isFinite(sw) && sw > 0 ? sw : 0 });
    }
    return { w, h, paths };
  } finally {
    host.remove();
  }
}

function layout(tok: Tok) {
  const f = tok.formats.wide;
  const W = f.width, H = f.height;
  const live = { x: f.safeSide, y: f.safeTop, w: W - 2 * f.safeSide, h: H - f.safeTop - f.safeBottom };
  const gap = len(tok.space?.scale?.['8']);
  const plan = { x: live.x, y: live.y, w: live.w * 0.5 - gap / 2, h: live.h };
  const col = { x: live.x + live.w * 0.5 + gap / 2, y: live.y, w: live.w * 0.5 - gap / 2, h: live.h };
  return { W, H, live, plan, col, gap };
}

function drawFloorplan(ctx: CanvasRenderingContext2D, tok: Tok, fp: Floorplan, box: { x: number; y: number; w: number; h: number }, p: number) {
  const ink = tok.color.ink;
  const wall = len(tok.lines?.floorplan?.wall) || 2;
  const e = ease(tok, 'paper');
  if (fp.vector && fp.vector.paths.length) {
    const { w, h, paths } = fp.vector;
    const r = fitRect(w, h, box.x, box.y, box.w, box.h, 'contain');
    const s = r.w / w;
    const n = paths.length;
    const spread = n > 1 ? 0.5 : 0;
    ctx.save();
    ctx.translate(r.x, r.y); ctx.scale(s, s);
    ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    paths.forEach((fpth, i) => {
      const lp = e(Math.min(1, Math.max(0, (p - (i / n) * spread) / (1 - spread))));
      if (lp <= 0) return;
      ctx.save();
      const m = fpth.m;
      ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      const k = Math.hypot(m.a, m.b) * s || 1;
      ctx.lineWidth = Math.max(fpth.width || wall / s, 1 / k);
      ctx.setLineDash([fpth.len, fpth.len]);
      ctx.lineDashOffset = fpth.len * (1 - lp);
      ctx.stroke(fpth.path);
      ctx.restore();
    });
    ctx.restore();
    return;
  }
  if (fp.img.el) {
    // Raster floorplan: wipe from left to right.
    const { w, h } = natural(fp.img.el);
    const r = fitRect(w, h, box.x, box.y, box.w, box.h, 'contain');
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w * e(p), r.h); ctx.clip();
    ctx.drawImage(fp.img.el, r.x, r.y, r.w, r.h);
    ctx.restore();
    return;
  }
  // Missing: a labelled frame outline drawn in (not a fake floorplan).
  const per = 2 * (box.w + box.h);
  ctx.save();
  ctx.strokeStyle = tok.color.rule;
  ctx.lineWidth = wall;
  ctx.setLineDash([per, per]);
  ctx.lineDashOffset = per * (1 - e(p));
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  ctx.setLineDash([]);
  ctx.globalAlpha = Math.min(1, p * 2);
  ctx.font = `500 24px ${tok.type?.family?.mono || 'monospace'}`;
  (ctx as any).letterSpacing = '0px';
  ctx.fillStyle = tok.color['ink-muted'];
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('[placeholder] floorplan-ground', box.x + box.w / 2, box.y + box.h / 2);
  ctx.restore();
}

export function renderTeaser(ctx: CanvasRenderingContext2D, input: TeaserInput, tMs: number) {
  const { tok, beats } = input;
  const t = input.reduced ? TEASER_MS : tMs;
  const L = layout(tok);
  const paper = ease(tok, 'paper');
  const b = (id: BeatId) => beat(t, beats[id].start, beats[id].dur);

  ctx.save();
  ctx.fillStyle = tok.color.paper;
  ctx.fillRect(0, 0, L.W, L.H);

  // 1 floorplan
  drawFloorplan(ctx, tok, input.floorplan, L.plan, b('floorplan'));

  // welcome line, set from the bottom of the right column upwards
  const disp = typeStyle(tok, 'social', 'display');
  setType(ctx, disp);
  const lines = wrap(ctx, input.welcome, L.col.w);
  const lh = disp.size * disp.leading;
  const birdH = L.H * 0.26;
  const logoH = typeStyle(tok, 'social', 'label').size * 2.4;
  const ruleY = L.live.y + L.live.h - logoH - L.gap;
  const textTop = ruleY - birdH - L.gap / 2 - lines.length * lh;

  // 2 welcome
  const wp = paper(b('welcome'));
  if (wp > 0) {
    ctx.save();
    ctx.globalAlpha = wp;
    const dy = input.reduced ? 0 : (1 - wp) * disp.size * 0.3;
    ctx.fillStyle = tok.color.ink;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    lines.forEach((l, i) => ctx.fillText(l, L.col.x, textTop + disp.size * 0.8 + i * lh + dy));
    ctx.restore();
  }

  // 3 rule drawing across the column
  const rp = paper(b('rule'));
  if (rp > 0) {
    ctx.save();
    ctx.strokeStyle = tok.color.ink;
    ctx.lineWidth = len(tok.lines?.['rule-strong']) || 2;
    ctx.beginPath(); ctx.moveTo(L.col.x, ruleY); ctx.lineTo(L.col.x + L.col.w * rp, ruleY); ctx.stroke();
    ctx.restore();
  }

  // 4 Perch & Snap bird: stepped drop onto the rule, snap easing overshoots then settles
  const perch = presetOf(tok, 'perch-and-snap');
  const bp = b('bird');
  if (bp > 0) {
    const q = input.reduced ? 1 : stepped(bp, perch.fps, beats.bird.dur);
    const k = input.reduced ? 1 : perch.ease(q);
    const bw = birdH, bx = L.col.x + L.col.w - bw;
    const restY = ruleY - birdH;
    const y = restY - (1 - k) * (restY + birdH);
    ctx.save();
    if (input.bird.el) {
      const { w, h } = natural(input.bird.el);
      const r = fitRect(w, h, bx, y, bw, birdH, 'contain');
      ctx.drawImage(input.bird.el, r.x, y + birdH - r.h, r.w, r.h); // feet on the rule
    } else {
      placeholderBox(ctx, tok, bx, y, bw, birdH, input.bird.name || 'bird-…');
    }
    ctx.restore();
  }

  // 5 logo end frame
  const lp = paper(b('logo'));
  if (lp > 0) {
    ctx.save();
    ctx.globalAlpha = lp;
    const lw = L.col.w * 0.5, ly = L.live.y + L.live.h - logoH, lx = L.col.x + L.col.w - lw;
    if (input.logo.el) {
      const { w, h } = natural(input.logo.el);
      const r = fitRect(w, h, lx, ly, lw, logoH, 'contain');
      ctx.drawImage(input.logo.el, lx + lw - r.w, r.y, r.w, r.h);
    } else {
      placeholderBox(ctx, tok, lx, ly, lw, logoH, 'logo-wordmark');
    }
    ctx.restore();
  }

  // 6 daylight over everything
  const dp = b('daylight');
  if (dp > 0 && dp < 1 && !input.reduced) daylight(ctx, tok, 0, 0, L.W, L.H, dp);
  else if (input.reduced) daylight(ctx, tok, 0, 0, L.W, L.H, 0.4);
  ctx.restore();
}
