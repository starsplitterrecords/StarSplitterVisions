#!/usr/bin/env node
// Release finished issues from the holding folder on their release day.
//
//   node scripts/release-issue.mjs --list
//   node scripts/release-issue.mjs --due
//
// A finished issue waits in scheduled/<series>/issue-NN/ (cover.jpg, pages/, release.json).
// That folder is outside public/ and src/, so nothing in it reaches a build, a page or a URL
// until this script copies it in. Images are copied byte for byte. The PDFs are made here from
// the same JPEG bytes. The holding folder is removed once the issue is released.
//
// Guards: the date may not be in the future (US Eastern), an issue waits until the issue before
// it is out ("HELD"), every page listed must exist, and a released issue is never released twice.
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { getEasternDateString } from '../src/utils/dailyPages.js'

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const pad = (number, width) => String(number).padStart(width, '0')

function write(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = file + '.tmp-' + process.pid
  fs.writeFileSync(temp, bytes)
  fs.renameSync(temp, file)
}

// Series files keep one reader page per line.
export function formatSeries(series) {
  return JSON.stringify(series, null, 2).replace(
    /\{\s*"pageNumber": (\d+),\s*"releaseDate": ("[^"]*"),\s*"image": ("[^"]*")\s*\}/g,
    '{ "pageNumber": $1, "releaseDate": $2, "image": $3 }',
  ) + '\n'
}

export function jpegInfo(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('not a JPEG')
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) throw new Error('damaged JPEG')
    const marker = bytes[at + 1]
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7), components: bytes[at + 9] }
    }
    at += 2 + bytes.readUInt16BE(at + 2)
  }
  throw new Error('JPEG has no frame header')
}

// One full-bleed JPEG per page. Page boxes match the existing site PDFs: 992 pixels = 238.08 points wide.
export function buildPdf(images) {
  const objects = []
  const kids = images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ')
  objects.push(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'))
  objects.push(Buffer.from('<< /Type /Pages /Kids [' + kids + '] /Count ' + images.length + ' >>'))
  images.forEach((bytes, i) => {
    const { width, height, components } = jpegInfo(bytes)
    const w = 238.08
    const h = Number((height * w / width).toFixed(2))
    const id = 3 + i * 3
    const draw = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q'
    objects.push(Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] /Resources << /XObject << /Im0 ' + (id + 2) + ' 0 R >> >> /Contents ' + (id + 1) + ' 0 R >>'))
    objects.push(Buffer.from('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream'))
    objects.push(Buffer.concat([
      Buffer.from('<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height + ' /ColorSpace /' + (components === 1 ? 'DeviceGray' : 'DeviceRGB') + ' /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length + ' >>\nstream\n'),
      bytes,
      Buffer.from('\nendstream'),
    ]))
  })
  const parts = [Buffer.from('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n', 'latin1')]
  let size = parts[0].length
  const offsets = []
  objects.forEach((body, i) => {
    offsets.push(size)
    const chunk = Buffer.concat([Buffer.from((i + 1) + ' 0 obj\n'), body, Buffer.from('\nendobj\n')])
    parts.push(chunk)
    size += chunk.length
  })
  parts.push(Buffer.from('xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + offsets.map((o) => pad(o, 10) + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + size + '\n%%EOF\n'))
  return Buffer.concat(parts)
}

export function listScheduled(siteRoot = SITE_ROOT) {
  const root = path.join(siteRoot, 'scheduled')
  if (!fs.existsSync(root)) return []
  const dirs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name))
  return dirs(root).flatMap(dirs).map((dir) => ({ dir, ...readJson(path.join(dir, 'release.json')) }))
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.series.localeCompare(b.series) || a.issueNumber - b.issueNumber)
}

