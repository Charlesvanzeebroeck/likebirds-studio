/**
 * GET    /api/content/<collection>/<id>
 * PUT    /api/content/<collection>/<id>   body = entry data (JSON). Astro validates it against
 *        the Zod schema in src/content.config.ts on reload; schema errors show in the dev overlay.
 * DELETE /api/content/<collection>/<id>
 */
import type { APIRoute } from 'astro';
import { devOnly, json, readContent, writeContent, deleteContent } from '../../../lib/store';

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
  const guard = devOnly(); if (guard) return guard;
  try { const d = readContent(params.collection!, params.id!); return d ? json(d) : json({ error: 'not found' }, 404); }
  catch (e) { return json({ error: (e as Error).message }, 400); }
};

export const PUT: APIRoute = async ({ params, request }) => {
  const guard = devOnly(); if (guard) return guard;
  try { const id = writeContent(params.collection!, params.id!, await request.json()); return json({ ok: true, id }); }
  catch (e) { return json({ error: (e as Error).message }, 400); }
};

export const DELETE: APIRoute = ({ params }) => {
  const guard = devOnly(); if (guard) return guard;
  try { deleteContent(params.collection!, params.id!); return json({ ok: true }); }
  catch (e) { return json({ error: (e as Error).message }, 400); }
};
