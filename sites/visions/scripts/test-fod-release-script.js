import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { cropImage, decodePng, encodePng, measurePanels, releaseDue, releaseStrip, sha256 } from './release-fod-strip.mjs'

const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const schedule = JSON.parse(fs.readFileSync(path.join(siteDir, 'content', 'fod-release-schedule.json'), 'utf8'))

// A small synthetic strip: light canvas, dark masthead text, three bordered panels.
function syntheticStrip(boxes, width = 600, height = 300) {
  const pixels = Buffer.alloc(width * height * 3, 246)
  const paint = (x0, y0, w, h, rgb) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) pixels.set(rgb, (y * width + x) * 3)
  }
  paint(20, 10, 200, 25, [30, 10, 20])
  for (const b of boxes) {
    paint(b.x, b.y, b.width, b.height, [20, 20, 20])
    paint(b.x + 3, b.y + 3, b.width - 6, b.height - 6, [90 + b.x % 50, 60, 120])
    paint(b.x + 20, b.y + 20, b.width - 40, 30, [255, 255, 255]) // a white speech balloon
  }
  return { width, height, colorType: 2, channels: 3, pixels, carried: [] }
}

const syntheticBoxes = [
  { x: 4, y: 60, width: 180, height: 234 },
  { x: 192, y: 61, width: 210, height: 233 },
  { x: 410, y: 60, width: 186, height: 234 },
]

function tempSite(strips) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fod-release-'))
  fs.mkdirSync(path.join(root, 'content'))
  fs.mkdirSync(path.join(root, 'src', 'content', 'series'), { recursive: true })
  fs.writeFileSync(path.join(root, 'content', 'fod-release-schedule.json'), JSON.stringify({ strips }))
  fs.writeFileSync(path.join(root, 'src', 'content', 'series', 'forces-of-darkness-llc.json'), JSON.stringify({ slug: 'forces-of-darkness-llc', status: 'coming-soon', dailyPages: [] }, null, 2) + '\n')
  fs.writeFileSync(path.join(root, 'src', 'content', 'homepage.json'), JSON.stringify({ comingNext: ['forces-of-darkness-llc', 'sunforge-outlaw'] }, null, 2) + '\n')
  return root
}

const readSeries = (root) => JSON.parse(fs.readFileSync(path.join(root, 'src', 'content', 'series', 'forces-of-darkness-llc.json'), 'utf8'))

test('PNG codec round-trips pixels exactly', () => {
  const image = syntheticStrip(syntheticBoxes)
  const decoded = decodePng(encodePng(image))
  assert.equal(decoded.width, 600)
  assert.equal(decoded.height, 300)
  assert.ok(decoded.pixels.equals(image.pixels))
})

test('panel measurement finds uneven panels below the masthead', () => {
  assert.deepEqual(measurePanels(syntheticStrip(syntheticBoxes)), syntheticBoxes)
})

test('panel measurement refuses art without three gutters', () => {
  assert.throws(() => measurePanels(syntheticStrip([{ x: 4, y: 60, width: 592, height: 234 }])), /three panels/)
})

