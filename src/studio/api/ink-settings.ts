/**
 * GET /api/ink-settings -> the Type tool's saved settings (sliders, seeds, family name, base font)
 * PUT /api/ink-settings -> save them to src/design-system/ink-settings.json (in the repo, so they
 *                          survive reloads and travel with Git). Nothing imports that file, so saving
 *                          does not hot-reload open pages.
 */
import type { APIRoute } from 'astro';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { devOnly, json, ROOT } from '../lib/store';

export const prerender = false;
const FILE = join(ROOT, 'src', 'design-system', 'ink-settings.json');

export const GET: APIRoute = () => {
  const guard = devOnly(); if (guard) return guard;
  if (!existsSync(FILE)) return json(null);
  try { return json(JSON.parse(readFileSync(FILE, 'utf8'))); } catch (e) { return json({ error: (e as Error).message }, 500); }
};

export const PUT: APIRoute = async ({ request }) => {
  const guard = devOnly(); if (guard) return guard;
  try {
    const s = await request.json();
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const params = Object.fromEntries(Object.entries(s.params ?? {}).map(([k, v]) => [k, num(v)]).filter(([, v]) => v !== undefined));
    const seeds = Array.isArray(s.seeds) ? s.seeds.slice(0, 4).map((v: unknown) => Math.abs(Math.round(Number(v) || 0))) : undefined;
    const out = { params, seeds, family: typeof s.family === 'string' ? s.family.slice(0, 80) : undefined, base: typeof s.base === 'string' ? s.base.slice(0, 300) : undefined, savedAt: new Date().toISOString() };
    writeFileSync(FILE, JSON.stringify(out, null, 2) + '\n');
    return json({ ok: true, savedAt: out.savedAt });
  } catch (e) { return json({ error: (e as Error).message }, 400); }
};
