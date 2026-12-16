/**
 * POST /api/fonts-woff2?op=compress    body: OTF/TTF bytes -> WOFF2 bytes
 * POST /api/fonts-woff2?op=decompress  body: WOFF2 bytes   -> OTF/TTF bytes
 *
 * Dev-only helper for Tool 4 (Ink-Print Type). wawoff2 is an Emscripten CommonJS build that
 * reads its WASM through Node's require/fs, so it runs here in Node rather than in the browser.
 */
import type { APIRoute } from 'astro';
import { createRequire } from 'node:module';
import { devOnly, json } from '../lib/store';

export const prerender = false;

const require = createRequire(import.meta.url);

export const POST: APIRoute = async ({ request, url }) => {
  const guard = devOnly(); if (guard) return guard;
  const op = url.searchParams.get('op');
  if (op !== 'compress' && op !== 'decompress') return json({ error: 'op must be compress or decompress' }, 400);
  try {
    const input = new Uint8Array(await request.arrayBuffer());
    if (!input.byteLength) return json({ error: 'Empty body' }, 400);
    const wawoff2 = require('wawoff2') as { compress(b: Uint8Array): Promise<Uint8Array>; decompress(b: Uint8Array): Promise<Uint8Array> };
    const out = op === 'compress' ? await wawoff2.compress(input) : await wawoff2.decompress(input);
    return new Response(new Uint8Array(out) as unknown as BodyInit, {
      status: 200,
      headers: { 'content-type': op === 'compress' ? 'font/woff2' : 'font/otf' },
    });
  } catch (e) {
    return json({ error: `WOFF2 ${op} failed: ${(e as Error).message}` }, 400);
  }
};
