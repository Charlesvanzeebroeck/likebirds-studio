/**
 * Brand Hub image helpers (browser only): measure dropped/pasted images, detect intake
 * warnings and extract ink from a white background (luma threshold with a soft band,
 * the same idea as Tool 1's engraving treatment).
 */

export const MIN_LONG_EDGE = 2000;

/** Same rules as the server's slug() in store.ts: lowercase, ascii, keeps dots for ".v2" variants. */
export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');

export const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const EXT_MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml',
  otf: 'font/otf', ttf: 'font/ttf', woff: 'font/woff', woff2: 'font/woff2',
};
export const ACCEPTED = Object.keys(EXT_MIME);

/** Normalise a file's mime type from its extension (fonts often come with an empty type). */
export function mimeOf(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (EXT_MIME[ext]) return EXT_MIME[ext];
  if (Object.values(EXT_MIME).includes(file.type)) return file.type;
  return null;
}

export const isFont = (mime: string) => mime.startsWith('font/');

/** Width/height of an SVG from viewBox, else width/height attributes. */
export function svgSize(markup: string): { width?: number; height?: number } {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) return {};
  const num = (v: string | null) => {
    if (!v || v.trim().endsWith('%')) return undefined;
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
  };
  const w = num(svg.getAttribute('width'));
  const h = num(svg.getAttribute('height'));
  if (w && h) return { width: w, height: h };
  const vb = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) return { width: Math.round(vb[2]), height: Math.round(vb[3]) };
  return { width: w, height: h };
}

export const isSvgMarkup = (text: string) => /<svg[\s>]/i.test(text);

export type Analysis = { width?: number; height?: number; opaque?: boolean; whiteBorder?: boolean; warnings: string[] };

const luma = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Measure an image blob and compute the intake warnings. */
export async function analyse(blob: Blob, mime: string): Promise<Analysis> {
  if (isFont(mime)) return { warnings: [] };
  if (mime === 'image/svg+xml') {
    const size = svgSize(await blob.text());
    return { ...size, warnings: size.width ? [] : ['SVG has no width, height or viewBox'] };
  }
  const bmp = await createImageBitmap(blob);
  const { width, height } = bmp;
  const warnings: string[] = [];
  const long = Math.max(width, height);
  if (long < MIN_LONG_EDGE) warnings.push(`Long edge ${long} px, below ${MIN_LONG_EDGE} px`);
  // Analyse on a copy no larger than 1024 px; enough for opacity and a 2 px border.
  const scale = Math.min(1, 1024 / long);
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const d = ctx.getImageData(0, 0, w, h).data;
  let opaque = true;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { opaque = false; break; }
  let border = 0, light = 0;
  const B = 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= B && x < w - B && y >= B && y < h - B) continue;
      const i = (y * w + x) * 4;
      border++;
      if (luma(d[i], d[i + 1], d[i + 2]) > 0.94) light++;
    }
  }
  const whiteBorder = border > 0 && light / border >= 0.95;
  if (opaque && whiteBorder) warnings.push('Transparency lost: fully opaque with a white border (flattened paste?)');
  return { width, height, opaque, whiteBorder, warnings };
}

/**
 * Ink extraction: pixels lighter than `threshold` (luma 0..1) become transparent; pixels
 * darker than threshold - band stay fully opaque; alpha ramps linearly in between.
 * Colours are kept. Returns a PNG blob at full resolution.
 */
export async function removeWhite(blob: Blob, threshold: number, band = 0.08): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  inkAlpha(img.data, threshold, band);
  ctx.putImageData(img, 0, 0);
  return c.convertToBlob({ type: 'image/png' });
}

/** In-place alpha ramp used by removeWhite and the design-system ink demo. */
export function inkAlpha(d: Uint8ClampedArray, threshold: number, band = 0.08, ink?: [number, number, number]) {
  const lo = threshold - band;
  for (let i = 0; i < d.length; i += 4) {
    const l = luma(d[i], d[i + 1], d[i + 2]);
    const a = l >= threshold ? 0 : l <= lo ? 1 : (threshold - l) / band;
    d[i + 3] = Math.round(d[i + 3] * a);
    if (ink) { d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2]; }
  }
}

/** Parse "#rgb", "#rrggbb" or "rgb(r g b)" into a tuple. */
export function parseColor(c: string): [number, number, number] | null {
  const hex = c.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = c.match(/^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** Guess an asset category from a file name prefix (plan section 9 naming). */
export function guessCategory(name: string, mime: string): string | null {
  if (isFont(mime)) return 'fonts';
  const n = name.toLowerCase();
  const map: [RegExp, string][] = [
    [/^logo-/, 'logos'], [/^bird-/, 'engravings'], [/^floorplan-/, 'floorplans'], [/^portrait-/, 'portraits'],
    [/^photo-/, 'space'], [/^texture-/, 'textures'], [/^cover-/, 'covers'], [/^layout-/, 'layouts'],
  ];
  for (const [re, c] of map) if (re.test(n)) return c;
  return null;
}
