#!/usr/bin/env node
// Release one approved Forces of Darkness, LLC. strip on its release day.
//
//   node scripts/release-fod-strip.mjs --source <png> --number <N> --date <YYYY-MM-DD>
//   node scripts/release-fod-strip.mjs --due --rexprompt-root <path to RexPrompt checkout>
//
// The first form releases one strip. The second form releases every scheduled
// strip whose date has arrived (Eastern) and is not yet in the series JSON.
//
// The strip PNG is copied byte for byte. The three mobile panel crops are
// measured on the file itself (masthead on top, three bordered panels separated
// by light gutters) and written with the source pixels unchanged: no resizing,
// no recolouring. The series JSON gains one published dailyPages entry.
//
// Guards: the number and date must match the schedule, the source SHA-256 must
// match the schedule, the date may not be in the future (US Eastern), numbers
// are continuous, and a re-run for an already released strip changes nothing.
import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

export const SERIES_SLUG = 'forces-of-darkness-llc'
const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
// Colour-management and density chunks are carried into the crops so they render identically.
const CARRIED_CHUNKS = new Set(['cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'pHYs'])

export function getEasternDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return value.year + '-' + value.month + '-' + value.day
}

export function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex')
}

// ---------------------------------------------------------------- PNG codec

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

export function decodePng(bytes) {
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG file')
  let at = 8, header = null
  const idat = [], carried = []
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at)
    const type = bytes.toString('ascii', at + 4, at + 8)
    const data = bytes.subarray(at + 8, at + 8 + length)
    if (crc32(bytes.subarray(at + 4, at + 8 + length)) !== bytes.readUInt32BE(at + 8 + length)) throw new Error('PNG chunk ' + type + ' fails its CRC')
    if (type === 'IHDR') {
      header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), bitDepth: data[8], colorType: data[9], interlace: data[12] }
    } else if (type === 'IDAT') idat.push(data)
    else if (CARRIED_CHUNKS.has(type)) carried.push({ type, data: Buffer.from(data) })
    else if (type === 'IEND') break
    at += 12 + length
  }
  if (!header) throw new Error('PNG has no IHDR')
  if (header.bitDepth !== 8 || ![2, 6].includes(header.colorType) || header.interlace !== 0) {
    throw new Error('unsupported PNG layout (need 8-bit RGB or RGBA, non-interlaced)')
  }
  const channels = header.colorType === 6 ? 4 : 3
  const stride = header.width * channels
  const raw = zlib.inflateSync(Buffer.concat(idat))
  if (raw.length !== header.height * (stride + 1)) throw new Error('PNG image data has the wrong length')
  const pixels = Buffer.alloc(header.height * stride)
  for (let y = 0; y < header.height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const out = y * stride, prev = (y - 1) * stride
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? pixels[out + i - channels] : 0
      const b = y > 0 ? pixels[prev + i] : 0
      const c = y > 0 && i >= channels ? pixels[prev + i - channels] : 0
      let value
      switch (filter) {
        case 0: value = line[i]; break
        case 1: value = line[i] + a; break
        case 2: value = line[i] + b; break
        case 3: value = line[i] + ((a + b) >> 1); break
        case 4: value = line[i] + paeth(a, b, c); break
        default: throw new Error('PNG uses unknown filter ' + filter)
      }
      pixels[out + i] = value & 0xff
    }
  }
  return { width: header.width, height: header.height, colorType: header.colorType, channels, pixels, carried }
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

