#!/usr/bin/env node
/**
 * Drop files under dist/images and dist/issues that nothing in the built site
 * references, so each Vercel deployment stores only what readers can reach.
 *
 * References are read from the built output itself (pre-rendered HTML, the JS
 * bundle, CSS, sitemap) and from every src/content JSON file, so scheduled
 * pages and newly released strips stay in the deploy as soon as their JSON
 * names them.
 * A referenced path without a file extension (an image base directory such as
 * /images/pages/vikings-2026/issue-01) keeps everything below it.
 *
 * Source files in public/ are never touched; this only deletes copies in dist.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const content = path.join(root, 'src', 'content')
const prunedRoots = ['images', 'issues']
const textExtensions = new Set(['.html', '.js', '.css', '.json', '.xml', '.txt', '.webmanifest', '.svg'])

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name)
  return entry.isDirectory() ? walk(full) : [full]
})
const urlPath = (file) => '/' + path.relative(dist, file).split(path.sep).join('/')
const isPruneCandidate = (file) => prunedRoots.some((root) => urlPath(file).startsWith('/' + root + '/'))

const files = walk(dist)
const referenced = new Set()
const contentFiles = walk(content).filter((file) => path.extname(file) === '.json')
for (const file of [...files.filter((candidate) => !isPruneCandidate(candidate)), ...contentFiles]) {
  if (!textExtensions.has(path.extname(file))) continue
  const text = fs.readFileSync(file, 'utf8')
  for (const match of text.matchAll(/\/(?:images|issues)\/[A-Za-z0-9_.\-/]+/g)) {
    referenced.add(match[0].replace(/\/+$/, ''))
  }
}
const prefixes = [...referenced].filter((ref) => !path.posix.extname(ref)).map((ref) => ref + '/')
// Paths the reference pattern cannot match in full (spaces, parentheses, ...) are always kept.
const keep = (pathname) => !/^[A-Za-z0-9_.\-/]+$/.test(pathname) ||
  referenced.has(pathname) || prefixes.some((prefix) => pathname.startsWith(prefix))

let removedBytes = 0
let removedCount = 0
for (const file of files) {
  if (!isPruneCandidate(file) || keep(urlPath(file))) continue
  removedBytes += fs.statSync(file).size
  removedCount += 1
  fs.rmSync(file)
}
for (const root of prunedRoots) {
  const dir = path.join(dist, root)
  if (!fs.existsSync(dir)) continue
  // Remove directories left empty, deepest first.
  const dirs = [dir, ...fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name))]
  for (const candidate of dirs.sort((a, b) => b.length - a.length)) {
    if (fs.readdirSync(candidate).length === 0) fs.rmdirSync(candidate)
  }
}
console.log('Pruned ' + removedCount + ' unreferenced files (' + (removedBytes / 1e6).toFixed(1) + ' MB) from dist.')
