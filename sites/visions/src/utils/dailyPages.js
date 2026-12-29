export function getEasternDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return value.year + '-' + value.month + '-' + value.day
}

function isVisible(item, todayString) {
  if (!item || (item.publicationState && !['scheduled', 'published'].includes(item.publicationState))) return false
  // For daily comics a release date is mandatory. Missing dates never go live by accident.
  return typeof item.releaseDate === 'string' && item.releaseDate.length === 10 && item.releaseDate <= todayString
}

export function getReleasedPages(pages = [], todayString = getEasternDateString()) {
  return pages
    .filter((page) => isVisible(page, todayString) && typeof page.image === 'string' && page.image.length > 0)
    .sort((a, b) => a.pageNumber - b.pageNumber)
}

export function getReleasedItems(items = [], todayString = getEasternDateString()) {
  return items
    .filter((item) => item && (!item.publicationState || ['scheduled', 'published'].includes(item.publicationState)) && (!item.releaseDate || item.releaseDate <= todayString))
    .sort((a, b) => (a.releaseDate || '').localeCompare(b.releaseDate || ''))
}

export function getLatestReleasedPage(pages = [], todayString = getEasternDateString()) {
  const releasedPages = getReleasedPages(pages, todayString)
  return releasedPages[releasedPages.length - 1] || null
}

// A series reader runs through every released issue. A page's image folder (issue-02) says which one it belongs to.
export function getIssueTitleForPage(series, page) {
  const issueNumber = Number(page?.image?.match(/\/issue-(\d+)\//)?.[1])
  const release = (series?.releases || []).find((item) => item.publicationType === 'E' && item.issueNumber === issueNumber)
  return release?.title || series?.currentRelease || ''
}

export function getCurrentIssue(series, releases = []) {
  const withCovers = releases.filter((item) => item.cover)
  return withCovers.find((item) => item.title === series?.currentRelease) || withCovers[0]
}
