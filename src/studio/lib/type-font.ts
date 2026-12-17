/**
 * Ink-print font builder for Tool 4 (/tools/type).
 *
 * Takes a parsed opentype.js base font, builds four roughened variants per glyph
 * (default, .2, .3, .4) and writes a CFF-flavoured OTF with opentype.js. The variants rotate
 * through a GSUB `calt` feature written directly with opentype.js (lookup type 6, format 3
 * chained contextual substitution, which opentype.js 2.0.2 can write), so no feature compiler
 * (fontTools feaLib) is needed.
 *
 * calt logic (one chain lookup, applied left to right, backtrack sees already substituted glyphs):
 *   default' after a default  -> .2
 *   default' after a .2       -> .3
 *   default' after a .3       -> .4
 *   (after a .4 the glyph stays default, so the cycle restarts)
 * The same four rules repeat with one "spacing" glyph (space and other empty glyphs) between,
 * so the rotation carries across word spaces: "ink ink ink" does not repeat the same three shapes.
 */
import { Font, Glyph, Path } from 'opentype.js';
import { inkGlyph, hashSeed, type Cmd, type InkParams } from './type-ink';

export type BuildOptions = {
  familyName: string;
  styleName?: string;
  params: InkParams;
  /** One seed per variant: [default, .2, .3, .4]. */
  seeds: [number, number, number, number];
  /** Only these characters (plus .notdef). Undefined = every encoded glyph. */
  chars?: Iterable<string>;
};

export type BuiltFont = {
  font: any;
  buffer: ArrayBuffer;
  glyphCount: number;
  variantGlyphs: number;
};

export const VARIANT_SUFFIX = ['', '.2', '.3', '.4'] as const;

/** Basic Latin + Latin-1 Supplement + common punctuation: the default export character set. */
export function latinCharset(): string[] {
  const out: string[] = [];
  for (let c = 0x20; c <= 0x7e; c++) out.push(String.fromCodePoint(c));
  for (let c = 0xa0; c <= 0xff; c++) out.push(String.fromCodePoint(c));
  for (const c of [0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2022, 0x2026, 0x2039, 0x203a, 0x20ac, 0x2122, 0x0152, 0x0153, 0x0160, 0x0161, 0x0178, 0x017d, 0x017e]) out.push(String.fromCodePoint(c));
  return out;
}

export function familyOf(font: any): string {
  const n = font?.names ?? {};
  const pick = (k: string) => n.typoFamilyName?.en ?? n.preferredFamily?.en ?? n.windows?.[k]?.en ?? n.unicode?.[k]?.en ?? n.macintosh?.[k]?.en ?? n[k]?.en;
  return (n.windows?.preferredFamily?.en ?? n.preferredFamily?.en ?? pick('fontFamily') ?? 'Untitled').trim();
}
export function styleOf(font: any): string {
  const n = font?.names ?? {};
  return (n.windows?.fontSubfamily?.en ?? n.fontSubfamily?.en ?? n.unicode?.fontSubfamily?.en ?? 'Regular').trim();
}

const cache = new Map<string, Cmd[]>();
const cacheKey = (gi: number, v: number, seed: number, p: InkParams) => `${gi}|${v}|${seed}|${p.spread}|${p.roughness}|${p.wobble}|${p.gaps}|${p.gapDepth}|${p.pool ?? 0}|${p.jitter ?? 0}`;
export function clearInkCache() { cache.clear(); }

/** Roughened commands for base glyph index `gi`, variant v (0..3). Memoised per parameter set. */
export function variantCommands(base: any, gi: number, v: number, seeds: readonly number[], params: InkParams): Cmd[] {
  const seed = hashSeed(seeds[v] ?? v, gi);
  const key = cacheKey(gi, v, seed, params);
  const hit = cache.get(key);
  if (hit) return hit;
  const g = base.glyphs.get(gi);
  const cmds = inkGlyph((g.path?.commands ?? []) as Cmd[], params, seed, base.unitsPerEm);
  if (cache.size > 6000) cache.clear();
  cache.set(key, cmds);
  return cmds;
}

function pathOf(cmds: Cmd[]): any {
  const p = new Path();
  for (const c of cmds) {
    if (c.type === 'M') p.moveTo(c.x, c.y);
    else if (c.type === 'L') p.lineTo(c.x, c.y);
    else if (c.type === 'Q') p.quadraticCurveTo(c.x1, c.y1, c.x, c.y);
    else if (c.type === 'C') p.curveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
    else p.close();
  }
  return p;
}

function safeName(name: string | null | undefined, gi: number, unicode?: number) {
  const n = (name ?? '').replace(/[^A-Za-z0-9._]/g, '');
  if (n && n !== '.notdef' && /^[A-Za-z_]/.test(n)) return n;
  if (unicode != null) return 'uni' + unicode.toString(16).toUpperCase().padStart(4, '0');
  return 'glyph' + gi;
}

