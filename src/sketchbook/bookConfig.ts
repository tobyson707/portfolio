/**
 * Owner edits to the sketchbooks, saved through /api/books. Shared by the site and the API, so it must stay
 * free of browser-only code.
 *
 * Every field is optional: whatever is left out keeps the built-in default.
 */

export const BOOK_CATEGORIES = ['paintings', 'sketches', 'studies'] as const
export type BookCategory = (typeof BOOK_CATEGORIES)[number]

/** How one opening (two facing pages) is laid out. single = one piece on the page, grid = four, spread = one across both */
export const OPENING_LAYOUTS = ['single-single', 'grid-grid', 'single-grid', 'grid-single', 'spread'] as const
export type OpeningLayout = (typeof OPENING_LAYOUTS)[number]
export type PageLayout = 'single' | 'grid'

/** Artwork the owner uploaded from their device: a WebP in the Blob store, served through /api/art */
export interface UploadedPiece {
  src: string
  title: string
  width: number
  height: number
}

/** Uploads are WebP files of at most this many bytes */
export const MAX_UPLOAD_BYTES = 200_000

const UPLOAD_SRC = /^\/api\/art\?f=(sketchbooks\/uploads\/(?:paintings|sketches|studies)\/[A-Za-z0-9_-]{1,80}\.webp)$/

/** Whether a piece src is one of the owner's uploads */
export function isUploadSrc(src: string): boolean {
  return UPLOAD_SRC.test(src)
}

/** The Blob pathname behind an upload src, or null */
export function uploadPathname(src: string): string | null {
  return UPLOAD_SRC.exec(src)?.[1] ?? null
}

/** Blob pathnames are only ever under the uploads folder */
export function isUploadPathname(pathname: string): boolean {
  return UPLOAD_SRC.test(`/api/art?f=${pathname}`)
}

export function uploadSrc(pathname: string): string {
  return `/api/art?f=${pathname}`
}

export interface BookConfig {
  title?: string
  tagline?: string
  intro?: string
  outro?: string
  /** Cover colour, #rrggbb */
  coverColor?: string
  /** A piece (by src) shown on the cover, or null for a plain cover */
  coverImage?: string | null
  /** Piece srcs in reading order; pieces not listed follow in their usual order */
  order?: string[]
  /** Piece srcs left out of the book */
  hidden?: string[]
  /** The page facing the intro */
  firstRight?: PageLayout
  /** The openings after the first; pieces beyond these are laid out automatically */
  layout?: OpeningLayout[]
  /** Pieces uploaded from the owner's device */
  uploads?: UploadedPiece[]
}

export type BooksDocument = Partial<Record<BookCategory, BookConfig>>

const MAX_TEXT = 200
const MAX_LIST = 500

function text(value: unknown, max = MAX_TEXT): string | undefined {
  return typeof value === 'string' ? value.slice(0, max) : undefined
}

function srcList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.filter((v): v is string => typeof v === 'string' && v.startsWith('/') && v.length < 400).slice(0, MAX_LIST)
}

/** Keep only well-formed fields, so a bad save can't break the books */
export function sanitizeBookConfig(raw: unknown): BookConfig {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as Record<string, unknown>
  const out: BookConfig = {}
  const title = text(r.title, 40)
  if (title !== undefined) out.title = title
  const tagline = text(r.tagline, 60)
  if (tagline !== undefined) out.tagline = tagline
  const intro = text(r.intro)
  if (intro !== undefined) out.intro = intro
  const outro = text(r.outro)
  if (outro !== undefined) out.outro = outro
  if (typeof r.coverColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.coverColor)) out.coverColor = r.coverColor
  if (r.coverImage === null) out.coverImage = null
  else if (typeof r.coverImage === 'string' && r.coverImage.startsWith('/')) out.coverImage = r.coverImage.slice(0, 400)
  const order = srcList(r.order)
  if (order) out.order = order
  const hidden = srcList(r.hidden)
  if (hidden) out.hidden = hidden
  if (r.firstRight === 'single' || r.firstRight === 'grid') out.firstRight = r.firstRight
  if (Array.isArray(r.layout)) {
    out.layout = r.layout
      .filter((v): v is OpeningLayout => (OPENING_LAYOUTS as readonly string[]).includes(v as string))
      .slice(0, MAX_LIST)
  }
  if (Array.isArray(r.uploads)) {
    const uploads = r.uploads.flatMap((u): UploadedPiece[] => {
      if (!u || typeof u !== 'object') return []
      const v = u as Record<string, unknown>
      const dim = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 10_000 ? Math.round(n) : null)
      const width = dim(v.width)
      const height = dim(v.height)
      if (typeof v.src !== 'string' || !isUploadSrc(v.src) || !width || !height) return []
      return [{ src: v.src, title: text(v.title, 80) ?? 'Untitled', width, height }]
    })
    out.uploads = uploads.slice(0, MAX_LIST)
  }
  return out
}

export function sanitizeBooksDocument(raw: unknown): BooksDocument {
  if (!raw || typeof raw !== 'object') return {}
  const out: BooksDocument = {}
  for (const category of BOOK_CATEGORIES) {
    const value = (raw as Record<string, unknown>)[category]
    if (value) out[category] = sanitizeBookConfig(value)
  }
  return out
}

/** Stable text form of a config: same fields in the same order, empty ones dropped */
function canonical(config: BookConfig | undefined | null): string {
  const clean = sanitizeBookConfig(config ?? {}) as Record<string, unknown>
  return JSON.stringify(Object.keys(clean).sort().map((key) => [key, clean[key]]))
}

/** Whether two configs describe the same book */
export function sameConfig(a: BookConfig | undefined | null, b: BookConfig | undefined | null): boolean {
  return canonical(a) === canonical(b)
}
