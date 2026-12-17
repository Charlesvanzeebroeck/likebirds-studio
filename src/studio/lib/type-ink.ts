/**
 * Ink-print roughening for Tool 4 (plain path math on opentype.js path commands, no paper.js).
 *
 * Per contour:
 *  1. flatten lines / quadratics / cubics into a dense polyline (font units, y up);
 *  2. resample at an even arc-length step;
 *  3. move every point along its outward normal by
 *       ink spread + edge roughness * periodic seeded noise - pressure-gap notch depth;
 *     "outward" is decided once per glyph from the winding of its largest contour, so outer
 *     contours and counters both grow away from the ink and every contour keeps its winding;
 *  4. cut small self-intersection loops (swallowtails at concave corners), drop counters that
 *     closed up (winding flipped) and any contour that collapsed;
 *  5. rebuild as a closed quadratic B-spline (points are control points, midpoints are on-curve),
 *     which opentype.js writes as cubic CFF charstrings.
 */

export type Cmd =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' };

export type InkParams = {
  /** Outward offset of the outline, in units per 1000 em. */
  spread: number;
  /** Noise displacement amplitude, units per 1000 em. */
  roughness: number;
  /** Wobble frequency: waves per 1000 units of outline length. */
  wobble: number;
  /** Pressure gaps per 1000 units of outline length (0 = none). */
  gaps: number;
  /** Maximum notch depth, units per 1000 em (also capped by local stroke thickness). */
  gapDepth: number;
  /** Ink pooling: how much of each concave join (serif brackets, crotches, stems meeting bowls)
   *  fills with ink, 0..1. Optional so older saved settings still load. */
  pool?: number;
  /** Uneven impression: each glyph variant sits up to this many units per 1000 em off the
   *  baseline and turns up to a tenth of this many degrees. 0 = every glyph sits true. */
  jitter?: number;
};

/** Heavier impression than the first cut (17 Dec): the hairlines thicken, joins fill, edges drift slowly like wood type, glyphs sit unevenly. */
export const DEFAULT_PARAMS: InkParams = { spread: 15, roughness: 4, wobble: 4, gaps: 1.5, gapDepth: 40, pool: 0.7, jitter: 14 };

type Pt = [number, number];

// ---------------------------------------------------------------------------------------------
// Seeded randomness
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(...parts: number[]): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------------------------
// Flattening
function splitContours(cmds: readonly Cmd[]): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  const flush = () => {
    if (cur.length > 2) {
      const a = cur[0], b = cur[cur.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) cur.pop();
      if (cur.length > 2) out.push(cur);
    }
    cur = [];
  };
  for (const c of cmds) {
    if (c.type === 'M') { flush(); x = sx = c.x; y = sy = c.y; cur.push([x, y]); }
    else if (c.type === 'L') { x = c.x; y = c.y; cur.push([x, y]); }
    else if (c.type === 'Q') {
      const n = Math.max(2, Math.ceil((Math.hypot(c.x1 - x, c.y1 - y) + Math.hypot(c.x - c.x1, c.y - c.y1)) / 6));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push([u * u * x + 2 * u * t * c.x1 + t * t * c.x, u * u * y + 2 * u * t * c.y1 + t * t * c.y]);
      }
      x = c.x; y = c.y;
    } else if (c.type === 'C') {
      const len = Math.hypot(c.x1 - x, c.y1 - y) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2);
      const n = Math.max(2, Math.ceil(len / 6));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push([
          u * u * u * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          u * u * u * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        ]);
      }
      x = c.x; y = c.y;
    } else if (c.type === 'Z') { flush(); x = sx; y = sy; }
  }
  flush();
  return out;
}

const signedArea = (p: Pt[]) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a / 2;
};

function perimeter(p: Pt[]) {
  let L = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; L += Math.hypot(q[0] - p[i][0], q[1] - p[i][1]); }
  return L;
}

