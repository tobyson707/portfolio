import { get } from '@vercel/blob'
import { isUploadPathname } from '../src/sketchbook/bookConfig.js'
import { ACCESS } from './_lib/store.js'

/**
 * Serves the owner's uploaded artwork from the Blob store (which may be private) to every visitor.
 * GET /api/art?f=sketchbooks/uploads/<book>/<name>.webp
 * Each upload has its own name and never changes, so browsers and the CDN keep it for a year.
 */
export async function GET(request: Request): Promise<Response> {
  const pathname = new URL(request.url).searchParams.get('f') ?? ''
  if (!isUploadPathname(pathname) || !process.env.BLOB_READ_WRITE_TOKEN) return new Response('Not found', { status: 404 })
  const result = await get(pathname, { access: ACCESS })
  if (!result || result.statusCode !== 200) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(result.stream, {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
