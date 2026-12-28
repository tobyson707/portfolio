import { create } from 'zustand'
import { sanitizeBooksDocument, uploadPathname, type BookCategory, type BookConfig, type BooksDocument } from './bookConfig'

/**
 * The owner's saved sketchbook edits and whether this visitor is the owner.
 * Both come from the Vercel Functions in /api; where those aren't running (local dev) the books use their defaults.
 */

type Status = 'idle' | 'loading' | 'ready' | 'unavailable'

interface BooksState {
  books: BooksDocument
  status: Status
  owner: boolean
  ownerName: string | null
  /** Whether a Blob store is connected, so saving can work */
  storage: boolean
  load: () => void
  save: (category: BookCategory, config: BookConfig | null) => Promise<void>
  /** Store an uploaded WebP; returns its src */
  upload: (category: BookCategory, file: Blob) => Promise<string>
  /** Remove an upload that was never saved into a book */
  discardUpload: (src: string) => Promise<void>
  signOut: () => Promise<void>
}

async function failure(response: Response, fallback: string): Promise<Error> {
  // The API answers errors in JSON; anything else (a proxy page, say) gets the plain status
  const isJson = (response.headers.get('content-type') ?? '').includes('application/json')
  const body = isJson ? ((await response.json()) as { error?: string }) : null
  return new Error(body?.error ?? `${fallback} (${response.status})`)
}

async function readJson(response: Response): Promise<unknown> {
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !type.includes('application/json')) throw new Error(`Request failed (${response.status})`)
  return response.json()
}

export const useBooks = create<BooksState>((set, get) => ({
  books: {},
  status: 'idle',
  owner: false,
  ownerName: null,
  storage: false,
  load: () => {
    if (get().status !== 'idle') return
    set({ status: 'loading' })
    Promise.all([
      fetch('/api/books').then(readJson),
      fetch('/api/auth/me', { credentials: 'same-origin' }).then(readJson),
    ]).then(
      ([booksBody, meBody]) => {
        const b = booksBody as { books?: unknown; storage?: boolean }
        const m = meBody as { owner?: boolean; name?: string }
        set({
          books: sanitizeBooksDocument(b.books),
          storage: b.storage === true,
          owner: m.owner === true,
          ownerName: m.name ?? null,
          status: 'ready',
        })
      },
      (error: unknown) => {
        // No API here (local dev or a static preview): the books simply use their built-in settings
        console.info('Sketchbook settings unavailable, using defaults:', error instanceof Error ? error.message : error)
        set({ status: 'unavailable' })
      }
    )
  },
  save: async (category, config) => {
    const response = await fetch('/api/books', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, config }),
    })
    if (!response.ok) throw await failure(response, 'Save failed')
    const body = (await response.json()) as { books?: unknown }
    set({ books: sanitizeBooksDocument(body.books) })
  },
  upload: async (category, file) => {
    const response = await fetch(`/api/upload?book=${category}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'image/webp' },
      body: file,
    })
    if (!response.ok) throw await failure(response, 'Upload failed')
    const body = (await response.json()) as { src?: string }
    if (!body.src) throw new Error('Upload failed')
    return body.src
  },
  discardUpload: async (src) => {
    const pathname = uploadPathname(src)
    if (!pathname) return
    const response = await fetch(`/api/upload?f=${encodeURIComponent(pathname)}`, { method: 'DELETE', credentials: 'same-origin' })
    if (!response.ok) throw await failure(response, 'Delete failed')
  },
  signOut: async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
    set({ owner: false, ownerName: null })
  },
}))

/** The sign-in link; it brings the owner back to the page they were on */
export function ownerSignInUrl(): string {
  const back = `${window.location.pathname}${window.location.hash}`
  return `/api/auth/login?return=${encodeURIComponent(back)}`
}
