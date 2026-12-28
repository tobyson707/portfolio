import type { IllustrationImage } from '../data/worksManifest'
import { illustrationGallery } from '../data/worksManifest'
import { getImageDimensions } from '../utils/responsiveImage'
import type { BookCategory, BookConfig, OpeningLayout, PageLayout } from './bookConfig'

/*
 * What goes on which page of each sketchbook: the built-in book settings, the owner's saved edits
 * on top (see bookConfig.ts), and the layouts that turn a list of pieces into openings.
 */

/** Per-book wording and cover colour */
/** layout: 'pairs' puts one piece on each page; 'mixed' varies the openings between grids, single pages and spreads */
export interface BookInfo {
  title: string
  tagline: string
  intro: string
  outro: string
  /** Cover colour */
  cover: string
  /** A piece shown on the cover, if any */
  coverImage?: string | null
  layout: 'pairs' | 'mixed'
}

export const BOOKS: Record<BookCategory, BookInfo> = {
  paintings: {
    title: 'PAINTINGS',
    tagline: 'some polished stuffs',
    intro: 'Some polished stuffs.',
    outro: 'That’s all the paint for now. Or is it?',
    cover: '#2a1512',
    layout: 'pairs',
  },
  sketches: {
    title: 'SKETCHES',
    tagline: 'the quick ones',
    intro: 'A few rough ideas that made it out of my head.',
    outro: 'Thanks for flipping through.',
    cover: '#19191c',
    layout: 'mixed',
  },
  studies: {
    title: 'STUDIES',
    tagline: 'random studies',
    intro: 'Random studies.',
    outro: 'Still figuring things out. That’s the fun part.',
    cover: '#13221f',
    layout: 'mixed',
  },
}

export type SketchItem = { kind: 'sketch'; image: IllustrationImage; number: number }
export type GridItem = { kind: 'grid'; items: SketchItem[] }
export type PageItem = { kind: 'intro'; count: number; book: BookInfo } | SketchItem | GridItem | { kind: 'blank' }

/** Every piece on a page item, in reading order */
export function piecesOf(item: PageItem): SketchItem[] {
  if (item.kind === 'sketch') return [item]
  if (item.kind === 'grid') return item.items
  return []
}

export function piecesOfOpening(o: Opening): SketchItem[] {
  return o.full ? [o.full] : [...piecesOf(o.left), ...piecesOf(o.right)]
}

/** One opening: a piece (or the intro) on each page, or one wide piece across both */
export type Opening = { left: PageItem; right: PageItem; full?: SketchItem }

// Pieces at least this much wider than tall take a whole opening
const WIDE_RATIO = 1.3

export function isWide(image: IllustrationImage): boolean {
  const dims = image.width && image.height ? { width: image.width, height: image.height } : getImageDimensions(image.src)
  return dims ? dims.width / dims.height >= WIDE_RATIO : false
}

export type PageSpec = { kind: 'cover' } | { kind: 'back' } | { kind: 'half'; opening: number; side: 'left' | 'right' }

// The rhythm of a mixed book after its first opening: g = four-piece grid page, s = one piece on the page,
// spread = one piece across both pages
const MIXED_PATTERN: Array<['g' | 's', 'g' | 's'] | 'spread'> = [
  ['s', 's'],
  ['g', 'g'],
  'spread',
  ['g', 's'],
  ['s', 'g'],
  'spread',
  ['g', 'g'],
  ['s', 's'],
]

function buildMixedOpenings(images: IllustrationImage[], book: BookInfo): Opening[] {
  const blank: PageItem = { kind: 'blank' }
  const toItem = (image: IllustrationImage): SketchItem => ({ kind: 'sketch', image, number: 0 })
  // Wide pieces always get a spread; they wait for the next spread in the rhythm
  const wide = images.filter(isWide).map(toItem)
  const queue = images.filter((image) => !isWide(image)).map(toItem)
  const page = (type: 'g' | 's'): PageItem => {
    if (queue.length === 0) return blank
    if (type === 's') return queue.shift() ?? blank
    return { kind: 'grid', items: queue.splice(0, 4) }
  }
  const openings: Opening[] = [{ left: { kind: 'intro', count: images.length, book }, right: page('g') }]
  for (let i = 0; queue.length > 0 || wide.length > 0; i++) {
    const step = MIXED_PATTERN[i % MIXED_PATTERN.length]
    if (step === 'spread') {
      const full = wide.shift() ?? queue.shift()
      if (full) openings.push({ left: blank, right: blank, full })
      continue
    }
    if (queue.length === 0) continue
    openings.push({ left: page(step[0]), right: page(step[1]) })
  }
  return openings
}

/** Number the pieces in the order they appear in the book, which the layout can change */
function renumber(openings: Opening[]): Opening[] {
  let n = 0
  const num = (item: PageItem): PageItem => {
    if (item.kind === 'sketch') return { ...item, number: ++n }
    if (item.kind === 'grid') return { ...item, items: item.items.map((piece) => ({ ...piece, number: ++n })) }
    return item
  }
  return openings.map((o) => {
    if (o.full) return { ...o, full: { ...o.full, number: ++n } }
    const left = num(o.left)
    return { left, right: num(o.right) }
  })
}

