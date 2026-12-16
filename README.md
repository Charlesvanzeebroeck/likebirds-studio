# LikeBirds Studio

One Astro + TypeScript app: the website prototype, the Brand Hub, the four tools and the design-system tokens.
Built from `plans/likebirds-studio-build-plan.md`. It runs on a **neutral grey placeholder direction** until Charles's
logo, type, palette and homepage design arrive (plan section 9). Never show the placeholder look to Vicky.

## Run it

```bash
npm install
npm run dev        # http://localhost:4321  (website + /hub + /tools, live reload)
npm run build      # website only -> dist/, then checks dist/ has no hub/, tools/ or api/
npm run preview    # serve dist/
```

Needs Node 22.18+ (token build uses Node's TypeScript stripping). Astro 7 runs `astro dev` as a background
process: `npx astro dev status`, `npx astro dev logs`, `npx astro dev stop`. If you add a new page under
`src/studio/`, restart the dev server so the route is injected.

## Where things are

| | |
|---|---|
| Website | `/`, `/try-out`, `/programme`, `/prices`, `/about` (`src/pages/`) |
| Brand Hub (dev only) | `/hub` overview, `/hub/library` (drag/paste intake), `/hub/design-system` (specimens + token editor), `/hub/directions` (switcher, side by side), `/hub/content` (content forms) |
| Tool 1 Living Talk Poster | `/tools/poster`: Intaglio / Folio / Lamp; 9:16, 4:5, A3; PNG, MP4/WebM loop, A3 PNG 300 dpi, A3 PDF with 3 mm bleed |
| Tool 2 Pitch Teaser | `/tools/teaser`: 5 s 16:9, beat timing sliders, MP4/WebM 30 fps, PNG frame |
| Tool 3 Exchange Grid | `/tools/grid`: homepage components at 1440/390, Making Room + Library-Slip Pull, easing editor, save to tokens |
| Tool 4 Ink-Print Type | `/tools/type`: 4 ink variants per glyph, `calt` rotation, OTF + WOFF2 export, register as font token |
| Tokens | `src/design-system/tokens.json` (master) -> `generated/tokens.css` + `tokens.ts` |
| Content | `src/content/{programme,members,books,quotes,copy}/*.json` (schemas in `src/content.config.ts`) |
| Assets | `public/assets/<category>/` + `manifest.json` (add them through `/hub/library`) |

Rules for contributors (and Claude): `AGENTS.md`.

## Handing over your design

Drop or paste into `/hub/library`: `logo-wordmark` and `logo-mark` (logos), fonts (fonts), engravings `bird-<species>`
(credit required), `floorplan-ground` / `floorplan-first` (SVG), photos `photo-<what>` (space), poster references
`layout-poster-story` / `layout-poster-a3` and `layout-homepage-desktop` / `-mobile` (layouts).
Then in `/hub/directions` duplicate the placeholder as "Charles v1", set your palette and type in `/hub/design-system`,
and make it active. Site, hub and tools restyle from the tokens.

## Tool 4 notes

- Roughening: plain path math on opentype.js commands (curves flattened, seeded noise along normals, spread offset, pressure-gap notches). paper.js is not used.
- `calt`: written directly by opentype.js as a GSUB chained-context lookup (type 6, format 3). Verified with HarfBuzz: `aaaa` shapes to `a a.2 a.3 a.4`. No fontTools needed.
- WOFF2: compressed with wawoff2 in a dev-only API route (`/api/fonts-woff2`).
