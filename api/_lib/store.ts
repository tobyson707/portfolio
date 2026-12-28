import { del, get } from '@vercel/blob'
import { sanitizeBooksDocument, uploadPathname, type BookConfig, type BooksDocument } from '../../src/sketchbook/bookConfig.js'

/** Where the sketchbook edits and uploads live in the project's Blob store */

export const BOOKS_PATHNAME = 'sketchbooks/books.json'
// Match the store's access setting: private unless told otherwise
export const ACCESS = process.env.SKETCHBOOK_BLOB_ACCESS === 'public' ? 'public' : 'private'

export async function readBooks(fresh: boolean): Promise<BooksDocument> {
  const result = await get(BOOKS_PATHNAME, { access: ACCESS, useCache: !fresh })
  if (!result || result.statusCode !== 200 || !result.stream) return {}
  const text = await new Response(result.stream).text()
  return sanitizeBooksDocument(JSON.parse(text))
}

/** Upload pathnames a saved book refers to */
export function uploadPathnames(config: BookConfig | undefined): Set<string> {
  const out = new Set<string>()
  for (const u of config?.uploads ?? []) {
    const pathname = uploadPathname(u.src)
    if (pathname) out.add(pathname)
  }
  return out
}

/** Delete upload files; a file that is already gone is not an error */
export async function deleteUploads(pathnames: Iterable<string>): Promise<void> {
  const list = [...pathnames]
  if (list.length > 0) await del(list)
}