export function buildOpenings(images: IllustrationImage[], book: BookInfo): Opening[] {
  const blank: PageItem = { kind: 'blank' }
  if (book.layout === 'mixed') return renumber(buildMixedOpenings(images, book))
  const openings: Opening[] = []
  let left: PageItem | null = { kind: 'intro', count: images.length, book }
  // A wide piece that arrives while a page is waiting for its partner is held back one opening,
  // so no page is left empty
  const held: SketchItem[] = []
  const flushHeld = () => {
    while (held.length) {
      const full = held.shift()
      if (full) openings.push({ left: blank, right: blank, full })
    }
  }
  images.forEach((image, i) => {
    const item: SketchItem = { kind: 'sketch', image, number: i + 1 }
    if (isWide(image)) {
      if (left) held.push(item)
      else openings.push({ left: blank, right: blank, full: item })
      return
    }
    if (left) {
      openings.push({ left, right: item })
      left = null
      flushHeld()
    } else {
      left = item
    }
  })
  if (left) openings.push({ left, right: blank })
  flushHeld()
  return renumber(openings)
}

export function buildPages(openings: Opening[]): PageSpec[] {
  const pages: PageSpec[] = [{ kind: 'cover' }]
  openings.forEach((_, j) => {
    pages.push({ kind: 'half', opening: j, side: 'left' })
    pages.push({ kind: 'half', opening: j, side: 'right' })
  })
  pages.push({ kind: 'back' })
  return pages
}

/* --------------------------------------------------------- owner settings */

/** The book as it should be shown: built-in settings with the owner's edits applied */
export interface ResolvedBook {
  info: BookInfo
  /** Pieces in reading order, hidden ones left out */
  images: IllustrationImage[]
  openings: Opening[]
}

const CATEGORY_NAMES: Record<BookCategory, IllustrationImage['category']> = { paintings: 'Paintings', sketches: 'Sketches', studies: 'Studies' }

/** The owner's uploads as gallery pieces */
export function uploadedImages(category: BookCategory, config: BookConfig): IllustrationImage[] {
  return (config.uploads ?? []).map((u) => ({
    id: `upload-${u.src}`,
    src: u.src,
    title: u.title,
    category: CATEGORY_NAMES[category],
    width: u.width,
    height: u.height,
  }))
}

/** Every piece of a book in reading order, hidden ones included (for the editor) */
export function orderedImages(category: BookCategory, config: BookConfig): IllustrationImage[] {
  const all = [...illustrationGallery[category], ...uploadedImages(category, config)]
  const bySrc = new Map(all.map((image) => [image.src, image]))
  const listed = (config.order ?? []).flatMap((src) => {
    const image = bySrc.get(src)
    if (!image) return []
    bySrc.delete(src)
    return [image]
  })
  // Pieces the saved order doesn't mention (new artwork) follow in their usual order
  return [...listed, ...all.filter((image) => bySrc.has(image.src))]
}

export function resolveBook(category: BookCategory, config: BookConfig): ResolvedBook {
  const base = BOOKS[category]
  const info: BookInfo = {
    ...base,
    title: config.title?.trim() || base.title,
    tagline: config.tagline ?? base.tagline,
    intro: config.intro ?? base.intro,
    outro: config.outro ?? base.outro,
    cover: config.coverColor ?? base.cover,
    coverImage: config.coverImage ?? null,
  }
  const hidden = new Set(config.hidden ?? [])
  const images = orderedImages(category, config).filter((image) => !hidden.has(image.src))
  const openings = config.layout || config.firstRight ? buildFromLayout(images, info, config) : buildOpenings(images, info)
  return { info, images, openings }
}

/** Lay pieces out strictly in order following the owner's opening layouts; any left over are laid out automatically */
function buildFromLayout(images: IllustrationImage[], book: BookInfo, config: BookConfig): Opening[] {
  const blank: PageItem = { kind: 'blank' }
  const queue: SketchItem[] = images.map((image) => ({ kind: 'sketch', image, number: 0 }))
  const page = (type: PageLayout): PageItem => {
    if (queue.length === 0) return blank
    if (type === 'single') return queue.shift() ?? blank
    return { kind: 'grid', items: queue.splice(0, 4) }
  }
  const firstRight = config.firstRight ?? (book.layout === 'mixed' ? 'grid' : 'single')
  const openings: Opening[] = [{ left: { kind: 'intro', count: images.length, book }, right: page(firstRight) }]
  for (const layout of config.layout ?? []) {
    if (queue.length === 0) break
    if (layout === 'spread') {
      const full = queue.shift()
      if (full) openings.push({ left: blank, right: blank, full })
      continue
    }
    const [left, right] = layout.split('-') as [PageLayout, PageLayout]
    openings.push({ left: page(left), right: page(right) })
  }
  if (queue.length > 0) {
    const rest = buildOpenings(queue.map((piece) => piece.image), book)
    // Drop the automatic intro opening: its right page holds pieces, so keep that page as an opening of its own
    const [first, ...others] = rest
    if (first) openings.push({ left: first.right, right: blank }, ...others)
  }
  return renumber(openings)
}

function pageLayoutOf(item: PageItem): PageLayout {
  return item.kind === 'grid' ? 'grid' : 'single'
}

/** Describe laid-out openings as owner layouts, so the editor can start from what the book shows now */
export function layoutFromOpenings(openings: Opening[]): { firstRight: PageLayout; layout: OpeningLayout[] } {
  const [first, ...rest] = openings
  return {
    firstRight: first ? pageLayoutOf(first.right) : 'single',
    layout: rest.map((o) => (o.full ? 'spread' : (`${pageLayoutOf(o.left)}-${pageLayoutOf(o.right)}` as OpeningLayout))),
  }
}