export function checkScheduled(item) {
  const problems = []
  const name = item.series + ' ' + item.issueNumber
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate || '')) problems.push(name + ': releaseDate must be YYYY-MM-DD')
  if (path.basename(item.dir) !== 'issue-' + pad(item.issueNumber, 2) || path.basename(path.dirname(item.dir)) !== item.series) problems.push(name + ': folder does not match release.json')
  if (!item.title || !item.description) problems.push(name + ': title and description are required')
  const expected = Array.from({ length: item.pages }, (_, i) => 'page-' + pad(i + 1, 3) + '.jpg')
  const found = fs.readdirSync(path.join(item.dir, 'pages')).sort()
  if (!item.pages || JSON.stringify(found) !== JSON.stringify(expected)) problems.push(name + ': expected pages 1 to ' + item.pages + ', found ' + found.length + ' files')
  for (const file of [path.join(item.dir, 'cover.jpg'), ...found.map((f) => path.join(item.dir, 'pages', f))]) {
    try {
      const bytes = fs.readFileSync(file)
      jpegInfo(bytes)
      if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) throw new Error('cut short')
    } catch (error) {
      problems.push(name + ': ' + path.basename(file) + ': ' + error.message)
    }
  }
  return problems
}

export function releaseIssue(item, { siteRoot = SITE_ROOT, today = getEasternDateString() } = {}) {
  if (item.releaseDate > today) throw new Error(item.series + ' ' + item.issueNumber + ' is not due until ' + item.releaseDate)
  const problems = checkScheduled(item)
  if (problems.length) throw new Error(problems.join('; '))

  const publicRoot = path.join(siteRoot, 'public')
  const inPublic = (runtime) => path.join(publicRoot, runtime.slice(1))
  const seriesFile = path.join(siteRoot, 'src', 'content', 'series', item.series + '.json')
  const series = readJson(seriesFile)
  series.releases ||= []
  series.dailyPages ||= []
  const issue = 'issue-' + pad(item.issueNumber, 2)
  const editions = series.releases.filter((r) => r.publicationType === 'E')
  const current = editions.find((r) => r.issueNumber === item.issueNumber)
  if (item.issueNumber > 1 && !editions.some((r) => r.issueNumber === item.issueNumber - 1)) return { item, held: 'issue ' + (item.issueNumber - 1) + ' is not out yet' }
  if (current && !item.updates) throw new Error(item.series + ' ' + item.issueNumber + ' is already released')
  if (!current && item.updates) throw new Error(item.series + ' ' + item.issueNumber + ' updates an issue that is not on the site')

  // An updated edition keeps its first release date, and its new pages take the old pages' place.
  const pageDate = current?.releaseDate || item.releaseDate
  const imageDir = '/images/pages/' + item.series + '/' + issue + '/'
  const newPages = Array.from({ length: item.pages }, (_, i) => ({ pageNumber: 0, releaseDate: pageDate, image: imageDir + 'page-' + pad(i + 1, 3) + '.jpg' }))
  const start = item.updates ? item.updates.from - 1 : series.dailyPages.length
  const pages = [...series.dailyPages]
  pages.splice(start, item.updates ? item.updates.count : 0, ...newPages)
  // Updated pages may share a folder with pages that stay, so refuse to overwrite one still in use.
  const staying = new Set(pages.filter((p) => !newPages.includes(p)).map((p) => p.image))
  for (const page of newPages) if (staying.has(page.image)) throw new Error(page.image + ' is still used by another page')
  newPages.forEach((page, i) => write(inPublic(page.image), fs.readFileSync(path.join(item.dir, 'pages', 'page-' + pad(i + 1, 3) + '.jpg'))))
  series.dailyPages = pages.map((page, i) => ({ ...page, pageNumber: i + 1 }))

  const cover = current && !item.updates.newCover ? current.cover : item.cover
  write(inPublic(cover), fs.readFileSync(path.join(item.dir, 'cover.jpg')))
  const pdf = current?.externalLink || item.pdf
  const year = item.releaseDate.slice(0, 4)
  const sequence = Math.max(0, ...series.releases.map((r) => r.catalogSequence || 0)) + 1
  const entry = current ? { ...current, title: item.title, cover, description: item.description, releaseType: 'Collected comic issue' } : {
    catalogId: series.seriesCode + '-E' + pad(item.issueNumber, 3) + '-' + year + '-' + pad(sequence, 3),
    publicationType: 'E',
    publicationNumber: item.issueNumber,
    catalogSequence: sequence,
    issueNumber: item.issueNumber,
    title: item.title,
    cover,
    description: item.description,
    releaseType: 'Collected comic issue',
    releaseDate: item.releaseDate,
    externalLink: pdf,
  }
  if (current) series.releases[series.releases.indexOf(current)] = entry
  else series.releases.unshift(entry)

  const bytesOf = (runtime) => fs.readFileSync(inPublic(runtime))
  const book = (coverPath, list) => buildPdf([...(coverPath ? [bytesOf(coverPath)] : []), ...list.map((p) => bytesOf(p.image))])
  write(inPublic(pdf), book(item.coverIsPageOne ? null : cover, newPages))
  // A combined edition contains the issue that just changed, so its PDF is remade too.
  for (const combined of item.combinedEditions || []) {
    const release = series.releases.find((r) => r.catalogId === combined.catalogId)
    if (!release) throw new Error('combined edition ' + combined.catalogId + ' not found')
    release.description = combined.description
    write(inPublic(release.externalLink), book(release.cover, series.dailyPages))
  }

  series.currentRelease = item.title
  Object.assign(series, item.seriesChanges || {})
  write(seriesFile, formatSeries(series))

  if (item.firstOfSeries) {
    const homepageFile = path.join(siteRoot, 'src', 'content', 'homepage.json')
    const homepage = readJson(homepageFile)
    homepage.comingNext = (homepage.comingNext || []).filter((slug) => slug !== item.series)
    if (![...(homepage.leadSeries || []), ...(homepage.catalogSeries || []), ...homepage.moreReading].includes(item.series)) homepage.moreReading.push(item.series)
    write(homepageFile, JSON.stringify(homepage, null, 2) + '\n')
    // While a series was unreleased its reader and PDF addresses pointed back at the series page.
    const vercelFile = path.join(siteRoot, 'vercel.json')
    const vercel = readJson(vercelFile)
    const blocked = (r) => r.source.startsWith('/read/' + item.series + '/') || r.source.startsWith('/issues/' + item.series + '/')
    if ((vercel.redirects || []).some(blocked)) {
      vercel.redirects = vercel.redirects.filter((r) => !blocked(r))
      write(vercelFile, JSON.stringify(vercel, null, 2) + '\n')
    }
  }
  fs.rmSync(item.dir, { recursive: true })
  return { item, released: true, firstPage: start + 1, lastPage: start + item.pages, pdf }
}

export function releaseDue({ siteRoot = SITE_ROOT, today = getEasternDateString() } = {}) {
  return listScheduled(siteRoot).filter((item) => item.releaseDate <= today).map((item) => releaseIssue(item, { siteRoot, today }))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length !== 1 || !['--due', '--list'].includes(args[0])) {
    console.error('Use --due or --list')
    process.exitCode = 2
  } else if (args[0] === '--list') {
    for (const item of listScheduled()) console.log(item.releaseDate + '  ' + item.series + '  ' + item.title + '  (' + item.pages + ' pages)' + (checkScheduled(item).map((p) => '\n  PROBLEM ' + p).join('')))
  } else {
    const results = releaseDue()
    if (!results.length) console.log('No issue is due today.')
    for (const r of results) console.log(r.held ? 'HELD ' + r.item.series + ' ' + r.item.title + ': ' + r.held : 'RELEASED ' + r.item.series + ' ' + r.item.title + ': reader pages ' + r.firstPage + '-' + r.lastPage + ', ' + r.pdf)
  }
}