function resample(p: Pt[], n: number): Pt[] {
  const L = perimeter(p);
  const step = L / n;
  const out: Pt[] = [];
  let i = 0, acc = 0, segStart = p[0], segEnd = p[1 % p.length], segLen = Math.hypot(segEnd[0] - segStart[0], segEnd[1] - segStart[1]);
  for (let k = 0; k < n; k++) {
    const target = k * step;
    while (acc + segLen < target && i < p.length) {
      acc += segLen; i++;
      segStart = p[i % p.length]; segEnd = p[(i + 1) % p.length];
      segLen = Math.hypot(segEnd[0] - segStart[0], segEnd[1] - segStart[1]);
    }
    const t = segLen > 0 ? (target - acc) / segLen : 0;
    out.push([segStart[0] + (segEnd[0] - segStart[0]) * t, segStart[1] + (segEnd[1] - segStart[1]) * t]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Geometry helpers
function segIntersect(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1];
  const den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den;
  const u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return null;
  return [a[0] + r0 * t, a[1] + r1 * t];
}

/** Remove small loops: if segment i crosses segment j (j within a short window), cut the points between. */
function removeLocalLoops(p: Pt[], window: number): Pt[] {
  let pts = p.slice();
  for (let pass = 0; pass < 2; pass++) {
    const n = pts.length;
    if (n < 6) return pts;
    const drop = new Uint8Array(n);
    const replace = new Map<number, Pt>();
    for (let i = 0; i < n; i++) {
      if (drop[i]) continue;
      const a = pts[i], b = pts[(i + 1) % n];
      for (let k = 2; k <= Math.min(window, n - 3); k++) {
        const j = (i + k) % n;
        const hit = segIntersect(a, b, pts[j], pts[(j + 1) % n]);
        if (hit) {
          for (let m = 1; m <= k; m++) drop[(i + m) % n] = 1;
          replace.set((i + 1) % n, hit);
          drop[(i + 1) % n] = 0;
          i += k;
          break;
        }
      }
    }
    const next: Pt[] = [];
    for (let i = 0; i < n; i++) if (!drop[i]) next.push(replace.get(i) ?? pts[i]);
    if (next.length === n) return next;
    pts = next;
  }
  return pts;
}

/** Distance from point o along direction d to the nearest outline segment (any contour). */
function rayDistance(o: Pt, d: Pt, contours: Pt[][], maxD: number): number {
  let best = maxD;
  for (const c of contours) {
    for (let i = 0; i < c.length; i++) {
      const a = c[i], b = c[(i + 1) % c.length];
      const s0 = b[0] - a[0], s1 = b[1] - a[1];
      const den = d[0] * s1 - d[1] * s0;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - o[0]) * s1 - (a[1] - o[1]) * s0) / den;
      const u = ((a[0] - o[0]) * d[1] - (a[1] - o[1]) * d[0]) / den;
      if (t > 1 && t < best && u >= 0 && u <= 1) best = t;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Noise: a periodic sum of harmonics, so a closed contour meets itself without a seam.
function periodicNoise(rand: () => number, L: number, wavesPer1000: number, scale: number) {
  const base = Math.max(1, Math.round((L / scale) * (wavesPer1000 / 1000)));
  const terms: { k: number; a: number; ph: number }[] = [];
  let sum = 0;
  for (let h = 0; h < 5; h++) {
    const k = Math.max(1, Math.round(base * Math.pow(1.9, h) * (0.75 + 0.5 * rand())));
    const a = 1 / Math.pow(1.6, h) * (0.6 + 0.8 * rand());
    terms.push({ k, a, ph: rand() * Math.PI * 2 });
    sum += a;
  }
  const norm = 1 / (sum * 0.62);
  return (s: number) => {
    let v = 0;
    for (const t of terms) v += t.a * Math.sin((2 * Math.PI * t.k * s) / L + t.ph);
    return Math.max(-1.4, Math.min(1.4, v * norm));
  };
}

// ---------------------------------------------------------------------------------------------
/**
 * Roughen one glyph outline. `cmds` are opentype.js path commands in font units.
 * Returns new commands (M / Q / Z only), or [] for an empty glyph.
 */
export function inkGlyph(cmds: readonly Cmd[], params: InkParams, seed: number, unitsPerEm: number): Cmd[] {
  const scale = unitsPerEm / 1000;
  let src = splitContours(cmds);
  if (!src.length) return [];
  const jr = mulberry32(hashSeed(seed, 77));
  const jit = (params.jitter ?? 0) * scale;
  if (jit > 0) {
    // Uneven impression: shift off the baseline and turn a little around the glyph's centre.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of src) for (const [x, y] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const dy = (jr() * 2 - 1) * jit;
    const dx = (jr() * 2 - 1) * jit * 0.35;
    const a = ((jr() * 2 - 1) * (params.jitter ?? 0) * 0.16 * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    // a slightly different squeeze per impression: wider or narrower by up to ~3 %
    const sx = 1 + (jr() * 2 - 1) * (params.jitter ?? 0) * 0.0022;
    src = src.map((c) => c.map(([x, y]): Pt => [cx + ((x - cx) * ca - (y - cy) * sa) * sx + dx, cy + (x - cx) * sa + (y - cy) * ca + dy]));
  }
  const areas = src.map(signedArea);
  let outerIdx = 0;
  areas.forEach((a, i) => { if (Math.abs(a) > Math.abs(areas[outerIdx])) outerIdx = i; });
  // Ink lies to the left of travel when the main outer contour runs counter-clockwise (CFF),
  // to the right when it runs clockwise (TrueType). Outward = away from the ink.
  const outwardSign = areas[outerIdx] > 0 ? -1 : 1;
  const rand = mulberry32(seed);

  // Ink load: each impression takes a different amount of ink, so the variants differ in weight
  // as well as in their edges (otherwise the four cuts of a letter read as the same glyph).
  const load = 0.62 + 0.76 * jr();
  const spread = params.spread * scale * load;
  const rough = params.roughness * scale;
  const wavelength = (1000 / Math.max(0.5, params.wobble)) * scale;
  const step = Math.max(5 * scale, Math.min(28 * scale, wavelength / 7));
  const out: Cmd[] = [];

  for (let ci = 0; ci < src.length; ci++) {
    const poly = src[ci];
    const L = perimeter(poly);
    if (L < 4 * scale) continue;
    const n = Math.max(12, Math.min(900, Math.round(L / step)));
    const p = resample(poly, n);
    const ds = L / n;

    // normals
    const nx = new Float64Array(n), ny = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = p[(i - 1 + n) % n], b = p[(i + 1) % n];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const len = Math.hypot(tx, ty) || 1;
      tx /= len; ty /= len;
      nx[i] = -ty * outwardSign; ny[i] = tx * outwardSign; // left normal (-ty, tx), flipped to outward
    }

    // displacement
    const noise = periodicNoise(rand, L, params.wobble, scale);
    const fine = periodicNoise(rand, L, params.wobble * 3.2, scale);
    const disp = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * ds;
      disp[i] = spread + rough * (0.8 * noise(s) + 0.3 * fine(s));
    }

    // ink pooling: concave joins fill toward their chord, like ink gathering where strokes meet
    const pool = Math.max(0, Math.min(1, params.pool ?? 0));
    if (pool > 0) {
      const k = Math.max(2, Math.round((34 * scale) / ds));
      const fill = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const a = p[(i - k + n) % n], b = p[(i + k) % n];
        const c = ((a[0] + b[0]) / 2 - p[i][0]) * nx[i] + ((a[1] + b[1]) / 2 - p[i][1]) * ny[i];
        if (c > 0) fill[i] = Math.min(c, 60 * scale) * pool;
      }
      for (let i = 0; i < n; i++) {
        // soften so the pooled ink meets the outline without a kink
        disp[i] += (fill[(i - 1 + n) % n] + 2 * fill[i] + fill[(i + 1) % n]) / 4;
      }
    }

    // pressure gaps: ink-starved notches carved inward
    if (params.gaps > 0 && params.gapDepth > 0) {
      const expected = (L / scale / 1000) * params.gaps;
      let count = Math.floor(expected) + (rand() < expected - Math.floor(expected) ? 1 : 0);
      while (count-- > 0) {
        const centre = Math.floor(rand() * n);
        const width = (40 + rand() * 130) * scale;
        const half = Math.max(2, Math.round(width / ds / 2));
        const o = p[centre];
        const thick = rayDistance(o, [-nx[centre], -ny[centre]], src, 400 * scale);
        const depth = Math.min(params.gapDepth * scale * (0.45 + 0.55 * rand()), thick * 0.42) + Math.max(0, spread);
        const jag = periodicNoise(rand, L, params.wobble * 6, scale);
        for (let k = -half; k <= half; k++) {
          const i = (centre + k + n) % n;
          const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / (half + 1));
          disp[i] -= depth * w * (0.75 + 0.25 * jag(i * ds));
        }
      }
    }

    let q: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) q[i] = [p[i][0] + nx[i] * disp[i], p[i][1] + ny[i] * disp[i]];
    q = removeLocalLoops(q, 24);
    if (q.length < 6) continue;
    const a0 = areas[ci], a1 = signedArea(q);
    // A counter that closed up (or any contour that flipped / vanished) is dropped.
    if (Math.sign(a0) !== Math.sign(a1) || Math.abs(a1) < 30 * scale * scale) continue;

    // closed quadratic B-spline
    const m = q.length;
    const mid = (i: number): Pt => { const a = q[i % m], b = q[(i + 1) % m]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const start = mid(m - 1);
    out.push({ type: 'M', x: r(start[0]), y: r(start[1]) });
    for (let i = 0; i < m; i++) {
      const c = q[i], e = mid(i);
      out.push({ type: 'Q', x1: r(c[0]), y1: r(c[1]), x: r(e[0]), y: r(e[1]) });
    }
    out.push({ type: 'Z' });
  }
  return out;
}

const r = (v: number) => Math.round(v);
