/**
 * GET /api/tokens -> tokens.json (+ contrast report)
 * PUT /api/tokens -> replace tokens.json (whole document). The dev server rebuilds
 *                    tokens.css and hot-reloads every open page.
 */
import type { APIRoute } from 'astro';
import { devOnly, json, readTokens, writeTokens } from '../lib/store';

export const prerender = false;

export const GET: APIRoute = () => devOnly() ?? json(readTokens());

export const PUT: APIRoute = async ({ request }) => {
  const guard = devOnly(); if (guard) return guard;
  try { const t = await request.json(); writeTokens(t); return json({ ok: true }); }
  catch (e) { return json({ error: (e as Error).message }, 400); }
};
