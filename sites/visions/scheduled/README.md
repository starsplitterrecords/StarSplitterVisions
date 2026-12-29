# Finished issues waiting for their release day

Nothing in this folder is on the website. It sits outside `public/` and `src/`, so no build, page or address includes it. The repository itself is public, so the files can be seen on GitHub.

- `content/issue-release-plan.json` lists each issue's date, title and site text.
- `python3 scripts/stage-issues.py --rexprompt-root <checkout>` packs the approved pages. Run it again after a page is corrected, and add `series/issue-NN` to do one issue. Don't run it for an issue that is already out.
- `node scripts/release-issue.mjs --list` shows what is waiting.
- `node scripts/release-issue.mjs --due` puts out whatever is due today (US Eastern): it copies the pages in, makes the PDF, adds the issue to the series and removes it from here. The daily Forces of Darkness release runs it.
- An issue is held until the one before it is out.

To hold an issue back, change its `releaseDate` in the plan and pack it again.
