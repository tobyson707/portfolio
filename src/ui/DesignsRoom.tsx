import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { BRAND_PROJECTS } from '../data/brandIdentityManifest'
import { PRODUCT_CATALOGUE_PROJECTS } from '../data/productDesignManifest'
import { STURVS_ARTWORKS } from '../data/sturvsManifest'
import { getResponsiveImage } from '../utils/responsiveImage'
import { makeDeskBackground } from '../sketchbook/draw'

/**
 * The Designs room: three big folder icons. A folder opens to show its pieces;
 * any piece (or "Open") launches that category's full page.
 */

export type DesignFolder = 'branding' | 'product' | 'sturvs'

interface Piece {
  key: string
  name: string
  meta?: string
  thumb: string
}

const FOLDERS: Record<DesignFolder, { name: string; blurb: string; pieces: () => Piece[] }> = {
  branding: {
    name: 'Branding & Identity',
    blurb: 'Logos, identities and the systems around them',
    pieces: () =>
      BRAND_PROJECTS.map((p) => ({
        key: p.id,
        name: p.title,
        meta: [p.category, p.year].filter(Boolean).join(' · '),
        thumb: p.coverImage || p.images[0]?.src || '',
      })),
  },
  product: {
    name: 'Product Design',
    blurb: 'Websites, apps and interfaces',
    pieces: () =>
      PRODUCT_CATALOGUE_PROJECTS.map((p) => ({
        key: p.id,
        name: p.title,
        meta: [p.client, p.year].filter(Boolean).join(' · '),
        thumb: p.thumbnail,
      })),
  },
  sturvs: {
    name: 'STURVS',
    blurb: 'A freeform board of concepts, studies and experiments',
    pieces: () =>
      STURVS_ARTWORKS.map((a) => ({
        key: a.id,
        name: a.title,
        meta: a.typeLabel || a.category,
        thumb: a.src,
      })),
  },
}
const FOLDER_IDS = Object.keys(FOLDERS) as DesignFolder[]

function thumb(src: string, maxWidth = 480): string {
  return getResponsiveImage(src, { maxWidth, includeOriginal: false }).src
}

/** A big folder icon, like the ones on a computer, with its first pieces peeking out */
function DeskFolder({ id, index, onOpen, hidden }: { id: DesignFolder; index: number; onOpen: (id: DesignFolder) => void; hidden: boolean }) {
  const folder = FOLDERS[id]
  const pieces = useMemo(() => folder.pieces(), [folder])
  const reduced = useReducedMotion()
  return (
    <motion.button
      type="button"
      className={`dr-folder dr-folder--${id}`}
      onClick={() => onOpen(id)}
      tabIndex={hidden ? -1 : undefined}
      aria-label={`Open the ${folder.name} folder, ${pieces.length} pieces`}
      initial={reduced ? false : { opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: reduced ? 0 : 0.15 + index * 0.1, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="dr-folder-body">
        <span className="dr-folder-back" aria-hidden="true" />
        <span className="dr-folder-peek" aria-hidden="true">
          {pieces.slice(0, 3).map((p, i) => (
            <img key={p.key} className={`dr-peek dr-peek--${i}`} src={thumb(p.thumb, 320)} alt="" draggable={false} loading="lazy" decoding="async" />
          ))}
        </span>
        <span className="dr-folder-front" aria-hidden="true" />
      </span>
      <span className="dr-folder-label">
        <span className="dr-folder-name">{folder.name}</span>
        <span className="dr-folder-meta">{pieces.length} pieces</span>
      </span>
    </motion.button>
  )
}

function OpenFolder({ id, onBack, onLaunch }: { id: DesignFolder; onBack: () => void; onLaunch: (id: DesignFolder) => void }) {
  const folder = FOLDERS[id]
  const pieces = useMemo(() => folder.pieces(), [folder])
  const reduced = useReducedMotion()
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => backRef.current?.focus({ preventScroll: true }), [])
  return (
    <motion.section
      className={`dr-open dr-open--${id}`}
      aria-label={`${folder.name} folder`}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.98 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className="dr-open-head">
        <button ref={backRef} type="button" className="dr-open-back" onClick={onBack} aria-label="Back to the folders">
          <span aria-hidden="true">‹</span> Folders
        </button>
        <div className="dr-open-title">
          <h3>{folder.name}</h3>
          <p>
            {folder.blurb} · {pieces.length} pieces
          </p>
        </div>
        <button type="button" className="dr-open-launch" onClick={() => onLaunch(id)}>
          Open {folder.name} <span aria-hidden="true">→</span>
        </button>
      </header>
      <ul className="dr-grid">
        {pieces.map((p) => (
          <li key={p.key}>
            <button type="button" className="dr-piece" onClick={() => onLaunch(id)}>
              <span className="dr-piece-img">
                <img src={thumb(p.thumb)} alt="" loading="lazy" decoding="async" draggable={false} />
              </span>
              <span className="dr-piece-name">{p.name}</span>
              {p.meta && <span className="dr-piece-meta">{p.meta}</span>}
            </button>
          </li>
        ))}
      </ul>
    </motion.section>
  )
}

export default function DesignsRoom({
  covered,
  onLaunch,
  onClose,
}: {
  /** A design page is open on top: the room ignores keys meanwhile */
  covered: boolean
  onLaunch: (folder: DesignFolder) => void
  onClose: () => void
}) {
  const desk = useMemo(() => makeDeskBackground(), [])
  const [open, setOpen] = useState<DesignFolder | null>(null)

  useEffect(() => {
    if (covered) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (open) setOpen(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [covered, open, onClose])

  return createPortal(
    <motion.div
      className="ill-room dr-room"
      role="dialog"
      aria-modal="true"
      aria-label="Designs: three folders"
      style={desk ? { backgroundImage: `radial-gradient(ellipse at 50% 40%, rgba(255,255,255,0.06), transparent 60%), url(${desk})` } : undefined}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
    >
      <header className="sturvs-header-bar ill-room-header">
        <div className="sturvs-brand-cluster">
          <h2 className="sturvs-brand-name">DESIGNS</h2>
          <span className="sturvs-brand-dot" aria-hidden="true">·</span>
          <span className="sturvs-brand-meta">THREE FOLDERS</span>
        </div>
        <button type="button" className="sturvs-return-btn" onClick={onClose} aria-label="Back to Works" title="Back to Works (Esc)">
          <span className="sturvs-return-icon" aria-hidden="true">✕</span>
          <span className="sturvs-return-label">WORKS</span>
        </button>
      </header>

      <div className="dr-desk" aria-hidden={open ? true : undefined}>
        {FOLDER_IDS.map((id, i) => (
          <DeskFolder key={id} id={id} index={i} onOpen={setOpen} hidden={open !== null} />
        ))}
      </div>
      <p className="ill-room-hint dr-hint">Pick a folder</p>

      <AnimatePresence>{open && <OpenFolder key={open} id={open} onBack={() => setOpen(null)} onLaunch={onLaunch} />}</AnimatePresence>
    </motion.div>,
    document.body
  )
}
