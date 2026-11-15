# The Forces of Darkness, LLC. — daily publishing workflow

This series uses the existing Visions React website and Pages CMS. The public path is /series/forces-of-darkness-llc and each strip opens at /read/forces-of-darkness-llc/N.

## Source and art geometry

- The RexPrompt recipe uses IDs such as FOD_V01_S01.
- Full master: 3600 × 1800 pixels (2:1), including the 300-pixel masthead.
- Panels: three 1200 × 1500-pixel crops from x=0,1200,2400, y=300, in reading order.
- Canonical published art: sites/visions/public/images/pages/forces-of-darkness-llc/volume-01/strip-001.jpg and optional strip-001-panel-1.jpg through strip-001-panel-3.jpg.
- Browser image paths start at /images/...; never use /public/... in content JSON.
- The series JSON is at sites/visions/src/content/series/forces-of-darkness-llc.json.
- Approved poster and character images currently in the ChatGPT Library have not been uploaded into the repository; the included SVG wordmark is provisional.

## Record format

Each approved strip gets a dailyPages object with pageNumber, title (optional), releaseDate in YYYY-MM-DD form, publicationState, image, and optional panelImages of exactly three portrait crops.

Example JSON:

    {
      "pageNumber": 1,
      "title": "A Quarterly Review",
      "releaseDate": "2026-12-01",
      "publicationState": "scheduled",
      "image": "/images/pages/forces-of-darkness-llc/volume-01/strip-001.jpg",
      "panelImages": [
        "/images/pages/forces-of-darkness-llc/volume-01/strip-001-panel-1.jpg",
        "/images/pages/forces-of-darkness-llc/volume-01/strip-001-panel-2.jpg",
        "/images/pages/forces-of-darkness-llc/volume-01/strip-001-panel-3.jpg"
      ]
    }

States:

- draft or hidden: never appear in public daily reader, archive, or series preview.
- scheduled: appear only on/after releaseDate.
- published or absent (legacy pages): also require releaseDate to have arrived.
- The calendar uses America/New_York local dates.
- A direct /read URL is clamped to the released list; it cannot open future strips through reader navigation.

## Important confidentiality limit

This is a public GitHub repository and a static Vite site. Browser-based filtering is NOT an access-control mechanism. Even a future-dated image, if copied into public/images, is directly fetchable by URL. Branches and content files in public GitHub are also visible. Do not stage confidential or unapproved comics in public source control.

To keep strip art genuinely hidden before release, maintain all unreleased masters in private storage outside this repository. Each publication day, add only the approved due image and matching series JSON record and release through GitHub/Vercel. Fully automated secure daily publication would require a private asset store and server-side publishing job or authenticated media delivery; those are not implemented here.

## Test and merge checklist

1. Import approved poster from Library to public/images/series/forces-of-darkness-llc and update hero and homepage cover references in the series JSON.
2. Upload at least one approved 2:1 master plus optional panel crops.
3. Add its due releaseDate to dailyPages.
4. Verify desktop full-strip fit and enlargement, mobile panel-by-panel reading, archive, keyboard navigation, and direct future-number URL clamping.
5. Run npm run check and npm run build in sites/visions.
6. Review branch preview and PR diff. Do not merge unfinished art or staged sample data.

## Creator decision — 2026-11-15

**FOD_V01_S04 / Artificial Intelligence is a reader test only.** Do not publish this strip, assign a release date, change its `publicationState` to `published`, add it to public `dailyPages`, or commit its unpublished image binaries to a public branch. Keep PR #160 in draft while evaluating the desktop strip and mobile panel reader with private/local assets. The promotional image is supplied, but its use in a public release remains separate from this reader-test decision. A self-contained offline HTML preview and a lightweight web-asset ZIP were generated in the project conversation as alternatives to the larger archival ZIP; neither is deployed.

## Supplied visual assets — 2026-11-15 intake (not yet published)

- Promotional art supplied by the creator: **1672 x 941 PNG**, approved as the proposed site hero; expected web path `/images/series/forces-of-darkness-llc/hero.jpg`.
- Strip supplied: **FOD_V01_S04 — Artificial Intelligence** (matches RexPrompt `strips_v01.json`, `page: 4`, five exact dialogue lines). **Do not renumber as strip 001.**
- The supplied strip is **1536 x 768 PNG**, a web raster rather than the canonical 3600 x 1800 master. Preserve original source and provenance; do not assert print readiness.
- Web derivative target: `/images/pages/forces-of-darkness-llc/volume-01/strip-004.jpg`. Three mobile crop targets: `strip-004-panel-1.jpg`, `strip-004-panel-2.jpg`, `strip-004-panel-3.jpg`, each **512 x 658**, crop boxes x=0..512, 512..1024, 1024..1536; y=106..764. These preserve the original panel borders, dialogue, and visual beats without upscaling.
- A local asset-import ZIP and integrity manifest were prepared in the project conversation, but cannot be transferred into GitHub by the connected text-only repository actions. **The public repo does not yet contain the supplied artwork.** Import the exact creator-approved derivatives before approving this PR.
- `dailyPages` must remain empty until the creator specifies a release date and authorizes publication. Publishing state alone does not hide image files committed to a public branch.
- Test the mobile reader with the real **512 x 658** crops, not assumed 1200 x 1500 master crops. The reader now displays supplied crop images at their natural aspect ratio.
