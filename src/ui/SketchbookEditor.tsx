import { useEffect, useMemo, useRef, useState } from 'react'
import type { IllustrationImage } from '../data/worksManifest'
import { getResponsiveImage } from '../utils/responsiveImage'
import { OPENING_LAYOUTS, isUploadSrc, sameConfig, type BookCategory, type BookConfig, type OpeningLayout, type PageLayout, type UploadedPiece } from '../sketchbook/bookConfig'
import { BOOKS, layoutFromOpenings, orderedImages, piecesOfOpening, resolveBook } from '../sketchbook/layout'
import { useBooks } from '../sketchbook/useBooks'
import { titleFromFile, toWebp } from '../sketchbook/toWebp'

/**
 * The owner's sketchbook editor: cover, text, which pieces appear and in what order, and how each opening is laid out.
 * Changes show in the book straight away and are stored only when saved.
 */

const LAYOUT_LABELS: Record<OpeningLayout, string> = {
  'single-single': 'One per page',
  'grid-grid': 'Grid · Grid',
  'single-grid': 'One · Grid',
  'grid-single': 'Grid · One',
  spread: 'Full spread',
}

function thumb(src: string): string {
  return getResponsiveImage(src, { maxWidth: 640, includeOriginal: false }).src
}

function shortName(src: string): string {
  return decodeURIComponent(src.split('/').pop() ?? src).replace(/\.\w+$/, '')
}

type Tab = 'cover' | 'pieces' | 'layout'

