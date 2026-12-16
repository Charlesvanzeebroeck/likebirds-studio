/**
 * LikeBirds studio integration.
 *
 * 1. Dev-only routes. The Brand Hub, the tools and the API live in src/studio/
 *    (hub/, tools/, api/) and are injected as routes only by `astro dev`.
 *    `astro build` never sees them, so the production build is the website only.
 *    scripts/check-dist.mjs verifies that after every build.
 * 2. Token live sync. tokens.json is rebuilt into generated/tokens.css + tokens.ts
 *    on every change; Vite hot-reloads the CSS in every open page.
 * 3. Asset live sync. When public/assets/manifest.json changes, a custom HMR event
 *    `lb:assets-updated` goes to every open page; src/lib/assets-client.ts re-resolves
 *    image URLs with the new cache-busting version.
 */
import type { AstroIntegration } from 'astro';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTokens } from '../src/design-system/build-tokens.ts';

const STUDIO_DIRS = ['hub', 'tools', 'api'] as const;

function walk(dir: string): string[] {
  let out: string[] = [];
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return out; }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (/\.(astro|ts)$/.test(e) && !e.startsWith('_')) out.push(p);
  }
  return out;
}

export function studioRoutes(root: string) {
  const studio = join(root, 'src', 'studio');
  const routes: { pattern: string; entrypoint: string; prerender: boolean }[] = [];
  for (const d of STUDIO_DIRS) {
    for (const file of walk(join(studio, d))) {
      let rel = relative(studio, file).split(sep).join('/').replace(/\.(astro|ts)$/, '');
      rel = rel.replace(/\/index$/, '');
      routes.push({ pattern: '/' + rel, entrypoint: file, prerender: false });
    }
  }
  return routes;
}

export default function studio(): AstroIntegration {
  return {
    name: 'likebirds-studio',
    hooks: {
      'astro:config:setup': ({ command, injectRoute, updateConfig, config, logger }) => {
        const root = fileURLToPath(config.root);
        const tokensDir = join(root, 'src', 'design-system');
        buildTokens(tokensDir);

        if (command !== 'dev') {
          logger.info('studio routes (hub, tools, api) excluded from this build');
          return;
        }
        const routes = studioRoutes(root);
        for (const r of routes) injectRoute(r);
        logger.info(`studio routes injected for dev: ${routes.map((r) => r.pattern).join(', ')}`);

        const manifestPath = join(root, 'public', 'assets', 'manifest.json');
        const tokensPath = join(tokensDir, 'tokens.json');
        updateConfig({
          vite: {
            plugins: [
              {
                name: 'likebirds-live-sync',
                configureServer(server) {
                  server.watcher.add([tokensPath, manifestPath]);
                  server.watcher.on('change', (file) => {
                    if (file === tokensPath) {
                      try {
                        buildTokens(tokensDir);
                        server.ws.send({ type: 'custom', event: 'lb:tokens-updated', data: {} });
                      } catch (e) {
                        logger.error(`tokens.json: ${(e as Error).message}`);
                      }
                    }
                    if (file === manifestPath) {
                      let updatedAt = Date.now();
                      try { updatedAt = JSON.parse(readFileSync(manifestPath, 'utf8')).updatedAt; } catch {}
                      server.ws.send({ type: 'custom', event: 'lb:assets-updated', data: { updatedAt } });
                    }
                  });
                },
              },
            ],
          },
        });
      },
    },
  };
}