export function encodePng({ width, height, colorType, channels, pixels, carried = [] }) {
  const stride = width * channels
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y++) {
    // Up filter: lossless, deterministic and compact enough for comic art.
    raw[y * (stride + 1)] = y === 0 ? 0 : 2
    for (let i = 0; i < stride; i++) {
      const value = pixels[y * stride + i]
      raw[y * (stride + 1) + 1 + i] = y === 0 ? value : (value - pixels[(y - 1) * stride + i]) & 0xff
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = colorType
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    ...carried.map((c) => chunk(c.type, c.data)),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function cropImage(image, box) {
  const { channels } = image
  const pixels = Buffer.alloc(box.width * box.height * channels)
  for (let y = 0; y < box.height; y++) {
    const from = ((box.y + y) * image.width + box.x) * channels
    image.pixels.copy(pixels, y * box.width * channels, from, from + box.width * channels)
  }
  return { ...image, width: box.width, height: box.height, pixels }
}

// -------------------------------------------------------- panel measurement

function isBackground(image, x, y) {
  const i = (y * image.width + x) * image.channels
  const r = image.pixels[i], g = image.pixels[i + 1], b = image.pixels[i + 2]
  const lo = Math.min(r, g, b), hi = Math.max(r, g, b)
  return lo >= 205 && hi - lo <= 40
}

// Finds the three story panels below the masthead. Gutters are columns that are
// light from 35% to 95% of the height; each panel's top and bottom follow its
// dark border outward from the lower-middle of the panel until the light band
// that separates it from the masthead (top) or the canvas edge (bottom).
export function measurePanels(image) {
  const { width: W, height: H } = image
  const y0 = Math.floor(H * 0.35), y1 = Math.floor(H * 0.95)
  const runs = []
  let start = null
  for (let x = 0; x <= W; x++) {
    let inside = false
    if (x < W) {
      let light = 0
      for (let y = y0; y < y1; y++) if (isBackground(image, x, y)) light++
      inside = light / (y1 - y0) < 0.95
    }
    if (inside && start === null) start = x
    if (!inside && start !== null) { runs.push([start, x]); start = null }
  }
  const panels = runs.filter(([a, b]) => b - a > W * 0.15)
  if (panels.length !== 3) throw new Error('expected three panels separated by gutters, found ' + panels.length)
  const edge = Math.min(6, Math.floor(W * 0.005) + 1)
  const boxes = panels.map(([a, b]) => {
    const dark = (y, from, to) => { for (let x = from; x < to; x++) if (!isBackground(image, x, y)) return true; return false }
    const inRow = (y) => dark(y, a, a + edge) && dark(y, b - edge, b)
    const mid = Math.floor(H * 2 / 3)
    if (!inRow(mid)) throw new Error('panel at x=' + a + ' has no border at its middle row')
    let top = mid, bottom = mid
    while (top > 0 && inRow(top - 1)) top--
    while (bottom < H - 1 && inRow(bottom + 1)) bottom++
    return { x: a, y: top, width: b - a, height: bottom + 1 - top }
  })
  for (const box of boxes) {
    if (box.y < H * 0.05) throw new Error('panel at x=' + box.x + ' reaches the top edge; no masthead found above it')
    if (box.height < H * 0.6) throw new Error('panel at x=' + box.x + ' is only ' + box.height + ' px tall')
  }
  return boxes
}

// ---------------------------------------------------------------- release

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function writeFileAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = file + '.tmp-' + process.pid
  fs.writeFileSync(temp, bytes)
  fs.renameSync(temp, file)
}

// Existing crops count as identical when their pixels match, whatever the zlib build produced.
function samePixels(a, b) {
  try {
    const x = decodePng(a), y = decodePng(b)
    return x.width === y.width && x.height === y.height && x.colorType === y.colorType && x.pixels.equals(y.pixels)
  } catch {
    return false
  }
}

export function stripPaths(number) {
  const base = '/images/pages/' + SERIES_SLUG + '/strip-' + String(number).padStart(3, '0')
  return { image: base + '.png', panelImages: [1, 2, 3].map((n) => base + '-panel-' + n + '.png') }
}

export function releaseStrip({ siteRoot = SITE_ROOT, source, number, date, today = getEasternDateString(), schedule } = {}) {
  if (!Number.isInteger(number) || number < 1) throw new Error('strip number must be a positive integer')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('release date must be YYYY-MM-DD')
  if (date > today) throw new Error('release date ' + date + ' is in the future (today Eastern is ' + today + ')')
  schedule = schedule || readJson(path.join(siteRoot, 'content', 'fod-release-schedule.json'))
  const planned = schedule.strips.find((s) => s.number === number)
  if (!planned) throw new Error('strip ' + number + ' is not in the release schedule')
  if (planned.releaseDate !== date) throw new Error('strip ' + number + ' is scheduled for ' + planned.releaseDate + ', not ' + date)

  const sourceBytes = fs.readFileSync(source)
  const sourceSha = sha256(sourceBytes)
  if (sourceSha !== planned.sha256) throw new Error('source SHA-256 ' + sourceSha + ' does not match the approved ' + planned.recipeId + ' (' + planned.sha256 + ')')

  const seriesFile = path.join(siteRoot, 'src', 'content', 'series', SERIES_SLUG + '.json')
  const series = readJson(seriesFile)
  const pages = series.dailyPages || []
  const paths = stripPaths(number)
  const entry = { pageNumber: number, title: planned.title, releaseDate: date, publicationState: 'published', image: paths.image, panelImages: paths.panelImages }
  const existing = pages.find((p) => p.pageNumber === number)
  if (existing && JSON.stringify(existing) !== JSON.stringify(entry)) throw new Error('strip ' + number + ' already exists in the series JSON with different data; refusing')
  if (!existing) {
    const last = pages.reduce((max, p) => (p.pageNumber > max.pageNumber ? p : max), { pageNumber: 0, releaseDate: '' })
    if (number !== last.pageNumber + 1) throw new Error('strip ' + number + ' does not follow the last released strip ' + last.pageNumber)
    if (last.releaseDate && date <= last.releaseDate) throw new Error('release date ' + date + ' is not after the previous strip (' + last.releaseDate + ')')
    if (pages.some((p) => p.releaseDate === date)) throw new Error('another strip is already released on ' + date)
  }

  const image = decodePng(sourceBytes)
  if (image.width !== planned.width || image.height !== planned.height) throw new Error('source is ' + image.width + 'x' + image.height + ', schedule says ' + planned.width + 'x' + planned.height)
  const boxes = measurePanels(image)
  const panelBytes = boxes.map((box) => encodePng(cropImage(image, box)))

  const publicRoot = path.join(siteRoot, 'public')
  const masterFile = path.join(publicRoot, paths.image.slice(1))
  if (fs.existsSync(masterFile) && sha256(fs.readFileSync(masterFile)) !== sourceSha) throw new Error(paths.image + ' already exists with different bytes; refusing')

  const written = []
  if (!fs.existsSync(masterFile)) { writeFileAtomic(masterFile, sourceBytes); written.push(paths.image) }
  paths.panelImages.forEach((runtimePath, i) => {
    const file = path.join(publicRoot, runtimePath.slice(1))
    if (fs.existsSync(file) && samePixels(fs.readFileSync(file), panelBytes[i])) return
    writeFileAtomic(file, panelBytes[i])
    written.push(runtimePath)
  })
  if (!existing) {
    series.dailyPages = [...pages, entry].sort((a, b) => a.pageNumber - b.pageNumber)
    // The first released strip moves the series out of "In Development" / "Coming next".
    if (series.status === 'coming-soon') series.status = 'active'
    writeFileAtomic(seriesFile, JSON.stringify(series, null, 2) + '\n')
    const homepageFile = path.join(siteRoot, 'src', 'content', 'homepage.json')
    if (fs.existsSync(homepageFile)) {
      const homepage = readJson(homepageFile)
      if ((homepage.comingNext || []).includes(SERIES_SLUG)) {
        homepage.comingNext = homepage.comingNext.filter((slug) => slug !== SERIES_SLUG)
        writeFileAtomic(homepageFile, JSON.stringify(homepage, null, 2) + '\n')
      }
    }
  }
  return { number, recipeId: planned.recipeId, date, alreadyReleased: Boolean(existing) && written.length === 0, written, entryAdded: !existing, panels: boxes }
}

export function releaseDue({ siteRoot = SITE_ROOT, rexpromptRoot, today = getEasternDateString() } = {}) {
  const schedule = readJson(path.join(siteRoot, 'content', 'fod-release-schedule.json'))
  const results = []
  for (const planned of [...schedule.strips].sort((a, b) => a.number - b.number)) {
    if (planned.releaseDate > today) break
    results.push(releaseStrip({ siteRoot, source: path.join(rexpromptRoot, planned.source), number: planned.number, date: planned.releaseDate, today, schedule }))
  }
  return results
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i]
    if (key === '--due') args.due = true
    else if (['--source', '--number', '--date', '--rexprompt-root'].includes(key)) args[key.slice(2)] = argv[++i]
    else throw new Error('unknown argument ' + key)
  }
  return args
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const report = (r) => console.log((r.alreadyReleased ? 'ALREADY RELEASED ' : 'RELEASED ') + 'strip ' + r.number + ' (' + r.recipeId + ') for ' + r.date + (r.written.length ? '; wrote ' + r.written.join(', ') : '') + (r.entryAdded ? '; added series entry' : '') + '; panels ' + JSON.stringify(r.panels))
  if (args.due) {
    if (!args['rexprompt-root']) throw new Error('--due needs --rexprompt-root')
    const results = releaseDue({ rexpromptRoot: path.resolve(args['rexprompt-root']) })
    if (!results.length) console.log('No strip is due yet (today Eastern is ' + getEasternDateString() + ').')
    results.forEach(report)
    return
  }
  if (!args.source || !args.number || !args.date) throw new Error('usage: --source <png> --number <N> --date <YYYY-MM-DD>, or --due --rexprompt-root <dir>')
  report(releaseStrip({ source: path.resolve(args.source), number: Number(args.number), date: args.date }))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error('REFUSED: ' + error.message)
    process.exitCode = 1
  }
}