test('release copies the master unchanged, writes source-pixel crops, appends one entry, and is idempotent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fod-src-'))
  const bytes = encodePng(syntheticStrip(syntheticBoxes))
  const source = path.join(dir, 'strip.png')
  fs.writeFileSync(source, bytes)
  const strips = [1, 2].map((number) => ({ number, releaseDate: '2026-12-0' + number, recipeId: 'TEST_' + number, title: 'Test ' + number, source: 'strip.png', sha256: sha256(bytes), width: 600, height: 300 }))
  const root = tempSite(strips)

  assert.throws(() => releaseStrip({ siteRoot: root, source, number: 1, date: '2026-12-01', today: '2026-11-30' }), /future/)
  assert.throws(() => releaseStrip({ siteRoot: root, source, number: 2, date: '2026-12-02', today: '2026-12-02' }), /does not follow/)
  assert.throws(() => releaseStrip({ siteRoot: root, source, number: 1, date: '2026-11-30', today: '2026-12-01' }), /scheduled for 2026-12-01/)
  assert.throws(() => releaseStrip({ siteRoot: root, source, number: 3, date: '2026-12-01', today: '2026-12-01' }), /not in the release schedule/)

  const first = releaseStrip({ siteRoot: root, source, number: 1, date: '2026-12-01', today: '2026-12-01' })
  assert.equal(first.entryAdded, true)
  assert.ok(fs.readFileSync(path.join(root, 'public/images/pages/forces-of-darkness-llc/strip-001.png')).equals(bytes))
  const source0 = decodePng(bytes)
  syntheticBoxes.forEach((box, i) => {
    const crop = decodePng(fs.readFileSync(path.join(root, 'public/images/pages/forces-of-darkness-llc/strip-001-panel-' + (i + 1) + '.png')))
    assert.equal(crop.width, box.width)
    assert.equal(crop.height, box.height)
    assert.ok(crop.pixels.equals(cropImage(source0, box).pixels))
  })
  assert.deepEqual(readSeries(root).dailyPages, [{
    pageNumber: 1, title: 'Test 1', releaseDate: '2026-12-01', publicationState: 'published',
    image: '/images/pages/forces-of-darkness-llc/strip-001.png',
    panelImages: [1, 2, 3].map((n) => '/images/pages/forces-of-darkness-llc/strip-001-panel-' + n + '.png'),
  }])

  assert.equal(readSeries(root).status, 'active')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'src', 'content', 'homepage.json'), 'utf8')).comingNext, ['sunforge-outlaw'])

  const again = releaseStrip({ siteRoot: root, source, number: 1, date: '2026-12-01', today: '2026-12-05' })
  assert.equal(again.alreadyReleased, true)
  assert.equal(readSeries(root).dailyPages.length, 1)

  const other = path.join(dir, 'other.png')
  fs.writeFileSync(other, encodePng(syntheticStrip(syntheticBoxes.map((b) => ({ ...b, y: b.y + 1, height: b.height - 1 })))))
  assert.throws(() => releaseStrip({ siteRoot: root, source: other, number: 2, date: '2026-12-02', today: '2026-12-02' }), /does not match the approved/)

  const due = releaseDue({ siteRoot: root, rexpromptRoot: dir, today: '2026-12-02' })
  assert.deepEqual(due.map((r) => [r.number, r.alreadyReleased]), [[1, true], [2, false]])
  assert.deepEqual(readSeries(root).dailyPages.map((p) => p.pageNumber), [1, 2])
})

test('schedule numbers strips continuously in reading order, one per Eastern day from 2026-12-01', () => {
  assert.equal(schedule.strips.length, 100)
  schedule.strips.forEach((strip, i) => {
    assert.equal(strip.number, i + 1)
    assert.equal(strip.releaseDate, new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10))
    // Reading order: Volume 01 S01-S25 (strips 1-25), Volume 02 S01-S25 (strips 26-50), Volume 03 S01-S25 (strips 51-75), then Volume 04 S01-S25 (strips 76-100).
    const volume = String(Math.floor(i / 25) + 1).padStart(2, '0')
    assert.equal(strip.recipeId, 'FOD_V' + volume + '_S' + String((i % 25) + 1).padStart(2, '0'))
    assert.match(strip.sha256, /^[0-9a-f]{64}$/)
    assert.match(strip.gitBlobSha, /^[0-9a-f]{40}$/)
  })
})

// Measures one real approved strip when a RexPrompt checkout is available. The
// image is copied into a temp directory and never enters this repository.
const approvedPath = process.env.FOD_APPROVED_STRIP || path.resolve(siteDir, '../../../rexprompt', schedule.strips[0].source)
const approvedAvailable = fs.existsSync(approvedPath) && sha256(fs.readFileSync(approvedPath)) === schedule.strips[0].sha256
test('panel measurement on approved FOD_V01_S01', { skip: approvedAvailable ? false : 'approved FOD_V01_S01 not available (set FOD_APPROVED_STRIP)' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fod-approved-'))
  const source = path.join(dir, 'fod_v01_s01.png')
  fs.copyFileSync(approvedPath, source)
  const image = decodePng(fs.readFileSync(source))
  assert.equal(image.width, 1774)
  assert.equal(image.height, 887)
  assert.deepEqual(measurePanels(image), [
    { x: 4, y: 179, width: 565, height: 703 },
    { x: 580, y: 179, width: 579, height: 703 },
    { x: 1169, y: 179, width: 602, height: 703 },
  ])
  const root = tempSite(schedule.strips)
  releaseStrip({ siteRoot: root, source, number: 1, date: '2026-12-01', today: '2026-12-01' })
  assert.equal(sha256(fs.readFileSync(path.join(root, 'public/images/pages/forces-of-darkness-llc/strip-001.png'))), schedule.strips[0].sha256)
  assert.equal(readSeries(root).dailyPages[0].title, 'The Postmortem')
})
