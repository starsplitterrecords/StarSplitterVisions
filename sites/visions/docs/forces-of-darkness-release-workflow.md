# The Forces of Darkness, LLC. — daily publishing workflow

This series uses the existing Visions React website and Pages CMS. The public path is /series/forces-of-darkness-llc and each strip opens at /read/forces-of-darkness-llc/N.

## Publisher decisions — 2026-11-29

- Strips are added to this public repository on their release day only. Unreleased strips are never preloaded, staged on a branch, or committed early.
- One continuous strip number runs across volumes in reading order: Volume 01, then Volume 02. The schedule covers only the contiguous run of approved strips from V01 S01, so no number is skipped. As of 2026-11-30 that is V01 S01–S18 (strips 1–18); V01 S19 is not yet approved, so the approved V01 S20–S23 and V02 S01–S09 wait until it is.
- Release starts 2026-12-01, one strip per day, on US Eastern dates.
- Mobile reading uses three panel crops measured on each approved file. The crops are the source pixels, not resized.
- The provisional SVG wordmark stays for now.

## Source and art geometry

- Approved sources are the RexPrompt production drafts listed in production/drafts/manifest.json (seriesId forces-of-darkness-llc, status approved-production-draft). The approved files are 1774 × 887 PNG: a masthead on top and three bordered panels separated by light gutters. Panel widths differ from strip to strip.
- Published master: /images/pages/forces-of-darkness-llc/strip-NNN.png, a byte-for-byte copy of the approved PNG.
- Mobile panels: /images/pages/forces-of-darkness-llc/strip-NNN-panel-1.png to -panel-3.png. These are measured per strip and cropped from the source pixels without resizing. The reader shows them at their natural size or smaller.
- The paths carry no volume. NNN is the continuous strip number.
- The series JSON is at sites/visions/src/content/series/forces-of-darkness-llc.json.

## Release schedule and daily release

- sites/visions/content/fod-release-schedule.json maps each strip number to its release date, RexPrompt recipe ID, title, source path, SHA-256 and git blob SHA. It holds no images. Strips 1–18 (V01 S01–S18) run from 2026-12-01 to 2026-12-18.
- On a release day, from sites/visions:

      node scripts/release-fod-strip.mjs --source <RexPrompt>/production/drafts/forces-of-darkness-llc/forces-of-darkness-llc-v01/fod_v01_s01.png --number 1 --date 2026-12-01

  or release everything that is due and not yet released:

      node scripts/release-fod-strip.mjs --due --rexprompt-root <RexPrompt checkout at main>

  The script refuses any of the following: a date in the future relative to today in US Eastern time, a number or date that differs from the schedule, a source whose SHA-256 differs from the schedule, a number that does not follow the last released strip, and a number that already exists with different data. Running it again for a released strip changes nothing.
- It copies the master unchanged and writes the three panel crops. It then appends one published dailyPages entry with the pageNumber, the schedule title, the releaseDate, publicationState "published", the image and the panelImages.
- Then run npm run check and npm run build, commit only the new strip files and the series JSON change, and push to main. Vercel deploys main. Afterwards, verify /series/forces-of-darkness-llc and /read/forces-of-darkness-llc/N on the public site.
- npm run check fails if any file under /images/pages/forces-of-darkness-llc/ is not referenced by a released dailyPages entry. This blocks preloading.
- Strips approved later need a schedule extension from the publisher. They take the next free numbers.

## Important confidentiality limit

This is a public GitHub repository and a static Vite site. Browser-based filtering is NOT an access-control mechanism. Even a future-dated image, if copied into public/images, is directly fetchable by URL. Branches and content files in public GitHub are also visible. Do not stage confidential or unapproved comics in public source control.

To keep strip art genuinely hidden before release, maintain all unreleased masters in private storage outside this repository. Each publication day, add only the approved due image and matching series JSON record and release through GitHub/Vercel. Fully automated secure daily publication would require a private asset store and server-side publishing job or authenticated media delivery; those are not implemented here.

## Test and merge checklist

1. (Deferred by the publisher on 2026-11-29: the provisional SVG wordmark stays.) Import the approved poster later.
2. Do not commit strip art to the PR branch. Exercise the reader locally with a temporary copy of the site and the release script.
3. Verify desktop full-strip fit and enlargement, mobile panel-by-panel reading, archive, keyboard navigation, and direct future-number URL clamping.
4. Run npm run check and npm run build in sites/visions.
5. Review branch preview and PR diff. Do not merge unfinished art or staged sample data.

## Creator decision — 2026-11-15 (superseded by the 2026-11-29 decisions above)

**FOD_V01_S04 / Artificial Intelligence is a reader test only.** Do not publish this strip, assign a release date, change its `publicationState` to `published`, add it to public `dailyPages`, or commit its unpublished image binaries to a public branch. Keep PR #160 in draft while evaluating the desktop strip and mobile panel reader with private/local assets. The promotional image is supplied, but its use in a public release remains separate from this reader-test decision. A self-contained offline HTML preview and a lightweight web-asset ZIP were generated in the project conversation as alternatives to the larger archival ZIP; neither is deployed.

## Supplied visual assets — 2026-11-15 intake (historical; superseded by the 2026-11-29 decisions above)

- Promotional art supplied by the creator: **1672 x 941 PNG**, approved as the proposed site hero; expected web path `/images/series/forces-of-darkness-llc/hero.jpg`.
- Strip supplied: **FOD_V01_S04 — Artificial Intelligence** (matches RexPrompt `strips_v01.json`, `page: 4`, five exact dialogue lines). **Do not renumber as strip 001.**
- The supplied strip is **1536 x 768 PNG**, a web raster rather than the canonical 3600 x 1800 master. Preserve original source and provenance; do not assert print readiness.
- Web derivative target: `/images/pages/forces-of-darkness-llc/volume-01/strip-004.jpg`. Three mobile crop targets: `strip-004-panel-1.jpg`, `strip-004-panel-2.jpg`, `strip-004-panel-3.jpg`, each **512 x 658**, crop boxes x=0..512, 512..1024, 1024..1536; y=106..764. These preserve the original panel borders, dialogue, and visual beats without upscaling.
- A local asset-import ZIP and integrity manifest were prepared in the project conversation, but cannot be transferred into GitHub by the connected text-only repository actions. **The public repo does not yet contain the supplied artwork.** Import the exact creator-approved derivatives before approving this PR.
- `dailyPages` must remain empty until the creator specifies a release date and authorizes publication. Publishing state alone does not hide image files committed to a public branch.
- Test the mobile reader with the real **512 x 658** crops, not assumed 1200 x 1500 master crops. The reader now displays supplied crop images at their natural aspect ratio.
