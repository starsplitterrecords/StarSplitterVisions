#!/usr/bin/env python3
"""Pack finished issues into scheduled/ from approved RexPrompt pages.

  python3 scripts/stage-issues.py --rexprompt-root <checkout> [series/issue-NN ...]

content/issue-release-plan.json names each issue's RexPrompt book, date and site text. Run it again
after a page is corrected and approved: it rewrites only what changed. Pages are converted to JPEG at
the quality the site already uses. Nothing here reaches the website; release-issue.mjs does that.
"""
import argparse, io, json, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image

SITE = Path(__file__).resolve().parent.parent


def convert(job):
    source, target, max_width = job
    image = Image.open(source).convert('RGB')
    if max_width and image.width > max_width:
        image = image.resize((max_width, round(image.height * max_width / image.width)), Image.LANCZOS)
    out = io.BytesIO()
    image.save(out, 'JPEG', quality=94)
    target = Path(target)
    if target.exists() and target.read_bytes() == out.getvalue():
        return 0
    target.write_bytes(out.getvalue())
    return 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--rexprompt-root', required=True, type=Path)
    parser.add_argument('only', nargs='*')
    args = parser.parse_args()
    root = args.rexprompt_root
    books = json.loads((root / 'production/book-manifests.json').read_text())['issues']
    drafts = json.loads((root / 'production/drafts/manifest.json').read_text())['drafts']
    commit = subprocess.run(['git', '-C', str(root), 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    jobs = []
    for item in json.loads((SITE / 'content/issue-release-plan.json').read_text())['issues']:
        name = f"issue-{item['issueNumber']:02d}"
        if args.only and f"{item['series']}/{name}" not in args.only:
            continue
        units = books[item['book']]['units']
        entries = [drafts.get(f"{item['book']}::{unit}") for unit in units]
        missing = [u for u, e in zip(units, entries) if not e or e['status'] != 'approved-production-draft']
        if missing:
            sys.exit(f"{item['series']} {name}: not approved: {', '.join(missing)}")
        folder = SITE / 'scheduled' / item['series'] / name
        (folder / 'pages').mkdir(parents=True, exist_ok=True)
        reader = entries if item.get('coverIsPageOne') else entries[1:]
        for old in (folder / 'pages').glob('*.jpg'):
            if int(old.stem.split('-')[1]) > len(reader):
                old.unlink()
        jobs.append((root / entries[0]['image'], folder / 'cover.jpg', 992 if item.get('coverIsPageOne') else 0))
        jobs += [(root / e['image'], folder / 'pages' / f'page-{i:03d}.jpg', 0) for i, e in enumerate(reader, 1)]
        slug = item.get('fileTitle')
        record = {k: v for k, v in item.items() if k not in ('book', 'fileTitle')}
        record.update(pages=len(reader), cover=item.get('cover', f"/images/covers/{item['series']}-{name}.jpg"),
                      pdf=f"/issues/{item['series']}/{name}/{item['series']}-{name}{'-' + slug if slug else ''}.pdf",
                      source={'book': item['book'], 'commit': commit, 'units': units})
        path = folder / 'release.json'
        text = json.dumps(record, indent=2, ensure_ascii=False) + '\n'
        if path.exists():
            before = json.loads(path.read_text())
            if {**before, 'source': {**before['source'], 'commit': commit}} == record and before['source']['commit'] != commit:
                text = path.read_text()
        path.write_text(text)
        print(f"{item['releaseDate']}  {item['series']} {name}: {len(reader)} pages")
    with ProcessPoolExecutor() as pool:
        print(sum(pool.map(convert, jobs, chunksize=4)), 'images written of', len(jobs))


if __name__ == '__main__':
    main()
