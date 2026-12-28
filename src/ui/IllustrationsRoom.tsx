import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { getResponsiveImage } from '../utils/responsiveImage'
import { BOOK_CATEGORIES, type BookCategory } from '../sketchbook/bookConfig'
import { resolveBook } from '../sketchbook/layout'
import { useBooks } from '../sketchbook/useBooks'
import { drawCover, makeDeskBackground } from '../sketchbook/draw'

/**
 * The Illustrations room: the three sketchbooks (Paintings, Sketches, Studies) lying on a dark desk.
 * Picking one opens it as a 3D sketchbook on top of the room; closing the book comes back here.
 */

const NO_EDITS = {}

/** DESK 01, the live drawing desk */
const DESK_URL = 'https://desk.tobixp.com'

/** The book's real cover, drawn the same way as in the 3D sketchbook, including the owner's edits */
function useCoverImage(category: BookCategory): { src: string | null; title: string; tagline: string; count: number } {
  const config = useBooks((s) => s.books[category]) ?? NO_EDITS
  const book = useMemo(() => resolveBook(category, config), [category, config])
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    setSrc(drawCover('cover', book.info).toDataURL('image/jpeg', 0.9))
    const coverSrc = book.info.coverImage
    if (!coverSrc) return
    let current = true
    const img = new Image()
    img.decoding = 'async'
    img.src = getResponsiveImage(coverSrc, { maxWidth: 960, includeOriginal: false }).src
    img.onload = () => {
      if (current) setSrc(drawCover('cover', book.info, img).toDataURL('image/jpeg', 0.9))
    }
    img.onerror = () => console.warn('Sketchbook cover image failed to load:', coverSrc)
    return () => {
      current = false
    }
  }, [book])

  return { src, title: book.info.title, tagline: book.info.tagline, count: book.images.length }
}

function DeskBook({ category, index, onOpen }: { category: BookCategory; index: number; onOpen: (c: BookCategory) => void }) {
  const cover = useCoverImage(category)
  const reduced = useReducedMotion()
  return (
    <motion.button
      type="button"
      className={`ill-book ill-book--${index}`}
      onClick={() => onOpen(category)}
      aria-label={`Open the ${cover.title.toLowerCase()} sketchbook, ${cover.count} pieces`}
      initial={reduced ? false : { opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: reduced ? 0 : 0.15 + index * 0.1, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="ill-book-float">
        <span className="ill-book-3d">
          <span className="ill-book-pages" aria-hidden="true" />
          <span className="ill-book-cover">{cover.src && <img src={cover.src} alt="" draggable={false} />}</span>
        </span>
        <span className="ill-book-shadow" aria-hidden="true" />
      </span>
      <span className="ill-book-label">
        <span className="ill-book-title">{cover.title}</span>
        <span className="ill-book-meta">
          {cover.tagline} · {cover.count} pieces
        </span>
      </span>
    </motion.button>
  )
}

export default function IllustrationsRoom({
  covered,
  onOpenBook,
  onClose,
}: {
  /** A sketchbook is open on top: the room ignores keys meanwhile */
  covered: boolean
  onOpenBook: (category: BookCategory) => void
  onClose: () => void
}) {
  const load = useBooks((s) => s.load)
  useEffect(() => load(), [load])
  const desk = useMemo(() => makeDeskBackground(), [])

  useEffect(() => {
    if (covered) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [covered, onClose])

  return createPortal(
    <motion.div
      className="ill-room"
      role="dialog"
      aria-modal="true"
      aria-label="Illustrations: three sketchbooks"
      style={desk ? { backgroundImage: `radial-gradient(ellipse at 50% 40%, rgba(255,255,255,0.06), transparent 60%), url(${desk})` } : undefined}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
    >
      <header className="sturvs-header-bar ill-room-header">
        <div className="sturvs-brand-cluster">
          <h2 className="sturvs-brand-name">ILLUSTRATIONS</h2>
          <span className="sturvs-brand-dot" aria-hidden="true">·</span>
          <span className="sturvs-brand-meta">THREE SKETCHBOOKS</span>
        </div>
        <button type="button" className="sturvs-return-btn" onClick={onClose} aria-label="Back to Works" title="Back to Works (Esc)">
          <span className="sturvs-return-icon" aria-hidden="true">✕</span>
          <span className="sturvs-return-label">WORKS</span>
        </button>
      </header>

      <div className="ill-desk">
        {BOOK_CATEGORIES.map((category, i) => (
          <DeskBook key={category} category={category} index={i} onOpen={onOpenBook} />
        ))}
      </div>
      <footer className="ill-room-foot">
        <p className="ill-room-hint">Pick a sketchbook</p>
        {/* DESK 01: Tobi's live drawing desk, a separate site */}
        <a className="ill-desk-link" href={DESK_URL} target="_blank" rel="noopener noreferrer">
          <span className="ill-desk-dot" aria-hidden="true" />
          <span className="ill-desk-name">DESK 01</span>
          <span className="ill-desk-sep" aria-hidden="true">·</span>
          <span>Watch me draw live</span>
          <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </footer>
    </motion.div>,
    document.body
  )
}
