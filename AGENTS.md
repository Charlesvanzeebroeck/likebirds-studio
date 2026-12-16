# LikeBirds Studio: rules for anyone working in this repo

Plan: `/mnt/project-files/plans/likebirds-studio-build-plan.md` (read sections 1 to 5 and 9 for your part).

## Architecture
- One Astro 7 + TypeScript app. `npm run dev` = website + Brand Hub + tools + API on port 4321.
- Website pages: `src/pages/`. Dev-only pages and API: `src/studio/hub/`, `src/studio/tools/`, `src/studio/api/`.
  `integrations/studio.ts` injects those as routes **only in `astro dev`**; `astro build` never sees them and
  `scripts/check-dist.mjs` fails the build if `dist/` has `hub/`, `tools/` or `api/`. Every studio page still starts with
  `if (!import.meta.env.DEV) return new Response(null, { status: 404 });` in its frontmatter.
  Files starting with `_` in `src/studio/**` are not routed (use them for partials).
- Studio pages use `src/studio/layouts/StudioLayout.astro` (props `title`, `wide`; named slot `actions`).
  Browser helpers: `src/studio/lib/client.ts` (`api`, `getTokens`, `putTokens`, `setActiveDirection`, `listContent`,
  `putContent`, `deleteContent`, `getManifest`, `toast`, `cssVar`, `download`). Studio chrome CSS: `src/studio/studio.css`
  (`.studio-panel`, `.studio-tool`, `.studio-tool__controls`, `.studio-stage`, `.field`, `.row`, `button.secondary`, `.warn`).
- Disk is the source of truth. API (dev only):
  - `GET/POST/PATCH/DELETE /api/assets` (see `src/studio/api/assets.ts`), store logic in `src/studio/lib/store.ts`.
  - `GET/PUT /api/tokens` (whole tokens.json).
  - `GET /api/content/<collection>`, `GET/PUT/DELETE /api/content/<collection>/<id>`.
- Tokens: `src/design-system/tokens.json` is master. `build-tokens.ts` generates `generated/tokens.css` (CSS vars, `--lb-*`;
  `:root` = active direction, `[data-direction="<id>"]` = each direction) and `generated/tokens.ts`
  (`tokens`, `activeDirection`, `resolved[id]`, `active`, `contrast`). In dev, editing tokens.json rebuilds and hot-reloads.
  **Never hardcode a brand value (colour, font, size, easing) outside tokens.json.** Read them from CSS vars or `generated/tokens.ts`.
- Motion: `src/design-system/motion.ts` (`preset(id)`, `bezier`, `easing(name)`, `stepped`, `reducedMotion`). Five presets:
  perch-and-snap, library-slip-pull, making-room, intaglio-ink-bite, daylight-drift. Each needs a reduced-motion fallback.
- Assets: `public/assets/<category>/` + `public/assets/manifest.json`. Resolve every image through `src/lib/assets.ts`
  (`resolveAsset`, `assetUrl`, `assetsIn`) so URLs carry `?v=updatedAt`. Elements with `data-asset="<name>"` are re-resolved
  live by `src/lib/assets-client.ts`, which also re-dispatches `lb:assets-updated` / `lb:tokens-updated` window events.
  Missing assets render as a grey `[placeholder] <name>` box (`src/design-system/components/Asset.astro`). In canvas tools,
  draw a missing asset as a grey box labelled `[placeholder] <name>`.
  Expected asset names (from plan section 9): `logo-wordmark`, `logo-mark`, `bird-<species>` (engravings),
  `floorplan-ground`, `floorplan-first`, `photo-<what>` (space), `portrait-<member-id>`, `cover-<book-id>`, `texture-paper`,
  `layout-poster-story`, `layout-poster-a3`.
- Content: `src/content/{programme,members,books,quotes,copy}/*.json`, schemas in `src/content.config.ts`.
  In tools, load content server-side in the page frontmatter with `getCollection` and pass it to the client as JSON
  (`<script type="application/json" id="...">` or `define:vars`), or fetch `/api/content/...` at runtime.
- Shared site components: `src/design-system/components/` (Asset, Button, ProgrammeCard, BookCard, ExchangeColumn, MemberQuote, TryOutCTA, SiteHeader, SiteFooter).

## Content and look rules (from Charles)
- Real-content rule: copy is real LikeBirds content from `src/content/` or a visibly marked `[placeholder]`. No invented Talk titles, names, quotes, dates or times.
- Charles designs the look. Current direction is a **neutral grey placeholder**. Do not invent a visual style, palette, fonts or decoration.
- No-fluff rule: no decorative stamps, handwriting, FIG captions for their own sake, mono kickers over every heading, emojis.
- Never show Vicky as a face. No school imagery. Don't use Charles's old LikeBirds photos.

## Libraries (fixed)
WebCodecs `VideoEncoder` + `mediabunny` (MP4/WebM), `pdf-lib` (A3 PDF with bleed), `opentype.js` (fonts), `wawoff2` (WOFF2). Installed already.

## Verifying
- The dev server is already running on http://localhost:4321 (Astro 7 runs it as a background daemon: `npx astro dev status|logs|stop`). Don't stop it; it hot-reloads.
- Screenshot + console errors: `node scripts/shot.mjs <url> <out.png> [width] [height]` (headless Chrome via playwright-core).
- Type check: `npx astro check` (fix errors in your own files).
- Production build: `npm run build` (website only, must pass `check-dist`).
