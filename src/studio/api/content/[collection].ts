/** GET /api/content/<collection> -> [{ id, data }] */
import type { APIRoute } from 'astro';
import { devOnly, json, listContent } from '../../lib/store';

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
  const guard = devOnly(); if (guard) return guard;
  try { return json(listContent(params.collection!)); }
  catch (e) { return json({ error: (e as Error).message }, 400); }
};
