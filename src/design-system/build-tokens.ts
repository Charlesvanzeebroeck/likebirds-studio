/**
 * Generates src/design-system/generated/tokens.css and tokens.ts from tokens.json.
 *
 * - `:root` carries the shared tokens merged with the active direction.
 * - `[data-direction="<id>"]` blocks carry every direction, so the hub can render
 *   several directions side by side on one page.
 * - tokens.ts exports the raw JSON, the resolved active tokens and a WCAG contrast report.
 *
 * Runs as a CLI (`npm run tokens`) and is imported by the studio integration, which
 * re-runs it whenever tokens.json changes in dev (Vite then hot-reloads the CSS).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Json = { [k: string]: any };

const here = dirname(fileURLToPath(import.meta.url));

export function isPlainObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function deepMerge(a: Json, b: Json): Json {
  const out: Json = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();

/** Flatten an object into [name, value] pairs: { a: { b: 1 } } -> [['a-b', 1]] */
function flatten(obj: Json, prefix: string, out: [string, string][] = []): [string, string][] {
  for (const [k, v] of Object.entries(obj)) {
    const name = prefix ? `${prefix}-${kebab(k)}` : kebab(k);
    if (isPlainObject(v)) flatten(v, name, out);
    else if (Array.isArray(v)) continue;
    else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      if (v === '') continue;
      out.push([name, String(v)]);
    }
  }
  return out;
}

/** The CSS variable groups, with the prefix each one gets. */
function cssVars(t: Json): [string, string][] {
  const vars: [string, string][] = [];
  const add = (obj: Json | undefined, prefix: string) => obj && flatten(obj, prefix, vars);
  add(t.color, 'lb-color');
  if (t.type) {
    add(t.type.family, 'lb-font');
    add(t.type.web, 'lb-type');
    add(t.type.social, 'lb-social');
    add(t.type.print, 'lb-print');
    if (t.type.figures) vars.push(['lb-figures', t.type.figures]);
  }
  add(t.space?.scale, 'lb-space');
  add(t.space?.section, 'lb-section');
  add(t.grid?.gutter, 'lb-gutter');
  add(t.grid?.margin, 'lb-margin');
  if (t.grid?.maxWidth) vars.push(['lb-max-width', t.grid.maxWidth]);
  if (t.grid?.baseline) vars.push(['lb-baseline', t.grid.baseline]);
  add(t.lines, 'lb-line');
  add(t.elevation, 'lb-elev');
  add(t.motion?.easing, 'lb-ease');
  add(t.motion?.duration, 'lb-dur');
  add(t.radius, 'lb-radius');
  if (t.accessibility?.focusRing) add(t.accessibility.focusRing, 'lb-focus');
  if (t.texture) {
    for (const [k, v] of Object.entries<Json>(t.texture)) {
      vars.push([`lb-texture-${kebab(k)}-opacity`, String(v.opacity ?? 0)]);
      vars.push([`lb-texture-${kebab(k)}-blend`, String(v.blend ?? 'normal')]);
      if (v.asset) vars.push([`lb-texture-${kebab(k)}`, `url("/assets/textures/${v.asset}")`]);
    }
  }
  if (t.imageTreatment) {
    const it = t.imageTreatment;
    vars.push(['lb-ink-color', it.inkColor]);
    vars.push(['lb-ink-threshold', String(it.inkThreshold)]);
    if (it.duotone) { vars.push(['lb-duotone-dark', it.duotone.dark]); vars.push(['lb-duotone-light', it.duotone.light]); }
    if (it.offsetShadow) {
      vars.push(['lb-offset-shadow', it.offsetShadow.enabled ? `${it.offsetShadow.x} ${it.offsetShadow.y} 0 ${it.offsetShadow.color}` : 'none']);
    }
    if (it.filmGrade) {
      const f = it.filmGrade;
      vars.push(['lb-film-filter', f.enabled ? `sepia(${f.warmth}) contrast(${f.contrast}) saturate(${f.saturation})` : 'none']);
    }
    vars.push(['lb-photo-filter', it.grayscalePhotos ? 'grayscale(1)' : 'none']);
    add(it.portraitCrop, 'lb-crop');
  }
  return vars;
}

function block(selector: string, vars: [string, string][]): string {
  return `${selector} {\n${vars.map(([k, v]) => `  --${k}: ${v};`).join('\n')}\n}\n`;
}