export default function SketchbookEditor({
  category,
  draft,
  onChange,
  onDone,
}: {
  category: BookCategory
  draft: BookConfig
  onChange: (next: BookConfig) => void
  onDone: () => void
}) {
  const saved = useBooks((s) => s.books[category])
  const storage = useBooks((s) => s.storage)
  const ownerName = useBooks((s) => s.ownerName)
  const save = useBooks((s) => s.save)
  const signOut = useBooks((s) => s.signOut)
  const [tab, setTab] = useState<Tab>('pieces')
  const [status, setStatus] = useState<{ kind: 'idle' | 'saving' | 'saved' | 'uploaded' | 'error'; message?: string }>({ kind: 'idle' })
  const [dragSrc, setDragSrc] = useState<string | null>(null)
  const upload = useBooks((s) => s.upload)
  const discardUpload = useBooks((s) => s.discardUpload)
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // Uploads finish one by one while the owner may keep editing: always add to the latest draft
  const latestDraft = useRef(draft)
  useEffect(() => {
    latestDraft.current = draft
  }, [draft])

  const base = BOOKS[category]
  const allImages = useMemo(() => orderedImages(category, draft), [category, draft])
  const hidden = useMemo(() => new Set(draft.hidden ?? []), [draft.hidden])
  const resolved = useMemo(() => resolveBook(category, draft), [category, draft])
  const dirty = !sameConfig(draft, saved)

  const update = (patch: Partial<BookConfig>) => {
    setStatus({ kind: 'idle' })
    onChange({ ...draft, ...patch })
  }

  // Reordering and hiding pieces keeps the full order, so new artwork later lands at the end
  const setOrder = (images: IllustrationImage[]) => update({ order: images.map((image) => image.src) })
  const move = (src: string, to: number) => {
    const list = [...allImages]
    const from = list.findIndex((image) => image.src === src)
    if (from < 0 || to < 0 || to >= list.length || from === to) return
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
    setOrder(list)
  }
  const toggleHidden = (src: string) => {
    const next = new Set(hidden)
    if (next.has(src)) next.delete(src)
    else next.add(src)
    update({ hidden: [...next] })
  }

  const savedUploads = useMemo(() => new Set((saved?.uploads ?? []).map((u) => u.src)), [saved])

  // Files that were uploaded but never saved into the book are removed from the store
  const forget = (srcs: string[]) => {
    for (const src of srcs) {
      if (savedUploads.has(src)) continue
      discardUpload(src).catch((error: unknown) => console.warn('Could not remove an unsaved upload:', src, error))
    }
  }

  const onFiles = async (files: File[]) => {
    if (files.length === 0) return
    setUploading({ done: 0, total: files.length })
    setStatus({ kind: 'idle' })
    const failed: string[] = []
    let added = 0
    for (const file of files) {
      try {
        const webp = await toWebp(file)
        const src = await upload(category, webp.blob)
        const piece: UploadedPiece = { src, title: titleFromFile(file.name), width: webp.width, height: webp.height }
        const current = latestDraft.current
        // New pieces go to the front of the book
        const order = [src, ...orderedImages(category, current).map((image) => image.src)]
        const next = { ...current, uploads: [...(current.uploads ?? []), piece], order }
        latestDraft.current = next
        onChange(next)
        added += 1
      } catch (error) {
        failed.push(error instanceof Error ? error.message : `${file.name} failed`)
      }
      setUploading((u) => (u ? { ...u, done: u.done + 1 } : u))
    }
    setUploading(null)
    if (failed.length > 0) setStatus({ kind: 'error', message: failed.join(' ') })
    else setStatus({ kind: 'uploaded', message: `${added} ${added === 1 ? 'piece' : 'pieces'} added at the front. Save to put ${added === 1 ? 'it' : 'them'} in the book.` })
  }

  const removeUpload = (src: string) => {
    if (!window.confirm('Delete this uploaded piece? It leaves the book when you save.')) return
    update({
      uploads: (draft.uploads ?? []).filter((u) => u.src !== src),
      order: draft.order?.filter((s) => s !== src),
      hidden: draft.hidden?.filter((s) => s !== src),
      coverImage: draft.coverImage === src ? null : draft.coverImage,
    })
    forget([src])
  }

  // Layout edits start from what the book shows now
  const currentLayout = () => {
    const auto = layoutFromOpenings(resolved.openings)
    return { firstRight: draft.firstRight ?? auto.firstRight, layout: draft.layout ?? auto.layout }
  }
  const setOpeningLayout = (index: number, value: OpeningLayout) => {
    const { firstRight, layout } = currentLayout()
    const next = [...layout]
    next[index] = value
    update({ firstRight, layout: next })
  }
  const setFirstRight = (value: PageLayout) => {
    const { layout } = currentLayout()
    update({ firstRight: value, layout })
  }

  const onSave = async () => {
    setStatus({ kind: 'saving' })
    try {
      await save(category, draft)
      setStatus({ kind: 'saved' })
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Save failed' })
    }
  }
  const onReset = async () => {
    if (!window.confirm(`Reset ${base.title.toLowerCase()} to the built-in book? Your saved edits for it, and any pieces you uploaded to it, are removed.`)) return
    setStatus({ kind: 'saving' })
    try {
      await save(category, null)
      forget((draft.uploads ?? []).map((u) => u.src))
      onChange({})
      setStatus({ kind: 'saved' })
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Reset failed' })
    }
  }
  const onDiscard = () => {
    forget((draft.uploads ?? []).map((u) => u.src))
    onChange(saved ?? {})
    setStatus({ kind: 'idle' })
  }

  const autoLayout = layoutFromOpenings(resolved.openings)

  return (
    <aside className="sb-editor" aria-label="Edit sketchbook">
      <header className="sb-editor-head">
        <div>
          <p className="sb-editor-eyebrow">Editing</p>
          <h2 className="sb-editor-title">{resolved.info.title}</h2>
        </div>
        <button type="button" className="sb-editor-done" onClick={onDone}>
          Done
        </button>
      </header>

      {!storage && (
        <p className="sb-editor-warning">
          No Blob store is connected to this Vercel project yet, so saving won’t work. You can still try changes here.
        </p>
      )}

      <nav className="sb-editor-tabs" role="tablist">
        {(['cover', 'pieces', 'layout'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
            {t === 'cover' ? 'Cover & text' : t === 'pieces' ? 'Pieces' : 'Layout'}
          </button>
        ))}
      </nav>

      <div className="sb-editor-body">
        {tab === 'cover' && (
          <div className="sb-editor-fields">
            <label>
              <span>Title</span>
              <input value={draft.title ?? ''} placeholder={base.title} maxLength={40} onChange={(e) => update({ title: e.target.value })} />
            </label>
            <label>
              <span>Tagline</span>
              <input value={draft.tagline ?? base.tagline} maxLength={60} onChange={(e) => update({ tagline: e.target.value })} />
            </label>
            <label>
              <span>Cover colour</span>
              <span className="sb-editor-color">
                <input type="color" value={draft.coverColor ?? base.cover} onChange={(e) => update({ coverColor: e.target.value })} />
                <code>{draft.coverColor ?? base.cover}</code>
              </span>
            </label>
            <div className="sb-editor-field">
              <span>Cover picture</span>
              <div className="sb-editor-cover-pick">
                {draft.coverImage ? (
                  <>
                    <img src={thumb(draft.coverImage)} alt="" />
                    <button type="button" onClick={() => update({ coverImage: null })}>
                      Remove
                    </button>
                  </>
                ) : (
                  <p>None. Pick one with ★ under Pieces.</p>
                )}
              </div>
            </div>
            <label>
              <span>First page text</span>
              <textarea rows={3} value={draft.intro ?? base.intro} maxLength={200} onChange={(e) => update({ intro: e.target.value })} />
            </label>
            <label>
              <span>Back cover text</span>
              <textarea rows={3} value={draft.outro ?? base.outro} maxLength={200} onChange={(e) => update({ outro: e.target.value })} />
            </label>
          </div>
        )}

        {tab === 'pieces' && (
          <>
            <div className="sb-editor-upload">
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])]
                  e.target.value = ''
                  void onFiles(files)
                }}
              />
              <button type="button" className="sb-editor-upload-btn" disabled={!storage || uploading !== null} onClick={() => fileInput.current?.click()}>
                {uploading ? `Preparing ${Math.min(uploading.done + 1, uploading.total)} of ${uploading.total}…` : '＋ Upload artwork'}
              </button>
              <span>Saved as WebP, 200 KB or less</span>
            </div>
            <p className="sb-editor-help">
              Drag to reorder (or use ‹ ›). The eye hides a piece from the book; ★ puts it on the cover. {allImages.length - hidden.size} of{' '}
              {allImages.length} shown.
            </p>
            <ol className="sb-editor-pieces">
              {allImages.map((image, i) => {
                const isHidden = hidden.has(image.src)
                const isCover = draft.coverImage === image.src
                return (
                  <li
                    key={image.src}
                    className={`sb-piece${isHidden ? ' is-hidden' : ''}${dragSrc === image.src ? ' is-dragging' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      setDragSrc(image.src)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragOver={(e) => {
                      if (!dragSrc) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      if (dragSrc) move(dragSrc, i)
                      setDragSrc(null)
                    }}
                    onDragEnd={() => setDragSrc(null)}
                  >
                    <img src={thumb(image.src)} alt={shortName(image.src)} draggable={false} loading="lazy" decoding="async" />
                    <span className="sb-piece-num">{i + 1}</span>
                    {isUploadSrc(image.src) && (
                      <button type="button" className="sb-piece-delete" aria-label={`Delete ${image.title}`} onClick={() => removeUpload(image.src)}>
                        ✕
                      </button>
                    )}
                    <div className="sb-piece-tools">
                      <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => move(image.src, i - 1)}>
                        ‹
                      </button>
                      <button type="button" aria-label={isHidden ? 'Show in book' : 'Hide from book'} aria-pressed={isHidden} onClick={() => toggleHidden(image.src)}>
                        {isHidden ? '◌' : '◉'}
                      </button>
                      <button
                        type="button"
                        aria-label={isCover ? 'Remove from cover' : 'Use on cover'}
                        aria-pressed={isCover}
                        className={isCover ? 'is-on' : ''}
                        onClick={() => update({ coverImage: isCover ? null : image.src })}
                      >
                        ★
                      </button>
                      <button type="button" aria-label="Move later" disabled={i === allImages.length - 1} onClick={() => move(image.src, i + 1)}>
                        ›
                      </button>
                    </div>
                  </li>
                )
              })}
            </ol>
          </>
        )}

        {tab === 'layout' && (
          <>
            <p className="sb-editor-help">
              Pieces fill the openings in order. Change any opening and the rest follow on.
              {(draft.layout || draft.firstRight) && (
                <>
                  {' '}
                  <button type="button" className="sb-editor-link" onClick={() => update({ layout: undefined, firstRight: undefined })}>
                    Back to automatic layout
                  </button>
                </>
              )}
            </p>
            <ol className="sb-editor-openings">
              {resolved.openings.map((opening, j) => {
                const pieces = piecesOfOpening(opening)
                return (
                  <li key={j} className="sb-opening">
                    <span className="sb-opening-num">{j + 1}</span>
                    <div className="sb-opening-thumbs">
                      {pieces.slice(0, 8).map((piece) => (
                        <img key={piece.image.src} src={thumb(piece.image.src)} alt="" loading="lazy" decoding="async" />
                      ))}
                      {pieces.length === 0 && <em>Empty</em>}
                    </div>
                    {j === 0 ? (
                      <select value={draft.firstRight ?? autoLayout.firstRight} onChange={(e) => setFirstRight(e.target.value as PageLayout)} aria-label="Page facing the intro">
                        <option value="single">Intro · One</option>
                        <option value="grid">Intro · Grid</option>
                      </select>
                    ) : (
                      <select
                        value={(draft.layout ?? autoLayout.layout)[j - 1] ?? autoLayout.layout[j - 1]}
                        onChange={(e) => setOpeningLayout(j - 1, e.target.value as OpeningLayout)}
                        aria-label={`Layout of opening ${j + 1}`}
                      >
                        {OPENING_LAYOUTS.map((layout) => (
                          <option key={layout} value={layout}>
                            {LAYOUT_LABELS[layout]}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                )
              })}
            </ol>
          </>
        )}
      </div>

      <footer className="sb-editor-foot">
        <p className={`sb-editor-status is-${status.kind}`} role="status">
          {status.kind === 'saving'
            ? 'Saving…'
            : status.kind === 'saved'
              ? 'Saved. Visitors see it within a minute.'
              : status.kind === 'error' || status.kind === 'uploaded'
                ? status.message
                : dirty
                  ? 'Unsaved changes'
                  : 'No changes'}
        </p>
        <div className="sb-editor-actions">
          <button type="button" className="sb-editor-save" disabled={!dirty || status.kind === 'saving' || !storage || uploading !== null} onClick={onSave}>
            Save
          </button>
          <button type="button" disabled={!dirty || status.kind === 'saving' || uploading !== null} onClick={onDiscard}>
            Discard
          </button>
        </div>
        <div className="sb-editor-meta">
          <button type="button" className="sb-editor-link" disabled={!saved || status.kind === 'saving'} onClick={onReset}>
            Reset to built-in
          </button>
          <span>
            {ownerName ? `${ownerName} · ` : ''}
            <button type="button" className="sb-editor-link" onClick={() =>
                signOut().then(onDone, (error: unknown) =>
                  setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Sign out failed' })
                )
              }>
              Sign out
            </button>
          </span>
        </div>
      </footer>
    </aside>
  )
}
