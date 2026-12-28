import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { BRAND_PROJECTS } from '../data/brandIdentityManifest'
import { PRODUCT_CATALOGUE_PROJECTS } from '../data/productDesignManifest'
import { STURVS_ARTWORKS } from '../data/sturvsManifest'
import { getResponsiveImage } from '../utils/responsiveImage'

/**
 * The Designs room as Tobi's PC, in the style of a Windows 11 desktop: one of his paintings as the wallpaper,
 * desktop icons, a centred taskbar with a start menu, and File Explorer / Notepad style windows.
 * Folders preview the work inside; opening a piece launches the full page for that category on top.
 * Every icon is drawn here, and the start button carries Tobi's XP mark rather than any Microsoft logo.
 */

export type DesignFolder = 'branding' | 'product' | 'sturvs'
type Place = 'home' | DesignFolder
type WindowId = 'explorer' | 'readme' | 'bin'

const WALLPAPER = '/images/works/Illustrations/Paintings/finish.webp'

interface FileTile {
  key: string
  name: string
  meta?: string
  thumb: string
}

const FOLDERS: Record<DesignFolder, { name: string; blurb: string; files: () => FileTile[] }> = {
  branding: {
    name: 'Branding & Identity',
    blurb: 'Logos, identities and the systems around them',
    files: () =>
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
    files: () =>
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
    files: () =>
      STURVS_ARTWORKS.map((a) => ({
        key: a.id,
        name: a.title,
        meta: a.typeLabel || a.category,
        thumb: a.src,
      })),
  },
}
const FOLDER_IDS = Object.keys(FOLDERS) as DesignFolder[]

interface WinState {
  id: WindowId
  place: Place
  history: Place[]
  x: number
  y: number
  w: number
  h: number
  z: number
  minimized: boolean
  maximized: boolean
}

const TASKBAR_H = 48

function thumb(src: string, maxWidth = 640): string {
  return getResponsiveImage(src, { maxWidth, includeOriginal: false }).src
}

function placeName(place: Place): string {
  return place === 'home' ? 'Designs' : FOLDERS[place].name
}

function windowTitle(win: Pick<WinState, 'id' | 'place'>): string {
  if (win.id === 'readme') return 'readme.txt'
  if (win.id === 'bin') return 'Recycle Bin'
  return placeName(win.place)
}

/** Phones, upright or sideways: File Explorer opens full screen */
function isNarrow(): boolean {
  return typeof window !== 'undefined' && (window.innerWidth < 720 || window.innerHeight < 500)
}

/* ------------------------------------------------------------------- icons */

