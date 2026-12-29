import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildPdf, checkScheduled, listScheduled, releaseDue, releaseIssue } from './release-issue.mjs'

const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

// A 1 x 1 frame is enough for the size reader; the bytes are never decoded here.
const jpeg = (mark) => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 160, 0, 100, 1, 1, 0x11, 0, mark, 0, 0, 0, 0xff, 0xd9])

function tempSite({ series, issues }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-release-'))
  const put = (file, data) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), Buffer.isBuffer(data) ? data : JSON.stringify(data)) }
  put('src/content/homepage.json', { leadSeries: [], catalogSeries: [], comingNext: ['demo'], moreReading: [] })
  put('vercel.json', { redirects: [{ source: '/read/demo/:page*' }, { source: '/series/old' }] })
  put('src/content/series/demo.json', series)
  for (const page of series.dailyPages || []) put('public' + page.image, jpeg(9))
  for (const item of issues) {
    const dir = 'scheduled/demo/issue-0' + item.issueNumber
    put(dir + '/cover.jpg', jpeg(1))
    for (let i = 1; i <= item.pages; i += 1) put(dir + '/pages/page-00' + i + '.jpg', jpeg(10 * item.issueNumber + i))
    put(dir + '/release.json', { series: 'demo', title: 'Issue 0' + item.issueNumber, description: 'x', cover: '/images/covers/demo-0' + item.issueNumber + '.jpg', pdf: '/issues/demo/issue-0' + item.issueNumber + '/demo.pdf', ...item })
  }
  return root
}
const demo = { slug: 'demo', seriesCode: 'DEM', status: 'coming-soon' }

test('an issue stays put until its date, then goes out once', () => {
  const root = tempSite({ series: demo, issues: [{ issueNumber: 1, pages: 2, releaseDate: '2027-02-04', firstOfSeries: true, seriesChanges: { status: 'active' } }] })
  assert.deepEqual(releaseDue({ siteRoot: root, today: '2027-02-03' }), [])
  assert.throws(() => releaseIssue(listScheduled(root)[0], { siteRoot: root, today: '2027-02-03' }), /not due/)
  assert.equal(fs.existsSync(path.join(root, 'public')), false)
  assert.equal(releaseDue({ siteRoot: root, today: '2027-02-04' })[0].released, true)
  const series = read(path.join(root, 'src/content/series/demo.json'))
  assert.equal(series.status, 'active')
  assert.equal(series.releases[0].catalogId, 'DEM-E001-2027-001')
  assert.deepEqual(series.dailyPages.map((p) => p.pageNumber), [1, 2])
  assert.deepEqual(read(path.join(root, 'src/content/homepage.json')).moreReading, ['demo'])
  assert.deepEqual(read(path.join(root, 'vercel.json')).redirects, [{ source: '/series/old' }])
  assert.deepEqual(releaseDue({ siteRoot: root, today: '2027-02-05' }), [])
})

test('an issue is held while the issue before it is missing', () => {
  const root = tempSite({ series: demo, issues: [{ issueNumber: 2, pages: 1, releaseDate: '2027-02-04' }] })
  assert.match(releaseDue({ siteRoot: root, today: '2027-03-01' })[0].held, /issue 1/)
  assert.equal(listScheduled(root).length, 1)
})

test('an updated edition takes the place of the old pages', () => {
  const pages = [1, 2, 3].map((n) => ({ pageNumber: n, releaseDate: '2026-08-01', image: '/images/pages/demo/issue-02/page-00' + n + '.jpg' }))
  const releases = [{ catalogId: 'DEM-E001-2026-001', publicationType: 'E', issueNumber: 1, catalogSequence: 1, title: 'Old', releaseDate: '2026-08-01', cover: '/images/covers/demo.jpg', externalLink: '/issues/demo/one.pdf' }]
  const root = tempSite({ series: { ...demo, releases, dailyPages: pages }, issues: [{ issueNumber: 1, pages: 3, releaseDate: '2027-02-02', updates: { from: 1, count: 2 } }] })
  releaseDue({ siteRoot: root, today: '2027-02-02' })
  const series = read(path.join(root, 'src/content/series/demo.json'))
  assert.deepEqual(series.dailyPages.map((p) => [p.pageNumber, p.image.split('/').slice(-2).join('/')]), [[1, 'issue-01/page-001.jpg'], [2, 'issue-01/page-002.jpg'], [3, 'issue-01/page-003.jpg'], [4, 'issue-02/page-003.jpg']])
  assert.equal(series.releases.length, 1)
  assert.equal(series.releases[0].releaseDate, '2026-08-01')
})

test('the PDF has one page per image', () => {
  const pdf = buildPdf([jpeg(1), jpeg(2), jpeg(3)]).toString('latin1')
  assert.equal(pdf.match(/DCTDecode/g).length, 3)
  assert.equal(Number(pdf.match(/startxref\n(\d+)/)[1]), pdf.lastIndexOf('xref\n0 '))
})

test('every waiting issue is complete and nothing public mentions it', () => {
  const items = listScheduled(siteDir)
  assert.deepEqual(items.flatMap(checkScheduled), [])
  const published = ['src/content/series', 'src/content'].flatMap((dir) => fs.readdirSync(path.join(siteDir, dir)).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(siteDir, dir, f), 'utf8'))).join('\n')
  for (const item of items) {
    assert.equal(published.includes(item.description) && !item.updates, false, item.series + ' ' + item.title)
    if (!item.updates) assert.equal(published.includes(item.pdf), false, item.pdf)
  }
})
