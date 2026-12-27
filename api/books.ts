import { get, put } from '@vercel/blob'
import { BOOK_CATEGORIES, sanitizeBookConfig, sanitizeBooksDocument, type BookCategory, type BooksDocument } from '../src/sketchbook/bookConfig.js'
import { getSession, isSameOrigin, json } from './_lib/session.js'

/**
 * The owner's sketchbook edits, kept as one JSON file in Vercel Blob.
 * GET: anyone (the site reads it to lay out the books). PUT: the signed-in owner only.
 * Environment: BLOB_READ_WRITE_TOKEN (added when a Blob store is connected to the project)
 */

const PATHNAME = 'sketchbooks/books.json'
// Match the store's access setting: private unless told otherwise
const ACCESS = process.env.SKETCHBOOK_BLOB_ACCESS === 'public' ? 'public' : 'private'

async function readDocument(fresh: boolean): Promise<BooksDocument> {
  const result = await get(PATHNAME, { access: ACCESS, useCache: !fresh })
  if (!result || result.statusCode !== 200 || !result.stream) return {}
  const text = await new Response(result.stream).text()
  return sanitizeBooksDocument(JSON.parse(text))
}

export async function GET(): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ books: {}, storage: false }, 200, { 'Cache-Control': 'no-store' })
  const books = await readDocument(false)
  // Visitors may see a save up to about half a minute late; the owner's own page updates at once
  return json({ books, storage: true }, 200, { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=300' })
}

export async function PUT(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: 'Forbidden' }, 403)
  if (!getSession(request)) return json({ error: 'Sign in as the owner first' }, 401)
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ error: 'No Blob store is connected to this project' }, 503)

  const body = await request.text()
  if (body.length > 200_000) return json({ error: 'Too large' }, 413)
  const parsed = JSON.parse(body) as { category?: string; config?: unknown }
  if (!BOOK_CATEGORIES.includes(parsed.category as BookCategory)) return json({ error: 'Unknown book' }, 400)
  const category = parsed.category as BookCategory

  const books = await readDocument(true)
  if (parsed.config === null) delete books[category]
  else books[category] = sanitizeBookConfig(parsed.config)

  await put(PATHNAME, JSON.stringify(books), {
    access: ACCESS,
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json',
    cacheControlMaxAge: 60,
  })
  return json({ books }, 200, { 'Cache-Control': 'no-store' })
}