function FolderIcon() {
  return (
    <svg viewBox="0 0 48 40" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id="dtFolderBack" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9a825" />
          <stop offset="1" stopColor="#d18f12" />
        </linearGradient>
        <linearGradient id="dtFolderFront" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd35a" />
          <stop offset="1" stopColor="#f5b831" />
        </linearGradient>
      </defs>
      <path d="M2 6a3 3 0 0 1 3-3h12.5l4 4H43a3 3 0 0 1 3 3v4H2z" fill="url(#dtFolderBack)" />
      <path d="M2 12a3 3 0 0 1 3-3h38a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="url(#dtFolderFront)" />
    </svg>
  )
}

function NotepadIcon() {
  return (
    <svg viewBox="0 0 40 48" width="100%" height="100%" aria-hidden="true">
      <rect x="4" y="5" width="32" height="40" rx="3" fill="#ffffff" />
      <rect x="4" y="5" width="32" height="8" rx="3" fill="#3aa0f3" />
      <rect x="4" y="9" width="32" height="4" fill="#3aa0f3" />
      <path d="M10 2v7M17 2v7M24 2v7M31 2v7" stroke="#5c6b7a" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M10 21h20M10 28h20M10 35h13" stroke="#9aa7b4" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

function BinIcon() {
  return (
    <svg viewBox="0 0 40 48" width="100%" height="100%" aria-hidden="true">
      <path d="M7 12h26l-2.4 31a3 3 0 0 1-3 2.7H12.4a3 3 0 0 1-3-2.7z" fill="rgba(220,235,250,0.55)" stroke="rgba(255,255,255,0.85)" strokeWidth="1.5" />
      <path d="M14 18l1 22M20 18v22M26 18l-1 22" stroke="rgba(255,255,255,0.7)" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="5" y="8" width="30" height="4.5" rx="1.5" fill="rgba(240,248,255,0.85)" />
    </svg>
  )
}

/** File Explorer's taskbar icon: a folder with a blue strip, drawn here */
function ExplorerIcon() {
  return (
    <svg viewBox="0 0 48 40" width="100%" height="100%" aria-hidden="true">
      <path d="M2 6a3 3 0 0 1 3-3h12.5l4 4H43a3 3 0 0 1 3 3v4H2z" fill="#d99a16" />
      <path d="M2 12a3 3 0 0 1 3-3h38a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#ffc83d" />
      <rect x="2" y="25" width="44" height="7" fill="#2f7fd8" />
    </svg>
  )
}

/** Tobi's XP mark, in the start button's place */
function XpMark() {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#F15723" />
      <text x="12" y="16.2" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="Poppins, system-ui, sans-serif" fill="#fff" letterSpacing="-0.6">
        XP
      </text>
    </svg>
  )
}

function Glyph({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
const G = {
  search: 'M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM11 11l3.5 3.5',
  back: 'M13 8H3M7 4L3 8l4 4',
  forward: 'M3 8h10M9 4l4 4-4 4',
  up: 'M8 13V3M4 7l4-4 4 4',
  refresh: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3',
  chevron: 'M6 4l4 4-4 4',
  caretUp: 'M4 10l4-4 4 4',
  wifi: 'M1.5 6a9.5 9.5 0 0 1 13 0M3.8 8.6a6.2 6.2 0 0 1 8.4 0M6.1 11.1a3 3 0 0 1 3.8 0M8 13.4h0',
  volume: 'M2 6h2.5L8 3v10L4.5 10H2zM10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9',
  bell: 'M4 11V7a4 4 0 0 1 8 0v4l1.2 1.5H2.8zM6.5 14a1.6 1.6 0 0 0 3 0',
  power: 'M8 1.8v6M4.6 4a5.4 5.4 0 1 0 6.8 0',
  home: 'M2.5 7.5L8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z',
  open: 'M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 9.5V13a.5.5 0 0 1-.5.5h-8A.5.5 0 0 1 3 13V5a.5.5 0 0 1 .5-.5H7',
}

function Battery() {
  return (
    <svg viewBox="0 0 20 12" width="20" height="12" aria-hidden="true">
      <rect x="0.6" y="0.6" width="16.8" height="10.8" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.1" />
      <rect x="2.4" y="2.4" width="11" height="7.2" rx="1" fill="currentColor" />
      <rect x="18.2" y="3.8" width="1.4" height="4.4" rx="0.6" fill="currentColor" />
    </svg>
  )
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    // Ticks on the minute, as the taskbar clock does
    const tick = () => setNow(new Date())
    let interval: number | undefined
    const first = window.setTimeout(() => {
      tick()
      interval = window.setInterval(tick, 60_000)
    }, 60_000 - (Date.now() % 60_000))
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
    }
  }, [])
  return now
}

/* ------------------------------------------------------------------ window */

function CaptionButtons({ maximized, onMinimize, onToggleMax, onClose }: { maximized: boolean; onMinimize: () => void; onToggleMax: () => void; onClose: () => void }) {
  return (
    <div className="dt-caption">
      <button type="button" aria-label="Minimize" onClick={onMinimize}>
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0.5 5h9" />
        </svg>
      </button>
      <button type="button" aria-label={maximized ? 'Restore down' : 'Maximize'} onClick={onToggleMax}>
        <svg viewBox="0 0 10 10" aria-hidden="true">
          {maximized ? <path d="M2.5 2.5V1.4a.9.9 0 0 1 .9-.9h5.2a.9.9 0 0 1 .9.9v5.2a.9.9 0 0 1-.9.9H7.5M1.4 2.5h5.2a.9.9 0 0 1 .9.9v5.2a.9.9 0 0 1-.9.9H1.4a.9.9 0 0 1-.9-.9V3.4a.9.9 0 0 1 .9-.9z" /> : <rect x="0.5" y="0.5" width="9" height="9" rx="1" />}
        </svg>
      </button>
      <button type="button" aria-label="Close" onClick={onClose} className="dt-caption-close">
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />
        </svg>
      </button>
    </div>
  )
}

function DesktopWindow({
  win,
  active,
  onFocus,
  onMove,
  onClose,
  onMinimize,
  onToggleMax,
  children,
}: {
  win: WinState
  active: boolean
  onFocus: () => void
  onMove: (x: number, y: number) => void
  onClose: () => void
  onMinimize: () => void
  onToggleMax: () => void
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const drag = useRef<{ dx: number; dy: number; id: number } | null>(null)

  const onTitleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    onFocus()
    if (win.maximized) return
    drag.current = { dx: e.clientX - win.x, dy: e.clientY - win.y, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onTitleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    // The title bar stays reachable: never above the top, and at least 80px on screen sideways
    const x = Math.min(window.innerWidth - 80, Math.max(80 - win.w, e.clientX - d.dx))
    const y = Math.min(window.innerHeight - TASKBAR_H - 40, Math.max(0, e.clientY - d.dy))
    onMove(x, y)
  }
  const endDrag = () => {
    drag.current = null
  }

  const box = win.maximized
    ? { left: 0, top: 0, width: '100%', height: '100%' } // the desktop area already stops at the taskbar
    : { left: win.x, top: win.y, width: win.w, height: win.h }

  return (
    <motion.section
      className={`dt-window dt-window--${win.id}${active ? ' is-active' : ''}${win.maximized ? ' is-max' : ''}`}
      style={{ ...box, zIndex: win.z, display: win.minimized ? 'none' : undefined }}
      aria-label={windowTitle(win)}
      onPointerDown={onFocus}
      initial={reduced ? false : { opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.18, ease: [0.1, 0.9, 0.2, 1] }}
    >
      <div
        className="dt-titlebar"
        onPointerDown={onTitleDown}
        onPointerMove={onTitleMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) onToggleMax()
        }}
      >
        <div className="dt-tab">
          <span className="dt-tab-icon">{win.id === 'readme' ? <NotepadIcon /> : win.id === 'bin' ? <BinIcon /> : <FolderIcon />}</span>
          <span className="dt-tab-text">{windowTitle(win)}</span>
        </div>
        <CaptionButtons maximized={win.maximized} onMinimize={onMinimize} onToggleMax={onToggleMax} onClose={onClose} />
      </div>
      <div className="dt-window-body">{children}</div>
    </motion.section>
  )
}

