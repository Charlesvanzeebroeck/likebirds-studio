/**
 * Asset helpers without the manifest import, safe for browser modules (importing the
 * manifest JSON in a client module makes Vite reload the page on every hub save).
 * Asset URL helper. Every image URL in the site, hub and tools goes through here.
 * Appends `?v=<updatedAt>` so a replaced file shows up without a hard reload
 * (images in public/ are not hot-reloaded by Vite).
 *
 * Names: an asset has a base name ("bird-heron") and optional variants ("bird-heron.v2").
 * `resolveAsset("bird-heron")` returns the variant marked active, else the base file.
 */

export const CATEGORIES = ['engravings', 'floorplans', 'portraits', 'space', 'textures', 'logos', 'covers', 'fonts', 'layouts'] as const;
export type Category = (typeof CATEGORIES)[number];

export type Asset = {
  name: string;            // "bird-heron" or "bird-heron.v2"
  base: string;            // "bird-heron"
  category: Category;
  file: string;            // path under public/assets, e.g. "engravings/bird-heron.png"
  mime: string;
  width?: number;
  height?: number;
  credit?: string;         // required for engravings
  source?: string;         // source file path (PSD/Figma) or archive URL
  license?: string;
  tags: string[];
  active: boolean;         // the variant used by tools and site for this base name
  standIn?: boolean;       // moodboard stand-in, flagged on the site
  warnings?: string[];
  createdAt: number;
  updatedAt: number;
};

export type Manifest = { updatedAt: number; assets: Asset[] };

export const baseName = (name: string) => name.replace(/\.v\d+$/, '');

export function resolveAsset(name: string, m: Manifest): Asset | undefined {
  const exact = m.assets.find((a) => a.name === name);
  if (exact && name.includes('.v')) return exact;
  const family = m.assets.filter((a) => a.base === baseName(name));
  return family.find((a) => a.active) ?? exact ?? family[0];
}

export function assetUrl(name: string, m: Manifest): string | null {
  const a = resolveAsset(name, m);
  return a ? `/assets/${a.file}?v=${a.updatedAt}` : null;
}

export function assetsIn(category: Category, m: Manifest): Asset[] {
  const bases = new Map<string, Asset>();
  for (const a of m.assets.filter((x) => x.category === category)) {
    const cur = bases.get(a.base);
    if (!cur || a.active) bases.set(a.base, a);
  }
  return [...bases.values()];
}