/** Build the ink font. Heavy for big character sets; preview builds pass only the tester characters. */
export function buildInkFont(base: any, opts: BuildOptions): BuiltFont {
  const upm = base.unitsPerEm;
  // Collect the base glyphs to include, keyed by glyph index, with all their code points.
  const picked = new Map<number, Set<number>>();
  const addChar = (ch: string) => {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) return; // control characters
    const gi = base.charToGlyphIndex(ch);
    if (!gi) return;
    if (!picked.has(gi)) picked.set(gi, new Set());
    picked.get(gi)!.add(cp);
  };
  if (opts.chars) for (const ch of opts.chars) addChar(ch);
  else {
    for (let gi = 1; gi < base.glyphs.length; gi++) {
      const g = base.glyphs.get(gi);
      const us: number[] = g.unicodes?.length ? g.unicodes : g.unicode != null ? [g.unicode] : [];
      for (const u of us) addChar(String.fromCodePoint(u));
    }
  }
  if (!picked.has(base.charToGlyphIndex(' ')) && base.charToGlyphIndex(' ')) addChar(' ');

  const spacing: number[] = []; // glyph indices with no outline (space etc.)
  const inked: number[] = [];
  for (const gi of [...picked.keys()].sort((a, b) => a - b)) {
    const g = base.glyphs.get(gi);
    (g.path?.commands?.length ? inked : spacing).push(gi);
  }

  if (1 + spacing.length + inked.length * 4 > 65535) {
    throw new Error(`Too many glyphs: ${inked.length} x 4 variants exceeds the 65535 glyph limit. Use a smaller character set.`);
  }

  const notdefSrc = base.glyphs.get(0);
  const glyphs: any[] = [
    new Glyph({ name: '.notdef', unicode: undefined, advanceWidth: notdefSrc?.advanceWidth ?? Math.round(upm / 2), path: notdefSrc?.path ?? new Path() }),
  ];
  const used = new Set<string>(['.notdef']);
  const uniqueName = (n: string) => { let k = n, i = 1; while (used.has(k)) k = `${n}_${i++}`; used.add(k); return k; };
  const baseNames = new Map<number, string>();
  const mkGlyph = (gi: number, path: any, suffix: string, withUnicode: boolean) => {
    const g = base.glyphs.get(gi);
    const cps = [...(picked.get(gi) ?? [])].sort((a, b) => a - b);
    if (!baseNames.has(gi)) baseNames.set(gi, safeName(g.name, gi, cps[0]));
    const glyph = new Glyph({
      name: uniqueName(baseNames.get(gi)! + suffix),
      unicode: withUnicode ? cps[0] : undefined,
      advanceWidth: g.advanceWidth ?? 0,
      path,
    });
    if (withUnicode && cps.length > 1) glyph.unicodes = cps;
    return glyph;
  };

  for (const gi of spacing) glyphs.push(mkGlyph(gi, new Path(), '', true));
  const spacingIds = spacing.map((_, i) => 1 + i);
  const firstInked = glyphs.length;
  const nInk = inked.length;
  for (let v = 0; v < 4; v++) {
    for (const gi of inked) {
      glyphs.push(mkGlyph(gi, pathOf(variantCommands(base, gi, v, opts.seeds, opts.params)), VARIANT_SUFFIX[v], v === 0));
    }
  }

  const n = base.names ?? {};
  const os2 = base.tables?.os2 ?? {};
  const font: any = new Font({
    familyName: opts.familyName,
    styleName: opts.styleName ?? 'Regular',
    unitsPerEm: upm,
    ascender: base.ascender,
    descender: Math.min(0, base.descender),
    weightClass: os2.usWeightClass ?? 400,
    italicAngle: base.tables?.post?.italicAngle ?? 0,
    designer: 'LikeBirds Studio (ink-print variant)',
    description: `Ink-print variant generated from ${familyOf(base)} ${styleOf(base)}.`,
    copyright: n.copyright?.en ?? n.windows?.copyright?.en ?? undefined,
    license: n.license?.en ?? n.windows?.license?.en ?? undefined,
    licenseURL: n.licenseURL?.en ?? n.windows?.licenseURL?.en ?? undefined,
    version: '1.000',
    glyphs,
  } as any);

  if (nInk > 0) font.tables.gsub = caltTable(firstInked, nInk, spacingIds);
  const buffer: ArrayBuffer = font.toArrayBuffer();
  return { font, buffer, glyphCount: glyphs.length, variantGlyphs: nInk * 3 };
}

/** GSUB with one `calt` feature that rotates default -> .2 -> .3 -> .4 -> default. */
function caltTable(first: number, n: number, spacingIds: number[]) {
  const range = (k: number) => ({ format: 2, ranges: [{ start: first + k * n, end: first + k * n + n - 1, index: 0 }] });
  const singles = [1, 2, 3].map((k) => ({
    lookupType: 1,
    lookupFlag: 0,
    subtables: [{ substFormat: 1, coverage: range(0), deltaGlyphId: k * n }],
  }));
  const rules: any[] = [];
  for (const gap of spacingIds.length ? [false, true] : [false]) {
    for (let k = 0; k < 3; k++) {
      // backtrack[0] is the glyph right before the input
      const back = gap ? [{ format: 1, glyphs: spacingIds }, range(k)] : [range(k)];
      rules.push({
        substFormat: 3,
        backtrackCoverage: back,
        inputCoverage: [range(0)],
        lookaheadCoverage: [],
        lookupRecords: [{ sequenceIndex: 0, lookupListIndex: k }],
      });
    }
  }
  const langSys = { reserved: 0, reqFeatureIndex: 0xffff, featureIndexes: [0] };
  return {
    version: 1,
    scripts: ['DFLT', 'latn'].map((tag) => ({ tag, script: { defaultLangSys: langSys, langSysRecords: [] } })),
    features: [{ tag: 'calt', feature: { featureParams: 0, lookupListIndexes: [3] } }],
    lookups: [...singles, { lookupType: 6, lookupFlag: 0, subtables: rules }],
  };
}