function fontFaces(dirs: Json): string {
  const seen = new Set<string>();
  let css = '';
  for (const d of Object.values<Json>(dirs)) {
    for (const f of d.type?.fontFiles ?? []) {
      const key = `${f.family}|${f.src}|${f.weight}|${f.style}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const fmt = f.src.endsWith('.woff2') ? 'woff2' : f.src.endsWith('.woff') ? 'woff' : 'opentype';
      css += `@font-face {\n  font-family: "${f.family}";\n  src: url("${f.src}") format("${fmt}");\n  font-weight: ${f.weight ?? 'normal'};\n  font-style: ${f.style ?? 'normal'};\n  font-display: swap;\n}\n`;
    }
  }
  return css;
}

// --- WCAG contrast ---------------------------------------------------------
function parseColor(c: string): [number, number, number] | null {
  const hex = c.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = c.match(/^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}
function luminance([r, g, b]: [number, number, number]) {
  const ch = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
export function contrastRatio(a: string, b: string): number | null {
  const ca = parseColor(a), cb = parseColor(b);
  if (!ca || !cb) return null;
  const [l1, l2] = [luminance(ca), luminance(cb)].sort((x, y) => y - x);
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}

export type ContrastRow = { direction: string; fg: string; bg: string; ratio: number | null; aa: boolean; aaLarge: boolean };

export function resolveDirection(tokens: Json, id: string): Json {
  const dir = tokens.directions[id];
  if (!dir) throw new Error(`Unknown direction "${id}"`);
  const { label, status, note, contrastPairs, ...overrides } = dir;
  return withInkDisplay(deepMerge(tokens.shared, overrides));
}

/**
 * The ink-print font (type.family.ink, written by the Type tool's "Register") becomes
 * type.family.hero (big titles only); type.family.display stays the plain serif.
 */
export function withInkDisplay(t: Json): Json {
  // LikeBirds Ink is decorative: it is the hero face (big titles only). display stays the plain
  // serif for secondary titles. Tools pick hero automatically from type.heroFrom (see kit/render-kit).
  const fam = t?.type?.family;
  if (!fam) return t;
  const display = fam['display-base'] ?? fam.display;
  return { ...t, type: { ...t.type, family: { ...fam, display, hero: fam.ink ?? display } } };
}

export function buildTokens(root = join(here)): { css: string; contrast: ContrastRow[] } {
  const tokensPath = join(root, 'tokens.json');
  const tokens: Json = JSON.parse(readFileSync(tokensPath, 'utf8'));
  const active = tokens.meta?.activeDirection;
  if (!tokens.directions?.[active]) throw new Error(`activeDirection "${active}" is not in directions`);

  let css = `/* Generated from tokens.json by build-tokens.ts. Do not edit. */\n`;
  css += fontFaces(tokens.directions);
  css += block(':root', cssVars(resolveDirection(tokens, active)));
  for (const id of Object.keys(tokens.directions)) {
    css += block(`[data-direction="${id}"]`, cssVars(resolveDirection(tokens, id)));
  }

  const contrast: ContrastRow[] = [];
  for (const [id, d] of Object.entries<Json>(tokens.directions)) {
    for (const [fg, bg] of d.contrastPairs ?? []) {
      const ratio = contrastRatio(d.color?.[fg] ?? '', d.color?.[bg] ?? '');
      contrast.push({ direction: id, fg, bg, ratio, aa: (ratio ?? 0) >= 4.5, aaLarge: (ratio ?? 0) >= 3 });
    }
  }

  const resolved: Json = {};
  for (const id of Object.keys(tokens.directions)) resolved[id] = resolveDirection(tokens, id);

  const ts = `/* Generated from tokens.json by build-tokens.ts. Do not edit. */
export const tokens = ${JSON.stringify(tokens, null, 2)} as const;
export const activeDirection = ${JSON.stringify(active)};
export const resolved: Record<string, any> = ${JSON.stringify(resolved, null, 2)};
export const active = resolved[activeDirection];
export const contrast = ${JSON.stringify(contrast, null, 2)};
`;
  const outDir = join(root, 'generated');
  mkdirSync(outDir, { recursive: true });
  writeIfChanged(join(outDir, 'tokens.css'), css);
  writeIfChanged(join(outDir, 'tokens.ts'), ts);
  return { css, contrast };
}

function writeIfChanged(path: string, content: string) {
  try { if (readFileSync(path, 'utf8') === content) return; } catch {}
  writeFileSync(path, content);
}

// CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { contrast } = buildTokens();
  const failing = contrast.filter((c) => !c.aa);
  console.log(`tokens: built tokens.css + tokens.ts (${contrast.length} contrast pairs checked)`);
  for (const f of failing) console.warn(`tokens: contrast below AA in ${f.direction}: ${f.fg} on ${f.bg} = ${f.ratio}`);
}
