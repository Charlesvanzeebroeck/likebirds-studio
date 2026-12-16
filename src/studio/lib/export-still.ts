/**
 * Still exports for the studio tools.
 *
 * - `renderPng(w, h, draw)`: full-resolution PNG via canvas.toBlob.
 * - `a3Geometry(a3)`: pixel and point sizes for A3 (trim) and A3 + bleed, from the `formats.a3` token
 *   (widthMm, heightMm, bleedMm, dpi). With the current tokens: trim 3508 x 4961 px, bleed page 3579 x 5031 px,
 *   PDF page 303 x 426 mm.
 * - `a3Pdf(geometry, draw)`: renders the canvas at bleed size and embeds it in a pdf-lib page of
 *   A3 + bleed. MediaBox = BleedBox = full page, TrimBox = the A3 area.
 */
import { PDFDocument } from 'pdf-lib';

export type StillDraw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void | Promise<void>;

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas could not be encoded as PNG (too large?)'))), 'image/png'));
}

export async function renderCanvas(width: number, height: number, draw: StillDraw): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  await draw(ctx, width, height);
  return canvas;
}

export async function renderPng(width: number, height: number, draw: StillDraw): Promise<Blob> {
  return canvasToPng(await renderCanvas(width, height, draw));
}

export type A3Token = { widthMm: number; heightMm: number; bleedMm: number; dpi: number; marginMm?: number };

export type A3Geometry = {
  dpi: number;
  trimPx: { w: number; h: number };
  bleedPx: number;                       // bleed width in px (one side)
  pagePx: { w: number; h: number };      // trim + bleed on every side
  marginPx: number;
  pagePt: { w: number; h: number };
  trimPt: { x: number; y: number; w: number; h: number };
};

const MM_PER_IN = 25.4, PT_PER_IN = 72;

export function a3Geometry(a3: A3Token): A3Geometry {
  const px = (mm: number) => (mm / MM_PER_IN) * a3.dpi;
  const pt = (mm: number) => (mm / MM_PER_IN) * PT_PER_IN;
  const pageWmm = a3.widthMm + 2 * a3.bleedMm, pageHmm = a3.heightMm + 2 * a3.bleedMm;
  return {
    dpi: a3.dpi,
    trimPx: { w: Math.round(px(a3.widthMm)), h: Math.round(px(a3.heightMm)) },
    bleedPx: px(a3.bleedMm),
    pagePx: { w: Math.round(px(pageWmm)), h: Math.round(px(pageHmm)) },
    marginPx: px(a3.marginMm ?? 0),
    pagePt: { w: pt(pageWmm), h: pt(pageHmm) },
    trimPt: { x: pt(a3.bleedMm), y: pt(a3.bleedMm), w: pt(a3.widthMm), h: pt(a3.heightMm) },
  };
}

/** A3 PDF with bleed. `draw` gets the bleed-size canvas (geometry.pagePx); the trim area starts at geometry.bleedPx. */
export async function a3Pdf(g: A3Geometry, draw: StillDraw, opts: { title?: string } = {}): Promise<Blob> {
  const canvas = await renderCanvas(g.pagePx.w, g.pagePx.h, draw);
  const png = await canvasToPng(canvas);
  const pdf = await PDFDocument.create();
  if (opts.title) pdf.setTitle(opts.title);
  pdf.setCreator('LikeBirds Studio');
  const img = await pdf.embedPng(await png.arrayBuffer());
  const page = pdf.addPage([g.pagePt.w, g.pagePt.h]);
  page.drawImage(img, { x: 0, y: 0, width: g.pagePt.w, height: g.pagePt.h });
  page.setMediaBox(0, 0, g.pagePt.w, g.pagePt.h);
  page.setBleedBox(0, 0, g.pagePt.w, g.pagePt.h);
  page.setTrimBox(g.trimPt.x, g.trimPt.y, g.trimPt.w, g.trimPt.h);
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
