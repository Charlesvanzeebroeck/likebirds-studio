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
  Brand-asset tools (`/tools/instagram`, `print`, `floorplan`, `slides`, `email`) share `src/studio/tools/_TemplateTool.astro`
  and the client `src/studio/lib/tpl/tool.ts`; templates live in `src/studio/lib/tpl/<tool>.ts`, drawn with `tpl/kit.ts`,
  default copy in `tpl/content.ts`. Add a template = add an object to that tool's list.
  Browser helpers: `src/studio/lib/client.ts` (`api`, `getTokens`, `putTokens`, `listContent`,
  `putContent`, `deleteContent`, `getManifest`, `toast`, `cssVar`, `download`). Studio chrome CSS: `src/studio/studio.css`
  (`.studio-panel`, `.studio-tool`, `.studio-tool__controls`, `.studio-stage`, `.field`, `.row`, `button.secondary`, `.warn`).
- Disk is the source of truth. API (dev only):
  - `GET/POST/PATCH/DELETE /api/assets` (see `src/studio/api/assets.ts`), store logic in `src/studio/lib/store.ts`.
  - `GET/PUT /api/tokens` (whole tokens.json).
  - `GET /api/content/<collection>`, `GET/PUT/DELETE /api/content/<collection>/<id>`.
- Tokens: `src/design-system/tokens.json` is master. **Linen is the only palette** (Charles, 16 Dec): no direction switching in the UI. `build-tokens.ts` generates `generated/tokens.css` (CSS vars, `--lb-*`;
  `:root` = active direction, `[data-direction="<id>"]` = each direction) and `generated/tokens.ts`
  (`tokens`, `activeDirection`, `resolved[id]`, `active`, `contrast`). In dev, editing tokens.json rebuilds and hot-reloads.
  **Never hardcode a brand value (colour, font, size, easing) outside tokens.json.** Read them from CSS vars or `generated/tokens.ts`.
- The press run (`src/studio/lib/press.ts`) is the studio's one motion language: a roller sweeps the sheet top to
  bottom and ink bites in (speckle to solid, a near-binary mask, never a fade). Pass 1 = key plate (type, engravings,
  photos as ink monotone), pass 2 = colour plate (photos in colour, landing off register and settling). `tpl/kit.ts`
  applies it automatically when `Env.press` is set (`text`, `photo`, `cutout`, plan linework; `inked()` for custom
  drawing); the poster uses it for its type, photo and wordmark, the teaser for its welcome line and logo. Template
  tools play it on select ("Run the press" + scrub) and export it as MP4/WebM. Paper gets `paperGrain`. No slide-up or
  fade-in entrances.
- Motion: `src/design-system/motion.ts` (`preset(id)`, `bezier`, `easing(name)`, `stepped`, `reducedMotion`). Five presets:
  perch-and-snap, library-slip-pull, making-room, intaglio-ink-bite, daylight-drift. Each needs a reduced-motion fallback.
- Assets: `public/assets/<category>/` + `public/assets/manifest.json`. Resolve every image through `src/lib/assets.ts`
  (`resolveAsset`, `assetUrl`, `assetsIn`) so URLs carry `?v=updatedAt`. Elements with `data-asset="<name>"` are re-resolved
  live by `src/lib/assets-client.ts`, which also re-dispatches `lb:assets-updated` / `lb:tokens-updated` window events.
  Missing assets render as a quiet paper-alt plate. In canvas tools, draw a missing asset as an unlabelled hatched plate
  (`placeholderBox` / `tpl/kit.ts` `photo()`); never print `[placeholder]` in a design.
  Expected asset names (from plan section 9): `logo-wordmark`, `logo-mark`, `bird-<species>` (engravings),
  `floorplan-ground`, `floorplan-first`, `photo-<what>` (space), `portrait-<member-id>`, `cover-<book-id>`, `texture-paper`,
  `layout-poster-story`, `layout-poster-a3`.
- Content: `src/content/{programme,members,books,quotes,copy}/*.json`, schemas in `src/content.config.ts`.
  In tools, load content server-side in the page frontmatter with `getCollection` and pass it to the client as JSON
  (`<script type="application/json" id="...">` or `define:vars`), or fetch `/api/content/...` at runtime.
- Shared site components: `src/design-system/components/` (Asset, Button, ProgrammeCard, BookCard, ExchangeColumn, MemberQuote, TryOutCTA, SiteHeader, SiteFooter).

## Content and look rules (from Charles)
- Content: real LikeBirds copy where it exists (src/content, `tpl/content.ts` REAL). Where it doesn't, write a plausible
  `draft` (status "draft", source says what to confirm): real books, believable first names, dates in 2027. Designs never show
  bracketed placeholders.
- Editorial, not web cards: one big image and one big title carry each piece. No spec-sheet tables, no label/value rows,
  few rules and labels, generous space. Palette is Linen (paper, ink, one green accent).
- Big-title face is the ink-print font "LikeBirds Ink" (public/assets/fonts/likebirds-ink-*.woff2, made in /tools/type
  from Instrument Serif). Ink is decorative: only big titles use it. Resolved tokens keep `type.family.display` plain
  and add `type.family.hero` = ink (build-tokens `withInkDisplay`, mirrored in render-kit `fetchTokens`). On canvas,
  display text at or above `type.heroFrom` (share of sheet width, 0.09) switches to hero (kit `faceFor`, render-kit
  `setType`); `plain: true` keeps quotes and names plain. On the site only `.lb-display-xl` uses `--lb-font-hero`.
  Never hardcode a font family in a tool: read the tokens, so a Type tool change reaches every tool. The original stack is
  `display-base`. "Register in tokens" in the Type tool replaces it, so a new export updates every tool and the site.
  The Type tool saves its sliders, seeds, family name and base font to `src/design-system/ink-settings.json` on every
  change (and on "Save settings"); it reopens on them. Register also builds the italic (or regular) companion of the
  base with the same settings. Never add canvas letter-spacing to the Ink face: it switches calt off.
- Images: fill everything. Use the library (Charles's generated images: `bird-swallow` cut-out, `photo-table-noon`,
  `photo-book-swap`, all flagged `standIn` with their source). No old LikeBirds photos.
- No-fluff rule: no decorative stamps, handwriting, decorative captions, mono kickers over every heading, emojis.
- Never show Vicky as a face. No school imagery.

## Libraries (fixed)
WebCodecs `VideoEncoder` + `mediabunny` (MP4/WebM), `pdf-lib` (A3 PDF with bleed), `opentype.js` (fonts), `wawoff2` (WOFF2). Installed already.

## Verifying
- The dev server is already running on http://localhost:4321 (Astro 7 runs it as a background daemon: `npx astro dev status|logs|stop`). Don't stop it; it hot-reloads.
- Screenshot + console errors: `node scripts/shot.mjs <url> <out.png> [width] [height]` (headless Chrome via playwright-core).
- Type check: `npx astro check` (fix errors in your own files).
- Production build: `npm run build` (website only, must pass `check-dist`).
