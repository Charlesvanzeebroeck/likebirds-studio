/**
 * GET    /api/assets                -> manifest
 * POST   /api/assets  (multipart)   -> save or replace. Fields: file (Blob) or svg (text),
 *        name, category, credit, source, license, tags (comma list), width, height, standIn, warnings (JSON)
 * PATCH  /api/assets  (json)        -> { name, active?, credit?, source?, tags?, standIn? }
 * DELETE /api/assets?name=...
 */
import type { APIRoute } from 'astro';
import { devOnly, json, readManifest, saveAsset, updateAsset, deleteAsset } from '../lib/store';

export const prerender = false;

export const GET: APIRoute = () => devOnly() ?? json(readManifest());

export const POST: APIRoute = async ({ request }) => {
  const guard = devOnly(); if (guard) return guard;
  try {
    const form = await request.formData();
    const file = form.get('file');
    const svg = form.get('svg');
    let bytes: Uint8Array, mime: string;
    if (file instanceof Blob) { bytes = new Uint8Array(await file.arrayBuffer()); mime = file.type || 'application/octet-stream'; }
    else if (typeof svg === 'string' && svg.includes('<svg')) { bytes = new TextEncoder().encode(svg); mime = 'image/svg+xml'; }
    else return json({ error: 'Send a file or svg markup' }, 400);
    const num = (k: string) => (form.get(k) ? Number(form.get(k)) : undefined);
    const str = (k: string) => (form.get(k) as string | null) ?? undefined;
    const asset = saveAsset({
      name: str('name') ?? '', category: str('category') as any, bytes, mime,
      width: num('width'), height: num('height'),
      credit: str('credit'), source: str('source'), license: str('license'),
      tags: str('tags')?.split(',').map((t) => t.trim()).filter(Boolean),
      standIn: str('standIn') === 'true',
      warnings: str('warnings') ? JSON.parse(str('warnings')!) : [],
    });
    return json(asset, 201);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
};

export const PATCH: APIRoute = async ({ request }) => {
  const guard = devOnly(); if (guard) return guard;
  try {
    const body = await request.json();
    return json(updateAsset(body.name, body));
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
};

export const DELETE: APIRoute = ({ url }) => {
  const guard = devOnly(); if (guard) return guard;
  try { deleteAsset(url.searchParams.get('name') ?? ''); return json({ ok: true }); }
  catch (e) { return json({ error: (e as Error).message }, 400); }
};
