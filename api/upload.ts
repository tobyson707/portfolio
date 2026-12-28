import { put } from '@vercel/blob'
import { BOOK_CATEGORIES, MAX_UPLOAD_BYTES, isUploadPathname, uploadSrc, type BookCategory } from '../src/sketchbook/bookConfig.js'
import { getSession, isSameOrigin, json } from './_lib/session.js'
import { ACCESS, deleteUploads, readBooks, uploadPathnames } from './_lib/store.js'

/**
 * Artwork the owner uploads for a sketchbook. The browser has already turned it into a WebP of at most 200 KB;
 * this checks that again and stores it. The piece joins the book when the owner saves.
 *
 * POST /api/upload?book=paintings   body: the WebP file          -> { src }
 * DELETE /api/upload?f=<pathname>   an upload that was never saved (the owner discarded it)
 */

function isWebp(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  return bytes.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
}

function guard(request: Request): Response | null {
  if (!isSameOrigin(request)) return json({ error: 'Forbidden' }, 403)
  if (!getSession(request)) return json({ error: 'Sign in as the owner first' }, 401)
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ error: 'No Blob store is connected to this project' }, 503)
  return null
}

export async function POST(request: Request): Promise<Response> {
  const denied = guard(request)
  if (denied) return denied
  const book = new URL(request.url).searchParams.get('book')
  if (!BOOK_CATEGORIES.includes(book as BookCategory)) return json({ error: 'Unknown book' }, 400)

  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.length > MAX_UPLOAD_BYTES) return json({ error: 'The picture is over 200 KB' }, 413)
  if (!isWebp(bytes)) return json({ error: 'Only WebP pictures can be uploaded' }, 415)

  const name = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`
  const pathname = `sketchbooks/uploads/${book}/${name}.webp`
  await put(pathname, new Blob([bytes], { type: 'image/webp' }), {
    access: ACCESS,
    addRandomSuffix: false,
    contentType: 'image/webp',
    cacheControlMaxAge: 31_536_000,
  })
  return json({ src: uploadSrc(pathname) }, 201, { 'Cache-Control': 'no-store' })
}

export async function DELETE(request: Request): Promise<Response> {
  const denied = guard(request)
  if (denied) return denied
  const pathname = new URL(request.url).searchParams.get('f') ?? ''
  if (!isUploadPathname(pathname)) return json({ error: 'Not an upload' }, 400)
  // A piece a saved book still shows stays; saving without it removes the file
  const books = await readBooks(true)
  if (BOOK_CATEGORIES.some((category) => uploadPathnames(books[category]).has(pathname))) {
    return json({ error: 'That piece is still in a saved book' }, 409)
  }
  await deleteUploads([pathname])
  return json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
}
