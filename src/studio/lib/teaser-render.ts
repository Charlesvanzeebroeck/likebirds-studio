/**
 * Tool 2 Pitch Teaser: canvas renderer (1920 x 1080, 5 s), choreography from the motion spec:
 *   0.0–1.8 s  floorplan strokes draw in (60 fps, paper friction). No floorplan yet: a clean architectural
 *              structural grid (bays, column marks) stands in, labelled [placeholder].
 *   0.8–4.5 s  warm angled afternoon window light drifts across the plan (window mullions)
 *   1.6–2.6 s  hairline rule draws in; the welcome line masks up in the display face
 *   2.2–3.4 s  Perch & Snap: the engraved bird hops onto the hairline in 3 discrete 8 fps frames,
 *              pauses, then one crisp head tilt. No bounce, no flying.
 *   4.3–5.0 s  clean settle to paper so the deck loop is seamless
 */
import {
  type Tok, type Img, typeStyle, setType, wrap, placeholderBox, natural, fitRect, beat, ease, len, windowLight, inkBite,
} from './render-kit';

export const TEASER_MS = 5000;
export const BEATS = ['floorplan', 'daylight', 'rule', 'welcome', 'bird', 'logo'] as const;
export type BeatId = (typeof BEATS)[number];
export type Beats = Record<BeatId, { start: number; dur: number }>;

export const BEAT_LABELS: Record<BeatId, string> = {
  floorplan: 'Floorplan draw-in', daylight: 'Daylight Drift', rule: 'Rule', welcome: 'Welcome line', bird: 'Perch & Snap bird', logo: 'Logo',
};