/* ------------------------------------------------------------ file explorer */

function Explorer({
  place,
  canBack,
  onGo,
  onBack,
  onLaunch,
}: {
  place: Place
  canBack: boolean
  onGo: (p: Place) => void
  onBack: () => void
  onLaunch: (f: DesignFolder) => void
}) {
  const [query, setQuery] = useState('')
  useEffect(() => setQuery(''), [place])
  const files = useMemo(() => (place === 'home' ? [] : FOLDERS[place].files()), [place])
  const q = query.trim().toLowerCase()
  const shownFiles = q ? files.filter((f) => `${f.name} ${f.meta ?? ''}`.toLowerCase().includes(q)) : files
  const shownFolders = place === 'home' ? FOLDER_IDS.filter((f) => !q || FOLDERS[f].name.toLowerCase().includes(q)) : []
  const count = place === 'home' ? shownFolders.length : shownFiles.length

  return (
    <div className="dt-explorer">
      <div className="dt-addressrow">
        <div className="dt-navbtns">
          <button type="button" aria-label="Back" disabled={!canBack} onClick={onBack}>
            <Glyph d={G.back} />
          </button>
          <button type="button" aria-label="Forward" disabled className="dt-nav-optional">
            <Glyph d={G.forward} />
          </button>
          <button type="button" aria-label="Up" disabled={place === 'home'} onClick={() => onGo('home')}>
            <Glyph d={G.up} />
          </button>
          <button type="button" aria-label="Refresh" onClick={() => setQuery('')} className="dt-nav-optional">
            <Glyph d={G.refresh} />
          </button>
        </div>
        <div className="dt-address">
          <span className="dt-address-icon">
            <FolderIcon />
          </span>
          <Glyph d={G.chevron} size={12} />
          <button type="button" onClick={() => onGo('home')}>
            Designs
          </button>
          {place !== 'home' && (
            <>
              <Glyph d={G.chevron} size={12} />
              <span className="dt-address-current">{FOLDERS[place].name}</span>
            </>
          )}
        </div>
        <label className="dt-search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${placeName(place)}`} />
          <Glyph d={G.search} size={14} />
        </label>
      </div>

      <div className="dt-commandbar">
        {place !== 'home' ? (
          <button type="button" className="dt-cmd-primary" onClick={() => onLaunch(place)}>
            <Glyph d={G.open} size={14} />
            Open {FOLDERS[place].name}
          </button>
        ) : (
          <span className="dt-cmd-hint">Open a folder to see what's inside</span>
        )}
      </div>

      <div className="dt-explorer-main">
        <nav className="dt-navpane" aria-label="Navigation">
          <button type="button" className={place === 'home' ? 'is-current' : ''} onClick={() => onGo('home')}>
            <Glyph d={G.home} />
            Designs
          </button>
          <div className="dt-navpane-sep" />
          {FOLDER_IDS.map((f) => (
            <button key={f} type="button" className={f === place ? 'is-current' : ''} onClick={() => onGo(f)}>
              <span className="dt-mini-icon">
                <FolderIcon />
              </span>
              {FOLDERS[f].name}
            </button>
          ))}
        </nav>

        <div className="dt-content">
          {place === 'home' ? (
            <ul className="dt-grid dt-grid--folders">
              {shownFolders.map((f) => (
                <li key={f}>
                  <button type="button" className="dt-item" onClick={() => onGo(f)}>
                    <span className="dt-item-folder">
                      <FolderIcon />
                    </span>
                    <span className="dt-item-name">{FOLDERS[f].name}</span>
                    <span className="dt-item-meta">{FOLDERS[f].blurb}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="dt-grid">
              {shownFiles.map((file) => (
                <li key={file.key}>
                  <button type="button" className="dt-item" onClick={() => onLaunch(place)} title={`${file.name}: open ${FOLDERS[place].name}`}>
                    <span className="dt-item-thumb">
                      {file.thumb && <img src={thumb(file.thumb)} alt="" loading="lazy" decoding="async" draggable={false} />}
                    </span>
                    <span className="dt-item-name">{file.name}</span>
                    {file.meta && <span className="dt-item-meta">{file.meta}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {count === 0 && <p className="dt-empty">No items match your search.</p>}
        </div>
      </div>
      <div className="dt-statusbar">
        {count} {count === 1 ? 'item' : 'items'}
      </div>
    </div>
  )
}

function Notepad() {
  return (
    <div className="dt-notepad">
      <div className="dt-notepad-menu" aria-hidden="true">
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
      </div>
      <div className="dt-notepad-text">
        <p>Hey, welcome to my PC.</p>
        <p>Everything I design lives in the folders on the desktop: brand identities, product design, and STURVS, my freeform board of concepts and experiments.</p>
        <p>Click a folder to look inside, then click any piece for the full thing.</p>
        <p>— Tobi XP</p>
      </div>
      <div className="dt-notepad-status" aria-hidden="true">
        <span>Ln 1, Col 1</span>
        <span>100%</span>
        <span>UTF-8</span>
      </div>
    </div>
  )
}

function RecycleBin() {
  return (
    <div className="dt-bin">
      <span className="dt-bin-icon">
        <BinIcon />
      </span>
      <p>Nothing in here. Every idea gets a second chance.</p>
    </div>
  )
}

/* -------------------------------------------------------------- start menu */

type StartEntry = { key: string; label: string; sub?: string; icon: ReactNode; run: () => void }

function StartMenu({ pinned, recommended, onShutDown }: { pinned: StartEntry[]; recommended: StartEntry[]; onShutDown: () => void }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const matches = q ? [...pinned, ...recommended].filter((e) => `${e.label} ${e.sub ?? ''}`.toLowerCase().includes(q)) : []
  const reduced = useReducedMotion()
  return (
    <motion.div
      className="dt-start-menu"
      role="dialog"
      aria-label="Start"
      initial={reduced ? false : { opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }}
      transition={{ duration: 0.2, ease: [0.1, 0.9, 0.2, 1] }}
    >
      <div className="dt-start-body">
        <label className="dt-start-search">
          <Glyph d={G.search} size={14} />
          <input autoFocus={!isNarrow()} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for apps, settings, and documents" />
        </label>

        {q ? (
          <>
            <div className="dt-start-head">
              <h3>Best match</h3>
            </div>
            <div className="dt-start-list">
              {matches.map((e) => (
                <button key={e.key} type="button" className="dt-start-row" onClick={e.run}>
                  <span className="dt-start-row-icon">{e.icon}</span>
                  <span>
                    <strong>{e.label}</strong>
                    {e.sub && <small>{e.sub}</small>}
                  </span>
                </button>
              ))}
              {matches.length === 0 && <p className="dt-empty">No results for “{query}”.</p>}
            </div>
          </>
        ) : (
          <>
            <div className="dt-start-head">
              <h3>Pinned</h3>
              <span className="dt-start-pill">
                All <Glyph d={G.chevron} size={10} />
              </span>
            </div>
            <div className="dt-start-pinned">
              {pinned.map((e) => (
                <button key={e.key} type="button" onClick={e.run}>
                  <span className="dt-start-pin-icon">{e.icon}</span>
                  <span>{e.label}</span>
                </button>
              ))}
            </div>
            <div className="dt-start-head">
              <h3>Recommended</h3>
            </div>
            <div className="dt-start-recommended">
              {recommended.map((e) => (
                <button key={e.key} type="button" className="dt-start-row" onClick={e.run}>
                  <span className="dt-start-row-icon">{e.icon}</span>
                  <span>
                    <strong>{e.label}</strong>
                    {e.sub && <small>{e.sub}</small>}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="dt-start-foot">
        <span className="dt-start-user">
          <span className="dt-start-avatar">
            <XpMark />
          </span>
          Tobi XP
        </span>
        <button type="button" className="dt-start-power" onClick={onShutDown} aria-label="Shut down (back to Works)" title="Shut down (back to Works)">
          <Glyph d={G.power} />
        </button>
      </div>
    </motion.div>
  )
}

/* ----------------------------------------------------------------- desktop */

export default function DesignsDesktop({
  covered,
  onLaunch,
  onClose,
}: {
  /** A design page is open on top: the desktop ignores keys meanwhile */
  covered: boolean
  onLaunch: (folder: DesignFolder) => void
  onClose: () => void
}) {
  const reduced = useReducedMotion()
  const now = useClock()
  const [booted, setBooted] = useState(Boolean(reduced))
  const [windows, setWindows] = useState<WinState[]>([])
  const [selectedIcon, setSelectedIcon] = useState<string | null>(null)
  const [startOpen, setStartOpen] = useState(false)
  const zTop = useRef(10)

  const topId = useMemo(() => {
    const visible = windows.filter((w) => !w.minimized)
    return visible.length ? visible.reduce((a, b) => (b.z > a.z ? b : a)).id : null
  }, [windows])

  const focus = useCallback((id: WindowId) => {
    zTop.current += 1
    const z = zTop.current
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, z, minimized: false } : w)))
  }, [])

  /** Opens (or brings forward) a window; Explorer goes to `place` */
  const openWindow = useCallback((id: WindowId, place: Place = 'home') => {
    setStartOpen(false)
    setWindows((ws) => {
      zTop.current += 1
      const z = zTop.current
      const existing = ws.find((w) => w.id === id)
      if (existing) {
        return ws.map((w) =>
          w.id === id
            ? { ...w, z, minimized: false, place: id === 'explorer' ? place : w.place, history: id === 'explorer' && place !== w.place ? [...w.history, w.place] : w.history }
            : w
        )
      }
      const vw = window.innerWidth
      const vh = window.innerHeight - TASKBAR_H
      const small = id !== 'explorer'
      const w = small ? Math.min(420, vw - 32) : Math.min(1000, vw - 120)
      const h = small ? Math.min(330, Math.round(vh * 0.45)) : Math.min(640, vh - 80)
      const narrow = isNarrow()
      let x = id === 'readme' ? vw - w - 56 : id === 'bin' ? 140 : Math.round((vw - w) / 2)
      let y = id === 'readme' ? 56 : id === 'bin' ? 120 : Math.max(16, Math.round((vh - h) / 2) - 10)
      // Phones: File Explorer fills the screen; small windows sit low, leaving the desktop icons visible
      if (narrow && small) {
        x = Math.round((vw - w) / 2)
        y = Math.max(16, vh - h - 16)
      }
      return [...ws, { id, place, history: [], x, y, w, h, z, minimized: false, maximized: narrow && !small }]
    })
  }, [])

  const closeWindow = (id: WindowId) => setWindows((ws) => ws.filter((w) => w.id !== id))
  const patch = (id: WindowId, change: Partial<WinState>) => setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, ...change } : w)))
  const goBack = (id: WindowId) =>
    setWindows((ws) => ws.map((w) => (w.id === id && w.history.length ? { ...w, place: w.history[w.history.length - 1], history: w.history.slice(0, -1) } : w)))

  // A short boot, then the readme greets the visitor
  useEffect(() => {
    if (booted) return
    const id = window.setTimeout(() => setBooted(true), 1100)
    return () => window.clearTimeout(id)
  }, [booted])
  useEffect(() => {
    if (booted) openWindow('readme')
  }, [booted, openWindow])

  useEffect(() => {
    if (covered) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (startOpen) setStartOpen(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [covered, startOpen, onClose])

  const wallpaper = useMemo(() => getResponsiveImage(WALLPAPER, { maxWidth: 2400, sizes: '100vw' }), [])

  const desktopIcons: Array<{ key: string; label: string; icon: ReactNode; open: () => void }> = [
    { key: 'bin', label: 'Recycle Bin', icon: <BinIcon />, open: () => openWindow('bin') },
    ...FOLDER_IDS.map((f) => ({ key: f, label: FOLDERS[f].name, icon: <FolderIcon />, open: () => openWindow('explorer', f) })),
    { key: 'readme', label: 'readme.txt', icon: <NotepadIcon />, open: () => openWindow('readme') },
  ]

  const pinned: StartEntry[] = [
    { key: 'explorer', label: 'File Explorer', icon: <ExplorerIcon />, run: () => openWindow('explorer', 'home') },
    ...FOLDER_IDS.map((f) => ({ key: f, label: FOLDERS[f].name, icon: <FolderIcon />, run: () => openWindow('explorer', f) })),
    { key: 'readme', label: 'Notepad', icon: <NotepadIcon />, run: () => openWindow('readme') },
    { key: 'bin', label: 'Recycle Bin', icon: <BinIcon />, run: () => openWindow('bin') },
  ]
  const recommended: StartEntry[] = [
    ...PRODUCT_CATALOGUE_PROJECTS.slice(0, 3).map((p) => ({
      key: `p-${p.id}`,
      label: p.title,
      sub: `Product Design · ${p.year}`,
      icon: <img src={thumb(p.thumbnail)} alt="" />,
      run: () => {
        setStartOpen(false)
        onLaunch('product')
      },
    })),
    ...BRAND_PROJECTS.slice(0, 3).map((p) => ({
      key: `b-${p.id}`,
      label: p.title,
      sub: `Branding & Identity${p.year ? ` · ${p.year}` : ''}`,
      icon: <img src={thumb(p.coverImage || p.images[0]?.src || '')} alt="" />,
      run: () => {
        setStartOpen(false)
        onLaunch('branding')
      },
    })),
  ]

  // Taskbar: pinned apps, each lit when its window is open
  const explorer = windows.find((w) => w.id === 'explorer')
  const taskApps: Array<{ id: WindowId; label: string; icon: ReactNode; place?: Place }> = [
    { id: 'explorer', label: explorer ? windowTitle(explorer) : 'File Explorer', icon: <ExplorerIcon /> },
    { id: 'readme', label: 'Notepad', icon: <NotepadIcon /> },
    { id: 'bin', label: 'Recycle Bin', icon: <BinIcon /> },
  ]
  const taskFolder = (f: DesignFolder) => ({ key: f, label: FOLDERS[f].name })

  const onTask = (id: WindowId) => {
    const win = windows.find((w) => w.id === id)
    if (!win) openWindow(id)
    else if (topId === id) patch(id, { minimized: true })
    else focus(id)
  }

  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const date = now.toLocaleDateString([], { day: 'numeric', month: 'numeric', year: 'numeric' })
  const region = (typeof navigator !== 'undefined' ? navigator.language.split('-')[1] : undefined) ?? 'US'

  return createPortal(
    <motion.div
      className="dt-root"
      role="dialog"
      aria-modal="true"
      aria-label="Designs desktop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <img className="dt-wallpaper" src={wallpaper.src} srcSet={wallpaper.srcSet} sizes="100vw" alt="" draggable={false} />

      <AnimatePresence>
        {!booted && (
          <motion.div className="dt-boot" key="boot" exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
            <span className="dt-boot-logo">
              <XpMark />
            </span>
            <span className="dt-boot-dots" aria-hidden="true">
              {Array.from({ length: 5 }, (_, i) => (
                <i key={i} style={{ animationDelay: `${i * 0.12}s` }} />
              ))}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className="dt-desktop"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            setSelectedIcon(null)
            setStartOpen(false)
          }
        }}
      >
        <ul className="dt-icons" aria-label="Desktop">
          {desktopIcons.map((icon) => (
            <li key={icon.key}>
              <button
                type="button"
                className={`dt-icon${selectedIcon === icon.key ? ' is-selected' : ''}`}
                onClick={() => {
                  // One click opens, as visitors expect on a website; the icon stays highlighted
                  setSelectedIcon(icon.key)
                  icon.open()
                }}
              >
                <span className="dt-icon-img">{icon.icon}</span>
                <span className="dt-icon-label">{icon.label}</span>
              </button>
            </li>
          ))}
        </ul>

        <AnimatePresence>
          {windows.map((win) => (
            <DesktopWindow
              key={win.id}
              win={win}
              active={topId === win.id}
              onFocus={() => {
                if (topId !== win.id) focus(win.id)
              }}
              onMove={(x, y) => patch(win.id, { x, y })}
              onClose={() => closeWindow(win.id)}
              onMinimize={() => patch(win.id, { minimized: true })}
              onToggleMax={() => patch(win.id, { maximized: !win.maximized })}
            >
              {win.id === 'readme' ? (
                <Notepad />
              ) : win.id === 'bin' ? (
                <RecycleBin />
              ) : (
                <Explorer
                  place={win.place}
                  canBack={win.history.length > 0}
                  onBack={() => goBack(win.id)}
                  onGo={(p) => openWindow('explorer', p)}
                  onLaunch={onLaunch}
                />
              )}
            </DesktopWindow>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>{startOpen && <StartMenu key="start" pinned={pinned} recommended={recommended} onShutDown={onClose} />}</AnimatePresence>

      <footer className="dt-taskbar">
        <div className="dt-taskbar-center">
          <button type="button" className={`dt-tb-btn dt-tb-start${startOpen ? ' is-open' : ''}`} aria-label="Start" aria-expanded={startOpen} onClick={() => setStartOpen((o) => !o)}>
            <span className="dt-tb-icon">
              <XpMark />
            </span>
          </button>
          <button type="button" className="dt-tb-search" onClick={() => setStartOpen(true)}>
            <Glyph d={G.search} size={14} />
            <span>Search</span>
          </button>
          {taskApps.map((app) => {
            const win = windows.find((w) => w.id === app.id)
            return (
              <button
                key={app.id}
                type="button"
                className={`dt-tb-btn${win ? ' is-running' : ''}${topId === app.id ? ' is-active' : ''}`}
                aria-label={app.label}
                title={app.label}
                onClick={() => onTask(app.id)}
              >
                <span className="dt-tb-icon">{app.icon}</span>
              </button>
            )
          })}
          {FOLDER_IDS.map((f) => {
            const t = taskFolder(f)
            const here = explorer?.place === f && !explorer.minimized
            return (
              <button
                key={t.key}
                type="button"
                className={`dt-tb-btn dt-tb-folder${here ? ' is-running' : ''}${here && topId === 'explorer' ? ' is-active' : ''}`}
                aria-label={t.label}
                title={t.label}
                onClick={() => openWindow('explorer', f)}
              >
                <span className="dt-tb-icon">
                  <FolderIcon />
                </span>
              </button>
            )
          })}
        </div>
        <div className="dt-tray">
          <button type="button" className="dt-tray-btn dt-tray-caret" aria-label="Back to Works" title="Back to Works (Esc)" onClick={onClose}>
            <span>✕ Works</span>
          </button>
          <span className="dt-tray-lang" aria-hidden="true">
            <span>ENG</span>
            <span>{region}</span>
          </span>
          <span className="dt-tray-icons" aria-hidden="true">
            <Glyph d={G.wifi} />
            <Glyph d={G.volume} />
            <Battery />
          </span>
          <span className="dt-tray-clock" aria-label={`${time}, ${date}`}>
            <span>{time}</span>
            <span>{date}</span>
          </span>
          <span className="dt-tray-bell" aria-hidden="true">
            <Glyph d={G.bell} />
          </span>
        </div>
      </footer>
    </motion.div>,
    document.body
  )
}
