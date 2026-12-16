/**
 * Disk store used by the dev-only API routes. Disk is the source of truth:
 * public/assets/ + manifest.json, src/content/, src/design-system/tokens.json.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync, readdirSync, renameSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import type { Asset, Manifest, Category } from '../../lib/assets-core';
import { CATEGORIES, baseName } from '../../lib/assets-core';

export const ROOT = process.cwd();
export const ASSETS_DIR = join(ROOT, 'public', 'assets');
export const MANIFEST = join(ASSETS_DIR, 'manifest.json');
export const TOKENS = join(ROOT, 'src', 'design-system', 'tokens.json');
export const CONTENT_DIR = join(ROOT, 'src', 'content');
export const COLLECTIONS = ['programme', 'members', 'books', 'quotes', 'copy'] as const;

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: { 'content-type': 'application/json' } });
}
export function devOnly(): Response | null {
  return import.meta.env.DEV ? null : new Response(null, { status: 404 });
}

/** Atomic write: write to a temp file then rename, so watchers never read half a file. */
export function writeAtomic(path: string, data: string | Uint8Array) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

export function readManifest(): Manifest {
  if (!existsSync(MANIFEST)) return { updatedAt: 0, assets: [] };
  return JSON.parse(readFileSync(MANIFEST, 'utf8'));
}
export function writeManifest(m: Manifest) {
  m.updatedAt = Date.now();
  m.assets.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  writeAtomic(MANIFEST, JSON.stringify(m, null, 2) + '\n');
}

export const slug = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');

const MIME_EXT: Record<string, string> = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/svg+xml': '.svg',
  'font/otf': '.otf', 'font/ttf': '.ttf', 'font/woff2': '.woff2', 'font/woff': '.woff', 'application/pdf': '.pdf',
};

export type SaveInput = {
  name: string; category: Category; bytes: Uint8Array; mime: string;
  width?: number; height?: number; credit?: string; source?: string; license?: string; tags?: string[];
  standIn?: boolean; warnings?: string[];
};

export function saveAsset(input: SaveInput): Asset {
  if (!CATEGORIES.includes(input.category)) throw new Error(`Unknown category "${input.category}"`);
  const name = slug(input.name);
  if (!name) throw new Error('Name is required');
  if (input.category === 'engravings' && !input.credit?.trim()) throw new Error('Credit is required for engravings');
  const ext = MIME_EXT[input.mime] ?? (extname(input.name) || '.bin');
  const m = readManifest();
  const existing = m.assets.find((a) => a.name === name);
  // A replaced asset may change format: remove the old file.
  if (existing && existing.file !== `${input.category}/${name}${ext}`) {
    try { unlinkSync(join(ASSETS_DIR, existing.file)); } catch {}
  }
  const file = `${input.category}/${name}${ext}`;
  writeAtomic(join(ASSETS_DIR, file), input.bytes);
  const now = Date.now();
  const base = baseName(name);
  const siblings = m.assets.filter((a) => a.base === base && a.name !== name);
  const asset: Asset = {
    name, base, category: input.category, file, mime: input.mime,
    width: input.width, height: input.height,
    credit: input.credit?.trim() || existing?.credit, source: input.source?.trim() || existing?.source,
    license: input.license?.trim() || existing?.license,
    tags: input.tags ?? existing?.tags ?? [],
    active: existing ? existing.active : siblings.length === 0,
    standIn: input.standIn ?? existing?.standIn ?? false,
    warnings: input.warnings ?? [],
    createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  m.assets = m.assets.filter((a) => a.name !== name).concat(asset);
  writeManifest(m);
  return asset;
}

export function updateAsset(name: string, patch: Partial<Asset>): Asset {
  const m = readManifest();
  const a = m.assets.find((x) => x.name === name);
  if (!a) throw new Error(`No asset "${name}"`);
  if (patch.active) for (const s of m.assets) if (s.base === a.base) s.active = false;
  const allowed: (keyof Asset)[] = ['active', 'credit', 'source', 'license', 'tags', 'standIn', 'warnings'];
  for (const k of allowed) if (k in patch) (a as any)[k] = (patch as any)[k];
  a.updatedAt = Date.now();
  writeManifest(m);
  return a;
}

export function deleteAsset(name: string) {
  const m = readManifest();
  const a = m.assets.find((x) => x.name === name);
  if (!a) throw new Error(`No asset "${name}"`);
  try { unlinkSync(join(ASSETS_DIR, a.file)); } catch {}
  m.assets = m.assets.filter((x) => x.name !== name);
  if (a.active) { const next = m.assets.find((x) => x.base === a.base); if (next) next.active = true; }
  writeManifest(m);
}

// --- tokens ---------------------------------------------------------------
export function readTokens(): any { return JSON.parse(readFileSync(TOKENS, 'utf8')); }
export function writeTokens(t: any) {
  if (!t?.meta?.activeDirection || !t?.shared || !t?.directions?.[t.meta.activeDirection]) {
    throw new Error('tokens.json needs meta.activeDirection, shared and a matching direction');
  }
  writeAtomic(TOKENS, JSON.stringify(t, null, 2) + '\n');
}

// --- content --------------------------------------------------------------
export function assertCollection(c: string): asserts c is (typeof COLLECTIONS)[number] {
  if (!(COLLECTIONS as readonly string[]).includes(c)) throw new Error(`Unknown collection "${c}"`);
}
export function listContent(c: string) {
  assertCollection(c);
  const dir = join(CONTENT_DIR, c);
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ id: f.slice(0, -5), data: JSON.parse(readFileSync(join(dir, f), 'utf8')) }));
}
export function readContent(c: string, id: string) {
  assertCollection(c);
  const p = join(CONTENT_DIR, c, `${slug(id)}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}
export function writeContent(c: string, id: string, data: unknown) {
  assertCollection(c);
  const s = slug(id);
  if (!s) throw new Error('id is required');
  writeAtomic(join(CONTENT_DIR, c, `${s}.json`), JSON.stringify(data, null, 2) + '\n');
  return s;
}
export function deleteContent(c: string, id: string) {
  assertCollection(c);
  unlinkSync(join(CONTENT_DIR, c, `${slug(id)}.json`));
}