/** Default timing: the spec's choreography (ms). */
export function defaultBeats(_tok: Tok): Beats {
  return {
    floorplan: { start: 0, dur: 1800 },
    daylight: { start: 800, dur: 3700 },
    rule: { start: 1600, dur: 1000 },
    welcome: { start: 1700, dur: 950 },
    bird: { start: 2200, dur: 1200 },
    logo: { start: 2900, dur: 800 },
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
  const gap = len(tok.space?.scale?.['8']) || 64;
  const plan = { x: live.x, y: live.y, w: live.w * 0.52, h: live.h };
  const col = { x: live.x + live.w * 0.52 + gap * 1.5, y: live.y, w: live.w * 0.48 - gap * 1.5, h: live.h };
  return { W, H, live, plan, col, gap };
}

/** Clean architectural stand-in: a structural grid of bays with column marks and axis labels. */
function structuralGrid(ctx: CanvasRenderingContext2D, tok: Tok, box: { x: number; y: number; w: number; h: number }, p: number, e: (x: number) => number) {
  const cols = 6, rows = 4;
  const bw = box.w / cols, bh = box.h / rows;
  const wall = len(tok.lines?.floorplan?.wall) || 2;
  const part = len(tok.lines?.floorplan?.partition) || 1;
  const segs: { x1: number; y1: number; x2: number; y2: number; w: number; c: string }[] = [];
  // outer wall first, then grid axes
  segs.push({ x1: box.x, y1: box.y, x2: box.x + box.w, y2: box.y, w: wall, c: tok.color.ink });
  segs.push({ x1: box.x + box.w, y1: box.y, x2: box.x + box.w, y2: box.y + box.h, w: wall, c: tok.color.ink });
  segs.push({ x1: box.x + box.w, y1: box.y + box.h, x2: box.x, y2: box.y + box.h, w: wall, c: tok.color.ink });
  segs.push({ x1: box.x, y1: box.y + box.h, x2: box.x, y2: box.y, w: wall, c: tok.color.ink });
  for (let i = 1; i < cols; i++) segs.push({ x1: box.x + i * bw, y1: box.y, x2: box.x + i * bw, y2: box.y + box.h, w: part, c: tok.color.rule });
  for (let j = 1; j < rows; j++) segs.push({ x1: box.x, y1: box.y + j * bh, x2: box.x + box.w, y2: box.y + j * bh, w: part, c: tok.color.rule });
  const n = segs.length;
  ctx.save();
  ctx.lineCap = 'square';
  segs.forEach((sg, i) => {
    const lp = e(Math.min(1, Math.max(0, (p - (i / n) * 0.45) / 0.55)));
    if (lp <= 0) return;
    ctx.strokeStyle = sg.c; ctx.lineWidth = sg.w;
    ctx.beginPath(); ctx.moveTo(sg.x1, sg.y1); ctx.lineTo(sg.x1 + (sg.x2 - sg.x1) * lp, sg.y1 + (sg.y2 - sg.y1) * lp); ctx.stroke();
  });
  // column marks + axis labels appear once the grid is mostly drawn
  const cp = e(Math.min(1, Math.max(0, (p - 0.6) / 0.4)));
  if (cp > 0) {
    ctx.globalAlpha = cp;
    ctx.fillStyle = tok.color.ink;
    const sz = 10;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) ctx.fillRect(box.x + i * bw - sz / 2, box.y + j * bh - sz / 2, sz, sz);
    ctx.font = `500 18px ${tok.type?.family?.mono || 'monospace'}`;
    (ctx as any).letterSpacing = '0px';
    ctx.fillStyle = tok.color['ink-muted'];
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    for (let i = 0; i < cols; i++) ctx.fillText(String.fromCharCode(65 + i), box.x + (i + 0.5) * bw, box.y - 12);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let j = 0; j < rows; j++) ctx.fillText(String(j + 1), box.x - 14, box.y + (j + 0.5) * bh);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('[placeholder] floorplan-ground', box.x, box.y + box.h + 14);
  }
  ctx.restore();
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
    const { w, h } = natural(fp.img.el);
    const r = fitRect(w, h, box.x, box.y, box.w, box.h, 'contain');
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w * e(p), r.h); ctx.clip();
    ctx.drawImage(fp.img.el, r.x, r.y, r.w, r.h);
    ctx.restore();
    return;
  }
  const inset = 40;
  structuralGrid(ctx, tok, { x: box.x + inset, y: box.y + inset, w: box.w - inset * 2, h: box.h - inset * 2 }, p, e);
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

  // 1 floorplan
  drawFloorplan(ctx, tok, input.floorplan, L.plan, input.reduced ? 1 : b('floorplan'));

  // 2 daylight over the plan (window mullions), drifting
  const dp = input.reduced ? 0.5 : b('daylight');
  if (dp > 0 && dp < 1 || input.reduced) {
    const fade = input.reduced ? 1 : Math.min(1, dp * 5, (1 - dp) * 5);
    windowLight(ctx, tok, 0, 0, L.W, L.H, 0.15 + dp * 0.7, { strength: fade * 1.2, cols: 3, rows: 3 });
  }

  // welcome line geometry: rule at mid-height of the column, line(s) below it, bird perched on it
  const disp = { ...typeStyle(tok, 'social', 'display') };
  disp.size *= 1.1; disp.tracking *= 1.1;
  setType(ctx, disp);
  const lines = wrap(ctx, input.welcome, L.col.w);
  const lh = disp.size * disp.leading;
  const ruleY = L.live.y + L.live.h * 0.46;
  const textTop = ruleY + L.gap * 0.5;
  const hair = Math.max(1, (len(tok.lines?.hairline) || 0.5) * 2);

  // 3 hairline rule draws in
  const rp = input.reduced ? 1 : paper(b('rule'));
  if (rp > 0) {
    ctx.fillStyle = tok.color.ink;
    ctx.fillRect(L.col.x, ruleY - hair / 2, L.col.w * rp, hair);
  }

  // 4 welcome line masks up from behind the rule, tracking settling
  const wp = input.reduced ? 1 : paper(b('welcome'));
  if (wp > 0) {
    lines.forEach((l, i) => {
      const top = textTop + i * lh;
      const lpz = input.reduced ? 1 : paper(beat(t, beats.welcome.start + i * 110, beats.welcome.dur));
      ctx.save();
      ctx.beginPath(); ctx.rect(L.col.x - 20, top - disp.size * 0.1, L.col.w + 40, lh + disp.size * 0.15); ctx.clip();
      setType(ctx, { ...disp, tracking: disp.tracking + disp.size * 0.04 * (1 - lpz) });
      ctx.fillStyle = tok.color.ink;
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      ctx.fillText(l, L.col.x, top + disp.size * 0.82 + (1 - lpz) * lh);
      ctx.restore();
    });
  }

  // 5 Perch & Snap: 3 discrete hop frames (8 fps) onto the rule, pause, one crisp head tilt
  const birdH = L.H * 0.24;
  const birdW = birdH * 1.1;
  const restX = L.col.x + L.col.w - birdW - L.gap * 0.5;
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
      // pause, then a crisp tilt: 2 frames tilted, back to rest
      const tiltAt = Math.round((beats.bird.dur * 0.55) / frameMs);
      if (f >= tiltAt && f < tiltAt + 2) rot = -0.12;
    }
    const x = restX + pose.dx, y = restY + pose.dy;
    ctx.save();
    ctx.translate(x + birdW / 2, y + birdH);           // pivot at the feet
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

  // 6 logo + place, quiet, bottom of the column
  const lp = input.reduced ? 1 : paper(b('logo'));
  if (lp > 0) {
    ctx.save();
    ctx.globalAlpha = lp;
    const label = typeStyle(tok, 'social', 'label', { face: 'mono' });
    const logoH = label.size * 2;
    const ly = L.live.y + L.live.h - logoH;
    if (input.logo.el) {
      const { w, h } = natural(input.logo.el);
      const r = fitRect(w, h, L.col.x, ly, L.col.w * 0.4, logoH, 'contain');
      ctx.drawImage(input.logo.el, L.col.x, r.y, r.w, r.h);
    } else {
      const title = typeStyle(tok, 'social', 'title');
      setType(ctx, { ...title, size: logoH * 0.95 });
      ctx.fillStyle = tok.color.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('LikeBirds', L.col.x, ly + logoH * 0.85);
    }
    setType(ctx, { ...label, weight: '500' });
    ctx.fillStyle = tok.color['ink-muted']; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('ESKIMOFABRIEK, GHENT', L.col.x + L.col.w, ly + logoH * 0.8);
    ctx.restore();
  }

  // 7 settle to paper for a seamless loop
  if (!input.reduced && t > EXIT_START) {
    const e = ease(tok, 'ink')(Math.min(1, (t - EXIT_START) / (EXIT_END - EXIT_START - 100)));
    ctx.globalAlpha = e;
    ctx.fillStyle = tok.color.paper;
    ctx.fillRect(0, 0, L.W, L.H);
  }
  ctx.restore();
}
